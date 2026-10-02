// NILAI DOMPET PER CHAIN — metode "BELI-SENDIRI-3" (3 Okt 2026; kontrak "BELI-SENDIRI-2" lama tetap terbaca).
// Perintah pemilik: wallet dinilai PER CHAIN; "token transfer masuk ga usah dihitung transaksi dia, dianggap tidak ada".
// KOREKSI BOSS 3 Okt (BELI-SENDIRI-3): "transfer masuk tidak dihitung" = kiriman scam/airdrop/debu, BUKAN beli lewat aplikasi Fomo.
//   • RELAYER FOMO (EVM): Fomo mengirim token hasil beli lewat relayer (transfer, bukan swap). Bukti: 0xb92fe925…4f4f di BSC 30/37
//     transfer cocok alert beli trader yang sama (token sama, ±5 mnt); di Robinhood 48 token ke 20 trader. Sebaliknya 0x7b7b0ab1…5605
//     (Robinhood) mengirim SATU token (MICRO) ke 11 KOL, 0 cocok alert = airdrop scam. Config nilaiDompet.relayerFomo per chain.
//     Transfer masuk DARI relayer = BELI (biaya = cost_usd, cadangan token_amount × price_usd, keduanya kosong → TAK_LENGKAP); dari
//     alamat lain = asing (tidak dihitung). Asal transfer per token dari kejadian transferIn TINGKAT WALLET (tanpa token_address,
//     dipaginasi) yang diagregasi per token; agregat WAJIB cocok history_transfer_in_amount holdings (5 %), tidak cocok → semua
//     transfer token itu dianggap asing (cakupan.relayerTakCocok). Solana: beli Fomo = swap biasa, relayer kosong, transfer = debu.
//   • EVM memakai hide_airdrop=false (hide_airdrop=true menyembunyikan token yang datang dari relayer tanpa swap); Solana tetap true.
//   • Asing "debu" = ≤ 2 % unit masuk ATAU ≤ $20 (USD transfer saat masuk) → token dinilai seperti bersih (porsi unit), dicatat
//     cakupan.asingDiabaikan.
//   • Unit tak terlacak (beli + relayer − jual − transfer keluar − saldo) ≤ 10 % → bagian itu DIKELUARKAN dari sampel seperti transfer
//     keluar (biaya proporsional, cakupan.unitTakTerlacakDikeluarkan); > 10 % → TAK_LENGKAP. Dulu 2 % membuang NEARKAT/LEVERCAT/TULIP/
//     LOOP RugDalio (terealisasi +$26 rb/+$20 rb/+$15 rb/+$9 rb, 3–4 % unit "hilang") sehingga wallet tampak rugi — SALAH.
//   • Rekonsiliasi kejadian: pembandingan JUMLAH transaksi DIHAPUS (API beda hitungan: sell 19 vs 16, buy 10 vs 3 → STONK dibuang);
//     unit 5 %, USD 5 %, persediaan akhir vs balance 5 % tetap.
//   • Token honeypot / likuiditas < $1.000 (atau tidak ada): nilai kini bagian sendiri = 0 (bukan harga GMGN) → belum terealisasi =
//     −biaya sisa; terealisasi tetap dari jual nyata (cakupan.tokenTanpaLikuiditas).
// PERBAIKAN VERIFIKASI BELI-SENDIRI-3 (3 Okt 2026, dua peninjau; belum pernah dideploy, versi tetap "BELI-SENDIRI-3"):
//   • Asal transfer TAK TERPASTIKAN tidak boleh hilang diam-diam: token transfer-saja dengan agregat wallet ≠ holdings (transferIn wallet
//     terpotong / API beda) yang sudah dijual ATAU agregat sebagiannya memuat relayer → jalur kejadian per token (from_address langsung,
//     3 panggilan, material terbesar dulu, kuota MAKS_TOKEN_CAMPURAN bersama) — kejadian membuktikan semua transfer asing → transfer saja;
//     tidak diambil / from_address kosong → tak dinilai dengan bobot (cakupan.asalTransferTakPasti). Batas waktu transferIn wallet hanya
//     dari start_holding_at > 0; paginasi berhenti lebih awal begitu agregat SEMUA token bertransfer masuk cocok holdings.
//   • JUAL lewat Fomo kemungkinan = transfer KELUAR ke relayer (beli Fomo dieksekusi relayer; BELUM diverifikasi data nyata). Kejadian
//     per token kini menyimpan to_address: transfer keluar KE relayer = JUAL (USD = cost_usd / token_amount × price_usd, kosong →
//     TAK_LENGKAP). Token ber-relayer yang punya transfer keluar (> 2 % unit) tanpa kejadian → biaya unit yang ditransfer keluar ikut bobot
//     "tak dinilai" (cakupan.transferKeluarTakPasti), bukan diam-diam "bukan rugi". Token quote (WETH/WBNB/USDC/USDT/…) tidak pernah
//     dianggap beli lewat relayer (hasil jual Fomo dikirim balik relayer).
//   • Honeypot: flag GMGN salah pada cbBTC/xStocks/WBTC (likuiditas jutaan $, wallet terbukti menjual) → honeypot hanya berlaku bila
//     wallet ini tidak pernah menjual token itu DAN likuiditas < HONEYPOT_LIKUIDITAS_MAKS_USD. Likuiditas < $1.000 tetap nilai kini 0.
//     Field liquidity TIDAK ADA = tidak diketahui → belum terealisasi null (biaya sisa ikut bobot tak dinilai), BUKAN 0 (prinsip null ≠ 0;
//     EVM belum terverifikasi mengirim field ini). Saklar LIKUIDITAS_KOSONG_NOL bila boss memutuskan "tidak ada = 0".
//   • Debu karena USD (≤ $20) hanya bila unit asing ≤ 10 % unit masuk (dulu tanpa batas porsi → 10 jt unit $5 sesudah jual memotong
//     untung jual lama, regresi rumus proporsional agregat). history_transfer_in_cost "0" = tidak diketahui (bukan $0).
//   • Agregat transfer wallet yang cocok (5 %) diskalakan ke history_transfer_in_amount (tanpa TAK_LENGKAP palsu di cek 2 %).
//     Pemetaan relayer lewat tx_hash hanya bila from_address kosong.
//   • EVM: holdings hide_airdrop=false ≤ MAKS_HALAMAN_HOLDINGS_AIRDROP halaman; terpotong (wallet penuh spam) → holdings hide_airdrop=true
//     (lengkap = halaman ini lengkap) + transferIn wallet sampai 30 hari: token relayer 30 hari yang tak ada di holdings → bobot USD
//     relayer (cakupan.relayerTanpaHoldings); transferIn tak mencapai 30 hari padahal ada bukti relayer → DATA_KURANG.
//   • Antre: kontrak versi lama (bukan UNTUNG) di lapis 1, SEBELUM wallet yang belum pernah dinilai. Batas waktu wallet dihitung dari awal
//     tick; mundur 429 yang melewati batas waktu → anggaran habis (bukan watchdog).
// Catatan BELI-SENDIRI-2 di bawah tetap berlaku kecuali yang dikoreksi di atas.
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

export const METODE_VERSI = "BELI-SENDIRI-3" as const;
/** Versi metode yang mungkin ada di kontrak tersimpan (kontrak lama tetap terbaca; antre menyegarkannya lebih dulu). */
export type MetodeVersi = "BELI-SENDIRI-2" | typeof METODE_VERSI;
/** Relayer Fomo bawaan (huruf kecil): robinhood & bsc. Transfer masuk dari alamat ini = beli lewat aplikasi Fomo. */
export const RELAYER_FOMO_BAWAAN = "0xb92fe925dc43a0ecde6c8b1a2709c170ec4fff4f";
export const KEBIJAKAN_ATRIBUSI = "proporsional menurut persediaan saat kejadian";
export const KEBIJAKAN_SERI = "timestamp sama: beli & transfer masuk sebelum jual & transfer keluar";
export const HOST_GMGN = "openapi.gmgn.ai";
export const JALUR_HOLDINGS = "/v1/user/wallet_holdings";
export const JALUR_AKTIVITAS = "/v1/user/wallet_activity";

/** Jeda minimal antar panggilan GMGN modul ini (satu antrean global). Bawaan; config nilaiDompet.jedaMs menimpanya. */
export const JEDA_MS = 10_000;
/** Batas halaman holdings (50 token/halaman); terpotong → lengkapHalaman=false → DATA_KURANG. 60 (dulu 40): EVM kini
 *  hide_airdrop=false sehingga token airdrop/spam ikut terlihat. */
export const MAKS_HALAMAN_HOLDINGS = 60;
/** EVM ber-relayer: halaman holdings hide_airdrop=false paling banyak (1.000 token). Terpotong (wallet penuh spam airdrop) → holdings
 *  hide_airdrop=true (≤ MAKS_HALAMAN_HOLDINGS) digabung; token relayer yang tersembunyi dicari lewat transferIn wallet 30 hari. */
export const MAKS_HALAMAN_HOLDINGS_AIRDROP = 20;
/** Horizon tx30d (token aktif 30 hari) untuk memeriksa token relayer yang tersembunyi dari holdings. */
export const HORIZON_TX30D_MS = 30 * 86_400_000;
/** Batas halaman wallet_activity per tipe per token (100/halaman); terpotong → token "campuranTidakDiambil". */
export const MAKS_HALAMAN_KEJADIAN = 20;
/** Batas halaman transferIn TINGKAT WALLET (100/halaman) untuk asal transfer (relayer vs asing); terpotong → agregat token yang
 *  belum lengkap tidak cocok holdings → transfernya dianggap asing (cakupan.relayerTakCocok). */
export const MAKS_HALAMAN_TRANSFER_WALLET = 10;
/** Token campuran diambil kejadiannya hanya bila |realized_profit| + |unrealized_profit| GMGN ≥ ini. */
export const AMBANG_MATERIAL_USD = 500;
/** Paling banyak token jalur kejadian (campuran material + asalTakPasti + keluarRelayer, kuota bersama) yang diambil kejadiannya per
 *  wallet (terbesar dulu) — 3 permintaan × ≥ 1 halaman × ≈ 13 dtk ≈ 40 dtk per token. 24 (dulu 12): token relayer ber-asal tak pasti
 *  ikut antre; anggaran panggilan/waktu wallet tetap membatasi (sisanya "di luar anggaran", ikut bobot tak dinilai). */
export const MAKS_TOKEN_CAMPURAN = 24;
/** 429 tanpa reset_at: paling banyak percobaan per panggilan (jeda 2^n menit + jitter di antaranya). */
export const MAKS_COBA_429 = 3;
/** Sesudah MAKS_COBA_429 kali 429 tanpa reset_at: seluruh modul diam selama ini (bukan hanya wallet itu). */
export const TAHAN_MODUL_429_MS = 15 * 60_000;
/** Toleransi unit: persediaan tak berlabel (jual + transfer keluar + saldo > masuk) & debu transfer (≤ 2 % unit masuk). */
export const TOLERANSI_UNIT = 0.02;
/** Toleransi USD rekonsiliasi kejadian vs holdings (pembulatan harga per kejadian). */
export const TOLERANSI_USD = 0.05;
/** BELI-SENDIRI-3: toleransi unit rekonsiliasi kejadian vs holdings, persediaan akhir vs balance, jual vs persediaan terlacak, dan
 *  agregat transfer wallet vs history_transfer_in_amount (API GMGN beda hitungan/pembulatan antar endpoint). */
export const TOLERANSI_REKONSILIASI = 0.05;
/** BELI-SENDIRI-3: unit tak terlacak ≤ porsi ini → dikeluarkan dari sampel (seperti transfer keluar); lebih → TAK_LENGKAP. */
export const UNIT_TAK_TERLACAK_MAKS = 0.1;
/** BELI-SENDIRI-3: transfer asing bernilai ≤ ini (USD saat masuk) = debu (diabaikan seperti campuran debu). */
export const AMBANG_DEBU_USD = 20;
/** Debu karena USD (≤ AMBANG_DEBU_USD) hanya bila unit asing ≤ porsi ini dari unit masuk (lebih → jalur kejadian berurutan). */
export const DEBU_USD_PORSI_UNIT_MAKS = 0.1;
/** BELI-SENDIRI-3: likuiditas token < ini → nilai kini bagian sendiri 0 (bukan harga GMGN). */
export const LIKUIDITAS_MIN_USD = 1_000;
/** Honeypot GMGN hanya dipercaya bila wallet tidak pernah menjual token itu DAN likuiditas < ini (flag salah pada cbBTC/xStocks). */
export const HONEYPOT_LIKUIDITAS_MAKS_USD = 100_000;
/** Field liquidity tidak ada: false (bawaan) = tidak diketahui → belum terealisasi null (ikut bobot tak dinilai); true = nilai kini 0. */
export const LIKUIDITAS_KOSONG_NOL = false;
/** Token quote (hasil jual / alat bayar) — tidak pernah dianggap beli lewat relayer Fomo. Simbol huruf besar. */
export const SIMBOL_QUOTE = new Set(["WETH", "ETH", "WBNB", "BNB", "USDC", "USDC.E", "USDT", "BUSD", "FDUSD", "USD1", "DAI", "USDE", "SOL", "WSOL"]);
/** Alamat quote yang diketahui (huruf kecil) per chain. */
export const ALAMAT_QUOTE: Record<string, readonly string[]> = {
  bsc: ["0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    "0xe9e7cea3dedca5984780bafc599bd69add087d56", "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409", "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d"],
  robinhood: [],
};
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
export const BATAS_TICK_MS = 30 * 60_000; // BELI-SENDIRI-3: 30 mnt (dulu 20) — holdings ≤ 60 halaman + transferIn wallet ≤ 10 halaman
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
  token?: {
    token_address?: string; symbol?: string; price?: string | number | null; decimals?: number;
    /** BELI-SENDIRI-3: honeypot / likuiditas USD pool (string) — nilai kini 0 bila honeypot atau likuiditas < LIKUIDITAS_MIN_USD */
    is_honeypot?: boolean | number | string | null; liquidity?: string | number | null;
  } | null;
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
  /** BELI-SENDIRI-3: pengirim (transfer masuk) — relayer Fomo → dipetakan menjadi beli (petakanRelayer) */
  from_address?: string | null;
  /** penerima (transfer keluar) — KE relayer Fomo → dipetakan menjadi jual (petakanRelayer) */
  to_address?: string | null;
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

/** Agregat transfer masuk SATU token dari kejadian transferIn tingkat wallet, dipisah menurut pengirim (relayer Fomo vs asing). */
export interface AgregatTransfer {
  relayerQ: number; relayerUsd: number; /** kejadian relayer tanpa USD (cost_usd & price_usd kosong) */ relayerUsdHilang: number;
  asingQ: number; asingUsd: number; asingUsdHilang: number;
  /** tx_hash transfer dari relayer (huruf kecil) — cadangan pemetaan kejadian per token bila from_address kosong */
  txRelayer: string[];
  /** timestamp (detik) transfer relayer terbaru — token relayer ≤ 30 hari yang tak ada di holdings terdeteksi */
  relayerTsMaks?: number;
  /** simbol dari aktivitas (untuk token yang tak ada di holdings: pengecualian quote & tampilan) */
  simbol?: string | null;
}
export const agregatKosong = (): AgregatTransfer => ({ relayerQ: 0, relayerUsd: 0, relayerUsdHilang: 0, asingQ: 0, asingUsd: 0, asingUsdHilang: 0, txRelayer: [] });

/** FUNGSI MURNI: token quote (WETH/WBNB/USDC/USDT/…) menurut simbol atau alamat yang diketahui — tidak pernah "beli lewat relayer". */
export function tokenQuote(chain: string, alamat: string | null | undefined, simbol: string | null | undefined): boolean {
  const s = String(simbol ?? "").trim().toUpperCase();
  if (s && SIMBOL_QUOTE.has(s)) return true;
  const c = chainInternal(chain);
  const a = String(alamat ?? "").trim().toLowerCase();
  return !!c && !!a && (ALAMAT_QUOTE[c] ?? []).includes(a);
}

/** Hasil klasifikasi satu token dengan asal transfer (BELI-SENDIRI-3). */
export interface KlasifikasiToken {
  kat: KategoriToken;
  /** unit dari relayer Fomo (= beli); USD null = ada transfer relayer tanpa USD → token TAK_LENGKAP */
  relayerQ: number; relayerUsd: number | null;
  /** unit transfer masuk asing (bukan relayer); USD saat masuk (null = tidak diketahui) */
  asingQ: number; asingUsd: number | null;
  /** asing debu (≤ 2 % unit masuk ATAU ≤ AMBANG_DEBU_USD) → dinilai seperti bersih; hanya berarti untuk kat "campuran" */
  asingDebu: boolean;
  /** "wallet" = agregat transferIn wallet cocok holdings; "holdings" = tanpa data asal (semua transfer asing);
   *  "takCocok" = agregat ada tetapi ≠ history_transfer_in_amount → semua transfer dianggap asing */
  asal: "wallet" | "holdings" | "takCocok";
  txRelayer: string[];
  /** asal "takCocok": unit & USD relayer di agregat SEBAGIAN (bukti token ini dibeli lewat relayer walau jumlahnya tak lengkap) */
  relayerQSebagian: number; relayerUsdSebagian: number;
}

const cocokRel = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;

/** FUNGSI MURNI: kategori + asal transfer. Tanpa agregat (Solana / relayer kosong / transfer wallet tak diambil) = BELI-SENDIRI-2
 *  (kategori dari hitungan, semua transfer asing) ditambah aturan debu USD. Dengan agregat yang cocok holdings: unit relayer = beli;
 *  token relayer tanpa asing material = "bersih" (walau GMGN tak mencatat swap), dengan asing material = "campuran". */
export function klasifikasiToken(t: TokenHoldings, ag?: AgregatTransfer | null): KlasifikasiToken {
  const dibeli = Math.max(0, n0(t.history_bought_amount));
  const tinH = Math.max(0, n0(t.history_transfer_in_amount));
  const costH = n(t.history_transfer_in_cost);
  // history_transfer_in_cost "0"/kosong = tidak diketahui (Solana mengirim "0"), BUKAN $0
  let relayerQ = 0, relayerUsd: number | null = 0, asingQ = tinH, asingUsd: number | null = costH !== null && costH > 0 ? costH : null;
  let asal: KlasifikasiToken["asal"] = "holdings", txRelayer: string[] = [], relayerQSebagian = 0, relayerUsdSebagian = 0;
  if (ag && (tinH > 0 || ag.relayerQ + ag.asingQ > 0)) {
    const jml = ag.relayerQ + ag.asingQ;
    if (cocokRel(jml, tinH, TOLERANSI_REKONSILIASI)) {
      // skala ke history_transfer_in_amount (selisih ≤ 5 % pembulatan antar endpoint) → cek persediaan 2 % tidak TAK_LENGKAP palsu
      const f = jml > 0 && tinH > 0 ? tinH / jml : 1;
      relayerQ = ag.relayerQ * f; relayerUsd = ag.relayerUsdHilang ? null : ag.relayerUsd;
      asingQ = ag.asingQ * f; asingUsd = ag.asingUsdHilang ? null : ag.asingUsd;
      asal = "wallet"; txRelayer = ag.txRelayer;
    } else { asal = "takCocok"; relayerQSebagian = ag.relayerQ; relayerUsdSebagian = ag.relayerUsd; txRelayer = ag.txRelayer; }
  }
  let kat = kategoriToken(t);
  if (relayerQ > 0) kat = asingQ > 0 ? "campuran" : "bersih";
  else if (asal === "wallet" && kat === "campuran" && asingQ <= 0) kat = "bersih";
  const sendiriQ = dibeli + relayerQ;
  const masukQ = sendiriQ + asingQ;
  // debu: unit asing ≤ 2 %, ATAU USD asing ≤ $20 dengan unit asing ≤ 10 % (tanpa batas porsi = rumus proporsional agregat yang ditolak)
  const asingDebu = kat === "campuran" && (sendiriQ > 0 || n0(t.history_total_buys) > 0)
    && ((asingQ >= 0 && asingQ <= TOLERANSI_UNIT * masukQ) || (asingUsd !== null && asingUsd <= AMBANG_DEBU_USD && asingQ <= DEBU_USD_PORSI_UNIT_MAKS * masukQ));
  return { kat, relayerQ, relayerUsd, asingQ, asingUsd, asingDebu, asal, txRelayer, relayerQSebagian, relayerUsdSebagian };
}

/** Jalur kejadian per token (wallet_activity): "campuran" = beli + transfer asing material (BELI-SENDIRI-2); "asalTakPasti" = token
 *  transfer-saja di chain ber-relayer dengan agregat wallet ≠ holdings yang sudah dijual atau agregat sebagiannya memuat relayer
 *  (asal transfer harus dipastikan dari from_address kejadian); "keluarRelayer" = token ber-relayer dengan transfer keluar > 2 % unit
 *  (jual Fomo kemungkinan = transfer ke relayer; tujuan dipastikan dari to_address). null = cukup angka holdings. */
export type JalurKejadian = "campuran" | "asalTakPasti" | "keluarRelayer";

/** FUNGSI MURNI: perlu kejadian per token? adaRelayer = chain ber-relayer & token bukan quote. */
export function jalurKejadian(t: TokenHoldings, kl: KlasifikasiToken, adaRelayer: boolean): JalurKejadian | null {
  if (kl.kat === "campuran" && !kl.asingDebu) return "campuran";
  if (!adaRelayer) return null;
  if (kl.kat === "transferSaja" && kl.asal === "takCocok" && (n0(t.history_sold_amount) > 0 || kl.relayerQSebagian > 0)) return "asalTakPasti";
  if (kl.relayerQ > 0 && (kl.kat === "bersih" || kl.asingDebu)) {
    const masuk = Math.max(0, n0(t.history_bought_amount)) + kl.relayerQ + (kl.kat === "campuran" ? kl.asingQ : 0);
    if (n0(t.history_transfer_out_amount) > TOLERANSI_UNIT * masuk) return "keluarRelayer";
  }
  return null;
}

/** Bobot satu token jalur kejadian (materialitas & bobot tak dinilai): |realized|+|unrealized| GMGN, atau USD relayer sebagian
 *  (asalTakPasti), atau biaya unit yang ditransfer keluar (keluarRelayer) — mana yang lebih besar. */
export function bobotJalur(t: TokenHoldings, kl: KlasifikasiToken, jalur: JalurKejadian | null): number {
  const g = bobotGmgn(t);
  if (jalur === "asalTakPasti") return Math.max(g, kl.relayerUsdSebagian);
  if (jalur === "keluarRelayer") {
    const masuk = Math.max(0, n0(t.history_bought_amount)) + kl.relayerQ + (kl.kat === "campuran" ? kl.asingQ : 0);
    const biaya = Math.max(0, n0(t.history_bought_cost)) + Math.max(0, kl.relayerUsd ?? 0);
    return Math.max(g, masuk > 0 ? biaya * Math.min(1, n0(t.history_transfer_out_amount) / masuk) : 0);
  }
  return g;
}

/** FUNGSI MURNI: token campuran yang transfer masuknya hanya debu (≤ TOLERANSI_UNIT unit masuk ATAU ≤ AMBANG_DEBU_USD menurut
 *  history_transfer_in_cost) → dinilai seperti bersih. Tanpa data relayer (lihat klasifikasiToken). */
export function campuranDebu(t: TokenHoldings): boolean {
  const k = klasifikasiToken(t);
  return k.kat === "campuran" && k.asingDebu && n0(t.history_bought_amount) > 0;
}

/** FUNGSI MURNI: status likuiditas nilai kini. "nol" = likuiditas < LIKUIDITAS_MIN_USD, atau honeypot (true/1/"true") yang dipercaya
 *  (wallet tidak pernah menjual token itu DAN likuiditas < HONEYPOT_LIKUIDITAS_MAKS_USD — flag GMGN salah pada cbBTC/xStocks);
 *  "takDiketahui" = field liquidity tidak ada (nilai kini null, kecuali LIKUIDITAS_KOSONG_NOL); "ok" = pakai harga GMGN. */
export function statusLikuiditas(t: TokenHoldings): "ok" | "nol" | "takDiketahui" {
  const lik = n(t.token?.liquidity);
  if (lik !== null && lik < LIKUIDITAS_MIN_USD) return "nol";
  const hp = t.token?.is_honeypot;
  const honeypot = hp === true || hp === 1 || (typeof hp === "string" && /^(true|1)$/i.test(hp.trim()));
  if (honeypot && !(n0(t.history_sold_amount) > 0) && (lik === null || lik < HONEYPOT_LIKUIDITAS_MAKS_USD)) return "nol";
  if (lik === null) return LIKUIDITAS_KOSONG_NOL ? "nol" : "takDiketahui";
  return "ok";
}
/** FUNGSI MURNI: nilai kini bagian sendiri dianggap 0 (statusLikuiditas "nol"). */
export const tokenTanpaLikuiditas = (t: TokenHoldings): boolean => statusLikuiditas(t) === "nol";
/** Harga kini untuk token campuran: 0 bila tanpa likuiditas, null bila likuiditas tak diketahui / harga hilang. */
const hargaKiniToken = (t: TokenHoldings): number | null => {
  const s = statusLikuiditas(t);
  return s === "nol" ? 0 : s === "takDiketahui" ? null : n(t.token?.price);
};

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
  /** BELI-SENDIRI-3: unit tak terlacak ≤ 10 % yang dikeluarkan dari sampel — biaya beli bagian itu (bukan rugi) */
  biayaTakTerlacakDikeluarkanUsd?: number;
  /** BELI-SENDIRI-3: masih dipegang tetapi honeypot/likuiditas rendah → nilai kini 0; nilaiGmgnUsd = nilai menurut harga GMGN yang diabaikan */
  tanpaLikuiditas?: { nilaiGmgnUsd: number };
  /** masih dipegang tetapi field liquidity tidak ada → belum terealisasi null (biaya sisa ikut bobot tak dinilai) */
  likuiditasTakDiketahui?: boolean;
  /** token ber-relayer tanpa kejadian: biaya unit yang ditransfer keluar dengan tujuan tak terpastikan (jual Fomo lewat relayer?) — ikut bobot */
  biayaTransferKeluarTakPastiUsd?: number;
}

const takLengkap = (alasan: string, biayaTakTerlacakUsd?: number): HasilToken => ({
  status: "TAK_LENGKAP", modalUsd: 0, terealisasiUsd: 0, belumUsd: null, terjual: false, biayaTransferKeluarUsd: 0, alasan,
  ...(biayaTakTerlacakUsd !== undefined ? { biayaTakTerlacakUsd } : {}),
});

/** FUNGSI MURNI: token beli-bersih (atau campuran debu), metode biaya rata-rata dari angka history_* GMGN.
 *  sendiri = beli swap + transfer relayer Fomo; masuk = sendiri + transfer asing (asing hanya > 0 untuk campuran debu);
 *  porsiSendiri = sendiri ÷ masuk; biaya = bought_cost + bought_fee + USD relayer.
 *  terealisasi = (sold_income − sold_fee) × porsiSendiri − biaya × min(1, sold ÷ masuk);
 *  belum = usd_value × porsiSendiri − biaya × min(1, balance ÷ masuk) (honeypot/likuiditas rendah: nilai kini 0).
 *  Unit tak terlacak (masuk − jual − transfer keluar − saldo) ≤ 10 % → biaya × porsinya dikeluarkan dari sampel (modal berkurang,
 *  bukan rugi); > 10 % → TAK_LENGKAP. Tanpa `kl` → klasifikasiToken(t) tanpa data relayer. */
export function nilaiTokenBersih(t: TokenHoldings, kl: KlasifikasiToken = klasifikasiToken(t)): HasilToken {
  const dibeli = Math.max(0, n0(t.history_bought_amount));
  const relQ = Math.max(0, kl.relayerQ);
  const sendiriQ = dibeli + relQ;
  if (!(sendiriQ > 0)) return takLengkap("jumlah beli 0/tidak ada");
  if (kl.kat === "campuran" && !kl.asingDebu) return takLengkap(`transfer masuk asing ${kl.asingQ} bukan debu — perlu kejadian berurutan`);
  const asing = kl.kat === "campuran" ? Math.max(0, kl.asingQ) : 0;
  const masuk = sendiriQ + asing;
  const porsiSendiri = sendiriQ / masuk;
  let biaya = 0;
  if (dibeli > 0) {
    const biayaBeli = n(t.history_bought_cost);
    if (biayaBeli === null || !(biayaBeli > 0)) return takLengkap("biaya beli kosong/0 padahal unit dibeli ada");
    biaya += biayaBeli + Math.max(0, n0(t.history_bought_fee));
  }
  if (relQ > 0) {
    if (kl.relayerUsd === null || !(kl.relayerUsd > 0)) return takLengkap("USD transfer relayer kosong (cost_usd & token_amount × price_usd) padahal unit relayer ada");
    biaya += kl.relayerUsd;
  }
  const dijual = Math.max(0, n0(t.history_sold_amount));
  const pendapatan = n(t.history_sold_income);
  if (dijual > 0 && pendapatan === null) return takLengkap("pendapatan jual kosong padahal unit dijual ada");
  const tout = Math.max(0, n0(t.history_transfer_out_amount));
  let saldo = Math.max(0, n0(t.balance));
  if (saldo <= EPS_SISA * masuk) saldo = 0; // debu floating bukan "masih dipegang"
  const keluarDanSisa = dijual + tout + saldo;
  if (keluarDanSisa > masuk * (1 + TOLERANSI_UNIT)) return takLengkap(`jual ${dijual} + transfer keluar ${tout} + saldo ${saldo} > masuk ${masuk}: persediaan tak berlabel`, biaya);
  const hilang = Math.max(0, masuk - keluarDanSisa);
  if (hilang > UNIT_TAK_TERLACAK_MAKS * masuk) return takLengkap(`unit tak terlacak ${hilang} dari ${masuk} (> ${UNIT_TAK_TERLACAK_MAKS * 100} %; bukan jual/transfer keluar/saldo; mis. burn)`, biaya * Math.min(1, hilang / masuk));
  const fJual = Math.min(1, dijual / masuk);
  const terealisasi = dijual > 0 ? ((pendapatan ?? 0) - Math.max(0, n0(t.history_sold_fee))) * porsiSendiri - biaya * fJual : 0;
  // transfer keluar unit sendiri: biayanya keluar dari sampel (bukan rugi)
  const fTout = Math.min(Math.max(0, 1 - fJual), tout / masuk);
  const biayaTout = biaya * fTout;
  // unit tak terlacak ≤ 10 %: dikeluarkan dari sampel seperti transfer keluar (sisa pecahan floating tidak dicatat)
  const fHilang = hilang > EPS_SISA * masuk ? Math.min(Math.max(0, 1 - fJual - fTout), hilang / masuk) : 0;
  const biayaHilang = biaya * fHilang;
  let belum: number | null;
  let likRendah: { tanpaLikuiditas: { nilaiGmgnUsd: number } } | { likuiditasTakDiketahui: true } | Record<string, never> = {};
  if (saldo <= 0) belum = 0;
  else {
    const harga = n(t.token?.price);
    const nilaiGmgn = n(t.usd_value) ?? (harga !== null ? saldo * harga : null);
    const lik = statusLikuiditas(t);
    if (lik === "nol") {
      belum = -biaya * Math.min(1, saldo / masuk); // nilai kini 0 (honeypot / tanpa likuiditas), bukan harga GMGN
      likRendah = { tanpaLikuiditas: { nilaiGmgnUsd: Math.max(0, (nilaiGmgn ?? 0) * porsiSendiri) } };
    } else if (lik === "takDiketahui") {
      belum = null; // likuiditas tidak diketahui: nilai kini tidak diketahui (bukan harga GMGN, bukan 0)
      likRendah = { likuiditasTakDiketahui: true };
    } else belum = nilaiGmgn === null ? null : nilaiGmgn * porsiSendiri - biaya * Math.min(1, saldo / masuk);
  }
  const sisaTanpaHarga = belum === null ? { biayaSisaTanpaHargaUsd: biaya * Math.min(1, saldo / masuk) } : {};
  return {
    status: "DINILAI", modalUsd: biaya - biayaTout - biayaHilang, terealisasiUsd: terealisasi, belumUsd: belum, terjual: dijual > 0, biayaTransferKeluarUsd: biayaTout, alasan: null,
    ...sisaTanpaHarga, ...(biayaHilang > 0 ? { biayaTakTerlacakDikeluarkanUsd: biayaHilang } : {}), ...likRendah,
  };
}

/** USD satu kejadian beli/jual: cost_usd > 0, atau token_amount × price_usd; tidak ada → null (BUKAN 0). */
function usdKejadian(k: Kejadian, q: number): number | null {
  const c = n(k.cost_usd);
  if (c !== null && c > 0) return c;
  const p = n(k.price_usd);
  if (p !== null && p > 0 && q > 0) return q * p;
  return null;
}

/** FUNGSI MURNI: kejadian token campuran (MENTAH, sebelum petakanRelayer) WAJIB cocok dengan total history_* holdings sebelum dinilai:
 *  unit per tipe (5 %), USD beli/jual (5 %), persediaan akhir vs balance (5 %). Mendeteksi kejadian hilang (jendela histori API, tipe
 *  tak dikenal, halaman hilang) dan satuan salah (token_amount mentah tanpa desimal, arti cost_usd). BELI-SENDIRI-3: JUMLAH transaksi
 *  per tipe TIDAK dibandingkan lagi (API beda hitungan: sell 19 vs 16, buy 10 vs 3 padahal unit & USD cocok). Kembalikan null bila
 *  cocok, atau alasan tidak cocok. */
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
    if (!cocok(j[tp].q, h, TOLERANSI_REKONSILIASI)) return `unit ${tp} kejadian ${j[tp].q} ≠ ${String(f)} ${h}`;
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
  if (Math.abs(akhir - saldo) > TOLERANSI_REKONSILIASI * masuk + 1e-9) return `persediaan akhir kejadian ${akhir} ≠ balance ${saldo}`;
  return null;
}

/** FUNGSI MURNI: transfer masuk DARI relayer Fomo (from_address ∈ relayer; tx_hash ∈ txRelayer agregat wallet HANYA bila from_address
 *  kosong) → kejadian "buy" (USD = cost_usd / token_amount × price_usd; kosong → nilaiTokenCampuran TAK_LENGKAP). Transfer keluar KE
 *  relayer (to_address ∈ relayer) → "sell" (jual lewat aplikasi Fomo; USD kosong → TAK_LENGKAP). Transfer dari/ke alamat lain tetap.
 *  tanpaAsal = transfer masuk tanpa from_address yang tidak terpetakan lewat tx (asal tak terpastikan). Alamat dibandingkan
 *  ternormalisasi (EVM huruf kecil). Panggil SESUDAH rekonsiliasiKejadian (yang memakai jenis mentah). */
export function petakanRelayer(chain: string, kejadian: Kejadian[], relayer: readonly string[], txRelayer: readonly string[] = []):
  { kejadian: Kejadian[]; relayerQ: number; relayerN: number; jualQ: number; jualN: number; tanpaAsal: number } {
  const rel = new Set(relayer.map((a) => normWallet(chain, a)));
  const tx = new Set(txRelayer.map((h) => h.trim().toLowerCase()));
  let relayerQ = 0, relayerN = 0, jualQ = 0, jualN = 0, tanpaAsal = 0;
  const out = kejadian.map((k) => {
    if (k.event_type === "transfer_out") {
      const ke = k.to_address ? normWallet(chain, String(k.to_address)) : "";
      if (!(ke && rel.has(ke))) return k;
      jualQ += Math.max(0, n0(k.token_amount)); jualN++;
      return { ...k, event_type: "sell" as const };
    }
    if (k.event_type !== "transfer_in") return k;
    const dari = k.from_address ? normWallet(chain, String(k.from_address)) : "";
    // tx_hash hanya cadangan bila from_address kosong (satu tx bisa memuat transfer dari alamat lain)
    const lewatTx = !dari && !!k.tx_hash && tx.has(String(k.tx_hash).trim().toLowerCase());
    if (!(dari && rel.has(dari)) && !lewatTx) { if (!dari) tanpaAsal++; return k; }
    relayerQ += Math.max(0, n0(k.token_amount)); relayerN++;
    return { ...k, event_type: "buy" as const };
  });
  return { kejadian: out, relayerQ, relayerN, jualQ, jualN, tanpaAsal };
}

/** FUNGSI MURNI: token campuran dari kejadian berurutan. KEBIJAKAN ATRIBUSI: proporsional menurut persediaan saat kejadian.
 *  Dua persediaan: sendiri {qty, biaya} dan asing {qty}. Urut timestamp naik; seri sama = urutan masukan (sort stabil;
 *  ambilKejadian menyusun beli, transfer masuk, jual, transfer keluar — lihat KEBIJAKAN_SERI). USD beli/jual kosong →
 *  token_amount × price_usd, tetap kosong → TAK_LENGKAP (tidak pernah 0). Panggil rekonsiliasiKejadian lebih dulu (lalu petakanRelayer).
 *  hargaKini 0 = honeypot/tanpa likuiditas (nilai kini 0). saldoAkhir (balance holdings) diberikan → persediaan terlacak yang melebihi
 *  saldo (unit tak terlacak, ≤ 10 % persediaan terbesar) dikeluarkan proporsional seperti transfer keluar; > 10 % → TAK_LENGKAP. */
export function nilaiTokenCampuran(kejadian: Kejadian[], hargaKini: number | null, saldoAkhir?: number | null): HasilToken & { sisaSendiri: { qty: number; biaya: number }; sisaAsing: number; kebijakan: string } {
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
    if (q > total * (1 + TOLERANSI_REKONSILIASI) + 1e-9) return gagal(`${k.event_type} ${q} > persediaan terlacak ${total}: persediaan awal tak terlacak`);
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
  // unit tak terlacak di akhir (persediaan terlacak > balance holdings): dikeluarkan proporsional (bukan rugi), ≤ 10 % persediaan terbesar
  let biayaHilang = 0;
  const saldo = saldoAkhir === null || saldoAkhir === undefined ? null : Math.max(0, saldoAkhir);
  if (saldo !== null) {
    const total = sendiri.qty + asing;
    const hilang = total - saldo;
    if (hilang > EPS_SISA * maksPersediaan) {
      if (hilang > UNIT_TAK_TERLACAK_MAKS * maksPersediaan) return gagal(`unit tak terlacak ${hilang} dari persediaan ${maksPersediaan} (> ${UNIT_TAK_TERLACAK_MAKS * 100} %)`);
      const qSendiri = total > 0 ? hilang * (sendiri.qty / total) : 0;
      biayaHilang = sendiri.qty > 0 ? sendiri.biaya * (qSendiri / sendiri.qty) : 0;
      sendiri.qty = Math.max(0, sendiri.qty - qSendiri);
      asing = Math.max(0, asing - (hilang - qSendiri));
      if (sendiri.qty <= EPS_SISA * maksPersediaan) sendiri.qty = 0;
      if (asing <= EPS_SISA * maksPersediaan) asing = 0;
      sendiri.biaya = sendiri.qty > 0 ? Math.max(0, sendiri.biaya - biayaHilang) : 0;
    }
  }
  const belum = sendiri.qty <= 0 ? 0 : hargaKini === null ? null : sendiri.qty * hargaKini - sendiri.biaya;
  return {
    status: "DINILAI", modalUsd: modal - biayaTout - biayaHilang, terealisasiUsd: terealisasi, belumUsd: belum, terjual, biayaTransferKeluarUsd: biayaTout, alasan: null,
    ...(belum === null ? { biayaSisaTanpaHargaUsd: sendiri.biaya } : {}),
    ...(biayaHilang > 0 ? { biayaTakTerlacakDikeluarkanUsd: biayaHilang } : {}),
    sisaSendiri: { ...sendiri }, sisaAsing: asing, kebijakan: KEBIJAKAN_ATRIBUSI,
  };
}

export type Vonis = "UNTUNG" | "UNTUNG_1_TOKEN" | "BELUM_JUAL_UNTUNG" | "RUGI" | "DATA_KURANG";

export interface TokenTakDinilai { simbol: string | null; token: string; kategori: KategoriToken; sebab: string; bobotUsd: number }

/** Info pengambilan transferIn tingkat wallet (asal transfer relayer vs asing). lewatHorizon = kejadian sudah mencapai horizon 30 hari
 *  (semua token relayer 30 hari terlihat); berhenti = sebab berhenti. */
export interface InfoTransferWallet {
  diambil: boolean; halaman: number; lengkap: boolean; alasan: string | null;
  lewatHorizon?: boolean; berhenti?: "batasWaktu" | "semuaCocok" | "habis" | "halaman" | "anggaran" | "galat";
}

export interface KontrakBukti {
  /** "BELI-SENDIRI-2" pada kontrak lama yang tersimpan (tetap terbaca; field BELI-SENDIRI-3 di bawah absen) */
  metodeVersi: MetodeVersi;
  chain: string;
  wallet: string;
  fetchedAt: number;
  periode: string;
  lengkapHalaman: boolean;
  kebijakanAtribusi: string;
  kebijakanSeri: string;
  /** BELI-SENDIRI-3: alamat relayer Fomo yang BERLAKU untuk chain ini saat dinilai (config nilaiDompet.relayerFomo); [] = tanpa relayer */
  relayerDipakai?: string[];
  /** BELI-SENDIRI-3: pengambilan transferIn tingkat wallet (null/absen = tidak diambil, mis. Solana) */
  transferWallet?: InfoTransferWallet | null;
  /** verifikasi BS3: false = holdings hide_airdrop=false terpotong, token airdrop/relayer bisa tersembunyi (absen = semua terlihat) */
  holdingsSemuaTerlihat?: boolean;
  cakupan: {
    bersih: number; bersihTakLengkap: number;
    /** token campuran dengan transfer asing debu (≤ 2 % unit, atau ≤ $20 sejak BELI-SENDIRI-3), dinilai seperti bersih */
    campuranDebuSebagaiBersih: number;
    campuranDinilai: number; campuranTakLengkap: number; campuranTidakDiambil: number; campuranDiBawahAmbang: number;
    transferSajaTerlihat: number; kosong: number;
    transferKeluarSendiri: { nToken: number; biayaUsd: number };
    /** token beli yang unitnya hilang (> 10 % sejak BELI-SENDIRI-3) / tak berlabel → TAK_LENGKAP; biayaUsd = biaya beli terdampak */
    unitTakTerlacak: { nToken: number; biayaUsd: number };
    /** BELI-SENDIRI-3: token yang menerima transfer dari relayer Fomo (dihitung sebagai beli); usd = Σ USD relayer yang diketahui */
    relayerToken?: { nToken: number; usd: number };
    /** BELI-SENDIRI-3: token dengan agregat transfer wallet ≠ holdings → transfernya dianggap asing (relayer tak terpastikan) */
    relayerTakCocok?: number;
    /** BELI-SENDIRI-3: transfer asing debu yang diabaikan (token dinilai seperti bersih); usd = Σ USD asing yang diketahui */
    asingDiabaikan?: { nToken: number; usd: number };
    /** BELI-SENDIRI-3: unit tak terlacak ≤ 10 % yang dikeluarkan dari sampel; biayaUsd = biaya beli bagian itu (bukan rugi) */
    unitTakTerlacakDikeluarkan?: { nToken: number; biayaUsd: number };
    /** BELI-SENDIRI-3: token dinilai yang masih dipegang tetapi honeypot/likuiditas < $1.000 → nilai kini 0; nilaiGmgnUsd diabaikan */
    tokenTanpaLikuiditas?: { nToken: number; nilaiGmgnUsd: number };
    /** verifikasi BS3: token dinilai yang masih dipegang tanpa field liquidity → belum null (biaya sisa ikut bobot tak dinilai) */
    likuiditasTakDiketahui?: number;
    /** verifikasi BS3: token transfer-saja ber-asal tak terpastikan (agregat ≠ holdings, sudah dijual / ada relayer sebagian):
     *  dinilai = kejadian membuktikan relayer; asingTerbukti = kejadian membuktikan semua asing (transfer saja); takDinilai = tak
     *  diambil / from_address kosong / tak lengkap (bobotUsd ikut bobot tak dinilai) */
    asalTransferTakPasti?: { nToken: number; dinilai: number; asingTerbukti: number; takDinilai: number; bobotUsd: number };
    /** verifikasi BS3: token ber-relayer dengan transfer keluar tanpa kejadian (tujuan tak terpastikan; jual Fomo lewat relayer?) —
     *  biayaUsd = biaya unit yang ditransfer keluar, ikut bobot tak dinilai */
    transferKeluarTakPasti?: { nToken: number; biayaUsd: number };
    /** verifikasi BS3: token dengan transfer keluar KE relayer yang dihitung sebagai jual */
    jualLewatRelayer?: { nToken: number };
    /** verifikasi BS3: holdings hide_airdrop=false terpotong → token relayer ≤ 30 hari (agregat transferIn wallet) yang tak ada di
     *  holdings; usd = USD relayer (ikut bobot tak dinilai) */
    relayerTanpaHoldings?: { nToken: number; usd: number };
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
  /** BELI-SENDIRI-3: relayer Fomo chain ini (absen/[] = tanpa relayer, mis. Solana) */
  relayer?: string[];
  /** BELI-SENDIRI-3: agregat transferIn tingkat wallet per token (kunci = alamat token ternormalisasi: EVM huruf kecil) */
  transferWallet?: { perToken: Map<string, AgregatTransfer>; info: InfoTransferWallet } | null;
  /** verifikasi BS3: false = holdings hide_airdrop=false terpotong (holdings hide_airdrop=true dipakai); absen/true = semua terlihat */
  holdingsSemuaTerlihat?: boolean;
}

/** Kunci token ternormalisasi (EVM huruf kecil, Solana apa adanya). */
const kunciToken = (chain: string, t: TokenHoldings): string => normWallet(chain, String(t.token?.token_address ?? ""));

/** Token holdings ini quote (WETH/USDC/…)? */
const quoteHoldings = (chain: string, t: TokenHoldings): boolean => tokenQuote(chain, t.token?.token_address, t.token?.symbol);

/** FUNGSI MURNI: klasifikasi satu token holdings dengan agregat transfer wallet (bila ada). Token quote tidak pernah memakai agregat
 *  relayer (hasil jual Fomo dikirim balik relayer ≠ beli). */
export function klasifikasiDenganWallet(chain: string, t: TokenHoldings, tw: InputRingkas["transferWallet"]): KlasifikasiToken {
  if (!tw || quoteHoldings(chain, t)) return klasifikasiToken(t);
  return klasifikasiToken(t, tw.perToken.get(kunciToken(chain, t)) ?? agregatKosong());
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
    relayerToken: { nToken: 0, usd: 0 }, relayerTakCocok: 0, asingDiabaikan: { nToken: 0, usd: 0 }, unitTakTerlacakDikeluarkan: { nToken: 0, biayaUsd: 0 },
    tokenTanpaLikuiditas: { nToken: 0, nilaiGmgnUsd: 0 }, likuiditasTakDiketahui: 0,
    asalTransferTakPasti: { nToken: 0, dinilai: 0, asingTerbukti: 0, takDinilai: 0, bobotUsd: 0 }, transferKeluarTakPasti: { nToken: 0, biayaUsd: 0 },
    jualLewatRelayer: { nToken: 0 }, relayerTanpaHoldings: { nToken: 0, usd: 0 },
    catatan: "transfer masuk dari relayer Fomo = beli, transfer keluar ke relayer = jual; transfer dari alamat lain (airdrop/scam/debu) tidak dihitung — "
      + "token transfer saja yang terlihat dianggap tidak ada, yang disembunyikan GMGN (hide_airdrop, Solana & EVM tanpa relayer; EVM ber-relayer "
      + "hide_airdrop=false) tidak terlihat",
  };
  const relayer = [...new Set((inp.relayer ?? []).map((a) => normWallet(inp.chain, a)).filter(Boolean))];
  const tw = relayer.length ? inp.transferWallet ?? null : null;
  const semuaTerlihat = inp.holdingsSemuaTerlihat !== false;
  type Baris = { t: TokenHoldings; kat: KategoriToken; h: HasilToken };
  const dinilai: Baris[] = [];
  const tak: TokenTakDinilai[] = [];
  const catatTak = (t: TokenHoldings, kat: KategoriToken, sebab: string, biayaTakTerlacak = 0) =>
    tak.push({ simbol: t.token?.symbol ?? null, token: String(t.token?.token_address ?? ""), kategori: kat, sebab, bobotUsd: Math.max(bobotGmgn(t), biayaTakTerlacak) });
  for (const t of inp.token) {
    const quote = quoteHoldings(inp.chain, t);
    const kl = klasifikasiDenganWallet(inp.chain, t, tw);
    const kat = kl.kat;
    const jalur = jalurKejadian(t, kl, relayer.length > 0 && !quote);
    if (kl.asal === "takCocok") cak.relayerTakCocok = (cak.relayerTakCocok ?? 0) + 1;
    if (kl.relayerQ > 0) { cak.relayerToken!.nToken++; cak.relayerToken!.usd += kl.relayerUsd ?? 0; }
    if (kat === "transferSaja" && jalur !== "asalTakPasti") { cak.transferSajaTerlihat++; continue; }
    if (kat === "kosong") { cak.kosong++; continue; }
    const addr = String(t.token?.token_address ?? "");
    let h: HasilToken;
    if (jalur === null || (jalur === "keluarRelayer" && !inp.kejadian.has(addr))) {
      h = nilaiTokenBersih(t, kl);
      if (h.status !== "DINILAI") {
        cak.bersihTakLengkap++;
        if (h.biayaTakTerlacakUsd !== undefined) { cak.unitTakTerlacak.nToken++; cak.unitTakTerlacak.biayaUsd += h.biayaTakTerlacakUsd; }
        catatTak(t, kat, h.alasan ?? "tak lengkap", h.biayaTakTerlacakUsd ?? 0);
        continue;
      }
      if (kat === "bersih") cak.bersih++;
      else { cak.campuranDebuSebagaiBersih++; cak.asingDiabaikan!.nToken++; cak.asingDiabaikan!.usd += kl.asingUsd ?? 0; }
      if (jalur === "keluarRelayer" && h.biayaTransferKeluarUsd > 0) {
        // jual Fomo kemungkinan = transfer ke relayer: tanpa kejadian tujuan tak terpastikan → biayanya ikut bobot tak dinilai
        h = { ...h, biayaTransferKeluarTakPastiUsd: h.biayaTransferKeluarUsd };
        cak.transferKeluarTakPasti!.nToken++; cak.transferKeluarTakPasti!.biayaUsd += h.biayaTransferKeluarUsd;
      }
    } else {
      const kj = inp.kejadian.get(addr);
      const sebabTak = inp.sebabTakDiambil?.get(addr);
      if (!kj) {
        if (jalur === "asalTakPasti") {
          const bobot = bobotJalur(t, kl, jalur);
          cak.asalTransferTakPasti!.nToken++; cak.asalTransferTakPasti!.takDinilai++; cak.asalTransferTakPasti!.bobotUsd += bobot;
          catatTak(t, kat, `asal transfer tak terpastikan (agregat transferIn wallet ≠ holdings): ${sebabTak ?? (bobot >= AMBANG_MATERIAL_USD ? "kejadian tidak diambil" : `di bawah ambang $${AMBANG_MATERIAL_USD}`)}`, bobot);
          continue;
        }
        cak.campuranTidakDiambil++;
        const material = tokenMaterial(t);
        if (!material) cak.campuranDiBawahAmbang++;
        catatTak(t, kat, sebabTak ?? (material ? "kejadian tidak diambil" : `di bawah ambang $${AMBANG_MATERIAL_USD}`));
        continue;
      }
      // rekonsiliasi pada jenis MENTAH (beli swap vs history_bought_*, semua transfer vs history_transfer_*), lalu relayer → beli/jual
      const tidakCocok = rekonsiliasiKejadian(t, kj);
      let jualRelayer = false;
      if (tidakCocok) h = takLengkap(`kejadian ≠ holdings: ${tidakCocok}`);
      else {
        const p = petakanRelayer(inp.chain, kj, quote ? [] : relayer, quote ? [] : kl.txRelayer);
        jualRelayer = p.jualN > 0;
        if (jalur === "asalTakPasti" && p.relayerQ <= 0 && p.tanpaAsal === 0) {
          // kejadian membuktikan semua transfer masuk dari alamat lain (airdrop/scam) → transfer saja, tidak dihitung
          cak.asalTransferTakPasti!.nToken++; cak.asalTransferTakPasti!.asingTerbukti++; cak.transferSajaTerlihat++;
          continue;
        }
        if (jalur === "asalTakPasti" && p.relayerQ <= 0) h = takLengkap(`asal transfer tak terpastikan: ${p.tanpaAsal} transfer masuk tanpa from_address`);
        else if (kl.asal === "wallet" && !cocokRel(p.relayerQ, kl.relayerQ, TOLERANSI_REKONSILIASI))
          h = takLengkap(`unit relayer di kejadian token ${p.relayerQ} ≠ agregat transfer wallet ${kl.relayerQ}`);
        else h = nilaiTokenCampuran(p.kejadian, hargaKiniToken(t), Math.max(0, n0(t.balance)));
      }
      if (jalur === "asalTakPasti") cak.asalTransferTakPasti!.nToken++;
      if (h.status !== "DINILAI") {
        cak.campuranTakLengkap++;
        const bobot = bobotJalur(t, kl, jalur);
        if (jalur === "asalTakPasti") { cak.asalTransferTakPasti!.takDinilai++; cak.asalTransferTakPasti!.bobotUsd += bobot; }
        catatTak(t, kat, h.alasan ?? "tak lengkap", bobot);
        continue;
      }
      if (jalur === "asalTakPasti") cak.asalTransferTakPasti!.dinilai++;
      if (jualRelayer) cak.jualLewatRelayer!.nToken++;
      const sisa = (h as ReturnType<typeof nilaiTokenCampuran>).sisaSendiri;
      const lik = statusLikuiditas(t);
      if (sisa && sisa.qty > 0 && lik === "nol") h = { ...h, tanpaLikuiditas: { nilaiGmgnUsd: Math.max(0, sisa.qty * (n(t.token?.price) ?? 0)) } };
      if (sisa && sisa.qty > 0 && lik === "takDiketahui") h = { ...h, likuiditasTakDiketahui: true };
      cak.campuranDinilai++;
    }
    if (h.biayaTransferKeluarUsd > 0) { cak.transferKeluarSendiri.nToken++; cak.transferKeluarSendiri.biayaUsd += h.biayaTransferKeluarUsd; }
    if (h.biayaTakTerlacakDikeluarkanUsd) { cak.unitTakTerlacakDikeluarkan!.nToken++; cak.unitTakTerlacakDikeluarkan!.biayaUsd += h.biayaTakTerlacakDikeluarkanUsd; }
    if (h.tanpaLikuiditas) { cak.tokenTanpaLikuiditas!.nToken++; cak.tokenTanpaLikuiditas!.nilaiGmgnUsd += h.tanpaLikuiditas.nilaiGmgnUsd; }
    if (h.likuiditasTakDiketahui) cak.likuiditasTakDiketahui = (cak.likuiditasTakDiketahui ?? 0) + 1;
    dinilai.push({ t, kat, h });
  }
  // holdings hide_airdrop=false terpotong: token relayer ≤ 30 hari (agregat transferIn wallet) yang tidak ada di holdings → bobot USD relayer
  const alasanRelayerTersembunyi: string[] = [];
  if (!semuaTerlihat && relayer.length) {
    const ada = new Set(inp.token.map((t) => kunciToken(inp.chain, t)));
    const horizon = Math.floor((inp.fetchedAt - HORIZON_TX30D_MS) / 1000);
    let usdRelayerTanpaHoldingsHilang = 0;
    for (const [tok, g] of tw?.perToken ?? []) {
      if (!(g.relayerQ > 0) || ada.has(tok) || tokenQuote(inp.chain, tok, g.simbol)) continue;
      if (!((g.relayerTsMaks ?? 0) >= horizon)) continue;
      cak.relayerTanpaHoldings!.nToken++; cak.relayerTanpaHoldings!.usd += g.relayerUsd;
      tak.push({ simbol: g.simbol ?? null, token: tok, kategori: "bersih", sebab: "beli lewat relayer ≤ 30 hari tetapi tidak ada di holdings (hide_airdrop=false terpotong)", bobotUsd: g.relayerUsd });
      if (g.relayerUsdHilang > 0) usdRelayerTanpaHoldingsHilang++;
    }
    // biaya tak diketahui ≠ $0: token relayer tersembunyi tanpa USD tidak boleh berbobot nol diam-diam
    if (usdRelayerTanpaHoldingsHilang > 0) alasanRelayerTersembunyi.push(`${usdRelayerTanpaHoldingsHilang} token beli lewat relayer tidak ada di holdings dan USD transfernya kosong (biaya tak diketahui)`);
    const buktiRelayer = cak.relayerToken!.nToken > 0 || [...(tw?.perToken.values() ?? [])].some((g) => g.relayerQ > 0);
    const terjangkau = !!tw && (tw.info.lewatHorizon === true || tw.info.berhenti === "habis");
    if (!terjangkau && (buktiRelayer || !tw || tw.info.halaman === 0))
      alasanRelayerTersembunyi.push(`holdings airdrop terpotong (> ${MAKS_HALAMAN_HOLDINGS_AIRDROP} halaman hide_airdrop=false) & transferIn wallet tidak mencapai 30 hari: token beli lewat relayer Fomo bisa tersembunyi`);
  }
  cak.transferKeluarSendiri.biayaUsd = bulat(cak.transferKeluarSendiri.biayaUsd);
  cak.unitTakTerlacak.biayaUsd = bulat(cak.unitTakTerlacak.biayaUsd);
  cak.relayerToken!.usd = bulat(cak.relayerToken!.usd);
  cak.asingDiabaikan!.usd = bulat(cak.asingDiabaikan!.usd);
  cak.unitTakTerlacakDikeluarkan!.biayaUsd = bulat(cak.unitTakTerlacakDikeluarkan!.biayaUsd);
  cak.tokenTanpaLikuiditas!.nilaiGmgnUsd = bulat(cak.tokenTanpaLikuiditas!.nilaiGmgnUsd);
  cak.asalTransferTakPasti!.bobotUsd = bulat(cak.asalTransferTakPasti!.bobotUsd);
  cak.transferKeluarTakPasti!.biayaUsd = bulat(cak.transferKeluarTakPasti!.biayaUsd);
  cak.relayerTanpaHoldings!.usd = bulat(cak.relayerTanpaHoldings!.usd);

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
  // transfer keluar token ber-relayer tanpa kejadian (jual Fomo lewat relayer?): biayanya tidak boleh diam-diam "bukan rugi"
  const bobotKeluarTakPasti = dinilai.reduce((s, b) => s + (b.h.biayaTransferKeluarTakPastiUsd ?? 0), 0);
  const bobotTak = tak.reduce((s, x) => s + x.bobotUsd, 0) + bobotTanpaHarga + bobotKeluarTakPasti;
  const bobotDinilai = dinilai.reduce((s, b) => s + Math.abs(b.h.terealisasiUsd) + Math.abs(b.h.belumUsd ?? 0), 0);
  const porsiTak = bobotDinilai > 0 ? bobotTak / bobotDinilai : bobotTak > 0 ? null : 0;
  const takTerlaluBesar = bobotTak > 0 && (bobotDinilai <= 0 || bobotTak > PORSI_TAK_DINILAI_MAKS_USULAN * bobotDinilai);
  const topTak = [...tak].sort((a, b) => b.bobotUsd - a.bobotUsd).slice(0, 5).map((x) => ({ ...x, bobotUsd: bulat(x.bobotUsd) }));

  const alasanCukup: string[] = [];
  if (!inp.lengkapHalaman) alasanCukup.push(`halaman holdings terpotong (> ${MAKS_HALAMAN_HOLDINGS} halaman)`);
  if (terjual.length < MIN_TOKEN_TERJUAL_USULAN) alasanCukup.push(`token terjual dinilai ${terjual.length} < ${MIN_TOKEN_TERJUAL_USULAN} (ambang usulan)`);
  if (takTerlaluBesar) alasanCukup.push(`token tak dinilai berbobot $${Math.round(bobotTak).toLocaleString("id-ID")} > ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} % dari Σ|hasil| token dinilai $${Math.round(bobotDinilai).toLocaleString("id-ID")} (terbesar: ${[...topTak.slice(0, 3).map((x) => `${x.simbol ?? x.token.slice(0, 6)} — ${x.sebab}`), ...(bobotTanpaHarga > 0 ? [`biaya $${Math.round(bobotTanpaHarga).toLocaleString("id-ID")} token dipegang tanpa harga/likuiditas`] : []), ...(bobotKeluarTakPasti > 0 ? [`biaya $${Math.round(bobotKeluarTakPasti).toLocaleString("id-ID")} transfer keluar token relayer tujuan tak terpastikan`] : [])].join("; ")})`);
  alasanCukup.push(...alasanRelayerTersembunyi);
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
  if ((tak.length || bobotTanpaHarga > 0 || bobotKeluarTakPasti > 0) && !takTerlaluBesar) alasan.push(`${tak.length} token tidak dinilai${bobotTanpaHarga > 0 ? ` + ${belumTanpaHarga} token dipegang tanpa harga` : ""}${bobotKeluarTakPasti > 0 ? ` + transfer keluar token relayer tak terpastikan` : ""}, bobot $${Math.round(bobotTak).toLocaleString("id-ID")} (≤ ${PORSI_TAK_DINILAI_MAKS_USULAN * 100} % hasil dinilai)`);
  // terlihat di log & kontrak (bukan penentu vonis sendiri; bobotnya sudah di atas)
  if (tw && !tw.info.lengkap) alasan.push(`transferIn wallet tidak lengkap (${tw.info.alasan ?? "?"})`);
  if ((cak.relayerTakCocok ?? 0) > 0) alasan.push(`${cak.relayerTakCocok} token: agregat transferIn wallet ≠ holdings (asal transfer dari kejadian per token / tak dinilai)`);

  const adaNilai = dinilai.length > 0;
  return {
    metodeVersi: METODE_VERSI, chain: inp.chain, wallet: inp.wallet, fetchedAt: inp.fetchedAt,
    periode: "token aktif 30 hari (GMGN tx30d); histori penuh per token", lengkapHalaman: inp.lengkapHalaman,
    kebijakanAtribusi: KEBIJAKAN_ATRIBUSI, kebijakanSeri: KEBIJAKAN_SERI,
    relayerDipakai: [...relayer], transferWallet: tw ? { ...tw.info } : null, holdingsSemuaTerlihat: semuaTerlihat,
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
  /** BELI-SENDIRI-3: relayer Fomo chain wallet ini (diisi tick dari config nilaiDompet.relayerFomo; absen → config) */
  relayer?: string[];
}

/** Relayer Fomo chain ini dari config nilaiDompet.relayerFomo (ternormalisasi, unik). Config tak terbaca → bawaan (EVM: RELAYER_FOMO_BAWAAN). */
export function relayerChain(chain: ChainNilai): string[] {
  let daftar: string[];
  try {
    const r = getConfig().nilaiDompet?.relayerFomo as Partial<Record<ChainNilai, string[]>> | undefined;
    daftar = r?.[chain] ?? (chain === "solana" ? [] : [RELAYER_FOMO_BAWAAN]);
  } catch { daftar = chain === "solana" ? [] : [RELAYER_FOMO_BAWAAN]; }
  const sah: string[] = [];
  for (const a of daftar) {
    const x = normWallet(chain, String(a));
    if (!x) continue;
    // salah ketik alamat EVM diam-diam mematikan relayer → peringatan, alamat tak sah dibuang
    if (chain !== "solana" && !/^0x[0-9a-f]{40}$/.test(x)) { logger.warn(`nilai-dompet-chain: config nilaiDompet.relayerFomo.${chain} alamat tak sah "${x.slice(0, 50)}" diabaikan`); continue; }
    if (!sah.includes(x)) sah.push(x);
  }
  return sah;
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

/** Holdings dipaginasi sampai `next` kosong (≤ maksHalaman, bawaan MAKS_HALAMAN_HOLDINGS). Gagal di halaman mana pun → lempar (wallet
 *  gagal utuh). `list` bukan array → lempar (bukan dianggap holdings kosong). hideAirdrop bawaan: Solana true, EVM false (BELI-SENDIRI-3:
 *  "true" menyembunyikan token yang datang dari relayer Fomo tanpa swap). terpotong = "halaman" | "anggaran" bila lengkap=false. */
export async function ambilHoldings(chain: ChainNilai, wallet: string, o: OpsiAmbil, opsi: { hideAirdrop?: boolean; maksHalaman?: number } = {}):
  Promise<{ token: TokenHoldings[]; lengkap: boolean; halaman: number; terpotong?: "halaman" | "anggaran" }> {
  const out: TokenHoldings[] = [];
  const sudah = new Set<string>();
  const hide = opsi.hideAirdrop ?? chain === "solana";
  const maks = opsi.maksHalaman ?? MAKS_HALAMAN_HOLDINGS;
  let cursor = "", halaman = 0;
  for (;;) {
    if (halaman >= maks) return { token: out, lengkap: false, halaman, terpotong: "halaman" };
    const query: Record<string, string | number> = {
      chain: chainApi(chain), wallet_address: wallet, limit: 50, order_by: "last_active_timestamp", direction: "desc",
      hide_airdrop: hide ? "true" : "false", tx30d: "true", sellout: "true", showsmall: "true",
    };
    if (cursor) query.cursor = cursor;
    let d: Record<string, unknown>;
    try { d = await panggilGmgn({ jalur: JALUR_HOLDINGS, bertandaTangan: true, query }, o); }
    catch (err) { if (err instanceof AnggaranHabis) return { token: out, lengkap: false, halaman, terpotong: "anggaran" }; throw err; }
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
        const k: Kejadian = {
          timestamp: n0(a.timestamp), event_type: jenis, token_amount: n0(a.token_amount), cost_usd: n(a.cost_usd), price_usd: n(a.price_usd), tx_hash: a.tx_hash ? String(a.tx_hash) : null,
          from_address: a.from_address ? String(a.from_address) : null, to_address: a.to_address ? String(a.to_address) : null,
        };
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

/** Alamat token satu aktivitas tingkat wallet (bentuk GMGN: token.address; cadangan token.token_address / token_address). */
function alamatTokenAktivitas(a: Record<string, unknown>): string {
  const t = (a.token && typeof a.token === "object" ? a.token : {}) as Record<string, unknown>;
  const v = t.address ?? t.token_address ?? a.token_address;
  return typeof v === "string" ? v.trim() : "";
}

/** Simbol token satu aktivitas tingkat wallet (token.symbol), null bila tidak ada. */
function simbolTokenAktivitas(a: Record<string, unknown>): string | null {
  const t = (a.token && typeof a.token === "object" ? a.token : {}) as Record<string, unknown>;
  return typeof t.symbol === "string" && t.symbol.trim() ? t.symbol.trim() : null;
}

/** Kejadian transferIn TINGKAT WALLET (tanpa token_address; limit 100; cursor = data.next) → agregat per token: unit & USD dari relayer
 *  vs asing (from_address ternormalisasi). Berhenti (lengkap=true) saat: halaman memuat kejadian lebih tua dari batasTs (detik; 0 = tanpa
 *  batas), cursor habis, atau agregat SEMUA token `target` (alamat ternormalisasi → history_transfer_in_amount) sudah cocok (5 %) — yang
 *  terakhir hanya bila horizonTs 0 atau horizon sudah terlewati. MAKS_HALAMAN_TRANSFER_WALLET → lengkap=false. Urutan API tidak menurun
 *  (timestamp naik) → berhenti-dini dimatikan (hanya cursor/halaman). Anggaran habis → lengkap=false dengan agregat sebagian. event_type
 *  bukan transfer masuk → GagalKejadianTetap (pemanggil: semua transfer dianggap asing). `activities` bukan array / galat jaringan → lempar
 *  (wallet gagal utuh). Agregat yang tidak lengkap tertangkap rekonsiliasi unit vs holdings di klasifikasiToken (→ asal takCocok). */
export async function ambilTransferMasukWallet(chain: ChainNilai, wallet: string, batasTs: number, relayer: readonly string[], o: OpsiAmbil,
  opsi: { target?: ReadonlyMap<string, number>; horizonTs?: number } = {}): Promise<{ perToken: Map<string, AgregatTransfer>; info: InfoTransferWallet }> {
  const rel = new Set(relayer.map((a) => normWallet(chain, a)));
  const perToken = new Map<string, AgregatTransfer>();
  const sudah = new Set<string>();
  const horizonTs = opsi.horizonTs ?? 0;
  let cursor = "", halaman = 0, lewatHorizon = false, tsSebelum = Infinity, urutanMenurun = true;
  const hasil = (lengkap: boolean, alasan: string | null, berhenti: NonNullable<InfoTransferWallet["berhenti"]>) =>
    ({ perToken, info: { diambil: true, halaman, lengkap, alasan: alasan ?? (urutanMenurun ? null : "urutan API tidak menurun (berhenti-dini dimatikan)"), lewatHorizon, berhenti } });
  const semuaCocok = () => !!opsi.target && opsi.target.size > 0
    && [...opsi.target].every(([tok, tin]) => { const g = perToken.get(tok); return !!g && cocokRel(g.relayerQ + g.asingQ, tin, TOLERANSI_REKONSILIASI); });
  for (;;) {
    if (halaman >= MAKS_HALAMAN_TRANSFER_WALLET) return hasil(false, `transferIn wallet terpotong (> ${MAKS_HALAMAN_TRANSFER_WALLET} halaman)`, "halaman");
    const query: Record<string, string | number> = { chain: chainApi(chain), wallet_address: wallet, type: "transferIn", limit: 100 };
    if (cursor) query.cursor = cursor;
    let d: Record<string, unknown>;
    try { d = await panggilGmgn({ jalur: JALUR_AKTIVITAS, bertandaTangan: false, query }, o); }
    catch (err) { if (err instanceof AnggaranHabis) return hasil(false, `transferIn wallet: ${err.message}`, "anggaran"); throw err; }
    halaman++;
    if (!Array.isArray(d.activities)) throw new Error(`bentuk respons ${JALUR_AKTIVITAS}: activities bukan array (transferIn wallet halaman ${halaman})`);
    const list = d.activities as Array<Record<string, unknown>>;
    let lewatBatas = false;
    for (const a of list) {
      const mentah = a.event_type === undefined || a.event_type === null ? null : String(a.event_type);
      const jenis = mentah === null ? "transfer_in" : EJAAN_JENIS[mentah.trim().toLowerCase()];
      if (jenis !== "transfer_in") throw new GagalKejadianTetap(`event_type "${mentah}" pada transferIn wallet`);
      const ts = n0(a.timestamp);
      if (ts > 0) {
        if (ts > tsSebelum) urutanMenurun = false; // API mengirim urutan naik → "lebih tua dari batas" tidak berarti sisanya lebih tua
        tsSebelum = ts;
      }
      if (batasTs > 0 && ts > 0 && ts < batasTs) lewatBatas = true;
      if (horizonTs > 0 && ts > 0 && ts < horizonTs) lewatHorizon = true;
      const alamat = alamatTokenAktivitas(a);
      const q = Math.max(0, n0(a.token_amount));
      if (!alamat || !(q > 0)) continue;
      const tok = normWallet(chain, alamat);
      const tx = a.tx_hash ? String(a.tx_hash).trim().toLowerCase() : "";
      const kunci = `${tx}|${tok}|${q}|${ts}`;
      if (sudah.has(kunci)) continue; // tumpang tindih kursor
      sudah.add(kunci);
      const dari = a.from_address ? normWallet(chain, String(a.from_address)) : "";
      const usd = usdKejadian({ timestamp: ts, event_type: "transfer_in", token_amount: q, cost_usd: n(a.cost_usd), price_usd: n(a.price_usd) }, q);
      const g = perToken.get(tok) ?? agregatKosong();
      if (g.simbol === undefined) g.simbol = simbolTokenAktivitas(a);
      if (dari && rel.has(dari)) {
        g.relayerQ += q;
        if (usd === null) g.relayerUsdHilang++; else g.relayerUsd += usd;
        if (tx) g.txRelayer.push(tx);
        g.relayerTsMaks = Math.max(g.relayerTsMaks ?? 0, ts);
      } else {
        g.asingQ += q;
        if (usd === null) g.asingUsdHilang++; else g.asingUsd += usd;
      }
      perToken.set(tok, g);
    }
    cursor = kursorBerikut(d);
    if (!cursor || !list.length) return hasil(true, null, "habis");
    if (urutanMenurun && lewatBatas) return hasil(true, null, "batasWaktu");
    if (urutanMenurun && (horizonTs <= 0 || lewatHorizon) && semuaCocok()) return hasil(true, null, "semuaCocok");
  }
}

/** Ambil & ringkas satu wallet-chain. Melempar bila holdings/kejadian gagal sementara atau tick harus berhenti (wallet gagal UTUH,
 *  hasil lama tetap). Hanya galat TETAP satu token (GagalKejadianTetap) yang membuat token itu "campuranTidakDiambil".
 *  BELI-SENDIRI-3: chain ber-relayer (EVM) & ada token bertransfer masuk → transferIn tingkat wallet diambil lebih dulu (asal transfer),
 *  batas waktu = start_holding_at tertua token bertransfer masuk (ada yang 0/kosong → tanpa batas, hanya batas halaman). */
export async function nilaiSatuWallet(chain: ChainNilai, wallet: string, o: OpsiAmbil): Promise<KontrakBukti> {
  const fetchedAt = o.kini();
  const relayer = o.relayer ?? relayerChain(chain);
  const evmRelayer = chain !== "solana" && relayer.length > 0;
  // EVM ber-relayer: hide_airdrop=false (token dari relayer tanpa swap terlihat) ≤ MAKS_HALAMAN_HOLDINGS_AIRDROP halaman; terpotong (wallet
  // penuh spam) → hide_airdrop=true digabung (lengkap = halaman ini lengkap); token relayer tersembunyi dicari lewat transferIn 30 hari.
  let h: { token: TokenHoldings[]; lengkap: boolean };
  let semuaTerlihat = true;
  if (!evmRelayer) h = await ambilHoldings(chain, wallet, o, { hideAirdrop: true });
  else {
    const hF = await ambilHoldings(chain, wallet, o, { hideAirdrop: false, maksHalaman: MAKS_HALAMAN_HOLDINGS_AIRDROP });
    if (hF.lengkap || hF.terpotong === "anggaran") h = hF;
    else {
      semuaTerlihat = false;
      const hT = await ambilHoldings(chain, wallet, o, { hideAirdrop: true });
      const ada = new Set(hT.token.map((t) => kunciToken(chain, t)));
      h = { token: [...hT.token, ...hF.token.filter((t) => !ada.has(kunciToken(chain, t)))], lengkap: hT.lengkap };
      logger.info(`nilai-dompet-chain: ${chain} ${wallet} holdings hide_airdrop=false > ${MAKS_HALAMAN_HOLDINGS_AIRDROP} halaman → hide_airdrop=true (${hT.token.length} token, lengkap ${hT.lengkap})`);
    }
  }
  let transferWallet: InputRingkas["transferWallet"] = null;
  // token bertransfer masuk yang asal transfernya bisa menggeser vonis: pernah dijual, ada beli swap (campuran), atau material. Debu/spam
  // airdrop yang hanya dipegang (bobot < ambang) tidak menentukan batas waktu/target (dulu satu spam bertanggal 0 → selalu 10 halaman).
  const tokenTin = h.token.filter((t) => (n0(t.history_transfer_in_amount) > 0 || n0(t.history_total_transfer_ins) > 0) && !quoteHoldings(chain, t)
    && (n0(t.history_sold_amount) > 0 || n0(t.history_total_buys) > 0 || n0(t.history_bought_amount) > 0 || bobotGmgn(t) >= AMBANG_MATERIAL_USD));
  if (relayer.length && (tokenTin.length || !semuaTerlihat)) {
    // batas waktu hanya dari start_holding_at > 0 (token bertanggal 0 dulu menghapus batas → selalu 10 halaman; agregatnya yang
    // terpotong jatuh ke jalur asalTakPasti, tidak hilang). Holdings tak semua terlihat → wajib sampai horizon 30 hari.
    const mulai = tokenTin.map((t) => n0(t.start_holding_at)).filter((x) => x > 0);
    const horizonTs = semuaTerlihat ? 0 : Math.floor((fetchedAt - HORIZON_TX30D_MS) / 1000);
    let batasTs = mulai.length ? Math.min(...mulai) : 0;
    if (horizonTs > 0) batasTs = batasTs > 0 ? Math.min(batasTs, horizonTs) : horizonTs;
    const target = new Map(tokenTin.map((t) => [kunciToken(chain, t), Math.max(0, n0(t.history_transfer_in_amount))] as const).filter(([k, v]) => !!k && v > 0));
    try { transferWallet = await ambilTransferMasukWallet(chain, wallet, batasTs, relayer, o, { target, horizonTs }); }
    catch (err) {
      if (!(err instanceof GagalKejadianTetap)) throw err; // galat sementara → wallet gagal utuh
      transferWallet = { perToken: new Map(), info: { diambil: true, halaman: 0, lengkap: false, alasan: err.message, berhenti: "galat" } };
      logger.warn(`nilai-dompet-chain: transferIn wallet ${chain} ${wallet} tidak terpakai — ${err.message.slice(0, 100)}; asal transfer dari kejadian per token`);
    }
    if (!transferWallet.info.lengkap) logger.warn(`nilai-dompet-chain: ${chain} ${wallet} transferIn wallet tidak lengkap (${transferWallet.info.alasan ?? "?"}) — token yang agregatnya ≠ holdings lewat jalur asalTakPasti`);
  }
  // jalur kejadian per token: campuran material (bobot GMGN), asalTakPasti & keluarRelayer (bobotJalur) — terbesar dulu, kuota bersama
  const semuaMaterial = h.token.map((t) => {
    const kl = klasifikasiDenganWallet(chain, t, transferWallet);
    const jalur = jalurKejadian(t, kl, relayer.length > 0 && !quoteHoldings(chain, t));
    return { t, jalur, bobot: jalur === "campuran" ? bobotGmgn(t) : bobotJalur(t, kl, jalur) };
  }).filter((x) => x.jalur !== null && x.bobot >= AMBANG_MATERIAL_USD && !!x.t.token?.token_address)
    .sort((a, b) => b.bobot - a.bobot).map((x) => x.t);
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
  const k = ringkasWallet({ chain, wallet, fetchedAt, lengkapHalaman: h.lengkap, token: h.token, kejadian, sebabTakDiambil, relayer, transferWallet, holdingsSemuaTerlihat: semuaTerlihat });
  const c = k.cakupan;
  if ((c.relayerTakCocok ?? 0) > 0 || (c.asalTransferTakPasti?.takDinilai ?? 0) > 0 || (c.transferKeluarTakPasti?.nToken ?? 0) > 0 || (c.relayerTanpaHoldings?.nToken ?? 0) > 0)
    logger.info({ chain, wallet, relayerTakCocok: c.relayerTakCocok, asalTakPasti: c.asalTransferTakPasti, keluarTakPasti: c.transferKeluarTakPasti, relayerTanpaHoldings: c.relayerTanpaHoldings },
      `nilai-dompet-chain: ${chain} ${wallet} asal/tujuan transfer relayer tak terpastikan sebagian (ikut bobot tak dinilai)`);
  return k;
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

/** Urutan antre (segar < 24 jam dilewati kecuali kontrak metode lama; gagal < 1 jam dilewati), empat lapis lalu paling basi dulu:
 *   0. pilihan boss & wallet ber-vonis UNTUNG — penyegaran SEBELUM kedaluwarsa 48 jam (temuan kapasitas 3 Okt: tanpa ini wallet UNTUNG
 *      tersalip ratusan kandidat baru, jatuh ⌛, dan gerbang wallet bagus tertutup diam-diam);
 *   1. kontrak metode lama (BELI-SENDIRI-2) — vonis lamanya bisa salah;
 *   2. belum pernah dinilai (urutan kandidat = prioritas);
 *   3. sisanya. */
export function antreDompetChain(kandidat: Array<{ chain: ChainNilai; wallet: string; prioritas?: boolean }>, nowMs: number, db: Database.Database = getDb()): Array<{ chain: ChainNilai; wallet: string; t: number }> {
  const cek = db.prepare("SELECT fetched_at, gagal_pada, vonis, metode_versi FROM dompet_nilai_chain WHERE chain = ? AND wallet = ?");
  const out: Array<{ chain: ChainNilai; wallet: string; t: number; lapis: number }> = [];
  for (const k of kandidat) {
    const r = cek.get(k.chain, k.wallet) as { fetched_at: number | null; gagal_pada: number | null; vonis: string | null; metode_versi: string | null } | undefined;
    const f = r?.fetched_at ?? 0, g = r?.gagal_pada ?? 0;
    // kontrak metode lama (BELI-SENDIRI-2) tetap terbaca tetapi DISEGARKAN walau < 24 jam (vonis lama bisa salah: relayer/toleransi)
    const versiLama = !!f && r?.metode_versi !== METODE_VERSI;
    if (f && !versiLama && nowMs - f < SEGAR_MS) continue;
    if (g && nowMs - g < GAGAL_ULANG_MS) continue;
    // kontrak versi lama (bukan UNTUNG/pilihan) SEBELUM wallet yang belum pernah dinilai: wallet yang salah divonis RUGI/DATA_KURANG oleh
    // metode lama (relayer dibuang, toleransi 2 %) paling terdampak koreksi — jangan disegarkan paling akhir
    const lapis = k.prioritas || (f && r?.vonis === "UNTUNG") ? 0 : versiLama ? 1 : !f ? 2 : 3;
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
  /** ganti relayer Fomo per chain (uji); bawaan config nilaiDompet.relayerFomo */
  relayer?: Partial<Record<ChainNilai, string[]>>;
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
  const mulaiTick = kini(); // batas waktu wallet dihitung dari AWAL tick (penyusunan kandidat/antre ikut memakan waktu watchdog)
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
    anggaran: { sisa: opsi.maksPanggilan ?? anggaranPanggilan(jedaMs), sampaiMs: mulaiTick + PORSI_ANGGARAN_TICK * BATAS_TICK_MS },
    relayer: opsi.relayer?.[w.chain] ?? relayerChain(w.chain),
  };
  try {
    const k = await nilaiSatuWallet(w.chain, w.wallet, o);
    if (signal?.aborted) throw new HentiTick("tick dibatalkan (watchdog)", "batal");
    simpanKontrak(db, k);
    logger.info({ chain: w.chain, wallet: w.wallet, vonis: k.vonis, terealisasi: k.terealisasiUsd, nTerjual: k.nTokenTerjual, antre: antre.length - 1 }, `nilai-dompet-chain: ${METODE_VERSI}`);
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
  /** metode kontrak yang dibaca (kontrak lama "BELI-SENDIRI-2"); belum dinilai → METODE_VERSI kini */
  metode: MetodeVersi;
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
  const dasar: { chain: string; wallet: string; metode: MetodeVersi } = { chain: nmChain, wallet, metode: v?.kontrak.metodeVersi ?? METODE_VERSI };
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
