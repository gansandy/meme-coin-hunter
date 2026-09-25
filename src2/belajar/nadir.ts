// NADIR (25 Sep 2026, uji maju — backtest docs/riset/skrip/nadir-bt/HASIL-NADIR.md bagian "v2 — tanpa survivorship"
// + docs/riset/skrip/nadir-bt/PRAREG-NADIR.md): token Solana/Robinhood yang sesudah alert BELI KOL pertama naik
// >=3x (P >= 3A) lalu turun ke 10–30% dari puncak (kapitulasi 70–90%) -> masuk SATU KALI ke uji_kertas grup
// "nadir_*" (paper, lewat catatCaUji — TIDAK ada kartu/eksekusi/live). Backtest v2: N0 ET +13,4%/posisi n189
// (CI90 [+4,9; +22]), E3 +11,9% — positif kedua chain & kedua paruh waktu. Exit ET (50%@2x, 25%@4x, trailing
// 40%, stop -60%) TIDAK didukung asli oleh mekanik ujiKertas (TP modal/moonbag) — nadir_e2 hanya APROKSIMASI
// (ambil sebagian di 2x, sisa moonbag tanpa batas atas); ET PERSIS dinilai ulang offline dari harga mentah
// (lihat PRAREG). State inkremental disimpan di nadir_status (migrasi 140+143) supaya tiap tick TIDAK memindai
// ulang seluruh riwayat token_snapshots — hanya snapshot BARU sejak kursor terakhir per token.
//
// PERBAIKAN 25 Sep (setia ke backtest v2): backtest mendefinisikan SEMESTA sebagai alert KOL pertama, lalu
// mendeteksi sentuhan zona 10-30% PERTAMA secara causal menyisir SELURUH riwayat token sejak alert (tanpa syarat
// "hidup >= 24 jam" atau "kesegaran H"). Uji maju awalnya salah meniru ini dengan (a) kursor kol_alert
// diinisialisasi ke MAX(id) — hanya alert SESUDAH deploy yang masuk semesta — dan (b) pemicu memakai harga
// TERAKHIR H saja, bukan menyisir tiap snapshot, sehingga token yang SUDAH menyentuh zona sebelum deploy langsung
// "dibeli" begitu dipantau. Sekarang:
//  - kursor kol_alert diinisialisasi ke (MIN(id)-1) dari alert <=14 hari (UMUR_MAKS_MS) supaya BACKLOG 14 hari
//    ikut masuk semesta, sama seperti backtest.
//  - kv "nadir_mulai" menandai kapan uji maju ini betul-betul mulai memantau harga secara live. Sentuhan zona
//    SEBELUM nadir_mulai adalah "historis" (data lama, hanya menambah penyebut) — TIDAK boleh dibeli paper
//    karena harga masuknya tidak bisa dieksekusi lagi. Sentuhan SESUDAH nadir_mulai & masih SEGAR (<=BASI_MS)
//    -> "picu" (posisi paper nyata). Sentuhan SESUDAH nadir_mulai tapi sudah basi saat diproses -> "terlewat"
//    (bukan look-ahead: hanya penyebut jujur bahwa job telat memproses, bukan hasil trading).
//  - langkahNadir kini menyisir SETIAP snapshot baru berurutan (bukan cuma harga terakhir): puncak diperbarui
//    per snapshot dulu, baru dicek zona -> identik causal dengan backtest (runMax lalu ratio = row/runMax).
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { isBeli } from "./conviction.js";
import { logger } from "../util/logger.js";

const MENIT = 60_000, JAM = 3_600_000, HARI = 24 * JAM;
const UMUR_MAKS_MS = 14 * HARI;     // alert pertama lebih tua dari ini: berhenti dipantau (di luar cakupan)
const BASI_MS = 10 * MENIT;         // sentuhan zona lebih basi dari ini saat diproses: "terlewat", bukan "picu"
const MAKS_TOKEN_PER_TICK = 60;     // server 1 core: turun dari 400 -> 60 (lihat catatan server-satu-core)
const LIMIT_SCAN_SNAPSHOT = 5000;   // batas snapshot baru dipindai per token per tick (backlog 14 hari bisa tebal)

export interface StateNadir { hargaA: number | null; puncak: number | null; puncakPada: number | null; dipicuPada: number | null }
export type JenisNadir = "picu" | "historis" | "terlewat";
export interface HasilLangkahNadir { state: StateNadir; jenis: JenisNadir | null; hargaMasuk: number | null }

/**
 * FUNGSI MURNI: satu langkah (satu tick) state nadir untuk SATU token.
 * - `entryRow`: snapshot A (harga alert pertama = snapshot pertama >= waktu alert) BILA belum diketahui
 *   (state.hargaA === null); null bila sudah diketahui sebelumnya ATAU belum ada data (coba lagi tick berikutnya).
 * - `snapshotBaru`: snapshot token_snapshots dengan ts > kursor lama (state.puncakPada, atau ts entryRow bila A
 *   baru ditemukan) DAN ts <= nowMs, urut ASC, dibatasi LIMIT_SCAN_SNAPSHOT — pemanggil WAJIB menyaring
 *   ts <= nowMs (tanpa look-ahead).
 * - `mulaiMs`: kv "nadir_mulai" — saat uji maju ini mulai memantau harga secara live (menentukan
 *   historis vs picu/terlewat).
 * - `backlog`: true bila snapshotBaru MENCAPAI LIMIT_SCAN_SNAPSHOT (masih ada snapshot lain sesudahnya yang
 *   belum sempat dipindai tick ini) — dipakai untuk MENUNDA (bukan menolak) putusan "picu" supaya tidak memutus
 *   sentuhan pertama dari data yang masih terpotong; putusan "historis"/"terlewat" tidak tergantung backlog
 *   (sudah final begitu ts-nya diketahui) sehingga tetap diproses.
 * Setiap snapshot diperiksa BERURUTAN: puncak diperbarui dulu dengan snapshot itu (termasuk snapshot itu
 * sendiri, identik `runMax = Math.max(runMax, row.price)` di backtest), baru dicek zona 10-30% dari puncak.
 * Sentuhan zona PERTAMA menentukan nasib baris & membekukannya (dipicuPada terisi, tidak diproses lagi) —
 * KECUALI ditunda karena backlog+picu (lihat atas), yang membiarkan baris tetap "berjalan" untuk tick berikutnya.
 */
export function langkahNadir(
  state: StateNadir,
  opts: {
    entryRow: { ts: number; price: number } | null;
    snapshotBaru: Array<{ ts: number; price: number }>;
    mulaiMs: number;
    backlog: boolean;
    nowMs: number;
  },
): HasilLangkahNadir {
  if (state.dipicuPada !== null) return { state, jenis: null, hargaMasuk: null };
  let hargaA = state.hargaA, puncak = state.puncak, puncakPada = state.puncakPada;
  if (hargaA === null) {
    if (!opts.entryRow) return { state, jenis: null, hargaMasuk: null }; // A belum ada data — coba lagi tick berikutnya
    hargaA = opts.entryRow.price;
    puncak = hargaA;
    puncakPada = opts.entryRow.ts;
  }
  for (const s of opts.snapshotBaru) {
    const puncakBaru = Math.max(puncak ?? 0, s.price); // identik runMax = max(runMax, row.price) di backtest
    const zonaTersentuh = puncakBaru >= 3 * hargaA && s.price >= 0.10 * puncakBaru && s.price <= 0.30 * puncakBaru;
    if (zonaTersentuh) {
      const segar = opts.nowMs - s.ts <= BASI_MS;
      const jenis: JenisNadir = s.ts < opts.mulaiMs ? "historis" : segar ? "picu" : "terlewat";
      if (jenis === "picu" && opts.backlog) break; // tunda: kursor TIDAK maju melewati snapshot ini, coba lagi tick berikutnya dgn data lebih lengkap
      puncak = puncakBaru;
      puncakPada = s.ts;
      return {
        state: { hargaA, puncak, puncakPada, dipicuPada: s.ts },
        jenis,
        hargaMasuk: jenis === "picu" ? s.price : null,
      };
    }
    puncak = puncakBaru;
    puncakPada = s.ts;
  }
  return { state: { hargaA, puncak, puncakPada, dipicuPada: null }, jenis: null, hargaMasuk: null };
}

type GrupUji = ReturnType<typeof getConfig>["ujiKertas"]["grup"][number];
/** FUNGSI MURNI: grup ujiKertas AKTIF berawalan "nadir_" — satu-satunya target catatCaUji saat pemicu "picu" menyala. */
export function grupNadirAktif(grup: GrupUji[]): GrupUji[] {
  return grup.filter((g) => g.aktif && g.nama.startsWith("nadir_"));
}

interface BarisNadir {
  chain: string; ca: string; pertama_alert_pada: number;
  harga_a: number | null; puncak: number | null; puncak_pada: number | null; dipicu_pada: number | null;
}

/**
 * Job `nadir` (60 dtk, gate ujiKertas.aktif):
 * 1) daftarkan token dari alert BELI KOL PERTAMA (kursor kol_alert, Solana & Robinhood saja) ke nadir_status —
 *    kursor diinisialisasi ke (MIN(id)-1) dari alert <=14 hari supaya BACKLOG 14 hari ikut masuk semesta
 *    (setia ke backtest, yang tidak mensyaratkan "alert sesudah deploy job").
 * 2) langkah inkremental <=MAKS_TOKEN_PER_TICK token/tick (alert pertama <=14 hari, belum terpicu), kandidat
 *    paling tertinggal (COALESCE(puncak_pada, pertama_alert_pada) ASC) diproses dulu.
 * 3) saat sentuhan zona pertama = "picu" (sesudah nadir_mulai & masih segar) -> catatCaUji ke semua grup nadir_*
 *    (fire-and-forget, tidak memblokir tick pada jaringan). "historis"/"terlewat" hanya penyebut, tanpa posisi.
 */
export async function nadirTick(nowMs = Date.now()): Promise<{ baru: number; picu: number; historis: number; terlewat: number; backlogTersisa: number }> {
  const kosong = { baru: 0, picu: 0, historis: 0, terlewat: 0, backlogTersisa: 0 };
  if (!getConfig().ujiKertas.aktif) return kosong;
  const db = getDb();
  let baru = 0;

  // ---- 1) daftarkan token baru: alert BELI pertama per (chain,ca) — PK (chain,ca) menjamin hanya yang pertama tersimpan ----
  const kursorRaw = kvGet("nadir_kursor_alert");
  if (kursorRaw === null) {
    // inisialisasi pertama: mundur ke (MIN(id)-1) dari alert dalam jangkauan 14 hari, supaya BACKLOG ikut masuk
    // semesta (bukan hanya alert sesudah deploy job) — dan catat "sekarang" sbg mulainya uji maju live.
    const min = (db.prepare("SELECT MIN(id) m FROM kol_alert WHERE pada >= ?").get(nowMs - UMUR_MAKS_MS) as { m: number | null }).m;
    kvSet("nadir_kursor_alert", String((min ?? 1) - 1));
    kvSet("nadir_mulai", String(nowMs));
  } else {
    if (kvGet("nadir_mulai") === null) kvSet("nadir_mulai", String(nowMs)); // kursor lama (deploy sebelumnya) tanpa nadir_mulai — isi sekarang
    const kursor = Number(kursorRaw);
    const rows = db.prepare(
      "SELECT id, pada, arah, chain, ca FROM kol_alert WHERE id > ? AND chain IN ('solana','robinhood') AND ca IS NOT NULL ORDER BY id LIMIT 2000",
    ).all(kursor) as Array<{ id: number; pada: number; arah: string; chain: string; ca: string }>;
    if (rows.length) {
      kvSet("nadir_kursor_alert", String(rows[rows.length - 1]!.id));
      const ins = db.prepare("INSERT OR IGNORE INTO nadir_status (chain, ca, pertama_alert_pada) VALUES (?, ?, ?)");
      for (const r of rows) { if (!isBeli(r)) continue; if (ins.run(r.chain, r.ca, r.pada).changes > 0) baru++; }
    }
  }

  const mulaiMs = Number(kvGet("nadir_mulai") ?? nowMs);

  // ---- 2) langkah inkremental ----
  // GILIRAN (25 Sep 2026): dulu "ORDER BY COALESCE(puncak_pada, pertama_alert_pada) ASC LIMIT 60" — token lama yang
  // tidak punya snapshot baru SELALU di depan (kuncinya tak pernah maju), 60 slot habis untuk mereka tiap tick dan token
  // baru tak pernah diproses: 201/202 token 3 hari terakhir tanpa harga_a → nadir tak pernah terpicu. Sekarang:
  // (1) kandidat PANAS (puncak ≥ 3× A, belum dipicu — satu-satunya yang bisa terpicu, butuh segar < BASI_MS) tiap tick;
  // (2) sisa slot berputar per rowid (kursor kv), jadi semua token terkunjungi ±tiap (jumlah/60) menit.
  const kolom = "rowid rid, chain, ca, pertama_alert_pada, harga_a, puncak, puncak_pada, dipicu_pada";
  const batasUmur = nowMs - UMUR_MAKS_MS;
  const panas = db.prepare(`SELECT ${kolom} FROM nadir_status WHERE dipicu_pada IS NULL AND pertama_alert_pada >= ? AND harga_a > 0 AND puncak >= 3 * harga_a ORDER BY rowid LIMIT ?`)
    .all(batasUmur, MAKS_TOKEN_PER_TICK) as Array<BarisNadir & { rid: number }>;
  const sisa = MAKS_TOKEN_PER_TICK - panas.length;
  const giliran: Array<BarisNadir & { rid: number }> = [];
  if (sisa > 0) {
    const qG = db.prepare(`SELECT ${kolom} FROM nadir_status WHERE dipicu_pada IS NULL AND pertama_alert_pada >= ? AND rowid > ? AND NOT (COALESCE(harga_a, 0) > 0 AND puncak >= 3 * harga_a) ORDER BY rowid LIMIT ?`);
    const kursorG = Number(kvGet("nadir_kursor_giliran") ?? 0);
    giliran.push(...(qG.all(batasUmur, kursorG, sisa) as Array<BarisNadir & { rid: number }>));
    if (giliran.length < sisa && kursorG > 0) giliran.push(...(qG.all(batasUmur, 0, sisa - giliran.length) as Array<BarisNadir & { rid: number }>).filter((r) => r.rid <= kursorG));
    kvSet("nadir_kursor_giliran", String(giliran.length ? giliran[giliran.length - 1]!.rid : 0));
  }
  const kandidat: BarisNadir[] = [...panas, ...giliran];
  const tokStmt = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const entryStmt = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1");
  const scanStmt = db.prepare(
    `SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0
     ORDER BY ts ASC LIMIT ${LIMIT_SCAN_SNAPSHOT}`,
  );
  const upd = db.prepare("UPDATE nadir_status SET harga_a = ?, puncak = ?, puncak_pada = ?, dipicu_pada = ?, harga_masuk = ?, jenis = ?, backlog = ?, catatan = ? WHERE chain = ? AND ca = ?");
  let picu = 0, historis = 0, terlewat = 0, backlogTersisa = 0;
  const grupTarget = grupNadirAktif(getConfig().ujiKertas.grup);
  for (const r of kandidat) {
    const tok = tokStmt.get(r.chain, r.ca) as { id: number } | undefined;
    if (!tok) continue; // token belum tercatat di tabel tokens — coba lagi tick berikutnya
    const state: StateNadir = { hargaA: r.harga_a, puncak: r.puncak, puncakPada: r.puncak_pada, dipicuPada: r.dipicu_pada };
    const entryRow = state.hargaA === null ? ((entryStmt.get(tok.id, r.pertama_alert_pada) as { ts: number; p: number } | undefined) ?? null) : null;
    const kursorLama = state.puncakPada ?? entryRow?.ts ?? r.pertama_alert_pada;
    const snapshotRows = scanStmt.all(tok.id, kursorLama, nowMs) as Array<{ ts: number; p: number }>;
    const backlog = snapshotRows.length === LIMIT_SCAN_SNAPSHOT;
    if (backlog) backlogTersisa++;
    const snapshotBaru = snapshotRows.map((s) => ({ ts: s.ts, price: s.p }));
    const hasil = langkahNadir(state, {
      entryRow: entryRow ? { ts: entryRow.ts, price: entryRow.p } : null,
      snapshotBaru, mulaiMs, backlog, nowMs,
    });
    let catatan: string | null = null;
    if (hasil.jenis) {
      catatan = `${hasil.jenis}: P=${hasil.state.puncak} A=${hasil.state.hargaA} H=${hasil.hargaMasuk ?? "-"}`;
      if (hasil.jenis === "picu") picu++;
      else if (hasil.jenis === "historis") historis++;
      else terlewat++;
    }
    upd.run(
      hasil.state.hargaA, hasil.state.puncak, hasil.state.puncakPada, hasil.state.dipicuPada,
      hasil.hargaMasuk, hasil.jenis, backlog ? 1 : 0, catatan,
      r.chain, r.ca,
    );
    if (hasil.jenis === "picu") {
      for (const g of grupTarget) {
        // saringan chain per grup (25 Sep: nadir_tangga_t1 hanya Solana — di Robinhood tangga terbukti lebih buruk)
        if (g.chains && g.chains.length && !g.chains.includes(r.chain as Chain)) continue;
        void import("./ujiKertas.js").then((m) => m.catatCaUji(g, r.ca, r.chain as Chain, "nadir", nowMs, nowMs))
          .catch((err) => logger.warn({ err: String(err), grup: g.nama, ca: r.ca }, "nadir: catatCaUji gagal"));
      }
    }
  }
  if (baru || picu || historis || terlewat || backlogTersisa) {
    logger.info({ baru, picu, historis, terlewat, backlogTersisa }, "nadir");
  }
  return { baru, picu, historis, terlewat, backlogTersisa };
}

/** /ujikertas → satu baris ringkasan: token dipantau, backlog belum mengejar, picu/historis/terlewat 24 jam & total. */
export function ringkasNadir(nowMs = Date.now()): string {
  const db = getDb();
  const dipantau = (db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE dipicu_pada IS NULL").get() as { n: number }).n;
  const backlog = (db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE dipicu_pada IS NULL AND backlog = 1").get() as { n: number }).n;
  const batas24 = nowMs - 24 * JAM;
  const hitung = (jenis: JenisNadir, sejak?: number) =>
    (sejak === undefined
      ? db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE jenis = ?").get(jenis)
      : db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE jenis = ? AND dipicu_pada >= ?").get(jenis, sejak)) as { n: number };
  const picu24 = hitung("picu", batas24).n, picuTotal = hitung("picu").n;
  const historis24 = hitung("historis", batas24).n, historisTotal = hitung("historis").n;
  const terlewat24 = hitung("terlewat", batas24).n, terlewatTotal = hitung("terlewat").n;
  return `\n<b>NADIR</b> (pump ≥3× lalu kapitulasi 70–90%, uji maju — grup nadir_*): ${dipantau} dipantau · ${backlog} backlog (belum mengejar) · picu ${picu24}/24j (${picuTotal} total) · historis ${historis24}/24j (${historisTotal} total) · terlewat ${terlewat24}/24j (${terlewatTotal} total)`;
}
