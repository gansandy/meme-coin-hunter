// VARIAN WP — "WALLET PROFIT" (perintah pemilik 17 Sep 2026): "Elit Global kalau pusing dibuang saja; cari
// yang memang profit trade-nya, tidak harus mereka."
//
// Papan harian per chain berisi wallet yang PnL TEREALISASI-nya (FIFO per token, dari beli+jual yang
// benar-benar terlihat di tape) positif DAN tidak bergantung pada satu token, lalu lengan paper `WP`
// mengikuti beli mereka KE DEPAN pada hari berikutnya dengan latensi dan biaya kita.
//
// Pra-registrasi: docs/riset/RANCANGAN-WALLET-PROFIT.md (di-commit SEBELUM papan pertama terbit).
// Stop-budget 24 Sep 2026 ada di rancangan §4 dan di ringkasan `/walletprofit`.
//
// TIGA PELAJARAN YANG MEMBENTUK MODUL INI — jangan dilanggar tanpa riset baru:
//   • hasil-u.md  — ranking wallet menurut PnL AKHIR PERIODE lalu diikuti pada periode yang SAMA adalah
//                   anti-edge (top-20 lebih buruk dari populasi). Karena itu kohort hari D DIBEKUKAN dari
//                   papan D−1 dan tidak boleh berubah selama 24 jam.
//   • hasil-q.md  — skor wallet tidak stabil antar paruh (Spearman 0,11–0,23). Karena itu papan disimpan
//                   per hari (tabel `wallet_profit`) supaya stabilitas rank D→D+1 terukur, bukan diklaim.
//   • hasil-pw.md — pemenang besar = satu trade beruntung. Karena itu peringkat memakai PnL TANPA TOKEN
//                   TERBAIK, bukan PnL total.
//
// PAPAN KEDUA "ROI" + LENGAN PEMBANDING `WR` (18 Sep 2026, PY-WALLET-ROI-2) ditambahkan di §2b/§6b/§7b:
//   ponyin.id menilai wallet dari ROI dan MENOLAK win rate, sedangkan papan di atas mensyaratkan menang ≥ 50 %.
//   hasil-pw.md (riset kita sendiri) searah dengan ponyin. Karena itu papan kedua dijalankan BERDAMPINGAN pada
//   tape, gerbang, ukuran, exit dan biaya yang SAMA — yang berbeda hanya PEMILIHAN WALLET. Lengan WP/WPJ/WPK di
//   atas DIBEKUKAN: seluruh perubahan berkas ini untuk WR bersifat PENAMBAHAN. Pra-registrasi + stop-budget
//   25 Sep 2026: docs/riset/RANCANGAN-WP-ROI.md.
//
// PAPER saja. `WP`/`WPJ`/`WPK`/`WR` sengaja TIDAK ada di `pt.varianGerbang` → tidak bisa naik live otomatis.
import type { Statement } from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenByAddress, getTokenById, listOpenPositions, upsertToken, type PositionRow, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { bukaPosisiUji, cancelPendingForPosition, finishPosition } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
import { hargaIndependen } from "../dagang/penjagaHarga.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify, notifySinyal } from "../events.js";
import { puncakSetelah } from "./walletMemori.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";
import { daftarkanPosisi, mintaEntry } from "../dagang/rekeningPaper.js";
import { jakartaDateKey, jakartaHour } from "../util/time.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const KODE_WP = "WP";     // lengan utama, exit X1 beku
export const KODE_WPJ = "WPJ";   // lengan kedua: X1 + ikut keluar saat wallet menjual ≥ 50 %
export const KODE_WPK = "WPK";   // kontrol: wallet acak sepadan, TANPA kartu

// ═══════════════════════════ tipe murni (bisa diuji tanpa DB) ═══════════════════════════

/** Satu trade logis milik satu wallet. `qty` null → chain tanpa jumlah token (wb_tape) → mode perkiraan. */
export interface TradeWp {
  ts: number;
  token: string;
  sisi: "beli" | "jual";
  /** jumlah token; satuan bebas asal KONSISTEN dalam satu (wallet, token). null = tidak tersedia. */
  qty: number | null;
  /** nilai USD trade (untuk rh_swap: nilai quote yang sudah dikonversi). */
  usd: number;
  /** blok trade (EVM) — dipakai saringan sniper bersama `lahirBlok`. */
  blok?: number | null;
  /** blok lahir pool token ini; beli pada blok yang sama = sniper/orang dalam. */
  lahirBlok?: number | null;
  /** ms lahir pool (untuk chain tanpa nomor blok); beli ≤ `sniperMs` sesudahnya = sniper. */
  lahirTs?: number | null;
  /** biaya trade (gas + fee rute) dalam USD bila tersedia — ikut FIFO: menaikkan cost basis beli, memotong hasil jual. */
  fee?: number | null;
}

export interface PnlToken {
  token: string;
  pnl: number;
  modal: number;
  /**
   * POSISI TERTUTUP: berapa kali posisi token ini benar-benar RATA (antrean FIFO habis), bukan berapa kali menjual.
   * 18 Sep 2026 (kritik Astra): beli 100 unit lalu 5× jual 1 unit = 1 posisi TERBUKA 95 unit → nTutup 0, bukan 5.
   */
  nTutup: number;
  /**
   * POSISI TERTUTUP TERVERIFIKASI: hanya mode UNIT (qty terbukti pada timestamp trade) dan hanya bila antrean
   * FIFO benar-benar habis. Inilah SATU-SATUNYA hitungan yang boleh dipakai memilih wallet/entry dan menilai
   * strategi (perintah Astra 18 Sep). Mode perkiraan TIDAK PERNAH menambah angka ini.
   */
  nTutupVerifikasi: number;
  /** "posisi rata" hasil PROKSI mode perkiraan (tape tanpa jumlah token). Diagnostik — bukan bukti. */
  nTutupPerkiraan: number;
  /** jual yang termatch dengan lot beli (partial fill). Inilah arti `nTutup` yang LAMA — dipisah supaya jelas. */
  nRealisasi: number;
  /** sisa unit yang belum terjual (mode unit). null = mode perkiraan (tape tanpa jumlah token). */
  unitTerbuka: number | null;
  /** cost basis USD dari sisa unit itu. null = TIDAK TERUKUR (mode perkiraan), bukan 0. */
  biayaTerbuka: number | null;
  jualTanpaBeli: boolean;
  /**
   * Riwayat posisi tidak lengkap (jual melebihi beli teramati: transfer/airdrop/posisi lebih tua dari tape).
   * PnL bagian yang termatch boleh dipakai, tetapi token ini TIDAK dihitung sebagai "token menang tervalidasi".
   */
  riwayatTidakLengkap: boolean;
  /** true = PnL dari mode perkiraan (tanpa jumlah token) → "posisi rata" hanya proksi. */
  perkiraan: boolean;
}

export interface HasilPnl {
  perToken: PnlToken[];
  pnl: number;
  modal: number;
  /** posisi yang benar-benar rata (lihat PnlToken.nTutup) — verifikasi + perkiraan digabung. DIAGNOSTIK. */
  nTutup: number;
  /** posisi rata dengan UNIT TERBUKTI. Ambang `minTradeTutup` memakai INI, bukan `nTutup`. */
  nTutupVerifikasi: number;
  /** posisi rata hasil proksi mode perkiraan. Tidak pernah ikut ambang pemilihan wallet/entry. */
  nTutupPerkiraan: number;
  /** jual termatch (partial fill) — hitungan aktivitas, BUKAN posisi tertutup. */
  nRealisasi: number;
  nToken: number;
  /** token untung yang riwayat posisinya LENGKAP. Token `riwayatTidakLengkap` tidak ikut (kritik Astra §6). */
  nTokenUntung: number;
  nTokenRiwayatTidakLengkap: number;
  /** cost basis USD yang masih menggantung sebagai persediaan terbuka. null = ada token yang TAK TERUKUR. */
  biayaTerbuka: number | null;
  /** cakupan cost basis = modal terealisasi / (modal terealisasi + biaya terbuka). null = tidak terukur. */
  cakupanBiaya: number | null;
  /** PnL tanpa token PALING UNTUNG — pembeda utama (hasil-pw: pemenang = satu trade beruntung). */
  tanpaTerbaik: number;
}

export interface RingkasWallet extends HasilPnl {
  chain: string;
  wallet: string;
  nHariAktif: number;
  menangPct: number;
  perDolar: number;
  ukuranMedian: number | null;
  skor: number;
  bot: boolean;
  /** kelas + keyakinan (klasifikasiWallet). `unknown` ≠ terbukti manusia. */
  kelas: KelasWallet;
  keyakinanKelas: number;
  alasanKelas: string;
  infra: boolean;
  sniper: boolean;
  perkiraan: boolean;
  /** null = lolos seluruh saringan. */
  alasanTolak: string | null;
}

export interface SaringWp {
  minTradeTutup: number;
  minTokenUntung: number;
  minHariAktif: number;
  minMenangPct: number;
  ukuranMinUsd: number;
  ukuranMaksUsd: number;
  botMaksTxPer5m: number;
  botMinDetikBalik: number;
  sniperMs: number;
}

export const SARING_BAKU: SaringWp = {
  minTradeTutup: 5,
  minTokenUntung: 3,
  minHariAktif: 3,
  minMenangPct: 50,
  ukuranMinUsd: 50,
  ukuranMaksUsd: 5_000,
  botMaksTxPer5m: 25,
  botMinDetikBalik: 10,
  sniperMs: 0,
};

// ═══════════════════════════ 1. PnL FIFO per token ═══════════════════════════

/**
 * PnL TEREALISASI dengan antrean FIFO per token.
 *
 * Mode `unit` (qty ada): tiap jual mengambil dari kepala antrean beli; pnl += qty × (hargaJual − hargaBeli).
 * Jual yang melebihi antrean (posisi dibuka sebelum tape / token masuk lewat TRANSFER atau AIRDROP) DIBUANG,
 * dan token itu ditandai `jualTanpaBeli` lalu TIDAK ikut menghitung menang/kalah — transfer bukan laba trading.
 *
 * Mode `perkiraan` (qty null, mis. wb_tape Solana yang tidak memuat jumlah token): PnL = Σ USD jual − Σ USD
 * beli yang MENDAHULUI jual terakhir, dan token hanya dihitung bila jumlah jual ≥ jumlah beli (proksi
 * "posisi sudah rata"). Ini perkiraan dan ditandai di seluruh keluaran.
 */
/**
 * Aset QUOTE/stabil/wrapped: menukar USDC↔SOL bukan "trade untung", tetapi di tape ia muncul persis seperti
 * token lain dan — terbukti pada percobaan pertama 17 Sep — membuat wallet terlihat untung ribuan dolar hanya
 * karena lalu-lalang stablecoin. Alamat ini DIBUANG dari semesta token, bukan sekadar diberi bobot kecil.
 */
export const ASET_QUOTE = new Set<string>([
  "epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwytdt1v",                 // USDC (Solana)
  "es9vmfrzacermjfrf4h2fyd4kconky11mcce8bends9n",                 // USDT (Solana)
  "so11111111111111111111111111111111111111112",                  // wSOL
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168",                   // USDG (Robinhood)
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73",                   // WETH (Robinhood)
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",                   // WBNB
  "0x55d398326f99059ff775485246999027b3197955",                   // USDT (BSC)
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",                   // USDC (BSC)
]);

export function pnlFifo(trades: TradeWp[]): HasilPnl {
  const perTok = new Map<string, TradeWp[]>();
  for (const t of trades) {
    if (ASET_QUOTE.has(t.token.toLowerCase())) continue;   // stablecoin/wrapped bukan trade
    if (!perTok.has(t.token)) perTok.set(t.token, []);
    perTok.get(t.token)!.push(t);
  }
  const hasil: PnlToken[] = [];
  for (const [token, daftar] of perTok) {
    daftar.sort((a, b) => a.ts - b.ts);
    const adaQty = daftar.every((d) => d.qty !== null && d.qty > 0);
    hasil.push(adaQty ? fifoUnit(token, daftar) : fifoPerkiraan(token, daftar));
  }
  // "Dipakai" = token yang punya JUAL TERMATCH. Sebelumnya syaratnya nTutup > 0, tetapi setelah nTutup diperketat
  // menjadi "posisi benar-benar rata", memakai syarat itu akan membuang PnL terealisasi dari partial fill yang sah.
  const dipakai = hasil.filter((h) => h.nRealisasi > 0);
  const pnl = dipakai.reduce((s, h) => s + h.pnl, 0);
  const modal = dipakai.reduce((s, h) => s + h.modal, 0);
  // Biaya terbuka TIDAK TERUKUR pada mode perkiraan (tanpa jumlah token, sisa persediaan tidak bisa dihitung).
  // Satu token tak terukur membuat totalnya null — BUKAN 0, yang akan berbohong sebagai "tidak ada sisa posisi".
  const biayaTerbuka = hasil.some((h) => h.biayaTerbuka === null)
    ? null : hasil.reduce((s, h) => s + (h.biayaTerbuka ?? 0), 0);
  const terbaik = dipakai.reduce((m, h) => (h.pnl > m ? h.pnl : m), Number.NEGATIVE_INFINITY);
  return {
    perToken: hasil,
    pnl,
    modal,
    nTutup: dipakai.reduce((s, h) => s + h.nTutup, 0),
    nTutupVerifikasi: dipakai.reduce((s, h) => s + h.nTutupVerifikasi, 0),
    nTutupPerkiraan: dipakai.reduce((s, h) => s + h.nTutupPerkiraan, 0),
    nRealisasi: dipakai.reduce((s, h) => s + h.nRealisasi, 0),
    nToken: dipakai.length,
    // Riwayat tidak lengkap → PnL bagian matched tetap dihitung, tetapi token itu BUKAN kemenangan tervalidasi.
    nTokenUntung: dipakai.filter((h) => h.pnl > 0 && !h.riwayatTidakLengkap).length,
    nTokenRiwayatTidakLengkap: hasil.filter((h) => h.riwayatTidakLengkap).length,
    biayaTerbuka,
    cakupanBiaya: biayaTerbuka === null ? null : modal + biayaTerbuka > 0 ? modal / (modal + biayaTerbuka) : null,
    // Buang SATU token paling untung. Tanpa token sama sekali → 0 (bukan NaN).
    tanpaTerbaik: dipakai.length === 0 ? 0 : pnl - (Number.isFinite(terbaik) ? terbaik : 0),
  };
}

/**
 * FIFO per UNIT. Biaya (`fee`) ikut bila tersedia: menaikkan cost basis beli, memotong hasil jual.
 *
 * `nTutup` hanya naik ketika antrean beli BENAR-BENAR HABIS sesudah sebuah jual — itulah "posisi tertutup".
 * Lima kali menjual 1 unit dari posisi 100 unit adalah lima partial fill (`nRealisasi` 5) atas SATU posisi yang
 * masih terbuka 95 unit (`nTutup` 0). Ambang WP "≥ 5 trade tutup" memakai definisi ini.
 */
function fifoUnit(token: string, daftar: TradeWp[]): PnlToken {
  const antre: Array<{ qty: number; harga: number }> = [];
  let pnl = 0, modal = 0, nTutup = 0, nRealisasi = 0, jualTanpaBeli = false, pernahBeli = false;
  for (const t of daftar) {
    const qty = t.qty ?? 0;
    if (qty <= 0) continue;
    const fee = Number.isFinite(t.fee ?? NaN) ? (t.fee as number) : 0;
    if (t.sisi === "beli") { antre.push({ qty, harga: (t.usd + fee) / qty }); pernahBeli = true; continue; }
    const harga = (t.usd - fee) / qty;
    let sisa = qty, terpakai = 0;
    while (sisa > 0 && antre.length > 0) {
      const kepala = antre[0]!;
      const ambil = Math.min(sisa, kepala.qty);
      pnl += ambil * (harga - kepala.harga);
      modal += ambil * kepala.harga;
      terpakai += ambil;
      kepala.qty -= ambil;
      sisa -= ambil;
      if (kepala.qty <= 1e-12) antre.shift();
    }
    if (sisa > 1e-12) jualTanpaBeli = true;   // token masuk lewat transfer/airdrop atau posisi lebih tua dari tape
    if (terpakai > 0) {
      nRealisasi++;
      if (antre.length === 0 && pernahBeli) nTutup++;   // posisi rata → satu posisi tertutup
    }
  }
  const unitTerbuka = antre.reduce((s, a) => s + a.qty, 0);
  const biayaTerbuka = antre.reduce((s, a) => s + a.qty * a.harga, 0);
  // Mode UNIT: setiap posisi rata di sini TERVERIFIKASI — unitnya terbukti pada timestamp trade masing-masing.
  return { token, pnl, modal, nTutup, nTutupVerifikasi: nTutup, nTutupPerkiraan: 0, nRealisasi, unitTerbuka, biayaTerbuka, jualTanpaBeli, riwayatTidakLengkap: jualTanpaBeli, perkiraan: false };
}

function fifoPerkiraan(token: string, daftar: TradeWp[]): PnlToken {
  // `biayaTerbuka` SELALU null di mode ini: tanpa jumlah token, sisa persediaan tidak bisa diukur — total USD
  // beli bukan "nilai posisi terbuka", ia hanya modal yang pernah dikeluarkan.
  const kosong = (jualTanpaBeli: boolean): PnlToken => ({
    token, pnl: 0, modal: 0, nTutup: 0, nTutupVerifikasi: 0, nTutupPerkiraan: 0, nRealisasi: 0, unitTerbuka: null,
    biayaTerbuka: null, jualTanpaBeli, riwayatTidakLengkap: jualTanpaBeli, perkiraan: true,
  });
  const beliPertama = daftar.find((d) => d.sisi === "beli");
  // Jual yang mendahului beli teramati pertama = posisi lebih tua dari tape, transfer, atau airdrop.
  // Itu BUKAN laba trading dan tidak boleh ikut dihitung (kritik Astra §C).
  const adaJualSebelumBeli = daftar.some((d) => d.sisi === "jual" && (!beliPertama || d.ts < beliPertama.ts));
  if (!beliPertama) return kosong(adaJualSebelumBeli);
  const jual = daftar.filter((d) => d.sisi === "jual" && d.ts >= beliPertama.ts);
  const jualTerakhir = jual[jual.length - 1];
  if (!jualTerakhir) return kosong(adaJualSebelumBeli);   // belum ada jual → seluruh modal masih terbuka
  const beli = daftar.filter((d) => d.sisi === "beli" && d.ts <= jualTerakhir.ts);
  // Proksi "posisi sudah rata": jumlah jual minimal sebanyak jumlah beli. Kalau belum, posisi masih terbuka
  // (unrealized) dan menurut rancangan TIDAK dihitung sama sekali.
  if (jual.length < beli.length) return kosong(adaJualSebelumBeli);
  const modal = beli.reduce((s, b) => s + b.usd + (Number.isFinite(b.fee ?? NaN) ? (b.fee as number) : 0), 0);
  const masuk = jual.reduce((s, j) => s + j.usd - (Number.isFinite(j.fee ?? NaN) ? (j.fee as number) : 0), 0);
  // GUARD PERKIRAAN: tanpa jumlah token, "jual 15× lipat nilai beli lewat jual yang lebih banyak daripada
  // belinya" TIDAK BISA dibedakan dari "menjual kantong yang tidak pernah kita lihat dibeli" (posisi lebih
  // tua dari tape, transfer, airdrop). Token seperti itu dibuang sebagai tidak terverifikasi, bukan dihitung
  // untung besar. Batasnya ada di sini, bukan tersembunyi di pemanggil.
  if (jual.length > beli.length && modal > 0 && masuk / modal > 10) return kosong(true);
  // nTutup = 1: proksi ini hanya menyatakan SATU posisi token ini akhirnya rata. Beberapa jual atas posisi yang
  // sama adalah partial fill (`nRealisasi`), bukan beberapa posisi tertutup (cacat 5 versi mode perkiraan).
  return {
    token, pnl: masuk - modal, modal, nTutup: 1, nTutupVerifikasi: 0, nTutupPerkiraan: 1,
    nRealisasi: jual.length, unitTerbuka: null, biayaTerbuka: null,
    jualTanpaBeli: adaJualSebelumBeli, riwayatTidakLengkap: adaJualSebelumBeli, perkiraan: true,
  };
}

// ═══════════════════════════ 2. saringan ═══════════════════════════

/** Bot: > `botMaksTxPer5m` tx dalam jendela 5 menit mana pun, ATAU beli lalu jual token yang sama < 10 detik. */
export function deteksiBot(trades: TradeWp[], s: SaringWp = SARING_BAKU): boolean {
  const urut = [...trades].sort((a, b) => a.ts - b.ts);
  let i = 0;
  for (let j = 0; j < urut.length; j++) {
    while (urut[j]!.ts - urut[i]!.ts > 5 * 60e3) i++;
    if (j - i + 1 > s.botMaksTxPer5m) return true;
  }
  const beliTerakhir = new Map<string, number>();
  for (const t of urut) {
    if (t.sisi === "beli") { beliTerakhir.set(t.token, t.ts); continue; }
    const b = beliTerakhir.get(t.token);
    if (b !== undefined && t.ts - b < s.botMinDetikBalik * 1000) return true;
  }
  return false;
}

export type KelasWallet = "bot" | "agregator" | "manusia-cepat" | "unknown";
export interface LabelWallet { kelas: KelasWallet; keyakinan: number; alasan: string }

/**
 * KELAS + KEYAKINAN, bukan bendera biner (kritik Astra 18 Sep 2026).
 *
 * Kecepatan adalah HEURISTIK, bukan bukti: stop cepat manusia, agregator/router, dan bot sungguhan bisa
 * menghasilkan pola yang mirip. Karena itu hasilnya berkelas dengan keyakinan eksplisit, dan kelas `unknown`
 * berarti TIDAK ADA BUKTI OTOMASI — bukan "terbukti manusia".
 */
export function klasifikasiWallet(trades: TradeWp[], s: SaringWp = SARING_BAKU, opsi: { infra?: boolean } = {}): LabelWallet {
  if (opsi.infra) return { kelas: "agregator", keyakinan: 0.6, alasan: "alamat muncul sebagai pengirim pada banyak swap (router/agregator)" };
  const urut = [...trades].sort((a, b) => a.ts - b.ts);
  let puncak5m = 0, i = 0;
  for (let j = 0; j < urut.length; j++) {
    while (urut[j]!.ts - urut[i]!.ts > 5 * 60e3) i++;
    puncak5m = Math.max(puncak5m, j - i + 1);
  }
  const beliTerakhir = new Map<string, number>();
  let nCepat = 0;
  for (const t of urut) {
    if (t.sisi === "beli") { beliTerakhir.set(t.token, t.ts); continue; }
    const b = beliTerakhir.get(t.token);
    if (b !== undefined && t.ts - b < s.botMinDetikBalik * 1000) nCepat++;
  }
  const ledakan = puncak5m > s.botMaksTxPer5m;
  if (ledakan && nCepat >= 3) return { kelas: "bot", keyakinan: 0.9, alasan: `${puncak5m} tx/5 mnt DAN ${nCepat} balik < ${s.botMinDetikBalik} dtk` };
  if (nCepat >= 3) return { kelas: "bot", keyakinan: 0.7, alasan: `${nCepat} balik < ${s.botMinDetikBalik} dtk` };
  if (ledakan) return { kelas: "bot", keyakinan: 0.6, alasan: `${puncak5m} tx/5 mnt tanpa balik cepat (bisa juga agregator/rute multi-hop)` };
  if (nCepat >= 1) return { kelas: "manusia-cepat", keyakinan: 0.4, alasan: `${nCepat} balik < ${s.botMinDetikBalik} dtk (stop cepat manusia tidak terbedakan)` };
  return { kelas: "unknown", keyakinan: 0, alasan: "tidak ada bukti otomasi — BUKAN berarti non-bot" };
}

/** Sniper/orang dalam: pernah membeli PADA blok lahir pool (atau ≤ `sniperMs` sesudah pool lahir). */
export function deteksiSniper(trades: TradeWp[], s: SaringWp = SARING_BAKU): boolean {
  for (const t of trades) {
    if (t.sisi !== "beli") continue;
    if (t.blok !== undefined && t.blok !== null && t.lahirBlok !== undefined && t.lahirBlok !== null && t.blok <= t.lahirBlok) return true;
    if (t.lahirTs !== undefined && t.lahirTs !== null && t.ts - t.lahirTs <= s.sniperMs) return true;
  }
  return false;
}

export function median(v: number[]): number | null {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Skor peringkat — DIKUNCI di rancangan §2.4: tanpa-terbaik PER DOLAR × faktor konsistensi.
 * Per dolar supaya wallet besar tidak menang otomatis; √n token untung dibatasi 10 supaya bukan sekadar
 * hitungan aktivitas. Jangan diubah tanpa memulai ulang hitungan 30 token.
 */
export function skorWp(tanpaTerbaik: number, modal: number, nTokenUntung: number): number {
  if (!(modal > 0)) return 0;
  return (tanpaTerbaik / modal) * Math.sqrt(Math.min(nTokenUntung, 10));
}

/** Ringkas satu wallet + jalankan seluruh saringan. `alasanTolak === null` berarti lolos. */
export function ringkasWallet(
  chain: string,
  wallet: string,
  trades: TradeWp[],
  opsi: { infra?: boolean; saring?: SaringWp } = {},
): RingkasWallet {
  const s = opsi.saring ?? SARING_BAKU;
  const p = pnlFifo(trades);
  const perkiraan = trades.some((t) => t.qty === null);
  const hari = new Set(trades.map((t) => Math.floor(t.ts / 864e5)));
  const ukuranMedian = median(trades.filter((t) => t.sisi === "beli" && t.usd > 0).map((t) => t.usd));
  const menangPct = p.nToken > 0 ? (100 * p.nTokenUntung) / p.nToken : 0;
  const perDolar = p.modal > 0 ? p.tanpaTerbaik / p.modal : 0;
  const bot = deteksiBot(trades, s);
  const sniper = deteksiSniper(trades, s);
  const infra = opsi.infra === true;
  const label = klasifikasiWallet(trades, s, { infra });

  // Urutan alasan sengaja: yang paling menentukan dulu, supaya `alasan_tolak` mudah dibaca di papan.
  let alasanTolak: string | null = null;
  if (infra) alasanTolak = "infrastruktur (router/pool/kontrak), bukan trader";
  else if (bot) alasanTolak = `bot (> ${s.botMaksTxPer5m} tx/5 mnt atau balik < ${s.botMinDetikBalik} dtk)`;
  else if (sniper) alasanTolak = "pernah beli di blok lahir pool (sniper/orang dalam)";
  // AMBANG MEMAKAI POSISI TERVERIFIKASI SAJA (Astra 18 Sep): "label PERKIRAAN saja tidak cukup bila angkanya
  // masih melewati ambang minTradeTutup". Tape tanpa jumlah token (Solana wb_tape) karena itu TIDAK PERNAH bisa
  // meloloskan wallet ke papan WP/WR — konsekuensinya papan Solana bisa kosong, dan itu memang jawabannya.
  else if (p.nTutupVerifikasi < s.minTradeTutup) alasanTolak = `posisi tertutup TERVERIFIKASI ${p.nTutupVerifikasi} < ${s.minTradeTutup} (perkiraan ${p.nTutupPerkiraan}, partial fill ${p.nRealisasi} — keduanya tidak dihitung)`;
  else if (p.nTokenUntung < s.minTokenUntung) alasanTolak = `token untung tervalidasi ${p.nTokenUntung} < ${s.minTokenUntung}${p.nTokenRiwayatTidakLengkap ? ` (${p.nTokenRiwayatTidakLengkap} token riwayatnya tidak lengkap)` : ""}`;
  else if (hari.size < s.minHariAktif) alasanTolak = `hari aktif ${hari.size} < ${s.minHariAktif}`;
  else if (menangPct < s.minMenangPct) alasanTolak = `menang ${menangPct.toFixed(0)} % < ${s.minMenangPct} %`;
  else if (!(p.tanpaTerbaik > 0)) alasanTolak = `tanpa-terbaik ${p.tanpaTerbaik.toFixed(2)} ≤ 0 (untungnya bergantung satu token)`;
  else if (ukuranMedian === null) alasanTolak = "tidak ada beli bernilai";
  else if (ukuranMedian < s.ukuranMinUsd) alasanTolak = `ukuran median $${ukuranMedian.toFixed(0)} < $${s.ukuranMinUsd}`;
  else if (ukuranMedian > s.ukuranMaksUsd) alasanTolak = `ukuran median $${ukuranMedian.toFixed(0)} > $${s.ukuranMaksUsd}`;

  return {
    ...p, chain, wallet,
    nHariAktif: hari.size, menangPct, perDolar, ukuranMedian,
    skor: skorWp(p.tanpaTerbaik, p.modal, p.nTokenUntung),
    bot, kelas: label.kelas, keyakinanKelas: label.keyakinan, alasanKelas: label.alasan,
    infra, sniper, perkiraan, alasanTolak,
  };
}

/** Papan: hanya yang lolos, urut skor menurun. Yang ditolak tetap dikembalikan terpisah (penyebut). */
export function susunPapan(semua: RingkasWallet[]): { lolos: RingkasWallet[]; ditolak: RingkasWallet[] } {
  const lolos = semua.filter((r) => r.alasanTolak === null).sort((a, b) => b.skor - a.skor || b.tanpaTerbaik - a.tanpaTerbaik);
  return { lolos, ditolak: semua.filter((r) => r.alasanTolak !== null) };
}

// ═══════════════════════════ 2b. PAPAN KEDUA "ROI" (lengan pembanding WR) ═══════════════════════════
//
// PY-WALLET-ROI-2 · pra-registrasi docs/riset/RANCANGAN-WP-ROI.md · stop-budget 25 Sep 2026.
//
// Kontradiksi yang diuji (docs/riset/ponyin-peta.md): ponyin.id menilai wallet dari ROI dan MENOLAK win rate
// ("win rate 30 % dengan ROI besar jauh lebih berharga"; trader jago kadang sengaja merusak win rate agar tidak
// di-copy), sedangkan papan di atas mensyaratkan menang ≥ 50 %. Riset KITA SENDIRI searah dengan ponyin, bukan
// dengan kode kita: hasil-pw.md menemukan median 89 % PnL wallet pemenang berasal dari SATU token — kalau
// distribusinya memang ekor-gemuk, lantai win rate menyaring keluar justru wallet yang dicari.
//
// Papan ini BERDAMPINGAN, tidak menggantikan. Lengan WP/WPJ/WPK BEKU: tidak satu pun ambangnya disentuh, dan
// seluruh saringan lain (FIFO, bot/infra/sniper, ukuran median, hari aktif, posisi tertutup) memakai FUNGSI
// YANG SAMA supaya yang berbeda antara kedua lengan hanya PEMILIHAN WALLET.
export const KODE_WR = "WR";                       // lengan paper kohort papan ROI
export const VERSI_ROI = "PY-WALLET-ROI-2";

/**
 * VERSI GUARD PAPAN — dinaikkan setiap kali SYARAT PEMILIHAN wallet berubah, bukan setiap kali kode disentuh.
 *
 * `WP-GUARD-2` (18 Sep 2026, migrasi 087): ambang `minTradeTutup` memakai `n_tutup_verifikasi` — posisi yang
 * benar-benar RATA dengan unit terbukti — bukan `n_trade_tutup` total. Papan yang dibangun SEBELUM itu memakai
 * ambang yang lebih longgar, jadi peringkatnya TIDAK sebanding dan tidak boleh menjadi kohort entry.
 *
 * Astra (`astra/jawaban/STATUS-20260918-2.md`): "Kaitkan ranking/cohort ke versi guard, atau tolak cohort
 * pre-migration untuk penggunaan entry. Periksa kedua WP/WR." Baris papan lama membawa `versi_guard = NULL`
 * → `praGuard`. Kohort pra-guard TETAP DITAMPILKAN (berlabel) supaya tidak hilang dari audit, tetapi
 * `kohortUntukEntry()` membuangnya.
 */
export const VERSI_GUARD_PAPAN = "WP-GUARD-2";
/** Label yang dipakai di kartu/laporan untuk papan tanpa versi guard. Satu ejaan saja, jangan dikarang ulang. */
export const LABEL_PRA_GUARD = "pra-guard";
export const KEBIJAKAN_WR = "WR:ikut:X1";          // rekening paper $40 sendiri (rekeningPaper.ts)
export const SUMBER_WR = "wp:papan_roi";
/** Jendela puncak untuk lead-time (jam) — dibekukan di PY-WALLET-ROI-2 §nilai. */
export const LEAD_TIME_JAM = 24;
/** Batas beban batch pagi: lead-time hanya dihitung untuk N wallet teratas papan ROI × M token per wallet. */
export const LEAD_TIME_MAKS_WALLET = 40;
export const LEAD_TIME_MAKS_TOKEN = 8;
/** Stop-budget: vonis hanya dibacakan bila tiap lengan sudah punya ≥ 30 token unik terisi. */
export const ROI_MIN_TOKEN_VONIS = 30;
export const ROI_TANGGAL_VONIS = "25 Sep 2026";

/**
 * Saringan papan ROI = SARING_BAKU dengan TEPAT DUA pelonggaran, keduanya dibekukan di muka:
 *   • `minMenangPct` 50 → 0   — hipotesis yang sedang diuji;
 *   • `minTokenUntung` 3 → 0  — "wajib ≥ 3 token untung" adalah lantai win rate yang MENYAMAR.
 * Semua ambang lain (posisi tertutup, hari aktif, ukuran median, bot/sniper) sengaja SAMA PERSIS.
 */
export function saringRoi(s: SaringWp = SARING_BAKU): SaringWp {
  return { ...s, minMenangPct: 0, minTokenUntung: 0 };
}

/**
 * Skor papan ROI — DIKUNCI di rancangan §3: ROI bersih terealisasi PER DOLAR YANG DIKERAHKAN × konsistensi
 * ringan. Bedanya dengan `skorWp` ada di dua tempat, keduanya disengaja:
 *   • pembilangnya `pnl`, BUKAN `tanpaTerbaik` — membuang trade ekor berarti membuang justru komponen yang
 *     menurut hipotesis ini menghasilkan uang;
 *   • √ memakai jumlah TOKEN UNIK (bukan token UNTUNG), jadi ia tidak diam-diam menjadi win rate lagi.
 */
export function skorRoi(pnl: number, modal: number, nToken: number): number {
  if (!(modal > 0)) return 0;
  return (pnl / modal) * Math.sqrt(Math.min(nToken, 10));
}

export interface RingkasRoi extends RingkasWallet {
  /** ROI bersih terealisasi per dolar yang dikerahkan = pnl / modal. */
  roiPerDolar: number;
  skorRoi: number;
  /** null = lolos papan ROI. Terpisah penuh dari `alasanTolak` papan menang. */
  alasanTolakRoi: string | null;
  /** median menit beli → puncak 24 j token itu. BESAR = masuk awal, KECIL = mengejar pucuk. null = tak terukur. */
  leadTimeMenit: number | null;
  leadTimeN: number;
}

/**
 * Alasan tolak papan ROI. Sengaja TIDAK memakai `r.alasanTolak` papan menang: papan itu sudah berhenti pada
 * alasan pertamanya, jadi wallet yang ditolak karena "menang 20 %" tidak pernah diuji terhadap syarat lain.
 *
 * Yang HILANG dibanding papan menang, dan kenapa:
 *   • lantai menang  — inilah hipotesis yang diuji;
 *   • ≥ 3 token untung — lantai win rate yang menyamar;
 *   • `tanpaTerbaik > 0` — syarat itu MEMBUANG wallet ekor-gemuk, persis yang dicari papan ini.
 * Yang TETAP: infrastruktur, bot (kelas + keyakinan `klasifikasiWallet`, bukan bendera biner), sniper
 * blok-lahir, ≥ 5 posisi tertutup FIFO, ≥ 3 hari aktif, ukuran median $50–$5.000, dan satu lantai yang BUKAN
 * win rate: ROI per dolar harus > 0.
 */
export function alasanTolakRoi(r: RingkasWallet, s: SaringWp = SARING_BAKU): string | null {
  const roi = r.modal > 0 ? r.pnl / r.modal : 0;
  if (r.infra) return "infrastruktur (router/pool/kontrak), bukan trader";
  if (r.kelas === "bot" || r.bot) return `bot — ${r.alasanKelas} (keyakinan ${r.keyakinanKelas.toFixed(1)})`;
  if (r.sniper) return "pernah beli di blok lahir pool (sniper/orang dalam)";
  // Sama seperti papan menang: hanya posisi TERVERIFIKASI (unit terbukti) yang boleh melewati ambang.
  if (r.nTutupVerifikasi < s.minTradeTutup) return `posisi tertutup TERVERIFIKASI ${r.nTutupVerifikasi} < ${s.minTradeTutup} (perkiraan ${r.nTutupPerkiraan}, partial fill ${r.nRealisasi} — keduanya tidak dihitung)`;
  if (r.nHariAktif < s.minHariAktif) return `hari aktif ${r.nHariAktif} < ${s.minHariAktif}`;
  if (!(r.modal > 0)) return "tidak ada modal terealisasi (tidak ada beli yang termatch)";
  if (!(roi > 0)) return `ROI ${(roi * 100).toFixed(1)} %/$ ≤ 0 (rugi bersih — ini BUKAN lantai win rate)`;
  if (r.ukuranMedian === null) return "tidak ada beli bernilai";
  if (r.ukuranMedian < s.ukuranMinUsd) return `ukuran median $${r.ukuranMedian.toFixed(0)} < $${s.ukuranMinUsd}`;
  if (r.ukuranMedian > s.ukuranMaksUsd) return `ukuran median $${r.ukuranMedian.toFixed(0)} > $${s.ukuranMaksUsd}`;
  return null;
}

/** Lengkapi satu ringkasan wallet dengan metrik papan ROI. Metrik papan menang di dalamnya TIDAK disentuh. */
export function nilaiRoi(r: RingkasWallet, s: SaringWp = SARING_BAKU): RingkasRoi {
  const roiPerDolar = r.modal > 0 ? r.pnl / r.modal : 0;
  return {
    ...r, roiPerDolar, skorRoi: skorRoi(r.pnl, r.modal, r.nToken),
    alasanTolakRoi: alasanTolakRoi(r, s), leadTimeMenit: null, leadTimeN: 0,
  };
}

/** Papan ROI: yang lolos saja, urut skor ROI menurun. Yang ditolak dikembalikan terpisah (penyebut). */
export function susunPapanRoi(semua: RingkasRoi[]): { lolos: RingkasRoi[]; ditolak: RingkasRoi[] } {
  const lolos = semua.filter((r) => r.alasanTolakRoi === null).sort((a, b) => b.skorRoi - a.skorRoi || b.roiPerDolar - a.roiPerDolar);
  return { lolos, ditolak: semua.filter((r) => r.alasanTolakRoi !== null) };
}

/**
 * LEAD-TIME (diagnostik, BELUM saringan): median menit dari beli wallet ke puncak 24 jam token itu.
 * Besar = wallet masuk AWAL; kecil = wallet MENGEJAR PUCUK. Pasangan tanpa puncak (token tanpa data harga)
 * dibuang dari median dan jumlahnya dilaporkan lewat `n` — bukan dihitung sebagai lead-time nol.
 * Puncak yang terjadi SEBELUM/TEPAT SAAT beli juga dibuang: itu bukan lead-time, itu data yang tidak konsisten.
 */
export function leadTimeMedian(pasangan: Array<{ beliTs: number; puncakTs: number | null }>): { menit: number | null; n: number } {
  const menit = pasangan
    .filter((p) => p.puncakTs !== null && p.puncakTs > p.beliTs)
    .map((p) => (p.puncakTs! - p.beliTs) / 60e3);
  return { menit: median(menit), n: menit.length };
}

// ═══════════════════════════ 3. kohort beku + kontrol sepadan ═══════════════════════════

/** RNG deterministik (mulberry32) — seed diturunkan dari tanggal papan supaya kontrol bisa diulang. */
export function rngSeed(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * KONTROL wallet acak SEPADAN: diambil dari wallet yang lolos saringan bot/infra/sniper tetapi TIDAK masuk
 * kohort, dipadankan pada (jumlah trade tutup, ukuran median). Untuk tiap anggota kohort dicari pasangan
 * terdekat yang belum terpakai — bukan sekadar acak, supaya bedanya bukan "aktif vs tidak aktif".
 */
export function kontrolSepadan(kandidat: RingkasWallet[], kohort: RingkasWallet[], seed: string): RingkasWallet[] {
  const dipakai = new Set(kohort.map((k) => k.wallet));
  const rng = rngSeed(seed);
  // Fisher-Yates (bukan sort acak, yang bias): urutan kolam menentukan pasangan mana yang menang saat SERI.
  const kolam = kandidat.filter((k) => !dipakai.has(k.wallet));
  for (let i = kolam.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [kolam[i], kolam[j]] = [kolam[j]!, kolam[i]!];
  }
  const out: RingkasWallet[] = [];
  for (const k of kohort) {
    const uk = k.ukuranMedian ?? 0;
    let terbaik: RingkasWallet | null = null, jarakTerbaik = Number.POSITIVE_INFINITY;
    for (const c of kolam) {
      if (dipakai.has(c.wallet)) continue;
      // Jarak relatif pada dua sumbu — skala berbeda (hitungan vs dolar), jadi keduanya dinormalkan.
      const jarak = Math.abs(Math.log((c.nTutup + 1) / (k.nTutup + 1))) + Math.abs(Math.log(((c.ukuranMedian ?? 0) + 1) / (uk + 1)));
      if (jarak < jarakTerbaik) { jarakTerbaik = jarak; terbaik = c; }
    }
    if (!terbaik) break;
    dipakai.add(terbaik.wallet);
    out.push(terbaik);
  }
  return out;
}

/** Spearman rank correlation — mengukur stabilitas papan D → D+1 (pelajaran hasil-q.md). */
export function spearman(a: Map<string, number>, b: Map<string, number>): number | null {
  const kunci = [...a.keys()].filter((k) => b.has(k));
  if (kunci.length < 3) return null;
  const pangkat = (m: Map<string, number>): Map<string, number> => {
    const urut = kunci.map((k) => ({ k, v: m.get(k)! })).sort((x, y) => x.v - y.v);
    const out = new Map<string, number>();
    for (let i = 0; i < urut.length; ) {
      let j = i;
      while (j + 1 < urut.length && urut[j + 1]!.v === urut[i]!.v) j++;
      const rata = (i + j) / 2 + 1;
      for (let z = i; z <= j; z++) out.set(urut[z]!.k, rata);
      i = j + 1;
    }
    return out;
  };
  const ra = pangkat(a), rb = pangkat(b);
  const n = kunci.length;
  let sx = 0, sy = 0;
  for (const k of kunci) { sx += ra.get(k)!; sy += rb.get(k)!; }
  const mx = sx / n, my = sy / n;
  let num = 0, dx = 0, dy = 0;
  for (const k of kunci) {
    const x = ra.get(k)! - mx, y = rb.get(k)! - my;
    num += x * y; dx += x * x; dy += y * y;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : null;
}

// ═══════════════════════════ 4. baca tape per chain ═══════════════════════════

const lower = (v: unknown): string => String(v ?? "").toLowerCase();
const gmgnPath = (chain: string): string => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" } as Record<string, string>)[chain] ?? chain;
const usdFmt = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${v.toFixed(v >= 100 || v <= -100 ? 0 : 2)}`);
const wib = (ts: number): string => new Date(ts).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

export interface TapeChain { perWallet: Map<string, TradeWp[]>; infra: Set<string>; nBaris: number; catatan: string }

/**
 * ROBINHOOD dari `rh_swap` (SELURUH chain, bukan 147 wallet tape). PnL dihitung dalam satuan QUOTE MENTAH
 * lalu dikonversi per aset quote: `usd` sudah terisi bila quote stabil (USDG); untuk quote lain dipakai
 * `kursQuote` (WETH → USD). Rasio jumlah_quote/jumlah_token konsisten dalam satu (token, quote), jadi
 * desimal saling hapus dan FIFO unit tetap sah.
 */
export function bacaTapeRobinhood(mulai: number, akhir: number, kursQuote: Map<string, number>): TapeChain {
  const db = getDb();
  const perWallet = new Map<string, TradeWp[]>();
  const infra = new Set<string>();
  let nBaris = 0, tanpaKurs = 0;
  const lahirBlok = new Map<string, number>();
  try {
    for (const r of db.prepare("SELECT token, MIN(blok) b FROM rh_swap WHERE token IS NOT NULL GROUP BY token").all() as Array<Record<string, unknown>>) {
      lahirBlok.set(lower(r.token), Number(r.b));
    }
  } catch { /* tabel bisa belum ada */ }
  // Alamat yang muncul sebagai `pengirim` pada > 2 % swap = router/agregator, bukan pemilik ekonomi.
  let total = 0;
  try {
    total = Number((db.prepare("SELECT COUNT(*) n FROM rh_swap WHERE pada BETWEEN ? AND ?").get(mulai, akhir) as { n: number } | undefined)?.n ?? 0);
    if (total > 0) {
      for (const r of db.prepare("SELECT pengirim, COUNT(*) n FROM rh_swap WHERE pada BETWEEN ? AND ? AND pengirim IS NOT NULL GROUP BY pengirim HAVING n > ?").all(mulai, akhir, Math.ceil(total * 0.02)) as Array<Record<string, unknown>>) {
        infra.add(lower(r.pengirim));
      }
    }
  } catch { /* abaikan */ }
  // HARGA DALAM TAPE ITU SENDIRI. Diukur 17 Sep: hanya 35 % baris `rh_swap` punya kolom `usd` (quote stabil
  // USDG); separuh baris bahkan tidak punya `quote` yang terbaca. Memakai hanya baris ber-`usd` akan membuang
  // ~99 % trade. Karena itu tiap token dibuatkan deret "USD per unit token" dari baris yang MEMANG punya usd,
  // lalu baris tanpa usd dihargai dari titik TERDEKAT WAKTUNYA pada deret token itu sendiri — bukan dari kurs
  // yang ditebak. Token yang tidak pernah punya satu pun baris ber-usd tetap DIBUANG, tidak ditebak.
  const deretHarga = new Map<string, Array<{ ts: number; h: number }>>();
  try {
    for (const r of db.prepare(
      `SELECT token, pada, usd, CAST(jumlah_token AS REAL) qty FROM rh_swap
        WHERE pada BETWEEN ? AND ? AND token IS NOT NULL AND usd > 0 AND CAST(jumlah_token AS REAL) > 0`,
    ).all(mulai, akhir) as Array<Record<string, unknown>>) {
      const tok = lower(r.token);
      if (!deretHarga.has(tok)) deretHarga.set(tok, []);
      deretHarga.get(tok)!.push({ ts: Number(r.pada), h: Number(r.usd) / Number(r.qty) });
    }
    for (const d of deretHarga.values()) d.sort((a, b) => a.ts - b.ts);
  } catch { /* abaikan */ }
  const hargaTerdekat = (token: string, ts: number): number | null => {
    const d = deretHarga.get(token);
    if (!d || d.length === 0) return null;
    let lo = 0, hi = d.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid]!.ts < ts) lo = mid + 1; else hi = mid; }
    const kandidat = [d[lo]!, d[Math.max(0, lo - 1)]!];
    return kandidat.reduce((a, b) => (Math.abs(a.ts - ts) <= Math.abs(b.ts - ts) ? a : b)).h;
  };

  // `tx` + token + arah digabung jadi SATU trade logis — satu rute multi-hop bukan beberapa pembelian.
  try {
    const rows = db.prepare(
      `SELECT wallet, token, quote, arah, MIN(pada) pada, MIN(blok) blok,
              SUM(CAST(jumlah_token AS REAL)) qty, SUM(CAST(jumlah_quote AS REAL)) q, SUM(COALESCE(usd, 0)) usd, COUNT(usd) nusd
         FROM rh_swap
        WHERE pada BETWEEN ? AND ? AND wallet IS NOT NULL AND token IS NOT NULL AND arah IS NOT NULL
        GROUP BY tx, wallet, token, quote, arah`,
    ).all(mulai, akhir) as Array<Record<string, unknown>>;
    for (const r of rows) {
      const w = lower(r.wallet);
      if (!w || infra.has(w)) continue;
      const qty = Number(r.qty);
      if (!(qty > 0)) continue;
      const tok = lower(r.token);
      let usd = Number(r.nusd) > 0 ? Number(r.usd) : 0;
      if (!(usd > 0)) {
        const kurs = kursQuote.get(lower(r.quote));
        if (kurs !== undefined) usd = Number(r.q) * kurs;
        else {
          const h = hargaTerdekat(tok, Number(r.pada));
          if (h === null) { tanpaKurs++; continue; }          // token tanpa satu pun harga: DIBUANG, bukan ditebak
          usd = qty * h;
        }
      }
      if (!(usd > 0)) continue;
      if (!perWallet.has(w)) perWallet.set(w, []);
      perWallet.get(w)!.push({
        ts: Number(r.pada), token: tok, sisi: Number(r.arah) === 1 ? "beli" : "jual",
        qty, usd, blok: Number(r.blok), lahirBlok: lahirBlok.get(tok) ?? null,
      });
      nBaris++;
    }
  } catch (err) { logger.warn({ err: String(err) }, "WP: gagal membaca rh_swap"); }
  return { perWallet, infra, nBaris, catatan: tanpaKurs ? `${tanpaKurs} trade dibuang (quote tanpa kurs USD)` : "" };
}

/** ARC / BSC dari `arc_tape` / `bsc_tape` — punya `amount` (jumlah token) DAN `usd`, jadi FIFO unit sah. */
export function bacaTapeTrenches(tabel: "arc_tape" | "bsc_tape", mulai: number, akhir: number): TapeChain {
  const db = getDb();
  const perWallet = new Map<string, TradeWp[]>();
  let nBaris = 0;
  try {
    const rows = db.prepare(
      `SELECT wallet, token, side, ts_ms, usd, amount, pair_created_at FROM ${tabel}
        WHERE ts_ms BETWEEN ? AND ? AND wallet IS NOT NULL AND token IS NOT NULL AND usd > 0`,
    ).all(mulai, akhir) as Array<Record<string, unknown>>;
    for (const r of rows) {
      const w = lower(r.wallet);
      const qty = r.amount === null || r.amount === undefined ? null : Number(r.amount);
      if (!w) continue;
      if (!perWallet.has(w)) perWallet.set(w, []);
      perWallet.get(w)!.push({
        ts: Number(r.ts_ms), token: lower(r.token), sisi: lower(r.side).startsWith("s") ? "jual" : "beli",
        qty: qty !== null && qty > 0 ? qty : null, usd: Number(r.usd),
        lahirTs: r.pair_created_at === null || r.pair_created_at === undefined ? null : Number(r.pair_created_at),
      });
      nBaris++;
    }
  } catch { /* tabel bisa belum ada di DB uji */ }
  return { perWallet, infra: new Set(), nBaris, catatan: "" };
}

/**
 * SOLANA dari `wb_tape`. Tape ini TIDAK memuat jumlah token (hanya usd + amountNative), jadi qty = null →
 * seluruh wallet Solana memakai mode `perkiraan` dan ditandai demikian di papan, kartu, dan `/walletprofit`.
 */
export function bacaTapeSolana(mulai: number, akhir: number): TapeChain {
  const db = getDb();
  const perWallet = new Map<string, TradeWp[]>();
  let nBaris = 0;
  try {
    const rows = db.prepare(
      `SELECT wallet, token_address, side, ts_ms, usd FROM wb_tape
        WHERE chain = 'solana' AND ts_ms BETWEEN ? AND ? AND wallet IS NOT NULL AND token_address IS NOT NULL AND usd > 0`,
    ).all(mulai, akhir) as Array<Record<string, unknown>>;
    for (const r of rows) {
      const w = String(r.wallet);
      if (!w) continue;
      if (!perWallet.has(w)) perWallet.set(w, []);
      perWallet.get(w)!.push({
        ts: Number(r.ts_ms), token: String(r.token_address), sisi: lower(r.side).startsWith("s") ? "jual" : "beli",
        qty: null, usd: Number(r.usd),
      });
      nBaris++;
    }
  } catch { /* abaikan */ }
  return { perWallet, infra: new Set(), nBaris, catatan: "wb_tape tanpa jumlah token → PnL mode PERKIRAAN" };
}

function bacaTape(chain: string, mulai: number, akhir: number): TapeChain {
  if (chain === "robinhood") {
    // Kurs quote: USDG (stabil) = 1. Quote lain tanpa kurs → trade-nya dibuang, tidak ditebak.
    const kurs = new Map<string, number>();
    for (const [alamat, nilai] of Object.entries(getConfig().walletProfit.kursQuote)) kurs.set(alamat.toLowerCase(), nilai);
    return bacaTapeRobinhood(mulai, akhir, kurs);
  }
  if (chain === "arc") return bacaTapeTrenches("arc_tape", mulai, akhir);
  if (chain === "bsc") return bacaTapeTrenches("bsc_tape", mulai, akhir);
  if (chain === "solana") return bacaTapeSolana(mulai, akhir);
  return { perWallet: new Map(), infra: new Set(), nBaris: 0, catatan: `chain ${chain} tidak punya sumber tape` };
}

/** handle dari `fomo_wallet` — HIASAN untuk kartu, tidak pernah menjadi syarat lolos. */
function petaHandle(): Map<string, string> {
  const out = new Map<string, string>();
  try {
    for (const r of getDb().prepare("SELECT handle, wallet FROM fomo_wallet").all() as Array<Record<string, unknown>>) {
      out.set(lower(r.wallet), String(r.handle ?? ""));
    }
  } catch { /* abaikan */ }
  return out;
}

// ═══════════════════════════ 5. job papan harian ═══════════════════════════

export interface RingkasPapan { chain: string; nBaris: number; nWallet: number; nLolos: number; nLolosRoi: number; irisan: number; catatan: string }

/**
 * Waktu titik harga PERTAMA yang menyentuh puncak (≥ 99,9 % dari nilai puncak yang sudah lolos penjaga glitch
 * `puncakSetelah`). Sumbernya sengaja PERSIS sama dengan `puncakSetelah` — kalau berbeda, "puncak" dan "waktu
 * puncak" bisa berasal dari deret yang berlainan dan lead-time menjadi karangan.
 */
function waktuPuncak(db: ReturnType<typeof getDb>, chain: string, ca: string, tokenId: number | null, masukTs: number, jamJendela: number, puncak: number): number | null {
  const sampai = masukTs + jamJendela * 3600e3;
  const ambang = puncak * 0.999;
  const kotak: { ts: number | null } = { ts: null };
  const cek = (tabel: string, kolomHarga: string, kolomTs: string, syarat: string, ...p: unknown[]): void => {
    try {
      const r = db.prepare(`SELECT MIN(${kolomTs}) ts FROM ${tabel} WHERE ${syarat} AND ${kolomHarga} >= ?`).get(...p, ambang) as { ts: number | null } | undefined;
      const ts = r?.ts ?? null;
      if (ts !== null && (kotak.ts === null || ts < kotak.ts)) kotak.ts = ts;
    } catch { /* tabel sumber belum ada di DB ini */ }
  };
  if (tokenId !== null) {
    cek("token_snapshots", "price_usd", "ts", "token_id = ? AND ts > ? AND ts <= ?", tokenId, masukTs, sampai);
    cek("mikro_token", "harga", "ts", "token_id = ? AND ts > ? AND ts <= ?", tokenId, masukTs, sampai);
  }
  const caL = ca.toLowerCase();
  cek("rh_tape", "price", "ts_ms", "chain = ? AND lower(token) = ? AND ts_ms > ? AND ts_ms <= ?", chain, caL, masukTs, sampai);
  cek("kol_alert", "harga", "pada", "lower(ca) = ? AND pada > ? AND pada <= ?", caL, masukTs, sampai);
  if (chain === "solana") cek("kol_fomo_events", "price_usd", "occurred_at", "chain = ? AND token_address = ? AND occurred_at > ? AND occurred_at <= ?", chain, ca, masukTs, sampai);
  return kotak.ts;
}

/**
 * Lead-time satu wallet: beli PERTAMA per token (itulah "dia masuk"), token terbaru dulu, dibatasi
 * `LEAD_TIME_MAKS_TOKEN` supaya batch pagi 06:08 tetap lega. Cache per (chain, token, menit beli).
 */
function leadTimeWallet(db: ReturnType<typeof getDb>, chain: string, trades: TradeWp[], cache: Map<string, number | null>): { menit: number | null; n: number } {
  const pertama = new Map<string, number>();
  for (const t of trades) {
    if (t.sisi !== "beli") continue;
    const s = pertama.get(t.token);
    if (s === undefined || t.ts < s) pertama.set(t.token, t.ts);
  }
  const daftar = [...pertama.entries()].sort((a, b) => b[1] - a[1]).slice(0, LEAD_TIME_MAKS_TOKEN);
  const pasangan = daftar.map(([ca, beliTs]) => {
    const kunci = `${chain}|${ca}|${Math.floor(beliTs / 60e3)}`;
    let puncakTs = cache.get(kunci);
    if (puncakTs === undefined) {
      const tokenId = getTokenByAddress(chain, ca)?.id ?? null;
      const p = puncakSetelah(db, chain, ca, tokenId, beliTs, LEAD_TIME_JAM);
      puncakTs = p.puncak === null ? null : waktuPuncak(db, chain, ca, tokenId, beliTs, LEAD_TIME_JAM, p.puncak);
      cache.set(kunci, puncakTs);
    }
    return { beliTs, puncakTs };
  });
  return leadTimeMedian(pasangan);
}

/** Hitung + simpan KEDUA papan satu hari untuk seluruh chain. Idempoten per (chain, tanggal). */
export function hitungPapan(now = Date.now()): RingkasPapan[] {
  const cfg = getConfig().walletProfit;
  const db = getDb();
  const tanggal = jakartaDateKey(new Date(now));
  const mulai = now - cfg.jendelaHari * 864e5;
  const handles = petaHandle();
  const out: RingkasPapan[] = [];
  const saring: SaringWp = {
    minTradeTutup: cfg.minTradeTutup, minTokenUntung: cfg.minTokenUntung, minHariAktif: cfg.minHariAktif,
    minMenangPct: cfg.minMenangPct, ukuranMinUsd: cfg.ukuranMinUsd, ukuranMaksUsd: cfg.ukuranMaksUsd,
    botMaksTxPer5m: cfg.botMaksTxPer5m, botMinDetikBalik: cfg.botMinDetikBalik, sniperMs: cfg.sniperMs,
  };
  // Papan ROI memakai saringan yang SAMA kecuali dua pelonggaran yang dibekukan di `saringRoi()`.
  const saringR = saringRoi(saring);
  const simpan = db.prepare(
    `INSERT OR REPLACE INTO wallet_profit (chain, wallet, tanggal, dihitung_pada, jendela_mulai, jendela_akhir, handle,
       n_trade_tutup, n_token, n_token_untung, n_hari_aktif, menang_pct, pnl_usd, pnl_tanpa_terbaik, modal_usd,
       per_dolar, ukuran_median, skor, peringkat, perkiraan, bot, infra, sniper, alasan_tolak, contoh_token,
       roi_peringkat, roi_per_dolar, roi_skor, roi_alasan_tolak, lead_time_menit, lead_time_n, kelas, keyakinan_kelas,
       n_tutup_verifikasi, n_tutup_perkiraan, biaya_terbuka, versi_guard)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );

  for (const chain of cfg.chains) {
    const tape = bacaTape(chain, mulai, now);
    // Papan dari sumber yang terlalu tipis TIDAK diterbitkan — lebih baik kosong daripada peringkat karangan.
    if (tape.nBaris < cfg.minBarisSumber) {
      out.push({ chain, nBaris: tape.nBaris, nWallet: tape.perWallet.size, nLolos: 0, nLolosRoi: 0, irisan: 0, catatan: `sumber terlalu tipis (${tape.nBaris} < ${cfg.minBarisSumber} baris) — papan tidak diterbitkan` });
      continue;
    }
    const semua: RingkasRoi[] = [];
    for (const [wallet, trades] of tape.perWallet) {
      if (trades.length < 2) continue;                         // tidak mungkin punya trade tutup
      semua.push(nilaiRoi(ringkasWallet(chain, wallet, trades, { infra: tape.infra.has(wallet), saring }), saringR));
    }
    const { lolos, ditolak } = susunPapan(semua);
    const papanRoi = susunPapanRoi(semua);
    // LEAD-TIME hanya untuk papan ROI teratas (beban batch pagi). Sisanya tetap null — "tidak dihitung",
    // bukan nol: nol akan terbaca sebagai "wallet ini selalu mengejar pucuk".
    const cacheLead = new Map<string, number | null>();
    for (const r of papanRoi.lolos.slice(0, LEAD_TIME_MAKS_WALLET)) {
      const trades = tape.perWallet.get(r.wallet);
      if (!trades) continue;
      const lt = leadTimeWallet(db, chain, trades, cacheLead);
      r.leadTimeMenit = lt.menit;
      r.leadTimeN = lt.n;
    }
    const peringkatMenang = new Map(lolos.map((r, i) => [r.wallet, i + 1]));
    const peringkatRoi = new Map(papanRoi.lolos.map((r, i) => [r.wallet, i + 1]));
    const tulis = (r: RingkasRoi): void => {
      const contoh = r.perToken.filter((t) => t.nRealisasi > 0).sort((a, b) => b.pnl - a.pnl).slice(0, 3)
        .map((t) => ({ token: t.token, pnl: Math.round(t.pnl * 100) / 100 }));
      simpan.run(chain, r.wallet, tanggal, now, mulai, now, handles.get(lower(r.wallet)) ?? null,
        r.nTutup, r.nToken, r.nTokenUntung, r.nHariAktif, r.menangPct, r.pnl, r.tanpaTerbaik, r.modal,
        r.perDolar, r.ukuranMedian, r.skor, peringkatMenang.get(r.wallet) ?? null, r.perkiraan ? 1 : 0, r.bot ? 1 : 0, r.infra ? 1 : 0,
        r.sniper ? 1 : 0, r.alasanTolak, JSON.stringify(contoh),
        peringkatRoi.get(r.wallet) ?? null, r.roiPerDolar, r.skorRoi, r.alasanTolakRoi, r.leadTimeMenit, r.leadTimeN,
        r.kelas, r.keyakinanKelas,
        // VERSI GUARD ditulis PADA SAAT papan dibangun: baris ini lahir di bawah ambang verified-close.
        r.nTutupVerifikasi, r.nTutupPerkiraan, r.biayaTerbuka, VERSI_GUARD_PAPAN);
    };
    // SATU baris per wallet memuat metrik KEDUA papan — jadi dua papan tidak mungkin saling menimpa, dan
    // analitik pasangan (wallet mana lolos di mana) bisa dibaca tanpa join.
    const tx = db.transaction(() => {
      for (const r of semua) {
        if (peringkatMenang.has(r.wallet) || peringkatRoi.has(r.wallet) || r.nRealisasi >= 2) tulis(r);
      }
    });
    tx();
    const irisan = lolos.filter((r) => peringkatRoi.has(r.wallet)).length;
    out.push({ chain, nBaris: tape.nBaris, nWallet: tape.perWallet.size, nLolos: lolos.length, nLolosRoi: papanRoi.lolos.length, irisan, catatan: tape.catatan });
    logger.info(`WP papan ${chain} ${tanggal}: ${tape.nBaris} baris tape, ${tape.perWallet.size} wallet → menang ${lolos.length} lolos, ROI ${papanRoi.lolos.length} lolos (irisan ${irisan}, ditolak papan menang ${ditolak.length})`);
  }
  kvSet("wp_papan_terakhir", tanggal);
  return out;
}

export interface BarisPapan {
  chain: string; wallet: string; tanggal: string; handle: string | null; peringkat: number;
  n_trade_tutup: number; n_token_untung: number; menang_pct: number; pnl_usd: number;
  pnl_tanpa_terbaik: number; per_dolar: number; ukuran_median: number | null; skor: number;
  perkiraan: number; contoh_token: string | null; n_hari_aktif: number;
  /** null = baris dibangun SEBELUM guard verified-close (migrasi 087/092) → pra-guard. */
  versi_guard: string | null;
}

/** DB yang belum menjalankan migrasi 092 tidak punya `versi_guard` — jangan menggagalkan seluruh pembacaan. */
const kolomVersiGuard = (): boolean => {
  try {
    return (getDb().prepare("PRAGMA table_info(wallet_profit)").all() as Array<{ name: string }>).some((k) => k.name === "versi_guard");
  } catch { return false; }
};

export function bacaPapan(chain: string, tanggal: string, limit = 20): BarisPapan[] {
  const vg = kolomVersiGuard() ? "versi_guard" : "NULL AS versi_guard";
  try {
    return getDb().prepare(
      `SELECT chain, wallet, tanggal, handle, peringkat, n_trade_tutup, n_token_untung, menang_pct, pnl_usd,
              pnl_tanpa_terbaik, per_dolar, ukuran_median, skor, perkiraan, contoh_token, n_hari_aktif, ${vg}
         FROM wallet_profit WHERE chain = ? AND tanggal = ? AND peringkat IS NOT NULL
        ORDER BY peringkat LIMIT ?`,
    ).all(chain, tanggal, limit) as BarisPapan[];
  } catch { return []; }
}

export interface BarisPapanRoi extends BarisPapan {
  roi_peringkat: number;
  roi_per_dolar: number;
  roi_skor: number;
  lead_time_menit: number | null;
  lead_time_n: number | null;
  kelas: string | null;
  keyakinan_kelas: number | null;
  /** peringkat papan MENANG wallet yang sama — null = wallet ini TIDAK lolos papan lama (inti eksperimen). */
  peringkat_menang: number | null;
}

/** Papan ROI hari itu, urut peringkat ROI. Kolom papan menang ikut supaya irisan bisa dibaca tanpa join. */
export function bacaPapanRoi(chain: string, tanggal: string, limit = 20): BarisPapanRoi[] {
  const vg = kolomVersiGuard() ? "versi_guard" : "NULL AS versi_guard";
  try {
    return getDb().prepare(
      `SELECT chain, wallet, tanggal, handle, roi_peringkat, peringkat AS peringkat_menang, n_trade_tutup,
              n_token_untung, menang_pct, pnl_usd, pnl_tanpa_terbaik, per_dolar, ukuran_median, skor, perkiraan,
              contoh_token, n_hari_aktif, roi_per_dolar, roi_skor, lead_time_menit, lead_time_n, kelas, keyakinan_kelas,
              roi_peringkat AS peringkat, ${vg}
         FROM wallet_profit WHERE chain = ? AND tanggal = ? AND roi_peringkat IS NOT NULL
        ORDER BY roi_peringkat LIMIT ?`,
    ).all(chain, tanggal, limit) as BarisPapanRoi[];
  } catch { return []; }
}

/**
 * VERSI GUARD papan (chain, tanggal) — diambil dari baris berperingkat, bukan dari baris mana pun. `null` =
 * papan pra-guard: dibangun sebelum ambang verified-close berlaku.
 *
 * Satu papan bisa saja BERCAMPUR bila `hitungPapan` pernah setengah jalan; dalam hal itu versi terendah yang
 * menang (paling pesimistis), karena satu baris pra-guard sudah cukup membuat peringkatnya tidak sebanding.
 */
export function versiGuardPapan(chain: string, tanggal: string, roi = false): string | null {
  if (!kolomVersiGuard()) return null;
  const kolom = roi ? "roi_peringkat" : "peringkat";
  try {
    const r = getDb().prepare(
      `SELECT COUNT(*) n, SUM(CASE WHEN versi_guard IS NULL THEN 1 ELSE 0 END) nNull, MIN(versi_guard) v
         FROM wallet_profit WHERE chain = ? AND tanggal = ? AND ${kolom} IS NOT NULL`,
    ).get(chain, tanggal) as { n: number; nNull: number; v: string | null } | undefined;
    if (!r || r.n === 0) return null;
    return r.nNull > 0 ? null : r.v;
  } catch { return null; }
}

/** Apakah kohort dari papan ber-versi ini boleh dipakai MEMBUKA POSISI? Menampilkannya tetap boleh. */
export const guardBolehEntry = (versiGuard: string | null): boolean => versiGuard === VERSI_GUARD_PAPAN;

/** Tanggal papan ROI terbaru yang punya isi untuk chain ini, lebih lama dari `sebelum`. */
function tanggalPapanRoiTerakhir(chain: string, sebelum?: string): string | null {
  try {
    const r = sebelum
      ? getDb().prepare("SELECT MAX(tanggal) t FROM wallet_profit WHERE chain = ? AND roi_peringkat IS NOT NULL AND tanggal < ?").get(chain, sebelum)
      : getDb().prepare("SELECT MAX(tanggal) t FROM wallet_profit WHERE chain = ? AND roi_peringkat IS NOT NULL").get(chain);
    return (r as { t: string | null } | undefined)?.t ?? null;
  } catch { return null; }
}

/** Tanggal papan terbaru yang benar-benar punya isi untuk chain ini, lebih lama dari `sebelum`. */
function tanggalPapanTerakhir(chain: string, sebelum?: string): string | null {
  try {
    const r = sebelum
      ? getDb().prepare("SELECT MAX(tanggal) t FROM wallet_profit WHERE chain = ? AND peringkat IS NOT NULL AND tanggal < ?").get(chain, sebelum)
      : getDb().prepare("SELECT MAX(tanggal) t FROM wallet_profit WHERE chain = ? AND peringkat IS NOT NULL").get(chain);
    const t = (r as { t: string | null } | undefined)?.t ?? null;
    return t;
  } catch { return null; }
}

/** Stabilitas rank papan D → D+1 (hasil-q.md). null = belum ada dua papan yang bisa dibandingkan. */
export function stabilitasPapan(chain: string): { spearman: number | null; a: string; b: string } | null {
  const b = tanggalPapanTerakhir(chain);
  if (!b) return null;
  const a = tanggalPapanTerakhir(chain, b);
  if (!a) return null;
  const peta = (t: string): Map<string, number> => {
    const m = new Map<string, number>();
    for (const r of bacaPapan(chain, t, 500)) m.set(r.wallet, r.skor);
    return m;
  };
  return { spearman: spearman(peta(a), peta(b)), a, b };
}

// ═══════════════════════════ 6. kohort beku hari ini ═══════════════════════════

export interface Kohort {
  tanggalPapan: string; chain: string;
  anggota: Array<{ wallet: string; peringkat: number; handle: string | null }>; kontrol: string[];
  /** Versi guard papan pembentuk kohort ini. null = pra-guard (papan dibangun sebelum verified-close). */
  versiGuard?: string | null;
  /** true = TIDAK boleh dipakai membuka posisi; tetap ditampilkan berlabel "pra-guard". */
  praGuard?: boolean;
}

/**
 * Kohort hari D = 20 teratas papan **D−1**, DIBEKUKAN 24 jam. Inti seluruh eksperimen: papan tidak boleh
 * dipakai pada periode yang sama dengan data pembentuknya (hasil-u.md). Disimpan di kv supaya tick tidak
 * menghitung ulang dan supaya kohort tidak bergeser di tengah hari.
 */
export function kohortHariIni(now = Date.now()): Kohort[] {
  const cfg = getConfig().walletProfit;
  const hariIni = jakartaDateKey(new Date(now));
  const kunci = `wp_kohort_${hariIni}`;
  const tersimpan = kvGetJson<Kohort[] | null>(kunci, null);
  if (tersimpan) return tersimpan;
  const out: Kohort[] = [];
  for (const chain of cfg.chains) {
    // Papan D−1 (atau papan terakhir SEBELUM hari ini bila job kemarin tidak jalan) — TIDAK pernah papan hari ini.
    const tanggal = tanggalPapanTerakhir(chain, hariIni);
    if (!tanggal) continue;
    const papan = bacaPapan(chain, tanggal, cfg.kohortN);
    if (papan.length === 0) continue;
    const semuaLolos = bacaPapan(chain, tanggal, 1000);
    const asRingkas = (r: BarisPapan): RingkasWallet => ({
      chain, wallet: r.wallet, perToken: [], pnl: r.pnl_usd, modal: 0, nTutup: r.n_trade_tutup, nRealisasi: r.n_trade_tutup,
      // Baris papan yang dibaca ulang TIDAK membawa pemisahan verifikasi/perkiraan (papan lama tidak punya
      // kolomnya). Dipakai HANYA untuk pemadanan kontrol sepadan, tidak pernah untuk melewatkan ambang.
      nTutupVerifikasi: r.perkiraan === 1 ? 0 : r.n_trade_tutup, nTutupPerkiraan: r.perkiraan === 1 ? r.n_trade_tutup : 0,
      nToken: 0, nTokenUntung: r.n_token_untung, nTokenRiwayatTidakLengkap: 0, biayaTerbuka: null, cakupanBiaya: null,
      tanpaTerbaik: r.pnl_tanpa_terbaik, nHariAktif: r.n_hari_aktif,
      menangPct: r.menang_pct, perDolar: r.per_dolar, ukuranMedian: r.ukuran_median, skor: r.skor,
      bot: false, kelas: "unknown", keyakinanKelas: 0, alasanKelas: "dibaca dari papan (tanpa tape)",
      infra: false, sniper: false, perkiraan: r.perkiraan === 1, alasanTolak: null,
    });
    const kontrol = kontrolSepadan(semuaLolos.map(asRingkas), papan.map(asRingkas), `${chain}|${tanggal}`);
    // Versi guard DIIKAT ke kohort saat pembekuan, bukan dibaca ulang nanti: kalau papan D−1 dibangun sebelum
    // ambang verified-close, peringkatnya lahir dari saringan yang lebih longgar dan tidak sebanding.
    const versiGuard = versiGuardPapan(chain, tanggal, false);
    out.push({
      tanggalPapan: tanggal, chain,
      anggota: papan.map((r) => ({ wallet: r.wallet, peringkat: r.peringkat, handle: r.handle })),
      kontrol: kontrol.map((k) => k.wallet),
      versiGuard, praGuard: !guardBolehEntry(versiGuard),
    });
  }
  kvSetJson(kunci, out);
  return out;
}

/**
 * Kohort yang BOLEH dipakai membuka posisi. Kohort dari papan pra-guard dibuang di sini — sekali, di satu
 * tempat — supaya tidak ada pemanggil yang lupa. `kohortHariIni()` tetap mengembalikan SEMUANYA (termasuk yang
 * pra-guard) agar audit/tampilan tidak kehilangan barisnya.
 */
export function kohortUntukEntry(now = Date.now()): { pakai: Kohort[]; ditolak: Kohort[] } {
  const semua = kohortHariIni(now);
  return {
    pakai: semua.filter((k) => guardBolehEntry(k.versiGuard ?? null)),
    ditolak: semua.filter((k) => !guardBolehEntry(k.versiGuard ?? null)),
  };
}

/** Kembar `kohortUntukEntry` untuk lengan WR (papan ROI). Kedua papan diperiksa, bukan hanya satu. */
export function kohortRoiUntukEntry(now = Date.now()): { pakai: KohortRoi[]; ditolak: KohortRoi[] } {
  const semua = kohortRoiHariIni(now);
  return {
    pakai: semua.filter((k) => guardBolehEntry(k.versiGuard ?? null)),
    ditolak: semua.filter((k) => !guardBolehEntry(k.versiGuard ?? null)),
  };
}

export interface AnggotaRoi { wallet: string; peringkat: number; handle: string | null; roiPerDolar: number; leadTimeMenit: number | null; jugaPapanMenang: boolean }
export interface KohortRoi {
  tanggalPapan: string; chain: string; anggota: AnggotaRoi[];
  /** Sama artinya dengan `Kohort.versiGuard` — papan ROI diperiksa TERPISAH dari papan menang. */
  versiGuard?: string | null;
  praGuard?: boolean;
}

/**
 * Kohort lengan WR hari D = `kohortN` teratas papan **ROI D−1**, DIBEKUKAN 24 jam — aturan pembekuan yang
 * SAMA PERSIS dengan kohort WP (hasil-u.md: papan tidak boleh dipakai pada periode data pembentuknya).
 * Tidak ada lengan kontrol sendiri: kontrol acak sepadan `WPK` sudah ada dan kedua lengan dinilai terhadapnya.
 */
export function kohortRoiHariIni(now = Date.now()): KohortRoi[] {
  const cfg = getConfig().walletProfit;
  const hariIni = jakartaDateKey(new Date(now));
  const kunci = `wr_kohort_${hariIni}`;
  const tersimpan = kvGetJson<KohortRoi[] | null>(kunci, null);
  if (tersimpan) return tersimpan;
  const out: KohortRoi[] = [];
  for (const chain of cfg.chains) {
    const tanggal = tanggalPapanRoiTerakhir(chain, hariIni);
    if (!tanggal) continue;
    const papan = bacaPapanRoi(chain, tanggal, cfg.kohortN);
    if (papan.length === 0) continue;
    const versiGuard = versiGuardPapan(chain, tanggal, true);
    out.push({
      tanggalPapan: tanggal, chain,
      anggota: papan.map((r) => ({
        wallet: r.wallet, peringkat: r.roi_peringkat, handle: r.handle, roiPerDolar: r.roi_per_dolar,
        leadTimeMenit: r.lead_time_menit, jugaPapanMenang: r.peringkat_menang !== null,
      })),
      versiGuard, praGuard: !guardBolehEntry(versiGuard),
    });
  }
  kvSetJson(kunci, out);
  return out;
}

// ═══════════════════════════ 7. shadow ikut (tick) ═══════════════════════════

interface CatatanWp { chain: string; ca: string; symbol: string | null; wallet: string; handle: string | null; lengan: string; masuk: number; beliQty: number | null; beliUsd: number }

function posisiWp(kode?: string): Array<{ pos: PositionRow; cat: CatatanWp }> {
  const out: Array<{ pos: PositionRow; cat: CatatanWp }> = [];
  for (const p of listOpenPositions()) {
    const k = kvGet(`varian_posisi_${p.id}`) ?? "";
    if (k !== KODE_WP && k !== KODE_WPJ && k !== KODE_WPK && k !== KODE_WR) continue;
    if (kode && k !== kode) continue;
    const cat = kvGetJson<CatatanWp | null>(`wp_pos_${p.id}`, null);
    if (cat) out.push({ pos: p, cat });
  }
  return out;
}

/** Beli baru oleh wallet kohort/kontrol dalam `menit` terakhir, dari seluruh tape. */
export function beliKohort(wallets: Map<string, { lengan: string; peringkat: number | null; handle: string | null; tanggalPapan: string }>, chains: string[], menit: number, now = Date.now()): Array<{ chain: string; wallet: string; ca: string; ts: number; usd: number; qty: number | null }> {
  const db = getDb();
  const sejak = now - menit * 60e3;
  const out: Array<{ chain: string; wallet: string; ca: string; ts: number; usd: number; qty: number | null }> = [];
  const punya = (w: string): boolean => wallets.has(w);
  for (const chain of chains) {
    try {
      if (chain === "robinhood") {
        for (const r of db.prepare("SELECT wallet, token, MIN(pada) pada, SUM(COALESCE(usd,0)) usd, SUM(CAST(jumlah_token AS REAL)) qty FROM rh_swap WHERE pada > ? AND arah = 1 AND wallet IS NOT NULL AND token IS NOT NULL GROUP BY tx, wallet, token").all(sejak) as Array<Record<string, unknown>>) {
          const w = lower(r.wallet);
          if (punya(w)) out.push({ chain, wallet: w, ca: lower(r.token), ts: Number(r.pada), usd: Number(r.usd), qty: Number(r.qty) || null });
        }
      } else if (chain === "solana") {
        for (const r of db.prepare("SELECT wallet, token_address, ts_ms, usd FROM wb_tape WHERE chain = 'solana' AND ts_ms > ? AND lower(side) LIKE 'b%' AND wallet IS NOT NULL AND token_address IS NOT NULL").all(sejak) as Array<Record<string, unknown>>) {
          const w = String(r.wallet);
          if (punya(w)) out.push({ chain, wallet: w, ca: String(r.token_address), ts: Number(r.ts_ms), usd: Number(r.usd ?? 0), qty: null });
        }
      } else if (chain === "arc" || chain === "bsc") {
        for (const r of db.prepare(`SELECT wallet, token, ts_ms, usd, amount FROM ${chain}_tape WHERE ts_ms > ? AND lower(side) LIKE 'b%' AND wallet IS NOT NULL AND token IS NOT NULL`).all(sejak) as Array<Record<string, unknown>>) {
          const w = lower(r.wallet);
          if (punya(w)) out.push({ chain, wallet: w, ca: lower(r.token), ts: Number(r.ts_ms), usd: Number(r.usd ?? 0), qty: r.amount === null ? null : Number(r.amount) });
        }
      }
    } catch { /* tabel bisa belum ada */ }
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Rencana exit X1 — DIBEKUKAN di rancangan §3. Satu pun angka tidak boleh diubah tanpa memulai hitungan ulang. */
function rencanaX1(token: TokenRow, modal: number, kode: string, wallet: string, ringkas: string): TradePlan {
  const cfg = getConfig().walletProfit;
  return {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${kode}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: cfg.slPct, slStrukturalPrice: null,
    tps: [{ naikPct: cfg.tp1Pct, jualPorsi: cfg.tp1Porsi }],
    trailingPct: cfg.trailingPct,
    expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
    catatan: [
      `Varian ${kode} (WALLET PROFIT shadow, pra-registrasi docs/riset/RANCANGAN-WALLET-PROFIT.md): mengikuti beli ` +
      `wallet ${wallet} — ${ringkas}. Exit X1 BEKU: TP +${cfg.tp1Pct} % jual ${Math.round(cfg.tp1Porsi * 100)} %, ` +
      `sisa trailing ${cfg.trailingPct} % dengan lantai impas, SL −${cfg.slPct} %, time-stop KERAS ${cfg.timeStopMenit} mnt` +
      (kode === KODE_WPJ ? `, PLUS keluar penuh saat wallet itu menjual ≥ ${Math.round(cfg.ikutJualPorsi * 100)} % belinya.` : ".") +
      ` EKSPERIMEN — hasil-u.md memvonis ranking wallet retrospektif RUGI. Paper, tidak ada di pt.varianGerbang.`,
    ],
  };
}

async function hargaKini(token: TokenRow): Promise<number | null> {
  try { const h = (await hargaIndependen(token))?.harga; if (h && h > 0) return h; } catch { /* pakai DB */ }
  return token.price_usd && token.price_usd > 0 ? token.price_usd : null;
}

export interface HasilGerbang { status: "masuk" | "tanpa_isi" | "ditolak"; alasan: string | null }

/**
 * GERBANG ENTRY BEKU (rancangan WP §3) — dipakai IDENTIK oleh lengan WP/WPK dan lengan pembanding WR.
 * Sengaja SATU fungsi dan bukan dua salinan: kalau kedua lengan memakai gerbang yang bisa bergeser sendiri,
 * perbandingan "papan menang vs papan ROI" berubah menjadi perbandingan gerbang, dan eksperimennya kotor.
 * Urutan alasan tidak boleh diubah — ledger dibaca sebagai penyebut.
 */
function gerbangMasukWp(token: TokenRow | undefined, chain: string, umurMenit: number | null, liq: number | null, jedaDtk: number, lengan: string): HasilGerbang {
  const cfg = getConfig().walletProfit;
  const liqMin = chain === "solana" ? cfg.liqMinSolanaUsd : cfg.liqMinUsd;
  if (!token || !(token.price_usd && token.price_usd > 0)) return { status: "tanpa_isi", alasan: "harga token belum ada di DB/DexScreener" };
  if (umurMenit !== null && umurMenit > cfg.umurMaksJam * 60) return { status: "ditolak", alasan: `umur token ${(umurMenit / 60).toFixed(1)} j > ${cfg.umurMaksJam} j` };
  if (liq === null) return { status: "ditolak", alasan: "likuiditas tidak terbaca" };
  if (liq < liqMin) return { status: "ditolak", alasan: `likuiditas ${usdFmt(liq)} < ${usdFmt(liqMin)}` };
  if (jedaDtk > cfg.ttlDetik) return { status: "tanpa_isi", alasan: `TTL ${cfg.ttlDetik} dtk lewat (beli wallet ${Math.round(jedaDtk)} dtk lalu)` };
  if (posisiWp(lengan).length >= cfg.maksPosisi) return { status: "ditolak", alasan: `sudah ${cfg.maksPosisi} posisi ${lengan} terbuka` };
  return { status: "masuk", alasan: null };
}

export interface RingkasTickWp { peluang: number; masuk: number; tanpaIsi: number; ditolak: number; kartu: number; keluarIkut: number; wrPeluang: number; wrMasuk: number }

export async function walletProfitTick(): Promise<RingkasTickWp> {
  const ring: RingkasTickWp = { peluang: 0, masuk: 0, tanpaIsi: 0, ditolak: 0, kartu: 0, keluarIkut: 0, wrPeluang: 0, wrMasuk: 0 };
  const cfg = getConfig().walletProfit;
  if (!cfg.aktif) return ring;
  const db = getDb();
  const now = Date.now();

  // 0. lengan WPJ: ikut keluar saat wallet pemicu menjual ≥ 50 % belinya
  ring.keluarIkut = await pantauIkutJual(now);
  if (!cfg.shadow) return ring;

  // 1. kohort BEKU dari papan D−1 + kontrol sepadan.
  //    GERBANG VERSI GUARD (18 Sep 2026, Astra): papan D−1 bisa saja dibangun SEBELUM ambang verified-close
  //    (migrasi 087) berlaku. Peringkat papan seperti itu lahir dari saringan yang lebih longgar, jadi
  //    kohortnya TIDAK boleh membuka posisi. Ia tetap terbaca lewat `kohortHariIni()` untuk tampilan/audit.
  const { pakai: kohort, ditolak: kohortPraGuard } = kohortUntukEntry(now);
  // 1b. kohort lengan pembanding WR dari papan ROI D−1 (docs/riset/RANCANGAN-WP-ROI.md). Wallet yang ada di
  //     KEDUA papan sengaja diikuti oleh KEDUA lengan: kalau salah satu dilewati, irisan menjadi keuntungan
  //     diam-diam bagi lengan yang menang undian, bukan data. Papan ROI diperiksa guard-nya SENDIRI.
  const { pakai: kohortRoi, ditolak: kohortRoiPraGuard } = kohortRoiUntukEntry(now);
  if (kohortPraGuard.length || kohortRoiPraGuard.length) {
    logger.warn(
      `WP: ${kohortPraGuard.length + kohortRoiPraGuard.length} kohort ${LABEL_PRA_GUARD} DITOLAK untuk entry ` +
      `(papan dibangun sebelum ${VERSI_GUARD_PAPAN}) — ` +
      [...kohortPraGuard, ...kohortRoiPraGuard].map((k) => `${k.chain} ${k.tanggalPapan}`).join(", "),
    );
  }
  if (kohort.length === 0 && kohortRoi.length === 0) return ring;
  const peta = new Map<string, { lengan: string; peringkat: number | null; handle: string | null; tanggalPapan: string }>();
  for (const k of kohort) {
    for (const a of k.anggota) peta.set(a.wallet, { lengan: KODE_WP, peringkat: a.peringkat, handle: a.handle, tanggalPapan: k.tanggalPapan });
    for (const w of k.kontrol) if (!peta.has(w)) peta.set(w, { lengan: KODE_WPK, peringkat: null, handle: null, tanggalPapan: k.tanggalPapan });
  }
  const petaWr = new Map<string, AnggotaRoi & { tanggalPapan: string }>();
  for (const k of kohortRoi) for (const a of k.anggota) if (!petaWr.has(a.wallet)) petaWr.set(a.wallet, { ...a, tanggalPapan: k.tanggalPapan });

  const chains = [...new Set([...kohort.map((k) => k.chain), ...kohortRoi.map((k) => k.chain)])];
  // Satu pemindaian tape untuk kedua lengan — `beliKohort` hanya memakai `.has()`.
  const semuaWallet = new Map<string, { lengan: string; peringkat: number | null; handle: string | null; tanggalPapan: string }>(peta);
  for (const [w, a] of petaWr) if (!semuaWallet.has(w)) semuaWallet.set(w, { lengan: KODE_WR, peringkat: a.peringkat, handle: a.handle, tanggalPapan: a.tanggalPapan });
  const beli = beliKohort(semuaWallet, chains, Math.max(cfg.maksUmurBeliMenit, 5), now);
  const sudah = db.prepare("SELECT 1 FROM wp_sinyal WHERE chain = ? AND wallet = ? AND address = ? AND beli_ts = ?");
  const tulisSinyal = db.prepare(
    `INSERT OR IGNORE INTO wp_sinyal (pada, chain, wallet, handle, lengan, papan_tanggal, peringkat, token_id, address,
       symbol, beli_ts, beli_usd, umur_menit, liq_usd, harga, status, alasan, jeda_dtk, pos_wp, pos_wpj)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );

  for (const b of beli) {
    const info = peta.get(b.wallet);
    if (!info) continue;
    if (sudah.get(b.chain, b.wallet, b.ca, b.ts)) continue;
    ring.peluang++;
    const jedaDtk = (now - b.ts) / 1000;

    let token = getTokenByAddress(b.chain, b.ca);
    if (!token) {
      try { const pairs = await fetchPairsForTokens(b.chain as Chain, [b.ca]); if (pairs[0]) token = upsertToken({ ...pairs[0], source: "walletprofit" }); } catch { /* lanjut */ }
    }
    const lahir = token?.pair_created_at ?? token?.first_seen_at ?? null;
    const umurMenit = lahir ? (b.ts - lahir) / 60e3 : null;
    const liq = token?.liquidity_usd ?? null;

    // Gerbang + TTL. Urutan alasan tetap supaya ledger bisa dibaca sebagai penyebut yang jujur.
    const gerbang = gerbangMasukWp(token, b.chain, umurMenit, liq, jedaDtk, info.lengan);
    let status: "masuk" | "tanpa_isi" | "ditolak" = gerbang.status;
    let alasan: string | null = gerbang.alasan;

    let posWp: number | null = null, posWpj: number | null = null;
    if (status === "masuk" && token) {
      const ringkasWl = `peringkat ${info.peringkat ?? "kontrol"} papan ${info.tanggalPapan}`;
      const kodeUtama = info.lengan === KODE_WPK ? KODE_WPK : KODE_WP;
      posWp = await bukaLengan(kodeUtama, token, b, info, ringkasWl);
      // Lengan kedua HANYA untuk kohort papan (kontrol tidak perlu dua lengan) dan pada entry yang sama persis.
      if (info.lengan === KODE_WP && posWp !== null) posWpj = await bukaLengan(KODE_WPJ, token, b, info, ringkasWl);
      if (posWp === null) { status = "tanpa_isi"; alasan = "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)"; }
    }
    if (status === "masuk") ring.masuk++; else if (status === "tanpa_isi") ring.tanpaIsi++; else ring.ditolak++;

    tulisSinyal.run(now, b.chain, b.wallet, info.handle, info.lengan, info.tanggalPapan, info.peringkat,
      token?.id ?? null, b.ca, token?.symbol ?? null, b.ts, b.usd, umurMenit, liq, token?.price_usd ?? null,
      status, alasan, jedaDtk, posWp, posWpj);

    // Kartu HANYA untuk lengan kohort. Kontrol yang mengirim kartu = kontrol yang bocor menjadi sinyal.
    if (info.lengan === KODE_WP && status === "masuk" && kirimKartu(now)) {
      await kartuBeli(b, info, token, posWp, posWpj, liq, umurMenit, jedaDtk);
      ring.kartu++;
    }
  }

  // 3. LENGAN PEMBANDING WR — gerbang, ukuran dan exit yang SAMA PERSIS, hanya kohortnya yang berbeda.
  if (petaWr.size > 0) await tickWr(beli, petaWr, ring, now);
  return ring;
}

/**
 * Lengan WR (papan ROI). Memakai `gerbangMasukWp()` dan `rencanaX1()` yang sama dengan WP, jadi satu-satunya
 * perbedaan antara kedua lengan adalah PEMILIHAN WALLET — itulah yang sedang diuji.
 *
 * Tiga ledger, masing-masing menjawab pertanyaan yang berbeda dan tidak saling menggantikan:
 *   • `wr_sinyal`         — seluruh kesempatan lengan ini (penyebut jujur, termasuk tanpa_isi/ditolak);
 *   • `peluang_percobaan` — rekening paper $40 `WR:ikut:X1` (kas, slot, fill/no-fill pada ukuran rekening);
 *   • `observasi_ledger`  — shadow exit SERAGAM lintas varian, supaya WR bisa dibandingkan dengan SW/TS/MP.
 */
async function tickWr(
  beli: Array<{ chain: string; wallet: string; ca: string; ts: number; usd: number; qty: number | null }>,
  petaWr: Map<string, AnggotaRoi & { tanggalPapan: string }>,
  ring: RingkasTickWp,
  now: number,
): Promise<void> {
  const cfg = getConfig().walletProfit;
  const db = getDb();
  const siap = ((): { sudah: Statement; tulis: Statement } | null => {
    try {
      return {
        sudah: db.prepare("SELECT 1 FROM wr_sinyal WHERE chain = ? AND wallet = ? AND address = ? AND beli_ts = ?"),
        tulis: db.prepare(
          `INSERT OR IGNORE INTO wr_sinyal (pada, chain, wallet, handle, lengan, papan_tanggal, peringkat, roi_per_dolar,
             lead_time_menit, juga_papan_menang, token_id, address, symbol, beli_ts, beli_usd, umur_menit, liq_usd, harga,
             status, alasan, jeda_dtk, percobaan_id, observasi_id, pos_wr)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ),
      };
    } catch (err) {
      logger.warn({ err: String(err) }, "WR: tabel wr_sinyal belum ada (migrasi 084 belum jalan) — lengan dilewati");
      return null;
    }
  })();
  if (!siap) return;
  const { sudah, tulis } = siap;

  for (const b of beli) {
    const info = petaWr.get(b.wallet);
    if (!info) continue;
    if (sudah.get(b.chain, b.wallet, b.ca, b.ts)) continue;
    ring.wrPeluang++;
    const jedaDtk = (now - b.ts) / 1000;

    let token = getTokenByAddress(b.chain, b.ca);
    if (!token) {
      try { const pairs = await fetchPairsForTokens(b.chain as Chain, [b.ca]); if (pairs[0]) token = upsertToken({ ...pairs[0], source: "walletprofit-roi" }); } catch { /* lanjut */ }
    }
    const lahir = token?.pair_created_at ?? token?.first_seen_at ?? null;
    const umurMenit = lahir ? (b.ts - lahir) / 60e3 : null;
    const liq = token?.liquidity_usd ?? null;

    const gerbang = gerbangMasukWp(token, b.chain, umurMenit, liq, jedaDtk, KODE_WR);
    let status = gerbang.status;
    let alasan = gerbang.alasan;

    // Rekening paper $40 sendiri. Ia MENCATAT, tidak MEMVETO: kalau rekening ikut menolak entry sedangkan
    // lengan WP (yang belum tersambung ke rekening) tidak, kedua lengan berhenti sebanding dan eksperimen
    // ini berubah menjadi uji rekening. Penolakannya tetap tersimpan sebagai penyebut di peluang_percobaan.
    let percobaanId: number | null = null;
    let izinBoleh = false, izinUkuran = cfg.modalUsd;
    try {
      const izin = mintaEntry({
        varian: KODE_WR, lengan: "ikut", exit: "X1", sumber: SUMBER_WR,
        chain: b.chain, ca: b.ca, symbol: token?.symbol ?? null, aturanUsd: cfg.modalUsd, pada: now,
        quote: { harga: token?.price_usd ?? null, pada: now, latensiMs: now - b.ts },
      });
      percobaanId = izin.id || null;
      izinBoleh = izin.boleh;
      izinUkuran = izin.ukuranUsd;
    } catch (err) { logger.debug({ err: String(err) }, "WR: rekening paper menolak mencatat percobaan"); }

    let posWr: number | null = null;
    if (status === "masuk" && token) {
      const ringkasWl = `peringkat ROI ${info.peringkat} papan ${info.tanggalPapan}, ROI ${(info.roiPerDolar * 100).toFixed(0)} %/$${info.jugaPapanMenang ? ", juga di papan menang" : ", TIDAK lolos papan menang"}`;
      posWr = await bukaLengan(KODE_WR, token, b, { handle: info.handle }, ringkasWl);
      if (posWr === null) { status = "tanpa_isi"; alasan = "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)"; }
      else if (percobaanId !== null && izinBoleh) {
        const p = getPosition(posWr);
        if (p && p.avg_entry_price && p.avg_entry_price > 0) {
          daftarkanPosisi(percobaanId, posWr, {
            hargaFill: p.avg_entry_price, investedUsd: izinUkuran, chain: b.chain,
            liqUsd: liq, pairAddress: token.pair_address ?? null, tokenId: token.id,
          }, now);
        }
      }
    }
    if (status === "masuk") ring.wrMasuk++;

    // Shadow ledger seragam lintas varian — kandidat yang TIDAK terisi pun wajib tercatat (biaya diam).
    const observasiId = catatObservasi({
      varian: "WR", aturan: "PY_WALLET_ROI", pada: now, chain: b.chain, ca: b.ca, tokenId: token?.id ?? null,
      symbol: token?.symbol ?? null, status: status === "masuk" ? "lulus" : "ditolak",
      missingRequired: [], hilang: token?.price_usd && token.price_usd > 0 ? [] : ["harga"],
      alasan: alasan ?? `beli wallet papan ROI #${info.peringkat} (${info.jugaPapanMenang ? "irisan dengan papan menang" : "hanya papan ROI"})`,
      observedScore: null, observedMax: null, coverage: null,
      entryHarga: token?.price_usd ?? null, entrySumber: "dexscreener/db", quotePada: now, pemicuPada: b.ts,
      alertDilihatPada: null, horizonJam: HORIZON_BEKU.WR, invalidasiHarga: null, tp1Harga: null, tp2Harga: null,
      kartuDikirim: false, posisiDibuka: posWr !== null, ukuranUsd: cfg.modalUsd,
      nilaiAmbang: { minMenangPct: 0, minTokenUntung: 0, minTradeTutup: cfg.minTradeTutup, minHariAktif: cfg.minHariAktif },
      catatan: `lengan WR (${VERSI_ROI}) — lead-time wallet ${info.leadTimeMenit === null ? "?" : `${Math.round(info.leadTimeMenit)} mnt`}`,
    });

    tulis.run(now, b.chain, b.wallet, info.handle, KODE_WR, info.tanggalPapan, info.peringkat, info.roiPerDolar,
      info.leadTimeMenit, info.jugaPapanMenang ? 1 : 0, token?.id ?? null, b.ca, token?.symbol ?? null, b.ts, b.usd,
      umurMenit, liq, token?.price_usd ?? null, status, alasan, jedaDtk, percobaanId, observasiId, posWr);

    if (status === "masuk" && kirimKartu(now)) {
      await kartuWr(b, info, token, posWr, liq, umurMenit, jedaDtk);
      ring.kartu++;
    }
  }
}

async function bukaLengan(kode: string, token: TokenRow, b: { chain: string; wallet: string; ca: string; ts: number; usd: number; qty: number | null }, info: { handle: string | null }, ringkasWl: string): Promise<number | null> {
  const cfg = getConfig().walletProfit;
  const pos = await bukaPosisiUji(token, rencanaX1(token, cfg.modalUsd, kode, b.wallet, ringkasWl), kode);
  if (!pos) return null;
  kvSet(`varian_posisi_${pos.id}`, kode);
  // minNaikPct 1e9 = time-stop KERAS (tidak diperpanjang walau sedang naik); trailingSetelahTp 1 = trailing
  // baru hidup sesudah TP1; lantaiProfitPct 0 = lantai IMPAS, bukan lantai profit global.
  kvSetJson(`uji_posisi_${pos.id}`, { kode, timeStopMenit: cfg.timeStopMenit, minNaikPct: 1e9, trailingSetelahTp: 1, lantaiProfitPct: 0 });
  kvSetJson(`wp_pos_${pos.id}`, {
    chain: b.chain, ca: b.ca, symbol: token.symbol, wallet: b.wallet, handle: info.handle,
    lengan: kode, masuk: Date.now(), beliQty: b.qty, beliUsd: b.usd,
  } satisfies CatatanWp);
  return pos.id;
}

/** Maks `maksKartuPerJam` kartu per jam — jendela geser disimpan di kv. */
function kirimKartu(now: number): boolean {
  const cfg = getConfig().walletProfit;
  const jendela = kvGetJson<number[]>("wp_kartu_jam", []).filter((t) => t > now - 3600e3);
  if (jendela.length >= cfg.maksKartuPerJam) { kvSetJson("wp_kartu_jam", jendela); return false; }
  jendela.push(now);
  kvSetJson("wp_kartu_jam", jendela);
  return true;
}

async function kartuBeli(
  b: { chain: string; wallet: string; ca: string; ts: number; usd: number },
  info: { peringkat: number | null; handle: string | null; tanggalPapan: string },
  token: TokenRow | undefined, posWp: number | null, posWpj: number | null,
  liq: number | null, umurMenit: number | null, jedaDtk: number,
): Promise<void> {
  const cfg = getConfig().walletProfit;
  let rekam = "rekam 7 hari: (papan tidak terbaca)";
  try {
    const r = getDb().prepare(
      "SELECT n_trade_tutup, menang_pct, pnl_tanpa_terbaik, pnl_usd, n_token_untung, perkiraan, contoh_token FROM wallet_profit WHERE chain = ? AND wallet = ? AND tanggal = ?",
    ).get(b.chain, b.wallet, info.tanggalPapan) as Record<string, unknown> | undefined;
    if (r) {
      const contoh = JSON.parse(String(r.contoh_token ?? "[]")) as Array<{ token: string; pnl: number }>;
      rekam = `rekam 7 hari (papan ${info.tanggalPapan}${Number(r.perkiraan) === 1 ? ", PERKIRAAN" : ""}): ` +
        `${r.n_trade_tutup} trade tutup, menang ${Number(r.menang_pct).toFixed(0)} %, PnL ${usdFmt(Number(r.pnl_usd))}, ` +
        `tanpa-terbaik ${usdFmt(Number(r.pnl_tanpa_terbaik))} atas ${r.n_token_untung} token untung` +
        (contoh.length ? `\nContoh token: ${contoh.map((c) => `${c.token.slice(0, 10)}… ${usdFmt(c.pnl)}`).join(", ")}` : "");
    }
  } catch { /* abaikan */ }

  const teks =
    `💰 WALLET PROFIT beli — $${token?.symbol ?? b.ca.slice(0, 8)} (${b.chain})\n` +
    `Wallet #${info.peringkat ?? "?"} papan: ${b.wallet}${info.handle ? ` (@${info.handle})` : ""}\n` +
    `Dia beli ${usdFmt(b.usd)} ${wib(b.ts)} — kita tahu ${Math.round(jedaDtk)} dtk kemudian | umur token ${umurMenit === null ? "?" : (umurMenit / 60).toFixed(1)} j | likuiditas ${usdFmt(liq)}\n` +
    `${rekam}\n` +
    `📝 Paper #${posWp ?? "?"}${posWpj ? ` + #${posWpj} (lengan ikut-jual)` : ""} $${cfg.modalUsd} — exit X1 BEKU: TP +${cfg.tp1Pct} % jual ${Math.round(cfg.tp1Porsi * 100)} %, sisa trailing ${cfg.trailingPct} % lantai impas, SL −${cfg.slPct} %, time-stop keras ${cfg.timeStopMenit} mnt\n` +
    `\`${b.ca}\`\nhttps://gmgn.ai/${gmgnPath(b.chain)}/token/${REF_GMGN}_${b.ca}\n` +
    `⚠️ EKSPERIMEN, BELUM TERBUKTI — hasil-u.md memvonis ranking wallet retrospektif RUGI. Bukan rekomendasi beli. Vonis 24 Sep.`;
  notify(teks);
  notifySinyal(teks);
}

/**
 * Kartu lengan WR — pola kartu WP dengan LABEL LENGAN yang eksplisit. Label itu bukan hiasan: dua kartu yang
 * terlihat sama sedang menguji hipotesis yang berlawanan, dan pemilik harus bisa membedakannya di layar.
 */
async function kartuWr(
  b: { chain: string; wallet: string; ca: string; ts: number; usd: number },
  info: AnggotaRoi & { tanggalPapan: string },
  token: TokenRow | undefined, posWr: number | null,
  liq: number | null, umurMenit: number | null, jedaDtk: number,
): Promise<void> {
  const cfg = getConfig().walletProfit;
  let rekam = "rekam 7 hari: (papan tidak terbaca)";
  try {
    const r = getDb().prepare(
      `SELECT n_trade_tutup, n_token, menang_pct, pnl_usd, pnl_tanpa_terbaik, roi_per_dolar, lead_time_menit,
              lead_time_n, perkiraan, peringkat, contoh_token
         FROM wallet_profit WHERE chain = ? AND wallet = ? AND tanggal = ?`,
    ).get(b.chain, b.wallet, info.tanggalPapan) as Record<string, unknown> | undefined;
    if (r) {
      const contoh = JSON.parse(String(r.contoh_token ?? "[]")) as Array<{ token: string; pnl: number }>;
      const lt = r.lead_time_menit === null || r.lead_time_menit === undefined ? null : Number(r.lead_time_menit);
      rekam = `rekam 7 hari (papan ROI ${info.tanggalPapan}${Number(r.perkiraan) === 1 ? ", PERKIRAAN" : ""}): ` +
        `${r.n_trade_tutup} posisi tutup atas ${r.n_token} token, ROI ${(Number(r.roi_per_dolar) * 100).toFixed(0)} %/$, ` +
        `PnL ${usdFmt(Number(r.pnl_usd))}, tanpa-terbaik ${usdFmt(Number(r.pnl_tanpa_terbaik))}\n` +
        `Menang ${Number(r.menang_pct).toFixed(0)} % — ${r.peringkat === null ? "TIDAK lolos papan lama (inti eksperimen: ROI tanpa lantai win rate)" : `juga #${r.peringkat} papan lama`}` +
        `${lt === null ? "" : ` | lead-time ${Math.round(lt)} mnt ke puncak 24 j (${r.lead_time_n} token)`}` +
        (contoh.length ? `\nContoh token: ${contoh.map((c) => `${c.token.slice(0, 10)}… ${usdFmt(c.pnl)}`).join(", ")}` : "");
    }
  } catch { /* abaikan */ }

  const teks =
    `🧪 WALLET ROI (lengan WR) beli — $${token?.symbol ?? b.ca.slice(0, 8)} (${b.chain})\n` +
    `Wallet ROI #${info.peringkat} papan: ${b.wallet}${info.handle ? ` (@${info.handle})` : ""}\n` +
    `Dia beli ${usdFmt(b.usd)} ${wib(b.ts)} — kita tahu ${Math.round(jedaDtk)} dtk kemudian | umur token ${umurMenit === null ? "?" : (umurMenit / 60).toFixed(1)} j | likuiditas ${usdFmt(liq)}\n` +
    `${rekam}\n` +
    `📝 Paper #${posWr ?? "?"} $${cfg.modalUsd} — exit X1 BEKU SAMA PERSIS dengan WP: TP +${cfg.tp1Pct} % jual ${Math.round(cfg.tp1Porsi * 100)} %, sisa trailing ${cfg.trailingPct} % lantai impas, SL −${cfg.slPct} %, time-stop keras ${cfg.timeStopMenit} mnt\n` +
    `\`${b.ca}\`\nhttps://gmgn.ai/${gmgnPath(b.chain)}/token/${REF_GMGN}_${b.ca}\n` +
    `⚠️ LENGAN PEMBANDING (${VERSI_ROI}, docs/riset/RANCANGAN-WP-ROI.md): wallet dinilai dari ROI TANPA lantai win rate — hipotesis ponyin.id, BELUM terbukti. Bukan rekomendasi beli. Vonis ${ROI_TANGGAL_VONIS}.`;
  notify(teks);
  notifySinyal(teks);
}

/** Lengan WPJ: keluar penuh begitu wallet pemicu terlihat menjual ≥ `ikutJualPorsi` dari yang ia beli. */
async function pantauIkutJual(now: number): Promise<number> {
  const cfg = getConfig().walletProfit;
  let n = 0;
  for (const { pos, cat } of posisiWp(KODE_WPJ)) {
    const jual = jualWallet(cat.chain, cat.wallet, cat.ca, cat.masuk, now);
    if (jual.length === 0) continue;
    // Porsi dihitung pada sumbu yang sama dengan belinya: qty bila ada, kalau tidak USD.
    const porsi = cat.beliQty && cat.beliQty > 0
      ? jual.reduce((s, j) => s + (j.qty ?? 0), 0) / cat.beliQty
      : cat.beliUsd > 0 ? jual.reduce((s, j) => s + j.usd, 0) / cat.beliUsd : 0;
    if (porsi < cfg.ikutJualPorsi) continue;
    const token = getTokenById(pos.token_id);
    const harga = token ? await hargaKini(token) : null;
    if (!harga) continue;
    const sisa = getPosition(pos.id);
    if (!sisa) continue;
    executeSell(sisa, null, harga, 1, `WPJ: wallet ${cat.wallet.slice(0, 10)}… menjual ${Math.round(porsi * 100)} % belinya — ikut keluar`);
    cancelPendingForPosition(pos.id);
    finishPosition(pos.id, "CLOSED", "WPJ: wallet pemicu menjual — ikut keluar penuh");
    n++;
    const naik = sisa.avg_entry_price ? ((harga - sisa.avg_entry_price) / sisa.avg_entry_price) * 100 : null;
    logger.info(`WPJ #${pos.id} $${cat.symbol ?? "?"}: wallet menjual ${Math.round(porsi * 100)} % → ikut keluar di ${naik === null ? "?" : naik.toFixed(0)} %`);
  }
  return n;
}

function jualWallet(chain: string, wallet: string, ca: string, sejak: number, now: number): Array<{ qty: number | null; usd: number; ts: number }> {
  const db = getDb();
  const out: Array<{ qty: number | null; usd: number; ts: number }> = [];
  try {
    if (chain === "robinhood") {
      for (const r of db.prepare("SELECT MIN(pada) pada, SUM(COALESCE(usd,0)) usd, SUM(CAST(jumlah_token AS REAL)) qty FROM rh_swap WHERE lower(wallet) = ? AND lower(token) = ? AND arah = 0 AND pada BETWEEN ? AND ? GROUP BY tx").all(wallet.toLowerCase(), ca.toLowerCase(), sejak, now) as Array<Record<string, unknown>>) {
        out.push({ qty: Number(r.qty) || null, usd: Number(r.usd), ts: Number(r.pada) });
      }
    } else if (chain === "solana") {
      for (const r of db.prepare("SELECT ts_ms, usd FROM wb_tape WHERE wallet = ? AND token_address = ? AND lower(side) LIKE 's%' AND ts_ms BETWEEN ? AND ?").all(wallet, ca, sejak, now) as Array<Record<string, unknown>>) {
        out.push({ qty: null, usd: Number(r.usd ?? 0), ts: Number(r.ts_ms) });
      }
    } else if (chain === "arc" || chain === "bsc") {
      for (const r of db.prepare(`SELECT ts_ms, usd, amount FROM ${chain}_tape WHERE lower(wallet) = ? AND lower(token) = ? AND lower(side) LIKE 's%' AND ts_ms BETWEEN ? AND ?`).all(wallet.toLowerCase(), ca.toLowerCase(), sejak, now) as Array<Record<string, unknown>>) {
        out.push({ qty: r.amount === null ? null : Number(r.amount), usd: Number(r.usd ?? 0), ts: Number(r.ts_ms) });
      }
    }
  } catch { /* abaikan */ }
  return out;
}

// ═══════════════════════════ 8. job papan 06:00 WIB ═══════════════════════════

export async function walletProfitPapanTick(): Promise<void> {
  const cfg = getConfig().walletProfit;
  if (!cfg.aktif) return;
  const hariIni = jakartaDateKey();
  if (jakartaHour() !== cfg.jamPapanWib) return;
  if (kvGet("wp_papan_terakhir") === hariIni) return;
  const ring = hitungPapan();
  const baris = ring.map((r) =>
    `• ${r.chain}: ${r.nBaris} baris tape, ${r.nWallet} wallet → papan MENANG ${r.nLolos} lolos, papan ROI ${r.nLolosRoi} lolos ` +
    `(irisan ${r.irisan}${r.nLolos > 0 ? ` = ${Math.round((100 * r.irisan) / r.nLolos)} % kohort menang` : ""})${r.catatan ? ` — ${r.catatan}` : ""}`);
  const stab = cfg.chains.map((c) => { const s = stabilitasPapan(c); return s ? `${c} ρ=${s.spearman === null ? "?" : s.spearman.toFixed(2)} (${s.a}→${s.b})` : null; }).filter(Boolean);
  const teks = `💰 PAPAN WALLET PROFIT ${hariIni}\n${baris.join("\n")}\n` +
    (stab.length ? `Stabilitas rank D→D+1: ${stab.join(", ")} — ambang rancangan ρ ≥ 0,20\n` : "") +
    `Kohort hari ini dibekukan dari papan kemarin. ⚠️ eksperimen, belum terbukti — vonis 24 Sep.`;
  logger.info(teks);
  notify(teks);
}

// ═══════════════════════════ 9. ringkasan /walletprofit ═══════════════════════════

export function ringkasWalletProfit(): string {
  const cfg = getConfig().walletProfit;
  const db = getDb();
  const baris: string[] = [
    `💰 WALLET PROFIT (varian WP) — papan ${cfg.aktif ? "aktif" : "mati"}, shadow ${cfg.shadow ? "aktif" : "mati"}`,
    `Saringan: ≥${cfg.minTradeTutup} trade tutup, ≥${cfg.minTokenUntung} token untung, ≥${cfg.minHariAktif} hari aktif, menang ≥${cfg.minMenangPct} %, tanpa-terbaik > 0, ukuran median $${cfg.ukuranMinUsd}–$${cfg.ukuranMaksUsd}, bukan bot/infra/sniper`,
    `Exit X1 BEKU: TP +${cfg.tp1Pct} % jual ${Math.round(cfg.tp1Porsi * 100)} %, trailing ${cfg.trailingPct} % lantai impas, SL −${cfg.slPct} %, time-stop keras ${cfg.timeStopMenit} mnt, modal $${cfg.modalUsd}`,
    `⚠️ EKSPERIMEN — hasil-u.md: ranking wallet retrospektif RUGI. Stop-budget 24 Sep (≥30 token unik + net pusat & stres > 0 + kalahkan kedua kontrol).`,
  ];
  baris.push(
    `\n🧪 LENGAN PEMBANDING WR (${VERSI_ROI}, docs/riset/RANCANGAN-WP-ROI.md): papan kedua menilai wallet dari ROI ` +
    `TANPA lantai menang dan TANPA syarat ≥${cfg.minTokenUntung} token untung (hipotesis ponyin.id + hasil-pw.md: ` +
    `pemenang = ekor-gemuk). Gerbang, ukuran $${cfg.modalUsd} dan exit X1 SAMA PERSIS dengan WP — yang berbeda hanya ` +
    `pemilihan wallet. Rekening paper sendiri ${KEBIJAKAN_WR} (mencatat, tidak memveto).`,
  );
  for (const chain of cfg.chains) {
    const tgl = tanggalPapanTerakhir(chain);
    if (!tgl) { baris.push(`\n${chain}: belum ada papan`); continue; }
    const papan = bacaPapan(chain, tgl, 5);
    const stab = stabilitasPapan(chain);
    baris.push(`\n${chain} — papan ${tgl}${papan[0]?.perkiraan === 1 ? " (PnL PERKIRAAN: tape tanpa jumlah token)" : ""}${stab ? ` | stabilitas ρ=${stab.spearman === null ? "?" : stab.spearman.toFixed(2)}` : ""}`);
    baris.push("  ── papan MENANG (WP, menang ≥ 50 %, peringkat tanpa-terbaik/$) ──");
    for (const r of papan) {
      baris.push(`${r.peringkat}. ${r.wallet}${r.handle ? ` (@${r.handle})` : ""}\n   n=${r.n_trade_tutup} tutup, menang ${r.menang_pct.toFixed(0)} %, PnL ${usdFmt(r.pnl_usd)}, tanpa-terbaik ${usdFmt(r.pnl_tanpa_terbaik)} (${(r.per_dolar * 100).toFixed(1)} %/$), ${r.n_token_untung} token untung, median ${usdFmt(r.ukuran_median)}`);
    }
    const tglRoi = tanggalPapanRoiTerakhir(chain);
    if (!tglRoi) { baris.push("  ── papan ROI (WR): belum terbit (migrasi 084 / job papan berikutnya) ──"); continue; }
    baris.push(`  ── papan ROI (WR, tanpa lantai menang, peringkat ROI/$ × √token) — ${tglRoi} ──`);
    for (const r of bacaPapanRoi(chain, tglRoi, 5)) {
      baris.push(
        `${r.roi_peringkat}. ${r.wallet}${r.handle ? ` (@${r.handle})` : ""}\n` +
        `   ROI ${(r.roi_per_dolar * 100).toFixed(1)} %/$ (skor ${r.roi_skor.toFixed(2)}), PnL ${usdFmt(r.pnl_usd)} atas ${r.n_trade_tutup} posisi tutup, ` +
        `menang ${r.menang_pct.toFixed(0)} % → ${r.peringkat_menang === null ? "TIDAK lolos papan menang" : `juga #${r.peringkat_menang} papan menang`}` +
        `${r.lead_time_menit === null ? "" : `, lead-time ${Math.round(r.lead_time_menit)} mnt (${r.lead_time_n} token)`}`,
      );
    }
    // IRISAN: kalau kedua papan memilih wallet yang sama, eksperimen ini tidak menjawab apa pun — dan itu
    // harus terbaca di layar, bukan disimpulkan belakangan dari net yang mirip.
    try {
      const ir = getDb().prepare(
        `SELECT COUNT(*) n,
                SUM(CASE WHEN peringkat IS NOT NULL AND roi_peringkat IS NOT NULL THEN 1 ELSE 0 END) irisan,
                SUM(CASE WHEN peringkat IS NULL AND roi_peringkat IS NOT NULL THEN 1 ELSE 0 END) roiSaja,
                SUM(CASE WHEN peringkat IS NOT NULL AND roi_peringkat IS NULL THEN 1 ELSE 0 END) menangSaja
           FROM wallet_profit WHERE chain = ? AND tanggal = ? AND (peringkat IS NOT NULL OR roi_peringkat IS NOT NULL)`,
      ).get(chain, tglRoi) as { n: number; irisan: number; roiSaja: number; menangSaja: number } | undefined;
      if (ir) baris.push(`   irisan papan: ${ir.irisan} di KEDUANYA, ${ir.menangSaja} hanya menang, ${ir.roiSaja} hanya ROI (irisan > 80 % = kedua papan memilih wallet yang sama → eksperimen tidak menjawab apa pun)`);
    } catch { /* abaikan */ }
  }
  try {
    const l = db.prepare("SELECT lengan, status, COUNT(*) n, COUNT(DISTINCT address) tok FROM wp_sinyal GROUP BY lengan, status").all() as Array<Record<string, unknown>>;
    if (l.length) {
      baris.push("\nLedger seluruh kesempatan (penyebut):");
      for (const r of l) baris.push(`• ${r.lengan} ${r.status}: ${r.n} (${r.tok} token unik)`);
      const unik = db.prepare("SELECT COUNT(DISTINCT address) n FROM wp_sinyal WHERE lengan = ? AND status = 'masuk'").get(KODE_WP) as { n: number } | undefined;
      baris.push(`Token unik terisi lengan WP: ${unik?.n ?? 0} / 30 yang dibutuhkan untuk vonis 24 Sep`);
    }
  } catch { /* abaikan */ }
  // Stop-budget lengan WR — dibacakan TERPISAH dari WP karena penyebutnya lengan masing-masing.
  try {
    const l = db.prepare("SELECT status, COUNT(*) n, COUNT(DISTINCT address) tok FROM wr_sinyal GROUP BY status").all() as Array<Record<string, unknown>>;
    const unikWr = Number((db.prepare("SELECT COUNT(DISTINCT address) n FROM wr_sinyal WHERE status = 'masuk'").get() as { n: number } | undefined)?.n ?? 0);
    const unikWp = Number((db.prepare("SELECT COUNT(DISTINCT address) n FROM wp_sinyal WHERE lengan = ? AND status = 'masuk'").get(KODE_WP) as { n: number } | undefined)?.n ?? 0);
    baris.push("\nLedger lengan WR (papan ROI):");
    if (l.length) for (const r of l) baris.push(`• WR ${r.status}: ${r.n} (${r.tok} token unik)`);
    else baris.push("• belum ada kesempatan tercatat");
    const cukup = unikWr >= ROI_MIN_TOKEN_VONIS && unikWp >= ROI_MIN_TOKEN_VONIS;
    baris.push(
      `Stop-budget ${ROI_TANGGAL_VONIS}: WP ${unikWp}/${ROI_MIN_TOKEN_VONIS} · WR ${unikWr}/${ROI_MIN_TOKEN_VONIS} token unik terisi → ` +
      (cukup
        ? `CUKUP: bandingkan net rekening paper PUSAT dan STRES ${KEBIJAKAN_WR} vs WP (lihat /pm). WR menang hanya bila kedua cabang > WP DAN > kontrol WPK.`
        : "BELUM TERUKUR — bukan \"ROI kalah\" dan bukan \"ROI menang\". Jangan geser ambangnya karena sampel terasa lambat."),
    );
  } catch { /* tabel wr_sinyal bisa belum ada */ }
  const terbuka = posisiWp();
  if (terbuka.length) {
    baris.push(`\nPosisi paper terbuka: ${terbuka.length}`);
    for (const { pos, cat } of terbuka.slice(0, 10)) baris.push(`📝 #${pos.id} ${cat.lengan} $${cat.symbol ?? "?"} ${cat.chain} — ikut ${cat.wallet.slice(0, 12)}…, masuk ${wib(cat.masuk)}`);
  }
  return baris.join("\n");
}
