// BACKTEST ALERT COPYFOMO DENGAN FEE NYATA — Solana / Robinhood / BSC (17 Sep 2026, arahan direktur: "goal profit, test
// termasuk fee-nya, tidak harus cara lama").
//
// Data: kol_alert (arah beli, 14 hari) × token_snapshots (harga tiap ±70 dtk). Untuk tiap alert: masuk pada snapshot
// pertama ≥ alert + jeda (latensi alert→beli), harga masuk × (1 + slippage), fee pool + fee pelaksana per sisi, biaya
// tetap per tx per chain (gas nyata: RH $0,27/tx, BSC $0,03; Solana priority+tip ≈ $0,21). Exit diuji pada jalur snapshot:
// SL terisi di min(harga SL, harga snapshot) — konservatif; TP di harga TP; trailing dari puncak; time stop di harga.
// Simulasi dihitung SEKALI per alert × exit × modal, lalu diagregasi per IRISAN (chain, trader inti, umur, MC, ukuran,
// alert ke-n, konfluensi, handle) dan diurutkan PnL tanpa posisi terbaik (anti "menang sekali").
//   npx tsx src2/alat/backtest-alert.ts [--hari 14] [--jeda 45] [--slip 1.5] [--minN 30] [--top 20] [--chain solana,robinhood]
import { getDb, kvGetJson } from "../db/database.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const HARI = arg("hari", 14), JEDA = arg("jeda", 45) * 1000, SLIP = arg("slip", 1.5) / 100, MIN_N = arg("minN", 30), TOP = arg("top", 20);
const CHAINS = argS("chain", "solana,robinhood").split(",");
const MODALS = [8, 20, 40];
const FEE: Record<string, { pct: number; tetap: number }> = {
  solana: { pct: 0.0125 + 0.01, tetap: 0.207 },
  robinhood: { pct: 0.01 + 0.01, tetap: 0.27 },
  bsc: { pct: 0.01 + 0.01, tetap: 0.033 },
};

const db = getDb();
const sejak = Date.now() - HARI * 86400e3;
const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));

interface Alert { id: number; pada: number; handle: string; chain: string; ca: string; size: number | null; harga: number | null; mcap: number | null; umurMenit: number | null; tokenId: number }
interface Snap { ts: number; p: number }

const t0 = Date.now();
const alerts = db.prepare(
  `SELECT a.id, a.pada, a.handle, a.chain, a.ca, a.size_usd size, a.harga, a.mcap_usd mcap, a.umur_menit umurMenit, t.id tokenId
     FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.pada > ? AND a.chain IN (${CHAINS.map(() => "?").join(",")}) ORDER BY a.pada`,
).all(sejak, ...CHAINS) as Alert[];
console.log(`alert beli ${alerts.length} (${CHAINS.join("/")}, ${HARI} hari), trader inti ${inti.size}, jeda masuk ${JEDA / 1000} dtk, slippage ${(SLIP * 100).toFixed(1)}%`);

// alert ke-n per token & konfluensi (handle berbeda dalam 10 mnt sebelum)
const meta = new Map<number, { ke: number; konf: number }>();
{
  const urutan = new Map<string, number>();
  const sebelum = new Map<string, Array<{ pada: number; handle: string }>>();
  for (const a of alerts) {
    const k = a.chain + "|" + a.ca.toLowerCase();
    const ke = (urutan.get(k) ?? 0) + 1; urutan.set(k, ke);
    const arr = sebelum.get(k) ?? []; const h = a.handle.toLowerCase();
    const konf = new Set(arr.filter((x) => a.pada - x.pada <= 10 * 60e3 && x.handle !== h).map((x) => x.handle)).size;
    arr.push({ pada: a.pada, handle: h }); sebelum.set(k, arr);
    meta.set(a.id, { ke, konf });
  }
}

const snapQ = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");

interface Exit { nama: string; sl: number; tp1: number; trail: number; ts: number }
const EXITS: Exit[] = [];
for (const sl of [25, 35, 50]) for (const tp1 of [40, 60, 100, 150]) for (const trail of [30, 45]) for (const ts of [30, 60, 120, 240]) EXITS.push({ nama: `SL${sl} TP${tp1}/50 tr${trail} ts${ts}`, sl, tp1, trail, ts });
const NV = MODALS.length + 1; // per exit: net USD per modal (dengan fee) + net % tanpa fee

function simulasi(s: Snap[], i0: number, chain: string, x: Exit, modal: number, pakaiFee: boolean): { net: number; alasan: string } {
  const f = FEE[chain] ?? FEE.solana!;
  const pct = pakaiFee ? f.pct : 0, slip = pakaiFee ? SLIP : 0, tetap = pakaiFee ? f.tetap : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  const qty = (modal - modal * pct - tetap) / hargaMasuk;
  let sisa = qty, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = s[i0]!.ts;
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return { net: kas - modal, alasan: "data putus" }; }
    const slHarga = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - x.sl / 100);
    if (p <= slHarga) { jual(Math.min(p, slHarga), 1); return { net: kas - modal, alasan: tp1 ? "trailing" : "SL" }; }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), 0.5); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return { net: kas - modal, alasan: "time stop" }; }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return { net: kas - modal, alasan: "akhir 6 jam" };
}

// PRAHITUNG: per alert → Float64Array[EXITS × NV] + alasan exit modal $8
const hasilAlert = new Map<number, { v: Float64Array; alasan: string[] }>();
let tanpaJalur = 0;
for (const a of alerts) {
  const s = snapQ.all(a.tokenId, a.pada - 60e3, a.pada + 6 * 3600e3) as Snap[];
  const i0 = s.findIndex((p) => p.ts >= a.pada + JEDA);
  if (i0 < 0 || s.length - i0 < 3) { tanpaJalur++; continue; }
  const v = new Float64Array(EXITS.length * NV);
  const alasan: string[] = [];
  for (let e = 0; e < EXITS.length; e++) {
    for (let m = 0; m < MODALS.length; m++) { const r = simulasi(s, i0, a.chain, EXITS[e]!, MODALS[m]!, true); v[e * NV + m] = r.net; if (m === 0) alasan.push(r.alasan); }
    v[e * NV + MODALS.length] = simulasi(s, i0, a.chain, EXITS[e]!, 100, false).net; // net % tanpa fee (modal 100)
  }
  hasilAlert.set(a.id, { v, alasan });
}
console.log(`jalur harga ada untuk ${hasilAlert.size} alert (${tanpaJalur} tanpa snapshot), prahitung ${Math.round((Date.now() - t0) / 1000)} dtk`);

// IRISAN
type Irisan = { nama: string; cocok: (a: Alert) => boolean };
const bucketUmur = (m: number | null) => m === null ? "umur ?" : m < 10 ? "umur <10m" : m < 60 ? "umur 10–60m" : m < 360 ? "umur 1–6j" : m < 1440 ? "umur 6–24j" : "umur >24j";
const bucketMc = (m: number | null) => m === null ? "MC ?" : m < 50e3 ? "MC <50k" : m < 150e3 ? "MC 50–150k" : m < 500e3 ? "MC 150–500k" : m < 2e6 ? "MC 0,5–2jt" : "MC >2jt";
const bucketSize = (s: number | null) => s === null ? "beli ?" : s < 450 ? "beli <450" : s < 1500 ? "beli 450–1,5k" : s < 5000 ? "beli 1,5–5k" : "beli >5k";
const IRISAN: Irisan[] = [];
for (const ch of CHAINS) {
  const c = (a: Alert) => a.chain === ch;
  const isInti = (a: Alert) => inti.has(a.handle.toLowerCase());
  IRISAN.push({ nama: `${ch} semua`, cocok: c });
  IRISAN.push({ nama: `${ch} trader inti`, cocok: (a) => c(a) && isInti(a) });
  IRISAN.push({ nama: `${ch} bukan inti`, cocok: (a) => c(a) && !isInti(a) });
  for (const u of ["umur <10m", "umur 10–60m", "umur 1–6j", "umur 6–24j", "umur >24j"]) IRISAN.push({ nama: `${ch} inti ${u}`, cocok: (a) => c(a) && isInti(a) && bucketUmur(a.umurMenit) === u });
  for (const m of ["MC <50k", "MC 50–150k", "MC 150–500k", "MC 0,5–2jt", "MC >2jt"]) IRISAN.push({ nama: `${ch} inti ${m}`, cocok: (a) => c(a) && isInti(a) && bucketMc(a.mcap) === m });
  for (const s of ["beli <450", "beli 450–1,5k", "beli 1,5–5k", "beli >5k"]) IRISAN.push({ nama: `${ch} inti ${s}`, cocok: (a) => c(a) && isInti(a) && bucketSize(a.size) === s });
  IRISAN.push({ nama: `${ch} inti alert pertama token`, cocok: (a) => c(a) && isInti(a) && (meta.get(a.id)?.ke ?? 9) === 1 });
  IRISAN.push({ nama: `${ch} inti alert ke-2+`, cocok: (a) => c(a) && isInti(a) && (meta.get(a.id)?.ke ?? 0) >= 2 });
  IRISAN.push({ nama: `${ch} konfluensi ≥1 lain/10m`, cocok: (a) => c(a) && (meta.get(a.id)?.konf ?? 0) >= 1 });
  IRISAN.push({ nama: `${ch} konfluensi ≥2 lain/10m`, cocok: (a) => c(a) && (meta.get(a.id)?.konf ?? 0) >= 2 });
  IRISAN.push({ nama: `${ch} inti konfluensi ≥1`, cocok: (a) => c(a) && isInti(a) && (meta.get(a.id)?.konf ?? 0) >= 1 });
  IRISAN.push({ nama: `${ch} inti umur<6j MC<500k beli≥450`, cocok: (a) => c(a) && isInti(a) && (a.umurMenit ?? 1e9) < 360 && (a.mcap ?? 1e12) < 500e3 && (a.size ?? 0) >= 450 });
  IRISAN.push({ nama: `${ch} inti umur<6j MC<150k beli≥450`, cocok: (a) => c(a) && isInti(a) && (a.umurMenit ?? 1e9) < 360 && (a.mcap ?? 1e12) < 150e3 && (a.size ?? 0) >= 450 });
  IRISAN.push({ nama: `${ch} inti umur<1j MC<150k beli≥450`, cocok: (a) => c(a) && isInti(a) && (a.umurMenit ?? 1e9) < 60 && (a.mcap ?? 1e12) < 150e3 && (a.size ?? 0) >= 450 });
  IRISAN.push({ nama: `${ch} semua umur<1j MC<150k beli≥450`, cocok: (a) => c(a) && (a.umurMenit ?? 1e9) < 60 && (a.mcap ?? 1e12) < 150e3 && (a.size ?? 0) >= 450 });
  const perHandle = new Map<string, number>();
  for (const a of alerts) if (a.chain === ch && hasilAlert.has(a.id)) perHandle.set(a.handle.toLowerCase(), (perHandle.get(a.handle.toLowerCase()) ?? 0) + 1);
  for (const [h, n] of perHandle) if (n >= MIN_N) IRISAN.push({ nama: `${ch} @${h}`, cocok: (a) => a.chain === ch && a.handle.toLowerCase() === h });
}

interface Baris { irisan: string; exit: string; modal: number; n: number; menang: number; total: number; tanpaTerbaik: number; median: number; tanpaFeePct: number; dd: number; alasan: string }
const out: Baris[] = [];
for (const ir of IRISAN) {
  const sub = alerts.filter((a) => ir.cocok(a) && hasilAlert.has(a.id));
  if (sub.length < MIN_N) continue;
  for (let e = 0; e < EXITS.length; e++) for (let m = 0; m < MODALS.length; m++) {
    const nets = sub.map((a) => hasilAlert.get(a.id)!.v[e * NV + m]!);
    const total = nets.reduce((s, x) => s + x, 0);
    const terbaik = Math.max(...nets);
    const pct = nets.map((x) => (x / MODALS[m]!) * 100).sort((a, b) => a - b);
    let ek = 0, pk = 0, dd = 0; for (const x of nets) { ek += x; pk = Math.max(pk, ek); dd = Math.min(dd, ek - pk); }
    const tanpaFeePct = sub.reduce((s, a) => s + hasilAlert.get(a.id)!.v[e * NV + MODALS.length]!, 0) / sub.length;
    const al = new Map<string, number>(); if (m === 0) for (const a of sub) { const r = hasilAlert.get(a.id)!.alasan[e]!; al.set(r, (al.get(r) ?? 0) + 1); }
    out.push({ irisan: ir.nama, exit: EXITS[e]!.nama, modal: MODALS[m]!, n: sub.length, menang: nets.filter((x) => x > 0).length / sub.length, total, tanpaTerbaik: total - terbaik, median: pct[Math.floor(pct.length / 2)]!, tanpaFeePct, dd, alasan: [...al.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(", ") });
  }
}
const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
console.log(`irisan ${IRISAN.length}, kombinasi ${out.length}, total ${Math.round((Date.now() - t0) / 1000)} dtk\n`);
for (const modal of MODALS) {
  const m = out.filter((b) => b.modal === modal).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
  console.log(`=== MODAL $${modal} — TERBAIK menurut PnL tanpa posisi terbaik (n≥${MIN_N}) ===`);
  console.log("n     menang  total$    tanpaTerbaik  median%  DD$      rata% tanpaFee  irisan | exit | alasan keluar");
  for (const b of m.slice(0, TOP)) console.log(`${String(b.n).padStart(5)} ${(b.menang * 100).toFixed(0).padStart(5)}%  ${f(b.total).padStart(8)}  ${f(b.tanpaTerbaik).padStart(12)}  ${f(b.median).padStart(7)}  ${f(b.dd).padStart(7)}  ${f(b.tanpaFeePct).padStart(14)}  ${b.irisan} | ${b.exit} | ${b.alasan}`);
  console.log(`kombinasi rugi: ${m.filter((b) => b.tanpaTerbaik < 0).length}/${m.length}\n`);
}
console.log("=== EXIT TERBAIK PER IRISAN DASAR (modal $8) ===");
for (const ir of IRISAN.filter((i) => !/@/.test(i.nama))) {
  const m = out.filter((b) => b.irisan === ir.nama && b.modal === 8).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
  const b = m[0]; if (!b) continue;
  console.log(`${ir.nama.padEnd(40)} n ${String(b.n).padStart(4)} menang ${(b.menang * 100).toFixed(0).padStart(3)}% total ${f(b.total).padStart(7)} tanpaTerbaik ${f(b.tanpaTerbaik).padStart(7)} rata%tanpaFee ${f(b.tanpaFeePct).padStart(6)} | ${b.exit}`);
}
console.log("\n=== PER HANDLE (modal $8, exit terbaik masing-masing) ===");
for (const ir of IRISAN.filter((i) => /@/.test(i.nama))) {
  const m = out.filter((b) => b.irisan === ir.nama && b.modal === 8).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
  const b = m[0]; if (!b) continue;
  console.log(`${ir.nama.padEnd(32)} n ${String(b.n).padStart(4)} menang ${(b.menang * 100).toFixed(0).padStart(3)}% total ${f(b.total).padStart(7)} tanpaTerbaik ${f(b.tanpaTerbaik).padStart(7)} | ${b.exit}`);
}
