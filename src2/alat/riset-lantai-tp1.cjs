// Drawdown SETELAH TP1 pada posisi F4 (data on-chain riset-f4-tp-F4.json): di mana lantai sebaiknya dipasang —
// setelah TP1 atau TP2 — tanpa membunuh moonbag (turun dulu lalu naik kencang). Hanya membaca file.
//   cd /opt/memehunter && node src2/alat/riset-lantai-tp1.cjs
const fs = require("fs");
const j = JSON.parse(fs.readFileSync("data/riset-f4-tp-F4.json", "utf8"));
const hasil = j.hasil.filter((h) => Array.isArray(h.closes) && h.closes.length > 3);
const TP1 = 1.43, TP2 = 2.3, TRAIL = 0.35, MODAL = 21.43;
function sim(entry, closes, o) {
  // o: { lantaiTp1: kelipatan entry | null, lantaiTp2: kelipatan | null, trailSetelahTp1: bool }
  let qty = 1, kas = 0, tp = 0, puncak = entry, trail = false;
  const jual = (q, harga) => { kas += q * harga * 0.98; qty -= q; };
  for (const c of closes) {
    const p = c.c;
    if (tp >= 1 && o.lantaiTp1 !== null && qty > 1e-9 && p <= entry * o.lantaiTp1) { jual(qty, p); return { pnl: kas / entry - 1, alasan: "lantai TP1" }; }
    if (tp >= 2 && o.lantaiTp2 !== null && qty > 1e-9 && p <= entry * o.lantaiTp2) { jual(qty, p); return { pnl: kas / entry - 1, alasan: "lantai TP2" }; }
    if (tp === 0 && p >= entry * TP1) { jual(0.4, entry * TP1); tp = 1; if (o.trailSetelahTp1) trail = true; }
    if (tp === 1 && p >= entry * TP2) { jual(qty * 0.5, entry * TP2); tp = 2; trail = true; }
    if (p > puncak) puncak = p;
    if (trail && qty > 1e-9) { const t = Math.max(puncak * (1 - TRAIL), entry * 1.12); if (p <= t) { jual(qty, Math.min(t, p)); return { pnl: kas / entry - 1, alasan: "trailing" }; } }
    if (qty <= 1e-9) return { pnl: kas / entry - 1, alasan: "TP selesai" };
  }
  if (qty > 1e-9) kas += qty * closes[closes.length - 1].c;
  return { pnl: kas / entry - 1, alasan: "time stop" };
}
const ATURAN = [
  ["Live sekarang: tanpa SL, trailing hanya setelah TP2", { lantaiTp1: null, lantaiTp2: null, trailSetelahTp1: false }],
  ["Lantai setelah TP1 di +12% (seperti paper)", { lantaiTp1: 1.12, lantaiTp2: null, trailSetelahTp1: false }],
  ["Lantai setelah TP1 di 0% (breakeven)", { lantaiTp1: 1.0, lantaiTp2: null, trailSetelahTp1: false }],
  ["Lantai setelah TP1 di −15%", { lantaiTp1: 0.85, lantaiTp2: null, trailSetelahTp1: false }],
  ["Lantai setelah TP1 di −30%", { lantaiTp1: 0.7, lantaiTp2: null, trailSetelahTp1: false }],
  ["Lantai hanya setelah TP2 di +12% (aturan BSC sekarang)", { lantaiTp1: null, lantaiTp2: 1.12, trailSetelahTp1: false }],
  ["Trailing 35% langsung setelah TP1", { lantaiTp1: null, lantaiTp2: null, trailSetelahTp1: true }],
];
console.log(`posisi F4 (Robinhood, on-chain): ${hasil.length}`);
const stat = { tp1: 0, tp2: 0 };
const dd = []; const moon = { dibawah12: 0, dibawah0: 0, dibawah15: 0, dibawah30: 0 };
for (const h of hasil) {
  const entry = h.p0 * 1.02; const cs = h.closes;
  const i1 = cs.findIndex((c) => c.c >= entry * TP1); if (i1 < 0) continue; stat.tp1++;
  const sesudah = cs.slice(i1 + 1); if (!sesudah.length) continue;
  const minSesudah = Math.min(...sesudah.map((c) => c.c)) / entry;
  const i2 = sesudah.findIndex((c) => c.c >= entry * TP2);
  const capaiTp2 = i2 >= 0; if (capaiTp2) stat.tp2++;
  const minSebelumTp2 = capaiTp2 ? Math.min(...sesudah.slice(0, i2 + 1).map((c) => c.c)) / entry : null;
  dd.push({ sym: h.symbol, minSesudah, capaiTp2, minSebelumTp2 });
  if (capaiTp2) { if (minSebelumTp2 <= 1.12) moon.dibawah12++; if (minSebelumTp2 <= 1.0) moon.dibawah0++; if (minSebelumTp2 <= 0.85) moon.dibawah15++; if (minSebelumTp2 <= 0.7) moon.dibawah30++; }
}
console.log(`kena TP1: ${stat.tp1} | lanjut ke TP2: ${stat.tp2}`);
console.log(`Moonbag (capai TP2) yang SEBELUM TP2 sempat turun ke: ≤+12%: ${moon.dibawah12} | ≤0%: ${moon.dibawah0} | ≤−15%: ${moon.dibawah15} | ≤−30%: ${moon.dibawah30}`);
const tanpaTp2 = dd.filter((d) => !d.capaiTp2);
const bins = [[1.12, Infinity, "tetap > +12%"], [1.0, 1.12, "0…+12%"], [0.85, 1.0, "−15…0%"], [0.7, 0.85, "−30…−15%"], [0, 0.7, "< −30%"]];
console.log("Posisi kena TP1 tapi TIDAK sampai TP2: titik terendah sesudah TP1 (relatif entry):");
for (const [a, b, n] of bins) console.log(`  ${n.padEnd(14)} ${tanpaTp2.filter((d) => d.minSesudah >= a && d.minSesudah < b).length}`);
console.log("\nHasil aturan (total pada $21.43/posisi, semua posisi):");
for (const [nama, o] of ATURAN) {
  const r = hasil.map((h) => sim(h.p0 * 1.02, h.closes, o));
  const tot = r.reduce((s, x) => s + x.pnl, 0) * MODAL;
  const alasan = {}; for (const x of r) alasan[x.alasan] = (alasan[x.alasan] || 0) + 1;
  console.log(`  ${nama.padEnd(52)} total $${tot.toFixed(0).padStart(5)} | menang ${r.filter((x) => x.pnl > 0).length}/${r.length} | ${JSON.stringify(alasan)}`);
}
console.log("\nMoonbag yang sempat turun dalam sebelum TP2:", dd.filter((d) => d.capaiTp2 && d.minSebelumTp2 <= 1.12).map((d) => `${d.sym} (terendah ${((d.minSebelumTp2 - 1) * 100).toFixed(0)}%)`).join(", ") || "-");
