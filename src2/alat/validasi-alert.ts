// VALIDASI PECAH-WAKTU untuk irisan kandidat dari backtest-alert (17 Sep 2026): apakah untungnya konsisten di
// paruh pertama DAN kedua (bukan kebetulan satu minggu), dan apakah tetap positif dengan exit tetangga (bukan kebetulan
// satu kombinasi dari 96). Metode simulasi persis sama dengan backtest-alert.ts.
//   npx tsx src2/alat/validasi-alert.ts [--hari 14] [--jeda 45] [--modal 8]
import { getDb, kvGetJson } from "../db/database.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const HARI = arg("hari", 14), JEDA = arg("jeda", 45) * 1000, SLIP = arg("slip", 1.5) / 100, MODAL = arg("modal", 8);
// pengungkit biaya: --pctSol/--pctRh = fee % per sisi (pool + pelaksana), --tetapSol/--tetapRh = biaya tetap per tx (USD)
const FEE: Record<string, { pct: number; tetap: number }> = {
  solana: { pct: arg("pctSol", 2.25) / 100, tetap: arg("tetapSol", 0.207) },
  robinhood: { pct: arg("pctRh", 2) / 100, tetap: arg("tetapRh", 0.27) },
  bsc: { pct: 0.02, tetap: 0.033 },
};
const db = getDb();
const sejak = Date.now() - HARI * 86400e3;
const tengah = sejak + (HARI / 2) * 86400e3;
const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));
interface Alert { id: number; pada: number; handle: string; chain: string; ca: string; size: number | null; mcap: number | null; umurMenit: number | null; tokenId: number }
interface Snap { ts: number; p: number }
const alerts = db.prepare(`SELECT a.id, a.pada, a.handle, a.chain, a.ca, a.size_usd size, a.mcap_usd mcap, a.umur_menit umurMenit, t.id tokenId
  FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca) WHERE a.arah = 'beli' AND a.pada > ? AND a.chain IN ('solana','robinhood') ORDER BY a.pada`).all(sejak) as Alert[];
const snapQ = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
interface Exit { nama: string; sl: number; tp1: number; trail: number; ts: number }
const X = (sl: number, tp1: number, trail: number, ts: number): Exit => ({ nama: `SL${sl} TP${tp1}/50 tr${trail} ts${ts}`, sl, tp1, trail, ts });
function sim(s: Snap[], i0: number, chain: string, x: Exit): { net: number; alasan: string } {
  const f = FEE[chain]!; const pct = f.pct, tetap = f.tetap;
  const hargaMasuk = s[i0]!.p * (1 + SLIP); let sisa = (MODAL - MODAL * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - SLIP) * (1 - pct) - tetap; sisa -= q; };
  const mulai = s[i0]!.ts;
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return { net: kas - MODAL, alasan: "putus" }; }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - x.sl / 100);
    if (p <= slH) { jual(Math.min(p, slH), 1); return { net: kas - MODAL, alasan: tp1 ? "trail" : "SL" }; }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), 0.5); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return { net: kas - MODAL, alasan: "ts" }; }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return { net: kas - MODAL, alasan: "akhir" };
}
const cache = new Map<number, { s: Snap[]; i0: number } | null>();
function jalur(a: Alert) { if (cache.has(a.id)) return cache.get(a.id)!; const s = snapQ.all(a.tokenId, a.pada - 60e3, a.pada + 6 * 3600e3) as Snap[]; const i0 = s.findIndex((p) => p.ts >= a.pada + JEDA); const v = i0 < 0 || s.length - i0 < 3 ? null : { s, i0 }; cache.set(a.id, v); return v; }
const isInti = (a: Alert) => inti.has(a.handle.toLowerCase());
const KANDIDAT: Array<{ nama: string; cocok: (a: Alert) => boolean; exit: Exit }> = [
  { nama: "solana trader inti (semua)", cocok: (a) => a.chain === "solana" && isInti(a), exit: X(50, 150, 45, 60) },
  { nama: "solana trader inti umur<24j MC<2jt", cocok: (a) => a.chain === "solana" && isInti(a) && (a.umurMenit ?? 1e9) < 1440 && (a.mcap ?? 1e12) < 2e6, exit: X(50, 150, 45, 60) },
  { nama: "robinhood trader inti (semua)", cocok: (a) => a.chain === "robinhood" && isInti(a), exit: X(50, 150, 45, 60) },
  { nama: "robinhood trader inti umur<24j MC<2jt", cocok: (a) => a.chain === "robinhood" && isInti(a) && (a.umurMenit ?? 1e9) < 1440 && (a.mcap ?? 1e12) < 2e6, exit: X(50, 150, 45, 60) },
  { nama: "solana inti umur<10m", cocok: (a) => a.chain === "solana" && isInti(a) && (a.umurMenit ?? 1e9) < 10, exit: X(35, 150, 30, 30) },
  { nama: "solana inti MC 0,5–2jt", cocok: (a) => a.chain === "solana" && isInti(a) && (a.mcap ?? 0) >= 5e5 && (a.mcap ?? 0) < 2e6, exit: X(50, 60, 30, 240) },
  { nama: "solana @frankdegods", cocok: (a) => a.chain === "solana" && a.handle.toLowerCase() === "frankdegods", exit: X(50, 150, 30, 60) },
  { nama: "solana @rugdalio", cocok: (a) => a.chain === "solana" && a.handle.toLowerCase() === "rugdalio", exit: X(50, 150, 45, 240) },
  { nama: "solana inti MC 0,5–2jt tanpa frankdegods", cocok: (a) => a.chain === "solana" && isInti(a) && a.handle.toLowerCase() !== "frankdegods" && (a.mcap ?? 0) >= 5e5 && (a.mcap ?? 0) < 2e6, exit: X(50, 60, 30, 240) },
  { nama: "robinhood @m0f0", cocok: (a) => a.chain === "robinhood" && a.handle.toLowerCase() === "m0f0", exit: X(50, 150, 45, 60) },
  { nama: "robinhood inti umur 6–24j", cocok: (a) => a.chain === "robinhood" && isInti(a) && (a.umurMenit ?? 0) >= 360 && (a.umurMenit ?? 0) < 1440, exit: X(50, 150, 45, 60) },
  { nama: "robinhood inti umur 6–24j tanpa m0f0", cocok: (a) => a.chain === "robinhood" && isInti(a) && a.handle.toLowerCase() !== "m0f0" && (a.umurMenit ?? 0) >= 360 && (a.umurMenit ?? 0) < 1440, exit: X(50, 150, 45, 60) },
  { nama: "robinhood inti MC 50–150k", cocok: (a) => a.chain === "robinhood" && isInti(a) && (a.mcap ?? 0) >= 5e4 && (a.mcap ?? 0) < 15e4, exit: X(35, 150, 30, 60) },
  { nama: "robinhood inti umur<1j MC<150k beli≥450", cocok: (a) => a.chain === "robinhood" && isInti(a) && (a.umurMenit ?? 1e9) < 60 && (a.mcap ?? 1e12) < 15e4 && (a.size ?? 0) >= 450, exit: X(50, 60, 30, 30) },
  { nama: "PEMBANDING solana inti umur<6j MC<500k (aturan F4S kini)", cocok: (a) => a.chain === "solana" && isInti(a) && (a.umurMenit ?? 1e9) < 360 && (a.mcap ?? 1e12) < 5e5 && (a.size ?? 0) >= 450, exit: X(30, 80, 40, 240) },
  { nama: "PEMBANDING robinhood inti umur<6j MC<500k (aturan F4R kini)", cocok: (a) => a.chain === "robinhood" && isInti(a) && (a.umurMenit ?? 1e9) < 360 && (a.mcap ?? 1e12) < 5e5 && (a.size ?? 0) >= 450, exit: X(30, 43, 40, 60) },
];
const TETANGGA = (x: Exit): Exit[] => [x, X(x.sl, x.tp1, x.trail, x.ts === 60 ? 120 : 60), X(x.sl === 50 ? 35 : 50, x.tp1, x.trail, x.ts), X(x.sl, x.tp1 === 150 ? 100 : 150, x.trail, x.ts), X(50, 150, 45, 60)];
const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
console.log(`modal $${MODAL}, ${HARI} hari, pecah di ${new Date(tengah).toISOString().slice(0, 10)}\n`);
console.log("irisan | exit || paruh1: n/menang/total/tanpaTerbaik || paruh2: n/menang/total/tanpaTerbaik || 5 exit tetangga total$: ");
for (const k of KANDIDAT) {
  const sub = alerts.filter((a) => k.cocok(a) && jalur(a));
  const paruh = (pred: (a: Alert) => boolean, x: Exit) => { const r = sub.filter(pred).map((a) => { const j = jalur(a)!; return sim(j.s, j.i0, a.chain, x).net; }); const tot = r.reduce((s, v) => s + v, 0); return { n: r.length, menang: r.filter((v) => v > 0).length, tot, tt: r.length ? tot - Math.max(...r) : 0 }; };
  const p1 = paruh((a) => a.pada < tengah, k.exit), p2 = paruh((a) => a.pada >= tengah, k.exit);
  const tet = TETANGGA(k.exit).map((x) => paruh(() => true, x)).map((r) => f(r.tot)).join(" ");
  console.log(`${k.nama} | ${k.exit.nama} || ${p1.n}/${p1.menang}/${f(p1.tot)}/${f(p1.tt)} || ${p2.n}/${p2.menang}/${f(p2.tot)}/${f(p2.tt)} || ${tet}`);
}
// sebaran harian (apakah untung datang dari satu hari saja?)
console.log("\nPER HARI (total$ dengan exit kandidat):");
for (const k of KANDIDAT.slice(0, 8)) {
  const perHari = new Map<string, number>();
  for (const a of alerts.filter((a) => k.cocok(a) && jalur(a))) { const j = jalur(a)!; const d = new Date(a.pada).toISOString().slice(5, 10); perHari.set(d, (perHari.get(d) ?? 0) + sim(j.s, j.i0, a.chain, k.exit).net); }
  console.log(`${k.nama}: ${[...perHari.entries()].sort().map(([d, v]) => `${d} ${f(v)}`).join(" · ")}`);
}
