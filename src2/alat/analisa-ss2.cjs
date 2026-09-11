// KANDIDAT SS — ukuran yang diminta user (11 Sep): dari sekian ENTRY dia, berapa persen TEMBUS +100 % setelah entry.
// Bukan "berapa runner yang dia sentuh". Penyebut = semua entry wallet itu yang kami lihat (token runner MAUPUN token gagal).
//
// "Tembus 2×" diukur dari data GMGN sendiri, bukan rekonstruksi grafik:
//   • avg_sold / avg_cost ≥ 2  → dia benar-benar MENJUAL di 2× harga belinya, jadi harga pasti pernah 2×;
//   • 1 + unrealized_pnl ≥ 2   → posisi yang masih dipegang sedang bernilai ≥ 2× harga belinya.
// Ini batas BAWAH: token yang sempat 5× lalu dijual di 1,3× tidak terhitung. Jadi angkanya konservatif.
//
// Pakai: node src2/alat/analisa-ss2.cjs [--mcap 30000] [--min-entry 4] [--maks 30]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const MCAP = Number(arg("--mcap", 30000)), MIN_ENTRY = Number(arg("--min-entry", 4)), MAKS = Number(arg("--maks", 30));
const MCAP_MIN = Number(arg("--mcap-min", 1000)), MNT_MIN = Number(arg("--mnt-min", 5));
const TAG_BURUK = /dev|creator|sniper|bundl|sandwich|phishing|scam|rat_trader/i;

const st = db.prepare("SELECT status, COUNT(*) n, SUM(CASE WHEN kali <= 3 THEN 1 ELSE 0 END) gagal FROM sapu_token GROUP BY status").all();
const roi = db.prepare("SELECT COUNT(DISTINCT token_id) n FROM sapu_trader WHERE avg_sold IS NOT NULL").get().n;
console.log(`token tersapu: ${JSON.stringify(st)} | token dengan data ROI: ${roi}`);

const tok = new Map(db.prepare("SELECT id, symbol, pair_created_at FROM tokens").all().map((t) => [t.id, t]));
const rows = db.prepare(`SELECT s.*, st.kali FROM sapu_trader s JOIN sapu_token st ON st.token_id = s.token_id
  WHERE st.status = 'ok' AND s.buy_tx > 0 AND s.avg_cost > 0 AND (s.avg_sold IS NOT NULL OR s.unrealized_pnl IS NOT NULL)`).all();
console.log(`baris trader dengan ROI: ${rows.length}`);

const per = new Map();
for (const r of rows) {
  let tags = []; try { tags = JSON.parse(r.tags || "[]"); } catch {}
  if (tags.some((x) => TAG_BURUK.test(String(x)))) continue;
  if (r.transfer_in > 0 && r.buy_tx === 0) continue;
  const t = tok.get(r.token_id); if (!t) continue;
  const masukTs = r.start_holding_at ? r.start_holding_at * 1000 : null;
  if (masukTs && t.pair_created_at && (masukTs - t.pair_created_at) / 60000 < MNT_MIN) continue;
  const k = r.chain + "|" + r.wallet.toLowerCase();
  const a = per.get(k) ?? { chain: r.chain, wallet: r.wallet, semua: 0, semuaDua: 0, early: 0, earlyDua: 0, earlyRugi: 0,
    profit: 0, realisasi: 0, cost: 0, hari: new Set(), mcap: [], contoh: [], menit: [] };
  const jual = r.avg_sold > 0 ? r.avg_sold / r.avg_cost : 0;
  const kini = r.unrealized_pnl !== null && r.unrealized_pnl !== undefined ? 1 + r.unrealized_pnl : 0;
  const kelipatan = Math.max(jual, kini);
  const dua = kelipatan >= 2;
  a.semua++; if (dua) a.semuaDua++;
  a.profit += r.profit || 0; a.realisasi += r.realized_profit || 0; a.cost += r.total_cost || 0;
  if (masukTs) a.hari.add(new Date(masukTs).toISOString().slice(0, 10));
  const early = r.mcap_masuk >= MCAP_MIN && r.mcap_masuk <= MCAP;
  if (early) {
    a.early++; if (dua) a.earlyDua++; else if (kelipatan > 0 && kelipatan < 0.5) a.earlyRugi++;
    a.mcap.push(r.mcap_masuk);
    if (masukTs && t.pair_created_at) a.menit.push((masukTs - t.pair_created_at) / 60000);
    if (a.contoh.length < 5) a.contoh.push(`${t.symbol} ${Math.round(r.mcap_masuk / 1000)}k→${kelipatan.toFixed(1)}×${dua ? "✓" : ""}`);
  }
  per.set(k, a);
}
const med = (x) => { const z = [...x].sort((p, q) => p - q); return z.length ? z[Math.floor(z.length / 2)] : NaN; };
const hasil = [...per.values()].filter((a) => a.early >= MIN_ENTRY).map((a) => ({
  ...a, rateEarly: a.earlyDua / a.early, rateSemua: a.semua ? a.semuaDua / a.semua : 0,
  mcapMed: med(a.mcap), menitMed: med(a.menit), perHari: a.semua / Math.max(1, a.hari.size),
  roiTotal: a.cost > 0 ? a.profit / a.cost : null,
})).sort((x, y) => y.rateEarly - x.rateEarly || y.early - x.early);
console.log(`\nwallet dengan ≥${MIN_ENTRY} entry di mcap $${MCAP_MIN}–${Math.round(MCAP / 1000)}k: ${hasil.length}`);
const semuaEarly = hasil.reduce((s, h) => s + h.early, 0), semuaDua = hasil.reduce((s, h) => s + h.earlyDua, 0);
console.log(`rata-rata populasi: ${semuaDua}/${semuaEarly} entry tembus 2× (${(100 * semuaDua / Math.max(1, semuaEarly)).toFixed(0)}%)\n`);
console.log("chain | wallet | entry<30k | tembus2× | rate | semua entry | rate semua | entry/hari | mcap med | mnt stlh pair | ROI total | untung $ | realisasi $ | contoh");
for (const h of hasil.slice(0, MAKS)) console.log(`${h.chain} | ${h.wallet} | ${h.early} | ${h.earlyDua} | ${(100 * h.rateEarly).toFixed(0)}% | ${h.semua} | ${(100 * h.rateSemua).toFixed(0)}% | ${h.perHari.toFixed(1)} | ${Math.round(h.mcapMed / 1000)}k | ${isNaN(h.menitMed) ? "?" : h.menitMed.toFixed(0)} | ${h.roiTotal === null ? "?" : (100 * h.roiTotal).toFixed(0) + "%"} | ${Math.round(h.profit)} | ${Math.round(h.realisasi)} | ${h.contoh.join("; ")}`);
