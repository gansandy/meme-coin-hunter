// FIXTURE evaluator dip_kertas kontrak v2 (24 Sep 2026, Astra + tinjauan): biaya praregistrasi vs konservatif (fungsi rekening),
// idle ≠ UNKNOWN (keputusan keluar tanpa quote jual = UNKNOWN, bukan TP dari lilin), kurva ekuitas terealisasi vs STRES (belum_selesai = 0).
//   npx tsx src2/alat/uji-evaluasi-dip.ts
// + REGRESI P1 (tinjauan Astra 20260924-144504, probe astra/usulan/20260924-evaluator-probe.mts): mark basi = STALE bukan angka,
// drawdown tidak bergantung urutan baris & tanpa mark masa depan, cutoff membekukan hasil as-of, cakupan eligible/idle/no-fill/unknown/stale.
import { hasilBaris, selisihPeluang, kurvaEkuitas, barisAsOf, hitungCakupan, labelLaporan, type Baris } from "./evaluasi-dip-kertas.js";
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
uji("tidak_terisi = no_fill (dihitung terpisah), kedaluwarsa = idle", hasilBaris(b({ status: "tidak_terisi", harga_masuk: null }), false) === "no_fill" && hasilBaris(b({ status: "kedaluwarsa" }), false) === "idle");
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

// ---------- REGRESI P1: port probe Astra 20260924-evaluator-probe.mts ----------
{
  // probe 1: entry 1, mark 2, mark terakhir 8,33 jam lalu, tanpa keluar_ts. Dulu biasa = +94,95 % (angka mark basi), stres = −100,08 %.
  const now = 1_800_000_000;
  const pb: Baris = { arm: "s50", ca: "test", chain: "solana", pada: now * 1000, status: "aktif", harga_masuk: 1, harga_keluar: null, harga_terakhir: 2, mc_sinyal: 200000,
    q_gagal: null, masuk_ts: now - 40000, keluar_ts: null, dinilai_sampai: now - 30000, alasan_status: null };
  uji("P1 probe: mark basi (8,33 j, tanpa keluar_ts) biasa = STALE, bukan +94,95 %", hasilBaris(pb, false, "praReg", now) === "stale", hasilBaris(pb, false, "praReg", now));
  uji("P1 probe: mark basi stres = 0 (−100,08 %)", hasilBaris(pb, true, "praReg", now) === pr(0) - 1);
  uji("P1: mark segar (≤ 6 j) tetap angka", hasilBaris({ ...pb, dinilai_sampai: now - 6 * 3600 }, false, "praReg", now) === pr(2) - 1);
  // selisih per peluang: stale di primer → peluang dipisah, tidak dirata
  const sel = selisihPeluang([pb, { ...pb, arm: "k15", status: "tutup", harga_keluar: 1.2, keluar_ts: now - 100 },
    { ...pb, ca: "nf", status: "tidak_terisi", harga_masuk: null }, { ...pb, ca: "nf", arm: "k15", status: "tutup", harga_keluar: 0.8, keluar_ts: now - 100 }], "s50", "k15", now);
  uji("P1: selisihPeluang memisah STALE & melaporkan cakupan (eligible 1 no-fill 1, stale 1)",
    sel.nSah === 1 && sel.nStale === 1 && sel.hitung.stale === 1 && sel.hitung.noFill === 1 && sel.hitung.unknown === 0, sel.hitung);
  const cak = hitungCakupan([pb, b({}), terbuka({ ca: "U" }), b({ status: "tidak_terisi", harga_masuk: null }), b({ status: "kedaluwarsa" })], now);
  uji("P1: cakupan per arm eligible/idle/no-fill/unknown/stale = 1/1/1/1/1",
    cak.eligible === 1 && cak.idle === 1 && cak.noFill === 1 && cak.unknown === 1 && cak.stale === 1, cak);

  // probe 2: tiga posisi terbuka mark serentak (win, loss, loss2) — dulu dd $2,566 vs $5,132 hanya karena urutan input.
  const win = { ...pb, ca: "win", harga_terakhir: 2, dinilai_sampai: now }, loss = { ...pb, ca: "loss", harga_terakhir: 0.5, dinilai_sampai: now };
  const k1 = kurvaEkuitas([loss, win, { ...loss, ca: "loss2" }], 5, "praReg", true, now), k2 = kurvaEkuitas([win, loss, { ...loss, ca: "loss2" }], 5, "praReg", true, now);
  uji("P1 probe: urutan baris tidak mengubah PnL & dd", Math.abs(k1.pnl - k2.pnl) < 1e-9 && Math.abs(k1.ddMaks - k2.ddMaks) < 1e-9, { k1, k2 });
  uji("P1 probe: mark posisi terbuka hanya endpoint (pnlTerbuka), tidak digambar ke masa lalu → dd 0",
    k1.ddMaks === 0 && k1.nTerbuka === 3 && Math.abs(k1.pnlTerbuka - 5 * ((pr(2) - 1) + 2 * (pr(0.5) - 1))) < 1e-9, k1);
  // realisasi serentak: urutan menang/kalah dalam detik yang sama → event digabung, dd sama
  const tA = b({ ca: "a", harga_keluar: 2, keluar_ts: TS + 10 }), tB = b({ ca: "b", harga_keluar: 0.2, keluar_ts: TS + 10 }), tC = b({ ca: "c", harga_keluar: 0.5, keluar_ts: TS + 20 });
  const r1 = kurvaEkuitas([tA, tB, tC], 5), r2 = kurvaEkuitas([tC, tB, tA], 5);
  uji("P1: realisasi serentak digabung, urutan diurutkan eksplisit (dd identik di dua urutan)",
    Math.abs(r1.ddMaks - r2.ddMaks) < 1e-9 && Math.abs(r1.ddMaks - -v(0.5)) < 1e-9 && Math.abs(r1.pnl - r2.pnl) < 1e-9, { r1, r2 });
  // waktu realisasi = q_keluar_pada (quote jual pulih belakangan), bukan waktu keputusan keluar
  //   L1 (TS+10) → W (diputuskan TS+5, quote TS+15) → L2 (TS+20): dd = |L1|; bila W dipasang di TS+5 dd = |L1|+|L2|
  const telat = b({ ca: "w", harga_keluar: 2, keluar_ts: TS + 5, q_keluar_pada: (TS + 15) * 1000 });
  const kq = kurvaEkuitas([b({ ca: "l1", harga_keluar: 0.2, keluar_ts: TS + 10 }), telat, b({ ca: "l2", harga_keluar: 0.5, keluar_ts: TS + 20 })], 5);
  uji("P1: realisasi memakai q_keluar_pada, bukan waktu keputusan keluar", Math.abs(kq.ddMaks - -v(0.2)) < 1e-9, kq);

  // probe 3: cutoff as-of — sinyal sebelum cutoff, exit sesudah cutoff → BELUM terealisasi pada cutoff
  const C = (TS + 1000) * 1000;
  const exitSesudah = b({ ca: "x", masuk_ts: TS + 100, q_masuk_pada: (TS + 100) * 1000, keluar_ts: TS + 2000, q_keluar_pada: (TS + 2000) * 1000, dinilai_sampai: TS + 2000, harga_keluar: 3, harga_terakhir: 3 });
  const ao = barisAsOf(exitSesudah, C)!;
  uji("P1 as-of: exit sesudah cutoff → aktif, harga_keluar null, keluar_ts null, mark masa depan dibuang → UNKNOWN (stres 0)",
    ao.status === "aktif" && ao.harga_keluar === null && ao.keluar_ts === null && ao.harga_terakhir === null
    && hasilBaris(ao, false, "praReg", C / 1000) === "unknown" && hasilBaris(ao, true, "praReg", C / 1000) === pr(0) - 1, ao);
  uji("P1 as-of: kurva terealisasi pada cutoff tidak memuat exit sesudah cutoff", kurvaEkuitas([ao], 5, "praReg", false, C / 1000).n === 0);
  const keputusanSebelum = barisAsOf(b({ ca: "y", masuk_ts: TS + 100, keluar_ts: TS + 500, q_keluar_pada: (TS + 2000) * 1000, harga_keluar: 2 }), C)!;
  uji("P1 as-of: keputusan keluar ≤ cutoff tetapi quote jual sesudah cutoff → UNKNOWN", keputusanSebelum.status === "aktif" && keputusanSebelum.keluar_ts === TS + 500
    && hasilBaris(keputusanSebelum, false, "praReg", C / 1000) === "unknown", keputusanSebelum);
  uji("P1 as-of: exit & quote ≤ cutoff tetap terealisasi", barisAsOf(b({ ca: "z", keluar_ts: TS + 500, q_keluar_pada: (TS + 500) * 1000 }), C)!.status === "tutup");
  uji("P1 as-of: sinyal sesudah cutoff dibuang", barisAsOf(b({ pada: C + 1 }), C) === null);
  const masukSesudah = barisAsOf(b({ ca: "m", masuk_ts: TS + 5000, q_masuk_pada: (TS + 5000) * 1000, keluar_ts: TS + 6000 }), C)!;
  uji("P1 as-of: masuk sesudah cutoff → belum berposisi (pantau/idle)", masukSesudah.status === "pantau" && hasilBaris(masukSesudah, false) === "idle", masukSesudah);
  const markLama = barisAsOf(terbuka({ ca: "o", masuk_ts: TS + 100, dinilai_sampai: TS + 100, harga_terakhir: 1.3 }), C)!;
  uji("P1 as-of: mark yang lilinnya tutup ≤ cutoff tetap dipakai", hasilBaris(markLama, false, "praReg", C / 1000) === pr(1.3) - 1, markLama);
  uji("P1 as-of: tidak_terisi yang diputuskan sesudah cutoff masih pantau", barisAsOf(b({ status: "tidak_terisi", harga_masuk: null, dinilai_sampai: TS + 5000 }), C)!.status === "pantau");

  // label AKHIR hanya bila matang DAN cohort selesai
  const matang = C;
  uji("P1: label AKHIR butuh pematangan & semua cohort selesai", labelLaporan([b({})], C - 1, matang, C / 1000) === "SEMENTARA"
    && labelLaporan([b({}), terbuka({ ca: "q", harga_terakhir: 1.1, dinilai_sampai: C / 1000 })], C, matang, C / 1000) === "SEMENTARA"
    && labelLaporan([b({}), b({ ca: "q", status: "kedaluwarsa" })], C, matang, C / 1000) === "AKHIR");
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
