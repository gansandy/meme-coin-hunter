// PRATINJAU EVALUATOR HARIAN + LAPORAN DIREKTUR DI ATAS DB PRODUKSI — HANYA BACA (28 Sep 2026, P3). DB dibuka `readonly`
// (penulisan apa pun gagal), tidak menyimpan evaluasi_harian, tidak mengirim Telegram. Kejadian GMGN & lag loop hanya ada di
// proses bot, jadi di sini kosong.   nice -n 15 npx tsx src2/alat/pratinjau-evaluator.ts [data/hunter.db] [menit laporan direktur]
import Database from "better-sqlite3";
import path from "node:path";
import { _pakaiDbUntukUji } from "../db/database.js";
import { hitungEvaluasi, susunEvaluasi, kumpulIsiDirektur, susunLaporanDirektur } from "../belajar/laporanDirektur.js";

const d = new Database(path.resolve(process.argv[2] ?? "data/hunter.db"), { readonly: true, fileMustExist: true });
_pakaiDbUntukUji(d);
const now = Date.now();
const t0 = Date.now();
const hs = hitungEvaluasi(d, now);
console.log(susunEvaluasi(new Date(now + 7 * 3_600_000).toISOString().slice(0, 10), hs).replace(/<[^>]+>/g, ""));
console.log(`\n(${hs.length} kelompok, ${Date.now() - t0} ms)`);
const menit = Number(process.argv[3] ?? 30);
const isi = kumpulIsiDirektur(d, now - menit * 60_000, now, { gmgn: [], loop: { pada: now, sampel: 0, p50: 0, p95: 0, maks: 0, diAtasAmbang: 0 }, maksLoopLalu: 0 });
console.log(`\n--- LAPORAN DIREKTUR ${menit} mnt terakhir (tanpa GMGN/loop) ---`);
console.log((susunLaporanDirektur(isi) ?? "(tanpa isi berarti — tidak dikirim)").replace(/<[^>]+>/g, ""));
