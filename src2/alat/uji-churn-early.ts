// Uji ⑤ churn bot early (belajar/early.ts churnBot): npx tsx src2/alat/uji-churn-early.ts
import { churnBot } from "../belajar/early.js";
let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };
const b = { churnSwapPerHolderJam: 5, churnVolMcMaks: 10, volMcTolak: 20 };
const sehat = churnBot({ swaps1h: 4104, holder: 5055, volume1h: 240_718, mcap: 682_000 }, b);
cek("SWARM (0,8 swap/holder, vol/MC 0,35×) bukan churn", !sehat.bendera && !sehat.wash && sehat.teks === null, sehat);
const goods = churnBot({ swaps1h: 11_300, holder: 1000, volume1h: 1_020_000, mcap: 100_000 }, b);
cek("GOODS (11,3/jam, 10,2×) = bendera churn, bukan wash", goods.bendera && !goods.wash && /11\.3\/jam/.test(goods.teks!) && /10\.2×/.test(goods.teks!), goods);
const asscat = churnBot({ swaps1h: 500, holder: 1000, volume1h: 271_000, mcap: 2_332 }, b);
cek("ASSCAT (vol/MC 116×) = wash → tolak", asscat.wash && asscat.bendera, asscat);
const kosong = churnBot({ swaps1h: null, holder: null, volume1h: null, mcap: null }, b);
cek("data kosong = UNKNOWN, bukan bendera", !kosong.bendera && !kosong.wash && kosong.swapPerHolderJam === null, kosong);
if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
