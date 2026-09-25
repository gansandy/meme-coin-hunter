// ============================================================================
// EKSEKUTOR JUPITER untuk LIVE CONVICTION (24 Sep 2026, izin pemilik). Jalur alternatif beliLive/jualLive GMGN, dipilih lewat
// gmgnTrade.cv.eksekutor = "jupiter" | "jupiter-simulasi" (baku "gmgn" = jalur lama, tidak berubah).
//
// BUKU SAMA: posisi & order dibukukan ke live_positions / live_trades yang SAMA dengan GMGN (laporan /pm, rem rugi CV, rem umum,
// kembar paper tetap jalan). Penanda eksekutor: live_trades.order_id = "jupiter:<signature>", reason "<varian>[jupiter]: …",
// live_positions.catatan "eksekutor jupiter", kv live_jup_wallet_<lp> = pubkey wallet. eksekutorLive.jualLive meneruskan posisi
// Jupiter ke jualJupiter(); rekonsiliasi/saldo memakai walletPosisi() (wallet Jupiter, bukan GMGN).
//
// PENGAMAN BELI = fungsi gerbang BERSAMA dari eksekutorLive.ts (tidak diduplikasi): gerbangHanyaData (pintu pusat MODE HANYA DATA,
// PALING AWAL sebelum apa pun), gerbangV2Live, ukurBeliDariSaldo (saldo SOL wallet Jupiter, cadangan $1), gerbangTokenLive
// (honeypot/pajak, mcap, likuiditas, top-10, volume), alasanMcapQuote; batas rute (maksHopRute) & dampak harga quote
// (maksRugiQuotePct). Batas & rem posisi (alasanBatasLive, rem CV) sudah diperiksa liveCv sebelum memanggil beli.
//
// IDEMPOTEN: klaim atomik live_cv tetap satu-satunya pintu beli. Signature dihitung SEBELUM kirim dan ditulis ke live_trades
// (status JUP_KIRIM) + kv live_jup_jual_<lp> (jual) sebelum sendRawTransaction. Status tidak pasti (batas waktu / galat kirim) →
// PERLU_CEK + notify; beli melempar (liveCv menandai klaim PERLU_CEK, tidak pernah diulang); jual ditolak selama ada order
// JUP_KIRIM/PERLU_CEK atau tanda kv. pulihkanJupiter() (job live-cv) menuntaskan dari signature: ada on-chain → dibukukan dari isi
// NYATA; tidak ada & blockhash kedaluwarsa → GAGAL (jual boleh dicoba lagi sesudah saldo on-chain dicek).
// TIDAK ada order TP di sisi server: exit 3× & hari ke-7 oleh cvTick (konfirmasi 2 tick).
// ============================================================================
import type { Keypair } from "@solana/web3.js";
import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvSet } from "../db/database.js";
import { getLivePosition, insertLivePosition, insertLiveTrade, tambahModalLivePosition, updateLivePositionAfterSell, updateLiveTrade, type LivePositionRow, type LiveTradeRow } from "../db/live.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata / laporan profit → tetap masuk chat utama mode ringkas
import { logger } from "../util/logger.js";
import { mulaiOrderLive, selesaiOrderLive } from "../util/jalurLive.js";
import {
  AWALAN_ORDER_JUPITER, adaOrderJupiterTertunda, alasanMcapQuote, alasanTolakTambah, gerbangHanyaData, gerbangTokenLive, gerbangV2Live, hargaNativeAtauCadangan,
  rekonsiliasiPosisiLive, tutupPosisiLiveTerjual, ukurBeliDariSaldo, type PermintaanBeli,
} from "./eksekutorLive.js";
import {
  LAMPORT_PER_SOL, WSOL_MINT, bangunSwap, configJupiter, hitungIsi, kirimDanKonfirmasi, muatKeypair, pubkeyUntukSimulasi, quote, simulasi,
  solKeluarBeli, solMasukJual, statusSignature, tandatangani, type HasilBangun, type QuoteJupiter, type TxRespon,
} from "./jupiterSolana.js";
import { desimalMintSolanaRpc, saldoNativeSolana, saldoTokenSolana } from "./solanaRpc.js";

// ---------------------------------------------------------------------------
// Dependensi (diganti uji)
// ---------------------------------------------------------------------------
export interface DepsJupiter {
  muatKeypair: (file: string) => Promise<Keypair>;
  pubkeySimulasi: () => Promise<string>;
  hargaSol: () => Promise<number | null>;
  saldoSol: (pubkey: string) => Promise<bigint | null>;
  saldoToken: (pubkey: string, mint: string) => Promise<bigint | null>;
  desimal: (mint: string) => Promise<number | null>;
  gerbangV2: (p: PermintaanBeli) => Promise<string | null>;
  gerbangToken: (p: PermintaanBeli, mcapMaks: number) => Promise<string | null>;
  /** null = config batasWaktuKonfirmasiDetik × 1000 */
  batasKonfirmasiMs: number | null;
  notify: (teks: string) => void;
}
async function desimalAsli(mint: string): Promise<number | null> {
  const c = kvGet(`sol_desimal_${mint}`);
  if (c !== null && c !== "" && Number.isInteger(Number(c))) return Number(c);
  const d = await desimalMintSolanaRpc(mint).catch(() => null);
  if (d !== null) kvSet(`sol_desimal_${mint}`, String(d));
  return d;
}
const DEPS_ASLI: DepsJupiter = {
  muatKeypair: (f) => muatKeypair(f), pubkeySimulasi: pubkeyUntukSimulasi, hargaSol: () => hargaNativeAtauCadangan("solana"),
  saldoSol: saldoNativeSolana, saldoToken: saldoTokenSolana, desimal: desimalAsli, gerbangV2: gerbangV2Live, gerbangToken: gerbangTokenLive,
  batasKonfirmasiMs: null, notify,
};
let deps: DepsJupiter = DEPS_ASLI;
/** UJI SAJA: ganti sebagian dependensi. `null` = kembali ke asli. */
export function _pakaiDepsJupiterUntukUji(d: Partial<DepsJupiter> | null): void { deps = d ? { ...DEPS_ASLI, ...d } : DEPS_ASLI; }

/** Signature yang sedang dikirim/dikonfirmasi oleh proses ini — pemulihan tidak menyentuhnya. */
const sedangJalan = new Set<string>();

const batasMs = (): number => deps.batasKonfirmasiMs ?? configJupiter().batasWaktuKonfirmasiDetik * 1000;
const ringkas = (a: string): string => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
const kunciJual = (lpId: number): string => `live_jup_jual_${lpId}`;

interface RawJup { eksekutor: "jupiter"; wallet: string; blockhash: string; lastValidBlockHeight: number; lamports?: string; jumlahToken?: string; saldoSebelum?: string; quoteOut: string; prioritas: number | null; varian?: string | null; alasan?: string; tambahKeLpId?: number }
function bacaRaw(tr: LiveTradeRow): RawJup | null {
  try { const r = JSON.parse(tr.raw_json ?? "") as RawJup; return r?.eksekutor === "jupiter" ? r : null; } catch { return null; }
}

// ---------------------------------------------------------------------------
// BELI
// ---------------------------------------------------------------------------
interface SiapBeli { p: PermintaanBeli; pubkey: string; kp: Keypair | null; hargaSol: number; usdBeli: number; lamports: bigint; q: QuoteJupiter; b: HasilBangun }

/**
 * Persiapan beli (tanpa efek on-chain): gerbang bersama → saldo → quote → saringan quote → bangun swap.
 * mode "kirim" butuh file kunci; "simulasi" cukup pubkey. null = lewat (alasan sudah di-notify/log).
 */
async function siapkanBeli(p: PermintaanBeli, mode: "kirim" | "simulasi"): Promise<SiapBeli | null> {
  // PINTU PUSAT MODE HANYA DATA — fungsi yang SAMA dengan jalur GMGN, sebelum kunci/jaringan apa pun
  if (gerbangHanyaData(p.varian, p.symbol)) return null;
  if (p.chain !== "solana") { deps.notify(`❌ LIVE Jupiter $${p.symbol ?? "?"}: hanya Solana (diminta ${p.chain}).`); return null; }
  // TJ (25 Sep 2026): beli level tambahan hanya ke posisi Jupiter yang masih terbuka, token & varian sama
  const tolakTambah = alasanTolakTambah(p);
  if (tolakTambah) { deps.notify(`⚪ LIVE lewat $${p.symbol ?? "?"} (Jupiter): beli tambahan dibatalkan — ${tolakTambah}.`); return null; }
  const t = getConfig().gmgnTrade;
  const cj = configJupiter();
  let kp: Keypair | null = null;
  let pubkey: string;
  try {
    if (mode === "kirim") { kp = await deps.muatKeypair(cj.fileKunci); pubkey = kp.publicKey.toBase58(); }
    else pubkey = await deps.pubkeySimulasi();
  } catch (err) {
    deps.notify(`❌ LIVE Jupiter $${p.symbol ?? "?"}: ${(err as Error).message}`);
    return null;
  }
  if (p.tambahKeLpId !== undefined && mode === "kirim" && kvGet(`live_jup_wallet_${p.tambahKeLpId}`) !== pubkey) {
    deps.notify(`⚪ LIVE lewat $${p.symbol ?? "?"} (Jupiter): posisi #${p.tambahKeLpId} ada di wallet lain dari file kunci sekarang — beli tambahan dibatalkan.`);
    return null;
  }
  if (await deps.gerbangV2(p)) return null;
  const hargaSol = await deps.hargaSol();
  if (!hargaSol) { deps.notify(`❌ LIVE Jupiter $${p.symbol ?? "?"}: harga SOL tidak tersedia — beli dibatalkan.`); return null; }
  const saldo = await deps.saldoSol(pubkey);
  const usdBeli = ukurBeliDariSaldo(p, p.usd, saldo !== null ? (Number(saldo) / LAMPORT_PER_SOL) * hargaSol : null, 1);
  if (usdBeli === null) return null;
  const mcapMaks = p.mcapMaksUsd ?? t.mcapMaksMasukUsd;
  if (await deps.gerbangToken(p, mcapMaks)) return null;
  const lamports = BigInt(Math.round((usdBeli / hargaSol) * LAMPORT_PER_SOL));
  const lewat = (teks: string): null => { const _p = `⚪ LIVE lewat $${p.symbol ?? "?"} (Jupiter): ${teks} — tidak dibeli live.`; deps.notify(_p); logger.info(_p); return null; };
  let q: QuoteJupiter;
  try { q = await quote(WSOL_MINT, p.address, lamports, cj.slippageBps); } catch (err) { return lewat(String((err as Error).message).slice(0, 160)); }
  const hop = q.routePlan?.length ?? 0;
  if (hop >= t.maksHopRute) return lewat(`rute ${hop} langkah (${q.routePlan.map((r) => r.swapInfo?.label ?? "?").join(">")})`);
  const dampakPct = Math.abs(Number(q.priceImpactPct ?? 0)) * 100;
  if (Number.isFinite(dampakPct) && dampakPct > t.maksRugiQuotePct) return lewat(`dampak harga quote ${dampakPct.toFixed(1)}% > ${t.maksRugiQuotePct}%`);
  const des = await deps.desimal(p.address);
  if (des !== null) {
    const hargaQuote = usdBeli / (Number(q.outAmount) / 10 ** des);
    if (alasanMcapQuote(p, hargaQuote, mcapMaks)) return null;
  }
  let b: HasilBangun;
  try { b = await bangunSwap(q, pubkey, cj.maksPrioritasLamports); } catch (err) { return lewat(String((err as Error).message).slice(0, 160)); }
  return { p, pubkey, kp, hargaSol, usdBeli, lamports, q, b };
}

/**
 * Beli live lewat Jupiter. Mengembalikan posisi live (isi NYATA dari transaksi), null bila lewat/gagal pasti, atau MELEMPAR bila
 * status transaksi tidak pasti (PERLU_CEK) — pemanggil (liveCv) tidak boleh mengulang; pulihkanJupiter() yang menuntaskan.
 */
export async function beliJupiter(p: PermintaanBeli): Promise<LivePositionRow | null> {
  mulaiOrderLive();
  try { return await beliJupiterInti(p); } finally { selesaiOrderLive(); }
}
async function beliJupiterInti(p: PermintaanBeli): Promise<LivePositionRow | null> {
  const s = await siapkanBeli(p, "kirim");
  if (!s || !s.kp) return null;
  const sig = tandatangani(s.b.tx, s.kp);
  const raw: RawJup = { eksekutor: "jupiter", wallet: s.pubkey, blockhash: s.b.blockhash, lastValidBlockHeight: s.b.lastValidBlockHeight, lamports: s.lamports.toString(), quoteOut: s.q.outAmount, prioritas: s.b.prioritasLamports, varian: p.varian, alasan: p.alasan, ...(p.tambahKeLpId !== undefined ? { tambahKeLpId: p.tambahKeLpId } : {}) };
  // DITULIS SEBELUM KIRIM: signature = kunci pemulihan bila proses mati di tengah
  const trId = insertLiveTrade({ livePositionId: null, positionId: p.posId, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, side: "BUY", bps: null, usd: s.usdBeli, nativeAmount: Number(s.lamports) / LAMPORT_PER_SOL, reason: `${p.varian ?? "-"}[jupiter]: ${p.alasan}`, status: "JUP_KIRIM" });
  updateLiveTrade(trId, { orderId: `${AWALAN_ORDER_JUPITER}${sig}`, txHash: sig, rawJson: JSON.stringify(raw) });
  logger.info(`LIVE BELI Jupiter $${p.symbol ?? "?"} $${s.usdBeli} (${s.lamports} lamport, wallet ${ringkas(s.pubkey)}, tx ${sig.slice(0, 12)}…)`);
  sedangJalan.add(sig);
  try {
    const h = await kirimDanKonfirmasi(s.b.tx, sig, s.b.blockhash, s.b.lastValidBlockHeight, batasMs());
    if (h.status === "GAGAL") {
      updateLiveTrade(trId, { status: "GAGAL" });
      deps.notify(`❌ LIVE BELI $${p.symbol ?? "?"} (Jupiter) GAGAL: ${h.pesan.slice(0, 200)}`);
      return null;
    }
    if (h.status === "PERLU_CEK" || !h.tx) {
      updateLiveTrade(trId, { status: "PERLU_CEK" });
      deps.notify(`🔴 LIVE BELI $${p.symbol ?? "?"} (Jupiter) PERLU_CEK: ${h.pesan}. TIDAK diulang; bot memeriksa signature ${sig.slice(0, 16)}… tiap 30 dtk dan membukukan bila mendarat.\n${p.address}`);
      throw new Error(`beli Jupiter PERLU_CEK (${h.pesan}) tx ${sig}`);
    }
    return catatBeli(getTrade(trId)!, raw, h.tx, s.hargaSol, false);
  } finally {
    sedangJalan.delete(sig);
  }
}

function getTrade(id: number): LiveTradeRow | undefined {
  return getDb().prepare("SELECT * FROM live_trades WHERE id = ?").get(id) as LiveTradeRow | undefined;
}

/** Bukukan beli Jupiter yang mendarat dari isi NYATA (atomik: posisi + trade + kv wallet dalam satu transaksi DB). */
async function catatBeli(tr: LiveTradeRow, raw: RawJup, tx: TxRespon, hargaSol: number, pulih: boolean): Promise<LivePositionRow | null> {
  const isi = hitungIsi(tx, raw.wallet, tr.token_address);
  if (isi.tokenDelta <= 0n) {
    updateLiveTrade(tr.id, { status: "PERLU_CEK" });
    deps.notify(`🔴 LIVE BELI $${tr.symbol ?? "?"} (Jupiter): transaksi sukses tetapi token masuk ${isi.tokenDelta} — PERLU_CEK manual (tx ${tr.tx_hash ?? "?"}).`);
    return null;
  }
  const des = await deps.desimal(tr.token_address);
  const nativeIn = Number(solKeluarBeli(isi)) / LAMPORT_PER_SOL; // swap + sewa akun token (tanpa fee)
  const usdIn = nativeIn * hargaSol;
  const gasUsd = (Number(isi.fee) / LAMPORT_PER_SOL) * hargaSol;
  const lamSwap = raw.lamports ? Number(raw.lamports) : Number(solKeluarBeli(isi));
  const hargaIsi = des !== null ? ((lamSwap / LAMPORT_PER_SOL) * hargaSol) / (Number(isi.tokenDelta) / 10 ** des) : null; // harga swap murni
  // TJ: beli level tambahan → modal ditambahkan ke posisi yang sama bila masih terbuka (wallet sama); selain itu posisi baru
  const target = raw.tambahKeLpId !== undefined ? getLivePosition(raw.tambahKeLpId) : undefined;
  const tambah = !!target && target.status === "OPEN" && target.token_address.toLowerCase() === tr.token_address.toLowerCase() && kvGet(`live_jup_wallet_${target.id}`) === raw.wallet;
  const lp = tambah ? getDb().transaction(() => {
    const t = tambahModalLivePosition(target!.id, usdIn, nativeIn);
    updateLiveTrade(tr.id, { status: "SUKSES", livePositionId: t.id, tokenAmount: isi.tokenDelta.toString(), nativeAmount: nativeIn, usd: usdIn, gasUsd, priceUsd: hargaIsi });
    return t;
  })() : getDb().transaction(() => {
    const baru = insertLivePosition({ positionId: tr.position_id, chain: tr.chain, tokenAddress: tr.token_address, symbol: tr.symbol, varian: raw.varian ?? (tr.reason?.split("[")[0] ?? null), usdIn, nativeIn, catatan: pulih ? "eksekutor jupiter · dipulihkan dari signature" : "eksekutor jupiter" });
    kvSet(`live_jup_wallet_${baru.id}`, raw.wallet);
    if (hargaIsi && hargaIsi > 0) kvSet(`live_cv_isi_${baru.id}`, String(hargaIsi));
    updateLiveTrade(tr.id, { status: "SUKSES", livePositionId: baru.id, tokenAmount: isi.tokenDelta.toString(), nativeAmount: nativeIn, usd: usdIn, gasUsd, priceUsd: hargaIsi });
    return baru;
  })();
  deps.notify(
    `🟢 LIVE BELI $${tr.symbol ?? "?"} (solana, Jupiter${pulih ? ", dipulihkan" : ""}) $${usdIn.toFixed(2)} = ${nativeIn.toFixed(5)} SOL` +
      (hargaIsi ? ` @ ${hargaIsi.toPrecision(4)}` : "") + `, biaya jaringan $${gasUsd.toFixed(3)} — ${raw.varian ?? "?"} (${raw.alasan ?? ""})` +
      (tambah ? `\n➕ ditambahkan ke posisi live #${lp.id} (total masuk $${lp.usd_in.toFixed(2)})` : "") +
      `\nTanpa order di server: exit oleh bot (job ${raw.varian === "TJ" ? "live-tj" : "live-cv"}). tx ${(tr.tx_hash ?? "").slice(0, 18)}…`,
  );
  return lp;
}

// ---------------------------------------------------------------------------
// JUAL
// ---------------------------------------------------------------------------
/** Jual `fraction` dari saldo token wallet Jupiter posisi ini (semantik sama dengan jualLive GMGN: porsi dari yang dipegang). */
export async function jualJupiter(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  mulaiOrderLive();
  try { return await jualJupiterInti(lp0, fraction, alasan); } finally { selesaiOrderLive(); }
}
async function jualJupiterInti(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id) ?? lp0;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return false;
  // TIDAK DOBEL: jual sebelumnya masih di jalan / belum pasti (termasuk sesudah restart) → tunggu pulihkanJupiter
  if (adaOrderJupiterTertunda(lp.id) || kvGet(kunciJual(lp.id))) {
    logger.warn(`LIVE JUAL Jupiter #${lp.id} $${lp.symbol ?? "?"} (${alasan}) ditahan: order Jupiter sebelumnya belum tuntas`);
    return false;
  }
  const wallet = kvGet(`live_jup_wallet_${lp.id}`);
  if (!wallet) { deps.notify(`❌ LIVE JUAL #${lp.id} $${lp.symbol ?? "?"} (Jupiter): wallet posisi tidak tercatat — jual manual dari wallet Jupiter.`); return false; }
  const cj = configJupiter();
  let kp: Keypair;
  try { kp = await deps.muatKeypair(cj.fileKunci); } catch (err) { deps.notify(`❌ LIVE JUAL #${lp.id} $${lp.symbol ?? "?"} (Jupiter): ${(err as Error).message}`); return false; }
  if (kp.publicKey.toBase58() !== wallet) { deps.notify(`❌ LIVE JUAL #${lp.id} $${lp.symbol ?? "?"} (Jupiter): file kunci sekarang milik ${ringkas(kp.publicKey.toBase58())}, posisi di wallet ${ringkas(wallet)} — tidak dijual.`); return false; }
  const saldo = await deps.saldoToken(wallet, lp.token_address);
  if (saldo === null) { logger.warn(`LIVE JUAL Jupiter #${lp.id}: saldo token tak terbaca — coba lagi nanti`); return false; }
  if (saldo === 0n) {
    logger.warn(`LIVE JUAL Jupiter $${lp.symbol ?? "?"} (${alasan}) dibatalkan: saldo token 0 → rekonsiliasi`);
    await rekonsiliasiPosisiLive(lp);
    return false;
  }
  const bps = Math.max(1, Math.min(10_000, Math.round(fraction * 10_000)));
  const jumlah = bps >= 9_990 ? saldo : (saldo * BigInt(bps)) / 10_000n;
  if (jumlah <= 0n) return false;
  let q: QuoteJupiter;
  let b: HasilBangun;
  try {
    q = await quote(lp.token_address, WSOL_MINT, jumlah, cj.slippageBps);
    b = await bangunSwap(q, wallet, cj.maksPrioritasLamports);
  } catch (err) {
    deps.notify(`❌ LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% (Jupiter) GAGAL (${alasan}): ${String((err as Error).message).slice(0, 200)}\nBot mencoba lagi berkala; jual manual dari wallet Jupiter bila perlu.`);
    return false;
  }
  const sig = tandatangani(b.tx, kp);
  const raw: RawJup = { eksekutor: "jupiter", wallet, blockhash: b.blockhash, lastValidBlockHeight: b.lastValidBlockHeight, jumlahToken: jumlah.toString(), saldoSebelum: saldo.toString(), quoteOut: q.outAmount, prioritas: b.prioritasLamports, alasan };
  // TANDA SEBELUM KIRIM (kv + baris JUP_KIRIM): restart di tengah jual tidak menjual dua kali
  kvSet(kunciJual(lp.id), sig);
  const trId = insertLiveTrade({ livePositionId: lp.id, positionId: lp.position_id, chain: lp.chain, tokenAddress: lp.token_address, symbol: lp.symbol, side: "SELL", bps, usd: null, nativeAmount: null, reason: `${alasan} [jupiter]`, status: "JUP_KIRIM" });
  updateLiveTrade(trId, { orderId: `${AWALAN_ORDER_JUPITER}${sig}`, txHash: sig, rawJson: JSON.stringify(raw) });
  logger.info(`LIVE JUAL Jupiter $${lp.symbol ?? "?"} ${bps / 100}% (${alasan}) tx ${sig.slice(0, 12)}…`);
  sedangJalan.add(sig);
  try {
    const h = await kirimDanKonfirmasi(b.tx, sig, b.blockhash, b.lastValidBlockHeight, batasMs());
    if (h.status === "GAGAL") {
      updateLiveTrade(trId, { status: "GAGAL" });
      kvDel(kunciJual(lp.id));
      deps.notify(`❌ LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% (Jupiter) GAGAL (${alasan}): ${h.pesan.slice(0, 200)}\nBot mencoba lagi berkala.`);
      return false;
    }
    if (h.status === "PERLU_CEK" || !h.tx) {
      updateLiveTrade(trId, { status: "PERLU_CEK" });
      deps.notify(`🔴 LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% (Jupiter) PERLU_CEK (${alasan}): ${h.pesan}. Jual TIDAK diulang sampai signature ${sig.slice(0, 16)}… tuntas (diperiksa tiap 30 dtk).`);
      return false;
    }
    const hargaSol = (await deps.hargaSol()) ?? 0;
    return await catatJual(getTrade(trId)!, raw, h.tx, hargaSol, false);
  } finally {
    sedangJalan.delete(sig);
  }
}

/** Bukukan jual Jupiter yang mendarat dari isi NYATA (token keluar, SOL masuk kotor, fee); tutup posisi bila habis. */
async function catatJual(tr: LiveTradeRow, raw: RawJup, tx: TxRespon, hargaSol: number, pulih: boolean): Promise<boolean> {
  const lp = tr.live_position_id ? getLivePosition(tr.live_position_id) : undefined;
  if (!lp) { updateLiveTrade(tr.id, { status: "PERLU_CEK" }); return false; }
  const isi = hitungIsi(tx, raw.wallet, tr.token_address);
  const tokenKeluar = -isi.tokenDelta;
  const nativeOut = Number(solMasukJual(isi)) / LAMPORT_PER_SOL;
  const usdOut = hargaSol > 0 ? nativeOut * hargaSol : null;
  const gasUsd = hargaSol > 0 ? (Number(isi.fee) / LAMPORT_PER_SOL) * hargaSol : null;
  const des = await deps.desimal(tr.token_address);
  const priceUsd = usdOut !== null && des !== null && tokenKeluar > 0n ? usdOut / (Number(tokenKeluar) / 10 ** des) : null;
  const sebelum = raw.saldoSebelum ? BigInt(raw.saldoSebelum) : null;
  const sesudah = sebelum !== null ? sebelum - (tokenKeluar > 0n ? tokenKeluar : 0n) : null;
  const sisaBaru = (tr.bps ?? 0) >= 9_990 || (sesudah !== null && sesudah <= 0n)
    ? 0
    : sebelum !== null && sebelum > 0n && sesudah !== null ? Math.round((lp.sisa_bps * Number(sesudah)) / Number(sebelum)) : Math.round(lp.sisa_bps * (1 - (tr.bps ?? 0) / 10_000));
  getDb().transaction(() => {
    updateLiveTrade(tr.id, { status: "SUKSES", tokenAmount: (tokenKeluar > 0n ? tokenKeluar : 0n).toString(), nativeAmount: nativeOut, usd: usdOut, gasUsd, priceUsd });
    updateLivePositionAfterSell(lp.id, sisaBaru, usdOut ?? 0, nativeOut);
    kvDel(kunciJual(lp.id));
  })();
  let teks = `🔵 LIVE JUAL $${lp.symbol ?? "?"} ${(tr.bps ?? 0) / 100}% (${raw.alasan ?? tr.reason ?? ""}, Jupiter${pulih ? ", dipulihkan" : ""})` +
    (usdOut !== null ? ` → $${usdOut.toFixed(2)} (${nativeOut.toFixed(5)} SOL)` : " → nilai jual belum diketahui (harga SOL tidak ada)") +
    (priceUsd ? ` @ ${priceUsd.toPrecision(4)}` : "") + (gasUsd !== null ? `, biaya jaringan $${gasUsd.toFixed(3)}` : "");
  if (sisaBaru === 0) teks += tutupPosisiLiveTerjual(lp, usdOut === null ? "nilai jual terakhir tidak diketahui" : null);
  else teks += `\nSisa live ${(sisaBaru / 100).toFixed(0)}% dari awal.`;
  deps.notify(teks);
  return true;
}

// ---------------------------------------------------------------------------
// PEMULIHAN (job live-cv)
// ---------------------------------------------------------------------------
let pulihJalan = false;
/**
 * Tuntaskan order Jupiter JUP_KIRIM/PERLU_CEK yang tidak sedang dikirim proses ini: signature ada on-chain → bukukan dari isi
 * NYATA; gagal / kedaluwarsa tanpa mendarat → GAGAL (jual: tanda kv dilepas → boleh dicoba lagi; sebelum itu saldo on-chain
 * dicek — bila saldo sudah turun tanpa jejak, tetap PERLU_CEK + notify sekali untuk dicek manual).
 */
export async function pulihkanJupiter(): Promise<number> {
  // dua job (live-cv & live-tj, 25 Sep 2026) memanggil ini → satu pemulihan pada satu waktu (tidak membukukan trade yang sama dua kali)
  if (pulihJalan) return 0;
  pulihJalan = true;
  try { return await pulihkanJupiterInti(); } finally { pulihJalan = false; }
}
async function pulihkanJupiterInti(): Promise<number> {
  const daftar = getDb().prepare("SELECT * FROM live_trades WHERE order_id LIKE 'jupiter:%' AND status IN ('JUP_KIRIM', 'PERLU_CEK') ORDER BY id").all() as LiveTradeRow[];
  let n = 0;
  for (const tr of daftar) {
    const sig = tr.tx_hash ?? tr.order_id!.slice(AWALAN_ORDER_JUPITER.length);
    if (sedangJalan.has(sig)) continue;
    const raw = bacaRaw(tr);
    if (!raw) continue;
    try {
      const st = await statusSignature(sig, raw.lastValidBlockHeight);
      if (st.status === "PERLU_CEK") continue;
      if (st.status === "SUKSES" && st.tx) {
        const hargaSol = (await deps.hargaSol()) ?? 0;
        if (tr.side === "BUY") {
          if (tr.live_position_id) { updateLiveTrade(tr.id, { status: "SUKSES" }); continue; }
          if (!(hargaSol > 0)) continue; // tanpa harga SOL usd_in salah → tunggu tick berikutnya
          await catatBeli(tr, raw, st.tx, hargaSol, true);
        } else await catatJual(tr, raw, st.tx, hargaSol, true);
        n++;
        continue;
      }
      // GAGAL: tidak mendarat / gagal di jaringan
      if (tr.side === "SELL" && tr.live_position_id && raw.saldoSebelum) {
        const saldo = await deps.saldoToken(raw.wallet, tr.token_address);
        if (saldo === null) continue;
        if (saldo * 100n < BigInt(raw.saldoSebelum) * 98n) {
          const kN = `live_jup_cek_manual_${tr.id}`;
          if (!kvGet(kN)) { kvSet(kN, "1"); deps.notify(`🔴 LIVE JUAL #${tr.live_position_id} $${tr.symbol ?? "?"} (Jupiter): tx ${sig.slice(0, 16)}… tidak mendarat tetapi saldo token turun (${saldo} < ${raw.saldoSebelum}) — PERLU_CEK manual, jual otomatis ditahan.`); }
          continue;
        }
      }
      updateLiveTrade(tr.id, { status: "GAGAL" });
      if (tr.side === "SELL" && tr.live_position_id && kvGet(kunciJual(tr.live_position_id)) === sig) kvDel(kunciJual(tr.live_position_id));
      deps.notify(`⚪ LIVE ${tr.side === "BUY" ? "BELI" : "JUAL"} $${tr.symbol ?? "?"} (Jupiter) dituntaskan GAGAL: ${st.pesan.slice(0, 160)}.${tr.side === "SELL" ? " Saldo on-chain utuh — jual boleh dicoba lagi." : " Tidak ada posisi."}`);
      n++;
    } catch (err) {
      logger.warn({ err: String(err), tr: tr.id }, "pemulihan Jupiter gagal");
    }
  }
  return n;
}

// ---------------------------------------------------------------------------
// SIMULASI (tanpa kirim) — mode "jupiter-simulasi" & CLI jupiter-cek
// ---------------------------------------------------------------------------
export interface LaporanSimulasi { ok: boolean; ringkas: string }

/** Simulasi beli live conviction: gerbang & saringan yang SAMA dengan beli nyata, lalu simulateTransaction. Tidak menandatangani/mengirim. */
export async function simulasiBeliJupiter(p: PermintaanBeli): Promise<LaporanSimulasi> {
  const s = await siapkanBeli(p, "simulasi");
  if (!s) return { ok: false, ringkas: "lewat/gagal sebelum simulasi (lihat pesan)" };
  const h = await simulasi(s.b.tx);
  const ringkasan = `simulasi beli $${s.usdBeli} (${s.lamports} lamport) → ${s.q.outAmount} token mentah, rute ${s.q.routePlan.map((r) => r.swapInfo?.label ?? "?").join(">")}, dampak ${(Number(s.q.priceImpactPct) * 100).toFixed(2)}%, prioritas ${s.b.prioritasLamports ?? "?"} lamport, unit ${h.unit ?? "?"}: ${h.ok ? "OK" : `GAGAL ${h.err}`}`;
  deps.notify(`🧪 LIVE ${p.varian === "TJ" ? "TANGGA TJ" : "CONVICTION"} (jupiter-simulasi) $${p.symbol ?? "?"}: ${ringkasan}. TIDAK ada transaksi dikirim.`);
  return { ok: h.ok, ringkas: ringkasan };
}

/** CLI: simulasi beli tanpa gerbang live (hanya mekanik quote → swap → simulate). */
export async function simulasiBeliMentah(mint: string, usd: number): Promise<LaporanSimulasi & { log: string[] }> {
  const cj = configJupiter();
  const pubkey = await deps.pubkeySimulasi();
  const hargaSol = await deps.hargaSol();
  if (!hargaSol) return { ok: false, ringkas: "harga SOL tidak tersedia", log: [] };
  const lamports = BigInt(Math.round((usd / hargaSol) * LAMPORT_PER_SOL));
  const q = await quote(WSOL_MINT, mint, lamports, cj.slippageBps);
  const b = await bangunSwap(q, pubkey, cj.maksPrioritasLamports);
  const h = await simulasi(b.tx);
  return { ok: h.ok, ringkas: `beli $${usd} = ${lamports} lamport → ${q.outAmount} token mentah; rute ${q.routePlan.map((r) => r.swapInfo?.label ?? "?").join(">")}; dampak ${(Number(q.priceImpactPct) * 100).toFixed(2)}%; prioritas ${b.prioritasLamports ?? "?"} lamport; unit ${h.unit ?? "?"}; simulasi ${h.ok ? "OK" : `GAGAL ${h.err}`}`, log: h.log };
}

/** CLI: simulasi jual `porsi` (0–1) dari saldo token wallet. */
export async function simulasiJualMentah(mint: string, porsi: number): Promise<LaporanSimulasi & { log: string[] }> {
  const cj = configJupiter();
  const pubkey = await deps.pubkeySimulasi();
  const saldo = await deps.saldoToken(pubkey, mint);
  if (saldo === null) return { ok: false, ringkas: "saldo token tak terbaca", log: [] };
  const bps = Math.max(1, Math.min(10_000, Math.round(porsi * 10_000)));
  const jumlah = bps >= 9_990 ? saldo : (saldo * BigInt(bps)) / 10_000n;
  if (jumlah <= 0n) return { ok: false, ringkas: `saldo token ${saldo} → jumlah jual 0`, log: [] };
  const q = await quote(mint, WSOL_MINT, jumlah, cj.slippageBps);
  const b = await bangunSwap(q, pubkey, cj.maksPrioritasLamports);
  const h = await simulasi(b.tx);
  const hargaSol = await deps.hargaSol();
  const usd = hargaSol ? (Number(q.outAmount) / LAMPORT_PER_SOL) * hargaSol : null;
  return { ok: h.ok, ringkas: `jual ${bps / 100}% = ${jumlah} token mentah → ${q.outAmount} lamport${usd !== null ? ` (≈$${usd.toFixed(2)})` : ""}; dampak ${(Number(q.priceImpactPct) * 100).toFixed(2)}%; prioritas ${b.prioritasLamports ?? "?"} lamport; unit ${h.unit ?? "?"}; simulasi ${h.ok ? "OK" : `GAGAL ${h.err}`}`, log: h.log };
}
