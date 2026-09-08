// Tes rem anti-kejar: skenario ala inuzard (harga sudah lari jauh dari base).
import { loadConfig } from "../config.js";
import { buildPlan } from "../engine/strategy.js";
import type { TaResult } from "../engine/ta.js";

loadConfig();

const harga = 0.00059; // harga sekarang (sudah pump)
const taPump: TaResult = {
  supports: [
    { price: 0.00046, strength: 3, touches: 3 }, // S1 ~22% di bawah
    { price: 0.00038, strength: 2, touches: 2 }, // S2 ~36% di bawah
    { price: 0.00031, strength: 1, touches: 2 },
  ],
  structure: "BULLISH",
  lastPrice: harga,
  kenaikanDariBasePct: 280, // naik 280% dari base — kasus inuzard
  grafikTangga: false, volumeSisir: false,
};

console.log("=== KASUS 1: sudah pump 280% dari base (ala inuzard) ===");
const p1 = buildPlan(harga, taPump, 100);
for (const r of p1.rungs) console.log(`  ${r.label}: $${r.usdAmount} @ ${r.targetPrice?.toPrecision(3) ?? "MARKET"}`);
for (const c of p1.catatan) console.log(`  ℹ️ ${c}`);

console.log("\n=== KASUS 2: baru naik 25% dari base (belum kejar) ===");
const p2 = buildPlan(harga, { ...taPump, kenaikanDariBasePct: 25 }, 100);
for (const r of p2.rungs) console.log(`  ${r.label}: $${r.usdAmount} @ ${r.targetPrice?.toPrecision(3) ?? "MARKET"}`);
for (const c of p2.catatan) console.log(`  ℹ️ ${c}`);

console.log("\n=== KASUS 3: pump 280% TANPA support valid ===");
const p3 = buildPlan(harga, { ...taPump, supports: [], kenaikanDariBasePct: 280 }, 100);
console.log(`  jumlah rung: ${p3.rungs.length} (0 = proposal TIDAK dibuat, tunggu koreksi)`);
for (const c of p3.catatan) console.log(`  ℹ️ ${c}`);
process.exit(0);
