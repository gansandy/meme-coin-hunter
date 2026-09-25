// UJI VARIAN LIVE TJ (tangga KOL Jewawut, 25 Sep 2026) — npx tsx src2/alat/uji-tangga-live.ts
//
// TANPA jaringan & TANPA transaksi nyata: DB SQLite in-memory (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh), `fetch` global
// diganti tiruan yang HANYA menjawab quote/swap Jupiter tiruan & JSON-RPC getTokenAccountsByOwner tiruan (selain itu MENOLAK dan
// dihitung), koneksi RPC Solana tiruan (kirim/konfirmasi di memori), keypair UJI dibuat di memori (bukan kunci asli, tidak ada
// file kunci dibaca). Eksekusi GMGN (beliLive/jualLive), MC, harga, jam & notify DI-MOCK lewat `_pakaiDepsTjUntukUji`. Config
// hanya diubah DI MEMORI (saveConfig tidak pernah dipanggil).
//
// Yang dijaga: bawaan MATI di semua lapisan; saklar/hanyaData varianIzin/jobIzin tanpa TJ → tidak ada beli (tanpa efek); level
// terisi → tepat satu beli dengan ukuran porsi × modal; level 2–3 menambah ke posisi yang SAMA; tick ganda / paralel / "restart"
// → tidak dobel; anti-kejar MC > level × 1,05 → batal final; isi basi; batas token aktif; tangga lain; klaim basi & galat →
// PERLU_CEK; exit jual SEMUA di 3× rata-rata tertimbang (dua tick), tanpa SL, horizon hanya notifikasi; keluar manual (CLI);
// jalur Jupiter NYATA (tiruan jaringan): beli level + tambah ke posisi yang sama + jual 100 % saldo wallet menutup posisi.
import Database from "better-sqlite3";
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { ConfigSchema, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet } from "../db/database.js";
import { closeLivePosition, getLivePosition, insertLivePosition, insertLiveTrade, tambahModalLivePosition, updateLivePositionAfterSell, updateLiveTrade, type LivePositionRow } from "../db/live.js";
import { alasanBatasLive, alasanTolakTambah, beliLive, kondisiPengaman, porsiSaldoLive, type PermintaanBeli } from "../dagang/eksekutorLive.js";
import { _pakaiDepsJupiterUntukUji } from "../dagang/eksekutorJupiter.js";
import { _pakaiKoneksiUntukUji, keBase58, WSOL_MINT, type KoneksiSol, type TxRespon } from "../dagang/jupiterSolana.js";
import { _pakaiDepsTjUntukUji, ambilKunciToken, barisPmTj, jualTj, lepasKunciToken, mintaKeluarTj, rataTertimbangTj, tjSetelahIsi, tjTick, JOB_LIVE_TJ } from "../dagang/liveTj.js";
import { registerJob, setIzinJob, daftarJobDitolak } from "../scheduler.js";
import type { BarisTanggaKol } from "../belajar/tanggaKol.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};
const dekat = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) < eps;

// ── config bawaan (SEBELUM diubah di memori) ──
console.log("\n0. BAWAAN — MATI di semua lapisan");
{
  const c = getConfig();
  ok("config yang dimuat: tanggaLive.aktif false", c.tanggaLive.aktif === false, JSON.stringify(c.tanggaLive));
  const tl = ConfigSchema.shape.tanggaLive.parse(undefined);
  ok("skema bawaan tanggaLive: aktif false, $20, robinhood+solana, maks 5 token, 3×, anti-kejar 1,05, eksekutor gmgn",
    tl.aktif === false && tl.modalTjUsd === 20 && tl.chains.join(",") === "robinhood,solana" && tl.maksTokenAktif === 5 && tl.tpX === 3 && tl.antiKejarKali === 1.05 && tl.eksekutorSolana === "gmgn", JSON.stringify(tl));
  const hd = ConfigSchema.shape.hanyaData.parse(undefined);
  ok("skema bawaan hanyaData: TJ TIDAK di varianIzin, live-tj TIDAK di jobIzin", !hd.varianIzin.includes("TJ") && !hd.jobIzin.includes(JOB_LIVE_TJ), JSON.stringify(hd.varianIzin));
  ok("config yang dimuat: live-tj tidak di jobIzin & TJ tidak di varianIzin (laptop)", !c.hanyaData.jobIzin.includes(JOB_LIVE_TJ) && !c.hanyaData.varianIzin.includes("TJ"));
  setIzinJob(["tangga-kol", "uji-kertas"]);
  registerJob(JOB_LIVE_TJ, () => 60_000, async () => { throw new Error("UJI: job tidak boleh jalan"); });
  ok("scheduler MODE HANYA DATA: job live-tj tanpa izin → TIDAK didaftarkan", daftarJobDitolak().includes(JOB_LIVE_TJ), daftarJobDitolak().join(","));
  setIzinJob(null);
}

// ── keypair UJI (memori) & jaringan tiruan (hanya Jupiter + saldo token RPC) ──
const kp = Keypair.generate();
const PK = kp.publicKey.toBase58();
const HARGA_SOL = 150;
const DES = 6;
const fetchAsli = globalThis.fetch;
let nFetchDitolak = 0;
let quoteOut = "1000000000";
let terakhirQuote: { input: string; output: string; amount: bigint; out: bigint } | null = null;
const saldoRpc = new Map<string, bigint>();
function txUji(payer: string): string {
  const pk = new PublicKey(payer);
  const msg = new TransactionMessage({ payerKey: pk, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: pk, toPubkey: pk, lamports: 1 })] }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(msg).serialize()).toString("base64");
}
const json = (x: unknown): Response => new Response(JSON.stringify(x), { status: 200, headers: { "Content-Type": "application/json" } });
globalThis.fetch = (async (masukan: unknown, init?: { method?: string; body?: string }) => {
  const url = String(masukan);
  if (url.startsWith("https://lite-api.jup.ag/swap/v1/quote")) {
    const u = new URL(url);
    const input = u.searchParams.get("inputMint")!, output = u.searchParams.get("outputMint")!, amount = u.searchParams.get("amount")!;
    const out = input === WSOL_MINT ? BigInt(quoteOut) : BigInt(amount) * 10n;
    terakhirQuote = { input, output, amount: BigInt(amount), out };
    return json({ inputMint: input, outputMint: output, inAmount: amount, outAmount: out.toString(), otherAmountThreshold: "1", swapMode: "ExactIn", slippageBps: 300, priceImpactPct: "0.01", routePlan: [{ swapInfo: { label: "Raydium" }, percent: 100 }] });
  }
  if (url === "https://lite-api.jup.ag/swap/v1/swap" && init?.method === "POST") {
    const b = JSON.parse(init.body ?? "{}") as { userPublicKey: string };
    return json({ swapTransaction: txUji(b.userPublicKey), lastValidBlockHeight: 1_000, prioritizationFeeLamports: 50_000 });
  }
  if (init?.method === "POST" && init.body && /getTokenAccountsByOwner/.test(init.body)) {
    const b = JSON.parse(init.body) as { params: [string, { mint: string }] };
    const s = saldoRpc.get(b.params[0]) ?? 0n;
    return json({ jsonrpc: "2.0", id: 1, result: { value: s > 0n ? [{ pubkey: "akun", account: { data: { parsed: { info: { mint: b.params[1].mint, owner: b.params[0], tokenAmount: { amount: s.toString(), decimals: DES } } } } } }] : [] } });
  }
  nFetchDitolak++;
  throw new Error(`UJI: jaringan DILARANG (${url.slice(0, 80)})`);
}) as typeof fetch;

let nKirim = 0;
const rantai = new Map<string, TxRespon>();
const saldoTok = new Map<string, bigint>();
const FEE = 55_000;
function efekTx(sig: string, mint: string): void {
  const q = terakhirQuote!;
  const pre = saldoTok.get(PK) ?? 0n;
  const kunci = [{ toString: () => PK }];
  const beli = q.input === WSOL_MINT;
  const post = beli ? pre + q.out : pre - q.amount;
  const t: TxRespon = { meta: { err: null, fee: FEE, preBalances: [5_000_000_000], postBalances: [beli ? 5_000_000_000 - Number(q.amount) - FEE : 5_000_000_000 + Number(q.out) - FEE],
    preTokenBalances: pre > 0n ? [{ mint, owner: PK, uiTokenAmount: { amount: pre.toString() } }] : [], postTokenBalances: [{ mint, owner: PK, uiTokenAmount: { amount: post.toString() } }] }, transaction: { message: { staticAccountKeys: kunci } } };
  saldoTok.set(PK, post); saldoRpc.set(PK, post);
  rantai.set(sig, t);
}
let MINT_AKTIF = "";
const koneksiUji: KoneksiSol = {
  sendRawTransaction: async (raw) => { nKirim++; const tx = VersionedTransaction.deserialize(raw); const sig = keBase58(tx.signatures[0]!); efekTx(sig, MINT_AKTIF); return sig; },
  confirmTransaction: async () => ({ value: { err: null } }),
  getTransaction: async (sig) => rantai.get(sig) ?? null,
  simulateTransaction: async () => ({ value: { err: null, logs: [], unitsConsumed: 1 } }),
  getBlockHeight: async () => 500,
};
_pakaiKoneksiUntukUji(koneksiUji);
const notifs: string[] = [];
_pakaiDepsJupiterUntukUji({
  muatKeypair: async () => kp, pubkeySimulasi: async () => PK, hargaSol: async () => HARGA_SOL, saldoSol: async () => 5_000_000_000n,
  saldoToken: async (w) => saldoTok.get(w) ?? 0n, desimal: async () => DES, gerbangV2: async () => null, gerbangToken: async () => null,
  batasKonfirmasiMs: 60, notify: (t) => { notifs.push(t); },
});

// ── config di memori saja ──
const cfg = getConfig();
const gAwal = JSON.parse(JSON.stringify(cfg.gmgnTrade)) as typeof cfg.gmgnTrade;
const hdAwal = JSON.parse(JSON.stringify(cfg.hanyaData)) as typeof cfg.hanyaData;
const tlAwal = JSON.parse(JSON.stringify(cfg.tanggaLive)) as typeof cfg.tanggaLive;
function aturConfig(): void {
  Object.assign(cfg.gmgnTrade, JSON.parse(JSON.stringify(gAwal)));
  cfg.hanyaData.aktif = false; cfg.hanyaData.varianIzin = []; cfg.hanyaData.jobIzin = [...hdAwal.jobIzin];
  cfg.tanggaLive = { aktif: true, modalTjUsd: 20, chains: ["robinhood", "solana"], maksTokenAktif: 5, tpX: 3, antiKejarKali: 1.05, maksUmurIsiMenit: 30, horizonHari: 14, eksekutorSolana: "gmgn", exitMode: "semua", modalDuluX: 2, porsiModalDulu: 0.5, moonbagX: 10, dariConvictionChains: [] };
  const g = cfg.gmgnTrade;
  g.aktif = true; g.konfirmasi = false; g.chains = ["robinhood", "solana"]; g.walletSolana = "WalletGmgnUji1111111111111111111111111111111";
  g.maksPosisiLive = 20; g.maksBeliPerJam = 100; g.maksPosisiChain = { solana: 20, robinhood: 20 }; g.maksBeliPerJamChain = { solana: 100, robinhood: 100 }; g.maksBeliPerTokenPerHari = 1;
  g.maksRugiHarianChainUsd = {}; g.maksRugi7HariChainUsd = {}; g.maksRugiHarianUsd = 1_000; g.modalPctSaldo = {};
}

// ── mock eksekusi GMGN & pasar ──
let jam = Date.now();
let liveNyala = true;
let mcKini: number | null = 15_000_000;
let harga = 0.01;             // harga token kini
let hargaIsiBeli = 0.01;      // harga isi beli tiruan berikutnya (untuk rata-rata tertimbang)
let beliPerilaku: "sukses" | "null" | "lempar" = "sukses";
let jualPerilaku: "sukses" | "gagal" = "sukses";
const beliPanggil: PermintaanBeli[] = [];
const jualPanggil: Array<{ id: number; fraction: number; alasan: string }> = [];

function beliMock(p: PermintaanBeli): Promise<LivePositionRow | null> {
  beliPanggil.push(p);
  if (beliPerilaku === "null") return Promise.resolve(null);
  if (beliPerilaku === "lempar") return Promise.reject(new Error("uji: galat sesudah swap"));
  if (alasanTolakTambah(p)) return Promise.resolve(null);
  const lp = p.tambahKeLpId !== undefined ? tambahModalLivePosition(p.tambahKeLpId, p.usd, 0.01)
    : insertLivePosition({ positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, varian: p.varian, usdIn: p.usd, nativeIn: 0.01 });
  const tr = insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, side: "BUY", bps: null, usd: p.usd, nativeAmount: 0.01, reason: `${p.varian}: ${p.alasan}`, status: "SUKSES" });
  updateLiveTrade(tr, { tokenAmount: String(Math.round((p.usd / hargaIsiBeli) * 1e6)), priceUsd: hargaIsiBeli });
  return Promise.resolve(lp);
}
function jualMock(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id)!;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return Promise.resolve(false);
  jualPanggil.push({ id: lp.id, fraction, alasan });
  if (jualPerilaku === "gagal") return Promise.resolve(false);
  if (fraction < 1) { // jual sebagian ("modal dulu"): sisa_bps berkurang, posisi tetap OPEN
    updateLivePositionAfterSell(lp.id, Math.round(lp.sisa_bps * (1 - fraction)), lp.usd_in * 2 * fraction, 0);
    return Promise.resolve(true);
  }
  updateLivePositionAfterSell(lp.id, 0, lp.usd_in * 3, 0);
  const s = getLivePosition(lp.id)!;
  closeLivePosition(lp.id, s.usd_out - s.usd_in, null);
  return Promise.resolve(true);
}
const depsMock = {
  sekarang: () => jam, liveAktif: () => liveNyala, adaKunciApi: () => true,
  mc: async () => mcKini, beliLive: beliMock, jualLive: jualMock, pulihkanJupiter: async () => 0,
  simulasiBeli: async () => ({ ok: true, ringkas: "uji simulasi" }),
  hargaKini: async () => harga, desimal: async () => 6, notify: (t: string) => { notifs.push(t); },
};
_pakaiDepsTjUntukUji(depsMock);

function dbBaru(): Database.Database {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  _pakaiDbUntukUji(d);
  aturConfig();
  beliPanggil.length = 0; jualPanggil.length = 0; notifs.length = 0;
  liveNyala = true; mcKini = 15_000_000; harga = 0.01; hargaIsiBeli = 0.01; beliPerilaku = "sukses"; jualPerilaku = "sukses"; jam = Date.now();
  return d;
}
const LEVEL_RH = [15_000_000, 11_000_000, 6_000_000];
function tangga(d: Database.Database, ca: string, chain = "robinhood", level = LEVEL_RH, porsi = [0.1, 0.2, 0.7], sumber = "lord_jewawut"): number {
  const r = d.prepare(`INSERT INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[null,null,null]', ?, 'menunggu')`).run(sumber, chain, ca, ca.slice(0, 6).toUpperCase(), jam - 3_600_000 + Math.floor(Math.random() * 1000), jam + 14 * 86_400_000, JSON.stringify(level), JSON.stringify(porsi), level[0]! * 1.3);
  return Number(r.lastInsertRowid);
}
/** Paper tangga mengisi level `i` di MC `mc` pada waktu `pada` (seperti tanggaKolTick). */
function isi(d: Database.Database, id: number, i: number, mc: number, pada = jam): void {
  const r = d.prepare("SELECT terisi FROM tangga_kol WHERE id = ?").get(id) as { terisi: string };
  const t = JSON.parse(r.terisi) as Array<unknown>;
  t[i] = { pada, mc };
  const n = t.filter((x) => x !== null).length;
  d.prepare("UPDATE tangga_kol SET terisi = ?, status = ? WHERE id = ?").run(JSON.stringify(t), n === t.length ? "penuh" : "sebagian", id);
}
const baris = (d: Database.Database, id: number): BarisTanggaKol => d.prepare("SELECT * FROM tangga_kol WHERE id = ?").get(id) as BarisTanggaKol;
const statusLv = (d: Database.Database, id: number, lv: number): string | undefined => (d.prepare("SELECT status FROM tangga_live WHERE tangga_id = ? AND level = ?").get(id, lv) as { status: string } | undefined)?.status;
const nRows = (d: Database.Database): number => (d.prepare("SELECT COUNT(*) n FROM tangga_live").get() as { n: number }).n;
const tjBuka = (d: Database.Database): LivePositionRow[] => d.prepare("SELECT * FROM live_positions WHERE varian = 'TJ' AND status = 'OPEN'").all() as LivePositionRow[];

console.log("\n1. SAKLAR — tidak ada beli, tidak ada baris");
{
  const d = dbBaru();
  const id = tangga(d, "0xsaklar00000000000000000000000000000001");
  isi(d, id, 0, 14_900_000);
  cfg.tanggaLive.aktif = false;
  await tjTick();
  let r = await tjSetelahIsi(baris(d, id), 0);
  ok("tanggaLive.aktif false → diam (tick & langsung)", r.hasil === "diam" && /tanggaLive mati/.test(r.alasan ?? ""), JSON.stringify(r));
  cfg.tanggaLive.aktif = true; cfg.hanyaData.aktif = true; cfg.hanyaData.varianIzin = [];
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("MODE HANYA DATA, varianIzin tanpa TJ → diam", r.hasil === "diam" && /varianIzin/.test(r.alasan ?? ""), JSON.stringify(r));
  cfg.hanyaData.varianIzin = ["TJ"]; cfg.hanyaData.jobIzin = hdAwal.jobIzin.filter((j) => j !== JOB_LIVE_TJ);
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("MODE HANYA DATA, varianIzin TJ tapi jobIzin tanpa live-tj → diam", r.hasil === "diam" && /jobIzin/.test(r.alasan ?? ""), JSON.stringify(r));
  cfg.hanyaData.varianIzin = ["CV"]; cfg.hanyaData.jobIzin = [...hdAwal.jobIzin, JOB_LIVE_TJ];
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("izin varian lain (CV) tidak membuka TJ", r.hasil === "diam", JSON.stringify(r));
  cfg.hanyaData.aktif = false;
  liveNyala = false;
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("gmgnTrade mati/dijeda → diam", r.hasil === "diam", JSON.stringify(r));
  liveNyala = true; cfg.gmgnTrade.chains = ["solana"];
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("robinhood tidak di gmgnTrade.chains → diam", r.hasil === "diam", JSON.stringify(r));
  cfg.gmgnTrade.chains = ["robinhood", "solana"]; cfg.tanggaLive.chains = ["solana"];
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("robinhood tidak di tanggaLive.chains → diam", r.hasil === "diam", JSON.stringify(r));
  cfg.tanggaLive.chains = ["robinhood", "solana"]; cfg.gmgnTrade.konfirmasi = true;
  r = await tjSetelahIsi(baris(d, id), 0);
  ok("mode konfirmasi tombol → diam", r.hasil === "diam", JSON.stringify(r));
  cfg.gmgnTrade.konfirmasi = false;
  ok("TIDAK ada beliLive dipanggil", beliPanggil.length === 0, String(beliPanggil.length));
  ok("TIDAK ada baris tangga_live (saklar = tanpa efek)", nRows(d) === 0, String(nRows(d)));
}

console.log("\n2. BELI — level terisi → tepat satu beli, ukuran porsi × modal");
{
  const d = dbBaru();
  const ca = "0xsatu000000000000000000000000000000000001";
  const id = tangga(d, ca);
  await tjTick();
  ok("belum ada level terisi → tidak beli (bukan saat tangga dibuat)", beliPanggil.length === 0 && nRows(d) === 0);
  isi(d, id, 0, 14_900_000); mcKini = 15_200_000;
  await tjTick();
  const p = beliPanggil[0];
  ok("satu beli", beliPanggil.length === 1, String(beliPanggil.length));
  ok("beliLive: varian TJ, $2 (= $20 × 10 %), posId null, tanpa SL, tanpa TP server, level baru (tanpa tambah)",
    !!p && p.varian === "TJ" && dekat(p.usd, 2) && p.posId === null && p.slPct === null && Array.isArray(p.tps) && p.tps.length === 0 && p.tambahKeLpId === undefined, JSON.stringify(p));
  ok("beliLive: mcapMaksUsd = level × 1,05 (anti-kejar ikut dicek pada harga quote)", !!p && dekat(p.mcapMaksUsd ?? 0, 15_750_000, 1e-3), String(p?.mcapMaksUsd));
  ok("kondisiPengaman TJ = null (tanpa order GMGN/SL)", kondisiPengaman(p!) === null);
  const row = d.prepare("SELECT * FROM tangga_live WHERE tangga_id = ? AND level = 0").get(id) as { status: string; live_position_id: number; mc_eksekusi: number; usd: number };
  ok("tangga_live BELI + live_position_id + mc_eksekusi", row.status === "BELI" && !!row.live_position_id && row.mc_eksekusi === 15_200_000 && dekat(row.usd, 2), JSON.stringify(row));
  ok("notify TJ per beli", notifs.some((t) => /🪜 TJ/.test(t) && /level 1\/3/.test(t)), notifs.join(" | "));
  for (let i = 0; i < 3; i++) await tjTick();
  await Promise.all([tjTick(), tjTick(), tjTick()]);
  ok("tick berulang & paralel → tetap satu beli", beliPanggil.length === 1, String(beliPanggil.length));
  // "restart": tidak ada status di memori — pemanggilan langsung (proses lain) berhenti di klaim DB
  const r2 = await tjSetelahIsi(baris(d, id), 0);
  ok("pemanggilan ulang (restart / proses lain) → 'sudah'", r2.hasil === "sudah" && beliPanggil.length === 1, JSON.stringify(r2));
  // balapan dua pemanggil untuk level baru
  isi(d, id, 1, 10_900_000); mcKini = 11_000_000;
  const dua = await Promise.all([tjSetelahIsi(baris(d, id), 1), tjSetelahIsi(baris(d, id), 1)]);
  ok("balapan dua pemanggil level 2 → tepat satu beli", dua.filter((x) => x.hasil === "beli").length === 1 && beliPanggil.length === 2, JSON.stringify(dua));
}

console.log("\n3. TAMBAH — level 2–3 menambah ke posisi yang SAMA; rata-rata tertimbang");
{
  const d = dbBaru();
  const ca = "0xtambah00000000000000000000000000000001";
  const id = tangga(d, ca);
  hargaIsiBeli = 0.03; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  const lp1 = tjBuka(d)[0]!;
  hargaIsiBeli = 0.02; isi(d, id, 1, 10_800_000); mcKini = 10_800_000; await tjTick();
  hargaIsiBeli = 0.01; isi(d, id, 2, 5_900_000); mcKini = 5_900_000; await tjTick();
  ok("tiga beli: $2, $4, $14", beliPanggil.length === 3 && dekat(beliPanggil[0]!.usd, 2) && dekat(beliPanggil[1]!.usd, 4) && dekat(beliPanggil[2]!.usd, 14), beliPanggil.map((b) => b.usd).join(","));
  ok("level 2 & 3 dikirim sebagai tambahan ke posisi level 1", beliPanggil[1]!.tambahKeLpId === lp1.id && beliPanggil[2]!.tambahKeLpId === lp1.id, JSON.stringify(beliPanggil.map((b) => b.tambahKeLpId)));
  const buka = tjBuka(d);
  ok("tetap SATU posisi TJ terbuka, usd_in $20", buka.length === 1 && buka[0]!.id === lp1.id && dekat(buka[0]!.usd_in, 20), JSON.stringify(buka.map((x) => [x.id, x.usd_in])));
  ok("tangga_live: tiga BELI menunjuk posisi yang sama", (d.prepare("SELECT COUNT(*) n FROM tangga_live WHERE tangga_id = ? AND status = 'BELI' AND live_position_id = ?").get(id, lp1.id) as { n: number }).n === 3);
  const rata = await rataTertimbangTj(buka[0]!);
  // token: 2/0,03 + 4/0,02 + 14/0,01 = 66,67 + 200 + 1400 = 1666,67 → rata = 20 / 1666,67 = 0,012
  ok("rata-rata tertimbang = Σ USD ÷ Σ token = 0,012", rata !== null && dekat(rata, 0.012, 1e-9), String(rata));
  ok("posisi baru tidak dihitung ulang: batas 'satu beli per token per hari' tidak menghalangi level tambahan", beliPanggil.length === 3 && cfg.gmgnTrade.maksBeliPerTokenPerHari === 1);
  ok("alasanBatasLive: tanpa opsi → token sudah dibeli hari ini; opsi tambah → boleh", /sudah dibeli live/.test(alasanBatasLive("robinhood", ca) ?? "") && alasanBatasLive("robinhood", ca, { tambah: true }) === null, alasanBatasLive("robinhood", ca) ?? "null");
  // gap-down: dua level terisi pada langkah yang sama → level 1 membuka posisi, level 2 menambah
  const d2 = dbBaru();
  const id2 = tangga(d2, "0xgapdown000000000000000000000000000001");
  isi(d2, id2, 0, 9_000_000); isi(d2, id2, 1, 9_000_000); mcKini = 9_000_000;
  await tjTick();
  ok("gap-down 2 level dalam satu tick → 2 beli ($2 lalu $4 tambahan), satu posisi", beliPanggil.length === 2 && beliPanggil[1]!.tambahKeLpId !== undefined && tjBuka(d2).length === 1 && dekat(tjBuka(d2)[0]!.usd_in, 6), JSON.stringify(beliPanggil.map((b) => [b.usd, b.tambahKeLpId])));
  ok("alasanTolakTambah: posisi tutup / token lain ditolak", (() => { const lp = tjBuka(d2)[0]!; const lain = alasanTolakTambah({ posId: null, chain: "robinhood", address: "0xlain", symbol: null, usd: 1, varian: "TJ", alasan: "", tambahKeLpId: lp.id }); closeLivePosition(lp.id, 0, null); const tutup = alasanTolakTambah({ posId: null, chain: "robinhood", address: lp.token_address, symbol: null, usd: 1, varian: "TJ", alasan: "", tambahKeLpId: lp.id }); return !!lain && /token lain/.test(lain) && !!tutup && /tutup/.test(tutup); })());
}

console.log("\n4. ANTI-KEJAR, isi basi, MC tak terbaca");
{
  const d = dbBaru();
  const id = tangga(d, "0xkejar0000000000000000000000000000000001");
  isi(d, id, 0, 14_900_000); mcKini = 15_760_000; // > 15M × 1,05 = 15,75M
  await tjTick();
  ok("MC saat eksekusi 15,76M > 15,75M → LEWAT anti-kejar, tanpa beli", statusLv(d, id, 0) === "LEWAT" && beliPanggil.length === 0 && /anti-kejar/.test((d.prepare("SELECT alasan FROM tangga_live WHERE tangga_id = ?").get(id) as { alasan: string }).alasan));
  mcKini = 14_000_000; await tjTick(); await tjTick();
  ok("level yang batal TIDAK dibeli belakangan walau MC turun lagi (final)", beliPanggil.length === 0);
  const id2 = tangga(d, "0xpas00000000000000000000000000000000001");
  isi(d, id2, 0, 14_900_000); mcKini = 15_750_000;
  await tjTick();
  ok("MC tepat 15,75M (= level × 1,05) → boleh beli", beliPanggil.length === 1 && statusLv(d, id2, 0) === "BELI");
  const id3 = tangga(d, "0xbasi0000000000000000000000000000000001");
  isi(d, id3, 0, 14_000_000, jam - 31 * 60_000); mcKini = 14_000_000;
  await tjTick();
  ok("level terisi 31 mnt lalu (live mati saat itu) → LEWAT isi basi", statusLv(d, id3, 0) === "LEWAT" && beliPanggil.length === 1);
  const id4 = tangga(d, "0xmcnull00000000000000000000000000000001");
  isi(d, id4, 0, 14_000_000); mcKini = null;
  await tjTick();
  ok("MC tak terbaca → diam TANPA klaim (dicoba lagi)", statusLv(d, id4, 0) === undefined && beliPanggil.length === 1);
  mcKini = 14_100_000; await tjTick();
  ok("tick berikutnya MC terbaca → beli", statusLv(d, id4, 0) === "BELI" && beliPanggil.length === 2);
}

console.log("\n5. GERBANG — token aktif, tangga lain, gagal/galat, klaim basi, kunci token");
{
  const d = dbBaru();
  cfg.tanggaLive.maksTokenAktif = 1;
  const a = tangga(d, "0xaaaa000000000000000000000000000000000001");
  const b = tangga(d, "0xbbbb000000000000000000000000000000000001");
  isi(d, a, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  isi(d, b, 0, 14_000_000); await tjTick();
  ok("maksTokenAktif 1 → token kedua LEWAT (penuh)", statusLv(d, b, 0) === "LEWAT" && beliPanggil.length === 1);
  isi(d, a, 1, 10_000_000); mcKini = 10_000_000; await tjTick();
  ok("level tambahan token yang SAMA tetap boleh (bukan token baru)", statusLv(d, a, 1) === "BELI" && beliPanggil.length === 2);
  cfg.tanggaLive.maksTokenAktif = 5;
  const a2 = tangga(d, "0xaaaa000000000000000000000000000000000001", "robinhood", LEVEL_RH, [0.1, 0.2, 0.7], "kol_lain");
  isi(d, a2, 0, 10_000_000); await tjTick();
  ok("tangga LAIN untuk token yang sudah punya posisi TJ → LEWAT", statusLv(d, a2, 0) === "LEWAT" && beliPanggil.length === 2);
  const d2 = dbBaru();
  beliPerilaku = "null";
  const c = tangga(d2, "0xcccc000000000000000000000000000000000001");
  isi(d2, c, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  ok("beliLive ditolak (null) → GAGAL", statusLv(d2, c, 0) === "GAGAL");
  beliPerilaku = "sukses"; await tjTick(); await tjTick();
  ok("level GAGAL tidak dibeli ulang", beliPanggil.length === 1);
  beliPerilaku = "lempar";
  const e = tangga(d2, "0xeeee000000000000000000000000000000000001");
  isi(d2, e, 0, 14_000_000); await tjTick();
  ok("beliLive melempar → PERLU_CEK + notify, tidak diulang", statusLv(d2, e, 0) === "PERLU_CEK" && notifs.some((t) => /PERLU_CEK/.test(t)));
  beliPerilaku = "sukses"; await tjTick();
  ok("sesudah galat: tidak ada beli ulang", beliPanggil.length === 2);
  // klaim basi (proses mati di tengah beli)
  d2.prepare("INSERT INTO tangga_live (tangga_id, level, chain, ca, pada, status) VALUES (999, 0, 'robinhood', '0xbasi', ?, 'KLAIM')").run(jam);
  jam += 11 * 60_000; await tjTick();
  ok("klaim basi > 10 mnt → PERLU_CEK + notify (tidak diulang)", (d2.prepare("SELECT status FROM tangga_live WHERE tangga_id = 999").get() as { status: string }).status === "PERLU_CEK" && notifs.some((t) => /proses berhenti di tengah beli/.test(t)));
  jam = Date.now();
  // kunci token dipegang proses lain (jual/keluar berjalan) → klaim dilepas, dicoba lagi sesudah kunci lepas
  const f = tangga(d2, "0xffff000000000000000000000000000000000001");
  isi(d2, f, 0, 14_000_000);
  ok("ambil kunci token (proses lain)", ambilKunciToken("robinhood", "0xffff000000000000000000000000000000000001", "lain"));
  const n0 = beliPanggil.length;
  await tjTick();
  ok("kunci dipegang → tidak beli, klaim dilepas", beliPanggil.length === n0 && statusLv(d2, f, 0) === undefined);
  lepasKunciToken("robinhood", "0xffff000000000000000000000000000000000001", "lain");
  await tjTick();
  ok("kunci lepas → beli sekali", beliPanggil.length === n0 + 1 && statusLv(d2, f, 0) === "BELI");
}

console.log("\n6. EXIT — jual SEMUA di 3× rata-rata tertimbang (dua tick), tanpa SL, horizon hanya notifikasi");
{
  const d = dbBaru();
  const ca = "0xexit0000000000000000000000000000000001";
  const id = tangga(d, ca);
  hargaIsiBeli = 0.03; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  hargaIsiBeli = 0.02; isi(d, id, 1, 10_900_000); mcKini = 10_900_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  // rata = 6 / (66,67 + 200) = 0,0225 → target 0,0675
  harga = 0.0674; await tjTick(); await tjTick(); await tjTick();
  ok("2,99× berulang → tidak menjual", jualPanggil.length === 0);
  harga = 0.0001; for (let i = 0; i < 4; i++) await tjTick();
  ok("harga −99 % (tanpa stop loss) → TIDAK dijual", jualPanggil.length === 0 && getLivePosition(lp.id)!.status === "OPEN");
  harga = 0.0675; await tjTick();
  ok("3× tick pertama → belum menjual", jualPanggil.length === 0);
  await tjTick();
  ok("3× tick kedua → jual 100 % (semua level) sekali", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 1 && /TJ_3X/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));
  ok("posisi CLOSED + notify keluar", getLivePosition(lp.id)!.status === "CLOSED" && notifs.some((t) => /KELUAR 100 %/.test(t)));
  ok("level 3 yang belum terisi ditutup (TUTUP)", statusLv(d, id, 2) === "TUTUP");
  isi(d, id, 2, 5_000_000); mcKini = 5_000_000; for (let i = 0; i < 3; i++) await tjTick();
  ok("sesudah keluar: level 3 terisi TIDAK dibeli, tidak ada jual lagi", beliPanggil.length === 2 && jualPanggil.length === 1, `${beliPanggil.length} ${jualPanggil.length}`);
  // horizon
  const d2 = dbBaru();
  const h = tangga(d2, "0xhoriz000000000000000000000000000000001");
  isi(d2, h, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  const lpH = tjBuka(d2)[0]!;
  harga = 0.015; jam += 13 * 86_400_000; await tjTick();
  ok("hari ke-13 → tanpa notifikasi horizon", !notifs.some((t) => /NILAI ULANG/.test(t)));
  jam += 86_400_000 + 60_000; await tjTick(); await tjTick();
  ok("hari ke-14 → notifikasi NILAI ULANG sekali, TIDAK dijual", notifs.filter((t) => /NILAI ULANG/.test(t)).length === 1 && jualPanggil.length === 0 && getLivePosition(lpH.id)!.status === "OPEN");
  ok("barisPmTj memuat posisi terbuka", barisPmTj().some((b) => new RegExp(`#${lpH.id}`).test(b)), barisPmTj().join(" | "));
}

console.log("\n6b. EXIT GAYA JEWAWUT (modalDulu): jual 50 % di 2× rata-rata, sisa di 10×, tanpa SL");
{
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "modalDulu";
  const ca = "0xmodal00000000000000000000000000000000001";
  const id = tangga(d, ca);
  hargaIsiBeli = 0.01; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  harga = 0.0199; await tjTick(); await tjTick();
  ok("1,99× → tidak menjual", jualPanggil.length === 0);
  harga = 0.001; for (let i = 0; i < 3; i++) await tjTick();
  ok("turun −90 % → tetap TIDAK dijual (tanpa SL)", jualPanggil.length === 0 && getLivePosition(lp.id)!.status === "OPEN");
  harga = 0.02; await tjTick();
  ok("2× tick pertama → belum menjual", jualPanggil.length === 0);
  await tjTick();
  ok("2× tick kedua → jual 50 % sekali (TJ_MODAL), posisi tetap OPEN", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 0.5 && /TJ_MODAL/.test(jualPanggil[0]!.alasan) && getLivePosition(lp.id)!.status === "OPEN", JSON.stringify(jualPanggil));
  ok("notify AMBIL MODAL", notifs.some((t) => /AMBIL MODAL 50 %/.test(t)));
  harga = 0.05; for (let i = 0; i < 3; i++) await tjTick();
  ok("5× sesudah ambil modal → tidak menjual lagi", jualPanggil.length === 1);
  harga = 0.1; await tjTick(); await tjTick();
  ok("10× dua tick → jual SISA 100 % (TJ_MOONBAG), CLOSED", jualPanggil.length === 2 && jualPanggil[1]!.fraction === 1 && /TJ_MOONBAG/.test(jualPanggil[1]!.alasan) && getLivePosition(lp.id)!.status === "CLOSED", JSON.stringify(jualPanggil));
  ok("level sisa ditutup sesudah ambil modal", statusLv(d, id, 1) === "TUTUP" && statusLv(d, id, 2) === "TUTUP");
  const bawaan = ConfigSchema.shape.tanggaLive.parse(undefined);
  ok("bawaan config = modalDulu 2×/50 %/10×", bawaan.exitMode === "modalDulu" && bawaan.modalDuluX === 2 && bawaan.porsiModalDulu === 0.5 && bawaan.moonbagX === 10);
  cfg.tanggaLive.exitMode = "semua";
}

console.log("\n7. KELUAR MANUAL (CLI tangga-kol.ts keluar <ca> --ya) & jual gagal");
{
  const d = dbBaru();
  const ca = "0xmanual00000000000000000000000000000001";
  const id = tangga(d, ca);
  isi(d, id, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  const r = mintaKeluarTj(ca.toUpperCase().replace("0X", "0x"), "Jewawut exit 20M");
  ok("mintaKeluarTj: posisi ditemukan (huruf besar/kecil), level 2–3 ditutup", r.posisi.length === 1 && r.levelDitutup === 2 && statusLv(d, id, 1) === "TUTUP" && statusLv(d, id, 2) === "TUTUP", JSON.stringify(r));
  ok("permintaan tercatat, belum dijual sebelum tick", !!kvGet(`live_tj_keluar_${lp.id}`) && jualPanggil.length === 0);
  cfg.tanggaLive.aktif = false; // saklar beli mati → exit tetap jalan
  await tjTick();
  ok("tick job: jual 100 % 'TJ_KELUAR manual' walau saklar beli mati", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 1 && /TJ_KELUAR manual: Jewawut exit 20M/.test(jualPanggil[0]!.alasan) && getLivePosition(lp.id)!.status === "CLOSED", JSON.stringify(jualPanggil));
  ok("permintaan dihapus sesudah terjual", !kvGet(`live_tj_keluar_${lp.id}`));
  cfg.tanggaLive.aktif = true;
  isi(d, id, 1, 10_000_000); mcKini = 10_000_000; await tjTick();
  ok("sesudah keluar manual: level 2 terisi TIDAK dibeli", beliPanggil.length === 1);
  // jual gagal berulang → notifikasi dibatasi, dicoba lagi tiap 30 mnt
  const d2 = dbBaru();
  const g = tangga(d2, "0xgagal0000000000000000000000000000000001");
  isi(d2, g, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  const lpG = tjBuka(d2)[0]!;
  mintaKeluarTj("0xgagal0000000000000000000000000000000001", "uji gagal");
  jualPerilaku = "gagal";
  for (let i = 0; i < 8; i++) await tjTick();
  ok("jual gagal: 5 percobaan lalu ditahan (tidak membanjiri), notify sekali", jualPanggil.length === 5 && notifs.filter((t) => /jual gagal 5×/.test(t)).length === 1, `${jualPanggil.length}`);
  jam += 31 * 60_000; jualPerilaku = "sukses"; await tjTick();
  ok("30 mnt kemudian dicoba lagi → terjual", jualPanggil.length === 6 && getLivePosition(lpG.id)!.status === "CLOSED");
  // kunci token dipegang (beli sedang berjalan) → jual menunggu
  const d3 = dbBaru();
  const k = tangga(d3, "0xkunci0000000000000000000000000000000001");
  isi(d3, k, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  const lpK = tjBuka(d3)[0]!;
  ambilKunciToken("robinhood", lpK.token_address, "lain");
  ok("jualTj saat kunci dipegang proses lain → tidak menjual", (await jualTj(lpK, "uji")) === false && jualPanggil.length === 0);
  lepasKunciToken("robinhood", lpK.token_address, "lain");
}

console.log("\n8. MODE HANYA DATA — hanya dengan varianIzin TJ DAN jobIzin live-tj; pintu pusat beliLive");
{
  const d = dbBaru();
  cfg.hanyaData.aktif = true; cfg.hanyaData.varianIzin = ["TJ"]; cfg.hanyaData.jobIzin = [...hdAwal.jobIzin, JOB_LIVE_TJ];
  const id = tangga(d, "0xizin00000000000000000000000000000000001");
  isi(d, id, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  ok("hanyaData aktif + varianIzin TJ + jobIzin live-tj → beli", beliPanggil.length === 1 && statusLv(d, id, 0) === "BELI");
  const f0 = nFetchDitolak;
  const lpLain = await beliLive({ posId: null, chain: "robinhood", address: "0xlain", symbol: "LAIN", usd: 10, varian: "F4R", alasan: "uji" });
  ok("pintu pusat: varian F4R di MODE HANYA DATA → ditolak tanpa jaringan", lpLain === null && nFetchDitolak === f0);
  cfg.hanyaData.varianIzin = [];
  const lpTj = await beliLive({ posId: null, chain: "robinhood", address: "0xtj", symbol: "TJX", usd: 2, varian: "TJ", alasan: "uji" });
  ok("pintu pusat: varian TJ tanpa varianIzin → ditolak tanpa jaringan (walau dipanggil langsung)", lpTj === null && nFetchDitolak === f0);
  cfg.hanyaData.aktif = false;
}

console.log("\n9. JUPITER (jalur NYATA, jaringan tiruan) — beli level, tambah ke posisi yang sama, jual 100 % saldo wallet");
{
  const d = dbBaru();
  const MINT = Keypair.generate().publicKey.toBase58();
  MINT_AKTIF = MINT; saldoTok.clear(); saldoRpc.clear(); rantai.clear();
  cfg.tanggaLive.eksekutorSolana = "jupiter";
  // beliJupiter & jualLive ASLI (jualLive meneruskan posisi Jupiter ke jualJupiter); GMGN tidak boleh tersentuh
  const { jualLive: _jualMock, ...tanpaJual } = depsMock;
  void _jualMock;
  _pakaiDepsTjUntukUji({ ...tanpaJual, beliLive: async () => { throw new Error("UJI: GMGN tidak boleh dipakai"); } });
  const id = tangga(d, MINT, "solana", [3_500_000, 2_800_000, 2_000_000]);
  isi(d, id, 0, 3_400_000); mcKini = 3_400_000;
  const k0 = nKirim;
  await tjTick();
  const lp1 = tjBuka(d)[0];
  ok("level 1 → beli Jupiter NYATA (1 kirim), posisi TJ", !!lp1 && nKirim === k0 + 1 && lp1.varian === "TJ", JSON.stringify(lp1));
  ok("wallet posisi dicatat", kvGet(`live_jup_wallet_${lp1!.id}`) === PK);
  const usd1 = lp1!.usd_in;
  isi(d, id, 1, 2_700_000); mcKini = 2_700_000;
  await tjTick();
  const buka = tjBuka(d);
  ok("level 2 → beli Jupiter kedua DITAMBAHKAN ke posisi yang sama", buka.length === 1 && buka[0]!.id === lp1!.id && buka[0]!.usd_in > usd1 && nKirim === k0 + 2, JSON.stringify(buka.map((x) => [x.id, x.usd_in])));
  ok("dua trade BUY SUKSES pada posisi itu", (d.prepare("SELECT COUNT(*) n FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES'").get(lp1!.id) as { n: number }).n === 2);
  const porsi = await porsiSaldoLive(buka[0]!);
  ok("saldo wallet = JUMLAH token kedua level → porsiSaldoLive 100 % (bukan 200 %)", porsi === 1, String(porsi));
  const rata = await rataTertimbangTj(buka[0]!);
  ok("rata-rata tertimbang terhitung dari isi nyata", rata !== null && rata > 0, String(rata));
  harga = rata! * 3.01;
  await tjTick(); await tjTick();
  const akhir = getLivePosition(lp1!.id)!;
  ok("3× dua tick → jual Jupiter NYATA 100 % saldo → posisi CLOSED, saldo 0", akhir.status === "CLOSED" && (saldoTok.get(PK) ?? 0n) === 0n && nKirim === k0 + 3, `${akhir.status} saldo ${saldoTok.get(PK)} kirim ${nKirim - k0}`);
  ok("level 3 ditutup sesudah keluar", statusLv(d, id, 2) === "TUTUP");
  _pakaiDepsTjUntukUji(depsMock);
}

ok("tidak ada permintaan jaringan di luar tiruan Jupiter/RPC", nFetchDitolak === 0, String(nFetchDitolak));

_pakaiDepsTjUntukUji(null);
_pakaiDepsJupiterUntukUji(null);
_pakaiKoneksiUntukUji(null);
_pakaiDbUntukUji(null);
Object.assign(cfg.gmgnTrade, gAwal); Object.assign(cfg.hanyaData, hdAwal); cfg.tanggaLive = tlAwal;
globalThis.fetch = fetchAsli;

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
