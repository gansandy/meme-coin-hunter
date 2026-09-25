// Analisa riset SR-swing (25 Sep 2026): tabel per token, gabungan, kontrol luar sampel, sensitivitas, kemiripan
// dengan tanda B/S Jewawut di PONS, dan apakah level rencana Jewawut terlihat oleh pendeteksi zona.
//   npx tsx docs/riset/skrip/sr-swing/analisa-sr-swing.ts > docs/riset/skrip/sr-swing/data/analisa.txt
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zonaSr, supportDiBawah, type ZonaSr } from "../../../../src2/belajar/zonaSr.js";
import { BAKU, beliTahan, muatData, simulasi, waktuMulai, type Mode, type Param } from "./sim-sr-swing.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const { lilin, info } = muatData();
const pct = (x: number | null | undefined, w = 6) => (x === null || x === undefined || !Number.isFinite(x) ? "–".padStart(w) : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(0)}%`.padStart(w));
const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const mcFmt = (x: number) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : `${(x / 1e3).toFixed(0)}k`);

// --------------------------------------------------------------------------- kelompok token
const jew: string[] = [], kontrolSemua: string[] = [];
const alasanBuang: string[] = [];
for (const [ca, d] of Object.entries(lilin)) {
  const inf = info.get(ca);
  if (d.grup === "jew") { if (d["4h"].length) jew.push(ca); else alasanBuang.push(`${d.sym}: lilin GMGN kosong`); continue; }
  const s = inf?.supply ?? 0;
  const mcMaks = d["4h"].length ? Math.max(...d["4h"].map((r) => r[2]!)) * s : 0;
  if (d["4h"].length < 42) { alasanBuang.push(`${d.sym}: data < 7 hari`); continue; }
  if (mcMaks < 2e6) { alasanBuang.push(`${d.sym}: MC maks lilin ${mcFmt(mcMaks)} < 2M`); continue; }
  kontrolSemua.push(ca);
}
kontrolSemua.sort(); // urutan alamat = pilihan tidak bias hasil
const kontrol15 = kontrolSemua.slice(0, 15);
console.log(`Jewawut: ${jew.length} token; kontrol lolos: ${kontrolSemua.length} (15 pertama urut alamat dipakai sebagai kontrol utama)`);
console.log(`dibuang: ${alasanBuang.join("; ")}\n`);

// --------------------------------------------------------------------------- satu jalan
const cache = new Map<string, Map<string, ZonaSr[]>>();
const cacheDari = (ca: string) => { let c = cache.get(ca); if (!c) { c = new Map(); cache.set(ca, c); } return c; };
function jalan(ca: string, mode: Mode, p: Param = BAKU) {
  const d = lilin[ca]!;
  const t0 = waktuMulai(mode, d, info.get(ca));
  if (t0 === null) return null;
  const r = simulasi(d["4h"], d["1h"], t0, p, cacheDari(ca));
  if (!r) return null;
  return { ...r, t0 };
}

// --------------------------------------------------------------------------- tabel per token
function tabel(judul: string, cas: string[], mode: Mode) {
  console.log(`### ${judul} — mode ${mode}`);
  console.log("| token | mulai (UTC) | MC mulai | MC akhir | S/R fee 3 % | S/R fee 1,5 % | realisasi kas | sisa bag | ekuitas min | beli/jual | mekanis | beli-tahan |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|");
  const out: Array<{ ca: string; roi: number; mek: number; bh: number; roi15: number }> = [];
  for (const ca of cas) {
    const d = lilin[ca]!, s = info.get(ca)?.supply ?? 0;
    const r = jalan(ca, mode);
    if (!r) { console.log(`| ${d.sym} | tidak memicu | | | | | | | | | | |`); continue; }
    const r15 = jalan(ca, mode, { ...BAKU, fee: 0.015 })!;
    const mek = jalan(ca, mode, { ...BAKU, sumber: "mekanis" });
    const bh = beliTahan(d["1h"], r.t0);
    const o0 = d["1h"].find((x) => x[0]! >= r.t0)![1]!;
    console.log(`| ${d.sym} | ${new Date(r.t0 * 1000).toISOString().slice(5, 13)} | ${mcFmt(o0 * s)} | ${mcFmt(r.hargaAkhir * s)} | ${pct(r.roi)} | ${pct(r15.roi)} | ${pct(r.roiRealisasi)} | ${r.nilaiBag.toFixed(2)} | ${r.ekuitasMin.toFixed(2)} | ${r.nBeli}/${r.nJual} | ${pct(mek?.roi)} | ${pct(bh)} |`);
    out.push({ ca, roi: r.roi, mek: mek?.roi ?? NaN, bh: bh ?? NaN, roi15: r15.roi });
  }
  const roi = out.map((x) => x.roi);
  console.log(`| **gabungan (n=${out.length})** | | | | **rata ${pct(rata(roi))} / median ${pct(med(roi))} / untung ${roi.filter((x) => x > 0).length}** | rata ${pct(rata(out.map((x) => x.roi15)))} | | | | | rata ${pct(rata(out.map((x) => x.mek)))} / med ${pct(med(out.map((x) => x.mek)))} | rata ${pct(rata(out.map((x) => x.bh)))} / med ${pct(med(out.map((x) => x.bh)))} |`);
  console.log("");
  return out;
}

const hasil: Record<string, ReturnType<typeof tabel>> = {};
hasil["jew-sebut"] = tabel("Token Jewawut, mulai saat ia pertama menyebut (tweet/tangga)", jew, "sebut");
hasil["jew-mc2m"] = tabel("Token Jewawut, mulai saat MC pertama ≥ $2M", jew, "mc2m");
hasil["jew-u3d"] = tabel("Token Jewawut, mulai saat umur ≥ 3 hari & MC ≥ $2M", jew, "u3d");
hasil["k15-mc2m"] = tabel("KONTROL 15 (urut alamat), mulai saat MC pertama ≥ $2M", kontrol15, "mc2m");
hasil["k15-u3d"] = tabel("KONTROL 15 (urut alamat), mulai saat umur ≥ 3 hari & MC ≥ $2M", kontrol15, "u3d");
hasil["kall-mc2m"] = tabel("KONTROL SEMUA yang lolos, mulai saat MC pertama ≥ $2M", kontrolSemua, "mc2m");
hasil["kall-u3d"] = tabel("KONTROL SEMUA yang lolos, umur ≥ 3 hari & MC ≥ $2M", kontrolSemua, "u3d");

// Tanpa PONS & INDEX (dua pelari terbesar) — apakah hasil Jewawut hanya dua token?
for (const k of ["jew-mc2m", "jew-sebut"]) {
  const tanpa = hasil[k]!.filter((x) => !["PONS", "INDEX"].includes(lilin[x.ca]!.sym));
  console.log(`${k} tanpa PONS & INDEX: rata ${pct(rata(tanpa.map((x) => x.roi)))} median ${pct(med(tanpa.map((x) => x.roi)))} (n=${tanpa.length}); mekanis rata ${pct(rata(tanpa.map((x) => x.mek)))}; beli-tahan rata ${pct(rata(tanpa.map((x) => x.bh)))}`);
}
console.log("");

// --------------------------------------------------------------------------- sensitivitas
console.log("### Sensitivitas (108 kombinasi: minKekuatan 1/2/3 × lebarGabung 5/8/12 % × jualFraksi 30/50 % × intiFraksi 20/30/50 % × tpInti 5×/10×)");
const grid: Param[] = [];
for (const minKekuatan of [1, 2, 3]) for (const lebarGabung of [0.05, 0.08, 0.12]) for (const jualFraksi of [0.3, 0.5])
  for (const intiFraksi of [0.2, 0.3, 0.5]) for (const tpInti of [5, 10]) grid.push({ ...BAKU, minKekuatan, lebarGabung, jualFraksi, intiFraksi, tpInti });
function rataGrup(cas: string[], mode: Mode, p: Param) {
  const v: number[] = [];
  for (const ca of cas) { const r = jalan(ca, mode, p); if (r) v.push(r.roi); }
  return { rata: rata(v), med: med(v), untung: v.filter((x) => x > 0).length / v.length };
}
console.log("| kelompok / mode | rata ROI: min – median – maks di grid | median ROI per token: median grid | % token untung: median grid |");
console.log("|---|---|---|---|");
const simpan: Record<string, number[]> = {};
for (const [nama, cas, mode] of [["Jewawut sebut", jew, "sebut"], ["Jewawut mc2m", jew, "mc2m"], ["Kontrol-15 mc2m", kontrol15, "mc2m"], ["Kontrol semua mc2m", kontrolSemua, "mc2m"], ["Jewawut u3d", jew, "u3d"], ["Kontrol semua u3d", kontrolSemua, "u3d"]] as const) {
  const hs = grid.map((p) => rataGrup(cas as string[], mode as Mode, p));
  const r = hs.map((h) => h.rata);
  simpan[nama] = r;
  console.log(`| ${nama} | ${pct(Math.min(...r))} – ${pct(med(r))} – ${pct(Math.max(...r))} | ${pct(med(hs.map((h) => h.med)))} | ${(med(hs.map((h) => h.untung)) * 100).toFixed(0)} % |`);
}
const jm = simpan["Jewawut mc2m"]!, km = simpan["Kontrol semua mc2m"]!;
console.log(`\nKombinasi di mana rata Jewawut(mc2m) > rata Kontrol-semua(mc2m): ${jm.filter((x, i) => x > km[i]!).length}/${grid.length}`);
const ju = simpan["Jewawut u3d"]!, ku = simpan["Kontrol semua u3d"]!;
console.log(`Kombinasi di mana rata Jewawut(u3d) > rata Kontrol-semua(u3d): ${ju.filter((x, i) => x > ku[i]!).length}/${grid.length}\n`);

// --------------------------------------------------------------------------- PONS: kemiripan dengan tanda B/S
console.log("### PONS: fill simulasi (mode mc2m, parameter baku) vs tanda B/S Jewawut di grafik 4H");
const PONS = "0x39dbed3a2bd333467115de45665cc57f813c4571";
const sP = info.get(PONS)!.supply!;
const rp = jalan(PONS, "mc2m")!;
console.log("| waktu (UTC) | sisi | MC | usd |");
console.log("|---|---|---|---|");
for (const f of rp.fills) if (f.t * 1000 < Date.parse("2026-09-01")) console.log(`| ${new Date(f.t * 1000).toISOString().slice(5, 16)} | ${f.sisi} | ${mcFmt(f.harga * sP)} | ${f.usd.toFixed(3)} |`);
const tanda = {
  B: [[8e6, 10e6, "dasar sesudah lari pertama"], [25e6, 28e6, "bekas area breakout (flip)"], [12e6, 20e6, "dasar koreksi"], [25e6, 25e6, "20–21 Aug"]] as Array<[number, number, string]>,
  S: [[22e6, 22e6, "puncak lokal"], [36e6, 40e6, "atap range"], [45e6, 45e6, "puncak"], [25e6, 32e6, "atap range"]] as Array<[number, number, string]>,
};
console.log("\n| tanda Jewawut | MC | fill simulasi sisi sama dalam ±10 % | waktu fill terdekat |");
console.log("|---|---|---|---|");
for (const sisi of ["B", "S"] as const) for (const [lo, hi, ket] of tanda[sisi]) {
  const cocok = rp.fills.filter((f) => (sisi === "B" ? f.sisi === "B" : f.sisi !== "B") && f.harga * sP >= lo * 0.9 && f.harga * sP <= hi * 1.1 && f.t * 1000 < Date.parse("2026-09-01"));
  console.log(`| ${sisi} ${ket} | ${mcFmt(lo)}${hi !== lo ? "–" + mcFmt(hi) : ""} | ${cocok.length} | ${cocok.slice(0, 4).map((f) => new Date(f.t * 1000).toISOString().slice(5, 10)).join(", ") || "–"} |`);
}
const sebelum = rp.fills.filter((f) => f.t * 1000 < Date.parse("2026-09-01"));
const dalamBand = (f: { harga: number; sisi: string }) => (f.sisi === "B" ? tanda.B : tanda.S).some(([lo, hi]) => f.harga * sP >= lo * 0.9 && f.harga * sP <= hi * 1.1);
console.log(`\nFill simulasi s.d. 31 Aug di dalam salah satu pita tanda Jewawut (±10 %, sisi sama): beli ${sebelum.filter((f) => f.sisi === "B" && dalamBand(f)).length}/${sebelum.filter((f) => f.sisi === "B").length}, jual ${sebelum.filter((f) => f.sisi !== "B" && dalamBand(f)).length}/${sebelum.filter((f) => f.sisi !== "B").length}`);
// Acuan acak: fill dengan MC acak log-seragam dalam rentang harga PONS 18 Jul–31 Aug
{
  const bars = lilin[PONS]!["1h"].filter((r) => r[0]! * 1000 >= Date.parse("2026-07-18") && r[0]! * 1000 < Date.parse("2026-08-27"));
  let nB = 0, nS = 0; const N = 20000; let seed = 7;
  const acak = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < N; i++) {
    const b = bars[Math.floor(acak() * bars.length)]!; const h = b[3]! + (b[2]! - b[3]!) * acak();
    if (dalamBand({ harga: h, sisi: "B" })) nB++; if (dalamBand({ harga: h, sisi: "S" })) nS++;
  }
  console.log(`Acuan acak (harga acak di lilin 1H 18 Jul–26 Aug): peluang jatuh di pita beli ${(nB / N * 100).toFixed(0)} %, pita jual ${(nS / N * 100).toFixed(0)} %`);
}
console.log("");

// --------------------------------------------------------------------------- level rencana Jewawut vs zona terdeteksi
console.log("### Level rencana Jewawut (kol_call/tangga) vs support yang terdeteksi zonaSr pada saat tweet");
console.log("| token | waktu tweet | MC saat itu | level rencana | support terdeteksi (kekuatan) di bawah harga | level dalam ±10 % zona? |");
console.log("|---|---|---|---|---|---|");
const daftarRaw = JSON.parse(fs.readFileSync(path.join(DIR, "data", "daftar.json"), "utf8")) as {
  rencana: Array<{ waktu: number; ticker: string; ca: string; lo: number; hi: number }>;
  tangga: Array<{ ca: string; simbol: string; dibuat_pada: number; level_mc: string }>;
};
const rencana: Array<{ waktu: number; sym: string; ca: string; level: number[] }> = [];
for (const r of daftarRaw.rencana) {
  if (!r.ca || r.hi > 1e9 || r.lo < 5e5 || r.hi / r.lo > 3) continue; // buang "3M–40M" / "100k–8M" (salah urai)
  const key = `${r.ca}|${r.waktu}`;
  if (rencana.some((x) => `${x.ca}|${x.waktu}` === key)) continue;
  rencana.push({ waktu: r.waktu, sym: r.ticker, ca: r.ca.toLowerCase(), level: r.lo === r.hi ? [r.lo] : [r.hi, r.lo] });
}
for (const t of daftarRaw.tangga) rencana.push({ waktu: t.dibuat_pada, sym: t.simbol, ca: t.ca.toLowerCase(), level: JSON.parse(t.level_mc) });
// ARGUS 25/20/15 dari tweet 16 Sep (lilin ARGUS kosong di GMGN — dicatat saja)
let kena = 0, total = 0;
for (const r of rencana) {
  const d = lilin[r.ca]; const s = info.get(r.ca)?.supply;
  if (!d || !d["4h"].length || !s) { console.log(`| ${r.sym} | ${new Date(r.waktu).toISOString().slice(5, 13)} | – | ${r.level.map(mcFmt).join(" / ")} | lilin tidak ada | – |`); continue; }
  const l4 = d["4h"].map((x) => ({ t: x[0]!, o: x[1]!, h: x[2]!, l: x[3]!, c: x[4]! }));
  let k = -1; for (let i = 0; i < l4.length; i++) if ((l4[i]!.t + 4 * 3600) * 1000 <= r.waktu) k = i;
  if (k < 3) continue;
  const c = l4[k]!.c;
  const sup = supportDiBawah(zonaSr(l4, k), c, 1).slice(0, 6);
  const hits = r.level.map((lv) => sup.some((z) => lv / s >= z.lo * 0.9 && lv / s <= z.hi * 1.1));
  kena += hits.filter(Boolean).length; total += hits.length;
  console.log(`| ${r.sym} | ${new Date(r.waktu).toISOString().slice(5, 13)} | ${mcFmt(c * s)} | ${r.level.map(mcFmt).join(" / ")} | ${sup.map((z) => `${mcFmt(z.lo * s)}–${mcFmt(z.hi * s)} (${z.kekuatan}${z.flip ? " flip" : ""})`).join("; ")} | ${hits.map((h) => (h ? "ya" : "tidak")).join(" / ")} |`);
}
console.log(`\nLevel rencana yang jatuh dalam ±10 % salah satu 6 support terkuat: ${kena}/${total}\n`);

// --------------------------------------------------------------------------- aksi bertanggal Jewawut vs fill simulasi
console.log("### Aksi Jewawut yang bertanggal (tweet) vs fill simulasi terdekat (sisi sama, ±24 jam; mode mc2m dan mode sebut)");
console.log("| token | aksi | waktu (UTC) | MC saat itu | mc2m: fill terdekat (selisih jam) | sebut: fill terdekat (selisih jam) |");
console.log("|---|---|---|---|---|---|");
const aksi: Array<[string, "B" | "S", string, string]> = [
  ["INDEX", "B", "2026-08-12T00:57", "akumulasi, mumpung dip"],
  ["PONS", "B", "2026-08-13T19:17", "terjemput semua (limit terisi)"],
  ["INDEX", "B", "2026-08-13T19:17", "terjemput semua"],
  ["VEX", "B", "2026-08-13T19:17", "terjemput semua"],
  ["PONS", "B", "2026-08-20T12:00", "tanda B grafik 20–21 Aug ±25M"],
  ["PONS", "S", "2026-08-25T15:14", "limit TP kejemput"],
  ["PONS", "S", "2026-08-28T23:52", "terjemput TP"],
  ["VEX", "S", "2026-09-01T04:47", "panen (tidak eksplisit jual)"],
  ["QUBIT", "B", "2026-09-03T05:46", "akumulasi"],
  ["QUBIT", "S", "2026-09-03T16:09", "jual modal di ±800k"],
  ["MICRODUCK", "B", "2026-09-10T02:02", "serokan pertama"],
  ["OPTIMUS", "B", "2026-09-11T14:27", "terjemput (3,5M–2M)"],
  ["ARGUS", "B", "2026-09-16T20:00", "limit 25M terisi (±+0,2 j)"],
  ["ARGUS", "S", "2026-09-18T05:23", "exit di 20M"],
];
const cocok: Record<string, number> = { mc2m: 0, sebut: 0 };
for (const [sym, sisi, w, ket] of aksi) {
  const ca = Object.keys(lilin).find((c) => lilin[c]!.sym === sym)!;
  const s = info.get(ca)!.supply!;
  const t = Date.parse(w + ":00Z") / 1000;
  const bar = lilin[ca]!["1h"].filter((x) => x[0]! <= t).pop();
  const sel: string[] = [];
  for (const mode of ["mc2m", "sebut"] as const) {
    const r = jalan(ca, mode);
    const fs2 = (r?.fills ?? []).filter((f) => (sisi === "B" ? f.sisi === "B" : f.sisi !== "B"));
    const dekat = fs2.sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    const jam = dekat ? (dekat.t - t) / 3600 : NaN;
    const ok = Number.isFinite(jam) && Math.abs(jam) <= 24;
    if (ok) cocok[mode]!++;
    sel.push(dekat ? `${ok ? "**ya**" : "tidak"}: ${dekat.sisi} ${mcFmt(dekat.harga * s)} ${new Date(dekat.t * 1000).toISOString().slice(5, 13)} (${jam.toFixed(0)} j)` : "tidak: –");
  }
  console.log(`| ${sym} | ${sisi} ${ket} | ${w.slice(5).replace("T", " ")} | ${bar ? mcFmt(bar[4]! * s) : "–"} | ${sel[0]} | ${sel[1]} |`);
}
console.log(`
Cocok ±24 jam: mc2m ${cocok.mc2m}/${aksi.length}, sebut ${cocok.sebut}/${aksi.length}`);
// Acuan peluang: waktu aksi digeser acak ±15 hari (tetap di dalam jendela simulasi) → peluang ada fill sisi sama ±24 j.
{
  let seed = 11; const acak = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const peluang: Record<string, number> = { mc2m: 0, sebut: 0 };
  for (const mode of ["mc2m", "sebut"] as const) {
    let jumlah = 0;
    for (const [sym, sisi, w] of aksi) {
      const ca = Object.keys(lilin).find((c) => lilin[c]!.sym === sym)!;
      const r = jalan(ca, mode); if (!r) continue;
      const fs2 = r.fills.filter((f) => (sisi === "B" ? f.sisi === "B" : f.sisi !== "B"));
      const t = Date.parse(w + ":00Z") / 1000; let n = 0, ok = 0;
      for (let i = 0; i < 400; i++) {
        const tt = t + (acak() * 30 - 15) * 86400;
        if (tt < r.mulai || tt > r.akhir) continue;
        n++; if (fs2.some((f) => Math.abs(f.t - tt) <= 24 * 3600)) ok++;
      }
      jumlah += n ? ok / n : 0;
    }
    peluang[mode] = jumlah;
  }
  console.log(`Harapan cocok bila waktu aksi ACAK (±15 hari): mc2m ${peluang.mc2m!.toFixed(1)}/${aksi.length}, sebut ${peluang.sebut!.toFixed(1)}/${aksi.length}`);
}
