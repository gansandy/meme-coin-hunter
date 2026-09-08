// Pasang kunci twitterapi.io (pembaca narasi X) ke config SERVER lewat SSH —
// kunci tidak pernah lewat chat. Jalankan dari folder proyek:
//   node scripts\pasang-kunci-x.cjs
// Anda akan diminta menempel kunci API (dibuat sendiri di https://twitterapi.io, bayar per permintaan).
const path = require("path");
const os = require("os");
const readline = require("readline/promises");
const { execFileSync } = require("child_process");

const SERVER = "root@162.243.55.229";
const KUNCI = path.join(os.homedir(), ".ssh", "claude_key");

(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const kunci = (await rl.question("Tempel kunci API twitterapi.io: ")).trim();
  rl.close();
  if (kunci.length < 10) { console.error("Kunci terlalu pendek."); process.exit(1); }
  const remote =
    'cd /opt/memehunter && node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const fs=require("fs");const p="config/config.json";const c=JSON.parse(fs.readFileSync(p,"utf8"));c.narasiSosial=c.narasiSosial||{};c.narasiSosial.xApiKey=s.trim();fs.writeFileSync(p,JSON.stringify(c,null,2));console.log("kunci X tersimpan")})\' && chmod 600 config/config.json && systemctl restart memecoinhunter && sleep 20 && systemctl is-active memecoinhunter';
  const out = execFileSync("ssh", ["-o", "BatchMode=yes", "-i", KUNCI, SERVER, remote], { input: kunci, encoding: "utf8" });
  console.log(out);
  console.log("Selesai. Pembaca narasi X aktif di sidang Dewan berikutnya.");
})().catch((e) => { console.error(String(e)); process.exit(1); });
