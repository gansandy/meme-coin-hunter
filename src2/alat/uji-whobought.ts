// Uji kolektor whobought.xyz SEKALI secara lokal (docs/WHOBOUGHT.md):
//   npx tsx src2/alat/uji-whobought.ts                      → satu GET JSON per chain aktif (jendela 60 mnt) → data/hunter.db lokal
//   npx tsx src2/alat/uji-whobought.ts --menit=1440 --min=10 → jendela/ambang lain (limit 500 per tarikan)
//   npx tsx src2/alat/uji-whobought.ts --halaman            → paksa jalur cadangan (parse array tersemat halaman)
//   npx tsx src2/alat/uji-whobought.ts --tanpa-tarik        → hanya baca wb_tape yang sudah ada
//   npx tsx src2/alat/uji-whobought.ts --referensi=<file.json>
//        bandingkan dengan DUMP DB SERVER (readonly): {"trader_inti":[...], "fomo_wallet":[{"handle","chain","wallet"}]}
//        tanpa --referensi → dibandingkan dengan DB lokal.
// Menjalankan tick dengan {paksa:true} walau config whobought.aktif=false. Tidak memicu posisi, tidak notify, tidak RPC.
// JANGAN dijalankan di server saat bot hidup (DB sedang dipakai bot; cukup nyalakan config di server bila ingin produksi).
import fs from "node:fs";
import { loadConfig, getConfig } from "../config.js";
import { getDb, kvGetJson } from "../db/database.js";
import {
  ambilTapeHalaman, daftarWalletWhobought, simpanWbTape, whoboughtTick, type BarisWbTape, type HasilTickWhobought,
} from "../collectors/whobought.js";

const arg = (nama: string): string | null => {
  const a = process.argv.find((x) => x.startsWith(`--${nama}=`));
  return a ? a.slice(nama.length + 3) : null;
};
const tanpaTarik = process.argv.includes("--tanpa-tarik");
const pakaiHalaman = process.argv.includes("--halaman");
const menit = Number(arg("menit") ?? 60);
const minUsdArg = arg("min");
const referensiPath = arg("referensi");

interface Referensi { trader_inti: string[]; fomo_wallet: Array<{ handle: string; chain: string; wallet: string }> }

function wib(ms: number): string {
  return new Date(ms + 7 * 3600_000).toISOString().replace("T", " ").slice(0, 19) + " WIB";
}

function bacaReferensi(): { asal: string; ref: Referensi } {
  if (referensiPath) {
    const ref = JSON.parse(fs.readFileSync(referensiPath, "utf8")) as Referensi;
    return { asal: `dump server ${referensiPath}`, ref };
  }
  const db = getDb();
  const fomo = db.prepare("SELECT handle, chain, wallet FROM fomo_wallet").all() as Referensi["fomo_wallet"];
  return { asal: "DB lokal", ref: { trader_inti: kvGetJson<string[]>("trader_inti", []), fomo_wallet: fomo } };
}

async function main(): Promise<void> {
  loadConfig();
  const cfg = getConfig().whobought;
  if (minUsdArg !== null) cfg.minUsd = Number(minUsdArg);
  console.log("config whobought:", JSON.stringify(cfg));
  const db = getDb();

  if (!tanpaTarik) {
    const t0 = Date.now();
    let hasil: HasilTickWhobought = {};
    if (pakaiHalaman) {
      for (const chain of cfg.chains) {
        try {
          const baris: BarisWbTape[] = await ambilTapeHalaman({ chainBot: chain, sumber: cfg.sumber, minUsd: cfg.minUsd });
          hasil[chain] = { cara: "halaman", diambil: baris.length, baru: simpanWbTape(baris) };
        } catch (err) {
          hasil[chain] = { cara: "halaman", diambil: 0, baru: 0, gagal: String(err).slice(0, 160) };
        }
      }
    } else {
      hasil = await whoboughtTick({ paksa: true, jendelaMenit: menit, limit: 500 });
    }
    console.log(`tarikan selesai ${Date.now() - t0} ms (jendela ${menit} mnt, minUsd ${cfg.minUsd}):`);
    for (const [c, h] of Object.entries(hasil)) {
      console.log(`  ${c.padEnd(9)} cara=${h.cara.padEnd(7)} diambil=${String(h.diambil).padStart(4)} baru=${String(h.baru).padStart(4)}${h.gagal ? `  GAGAL: ${h.gagal}` : ""}`);
    }
  }

  const ringkas = db.prepare(
    `SELECT chain, sumber, side, COUNT(*) n, COUNT(DISTINCT handle) nh, COUNT(DISTINCT wallet) nw, ROUND(SUM(usd)) usd,
            MIN(ts_ms) dari, MAX(ts_ms) sampai FROM wb_tape GROUP BY chain, sumber, side ORDER BY chain, sumber, side`,
  ).all() as Array<{ chain: string; sumber: string; side: string; n: number; nh: number; nw: number; usd: number; dari: number; sampai: number }>;
  console.log("\nisi wb_tape:");
  if (ringkas.length === 0) console.log("  (kosong)");
  for (const r of ringkas) {
    console.log(`  ${r.chain.padEnd(9)} ${r.sumber.padEnd(7)} ${r.side.padEnd(4)} n=${String(r.n).padStart(4)} handle=${String(r.nh).padStart(3)} wallet=${String(r.nw).padStart(3)} usd=${String(r.usd).padStart(8)}  ${wib(r.dari)} .. ${wib(r.sampai)}`);
  }

  const contoh = db.prepare(
    "SELECT chain, sumber, handle, wallet, side, usd, token_symbol, token_address, ts_ms FROM wb_tape ORDER BY ts_ms DESC LIMIT 5",
  ).all() as Array<{ chain: string; sumber: string; handle: string | null; wallet: string | null; side: string; usd: number | null; token_symbol: string | null; token_address: string | null; ts_ms: number }>;
  if (contoh.length) {
    console.log("\ncontoh swap terbaru:");
    for (const r of contoh) console.log(`  ${wib(r.ts_ms)} ${r.chain.padEnd(7)} ${r.side.padEnd(4)} $${String(Math.round(r.usd ?? 0)).padStart(6)} ${(r.handle ?? "-").padEnd(18)} ${r.token_symbol ?? "-"} ${r.token_address ?? ""} wallet=${r.wallet ?? "-"}`);
  }

  const tokenRamai = db.prepare(
    `SELECT chain, token_symbol, token_address, COUNT(*) n, COUNT(DISTINCT handle) nh, ROUND(SUM(usd)) usd FROM wb_tape
     WHERE side = 'BUY' GROUP BY chain, token_address ORDER BY nh DESC, usd DESC LIMIT 8`,
  ).all() as Array<{ chain: string; token_symbol: string | null; token_address: string | null; n: number; nh: number; usd: number }>;
  if (tokenRamai.length) {
    console.log("\ntoken paling banyak dibeli (handle berbeda):");
    for (const r of tokenRamai) console.log(`  ${r.chain.padEnd(7)} ${(r.token_symbol ?? "-").padEnd(12)} beli=${String(r.n).padStart(3)} trader=${String(r.nh).padStart(3)} usd=${String(r.usd).padStart(7)} ${r.token_address ?? ""}`);
  }

  // ---- banding dengan trader_inti & fomo_wallet ----
  const { asal, ref } = bacaReferensi();
  const inti = new Set(ref.trader_inti.map((h) => h.toLowerCase()));
  console.log(`\nbanding dengan ${asal}: trader_inti=${inti.size} handle, fomo_wallet=${ref.fomo_wallet.length} baris`);
  const chains = (db.prepare("SELECT DISTINCT chain FROM wb_tape ORDER BY chain").all() as Array<{ chain: string }>).map((r) => r.chain);
  for (const chain of chains) {
    const handles = (db.prepare("SELECT DISTINCT handle FROM wb_tape WHERE chain = ? AND handle IS NOT NULL").all(chain) as Array<{ handle: string }>).map((r) => r.handle);
    const handleInti = handles.filter((h) => inti.has(h.toLowerCase()));
    const fwChain = ref.fomo_wallet.filter((f) => f.chain === chain);
    const fwWallet = new Set(fwChain.map((f) => f.wallet.toLowerCase()));
    const fwHandle = new Set(fwChain.map((f) => f.handle.toLowerCase()));
    const fwHandleSemua = new Set(ref.fomo_wallet.map((f) => f.handle.toLowerCase()));
    const wallets = daftarWalletWhobought(chain);
    const walletBaru = wallets.filter((w) => !fwWallet.has(w.wallet.toLowerCase()));
    const walletBaruHandleDikenal = walletBaru.filter((w) => w.handle && fwHandleSemua.has(w.handle.toLowerCase()));
    const walletBaruInti = walletBaru.filter((w) => w.handle && inti.has(w.handle.toLowerCase()));
    console.log(`\n[${chain}] handle di tape: ${handles.length}; di trader_inti: ${handleInti.length}${handleInti.length ? ` (${handleInti.slice(0, 15).join(", ")}${handleInti.length > 15 ? ", …" : ""})` : ""}`);
    console.log(`  handle yang sudah punya wallet di fomo_wallet[${chain}]: ${handles.filter((h) => fwHandle.has(h.toLowerCase())).length}`);
    console.log(`  wallet di tape: ${wallets.length}; BARU (belum ada di fomo_wallet[${chain}]): ${walletBaru.length}; di antaranya handle sudah dikenal fomo_wallet (chain lain): ${walletBaruHandleDikenal.length}, handle trader_inti: ${walletBaruInti.length}`);
    for (const w of walletBaruInti.slice(0, 10)) {
      console.log(`    INTI ${(w.handle ?? "-").padEnd(18)} ${w.wallet} beli=${w.nBeli} jual=${w.nJual} usdBeli=${Math.round(w.usdBeli)} terakhir=${wib(w.terakhir)}`);
    }
    for (const w of walletBaru.filter((x) => !walletBaruInti.includes(x)).slice(0, 5)) {
      console.log(`    baru ${(w.handle ?? "-").padEnd(18)} ${w.wallet} beli=${w.nBeli} jual=${w.nJual} usdBeli=${Math.round(w.usdBeli)}`);
    }
  }
  const intiTakMuncul = [...inti].filter((h) => !(db.prepare("SELECT 1 FROM wb_tape WHERE lower(handle) = ? LIMIT 1").get(h)));
  console.log(`\ntrader_inti yang TIDAK muncul di tape jendela ini: ${intiTakMuncul.length}/${inti.size}`);
  console.log("Catatan: wallet dari tape TIDAK otomatis masuk fomo_wallet — verifikasi struk beli dulu (docs/WHOBOUGHT.md §4).");
}

main().catch((err) => {
  console.error("gagal:", err);
  process.exit(1);
});
