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
// 25 Sep malam: exit "resistance" (bawaan) — jual sepotong sekali per zona resistance 4H (lilin TIRUAN), dua tick, bag inti
// tidak ikut terjual, tanpa SL, level belum terisi tetap aktif; batas modal per token; tangga 1–2 level. Perbaikan review:
// resistance = di ATAS close 4H (flip/support di bawah harga tidak dijual), "sudah dijual" dari buku besar live_trades (jual
// belum pasti tidak diulang, jual GAGAL boleh diulang), level tangga posisi sendiri bukan resistance, untung bersih potongan >
// gas nyata (tanpa data biaya → tidak menjual).
import Database from "better-sqlite3";
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { ConfigSchema, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet } from "../db/database.js";
import { closeLivePosition, getLivePosition, insertLivePosition, insertLiveTrade, tambahModalLivePosition, updateLivePositionAfterSell, updateLiveTrade, type LivePositionRow } from "../db/live.js";
import { alasanBatasLive, alasanTolakTambah, beliLive, kondisiPengaman, porsiSaldoLive, type PermintaanBeli } from "../dagang/eksekutorLive.js";
import { _pakaiDepsJupiterUntukUji } from "../dagang/eksekutorJupiter.js";
import { _pakaiKoneksiUntukUji, keBase58, WSOL_MINT, type KoneksiSol, type TxRespon } from "../dagang/jupiterSolana.js";
import { _pakaiDepsTjUntukUji, ambilKunciToken, bagTj, barisPmTj, jualTj, kirimRencanaTj, lepasKunciToken, mintaKeluarTj, porsiJualSepotong, rataTertimbangTj, tjSetelahIsi, tjTick, untungBersihPotongan, zonaTerjualTj, JOB_LIVE_TJ } from "../dagang/liveTj.js";
import { kirimUpdateJualBilaBerubah, zonaKeMc } from "../dagang/kartuTj.js";
import { LILIN_4H_MS, OPSI_PILIH_SR_BAKU, lilinTutup } from "../belajar/levelSupport.js";
import { resistanceDiAtas, zonaSr } from "../belajar/zonaSr.js";
import type { Candle } from "../collectors/types.js";
import { registerJob, setIzinJob, daftarJobDitolak } from "../scheduler.js";
import { tambahTanggaKol, type BarisTanggaKol } from "../belajar/tanggaKol.js";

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
  ok("skema bawaan exit: \"resistance\", potongan 0,25 (≈ p75 26 % pemenang, nilai yang di-backtest), bag inti 0,44 (median sisa), resolusi S/R 1H (25 Sep malam), lookback 150 lilin, di atas rata-rata (1×)",
    tl.exitMode === "resistance" && tl.porsiJualResistance === 0.25 && tl.bagIntiMin === 0.44 && tl.resolusiSr === "1h" && tl.lookbackLilinSr === 150 && tl.minUntungResistanceX === 1, JSON.stringify(tl));
  ok("skema bawaan: conviction → tangga MATI (dariConvictionChains kosong)", tl.dariConvictionChains.length === 0);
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
  // resolusiSr "4h" + lookbackLilinSr 150 (= 25 hari × lilin 4H, sama dengan lookbackHariSr 25 lama): semua lilin tiruan di
  // berkas ini (lilinJalur) berspasi LILIN_4H_MS — dipaksa "4h" di sini supaya tetap lulus tanpa berubah (uji resolusi 1H: 6h).
  cfg.tanggaLive = { aktif: true, modalTjUsd: 20, chains: ["robinhood", "solana"], maksTokenAktif: 5, tpX: 3, antiKejarKali: 1.05, maksUmurIsiMenit: 30, horizonHari: 14, eksekutorSolana: "gmgn", exitMode: "semua", modalDuluX: 2, porsiModalDulu: 0.5, moonbagX: 10, porsiJualResistance: 0.25, bagIntiMin: 0.44, resolusiSr: "4h", lookbackLilinSr: 150, minUntungResistanceX: 1, dariConvictionChains: [] };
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
// "gagal" = jual ditolak SEBELUM baris SELL ditulis (mis. kunci/saldo); "tertunda" = baris SELL sudah ditulis & swap mungkin
// terkirim tetapi hasil belum pasti (GMGN MENUNGGU saat restart / Jupiter PERLU_CEK) → false; "gagalJaringan" = baris SELL GAGAL → false
let jualPerilaku: "sukses" | "gagal" | "tertunda" | "gagalJaringan" = "sukses";
let gasUji: number | null = null; // gas_usd tiruan per transaksi (null = eksekutor tidak melaporkan gas)
const SUPPLY_UJI = 1.5e9;         // supply tiruan: MC 15M ⇔ harga 0,01 (sama dengan mcKini/harga bawaan)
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
  updateLiveTrade(tr, { tokenAmount: String(Math.round((p.usd / hargaIsiBeli) * 1e6)), priceUsd: hargaIsiBeli, ...(gasUji !== null ? { gasUsd: gasUji } : {}) });
  return Promise.resolve(lp);
}
function jualMock(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id)!;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return Promise.resolve(false);
  jualPanggil.push({ id: lp.id, fraction, alasan });
  if (jualPerilaku === "gagal") return Promise.resolve(false);
  const bpsJual = Math.max(1, Math.min(10_000, Math.round(fraction * 10_000)));
  if (jualPerilaku === "tertunda" || jualPerilaku === "gagalJaringan") { // baris SELL ditulis SEBELUM kirim (seperti eksekutor asli)
    insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: lp.chain, tokenAddress: lp.token_address, symbol: lp.symbol, side: "SELL", bps: bpsJual, usd: null, nativeAmount: null, reason: alasan, status: jualPerilaku === "tertunda" ? "MENUNGGU" : "GAGAL" });
    return Promise.resolve(false);
  }
  // baris SELL seperti jualLive asli (bps = fraksi saldo) — dibaca buku besar bag (bagTj)
  const trJ = insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: lp.chain, tokenAddress: lp.token_address, symbol: lp.symbol, side: "SELL", bps: bpsJual, usd: null, nativeAmount: null, reason: alasan, status: "SUKSES" });
  if (gasUji !== null) updateLiveTrade(trJ, { gasUsd: gasUji });
  if (fraction < 1) { // jual sebagian ("modal dulu"): sisa_bps berkurang, posisi tetap OPEN
    updateLivePositionAfterSell(lp.id, Math.round(lp.sisa_bps * (1 - fraction)), lp.usd_in * 2 * fraction, 0);
    return Promise.resolve(true);
  }
  updateLivePositionAfterSell(lp.id, 0, lp.usd_in * 3, 0);
  const s = getLivePosition(lp.id)!;
  closeLivePosition(lp.id, s.usd_out - s.usd_in, null);
  return Promise.resolve(true);
}
let lilinUji: Candle[] = [];
let nLilin = 0;
const depsMock = {
  sekarang: () => jam, liveAktif: () => liveNyala, adaKunciApi: () => true,
  mc: async () => mcKini, beliLive: beliMock, jualLive: jualMock, pulihkanJupiter: async () => 0,
  simulasiBeli: async () => ({ ok: true, ringkas: "uji simulasi" }),
  hargaKini: async () => harga, desimal: async () => 6, notify: (t: string) => { notifs.push(t); },
  lilin4h: async () => { nLilin++; return lilinUji; },
  hargaMc: async () => ({ harga, mc: harga * SUPPLY_UJI }),
};
_pakaiDepsTjUntukUji(depsMock);

function dbBaru(): Database.Database {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  _pakaiDbUntukUji(d);
  aturConfig();
  beliPanggil.length = 0; jualPanggil.length = 0; notifs.length = 0;
  liveNyala = true; mcKini = 15_000_000; harga = 0.01; hargaIsiBeli = 0.01; beliPerilaku = "sukses"; jualPerilaku = "sukses"; jam = Date.now();
  lilinUji = []; nLilin = 0; gasUji = null;
  return d;
}
const LEVEL_RH = [15_000_000, 11_000_000, 6_000_000];
function tangga(d: Database.Database, ca: string, chain = "robinhood", level = LEVEL_RH, porsi = [0.1, 0.2, 0.7], sumber = "lord_jewawut"): number {
  const r = d.prepare(`INSERT INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu')`).run(sumber, chain, ca, ca.slice(0, 6).toUpperCase(), jam - 3_600_000 + Math.floor(Math.random() * 1000), jam + 14 * 86_400_000, JSON.stringify(level), JSON.stringify(porsi), JSON.stringify(level.map(() => null)), level[0]! * 1.3);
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
  ok("kartu 🟢 TERISI per beli (25 Sep malam, menggantikan pesan lama; satu kartu, bukan dua)", notifs.some((t) => /🟢 <b>UJI \$20 · BELI/.test(t) && /level 1\/3/.test(t)) && !notifs.some((t) => /🪜 TJ .*→ beli/.test(t)), notifs.join(" | "));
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
  ok("mode lama modalDulu tetap ada (2×/50 %/10×); bawaan kini \"resistance\"", bawaan.exitMode === "resistance" && bawaan.modalDuluX === 2 && bawaan.porsiModalDulu === 0.5 && bawaan.moonbagX === 10);
  cfg.tanggaLive.exitMode = "semua";
}

// ── lilin 4H TIRUAN (harga token) untuk exit "resistance" ──
/** Lilin dari titik-titik jalur (interpolasi geometrik), ekor ±1 % — sama dengan uji-zona-sr.ts. Lilin terakhir TUTUP di `tutupMs`. */
function lilinJalur(titik: Array<[number, number]>, skala: number, tutupMs: number): Candle[] {
  const out: Array<{ o: number; h: number; l: number; c: number }> = [];
  let prev = titik[0]![1];
  for (let s = 1; s < titik.length; s++) {
    const [n, target] = titik[s]!;
    const awal = prev;
    for (let i = 1; i <= n; i++) {
      const c = awal * Math.pow(target / awal, i / n);
      out.push({ o: prev, c, h: Math.max(prev, c) * 1.01, l: Math.min(prev, c) * 0.99 });
      prev = c;
    }
  }
  const akhir = Math.floor(tutupMs / 1000) - LILIN_4H_MS / 1000;
  return out.map((x, i) => ({ ts: akhir - (out.length - 1 - i) * (LILIN_4H_MS / 1000), open: x.o * skala, high: x.h * skala, low: x.l * skala, close: x.c * skala, volume: 1 }));
}
// Tiga range bertingkat (sama dengan uji-level-support.ts seri A) × 0,0001, lalu TURUN ke 0,0103: lilin 4H terakhir TUTUP di
// 0,0103 sehingga zona (batas bawah) 0,01089 · 0,01261 · 0,01485 · 0,01698 · 0,01980 (semua kekuatan ≥ 2) berada DI ATAS close =
// resistance di grafik (resistanceDiAtas, sama dengan sim/backtest); zona ≈0,0096–0,0102 = support (di bawah close).
const SERI_A: Array<[number, number]> = [[0, 110], [3, 100], [5, 118], [5, 101], [5, 117], [5, 99], [6, 150], [5, 130], [5, 151], [5, 131], [5, 149], [6, 200], [5, 175], [5, 201], [5, 176], [5, 199], [5, 230], [10, 103]];

console.log("\n6c. EXIT \"resistance\" (bawaan): jual sepotong sekali per zona resistance 4H, dua tick, bag inti disimpan, tanpa SL");
{
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  gasUji = 0.05; // biaya nyata tiruan per swap (gas_usd) — syarat untung bersih potongan
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const ca = "0xresist000000000000000000000000000000001";
  const id = tangga(d, ca);
  hargaIsiBeli = 0.01; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  isi(d, id, 1, 10_900_000); mcKini = 10_900_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  ok("dua level dibeli ($2 + $4) ke satu posisi, rata-rata 0,01", beliPanggil.length === 2 && dekat(getLivePosition(lp.id)!.usd_in, 6) && dekat((await rataTertimbangTj(lp))!, 0.01, 1e-12));
  ok("pesan beli menyebut aturan exit resistance + bag inti", beliPanggil.every((b) => /zona resistance 4H/.test(b.alasan) && /bag inti ≥ 44 %/.test(b.alasan)), beliPanggil[0]!.alasan);
  harga = 0.0105; for (let i = 0; i < 3; i++) await tjTick();
  ok("harga di bawah zona resistance pertama (0,01089) → tidak menjual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  ok("lilin 4H diminta SEKALI dalam 1 jam (cache per posisi)", nLilin === 1, String(nLilin));
  harga = 0.001; for (let i = 0; i < 4; i++) await tjTick();
  ok("harga −90 % → TIDAK dijual (tanpa stop loss)", jualPanggil.length === 0 && getLivePosition(lp.id)!.status === "OPEN");
  harga = 0.0110; await tjTick();
  ok("menyentuh zona resistance, tick pertama → belum menjual", jualPanggil.length === 0);
  await tjTick();
  ok("tick kedua berturut → jual SEPOTONG 25 % dari sisa (TJ_RESISTANCE), posisi tetap OPEN",
    jualPanggil.length === 1 && jualPanggil[0]!.fraction === 0.25 && /TJ_RESISTANCE/.test(jualPanggil[0]!.alasan) && getLivePosition(lp.id)!.status === "OPEN", JSON.stringify(jualPanggil));
  ok("level 3 yang belum terisi TETAP aktif (tidak TUTUP)", statusLv(d, id, 2) === undefined, statusLv(d, id, 2));
  ok("kartu 💰 JUAL (25 Sep malam, menggantikan pesan JUAL SEPOTONG lama; satu kartu, bukan dua)",
    notifs.some((t) => /💰 <b>UJI \$20 · JUAL \$/.test(t) && /25 %/.test(t) && /inti ≥ 44 %/.test(t)) && !notifs.some((t) => /JUAL SEPOTONG/.test(t)), notifs.slice(-2).join(" | "));
  for (let i = 0; i < 3; i++) await tjTick();
  ok("harga tetap di zona yang sama → tidak dijual lagi", jualPanggil.length === 1, String(jualPanggil.length));
  harga = 0.009; await tjTick(); harga = 0.0110; await tjTick(); await tjTick(); await tjTick();
  ok("turun lalu kembali ke zona yang SAMA → tetap sekali per zona per posisi", jualPanggil.length === 1, String(jualPanggil.length));
  harga = 0.0127; await tjTick(); await tjTick();
  ok("zona resistance berikutnya (0,01261) → potongan kedua 25 %", jualPanggil.length === 2 && jualPanggil[1]!.fraction === 0.25, JSON.stringify(jualPanggil));
  harga = 0.0150; await tjTick(); await tjTick();
  const f3 = porsiJualSepotong(0.5625, 0.25, 0.44);
  ok(`zona ketiga: potongan DIKECILKAN agar sisa ≥ bag inti 44 % (${f3} bukan 0,25)`, jualPanggil.length === 3 && jualPanggil[2]!.fraction === f3 && f3 < 0.25, JSON.stringify(jualPanggil));
  const bag = await bagTj(getLivePosition(lp.id)!);
  ok("buku besar bag: sisa ≈ 44 % dari puncak (tidak di bawah bag inti)", !!bag && bag.rel >= 0.44 - 1e-4 && bag.rel < 0.4401, JSON.stringify(bag));
  harga = 0.0175; for (let i = 0; i < 3; i++) await tjTick();
  ok("zona keempat disentuh tetapi sisa = BAG INTI → tidak dijual, notifikasi sekali", jualPanggil.length === 3 && notifs.filter((t) => /BAG INTI/.test(t)).length === 1, String(jualPanggil.length));
  const n1 = nLilin;
  jam += 61 * 60_000; await tjTick();
  ok("1 jam kemudian zona dihitung ulang (lilin diminta lagi sekali)", nLilin === n1 + 1, `${n1} → ${nLilin}`);
  // Jewawut menambah lagi di support: level 3 terisi sesudah jual sepotong → dibeli ke posisi yang sama, modal total ≤ $20
  hargaIsiBeli = 0.005; isi(d, id, 2, 5_900_000, jam); mcKini = 5_900_000; await tjTick();
  const lp2 = getLivePosition(lp.id)!;
  ok("level 3 terisi sesudah jual sepotong → beli $14 DITAMBAH ke posisi yang sama", beliPanggil.length === 3 && dekat(beliPanggil[2]!.usd, 14) && beliPanggil[2]!.tambahKeLpId === lp.id, JSON.stringify(beliPanggil.map((b) => [b.usd, b.tambahKeLpId])));
  ok("total USD masuk = $20 = modalTjUsd", dekat(lp2.usd_in, 20), String(lp2.usd_in));
  const bag2 = await bagTj(lp2);
  ok("buku besar: beli baru → puncak baru, sisa 100 % dari puncak", !!bag2 && dekat(bag2.rel, 1, 1e-9), JSON.stringify(bag2));
  harga = 0.0199; await tjTick(); await tjTick();
  ok("sesudah menambah: zona yang belum pernah dijual → potongan 25 % lagi", jualPanggil.length === 4 && jualPanggil[3]!.fraction === 0.25, JSON.stringify(jualPanggil));
  for (let i = 0; i < 12; i++) await tjTick();
  const bag3 = await bagTj(getLivePosition(lp.id)!);
  ok("jual berulang berhenti di bag inti (sisa ≥ 44 % dari puncak), posisi tetap OPEN", !!bag3 && bag3.rel >= 0.44 - 1e-4 && getLivePosition(lp.id)!.status === "OPEN" && jualPanggil.every((j) => j.fraction < 1), JSON.stringify({ bag3, n: jualPanggil.length }));
  const nJual = jualPanggil.length;
  harga = 0.0001; for (let i = 0; i < 4; i++) await tjTick();
  ok("bag inti: harga −99 % → tetap tidak dijual (tanpa SL)", jualPanggil.length === nJual && getLivePosition(lp.id)!.status === "OPEN");
  ok("barisPmTj memuat posisi & aturan resistance", barisPmTj().some((b) => /zona resistance 4H/.test(b)) && barisPmTj().some((b) => new RegExp(`#${lp.id}`).test(b)), barisPmTj().join(" | "));
  // keluar manual tetap jalan di mode resistance
  mintaKeluarTj(ca, "Jewawut exit");
  await tjTick();
  ok("keluar manual (CLI) di mode resistance → jual 100 %, CLOSED", jualPanggil.length === nJual + 1 && jualPanggil[nJual]!.fraction === 1 && getLivePosition(lp.id)!.status === "CLOSED", JSON.stringify(jualPanggil.slice(-1)));
  // posisi tanpa lilin (token baru) → tidak ada zona → tidak menjual
  const d2 = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  lilinUji = [];
  const t2 = tangga(d2, "0xtanpalilin00000000000000000000000000001");
  isi(d2, t2, 0, 14_000_000); mcKini = 14_000_000; await tjTick();
  harga = 0.05; for (let i = 0; i < 3; i++) await tjTick();
  ok("tanpa lilin 4H (zona kosong) → tidak menjual walau 5×", jualPanggil.length === 0 && nLilin === 1, `${jualPanggil.length} ${nLilin}`);
  cfg.tanggaLive.exitMode = "semua";
}

console.log("\n6d. BATAS MODAL PER TOKEN & tangga 1–2 level (zona support grafik)");
{
  const d = dbBaru();
  const a = tangga(d, "0xpotong0000000000000000000000000000000001", "robinhood", LEVEL_RH, [0.5, 0.3, 0.5]);
  mcKini = 14_000_000; isi(d, a, 0, 14_000_000); await tjTick();
  mcKini = 10_000_000; isi(d, a, 1, 10_000_000); await tjTick();
  mcKini = 5_900_000; isi(d, a, 2, 5_900_000); await tjTick();
  ok("porsi 50/30/50 (> 100 %): level 3 DIPOTONG ke sisa modal $4 → total $20", beliPanggil.length === 3 && dekat(beliPanggil[2]!.usd, 4) && dekat(tjBuka(d)[0]!.usd_in, 20), JSON.stringify(beliPanggil.map((b) => b.usd)));
  ok("tangga_live mencatat usd yang dipotong", dekat((d.prepare("SELECT usd FROM tangga_live WHERE tangga_id = ? AND level = 2").get(a) as { usd: number }).usd, 4));
  const b = tangga(d, "0xpenuh00000000000000000000000000000000001", "robinhood", LEVEL_RH, [0.5, 0.5, 0.5]);
  mcKini = 14_000_000; isi(d, b, 0, 14_000_000); await tjTick();
  mcKini = 10_000_000; isi(d, b, 1, 10_000_000); await tjTick();
  mcKini = 5_900_000; isi(d, b, 2, 5_900_000); await tjTick();
  ok("modal token sudah $20 → level 3 LEWAT (modal per token penuh), tanpa beli", statusLv(d, b, 2) === "LEWAT" && beliPanggil.length === 5 && /modal per token penuh/.test((d.prepare("SELECT alasan FROM tangga_live WHERE tangga_id = ? AND level = 2").get(b) as { alasan: string }).alasan), String(beliPanggil.length));
  // tangga 2 level (2 zona support → porsi 30/70)
  const d2 = dbBaru();
  const c = tangga(d2, "0xduazona00000000000000000000000000000001", "robinhood", [15_000_000, 11_000_000], [0.3, 0.7]);
  mcKini = 14_900_000; isi(d2, c, 0, 14_900_000); await tjTick();
  mcKini = 10_900_000; isi(d2, c, 1, 10_900_000); await tjTick();
  for (let i = 0; i < 3; i++) await tjTick();
  ok("tangga 2 level: $6 lalu $14 ditambah ke posisi yang sama, tidak ada level ke-3", beliPanggil.length === 2 && dekat(beliPanggil[0]!.usd, 6) && dekat(beliPanggil[1]!.usd, 14) && beliPanggil[1]!.tambahKeLpId !== undefined && nRows(d2) === 2, JSON.stringify(beliPanggil.map((x) => x.usd)));
  ok("pesan beli: level x/2", notifs.some((t) => /level 2\/2/.test(t)));
  // tangga 1 level (1 zona support → 100 %)
  const e = tangga(d2, "0xsatuzona0000000000000000000000000000001", "robinhood", [15_000_000], [1]);
  mcKini = 14_900_000; isi(d2, e, 0, 14_900_000); await tjTick(); await tjTick();
  ok("tangga 1 level: satu beli $20", beliPanggil.length === 3 && dekat(beliPanggil[2]!.usd, 20) && statusLv(d2, e, 0) === "BELI");
  const r = mintaKeluarTj("0xsatuzona0000000000000000000000000000001", "uji");
  ok("keluar tangga 1 level: tidak ada baris TUTUP untuk level yang tidak ada", r.levelDitutup === 0 && (d2.prepare("SELECT COUNT(*) n FROM tangga_live WHERE tangga_id = ?").get(e) as { n: number }).n === 1, JSON.stringify(r));
}

// Range 100–150 (uji-level-support.ts seri C) × 0,0001: support ≈0,0100, FLIP ≈0,0119–0,0124 (bekas resistance jadi support),
// resistance ≈0,01465 — lilin terakhir tutup di 0,0125 (zona flip DI BAWAH harga).
const SERI_C: Array<[number, number]> = [[0, 120], [4, 100], [6, 150], [6, 101], [6, 148], [6, 99], [6, 151], [6, 102], [5, 125]];

console.log("\n6e. EXIT \"resistance\" = resistance DI ATAS close 4H (sama dengan sim/backtest): zona flip/support di bawah harga TIDAK dijual");
{
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_C, 1e-4, jam - 60_000);
  const id = tangga(d, "0xflip0000000000000000000000000000000001");
  hargaIsiBeli = 0.01; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  ok("posisi terbuka, rata-rata 0,01", !!lp && dekat((await rataTertimbangTj(lp))!, 0.01, 1e-12));
  harga = 0.0125; for (let i = 0; i < 4; i++) await tjTick();
  ok("harga 0,0125 di atas zona FLIP 0,0119–0,0124 (support, di atas rata-rata) → TIDAK dijual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  harga = 0.0150; await tjTick(); await tjTick();
  ok("harga menembus resistance ≈0,01465 (di atas close 4H) dari bawah → jual 25 %", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 0.25 && /TJ_RESISTANCE zona 0\.0146/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));
  cfg.tanggaLive.exitMode = "semua";
}

console.log("\n6f. JUAL SEPOTONG IDEMPOTEN — \"sudah dijual\" dari buku besar live_trades (baris SELL ditulis sebelum swap dikirim)");
{
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const id = tangga(d, "0xidempoten00000000000000000000000000001");
  isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  isi(d, id, 1, 10_900_000); mcKini = 10_900_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  jualPerilaku = "tertunda"; // swap terkirim, hasil belum pasti (restart di tengah menunggu / Jupiter PERLU_CEK) → jualTj false
  harga = 0.0110; await tjTick(); await tjTick();
  ok("zona 1: jual dikirim tetapi hasil belum pasti (baris SELL MENUNGGU, jualTj false)", jualPanggil.length === 1, JSON.stringify(jualPanggil));
  for (let i = 0; i < 4; i++) await tjTick();
  ok("zona yang sama TIDAK dijual lagi walau jualTj false (tanpa catatan kv)", jualPanggil.length === 1, String(jualPanggil.length));
  d.prepare("UPDATE live_trades SET status = 'SUKSES' WHERE side = 'SELL' AND status = 'MENUNGGU'").run(); // liveTick menuntaskan order
  for (let i = 0; i < 3; i++) await tjTick();
  ok("sesudah order dituntaskan SUKSES → tetap sekali per zona", jualPanggil.length === 1, String(jualPanggil.length));
  const b = await bagTj(getLivePosition(lp.id)!);
  ok("buku besar bag menghitung jual yang tadinya belum pasti (sisa 75 %)", !!b && dekat(b.rel, 0.75, 1e-6), JSON.stringify(b));
  jualPerilaku = "gagalJaringan"; // swap PASTI gagal (baris SELL GAGAL) → tidak ada yang terjual
  harga = 0.0127; await tjTick(); await tjTick();
  ok("zona 2: jual pasti GAGAL", jualPanggil.length === 2, String(jualPanggil.length));
  jualPerilaku = "sukses"; await tjTick(); await tjTick();
  ok("zona 2 dicoba lagi sesudah GAGAL (tidak ada yang terjual) → terjual", jualPanggil.length === 3 && /zona 0\.0126/.test(jualPanggil[2]!.alasan), JSON.stringify(jualPanggil.map((j) => j.alasan.slice(0, 40))));
  for (let i = 0; i < 3; i++) await tjTick();
  ok("zona 2 tidak dijual lagi", jualPanggil.length === 3, String(jualPanggil.length));
  ok("barisPmTj: 2 zona resistance terjual (dari buku besar)", barisPmTj().some((x) => /jual di 2 zona resistance/.test(x)), barisPmTj().join(" | "));
  // harga token Solana kecil: toPrecision(4) menulis eksponen ("1.089e-7") — tetap terbaca; baris GAGAL diabaikan
  const lpX = insertLivePosition({ positionId: null, chain: "solana", tokenAddress: "SoKecil1111", symbol: "KCL", varian: "TJ", usdIn: 10, nativeIn: 0.05 });
  for (const [st, rs] of [["SUKSES", "TJ_RESISTANCE zona 1.089e-7–1.216e-7 (kekuatan 4) · harga 1.10×"], ["PERLU_CEK", "TJ_RESISTANCE zona 0.00001261–0.00001323 (kekuatan 3) · x [jupiter]"], ["GAGAL", "TJ_RESISTANCE zona 2.000e-7–2.100e-7 (kekuatan 2)"], ["SUKSES", "TJ_KELUAR manual: uji"]] as const) {
    insertLiveTrade({ livePositionId: lpX.id, positionId: null, chain: "solana", tokenAddress: "SoKecil1111", symbol: "KCL", side: "SELL", bps: 2500, usd: null, nativeAmount: null, reason: rs, status: st });
  }
  const zX = zonaTerjualTj(lpX.id);
  ok("zonaTerjualTj: eksponen & desimal kecil terbaca, PERLU_CEK dihitung, GAGAL & alasan lain diabaikan",
    zX.length === 2 && dekat(zX[0]!.lo, 1.089e-7) && dekat(zX[0]!.hi, 1.216e-7) && dekat(zX[1]!.lo, 0.00001261) && dekat(zX[1]!.hi, 0.00001323), JSON.stringify(zX));
  cfg.tanggaLive.exitMode = "semua";
}

console.log("\n6g. LEVEL TANGGA posisi ini (pita support tempat bot membeli) bukan resistance; untung bersih potongan harus > biaya NYATA");
{
  // level tangga 17,25M ÷ supply 1,5e9 = 0,0115 — DI DALAM zona resistance 1 (0,01089–0,01216); beli jatuh menembus ke 0,0105
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const id = tangga(d, "0xlevelzona00000000000000000000000000001", "robinhood", [17_250_000], [1]);
  hargaIsiBeli = 0.0105; isi(d, id, 0, 17_000_000); mcKini = 17_000_000; await tjTick();
  const lp = tjBuka(d)[0]!;
  ok("beli $20 di level 17,25M, rata-rata 0,0105 (di bawah zona)", !!lp && dekat(lp.usd_in, 20) && dekat((await rataTertimbangTj(lp))!, 0.0105, 1e-6));
  harga = 0.0110; for (let i = 0; i < 4; i++) await tjTick();
  ok("zona yang memuat level tangga posisi ini TIDAK dijual (walau > rata-rata & untung > biaya)", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  harga = 0.0127; await tjTick(); await tjTick();
  ok("zona resistance berikutnya (bukan level tangga) → jual 25 %", jualPanggil.length === 1 && /zona 0\.0126/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));
  ok("alasan jual mencantumkan untung bersih & sumber biaya", /untung bersih ≈ \$[0-9.]+ \(gas median [0-9]+ tx posisi \$0\.050\)/.test(jualPanggil[0]!.alasan), jualPanggil[0]?.alasan);

  ok("untungBersihPotongan: 100 tok × (0,012 − 0,01) − gas jual 0,05 − jatah gas beli (100/400 × 0,10) = 0,125",
    dekat(untungBersihPotongan({ tokJual: 100, harga: 0.012, rata: 0.01, gasJual: 0.05, gasBeli: 0.1, dibeli: 400 }), 0.125, 1e-9));
  // skenario reviewer: modal $10, hanya level 1 (10 % = $1) terisi di 0,0108 (tepat di bawah zona 0,01089) → potongan ±$0,25
  const d2 = dbBaru();
  cfg.tanggaLive.exitMode = "resistance"; cfg.tanggaLive.modalTjUsd = 10;
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const id2 = tangga(d2, "0xbiayakecil000000000000000000000000001");
  hargaIsiBeli = 0.0108; isi(d2, id2, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  ok("beli $1 (10 % × $10)", beliPanggil.length === 1 && dekat(beliPanggil[0]!.usd, 1));
  harga = 0.0110; for (let i = 0; i < 4; i++) await tjTick();
  ok("+1,9 % kotor: untung potongan ≈$0,005 < gas $0,05 → TIDAK dijual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  harga = 0.0127; for (let i = 0; i < 4; i++) await tjTick();
  ok("+17,6 % kotor: untung potongan ≈$0,044 < gas jual + jatah gas beli ($0,0625) → TIDAK dijual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  harga = 0.0200; await tjTick(); await tjTick();
  ok("+85 %: untung potongan ≈$0,21 > biaya → jual 25 %", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 0.25, JSON.stringify(jualPanggil));

  // tanpa data biaya (gas_usd tidak pernah dilaporkan) → tidak menjual, notifikasi SEKALI
  const d3 = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const id3 = tangga(d3, "0xtanpabiaya00000000000000000000000000001");
  isi(d3, id3, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  harga = 0.0150; for (let i = 0; i < 4; i++) await tjTick();
  ok("gas_usd kosong di posisi & chain → TIDAK dijual, notifikasi 'biaya swap belum terukur' sekali", jualPanggil.length === 0 && notifs.filter((t) => /biaya swap belum terukur/.test(t)).length === 1, JSON.stringify({ n: jualPanggil.length, notifs: notifs.slice(-2) }));
  // data biaya dari chain yang sama (posisi lain) dipakai bila posisi ini belum punya
  insertLiveTrade({ livePositionId: null, positionId: null, chain: "robinhood", tokenAddress: "0xlain", symbol: "LAIN", side: "BUY", bps: null, usd: 5, nativeAmount: 0.01, reason: "varian lain", status: "SUKSES" });
  d3.prepare("UPDATE live_trades SET gas_usd = 0.05 WHERE token_address = '0xlain'").run();
  await tjTick(); await tjTick();
  ok("gas median transaksi chain yang sama → jual 25 %", jualPanggil.length === 1 && /tx chain/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));

  // supply GMGN tak terbaca → level tangga tidak bisa dicek → tidak menjual
  const d4 = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  _pakaiDepsTjUntukUji({ ...depsMock, hargaMc: async () => null });
  const id4 = tangga(d4, "0xtanpasupply000000000000000000000000001");
  isi(d4, id4, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  harga = 0.0150; for (let i = 0; i < 4; i++) await tjTick();
  ok("supply GMGN tak terbaca → TIDAK dijual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  _pakaiDepsTjUntukUji(depsMock);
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

console.log("\n10. KARTU 🪜 RENCANA (saat tangga baru dibuat) — titik sambung conviction & CLI Jewawut (tambahTanggaKol)");
{
  const d = dbBaru();
  const caRcn = "0xrencana00000000000000000000000000000001";
  const ok1 = tambahTanggaKol({ sumber: "lord_jewawut", chain: "robinhood", ca: caRcn, simbol: "RCN", levelMc: [15_000_000, 11_000_000, 6_000_000], porsi: [0.1, 0.2, 0.7], mcAwal: 20_000_000, berlakuHari: 14, catatan: null });
  ok("tambahTanggaKol (dipakai CLI tangga-kol.ts tambah & conviction) berhasil", ok1);
  await kirimRencanaTj({ chain: "robinhood", ca: caRcn, sym: "RCN", harga: 0.02, mcKini: 20_000_000, alasan: "tangga manual (lord_jewawut)",
    levelMc: [15_000_000, 11_000_000, 6_000_000], porsi: [0.1, 0.2, 0.7], berlakuHari: 14, nLilin: 0, semuaZona: undefined, tf: "4H" });
  ok("kartu 🪜 RENCANA terkirim untuk chain TJ (robinhood ∈ tanggaLive.chains): level support + $ per level + saklar",
    notifs.some((t) => /🪜 <b>RENCANA UJI \$20 · \$RCN<\/b>/.test(t) && /MC \$15\.00M · 10 % = \$2\.00/.test(t) && /Beli live: 🟢 menunggu/.test(t)), notifs.join(" | "));
  ok("tanpa lilin (semuaZona undefined, mis. CLI tanpa jaringan) → resistance kosong, dijelaskan jujur (bukan disembunyikan)",
    notifs.some((t) => /belum ada zona resistance 4H/.test(t)));

  // chain di LUAR tanggaLive.chains → kartu TIDAK terkirim
  notifs.length = 0;
  await kirimRencanaTj({ chain: "arc", ca: "0xluar0000000000000000000000000000000001", sym: "LUAR", harga: 1, mcKini: 1_000_000, alasan: null,
    levelMc: [900_000], porsi: [1], berlakuHari: 14, nLilin: 0, semuaZona: undefined, tf: "4H" });
  ok("chain (arc) di luar tanggaLive.chains → kartu RENCANA TIDAK terkirim", notifs.length === 0, notifs.join(" | "));

  // rencana dengan RESISTANCE NYATA (lilin SERI_A, sama dipakai exit "resistance" di 6c) → zona muncul di atas harga kini
  notifs.length = 0;
  const lilinRcn = lilinTutup(lilinJalur(SERI_A, 1e-4, jam - 60_000), jam, -Infinity, LILIN_4H_MS);
  const zonaRcn = zonaSr(lilinRcn, lilinRcn.length - 1);
  const caRes = "SoRencana1111111111111111111111111111111";
  await kirimRencanaTj({ chain: "solana", ca: caRes, sym: "SRC", harga: 0.0105, mcKini: 0.0105 * SUPPLY_UJI, alasan: "support 4H",
    levelMc: [10_800_000], porsi: [1], berlakuHari: 7, nLilin: lilinRcn.length, semuaZona: zonaRcn, tf: "4H" });
  ok("kartu RENCANA dengan resistance nyata (zonaSr) → zona DI ATAS harga kini muncul (📤 Jual di RESISTANCE 4H, bukan 'belum ada')",
    notifs.some((t) => /📤 <b>Jual di RESISTANCE 4H<\/b>/.test(t) && !/belum ada zona resistance/.test(t)), notifs.join(" | "));

  // posisi live TJ SUDAH ADA untuk token ini → tandaiSidikTj dipanggil (UPDATE tidak mengulang isi kartu RENCANA)
  const lpAda = insertLivePosition({ positionId: null, chain: "solana", tokenAddress: caRes, symbol: "SRC", varian: "TJ", usdIn: 6, nativeIn: 0.01 });
  notifs.length = 0;
  await kirimRencanaTj({ chain: "solana", ca: caRes, sym: "SRC", harga: 0.0105, mcKini: 0.0105 * SUPPLY_UJI, alasan: "support 4H tambahan",
    levelMc: [10_800_000, 5_900_000], porsi: [0.3, 0.7], berlakuHari: 7, nLilin: lilinRcn.length, semuaZona: zonaRcn, tf: "4H" });
  const resistanceSama = zonaKeMc(resistanceDiAtas(zonaRcn, 0.0105, OPSI_PILIH_SR_BAKU.minKekuatan), 0.0105, 0.0105 * SUPPLY_UJI);
  const updTerkirim = kirimUpdateJualBilaBerubah(lpAda.id, {
    sym: "SRC", ca: caRes, mcKini: 0.0105 * SUPPLY_UJI, mcRata: null, sisaPct: null, resistance: resistanceSama,
    porsiJual: cfg.tanggaLive.porsiJualResistance, bagIntiMin: cfg.tanggaLive.bagIntiMin, tf: "4H",
  }, (t) => notifs.push(t));
  ok("posisi live sudah ada saat kartu RENCANA dikirim → sidik ditandai (UPDATE dengan zona yang SAMA tidak mengulang)",
    !updTerkirim, JSON.stringify({ updTerkirim, resistanceSama }));
  // zona BERUBAH (zona TERDEKAT bergeser jauh — sidikZona hanya melihat 4 zona pertama, jadi ubah salah satu di antaranya, bukan menambah zona ke-5) → UPDATE kali ini TERKIRIM
  const resistanceBaru = [{ ...resistanceSama[0]!, lo: resistanceSama[0]!.lo * 2, hi: resistanceSama[0]!.hi * 2 }, ...resistanceSama.slice(1)];
  const updBerubah = kirimUpdateJualBilaBerubah(lpAda.id, {
    sym: "SRC", ca: caRes, mcKini: 0.0105 * SUPPLY_UJI, mcRata: null, sisaPct: null, resistance: resistanceBaru,
    porsiJual: cfg.tanggaLive.porsiJualResistance, bagIntiMin: cfg.tanggaLive.bagIntiMin, tf: "4H",
  }, (t) => notifs.push(t));
  ok("susunan zona berubah (zona baru bertambah) → kartu 🔁 UPDATE RENCANA JUAL kali ini terkirim", updBerubah && notifs.some((t) => /🔁 <b>UPDATE RENCANA JUAL/.test(t)), notifs.join(" | "));
}

console.log("\n11. Resolusi S/R 1H (25 Sep malam, perintah pemilik \"support pakai 1 jam saja\", bawaan tanggaLive.resolusiSr)");
{
  const d = dbBaru();
  cfg.tanggaLive.exitMode = "resistance";
  cfg.tanggaLive.resolusiSr = "1h";
  gasUji = 0.05;
  lilinUji = lilinJalur(SERI_A, 1e-4, jam - 60_000);
  const resolusiDiminta: string[] = [];
  _pakaiDepsTjUntukUji({ ...depsMock, lilin4h: async (_c, _a, resolusi) => { resolusiDiminta.push(resolusi); nLilin++; return lilinUji; } });
  const ca = "0xresolusi1h0000000000000000000000000001";
  const id = tangga(d, ca);
  hargaIsiBeli = 0.01; isi(d, id, 0, 14_900_000); mcKini = 14_900_000; await tjTick();
  isi(d, id, 1, 10_900_000); mcKini = 10_900_000; await tjTick();
  ok("liveTj meminta lilin dengan resolusi = tanggaLive.resolusiSr (\"1h\")", resolusiDiminta.length > 0 && resolusiDiminta.every((r) => r === "1h"), resolusiDiminta.join(","));
  ok("kartu TERISI berlabel timeframe \"1H\" (bukan \"4H\")", notifs.some((t) => /🟢/.test(t) && /RESISTANCE 1H/.test(t)), notifs.join(" | "));
  harga = 0.0105;
  const n0 = nLilin;
  jam += 16 * 60_000; // > srSegarMs("1h") = 15 mnt — cache SR harus dihitung ulang (beda dari 4H yang butuh > 60 mnt)
  await tjTick();
  ok("SR_SEGAR_MS untuk resolusi 1H = 15 mnt (bukan 1 jam): 16 mnt kemudian → zona dihitung ulang", nLilin === n0 + 1, `${n0} → ${nLilin}`);
  _pakaiDepsTjUntukUji(depsMock);
  cfg.tanggaLive.resolusiSr = "4h";
  cfg.tanggaLive.exitMode = "semua";
  void d;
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
