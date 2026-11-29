// Pengirim pesan Telegram lokal (tetap jalan walaupun VPS 100.79.160.47 sudah di-destroy).
// Membaca botToken & chatId dari backup-vps-20261127/config/config.json (atau config/config.json).
// Pakai: node scripts/kirim-tg-lokal.mjs "pesan..."   (atau pipe via stdin)
import fs from "node:fs";
import path from "node:path";

const candidates = [
  path.resolve("backup-vps-20261127/config/config.json"),
  path.resolve("config/config.json"),
];
const cfgPath = candidates.find((p) => fs.existsSync(p));
if (!cfgPath) {
  console.error("config.json tidak ditemukan di:", candidates);
  process.exit(1);
}
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const token = cfg?.telegram?.botToken;
const chatId = cfg?.telegram?.chatId;
if (!token || !chatId) {
  console.error("telegram.botToken atau chatId kosong di config.json");
  process.exit(1);
}

let text = process.argv.slice(2).join(" ").trim();
if (!text && !process.stdin.isTTY) {
  text = fs.readFileSync(0, "utf8").trim();
}
if (!text) {
  console.error("Pesan kosong.");
  process.exit(1);
}

const url = `https://api.telegram.org/bot${token}/sendMessage`;
const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  }),
  signal: AbortSignal.timeout(15_000),
});
const body = await res.json();
if (!body.ok) {
  console.error("Telegram API error:", body.description || res.status);
  process.exit(1);
}
console.log("TELEGRAM_SENT_OK message_id=" + body.result?.message_id);
