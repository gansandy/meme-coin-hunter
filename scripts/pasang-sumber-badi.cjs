#!/usr/bin/env node
// ============================================================================
// PASANG SUMBER BADI ke config (18 Sep 2026) — grup Telegram MEMEBADI sebagai sumber CATAT-SAJA.
//
//   node scripts/pasang-sumber-badi.cjs [--judul="MEMEBADI"] [--id=-100xxxxxxxxxx] [--topik=12:CA grade A,13:PNL]
//
// Yang dilakukan:
//   1. backup config/config.json ke config/config.json.bak-<stempel> (chmod 600),
//   2. telegram.chatIdAlias.memebadi = [judul persis, dan chat id bila diberikan],
//   3. telegram.chatCatatSaja += "memebadi"  → HANYA dicatat, TIDAK masuk antrean call,
//   4. badi = { aktif, status: "catat-saja", chats: ["memebadi"], topik: {...}, minCallTerukur: 20 },
//   5. chmod 600 config/config.json.
//
// Isi config TIDAK PERNAH dicetak (memuat string sesi & kunci). Skrip ini tidak menyentuh Telegram sama
// sekali: tidak join, tidak mengirim pesan, tidak membaca pesan. Perubahan baru berlaku saat bot restart.
// ============================================================================
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CFG = path.join(ROOT, "config", "config.json");

const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? a.slice(n.length + 3) : d;
};

const judul = arg("judul", "MEMEBADI");
const chatId = arg("id", "");
const topikArg = arg("topik", "");

if (!fs.existsSync(CFG)) {
  console.error("config/config.json tidak ada di", ROOT);
  process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(CFG, "utf8"));

const bak = `${CFG}.bak-${Date.now()}`;
fs.copyFileSync(CFG, bak);
try { fs.chmodSync(bak, 0o600); } catch { /* Windows */ }

cfg.telegram = cfg.telegram || {};
cfg.telegram.chatIdAlias = cfg.telegram.chatIdAlias || {};
const alias = new Set(cfg.telegram.chatIdAlias.memebadi || []);
alias.add(judul);
if (chatId) alias.add(chatId);
cfg.telegram.chatIdAlias.memebadi = [...alias];

const catat = new Set(cfg.telegram.chatCatatSaja || []);
catat.add("memebadi");
cfg.telegram.chatCatatSaja = [...catat];

const topik = Object.assign({}, (cfg.badi && cfg.badi.topik) || {});
for (const bagian of topikArg.split(",").map((s) => s.trim()).filter(Boolean)) {
  const i = bagian.indexOf(":");
  if (i > 0) topik[bagian.slice(0, i).trim()] = bagian.slice(i + 1).trim();
}

cfg.badi = Object.assign({ aktif: true, status: "catat-saja", chats: ["memebadi"], minCallTerukur: 20 }, cfg.badi || {}, { topik });
// status TIDAK boleh dinaikkan oleh skrip ini — hanya manusia, setelah rapor sumber-badi.md
cfg.badi.status = "catat-saja";

fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2), "utf8");
try { fs.chmodSync(CFG, 0o600); } catch { /* Windows */ }

console.log("OK — alias memebadi:", cfg.telegram.chatIdAlias.memebadi.length, "kunci" +
  (chatId ? " (termasuk chat id)" : " (judul saja; chat id belum diberikan)"));
console.log("chatCatatSaja memuat memebadi:", cfg.telegram.chatCatatSaja.includes("memebadi"));
console.log("badi.status:", cfg.badi.status, "· topik dipetakan:", Object.keys(topik).length);
console.log("backup:", path.basename(bak));
console.log("Perubahan berlaku pada restart bot berikutnya (skrip ini tidak me-restart apa pun).");
