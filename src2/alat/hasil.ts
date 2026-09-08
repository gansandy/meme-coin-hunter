// Cetak ringkasan hasil paper per varian (sama dengan /hasil) dari terminal server, hanya membaca DB:
//   cd /opt/memehunter && npx tsx src2/alat/hasil.ts [jam] [chain|semua]
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { ringkasHasil } from "../dagang/ringkasUji.js";

loadConfig();
getDb();
const jam = Number(process.argv[2] ?? 24);
const chainArg = (process.argv[3] ?? "semua").toLowerCase();
const chain = chainArg === "semua" ? null : (chainArg as "bsc" | "robinhood" | "solana" | "base");
console.log(ringkasHasil(chain, jam));
