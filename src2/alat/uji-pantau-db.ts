// UJI PANTAU DB (28 Sep 2026, perintah laptop P1: WAL 1,48 GB & arc_swap "BASI" 8,5 hari).
//   npx tsx src2/alat/uji-pantau-db.ts
// A. Aturan peringatan murni (susunMasalah/penulisDipantau): WAL dinilai dari ISI AKTIF, bukan ukuran berkas;
//    penulis yang job-nya mati/ditolak jobIzin tidak dipantau.
// B. Bukti mekanisme di SQLite asli (DB sementara di /tmp, BUKAN data/hunter.db): tanpa journal_size_limit berkas
//    -wal tetap besar sesudah checkpoint; dengan batas, penulis berikutnya memotongnya — tanpa checkpoint TRUNCATE.
// Keluar kode 1 bila gagal.
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { penulisDipantau, susunMasalah } from "../belajar/pantauDb.js";
import { WAL_BATAS_BERKAS_BYTES } from "../db/database.js";

let gagal = 0, lulus = 0;
function uji(nama: string, ok: boolean, ket = ""): void {
  if (ok) { lulus++; console.log(`  ok   ${nama}${ket ? " — " + ket : ""}`); } else { gagal++; console.log(`  GAGAL ${nama}${ket ? " — " + ket : ""}`); }
}
const MB = 1048576;
const cfg = { walPeringatanMb: 1024, penulisBasiMenit: 5, diskMinPersen: 15 };
const dasar = { walBytes: null, walAktifBytes: null, cpBusy: 0, penulis: [], diskBebasPersen: 37, diskBebasBytes: 18_000 * MB };

console.log("A. aturan peringatan");
// Keadaan server 28 Sep: berkas 1478 MB, checkpoint lengkap, isi aktif 791 frame × 4120 B ≈ 3 MB.
let m = susunMasalah({ ...dasar, walBytes: 1478 * MB, walAktifBytes: 791 * 4120 }, cfg);
uji("berkas besar + isi aktif kecil → tanpa peringatan WAL", m.length === 0, JSON.stringify(m));
m = susunMasalah({ ...dasar, walBytes: 1478 * MB, walAktifBytes: 1300 * MB, cpBusy: 1 }, cfg);
uji("isi aktif > ambang + busy → peringatan WAL aktif BUSY", m.length === 1 && (m[0] ?? "").startsWith("WAL aktif") && (m[0] ?? "").includes("BUSY"), m[0]);
m = susunMasalah({ ...dasar, walBytes: 1478 * MB, walAktifBytes: null }, cfg);
uji("checkpoint tak terbaca → cadangan ukuran berkas", m.length === 1 && (m[0] ?? "").startsWith("WAL (berkas)"), m[0]);
m = susunMasalah({ ...dasar, penulis: [{ tabel: "rh_swap", umurMenit: 12 }, { tabel: "rh_swap2", umurMenit: 2 }] }, cfg);
uji("penulis basi tetap diperingatkan", m.length === 1 && (m[0] ?? "").includes("rh_swap BASI"), m[0]);
m = susunMasalah({ ...dasar, diskBebasPersen: 10 }, cfg);
uji("disk < ambang diperingatkan", m.length === 1 && (m[0] ?? "").startsWith("disk bebas"), m[0]);

const semuaTabel = (x: Array<{ tabel: string }>) => x.map((p) => p.tabel).join(",");
uji("server 28 Sep: arcSwap.aktif=false → arc_swap tidak dipantau",
  semuaTabel(penulisDipantau({ rhSwap: true, arcSwap: false }, [])) === "rh_swap");
uji("arc-swap aktif tapi ditolak jobIzin → tidak dipantau",
  semuaTabel(penulisDipantau({ rhSwap: true, arcSwap: true }, ["arc-swap"])) === "rh_swap");
uji("keduanya hidup & diizinkan → keduanya dipantau",
  semuaTabel(penulisDipantau({ rhSwap: true, arcSwap: true }, ["lain"])) === "rh_swap,arc_swap");

console.log("B. journal_size_limit di SQLite asli (DB sementara)");
function walSesudahReset(batas: number | null): number {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uji-wal-"));
  const f = path.join(dir, "t.db");
  const d = new Database(f);
  d.pragma("journal_mode = WAL");
  d.pragma("wal_autocheckpoint = 0"); // supaya WAL membesar dulu seperti insiden
  if (batas !== null) d.pragma(`journal_size_limit = ${batas}`);
  d.exec("CREATE TABLE t (x BLOB)");
  const ins = d.prepare("INSERT INTO t VALUES (randomblob(4000))");
  d.transaction(() => { for (let i = 0; i < 6000; i++) ins.run(); })(); // ±24 MB ke WAL
  const besar = fs.statSync(`${f}-wal`).size;
  const cp = d.pragma("wal_checkpoint(PASSIVE)") as Array<{ busy: number; log: number; checkpointed: number }>;
  d.prepare("INSERT INTO t VALUES (1)").run(); // penulis berikutnya memulai ulang log → pemotongan
  const sesudah = fs.statSync(`${f}-wal`).size;
  d.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`       batas ${batas ?? "-1"}: berkas ${(besar / MB).toFixed(1)} MB → ${(sesudah / MB).toFixed(2)} MB (checkpoint busy ${cp[0]?.busy}, log ${cp[0]?.log} = ${cp[0]?.checkpointed})`);
  return sesudah;
}
const tanpaBatas = walSesudahReset(null);
uji("tanpa batas: berkas -wal tetap besar sesudah checkpoint lengkap", tanpaBatas > 20 * MB);
const denganBatas = walSesudahReset(1 * MB);
uji("dengan journal_size_limit 1 MB: berkas dipotong ≤ 1 MB oleh penulis berikutnya", denganBatas <= 1 * MB);
uji("batas bot 64 MB (jauh di bawah ambang peringatan 1024 MB)", WAL_BATAS_BERKAS_BYTES === 64 * MB);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
