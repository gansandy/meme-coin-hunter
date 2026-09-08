// Lacak pembacaan slot0 Uniswap V4 untuk satu token (argumen: simbol). Hanya membaca.
import { loadConfig, getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { keccak256, hexDari, hexKe } from "../util/keccak.js";

loadConfig();
const db = getDb();
const sym = process.argv[2] ?? "pons";
const r = db.prepare("SELECT chain, symbol, address, pair_address, price_usd FROM tokens WHERE symbol = ? AND chain = 'robinhood' ORDER BY last_updated_at DESC LIMIT 1").get(sym) as { chain: string; symbol: string; address: string; pair_address: string; price_usd: number };
const url = getConfig().fomoWallet.rpc.robinhood?.[0] ?? "https://rpc.mainnet.chain.robinhood.com";
async function call(to: string, data: string): Promise<string> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }) });
  return String(((await res.json()) as { result?: string }).result);
}
(async () => {
  console.log("token", r.symbol, r.address, "pair", r.pair_address, "DB", r.price_usd);
  const ds = (await (await fetch(`https://api.dexscreener.com/tokens/v1/robinhood/${r.address}`)).json()) as Array<Record<string, unknown>>;
  for (const p of ds) console.log("  DS pair", p.pairAddress, "dex", p.dexId, "quote", JSON.stringify(p.quoteToken), "price", p.priceUsd, "priceNative", p.priceNative);
  const poolId = r.pair_address.replace(/^0x/, "").padStart(64, "0");
  const slotBytes = keccak256(hexKe(poolId + "6".padStart(64, "0")));
  const word = await call("0x8366a39cc670b4001a1121b8f6a443a643e40951", "0x1e2eaeaf" + hexDari(slotBytes).slice(2));
  console.log("  slot0 word", word);
  const sqrt = BigInt("0x" + word.slice(2, 66)) & ((1n << 160n) - 1n);
  const p = (Number(sqrt) / 2 ** 96) ** 2;
  const decT = parseInt(await call(r.address, "0x313ce567"), 16);
  console.log("  sqrtPriceX96", sqrt.toString(), "p(c1/c0 mentah)", p, "decimals token", decT);
  const quote = String((ds[0]?.quoteToken as { address?: string })?.address ?? "").toLowerCase();
  const tokenAdalah0 = BigInt(r.address.toLowerCase()) < BigInt(quote || "0x0");
  console.log("  quote", quote, "token adalah currency0?", tokenAdalah0);
  process.exit(0);
})();
