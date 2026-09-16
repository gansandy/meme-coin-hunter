// Bandingkan harga pool on-chain Arc dengan harga pool GeckoTerminal pada saat yang sama (diagnosa 16 Sep 2026)
import { hargaPoolOnChain } from "../dagang/penjagaHarga.js";
const t = process.argv[2] ?? "0x2ba0f44bdfc17fba30eda9cdbecb908ca45b043b";
const g = (await (await fetch(`https://api.geckoterminal.com/api/v2/networks/arc/tokens/${t}/pools?page=1`)).json()) as { data?: Array<{ attributes?: Record<string, unknown>; relationships?: { base_token?: { data?: { id?: string } } } }> };
const p = (g.data ?? []).find((x) => (x.relationships?.base_token?.data?.id ?? "").toLowerCase().includes(t.toLowerCase()));
const at = p?.attributes as { address?: string; name?: string; base_token_price_usd?: string; reserve_in_usd?: string; price_change_percentage?: Record<string, string> } | undefined;
console.log("pool", at?.address, at?.name, "harga gecko", at?.base_token_price_usd, "reserve", at?.reserve_in_usd, "m5", at?.price_change_percentage?.m5);
if (at?.address) {
  const h = await hargaPoolOnChain("arc", at.address, t);
  const gp = Number(at.base_token_price_usd);
  console.log("on-chain", h, "beda", h && gp ? (((h - gp) / gp) * 100).toFixed(1) + "%" : "-");
}
