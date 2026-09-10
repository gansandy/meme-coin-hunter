import { loadConfig } from "../config.js";
import { biayaTetapPerTxUsd, estimasiBiayaPulangPergi, sewaAkunTokenUsd } from "../dagang/biaya.js";

// UJI MODEL BIAYA PER CHAIN (10 Sep 2026).
// Mencetak biaya pulang-pergi $5/$10/$20/$30 per chain, SEBELUM (model lama: semua chain memakai
// biaya tetap Solana) vs SESUDAH (paper.biayaTetapPerTxUsd per chain, sewa ATA hanya Solana).
// "Sebelum" = estimasiBiayaPulangPergi tanpa chain — jalur ini persis perilaku lama.
// Jalankan: npx tsx src2/alat/uji-biaya.ts [likuiditasUsd=20000]

const cfg = loadConfig();
const liq = Number(process.argv[2] ?? 20_000);
const chains = ["solana", "bsc", "robinhood", "base"] as const;
const ukuran = [5, 10, 20, 30];
const p = cfg.paper;

console.log(`Config paper: feeDex ${p.feeDexPct}% + feeGmgn ${p.feeGmgnPct}% per leg, slippage dasar ${p.slippageDasarPct}%, likuiditas uji $${liq}`);
console.log(`Biaya tetap lama (semua chain): $${(p.priorityFeeUsd + p.jitoTipUsd + p.baseFeeUsd).toFixed(4)}/tx; sewa ATA $${p.sewaAkunTokenUsd} (klaim: ${p.klaimSewaAkun})`);
console.log(`Biaya tetap per chain sekarang: ${chains.map((c) => `${c}=$${biayaTetapPerTxUsd(c).toFixed(4)}`).join("  ")}`);
console.log(`Sewa ATA per chain: ${chains.map((c) => `${c}=$${sewaAkunTokenUsd(c).toFixed(3)}`).join("  ")}\n`);

const f = (n: number) => n.toFixed(3).padStart(7);
const fp = (n: number) => `${n.toFixed(2)}%`.padStart(7);

for (const [nBeli, nJual] of [[1, 1], [1, 2]] as const) {
  console.log(`=== ${nBeli} beli + ${nJual} jual (${nBeli + nJual} tx) ===`);
  console.log("chain      size   sebelum$  sebelum%   sesudah$  sesudah%   selisih$  layak(sebelum→sesudah)");
  for (const c of chains) {
    for (const u of ukuran) {
      const lama = estimasiBiayaPulangPergi(u, liq, nBeli, nJual); // tanpa chain = model lama
      const baru = estimasiBiayaPulangPergi(u, liq, nBeli, nJual, c);
      console.log(
        `${c.padEnd(10)} $${String(u).padEnd(4)} ${f(lama.biayaUsd)} ${fp(lama.biayaPct)}   ${f(baru.biayaUsd)} ${fp(baru.biayaPct)}   ${f(baru.biayaUsd - lama.biayaUsd)}   ${lama.layak}→${baru.layak}`,
      );
    }
  }
  console.log();
}

// Jaminan: Solana harus identik dengan model lama pada semua ukuran (syarat tugas #3 & #5)
let beda = 0;
for (const u of [1, 2.5, 5, 10, 20, 30, 50, 100]) {
  for (const [nb, nj] of [[1, 1], [1, 2], [2, 3]] as const) {
    const a = estimasiBiayaPulangPergi(u, liq, nb, nj);
    const b = estimasiBiayaPulangPergi(u, liq, nb, nj, "solana");
    if (a.biayaUsd !== b.biayaUsd || a.layak !== b.layak || a.breakevenPct !== b.breakevenPct) beda++;
  }
}
console.log(beda === 0 ? "OK: Solana identik dengan model lama (biaya, layak, breakeven)." : `GAGAL: ${beda} kasus Solana berbeda!`);

// Simulasi eksekutor paper: beli $u lalu jual habis di harga yang sama (rumus sama dengan eksekutorPaper.ts)
console.log("\n=== Simulasi eksekutorPaper: beli $u → jual 100% di harga sama (fee tetap + sewa + slippage) ===");
console.log("chain      size   sebelum$   sesudah$");
const feePct = p.feeDexPct + p.feeGmgnPct;
const slip = (u: number) => p.slippageDasarPct + Math.min((u / (liq / 2 + u)) * 100, p.maxPriceImpactPct);
function putaran(u: number, chain: string | null): number {
  const tetap = biayaTetapPerTxUsd(chain);
  const sewa = sewaAkunTokenUsd(chain);
  const feeBeli = (u * feePct) / 100 + tetap + sewa;
  const qtyUsdAtBuyPrice = u - feeBeli; // nilai token pada harga fill beli
  const valueAtMarket = qtyUsdAtBuyPrice / (1 + slip(u) / 100); // harga fill beli = market × (1+slip)
  const gross = valueAtMarket * (1 - slip(valueAtMarket) / 100);
  const klaim = p.klaimSewaAkun ? sewa : 0;
  const feeJual = (gross * feePct) / 100 + tetap - klaim;
  return u - (gross - feeJual);
}
for (const c of chains) for (const u of ukuran) console.log(`${c.padEnd(10)} $${String(u).padEnd(4)} ${f(putaran(u, null))}    ${f(putaran(u, c))}`);
