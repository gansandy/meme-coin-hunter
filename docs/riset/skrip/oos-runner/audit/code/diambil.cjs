const fs = require("fs"); const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json")); const d = L.diambil / 1000;
let maxOpen = 0, afterD = 0, inProg = 0, lastPerTok = [];
for (const [ca, a] of Object.entries(L.l15)) { if (!a.length) continue; const o = a[a.length - 1][0] / 1000; maxOpen = Math.max(maxOpen, o); if (o > d) afterD++; if (o + 900 > d) inProg++; lastPerTok.push(((d - o) / 3600).toFixed(1)); 
  for (let i = 1; i < a.length; i++) if (a[i][0] <= a[i-1][0]) console.log("unsorted/dup", ca, i); for (const c of a) if (c[0] % 60000) { console.log("unaligned", ca, c[0]); break; } }
console.log({ diambilISO: new Date(L.diambil).toISOString(), maxOpenMinusDiambilSec: maxOpen - d, tokensWithCandleOpenAfterDiambil: afterD, tokensWithInProgressLast: inProg });
console.log("hours since last 15m candle per token (sorted):", lastPerTok.map(Number).sort((a,b)=>b-a).slice(0,12).join(" "));
