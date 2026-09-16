// KELUARGA C (17 Sep 2026) — "struktur on-chain sesudah atensi".
// Pertanyaan: sesudah alert KOL, apakah MENUNGGU lalu masuk HANYA bila struktur token membaik
// (likuiditas naik, holder naik, rasio beli/jual, absorpsi, volume vs likuiditas) mengubah alert yang
// rugi menjadi untung bersih setelah fee?
//
// Jalankan:
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-c.ts --modal 40
//   (opsional: --kini <ms> --n 5,10,20 --hari 14 --tulis 0)
//
// Aturan kejujuran yang dipegang skrip ini:
//   • Fitur struktur HANYA dari snapshot dengan ts ≤ waktu sinyal. Harga masuk = snapshot pertama
//     ≥ waktu sinyal + 45 dtk (indeksMasuk dari lib-bt). Tidak ada look-ahead di mana pun.
//   • Ambang aturan = angka bulat yang ditetapkan di muka (bukan kuantil dari populasi 14 hari),
//     supaya tidak ada informasi masa depan bocor lewat pemilihan ambang.
//   • Simulasi & evaluasi memakai lib-bt (simulasiLengkap + evaluasi): fee nyata per chain,
//     slippage 1,5 %, SL terisi di harga terburuk, uji paruh/tetangga/hari-terbesar.
//   • SEMUA aturan dilaporkan termasuk yang rugi, plus kontrol negatif (struktur MEMBURUK) sebagai uji arah,
//     dan dua cara hitung n (satu posisi per token per 4 jam, dan tanpa dedupe).
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadAlerts, loadJalur, indeksMasuk, simulasiLengkap, evaluasi, GRID_EXIT, namaExit, FEE_DEFAULT, f1,
  type Alert, type Exit, type Trade, type Snap, type Evaluasi,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = argN("hari", 14);
const MODAL = argN("modal", 40);
const JEDA = 45_000;
const TENGAH = KINI - (HARI / 2) * 86400e3;
const N_LIST = argS("n", "5,10,20").split(",").map(Number);
const PEMICU_MAKS = 30 * 60e3;   // jendela maksimum menunggu pemicu struktur
const CHAINS = ["solana", "robinhood"];
const JEDA_ULANG = 4 * 3600e3;   // satu posisi per token per 4 jam

// ───────────────────────── data struktur (query sendiri: lib-bt tidak membawa vol24h / mikro) ─────────────────────────
interface Str { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null; vol: number | null }
interface Mik { ts: number; liq: number | null; beli: number; jual: number; nb: number; nj: number; pb: number }
const qStr = db.prepare(
  "SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap, vol24h_usd vol FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
);
const qMik = db.prepare(
  "SELECT ts, liq_usd liq, COALESCE(beli_usd,0) beli, COALESCE(jual_usd,0) jual, COALESCE(n_beli,0) nb, COALESCE(n_jual,0) nj, COALESCE(pembeli_baru,0) pb FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts",
);
const cStr = new Map<number, Str[]>(), cMik = new Map<number, Mik[]>();
const strOf = (a: Alert) => { let v = cStr.get(a.id); if (!v) { v = qStr.all(a.tokenId, a.pada - 35 * 60e3, a.pada + PEMICU_MAKS + 60e3) as Str[]; cStr.set(a.id, v); } return v; };
const mikOf = (a: Alert) => { let v = cMik.get(a.id); if (!v) { v = qMik.all(a.tokenId, a.pada - 60e3, a.pada + PEMICU_MAKS + 60e3) as Mik[]; cMik.set(a.id, v); } return v; };

// ───────────────────────── fitur struktur (semuanya dari data ≤ waktu sinyal) ─────────────────────────
interface Fitur {
  a: Alert; waktu: number;
  dLiq: number; dHoldAbs: number; dHoldPct: number; turn: number; dVolRel: number; dPrice: number;
  liq: number; hold: number; mcap: number; dLiqPra: number | null;
  mRasio: number | null; mPembeliBaru: number | null; mJualRel: number | null; mNRasio: number | null;
}

/** Indeks snapshot "saat alert": terakhir ≤ pada (maks 5 mnt tua), atau pertama ≥ pada bila jaraknya ≤ 2 mnt. */
function idxAlert(s: Str[], pada: number): number {
  let i0 = -1;
  for (let i = 0; i < s.length; i++) { if (s[i]!.ts <= pada) i0 = i; else break; }
  if (i0 >= 0 && pada - s[i0]!.ts <= 5 * 60e3) return i0;
  const j = s.findIndex((x) => x.ts >= pada);
  return j >= 0 && s[j]!.ts - pada <= 2 * 60e3 ? j : -1;
}

function hitung(a: Alert, waktu: number, s: Str[], i0: number, iE: number): Fitur | null {
  const A = s[i0]!, E = s[iE]!;
  if (!(A.p > 0) || !(E.p > 0)) return null;
  const liqA = A.liq ?? 0, liqE = E.liq ?? 0;
  if (!(liqE > 0)) return null;
  const holdA = A.hold ?? 0, holdE = E.hold ?? 0, volA = A.vol ?? 0, volE = E.vol ?? 0;
  let iPra = -1;
  for (let i = 0; i < i0; i++) if (s[i]!.ts <= a.pada - 15 * 60e3) iPra = i;
  const dLiqPra = iPra >= 0 && (s[iPra]!.liq ?? 0) > 0 ? liqA / s[iPra]!.liq! - 1 : null;

  let mRasio: number | null = null, mPembeliBaru: number | null = null, mJualRel: number | null = null, mNRasio: number | null = null;
  const mk = mikOf(a).filter((m) => m.ts > a.pada && m.ts <= waktu);
  if (mk.length >= 3) {
    const beli = mk.reduce((x, m) => x + m.beli, 0), jual = mk.reduce((x, m) => x + m.jual, 0);
    const nb = mk.reduce((x, m) => x + m.nb, 0), nj = mk.reduce((x, m) => x + m.nj, 0);
    if (beli + jual > 0) { mRasio = beli / Math.max(jual, 1); mJualRel = jual / liqE; }
    if (nb + nj > 0) mNRasio = nb / Math.max(nj, 1);
    mPembeliBaru = mk.reduce((x, m) => x + m.pb, 0);
  }
  return {
    a, waktu,
    dLiq: liqA > 0 ? liqE / liqA - 1 : 0,
    dHoldAbs: holdE - holdA,
    dHoldPct: holdA > 0 ? holdE / holdA - 1 : 0,
    turn: volE / liqE,
    dVolRel: Math.max(0, volE - volA) / liqE,
    dPrice: E.p / A.p - 1,
    liq: liqE, hold: holdE, mcap: E.mcap ?? 0, dLiqPra,
    mRasio, mPembeliBaru, mJualRel, mNRasio,
  };
}

/** Fitur pada waktu tetap = alert + N menit. */
function fiturTetap(a: Alert, N: number): Fitur | null {
  const waktu = a.pada + N * 60e3, s = strOf(a);
  if (s.length < 3) return null;
  const i0 = idxAlert(s, a.pada);
  if (i0 < 0) return null;
  let iE = -1;
  for (let i = i0 + 1; i < s.length; i++) { if (s[i]!.ts <= waktu) iE = i; else break; }
  if (iE < 0 || waktu - s[iE]!.ts > 5 * 60e3) return null;
  return hitung(a, waktu, s, i0, iE);
}

/** Fitur pada snapshot PERTAMA dalam (alert+1 mnt, alert+30 mnt] yang memenuhi syarat (pemicu, bukan waktu tetap). */
function fiturPemicu(a: Alert, syarat: (f: Fitur) => boolean): Fitur | null {
  const s = strOf(a);
  if (s.length < 3) return null;
  const i0 = idxAlert(s, a.pada);
  if (i0 < 0) return null;
  for (let i = i0 + 1; i < s.length; i++) {
    const ts = s[i]!.ts;
    if (ts <= a.pada + 60e3) continue;
    if (ts > a.pada + PEMICU_MAKS) break;
    const f = hitung(a, ts, s, i0, i);
    if (f && syarat(f)) return f;
  }
  return null;
}

// ───────────────────────── titik masuk + cache trade per exit ─────────────────────────
interface Kand { f: Fitur; s: Snap[]; i0: number; tr: Map<string, Trade> }
function jadiKand(f: Fitur | null): Kand | null {
  if (!f) return null;
  const s = loadJalur(f.a.tokenId, f.waktu - 60e3, f.waktu + 6 * 3600e3);
  const i0 = indeksMasuk(s, f.waktu + JEDA);
  return i0 < 0 ? null : { f, s, i0, tr: new Map() };
}
const runner = (sub: Kand[]) => (x: Exit): Trade[] => {
  const k = namaExit(x);
  return sub.map((c) => {
    let t = c.tr.get(k);
    if (!t) { t = simulasiLengkap(c.s, c.i0, x, MODAL, FEE_DEFAULT[c.f.a.chain] ?? FEE_DEFAULT.solana!); c.tr.set(k, t); }
    return t;
  }).sort((p, q) => p.pada - q.pada);
};
function dedupe(sub: Kand[]): Kand[] {
  const keluar: Kand[] = [], akhir = new Map<number, number>();
  for (const c of [...sub].sort((p, q) => p.f.waktu - q.f.waktu)) {
    const t = akhir.get(c.f.a.tokenId);
    if (t !== undefined && c.f.waktu - t < JEDA_ULANG) continue;
    akhir.set(c.f.a.tokenId, c.f.waktu);
    keluar.push(c);
  }
  return keluar;
}

// ───────────────────────── aturan struktur (ambang bulat, ditetapkan di muka) ─────────────────────────
interface Aturan { nama: string; syarat: (f: Fitur) => boolean; mikro?: boolean; pemicu?: boolean; catatan: string }
const STRUKTUR3 = (f: Fitur) => f.dLiq >= 0.03 && f.dHoldAbs >= 10 && f.dVolRel >= 0.25;
const ATURAN: Aturan[] = [
  { nama: "baseline (semua alert)", syarat: () => true, catatan: "tanpa syarat struktur — pembanding" },
  { nama: "likuiditas +3 %", syarat: (f) => f.dLiq >= 0.03, pemicu: true, catatan: "liq(sinyal)/liq(alert) − 1 ≥ 0,03" },
  { nama: "likuiditas +10 %", syarat: (f) => f.dLiq >= 0.10, catatan: "liq(sinyal)/liq(alert) − 1 ≥ 0,10" },
  { nama: "likuiditas TURUN (kontrol −)", syarat: (f) => f.dLiq < 0, catatan: "uji arah: struktur memburuk" },
  { nama: "holder +10", syarat: (f) => f.dHoldAbs >= 10, pemicu: true, catatan: "holder(sinyal) − holder(alert) ≥ 10" },
  { nama: "holder +30", syarat: (f) => f.dHoldAbs >= 30, catatan: "holder naik ≥ 30 orang" },
  { nama: "holder +3 %", syarat: (f) => f.dHoldPct >= 0.03, catatan: "holder naik ≥ 3 % relatif" },
  { nama: "holder TURUN (kontrol −)", syarat: (f) => f.dHoldAbs < 0, catatan: "uji arah: holder kabur" },
  { nama: "turnover vol24h/liq ≥ 2", syarat: (f) => f.turn >= 2, catatan: "vol24h(sinyal)/liq(sinyal) ≥ 2" },
  { nama: "turnover vol24h/liq ≥ 5", syarat: (f) => f.turn >= 5, catatan: "vol24h(sinyal)/liq(sinyal) ≥ 5" },
  { nama: "volume baru ≥ 0,25×liq", syarat: (f) => f.dVolRel >= 0.25, pemicu: true, catatan: "(vol24h(sinyal) − vol24h(alert))/liq ≥ 0,25" },
  { nama: "volume baru ≥ 1×liq", syarat: (f) => f.dVolRel >= 1.0, catatan: "(vol24h(sinyal) − vol24h(alert))/liq ≥ 1" },
  { nama: "harga +5 % (momentum)", syarat: (f) => f.dPrice >= 0.05, catatan: "harga(sinyal)/harga(alert) − 1 ≥ 0,05" },
  { nama: "harga −5 % (dip)", syarat: (f) => f.dPrice <= -0.05, catatan: "masuk sesudah harga turun ≥ 5 %" },
  { nama: "harga datar ±3 %", syarat: (f) => Math.abs(f.dPrice) <= 0.03, catatan: "|harga(sinyal)/harga(alert) − 1| ≤ 0,03" },
  { nama: "absorpsi-proxy (vol ≥ 0,5 liq & harga tertahan)", syarat: (f) => f.dVolRel >= 0.5 && f.dPrice >= -0.03 && f.dPrice <= 0.10, pemicu: true, catatan: "volume besar, harga tidak jatuh dan belum lari" },
  { nama: "struktur3 (liq+3 % & holder+10 & vol ≥ 0,25 liq)", syarat: STRUKTUR3, pemicu: true, catatan: "tiga syarat struktur sekaligus" },
  { nama: "struktur3 ketat (liq+10 % & holder+30 & vol ≥ 0,5 liq)", syarat: (f) => f.dLiq >= 0.10 && f.dHoldAbs >= 30 && f.dVolRel >= 0.5, catatan: "versi ketat" },
  { nama: "struktur3 + harga datar ±8 %", syarat: (f) => STRUKTUR3(f) && Math.abs(f.dPrice) <= 0.08, catatan: "struktur membaik tapi harga belum lari" },
  { nama: "struktur3 + momentum +5 %", syarat: (f) => STRUKTUR3(f) && f.dPrice >= 0.05, catatan: "struktur membaik dan harga naik" },
  { nama: "struktur MEMBURUK (kontrol −)", syarat: (f) => f.dLiq < 0 && f.dHoldAbs <= 0, catatan: "uji arah: liq turun & holder tidak naik" },
  { nama: "likuiditas ≥ $50k (kontrol level)", syarat: (f) => f.liq >= 50_000, catatan: "apakah cuma ukuran pool yang menentukan" },
  { nama: "liq naik sebelum & sesudah alert", syarat: (f) => f.dLiq >= 0.03 && (f.dLiqPra ?? -1) >= 0.03, catatan: "liq sudah naik 15 mnt sebelum alert dan lanjut naik" },
  { nama: "mikro beli/jual ≥ 1,5", syarat: (f) => (f.mRasio ?? 0) >= 1.5, mikro: true, pemicu: true, catatan: "Σbeli_usd/Σjual_usd (mikro_token) ≥ 1,5" },
  { nama: "mikro beli/jual ≥ 2 & pembeli baru ≥ 20", syarat: (f) => (f.mRasio ?? 0) >= 2 && (f.mPembeliBaru ?? 0) >= 20, mikro: true, catatan: "tekanan beli kuat + kerumunan baru" },
  { nama: "mikro n_beli/n_jual ≥ 1,5", syarat: (f) => (f.mNRasio ?? 0) >= 1.5, mikro: true, catatan: "rasio JUMLAH tx beli vs jual" },
  { nama: "mikro absorpsi (jual ≥ 3 % liq & harga ≥ −2 %)", syarat: (f) => (f.mJualRel ?? 0) >= 0.03 && f.dPrice >= -0.02, mikro: true, pemicu: true, catatan: "jual besar terserap, harga tertahan" },
  { nama: "struktur3 + mikro beli/jual ≥ 1,2", syarat: (f) => STRUKTUR3(f) && (f.mRasio ?? 0) >= 1.2, mikro: true, catatan: "gabungan snapshot + mikro" },
];

// ───────────────────────── jalankan ─────────────────────────
interface Baris {
  keluarga: "C"; nama: string; chain: string; masuk: string; dedupe: boolean; aturanMasuk: string; exit: string;
  n: number; menangPct: number; total: number; perTrade: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; nParuh1: number; nParuh2: number;
  tetangga: number[]; hariTerbesarPct: number; dd: number; tanpaFee: number; median: number; gridPositif: number;
  alasanKeluar: Record<string, number>; lolos: boolean; kenapa: string;
}

const alerts = loadAlerts(CHAINS, HARI, KINI);
console.log(`KINI ${new Date(KINI).toISOString()} | alert beli ${alerts.length} (${CHAINS.join("+")}) | modal $${MODAL} | jeda masuk ${JEDA / 1000} dtk`);

const baris: Baris[] = [];
const catatanData: string[] = [];

function nilai(nama: string, catatan: string, chain: string, masuk: string, sub0: Kand[], cetakSemua = false): void {
  for (const pakaiDedupe of [true, false]) {
    const sub = pakaiDedupe ? dedupe(sub0) : sub0;
    if (sub.length < 10) { if (pakaiDedupe) console.log(`  · ${chain} ${masuk} ${nama}: n ${sub.length} — terlalu sedikit`); continue; }
    const run = runner(sub);
    const hasil = GRID_EXIT.map((x) => ({ x, ev: evaluasi(run(x), run, x, TENGAH, 30) }));
    const gridPositif = hasil.filter((h) => h.ev.tanpaTerbaik > 0).length;
    hasil.sort((p, q) => q.ev.tanpaTerbaik - p.ev.tanpaTerbaik);
    const b = hasil[0]!, e: Evaluasi = b.ev;
    baris.push({
      keluarga: "C", nama, chain, masuk, dedupe: pakaiDedupe,
      aturanMasuk: `${chain} | ${masuk} | syarat: ${catatan} | harga masuk = snapshot pertama ≥ sinyal + 45 dtk${pakaiDedupe ? " | 1 posisi per token per 4 jam" : " | tanpa dedupe"}`,
      exit: namaExit(b.x), n: e.n, menangPct: +(e.menang * 100).toFixed(1), total: +e.total.toFixed(2), perTrade: +(e.total / e.n).toFixed(3),
      tanpaTerbaik: +e.tanpaTerbaik.toFixed(2), paruh1: +e.paruh1.tanpaTerbaik.toFixed(2), paruh2: +e.paruh2.tanpaTerbaik.toFixed(2),
      nParuh1: e.paruh1.n, nParuh2: e.paruh2.n, tetangga: e.tetangga.map((v) => +v.toFixed(2)),
      hariTerbesarPct: +e.hariTerbesarPct.toFixed(1), dd: +e.dd.toFixed(2), tanpaFee: +e.tanpaFee.toFixed(2), median: +e.median.toFixed(2),
      gridPositif, alasanKeluar: e.alasan, lolos: e.lolos, kenapa: e.kenapa,
    });
    if (pakaiDedupe || cetakSemua) {
      console.log(`  ${e.lolos ? "✅" : "—"} ${chain} ${masuk} ${nama}${pakaiDedupe ? "" : " [tanpa dedupe]"} | ${namaExit(b.x)} | n ${e.n} menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} ($${(e.total / e.n).toFixed(2)}/trade) tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} tetangga [${e.tetangga.map(f1).join(" ")}] grid+ ${gridPositif}/${GRID_EXIT.length} hari ${e.hariTerbesarPct.toFixed(0)}% tanpaFee ${f1(e.tanpaFee)} DD ${f1(e.dd)} | ${e.kenapa}`);
    }
  }
}

// ── A. masuk pada waktu TETAP (alert + N menit), disaring struktur
let simpanN10: Kand[] = [];
for (const N of N_LIST) {
  const t0 = Date.now();
  const semua: Kand[] = [];
  for (const a of alerts) { const k = jadiKand(fiturTetap(a, N)); if (k) semua.push(k); }
  if (N === 10) simpanN10 = semua;
  catatanData.push(`masuk tetap N=${N} mnt: ${semua.length}/${alerts.length} alert punya snapshot struktur pra-masuk + jalur harga`);
  console.log(`\n=== masuk ${N} menit sesudah alert — ${semua.length} titik siap (${((Date.now() - t0) / 1000).toFixed(0)} dtk) ===`);
  for (const chain of CHAINS) {
    const perChain = semua.filter((c) => c.f.a.chain === chain);
    const adaMikro = perChain.filter((c) => c.f.mRasio !== null).length;
    if (N === N_LIST[0]) catatanData.push(`  ${chain}: ${perChain.length} titik, ${adaMikro} punya mikro_token`);
    for (const at of ATURAN) {
      if (at.mikro && adaMikro < 30) continue;
      nilai(at.nama, at.catatan, chain, `+${N} mnt`, perChain.filter((c) => at.syarat(c.f)));
    }
  }
}

// ── B. masuk pada PEMICU struktur (snapshot pertama ≤ 30 mnt sesudah alert yang memenuhi syarat)
console.log(`\n=== masuk pada pemicu struktur pertama dalam 30 menit ===`);
for (const at of ATURAN.filter((x) => x.pemicu)) {
  const t0 = Date.now();
  const semua: Kand[] = [];
  for (const a of alerts) { const k = jadiKand(fiturPemicu(a, at.syarat)); if (k) semua.push(k); }
  catatanData.push(`pemicu "${at.nama}": ${semua.length} titik dari ${alerts.length} alert`);
  for (const chain of CHAINS) {
    const perChain = semua.filter((c) => c.f.a.chain === chain);
    if (at.mikro && perChain.filter((c) => c.f.mRasio !== null).length < 30) continue;
    nilai(at.nama, at.catatan, chain, "pemicu ≤30 mnt", perChain);
  }
  console.log(`  (pemicu ${at.nama}: ${((Date.now() - t0) / 1000).toFixed(0)} dtk)`);
}

// ── C. apakah fitur struktur membawa INFORMASI sama sekali? (deskriptif, exit tetap, tersil dalam-sampel)
//    Ini BUKAN aturan dagang (ambang tersil dihitung dari populasi 14 hari); gunanya hanya untuk melihat
//    apakah $/trade bergerak searah dengan fitur. Kalau tersil rata → fitur tidak membawa informasi.
const EXIT_TETAP: Exit = { sl: 35, tp1: 100, porsi: 0.5, trail: 45, ts: 240 };
interface Tersil { fitur: string; chain: string; tersil: string; n: number; perTrade: number; menangPct: number; batas: string }
const tersilOut: Tersil[] = [];
const FITUR_UJI: Array<{ nama: string; nilai: (f: Fitur) => number | null }> = [
  { nama: "Δlikuiditas 10 mnt", nilai: (f) => f.dLiq },
  { nama: "Δholder 10 mnt (abs)", nilai: (f) => f.dHoldAbs },
  { nama: "turnover vol24h/liq", nilai: (f) => f.turn },
  { nama: "volume baru / liq", nilai: (f) => f.dVolRel },
  { nama: "Δharga 10 mnt", nilai: (f) => f.dPrice },
  { nama: "likuiditas ($)", nilai: (f) => f.liq },
  { nama: "mikro beli/jual", nilai: (f) => f.mRasio },
];
console.log(`\n=== apakah fitur struktur membawa informasi? (N=10, exit tetap ${namaExit(EXIT_TETAP)}, tersil deskriptif) ===`);
for (const chain of CHAINS) {
  const per = dedupe(simpanN10.filter((c) => c.f.a.chain === chain));
  const run = runner(per);
  run(EXIT_TETAP); // isi cache
  const kx = namaExit(EXIT_TETAP);
  const tr = new Map<Kand, Trade>(per.map((c) => [c, c.tr.get(kx)!]));
  for (const ft of FITUR_UJI) {
    const pakai = per.filter((c) => ft.nilai(c.f) !== null && Number.isFinite(ft.nilai(c.f)!));
    if (pakai.length < 60) continue;
    const urut = [...pakai].sort((p, q) => ft.nilai(p.f)! - ft.nilai(q.f)!);
    const k = Math.floor(urut.length / 3);
    const grup: Array<[string, Kand[]]> = [["bawah", urut.slice(0, k)], ["tengah", urut.slice(k, 2 * k)], ["atas", urut.slice(2 * k)]];
    const baris2 = grup.map(([nm, g]) => {
      const t = g.map((c) => tr.get(c)!);
      const tot = t.reduce((a, b) => a + b.net, 0);
      const r: Tersil = { fitur: ft.nama, chain, tersil: nm, n: g.length, perTrade: +(tot / g.length).toFixed(2), menangPct: +((t.filter((x) => x.net > 0).length / g.length) * 100).toFixed(1), batas: `${ft.nilai(g[0]!.f)!.toFixed(3)} … ${ft.nilai(g[g.length - 1]!.f)!.toFixed(3)}` };
      tersilOut.push(r);
      return r;
    });
    console.log(`  ${chain} ${ft.nama}: ` + baris2.map((b) => `${b.tersil} n${b.n} $${b.perTrade}/trade (menang ${b.menangPct}%)`).join(" | "));
  }
}

// ── D. struktur sebagai VETO pada satu-satunya edge yang sudah lolos (rugdalio Solana)
console.log(`\n=== struktur sebagai veto pada alert rugdalio (Solana) ===`);
const rug = alerts.filter((a) => a.chain === "solana" && a.handle.toLowerCase() === "rugdalio");
const langsung: Kand[] = [];
for (const a of rug) {
  const s = loadJalur(a.tokenId, a.pada - 60e3, a.pada + 6 * 3600e3);
  const i0 = indeksMasuk(s, a.pada + JEDA);
  if (i0 >= 0) langsung.push({ f: { a, waktu: a.pada } as Fitur, s, i0, tr: new Map() });
}
nilai("rugdalio — masuk seketika (replikasi)", "tanpa syarat struktur, masuk pada waktu alert", "solana", "alert + 45 dtk", langsung, true);
const rug10: Kand[] = [];
for (const a of rug) { const k = jadiKand(fiturTetap(a, 10)); if (k) rug10.push(k); }
nilai("rugdalio — tunggu 10 mnt", "tanpa syarat struktur, masuk 10 mnt sesudah alert", "solana", "+10 mnt", rug10, true);
// kontrol adil: alert yang SAMA dengan rug10 tetapi masuk seketika — memisahkan efek "menunggu" dari efek "liputan data"
const idRug10 = new Set(rug10.map((c) => c.f.a.id));
nilai("rugdalio — masuk seketika, subset sama dgn +10 mnt", "kontrol adil: alert identik dengan baris +10 mnt", "solana", "alert + 45 dtk", langsung.filter((c) => idRug10.has(c.f.a.id)), true);
nilai("rugdalio — tunggu 10 mnt & struktur tidak memburuk", "Δliq ≥ 0 dan Δholder ≥ 0", "solana", "+10 mnt", rug10.filter((c) => c.f.dLiq >= 0 && c.f.dHoldAbs >= 0), true);
nilai("rugdalio — tunggu 10 mnt & liq +3 %", "Δliq ≥ 0,03", "solana", "+10 mnt", rug10.filter((c) => c.f.dLiq >= 0.03), true);

// ── ringkasan
baris.sort((p, q) => q.tanpaTerbaik - p.tanpaTerbaik);
const utama = baris.filter((b) => b.dedupe);
const lolos = baris.filter((b) => b.lolos);
console.log(`\nDIUJI ${baris.length} kombinasi (${utama.length} dengan dedupe + ${baris.length - utama.length} tanpa dedupe); tiap kombinasi memilih exit terbaik dari ${GRID_EXIT.length} grid.`);
console.log(`LOLOS uji ketat: ${lolos.length ? lolos.map((b) => `${b.chain} ${b.masuk} ${b.nama}${b.dedupe ? "" : " [tanpa dedupe]"}`).join(" | ") : "TIDAK ADA"}`);
console.log(`total > 0 tapi gagal uji: ${baris.filter((b) => !b.lolos && b.total > 0).length}; tanpaTerbaik > 0: ${baris.filter((b) => b.tanpaTerbaik > 0).length}`);
const terbaik = utama.slice(0, 5);
console.log(`5 terbaik (dedupe): ${terbaik.map((b) => `${b.chain}/${b.masuk}/${b.nama} ${f1(b.tanpaTerbaik)}`).join(" | ")}`);

if (argN("tulis", 1) === 1) {
  const dir = path.join(process.cwd(), "docs", "riset");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "hasil-c.json"), JSON.stringify({
    keluarga: "C", judul: "Struktur on-chain sesudah atensi", dibuat: new Date().toISOString(),
    kini: KINI, hari: HARI, modal: MODAL, jedaMs: JEDA, chains: CHAINS, nMenit: N_LIST, pemicuMaksMenit: PEMICU_MAKS / 60e3,
    totalKombinasi: baris.length, lolos: lolos.length, catatanData, exitTersil: namaExit(EXIT_TETAP), tersil: tersilOut, kandidat: baris,
  }, null, 2));
  console.log(`\nditulis: docs/riset/hasil-c.json (${baris.length} baris)`);
}
