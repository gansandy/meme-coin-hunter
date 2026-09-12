// UJI GRID EXIT LENGKAP (11 Sep 2026, user: "hitung semua.. SL berapa terbaik dan bagaimana agar dapat profit maksimal di moonbag").
// Replay jalur harga (mikro_token 1 mnt ∪ token_snapshots 15 mnt) posisi paper F4* dan uji kombinasi:
//   SL sebelum TP1 × TP1 (level, porsi) × trailing moonbag (pct, mulai aktif) × lantai sesudah TP1.
// Metrik: hasil per $1 (rata-rata), median, win rate, tanpa 3 terbaik (ketahanan), drawdown urut waktu, paruh awal vs akhir.
// Pakai: node src2/alat/uji-exit-grid.cjs [--hari 14] [--top 25] [--chain bsc|robinhood]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HARI = Number(arg("--hari", 14)), TOP = Number(arg("--top", 25)), CHAIN = arg("--chain", null), JAM_MIN = Number(arg("--min-jam", 0));
const now = Date.now(), sejak = now - HARI * 86400e3, SLIP = 0.93;

const qV = db.prepare("SELECT value FROM kv WHERE key = ?");
const qMikro = db.prepare("SELECT ts, harga h FROM mikro_token WHERE token_id = ? AND ts > ? AND harga > 0 ORDER BY ts");
const qSnap = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
const pos = db.prepare(`SELECT p.id, p.token_id, p.opened_at, p.avg_entry_price e, t.symbol, t.chain, t.status, t.price_usd
  FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.opened_at > ? AND p.avg_entry_price > 0 ORDER BY p.opened_at`).all(sejak);

const kasus = [];
for (const p of pos) {
  const v = qV.get("varian_posisi_" + p.id)?.value || "";
  if (!/^F4/.test(v)) continue;
  if (CHAIN && p.chain !== CHAIN) continue;
  const jalur = [...qMikro.all(p.token_id, p.opened_at), ...qSnap.all(p.token_id, p.opened_at)].sort((a, b) => a.ts - b.ts);
  if (p.status !== "RUGGED" && p.price_usd > 0) jalur.push({ ts: now, h: p.price_usd });
  if (jalur.length < 4) continue;
  // rasio harga terhadap harga masuk, dedup titik berurutan yang sama
  const spanJam = (jalur[jalur.length - 1].ts - jalur[0].ts) / 3.6e6;
  if (spanJam < JAM_MIN) continue;
  const x = []; for (const q of jalur) { const r = q.h / p.e; if (x.length === 0 || Math.abs(x[x.length - 1] - r) > 1e-9) x.push(r); }
  kasus.push({ x, sym: p.symbol, chain: p.chain, buka: p.opened_at, maks: Math.max(...x), spanJam });
}
const nBesar = kasus.filter((k) => k.maks >= 3).length;
const spans = kasus.map((k) => k.spanJam).sort((a, b) => a - b);
console.log(`jalur: median ${spans[Math.floor(spans.length / 2)]?.toFixed(1)} jam, ≥6 jam ${spans.filter((s) => s >= 6).length}, ≥24 jam ${spans.filter((s) => s >= 24).length}${JAM_MIN ? ` (saringan ≥${JAM_MIN} jam)` : ""}`);
console.log(`posisi F4*${CHAIN ? " " + CHAIN : ""} ${HARI} hari dengan jalur: ${kasus.length} (maks ≥3×: ${nBesar}, ≥10×: ${kasus.filter((k) => k.maks >= 10).length}); slippage keluar 7%`);

// simulasi satu kombinasi → hasil per $1
function sim(x, c) {
  const { sl, tp1, porsi, trail, mulai, lantai } = c;
  let sisa = 1, nilai = 0, tp1Kena = false, puncak = 0;
  for (const r of x) {
    if (r > puncak) puncak = r;
    if (!tp1Kena) {
      if (sl > 0 && r <= sl) return nilai + sisa * sl * SLIP;
      if (r >= tp1) { nilai += porsi * tp1; sisa = 1 - porsi; tp1Kena = true; puncak = r; }
      continue;
    }
    if (lantai > 0 && r <= lantai) return nilai + sisa * lantai * SLIP;
    if (trail > 0 && puncak >= mulai && r <= puncak * (1 - trail / 100)) return nilai + sisa * r * SLIP;
  }
  return nilai + sisa * x[x.length - 1] * SLIP;
}

const SL = [["SL-20", 0.80], ["SL-25", 0.75], ["SL-30", 0.70], ["SL-35", 0.65], ["SL-40", 0.60], ["SL-50", 0.50], ["SL-60", 0.40], ["tanpaSL", 0]];
const TP1 = [["TP1+30", 1.30], ["TP1+43", 1.43], ["TP1+60", 1.60], ["TP1+80", 1.80], ["TP1+100", 2.00], ["TP1+130", 2.30], ["TP1+160", 2.60]];
const PORSI = [["jual30", 0.3], ["jual40", 0.4], ["jual50", 0.5], ["jual60", 0.6]];
const TRAIL = [["trail25", 25], ["trail35", 35], ["trail50", 50], ["trail65", 65], ["tahan", 0]];
const MULAI = [["segera", 0], ["dari2x", 2], ["dari3x", 3]];
const LANTAI = [["impas", 1.0], ["lantai-20", 0.8], ["tanpaLantai", 0]];

const hasil = [];
const tengah = kasus.length ? kasus[Math.floor(kasus.length / 2)].buka : 0;
for (const [nsl, sl] of SL) for (const [ntp, tp1] of TP1) for (const [np, porsi] of PORSI) for (const [ntr, trail] of TRAIL) for (const [nm, mulai] of MULAI) for (const [nl, lantai] of LANTAI) {
  if (trail === 0 && mulai > 0) continue;              // "tahan" tidak butuh mulai
  const c = { sl, tp1, porsi, trail, mulai, lantai };
  const r = kasus.map((k) => sim(k.x, c));
  const n = r.length, tot = r.reduce((a, b) => a + b, 0);
  const urut = [...r].sort((a, b) => a - b);
  const tanpa3 = (tot - urut.slice(-3).reduce((a, b) => a + b, 0)) / Math.max(1, n - 3);
  const menang = r.filter((v) => v > 1).length / n;
  let eq = 0, puncakEq = 0, dd = 0; for (const v of r) { eq += v - 1; if (eq > puncakEq) puncakEq = eq; if (puncakEq - eq > dd) dd = puncakEq - eq; }
  let a = 0, na = 0, b = 0, nb = 0; kasus.forEach((k, i) => { if (k.buka < tengah) { a += r[i]; na++; } else { b += r[i]; nb++; } });
  const rugiMaks = urut[0];
  hasil.push({ nama: `${nsl} ${ntp} ${np} ${ntr}${trail ? " " + nm : ""} ${nl}`, rata: tot / n, median: urut[Math.floor(n / 2)], tanpa3, menang, dd, awal: a / Math.max(1, na), akhir: b / Math.max(1, nb), rugiMaks });
}
const PILIH = ["SL-35 TP1+43 jual40 trail35 dari2x impas", "SL-35 TP1+43 jual40 trail50 dari2x impas", "SL-50 TP1+80 jual50 trail50 segera impas", "SL-50 TP1+80 jual50 trail35 segera impas", "SL-40 TP1+60 jual50 trail50 segera impas", "SL-35 TP1+60 jual50 trail50 segera impas", "SL-50 TP1+60 jual50 trail50 segera impas", "SL-40 TP1+80 jual50 trail50 segera impas", "SL-35 TP1+80 jual50 trail50 segera impas"];
const skrg = hasil.find((h) => h.nama === "SL-35 TP1+43 jual40 trail50 dari2x impas");
const lama = hasil.find((h) => h.nama === "SL-35 TP1+43 jual40 trail35 dari2x impas");
const fmt = (h) => `${h.nama.padEnd(48)} ${h.rata.toFixed(3)}  ${h.tanpa3.toFixed(3)}  ${h.median.toFixed(2)}  ${(h.menang * 100).toFixed(0)}%  ${h.dd.toFixed(1)}  ${h.awal.toFixed(2)}/${h.akhir.toFixed(2)}  ${h.rugiMaks.toFixed(2)}`;
console.log(`\nkombinasi diuji: ${hasil.length}. Kolom: rata per $1 | tanpa 3 terbaik | median | win | drawdown ($ per $1/posisi, urut waktu) | paruh awal/akhir | rugi terburuk`);
console.log("SEKARANG : " + (skrg ? fmt(skrg) : "-"));
console.log("kemarin  : " + (lama ? fmt(lama) : "-"));
console.log("\nPERBANDINGAN ATURAN (lama vs baru vs tengah):");
for (const nm of PILIH) { const h = hasil.find((x) => x.nama === nm); if (h) console.log("  " + fmt(h)); }
console.log(`\n${TOP} terbaik menurut RATA-RATA:`);
for (const h of [...hasil].sort((a, b) => b.rata - a.rata).slice(0, TOP)) console.log("  " + fmt(h));
console.log(`\n${TOP} terbaik menurut TANPA 3 TERBAIK (lebih tahan banting):`);
for (const h of [...hasil].sort((a, b) => b.tanpa3 - a.tanpa3).slice(0, TOP)) console.log("  " + fmt(h));
// pengaruh tiap faktor sendiri-sendiri (rata-rata atas semua kombinasi lain)
const faktor = [["SL", SL], ["TP1", TP1], ["porsi", PORSI], ["trailing", TRAIL], ["mulai", MULAI], ["lantai", LANTAI]];
console.log("\nPengaruh tiap faktor (rata-rata semua kombinasi yang memuatnya; kolom: rata | tanpa3 | win):");
for (const [judul, opsi] of faktor) {
  const baris = opsi.map(([n]) => { const sub = hasil.filter((h) => h.nama.split(" ").includes(n)); if (!sub.length) return null;
    const m = (f) => sub.reduce((a, h) => a + h[f], 0) / sub.length; return `${n}=${m("rata").toFixed(3)}/${m("tanpa3").toFixed(3)}/${(m("menang") * 100).toFixed(0)}%`; }).filter(Boolean);
  console.log(`  ${judul.padEnd(9)} ${baris.join("  ")}`);
}
// terbaik dengan syarat praktis: SL ada (live tanpa SL merugikan), lantai impas atau tanpa
console.log("\nTerbaik per pilihan SL (kombinasi lain bebas), menurut tanpa-3-terbaik:");
for (const [nsl] of SL) { const h = hasil.filter((x) => x.nama.startsWith(nsl + " ")).sort((a, b) => b.tanpa3 - a.tanpa3)[0]; if (h) console.log("  " + fmt(h)); }

// kandidat praktis: SL ada (30/35/50), lantai impas, trailing 35/50 — yang bisa dipasang di paper & live tanpa mengubah watak F4
console.log("\nKANDIDAT PRAKTIS (SL 30/35/50, lantai impas, trail 35/50), urut tanpa-3-terbaik:");
const praktis = hasil.filter((h) => /^SL-(30|35|40|50|60) /.test(h.nama) && / impas$/.test(h.nama) && / trail(35|50) /.test(h.nama));
for (const h of praktis.sort((a, b) => b.tanpa3 - a.tanpa3).slice(0, 14)) console.log("  " + fmt(h));
