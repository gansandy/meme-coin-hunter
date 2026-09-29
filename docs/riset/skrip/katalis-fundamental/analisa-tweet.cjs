const fs = require("fs");
const dir = __dirname;
const d = JSON.parse(fs.readFileSync(dir + "/fitur.json", "utf8")).filter((o) => o.status === "tutup" && o.modal > 0);
const tw = JSON.parse(fs.readFileSync(dir + "/tweet.json", "utf8"));
const x = (o) => o.hasil / o.modal;
for (const o of d) {
  const t = o.tok?.tw || o.np?.twitter || "";
  const m = t.match(/status\/(\d+)/);
  o.tw = m && tw[m[1]] && !tw[m[1]].gagal ? tw[m[1]] : null;
  if (o.tw) o.umurJam = (o.masuk - o.tw.t) / 3600e3;
}
function grup(nama, f, sub = d) {
  const m = new Map();
  for (const o of sub) { const k = String(f(o)); if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
  console.log(`\n== ${nama} ==`);
  for (const [k, v] of [...m].sort((a, b) => a[0].localeCompare(b[0]))) {
    const tot = v.reduce((s, o) => s + o.hasil - o.modal, 0);
    const tanpa = tot - Math.max(...v.map((o) => o.hasil - o.modal));
    const hit2 = v.filter((o) => (o.puncak_x || 0) >= 2).length, hit3 = v.filter((o) => (o.puncak_x || 0) >= 3).length;
    const med = v.map(x).sort((a, b) => a - b)[Math.floor(v.length / 2)];
    console.log(`${k.padEnd(22)} n ${String(v.length).padStart(3)} · pnl $${tot.toFixed(0).padStart(6)} · tanpa terbesar $${tanpa.toFixed(0).padStart(5)} (${(tanpa / (v.length - 1 || 1) / 5 * 100).toFixed(0)}%/pos) · median ${med.toFixed(2)}x · ≥2x ${Math.round(100 * hit2 / v.length)}% · ≥3x ${Math.round(100 * hit3 / v.length)}%`);
  }
}
const kel = (f) => f == null ? "?" : f >= 1e6 ? "5: ≥1jt" : f >= 1e5 ? "4: 100k-1jt" : f >= 1e4 ? "3: 10k-100k" : f >= 1e3 ? "2: 1k-10k" : "1: <1k";
grup("follower penulis tweet", (o) => o.tw ? kel(o.tw.f) : "0: tanpa data");
grup("umur tweet saat masuk", (o) => o.umurJam == null ? "?" : o.umurJam < 0 ? "0: negatif" : o.umurJam < 1 ? "1: <1j" : o.umurJam < 6 ? "2: 1-6j" : o.umurJam < 48 ? "3: 6-48j" : "4: >2 hari (tweet lama)");
grup("centang", (o) => o.tw ? String(o.tw.ver) : "?");
grup("view tweet (kini)", (o) => !o.tw ? "?" : o.tw.v >= 1e6 ? "4: ≥1jt" : o.tw.v >= 1e5 ? "3: 100k-1jt" : o.tw.v >= 1e4 ? "2: 10k-100k" : "1: <10k");
const segar = d.filter((o) => o.tw && o.umurJam != null && o.umurJam >= 0 && o.umurJam < 6);
grup("tweet SEGAR (<6j) × follower", (o) => kel(o.tw.f), segar);
const besar = d.filter((o) => o.tw && o.tw.f >= 1e5);
grup("follower ≥100k × mc saat deteksi", (o) => { const m = o.tok?.mc || 0; return m < 10e3 ? "1: <10k" : m < 30e3 ? "2: 10-30k" : "3: ≥30k"; }, besar);
console.log("\n== semua posisi follower ≥100k ==");
for (const o of besar.sort((a, b) => x(b) - x(a))) console.log(x(o).toFixed(2) + "x", "puncak " + (o.puncak_x || 0).toFixed(1), o.tok?.simbol, "@" + o.tw.h, Math.round(o.tw.f / 1e3) + "k", "umur " + (o.umurJam ?? 0).toFixed(1) + "j", "mc " + Math.round((o.tok?.mc || 0) / 1e3) + "k", "|", o.tw.teks.replace(/\s+/g, " ").slice(0, 70));
