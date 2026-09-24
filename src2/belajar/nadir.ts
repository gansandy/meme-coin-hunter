// NADIR (25 Sep 2026, uji maju — backtest docs/riset/skrip/nadir-bt/HASIL-NADIR.md bagian "v2 — tanpa survivorship"
// + docs/riset/skrip/nadir-bt/PRAREG-NADIR.md): token Solana/Robinhood yang sesudah alert BELI KOL pertama naik
// >=3x (P >= 3A) lalu turun ke 10–30% dari puncak (kapitulasi 70–90%) -> masuk SATU KALI ke uji_kertas grup
// "nadir_*" (paper, lewat catatCaUji — TIDAK ada kartu/eksekusi/live). Backtest v2: N0 ET +13,4%/posisi n189
// (CI90 [+4,9; +22]), E3 +11,9% — positif kedua chain & kedua paruh waktu. Exit ET (50%@2x, 25%@4x, trailing
// 40%, stop -60%) TIDAK didukung asli oleh mekanik ujiKertas (TP modal/moonbag) — nadir_e2 hanya APROKSIMASI
// (ambil sebagian di 2x, sisa moonbag tanpa batas atas); ET PERSIS dinilai ulang offline dari harga mentah
// (lihat PRAREG). State inkremental disimpan di nadir_status (migrasi 140) supaya tiap tick TIDAK memindai
// ulang seluruh riwayat token_snapshots — hanya snapshot BARU sejak kursor terakhir per token.
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { isBeli } from "./conviction.js";
import { logger } from "../util/logger.js";

const MENIT = 60_000, JAM = 3_600_000, HARI = 24 * JAM;
const UMUR_MAKS_MS = 14 * HARI;     // alert pertama lebih tua dari ini: berhenti dipantau (di luar cakupan)
const BASI_MS = 10 * MENIT;         // H (harga kini) lebih basi dari ini: dianggap tidak ada, tidak memicu
const MAKS_TOKEN_PER_TICK = 400;

export interface StateNadir { hargaA: number | null; puncak: number | null; puncakPada: number | null; dipicuPada: number | null }
export interface HasilLangkahNadir { state: StateNadir; terpicu: boolean; hargaMasuk: number | null }

/**
 * FUNGSI MURNI: satu langkah (satu tick) state nadir untuk SATU token.
 * - `entryRow`: snapshot A (harga alert pertama = snapshot pertama >= waktu alert) BILA belum diketahui
 *   (state.hargaA === null); null bila sudah diketahui sebelumnya ATAU belum ada data (coba lagi tick berikutnya).
 * - `snapshotBaru`: snapshot token_snapshots dengan ts > kursor lama (state.puncakPada, atau ts entryRow bila A
 *   baru ditemukan) DAN ts <= nowMs, urut ASC — pemanggil WAJIB menyaring ts <= nowMs (tanpa look-ahead).
 * - `hargaTerakhir`: snapshot TERBARU <= nowMs sebagai H; null bila tidak ada ATAU basi (> BASI_MS) — pemanggil
 *   yang menyaring kesegaran, di sini hanya dipakai apa adanya.
 * Pemicu SATU kali: begitu `state.dipicuPada` terisi, baris beku (dikembalikan apa adanya, tidak diproses lagi).
 */
export function langkahNadir(
  state: StateNadir,
  opts: { entryRow: { ts: number; price: number } | null; snapshotBaru: Array<{ ts: number; price: number }>; hargaTerakhir: { ts: number; price: number } | null; nowMs: number },
): HasilLangkahNadir {
  if (state.dipicuPada !== null) return { state, terpicu: false, hargaMasuk: null };
  let hargaA = state.hargaA, puncak = state.puncak, puncakPada = state.puncakPada;
  if (hargaA === null) {
    if (!opts.entryRow) return { state, terpicu: false, hargaMasuk: null }; // A belum ada data — coba lagi tick berikutnya
    hargaA = opts.entryRow.price;
    puncak = hargaA;
    puncakPada = opts.entryRow.ts;
  }
  for (const s of opts.snapshotBaru) {
    if (s.price > (puncak ?? 0)) puncak = s.price;
    puncakPada = s.ts; // kursor pemindaian maju meski bukan puncak baru (state inkremental, bukan ts persis puncak)
  }
  const stBaru: StateNadir = { hargaA, puncak, puncakPada, dipicuPada: null };
  if (opts.hargaTerakhir && puncak !== null && puncak >= 3 * hargaA) {
    const H = opts.hargaTerakhir.price;
    if (H >= 0.10 * puncak && H <= 0.30 * puncak) return { state: { ...stBaru, dipicuPada: opts.nowMs }, terpicu: true, hargaMasuk: H };
  }
  return { state: stBaru, terpicu: false, hargaMasuk: null };
}

type GrupUji = ReturnType<typeof getConfig>["ujiKertas"]["grup"][number];
/** FUNGSI MURNI: grup ujiKertas AKTIF berawalan "nadir_" — satu-satunya target catatCaUji saat pemicu menyala. */
export function grupNadirAktif(grup: GrupUji[]): GrupUji[] {
  return grup.filter((g) => g.aktif && g.nama.startsWith("nadir_"));
}

interface BarisNadir { chain: string; ca: string; pertama_alert_pada: number; harga_a: number | null; puncak: number | null; puncak_pada: number | null; dipicu_pada: number | null }

/**
 * Job `nadir` (60 dtk, gate ujiKertas.aktif):
 * 1) daftarkan token baru dari alert BELI KOL PERTAMA (kursor kol_alert, Solana & Robinhood saja) ke nadir_status.
 * 2) langkah inkremental <=400 token/tick (alert pertama <=14 hari, belum terpicu).
 * 3) saat pemicu menyala -> catatCaUji ke semua grup nadir_* (fire-and-forget, tidak memblokir tick pada jaringan).
 */
export async function nadirTick(nowMs = Date.now()): Promise<{ baru: number; dipicu: number }> {
  if (!getConfig().ujiKertas.aktif) return { baru: 0, dipicu: 0 };
  const db = getDb();
  let baru = 0;

  // ---- 1) daftarkan token baru: alert BELI pertama per (chain,ca) — PK (chain,ca) menjamin hanya yang pertama tersimpan ----
  const kursor = Number(kvGet("nadir_kursor_alert") ?? NaN);
  if (!Number.isFinite(kursor)) {
    kvSet("nadir_kursor_alert", String((db.prepare("SELECT MAX(id) m FROM kol_alert").get() as { m: number | null }).m ?? 0));
  } else {
    const rows = db.prepare(
      "SELECT id, pada, arah, chain, ca FROM kol_alert WHERE id > ? AND chain IN ('solana','robinhood') AND ca IS NOT NULL ORDER BY id LIMIT 2000",
    ).all(kursor) as Array<{ id: number; pada: number; arah: string; chain: string; ca: string }>;
    if (rows.length) {
      kvSet("nadir_kursor_alert", String(rows[rows.length - 1]!.id));
      const ins = db.prepare("INSERT OR IGNORE INTO nadir_status (chain, ca, pertama_alert_pada) VALUES (?, ?, ?)");
      for (const r of rows) { if (!isBeli(r)) continue; if (ins.run(r.chain, r.ca, r.pada).changes > 0) baru++; }
    }
  }

  // ---- 2) langkah inkremental ----
  const kandidat = db.prepare(
    `SELECT chain, ca, pertama_alert_pada, harga_a, puncak, puncak_pada, dipicu_pada FROM nadir_status
     WHERE dipicu_pada IS NULL AND pertama_alert_pada >= ? ORDER BY COALESCE(puncak_pada, pertama_alert_pada) ASC LIMIT ?`,
  ).all(nowMs - UMUR_MAKS_MS, MAKS_TOKEN_PER_TICK) as BarisNadir[];
  const tokStmt = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const entryStmt = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1");
  const scanStmt = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC");
  const lastStmt = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts DESC LIMIT 1");
  const upd = db.prepare("UPDATE nadir_status SET harga_a = ?, puncak = ?, puncak_pada = ?, dipicu_pada = ?, harga_masuk = ?, catatan = ? WHERE chain = ? AND ca = ?");
  let dipicu = 0;
  const grupTarget = grupNadirAktif(getConfig().ujiKertas.grup);
  for (const r of kandidat) {
    const tok = tokStmt.get(r.chain, r.ca) as { id: number } | undefined;
    if (!tok) continue; // token belum tercatat di tabel tokens — coba lagi tick berikutnya
    const state: StateNadir = { hargaA: r.harga_a, puncak: r.puncak, puncakPada: r.puncak_pada, dipicuPada: r.dipicu_pada };
    const entryRow = state.hargaA === null ? ((entryStmt.get(tok.id, r.pertama_alert_pada) as { ts: number; p: number } | undefined) ?? null) : null;
    const kursorLama = state.puncakPada ?? entryRow?.ts ?? r.pertama_alert_pada;
    const snapshotBaru = (scanStmt.all(tok.id, kursorLama, nowMs) as Array<{ ts: number; p: number }>).map((s) => ({ ts: s.ts, price: s.p }));
    const last = lastStmt.get(tok.id, nowMs) as { ts: number; p: number } | undefined;
    const hargaTerakhir = last && nowMs - last.ts <= BASI_MS ? { ts: last.ts, price: last.p } : null;
    const hasil = langkahNadir(state, {
      entryRow: entryRow ? { ts: entryRow.ts, price: entryRow.p } : null,
      snapshotBaru, hargaTerakhir, nowMs,
    });
    upd.run(
      hasil.state.hargaA, hasil.state.puncak, hasil.state.puncakPada, hasil.state.dipicuPada,
      hasil.terpicu ? hasil.hargaMasuk : null,
      hasil.terpicu ? `pemicu: P=${hasil.state.puncak} A=${hasil.state.hargaA} H=${hasil.hargaMasuk}` : null,
      r.chain, r.ca,
    );
    if (hasil.terpicu) {
      dipicu++;
      for (const g of grupTarget) {
        void import("./ujiKertas.js").then((m) => m.catatCaUji(g, r.ca, r.chain as Chain, "nadir", nowMs, nowMs))
          .catch((err) => logger.warn({ err: String(err), grup: g.nama, ca: r.ca }, "nadir: catatCaUji gagal"));
      }
    }
  }
  if (baru || dipicu) logger.info({ baru, dipicu }, "nadir");
  return { baru, dipicu };
}

/** /ujikertas → satu baris ringkasan: token dipantau, dipicu 24 jam, total. */
export function ringkasNadir(nowMs = Date.now()): string {
  const db = getDb();
  const dipantau = (db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE dipicu_pada IS NULL").get() as { n: number }).n;
  const total = (db.prepare("SELECT COUNT(*) n FROM nadir_status").get() as { n: number }).n;
  const dipicuTotal = (db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE dipicu_pada IS NOT NULL").get() as { n: number }).n;
  const dipicu24j = (db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE dipicu_pada >= ?").get(nowMs - 24 * JAM) as { n: number }).n;
  return `\n<b>NADIR</b> (pump ≥3× lalu kapitulasi 70–90%, uji maju — grup nadir_*): ${dipantau} dipantau · ${dipicu24j} dipicu 24 jam · ${dipicuTotal}/${total} dipicu total`;
}
