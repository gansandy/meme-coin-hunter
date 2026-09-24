// UJI STREAM POSISI (25 Sep 2026, arus dompet tahap 2): decoder log vs transaksi NYATA (fixture), tas berjalan, throttle,
// batas laju, fallback soket putus (soket palsu), batas 3 langganan, resolve pool, cakupan rendah.
// SQLite in-memory + migrasi, TANPA jaringan.   npx tsx src2/alat/uji-stream.ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { prosesSnapshot, streamArusAktif, _resetArusUntukUji, type SnapshotArus, type ProfilWallet } from "../belajar/arusDompet.js";
import {
  DISK, PROGRAM_PUMP, PROGRAM_PUMPSWAP, WSOL_MINT, base58, bacaAkunPool, dekodeLog, TasBerjalan, MesinStream, pilihTargetStream,
  type InfoPool, type TradePosisi, type WsLike, type DepsStream,
} from "../cepat/streamPosisi.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };

console.log("== diskriminator & base58 ==");
uji("TradeEvent = bddb7fd34ee661ee", DISK.TradeEvent === "bddb7fd34ee661ee", DISK);
uji("BuyEvent = 67f4521f2cf57777", DISK.BuyEvent === "67f4521f2cf57777", DISK);
uji("SellEvent = 3e2f370aa503dc2a", DISK.SellEvent === "3e2f370aa503dc2a", DISK);
uji("base58 32 byte nol = 1111…1 (32 karakter)", base58(Buffer.alloc(32)) === "1".repeat(32));

// ───────────────────────── decoder vs fixture nyata
console.log("== decoder vs transaksi nyata (src2/alat/fixture/stream-solana-swap.json) ==");
interface SaldoFx { owner?: string; mint: string; amount: string; decimals: number }
interface TxFx { signature: string; jenis: string; logs: string[]; accountKeys: string[]; preBalances: number[]; postBalances: number[]; preTokenBalances: SaldoFx[]; postTokenBalances: SaldoFx[] }
const fx = JSON.parse(fs.readFileSync(path.join(process.cwd(), "src2/alat/fixture/stream-solana-swap.json"), "utf8")) as { tx: TxFx[]; poolAkun: Record<string, string> };
const pools = new Map(Object.entries(fx.poolAkun).map(([p, b64]) => [p, bacaAkunPool(b64)!]));
uji("layout akun pool: 4 pool terbaca, satu pool terbalik (base = WSOL)", pools.size === 4 && [...pools.values()].filter((x) => x.base === WSOL_MINT).length === 1 && [...pools.values()].filter((x) => x.quote === WSOL_MINT).length === 3, [...pools.values()]);
const semua: Array<{ tx: TxFx; t: TradePosisi; mint: string; dec: number }> = [];
let cekSol = 0, lewatSol = 0;
const gagalCek: unknown[] = [];
for (const tx of fx.tx) {
  const dec = new Map<string, number>();
  for (const b of [...tx.preTokenBalances, ...tx.postTokenBalances]) dec.set(b.mint, b.decimals);
  const infoPool = (p: string): InfoPool | null | undefined => {
    const bq = pools.get(p);
    if (!bq) return undefined;
    const tok = bq.base === WSOL_MINT ? bq.quote : bq.base;
    return { ...bq, desimalToken: dec.get(tok) ?? 6 };
  };
  for (const mint of [...dec.keys()].filter((m) => m !== WSOL_MINT)) {
    const h = dekodeLog(tx.signature, tx.logs, mint, infoPool);
    for (const t of h.trades) {
      const d = dec.get(mint)!;
      semua.push({ tx, t, mint, dec: d });
      const saldo = (arr: SaldoFx[], m: string) => arr.filter((b) => b.owner === t.wallet && b.mint === m).reduce((a, b) => a + BigInt(b.amount), 0n);
      const dTok = saldo(tx.postTokenBalances, mint) - saldo(tx.preTokenBalances, mint);
      const harap = BigInt(Math.round(t.token * 10 ** d)) * (t.sisi === "beli" ? 1n : -1n);
      if (dTok !== harap) gagalCek.push({ sig: tx.signature.slice(0, 8), dTok: String(dTok), harap: String(harap) });
      if (t.sol === null) { lewatSol++; continue; }
      const i = tx.accountKeys.indexOf(t.wallet);
      const nat = i >= 0 ? tx.postBalances[i]! - tx.preBalances[i]! : 0;
      const wsol = Number(saldo(tx.postTokenBalances, WSOL_MINT) - saldo(tx.preTokenBalances, WSOL_MINT));
      const total = nat + wsol;
      if (total === 0) { lewatSol++; continue; } // dibayar dari akun perantara router — tak terlihat di wallet
      const lam = t.sol * 1e9;
      const harapSol = t.sisi === "beli" ? -lam : lam;
      cekSol++;
      if (Math.abs(total - harapSol) > 0.03 * lam + 3_000_000) gagalCek.push({ sig: tx.signature.slice(0, 8), total, harapSol });
    }
  }
}
uji("10 transaksi fixture → tepat 10 trade terdekode (6 pump.fun + 4 PumpSwap)", semua.length === 10 && semua.filter((x) => x.t.program === "pump").length === 6, semua.map((x) => [x.tx.signature.slice(0, 6), x.t.program]));
uji("wallet & sisi & jumlah token = Δ saldo token wallet PERSIS (pre/post)", gagalCek.length === 0 && semua.length === 10, gagalCek);
uji(`SOL cocok Δ saldo SOL wallet dalam toleransi biaya/rent (${cekSol} dicek)`, cekSol >= 7, { cekSol, lewatSol });
const cari = (awal: string) => semua.find((x) => x.tx.signature.startsWith(awal))!;
uji("pump.fun jual 5a1Xvgak: wallet GktA…, jual 2.196.424,567173 token, 0,002782398 SOL", cari("5a1Xvgak").t.wallet === "GktATGBbUuBXGGrSoHt4P8U8wwTZBbcH5utSagB8a32Q" && cari("5a1Xvgak").t.sisi === "jual" && Math.abs(cari("5a1Xvgak").t.token - 2196424.567173) < 1e-6 && Math.abs((cari("5a1Xvgak").t.sol ?? 0) - 0.002782398) < 1e-12, cari("5a1Xvgak").t);
uji("pump.fun beli 2pE5Bhrv: sisi beli, harga SOL/token = sol/token", cari("2pE5Bhrv").t.sisi === "beli" && Math.abs((cari("2pE5Bhrv").t.hargaSolPerToken ?? 0) - 0.704010239 / 15858918.827785) < 1e-15);
uji("pump.fun kurva kuotasi non-SOL (4oBApAZy, sol_amount 0) → sol null, token tetap", cari("4oBApAZy").t.sol === null && cari("4oBApAZy").t.hargaSolPerToken === null && cari("4oBApAZy").t.sisi === "jual", cari("4oBApAZy").t);
uji("pump.fun dalam rute DFlow (5C7xeV7y, 4 event lain di tx) → hanya TradeEvent token kita", cari("5C7xeV7y").t.sisi === "beli" && cari("5C7xeV7y").t.program === "pump");
uji("PumpSwap BuyEvent 3nhWQRyk: beli 911,673085 token, 0,257422054 SOL", cari("3nhWQRyk").t.sisi === "beli" && Math.abs(cari("3nhWQRyk").t.token - 911.673085) < 1e-9 && Math.abs((cari("3nhWQRyk").t.sol ?? 0) - 0.257422054) < 1e-12, cari("3nhWQRyk").t);
uji("PumpSwap SellEvent 2sfLb3df → jual", cari("2sfLb3df").t.sisi === "jual" && cari("2sfLb3df").t.program === "pumpswap");
uji("PumpSwap pool TERBALIK (53yZSZFB: base WSOL, SellEvent) → BELI token, token = user_quote_amount_out", cari("53yZSZFB").t.sisi === "beli" && cari("53yZSZFB").mint === "LajaWASvTidvX9u6PbrhYCK1yFGYRjrFJi1WCoG4Pas", cari("53yZSZFB").t);
{
  const tx = cari("3nhWQRyk").tx;
  const h = dekodeLog(tx.signature, tx.logs, cari("3nhWQRyk").mint, () => undefined);
  uji("pool belum di-resolve → poolTakDikenal, tanpa trade", h.trades.length === 0 && h.poolTakDikenal.length === 1 && h.poolTakDikenal[0] === "7cJ9J6pQyEmWsN4SsHXmLEcQtkeTe3BJtb6pDWDtY8vn", h);
  const lain = dekodeLog(tx.signature, tx.logs, "So11111111111111111111111111111111111111112x", () => null);
  uji("mint lain → 0 trade, bukan 'tidak terdekode'", lain.trades.length === 0 && lain.tidakTerdekode === 0, lain);
}

// ───────────────────────── event sintetis
const pk = (n: number) => { const b = Buffer.alloc(32, n); b[0] = 200 + (n % 50); return { b, s: base58(b) }; };
function eventPump(mint: Buffer, lamport: bigint, tokRaw: bigint, beli: boolean, user: Buffer, tsDetik: number): string {
  const b = Buffer.alloc(140);
  Buffer.from(DISK.TradeEvent, "hex").copy(b, 0); mint.copy(b, 8);
  b.writeBigUInt64LE(lamport, 40); b.writeBigUInt64LE(tokRaw, 48); b[56] = beli ? 1 : 0; user.copy(b, 57);
  b.writeBigInt64LE(BigInt(tsDetik), 89); b.writeBigUInt64LE(30_000_000_000n, 97); b.writeBigUInt64LE(1_000_000_000_000_000n, 105);
  return b.toString("base64");
}
function eventAmm(jenis: "BuyEvent" | "SellEvent", baseRaw: bigint, quoteRaw: bigint, pool: Buffer, user: Buffer, tsDetik: number): string {
  const b = Buffer.alloc(260);
  Buffer.from(DISK[jenis], "hex").copy(b, 0); b.writeBigInt64LE(BigInt(tsDetik), 8);
  b.writeBigUInt64LE(baseRaw, 16); b.writeBigUInt64LE(quoteRaw, 64); b.writeBigUInt64LE(quoteRaw, 112);
  pool.copy(b, 120); user.copy(b, 152);
  return b.toString("base64");
}
const logPump = (d: string, prog = PROGRAM_PUMP) => [`Program ${prog} invoke [1]`, "Program log: Instruction: Sell", `Program data: ${d}`, `Program ${prog} consumed 100 of 200 compute units`, `Program ${prog} success`];

console.log("== decoder: program pemancar & DEX lain ==");
{
  const M = pk(7), U = pk(1);
  const d = eventPump(M.b, 1_000_000_000n, 100_000_000n, true, U.b, 1000);
  uji("TradeEvent dari program pump → 1 trade (100 token, 1 SOL)", (() => { const h = dekodeLog("s", logPump(d), M.s, () => null); return h.trades.length === 1 && h.trades[0]!.token === 100 && h.trades[0]!.sol === 1 && h.trades[0]!.wallet === U.s; })());
  uji("byte sama dipancarkan program LAIN (router) → diabaikan", dekodeLog("s", logPump(d, "GMGNreQcJFufBiCTLDBgKhYEfEe9B454UjpDr5CaSLA1"), M.s, () => null).trades.length === 0);
  const ray = ["Program 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8 invoke [1]", "Program log: ray_log: AAAA", "Program 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8 success"];
  uji("swap Raydium → tidakTerdekode = 1", dekodeLog("s", ray, M.s, () => null).tidakTerdekode === 1);
  uji("transfer biasa (tanpa DEX) → bukan 'tidak terdekode'", dekodeLog("s", ["Program 11111111111111111111111111111111 invoke [1]", "Program 11111111111111111111111111111111 success"], M.s, () => null).tidakTerdekode === 0);
}

// ───────────────────────── tas berjalan
console.log("== tas per wallet berjalan ==");
const snapUji = (holders: Array<[string, number]>, limit = 50, ts = 0): SnapshotArus => ({ ts, limit, holders: holders.map(([w, j]) => ({ wallet: w, jumlah: j, usd: j, tags: [], lp: false })) });
const tr = (wallet: string, sisi: "beli" | "jual", token: number, ts = 1000): TradePosisi => ({ ts, signature: "x", wallet, sisi, sol: null, token, hargaSolPerToken: null, program: "pump" });
const PA: ProfilWallet = { tier: "A", skorEdge: null, hitRate: null, hitRunner: null, nDinilai: null, holdMedianMenit: null, sprayIndex: null, roiMedian: null };
{
  const tas = new TasBerjalan(snapUji([["A", 1000], ["B", 500]]));
  const k1 = tas.terapkan(tr("A", "jual", 400), 1, PA, 5000);
  uji("jual 40 % tas → KURANGI 40 %, kelas BAGUS, $400", k1?.jenis === "KURANGI" && Math.abs((k1.pctTas ?? 0) - 40) < 1e-9 && k1.kelas.includes("BAGUS") && k1.usd === 400, k1);
  const k2 = tas.terapkan(tr("A", "jual", 20), 1, PA, 5000);
  const k3 = tas.terapkan(tr("A", "jual", 20), 1, PA, 5000);
  uji("jual pecah 20+20 dari 600 (3,3 % < 5 %) → ditumpuk, lalu KURANGI 6,7 %", k2 === null && k3?.jenis === "KURANGI" && Math.abs((k3.pctTas ?? 0) - (40 / 6)) < 1e-9, { k2, k3 });
  const k4 = tas.terapkan(tr("A", "jual", 560), 1, PA, 5000);
  uji("jual sisa → KELUAR 100 %", k4?.jenis === "KELUAR" && k4.pctTas === 100 && tas.tas.get("A")!.jumlah === 0, k4);
  const k5 = tas.terapkan(tr("B", "beli", 250), 1, null, 5000);
  uji("B tambah 250 atas 500 → TAMBAH 50 %", k5?.jenis === "TAMBAH" && Math.abs((k5.pctTas ?? 0) - 50) < 1e-9, k5);
  const k6 = tas.terapkan(tr("C", "beli", 300), 1, null, 5000);
  uji("wallet baru (snapshot tidak terpotong) → MASUK", k6?.jenis === "MASUK" && k6.pctTas === null && k6.jumlahLama === 0, k6);
  uji("beli < $20 → tanpa kejadian", tas.terapkan(tr("D", "beli", 10), 1, null, 5000) === null);
  const tasJual = new TasBerjalan(snapUji([["A", 1000]]));
  let pecah = 0, kej = 0;
  for (let i = 0; i < 10; i++) { const k = tasJual.terapkan(tr("A", "jual", 40), 1, null, 5000); if (k) { kej++; pecah += k.pctTas ?? 0; } }
  uji("jual 10 × 4 % → tidak hilang: kejadian ≥ 4, tas 600", kej >= 4 && tasJual.tas.get("A")!.jumlah === 600, { kej, pecah });
  const penuh = new TasBerjalan(snapUji([["A", 1000], ["B", 900]], 2));
  const kp = penuh.terapkan(tr("Z", "jual", 100), 1, null, 5000);
  uji("snapshot terpotong, wallet tak dikenal jual → KURANGI tanpa % (tidak mengarang)", kp?.jenis === "KURANGI" && kp.pctTas === null, kp);
  // sinkron ulang snapshot: wallet yang baru trade dipertahankan, lainnya ikut snapshot
  const s = new TasBerjalan(snapUji([["A", 1000], ["B", 500]]));
  s.terapkan(tr("A", "jual", 400, 100_000), 1, null, 5000);
  s.muatSnapshot(snapUji([["A", 1000], ["B", 450]], 50, 105_000), 105_000);
  uji("sinkron snapshot: A (trade 5 dtk lalu) tetap 600, B ikut snapshot 450", s.tas.get("A")!.jumlah === 600 && s.tas.get("B")!.jumlah === 450);
}

console.log("== pilih target (maks 3, histeresis turun tingkat) ==");
{
  const k = (ca: string, panas: boolean, skor: number) => ({ ca, sumber: ["uji"], panas, skor });
  const lalu = new Map<string, number>([["lama", 1000]]);
  const t = pilihTargetStream([k("a", true, 1), k("b", true, 3), k("c", true, 2), k("d", true, 5), k("lama", false, 0.5)], lalu, 30_000, 3, 60_000);
  uji("4 PANAS → 3 skor tertinggi (d,b,c)", t.map((x) => x.ca).join() === "d,b,c", t);
  const t2 = pilihTargetStream([k("a", true, 1), k("lama", false, 0.5)], lalu, 30_000, 3, 60_000);
  uji("turun tingkat < 60 dtk → tetap berlangganan", t2.map((x) => x.ca).join() === "a,lama", t2);
  const t3 = pilihTargetStream([k("a", true, 1), k("lama", false, 0.5)], lalu, 70_000, 3, 60_000);
  uji("turun tingkat ≥ 60 dtk → dilepas", t3.map((x) => x.ca).join() === "a", t3);
}

// ───────────────────────── mesin dengan soket palsu
console.log("== mesin stream: langganan, throttle, batas laju, batch tulis, fallback, batas 3, pool ==");
class WsPalsu implements WsLike {
  readyState = 0;
  kirim: Array<{ id: number; method: string; params: unknown[] }> = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  send(d: string) { this.kirim.push(JSON.parse(d)); }
  close() { this.readyState = 3; }
  buka() { this.readyState = 1; this.onopen?.({}); }
  putus() { this.readyState = 3; this.onclose?.({}); }
  pesan(o: unknown) { this.onmessage?.({ data: JSON.stringify(o) }); }
  balasSemua(mulai = 100) { let i = mulai; for (const m of this.kirim) if (m.method === "logsSubscribe") this.pesan({ jsonrpc: "2.0", id: m.id, result: i++ }); }
}
{
  const db = baruDb();
  _resetArusUntukUji();
  const MINT = pk(7), W1 = pk(1), W2 = pk(2), W3 = pk(3);
  const CA = MINT.s;
  const t0 = 10 * 24 * 3600_000;
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('solana', ?, 'STRM', 0, 0)").run(CA);
  db.prepare("INSERT INTO wallet_profil_snapshot (as_of, chain, wallet, tier, hit_runner, n_dinilai, hold_median_menit) VALUES (1, 'solana', ?, 'A', 0.4, 10, 500)").run(W1.s);
  const insSnap = db.prepare("INSERT INTO arus_snapshot (chain, ca, ts, wallet, jumlah_token, usd, tags) VALUES ('solana', ?, ?, ?, ?, ?, '')");
  for (const [w, j] of [[W1.s, 1000], [W2.s, 500], [W3.s, 2000]] as Array<[string, number]>) insSnap.run(CA, t0 - 60_000, w, j, j);
  let jam = t0;
  const soket: WsPalsu[] = [];
  const kartu: string[] = [];
  let resolve = 0;
  const POOL = pk(9);
  const deps: DepsStream = {
    buatSoket: () => { const w = new WsPalsu(); soket.push(w); return w; },
    url: () => "wss://palsu.invalid",
    resolvePool: async () => { resolve++; return { base: CA, quote: WSOL_MINT, desimalToken: 6 }; },
    hargaSolUsd: () => 100,                 // 0,01 SOL/token × $100 = $1/token
    db: () => db, kirimKartu: (t) => kartu.push(t), now: () => jam,
  };
  const m = new MesinStream(deps, { maksLangganan: 3, maksTradePerDetik: 50, maksAntrean: 100, tulisDetik: 5 });
  m.aturTarget([{ ca: CA, sumber: ["uji:nadir_x"] }]);
  uji("aturTarget → satu soket dibuka", soket.length === 1);
  soket[0]!.buka();
  const sub = soket[0]!.kirim.find((x) => x.method === "logsSubscribe");
  uji("logsSubscribe {mentions:[mint]} dikirim saat soket terbuka", !!sub && JSON.stringify(sub.params[0]) === JSON.stringify({ mentions: [CA] }), sub);
  soket[0]!.balasSemua(55);
  m.detak();
  uji("langganan terkonfirmasi → token ditandai stream (snapshot tidak menghasilkan kejadian dobel)", streamArusAktif("solana", CA, jam));
  const notif = (sig: string, logs: string[], subId = 55, err: unknown = null) => soket[soket.length - 1]!.pesan({ jsonrpc: "2.0", method: "logsNotification", params: { subscription: subId, result: { context: { slot: 1 }, value: { signature: sig, err, logs } } } });
  const ts = Math.floor(jam / 1000);
  notif("sig1", logPump(eventPump(MINT.b, 4_000_000_000n, 400_000_000n, false, W1.b, ts)));
  notif("sigGagal", logPump(eventPump(MINT.b, 4_000_000_000n, 400_000_000n, false, W2.b, ts)), 55, { InstructionError: [0, "x"] });
  jam += 100; m.detak();
  const s1 = m.sesiUji(CA)!;
  uji("W1 (tier A) jual 400/1000 → kejadian KURANGI 40 % di memori, tx gagal diabaikan", m.statistik.trade === 1 && s1.jendela.some((x) => x.k.jenis === "KURANGI" && Math.abs((x.k.pctTas ?? 0) - 40) < 1e-9 && x.k.kelas.includes("BAGUS")), m.statistik);
  uji("kejadian besar (BAGUS jual ≥ 40 %) → kartu dikirim seketika", kartu.length === 1 && /KURANGI 40% tas/.test(kartu[0]!) && /ARUS DOMPET \$STRM/.test(kartu[0]!), kartu);
  const nKej = () => (db.prepare("SELECT COUNT(*) n FROM arus_kejadian WHERE ca = ?").get(CA) as { n: number }).n;
  uji("belum 5 dtk → belum ditulis ke DB (batch)", nKej() === 0);
  jam += 5_000; m.detak();
  const baris = db.prepare("SELECT jenis, pct_tas, usd, profil_json FROM arus_kejadian WHERE ca = ?").get(CA) as { jenis: string; pct_tas: number; usd: number; profil_json: string } | undefined;
  uji("tiap 5 dtk → batch ditulis: KURANGI 40 %, $400, profil_json memuat signature & sumber stream", baris?.jenis === "KURANGI" && Math.abs(baris.pct_tas - 40) < 1e-9 && Math.abs(baris.usd - 400) < 1e-6 && /"sig":"sig1"/.test(baris.profil_json) && /"sumber":"stream"/.test(baris.profil_json), baris);
  uji("arus_state stream tertulis (tingkat PANAS)", ((db.prepare("SELECT COUNT(*) n FROM arus_state WHERE ca = ? AND tingkat = 'PANAS'").get(CA) as { n: number }).n) >= 1);

  // throttle penilaian ≤ 1×/dtk
  jam = Math.ceil(jam / 1000) * 1000 + 10;
  const ev0 = m.statistik.eval;
  notif("sig2", logPump(eventPump(MINT.b, 1_000_000_000n, 100_000_000n, true, W2.b, ts)));
  notif("sig3", logPump(eventPump(MINT.b, 1_000_000_000n, 100_000_000n, true, W2.b, ts)));
  m.detak();
  notif("sig4", logPump(eventPump(MINT.b, 1_000_000_000n, 100_000_000n, true, W2.b, ts)));
  jam += 300; m.detak();
  uji("3 trade dalam 1 dtk → penilaian state hanya 1×", m.statistik.eval - ev0 === 1, { eval: m.statistik.eval - ev0 });
  jam += 800; m.detak();
  uji("detik berikutnya → dinilai lagi (trade tertunda ikut)", m.statistik.eval - ev0 === 2, { eval: m.statistik.eval - ev0 });
  notif("sig2", logPump(eventPump(MINT.b, 1_000_000_000n, 100_000_000n, true, W2.b, ts)));
  const tr0 = m.statistik.trade;
  jam += 50; m.detak();
  uji("signature ganda diabaikan", m.statistik.trade === tr0);

  // batas laju trade/dtk
  m.aturSetelan({ maksLangganan: 3, maksTradePerDetik: 3, maksAntrean: 100, tulisDetik: 5 });
  jam = Math.ceil(jam / 1000) * 1000 + 10;
  for (let i = 0; i < 5; i++) notif(`lj${i}`, logPump(eventPump(MINT.b, 10_000_000n, 1_000_000n, true, pk(30 + i).b, ts)));
  m.detak();
  uji("batas 3 notif/dtk → 3 diproses, 2 menunggu", m.panjangAntrean === 2, m.panjangAntrean);
  jam += 200; m.detak();
  uji("detik yang sama → tetap menunggu (tidak memblokir)", m.panjangAntrean === 2);
  jam += 1000; m.detak();
  uji("detik berikutnya → antrean habis", m.panjangAntrean === 0);
  m.aturSetelan({ maksLangganan: 3, maksTradePerDetik: 50, maksAntrean: 4, tulisDetik: 5 });
  for (let i = 0; i < 6; i++) notif(`bj${i}`, logPump(eventPump(MINT.b, 10_000_000n, 1_000_000n, true, pk(40 + i).b, ts)));
  uji("antrean dibatasi (maks 4) → yang tertua dibuang", m.panjangAntrean === 4 && m.statistik.dibuang === 2, { a: m.panjangAntrean, d: m.statistik.dibuang });
  m.aturSetelan({ maksLangganan: 3, maksTradePerDetik: 50, maksAntrean: 100, tulisDetik: 5 });
  jam += 1000; m.detak();

  // fallback: soket putus → tanda stream dilepas SEGERA → snapshot kembali menghasilkan kejadian
  const raw = (w: string, j: number) => ({ address: w, amount_cur: j, usd_value: j, addr_type: 0, exchange: "", tags: [], maker_token_tags: [] });
  const pos = { chain: "solana", ca: CA, sumber: ["uji"] };
  jam += 1000; m.detak();
  const rAktif = prosesSnapshot(pos, [raw(W1.s, 600), raw(W2.s, 800), raw(W3.s, 1500)], jam);
  uji("stream hidup → beda snapshot TIDAK menghasilkan kejadian (anti dobel) & tanpa kartu", rAktif.kejadianBaru.length === 0 && rAktif.kartu === null, rAktif.kejadianBaru);
  soket[0]!.putus();
  uji("soket putus → tanda stream dilepas seketika (fallback ke snapshot)", !streamArusAktif("solana", CA, jam) && m.statistik.putus === 1);
  jam += 1000;
  const rPutus = prosesSnapshot(pos, [raw(W1.s, 600), raw(W2.s, 800), raw(W3.s, 700)], jam);
  uji("selama putus → beda snapshot kembali menghasilkan kejadian (W3 KURANGI)", rPutus.kejadianBaru.some((k) => k.wallet === W3.s && k.jenis === "KURANGI"), rPutus.kejadianBaru);
  jam += 500; m.detak();
  uji("backoff: < 2 dtk belum menyambung ulang", soket.length === 1);
  jam += 2_000; m.detak();
  uji("backoff lewat → soket baru dibuka", soket.length === 2);
  soket[1]!.buka();
  uji("soket baru → langganan dikirim ulang", soket[1]!.kirim.filter((x) => x.method === "logsSubscribe").length === 1);
  soket[1]!.balasSemua(77);
  jam += 100; m.detak();
  uji("tersambung lagi → token kembali ditandai stream", streamArusAktif("solana", CA, jam));

  // resolve pool PumpSwap sekali, notif menunggu lalu diproses ulang berurutan
  const trAwal = m.statistik.trade;
  const logAmm = (d: string) => [`Program ${PROGRAM_PUMPSWAP} invoke [1]`, "Program log: Instruction: Buy", `Program data: ${d}`, `Program ${PROGRAM_PUMPSWAP} success`];
  notif("amm1", logAmm(eventAmm("BuyEvent", 50_000_000n, 500_000_000n, POOL.b, pk(60).b, ts)), 77);
  notif("amm2", logAmm(eventAmm("SellEvent", 20_000_000n, 200_000_000n, POOL.b, pk(60).b, ts)), 77);
  jam += 1000; m.detak();
  await new Promise((r) => setImmediate(r));
  jam += 1000; m.detak();
  const tasAmm = m.sesiUji(CA)!.tas.tas.get(pk(60).s);
  uji("pool di-resolve SEKALI untuk 2 notif; beli 50 lalu jual 20 → tas 30", resolve === 1 && m.statistik.trade - trAwal === 2 && tasAmm?.jumlah === 30, { resolve, tr: m.statistik.trade - trAwal, tas: tasAmm });

  // cakupan rendah (swap lewat Raydium dominan) → tanda dilepas
  const ray = ["Program 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8 invoke [1]", "Program 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8 success"];
  jam += 61_000; m.detak(); // jendela cakupan baru (trade pump/PumpSwap di atas masuk jendela lama)
  uji("jendela dengan trade terdekode dominan → cakupan normal", !m.sesiUji(CA)!.cakupan.rendah && streamArusAktif("solana", CA, jam));
  for (let i = 0; i < 6; i++) notif(`ray${i}`, ray, 77);
  jam += 1000; m.detak();
  jam += 61_000; m.detak();
  uji("tx DEX lain mendominasi 60 dtk → cakupan rendah, tanda stream dilepas (snapshot ambil alih)", m.sesiUji(CA)!.cakupan.rendah && !streamArusAktif("solana", CA, jam) && m.statistik.tidakTerdekode === 6);

  // batas 3 langganan & berhenti berlangganan
  const lain = [pk(11).s, pk(12).s, pk(13).s, pk(14).s];
  m.aturTarget([{ ca: CA, sumber: ["a"] }, ...lain.map((c) => ({ ca: c, sumber: ["b"] }))]);
  uji("5 target → maks 3 langganan", m.target.length === 3 && soket[1]!.kirim.filter((x) => x.method === "logsSubscribe").length === 3, m.target);
  soket[1]!.balasSemua(200);
  m.aturTarget([{ ca: lain[0]!, sumber: ["b"] }]);
  const unsub = soket[1]!.kirim.filter((x) => x.method === "logsUnsubscribe");
  uji("turun tingkat/posisi tutup → logsUnsubscribe untuk yang dilepas, tanda stream dilepas", m.target.length === 1 && unsub.length === 2 && !streamArusAktif("solana", CA, jam), { target: m.target, unsub: unsub.length });
  m.aturTarget([]);
  uji("tanpa target → soket ditutup", m.sock === null && soket[1]!.readyState === 3);
  m.hentikan();
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
