const fs = require("fs"); const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json"));
let al15 = 0, n15 = 0, hyp = { open: [0, 0], close: [0, 0] };
for (const [ca, a15] of Object.entries(L.l15)) {
  for (const c of a15) { n15++; if ((c[0] / 1000) % 900 === 0) al15++; }
  const m1 = new Map((L.l1[ca] ?? []).map((c) => [c[0], c]));
  for (const c of a15) {
    // hypothesis OPEN: 1m candles in [T, T+900) ; hypothesis CLOSE: 1m candles in [T-900, T)
    for (const [k, lo] of [["open", c[0]], ["close", c[0] - 900e3]]) {
      const sub = []; for (let t = lo; t < lo + 900e3; t += 60e3) if (m1.has(t)) sub.push(m1.get(t));
      if (sub.length < 15) continue; // only full coverage
      const hi = Math.max(...sub.map((x) => x[2])), lw = Math.min(...sub.map((x) => x[3])), cl = sub[sub.length - 1][4], op = sub[0][1];
      const ok = [hi / c[2], lw / c[3], cl / c[4], op / c[1]].every((r) => Math.abs(r - 1) < 1e-4);
      hyp[k][0]++; if (ok) hyp[k][1]++;
    }
  }
}
console.log({ n15, alignedTo900: al15, fullyCovered15mCandles_OpenHypothesis_match: hyp.open, CloseHypothesis_match: hyp.close });
