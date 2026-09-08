// Papan skor per trader copyfomo (sama dengan /trader): cd /opt/memehunter && npx tsx src2/alat/trader.ts [jam]
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { ringkasTrader } from "../dagang/ringkasUji.js";

loadConfig();
getDb();
console.log(ringkasTrader(Number(process.argv[2] ?? 24)));
process.exit(0);
