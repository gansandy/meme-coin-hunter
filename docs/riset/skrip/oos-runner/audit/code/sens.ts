import fs from "node:fs";
import { nilaiSinyal, ringkas } from "C:/Users/Sandy/Meme Coin Hunter/src2/alat/validasi-runner-oos.ts";
import { bersihPraReg } from "C:/Users/Sandy/Meme Coin Hunter/src2/belajar/kontrakPaper.ts";
const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const H = JSON.parse(fs.readFileSync(R + "holdout.json", "utf8")), L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json", "utf8")), T = JSON.parse(fs.readFileSync(R + "tag-jupiter.json", "utf8"));
const D = new Map<string, number>(JSON.parse(fs.readFileSync(R + "holdout-daftar.json", "utf8")));
const pct = (x: number) => (x * 100).toFixed(1) + "%";
for (const [nama, U] of [["runner", H.runner], ["asof", H.asof]] as const) {
  // 1m window actually fetched = [daftar-60s, daftar+80min]; incomplete if it does not cover [t0, t0+3600)
  const incompl = (s: any) => { const d = D.get(s[0])!; return d + 80 * 60e3 < s[1] + 3600e3; };
  const bad = U.filter(incompl).map((s: any) => s[0].slice(0, 6));
  const hyb = U.map((s: any) => nilaiSinyal(s, L, T, incompl(s) ? "15m" : "1m+15m"));
  const drop = U.filter((s: any) => !incompl(s)).map((s: any) => nilaiSinyal(s, L, T, "1m+15m"));
  for (const [lbl, hs] of [["fallback-15m for incomplete", hyb], ["drop incomplete", drop]] as const) { const r = ringkas(hs, (x) => bersihPraReg(x)) as any;
    console.log(`${nama} 1m+15m [${lbl}; incomplete=${bad.length}: ${bad.join(",")}]: r80 n${r.perArm.r80.n} ${pct(r.perArm.r80.rata)} stres ${pct(r.perArm.r80.rataStres)} ${JSON.stringify(r.perArm.r80.keadaan)} | rk ${pct(r.perArm.rk.rata)} | r80-rk ${pct(r.r80_rk.rata)} [${pct(r.r80_rk.p5)};${pct(r.r80_rk.p95)}] stres ${pct(r.r80_rk_stres.rata)}`); }
}
