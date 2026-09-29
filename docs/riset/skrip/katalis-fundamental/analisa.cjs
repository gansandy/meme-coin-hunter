const fs = require("fs");
const d = JSON.parse(fs.readFileSync(__dirname + "/fitur.json", "utf8")).filter((o) => o.status === "tutup" && o.modal > 0);
const x = (o) => o.hasil / o.modal;
const wib = (t) => new Date(t + 7 * 3600e3).toISOString().slice(5, 16);
console.log("n tutup", d.length);
// pemenang teratas: tampilkan fitur mentah
const urut = [...d].sort((a, b) => x(b) - x(a));
console.log("\n== 12 teratas ==");
for (const o of urut.slice(0, 12)) console.log(x(o).toFixed(1) + "x", wib(o.masuk), o.tok?.simbol, "| tokoh", o.kl?.tokoh, "| n", o.kl?.n, "| kunci", o.kl?.kunci, "| mc", Math.round(o.tok?.mc || 0), "| h0", o.tok?.h0, "| tw", (o.tok?.tw || o.np?.twitter || "").slice(0, 40), "| web", !!o.np?.website, "| lp", o.tok?.lp, "| dev", o.np?.dev_hold, "| ren", o.np?.renowned, "| sm", o.np?.smart, "| twc", o.np?.tw_token_count);
console.log("\n== 8 contoh rugi ==");
for (const o of urut.slice(-8)) console.log(x(o).toFixed(2) + "x", wib(o.masuk), o.tok?.simbol, "| tokoh", o.kl?.tokoh, "| n", o.kl?.n, "| kunci", o.kl?.kunci, "| mc", Math.round(o.tok?.mc || 0), "| h0", o.tok?.h0, "| tw", (o.tok?.tw || o.np?.twitter || "").slice(0, 40), "| web", !!o.np?.website, "| lp", o.tok?.lp);
// kelompok per fitur
function grup(nama, f) {
  const m = new Map();
  for (const o of d) { const k = String(f(o)); if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
  console.log(`\n== ${nama} ==`);
  for (const [k, v] of [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 12)) {
    const tot = v.reduce((s, o) => s + o.hasil - o.modal, 0);
    const tanpa = tot - Math.max(...v.map((o) => o.hasil - o.modal));
    const hit2 = v.filter((o) => (o.puncak_x || 0) >= 2).length;
    const med = v.map(x).sort((a, b) => a - b)[Math.floor(v.length / 2)];
    console.log(`${k.padEnd(28)} n ${String(v.length).padStart(3)} · pnl $${tot.toFixed(0).padStart(6)} · tanpa terbesar $${tanpa.toFixed(0).padStart(5)} · median ${med.toFixed(2)}x · puncak≥2x ${hit2} (${Math.round(100 * hit2 / v.length)}%)`);
  }
}
grup("tokoh", (o) => o.kl?.tokoh || "-");
grup("ukuran klaster", (o) => { const n = o.kl?.n || 0; return n >= 10 ? "≥10" : n >= 5 ? "5-9" : n >= 3 ? "3-4" : String(n); });
grup("punya twitter token", (o) => !!(o.tok?.tw || o.np?.twitter));
grup("twitter = status (tweet) vs akun", (o) => { const t = o.tok?.tw || o.np?.twitter || ""; return !t ? "tanpa" : /status\//.test(t) ? "tautan tweet" : /\/i\/communities|community/.test(t) ? "komunitas" : "akun"; });
grup("website", (o) => !!o.np?.website);
grup("launchpad", (o) => o.tok?.lp || "-");
grup("mc saat deteksi", (o) => { const m = o.tok?.mc || 0; return m < 5e3 ? "<5k" : m < 10e3 ? "5-10k" : m < 30e3 ? "10-30k" : m < 100e3 ? "30-100k" : "≥100k"; });
grup("holder awal", (o) => { const h = o.tok?.h0 || 0; return h < 20 ? "<20" : h < 50 ? "20-49" : h < 150 ? "50-149" : "≥150"; });
grup("renowned (KOL terkenal pegang)", (o) => { const r = o.np?.renowned; return r == null ? "?" : r >= 3 ? "≥3" : String(r); });
grup("smart money", (o) => { const r = o.np?.smart; return r == null ? "?" : r >= 3 ? "≥3" : String(r); });
grup("tw_token_count (dev pakai X berulang)", (o) => { const r = o.np?.tw_token_count; return r == null ? "?" : r >= 5 ? "≥5" : String(r); });
grup("dev hold", (o) => { const r = o.np?.dev_hold; return r == null ? "?" : r > 0.05 ? ">5%" : r > 0 ? "0-5%" : "0"; });
grup("hari", (o) => wib(o.masuk).slice(0, 5));
grup("riset X", (o) => o.x ? (o.x.status || "ada") : "tanpa");
