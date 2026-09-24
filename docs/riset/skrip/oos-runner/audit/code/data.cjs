const fs = require("fs"); const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const H = JSON.parse(fs.readFileSync(R + "holdout.json")), L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json")), T = JSON.parse(fs.readFileSync(R + "tag-jupiter.json"));
const D = JSON.parse(fs.readFileSync(R + "holdout-daftar.json"));
const iso = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
console.log("A", iso(H.A), "B", iso(H.B), "diambil", iso(L.diambil), "runner", H.runner.length, "asof", H.asof.length, "daftar", D.length);
const dmap = new Map(D.map(([ca, t]) => [ca, t]));
for (const [nama, U] of [["runner", H.runner], ["asof", H.asof]]) {
  const cas = U.map((s) => s[0]); console.log(nama, "dup", cas.length - new Set(cas).size, "0x", cas.filter((c) => c.startsWith("0x")).length,
    "outOfWindow", U.filter((s) => s[1] < H.A || s[1] > H.B).length, "mc range", Math.min(...U.map((s) => s[2])), Math.max(...U.map((s) => s[2])));
  let nNo1 = 0, nPartial1 = 0, dEarly = 0, noDaftar = 0, no15 = 0, first15late = 0, cnt1000 = 0, ctMs = 0, frac = 0;
  const rows = [];
  for (const [ca, pada, mc] of U) {
    const t0 = pada / 1000, d = dmap.get(ca);
    if (d === undefined) noDaftar++; else if (d < pada) dEarly++;
    const l1 = L.l1[ca] ?? [], l15 = L.l15[ca] ?? [];
    const in1 = l1.filter((c) => c[0] / 1000 >= t0 && c[0] / 1000 < t0 + 3600);
    const cov = l1.length ? [iso(l1[0][0]), iso(l1[l1.length - 1][0])] : null;
    if (l1.length && !in1.length) nNo1++;
    if (!l15.length) no15++;
    if (l15.length >= 1000 || l1.length >= 1000) cnt1000++;
    const ct = L.info[ca]?.ct; if (ct && ct > 1e11) ctMs++;
    const f15 = l15.length ? (l15[0][0] / 1000 - t0) : null; if (f15 !== null && f15 > 3600) first15late++;
    rows.push({ ca: ca.slice(0, 6), sig: iso(pada), daftar: d === undefined ? "-" : ((pada - d) / 60000).toFixed(0) + "m", n1: l1.length, in1h: in1.length, n15: l15.length, f15min: f15 === null ? null : (f15 / 60).toFixed(0), ctAgeD: ct ? ((t0 - ct) / 86400).toFixed(1) : ct, tags: JSON.stringify(T[ca] ?? null).slice(0, 40) });
  }
  console.log(nama, { noDaftar, daftarEarlierThanSignal: dEarly, l1PresentButNoneInFirstHour: nNo1, no15, first15AfterOneHour: first15late, cnt1000, ctLooksMs: ctMs });
  if (nama === "runner") console.table(rows);
}
