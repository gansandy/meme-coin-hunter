// Uji parser channel @fomoleaderboardfeed untuk varian KOLplus. Pakai: npx tsx src2/alat/uji-kolplus.ts
import { urutkanPesanLeaderboard } from "../belajar/kolPlus.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const ts = 1789140000000;

const beliTambah = "$CME buy solo6666 (@solo666)\n\nBought: $4,000.00\nPosition: $123,010.85\nAverage cost: $0.00925808\nReturn: 0.00%\nSwaps: 21\nMarket cap: $9.9M\nRobinhood: 0xe2324ff2a59f8ecba8c321c6466e59121c00e795\ngmgn · fomo";
const e1 = urutkanPesanLeaderboard(beliTambah, ts);
uji("beli tambah terurai", !!e1, e1);
uji("handle huruf kecil", e1?.handle === "solo666", e1?.handle);
uji("tipe buy", e1?.tipe === "buy");
uji("usd 4000", e1?.usd === 4000, e1?.usd);
uji("posisi 123010.85", e1?.posisiUsd === 123010.85, e1?.posisiUsd);
uji("swaps 21", e1?.swaps === 21, e1?.swaps);
uji("mcap 9,9 jt", e1?.mcap === 9_900_000, e1?.mcap);
uji("harga rata 0.00925808", e1?.harga === 0.00925808, e1?.harga);
uji("chain robinhood + CA", e1?.chain === "robinhood" && e1?.ca === "0xe2324ff2a59f8ecba8c321c6466e59121c00e795", [e1?.chain, e1?.ca]);
uji("BUKAN beli pertama (swaps 21)", e1?.pertama === false);
uji("symbol CME", e1?.symbol === "CME");

const beliPertama = "$INU buy quanterty (@quanterty)\n\nBought: $5,000.00\nPosition: $5,012.30\nAverage cost: $0.000056\nReturn: 0.00%\nSwaps: 1\nMarket cap: $56.2K\nRobinhood: 0x63ee32ac3077d1fbd8a77ebba2a6ed4b8e9c1e18\ngmgn · fomo";
const e2 = urutkanPesanLeaderboard(beliPertama, ts);
uji("beli pertama (swaps 1)", e2?.pertama === true, e2);
uji("mcap 56,2k", e2?.mcap === 56_200, e2?.mcap);

const beliTanpaSwaps = "$X buy someone (@Some_One)\n\nBought: $1,000.00\nPosition: $1,050.00\nMarket cap: $120K\nBSC: 0xbeea1d618e533a387d941f58a7d4c9b7bd377777\ngmgn · fomo";
const e3 = urutkanPesanLeaderboard(beliTanpaSwaps, ts);
uji("tanpa Swaps: posisi ≈ beli → pertama", e3?.pertama === true && e3?.chain === "bsc" && e3?.handle === "some_one", e3);

const jual = "$CME sell solo6666 (@solo666)\n\nSold: $2,500.00\nPosition: $80,000.00\nRealized PnL: $1,200.00 (+50%)\nMarket cap: $12M\nRobinhood: 0xe2324ff2a59f8ecba8c321c6466e59121c00e795\ngmgn · fomo";
const e4 = urutkanPesanLeaderboard(jual, ts);
uji("jual terurai: tipe sell, usd 2500, pertama null", e4?.tipe === "sell" && e4?.usd === 2500 && e4?.pertama === null, e4);

const thesis = "$plumber thesis angery (@0xangeryy)\n\nplumber in disguise\nPosition: $40,613.26\nMarket cap: $1.53M\nBase: 0xb20000000000000000000029440a9564b59129b1\ngmgn · fomo";
uji("thesis diabaikan", urutkanPesanLeaderboard(thesis, ts) === null);

const solana = "$BONK buy abc (@abc)\n\nBought: $700.00\nPosition: $700.00\nSwaps: 1\nMarket cap: $300K\nSolana: DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263\ngmgn · fomo";
const e6 = urutkanPesanLeaderboard(solana, ts);
uji("solana CA base58", e6?.chain === "solana" && e6?.ca === "dezxaz8z7pnrnrjjz3wxborgixca6xjnb7yab1ppb263".toLowerCase() && e6?.pertama === true, e6);

uji("pesan acak → null", urutkanPesanLeaderboard("halo semua", ts) === null);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
