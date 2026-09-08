// Verifikasi Fase 1: model biaya, sizing berbasis risiko, ladder adaptif.
// Pakai: npx tsx src/tools/ujiBiaya.ts
import { loadConfig, getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { estimasiBiayaPulangPergi, ukuranMinimumWajar } from "../engine/biaya.js";
import { hitungUkuranPosisi, maxPosisiTerbukaEfektif } from "../engine/staking.js";
import { buildPlan } from "../engine/strategy.js";
import type { TaResult } from "../engine/ta.js";

loadConfig();
getDb();

console.log("═══ 1. BIAYA PULANG-PERGI (pool $30.000) ═══");
console.log("Posisi | rung | jual | biaya $ | biaya % | BEP perlu | layak?");
for (const [posisi, rung, jual] of [
  [20, 3, 2], [20, 1, 2], [20, 1, 1],
  [50, 1, 2], [100, 3, 2], [100, 1, 2],
] as Array<[number, number, number]>) {
  const b = estimasiBiayaPulangPergi(posisi, 30000, rung, jual);
  console.log(
    `$${String(posisi).padEnd(6)}| ${String(rung).padEnd(5)}| ${String(jual).padEnd(5)}| $${b.biayaUsd.toFixed(2).padEnd(8)}| ${b.biayaPct.toFixed(1).padStart(5)}%  | +${b.breakevenPct.toFixed(1).padStart(5)}%   | ${b.layak ? "YA" : "TIDAK"}`,
  );
}

console.log("\n═══ 2. DAMPAK MENYETEL BOT (posisi $20, 1 rung) ═══");
const cfg = getConfig();
const asli = { pf: cfg.paper.priorityFeeUsd, tip: cfg.paper.jitoTipUsd, klaim: cfg.paper.klaimSewaAkun };
for (const [nama, pf, tip, klaim] of [
  ["Bawaan bot (0,001 SOL)", 0.103, 0.103, true],
  ["Ditekan ke harga pasar", 0.002, 0.0005, true],
  ["Ditekan TANPA klaim sewa", 0.002, 0.0005, false],
] as Array<[string, number, number, boolean]>) {
  cfg.paper.priorityFeeUsd = pf;
  cfg.paper.jitoTipUsd = tip;
  cfg.paper.klaimSewaAkun = klaim;
  const b = estimasiBiayaPulangPergi(20, 30000, 1, 2);
  console.log(`  ${nama.padEnd(28)} → ${b.biayaPct.toFixed(1)}% (BEP +${b.breakevenPct.toFixed(1)}%)`);
}
cfg.paper.priorityFeeUsd = asli.pf;
cfg.paper.jitoTipUsd = asli.tip;
cfg.paper.klaimSewaAkun = asli.klaim;

console.log(`\nUkuran minimum wajar (biaya tetap ≤2%): $${ukuranMinimumWajar(2)}`);

console.log("\n═══ 3. SIZING BERBASIS RISIKO ═══");
for (const modal of [60, 150, 200]) {
  cfg.sizing.modalKerjaUsd = modal;
  const s = hitungUkuranPosisi();
  const maxPos = maxPosisiTerbukaEfektif();
  console.log(
    `  modal $${String(modal).padEnd(4)} → posisi $${s.usd.toFixed(2).padEnd(6)} | risiko $${s.risikoUsd.toFixed(2)} (${s.risikoPctModal}%) | maks posisi terbuka: ${maxPos} | ${s.layak ? "OK" : "TOLAK: " + s.alasan}`,
  );
}
cfg.sizing.modalKerjaUsd = 150;

console.log("\n═══ 4. LADDER ADAPTIF ═══");
const ta: TaResult = {
  supports: [
    { price: 0.00046, strength: 3, touches: 3 },
    { price: 0.00038, strength: 2, touches: 2 },
    { price: 0.00031, strength: 1, touches: 2 },
  ],
  structure: "BULLISH",
  lastPrice: 0.00059,
  kenaikanDariBasePct: 20,
  grafikTangga: false, volumeSisir: false,
};
for (const modal of [20, 100]) {
  const plan = buildPlan(0.00059, ta, modal, undefined, 30000);
  console.log(`\n  Posisi $${modal} → ${plan.rungs.length} rung:`);
  for (const r of plan.rungs) {
    console.log(`    ${r.label}: $${r.usdAmount} @ ${r.targetPrice?.toPrecision(3) ?? "MARKET"}`);
  }
  for (const c of plan.catatan.filter((c) => c.includes("💡") || c.includes("💸"))) {
    console.log(`    ${c}`);
  }
}
process.exit(0);
