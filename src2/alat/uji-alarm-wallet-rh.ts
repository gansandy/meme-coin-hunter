// Uji alarm-wallet-rh: (1) saringBeli murni; (2) --hidup: 6000 blok terakhir RPC Robinhood tanpa ntfy.
import { saringBeli } from "../cepat/alarmWalletRh.js";
const W = "0x76caddc13621f215a4043cb193f61f1ec971847a", T = "0x00000000000000000000000000000000000000aa";
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const L = (token: string, ke: string, tx: string) => ({ address: token, topics: ["0xddf2", pad("0x01"), pad(ke)], transactionHash: tx, blockNumber: "0x1" });
const r = saringBeli([L(T, W, "a"), L(T, W, "b"), L("0x0bd7d308f8e1639fab988df18a8011f41eacad73", W, "c"), L(T, W, "a")], { a: W, b: "0xorang", c: W }, new Set([W]));
if (r.length !== 1 || r[0]?.tx !== "a") throw new Error("saringBeli salah: " + JSON.stringify(r));
console.log("✅ saringBeli: beli sendiri lolos, airdrop & WETH & duplikat dibuang");
if (process.argv.includes("--hidup")) {
  const RPC = "https://rpc.mainnet.chain.robinhood.com";
  const rpc = async (m: string, p: unknown[]) => { const x = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) }); const j: any = await x.json(); if (j.error) throw new Error(j.error.message); return j.result; };
  const ws = ["0x0fc735ce54de29d20aedef289e9f0c1551de2608", "0xa8603745beb925370089ec2af4e220d239b17466", "0x0691aacf572a4b5ccf2bdf8e58e0c8f7fdb912f2", "0xb43d2bd7364fb4e222fec81dbd6df602e84323c8", W];
  const top = parseInt(await rpc("eth_blockNumber", []), 16);
  const logs = await rpc("eth_getLogs", [{ topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", null, ws.map(pad)], fromBlock: "0x" + (top - 6000).toString(16), toBlock: "0x" + top.toString(16) }]);
  const P: Record<string, string> = {};
  for (const tx of new Set<string>(logs.map((l: any) => l.transactionHash))) P[tx] = (await rpc("eth_getTransactionByHash", [tx])).from.toLowerCase();
  console.log("log", logs.length, "tx", Object.keys(P).length, "beli", saringBeli(logs, P, new Set(ws)));
}
import { usdDibayar } from "../cepat/alarmWalletRh.js";
{
  const w = "0x76caddc13621f215a4043cb193f61f1ec971847a";
  const usdgKeluar = { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", pad(w), pad("0x01")], transactionHash: "x", blockNumber: "0x1", data: "0x" + (7_000_000).toString(16) };
  const a = usdDibayar("0x" + (2n * 10n ** 15n).toString(16), [], w, 2500); // 0,002 ETH × 2500 = $5
  const b = usdDibayar("0x0", [usdgKeluar], w, 2500); // 7 USDG
  const n = usdDibayar("0x0", [], w, 2500);
  if (Math.round(a ?? 0) !== 5 || Math.round(b ?? 0) !== 7 || n !== null) throw new Error(`usdDibayar salah ${a} ${b} ${n}`);
  console.log("✅ usdDibayar: ETH, USDG, tak terbaca");
}
