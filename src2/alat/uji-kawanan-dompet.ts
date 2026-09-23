// UJI KAWANAN DOMPET (24 Sep 2026) — fungsi murni simulasi gaya masuk & detektor kawanan. Tanpa jaringan.
//   npx tsx src2/alat/uji-kawanan-dompet.ts
import { simulasi, cariKawanan } from "../belajar/kawananDompet.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const a = { slPct: 20, tp1Pct: 40, tp1Porsi: 0.5, trailPct: 25, batasJam: 6, biayaPct: 0 };
const T = 1_790_000_000; // detik
const L = (xs: Array<[number, number, number, number]>) => xs.map(([o, h, l, c], i) => ({ ts: T + i * 30, open: o, high: h, low: l, close: c }));
const now = (T + 10 * 3600) * 1000;

console.log("== simulasi ==");
{
  // naik 1 → 1,5 (TP1), puncak 3, turun ke 2 (trailing −25 % dari 3 = 2,25)
  const lil = L([[1, 1.05, 0.98, 1.02], [1.02, 1.5, 1.0, 1.45], [1.45, 3, 1.4, 2.9], [2.9, 2.95, 2.0, 2.1]]);
  const k = simulasi(lil, T * 1000, 1, 0, a, now);
  uji("kejar: TP1 +40 % (50 %) lalu trailing 2,25 → 0,7 + 1,125 = 1,825×", Math.abs((k.hasilX ?? 0) - 1.825) < 1e-9 && k.alasan === "trailing", k);
  const turun = simulasi(L([[1, 1.1, 0.7, 0.75]]), T * 1000, 1, 0, a, now);
  uji("kejar: langsung jatuh → SL −20 % = 0,8×", Math.abs((turun.hasilX ?? 0) - 0.8) < 1e-9 && turun.alasan === "SL", turun);
  // pullback 15 %: puncak 2 sesudah sinyal → limit 1,7; lilin berikut low 1,6 → masuk 1,7; lalu naik ke 2,5 (TP1 = 2,38)
  const pb = simulasi(L([[1, 2, 1, 1.9], [1.9, 1.95, 1.6, 1.8], [1.8, 2.5, 1.75, 2.4]]), T * 1000, 1, 15, a, now);
  uji("pb15: masuk di 1,7 (−15 % dari puncak 2)", Math.abs((pb.hargaMasuk ?? 0) - 1.7) < 1e-9, pb);
  const tanpa = simulasi(L([[1, 1.2, 1.1, 1.15], [1.15, 1.3, 1.2, 1.25]]), T * 1000, 1, 25, a, now);
  uji("pb25 tanpa koreksi dalam 60 mnt → tidak masuk", !tanpa.masuk && tanpa.selesai, tanpa);
  const biaya = simulasi(L([[1, 1.1, 0.7, 0.75]]), T * 1000, 1, 0, { ...a, biayaPct: 2.5 }, now);
  uji("biaya 2,5 % dikurangkan", Math.abs((biaya.hasilX ?? 0) - 0.775) < 1e-9, biaya);
}

console.log("== cariKawanan ==");
{
  const M = 60_000, t0 = 1_790_000_000_000;
  const beli = [
    { w: "A", label: "jijo", token: "X", ts: t0, harga: 1, sumber: "helius" },
    { w: "A", label: "jijo", token: "X", ts: t0 + M, harga: 1.1, sumber: "helius" },   // beli ulang wallet sama → tidak dihitung
    { w: "B", label: "GUjY", token: "X", ts: t0 + 8 * M, harga: 1.3, sumber: "helius" },
    { w: "C", label: "Rils", token: "Y", ts: t0, harga: 1, sumber: "helius" },
    { w: "D", label: "Game", token: "Y", ts: t0 + 30 * M, harga: 2, sumber: "degentape" }, // di luar jendela 10 mnt
  ];
  const k = cariKawanan(beli, 2, 10);
  uji("token X: 2 wallet berbeda dalam 8 mnt → sinyal saat wallet ke-2", k.length === 1 && k[0]!.token === "X" && k[0]!.ts === t0 + 8 * M && k[0]!.harga === 1.3, k);
  uji("token Y: selisih 30 mnt → bukan kawanan", !k.some((x) => x.token === "Y"));
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
