// BACKTEST ARC DENGAN FEE (17 Sep 2026, arahan user: "lakukan test termasuk fee-nya, cari segala cara agar profit").
//
// Data: ember 5 menit per pool dari radar (arc_pool_5m) + fee LP pool (arc_pool.fee_ppm). Setiap sinyal masuk dinilai
// pada PENUTUPAN ember, harga masuk = tutup × (1 + slippage), dikenai fee pool + fee pelaksana per sisi + gas tetap.
// Exit diuji pada ember-ember berikutnya: SL memakai harga terendah ember (konservatif: SL menang bila SL & TP sama-sama
// tersentuh), TP memakai tertinggi, trailing dari puncak yang sudah lewat, time stop pada penutupan.
//   npx tsx src2/alat/backtest-arc.ts [--jam 24] [--modal 8] [--slip 1.5] [--feeExec 1] [--minN 20] [--top 20]
import { getDb } from "../db/database.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const JAM = arg("jam", 24), MODAL = arg("modal", 8), SLIP = arg("slip", 1.5) / 100, FEE_EXEC = arg("feeExec", 1) / 100, GAS = 0.004, MIN_N = arg("minN", 20), TOP = arg("top", 20);
const EMBER_MS = 5 * 60e3;

interface Bucket { ember: number; n: number; beli: number; jual: number; vol: number; buka: number; tutup: number; maks: number; min: number }
interface Pool { id: string; token: string; simbol: string | null; fee: number; lahir: number | null; b: Bucket[] }

const db = getDb();
const rows = db.prepare(
  `SELECT e.pool_id, e.ember, e.n_swap, e.n_beli, e.n_jual, e.vol_usd, e.harga_buka, e.harga_tutup, e.harga_maks, e.harga_min,
          p.token, p.simbol, p.fee_ppm, p.pada_lahir
     FROM arc_pool_5m e JOIN arc_pool p ON p.id = e.pool_id
    WHERE e.ember >= ? AND p.token IS NOT NULL AND p.fee_ppm IS NOT NULL AND lower(coalesce(p.simbol,'')) != 'usdc'
      AND e.harga_buka > 0 AND e.harga_tutup > 0 AND e.harga_maks > 0 AND e.harga_min > 0
    ORDER BY e.pool_id, e.ember`,
).all(Date.now() - JAM * 3600e3) as Array<{ pool_id: string; ember: number; n_swap: number; n_beli: number; n_jual: number; vol_usd: number; harga_buka: number; harga_tutup: number; harga_maks: number; harga_min: number; token: string; simbol: string | null; fee_ppm: number; pada_lahir: number | null }>;
const pools = new Map<string, Pool>();
for (const r of rows) {
  // buang ember dengan harga tak masuk akal (spike satu bacaan)
  if (r.harga_maks / r.harga_min > 50) continue;
  const p = pools.get(r.pool_id) ?? { id: r.pool_id, token: r.token, simbol: r.simbol, fee: r.fee_ppm / 1e6, lahir: r.pada_lahir, b: [] };
  p.b.push({ ember: r.ember, n: r.n_swap, beli: r.n_beli, jual: r.n_jual, vol: r.vol_usd, buka: r.harga_buka, tutup: r.harga_tutup, maks: r.harga_maks, min: r.harga_min });
  pools.set(r.pool_id, p);
}
console.log(`pool ${pools.size}, ember ${rows.length}, jendela ${JAM} jam, modal $${MODAL}, slippage ${(SLIP * 100).toFixed(1)}% + fee pelaksana ${(FEE_EXEC * 100).toFixed(1)}% per sisi, gas $${GAS}/tx`);
const feeDist = new Map<string, number>();
for (const p of pools.values()) { const k = p.fee <= 0.003 ? "≤0,3%" : p.fee <= 0.01 ? "≤1%" : p.fee <= 0.03 ? "≤3%" : p.fee <= 0.1 ? "≤10%" : ">10%"; feeDist.set(k, (feeDist.get(k) ?? 0) + 1); }
console.log("sebaran fee pool:", [...feeDist.entries()].map(([k, v]) => `${k}: ${v}`).join(" · "));

// ------------------------------------------------------------------------------------------------
interface Entry { nama: string; umurMaksJam: number; vol15Min: number; naik15Min: number; beliLebih: boolean }
interface Exit { nama: string; sl: number; tp1: number; porsi: number; trail: number; ts: number; tsMinNaik: number }
const ENTRIES: Entry[] = [];
for (const umur of [1, 3, 6]) for (const vol of [5000, 10000, 20000]) for (const naik of [10, 20, 35, 60]) for (const beliLebih of [true, false]) ENTRIES.push({ nama: `umur≤${umur}j vol15≥${vol / 1000}k naik15≥${naik}%${beliLebih ? " beli>jual" : ""}`, umurMaksJam: umur, vol15Min: vol, naik15Min: naik, beliLebih });
const EXITS: Exit[] = [];
for (const sl of [25, 40]) for (const tp1 of [40, 80, 150]) for (const trail of [30, 50]) for (const ts of [30, 60, 120]) EXITS.push({ nama: `SL${sl} TP${tp1}/50 tr${trail} ts${ts}`, sl, tp1, porsi: 0.5, trail, ts, tsMinNaik: 10 });

interface Trade { pool: string; masuk: number; keluar: number; netPct: number; netUsd: number; alasan: string; fee: number }

function simulasi(p: Pool, i: number, x: Exit, pakaiFee: boolean): Trade | null {
  const fee = pakaiFee ? p.fee : 0, slip = pakaiFee ? SLIP : 0, fx = pakaiFee ? FEE_EXEC : 0, gas = pakaiFee ? GAS : 0;
  const hargaMasuk = p.b[i]!.tutup * (1 + slip);
  const biayaBeli = MODAL * (fee + fx) + gas;
  const qty = (MODAL - biayaBeli) / hargaMasuk;
  let sisa = qty, kas = 0, puncak = hargaMasuk, tp1Kena = false;
  const jual = (harga: number, porsi: number) => { const q = sisa * porsi; const kotor = q * harga * (1 - slip); kas += kotor * (1 - fee - fx) - gas; sisa -= q; };
  const mulai = p.b[i]!.ember;
  for (let j = i + 1; j < p.b.length; j++) {
    const b = p.b[j]!;
    if (b.ember - p.b[j - 1]!.ember > 6 * EMBER_MS) { jual(p.b[j - 1]!.tutup, 1); return hasil(p, mulai, p.b[j - 1]!.ember, kas, "data putus"); }
    const slHarga = tp1Kena ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - x.sl / 100);
    if (b.min <= slHarga) { jual(slHarga, 1); return hasil(p, mulai, b.ember, kas, tp1Kena ? "trailing" : "SL"); }
    if (!tp1Kena && b.maks >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi); tp1Kena = true; }
    puncak = Math.max(puncak, b.maks);
    if (tp1Kena) { const tr = puncak * (1 - x.trail / 100); if (b.tutup <= tr && b.min <= tr) { jual(tr, 1); return hasil(p, mulai, b.ember, kas, "trailing"); } }
    if (!tp1Kena && b.ember - mulai >= x.ts * 60e3 && b.tutup < hargaMasuk * (1 + x.tsMinNaik / 100)) { jual(b.tutup, 1); return hasil(p, mulai, b.ember, kas, "time stop"); }
  }
  if (sisa > 0) jual(p.b[p.b.length - 1]!.tutup, 1);
  return hasil(p, mulai, p.b[p.b.length - 1]!.ember, kas, "akhir data");
  function hasil(pp: Pool, m: number, k: number, kasAkhir: number, alasan: string): Trade { const net = kasAkhir - MODAL; return { pool: pp.id, masuk: m, keluar: k, netPct: (net / MODAL) * 100, netUsd: net, alasan, fee: pp.fee }; }
}

function sinyal(p: Pool, i: number, e: Entry): boolean {
  if (i < 2) return false;
  const b = p.b[i]!, b1 = p.b[i - 1]!, b2 = p.b[i - 2]!;
  if (b.ember - b2.ember !== 2 * EMBER_MS) return false; // 3 ember berurutan
  if (p.lahir !== null && (b.ember + EMBER_MS - p.lahir) / 3600e3 > e.umurMaksJam) return false;
  if (p.lahir === null) return false; // umur tidak diketahui → tidak diuji (jujur)
  const vol15 = b.vol + b1.vol + b2.vol;
  if (vol15 < e.vol15Min) return false;
  const naik15 = (b.tutup / b2.buka - 1) * 100;
  if (naik15 < e.naik15Min) return false;
  if (e.beliLebih && b.beli + b1.beli + b2.beli <= b.jual + b1.jual + b2.jual) return false;
  return true;
}

interface Ringkas { entry: string; exit: string; n: number; menang: number; total: number; rata: number; median: number; terburuk: number; drawdown: number; tanpaTerbaik: number; totalTanpaFee: number }
const hasil: Ringkas[] = [];
for (const e of ENTRIES) {
  // sinyal per pool (satu posisi per pool pada satu waktu; masuk lagi boleh setelah keluar)
  const sinyalPool = new Map<string, number[]>();
  for (const p of pools.values()) { const idx: number[] = []; for (let i = 0; i < p.b.length; i++) if (sinyal(p, i, e)) idx.push(i); if (idx.length) sinyalPool.set(p.id, idx); }
  for (const x of EXITS) {
    const trades: Trade[] = []; let tanpaFee = 0;
    for (const [id, idx] of sinyalPool) {
      const p = pools.get(id)!; let sampai = -Infinity;
      for (const i of idx) {
        if (p.b[i]!.ember <= sampai) continue;
        const t = simulasi(p, i, x, true); if (!t) continue;
        trades.push(t); sampai = t.keluar;
        const t0 = simulasi(p, i, x, false); if (t0) tanpaFee += t0.netUsd;
      }
    }
    if (trades.length < MIN_N) continue;
    trades.sort((a, b) => a.masuk - b.masuk);
    let ekuitas = 0, puncak = 0, dd = 0;
    for (const t of trades) { ekuitas += t.netUsd; puncak = Math.max(puncak, ekuitas); dd = Math.min(dd, ekuitas - puncak); }
    const pct = trades.map((t) => t.netPct).sort((a, b) => a - b);
    const total = trades.reduce((s, t) => s + t.netUsd, 0);
    const terbaik = Math.max(...trades.map((t) => t.netUsd));
    hasil.push({ entry: e.nama, exit: x.nama, n: trades.length, menang: trades.filter((t) => t.netUsd > 0).length / trades.length, total, rata: total / trades.length, median: pct[Math.floor(pct.length / 2)]!, terburuk: pct[0]!, drawdown: dd, tanpaTerbaik: total - terbaik, totalTanpaFee: tanpaFee });
  }
}
hasil.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(2);
console.log(`\nkombinasi diuji: ${ENTRIES.length * EXITS.length}, lolos n≥${MIN_N}: ${hasil.length}\n`);
console.log("TERBAIK (urut PnL tanpa posisi terbaik — anti 'menang sekali'):");
console.log("n    menang  total$    /trade   tanpaTerbaik  median%  terburuk%  DD$     tanpaFee$  entry | exit");
for (const h of hasil.slice(0, TOP)) console.log(`${String(h.n).padStart(4)} ${(h.menang * 100).toFixed(0).padStart(5)}%  ${f(h.total).padStart(8)}  ${f(h.rata).padStart(7)}  ${f(h.tanpaTerbaik).padStart(12)}  ${f(h.median).padStart(7)}  ${f(h.terburuk).padStart(8)}  ${f(h.drawdown).padStart(7)}  ${f(h.totalTanpaFee).padStart(9)}  ${h.entry} | ${h.exit}`);
const negatif = hasil.filter((h) => h.tanpaTerbaik < 0).length;
console.log(`\nkombinasi rugi (tanpa terbaik < 0): ${negatif} dari ${hasil.length}; fee memakan rata-rata ${hasil.length ? f(hasil.reduce((s, h) => s + (h.totalTanpaFee - h.total), 0) / hasil.length) : "-"} $ per kombinasi`);
