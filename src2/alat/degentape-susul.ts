// BACKFILL DEGENTAPE — tarik riwayat tape (sampai ±30 hari, batas jendela API) mundur pakai `before`.
//   npx tsx src2/alat/degentape-susul.ts [--chains=solana,robinhood] [--hari=30]
//
// Idempoten: dt_tape.id = id degentape (PRIMARY KEY), INSERT ... ON CONFLICT DO NOTHING → aman dijalankan ulang.
// Jeda ≥2 dtk per permintaan (perintah pemilik: sopan ke API publik). Berhenti saat mencapai batas hari ATAU
// halaman kembali kosong/lebih kecil dari limit (riwayat habis).
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { fetchTape, simpanBarisTape } from "../collectors/degentape.js";
import { logger } from "../util/logger.js";

const JEDA_MS = 2_000;
const tunggu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function argChains(): string[] {
  const a = process.argv.find((s) => s.startsWith("--chains="));
  return a ? a.slice("--chains=".length).split(",").map((s) => s.trim()).filter(Boolean) : ["solana", "robinhood"];
}
function argHari(): number {
  const a = process.argv.find((s) => s.startsWith("--hari="));
  const n = a ? Number(a.slice("--hari=".length)) : 30;
  return Number.isFinite(n) && n > 0 ? n : 30;
}

async function main(): Promise<void> {
  loadConfig();
  getDb();
  const chains = argChains();
  const hari = argHari();
  const batasMs = Date.now() - hari * 86_400_000;
  console.log(`Backfill degentape — chains=${chains.join(",")}, mundur maks ${hari} hari.`);

  let before: number | undefined;
  let totalTarik = 0, totalSimpan = 0, putaran = 0;
  let idMin = Infinity, tsMin = Infinity;
  for (;;) {
    const rows = await fetchTape(chains, 300, before);
    putaran++;
    if (rows.length === 0) { console.log(`Putaran ${putaran}: halaman kosong — riwayat habis.`); break; }
    totalTarik += rows.length;
    totalSimpan += simpanBarisTape(rows);
    for (const r of rows) {
      if (r.id < idMin) idMin = r.id;
      const tsMs = r.ts ? r.ts * 1000 : Date.now();
      if (tsMs < tsMin) tsMin = tsMs;
    }
    if (putaran % 10 === 0 || rows.length < 300) {
      console.log(`… putaran ${putaran}: ${totalTarik} ditarik, ${totalSimpan} baris baru, tertua ${new Date(tsMin).toISOString()}`);
    }
    if (tsMin <= batasMs) { console.log(`Batas ${hari} hari tercapai (tertua ${new Date(tsMin).toISOString()}).`); break; }
    if (rows.length < 300) { console.log("Halaman lebih kecil dari limit — riwayat habis."); break; }
    before = idMin - 1;
    await tunggu(JEDA_MS);
  }

  const db = getDb();
  console.log(`\nSelesai — ${putaran} putaran, ${totalTarik} baris ditarik, ${totalSimpan} baris baru tersimpan.`);
  const perChain = db.prepare(`SELECT chain, COUNT(*) n, COUNT(DISTINCT wallet_chain) wallet, COUNT(DISTINCT handle) handle FROM dt_tape GROUP BY chain ORDER BY n DESC`).all() as Array<{ chain: string; n: number; wallet: number; handle: number }>;
  console.log("\nRingkasan per chain (seluruh dt_tape, bukan hanya backfill ini):");
  for (const c of perChain) console.log(`  ${c.chain}: ${c.n} baris, ${c.wallet} wallet unik, ${c.handle} handle unik`);
}

main().catch((err) => { logger.error({ err: String(err) }, "degentape-susul gagal"); process.exit(1); });
