// Jalankan backtest dari terminal: npm run backtest [jumlahToken]
import fs from "node:fs";
import path from "node:path";
import { loadConfig, DATA_DIR, ensureDataDirs } from "../config.js";
import { getDb } from "../db/database.js";
import { runBacktest, formatReport } from "../engine/backtest.js";

loadConfig();
getDb();
ensureDataDirs();

const n = Number(process.argv[2] ?? 12);
console.log(`Menjalankan backtest untuk ${n} token… (butuh 1–3 menit, hormati rate limit API)`);
const report = await runBacktest(n);

console.log("");
console.log(formatReport(report).replace(/\*/g, ""));

const dir = path.join(DATA_DIR, "backtests");
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `backtest-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
fs.writeFileSync(file, JSON.stringify(report, null, 2), "utf8");
console.log(`\nDetail per-trade tersimpan: ${file}`);
process.exit(0);
