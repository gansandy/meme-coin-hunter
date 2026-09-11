// JUMLAH ENTRY TOTAL kandidat SS (bukan cuma yang menang). Menjawab bias: sapu-runner hanya melihat token yang LARI,
// jadi "11 runner" bisa saja dari 500 pembelian. Sumber: GMGN /v1/user/wallet_stats (winrate, buy/sell 30 hari, PnL)
// + hitungan lokal dari wallet_play (berapa token wallet ini pernah kami lihat, menang/kalah).
// Pakai: node src2/alat/cek-ss-total.cjs [--min-runner 2] [--maks 40]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const cfg = require(path.join(AKAR, "config/config.json"));
const KEY = cfg.sumberData && cfg.sumberData.gmgnApiKey;
const CHAIN_PATH = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" };
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const MIN_RUNNER = Number(arg("--min-runner", 2)), MAKS = Number(arg("--maks", 40)), JEDA = Number(arg("--jeda", 1300));
const TAG_BURUK = /dev|creator|sniper|bundl|sandwich|phishing|scam|rat_trader/i;

// kandidat: sama dengan analisa-ss.cjs
const rows = db.prepare(`SELECT s.*, st.kali FROM sapu_trader s JOIN sapu_token st ON st.token_id = s.token_id
  WHERE s.mcap_masuk >= 1000 AND s.mcap_masuk <= 30000 AND s.buy_tx > 0 AND st.status = 'ok'`).all();
const tok = new Map(db.prepare("SELECT id, pair_created_at FROM tokens").all().map((t) => [t.id, t]));
const per = new Map();
for (const r of rows) {
  let tags = []; try { tags = JSON.parse(r.tags || "[]"); } catch {}
  if (tags.some((x) => TAG_BURUK.test(String(x)))) continue;
  const t = tok.get(r.token_id); if (!t) continue;
  const masukTs = r.start_holding_at ? r.start_holding_at * 1000 : null;
  if (masukTs && t.pair_created_at && (masukTs - t.pair_created_at) / 60000 < 5) continue;
  const k = r.chain + "|" + r.wallet.toLowerCase();
  const a = per.get(k) ?? { chain: r.chain, wallet: r.wallet, nRunner: 0, profit: 0, realisasi: 0, dua: 0, adaRoi: 0 };
  a.nRunner++; a.profit += r.profit || 0; a.realisasi += r.realized_profit || 0;
  // tembus 2× setelah entry: dijual ≥2× harga beli, ATAU nilai kini ≥2× harga beli
  if (r.avg_cost > 0) {
    const jual = r.avg_sold > 0 ? r.avg_sold / r.avg_cost : 0;
    const kini = r.unrealized_pnl !== null && r.unrealized_pnl !== undefined ? 1 + r.unrealized_pnl : 0;
    if (r.avg_sold !== null || r.unrealized_pnl !== null) a.adaRoi++;
    if (Math.max(jual, kini) >= 2) a.dua++;
  }
  per.set(k, a);
}
const kandidat = [...per.values()].filter((a) => a.nRunner >= MIN_RUNNER && a.profit >= 200 && a.realisasi > 0)
  .sort((x, y) => y.nRunner - x.nRunner).slice(0, MAKS);
console.log(`kandidat diperiksa: ${kandidat.length}\n`);

// hitungan lokal: berapa token wallet ini pernah kami lihat sama sekali
const qLokal = db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN profit_usd > 0 THEN 1 ELSE 0 END) menang FROM wallet_play WHERE chain = ? AND lower(wallet) = lower(?)");
const qWT = db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN runner = 1 THEN 1 ELSE 0 END) r FROM wallet_token WHERE chain = ? AND lower(wallet) = lower(?)");

async function statGmgn(chain, wallet) {
  if (!KEY) return null;
  const u = new URL("https://openapi.gmgn.ai/v1/user/wallet_stats");
  u.searchParams.set("chain", CHAIN_PATH[chain] || chain);
  u.searchParams.set("wallet_address", wallet);
  u.searchParams.set("period", "30d");
  u.searchParams.set("timestamp", String(Math.floor(Date.now() / 1000)));
  u.searchParams.set("client_id", require("crypto").randomUUID());
  try {
    const res = await fetch(u, { headers: { "X-APIKEY": KEY }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { galat: "HTTP " + res.status };
    const j = await res.json();
    if (j.code !== 0) return { galat: "code " + j.code };
    return j.data || {};
  } catch (e) { return { galat: String(e.message).slice(0, 30) }; }
}

(async () => {
  console.log("chain | wallet | runner<30k | 2x terbukti | untung$ | realisasi$ | GMGN 30h: beli/jual | winrate | PnL 30h | token 30h | lokal: token/menang");
  for (const a of kandidat) {
    const s = await statGmgn(a.chain, a.wallet);
    const l = qLokal.get(a.chain, a.wallet), w = qWT.get(a.chain, a.wallet);
    const g = s && !s.galat ? s : {};
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const wr = num(g.winrate) ?? num(g.win_rate);
    const beli = num(g.buy_30d) ?? num(g.buy), jual = num(g.sell_30d) ?? num(g.sell);
    const tok30 = num(g.token_num_30d) ?? num(g.token_num) ?? num(g.total_token_30d);
    const pnl = num(g.realized_profit_30d) ?? num(g.pnl_30d) ?? num(g.realized_profit);
    console.log(`${a.chain} | ${a.wallet} | ${a.nRunner} | ${a.dua}/${a.adaRoi} | ${Math.round(a.profit)} | ${Math.round(a.realisasi)} | ${beli ?? "?"}/${jual ?? "?"} | ${wr === null ? "?" : (wr <= 1 ? (100 * wr).toFixed(0) : wr.toFixed(0)) + "%"} | ${pnl === null ? "?" : "$" + Math.round(pnl)} | ${tok30 ?? "?"} | ${l.n}/${l.menang ?? 0}${s && s.galat ? " (GMGN " + s.galat + ")" : ""}`);
    await new Promise((r) => setTimeout(r, JEDA));
  }
})();
