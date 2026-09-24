// Independent re-implementation of the pre-registered runner-dip OOS analysis (15m candles only).
// Built ONLY from SPEK-OOS.md + pre-registration section of docs/riset/runner-dip-24sep.md + raw data files.
// Usage: node reimpl.cjs [--lastAll]   (--lastAll: "dead" test uses last candle incl. unclosed one)
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..', '..');
const H = JSON.parse(fs.readFileSync(path.join(DIR, 'holdout.json'), 'utf8'));
const L = JSON.parse(fs.readFileSync(path.join(DIR, 'holdout-lilin.json'), 'utf8'));
const TAGS = JSON.parse(fs.readFileSync(path.join(DIR, 'tag-jupiter.json'), 'utf8'));
const LAST_ALL = process.argv.includes('--lastAll');

const nowS = L.diambil / 1000;
const BAD_TAGS = new Set(['xstocks', 'stocks', 'rwa', 'stablecoin']);
const net = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1;

function excludedReason(ca, signalMs) {
  const tags = TAGS[ca];
  if (Array.isArray(tags) && tags.some((t) => BAD_TAGS.has(String(t).toLowerCase()))) return 'tag';
  const ct = L.info[ca] ? L.info[ca].ct : null;
  if (ct === null || ct === undefined) return 'ct-null';
  if (signalMs / 1000 - ct > 30 * 86400) return 'age>30d';
  return null;
}

// arm: 'rk' | number (drop fraction threshold: 0.20 for r80, 0.30 for r70)
function simulate(candles, t0, arm, lastOpenS) {
  const horizon = t0 + 168 * 3600;
  let peak = null;
  let entry = null; // {price, openS, close}
  let lastEvalClose = null; // close of last candle evaluated while in position
  for (const c of candles) {
    const [oMs, , h, , cl] = c;
    const oS = oMs / 1000;
    if (oS > horizon) {
      if (entry) {
        const exitClose = lastEvalClose !== null ? lastEvalClose : entry.close;
        const x = exitClose / entry.price;
        return { state: 'hari7', x, xs: x };
      }
      return { state: 'idle', x: null, xs: null };
    }
    if (!entry) {
      if (arm === 'rk') {
        entry = { price: cl * 1.02, openS: oS, close: cl };
        continue;
      }
      if (peak === null) { peak = h; continue; }
      if (cl <= peak * arm) {
        entry = { price: cl * 1.02, openS: oS, close: cl };
        continue;
      }
      peak = Math.max(peak, h);
      continue;
    }
    // in position; candles strictly after entry candle
    if (oS <= entry.openS) continue;
    lastEvalClose = cl;
    if (cl >= entry.price * 1.5) {
      const x = (cl * 0.98) / entry.price;
      return { state: 'tp', x, xs: x };
    }
  }
  // end of data
  if (!entry) return { state: 'waiting', x: null, xs: null };
  if (lastOpenS < nowS - 24 * 3600) return { state: 'dead', x: 0, xs: 0 };
  const lastClose = lastEvalClose !== null ? lastEvalClose : entry.close;
  return { state: 'open', x: lastClose / entry.price, xs: 0 };
}

function runUniverse(rows) {
  const out = [];
  for (const [ca, signalMs, mc, caller] of rows) {
    const reason = excludedReason(ca, signalMs);
    const rec = { ca, signalMs, caller, excluded: !!reason, reason };
    if (!reason) {
      const raw = (L.l15[ca] || []).slice().sort((a, b) => a[0] - b[0]);
      const closed = raw.filter((c) => c[0] / 1000 + 900 <= nowS);
      const t0 = signalMs / 1000;
      const elig = closed.filter((c) => c[0] / 1000 >= t0 + 120);
      const lastSet = LAST_ALL ? raw : closed;
      const lastOpenS = lastSet.length ? lastSet[lastSet.length - 1][0] / 1000 : -Infinity;
      rec.nCandles = elig.length;
      rec.r80 = simulate(elig, t0, 0.2, lastOpenS);
      rec.r70 = simulate(elig, t0, 0.3, lastOpenS);
      rec.rk = simulate(elig, t0, 'rk', lastOpenS);
    }
    out.push(rec);
  }
  return out;
}

function summarize(recs) {
  const ev = recs.filter((r) => !r.excluded);
  const s = { nSignals: recs.length, nExcluded: recs.length - ev.length, nEvaluated: ev.length };
  for (const arm of ['r80', 'r70', 'rk']) {
    const pos = ev.filter((r) => r[arm].x !== null);
    const nn = pos.map((r) => net(r[arm].x));
    const ns = pos.map((r) => net(r[arm].xs));
    const states = {};
    for (const r of ev) states[r[arm].state] = (states[r[arm].state] || 0) + 1;
    const sorted = nn.slice().sort((a, b) => a - b);
    const med = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
    s[arm] = {
      n: pos.length,
      meanNormal: nn.length ? nn.reduce((a, b) => a + b, 0) / nn.length : null,
      meanStress: ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null,
      medianNormal: med,
      winRate: nn.length ? nn.filter((v) => v > 0).length / nn.length : null,
      states,
    };
  }
  const v = (r, arm, k) => (r[arm].x === null ? 0 : net(r[arm][k]));
  const dN = ev.map((r) => v(r, 'r80', 'x') - v(r, 'rk', 'x'));
  const dS = ev.map((r) => v(r, 'r80', 'xs') - v(r, 'rk', 'xs'));
  s.r80MinusRkNormal = dN.reduce((a, b) => a + b, 0) / dN.length;
  s.r80MinusRkStress = dS.reduce((a, b) => a + b, 0) / dS.length;
  return s;
}

const res = {}, summary = {};
for (const u of ['runner', 'asof']) {
  const recs = runUniverse(H[u]);
  summary[u] = summarize(recs);
  res[u] = recs.map((r) => {
    const o = { ca: r.ca, excluded: r.excluded };
    if (r.excluded) { o.reason = r.reason; return o; }
    for (const arm of ['r80', 'r70', 'rk']) o[arm] = { state: r[arm].state, x: r[arm].x, xStress: r[arm].xs };
    return o;
  });
}
res.summary = summary;
res.meta = { diambil: L.diambil, lastAll: LAST_ALL, candles: '15m only' };
const outName = LAST_ALL ? 'reimpl-hasil-lastAll.json' : 'reimpl-hasil.json';
fs.writeFileSync(path.join(__dirname, outName), JSON.stringify(res, null, 1));
console.log(JSON.stringify(summary, null, 1));
