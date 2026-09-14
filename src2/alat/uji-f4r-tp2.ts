// Uji MURNI TP2 + moonbag tanpa SL pada keputusan exit F4R (user 14 Sep 2026: "setelah TP1, jika mencapai 170% segera TP2
// 50%-nya dan sisakan moonbag tanpa SL setelah TP2"). Tanpa DB, tanpa jaringan.
//   npx tsx src2/alat/uji-f4r-tp2.ts
import { putuskanExitF4R, type KonfigExitF4R, type MasukanExitF4R, type RunnerUntukExit } from "../runner/exitF4R.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void {
  console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`);
  if (!ok) gagal++;
}
const C: KonfigExitF4R = {
  lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, bufferSwingPct: 3, skorTahan: 65,
  keluarDistribusiHanyaSaatRugi: true, tp1Pct: 43, tp1Porsi: 0.4, timeStopMenit: 240, minNaikPct: 10, minMenitState: 4,
  tp2Pct: 170, tp2Porsi: 0.5, moonbagTanpaSl: true,
};
const m = (harga: number, ubah: Partial<MasukanExitF4R> = {}): MasukanExitF4R => ({
  entry: 1, harga, umurMenit: 30, tp1Selesai: true, tp2Selesai: false, slKini: 1.12, runner: null,
  naikKonfirmasi: (t) => harga >= t, turunKonfirmasi: (b) => harga <= b, ...ubah,
});
const mati = { state: "DEAD", skor: 20, dataCukup: true, struktur: { swingLowTerakhir: null, higherLowTerakhir: null, higherLow: null, breakdown: true, reclaim: false } } as unknown as RunnerUntukExit;

console.log("TP2 + moonbag tanpa SL");
let k = putuskanExitF4R(m(2.7), C);
harap(k.aksi === "jual" && k.porsi === 0.5 && k.label === "TP2+170%", `sesudah TP1, harga +170% → jual 50% dari sisa (${k.label} ${k.porsi})`);
k = putuskanExitF4R(m(2.69), C);
harap(k.aksi === "tahan", "harga +169% → belum TP2");
k = putuskanExitF4R(m(2.7, { tp1Selesai: false }), C);
harap(k.aksi === "jual" && k.label === "TP+43%", "TP1 belum → TP1 lebih dulu walau harga sudah +170%");
k = putuskanExitF4R(m(0.05, { tp2Selesai: true }), C);
harap(k.aksi === "tahan" && k.slBaru === null, "sesudah TP2, harga −95% → moonbag TETAP dipegang, SL kosong");
k = putuskanExitF4R(m(0.4, { tp2Selesai: true, runner: mati, umurMenit: 60 }), C);
harap(k.aksi === "tahan", "sesudah TP2, state DEAD → tetap dipegang");
k = putuskanExitF4R(m(1.0, { tp2Selesai: true, umurMenit: 5000 }), C);
harap(k.aksi === "tahan", "sesudah TP2, umur 5000 mnt tanpa naik → tidak ada time stop");
k = putuskanExitF4R(m(2.7, { tp2Selesai: true }), C);
harap(k.aksi === "tahan", "sesudah TP2, harga masih +170% → tidak jual TP2 kedua kali");

console.log("Perilaku lama tetap (TP2 mati / chain lain)");
const lama: KonfigExitF4R = { ...C, tp2Pct: null, moonbagTanpaSl: false };
k = putuskanExitF4R(m(2.7), lama);
harap(k.aksi === "tahan", "tp2Pct null → +170% tidak menjual");
k = putuskanExitF4R(m(1.1), lama);
harap(k.aksi === "jual" && k.label === "SL_LANTAI_TP1", "tp2Pct null → lantai sesudah TP1 (BEP+12%) tetap menjual");
k = putuskanExitF4R(m(1.1, { tp2Selesai: true }), { ...C, moonbagTanpaSl: false });
harap(k.aksi === "jual" && k.label === "SL_LANTAI_TP1", "TP2 selesai tapi moonbagTanpaSl=false → lantai tetap berlaku");
const tanpaField: KonfigExitF4R = { ...C };
delete tanpaField.tp2Pct; delete tanpaField.tp2Porsi; delete tanpaField.moonbagTanpaSl;
k = putuskanExitF4R({ ...m(2.7), tp2Selesai: undefined }, tanpaField);
harap(k.aksi === "tahan", "konfigurasi tanpa field TP2 (backtest lama) → perilaku semula");

console.log("Trailing sesudah TP1 (Profit v1, 15 Sep 2026)");
const CT: KonfigExitF4R = { ...C, tp2Pct: null, moonbagTanpaSl: false, trailingSetelahTp1Pct: 40, lantaiSetelahTp1TanpaDataPct: 0 };
k = putuskanExitF4R(m(1.75, { puncak: 3, slKini: 1 }), CT);
harap(k.aksi === "jual" && k.label === "TSL_PUNCAK" && Math.abs((k.slBaru ?? 0) - 1.8) < 1e-9, `puncak 3, harga 1,75 ≤ 3 × 0,6 → jual TSL_PUNCAK (${k.label} ${k.slBaru})`);
k = putuskanExitF4R(m(2.0, { puncak: 3, slKini: 1 }), CT);
harap(k.aksi === "tahan" && Math.abs((k.slBaru ?? 0) - 1.8) < 1e-9, `puncak 3, harga 2,0 → tahan, SL naik ke 1,8 (${k.slBaru})`);
k = putuskanExitF4R(m(0.95, { puncak: 1.2, slKini: 1 }), CT);
harap(k.aksi === "jual" && k.label === "SL_LANTAI_TP1", `puncak rendah → lantai impas yang berlaku (${k.label})`);
k = putuskanExitF4R(m(1.75, { puncak: 3, slKini: 1 }), { ...CT, trailingSetelahTp1Pct: null });
harap(k.aksi === "tahan", "trailing null → perilaku lama (tahan di atas lantai)");
k = putuskanExitF4R(m(0.6, { tp1Selesai: false, puncak: 1.1 }), { ...CT, lantaiTanpaDataPct: 30 });
harap(k.aksi === "jual" && k.label === "SL_LANTAI", `sebelum TP1, −40 % dengan lantai 30 → SL_LANTAI (${k.label})`);

console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
