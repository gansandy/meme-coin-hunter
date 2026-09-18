#!/usr/bin/env node
// ============================================================================
// PASANG GRUP SCAN ke config (18 Sep 2026) — grup Telegram berisi bot pemindai Rick & TokenScan.
//
//   node scripts/pasang-scan-grup.cjs --judul="Scan Group" [--id=-1004408686881]
//                                     [--bot=rick,tokenscan] [--format='rick=/x {ca}']
//                                     [--maks-harian=150] [--jeda=20] [--tunggu=25] [--mati]
//
// Yang dilakukan:
//   1. backup config/config.json ke config/config.json.bak-<stempel> (chmod 600),
//   2. scanGrup = { aktif: true, judul, chatId, bot, formatPerBot, maksAnggota, jedaDetik, maksHarian,
//                   dedupMenit, tungguBalasDetik },
//   3. chmod 600 config/config.json.
//
// Isi config TIDAK PERNAH dicetak (memuat string sesi & kunci). Skrip ini tidak menyentuh Telegram sama
// sekali: tidak join, tidak mengirim pesan, tidak membaca pesan. Perubahan berlaku saat bot restart.
//
// CATATAN UJI NYATA 18 Sep 2026 di grup "Scan Group" (supergroup -1004408686881, 4 anggota):
//   • Rick DAN TokenScan sama-sama membalas CA POLOS (Rick tidak perlu perintah/mention) → `formatPerBot`
//     dibiarkan KOSONG supaya satu kiriman melayani dua bot sekaligus (hemat kuota). Isi `--format` hanya
//     bila suatu saat Rick kembali ke mode privasi dan berhenti membalas CA polos.
//   • Chain Solana DAN Arc/EVM dua-duanya didukung. Latensi balasan 1,9–2,9 detik.
//   • ADA DUA dialog berjudul "Scan Group": satu sisa migrasi grup→supergrup (deactivated). Bot membuang
//     yang mati/ditinggalkan sendiri, tetapi mengisi --id membuat resolusinya pasti.
//   • `bot` sengaja dibiarkan kosong kecuali diberikan: username bot dibaca dari peserta grup, bukan ditebak.
// ============================================================================
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CFG = path.join(ROOT, "config", "config.json");

const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? a.slice(n.length + 3) : d;
};
const punya = (n) => process.argv.includes(`--${n}`);

const judul = arg("judul", "");
const chatId = arg("id", "");
const botArg = arg("bot", "");
const formatArg = process.argv.filter((x) => x.startsWith("--format=")).map((x) => x.slice(9));
const maksHarian = Number(arg("maks-harian", "150"));
const jedaDetik = Number(arg("jeda", "20"));
const tungguBalasDetik = Number(arg("tunggu", "25"));
const dedupMenit = Number(arg("dedup", "30"));
const maksAnggota = Number(arg("maks-anggota", "8"));
const mati = punya("mati");

if (!judul && !chatId && !mati) {
  console.error('Wajib: --judul="<judul grup PERSIS>" (atau --id=<chat id>). Pakai --mati untuk mematikan fitur.');
  process.exit(1);
}
if (!fs.existsSync(CFG)) {
  console.error("config/config.json tidak ada di", ROOT);
  process.exit(1);
}
for (const [nama, nilai, min] of [["maks-harian", maksHarian, 1], ["jeda", jedaDetik, 5], ["tunggu", tungguBalasDetik, 5], ["dedup", dedupMenit, 1], ["maks-anggota", maksAnggota, 2]]) {
  if (!Number.isFinite(nilai) || nilai < min) { console.error(`--${nama} harus angka >= ${min}`); process.exit(1); }
}

// format: "rick=/x {ca}" -> { rick: "/x {ca}" }. Template WAJIB memuat {ca} supaya tidak mungkin
// mengirim teks bebas; validator isi pesan di src2/belajar/scanGrup.ts tetap memeriksa ulang saat kirim.
const formatPerBot = {};
for (const f of formatArg) {
  const i = f.indexOf("=");
  if (i <= 0) { console.error(`--format tidak sah: "${f}" (bentuk: --format='rick=/x {ca}')`); process.exit(1); }
  const bot = f.slice(0, i).trim().replace(/^@/, "").toLowerCase();
  const tpl = f.slice(i + 1).trim();
  if (!tpl.includes("{ca}")) { console.error(`--format untuk ${bot} harus memuat {ca}`); process.exit(1); }
  if (!/^(?:(?:\/[a-z]{1,12}|@[A-Za-z0-9_]{5,32}) )?\{ca\}$/.test(tpl)) {
    console.error(`--format untuk ${bot} hanya boleh "{ca}", "/<perintah> {ca}", atau "@<bot> {ca}" — bukan "${tpl}"`);
    process.exit(1);
  }
  formatPerBot[bot] = tpl;
}

const cfg = JSON.parse(fs.readFileSync(CFG, "utf8"));
const bak = `${CFG}.bak-${Date.now()}`;
fs.copyFileSync(CFG, bak);
try { fs.chmodSync(bak, 0o600); } catch { /* Windows */ }

const lama = cfg.scanGrup || {};
cfg.scanGrup = {
  aktif: !mati,
  judul: judul || lama.judul || "",
  chatId: chatId || lama.chatId || null,
  bot: botArg ? botArg.split(",").map((b) => b.trim().replace(/^@/, "")).filter(Boolean) : (lama.bot || []),
  formatPerBot: formatArg.length > 0 ? formatPerBot : (lama.formatPerBot || {}),
  maksAnggota, jedaDetik, maksHarian, dedupMenit, tungguBalasDetik,
};

fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2), "utf8");
try { fs.chmodSync(CFG, 0o600); } catch { /* Windows */ }

console.log("OK — scanGrup.aktif:", cfg.scanGrup.aktif);
console.log("judul:", JSON.stringify(cfg.scanGrup.judul), "· chatId:", cfg.scanGrup.chatId ?? "(kosong, dicari dari judul)");
console.log("bot wajib:", cfg.scanGrup.bot.length ? cfg.scanGrup.bot.join(", ") : "(kosong — username dibaca dari peserta grup)");
console.log("formatPerBot:", Object.keys(cfg.scanGrup.formatPerBot).length ? JSON.stringify(cfg.scanGrup.formatPerBot) : "(kosong — CA polos sekali, melayani Rick & TokenScan)");
console.log(`rem: ${jedaDetik} dtk · maks ${maksHarian}/hari · dedup ${dedupMenit} mnt · tunggu balasan ${tungguBalasDetik} dtk · maks anggota grup ${maksAnggota}`);
console.log("backup:", path.basename(bak));
console.log("Perubahan berlaku pada restart bot berikutnya (skrip ini tidak me-restart apa pun dan tidak menyentuh Telegram).");
