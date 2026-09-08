#!/usr/bin/env node
// Pasang RPC berkunci (Alchemy dll.) untuk pemantau FW di server — kunci tidak pernah lewat chat.
// Cara pakai (di laptop, PowerShell/CMD):  node scripts\pasang-rpc-fw.cjs
// Tempel URL HTTPS Alchemy satu per baris (Enter kosong = selesai). Chain dikenali dari alamatnya:
//   https://robinhood-mainnet.g.alchemy.com/v2/KUNCI  → robinhood
//   https://bnb-mainnet.g.alchemy.com/v2/KUNCI        → bsc
// WebSocket (wss://…) dibuat otomatis dari URL yang sama. Ditulis ke config server fomoWallet.rpc[chain]
// (RPC publik tetap cadangan) dan fomoWallet.wss[chain], lalu bot di-restart.
const { execFileSync } = require("child_process");
const os = require("os");
const path = require("path");
const readline = require("readline/promises");

const SERVER = "root@162.243.55.229";
const KUNCI = path.join(os.homedir(), ".ssh", "claude_key");
const PUBLIK = { robinhood: ["https://rpc.mainnet.chain.robinhood.com"], bsc: ["https://rpc-bsc.48.club", "https://bsc.drpc.org"] };
const POLA = [
  [/robinhood/i, "robinhood"],
  [/bnb|bsc|binance/i, "bsc"],
];

function ssh(remote, input) {
  return execFileSync("ssh", ["-o", "BatchMode=yes", "-i", KUNCI, SERVER, remote], { input, encoding: "utf8" });
}

function kenali(url) {
  let host = "";
  try { host = new URL(url).host; } catch { return null; }
  for (const [re, chain] of POLA) if (re.test(host)) return chain;
  return null;
}

(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const entri = [];
  console.log("Tempel URL HTTPS RPC (Alchemy: robinhood-mainnet / bnb-mainnet). Enter kosong untuk selesai.");
  for (;;) {
    const url = (await rl.question(`URL #${entri.length + 1}: `)).trim();
    if (!url) break;
    if (!/^https:\/\//.test(url)) { console.log("  ✗ harus diawali https://"); continue; }
    let chain = kenali(url);
    if (!chain) chain = (await rl.question("  chain untuk URL ini (robinhood/bsc): ")).trim().toLowerCase();
    if (!PUBLIK[chain]) { console.log("  ✗ chain harus robinhood atau bsc"); continue; }
    const wss = /alchemy\.com/i.test(url) ? url.replace(/^https:/, "wss:") : "";
    entri.push({ chain, http: url, wss, publik: PUBLIK[chain] });
    console.log(`  ✓ ${chain}${wss ? " (+WebSocket)" : ""}`);
  }
  rl.close();
  if (entri.length === 0) { console.log("tidak ada URL; tidak ada yang diubah"); return; }
  const payload = JSON.stringify(entri);
  const remote =
    'cd /opt/memehunter && node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const fs=require("fs");const p="config/config.json";const c=JSON.parse(fs.readFileSync(p,"utf8"));const arr=JSON.parse(s);c.fomoWallet=c.fomoWallet||{};c.fomoWallet.rpc=c.fomoWallet.rpc||{};c.fomoWallet.wss=c.fomoWallet.wss||{};for(const m of arr){c.fomoWallet.rpc[m.chain]=[m.http,...m.publik];if(m.wss)c.fomoWallet.wss[m.chain]=m.wss;console.log("RPC "+m.chain+" tersimpan: "+m.http.replace(/\\/v2\\/.*/,"/v2/***")+(m.wss?" + WSS":""))}fs.writeFileSync(p,JSON.stringify(c,null,2))})\' && chmod 600 config/config.json && systemctl restart memecoinhunter && sleep 20 && systemctl is-active memecoinhunter';
  console.log(ssh(remote, payload));
})().catch((err) => { console.error(String(err)); process.exit(1); });
