// Membuat STRING SESI Telegram untuk akun Anda (sekali jalan, di laptop Anda sendiri).
//
// Jalankan:  node scripts/buat-sesi-telegram.cjs
// Anda akan diminta nomor telepon, kode dari Telegram, dan (bila ada) password 2FA.
// Hasilnya satu baris panjang: STRING SESI. Simpan ke config server:
//   /opt/memehunter/config/config.json  →  "telegram": { ..., "sesiPengguna": "<string>" }
// lalu:  systemctl restart memecoinhunter
//
// PERHATIAN: string ini setara akses penuh ke akun Telegram Anda. Jangan dibagikan,
// jangan dikirim lewat chat, hanya taruh di config server (izin 600).
// Mencabutnya: Telegram → Settings → Devices → Terminate session "MemeCoinHunter".
const path = require("path");
const fs = require("fs");
const readline = require("readline/promises");
const { TelegramClient } = require(path.join(__dirname, "..", "node_modules", "telegram"));
const { StringSession } = require(path.join(__dirname, "..", "node_modules", "telegram", "sessions"));

(async () => {
  const cfgPath = path.join(__dirname, "..", "config", "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const apiId = Number(cfg.telegram && cfg.telegram.apiId);
  const apiHash = String((cfg.telegram && cfg.telegram.apiHash) || "");
  if (!apiId || !apiHash) {
    console.error("telegram.apiId / apiHash belum ada di config/config.json (ambil dari my.telegram.org).");
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const client = new TelegramClient(new StringSession(""), apiId, apiHash, {
    connectionRetries: 5,
    deviceModel: "MemeCoinHunter",
    appVersion: "v2",
  });
  await client.start({
    phoneNumber: async () => (await rl.question("Nomor telepon Telegram (format +62…): ")).trim(),
    password: async () => (await rl.question("Password 2FA (Enter kalau tidak ada): ")).trim(),
    phoneCode: async () => (await rl.question("Kode yang dikirim Telegram: ")).trim(),
    onError: (err) => console.error("Gagal:", String(err)),
  });
  const me = await client.getMe();
  console.log("\nLogin berhasil sebagai:", me.username ? "@" + me.username : me.firstName);
  console.log("\n===== STRING SESI (salin SELURUH baris di bawah ini) =====");
  console.log(client.session.save());
  console.log("===== akhir =====\n");
  console.log("Taruh ke telegram.sesiPengguna di config server, lalu restart layanan.");
  await client.disconnect();
  rl.close();
  process.exit(0);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
