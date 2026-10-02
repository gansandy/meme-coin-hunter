// NILAI DOMPET PER CHAIN — metode "BELI-SENDIRI-2" (3 Okt 2026).
// Perintah pemilik: wallet dinilai PER CHAIN; "token transfer masuk ga usah dihitung transaksi dia, dianggap tidak ada".
// Reviewer Astra menolak rumus proporsional agregat lama (f = beli ÷ (beli + transfer) dikali SELURUH jual) karena mengabaikan
// urutan waktu: transfer masuk SESUDAH jual ikut "memotong" untung jual yang sudah terjadi. Metode ini:
//   • token BERSIH (beli > 0, transfer masuk = 0): angka history_* GMGN wallet_holdings + biaya rata-rata seumur token. Total
//     (terealisasi + belum) tepat; PEMBAGIAN terealisasi vs belum bisa bergeser bila ada beli sesudah jual (biaya rata-rata seumur,
//     bukan basis berjalan GMGN) — diterima di versi ini. Persediaan tak berlabel (jual + transfer keluar + saldo > beli, +2 %
//     toleransi; contoh Quanterty: SOL dibeli 19,7 rb unit, dijual 1,98 jt unit) atau unit hilang (beli − jual − transfer keluar
//     − saldo > 2 %, mis. rug di-burn) → TAK_LENGKAP, tidak dinilai, biayanya tercatat (cakupan.unitTakTerlacak) & ikut bobot
//     "tak dinilai". Biaya/pendapatan kosong padahal unit ada → TAK_LENGKAP (tidak pernah jadi 0).
//   • token CAMPURAN DEBU (transfer masuk ≤ 2 % unit masuk): dinilai seperti bersih; unit transfer ikut persediaan sehingga
//     galat atribusinya ≤ 2 % (ANSEM/CATE/CARDS/PENGU: debu transfer membuat token besar jatuh ke "campuran").
//   • token CAMPURAN (beli > 0 dan transfer masuk > 0): kejadian wallet_activity diurutkan waktu, dua persediaan (sendiri / asing).
//     KEBIJAKAN ATRIBUSI = "proporsional menurut persediaan saat kejadian": tiap jual/transfer keluar dibagi menurut porsi unit
//     sendiri vs asing PADA SAAT ITU (bukan agregat seumur token). Seri timestamp sama: perolehan (beli, transfer masuk) dulu,
//     baru pelepasan — jual lalu beli di detik yang sama ikut terbalik (dampak kecil, dicatat). Sebelum dinilai, kejadian WAJIB
//     cocok dengan total history_* holdings (unit & jumlah per tipe, USD beli/jual, saldo akhir) — tidak cocok = kejadian tidak
//     lengkap/salah satuan → TAK_LENGKAP. Jual melebihi persediaan terlacak → TAK_LENGKAP. USD kejadian kosong → token_amount ×
//     price_usd, tetap kosong → TAK_LENGKAP.
//   • token TRANSFER SAJA: dianggap tidak ada (hanya dihitung di cakupan). Token transfer saja yang disembunyikan GMGN
//     (hide_airdrop=true) tidak terlihat sama sekali.
//   • Transfer keluar unit SENDIRI: biayanya dikeluarkan dari sampel (modal berkurang), BUKAN rugi; dicatat di cakupan.
//   • Nilai yang tidak diketahui = null, TIDAK PERNAH 0 (harga hilang → belum terealisasi null; tak satu token dinilai → modal &
//     terealisasi null).
//   • Token yang tidak bisa dinilai TIDAK boleh diam-diam membalik vonis: bobotnya (|realized|+|unrealized| GMGN, atau biaya unit
//     tak terlacak bila lebih besar) dibanding Σ|hasil| token yang dinilai; > PORSI_TAK_DINILAI_MAKS_USULAN → DATA_KURANG.
// Data: GMGN OpenAPI bertanda tangan GET /v1/user/wallet_holdings (tx30d → token aktif 30 hari, angka history_* seumur token) dan
// GET /v1/user/wallet_activity (X-APIKEY) untuk token campuran yang material. Pembatas: satu antrean modul (≥ JEDA_MS antar
// panggilan) + token bucket host bersama + ban host bersama (util/http.ts) — 2 Okt skrip 1,2 dtk/panggilan + bot memicu
// RATE_LIMIT_BANNED. Galat sementara di tengah wallet (5xx, timeout, 401/403, bentuk respons salah) → wallet gagal UTUH, hasil
// lama tetap. Job `nilai-dompet-chain` (index.ts, jobAman, 120 dtk; config nilaiDompet {aktif, jedaMs} — jeda bawaan 10 dtk per
// panggilan, satu wallet besar bisa butuh beberapa menit). Kejadian satu token = 3 panggilan: beli+jual sekaligus (tanpa parameter
// `type`, API mengembalikan buy & sell), transferIn, transferOut.
// PEMBACA: penilaianDompet(chain, wallet) = SATU sumber kualitas wallet per chain untuk Telegram, /cek, tab Wallet (walletBagus.ts,
// penilaiWalletTelegram.ts). "Bagus" = vonis UNTUNG yang belum kedaluwarsa; hasil satu chain TIDAK berlaku di chain lain.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { antreHost, daftarBanHost, isHostBanned } from "../util/http.js";
import { dataGmgnDitahan } from "../util/jalurLive.js";
import { catatKejadianGmgn } from "../util/kejadianGmgn.js";
import { getConfig } from "../config.js";

export const METODE_VERSI = "BELI-SENDIRI-2" as const;
export const KEBIJAKAN_ATRIBUSI = "proporsional menurut persediaan saat kejadian";
export const KEBIJAKAN_SERI = "timestamp sama: beli & transfer masuk sebelum jual & transfer keluar";
export const HOST_GMGN = "openapi.gmgn.ai";
export const JALUR_HOLDINGS = "/v1/user/wallet_holdings";
export const JALUR_AKTIVITAS = "/v1/user/wallet_activity";

/** Jeda minimal antar panggilan GMGN modul ini (satu antrean global). Bawaan; config nilaiDompet.jedaMs menimpanya. */
export const JEDA_MS = 10_000;
/** Batas halaman holdings (50 token/halaman); terpotong → lengkapHalaman=false → DATA_KURANG. */
export const MAKS_HALAMAN_HOLDINGS = 40;
/** Batas halaman wallet_activity per tipe per token (100/halaman); terpotong → token "campuranTidakDiambil". */
export const MAKS_HALAMAN_KEJADIAN = 20;
/** Token campuran diambil kejadiannya hanya bila |realized_profit| + |unrealized_profit| GMGN ≥ ini. */
export const AMBANG_MATERIAL_USD = 500;
/** Paling banyak token campuran material yang diambil kejadiannya per wallet (terbesar dulu) — batas durasi tick
 *  (3 permintaan × ≥ 1 halaman × 10 dtk ≈ 30 dtk per token). Sisanya "campuranTidakDiambil" (ikut bobot tak dinilai). */
export const MAKS_TOKEN_CAMPURAN = 12;
/** 429 tanpa reset_at: paling banyak percobaan per panggilan (jeda 2^n menit + jitter di antaranya). */
export const MAKS_COBA_429 = 3;
/** Sesudah MAKS_COBA_429 kali 429 tanpa reset_at: seluruh modul diam selama ini (bukan hanya wallet itu). */
export const TAHAN_MODUL_429_MS = 15 * 60_000;
/** Toleransi unit (pembulatan; jual vs persediaan, rekonsiliasi kejadian vs holdings, unit hilang, debu transfer). */
export const TOLERANSI_UNIT = 0.02;
/** Toleransi USD rekonsiliasi kejadian vs holdings (pembulatan harga per kejadian). */
export const TOLERANSI_USD = 0.05;
/** Sisa persediaan ≤ EPS_SISA × persediaan terbesar = 0 (sisa pecahan floating bukan "masih dipegang"). */
export const EPS_SISA = 1e-9;
/** USULAN, BELUM TERVALIDASI: minimal token terjual (dinilai) sebelum vonis selain DATA_KURANG. */
export const MIN_TOKEN_TERJUAL_USULAN = 10;
/** USULAN, BELUM TERVALIDASI: bobot token tak dinilai > porsi ini × Σ|hasil| token dinilai → DATA_KURANG. */
export const PORSI_TAK_DINILAI_MAKS_USULAN = 0.25;
export const SEGAR_MS = 24 * 3_600_000;        // segarkan tiap 24 jam
export const GAGAL_ULANG_MS = 3_600_000;       // wallet gagal dicoba lagi paling cepat 1 jam kemudian
export const KEDALUWARSA_MS = 2 * SEGAR_MS;    // kontrak > 48 jam = kedaluwarsa (terlihat di vonisDompetChain)
/** Batas watchdog tick `nilai-dompet-chain` (index.ts registerJob batasMs). Anggaran panggilan per wallet diturunkan dari sini supaya
 *  satu wallet besar SELALU selesai dengan kontrak sebelum watchdog membatalkan tick (dulu wallet itu macet di depan antrean selamanya). */
export const BATAS_TICK_MS = 20 * 60_000;
/** Bagian batas tick yang boleh dipakai satu wallet (sisanya cadangan simpan & jaringan lambat). */
export const PORSI_ANGGARAN_TICK = 0.8;
/** Perkiraan lama satu panggilan GMGN di luar jeda (latensi jaringan) untuk menghitung anggaran panggilan. */
const LATENSI_PANGGIL_MS = 3_000;
const HARI_MS = 86_400_000;

export const CHAIN_DIDUKUNG = ["solana", "bsc", "robinhood"] as const;
export type ChainNilai = (typeof CHAIN_DIDUKUNG)[number];
const CHAIN_API: Record<ChainNilai, string> = { solana: "sol", bsc: "bsc", robinhood: "robinhood" };

/** "sol"/"solana" → "solana"; chain tak didukung → null. */
export function chainInternal(c: string | null | undefined): ChainNilai | null {
  const s = String(c ?? "").trim().toLowerCase();
  const x = s === "sol" ? "solana" : s;
  return (CHAIN_DIDUKUNG as readonly string[]).includes(x) ? (x as ChainNilai) : null;
}
export const chainApi = (c: ChainNilai): string => CHAIN_API[c];
/** EVM huruf kecil, Solana apa adanya. */
export const normWallet = (chain: string, w: string): string => (chainInternal(chain) === "solana" ? w.trim() : w.trim().toLowerCase());

// ---------------------------------------------------------------------------------------------------------------------
// Bentuk data GMGN (angka berupa string)
// ---------------------------------------------------------------------------------------------------------------------
export interface TokenHoldings {
  balance?: string | number | null; usd_value?: string | number | null;
  history_bought_amount?: string | number | null; history_bought_cost?: string | number | null; history_bought_fee?: string | number | null;
  history_transfer_in_amount?: string | number | null; history_transfer_in_cost?: string | number | null;
  history_sold_amount?: string | number | null; history_sold_income?: string | number | null; history_sold_fee?: string | number | null;
  history_transfer_out_amount?: string | number | null;
  history_total_buys?: string | number | null; history_total_sells?: string | number | null;
  history_total_transfer_ins?: string | number | null; history_total_transfer_outs?: string | number | null;
  realized_profit?: string | number | null; unrealized_profit?: string | number | null;
  start_holding_at?: number | string | null; end_holding_at?: number | string | null; last_active_timestamp?: number | string | null;
  token?: { token_address?: string; symbol?: string; price?: string | number | null; decimals?: number } | null;
}

export type JenisKejadian = "buy" | "sell" | "transfer_in" | "transfer_out";
export interface Kejadian {
  timestamp: number;            // detik
  event_type: JenisKejadian;
  token_amount: number | string;
  cost_usd?: number | string | null; // beli = USD dibayar; jual = USD diterima
  /** cadangan bila cost_usd kosong: token_amount × price_usd */
  price_usd?: number | string | null;
  tx_hash?: string | null;
}

const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const n0 = (v: unknown): number => n(v) ?? 0;

// ---------------------------------------------------------------------------------------------------------------------
// A. FUNGSI MURNI
// ---------------------------------------------------------------------------------------------------------------------
export type KategoriToken = "bersih" | "campuran" | "transferSaja" | "kosong";

/** FUNGSI MURNI: kategori dari hitungan transaksi GMGN. */
export function kategoriToken(t: TokenHoldings): KategoriToken {
  const beli = n0(t.history_total_buys), tin = n0(t.history_total_transfer_ins);
  if (beli > 0 && tin === 0) return "bersih";
  if (beli > 0 && tin > 0) return "campuran";
  if (beli === 0 && tin > 0) return "transferSaja";
  return "kosong";
}

/** FUNGSI MURNI: token campuran yang transfer masuknya hanya debu (≤ TOLERANSI_UNIT unit masuk) → dinilai seperti bersih. */
export function campuranDebu(t: TokenHoldings): boolean {
  if (kategoriToken(t) !== "campuran") return false;
  const dibeli = n0(t.history_bought_amount), tin = n(t.history_transfer_in_amount);
  return dibeli > 0 && tin !== null && tin >= 0 && tin <= TOLERANSI_UNIT * (dibeli + tin);
}

/** |realized_profit| + |unrealized_profit| GMGN (ukuran materialitas / bobot token yang tidak dinilai). */
export const bobotGmgn = (t: TokenHoldings): number => Math.abs(n0(t.realized_profit)) + Math.abs(n0(t.unrealized_profit));

/** FUNGSI MURNI: token campuran perlu diambil kejadiannya? */
export function tokenMaterial(t: TokenHoldings): boolean {
  return bobotGmgn(t) >= AMBANG_MATERIAL_USD;
}

export interface HasilToken {
  status: "DINILAI" | "TAK_LENGKAP";
  /** biaya beli sendiri yang tetap di sampel (sudah dikurangi biaya unit sendiri yang ditransfer keluar) */
  modalUsd: number;
  terealisasiUsd: number;
  /** null = harga/nilai kini tidak diketahui (BUKAN 0) */
  belumUsd: number | null;
  /** ada unit SENDIRI yang terjual */
  terjual: boolean;
  /** biaya unit sendiri yang keluar lewat transfer (dikeluarkan dari sampel, bukan rugi) */
  biayaTransferKeluarUsd: number;
  alasan: string | null;
  /** TAK_LENGKAP karena unit beli tak terlacak / persediaan tak berlabel: biaya beli yang terdampak (untuk bobot & cakupan) */
  biayaTakTerlacakUsd?: number;
  /** DINILAI tetapi masih dipegang TANPA harga (belumUsd null): biaya unit sendiri yang masih dipegang. Ikut bobot "tak dinilai"
   *  supaya rugi belum terealisasi yang tak terbaca tidak diam-diam membuat vonis UNTUNG. */
  biayaSisaTanpaHargaUsd?: number;
}

const takLengkap = (alasan: string, biayaTakTerlacakUsd?: number): HasilToken => ({
  status: "TAK_LENGKAP", modalUsd: 0, terealisasiUsd: 0, belumUsd: null, terjual: false, biayaTransferKeluarUsd: 0, alasan,
  ...(biayaTakTerlacakUsd !== undefined ? { biayaTakTerlacakUsd } : {}),
});

/** FUNGSI MURNI: token beli-bersih (atau campuran debu), metode biaya rata-rata dari angka history_* GMGN.
 *  masuk = beli + transfer masuk (transfer hanya > 0 untuk campuran debu); porsiSendiri = beli ÷ masuk.
 *  terealisasi = (sold_income − sold_fee) × porsiSendiri − biaya × min(1, sold ÷ masuk);
 *  belum = usd_value × porsiSendiri − biaya × min(1, balance ÷ masuk). Untuk token bersih murni porsiSendiri = 1. */
export function nilaiTokenBersih(t: TokenHoldings): HasilToken {
  const dibeli = n0(t.history_bought_amount);
  if (!(dibeli > 0)) return takLengkap("jumlah beli 0/tidak ada");
  const tin = kategoriToken(t) === "campuran" ? Math.max(0, n0(t.history_transfer_in_amount)) : 0;
  if (tin > TOLERANSI_UNIT * (dibeli + tin)) return takLengkap(`transfer masuk ${tin} bukan debu — perlu kejadian berurutan`);
  const masuk = dibeli + tin;
  const porsiSendiri = dibeli / masuk;
  const biayaBeli = n(t.history_bought_cost);
  if (biayaBeli === null || !(biayaBeli > 0)) return takLengkap("biaya beli kosong/0 padahal unit dibeli ada");
  const biaya = biayaBeli + Math.max(0, n0(t.history_bought_fee));
  const dijual = Math.max(0, n0(t.history_sold_amount));
  const pendapatan = n(t.history_sold_income);
  if (dijual > 0 && pendapatan === null) return takLengkap("pendapatan jual kosong padahal unit dijual ada");
  const tout = Math.max(0, n0(t.history_transfer_out_amount));
  let saldo = Math.max(0, n0(t.balance));
  if (saldo <= EPS_SISA * masuk) saldo = 0; // debu floating bukan "masih dipegang"
  const keluarDanSisa = dijual + tout + saldo;
  if (keluarDanSisa > masuk * (1 + TOLERANSI_UNIT)) return takLengkap(`jual ${dijual} + transfer keluar ${tout} + saldo ${saldo} > masuk ${masuk}: persediaan tak berlabel`, biaya);
  const hilang = masuk - keluarDanSisa;
  if (hilang > TOLERANSI_UNIT * masuk) return takLengkap(`unit tak terlacak ${hilang} dari ${masuk} (bukan jual/transfer keluar/saldo; mis. burn)`, biaya * Math.min(1, hilang / masuk));
  const fJual = Math.min(1, dijual / masuk);
  const terealisasi = dijual > 0 ? ((pendapatan ?? 0) - Math.max(0, n0(t.history_sold_fee))) * porsiSendiri - biaya * fJual : 0;
  // transfer keluar unit sendiri: biayanya keluar dari sampel (bukan rugi)
  const fTout = Math.min(Math.max(0, 1 - fJual), tout / masuk);
  const biayaTout = biaya * fTout;
  let belum: number | null;
  if (saldo <= 0) belum = 0;
  else {
    const harga = n(t.token?.price);
    const nilaiKini = n(t.usd_value) ?? (harga !== null ? saldo * harga : null);
    belum = nilaiKini === null ? null : nilaiKini * porsiSendiri - biaya * Math.min(1, saldo / masuk);
  }
  const sisaTanpaHarga = belum === null ? { biayaSisaTanpaHargaUsd: biaya * Math.min(1, saldo / masuk) } : {};
  return { status: "DINILAI", modalUsd: biaya - biayaTout, terealisasiUsd: terealisasi, belumUsd: belum, terjual: dijual > 0, biayaTransferKeluarUsd: biayaTout, alasan: null, ...sisaTanpaHarga };
}

/** USD satu kejadian beli/jual: cost_usd > 0, atau token_amount × price_usd; tidak ada → null (BUKAN 0). */
function usdKejadian(k: Kejadian, q: number): number | null {
  const c = n(k.cost_usd);
  if (c !== null && c > 0) return c;
  const p = n(k.price_usd);
  if (p !== null && p > 0 && q > 0) return q * p;
  return null;
}

/** FUNGSI MURNI: kejadian token campuran WAJIB cocok dengan total history_* holdings sebelum dinilai (unit & jumlah per tipe,
 *  USD beli/jual, saldo akhir). Mendeteksi kejadian hilang (jendela histori API, tipe tak dikenal, halaman hilang) dan satuan
 *  salah (token_amount mentah tanpa desimal, arti cost_usd). Kembalikan null bila cocok, atau alasan tidak cocok. */
export function rekonsiliasiKejadian(t: TokenHoldings, kejadian: Kejadian[]): string | null {
  const j: Record<JenisKejadian, { q: number; usd: number; n: number; usdHilang: number }> = {
    buy: { q: 0, usd: 0, n: 0, usdHilang: 0 }, transfer_in: { q: 0, usd: 0, n: 0, usdHilang: 0 },
    sell: { q: 0, usd: 0, n: 0, usdHilang: 0 }, transfer_out: { q: 0, usd: 0, n: 0, usdHilang: 0 },
  };
  for (const k of kejadian) {
    const s = j[k.event_type];
    if (!s) return `tipe kejadian tak dikenal ${String(k.event_type)}`;
    const q = Math.max(0, n0(k.token_amount));
    s.q += q; s.n++;
    if (k.event_type === "buy" || k.event_type === "sell") {
      const u = usdKejadian(k, q);
      if (u === null) s.usdHilang++; else s.usd += u;
    }
  }
  const cocok = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;
  const unit: Array<[JenisKejadian, keyof TokenHoldings]> = [
    ["buy", "history_bought_amount"], ["transfer_in", "history_transfer_in_amount"], ["sell", "history_sold_amount"], ["transfer_out", "history_transfer_out_amount"],
  ];
  for (const [tp, f] of unit) {
    const h = n(t[f]);
    if (h === null) return `holdings tanpa ${String(f)}`;
    if (!cocok(j[tp].q, h, TOLERANSI_UNIT)) return `unit ${tp} kejadian ${j[tp].q} ≠ ${String(f)} ${h}`;
  }
  const jumlah: Array<[JenisKejadian, keyof TokenHoldings]> = [
    ["buy", "history_total_buys"], ["transfer_in", "history_total_transfer_ins"], ["sell", "history_total_sells"], ["transfer_out", "history_total_transfer_outs"],
  ];
  for (const [tp, f] of jumlah) {
    const h = n(t[f]);
    if (h === null) return `holdings tanpa ${String(f)}`;
    if (Math.abs(j[tp].n - h) > Math.floor(TOLERANSI_UNIT * h)) return `jumlah kejadian ${tp} ${j[tp].n} ≠ ${String(f)} ${h}`;
  }
  // USD: cost_usd bisa termasuk atau tidak termasuk fee (belum terverifikasi) → cocok dengan salah satu
  const biayaH = n(t.history_bought_cost), feeB = Math.max(0, n0(t.history_bought_fee));
  if (j.buy.usdHilang) return `${j.buy.usdHilang} kejadian beli tanpa USD`;
  if (biayaH === null) return "holdings tanpa history_bought_cost";
  if (!cocok(j.buy.usd, biayaH, TOLERANSI_USD) && !cocok(j.buy.usd, biayaH + feeB, TOLERANSI_USD)) return `USD beli kejadian ${j.buy.usd.toFixed(2)} ≠ history_bought_cost ${biayaH}`;
  if (j.sell.n > 0 || n0(t.history_sold_amount) > 0) {
    const hasilH = n(t.history_sold_income), feeJ = Math.max(0, n0(t.history_sold_fee));
    if (j.sell.usdHilang) return `${j.sell.usdHilang} kejadian jual tanpa USD`;
    if (hasilH === null) return "holdings tanpa history_sold_income";
    if (!cocok(j.sell.usd, hasilH, TOLERANSI_USD) && !cocok(j.sell.usd, hasilH - feeJ, TOLERANSI_USD) && !cocok(j.sell.usd, hasilH + feeJ, TOLERANSI_USD))
      return `USD jual kejadian ${j.sell.usd.toFixed(2)} ≠ history_sold_income ${hasilH}`;
  }
  const masuk = j.buy.q + j.transfer_in.q;
  const akhir = masuk - j.sell.q - j.transfer_out.q;
  const saldo = Math.max(0, n0(t.balance));
  if (Math.abs(akhir - saldo) > TOLERANSI_UNIT * masuk + 1e-9) return `persediaan akhir kejadian ${akhir} ≠ balance ${saldo}`;
  return null;
}

/** FUNGSI MURNI: token campuran dari kejadian berurutan. KEBIJAKAN ATRIBUSI: proporsional menurut persediaan saat kejadian.
 *  Dua persediaan: sendiri {qty, biaya} dan asing {qty}. Urut timestamp naik; seri sama = urutan masukan (sort stabil;
 *  ambilKejadian menyusun beli, transfer masuk, jual, transfer keluar — lihat KEBIJAKAN_SERI). USD beli/jual kosong →
 *  token_amount × price_usd, tetap kosong → TAK_LENGKAP (tidak pernah 0). Panggil rekonsiliasiKejadian lebih dulu. */
export function nilaiTokenCampuran(kejadian: Kejadian[], hargaKini: number | null): HasilToken & { sisaSendiri: { qty: number; biaya: number }; sisaAsing: number; kebijakan: string } {
  const urut = kejadian.map((k, i) => ({ k, i })).sort((a, b) => n0(a.k.timestamp) - n0(b.k.timestamp) || a.i - b.i).map((x) => x.k);
  const sendiri = { qty: 0, biaya: 0 };
  let asing = 0, terealisasi = 0, modal = 0, biayaTout = 0, terjual = false, maksPersediaan = 0;
  const gagal = (alasan: string) => ({ ...takLengkap(alasan), sisaSendiri: { ...sendiri }, sisaAsing: asing, kebijakan: KEBIJAKAN_ATRIBUSI });
  for (const k of urut) {
    const q = Math.max(0, n0(k.token_amount));
    if (!(q > 0)) continue;
    if (k.event_type === "buy") {
      const usd = usdKejadian(k, q);
      if (usd === null) return gagal(`USD kejadian beli hilang (tx ${k.tx_hash ?? "?"})`);
      sendiri.qty += q; sendiri.biaya += usd; modal += usd;
      maksPersediaan = Math.max(maksPersediaan, sendiri.qty + asing);
      continue;
    }
    if (k.event_type === "transfer_in") { asing += q; maksPersediaan = Math.max(maksPersediaan, sendiri.qty + asing); continue; }
    if (k.event_type !== "sell" && k.event_type !== "transfer_out") continue;
    const total = sendiri.qty + asing;
    if (q > total * (1 + TOLERANSI_UNIT) + 1e-9) return gagal(`${k.event_type} ${q} > persediaan terlacak ${total}: persediaan awal tak terlacak`);
    const qq = Math.min(q, total);
    const porsiSendiri = total > 0 ? sendiri.qty / total : 0;
    const qSendiri = qq * porsiSendiri;
    const biayaKeluar = sendiri.qty > 0 ? sendiri.biaya * (qSendiri / sendiri.qty) : 0;
    if (k.event_type === "sell") {
      const usd = usdKejadian(k, q);
      if (usd === null) return gagal(`USD kejadian jual hilang (tx ${k.tx_hash ?? "?"})`);
      const pendapatan = usd * (qSendiri / q);
      terealisasi += pendapatan - biayaKeluar;
      if (qSendiri > 0) terjual = true;
    } else {
      biayaTout += biayaKeluar; // transfer keluar: bagian sendiri keluar tanpa pendapatan, biaya dikeluarkan dari sampel
    }
    sendiri.qty = Math.max(0, sendiri.qty - qSendiri);
    asing = Math.max(0, asing - (qq - qSendiri));
    // sisa pecahan floating (mis. 1,4e-17) = 0
    if (sendiri.qty <= EPS_SISA * maksPersediaan) sendiri.qty = 0;
    if (asing <= EPS_SISA * maksPersediaan) asing = 0;
    sendiri.biaya = sendiri.qty > 0 ? Math.max(0, sendiri.biaya - biayaKeluar) : 0;
  }
  if (modal <= 0) return gagal("tidak ada kejadian beli");
  const belum = sendiri.qty <= 0 ? 0 : hargaKini === null ? null : sendiri.qty * hargaKini - sendiri.biaya;
  return {
    status: "DINILAI", modalUsd: modal - biayaTout, terealisasiUsd: terealisasi, belumUsd: belum, terjual, biayaTransferKeluarUsd: biayaTout, alasan: null,
    ...(belum === null ? { biayaSisaTanpaHargaUsd: sendiri.biaya } : {}),
    sisaSendiri: { ...sendiri }, sisaAsing: asing, kebijakan: KEBIJAKAN_ATRIBUSI,
  };
}

export type Vonis = "UNTUNG" | "UNTUNG_1_TOKEN" | "BELUM_JUAL_UNTUNG" | "RUGI" | "DATA_KURANG";

export interface TokenTakDinilai { simbol: string | null; token: string; kategori: KategoriToken; sebab: string; bobotUsd: number }

export interface KontrakBukti {
  metodeVersi: typeof METODE_VERSI;
  chain: string;
  wallet: string;
  fetchedAt: number;
  periode: string;
  lengkapHalaman: boolean;
  kebijakanAtribusi: string;
  kebijakanSeri: string;
  cakupan: {
    bersih: number; bersihTakLengkap: number;
    /** token campuran dengan transfer masuk ≤ 2 % unit, dinilai seperti bersih */
    campuranDebuSebagaiBersih: number;
    campuranDinilai: number; campuranTakLengkap: number; campuranTidakDiambil: number; campuranDiBawahAmbang: number;
    transferSajaTerlihat: number; kosong: number;
    transferKeluarSendiri: { nToken: number; biayaUsd: number };
    /** token beli yang unitnya hilang/tak berlabel → TAK_LENGKAP; biayaUsd = biaya beli terdampak */
    unitTakTerlacak: { nToken: number; biayaUsd: number };
    catatan: string;
  };
  /** null bila tak satu token pun dinilai (BUKAN 0) */
  modalUsd: number | null;
  terealisasiUsd: number | null;
  belumTerealisasiUsd: number | null;
  /** token dinilai yang masih dipegang tetapi tanpa harga (tidak ikut dijumlah di belumTerealisasiUsd) */
  belumTanpaHarga: number;
  nTokenDinilai: number;
  nTokenTerjual: number;
  menangPct: number | null;
  /** token terealisasi terbesar; null bila tak ada yang untung */
  terbesar: { simbol: string | null; token: string; usd: number } | null;
  porsiTerbesar: number | null;
  tanpaTerbaikUsd: number;
  /** tanpaTanggal = token dinilai dengan start_holding_at kosong/0 (tidak dihitung di n) */
  dibuka30h: { n: number; terealisasiUsd: number; tanpaTanggal: number };
  holdMedianJam: number | null;
  /** token yang TIDAK dinilai tapi bisa membalik vonis: bobot vs Σ|hasil| token dinilai */
  takDinilai: { bobotUsd: number; bobotDinilaiUsd: number; porsi: number | null; ambang: number; status: string; top: TokenTakDinilai[] };
  dataCukup: { ok: boolean; alasan: string[]; ambang: { minTokenTerjual: number; porsiTakDinilaiMaks: number; status: string } };
  vonis: Vonis;
  alasan: string[];
  /** pembanding: Σ realized_profit GMGN untuk token yang sama yang dinilai (bukan dipakai vonis) */
  realizedGmgnDinilaiUsd: number;
  rincianTop: Array<{ simbol: string | null; token: string; kategori: KategoriToken; terealisasiUsd: number; belumUsd: number | null; modalUsd: number }>;
}

export interface InputRingkas {
  chain: string; wallet: string; fetchedAt: number; lengkapHalaman: boolean;
  token: TokenHoldings[];
  /** kejadian token campuran yang BERHASIL diambil (kunci token_address apa adanya dari GMGN) */
  kejadian: Map<string, Kejadian[]>;
  /** sebab token campuran material tidak diambil (terpotong, bentuk kejadian tak sah, di luar batas) */
  sebabTakDiambil?: Map<string, string>;
}

function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

const bulat = (x: number) => Math.round(x * 100) / 100;
const usdS = (x: number) => `${x < 0 ? "−" : "+"}$${Math.abs(Math.round(x)).toLocaleString("id-ID")}`;

/** FUNGSI MURNI: ringkas satu wallet-chain → KONTRAK BUKTI. */
export function ringkasWallet(inp: InputRingkas): KontrakBukti {
  const cak: KontrakBukti["cakupan"] = {
    bersih: 0, bersihTakLengkap: 0, campuranDebuSebagaiBersih: 0, campuranDinilai: 0, campuranTakLengkap: 0, campuranTidakDiambil: 0, campuranDiBawahAmbang: 0,
    transferSajaTerlihat: 0, kosong: 0, transferKeluarSendiri: { nToken: 0, biayaUsd: 0 }, unitTakTerlacak: { nToken: 0, biayaUsd: 0 },
    catatan: "token transfer saja disembunyikan GMGN (hide_airdrop) tidak dihitung; token transfer saja yang terlihat dianggap tidak ada",
  };
  type Baris = { t: TokenHoldings; kat: KategoriToken; h: HasilToken };
  const dinilai: Baris[] = [];
  const tak: TokenTakDinilai[] = [];
  const catatTak = (t: TokenHoldings, kat: KategoriToken, sebab: string, biayaTakTerlacak = 0) =>
    tak.push({ simbol: t.token?.symbol ?? null, token: String(t.token?.token_address ?? ""), kategori: kat, sebab, bobotUsd: Math.max(bobotGmgn(t), biayaTakTerlacak) });
  for (const t of inp.token) {
    const kat = kategoriToken(t);
    if (kat === "transferSaja") { cak.transferSajaTerlihat++; continue; }
    if (kat === "kosong") { cak.kosong++; continue; }
    let h: HasilToken;
    if (kat === "bersih" || campuranDebu(t)) {
      h = nilaiTokenBersih(t);
      if (h.status !== "DINILAI") {
        cak.bersihTakLengkap++;
        if (h.biayaTakTerlacakUsd !== undefined) { cak.unitTakTerlacak.nToken++; cak.unitTakTerlacak.biayaUsd += h.biayaTakTerlacakUsd; }
        catatTak(t, kat, h.alasan ?? "tak lengkap", h.biayaTakTerlacakUsd ?? 0);
        continue;
      }
      if (kat === "bersih") cak.bersih++; else cak.campuranDebuSebagaiBersih++;
    } else {
      const addr = String(t.token?.token_address ?? "");
      const kj = inp.kejadian.get(addr);
      if (!kj) {
        cak.campuranTidakDiambil++;
        const material = tokenMaterial(t);
        if (!material) cak.campuranDiBawahAmbang++;
        catatTak(t, kat, inp.sebabTakDiambil?.get(addr) ?? (material ? "kejadian tidak diambil" : `di bawah ambang $${AMBANG_MATERIAL_USD}`));
        continue;
      }
      const tidakCocok = rekonsiliasiKejadian(t, kj);
      h = tidakCocok ? takLengkap(`kejadian ≠ holdings: ${tidakCocok}`) : nilaiTokenCampuran(kj, n(t.token?.price));
      if (h.status !== "DINILAI") { cak.campuranTakLengkap++; catatTak(t, kat, h.alasan ?? "tak lengkap"); continue; }
      cak.campuranDinilai++;
    }
    if (h.biayaTransferKeluarUsd > 0) { cak.transferKeluarSendiri.nToken++; cak.transferKeluarSendiri.biayaUsd += h.biayaTransferKeluarUsd; }
    dinilai.push({ t, kat, h });
  }
  cak.transferKeluarSendiri.biayaUsd = bulat(cak.transferKeluarSendiri.biayaUsd);
  cak.unitTakTerlacak.biayaUsd = bulat(cak.unitTakTerlacak.biayaUsd);

  const modal = dinilai.reduce((s, b) => s + b.h.modalUsd, 0);
  const terealisasi = dinilai.reduce((s, b) => s + b.h.terealisasiUsd, 0);
  const adaBelum = dinilai.filter((b) => b.h.belumUsd !== null);
  const belumTanpaHarga = dinilai.length - adaBelum.length;
  const belum = adaBelum.length ? adaBelum.reduce((s, b) => s + (b.h.belumUsd ?? 0), 0) : null;
  const terjual = dinilai.filter((b) => b.h.terjual);
  const menang = terjual.filter((b) => b.h.terealisasiUsd > 0).length;
  const top = [...terjual].sort((a, b) => b.h.terealisasiUsd - a.h.terealisasiUsd)[0];
  const topUntung = top && top.h.terealisasiUsd > 0 ? top : undefined;
  const terbesar = topUntung ? { simbol: topUntung.t.token?.symbol ?? null, token: String(topUntung.t.token?.token_address ?? ""), usd: bulat(topUntung.h.terealisasiUsd) } : null;
  const sumPositif = terjual.reduce((s, b) => s + Math.max(0, b.h.terealisasiUsd), 0);
  const porsiTerbesar = topUntung && sumPositif > 0 ? topUntung.h.terealisasiUsd / sumPositif : null;
  const tanpaTerbaik = terealisasi - (topUntung ? topUntung.h.terealisasiUsd : 0);
  const batas30 = inp.fetchedAt - 30 * HARI_MS;
  const tanpaTanggal = dinilai.filter((b) => !(n0(b.t.start_holding_at) > 0));
  const baru = dinilai.filter((b) => n0(b.t.start_holding_at) > 0 && n0(b.t.start_holding_at) * 1000 >= batas30);
  const hold = dinilai.filter((b) => n0(b.t.end_holding_at) > 0 && n0(b.t.start_holding_at) > 0 && n0(b.t.end_holding_at) >= n0(b.t.start_holding_at))
    .map((b) => (n0(b.t.end_holding_at) - n0(b.t.start_holding_at)) / 3600);

  // bobot token tak dinilai vs Σ|hasil| token dinilai — token yang tak bisa dinilai tidak boleh membalik vonis diam-diam
  // token dinilai yang masih dipegang TANPA harga: biaya sisanya ikut bobot tak dinilai (rugi belum terealisasi tak terbaca ≠ 0)
  const bobotTanpaHarga = dinilai.reduce((s, b) => s + (b.h.belumUsd === null ? b.h.biayaSisaTanpaHargaUsd ?? 0 : 0), 0);
  const bobotTak = tak.reduce((s, x) => s + x.bobotUsd, 0) + bobotTanpaHarga;
  const bobotDinilai = dinilai.reduce((s, b) => s + Math.abs(b.h.terealisasiUsd) + Math.abs(b.h.belumUsd ?? 0), 0);
  const porsiTak = bobotDinilai > 0 ? bobotTak / bobotDinilai : bobotTak > 0 ? null : 0;
  const takTerlaluBesar = bobotTak > 0 && (bobotDinilai <= 0 || bobotTak > PORSI_TAK_DINILAI_MAKS_USULAN * bobotDinilai);
  const topTak = [...tak].sort((a, b) => b.bobotUsd - a.bobotUsd).slice(0, 5).map((x) => ({ ...x, bobotUsd: bulat(x.bobotUsd) }));

  const alasanCukup: string[] = [];
  if (!inp.lengkapHalaman) alasanCukup.push(`halaman holdings terpotong (> ${MAKS_HALAMAN_HOLDINGS} halaman)`);
  if (terjual.length < MIN_TOKEN_TERJUAL_USULAN) alasanCukup.push(`token terjual dinilai ${terjual.length} < ${MIN_TOKEN_TERJUAL_USULAN} (ambang usulan)`);
  if (takTerlaluBesar) alasanCukup.push(`token tak dinilai berbobot $${Math.round(bobotTak).toLocaleString("id-ID")} > ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} % dari Σ|hasil| token dinilai $${Math.round(bobotDinilai).toLocaleString("id-ID")} (terbesar: ${[...topTak.slice(0, 3).map((x) => `${x.simbol ?? x.token.slice(0, 6)} — ${x.sebab}`), ...(bobotTanpaHarga > 0 ? [`biaya $${Math.round(bobotTanpaHarga).toLocaleString("id-ID")} token dipegang tanpa harga`] : [])].join("; ")})`);
  const dataCukup = { ok: alasanCukup.length === 0, alasan: alasanCukup, ambang: { minTokenTerjual: MIN_TOKEN_TERJUAL_USULAN, porsiTakDinilaiMaks: PORSI_TAK_DINILAI_MAKS_USULAN, status: "USULAN, belum tervalidasi" } };

  const total = terealisasi + (belum ?? 0);
  const alasan: string[] = [];
  let vonis: Vonis;
  if (!dataCukup.ok) { vonis = "DATA_KURANG"; alasan.push(...alasanCukup); }
  else if (terealisasi > 0 && total > 0 && tanpaTerbaik >= 0) { vonis = "UNTUNG"; alasan.push(`terealisasi ${usdS(terealisasi)}, tanpa token terbaik ${usdS(tanpaTerbaik)}`); }
  else if (terealisasi > 0 && total > 0) { vonis = "UNTUNG_1_TOKEN"; alasan.push(`untung ${usdS(terealisasi)} bergantung ${terbesar?.simbol ?? "?"} (${usdS(terbesar?.usd ?? 0)}); tanpa itu ${usdS(tanpaTerbaik)}`); }
  else if (terealisasi <= 0 && total > 0) { vonis = "BELUM_JUAL_UNTUNG"; alasan.push(`terealisasi ${usdS(terealisasi)}, belum terealisasi ${usdS(belum ?? 0)}`); }
  else { vonis = "RUGI"; alasan.push(`terealisasi ${usdS(terealisasi)}, total ${usdS(total)}`); }
  if (belumTanpaHarga) alasan.push(`${belumTanpaHarga} token dipegang tanpa harga (belum terealisasi tidak lengkap)`);
  if ((tak.length || bobotTanpaHarga > 0) && !takTerlaluBesar) alasan.push(`${tak.length} token tidak dinilai${bobotTanpaHarga > 0 ? ` + ${belumTanpaHarga} token dipegang tanpa harga` : ""}, bobot $${Math.round(bobotTak).toLocaleString("id-ID")} (≤ ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} % hasil dinilai)`);

  const adaNilai = dinilai.length > 0;
  return {
    metodeVersi: METODE_VERSI, chain: inp.chain, wallet: inp.wallet, fetchedAt: inp.fetchedAt,
    periode: "token aktif 30 hari (GMGN tx30d); histori penuh per token", lengkapHalaman: inp.lengkapHalaman,
    kebijakanAtribusi: KEBIJAKAN_ATRIBUSI, kebijakanSeri: KEBIJAKAN_SERI,
    cakupan: cak, modalUsd: adaNilai ? bulat(modal) : null, terealisasiUsd: adaNilai ? bulat(terealisasi) : null,
    belumTerealisasiUsd: belum === null ? null : bulat(belum), belumTanpaHarga,
    nTokenDinilai: dinilai.length, nTokenTerjual: terjual.length, menangPct: terjual.length ? (menang / terjual.length) * 100 : null,
    terbesar, porsiTerbesar, tanpaTerbaikUsd: bulat(tanpaTerbaik),
    dibuka30h: { n: baru.length, terealisasiUsd: bulat(baru.reduce((s, b) => s + b.h.terealisasiUsd, 0)), tanpaTanggal: tanpaTanggal.length },
    holdMedianJam: median(hold),
    takDinilai: { bobotUsd: bulat(bobotTak), bobotDinilaiUsd: bulat(bobotDinilai), porsi: porsiTak, ambang: PORSI_TAK_DINILAI_MAKS_USULAN, status: "USULAN, belum tervalidasi", top: topTak },
    dataCukup, vonis, alasan,
    realizedGmgnDinilaiUsd: bulat(dinilai.reduce((s, b) => s + n0(b.t.realized_profit), 0)),
    rincianTop: [...dinilai].sort((a, b) => Math.abs(b.h.terealisasiUsd) - Math.abs(a.h.terealisasiUsd)).slice(0, 5).map((b) => ({
      simbol: b.t.token?.symbol ?? null, token: String(b.t.token?.token_address ?? ""), kategori: b.kat,
      terealisasiUsd: bulat(b.h.terealisasiUsd), belumUsd: b.h.belumUsd === null ? null : bulat(b.h.belumUsd), modalUsd: bulat(b.h.modalUsd),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// B. PENGAMBIL DATA + PEMBATAS
// ---------------------------------------------------------------------------------------------------------------------
export interface PermintaanGmgn { jalur: string; bertandaTangan: boolean; query: Record<string, string | number> }
export interface JawabanGmgn { http: number; body: unknown }
/** Fetcher yang bisa disuntik (uji). Melempar = galat jaringan. */
export type FetcherGmgn = (req: PermintaanGmgn) => Promise<JawabanGmgn>;

/** Galat yang menghentikan TICK. jenis "ban"/"429" → wallet dicatat gagal; "ditahan"/"batal" → tidak menulis apa pun. */
export class HentiTick extends Error {
  constructor(msg: string, public readonly jenis: "ban" | "429" | "ditahan" | "batal" = "ban") { super(msg); this.name = "HentiTick"; }
}

/** Galat TETAP satu token campuran (kejadian terpotong / bentuk event tak sah): token itu "campuranTidakDiambil", wallet jalan terus.
 *  Galat lain (jaringan, 5xx, 401/403, code ≠ 0, bentuk respons) → wallet gagal UTUH. */
export class GagalKejadianTetap extends Error {
  constructor(msg: string) { super(msg); this.name = "GagalKejadianTetap"; }
}

/** Fetcher sungguhan: holdings lewat permintaan bertanda tangan (dagang/gmgnTrade), aktivitas lewat X-APIKEY (gmgnOpen). */
export const fetcherBawaan: FetcherGmgn = async (req) => {
  if (req.bertandaTangan) {
    const { permintaanTandaTangan } = await import("../dagang/gmgnTrade.js");
    const r = await permintaanTandaTangan("GET", req.jalur, req.query, null);
    if (r.http === 0) throw new Error(r.msg || "permintaan bertanda tangan gagal");
    let body: unknown = r.data !== null ? { code: r.code, data: r.data } : null;
    if (body === null) { try { body = JSON.parse(r.raw); } catch { body = { code: r.code, msg: r.msg }; } }
    return { http: r.http, body };
  }
  const { buildUrl, kunciOpenApi } = await import("../collectors/gmgnOpen.js");
  const key = kunciOpenApi();
  if (!key) throw new Error("kunci GMGN OpenAPI belum dipasang");
  const res = await fetch(buildUrl(req.jalur, req.query), { headers: { "X-APIKEY": key, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const teks = await res.text();
  let body: unknown = null;
  try { body = JSON.parse(teks); } catch { body = null; }
  return { http: res.status, body };
};

export interface OpsiAmbil {
  fetcher: FetcherGmgn;
  signal?: AbortSignal;
  jedaMs: number;
  tidur: (ms: number, signal?: AbortSignal) => Promise<void>;
  kini: () => number;
  /** antre token bucket host bersama util/http.ts (false di uji agar tidak menunggu) */
  bucket: boolean;
  /** Anggaran SATU wallet (diisi nilaiDompetChainTick; absen = tanpa batas): sisa panggilan & batas waktu (epoch ms o.kini). Habis →
   *  AnggaranHabis: holdings → lengkap=false (DATA_KURANG), kejadian → sisa token campuran "di luar anggaran" (bobot tak dinilai). */
  anggaran?: { sisa: number; sampaiMs: number };
}

/** Anggaran panggilan/waktu satu wallet habis (BUKAN galat jaringan): wallet tetap selesai dengan kontrak. */
export class AnggaranHabis extends Error {
  constructor(msg: string) { super(msg); this.name = "AnggaranHabis"; }
}

/** Anggaran panggilan satu wallet dari jeda: PORSI_ANGGARAN_TICK × batas tick ÷ (jeda + latensi), minimal 10. */
export function anggaranPanggilan(jedaMs: number, batasMs = BATAS_TICK_MS): number {
  return Math.max(10, Math.floor((PORSI_ANGGARAN_TICK * batasMs) / (Math.max(0, jedaMs) + LATENSI_PANGGIL_MS)));
}

const tidurBawaan = (ms: number, signal?: AbortSignal) => new Promise<void>((res) => {
  if (ms <= 0 || signal?.aborted) return res();
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true });
});

// satu antrean global modul: panggilan GMGN berurutan dengan jarak ≥ jedaMs
let rantai: Promise<unknown> = Promise.resolve();
let terakhirPanggilMs = 0;
/** 429 tanpa reset_at berulang → seluruh modul diam sampai waktu ini (epoch ms dari o.kini). */
let tahanModulSampai = 0;

/** UJI SAJA: kosongkan antrean modul & penahan modul. */
export function _setelUlangAntreanUntukUji(): void { rantai = Promise.resolve(); terakhirPanggilMs = 0; tahanModulSampai = 0; }

function cekBoleh(signal?: AbortSignal): void {
  if (signal?.aborted) throw new HentiTick("tick dibatalkan (watchdog)", "batal");
  if (isHostBanned(HOST_GMGN)) throw new HentiTick(`${HOST_GMGN} sedang di-ban (rate limit)`, "ban");
  if (dataGmgnDitahan()) throw new HentiTick(`${HOST_GMGN} ditahan: order live berjalan`, "ditahan");
}

/** Satu panggilan GMGN lewat antrean modul + pembatas. Kembalikan `data` (code 0) atau lempar. */
export async function panggilGmgn(req: PermintaanGmgn, o: OpsiAmbil): Promise<Record<string, unknown>> {
  const jalan = rantai.then(async () => {
    if (o.anggaran) {
      if (o.anggaran.sisa <= 0) throw new AnggaranHabis("anggaran panggilan wallet habis");
      if (o.kini() >= o.anggaran.sampaiMs) throw new AnggaranHabis("anggaran waktu wallet habis");
      o.anggaran.sisa--;
    }
    for (let coba = 0; ; coba++) {
      const tunggu = terakhirPanggilMs + o.jedaMs - o.kini();
      if (tunggu > 0) await o.tidur(tunggu, o.signal);
      cekBoleh(o.signal);
      if (o.bucket) await antreHost(HOST_GMGN);
      cekBoleh(o.signal);
      let r: JawabanGmgn;
      try { r = await o.fetcher(req); } finally { terakhirPanggilMs = o.kini(); }
      const body = (r.body && typeof r.body === "object" ? r.body : {}) as { code?: unknown; data?: unknown; msg?: unknown; message?: unknown; error?: unknown; reset_at?: unknown };
      const reset = n(body.reset_at);
      const gagalBadan = r.http < 200 || r.http >= 300 || n(body.code) !== 0;
      // ban dikenali dari HTTP 429, badan code 429 (HTTP 200), error RATE_LIMIT*, atau reset_at pada respons gagal
      const tandaBan = r.http === 429 || n(body.code) === 429 || /RATE_LIMIT/i.test(String(body.error ?? body.msg ?? body.message ?? "")) || (reset !== null && gagalBadan);
      if (tandaBan) {
        if (reset !== null && reset > 0) {
          // ban dengan waktu reset → daftarkan ke pemutus host bersama (SELURUH bot mundur; dijepit ≤ 60 mnt), berhenti total
          const sampai = daftarBanHost(HOST_GMGN, reset * 1000 + 5000, req.jalur, String(body.error ?? "429"));
          if (sampai > 0) throw new HentiTick(`429 ${String(body.error ?? "")} — ${HOST_GMGN} di-ban sampai ${new Date(sampai).toISOString()}`, "ban");
          // reset_at sudah lewat → perlakukan seperti 429 tanpa reset_at
        }
        if (coba + 1 >= MAKS_COBA_429) {
          tahanModulSampai = o.kini() + TAHAN_MODUL_429_MS;
          throw new HentiTick(`429 tanpa reset_at ${MAKS_COBA_429}× berturut-turut — modul diam ${TAHAN_MODUL_429_MS / 60_000} mnt`, "429");
        }
        const jeda = 2 ** coba * 60_000 + Math.random() * 15_000; // 2^n menit + jitter, tidak serentak, tanpa rotasi kunci/IP
        logger.warn({ jalur: req.jalur, coba: coba + 1 }, `nilai-dompet-chain: 429 tanpa reset_at, mundur ${Math.round(jeda / 1000)} dtk`);
        await o.tidur(jeda, o.signal);
        continue;
      }
      if (r.http === 401 || r.http === 403) catatKejadianGmgn({ pada: Date.now(), jenis: r.http === 401 ? "401" : "403", host: HOST_GMGN, jalur: req.jalur, sampai: null });
      if (r.http < 200 || r.http >= 300) throw new Error(`HTTP ${r.http} ${req.jalur}: ${String(body.msg ?? body.message ?? body.error ?? "").slice(0, 120)}`);
      if (n(body.code) !== 0) throw new Error(`GMGN code ${String(body.code)} ${req.jalur}: ${String(body.msg ?? body.message ?? "").slice(0, 120)}`);
      if (!body.data || typeof body.data !== "object") throw new Error(`bentuk respons ${req.jalur}: data kosong`);
      return body.data as Record<string, unknown>;
    }
  });
  rantai = jalan.catch(() => undefined);
  return jalan;
}

const kursorBerikut = (d: Record<string, unknown>): string => (typeof d.next === "string" ? d.next : d.next ? String(d.next) : "");

/** Holdings dipaginasi sampai `next` kosong (≤ MAKS_HALAMAN_HOLDINGS). Gagal di halaman mana pun → lempar (wallet gagal utuh).
 *  `list` bukan array → lempar (bukan dianggap holdings kosong). */
export async function ambilHoldings(chain: ChainNilai, wallet: string, o: OpsiAmbil): Promise<{ token: TokenHoldings[]; lengkap: boolean; halaman: number }> {
  const out: TokenHoldings[] = [];
  const sudah = new Set<string>();
  let cursor = "", halaman = 0;
  for (;;) {
    if (halaman >= MAKS_HALAMAN_HOLDINGS) return { token: out, lengkap: false, halaman };
    const query: Record<string, string | number> = {
      chain: chainApi(chain), wallet_address: wallet, limit: 50, order_by: "last_active_timestamp", direction: "desc",
      hide_airdrop: "true", tx30d: "true", sellout: "true", showsmall: "true",
    };
    if (cursor) query.cursor = cursor;
    let d: Record<string, unknown>;
    try { d = await panggilGmgn({ jalur: JALUR_HOLDINGS, bertandaTangan: true, query }, o); }
    catch (err) { if (err instanceof AnggaranHabis) return { token: out, lengkap: false, halaman }; throw err; }
    halaman++;
    if (!Array.isArray(d.list)) throw new Error(`bentuk respons ${JALUR_HOLDINGS}: list bukan array (halaman ${halaman})`);
    const list = d.list as TokenHoldings[];
    for (const t of list) {
      const k = String(t.token?.token_address ?? "");
      if (k && sudah.has(k)) continue; // tumpang tindih kursor
      if (k) sudah.add(k);
      out.push(t);
    }
    cursor = kursorBerikut(d);
    if (!cursor || !list.length) return { token: out, lengkap: true, halaman };
  }
}

/** Permintaan kejadian per token: beli+jual dalam SATU permintaan tanpa `type` (API mengembalikan buy & sell), lalu transferIn &
 *  transferOut → 3 permintaan per token (dulu 4). `jenis` = event_type yang sah untuk permintaan itu. */
const PERMINTAAN_KEJADIAN: Array<{ type: string | null; label: string; jenis: JenisKejadian[] }> = [
  { type: null, label: "buy+sell", jenis: ["buy", "sell"] }, { type: "transferIn", label: "transferIn", jenis: ["transfer_in"] }, { type: "transferOut", label: "transferOut", jenis: ["transfer_out"] },
];
/** Urutan pemutus seri timestamp (KEBIJAKAN_SERI): perolehan dulu, baru pelepasan (hindari TAK_LENGKAP palsu pada blok yang sama). */
const PERINGKAT_SERI: Record<JenisKejadian, number> = { buy: 0, transfer_in: 1, sell: 2, transfer_out: 3 };
/** Ejaan event_type yang dikenali → jenis baku. */
const EJAAN_JENIS: Record<string, JenisKejadian> = {
  buy: "buy", sell: "sell", transfer_in: "transfer_in", transferin: "transfer_in", transfer_out: "transfer_out", transferout: "transfer_out",
};

/** Kejadian satu token (3 permintaan, dipaginasi lewat cursor = data.next). Terpotong / event_type tak dikenal / tak sesuai permintaan →
 *  GagalKejadianTetap (token tak dinilai). `activities` bukan array → Error biasa (wallet gagal utuh). Hasil diurutkan stabil menurut
 *  jenis (beli, transfer masuk, jual, transfer keluar) — nilaiTokenCampuran mengurutkan timestamp dengan urutan masukan sebagai pemutus seri. */
export async function ambilKejadian(chain: ChainNilai, wallet: string, token: string, o: OpsiAmbil): Promise<Kejadian[]> {
  const out: Kejadian[] = [];
  const sudah = new Set<string>();
  for (const tp of PERMINTAAN_KEJADIAN) {
    let cursor = "", halaman = 0;
    for (;;) {
      if (halaman >= MAKS_HALAMAN_KEJADIAN) throw new GagalKejadianTetap(`kejadian ${tp.label} terpotong (> ${MAKS_HALAMAN_KEJADIAN} halaman)`);
      const query: Record<string, string | number> = { chain: chainApi(chain), wallet_address: wallet, token_address: token, limit: 100 };
      if (tp.type) query.type = tp.type;
      if (cursor) query.cursor = cursor;
      const d = await panggilGmgn({ jalur: JALUR_AKTIVITAS, bertandaTangan: false, query }, o);
      halaman++;
      if (!Array.isArray(d.activities)) throw new Error(`bentuk respons ${JALUR_AKTIVITAS}: activities bukan array (${tp.label} halaman ${halaman})`);
      const list = d.activities as Array<Record<string, unknown>>;
      for (const a of list) {
        const mentah = a.event_type === undefined || a.event_type === null ? null : String(a.event_type);
        // tanpa event_type: hanya bisa disimpulkan bila permintaan itu satu jenis (transferIn/transferOut)
        const jenis = mentah === null ? (tp.jenis.length === 1 ? tp.jenis[0] : undefined) : EJAAN_JENIS[mentah.trim().toLowerCase()];
        // API mengabaikan `type` / ejaan baru / transfer di permintaan beli+jual → jangan dibuang diam-diam (atribusi membengkak)
        if (!jenis || !tp.jenis.includes(jenis)) throw new GagalKejadianTetap(`event_type "${mentah}" pada permintaan ${tp.label}`);
        const k: Kejadian = { timestamp: n0(a.timestamp), event_type: jenis, token_amount: n0(a.token_amount), cost_usd: n(a.cost_usd), price_usd: n(a.price_usd), tx_hash: a.tx_hash ? String(a.tx_hash) : null };
        const kunci = `${k.tx_hash ?? ""}|${k.event_type}|${k.token_amount}|${k.timestamp}`;
        if (sudah.has(kunci)) continue;
        sudah.add(kunci);
        out.push(k);
      }
      cursor = kursorBerikut(d);
      if (!cursor || !list.length) break;
    }
  }
  return out.map((k, i) => ({ k, i })).sort((x, y) => PERINGKAT_SERI[x.k.event_type] - PERINGKAT_SERI[y.k.event_type] || x.i - y.i).map((x) => x.k);
}

/** Ambil & ringkas satu wallet-chain. Melempar bila holdings/kejadian gagal sementara atau tick harus berhenti (wallet gagal UTUH,
 *  hasil lama tetap). Hanya galat TETAP satu token (GagalKejadianTetap) yang membuat token itu "campuranTidakDiambil". */
export async function nilaiSatuWallet(chain: ChainNilai, wallet: string, o: OpsiAmbil): Promise<KontrakBukti> {
  const fetchedAt = o.kini();
  const h = await ambilHoldings(chain, wallet, o);
  const semuaMaterial = h.token.filter((t) => kategoriToken(t) === "campuran" && !campuranDebu(t) && tokenMaterial(t) && t.token?.token_address)
    .sort((a, b) => bobotGmgn(b) - bobotGmgn(a));
  const kejadian = new Map<string, Kejadian[]>();
  const sebabTakDiambil = new Map<string, string>();
  for (const t of semuaMaterial.slice(MAKS_TOKEN_CAMPURAN)) sebabTakDiambil.set(String(t.token!.token_address), `di luar batas ${MAKS_TOKEN_CAMPURAN} token campuran per wallet`);
  let habis: string | null = null;
  for (const t of semuaMaterial.slice(0, MAKS_TOKEN_CAMPURAN)) {
    const addr = String(t.token!.token_address);
    if (habis) { sebabTakDiambil.set(addr, `di luar anggaran panggilan wallet (${habis})`); continue; }
    try { kejadian.set(addr, await ambilKejadian(chain, wallet, addr, o)); }
    catch (err) {
      if (err instanceof AnggaranHabis) {
        habis = err.message;
        sebabTakDiambil.set(addr, `di luar anggaran panggilan wallet (${habis})`);
        logger.warn(`nilai-dompet-chain: ${chain} ${wallet} — ${habis}; sisa token campuran tidak diambil (ikut bobot tak dinilai)`);
        continue;
      }
      if (!(err instanceof GagalKejadianTetap)) throw err; // galat sementara → wallet gagal utuh
      sebabTakDiambil.set(addr, err.message);
      logger.warn(`nilai-dompet-chain: kejadian ${chain} ${wallet} ${addr} tidak dinilai — ${err.message.slice(0, 100)}`);
    }
  }
  return ringkasWallet({ chain, wallet, fetchedAt, lengkapHalaman: h.lengkap, token: h.token, kejadian, sebabTakDiambil });
}

// ---------------------------------------------------------------------------------------------------------------------
// C/D. PENYIMPANAN, KANDIDAT, JOB, BACA
// ---------------------------------------------------------------------------------------------------------------------
interface BarisNilai { chain: string; wallet: string; fetched_at: number | null; kontrak_json: string | null; gagal_terakhir: string | null; gagal_pada: number | null }

function kvJson<T>(db: Database.Database, kunci: string, cadangan: T): T {
  try {
    const r = db.prepare("SELECT value v FROM kv WHERE key = ?").get(kunci) as { v: string } | undefined;
    return r ? (JSON.parse(r.v) as T) : cadangan;
  } catch { return cadangan; }
}
const daftarKv = (v: unknown): Array<{ chain?: string; wallet?: string }> =>
  (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Record<string, unknown>) : []).filter((x): x is { chain?: string; wallet?: string } => !!x && typeof x === "object");

/** Kandidat wallet-chain, urutan = prioritas antre untuk wallet yang belum pernah dinilai (sort stabil di antreDompetChain):
 *  kv dompet_pilihan ∪ config dompetPilihan.wallets (keduanya `prioritas`) ∪ kv dompet_roster ∪ fomo_wallet "dipercaya" milik handle kv trader_inti/trader_kelas ∪ fomo_wallet "dipercaya"
 *  lainnya (3 Okt 2026: vonis handle BAGUS di kartu Telegram kini hanya dari wallet UNTUNG per chain, jadi semua wallet KOL dipercaya
 *  perlu dinilai) ∪ dompet_skor INSIDER/ALPHA & pembeli-dasar ≥ 2 runner (gerbang 🧬 / jalur cepat, 3 Okt). Tingkat "cocok" (cocok ukuran —
 *  belum pasti) TIDAK dinilai: tak ada konsumen yang memakainya, hemat kuota GMGN. */
export function kandidatDompetChain(db: Database.Database = getDb()): Array<{ chain: ChainNilai; wallet: string; prioritas?: boolean }> {
  const out = new Map<string, { chain: ChainNilai; wallet: string; prioritas?: boolean }>();
  const pasang = (c: unknown, w: unknown, prioritas = false) => {
    const chain = chainInternal(String(c ?? ""));
    if (!chain || !w || typeof w !== "string" || !w.trim()) return;
    const wallet = normWallet(chain, w);
    const k = `${chain}|${wallet}`;
    if (!out.has(k)) out.set(k, prioritas ? { chain, wallet, prioritas } : { chain, wallet });
  };
  // pilihan boss (kv) = prioritas antre (penyegaran didahulukan, lihat antreDompetChain)
  for (const r of daftarKv(kvJson<unknown>(db, "dompet_pilihan", []))) pasang(r.chain, r.wallet, true);
  // config dompetPilihan.wallets juga pilihan boss (rosterKandidat memakainya) — dulu tidak pernah dinilai
  try { for (const w of getConfig().dompetPilihan.wallets) pasang(w.chain, w.wallet, true); } catch { /* config uji */ }
  for (const r of daftarKv(kvJson<unknown>(db, "dompet_roster", []))) pasang(r.chain, r.wallet);
  try {
    const handle = new Set<string>([
      ...kvJson<string[]>(db, "trader_inti", []).map((h) => String(h)),
      ...Object.keys(kvJson<Record<string, unknown>>(db, "trader_kelas", {})),
    ].map((h) => h.replace(/^@/, "").trim().toLowerCase()).filter(Boolean));
    // penilaian tingkat memakai fomoWallet.nilaiWallet (konteks bukti/saringan dari getDb() global, sama dengan walletFomoTerpercaya);
    // modul dimuat lewat siapkanFomoWallet() di tick — belum dimuat → bagian ini kosong
    const dipercaya = walletFomoDipercayaSinkron(db);
    for (const r of dipercaya) if (handle.has(r.handle.replace(/^@/, "").trim().toLowerCase())) pasang(r.chain, r.wallet);
    for (const r of dipercaya) pasang(r.chain, r.wallet);
  } catch (err) { logger.debug(`nilai-dompet-chain: fomo_wallet tak terbaca — ${String(err).slice(0, 80)}`); }
  // 3 Okt 2026 (temuan peninjau P1): wallet INSIDER/ALPHA buku pra-pump (kartu 🧬, alasan ⭐ "bersamaan") dan pembeli-dasar berulang
  // (jalur cepat / pantau FW) kini memakai vonis BELI-SENDIRI-2 sebagai gerbang kualitas (bukan dompet_pnl) → wajib dinilai. Paling akhir.
  for (const r of dompetPraPumpCache(db)) pasang(r.chain, r.wallet);
  return [...out.values()];
}

/** dompet_skor INSIDER/ALPHA (indeks kelas) ∪ pembeli-dasar ≥ 2 runner (pump_pembeli, GROUP BY) — kueri pump_pembeli berat, dicache
 *  30 mnt per DB (tick tiap 120 dtk). Tabel belum ada (uji) → kosong. */
let cachePraPump: { pada: number; db: Database.Database; v: Array<{ chain: string; wallet: string }> } | null = null;
function dompetPraPumpCache(db: Database.Database): Array<{ chain: string; wallet: string }> {
  if (cachePraPump && cachePraPump.db === db && Date.now() - cachePraPump.pada < 30 * 60_000) return cachePraPump.v;
  const v: Array<{ chain: string; wallet: string }> = [];
  try { v.push(...(db.prepare("SELECT chain, wallet FROM dompet_skor WHERE kelas IN ('INSIDER','ALPHA') ORDER BY (kelas = 'INSIDER') DESC, skor DESC").all() as Array<{ chain: string; wallet: string }>)); } catch { /* tabel opsional */ }
  try {
    v.push(...(db.prepare(`SELECT chain, wallet FROM pump_pembeli WHERE peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya, 0) = 0 AND buy_usd > 0
      GROUP BY chain, wallet HAVING count(DISTINCT ca) >= 2`).all() as Array<{ chain: string; wallet: string }>));
  } catch { /* tabel opsional */ }
  cachePraPump = { pada: Date.now(), db, v };
  return v;
}
/** UJI SAJA: lupakan cache kandidat pra-pump. */
export function _resetCachePraPumpUntukUji(): void { cachePraPump = null; }

// Impor fomoWallet disuntik saat pertama dipakai (modul itu memuat config); di uji tanpa tabel fomo_wallet → kosong.
let modFomo: typeof import("../db/fomoWallet.js") | null = null;
export async function siapkanFomoWallet(): Promise<void> {
  if (!modFomo) modFomo = await import("../db/fomoWallet.js");
}
function walletFomoDipercayaSinkron(db: Database.Database): Array<{ handle: string; chain: string; wallet: string }> {
  if (!modFomo) return [];
  const rows = db.prepare("SELECT * FROM fomo_wallet").all() as import("../db/fomoWallet.js").FomoWalletRow[];
  const ctx = modFomo.konteksBuktiDb();
  const s = modFomo.saringWalletDb();
  return rows.filter((r) => modFomo!.nilaiWallet(r, ctx, s).tingkat === "dipercaya");
}

/** Urutan antre (segar < 24 jam dilewati; gagal < 1 jam dilewati), tiga lapis lalu paling basi dulu:
 *   0. pilihan boss & wallet ber-vonis UNTUNG — penyegaran SEBELUM kedaluwarsa 48 jam (temuan kapasitas 3 Okt: tanpa ini wallet UNTUNG
 *      tersalip ratusan kandidat baru, jatuh ⌛, dan gerbang wallet bagus tertutup diam-diam);
 *   1. belum pernah dinilai (urutan kandidat = prioritas);
 *   2. sisanya. */
export function antreDompetChain(kandidat: Array<{ chain: ChainNilai; wallet: string; prioritas?: boolean }>, nowMs: number, db: Database.Database = getDb()): Array<{ chain: ChainNilai; wallet: string; t: number }> {
  const cek = db.prepare("SELECT fetched_at, gagal_pada, vonis FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?");
  const out: Array<{ chain: ChainNilai; wallet: string; t: number; lapis: number }> = [];
  for (const k of kandidat) {
    const r = cek.get(k.chain, k.wallet) as { fetched_at: number | null; gagal_pada: number | null; vonis: string | null } | undefined;
    const f = r?.fetched_at ?? 0, g = r?.gagal_pada ?? 0;
    if (f && nowMs - f < SEGAR_MS) continue;
    if (g && nowMs - g < GAGAL_ULANG_MS) continue;
    const lapis = k.prioritas || (f && r?.vonis === "UNTUNG") ? 0 : !f ? 1 : 2;
    out.push({ chain: k.chain, wallet: k.wallet, t: Math.max(f, g), lapis });
  }
  return out.sort((a, b) => a.lapis - b.lapis || a.t - b.t).map((x) => ({ chain: x.chain, wallet: x.wallet, t: x.t }));
}

/** Simpan kontrak (satu statement atomik). Tak satu token dinilai → terealisasi/belum/modal NULL (bukan 0). */
export function simpanKontrak(db: Database.Database, k: KontrakBukti): void {
  db.prepare(`INSERT INTO dompet_nilai_chain (chain, wallet, metode_versi, fetched_at, vonis, terealisasi_usd, belum_usd, modal_usd, n_terjual, kontrak_json, gagal_terakhir, gagal_pada)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
    ON CONFLICT(chain, wallet) DO UPDATE SET metode_versi = excluded.metode_versi, fetched_at = excluded.fetched_at, vonis = excluded.vonis,
      terealisasi_usd = excluded.terealisasi_usd, belum_usd = excluded.belum_usd, modal_usd = excluded.modal_usd, n_terjual = excluded.n_terjual,
      kontrak_json = excluded.kontrak_json, gagal_terakhir = NULL, gagal_pada = NULL`)
    .run(k.chain, k.wallet, k.metodeVersi, k.fetchedAt, k.vonis, k.terealisasiUsd, k.belumTerealisasiUsd, k.modalUsd, k.nTokenTerjual, JSON.stringify(k));
}

/** Gagal: hasil lama TIDAK diubah, hanya gagal_terakhir/gagal_pada. */
export function catatGagal(db: Database.Database, chain: string, wallet: string, pesan: string, pada: number): void {
  db.prepare(`INSERT INTO dompet_nilai_chain (chain, wallet, gagal_terakhir, gagal_pada) VALUES (?, ?, ?, ?)
    ON CONFLICT(chain, wallet) DO UPDATE SET gagal_terakhir = excluded.gagal_terakhir, gagal_pada = excluded.gagal_pada`).run(chain, wallet, pesan.slice(0, 300), pada);
}

export interface OpsiTick {
  db?: Database.Database;
  fetcher?: FetcherGmgn;
  jedaMs?: number;
  tidur?: (ms: number, signal?: AbortSignal) => Promise<void>;
  kini?: () => number;
  bucket?: boolean;
  /** ganti sumber kandidat (uji) */
  kandidat?: Array<{ chain: string; wallet: string }>;
  /** ganti anggaran panggilan per wallet (uji); bawaan anggaranPanggilan(jedaMs) */
  maksPanggilan?: number;
}

export interface HasilTick { status: "SELESAI" | "GAGAL" | "BERHENTI" | "KOSONG"; chain?: string; wallet?: string; vonis?: Vonis; pesan?: string; antre: number }

/** Jeda antar panggilan dari config nilaiDompet.jedaMs (bawaan JEDA_MS 10 dtk; config tak terbaca → bawaan). */
function jedaConfig(): number {
  try { const v = getConfig().nilaiDompet?.jedaMs; return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : JEDA_MS; } catch { return JEDA_MS; }
}

/** Job `nilai-dompet-chain` — ARGUMEN PERTAMA = AbortSignal (pola jobAman). ≤ 1 wallet per tick, paling basi dulu. */
export async function nilaiDompetChainTick(signal?: AbortSignal, opsi: OpsiTick = {}): Promise<HasilTick> {
  const db = opsi.db ?? getDb();
  const kini = opsi.kini ?? (() => Date.now());
  // sebelum apa pun: host di-ban / data ditahan / modul ditahan (429 berulang) → berhenti tanpa mengubah data
  if (signal?.aborted) return { status: "BERHENTI", pesan: "dibatalkan", antre: 0 };
  if (isHostBanned(HOST_GMGN)) return { status: "BERHENTI", pesan: `${HOST_GMGN} di-ban`, antre: 0 };
  if (dataGmgnDitahan()) return { status: "BERHENTI", pesan: "order live berjalan", antre: 0 };
  if (kini() < tahanModulSampai) return { status: "BERHENTI", pesan: `modul diam sampai ${new Date(tahanModulSampai).toISOString()} (429 berulang)`, antre: 0 };
  let kandidat: Array<{ chain: ChainNilai; wallet: string; prioritas?: boolean }>;
  if (opsi.kandidat) {
    kandidat = opsi.kandidat.flatMap((k) => { const c = chainInternal(k.chain); return c ? [{ chain: c, wallet: normWallet(c, k.wallet) }] : []; });
  } else {
    try { await siapkanFomoWallet(); } catch { /* fomo opsional */ }
    kandidat = kandidatDompetChain(db);
  }
  const antre = antreDompetChain(kandidat, kini(), db);
  const w = antre[0];
  if (!w) return { status: "KOSONG", antre: 0 };
  const jedaMs = opsi.jedaMs ?? jedaConfig();
  const o: OpsiAmbil = {
    fetcher: opsi.fetcher ?? fetcherBawaan, signal, jedaMs,
    tidur: opsi.tidur ?? tidurBawaan, kini, bucket: opsi.bucket ?? true,
    // anggaran SATU wallet: panggilan & waktu (≤ PORSI_ANGGARAN_TICK × batas watchdog) — wallet selalu selesai dengan kontrak
    anggaran: { sisa: opsi.maksPanggilan ?? anggaranPanggilan(jedaMs), sampaiMs: kini() + PORSI_ANGGARAN_TICK * BATAS_TICK_MS },
  };
  try {
    const k = await nilaiSatuWallet(w.chain, w.wallet, o);
    if (signal?.aborted) throw new HentiTick("tick dibatalkan (watchdog)", "batal");
    simpanKontrak(db, k);
    logger.info({ chain: w.chain, wallet: w.wallet, vonis: k.vonis, terealisasi: k.terealisasiUsd, nTerjual: k.nTokenTerjual, antre: antre.length - 1 }, "nilai-dompet-chain: BELI-SENDIRI-2");
    return { status: "SELESAI", chain: w.chain, wallet: w.wallet, vonis: k.vonis, antre: antre.length - 1 };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    if (err instanceof HentiTick) {
      // ditahan (order live) / dibatalkan karena proses berhenti: bukan kegagalan wallet, jangan tulis apa pun. Dibatalkan WATCHDOG
      // (tick > batas) = wallet ini terlalu lama → dicatat gagal supaya ditunda 1 jam (dulu wallet itu macet di depan antrean selamanya).
      const alasanBatal = String((signal?.reason as { message?: unknown } | undefined)?.message ?? signal?.reason ?? "");
      const watchdog = err.jenis === "batal" && /watchdog/i.test(alasanBatal);
      if ((err.jenis !== "ditahan" && err.jenis !== "batal") || watchdog) catatGagal(db, w.chain, w.wallet, watchdog ? `dibatalkan watchdog: ${alasanBatal.slice(0, 120)}` : pesan, kini());
      logger.warn({ chain: w.chain, wallet: w.wallet, jenis: err.jenis }, `nilai-dompet-chain: tick berhenti — ${pesan}`);
      return { status: "BERHENTI", chain: w.chain, wallet: w.wallet, pesan, antre: antre.length };
    }
    catatGagal(db, w.chain, w.wallet, pesan, kini());
    logger.warn({ chain: w.chain, wallet: w.wallet }, `nilai-dompet-chain: wallet gagal (hasil lama tetap) — ${pesan.slice(0, 160)}`);
    return { status: "GAGAL", chain: w.chain, wallet: w.wallet, pesan, antre: antre.length };
  }
}

/** Baca kontrak tersimpan. null bila belum pernah berhasil dinilai. */
export function vonisDompetChain(chain: string, wallet: string, db: Database.Database = getDb(), nowMs = Date.now()):
  { kontrak: KontrakBukti; umurMs: number; kedaluwarsa: boolean; gagalTerakhir: string | null; gagalPada: number | null } | null {
  const c = chainInternal(chain);
  if (!c) return null;
  let r: BarisNilai | undefined;
  try {
    r = db.prepare("SELECT chain, wallet, fetched_at, kontrak_json, gagal_terakhir, gagal_pada FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?").get(c, normWallet(c, wallet)) as BarisNilai | undefined;
  } catch { return null; }
  if (!r || !r.kontrak_json || !r.fetched_at) return null;
  let kontrak: KontrakBukti;
  try { kontrak = JSON.parse(r.kontrak_json) as KontrakBukti; } catch { return null; }
  const umurMs = nowMs - r.fetched_at;
  return { kontrak, umurMs, kedaluwarsa: umurMs > KEDALUWARSA_MS, gagalTerakhir: r.gagal_terakhir, gagalPada: r.gagal_pada };
}

// ---------------------------------------------------------------------------------------------------------------------
// E. PENILAIAN UNTUK TAMPILAN & GERBANG (3 Okt 2026) — SATU sumber kualitas wallet per chain
// ---------------------------------------------------------------------------------------------------------------------
/** Vonis tampilan: vonis kontrak, atau BELUM_DINILAI (tak ada baris / belum pernah berhasil / chain tak didukung). */
export type VonisTampil = Vonis | "BELUM_DINILAI";

export interface PenilaianDompet {
  chain: string;
  wallet: string;
  vonis: VonisTampil;
  /** kualitas "bagus" = vonis UNTUNG yang belum kedaluwarsa (satu-satunya definisi) */
  bagus: boolean;
  kedaluwarsa: boolean;
  /** epoch ms kontrak (fetched_at); null bila belum pernah dinilai */
  dicekPada: number | null;
  metode: typeof METODE_VERSI;
  /** kalimat tanpa ikon, mis. "untung beli sendiri di solana +$86 rb (41 token terjual, tanpa terbaik +$60 rb)" */
  ringkas: string;
  /** ikon + ringkas, mis. "✅ untung beli sendiri di solana …" / "❔ belum dinilai di robinhood" */
  label: string;
  ikon: string;
  /** angka kontrak (null bila belum dinilai) — nilai yang tidak diketahui tetap null, bukan 0 */
  angka: {
    terealisasiUsd: number | null; belumUsd: number | null; modalUsd: number | null; tanpaTerbaikUsd: number;
    nTokenTerjual: number; nTokenDinilai: number; menangPct: number | null; terbesar: { simbol: string | null; usd: number } | null;
  } | null;
  /** alasan vonis dari kontrak (DATA_KURANG: alasan data kurang) */
  alasan: string[];
  /** kegagalan pengambilan terakhir (hasil lama tetap dipakai) — terlihat, tidak disembunyikan */
  gagalTerakhir: string | null;
  gagalPada: number | null;
}

/** $ ringkas gaya Indonesia: $950 · $2,1 rb · $86 rb · $1,2 jt. */
function usdId(v: number): string {
  const a = Math.abs(v), koma = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return a >= 1e6 ? `$${koma(a / 1e6, a >= 1e7 ? 1 : 2)} jt` : a >= 1e4 ? `$${Math.round(a / 1e3)} rb` : a >= 1e3 ? `$${koma(a / 1e3, 1)} rb` : `$${Math.round(a)}`;
}
/** +$86 rb · −$1,2 rb · ? (null) */
export const usdTandaId = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : `${v < 0 ? "−" : "+"}${usdId(v)}`);
const jamLalu = (ms: number): string => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} mnt` : ms < 48 * 3_600_000 ? `${Math.round(ms / 3_600_000)} jam` : `${Math.round(ms / 86_400_000)} hari`);

const IKON_VONIS: Record<VonisTampil, string> = { UNTUNG: "✅", UNTUNG_1_TOKEN: "🎯", BELUM_JUAL_UNTUNG: "⏳", RUGI: "📉", DATA_KURANG: "❔", BELUM_DINILAI: "❔" };

/** FUNGSI MURNI: kontrak (atau null) → penilaian tampilan. */
export function susunPenilaian(chain: string, wallet: string, v: { kontrak: KontrakBukti; umurMs: number; kedaluwarsa: boolean; gagalTerakhir: string | null; gagalPada: number | null } | null,
  gagal: { gagalTerakhir: string | null; gagalPada: number | null } = { gagalTerakhir: null, gagalPada: null }): PenilaianDompet {
  const c = chainInternal(chain);
  const nmChain = c ?? String(chain || "?");
  const dasar = { chain: nmChain, wallet, metode: METODE_VERSI } as const;
  if (!v) {
    const g = gagal.gagalTerakhir ? ` — pengambilan terakhir gagal: ${gagal.gagalTerakhir.slice(0, 80)}` : "";
    const ringkas = c ? `belum dinilai di ${nmChain}${g}` : `belum dinilai: chain ${nmChain} belum didukung penilai`;
    return { ...dasar, vonis: "BELUM_DINILAI", bagus: false, kedaluwarsa: false, dicekPada: null, ringkas, label: `❔ ${ringkas}`, ikon: "❔", angka: null, alasan: [], gagalTerakhir: gagal.gagalTerakhir, gagalPada: gagal.gagalPada };
  }
  const k = v.kontrak;
  const angka = {
    terealisasiUsd: k.terealisasiUsd, belumUsd: k.belumTerealisasiUsd, modalUsd: k.modalUsd, tanpaTerbaikUsd: k.tanpaTerbaikUsd,
    nTokenTerjual: k.nTokenTerjual, nTokenDinilai: k.nTokenDinilai, menangPct: k.menangPct, terbesar: k.terbesar ? { simbol: k.terbesar.simbol, usd: k.terbesar.usd } : null,
  };
  let ringkas: string;
  switch (k.vonis) {
    case "UNTUNG": ringkas = `untung beli sendiri di ${nmChain} ${usdTandaId(k.terealisasiUsd)} (${k.nTokenTerjual} token terjual, tanpa terbaik ${usdTandaId(k.tanpaTerbaikUsd)})`; break;
    case "UNTUNG_1_TOKEN": ringkas = `untung di ${nmChain} ${usdTandaId(k.terealisasiUsd)} bergantung 1 token (${k.terbesar?.simbol ?? "?"} ${usdTandaId(k.terbesar?.usd ?? null)}; tanpa itu ${usdTandaId(k.tanpaTerbaikUsd)})`; break;
    case "BELUM_JUAL_UNTUNG": ringkas = `belum terbukti di ${nmChain}: terealisasi ${usdTandaId(k.terealisasiUsd)}, untung belum dijual ${usdTandaId(k.belumTerealisasiUsd)}`; break;
    case "RUGI": ringkas = `rugi beli sendiri di ${nmChain}: terealisasi ${usdTandaId(k.terealisasiUsd)}, total ${k.belumTerealisasiUsd === null || k.terealisasiUsd === null ? "? (belum terealisasi tak diketahui)" : usdTandaId(k.terealisasiUsd + k.belumTerealisasiUsd)} (${k.nTokenTerjual} token terjual)`; break;
    default: ringkas = `belum ternilai di ${nmChain} (data kurang: ${k.dataCukup.alasan[0] ?? k.alasan[0] ?? "?"})`;
  }
  if (v.kedaluwarsa) ringkas += ` — KEDALUWARSA, dicek ${jamLalu(v.umurMs)} lalu`;
  if (v.gagalTerakhir) ringkas += ` — pengambilan terakhir gagal`;
  const ikon = k.vonis === "UNTUNG" && v.kedaluwarsa ? "⌛" : IKON_VONIS[k.vonis];
  return {
    ...dasar, vonis: k.vonis, bagus: k.vonis === "UNTUNG" && !v.kedaluwarsa, kedaluwarsa: v.kedaluwarsa, dicekPada: k.fetchedAt,
    ringkas, label: `${ikon} ${ringkas}`, ikon, angka, alasan: k.vonis === "DATA_KURANG" ? k.dataCukup.alasan : k.alasan, gagalTerakhir: v.gagalTerakhir, gagalPada: v.gagalPada,
  };
}

/** Cepat (tanpa JSON.parse kontrak): wallet BAGUS di chain ini = vonis UNTUNG yang belum kedaluwarsa — definisi sama dengan
 *  penilaianDompet(...).bagus. Untuk gerbang berfrekuensi tinggi (dompet-sinyal tiap 60 dtk atas semua INSIDER/ALPHA). Galat → false. */
export function bagusDompetChain(chain: string, wallet: string, db?: Database.Database, nowMs = Date.now()): boolean {
  const c = chainInternal(chain);
  if (!c) return false;
  try {
    const r = (db ?? getDb()).prepare("SELECT vonis, fetched_at FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?").get(c, normWallet(c, wallet)) as { vonis: string | null; fetched_at: number | null } | undefined;
    return !!r && r.vonis === "UNTUNG" && !!r.fetched_at && nowMs - r.fetched_at <= KEDALUWARSA_MS;
  } catch { return false; }
}

/** Penilaian wallet di SATU chain (lookup PK dompet_nilai_chain). Tidak pernah melempar: DB/tabel tak terbaca → BELUM_DINILAI. */
export function penilaianDompet(chain: string, wallet: string, db?: Database.Database, nowMs = Date.now()): PenilaianDompet {
  try {
    const d = db ?? getDb();
    const v = vonisDompetChain(chain, wallet, d, nowMs);
    if (v) return susunPenilaian(chain, wallet, v);
    const c = chainInternal(chain);
    const g = c ? d.prepare("SELECT gagal_terakhir, gagal_pada FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?").get(c, normWallet(c, wallet)) as { gagal_terakhir: string | null; gagal_pada: number | null } | undefined : undefined;
    return susunPenilaian(chain, wallet, null, { gagalTerakhir: g?.gagal_terakhir ?? null, gagalPada: g?.gagal_pada ?? null });
  } catch { return susunPenilaian(chain, wallet, null); }
}
