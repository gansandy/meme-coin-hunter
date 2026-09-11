// ANALISIS KANDIDAT SS dari hasil sapu-runner.cjs (baca saja, tanpa API).
// Wallet yang BERULANG membeli runner saat mcap masih < batas, bukan dev/sniper/bundler, bukan bot tabur,
// lalu diuji dengan rencana user: ikut di harga dia ×1,15 → SL 50 % → jual 60 % di +100 % → sisa moonbag.
// Pakai: node src2/alat/analisa-ss.cjs [--mcap 30000] [--min-runner 2] [--sl 0.5]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const MCAP = Number(arg("--mcap", 30000)), MIN_RUNNER = Number(arg("--min-runner", 2)), SL = Number(arg("--sl", 0.5));
// Saringan anti-bot sniper peluncuran (11 Sep: wallet teratas ternyata bot tabur receh di menit ke-2, untung $1–30)
const MNT_MIN = Number(arg("--mnt-min", 5));        // masuk minimal sekian menit setelah pool lahir
const MCAP_MIN = Number(arg("--mcap-min", 1000));   // mcap masuk minimal (buang beli di bonding curve $0)
const UNTUNG_MIN = Number(arg("--untung-min", 200));// untung total lintas runner minimal
const WAJIB_JUAL = arg("--tanpa-jual", null) === null; // wajib pernah realisasi jual
const TP = 2.0, SLIP_SL = 0.95, MAHAL = 1.15, now = Date.now();
const TAG_BURUK = /dev|creator|sniper|bundl|sandwich|phishing|scam|rat_trader/i;

const tok = new Map(db.prepare("SELECT id, symbol, chain, price_usd, status, pair_created_at FROM tokens").all().map((t) => [t.id, t]));
const qMikro = db.prepare("SELECT ts, harga h FROM mikro_token WHERE token_id = ? AND ts > ? AND harga > 0 ORDER BY ts");
const qSnap = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
const qFomo = db.prepare("SELECT handle FROM fomo_wallet WHERE lower(wallet) = lower(?) LIMIT 1");
const qKol = db.prepare("SELECT handle, followers, rank_7d FROM kol_fomo WHERE lower(wallet) = lower(?) LIMIT 1");

const rows = db.prepare(`SELECT s.*, st.kali FROM sapu_trader s JOIN sapu_token st ON st.token_id = s.token_id
  WHERE s.mcap_masuk > 0 AND s.mcap_masuk <= ? AND s.buy_tx > 0 AND st.status = 'ok'`).all(MCAP);
console.log(`entri <$${Math.round(MCAP / 1000)}k dari token runner tersapu: ${rows.length} (${db.prepare("SELECT COUNT(*) n FROM sapu_token WHERE status='ok'").get().n} token)`);

const per = new Map();
for (const r of rows) {
  let tags = []; try { tags = JSON.parse(r.tags || "[]"); } catch {}
  if (tags.some((x) => TAG_BURUK.test(String(x)))) continue;      // dev/sniper/bundler dibuang
  if (r.transfer_in > 0 && r.buy_tx === 0) continue;              // didebu
  if (r.mcap_masuk < MCAP_MIN) continue;                          // beli di bonding curve ~$0 = sniper/bot
  const t = tok.get(r.token_id); if (!t) continue;
  const masukTs = r.start_holding_at ? r.start_holding_at * 1000 : null;
  if (masukTs && t.pair_created_at && (masukTs - t.pair_created_at) / 60000 < MNT_MIN) continue; // sniper menit awal
  const k = r.chain + "|" + r.wallet.toLowerCase();
  const a = per.get(k) ?? { chain: r.chain, wallet: r.wallet, tokens: [], tags: new Set(), nilai: 0, tp: 0, slKena: 0, ev: 0, keDua: [], mcap: [], profit: 0, realisasi: 0, menit: [] };
  for (const x of tags) a.tags.add(String(x));
  a.mcap.push(r.mcap_masuk); a.profit += r.profit || 0; a.realisasi += r.realized_profit || 0;
  if (masukTs && t.pair_created_at) a.menit.push((masukTs - t.pair_created_at) / 60000);
  // simulasi rencana user bila jalur harga sesudah dia masuk tersedia
  let hasil = null, ket = "tanpa jalur";
  if (masukTs && r.avg_cost > 0) {
    let jalur = [...qMikro.all(r.token_id, masukTs), ...qSnap.all(r.token_id, masukTs)].sort((x, y) => x.ts - y.ts);
    if (t.status !== "RUGGED" && t.price_usd > 0) jalur.push({ ts: now, h: t.price_usd });
    if (jalur.length >= 3) {
      const e = r.avg_cost * MAHAL;
      const akhir = Math.max(0, Math.min(jalur[jalur.length - 1].h / e, 50));
      for (const q of jalur) { const x = q.h / e;
        if (SL > 0 && x <= SL) { hasil = SL * SLIP_SL; ket = "SL"; a.slKena++; break; }
        if (x >= TP) { hasil = 0.6 * TP + 0.4 * akhir; ket = "TP"; a.tp++; a.keDua.push((q.ts - masukTs) / 60000); break; } }
      if (hasil === null) { hasil = akhir; ket = "buntu"; }
      a.nilai++; a.ev += hasil;
    }
  }
  a.tokens.push(`${t.symbol} ${Math.round(r.mcap_masuk / 1000)}k ${Math.round(r.kali)}× ${ket}`);
  per.set(k, a);
}
const med = (x) => { const z = [...x].sort((p, q) => p - q); return z.length ? z[Math.floor(z.length / 2)] : NaN; };
const hasil = [...per.values()].filter((a) => a.tokens.length >= MIN_RUNNER && a.profit >= UNTUNG_MIN && (!WAJIB_JUAL || a.realisasi > 0)).map((a) => {
  const f = qFomo.get(a.wallet), kol = qKol.get(a.wallet);
  return { ...a, nRunner: a.tokens.length, handle: f?.handle ?? kol?.handle ?? null, followers: kol?.followers ?? null, rank7: kol?.rank_7d ?? null,
    tpPct: a.nilai ? a.tp / a.nilai : null, evR: a.nilai ? a.ev / a.nilai : null, mcapMed: med(a.mcap), menitMed: med(a.menit), keDuaMed: med(a.keDua) };
}).sort((x, y) => y.nRunner - x.nRunner || (y.evR ?? 0) - (x.evR ?? 0));
console.log(`saringan: masuk ≥${MNT_MIN} mnt stlh pool, mcap ≥$${MCAP_MIN}, untung total ≥$${UNTUNG_MIN}, pernah jual: ${WAJIB_JUAL}`);
console.log(`wallet lolos, muncul di ≥${MIN_RUNNER} runner dengan masuk <$${Math.round(MCAP / 1000)}k: ${hasil.length} (sebelum saringan untung/jual: ${[...per.values()].filter((a) => a.tokens.length >= MIN_RUNNER).length})`);
const teruji = hasil.filter((h) => h.nilai >= 2);
console.log(`di antaranya punya ≥2 posisi teruji jalur harga: ${teruji.length}\n`);
console.log("chain | wallet | handle | follower | runner | teruji | 2×% | hasil/$ | SL kena | mcap masuk med | mnt stlh pair | ke 2× mnt | untung $ | realisasi $ | token");
for (const h of hasil.slice(0, 40)) console.log(`${h.chain} | ${h.wallet} | ${h.handle ?? "-"} | ${h.followers ?? "-"} | ${h.nRunner} | ${h.nilai} | ${h.tpPct === null ? "-" : (100 * h.tpPct).toFixed(0)} | ${h.evR === null ? "-" : h.evR.toFixed(2)} | ${h.slKena} | ${Math.round(h.mcapMed / 1000)}k | ${isNaN(h.menitMed) ? "?" : h.menitMed.toFixed(0)} | ${isNaN(h.keDuaMed) ? "-" : h.keDuaMed.toFixed(0)} | ${Math.round(h.profit)} | ${Math.round(h.realisasi)} | ${h.tokens.slice(0, 5).join("; ")}`);
