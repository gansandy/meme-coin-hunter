// Uji radar Arc: rumus harga sqrtPriceX96 (murni), arah beli/jual V4 dibandingkan struk transaksi nyata,
// lalu satu tick nyata + token teratas.  npx tsx src2/alat/uji-arc-radar.ts [--jaringan]
import { hargaDariSqrt, arcRadarTick, teratasRadarArc } from "../belajar/arcRadar.js";
import { onNotifyArc } from "../events.js";

let gagal = 0;
const harap = (ok: boolean, p: string) => { console.log(`  ${ok ? "OK " : "GAGAL"} ${p}`); if (!ok) gagal++; };
const sqrtDari = (r: number) => BigInt(Math.round(Math.sqrt(r) * 2 ** 48)) * (1n << 48n);
const dekat = (a: number | null, b: number) => a !== null && Math.abs(a - b) / b < 1e-6;

// token $0,001 dalam tiga susunan pool
harap(dekat(hargaDariSqrt(sqrtDari(1e15), 0, 6, 18), 0.001), "USDC ERC-20 (6) = currency0, token 18 desimal");
harap(dekat(hargaDariSqrt(sqrtDari(1000), 0, 18, 18), 0.001), "USDC native (18) = currency0, token 18 desimal");
harap(dekat(hargaDariSqrt(sqrtDari(1e-15), 1, 6, 18), 0.001), "USDC ERC-20 (6) = currency1, token 18 desimal");

if (process.argv.includes("--jaringan")) {
  const RPC = "https://rpc.mainnet.arc.io";
  const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
  const SWAP4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
  const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const FAZE = "0x394d38f807ee0027a182216f5e67a15ae441fa2e";
  const FAZE_POOL = "0xd9133187331e20885fd1b4ff2f18b892f94793ddaf808b1db6d4ef29ca58b943";
  const rpc = async <T>(m: string, p: unknown[]): Promise<T> => {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) });
    const j = (await r.json()) as { result?: T; error?: { message?: string } };
    if (j.error) throw new Error(j.error.message);
    return j.result as T;
  };
  const int = (w: string) => { const b = BigInt("0x" + w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
  const top = Number(await rpc<string>("eth_blockNumber", []));
  const logs = await rpc<Array<{ data: string; transactionHash: string }>>("eth_getLogs", [{ address: PM, topics: [SWAP4, FAZE_POOL], fromBlock: "0x" + (top - 400).toString(16), toBlock: "0x" + top.toString(16) }]);
  let cocok = 0, beda = 0;
  for (const l of logs.slice(0, 8)) {
    const d = l.data.slice(2);
    const a0 = int(d.slice(0, 64)); // FAZE pool: currency0 = USDC native
    const tebakBeli = a0 < 0n;
    const struk = await rpc<{ logs: Array<{ address: string; topics: string[] }> }>("eth_getTransactionReceipt", [l.transactionHash]);
    const keluarPool = struk.logs.some((x) => x.address.toLowerCase() === FAZE && x.topics[0] === TRANSFER && ("0x" + (x.topics[1] ?? "").slice(-40)).toLowerCase() === PM);
    const masukPool = struk.logs.some((x) => x.address.toLowerCase() === FAZE && x.topics[0] === TRANSFER && ("0x" + (x.topics[2] ?? "").slice(-40)).toLowerCase() === PM);
    if (keluarPool === masukPool) continue; // tx rumit (dua arah), lewati
    if (tebakBeli === keluarPool) cocok++; else beda++;
  }
  harap(cocok > 0 && beda === 0, `arah beli/jual V4 cocok dengan struk: ${cocok} cocok, ${beda} beda`);

  onNotifyArc((p) => console.log("\n--- KARTU ---\n" + p));
  console.log("\n== tick radar nyata ==");
  await arcRadarTick();
  console.log("\n== teratas volume 1 jam ==");
  for (const s of teratasRadarArc("vol60", 8, 1000)) console.log(`  ${s.simbol ?? "?"} vol1j $${Math.round(s.vol60)} naik1j ${s.naik60 === null ? "?" : Math.round(s.naik60) + "%"} harga ${s.harga} ${s.token}`);
}
console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
