// Diagnosa radar Arc (16 Sep 2026): event Swap V4 (PoolManager) & V3 (kontrak pool) — topik, decode, volume, perubahan harga.
import { keccak256 } from "../util/keccak.js";
const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex = (u: Uint8Array) => "0x" + Buffer.from(u).toString("hex");
const topik = (sig: string) => hex(keccak256(new TextEncoder().encode(sig)));
async function rpc<T>(m: string, p: unknown[], n = 0): Promise<T> {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }), signal: AbortSignal.timeout(25000) });
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) { if (n < 4 && /rate|internal/i.test(j.error.message ?? "")) { await tidur(1500 * (n + 1)); return rpc<T>(m, p, n + 1); } throw new Error(j.error.message); }
  return j.result as T;
}
const S4 = topik("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)");
const S3 = topik("Swap(address,address,int256,int256,uint160,uint128,int24)");
const S2 = topik("Swap(address,uint256,uint256,uint256,uint256,address)");
console.log("topik V4", S4, "\ntopik V3", S3, "\ntopik V2", S2);
const int = (w: string) => { const b = BigInt("0x" + w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
const top = Number(await rpc<string>("eth_blockNumber", []));

// V4: FAZE (pool id 0xd913…), 600 blok terakhir (±5 mnt)
const FAZE = "0xd9133187331e20885fd1b4ff2f18b892f94793ddaf808b1db6d4ef29ca58b943";
const l4 = await rpc<Array<{ data: string; topics: string[] }>>("eth_getLogs", [{ address: PM, topics: [S4, FAZE], fromBlock: "0x" + (top - 600).toString(16), toBlock: "0x" + top.toString(16) }]);
let v0 = 0n, v1 = 0n; let pAwal = 0n, pAkhir = 0n;
for (const [i, l] of l4.entries()) {
  const d = l.data.slice(2);
  const a0 = int(d.slice(0, 64)), a1 = int(d.slice(64, 128)); const sp = BigInt("0x" + d.slice(128, 192));
  v0 += a0 < 0n ? -a0 : a0; v1 += a1 < 0n ? -a1 : a1;
  if (i === 0) pAwal = sp; pAkhir = sp;
}
console.log(`\nV4 FAZE: ${l4.length} swap / 600 blok · |amount0| ${Number(v0) / 1e18} (USDC native 18 desimal?) · |amount1| ${Number(v1) / 1e18}`);
if (pAwal > 0n) console.log(`   sqrtPrice awal→akhir: rasio harga ${((Number(pAkhir) / Number(pAwal)) ** 2).toFixed(4)}×`);
await tidur(500);

// V3: TOLLY pool 0x162d…
const TOLLY_POOL = "0x162df51c504e7b8321e07387932f333d9be16a72";
const l3 = await rpc<Array<{ data: string }>>("eth_getLogs", [{ address: TOLLY_POOL, topics: [S3], fromBlock: "0x" + (top - 600).toString(16), toBlock: "0x" + top.toString(16) }]);
console.log(`V3 TOLLY pool: ${l3.length} swap / 600 blok`);
const [t0, t1] = await Promise.all([rpc<string>("eth_call", [{ to: TOLLY_POOL, data: "0x0dfe1681" }, "latest"]), rpc<string>("eth_call", [{ to: TOLLY_POOL, data: "0xd21220a7" }, "latest"])]);
console.log(`   token0 0x${t0.slice(-40)} token1 0x${t1.slice(-40)}`);
await tidur(500);

// V3 tanpa filter alamat (semua pool V3 sekaligus) — apakah RPC mengizinkan?
try {
  const semua = await rpc<Array<{ address: string }>>("eth_getLogs", [{ topics: [S3], fromBlock: "0x" + (top - 120).toString(16), toBlock: "0x" + top.toString(16) }]);
  console.log(`V3 semua pool, 120 blok: ${semua.length} swap dari ${new Set(semua.map((x) => x.address)).size} pool`);
} catch (e) { console.log("V3 tanpa alamat ditolak:", String(e).slice(0, 100)); }
await tidur(500);
try {
  const semua2 = await rpc<Array<{ address: string }>>("eth_getLogs", [{ topics: [S2], fromBlock: "0x" + (top - 120).toString(16), toBlock: "0x" + top.toString(16) }]);
  console.log(`V2 semua pool, 120 blok: ${semua2.length} swap dari ${new Set(semua2.map((x) => x.address)).size} pool`);
} catch (e) { console.log("V2 tanpa alamat ditolak:", String(e).slice(0, 100)); }
