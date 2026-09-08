// Pasang KUNCI API DAGANG GMGN (akun baru khusus trading) + alamat wallet ke config SERVER
// lewat SSH — kunci tidak pernah lewat chat. Jalankan dari folder proyek:
//   node scripts\pasang-gmgn-trade.cjs              → pasang kunci API & wallet
//   node scripts\pasang-gmgn-trade.cjs kunci-publik → tampilkan kunci publik untuk formulir GMGN
// Kunci yang sama dipakai untuk DATA (sumberData.gmgnApiKey) sejak paket Plus 4 Sep 2026 — skrip
// menyamakan keduanya, jadi rotasi kunci cukup lewat skrip ini. Saklar live TIDAK diubah skrip ini.
const path = require("path");
const os = require("os");
const readline = require("readline/promises");
const { execFileSync } = require("child_process");

const SERVER = "root@162.243.55.229";
const KUNCI = path.join(os.homedir(), ".ssh", "claude_key");

function ssh(remote, input) {
  return execFileSync("ssh", ["-o", "BatchMode=yes", "-i", KUNCI, SERVER, remote], { input, encoding: "utf8" });
}

(async () => {
  if (process.argv[2] === "kunci-publik") {
    console.log(ssh("cat /opt/memehunter/config/gmgn-signing.pub; echo; echo IP server untuk whitelist: 162.243.55.229"));
    return;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const apiKey = (await rl.question("Tempel kunci API GMGN akun DAGANG (dari https://gmgn.ai/ai): ")).trim();
  const walletEvm = (await rl.question("Alamat wallet EVM di GMGN (0x…, dipakai Robinhood/BSC/Base; kosongkan bila tidak ada): ")).trim();
  const walletSol = (await rl.question("Alamat wallet Solana di GMGN (kosongkan bila tidak ada): ")).trim();
  rl.close();
  if (apiKey.length < 10) { console.error("Kunci API terlalu pendek."); process.exit(1); }
  if (walletEvm && !/^0x[0-9a-fA-F]{40}$/.test(walletEvm)) { console.error("Alamat EVM tidak valid."); process.exit(1); }
  if (walletSol && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(walletSol)) { console.error("Alamat Solana tidak valid."); process.exit(1); }
  const payload = JSON.stringify({ apiKey, walletEvm: walletEvm || null, walletSol: walletSol || null });
  const remote =
    'cd /opt/memehunter && node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const fs=require("fs");const p="config/config.json";const c=JSON.parse(fs.readFileSync(p,"utf8"));const m=JSON.parse(s);c.gmgnTrade=c.gmgnTrade||{};c.gmgnTrade.apiKey=m.apiKey;c.sumberData=c.sumberData||{};c.sumberData.gmgnApiKey=m.apiKey;if(m.walletEvm)c.gmgnTrade.walletEvm=m.walletEvm;if(m.walletSol)c.gmgnTrade.walletSolana=m.walletSol;fs.writeFileSync(p,JSON.stringify(c,null,2));console.log("kunci API dagang (+kunci data) & wallet tersimpan; saklar live tidak diubah: "+(c.gmgnTrade.aktif?"AKTIF":"mati"))})\' && chmod 600 config/config.json && systemctl restart memecoinhunter && sleep 20 && systemctl is-active memecoinhunter';
  console.log(ssh(remote, payload));
  console.log("Selesai. Di Telegram: /live_cek (periksa), lalu /live_tes <chain> <CA> <usd> untuk uji kecil, lalu /live_on.");
})().catch((e) => { console.error(String(e)); process.exit(1); });
