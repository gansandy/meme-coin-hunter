// KLAN FOMO (11 Sep 2026, ide user): di fomo.family ada CLAN (alliance). Cari token yang dipegang BANYAK anggota satu klan
// tapi BELUM lari — mereka cenderung men-shill token itu bersama-sama.
//
// Sumber (semua sudah ada di DB, tanpa API baru):
//   • sumber_china jenis='alliance' → nama klan + daftar handle anggota (985monitor, cermin fomo.family)
//   • kol_fomo_events + sumber_china jenis='event' → beli/jual per handle per token, dengan mcap saat itu dan
//     payload currentSizeUsd (ukuran posisi saat event) → dipakai menentukan MASIH PEGANG.
//   • tokens → mcap kini & ATH GMGN → menyaring yang SUDAH lari.
//
// Pakai: node src2/alat/klan-fomo.cjs [--jam 168] [--min-anggota 3] [--maks-kali 3] [--maks-mcap 2000000]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const JAM = Number(arg("--jam", 168)), MIN_ANGGOTA = Number(arg("--min-anggota", 3));
const MAKS_KALI = Number(arg("--maks-kali", 3)), MAKS_MCAP = Number(arg("--maks-mcap", 2_000_000));
const now = Date.now(), sejak = now - JAM * 3_600_000;
const norm = (h) => String(h || "").replace(/^@/, "").trim().toLowerCase();

// ---------- 1. klan ----------
const klan = new Map(); // nama → { pnl, anggota:Set<handle> }
const anggotaKe = new Map(); // handle → [nama klan]
for (const r of db.prepare("SELECT handle, json_mentah, pada FROM sumber_china WHERE jenis = 'alliance' ORDER BY pada").all()) {
  let j = {}; try { j = JSON.parse(r.json_mentah || "{}"); } catch {}
  const nama = j.aliansi || "?"; const h = norm(r.handle); if (!h) continue;
  if (!klan.has(nama)) klan.set(nama, { pnl: j.aliansiPnl ?? 0, anggota: new Set() });
  klan.get(nama).anggota.add(h);
  if (!anggotaKe.has(h)) anggotaKe.set(h, []); if (!anggotaKe.get(h).includes(nama)) anggotaKe.get(h).push(nama);
}
console.log(`klan: ${klan.size}, anggota unik: ${anggotaKe.size}`);

// ---------- 2. posisi per (handle, token) ----------
const pos = new Map(); // handle|ca → { chain, ca, ticker, beli, jual, usdBeli, sisaUsd, pertamaTs, mcapPertama, akhirTs }
function catat(handle, chain, ca, ticker, tipe, usd, mcap, ts, sisaUsd) {
  const h = norm(handle); if (!h || !ca || !anggotaKe.has(h)) return;
  const k = h + "|" + String(ca).toLowerCase();
  const p = pos.get(k) ?? { handle: h, chain, ca, ticker, beli: 0, jual: 0, usdBeli: 0, usdJual: 0, sisaUsd: null, pertamaTs: ts, mcapPertama: mcap ?? null, akhirTs: ts };
  if (tipe === "buy") { p.beli++; p.usdBeli += usd || 0; if (ts < p.pertamaTs) { p.pertamaTs = ts; p.mcapPertama = mcap ?? p.mcapPertama; } }
  else if (tipe === "sell") { p.jual++; p.usdJual += usd || 0; }
  if (ts > p.akhirTs) { p.akhirTs = ts; if (sisaUsd !== null && sisaUsd !== undefined) p.sisaUsd = sisaUsd; }
  if (!p.ticker && ticker) p.ticker = ticker;
  pos.set(k, p);
}
let nEv = 0;
for (const r of db.prepare("SELECT handle, type, chain, token_address, ticker, usd_value, mcap_usd, occurred_at, payload_json FROM kol_fomo_events WHERE occurred_at > ?").all(sejak)) {
  let sisa = null; try { const p = JSON.parse(r.payload_json || "{}"); sisa = typeof p.currentSizeUsd === "number" ? p.currentSizeUsd : null; } catch {}
  catat(r.handle, r.chain, r.token_address, r.ticker, r.type, r.usd_value, r.mcap_usd, r.occurred_at, sisa); nEv++;
}
for (const r of db.prepare("SELECT handle, chain, ca, json_mentah, pada FROM sumber_china WHERE jenis = 'event' AND pada > ?").all(sejak)) {
  let j = {}; try { j = JSON.parse(r.json_mentah || "{}"); } catch {}
  const tipe = String(j.sisi || j.side || j.type || "").toLowerCase();
  if (tipe !== "buy" && tipe !== "sell") continue;
  catat(r.handle, r.chain, r.ca, j.ticker, tipe, j.usd ?? j.usdValue, j.marketCap ?? j.mcap, r.pada, typeof j.currentSizeUsd === "number" ? j.currentSizeUsd : null); nEv++;
}
console.log(`event ${JAM} jam: ${nEv}, posisi (anggota klan × token): ${pos.size}`);

// ---------- 3. token per klan ----------
const qTok = db.prepare("SELECT id, symbol, mcap_usd, price_usd, status, gmgn_json, pair_created_at FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1");
const perKlanTok = new Map(); // klan|ca → { klan, chain, ca, ticker, pemegang:[], keluar:[], mcapMasuk:[] }
for (const p of pos.values()) {
  const pegang = p.sisaUsd !== null ? p.sisaUsd > 50 : p.beli > p.jual;
  for (const nama of anggotaKe.get(p.handle) || []) {
    const k = nama + "|" + p.ca.toLowerCase();
    const g = perKlanTok.get(k) ?? { klan: nama, chain: p.chain, ca: p.ca, ticker: p.ticker, pemegang: [], keluar: [], mcapMasuk: [], usdTotal: 0, pertamaTs: p.pertamaTs, akhirTs: p.akhirTs };
    (pegang ? g.pemegang : g.keluar).push(p.handle);
    if (p.mcapPertama) g.mcapMasuk.push(p.mcapPertama);
    g.usdTotal += p.usdBeli; g.pertamaTs = Math.min(g.pertamaTs, p.pertamaTs); g.akhirTs = Math.max(g.akhirTs, p.akhirTs);
    if (!g.ticker && p.ticker) g.ticker = p.ticker;
    perKlanTok.set(k, g);
  }
}
const med = (x) => { const z = [...x].sort((a, b) => a - b); return z.length ? z[Math.floor(z.length / 2)] : NaN; };
const hasil = [];
for (const g of perKlanTok.values()) {
  const kl = klan.get(g.klan); if (!kl) continue;
  const n = g.pemegang.length;
  if (n < MIN_ANGGOTA) continue;
  const t = qTok.get(g.chain, g.ca);
  let ath = null; try { ath = t ? JSON.parse(t.gmgn_json || "{}").historyHighestMcap : null; } catch {}
  const mcapMasuk = med(g.mcapMasuk);
  const mcapKini = t?.mcap_usd ?? null;
  const kali = mcapKini && mcapMasuk ? mcapKini / mcapMasuk : null;     // sudah naik berapa dari harga masuk mereka
  const kaliAth = ath && mcapMasuk ? ath / mcapMasuk : null;
  hasil.push({ ...g, nAnggotaKlan: kl.anggota.size, nPegang: n, nKeluar: g.keluar.length, rasio: n / kl.anggota.size,
    mcapMasuk, mcapKini, kali, kaliAth, status: t?.status ?? null, adaDiDb: !!t, umurJam: t?.pair_created_at ? (now - t.pair_created_at) / 3_600_000 : null });
}
const belumLari = hasil.filter((h) => h.status !== "RUGGED" && (h.kaliAth === null || h.kaliAth <= MAKS_KALI) && (h.mcapKini === null || h.mcapKini <= MAKS_MCAP));
console.log(`\ntoken dipegang ≥${MIN_ANGGOTA} anggota satu klan: ${hasil.length} | BELUM LARI (ATH ≤${MAKS_KALI}× masuk, mcap ≤$${Math.round(MAKS_MCAP / 1e6)}jt): ${belumLari.length}\n`);
console.log("klan | token | chain | pegang/anggota | sudah keluar | mcap masuk med | mcap kini | naik | ATH× | umur jam | modal klan $ | CA | pemegang");
for (const h of belumLari.sort((a, b) => b.rasio - a.rasio || b.nPegang - a.nPegang).slice(0, 25)) {
  console.log(`${h.klan} | ${h.ticker ?? "?"} | ${h.chain} | ${h.nPegang}/${h.nAnggotaKlan} (${(100 * h.rasio).toFixed(0)}%) | ${h.nKeluar} | ${h.mcapMasuk ? Math.round(h.mcapMasuk / 1000) + "k" : "?"} | ${h.mcapKini ? Math.round(h.mcapKini / 1000) + "k" : "?"} | ${h.kali ? h.kali.toFixed(2) + "×" : "?"} | ${h.kaliAth ? h.kaliAth.toFixed(1) + "×" : "?"} | ${h.umurJam ? h.umurJam.toFixed(0) : "?"} | ${Math.round(h.usdTotal)} | ${h.ca} | ${h.pemegang.slice(0, 6).join(", ")}`);
}
console.log("\nSudah lari / dibuang:", hasil.length - belumLari.length);
for (const h of hasil.filter((x) => !belumLari.includes(x)).sort((a, b) => (b.kaliAth ?? 0) - (a.kaliAth ?? 0)).slice(0, 6)) console.log(`  ${h.klan} | ${h.ticker} | ${h.nPegang}/${h.nAnggotaKlan} | masuk ${h.mcapMasuk ? Math.round(h.mcapMasuk / 1000) + "k" : "?"} | ATH ${h.kaliAth ? h.kaliAth.toFixed(1) + "×" : "?"} | ${h.status ?? ""}`);
