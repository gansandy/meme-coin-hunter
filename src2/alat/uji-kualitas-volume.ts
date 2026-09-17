// ============================================================================
// UJI SINTETIS `keputusan/kualitasVolume.ts` (VOLUME-1) — 18 Sep 2026.
//   npx tsx src2/alat/uji-kualitas-volume.ts
// Deret swap dikarang supaya JAWABANNYA DIKETAHUI lebih dulu: organik, wash (sirkular), bot pump,
// fee tidak diketahui → UNKNOWN, union wallet (bukan penjumlahan per bin), dan depth AS-OF.
// ============================================================================
import { kualitasVolume, barisVolume, NILAI_VOLUME, VERSI_VOLUME, type SwapVol, type MasukanVolume } from "../keputusan/kualitasVolume.js";
import { ATURAN_BEKU, hashAturan, versiEfektif } from "../keputusan/aturanVersi.js";
import type { TitikDepth } from "../keputusan/depthAsOf.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); }
  else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};

const T0 = Date.UTC(2026, 8, 18, 0, 0, 0);
const DEPTH: TitikDepth[] = [
  { ts: T0 - 3_600_000, depthUsd: 50_000 },
  { ts: T0 - 60_000, depthUsd: 100_000 },     // depth AS-OF T0 = 100k
  { ts: T0 + 3_600_000, depthUsd: 900_000 },  // perubahan SESUDAH T0 tidak boleh terpakai
];
const dasar = (sw: SwapVol[], x: Partial<MasukanVolume> = {}): MasukanVolume => ({
  swap: sw, t0: T0, t1: T0 + 60 * 60_000, depth: DEPTH, poolLahirPada: T0 - 48 * 3_600_000,
  feeNominalPpm: 10_000, feeNominalSumber: "uji", ...x,
});

// ---------------------------------------------------------------------------
console.log("\n1. ORGANIK — banyak wallet berbeda, fee ≈ nominal, harga naik seiring volume");
{
  const sw: SwapVol[] = [];
  let harga = 1;
  for (let i = 0; i < 120; i++) {
    harga *= 1.004;
    sw.push({ ts: T0 + i * 25_000, wallet: `org${i}`, arah: i % 5 === 4 ? 0 : 1, usd: 400, feeUsd: 4, feePpm: 10_000, harga });
  }
  const h = kualitasVolume(dasar(sw));
  ok("kelas = organik", h.kelas === "organik", `${h.kelas} · ${h.bukti.join(" | ")}`);
  ok("walletPerSwap = 1,00", h.metrik.walletPerSwap === 1);
  ok("depth as-of T0 = 100.000 (bukan 900.000 yang muncul belakangan)", h.metrik.depthAwalUsd === 100_000, String(h.metrik.depthAwalUsd));
  ok("harga bergerak positif", (h.metrik.dHargaPct ?? 0) > 0);
  ok("cakupan penuh", h.cakupan >= 0.99, String(h.cakupan));
  ok("baris kartu terbentuk", (barisVolume(h) ?? "").startsWith("Volume: 🟢 organik"));
}

// ---------------------------------------------------------------------------
console.log("\n2. WASH — 4 wallet saling jual-beli, fee 0 padahal nominal 10.000 ppm, harga diam");
{
  const sw: SwapVol[] = [];
  const w = ["A", "B", "C", "D"];
  // tiap wallet beli lalu jual (flip), dan pasangan A⟷B / C⟷D saling mengambil sisi berlawanan.
  for (let i = 0; i < 160; i++) {
    sw.push({
      ts: T0 + i * 15_000, wallet: w[Math.floor(i / 2) % 4] as string, arah: (i % 2 === 0 ? 1 : 0) as 1 | 0,
      usd: 2_000, feeUsd: 0, feePpm: 0, harga: 1 + (i % 2) * 0.0005,
    });
  }
  const h = kualitasVolume(dasar(sw));
  ok("kelas = wash", h.kelas === "wash", `${h.kelas} · ${h.bukti.join(" | ")}`);
  ok("feeRasio = 0 (fee nol padahal nominal > 0)", h.metrik.feeRasio === 0, String(h.metrik.feeRasio));
  ok("walletPerSwap rendah", (h.metrik.walletPerSwap ?? 1) <= 0.35, String(h.metrik.walletPerSwap));
  ok("sirkularitas terdeteksi", (h.metrik.sirkular ?? 0) >= 0.35, String(h.metrik.sirkular));
  ok("pasangan timbal balik > 0", (h.metrik.pasanganTimbalBalik ?? 0) > 0, String(h.metrik.pasanganTimbalBalik));
  ok("komponen graf memuat ≥ 3 wallet", (h.metrik.komponenTerbesarWallet ?? 0) >= 3, String(h.metrik.komponenTerbesarWallet));
  ok("volume besar tapi harga hampir diam", (h.metrik.gerakPerPctDepth ?? 9) <= 0.15, String(h.metrik.gerakPerPctDepth));
}

// ---------------------------------------------------------------------------
console.log("\n3. BOT PUMP — 60 swap dalam 5 detik pertama umur pool");
{
  const lahir = T0;
  const sw: SwapVol[] = [];
  for (let i = 0; i < 60; i++) {
    sw.push({ ts: T0 + Math.floor(i / 12) * 1_000 + (i % 12) * 20, wallet: `bot${i % 3}`, arah: 1, usd: 900, feePpm: 0, harga: 1 + i * 0.02 });
  }
  for (let i = 0; i < 40; i++) {
    sw.push({ ts: T0 + 120_000 + i * 10_000, wallet: `org${i}`, arah: (i % 3 === 0 ? 0 : 1) as 1 | 0, usd: 60, feePpm: 10_000, harga: 2 - i * 0.01 });
  }
  const h = kualitasVolume(dasar(sw, { poolLahirPada: lahir }));
  ok("kelas = bot_pump", h.kelas === "bot_pump", `${h.kelas} · ${h.bukti.join(" | ")}`);
  ok("≥ 50 % volume di 60 dtk pertama", (h.metrik.bagianVolDetikPertama ?? 0) >= 0.5, String(h.metrik.bagianVolDetikPertama));
  ok("burst ≥ 5 swap/dtk", h.metrik.burstMaksPerDetik >= 5, String(h.metrik.burstMaksPerDetik));
  ok("umur pool ≤ 15 mnt", (h.metrik.umurPoolMenit ?? 99) <= 15, String(h.metrik.umurPoolMenit));
}

// ---------------------------------------------------------------------------
console.log("\n4. FEE TIDAK DIKETAHUI → feeRasio UNKNOWN (jangan tebak)");
{
  const sw: SwapVol[] = [];
  for (let i = 0; i < 80; i++) sw.push({ ts: T0 + i * 40_000, wallet: `x${i}`, arah: 1, usd: 100, harga: 1 + i * 0.001 });
  const h = kualitasVolume(dasar(sw, { feeNominalPpm: null }));
  ok("feeRasio null", h.metrik.feeRasio === null);
  ok("alasan dicatat, bukan diisi nol", (h.metrik.feeAlasanNull ?? "").length > 0, String(h.metrik.feeAlasanNull));
  ok("cakupan turun di bawah 1", h.cakupan < 1, String(h.cakupan));

  // tarif pool KONSTAN = tautologis → tetap null, bukan 1,00
  const sw2 = sw.map((s) => ({ ...s, feePpm: 10_000 }));
  const h2 = kualitasVolume(dasar(sw2, { feeNominalPpm: 10_000 }));
  ok("tarif pool konstan → feeRasio null (tautologis)", h2.metrik.feeRasio === null, String(h2.metrik.feeRasio));
  ok("alasan menyebut tautologis", (h2.metrik.feeAlasanNull ?? "").includes("tautologis"));

  // tarif BERVARIASI → terukur
  const sw3 = sw.map((s, i) => ({ ...s, feePpm: i % 2 === 0 ? 10_000 : 0 }));
  const h3 = kualitasVolume(dasar(sw3, { feeNominalPpm: 10_000 }));
  ok("tarif bervariasi → feeRasio ≈ 0,50", h3.metrik.feeRasio !== null && Math.abs((h3.metrik.feeRasio ?? 0) - 0.5) < 0.02, String(h3.metrik.feeRasio));
}

// ---------------------------------------------------------------------------
console.log("\n5. CAKUPAN RENDAH / DATA KURANG → UNKNOWN, bukan tebakan");
{
  const sw: SwapVol[] = [];
  for (let i = 0; i < 80; i++) sw.push({ ts: T0 + i * 40_000, wallet: null, arah: 1, usd: null, harga: null });
  const h = kualitasVolume(dasar(sw, { depth: [], feeNominalPpm: null, poolLahirPada: null }));
  ok("kelas = unknown", h.kelas === "unknown", h.kelas);
  ok("skor 0", h.skor === 0);
  ok("bukti menyebut cakupan", h.bukti.some((b) => b.includes("cakupan")), h.bukti.join(" | "));
  ok("baris kartu menunjukkan ❔", (barisVolume(h) ?? "").includes("❔"));

  const sedikit = kualitasVolume(dasar(sw.slice(0, 10)));
  ok("swap < 30 → unknown", sedikit.kelas === "unknown");
}

// ---------------------------------------------------------------------------
console.log("\n6. UNION WALLET — wallet yang sama di banyak bin dihitung SEKALI");
{
  // 100 swap, hanya 10 wallet, tiap wallet muncul di 10 'bin' berbeda.
  const sw: SwapVol[] = [];
  for (let i = 0; i < 100; i++) sw.push({ ts: T0 + i * 30_000, wallet: `u${i % 10}`, arah: 1, usd: 100, feePpm: 10_000, harga: 1 + i * 0.002 });
  const h = kualitasVolume(dasar(sw));
  ok("walletUnik = 10 (union), bukan 100", h.metrik.walletUnik === 10, String(h.metrik.walletUnik));
  ok("walletPerSwap = 0,10", Math.abs((h.metrik.walletPerSwap ?? 0) - 0.1) < 1e-9, String(h.metrik.walletPerSwap));
}

// ---------------------------------------------------------------------------
console.log("\n7. RASIO WALLET BARU & sirkularitas hanya-searah (bukan wash)");
{
  const sw: SwapVol[] = [];
  for (let i = 0; i < 90; i++) sw.push({ ts: T0 + i * 30_000, wallet: `n${i}`, arah: 1, usd: 200, feePpm: 10_000, harga: 1 + i * 0.003 });
  const sebelum = new Set(Array.from({ length: 80 }, (_, i) => `n${i}`));
  const h = kualitasVolume(dasar(sw, { walletSebelum: sebelum }));
  ok("rasio wallet baru ≈ 0,11", Math.abs((h.metrik.walletBaruRasio ?? 0) - 10 / 90) < 1e-6, String(h.metrik.walletBaruRasio));
  ok("wallet baru kurang → bukan organik", h.kelas !== "organik", h.kelas);
  ok("dan bukan wash (wallet banyak, tak berputar)", h.kelas !== "wash", h.kelas);

  const h2 = kualitasVolume(dasar(sw, { walletSebelum: null }));
  ok("tanpa daftar sebelum → rasio UNKNOWN, syarat tidak menggagalkan organik", h2.metrik.walletBaruRasio === null && h2.kelas === "organik", h2.kelas);
}

// ---------------------------------------------------------------------------
console.log("\n8. KLASTER PENDANAAN menyatukan komponen graf");
{
  const sw: SwapVol[] = [];
  for (let i = 0; i < 100; i++) sw.push({ ts: T0 + i * 20_000, wallet: `f${i % 6}`, arah: (i % 2) as 1 | 0, usd: 500, feePpm: 10_000, harga: 1 });
  const dana = new Map<string, string>(Array.from({ length: 6 }, (_, i) => [`f${i}`, "payer1"] as [string, string]));
  const h = kualitasVolume(dasar(sw, { pendanaan: dana }));
  ok("komponen memuat 6 wallet sepenuhnya", h.metrik.komponenTerbesarWallet === 6, String(h.metrik.komponenTerbesarWallet));
  ok("komponen memegang 100 % volume", Math.abs((h.metrik.komponenTerbesarBagianVol ?? 0) - 1) < 1e-9, String(h.metrik.komponenTerbesarBagianVol));
  ok("bukti menyebut klaster pendanaan", h.bukti.some((b) => b.includes("klaster pendanaan")), h.bukti.join(" | "));
}

// ---------------------------------------------------------------------------
console.log("\n9. WALLET = ROUTER (Arc) → metrik wallet UNKNOWN, bukan 'satu orang'");
{
  const sw: SwapVol[] = [];
  for (let i = 0; i < 100; i++) sw.push({ ts: T0 + i * 30_000, wallet: null, arah: (i % 3 === 0 ? 0 : 1) as 1 | 0, usd: 300, feePpm: 10_000, harga: 1 + i * 0.004 });
  const h = kualitasVolume(dasar(sw));
  ok("walletPerSwap null", h.metrik.walletPerSwap === null);
  ok("sirkular null", h.metrik.sirkular === null);
  ok("tidak dilabeli wash karena 'satu wallet'", h.kelas !== "wash", h.kelas);
  ok("bukti menjelaskan router ≠ wallet", h.bukti.some((b) => b.includes("router")), h.bukti.join(" | "));
}

// ---------------------------------------------------------------------------
console.log("\n10. AMBANG BEKU terdaftar & tidak drift");
{
  const beku = ATURAN_BEKU.find((a) => a.nama === "VOLUME" && a.aktif);
  ok("VOLUME-1 terdaftar di aturanVersi", !!beku && beku.versi === VERSI_VOLUME, beku?.versi);
  ok("nilai kode == nilai beku (tanpa +drift)", versiEfektif("VOLUME", NILAI_VOLUME) === VERSI_VOLUME, versiEfektif("VOLUME", NILAI_VOLUME));
  ok("hash stabil", !!beku && hashAturan(beku.nilai) === hashAturan(NILAI_VOLUME));
  ok("kasus desain yang sudah dilihat dicatat", !!beku && beku.kasusDesainDilihat.includes("ALLINU"));
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA GAGAL"}: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
