// Uji dukungan chain Arc (rencana Arc 15 Sep 2026). npx tsx src2/alat/uji-arc.ts  [--jaringan]
//   tanpa --jaringan: parser alert copyfomo & konstanta (murni)
//   --jaringan: fetchPairsForTokens("arc") lewat GeckoTerminal untuk token Arc teraktif (baca saja)
import { parseAlertCopyfomo } from "../belajar/alertFomo.js";
import { DESIMAL_NATIVE, SIMBOL_NATIVE, hargaNativeUsd } from "../dagang/gmgnTrade.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { hitungSkorRug } from "../keputusan/skorRug.js";
import { hargaPoolOnChain } from "../dagang/penjagaHarga.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const alertArc = "🟢 picadura bought RACK Rack 💵 size $1.2k 🏷 price $0.0052 📊 mcap $52.3k 🐣 age 18m 🔁 pair RACK/USDC ⛓ chain arc 0x4678e2b3428d42121031f09193d32b55b1c8d000";
const a = parseAlertCopyfomo(alertArc);
harap(a?.chain === "arc" && a.handle === "picadura" && a.ca === "0x4678e2b3428d42121031f09193d32b55b1c8d000", `alert "⛓ chain arc" → chain arc (${a?.chain}, ${a?.handle})`);
const b = parseAlertCopyfomo(alertArc.replace("chain arc", "chain arc chain"));
harap(b?.chain === "arc", `"chain arc chain" → arc (${b?.chain})`);
const rh = parseAlertCopyfomo(alertArc.replace("chain arc", "chain robinhood chain"));
harap(rh?.chain === "robinhood", `Robinhood tetap robinhood (${rh?.chain})`);
const palsu = parseAlertCopyfomo(alertArc.replace("chain arc", "chain arcadia"));
harap(palsu?.chain !== "arc", `"arcadia" bukan arc (${palsu?.chain})`);
harap(DESIMAL_NATIVE.arc === 18 && SIMBOL_NATIVE.arc === "USDC", "native Arc: USDC 18 desimal");
harap((await hargaNativeUsd("arc")) === 1, "harga native Arc = $1");

// Bonding curve Arc: likuiditas 0/kosong = tidak diketahui → tanpa penalti likuiditas di skor rug; chain lain tetap dihukum
const dasarRug = { security: null, gmgn: null, mcapUsd: 50_000, vol24hUsd: 30_000, scam: null, segar: null };
const rugArc = hitungSkorRug({ ...dasarRug, chain: "arc", liquidityUsd: 0 });
const rugRh = hitungSkorRug({ ...dasarRug, chain: "robinhood", liquidityUsd: 0 });
harap(!JSON.stringify(rugArc.komponen).includes("likuiditas"), `skor rug Arc liq 0 tanpa penalti likuiditas (skor ${rugArc.skor})`);
harap(JSON.stringify(rugRh.komponen).includes("likuiditas") && rugRh.skor > rugArc.skor, `skor rug Robinhood liq 0 tetap dihukum (skor ${rugRh.skor})`);

if (process.argv.includes("--jaringan")) {
  const t = await fetchPairsForTokens("arc", ["0x2ba0f44bdfc17fba30eda9cdbecb908ca45b043b"], 0);
  const x = t[0];
  harap(!!x && (x.priceUsd ?? 0) > 0 && !!x.pairAddress && (x.liquidityUsd ?? 0) > 0 && !!x.pairCreatedAt, `GeckoTerminal Arc: ${x?.symbol} harga ${x?.priceUsd} liq ${Math.round(x?.liquidityUsd ?? 0)} pair ${x?.pairAddress?.slice(0, 10)} dibuat ${x?.pairCreatedAt ? new Date(x.pairCreatedAt).toISOString() : "-"}`);
  // RPC mainnet Arc (publik sejak 16 Sep 2026) — chain id 5042 & harga pool on-chain harus dekat harga Gecko
  for (const url of ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"]) {
    let id: string | undefined;
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }), signal: AbortSignal.timeout(8000) });
      id = ((await r.json()) as { result?: string }).result;
    } catch { id = undefined; }
    harap(id === "0x13b2", `RPC ${url} chain id 5042 (${id ?? "gagal"})`);
  }
  if (x?.pairAddress && (x.priceUsd ?? 0) > 0) {
    const h = await hargaPoolOnChain("arc", x.pairAddress, x.address);
    const beda = h ? Math.abs(h - x.priceUsd!) / x.priceUsd! : null;
    // ambang longgar: harga atribut token Gecko tertinggal ±1 menit dari pool; uji ini memastikan pool & desimalnya benar, bukan presisi
    harap(!!h && beda !== null && beda < 0.3, `harga pool on-chain Arc ${h} vs Gecko ${x.priceUsd} (beda ${beda !== null ? (beda * 100).toFixed(1) + "%" : "-"})`);
  }
}
console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
