// SAPU RUNNER KE BELAKANG (11 Sep 2026, permintaan user): dari token yang TERBUKTI lari → siapa yang beli saat masih
// di bawah $30 rb → wallet yang berulang di banyak runner = kandidat "SS".
//
// Alur: pilih token 30 hari dengan ATH GMGN ≥ 20× mcap awal yang kami lihat → tarik token_top_traders GMGN sekali per token
// (jeda 1,5 dtk, 50 token per putaran, berhenti bila 429 / ada order live berjalan) → simpan mentah ke tabel sapu_trader.
// Analisis (skrip terpisah) membaca tabel itu; jadi tarikan boleh terputus dan dilanjutkan kapan saja.
//
// Pakai: node src2/alat/sapu-runner.cjs [--batas 50] [--jeda 1500] [--min-kali 20] [--hari 30] [--chain solana]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"));
const cfg = require(path.join(AKAR, "config/config.json"));
const KEY = cfg.sumberData && cfg.sumberData.gmgnApiKey;
if (!KEY) { console.error("sumberData.gmgnApiKey kosong — berhenti"); process.exit(1); }
const CHAIN_PATH = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" };
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const ULANG = process.argv.includes("--ulang");
const BATAS = Number(arg("--batas", 50)), JEDA = Number(arg("--jeda", 1500)), MIN_KALI = Number(arg("--min-kali", 20)), HARI = Number(arg("--hari", 30)), CHAIN = arg("--chain", null);
// kontrol: token GAGAL lari (mis. --min-kali 1 --maks-kali 3) supaya penyebut jujur, bukan cuma pemenang
const MAKS_KALI = Number(arg("--maks-kali", Infinity));

db.prepare(`CREATE TABLE IF NOT EXISTS sapu_trader (
  id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER NOT NULL, chain TEXT NOT NULL, ca TEXT NOT NULL, symbol TEXT,
  wallet TEXT NOT NULL, avg_cost REAL, buy_tx INTEGER, sell_tx INTEGER, amount_cur REAL, usd_value REAL, profit REAL,
  realized_profit REAL, transfer_in INTEGER, start_holding_at INTEGER, tags TEXT, twitter TEXT, nama TEXT, suspicious INTEGER,
  mcap_masuk REAL, kali_ath REAL, ditarik_pada INTEGER NOT NULL, UNIQUE (token_id, wallet))`).run();
for (const c of ["total_cost REAL", "profit_change REAL", "avg_sold REAL", "realized_pnl REAL", "unrealized_pnl REAL", "buy_volume REAL", "sell_volume REAL"]) { try { db.prepare("ALTER TABLE sapu_trader ADD COLUMN " + c).run(); } catch {} }
db.prepare("CREATE INDEX IF NOT EXISTS idx_sapu_wallet ON sapu_trader(chain, wallet)").run();
db.prepare("CREATE INDEX IF NOT EXISTS idx_sapu_token ON sapu_trader(token_id)").run();
db.prepare(`CREATE TABLE IF NOT EXISTS sapu_token (
  token_id INTEGER PRIMARY KEY, chain TEXT, ca TEXT, symbol TEXT, mcap_awal REAL, ath REAL, kali REAL,
  ditarik_pada INTEGER, n_trader INTEGER, status TEXT)`).run();

const kvGet = (k) => { const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(k); return r ? r.value : null; };
const liveJalan = () => db.prepare("SELECT COUNT(*) n FROM live_trades WHERE status IN ('MENUNGGU','DIKIRIM')").get().n;

function kandidatToken() {
  const now = Date.now();
  const rows = db.prepare(`SELECT t.id, t.chain, t.address ca, t.symbol, t.gmgn_json FROM tokens t
    WHERE t.first_seen_at > ? AND t.mcap_usd > 0 AND t.price_usd > 0 ${CHAIN ? "AND t.chain = ?" : ""}
      ${ULANG ? "AND t.id NOT IN (SELECT token_id FROM sapu_trader WHERE avg_sold IS NOT NULL)" : "AND t.id NOT IN (SELECT token_id FROM sapu_token WHERE status = 'ok')"}`).all(...(CHAIN ? [now - HARI * 86400e3, CHAIN] : [now - HARI * 86400e3]));
  const qAwal = db.prepare("SELECT mcap_usd m FROM token_snapshots WHERE token_id = ? AND mcap_usd > 0 ORDER BY ts LIMIT 1");
  const out = [];
  for (const t of rows) {
    let ath = null; try { ath = JSON.parse(t.gmgn_json || "{}").historyHighestMcap; } catch {}
    if (!ath) continue;
    const a = qAwal.get(t.id); if (!a || !a.m) continue;
    const kali = ath / a.m;
    if (kali >= MIN_KALI && kali <= MAKS_KALI) out.push({ ...t, mcapAwal: a.m, ath, kali });
  }
  if (Number.isFinite(MAKS_KALI)) { for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
  return out.sort((x, y) => y.kali - x.kali);
}

async function tarik(t) {
  // auth sama dengan src2/collectors/gmgnOpen.ts: header X-APIKEY + query timestamp (detik) & client_id
  const url = new URL("https://openapi.gmgn.ai/v1/market/token_top_traders");
  url.searchParams.set("chain", CHAIN_PATH[t.chain] || t.chain);
  url.searchParams.set("address", t.ca);
  url.searchParams.set("limit", "100");
  url.searchParams.set("timestamp", String(Math.floor(Date.now() / 1000)));
  url.searchParams.set("client_id", require("crypto").randomUUID());
  const res = await fetch(url, { headers: { "X-APIKEY": KEY }, signal: AbortSignal.timeout(15000) });
  if (res.status === 429) throw new Error("429");
  if (!res.ok) throw new Error("HTTP " + res.status);
  const j = await res.json();
  if (j.code !== 0) throw new Error("code " + j.code + " " + (j.msg || ""));
  return Array.isArray(j.data) ? j.data : (j.data && j.data.list) || [];
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const ins = db.prepare(`INSERT INTO sapu_trader (token_id, chain, ca, symbol, wallet, avg_cost, buy_tx, sell_tx, amount_cur, usd_value, profit,
  realized_profit, transfer_in, start_holding_at, tags, twitter, nama, suspicious, mcap_masuk, kali_ath, ditarik_pada,
  total_cost, profit_change, avg_sold, realized_pnl, unrealized_pnl, buy_volume, sell_volume)
  VALUES (@token_id, @chain, @ca, @symbol, @wallet, @avg_cost, @buy_tx, @sell_tx, @amount_cur, @usd_value, @profit,
  @realized_profit, @transfer_in, @start_holding_at, @tags, @twitter, @nama, @suspicious, @mcap_masuk, @kali_ath, @pada,
  @total_cost, @profit_change, @avg_sold, @realized_pnl, @unrealized_pnl, @buy_volume, @sell_volume)
  ON CONFLICT(token_id, wallet) DO UPDATE SET avg_cost = excluded.avg_cost, buy_tx = excluded.buy_tx, sell_tx = excluded.sell_tx,
  usd_value = excluded.usd_value, profit = excluded.profit, realized_profit = excluded.realized_profit, mcap_masuk = excluded.mcap_masuk, ditarik_pada = excluded.ditarik_pada,
  total_cost = excluded.total_cost, profit_change = excluded.profit_change, avg_sold = excluded.avg_sold, realized_pnl = excluded.realized_pnl, unrealized_pnl = excluded.unrealized_pnl, buy_volume = excluded.buy_volume, sell_volume = excluded.sell_volume`);
const insTok = db.prepare(`INSERT INTO sapu_token (token_id, chain, ca, symbol, mcap_awal, ath, kali, ditarik_pada, n_trader, status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(token_id) DO UPDATE SET ditarik_pada = excluded.ditarik_pada, n_trader = excluded.n_trader, status = excluded.status`);

(async () => {
  const semua = kandidatToken();
  const antre = semua.slice(0, BATAS);
  console.log(`[sapu] kandidat belum ditarik: ${semua.length} | putaran ini: ${antre.length} (jeda ${JEDA} ms, min ${MIN_KALI}×, ${HARI} hari${CHAIN ? ", chain " + CHAIN : ""})`);
  if (antre.length === 0) { console.log("[sapu] tidak ada yang perlu ditarik — selesai"); process.exit(0); }
  let ok = 0, gagal = 0, baris = 0, early = 0;
  for (const t of antre) {
    if (liveJalan() > 0) { console.log("[sapu] ada order live berjalan — berhenti, lanjutkan nanti"); break; }
    let list;
    try { list = await tarik(t); }
    catch (e) {
      gagal++;
      insTok.run(t.id, t.chain, t.ca, t.symbol, t.mcapAwal, t.ath, t.kali, Date.now(), 0, "gagal:" + String(e.message).slice(0, 40));
      if (String(e.message) === "429") { console.log("[sapu] kena 429 — berhenti, lanjutkan putaran berikutnya"); break; }
      await new Promise((r) => setTimeout(r, JEDA)); continue;
    }
    const supply = t.ath && t.kali ? null : null;
    const tok = db.prepare("SELECT mcap_usd, price_usd FROM tokens WHERE id = ?").get(t.id);
    const sup = tok && tok.price_usd > 0 ? tok.mcap_usd / tok.price_usd : null;
    const pada = Date.now();
    const tx = db.transaction(() => {
      for (const w of list) {
        const addr = w.address || w.account_address; if (!addr) continue;
        const avg = num(w.avg_cost) ?? num(w.avg_bought_price);
        const mcapMasuk = avg && sup ? avg * sup : null;
        if (mcapMasuk !== null && mcapMasuk <= 30000) early++;
        ins.run({ token_id: t.id, chain: t.chain, ca: t.ca, symbol: t.symbol, wallet: addr, avg_cost: avg,
          buy_tx: num(w.buy_tx_count_cur), sell_tx: num(w.sell_tx_count_cur), amount_cur: num(w.amount_cur), usd_value: num(w.usd_value),
          profit: num(w.profit), realized_profit: num(w.realized_profit), transfer_in: num(w.transfer_in_count),
          start_holding_at: num(w.start_holding_at), tags: JSON.stringify([].concat(w.tags || [], w.maker_token_tags || [])),
          twitter: w.twitter_username || null, nama: w.name || null, suspicious: w.is_suspicious ? 1 : 0,
          mcap_masuk: mcapMasuk, kali_ath: t.kali, pada,
          total_cost: num(w.total_cost), profit_change: num(w.profit_change), avg_sold: num(w.avg_sold),
          realized_pnl: num(w.realized_pnl), unrealized_pnl: num(w.unrealized_pnl), buy_volume: num(w.buy_volume_cur), sell_volume: num(w.sell_volume_cur) });
        baris++;
      }
      insTok.run(t.id, t.chain, t.ca, t.symbol, t.mcapAwal, t.ath, t.kali, pada, list.length, "ok");
    });
    tx.immediate();
    ok++;
    if (ok % 10 === 0) console.log(`[sapu] ${ok}/${antre.length} token, ${baris} baris trader, ${early} entri <$30k`);
    await new Promise((r) => setTimeout(r, JEDA));
  }
  const sisa = db.prepare("SELECT COUNT(*) n FROM sapu_token WHERE status = 'ok'").get().n;
  console.log(`[sapu] selesai putaran: ok ${ok}, gagal ${gagal}, baris ${baris}, entri <$30k ${early} | total token tersapu: ${sisa}`);
  process.exit(0);
})();
