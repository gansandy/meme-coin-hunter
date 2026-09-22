// PAPAN CALLER (CLI) — top caller per median kelipatan_pengikut_24j.
//   npx tsx src2/alat/papan-caller.ts [--hari=30] [--chain=solana] [--min=5]
//   npx tsx src2/alat/papan-caller.ts --caller=<nama>
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { papanCaller, rincianCaller } from "../belajar/bukuCall.js";

function arg(nama: string): string | null {
  const p = process.argv.find((a) => a.startsWith(`--${nama}=`));
  return p ? p.split("=").slice(1).join("=") : null;
}

function main(): void {
  loadConfig();
  getDb();
  const callerFilter = arg("caller");
  if (callerFilter) {
    const baris = rincianCaller(callerFilter, { sejakHari: Number(arg("hari") ?? "60") });
    console.log(`Rincian call "${callerFilter}" (${baris.length} baris):\n`);
    for (const b of baris) {
      const t = new Date(b.pada).toISOString();
      const puncak = b.puncak24j !== null ? `puncak24j ${b.puncak24j.toFixed(2)}x` : "puncak24j ?";
      console.log(`  ${t} [${b.sumber}] ${b.aksi} ${b.ca.slice(0, 10)}… ${puncak} kelipatan_pengikut ${b.kelipatanPengikut24j?.toFixed(2) ?? "?"} (${b.cakupan ?? "?"})`);
    }
    return;
  }
  const sejakHari = Number(arg("hari") ?? "30");
  const chain = arg("chain") ?? undefined;
  const minCall = Number(arg("min") ?? "5");
  const papan = papanCaller({ sejakHari, chain, minCall });
  console.log(`Papan caller — ${sejakHari} hari terakhir${chain ? `, chain ${chain}` : ""}, minimal ${minCall} call (${papan.length} caller):\n`);
  papan.slice(0, 20).forEach((b, i) => {
    console.log(
      `${i + 1}. ${b.caller} [${b.sumber}] — n=${b.nCall}, median kelipatan pengikut 24j ${b.medianKelipatanPengikut24j?.toFixed(2) ?? "?"}x` +
        ` (tanpa 3 terbaik: ${b.medianTanpa3Terbaik?.toFixed(2) ?? "?"}x), ≥2x ${b.pctPuncak24Ge2x?.toFixed(0) ?? "?"}%, -50% dulu ${b.pctMin50Dulu?.toFixed(0) ?? "?"}%,` +
        ` median MC saat call ${b.medianMcSaatCall ? "$" + Math.round(b.medianMcSaatCall).toLocaleString("en") : "?"}, median jejak global ${b.medianJejakGlobalMenit?.toFixed(0) ?? "?"} mnt`,
    );
  });
}

main();
