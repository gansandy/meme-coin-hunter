// Login akun Telegram Anda (sekali, di laptop ini), lalu string sesinya LANGSUNG
// dipasang ke config server lewat SSH — tanpa pernah lewat chat atau layar lain.
//
// Jalankan di PowerShell/CMD dari folder proyek:
//   node scripts\pasang-sesi-telegram.cjs
// Anda akan diminta nomor telepon, kode dari Telegram, dan password 2FA (bila ada).
// Setelah itu layanan di server di-restart dan pembaca DM @copyfomo_bot hidup.
const path = require("path");
const fs = require("fs");
const os = require("os");
const readline = require("readline/promises");
const { execFileSync } = require("child_process");
const { TelegramClient } = require(path.join(__dirname, "..", "node_modules", "telegram"));
const { StringSession } = require(path.join(__dirname, "..", "node_modules", "telegram", "sessions"));

const SERVER = "root@162.243.55.229";
const KUNCI = path.join(os.homedir(), ".ssh", "claude_key");

(async () => {
  const cfgPath = path.join(__dirname, "..", "config", "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const apiId = Number(cfg.telegram && cfg.telegram.apiId);
  const apiHash = String((cfg.telegram && cfg.telegram.apiHash) || "");
  if (!apiId || !apiHash) {
    console.error("telegram.apiId / apiHash belum ada di config/config.json.");
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const client = new TelegramClient(new StringSession(""), apiId, apiHash, {
    connectionRetries: 5,
    deviceModel: "MemeCoinHunter",
    appVersion: "v2",
  });
  console.log("Login akun Telegram Anda (data hanya dipakai di komputer ini dan dikirim terenkripsi ke server Anda).");
  await client.start({
    phoneNumber: async () => (await rl.question("Nomor telepon Telegram (format +62…): ")).trim(),
    password: async () => (await rl.question("Password 2FA (Enter kalau tidak ada): ")).trim(),
    phoneCode: async () => (await rl.question("Kode yang dikirim Telegram: ")).trim(),
    onError: (err) => console.error("Gagal:", String(err)),
  });
  const me = await client.getMe();
  console.log("Login berhasil sebagai:", me.username ? "@" + me.username : me.firstName);
  const sesi = client.session.save();
  await client.disconnect();
  rl.close();

  console.log("Memasang sesi ke config server…");
  const remote =
    'cd /opt/memehunter && node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const fs=require("fs");const p="config/config.json";const c=JSON.parse(fs.readFileSync(p,"utf8"));c.telegram=c.telegram||{};c.telegram.sesiPengguna=s.trim();if(!c.telegram.dmPantau)c.telegram.dmPantau=["copyfomo_bot"];fs.writeFileSync(p,JSON.stringify(c,null,2));console.log("config server: sesi terpasang ("+s.trim().length+" karakter), dmPantau",JSON.stringify(c.telegram.dmPantau))})\' && chmod 600 config/config.json && systemctl restart memecoinhunter && sleep 25 && systemctl is-active memecoinhunter && grep -aE "Sesi pengguna|sesi pengguna" data/logs/service.log | tail -2';
  const out = execFileSync("ssh", ["-o", "BatchMode=yes", "-i", KUNCI, SERVER, remote], { input: sesi, encoding: "utf8" });
  console.log(out);
  console.log("Selesai. Kalau tertulis 'Sesi pengguna Telegram aktif', pembaca DM sudah hidup di server.");
  process.exit(0);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
