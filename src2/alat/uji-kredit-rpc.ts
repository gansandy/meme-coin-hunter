// UJI HEMAT KREDIT QUICKNODE (27 Sep 2026) — fungsi murni util/kreditRpc.ts.
//   npx tsx src2/alat/uji-kredit-rpc.ts
import { chainQuicknode, hematUrut, quicknode } from "../util/kreditRpc.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const QB = "https://abc.bsc.quiknode.pro/KEY/", QR = "https://x.robinhood-mainnet.quiknode.pro/KEY/", AL = "https://robinhood-mainnet.g.alchemy.com/v2/K", PUB = "https://rpc.mainnet.chain.robinhood.com";
uji("quicknode() mengenali host berbayar", quicknode(QB) && quicknode(QR) && !quicknode(AL) && !quicknode(PUB));
uji("chainQuicknode: bsc / robinhood / solana", chainQuicknode(QB) === "bsc" && chainQuicknode(QR) === "robinhood" && chainQuicknode("https://y.solana-mainnet.quiknode.pro/K/") === "solana");
const u = hematUrut([QR, AL, PUB]);
uji("hematUrut: QuickNode pindah ke paling akhir, urutan lain tetap", u[0] === AL && u[1] === PUB && u[2] === QR, u);
uji("hematUrut: tanpa QuickNode tidak berubah", JSON.stringify(hematUrut([AL, PUB])) === JSON.stringify([AL, PUB]));
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
