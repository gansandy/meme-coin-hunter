#!/usr/bin/env node
// ============================================================================
// SAKLAR LIVE VARIAN BP ("Badi Plan", 18 Sep 2026) — mengikuti call grup MEMEBADI dengan UANG NYATA.
//
//   node scripts/pasang-badi-plan.cjs              → cetak status (tanpa mengubah apa pun)
//   node scripts/pasang-badi-plan.cjs --live=ya    → NYALAKAN live BP
//   node scripts/pasang-badi-plan.cjs --live=tidak → matikan live BP
//   (opsional) --modal=20   ukuran per posisi, baku 20
//
// ⚠️ SKRIP INI DIJALANKAN PEMILIK SENDIRI. Agen (Claude) tidak menjalankannya dengan --live=ya dan tidak
// pernah memicu beli/jual live manual. `--live=ya` berarti uang sungguhan mulai mengalir pada sinyal
// orang lain.
//
// Yang dilakukan `--live=ya` (ketiganya sekaligus — live BP butuh SEMUANYA benar):
//   1. badiPlan.live = true
//   2. "BP" ditambahkan ke gmgnTrade.varianChain.solana   (BPa & BPg TIDAK PERNAH ditambahkan: paper saja)
//   3. gmgnTrade.modalVarianUsd.BP = <modal>
//   + memastikan "solana" ada di gmgnTrade.chains
// `--live=tidak` mencabut ketiganya lagi. Varian live lain (PT dst.) TIDAK disentuh, dan varian F/W/K
// yang dibekukan pemilik tidak pernah dibaca maupun ditulis oleh skrip ini.
//
// Backup config/config.json ke config/config.json.bak-<stempel> (chmod 600) sebelum menulis. Isi config
// TIDAK PERNAH dicetak (memuat string sesi Telegram & kunci API): status hanya menampilkan kunci badiPlan
// dan daftar varian. Perubahan berlaku saat bot restart.
//
// Pengaman yang tetap jalan sesudah saklar hidup (tidak bisa dimatikan skrip ini):
//   honeypot/pajak jual segar · likuiditas pool minimum · price impact & rute swap · maks 2 posisi BP ·
//   1 beli per token per hari · rem rugi BP total/harian −$20 → badiPlan.live dimatikan otomatis ·
//   order cadangan GMGN (loss_stop + trailing) supaya posisi tetap terjaga bila bot mati.
// ============================================================================
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const FILE = path.join(ROOT, "config", "config.json");

function arg(nama) {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : null;
}

function baca() {
  if (!fs.existsSync(FILE)) {
    console.error(`config tidak ditemukan: ${FILE}`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (err) {
    console.error(`config/config.json tidak bisa dibaca sebagai JSON: ${String(err).slice(0, 160)}`);
    process.exit(1);
  }
}

function tulis(cfg) {
  const stempel = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `${FILE}.bak-${stempel}`;
  fs.copyFileSync(FILE, backup);
  try { fs.chmodSync(backup, 0o600); } catch { /* Windows: abaikan */ }
  fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  try { fs.chmodSync(FILE, 0o600); } catch { /* Windows: abaikan */ }
  console.log(`backup: ${path.basename(backup)}`);
}

function status(cfg) {
  const bp = cfg.badiPlan ?? {};
  const g = cfg.gmgnTrade ?? {};
  const varianSol = (g.varianChain ?? {}).solana ?? [];
  const modalBp = (g.modalVarianUsd ?? {}).BP;
  console.log("── BP (Badi Plan) ─────────────────────────────");
  console.log(`  badiPlan.aktif (paper & antre) : ${bp.aktif !== false}`);
  console.log(`  badiPlan.live  (UANG NYATA)    : ${bp.live === true ? "🟢 HIDUP" : "🔴 mati"}`);
  console.log(`  modal per posisi               : $${bp.modalUsd ?? 20}`);
  console.log(`  maks posisi BP terbuka         : ${bp.maksPosisi ?? 2}`);
  console.log(`  rem rugi total / harian        : −$${bp.remRugiTotalUsd ?? 20} / −$${bp.remRugiHarianUsd ?? 20}`);
  console.log("── gmgnTrade (jalur eksekusi) ─────────────────");
  console.log(`  gmgnTrade.aktif                : ${g.aktif === true}`);
  console.log(`  chains                         : ${(g.chains ?? []).join(", ") || "-"}`);
  console.log(`  varianChain.solana             : ${varianSol.join(", ") || "-"}`);
  console.log(`  modalVarianUsd.BP              : ${modalBp === undefined ? "-" : "$" + modalBp}`);
  const siap = bp.live === true && varianSol.includes("BP") && modalBp !== undefined && g.aktif === true;
  console.log("───────────────────────────────────────────────");
  console.log(siap
    ? "HASIL: BP AKAN membeli dengan uang nyata pada call MEMEBADI berikutnya yang zonanya tersentuh."
    : "HASIL: BP TIDAK akan membeli dengan uang nyata (paper & kartu tetap jalan).");
}

const mau = arg("live");
const cfg = baca();

if (mau === null) {
  status(cfg);
  console.log("\nNyalakan: node scripts/pasang-badi-plan.cjs --live=ya   |   Matikan: --live=tidak");
  process.exit(0);
}

const nyala = /^(ya|yes|true|1|on)$/i.test(mau);
const modal = Number(arg("modal") ?? 20);
if (!Number.isFinite(modal) || modal <= 0 || modal > 100) {
  console.error("--modal harus angka 1–100 (uji kecil; pemilik menyebut $20).");
  process.exit(1);
}

cfg.badiPlan = cfg.badiPlan ?? {};
cfg.gmgnTrade = cfg.gmgnTrade ?? {};
cfg.gmgnTrade.varianChain = cfg.gmgnTrade.varianChain ?? {};
cfg.gmgnTrade.modalVarianUsd = cfg.gmgnTrade.modalVarianUsd ?? {};
const sol = new Set(cfg.gmgnTrade.varianChain.solana ?? []);

if (nyala) {
  cfg.badiPlan.live = true;
  cfg.badiPlan.modalUsd = modal;
  sol.add("BP"); // HANYA BP. BPa (pembanding) & BPg (call "Gas" tanpa zona) paper selamanya.
  cfg.gmgnTrade.varianChain.solana = [...sol];
  cfg.gmgnTrade.modalVarianUsd.BP = modal;
  // Insiden 18 Sep 23:25 WIB: beli live DOG DILEWATI "gerbang v2: tidak ada alert beli trader pemicu" — gerbang itu
  // milik jalur ikut-alert copyfomo, bukan jalur call MEMEBADI. BP dibebaskan darinya (seperti PT); pengaman bencana
  // (honeypot/pajak/likuiditas/rute, maks posisi, rem) TETAP berlaku.
  cfg.gmgnTrade.gerbangV2 = cfg.gmgnTrade.gerbangV2 ?? {};
  cfg.gmgnTrade.gerbangV2.varianBebas = [...new Set([...(cfg.gmgnTrade.gerbangV2.varianBebas ?? ["PT", "AP", "MK"]), "BP"])];
  // Pemilik 18 Sep: "aku minta 20 dolar per posisi untuk solana dipakai ke signal badi ini" — /live_cek menampilkan
  // modal CHAIN (dulu $8), jadi samakan juga supaya tidak ada angka $8 yang membingungkan. Nilai lama disimpan
  // agar --live=tidak bisa mengembalikannya.
  cfg.gmgnTrade.modalChainUsd = cfg.gmgnTrade.modalChainUsd ?? {};
  if (cfg.badiPlan.modalChainSolanaSebelum === undefined) cfg.badiPlan.modalChainSolanaSebelum = cfg.gmgnTrade.modalChainUsd.solana ?? null;
  cfg.gmgnTrade.modalChainUsd.solana = modal;
  cfg.gmgnTrade.chains = [...new Set([...(cfg.gmgnTrade.chains ?? []), "solana"])];
} else {
  cfg.badiPlan.live = false;
  sol.delete("BP");
  cfg.gmgnTrade.varianChain.solana = [...sol];
  delete cfg.gmgnTrade.modalVarianUsd.BP;
  if (cfg.gmgnTrade.gerbangV2 && Array.isArray(cfg.gmgnTrade.gerbangV2.varianBebas)) cfg.gmgnTrade.gerbangV2.varianBebas = cfg.gmgnTrade.gerbangV2.varianBebas.filter((v) => v !== "BP");
  if (cfg.badiPlan.modalChainSolanaSebelum !== undefined) {
    cfg.gmgnTrade.modalChainUsd = cfg.gmgnTrade.modalChainUsd ?? {};
    if (cfg.badiPlan.modalChainSolanaSebelum === null) delete cfg.gmgnTrade.modalChainUsd.solana;
    else cfg.gmgnTrade.modalChainUsd.solana = cfg.badiPlan.modalChainSolanaSebelum;
    delete cfg.badiPlan.modalChainSolanaSebelum;
  }
  // chains & varian lain sengaja TIDAK disentuh: PT dan varian live lain memakainya juga.
}

tulis(cfg);
console.log("");
status(cfg);
if (nyala && cfg.gmgnTrade.aktif !== true) {
  console.log("\n⚠️ gmgnTrade.aktif masih false — tidak ada order live yang dikirim sampai /live_on dinyalakan di Telegram.");
}
console.log("\nRestart bot agar config terbaca.");
