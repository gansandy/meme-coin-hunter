export interface Titik { ts: number; hi: number; lo: number }
export type Hasil24 = "NAIK_1_5X" | "TURUN_50" | "DATAR" | "TENGAH";
/** MURNI. Kelipatan maks & min dari `dasar` dalam (pada, pada + jam]. null = tidak ada titik harga. */
export function labelKali(titik: Titik[], dasar: number | null, pada: number, jam: number): { maks: number; min: number } | null {
  if (dasar === null || !(dasar > 0)) return null;
  const t = titik.filter((x) => x.ts > pada && x.ts <= pada + jam * 3600e3 && x.hi > 0 && x.lo > 0);
  if (!t.length) return null;
  return { maks: Math.max(...t.map((x) => x.hi)) / dasar, min: Math.min(...t.map((x) => x.lo)) / dasar };
}
/**
 * MURNI. DEFINISI (tertulis, sederhana): NAIK_1_5X = harga menyentuh ≥ 1,5× SEBELUM −50 %; TURUN_50 = −50 % lebih dulu (lilin
 * yang memuat keduanya dihitung TURUN dulu — konservatif); DATAR = maks < 1,2× tanpa −50 %; TENGAH = 1,2–1,5× (tidak ada yang benar).
 */
export function hasil24(titik: Titik[], dasar: number | null, pada: number): Hasil24 | null {
  if (dasar === null || !(dasar > 0)) return null;
  const t = titik.filter((x) => x.ts > pada && x.ts <= pada + 24 * 3600e3 && x.hi > 0 && x.lo > 0).sort((a, b) => a.ts - b.ts);
  if (!t.length) return null;
  let maks = 0;
  for (const x of t) { if (x.lo / dasar <= 0.5) return "TURUN_50"; if (x.hi / dasar >= 1.5) return "NAIK_1_5X"; maks = Math.max(maks, x.hi / dasar); }
  return maks < 1.2 ? "DATAR" : "TENGAH";
}
/** MURNI. Pihak yang MELOLOSKAN benar bila NAIK_1_5X; pihak yang TIDAK meloloskan benar bila TURUN_50 / DATAR. Hanya untuk vonis berbeda. */
export function siapaBenar(m: VonisMereka, k: VonisKita, h: Hasil24 | null): "KITA" | "MEREKA" | "TAK_ADA" | null {
  if (h === null || vonisBerbeda(m, k) !== true) return null;
  if (h === "TENGAH") return "TAK_ADA";
  const lolosBenar = h === "NAIK_1_5X";
  return (k === "LOLOS") === lolosBenar ? "KITA" : "MEREKA";
}

