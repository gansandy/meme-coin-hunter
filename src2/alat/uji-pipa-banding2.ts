// UJI PIPA-BANDING-2 — hasil 24 j berbasis CAKUPAN, empat label keputusan, rekap per TOKEN UNIK, bukan-as-of dikeluarkan.
// Fixture = dua kasus probe PM di astra/usulan/20260919-banding-results.json (hasil LAMA "actual" tidak boleh terulang).
//   npx tsx src2/alat/uji-pipa-banding2.ts
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { HASIL24_PASTI, OPSI_HASIL24, VERSI_BANDING, hasil24, labelKita, labelMereka, rekapBanding, rincianHasil24, teksBanding, vonisBerbeda, type Titik } from "../pipa/bandingBadi.js";
import * as modulBanding from "../pipa/bandingBadi.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000; const JAM = 3600e3;

console.log("\n1. Fixture probe PM (astra/usulan/20260919-banding-results.json)");
{
  const fx = JSON.parse(readFileSync(new URL("../../astra/usulan/20260919-banding-results.json", import.meta.url), "utf8")) as Array<{ case: string; actual: string; expected: string }>;
  harap(fx.length === 2 && fx[0]!.actual === "DATAR" && fx[1]!.actual === "TURUN_50", "fixture terbaca: hasil LAMA = DATAR & TURUN_50");
  // masukan persis banding-probe.mjs
  const r1 = rincianHasil24([{ ts: 60_000, hi: 101, lo: 99 }], 100, 0)!;
  harap(r1.label === "UNKNOWN" && r1.label !== fx[0]!.actual && r1.cakupan.nTitik === 1 && /bukan DATAR/.test(r1.alasan), `kasus 1 "${fx[0]!.case.slice(0, 40)}…" → ${r1.label} (lama ${fx[0]!.actual}); ${r1.alasan}`);
  const r2 = rincianHasil24([{ ts: 60_000, hi: 160, lo: 40 }], 100, 0)!;
  harap(r2.label === "AMBIGUOUS" && r2.label !== fx[1]!.actual && r2.batas?.optimis === "NAIK_1_5X" && r2.batas?.konservatif === "TURUN_50" && /BUKAN fakta/.test(r2.alasan), `kasus 2 "${fx[1]!.case}" → ${r2.label} + batas optimis/konservatif (lama ${fx[1]!.actual})`);
  harap(!HASIL24_PASTI.includes(r1.label) && !HASIL24_PASTI.includes(r2.label), "keduanya BUKAN hasil pasti → tidak pernah masuk pembilang cakupan");
}

console.log("\n2. Cakupan: celah, sensor, urutan");
{
  const P = Date.UTC(2026, 8, 19); const t = (menit: number, hi: number, lo = hi): Titik => ({ ts: P + menit * MENIT, hi, lo });
  const rapat = (sampaiJam: number, harga: (m: number) => number): Titik[] => Array.from({ length: Math.floor((sampaiJam * 60) / 60) }, (_, i) => t((i + 1) * 60, harga((i + 1) * 60)));
  harap(hasil24(rapat(24, () => 1.05), 1, P) === "DATAR" && hasil24(rapat(24, (m) => (m === 600 ? 1.3 : 1)), 1, P) === "TENGAH", "24 titik per jam, tanpa celah → DATAR / TENGAH sah");
  const terpotong = rincianHasil24(rapat(10, () => 1.05), 1, P)!;
  harap(terpotong.label === "CENSORED" && terpotong.cakupan.terliputJam === 10 && terpotong.batas === null, `data berhenti di jam ke-10 → CENSORED (terliput ${terpotong.cakupan.terliputJam} j), bukan DATAR`);
  const bolong = [...rapat(4, () => 1), ...rapat(24, () => 1).filter((x) => x.ts > P + 12 * JAM)];
  harap(hasil24(bolong, 1, P) === "CENSORED", "celah 8 jam di tengah tanpa kejadian → CENSORED");
  const slSesudahCelah = rincianHasil24([t(30, 1), t(60, 1), t(600, 0.4)], 1, P)!;
  harap(slSesudahCelah.label === "CENSORED" && slSesudahCelah.batas?.optimis === "NAIK_1_5X", "SL teramati SESUDAH celah 9 jam → CENSORED + batas (TP bisa terjadi di dalam celah) — bukan TURUN_50 faktual");
  harap(hasil24([t(30, 1), t(90, 1.6)], 1, P) === "NAIK_1_5X" && hasil24([t(30, 1), t(90, 0.45), t(1200, 3)], 1, P) === "TURUN_50", "kejadian pasti SEBELUM celah = faktual walau sisa hari kosong");
  harap(hasil24([t(30, 1.2), t(60, 1.7, 0.4)], 1, P) === "AMBIGUOUS" && hasil24([t(30, 0.45), t(60, 1.7, 0.4)], 1, P) === "TURUN_50", "AMBIGUOUS hanya bila lilin PERTAMA yang menentukan memuat keduanya");
  harap(rincianHasil24([], 1, P) === null && rincianHasil24([t(10, 1)], null, P) === null && rincianHasil24([t(10, 1)], 0, P) === null, "tanpa titik / tanpa harga dasar → null");
  harap(OPSI_HASIL24.minTitik === 6 && OPSI_HASIL24.celahMaksMenit === 180, "ambang cakupan = nilai beku");
}

console.log("\n3. Empat label; AMATI ≠ HINDARI");
{
  harap(labelMereka("LAYAK") === "BUY" && labelMereka("AMATI") === "AMATI" && labelMereka("HINDARI") === "REJECT" && labelMereka("TANPA_VONIS") === "UNKNOWN", "mereka: LAYAK→BUY · AMATI→AMATI · HINDARI→REJECT · tanpa vonis→UNKNOWN");
  harap(labelKita("LOLOS") === "AMATI" && labelKita("TOLAK") === "REJECT" && labelKita("UNKNOWN") === "UNKNOWN", "kita: LOLOS saringan = AMATI/plan bersyarat (TIDAK PERNAH BUY)");
  harap(vonisBerbeda("AMATI", "LOLOS") === false && vonisBerbeda("HINDARI", "LOLOS") === true && vonisBerbeda("AMATI", "TOLAK") === true && vonisBerbeda("LAYAK", "LOLOS") === false, "AMATI + plan bersyarat kita TIDAK dihitung pertentangan (dulu: AMATI = tidak meloloskan)");
  harap(vonisBerbeda("TANPA_VONIS", "LOLOS") === null && vonisBerbeda("HINDARI", "UNKNOWN") === null, "UNKNOWN di salah satu sisi → null");
  harap(!("siapaBenar" in modulBanding), "fungsi siapaBenar DIHAPUS dari modul");
}

console.log("\n4. Rekap: token unik, aturan lama dipisah, bukan as-of keluar");
{
  const b = (kunci: string, pada: number, vm: string, vk: string, hasil: string | null, versiHasil: string | null = VERSI_BANDING, tahap = 24) => ({ kunci, pada, vm, vk, hasil, versiHasil, tahap });
  const r = rekapBanding([b("solana|A", 1, "HINDARI", "LOLOS", "NAIK_1_5X"), b("solana|A", 2, "HINDARI", "LOLOS", "TURUN_50"), b("solana|A", 3, "HINDARI", "LOLOS", "TURUN_50"), b("solana|B", 1, "HINDARI", "LOLOS", "CENSORED"), b("solana|C", 1, "HINDARI", "LOLOS", "DATAR", null), b("solana|D", 1, "AMATI", "LOLOS", null, null, 6)]);
  const rj = r.find((x) => x.mereka === "REJECT" && x.kita === "AMATI")!;
  harap(rj.nToken === 3 && rj.nEvaluasi === 5 && rj.hasil.NAIK_1_5X === 1 && !rj.hasil.TURUN_50, "3 evaluasi token A = 1 token; hasil = evaluasi as-of PERTAMA (evaluasi ulang tidak menggandakan)");
  harap(rj.hasil.CENSORED === 1 && rj.hasil.ATURAN_LAMA === 1 && rj.nPasti === 1, "CENSORED & hasil aturan lama TIDAK masuk hasil pasti (cakupan 1/3)");
  harap(r.find((x) => x.mereka === "AMATI")!.hasil.BELUM_MATANG === 1, "AMATI punya baris sendiri (tidak digabung REJECT)");

  const db = new Database(":memory:"); jalankanMigrasiKe(db);
  const KINI = Date.UTC(2026, 8, 19, 12);
  const sisip = (ca: string, o: { bukanAsOf?: number; hasil?: string | null; versi?: string | null; vm?: string }) => db.prepare(
    "INSERT INTO badi_banding (pesan_id, pada, ca, chain, duluan, dibuat, status, vonis_norm_mereka, vonis_norm_kita, vonis_beda, bukan_asof, ukur_tahap, hasil_24j, versi_hasil, benar_24j, beda_utama) VALUES (?, ?, ?, 'solana', 'tak-terlihat', ?, 'SELESAI', ?, 'LOLOS', 1, ?, 24, ?, ?, ?, 'AMBANG_BEDA')")
    .run(Math.floor(Math.random() * 1e9), KINI - 30 * JAM, ca, KINI, o.vm ?? "HINDARI", o.bukanAsOf ?? 0, o.hasil ?? null, o.versi ?? null, o.versi ? null : "KITA");
  sisip("TokenSatu1111111111111111111111111111111111", { hasil: "NAIK_1_5X", versi: VERSI_BANDING });
  sisip("TokenSATU1111111111111111111111111111111111", { hasil: "AMBIGUOUS", versi: VERSI_BANDING });   // Solana peka huruf → token BERBEDA
  sisip("TokenLama1111111111111111111111111111111111", { hasil: "DATAR", versi: null });
  sisip("TokenSusul111111111111111111111111111111111", { bukanAsOf: 1, hasil: "NAIK_1_5X", versi: VERSI_BANDING });
  const teks = teksBanding(db, KINI);
  harap(/3 TOKEN UNIK dari 3 evaluasi; 1 evaluasi bukan as-of DIKELUARKAN/.test(teks), "bukan as-of keluar dari rekap; dua CA Solana beda huruf = dua token");
  harap(/REJECT × 🟡AMATI: 3 token .*NAIK_1_5X 1 · AMBIGUOUS 1 · ATURAN_LAMA 1\] cakupan 33 %/.test(teks), "tabel: hasil deskriptif + cakupan; hasil aturan lama dipisah");
  harap(!/kita benar|mereka benar|\(benar:/.test(teks) && /aturan lama, tanpa cek cakupan/.test(teks), "tidak ada 'siapa benar' walau kolom lama benar_24j terisi; baris lama berlabel");
  harap(VERSI_BANDING === "PIPA-BANDING-2" && aturanAktif("PIPA-BANDING")?.versi === "PIPA-BANDING-2", "versi terdaftar & aktif");
}

console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
process.exit(gagal === 0 ? 0 : 1);
