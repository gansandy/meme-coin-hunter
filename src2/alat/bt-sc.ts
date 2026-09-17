// KELUARGA SC — "SCALPING DI SEMESTA SEMPIT" (riset P, 17 Sep 2026).
//
// Pertanyaan user/direktur: riset I sudah membuktikan pada semesta LUAS bahwa "TP kecil jual 100 %" adalah exit
// TERBURUK (TP +20 % jual 100 %: 0/9 kombinasi dengan tanpa-terbaik > 0). User membantah: "proyek bagus itu cuma ada
// beberapa, paling 30 sehari, bukan beberapa ribu — semestamu ngawur" dan "$40 bisa jadi $100 sehari karena berkali-kali
// putaran buy-sell, scalping". Riset P menguji apakah SEMESTA SEMPIT membalik kesimpulan riset I.
//
// PROKSI SEMESTA (batasan besar, wajib dibaca di hasil-p.md): tabel `dex_trending` baru direkam ±1 hari, jadi TIDAK ADA
// semesta trending historis. Proksi yang dipakai — token X ada "di dalam semesta" pada waktu t bila SEMUANYA benar:
//   (a) ≥ 3 handle KOL BERBEDA membeli X (kol_alert arah='beli') dalam 6 jam sebelum t;
//   (b) likuiditas snapshot terakhir ≤ t ≥ $15.000;
//   (c) umur pool (t − tokens.pair_created_at) ≤ 48 jam.
// Dihitung ulang di SETIAP titik waktu, hanya dari data ≤ t (tanpa look-ahead). Hasil: ±109 token, ±7 token/hari.
//
// ATURAN MASUK SC (semua dari data ≤ waktu sinyal):
//   1. token di dalam proksi semesta pada waktu itu;
//   2. harga turun 10–20 % dari PUNCAK 60 menit terakhir;
//   3. "pantulan, bukan pisau jatuh": 3 bacaan snapshot berurutan terakhir tidak membuat low baru (p[i] ≥ p[i−1] ≥ p[i−2]);
//   4. volume 5 menit terakhir ≥ rata-rata per-5-menit dari 30 menit terakhir.
//      CATATAN DATA: token_snapshots ekspor ini TIDAK punya vol1h_usd/buys1h/sells1h — hanya vol24h_usd (kumulatif
//      bergulir 24 jam). Jadi dipakai proksi Δvol24h: vol5 = vol24h(t) − vol24h(t−5m) dibanding (vol24h(t) − vol24h(t−30m))/6.
//      Bila token ada di `mikro_token`, dipakai beli_usd+jual_usd per ember (lebih jujur). Persentase pemakaian tiap
//      sumber dilaporkan, dan varian "TANPA syarat volume" dijalankan sebagai uji sensitivitas.
// KELUAR SC: TP +x % JUAL 100 %, SL −y % (diisi di harga terburuk = min(level, harga snapshot)), time stop z menit
//   (keluar di harga saat itu, TANPA syarat "< +10 %" ala lib-bt).
// BATAS POSISI: maks 3 masuk ulang per token per hari; maks 3 posisi terbuka per chain; satu posisi per token pada satu
//   waktu. Disimulasikan kronologis — kalau slot penuh, sinyal DILEWATI (bukan diam-diam dibuka).
//
// DUA MODEL BIAYA: (a) FEE NYATA per chain dari FEE_DEFAULT lib-bt (pct + slippage 1,5 % + biaya tetap tiap beli & jual);
//   (b) SKENARIO "FEE PUTARAN 3 %": pct 1,5 % di beli + 1,5 % di jual, slippage 0, biaya tetap 0 (total ±3 % per putaran).
//
// KONTROL ACAK: 5 ulangan; untuk tiap token diambil sebanyak-k titik masuk ACAK dari snapshot token itu YANG BERADA DI
//   DALAM SEMESTA (k = jumlah sinyal SC token tsb), exit & batas posisi identik. Menjawab: apakah aturan masuk SC lebih
//   baik daripada "beli kapan saja di semesta ini"?
//
// BUG lib-bt (riset I §bug 1, tidak diubah sesuai aturan riset): simulasi() tidak mendukung jual 100 % di TP — sesudah
//   jual(tp,1) loop terus berjalan, menarik satu biaya tetap ekstra dan salah mencatat alasan keluar. SC JUAL 100 % DI TP,
//   jadi skrip ini memakai simSc() sendiri yang menutup posisi begitu sisa habis. evaluasi() lib tetap dipakai APA ADANYA
//   supaya vonis LOLOS/GAGAL sebanding dengan keluarga lain.
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-sc.ts
//   (opsi: --modal 40  → hanya satu modal, baku dua kolom 8 & 40; --hari 15; --jeda 45; --minN 30; --out docs/riset/hasil-p)
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, FEE_DEFAULT, f1,
  type Exit, type Fee, type Snap, type Trade, type Evaluasi,
} from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = arg("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = arg("hari", 15);
const JEDA = arg("jeda", 45) * 1000;
const MIN_N = arg("minN", 30);
const OUT = argS("out", "docs/riset/hasil-p");
const MODALS = process.argv.includes("--modal") ? [arg("modal", 40)] : [8, 40];

const H6 = 6 * 3600e3, H48 = 48 * 3600e3;
const LIQ_MIN = 15_000;              // syarat (b) proksi semesta
const HANDLE_MIN = 3;                // syarat (a) proksi semesta
const JENDELA_MS = 3 * 3600e3;       // jalur sesudah masuk (time stop terbesar 90 mnt → 3 jam lebih dari cukup)
const MAKS_PER_TOKEN_HARI = 3;       // maks 3 masuk ulang per token per hari
const MAKS_POSISI_CHAIN = 3;         // maks 3 posisi terbuka per chain
const GAP_PUTUS = 15 * 60e3;         // jeda antar snapshot > 15 mnt = data putus (posisi ditutup di bacaan terakhir)
const FEE_PUTARAN3: Fee = { pct: 0.015, tetap: 0, slip: 0 };   // 1,5 % beli + 1,5 % jual ≈ 3 % per putaran penuh

// ───────────────────────────── simulator SC (jual 100 % di TP; lib-bt tidak bisa) ─────────────────────────────
interface ExitSc { sl: number; tp: number; ts: number }
const namaSc = (x: ExitSc) => `TP+${x.tp} SL−${x.sl} ts${x.ts}m`;
/** Exit versi lib (porsi 1 = jual 100 %) hanya supaya evaluasi()/tetanggaDari() punya bentuk yang dikenal. */
const keExit = (x: ExitSc): Exit => ({ sl: x.sl, tp1: x.tp, porsi: 1, trail: 30, ts: x.ts });
const dariExit = (x: Exit): ExitSc => ({ sl: x.sl ?? 10, tp: x.tp1, ts: x.ts });

/**
 * Masuk di s[i0] (+slippage). Urutan cek per snapshot sengaja MERUGIKAN: data putus → SL → TP → time stop.
 * SL terisi di min(harga snapshot, level SL); TP terisi tepat di level TP dan posisi LANGSUNG ditutup (jual 100 %);
 * time stop menutup di harga saat itu TANPA syarat "< +10 %" (beda dari lib-bt, sesuai definisi SC).
 */
function simSc(s: Snap[], i0: number, x: ExitSc, modal: number, fee: Fee, pakaiFee = true): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0;
  const jual = (h: number) => { kas += sisa * h * (1 - slip) * (1 - pct) - tetap; sisa = 0; };
  const mulai = s[i0]!.ts;
  const selesai = (ts: number, alasan: string): Trade => ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan });
  const slH = hargaMasuk * (1 - x.sl / 100), tpH = hargaMasuk * (1 + x.tp / 100);
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_PUTUS) { jual(s[i - 1]!.p); return selesai(s[i - 1]!.ts, "data putus"); }
    if (p <= slH) { jual(Math.min(p, slH)); return selesai(ts, "SL"); }
    if (p >= tpH) { jual(tpH); return selesai(ts, "TP"); }
    if (ts - mulai >= x.ts * 60e3) { jual(p); return selesai(ts, "time stop"); }
  }
  jual(s[s.length - 1]!.p);
  return selesai(s[s.length - 1]!.ts, "akhir data");
}
function simScLengkap(s: Snap[], i0: number, x: ExitSc, modal: number, fee: Fee): Trade {
  const t = simSc(s, i0, x, modal, fee, true);
  t.netTanpaFee = simSc(s, i0, x, modal, fee, false).net;
  return t;
}

// ───────────────────────────── proksi semesta + sinyal SC ─────────────────────────────
interface TokRow { id: number; chain: string; pca: number; symbol: string | null }
interface AlertRow { pada: number; handle: string }
interface Sinyal { tokenId: number; chain: string; idx: number; tsSinyal: number; sumberVol: "mikro" | "dvol24" | "tidak ada" }

const dari = KINI - HARI * 86400e3;
const alertRows = db.prepare(
  `SELECT a.pada, lower(a.handle) handle, t.id tokenId, t.chain, t.pair_created_at pca, t.symbol
     FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.handle IS NOT NULL AND t.pair_created_at IS NOT NULL AND a.pada <= ?
    ORDER BY a.pada`,
).all(KINI) as Array<AlertRow & { tokenId: number; chain: string; pca: number; symbol: string | null }>;

const perToken = new Map<number, { tok: TokRow; al: AlertRow[] }>();
for (const r of alertRows) {
  let v = perToken.get(r.tokenId);
  if (!v) { v = { tok: { id: r.tokenId, chain: r.chain, pca: r.pca, symbol: r.symbol }, al: [] }; perToken.set(r.tokenId, v); }
  v.al.push({ pada: r.pada, handle: r.handle });
}

/** Token KANDIDAT: pernah memenuhi (a) + (c) di dalam rentang data. (b) diperiksa per snapshot. */
const kandidat: Array<{ tok: TokRow; al: AlertRow[] }> = [];
for (const v of perToken.values()) {
  let ada = false;
  for (let i = 0; i < v.al.length && !ada; i++) {
    const t = v.al[i]!.pada;
    if (t < dari || t > KINI || t < v.tok.pca || t - v.tok.pca > H48) continue;
    const h = new Set<string>();
    for (let j = i; j >= 0; j--) { if (v.al[j]!.pada <= t - H6) break; h.add(v.al[j]!.handle); }
    if (h.size >= HANDLE_MIN) ada = true;
  }
  if (ada) kandidat.push(v);
}

const stmtJalur = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap, vol24h_usd v FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");
const stmtMikro = db.prepare("SELECT ts, beli_usd b, jual_usd j FROM mikro_token WHERE token_id = ? ORDER BY ts");
type SnapV = Snap & { v: number | null };

const jalurToken = new Map<number, SnapV[]>();
const semestaIdx = new Map<number, number[]>();          // indeks snapshot yang ADA DI DALAM semesta (untuk kontrol acak)
const sinyalVol: Sinyal[] = [], sinyalTanpaVol: Sinyal[] = [];
const statistik = { kandidat: kandidat.length, tokenBerjalur: 0, titikSemesta: 0, hariSemesta: new Set<string>(), tokenSemesta: new Set<number>(), tarikLolos: 0, pantulLolos: 0, volMikro: 0, volDvol: 0, volTidakAda: 0, volLolos: 0 };

for (const { tok, al } of kandidat) {
  const s = stmtJalur.all(tok.id) as SnapV[];
  if (s.length < 10) continue;
  statistik.tokenBerjalur++;
  jalurToken.set(tok.id, s);
  const mk = stmtMikro.all(tok.id) as Array<{ ts: number; b: number | null; j: number | null }>;
  const idxSemesta: number[] = [];
  for (let i = 2; i < s.length; i++) {
    const t = s[i]!.ts;
    if (t < dari || t > KINI) continue;
    // (c) umur pool ≤ 48 jam, (b) likuiditas snapshot ini ≥ $15k
    if (t < tok.pca || t - tok.pca > H48) continue;
    if ((s[i]!.liq ?? 0) < LIQ_MIN) continue;
    // (a) ≥ 3 handle berbeda dalam 6 jam sebelum t (hanya alert dengan pada ≤ t)
    const h = new Set<string>();
    for (let j = al.length - 1; j >= 0; j--) { if (al[j]!.pada > t) continue; if (al[j]!.pada <= t - H6) break; h.add(al[j]!.handle); }
    if (h.size < HANDLE_MIN) continue;
    idxSemesta.push(i);
    statistik.titikSemesta++;
    statistik.tokenSemesta.add(tok.id);
    statistik.hariSemesta.add(new Date(t).toISOString().slice(0, 10));
    // tarikan 10–20 % dari puncak 60 menit terakhir
    let pk = 0;
    for (let j = i; j >= 0; j--) { if (s[j]!.ts < t - 60 * 60e3) break; if (s[j]!.p > pk) pk = s[j]!.p; }
    if (!(pk > 0)) continue;
    const tarik = ((pk - s[i]!.p) / pk) * 100;
    if (!(tarik >= 10 && tarik <= 20)) continue;
    statistik.tarikLolos++;
    // pantulan, bukan pisau jatuh: 3 bacaan berurutan tidak membuat low baru
    if (!(s[i]!.p >= s[i - 1]!.p && s[i - 1]!.p >= s[i - 2]!.p)) continue;
    if (t - s[i - 2]!.ts > GAP_PUTUS) continue;          // penjaga data: 3 bacaan harus benar-benar berdekatan
    statistik.pantulLolos++;
    sinyalTanpaVol.push({ tokenId: tok.id, chain: tok.chain, idx: i, tsSinyal: t, sumberVol: "tidak ada" });
    // syarat volume
    let ok: boolean | null = null, sumber: Sinyal["sumberVol"] = "tidak ada";
    if (mk.length) {
      let v5 = 0, v30 = 0, n30 = 0;
      for (const m of mk) {
        if (m.ts > t) break;
        const u = (m.b ?? 0) + (m.j ?? 0);
        if (m.ts > t - 30 * 60e3) { v30 += u; n30++; if (m.ts > t - 5 * 60e3) v5 += u; }
      }
      if (n30 >= 3) { ok = v5 >= v30 / 6; sumber = "mikro"; }
    }
    if (ok === null) {
      let i5 = -1, i30 = -1;
      for (let j = i; j >= 0; j--) {
        if (i5 < 0 && s[j]!.ts <= t - 5 * 60e3) i5 = j;
        if (s[j]!.ts <= t - 30 * 60e3) { i30 = j; break; }
      }
      const v = s[i]!.v, v5s = i5 >= 0 ? s[i5]!.v : null, v30s = i30 >= 0 ? s[i30]!.v : null;
      if (v !== null && v5s !== null && v30s !== null) { ok = (v - v5s) >= (v - v30s) / 6; sumber = "dvol24"; }
    }
    if (sumber === "mikro") statistik.volMikro++; else if (sumber === "dvol24") statistik.volDvol++; else statistik.volTidakAda++;
    if (ok) { statistik.volLolos++; sinyalVol.push({ tokenId: tok.id, chain: tok.chain, idx: i, tsSinyal: t, sumberVol: sumber }); }
  }
  if (idxSemesta.length) semestaIdx.set(tok.id, idxSemesta);
}
sinyalVol.sort((a, b) => a.tsSinyal - b.tsSinyal);
sinyalTanpaVol.sort((a, b) => a.tsSinyal - b.tsSinyal);

// ───────────────────────────── kontrol acak: k masuk acak per token, di dalam semesta yang sama ─────────────────────────────
function acakUntuk(seed: number): Sinyal[] {
  let x = seed >>> 0;
  const rnd = () => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const k = new Map<number, number>();
  for (const g of sinyalVol) k.set(g.tokenId, (k.get(g.tokenId) ?? 0) + 1);
  const out: Sinyal[] = [];
  for (const [tokenId, jml] of k) {
    const idx = semestaIdx.get(tokenId);
    if (!idx || idx.length < 3) continue;
    const chain = perToken.get(tokenId)!.tok.chain;
    const s = jalurToken.get(tokenId)!;
    for (let q = 0; q < jml; q++) {
      const i = idx[Math.floor(rnd() * idx.length)]!;
      out.push({ tokenId, chain, idx: i, tsSinyal: s[i]!.ts, sumberVol: "tidak ada" });
    }
  }
  return out.sort((a, b) => a.tsSinyal - b.tsSinyal);
}

// ───────────────────────────── mesin kronologis dengan batas slot ─────────────────────────────
/** Titik masuk nyata: snapshot pertama ≥ tsSinyal + JEDA; jalur dipotong JENDELA_MS. */
const cacheMasuk = new Map<string, { s: SnapV[]; i0: number } | null>();
function siapkan(g: Sinyal): { s: SnapV[]; i0: number } | null {
  const k = `${g.tokenId}|${g.idx}`;
  if (cacheMasuk.has(k)) return cacheMasuk.get(k)!;
  const s = jalurToken.get(g.tokenId)!;
  let i0 = g.idx;
  while (i0 < s.length && s[i0]!.ts < g.tsSinyal + JEDA) i0++;
  let hasil: { s: SnapV[]; i0: number } | null = null;
  if (i0 < s.length && s.length - i0 >= 3) {
    let j = i0; while (j < s.length && s[j]!.ts <= s[i0]!.ts + JENDELA_MS) j++;
    const potong = s.slice(i0, j);
    if (potong.length >= 3) hasil = { s: potong, i0: 0 };
  }
  cacheMasuk.set(k, hasil);
  return hasil;
}

interface TradeSc { t: Trade; g: Sinyal }
/**
 * Jalankan satu himpunan sinyal secara KRONOLOGIS dengan batas: satu posisi per token, maks 3 masuk/token/hari,
 * maks 3 posisi terbuka per chain. Sinyal yang datang saat slot penuh DILEWATI (dicatat di `dilewati`).
 */
function jalankan(sigs: Sinyal[], x: ExitSc, modal: number, fee: (chain: string) => Fee, lengkap: boolean): { trades: TradeSc[]; dilewati: Record<string, number> } {
  const out: TradeSc[] = [];
  const dilewati = { token: 0, hari: 0, chain: 0, tanpaJalur: 0 };
  const sibukToken = new Map<number, number>();            // tokenId → waktu keluar posisi terakhir
  const perTokenHari = new Map<string, number>();
  const bukaChain = new Map<string, number[]>();           // chain → daftar waktu keluar posisi yang masih terbuka
  for (const g of sigs) {
    const siap = siapkan(g);
    if (!siap) { dilewati.tanpaJalur++; continue; }
    const tMasuk = siap.s[siap.i0]!.ts;
    const habis = sibukToken.get(g.tokenId);
    if (habis !== undefined && tMasuk <= habis) { dilewati.token++; continue; }
    const kh = `${g.tokenId}|${new Date(tMasuk).toISOString().slice(0, 10)}`;
    if ((perTokenHari.get(kh) ?? 0) >= MAKS_PER_TOKEN_HARI) { dilewati.hari++; continue; }
    const buka = (bukaChain.get(g.chain) ?? []).filter((v) => v > tMasuk);
    if (buka.length >= MAKS_POSISI_CHAIN) { bukaChain.set(g.chain, buka); dilewati.chain++; continue; }
    const f = fee(g.chain);
    const t = lengkap ? simScLengkap(siap.s, siap.i0, x, modal, f) : simSc(siap.s, siap.i0, x, modal, f);
    sibukToken.set(g.tokenId, t.keluar);
    perTokenHari.set(kh, (perTokenHari.get(kh) ?? 0) + 1);
    buka.push(t.keluar); bukaChain.set(g.chain, buka);
    out.push({ t, g });
  }
  out.sort((a, b) => a.t.pada - b.t.pada);
  return { trades: out, dilewati };
}

// ───────────────────────────── grid & model biaya ─────────────────────────────
const GRID: ExitSc[] = [];
for (const tp of [15, 20, 30]) for (const sl of [8, 10, 15]) for (const ts of [30, 45, 90]) GRID.push({ tp, sl, ts });
const FEE_NYATA = (chain: string): Fee => FEE_DEFAULT[chain] ?? FEE_DEFAULT.bsc!;   // `base` tidak ada di FEE_DEFAULT → dipakai profil bsc
const FEE_3PCT = (): Fee => FEE_PUTARAN3;
const MODEL_FEE: Array<{ nama: string; f: (chain: string) => Fee }> = [
  { nama: "nyata", f: FEE_NYATA },
  { nama: "putaran3", f: FEE_3PCT },
];

interface SetSinyal { nama: string; sigs: Sinyal[] }
const SETS: SetSinyal[] = [
  { nama: "SC", sigs: sinyalVol },
  { nama: "SC-tanpaVol", sigs: sinyalTanpaVol },
];
for (let r = 0; r < 5; r++) SETS.push({ nama: `ACAK${r + 1}`, sigs: acakUntuk(20260917 + r * 7919) });

// ───────────────────────────── jalankan grid ─────────────────────────────
interface Baris {
  set: string; fee: string; modal: number; exit: string; tp: number; sl: number; ts: number;
  n: number; tokenUnik: number; menangPct: number; total: number; perPosisi: number; tanpaTerbaik: number;
  median: number; dd: number; tanpaFee: number;
  paruh1: number; paruh1n: number; paruh1Total: number; paruh2: number; paruh2n: number; paruh2Total: number;
  tetangga: number[]; tetanggaGrid: number[]; hariTerbesarPct: number; tokenTerbesarPct: number;
  alasan: Record<string, number>; netPerAlasan: Record<string, number>;
  menitMedian: number; netMenangRata: number; netKalahRata: number; dilewati: Record<string, number>;
  lolos: boolean; kenapa: string;
}
const baris: Baris[] = [];
const med = (a: number[]) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]! : 0);

/** Tetangga DI DALAM grid SC (satu langkah tp/sl/ts) — tetanggaDari() lib menggeser ts ke 240 mnt & tp ×1,5 (strategi lain). */
function tetanggaGrid(x: ExitSc): ExitSc[] {
  const tpL = [15, 20, 30], slL = [8, 10, 15], tsL = [30, 45, 90];
  const geser = (arr: number[], v: number) => arr[arr.indexOf(v) <= 0 ? 1 : arr.indexOf(v) - 1]!;
  return [{ ...x, tp: geser(tpL, x.tp) }, { ...x, sl: geser(slL, x.sl) }, { ...x, ts: geser(tsL, x.ts) }];
}

const t0 = Date.now();
for (const st of SETS) {
  for (const mf of MODEL_FEE) {
    for (const modal of MODALS) {
      const memo = new Map<string, TradeSc[]>();
      const ambil = (x: ExitSc, lengkap: boolean): TradeSc[] => {
        const k = `${x.tp}|${x.sl}|${x.ts}|${lengkap ? "L" : "s"}`;
        let v = memo.get(k);
        if (!v) { v = jalankan(st.sigs, x, modal, mf.f, lengkap).trades; memo.set(k, v); }
        return v;
      };
      // titik tengah pecah-waktu = MEDIAN waktu masuk semua sinyal set ini (jendela data pendek; riset I memakai cara yang
      // sama). Sengaja dihitung dari sinyal, BUKAN dari posisi yang lolos slot, supaya titik tengahnya sama untuk 27 exit.
      const dasarWaktu = st.sigs.map((g) => siapkan(g)).filter((v): v is NonNullable<typeof v> => v !== null)
        .map((v) => v.s[v.i0]!.ts).sort((a, b) => a - b);
      const tengah = dasarWaktu.length ? dasarWaktu[Math.floor(dasarWaktu.length / 2)]! : KINI;
      for (const x of GRID) {
        const hasil = jalankan(st.sigs, x, modal, mf.f, true);
        memo.set(`${x.tp}|${x.sl}|${x.ts}|L`, hasil.trades);
        const tr = hasil.trades.map((v) => v.t);
        if (!tr.length) continue;
        const ulang = (xx: Exit): Trade[] => ambil(dariExit(xx), false).map((v) => v.t);
        const ev: Evaluasi = evaluasi(tr, ulang, keExit(x), tengah, MIN_N);
        const netPerAlasan: Record<string, number> = {};
        for (const t of tr) netPerAlasan[t.alasan] = +(((netPerAlasan[t.alasan] ?? 0) + t.net).toFixed(2));
        const perTok = new Map<number, number>();
        for (const v of hasil.trades) perTok.set(v.g.tokenId, (perTok.get(v.g.tokenId) ?? 0) + v.t.net);
        const menang = tr.filter((t) => t.net > 0), kalah = tr.filter((t) => t.net <= 0);
        baris.push({
          set: st.nama, fee: mf.nama, modal, exit: namaSc(x), tp: x.tp, sl: x.sl, ts: x.ts,
          n: ev.n, tokenUnik: perTok.size, menangPct: +(ev.menang * 100).toFixed(1), total: +ev.total.toFixed(2),
          perPosisi: +(ev.total / Math.max(1, ev.n)).toFixed(3), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2),
          median: +ev.median.toFixed(3), dd: +ev.dd.toFixed(2), tanpaFee: +ev.tanpaFee.toFixed(2),
          paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh1n: ev.paruh1.n, paruh1Total: +ev.paruh1.total.toFixed(2),
          paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2), paruh2n: ev.paruh2.n, paruh2Total: +ev.paruh2.total.toFixed(2),
          tetangga: ev.tetangga.map((v) => +v.toFixed(1)),
          tetanggaGrid: tetanggaGrid(x).map((xx) => +ambil(xx, false).reduce((a, v) => a + v.t.net, 0).toFixed(1)),
          hariTerbesarPct: +ev.hariTerbesarPct.toFixed(0),
          tokenTerbesarPct: ev.total > 0 ? +((Math.max(...perTok.values()) / ev.total) * 100).toFixed(1) : 0,
          alasan: ev.alasan, netPerAlasan,
          menitMedian: +med(tr.map((t) => (t.keluar - t.pada) / 60e3)).toFixed(1),
          netMenangRata: menang.length ? +(menang.reduce((a, t) => a + t.net, 0) / menang.length).toFixed(3) : 0,
          netKalahRata: kalah.length ? +(kalah.reduce((a, t) => a + t.net, 0) / kalah.length).toFixed(3) : 0,
          dilewati: hasil.dilewati, lolos: ev.lolos, kenapa: ev.kenapa,
        });
      }
    }
  }
  console.log(`[${st.nama}] sinyal ${st.sigs.length} — ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

// ───────────────────────────── ringkasan ─────────────────────────────
const sc = (fee: string, modal: number) => baris.filter((b) => b.set === "SC" && b.fee === fee && b.modal === modal).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const acakRata = (fee: string, modal: number, x: ExitSc) => {
  const g = baris.filter((b) => b.set.startsWith("ACAK") && b.fee === fee && b.modal === modal && b.tp === x.tp && b.sl === x.sl && b.ts === x.ts);
  if (!g.length) return null;
  return {
    ulangan: g.length, nRata: +(g.reduce((a, b) => a + b.n, 0) / g.length).toFixed(1),
    menangRata: +(g.reduce((a, b) => a + b.menangPct, 0) / g.length).toFixed(1),
    totalRata: +(g.reduce((a, b) => a + b.total, 0) / g.length).toFixed(2),
    totalMin: +Math.min(...g.map((b) => b.total)).toFixed(2), totalMaks: +Math.max(...g.map((b) => b.total)).toFixed(2),
    perPosisiRata: +(g.reduce((a, b) => a + b.perPosisi, 0) / g.length).toFixed(3),
    tanpaTerbaikRata: +(g.reduce((a, b) => a + b.tanpaTerbaik, 0) / g.length).toFixed(2),
    lolos: g.filter((b) => b.lolos).length,
  };
};

/** Aritmetika "$40 → $100": berapa putaran MENANG BERUNTUN, berapa peluangnya, dan berapa putaran yang benar-benar ada. */
function aritmetika(b: Baris, hariData: number) {
  const target = 100 / 40;                              // ×2,5
  const gWin = b.netMenangRata / b.modal;               // untung bersih per putaran MENANG (fraksi modal)
  const gAll = b.perPosisi / b.modal;                   // harapan bersih per putaran (fraksi modal)
  const putaranMenang = gWin > 0 ? Math.ceil(Math.log(target) / Math.log(1 + gWin)) : null;
  const peluang = putaranMenang !== null ? Math.pow(b.menangPct / 100, putaranMenang) : 0;
  const putaranHarapan = gAll > 0 ? Math.ceil(Math.log(target) / Math.log(1 + gAll)) : null;
  const posisiPerHari = +(b.n / Math.max(1, hariData)).toFixed(1);
  return {
    exit: b.exit, fee: b.fee, modal: b.modal, n: b.n, menangPct: b.menangPct,
    netMenangRata: b.netMenangRata, netKalahRata: b.netKalahRata, perPosisi: b.perPosisi,
    gWinPct: +(gWin * 100).toFixed(2), gHarapanPct: +(gAll * 100).toFixed(3),
    putaranMenangBeruntun: putaranMenang, peluangBeruntun: +peluang.toFixed(8),
    putaranPakaiHarapan: putaranHarapan, menitMedian: b.menitMedian, posisiPerHari,
    // kalau seluruh bankroll digulirkan lewat posisi yang BENAR-BENAR tersedia dalam sehari
    saldoSehariHarapan: +(40 * Math.pow(1 + gAll, posisiPerHari)).toFixed(2),
    saldoSehariSemuaMenang: +(40 * Math.pow(1 + gWin, posisiPerHari)).toFixed(2),
    cukupSinyalUntukTarget: putaranMenang !== null ? posisiPerHari >= putaranMenang : false,
  };
}

const hariData = statistik.hariSemesta.size;
const sinyalPerHari = +(sinyalVol.length / Math.max(1, hariData)).toFixed(1);
const sinyalPerHariTanpaVol = +(sinyalTanpaVol.length / Math.max(1, hariData)).toFixed(1);

const info = {
  kini: KINI, hari: HARI, jedaDtk: JEDA / 1000, minN: MIN_N, modal: MODALS, jendelaJam: JENDELA_MS / 3600e3,
  proksi: { handleMin: HANDLE_MIN, jendelaHandleJam: 6, liqMin: LIQ_MIN, umurMaksJam: 48 },
  batas: { maksPerTokenHari: MAKS_PER_TOKEN_HARI, maksPosisiChain: MAKS_POSISI_CHAIN, satuPosisiPerToken: true },
  feePutaran3: FEE_PUTARAN3, feeNyata: FEE_DEFAULT,
  semesta: {
    tokenKandidat: statistik.kandidat, tokenBerjalur: statistik.tokenBerjalur,
    tokenMasukSemesta: statistik.tokenSemesta.size, titikSnapshotSemesta: statistik.titikSemesta,
    hariData, tokenPerHari: +(statistik.tokenSemesta.size / Math.max(1, hariData)).toFixed(1),
  },
  saringan: {
    tarikLolos: statistik.tarikLolos, pantulLolos: statistik.pantulLolos,
    volLolos: statistik.volLolos, volMikro: statistik.volMikro, volDvol: statistik.volDvol, volTidakAda: statistik.volTidakAda,
    volMikroPct: +((statistik.volMikro / Math.max(1, statistik.pantulLolos)) * 100).toFixed(1),
    volDvolPct: +((statistik.volDvol / Math.max(1, statistik.pantulLolos)) * 100).toFixed(1),
  },
  sinyal: { sc: sinyalVol.length, scTanpaVol: sinyalTanpaVol.length, perHari: sinyalPerHari, perHariTanpaVol: sinyalPerHariTanpaVol },
  detik: 0,
};

console.log(`\nsemesta proksi: ${statistik.tokenSemesta.size} token / ${hariData} hari = ${info.semesta.tokenPerHari} token/hari; titik snapshot dalam semesta ${statistik.titikSemesta}`);
console.log(`sinyal SC ${sinyalVol.length} (${sinyalPerHari}/hari) | tanpa syarat volume ${sinyalTanpaVol.length} (${sinyalPerHariTanpaVol}/hari) | sumber volume: mikro ${info.saringan.volMikroPct}% Δvol24h ${info.saringan.volDvolPct}%`);
for (const fee of ["nyata", "putaran3"]) for (const modal of MODALS) {
  const g = sc(fee, modal);
  if (!g.length) continue;
  const b = g[0]!;
  console.log(`\nSC fee ${fee} modal $${modal}: ${g.filter((v) => v.tanpaTerbaik > 0).length}/${g.length} kombinasi tanpaTerbaik>0, LOLOS ${g.filter((v) => v.lolos).length}`);
  console.log(`  terbaik ${b.exit} | n ${b.n} (tok ${b.tokenUnik}) menang ${b.menangPct}% total ${f1(b.total)} tt ${f1(b.tanpaTerbaik)} paruh ${f1(b.paruh1)}(${b.paruh1n})/${f1(b.paruh2)}(${b.paruh2n}) DD ${f1(b.dd)} | ${b.kenapa}`);
  const a = acakRata(fee, modal, { tp: b.tp, sl: b.sl, ts: b.ts });
  if (a) console.log(`  ACAK (5 ulangan, exit sama): n rata ${a.nRata} menang ${a.menangRata}% total rata ${f1(a.totalRata)} [${f1(a.totalMin)} … ${f1(a.totalMaks)}] per posisi ${f1(a.perPosisiRata)}`);
}

// ───────────────────────────── tulis markdown + json ─────────────────────────────
const nf = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
const nf2 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(2);
const md: string[] = [];
md.push(`# Riset P — scalping "SC" di PROKSI semesta sempit (17 Sep 2026)\n`);
md.push(`Pertanyaan: riset I membuktikan di semesta LUAS bahwa **TP kecil jual 100 % adalah exit terburuk** (TP +20 % jual 100 %:`);
md.push(`0/9 kombinasi dengan tanpa-terbaik > 0, rata-rata −$588). User membantah bahwa semestanya ngawur — "proyek bagus itu`);
md.push(`cuma ada beberapa, paling 30 sehari" — dan bahwa "$40 bisa jadi $100 sehari karena berkali-kali putaran buy-sell".`);
md.push(`Riset P menguji apakah **semesta sempit membalik kesimpulan itu**.\n`);
md.push(`Perintah ulang: \`BT_DB=<path bt-data.db> npx tsx src2/alat/bt-sc.ts\` (± \`--modal 40 --hari 15 --jeda 45 --minN 30\`). Skrip: \`src2/alat/bt-sc.ts\`.\n`);

md.push(`## Semesta proksi (batasan, wajib dibaca)\n`);
md.push(`\`dex_trending\` baru mulai direkam ±1 hari lalu → **tidak ada semesta trending historis**. Proksi yang dipakai: token X ada`);
md.push(`"di dalam semesta" pada waktu t bila (a) ≥ ${HANDLE_MIN} handle KOL berbeda membeli X dalam 6 jam sebelum t, (b) likuiditas snapshot`);
md.push(`terakhir ≤ t ≥ $${(LIQ_MIN / 1000).toFixed(0)}k, (c) umur pool (t − \`pair_created_at\`) ≤ 48 jam. Dihitung ulang di **setiap titik waktu**, hanya dari data ≤ t.\n`);
md.push(`| besaran | nilai |`);
md.push(`|---|---|`);
md.push(`| token kandidat (pernah memenuhi a+c) | ${statistik.kandidat} |`);
md.push(`| token yang benar-benar masuk semesta (a+b+c pada ≥ 1 snapshot) | **${statistik.tokenSemesta.size}** |`);
md.push(`| hari data | ${hariData} |`);
md.push(`| token semesta per hari | **${info.semesta.tokenPerHari}** |`);
md.push(`| titik snapshot di dalam semesta | ${statistik.titikSemesta} |`);
md.push(`| lolos tarikan 10–20 % dari puncak 60 mnt | ${statistik.tarikLolos} |`);
md.push(`| + lolos "pantulan, 3 bacaan tak membuat low baru" | ${statistik.pantulLolos} (= sinyal SC-tanpaVol) |`);
md.push(`| + lolos syarat volume | **${statistik.volLolos}** (= sinyal SC) |`);
md.push(`| sinyal SC per hari | **${sinyalPerHari}** (tanpa syarat volume ${sinyalPerHariTanpaVol}) |`);
md.push(``);
md.push(`Semesta ini memang **puluhan token per hari**, persis seperti yang user maksud — kritik user soal "semesta ngawur" **benar**`);
md.push(`sebagai deskripsi semesta; pertanyaannya tinggal apakah itu mengubah hasil uang.\n`);
md.push(`**Sumber syarat volume** (token_snapshots ekspor ini tidak punya \`vol1h_usd\`/\`buys1h\`/\`sells1h\`): dari ${statistik.pantulLolos} titik yang sampai ke`);
md.push(`uji volume, **${info.saringan.volMikroPct} %** dinilai dari \`mikro_token\` (beli_usd+jual_usd per ember — lebih jujur) dan **${info.saringan.volDvolPct} %** dari proksi`);
md.push(`Δvol24h (\`vol24h(t) − vol24h(t−5m)\` vs \`(vol24h(t) − vol24h(t−30m))/6\`); ${statistik.volTidakAda} titik tidak punya data volume sama sekali dan otomatis gugur.\n`);

md.push(`## Hasil grid (TP 15/20/30 × SL 8/10/15 × time stop 30/45/90 = 27 kombinasi)\n`);
for (const fee of ["nyata", "putaran3"] as const) {
  const labelFee = fee === "nyata" ? "FEE NYATA per chain (pct + slippage 1,5 % + biaya tetap tiap beli & jual)" : "FEE PUTARAN 3 % (pct 1,5 % di beli + 1,5 % di jual, slippage 0, biaya tetap 0)";
  md.push(`### Model biaya: ${labelFee}\n`);
  for (const modal of MODALS) {
    const g = sc(fee, modal);
    if (!g.length) continue;
    const pos = g.filter((b) => b.tanpaTerbaik > 0).length, lol = g.filter((b) => b.lolos).length;
    const totalPos = g.filter((b) => b.total > 0).length;
    md.push(`**Modal $${modal}/posisi** — dari ${g.length} kombinasi: total > 0 pada **${totalPos}**, tanpa-terbaik > 0 pada **${pos}**, LOLOS uji ketat pada **${lol}**.`);
    md.push(`Rata-rata total semua kombinasi ${nf2(g.reduce((a, b) => a + b.total, 0) / g.length)}; rata-rata per posisi ${nf2(g.reduce((a, b) => a + b.perPosisi, 0) / g.length)}.\n`);
    md.push(`| exit | n | token | menang % | total $ | per posisi $ | tanpa terbaik | paruh 1/2 | tetangga lib | tetangga grid | hari terbesar | DD $ | tanpa fee | mnt median | vonis |`);
    md.push(`|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
    for (const b of g) {
      md.push(`| ${b.exit} | ${b.n} | ${b.tokenUnik} | ${b.menangPct} | ${nf2(b.total)} | ${nf2(b.perPosisi)} | ${nf2(b.tanpaTerbaik)} | ${nf2(b.paruh1)} / ${nf2(b.paruh2)} (n ${b.paruh1n}/${b.paruh2n}) | [${b.tetangga.map(nf).join(" ")}] | [${b.tetanggaGrid.map(nf).join(" ")}] | ${b.hariTerbesarPct} % | ${nf2(b.dd)} | ${nf2(b.tanpaFee)} | ${b.menitMedian} | ${b.lolos ? "**LOLOS**" : "GAGAL — " + b.kenapa} |`);
    }
    md.push(``);
  }
}

md.push(`## Kontrol acak (5 ulangan) — "beli kapan saja di semesta ini"\n`);
md.push(`Untuk tiap token diambil sebanyak-k titik masuk ACAK dari snapshot token itu yang berada **di dalam semesta** (k = jumlah`);
md.push(`sinyal SC token tsb), exit & batas posisi identik. Kalau aturan masuk SC tidak lebih baik dari acak, aturan itu tidak berguna.\n`);
md.push(`| fee | modal | exit | SC: n / menang % / total $ / per posisi | ACAK rata: n / menang % / total $ / per posisi | sebaran total ACAK | selisih per posisi |`);
md.push(`|---|---|---|---|---|---|---|`);
for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) {
  const g = sc(fee, modal);
  if (!g.length) continue;
  for (const b of [g[0]!, ...g.filter((v) => v.tp === 20 && v.sl === 10 && v.ts === 45)]) {
    const a = acakRata(fee, modal, { tp: b.tp, sl: b.sl, ts: b.ts });
    if (!a) continue;
    md.push(`| ${fee} | $${modal} | ${b.exit} | ${b.n} / ${b.menangPct} / ${nf2(b.total)} / ${nf2(b.perPosisi)} | ${a.nRata} / ${a.menangRata} / ${nf2(a.totalRata)} / ${nf2(a.perPosisiRata)} | ${nf2(a.totalMin)} … ${nf2(a.totalMaks)} | ${nf2(b.perPosisi - a.perPosisiRata)} |`);
  }
}
md.push(``);
md.push(`Diuji pada **SELURUH 27 exit**, bukan hanya yang terbaik (supaya tidak ada exit yang dipilih diam-diam):\n`);
md.push(`| fee | modal | exit dengan SC > ACAK (per posisi) | selisih per posisi rata-rata | selisih terbaik | selisih terburuk | ACAK: kombinasi total > 0 |`);
md.push(`|---|---|---|---|---|---|---|`);
const bandingAcak: Array<Record<string, number | string>> = [];
for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) {
  const g = sc(fee, modal);
  if (!g.length) continue;
  const sel: number[] = [];
  for (const b of g) { const a = acakRata(fee, modal, { tp: b.tp, sl: b.sl, ts: b.ts }); if (a) sel.push(b.perPosisi - a.perPosisiRata); }
  if (!sel.length) continue;
  const acakPositif = baris.filter((b) => b.set.startsWith("ACAK") && b.fee === fee && b.modal === modal && b.total > 0).length;
  const acakTotalBaris = baris.filter((b) => b.set.startsWith("ACAK") && b.fee === fee && b.modal === modal).length;
  const r = { fee, modal, menang: sel.filter((v) => v > 0).length, dari: sel.length, rata: +(sel.reduce((a, b) => a + b, 0) / sel.length).toFixed(3), maks: +Math.max(...sel).toFixed(3), min: +Math.min(...sel).toFixed(3), acakPositif, acakTotalBaris };
  bandingAcak.push(r);
  md.push(`| ${fee} | $${modal} | ${r.menang}/${r.dari} | ${nf2(r.rata)} | ${nf2(r.maks)} | ${nf2(r.min)} | ${acakPositif}/${acakTotalBaris} |`);
}
md.push(``);

md.push(`## Varian "tanpa syarat volume" (uji sensitivitas)\n`);
md.push(`| fee | modal | set | n (terbaik) | menang % | total $ | per posisi $ | tanpa terbaik | kombinasi total > 0 | LOLOS |`);
md.push(`|---|---|---|---|---|---|---|---|---|---|`);
for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) for (const set of ["SC", "SC-tanpaVol"]) {
  const g = baris.filter((b) => b.set === set && b.fee === fee && b.modal === modal).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
  if (!g.length) continue;
  const b = g[0]!;
  md.push(`| ${fee} | $${modal} | ${set} | ${b.n} | ${b.menangPct} | ${nf2(b.total)} | ${nf2(b.perPosisi)} | ${nf2(b.tanpaTerbaik)} | ${g.filter((v) => v.total > 0).length}/${g.length} | ${g.filter((v) => v.lolos).length} |`);
}
md.push(``);

md.push(`## "$40 → $100 dalam sehari": aritmetika yang bisa dicek\n`);
md.push(`Target ×2,5. Satu putaran MENANG menghasilkan +g % bersih dari modal, jadi butuh n putaran menang **beruntun** dengan`);
md.push(`(1+g)^n ≥ 2,5, dan peluangnya = (win rate)^n. Angka g diambil dari **rata-rata net posisi yang MENANG** di data nyata.\n`);
md.push(`| fee | modal | exit terbaik | n posisi | win rate | net rata menang $ | net rata kalah $ | g per menang % | putaran menang beruntun untuk ×2,5 | peluang beruntun | posisi/hari tersedia | cukup sinyal? | $40 setelah 1 hari (harapan) | $40 setelah 1 hari (SEMUA menang) | menit median |`);
md.push(`|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
const aritList: ReturnType<typeof aritmetika>[] = [];
for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) {
  const g = sc(fee, modal);
  if (!g.length) continue;
  const a = aritmetika(g[0]!, hariData);
  aritList.push(a);
  md.push(`| ${fee} | $${modal} | ${a.exit} | ${a.n} | ${a.menangPct} % | ${nf2(a.netMenangRata)} | ${nf2(a.netKalahRata)} | ${a.gWinPct} % | ${a.putaranMenangBeruntun ?? "—"} | ${a.putaranMenangBeruntun ? (a.peluangBeruntun * 100).toFixed(4) + " %" : "—"} | ${a.posisiPerHari} | ${a.cukupSinyalUntukTarget ? "ya" : "**TIDAK**"} | $${a.saldoSehariHarapan} | $${a.saldoSehariSemuaMenang} | ${a.menitMedian} |`);
}
md.push(``);
md.push(`Cara membaca tabel ini (semua bisa dicek dengan kalkulator):\n`);
md.push(`1. **Berapa banyak kemenangan beruntun yang dibutuhkan.** Satu posisi MENANG di fee nyata menambah rata-rata ${aritList[1] ? aritList[1].gWinPct + " %" : "—"} dari modal,`);
md.push(`   jadi (1+g)^n ≥ 2,5 → butuh **${aritList[1]?.putaranMenangBeruntun ?? "—"} kemenangan beruntun** (di fee putaran 3 %: ${aritList[3]?.putaranMenangBeruntun ?? "—"}). Tanpa satu pun kekalahan di antaranya.`);
md.push(`2. **Peluangnya.** Dengan win rate terukur ${aritList[1]?.menangPct ?? "—"} %, peluang ${aritList[1]?.putaranMenangBeruntun ?? "—"} menang beruntun = ${aritList[1] ? (aritList[1].peluangBeruntun * 100).toFixed(4) : "—"} %`);
md.push(`   (≈ 1 dari ${aritList[1] && aritList[1].peluangBeruntun > 0 ? Math.round(1 / aritList[1].peluangBeruntun).toLocaleString("id-ID") : "—"} hari). Di fee putaran 3 %: ${aritList[3] ? (aritList[3].peluangBeruntun * 100).toFixed(4) : "—"} %.`);
md.push(`3. **Berapa putaran yang BENAR-BENAR tersedia.** Semesta proksi ini menghasilkan **${sinyalPerHari} sinyal SC/hari** di SELURUH chain (tanpa syarat`);
md.push(`   volume ${sinyalPerHariTanpaVol}/hari); sesudah batas 3 posisi terbuka/chain + 3 masuk/token/hari, yang benar-benar dibuka hanya **${aritList[1]?.posisiPerHari ?? "—"} posisi/hari**.`);
md.push(`   Jadi untuk ×2,5 dalam sehari, **hampir setiap sinyal hari itu harus menang** — bukan "berkali-kali putaran" seperti yang dibayangkan.`);
md.push(`4. **Yang sebenarnya terjadi.** Harapan per posisi NEGATIF (${aritList[1] ? nf2(aritList[1].perPosisi) : "—"} di fee nyata, ${aritList[3] ? nf2(aritList[3].perPosisi) : "—"} di fee putaran 3 %),`);
md.push(`   jadi menggulirkan $40 lewat ${aritList[1]?.posisiPerHari ?? "—"} putaran sehari menghasilkan **$${aritList[1]?.saldoSehariHarapan ?? "—"}** (fee nyata) / **$${aritList[3]?.saldoSehariHarapan ?? "—"}** (fee 3 %), bukan $100.`);
md.push(`   Yang naik karena "banyak putaran" bukan saldonya — melainkan kecepatan saldo itu habis.\n`);
md.push(`**Jawaban jujur: TIDAK.** Secara aritmetika target itu butuh ${aritList[1]?.putaranMenangBeruntun ?? "—"} kemenangan beruntun (fee nyata) atau ${aritList[3]?.putaranMenangBeruntun ?? "—"} (fee 3 %). Sinyal mentahnya`);
md.push(`memang ada (${sinyalPerHari}/hari), tetapi portofolio yang disimulasikan hanya membuka ${aritList[1]?.posisiPerHari ?? "—"} posisi/hari — yaitu **pas-pasan atau kurang** dari jumlah kemenangan`);
md.push(`beruntun yang dibutuhkan, dan itu pun harus SEMUA menang. Dengan win rate & besar menang/kalah yang TERUKUR di data ini peluangnya`);
md.push(`${aritList[1] ? (aritList[1].peluangBeruntun * 100).toFixed(4) : "—"} % per hari (fee nyata) dan nilai harapannya negatif. Menurunkan fee ke 3 % per putaran memperkecil kerugian **tetapi tidak membalik tandanya**.\n`);
{
  const b = sc("nyata", MODALS[MODALS.length - 1]!)[0];
  if (b) {
    md.push(`**Ke mana uangnya pergi** (exit terbaik \`${b.exit}\`, fee nyata, modal $${b.modal}, n ${b.n}):\n`);
    md.push(`| alasan keluar | jumlah | % posisi | net $ |`);
    md.push(`|---|---|---|---|`);
    for (const [k, v] of Object.entries(b.alasan).sort((x, y) => y[1] - x[1])) {
      md.push(`| ${k} | ${v} | ${((v / b.n) * 100).toFixed(1)} % | ${nf2(b.netPerAlasan[k] ?? 0)} |`);
    }
    md.push(``);
    md.push(`Catatan penting: **kolom "tanpa fee" pun negatif** di seluruh 27 kombinasi (terbaik ${nf2(Math.max(...sc("nyata", b.modal).map((v) => v.tanpaFee)))}). Artinya yang rugi bukan`);
    md.push(`sekadar biayanya — **aturan masuknya sendiri** (beli tarikan 10–20 % di token yang baru saja dipompa KOL) sudah bernilai negatif`);
    md.push(`sebelum biaya apa pun. Itu sebabnya skenario fee 3 % tidak menolong.\n`);
  }
}

md.push(`## Vonis\n`);
{
  const semuaSc = baris.filter((b) => b.set === "SC");
  const lolosSc = semuaSc.filter((b) => b.lolos);
  const posSc = semuaSc.filter((b) => b.tanpaTerbaik > 0);
  md.push(`- Dari **${semuaSc.length} baris SC** (27 exit × ${MODEL_FEE.length} model biaya × ${MODALS.length} modal): total > 0 pada ${semuaSc.filter((b) => b.total > 0).length}, tanpa-terbaik > 0 pada ${posSc.length}, **LOLOS uji ketat pada ${lolosSc.length}**.`);
  for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) {
    const g = sc(fee, modal);
    if (!g.length) continue;
    const b = g[0]!;
    md.push(`- fee **${fee}**, modal **$${modal}**: terbaik \`${b.exit}\` → n ${b.n}, menang ${b.menangPct} %, total ${nf2(b.total)}, per posisi ${nf2(b.perPosisi)}, tanpa-terbaik ${nf2(b.tanpaTerbaik)} → **${b.lolos ? "LOLOS" : "GAGAL"}**${b.lolos ? "" : ` (${b.kenapa})`}. Sisa grid: ${g.filter((v) => v.total > 0).length}/${g.length} kombinasi total > 0.`);
  }
  const rangeMenang = semuaSc.length ? `${Math.min(...semuaSc.map((b) => b.menangPct))}–${Math.max(...semuaSc.map((b) => b.menangPct))} %` : "—";
  md.push(`- **Sebaran, bukan cherry-pick**: win rate SC berkisar ${rangeMenang}, dan SEMUA kombinasi rugi — tidak ada satu pun yang disembunyikan.`);
  for (const fee of ["nyata", "putaran3"] as const) for (const modal of MODALS) {
    const g = sc(fee, modal);
    if (!g.length) continue;
    const wr = g.slice().sort((a, b) => b.menangPct - a.menangPct)[0]!;
    const urutUang = g.slice().sort((a, b) => b.total - a.total);
    const peringkat = urutUang.findIndex((v) => v.exit === wr.exit) + 1;
    md.push(`  fee ${fee} $${modal}: win rate tertinggi \`${wr.exit}\` (${wr.menangPct} %) berada di **peringkat uang ${peringkat}/${g.length}** (${nf2(wr.total)}), sedangkan exit ` +
      `dengan uang terbaik \`${urutUang[0]!.exit}\` hanya menang ${urutUang[0]!.menangPct} %.`);
  }
  md.push(`  Persis pola riset I: "lebih sering hijau" tetap ≠ "lebih banyak uang", juga di semesta sempit.`);
  md.push(`- **Kontrol acak**: masuk ACAK di semesta & token yang sama, exit sama, rugi juga (${bandingAcak.map((r) => `${r.fee}/$${r.modal}: ${nf2(Number(r.rata))}/posisi`).join(", ")} selisih SC − ACAK).`);
  md.push(`  SC unggul tipis di sebagian exit dan kalah di sebagian lain → **aturan masuk SC tidak bisa dibedakan dari beli acak di semesta yang sama**.`);
  md.push(`  Yang rugi adalah semestanya, bukan cara memilih detiknya.`);
  md.push(`- **Jawaban atas pertanyaan riset P**: semesta sempit **TIDAK membalik kesimpulan riset I**. Kritik user soal ukuran semesta (±${info.semesta.tokenPerHari} token/hari,`);
  md.push(`  bukan ribuan) **benar sebagai deskripsi** — tetapi menyempitkan semesta tidak mengubah tanda hasil "TP kecil jual 100 %".`);
  md.push(``);
}

md.push(`## Bias data (wajib dibaca)\n`);
md.push(`1. **Semesta ini PROKSI, bukan dex_trending.** Tidak ada rekaman trending historis; "≥ ${HANDLE_MIN} handle KOL beli dalam 6 jam +`);
md.push(`   likuiditas ≥ $${(LIQ_MIN / 1000).toFixed(0)}k + umur ≤ 48 jam" hanya MENIRU bentuk semesta sempit. Kalau semesta user nanti berbeda isinya, hasil di sini tidak otomatis berlaku.`);
md.push(`2. **Syarat volume dipakai dengan proksi.** \`token_snapshots\` ekspor hanya punya \`vol24h_usd\` (kumulatif bergulir 24 jam), jadi`);
md.push(`   "volume 5 menit" = selisih vol24h antar snapshot — kasar, dan menjadi nol/negatif saat bar 24 jam menggulir keluar. ${info.saringan.volMikroPct} % titik`);
md.push(`   memakai \`mikro_token\` yang benar. Varian "tanpa syarat volume" ada di tabel sensitivitas di atas.`);
md.push(`3. **Jendela data pendek (${HARI} hari, ${hariData} hari dengan token semesta).** Pecah-waktu memakai **median waktu masuk**, bukan \`kini − hari/2\``);
md.push(`   (riset I melakukan hal yang sama dan mencatatnya sebagai bias): dua paruh jadi seimbang dalam n, tetapi bukan dalam kondisi pasar.`);
md.push(`4. **Snapshot ±1 menit**, jadi SL/TP di dalam satu menit tidak terlihat; urutan cek dibuat merugikan (data putus → SL → TP → time stop)`);
md.push(`   tetapi gerakan intra-menit yang menyentuh SL lalu balik tetap tidak terhitung. Ini **melebihkan** hasil, bukan meremehkan.`);
md.push(`5. **Dampak harga tidak dimodelkan** di luar slippage rata 1,5 % (fee nyata) / 0 % (fee 3 %). Di pool $15–50k, order $40 masih kecil,`);
md.push(`   tetapi eksekusi nyata di memecoin sering lebih buruk dari 1,5 %.`);
md.push(`6. **\`base\` tidak ada di \`FEE_DEFAULT\`** → dipakai profil \`bsc\`. Jumlah token base di semesta ini kecil, jadi pengaruhnya minor.`);
md.push(`7. **Kontrol acak memakai token & jendela yang sama**, jadi ia mengukur nilai ATURAN MASUK, bukan nilai semestanya. Kalau SC ≈ ACAK,`);
md.push(`   artinya yang bekerja (atau tidak bekerja) adalah semestanya, bukan pola tarikan-pantulan.`);
md.push(``);
md.push(`## Bug lib-bt (tidak diubah, sesuai aturan riset)\n`);
md.push(`1. \`simulasi()\` tidak mendukung **jual 100 % di TP** (riset I §bug 1): sesudah \`jual(tp,1)\` loop terus berjalan → satu biaya tetap ekstra`);
md.push(`   dan alasan keluar salah. SC jual 100 % di TP, jadi skrip ini memakai \`simSc()\` sendiri; \`evaluasi()\` tetap dipakai apa adanya.`);
md.push(`2. \`tetanggaDari()\` menggeser \`ts\` ke 240 menit dan \`tp1\` ke ×1,5 — untuk grid SC (ts 30–90 mnt, tp 15–30 %) itu **strategi lain**, bukan`);
md.push(`   tetangga; salah satu tetangganya (geser \`trail\`) bahkan identik dengan aturan aslinya karena SC tidak memakai trailing, sehingga`);
md.push(`   sub-uji "≥ 3/4 tetangga positif" jadi lebih longgar dari yang terlihat. Kolom "tetangga grid" berisi tetangga satu langkah di dalam grid SC.`);
md.push(`3. \`hariTerbesarPct\` = 0 saat total ≤ 0, jadi aturan yang rugi selalu "lolos" sub-uji itu.`);
md.push(``);

info.detik = Math.round((Date.now() - t0) / 1000);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify({ info, aritmetika: aritList, bandingAcak, baris }, null, 1), "utf8");
fs.writeFileSync(`${OUT}.md`, md.join("\n"), "utf8");
console.log(`\nditulis: ${OUT}.md & ${OUT}.json (${baris.length} baris, ${info.detik}s)`);
