// RISET RR (ride-rug) — "ikut beli waktu wallet rugpull beli, lalu jual semua saat profit".
//
// HANYA RISET. Tidak ada varian paper, tidak ada live, tidak ada kartu, tidak ada transaksi dikirim.
// Pra-registrasi: docs/riset/RANCANGAN-RR.md (ditulis sebelum satu angka pun dihitung).
//
// Perbedaan penting dari bt-arc-lahir.ts (yang dibantah audit `docs/riset/audit-arc-30.md`):
//   • likuiditas aktif dihitung dari SELURUH posisi LP (termasuk delta NEGATIF) pada tabel `ml`
//     (scratchpad/audit30/modliq.db, 42.318 event), bukan dari field `liquidity` event Swap pertama;
//   • L aktif = 0 di blok keputusan → TIDAK FILL, bukan trade;
//   • posisi yang masih terbuka saat LP ditarik = RUGI PENUH ("terjebak"), bukan ditandai ke harga terakhir;
//   • hasil jual dibatasi USDC NYATA di rentang aktif + setoran kita sendiri; sisa token bernilai 0;
//   • urutan dalam blok PESIMISTIS: tx kita dianggap dieksekusi SESUDAH semua swap lain di blok yang sama.
//
//   npx tsx src2/alat/bt-rr.ts --db <arc-lahir.db> --ml <modliq.db> [--out hasil-rr.json]
import Database from "better-sqlite3";
import fs from "node:fs";

const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const DB_PATH = argS("db", "");
const ML_PATH = argS("ml", "");
const OUT = argS("out", "");
if (!DB_PATH || !ML_PATH) { console.error("wajib --db <arc-lahir.db> --ml <modliq.db>"); process.exit(1); }

const db = new Database(DB_PATH, { readonly: true });
const mldb = new Database(ML_PATH, { readonly: true });

const P96 = 2 ** 96;
const U_NATIVE = "0x0000000000000000000000000000000000000000";
const U_ERC20 = "0x3600000000000000000000000000000000000000";
const adalahUsdc = (a: string): boolean => a === U_NATIVE || a === U_ERC20;
const GAS_TX = 0.01;          // premi prioritas untuk balapan (audit mengukur gas nyata $0,003–$0,010)
const f2 = (n: number): string => (n >= 0 ? "+" : "") + n.toFixed(2);

// ---------------------------------------------------------------------------------------------------
// 1) blok → waktu
// ---------------------------------------------------------------------------------------------------
const jangkar = db.prepare("SELECT blok, ts FROM arc_blok_jangkar ORDER BY blok").all() as Array<{ blok: number; ts: number }>;
const j0 = jangkar[0], j1 = jangkar[jangkar.length - 1];
if (!j0 || !j1 || j0.blok === j1.blok) { console.error("jangkar blok kurang"); process.exit(1); }
const DTK_BLOK = (j1.ts - j0.ts) / 1000 / (j1.blok - j0.blok);
const waktuBlok = (b: number): number => j0.ts + (b - j0.blok) * DTK_BLOK * 1000;
const blokDari = (dtk: number): number => Math.max(1, Math.ceil(dtk / DTK_BLOK));

// ---------------------------------------------------------------------------------------------------
// 2) muat pool: Initialize + SEMUA event LP + swap
// ---------------------------------------------------------------------------------------------------
interface EvLp { blok: number; tb: number; ta: number; delta: number }
interface Sw { blok: number; s: number; h: number; usd: number; beli: number | null; fee: number }
interface Pool {
  id: string; lahirBlok: number; lahirTs: number; sisi: 0 | 1; dec: number; fee: number; tickSpacing: number;
  hooks: string; s0: number; lp: EvLp[]; sw: Sw[]; dL0: string; tb0: number; ta0: number;
  tarikBlok: number | null;   // penarikan ≥ 90 % L aktif
  negBlok: number | null;     // penurunan likuiditas PARSIAL pertama (tanda peringatan)
  usdcLahir: number;          // USDC nyata di pool sebelum swap pertama
  satuSisi: boolean;
}

const rowsInit = db.prepare("SELECT pool_id, blok, c0, c1, fee, tick_spacing, hooks, sqrt0, tick0 FROM arc_init_riset").all() as
  Array<{ pool_id: string; blok: number; c0: string; c1: string; fee: number; tick_spacing: number; hooks: string; sqrt0: string; tick0: number }>;
const initMap = new Map(rowsInit.map((r) => [r.pool_id, r]));

const lpMap = new Map<string, EvLp[]>();
for (const r of mldb.prepare("SELECT pool_id, blok, tb, ta, delta FROM ml ORDER BY blok, li").all() as Array<{ pool_id: string; blok: number; tb: number; ta: number; delta: string }>) {
  const a = lpMap.get(r.pool_id) ?? []; a.push({ blok: r.blok, tb: r.tb, ta: r.ta, delta: Number(BigInt(r.delta)) }); lpMap.set(r.pool_id, a);
}

const stSw = db.prepare("SELECT blok, li, sqrt, usd, beli, fee FROM arc_swap_riset WHERE pool_id = ? ORDER BY blok, li");
const idsSwap = (db.prepare("SELECT DISTINCT pool_id FROM arc_swap_riset").all() as Array<{ pool_id: string }>).map((r) => r.pool_id);

/** akar harga batas tick (√(1,0001^tick)) */
const sTick = (t: number): number => Math.sqrt(Math.pow(1.0001, t));

const pools: Pool[] = [];
for (const id of idsSwap) {
  const I = initMap.get(id); if (!I) continue;
  const u0 = adalahUsdc(I.c0), u1 = adalahUsdc(I.c1); if (u0 === u1) continue;
  const lp = lpMap.get(id); if (!lp || lp.length === 0) continue;
  const pos0 = lp.find((e) => e.delta > 0); if (!pos0) continue;
  const sisi: 0 | 1 = u0 ? 0 : 1;
  const dec = (u0 ? I.c0 : I.c1) === U_NATIVE ? 18 : 6;
  const s0 = Number(BigInt(I.sqrt0)) / P96;
  if (!Number.isFinite(s0) || s0 <= 0) continue;
  const lahirBlok = Math.min(pos0.blok, I.blok);

  const sw: Sw[] = [];
  for (const m of stSw.all(id) as Array<{ blok: number; li: number; sqrt: string; usd: number; beli: number | null; fee: number }>) {
    const s = Number(BigInt(m.sqrt)) / P96;
    if (!Number.isFinite(s) || s <= 0) continue;
    const h = sisi === 0 ? (s0 / s) ** 2 : (s / s0) ** 2;
    if (!Number.isFinite(h) || h <= 0) continue;
    sw.push({ blok: m.blok, s, h, usd: m.usd, beli: m.beli, fee: m.fee });
  }
  if (sw.length === 0) continue;

  // penarikan ≥ 90 % L aktif kumulatif, dan penurunan parsial pertama
  let cum = 0, tarikBlok: number | null = null, negBlok: number | null = null;
  for (const e of lp) {
    const sebelum = cum; cum += e.delta;
    if (e.delta < 0) {
      if (negBlok === null) negBlok = e.blok;
      if (tarikBlok === null && sebelum > 0 && -e.delta >= 0.9 * sebelum) tarikBlok = e.blok;
    }
  }
  const p: Pool = {
    id, lahirBlok, lahirTs: waktuBlok(lahirBlok), sisi, dec, fee: I.fee, tickSpacing: I.tick_spacing, hooks: I.hooks,
    s0, lp, sw, dL0: String(pos0.delta), tb0: pos0.tb, ta0: pos0.ta, tarikBlok, negBlok, usdcLahir: 0, satuSisi: false,
  };
  p.usdcLahir = usdcNyata(p, lahirBlok, s0);
  const kedalaman = (sisi === 0 ? likAktif(p, lahirBlok, s0) / s0 : likAktif(p, lahirBlok, s0) * s0) / 10 ** dec;
  p.satuSisi = kedalaman > 0 && p.usdcLahir < 0.02 * kedalaman;
  pools.push(p);
}

/** likuiditas aktif = Σ ΔL (positif DAN negatif) posisi yang rentangnya mencakup harga √P, sampai blok B */
function likAktif(p: Pool, blok: number, s: number): number {
  let L = 0;
  for (const e of p.lp) { if (e.blok > blok) break; if (sTick(e.tb) <= s && s < sTick(e.ta)) L += e.delta; }
  return L > 0 ? L : 0;
}
/** USDC yang BENAR-BENAR dipegang pool pada harga √P (semua posisi, rentang diperhitungkan) */
function usdcNyata(p: Pool, blok: number, s: number): number {
  const agg = new Map<string, number>();
  for (const e of p.lp) { if (e.blok > blok) break; const k = `${e.tb}|${e.ta}`; agg.set(k, (agg.get(k) ?? 0) + e.delta); }
  let u = 0;
  for (const [k, L] of agg) {
    if (L <= 0) continue;
    const parts = k.split("|"); const tb = Number(parts[0]), ta = Number(parts[1]);
    const sb = sTick(tb), sa = sTick(ta);
    const v = p.sisi === 1 ? L * Math.max(Math.min(s, sa) - sb, 0) : L * Math.max(1 / Math.max(s, sb) - 1 / sa, 0);
    if (Number.isFinite(v) && v > 0) u += v;
  }
  return u / 10 ** p.dec;
}
/** kedalaman lokal L×√P dalam USD — dipakai untuk dampak harga */
const likUsd = (p: Pool, L: number, s: number): number => (p.sisi === 0 ? L / s : L * s) / 10 ** p.dec;

// ---------------------------------------------------------------------------------------------------
// 3) gerbang yang BISA dilihat saat lahir (tanpa look-ahead): template peluncur rug
// ---------------------------------------------------------------------------------------------------
const RENTANG_PENUH = (p: Pool): boolean => p.tb0 <= -887200 && p.ta0 >= 887200;
const gerbang = (p: Pool): boolean =>
  (p.hooks === U_NATIVE || p.hooks === "0x0") && RENTANG_PENUH(p) && p.fee === 10000 && p.tickSpacing === 200 &&
  Number(p.dL0) >= 1e23 && p.usdcLahir >= 5000 && p.usdcLahir <= 20000;

// ---------------------------------------------------------------------------------------------------
// 4) simulasi satu posisi
// ---------------------------------------------------------------------------------------------------
type Alarm = "tidak" | "jualApaPun" | "jualBesar";
interface Aturan {
  tKirim: number; modal: number; tp: number; timeStop: number; alarm: Alarm; percepatRug: number; optimis: boolean;
  entryAcak: number | null; pajakJual: number; rugTetap: number | null;
}
interface Hasil {
  id: string; status: "isi" | "nofill" | "nolahir"; pnl: number; alasan: string; terjebak: boolean;
  tMasukDtk: number; tKeluarDtk: number; hFill: number; hKeluar: number; likUsdMasuk: number; usdcExit: number; takTerjual: number;
  usdBeliLain: number; dibatasi: boolean;
}

function simulasi(p: Pool, a: Aturan): Hasil {
  const kosong = (st: "nofill" | "nolahir", alasan: string): Hasil =>
    ({ id: p.id, status: st, pnl: 0, alasan, terjebak: false, tMasukDtk: 0, tKeluarDtk: 0, hFill: 0, hKeluar: 0, likUsdMasuk: 0, usdcExit: 0, takTerjual: 0, usdBeliLain: 0, dibatasi: false });

  const s1 = p.sw[0]; if (!s1) return kosong("nolahir", "tanpa swap");
  const tarik = a.rugTetap !== null
    ? p.lahirBlok + blokDari(a.rugTetap)
    : (p.tarikBlok === null ? null : p.tarikBlok - (a.percepatRug > 0 ? blokDari(a.percepatRug) : 0));

  // blok masuk: swap skrip + t_kirim (atau entry acak sesudah lahir untuk model nol)
  const blokMasuk = a.entryAcak === null ? s1.blok + blokDari(a.tKirim) : p.lahirBlok + blokDari(a.entryAcak);
  if (blokMasuk <= p.lahirBlok) return kosong("nofill", "sebelum likuiditas masuk");
  if (tarik !== null && tarik <= blokMasuk) return kosong("nofill", "likuiditas sudah ditarik");

  // state saat kita terisi — PESIMISTIS: sesudah semua swap di blok masuk (optimis: sebelum swap blok itu)
  let sMasuk = p.s0, feeMasuk = p.fee, iMulai = 0;
  for (let i = 0; i < p.sw.length; i++) {
    const s = p.sw[i]!;
    const lewat = a.optimis ? s.blok < blokMasuk : s.blok <= blokMasuk;
    if (!lewat) { iMulai = i; break; }
    sMasuk = s.s; feeMasuk = s.fee; iMulai = i + 1;
  }
  const L = likAktif(p, blokMasuk, sMasuk);
  if (L <= 0) return kosong("nofill", "L aktif 0");
  const kedalaman = likUsd(p, L, sMasuk);
  if (!(kedalaman > 0)) return kosong("nofill", "kedalaman 0");
  const spot = p.sisi === 0 ? (p.s0 / sMasuk) ** 2 : (sMasuk / p.s0) ** 2;

  const feePool = feeMasuk >= 0x800000 ? 0.01 : feeMasuk / 1e6;
  const masukEfektif = a.modal * (1 - feePool) - GAS_TX;
  if (masukEfektif <= 0) return kosong("nofill", "modal < biaya");
  const hFill = spot * (1 + masukEfektif / kedalaman);     // rumus V4 eksak pada L konstan
  const token = masukEfektif / hFill;                       // satuan "token" dalam harga-lahir

  // ----- jalan ke depan sampai pemicu exit -----
  const blokTimeStop = blokMasuk + blokDari(a.timeStop);
  let blokSinyal: number | null = null, alasan = "";
  for (let i = iMulai; i < p.sw.length; i++) {
    const s = p.sw[i]!;
    if (s.blok > blokTimeStop) break;
    if (tarik !== null && s.blok >= tarik) break;
    if (s.h >= hFill * (1 + a.tp / 100)) { blokSinyal = s.blok; alasan = `TP+${a.tp}`; break; }
    if (a.alarm !== "tidak" && s.beli === 0 && (a.alarm === "jualApaPun" || s.usd >= 100)) { blokSinyal = s.blok; alasan = "alarm jual"; break; }
    if (p.negBlok !== null && p.negBlok <= s.blok) { blokSinyal = s.blok; alasan = "LP turun"; break; }
  }
  if (blokSinyal === null) { blokSinyal = blokTimeStop; alasan = `ts${a.timeStop}`; }
  const blokKeluar = blokSinyal + blokDari(a.tKirim);      // exit juga kena latensi kirim

  // ----- terjebak? -----
  if (tarik !== null && tarik <= blokKeluar) {
    return { id: p.id, status: "isi", pnl: -a.modal, alasan: "TERJEBAK rug", terjebak: true,
      tMasukDtk: (blokMasuk - p.lahirBlok) * DTK_BLOK, tKeluarDtk: (blokKeluar - p.lahirBlok) * DTK_BLOK,
      hFill, hKeluar: 0, likUsdMasuk: kedalaman, usdcExit: 0, takTerjual: token, usdBeliLain: 0, dibatasi: false };
  }

  // ----- state saat jual (pesimistis: sesudah semua swap di blok keluar) -----
  let sKeluar = sMasuk, feeKeluar = feeMasuk;
  for (const s of p.sw) { if (s.blok > blokKeluar) break; sKeluar = s.s; feeKeluar = s.fee; }
  const Lk = likAktif(p, blokKeluar, sKeluar);
  const spotK = p.sisi === 0 ? (p.s0 / sKeluar) ** 2 : (sKeluar / p.s0) ** 2;
  const kedalamanK = Lk > 0 ? likUsd(p, Lk, sKeluar) : 0;
  const nilaiSpot = token * spotK;
  const hJual = kedalamanK > 0 ? spotK / (1 + nilaiSpot / kedalamanK) : 0;   // cermin rumus beli
  let kotor = token * hJual;
  const usdcAda = usdcNyata(p, blokKeluar, sKeluar) + masukEfektif;          // termasuk setoran kita sendiri
  let takTerjual = 0;
  if (kotor > usdcAda) { takTerjual = (kotor - usdcAda) / Math.max(hJual, 1e-18); kotor = usdcAda; }
  const feeK = feeKeluar >= 0x800000 ? 0.01 : feeKeluar / 1e6;
  const net = kotor * (1 - feeK) * (1 - a.pajakJual) - GAS_TX - a.modal;
  // USD yang DIBELI ORANG LAIN antara kita masuk dan kita jual — dari sinilah keuntungan kita datang
  let usdBeliLain = 0;
  for (const s of p.sw) { if (s.blok <= blokMasuk) continue; if (s.blok > blokKeluar) break; if (s.beli === 1) usdBeliLain += s.usd; }

  return { id: p.id, status: "isi", pnl: net, alasan, terjebak: false,
    tMasukDtk: (blokMasuk - p.lahirBlok) * DTK_BLOK, tKeluarDtk: (blokKeluar - p.lahirBlok) * DTK_BLOK,
    hFill, hKeluar: hJual, likUsdMasuk: kedalaman, usdcExit: usdcAda, takTerjual, usdBeliLain, dibatasi: takTerjual > 0 };
}

// ---------------------------------------------------------------------------------------------------
// 5) agregasi
// ---------------------------------------------------------------------------------------------------
interface Ring {
  n: number; nIsi: number; noFill: number; terjebak: number; terjebakPct: number; net: number; perPosisi: number;
  menangPct: number; tanpaTerbaik: number; paruh1: number; paruh2: number; nParuh1: number; nParuh2: number;
  p05: number; p50: number; p95: number; maksRugi: number;
}
function ringkas(list: Array<{ p: Pool; h: Hasil }>): Ring {
  const isi = list.filter((x) => x.h.status === "isi");
  const pnl = isi.map((x) => x.h.pnl).sort((a, b) => a - b);
  const net = pnl.reduce((s, x) => s + x, 0);
  const terbaik = pnl.length ? pnl[pnl.length - 1]! : 0;
  const jam = (x: { p: Pool }): number => new Date(x.p.lahirTs).getUTCHours();
  const g1 = isi.filter((x) => jam(x) % 2 === 0), g2 = isi.filter((x) => jam(x) % 2 === 1);
  const kuant = (q: number): number => (pnl.length ? pnl[Math.min(pnl.length - 1, Math.floor(q * pnl.length))]! : 0);
  return {
    n: list.length, nIsi: isi.length, noFill: list.length - isi.length,
    terjebak: isi.filter((x) => x.h.terjebak).length,
    terjebakPct: isi.length ? (isi.filter((x) => x.h.terjebak).length / isi.length) * 100 : 0,
    net, perPosisi: isi.length ? net / isi.length : 0,
    menangPct: isi.length ? (isi.filter((x) => x.h.pnl > 0).length / isi.length) * 100 : 0,
    tanpaTerbaik: net - terbaik,
    paruh1: g1.reduce((s, x) => s + x.h.pnl, 0), paruh2: g2.reduce((s, x) => s + x.h.pnl, 0),
    nParuh1: g1.length, nParuh2: g2.length,
    p05: kuant(0.05), p50: kuant(0.5), p95: kuant(0.95), maksRugi: pnl.length ? pnl[0]! : 0,
  };
}

// ---------------------------------------------------------------------------------------------------
// 6) jalankan grid
// ---------------------------------------------------------------------------------------------------
const kandidat = pools.filter(gerbang);
const klaster = (p: Pool): string => p.dL0;
const perKlaster = new Map<string, Pool[]>();
for (const p of kandidat) { const k = klaster(p); const a = perKlaster.get(k) ?? []; a.push(p); perKlaster.set(k, a); }

const jalankan = (list: Pool[], a: Aturan): Array<{ p: Pool; h: Hasil }> => list.map((p) => ({ p, h: simulasi(p, a) }));

const baku: Aturan = { tKirim: 2, modal: 8, tp: 30, timeStop: 20, alarm: "tidak", percepatRug: 0, optimis: false, entryAcak: null, pajakJual: 0, rugTetap: null };
const hasil: Record<string, unknown> = {
  meta: {
    dijalankan: new Date().toISOString(), db: DB_PATH, ml: ML_PATH, dtkBlok: DTK_BLOK,
    poolTotal: pools.length, kandidatGerbang: kandidat.length,
    jendela: { dari: new Date(Math.min(...pools.map((p) => p.lahirTs))).toISOString(), sampai: new Date(Math.max(...pools.map((p) => p.lahirTs))).toISOString() },
    klaster: [...perKlaster.entries()].map(([k, v]) => ({ dL: k, n: v.length, rugPct: (v.filter((p) => p.tarikBlok !== null).length / v.length) * 100 })),
  },
};

console.log(`pool ber-swap ${pools.length} · lolos gerbang peluncur ${kandidat.length} · DTK_BLOK ${DTK_BLOK.toFixed(4)}`);
console.log(`klaster: ${[...perKlaster.entries()].map(([k, v]) => `${k.slice(0, 8)}…=${v.length}`).join(" ")}`);

// --- grid utama: t_kirim × modal × TP × timeStop
const grid: Array<Record<string, unknown>> = [];
for (const tKirim of [1, 2, 3, 5]) {
  for (const modal of [8, 20]) {
    for (const tp of [20, 30, 50, 100]) {
      for (const ts of [10, 20, 30, 45]) {
        for (const alarm of ["tidak", "jualApaPun"] as Alarm[]) {
          const r = ringkas(jalankan(kandidat, { ...baku, tKirim, modal, tp, timeStop: ts, alarm }));
          grid.push({ tKirim, modal, tp, ts, alarm, ...r });
        }
      }
    }
  }
}
hasil["grid"] = grid;
const urut = [...grid].sort((a, b) => (b["perPosisi"] as number) - (a["perPosisi"] as number));
console.log("\n=== 12 kombinasi terbaik (per posisi) ===");
console.log("tKirim modal  TP   ts  alarm        nIsi noFill terjebak%   net$   /posisi  menang%  tanpaTerbaik  paruh1/paruh2");
for (const g of urut.slice(0, 12)) {
  console.log(`${String(g["tKirim"]).padStart(4)}s ${String(g["modal"]).padStart(5)} ${String(g["tp"]).padStart(4)} ${String(g["ts"]).padStart(4)}  ${String(g["alarm"]).padEnd(11)} ${String(g["nIsi"]).padStart(4)} ${String(g["noFill"]).padStart(6)} ${(g["terjebakPct"] as number).toFixed(1).padStart(8)} ${f2(g["net"] as number).padStart(9)} ${f2(g["perPosisi"] as number).padStart(8)} ${(g["menangPct"] as number).toFixed(0).padStart(7)} ${f2(g["tanpaTerbaik"] as number).padStart(12)}  ${f2(g["paruh1"] as number)}/${f2(g["paruh2"] as number)}`);
}
console.log("\n=== 6 kombinasi terburuk ===");
for (const g of urut.slice(-6)) {
  console.log(`${String(g["tKirim"]).padStart(4)}s ${String(g["modal"]).padStart(5)} ${String(g["tp"]).padStart(4)} ${String(g["ts"]).padStart(4)}  ${String(g["alarm"]).padEnd(11)} ${String(g["nIsi"]).padStart(4)} ${String(g["noFill"]).padStart(6)} ${(g["terjebakPct"] as number).toFixed(1).padStart(8)} ${f2(g["net"] as number).padStart(9)} ${f2(g["perPosisi"] as number).padStart(8)} ${(g["menangPct"] as number).toFixed(0).padStart(7)} ${f2(g["tanpaTerbaik"] as number).padStart(12)}  ${f2(g["paruh1"] as number)}/${f2(g["paruh2"] as number)}`);
}

// --- baris baku per t_kirim (TP+30 / ts20 / tanpa alarm), modal $8 dan $20
console.log("\n=== baku TP+30 ts20, bersyarat t_kirim ===");
const perTk: Array<Record<string, unknown>> = [];
for (const modal of [8, 20]) for (const tKirim of [1, 2, 3, 5]) {
  const r = ringkas(jalankan(kandidat, { ...baku, tKirim, modal }));
  perTk.push({ modal, tKirim, ...r });
  console.log(`$${modal} t_kirim ${tKirim}s → nIsi ${r.nIsi} noFill ${r.noFill} terjebak ${r.terjebakPct.toFixed(1)} % net ${f2(r.net)} /posisi ${f2(r.perPosisi)} menang ${r.menangPct.toFixed(0)} % p05 ${f2(r.p05)} p50 ${f2(r.p50)} p95 ${f2(r.p95)} maksRugi ${f2(r.maksRugi)}`);
}
hasil["perTKirim"] = perTk;

// --- sensitivitas: rug dipercepat, urutan optimis, per klaster
console.log("\n=== sensitivitas (modal $8, t_kirim 2s, TP+30, ts20) ===");
const sens: Array<Record<string, unknown>> = [];
for (const [nama, a] of [
  ["baku (pesimistis)", { ...baku }],
  ["urutan optimis", { ...baku, optimis: true }],
  ["rug dipercepat 30 dtk", { ...baku, percepatRug: 30 }],
  ["rug dipercepat 60 dtk", { ...baku, percepatRug: 60 }],
  ["alarm jual apa pun", { ...baku, alarm: "jualApaPun" as Alarm }],
  ["alarm jual besar ≥$100", { ...baku, alarm: "jualBesar" as Alarm }],
  ["pajak jual tersembunyi 1 %", { ...baku, pajakJual: 0.01 }],
  ["pajak jual tersembunyi 10 %", { ...baku, pajakJual: 0.10 }],
  ["pajak jual tersembunyi 50 %", { ...baku, pajakJual: 0.50 }],
  ["rug TETAP +70 dtk (regime produksi)", { ...baku, rugTetap: 70 }],
  ["rug TETAP +30 dtk", { ...baku, rugTetap: 30 }],
  ["rug TETAP +15 dtk (terburuk)", { ...baku, rugTetap: 15 }],
] as Array<[string, Aturan]>) {
  const r = ringkas(jalankan(kandidat, a));
  sens.push({ nama, ...r });
  console.log(`${nama.padEnd(24)} nIsi ${String(r.nIsi).padStart(3)} terjebak ${r.terjebakPct.toFixed(1).padStart(5)} % net ${f2(r.net).padStart(9)} /posisi ${f2(r.perPosisi).padStart(7)} menang ${r.menangPct.toFixed(0).padStart(3)} % tanpaTerbaik ${f2(r.tanpaTerbaik)}`);
}
hasil["sensitivitas"] = sens;

console.log("\n=== per klaster peluncur (modal $8, t_kirim 2s, TP+30, ts20) ===");
const klasHasil: Array<Record<string, unknown>> = [];
for (const [k, v] of [...perKlaster.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const r = ringkas(jalankan(v, baku));
  klasHasil.push({ dL: k, ...r });
  console.log(`ΔL ${k.slice(0, 12)}… n ${String(v.length).padStart(3)} → nIsi ${String(r.nIsi).padStart(3)} terjebak ${r.terjebakPct.toFixed(0).padStart(3)} % net ${f2(r.net).padStart(9)} /posisi ${f2(r.perPosisi).padStart(7)} menang ${r.menangPct.toFixed(0)} %`);
}
hasil["perKlaster"] = klasHasil;

// --- model nol: entry acak 0–60 dtk sesudah lahir, 200 seed
let seed = 20260917;
const rnd = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const acak: number[] = [];
for (let s = 0; s < 200; s++) {
  let tot = 0, nIsi = 0;
  for (const p of kandidat) {
    const h = simulasi(p, { ...baku, entryAcak: rnd() * 60 });
    if (h.status === "isi") { tot += h.pnl; nIsi++; }
  }
  acak.push(nIsi > 0 ? tot / nIsi : 0);
}
acak.sort((a, b) => a - b);
const nyata = ringkas(jalankan(kandidat, baku)).perPosisi;
const kalah = acak.filter((x) => x < nyata).length;
hasil["acakSesudah"] = { n: 200, p05: acak[9], p50: acak[99], p95: acak[189], nyata, seedKalah: kalah };
console.log(`\n=== acak-sesudah (200 seed, entry acak 0–60 dtk) ===`);
console.log(`nyata /posisi ${f2(nyata)} · acak p05 ${f2(acak[9] ?? 0)} p50 ${f2(acak[99] ?? 0)} p95 ${f2(acak[189] ?? 0)} · nyata mengalahkan ${kalah}/200 seed`);

// --- anatomi peluncur
const anat = [...perKlaster.entries()].map(([k, v]) => {
  const kuant = (arr: number[], q: number): number | null => { const s = arr.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : null; };
  const tarik = v.filter((p) => p.tarikBlok !== null).map((p) => (p.tarikBlok! - p.lahirBlok) * DTK_BLOK);
  const sw1 = v.map((p) => (p.sw[0]!.blok - p.lahirBlok) * DTK_BLOK);
  const sw1usd = v.map((p) => p.sw[0]!.usd);
  const nSwapSblmTarik = v.map((p) => (p.tarikBlok === null ? p.sw.length : p.sw.filter((s) => s.blok < p.tarikBlok!).length));
  const usdSblmTarik = v.map((p) => p.sw.filter((s) => (p.tarikBlok === null || s.blok < p.tarikBlok) && s.beli === 1).reduce((a, s) => a + s.usd, 0));
  // tanda peringatan: jual besar / LP turun parsial dalam 10 dtk sebelum penarikan
  const peringatan = v.filter((p) => {
    if (p.tarikBlok === null) return false;
    const b0 = p.tarikBlok - blokDari(10);
    return p.sw.some((s) => s.blok >= b0 && s.blok < p.tarikBlok! && s.beli === 0 && s.usd >= 100) || (p.negBlok !== null && p.negBlok >= b0 && p.negBlok < p.tarikBlok);
  }).length;
  return {
    dL: k, n: v.length, rugPct: (v.filter((p) => p.tarikBlok !== null).length / v.length) * 100,
    tarikP10: kuant(tarik, 0.1), tarikP50: kuant(tarik, 0.5), tarikP90: kuant(tarik, 0.9),
    sw1P50: kuant(sw1, 0.5), sw1UsdP50: kuant(sw1usd, 0.5), usdcLahirP50: kuant(v.map((p) => p.usdcLahir), 0.5),
    satuSisi: v.filter((p) => p.satuSisi).length,
    nSwapSblmTarikP50: kuant(nSwapSblmTarik, 0.5), usdBeliSblmTarikP50: kuant(usdSblmTarik, 0.5),
    peringatan10dtk: peringatan, peringatanPct: (peringatan / Math.max(1, v.filter((p) => p.tarikBlok !== null).length)) * 100,
  };
});
hasil["anatomi"] = anat;
console.log("\n=== anatomi per klaster ===");
for (const a of anat) {
  console.log(`ΔL ${String(a.dL).slice(0, 12)}… n ${a.n} rug ${a.rugPct.toFixed(0)} % · tarik p10/p50/p90 ${a.tarikP10?.toFixed(0)}/${a.tarikP50?.toFixed(0)}/${a.tarikP90?.toFixed(0)} dtk · swap1 ${a.sw1P50?.toFixed(1)} dtk $${a.sw1UsdP50?.toFixed(0)} · USDC lahir $${a.usdcLahirP50?.toFixed(0)} · satu sisi ${a.satuSisi} · swap sebelum rug p50 ${a.nSwapSblmTarikP50} · beli luar $${a.usdBeliSblmTarikP50?.toFixed(0)} · peringatan 10 dtk ${a.peringatanPct.toFixed(0)} %`);
}

// --- ambang: seberapa cepat rug boleh datang sebelum RR merugi
console.log("\n=== sapuan 'rug TETAP pada +X dtk sejak lahir' (baku $8, t_kirim 2 dtk) ===");
const sapuRug: Array<Record<string, unknown>> = [];
for (const x of [15, 20, 25, 30, 35, 40, 50, 60, 70, 90, 120]) {
  const r = ringkas(jalankan(kandidat, { ...baku, rugTetap: x }));
  sapuRug.push({ rugDtk: x, ...r });
  console.log(`rug +${String(x).padStart(3)} dtk → terjebak ${r.terjebakPct.toFixed(0).padStart(3)} % · net ${f2(r.net).padStart(9)} · /posisi ${f2(r.perPosisi).padStart(7)} · menang ${r.menangPct.toFixed(0)} %`);
}
hasil["sapuRug"] = sapuRug;

// --- executability, Kelly, dan dari mana untungnya datang (aturan baku)
const led = jalankan(kandidat, baku);
const isi = led.filter((x) => x.h.status === "isi");
const menang = isi.filter((x) => x.h.pnl > 0), kalahL = isi.filter((x) => x.h.pnl <= 0);
const rata = (a: number[]): number => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const pW = menang.length / Math.max(1, isi.length);
const avgW = rata(menang.map((x) => x.h.pnl)) / baku.modal;            // sebagai fraksi modal
const avgL = Math.abs(rata(kalahL.map((x) => x.h.pnl))) / baku.modal;
const b = avgL > 0 ? avgW / avgL : Infinity;
const kelly = Number.isFinite(b) && b > 0 ? (pW * b - (1 - pW)) / b : 1;
const eksek = {
  dibatasiUsdc: isi.filter((x) => x.h.dibatasi).length, dibatasiPct: (isi.filter((x) => x.h.dibatasi).length / Math.max(1, isi.length)) * 100,
  usdcExitP50: [...isi.map((x) => x.h.usdcExit)].sort((a, c) => a - c)[Math.floor(isi.length / 2)] ?? 0,
  likUsdMasukP50: [...isi.map((x) => x.h.likUsdMasuk)].sort((a, c) => a - c)[Math.floor(isi.length / 2)] ?? 0,
  geseranBeliPct: { m8: (8 / Math.max(1, [...isi.map((x) => x.h.likUsdMasuk)].sort((a, c) => a - c)[Math.floor(isi.length / 2)] ?? 1)) * 100, m20: (20 / Math.max(1, [...isi.map((x) => x.h.likUsdMasuk)].sort((a, c) => a - c)[Math.floor(isi.length / 2)] ?? 1)) * 100 },
  usdBeliLainP50: [...isi.map((x) => x.h.usdBeliLain)].sort((a, c) => a - c)[Math.floor(isi.length / 2)] ?? 0,
  posisiTanpaPembeliBaru: isi.filter((x) => x.h.usdBeliLain <= 0).length,
  pMenang: pW, rataMenangPctModal: avgW * 100, rataKalahPctModal: avgL * 100, kellyKasar: kelly,
};
hasil["eksekusi"] = eksek;
console.log(`\n=== eksekusi & ukuran taruhan (baku $8, t_kirim 2 dtk) ===`);
console.log(`jual dibatasi USDC pool: ${eksek.dibatasiUsdc}/${isi.length} (${eksek.dibatasiPct.toFixed(1)} %) · kedalaman masuk p50 $${eksek.likUsdMasukP50.toFixed(0)} · USDC di pool saat exit p50 $${eksek.usdcExitP50.toFixed(0)}`);
console.log(`geseran beli kita: $8 = ${eksek.geseranBeliPct.m8.toFixed(2)} % · $20 = ${eksek.geseranBeliPct.m20.toFixed(2)} %`);
console.log(`USD dibeli ORANG LAIN antara masuk & jual: p50 $${eksek.usdBeliLainP50.toFixed(0)} · posisi tanpa pembeli baru ${eksek.posisiTanpaPembeliBaru}`);
console.log(`p(menang) ${(pW * 100).toFixed(1)} % · rata menang ${(avgW * 100).toFixed(1)} % modal · rata kalah ${(avgL * 100).toFixed(1)} % modal · Kelly kasar ${(kelly * 100).toFixed(1)} % modal/posisi`);
const alasanN: Record<string, number> = {};
for (const x of isi) alasanN[x.h.alasan] = (alasanN[x.h.alasan] ?? 0) + 1;
hasil["alasanExit"] = alasanN;
console.log(`alasan exit: ${Object.entries(alasanN).map(([k, v]) => `${k}=${v}`).join(" · ")}`);

// --- seberapa berguna "tanda peringatan" jual besar sebagai prediktor rug 10 dtk ke depan
let sinyalTot = 0, sinyalBenar = 0, blokTot = 0, blokRug = 0;
for (const p of kandidat) {
  if (p.tarikBlok === null) continue;
  const h10 = blokDari(10);
  for (const s of p.sw) {
    if (s.blok >= p.tarikBlok) break;
    blokTot++; if (p.tarikBlok - s.blok <= h10) blokRug++;
    if (s.beli === 0 && s.usd >= 100) { sinyalTot++; if (p.tarikBlok - s.blok <= h10) sinyalBenar++; }
  }
}
const basis = blokTot ? blokRug / blokTot : 0, presisi = sinyalTot ? sinyalBenar / sinyalTot : 0;
hasil["peringatan"] = { sinyalTot, sinyalBenar, presisi, basis, lift: basis > 0 ? presisi / basis : 0 };
console.log(`\n=== tanda peringatan "jual ≥$100" → rug dalam 10 dtk ===`);
console.log(`presisi ${(presisi * 100).toFixed(1)} % (${sinyalBenar}/${sinyalTot}) vs basis ${(basis * 100).toFixed(1)} % → lift ${(basis > 0 ? presisi / basis : 0).toFixed(2)}×`);

hasil["ledger"] = isi.map((x) => ({ id: x.p.id, lahir: new Date(x.p.lahirTs).toISOString(), pnl: x.h.pnl, alasan: x.h.alasan, terjebak: x.h.terjebak, tMasuk: x.h.tMasukDtk, tKeluar: x.h.tKeluarDtk, hFill: x.h.hFill, hKeluar: x.h.hKeluar, usdBeliLain: x.h.usdBeliLain, tarikDtk: x.p.tarikBlok === null ? null : (x.p.tarikBlok - x.p.lahirBlok) * DTK_BLOK }));

if (OUT) { fs.writeFileSync(OUT, JSON.stringify(hasil, null, 1)); console.log(`\nditulis ${OUT}`); }
