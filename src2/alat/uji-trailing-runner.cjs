// UJI TRAILING MOONBAG KHUSUS RUNNER (11 Sep 2026 malam, keluhan user: "trailing 35% di live selalu kena kemudian terbang").
// Aturan tetap: SL −50 %, TP1 +80 % jual 50 %, lantai impas. Yang diuji: persen trailing × kapan trailing mulai.
// Metrik tambahan: berapa sering keluar trailing lalu harga naik ≥1,5× di atas harga keluar ("terbang sesudah keluar"),
// dan berapa kali lipat rata-rata yang terlewat. Pakai: node src2/alat/uji-trailing-runner.cjs [--hari 14] [--min-jam 0]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HARI = Number(arg("--hari", 14)), JAM_MIN = Number(arg("--min-jam", 0));
const now = Date.now(), sejak = now - HARI * 86400e3, SLIP = 0.93, SL = 0.5, TP1 = 1.8, PORSI = 0.5, LANTAI = 1.0;
const qV = db.prepare("SELECT value FROM kv WHERE key = ?");
const qMikro = db.prepare("SELECT ts, harga h FROM mikro_token WHERE token_id = ? AND ts > ? AND harga > 0 ORDER BY ts");
const qSnap = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
const pos = db.prepare(`SELECT p.id, p.token_id, p.opened_at, p.avg_entry_price e, t.symbol, t.chain, t.status, t.price_usd
  FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.opened_at > ? AND p.avg_entry_price > 0 ORDER BY p.opened_at`).all(sejak);
const kasus = [];
for (const p of pos) {
  const v = qV.get("varian_posisi_" + p.id)?.value || ""; if (!/^F4/.test(v)) continue;
  const jalur = [...qMikro.all(p.token_id, p.opened_at), ...qSnap.all(p.token_id, p.opened_at)].sort((a, b) => a.ts - b.ts);
  if (p.status !== "RUGGED" && p.price_usd > 0) jalur.push({ ts: now, h: p.price_usd });
  if (jalur.length < 4 || (jalur[jalur.length - 1].ts - jalur[0].ts) / 3.6e6 < JAM_MIN) continue;
  const x = jalur.map((q) => q.h / p.e);
  kasus.push({ x, sym: p.symbol, chain: p.chain, maks: Math.max(...x) });
}
function sim(x, trail, mulai) {
  let sisa = 1, nilai = 0, tp1 = false, puncak = 0;
  for (let i = 0; i < x.length; i++) {
    const r = x[i]; if (r > puncak) puncak = r;
    if (!tp1) { if (r <= SL) return { nilai: nilai + sisa * SL * SLIP, ket: "SL" }; if (r >= TP1) { nilai += PORSI * TP1; sisa = 1 - PORSI; tp1 = true; puncak = r; } continue; }
    if (r <= LANTAI) return { nilai: nilai + sisa * LANTAI * SLIP, ket: "lantai" };
    if (trail > 0 && puncak >= mulai && r <= puncak * (1 - trail / 100)) {
      const sesudah = Math.max(...x.slice(i)) / r;
      return { nilai: nilai + sisa * r * SLIP, ket: "trail", sesudah, keluarDi: r };
    }
  }
  return { nilai: nilai + sisa * x[x.length - 1] * SLIP, ket: tp1 ? "akhir" : "akhir-tanpaTP1" };
}
const TRAIL = [25, 35, 50, 65, 0], MULAI = [0, 2, 3, 5];
console.log(`posisi F4* ${HARI} hari: ${kasus.length} (maks ≥3×: ${kasus.filter((k) => k.maks >= 3).length}, ≥10×: ${kasus.filter((k) => k.maks >= 10).length}); SL −50, TP1 +80 jual 50, lantai impas`);
console.log("trailing | mulai | per $1 semua | tanpa 3 terbaik | runner ≥3× | runner ≥10× | keluar trailing: n | terbang ≥1,5× sesudah keluar | rata-rata lipat terlewat");
for (const trail of TRAIL) for (const mulai of (trail ? MULAI : [0])) {
  const r = kasus.map((k) => ({ k, s: sim(k.x, trail, mulai) }));
  const semua = r.map((z) => z.s.nilai), urut = [...semua].sort((a, b) => a - b);
  const m = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
  const tanpa3 = (semua.reduce((a, b) => a + b, 0) - urut.slice(-3).reduce((a, b) => a + b, 0)) / Math.max(1, semua.length - 3);
  const r3 = r.filter((z) => z.k.maks >= 3).map((z) => z.s.nilai), r10 = r.filter((z) => z.k.maks >= 10).map((z) => z.s.nilai);
  const tr = r.filter((z) => z.s.ket === "trail"); const terbang = tr.filter((z) => z.s.sesudah >= 1.5);
  console.log(`${(trail ? "trail " + trail + "%" : "tahan").padEnd(9)} | ${(mulai ? "dari " + mulai + "×" : "segera").padEnd(7)} | ${m(semua).toFixed(3)} | ${tanpa3.toFixed(3)} | ${m(r3).toFixed(2)} | ${m(r10).toFixed(2)} | ${String(tr.length).padStart(3)} | ${terbang.length} (${tr.length ? (100 * terbang.length / tr.length).toFixed(0) : 0}%) | ${tr.length ? m(tr.map((z) => z.s.sesudah)).toFixed(2) + "×" : "-"}`);
}
console.log("\nRunner ≥10×: hasil per $1 tiap aturan (kolom: trail25 | trail35 | trail50 | trail65 | tahan; semua 'segera') dan versi dari 3×:");
for (const k of kasus.filter((z) => z.maks >= 10).sort((a, b) => b.maks - a.maks)) {
  const a = [25, 35, 50, 65, 0].map((t) => sim(k.x, t, 0).nilai.toFixed(2)).join(" | ");
  const b = [25, 35, 50, 65].map((t) => sim(k.x, t, 3).nilai.toFixed(2)).join(" | ");
  console.log(`${k.sym} ${k.chain} ${k.maks.toFixed(0)}× : ${a}  ‖ dari3×: ${b}`);
}
