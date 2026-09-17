// UJI SINTETIS VARIAN DL (DIPLIQ) — tanpa jaringan, tanpa DB nyata.
// Memeriksa bahwa sel yang DIBEKUKAN (docs/riset/hasil-dipliq.md §6 + RANCANGAN-DIPLIQ.md) benar-benar ditegakkan:
// DIP ≥ 40 % dari puncak sejak alert, KONFIRMASI 2 bacaan tanpa low baru, tier likuiditas $150–500k, exit E3
// (TP +30 jual 50 % lalu volume 5 mnt kering 2 interval < 60 % puncak) dan SL diisi di HARGA TERBURUK.
//   npx tsx src2/alat/uji-dipliq.ts
import { cariPemicuDip, putusanKeluarDl, tierDari, tierLolos, vol5mDari, type BacaanDl, type ParamDl, type SnapDl } from "../belajar/dipliq.js";
import { fillSlPaper, fillTpPaper } from "../dagang/posisi.js";

// Ambang BEKU — disalin dari config default; kalau uji ini perlu diubah untuk lulus, selnya sudah bukan sel beku.
const P: ParamDl = {
  dipPct: 40, jendelaMs: 6 * 3600e3, umurMinMs: 30 * 60e3,
  liqMin: 150_000, liqMaks: 500_000, konfirmasiBacaan: 2, ttlMs: 120_000,
  tp1Pct: 30, tp1Porsi: 0.5,
  volJendelaMs: 5 * 60e3, volKeringPct: 60, volBerturut: 2,
  slPct: 35, timeStopMenit: 60,
};
const T0 = Date.UTC(2026, 8, 18, 0, 0, 0);

let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};

/** Deret snapshot per menit dari daftar harga; likuiditas & vol24h opsional (konstan bila angka tunggal). */
function snap(harga: number[], liq: number | Array<number | null> = 250_000, vol24: number | Array<number | null> | null = null): SnapDl[] {
  return harga.map((p, i) => ({
    ts: T0 + i * 60e3, p,
    liq: Array.isArray(liq) ? (liq[i] ?? null) : liq,
    vol24: vol24 === null ? null : Array.isArray(vol24) ? (vol24[i] ?? null) : vol24,
  }));
}

console.log("── 1. Pemicu DIP-40 & konfirmasi 2 bacaan ──");
{
  // naik ke 2.0, jatuh ke 1.1 (−45 % dari puncak), lalu dua bacaan tanpa low baru
  const s = snap([1.0, 1.5, 2.0, 1.1, 1.15, 1.2, 1.3]);
  const h = cariPemicuDip(s, T0, P);
  harap(h !== null, "dip −45 % dengan 2 bacaan naik → memicu");
  harap(h?.konfirmasiTs === s[5]!.ts, "entry di bacaan KE-2 sesudah low (indeks 5), bukan di low", `→ ${h ? (h.konfirmasiTs - T0) / 60e3 : "?"}`);
  harap(Math.abs((h?.dipPct ?? 0) + 45) < 1e-9, "kedalaman dip dihitung dari puncak berjalan (−45 %)", `→ ${h?.dipPct}`);
  harap(h?.puncak === 2.0 && h?.low === 1.1, "puncak & low dilaporkan apa adanya");
}
{
  const s = snap([1.0, 1.5, 2.0, 1.4, 1.45, 1.5]);       // −30 % saja
  harap(cariPemicuDip(s, T0, P) === null, "dip −30 % (< 40 %) TIDAK memicu");
}
{
  const s = snap([1.0, 2.0, 1.1, 1.15]);                  // hanya 1 bacaan konfirmasi
  harap(cariPemicuDip(s, T0, P) === null, "dip cukup dalam tapi baru 1 bacaan → BELUM memicu (butuh 2)");
}
{
  // low baru di tengah fase konfirmasi → penghitung diulang dari low yang baru
  const s = snap([1.0, 2.0, 1.1, 1.15, 1.05, 1.06, 1.07]);
  const h = cariPemicuDip(s, T0, P);
  harap(h?.konfirmasiTs === s[6]!.ts, "low baru saat menunggu → konfirmasi diulang dari low baru", `→ ${h ? (h.konfirmasiTs - T0) / 60e3 : "?"}`);
  harap(h?.low === 1.05, "low yang dipakai adalah low TERBARU (1.05)", `→ ${h?.low}`);
}
{
  // puncak dimulai dari snapshot pertama ≥ alert, bukan dari harga sebelum alert
  const s = snap([5.0, 1.0, 1.2, 1.3, 0.7, 0.71, 0.72]);
  const h = cariPemicuDip(s, T0 + 60e3, P);               // alert pada indeks 1
  harap(h !== null && h.puncak === 1.3, "puncak berjalan dimulai dari snapshot pertama ≥ alert (1.3, bukan 5.0)", `→ ${h?.puncak}`);
}
{
  const s = snap([1.0, 2.0, 1.1, 1.15, 1.2]).map((x, i) => ({ ...x, ts: T0 + i * 3 * 3600e3 }));
  harap(cariPemicuDip(s, T0, P) === null, "bacaan di luar jendela 6 jam diabaikan");
}

console.log("── 2. Tier likuiditas $150–500k pada snapshot KONFIRMASI ──");
{
  const s = snap([1.0, 2.0, 1.1, 1.15, 1.2], [250_000, 250_000, 250_000, 250_000, 120_000]);
  const h = cariPemicuDip(s, T0, P);
  harap(h?.liq === 120_000, "likuiditas diambil dari snapshot KONFIRMASI (bukan dari alert/low)", `→ ${h?.liq}`);
  harap(!tierLolos(h?.liq ?? null, P), "likuiditas $120k → DITOLAK (di bawah $150k)");
}
harap(tierDari(150_000) === "150-500k" && tierLolos(150_000, P), "$150.000 tepat batas bawah → LOLOS (inklusif)");
harap(tierDari(499_999) === "150-500k" && tierLolos(499_999, P), "$499.999 → LOLOS");
harap(tierDari(500_000) === ">=500k" && !tierLolos(500_000, P), "$500.000 → DITOLAK (batas atas eksklusif)");
harap(tierDari(null) === "?" && !tierLolos(null, P), "likuiditas kosong → tier ? dan DITOLAK");

console.log("── 3. Volume 5 mnt dari vol24h ──");
{
  const s = snap([1, 1, 1, 1, 1, 1, 1], 250_000, [1000, 1100, 1200, 1300, 1400, 1600, 1600]);
  const v = vol5mDari(s, P.volJendelaMs);
  harap(v[0] === null && v[4] === null, "4 bacaan pertama tanpa jendela 5 mnt penuh → null (bukan 0)", `→ ${JSON.stringify(v.slice(0, 5))}`);
  harap(v[5] === 600, "vol5m = vol24h(t) − vol24h(t−5 mnt) = 1600 − 1000 = 600", `→ ${v[5]}`);
  harap(vol5mDari(snap([1, 1, 1, 1, 1, 1], 250_000, null), P.volJendelaMs).every((x) => x === null), "vol24h kosong → seluruh deret null");
}

console.log("── 4. Exit E3: TP +30 lalu volume kering ──");
const bacaan = (harga: number[], vol: Array<number | null>): BacaanDl[] => harga.map((h, i) => ({ ts: T0 + i * 60e3, harga: h, vol5m: vol[i] ?? null }));
{
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: false }, bacaan([1.0, 1.2, 1.29], [100, 100, 100]), P);
  harap(k.aksi === null && k.level === 1.3, "puncak +29 % → TP1 BELUM (level +30 % = 1.3)", `→ ${k.aksi}`);
}
{
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: false }, bacaan([1.0, 1.31, 1.25], [100, 100, 100]), P);
  harap(k.aksi === "tp1", "ada bacaan ≥ +30 % → TP1 (walau harga kini sudah turun)");
  harap(fillTpPaper(k.level, k.puncakBacaan, k.hargaKini) === 1.25, "fill TP tidak pernah lebih baik dari level; harga kini lebih rendah dipakai", `→ ${fillTpPaper(k.level, k.puncakBacaan, k.hargaKini)}`);
}
{
  // volume kering TIDAK boleh menjual sebelum TP1 (aturan E3: pemicunya butuh tp1)
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: false }, bacaan([1.0, 1.0, 1.0, 1.0], [1000, 1000, 100, 100]), P);
  harap(k.aksi === null, "volume kering sebelum TP1 → TIDAK keluar (E3 hanya melepas SISA sesudah TP1)");
}
{
  // puncak volume 1000 → 2 interval berturut di bawah 600 (60 %)
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: true }, bacaan([1.0, 1.4, 1.3, 1.2], [500, 1000, 500, 400]), P);
  harap(k.aksi === "volKering", "sesudah TP1, 2 interval berturut < 60 % puncak volume → KELUAR", `→ ${k.detail}`);
}
{
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: true }, bacaan([1.0, 1.4, 1.3, 1.2], [500, 1000, 500, 700]), P);
  harap(k.aksi === null, "hanya 1 interval di bawah 60 % (lalu pulih) → BERTAHAN", `→ ${k.detail}`);
}
{
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: true }, bacaan([1.0, 1.4, 1.3], [null, null, null]), P);
  harap(k.aksi === null && /volume 5 mnt belum ada/.test(k.detail), "deret volume kosong → JANGAN menebak (tidak keluar)", `→ ${k.detail}`);
}
{
  // puncak volume dihitung SEJAK MASUK: lonjakan di tengah menaikkan ambang 60 %
  const k = putusanKeluarDl({ harga: 1.0, tp1Selesai: true }, bacaan([1, 1, 1, 1], [100, 2000, 900, 900]), P);
  harap(k.aksi === "volKering", "puncak volume dipakai = puncak SEJAK MASUK (2000 → ambang 1200)", `→ ${k.detail}`);
}

console.log("── 5. SL −35 % diisi di HARGA TERBURUK ──");
{
  const masuk = 1.0, level = masuk * (1 - P.slPct / 100);
  harap(Math.abs(level - 0.65) < 1e-12, "level SL = harga masuk × (1 − 35 %) = 0.65", `→ ${level}`);
  harap(fillSlPaper(level, 0.50) === 0.50, "penembusan dalam antara dua tik → diisi di bacaan TERBURUK (0.50), bukan rapi di 0.65");
  harap(fillSlPaper(level, 0.80) === 0.65, "bacaan terburuk masih di atas level → diisi di level (0.65)");
  harap(fillSlPaper(level, 0) === 0.65, "tanpa bacaan terburuk → level apa adanya");
}

console.log(`\n${gagal === 0 ? "✅ SEMUA LULUS" : "❌ ADA YANG GAGAL"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
