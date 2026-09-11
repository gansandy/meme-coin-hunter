// KOL AKUMULATIF (11 Sep 2026 malam, permintaan user): cari KOL yang TIDAK banyak aped token tapi AKUMULATIF — beli pertama
// lalu menambah beberapa kali. Rencana: ikut beli di beli pertamanya, exit bertahap saat dia menambah.
// Sumber (DB saja): kol_fomo_events (fomo.family, 4.000+ handle, price_usd) ∪ kol_alert (copyfomo, harga). Harga token kini &
// ATH dari tokens/gmgn_json. Simulasi "ikut": beli di harga beli pertama; jual 50 % di tambah #1, 30 % di tambah #2, sisa di jual
// pertama dia (atau harga kini bila belum jual); tanpa tambah → sisa 100 % di jual pertama / harga kini. Slippage 7 %.
// Pakai: node src2/alat/kol-akumulatif.cjs [--hari 14] [--min-token 3] [--maks-per-hari 2] [--top 20] [--chain robinhood,bsc] [--maks-mcap 1000000]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HARI = Number(arg("--hari", 14)), MIN_TOKEN = Number(arg("--min-token", 3)), MAKS_HARI = Number(arg("--maks-per-hari", 2)), TOP = Number(arg("--top", 20));
const CHAIN = arg("--chain", null) ? String(arg("--chain", "")).split(",") : null, MAKS_MCAP = Number(arg("--maks-mcap", 0)); // saringan token: chain & mcap beli pertama
const now = Date.now(), sejak = now - HARI * 86400e3, SLIP = 0.93;
const norm = (h) => String(h || "").replace(/^@/, "").trim().toLowerCase();
const wib = (t) => new Date(t + 7 * 3600e3).toISOString().replace("T", " ").slice(5, 16);

// ---------- kumpulkan event beli/jual per (handle, ca) ----------
const pos = new Map(); // key → { handle, chain, ca, ticker, ev:[{ts, tipe, usd, harga, mcap}] }
function catat(handle, chain, ca, ticker, tipe, usd, harga, mcap, ts) {
  const h = norm(handle); if (!h || !ca || (tipe !== "buy" && tipe !== "sell")) return;
  const k = h + "|" + String(ca).toLowerCase();
  const p = pos.get(k) ?? { handle: h, chain, ca: String(ca).toLowerCase(), ticker, ev: [] };
  p.ev.push({ ts, tipe, usd: usd || 0, harga: harga > 0 ? harga : null, mcap: mcap || null });
  if (!p.ticker && ticker) p.ticker = ticker;
  pos.set(k, p);
}
for (const r of db.prepare("SELECT handle, type, chain, token_address, ticker, usd_value, price_usd, mcap_usd, occurred_at FROM kol_fomo_events WHERE occurred_at > ?").all(sejak))
  catat(r.handle, r.chain, r.token_address, r.ticker, r.type, r.usd_value, r.price_usd, r.mcap_usd, r.occurred_at);
for (const r of db.prepare("SELECT handle, arah, chain, ca, symbol, size_usd, harga, mcap_usd, pada FROM kol_alert WHERE pada > ?").all(sejak))
  catat(r.handle, r.chain, r.ca, r.symbol, r.arah === "beli" ? "buy" : r.arah === "jual" ? "sell" : "", r.size_usd, r.harga, r.mcap_usd, r.pada);

// dedup event yang sama dari dua sumber (≤ 2 mnt, tipe sama, usd ±10 %)
for (const p of pos.values()) {
  p.ev.sort((a, b) => a.ts - b.ts);
  const bersih = [];
  for (const e of p.ev) {
    const t = bersih[bersih.length - 1];
    if (t && t.tipe === e.tipe && Math.abs(t.ts - e.ts) < 120e3 && Math.abs(t.usd - e.usd) <= 0.1 * Math.max(t.usd, e.usd, 1)) { if (!t.harga && e.harga) t.harga = e.harga; if (!t.mcap && e.mcap) t.mcap = e.mcap; continue; }
    bersih.push({ ...e });
  }
  p.ev = bersih;
}
const qTok = db.prepare("SELECT symbol, price_usd, mcap_usd, status, gmgn_json FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");

// ---------- per token: struktur akumulasi + simulasi ikut ----------
const perHandle = new Map();
for (const p of pos.values()) {
  const beli = p.ev.filter((e) => e.tipe === "buy"), jual = p.ev.filter((e) => e.tipe === "sell");
  if (!beli.length) continue;
  const b0 = beli[0];
  if (CHAIN && !CHAIN.includes(p.chain)) continue;
  if (MAKS_MCAP > 0 && (!b0.mcap || b0.mcap > MAKS_MCAP)) continue;
  const tambah = beli.slice(1).filter((e) => e.ts - b0.ts >= 10 * 60e3); // tambah = beli lagi ≥10 mnt setelah beli pertama
  const jualPertama = jual.find((e) => e.ts > b0.ts) ?? null;
  const t = qTok.get(p.chain, p.ca);
  let ath = null; try { ath = t ? JSON.parse(t.gmgn_json || "{}").historyHighestMcap : null; } catch { ath = null; }
  const kaliAth = ath && b0.mcap ? ath / b0.mcap : null;
  let hasil = null, ket = "";
  if (b0.harga) {
    const rel = (e) => (e.harga ? e.harga / b0.harga : null);
    const hargaAkhir = jualPertama?.harga ?? (t?.status === "RUGGED" ? 0 : t?.price_usd ?? null);
    const rAkhir = hargaAkhir !== null && hargaAkhir !== undefined ? hargaAkhir / b0.harga : null;
    const r1 = tambah[0] ? rel(tambah[0]) : null, r2 = tambah[1] ? rel(tambah[1]) : null;
    if (rAkhir !== null) {
      if (r1 !== null && r2 !== null) { hasil = 0.5 * r1 + 0.3 * r2 + 0.2 * rAkhir; ket = "tambah2"; }
      else if (r1 !== null) { hasil = 0.5 * r1 + 0.5 * rAkhir; ket = "tambah1"; }
      else { hasil = rAkhir; ket = jualPertama ? "ikut-jual" : "kini"; }
      hasil *= SLIP;
    }
  }
  const h = perHandle.get(p.handle) ?? { handle: p.handle, token: [] };
  h.token.push({ ticker: p.ticker ?? t?.symbol ?? p.ca.slice(0, 8), chain: p.chain, ca: p.ca, ts0: b0.ts, usd0: b0.usd, mcap0: b0.mcap, nTambah: tambah.length, usdTambah: tambah.reduce((a, e) => a + e.usd, 0),
    jedaTambahMenit: tambah[0] ? (tambah[0].ts - b0.ts) / 60e3 : null, hargaTambah1Rel: tambah[0]?.harga && b0.harga ? tambah[0].harga / b0.harga : null,
    nJual: jual.length, kaliAth, hasil, ket, status: t?.status ?? "?" });
  perHandle.set(p.handle, h);
}

// ---------- per handle ----------
const med = (a) => { const z = a.filter((x) => x !== null && Number.isFinite(x)).sort((x, y) => x - y); return z.length ? z[Math.floor(z.length / 2)] : null; };
const baris = [];
for (const h of perHandle.values()) {
  const n = h.token.length; if (n < MIN_TOKEN) continue;
  const rentangHari = Math.max(1, (Math.max(...h.token.map((t) => t.ts0)) - Math.min(...h.token.map((t) => t.ts0))) / 86400e3 + 1);
  const perHari = n / rentangHari;
  const akum = h.token.filter((t) => t.nTambah >= 1);
  const dinilai = h.token.filter((t) => t.hasil !== null);
  const hasilRata = dinilai.length ? dinilai.reduce((a, t) => a + t.hasil, 0) / dinilai.length : null;
  const tanpaTerbaik = dinilai.length >= 3 ? (dinilai.reduce((a, t) => a + t.hasil, 0) - Math.max(...dinilai.map((t) => t.hasil))) / (dinilai.length - 1) : null;
  baris.push({ handle: h.handle, n, perHari, rasioAkum: akum.length / n, tambahRata: h.token.reduce((a, t) => a + t.nTambah, 0) / n,
    jedaMed: med(h.token.map((t) => t.jedaTambahMenit)), tambahRel: med(h.token.map((t) => t.hargaTambah1Rel)), usdMed: med(h.token.map((t) => t.usd0)),
    mcapMed: med(h.token.map((t) => t.mcap0)), ath2x: h.token.filter((t) => t.kaliAth !== null && t.kaliAth >= 2).length + "/" + h.token.filter((t) => t.kaliAth !== null).length,
    hasilRata, tanpaTerbaik, nDinilai: dinilai.length, menang: dinilai.filter((t) => t.hasil > 1).length, token: h.token });
}
console.log(`handle dengan ≥${MIN_TOKEN} token dalam ${HARI} hari: ${baris.length} (dari ${perHandle.size} handle, ${pos.size} pasangan handle×token)`);
const saring = baris.filter((b) => b.perHari <= MAKS_HARI && b.rasioAkum >= 0.4 && b.nDinilai >= 3);
console.log(`lolos saringan (≤${MAKS_HARI} token/hari, ≥40 % token ditambah, ≥3 token bisa dinilai): ${saring.length}\n`);
const fmt = (b) => `${b.handle.padEnd(18)} ${String(b.n).padStart(3)} tok ${b.perHari.toFixed(1)}/hari | tambah ${(b.rasioAkum * 100).toFixed(0)}% tok, ${b.tambahRata.toFixed(1)}x/tok, jeda med ${b.jedaMed !== null ? Math.round(b.jedaMed) + " mnt" : "?"}, harga tambah#1 ${b.tambahRel ? b.tambahRel.toFixed(2) + "x beli" : "?"} | beli med $${b.usdMed ? Math.round(b.usdMed) : "?"} @ ${b.mcapMed ? Math.round(b.mcapMed / 1000) + "k" : "?"} | ATH>=2x ${b.ath2x} | IKUT: ${b.hasilRata !== null ? b.hasilRata.toFixed(2) : "?"}/$1 (tanpa terbaik ${b.tanpaTerbaik !== null ? b.tanpaTerbaik.toFixed(2) : "?"}), menang ${b.menang}/${b.nDinilai}`;
console.log("Urut hasil IKUT tanpa terbaik:");
saring.sort((x, y) => (y.tanpaTerbaik ?? -9) - (x.tanpaTerbaik ?? -9));
for (const b of saring.slice(0, TOP)) console.log("  " + fmt(b));
console.log("\nDetail 6 teratas (token: beli pertama → tambah → hasil ikut):");
for (const b of saring.slice(0, 6)) {
  console.log(`\n@${b.handle}`);
  for (const t of b.token.sort((x, y) => y.ts0 - x.ts0).slice(0, 8)) console.log(`   ${wib(t.ts0)} ${String(t.ticker).padEnd(10)} ${t.chain.padEnd(9)} beli $${Math.round(t.usd0)} @${t.mcap0 ? Math.round(t.mcap0 / 1000) + "k" : "?"} | tambah ${t.nTambah}x ($${Math.round(t.usdTambah)}${t.jedaTambahMenit !== null ? ", +" + Math.round(t.jedaTambahMenit) + " mnt" : ""}${t.hargaTambah1Rel ? ", " + t.hargaTambah1Rel.toFixed(2) + "x" : ""}) | jual ${t.nJual}x | ATH ${t.kaliAth ? t.kaliAth.toFixed(1) + "x" : "?"} | ikut ${t.hasil !== null ? t.hasil.toFixed(2) + " (" + t.ket + ")" : "?"} ${t.status}`);
}
const semuaDinilai = baris.filter((b) => b.hasilRata !== null);
console.log("\nPembanding: semua handle >=3 token tanpa saringan — hasil IKUT rata: " + (semuaDinilai.reduce((a, b) => a + b.hasilRata, 0) / Math.max(1, semuaDinilai.length)).toFixed(2));
