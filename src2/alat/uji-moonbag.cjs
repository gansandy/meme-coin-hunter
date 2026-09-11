// UJI ATURAN MOONBAG (11 Sep 2026, pertanyaan user): runner di paper keluar karena trailing — bagaimana kalau
// trailing dilonggarkan / dimatikan, dan bagaimana supaya dapat lebih banyak?
// Replay jalur harga sesudah masuk (mikro_token 1 mnt ∪ token_snapshots 15 mnt) untuk posisi paper varian F4*.
//
// Aturan dasar (sama untuk semua varian): SL −35 % sebelum TP1; TP1 +43 % jual 40 %; lantai +5 % sesudah TP1.
// Yang diuji: porsi TP2 & cara keluar sisa moonbag.
// Pakai: node src2/alat/uji-moonbag.cjs [--hari 14]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HARI = Number(arg("--hari", 14)), now = Date.now(), sejak = now - HARI * 86400e3;
const SL = 0.65, TP1 = 1.43, TP2 = 2.30, LANTAI_TP1 = 1.05, SLIP = 0.93;

const qV = db.prepare("SELECT value FROM kv WHERE key = ?");
const qMikro = db.prepare("SELECT ts, harga h FROM mikro_token WHERE token_id = ? AND ts > ? AND harga > 0 ORDER BY ts");
const qSnap = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
const pos = db.prepare(`SELECT p.id, p.token_id, p.opened_at, p.avg_entry_price e, p.realized_pnl_usd pnl, p.capital_usd cap, t.symbol, t.chain, t.status, t.price_usd
  FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.opened_at > ? AND p.avg_entry_price > 0`).all(sejak);

// varian: [nama, porsiTp2 (dari sisa setelah TP1), trailingPct (null = tahan sampai akhir jalur)]
const VARIAN = [
  ["TP2 50% + trail 35% (sekarang)", 0.5, 35],
  ["TP2 50% + trail 25%", 0.5, 25],
  ["TP2 50% + trail 50%", 0.5, 50],
  ["TP2 50% + trail 65%", 0.5, 65],
  ["TP2 50% + TAHAN (tanpa trailing)", 0.5, null],
  ["TP2 30% + trail 50%", 0.3, 50],
  ["TANPA TP2 (moonbag 60%) + trail 50%", 0, 50],
  ["TANPA TP2 + TAHAN", 0, null],
];
const hasil = VARIAN.map(() => ({ n: 0, total: 0, besar: [] }));
let dinilai = 0;
const detailRunner = [];
for (const p of pos) {
  const v = qV.get("varian_posisi_" + p.id)?.value || "";
  if (!/^F4/.test(v)) continue;
  let jalur = [...qMikro.all(p.token_id, p.opened_at), ...qSnap.all(p.token_id, p.opened_at)].sort((a, b) => a.ts - b.ts);
  if (p.status !== "RUGGED" && p.price_usd > 0) jalur.push({ ts: now, h: p.price_usd });
  if (jalur.length < 4) continue;
  dinilai++;
  const maks = Math.max(...jalur.map((q) => q.h)) / p.e;
  const baris = { sym: p.symbol, chain: p.chain, varian: v, maks, hasil: [] };
  VARIAN.forEach(([nama, porsiTp2, trail], idx) => {
    let sisa = 1, nilai = 0, tp1 = false, tp2 = false, puncak = 0;
    for (const q of jalur) {
      const x = q.h / p.e;
      puncak = Math.max(puncak, x);
      if (!tp1) {
        if (x <= SL) { nilai += sisa * SL * SLIP; sisa = 0; break; }
        if (x >= TP1) { nilai += 0.4 * TP1; sisa = 0.6; tp1 = true; continue; }
        continue;
      }
      if (x <= LANTAI_TP1) { nilai += sisa * LANTAI_TP1 * SLIP; sisa = 0; break; }   // lantai +5 % sesudah TP1
      if (!tp2 && porsiTp2 > 0 && x >= TP2) { const jual = sisa * porsiTp2; nilai += jual * TP2; sisa -= jual; tp2 = true; continue; }
      if (trail !== null && (porsiTp2 === 0 || tp2) && puncak >= TP2 && x <= puncak * (1 - trail / 100)) { nilai += sisa * x * SLIP; sisa = 0; break; }
    }
    if (sisa > 0) nilai += sisa * (jalur[jalur.length - 1].h / p.e) * SLIP;           // jalur habis / tahan
    hasil[idx].n++; hasil[idx].total += nilai;
    if (maks >= 3) hasil[idx].besar.push(nilai);
    baris.hasil.push(nilai);
  });
  if (maks >= 3) detailRunner.push(baris);
}
console.log(`posisi F4* ${HARI} hari dengan jalur harga: ${dinilai} | di antaranya maks ≥3×: ${detailRunner.length}\n`);
console.log("varian moonbag | hasil per $1 (semua) | total vs sekarang | hasil per $1 (hanya runner ≥3×)");
const dasar = hasil[0].total / hasil[0].n;
VARIAN.forEach(([nama], i) => {
  const r = hasil[i].total / hasil[i].n;
  const rb = hasil[i].besar.length ? hasil[i].besar.reduce((a, b) => a + b, 0) / hasil[i].besar.length : NaN;
  console.log(`${nama.padEnd(38)} | ${r.toFixed(3)} | ${((r / dasar - 1) * 100).toFixed(1)}% | ${isNaN(rb) ? "-" : rb.toFixed(2)}`);
});
console.log("\nRunner (maks ≥3×) satu per satu — hasil per $1 tiap varian:");
console.log("token | maks | " + VARIAN.map(([n]) => n.replace(/ \(.*/, "").replace("TP2 50% + ", "").replace("TANPA TP2 ", "noTP2 ")).join(" | "));
for (const d of detailRunner.sort((a, b) => b.maks - a.maks).slice(0, 18)) {
  console.log(`${d.sym} ${d.chain} | ${d.maks.toFixed(1)}× | ` + d.hasil.map((x) => x.toFixed(2)).join(" | "));
}
