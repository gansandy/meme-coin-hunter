'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { evaluateTwoPeriods } = require('./copytrade-replay-v2.cjs');

const candidates = [
  process.argv[2],
  path.join(process.cwd(), 'broke-14d-raw.json'),
  path.join(os.homedir(), 'Downloads', 'broke-14d-raw.json')
].filter(Boolean);

const file = candidates.find((p) => fs.existsSync(p));
if (!file) {
  console.error('File broke-14d-raw.json tidak ditemukan di:', candidates);
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const entries = raw.entries || [];
if (!entries.length) { console.error('Tidak ada entry di file JSON'); process.exit(1); }

const end = raw.nowSec;
const split = end - 7 * 86400;
const start = end - 14 * 86400;
const med = (arr) => { const s = arr.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

console.log(`=== DATASET: ${raw.wallet} (${raw.chain}) ===`);
console.log(`Entries: ${entries.length} | Skipped: ${(raw.skipped || []).length} | Median nCp: ${med(entries.map((x) => x.nCp))} | Median prem: x${med(entries.map((x) => x.E / x.leaderEntry)).toFixed(2)} | Median MC: $${Math.round(med(entries.map((x) => x.mc)) / 1000)}K`);
if ((raw.skipped || []).length) {
  const byR = {};
  for (const s of raw.skipped) byR[s.reason] = (byR[s.reason] || 0) + 1;
  console.log('Alasan skip:', byR);
}

const filters = [
  { name: 'SEMUA MC', fn: () => true },
  { name: 'MC < $10K', fn: (x) => x.mc < 10000 },
  { name: 'MC < $20K', fn: (x) => x.mc < 20000 }
];
const baseFees = { positionUSD: 15, buyFeePct: 0.01, sellFeePct: 0.02, buyFixedUSD: 0.05, sellFixedUSD: 0.05, candleMode: 'close' };
const setups = [
  { name: 'Direct | Copy Sell + SL -30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [] } },
  { name: 'Direct | Copy Sell + TP100(50%) + SL -30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [[2.0, 0.5]] } },
  { name: 'Direct | TP50(50%) TP150(100%) + SL -30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [[1.5, 0.5], [2.5, 1.0]] } },
  { name: 'Retrace(<=1.05x, 15m, hold) | Copy+SL-30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [], retrace: { maxWaitSec: 900, targetRatio: 1.05, minSpikeRatio: 1.15, requireLeaderStillHolding: true } } },
  { name: 'Retrace(<=1.05x, 15m, hold) | TP100(50%)+SL-30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [[2.0, 0.5]], retrace: { maxWaitSec: 900, targetRatio: 1.05, minSpikeRatio: 1.15, requireLeaderStillHolding: true } } },
  { name: 'Retrace(<=1.10x, 30m, hold) | Copy+SL-30%', cfg: { ...baseFees, follow: true, sl: 0.7, tps: [], retrace: { maxWaitSec: 1800, targetRatio: 1.10, minSpikeRatio: 1.15, requireLeaderStillHolding: true } } }
];

for (const flt of filters) {
  const sub = entries.filter(flt.fn);
  console.log(`\n--- ${flt.name} (n=${sub.length}) ---`);
  for (const st of setups) {
    const res = evaluateTwoPeriods(sub, st.cfg, { start, split, end });
    const [p1, p2] = res.periods;
    const tot = p1.pnlIncludingMark + p2.pnlIncludingMark;
    const tag = res.positiveBoth ? 'LOLOS 2P ✅' : 'GAGAL ❌';
    console.log(`${tag} | ${st.name} | M1: n=${p1.enteredCount}/${p1.count} $${p1.pnlIncludingMark.toFixed(1)} (bt${p1.maxLossStreak}) | M2: n=${p2.enteredCount}/${p2.count} $${p2.pnlIncludingMark.toFixed(1)} (bt${p2.maxLossStreak}) | Total: $${tot.toFixed(1)}`);
  }
}
