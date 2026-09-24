import fs from "node:fs";
import { nilaiSinyal } from "C:/Users/Sandy/Meme Coin Hunter/src2/alat/validasi-runner-oos.ts";
const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const H = JSON.parse(fs.readFileSync(R + "holdout.json", "utf8")), L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json", "utf8")), T = JSON.parse(fs.readFileSync(R + "tag-jupiter.json", "utf8"));
for (const U of [H.runner, H.asof]) for (const s of U) { const a = nilaiSinyal(s, L, T, "1m+15m"), b = nilaiSinyal([s[0], Math.floor(s[1] / 1000) * 1000, s[2], s[3]], L, T, "1m+15m");
  if (JSON.stringify(a.arm) !== JSON.stringify(b.arm)) { const t0 = s[1] / 1000; const near = (L.l1[s[0]] ?? []).map((c: number[]) => c[0] / 1000 - t0).filter((d: number) => Math.abs(d - 120) < 1 || Math.abs(d) < 1 || Math.abs(d - 3600) < 1);
    console.log(s[0].slice(0, 8), "pada ms", s[1], "1m offsets near boundary", near, "frac:", JSON.stringify(a.arm.rk), "floor:", JSON.stringify(b.arm.rk), "r80", a.arm.r80.keadaan, a.arm.r80.x, "->", b.arm.r80.keadaan, b.arm.r80.x); } }
