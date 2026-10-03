// NILAI DOMPET PER CHAIN — metode "NILAI-POSISI-1" (3 Okt 2026; kontrak BELI-SENDIRI-2/-3 lama tetap terbaca & dijadwalkan ulang).
// KEBENARAN DARI BOSS (3 Okt 2026 05:16, screenshot aplikasi Fomo RugDalio): nilai posisi $2.229.534,82 (PONS $1.504.151,56 +794,96 %,
// BUN $372.969,85 +446,37 %, 38 posisi terbuka, kas $255,58). "Kalau data dasar salah maka semua perhitungan salah" — angka wallet
// WAJIB cocok dengan aplikasi Fomo. Temuan: PONS & BUN masuk lewat TRANSFER (history_total_buys 0; relayer Fomo / wallet lain), jadi
// aturan BELI-SENDIRI-2/-3 "transfer masuk tidak dihitung" + daftar holdings "aktif 30 hari" saja MEMBUANG posisi terbesar. Maksud boss
// "transfer tidak dihitung" = token SAMPAH (scam/airdrop tanpa likuiditas, honeypot), BUKAN pembelian lewat Fomo. Jumlah nilai posisi
// terbuka yang likuid (liquidity ≥ $1.000, bukan honeypot) di wallet RugDalio Robinhood + Solana = $2,23 jt → cocok ≥ 99 %; wallet RH
// itu juga memegang "nilai" GMGN ±$4,3 jt token tanpa likuiditas/honeypot (airdrop sampah, mis. PONS palsu/MICRO) yang TIDAK dihitung Fomo.
//
// METODE NILAI-POSISI-1 (semua angka dari GMGN wallet_holdings; TIDAK ada lagi kejadian per token / transferIn wallet / relayer):
//   1. SATU daftar per wallet-chain = JENDELA 40 HARI (perintah pemilik 3 Okt 2026: "ga usah dari awal.. dari 40 hari terakhir saja";
//      dulu dua daftar — posisi terbuka sepanjang masa + aktif 30 hari — lambat di server, wallet aktif ratusan token):
//      order_by=last_active_timestamp desc, sellout=true (posisi ditutup ikut), tx30d=false, hide_airdrop=false, showsmall=true.
//      Paginasi BERHENTI begitu satu halaman memuat token dengan last_active_timestamp < sekarang − JENDELA_HARI (token halaman itu yang
//      masih ≥ batas tetap dipakai) atau next kosong. > MAKS_HALAMAN_JENDELA / anggaran habis → TERPOTONG: jendela DIPERSEMPIT ke token
//      yang aktif sejak last_active terlama yang terlihat (urutan menurun: semua token yang lebih baru PASTI ada) — < MIN_HARI → DATA_KURANG.
//      Token yang terakhir aktif > JENDELA_HARI hari lalu TIDAK DIHITUNG SAMA SEKALI, termasuk posisi terbuka lama (keputusan pemilik);
//      token di dalam jendela dihitung dengan HISTORI PENUH (realized_profit & modal seumur token, bukan hanya transaksi dalam jendela).
//      Catatan tanpa last_active_timestamp (tak pernah terlihat di data GMGN nyata) ikut dihitung dan dicatat di cakupan.jendela.tanpaWaktu.
//      Digabung per LEDGER GMGN (mint + start_holding_at; EVM huruf kecil): kunci sama = tumpang tindih kursor → satu; catatan BERBEDA
//      untuk mint yang sama (ALLINU/NEAR/DKNG/PEPE RugDalio Solana) dijumlahkan (last_active = terbesar) lalu disaring jendela.
//   2. Akuntansi per token (sama dengan GMGN & aplikasi Fomo): beli swap DAN transfer masuk = perolehan. modal = history_bought_cost +
//      history_bought_fee + history_transfer_in_cost. Biaya rata-rata per unit = accu_cost ÷ accu_amount (basis berjalan GMGN — sama
//      dengan basis realized_profit; benar walau ada beli sesudah jual), cadangan modal ÷ (bought_amount + transfer_in_amount).
//      Terealisasi = realized_profit GMGN (terbukti = (sold_income − sold_fee + transfer_out_income − transfer_out_fee) − biaya rata-rata ×
//      (sold + transfer_out) pada PONS RugDalio, $29.278); realized_profit kosong → rumus itu (biaya rata-rata seumur). Belum terealisasi =
//      usd_value − biaya rata-rata × balance. Nilai yang tidak diketahui = null, TIDAK PERNAH 0.
//      KETIDAKPASTIAN (semua masuk bobot cakupan.takLengkap; bobot > PORSI_TAK_DINILAI_MAKS × Σ|untung| pasti → DATA_KURANG):
//       • modal tak diketahui (unit tanpa biaya > TOLERANSI_UNIT unit masuk, mis. transfer_in_cost 0, atau saldo tanpa unit masuk) → untung
//         token null (nilai posisinya tetap dihitung); bobot = nilai posisi (cadangan modal) + |realized GMGN|;
//       • unit KELUAR tanpa catatan (masuk − jual − transfer keluar − saldo > toleransi; mis. SHROOM RugDalio RH saldo 0, jual 0) → hasil unit
//         itu tak diketahui: terealisasi token null bila tak ada satu pun keluar tercatat (bila ada, hanya bagian tercatat), token tidak ikut
//         menangPct; bobot = biaya rata-rata × unit itu;
//       • unit TAK BERLABEL (saldo + keluar tercatat > masuk, mis. BUN: masuk 1,1 jt, saldo 5,4 jt) → biaya rata-rata dipakai untuk SEMUA
//         unit (asumsi; untuk BUN konservatif: modal tersirat Fomo lebih murah); bobot = porsi unit tak berlabel × |untung token|.
//   3. TOKEN SAMPAH dibuang dari SEMUA angka (nilai, modal, untung): tidak likuid (likuiditas < LIKUIDITAS_MIN_USD atau tidak ada, atau
//      honeypot yang dipercaya = flag GMGN DAN tak pernah dijual — flag salah pada xStocks yang dijual) DAN tanpa bukti pasar (beli SWAP
//      ber-biaya, atau hasil jual material ≥ BUKTI_JUAL_MIN_USD & ≥ BUKTI_JUAL_MIN_PORSI_MODAL × modal). Tak likuid + bukti pasar (rug yang
//      dibeli swap) = tetap dinilai, nilai kini 0 (rugi nyata tidak hilang). Transfer masuk saja bukan bukti: airdrop spam membawa
//      transfer_in_cost karangan (RugDalio RH: modal GMGN sampah $22,8 jt). Token quote/stable (USDC, SOL, WETH, …) = kas, bukan posisi.
//   4. Kontrak bukti: nilaiPosisiUsd (posisi terbuka likuid di antara token jendela), nPosisiTerbuka, terealisasi30hUsd (NAMA LAMA demi
//      kompatibilitas — isinya terealisasi jendela 40 hari), belumTerealisasiUsd, modalTerbukaUsd, posisiTeratas (8), konsentrasi,
//      menangPct (token ditutup untung ÷ token ditutup, jendela), cakupan (jendela: halaman, lengkap/terpotong, token di luar jendela;
//      sampah, tak lengkap, keluar tak tercatat, unit tak berlabel, ledger digabung), jendelaHari, dataCukup, vonis (urutan spesifikasi):
//      DATA_KURANG | UNTUNG (total > 0, tanpa token terbaik ≥ 0) | BELUM_JUAL_UNTUNG (total > 0, terealisasi ≤ 0) | UNTUNG_1_TOKEN | RUGI.
//      total = terealisasi jendela + belum terealisasi (bagian yang diketahui). "Terealisasi 40 h" = realized_profit seumur token yang AKTIF
//      dalam jendela.
// Kode BELI-SENDIRI-3 (relayer, transferIn wallet, kejadian per token, rekonsiliasi campuran) DIHAPUS — tidak ada dua aturan hidup bersamaan;
// salinan terakhir ada di riwayat git (commit 5520cbc). Kontrak NILAI-POSISI-1 dua daftar (sebelum jendela 40 hari) tetap terbaca
// (tanpa jendelaHari = periode 30 hari) dan tersegarkan sendiri dalam 24 jam. Panggilan per wallet: hanya wallet_holdings, satu daftar —
// RugDalio ±20 halaman RH / ±31 halaman Solana sampai batas 40 hari (perkiraan kepadatan fixture), tanpa wallet_activity.
// Pembatas: satu antrean modul (≥ jeda antar panggilan) + token bucket host bersama + ban host bersama (util/http.ts). Galat sementara di
// tengah wallet → wallet gagal UTUH, hasil lama tetap. Job `nilai-dompet-chain` (index.ts, jobAman, 120 dtk; config nilaiDompet {aktif, jedaMs}).
// PEMBACA: penilaianDompet(chain, wallet) = SATU sumber kualitas wallet per chain untuk Telegram, /cek, tab Wallet (walletBagus.ts,
// penilaiWalletTelegram.ts, bukuPraPump.ts, …). "Bagus" = vonis UNTUNG yang belum kedaluwarsa; hasil satu chain TIDAK berlaku di chain lain.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { antreHost, daftarBanHost, isHostBanned } from "../util/http.js";
import { dataGmgnDitahan } from "../util/jalurLive.js";
import { catatKejadianGmgn } from "../util/kejadianGmgn.js";
import { getConfig } from "../config.js";
import { cariBahaya } from "./dompetBahaya.js";

export const METODE_VERSI = "NILAI-POSISI-1" as const;
/** Versi metode yang mungkin ada di kontrak tersimpan (kontrak lama tetap terbaca; antre menyegarkannya lebih dulu). */
export type MetodeVersi = "BELI-SENDIRI-2" | "BELI-SENDIRI-3" | typeof METODE_VERSI;
export const HOST_GMGN = "openapi.gmgn.ai";
export const JALUR_HOLDINGS = "/v1/user/wallet_holdings";

/** Jeda minimal antar panggilan GMGN modul ini (satu antrean global). Bawaan; config nilaiDompet.jedaMs menimpanya. */
export const JEDA_MS = 30_000; // 3 Okt: 10 dtk memicu ban GMGN (jalur bertanda tangan + beban bot)
const HARI_MS = 86_400_000;
/** JENDELA penilaian (perintah pemilik 3 Okt 2026): hanya token yang last_active_timestamp-nya dalam JENDELA_HARI hari terakhir yang
 *  dihitung — posisi terbuka maupun terealisasi; histori per token tetap penuh. Token lebih tua (termasuk posisi terbuka lama) dibuang. */
export const JENDELA_HARI = 40;
export const JENDELA_MS = JENDELA_HARI * HARI_MS;
/** Batas halaman daftar jendela (50 token/halaman); terpotong → jendela dipersempit (lihat MIN_HARI_TEREALISASI_USULAN). */
export const MAKS_HALAMAN_JENDELA = 60;
/** Likuiditas pool < ini (USD) atau tidak ada → tidak likuid; sampah bila tanpa bukti pasar nyata (lihat tokenSampah). */
export const LIKUIDITAS_MIN_USD = 1_000;
/** USULAN, BELUM TERVALIDASI: penjualan dianggap bukti pasar nyata bila hasil jual ≥ $ ini DAN ≥ PORSI × modal tercatat (airdrop spam
 *  dengan transfer_in_cost karangan GMGN yang "dijual" $0,5 tetap sampah — kalau tidak, modal palsu jadi rugi palsu). */
export const BUKTI_JUAL_MIN_USD = 10;
export const BUKTI_JUAL_MIN_PORSI_MODAL = 0.01;
/** Posisi terbuka bernilai ≥ ini dihitung di nPosisiTerbuka (debu di bawahnya tetap ikut nilaiPosisiUsd). */
export const MIN_NILAI_POSISI_USD = 1;
/** Unit tanpa biaya diketahui ≤ porsi ini dari unit masuk → modal tetap dianggap diketahui; juga toleransi unit tak berlabel. */
export const TOLERANSI_UNIT = 0.02;
/** Jumlah posisi teratas di kontrak. */
export const N_POSISI_TERATAS = 8;
/** Token quote/stable (kas, bukan posisi) — simbol huruf besar. */
export const SIMBOL_QUOTE = new Set(["WETH", "ETH", "WBNB", "BNB", "USDC", "USDC.E", "USDT", "BUSD", "FDUSD", "USD1", "DAI", "USDE", "USDG", "PYUSD", "SOL", "WSOL"]);
/** Alamat quote yang diketahui (huruf kecil / Solana apa adanya) per chain. */
export const ALAMAT_QUOTE: Record<string, readonly string[]> = {
  bsc: ["0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    "0xe9e7cea3dedca5984780bafc599bd69add087d56", "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409", "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d"],
  solana: ["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"],
  robinhood: [],
};
/** USULAN, BELUM TERVALIDASI: minimal token dinilai (posisi terbuka + token aktif yang untungnya diketahui) sebelum vonis selain DATA_KURANG. */
export const MIN_TOKEN_DINILAI_USULAN = 5;
/** USULAN, BELUM TERVALIDASI: jendela yang dipersempit (daftar jendela 40 hari terpotong) minimal sekian hari. */
export const MIN_HARI_TEREALISASI_USULAN = 7;
/** USULAN, BELUM TERVALIDASI: bobot token tak dinilai > porsi ini × Σ|untung| token dinilai → DATA_KURANG. */
export const PORSI_TAK_DINILAI_MAKS_USULAN = 0.25;
export const SEGAR_MS = 24 * 3_600_000;        // segarkan tiap 24 jam
export const GAGAL_ULANG_MS = 3_600_000;       // wallet gagal dicoba lagi paling cepat 1 jam kemudian
export const KEDALUWARSA_MS = 2 * SEGAR_MS;    // kontrak > 48 jam = kedaluwarsa (terlihat di vonisDompetChain)
/** 429 tanpa reset_at: paling banyak percobaan per panggilan (jeda 2^n menit + jitter di antaranya). */
export const MAKS_COBA_429 = 3;
/** Sesudah MAKS_COBA_429 kali 429 tanpa reset_at: seluruh modul diam selama ini (bukan hanya wallet itu). */
export const TAHAN_MODUL_429_MS = 15 * 60_000;
/** Batas watchdog tick `nilai-dompet-chain` (index.ts registerJob batasMs). Anggaran panggilan per wallet diturunkan dari sini. */
export const BATAS_TICK_MS = 50 * 60_000; // 3 Okt: jeda 60 dtk + jendela 40 hari wallet padat (±32 halaman) butuh ±45 panggilan
/** Bagian batas tick yang boleh dipakai satu wallet (sisanya cadangan simpan & jaringan lambat). */
export const PORSI_ANGGARAN_TICK = 0.8;
/** Perkiraan lama satu panggilan GMGN di luar jeda (latensi jaringan) untuk menghitung anggaran panggilan. */
const LATENSI_PANGGIL_MS = 3_000;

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
type Angka = string | number | null;
export interface TokenHoldings {
  balance?: Angka; usd_value?: Angka;
  /** posisi kini menurut GMGN (basis biaya berjalan, sama dengan basis realized_profit) */
  accu_amount?: Angka; accu_cost?: Angka; accu_fee?: Angka;
  history_bought_amount?: Angka; history_bought_cost?: Angka; history_bought_fee?: Angka;
  history_transfer_in_amount?: Angka; history_transfer_in_cost?: Angka;
  history_sold_amount?: Angka; history_sold_income?: Angka; history_sold_fee?: Angka;
  history_transfer_out_amount?: Angka; history_transfer_out_income?: Angka; history_transfer_out_fee?: Angka;
  history_total_buys?: Angka; history_total_sells?: Angka; history_total_transfer_ins?: Angka; history_total_transfer_outs?: Angka;
  realized_profit?: Angka; unrealized_profit?: Angka;
  start_holding_at?: Angka; end_holding_at?: Angka; last_active_timestamp?: Angka;
  token?: {
    token_address?: string; symbol?: string; price?: Angka; decimals?: number;
    is_honeypot?: boolean | number | string | null; liquidity?: Angka;
  } | null;
}

const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const n0 = (v: unknown): number => n(v) ?? 0;
const pos = (v: unknown): number => Math.max(0, n0(v));

// ---------------------------------------------------------------------------------------------------------------------
// A. FUNGSI MURNI
// ---------------------------------------------------------------------------------------------------------------------
/** FUNGSI MURNI: token quote/stable (kas) menurut simbol atau alamat yang diketahui. */
export function tokenQuote(chain: string, alamat: string | null | undefined, simbol: string | null | undefined): boolean {
  const s = String(simbol ?? "").trim().toUpperCase();
  if (s && SIMBOL_QUOTE.has(s)) return true;
  const c = chainInternal(chain);
  const a = c ? normWallet(c, String(alamat ?? "")) : "";
  return !!c && !!a && (ALAMAT_QUOTE[c] ?? []).some((x) => normWallet(c, x) === a);
}

/** FUNGSI MURNI: honeypot GMGN yang dipercaya = flag honeypot DAN wallet tak pernah menjual token itu (honeypot tidak bisa dijual;
 *  flag GMGN salah pada xStocks DKNG/RDDT/QUBT yang dijual wallet RugDalio Solana). Tanpa pengecualian likuiditas. */
export function honeypotDipercaya(t: TokenHoldings): boolean {
  const hp = t.token?.is_honeypot;
  const flag = hp === true || hp === 1 || (typeof hp === "string" && /^(true|1)$/i.test(hp.trim()));
  return flag && !(pos(t.history_sold_amount) > 0);
}
/** FUNGSI MURNI: token likuid = likuiditas ≥ LIKUIDITAS_MIN_USD dan bukan honeypot yang dipercaya. Field likuiditas tidak ada = tidak likuid. */
export function tokenLikuid(t: TokenHoldings): boolean {
  const lik = n(t.token?.liquidity);
  return lik !== null && lik >= LIKUIDITAS_MIN_USD && !honeypotDipercaya(t);
}
/** FUNGSI MURNI: modal tercatat seumur token (beli swap + fee + transfer masuk) — untuk cakupan sampah & bukti jual. */
export function modalSeumur(t: TokenHoldings): number {
  return pos(t.history_bought_cost) + pos(t.history_bought_fee) + pos(t.history_transfer_in_cost);
}
/** FUNGSI MURNI: bukti wallet sungguh berdagang di pasar token ini: beli SWAP dengan uang (history_bought_cost > 0), atau hasil jual
 *  material (≥ BUKTI_JUAL_MIN_USD dan ≥ BUKTI_JUAL_MIN_PORSI_MODAL × modal tercatat). Transfer masuk saja BUKAN bukti (airdrop). */
export function buktiPasar(t: TokenHoldings): boolean {
  if (pos(t.history_bought_cost) > 0) return true;
  const hasil = pos(t.history_sold_income);
  return pos(t.history_sold_amount) > 0 && hasil >= BUKTI_JUAL_MIN_USD && hasil >= BUKTI_JUAL_MIN_PORSI_MODAL * modalSeumur(t);
}
/** FUNGSI MURNI: token SAMPAH (airdrop/scam) = tidak likuid DAN tanpa bukti pasar. Dibuang dari semua angka. Token tak likuid yang
 *  DIBELI lewat swap (rug yang masih dipegang) BUKAN sampah: nilai kini 0, modalnya rugi nyata (tanpa ini hasil condong ke untung).
 *  Batas: di Robinhood beli lewat Fomo tercatat sebagai transfer masuk, jadi rug dari beli Fomo yang tak pernah dijual tidak bisa
 *  dibedakan dari airdrop dan ikut dibuang (tercatat di cakupan.sampah.modalGmgnUsd). */
export function tokenSampah(t: TokenHoldings): boolean {
  return !tokenLikuid(t) && !buktiPasar(t);
}

/** Hasil akuntansi satu token (semua USD; null = tidak diketahui, BUKAN 0). */
export interface NilaiToken {
  /** nilai posisi kini (usd_value bila likuid; 0 bila tidak likuid tetapi pernah dijual; null bila harga tak ada) */
  nilaiUsd: number | null;
  saldo: number;
  /** biaya per unit (accu_cost ÷ accu_amount, cadangan modal ÷ unit masuk); null = modal tak diketahui */
  biayaRataUnit: number | null;
  /** biaya unit yang masih dipegang (biaya rata-rata × saldo); 0 bila saldo 0; null bila modal tak diketahui */
  modalTerbukaUsd: number | null;
  /** usd_value − modal terbuka; 0 bila saldo 0; null bila tak diketahui */
  belumUsd: number | null;
  /** realized_profit GMGN atas unit keluar yang TERCATAT (cadangan rumus biaya rata-rata seumur); null bila modal tak diketahui padahal
   *  ada unit keluar, atau bila saldo habis/berkurang tanpa satu pun jual/transfer keluar tercatat (hasilnya tak diketahui, BUKAN 0) */
  terealisasiUsd: number | null;
  /** sumber terealisasi */
  sumberTerealisasi: "gmgn" | "rumus" | "nol" | null;
  /** ada unit keluar lewat jual atau transfer keluar (tercatat) */
  terjual: boolean;
  /** saldo + jual + transfer keluar > unit masuk (+ toleransi): biaya rata-rata dipakai untuk unit tanpa label (perkiraan) */
  unitTakBerlabel: boolean;
  /** porsi unit (saldo + keluar tercatat) yang tanpa catatan masuk — modalnya asumsi biaya rata-rata (0 bila tidak ada) */
  porsiTanpaLabel: number;
  /** unit masuk − jual − transfer keluar − saldo (> toleransi): unit yang KELUAR tanpa catatan jual/transfer (mis. jual lewat relayer
   *  yang tak terbaca GMGN); hasilnya tidak diketahui. 0 bila dalam toleransi */
  keluarTakTercatatUnit: number;
  /** biaya rata-rata × unit keluar tanpa catatan (bobot ketidakpastian); null bila modal tak diketahui */
  modalKeluarTakTercatatUsd: number | null;
  /** modal tak diketahui: sebab (untuk cakupan); null bila diketahui */
  alasanTak: string | null;
}

/** FUNGSI MURNI: terealisasi menurut rumus biaya rata-rata SEUMUR token (pembanding / cadangan realized_profit GMGN):
 *  (sold_income − sold_fee + transfer_out_income − transfer_out_fee) − modal ÷ unit masuk × (sold + transfer_out). null = tak bisa dihitung. */
export function terealisasiRumus(t: TokenHoldings): number | null {
  const masuk = pos(t.history_bought_amount) + pos(t.history_transfer_in_amount);
  const modal = pos(t.history_bought_cost) + pos(t.history_bought_fee) + pos(t.history_transfer_in_cost);
  const jual = pos(t.history_sold_amount), tout = pos(t.history_transfer_out_amount);
  if (!(jual + tout > 0)) return 0;
  if (!(masuk > 0) || !(modal > 0)) return null;
  if (jual > 0 && n(t.history_sold_income) === null) return null;
  const pendapatan = n0(t.history_sold_income) - pos(t.history_sold_fee) + n0(t.history_transfer_out_income) - pos(t.history_transfer_out_fee);
  return pendapatan - (modal / masuk) * (jual + tout);
}

/** FUNGSI MURNI: akuntansi satu token (lihat header, langkah 2–3). Tidak memeriksa sampah (pemanggil membuang sampah lebih dulu). */
export function nilaiToken(t: TokenHoldings): NilaiToken {
  const dibeli = pos(t.history_bought_amount), tin = pos(t.history_transfer_in_amount);
  const biayaBeli = pos(t.history_bought_cost) + pos(t.history_bought_fee), biayaTin = pos(t.history_transfer_in_cost);
  const masuk = dibeli + tin;
  // unit yang biayanya diketahui (beli dengan cost > 0, transfer dengan transfer_in_cost > 0); "0"/kosong = tidak diketahui, BUKAN $0
  const masukBerbiaya = (dibeli > 0 && pos(t.history_bought_cost) > 0 ? dibeli : 0) + (tin > 0 && biayaTin > 0 ? tin : 0);
  const modal = (masukBerbiaya > 0 ? (dibeli > 0 && pos(t.history_bought_cost) > 0 ? biayaBeli : 0) + (tin > 0 && biayaTin > 0 ? biayaTin : 0) : 0);
  let saldo = pos(t.balance);
  const jual = pos(t.history_sold_amount), tout = pos(t.history_transfer_out_amount);
  if (masuk > 0 && saldo <= 1e-9 * masuk) saldo = 0; // debu floating bukan "masih dipegang"
  let alasanTak: string | null = null;
  if (!(masuk > 0)) alasanTak = saldo > 0 || jual + tout > 0 ? "unit masuk 0 padahal ada saldo/jual (persediaan tak berlabel seluruhnya)" : "token tanpa unit masuk";
  else if (!(masukBerbiaya > 0)) alasanTak = "biaya perolehan kosong (bought_cost & transfer_in_cost 0/kosong)";
  else if (masuk - masukBerbiaya > TOLERANSI_UNIT * masuk) alasanTak = `${Math.round(((masuk - masukBerbiaya) / masuk) * 100)} % unit masuk tanpa biaya diketahui`;
  const diketahui = alasanTak === null;
  // biaya per unit: basis berjalan GMGN (accu) bila ada & konsisten, cadangan modal ÷ unit berbiaya
  const accuQ = n(t.accu_amount), accuC = n(t.accu_cost);
  let biayaRata: number | null = null;
  if (diketahui) biayaRata = accuQ !== null && accuQ > 0 && accuC !== null && accuC > 0 ? (accuC + pos(t.accu_fee)) / accuQ : modal / masukBerbiaya;
  // neraca unit: masuk = keluar tercatat + saldo (± toleransi). Kurang → unit tak berlabel (saldo/keluar tanpa catatan masuk, mis. BUN);
  // lebih → unit KELUAR tanpa catatan jual/transfer (mis. SHROOM RugDalio: saldo 0, jual 0) — hasilnya tak diketahui, BUKAN 0.
  const keluarCatat = jual + tout;
  const selisih = masuk - keluarCatat - saldo;
  const unitTakBerlabel = masuk > 0 && -selisih > masuk * TOLERANSI_UNIT;
  const porsiTanpaLabel = unitTakBerlabel ? -selisih / (keluarCatat + saldo) : 0;
  const hilang = masuk > 0 && selisih > masuk * TOLERANSI_UNIT ? selisih : 0;
  // nilai kini: likuid → usd_value (cadangan harga × saldo); tidak likuid (bukan sampah: ada bukti pasar) → 0
  let nilai: number | null;
  if (saldo <= 0) nilai = 0;
  else if (!tokenLikuid(t)) nilai = 0;
  else { const u = n(t.usd_value); const p = n(t.token?.price); nilai = u !== null ? Math.max(0, u) : p !== null ? saldo * p : null; }
  const modalTerbuka = saldo <= 0 ? 0 : biayaRata === null ? null : biayaRata * saldo;
  const belum = saldo <= 0 ? 0 : nilai === null || modalTerbuka === null ? null : nilai - modalTerbuka;
  let terealisasi: number | null, sumber: NilaiToken["sumberTerealisasi"];
  if (!(keluarCatat > 0)) { terealisasi = hilang > 0 ? null : 0; sumber = hilang > 0 ? null : "nol"; }
  else if (!diketahui) { terealisasi = null; sumber = null; }
  else {
    const rp = n(t.realized_profit);
    if (rp !== null) { terealisasi = rp; sumber = "gmgn"; }
    else { terealisasi = terealisasiRumus(t); sumber = terealisasi === null ? null : "rumus"; }
  }
  return { nilaiUsd: nilai, saldo, biayaRataUnit: biayaRata, modalTerbukaUsd: modalTerbuka, belumUsd: belum, terealisasiUsd: terealisasi, sumberTerealisasi: sumber,
    terjual: keluarCatat > 0, unitTakBerlabel, porsiTanpaLabel, keluarTakTercatatUnit: hilang, modalKeluarTakTercatatUsd: hilang > 0 && biayaRata !== null ? biayaRata * hilang : hilang > 0 ? null : 0, alasanTak };
}

export type Vonis = "UNTUNG" | "UNTUNG_1_TOKEN" | "BELUM_JUAL_UNTUNG" | "RUGI" | "DATA_KURANG";

/** Daftar holdings jendela hasil pengambilan (MENTAH: token halaman batas yang lebih tua dari jendela ikut, disaring ringkasWallet).
 *  tsTertua = last_active_timestamp terkecil (detik) di daftar mentah (cakupan jendela bila terpotong). lengkap = mencapai batas jendela
 *  ("lewatJendela") atau next kosong ("habis"); terpotong = "halaman" (> MAKS_HALAMAN_JENDELA) / "anggaran". */
export interface DaftarHoldings {
  token: TokenHoldings[];
  lengkap: boolean;
  halaman: number;
  berhenti?: "habis" | "lewatJendela" | "halaman" | "anggaran";
  tsTertua?: number | null;
}

export interface PosisiTeratas {
  /** nilaiUsd null = harga/nilai kini tidak ada (BUKAN $0) */
  simbol: string | null; token: string; nilaiUsd: number | null;
  modalUsd: number | null; untungUsd: number | null; untungPct: number | null;
  /** start_holding_at (detik), null bila tidak ada */
  pegangSejak: number | null;
  /** unit tak berlabel: modal memakai biaya rata-rata untuk semua unit (perkiraan) */
  perkiraan?: boolean;
}

export interface TokenTakDinilai { simbol: string | null; token: string; sebab: string; bobotUsd: number }

export interface KontrakBukti {
  metodeVersi: MetodeVersi;
  chain: string;
  wallet: string;
  fetchedAt: number;
  /** kalimat periode: "token aktif 40 hari terakhir, histori penuh per token …" (+ catatan bila daftar terpotong) */
  periode: string;
  /** jendela penilaian (hari) — JENDELA_HARI; absen pada kontrak NILAI-POSISI-1 dua daftar lama (= 30 hari) */
  jendelaHari?: number;
  /** daftar jendela lengkap sampai batas 40 hari (nama lama dipertahankan) */
  lengkapHalaman: boolean;
  /** Σ usd_value posisi terbuka likuid (bukan sampah, bukan kas) di antara token jendela; null bila daftar tidak diambil. Posisi tanpa
   *  harga tidak ikut (bobotnya di cakupan.takLengkap). Posisi terbuka yang terakhir aktif > 40 hari lalu TIDAK ikut (keputusan pemilik) */
  nilaiPosisiUsd: number | null;
  /** posisi terbuka likuid bernilai ≥ MIN_NILAI_POSISI_USD */
  nPosisiTerbuka: number;
  /** token quote/stable likuid (USDC, SOL, WETH, …) — kas, bukan posisi; null bila ada kas yang nilainya tak diketahui */
  kasUsd: number | null;
  /** NAMA LAMA (kompatibilitas): Σ terealisasi TERCATAT token aktif dalam JENDELA 40 hari (realized seumur token — lihat `periode`);
   *  null bila daftar tidak diambil. Hasil unit yang keluar tanpa catatan TIDAK di sini: bobotnya di cakupan.keluarTakTercatat */
  terealisasi30hUsd: number | null;
  /** hari yang tercakup jendela (JENDELA_HARI bila daftar lengkap; lebih pendek bila terpotong) */
  periodeHari: number | null;
  belumTerealisasiUsd: number | null;
  modalTerbukaUsd: number | null;
  posisiTeratas: PosisiTeratas[];
  konsentrasi: {
    /** nilai posisi terbesar ÷ nilai posisi */
    porsiPosisiTerbesar: number | null;
    posisiTerbesar: { simbol: string | null; token: string; nilaiUsd: number } | null;
    /** token dengan untung (terealisasi periode + belum) terbesar */
    untungTerbaik: { simbol: string | null; token: string; untungUsd: number } | null;
    /** total untung tanpa token terbaik */
    untungTanpaTerbaikUsd: number | null;
  };
  /** token ditutup untung ÷ token ditutup (jendela), % — hanya token yang SEMUA unit keluarnya tercatat */
  menangPct: number | null;
  nTokenDitutup: number;
  cakupan: {
    /** daftar jendela: halaman diambil, lengkap/terpotong (berhenti: lewatJendela | habis | halaman | anggaran), awal jendela efektif (detik);
     *  luarJendela = token (ledger digabung) yang terakhir aktif sebelum awal jendela — terambil di halaman batas, TIDAK dihitung */
    jendela: {
      hari: number; dariTs: number | null; halaman: number; lengkap: boolean; terpotong: boolean; berhenti: string | null;
      luarJendela: { nToken: number; nilaiGmgnUsd: number }; tanpaWaktu: number;
    } | null;
    /** token sampah dibuang: nilai menurut GMGN & modal tercatat GMGN (rug beli Fomo Robinhood yang tak pernah dijual bisa ada di sini) */
    sampah: { nToken: number; nilaiGmgnUsd: number; modalGmgnUsd: number };
    /** token bukan sampah yang (sebagian) untungnya tak diketahui — bobot ketidakpastian (lihat header langkah 2) */
    takLengkap: { nToken: number; nilaiUsd: number; bobotUsd: number; top: TokenTakDinilai[] };
    /** posisi/token dengan unit tak berlabel (modal = biaya rata-rata × semua unit, perkiraan); bobot = porsi unit tak berlabel × |untung| */
    unitTakBerlabel: { nToken: number; nilaiUsd: number; bobotUsd: number };
    /** token aktif yang unitnya keluar tanpa catatan jual/transfer; modalUsd = biaya rata-rata × unit itu (hasilnya tak diketahui) */
    keluarTakTercatat: { nToken: number; modalUsd: number };
    /** posisi tak likuid yang tetap dinilai (ada bukti pasar: beli swap / jual material) — nilai kini 0 */
    tanpaLikuiditasDijual: number;
    /** ledger GMGN berbeda untuk mint yang sama yang dijumlahkan (mis. ALLINU Solana: dua catatan histori) */
    ledgerDigabung: number;
    /** sumber angka terealisasi token aktif: realized_profit GMGN vs rumus cadangan */
    sumberTerealisasi: { gmgn: number; rumus: number };
    /** panggilan GMGN wallet ini (halaman holdings jendela 40 hari) */
    panggilan: number;
    catatan: string;
  };
  dataCukup: { ok: boolean; alasan: string[]; ambang: { minTokenDinilai: number; minHariTerealisasi: number; porsiTakDinilaiMaks: number; status: string } };
  vonis: Vonis;
  alasan: string[];
  // ── nama lama (pembaca & kolom DB dompet_nilai_chain) ──
  /** = terealisasi30hUsd (jendela 40 hari) */
  terealisasiUsd: number | null;
  /** = modalTerbukaUsd */
  modalUsd: number | null;
  /** token dinilai BERMAKNA (|untung| ≥ $1, nilai ≥ $1 atau modal ≥ $1; debu tidak dihitung) */
  nTokenDinilai: number;
  /** token jendela dinilai yang punya unit keluar (jual/transfer keluar) */
  nTokenTerjual: number;
  /** = konsentrasi.untungTanpaTerbaikUsd (0 bila tak diketahui) */
  tanpaTerbaikUsd: number;
  /** = konsentrasi.untungTerbaik (usd = untung) */
  terbesar: { simbol: string | null; token: string; usd: number } | null;
}

export interface InputRingkas {
  chain: string; wallet: string; fetchedAt: number;
  /** daftar jendela 40 hari (mentah; disaring last_active ≥ awal jendela di sini) */
  jendela?: DaftarHoldings | null;
  /** BENTUK LAMA (uji & pemanggil lama): satu daftar sebagai daftar jendela, lengkap = lengkapHalaman */
  token?: TokenHoldings[];
  lengkapHalaman?: boolean;
  /** diabaikan (BELI-SENDIRI-3: kejadian per token) — dibiarkan supaya pemanggil lama tetap terkompilasi */
  kejadian?: unknown;
  panggilan?: number;
}

/** Kunci token ternormalisasi (EVM huruf kecil, Solana apa adanya). */
const kunciToken = (chain: string, t: TokenHoldings): string => normWallet(chain, String(t.token?.token_address ?? ""));
/** Kunci LEDGER GMGN: mint + start_holding_at. GMGN bisa mengirim >1 catatan berbeda untuk mint yang sama (ALLINU/NEAR/DKNG/PEPE di
 *  daftar aktif RugDalio Solana: catatan kedua start 0, histori lain) — itu ledger berbeda, dijumlahkan. Catatan dengan kunci ledger SAMA
 *  = tumpang tindih kursor / salinan di daftar lain → satu saja (daftar terbuka didahulukan). */
const kunciLedger = (chain: string, t: TokenHoldings): string => `${kunciToken(chain, t)}|${n0(t.start_holding_at)}`;

const bulat = (x: number) => Math.round(x * 100) / 100;
const bulatN = (x: number | null) => (x === null ? null : bulat(x));
const usdS = (x: number) => `${x < 0 ? "−" : "+"}$${Math.abs(Math.round(x)).toLocaleString("id-ID")}`;

const FIELD_JUMLAH: Array<keyof TokenHoldings> = ["balance", "usd_value", "accu_amount", "accu_cost", "accu_fee",
  "history_bought_amount", "history_bought_cost", "history_bought_fee", "history_transfer_in_amount", "history_transfer_in_cost",
  "history_sold_amount", "history_sold_income", "history_sold_fee", "history_transfer_out_amount", "history_transfer_out_income", "history_transfer_out_fee",
  "history_total_buys", "history_total_sells", "history_total_transfer_ins", "history_total_transfer_outs", "realized_profit", "unrealized_profit"];

/** FUNGSI MURNI: jumlahkan beberapa ledger GMGN satu mint menjadi satu catatan. Field jumlah: Σ (kosong di SEMUA ledger → kosong;
 *  realized_profit kosong di salah satu ledger → kosong, terealisasi memakai rumus atas jumlah). Waktu: start = terkecil > 0,
 *  last_active = terbesar, end = 0 bila masih ada saldo. Metadata token dari ledger bersaldo terbesar. */
export function gabungLedger(daftar: TokenHoldings[]): TokenHoldings {
  if (daftar.length === 1) return daftar[0]!;
  const utama = [...daftar].sort((a, b) => pos(b.balance) - pos(a.balance))[0]!;
  const out: TokenHoldings = { token: utama.token };
  for (const f of FIELD_JUMLAH) {
    const v = daftar.map((t) => n(t[f]));
    if (v.every((x) => x === null)) continue;
    if (f === "realized_profit" && v.some((x) => x === null)) continue;
    (out as Record<string, unknown>)[f] = v.reduce<number>((s, x) => s + (x ?? 0), 0);
  }
  const mulai = daftar.map((t) => n0(t.start_holding_at)).filter((x) => x > 0);
  out.start_holding_at = mulai.length ? Math.min(...mulai) : 0;
  out.last_active_timestamp = Math.max(0, ...daftar.map((t) => n0(t.last_active_timestamp)));
  out.end_holding_at = pos(out.balance) > 0 ? 0 : Math.max(0, ...daftar.map((t) => n0(t.end_holding_at)));
  return out;
}

/** FUNGSI MURNI: daftar jendela → satu catatan per mint tanpa dobel. Kunci ledger (mint|start_holding_at) sama = tumpang tindih kursor →
 *  satu (yang pertama). Ledger berbeda untuk mint yang sama dijumlahkan (gabungLedger). nLedger = ledger yang dijumlahkan. */
export function gabungDaftar(chain: string, daftar: TokenHoldings[]): Array<{ t: TokenHoldings; nLedger: number }> {
  const ledger = new Map<string, TokenHoldings>();
  for (const t of daftar) { const k = kunciLedger(chain, t); if (kunciToken(chain, t) && !ledger.has(k)) ledger.set(k, t); }
  const perMint = new Map<string, TokenHoldings[]>();
  for (const t of ledger.values()) { const m = kunciToken(chain, t); const l = perMint.get(m); if (l) l.push(t); else perMint.set(m, [t]); }
  return [...perMint.values()].map((l) => ({ t: gabungLedger(l), nLedger: l.length }));
}

/** Awal jendela (detik epoch) untuk waktu pengambilan fetchedAt (ms). */
export const batasJendelaTs = (fetchedAt: number): number => Math.floor((fetchedAt - JENDELA_MS) / 1000);

/** FUNGSI MURNI: ringkas satu wallet-chain → KONTRAK BUKTI. */
export function ringkasWallet(inp: InputRingkas): KontrakBukti {
  const lama = inp.token !== undefined && inp.jendela === undefined;
  const lengkapLama = inp.lengkapHalaman !== false;
  const dMentah: DaftarHoldings | null = lama ? { token: inp.token!, lengkap: lengkapLama, halaman: 1, berhenti: lengkapLama ? "habis" : "halaman" } : inp.jendela ?? null;
  // daftar yang tak satu halaman pun terambil (anggaran habis) = tidak diambil → semua angka null (BUKAN 0)
  const dJ: DaftarHoldings | null = dMentah && (dMentah.lengkap || dMentah.halaman > 0) ? dMentah : null;
  const batasTs = batasJendelaTs(inp.fetchedAt);
  // awal jendela efektif: lengkap → batas 40 hari; terpotong → sejak last_active terlama yang terlihat (urutan menurun)
  let dariTs: number | null = null;
  if (dJ) {
    if (dJ.lengkap) dariTs = batasTs;
    else {
      const ts = dJ.tsTertua ?? (dJ.token.map((t) => n0(t.last_active_timestamp)).filter((x) => x > 0).reduce((a, b) => Math.min(a, b), Infinity));
      dariTs = ts !== null && Number.isFinite(ts) && ts > 0 ? Math.max(batasTs, ts) : null;
    }
  }
  const periodeHari = dariTs === null ? null : Math.min(JENDELA_HARI, Math.max(0, (inp.fetchedAt / 1000 - dariTs) / 86_400));
  // saring jendela SESUDAH ledger digabung (last_active = terbesar): token yang terakhir aktif sebelum awal jendela TIDAK dihitung sama
  // sekali (posisi terbuka lama juga — keputusan pemilik); catatan tanpa waktu ikut (hadir di daftar jendela)
  const luar = { nToken: 0, nilaiGmgnUsd: 0 };
  let tanpaWaktu = 0;
  const gabung = gabungDaftar(inp.chain, dJ?.token ?? []).filter(({ t }) => {
    const ts = n0(t.last_active_timestamp);
    if (!(ts > 0)) { tanpaWaktu++; return dariTs !== null; }
    if (dariTs !== null && ts >= dariTs) return true;
    luar.nToken++; luar.nilaiGmgnUsd += Math.max(0, n0(t.usd_value));
    return false;
  });

  const sampah = { nToken: 0, nilaiGmgnUsd: 0, modalGmgnUsd: 0 };
  // ketidakpastian per token (satu entri per token, sebab digabung)
  const tak: TokenTakDinilai[] = [];
  let takNilai = 0;
  const berlabel = { nToken: 0, nilaiUsd: 0, bobotUsd: 0 };
  const keluarTak = { nToken: 0, modalUsd: 0 };
  let tanpaLikDijual = 0, ledgerDigabung = 0;
  const sumberTer = { gmgn: 0, rumus: 0 };
  let nilaiPosisi = 0, nPosisi = 0, kas = 0, kasTak = false, modalTerbuka = 0, belum = 0, terealisasi = 0;
  let adaBelumNull = false, nBelumDiketahui = 0, nModalDiketahui = 0;
  type Baris = { t: TokenHoldings; v: NilaiToken; aktif: boolean; untung: number; bagTer: number | null; bagBelum: number | null; ragu: number };
  const dinilai: Baris[] = [];
  const posisi: Array<{ t: TokenHoldings; v: NilaiToken }> = [];
  for (const { t, nLedger } of gabung) {
    const quote = tokenQuote(inp.chain, t.token?.token_address, t.token?.symbol);
    if (tokenSampah(t)) { sampah.nToken++; sampah.nilaiGmgnUsd += Math.max(0, n0(t.usd_value)); sampah.modalGmgnUsd += modalSeumur(t); continue; }
    const v = nilaiToken(t);
    if (quote) { if (v.saldo > 0) { if (v.nilaiUsd === null) kasTak = true; else kas += v.nilaiUsd; } continue; }
    if (nLedger > 1) ledgerDigabung += nLedger;
    // semua token di sini aktif dalam jendela (disaring di atas): terealisasi seumur token ikut, posisi terbuka ikut nilai posisi
    const aktif = true;
    const terbuka = v.saldo > 0;
    if (terbuka && !tokenLikuid(t)) tanpaLikDijual++;
    if (terbuka) {
      if (v.nilaiUsd !== null) { nilaiPosisi += v.nilaiUsd; if (v.nilaiUsd >= MIN_NILAI_POSISI_USD) nPosisi++; }
      posisi.push({ t, v });
    }
    const bagTer = aktif && v.terealisasiUsd !== null ? v.terealisasiUsd : null;
    const bagBelum = terbuka && v.belumUsd !== null ? v.belumUsd : null;
    // bobot ketidakpastian token ini (lihat header langkah 2)
    let bobot = 0;
    const sebab: string[] = [];
    if (terbuka && v.belumUsd === null) { bobot += v.nilaiUsd ?? v.modalTerbukaUsd ?? 0; sebab.push(v.alasanTak ?? "harga/nilai kini tidak ada"); }
    if (aktif && v.terealisasiUsd === null && v.alasanTak !== null) { bobot += Math.abs(n0(t.realized_profit)); if (!sebab.length) sebab.push(v.alasanTak); }
    if (aktif && v.keluarTakTercatatUnit > 0) {
      const m = v.modalKeluarTakTercatatUsd ?? 0;
      bobot += m; keluarTak.nToken++; keluarTak.modalUsd += m;
      const masuk = pos(t.history_bought_amount) + pos(t.history_transfer_in_amount);
      sebab.push(`${Math.round((v.keluarTakTercatatUnit / Math.max(masuk, 1e-12)) * 100)} % unit keluar tanpa catatan jual/transfer (modal $${Math.round(m).toLocaleString("id-ID")})`);
    }
    let ragu = 0;
    if (v.unitTakBerlabel && (terbuka || aktif)) {
      ragu = v.porsiTanpaLabel * (Math.abs(bagTer ?? 0) + Math.abs(bagBelum ?? 0));
      bobot += ragu;
      berlabel.nToken++; berlabel.nilaiUsd += terbuka ? v.nilaiUsd ?? 0 : 0; berlabel.bobotUsd += ragu;
      if (ragu > 0) sebab.push(`${Math.round(v.porsiTanpaLabel * 100)} % unit tanpa catatan masuk (modal = biaya rata-rata, perkiraan)`);
    }
    if (bobot > 0 || (terbuka && v.belumUsd === null) || (aktif && v.terealisasiUsd === null)) {
      if (terbuka && v.belumUsd === null) takNilai += v.nilaiUsd ?? 0;
      tak.push({ simbol: t.token?.symbol ?? null, token: String(t.token?.token_address ?? ""), sebab: sebab.join("; ") || "tak lengkap", bobotUsd: bobot });
    }
    if (terbuka) {
      if (v.belumUsd === null) adaBelumNull = true;
      else { belum += v.belumUsd; nBelumDiketahui++; }
      if (v.modalTerbukaUsd !== null) { modalTerbuka += v.modalTerbukaUsd; nModalDiketahui++; }
    }
    if (bagTer !== null) {
      terealisasi += bagTer;
      if (v.sumberTerealisasi === "gmgn") sumberTer.gmgn++; else if (v.sumberTerealisasi === "rumus") sumberTer.rumus++;
    }
    // token dinilai = ada bagian untung yang diketahui (bagian yang tak diketahui berada di bobot ketidakpastian, tidak dihitung 0)
    if ((terbuka || aktif) && (bagTer !== null || bagBelum !== null)) dinilai.push({ t, v, aktif, untung: (bagTer ?? 0) + (bagBelum ?? 0), bagTer, bagBelum, ragu });
  }
  const terealisasi30h = dJ === null ? null : terealisasi;
  const belumTotal = posisi.length === 0 ? (dJ ? 0 : null) : nBelumDiketahui > 0 ? belum : null;
  const nilaiPosisiUsd = dJ ? nilaiPosisi : null;
  // modal terbuka: tanpa posisi = 0 (daftar diambil); ada posisi tetapi tak satu pun modalnya diketahui = null (BUKAN 0)
  const modalTerbukaTotal = posisi.length === 0 ? (dJ ? 0 : null) : nModalDiketahui > 0 ? modalTerbuka : null;

  // posisi teratas (nilai turun; tanpa harga di akhir)
  const urutPosisi = [...posisi].sort((a, b) => (b.v.nilaiUsd ?? -1) - (a.v.nilaiUsd ?? -1));
  const posisiTeratas: PosisiTeratas[] = urutPosisi.slice(0, N_POSISI_TERATAS).map(({ t, v }) => ({
    simbol: t.token?.symbol ?? null, token: String(t.token?.token_address ?? ""), nilaiUsd: bulatN(v.nilaiUsd),
    modalUsd: bulatN(v.modalTerbukaUsd), untungUsd: bulatN(v.belumUsd),
    untungPct: v.belumUsd !== null && v.modalTerbukaUsd !== null && v.modalTerbukaUsd > 0 ? bulat((v.belumUsd / v.modalTerbukaUsd) * 100) : null,
    pegangSejak: n0(t.start_holding_at) > 0 ? n0(t.start_holding_at) : null, ...(v.unitTakBerlabel ? { perkiraan: true } : {}),
  }));
  const terbesarP = urutPosisi[0] && urutPosisi[0].v.nilaiUsd !== null ? urutPosisi[0] : undefined;
  // konsentrasi untung: token terbaik (terealisasi periode + belum, bagian yang diketahui)
  const total = (terealisasi30h ?? 0) + (belumTotal ?? 0);
  const terbaik = [...dinilai].filter((b) => b.untung > 0).sort((a, b) => b.untung - a.untung)[0];
  const tanpaTerbaik = total - (terbaik ? terbaik.untung : 0);
  // token ditutup dalam periode: aktif, unit keluar SEMUANYA tercatat, terealisasi diketahui, saldo habis (atau sisa debu / tak likuid)
  const ditutup = dinilai.filter((b) => b.aktif && b.v.terjual && b.v.keluarTakTercatatUnit === 0 && b.bagTer !== null && (b.v.saldo <= 0 || (b.v.nilaiUsd ?? 0) < MIN_NILAI_POSISI_USD));
  const menang = ditutup.filter((b) => (b.bagTer ?? 0) > 0).length;
  const nTerjual = dinilai.filter((b) => b.aktif && b.v.terjual).length;
  // token bermakna (debu tidak memenuhi syarat jumlah token)
  const nBermakna = dinilai.filter((b) => Math.abs(b.untung) >= 1 || (b.v.nilaiUsd ?? 0) >= 1 || modalSeumur(b.t) >= 1).length;

  // bobot ketidakpastian vs Σ|untung| bagian yang PASTI — ketidakpastian tidak boleh membalik vonis diam-diam
  const bobotTak = tak.reduce((s, x) => s + x.bobotUsd, 0);
  const bobotDinilai = dinilai.reduce((s, b) => s + Math.max(0, Math.abs(b.bagTer ?? 0) + Math.abs(b.bagBelum ?? 0) - b.ragu), 0);
  const takTerlaluBesar = bobotTak > 0 && (bobotDinilai <= 0 || bobotTak > PORSI_TAK_DINILAI_MAKS_USULAN * bobotDinilai);
  const topTak = [...tak].sort((a, b) => b.bobotUsd - a.bobotUsd).slice(0, 5).map((x) => ({ ...x, bobotUsd: bulat(x.bobotUsd) }));

  const alasanCukup: string[] = [];
  const sebabPotong = dJ?.berhenti === "anggaran" ? "anggaran panggilan habis" : `> ${MAKS_HALAMAN_JENDELA} halaman`;
  if (!dJ) alasanCukup.push(`daftar token ${JENDELA_HARI} hari tidak diambil — nilai posisi & untung tak diketahui`);
  else if (periodeHari === null) alasanCukup.push(`daftar token ${JENDELA_HARI} hari terpotong (${sebabPotong}) tanpa tanggal aktivitas — jendela tak diketahui`);
  else if (periodeHari < MIN_HARI_TEREALISASI_USULAN) alasanCukup.push(`daftar token ${JENDELA_HARI} hari terpotong (${sebabPotong}): jendela ${periodeHari.toFixed(1)} hari < ${MIN_HARI_TEREALISASI_USULAN} hari (ambang usulan)`);
  if (nBermakna < MIN_TOKEN_DINILAI_USULAN) alasanCukup.push(`token dinilai ${nBermakna} < ${MIN_TOKEN_DINILAI_USULAN} (ambang usulan)`);
  if (takTerlaluBesar) alasanCukup.push(`ketidakpastian berbobot $${Math.round(bobotTak).toLocaleString("id-ID")} > ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} % dari Σ|untung| pasti $${Math.round(bobotDinilai).toLocaleString("id-ID")} (terbesar: ${topTak.slice(0, 3).map((x) => `${x.simbol ?? x.token.slice(0, 6)} — ${x.sebab}`).join("; ")})`);
  const dataCukup = { ok: alasanCukup.length === 0, alasan: alasanCukup,
    ambang: { minTokenDinilai: MIN_TOKEN_DINILAI_USULAN, minHariTerealisasi: MIN_HARI_TEREALISASI_USULAN, porsiTakDinilaiMaks: PORSI_TAK_DINILAI_MAKS_USULAN, status: "USULAN, belum tervalidasi" } };

  // urutan vonis (spesifikasi): DATA_KURANG → UNTUNG → BELUM_JUAL_UNTUNG → UNTUNG_1_TOKEN → RUGI
  const alasan: string[] = [];
  let vonis: Vonis;
  const ter = terealisasi30h ?? 0;
  const ringkasAngka = `nilai posisi $${Math.round(nilaiPosisiUsd ?? 0).toLocaleString("id-ID")}, belum terealisasi ${usdS(belumTotal ?? 0)}, terealisasi ${usdS(ter)}`;
  if (!dataCukup.ok) { vonis = "DATA_KURANG"; alasan.push(...alasanCukup); }
  else if (total > 0 && tanpaTerbaik >= 0) { vonis = "UNTUNG"; alasan.push(`${ringkasAngka}, tanpa token terbaik ${usdS(tanpaTerbaik)}`); }
  else if (total > 0 && ter <= 0) { vonis = "BELUM_JUAL_UNTUNG"; alasan.push(`${ringkasAngka}: untung hanya belum dijual, bergantung ${terbaik?.t.token?.symbol ?? "?"} (tanpa itu ${usdS(tanpaTerbaik)})`); }
  else if (total > 0) { vonis = "UNTUNG_1_TOKEN"; alasan.push(`untung ${usdS(total)} bergantung ${terbaik?.t.token?.symbol ?? "?"} (${usdS(terbaik?.untung ?? 0)}); tanpa itu ${usdS(tanpaTerbaik)}`); }
  else { vonis = "RUGI"; alasan.push(`${ringkasAngka}, total ${usdS(total)}`); }
  if (adaBelumNull) alasan.push(`${tak.filter((x) => x.bobotUsd > 0).length} token untungnya (sebagian) tak diketahui, bobot $${Math.round(bobotTak).toLocaleString("id-ID")}`);
  if (bobotTak > 0) alasan.push(`ketidakpastian $${Math.round(bobotTak).toLocaleString("id-ID")} = ${bobotDinilai > 0 ? Math.round((bobotTak / bobotDinilai) * 100) : "?"} % dari Σ|untung| pasti $${Math.round(bobotDinilai).toLocaleString("id-ID")} (batas ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} %)`);
  if (keluarTak.nToken) alasan.push(`${keluarTak.nToken} token keluar tanpa catatan jual/transfer (modal $${Math.round(keluarTak.modalUsd).toLocaleString("id-ID")}, hasil tak diketahui — tidak dihitung 0)`);
  if (berlabel.nToken) alasan.push(`${berlabel.nToken} token dengan unit tak berlabel (modal perkiraan biaya rata-rata), nilai $${Math.round(berlabel.nilaiUsd).toLocaleString("id-ID")}, bobot asumsi $${Math.round(berlabel.bobotUsd).toLocaleString("id-ID")}`);
  if (sampah.nToken) alasan.push(`${sampah.nToken} token sampah dibuang (tanpa likuiditas/honeypot, tanpa bukti pasar), nilai GMGN $${Math.round(sampah.nilaiGmgnUsd).toLocaleString("id-ID")}, modal GMGN $${Math.round(sampah.modalGmgnUsd).toLocaleString("id-ID")}`);
  if (luar.nToken) alasan.push(`${luar.nToken} token terakhir aktif sebelum awal jendela ${JENDELA_HARI} hari (halaman batas) — tidak dihitung (nilai GMGN $${Math.round(luar.nilaiGmgnUsd).toLocaleString("id-ID")})`);

  const terpotong = !!dJ && !dJ.lengkap;
  const periode = `token aktif ${JENDELA_HARI} hari terakhir, histori penuh per token`
    + (terpotong ? ` — DAFTAR TERPOTONG (${sebabPotong}, ${dJ!.halaman} halaman): jendela dipersempit ke token aktif ${periodeHari === null ? "?" : periodeHari.toFixed(1)} hari terakhir` : "")
    + `; nilai posisi = posisi terbuka likuid di antara token itu; terealisasi = realized_profit TERCATAT seumur token itu (bukan hanya penjualan dalam jendela); `
    + `token yang terakhir aktif > ${JENDELA_HARI} hari lalu (termasuk posisi terbuka lama) TIDAK dihitung — keputusan pemilik 3 Okt 2026`;
  const untungTerbaik = terbaik ? { simbol: terbaik.t.token?.symbol ?? null, token: String(terbaik.t.token?.token_address ?? ""), untungUsd: bulat(terbaik.untung) } : null;
  return {
    metodeVersi: METODE_VERSI, chain: inp.chain, wallet: inp.wallet, fetchedAt: inp.fetchedAt, periode, jendelaHari: JENDELA_HARI, lengkapHalaman: !!dJ?.lengkap,
    nilaiPosisiUsd: bulatN(nilaiPosisiUsd), nPosisiTerbuka: nPosisi, kasUsd: kasTak ? null : bulat(kas),
    terealisasi30hUsd: bulatN(terealisasi30h), periodeHari: periodeHari === null ? null : bulat(periodeHari),
    belumTerealisasiUsd: bulatN(belumTotal), modalTerbukaUsd: bulatN(modalTerbukaTotal),
    posisiTeratas,
    konsentrasi: {
      porsiPosisiTerbesar: terbesarP && nilaiPosisi > 0 ? (terbesarP.v.nilaiUsd ?? 0) / nilaiPosisi : null,
      posisiTerbesar: terbesarP ? { simbol: terbesarP.t.token?.symbol ?? null, token: String(terbesarP.t.token?.token_address ?? ""), nilaiUsd: bulat(terbesarP.v.nilaiUsd ?? 0) } : null,
      untungTerbaik, untungTanpaTerbaikUsd: dinilai.length ? bulat(tanpaTerbaik) : null,
    },
    menangPct: ditutup.length ? (menang / ditutup.length) * 100 : null, nTokenDitutup: ditutup.length,
    cakupan: {
      jendela: dMentah ? { hari: JENDELA_HARI, dariTs, halaman: dMentah.halaman, lengkap: dMentah.lengkap, terpotong: !dMentah.lengkap, berhenti: dMentah.berhenti ?? null,
        luarJendela: { nToken: luar.nToken, nilaiGmgnUsd: bulat(luar.nilaiGmgnUsd) }, tanpaWaktu } : null,
      sampah: { nToken: sampah.nToken, nilaiGmgnUsd: bulat(sampah.nilaiGmgnUsd), modalGmgnUsd: bulat(sampah.modalGmgnUsd) },
      takLengkap: { nToken: tak.length, nilaiUsd: bulat(takNilai), bobotUsd: bulat(bobotTak), top: topTak },
      unitTakBerlabel: { nToken: berlabel.nToken, nilaiUsd: bulat(berlabel.nilaiUsd), bobotUsd: bulat(berlabel.bobotUsd) },
      keluarTakTercatat: { nToken: keluarTak.nToken, modalUsd: bulat(keluarTak.modalUsd) },
      tanpaLikuiditasDijual: tanpaLikDijual, ledgerDigabung, sumberTerealisasi: sumberTer, panggilan: inp.panggilan ?? dMentah?.halaman ?? 0,
      catatan: "beli swap & transfer masuk = perolehan (seperti GMGN & aplikasi Fomo); token sampah (likuiditas < $1.000/tidak ada atau honeypot tak pernah dijual, tanpa beli swap/jual material) dibuang dari semua angka; kas (USDC/SOL/WETH…) bukan posisi; unit keluar tanpa catatan & unit tanpa catatan masuk = ketidakpastian (bobot), bukan 0",
    },
    dataCukup, vonis, alasan,
    terealisasiUsd: bulatN(terealisasi30h), modalUsd: bulatN(modalTerbukaTotal),
    nTokenDinilai: nBermakna, nTokenTerjual: nTerjual, tanpaTerbaikUsd: dinilai.length ? bulat(tanpaTerbaik) : 0,
    terbesar: untungTerbaik ? { simbol: untungTerbaik.simbol, token: untungTerbaik.token, usd: untungTerbaik.untungUsd } : null,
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

/** Fetcher sungguhan: holdings lewat permintaan bertanda tangan (dagang/gmgnTrade). */
export const fetcherBawaan: FetcherGmgn = async (req) => {
  const { permintaanTandaTangan } = await import("../dagang/gmgnTrade.js");
  const r = await permintaanTandaTangan("GET", req.jalur, req.query, null);
  if (r.http === 0) throw new Error(r.msg || "permintaan bertanda tangan gagal");
  let body: unknown = r.data !== null ? { code: r.code, data: r.data } : null;
  if (body === null) { try { body = JSON.parse(r.raw); } catch { body = { code: r.code, msg: r.msg }; } }
  return { http: r.http, body };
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
   *  AnggaranHabis: daftar yang sedang diambil → lengkap=false. */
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
        // mundur yang melewati batas waktu wallet → anggaran habis (wallet selesai dengan kontrak), bukan dibatalkan watchdog
        if (o.anggaran && o.kini() + jeda >= o.anggaran.sampaiMs) throw new AnggaranHabis(`anggaran waktu wallet habis (mundur 429 ${Math.round(jeda / 1000)} dtk melewati batas)`);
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

/** Query holdings daftar jendela (lihat header langkah 1): terakhir aktif dulu, posisi ditutup ikut, tanpa saringan 30 hari GMGN. */
export function queryHoldings(chain: ChainNilai, wallet: string): Record<string, string | number> {
  return { chain: chainApi(chain), wallet_address: wallet, limit: 50, order_by: "last_active_timestamp", direction: "desc", hide_airdrop: "false", tx30d: "false", sellout: "true", showsmall: "true" };
}

/** Daftar jendela dipaginasi (urut last_active turun). BERHENTI (lengkap) begitu satu halaman memuat token dengan last_active_timestamp
 *  < batasTs ("lewatJendela"; seluruh isi halaman itu disimpan, ringkasWallet membuang yang lebih tua) atau next kosong ("habis").
 *  > maksHalaman (bawaan MAKS_HALAMAN_JENDELA) → lengkap=false "halaman"; anggaran habis → lengkap=false "anggaran" dengan isi sebagian.
 *  Gagal (jaringan, 5xx, list bukan array) → lempar (wallet gagal utuh). */
export async function ambilHoldings(chain: ChainNilai, wallet: string, o: OpsiAmbil, opsi: { batasTs: number; maksHalaman?: number }): Promise<DaftarHoldings> {
  const out: TokenHoldings[] = [];
  const sudah = new Set<string>();
  const maks = opsi.maksHalaman ?? MAKS_HALAMAN_JENDELA;
  let cursor = "", halaman = 0, tsTertua: number | null = null;
  const hasil = (lengkap: boolean, berhenti: NonNullable<DaftarHoldings["berhenti"]>): DaftarHoldings => ({ token: out, lengkap, halaman, berhenti, tsTertua });
  for (;;) {
    if (halaman >= maks) return hasil(false, "halaman");
    const query = queryHoldings(chain, wallet);
    if (cursor) query.cursor = cursor;
    let d: Record<string, unknown>;
    try { d = await panggilGmgn({ jalur: JALUR_HOLDINGS, bertandaTangan: true, query }, o); }
    catch (err) { if (err instanceof AnggaranHabis) return hasil(false, "anggaran"); throw err; }
    halaman++;
    if (!Array.isArray(d.list)) throw new Error(`bentuk respons ${JALUR_HOLDINGS}: list bukan array (halaman ${halaman})`);
    const list = d.list as TokenHoldings[];
    let lewatJendela = false;
    for (const t of list) {
      const ts = n0(t.last_active_timestamp);
      if (ts > 0) { tsTertua = tsTertua === null ? ts : Math.min(tsTertua, ts); if (ts < opsi.batasTs) lewatJendela = true; }
      // tumpang tindih kursor = kunci LEDGER sama (mint|start_holding_at); catatan berbeda untuk mint yang sama = ledger lain → disimpan
      const k = kunciToken(chain, t) ? kunciLedger(chain, t) : "";
      if (k && sudah.has(k)) continue;
      if (k) sudah.add(k);
      out.push(t);
    }
    if (lewatJendela) return hasil(true, "lewatJendela");
    cursor = kursorBerikut(d);
    if (!cursor || !list.length) return hasil(true, "habis");
  }
}

/** Ambil & ringkas satu wallet-chain: SATU daftar jendela 40 hari (anggaran wallet). Melempar bila pengambilan gagal sementara atau tick
 *  harus berhenti (wallet gagal UTUH, hasil lama tetap). */
export async function nilaiSatuWallet(chain: ChainNilai, wallet: string, o: OpsiAmbil): Promise<KontrakBukti> {
  const fetchedAt = o.kini();
  const jendela = await ambilHoldings(chain, wallet, o, { batasTs: batasJendelaTs(fetchedAt) });
  if (!jendela.lengkap) logger.info(`nilai-dompet-chain: ${chain} ${wallet} daftar ${JENDELA_HARI} hari terpotong — ${jendela.halaman} hal (${jendela.berhenti}), jendela dipersempit`);
  return ringkasWallet({ chain, wallet, fetchedAt, jendela, panggilan: jendela.halaman });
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

/** Kelompok prioritas antre (perintah pemilik 3 Okt 2026), kecil = lebih dulu. */
export const KELOMPOK_ANTRE = { PILIHAN: 0, CONVICTION: 1, ROSTER_FOMO: 2, PRA_PUMP: 3 } as const;
export type KelompokAntre = (typeof KELOMPOK_ANTRE)[keyof typeof KELOMPOK_ANTRE];
export interface KandidatDompet { chain: ChainNilai; wallet: string; prioritas?: boolean; kelompok?: KelompokAntre }

/** Kandidat wallet-chain per KELOMPOK prioritas (urutan dalam kelompok = urutan sumber; wallet di beberapa sumber → kelompok terkecil):
 *   0 PILIHAN     — kv dompet_pilihan ∪ config dompetPilihan.wallets (pilihan boss; `prioritas`);
 *   1 CONVICTION  — fomo_wallet "dipercaya" milik handle trader conviction utama (kv trader_inti ∪ kv trader_kelas);
 *   2 ROSTER_FOMO — kv dompet_roster, lalu fomo_wallet "dipercaya" lainnya;
 *   3 PRA_PUMP    — dompet_skor INSIDER/ALPHA & pembeli-dasar ≥ 2 runner.
 *  Tingkat "cocok" (cocok ukuran — belum pasti) TIDAK dinilai: tak ada konsumen yang memakainya, hemat kuota GMGN. Wallet bahaya
 *  (kv dompet_bahaya, 3 Okt 2026) dibuang: tidak pernah bagus, tidak perlu menghabiskan kuota. */
export function kandidatDompetChain(db: Database.Database = getDb()): KandidatDompet[] {
  const out = new Map<string, KandidatDompet>();
  const pasang = (c: unknown, w: unknown, kelompok: KelompokAntre) => {
    const chain = chainInternal(String(c ?? ""));
    if (!chain || !w || typeof w !== "string" || !w.trim()) return;
    const wallet = normWallet(chain, w);
    const k = `${chain}|${wallet}`;
    if (out.has(k)) return; // sudah di kelompok yang lebih dulu
    if (cariBahaya(chain, wallet, db)) return; // 3 Okt 2026: wallet rugger (kv dompet_bahaya) tidak diantre penilai — tidak pernah bagus
    out.set(k, kelompok === KELOMPOK_ANTRE.PILIHAN ? { chain, wallet, prioritas: true, kelompok } : { chain, wallet, kelompok });
  };
  for (const r of daftarKv(kvJson<unknown>(db, "dompet_pilihan", []))) pasang(r.chain, r.wallet, KELOMPOK_ANTRE.PILIHAN);
  try { for (const w of getConfig().dompetPilihan.wallets) pasang(w.chain, w.wallet, KELOMPOK_ANTRE.PILIHAN); } catch { /* config uji */ }
  let dipercaya: Array<{ handle: string; chain: string; wallet: string }> = [];
  try { dipercaya = walletFomoDipercayaSinkron(db); } catch (err) { logger.debug(`nilai-dompet-chain: fomo_wallet tak terbaca — ${String(err).slice(0, 80)}`); }
  const handleInti = new Set<string>([
    ...kvJson<unknown[]>(db, "trader_inti", []).map((h) => String(h)),
    ...Object.keys(kvJson<Record<string, unknown>>(db, "trader_kelas", {})),
  ].map((h) => h.replace(/^@/, "").trim().toLowerCase()).filter(Boolean));
  for (const r of dipercaya) if (handleInti.has(r.handle.replace(/^@/, "").trim().toLowerCase())) pasang(r.chain, r.wallet, KELOMPOK_ANTRE.CONVICTION);
  for (const r of daftarKv(kvJson<unknown>(db, "dompet_roster", []))) pasang(r.chain, r.wallet, KELOMPOK_ANTRE.ROSTER_FOMO);
  for (const r of dipercaya) pasang(r.chain, r.wallet, KELOMPOK_ANTRE.ROSTER_FOMO);
  for (const r of dompetPraPumpCache(db)) pasang(r.chain, r.wallet, KELOMPOK_ANTRE.PRA_PUMP);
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

/** Urutan antre (perintah pemilik 3 Okt 2026). Segar < 24 jam dilewati kecuali kontrak metode lama (BELI-SENDIRI-2/-3, tetap dijadwalkan
 *  ulang); gagal < 1 jam dilewati. Urut per KELOMPOK kandidat (pilihan boss → trader conviction utama → roster Fomo → INSIDER/ALPHA/
 *  pembeli-dasar; tanpa kelompok: prioritas → 0, lainnya → 3), lalu di dalam kelompok:
 *   a. belum pernah dinilai (urutan kandidat);
 *   b. kontrak metode lama — belum pernah dinilai dengan metode kini (paling basi dulu);
 *   c. sisanya, paling basi dulu (max(fetched_at, gagal_pada) terkecil). */
export function antreDompetChain(kandidat: KandidatDompet[], nowMs: number, db: Database.Database = getDb()): Array<{ chain: ChainNilai; wallet: string; t: number; kelompok: number }> {
  const cek = db.prepare("SELECT fetched_at, gagal_pada, metode_versi FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?");
  const out: Array<{ chain: ChainNilai; wallet: string; t: number; kelompok: number; lapis: number; i: number }> = [];
  kandidat.forEach((k, i) => {
    const r = cek.get(k.chain, k.wallet) as { fetched_at: number | null; gagal_pada: number | null; metode_versi: string | null } | undefined;
    const f = r?.fetched_at ?? 0, g = r?.gagal_pada ?? 0;
    const versiLama = !!f && r?.metode_versi !== METODE_VERSI;
    if (f && !versiLama && nowMs - f < SEGAR_MS) return;
    if (g && nowMs - g < GAGAL_ULANG_MS) return;
    const kelompok = k.kelompok ?? (k.prioritas ? KELOMPOK_ANTRE.PILIHAN : KELOMPOK_ANTRE.PRA_PUMP);
    const lapis = !f ? 0 : versiLama ? 1 : 2;
    out.push({ chain: k.chain, wallet: k.wallet, t: Math.max(f, g), kelompok, lapis, i });
  });
  return out.sort((a, b) => a.kelompok - b.kelompok || a.lapis - b.lapis || (a.lapis === 0 ? a.i - b.i : a.t - b.t || a.i - b.i))
    .map((x) => ({ chain: x.chain, wallet: x.wallet, t: x.t, kelompok: x.kelompok }));
}

/** Simpan kontrak (satu statement atomik). Nilai tak diketahui → NULL (bukan 0). */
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

/** Jeda antar panggilan dari config nilaiDompet.jedaMs (bawaan JEDA_MS 30 dtk; config tak terbaca → bawaan). */
function jedaConfig(): number {
  try { const v = getConfig().nilaiDompet?.jedaMs; return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : JEDA_MS; } catch { return JEDA_MS; }
}

/** Job `nilai-dompet-chain` — ARGUMEN PERTAMA = AbortSignal (pola jobAman). ≤ 1 wallet per tick, paling basi dulu. */
export async function nilaiDompetChainTick(signal?: AbortSignal, opsi: OpsiTick = {}): Promise<HasilTick> {
  const db = opsi.db ?? getDb();
  const kini = opsi.kini ?? (() => Date.now());
  const mulaiTick = kini(); // batas waktu wallet dihitung dari AWAL tick
  if (signal?.aborted) return { status: "BERHENTI", pesan: "dibatalkan", antre: 0 };
  if (isHostBanned(HOST_GMGN)) return { status: "BERHENTI", pesan: `${HOST_GMGN} di-ban`, antre: 0 };
  if (dataGmgnDitahan()) return { status: "BERHENTI", pesan: "order live berjalan", antre: 0 };
  if (kini() < tahanModulSampai) return { status: "BERHENTI", pesan: `modul diam sampai ${new Date(tahanModulSampai).toISOString()} (429 berulang)`, antre: 0 };
  let kandidat: KandidatDompet[];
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
    anggaran: { sisa: opsi.maksPanggilan ?? anggaranPanggilan(jedaMs), sampaiMs: mulaiTick + PORSI_ANGGARAN_TICK * BATAS_TICK_MS },
  };
  try {
    const k = await nilaiSatuWallet(w.chain, w.wallet, o);
    if (signal?.aborted) throw new HentiTick("tick dibatalkan (watchdog)", "batal");
    simpanKontrak(db, k);
    logger.info({ chain: w.chain, wallet: w.wallet, vonis: k.vonis, nilaiPosisi: k.nilaiPosisiUsd, terealisasi: k.terealisasi30hUsd, belum: k.belumTerealisasiUsd, panggilan: k.cakupan.panggilan, antre: antre.length - 1 }, `nilai-dompet-chain: ${METODE_VERSI}`);
    return { status: "SELESAI", chain: w.chain, wallet: w.wallet, vonis: k.vonis, antre: antre.length - 1 };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    if (err instanceof HentiTick) {
      // ditahan (order live) / dibatalkan karena proses berhenti: bukan kegagalan wallet, jangan tulis apa pun. Dibatalkan WATCHDOG
      // (tick > batas) = wallet ini terlalu lama → dicatat gagal supaya ditunda 1 jam.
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

/** Baca kontrak tersimpan (kontrak versi lama: field NILAI-POSISI-1 absen). null bila belum pernah berhasil dinilai. */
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
// E. PENILAIAN UNTUK TAMPILAN & GERBANG — SATU sumber kualitas wallet per chain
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
  /** metode kontrak yang dibaca (kontrak lama "BELI-SENDIRI-2/-3"); belum dinilai → METODE_VERSI kini */
  metode: MetodeVersi;
  /** kalimat tanpa ikon, mis. "untung di solana — nilai posisi $2,2 jt, untung belum dijual +$1,6 jt, terealisasi 40 h +$28 rb (…)" */
  ringkas: string;
  /** ikon + ringkas */
  label: string;
  ikon: string;
  /** angka kontrak (null bila belum dinilai) — nilai yang tidak diketahui tetap null, bukan 0 */
  angka: {
    /** nilai posisi terbuka likuid; null pada kontrak versi lama */
    nilaiPosisiUsd: number | null; nPosisiTerbuka: number | null;
    /** terealisasi jendela (jendelaHari = 40 hari, atau periodeHari bila daftar terpotong; kontrak dua daftar lama: 30 hari) */
    terealisasiUsd: number | null; periodeHari: number | null;
    /** jendela penilaian (hari): 40; kontrak NILAI-POSISI-1 dua daftar lama: 30; metode lama lain / belum dimuat: null/absen */
    jendelaHari?: number | null;
    belumUsd: number | null; modalUsd: number | null; tanpaTerbaikUsd: number;
    nTokenTerjual: number; nTokenDinilai: number; menangPct: number | null; terbesar: { simbol: string | null; usd: number } | null;
  } | null;
  /** alasan vonis dari kontrak (DATA_KURANG: alasan data kurang) */
  alasan: string[];
  /** kegagalan pengambilan terakhir (hasil lama tetap dipakai) — terlihat, tidak disembunyikan */
  gagalTerakhir: string | null;
  gagalPada: number | null;
  /** 3 Okt 2026 (aditif, tampilan rincian wallet di dashboard): periode, kas, konsentrasi & cakupan kontrak apa adanya — TIDAK memengaruhi
   *  vonis. null bila belum dinilai; bidang kontrak versi lama yang tak ada = null. */
  rinci?: RinciPenilaian | null;
}
export interface RinciPenilaian {
  periode: string | null;
  kasUsd: number | null;
  porsiPosisiTerbesar: number | null;
  posisiTerbesar: { simbol: string | null; nilaiUsd: number } | null;
  /** token sampah dibuang dari laba/rugi: modal tercatat GMGN tetap ditampilkan (bisa berisi token yang pernah dibeli lalu tak likuid) */
  sampah: { nToken: number; nilaiGmgnUsd: number; modalGmgnUsd: number } | null;
  takLengkap: { nToken: number; bobotUsd: number } | null;
  keluarTakTercatat: { nToken: number; modalUsd: number } | null;
  unitTakBerlabel: { nToken: number } | null;
  tanpaLikuiditasDijual: number | null;
  sumberTerealisasi: { gmgn: number; rumus: number } | null;
  dataCukup: { ok: boolean; status: string | null } | null;
}

/** Murni: rincian tampilan dari kontrak (bidang yang tak ada pada kontrak lama → null). */
export function rinciDariKontrak(k: KontrakBukti): RinciPenilaian {
  const c = k.cakupan as Partial<KontrakBukti["cakupan"]> | undefined;
  const ks = k.konsentrasi as Partial<KontrakBukti["konsentrasi"]> | undefined;
  return {
    periode: k.periode ?? null,
    kasUsd: k.kasUsd ?? null,
    porsiPosisiTerbesar: ks?.porsiPosisiTerbesar ?? null,
    posisiTerbesar: ks?.posisiTerbesar ? { simbol: ks.posisiTerbesar.simbol, nilaiUsd: ks.posisiTerbesar.nilaiUsd } : null,
    sampah: c?.sampah ? { ...c.sampah } : null,
    takLengkap: c?.takLengkap ? { nToken: c.takLengkap.nToken, bobotUsd: c.takLengkap.bobotUsd } : null,
    keluarTakTercatat: c?.keluarTakTercatat ? { ...c.keluarTakTercatat } : null,
    unitTakBerlabel: c?.unitTakBerlabel ? { nToken: c.unitTakBerlabel.nToken } : null,
    tanpaLikuiditasDijual: c?.tanpaLikuiditasDijual ?? null,
    sumberTerealisasi: c?.sumberTerealisasi ? { ...c.sumberTerealisasi } : null,
    dataCukup: k.dataCukup ? { ok: !!k.dataCukup.ok, status: k.dataCukup.ambang?.status ?? null } : null,
  };
}

/** $ ringkas gaya Indonesia: $950 · $2,1 rb · $86 rb · $1,2 jt. */
function usdId(v: number): string {
  const a = Math.abs(v), koma = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return a >= 1e6 ? `$${koma(a / 1e6, a >= 1e7 ? 1 : 2)} jt` : a >= 1e4 ? `$${Math.round(a / 1e3)} rb` : a >= 1e3 ? `$${koma(a / 1e3, 1)} rb` : `$${Math.round(a)}`;
}
/** +$86 rb · −$1,2 rb · ? (null) */
export const usdTandaId = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : `${v < 0 ? "−" : "+"}${usdId(v)}`);
const usdPolosId = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : usdId(v));
const jamLalu = (ms: number): string => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} mnt` : ms < 48 * 3_600_000 ? `${Math.round(ms / 3_600_000)} jam` : `${Math.round(ms / 86_400_000)} hari`);

const IKON_VONIS: Record<VonisTampil, string> = { UNTUNG: "✅", UNTUNG_1_TOKEN: "🎯", BELUM_JUAL_UNTUNG: "⏳", RUGI: "📉", DATA_KURANG: "❔", BELUM_DINILAI: "❔" };

/** "nilai posisi $X, untung belum dijual +$Y, terealisasi 40 h +$Z" (jendela terpotong → "terealisasi 15,2 h"; kontrak NILAI-POSISI-1
 *  dua daftar lama tanpa jendelaHari → periode 30 hari). */
function teksAngka(k: KontrakBukti): string {
  const jh = k.jendelaHari ?? 30;
  const hari = k.periodeHari === null || k.periodeHari === undefined || k.periodeHari >= jh ? String(jh) : k.periodeHari.toFixed(1).replace(".", ",");
  return `nilai posisi ${usdPolosId(k.nilaiPosisiUsd)}, untung belum dijual ${usdTandaId(k.belumTerealisasiUsd)}, terealisasi ${hari} h ${usdTandaId(k.terealisasi30hUsd)}`;
}

/** Ringkas kontrak versi lama (BELI-SENDIRI-2/-3) — tetap terbaca sampai dinilai ulang. */
function ringkasLama(k: KontrakBukti, nmChain: string): string {
  const s = `metode lama ${k.metodeVersi}, menunggu penilaian ulang`;
  switch (k.vonis) {
    case "UNTUNG": return `untung beli sendiri di ${nmChain} ${usdTandaId(k.terealisasiUsd)} (${k.nTokenTerjual} token terjual, tanpa terbaik ${usdTandaId(k.tanpaTerbaikUsd)}; ${s})`;
    case "UNTUNG_1_TOKEN": return `untung di ${nmChain} ${usdTandaId(k.terealisasiUsd)} bergantung 1 token (${k.terbesar?.simbol ?? "?"} ${usdTandaId(k.terbesar?.usd ?? null)}; ${s})`;
    case "BELUM_JUAL_UNTUNG": return `belum terbukti di ${nmChain}: terealisasi ${usdTandaId(k.terealisasiUsd)}, untung belum dijual ${usdTandaId(k.belumTerealisasiUsd)} (${s})`;
    case "RUGI": return `rugi beli sendiri di ${nmChain}: terealisasi ${usdTandaId(k.terealisasiUsd)} (${s})`;
    default: return `belum ternilai di ${nmChain} (data kurang: ${k.dataCukup?.alasan?.[0] ?? k.alasan?.[0] ?? "?"}; ${s})`;
  }
}

/** FUNGSI MURNI: kontrak (atau null) → penilaian tampilan. */
export function susunPenilaian(chain: string, wallet: string, v: { kontrak: KontrakBukti; umurMs: number; kedaluwarsa: boolean; gagalTerakhir: string | null; gagalPada: number | null } | null,
  gagal: { gagalTerakhir: string | null; gagalPada: number | null } = { gagalTerakhir: null, gagalPada: null }): PenilaianDompet {
  const c = chainInternal(chain);
  const nmChain = c ?? String(chain || "?");
  const dasar: { chain: string; wallet: string; metode: MetodeVersi } = { chain: nmChain, wallet, metode: v?.kontrak.metodeVersi ?? METODE_VERSI };
  if (!v) {
    const g = gagal.gagalTerakhir ? ` — pengambilan terakhir gagal: ${gagal.gagalTerakhir.slice(0, 80)}` : "";
    const ringkas = c ? `belum dinilai di ${nmChain}${g}` : `belum dinilai: chain ${nmChain} belum didukung penilai`;
    return { ...dasar, vonis: "BELUM_DINILAI", bagus: false, kedaluwarsa: false, dicekPada: null, ringkas, label: `❔ ${ringkas}`, ikon: "❔", angka: null, alasan: [], gagalTerakhir: gagal.gagalTerakhir, gagalPada: gagal.gagalPada, rinci: null };
  }
  const k = v.kontrak;
  const baru = k.metodeVersi === METODE_VERSI;
  const angka = {
    nilaiPosisiUsd: baru ? k.nilaiPosisiUsd ?? null : null, nPosisiTerbuka: baru ? k.nPosisiTerbuka ?? null : null,
    terealisasiUsd: k.terealisasiUsd, periodeHari: baru ? k.periodeHari ?? null : null, jendelaHari: baru ? k.jendelaHari ?? 30 : null,
    belumUsd: k.belumTerealisasiUsd, modalUsd: k.modalUsd, tanpaTerbaikUsd: k.tanpaTerbaikUsd,
    nTokenTerjual: k.nTokenTerjual, nTokenDinilai: k.nTokenDinilai, menangPct: k.menangPct, terbesar: k.terbesar ? { simbol: k.terbesar.simbol, usd: k.terbesar.usd } : null,
  };
  let ringkas: string;
  if (!baru) ringkas = ringkasLama(k, nmChain);
  else switch (k.vonis) {
    case "UNTUNG": ringkas = `untung di ${nmChain} — ${teksAngka(k)} (tanpa token terbaik ${usdTandaId(k.konsentrasi?.untungTanpaTerbaikUsd ?? k.tanpaTerbaikUsd)})`; break;
    case "UNTUNG_1_TOKEN": ringkas = `untung di ${nmChain} bergantung 1 token (${k.terbesar?.simbol ?? "?"} ${usdTandaId(k.terbesar?.usd ?? null)}; tanpa itu ${usdTandaId(k.tanpaTerbaikUsd)}) — ${teksAngka(k)}`; break;
    case "BELUM_JUAL_UNTUNG": ringkas = `belum jual di ${nmChain} — ${teksAngka(k)}`; break;
    case "RUGI": ringkas = `rugi di ${nmChain} — ${teksAngka(k)}`; break;
    default: ringkas = `belum ternilai di ${nmChain} (data kurang: ${k.dataCukup.alasan[0] ?? k.alasan[0] ?? "?"})${k.nilaiPosisiUsd !== null ? ` — nilai posisi ${usdPolosId(k.nilaiPosisiUsd)}` : ""}`;
  }
  if (v.kedaluwarsa) ringkas += ` — KEDALUWARSA, dicek ${jamLalu(v.umurMs)} lalu`;
  if (v.gagalTerakhir) ringkas += ` — pengambilan terakhir gagal`;
  const ikon = k.vonis === "UNTUNG" && v.kedaluwarsa ? "⌛" : IKON_VONIS[k.vonis];
  return {
    ...dasar, vonis: k.vonis, bagus: k.vonis === "UNTUNG" && !v.kedaluwarsa, kedaluwarsa: v.kedaluwarsa, dicekPada: k.fetchedAt,
    ringkas, label: `${ikon} ${ringkas}`, ikon, angka, alasan: k.vonis === "DATA_KURANG" ? k.dataCukup.alasan : k.alasan, gagalTerakhir: v.gagalTerakhir, gagalPada: v.gagalPada,
    rinci: rinciDariKontrak(k),
  };
}

/** Cepat (tanpa JSON.parse kontrak): wallet BAGUS di chain ini = vonis UNTUNG yang belum kedaluwarsa — definisi sama dengan
 *  penilaianDompet(...).bagus. Untuk gerbang berfrekuensi tinggi. Galat → false. */
export function bagusDompetChain(chain: string, wallet: string, db?: Database.Database, nowMs = Date.now()): boolean {
  const c = chainInternal(chain);
  if (!c) return false;
  try {
    const r = (db ?? getDb()).prepare("SELECT vonis, fetched_at FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?").get(c, normWallet(c, wallet)) as { vonis: string | null; fetched_at: number | null } | undefined;
    if (!(!!r && r.vonis === "UNTUNG" && !!r.fetched_at && nowMs - r.fetched_at <= KEDALUWARSA_MS)) return false;
    return cariBahaya(c, wallet, db) === null; // 3 Okt 2026: wallet rugger (kv dompet_bahaya) tidak pernah bagus
  } catch { return false; }
}

/** Penilaian wallet di SATU chain (lookup PK dompet_nilai_chain). Tidak pernah melempar: DB/tabel tak terbaca → BELUM_DINILAI. */
export function penilaianDompet(chain: string, wallet: string, db?: Database.Database, nowMs = Date.now()): PenilaianDompet {
  let p: PenilaianDompet;
  try {
    const d = db ?? getDb();
    const v = vonisDompetChain(chain, wallet, d, nowMs);
    if (v) p = susunPenilaian(chain, wallet, v);
    else {
      const c = chainInternal(chain);
      const g = c ? d.prepare("SELECT gagal_terakhir, gagal_pada FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?").get(c, normWallet(c, wallet)) as { gagal_terakhir: string | null; gagal_pada: number | null } | undefined : undefined;
      p = susunPenilaian(chain, wallet, null, { gagalTerakhir: g?.gagal_terakhir ?? null, gagalPada: g?.gagal_pada ?? null });
    }
  } catch { p = susunPenilaian(chain, wallet, null); }
  return tandaiBahaya(p, chain, wallet, db);
}

/** 3 Okt 2026 (boss: wallet rugger "harus diketahui (danger)"): wallet di kv dompet_bahaya TIDAK PERNAH bagus — vonis & angka tetap
 *  ditampilkan, tetapi bagus=false dan label diawali "⛔ WALLET RUGGER (daftar boss)". Galat baca daftar → penilaian apa adanya. */
export function tandaiBahaya(p: PenilaianDompet, chain: string, wallet: string, db?: Database.Database): PenilaianDompet {
  let e: ReturnType<typeof cariBahaya> = null;
  try { e = cariBahaya(chainInternal(chain) ?? String(chain ?? "").toLowerCase(), wallet, db); } catch { e = null; }
  if (!e) return p;
  const ringkas = `WALLET RUGGER (daftar boss) — bukan wallet bagus · ${p.ringkas}`;
  return { ...p, bagus: false, ringkas, label: `⛔ ${ringkas}`, ikon: "⛔" };
}
