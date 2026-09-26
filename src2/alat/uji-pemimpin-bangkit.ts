// UJI PEMIMPIN NARASI BANGKIT (27 Sep 2026) — fungsi murni belajar/pemimpinBangkit.ts.
//   npx tsx src2/alat/uji-pemimpin-bangkit.ts
import { nilaiBangkit } from "../belajar/pemimpinBangkit.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
// KARDASHEV 27 Sep 05:15: +45 % 1 j, vol 1 j $337k, likuiditas $109k, MC $985k
const kar = { chainId: "solana", baseToken: { address: "5wW9", symbol: "KARDASHEV" }, priceChange: { h1: 45 }, volume: { h1: 337_000, h6: 520_000 }, liquidity: { usd: 109_000 }, marketCap: 985_000, pairCreatedAt: Date.now() - 13 * 3_600_000 };
const b = nilaiBangkit(kar);
uji("KARDASHEV (Elon) → bangkit, volume 1 j ≈ 9× rata-rata", !!b && b.kaliVol > 8 && b.kaliVol < 10, b);
uji("naik 20 % saja → bukan", nilaiBangkit({ ...kar, priceChange: { h1: 20 } }) === null);
uji("volume datar (1 j = rata-rata) → bukan", nilaiBangkit({ ...kar, volume: { h1: 50_000, h6: 300_000 } }) === null);
uji("likuiditas $8k → bukan", nilaiBangkit({ ...kar, liquidity: { usd: 8_000 } }) === null);
uji("MC $60k (tiruan kecil) → bukan", nilaiBangkit({ ...kar, marketCap: 60_000 }) === null);
uji("volume 6 j = volume 1 j (sebelumnya nol) → lonjakan dari nol, lolos", nilaiBangkit({ ...kar, volume: { h1: 100_000, h6: 100_000 } })?.kaliVol === Infinity);
uji("token baru 2 j (seperti WOOLLY) → bukan (urusan detektor narasi)", nilaiBangkit({ ...kar, pairCreatedAt: Date.now() - 2 * 3_600_000 }) === null);
uji("tanpa pairCreatedAt → bukan", nilaiBangkit({ ...kar, pairCreatedAt: undefined }) === null);
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
