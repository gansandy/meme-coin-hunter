// BT KELUARGA F — ARC RADAR (17 Sep 2026). Pelaksana: agen Opus keluarga F.
//
// Tiga keluarga sinyal di atas ember 5 menit radar Arc (arc_pool_5m) dengan fee LP nyata per pool (arc_pool.fee_ppm),
// hanya pool fee ≤ 1 %:
//   F1 "breakout jam pertama"  — token muda, naik X % dalam 15 menit dengan volume ≥ V (opsional beli > jual);
//   F2 "pullback"             — sesudah lari ≥ R %, harga turun ke pita tertentu dari puncak, ember terakhir hijau;
//   F3 "beli wallet terpantau" — arc_trader.detail_json per jendela; wallet disaring (bot/berulang/untung/KOL fomo_wallet).
//
// Kejujuran: sinyal dinilai pada PENUTUPAN ember (data ember baru diketahui saat ember tutup); harga masuk = PEMBUKAAN
// ember berikutnya (harga pertama sesudah sinyal, ≤ 5 menit kemudian) × (1 + slippage). Di dalam satu ember urutan harga
// dibuat merugikan: buka → min → maks → tutup, sehingga SL menang bila SL & TP tersentuh pada ember yang sama.
// Fee = fee pool per sisi + 1 % pelaksana per sisi + gas $0,004/tx (FEE_DEFAULT.arc dengan pct diganti per pool).
// Simulasi & evaluasi memakai src2/alat/lib-bt.ts (simulasiLengkap + evaluasi) supaya sebanding dengan keluarga lain.
//
// Jalankan:
//   BT_DB="C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db" npx tsx src2/alat/bt-f.ts
//   (opsi: --modal 40 --minN 30 --top 12)
import fs from "node:fs";
import path from "node:path";
import { bukaDb, simulasiLengkap, evaluasi, GRID_EXIT, namaExit, f1, type Exit, type Fee, type Snap, type Trade, type Evaluasi } from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const MODAL = arg("modal", 40), MIN_N = arg("minN", 30), TOP = arg("top", 12);
const FEE_EXEC = 0.01, GAS = 0.004, SLIP = 0.015, EMBER = 300e3;
const db = bukaDb();

// ---------------------------------------------------------------- data ember 5 menit (hanya pool fee ≤ 1 %)
interface B { t: number; beli: number; jual: number; vol: number; buka: number; tutup: number; maks: number; min: number }
interface P { id: string; token: string; simbol: string | null; fee: number; lahir: number | null; b: B[]; kum: number[] }

const baris = db.prepare(
  `SELECT e.pool_id, e.ember, e.n_beli, e.n_jual, e.vol_usd, e.harga_buka, e.harga_tutup, e.harga_maks, e.harga_min,
          p.token, p.simbol, p.fee_ppm, p.pada_lahir
     FROM arc_pool_5m e JOIN arc_pool p ON p.id = e.pool_id
    WHERE p.token IS NOT NULL AND p.fee_ppm IS NOT NULL AND p.fee_ppm <= 10000
      AND lower(coalesce(p.simbol,'')) != 'usdc'
      AND e.harga_buka > 0 AND e.harga_tutup > 0 AND e.harga_maks > 0 AND e.harga_min > 0
    ORDER BY e.pool_id, e.ember`,
).all() as Array<{ pool_id: string; ember: number; n_beli: number; n_jual: number; vol_usd: number; harga_buka: number; harga_tutup: number; harga_maks: number; harga_min: number; token: string; simbol: string | null; fee_ppm: number; pada_lahir: number | null }>;

const pools = new Map<string, P>();
let emberBuang = 0;
for (const r of baris) {
  if (r.harga_maks / r.harga_min > 50) { emberBuang++; continue; } // satu bacaan gila → buang ember
  const p = pools.get(r.pool_id) ?? { id: r.pool_id, token: r.token.toLowerCase(), simbol: r.simbol, fee: r.fee_ppm / 1e6, lahir: r.pada_lahir, b: [], kum: [] };
  p.b.push({ t: r.ember, beli: r.n_beli, jual: r.n_jual, vol: r.vol_usd, buka: r.harga_buka, tutup: r.harga_tutup, maks: r.harga_maks, min: r.harga_min });
  pools.set(r.pool_id, p);
}
for (const p of pools.values()) { let s = 0; for (const b of p.b) { s += b.vol; p.kum.push(s); } }
const semuaEmber = [...pools.values()].flatMap((p) => p.b.map((b) => b.t));
const EMBER_MIN = Math.min(...semuaEmber), EMBER_MAX = Math.max(...semuaEmber);
const TENGAH = EMBER_MIN + (EMBER_MAX - EMBER_MIN) / 2; // pecah-waktu memakai jendela data Arc yang nyata, bukan 15 hari
const JAM_DATA = (EMBER_MAX - EMBER_MIN) / 3600e3;

const tokenKePool = new Map<string, P[]>();
for (const p of pools.values()) { const a = tokenKePool.get(p.token) ?? []; a.push(p); tokenKePool.set(p.token, a); }

// jalur harga sintetis per pool: buka → min → maks → tutup (urutan merugikan di dalam ember)
const cacheJalur = new Map<string, Snap[]>();
function jalur(p: P): Snap[] {
  let s = cacheJalur.get(p.id);
  if (!s) {
    s = [];
    for (const b of p.b) {
      s.push({ ts: b.t, p: b.buka, liq: null, hold: null, mcap: null });
      s.push({ ts: b.t + 100e3, p: b.min, liq: null, hold: null, mcap: null });
      s.push({ ts: b.t + 200e3, p: b.maks, liq: null, hold: null, mcap: null });
      s.push({ ts: b.t + 290e3, p: b.tutup, liq: null, hold: null, mcap: null });
    }
    cacheJalur.set(p.id, s);
  }
  return s;
}
const feePool = (p: P): Fee => ({ pct: p.fee + FEE_EXEC, tetap: GAS, slip: SLIP });

/** Sinyal = (pool, indeks ember sinyal). Masuk pada pembukaan ember BERIKUTNYA (≤ 5 menit kemudian). */
interface Sinyal { pool: P; i: number }
function titikMasuk(s: Sinyal): { idx: number; waktu: number } | null {
  const b = s.pool.b, next = b[s.i + 1];
  if (!next) return null;
  if (next.t - b[s.i]!.t > 2 * EMBER) return null; // pool berhenti berdagang > 10 menit → harga masuk basi
  const j = jalur(s.pool);
  const idx = j.findIndex((q) => q.ts >= next.t);
  return idx < 0 || j.length - idx < 3 ? null : { idx, waktu: next.t };
}

/** Jalankan satu aturan masuk pada satu exit: satu posisi per pool pada satu waktu. */
function jalankan(sinyal: Sinyal[], x: Exit): Trade[] {
  const perPool = new Map<string, Sinyal[]>();
  for (const s of sinyal) { const a = perPool.get(s.pool.id) ?? []; a.push(s); perPool.set(s.pool.id, a); }
  const out: Trade[] = [];
  for (const [, arr] of perPool) {
    arr.sort((a, b) => a.pool.b[a.i]!.t - b.pool.b[b.i]!.t);
    let sampai = -Infinity;
    for (const s of arr) {
      const tm = titikMasuk(s);
      if (!tm || tm.waktu <= sampai) continue;
      const t = simulasiLengkap(jalur(s.pool), tm.idx, x, MODAL, feePool(s.pool));
      out.push(t); sampai = t.keluar;
    }
  }
  return out.sort((a, b) => a.pada - b.pada);
}

// grid exit: 24 standar (lib) + 24 "pendek" (time stop 15/30 menit) karena jalur harga Arc hanya ±2 jam
const GRID_PENDEK: Exit[] = [];
for (const sl of [25, 35, 50]) for (const tp1 of [60, 100, 150]) for (const trail of [30, 45]) for (const ts of [15, 30]) GRID_PENDEK.push({ sl, tp1, porsi: 0.5, trail, ts });
const GRID_F = [...GRID_EXIT, ...GRID_PENDEK];

interface Kandidat {
  keluarga: string; nama: string; aturanMasuk: string; exit: string; exitObj: Exit;
  n: number; menangPct: number; total: number; tanpaTerbaik: number; paruh1: number; paruh2: number; paruh1n: number; paruh2n: number;
  tetangga: number[]; hariTerbesarPct: number; dd: number; tanpaFee: number; median: number; alasan: Record<string, number>;
  lolos: boolean; kenapa: string; kombinasiPositif: string;
}

const kurang: Array<{ keluarga: string; nama: string; nSinyal: number; nTrade: number; totalTerbaik: number }> = [];
const simpanSinyal = new Map<string, Sinyal[]>();

function uji(keluarga: string, nama: string, aturan: string, sinyal: Sinyal[]): Kandidat | null {
  if (sinyal.length === 0) { kurang.push({ keluarga, nama, nSinyal: 0, nTrade: 0, totalTerbaik: 0 }); return null; }
  let terbaik: { x: Exit; trades: Trade[]; tanpaTerbaik: number } | null = null;
  let positif = 0, diuji = 0, nTradeMaks = 0, totalTerbaikKecil = -Infinity;
  for (const x of GRID_F) {
    const trades = jalankan(sinyal, x);
    nTradeMaks = Math.max(nTradeMaks, trades.length);
    totalTerbaikKecil = Math.max(totalTerbaikKecil, trades.reduce((a, b) => a + b.net, 0));
    if (trades.length < MIN_N) continue;
    diuji++;
    const tot = trades.reduce((a, b) => a + b.net, 0);
    const tt = tot - Math.max(...trades.map((t) => t.net));
    if (tt > 0) positif++;
    if (!terbaik || tt > terbaik.tanpaTerbaik) terbaik = { x, trades, tanpaTerbaik: tt };
  }
  if (!terbaik) { kurang.push({ keluarga, nama, nSinyal: sinyal.length, nTrade: nTradeMaks, totalTerbaik: totalTerbaikKecil === -Infinity ? 0 : totalTerbaikKecil }); return null; }
  const ev: Evaluasi = evaluasi(terbaik.trades, (xx) => jalankan(sinyal, xx), terbaik.x, TENGAH, MIN_N);
  simpanSinyal.set(`${keluarga}|${nama}`, sinyal);
  return {
    keluarga, nama, aturanMasuk: aturan, exit: namaExit(terbaik.x), exitObj: terbaik.x,
    n: ev.n, menangPct: ev.menang * 100, total: ev.total, tanpaTerbaik: ev.tanpaTerbaik,
    paruh1: ev.paruh1.tanpaTerbaik, paruh2: ev.paruh2.tanpaTerbaik, paruh1n: ev.paruh1.n, paruh2n: ev.paruh2.n,
    tetangga: ev.tetangga, hariTerbesarPct: ev.hariTerbesarPct, dd: ev.dd, tanpaFee: ev.tanpaFee, median: ev.median,
    alasan: ev.alasan, lolos: ev.lolos, kenapa: ev.kenapa, kombinasiPositif: `${positif}/${diuji}`,
  };
}

const kandidat: Kandidat[] = [];

// ---------------------------------------------------------------- F1: breakout tinggi jam pertama
for (const umurJam of [1, 3, 6]) for (const volMin of [2000, 5000, 15000]) for (const naikMin of [20, 35, 60]) for (const beliLebih of [true, false]) {
  const sinyal: Sinyal[] = [];
  for (const p of pools.values()) {
    if (p.lahir === null) continue; // umur tidak diketahui → tidak diuji (jujur)
    for (let i = 2; i < p.b.length; i++) {
      const b = p.b[i]!, b1 = p.b[i - 1]!, b2 = p.b[i - 2]!;
      if (b.t - b2.t !== 2 * EMBER) continue;                             // 3 ember berurutan
      if ((b.t + EMBER - p.lahir) / 3600e3 > umurJam) continue;           // umur pada penutupan ember sinyal
      if (b.vol + b1.vol + b2.vol < volMin) continue;
      if ((b.tutup / b2.buka - 1) * 100 < naikMin) continue;
      if (beliLebih && b.beli + b1.beli + b2.beli <= b.jual + b1.jual + b2.jual) continue;
      sinyal.push({ pool: p, i });
    }
  }
  const k = uji("F1 breakout", `umur≤${umurJam}j vol15≥${volMin / 1000}k naik15≥${naikMin}%${beliLebih ? " beli>jual" : ""}`,
    `pool Arc fee≤1 %; pada penutupan ember 5 mnt ke-i: umur pool ≤ ${umurJam} jam, volume 3 ember terakhir ≥ $${volMin}, (tutup_i / buka_{i-2} − 1) ≥ ${naikMin} %${beliLebih ? ", n_beli 3 ember > n_jual 3 ember" : ""}; masuk pada pembukaan ember i+1`, sinyal);
  if (k) kandidat.push(k);
}

// ---------------------------------------------------------------- F2: pullback sesudah lari
for (const runMin of [50, 100]) for (const pita of [[15, 40], [30, 60]] as Array<[number, number]>) for (const hijau of [true, false]) for (const volMin of [1000, 5000]) {
  const sinyal: Sinyal[] = [];
  for (const p of pools.values()) {
    for (let i = 3; i < p.b.length; i++) {
      const b = p.b[i]!;
      const dari = Math.max(0, i - 6);
      if (b.t - p.b[dari]!.t !== (i - dari) * EMBER) continue;            // jendela lihat-belakang berurutan
      let puncak = -Infinity, dasar = Infinity;
      for (let j = dari; j < i; j++) { puncak = Math.max(puncak, p.b[j]!.maks); dasar = Math.min(dasar, p.b[j]!.min); }
      if (!(dasar > 0) || (puncak / dasar - 1) * 100 < runMin) continue;  // harus ada lari naik dulu
      const turun = (1 - b.tutup / puncak) * 100;
      if (turun < pita[0] || turun > pita[1]) continue;
      if (hijau && b.tutup <= b.buka) continue;                           // ember sinyal hijau (pantul)
      if (b.vol < volMin) continue;
      sinyal.push({ pool: p, i });
    }
  }
  const k = uji("F2 pullback", `lari≥${runMin}% turun ${pita[0]}-${pita[1]}%${hijau ? " hijau" : ""} vol≥${volMin / 1000}k`,
    `pool Arc fee≤1 %; 6 ember sebelum i: (maks/min − 1) ≥ ${runMin} %; tutup_i berada ${pita[0]}–${pita[1]} % di bawah puncak 6 ember itu${hijau ? "; tutup_i > buka_i" : ""}; vol ember i ≥ $${volMin}; masuk pada pembukaan ember i+1`, sinyal);
  if (k) kandidat.push(k);
}

// ---------------------------------------------------------------- F3: beli wallet terpantau (arc_trader per jendela)
interface Row { pada: number; wallet: string; bot: boolean; tok: Array<{ ca: string; b: number; j: number }> }
const rowsTrader = (db.prepare("SELECT pada, wallet, detail_json FROM arc_trader ORDER BY pada").all() as Array<{ pada: number; wallet: string; detail_json: string }>)
  .map((r): Row => {
    let d: { token?: Record<string, { b?: number; j?: number }>; bot?: boolean } = {};
    try { d = JSON.parse(r.detail_json); } catch { /* baris rusak → tanpa token */ }
    return { pada: r.pada, wallet: r.wallet.toLowerCase(), bot: d.bot === true, tok: Object.entries(d.token ?? {}).map(([ca, v]) => ({ ca: ca.toLowerCase(), b: v.b ?? 0, j: v.j ?? 0 })) };
  });
const jendela = [...new Set(rowsTrader.map((r) => r.pada))].sort((a, b) => a - b);
const kolWallet = new Set((db.prepare("SELECT lower(wallet) w FROM fomo_wallet WHERE wallet IS NOT NULL").all() as Array<{ w: string }>).map((r) => r.w));

// riwayat wallet HANYA dari jendela yang lebih awal (tanpa look-ahead)
const dilihat = new Map<string, number>();   // berapa jendela sebelumnya
const netLalu = new Map<string, number>();   // net terealisasi jendela-jendela sebelumnya
const riwayat = new Map<string, { dilihat: number; net: number }>(); // kunci `${pada}|${wallet}`
for (const t of jendela) {
  for (const r of rowsTrader.filter((r) => r.pada === t)) riwayat.set(`${t}|${r.wallet}`, { dilihat: dilihat.get(r.wallet) ?? 0, net: netLalu.get(r.wallet) ?? 0 });
  for (const r of rowsTrader.filter((r) => r.pada === t)) {
    dilihat.set(r.wallet, (dilihat.get(r.wallet) ?? 0) + 1);
    netLalu.set(r.wallet, (netLalu.get(r.wallet) ?? 0) + r.tok.reduce((a, v) => a + v.j - v.b, 0));
  }
}

/** Pool untuk token pada waktu tertentu: fee ≤ 1 %, volume terbesar dari ember SEBELUM waktu masuk. */
function poolToken(ca: string, sebelum: number): P | null {
  const ps = tokenKePool.get(ca); if (!ps) return null;
  let best: P | null = null, bestVol = 0;
  for (const p of ps) {
    let v = 0; for (let i = 0; i < p.b.length; i++) if (p.b[i]!.t < sebelum) v = p.kum[i]!;
    if (v > bestVol) { bestVol = v; best = p; }
  }
  return bestVol > 0 ? best : null;
}
let f3Lewat = 0, f3Ada = 0;
for (const saring of ["semua", "nonBot", "berulang", "untung", "kolFomo"] as const) for (const minBeli of [200, 1000]) for (const minWallet of [1, 2]) {
  const sinyal: Sinyal[] = [];
  const dipakai = new Set<string>();
  for (const t of jendela) {
    const perToken = new Map<string, { n: number; usd: number }>();
    for (const r of rowsTrader) {
      if (r.pada !== t) continue;
      const h = riwayat.get(`${t}|${r.wallet}`) ?? { dilihat: 0, net: 0 };
      if (saring === "nonBot" && r.bot) continue;
      if (saring === "berulang" && h.dilihat < 2) continue;
      if (saring === "untung" && !(h.net > 0 && h.dilihat >= 1)) continue;
      if (saring === "kolFomo" && !kolWallet.has(r.wallet)) continue;
      for (const k of r.tok) {
        if (k.b < minBeli) continue;
        const c = perToken.get(k.ca) ?? { n: 0, usd: 0 };
        c.n++; c.usd += k.b; perToken.set(k.ca, c);
      }
    }
    for (const [ca, c] of perToken) {
      if (c.n < minWallet) continue;
      const masukWaktu = t + 45e3;                       // latensi radar → beli
      const p = poolToken(ca, masukWaktu); if (!p) { f3Lewat++; continue; }
      const i = p.b.findIndex((b) => b.t >= masukWaktu); // ember sinyal = ember terakhir sebelum masuk
      const iSinyal = i < 0 ? -1 : i - 1;
      if (iSinyal < 0) { f3Lewat++; continue; }
      const kunci = `${p.id}|${p.b[iSinyal]!.t}`;
      if (dipakai.has(kunci)) continue;                  // satu posisi per pool per ember
      dipakai.add(kunci); f3Ada++;
      sinyal.push({ pool: p, i: iSinyal });
    }
  }
  const k = uji("F3 wallet terpantau", `${saring} beli≥$${minBeli} ≥${minWallet} wallet`,
    `arc_trader jendela pada=t; wallet saring "${saring}" (riwayat hanya dari jendela < t); token dengan ≥ ${minWallet} wallet membeli ≥ $${minBeli} pada jendela itu; pool = pool token fee≤1 % dengan volume terbesar SEBELUM t+45 dtk; masuk pada pembukaan ember pertama ≥ t+45 dtk`, sinyal);
  if (k) kandidat.push(k);
}

// ---------------------------------------------------------------- keluaran
kandidat.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const lolos = kandidat.filter((k) => k.lolos);
const positifTT = kandidat.filter((k) => k.tanpaTerbaik > 0);

const info = {
  dijalankan: new Date().toISOString(),
  modal: MODAL, minN: MIN_N,
  jendelaHarga: { dari: new Date(EMBER_MIN).toISOString(), sampai: new Date(EMBER_MAX).toISOString(), jam: Number(JAM_DATA.toFixed(2)) },
  tengahPecahWaktu: new Date(TENGAH).toISOString(),
  poolFeeMaks1pct: pools.size, emberDipakai: baris.length - emberBuang, emberDibuang: emberBuang,
  jendelaTrader: jendela.length, sinyalF3Dipakai: f3Ada, sinyalF3DilewatTanpaHarga: f3Lewat,
  aturanMasukDiuji: kandidat.length, aturanTanpaTerbaikPositif: positifTT.length, aturanLolos: lolos.length,
  aturanNKurang: kurang.length,
  kombinasiAturanXExit: kandidat.reduce((a, k) => a + Number(k.kombinasiPositif.split("/")[1]), 0),
  kombinasiTanpaTerbaikPositif: kandidat.reduce((a, k) => a + Number(k.kombinasiPositif.split("/")[0]), 0),
};
console.log(JSON.stringify(info, null, 2));
console.log(`\nkandidat (n ≥ ${MIN_N}) urut tanpaTerbaik:`);
for (const k of kandidat.slice(0, TOP)) {
  console.log(`${k.lolos ? "✅" : "—"} ${k.keluarga} | ${k.nama} | ${k.exit} | n ${k.n} menang ${k.menangPct.toFixed(0)}% total ${f1(k.total)} tanpaTerbaik ${f1(k.tanpaTerbaik)} paruh ${f1(k.paruh1)}/${f1(k.paruh2)} (n ${k.paruh1n}/${k.paruh2n}) tetangga [${k.tetangga.map(f1).join(" ")}] hari ${k.hariTerbesarPct.toFixed(0)}% tanpaFee ${f1(k.tanpaFee)} DD ${f1(k.dd)} exitPositif ${k.kombinasiPositif} | ${k.kenapa}`);
}
// bedah kandidat teratas: berapa trade yang menopang untungnya (anti "menang sekali/dua kali")
if (kandidat[0]) {
  const k0 = kandidat[0], sg = simpanSinyal.get(`${k0.keluarga}|${k0.nama}`) ?? [];
  const nets = jalankan(sg, k0.exitObj).map((t) => t.net).sort((a, b) => b - a);
  const jml = (a: number[]) => a.reduce((x, y) => x + y, 0);
  console.log(`\nbedah kandidat teratas (${k0.nama} | ${k0.exit}): 5 trade terbesar ${nets.slice(0, 5).map(f1).join(" ")} | total ${f1(jml(nets))} | tanpa 1 ${f1(jml(nets.slice(1)))} | tanpa 2 ${f1(jml(nets.slice(2)))} | tanpa 3 ${f1(jml(nets.slice(3)))} | tanpa 5 ${f1(jml(nets.slice(5)))}`);
}
console.log(`\nterburuk:`);
for (const k of kandidat.slice(-4)) console.log(`— ${k.keluarga} | ${k.nama} | ${k.exit} | n ${k.n} total ${f1(k.total)} tanpaTerbaik ${f1(k.tanpaTerbaik)} tanpaFee ${f1(k.tanpaFee)}`);

const dir = path.join(process.cwd(), "docs", "riset");
fs.mkdirSync(dir, { recursive: true });
console.log(`\naturan dengan n < ${MIN_N} (tidak dihitung, tetap dilaporkan): ${kurang.length}`);
for (const k of kurang) console.log(`   ${k.keluarga} | ${k.nama} | sinyal ${k.nSinyal} → trade maks ${k.nTrade} (total terbaik ${f1(k.totalTerbaik)})`);
fs.writeFileSync(path.join(dir, "hasil-f.json"), JSON.stringify({ info, kandidat, kurangN: kurang }, null, 2));
console.log(`\ntulis ${path.join(dir, "hasil-f.json")} (${kandidat.length} kandidat)`);
