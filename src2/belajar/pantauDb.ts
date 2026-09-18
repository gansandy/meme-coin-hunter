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

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
export const KV_PANTAU_DB = "pantau_db_terakhir";
const KV_PERINGATAN = "pantau_db_peringatan_pada";

export interface KesehatanDb {
  pada: number;
  walBytes: number | null;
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

export function ukurKesehatanDb(now = Date.now()): KesehatanDb {
  const cfg = getConfig().pantauDb;
  const dbPath = path.join(DATA_DIR, "hunter.db");
  const walBytes = aman(() => fs.statSync(`${dbPath}-wal`).size, null);
  const dbBytes = aman(() => fs.statSync(dbPath).size, null);
  // PASSIVE: tidak pernah memblokir. Hasilnya (busy, log, checkpointed) justru yang paling informatif —
  // busy = 1 dengan log besar berarti WAL tidak bisa dipangkas karena ada reader berumur panjang.
  const cp = aman(() => getDb().pragma("wal_checkpoint(PASSIVE)") as Array<{ busy: number; log: number; checkpointed: number }>, []);
  const c = cp[0] ?? null;
  const d = diskBebas(DATA_DIR);
  const penulis = [
    { tabel: "rh_swap", umurMenit: umurPenulis("rh_swap", "pada", now) },
    { tabel: "arc_swap", umurMenit: umurPenulis("arc_swap", "pada", now) },
  ];
  const bebasPersen = d.bebas !== null && d.total ? (d.bebas / d.total) * 100 : null;

  const masalah: string[] = [];
  if (walBytes !== null && walBytes > cfg.walPeringatanMb * 1048576) {
    masalah.push(`WAL ${mb(walBytes)} > ${cfg.walPeringatanMb} MB${c?.busy ? " · checkpoint BUSY (ada reader yang menahan)" : ""}`);
  }
  for (const p of penulis) {
    if (p.umurMenit !== null && p.umurMenit > cfg.penulisBasiMenit) {
      masalah.push(`penulis ${p.tabel} BASI ${p.umurMenit.toFixed(1)} mnt > ${cfg.penulisBasiMenit} mnt`);
    }
  }
  if (bebasPersen !== null && bebasPersen < cfg.diskMinPersen) {
    masalah.push(`disk bebas ${bebasPersen.toFixed(1)} % < ${cfg.diskMinPersen} % (${mb(d.bebas)})`);
  }
  return {
    pada: now, walBytes, dbBytes,
    cpBusy: c?.busy ?? null, cpLog: c?.log ?? null, cpCheckpointed: c?.checkpointed ?? null,
    diskBebasBytes: d.bebas, diskTotalBytes: d.total, diskBebasPersen: bebasPersen,
    penulis, masalah,
  };
}

export function teksKesehatanDb(k: KesehatanDb): string {
  const penulis = k.penulis.map((p) => `${p.tabel} ${p.umurMenit === null ? "?" : `${p.umurMenit.toFixed(1)} mnt`}`).join(", ");
  return [
    `🩺 *DB* — WAL ${mb(k.walBytes)} · db ${mb(k.dbBytes)}`,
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
