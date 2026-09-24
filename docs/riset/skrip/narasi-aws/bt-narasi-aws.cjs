// NARASI JALAN → ape call awsnum. Nama dari teks pesan awsnum. Syarat narasi hanya dari data SEBELUM call. Masuk = harga call.
const D = require("better-sqlite3");
const db = new D("data/hunter.db", { readonly: true });
const BIAYA = 0.03, J6 = 6 * 3600e3;
const pdt = (p) => (p == null ? null : p < 1e12 ? p * 1000 : p);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const STOP = new Set("the of and a to in on for is it my this that coin token sol solana pump fun official by with just you your we our not no its are was be at as or new first".split(" "));
const kata = (s) => [...new Set(String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
// pesan awsnum → ca, nama, simbol, dev
const pesan = new Map();
for (const m of db.prepare("select pada,teks from dm_pantau where dari like 'awsnum%' and teks like '🎯%' order by id").all()) {
  const t = m.teks;
  const nama = (t.match(/^🎯 [^\n]*·[^\n]*· ([^\n]+)/u) || [])[1] || "";
  const sim = (t.match(/\n\$([^\s·]+)/) || [])[1] || "";
  const ca = (t.match(/📋 CA\n([1-9A-HJ-NP-Za-km-z]{32,44})/u) || [])[1];
  const dev = Number((t.match(/Dev made\s+(\d+)/) || [])[1] ?? NaN);
  if (ca && !pesan.has(ca)) pesan.set(ca, { t: pdt(m.pada), nama, sim, dev });
}
console.log("pesan awsnum ber-CA:", pesan.size);
// sumber nama lain (sebelum call): radar katalis_token & kol_alert
const lain = [];
for (const r of db.prepare("select ca,simbol,coalesce(pertama_terlihat,lahir) t from katalis_token").all()) lain.push({ ca: r.ca, t: pdt(r.t), s: norm(r.simbol), w: kata(r.simbol), src: "radar" });
for (const r of db.prepare("select ca,symbol,nama,pada from kol_alert where arah='beli' and chain='solana'").all()) lain.push({ ca: r.ca, t: pdt(r.pada), s: norm(r.symbol), w: kata(r.symbol + " " + r.nama), src: "kol" });
for (const [ca, p] of pesan) lain.push({ ca, t: p.t, s: norm(p.sim), w: kata(p.sim + " " + p.nama), n: norm(p.nama), src: "aws" });
lain.sort((a, b) => a.t - b.t);
const kk = db.prepare("select kunci,terdeteksi_pada,pertama_pada from katalis_klaster").all().map((r) => ({ t: pdt(r.terdeteksi_pada ?? r.pertama_pada), s: norm(String(r.kunci).replace(/^sym:/, "")), x: String(r.kunci).startsWith("x:") }));
const calls = db.prepare(`select * from uji_kertas where grup='awsnum' and harga_masuk>0 and puncak_x is not null and harga_terakhir is not null order by pada`).all();
const hasil = {}, contoh = {};
const tambah = (n, c) => (hasil[n] ??= []).push(c);
let tanpaPesan = 0;
for (const c of calls) {
  const p = pesan.get(c.ca);
  if (!p) { tanpaPesan++; continue; }
  const t = pdt(c.pada), s = norm(p.sim), nm = norm(p.nama), w = kata(p.sim + " " + p.nama);
  const jendela = lain.filter((x) => x.t != null && x.t < t && x.t >= t - J6 && x.ca !== c.ca);
  const samaSim = new Set(jendela.filter((x) => (s && x.s === s) || (nm && x.n === nm)).map((x) => x.ca));
  let tema = null;
  for (const x of w) { const n = new Set(jendela.filter((y) => y.w.includes(x)).map((y) => y.ca)).size; if (!tema || n > tema.n) tema = { x, n }; }
  const kl = kk.find((k) => k.t != null && k.t <= t && k.t >= t - 24 * 3600e3 && !k.x && k.s === s);
  tambah("0 semua call", c);
  if (samaSim.size >= 1) { tambah("E1 nama/simbol SAMA sudah keluar ≥1 (6 jam)", c); (contoh.E1 ??= []).push(`${p.sim}(${samaSim.size})`); }
  if (samaSim.size >= 2) tambah("E2 nama/simbol sama ≥2", c);
  if (samaSim.size >= 1 && c.mc_masuk >= 20e3) tambah("E1m nama sama ≥1 + MC ≥20K", c);
  if (tema && tema.n >= 3) { tambah("B tema kata ramai ≥3 token (6 jam)", c); (contoh.B ??= []).push(`${p.sim}:${tema.x}(${tema.n})`); }
  if (tema && tema.n >= 6) tambah("B6 tema kata ≥6 token", c);
  if (kl) tambah("A klaster katalis simbol sama terdeteksi", c);
  const narasi = samaSim.size >= 1 || (tema && tema.n >= 3) || kl;
  if (narasi) tambah("N narasi (E1 atau B atau A)", c);
  if (narasi && c.mc_masuk >= 20e3) tambah("N+ narasi + MC ≥20K", c);
  if (!narasi) tambah("Z tanpa narasi", c);
  if (p.dev === 1) tambah("dev baru (1 koin)", c); else if (p.dev >= 50) tambah("dev pabrik (≥50 koin)", c);
}
console.log("call tanpa pesan cocok:", tanpaPesan);
const f = (v) => (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
const av = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const keluar = { TP30: (c) => (c.puncak_x >= 1.3 ? 1.3 : c.harga_terakhir / c.harga_masuk), "2x": (c) => (c.puncak_x >= 2 ? 2 : c.harga_terakhir / c.harga_masuk), "3x": (c) => (c.puncak_x >= 3 ? 3 : c.harga_terakhir / c.harga_masuk), "5x": (c) => (c.puncak_x >= 5 ? 5 : c.harga_terakhir / c.harga_masuk) };
for (const [n, l] of Object.entries(hasil).sort()) {
  console.log(`\n${n}  n=${l.length}  puncak≥2× ${(l.filter((c) => c.puncak_x >= 2).length / l.length * 100).toFixed(0)}%  ≥3× ${(l.filter((c) => c.puncak_x >= 3).length / l.length * 100).toFixed(0)}%  ≥10× ${(l.filter((c) => c.puncak_x >= 10).length / l.length * 100).toFixed(0)}%`);
  for (const [k, fn] of Object.entries(keluar)) {
    const net = l.map((c) => fn(c) * (1 - BIAYA) - 1);
    const h = Math.floor(net.length / 2);
    const tanpa2 = [...net].sort((a, b) => b - a).slice(2);
    console.log(`   ${k.padEnd(4)} ${f(av(net))} menang ${(net.filter((v) => v > 0).length / net.length * 100).toFixed(0)}% | paruh ${f(av(net.slice(0, h)))} / ${f(av(net.slice(h)))} | tanpa 2 terbaik ${f(av(tanpa2))}`);
  }
}
for (const [k, v] of Object.entries(contoh)) console.log(`\ncontoh ${k}: ${v.slice(-30).join(", ")}`);
