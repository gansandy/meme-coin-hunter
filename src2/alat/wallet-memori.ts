// Alat Wallet Memory (rencana cari-runner §6, 10 Sep 2026). DB saja — tanpa RPC/HTTP, tidak menyentuh server.
//   npx tsx src2/alat/wallet-memori.ts --sekali [--db path] [--penuh] [--anggaran 600]
//       → jalankan ingest semua sumber sampai habis (kursor kv wm_kursor_*), nilai, profil (--penuh = hitung ulang semua wallet)
//   npx tsx src2/alat/wallet-memori.ts --chain robinhood --wallet 0x… | @handle [--db path]
//       → profil satu wallet + deret wallet_token-nya
//   npx tsx src2/alat/wallet-memori.ts --top 20 [--chain robinhood] [--tier A] [--db path]   → profil teratas
//   npx tsx src2/alat/wallet-memori.ts --sebaran [--db path]                                  → sebaran tier per chain
//   npx tsx src2/alat/wallet-memori.ts --reset [--db path]      → hapus wallet_token/wallet_profil & kursor (ingest ulang dari nol)
// --db = DB lain (mis. salinan readonly dump server yang dimuat ke SQLite lokal) — default data/hunter.db bot.
import Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { daftarProfil, deretWallet, jalankanWalletMemori, paramDariConfig, profilWallet, URUTAN_SUMBER } from "../belajar/walletMemori.js";

function arg(nama: string): string | null { const i = process.argv.indexOf(nama); return i > 0 ? process.argv[i + 1] ?? null : null; }
const ada = (nama: string): boolean => process.argv.includes(nama);
const wib = (ms: number | null): string => (ms ? new Date(ms + 7 * 3600_000).toISOString().replace("T", " ").slice(5, 16) : "?");
const pct = (v: number | null): string => (v === null ? "?" : `${(v * 100).toFixed(0)}%`);
const usd = (v: number | null): string => (v === null ? "?" : "$" + Math.round(v).toLocaleString("en"));
const kali = (v: number | null): string => (v === null ? "?" : `${v.toFixed(2)}×`);

const dbPath = arg("--db");
const db = dbPath ? new Database(dbPath) : getDb();
const param = paramDariConfig();

if (ada("--reset")) {
  db.prepare("DELETE FROM wallet_token").run();
  db.prepare("DELETE FROM wallet_profil").run();
  db.prepare("DELETE FROM kv WHERE key LIKE 'wm_%'").run();
  console.log("wallet_token, wallet_profil, kv wm_* dihapus");
}

if (ada("--sekali")) {
  const anggaranDtk = Number(arg("--anggaran") ?? 600);
  const t0 = Date.now();
  let putaran = 0;
  for (;;) {
    const h = jalankanWalletMemori(db, param, { anggaranMs: anggaranDtk * 1000, penuh: putaran === 0 ? false : undefined, batasNilai: 2000 });
    putaran++;
    console.log(`putaran ${putaran} (${(h.ms / 1000).toFixed(1)} dtk): ingest ${h.ingest.map((i) => `${i.sumber} ${i.nBaris}${i.habis ? "" : "+"}`).join(", ")}; gabung ${h.gabung}; nilai ${JSON.stringify(h.nilai)}; profil ${h.profil}${h.penuh ? " (penuh)" : ""}; ${JSON.stringify(h.hitung)}`);
    const semuaHabis = h.ingest.every((i) => i.habis) && h.nilai.dinilai + h.nilai.sementara + h.nilai.tanpaData < 2000;
    if (semuaHabis || Date.now() - t0 > anggaranDtk * 1000 * 3) break;
  }
  if (ada("--penuh")) {
    const h = jalankanWalletMemori(db, param, { anggaranMs: 1, penuh: true, sumber: [], batasNilai: 1 });
    console.log(`profil penuh: ${h.profil} wallet (${(h.ms / 1000).toFixed(1)} dtk)`);
  }
  const kursor = URUTAN_SUMBER.map((s) => `${s}=${(db.prepare("SELECT value FROM kv WHERE key = ?").get(`wm_kursor_${s}`) as { value: string } | undefined)?.value ?? 0}`).join(" ");
  console.log(`kursor: ${kursor}`);
}

if (ada("--sebaran")) {
  const rows = db.prepare("SELECT chain, tier, COUNT(*) n, SUM(n_dinilai >= 5) n5, AVG(skor_edge) skor FROM wallet_profil GROUP BY chain, tier ORDER BY chain, tier").all() as Array<{ chain: string; tier: string; n: number; n5: number; skor: number }>;
  console.log("\nSebaran tier per chain (n, n dengan ≥5 dinilai, rata skor):");
  for (const r of rows) console.log(`  ${r.chain.padEnd(9)} ${r.tier} ${String(r.n).padStart(7)}  ≥5: ${String(r.n5).padStart(6)}  skor ${r.skor.toFixed(1)}`);
  const wt = db.prepare("SELECT status, COUNT(*) n FROM wallet_token GROUP BY status").all() as Array<{ status: string; n: number }>;
  console.log("wallet_token per status: " + wt.map((r) => `${r.status} ${r.n}`).join(", "));
  const sumber = db.prepare("SELECT sumber, COUNT(*) n, SUM(runner) r, SUM(status='dinilai') d FROM wallet_token GROUP BY sumber").all() as Array<{ sumber: string; n: number; r: number; d: number }>;
  console.log("wallet_token per sumber kanonik: " + sumber.map((r) => `${r.sumber} ${r.n} (dinilai ${r.d}, runner ${r.r ?? 0})`).join(", "));
}

if (arg("--top")) {
  const n = Number(arg("--top"));
  const rows = daftarProfil(arg("--chain"), arg("--tier"), n, db);
  console.log(`\nProfil teratas${arg("--chain") ? " " + arg("--chain") : ""}${arg("--tier") ? " tier " + arg("--tier") : ""}:`);
  console.log("  tier skor  n/dinilai runner menang  hitR  roiMed  mcapMed   menitMed exit      spray  handle / wallet");
  for (const r of rows) {
    console.log(`  ${r.tier}  ${String(r.skor_edge?.toFixed(0)).padStart(4)}  ${String(r.n_token).padStart(4)}/${String(r.n_dinilai).padEnd(4)} ${String(r.n_runner).padStart(5)} ${String(r.n_menang).padStart(6)}  ${pct(r.hit_runner).padStart(4)}  ${(r.roi_median === null ? "?" : (r.roi_median * 100).toFixed(0) + "%").padStart(6)}  ${usd(r.entry_mcap_median).padStart(8)} ${(r.entry_menit_median === null ? "?" : r.entry_menit_median.toFixed(0)).padStart(8)} ${(r.exit_style ?? "?").padEnd(9)} ${(r.spray_index ?? 0).toFixed(1).padStart(5)}  ${r.handle ?? "-"} ${r.wallet.slice(0, 10)}…  [${r.catatan ?? ""}]`);
  }
}

if (ada("--validasi")) {
  // validasi trader inti (belajar/validasiTrader.ts) pada DB ini — tanpa notify
  const { jalankanValidasi } = await import("../belajar/validasiTrader.js");
  const hasil = jalankanValidasi(db);
  console.log(`\nValidasi trader (beli pertama kol_alert → puncak 24 jam; 7 hari vs baseline 30 hari): ${hasil.length} handle`);
  for (const h of hasil.filter((x) => x.nDinilai30 >= 3)) console.log(`  ${h.peringatan ? "⚠" : " "} ${h.handle.padEnd(18)} 7h: ${h.nTp1}/${h.nDinilai} TP1 (${pct(h.hitTp1)}), runner ${h.nRunner}, lari med ${h.lariMedian?.toFixed(2) ?? "?"}× | 30h: ${h.nDinilai30} dinilai, TP1 ${pct(h.baseline30HitTp1)}${h.alasan ? " — " + h.alasan : ""}`);
}

if (arg("--wallet")) {
  const chain = arg("--chain") ?? "robinhood";
  const wallet = arg("--wallet")!;
  const p = profilWallet(chain, wallet, db);
  if (!p) console.log(`tidak ada profil ${chain} ${wallet}`);
  else console.log(`\n${chain} ${p.wallet} (${p.handle ?? "-"}): tier ${p.tier} skor ${p.skor_edge} | token ${p.n_token}, dinilai ${p.n_dinilai}, runner ${p.n_runner}, menang ${p.n_menang} | hit ${pct(p.hit_rate)} runner ${pct(p.hit_runner)} | roi med ${pct(p.roi_median)} p25 ${pct(p.roi_p25)} | konsentrasi ${pct(p.konsentrasi_untung)} | mcap med ${usd(p.entry_mcap_median)} menit med ${p.entry_menit_median?.toFixed(0) ?? "?"} hold med ${p.hold_median_menit?.toFixed(0) ?? "?"} mnt | exit ${p.exit_style ?? "?"} spray ${p.spray_index?.toFixed(1)} | ${p.catatan}`);
  const deret = deretWallet(chain, wallet, 40, db);
  console.log(`  masuk (WIB)   sumber    status     harga_masuk    mcap      menit  beli/jual  lari24  roi    ca`);
  for (const r of deret) console.log(`  ${wib(r.masuk_ts)}  ${(r.sumber ?? "?").padEnd(9)} ${r.status.padEnd(10)} ${(r.harga_masuk?.toPrecision(4) ?? "?").padStart(11)} ${usd(r.mcap_masuk).padStart(9)} ${(r.menit_setelah_pair === null ? "?" : r.menit_setelah_pair.toFixed(0)).padStart(6)}  ${String(r.n_beli).padStart(3)}/${String(r.n_jual).padEnd(3)}   ${kali(r.lari24).padStart(6)} ${pct(r.roi).padStart(6)}  ${r.ca}`);
}
