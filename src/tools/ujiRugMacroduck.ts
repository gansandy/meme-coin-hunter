// Uji ulang: apakah pertahanan baru menangkap MACRODUCK memakai data snapshot NYATA
// yang bot lihat saat itu? Pakai: npx tsx src/tools/ujiRugMacroduck.ts
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getSnapshots, getTokenById } from "../db/repos.js";

loadConfig();
const db = getDb();

const ID = 82944; // MACRODUCK (robinhood) yang rug
const token = getTokenById(ID);
if (!token) {
  console.log("Token tidak ditemukan di DB.");
  process.exit(0);
}
const snaps = getSnapshots(ID, 0);
console.log(`Token: ${token.symbol} (${token.chain}) — ${snaps.length} snapshot\n`);
console.log("Waktu    | mcap    | likuiditas | vol24    | TURNOVER | holder | DETEKSI BARU");
console.log("---------|---------|------------|----------|----------|--------|-------------");

for (let i = 0; i < snaps.length; i++) {
  const s = snaps[i]!;
  const t = new Date(s.ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  const liq = s.liquidity_usd ?? 0;
  const vol = s.vol24h_usd ?? 0;
  const turnover = liq > 0 ? vol / liq : 0;

  const deteksi: string[] = [];
  // 1) Turnover ekstrem
  if (turnover >= 40) deteksi.push("TOLAK: turnover " + turnover.toFixed(0) + "x");
  else if (turnover >= 15) deteksi.push("flag turnover " + turnover.toFixed(0) + "x");

  // 2) Fase distribusi: holder beku + volume naik (jendela 45 menit, sama seperti kode)
  const jendela = snaps.filter((x) => x.ts >= s.ts - 45 * 60_000 && x.ts <= s.ts);
  if (jendela.length >= 3) {
    const a = jendela[0]!;
    if (a.holder_count !== null && s.holder_count !== null && a.holder_count >= 50 && (a.vol24h_usd ?? 0) > 0) {
      const tumbuhPct = ((s.holder_count - a.holder_count) / a.holder_count) * 100;
      const volNaikPct = (vol / (a.vol24h_usd ?? 1) - 1) * 100;
      if (tumbuhPct <= 2 && volNaikPct >= 40) {
        deteksi.push(`THESIS STOP: holder mandek (${tumbuhPct.toFixed(1)}%) + volume +${volNaikPct.toFixed(0)}%`);
      }
    }
  }

  // 3) Likuiditas menyusut dari puncak
  const puncak = Math.max(...snaps.slice(0, i + 1).map((x) => x.liquidity_usd ?? 0));
  if (puncak > 0 && liq < puncak * 0.2) deteksi.push(`RUG: likuiditas -${Math.round((1 - liq / puncak) * 100)}% dari puncak`);
  else if (puncak > 0 && liq < puncak * 0.5) deteksi.push(`THESIS STOP: likuiditas -${Math.round((1 - liq / puncak) * 100)}% dari puncak`);
  if (turnover >= 25) deteksi.push("THESIS STOP: turnover " + turnover.toFixed(0) + "x");

  console.log(
    `${t}    | $${String(Math.round(s.mcap_usd ?? 0)).padStart(7)} | $${String(Math.round(liq)).padStart(9)} | $${String(Math.round(vol)).padStart(7)} | ${turnover.toFixed(0).padStart(7)}x | ${String(s.holder_count ?? "-").padStart(6)} | ${deteksi.join("; ") || "—"}`,
  );
}

console.log("\nCatatan: proposal dibuat 18.20, posisi dibuka setelahnya.");
process.exit(0);
