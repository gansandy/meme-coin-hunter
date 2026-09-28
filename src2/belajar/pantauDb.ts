// ============================================================================================================
// PANTAU KESEHATAN DB (18 Sep 2026). Job ringan 60 detik — ukur, bukan tebak.
//
// Astra (`astra/jawaban/STATUS-20260918-2.md` §"Operasi database"):
//   "journal_size_limit membatasi file yang ditinggalkan setelah reset/checkpoint, bukan hard cap WAL aktif
//    ketika reader menahan checkpoint. Jangan menganggap 512 MB sudah mencegah insiden berulang. Pantau WAL
//    bytes, checkpoint progress/busy, disk free, writer freshness dan reader lifetime."
//   Dokumentasi: https://www.sqlite.org/pragma.html#pragma_journal_size_limit
//
// YANG DIUKUR TIAP TICK (semuanya murni lokal, tanpa jaringan, < 5 ms pada DB sehat):
//   1. UKURAN WAL NYATA  — `stat()` berkas `hunter.db-wal`, bukan asumsi dari journal_size_limit.
//   2. CHECKPOINT PASSIVE — `PRAGMA wal_checkpoint(PASSIVE)` mengembalikan (busy, log, checkpointed).
//      `busy = 1` berarti ADA READER yang menahan: WAL akan terus tumbuh selama itu. PASSIVE dipilih karena
//      ia TIDAK PERNAH memblokir penulis/pembaca lain — TRUNCATE/RESTART bisa menggantung bot.
//   3. DISK FREE — sisa ruang pada volume data.
//   4. KESEGARAN PENULIS — `MAX(pada)` rh_swap & arc_swap. Kolektor yang beku tidak melempar error apa pun;
//      satu-satunya tandanya adalah baris yang berhenti bertambah (insiden 18 Sep: rh-swap beku 16:55 WIB).
//      Hanya penulis yang job-nya HIDUP (saklar config aktif DAN job terdaftar/diizinkan hanyaData.jobIzin) —
//      28 Sep: arc-swap sengaja mati, tapi arc_swap tetap dilaporkan "BASI 8,5 hari" = alarm palsu tiap menit.
//
// WAL (28 Sep 2026): peringatan memakai ISI AKTIF WAL (frame `log` hasil checkpoint × ukuran frame), bukan ukuran
// berkas. Berkas -wal tidak menyusut dari ukuran tertingginya kecuali journal_size_limit (lihat db/database.ts);
// di server berkas 1,48 GB sementara isi aktif ±3 MB dan checkpoint lengkap — itu bukan insiden.
//
// PERINGATAN TELEGRAM ke chat utama bila: WAL > ambang, ATAU penulis basi > ambang, ATAU disk < ambang %.
// Peringatan diberi jeda (`peringatanJedaMenit`) supaya satu insiden tidak menjadi 60 pesan per jam, dan
// PEMULIHAN dikirim sekali ketika semuanya kembali normal — diam sesudah alarm bukan tanda sembuh.
//
// Job ini TIDAK PERNAH menjalankan VACUUM, checkpoint TRUNCATE, atau mematikan proses apa pun: ia melapor.
// ============================================================================================================
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { daftarJobDitolak } from "../scheduler.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
export const KV_PANTAU_DB = "pantau_db_terakhir";
const KV_PERINGATAN = "pantau_db_peringatan_pada";

export interface KesehatanDb {
  pada: number;
  walBytes: number | null;
  /** isi WAL yang masih hidup = frame `log` checkpoint × (page_size + 24). null = checkpoint gagal dibaca. */
  walAktifBytes: number | null;
  dbBytes: number | null;
  /** hasil `wal_checkpoint(PASSIVE)`: busy 1 = ada reader yang menahan checkpoint. */
  cpBusy: number | null;
  cpLog: number | null;
  cpCheckpointed: number | null;
  diskBebasBytes: number | null;
  diskTotalBytes: number | null;
  diskBebasPersen: number | null;
  /** umur baris terbaru tiap penulis (menit). null = tabel tidak ada / kosong. */
  penulis: Array<{ tabel: string; umurMenit: number | null }>;
  masalah: string[];
}

const mb = (b: number | null): string => (b === null ? "?" : `${(b / 1048576).toFixed(0)} MB`);

/** Ruang bebas volume data. `statfs` baru ada di Node 18.15+; bila tidak ada, dilaporkan null (bukan 0). */
function diskBebas(dir: string): { bebas: number | null; total: number | null } {
  return aman(() => {
    const s = (fs as unknown as { statfsSync?: (p: string) => { bsize: number; blocks: number; bavail: number } }).statfsSync?.(dir);
    if (!s) return { bebas: null, total: null };
    return { bebas: s.bsize * s.bavail, total: s.bsize * s.blocks };
  }, { bebas: null, total: null });
}

/** Umur (menit) baris terbaru sebuah tabel penulis. null = tabel tidak ada atau belum punya baris. */
function umurPenulis(tabel: string, kolom: string, now: number): number | null {
  return aman(() => {
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabel)) return null;
    const r = db.prepare(`SELECT MAX(${kolom}) t FROM ${tabel}`).get() as { t: number | null } | undefined;
    return r?.t ? (now - r.t) / 60e3 : null;
  }, null);
}

type CfgPantau = ReturnType<typeof getConfig>["pantauDb"];

/** Penulis yang pantas dipantau: saklar config aktif DAN job-nya tidak ditolak MODE HANYA DATA. */
export function penulisDipantau(
  saklar: { rhSwap: boolean; arcSwap: boolean }, ditolak: readonly string[],
): Array<{ tabel: string; kolom: string }> {
  const daftar = [
    { tabel: "rh_swap", kolom: "pada", job: "rh-swap", aktif: saklar.rhSwap },
    { tabel: "arc_swap", kolom: "pada", job: "arc-swap", aktif: saklar.arcSwap },
  ];
  return daftar.filter((p) => p.aktif && !ditolak.includes(p.job)).map(({ tabel, kolom }) => ({ tabel, kolom }));
}

/** Aturan peringatan (murni, diuji di src2/alat/uji-pantau-db.ts). */
export function susunMasalah(
  k: Pick<KesehatanDb, "walBytes" | "walAktifBytes" | "cpBusy" | "penulis" | "diskBebasPersen" | "diskBebasBytes">,
  cfg: Pick<CfgPantau, "walPeringatanMb" | "penulisBasiMenit" | "diskMinPersen">,
): string[] {
  const masalah: string[] = [];
  const batas = cfg.walPeringatanMb * 1048576;
  // Isi aktif bila diketahui; ukuran berkas hanya cadangan saat checkpoint tidak terbaca.
  const walUkur = k.walAktifBytes ?? k.walBytes;
  if (walUkur !== null && walUkur > batas) {
    const jenis = k.walAktifBytes !== null ? "WAL aktif" : "WAL (berkas)";
    masalah.push(`${jenis} ${mb(walUkur)} > ${cfg.walPeringatanMb} MB${k.cpBusy ? " · checkpoint BUSY (ada reader yang menahan)" : ""}`);
  }
  for (const p of k.penulis) {
    if (p.umurMenit !== null && p.umurMenit > cfg.penulisBasiMenit) {
      masalah.push(`penulis ${p.tabel} BASI ${p.umurMenit.toFixed(1)} mnt > ${cfg.penulisBasiMenit} mnt`);
    }
  }
  if (k.diskBebasPersen !== null && k.diskBebasPersen < cfg.diskMinPersen) {
    masalah.push(`disk bebas ${k.diskBebasPersen.toFixed(1)} % < ${cfg.diskMinPersen} % (${mb(k.diskBebasBytes)})`);
  }
  return masalah;
}

export function ukurKesehatanDb(now = Date.now()): KesehatanDb {
  const cfg = getConfig().pantauDb;
  const dbPath = path.join(DATA_DIR, "hunter.db");
  const walBytes = aman(() => fs.statSync(`${dbPath}-wal`).size, null);
  const dbBytes = aman(() => fs.statSync(dbPath).size, null);
  // PASSIVE: tidak pernah memblokir. Hasilnya (busy, log, checkpointed) justru yang paling informatif —
  // busy = 1 dengan log besar berarti WAL tidak bisa dipangkas karena ada reader berumur panjang.
  const cp = aman(() => getDb().pragma("wal_checkpoint(PASSIVE)") as Array<{ busy: number; log: number; checkpointed: number }>, []);
  const c = cp[0] ?? null;
  const halaman = aman(() => Number(getDb().pragma("page_size", { simple: true })), 0);
  const walAktifBytes = c && c.log >= 0 && halaman > 0 ? c.log * (halaman + 24) : null;
  const d = diskBebas(DATA_DIR);
  const semua = getConfig();
  const penulis = penulisDipantau({ rhSwap: semua.rhSwap.aktif, arcSwap: semua.arcSwap.aktif }, daftarJobDitolak())
    .map((p) => ({ tabel: p.tabel, umurMenit: umurPenulis(p.tabel, p.kolom, now) }));
  const bebasPersen = d.bebas !== null && d.total ? (d.bebas / d.total) * 100 : null;
  const masalah = susunMasalah({ walBytes, walAktifBytes, cpBusy: c?.busy ?? null, penulis, diskBebasPersen: bebasPersen, diskBebasBytes: d.bebas }, cfg);
  return {
    pada: now, walBytes, walAktifBytes, dbBytes,
    cpBusy: c?.busy ?? null, cpLog: c?.log ?? null, cpCheckpointed: c?.checkpointed ?? null,
    diskBebasBytes: d.bebas, diskTotalBytes: d.total, diskBebasPersen: bebasPersen,
    penulis, masalah,
  };
}

export function teksKesehatanDb(k: KesehatanDb): string {
  const penulis = k.penulis.map((p) => `${p.tabel} ${p.umurMenit === null ? "?" : `${p.umurMenit.toFixed(1)} mnt`}`).join(", ");
  return [
    `🩺 *DB* — WAL aktif ${mb(k.walAktifBytes ?? null)} (berkas ${mb(k.walBytes)}) · db ${mb(k.dbBytes)}`,
    `checkpoint PASSIVE: busy ${k.cpBusy ?? "?"} · log ${k.cpLog ?? "?"} · dipangkas ${k.cpCheckpointed ?? "?"}`,
    `disk bebas ${k.diskBebasPersen === null ? "?" : `${k.diskBebasPersen.toFixed(1)} %`} (${mb(k.diskBebasBytes)})`,
    `penulis terbaru: ${penulis || "—"}`,
    k.masalah.length ? `\n⚠️ ${k.masalah.join("\n⚠️ ")}` : "",
  ].filter(Boolean).join("\n");
}

export async function pantauDbTick(): Promise<KesehatanDb | null> {
  const cfg = getConfig().pantauDb;
  if (!cfg.aktif) return null;
  const k = ukurKesehatanDb();
  const db = getDb();
  aman(() => db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(KV_PANTAU_DB, JSON.stringify(k)), undefined);

  const terakhir = Number(aman(() => (db.prepare("SELECT value FROM kv WHERE key = ?").get(KV_PERINGATAN) as { value: string } | undefined)?.value, "0") ?? 0);
  const jedaMs = cfg.peringatanJedaMenit * 60e3;
  if (k.masalah.length) {
    logger.warn(`pantau-db: ${k.masalah.join(" · ")}`);
    if (k.pada - terakhir > jedaMs) {
      // Impor dinamis: modul telegram tidak boleh menjadi dependensi keras job pemantauan.
      await aman(async () => {
        const { sendMessage } = await import("../telegram/bot.js");
        await sendMessage(teksKesehatanDb(k));
      }, Promise.resolve());
      aman(() => db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(KV_PERINGATAN, String(k.pada)), undefined);
    }
  } else if (terakhir > 0) {
    // PEMULIHAN dikirim SEKALI — diam sesudah alarm bukan bukti sembuh.
    await aman(async () => {
      const { sendMessage } = await import("../telegram/bot.js");
      await sendMessage(`✅ *DB pulih* — ${teksKesehatanDb(k)}`);
    }, Promise.resolve());
    aman(() => db.prepare("DELETE FROM kv WHERE key = ?").run(KV_PERINGATAN), undefined);
  }
  return k;
}
