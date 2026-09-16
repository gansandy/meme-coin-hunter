// BACKTEST GELOMBANG KEDUA / McLAREN (17 Sep 2026): BUKAN ikut alert, tapi MASUK SETELAH KERUMUNAN KELUAR.
// Untuk tiap token yang pernah dapat alert beli KOL (14 hari): puncak = harga tertinggi dalam 6 jam sesudah alert pertama;
// masuk saat harga pertama kali turun ≤ (100 − jatuh)% dari puncak, ≥ tunggu menit sesudah puncak, dan harga sudah
// bertahan (tutup ≥ terendah 30 menit terakhir × 1,05 = ada pembeli). Exit: SL, TP jual 50 %, trailing, time stop.
// Fee sama dengan backtest-alert (pool + pelaksana per sisi + biaya tetap per tx).
//   npx tsx src2/alat/backtest-gelombang2.ts [--hari 14] [--modal 8] [--pctSol 2.25] [--tetapSol 0.207]
import { getDb, kvGetJson } from "../db/database.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const HARI = arg("hari", 14), MODAL = arg("modal", 8), SLIP = arg("slip", 1.5) / 100;
const FEE: Record<string, { pct: number; tetap: number }> = {
  solana: { pct: arg("pctSol", 2.25) / 100, tetap: arg("tetapSol", 0.207) },
  robinhood: { pct: arg("pctRh", 2) / 100, tetap: arg("tetapRh", 0.27) },
};
const db = getDb();
const sejak = Date.now() - HARI * 86400e3;
const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));
interface Snap { ts: number; p: number }
const tokenQ = db.prepare(`SELECT t.id tokenId, t.chain, a.pada, a.handle, a.mcap_usd mcap FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
  WHERE a.arah = 'beli' AND a.pada > ? AND a.chain IN ('solana','robinhood') AND a.id IN (SELECT MIN(id) FROM kol_alert WHERE arah = 'beli' AND pada > ? GROUP BY chain, lower(ca))`);
const tokens = tokenQ.all(sejak, sejak) as Array<{ tokenId: number; chain: string; pada: number; handle: string; mcap: number | null }>;
const snapQ = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
console.log(`token ber-alert pertama ${tokens.length} (${HARI} hari), modal $${MODAL}`);

interface Exit { nama: string; sl: number; tp1: number; trail: number; ts: number }
const EXITS: Exit[] = [];
for (const sl of [30, 50]) for (const tp1 of [50, 100, 200]) for (const trail of [30, 50]) for (const ts of [120, 360]) EXITS.push({ nama: `SL${sl} TP${tp1}/50 tr${trail} ts${ts}`, sl, tp1, trail, ts });
interface Masuk { nama: string; jatuh: number; tunggu: number; tahan: boolean; intiSaja: boolean }
const MASUK: Masuk[] = [];
for (const jatuh of [70, 80, 90]) for (const tunggu of [30, 120]) for (const tahan of [true, false]) for (const intiSaja of [true, false]) MASUK.push({ nama: `jatuh≥${jatuh}% tunggu≥${tunggu}m${tahan ? " bertahan" : ""}${intiSaja ? " inti" : ""}`, jatuh, tunggu, tahan, intiSaja });

function sim(s: Snap[], i0: number, chain: string, x: Exit, pakaiFee: boolean): number {
  const f = FEE[chain]!; const pct = pakaiFee ? f.pct : 0, tetap = pakaiFee ? f.tetap : 0, slip = pakaiFee ? SLIP : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip); let sisa = (MODAL - MODAL * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = s[i0]!.ts;
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 30 * 60e3) { jual(s[i - 1]!.p, 1); return kas - MODAL; }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - x.sl / 100);
    if (p <= slH) { jual(Math.min(p, slH), 1); return kas - MODAL; }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), 0.5); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return kas - MODAL; }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return kas - MODAL;
}

// titik masuk per token per aturan MASUK
const jalurTok = new Map<number, Snap[]>();
for (const t of tokens) jalurTok.set(t.tokenId, snapQ.all(t.tokenId, t.pada, t.pada + 30 * 3600e3) as Snap[]);
const hasil: Array<{ masuk: string; exit: string; n: number; menang: number; total: number; tt: number; tanpaFee: number; p1: number; p2: number }> = [];
const tengah = sejak + (HARI / 2) * 86400e3;
for (const m of MASUK) {
  const titik: Array<{ t: typeof tokens[number]; s: Snap[]; i0: number }> = [];
  for (const t of tokens) {
    if (m.intiSaja && !inti.has(t.handle.toLowerCase())) continue;
    const s = jalurTok.get(t.tokenId)!; if (s.length < 20) continue;
    // puncak dalam 6 jam pertama
    let iP = 0; for (let i = 0; i < s.length && s[i]!.ts <= t.pada + 6 * 3600e3; i++) if (s[i]!.p > s[iP]!.p) iP = i;
    const puncak = s[iP]!.p;
    for (let i = iP + 1; i < s.length; i++) {
      if (s[i]!.ts - s[iP]!.ts < m.tunggu * 60e3) continue;
      if (s[i]!.p > puncak * (1 - m.jatuh / 100)) continue;
      if (m.tahan) { let min30 = Infinity; for (let k = i; k >= 0 && s[i]!.ts - s[k]!.ts <= 30 * 60e3; k--) min30 = Math.min(min30, s[k]!.p); if (s[i]!.p < min30 * 1.05) continue; }
      if (s.length - i < 5) break;
      titik.push({ t, s, i0: i }); break; // satu kali masuk per token
    }
  }
  if (titik.length < 25) continue;
  for (const x of EXITS) {
    const nets = titik.map((k) => ({ net: sim(k.s, k.i0, k.t.chain, x, true), net0: sim(k.s, k.i0, k.t.chain, x, false), pada: k.t.pada }));
    const total = nets.reduce((a, b) => a + b.net, 0);
    hasil.push({ masuk: m.nama, exit: x.nama, n: nets.length, menang: nets.filter((v) => v.net > 0).length / nets.length, total, tt: total - Math.max(...nets.map((v) => v.net)), tanpaFee: nets.reduce((a, b) => a + b.net0, 0), p1: nets.filter((v) => v.pada < tengah).reduce((a, b) => a + b.net, 0), p2: nets.filter((v) => v.pada >= tengah).reduce((a, b) => a + b.net, 0) });
  }
}
hasil.sort((a, b) => b.tt - a.tt);
const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
console.log(`kombinasi ${hasil.length}\n n   menang  total$   tanpaTerbaik  tanpaFee$  paruh1$  paruh2$  masuk | exit`);
for (const h of hasil.slice(0, 20)) console.log(`${String(h.n).padStart(4)} ${(h.menang * 100).toFixed(0).padStart(5)}%  ${f(h.total).padStart(7)}  ${f(h.tt).padStart(12)}  ${f(h.tanpaFee).padStart(9)}  ${f(h.p1).padStart(7)}  ${f(h.p2).padStart(7)}  ${h.masuk} | ${h.exit}`);
console.log(`kombinasi rugi (tanpa terbaik < 0): ${hasil.filter((h) => h.tt < 0).length}/${hasil.length}`);
