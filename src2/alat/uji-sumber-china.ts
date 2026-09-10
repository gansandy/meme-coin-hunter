// Uji kolektor sumber China SEKALI secara lokal (docs/SUMBER-CHINA.md):
//   npx tsx src2/alat/uji-sumber-china.ts            → 3 GET (leaderboard, events, rhtrenches) → data/hunter.db lokal
//   npx tsx src2/alat/uji-sumber-china.ts --tanpa-tarik → hanya baca tabel sumber_china yang sudah ada
// Menjalankan tick dengan {paksa:true} walau config sumberChina.aktif=false. Tidak memicu posisi, tidak memanggil RPC.
// JANGAN dijalankan di server saat bot hidup (DB sedang dipakai bot; cukup nyalakan config di server bila ingin produksi).
import { loadConfig, getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { daftarKandidatWallet, sumberChinaTick } from "../collectors/monitor985.js";

const tanpaTarik = process.argv.includes("--tanpa-tarik");

function wib(ms: number): string {
  return new Date(ms + 7 * 3600_000).toISOString().replace("T", " ").slice(0, 19) + " WIB";
}

async function main(): Promise<void> {
  loadConfig();
  const cfg = getConfig().sumberChina;
  console.log("config sumberChina:", JSON.stringify(cfg));
  const db = getDb();
  if (!tanpaTarik) {
    const t0 = Date.now();
    const hasil = await sumberChinaTick({ paksa: true });
    console.log(`tick selesai ${Date.now() - t0} ms → baris baru:`, JSON.stringify(hasil));
  }
  const ringkas = db.prepare(
    "SELECT sumber, jenis, chain, COUNT(*) n, MIN(pada) dari, MAX(pada) sampai FROM sumber_china GROUP BY sumber, jenis, chain ORDER BY sumber, jenis, chain",
  ).all() as Array<{ sumber: string; jenis: string; chain: string | null; n: number; dari: number; sampai: number }>;
  console.log("\nisi sumber_china:");
  for (const r of ringkas) console.log(`  ${r.sumber.padEnd(11)} ${r.jenis.padEnd(12)} ${String(r.chain ?? "-").padEnd(9)} n=${String(r.n).padStart(4)}  ${wib(r.dari)} .. ${wib(r.sampai)}`);

  for (const jenis of ["leaderboard", "alliance", "event", "trader"]) {
    const rows = db.prepare(
      "SELECT id, sumber, chain, handle, wallet, ca, skor, peringkat, pada, substr(json_mentah,1,160) j FROM sumber_china WHERE jenis = ? ORDER BY pada DESC, id DESC LIMIT 3",
    ).all(jenis) as Array<{ id: number; sumber: string; chain: string | null; handle: string | null; wallet: string | null; ca: string | null; skor: number | null; peringkat: number | null; pada: number; j: string }>;
    if (rows.length === 0) continue;
    console.log(`\ncontoh ${jenis}:`);
    for (const r of rows) {
      console.log(`  #${r.id} ${r.sumber} chain=${r.chain ?? "-"} handle=${r.handle ?? "-"} wallet=${r.wallet ?? "-"} ca=${r.ca ?? "-"} skor=${r.skor ?? "-"} rank=${r.peringkat ?? "-"} pada=${wib(r.pada)}`);
      console.log(`      ${r.j}…`);
    }
  }

  const bscBeli = db.prepare(
    "SELECT ca, COUNT(*) n, COUNT(DISTINCT handle) nh, ROUND(SUM(skor)) usd FROM sumber_china WHERE jenis='event' AND chain='bsc' AND json_mentah LIKE '%\"sisi\":\"buy\"%' GROUP BY ca ORDER BY usd DESC LIMIT 8",
  ).all() as Array<{ ca: string; n: number; nh: number; usd: number }>;
  if (bscBeli.length) {
    console.log("\nCA BSC paling banyak dibeli trader fomo.family (dari feed 985):");
    for (const r of bscBeli) console.log(`  ${r.ca} beli=${r.n} trader=${r.nh} usd=${r.usd}`);
  }

  const kandidat = daftarKandidatWallet(3);
  console.log(`\nkandidat wallet dari rhtrenches (fills ≥3): ${kandidat.length}; belum ada di fomo_wallet: ${kandidat.filter((k) => k.sudahDiFomoWallet.length === 0).length}`);
  for (const k of kandidat.slice(0, 8)) {
    console.log(`  ${k.handle.padEnd(18)} ${k.wallet} netPnl=${k.netPnlUsd === null ? "-" : Math.round(k.netPnlUsd)} fills=${k.fills ?? "-"} followers=${k.followers ?? "-"} fomo_wallet=[${k.sudahDiFomoWallet.join(",")}]`);
  }
  console.log("\nCatatan: kandidat TIDAK otomatis masuk fomo_wallet — verifikasi struk beli di chain tujuan dulu (docs/SUMBER-CHINA.md §5).");
}

main().catch((err) => {
  console.error("gagal:", err);
  process.exit(1);
});
