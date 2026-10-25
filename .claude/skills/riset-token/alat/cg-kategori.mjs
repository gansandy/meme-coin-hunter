// node cg-kategori.mjs robinhood-chain-meme robinhood > out.json
// Daftar koin satu kategori CoinGecko + CA di platform yang namanya cocok + rasio harga/ATH.
const [kat = "robinhood-chain-meme", plat = "robinhood"] = process.argv.slice(2);
const j = (u) => fetch(u).then((r) => r.json());
const m = await j(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=${kat}&per_page=250`);
const L = await j("https://api.coingecko.com/api/v3/coins/list?include_platform=true");
const P = new Map(L.map((c) => [c.id, c.platforms || {}]));
const out = m.map((c) => {
  const p = P.get(c.id) || {};
  const k = Object.keys(p).find((k) => k.toLowerCase().includes(plat));
  return { id: c.id, sym: c.symbol, mc: c.market_cap, keAth: c.ath ? +(c.current_price / c.ath).toFixed(3) : null, ca: k ? p[k] : null };
}).filter((x) => x.ca);
console.log(JSON.stringify(out));
