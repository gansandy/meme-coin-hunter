// Uji pemindai trader & denyut pasar Arc (jaringan: RPC Arc + GeckoTerminal, hanya baca rantai).
// npx tsx src2/alat/uji-arc-trader.ts
import { onNotifyArc } from "../events.js";
import { arcPasarTick, arcTraderTick, papanTraderArc } from "../belajar/arcTrader.js";

onNotifyArc((p) => { console.log("\n--- KARTU GRUP ARC ---\n" + p); });

console.log("== denyut pasar Arc ==");
await arcPasarTick();

console.log("\n== pindai trader Arc (1 jendela) ==");
const t0 = Date.now();
await arcTraderTick();
console.log(`selesai ${Math.round((Date.now() - t0) / 1000)} dtk`);

console.log("\n== papan 24 jam dari DB ==");
for (const p of papanTraderArc(24, 8)) console.log(`${p.wallet} net $${Math.round(p.net)} beli $${Math.round(p.beli)} jual $${Math.round(p.jual)} token ${p.tokenN} tx ${p.txN}`);
