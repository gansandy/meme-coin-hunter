// ============================================================================
// SHADOW LEDGER SELURUH KANDIDAT OBSERVASI (18 Sep 2026). Tabel: migrasi 080 `observasi_ledger`.
//
// Perintah Astra (`astra/jawaban/20260917-pdf-fidelity-profit.md` §3 & §"Eksperimen berikutnya"):
//   "catat SEMUA kandidat observasi yang memenuhi definisi beku ke shadow ledger terpisah. Itu mengukur BIAYA
//    DIAM. Shadow bukan bukti fill: missing quote/depth/route → return TAK TERUKUR, bukan transaksi gratis.
//    Tetapkan entry reference, latency, ukuran, exit/horizon, fee dan aturan no-fill SEBELUM outcome. Jangan
//    menghapus token mati atau missing. Kartu yang dikirim hanyalah SUBSET ledger; kuota 4/jam mengendalikan
//    spam, bukan bias rekomendasi."
//
// Yang DIJAMIN modul ini:
//   1. Satu baris per kandidat per ember dedup — termasuk kandidat yang TIDAK dikirim sebagai kartu
//      (`kartu_dikirim = 0`) dan yang ditolak di gerbang pemicu (`status = 'ditolak'`).
//   2. Seluruh parameter keputusan (entry reference, latensi, ukuran, exit/horizon, fee, aturan no-fill,
//      versi aturan) ditulis PADA SAAT KEPUTUSAN. Kolom hasil hanya diisi job pematangan.
//   3. `fill` / `no_fill` / `unpriced` dipisah. Tanpa harga acuan → `unpriced`: net TIDAK PERNAH dihitung,
//      bukan "return nol" dan bukan "transaksi gratis".
//   4. `maturity` pending sampai horizon benar-benar lewat (censoring), jadi jendela yang belum lengkap tidak
//      terbaca sebagai kalah. MAE/MFE DIAGNOSTIK saja — bukan return yang bisa direalisasikan.
//   5. Baris tidak pernah dihapus: token mati/rug/hilang harga tetap tinggal sebagai bukti kehilangan.
//   6. Rekening shadow TIDAK mengambil modal rekening live/paper mana pun (ukuran hipotetis sendiri).
//
// EXIT BEKU shadow (ditulis di muka, SAMA untuk semua varian supaya kandidat benar-benar bisa dibandingkan —
// "kandidat, entry, exit, biaya dan batas modal yang sama"):
//   SHADOW-EXIT-1 — masuk pada harga acuan; keluar pertama yang terjadi di antara
//     (a) 2 bacaan berturut di bawah invalidasi (struktural varian bila ada, kalau tidak entry − 25 %) → jual semua;
//     (b) TP1 = entry + 30 % tersentuh → jual 50 %, sisa trailing 25 % dari puncak;
//     (c) horizon beku varian habis → jual sisa pada bacaan terakhir.
//   Biaya: fee+slip per sisi + biaya TETAP per tx, ditagih juga pada partial sell.
//   TP1/TP2 STRUKTURAL milik varian tetap disimpan di kolomnya sendiri sebagai referensi, tetapi TIDAK dipakai
//   mesin shadow — kalau dipakai, net antarvarian tidak lagi sebanding.
// Diuji: `src2/alat/uji-observasi-ledger.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { FEE_DEFAULT } from "../alat/lib-bt.js";
import { catatAturanVersi, teksAturanVersi, versiEfektif, type NamaAturan } from "../keputusan/aturanVersi.js";
// Sampling deterministik hidup di modul MURNI `dayPhase.ts` supaya satu definisi dipakai semua pemakainya.
import { ikutSampling } from "../keputusan/dayPhase.js";
import { logger } from "../util/logger.js";

// "BG" = shadow GERBANG BUNDLE (BUNDLE-SKOR-1, 18 Sep 2026): setiap keputusan yang menyentuh bundle dicatat,
// baik yang dulu ditolak lalu kini lolos maupun yang tetap ditolak — lihat docs/riset/RANCANGAN-BUNDLE-SKOR.md.
// "WR" = lengan pembanding WALLET-ROI (PY-WALLET-ROI-2, 18 Sep 2026): kohort dari papan ROI (tanpa lantai win
// rate) — lihat docs/riset/RANCANGAN-WP-ROI.md. Lengan WP yang lama sengaja BELUM disambung ke ledger ini:
// WP dibekukan, dan menyambungkannya sekarang akan mengubah lengan yang sedang diukur.
// "BD" = varian alur MEMEBADI apa adanya (BD-2, 18 Sep 2026): gerbang fast → dip 50–80 % dari ATH as-of →
// support dua tahap +3 %/−3 %. Kandidat dengan gerbang WAJIB yang UNKNOWN dicatat berstatus `observasi`, tidak
// pernah `lulus` — lihat docs/riset/RANCANGAN-BD.md §2.
export type VarianObservasi = "SW" | "AB" | "MP" | "TS" | "BG" | "WR" | "BD";
export type StatusObservasi = "lulus" | "observasi" | "ditolak";
export type FillObservasi = "fill" | "no_fill" | "unpriced";
export type Maturity = "pending" | "selesai" | "tak_terukur";
/** Data mentah yang HILANG pada kandidat ini — dilaporkan, tidak disamarkan menjadi nol. */
export type Kehilangan = "harga" | "ca" | "tape" | "depth" | "holder";

export const VERSI_EXIT_SHADOW = "SHADOW-EXIT-1";
export const EXIT_ATURAN =
  "SHADOW-EXIT-1: masuk pada harga acuan; (a) 2 bacaan berturut < invalidasi (struktural varian, kalau tidak ada " +
  "entry − 25 %) → jual semua; (b) TP1 entry +30 % → jual 50 %, sisa trailing 25 % dari puncak; (c) horizon beku " +
  "varian habis → jual sisa. Fee+slip per sisi + biaya tetap per tx (juga pada partial sell).";
export const NO_FILL_ATURAN =
  "no_fill bila harga acuan lebih dari TTL 120 dtk jauhnya dari pemicu (basi maupun terlambat); unpriced bila " +
  "harga acuan tidak ada sama sekali. Keduanya TIDAK menghasilkan return — bukan transaksi gratis.";
/** Ukuran HIPOTETIS shadow (USD). Tidak mengambil kas rekening live/paper mana pun. */
export const UKURAN_SHADOW_USD = 8;
export const TTL_QUOTE_DTK = 120;
/** Ember dedup: satu baris per kandidat per varian per jendela ini. */
export const EMBER_JAM = 6;
const TRAILING_PCT = 25;
const TP1_PORSI = 0.5;
/** TP1 SERAGAM shadow (%) — bukan TP struktural varian, supaya net antarvarian sebanding. */
export const TP1_PCT = 30;
/** Invalidasi baku bila varian tidak punya invalidasi struktural (%). */
export const SL_BAKU_PCT = 25;
/**
 * Horizon BEKU per varian (jam), ditetapkan sebelum hasil. TS memakai horizon per JENIS narasi yang sudah
 * dibekukan di varian itu sendiri dan mengirimkannya lewat `horizonJam`.
 */
export const HORIZON_BEKU: Record<VarianObservasi, number> = { SW: 24, AB: 12, MP: 6, TS: 12, BG: 48, WR: 24, BD: 168 };

const adaTabel = (db: Database.Database, n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
/** DB lama (sebelum migrasi 082) tidak punya kolom bundle — jangan gagalkan seluruh baris karenanya. */
const kolomBundle = new WeakMap<Database.Database, boolean>();
const adaKolomBundle = (db: Database.Database): boolean => {
  const c = kolomBundle.get(db);
  if (c !== undefined) return c;
  const ada = aman(
    () => (db.prepare("PRAGMA table_info(observasi_ledger)").all() as Array<{ name: string }>).some((k) => k.name === "bundle_pct"),
    false,
  );
  kolomBundle.set(db, ada);
  return ada;
};
/** Kolom apa pun, dengan cache per (db, tabel.kolom) — DB lama tidak boleh menggagalkan seluruh baris. */
const kolomCache = new WeakMap<Database.Database, Map<string, boolean>>();
const adaKolom = (db: Database.Database, tabel: string, kolom: string): boolean => {
  let m = kolomCache.get(db);
  if (!m) { m = new Map(); kolomCache.set(db, m); }
  const k = `${tabel}.${kolom}`;
  const c = m.get(k);
  if (c !== undefined) return c;
  const ada = aman(() => (db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name: string }>).some((x) => x.name === kolom), false);
  m.set(k, ada);
  return ada;
};

/**
 * PROBABILITAS SAMPLING follow-up prospektif, DIBEKUKAN di sini (bukan disetel per pemanggil). 1 = semua
 * kandidat diikuti — ditolak maupun lolos, pada cadence & horizon yang SAMA. Kalau beban umpan memaksa turun,
 * turunkan angka ini SATU KALI sebagai versi baru dan biarkan baris lama membawa `sampling_p` lamanya; jangan
 * pernah memilih baris mana yang diikuti sesudah melihat outcome.
 */
export const FOLLOWUP_P = 1;
export { ikutSampling };

/**
 * CADENCE TINDAK LANJUT — paling cepat berapa lama sekali SATU token boleh dilayani lagi. Ini yang membuat
 * antrean berputar: token yang baru saja dipotret mundur ke belakang barisan, sehingga budget per tick dipakai
 * untuk token yang BELUM dapat giliran, bukan untuk token yang sama berulang kali.
 *
 * Kapasitas = (60 dtk / tick) × `maks` per tick × (CADENCE menit) token. Pada maks 60 & cadence 15 menit itu
 * 900 token per putaran; di atas itu antrean melar dan `n_telat` naik — ITU yang harus dibaca sebagai sinyal
 * kapasitas, bukan `sampling_diikuti = 1`.
 */
export const CADENCE_TINDAK_LANJUT_MENIT = 15;
/** Batas baris yang disinkronkan per tick — antrean harus BOUNDED, bukan "semua pending apa pun jumlahnya". */
const SINKRON_MAKS = 5_000;
export const KV_METRIK_ANTREAN = "tindak_lanjut_metrik";

/**
 * Pembukuan antrean, KUMULATIF sejak kolom ini ada. `coverage` SENGAJA tidak didefinisikan sebagai
 * `sampling_diikuti = 1` (itu hanya "dipilih masuk antrean"), melainkan sebagai pangsa token yang benar-benar
 * DILAYANI minimal sekali sebelum horizonnya habis.
 */
export interface MetrikAntrean {
  /** token × tick yang JATUH TEMPO (due) — permintaan yang masuk. */
  diminta: number;
  /** token × tick yang benar-benar dikembalikan ke kolektor dalam budget. */
  dilayani: number;
  /** dilayani lebih dari SATU cadence sesudah jatuh tempo — antrean sedang melar. */
  telat: number;
  /** horizon habis padahal token itu TIDAK PERNAH sekali pun dilayani — inilah starvation yang nyata. */
  gagal: number;
  /** token yang horizonnya habis SESUDAH pernah dilayani ≥ 1 kali. */
  selesai: number;
  /** panjang antrean saat metrik ini dibaca. */
  antre: number;
  pembaruanTerakhir: number;
}

const metrikKosong = (): MetrikAntrean =>
  ({ diminta: 0, dilayani: 0, telat: 0, gagal: 0, selesai: 0, antre: 0, pembaruanTerakhir: 0 });

// kv DIBACA/DITULIS pada `db` yang diberikan, bukan lewat getDb() global: uji integrasi memakai DB memori dan
// metriknya harus ikut ke situ, bukan bocor ke hunter.db produksi.
const kvJsonDb = <T>(db: Database.Database, key: string, jatuh: T): T => aman(() => {
  const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as T) : jatuh;
}, jatuh);
const kvJsonDbSet = (db: Database.Database, key: string, nilai: unknown): void => {
  aman(() => db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(nilai)), undefined);
};

export function metrikAntrean(db: Database.Database = getDb()): MetrikAntrean {
  const m = kvJsonDb(db, KV_METRIK_ANTREAN, metrikKosong());
  m.antre = aman(() => (db.prepare("SELECT COUNT(*) n FROM tindak_lanjut_antre").get() as { n: number }).n, 0);
  return m;
}

/** `coverage` yang benar: pangsa token yang PERNAH dilayani sebelum horizonnya habis. */
export const coverageTindakLanjut = (m: MetrikAntrean): number | null =>
  m.selesai + m.gagal > 0 ? m.selesai / (m.selesai + m.gagal) : null;

/**
 * TOKEN YANG MASIH HARUS DIIKUTI — kandidat shadow ledger yang horizonnya BELUM lewat, TERMASUK yang berstatus
 * `ditolak`. Inilah perbaikan langsung atas survivorship retro bundle: kolektor berhenti memotret token yang
 * sudah ditolak, sehingga 1.686 dari 1.891 token 'ditolak karena bundle' tidak pernah punya harga acuan.
 *
 * ANTREAN ADIL (18 Sep 2026, Astra `astra/jawaban/STATUS-20260918-2.md`). Versi lama:
 *   `SELECT DISTINCT token_id … ORDER BY horizon_habis LIMIT 60`
 * memilih 60 token yang SAMA setiap tick selama horizon mereka masih yang tercepat habis — token ke-61 dan
 * seterusnya tidak pernah dipotret sekali pun sampai kedaluwarsa. "P = 1" hanya berarti semuanya masuk
 * antrean, bukan semuanya diobservasi.
 *
 * Versi ini memakai `last_attempt`/`next_due` pada tabel `tindak_lanjut_antre` (migrasi 092):
 *   • dedup per token terjadi di KUNCI PRIMER, bukan di `DISTINCT` yang lalu dipotong `LIMIT`;
 *   • yang dilayani = yang JATUH TEMPO paling lama, lalu yang PALING LAMA tidak dilayani (cursor adil);
 *   • sesudah dilayani token diantre ulang pada `now + cadence` — mundur ke belakang barisan;
 *   • requested/served/late/failed dicatat supaya kapasitas TERUKUR, bukan diasumsikan.
 * DB yang belum menjalankan migrasi 092 jatuh ke perilaku lama supaya bot tetap hidup.
 */
export function daftarTokenTindakLanjut(db: Database.Database = getDb(), now = Date.now(), maks = 60): number[] {
  if (!adaTabel(db, "observasi_ledger")) return [];
  const budget = Math.max(0, Math.floor(maks));
  const pakaiSampling = adaKolom(db, "observasi_ledger", "sampling_diikuti");
  const pending = `SELECT token_id, MAX(horizon_habis) hh FROM observasi_ledger
      WHERE token_id IS NOT NULL AND maturity = 'pending' AND horizon_habis > ?
        ${pakaiSampling ? "AND sampling_diikuti = 1" : ""}
      GROUP BY token_id ORDER BY hh LIMIT ${SINKRON_MAKS}`;
  if (!adaTabel(db, "tindak_lanjut_antre")) {
    // Jalur mundur: tetap bounded, tetap dedup — tetapi TANPA keadilan. Hanya untuk DB pra-089.
    return aman(() => (db.prepare(pending).all(now) as Array<{ token_id: number }>).slice(0, budget).map((r) => r.token_id), []);
  }
  if (budget === 0) return [];
  const cadenceMs = CADENCE_TINDAK_LANJUT_MENIT * 60e3;
  const m = kvJsonDb(db, KV_METRIK_ANTREAN, metrikKosong());

  return aman(() => {
    const keluar: number[] = [];
    db.transaction(() => {
      // 1. SINKRON — kandidat pending yang belum ada di antrean masuk dengan `next_due = now` (langsung jatuh
      //    tempo), yang sudah ada hanya diperpanjang horizonnya. `next_due` token lama TIDAK direset: kalau
      //    direset tiap tick, token yang baru saja dilayani akan melompat ke depan lagi — starvation yang sama
      //    dengan bentuk berbeda.
      db.prepare(
        // `WHERE true` WAJIB: tanpa itu SQLite membaca `ON CONFLICT` sebagai kondisi JOIN terhadap subquery dan
        // melempar syntax error di `DO` — lihat sqlite.org/lang_upsert.html §"Parsing Ambiguity".
        `INSERT INTO tindak_lanjut_antre (token_id, pertama_pada, horizon_habis, next_due)
         SELECT token_id, ?, hh, ? FROM (${pending}) WHERE true
         ON CONFLICT(token_id) DO UPDATE SET horizon_habis = MAX(excluded.horizon_habis, tindak_lanjut_antre.horizon_habis)`,
      ).run(now, now, now);

      // 2. BERSIH-BERSIH — horizon habis: yang tidak pernah dilayani dihitung `gagal` (starvation nyata),
      //    yang pernah dilayani dihitung `selesai`. Barisnya dibuang dari antrean, angkanya TIDAK dibuang.
      const kadaluarsa = db.prepare("SELECT n_dilayani FROM tindak_lanjut_antre WHERE horizon_habis <= ?").all(now) as Array<{ n_dilayani: number }>;
      for (const k of kadaluarsa) { if (k.n_dilayani > 0) m.selesai++; else m.gagal++; }
      db.prepare("DELETE FROM tindak_lanjut_antre WHERE horizon_habis <= ?").run(now);

      // 3. PERMINTAAN — semua yang jatuh tempo dihitung `diminta`, termasuk yang tidak kebagian budget.
      const nDue = (db.prepare("SELECT COUNT(*) n FROM tindak_lanjut_antre WHERE next_due <= ?").get(now) as { n: number }).n;
      m.diminta += nDue;
      db.prepare("UPDATE tindak_lanjut_antre SET n_diminta = n_diminta + 1 WHERE next_due <= ?").run(now);

      // 4. CURSOR ADIL — jatuh tempo paling lama dulu; seri diputus oleh yang paling lama tidak dilayani
      //    (last_attempt NULL = belum pernah, jadi ia menang lebih dulu).
      const dipilih = db.prepare(
        `SELECT token_id, next_due FROM tindak_lanjut_antre WHERE next_due <= ?
          ORDER BY next_due ASC, COALESCE(last_attempt, 0) ASC, token_id ASC LIMIT ?`,
      ).all(now, budget) as Array<{ token_id: number; next_due: number }>;

      // 5. ANTRE ULANG sesudah percobaan — ini yang membuat token berikutnya kebagian tick berikutnya.
      const tandai = db.prepare(
        "UPDATE tindak_lanjut_antre SET last_attempt = ?, next_due = ?, n_dilayani = n_dilayani + 1, n_telat = n_telat + ? WHERE token_id = ?",
      );
      for (const d of dipilih) {
        const telat = now - d.next_due > cadenceMs ? 1 : 0;
        m.dilayani++; m.telat += telat;
        tandai.run(now, now + cadenceMs, telat, d.token_id);
        keluar.push(d.token_id);
      }
      m.antre = (db.prepare("SELECT COUNT(*) n FROM tindak_lanjut_antre").get() as { n: number }).n;
      m.pembaruanTerakhir = now;
    })();
    kvJsonDbSet(db, KV_METRIK_ANTREAN, m);
    return keluar;
  }, []);
}

const normCa = (chain: string, a: string): string => (a.startsWith("0x") ? a.toLowerCase() : chain === "solana" ? a : a.toLowerCase());
const feeChain = (chain: string) => FEE_DEFAULT[chain] ?? FEE_DEFAULT.solana!;

export interface MasukanObservasi {
  varian: VarianObservasi;
  /** Nama aturan beku yang mengatur kandidat ini (untuk `versi_aturan`). */
  aturan: NamaAturan;
  /** Nilai ambang yang BENAR-BENAR dipakai kode saat keputusan — dipakai mendeteksi drift versi. */
  nilaiAmbang?: Record<string, number | string | boolean>;
  pada: number;
  chain: string;
  ca: string | null;
  tokenId: number | null;
  symbol: string | null;
  status: StatusObservasi;
  /** Syarat WAJIB yang UNKNOWN (bukan nol, bukan gagal). */
  missingRequired: string[];
  hilang: Kehilangan[];
  alasan: string;
  observedScore: number | null;
  observedMax: number | null;
  /** 0–1. null = cakupan tidak terukur. */
  coverage: number | null;
  entryHarga: number | null;
  entrySumber: string | null;
  quotePada: number | null;
  pemicuPada: number | null;
  alertDilihatPada: number | null;
  horizonJam: number;
  invalidasiHarga: number | null;
  tp1Harga: number | null;
  tp2Harga: number | null;
  kartuDikirim: boolean;
  posisiDibuka: boolean;
  ukuranUsd?: number;
  catatan?: string;
  // ── shadow gerbang bundle (migrasi 082). Semuanya opsional: varian lain tidak mengisinya. ──
  /** Angka bundle SAAT keputusan (bukan yang sudah meluruh belakangan). */
  bundlePct?: number | null;
  /** Alasan penahan sebenarnya; null = kandidat tidak ditahan. */
  alasanTolak?: string | null;
  /** Apa yang aturan LAMA akan putuskan pada baris yang sama — inti hitungan shadow. */
  vonisLama?: "tolak" | "lolos" | null;
  bundleStruktural?: boolean;
}

/** Ember dedup (UTC) supaya satu kandidat tidak menghasilkan ratusan baris per jam. */
export const emberObservasi = (pada: number, jam = EMBER_JAM): number => Math.floor(pada / (jam * 3600e3)) * (jam * 3600e3);

/** Aturan fill yang DITETAPKAN SEBELUM hasil — dipisah dari perhitungan supaya bisa diuji sendiri. */
export function putuskanFill(m: Pick<MasukanObservasi, "entryHarga" | "quotePada" | "pemicuPada">): { fill: FillObservasi; alasan: string | null; latensiMs: number | null } {
  const latensi = m.quotePada !== null && m.pemicuPada !== null ? m.quotePada - m.pemicuPada : null;
  if (m.entryHarga === null || !(m.entryHarga > 0)) return { fill: "unpriced", alasan: "harga acuan tidak ada — return TIDAK TERUKUR", latensiMs: latensi };
  if (latensi !== null && Math.abs(latensi) > TTL_QUOTE_DTK * 1000) {
    const dtk = Math.round(Math.abs(latensi) / 1000);
    return {
      fill: "no_fill",
      alasan: latensi < 0 ? `harga acuan ${dtk} dtk LEBIH TUA dari pemicu (basi, TTL ${TTL_QUOTE_DTK} dtk)` : `quote ${dtk} dtk sesudah pemicu (TTL ${TTL_QUOTE_DTK} dtk)`,
      latensiMs: latensi,
    };
  }
  return { fill: "fill", alasan: null, latensiMs: latensi };
}

/**
 * Catat satu kandidat ke shadow ledger. Idempoten per (varian, chain, ca, ember): panggilan berikutnya dalam
 * ember yang sama TIDAK menimpa keputusan lama — hanya menaikkan `kartu_dikirim`/`posisi_dibuka` bila kartu
 * akhirnya jadi dikirim (kartu adalah SUBSET ledger, bukan penentu masuknya baris).
 * Mengembalikan id baris, atau null bila tabel belum ada / gagal (tidak pernah melempar ke pemanggil).
 */
export function catatObservasi(m: MasukanObservasi, dbIn?: Database.Database): number | null {
  return aman(() => {
    const db = dbIn ?? getDb();
    if (!adaTabel(db, "observasi_ledger")) return null;
    const ca = m.ca ? normCa(m.chain, m.ca) : "";
    const kunci = `${m.varian}|${m.chain}|${ca || `tokenId:${m.tokenId ?? "?"}`}|${emberObservasi(m.pada)}`;
    const lama = db.prepare("SELECT id, kartu_dikirim, posisi_dibuka FROM observasi_ledger WHERE kunci = ?").get(kunci) as
      { id: number; kartu_dikirim: number; posisi_dibuka: number } | undefined;
    if (lama) {
      if ((m.kartuDikirim && !lama.kartu_dikirim) || (m.posisiDibuka && !lama.posisi_dibuka)) {
        db.prepare("UPDATE observasi_ledger SET kartu_dikirim = MAX(kartu_dikirim, ?), posisi_dibuka = MAX(posisi_dibuka, ?) WHERE id = ?")
          .run(m.kartuDikirim ? 1 : 0, m.posisiDibuka ? 1 : 0, lama.id);
      }
      return lama.id;
    }
    const { fill, alasan: alasanFill, latensiMs } = putuskanFill(m);
    const f = feeChain(m.chain);
    // Kehilangan diturunkan otomatis dari bukti yang memang tidak ada — pemanggil tidak bisa lupa melaporkannya.
    const hilang = [...new Set<Kehilangan>([
      ...m.hilang,
      ...(m.ca ? [] : ["ca" as Kehilangan]),
      ...(m.entryHarga !== null && m.entryHarga > 0 ? [] : ["harga" as Kehilangan]),
    ])];
    const pakaiBundle = adaKolomBundle(db);
    // FOLLOW-UP PROSPEKTIF (migrasi 087): keputusan "kandidat ini diikuti" diambil SEKARANG, deterministik dari
    // hash identitasnya, dan berlaku SAMA untuk yang ditolak maupun yang lolos. Probabilitasnya disimpan agar
    // penyebutnya bisa dikoreksi. Tidak pernah dipilih sesudah outcome terlihat.
    const pakaiSampling = adaKolom(db, "observasi_ledger", "sampling_diikuti");
    const sampel = ikutSampling(m.chain, ca || String(m.tokenId ?? ""), FOLLOWUP_P);
    const r = db.prepare(
      `INSERT INTO observasi_ledger (kunci, pada, varian, chain, ca, token_id, symbol, versi_aturan, status,
         missing_required, hilang, alasan, observed_score, observed_max, coverage, entry_harga, entry_sumber,
         quote_pada, pemicu_pada, alert_dilihat_pada, latensi_ms, ukuran_usd, exit_aturan, horizon_jam,
         horizon_habis, invalidasi_harga, tp1_harga, tp2_harga, fee_pct, fee_tetap, no_fill_aturan, fill,
         no_fill_alasan, kartu_dikirim, posisi_dibuka, catatan${pakaiBundle ? ", bundle_pct, alasan_tolak, vonis_lama, bundle_struktural" : ""}${pakaiSampling ? ", sampling_p, sampling_diikuti" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${pakaiBundle ? ", ?, ?, ?, ?" : ""}${pakaiSampling ? ", ?, ?" : ""})`,
    ).run(
      kunci, m.pada, m.varian, m.chain, ca, m.tokenId, m.symbol, versiEfektif(m.aturan, m.nilaiAmbang), m.status,
      JSON.stringify(m.missingRequired), JSON.stringify(hilang), m.alasan.slice(0, 1000),
      m.observedScore, m.observedMax, m.coverage, m.entryHarga, m.entrySumber,
      m.quotePada, m.pemicuPada, m.alertDilihatPada, latensiMs, m.ukuranUsd ?? UKURAN_SHADOW_USD,
      EXIT_ATURAN, m.horizonJam, m.pada + m.horizonJam * 3600e3, m.invalidasiHarga, m.tp1Harga, m.tp2Harga,
      f.pct + f.slip, f.tetap, NO_FILL_ATURAN, fill, alasanFill, m.kartuDikirim ? 1 : 0, m.posisiDibuka ? 1 : 0,
      m.catatan ?? null,
      ...(pakaiBundle
        ? [m.bundlePct ?? null, m.alasanTolak ? m.alasanTolak.slice(0, 1000) : null, m.vonisLama ?? null, m.bundleStruktural ? 1 : 0]
        : []),
      ...(pakaiSampling ? [sampel.p, sampel.diikuti ? 1 : 0] : []),
    );
    return Number(r.lastInsertRowid);
  }, null);
}

// ═══════════════════════════ pematangan (hasil pada horizon BEKU) ═══════════════════════════

export interface BacaanShadow { ts: number; harga: number }
export interface HasilShadow {
  keluarPada: number | null; keluarHarga: number | null; keluarAlasan: string;
  netUsd: number | null; netPct: number | null;
  maePct: number | null; mfePct: number | null; nBacaan: number;
  selesai: boolean;
}

/**
 * Jalankan SHADOW-EXIT-1 atas deret bacaan sesudah entry. MURNI (tanpa DB) supaya bisa diuji sintetis.
 * `lengkap = true` berarti horizon SUDAH lewat; bila belum, hasilnya dilaporkan `selesai = false` (pending) dan
 * net-nya hanya mark-to-market sementara — bukan hasil final (censoring).
 */
export function jalankanExitShadow(
  chain: string, modal: number, masukHarga: number, deret: BacaanShadow[],
  o: { invalidasiHarga: number | null; horizonHabis: number; lengkap: boolean },
): HasilShadow {
  const kosong: HasilShadow = { keluarPada: null, keluarHarga: null, keluarAlasan: "belum ada bacaan sesudah keputusan", netUsd: null, netPct: null, maePct: null, mfePct: null, nBacaan: 0, selesai: false };
  if (!(masukHarga > 0) || !deret.length) return kosong;
  // TP1 & invalidasi SERAGAM (TP struktural varian sengaja tidak dipakai di sini — lihat kepala berkas).
  const tp1Harga = masukHarga * (1 + TP1_PCT / 100);
  const invalidasi = o.invalidasiHarga !== null && o.invalidasiHarga > 0 ? o.invalidasiHarga : masukHarga * (1 - SL_BAKU_PCT / 100);
  const f = feeChain(chain);
  const pct = f.pct + f.slip, tetap = f.tetap;
  const qty0 = (modal - modal * pct - tetap) / masukHarga;
  let kas = 0, sisa = 1, puncak = masukHarga, nBawah = 0, tp1 = false;
  let mae = 0, mfe = 0, keluarPada: number | null = null, keluarHarga: number | null = null;
  let alasan = o.lengkap ? "horizon habis" : "berjalan";
  const jual = (harga: number, porsi: number): void => {
    const p = Math.min(sisa, porsi);
    if (!(p > 0) || !(harga > 0)) return;
    kas += qty0 * p * harga * (1 - pct) - tetap;
    sisa -= p;
  };
  for (const b of deret) {
    if (!(b.harga > 0)) continue;
    const gerak = (b.harga / masukHarga - 1) * 100;
    mae = Math.min(mae, gerak); mfe = Math.max(mfe, gerak);
    if (b.harga > puncak) puncak = b.harga;
    if (keluarPada !== null) continue;                       // sudah keluar: sisa bacaan hanya untuk MAE/MFE
    if (b.harga < invalidasi) nBawah++; else nBawah = 0;
    if (nBawah >= 2) { jual(b.harga, 1); keluarPada = b.ts; keluarHarga = b.harga; alasan = `invalidasi: 2 bacaan di bawah ${invalidasi.toPrecision(4)}`; continue; }
    if (b.ts >= o.horizonHabis) { jual(b.harga, 1); keluarPada = b.ts; keluarHarga = b.harga; alasan = "horizon beku habis"; continue; }
    if (!tp1 && b.harga >= tp1Harga) { jual(Math.min(tp1Harga, b.harga), TP1_PORSI); tp1 = true; continue; }
    if (tp1 && b.harga <= puncak * (1 - TRAILING_PCT / 100)) { jual(b.harga, 1); keluarPada = b.ts; keluarHarga = b.harga; alasan = `trailing ${TRAILING_PCT} % dari puncak`; continue; }
  }
  const akhir = deret[deret.length - 1]!;
  const selesai = keluarPada !== null || o.lengkap;
  if (keluarPada === null && sisa > 0) {
    // horizon lewat tanpa pemicu → tutup pada bacaan terakhir; belum lewat → mark-to-market (pending)
    jual(akhir.harga, 1);
    keluarPada = o.lengkap ? akhir.ts : null;
    keluarHarga = akhir.harga;
    if (!o.lengkap) alasan = "berjalan (mark-to-market, BUKAN hasil final)";
  }
  const net = kas - modal;
  return {
    keluarPada, keluarHarga, keluarAlasan: alasan,
    netUsd: net, netPct: (net / modal) * 100,
    maePct: mae, mfePct: mfe, nBacaan: deret.length, selesai,
  };
}

interface BarisMatang {
  id: number; pada: number; chain: string; token_id: number | null; fill: string;
  entry_harga: number | null; invalidasi_harga: number | null; tp1_harga: number | null;
  horizon_habis: number; ukuran_usd: number;
}

/**
 * Isi kolom hasil untuk baris yang belum matang. Baris `unpriced`/`no_fill` ditandai `tak_terukur` SEKALI dan
 * tidak pernah diberi net (tidak ada transaksi gratis). Baris tanpa snapshot tetap `pending`, bukan "kalah".
 */
export function matangkanObservasi(db: Database.Database = getDb(), now = Date.now(), batas = 300): { dinilai: number; selesai: number } {
  const out = { dinilai: 0, selesai: 0 };
  if (!adaTabel(db, "observasi_ledger")) return out;
  const rows = db.prepare(
    "SELECT id, pada, chain, token_id, fill, entry_harga, invalidasi_harga, tp1_harga, horizon_habis, ukuran_usd" +
    " FROM observasi_ledger WHERE maturity = 'pending' ORDER BY horizon_habis LIMIT ?",
  ).all(batas) as BarisMatang[];
  for (const r of rows) {
    out.dinilai++;
    if (r.fill !== "fill" || r.entry_harga === null || !(r.entry_harga > 0)) {
      db.prepare("UPDATE observasi_ledger SET maturity = 'tak_terukur', keluar_alasan = ?, dinilai_pada = ? WHERE id = ?")
        .run(r.fill === "unpriced" ? "unpriced: tidak ada harga acuan" : "no_fill: quote lewat TTL", now, r.id);
      continue;
    }
    if (r.token_id === null) {
      if (now >= r.horizon_habis) {
        db.prepare("UPDATE observasi_ledger SET maturity = 'tak_terukur', keluar_alasan = ?, dinilai_pada = ? WHERE id = ?")
          .run("token_id tidak dikenal — jalur harga tidak bisa dibaca", now, r.id);
      }
      continue;
    }
    const sampai = Math.min(now, r.horizon_habis + 5 * 60e3);
    const s = aman(() => db.prepare(
      "SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd > 0 ORDER BY ts",
    ).all(r.token_id, r.pada, sampai) as Array<{ ts: number; p: number }>, []);
    const lengkap = now >= r.horizon_habis;
    if (!s.length) {
      if (lengkap) {
        db.prepare("UPDATE observasi_ledger SET maturity = 'tak_terukur', keluar_alasan = ?, n_bacaan = 0, dinilai_pada = ? WHERE id = ?")
          .run("tidak ada snapshot sepanjang horizon (token mati / kolektor berhenti) — hasil TIDAK TERUKUR", now, r.id);
      }
      continue;
    }
    const h = jalankanExitShadow(r.chain, r.ukuran_usd, r.entry_harga, s.map((x) => ({ ts: x.ts, harga: x.p })), {
      invalidasiHarga: r.invalidasi_harga, horizonHabis: r.horizon_habis, lengkap,
    });
    if (!h.selesai) {
      // masih berjalan: hanya MAE/MFE diagnostik yang disimpan; net final TIDAK ditulis (censoring).
      db.prepare("UPDATE observasi_ledger SET mae_pct = ?, mfe_pct = ?, n_bacaan = ?, dinilai_pada = ? WHERE id = ?")
        .run(h.maePct, h.mfePct, h.nBacaan, now, r.id);
      continue;
    }
    db.prepare(
      "UPDATE observasi_ledger SET maturity = 'selesai', keluar_pada = ?, keluar_harga = ?, keluar_alasan = ?," +
      " net_usd = ?, net_pct = ?, mae_pct = ?, mfe_pct = ?, n_bacaan = ?, dinilai_pada = ? WHERE id = ?",
    ).run(h.keluarPada, h.keluarHarga, h.keluarAlasan, h.netUsd, h.netPct, h.maePct, h.mfePct, h.nBacaan, now, r.id);
    out.selesai++;
  }
  return out;
}

// ═══════════════════════════ rapor /observasi ═══════════════════════════

export interface BarisRapor {
  varian: string; lulus: number; observasi: number; ditolak: number;
  kandidatUnik: number; total: number;
  /**
   * DUA PENYEBUT YANG BERBEDA (perintah Astra 18 Sep — "pisahkan penyebut coverage dari penyebut return yang
   * sungguh terukur; missing tidak boleh dibuang, dihitung kalah, atau diam-diam dianggap zero return"):
   *   • `penyebutCoverage` = SEMUA kandidat yang tersaring (screened), termasuk ditolak/no-fill/missing/pending;
   *   • `penyebutTerukur`  = baris yang benar-benar punya return terukur (selesai DAN net_usd bukan null).
   * Membagi menang dengan `penyebutCoverage` berarti menghitung missing sebagai kalah; membagi coverage dengan
   * `penyebutTerukur` berarti membuang biaya kehilangan data. Keduanya salah, karena itu keduanya disimpan.
   */
  penyebutCoverage: number;
  penyebutTerukur: number;
  /** `missing` = definisi tidak bisa DIUKUR (bukan penolakan, bukan return nol). */
  missing: number;
  fill: number; noFill: number; unpriced: number;
  selesai: number; pending: number; takTerukur: number;
  netUsd: number | null; menang: number;
  diamNaik: number; diamNetUsd: number;
}
export interface RaporObservasi {
  ada: boolean;
  baris: BarisRapor[];
  total: BarisRapor;
  hilang: { harga: number; ca: number; tape: number; depth: number; holder: number };
  missingTeratas: Array<{ syarat: string; n: number }>;
  aturan: string[];
  mulaiIso: string | null;
}

const KOSONG_BARIS = (varian: string): BarisRapor => ({
  varian, lulus: 0, observasi: 0, ditolak: 0, kandidatUnik: 0, total: 0,
  penyebutCoverage: 0, penyebutTerukur: 0, missing: 0,
  fill: 0, noFill: 0, unpriced: 0, selesai: 0, pending: 0, takTerukur: 0,
  netUsd: null, menang: 0, diamNaik: 0, diamNetUsd: 0,
});

interface BarisLedgerRow {
  varian: string; chain: string; ca: string; status: string; fill: string; maturity: string;
  net_usd: number | null; mfe_pct: number | null; kartu_dikirim: number; missing_required: string; hilang: string; pada: number;
}

export function raporObservasi(db: Database.Database = getDb(), now = Date.now(), hari = 14): RaporObservasi {
  const kosong: RaporObservasi = { ada: false, baris: [], total: KOSONG_BARIS("SEMUA"), hilang: { harga: 0, ca: 0, tape: 0, depth: 0, holder: 0 }, missingTeratas: [], aturan: teksAturanVersi(), mulaiIso: null };
  if (!adaTabel(db, "observasi_ledger")) return kosong;
  const rows = aman(() => db.prepare(
    "SELECT varian, chain, ca, status, fill, maturity, net_usd, mfe_pct, kartu_dikirim, missing_required, hilang, pada" +
    " FROM observasi_ledger WHERE pada >= ? ORDER BY pada",
  ).all(now - hari * 86400e3) as BarisLedgerRow[], []);
  if (!rows.length) return kosong;
  const unik = new Map<string, Set<string>>();
  const perVarian = new Map<string, BarisRapor>();
  const hilang = { harga: 0, ca: 0, tape: 0, depth: 0, holder: 0 };
  const missing = new Map<string, number>();
  const semuaUnik = new Set<string>();
  const total = KOSONG_BARIS("SEMUA");
  const tambah = (b: BarisRapor, r: BarisLedgerRow): void => {
    b.total++;
    b.penyebutCoverage++;                                   // tiap kandidat tersaring masuk penyebut COVERAGE
    if (r.missing_required !== "[]" && r.missing_required.length > 2) b.missing++;
    if (r.status === "lulus") b.lulus++; else if (r.status === "observasi") b.observasi++; else b.ditolak++;
    if (r.fill === "fill") b.fill++; else if (r.fill === "no_fill") b.noFill++; else b.unpriced++;
    if (r.maturity === "selesai") b.selesai++; else if (r.maturity === "pending") b.pending++; else b.takTerukur++;
    if (r.maturity === "selesai" && r.net_usd !== null) {
      b.penyebutTerukur++;                                  // HANYA ini yang boleh menjadi penyebut RETURN
      b.netUsd = (b.netUsd ?? 0) + r.net_usd;
      if (r.net_usd > 0) b.menang++;
      // BIAYA DIAM: kandidat yang TIDAK dikirim sebagai kartu tetapi hasilnya positif pada horizon beku.
      if (!r.kartu_dikirim && r.net_usd > 0) { b.diamNaik++; b.diamNetUsd += r.net_usd; }
    }
  };
  for (const r of rows) {
    const b = perVarian.get(r.varian) ?? KOSONG_BARIS(r.varian);
    perVarian.set(r.varian, b);
    tambah(b, r); tambah(total, r);
    const k = `${r.chain}|${r.ca}`;
    let set = unik.get(r.varian);
    if (!set) { set = new Set<string>(); unik.set(r.varian, set); }
    set.add(k);
    semuaUnik.add(k);
    for (const h of aman(() => JSON.parse(r.hilang) as string[], [])) {
      if (h === "harga") hilang.harga++; else if (h === "ca") hilang.ca++; else if (h === "tape") hilang.tape++;
      else if (h === "depth") hilang.depth++; else if (h === "holder") hilang.holder++;
    }
    for (const m of aman(() => JSON.parse(r.missing_required) as string[], [])) missing.set(m, (missing.get(m) ?? 0) + 1);
  }
  for (const [v, b] of perVarian) b.kandidatUnik = unik.get(v)?.size ?? 0;
  total.kandidatUnik = semuaUnik.size;
  return {
    ada: true,
    baris: [...perVarian.values()].sort((a, b) => b.total - a.total),
    total, hilang,
    missingTeratas: [...missing.entries()].map(([syarat, n]) => ({ syarat, n })).sort((a, b) => b.n - a.n).slice(0, 6),
    aturan: teksAturanVersi(),
    mulaiIso: new Date(rows[0]!.pada).toISOString().slice(0, 16).replace("T", " "),
  };
}

// ═══════════════════════════ shadow gerbang bundle (BUNDLE-SKOR-1) ═══════════════════════════

export interface BarisShadowBundle {
  kelompok: string; n: number; selesai: number; pending: number; takTerukur: number;
  menang: number; netUsd: number | null; naik2x: number; rug: number; struktural: number;
  bundleMedian: number | null;
  /** penyebut COVERAGE = semua kandidat kelompok ini (= `n`); dipisah supaya tidak tertukar dengan yang di bawah. */
  penyebutCoverage: number;
  /** penyebut RETURN TERUKUR = baris selesai DENGAN net terukur. Menang/n adalah angka yang menyesatkan. */
  penyebutTerukur: number;
}

/**
 * "Berapa kartu yang DULU ditolak gerbang bundle kini lolos, dan bagaimana hasilnya dibanding yang tetap
 * ditolak." Dihitung dari baris varian BG: `vonis_lama` = vonis aturan LAMA, `status` = vonis aturan BARU.
 * 2× dibaca dari MFE (diagnostik, bukan return yang bisa direalisasikan) dan rug dari MAE ≤ −90 %; net
 * tetap dari mesin exit shadow. Baris pending TIDAK dihitung sebagai kalah (censoring).
 */
export function raporBundleShadow(db: Database.Database = getDb(), now = Date.now(), hari = 14): { ada: boolean; baris: BarisShadowBundle[]; sejakIso: string | null } {
  if (!adaTabel(db, "observasi_ledger") || !adaKolomBundle(db)) return { ada: false, baris: [], sejakIso: null };
  const rows = aman(() => db.prepare(
    "SELECT status, maturity, net_usd, mae_pct, mfe_pct, vonis_lama, bundle_pct, bundle_struktural, pada" +
    " FROM observasi_ledger WHERE varian = 'BG' AND pada >= ? ORDER BY pada",
  ).all(now - hari * 86400e3) as Array<{
    status: string; maturity: string; net_usd: number | null; mae_pct: number | null; mfe_pct: number | null;
    vonis_lama: string | null; bundle_pct: number | null; bundle_struktural: number; pada: number;
  }>, []);
  if (!rows.length) return { ada: false, baris: [], sejakIso: null };
  const kosong = (k: string): BarisShadowBundle => ({ kelompok: k, n: 0, selesai: 0, pending: 0, takTerukur: 0, menang: 0, netUsd: null, naik2x: 0, rug: 0, struktural: 0, bundleMedian: null, penyebutCoverage: 0, penyebutTerukur: 0 });
  const peta = new Map<string, BarisShadowBundle>();
  const nilaiBundlePerKelompok = new Map<string, number[]>();
  for (const r of rows) {
    const lamaTolak = r.vonis_lama === "tolak";
    const baruTolak = r.status === "ditolak";
    const k = lamaTolak
      ? (baruTolak ? "dulu TOLAK → tetap TOLAK" : "dulu TOLAK → KINI LOLOS")
      : (baruTolak ? "dulu lolos → kini TOLAK" : "dulu lolos → tetap lolos");
    const b = peta.get(k) ?? kosong(k);
    peta.set(k, b);
    b.n++;
    b.penyebutCoverage++;
    if (r.bundle_struktural) b.struktural++;
    if (r.bundle_pct !== null) {
      const arr = nilaiBundlePerKelompok.get(k) ?? [];
      arr.push(r.bundle_pct);
      nilaiBundlePerKelompok.set(k, arr);
    }
    if (r.maturity === "selesai") b.selesai++; else if (r.maturity === "pending") b.pending++; else b.takTerukur++;
    if (r.maturity === "selesai" && r.net_usd !== null) {
      b.penyebutTerukur++;                                  // HANYA ini yang boleh menjadi penyebut RETURN
      b.netUsd = (b.netUsd ?? 0) + r.net_usd;
      if (r.net_usd > 0) b.menang++;
    }
    if ((r.mfe_pct ?? 0) >= 100) b.naik2x++;
    if ((r.mae_pct ?? 0) <= -90) b.rug++;
  }
  for (const [k, arr] of nilaiBundlePerKelompok) {
    const s = [...arr].sort((a, b) => a - b);
    const b = peta.get(k);
    if (b) b.bundleMedian = s[Math.floor(s.length / 2)] ?? null;
  }
  return {
    ada: true,
    baris: [...peta.values()].sort((a, b) => b.n - a.n),
    sejakIso: new Date(rows[0]!.pada).toISOString().slice(0, 16).replace("T", " "),
  };
}

const uang = (v: number | null): string => (v === null ? "—" : `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`);

export function teksBundleShadow(db: Database.Database = getDb(), now = Date.now(), hari = 14): string {
  const r = raporBundleShadow(db, now, hari);
  if (!r.ada) return "Shadow gerbang bundle (BUNDLE-SKOR-1) belum punya baris.";
  const out = [
    `📦 SHADOW GERBANG BUNDLE (BUNDLE-SKOR-1) — ${hari} hari, sejak ${r.sejakIso} UTC`,
    `Bundle kini SKOR + LABEL, bukan gerbang. "dulu" = aturan lama (bundle > 40 % → TOLAK), "kini" = aturan baru.`,
  ];
  for (const b of r.baris) {
    out.push(
      `${b.kelompok}: ${b.n} baris · bundle median ${b.bundleMedian === null ? "—" : `${b.bundleMedian.toFixed(0)} %`}` +
      ` · struktural ${b.struktural} · ≥2× (MFE) ${b.naik2x} · rug −90 % (MAE) ${b.rug}` +
      ` · net ${uang(b.netUsd)} (${b.selesai} selesai, ${b.pending} pending, ${b.takTerukur} tak terukur)` +
      ` · penyebut coverage ${b.penyebutCoverage} / return terukur ${b.penyebutTerukur}`,
    );
  }
  out.push(
    `MFE/MAE DIAGNOSTIK — bukan return yang bisa direalisasikan; pending = censoring, bukan kalah.`,
    `FOLLOW-UP PROSPEKTIF: kandidat DITOLAK dan DITERIMA direkam & dimatangkan pada cadence + horizon YANG SAMA.`,
    `Retro 15 hari di docs/riset/RANCANGAN-BUNDLE-SKOR.md §3.1 adalah DESKRIPSI SUBSET TERAMATI dengan coverage`,
    `(1.686 dari 1.891 token yang ditolak tidak punya harga acuan) — bukan kesimpulan bahwa gerbang bundle berguna atau tidak.`,
  );
  return out.join("\n");
}

export function teksObservasi(db: Database.Database = getDb(), now = Date.now(), hari = 14): string {
  const r = raporObservasi(db, now, hari);
  if (!r.ada) return "Shadow ledger observasi masih kosong (tabel observasi_ledger belum terisi).";
  const out: string[] = [
    `📒 SHADOW LEDGER OBSERVASI — ${hari} hari terakhir (sejak ${r.mulaiIso} UTC)`,
    `Semua kandidat yang memenuhi definisi beku dicatat, TERMASUK yang tidak dikirim sebagai kartu. Ini mengukur biaya diam.`,
    ``,
    `TOTAL: ${r.total.total} baris · ${r.total.kandidatUnik} kandidat unik · lulus ${r.total.lulus} · observasi ${r.total.observasi} · ditolak ${r.total.ditolak}`,
    `fill ${r.total.fill} · no_fill ${r.total.noFill} · unpriced ${r.total.unpriced} (no_fill/unpriced TIDAK dihitung sebagai return)`,
    `maturity: ${r.total.selesai} selesai · ${r.total.pending} pending (censoring, bukan kalah) · ${r.total.takTerukur} tak terukur`,
    `DUA PENYEBUT — coverage ${r.total.penyebutCoverage} (semua kandidat tersaring, termasuk ditolak/missing/no-fill/pending)` +
    ` vs return terukur ${r.total.penyebutTerukur} (selesai & net terukur) · ${r.total.missing} baris membawa syarat MISSING.` +
    ` Missing TIDAK dibuang, TIDAK dihitung kalah, dan TIDAK dianggap return nol.`,
    `net pada horizon beku (ukuran hipotetis $${UKURAN_SHADOW_USD}, fee+slip per chain): ${uang(r.total.netUsd)} dari ${r.total.selesai} baris selesai (${r.total.menang} positif)`,
    `BIAYA DIAM: ${r.total.diamNaik} kandidat TIDAK dikirim tetapi net positif → ${uang(r.total.diamNetUsd)}`,
    ``,
  ];
  for (const b of r.baris) {
    out.push(
      `${b.varian}: ${b.total} baris / ${b.kandidatUnik} unik · lulus ${b.lulus} · observasi ${b.observasi} · ditolak ${b.ditolak}` +
      ` · fill ${b.fill}/no_fill ${b.noFill}/unpriced ${b.unpriced} · net ${uang(b.netUsd)} (${b.selesai} selesai, ${b.pending} pending)` +
      ` · diam-naik ${b.diamNaik} ${uang(b.diamNetUsd)}`,
    );
  }
  out.push(
    ``,
    `Kehilangan data: harga ${r.hilang.harga} · CA ${r.hilang.ca} · tape ${r.hilang.tape} · depth ${r.hilang.depth} · holder ${r.hilang.holder}`,
    r.missingTeratas.length ? `Syarat wajib UNKNOWN terbanyak: ${r.missingTeratas.map((m) => `${m.syarat} ${m.n}×`).join(" · ")}` : `Tidak ada syarat wajib UNKNOWN tercatat.`,
    ``,
    `Aturan beku: ${r.aturan.join(" · ")}`,
    `Exit shadow: ${EXIT_ATURAN}`,
    `MAE/MFE hanya DIAGNOSTIK — bukan return yang bisa direalisasikan. Shadow tidak mengambil modal rekening live/paper.`,
  );
  const bundle = raporBundleShadow(db, now, hari);
  if (bundle.ada) out.push(``, teksBundleShadow(db, now, hari));
  return out.join("\n");
}

// ═══════════════════════════ job ═══════════════════════════

let sibuk = false;
/** Job: catat metadata pembekuan (sekali) lalu matangkan baris yang horizonnya sudah lewat. */
export async function observasiTick(): Promise<void> {
  if (sibuk) return;
  sibuk = true;
  try {
    const db = getDb();
    if (!adaTabel(db, "observasi_ledger")) return;
    catatAturanVersi(db);
    const r = matangkanObservasi(db, Date.now());
    if (r.selesai) logger.info(`observasi-ledger: ${r.dinilai} baris dinilai, ${r.selesai} matang pada horizon beku`);
  } catch (err) {
    logger.warn({ err: String(err) }, "observasiTick gagal");
  } finally {
    sibuk = false;
  }
}
