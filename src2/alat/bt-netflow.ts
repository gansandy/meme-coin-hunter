// RISET U-2 — "SCALP BERBASIS NET-FLOW PADA UNIVERSE TERPILIH".
//
// Rancangan lengkap & pra-registrasi: docs/riset/RANCANGAN-NETFLOW.md (ditulis & di-commit SEBELUM uji ini
// dijalankan). Simulator: lib-sim-u.ts (mandiri, bebas 5 cacat lib-bt lama; lib-bt TIDAK disentuh).
//
// Jalankan (git bash):
//   BT_DB=…/bt-data.db npx tsx src2/alat/bt-netflow.ts --out docs/riset/hasil-u-netflow
//
// UNIVERSE point-in-time (proksi, ditandai):
//   U-RH  : token dengan ≥3 baris mikro_token dalam [t−15 mnt, t] DAN liq ≥ $15k pada baris terakhir ≤ t
//           → flow ON-CHAIN NYATA (seluruh swap pool), chain robinhood & bsc.
//   U-SOL : token dengan ≥2 handle KOL berbeda dalam [t−6 jam, t] DAN liq ≥ $15k pada snapshot terakhir ≤ t
//           → flow PROKSI dari wb_tape (hanya wallet terpantau, BUKAN seluruh order flow). Ditandai.
// TRIGGER (3 varian, universe sama): V1 volume saja · V2 net buy · V3 net buy + pembeli unik ≥ k.
// GATE: harga di t belum naik > 10 % dari 15 menit lalu (harga = titik TERDEKAT ≤ waktu).
// EXIT BEKU: E1 TP+15/SL−8/hard 20 mnt · E2 TP+30/SL−8/hard 20 mnt. Fee A (nyata) & Fee B (3 %/sisi).
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, FEE_3PCT, FEE_NYATA, lantaiBiaya, loadJalur, pilihMasuk, ringkas, rng, simulasiLengkap,
  f1, f3, type ExitU, type Fee, type Ledger, type Snap, type TradeU,
} from "./lib-sim-u.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const OUT = argS("out", "docs/riset/hasil-u-netflow");
const SEEDS = argN("seed", 200);
const MAKS_KC = argN("maksKC", 20000);   // KC disampel bila kesempatan > ini (dicatat di hasil)

// ── parameter BEKU (RANCANGAN-NETFLOW.md) ──
const BUCKET_MS = 5 * 60e3;
const R_LONJAK = 3;                 // ≥ 3× median 60 menit sebelumnya
const X_ABS = [300, 1000];          // ambang absolut USD
const K_PEMBELI = 4;
const GATE_NAIK_MAKS = 0.10;        // harga di t tidak boleh > +10 % dari 15 menit lalu
const MIN_JENDELA_DASAR = 4;        // ≥ 4 jendela 5-mnt di 60 menit sebelumnya
const BLOKIR_MS = 30 * 60e3;        // sesudah trigger, token diblokir 30 menit
const JEDA_MS = 45_000;
const TTL_DTK = 120;
const MODALS = [40, 8];
const EXITS: Array<{ nama: string; x: ExitU }> = [
  { nama: "E1 TP+15/SL-8/20m", x: { sl: 8, tp: 15, porsi: 1, hardMenit: 20 } },
  { nama: "E2 TP+30/SL-8/20m", x: { sl: 8, tp: 30, porsi: 1, hardMenit: 20 } },
];
const FEES: Array<{ nama: string; f: Record<string, Fee> }> = [
  { nama: "A nyata", f: FEE_NYATA }, { nama: "B 3%/sisi", f: FEE_3PCT },
];

const db = bukaDb();
const q = <T,>(s: string, ...a: unknown[]): T[] => db.prepare(s).all(...a) as T[];
const jalurCache = new Map<number, Snap[]>();
const jalur = (id: number): Snap[] => { let s = jalurCache.get(id); if (!s) { s = loadJalur(id, 0, 9e15); jalurCache.set(id, s); } return s; };
const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]! : 0);
const terdekatKe = <T extends { ts: number }>(arr: T[], t: number): T | null => {
  let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m]!.ts <= t) lo = m + 1; else hi = m; }
  return lo === 0 ? null : arr[lo - 1]!;
};

// ─────────────────────────────── bangun universe + agregat flow per bucket ───────────────────────────────
interface Agg { b: number; beli: number; jual: number; nBaris: number; pembeli: number; harga: number | null; liq: number | null }
interface Semesta { nama: string; chainPerToken: Map<number, string>; perToken: Map<number, Map<number, Agg>>; catatan: string[] }

// U-RH: mikro_token (flow on-chain nyata) untuk chain robinhood & bsc
function bangunURH(): Semesta {
  const chainPerToken = new Map<number, string>();
  for (const t of q<{ id: number; chain: string }>("SELECT id, chain FROM tokens WHERE chain IN ('robinhood','bsc')")) chainPerToken.set(t.id, t.chain);
  const perToken = new Map<number, Map<number, Agg>>();
  for (const r of q<{ id: number; ts: number; beli: number; jual: number; pu: number; h: number; liq: number }>(
    "SELECT token_id id, ts, beli_usd beli, jual_usd jual, pembeli_unik pu, harga h, liq_usd liq FROM mikro_token ORDER BY token_id, ts",
  )) {
    if (!chainPerToken.has(r.id)) continue;
    let m = perToken.get(r.id); if (!m) { m = new Map(); perToken.set(r.id, m); }
    const b = Math.floor(r.ts / BUCKET_MS);
    let a = m.get(b); if (!a) { a = { b, beli: 0, jual: 0, nBaris: 0, pembeli: 0, harga: null, liq: null }; m.set(b, a); }
    a.beli += r.beli ?? 0; a.jual += r.jual ?? 0; a.nBaris++; a.pembeli += r.pu ?? 0;
    if (r.h && r.h > 0) a.harga = r.h; if (r.liq) a.liq = r.liq;
  }
  return { nama: "U-RH (mikro_token, flow on-chain nyata)", chainPerToken, perToken, catatan: [
    "flow = seluruh swap pool (bukan sampel wallet)",
    "pembeli unik 5 mnt = JUMLAH pembeli_unik tiap baris ±63 dtk → BATAS ATAS (wallet sama di dua baris terhitung dua kali)",
    "seleksi token = token yang bot memang pantau saat itu → point-in-time, tetapi BUKAN sampel acak pasar",
  ] };
}

// U-SOL: wb_tape (proksi flow wallet terpantau) + syarat ≥2 handle KOL 6 jam + liq ≥ 15k
function bangunUSOL(): { s: Semesta; kolOk: Map<number, number[]> } {
  const tokById = new Map<string, number>();
  for (const t of q<{ id: number; a: string }>("SELECT id, lower(address) a FROM tokens WHERE chain = 'solana'")) tokById.set(t.a, t.id);
  const chainPerToken = new Map<number, string>();
  const perToken = new Map<number, Map<number, Agg>>();
  const walletBucket = new Map<string, Set<string>>();
  for (const r of q<{ ts: number; a: string; side: string; usd: number; w: string }>(
    "SELECT ts_ms ts, lower(token_address) a, side, usd, wallet w FROM wb_tape WHERE token_address IS NOT NULL ORDER BY ts_ms",
  )) {
    const id = tokById.get(r.a); if (id === undefined) continue;
    chainPerToken.set(id, "solana");
    let m = perToken.get(id); if (!m) { m = new Map(); perToken.set(id, m); }
    const b = Math.floor(r.ts / BUCKET_MS);
    let a = m.get(b); if (!a) { a = { b, beli: 0, jual: 0, nBaris: 0, pembeli: 0, harga: null, liq: null }; m.set(b, a); }
    const beli = String(r.side).toLowerCase() === "buy";
    if (beli) a.beli += r.usd ?? 0; else a.jual += r.usd ?? 0;
    a.nBaris++;
    if (beli && r.w) { const k = `${id}|${b}`; let s = walletBucket.get(k); if (!s) { s = new Set(); walletBucket.set(k, s); } s.add(r.w); }
  }
  for (const [id, m] of perToken) for (const [b, a] of m) a.pembeli = walletBucket.get(`${id}|${b}`)?.size ?? 0;
  // waktu alert KOL per token (untuk syarat ≥2 handle dalam 6 jam)
  const kolOk = new Map<number, number[]>();
  for (const r of q<{ a: string; pada: number; handle: string }>("SELECT lower(ca) a, pada, handle FROM kol_alert WHERE arah = 'beli' AND chain = 'solana' ORDER BY pada")) {
    const id = tokById.get(r.a); if (id === undefined) continue;
    (kolOk.get(id) ?? kolOk.set(id, []).get(id)!).push(r.pada);
  }
  return { s: { nama: "U-SOL (wb_tape proksi + ≥2 handle KOL 6 jam + liq ≥ $15k)", chainPerToken, perToken, catatan: [
    "flow PROKSI: hanya wallet yang terlihat di feed wb_tape, BUKAN seluruh order flow pool",
    "pembeli unik = wallet unik BUY di feed (juga proksi)",
    "liq & harga dari token_snapshots (titik TERDEKAT ≤ waktu)",
  ] }, kolOk };
}

const urh = bangunURH();
const usolRaw = bangunUSOL();
// handle unik per token dalam 6 jam (syarat universe U-SOL)
const kolHandle = new Map<number, Array<{ ts: number; h: string }>>();
{
  const tokById = new Map<string, number>();
  for (const t of q<{ id: number; a: string }>("SELECT id, lower(address) a FROM tokens WHERE chain = 'solana'")) tokById.set(t.a, t.id);
  for (const r of q<{ a: string; pada: number; handle: string }>("SELECT lower(ca) a, pada, handle FROM kol_alert WHERE arah = 'beli' AND chain = 'solana' ORDER BY pada")) {
    const id = tokById.get(r.a); if (id === undefined) continue;
    (kolHandle.get(id) ?? kolHandle.set(id, []).get(id)!).push({ ts: r.pada, h: r.handle });
  }
}

// ─────────────────────────────── kesempatan (penyebut) ───────────────────────────────
interface Kesempatan {
  tokenId: number; chain: string; b: number; t: number;
  beli: number; jual: number; net: number; vol: number; pembeli: number;
  medVol: number; medNet: number; naikPct: number | null; dataCukup: boolean;
}
const diag: Record<string, Record<string, number>> = {};
function kesempatanDari(sem: Semesta, syaratTambahan: (id: number, t: number) => boolean, hargaDariSnapshot: boolean): Kesempatan[] {
  const out: Kesempatan[] = [];
  const d = (diag[sem.nama] ??= { bucket: 0, gagalBaris15: 0, gagalLiq: 0, gagalSyarat: 0, lolos: 0 });
  for (const [id, m] of sem.perToken) {
    const chain = sem.chainPerToken.get(id); if (!chain) continue;
    const buckets = [...m.keys()].sort((a, b) => a - b);
    const set = m;
    const snaps = hargaDariSnapshot ? jalur(id) : null;
    for (const b of buckets) {
      const t = (b + 1) * BUCKET_MS;                    // keputusan di AKHIR bucket (semua datanya sudah ada)
      // universe: ≥ 3 baris flow dalam 15 menit terakhir (3 bucket) + liq ≥ 15k
      let nBaris15 = 0, liq: number | null = null;
      for (let k = 0; k < 3; k++) { const a = set.get(b - k); if (a) { nBaris15 += a.nBaris; if (liq === null && a.liq) liq = a.liq; } }
      d.bucket!++;
      if (nBaris15 < 3) { d.gagalBaris15!++; continue; }
      if (hargaDariSnapshot) { const s = snaps ? terdekatKe(snaps, t) : null; liq = s?.liq ?? null; }
      if (!liq || liq < 15000) { d.gagalLiq!++; continue; }
      if (!syaratTambahan(id, t)) { d.gagalSyarat!++; continue; }
      d.lolos!++;
      const a = set.get(b) ?? { b, beli: 0, jual: 0, nBaris: 0, pembeli: 0, harga: null, liq: null };
      // dasar 60 menit sebelumnya (12 bucket, tidak termasuk bucket b)
      const vols: number[] = [], nets: number[] = [];
      for (let k = 1; k <= 12; k++) { const p = set.get(b - k); if (p) { vols.push(p.beli + p.jual); nets.push(Math.max(0, p.beli - p.jual)); } }
      const cukup = vols.length >= MIN_JENDELA_DASAR;
      // gate harga: harga di t vs 15 menit lalu (titik TERDEKAT ≤ masing-masing waktu)
      let h0: number | null = null, h15: number | null = null;
      if (hargaDariSnapshot && snaps) { h0 = terdekatKe(snaps, t)?.p ?? null; h15 = terdekatKe(snaps, t - 15 * 60e3)?.p ?? null; }
      else {
        for (let k = 0; k <= 3 && h0 === null; k++) h0 = set.get(b - k)?.harga ?? null;
        for (let k = 3; k <= 6 && h15 === null; k++) h15 = set.get(b - k)?.harga ?? null;
      }
      out.push({
        tokenId: id, chain, b, t, beli: a.beli, jual: a.jual, net: a.beli - a.jual, vol: a.beli + a.jual, pembeli: a.pembeli,
        medVol: median(vols), medNet: median(nets), naikPct: h0 !== null && h15 !== null && h15 > 0 ? (h0 / h15 - 1) * 100 : null,
        dataCukup: cukup && h0 !== null && h15 !== null,
      });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

const kesRH = kesempatanDari(urh, () => true, false);
const kesSOL = kesempatanDari(usolRaw.s, (id, t) => {
  const arr = kolHandle.get(id); if (!arr) return false;
  const h = new Set<string>();
  for (const x of arr) { if (x.ts <= t && x.ts >= t - 6 * 3600e3) h.add(x.h); }
  return h.size >= 2;
}, true);

// ─────────────────────────────── simulasi (memo) ───────────────────────────────
const memo = new Map<string, { status: "masuk" | "tanpa_quote" | "data_hilang"; jeda: number | null; trade: TradeU | null }>();
function simTitik(tokenId: number, chain: string, t: number, ex: ExitU, modal: number, feeSet: Record<string, Fee>, feeNama: string) {
  const k = `${tokenId}|${t}|${ex.tp}|${modal}|${feeNama}`;
  let v = memo.get(k);
  if (!v) {
    const j = jalur(tokenId);
    const m = pilihMasuk(j, t + JEDA_MS, TTL_DTK);
    v = m.i < 0 ? { status: m.status, jeda: null, trade: null }
      : { status: "masuk" as const, jeda: m.jedaFillDtk, trade: simulasiLengkap(j, m.i, ex, modal, feeSet[chain] ?? FEE_NYATA.solana!) };
    memo.set(k, v);
  }
  return v;
}
const ledgerDari = (titik: Kesempatan[], ex: ExitU, modal: number, feeSet: Record<string, Fee>, feeNama: string): Ledger[] =>
  titik.map((p) => { const v = simTitik(p.tokenId, p.chain, p.t, ex, modal, feeSet, feeNama); return { status: v.status, trade: v.trade, jedaFillDtk: v.jeda, tokenId: p.tokenId, waktu: p.t }; });

// ─────────────────────────────── trigger ───────────────────────────────
type Varian = "V1 volume" | "V2 net buy" | "V3 net buy + pembeli";
function pilihTrigger(kes: Kesempatan[], v: Varian, X: number): Kesempatan[] {
  const out: Kesempatan[] = [];
  const blokir = new Map<number, number>();
  for (const p of kes) {
    if (!p.dataCukup) continue;
    if (p.naikPct !== null && p.naikPct > GATE_NAIK_MAKS * 100) continue;
    const bl = blokir.get(p.tokenId); if (bl !== undefined && p.t - bl < BLOKIR_MS) continue;
    let ok = false;
    if (v === "V1 volume") ok = p.vol >= Math.max(R_LONJAK * p.medVol, X);
    else { const nb = p.net >= Math.max(R_LONJAK * p.medNet, X); ok = v === "V2 net buy" ? nb : nb && p.pembeli >= K_PEMBELI; }
    if (!ok) continue;
    out.push(p); blokir.set(p.tokenId, p.t);
  }
  return out;
}

// ─────────────────────────────── jalankan ───────────────────────────────
const semestaUji = [
  { nama: "U-RH", kes: kesRH, sem: urh },
  { nama: "U-SOL", kes: kesSOL, sem: usolRaw.s },
];
const VARIAN: Varian[] = ["V1 volume", "V2 net buy", "V3 net buy + pembeli"];
const barisHasil: Array<Record<string, unknown>> = [];
const kontrol: Array<Record<string, unknown>> = [];

for (const U of semestaUji) {
  const tAll = U.kes.map((k) => k.t);
  const tengah = tAll.length ? (tAll[0]! + tAll[tAll.length - 1]!) / 2 : 0;
  const cukup = U.kes.filter((k) => k.dataCukup);
  for (const ex of EXITS) for (const fee of FEES) for (const modal of MODALS) {
    // KC — seluruh universe tanpa trigger (disampel bila terlalu besar)
    let kc = cukup;
    let kcSampel = false;
    if (kc.length > MAKS_KC) { const r = rng(7); kc = cukup.filter(() => r() < MAKS_KC / cukup.length); kcSampel = true; }
    const rKC = ringkas(ledgerDari(kc, ex.x, modal, fee.f, fee.nama), modal, tengah);
    barisHasil.push({ universe: U.nama, varian: "KC seluruh universe", X: null, exit: ex.nama, fee: fee.nama, modal, kcSampel, nKesempatanPenuh: cukup.length, r: rKC });
    for (const v of VARIAN) for (const X of X_ABS) {
      const trig = pilihTrigger(U.kes, v, X);
      const r = ringkas(ledgerDari(trig, ex.x, modal, fee.f, fee.nama), modal, tengah);
      const chainUtama = trig.length ? trig[0]!.chain : (U.nama === "U-SOL" ? "solana" : "robinhood");
      const lb = lantaiBiaya(ex.x, modal, fee.f[chainUtama] ?? FEE_NYATA.solana!);
      barisHasil.push({
        universe: U.nama, varian: v, X, exit: ex.nama, fee: fee.nama, modal,
        nKesempatan: U.kes.length, nKesempatanDataCukup: cukup.length, nTrigger: trig.length,
        triggerRatePct: cukup.length ? (100 * trig.length) / cukup.length : 0,
        lantaiBiaya: lb, winRateVsImpas: r.menangPct - lb.winImpasPct, r,
      });
    }
  }
  // kontrol hanya untuk konfigurasi utama: modal $40, fee nyata, kedua exit, X = 300
  for (const ex of EXITS) for (const v of VARIAN) {
    const X = 300;
    const trig = pilihTrigger(U.kes, v, X);
    if (trig.length === 0) { kontrol.push({ universe: U.nama, varian: v, exit: ex.nama, catatan: "tidak ada trigger" }); continue; }
    const utama = ringkas(ledgerDari(trig, ex.x, 40, FEE_NYATA, "A nyata"), 40, tengah).netPer$Tersedia;
    const perJam = new Map<number, Kesempatan[]>();
    for (const p of cukup) { const j = Math.floor(p.t / 3600e3); (perJam.get(j) ?? perJam.set(j, []).get(j)!).push(p); }
    const perToken = new Map<number, Kesempatan[]>();
    for (const p of cukup) { (perToken.get(p.tokenId) ?? perToken.set(p.tokenId, []).get(p.tokenId)!).push(p); }
    // pool kontrol dihitung SEKALI per trigger (bukan per seed) — hasil identik, jauh lebih cepat
    const pools = trig.map((p) => {
      const j = Math.floor(p.t / 3600e3);
      const poolA = [...(perJam.get(j - 1) ?? []), ...(perJam.get(j) ?? []), ...(perJam.get(j + 1) ?? [])].filter((c) => c.tokenId !== p.tokenId);
      const poolB = (perToken.get(p.tokenId) ?? []).filter((c) => Math.abs(c.t - p.t) <= 6 * 3600e3 && c.t !== p.t);
      return { poolA, poolB };
    });
    const netKA: number[] = [], netKB: number[] = [];
    for (let s = 0; s < SEEDS; s++) {
      const r = rng(5000 + s);
      const ka: Kesempatan[] = [], kb: Kesempatan[] = [];
      for (let idx = 0; idx < trig.length; idx++) {
        const { poolA, poolB } = pools[idx]!;
        if (poolA.length) ka.push(poolA[Math.floor(r() * poolA.length)]!);
        if (poolB.length) kb.push(poolB[Math.floor(r() * poolB.length)]!);
      }
      netKA.push(ringkas(ledgerDari(ka, ex.x, 40, FEE_NYATA, "A nyata"), 40, tengah).netPer$Tersedia);
      netKB.push(ringkas(ledgerDari(kb, ex.x, 40, FEE_NYATA, "A nyata"), 40, tengah).netPer$Tersedia);
    }
    const pers = (arr: number[]) => (arr.length ? (100 * arr.filter((x) => x < utama).length) / arr.length : NaN);
    const med = (arr: number[]) => { const a = [...arr].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)]! : NaN; };
    kontrol.push({
      universe: U.nama, varian: v, exit: ex.nama, X, modal: 40, fee: "A nyata", nTrigger: trig.length, utamaNetPer$: utama,
      KA: { median: med(netKA), persentilUtama: pers(netKA), lift: utama - med(netKA) },
      KB: { median: med(netKB), persentilUtama: pers(netKB), lift: utama - med(netKB) },
    });
  }
}

// ─────────────────────────────── cetak ───────────────────────────────
console.log(`\n═══ RISET U-2 — SCALP NET-FLOW ═══`);
console.log(`U-RH  kesempatan ${kesRH.length} (data cukup ${kesRH.filter((k) => k.dataCukup).length}) token ${new Set(kesRH.map((k) => k.tokenId)).size}`);
console.log(`U-SOL kesempatan ${kesSOL.length} (data cukup ${kesSOL.filter((k) => k.dataCukup).length}) token ${new Set(kesSOL.map((k) => k.tokenId)).size}`);
console.log(`saringan universe: ${JSON.stringify(diag)}`);
for (const ex of EXITS) for (const c of ["solana", "robinhood"]) {
  const a = lantaiBiaya(ex.x, 40, FEE_NYATA[c]!), b = lantaiBiaya(ex.x, 40, FEE_3PCT[c]!);
  console.log(`lantai ${ex.nama} ${c} $40 | feeA break-even ${a.breakEvenPct.toFixed(2)} % netTP ${f1(a.netTp)} netSL ${f1(a.netSl)} winImpas ${a.winImpasPct.toFixed(1)} % || feeB winImpas ${b.winImpasPct.toFixed(1)} %`);
}
for (const b of barisHasil) {
  const r = b.r as ReturnType<typeof ringkas>;
  if (r.nKesempatan === 0) { console.log(`\n${b.universe} ${b.varian} X${b.X} ${b.exit} fee${b.fee} $${b.modal} — TIDAK ADA TRIGGER`); continue; }
  console.log(`\n${b.universe} | ${b.varian} X${b.X ?? "-"} | ${b.exit} | fee ${b.fee} | $${b.modal}`);
  console.log(`  trigger ${r.nKesempatan}${b.triggerRatePct !== undefined ? ` (${(b.triggerRatePct as number).toFixed(2)} % dari kesempatan)` : ""} | terisi ${r.nTerisi} (${r.fillPct.toFixed(1)} %) tanpaQuote ${r.nTanpaQuote} dataHilang ${r.nDataHilang} unresolved ${r.nUnresolved}`);
  console.log(`  net ${f1(r.net)} (stres ${f1(r.netStres)}, tanpaFee ${f1(r.netTanpaFee)}) tanpaTerbaik ${f1(r.netTanpaTerbaik)} | net/$tersedia ${f3(r.netPer$Tersedia)} | menang ${r.menangPct.toFixed(1)} %${b.winRateVsImpas !== undefined ? ` (vs impas: ${f1(b.winRateVsImpas as number)} pp)` : ""}`);
  console.log(`  paruh ${f1(r.paruh1.tanpaTerbaik)}(${r.paruh1.n})/${f1(r.paruh2.tanpaTerbaik)}(${r.paruh2.n}) token ${r.tokenUnik} | alasan ${JSON.stringify(r.alasan)}`);
}
console.log(`\n── kontrol KA/KB (${SEEDS} seed, $40 fee nyata X300) ──`);
console.log(JSON.stringify(kontrol, null, 1));

const out = {
  dibuat: new Date().toISOString(), rancangan: "docs/riset/RANCANGAN-NETFLOW.md", simulator: "src2/alat/lib-sim-u.ts",
  parameterBeku: { BUCKET_MS, R_LONJAK, X_ABS, K_PEMBELI, GATE_NAIK_MAKS, MIN_JENDELA_DASAR, BLOKIR_MS, JEDA_MS, TTL_DTK, MODALS, EXITS, SEEDS },
  fee: { A: FEE_NYATA, B: FEE_3PCT }, saringanUniverse: diag,
  universe: {
    "U-RH": { catatan: urh.catatan, kesempatan: kesRH.length, dataCukup: kesRH.filter((k) => k.dataCukup).length, token: new Set(kesRH.map((k) => k.tokenId)).size },
    "U-SOL": { catatan: usolRaw.s.catatan, kesempatan: kesSOL.length, dataCukup: kesSOL.filter((k) => k.dataCukup).length, token: new Set(kesSOL.map((k) => k.tokenId)).size },
  },
  keterbatasan: [
    "independensi pendanaan pembeli TIDAK diuji: mikro_token agregat (tidak ada daftar wallet), wb_tape tanpa transfer → semua baris `independensi=tidak_diuji`",
    "mikro_token hanya ada untuk EVM (robinhood/bsc); TIDAK ADA net flow on-chain penuh untuk Solana",
    "semesta30 tidak punya histori → universe PROKSI (ditandai)",
    "snapshot harga ±60–160 dtk → SL −8 % hampir selalu lompat; kerugian nyata ≥ 8 %, tabel lantai biaya adalah batas OPTIMISTIS",
    "tidak ada quote roundtrip historis size-specific → lantai biaya dari tabel fee proyek, bukan dari quote nyata",
    "price impact diabaikan",
  ],
  baris: barisHasil, kontrol,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(out, null, 1));
console.log(`\nditulis: ${OUT}.json`);
