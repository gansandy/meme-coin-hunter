// Uji MURNI hitungStatWallet (Profit v1 A6). npx tsx src2/alat/uji-wallet-emas.ts
import { hitungStatWallet, type TxTape } from "../belajar/walletEmas.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }
const t0 = 1_700_000_000_000;
const rh: TxTape[] = [
  { wallet: "0xa", handle: "ali", token: "t1", ts: t0, side: "buy", usd: 100, amount: 1000 },
  { wallet: "0xa", handle: "ali", token: "t1", ts: t0 + 30 * 60e3, side: "sell", usd: 300, amount: 1000 },       // +200, pegang 30 mnt
  { wallet: "0xa", handle: "ali", token: "t2", ts: t0, side: "buy", usd: 100, amount: 100 },
  { wallet: "0xa", handle: "ali", token: "t2", ts: t0 + 10 * 60e3, side: "sell", usd: 20, amount: 50 },           // jual separuh: 20 − 50 = −30
  { wallet: "0xa", handle: "ali", token: "t3", ts: t0, side: "sell", usd: 999, amount: 10 },                      // jual tanpa beli → diabaikan
  { wallet: "0xa", handle: "ali", token: "t4", ts: t0, side: "buy", usd: 50, amount: 10 },                        // belum jual
];
const [a] = hitungStatWallet(rh, true);
harap(!!a && a.nToken === 3 && a.nJual === 2 && a.menang === 1, `RH: 3 token dibeli, 2 ada jual, 1 menang (${JSON.stringify(a)})`);
harap(!!a && Math.abs(a.realized - 170) < 1e-9 && Math.abs(a.tanpaTerbaik - -30) < 1e-9, `RH: realized +200 − 30 = 170, tanpa terbaik −30`);
harap(!!a && a.holdMedMenit === 10 && a.beliMedUsd === 100, `RH: median pegang & beli pertama (${a?.holdMedMenit}, ${a?.beliMedUsd})`);
const sol: TxTape[] = [
  { wallet: "Sol1", handle: null, token: "c", ts: t0, side: "buy", usd: 50, amount: null },
  { wallet: "Sol1", handle: null, token: "c", ts: t0 + 60e3, side: "sell", usd: 80, amount: null },               // +30, terakhir jual
  { wallet: "Sol1", handle: null, token: "d", ts: t0, side: "buy", usd: 50, amount: null },
  { wallet: "Sol1", handle: null, token: "d", ts: t0 + 60e3, side: "sell", usd: 10, amount: null },
  { wallet: "Sol1", handle: null, token: "d", ts: t0 + 120e3, side: "buy", usd: 40, amount: null },               // terakhir beli → belum dihitung
];
const [s] = hitungStatWallet(sol, false);
harap(!!s && s.nJual === 1 && Math.abs(s.realized - 30) < 1e-9, `Solana: hanya token yang terakhir dijual dihitung (+30) (${JSON.stringify(s)})`);
console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
