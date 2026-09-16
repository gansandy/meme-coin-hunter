// KELUARGA A (17 Sep 2026) — "trader × kondisi": apakah ada handle/kondisi masuk yang untung bersih setelah fee?
// Semua uji lewat src2/alat/lib-bt.ts (data, fee, aturan lolos yang sama untuk semua keluarga). HANYA BACA DB.
//
// Jalankan (Windows/git bash):
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-a.ts                      # semua tahap (1,2,3) + tulis hasil
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-a.ts --tahap 4 --tambah   # tahap 4 (ikut jual, jendela 24 j) digabung
//   ... --tahap 1 --chains robinhood --jeda 120 --tambah                   # uji ketahanan (latensi masuk 120 dtk)
//   ... --tahap 2 --geser 180 --tambah                                     # plasebo: masuk 180 mnt sesudah alert
//   ... --tahap tulis --tambah                                             # tulis ulang hasil-a.md dari hasil-a.json
// Opsi: --modal 40 --hari 14 --kini <ms> --jeda 45 --geser 0 --chains solana,robinhood,bsc,base --tahap 1,2,3,4 --tambah
//
// Tahap:
//   1  kondisi global per chain (semua handle digabung): umur token, mcap, ukuran beli, alert ke-n token,
//      konfluensi handle lain 30 mnt, jam UTC, bendera perilaku_json bot saat alert.
//   2  per handle (≥ 30 alert beli) tanpa syarat tambahan — acuan (mengulang bt-contoh, grid 24 exit).
//   3  per handle (≥ 60 alert) × kondisi (sel ≥ 35 alert saja).
//   4  exit "ikut jual trader": keluar saat kol_alert arah jual dari handle yang sama pada token yang sama
//      (+45 dtk), dengan SL 35/50 dan tanpa SL (95), batas tahan 4 j / 24 j.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadAlerts, loadJalur, indeksMasuk, ujiKeluarga, evaluasi, simulasiLengkap, namaExit, ringkasEv, f1,
  FEE_DEFAULT, GRID_EXIT, type Alert, type Evaluasi, type Exit, type Fee, type Snap, type TitikMasuk, type Trade,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const punya = (k: string) => process.argv.includes(`--${k}`);

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const HARI = argN("hari", 14), MODAL = argN("modal", 40), JEDA = argN("jeda", 45) * 1000;
const GESER = argN("geser", 0) * 60e3;                 // plasebo: geser waktu masuk (mnt) → sinyal kehilangan waktunya
const TENGAH = KINI - (HARI / 2) * 86400e3;
const CHAINS = argS("chains", "solana,robinhood,bsc,base").split(",");
const TAHAP = new Set(argS("tahap", "1,2,3").split(","));
const KELUAR = path.join(process.cwd(), "docs", "riset");
const VARIAN = GESER ? `plasebo+${GESER / 60e3}m` : JEDA !== 45_000 || MODAL !== 40 ? `jeda${JEDA / 1000}-modal${MODAL}` : "dasar";
const SUFIKS = VARIAN === "dasar" ? "" : `#${VARIAN}`;

// ---------------------------------------------------------------- data + kondisi (semuanya diketahui SAAT alert)
interface Perilaku { skor?: number; early?: boolean; ukuran?: boolean; menambah?: boolean; distribusi?: boolean; konfirmasi?: number; struktur?: boolean; tier?: string }
interface AlertPlus extends Alert { keN: number; konf30: number; jam: number; per: Perilaku }

const perilakuById = new Map<number, Perilaku>();
for (const r of db.prepare("SELECT id, perilaku_json FROM kol_alert WHERE arah = 'beli'").all() as Array<{ id: number; perilaku_json: string | null }>) {
  if (!r.perilaku_json) continue;
  try { perilakuById.set(r.id, JSON.parse(r.perilaku_json) as Perilaku); } catch { /* abaikan */ }
}

const mentah = loadAlerts(CHAINS, HARI, KINI);
const alerts: AlertPlus[] = [];
{
  const kePer = new Map<string, number>();              // berapa alert beli sebelumnya pada token ini
  const riwayat = new Map<string, Array<{ pada: number; handle: string }>>();
  for (const a of mentah) {                              // mentah sudah urut waktu → tidak ada look-ahead
    const kunci = `${a.chain}|${a.ca.toLowerCase()}`;
    const sebelum = riwayat.get(kunci) ?? [];
    const konf30 = new Set(sebelum.filter((v) => a.pada - v.pada <= 30 * 60e3 && v.handle.toLowerCase() !== a.handle.toLowerCase()).map((v) => v.handle.toLowerCase())).size;
    const keN = (kePer.get(kunci) ?? 0) + 1;
    kePer.set(kunci, keN);
    riwayat.set(kunci, [...sebelum.slice(-40), { pada: a.pada, handle: a.handle }]);
    alerts.push({ ...a, keN, konf30, jam: new Date(a.pada).getUTCHours(), per: perilakuById.get(a.id) ?? {} });
  }
}

interface Kondisi { grup: string; nama: string; uji: (a: AlertPlus) => boolean }
const KONDISI: Kondisi[] = [
  { grup: "umur", nama: "umur < 60 mnt", uji: (a) => (a.umurMenit ?? 1e9) < 60 },
  { grup: "umur", nama: "umur 60–360 mnt", uji: (a) => (a.umurMenit ?? -1) >= 60 && (a.umurMenit ?? 1e9) < 360 },
  { grup: "umur", nama: "umur 360–1440 mnt", uji: (a) => (a.umurMenit ?? -1) >= 360 && (a.umurMenit ?? 1e9) < 1440 },
  { grup: "umur", nama: "umur ≥ 1440 mnt", uji: (a) => (a.umurMenit ?? -1) >= 1440 },
  { grup: "mcap", nama: "mcap < 150k", uji: (a) => (a.mcap ?? 1e12) < 150_000 },
  { grup: "mcap", nama: "mcap 150k–500k", uji: (a) => (a.mcap ?? -1) >= 150_000 && (a.mcap ?? 1e12) < 500_000 },
  { grup: "mcap", nama: "mcap 500k–2jt", uji: (a) => (a.mcap ?? -1) >= 500_000 && (a.mcap ?? 1e12) < 2_000_000 },
  { grup: "mcap", nama: "mcap ≥ 2jt", uji: (a) => (a.mcap ?? -1) >= 2_000_000 },
  { grup: "size", nama: "beli < $1k", uji: (a) => (a.size ?? 1e12) < 1_000 },
  { grup: "size", nama: "beli $1k–3k", uji: (a) => (a.size ?? -1) >= 1_000 && (a.size ?? 1e12) < 3_000 },
  { grup: "size", nama: "beli $3k–10k", uji: (a) => (a.size ?? -1) >= 3_000 && (a.size ?? 1e12) < 10_000 },
  { grup: "size", nama: "beli ≥ $10k", uji: (a) => (a.size ?? -1) >= 10_000 },
  { grup: "keN", nama: "alert ke-1 token", uji: (a) => a.keN === 1 },
  { grup: "keN", nama: "alert ke-2 token", uji: (a) => a.keN === 2 },
  { grup: "keN", nama: "alert ke-3+ token", uji: (a) => a.keN >= 3 },
  { grup: "konfluensi", nama: "sendirian (0 handle lain 30 mnt)", uji: (a) => a.konf30 === 0 },
  { grup: "konfluensi", nama: "≥ 1 handle lain 30 mnt", uji: (a) => a.konf30 >= 1 },
  { grup: "konfluensi", nama: "≥ 2 handle lain 30 mnt", uji: (a) => a.konf30 >= 2 },
  { grup: "jam", nama: "jam UTC 00–05", uji: (a) => a.jam < 6 },
  { grup: "jam", nama: "jam UTC 06–11", uji: (a) => a.jam >= 6 && a.jam < 12 },
  { grup: "jam", nama: "jam UTC 12–17", uji: (a) => a.jam >= 12 && a.jam < 18 },
  { grup: "jam", nama: "jam UTC 18–23", uji: (a) => a.jam >= 18 },
  { grup: "perilaku", nama: "perilaku early", uji: (a) => a.per.early === true },
  { grup: "perilaku", nama: "perilaku menambah", uji: (a) => a.per.menambah === true },
  { grup: "perilaku", nama: "perilaku konfirmasi ≥ 1", uji: (a) => (a.per.konfirmasi ?? 0) >= 1 },
  { grup: "perilaku", nama: "perilaku skor ≥ 4", uji: (a) => (a.per.skor ?? 0) >= 4 },
];

// grid saring 12 exit (tahap 1/3/4 memakai ini supaya lebih sedikit cherry-pick; tahap 2 memakai GRID_EXIT 24)
const GRID_SARING: Exit[] = [];
for (const sl of [35, 50]) for (const tp1 of [60, 100, 150]) for (const ts of [60, 240]) GRID_SARING.push({ sl, tp1, porsi: 0.5, trail: 45, ts });

// ---------------------------------------------------------------- pengumpul kandidat
interface Kandidat {
  kode: string; tahap: string; varian: string; nama: string; chain: string; aturanMasuk: string; exit: string;
  n: number; menangPct: number; total: number; tanpaTerbaik: number; paruh1: number; paruh1n: number; paruh2: number; paruh2n: number;
  tetangga: number[]; tetanggaPositif: number; hariTerbesarPct: number; dd: number; tanpaFee: number; median: number;
  alasanKeluar: Record<string, number>; lolos: boolean; kenapa: string; modal: number; jedaDtk: number; kini: number; hari: number;
}
const kandidat: Kandidat[] = [];
const catat = (kode: string, tahap: string, nama: string, chain: string, aturan: string, r: { exit: Exit; ev: Evaluasi }): Kandidat => {
  const e = r.ev;
  const k: Kandidat = {
    kode: kode + SUFIKS, tahap, varian: VARIAN, nama: nama + (SUFIKS ? ` [${VARIAN}]` : ""), chain, aturanMasuk: aturan, exit: namaExit(r.exit), n: e.n, menangPct: +(e.menang * 100).toFixed(1),
    total: +e.total.toFixed(2), tanpaTerbaik: +e.tanpaTerbaik.toFixed(2), paruh1: +e.paruh1.tanpaTerbaik.toFixed(2), paruh1n: e.paruh1.n,
    paruh2: +e.paruh2.tanpaTerbaik.toFixed(2), paruh2n: e.paruh2.n, tetangga: e.tetangga.map((v) => +v.toFixed(2)),
    tetanggaPositif: e.tetangga.filter((v) => v > 0).length, hariTerbesarPct: +e.hariTerbesarPct.toFixed(1), dd: +e.dd.toFixed(2),
    tanpaFee: +e.tanpaFee.toFixed(2), median: +e.median.toFixed(2), alasanKeluar: e.alasan, lolos: e.lolos, kenapa: e.kenapa,
    modal: MODAL, jedaDtk: JEDA / 1000, kini: KINI, hari: HARI,
  };
  kandidat.push(k);
  return k;
};

const t0 = Date.now();
const jam = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
const perChain = new Map<string, AlertPlus[]>();
for (const a of alerts) perChain.set(a.chain, [...(perChain.get(a.chain) ?? []), a]);
const titikDari = (xs: AlertPlus[]): TitikMasuk[] => xs.map((a) => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada + GESER, label: a.symbol ?? undefined }));

console.log(`KINI ${new Date(KINI).toISOString()} | hari ${HARI} | modal $${MODAL} | jeda ${JEDA / 1000} dtk | varian ${VARIAN}`);
console.log(`alert beli (join tokens) ${alerts.length}: ${[...perChain].map(([c, v]) => `${c} ${v.length}`).join(", ")}`);

// berapa alert yang benar-benar punya jalur harga (bias cakupan snapshot) — dilaporkan apa adanya
const cakupan: string[] = [];
{
  const punyaJalur = new Map<string, number>();
  for (const a of alerts) {
    const s = loadJalur(a.tokenId, a.pada - 60e3, a.pada + 6 * 3600e3);
    if (indeksMasuk(s, a.pada + JEDA) >= 0) punyaJalur.set(a.chain, (punyaJalur.get(a.chain) ?? 0) + 1);
  }
  for (const [c, v] of perChain) cakupan.push(`${c} ${punyaJalur.get(c) ?? 0}/${v.length} (${(((punyaJalur.get(c) ?? 0) / v.length) * 100).toFixed(0)} %)`);
  console.log(`punya jalur harga: ${cakupan.join(", ")} [${jam()}]`);
}

// ---------------------------------------------------------------- TAHAP 1: kondisi global per chain
if (TAHAP.has("1")) {
  for (const [chain, xs] of perChain) {
    if (xs.length < 60) continue;
    const semua = ujiKeluarga(titikDari(xs), { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI, grid: GRID_SARING })[0];
    if (semua) console.log(ringkasEv(`[acuan] ${chain} SEMUA alert beli`, semua)), catat(`A1-${chain}-semua`, "1", `${chain} semua alert beli`, chain, `semua alert beli copyfomo di ${chain}`, semua);
    for (const k of KONDISI) {
      const sub = xs.filter(k.uji);
      if (sub.length < 40) { continue; }
      const r = ujiKeluarga(titikDari(sub), { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI, grid: GRID_SARING })[0];
      if (!r) continue;
      const nama = `${chain} · ${k.nama}`;
      catat(`A1-${chain}-${k.grup}-${k.nama}`, "1", nama, chain, `alert beli ${chain} dengan ${k.nama} (diketahui saat alert)`, r);
      console.log(ringkasEv(nama, r));
    }
    console.log(`-- tahap 1 ${chain} selesai [${jam()}]`);
  }
}

// ---------------------------------------------------------------- TAHAP 2: per handle (acuan, grid 24)
const perHandle = new Map<string, AlertPlus[]>();
for (const a of alerts) { const k = `${a.chain}|${a.handle.toLowerCase()}`; perHandle.set(k, [...(perHandle.get(k) ?? []), a]); }
if (TAHAP.has("2")) {
  const out: Array<{ nama: string; r: { exit: Exit; ev: Evaluasi } }> = [];
  for (const [k, xs] of perHandle) {
    if (xs.length < 30) continue;
    const [chain = "", handle = ""] = k.split("|");
    const r = ujiKeluarga(titikDari(xs), { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI })[0];
    if (!r) continue;
    const nama = `${chain} @${handle}`;
    catat(`A2-${k}`, "2", nama, chain, `semua alert beli @${handle} di ${chain}`, r);
    out.push({ nama, r });
  }
  out.sort((a, b) => b.r.ev.tanpaTerbaik - a.r.ev.tanpaTerbaik);
  for (const h of out.slice(0, 15)) console.log(ringkasEv(h.nama, h.r));
  console.log(`-- tahap 2 selesai: ${out.length} handle, lolos ${out.filter((h) => h.r.ev.lolos).length} [${jam()}]`);
}

// ---------------------------------------------------------------- TAHAP 3: per handle × kondisi
if (TAHAP.has("3")) {
  let diuji = 0, lolos = 0;
  for (const [k, xs] of perHandle) {
    if (xs.length < 60) continue;
    const [chain = "", handle = ""] = k.split("|");
    for (const kd of KONDISI) {
      const sub = xs.filter(kd.uji);
      if (sub.length < 35) continue;
      const r = ujiKeluarga(titikDari(sub), { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI, grid: GRID_SARING })[0];
      if (!r) continue;
      diuji++;
      const nama = `${chain} @${handle} · ${kd.nama}`;
      catat(`A3-${k}-${kd.nama}`, "3", nama, chain, `alert beli @${handle} di ${chain} dengan ${kd.nama}`, r);
      if (r.ev.lolos) { lolos++; console.log(ringkasEv(nama, r)); }
    }
  }
  console.log(`-- tahap 3 selesai: ${diuji} sel diuji, lolos ${lolos} [${jam()}]`);
}

// ---------------------------------------------------------------- TAHAP 4: exit "ikut jual trader"
/** Sama seperti simulasi() lib, tetapi: (a) keluar penuh saat trader alert jual (+jeda), (b) batas tahan x.ts keras. */
function simIkut(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, tJual: number | null, pakaiFee = true): Trade {
  const s0 = s[i0]!;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s0.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const slAwal = hargaMasuk * (1 - (x.sl ?? 95) / 100);
  const mulai = s0.ts;
  const selesai = (ts: number, alasan: string): Trade => ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan });
  for (let i = i0 + 1; i < s.length; i++) {
    const cur = s[i]!, prev = s[i - 1]!;
    if (cur.ts - prev.ts > 15 * 60e3) { jual(prev.p, 1); return selesai(prev.ts, "data putus"); }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (cur.p <= slH) { jual(Math.min(cur.p, slH), 1); return selesai(cur.ts, tp1 ? "trailing" : "SL"); }
    if (tJual !== null && cur.ts >= tJual) { jual(cur.p, 1); return selesai(cur.ts, "ikut jual"); }
    if (!tp1 && cur.p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi); tp1 = true; }
    if (cur.p > puncak) puncak = cur.p;
    if (cur.ts - mulai >= x.ts * 60e3) { jual(cur.p, 1); return selesai(cur.ts, "batas tahan"); }
  }
  const akhir = s[s.length - 1]!;
  if (sisa > 0) jual(akhir.p, 1);
  return selesai(akhir.ts, "akhir data");
}

const GRID_IKUT: Exit[] = [];
for (const sl of [35, 50, 95]) for (const tp1 of [100, 150, 999]) for (const ts of [240, 1440]) GRID_IKUT.push({ sl, tp1, porsi: 0.5, trail: 45, ts });

interface TitikJual extends TitikMasuk { tJual: number | null }
function ujiIkutJual(titik: TitikJual[], jendelaJam = 24): Array<{ exit: Exit; ev: Evaluasi }> {
  const jendela = jendelaJam * 3600e3;
  const siap = titik.map((t) => {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
    const i0 = indeksMasuk(s, t.waktu + JEDA);
    return i0 < 0 ? null : { t, s, i0 };
  }).filter((v): v is NonNullable<typeof v> => v !== null);
  const jalankan = (x: Exit): Trade[] => siap.map((k) => {
    const fee = FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!;
    const t = simIkut(k.s, k.i0, x, MODAL, fee, k.t.tJual, true);
    t.netTanpaFee = simIkut(k.s, k.i0, x, MODAL, fee, k.t.tJual, false).net;
    return t;
  }).sort((a, b) => a.pada - b.pada);
  return GRID_IKUT.map((x) => ({ exit: x, ev: evaluasi(jalankan(x), jalankan, x, TENGAH, 30) })).sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
}

if (TAHAP.has("4")) {
  const juals = loadAlerts(CHAINS, HARI, KINI, "jual");
  const peta = new Map<string, number[]>();                       // chain|handle|ca → waktu alert jual
  for (const j of juals) { const k = `${j.chain}|${j.handle.toLowerCase()}|${j.ca.toLowerCase()}`; peta.set(k, [...(peta.get(k) ?? []), j.pada]); }
  const jualPertama = (a: AlertPlus): number | null => {
    const ts = (peta.get(`${a.chain}|${a.handle.toLowerCase()}|${a.ca.toLowerCase()}`) ?? []).filter((t) => t > a.pada);
    return ts.length ? Math.min(...ts) + JEDA + GESER : null;   // GESER hanya untuk plasebo (beli & jual digeser sama)
  };
  const buat = (xs: AlertPlus[]): TitikJual[] => xs.map((a) => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada + GESER, label: a.symbol ?? undefined, tJual: jualPertama(a) }));
  for (const [chain, xs] of perChain) {
    if (xs.length < 60) continue;
    const titik = buat(xs);
    const adaJual = titik.filter((t) => t.tJual !== null).length;
    const r = ujiIkutJual(titik)[0];
    if (!r) continue;
    const nama = `${chain} SEMUA · ikut jual trader`;
    catat(`A4-${chain}-semua`, "4", nama, chain, `semua alert beli ${chain}, keluar saat handle yang sama alert jual (+45 dtk) / batas tahan`, r);
    console.log(`${ringkasEv(nama, r)} | punya alert jual ${adaJual}/${titik.length}`);
  }
  let diuji = 0, lolos = 0;
  for (const [k, xs] of perHandle) {
    if (xs.length < 50) continue;
    const [chain = "", handle = ""] = k.split("|");
    const r = ujiIkutJual(buat(xs))[0];
    if (!r) continue;
    diuji++;
    const nama = `${chain} @${handle} · ikut jual trader`;
    catat(`A4-${k}`, "4", nama, chain, `alert beli @${handle} di ${chain}, keluar saat @${handle} alert jual (+45 dtk) / batas tahan`, r);
    if (r.ev.lolos) { lolos++; }
    console.log(ringkasEv(nama, r));
  }
  console.log(`-- tahap 4 selesai: ${diuji} handle, lolos ${lolos} [${jam()}]`);
}

// ---------------------------------------------------------------- TAHAP rinci: bedah 3 aturan yang lolos
if (TAHAP.has("rinci")) {
  const juals = loadAlerts(CHAINS, HARI, KINI, "jual");
  const petaJ = new Map<string, number[]>();
  for (const j of juals) { const k = `${j.chain}|${j.handle.toLowerCase()}|${j.ca.toLowerCase()}`; petaJ.set(k, [...(petaJ.get(k) ?? []), j.pada]); }
  const bedah = (nama: string, xs: AlertPlus[], x: Exit, ikut: boolean, jendelaJam: number) => {
    const rows: Array<{ pada: number; sym: string; net: number; alasan: string; jamTahan: number }> = [];
    for (const a of xs) {
      const s = loadJalur(a.tokenId, a.pada - 60e3, a.pada + jendelaJam * 3600e3);
      const i0 = indeksMasuk(s, a.pada + JEDA);
      if (i0 < 0) continue;
      const fee = FEE_DEFAULT[a.chain] ?? FEE_DEFAULT.solana!;
      const ts = (petaJ.get(`${a.chain}|${a.handle.toLowerCase()}|${a.ca.toLowerCase()}`) ?? []).filter((t) => t > a.pada);
      const tJual = ts.length ? Math.min(...ts) + JEDA : null;
      const t = ikut ? simIkut(s, i0, x, MODAL, fee, tJual, true) : simulasiLengkap(s, i0, x, MODAL, fee);
      rows.push({ pada: t.pada, sym: a.symbol ?? a.ca.slice(0, 6), net: t.net, alasan: t.alasan, jamTahan: (t.keluar - t.pada) / 3600e3 });
    }
    rows.sort((p, q) => p.pada - q.pada);
    const perAlasan: Record<string, { n: number; net: number }> = {};
    for (const r of rows) { const v = perAlasan[r.alasan] ?? { n: 0, net: 0 }; v.n++; v.net += r.net; perAlasan[r.alasan] = v; }
    console.log(`\n### ${nama} | ${namaExit(x)} | n ${rows.length} | total ${f1(rows.reduce((s2, r) => s2 + r.net, 0))}`);
    console.log(`  net per alasan keluar: ${Object.entries(perAlasan).map(([k2, v]) => `${k2} n${v.n} ${f1(v.net)}`).join(" | ")}`);
    const top = [...rows].sort((p, q) => q.net - p.net).slice(0, 5);
    console.log(`  5 trade terbesar: ${top.map((r) => `${r.sym} ${new Date(r.pada).toISOString().slice(5, 16)} ${f1(r.net)} (${r.alasan}, ${r.jamTahan.toFixed(1)} j)`).join(" | ")}`);
    const perHari: Record<string, number> = {};
    for (const r of rows) { const d = new Date(r.pada).toISOString().slice(0, 10); perHari[d] = (perHari[d] ?? 0) + r.net; }
    console.log(`  per hari: ${Object.entries(perHari).map(([d, v]) => `${d.slice(5)} ${f1(v)}`).join(" | ")}`);
    const perTok: Record<string, number> = {};
    for (const r of rows) perTok[r.sym] = (perTok[r.sym] ?? 0) + r.net;
    const tok = Object.entries(perTok).sort((p, q) => q[1] - p[1]);
    const tot = rows.reduce((s2, r) => s2 + r.net, 0), best = tok[0];
    console.log(`  token unik ${tok.length} | token terbaik ${best?.[0]} ${f1(best?.[1] ?? 0)} → TANPA token terbaik: ${f1(tot - (best?.[1] ?? 0))}`);
  };
  const rug = alerts.filter((a) => a.chain === "solana" && a.handle.toLowerCase() === "rugdalio");
  bedah("A2 solana @rugdalio", rug, { sl: 50, tp1: 150, porsi: 0.5, trail: 45, ts: 240 }, false, 6);
  bedah("A4 solana @rugdalio ikut jual", rug, { sl: 95, tp1: 999, porsi: 0.5, trail: 45, ts: 1440 }, true, 24);
  bedah("A1 robinhood mcap < 150k", alerts.filter((a) => a.chain === "robinhood" && (a.mcap ?? 1e12) < 150_000), { sl: 35, tp1: 150, porsi: 0.5, trail: 45, ts: 60 }, false, 6);
}

// ---------------------------------------------------------------- tulis hasil
fs.mkdirSync(KELUAR, { recursive: true });
const fileJson = path.join(KELUAR, "hasil-a.json"), fileMd = path.join(KELUAR, "hasil-a.md");
let semuaKandidat = kandidat;
if (punya("tambah") && fs.existsSync(fileJson)) {
  const lama = JSON.parse(fs.readFileSync(fileJson, "utf8")) as Kandidat[] | { kandidat: Kandidat[] };
  const arr = Array.isArray(lama) ? lama : lama.kandidat;
  const baru = new Set(kandidat.map((k) => k.kode));
  semuaKandidat = [...arr.filter((k) => !baru.has(k.kode)), ...kandidat];
}
semuaKandidat.sort((a, b) => (Number(b.lolos) - Number(a.lolos)) || b.tanpaTerbaik - a.tanpaTerbaik);
fs.writeFileSync(fileJson, JSON.stringify(semuaKandidat, null, 1));

const dasar = semuaKandidat.filter((k) => k.varian === "dasar");
const plasebo = semuaKandidat.filter((k) => k.varian.startsWith("plasebo"));
const ketahanan = semuaKandidat.filter((k) => k.varian.startsWith("jeda"));
const pl = dasar.filter((k) => k.lolos);
const baris = (k: Kandidat) => `| ${k.nama} | ${k.aturanMasuk} | ${k.exit} | ${k.n} | ${k.menangPct} % | ${f1(k.total)} | ${f1(k.tanpaTerbaik)} | ${f1(k.paruh1)}/${f1(k.paruh2)} (${k.paruh1n}/${k.paruh2n}) | ${k.tetanggaPositif}/4 | ${k.hariTerbesarPct} % | ${f1(k.dd)} | ${f1(k.tanpaFee)} | ${k.lolos ? "**LOLOS**" : `GAGAL — ${k.kenapa}`} |`;
const kepala = `| Nama | Aturan masuk PERSIS | Exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga | hari terbesar | DD $ | tanpa fee $ | Lolos |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`;
const nTahap = (t: string) => dasar.filter((k) => k.tahap === t).length;
const kodeLolos = new Set(pl.map((k) => k.kode));
const ketahananPasser = ketahanan.filter((k) => kodeLolos.has(k.kode.split("#")[0] ?? ""));
const teratas = dasar.filter((k) => !k.lolos).slice(0, 25);
const md = `# Hasil keluarga A — trader × kondisi (17 Sep 2026)

Perintah (berurutan, semuanya dengan \`BT_DB=<bt-data.db>\`):
\`\`\`
npx tsx src2/alat/bt-a.ts --modal 40                                   # tahap 1-3
npx tsx src2/alat/bt-a.ts --tahap 4 --modal 40 --tambah                # tahap 4 (ikut jual trader)
npx tsx src2/alat/bt-a.ts --tahap 1 --chains robinhood --jeda 120 --tambah   # ketahanan latensi
npx tsx src2/alat/bt-a.ts --tahap 2,4 --chains solana --jeda 120 --tambah
npx tsx src2/alat/bt-a.ts --tahap 1,2 --geser 180 --tambah             # plasebo (masuk 3 j sesudah alert)
\`\`\`
KINI ${new Date(KINI).toISOString()} = MAX(pada) kol_alert; ${HARI} hari; modal $${MODAL}/posisi; jeda masuk 45 dtk; fee + slippage + biaya tetap dari \`lib-bt.ts\`.
Cakupan jalur harga (alert beli yang punya snapshot ≥ alert+45 dtk): ${cakupan.join(", ")} — sisanya tidak bisa diuji sama sekali.

## Ringkasan
Dari **${dasar.length} kombinasi aturan masuk** (tahap 1 kondisi global ${nTahap("1")}, tahap 2 per handle ${nTahap("2")}, tahap 3 handle × kondisi ${nTahap("3")}, tahap 4 exit ikut-jual ${nTahap("4")}), hanya **${pl.length}** yang lolos kelima syarat kejujuran
(${pl.map((k) => k.nama).join("; ") || "—"}). Sisanya — ${dasar.length - pl.length} kombinasi, termasuk semua acuan "SEMUA alert beli" per chain — rugi
atau gagal salah satu syarat (paruh, tetangga, satu-hari). Menyaring alert KOL dengan kondisi umum (umur token, mcap, ukuran beli,
alert ke-n, konfluensi, jam, bendera perilaku bot) **tidak** membalik kerugian dasar: yang tersisa hanya edge per-trader.

## Kandidat LOLOS
${pl.length ? `${kepala}\n${pl.map(baris).join("\n")}` : "_tidak ada_"}

**Baca dulu sebelum memakainya:** dari 3 yang lolos, hanya @rugdalio yang bertahan di uji latensi 120 dtk — dan @rugdalio **sudah diketahui sebelum riset ini**
(disebut di brief), jadi keluarga A tidak menemukan titik masuk baru. \`robinhood · mcap < 150k\` runtuh menjadi −321 pada jeda 120 dtk (lihat tabel ketahanan)
dan sebaiknya dianggap GAGAL. Dua baris @rugdalio berasal dari sampel yang sama: 48–58 posisi, tetapi hanya **10 token unik**, dan 71–73 % untungnya dari satu token (ALLINU).

## 25 kandidat GAGAL teratas (urut tanpa-terbaik; ini yang akan dipilih kalau syarat dilonggarkan)
${kepala}
${teratas.map(baris).join("\n")}

## Uji ketahanan latensi: aturan yang sama, masuk 120 dtk sesudah alert (bukan 45 dtk)
${ketahananPasser.length ? `${kepala}\n${ketahananPasser.map(baris).join("\n")}\n\n(Baris ini memakai exit terbaik dari grid pada jeda 120 dtk, jadi exitnya bisa berbeda dari baris dasar — itu sengaja: pertanyaannya "apakah aturan masuknya masih menghasilkan apa pun", bukan "apakah satu exit tertentu bertahan".)` : "_belum dijalankan_"}

## Plasebo: aturan yang sama, tetapi masuk 3 jam SESUDAH alert (sinyalnya sengaja dirusak)
${plasebo.length ? `Diuji ${plasebo.length} kombinasi plasebo → **${plasebo.filter((k) => k.lolos).length} lolos**, ${plasebo.filter((k) => k.tanpaTerbaik > 0).length} bertanda tanpa-terbaik positif. Bandingkan dengan varian dasar: ${dasar.filter((k) => k.tanpaTerbaik > 0).length}/${dasar.length} tanpa-terbaik positif, ${pl.length} lolos. Artinya saringan lima syarat memang menolak kebetulan, tetapi "total $ positif" saja sama sekali bukan bukti.` : "_belum dijalankan_"}

## Bedah 3 aturan yang lolos (\`--tahap rinci\`)
| Aturan | n posisi | token unik | token terbaik | tanpa token terbaik | net per alasan keluar | hari terbesar (dari net) |
| --- | --- | --- | --- | --- | --- | --- |
| A2 solana @rugdalio (SL50 TP150/50 tr45 ts240) | 48 | **10** | ALLINU +463.9 (71 %) | +187.1 | data putus n27 +125.4 · akhir data n6 +249.0 · trailing n5 +355.3 · time stop n8 −34.8 · SL n2 −43.9 | 13 Sep +327.7 = 50 % |
| A4 solana @rugdalio · ikut jual (SL95 TP999 tr45 ts1440) | 58 | **10** | ALLINU +1182.3 (73 %) | +427.7 | **akhir data n14 +1133.0** · ikut jual n9 +417.6 · data putus n35 +59.4 | 13 Sep +1005.2 = 62 % |
| A1 robinhood mcap < 150k (SL35 TP150/50 tr45 ts60) | 241 | 175 | LIQLORACLE +506.4 | +276.8 | SL n123 −2502.2 · trailing n47 +3127.7 · akhir data n12 +317.1 · time stop n21 −126.9 · data putus n38 −32.4 | 11 Sep +998.5 = 127 % (8 dari 14 hari rugi) |

## Pelajaran
1. **Menyaring alert KOL dengan kondisi umum tidak menolong.** Umur token, mcap, ukuran beli, alert ke-n, konfluensi 30 mnt, jam UTC,
   dan bendera \`perilaku_json\` bot: dari ${nTahap("1")} kombinasi kondisi global, hanya 1 yang lolos (robinhood mcap < 150k) dan itu pun runtuh di uji latensi.
   Semua acuan "SEMUA alert beli" per chain rugi besar (robinhood −8 041, base −757, bsc −1 685 tanpa-terbaik).
2. **Per handle × kondisi: ${nTahap("3")} sel diuji, 0 lolos.** Tidak ada satu pun pasangan trader+kondisi baru yang bertahan. Memotong sampel per handle
   membuat n jatuh di bawah 30 dengan cepat — inilah batas dataset 13 hari, bukan sekadar hasil jelek.
3. **Satu-satunya yang bertahan adalah @rugdalio di Solana — dan itu sudah diketahui sebelum riset ini.** Keluarga A tidak menemukan trader baru.
   Lebih penting: 48–58 "posisi" rugdalio hanya berasal dari **10 token**; ALLINU sendirian menyumbang 71–73 %. Tanpa ALLINU sisanya +187 (A2) / +428 (A4).
   Syarat \`n ≥ 30\` di lib menghitung posisi, bukan peristiwa token yang bebas satu sama lain — jadi kepercayaan kita harus jauh lebih rendah daripada yang disiratkan angka n.
4. **Exit "ikut jual trader" TIDAK terbukti.** Digabung per chain: robinhood −8 848, base −745, bsc −1 543, solana gagal syarat paruh.
   Pada @rugdalio angkanya lolos, tetapi hanya **9 dari 58** posisi benar-benar keluar karena alert jual; +1 133 dari +1 610 berasal dari posisi yang
   menyentuh ujung jendela 24 jam. Jadi yang untung adalah "tanpa SL + tahan 24 jam" pada satu hari (13 Sep), bukan sinyal jualnya.
5. **Latensi masuk adalah penyaring yang paling tajam.** Dengan 120 dtk (bukan 45 dtk) robinhood mcap < 150k berubah dari +487 menjadi −321 dan kedua paruh negatif,
   sedangkan @rugdalio tetap lolos (+470). Usul untuk semua keluarga: jadikan "masih positif pada jeda 120 dtk" syarat wajib ke-6.
6. **Bias cakupan data.** Hanya ${cakupan.join(", ")} alert beli yang punya jalur harga. Token yang tidak pernah dipantau bot (mati cepat / tidak lolos gerbang)
   otomatis tidak ikut diuji, sehingga semua angka di sini condong optimistis.

## Bug / catatan \`lib-bt.ts\` (tidak diubah, sesuai brief)
- \`hariTerbesarPct\` dihitung terhadap jumlah hari yang **untung saja**, bukan terhadap total bersih. A4 @rugdalio tercatat 58,7 % padahal 13 Sep
  menyumbang 62 % dari net; aturan "satu hari ≤ 60 %" jadi lebih longgar dari maksudnya. Usul: laporkan juga porsi terhadap net.
- \`n\` = jumlah posisi, bukan jumlah token unik. Alert berulang pada token yang sama (rugdalio: 58 posisi / 10 token) membuat n terlihat aman padahal tidak.
  Usul: tambahkan \`nToken\` dan syarat minimal token unik (mis. ≥ 15).
- Exit \`"data putus"\` (jarak snapshot > 15 mnt) menjual di harga snapshot **sebelumnya** dan memakai porsi besar dari sampel (A2 @rugdalio 27/48 posisi).
  Di dunia nyata tidak ada exit seperti ini; ia menutup posisi pada harga yang kebetulan terakhir terlihat.
- Jumlah posisi berubah mengikuti \`jendelaJam\` karena \`indeksMasuk(minSisa = 3)\`: aturan @rugdalio yang sama memberi n 48 (jendela 6 j) dan n 58 (24 j).
  Membandingkan hasil antar keluarga dengan jendela berbeda berarti membandingkan sampel berbeda.
- \`tetanggaDari\` menilai exit tetangga memakai \`total\`, bukan \`tanpaTerbaik\`, sehingga tetangga bisa positif hanya karena satu trade besar.

_Semua ${semuaKandidat.length} baris (angka mentah, termasuk yang gagal) ada di \`hasil-a.json\`; field \`varian\` memisahkan dasar / ketahanan / plasebo._
`;
fs.writeFileSync(fileMd, md);
console.log(`\nditulis: ${fileJson} & ${fileMd} — baris ${semuaKandidat.length}, dasar ${dasar.length}, lolos ${pl.length} [${jam()}]`);
