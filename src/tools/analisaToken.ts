// Bedah token: dossier lengkap dari GMGN OpenAPI + status di database bot sendiri.
// Pakai: npx tsx src/tools/analisaToken.ts <chain> <address> [--panen]
// --panen: top trader pemenang dimasukkan sebagai kandidat wallet pantauan.
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { fetchTokenInfo, fetchTopTraders, fetchWalletStats } from "../collectors/gmgnOpen.js";
import { klasifikasiGaya } from "../engine/walletScout.js";
import { addWalletCandidate, listWalletWatch } from "../db/repos.js";
import type { Chain } from "../collectors/types.js";

loadConfig();
const db = getDb();

const chain = process.argv[2] as Chain;
const address = process.argv[3]!;
const panen = process.argv.includes("--panen");
if (!chain || !address) {
  console.log("Pakai: tsx src/tools/analisaToken.ts <solana|bsc|base> <address> [--panen]");
  process.exit(1);
}

const f = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined ? "-" : "$" + Math.round(n).toLocaleString("en", { maximumFractionDigits: d });
const pctf = (n: number | null | undefined) => {
  if (n === null || n === undefined) return "-";
  return (n <= 1 ? n * 100 : n).toFixed(1) + "%";
};

console.log(`\n===== BEDAH TOKEN ${address.slice(0, 10)}… (${chain}) =====\n`);

// --- 1. Apakah bot kita pernah menangkapnya? ---
const addrNorm = chain === "solana" ? address : address.toLowerCase();
const row = db
  .prepare("SELECT * FROM tokens WHERE chain = ? AND address = ?")
  .get(chain, addrNorm) as Record<string, unknown> | undefined;
if (row) {
  console.log(`DI RADAR BOT: YA — status=${row.status}, skor=${row.last_score ?? "belum dinilai"}`);
  console.log(`  sumber=${row.source}, pertama terlihat=${new Date(Number(row.first_seen_at)).toLocaleString("id-ID")}`);
  if (row.reject_reason) console.log(`  keterangan: ${row.reject_reason}`);
} else {
  console.log("DI RADAR BOT: TIDAK — token ini tidak pernah masuk discovery kita.");
}

// --- 2. Data GMGN sekarang ---
const info = await fetchTokenInfo(chain, address);
if (!info) {
  console.log("\nGMGN token info: tidak tersedia (rate limit / token tidak dikenal).");
} else {
  console.log(`\nGMGN TOKEN INFO:`);
  console.log(`  MCAP=${f(info.mcap)}  Liq=${f(info.liquidity)}  Holder=${info.holderCount ?? "-"}`);
  console.log(`  Launchpad=${info.launchpad ?? "-"}  ATH price=${info.athPrice ?? "-"}`);
  console.log(`  KOL masuk=${info.kolCount ?? "-"}  SmartMoney=${info.smartMoneyCount ?? "-"}`);
  console.log(`  Top10=${pctf(info.top10Pct)}  Dev hold=${pctf(info.devHoldRatio)}  Bundle=${pctf(info.bundleRatio)}  Rat=${pctf(info.ratWalletRatio)}  Sniper=${pctf(info.sniperRatio)}`);
  if (info.openTimestampMs) {
    console.log(`  Umur: ${((Date.now() - info.openTimestampMs) / 3_600_000).toFixed(1)} jam`);
  }
}

// --- 3. Top traders: siapa pemenangnya, bot atau jago ---
await new Promise((r) => setTimeout(r, 1200));
const tt = await fetchTopTraders(chain, address);
if (!tt.dataAda) {
  console.log("\nTop traders: data tidak tersedia.");
} else {
  console.log(`\nTOP TRADERS (${tt.traders.length}): ${tt.jumlahProfit} profit, ${tt.jumlahMasihHold} masih hold, ${tt.jumlahBertag} ber-tag`);
  const winners = tt.traders
    .filter((t) => (t.profit ?? 0) > 0)
    .sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0))
    .slice(0, 6);
  const sudahAda = new Set(listWalletWatch(false).map((w) => `${w.chain}:${w.address}`));
  for (const w of winners) {
    let ket = `profit=${f(w.profit)} hold=${w.masihHold ? "MASIH" : "sudah jual"} tag=${w.tag ?? "-"}`;
    if (panen && !sudahAda.has(`${chain}:${w.address}`)) {
      await new Promise((r) => setTimeout(r, 1000));
      const stats = await fetchWalletStats(chain, w.address);
      if (stats) {
        const gaya = klasifikasiGaya(stats);
        ket += ` | riwayat 30h: winrate=${stats.winratePct?.toFixed(0) ?? "-"}% pnl=${f(stats.pnl30dUsd)} tx/hari=${stats.txPerHari?.toFixed(1) ?? "-"} → ${gaya}`;
        if (gaya !== "BOT" && (stats.winratePct ?? 100) >= 50) {
          addWalletCandidate(chain, w.address, `riset: pemenang ${address.slice(0, 6)}…`, gaya, JSON.stringify({ ...stats, raw: undefined }));
          ket += " ✅ DIPANEN jadi kandidat";
        }
      }
    }
    console.log(`  ${w.address.slice(0, 8)}…  ${ket}`);
  }
}
console.log("");
process.exit(0);
