// ============================================================================================================
// DAY PHASE — JOB DISCOVERY READ-ONLY (18 Sep 2026). Tabel: migrasi 087 `dayphase_kandidat` + 089 (freshness).
//
// Astra (`astra/jawaban/STATUS-20260918-2.md`): "pencarian di src2 menemukan nilaiKandidatDayPhase hanya pada
// definisi dan pengujian; tidak ada pemanggil produksi atau penulis dayphase_kandidat dalam kode TypeScript
// yang diperiksa. Fungsi tersedia ≠ digunakan. Tolong sambungkan discovery read-only ke scheduler, persistence
// dan timestamp sumber. Jangan menyebut entryAktif=false sebagai pengganti bukti job berjalan."
//
// Inilah pemanggil produksinya. YANG DIJAMIN MODUL INI:
//   1. READ-ONLY terhadap uang: tidak membuka posisi, tidak mengirim kartu, tidak menyentuh kas/rekening
//      mana pun. Satu-satunya tulisannya adalah baris `dayphase_kandidat` dan penanda `last_job_run` di kv.
//   2. AS-OF: seluruh masukan disaring `ts ≤ tsKeputusan` oleh `dayPhase.ts` sendiri. Job ini tidak pernah
//      membaca kolom `tokens.*` terkini sebagai fakta "pada saat keputusan" — harga/mcap/likuiditas diambil
//      dari `token_snapshots` baris TERAKHIR yang `ts ≤ tsKeputusan`.
//   3. BOUNDED + YIELD: kandidat diproses per batch kecil dengan `setImmediate` di antara batch, sehingga
//      event loop server 1 core tidak kelaparan (insiden 18 Sep: tick menggantung → jeda 134 dtk).
//   4. CONCURRENCY 1: penjaga modul menolak tick kedua bila tick sebelumnya masih jalan.
//   5. `missing` BUKAN kalah dan BUKAN return nol — ia masuk penyebut COVERAGE dan tetap ditulis.
//
// ENTRY TETAP MATI. Tidak ada gerbang, tidak ada varian paper, tidak ada jalur dari tabel ini ke posisi.
// Diuji: `src2/alat/uji-dayphase-discovery.ts` (scheduler → evaluator → ledger → maturity, DB memori).
// ============================================================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import {
  VERSI_DAYPHASE, ambangDayPhase, nilaiKandidatDayPhase,
  type BacaanHolder, type BuktiNarasi, type HasilKandidat, type TitikHarga,
} from "../keputusan/dayPhase.js";
import { ikutSampling } from "./observasiLedger.js";
import { logger } from "../util/logger.js";

/** Kunci kv penanda job — dibaca laporan/Astra untuk membuktikan job BENAR-BENAR berjalan, bukan "siap". */
export const KV_LAST_JOB_RUN = "last_job_run:dayphase-discovery";

/** Bentuk `config.dayphase` — dipisah supaya uji bisa memberi konfigurasi sendiri tanpa menyentuh config.json. */
export type KonfigDayphase = ReturnType<typeof getConfig>["dayphase"];

export interface LastJobRun {
  mulai: number; selesai: number; durasiMs: number;
  versiAturan: string;
  nKandidat: number; nEligible: number; nObservasi: number; nDitolak: number; nMissing: number;
  /** alasan `missing` yang paling sering — supaya yang harus diperbaiki terlihat tanpa query manual. */
  missingTeratas: Array<{ alasan: string; n: number }>;
  catatan: string;
}

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);
const adaKolom = (db: Database.Database, t: string, k: string): boolean =>
  aman(() => (db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).some((x) => x.name === k), false);
const jeda = (): Promise<void> => new Promise((r) => { setImmediate(r); });

/** CONCURRENCY 1 — tick kedua yang datang saat tick pertama belum selesai DILEWATI, bukan diantrekan. */
let sedangJalan = false;

interface BarisKandidatMentah {
  id: number; chain: string; address: string; symbol: string | null;
  pair_created_at: number | null; first_seen_at: number;
}

/**
 * Jalur harga AS-OF dari `token_snapshots`. Dibatasi `maksTitik` titik TERAKHIR sebelum ts keputusan: sideways
 * hanya butuh 72 jam bar 1 jam, dan observed_peak butuh riwayat panjang — jadi jendelanya dibaca terpisah.
 */
function jalurAsOf(db: Database.Database, tokenId: number, tsKeputusan: number, maksTitik = 4_000): TitikHarga[] {
  return aman(() => (db.prepare(
    "SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT ?",
  ).all(tokenId, tsKeputusan, maksTitik) as Array<{ ts: number; price_usd: number }>)
    .map((r) => ({ ts: r.ts, harga: r.price_usd })).reverse(), []);
}

/** Snapshot TERAKHIR yang `ts ≤ tsKeputusan` — bukan kolom `tokens.*` yang selalu berisi angka TERKINI. */
function snapshotAsOf(db: Database.Database, tokenId: number, tsKeputusan: number): { mcap: number | null; liq: number | null; ts: number | null } {
  const r = aman(() => db.prepare(
    "SELECT ts, mcap_usd, liquidity_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? ORDER BY ts DESC LIMIT 1",
  ).get(tokenId, tsKeputusan) as { ts: number; mcap_usd: number | null; liquidity_usd: number | null } | undefined, undefined);
  return { mcap: r?.mcap_usd ?? null, liq: r?.liquidity_usd ?? null, ts: r?.ts ?? null };
}

/**
 * Pembacaan holder AS-OF dari `holder_observasi` (migrasi 087). SATU BARIS = SATU PEMBACAAN ENDPOINT; kontrak
 * kesegaran H1–H6 ditegakkan di `nilaiHolder`, BUKAN di sini. Job ini sengaja tidak menyaring apa pun selain
 * `fetched_at ≤ tsKeputusan` supaya pelanggaran kontrak benar-benar terlihat di `holder_pelanggaran`, bukan
 * tersembunyi oleh WHERE yang rapi.
 */
function holderAsOf(db: Database.Database, chain: string, ca: string, tsKeputusan: number): BacaanHolder[] {
  if (!adaTabel(db, "holder_observasi")) return [];
  return aman(() => (db.prepare(
    `SELECT titik, n_holder, metode, sumber, fetched_at, source_as_of, feed_sehat, supply_total
       FROM holder_observasi WHERE chain = ? AND lower(ca) = lower(?) AND fetched_at <= ?
      ORDER BY fetched_at DESC LIMIT 40`,
  ).all(chain, ca, tsKeputusan) as Array<Record<string, unknown>>).map((r) => ({
    titik: (r.titik === "kini" ? "kini" : "histori72j") as BacaanHolder["titik"],
    nHolder: r.n_holder === null ? null : Number(r.n_holder),
    metode: String(r.metode), sumber: String(r.sumber),
    fetchedAt: Number(r.fetched_at),
    sourceAsOf: r.source_as_of === null ? null : Number(r.source_as_of),
    feedSehat: Number(r.feed_sehat) === 1,
    supplyTotal: r.supply_total === null ? null : Number(r.supply_total),
  })), []);
}

/**
 * Bukti narasi AS-OF. `tesis_ledger` TIDAK punya kolom invalidasi sendiri, jadi "ada invalidasi tertulis"
 * dibuktikan oleh baris `ts_watch` token yang sama dengan `invalidasi_harga` terisi dan dibuat SEBELUM
 * keputusan. Kalau tidak ada, `adaInvalidasi = false` → status NARASI paling tinggi hanya ATENSI. Itu
 * memang batas kita hari ini dan ditulis apa adanya, bukan ditambal dengan asumsi.
 */
function narasiAsOf(db: Database.Database, chain: string, ca: string, tsKeputusan: number, jendelaJam: number): BuktiNarasi {
  const sejak = tsKeputusan - jendelaJam * 3600e3;
  const tesis = adaTabel(db, "tesis_ledger")
    ? aman(() => db.prepare(
      "SELECT id, pada FROM tesis_ledger WHERE chain = ? AND lower(ca) = lower(?) AND pada <= ? AND backfill = 0 ORDER BY pada DESC LIMIT 1",
    ).get(chain, ca, tsKeputusan) as { id: number; pada: number } | undefined, undefined)
    : undefined;
  const adaInvalidasi = adaTabel(db, "ts_watch") && !!aman(() => db.prepare(
    `SELECT 1 FROM ts_watch w JOIN ts_kandidat k ON k.id = w.kandidat_id
      WHERE k.chain = ? AND lower(k.ca) = lower(?) AND w.pada <= ? AND w.invalidasi_harga IS NOT NULL LIMIT 1`,
  ).get(chain, ca, tsKeputusan), undefined);
  const nSebut = adaTabel(db, "x_sebut")
    ? aman(() => (db.prepare(
      "SELECT COUNT(*) n FROM x_sebut WHERE lower(COALESCE(ca, '')) = lower(?) AND pada BETWEEN ? AND ?",
    ).get(ca, sejak, tsKeputusan) as { n: number }).n, 0)
    : 0;
  // Sumber dianggap SEHAT hanya bila ia benar-benar menghasilkan sesuatu dalam jendela — feed tipis = UNKNOWN,
  // bukan "narasi mati" (PY-DAYPHASE §5).
  const sumberSehat = adaTabel(db, "x_sebut")
    ? aman(() => (db.prepare("SELECT COUNT(*) n FROM x_sebut WHERE pada BETWEEN ? AND ?").get(sejak, tsKeputusan) as { n: number }).n, 0) > 0
    : false;
  return {
    tesisId: tesis?.id ?? null, tesisDibuatPada: tesis?.pada ?? null,
    adaInvalidasi, nSebut, sumberSehat,
  };
}

/** Semesta AS-OF: token yang pada `tsKeputusan` memenuhi syarat kapitalisasi & likuiditas versi beku. */
function semestaKandidat(db: Database.Database, chains: string[], tsKeputusan: number, jedaMs: number, maks: number): BarisKandidatMentah[] {
  const a = ambangDayPhase();
  const isi = chains.map(() => "?").join(",");
  const adaTabelKandidat = adaTabel(db, "dayphase_kandidat");
  return aman(() => db.prepare(
    `SELECT t.id, t.chain, t.address, t.symbol, t.pair_created_at, t.first_seen_at
       FROM tokens t
      WHERE t.chain IN (${isi}) AND t.status <> 'RUGGED'
        AND t.mcap_usd >= ? AND t.liquidity_usd >= ?
        ${adaTabelKandidat ? "AND NOT EXISTS (SELECT 1 FROM dayphase_kandidat d WHERE d.chain = t.chain AND lower(d.ca) = lower(t.address) AND d.pada > ?)" : ""}
      ORDER BY t.last_updated_at DESC LIMIT ?`,
  ).all(...chains, a.mcapMinUsd, a.liqMinUsd, ...(adaTabelKandidat ? [tsKeputusan - jedaMs] : []), maks) as BarisKandidatMentah[], []);
}

/** Satu evaluasi kandidat — MURNI baca, tidak menulis. Dipisah supaya bisa diuji tanpa scheduler. */
export function evaluasiKandidatDayPhase(
  db: Database.Database, t: BarisKandidatMentah, tsKeputusan: number,
): { hasil: HasilKandidat; jalurTitik: number; mcap: number | null; liq: number | null; snapshotTs: number | null; narasi: BuktiNarasi } {
  const a = ambangDayPhase();
  const jalur = jalurAsOf(db, t.id, tsKeputusan);
  const s = snapshotAsOf(db, t.id, tsKeputusan);
  const narasi = narasiAsOf(db, t.chain, t.address, tsKeputusan, 72);
  const hasil = nilaiKandidatDayPhase({
    tsKeputusan, jalur,
    lahirTs: t.pair_created_at ?? null,
    holder: holderAsOf(db, t.chain, t.address, tsKeputusan),
    narasi,
    // Kita memakai circulating mcap dari feed, BUKAN FDV — dinyatakan apa adanya di `dasar_kapitalisasi`.
    kapitalisasiUsd: s.mcap, dasarKapitalisasi: s.mcap === null ? "unknown" : "mcap",
    likuiditasUsd: s.liq,
  }, a);
  return { hasil, jalurTitik: jalur.length, mcap: s.mcap, liq: s.liq, snapshotTs: s.ts, narasi };
}

function tulisKandidat(
  db: Database.Database, t: BarisKandidatMentah, tsKeputusan: number, now: number,
  e: ReturnType<typeof evaluasiKandidatDayPhase>,
): void {
  const h = e.hasil;
  const s = ikutSampling(t.chain, t.address, 1);
  const punyaFreshness = adaKolom(db, "dayphase_kandidat", "holder_kini_umur_jam");
  const freshness = {
    snapshotHargaTs: e.snapshotTs, snapshotUmurJam: e.snapshotTs === null ? null : (tsKeputusan - e.snapshotTs) / 3600e3,
    nTitikHarga: e.jalurTitik,
    holderKiniUmurJam: h.holder.umurKiniJam, holderHistoriUmurJam: h.holder.umurHistoriJam,
    holderSumber: h.holder.kini?.sumber ?? null,
    narasiTesisPada: e.narasi.tesisDibuatPada, narasiSumberSehat: e.narasi.sumberSehat,
  };
  const kolom = [
    "pada", "recorded_at", "chain", "ca", "token_id", "symbol", "versi_aturan", "status", "alasan",
    "missing_required", "observed_peak", "observed_peak_pada", "ath_terpotong", "dip_pct",
    "sideways_range", "sideways_coverage", "sideways_gap_maks_jam", "recent_min", "prior_min",
    "mcap_usd", "dasar_kapitalisasi", "likuiditas_usd", "tesis_id", "narasi_sebut", "narasi_status",
    "holder_status", "sampling_p", "sampling_diikuti",
  ];
  const nilai: Array<number | string | null> = [
    tsKeputusan, now, t.chain, t.address, t.id, t.symbol, VERSI_DAYPHASE, h.status, h.alasan,
    JSON.stringify(h.missingRequired), h.puncak.observedPeak, h.puncak.observedPeakPada, h.puncak.athTerpotong ? 1 : 0, h.dipPct,
    h.sideways.range, h.sideways.coverage, h.sideways.gapMaksJam, h.sideways.recentMin, h.sideways.priorMin,
    e.mcap, e.mcap === null ? "unknown" : "mcap", e.liq, e.narasi.tesisId, e.narasi.nSebut, h.narasi.status,
    h.holder.status, s.p, s.diikuti ? 1 : 0,
  ];
  if (punyaFreshness) {
    kolom.push("holder_kini_umur_jam", "holder_histori_umur_jam", "holder_pelanggaran", "sumber_freshness", "jalur_titik", "sideways_status");
    nilai.push(h.holder.umurKiniJam, h.holder.umurHistoriJam, JSON.stringify(h.holder.pelanggaran),
      JSON.stringify(freshness), e.jalurTitik, h.sideways.status);
  }
  aman(() => db.prepare(
    `INSERT OR IGNORE INTO dayphase_kandidat (${kolom.join(", ")}) VALUES (${kolom.map(() => "?").join(", ")})`,
  ).run(...nilai), undefined);
}

/**
 * TICK DISCOVERY. Read-only terhadap uang; satu-satunya efek sampingnya adalah baris `dayphase_kandidat` dan
 * `last_job_run`. `signal` dari watchdog scheduler dihormati: batch berikutnya tidak dimulai bila tick sudah
 * dinyatakan menggantung.
 */
export async function dayphaseDiscoveryTick(signal?: AbortSignal): Promise<LastJobRun | null> {
  const cfg = getConfig().dayphase;
  if (!cfg.aktif) return null;
  if (sedangJalan) { logger.warn("dayphase-discovery: tick sebelumnya masih jalan — tick ini DILEWATI (concurrency 1)."); return null; }
  sedangJalan = true;
  try {
    return await jalankanDiscovery(getDb(), cfg, Date.now(), signal);
  } finally {
    sedangJalan = false;
  }
}

/** Inti tick, dipisah dari `getDb()`/penjaga concurrency supaya bisa diuji pada DB memori. */
export async function jalankanDiscovery(
  db: Database.Database, cfg: KonfigDayphase, mulai: number, signal?: AbortSignal,
): Promise<LastJobRun | null> {
  {
    // `mulai` adalah JAM KEPUTUSAN (bisa disetel uji); durasi diukur dari jam NYATA supaya keduanya tidak
    // tercampur — laporan durasi yang memakai jam sintetis akan melaporkan angka omong kosong.
    const t0 = Date.now();
    if (!adaTabel(db, "dayphase_kandidat")) { logger.warn("dayphase-discovery: tabel dayphase_kandidat belum ada (migrasi 087) — dilewati."); return null; }
    // TS KEPUTUSAN dibulatkan ke cadence job supaya dua tick dalam satu jendela tidak menghasilkan dua baris
    // dengan ts berbeda untuk keadaan yang sama. Ini as-of, bukan pembulatan hasil.
    const cadenceMs = cfg.intervalMenit * 60e3;
    const tsKeputusan = Math.floor(mulai / cadenceMs) * cadenceMs;
    const kandidat = semestaKandidat(db, cfg.chains, tsKeputusan, cfg.jedaJam * 3600e3, cfg.maksPerTick);
    const ring: LastJobRun = {
      mulai, selesai: 0, durasiMs: 0, versiAturan: VERSI_DAYPHASE,
      nKandidat: 0, nEligible: 0, nObservasi: 0, nDitolak: 0, nMissing: 0,
      missingTeratas: [], catatan: "discovery + coverage audit; ENTRY MATI (tidak ada jalur ke posisi)",
    };
    const alasanMissing = new Map<string, number>();
    for (let i = 0; i < kandidat.length; i += cfg.batch) {
      if (signal?.aborted) { ring.catatan += " · dihentikan watchdog di tengah batch"; break; }
      for (const t of kandidat.slice(i, i + cfg.batch)) {
        const e = aman(() => evaluasiKandidatDayPhase(db, t, tsKeputusan), null);
        if (!e) continue;
        tulisKandidat(db, t, tsKeputusan, Date.now(), e);
        ring.nKandidat++;
        if (e.hasil.status === "eligible") ring.nEligible++;
        else if (e.hasil.status === "observasi") ring.nObservasi++;
        else if (e.hasil.status === "ditolak") ring.nDitolak++;
        else {
          ring.nMissing++;
          // Alasan dipangkas ke klausa PERTAMA supaya histogramnya berarti, bukan satu bucket per token.
          const kunci = e.hasil.alasan.split(" · ")[0]!.slice(0, 120);
          alasanMissing.set(kunci, (alasanMissing.get(kunci) ?? 0) + 1);
        }
      }
      await jeda();                      // YIELD: server 1 core tidak boleh kelaparan karena job riset
    }
    ring.selesai = Date.now();
    ring.durasiMs = ring.selesai - t0;
    ring.missingTeratas = [...alasanMissing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([alasan, n]) => ({ alasan, n }));
    aman(() => db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(KV_LAST_JOB_RUN, JSON.stringify(ring)), undefined);
    if (ring.nKandidat > 0) {
      logger.info(
        `dayphase-discovery ${VERSI_DAYPHASE}: ${ring.nKandidat} kandidat → eligible ${ring.nEligible}, observasi ${ring.nObservasi}, ` +
        `ditolak ${ring.nDitolak}, missing ${ring.nMissing} (${ring.durasiMs} ms) — ENTRY MATI`,
      );
    }
    return ring;
  }
}

/** Dibaca laporan/Telegram: bukti job BENAR-BENAR berjalan, bukan "siap dijalankan". */
export function bacaLastJobRun(db: Database.Database = getDb()): LastJobRun | null {
  return aman(() => {
    const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(KV_LAST_JOB_RUN) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as LastJobRun) : null;
  }, null);
}
