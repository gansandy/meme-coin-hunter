// FIXTURE evaluator dip_kertas kontrak v2 (24 Sep 2026, Astra + tinjauan): biaya praregistrasi vs konservatif (fungsi rekening),
// idle ≠ UNKNOWN (keputusan keluar tanpa quote jual = UNKNOWN, bukan TP dari lilin), kurva ekuitas terealisasi vs STRES (belum_selesai = 0).
//   npx tsx src2/alat/uji-evaluasi-dip.ts
import { hasilBaris, selisihPeluang, kurvaEkuitas, type Baris } from "./evaluasi-dip-kertas.js";
import { bersihPaper, bersihPraReg } from "../belajar/kontrakPaper.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const T = 1_790_000_000_000, TS = T / 1000, NOW = TS + 3600;
const pr = (x: number) => bersihPraReg(x);
const b = (o: Partial<Baris>): Baris => ({ arm: "r80", ca: "A", chain: "solana", pada: T, status: "tutup", harga_masuk: 1, harga_keluar: 1.5, harga_terakhir: null, mc_sinyal: 2e6,
  q_gagal: null, masuk_ts: TS, keluar_ts: TS + 1, dinilai_sampai: TS + 1, alasan_status: null, ...o });
const terbuka = (o: Partial<Baris> = {}) => b({ status: "aktif", harga_keluar: null, keluar_ts: null, ...o });

uji("tutup 1,5×: praregistrasi = bersihPraReg(1,5) − 1 = (x·0,9875²·5 − 0,004)/5 − 1; konservatif = bersihPaper (fungsi rekening)",
  hasilBaris(b({}), false) === pr(1.5) - 1 && Math.abs(pr(1.5) - (1.5 * 0.9875 ** 2 * 5 - 0.004) / 5) < 1e-12 && hasilBaris(b({}), false, "konservatif") === bersihPaper(1.5) - 1);
uji("tidak_terisi / kedaluwarsa = idle", hasilBaris(b({ status: "tidak_terisi", harga_masuk: null }), false) === "idle" && hasilBaris(b({ status: "kedaluwarsa" }), false) === "idle");
uji("aktif tanpa mark = UNKNOWN (bukan 0), stres = 0", hasilBaris(terbuka(), false, "praReg", NOW) === "unknown" && hasilBaris(terbuka(), true, "praReg", NOW) === pr(0) - 1);
uji("tinjauan: lilin 1,6× memicu TP tetapi quote jual gagal (keluar_ts terisi) = UNKNOWN, bukan TP; stres 0",
  hasilBaris(b({ status: "aktif", harga_keluar: null, harga_terakhir: 1.6 }), false, "praReg", NOW) === "unknown"
  && hasilBaris(b({ status: "aktif", harga_keluar: null, harga_terakhir: 1.6 }), true, "praReg", NOW) === pr(0) - 1);
uji("belum_selesai = UNKNOWN (biasa), 0 (stres)", hasilBaris(b({ status: "belum_selesai", harga_keluar: null, harga_terakhir: 0.5 }), false, "praReg", NOW) === "unknown");
uji("terbuka segar (mark < 6 j, tanpa keputusan keluar) = mark, stres juga mark; mark > 6 j → stres 0",
  hasilBaris(terbuka({ harga_terakhir: 1.2, dinilai_sampai: NOW - 60 }), false, "praReg", NOW) === pr(1.2) - 1
  && hasilBaris(terbuka({ harga_terakhir: 1.2, dinilai_sampai: NOW - 60 }), true, "praReg", NOW) === pr(1.2) - 1
  && hasilBaris(terbuka({ harga_terakhir: 1.2, dinilai_sampai: NOW - 7 * 3600 }), true, "praReg", NOW) === pr(0) - 1);

const rows = [
  b({ ca: "A" }), b({ ca: "A", arm: "rk", harga_keluar: 0.5 }),                                            // A: r80 1,5× vs rk 0,5×
  b({ ca: "B", status: "kedaluwarsa", harga_masuk: null }), b({ ca: "B", arm: "rk", harga_keluar: 0.8 }),   // B: r80 idle vs rk 0,8×
  b({ ca: "C", status: "aktif", harga_keluar: null, harga_terakhir: 1.6 }), b({ ca: "C", arm: "rk", harga_keluar: 2 }), // C: r80 TP tanpa quote → UNKNOWN
];
const s = selisihPeluang(rows, "r80", "rk", NOW);
const hari = [...s.perHari.values()].flat();
uji("selisih per peluang: idle = 0, UNKNOWN dipisah (n 2, UNKNOWN 1)", s.nSah === 2 && s.nUnknown === 1 && Math.abs(hari[0]! - (pr(1.5) - pr(0.5))) < 1e-12
  && Math.abs(hari[1]! - (0 - (pr(0.8) - 1))) < 1e-12, { ...s, perHari: hari });

const v = (x: number) => (pr(x) - 1) * 5;
const k = kurvaEkuitas([b({ harga_keluar: 2, keluar_ts: TS + 1 }), b({ harga_keluar: 0.4, keluar_ts: TS + 2 }), b({ harga_keluar: 0.5, keluar_ts: TS + 3 }), b({ harga_keluar: 3, keluar_ts: TS + 4 })], 5);
uji("drawdown maks = puncak sesudah trade 1 turun dua trade rugi", k.n === 4 && Math.abs(k.ddMaks - -(v(0.4) + v(0.5))) < 1e-9 && Math.abs(k.pnl - (v(2) + v(0.4) + v(0.5) + v(3))) < 1e-9, k);
const campur = [b({ harga_keluar: 1.5, keluar_ts: TS + 1 }), b({ ca: "Z", status: "belum_selesai", harga_keluar: null, harga_terakhir: 0.01, keluar_ts: TS + 2 })];
const kr = kurvaEkuitas(campur, 5, "praReg", false, NOW), kst = kurvaEkuitas(campur, 5, "praReg", true, NOW);
uji("tinjauan: kurva STRES memuat belum_selesai (nilai 0) → PnL & drawdown turun; kurva terealisasi tidak", kr.n === 1 && kst.n === 2
  && Math.abs(kst.pnl - (v(1.5) + v(0))) < 1e-9 && Math.abs(kst.ddMaks - -v(0)) < 1e-9, { kr, kst });

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
