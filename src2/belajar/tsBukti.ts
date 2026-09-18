// ============================================================================
// TS — BUKTI WALLET AS-OF, TIMESTAMP ZONA, DAN SHADOW LEDGER KANDIDAT (18 Sep 2026).
//
// Perintah Astra (`astra/jawaban/STATUS-20260918.md` §"Eksperimen berikutnya" butir 2 dan
// `astra/jawaban/20260917-pdf-fidelity-profit.md` §"Yang terlewat"):
//   • "Tambahkan snapshot wallet evidence pada SEMUA kandidat TS yang sudah dibekukan, SEBELUM hasil diketahui."
//   • "Analisis pendamping TS dengan/tanpa konfirmasi cohort memakai kandidat, entry, exit, biaya dan batas modal
//      yang SAMA; jangan mengubah lengan aktif diam-diam. Jadikan studi pendamping versi baru jika aturan
//      eksekusi berubah."
//   • "Support yang terlihat sesudah reversal tidak boleh dipakai seolah tersedia sebelum reversal. Persist
//      zone_created_at, confirmed_at, constituent timestamps, trigger_at, alert_seen_at dan quote_at."
//
// KENAPA BERKAS TERPISAH, BUKAN DI DALAM `ts.ts`: pada malam 18 Sep 2026 `ts.ts` sedang diubah agen lain
// (integrasi rekening paper $40). Menyisipkan pekerjaan ini di tengah perubahan itu akan mencampur dua commit
// yang berbeda pemiliknya. Modul ini hanya MEMBACA tabel TS (`ts_kandidat`, `ts_watch`, `ts_entry`) dan MENULIS
// kolom/tabel baru milik migrasi 080 — tidak mengubah satu pun keputusan varian TS.
//
// TIGA PEKERJAAN:
//   1. `isiTimestampZona()` — mengisi `ts_watch.zona_dibuat_pada / zona_konfirmasi_pada / zona_bukti_ts /
//      pemicu_pada / alert_dilihat_pada / quote_pada`. Zona dihitung ULANG dengan `pada = baris watch` (hanya bar
//      ≤ waktu keputusan), jadi timestamp-nya as-of keputusan itu — bukan pengetahuan hari ini.
//   2. `simpanBuktiWallet()` — snapshot bukti wallet AS-OF waktu keputusan untuk SETIAP kandidat, ditulis SEKALI
//      (UNIQUE kandidat_id+pada) sebelum hasil diketahui, dengan antarmuka {reputasi, dukunganAktif, retensi,
//      independen, unknown}. Field yang BELUM ada di `kualitasWalletToken` dicatat sebagai TODO, tidak dikarang.
//   3. `studiKohortTs()` — LENGAN ANALITIK (bukan lengan aktif baru): kandidat TS yang sama, entry/exit/biaya
//      yang sama (SHADOW-EXIT-1 di `observasiLedger`), dibelah menjadi "ada konfirmasi cohort" vs "tidak ada".
//      Tidak membuka posisi, tidak memakai kas rekening mana pun.
// Diuji: `src2/alat/uji-observasi-ledger.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { deteksiSupport, type BarHarga, type TxTapeSup, type ZonaSupport } from "../keputusan/support.js";
import { kualitasWalletToken } from "./walletKonfirmasi.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";
import { catatVolumeObservasi, kualitasVolumeToken } from "../fakta/volumeTape.js";
import { logger } from "../util/logger.js";

/** Versi studi pendamping. Aturan EKSEKUSI berubah → versi baru, hasil lama tidak disambung. */
export const VERSI_STUDI_KOHORT = "TS-KOHORT-1";
const BAR_JAM = 4;

const adaTabel = (db: Database.Database, n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaKolom = (db: Database.Database, tabel: string, kolom: string): boolean =>
  aman(() => (db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name: string }>).some((c) => c.name === kolom), false);

// ═══════════════════════════ 1. Bukti wallet AS-OF ═══════════════════════════

/** Kosakata retensi yang diminta Astra. `bought` = beli teramati TANPA bukti saldo (observed buying). */
export type RetensiAsOf = "bought" | "added" | "reduced" | "exited" | "unknown";

export interface BuktiWalletAsOf {
  /** REPUTASI historis cohort (0–100). null = UNKNOWN. Tidak pernah dibaca sebagai dukungan posisi sekarang. */
  reputasi: number | null;
  /** DUKUNGAN AKTIF pada saat keputusan (0–100). null = UNKNOWN (bukan 0 yang menghukum). */
  dukunganAktif: number | null;
  retensi: RetensiAsOf;
  /** jumlah klaster pendanaan BERBEDA di antara pembeli — bukan jumlah alamat. */
  independen: number;
  /** jumlah pembeli yang retensinya tidak terukur. */
  unknown: number;
  sumber: string;
  /** Field yang BELUM tersedia di `kualitasWalletToken` — ditulis apa adanya, tidak dikarang. */
  todo: string[];
  /** ts snapshot profil yang benar-benar dipakai; null = tidak ada snapshot as-of. */
  asOf: number | null;
  /** true = profil dibaca dari keadaan SEKARANG → bukan bukti backtest kausal. */
  analisisSekarang: boolean;
}

/** Bentuk minimum yang dibaca dari `kualitasWalletToken` — sengaja longgar karena semantiknya sedang diperbaiki agen lain. */
interface KomponenMinim { nilai: number; maks: number; adaData: boolean }
interface KualitasMinim {
  skor: number | null;
  reputasi?: KomponenMinim;
  dukunganAktif?: KomponenMinim;
  retensi?: Record<string, number>;
  independensi?: { nPembeli: number; nKlasterDikenal: number | null; nTanpaKlaster: number };
  asOf?: number | null;
  analisisSekarang?: boolean;
  komponen?: Record<string, KomponenMinim>;
}

const persen = (k: KomponenMinim | undefined): number | null =>
  k && k.adaData ? (k.maks > 0 ? (k.nilai / k.maks) * 100 : k.nilai) : null;

/**
 * Retensi dominan. Tie-break sengaja KONSERVATIF (exited > reduced > added > bought): tanda negatif tidak boleh
 * tertutup oleh tanda positif yang jumlahnya sama.
 */
export function retensiDominan(r: Record<string, number> | undefined): RetensiAsOf {
  if (!r) return "unknown";
  const peta: Array<[RetensiAsOf, number]> = [
    ["exited", r.keluar ?? 0],
    ["reduced", r.berkurang ?? 0],
    ["added", r.menambah ?? 0],
    ["bought", (r.memegang ?? 0) + (r.beliTeramati ?? 0)],
  ];
  let pilih: RetensiAsOf = "unknown", maks = 0;
  for (const [nama, n] of peta) if (n > maks) { maks = n; pilih = nama; }
  return maks > 0 ? pilih : "unknown";
}

/** Snapshot bukti wallet pada waktu keputusan. Tidak pernah melempar: kegagalan = UNKNOWN berlabel. */
export function buktiWalletAsOf(tokenId: number, tsKeputusan: number): BuktiWalletAsOf {
  const todo: string[] = [];
  const q = aman(() => kualitasWalletToken(tokenId, tsKeputusan) as unknown as KualitasMinim, null);
  if (!q) {
    return { reputasi: null, dukunganAktif: null, retensi: "unknown", independen: 0, unknown: 0, sumber: "kualitasWalletToken gagal", todo: ["seluruh bukti wallet UNKNOWN"], asOf: null, analisisSekarang: true };
  }
  if (!q.reputasi) todo.push("reputasi: field belum ada di kualitasWalletToken");
  if (!q.dukunganAktif) todo.push("dukunganAktif: field belum ada di kualitasWalletToken");
  if (!q.retensi) todo.push("retensi: field belum ada di kualitasWalletToken");
  if (!q.independensi) todo.push("independensi: field belum ada — jumlah alamat BUKAN jumlah pembeli independen");
  if (q.asOf === undefined) todo.push("asOf: belum dilaporkan — status kausal snapshot tidak bisa dipastikan");
  return {
    reputasi: persen(q.reputasi),
    dukunganAktif: persen(q.dukunganAktif ?? q.komponen?.dikenal),
    retensi: retensiDominan(q.retensi),
    independen: q.independensi?.nKlasterDikenal ?? 0,
    unknown: (q.retensi?.unknown ?? 0) + (q.independensi?.nTanpaKlaster ?? 0),
    sumber: "kualitasWalletToken(tokenId, tsKeputusan)",
    todo,
    asOf: q.asOf ?? null,
    analisisSekarang: q.analisisSekarang ?? true,
  };
}

// ═══════════════════════════ 2. Timestamp zona pada ts_watch ═══════════════════════════

interface BarisSnap { ts: number; p: number; vol24: number | null }

/** Salinan pembaca jalur harga milik `ts.ts` (privat di sana). Disatukan kembali begitu `ts.ts` bebas diedit. */
function bacaJalur(db: Database.Database, tokenId: number, dari: number, sampai: number): BarisSnap[] {
  return aman(() => db.prepare(
    "SELECT ts, price_usd p, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
  ).all(tokenId, dari, sampai) as BarisSnap[], []);
}

function bacaTape(db: Database.Database, chain: string, address: string, dari: number, sampai: number): TxTapeSup[] {
  return aman(() => chain === "robinhood"
    ? db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM rh_tape WHERE lower(token) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[]
    : db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[], []);
}

/** Volume 5 menit dari selisih vol24h — hanya untuk komponen volumeNode `support.ts`, bukan untuk flow. */
function vol5m(s: BarisSnap[]): Array<number | null> {
  const out: Array<number | null> = new Array(s.length).fill(null);
  let j = 0;
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!.vol24; if (a === null || a === undefined) continue;
    while (j + 1 < i && s[j + 1]!.ts <= s[i]!.ts - 5 * 60e3) j++;
    if (s[j]!.ts > s[i]!.ts - 5 * 60e3) continue;
    const b = s[j]!.vol24; if (b === null || b === undefined) continue;
    out[i] = Math.max(0, a - b);
  }
  return out;
}

export interface BarisWatchTs {
  id: number; pada: number; kandidat_id: number; chain: string; ca: string; token_id: number | null;
  zona_lo: number | null; zona_hi: number | null; zona_tengah: number | null;
}

/** Zona yang PALING DEKAT dengan zona yang tersimpan (dipadankan lewat tengahnya), atau null. */
export function zonaPadan(zona: ZonaSupport[], tengah: number): ZonaSupport | null {
  let pilih: ZonaSupport | null = null, beda = Infinity;
  for (const z of zona) {
    const d = Math.abs(z.tengah / tengah - 1);
    if (d < beda) { beda = d; pilih = z; }
  }
  return beda <= 0.05 ? pilih : null;
}

/**
 * Isi timestamp ketersediaan pada baris `ts_watch` yang belum punya. Zona dihitung ULANG dengan `pada` = waktu
 * baris watch itu dibuat, jadi hanya bar ≤ waktu keputusan yang dipakai — support yang baru terlihat SESUDAH
 * reversal tidak bisa menyelinap masuk sebagai "sudah tersedia".
 */
export function isiTimestampZona(db: Database.Database = getDb(), now = Date.now(), batas = 20): number {
  if (!adaTabel(db, "ts_watch") || !adaKolom(db, "ts_watch", "zona_konfirmasi_pada")) return 0;
  if (!adaKolom(db, "ts_watch", "zona_recorded_at")) return 0;   // migrasi 087 belum jalan
  // Penanda "sudah diproses" adalah `zona_recorded_at` (waktu tulis NYATA), BUKAN `quote_pada`: sejak quote yang
  // tidak ditemukan dibiarkan NULL, memakai quote_pada sebagai penanda akan mengulang baris yang sama selamanya.
  const rows = aman(() => db.prepare(
    "SELECT id, pada, kandidat_id, chain, ca, token_id, zona_lo, zona_hi, zona_tengah FROM ts_watch" +
    " WHERE zona_recorded_at IS NULL AND pada >= ? ORDER BY pada DESC LIMIT ?",
  ).all(now - 24 * 3600e3, batas) as BarisWatchTs[], []);
  let n = 0;
  for (const w of rows) {
    const k = aman(() => db.prepare("SELECT sentuh_pada, bukti_diterima, bukti_publikasi FROM ts_kandidat WHERE id = ?").get(w.kandidat_id) as
      { sentuh_pada: number | null; bukti_diterima: number | null; bukti_publikasi: number | null } | undefined, undefined);
    let tsDibuat: number | null = null, tsKonfirmasi: number | null = null, tsBukti: number[] = [], quotePada: number | null = null;
    if (w.token_id !== null && w.zona_tengah !== null && w.zona_tengah > 0) {
      const s = bacaJalur(db, w.token_id, w.pada - BAR_JAM * 3600e3, w.pada);
      if (s.length >= 16) {
        const vol = vol5m(s);
        const bar: BarHarga[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, vol: vol[i] }));
        const tape = bacaTape(db, w.chain, w.ca, w.pada - BAR_JAM * 3600e3, w.pada);
        const sup = deteksiSupport(bar, tape, w.pada);
        quotePada = sup.tsQuote;
        const z = zonaPadan(sup.zona, w.zona_tengah);
        if (z) { tsDibuat = z.tsDibuat; tsKonfirmasi = z.tsKonfirmasi; tsBukti = z.tsBukti; }
      }
    }
    // QUOTE TIDAK DITEMUKAN ⇒ `quote_pada` TETAP NULL. Sebelum 18 Sep di sini ada COALESCE(quotePada, w.pada),
    // yang diam-diam mengubah "tidak ada quote" menjadi "quote terverifikasi pada waktu keputusan" — latensi
    // quote_at − trigger_at lalu terbaca 0 dan `fill` terlihat sah. Alasannya ditulis, bukan disembunyikan.
    const quoteAlasan = quotePada !== null ? null
      : w.token_id === null ? "token_id tidak dikenal — jalur harga tidak bisa dibaca"
        : w.zona_tengah === null || !(w.zona_tengah > 0) ? "zona_tengah tidak tersimpan"
          : "tidak ada quote pool/snapshot ≤ waktu keputusan (bar < 16 atau zona tidak padan)";
    db.prepare(
      "UPDATE ts_watch SET zona_dibuat_pada = ?, zona_konfirmasi_pada = ?, zona_bukti_ts = ?, pemicu_pada = ?," +
      " alert_dilihat_pada = ?, quote_pada = ?, quote_alasan = ?, zona_recorded_at = ? WHERE id = ?",
    ).run(tsDibuat, tsKonfirmasi, JSON.stringify(tsBukti.slice(0, 24)), k?.sentuh_pada ?? null,
      k?.bukti_diterima ?? null, quotePada, quoteAlasan, now, w.id);
    n++;
  }
  return n;
}

// ═══════════════════════════ 3. Snapshot bukti wallet untuk SEMUA kandidat ═══════════════════════════

interface BarisKandidatTs {
  id: number; pada: number; keputusan_pada: number; state_pada: number; chain: string; ca: string; token_id: number | null;
  symbol: string | null; state: string; alasan: string | null; harga_awal: number | null;
  horizon_jam: number; versi_aturan: string; kartu: number; tesis_status: string;
  bukti_diterima: number | null; sentuh_pada: number | null; arus_cakupan: string | null;
}

/**
 * Tulis bukti wallet as-of untuk SETIAP kandidat aktif yang belum punya (SEBELUM hasil diketahui), lalu salin
 * ringkasannya ke `ts_entry.bukti_wallet_json` supaya analisis bisa menyatu tanpa join tambahan.
 */
export function simpanBuktiWallet(db: Database.Database = getDb(), now = Date.now(), batas = 25): number {
  if (!adaTabel(db, "ts_kandidat") || !adaTabel(db, "ts_wallet_bukti")) return 0;
  const adaProvenance = adaKolom(db, "ts_wallet_bukti", "recorded_at");
  const rows = aman(() => db.prepare(
    "SELECT * FROM ts_kandidat WHERE pada >= ? AND NOT EXISTS (SELECT 1 FROM ts_wallet_bukti b WHERE b.kandidat_id = ts_kandidat.id)" +
    " ORDER BY pada DESC LIMIT ?",
  ).all(now - 3 * 86400e3, batas) as BarisKandidatTs[], []);
  let n = 0;
  for (const k of rows) {
    if (k.token_id === null) continue;
    const tsKeputusan = k.keputusan_pada || k.pada;
    const b = buktiWalletAsOf(k.token_id, tsKeputusan);
    // TIGA WAKTU YANG BERBEDA, jangan pernah disatukan (kritik Astra 18 Sep):
    //   • `pada`/`event_at`      = ts KEPUTUSAN yang dirujuk bukti (as-of);
    //   • `recorded_at`          = kapan baris ini BENAR-BENAR ditulis — job ini berjalan sampai 3 hari
    //                              sesudahnya, jadi recorded_at ≫ event_at adalah hal yang normal DAN PENTING;
    //   • `source_available_at`  = paling awal sumbernya terbaca sistem kita (bukti_diterima alert), null bila
    //                              tidak diketahui — TIDAK boleh diganti waktu keputusan.
    // `reconstruction = 1` selalu, karena job susulan TIDAK membuktikan bukti itu tersedia sebelum keputusan.
    // Kohort PROSPEKTIF yang memakai wallet DI DALAM keputusan wajib memanggil `buktiWalletAsOf()` pada saat
    // keputusan dan menyimpan hasilnya dengan reconstruction = 0 — lihat `snapshotBuktiSaatKeputusan()`.
    const sumber = `${b.sumber}${b.analisisSekarang ? " (ANALISIS SEKARANG — bukan bukti kausal)" : ""}` +
      " · REKONSTRUKSI as-of oleh job susulan";
    aman(() => (adaProvenance
      ? db.prepare(
        `INSERT OR IGNORE INTO ts_wallet_bukti (pada, kandidat_id, token_id, chain, ca, reputasi, dukungan_aktif,
           retensi, independen, unknown, sumber, todo, versi_aturan, recorded_at, event_at, source_available_at, reconstruction)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(tsKeputusan, k.id, k.token_id, k.chain, k.ca, b.reputasi, b.dukunganAktif, b.retensi, b.independen,
        b.unknown, sumber, b.todo.length ? JSON.stringify(b.todo) : null, k.versi_aturan,
        now, tsKeputusan, k.bukti_diterima ?? null)
      : db.prepare(
        `INSERT OR IGNORE INTO ts_wallet_bukti (pada, kandidat_id, token_id, chain, ca, reputasi, dukungan_aktif,
           retensi, independen, unknown, sumber, todo, versi_aturan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(tsKeputusan, k.id, k.token_id, k.chain, k.ca, b.reputasi, b.dukunganAktif, b.retensi, b.independen,
        b.unknown, sumber, b.todo.length ? JSON.stringify(b.todo) : null, k.versi_aturan)), undefined);
    if (adaKolom(db, "ts_entry", "bukti_wallet_json")) {
      aman(() => db.prepare("UPDATE ts_entry SET bukti_wallet_json = ?, bukti_wallet_pada = ? WHERE kandidat_id = ? AND bukti_wallet_json IS NULL")
        .run(JSON.stringify(b), tsKeputusan, k.id), undefined);
    }
    n++;
  }
  return n;
}

/**
 * SNAPSHOT PROSPEKTIF — dipanggil DI DALAM alur keputusan, pada saat keputusan itu dibuat, sehingga barisnya
 * bukan rekonstruksi: `recorded_at ≈ event_at` dan `reconstruction = 0`. Kohort prospektif yang memakai wallet
 * SEBAGAI BAGIAN dari keputusan wajib memakai fungsi ini, bukan menunggu job `simpanBuktiWallet()`.
 *
 * `sourceAvailableAt` = paling awal sumbernya terbaca sistem kita (mis. `bukti_diterima` alert). null bila tidak
 * diketahui — TIDAK PERNAH diganti waktu keputusan.
 */
export function snapshotBuktiSaatKeputusan(
  arg: { kandidatId: number; tokenId: number; chain: string; ca: string; versiAturan: string; sourceAvailableAt?: number | null },
  tsKeputusan: number = Date.now(),
  db: Database.Database = getDb(),
  now: number = Date.now(),
): BuktiWalletAsOf {
  const b = buktiWalletAsOf(arg.tokenId, tsKeputusan);
  if (adaTabel(db, "ts_wallet_bukti") && adaKolom(db, "ts_wallet_bukti", "recorded_at")) {
    aman(() => db.prepare(
      `INSERT OR IGNORE INTO ts_wallet_bukti (pada, kandidat_id, token_id, chain, ca, reputasi, dukungan_aktif,
         retensi, independen, unknown, sumber, todo, versi_aturan, recorded_at, event_at, source_available_at, reconstruction)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    ).run(tsKeputusan, arg.kandidatId, arg.tokenId, arg.chain, arg.ca, b.reputasi, b.dukunganAktif, b.retensi,
      b.independen, b.unknown, `${b.sumber} · SNAPSHOT SAAT KEPUTUSAN`,
      b.todo.length ? JSON.stringify(b.todo) : null, arg.versiAturan, now, tsKeputusan,
      arg.sourceAvailableAt ?? null), undefined);
  }
  return b;
}

// ═══════════════════════════ 4. Kandidat TS ke shadow ledger ═══════════════════════════

/**
 * Catat kandidat TS ke `observasi_ledger` dengan entry/exit/biaya yang SAMA seperti SW/AB/MP, supaya kandidat
 * antarvarian benar-benar bisa dibandingkan. Kartu yang dikirim TS ditandai lewat `ts_kandidat.kartu`.
 */
export function rekamObservasiTs(db: Database.Database = getDb(), now = Date.now(), batas = 40): number {
  if (!adaTabel(db, "ts_kandidat")) return 0;
  const rows = aman(() => db.prepare(
    "SELECT * FROM ts_kandidat WHERE state_pada >= ? ORDER BY state_pada DESC LIMIT ?",
  ).all(now - 6 * 3600e3, batas) as BarisKandidatTs[], []);
  let n = 0;
  for (const k of rows) {
    const w = aman(() => db.prepare("SELECT * FROM ts_watch WHERE kandidat_id = ? ORDER BY pada DESC, id DESC LIMIT 1").get(k.id) as
      { pada: number; harga_saat: number | null; zona_lo: number | null; invalidasi_harga: number | null; tp1_harga: number | null; tp2_harga: number | null; quote_pada: number | null } | undefined, undefined);
    const posisi = !!aman(() => db.prepare("SELECT 1 FROM ts_entry WHERE kandidat_id = ? AND virtual = 0 AND status IN ('masuk','keluar') LIMIT 1").get(k.id), undefined);
    const harga = w?.harga_saat ?? k.harga_awal ?? null;
    const missing: string[] = [];
    const hilang: Array<"harga" | "tape" | "ca"> = [];
    if (!(harga !== null && harga > 0)) hilang.push("harga");
    if (!k.arus_cakupan || /tanpa umpan|UNKNOWN/i.test(k.arus_cakupan)) { hilang.push("tape"); missing.push("arus bin (flow) UNKNOWN"); }
    if (k.state === "UNKNOWN_DATA") missing.push(k.alasan ?? "UNKNOWN_DATA");
    const status = posisi ? "lulus" : k.state === "BATAL" || k.state === "TAK_TERSENTUH" ? "ditolak" : "observasi";
    const obsId = catatObservasi({
      varian: "TS", aturan: "TS", pada: k.state_pada ?? k.pada,
      chain: k.chain, ca: k.ca, tokenId: k.token_id, symbol: k.symbol,
      status, missingRequired: missing, hilang, alasan: k.alasan ?? k.state,
      observedScore: null, observedMax: null, coverage: null,
      entryHarga: harga, entrySumber: "ts_watch.harga_saat (snapshot saat zona disimpan)",
      quotePada: w?.quote_pada ?? w?.pada ?? null, pemicuPada: k.sentuh_pada ?? w?.pada ?? null,
      alertDilihatPada: k.bukti_diterima,
      horizonJam: k.horizon_jam || HORIZON_BEKU.TS,
      invalidasiHarga: w?.invalidasi_harga ?? null, tp1Harga: w?.tp1_harga ?? null, tp2Harga: w?.tp2_harga ?? null,
      kartuDikirim: k.kartu > 0, posisiDibuka: posisi,
      catatan: `state ${k.state} · tesis ${k.tesis_status}`,
    }, db);
    // LABEL kualitas volume (VOLUME-1) — fitur yang DIUKUR, ditulis SESUDAH baris keputusan dibuat supaya
    // tidak pernah ikut menentukan `status`/`fill`. Gagal diam-diam bila migrasi 083 belum jalan.
    if (obsId !== null) {
      catatVolumeObservasi(db, obsId, aman(() => kualitasVolumeToken(db, k.chain, k.ca), null));
      n++;
    }
  }
  return n;
}

// ═══════════════════════════ 5. Studi pendamping: dengan / tanpa konfirmasi cohort ═══════════════════════════

export interface LenganKohort {
  nama: string; n: number; fill: number; noFill: number; unpriced: number;
  selesai: number; pending: number; netUsd: number | null; menang: number;
  maeMedianPct: number | null; mfeMedianPct: number | null;
}
export interface StudiKohort {
  versi: string; ada: boolean; catatan: string;
  dengan: LenganKohort; tanpa: LenganKohort; takDiketahui: LenganKohort;
}

const kosongLengan = (nama: string): LenganKohort => ({
  nama, n: 0, fill: 0, noFill: 0, unpriced: 0, selesai: 0, pending: 0, netUsd: null, menang: 0,
  maeMedianPct: null, mfeMedianPct: null,
});
const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * LENGAN ANALITIK (bukan lengan aktif baru). Kandidat, entry reference, exit (SHADOW-EXIT-1) dan biaya SAMA
 * PERSIS — satu-satunya yang berbeda adalah pembelahannya: apakah pada saat keputusan ada KONFIRMASI COHORT
 * (dukungan aktif terukur DAN retensi bought/added). Bukti wallet yang belum terukur masuk lengan ketiga
 * (takDiketahui), tidak dipaksa menjadi "tanpa".
 */
export function studiKohortTs(db: Database.Database = getDb(), now = Date.now(), hari = 14): StudiKohort {
  const out: StudiKohort = {
    versi: VERSI_STUDI_KOHORT, ada: false,
    catatan: "kandidat/entry/exit/biaya identik; hanya pembelahan bukti wallet as-of yang berbeda",
    dengan: kosongLengan("ada konfirmasi cohort"), tanpa: kosongLengan("tanpa konfirmasi cohort"),
    takDiketahui: kosongLengan("bukti wallet UNKNOWN"),
  };
  if (!adaTabel(db, "observasi_ledger") || !adaTabel(db, "ts_wallet_bukti")) return out;
  const rows = aman(() => db.prepare(
    "SELECT chain, ca, pada, fill, maturity, net_usd, mae_pct, mfe_pct FROM observasi_ledger" +
    " WHERE varian = 'TS' AND pada >= ? ORDER BY pada",
  ).all(now - hari * 86400e3) as Array<{ chain: string; ca: string; pada: number; fill: string; maturity: string; net_usd: number | null; mae_pct: number | null; mfe_pct: number | null }>, []);
  if (!rows.length) return out;
  const adaRek = adaKolom(db, "ts_wallet_bukti", "reconstruction");
  const bukti = aman(() => db.prepare(
    `SELECT chain, ca, pada, dukungan_aktif, retensi, ${adaRek ? "reconstruction" : "1 AS reconstruction"} FROM ts_wallet_bukti ORDER BY pada`,
  ).all() as Array<{ chain: string; ca: string; pada: number; dukungan_aktif: number | null; retensi: string; reconstruction: number }>, []);
  // Berapa banyak bukti yang dipakai studi ini hanya REKONSTRUKSI as-of (ditulis job susulan). Angka ini masuk
  // catatan supaya hasil studi tidak pernah dibaca seolah buktinya terbukti tersedia sebelum keputusan.
  const nRekon = bukti.filter((b) => b.reconstruction === 1).length;
  const peta = new Map<string, Array<{ pada: number; dukungan: number | null; retensi: string }>>();
  for (const b of bukti) {
    const k = `${b.chain}|${b.ca.toLowerCase()}`;
    let daftar = peta.get(k);
    if (!daftar) { daftar = []; peta.set(k, daftar); }
    daftar.push({ pada: b.pada, dukungan: b.dukungan_aktif, retensi: b.retensi });
  }
  const mae: Record<string, number[]> = { dengan: [], tanpa: [], takDiketahui: [] };
  const mfe: Record<string, number[]> = { dengan: [], tanpa: [], takDiketahui: [] };
  for (const r of rows) {
    const daftar = peta.get(`${r.chain}|${r.ca.toLowerCase()}`) ?? [];
    // AS-OF: hanya bukti yang sudah ada PADA atau SEBELUM keputusan.
    let b: { pada: number; dukungan: number | null; retensi: string } | null = null;
    for (const x of daftar) if (x.pada <= r.pada) b = x;
    const kunci = b === null || b.dukungan === null ? "takDiketahui"
      : b.retensi === "bought" || b.retensi === "added" ? "dengan" : "tanpa";
    const l = out[kunci as "dengan" | "tanpa" | "takDiketahui"];
    l.n++;
    if (r.fill === "fill") l.fill++; else if (r.fill === "no_fill") l.noFill++; else l.unpriced++;
    if (r.maturity === "selesai") { l.selesai++; if (r.net_usd !== null) { l.netUsd = (l.netUsd ?? 0) + r.net_usd; if (r.net_usd > 0) l.menang++; } }
    else if (r.maturity === "pending") l.pending++;
    if (r.mae_pct !== null) mae[kunci]!.push(r.mae_pct);
    if (r.mfe_pct !== null) mfe[kunci]!.push(r.mfe_pct);
  }
  for (const k of ["dengan", "tanpa", "takDiketahui"] as const) {
    out[k].maeMedianPct = median(mae[k]!);
    out[k].mfeMedianPct = median(mfe[k]!);
  }
  out.catatan += ` · ${nRekon}/${bukti.length} bukti adalah REKONSTRUKSI as-of (job susulan), bukan snapshot saat keputusan`;
  out.ada = true;
  return out;
}

export function teksStudiKohort(s: StudiKohort): string[] {
  if (!s.ada) return [`Studi pendamping ${s.versi}: belum ada kandidat TS di shadow ledger.`];
  const baris = (l: LenganKohort): string =>
    `  ${l.nama}: n ${l.n} · fill ${l.fill}/no_fill ${l.noFill}/unpriced ${l.unpriced} · selesai ${l.selesai} (menang ${l.menang})` +
    ` · net ${l.netUsd === null ? "—" : `${l.netUsd >= 0 ? "+" : "−"}$${Math.abs(l.netUsd).toFixed(2)}`}` +
    ` · MAE/MFE median ${l.maeMedianPct?.toFixed(1) ?? "—"} % / ${l.mfeMedianPct?.toFixed(1) ?? "—"} %`;
  return [
    `Studi pendamping ${s.versi} (LENGAN ANALITIK, bukan lengan aktif): ${s.catatan}`,
    baris(s.dengan), baris(s.tanpa), baris(s.takDiketahui),
    `  MAE/MFE diagnostik saja. Lengan "bukti wallet UNKNOWN" sengaja dipisah — unknown bukan "tanpa konfirmasi".`,
  ];
}

// ═══════════════════════════ 6. Job ═══════════════════════════

let sibuk = false;
/** Job: timestamp zona → bukti wallet as-of → shadow ledger kandidat TS. Hanya DB, tanpa jaringan. */
export async function tsBuktiTick(): Promise<void> {
  if (sibuk) return;
  sibuk = true;
  try {
    const db = getDb();
    if (!adaTabel(db, "ts_kandidat")) return;
    const now = Date.now();
    const a = isiTimestampZona(db, now);
    const b = simpanBuktiWallet(db, now);
    const c = rekamObservasiTs(db, now);
    if (a || b) logger.info(`ts-bukti: ${a} baris watch diberi timestamp zona, ${b} snapshot bukti wallet as-of, ${c} kandidat ke shadow ledger`);
  } catch (err) {
    logger.warn({ err: String(err) }, "tsBuktiTick gagal");
  } finally {
    sibuk = false;
  }
}
