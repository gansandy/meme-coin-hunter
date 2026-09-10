#!/usr/bin/env node
// Pasang RPC Solana (Helius) ke config server — kunci TIDAK PERNAH lewat chat.
// Cara pakai (di laptop, PowerShell/CMD):  node scripts\pasang-helius.cjs
// Tempel URL Helius lengkap, contoh: https://mainnet.helius-rpc.com/?api-key=XXXX
// Ditulis ke config server fomoWallet.rpc.solana (+ wss otomatis), lalu bot di-restart.
// Kunci tidak dicetak; yang ditampilkan hanya bentuk tersamar.
const { execFileSync } = require("child_process");
const os = require("os");
const path = require("path");
const readline = require("readline/promises");

const SERVER = "root@162.243.55.229";
const KUNCI = path.join(os.homedir(), ".ssh", "claude_key");

function ssh(remote, input) {
  return execFileSync("ssh", ["-o", "BatchMode=yes", "-i", KUNCI, SERVER, remote], { input, encoding: "utf8" });
}

function samar(url) {
  return url.replace(/(api-key=)[^&]+/i, "$1********").replace(/\/v2\/[^/?]+/i, "/v2/********");
}

(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const http = (await rl.question("URL Helius (https://mainnet.helius-rpc.com/?api-key=...): ")).trim();
  rl.close();
  if (!/^https:\/\//.test(http)) { console.log("✗ harus diawali https://"); return; }
  if (!/helius/i.test(http)) console.log("⚠ bukan alamat helius — tetap dipasang sebagai RPC solana");
  const wss = http.replace(/^https:/, "wss:").replace("mainnet.helius-rpc.com", "mainnet.helius-rpc.com");
  console.log("akan dipasang:", samar(http));
  const entri = JSON.stringify({ http, wss });
  const remote =
    'cd /opt/memehunter && node -e \'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{' +
    'const fs=require("fs");const p="config/config.json";const c=JSON.parse(fs.readFileSync(p,"utf8"));const e=JSON.parse(s);' +
    'c.fomoWallet=c.fomoWallet||{};c.fomoWallet.rpc=c.fomoWallet.rpc||{};c.fomoWallet.wss=c.fomoWallet.wss||{};' +
    'c.fomoWallet.rpc.solana=[e.http,"https://api.mainnet-beta.solana.com"];c.fomoWallet.wss.solana=e.wss;' +
    'fs.writeFileSync(p,JSON.stringify(c,null,2));fs.chmodSync(p,0o600);' +
    'console.log("config solana rpc dipasang:",c.fomoWallet.rpc.solana.length,"url (kunci disembunyikan)");' +
    '})\' && systemctl restart memecoinhunter && sleep 8 && systemctl is-active memecoinhunter';
  console.log(ssh(remote, entri));
})().catch((err) => { console.error(String(err)); process.exit(1); });
