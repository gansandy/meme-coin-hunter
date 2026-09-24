// UJI EKSEKUTOR JUPITER (24 Sep 2026) — npx tsx src2/alat/uji-jupiter.ts
//
// TANPA jaringan & TANPA transaksi nyata: DB SQLite in-memory (`_pakaiDbUntukUji`), `fetch` global diganti tiruan yang HANYA
// menjawab quote/swap Jupiter tiruan & JSON-RPC getTokenAccountsByOwner tiruan (selain itu MENOLAK), koneksi RPC Solana diganti
// tiruan (`_pakaiKoneksiUntukUji`: kirim/konfirmasi/getTransaction/simulate di memori). Keypair UJI dibuat di memori oleh uji ini
// (Keypair.generate) — bukan kunci asli; file kunci uji ditulis ke folder sementara OS lalu dihapus. Config hanya diubah di memori.
//
// Yang dijaga: isi nyata dari pre/post token balances & SOL; file kunci tidak ada / izin longgar / format salah ditolak tanpa
// membocorkan isi; simulasi tidak pernah memanggil sendRawTransaction; MODE HANYA DATA tanpa izin → tidak ada beli (tanpa kunci,
// tanpa jaringan); beli sukses dibukukan ke live_positions/live_trades yang sama; batas waktu konfirmasi → PERLU_CEK tanpa beli
// ulang + pemulihan dari signature; jual tidak dobel saat restart (order tertunda / tanda kv); jual kedaluwarsa dituntaskan GAGAL
// lalu boleh diulang; rekonsiliasi/saldo memakai wallet Jupiter; eksekutor "gmgn" tetap memakai jalur lama; cvTick menjual TP 3×
// posisi Jupiter tanpa membatalkan order GMGN (dan tanpa kunci API GMGN).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet, kvSet } from "../db/database.js";
import { getLivePosition, insertLivePosition, insertLiveTrade, updateLiveTrade, type LivePositionRow } from "../db/live.js";
import { jualLive, porsiSaldoLive, posisiJupiter, rekonsiliasiPosisiLive, walletPosisi, type PermintaanBeli } from "../dagang/eksekutorLive.js";
import { _pakaiDepsJupiterUntukUji, beliJupiter, jualJupiter, pulihkanJupiter, simulasiBeliJupiter, simulasiBeliMentah, simulasiJualMentah } from "../dagang/eksekutorJupiter.js";
import { _pakaiKoneksiUntukUji, hitungIsi, keBase58, muatKeypair, periksaIzinKunci, solKeluarBeli, solMasukJual, WSOL_MINT, type KoneksiSol, type TxRespon } from "../dagang/jupiterSolana.js";
import { _pakaiDepsCvUntukUji, cvSetelahKartu, cvTick, type KartuCv } from "../dagang/liveCv.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};

// ── keypair UJI (memori) & mint ──
const kp = Keypair.generate();
const PK = kp.publicKey.toBase58();
const MINT = Keypair.generate().publicKey.toBase58();
const HARGA_SOL = 150;
const DES = 6;
const SEWA = 2_039_280; // sewa akun token baru (lamport)

// ── fetch tiruan ──
const fetchAsli = globalThis.fetch;
let nFetch = 0, nFetchDitolak = 0;
let quoteOut = "1000000000"; // 1000 token (desimal 6)
let prioritasJup = 50_000;
let terakhirQuote: { input: string; output: string; amount: bigint; out: bigint } | null = null;
const saldoRpc = new Map<string, bigint>(); // wallet → saldo token MINT (JSON-RPC getTokenAccountsByOwner)
const walletDitanya: string[] = [];
function txUji(payer: string): string {
  const pk = new PublicKey(payer);
  const msg = new TransactionMessage({ payerKey: pk, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: pk, toPubkey: pk, lamports: 1 })] }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(msg).serialize()).toString("base64");
}
const json = (x: unknown): Response => new Response(JSON.stringify(x), { status: 200, headers: { "Content-Type": "application/json" } });
globalThis.fetch = (async (masukan: unknown, init?: { method?: string; body?: string }) => {
  nFetch++;
  const url = String(masukan);
  if (url.startsWith("https://lite-api.jup.ag/swap/v1/quote")) {
    const u = new URL(url);
    const input = u.searchParams.get("inputMint")!, output = u.searchParams.get("outputMint")!, amount = u.searchParams.get("amount")!;
    const out = input === WSOL_MINT ? BigInt(quoteOut) : BigInt(amount) * 10n; // jual: 10 lamport per satuan token mentah
    terakhirQuote = { input, output, amount: BigInt(amount), out };
    return json({ inputMint: input, outputMint: output, inAmount: amount, outAmount: out.toString(), otherAmountThreshold: "1", swapMode: "ExactIn", slippageBps: Number(u.searchParams.get("slippageBps")), priceImpactPct: "0.012", routePlan: [{ swapInfo: { label: "Raydium" }, percent: 100 }] });
  }
  if (url === "https://lite-api.jup.ag/swap/v1/swap" && init?.method === "POST") {
    const b = JSON.parse(init.body ?? "{}") as { userPublicKey: string; wrapAndUnwrapSol: boolean; dynamicComputeUnitLimit: boolean; prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: number } } };
    if (!b.wrapAndUnwrapSol || !b.dynamicComputeUnitLimit || b.prioritizationFeeLamports.priorityLevelWithMaxLamports.maxLamports !== getConfig().gmgnTrade.cv.jupiter.maksPrioritasLamports) throw new Error("UJI: badan swap salah");
    return json({ swapTransaction: txUji(b.userPublicKey), lastValidBlockHeight: 1_000, prioritizationFeeLamports: prioritasJup });
  }
  if (init?.method === "POST" && init.body && /getTokenAccountsByOwner/.test(init.body)) {
    const b = JSON.parse(init.body) as { params: [string, { mint: string }] };
    walletDitanya.push(b.params[0]);
    const s = saldoRpc.get(b.params[0]) ?? 0n;
    return json({ jsonrpc: "2.0", id: 1, result: { value: s > 0n ? [{ pubkey: "akun", account: { data: { parsed: { info: { mint: b.params[1].mint, owner: b.params[0], tokenAmount: { amount: s.toString(), decimals: DES } } } } } }] : [] } });
  }
  nFetchDitolak++;
  throw new Error(`UJI: jaringan DILARANG (${url.slice(0, 80)})`);
}) as typeof fetch;

// ── koneksi RPC tiruan: "on-chain" di memori ──
type ModeKirim = "sukses" | "gantung-mendarat" | "gantung-hilang" | "preflight-gagal";
let modeKirim: ModeKirim = "sukses";
let nKirim = 0, nSim = 0, nKonfirmasi = 0;
let tinggiBlok = 500;
const rantai = new Map<string, TxRespon>();
const saldoToken = new Map<string, bigint>(); // saldo on-chain wallet Jupiter untuk MINT (mengikuti tx yang mendarat)
const FEE = 5_000 + 50_000;
function efekTx(sig: string): void {
  const q = terakhirQuote!;
  const pre = saldoToken.get(PK) ?? 0n;
  const kunci = [{ toString: () => PK }];
  let t: TxRespon;
  if (q.input === WSOL_MINT) { // beli
    const post = pre + q.out;
    t = { meta: { err: null, fee: FEE, preBalances: [5_000_000_000], postBalances: [5_000_000_000 - Number(q.amount) - FEE - (pre === 0n ? SEWA : 0)], preTokenBalances: pre > 0n ? [{ mint: MINT, owner: PK, uiTokenAmount: { amount: pre.toString() } }] : [], postTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: post.toString() } }] }, transaction: { message: { staticAccountKeys: kunci } } };
    saldoToken.set(PK, post);
  } else { // jual
    const post = pre - q.amount;
    t = { meta: { err: null, fee: FEE, preBalances: [5_000_000_000], postBalances: [5_000_000_000 + Number(q.out) - FEE], preTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: pre.toString() } }], postTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: post.toString() } }] }, transaction: { message: { staticAccountKeys: kunci } } };
    saldoToken.set(PK, post);
  }
  saldoRpc.set(PK, saldoToken.get(PK)!);
  rantai.set(sig, t);
}
const koneksiUji: KoneksiSol = {
  sendRawTransaction: async (raw) => {
    nKirim++;
    const tx = VersionedTransaction.deserialize(raw);
    const sig = keBase58(tx.signatures[0]!);
    if (!tx.signatures[0]!.some((x) => x !== 0)) throw new Error("UJI: tx belum ditandatangani");
    if (modeKirim === "preflight-gagal") throw new Error("Transaction simulation failed: insufficient lamports");
    if (modeKirim !== "gantung-hilang") efekTx(sig);
    return sig;
  },
  confirmTransaction: async () => { nKonfirmasi++; if (modeKirim.startsWith("gantung")) return new Promise(() => {}); return { value: { err: null } }; },
  getTransaction: async (sig) => rantai.get(sig) ?? null,
  simulateTransaction: async () => { nSim++; return { value: { err: null, logs: ["Program log: uji"], unitsConsumed: 123_456 } }; },
  getBlockHeight: async () => tinggiBlok,
};
_pakaiKoneksiUntukUji(koneksiUji);

// ── dependensi Jupiter tiruan ──
let nMuatKunci = 0;
const notifs: string[] = [];
_pakaiDepsJupiterUntukUji({
  muatKeypair: async () => { nMuatKunci++; return kp; },
  pubkeySimulasi: async () => PK,
  hargaSol: async () => HARGA_SOL,
  saldoSol: async () => 5_000_000_000n, // 5 SOL = $750
  saldoToken: async (w) => saldoToken.get(w) ?? 0n,
  desimal: async () => DES,
  gerbangV2: async () => null,
  gerbangToken: async () => null,
  batasKonfirmasiMs: 60,
  notify: (t) => { notifs.push(t); },
});

// ── config di memori ──
const cfg = getConfig();
const grupAwal = cfg.ujiKertas.grup;
const gAwal = JSON.parse(JSON.stringify(cfg.gmgnTrade)) as typeof cfg.gmgnTrade;
const hdAwal = JSON.parse(JSON.stringify(cfg.hanyaData)) as typeof cfg.hanyaData;
function aturConfig(): void {
  Object.assign(cfg.gmgnTrade, JSON.parse(JSON.stringify(gAwal)));
  cfg.hanyaData.aktif = false; cfg.hanyaData.varianIzin = [];
  const g = cfg.gmgnTrade;
  g.aktif = true; g.konfirmasi = false; g.chains = ["solana"]; g.walletSolana = "WalletGmgnUji1111111111111111111111111111111";
  g.cv = { aktif: true, chains: ["solana"], modalUsd: 10, maksPosisi: 5, batasRugiTotalUsd: 30, tpModalX: 3, moonbagTrailingPct: null, mcapMaksMasukUsd: null, jamWib: null, eksekutor: "jupiter", jupiter: { fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 } };
  g.maksPosisiLive = 20; g.maksBeliPerJam = 100; g.maksPosisiChain = { solana: 20 }; g.maksBeliPerJamChain = { solana: 100 }; g.maksBeliPerTokenPerHari = 5;
  g.maksRugiHarianChainUsd = {}; g.maksRugi7HariChainUsd = {}; g.maksRugiHarianUsd = 1_000;
  g.modalPctSaldo = {};
}
function dbBaru(): Database.Database {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  _pakaiDbUntukUji(d);
  aturConfig();
  rantai.clear(); saldoToken.clear(); saldoRpc.clear(); walletDitanya.length = 0; notifs.length = 0;
  modeKirim = "sukses"; tinggiBlok = 500; quoteOut = "1000000000"; prioritasJup = 50_000; terakhirQuote = null;
  return d;
}
const permintaan = (ca = MINT): PermintaanBeli => ({ posId: null, chain: "solana", address: ca, symbol: "UJI", usd: 10, varian: "CV", alasan: "uji jupiter", slPct: null });
const nTrade = (d: Database.Database): number => (d.prepare("SELECT COUNT(*) n FROM live_trades").get() as { n: number }).n;

// ── deps live conviction tiruan (hanya bagian yang menyentuh jaringan/GMGN) ──
let hargaKini = 0.01;
let adaKunciGmgn = true;
const beliGmgn: PermintaanBeli[] = [];
const batalGmgn: number[] = [];
const depsCvDasar = {
  sekarang: () => Date.now(), liveAktif: () => true, adaKunciApi: () => adaKunciGmgn, batasLive: () => null,
  hargaKini: async () => hargaKini, desimal: async () => DES, simpanConfig: () => {}, notify: (t: string) => { notifs.push(t); },
  batalkanPengaman: async (lp: LivePositionRow) => { batalGmgn.push(lp.id); },
  beliLive: async (p: PermintaanBeli) => { beliGmgn.push(p); return null; },
};
_pakaiDepsCvUntukUji(depsCvDasar);
const kartu = (ca: string): KartuCv => ({ chain: "solana", ca, symbol: "UJI", kartuPada: Date.now(), alasan: "conviction-uji" });

console.log("\n1. ISI NYATA dari pre/post balances (fungsi murni)");
{
  const kunci = [{ toString: () => PK }, { toString: () => "LAIN" }];
  const beli: TxRespon = { meta: { err: null, fee: 55_000, preBalances: [1_000_000_000, 7], postBalances: [1_000_000_000 - 66_666_667 - 55_000 - SEWA, 7], preTokenBalances: [{ mint: MINT, owner: "LAIN", uiTokenAmount: { amount: "999" } }], postTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: "1000000000" } }, { mint: MINT, owner: "LAIN", uiTokenAmount: { amount: "5" } }] }, transaction: { message: { staticAccountKeys: kunci } } };
  const i = hitungIsi(beli, PK, MINT);
  ok("beli: token masuk 1.000.000.000 (akun milik wallet lain diabaikan)", i.tokenDelta === 1_000_000_000n, String(i.tokenDelta));
  ok("beli: fee 55.000, lamport −(swap+fee+sewa)", i.fee === 55_000n && i.lamportDelta === -(66_666_667n + 55_000n + BigInt(SEWA)), String(i.lamportDelta));
  ok("beli: SOL keluar tanpa fee = swap + sewa akun", solKeluarBeli(i) === 66_666_667n + BigInt(SEWA), String(solKeluarBeli(i)));
  const jual: TxRespon = { meta: { err: null, fee: 10_000, preBalances: [2_000_000_000], postBalances: [2_000_000_000 + 30_000_000 - 10_000], preTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: "900" } }, { mint: WSOL_MINT, owner: PK, uiTokenAmount: { amount: "0" } }], postTokenBalances: [{ mint: MINT, owner: PK, uiTokenAmount: { amount: "300" } }, { mint: WSOL_MINT, owner: PK, uiTokenAmount: { amount: "5000000" } }] }, transaction: { message: { staticAccountKeys: kunci } } };
  const j = hitungIsi(jual, PK, MINT);
  ok("jual: token keluar 600, wSOL tersisa di wallet dihitung sebagai SOL", j.tokenDelta === -600n && j.wsolDelta === 5_000_000n, `${j.tokenDelta} ${j.wsolDelta}`);
  ok("jual: SOL masuk kotor = lamport + wSOL + fee", solMasukJual(j) === 30_000_000n + 5_000_000n, String(solMasukJual(j)));
  const gagalTx: TxRespon = { ...jual, meta: { ...jual.meta!, err: { InstructionError: [0, "Custom"] } } };
  ok("tx gagal terdeteksi", hitungIsi(gagalTx, PK, MINT).gagal);
  ok("base58 signature = pengodean web3.js (uji pada pubkey 32 byte)", keBase58(kp.publicKey.toBytes()) === PK);
}

console.log("\n2. FILE KUNCI — tidak ada / izin longgar / format salah ditolak, tanpa membocorkan isi");
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uji-jup-"));
  const f = path.join(dir, "kunci.json");
  const rahasia = Array.from(kp.secretKey);
  const potongan = rahasia.slice(0, 6).join(",");
  try {
    let pesan = "";
    try { await muatKeypair(f); } catch (e) { pesan = (e as Error).message; }
    ok("file tidak ada → ditolak dengan pesan jelas", /tidak ada/.test(pesan) && /tidak membuat kunci/.test(pesan), pesan);
    fs.writeFileSync(f, JSON.stringify(rahasia));
    fs.chmodSync(f, 0o644);
    pesan = "";
    try { await muatKeypair(f, { platform: "linux" }); } catch (e) { pesan = (e as Error).message; }
    ok("izin longgar (Linux, mode & 0o077 ≠ 0) → ditolak + saran chmod 600", /terlalu longgar/.test(pesan) && /chmod 600/.test(pesan), pesan);
    ok("pesan galat tidak memuat isi kunci", !pesan.includes(potongan));
    ok("periksaIzinKunci: 600 lolos, 640/644 ditolak (Linux), Windows tidak diperiksa", periksaIzinKunci(0o100600, "linux") === null && periksaIzinKunci(0o100640, "linux") !== null && periksaIzinKunci(0o100644, "darwin") !== null && periksaIzinKunci(0o100666, "win32") === null);
    fs.chmodSync(f, 0o600);
    const kp2 = await muatKeypair(f, { platform: process.platform === "win32" ? "win32" : process.platform });
    ok("izin 600 → keypair termuat, pubkey sama", kp2.publicKey.toBase58() === PK);
    fs.writeFileSync(f, JSON.stringify(rahasia.slice(0, 63)));
    fs.chmodSync(f, 0o600);
    pesan = "";
    try { await muatKeypair(f, { platform: "win32" }); } catch (e) { pesan = (e as Error).message; }
    ok("format salah (63 byte) → ditolak, pesan umum tanpa isi", /format file kunci Jupiter tidak sah/.test(pesan) && !pesan.includes(potongan), pesan);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log("\n3. SIMULASI — tidak pernah memanggil sendRawTransaction, tidak memuat kunci");
{
  const d = dbBaru();
  const k0 = nKirim, m0 = nMuatKunci;
  const b = await simulasiBeliMentah(MINT, 10);
  ok("simulasi-beli CLI: OK, simulateTransaction dipanggil", b.ok && nSim === 1, b.ringkas);
  saldoToken.set(PK, 3_000n);
  const j = await simulasiJualMentah(MINT, 0.5);
  ok("simulasi-jual CLI: 50 % dari saldo 3000 = 1500 token", j.ok && /1500 token mentah/.test(j.ringkas) && (terakhirQuote as { amount: bigint } | null)?.amount === 1_500n, j.ringkas);
  const s = await simulasiBeliJupiter(permintaan());
  ok("simulasi beli live (gerbang sama) OK", s.ok && nSim === 3, s.ringkas);
  cfg.gmgnTrade.cv.eksekutor = "jupiter-simulasi";
  const r = await cvSetelahKartu(kartu(MINT));
  const st = (d.prepare("SELECT status FROM live_cv WHERE ca = ?").get(MINT) as { status: string } | undefined)?.status;
  ok("live conviction mode jupiter-simulasi → klaim SIMULASI, tanpa posisi", r.hasil === "lewat" && st === "SIMULASI" && (d.prepare("SELECT COUNT(*) n FROM live_positions").get() as { n: number }).n === 0, `${JSON.stringify(r)} ${st}`);
  ok("sendRawTransaction TIDAK pernah dipanggil, kunci TIDAK dimuat", nKirim === k0 && nMuatKunci === m0, `kirim ${nKirim - k0} kunci ${nMuatKunci - m0}`);
  ok("tidak ada baris live_trades", nTrade(d) === 0);
}

console.log("\n4. MODE HANYA DATA — tanpa izin → tidak ada beli lewat Jupiter");
{
  const d = dbBaru();
  cfg.hanyaData.aktif = true; cfg.hanyaData.varianIzin = [];
  const f0 = nFetch, k0 = nKirim, m0 = nMuatKunci;
  const lp = await beliJupiter(permintaan());
  ok("beliJupiter → null", lp === null);
  ok("tanpa kunci dimuat, tanpa jaringan, tanpa kirim, tanpa baris", nMuatKunci === m0 && nFetch === f0 && nKirim === k0 && nTrade(d) === 0, `kunci ${nMuatKunci - m0} fetch ${nFetch - f0} kirim ${nKirim - k0}`);
  const r = await cvSetelahKartu(kartu(MINT));
  ok("live conviction (eksekutor jupiter) di MODE HANYA DATA → diam", r.hasil === "diam" && /HANYA DATA/.test(r.alasan ?? ""), JSON.stringify(r));
  cfg.hanyaData.varianIzin = ["F4R"];
  ok("izin varian lain (F4R) tidak membuka CV Jupiter", (await beliJupiter(permintaan())) === null && nKirim === k0);
  cfg.hanyaData.varianIzin = ["CV"];
  const lp2 = await beliJupiter(permintaan());
  ok("varianIzin CV → beli Jupiter jalan", !!lp2 && nKirim === k0 + 1);
}

console.log("\n5. BELI SUKSES — dibukukan ke live_positions/live_trades yang sama, isi nyata");
let lpUtama: LivePositionRow;
{
  const d = dbBaru();
  const k0 = nKirim;
  const lp = await beliJupiter(permintaan());
  ok("posisi live dibuat (varian CV)", !!lp && lp.varian === "CV" && lp.status === "OPEN", JSON.stringify(lp));
  lpUtama = lp!;
  const lamSwap = Math.round((10 / HARGA_SOL) * 1e9);
  const tr = d.prepare("SELECT * FROM live_trades WHERE live_position_id = ?").get(lp!.id) as { order_id: string; tx_hash: string; status: string; token_amount: string; gas_usd: number; price_usd: number; usd: number; reason: string };
  ok("trade BUY SUKSES, order_id jupiter:<sig>, reason CV[jupiter]", tr.status === "SUKSES" && tr.order_id === `jupiter:${tr.tx_hash}` && /^CV\[jupiter\]/.test(tr.reason), JSON.stringify(tr));
  ok("token_amount = delta token nyata (1000 token)", tr.token_amount === "1000000000");
  ok("usd_in = (swap + sewa akun) × harga SOL; gas = fee × harga SOL", Math.abs(lp!.usd_in - ((lamSwap + SEWA) / 1e9) * HARGA_SOL) < 1e-9 && Math.abs(tr.gas_usd - (FEE / 1e9) * HARGA_SOL) < 1e-12, `${lp!.usd_in} ${tr.gas_usd}`);
  const hargaIsi = ((lamSwap / 1e9) * HARGA_SOL) / 1000;
  ok("harga isi swap murni → price_usd & kv live_cv_isi", Math.abs(tr.price_usd - hargaIsi) < 1e-12 && Math.abs(Number(kvGet(`live_cv_isi_${lp!.id}`)) - hargaIsi) < 1e-12, `${tr.price_usd} ${hargaIsi}`);
  ok("posisiJupiter true, walletPosisi = wallet Jupiter", posisiJupiter(lp!.id) && walletPosisi(lp!) === PK);
  ok("satu kirim", nKirim === k0 + 1);
  const porsi = await porsiSaldoLive(lp!);
  ok("porsiSaldoLive membaca saldo di WALLET JUPITER (bukan GMGN) → 100 %", porsi === 1 && walletDitanya.at(-1) === PK, `${porsi} ${walletDitanya.at(-1)}`);
  // rekonsiliasi: order Jupiter tertunda → tidak membaca/membukukan apa pun
  const trTunda = insertLiveTrade({ livePositionId: lp!.id, positionId: null, chain: "solana", tokenAddress: MINT, symbol: "UJI", side: "SELL", bps: 5000, usd: null, nativeAmount: null, reason: "uji", status: "JUP_KIRIM" });
  updateLiveTrade(trTunda, { orderId: "jupiter:tunda" });
  const w0 = walletDitanya.length;
  saldoRpc.set(PK, 0n);
  await rekonsiliasiPosisiLive(lp!);
  ok("rekonsiliasi dilewati selama order Jupiter tertunda (saldo turun ≠ jual di luar bot)", walletDitanya.length === w0 && getLivePosition(lp!.id)!.status === "OPEN");
}

console.log("\n6. BATAS WAKTU KONFIRMASI → PERLU_CEK tanpa beli ulang, lalu pulih dari signature");
{
  const d = dbBaru();
  modeKirim = "gantung-mendarat";
  const k0 = nKirim;
  const r = await cvSetelahKartu(kartu(MINT));
  const cv = () => d.prepare("SELECT status, live_position_id FROM live_cv WHERE ca = ?").get(MINT) as { status: string; live_position_id: number | null };
  const tr = () => d.prepare("SELECT status, live_position_id FROM live_trades WHERE side = 'BUY'").get() as { status: string; live_position_id: number | null };
  ok("hasil gagal, klaim live_cv PERLU_CEK, trade PERLU_CEK, satu kirim", r.hasil === "gagal" && cv().status === "PERLU_CEK" && tr().status === "PERLU_CEK" && nKirim === k0 + 1, `${JSON.stringify(r)} ${JSON.stringify(cv())} ${JSON.stringify(tr())}`);
  ok("notify PERLU_CEK", notifs.some((t) => /PERLU_CEK/.test(t)));
  modeKirim = "sukses";
  const r2 = await cvSetelahKartu(kartu(MINT));
  ok("kartu berikutnya token sama → 'sudah', TIDAK ada kirim kedua", r2.hasil === "sudah" && nKirim === k0 + 1, JSON.stringify(r2));
  ok("belum ada posisi sebelum pemulihan", (d.prepare("SELECT COUNT(*) n FROM live_positions").get() as { n: number }).n === 0);
  await cvTick(); // job live-cv: pulihkanJupiter → tautkanKembar
  const lp = d.prepare("SELECT * FROM live_positions").get() as LivePositionRow | undefined;
  ok("pemulihan: tx ditemukan on-chain → posisi dibukukan dari isi nyata", !!lp && lp.status === "OPEN" && tr().status === "SUKSES" && tr().live_position_id === lp.id && /dipulihkan/.test(lp.catatan ?? ""), JSON.stringify(lp));
  ok("klaim live_cv tertaut ke posisi (BELI)", cv().status === "BELI" && cv().live_position_id === lp?.id, JSON.stringify(cv()));
  ok("tetap satu kirim", nKirim === k0 + 1);
  // beli yang tidak mendarat & kedaluwarsa → GAGAL (tanpa posisi)
  const d2 = dbBaru();
  modeKirim = "gantung-hilang";
  const MINT2 = Keypair.generate().publicKey.toBase58();
  await cvSetelahKartu(kartu(MINT2));
  await pulihkanJupiter();
  ok("belum kedaluwarsa → tetap PERLU_CEK", (d2.prepare("SELECT status FROM live_trades").get() as { status: string }).status === "PERLU_CEK");
  tinggiBlok = 2_000;
  await pulihkanJupiter();
  ok("kedaluwarsa & tidak ada on-chain → trade GAGAL, tanpa posisi", (d2.prepare("SELECT status FROM live_trades").get() as { status: string }).status === "GAGAL" && (d2.prepare("SELECT COUNT(*) n FROM live_positions").get() as { n: number }).n === 0);
  modeKirim = "preflight-gagal";
  const lpX = await beliJupiter(permintaan(Keypair.generate().publicKey.toBase58()));
  ok("preflight menolak → GAGAL pasti (null, bukan PERLU_CEK)", lpX === null && (d2.prepare("SELECT status FROM live_trades ORDER BY id DESC").get() as { status: string }).status === "GAGAL");
}

console.log("\n7. JUAL — tidak dobel saat restart; kedaluwarsa → GAGAL lalu boleh diulang; tutup dengan PnL");
{
  const d = dbBaru();
  const lp = (await beliJupiter(permintaan()))!;
  const k0 = nKirim;
  modeKirim = "gantung-hilang";
  const j1 = await jualJupiter(lp, 1 / 3, "CV_TP1 uji");
  ok("jual pertama: batas waktu → false, trade PERLU_CEK, tanda kv terpasang", j1 === false && (d.prepare("SELECT status FROM live_trades WHERE side='SELL'").get() as { status: string }).status === "PERLU_CEK" && !!kvGet(`live_jup_jual_${lp.id}`) && nKirim === k0 + 1);
  modeKirim = "sukses";
  const j2 = await jualJupiter(lp, 1 / 3, "CV_TP1 uji (restart)");
  const j3 = await jualLive(getLivePosition(lp.id)!, 1, "MANUAL (restart)");
  ok("jual ulang (restart / manual lewat jualLive) DITAHAN — tidak ada kirim kedua", j2 === false && j3 === false && nKirim === k0 + 1, `${j2} ${j3} kirim ${nKirim - k0}`);
  tinggiBlok = 2_000;
  await pulihkanJupiter();
  ok("pemulihan: kedaluwarsa & saldo on-chain utuh → GAGAL, tanda kv dilepas", (d.prepare("SELECT status FROM live_trades WHERE side='SELL'").get() as { status: string }).status === "GAGAL" && !kvGet(`live_jup_jual_${lp.id}`));
  kvSet(`live_jup_jual_${lp.id}`, "tanda-lama");
  ok("tanda kv tersisa (proses mati sebelum baris order) → jual ditahan", (await jualJupiter(lp, 1 / 3, "uji")) === false && nKirim === k0 + 1);
  kvSet(`live_jup_jual_${lp.id}`, "");
  const j4 = await jualLive(getLivePosition(lp.id)!, 1 / 3, "CV_TP1 uji");
  const s1 = getLivePosition(lp.id)!;
  ok("jualLive (pintu umum) meneruskan posisi Jupiter ke Jupiter → 1/3 terjual, sisa 66,67 %", j4 && nKirim === k0 + 2 && s1.sisa_bps === 6_667 && s1.usd_out > 0, JSON.stringify(s1));
  ok("saldo on-chain turun 33,33 % (bps 3333 → 333.300.000 token keluar)", saldoToken.get(PK) === 1_000_000_000n - 333_300_000n, String(saldoToken.get(PK)));
  const j5 = await jualJupiter(s1, 1, "CV_HORIZON uji");
  const s2 = getLivePosition(lp.id)!;
  const gas = (d.prepare("SELECT SUM(gas_usd) g FROM live_trades WHERE live_position_id = ?").get(lp.id) as { g: number }).g;
  ok("jual sisa → posisi CLOSED, PnL = keluar − masuk − gas", j5 && s2.status === "CLOSED" && Math.abs(s2.pnl_usd! - (s2.usd_out - s2.usd_in - gas)) < 1e-9 && saldoToken.get(PK) === 0n, JSON.stringify(s2));
  // jual tidak mendarat tetapi saldo turun (tanpa jejak) → tetap PERLU_CEK + notify, tidak dilepas
  const d2 = dbBaru();
  const lpB = (await beliJupiter(permintaan()))!;
  modeKirim = "gantung-hilang";
  await jualJupiter(lpB, 0.5, "uji");
  saldoToken.set(PK, 100n);
  tinggiBlok = 2_000;
  await pulihkanJupiter();
  ok("tidak mendarat tetapi saldo turun → tetap PERLU_CEK + notify cek manual", (d2.prepare("SELECT status FROM live_trades WHERE side='SELL'").get() as { status: string }).status === "PERLU_CEK" && notifs.some((t) => /cek manual|PERLU_CEK manual/.test(t)));
}

console.log("\n8. EKSEKUTOR gmgn TETAP JALUR LAMA; cvTick posisi Jupiter");
{
  const d = dbBaru();
  cfg.gmgnTrade.cv.eksekutor = "gmgn";
  beliGmgn.length = 0;
  const k0 = nKirim;
  await cvSetelahKartu(kartu(MINT));
  ok("eksekutor gmgn → beliLive (GMGN) dipanggil, Jupiter tidak", beliGmgn.length === 1 && nKirim === k0 && !/Jupiter/.test(beliGmgn[0]!.alasan), JSON.stringify(beliGmgn));
  (cfg.gmgnTrade.cv as { eksekutor?: string }).eksekutor = undefined;
  const MINT3 = Keypair.generate().publicKey.toBase58();
  await cvSetelahKartu(kartu(MINT3));
  ok("field eksekutor tidak ada (config lama) → gmgn", beliGmgn.length === 2 && nKirim === k0);
  // posisi GMGN: bukan Jupiter, wallet = wallet GMGN
  const lpG = insertLivePosition({ positionId: null, chain: "solana", tokenAddress: MINT3, symbol: "G", varian: "CV", usdIn: 10, nativeIn: 0.05 });
  const trG = insertLiveTrade({ livePositionId: lpG.id, positionId: null, chain: "solana", tokenAddress: MINT3, symbol: "G", side: "BUY", bps: null, usd: 10, nativeAmount: 0.05, reason: "CV: x", status: "SUKSES" });
  updateLiveTrade(trG, { orderId: "12345", tokenAmount: "1000" });
  ok("posisi GMGN: posisiJupiter false, walletPosisi = wallet GMGN", !posisiJupiter(lpG.id) && walletPosisi(lpG) === cfg.gmgnTrade.walletSolana);
  // cvTick: posisi Jupiter, tanpa kunci API GMGN → TP 3× dijual bot sesudah 2 tick, tanpa batalkan order GMGN
  d.prepare("UPDATE live_positions SET status = 'CLOSED' WHERE id = ?").run(lpG.id);
  cfg.gmgnTrade.cv.eksekutor = "jupiter";
  cfg.ujiKertas.grup = cfg.ujiKertas.grup.filter((g) => g.nama !== "conv_kartu3x_semua"); // aturan: jual 1/3 di 3×, moonbag 14×
  const lp = (await beliJupiter(permintaan()))!;
  const isi = Number(kvGet(`live_cv_isi_${lp.id}`));
  adaKunciGmgn = false; batalGmgn.length = 0;
  const k1 = nKirim;
  hargaKini = isi * 3.01;
  await cvTick();
  ok("3× tick pertama → belum jual", nKirim === k1);
  await cvTick();
  const s = getLivePosition(lp.id)!;
  ok("3× tick kedua → bot menjual 1/3 lewat Jupiter (tanpa kunci API GMGN)", nKirim === k1 + 1 && s.sisa_bps === 6_667, `kirim ${nKirim - k1} sisa ${s.sisa_bps}`);
  ok("batalkanPengaman GMGN TIDAK dipanggil untuk posisi Jupiter", batalGmgn.length === 0);
  for (let i = 0; i < 3; i++) await cvTick();
  ok("tick berulang di atas 3× → tidak ada jual TP kedua", nKirim === k1 + 1);
  adaKunciGmgn = true;
}

ok("tidak ada permintaan jaringan di luar tiruan", nFetchDitolak === 0, String(nFetchDitolak));

_pakaiDepsJupiterUntukUji(null);
_pakaiDepsCvUntukUji(null);
_pakaiKoneksiUntukUji(null);
_pakaiDbUntukUji(null);
Object.assign(cfg.gmgnTrade, gAwal); Object.assign(cfg.hanyaData, hdAwal); cfg.ujiKertas.grup = grupAwal;
globalThis.fetch = fetchAsli;
console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
