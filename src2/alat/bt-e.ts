// KELUARGA E — rekayasa exit & sizing (17 Sep 2026).
// Tiga titik masuk (rugdalio Solana + 2 terkuat lain dari data) × 4 mesin exit:
//   1) baku lib (SL / TP1 jual porsi / trailing / time stop)      — pembanding
//   2) tangga 25/25/25/25 (TP1, TP1×2,5, TP1×5, sisa trailing)
//   3) trailing bertingkat (trail menyempit seiring naiknya puncak)
//   4) ikut jual trader (keluar saat kol_alert arah jual dari handle yang sama), dengan/tanpa SL
// + re-entry sesudah TP (sekali), + simulasi saldo $40 dengan 25 % / 50 % per posisi urut waktu.
//
// Model fee/slippage/SL PERSIS seperti src2/alat/lib-bt.ts (tiap jual bayar biaya tetap lagi).
// Evaluasi selalu lewat evaluasi() dari lib supaya sebanding dengan keluarga lain. HANYA BACA.
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-e.ts --modal 40
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadAlerts, loadJalur, indeksMasuk, ujiKeluarga, evaluasi, namaExit, ringkasEv, FEE_DEFAULT, GRID_EXIT,
  type Alert, type Evaluasi, type Exit, type Fee, type Snap, type TitikMasuk, type Trade,
} from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const db = bukaDb();
const KINI = arg("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = 14, MODAL = arg("modal", 40), JEDA = 45_000, JENDELA_JAM = arg("jendela", 6);
const TENGAH = KINI - (HARI / 2) * 86400e3;

// ───────────────────────────── titik masuk ─────────────────────────────
interface TitikE extends TitikMasuk { handle: string; ca: string; waktuJual: number | null }

const beli = loadAlerts(["solana", "robinhood"], HARI, KINI, "beli");
const jual = db.prepare(
  `SELECT a.pada, lower(a.handle) handle, a.chain, lower(a.ca) ca FROM kol_alert a
    WHERE a.arah = 'jual' AND a.pada > ? AND a.pada <= ? ORDER BY a.pada`,
).all(KINI - HARI * 86400e3, KINI) as Array<{ pada: number; handle: string; chain: string; ca: string }>;
const idxJual = new Map<string, number[]>();
for (const j of jual) { const k = `${j.chain}|${j.handle}|${j.ca}`; idxJual.set(k, [...(idxJual.get(k) ?? []), j.pada]); }
const jualSesudah = (a: Alert): number | null => {
  const l = idxJual.get(`${a.chain}|${a.handle.toLowerCase()}|${a.ca.toLowerCase()}`) ?? [];
  return l.find((p) => p > a.pada) ?? null;
};
const tm = (a: Alert): TitikE => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada, label: a.symbol ?? undefined, handle: a.handle.toLowerCase(), ca: a.ca.toLowerCase(), waktuJual: jualSesudah(a) });

const TITIK: Array<{ kode: string; nama: string; aturan: string; titik: TitikE[] }> = [
  {
    kode: "E1", nama: "rugdalio Solana",
    aturan: "kol_alert arah=beli, chain=solana, handle=RugDalio; masuk di snapshot pertama ≥ alert + 45 dtk",
    titik: beli.filter((a) => a.chain === "solana" && a.handle.toLowerCase() === "rugdalio").map(tm),
  },
  {
    kode: "E2", nama: "Robinhood mcap < $200k",
    aturan: "kol_alert arah=beli, chain=robinhood, mcap_usd < 200.000 (mcap pada alert, bukan kemudian); masuk di snapshot pertama ≥ alert + 45 dtk",
    titik: beli.filter((a) => a.chain === "robinhood" && (a.mcap ?? -1) >= 0 && (a.mcap ?? 1e12) < 2e5).map(tm),
  },
  {
    kode: "E3", nama: "frankdegods Solana",
    aturan: "kol_alert arah=beli, chain=solana, handle=frankdegods; masuk di snapshot pertama ≥ alert + 45 dtk",
    titik: beli.filter((a) => a.chain === "solana" && a.handle.toLowerCase() === "frankdegods").map(tm),
  },
];

// ───────────────────────────── mesin exit sendiri ─────────────────────────────
// Rencana exit: superset dari Exit lib supaya tetangga (tetanggaDari) tetap bermakna.
type Mesin = "baku" | "tahan" | "tangga" | "bertingkat" | "ikutjual" | "ikutjual-murni";
interface TradeE extends Trade { iKeluar: number; hargaKeluar: number }

/** trailing bertingkat: makin tinggi puncak, makin ketat trailing. */
const trailTier = (kelipatanPuncak: number, base: number) =>
  Math.max(15, kelipatanPuncak < 1.5 ? base + 15 : kelipatanPuncak < 3 ? base : kelipatanPuncak < 6 ? base - 10 : base - 15);

/**
 * Satu posisi dengan mesin exit keluarga E. Model biaya identik lib-bt:
 * masuk kena slippage + pct + tetap; tiap jual kena slippage + pct + tetap (jadi tangga 4 anak = 4× biaya tetap).
 */
function simE(s: Snap[], i0: number, x: Exit, mesin: Mesin, modal: number, fee: Fee, waktuJual: number | null, pakaiFee = true): TradeE {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  const qtyAwal = (modal - modal * pct - tetap) / hargaMasuk;
  let sisa = qtyAwal, kas = 0, puncak = hargaMasuk, anak = 0;
  const jualQ = (h: number, q: number) => { const qq = Math.min(q, sisa); kas += qq * h * (1 - slip) * (1 - pct) - tetap; sisa -= qq; };
  const slAwal = x.sl === null ? 0 : hargaMasuk * (1 - x.sl / 100);
  const mulai = s[i0]!.ts;
  const selesai = (i: number, alasan: string): TradeE => ({ pada: mulai, keluar: s[i]!.ts, net: kas - modal, netTanpaFee: 0, alasan, iKeluar: i, hargaKeluar: s[i]!.p });
  // tangga: 25 % di TP1, 25 % di TP1×2,5, 25 % di TP1×5, sisa 25 % trailing; bertingkat: tanpa TP, trailing menyempit
  const rung = mesin === "tangga" ? [x.tp1, x.tp1 * 2.5, x.tp1 * 5] : mesin === "bertingkat" || mesin === "tahan" ? [] : [x.tp1];
  const porsiRung = mesin === "tangga" ? 0.25 : x.porsi;
  const ambang = hargaMasuk * (1 + x.tp1 / 100);
  let naik = false; // padanan flag `tp1` di lib: sudah kena TP1 / sudah terkunci trailing

  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jualQ(s[i - 1]!.p, sisa); return selesai(i - 1, "data putus"); }
    if (waktuJual !== null && ts >= waktuJual + JEDA) { jualQ(p, sisa); return selesai(i, "ikut jual trader"); }
    if (mesin === "bertingkat" && puncak >= ambang) naik = true;
    // batas bawah
    let slH = slAwal;
    if (naik) slH = Math.max(hargaMasuk, puncak * (1 - (mesin === "bertingkat" ? trailTier(puncak / hargaMasuk, x.trail) : x.trail) / 100));
    if (slH > 0 && p <= slH) { jualQ(Math.min(p, slH), sisa); return selesai(i, naik ? "trailing" : "SL"); }
    // tangga TP
    while (anak < rung.length && p >= hargaMasuk * (1 + rung[anak]! / 100)) {
      jualQ(hargaMasuk * (1 + rung[anak]! / 100), qtyAwal * porsiRung); anak++; naik = true;
      if (sisa <= 1e-12) return selesai(i, "tangga habis");
    }
    if (p > puncak) puncak = p;
    if (mesin === "bertingkat" && puncak >= ambang) naik = true;
    if (!naik && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jualQ(p, sisa); return selesai(i, "time stop"); }
  }
  if (sisa > 0) jualQ(s[s.length - 1]!.p, sisa);
  return selesai(s.length - 1, "akhir data");
}

// ───────────────────────────── penjalan satu titik masuk × satu mesin ─────────────────────────────
interface Siap { t: TitikE; s: Snap[]; i0: number; fee: Fee }
function siapkan(titik: TitikE[]): Siap[] {
  const jendela = JENDELA_JAM * 3600e3;
  return titik.map((t) => {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
    const i0 = indeksMasuk(s, t.waktu + JEDA);
    return i0 < 0 ? null : { t, s, i0, fee: FEE_DEFAULT[t.chain] ?? FEE_DEFAULT.solana! };
  }).filter((v): v is Siap => v !== null);
}

/** Satu posisi + (opsional) satu re-entry sesudah keluar UNTUNG lewat TP/trailing. */
function posisi(k: Siap, x: Exit, mesin: Mesin, modal: number, reentry: boolean, pakaiFee = true): TradeE[] {
  const wj = mesin === "ikutjual" || mesin === "ikutjual-murni" ? k.t.waktuJual : null;
  const a = simE(k.s, k.i0, x, mesin, modal, k.fee, wj, pakaiFee);
  if (!reentry || a.net <= 0 || !["trailing", "tangga habis", "ikut jual trader"].includes(a.alasan)) return [a];
  // re-entry mekanis: snapshot pertama ≥ keluar + 15 mnt yang harganya ≥ harga keluar (momentum lanjut), sekali saja
  const j = k.s.findIndex((p, i) => i > a.iKeluar && p.ts >= a.keluar + 15 * 60e3 && p.p >= a.hargaKeluar);
  if (j < 0 || k.s.length - j < 3) return [a];
  const b = simE(k.s, j, x, mesin, modal, k.fee, wj !== null && wj > k.s[j]!.ts ? wj : null, pakaiFee);
  return [a, b];
}

function jalankan(siap: Siap[], mesin: Mesin, modal: number, reentry: boolean) {
  return (x: Exit): Trade[] => {
    const out: Trade[] = [];
    for (const k of siap) {
      const dgn = posisi(k, x, mesin, modal, reentry, true);
      const tanpa = posisi(k, x, mesin, modal, reentry, false);
      dgn.forEach((t, i) => { t.netTanpaFee = tanpa[i]?.net ?? 0; out.push(t); });
    }
    return out.sort((a, b) => a.pada - b.pada);
  };
}

// grid per mesin (tetanggaDari lib memakai sl / tp1 / trail / ts, jadi keempatnya harus bermakna)
const GRID: Record<Mesin, Exit[]> = { baku: [...GRID_EXIT], tahan: [], tangga: [], bertingkat: [], ikutjual: [], "ikutjual-murni": [] };
for (const sl of [null, 35, 50]) GRID.tahan.push({ sl, tp1: 1e6, porsi: 1, trail: 100, ts: 1440 }); // kontrol: diam saja
for (const sl of [35, 50]) for (const tp1 of [50, 60, 80, 100]) for (const trail of [30, 45]) for (const ts of [60, 240]) GRID.tangga.push({ sl, tp1, porsi: 0.25, trail, ts });
for (const sl of [25, 35, 50]) for (const tp1 of [40, 60, 100]) for (const trail of [30, 40, 50]) for (const ts of [60, 240]) GRID.bertingkat.push({ sl, tp1, porsi: 1, trail, ts });
for (const sl of [35, 50]) for (const tp1 of [60, 100, 150]) for (const trail of [30, 45]) for (const ts of [60, 240]) GRID.ikutjual.push({ sl, tp1, porsi: 0.5, trail, ts });
for (const ts of [60, 240, 1440]) for (const tp1 of [1e6]) GRID["ikutjual-murni"].push({ sl: null, tp1, porsi: 1, trail: 100, ts });

// ───────────────────────────── simulasi saldo ─────────────────────────────
interface Saldo { pct: number; batas: number | null; awal: number; akhir: number; terendah: number; rugiBeruntun: number; nAmbil: number; nLewat: number; maxKonkuren: number; sizeMaks: number }
/**
 * Saldo urut waktu dari $40: ukuran posisi = pct × ekuitas (kas + modal posisi terbuka), dibatasi kas bebas
 * (jadi 25 % ⇒ paling banyak 4 posisi bersamaan, 50 % ⇒ 2). Kas DIKURANGI saat masuk dan dikembalikan + net saat keluar.
 * `batas` = batas atas ukuran posisi dalam USD (model slippage 1,5 % hanya masuk akal untuk posisi kecil); null = tanpa batas.
 * Sinyal yang datang saat kas < $5 dilewat (nLewat) — itulah biaya nyata dari modal kecil.
 */
function simulasiSaldo(siap: Siap[], x: Exit, mesin: Mesin, reentry: boolean, pct: number, awal = 40, batas: number | null = null): Saldo {
  const urut = [...siap].sort((a, b) => a.t.waktu - b.t.waktu);
  let kas = awal, terbuka: Array<{ tutup: number; biaya: number; net: number }> = [];
  const tutupSemua: Array<{ tutup: number; net: number }> = [];
  let nAmbil = 0, nLewat = 0, maxKonkuren = 0, sizeMaks = 0;
  const panen = (sampai: number) => {
    for (const o of terbuka.filter((o) => o.tutup <= sampai)) { kas += o.biaya + o.net; tutupSemua.push({ tutup: o.tutup, net: o.net }); }
    terbuka = terbuka.filter((o) => o.tutup > sampai);
  };
  for (const k of urut) {
    panen(k.t.waktu);
    const ekuitas = kas + terbuka.reduce((a, b) => a + b.biaya, 0);
    let size = Math.min(pct * ekuitas, kas);
    if (batas !== null) size = Math.min(size, batas);
    if (!(size >= 5)) { nLewat++; continue; }
    const tr = posisi(k, x, mesin, size, reentry, true);
    nAmbil++; sizeMaks = Math.max(sizeMaks, size);
    // re-entry memakai kembali kas slot yang sama sesudah posisi pertama tutup (modal re-entry = size awal, konservatif)
    let net = 0, tutup = tr[0]!.keluar;
    for (const t of tr) { net += t.net; tutup = Math.max(tutup, t.keluar); }
    kas -= size;                                   // kas terkunci sampai posisi tutup
    terbuka.push({ tutup, biaya: size, net });
    maxKonkuren = Math.max(maxKonkuren, terbuka.length);
  }
  panen(Infinity);
  tutupSemua.sort((a, b) => a.tutup - b.tutup);
  let ek = awal, terendah = awal, beruntun = 0, maxBeruntun = 0;
  for (const t of tutupSemua) {
    ek += t.net; terendah = Math.min(terendah, ek);
    if (t.net < 0) { beruntun++; maxBeruntun = Math.max(maxBeruntun, beruntun); } else beruntun = 0;
  }
  return { pct, batas, awal, akhir: ek, terendah, rugiBeruntun: maxBeruntun, nAmbil, nLewat, maxKonkuren, sizeMaks };
}

// ───────────────────────────── jalan ─────────────────────────────
interface Kandidat {
  kode: string; titikMasuk: string; aturanMasuk: string; mesin: string; reentry: boolean; exit: string;
  n: number; menangPct: number; total: number; tanpaTerbaik: number; median: number; paruh1: number; paruh2: number;
  paruh1n: number; paruh2n: number; tetangga: number[]; hariTerbesarPct: number; dd: number; tanpaFee: number;
  alasan: Record<string, number>; lolos: boolean; kenapa: string; saldo?: Saldo[];
}
const kandidat: Kandidat[] = [];
const baris: string[] = [];
const ringkasMesin: Record<string, { positif: number; total: number }> = {};

const catat = (kode: string, nama: string, aturan: string, mesin: string, reentry: boolean, x: Exit, ev: Evaluasi): Kandidat => ({
  kode, titikMasuk: nama, aturanMasuk: aturan, mesin, reentry, exit: namaExit(x),
  n: ev.n, menangPct: +(ev.menang * 100).toFixed(1), total: +ev.total.toFixed(2), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2),
  median: +ev.median.toFixed(2), paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2),
  paruh1n: ev.paruh1.n, paruh2n: ev.paruh2.n, tetangga: ev.tetangga.map((v) => +v.toFixed(2)),
  hariTerbesarPct: +ev.hariTerbesarPct.toFixed(1), dd: +ev.dd.toFixed(2), tanpaFee: +ev.tanpaFee.toFixed(2),
  alasan: ev.alasan, lolos: ev.lolos, kenapa: ev.kenapa,
});

for (const T of TITIK) {
  console.log(`\n══ ${T.kode} ${T.nama} — ${T.titik.length} alert`);
  const siap = siapkan(T.titik);
  console.log(`   titik masuk terpakai (ada jalur harga): ${siap.length}; punya alert jual handle sama: ${siap.filter((k) => k.t.waktuJual).length}`);

  // 0) pembanding: mesin baku lib
  const baku = ujiKeluarga(T.titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI, jendelaJam: JENDELA_JAM })[0]!;
  console.log("   " + ringkasEv(`${T.kode} baku-lib`, baku));
  kandidat.push(catat(T.kode, T.nama, T.aturan, "baku lib (SL/TP1 50 %/trailing)", false, baku.exit, baku.ev));
  baris.push(ringkasEv(`${T.kode} baku-lib`, baku));

  for (const mesin of ["baku", "tahan", "tangga", "bertingkat", "ikutjual", "ikutjual-murni"] as Mesin[]) {
    for (const reentry of [false, true]) {
      const run = jalankan(siap, mesin, MODAL, reentry);
      const hasil = GRID[mesin].map((x) => ({ exit: x, ev: evaluasi(run(x), run, x, TENGAH, 30) })).sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
      const kunci = `${mesin}${reentry ? "+re" : ""}`;
      const pos = hasil.filter((h) => h.ev.tanpaTerbaik > 0).length;
      ringkasMesin[kunci] = { positif: (ringkasMesin[kunci]?.positif ?? 0) + pos, total: (ringkasMesin[kunci]?.total ?? 0) + hasil.length };
      const b = hasil[0]!;
      const nm = `${T.kode} ${kunci}`;
      console.log(`   ${ringkasEv(nm, b)}  [${pos}/${hasil.length} kombinasi tanpaTerbaik > 0]`);
      baris.push(`${ringkasEv(nm, b)} | ${pos}/${hasil.length} kombinasi tanpaTerbaik > 0`);
      const k = catat(T.kode, T.nama, T.aturan, kunci, reentry, b.exit, b.ev);
      (k as Kandidat & { kombinasiPositif: string }).kombinasiPositif = `${pos}/${hasil.length}`;
      // simulasi saldo hanya untuk exit terbaik tiap mesin
      k.saldo = [[0.25, null], [0.5, null], [0.25, 100], [0.5, 100]].map(([p, bt]) => simulasiSaldo(siap, b.exit, mesin, reentry, p as number, 40, bt as number | null));
      kandidat.push(k);
      for (const s of k.saldo) console.log(`      saldo ${Math.round(s.pct * 100)} %${s.batas ? ` (batas $${s.batas})` : ""}: akhir $${s.akhir.toFixed(2)} terendah $${s.terendah.toFixed(2)} rugi beruntun ${s.rugiBeruntun} ambil ${s.nAmbil} lewat ${s.nLewat} konkuren maks ${s.maxKonkuren} size maks $${s.sizeMaks.toFixed(0)}`);
    }
  }
  // saldo untuk mesin baku (pakai simE "tangga" tidak sama → pakai grid lib lewat mesin tangga porsi 0.5? → dilewati, ditandai)
}

// ── uji sensitivitas jendela pengamatan ──
// Mesin "tahan" mengalahkan semua exit rekayasa; itu bisa berarti edge-nya hanya "harga 6 jam sesudah alert lebih tinggi".
// Kalau begitu hasilnya harus berubah drastis bila jendela diubah. Uji 2 / 6 / 24 jam pada exit terbaik tiap titik masuk.
interface Sens { kode: string; mesin: string; jendelaJam: number; n: number; total: number; tanpaTerbaik: number; paruh1: number; paruh2: number; hariTerbesarPct: number; lolos: boolean; kenapa: string }
const sensitivitas: Sens[] = [];
const rencanaSens: Array<{ mesin: Mesin; x: Exit }> = [
  { mesin: "tahan", x: { sl: null, tp1: 1e6, porsi: 1, trail: 100, ts: 1440 } },
  { mesin: "tahan", x: { sl: 50, tp1: 1e6, porsi: 1, trail: 100, ts: 1440 } },
  { mesin: "baku", x: { sl: 50, tp1: 150, porsi: 0.5, trail: 45, ts: 240 } },
  { mesin: "bertingkat", x: { sl: 35, tp1: 100, porsi: 1, trail: 40, ts: 240 } },
  { mesin: "ikutjual-murni", x: { sl: null, tp1: 1e6, porsi: 1, trail: 100, ts: 1440 } },
];
console.log(`
sensitivitas jendela pengamatan (exit tetap, jendela 2 / 6 / 24 jam):`);
for (const T of TITIK) {
  for (const jam of [2, 6, 24]) {
    const jendela = jam * 3600e3;
    const siap = T.titik.map((t) => {
      const ss = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
      const i0 = indeksMasuk(ss, t.waktu + JEDA);
      return i0 < 0 ? null : { t, s: ss, i0, fee: FEE_DEFAULT[t.chain] ?? FEE_DEFAULT.solana! };
    }).filter((v): v is Siap => v !== null);
    for (const r of rencanaSens) {
      const run = jalankan(siap, r.mesin, MODAL, false);
      const ev = evaluasi(run(r.x), run, r.x, TENGAH, 30);
      const nm = `${r.mesin} ${namaExit(r.x)}`;
      sensitivitas.push({ kode: T.kode, mesin: nm, jendelaJam: jam, n: ev.n, total: +ev.total.toFixed(2), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2), paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2), hariTerbesarPct: +ev.hariTerbesarPct.toFixed(1), lolos: ev.lolos, kenapa: ev.kenapa });
      console.log(`  ${T.kode} ${jam}j ${nm} | n ${ev.n} total ${ev.total.toFixed(1)} tanpaTerbaik ${ev.tanpaTerbaik.toFixed(1)} paruh ${ev.paruh1.tanpaTerbaik.toFixed(1)}/${ev.paruh2.tanpaTerbaik.toFixed(1)} | ${ev.kenapa}`);
    }
  }
}

// ── pemeriksaan artefak "data putus" ──
// simulasi() lib menutup posisi di harga terakhir sebelum jeda snapshot > 15 mnt. Kalau untung hanya datang dari
// posisi yang ditutup begitu, angkanya artefak umpan data, bukan aturan yang bisa dijalankan.
interface Artefak { kode: string; mesin: string; exit: string; perAlasan: Record<string, { n: number; net: number }>; nJalurUtuh: number; netJalurUtuh: number }
const artefak: Artefak[] = [];
console.log(`
pemeriksaan artefak data putus (net per alasan keluar):`);
for (const T of TITIK) {
  const siap = siapkan(T.titik);
  const utuh = (k: Siap) => { for (let i = k.i0 + 1; i < k.s.length; i++) if (k.s[i]!.ts - k.s[i - 1]!.ts > 15 * 60e3) return false; return k.s[k.s.length - 1]!.ts - k.t.waktu >= (JENDELA_JAM - 0.5) * 3600e3; };
  for (const r of [{ mesin: "tahan" as Mesin, x: { sl: null, tp1: 1e6, porsi: 1, trail: 100, ts: 1440 } as Exit }, { mesin: "baku" as Mesin, x: { sl: 50, tp1: 150, porsi: 0.5, trail: 45, ts: 240 } as Exit }]) {
    const perAlasan: Record<string, { n: number; net: number }> = {};
    let nU = 0, netU = 0;
    for (const k of siap) {
      const t = posisi(k, r.x, r.mesin, MODAL, false, true)[0]!;
      const a = (perAlasan[t.alasan] ??= { n: 0, net: 0 }); a.n++; a.net = +(a.net + t.net).toFixed(2);
      if (utuh(k)) { nU++; netU += t.net; }
    }
    artefak.push({ kode: T.kode, mesin: r.mesin, exit: namaExit(r.x), perAlasan, nJalurUtuh: nU, netJalurUtuh: +netU.toFixed(2) });
    console.log(`  ${T.kode} ${r.mesin} ${namaExit(r.x)} | ` + Object.entries(perAlasan).map(([a, v]) => `${a}: n ${v.n} net ${v.net.toFixed(1)}`).join(" | ") + ` || jalur utuh (tanpa jeda > 15 mnt, penuh ${JENDELA_JAM} j): n ${nU} net ${netU.toFixed(1)}`);
  }
}

kandidat.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const dir = path.join(process.cwd(), "docs", "riset");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "hasil-e.json"), JSON.stringify({
  dibuat: new Date().toISOString(), kini: KINI, hari: HARI, modal: MODAL, jeda: JEDA, jendelaJam: JENDELA_JAM,
  ringkasMesin, sensitivitas, artefak, kandidat,
}, null, 2));
console.log(`\nringkas mesin (kombinasi dengan tanpaTerbaik > 0, semua titik masuk digabung):`);
for (const [k, v] of Object.entries(ringkasMesin)) console.log(`  ${k}: ${v.positif}/${v.total}`);
console.log(`\nLOLOS: ${kandidat.filter((k) => k.lolos).map((k) => `${k.kode} ${k.mesin}`).join(", ") || "tidak ada"}`);
console.log(`hasil-e.json ditulis (${kandidat.length} kandidat).`);
