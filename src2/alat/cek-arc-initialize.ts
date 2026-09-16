// Cari topic0 event Initialize PoolManager V4 di Arc (diagnosa 16 Sep 2026) + uji baca simbol token.
import { keccak256, hexDari } from "../util/keccak.js";
const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function rpc<T>(m: string, p: unknown[], n = 0): Promise<T> {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }), signal: AbortSignal.timeout(20000) });
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) { if (n < 4) { await tidur(1500 * (n + 1)); return rpc<T>(m, p, n + 1); } throw new Error(j.error.message); }
  return j.result as T;
}
const topikDari = (sig: string) => "0x" + hexDari(keccak256(new TextEncoder().encode(sig)));
for (const sig of [
  "Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)",
  "Initialize(bytes32,address,address,uint24,int24,address)",
]) console.log(topikDari(sig), sig);

const top = Number(await rpc<string>("eth_blockNumber", []));
const per = new Map<string, { n: number; contoh: { topics: string[] } }>();
for (let i = 0; i < 6; i++) {
  const a = top - 400 + i * 60, b = a + 59;
  let logs: Array<{ topics: string[] }> = [];
  try { logs = await rpc("eth_getLogs", [{ address: PM, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16) }]); } catch (e) { console.log("lewati", a, String(e).slice(0, 60)); continue; }
  for (const l of logs) { const k = l.topics[0]!; const e = per.get(k) ?? { n: 0, contoh: l }; e.n++; per.set(k, e); }
  await tidur(400);
}
console.log("\ntopic0 di PoolManager Arc (400 blok terakhir):");
for (const [k, v] of [...per.entries()].sort((x, y) => x[1].n - y[1].n)) {
  console.log(`${String(v.n).padStart(5)} ${k} topics=${v.contoh.topics.length} ${v.contoh.topics.slice(1).map((t) => "0x" + t.slice(-40)).join(" ")}`);
}
