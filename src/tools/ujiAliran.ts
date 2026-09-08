// Uji metrik "volume per holder baru" pada data MACRODUCK yang sungguhan.
// Pakai: npx tsx src/tools/ujiAliran.ts
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getSnapshots } from "../db/repos.js";

loadConfig();
getDb();

const ID = 82944;
const snaps = getSnapshots(ID, 0);
console.log("MACRODUCK — metrik ALIRAN (volume per holder baru)\n");
console.log("Waktu | holder | +holder | +volume    | $/holder baru | penilaian");
console.log("------|--------|---------|------------|---------------|----------");

// Jendela geser 30 menit, seperti yang dipakai scorer (12 jam dipangkas ke data nyata)
for (let i = 3; i < snaps.length; i++) {
  const z = snaps[i]!;
  const a = snaps.find((x) => x.ts >= z.ts - 30 * 60_000) ?? snaps[0]!;
  if (a.holder_count === null || z.holder_count === null) continue;
  const holderBaru = z.holder_count - a.holder_count;
  const volNaik = Math.max(0, (z.vol24h_usd ?? 0) - (a.vol24h_usd ?? 0));
  const t = new Date(z.ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  let nilai: string;
  let perHolder = "-";
  if (holderBaru <= 0 && volNaik > 0) {
    nilai = "❌ 0 poin — DISTRIBUSI (volume tanpa pembeli baru)";
  } else if (holderBaru > 0) {
    const vph = volNaik / holderBaru;
    perHolder = "$" + Math.round(vph).toLocaleString("en");
    nilai = vph < 2000 ? "✅ 15 poin (sangat organik)"
      : vph < 8000 ? "🟢 11 poin (sehat)"
      : vph < 20000 ? "🟡 6 poin (mulai mahal)"
      : "🔴 2 poin (volume palsu)";
  } else {
    nilai = "— stagnan";
  }
  console.log(
    `${t} | ${String(z.holder_count).padStart(6)} | ${String(holderBaru).padStart(7)} | $${String(Math.round(volNaik)).padStart(9)} | ${perHolder.padStart(13)} | ${nilai}`,
  );
}
process.exit(0);
