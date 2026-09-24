import { getConfig } from "C:/Users/Sandy/Meme Coin Hunter/src2/config.ts";
import { bersihPraReg, bersihPaper } from "C:/Users/Sandy/Meme Coin Hunter/src2/belajar/kontrakPaper.ts";
const m = getConfig().ujiKertas.modalUsd;
console.log("modal", m);
for (const x of [0, 0.5, 1, 1.5, 2.3]) {
  const f = (x * 0.9875 ** 2 * 5 - 0.004) / 5;
  console.log(x, bersihPraReg(x), f, Math.abs(bersihPraReg(x) - f) < 1e-12, "paper", bersihPaper(x));
}
