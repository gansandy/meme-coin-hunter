import { getConfig, saveConfig } from "../config.js";
import { tpsStandar } from "./rencanaTp.js";
import { getPosition, getTokenById, getTokenByAddress, listOpenPositions, type TokenRow } from "../db/repos.js";
import { kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import {
  closeLivePosition,
  kurangiModalLivePosition,
  tambahModalLivePosition,
  gasLivePosisi,
  getLivePosition,
  getLivePositionByPaper,
  insertLivePosition,
  insertLiveTrade,
  listLivePositions,
  listLiveTrades,
  listLiveTradesPending,
  listLiveTradesSince,
  listOpenLivePositions,
  pnlLiveSejak,
  updateLivePositionAfterSell,
  updateLiveTrade,
  type LivePositionRow,
} from "../db/live.js";
import {
  CHAIN_GMGN,
  DESIMAL_NATIVE,
  SIMBOL_NATIVE,
  alamatToken,
  ambil,
  dariUnit,
  gasPrice,
  hargaNativeUsd,
  keUnit,
  kunciApiTrade,
  kunciPublikPem,
  permintaanTandaTangan,
  queryOrder,
  quoteTrade,
  siapTrade,
  swapTrade,
  walletUntuk,
  daftarStrategi,
  batalkanStrategi,
  type ParamSwap,
  type KondisiOrder,
} from "./gmgnTrade.js";
import type { Chain, SecurityReport } from "../collectors/types.js";
import { getDb } from "../db/database.js";
import { mulaiOrderLive, selesaiOrderLive } from "../util/jalurLive.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata / laporan profit → tetap masuk chat utama mode ringkas
import { hargaIndependen } from "./penjagaHarga.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchTokenInfo, fetchSecurityOpen } from "../collectors/gmgnOpen.js";
import { nilaiSkorRugToken } from "../belajar/skorRugToken.js";
import { daftarHijauEfektif } from "../belajar/daftarHijau.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";
import { desimalMintSolanaRpc, lamportKeSol, ringkasTxSolana, saldoNativeSolana, saldoTokenSolana, signaturWallet } from "./solanaRpc.js";

// EKSEKUTOR LIVE (uang sungguhan, kecil) — CERMIN posisi paper lewat GMGN OpenAPI.
// Prinsip (keputusan user 4 Sep 2026, "mulai besok kita gunakan sedikit uang"):
//   • Paper tetap berjalan persis seperti sekarang untuk semua varian.
//   • Posisi paper dari varian yang di-whitelist (bawaan: F di Robinhood) DICERMINKAN live
//     dengan ukuran tetap kecil (gmgnTrade.modalPerPosisiUsd) — hanya pengisian PERTAMA.
//   • Setiap jual paper (TP/SL/thesis/rug/manual/darurat) dicerminkan sebagai jual live
//     dengan persentase saldo yang sama (input_amount_bps), jadi tidak perlu tahu jumlah token.
//   • Pengaman: saklar aktif (hanya user lewat /live_on), whitelist varian & chain, maks posisi,
//     maks beli per jam, batas rugi harian (→ jeda sampai besok), honeypot/pajak jual, likuiditas
//     minimal, jeda otomatis bila API menolak (ban/401), kill switch /live_off & /live_jual_semua.
//   • Catatan terpisah (live_positions/live_trades) — PnL paper tidak tercemar.
// Kunci wallet TIDAK ada di sini; GMGN memegang wallet, kita hanya mengirim order bertanda tangan.

// Diverifikasi 4 Sep 2026 lewat /v1/user/info akun dagang: native EVM (ETH/BNB) = 0x000…000;
// SOL tercantum sebagai So111…111 (gmgn-cli memakai wSOL So111…112 untuk swap).
const NATIVE_ALT: Record<string, string[]> = {
  evm: ["0x0000000000000000000000000000000000000000", "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"],
  solana: ["So11111111111111111111111111111111111111112", "So11111111111111111111111111111111111111111"],
};

interface HasilOrder {
  status: "SUKSES" | "GAGAL" | "TIDAK_PASTI";
  txHash: string | null;
  inAmount: string | null;
  outAmount: string | null;
  gasUsd: number | null;
  priceUsd: number | null;
  pesan: string;
  raw: string;
}

// ---------- antrean serial per kunci (posisi) agar beli/jual tidak saling salip ----------
const antrean = new Map<string, Promise<unknown>>();
function serial<T>(kunci: string, fn: () => Promise<T>): Promise<T> {
  const prev = antrean.get(kunci) ?? Promise.resolve();
  const p = prev.then(fn, fn);
  antrean.set(kunci, p.catch(() => undefined));
  return p;
}

// ---------- waktu ----------
function awalHariJakarta(now = Date.now()): number {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) - 7 * 3600_000;
}

// ---------- status & pengaman ----------
export function jedaSampai(): number {
  return Number(kvGet("live_jeda_sampai") ?? 0);
}

export function liveAktif(): boolean {
  return getConfig().gmgnTrade.aktif && Date.now() >= jedaSampai();
}

function jedaLive(menit: number, alasan: string): void {
  const sampai = Date.now() + menit * 60_000;
  if (sampai > jedaSampai()) {
    kvSet("live_jeda_sampai", String(sampai));
    kvSet("live_jeda_alasan", alasan);
    notify(`⏸️ LIVE dijeda ${menit >= 60 ? `${(menit / 60).toFixed(1)} jam` : `${menit} mnt`} (sampai ${formatJakarta(sampai)}): ${alasan}`);
  }
}

export function hentikanLive(alasan: string): void {
  const c = getConfig();
  if (!c.gmgnTrade.aktif) return;
  c.gmgnTrade.aktif = false;
  saveConfig(c);
  logger.warn(`LIVE dimatikan: ${alasan}`);
}

function nativeAddr(chain: Chain): string {
  const override = kvGet(`live_native_${chain}`);
  if (override) return override;
  const c = getConfig().gmgnTrade.tokenNative[chain];
  if (c) return c;
  return chain === "solana" ? NATIVE_ALT.solana![0]! : NATIVE_ALT.evm![0]!;
}

function keamananBuruk(token: TokenRow): string | null {
  if (!token.security_json) return null;
  try {
    const s = JSON.parse(token.security_json) as Partial<SecurityReport>;
    if (s.isHoneypot === true) return "honeypot";
    const maks = getConfig().uji.pajakMaksPct;
    if (Math.max(s.buyTaxPct ?? 0, s.sellTaxPct ?? 0) > maks) return `pajak beli ${s.buyTaxPct ?? "?"}% / jual ${s.sellTaxPct ?? "?"}% > ${maks}%`;
  } catch {
    /* abaikan */
  }
  return null;
}

function beliSatuJamTerakhir(): number {
  return listLiveTradesSince(Date.now() - 3600_000).filter((t) => t.side === "BUY" && t.status !== "GAGAL").length;
}

function pnlHariIni(): { pnl: number; jumlah: number; menang: number } {
  return pnlLiveSejak(awalHariJakarta());
}

// Bentuk respons /v1/trade/gas_price (diverifikasi 4 Sep 2026 di Robinhood): { high, average, low
// (wei), suggest_base_fee, *_prio_fee, native_token_usd_price, *_estimate_time }.
// User: "gas fee sesuaikan yang terbaik termurah yang masih jalan" → tier low (gmgnTrade.gasTingkat).
async function gasUntuk(chain: Chain): Promise<string | undefined> {
  if (chain === "solana") return undefined;
  const res = await gasPrice(chain);
  kvSet(`live_gas_raw_${chain}`, res.raw.slice(0, 600));
  if (!res.ok) return undefined;
  const tingkat = getConfig().gmgnTrade.gasTingkat;
  const urutan = tingkat === "cepat" ? ["high", "fast", "average", "low"] : tingkat === "normal" ? ["average", "standard", "low", "high"] : ["low", "slow", "average", "standard", "high"];
  let v = ambil(res.data, [...urutan, "gas_price", "gasPrice", "propose_gas_price", "suggest_gas_price"]);
  if (v && typeof v === "object") v = ambil(v, ["gas_price", "gasPrice", "value", "price", "max_fee_per_gas"]);
  // Harga native ikut dikirim GMGN → cadangan bila CoinGecko/DexScreener gagal
  const hn = Number(ambil(res.data, ["native_token_usd_price"]));
  if (Number.isFinite(hn) && hn > 0) kvSet(`live_native_usd_${chain}`, String(hn));
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  // < 1e6 → hampir pasti gwei (BSC 0,05–5 gwei; ETH L2 0,01–1 gwei) → wei
  return n < 1e6 ? String(Math.round(n * 1e9)) : String(Math.round(n));
}

export async function hargaNativeAtauCadangan(chain: Chain): Promise<number | null> {
  const h = await hargaNativeUsd(chain);
  if (h) return h;
  const c = Number(kvGet(`live_native_usd_${chain}`) ?? 0);
  return c > 0 ? c : null;
}

// Bentuk query_order GMGN (diverifikasi uji beli 4 Sep 2026 14:17): data.{status:"confirmed", hash,
// order_id, report:{input_amount, output_amount, price_usd, gas_native, gas_usd, height, ...}}
function bacaStatus(data: unknown): { st: string; txHash: string | null; inAmount: string | null; outAmount: string | null; gasUsd: number | null; priceUsd: number | null; err: string } {
  const st = String(ambil(data, ["status", "state", "order_status", "tx_status", "swap_status"]) ?? "").toLowerCase();
  const tx = ambil(data, ["tx_hash", "hash", "txHash", "signature", "tx_id", "txid"]);
  const inA = ambil(data, ["input_amount", "in_amount", "amount_in", "input_token_amount"]);
  const outA = ambil(data, ["output_amount", "out_amount", "amount_out", "received_amount", "output_token_amount", "real_output_amount"]);
  const gas = Number(ambil(data, ["gas_usd", "fee_usd"]));
  const px = Number(ambil(data, ["price_usd"]));
  const err = ambil(data, ["error", "err_msg", "error_msg", "fail_reason", "failed_reason", "reason", "message"]);
  return {
    st,
    txHash: typeof tx === "string" && tx.length > 8 ? tx : null,
    inAmount: inA !== undefined ? String(inA) : null,
    outAmount: outA !== undefined ? String(outA) : null,
    gasUsd: Number.isFinite(gas) && gas > 0 ? gas : null,
    priceUsd: Number.isFinite(px) && px > 0 ? px : null,
    err: err !== undefined ? String(err) : "",
  };
}

async function tungguOrder(orderId: string, chain: Chain): Promise<HasilOrder> {
  const t = getConfig().gmgnTrade;
  const mulai = Date.now();
  let terakhir: HasilOrder = { status: "TIDAK_PASTI", txHash: null, inAmount: null, outAmount: null, gasUsd: null, priceUsd: null, pesan: "belum ada jawaban", raw: "" };
  // Uji jual 14:21 (4 Sep): poll tiap 3 dtk memicu "IP is temporarily banned" berulang — paket
  // gratis. Jeda pertama 6 dtk (order biasanya sudah confirmed), lalu tiap pollDetik; bila 429,
  // tunggu sampai reset_at yang dikirim GMGN agar ban tidak diperpanjang.
  await tidur(6_000);
  while (Date.now() - mulai < t.pollMaksDetik * 1000) {
    const res = await queryOrder(orderId, chain);
    if (res.ok && res.data) {
      const b = bacaStatus(res.data);
      terakhir = { status: "TIDAK_PASTI", txHash: b.txHash, inAmount: b.inAmount, outAmount: b.outAmount, gasUsd: b.gasUsd, priceUsd: b.priceUsd, pesan: b.st || b.err, raw: res.raw };
      if (/^(success|succeeded|successful|filled|completed?|confirmed|done|finished?|executed|landed)$/.test(b.st)) return { ...terakhir, status: "SUKSES" };
      if (/fail|error|revert|cancel|expired|reject|dropped/.test(b.st) || (b.err && /fail|revert|insufficient/i.test(b.err))) {
        return { ...terakhir, status: "GAGAL", pesan: b.err || b.st };
      }
      await tidur(t.pollDetik * 1000);
    } else {
      terakhir = { ...terakhir, pesan: res.msg, raw: res.raw || terakhir.raw };
      let reset = 0;
      try {
        reset = Number((JSON.parse(res.raw) as { reset_at?: unknown }).reset_at ?? 0);
      } catch {
        /* abaikan */
      }
      const tunggu = res.http === 429 && reset > 0 ? Math.min(60_000, Math.max(3_000, reset * 1000 - Date.now() + 1_500)) : Math.max(10_000, t.pollDetik * 1000);
      await tidur(tunggu);
    }
  }
  return terakhir;
}

function tanganiPenolakan(msg: string, http: number): void {
  if (/BANNED/i.test(msg)) jedaLive(5, `GMGN menolak: ${msg.slice(0, 120)}`);
  else if (/RATE_LIMIT|rate limit/i.test(msg) || http === 429) jedaLive(2, `GMGN rate limit walau sudah diulang: ${msg.slice(0, 100)} (paket gratis — upgrade di gmgn.ai/ai)`);
  else if (http === 401 || http === 403) jedaLive(30, `GMGN 401/403 — cek kunci API, kunci publik, whitelist IP server (${msg.slice(0, 100)})`);
}

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Kirim swap di JALUR PRIORITAS: data GMGN ditahan (util/jalurLive.ts); bila 429 "IP rate limit
// exceeded" (paket gratis, jatah per IP dibagi dengan kunci data), tunggu sampai reset_at yang
// dikirim GMGN lalu ulangi — maksimal 3 kali, ≤ 60 dtk per tunggu.
async function kirimSwap(body: ParamSwap): Promise<Awaited<ReturnType<typeof swapTrade>>> {
  let res = await swapTrade(body);
  // "GEvmValueLossTooHigh" (400, kode 40003712; HOODLIFE 4 Sep 14:59): pengaman GMGN menolak karena
  // nilai keluar quote SAAT ITU jauh di bawah nilai masuk — pada token yang harganya berayun keras
  // (vol 1 jam 39× likuiditas) ini sesaat; quote 3 menit kemudian normal (rugi 0–7%). Ulangi
  // maksimal 2× dengan jeda 8 dtk; kalau masih ditolak, biarkan — GMGN sedang melindungi kita.
  for (let ulang = 0; ulang < 2 && !res.ok && /ValueLoss/i.test(res.msg + res.raw); ulang++) {
    logger.warn(`GMGN menolak swap (nilai keluar terlalu rendah sesaat) — tunggu 8 dtk lalu ulangi, percobaan ${ulang + 2}`);
    await tidur(8_000);
    res = await swapTrade(body);
  }
  for (let ulang = 0; ulang < 3 && !res.ok && (res.http === 429 || /RATE_LIMIT_EXCEEDED|rate limit/i.test(res.msg)); ulang++) {
    let reset = 0;
    try {
      reset = Number((JSON.parse(res.raw) as { reset_at?: unknown }).reset_at ?? 0);
    } catch {
      /* abaikan */
    }
    const tunggu = reset > 0 ? Math.min(60_000, Math.max(2_000, reset * 1000 - Date.now() + 1_500)) : 15_000;
    logger.warn(`GMGN 429 saat swap — tunggu ${Math.round(tunggu / 1000)} dtk lalu ulangi (data GMGN ditahan), percobaan ${ulang + 2}`);
    await tidur(tunggu);
    res = await swapTrade(body);
  }
  return res;
}

function simbolDariDb(chain: Chain, address: string): string | null {
  try {
    const r = getDb().prepare("SELECT symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, address) as { symbol: string | null } | undefined;
    return r?.symbol ?? null;
  } catch {
    return null;
  }
}

function ringkasAlamat(a: string): string {
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

// ---------- BELI ----------
export interface PermintaanBeli {
  posId: number | null;
  chain: Chain;
  address: string;
  symbol: string | null;
  usd: number;
  varian: string | null;
  alasan: string;
  /** Rencana keluar paper (untuk jaring pengaman sisi server GMGN) */
  slPct?: number | null;
  tps?: Array<{ naikPct: number; jualPorsi: number }>;
  /** Batas mcap masuk khusus permintaan ini (varian CV); undefined = gmgnTrade.mcapMaksMasukUsd. 0 = tanpa batas. */
  mcapMaksUsd?: number;
  /**
   * VARIAN TJ (tangga, 25 Sep 2026): beli level 2–3 MENAMBAH ke posisi live yang sudah ada (id ini) alih-alih membuka posisi baru —
   * jual live = persen saldo wallet, jadi token yang sama wajib satu posisi. Posisi harus OPEN & token sama, kalau tidak beli dibatalkan.
   */
  tambahKeLpId?: number;
}

/** Varian live kartu CONVICTION (src2/dagang/liveCv.ts). Exit: TP modal + moonbag, TANPA loss_stop. */
export const VARIAN_LIVE_CV = "CV";
/** Varian live TANGGA KOL Jewawut (src2/dagang/liveTj.ts). Exit oleh bot: jual semua di 3× rata-rata tertimbang, TANPA order GMGN/SL. */
export const VARIAN_LIVE_TJ = "TJ";
/** Varian live IKUTI PILIHAN BADIDOYO (src2/dagang/bdy.ts, 26 Sep 2026). Exit HANYA oleh bot: 50 % di 2×, sisa SL impas / END OF RUN.
 *  Tanpa order GMGN, tanpa lantai/stop/top-10 umum (aturan pemilik: tidak ada SL lain). */
export const VARIAN_LIVE_BDY = "BDY";

/** Posisi tambahan TJ yang diminta masih layak ditambah? null = boleh; selain itu alasan tolak (jalur GMGN & Jupiter). */
export function alasanTolakTambah(p: PermintaanBeli): string | null {
  if (p.tambahKeLpId === undefined) return null;
  const lp = getLivePosition(p.tambahKeLpId);
  if (!lp) return `posisi #${p.tambahKeLpId} tidak ada`;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return `posisi #${lp.id} sudah tutup`;
  if (lp.chain !== p.chain || lp.token_address.toLowerCase() !== p.address.toLowerCase()) return `posisi #${lp.id} token lain`;
  if (lp.varian !== p.varian) return `posisi #${lp.id} varian ${lp.varian ?? "-"} ≠ ${p.varian ?? "-"}`;
  return null;
}

// ---------- JARING PENGAMAN KEDUA: order kondisi di server GMGN ----------
// Ditempelkan ke swap beli (condition_orders, sell_ratio_type hold_amount = % dari yang masih dipegang saat
// terpicu, jadi tidak pernah menjual lebih dari sisa). Isi: loss_stop 100% pada SL rencana + slTambahanPct
// (bot yang hidup bertindak lebih dulu di SL rencana), dan profit_stop_trace 100% setelah
// trailingSetelahPct dengan drawdown trailingDrawdownPct. TP bertahap tetap urusan bot (kehilangan sebagian
// profit tidak "menghancurkan"; kehilangan modal iya). Bila bot mati atau umpannya rusak, GMGN tetap
// mengeksekusi (latensi server GMGN < 0,3 dtk).
export function kondisiPengaman(p: PermintaanBeli): KondisiOrder[] | null {
  // VARIAN TJ (25 Sep 2026): TANPA order di server GMGN — exit = jual SEMUA di 3× harga rata-rata tertimbang SEMUA level (bukan
  // harga beli satu swap), dipegang bot (job live-tj). Tanpa loss_stop (bukti tangga: stop memperburuk).
  if (p.varian === VARIAN_LIVE_TJ) return null;
  if (p.varian === VARIAN_LIVE_BDY) return null; // BDY: exit dipegang bot (bdy.ts) — tanpa TP/trailing/loss_stop di server GMGN
  const c = getConfig().gmgnTrade.pengamanServer;
  if (!c.aktif) return null;
  // VARIAN CV (24 Sep 2026): TP modal + moonbag dari p.tps, trailing hanya bila cv.moonbagTrailingPct diisi, TANPA loss_stop
  // (backtest kartu conviction: stop apa pun memperburuk). Varian lain tidak melewati cabang ini.
  if (p.varian === VARIAN_LIVE_CV) {
    const daftarCv: KondisiOrder[] = (p.tps ?? []).map((tp) => ({ order_type: "profit_stop", side: "sell", price_scale: String(Math.round(tp.naikPct)), sell_ratio: String(Math.round(tp.jualPorsi * 100)) }));
    const trail = getConfig().gmgnTrade.cv.moonbagTrailingPct;
    if (trail !== null && p.tps && p.tps.length > 0) {
      daftarCv.push({ order_type: "profit_stop_trace", side: "sell", price_scale: String(Math.round(Math.min(...p.tps.map((t) => t.naikPct)))), sell_ratio: "100", drawdown_rate: String(trail) });
    }
    return daftarCv.length ? daftarCv : null;
  }
  const sl = p.slPct ?? getConfig().strategi.stopLossPct;
  // 6 Sep 2026 00:40 ($Ponsan): exit live DIPEGANG GMGN SEPENUHNYA, relatif ke harga beli LIVE (bukan paper):
  // TP bertahap sesuai rencana (hold_amount = porsi dari sisa, sama dengan semantik paper), trailing sisa
  // setelah TP terakhir, SL persis di SL rencana. Bot hanya menjual untuk thesis stop/rug/manual.
  const tps = p.tps && p.tps.length > 0 ? p.tps : tpsStandar(p.chain);
  const tpTerakhir = Math.max(...tps.map((t) => t.naikPct));
  const daftar: KondisiOrder[] = [];
  // Varian yang exit-nya dipegang bot (F4R): TP tidak dipasang di GMGN — bot mencerminkan TP1/SL/state runner dari paper;
  // GMGN hanya cadangan bila bot mati: loss_stop di SL rencana + trailing bencana setelah +trailingSetelahPct.
  const hanyaCadangan = !!p.varian && c.hanyaCadanganVarian.includes(p.varian);
  if (!hanyaCadangan) for (const tp of tps) daftar.push({ order_type: "profit_stop", side: "sell", price_scale: String(Math.round(tp.naikPct)), sell_ratio: String(Math.round(tp.jualPorsi * 100)) });
  daftar.push({ order_type: "profit_stop_trace", side: "sell", price_scale: String(Math.round(Math.max(tpTerakhir, c.trailingSetelahPct))), sell_ratio: "100", drawdown_rate: String(c.trailingDrawdownPct) });
  // Profit v1 (15 Sep 2026): stop cadangan GMGN = SL rencana + slTambahanPct (30 → 35) — bot bertindak dulu dengan konfirmasi,
  // GMGN hanya menangkap crash cepat; setara jarak ini dulu tertulis di komentar config tapi tidak pernah dipakai.
  if (!c.tanpaSl) daftar.push({ order_type: "loss_stop", side: "sell", price_scale: String(Math.min(95, Math.round(sl + c.slTambahanPct))), sell_ratio: "100" });
  return daftar;
}

function teksPengaman(k: KondisiOrder[]): string {
  return k.map((o) => (o.order_type === "loss_stop" ? `SL −${o.price_scale}%` : o.order_type === "profit_stop_trace" ? `trailing ${o.sell_ratio}% setelah +${o.price_scale}% (turun ${o.drawdown_rate}% dari puncak)` : o.order_type === "profit_stop" ? `TP +${o.price_scale}% jual ${o.sell_ratio}%` : `${o.order_type} ${o.price_scale}%`)).join(", ");
}

/** Setelah beli: cari order strategi GMGN untuk token ini dan simpan id-nya (kv gmgn_pengaman_<lp>). */
async function catatPengamanServer(lp: LivePositionRow): Promise<void> {
  try {
    await tidur(3_000);
    const res = await daftarStrategi(lp.chain as Chain);
    if (!res.ok || !res.data) { logger.warn(`pengaman server: daftar strategi gagal (${res.msg})`); return; }
    const semua = daftarDariRespons(res.data);
    const milik = semua.filter((o) => String(o.base_token ?? o.token_address ?? "").toLowerCase() === lp.token_address.toLowerCase());
    if (milik.length === 0) {
      notify(`⚠️ LIVE #${lp.id} $${lp.symbol ?? "?"}: order pengaman GMGN TIDAK terlihat di server (GMGN membuatnya best-effort). Posisi hanya dijaga bot.`);
      return;
    }
    const ids = milik.map((o) => String(o.order_id ?? o.id ?? "")).filter(Boolean);
    kvSetJson(`gmgn_pengaman_${lp.id}`, { ids, pada: Date.now() });
    logger.info(`pengaman server LIVE #${lp.id}: ${ids.length} order strategi tercatat`);
  } catch (err) {
    logger.warn({ err: String(err) }, "pengaman server: catat gagal");
  }
}

function daftarDariRespons(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  const o = (data ?? {}) as Record<string, unknown>;
  for (const k of ["list", "orders", "items", "data"]) if (Array.isArray(o[k])) return o[k] as Array<Record<string, unknown>>;
  return [];
}

/** Posisi live selesai (dijual bot/manual) → batalkan order pengaman yang masih terbuka di GMGN. */
export async function batalkanPengamanServer(lp: LivePositionRow): Promise<void> {
  const rec = kvGetJson<{ ids: string[] } | null>(`gmgn_pengaman_${lp.id}`, null);
  if (!rec || rec.ids.length === 0) return;
  const from = walletUntuk(lp.chain as Chain);
  if (!from) return;
  for (const id of rec.ids) {
    try {
      const res = await batalkanStrategi(lp.chain as Chain, from, id);
      // "Operation is forbidden" = order sudah ditutup GMGN sendiri (token habis dijual) — bukan kegagalan
      logger.info(`pengaman server LIVE #${lp.id}: batal ${id.slice(0, 8)} → ${res.ok ? "ok" : /forbidden|not found|closed/i.test(res.msg) ? "sudah tertutup di GMGN" : res.msg}`);
      await tidur(1_100);
    } catch (err) {
      logger.debug({ err: String(err) }, "batal pengaman gagal");
    }
  }
  kvSet(`gmgn_pengaman_${lp.id}`, "");
}

/** Panggilan JSON-RPC EVM sederhana lewat RPC pemantau FW (Alchemy bila dipasang) → RPC publik. */
async function rpcEvm(chain: Chain, method: string, params: unknown[]): Promise<unknown> {
  const urls = [...(getConfig().fomoWallet.rpc[chain] ?? []), RPC_EVM[chain] ?? ""].filter(Boolean);
  let terakhir: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12_000) });
      const j = (await res.json()) as { result?: unknown; error?: { message?: string } };
      if (j.error) { terakhir = new Error(j.error.message ?? "rpc error"); continue; }
      return j.result;
    } catch (err) { terakhir = err; }
  }
  throw terakhir ?? new Error("rpc gagal");
}

/**
 * EKSEKUTOR POSISI (24 Sep 2026): posisi live yang dibeli lewat Jupiter (src2/dagang/eksekutorJupiter.ts) memakai WALLET SENDIRI
 * (keypair milik pemilik), bukan wallet GMGN. Penanda = trade BUY dengan order_id "jupiter:<signature>" (ditulis sebelum kirim);
 * wallet = kv live_jup_wallet_<id> (pubkey yang dipakai saat beli). Semua pembacaan saldo/rekonsiliasi posisi memakai walletPosisi().
 */
export const AWALAN_ORDER_JUPITER = "jupiter:";
export function posisiJupiter(lpId: number): boolean {
  return !!getDb().prepare("SELECT 1 FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND order_id LIKE 'jupiter:%' LIMIT 1").get(lpId);
}
export function walletPosisi(lp: LivePositionRow): string | null {
  if (posisiJupiter(lp.id)) {
    const w = kvGet(`live_jup_wallet_${lp.id}`);
    return w && w.trim() ? w.trim() : null;
  }
  return walletUntuk(lp.chain as Chain);
}
/** Order Jupiter posisi ini yang masih di jalan / belum pasti (JUP_KIRIM / PERLU_CEK) → saldo on-chain belum boleh dibukukan. */
export function adaOrderJupiterTertunda(lpId: number): boolean {
  return !!getDb().prepare("SELECT 1 FROM live_trades WHERE live_position_id = ? AND order_id LIKE 'jupiter:%' AND status IN ('JUP_KIRIM', 'PERLU_CEK') LIMIT 1").get(lpId);
}

/** Token yang dibeli untuk posisi live ini (unit terkecil), dari trade BUY yang sukses. */
function tokenDibeli(lp: LivePositionRow): bigint | null {
  // TJ: satu posisi berisi beberapa beli level → JUMLAH semua beli sukses (varian lain: satu beli, perilaku lama tidak berubah)
  // BDY (26 Sep 2026): mode "duaLangkah" = Entry 1 + Entry 2 ke posisi yang sama → juga dijumlah
  if (lp.varian === VARIAN_LIVE_TJ || lp.varian === VARIAN_LIVE_BDY) {
    const rows = getDb().prepare("SELECT token_amount FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' AND token_amount IS NOT NULL").all(lp.id) as Array<{ token_amount: string }>;
    let total = 0n;
    try { for (const x of rows) total += BigInt(String(x.token_amount).split(".")[0] || "0"); } catch { return null; }
    return rows.length ? total : null;
  }
  const r = getDb().prepare("SELECT token_amount FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' AND token_amount IS NOT NULL ORDER BY id DESC LIMIT 1").get(lp.id) as { token_amount: string } | undefined;
  try { return r?.token_amount ? BigInt(r.token_amount) : null; } catch { return null; }
}

/**
 * REKONSILIASI ON-CHAIN (6 Sep 2026, $Ponsan): order pengaman GMGN menjual tanpa sepengetahuan bot dan GMGN
 * tidak menampilkan order yang sudah tertutup. Kebenaran = saldo token di wallet: bila lebih kecil dari yang
 * seharusnya (dibeli × sisa), cari tx keluar token dari wallet sejak blok terakhir diperiksa, nilai ETH/BNB
 * yang diterima = selisih saldo native sebelum/sesudah blok tx (sudah bersih dari gas karena tx.from = wallet),
 * lalu perbarui sisa/usd_out; saldo 0 → posisi live ditutup dengan PnL nyata.
 */
export async function rekonsiliasiPosisiLive(lp0: LivePositionRow): Promise<void> {
  const lp = getLivePosition(lp0.id) ?? lp0;
  if (lp.status !== "OPEN") return;
  const chain = lp.chain as Chain;
  // Jupiter: order bot yang masih di jalan (saldo sudah turun, buku belum) tidak boleh terbaca sebagai "jual di luar bot"
  if (adaOrderJupiterTertunda(lp.id)) return;
  const wallet = walletPosisi(lp);
  const beli = tokenDibeli(lp);
  if (!wallet || !beli || beli <= 0n) return;
  const saldo = await saldoToken(chain, wallet, lp.token_address);
  if (saldo === null) return;
  const harapan = (beli * BigInt(lp.sisa_bps)) / 10_000n;
  if (saldo >= (harapan * 98n) / 100n) return; // tidak ada penjualan di luar bot
  try {
    const harga = (await hargaNativeAtauCadangan(chain)) ?? 0;
    // Jual di luar bot: EVM lewat log Transfer (eth_getLogs sejak blok terakhir), Solana lewat signature wallet
    // (getSignaturesForAddress + getTransaction) — keduanya mengembalikan native masuk, token keluar, tx pertama.
    const pindai = chain === "solana" ? await pindaiJualLuarSolana(lp, wallet) : await pindaiJualLuarEvm(lp, chain, wallet);
    const { nativeOut, tokenKeluar, hashPertama } = pindai;
    // 10 Sep 2026: desimal token untuk harga isi — EVM dianggap 18 (seperti semula), Solana dari mint (cache kv)
    const desimalTok = chain === "solana" ? ((await desimalMintSolana(lp.token_address)) ?? 6) : 18;
    const usdOut = nativeOut * harga;
    const sisaBaru = saldo === 0n ? 0 : Number((saldo * 10_000n) / beli);
    const bpsTerjual = Math.max(0, lp.sisa_bps - sisaBaru);
    updateLivePositionAfterSell(lp.id, sisaBaru, usdOut, nativeOut);
    // SIAPA yang menjual? GMGN mengeksekusi order syarat DARI wallet yang sama, jadi tx.from tidak
    // membedakan (diverifikasi 9 Sep 2026: semua jual "pengaman" berasal dari wallet dagang sendiri).
    // Yang membedakan hanya HARGA & PORSI: order TP dipasang di +tpPct dengan porsi tetap (40%, lalu 50%
    // dari sisa). Penjualan di harga rugi atau porsi di luar tangga itu = penjualan manual user di aplikasi.
    const beliTr = getDb().prepare("SELECT price_usd FROM live_trades WHERE live_position_id = ? AND side = 'BUY' ORDER BY id LIMIT 1").get(lp.id) as { price_usd: number | null } | undefined;
    const hargaIsi = tokenKeluar > 0n && harga > 0 ? usdOut / (Number(tokenKeluar) / 10 ** desimalTok) : null;
    const naikIsiPct = beliTr?.price_usd && hargaIsi ? ((hargaIsi - beliTr.price_usd) / beliTr.price_usd) * 100 : null;
    let tpPertama = 43;
    try { const tj = getDb().prepare("SELECT tp_json FROM positions WHERE id = ?").get(lp.position_id ?? -1) as { tp_json: string | null } | undefined;
      const arr = tj?.tp_json ? (JSON.parse(tj.tp_json) as Array<{ naikPct: number }>) : null;
      if (arr && arr.length > 0 && arr[0]!.naikPct > 0) tpPertama = arr[0]!.naikPct;
    } catch { /* pakai 43 */ }
    // SIAPA (11 Sep 2026, tinjauan 34 posisi live): TP1 GMGN terisi di +24…+36 % dari harga isi kita (acuan GMGN = harga
    // quote sebelum dampak beli, lalu dampak jual) → ambang 50 % dari TP1. Jual sisa di sekitar lantai stop dasar
    // (kv live_sl_dasar1/_ = order:<id>:<lantai>) = stop GMGN, bukan jual manual.
    let lantaiStop: number | null = null;
    for (const k of [`live_sl_dasar_${lp.id}`, `live_sl_dasar1_${lp.id}`]) { const m = (kvGet(k) ?? "").match(/^order:[^:]+:([0-9.eE+-]+)/); if (m?.[1] && Number(m[1]) > 0) { lantaiStop = Number(m[1]); break; } }
    const dariTp = naikIsiPct !== null && naikIsiPct >= tpPertama * 0.5;
    const dariStopDasar = !dariTp && lantaiStop !== null && hargaIsi !== null && hargaIsi >= lantaiStop * 0.8 && hargaIsi <= lantaiStop * 1.2;
    const dariGmgn = dariTp || dariStopDasar;
    const sebab = dariTp ? "TP_GMGN" : dariStopDasar ? "STOP_DASAR_GMGN" : "JUAL_LUAR_BOT";
    const trId = insertLiveTrade({ livePositionId: lp.id, positionId: lp.position_id, chain, tokenAddress: lp.token_address, symbol: lp.symbol, side: "SELL", bps: bpsTerjual, usd: usdOut, nativeAmount: nativeOut, reason: sebab, status: "SUKSES" });
    updateLiveTrade(trId, { txHash: hashPertama, tokenAmount: tokenKeluar.toString(), priceUsd: hargaIsi });
    const setelah = getLivePosition(lp.id)!;
    if (sisaBaru === 0) {
      const gasTotal = gasLivePosisi(lp.id);
      const pnl = setelah.usd_out - setelah.usd_in - gasTotal;
      closeLivePosition(lp.id, pnl, dariTp ? "dijual oleh order TP GMGN (server)" : dariStopDasar ? "dijual oleh stop dasar GMGN (lantai setelah TP)" : "terjual di luar bot (kemungkinan penjualan manual di aplikasi)");
      kvSet(`gmgn_pengaman_${lp.id}`, "");
      notify(`${dariTp ? "🛡 order TP GMGN" : dariStopDasar ? "🛡 stop dasar GMGN (lantai setelah TP)" : "✋ TERJUAL DI LUAR BOT (kemungkinan kamu jual manual)"} — LIVE #${lp.id} $${lp.symbol ?? "?"}: ${bpsTerjual / 100}% di ${naikIsiPct !== null ? (naikIsiPct >= 0 ? "+" : "") + naikIsiPct.toFixed(0) + "%" : "?"} → ≈$${usdOut.toFixed(2)} (${nativeOut.toFixed(5)} ${SIMBOL_NATIVE[chain]}). Posisi live selesai: masuk $${setelah.usd_in.toFixed(2)}, keluar $${setelah.usd_out.toFixed(2)}, gas $${gasTotal.toFixed(2)} → PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}.`);
    } else {
      notify(`${dariTp ? "🛡 order TP GMGN" : dariStopDasar ? "🛡 stop dasar GMGN (lantai setelah TP)" : "✋ TERJUAL DI LUAR BOT (kemungkinan kamu jual manual)"} — LIVE #${lp.id} $${lp.symbol ?? "?"}: ${bpsTerjual / 100}% di ${naikIsiPct !== null ? (naikIsiPct >= 0 ? "+" : "") + naikIsiPct.toFixed(0) + "%" : "?"} → ≈$${usdOut.toFixed(2)}; sisa ${(sisaBaru / 100).toFixed(0)}% masih dijaga.`);
    }
  } catch (err) {
    logger.warn({ err: String(err), lp: lp.id }, "rekonsiliasi posisi live gagal");
  }
}

/**
 * Porsi token posisi live yang MASIH ada di wallet (saldo on-chain ÷ jumlah beli), HANYA MEMBACA (24 Sep 2026, varian CV):
 * pembukuan penjualan GMGN tetap satu penulis (rekonsiliasiPosisiLive di liveTick). null = saldo/jumlah beli tak terbaca.
 */
export async function porsiSaldoLive(lp: LivePositionRow): Promise<number | null> {
  const wallet = walletPosisi(lp); // posisi Jupiter = saldo di wallet Jupiter
  const beli = tokenDibeli(lp);
  if (!wallet || !beli || beli <= 0n) return null;
  const saldo = await saldoToken(lp.chain as Chain, wallet, lp.token_address);
  if (saldo === null) return null;
  return Number((saldo * 10_000n) / beli) / 10_000;
}

interface HasilPindaiJualLuar { nativeOut: number; tokenKeluar: bigint; hashPertama: string | null }

/** EVM: log Transfer dari wallet sejak blok terakhir diperiksa (kv gmgn_rekon_blok_<lp>); native masuk = selisih saldo di blok tx. */
async function pindaiJualLuarEvm(lp: LivePositionRow, chain: Chain, wallet: string): Promise<HasilPindaiJualLuar> {
  const latest = parseInt(String(await rpcEvm(chain, "eth_blockNumber", [])), 16);
  const kunciBlok = `gmgn_rekon_blok_${lp.id}`;
  const dari = Math.max(1, Number(kvGet(kunciBlok) ?? 0) || latest - 20_000);
  const topik = ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "0x" + "0".repeat(24) + wallet.toLowerCase().replace(/^0x/, "")];
  const logs = (await rpcEvm(chain, "eth_getLogs", [{ fromBlock: "0x" + dari.toString(16), toBlock: "0x" + latest.toString(16), address: lp.token_address, topics: topik }])) as Array<{ transactionHash: string; blockNumber: string; data: string }> | null;
  kvSet(kunciBlok, String(latest + 1));
  const perTx = new Map<string, { blok: number; jumlah: bigint }>();
  for (const l of logs ?? []) {
    const ada = perTx.get(l.transactionHash);
    let n = 0n; try { n = BigInt(l.data); } catch { /* abaikan */ }
    if (ada) ada.jumlah += n; else perTx.set(l.transactionHash, { blok: parseInt(l.blockNumber, 16), jumlah: n });
  }
  let nativeOut = 0;
  let tokenKeluar = 0n;
  let hashPertama: string | null = null;
  for (const [hash, t] of perTx) {
    if (getDb().prepare("SELECT 1 FROM live_trades WHERE tx_hash = ? LIMIT 1").get(hash)) continue; // jual oleh bot sendiri
    const sebelum = BigInt(String(await rpcEvm(chain, "eth_getBalance", [wallet, "0x" + (t.blok - 1).toString(16)])));
    const sesudah = BigInt(String(await rpcEvm(chain, "eth_getBalance", [wallet, "0x" + t.blok.toString(16)])));
    const delta = Number(sesudah - sebelum) / 1e18;
    if (delta > 0) nativeOut += delta;
    tokenKeluar += t.jumlah;
    hashPertama = hashPertama ?? hash;
    await tidur(200);
  }
  return { nativeOut, tokenKeluar, hashPertama };
}

/**
 * SOLANA (10 Sep 2026): signature wallet dagang terbaru (maks REKON_SOL_MAKS_SIG per tick) sejak signature terakhir yang
 * disimpan di kv gmgn_rekon_sol_<lp> ({sig, slot, pada}); tiap tx dibaca jsonParsed → token mint keluar dari wallet
 * (pre − post token balance) dan SOL masuk (post − pre lamport wallet; wSOL sementara ditutup kembali ke wallet dalam tx
 * yang sama, jadi sudah termasuk). Tx bot sendiri (tx_hash di live_trades) dan tx yang tidak menyentuh mint dilewati.
 * Tanpa penanda: hanya tx sejak posisi live dibuka (blockTime ≥ opened_at − 2 mnt).
 */
const REKON_SOL_MAKS_SIG = 25;
async function pindaiJualLuarSolana(lp: LivePositionRow, wallet: string): Promise<HasilPindaiJualLuar> {
  const kunci = `gmgn_rekon_sol_${lp.id}`;
  const penanda = kvGetJson<{ sig?: string; slot?: number } | null>(kunci, null);
  const daftar = await signaturWallet(wallet, REKON_SOL_MAKS_SIG, penanda?.sig ?? null);
  let nativeOut = 0;
  let tokenKeluar = 0n;
  let hashPertama: string | null = null;
  const batasDetik = Math.floor((lp.opened_at - 120_000) / 1000);
  // terbaru dulu → proses dari yang terlama agar hashPertama = penjualan pertama
  for (const s of [...daftar].reverse()) {
    if (s.err) continue;
    if (!penanda && s.blockTime !== null && s.blockTime < batasDetik) continue;
    if (getDb().prepare("SELECT 1 FROM live_trades WHERE tx_hash = ? LIMIT 1").get(s.signature)) continue; // tx bot sendiri
    const r = await ringkasTxSolana(s.signature, wallet, lp.token_address);
    await tidur(150);
    if (!r || r.gagal || r.tokenKeluar <= 0n) continue;
    tokenKeluar += r.tokenKeluar;
    if (r.deltaLamport > 0n) nativeOut += lamportKeSol(r.deltaLamport);
    hashPertama = hashPertama ?? s.signature;
  }
  const terbaru = daftar[0];
  if (terbaru) kvSetJson(kunci, { sig: terbaru.signature, slot: terbaru.slot, pada: Date.now() });
  return { nativeOut, tokenKeluar, hashPertama };
}

/** liveTick: periksa semua posisi live terbuka terhadap saldo on-chain (penjualan oleh order GMGN). */
async function cekPengamanServer(): Promise<void> {
  for (const lp of listOpenLivePositions()) {
    await rekonsiliasiPosisiLive(lp);
    await tidur(300);
  }
}

/**
 * GERBANG LIVE v2 (Profit v1 A3). Urutan murah → mahal: alert pemicu (DB), daftar hijau, ukuran beli trader, MC alert, beli lanjutan
 * yang sudah naik, likuiditas, lalu skor rug dengan data GMGN segar (cache 1–5 mnt dari pemeriksaan sebelumnya). null = lolos.
 */
async function alasanGerbangV2(p: PermintaanBeli): Promise<{ alasan: string; trader: string | null; skor: number | null } | null> {
  const gv = getConfig().gmgnTrade.gerbangV2;
  // Varian PT: edge diukur pada aliran alert mentah dengan fee & pecah-waktu → saringan gerbang v2 tidak diterapkan
  // (keamanan token tetap lewat alasanTolakCermin: honeypot/pajak/likuiditas/turnover)
  if (p.varian && gv.varianBebas.includes(p.varian)) return null;
  const pos = p.posId ? getPosition(p.posId) : undefined;
  const token = pos ? getTokenById(pos.token_id) : undefined;
  if (!pos || !token) return { alasan: "posisi paper pemicu tidak ditemukan", trader: null, skor: null };
  const db = getDb();
  const alert = db.prepare("SELECT handle, size_usd, mcap_usd, harga, pada FROM kol_alert WHERE chain = ? AND lower(ca) = lower(?) AND arah = 'beli' AND pada BETWEEN ? AND ? ORDER BY pada DESC LIMIT 1")
    .get(p.chain, p.address, pos.opened_at - 15 * 60e3, pos.opened_at + 10_000) as { handle: string; size_usd: number | null; mcap_usd: number | null; harga: number | null; pada: number } | undefined;
  if (!alert) return { alasan: "tidak ada alert beli trader pemicu dalam 15 mnt", trader: null, skor: null };
  const handle = alert.handle.toLowerCase();
  const daftar = daftarHijauEfektif(p.chain);
  const mode = gv.modeDaftarChain[p.chain] ?? "hijau";
  if (daftar.merah.has(handle)) return { alasan: `${alert.handle} di daftar merah ${p.chain} (terbukti rugi dengan exit kita / diblokir)`, trader: handle, skor: null };
  if (mode === "hijau" && !daftar.handles.has(handle)) return { alasan: `${alert.handle} tidak di daftar hijau ${p.chain} (${daftar.sumber})`, trader: handle, skor: null };
  const ukuran = alert.size_usd ?? 0;
  const ukuranMaks = gv.ukuranTraderMaksChainUsd[p.chain];
  if (ukuran < gv.ukuranTraderMinUsd || (ukuranMaks !== undefined && ukuran > ukuranMaks)) {
    return { alasan: `ukuran beli ${alert.handle} $${Math.round(ukuran)} di luar batas $${gv.ukuranTraderMinUsd}–${ukuranMaks !== undefined ? "$" + ukuranMaks : "∞"}`, trader: handle, skor: null };
  }
  const mcapMaks = gv.mcapMaksChainUsd[p.chain];
  if (mcapMaks !== undefined && (alert.mcap_usd ?? 0) > mcapMaks) return { alasan: `MC saat alert $${Math.round((alert.mcap_usd ?? 0) / 1000)}k > $${Math.round(mcapMaks / 1000)}k`, trader: handle, skor: null };
  // UMUR TOKEN (Tahap B0, 16 Sep 2026): masuk saat token > 24 jam rugi di kedua chain (RH 3 posisi −$18,8, Solana 4 posisi −$31,9;
  // Dune user: 87,8 % profit RH terjadi ≤ 2 jam umur token). Tanpa umur minimum: <10 mnt untung untuk trader inti (+$161/7 hari),
  // yang rugi di jendela itu adalah trader baru (F4b/F4Sb) yang memang tidak diikuti live.
  const umurMaksJam = gv.umurMaksJamChain[p.chain];
  const lahir = token.pair_created_at ?? token.first_seen_at ?? null;
  if (umurMaksJam !== undefined && lahir) {
    const jam = (pos.opened_at - lahir) / 3600e3;
    if (jam > umurMaksJam) return { alasan: `umur token ${jam < 48 ? jam.toFixed(1) + " jam" : Math.round(jam / 24) + " hari"} > ${umurMaksJam} jam saat masuk`, trader: handle, skor: null };
  }
  if (alert.harga && alert.harga > 0) {
    const pertama = db.prepare("SELECT harga FROM kol_alert WHERE chain = ? AND lower(ca) = lower(?) AND lower(handle) = ? AND arah = 'beli' AND harga > 0 ORDER BY pada ASC LIMIT 1")
      .get(p.chain, p.address, handle) as { harga: number } | undefined;
    if (pertama && alert.harga >= pertama.harga * gv.kelipatanBeliLanjutanMaks) {
      return { alasan: `beli lanjutan ${alert.handle} di ${(alert.harga / pertama.harga).toFixed(2)}× harga beli pertamanya (batas ${gv.kelipatanBeliLanjutanMaks}×)`, trader: handle, skor: null };
    }
  }
  let info: Awaited<ReturnType<typeof fetchTokenInfo>> = null;
  try { info = await fetchTokenInfo(p.chain, p.address, 60_000); } catch { info = null; }
  const liq = Math.max(info?.liquidity ?? 0, token.liquidity_usd ?? 0);
  const liqMin = gv.liqMinChainUsd[p.chain] ?? 0;
  // Arc: pool bonding curve launchpad tidak melaporkan likuiditas (Gecko reserve 0, GMGN kosong) → volume 24 jam sebagai ganti
  if (p.chain === "arc" && liq <= 0) {
    const volMin = getConfig().uji.arcF4a.volMinTanpaLiqUsd;
    if ((token.vol24h_usd ?? 0) < volMin) return { alasan: `likuiditas tak diketahui (bonding curve) & volume 24 jam $${Math.round(token.vol24h_usd ?? 0)} < $${Math.round(volMin)}`, trader: handle, skor: null };
  } else if (liq < liqMin) return { alasan: `likuiditas $${Math.round(liq)} < $${Math.round(liqMin)}`, trader: handle, skor: null };
  let sec: Awaited<ReturnType<typeof fetchSecurityOpen>> = null;
  try { sec = await fetchSecurityOpen(p.chain, p.address); } catch { sec = null; }
  const skor = nilaiSkorRugToken(token, { security: sec, info: info ? { top10Pct: info.top10Pct, bundleRatio: info.bundleRatio, devHoldRatio: info.devHoldRatio, liquidity: info.liquidity, mcap: info.mcap } : null }, "live");
  if (skor.skor > gv.skorRugMaks) return { alasan: `skor rug ${skor.skor} > ${gv.skorRugMaks} (${skor.ringkas.slice(0, 160)})`, trader: handle, skor: skor.skor };
  logger.info(`gerbang v2 LOLOS $${p.symbol ?? "?"} ${p.chain}: ${alert.handle} $${Math.round(ukuran)} MC $${Math.round((alert.mcap_usd ?? 0) / 1000)}k, liq $${Math.round(liq)}, skor rug ${skor.skor}`);
  return null;
}

export async function beliLive(p: PermintaanBeli): Promise<LivePositionRow | null> {
  mulaiOrderLive();
  try {
    return await beliLiveInti(p);
  } finally {
    selesaiOrderLive();
  }
}

/**
 * PINTU PUSAT MODE HANYA DATA (pemilik 23 Sep 2026): beli live DITOLAK untuk varian apa pun kecuali yang tercantum di
 * hanyaData.varianIzin. Satu fungsi untuk SEMUA jalur eksekusi (GMGN di beliLiveInti, Jupiter di eksekutorJupiter.ts) —
 * menyalakan satu varian (mis. "CV") tidak mungkin ikut menghidupkan varian lain, apa pun eksekutornya. null = boleh.
 */
export function gerbangHanyaData(varian: string | null, symbol: string | null = null): string | null {
  const hd = getConfig().hanyaData;
  if (hd.aktif && !(varian && hd.varianIzin.includes(varian))) {
    logger.warn(`MODE HANYA DATA: beli live ${varian ?? "?"} ${symbol ?? "?"} ditolak (varian tidak di hanyaData.varianIzin)`);
    return "MODE HANYA DATA aktif (varian tidak di hanyaData.varianIzin)";
  }
  return null;
}

/**
 * UKURAN BELI dari saldo native wallet (jalur GMGN & Jupiter): % saldo per varian (modalPctSaldo), sisakan cadangan gas,
 * kecilkan bila saldo kurang, lewati (null + notify) bila di bawah $8 sesudah cadangan. saldoUsd null = saldo tak terbaca → ukuran awal.
 */
export function ukurBeliDariSaldo(p: PermintaanBeli, usdAwal: number, saldoUsd: number | null, cadanganGas: number): number | null {
  let usdBeli = usdAwal;
  if (saldoUsd === null) return usdBeli;
  const maksUsd = saldoUsd - cadanganGas;
  // UKURAN = % SALDO (17 Sep 2026, user: modal $40 — "sekali entry gagal mati kau"): varian di gmgnTrade.modalPctSaldo
  // memakai pct × saldo wallet saat ini (ikut tumbuh bila untung, mengecil bila rugi), dibatasi p.usd di atas dan
  // modalMinUsd di bawah. Simulasi rugdalio 14 hari dari $40: 25 % → $167 dengan titik terendah $35,7.
  const pctSaldo = p.varian ? getConfig().gmgnTrade.modalPctSaldo[p.varian] : undefined;
  if (pctSaldo !== undefined) {
    const ukuran = Math.max(getConfig().gmgnTrade.modalMinUsd, Math.min(usdBeli, Math.floor(maksUsd * pctSaldo / 100)));
    if (ukuran !== usdBeli) {
      logger.info(`LIVE $${p.symbol ?? "?"}: ukuran ${p.varian} = ${pctSaldo}% saldo $${saldoUsd.toFixed(2)} → $${ukuran} (dari $${usdBeli})`);
      usdBeli = ukuran;
    }
  }
  if (maksUsd < 8) {
    notify(`⚪ LIVE lewat $${p.symbol ?? "?"}: saldo wallet $${saldoUsd.toFixed(2)} tidak cukup untuk posisi + gas (minimal $${(8 + cadanganGas).toFixed(0)}) — isi ${SIMBOL_NATIVE[p.chain]} dulu.`);
    logger.warn(`LIVE lewat $${p.symbol ?? "?"}: saldo $${saldoUsd.toFixed(2)} tidak cukup`);
    return null;
  }
  if (maksUsd < usdBeli) {
    usdBeli = Math.floor(maksUsd);
    notify(`ℹ️ LIVE $${p.symbol ?? "?"}: ukuran diturunkan ke $${usdBeli} mengikuti saldo $${saldoUsd.toFixed(2)} (cadangan gas $${cadanganGas}).`);
  }
  return usdBeli;
}

/**
 * GERBANG TOKEN sebelum quote (jalur GMGN & Jupiter; urutan & isi = beliLiveInti sebelum dipisah 24 Sep 2026):
 * honeypot/pajak segar GMGN, batas mcap, harga pool vs harga trader saat sinyal, likuiditas lantai, BSC non-launchpad,
 * top-10 holder, volume DEX 5 mnt vs alert. Penolakan sudah di-notify; mengembalikan alasan atau null (lolos).
 */
export async function gerbangTokenLive(p: PermintaanBeli, mcapMaks: number): Promise<string | null> {
  const t = getConfig().gmgnTrade;
  const lewat = (teks: string, alasan: string): string => { notify(teks); logger.info(teks); return alasan; };
  // PAJAK/HONEYPOT segar dari GMGN sebelum beli live (user 7 Sep 2026, $HEYI 92%): data di DB bisa kosong/basi
  try {
    const secSegar = await fetchSecurityOpen(p.chain, p.address);
    const pajak = Math.max(secSegar?.buyTaxPct ?? 0, secSegar?.sellTaxPct ?? 0);
    if (secSegar && (secSegar.isHoneypot === true || pajak > getConfig().uji.pajakMaksPct)) {
      return lewat(`⚪ LIVE lewat ${p.symbol ?? "?"}: ${secSegar.isHoneypot === true ? "honeypot" : `pajak beli ${secSegar.buyTaxPct ?? "?"}% / jual ${secSegar.sellTaxPct ?? "?"}%`} — tidak dibeli live.`, "honeypot/pajak");
    }
  } catch { /* GMGN tidak menjawab → lanjut ke cek lain */ }
  // BATAS MCAP (user 11 Sep 2026): token dengan mcap > gmgnTrade.mcapMaksMasukUsd tidak dibeli live (paper F4 tetap jalan).
  if (mcapMaks > 0) {
    let mcap: number | null = null;
    try { mcap = (await fetchTokenInfo(p.chain, p.address, 60_000))?.mcap ?? null; } catch { mcap = null; }
    if (!mcap) mcap = (getDb().prepare("SELECT mcap_usd FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(p.chain, p.address) as { mcap_usd: number | null } | undefined)?.mcap_usd ?? null;
    if (mcap && mcap > mcapMaks) {
      return lewat(`⚪ LIVE lewat ${p.symbol ?? "?"}: mcap $${Math.round(mcap / 1000)}k > batas $${Math.round(mcapMaks / 1000)}k — tidak dibeli live.`, "mcap");
    }
  }
  // SARINGAN TAMBAHAN (7 Sep 2026): $1000000 & $豹拉 masuk saat harga pool sudah 3× harga beli trader (dorongan beli
  // trader sendiri / umpan); $豹拉 bukan token launchpad, LP ditarik 1 jam kemudian, top-10 19% → 43%.
  const sinyal0 = p.posId ? kvGetJson<{ dex?: number; trader?: number | null } | null>(`harga_sinyal_${p.posId}`, null) : null;
  if (sinyal0?.trader && sinyal0.dex && sinyal0.dex >= sinyal0.trader * t.maksKelipatanDariTrader) {
    return lewat(`⚪ LIVE lewat ${p.symbol ?? "?"}: harga pool saat sinyal sudah ${(sinyal0.dex / sinyal0.trader).toFixed(1)}× harga beli trader (batas ${t.maksKelipatanDariTrader}×) — terlambat, tidak dibeli live.`, "kelipatan harga trader");
  }
  // Cek struktur holder & likuiditas (BSC sejak 7 Sep; Solana sejak 11 Sep — token pump.fun berpool tipis & ber-bundler).
  if (t.top10CekChains.includes(p.chain)) {
    let info: Awaited<ReturnType<typeof fetchTokenInfo>> = null;
    try { info = await fetchTokenInfo(p.chain, p.address, 0); } catch { info = null; }
    if (info) {
      const liqInfo = Math.max(info.liquidity ?? 0, (getDb().prepare("SELECT liquidity_usd FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(p.chain, p.address) as { liquidity_usd: number | null } | undefined)?.liquidity_usd ?? 0);
      const liqMin = t.liqMinMasukChainUsd[p.chain] ?? 0;
      if (liqMin > 0 && liqInfo < liqMin) return lewat(`⚪ LIVE lewat $${p.symbol ?? "?"}: likuiditas $${Math.round(liqInfo)} < lantai $${Math.round(liqMin)} untuk ${p.chain} — tidak dibeli live.`, "likuiditas");
      if (p.chain === "bsc" && t.bscHanyaLaunchpad && !info.launchpad && liqInfo < t.bscLiqMinNonLaunchpadUsd) return lewat(`⚪ LIVE lewat $${p.symbol ?? "?"}: bukan token launchpad (four.meme/flap) dan likuiditas $${Math.round(liqInfo)} < $${t.bscLiqMinNonLaunchpadUsd} — risiko LP ditarik, tidak dibeli live.`, "bsc non-launchpad");
      const top10 = (info.top10Pct ?? 0) * 100;
      if (top10 > t.top10MaksPct) return lewat(`⚪ LIVE lewat ${p.symbol ?? "?"}: top-10 holder ${top10.toFixed(0)}% > ${t.top10MaksPct}% — tidak dibeli live.`, "top-10");
      if (p.posId) kvSet(`live_top10_sinyal_${p.posId}`, String(top10));
    }
    const alertBesar = getDb().prepare("SELECT MAX(size_usd) AS usd FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ?").get(p.address, Date.now() - 180_000) as { usd: number | null } | undefined;
    if (alertBesar?.usd) {
      try {
        const r = await fetch(`https://api.dexscreener.com/tokens/v1/bsc/${p.address}`, { signal: AbortSignal.timeout(4000) });
        const arr = (await r.json()) as Array<{ volume?: { m5?: number } }>;
        const v5 = arr[0]?.volume?.m5;
        if (typeof v5 === "number" && v5 < alertBesar.usd * (t.minVolumeBeli5mVsAlertPct / 100)) {
          return lewat(`⚪ LIVE lewat ${p.symbol ?? "?"}: volume DEX 5 mnt ${Math.round(v5)} < ${t.minVolumeBeli5mVsAlertPct}% dari alert ${Math.round(alertBesar.usd)} — pembelian trader tidak terlihat di DEX (kiriman token?), tidak dibeli live.`, "volume DEX");
        }
      } catch { /* DexScreener tidak menjawab → lanjut */ }
    }
  }
  return null;
}

/**
 * MCAP SAAT QUOTE (12 Sep 2026, $UP): cek mcap awal memakai angka alert/GMGN yang tertinggal — alert bilang $465k, tapi harga pool
 * sudah 69 % di atas DexScreener dan isi live jadi $567k (> batas $500k). mcap dihitung ulang dari harga quote × pasokan
 * (mcap_usd/price_usd dari snapshot yang sama di tabel tokens). Jalur GMGN & Jupiter. Ditolak → notify + alasan; null = lolos.
 */
export function alasanMcapQuote(p: PermintaanBeli, hargaQuote: number, mcapMaks: number): string | null {
  if (!(mcapMaks > 0) || !Number.isFinite(hargaQuote) || !(hargaQuote > 0)) return null;
  const tk = getDb().prepare("SELECT mcap_usd, price_usd FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(p.chain, p.address) as { mcap_usd: number | null; price_usd: number | null } | undefined;
  if (!tk?.mcap_usd || !tk.price_usd || !(tk.price_usd > 0)) return null;
  const mcapQuote = hargaQuote * (tk.mcap_usd / tk.price_usd);
  if (mcapQuote <= mcapMaks) return null;
  const _p = `⚪ LIVE lewat ${p.symbol ?? "?"}: mcap pada harga quote ≈ $${Math.round(mcapQuote / 1000)}k > batas $${Math.round(mcapMaks / 1000)}k (DB $${Math.round(tk.mcap_usd / 1000)}k tertinggal) — tidak dibeli live.`;
  notify(_p); logger.info(_p);
  return "mcap pada harga quote";
}

/**
 * GERBANG LIVE v2 (Profit v1 A3) untuk permintaan dengan posisi paper pemicu (posId): daftar merah/hijau, ukuran beli trader, MC,
 * beli lanjutan, likuiditas, skor rug. Ditolak → gerbang_bayangan + notify; posisi paper tetap berjalan sebagai "bayangan".
 * Jalur GMGN & Jupiter. null = lolos (atau tidak berlaku: gerbang mati / chain lain / tanpa posId).
 */
export async function gerbangV2Live(p: PermintaanBeli): Promise<string | null> {
  const t = getConfig().gmgnTrade;
  if (!(t.gerbangV2.aktif && t.gerbangV2.chains.includes(p.chain) && p.posId)) return null;
  const tolakGv = await alasanGerbangV2(p);
  if (!tolakGv) return null;
  try {
    const posG = getPosition(p.posId);
    getDb().prepare("INSERT INTO gerbang_bayangan (pada, position_id, chain, token_id, symbol, varian, trader, alasan, skor_rug) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(Date.now(), p.posId, p.chain, posG?.token_id ?? null, p.symbol, p.varian ?? null, tolakGv.trader, tolakGv.alasan, tolakGv.skor);
  } catch (err) { logger.warn({ err: String(err) }, "catat gerbang bayangan gagal"); }
  const _p = `⚪ LIVE lewat ${p.symbol ?? "?"} (${p.chain}, gerbang v2): ${tolakGv.alasan}`; notify(_p); logger.info(_p);
  return tolakGv.alasan;
}

async function beliLiveInti(p: PermintaanBeli): Promise<LivePositionRow | null> {
  const t = getConfig().gmgnTrade;
  if (gerbangHanyaData(p.varian, p.symbol)) return null;
  const tolakTambah = alasanTolakTambah(p);
  if (tolakTambah) { notify(`⚪ LIVE lewat $${p.symbol ?? "?"}: beli tambahan dibatalkan — ${tolakTambah}.`); return null; }
  const from = walletUntuk(p.chain);
  if (!from) {
    notify(`❌ LIVE $${p.symbol ?? "?"}: alamat wallet ${p.chain} belum diisi.`);
    return null;
  }
  // GERBANG LIVE v2 (Profit v1 A3, PM 15 Sep 2026) — dijalankan PALING AWAL (sebelum gas/saldo/quote): penolakan tercatat walau
  // wallet kosong, dan tidak memakai jatah GMGN dagang.
  if (await gerbangV2Live(p)) return null;
  // BOBOT GMGN per detik (tabel paket, 4 Sep 2026): gas-price 1, quote 2, swap 5; paket gratis
  // maksimal 5/detik → gas+quote+swap (8) dalam 1–2 detik = "rate limit exceeded". Beri jeda ≥1 dtk
  // antar langkah agar tiap detik ≤ 5 (Plus: 20/detik, jeda ini tetap aman).
  const gas = await gasUntuk(p.chain);
  await tidur(1_100);
  const harga = await hargaNativeAtauCadangan(p.chain);
  if (!harga) {
    notify(`❌ LIVE $${p.symbol ?? "?"}: harga ${SIMBOL_NATIVE[p.chain]} tidak tersedia — beli dibatalkan.`);
    return null;
  }
  // SALDO (4 Sep 2026 22:18 & 22:30: RETIRE & CHROME gagal "GEvmInsufficientFunds" — saldo tinggal
  // $18 setelah rugi Magatard, order tetap $20). Cek saldo native lewat RPC (tanpa jatah GMGN);
  // sisakan cadangan gas, kecilkan ukuran bila perlu, lewati bila di bawah $8.
  // 10 Sep 2026: Solana ikut dicek (getBalance Helius); cadangan lebih kecil — biaya jaringan ≈ $0,01, sewa akun token
  // ≈ 0,002 SOL, tip anti-MEV & biaya GMGN ~1% → $1 cukup.
  const saldoWei = p.chain === "solana" ? await saldoNativeSolana(from) : await saldoNativeEvm(p.chain, from);
  const saldoUsd = saldoWei !== null ? (Number(saldoWei) / 10 ** DESIMAL_NATIVE[p.chain]) * harga : null;
  const usdBeliUkur = ukurBeliDariSaldo(p, p.usd, saldoUsd, p.chain === "solana" ? 1 : 2.5);
  if (usdBeliUkur === null) return null;
  const usdBeli = usdBeliUkur;
  const native = usdBeli / harga;
  const amount = keUnit(native, DESIMAL_NATIVE[p.chain]);
  // PRA-CEK lewat quote (1 permintaan): rute berbelit (≥3 hop lewat token perantara) memakan gas
  // besar (F4 $CRCL: gas $1,75 beli + $1,19 jual = 23% dari $13; POOLS 1 hop $0,18) dan nilai keluar
  // quote yang jauh di bawah nilai masuk = pool tipis/harga berayun (GEvmValueLossTooHigh).
  // Bentuk quote GMGN (diverifikasi 4 Sep 15:50): data.tx.{path[], steps[{tool,type}], gas_limit,
  // amount_in_usd, amount_out_usd, token_out_usd_price, amount_out_decimals, ...}
  const mcapMaks = p.mcapMaksUsd ?? t.mcapMaksMasukUsd; // CV boleh punya batas sendiri (gmgnTrade.cv.mcapMaksMasukUsd); varian lain = global
  if (await gerbangTokenLive(p, mcapMaks)) return null;
  const q = await quoteTrade(p.chain, from, nativeAddr(p.chain), alamatToken(p.chain, p.address), amount, t.slippageBeliPct);
  if (q.ok && q.data) {
    const tx = (q.data as { tx?: Record<string, unknown> }).tx ?? {};
    const path = tx.path;
    const steps = tx.steps;
    const hop = Array.isArray(path) ? path.length - 1 : Array.isArray(steps) ? steps.length : 0;
    const masukUsd = Number(tx.amount_in_usd);
    const keluarUsdGmgn = Number(tx.amount_out_usd);
    let keluarUsd: number | null = Number.isFinite(keluarUsdGmgn) && keluarUsdGmgn > 0 ? keluarUsdGmgn : null;
    if (keluarUsd === null) {
      const outUnit = ambil(q.data, ["output_amount"]);
      const desimalToken = Number(tx.amount_out_decimals ?? ambil(q.data, ["output_token_decimals"]) ?? (p.chain === "solana" ? NaN : 18));
      const tokenRow = getDb().prepare("SELECT price_usd FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(p.chain, p.address) as { price_usd: number | null } | undefined;
      const keluarToken = Number.isFinite(desimalToken) ? dariUnit(String(outUnit ?? ""), desimalToken) : null;
      keluarUsd = keluarToken !== null && tokenRow?.price_usd ? keluarToken * tokenRow.price_usd : null;
    }
    const dasarUsd = Number.isFinite(masukUsd) && masukUsd > 0 ? masukUsd : usdBeli;
    // Taksiran gas: gas_limit × harga gas × 0,6 (pemakaian nyata ±50–60% dari limit; CRCL limit ~1 jt →
    // terpakai 478k = $1,75). TAMC limit 2,3 jt ≈ $5 pada $13 → tidak layak.
    const gasLimit = Number(tx.gas_limit ?? tx.gasLimit);
    const gasWei = Number(gas ?? 0);
    const gasEstUsd = Number.isFinite(gasLimit) && gasLimit > 0 && gasWei > 0 ? ((gasLimit * gasWei * 0.6) / 1e18) * harga : null;
    const alur = Array.isArray(steps) ? (steps as Array<{ tool?: string }>).map((s) => s.tool ?? "?").join(">") : "";
    if (gasEstUsd !== null && gasEstUsd > usdBeli * (t.maksGasPct / 100)) {
      notify(`⚪ LIVE lewat $${p.symbol ?? "?"}: taksiran gas ≈$${gasEstUsd.toFixed(2)} (${((gasEstUsd / usdBeli) * 100).toFixed(0)}% dari $${usdBeli}; rute ${hop} hop ${alur}) — tidak dibeli live.`);
      return null;
    }
    if (hop >= t.maksHopRute) {
      { const _p = `⚪ LIVE lewat $${p.symbol ?? "?"}: rute swap ${hop} hop (${alur}) — tidak dibeli live.`; notify(_p); logger.info(_p); }
      return null;
    }
    // ANTI-KEJAR (6 Sep 2026, $Ponsan): harga token menurut quote vs harga DexScreener saat sinyal paper.
    // Sudah terbang > antiKejarPct → jangan beli di puncak; lebih rendah dari sinyal justru bagus.
    const hargaQuote = Number(tx.token_out_usd_price);
    // MCAP SAAT QUOTE (12 Sep 2026, $UP): cek mcap di atas memakai angka alert/GMGN yang tertinggal — alert bilang $465k, tapi
    // harga pool sudah 69 % di atas DexScreener dan isi live jadi $567k (> batas $500k). Di sini mcap dihitung ulang dari harga
    // quote × pasokan (mcap_usd/price_usd dari snapshot yang sama di tabel tokens), jadi batasnya berlaku pada harga yang benar-benar dibayar.
    if (alasanMcapQuote(p, hargaQuote, mcapMaks)) return null;
    const sinyal = p.posId ? kvGetJson<{ sinyal?: number; dex?: number; trader?: number | null } | null>(`harga_sinyal_${p.posId}`, null) : null;
    if (sinyal?.sinyal && Number.isFinite(hargaQuote) && hargaQuote > 0 && hargaQuote > sinyal.sinyal * (1 + t.antiKejarPct / 100)) {
      const acuan = sinyal.trader && sinyal.trader >= (sinyal.dex ?? 0) ? "harga beli trader" : "DexScreener saat sinyal";
      { const _p = `⚪ LIVE lewat ${p.symbol ?? "?"}: harga sudah terbang +${((hargaQuote / sinyal.sinyal - 1) * 100).toFixed(0)}% dari ${acuan} (${sinyal.sinyal.toPrecision(3)} → ${hargaQuote.toPrecision(3)}, batas +${t.antiKejarPct}%) — tidak dikejar.`; notify(_p); logger.info(_p); }
      return null;
    }
    // ANTI-KEJAR DARI HARGA TRADER (user 14 Sep 2026, $TWIN: quote 1,55× harga beli picadura lolos karena acuan di atas = harga
    // pool saat sinyal yang sudah ikut terbang). Posisi kembar F4R lama tanpa harga trader → diambil dari posisi F4 induknya.
    if (t.antiKejarTraderKali && p.posId && Number.isFinite(hargaQuote) && hargaQuote > 0) {
      let hTrader = sinyal?.trader ?? null;
      if (!hTrader) {
        const induk = kvGetJson<{ kembarF4?: number } | null>(`uji_posisi_${p.posId}`, null)?.kembarF4;
        if (induk) hTrader = kvGetJson<{ trader?: number | null } | null>(`harga_sinyal_${induk}`, null)?.trader ?? null;
      }
      if (hTrader && hTrader > 0 && hargaQuote > hTrader * t.antiKejarTraderKali) {
        const _p = `⚪ LIVE lewat ${p.symbol ?? "?"}: harga quote ${(hargaQuote / hTrader).toFixed(2)}× harga beli trader (${hTrader.toPrecision(3)} → ${hargaQuote.toPrecision(3)}, batas ${t.antiKejarTraderKali}×) — sudah terlambat, tidak dikejar.`;
        notify(_p); logger.info(_p); return null;
      }
    }
    if (keluarUsd !== null && keluarUsd < dasarUsd * (1 - t.maksRugiQuotePct / 100)) {
      { const _p = `⚪ LIVE lewat $${p.symbol ?? "?"}: quote hanya memberi ≈$${keluarUsd.toFixed(2)} untuk $${dasarUsd.toFixed(2)} (rugi ${((1 - keluarUsd / dasarUsd) * 100).toFixed(0)}% > ${t.maksRugiQuotePct}%) — tidak dibeli live.`; notify(_p); logger.info(_p); }
      return null;
    }
    logger.info(`LIVE pra-cek $${p.symbol ?? "?"}: ${hop} hop ${alur}, keluar ≈$${keluarUsd?.toFixed(2) ?? "?"}, gas ≈$${gasEstUsd?.toFixed(2) ?? "?"}`);
  } else if (!q.ok && /ValueLoss/i.test(q.msg + q.raw)) {
    { const _p = `⚪ LIVE lewat $${p.symbol ?? "?"}: GMGN menolak quote (nilai keluar terlalu rendah) — tidak dibeli live.`; notify(_p); logger.info(_p); }
    return null;
  }
  const body: ParamSwap = {
    chain: CHAIN_GMGN[p.chain],
    from_address: from,
    input_token: nativeAddr(p.chain),
    output_token: alamatToken(p.chain, p.address),
    input_amount: amount,
    slippage: t.slippageBeliPct,
  };
  if (t.antiMev && (p.chain === "bsc" || p.chain === "solana")) body.is_anti_mev = true;
  if (gas) body.gas_price = gas;
  if (p.chain === "solana") { body.priority_fee = String(t.priorityFeeSol); body.tip_fee = String(t.tipFeeSol); } // wajib bila condition_orders (GMGN 400)
  const kondisi = kondisiPengaman(p);
  if (kondisi) {
    body.condition_orders = kondisi;
    body.sell_ratio_type = "hold_amount";
  }

  const tradeId = insertLiveTrade({
    livePositionId: null,
    positionId: p.posId,
    chain: p.chain,
    tokenAddress: p.address,
    symbol: p.symbol,
    side: "BUY",
    bps: null,
    usd: usdBeli,
    nativeAmount: native,
    reason: `${p.varian ?? "-"}: ${p.alasan}`,
  });
  logger.info({ body: { ...body, from_address: ringkasAlamat(from) } }, `LIVE BELI $${p.symbol ?? "?"} $${usdBeli}`);
  await tidur(1_100); // quote (2) dan swap (5) jangan di detik yang sama
  let res = await kirimSwap(body);
  // Alamat native EVM belum pasti di GMGN (0x000… vs 0xeee…): coba alternatif sekali, ingat yang diterima
  if (!res.ok && p.chain !== "solana" && /token|address|invalid|not support/i.test(res.msg)) {
    const alt = NATIVE_ALT.evm!.find((a) => a !== body.input_token);
    if (alt) {
      const res2 = await kirimSwap({ ...body, input_token: alt });
      if (res2.ok) {
        kvSet(`live_native_${p.chain}`, alt);
        res = res2;
      }
    }
  }
  if (!res.ok) {
    updateLiveTrade(tradeId, { status: "GAGAL", rawJson: res.raw });
    tanganiPenolakan(res.msg, res.http);
    notify(`❌ LIVE BELI $${p.symbol ?? "?"} GAGAL: ${res.msg.slice(0, 200) || `HTTP ${res.http}`}`);
    return null;
  }
  const orderId = ambil(res.data, ["order_id", "orderId", "id"]);
  const b0 = bacaStatus(res.data);
  updateLiveTrade(tradeId, { status: "MENUNGGU", orderId: orderId !== undefined ? String(orderId) : null, txHash: b0.txHash, rawJson: res.raw });

  let hasil: HasilOrder = { status: "TIDAK_PASTI", txHash: b0.txHash, inAmount: b0.inAmount, outAmount: b0.outAmount, gasUsd: b0.gasUsd, priceUsd: b0.priceUsd, pesan: b0.st, raw: res.raw };
  if (orderId !== undefined) hasil = await tungguOrder(String(orderId), p.chain);
  else if (/^(success|succeeded|completed?|confirmed|done)$/.test(b0.st)) hasil.status = "SUKSES";

  if (hasil.status === "GAGAL") {
    updateLiveTrade(tradeId, { status: "GAGAL", txHash: hasil.txHash, rawJson: hasil.raw, gasUsd: hasil.gasUsd });
    notify(`❌ LIVE BELI $${p.symbol ?? "?"} gagal di jaringan: ${hasil.pesan.slice(0, 200)}`);
    return null;
  }
  const nativeIn = dariUnit(hasil.inAmount, DESIMAL_NATIVE[p.chain]) ?? native;
  const usdIn = nativeIn * harga;
  // TJ: level berikutnya menambah ke posisi yang sama (dibaca ULANG — posisi bisa tertutup selama swap; bila begitu, posisi baru)
  const tambahKe = p.tambahKeLpId !== undefined && !alasanTolakTambah(p) ? p.tambahKeLpId : null;
  const lp = tambahKe !== null
    ? tambahModalLivePosition(tambahKe, usdIn, nativeIn)
    : insertLivePosition({
      positionId: p.posId,
      chain: p.chain,
      tokenAddress: p.address,
      symbol: p.symbol,
      varian: p.varian,
      usdIn,
      nativeIn,
      catatan: hasil.status === "TIDAK_PASTI" ? `status order tidak pasti (${hasil.pesan})` : p.tambahKeLpId !== undefined ? `beli tambahan: posisi #${p.tambahKeLpId} sudah tutup saat swap selesai` : null,
    });
  if (tambahKe === null) {
    // Likuiditas saat masuk live — dipakai penjaga rug bila paper sudah tutup karena SL (uji tanpa SL)
    const row = getDb().prepare("SELECT liquidity_usd FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(p.chain, p.address) as { liquidity_usd: number | null } | undefined;
    if (row?.liquidity_usd) kvSet(`live_liq_masuk_${lp.id}`, String(row.liquidity_usd));
    const top10Sinyal = p.posId ? kvGet(`live_top10_sinyal_${p.posId}`) : null;
    if (top10Sinyal !== null && top10Sinyal !== undefined) kvSet(`live_top10_masuk_${lp.id}`, top10Sinyal);
  }
  updateLiveTrade(tradeId, {
    status: hasil.status,
    txHash: hasil.txHash,
    tokenAmount: hasil.outAmount,
    nativeAmount: nativeIn,
    usd: usdIn,
    rawJson: hasil.raw,
    livePositionId: lp.id,
    gasUsd: hasil.gasUsd,
    priceUsd: hasil.priceUsd,
  });
  notify(
    `🟢 LIVE BELI $${p.symbol ?? "?"} (${p.chain}) $${usdIn.toFixed(2)} = ${nativeIn.toFixed(5)} ${SIMBOL_NATIVE[p.chain]}` +
      (hasil.priceUsd ? ` @ ${hasil.priceUsd.toPrecision(4)}` : "") +
      (hasil.gasUsd ? `, gas $${hasil.gasUsd.toFixed(2)}` : "") +
      ` — ${p.varian ?? "manual"} (${p.alasan})` +
      (tambahKe !== null ? `\n➕ ditambahkan ke posisi live #${lp.id} (total masuk $${lp.usd_in.toFixed(2)})` : "") +
      (hasil.status === "TIDAK_PASTI" ? `\n⚠️ Status order belum pasti (${hasil.pesan}); dicek ulang otomatis.` : "") +
      (kondisi ? `\n🛡 Pengaman server GMGN diminta: ${teksPengaman(kondisi)} (sisa yang dipegang).` : "") +
      (hasil.txHash ? `\ntx ${hasil.txHash.slice(0, 18)}…` : ""),
  );
  if (kondisi) void catatPengamanServer(lp);
  return lp;
}

// ---------- JUAL ----------
export async function jualLive(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  // Posisi yang DIBELI lewat Jupiter dijual lewat Jupiter dari wallet yang sama (GMGN tidak memegang tokennya). Berlaku untuk
  // semua pemanggil: live conviction, /live_jual, /live_jual_semua, penjaga top-10.
  if (posisiJupiter(lp0.id)) {
    const { jualJupiter } = await import("./eksekutorJupiter.js");
    return jualJupiter(lp0, fraction, alasan);
  }
  mulaiOrderLive();
  try {
    return await jualLiveInti(lp0, fraction, alasan);
  } finally {
    selesaiOrderLive();
  }
}

async function jualLiveInti(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id) ?? lp0;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return false;
  const t = getConfig().gmgnTrade;
  const chain = lp.chain as Chain;
  const from = walletUntuk(chain);
  if (!from) return false;
  const bps = Math.max(1, Math.min(10_000, Math.round(fraction * 10_000)));
  // CEK SALDO DULU (6 Sep 2026, $Ponsan: dua jual live gagal "InsufficientTokenBalance" karena GMGN sudah
  // menjual): saldo 0 → rekonsiliasi on-chain, jangan kirim swap
  {
    const saldo = await saldoToken(chain, from, lp.token_address); // 10 Sep 2026: Solana ikut (dulu hanya EVM)
    if (saldo === 0n) {
      logger.warn(`LIVE JUAL $${lp.symbol ?? "?"} (${alasan}) dibatalkan: saldo token 0 — dijual pihak lain (order GMGN?) → rekonsiliasi`);
      await rekonsiliasiPosisiLive(lp);
      return false;
    }
  }
  const gas = await gasUntuk(chain);
  await tidur(1_100); // gas-price (1) + swap (5) > 5/detik di paket gratis
  const body: ParamSwap = {
    chain: CHAIN_GMGN[chain],
    from_address: from,
    input_token: alamatToken(chain, lp.token_address),
    output_token: nativeAddr(chain),
    input_amount: "0",
    input_amount_bps: String(bps),
    slippage: t.slippageJualPct,
  };
  if (t.antiMev && (chain === "bsc" || chain === "solana")) body.is_anti_mev = true;
  if (gas) body.gas_price = gas;

  const tradeId = insertLiveTrade({
    livePositionId: lp.id,
    positionId: lp.position_id,
    chain,
    tokenAddress: lp.token_address,
    symbol: lp.symbol,
    side: "SELL",
    bps,
    usd: null,
    nativeAmount: null,
    reason: alasan,
  });
  logger.info(`LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% (${alasan})`);
  let res = await kirimSwap(body);
  if (!res.ok && !/BANNED|RATE_LIMIT|rate limit/i.test(res.msg) && res.http !== 401 && res.http !== 403 && res.http !== 429) {
    // Sekali lagi dengan slippage lebih longgar (pool tipis saat panik)
    await tidur(4000);
    res = await kirimSwap({ ...body, slippage: Math.min(90, t.slippageJualPct + 15) });
  }
  if (!res.ok) {
    updateLiveTrade(tradeId, { status: "GAGAL", rawJson: res.raw });
    tanganiPenolakan(res.msg, res.http);
    notify(`❌ LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% GAGAL (${alasan}): ${res.msg.slice(0, 200) || `HTTP ${res.http}`}\nCoba jual manual di GMGN bila perlu; bot mencoba lagi berkala.`);
    return false;
  }
  const orderId = ambil(res.data, ["order_id", "orderId", "id"]);
  const b0 = bacaStatus(res.data);
  updateLiveTrade(tradeId, { status: "MENUNGGU", orderId: orderId !== undefined ? String(orderId) : null, txHash: b0.txHash, rawJson: res.raw });
  let hasil: HasilOrder = { status: "TIDAK_PASTI", txHash: b0.txHash, inAmount: b0.inAmount, outAmount: b0.outAmount, gasUsd: b0.gasUsd, priceUsd: b0.priceUsd, pesan: b0.st, raw: res.raw };
  if (orderId !== undefined) hasil = await tungguOrder(String(orderId), chain);
  if (hasil.status === "GAGAL") {
    updateLiveTrade(tradeId, { status: "GAGAL", txHash: hasil.txHash, rawJson: hasil.raw, gasUsd: hasil.gasUsd });
    notify(`❌ LIVE JUAL $${lp.symbol ?? "?"} gagal di jaringan: ${hasil.pesan.slice(0, 200)}`);
    return false;
  }
  const harga = (await hargaNativeAtauCadangan(chain)) ?? 0;
  const nativeOut = dariUnit(hasil.outAmount, DESIMAL_NATIVE[chain]);
  const usdOut = nativeOut !== null && harga > 0 ? nativeOut * harga : null;
  updateLiveTrade(tradeId, { status: hasil.status, txHash: hasil.txHash, tokenAmount: hasil.inAmount, nativeAmount: nativeOut, usd: usdOut, rawJson: hasil.raw, gasUsd: hasil.gasUsd, priceUsd: hasil.priceUsd });

  const sisaBaru = bps >= 9_990 ? 0 : Math.round(lp.sisa_bps * (1 - bps / 10_000));
  updateLivePositionAfterSell(lp.id, sisaBaru, usdOut ?? 0, nativeOut ?? 0);
  let teks =
    `🔵 LIVE JUAL $${lp.symbol ?? "?"} ${bps / 100}% (${alasan})` +
    (usdOut !== null ? ` → $${usdOut.toFixed(2)} (${nativeOut!.toFixed(5)} ${SIMBOL_NATIVE[chain]})` : " → nilai jual belum diketahui") +
    (hasil.priceUsd ? ` @ ${hasil.priceUsd.toPrecision(4)}` : "") +
    (hasil.gasUsd ? `, gas $${hasil.gasUsd.toFixed(2)}` : "") +
    (hasil.status === "TIDAK_PASTI" ? `\n⚠️ Status order belum pasti (${hasil.pesan}).` : "");
  if (sisaBaru === 0) {
    teks += tutupPosisiLiveTerjual(lp, usdOut === null ? "nilai jual terakhir tidak diketahui" : null);
    void batalkanPengamanServer(lp); // order pengaman GMGN tidak diperlukan lagi
  } else {
    teks += `\nSisa live ${(sisaBaru / 100).toFixed(0)}% dari awal.`;
  }
  notify(teks);
  return true;
}

/**
 * Posisi live habis terjual → tutup dengan PnL nyata (keluar − masuk − gas) dan terapkan rem rugi harian UMUM (jeda beli sampai
 * besok). Dipakai jalur GMGN & Jupiter. Mengembalikan teks tambahan untuk pesan jual.
 */
export function tutupPosisiLiveTerjual(lp: LivePositionRow, catatan: string | null): string {
  const t = getConfig().gmgnTrade;
  const setelah = getLivePosition(lp.id)!;
  const gasTotal = gasLivePosisi(lp.id);
  const pnl = setelah.usd_out - setelah.usd_in - gasTotal;
  closeLivePosition(lp.id, pnl, catatan);
  let teks = `\n${pnl >= 0 ? "✅" : "🔻"} Posisi live selesai: masuk $${setelah.usd_in.toFixed(2)}, keluar $${setelah.usd_out.toFixed(2)}, gas $${gasTotal.toFixed(2)} → PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}`;
  const h = pnlHariIni();
  teks += `\nHari ini: ${h.pnl >= 0 ? "+" : ""}$${h.pnl.toFixed(2)} (${h.menang}/${h.jumlah} menang)`;
  if (h.pnl <= -t.maksRugiHarianUsd) {
    const besok = awalHariJakarta() + 24 * 3600_000;
    kvSet("live_jeda_sampai", String(besok));
    kvSet("live_jeda_alasan", `rugi harian $${(-h.pnl).toFixed(2)} ≥ batas $${t.maksRugiHarianUsd}`);
    teks += `\n⏸️ Batas rugi harian $${t.maksRugiHarianUsd} tercapai — beli LIVE dijeda sampai besok (${formatJakarta(besok)}). Jual tetap jalan.`;
  }
  return teks;
}

// ---------- CERMIN dari eksekutor paper ----------
interface Tunda {
  usd: number;
  varian: string | null;
  alasan: string;
  sampai: number;
}

/** Varian yang dicerminkan live untuk satu chain (varianChain mengalahkan varian). */
export function varianLiveUntuk(chain: string): string[] {
  const t = getConfig().gmgnTrade;
  return t.varianChain[chain] ?? t.varian;
}
/** Modal per posisi: varian mengalahkan chain, chain mengalahkan nilai dasar. */
export function modalUntuk(chain: string, varian?: string | null): number {
  const t = getConfig().gmgnTrade;
  if (varian && t.modalVarianUsd[varian] !== undefined) return t.modalVarianUsd[varian]!;
  return t.modalChainUsd[chain] ?? t.modalPerPosisiUsd;
}
/** Gabungan semua varian live di semua chain (untuk tampilan & pengecualian tutup-semua). */
export function semuaVarianLive(): string[] {
  const t = getConfig().gmgnTrade;
  return [...new Set([...t.varian, ...Object.values(t.varianChain).flat()])];
}

function alasanTolakCermin(posId: number, token: TokenRow, varian: string | null): string | null {
  const t = getConfig().gmgnTrade;
  if (!liveAktif()) return null; // sunyi: live memang mati/jeda
  if (!varianLiveUntuk(token.chain).includes(varian ?? "PROPOSAL")) return null; // bukan varian live — sunyi
  if (!t.chains.includes(token.chain as never)) return null;
  if (getLivePositionByPaper(posId)) return null; // hanya pengisian pertama
  if (listOpenLivePositions().some((l) => l.token_address.toLowerCase() === token.address.toLowerCase() && l.chain === token.chain)) return null;
  const buruk = keamananBuruk(token);
  if (buruk) return `keamanan: ${buruk}`;
  const liqArcTakDiketahui = token.chain === "arc" && !((token.liquidity_usd ?? 0) > 0); // bonding curve Arc: likuiditas tak dilaporkan
  if (liqArcTakDiketahui) {
    const volMin = getConfig().uji.arcF4a.volMinTanpaLiqUsd;
    if ((token.vol24h_usd ?? 0) < volMin) return `likuiditas tak diketahui (bonding curve) & volume 24 jam $${Math.round(token.vol24h_usd ?? 0)} < $${volMin}`;
  } else if ((token.liquidity_usd ?? 0) < t.likuiditasMinUsd) return `likuiditas $${Math.round(token.liquidity_usd ?? 0)} < $${t.likuiditasMinUsd}`;
  // Konsisten dengan thesis stop: turnover ≥ 40× likuiditas = "pola sebelum LP ditarik" → jangan
  // masuk (F4 $CRCL 4 Sep 15:01: masuk 49×, thesis stop 9 dtk kemudian, live rugi gas $2,94).
  const turnover = (token.liquidity_usd ?? 0) > 0 ? (token.vol24h_usd ?? 0) / (token.liquidity_usd ?? 1) : 0;
  if (turnover >= 40) return `turnover ${turnover.toFixed(0)}× likuiditas (pola sebelum LP ditarik)`;
  return alasanBatasLive(token.chain, token.address) ?? "";
}

/**
 * Batas & rem UMUM beli live yang berlaku untuk semua varian (dipisah dari alasanTolakCermin 24 Sep 2026 supaya varian CV
 * yang tidak lewat posisi paper memakai batas yang SAMA — urutan & isi tidak berubah): maks posisi live total, maks beli per
 * jam, maks posisi & beli per jam per chain, beli per token per hari, rem rugi harian/7 hari per chain. null = boleh.
 */
export function alasanBatasLive(chain: string, address: string, opsi: { tambah?: boolean } = {}): string | null {
  const t = getConfig().gmgnTrade;
  // opsi.tambah (varian TJ, 25 Sep 2026): beli level 2–3 menambah ke posisi yang SUDAH terbuka → batas JUMLAH posisi dan
  // "satu beli per token per hari" tidak berlaku (tidak ada posisi baru); batas beli per jam & rem rugi tetap berlaku.
  if (!opsi.tambah && listOpenLivePositions().length >= t.maksPosisiLive) return `posisi live sudah ${t.maksPosisiLive}`;
  if (beliSatuJamTerakhir() >= t.maksBeliPerJam) return `sudah ${t.maksBeliPerJam} beli live dalam 1 jam`;
  // PROFIT v1 (PM 15 Sep 2026): batas per chain, satu beli live per token per hari, rem rugi per chain
  const maksPosC = t.maksPosisiChain[chain];
  if (!opsi.tambah && maksPosC !== undefined && listOpenLivePositions().filter((l) => l.chain === chain).length >= maksPosC) return `posisi live ${chain} sudah ${maksPosC}`;
  const beliJam = listLiveTradesSince(Date.now() - 3600_000).filter((tr) => tr.side === "BUY" && tr.status !== "GAGAL" && tr.chain === chain);
  const maksBeliC = t.maksBeliPerJamChain[chain];
  if (maksBeliC !== undefined && beliJam.length >= maksBeliC) return `sudah ${maksBeliC} beli live ${chain} dalam 1 jam`;
  const beliTokenHariIni = opsi.tambah ? 0 : listLiveTradesSince(awalHariJakarta()).filter((tr) => tr.side === "BUY" && tr.status !== "GAGAL" && tr.chain === chain && tr.token_address.toLowerCase() === address.toLowerCase()).length;
  if (!opsi.tambah && beliTokenHariIni >= t.maksBeliPerTokenPerHari) return `token ini sudah dibeli live ${beliTokenHariIni}× hari ini`;
  const rem = remChain(chain);
  if (rem) return rem;
  return null;
}

/** PnL live tertutup untuk satu chain sejak waktu tertentu (hanya posisi yang dibuka sesudah remSejakMs). */
function pnlChainSejak(chain: string, sejakMs: number): number {
  const dari = Math.max(sejakMs, getConfig().gmgnTrade.remSejakMs);
  const r = getDb().prepare("SELECT COALESCE(SUM(pnl_usd), 0) AS pnl FROM live_positions WHERE chain = ? AND status = 'CLOSED' AND closed_at >= ? AND opened_at >= ?").get(chain, dari, getConfig().gmgnTrade.remSejakMs) as { pnl: number };
  return r.pnl;
}

/**
 * REM PER CHAIN (Profit v1): rugi hari ini ≥ maksRugiHarianChainUsd → beli chain itu dijeda sampai 00:00 WIB besok;
 * rugi 7 hari ≥ maksRugi7HariChainUsd → chain dikeluarkan dari gmgnTrade.chains (kembali paper) dan user diberi tahu.
 * Mengembalikan alasan tolak, atau null bila beli boleh jalan. Jual & posisi terbuka tidak tersentuh.
 */
export function remChain(chain: string): string | null {
  const t = getConfig().gmgnTrade;
  const kunciJeda = `live_jeda_chain_${chain}`;
  const jedaSampaiC = Number(kvGet(kunciJeda) ?? 0);
  if (jedaSampaiC > Date.now()) return `rem harian ${chain} aktif sampai ${formatJakarta(jedaSampaiC)}`;
  const batas7 = t.maksRugi7HariChainUsd[chain];
  if (batas7 !== undefined) {
    const pnl7 = pnlChainSejak(chain, Date.now() - 7 * 86400e3);
    if (pnl7 <= -batas7) {
      const c = getConfig();
      if (c.gmgnTrade.chains.includes(chain as never)) {
        c.gmgnTrade.chains = c.gmgnTrade.chains.filter((x) => x !== chain);
        saveConfig(c);
        notify(`🛑 REM 7 HARI ${chain.toUpperCase()}: rugi live 7 hari $${(-pnl7).toFixed(2)} ≥ batas $${batas7}. Chain ini dikeluarkan dari live (paper tetap jalan). Posisi terbuka tetap dijaga. Nyalakan lagi hanya setelah ditinjau.`);
        logger.warn(`rem 7 hari: ${chain} dikeluarkan dari gmgnTrade.chains (PnL 7 hari ${pnl7.toFixed(2)})`);
      }
      return `rem 7 hari ${chain}: rugi $${(-pnl7).toFixed(2)} ≥ $${batas7}`;
    }
  }
  const batasHarian = t.maksRugiHarianChainUsd[chain];
  if (batasHarian !== undefined) {
    const pnlHari = pnlChainSejak(chain, awalHariJakarta());
    if (pnlHari <= -batasHarian) {
      const besok = awalHariJakarta() + 24 * 3600_000;
      kvSet(kunciJeda, String(besok));
      notify(`⏸️ REM HARIAN ${chain.toUpperCase()}: rugi live hari ini $${(-pnlHari).toFixed(2)} ≥ batas $${batasHarian}. Beli live ${chain} berhenti sampai ${formatJakarta(besok)}; jual tetap jalan.`);
      return `rem harian ${chain}: rugi hari ini $${(-pnlHari).toFixed(2)} ≥ $${batasHarian}`;
    }
  }
  return null;
}

/** Dipanggil eksekutor paper setelah BELI terisi (fire-and-forget). */
export function cerminBeliPaper(posId: number, alasan: string): void {
  void serial(`pos:${posId}`, async () => {
    try {
      const pos = getPosition(posId);
      const token = pos ? getTokenById(pos.token_id) : undefined;
      if (!pos || !token) return;
      const varian = kvGet(`varian_posisi_${posId}`);
      // Varian tunggu (F): beri 10 dtk; bila paper F4 token yang sama ikut terbuka, serahkan ke F4.
      if (varian && getConfig().gmgnTrade.varianTunggu.includes(varian) && varianLiveUntuk(token.chain).includes(varian) && liveAktif()) {
        await new Promise((r) => setTimeout(r, 10_000));
        const adaF4 = listOpenPositions().some((p) => p.id !== posId && p.token_id === token.id && /^F4(?!R)/.test(kvGet(`varian_posisi_${p.id}`) ?? ""));
        if (adaF4) { logger.info(`cermin live ${varian} #${posId} $${token.symbol ?? "?"}: paper F4 token yang sama terbuka → F4 yang dicerminkan`); return; }
      }
      const tolak = alasanTolakCermin(posId, token, varian);
      if (tolak === null) return;
      const t = getConfig().gmgnTrade;
      if (tolak) {
        { const _p = `⚪ LIVE lewat $${token.symbol ?? "?"} (${varian ?? "proposal"}): ${tolak}`; notify(_p); logger.info(_p); }
        return;
      }
      if (t.konfirmasi) {
        const tunda: Tunda = { usd: modalUntuk(token.chain, varian), varian, alasan, sampai: Date.now() + 3 * 60_000 };
        kvSetJson(`live_tunda_${posId}`, tunda);
        const { sendMessage } = await import("../telegram/bot.js");
        const { InlineKeyboard } = await import("grammy");
        const kb = new InlineKeyboard().text(`💸 Beli LIVE $${modalUntuk(token.chain, varian)}`, `live:beli:${posId}`).text("⏭️ Lewati", `live:lewati:${posId}`);
        await sendMessage(
          `❓ LIVE: paper #${posId} $${token.symbol ?? "?"} (${token.chain}, ${varian ?? "proposal"}) baru dibuka — ${alasan}.\n` +
            `MCAP $${Math.round(token.mcap_usd ?? 0).toLocaleString("en")}, liq $${Math.round(token.liquidity_usd ?? 0).toLocaleString("en")}. Beli live? (3 menit)`,
          kb,
        );
        return;
      }
      let tps: Array<{ naikPct: number; jualPorsi: number }> | undefined;
      try { tps = pos.tp_json ? (JSON.parse(pos.tp_json) as Array<{ naikPct: number; jualPorsi: number }>) : undefined; } catch { tps = undefined; }
      await beliLive({ posId, chain: token.chain as Chain, address: token.address, symbol: token.symbol, usd: modalUntuk(token.chain, varian), varian, alasan, slPct: pos.sl_pct, tps });
    } catch (err) {
      logger.warn({ err: String(err), posId }, "cermin beli live gagal");
    }
  });
}

/** Tombol konfirmasi ditekan. */
export async function eksekusiTunda(posId: number): Promise<string> {
  const tunda = kvGetJson<Tunda | null>(`live_tunda_${posId}`, null);
  kvSet(`live_tunda_${posId}`, "");
  if (!tunda || !tunda.usd) return "Tidak ada permintaan tertunda untuk posisi itu.";
  if (Date.now() > tunda.sampai) return "Permintaan sudah kedaluwarsa (lebih dari 3 menit) — dilewati.";
  const pos = getPosition(posId);
  const token = pos ? getTokenById(pos.token_id) : undefined;
  if (!pos || !token) return "Posisi paper tidak ditemukan.";
  if (pos.status !== "OPEN") return `Posisi paper #${posId} sudah ${pos.status} — tidak jadi beli.`;
  const lp = await serial(`pos:${posId}`, () =>
    beliLive({ posId, chain: token.chain as Chain, address: token.address, symbol: token.symbol, usd: tunda.usd, varian: tunda.varian, alasan: tunda.alasan }),
  );
  return lp ? `Beli live #${lp.id} dikirim.` : "Beli live gagal (lihat pesan di atas).";
}

/** Dipanggil eksekutor paper setelah JUAL (fire-and-forget). fraction = porsi dari sisa saat ini. */
export function cerminJualPaper(posId: number, fraction: number, alasan: string): void {
  void serial(`pos:${posId}`, async () => {
    try {
      const lp = getLivePositionByPaper(posId);
      if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) return;
      // 6 Sep 2026 ($Ponsan): TP/SL/SISA live DIPEGANG order GMGN di server (relatif ke harga beli live).
      // Bot tidak mencerminkannya lagi bila order pengaman tercatat — mencegah jual ganda/gagal
      // "InsufficientTokenBalance". Thesis stop/rug/manual tetap dicerminkan (setelah cek saldo).
      const adaPengaman = (kvGetJson<{ ids: string[] } | null>(`gmgn_pengaman_${lp.id}`, null)?.ids.length ?? 0) > 0;
      // Varian exit-bot (F4R, 12 Sep 2026): GMGN tidak punya order TP untuk posisi ini → semua jual paper dicerminkan.
      const varianPos = lp.varian ?? kvGet(`varian_posisi_${posId}`);
      const exitBot = !!varianPos && getConfig().gmgnTrade.pengamanServer.hanyaCadanganVarian.includes(varianPos);
      if (adaPengaman && !exitBot && /^(SL|TP|SISA)/.test(alasan)) {
        if (/^SL/.test(alasan) && getConfig().gmgnTrade.pengamanServer.tanpaSl) logger.info(`cermin jual live #${posId} (${alasan}): TANPA SL — live ditahan, tidak ada order SL di GMGN (hanya rug/waktu/thesis stop)`);
        else logger.info(`cermin jual live #${posId} (${alasan}): diserahkan ke order pengaman GMGN`);
        return;
      }
      // JARING TERAKHIR LIVE (5 Sep 2026): jual live yang dipicu harga/likuiditas paper hanya jalan bila
      // harga DB yang jadi dasar keputusan waras menurut sumber independen (pool on-chain/GMGN). Alasan
      // manual/darurat/ikut wallet tetap jalan.
      if (/^(SL|TP|RUG|THESIS_STOP|SISA)/.test(alasan)) {
        const pos = getPosition(posId);
        const token = pos ? getTokenById(pos.token_id) : undefined;
        if (token && token.price_usd) {
          const src = await hargaIndependen(token);
          if (src && Math.abs(Math.log(src.harga / token.price_usd)) >= Math.log(2)) {
            logger.warn(`cermin jual live #${posId} (${alasan}) DIBATALKAN: harga DB ${token.price_usd} vs ${src.nama} ${src.harga}`);
            notify(`🛡 Jual LIVE $${token.symbol ?? "?"} (${alasan}) dibatalkan: harga pemantau ${token.price_usd.toPrecision(3)} bertentangan dengan ${src.nama} ${src.harga.toPrecision(3)}. Posisi live tetap dipegang.`);
            return;
          }
        }
      }
      const hasilJual = await jualLive(lp, fraction, alasan);
      // TP2 F4R → moonbag TANPA SL (user 14 Sep 2026): order cadangan GMGN (loss_stop + trailing) dibatalkan supaya tidak menjual
      // sisa. Hanya bila jual TP2 live berhasil — kalau gagal, cadangan tetap menjaga 100% sisa.
      if (exitBot && /^TP2\+/.test(alasan) && getConfig().uji.f4r.moonbagTanpaSlSetelahTp2) {
        if (hasilJual) {
          await batalkanPengamanServer(lp);
          notify(`🌙 LIVE #${lp.id} $${lp.symbol ?? "?"}: TP2 terjual — order cadangan GMGN (SL & trailing) dibatalkan, moonbag dipegang TANPA SL.`);
        } else {
          notify(`⚠️ LIVE #${lp.id} $${lp.symbol ?? "?"}: jual TP2 GAGAL — order cadangan GMGN tetap dipasang, sisa belum jadi moonbag tanpa SL.`);
        }
      }
    } catch (err) {
      logger.warn({ err: String(err), posId }, "cermin jual live gagal");
    }
  });
}

// ---------- perintah manual ----------
export async function jualSemuaLive(): Promise<string> {
  const open = listOpenLivePositions();
  if (open.length === 0) return "Tidak ada posisi live terbuka.";
  let ok = 0;
  for (const lp of open) {
    const hasil = await serial(`pos:${lp.position_id ?? `live${lp.id}`}`, () => jualLive(lp, 1, "DARURAT"));
    if (hasil) ok++;
  }
  return `Jual semua live: ${ok}/${open.length} berhasil dikirim.`;
}

export async function jualLiveManual(kunci: string, persen: number): Promise<string> {
  const open = listOpenLivePositions();
  const lp = open.find((l) => String(l.id) === kunci || String(l.position_id) === kunci || l.token_address.toLowerCase() === kunci.toLowerCase());
  if (!lp) return `Posisi live "${kunci}" tidak ditemukan. Terbuka: ${open.map((l) => `#${l.id} $${l.symbol ?? "?"}`).join(", ") || "-"}`;
  const f = Math.max(0.01, Math.min(1, persen / 100));
  const ok = await serial(`pos:${lp.position_id ?? `live${lp.id}`}`, () => jualLive(lp, f, "MANUAL"));
  return ok ? `Jual ${persen}% live #${lp.id} $${lp.symbol ?? "?"} dikirim.` : "Jual live gagal (lihat pesan di atas).";
}

export async function tesBeliLive(chain: Chain, address: string, usd: number): Promise<string> {
  const s = siapTrade();
  if (!s.siap) return "Belum siap:\n• " + s.alasan.join("\n• ");
  const t = getConfig().gmgnTrade;
  const maksUji = modalUntuk(chain) * 2;
  if (usd > maksUji) return `Uji maksimal 2× modal per posisi ($${maksUji}).`;
  const lp = await serial(`tes:${address}`, () => beliLive({ posId: null, chain, address, symbol: simbolDariDb(chain, address), usd, varian: "TES", alasan: "uji manual" }));
  return lp ? `Uji beli live #${lp.id} selesai. Jual dengan /live_jual ${lp.id} 100` : "Uji beli gagal (lihat pesan di atas).";
}

// ---------- pemeriksaan & status ----------
export async function cekLive(address: string | null): Promise<string> {
  const t = getConfig().gmgnTrade;
  const s = siapTrade();
  const baris: string[] = [];
  baris.push(`🔧 LIVE ${t.aktif ? "AKTIF" : "mati"}${Date.now() < jedaSampai() ? ` (jeda sampai ${formatJakarta(jedaSampai())})` : ""}`);
  baris.push(`Kunci API dagang: ${kunciApiTrade() ? "terpasang" : "BELUM"} | kunci tanda tangan: ${kunciPublikPem() ? "ok" : "TIDAK TERBACA"}`);
  baris.push(`Wallet EVM: ${t.walletEvm ? ringkasAlamat(t.walletEvm) : "-"} | Solana: ${t.walletSolana ? ringkasAlamat(t.walletSolana) : "-"}`);
  baris.push(`Varian: ${t.chains.map((c) => `${c}=${varianLiveUntuk(c).join("/")}`).join(", ")} | ${t.chains.map((c) => `${c} $${modalUntuk(c)}`).join(", ")}/posisi${Object.keys(t.modalVarianUsd).length ? ` (varian: ${Object.entries(t.modalVarianUsd).map(([v, u]) => `${v} $${u}`).join(", ")})` : ""}, maks ${t.maksPosisiLive}, ${t.maksBeliPerJam}/jam, rugi harian ≤ $${t.maksRugiHarianUsd}${t.konfirmasi ? ", konfirmasi tombol" : ", otomatis"}`);
  if (!s.siap) {
    baris.push("Belum siap:\n• " + s.alasan.join("\n• "));
    return baris.join("\n");
  }
  const info = await permintaanTandaTangan("GET", "/v1/user/info", {}, null);
  baris.push(`user/info: ${info.ok ? "ok" : `GAGAL ${info.http} ${info.msg.slice(0, 120)}`}${info.raw ? `\n${info.raw.slice(0, 500)}` : ""}`);
  for (const c of t.chains as Chain[]) {
    const harga = await hargaNativeUsd(c);
    baris.push(`${c}: ${SIMBOL_NATIVE[c]} $${harga?.toFixed(2) ?? "?"}; native ${ringkasAlamat(nativeAddr(c))}`);
    const gas = await gasUntuk(c);
    baris.push(`  gas: ${gas ?? "tidak terbaca"} | mentah: ${(kvGet(`live_gas_raw_${c}`) ?? "").slice(0, 200)}`);
  }
  if (address) {
    const chain = (t.chains[0] ?? "robinhood") as Chain;
    const from = walletUntuk(chain)!;
    const harga = (await hargaNativeUsd(chain)) ?? 0;
    const amount = keUnit(harga > 0 ? 1 / harga : 0, DESIMAL_NATIVE[chain]); // $1
    let q = await quoteTrade(chain, from, nativeAddr(chain), alamatToken(chain, address), amount, t.slippageBeliPct);
    if (!q.ok && chain !== "solana") {
      const alt = NATIVE_ALT.evm!.find((a) => a !== nativeAddr(chain))!;
      const q2 = await quoteTrade(chain, from, alt, alamatToken(chain, address), amount, t.slippageBeliPct);
      if (q2.ok) {
        kvSet(`live_native_${chain}`, alt);
        q = q2;
        baris.push(`native ${chain} diganti ke ${ringkasAlamat(alt)} (diterima GMGN)`);
      }
    }
    baris.push(`quote $1 → ${ringkasAlamat(address)} (${chain}): ${q.ok ? "OK" : `GAGAL ${q.http} ${q.msg.slice(0, 150)}`}\n${q.raw.slice(0, 600)}`);
  }
  return baris.join("\n").slice(0, 3900);
}

export function statusLiveTeks(): string {
  const t = getConfig().gmgnTrade;
  const open = listOpenLivePositions();
  const hari = pnlHariIni();
  const semua = pnlLiveSejak(0);
  const baris: string[] = [];
  baris.push(`💸 DAGANG LIVE: ${liveAktif() ? "🟢 AKTIF" : t.aktif ? `⏸️ jeda sampai ${formatJakarta(jedaSampai())} (${kvGet("live_jeda_alasan") ?? ""})` : "🔴 mati"}`);
  baris.push(`🛡 Pengaman server GMGN: ${t.pengamanServer.aktif ? `aktif — TP rencana + trailing setelah +${t.pengamanServer.trailingSetelahPct}% (turun ${t.pengamanServer.trailingDrawdownPct}%)${t.pengamanServer.tanpaSl ? ", TANPA SL (uji)" : ", SL rencana"}` : "mati"}; anti-kejar +${t.antiKejarPct}%`);
  baris.push(`Varian ${t.chains.map((c) => `${c}=${varianLiveUntuk(c).join("/")}`).join(", ")} | ${t.chains.map((c) => `${c} $${modalUntuk(c)}`).join(", ")}/posisi, maks ${t.maksPosisiLive} | ${t.konfirmasi ? "konfirmasi tombol" : "otomatis"}`);
  baris.push(`Hari ini: ${hari.pnl >= 0 ? "+" : ""}$${hari.pnl.toFixed(2)} (${hari.menang}/${hari.jumlah}) | Total: ${semua.pnl >= 0 ? "+" : ""}$${semua.pnl.toFixed(2)} (${semua.menang}/${semua.jumlah})`);
  if (open.length) {
    baris.push(`Terbuka (${open.length}):`);
    for (const l of open) {
      baris.push(`• #${l.id} $${l.symbol ?? "?"} ${l.chain} ${l.varian ?? ""} masuk $${l.usd_in.toFixed(2)}, sisa ${(l.sisa_bps / 100).toFixed(0)}%, keluar $${l.usd_out.toFixed(2)} (${formatJakarta(l.opened_at)})${l.position_id ? ` paper #${l.position_id}` : ""}`);
    }
  } else baris.push("Tidak ada posisi live terbuka.");
  const terakhir = listLiveTrades(5);
  if (terakhir.length) {
    baris.push("Order terakhir:");
    for (const tr of terakhir) baris.push(`• ${formatJakarta(tr.ts)} ${tr.side} $${tr.symbol ?? "?"} ${tr.bps ? `${tr.bps / 100}%` : `$${(tr.usd ?? 0).toFixed(2)}`} ${tr.status}${tr.reason ? ` (${tr.reason.slice(0, 40)})` : ""}`);
  }
  baris.push("Uji pemilik (token pilihanmu → beli di support): /uji20 <CA> · /uji20 on · /uji20_off");
  baris.push("Ikuti pilihan Badidoyo (BDY, Solana): /bdy · /bdy on · /bdy off");
  baris.push("Perintah: /live_on /live_off /live_cek [CA] /live_tes <chain> <CA> <usd> /live_jual <id> <persen> /live_jual_semua /live_konfirmasi");
  return baris.join("\n");
}

export function ringkasanLiveUntukApi(): { posisi: LivePositionRow[]; order: ReturnType<typeof listLiveTrades>; hariIni: ReturnType<typeof pnlLiveSejak>; total: ReturnType<typeof pnlLiveSejak>; aktif: boolean } {
  return { posisi: listLivePositions(100), order: listLiveTrades(200), hariIni: pnlHariIni(), total: pnlLiveSejak(0), aktif: liveAktif() };
}

// Saldo token ERC-20 di wallet lewat RPC publik (tanpa jatah GMGN) — untuk rekonsiliasi.
const RPC_EVM: Partial<Record<Chain, string>> = {
  robinhood: "https://rpc.mainnet.chain.robinhood.com",
  bsc: "https://bsc-dataseed.binance.org",
  base: "https://mainnet.base.org",
};
async function saldoTokenEvm(chain: Chain, wallet: string, token: string): Promise<bigint | null> {
  const rpc = RPC_EVM[chain];
  if (!rpc) return null;
  try {
    const data = "0x70a08231" + wallet.toLowerCase().replace(/^0x/, "").padStart(64, "0");
    const res = await fetch(rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: token, data }, "latest"] }),
      signal: AbortSignal.timeout(12_000),
    });
    const j = (await res.json()) as { result?: string };
    return j.result && /^0x[0-9a-fA-F]*$/.test(j.result) ? BigInt(j.result === "0x" ? "0x0" : j.result) : null;
  } catch {
    return null;
  }
}

/**
 * SALDO TOKEN LINTAS CHAIN (10 Sep 2026, persiapan Solana live): EVM lewat balanceOf, Solana lewat
 * getTokenAccountsByOwner (semua akun token untuk mint dijumlahkan; tidak ada akun → 0n). Satuan mentah; null = RPC
 * tidak menjawab. Dipakai liveCepat, pasangSlDasar, rekonsiliasi, pemulihan order terputus, dan cek saldo sebelum jual.
 */
async function saldoToken(chain: Chain, wallet: string, token: string): Promise<bigint | null> {
  return chain === "solana" ? saldoTokenSolana(wallet, token) : saldoTokenEvm(chain, wallet, token);
}

/** Desimal mint Solana, cache permanen di kv sol_desimal_<mint> (desimal mint tidak pernah berubah). */
async function desimalMintSolana(mint: string): Promise<number | null> {
  const kunci = `sol_desimal_${mint}`;
  const c = kvGet(kunci);
  if (c !== null && c !== "" && Number.isInteger(Number(c))) return Number(c);
  const d = await desimalMintSolanaRpc(mint);
  if (d !== null) kvSet(kunci, String(d));
  return d;
}

/** Saldo mata uang chain (wei) lewat RPC publik — untuk mengukur posisi terhadap saldo nyata. */
async function saldoNativeEvm(chain: Chain, wallet: string): Promise<bigint | null> {
  const rpc = RPC_EVM[chain];
  if (!rpc) return null;
  try {
    const res = await fetch(rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [wallet, "latest"] }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { result?: string };
    return j.result && /^0x[0-9a-fA-F]+$/.test(j.result) ? BigInt(j.result) : null;
  } catch {
    return null;
  }
}

/** Jual yang baru diketahui hasilnya belakangan → isi nilai keluar & PnL posisi live. */
function terapkanHasilJual(trId: number, livePositionId: number | null, outAmount: string | null, chain: Chain, gasUsd: number | null, priceUsd: number | null): void {
  if (!livePositionId) return;
  const lp = getLivePosition(livePositionId);
  if (!lp) return;
  const nativeOut = dariUnit(outAmount, DESIMAL_NATIVE[chain]);
  const harga = Number(kvGet(`live_native_usd_${chain}`) ?? 0);
  const usdOut = nativeOut !== null && harga > 0 ? nativeOut * harga : null;
  updateLiveTrade(trId, { usd: usdOut, nativeAmount: nativeOut, gasUsd, priceUsd });
  if (usdOut === null) return;
  updateLivePositionAfterSell(lp.id, lp.sisa_bps, usdOut, nativeOut ?? 0);
  if (lp.status === "CLOSED") {
    const setelah = getLivePosition(lp.id)!;
    const pnl = setelah.usd_out - setelah.usd_in - gasLivePosisi(lp.id);
    closeLivePosition(lp.id, pnl, "nilai jual dilengkapi belakangan");
    notify(`🧾 LIVE #${lp.id} $${lp.symbol ?? "?"}: nilai jual dilengkapi → keluar $${setelah.usd_out.toFixed(2)}, PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}`);
  }
}

// ---------- job berkala (60 dtk): rekonsiliasi order & jaring pengaman ----------
/**
 * Posisi live yang paper-nya sudah tutup karena Stop-loss saat uji tanpa SL: alasan jual bila time stop
 * rencana paper tercapai (umur sejak beli live) atau likuiditas anjlok < 20% dari saat masuk live pada dua
 * bacaan DexScreener berturut (tick 60 dtk). Selain itu null = tetap dipegang (exit oleh order GMGN).
 */
async function alasanJagaLiveTanpaSl(lp: LivePositionRow, posId: number): Promise<string | null> {
  const chain = lp.chain as Chain;
  const rencana = kvGetJson<{ timeStopMenit?: number } | null>(`uji_posisi_${posId}`, null);
  const timeStop = rencana?.timeStopMenit ?? (chain === "bsc" ? 720 : 240);
  const umurMenit = (Date.now() - lp.opened_at) / 60_000;
  if (umurMenit >= timeStop) return `WAKTU ${timeStop} mnt (paper #${posId} SL, live tanpa SL)`;
  const liqMasuk = Number(kvGet(`live_liq_masuk_${lp.id}`) ?? 0);
  if (!(liqMasuk > 0)) return null;
  let liq: number | null = null;
  try {
    const d = await fetchPairsForTokens(chain, [lp.token_address], 0);
    liq = d[0]?.liquidityUsd ?? null;
  } catch (e) {
    logger.warn(`penjaga live #${lp.id}: DexScreener gagal: ${(e as Error).message}`);
    return null;
  }
  const kunciRug = `live_rug_n_${lp.id}`;
  if (liq !== null && liq < liqMasuk * 0.2) {
    const n = Number(kvGet(kunciRug) ?? 0) + 1;
    kvSet(kunciRug, String(n));
    if (n >= 2) return `RUG likuiditas ${Math.round(liq)} < 20% dari ${Math.round(liqMasuk)} (paper #${posId} SL, live tanpa SL)`;
    logger.info(`penjaga live #${lp.id} ${lp.symbol ?? "?"}: likuiditas ${Math.round(liq)} < 20% dari ${Math.round(liqMasuk)} — tunggu bacaan kedua`);
  } else if (kvGet(kunciRug)) kvSet(kunciRug, "0");
  return null;
}

/**
 * SL DASAR SETELAH TP2 (user 7 Sep 2026): sisa ≤ 35% (TP1 40% + TP2 30% sudah terjual) → pasang loss_stop GMGN untuk
 * 100% sisa di lantai beli×(1+lantai%). Order kondisi hanya bisa ditempel ke swap, jadi dipasang lewat beli jangkar
 * kecil dengan sell_ratio_type hold_amount (berlaku ke seluruh holding). Harga sudah di bawah lantai → jual sekarang.
 * Bila beli jangkar gagal, bot menjaga lantai sendiri tiap tick.
 */
interface TahapLantai { nama: "TP1" | "TP2"; sisaMaksBps: number; chains: string[]; lantaiPct: number }
async function pasangSlDasar(lp: LivePositionRow, tahap: TahapLantai): Promise<void> {
  const g = getConfig().gmgnTrade;
  const c = g.pengamanServer;
  if (lp.varian && c.hanyaCadanganVarian.includes(lp.varian)) return; // exit dipegang bot (F4R): lantai sesudah TP1 diputuskan mesin runner
  if (lp.varian === VARIAN_LIVE_CV) return; // CV: moonbag TANPA lantai/stop (exit oleh src2/dagang/liveCv.ts)
  if (lp.varian === VARIAN_LIVE_TJ) return; // TJ: tanpa lantai/stop (exit 3× rata-rata oleh src2/dagang/liveTj.ts)
  if (lp.varian === VARIAN_LIVE_BDY) return; // BDY: moonbag hanya SL impas & END OF RUN (src2/dagang/bdy.ts), bukan lantai umum
  if (!tahap.chains.includes(lp.chain) || lp.status !== "OPEN" || lp.sisa_bps > tahap.sisaMaksBps || lp.sisa_bps <= 0) return;
  // BACA ULANG posisi (8 Sep 2026, 长衫 lp25: jangkar $2 dibeli SESUDAH thesis stop menjual habis di tick yang sama →
  // debu $2 di posisi kosong). Baris lp yang diterima bisa basi; juga tolak bila baru saja ada jual 100%.
  const segar = getDb().prepare("SELECT status, sisa_bps FROM live_positions WHERE id = ?").get(lp.id) as { status: string; sisa_bps: number } | undefined;
  if (!segar || segar.status !== "OPEN" || segar.sisa_bps <= 0) return;
  if (getDb().prepare("SELECT 1 FROM live_trades WHERE live_position_id = ? AND side = 'SELL' AND bps >= 10000 AND ts > ? LIMIT 1").get(lp.id, Date.now() - 15 * 60_000)) return;
  const kunci = tahap.nama === "TP2" ? `live_sl_dasar_${lp.id}` : `live_sl_dasar1_${lp.id}`;
  const status = kvGet(kunci);
  const chain = lp.chain as Chain;
  const beli = getDb().prepare("SELECT price_usd FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' AND price_usd > 0 ORDER BY id LIMIT 1").get(lp.id) as { price_usd: number } | undefined;
  if (!beli?.price_usd) return;
  const token = getTokenByAddress(chain, lp.token_address);
  let kini: number | null = token?.price_usd ?? null;
  if (token) { try { kini = (await hargaIndependen(token))?.harga ?? kini; } catch { /* pakai DB */ } }
  if (!kini || kini <= 0) return;
  const lantai = beli.price_usd * (1 + tahap.lantaiPct / 100);
  if (status !== null && !status.startsWith("gagal")) {
    if (!status.startsWith("pasang") && !status.startsWith("order:")) return; // "kirim" sedang dikirim / "jual" / "diganti"
    // VERIFIKASI LANTAI (8 Sep 2026, COMPUTE lp26): GMGN mencatat loss_stop terpasang tapi TIDAK menjual saat harga
    // menembus lantai; bot mempercayai catatan "pasang" dan sisa 60% ditahan sampai −95% (user jual manual $0,65).
    // Kini tiap tick harga dibandingkan lantai: ≤ lantai dua tick berturut, atau sudah 10% di bawah lantai → bot menjual
    // sendiri 100% sisa, tanpa menunggu GMGN.
    const kunciN = `${kunci}_tembus`;
    if (kini <= lantai) {
      const n = Number(kvGet(kunciN) ?? 0) + 1;
      kvSet(kunciN, String(n));
      if (n >= 2 || kini <= lantai * 0.9) {
        kvSet(kunci, "jual");
        notify(`⚠️ SL dasar ${lp.symbol ?? "?"} (${chain}): harga ${kini.toPrecision(3)} sudah di bawah lantai ${lantai.toPrecision(3)} tapi GMGN belum menjual — bot menjual sisa sendiri.`);
        await serial(`pos:${lp.position_id ?? lp.id}`, () => jualLive(lp, 1, `SL dasar setelah ${tahap.nama}: harga ${kini!.toPrecision(3)} ≤ lantai ${lantai.toPrecision(3)}, GMGN tidak menjual — bot menjual sendiri`));
      }
    } else if (kvGet(kunciN) !== null) kvDel(kunciN);
    return;
  }
  const pct = Math.round((1 - lantai / kini) * 100);
  if (pct < 2) {
    kvSet(kunci, "jual");
    await serial(`pos:${lp.position_id ?? lp.id}`, () => jualLive(lp, 1, `SL dasar setelah ${tahap.nama}: harga ${kini!.toPrecision(3)} ≤ lantai ${lantai.toPrecision(3)} (beli ${tahap.lantaiPct >= 0 ? "+" : ""}${tahap.lantaiPct}%)`));
    return;
  }
  if (status !== null) return; // pernah gagal: hanya jaga lantai (cabang di atas)
  // STOP MANDIRI GMGN (8 Sep 2026 14:35 WIB, uji RPG order d43f7de7… berhasil): POST /v1/trade/strategy/create
  // limit_order/stop_loss pada koin yang SUDAH dipegang — menggantikan "beli jangkar $2" (GMGN ternyata bisa memasang
  // stop tanpa swap baru). amount_in = seluruh saldo token (satuan mentah, dari balanceOf), check_price = lantai.
  // Field terverifikasi: chain, from_address, base_token, quote_token, order_type, sub_order_type, check_price (teks),
  // slippage (angka), gas_price (EVM), amount_in. Order tampil di GMGN grup "LimitOrder".
  // SOLANA (10 Sep 2026): saldo dari getTokenAccountsByOwner (satuan mentah sesuai desimal mint), base_token = mint,
  // quote_token = wSOL So111…112 (nativeAddr → gmgnTrade.tokenNative.solana), TANPA gas_price (gasUntuk → undefined).
  const from = walletUntuk(chain);
  if (!from) return;
  const saldo = await saldoToken(chain, from, lp.token_address);
  if (saldo === null || saldo <= 0n) { logger.warn(`SL dasar ${lp.symbol ?? "?"}: saldo token tidak terbaca / nol`); return; }
  const gas = await gasUntuk(chain);
  const body: Record<string, unknown> = {
    chain: CHAIN_GMGN[chain], from_address: from, base_token: alamatToken(chain, lp.token_address), quote_token: nativeAddr(chain),
    order_type: "limit_order", sub_order_type: "stop_loss", check_price: lantai.toString(), slippage: g.slippageJualPct, amount_in: saldo.toString(),
  };
  if (gas) body.gas_price = gas;
  kvSet(kunci, "kirim");
  const res = await permintaanTandaTangan("POST", "/v1/trade/strategy/create", {}, body);
  if (!res.ok) {
    kvSet(kunci, `gagal:${res.msg.slice(0, 60)}`);
    notify(`⚠️ Stop GMGN ${lp.symbol ?? "?"}: gagal dipasang (${res.msg.slice(0, 120) || `HTTP ${res.http}`}). Bot menjaga lantai ${lantai.toPrecision(3)} sendiri.`);
    return;
  }
  const orderId = String(ambil(res.data, ["order_id", "orderId", "id"]) ?? "");
  if (tahap.nama === "TP2") {
    // lantai naik ke +12%: batalkan stop −30% dari tahap TP1 supaya tidak ganda
    const lama = kvGet(`live_sl_dasar1_${lp.id}`);
    const m = lama?.match(/^order:([^:]+)/);
    if (m?.[1]) { try { await batalkanStrategi(chain, from, m[1], { order_type: "limit_order" }); kvSet(`live_sl_dasar1_${lp.id}`, "diganti"); } catch (err) { logger.warn({ err: String(err) }, "batal stop TP1 gagal"); } }
  }
  kvSet(kunci, `order:${orderId}:${lantai}`);
  notify(`🛡️ Stop GMGN setelah ${tahap.nama} $${lp.symbol ?? "?"} (${chain}): jual 100% sisa bila harga turun ke ${lantai.toPrecision(3)} (harga beli ${tahap.lantaiPct >= 0 ? "+" : ""}${tahap.lantaiPct}%). Tanpa beli jangkar.`);
}

// DETEKSI TP1 CEPAT (8 Sep 2026): liveTick tiap 60 dtk terlalu lambat untuk memasang stop sesudah TP1 (COMPUTE ambruk
// 2,5 mnt sesudah TP1). Tiap 15 dtk saldo token posisi live yang belum TP1 dibaca lewat RPC publik; bila saldo turun
// ≥ 30% dari jumlah beli (= TP1 terisi di GMGN), liveTick dijalankan seketika (rekonsiliasi + pasang stop).
let liveTickJalan = false;
export async function liveCepat(): Promise<void> {
  if (!kunciApiTrade() || liveTickJalan) return;
  for (const lp of listOpenLivePositions()) {
    if (lp.sisa_bps <= 6500) continue; // 10 Sep 2026: Solana ikut (saldo lewat getTokenAccountsByOwner Helius)
    if (lp.varian === VARIAN_LIVE_TJ) continue; // TJ: tidak ada TP1 GMGN; beberapa beli level per posisi (exit oleh liveTj)
    if (lp.varian === VARIAN_LIVE_BDY) continue; // BDY: tidak ada TP GMGN (exit oleh bdy.ts)
    if (adaOrderJupiterTertunda(lp.id)) continue; // jual Jupiter sedang di jalan
    const from = walletPosisi(lp); // posisi Jupiter = wallet Jupiter
    if (!from) continue;
    const beli = getDb().prepare("SELECT token_amount FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' AND token_amount IS NOT NULL ORDER BY id LIMIT 1").get(lp.id) as { token_amount: string | number } | undefined;
    if (!beli?.token_amount) continue;
    let awal: bigint;
    try { awal = BigInt(String(beli.token_amount).split(".")[0] ?? "0"); } catch { continue; }
    if (awal <= 0n) continue;
    const saldo = await saldoToken(lp.chain as Chain, from, lp.token_address).catch(() => null);
    if (saldo === null) continue;
    if (saldo * 100n <= awal * 70n) {
      logger.info(`liveCepat: saldo ${lp.symbol ?? "?"} turun ke ${((Number(saldo) / Number(awal)) * 100).toFixed(0)}% dari beli → TP1 terisi, liveTick segera`);
      await liveTick();
      return;
    }
  }
}
export async function liveTick(): Promise<void> {
  if (liveTickJalan) return;
  liveTickJalan = true;
  try { await liveTickInti(); } finally { liveTickJalan = false; }
}
async function liveTickInti(): Promise<void> {
  const t = getConfig().gmgnTrade;
  if (!kunciApiTrade()) return;
  // 0a) Order pengaman GMGN yang sudah mengeksekusi di server → tutup posisi live sesuai saldo on-chain
  await cekPengamanServer();
  // 0) Beli yang "DIKIRIM" tanpa order_id > 3 menit (proses mati/restart saat menunggu 429):
  //    cek saldo token on-chain lewat RPC — ada saldo → buat posisi live; nihil → GAGAL_TERPUTUS.
  for (const tr of listLiveTrades(50)) {
    if (tr.status !== "DIKIRIM" || tr.order_id || Date.now() - tr.ts < 3 * 60_000) continue;
    const chain = tr.chain as Chain;
    const wallet = walletUntuk(chain);
    const saldo = wallet ? await saldoToken(chain, wallet, tr.token_address) : null; // 10 Sep 2026: Solana ikut
    // TJ (25 Sep 2026): beli level tambahan yang terputus pada token yang SUDAH punya posisi TJ — saldo wallet sudah memuat level
    // sebelumnya, jadi jumlah token beli ini tidak bisa dipisahkan → TIDAK dianggap gagal; pemilik diminta mengecek manual.
    // BDY (26 Sep 2026): Entry 2 menambah ke posisi Entry 1 — perlakuan sama.
    const varianTambah = /^(TJ|BDY):/.exec(tr.reason ?? "")?.[1] ?? null;
    if (tr.side === "BUY" && saldo !== null && saldo > 0n && varianTambah && listOpenLivePositions().some((l) => l.varian === varianTambah && l.chain === chain && l.token_address.toLowerCase() === tr.token_address.toLowerCase())) {
      updateLiveTrade(tr.id, { status: "TIDAK_PASTI_TERPUTUS" });
      notify(`🔴 LIVE ${varianTambah} $${tr.symbol ?? "?"}: beli level tambahan $${(tr.usd ?? 0).toFixed(2)} terputus sebelum hasilnya tercatat — saldo on-chain tidak bisa memisahkannya dari level sebelumnya. Cek wallet manual (posisi ${varianTambah} tetap dijaga; modal beli ini BELUM dibukukan).`);
      continue;
    }
    if (tr.side === "BUY" && saldo !== null && saldo > 0n && !listOpenLivePositions().some((l) => l.token_address.toLowerCase() === tr.token_address.toLowerCase())) {
      const lp = insertLivePosition({ positionId: tr.position_id, chain, tokenAddress: tr.token_address, symbol: tr.symbol, varian: tr.reason?.split(":")[0] ?? null, usdIn: tr.usd ?? 0, nativeIn: tr.native_amount ?? 0, catatan: "dipulihkan dari saldo on-chain (order terputus restart)" });
      updateLiveTrade(tr.id, { status: "SUKSES", livePositionId: lp.id, tokenAmount: saldo.toString() });
      notify(`♻️ LIVE #${lp.id} $${tr.symbol ?? "?"}: beli yang terputus ternyata masuk (saldo on-chain ada) — posisi live dipulihkan & dijaga.`);
    } else {
      updateLiveTrade(tr.id, { status: saldo === null ? "TIDAK_PASTI_TERPUTUS" : "GAGAL_TERPUTUS" });
      if (saldo !== null) logger.warn(`LIVE trade #${tr.id} $${tr.symbol ?? "?"} ${tr.side}: terputus sebelum terkirim (saldo on-chain 0) → GAGAL_TERPUTUS`);
    }
  }
  // 1) Order yang statusnya belum pasti → tanya ulang (maks 6 kali, tiap ≥2 menit)
  for (const tr of listLiveTradesPending()) {
    if (Date.now() - tr.ts < 2 * 60_000 || !tr.order_id) continue;
    const kunciN = `live_recek_${tr.id}`;
    const n = Number(kvGet(kunciN) ?? 0);
    if (n >= 6) continue;
    kvSet(kunciN, String(n + 1));
    const res = await queryOrder(tr.order_id, tr.chain as Chain);
    if (!res.ok || !res.data) {
      // GMGN masih menolak: pakai saldo on-chain sebagai bukti untuk JUAL (saldo 0 = sudah terjual)
      if (tr.side === "SELL" && n >= 2) {
        const wallet = walletUntuk(tr.chain as Chain);
        const saldo = wallet ? await saldoToken(tr.chain as Chain, wallet, tr.token_address) : null; // 10 Sep 2026: Solana ikut
        if (saldo === 0n) updateLiveTrade(tr.id, { status: "SUKSES" });
      }
      continue;
    }
    const b = bacaStatus(res.data);
    if (/^(success|succeeded|successful|filled|completed?|confirmed|done|finished?|executed|landed)$/.test(b.st)) {
      updateLiveTrade(tr.id, { status: "SUKSES", txHash: b.txHash, rawJson: res.raw });
      if (tr.side === "SELL" && tr.usd === null) terapkanHasilJual(tr.id, tr.live_position_id, b.outAmount, tr.chain as Chain, b.gasUsd, b.priceUsd);
      else if (tr.side === "BUY" && tr.gas_usd === null) updateLiveTrade(tr.id, { gasUsd: b.gasUsd, priceUsd: b.priceUsd, tokenAmount: b.outAmount });
    } else if (/fail|error|revert|cancel|expired|reject|dropped/.test(b.st)) {
      updateLiveTrade(tr.id, { status: "GAGAL", txHash: b.txHash, rawJson: res.raw });
      if (tr.side === "BUY" && tr.live_position_id) {
        const lp = getLivePosition(tr.live_position_id);
        // TJ: posisi memuat beli level lain yang sukses → hanya modal beli yang gagal ini dikeluarkan, posisi TIDAK ditutup
        const belilain = lp && (lp.varian === VARIAN_LIVE_TJ || lp.varian === VARIAN_LIVE_BDY)
          ? getDb().prepare("SELECT 1 FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND id <> ? AND status IN ('SUKSES', 'TIDAK_PASTI', 'MENUNGGU') LIMIT 1").get(lp.id, tr.id)
          : undefined;
        if (lp && lp.status === "OPEN" && belilain) {
          kurangiModalLivePosition(lp.id, tr.usd ?? 0, tr.native_amount ?? 0);
          notify(`⚠️ LIVE #${lp.id} $${lp.symbol ?? "?"} (${lp.varian}): beli level tambahan $${(tr.usd ?? 0).toFixed(2)} ternyata GAGAL di jaringan — modalnya dikeluarkan dari posisi; level lain tetap dipegang.`);
        } else if (lp && lp.status === "OPEN") {
          closeLivePosition(lp.id, 0, "beli ternyata gagal di jaringan");
          notify(`⚠️ LIVE #${lp.id} $${lp.symbol ?? "?"}: beli ternyata GAGAL di jaringan — posisi live dihapus.`);
        }
      }
    }
  }
  // 2) Paper sudah tutup tapi live masih ada sisa (jual gagal/terlewat) → coba jual semua (maks 3×)
  for (const lp of listOpenLivePositions()) {
    if (!lp.position_id) continue;
    const pos = getPosition(lp.position_id);
    if (!pos || pos.status === "OPEN") continue;
    if (Date.now() - (pos.closed_at ?? 0) < 3 * 60_000) continue;
    const kunciN = `live_retry_${lp.id}`;
    const n = Number(kvGet(kunciN) ?? 0);
    if (n >= 3) continue;
    // UJI TANPA SL (6 Sep 2026, $ROI live #8): paper tutup karena Stop-loss → live TIDAK disusul; menyusul
    // sama saja SL yang telat 3 menit di harga apa pun (ROI dijual $0,57 di dasar −97%, lalu 6× naik
    // lagi). Live tetap dipegang order TP/trailing GMGN; bot hanya menjaga waktu (time stop rencana
    // paper) dan rug (likuiditas < 20% saat masuk, dua bacaan berturut).
    if (t.pengamanServer.tanpaSl && /^Stop-loss/i.test(pos.close_reason ?? "")) {
      const alasan = await alasanJagaLiveTanpaSl(lp, pos.id);
      if (!alasan) continue;
      kvSet(kunciN, String(n + 1));
      await serial(`pos:${lp.position_id}`, () => jualLive(lp, 1, alasan));
      continue;
    }
    kvSet(kunciN, String(n + 1));
    await serial(`pos:${lp.position_id}`, () => jualLive(lp, 1, `SUSUL paper #${lp.position_id} ${pos.status}`));
  }
  // 2b) Top-10 holder melonjak > N poin sejak masuk (7 Sep 2026, $豹拉 19% → 43% dalam 1 jam = umpan) → jual semua
  for (const lp of listOpenLivePositions()) {
    if (lp.varian === VARIAN_LIVE_TJ) continue; // TJ: exit HANYA aturan liveTj.ts (resistance + bag inti), bukan aturan umum ini
    if (lp.varian === VARIAN_LIVE_BDY) continue; // BDY: exit HANYA aturan pemilik di bdy.ts (tanpa SL lain)
    const masuk = Number(kvGet(`live_top10_masuk_${lp.id}`) ?? NaN);
    if (!Number.isFinite(masuk)) continue;
    let info: Awaited<ReturnType<typeof fetchTokenInfo>> = null;
    try { info = await fetchTokenInfo(lp.chain as Chain, lp.token_address, 50_000); } catch { continue; }
    const kini = (info?.top10Pct ?? 0) * 100;
    if (info && kini - masuk > t.top10NaikMaksPoin) {
      await serial(`pos:${lp.position_id ?? lp.id}`, () => jualLive(lp, 1, `TOP-10 naik ${masuk.toFixed(0)}%→${kini.toFixed(0)}% (umpan/konsentrasi)`));
    }
  }
  // 2c) Lantai setelah TP1 (+5% sejak 11 Sep 2026, RH & BSC) dan setelah TP2 (+12%, BSC): pelindung untuk sisa moonbag
  {
    const c = t.pengamanServer;
    const tahapan: TahapLantai[] = [
      { nama: "TP1", sisaMaksBps: 6500, chains: c.slDasarSetelahTp1Chains, lantaiPct: c.slDasarTp1LantaiPct },
      { nama: "TP2", sisaMaksBps: 3500, chains: c.slDasarSetelahTp2Chains, lantaiPct: c.slDasarLantaiPct },
    ];
    for (const lp of listOpenLivePositions()) for (const th of tahapan) {
      try { await pasangSlDasar(lp, th); } catch (err) { logger.warn({ err: String(err) }, `SL dasar ${th.nama} gagal`); }
    }
  }
  // 3) Jeda berakhir → kabari sekali
  const jeda = jedaSampai();
  if (t.aktif && jeda > 0 && Date.now() >= jeda && kvGet("live_jeda_lapor") !== String(jeda)) {
    kvSet("live_jeda_lapor", String(jeda));
    notify("▶️ Jeda LIVE berakhir — beli live berjalan lagi.");
  }
}
