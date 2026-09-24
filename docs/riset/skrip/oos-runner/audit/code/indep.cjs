// Independent spec implementation (SPEK-OOS.md), 15m only, compared per signal with oos-hasil.json detail.
const fs = require("fs"); const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const H = JSON.parse(fs.readFileSync(R + "holdout.json")), L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json")), T = JSON.parse(fs.readFileSync(R + "tag-jupiter.json")), O = JSON.parse(fs.readFileSync(R + "oos-hasil.json"));
const E = Math.floor(L.diambil / 1000), net = (x) => (x * 0.9875 ** 2 * 5 - 0.004) / 5 - 1;
function arm(c, t0, k) { // k: null = rk, else drop fraction kept (0.2 / 0.3)
  let peak = null, entry = null, entryTs = null, last = null;
  for (const [ms, o, h, l, cl] of c) {
    const ts = ms / 1000;
    if (ts > t0 + 168 * 3600) { if (entry !== null) return { st: "hari7", x: (last) / entry }; return { st: "idle" }; }
    if (ts < t0 + 120) continue;
    if (entry === null) {
      if (k === null ? true : (peak !== null && cl <= peak * k)) { entry = cl * 1.02; entryTs = ts; last = cl; continue; }
      if (k !== null) peak = Math.max(peak ?? 0, h); continue;
    }
    last = cl; if (cl >= entry * 1.5) return { st: "tp", x: cl * 0.98 / entry };
  }
  if (entry === null) return { st: E >= t0 + 168 * 3600 ? "idle" : "menunggu" };
  const lastTs = c.length ? c[c.length - 1][0] / 1000 : 0;
  if (E - lastTs > 86400) return { st: "mati", x: 0, xs: 0 };
  return { st: "terbuka", x: last / entry, xs: 0 };
}
for (const [nama, U, key] of [["runner", H.runner, "runner|detail"], ["asof", H.asof, "asof_200k_1jt|detail"]]) {
  const det = new Map(O[key].map((d) => [d.ca, d])); let mism = 0; const v = [], vs = [], opp = [];
  for (const [ca, pada] of U) {
    const t0 = pada / 1000, ct = L.info[ca]?.ct ?? null, tg = (T[ca] ?? []).map((t) => t.toLowerCase());
    const exc = tg.some((t) => ["xstocks", "stocks", "rwa", "stablecoin"].includes(t)) || ct === null || t0 - ct > 30 * 86400;
    const d = det.get(ca);
    if (exc) { if (d.status !== "dikecualikan") { mism++; console.log("excl mismatch", ca); } continue; }
    const c = (L.l15[ca] ?? []).filter((x) => x[4] > 0 && x[0] / 1000 + 900 <= E).sort((a, b) => a[0] - b[0]);
    const r = { r80: arm(c, t0, 0.2), r70: arm(c, t0, 0.3), rk: arm(c, t0, null) };
    for (const a of ["r80", "r70", "rk"]) { const s = r[a].st + (r[a].x !== undefined ? " " + r[a].x.toFixed(3) : ""); if (s !== d[a]) { mism++; console.log(nama, ca.slice(0, 8), a, "mine", s, "orig", d[a]); } }
    if (r.r80.x !== undefined) { v.push(net(r.r80.x)); vs.push(net(r.r80.xs ?? r.r80.x)); }
    const o = (q, s) => (q.x === undefined ? 0 : net(s ? (q.xs ?? q.x) : q.x)); opp.push(o(r.r80, false) - o(r.rk, false));
  }
  const m = (a) => a.reduce((p, q) => p + q, 0) / a.length, s = [...v].sort((a, b) => a - b);
  console.log(nama, "mismatches", mism, "r80 n", v.length, "mean", (m(v) * 100).toFixed(2), "stress", (m(vs) * 100).toFixed(2), "true median", ((s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) * 100).toFixed(1), "r80-rk", (m(opp) * 100).toFixed(2));
}
