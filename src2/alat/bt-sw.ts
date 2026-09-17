// KELUARGA SW (17 Sep 2026) — "SECOND-WAVE HUNTER" setia PDF `mage-cli_Solana_Second_Wave_Hunter.pdf`.
//
// Aturan yang diuji BUKAN karangan kami: seluruh gate, band drawdown, tabel skor 6×(0–2), ambang 8/12, batas
// keluaran 5–8, entry base-dip/reclaim, invalidation "loss of accumulation floor", dan profit plan TP1/TP2
// dikutip persis di `docs/riset/RANCANGAN-SW.md` (per halaman). Angka yang TIDAK ada di PDF ditandai
// "angka kami" di sana dan di konstanta di bawah, dan diuji sensitivitasnya ±20 % satu per satu (bukan grid).
//
// Kenapa dibangun ulang: uji lama (`backtest-gelombang2.ts`, F4R/`runnerWatch.ts`) memakai semesta token
// ber-alert KOL berumur menit — kategori yang PDF TOLAK eksplisit ("REJECT primarily first-wave / sub-24h
// launch") — dengan grid drawdown 70/80/90 % dan exit persen-tetap. Lihat §5 RANCANGAN-SW.md.
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-sw.ts
//   opsi: --chain solana --modal 8,38 --seed 200 --tulis 0 --out docs/riset/hasil-sw
//
// ATURAN KEJUJURAN (identik `lib-bt.ts`, tidak ada yang dilonggarkan):
//   • setiap keputusan hanya memakai data ≤ waktu tick — prior high = maksimum pada [awal jalur, tick], BUKAN
//     maksimum global; umur, mcap, liq, holder, volume semuanya dibaca pada snapshot tick itu;
//   • harga masuk = snapshot pertama ≥ waktu pemicu + jeda, dengan TTL 120 dtk (`pilihMasuk` lib-bt);
//   • fee nyata per chain (FEE_DEFAULT) + slippage 1,5 %/sisi + biaya tetap tiap beli DAN tiap jual;
//   • SL/TP terisi di harga TERBURUK: min(harga snapshot, harga lantai) untuk jual di bawah, dan TP hanya
//     diisi di harga TP (bukan harga snapshot yang lebih baik);
//   • gap > 180 dtk saat posisi terbuka → `unresolved`, TIDAK dijual mundur; `netStres` = sisa −100 %;
//   • `evaluasi()` lib-bt dipakai APA ADANYA (tanpa-terbaik > 0, kedua paruh > 0 n ≥ 8, ≥ 3/4 exit tetangga > 0,
//     satu hari ≤ 60 % untung, n ≥ 30).
//
// ⚠ DIVERGENSI FIDELITY 17 Sep 2026 (review Astra `astra/usulan/20260917-pdf-fidelity-profit.md`).
// `src2/belajar/secondWave.ts` (kembaran live) SUDAH dipindahkan ke VOLUME BIN TERTUTUP (5 mnt, tape swap
// `wb_tape`/`rh_swap`), safety UNKNOWN eksplisit, holder ≠ quality-wallet, dan dua lengan entry ber-definisi
// observable. Berkas ini BELUM, dan sengaja: tape swap HISTORIS per token untuk semesta Solana 15 hari TIDAK ADA
// di DB backtest (`wb_tape` baru mulai terkumpul jauh setelah periode yang diuji). Konsekuensinya:
//   • stage 6 (D) di bawah masih memakai `vol24h_usd` = jendela ROLLING 24 jam → itu PROKSI, bukan
//     "volume mengering lalu permintaan kembali" versi PDF;
//   • `nilaiSafety` tanpa data mengembalikan skor 1 (bukan UNKNOWN), jadi angka F di sini lebih murah hati.
// Karena itu `docs/riset/hasil-sw.md` harus dibaca sebagai "SW versi proksi TIDAK LOLOS" — bukan sebagai uji
// setia PDF. Uji setia baru bisa dijalankan setelah ada tape swap historis (≥ 7 hari) untuk semesta SW.
//
// Exit PDF tidak bisa dinyatakan dengan `lib-bt.Exit` (dua TP bertingkat + SL harga absolut + tanpa trailing/
// time stop), jadi ada mesin `simSW` di bawah. `simSW` dicek ulang terhadap `simulasi()` lib-bt pada mode yang
// bisa dinyatakan keduanya dan harus cocok ke sen; hasil cek dicetak & disimpan di json.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, f1, FEE_DEFAULT, GRID_EXIT, namaExit, pilihMasuk, simulasi, simulasiLengkap, ujiKeluarga,
  type Evaluasi, type Exit, type Fee, type Snap, type TitikMasuk, type Trade,
} from "./lib-bt.js";
import { replayDuaCabang, ringkasPortofolio, type SinyalPortofolio } from "./lib-portofolio.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const CHAIN = argS("chain", "solana");
const MODALS = argS("modal", "8,38").split(",").map(Number);
const SEED = argN("seed", 200);
const JEDA = argN("jeda", 45) * 1000;
const TULIS = argN("tulis", 1) === 1;
const OUT = argS("out", "docs/riset/hasil-sw");
const MIN_N = 30;

// ═══════════════════════════ PARAMETER PDF (angka dari PDF, halaman dikutip) ═══════════════════════════
interface ParamSW {
  mcapMin: number; mcapMaks: number;      // hal. 1 Stage 1: 80 000 ≤ mcap ≤ 3 000 000
  liqMin: number;                          // hal. 1 Stage 1 & hal. 3 Stage 8: ≥ 25 000 USD
  umurJamMin: number;                      // hal. 1 Stage 1: ≥ 24 jam
  ddMin: number; ddMaks: number;           // hal. 2 Stage 3: zona 50–85 %
  ddSehatAtas: number;                     // hal. 2: 50–70 % zona sehat; 70–85 % butuh struktur+flow kuat
  skorMin: number;                         // hal. 4 Stage 9: lolos ≥ 8/12
  maksKandidat: number;                    // hal. 5 Stage 10: maksimum 5–8 kandidat
  // ── di bawah ini TIDAK ADA di PDF ("angka kami"), diuji sensitivitas ±20 % ──
  runNone: number;                         // rasio prior run yang dianggap "NONE" (→ REJECT)
  runModerat: number;                      // A = 1
  runJelas: number;                        // A = 2
  top10Maks: number;                       // "extreme top-holder concentration" (hal. 2, tanpa angka)
  bundleMaks: number;                      // "extreme bundle / sniper dominance" (hal. 2, tanpa angka)
  basisMenit: number;                      // panjang jendela basis/kompresi
  kompresiMaks: number;                    // (maks−min)/mean jendela basis → "compression"
  volKeringMaks: number;                   // volume pullback ≤ ini × volume puncak → "dry-up"
  volKembaliMin: number;                   // volume kini ≥ ini × volume terkering → "buying returns"
  holderJatuhMaks: number;                 // holder kini < ini × holder saat puncak → "collapsing" (E = 0)
  dipAtas: number;                         // base-dip: harga ≤ lantai basis × ini
  bufferSl: number;                        // SL = lantai basis × (1 − ini)
  porsiTp1: number;                        // "take partial at TP1" (hal. 5, persen tidak disebut)
  tickMenit: number;                       // beda waktu antar evaluasi pipeline
}
const PDF: ParamSW = {
  mcapMin: 80_000, mcapMaks: 3_000_000, liqMin: 25_000, umurJamMin: 24,
  ddMin: 0.50, ddMaks: 0.85, ddSehatAtas: 0.70, skorMin: 8, maksKandidat: 8,
  runNone: 1.5, runModerat: 2, runJelas: 3, top10Maks: 60, bundleMaks: 60,
  basisMenit: 60, kompresiMaks: 0.15, volKeringMaks: 0.6, volKembaliMin: 1.3, holderJatuhMaks: 0.90,
  dipAtas: 1.15, bufferSl: 0.03, porsiTp1: 0.5, tickMenit: 30,
};
/** Parameter yang BOLEH digoyang ±20 % (sisanya adalah angka PDF; digoyang hanya untuk sensitivitas, bukan dipilih). */
const PARAM_SENS: Array<keyof ParamSW> = [
  "mcapMin", "mcapMaks", "liqMin", "umurJamMin", "ddMin", "ddMaks", "skorMin",
  "runJelas", "top10Maks", "basisMenit", "kompresiMaks", "volKeringMaks", "volKembaliMin", "dipAtas", "bufferSl",
];

// ═══════════════════════════ jalur & metadata token ═══════════════════════════
interface Jalur { tokenId: number; symbol: string; lahir: number; ts: Float64Array; p: Float64Array; mc: Array<number | null>; liq: Array<number | null>; vol: Array<number | null>; hold: Array<number | null>; snap: Snap[] }
interface Safety { tolak: string | null; skor: 0 | 1 | 2; lengkap: boolean }

const qTok = db.prepare(
  `SELECT id, symbol, COALESCE(pair_created_at, first_seen_at) lahir, security_json, gmgn_json
     FROM tokens WHERE chain = ?`,
);
const qSnap = db.prepare("SELECT ts, price_usd p, mcap_usd mcap, liquidity_usd liq, vol24h_usd vol, holder_count hold FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");

/** STAGE 4 (hal. 2) — hard safety gates. Ketiadaan data TIDAK dipakai membenarkan lolos (hal. 7): skor 1, bukan 2. */
function nilaiSafety(securityJson: string | null, gmgnJson: string | null, p: ParamSW, hanyaTetap: boolean): Safety {
  let s: Record<string, unknown> | null = null, g: Record<string, unknown> | null = null;
  try { s = securityJson ? (JSON.parse(securityJson) as Record<string, unknown>) : null; } catch { s = null; }
  try { g = gmgnJson ? (JSON.parse(gmgnJson) as Record<string, unknown>) : null; } catch { g = null; }
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : null);
  if (!s && !g) return { tolak: null, skor: 1, lengkap: false };           // UNKNOWN → "acceptable but imperfect"
  // field praktis TETAP (aman dari bias cap-waktu ekspor)
  if (bool(s?.["isHoneypot"]) === true || bool(g?.["isHoneypot"]) === true) return { tolak: "honeypot", skor: 0, lengkap: true };
  const bt = num(s?.["buyTaxPct"]) ?? num(g?.["buyTax"]), st = num(s?.["sellTaxPct"]) ?? num(g?.["sellTax"]);
  if ((bt !== null && bt > 5) || (st !== null && st > 5)) return { tolak: "pajak > 5 %", skor: 0, lengkap: true };
  if (bool(s?.["mintAuthority"]) === true || bool(s?.["isMintable"]) === true) return { tolak: "mint authority aktif", skor: 0, lengkap: true };
  if (bool(s?.["freezeAuthority"]) === true) return { tolak: "freeze authority aktif", skor: 0, lengkap: true };
  // field yang BERUBAH seiring waktu (cap-waktu ekspor) — bisa dimatikan lewat `hanyaTetap`
  const top10 = num(s?.["top10HolderPct"]) ?? (num(g?.["top10HolderRate"]) !== null ? num(g?.["top10HolderRate"])! * 100 : null);
  const bundle = num(g?.["bundlerRate"]) !== null ? num(g?.["bundlerRate"])! * 100 : null;
  const sniper = num(g?.["sniperRate"]) !== null ? num(g?.["sniperRate"])! * 100 : null;
  if (!hanyaTetap) {
    if (top10 !== null && top10 > p.top10Maks) return { tolak: `top-10 ${top10.toFixed(0)} %`, skor: 0, lengkap: true };
    if (bundle !== null && bundle > p.bundleMaks) return { tolak: `bundle ${bundle.toFixed(0)} %`, skor: 0, lengkap: true };
    if (sniper !== null && sniper > p.bundleMaks) return { tolak: `sniper ${sniper.toFixed(0)} %`, skor: 0, lengkap: true };
    if (bool(g?.["isWashTrading"]) === true) return { tolak: "wash trading", skor: 0, lengkap: true };
  }
  const lengkap = bool(s?.["dataLengkap"]) === true;
  const bersih = lengkap && top10 !== null && top10 <= 30 && (bundle === null || bundle <= 30);
  return { tolak: null, skor: bersih ? 2 : 1, lengkap };
}

const jalurs: Jalur[] = [];
const safety = new Map<number, { longgar: Safety; tetap: Safety }>();
for (const r of qTok.all(CHAIN) as Array<{ id: number; symbol: string | null; lahir: number | null; security_json: string | null; gmgn_json: string | null }>) {
  const rows = qSnap.all(r.id) as Array<{ ts: number; p: number; mcap: number | null; liq: number | null; vol: number | null; hold: number | null }>;
  if (rows.length < 40) continue;                                          // butuh jalur, bukan beberapa titik
  jalurs.push({
    tokenId: r.id, symbol: r.symbol ?? String(r.id), lahir: r.lahir ?? rows[0]!.ts,
    ts: Float64Array.from(rows.map((v) => v.ts)), p: Float64Array.from(rows.map((v) => v.p)),
    mc: rows.map((v) => v.mcap), liq: rows.map((v) => v.liq), vol: rows.map((v) => v.vol), hold: rows.map((v) => v.hold),
    snap: rows.map((v) => ({ ts: v.ts, p: v.p, liq: v.liq, hold: v.hold, mcap: v.mcap })),
  });
  safety.set(r.id, { longgar: nilaiSafety(r.security_json, r.gmgn_json, PDF, false), tetap: nilaiSafety(r.security_json, r.gmgn_json, PDF, true) });
}
const KINI = Math.max(...jalurs.map((j) => j.ts[j.ts.length - 1]!));
const AWAL = Math.min(...jalurs.map((j) => j.ts[0]!));
const HARI = (KINI - AWAL) / 86400e3;
console.log(`SW · chain ${CHAIN} · token berjalur ${jalurs.length} · ${new Date(AWAL).toISOString().slice(0, 16)} → ${new Date(KINI).toISOString().slice(0, 16)} (${HARI.toFixed(1)} hari)`);

// ═══════════════════════════ PIPELINE 13 STAGE (kausal: hanya data ≤ i) ═══════════════════════════
interface Kandidat {
  tokenId: number; symbol: string; i: number; waktu: number; harga: number;
  skor: number; A: number; B: number; C: number; D: number; E: number; F: number; skorLiq: number;
  dd: number; priorHigh: number; rasioRun: number; lantai: number; tp1: number; tp2: number;
  mode: "base-dip" | "reclaim"; alasan: string;
}
interface OpsiPipe { p: ParamSW; safetyTetap?: boolean; tanpaAkumulasi?: boolean }

/** Indeks terakhir dengan ts ≤ batas (binary search). */
function idxSampai(ts: Float64Array, batas: number): number {
  let lo = 0, hi = ts.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= batas) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
/** Akses kolom nullable tanpa `undefined` (noUncheckedIndexedAccess). */
const at = (a: Array<number | null>, i: number): number | null => a[i] ?? null;
const minRange = (a: Float64Array, i0: number, i1: number): number => { let v = Infinity; for (let i = i0; i <= i1; i++) v = Math.min(v, a[i]!); return v; };
const maksRange = (a: Float64Array, i0: number, i1: number): number => { let v = -Infinity; for (let i = i0; i <= i1; i++) v = Math.max(v, a[i]!); return v; };

/** Swing low bermakna (kedalaman ≥ 5 %) pada [i0, i1] — untuk higher-low / lower-low (hal. 2 Stage 5). */
function swingLows(p: Float64Array, i0: number, i1: number): number[] {
  const out: number[] = [];
  for (let i = i0 + 3; i <= i1 - 3; i++) {
    let lokal = true;
    for (let k = i - 3; k <= i + 3; k++) if (p[k]! < p[i]!) { lokal = false; break; }
    if (!lokal) continue;
    const kiri = maksRange(p, Math.max(i0, i - 20), i), kanan = maksRange(p, i, Math.min(i1, i + 20));
    if (Math.min(kiri, kanan) >= p[i]! * 1.05) { if (out.length === 0 || i - out[out.length - 1]! > 5) out.push(i); }
  }
  return out;
}

/** Evaluasi 13 stage PDF pada satu titik waktu. `null` = REJECT (gate gagal atau skor < ambang). */
function nilaiTitik(j: Jalur, i: number, o: OpsiPipe): Kandidat | null {
  const p = o.p, harga = j.p[i]!, t = j.ts[i]!;
  // ── STAGE 1 UNIVERSE (hal. 1) ──
  const mcap = at(j.mc, i), liq = at(j.liq, i);
  if (mcap === null || mcap < p.mcapMin || mcap > p.mcapMaks) return null;
  if (liq === null || liq < p.liqMin) return null;
  if ((t - j.lahir) / 3600e3 < p.umurJamMin) return null;
  // ── STAGE 2 PRIOR RUN (hal. 1–2) — kausal ──
  let iHigh = 0; for (let k = 0; k <= i; k++) if (j.p[k]! > j.p[iHigh]!) iHigh = k;
  if (iHigh === 0 || iHigh >= i - 5) return null;                          // puncak harus sudah lewat
  const priorHigh = j.p[iHigh]!, dasar = minRange(j.p, 0, iHigh);
  const rasioRun = dasar > 0 ? priorHigh / dasar : 0;
  if (rasioRun < p.runNone) return null;                                   // "NONE → REJECT"
  const liqHigh = at(j.liq, iHigh), volHigh = at(j.vol, iHigh), holdHigh = at(j.hold, iHigh);
  // "STRONG: clear expansion in price/mcap + volume + liquidity" (hal. 2) → likuiditas saat puncak ≥ 1,5× dasarnya
  let liqDasar: number | null = null;
  for (let k = 0; k <= iHigh; k++) { const v = at(j.liq, k); if (v !== null && v > 0 && (liqDasar === null || v < liqDasar)) liqDasar = v; }
  const liqNaik = liqHigh !== null && liqDasar !== null && liqHigh >= liqDasar * 1.5;
  const A = rasioRun >= p.runJelas && liqNaik ? 2 : rasioRun >= p.runModerat ? 1 : 0;
  // ── STAGE 3 PULLBACK QUALITY (hal. 2) ──
  const dd = 1 - harga / priorHigh;
  // ── STAGE 4 HARD SAFETY (hal. 2) ──
  const sf = (o.safetyTetap ? safety.get(j.tokenId)?.tetap : safety.get(j.tokenId)?.longgar) ?? { tolak: null, skor: 1 as const, lengkap: false };
  if (sf.tolak !== null) return null;
  const F = sf.skor;
  // ── jendela basis (angka kami: `basisMenit`) ──
  const iB0 = Math.max(iHigh + 1, idxSampai(j.ts, t - p.basisMenit * 60e3));
  const iP0 = Math.max(iHigh + 1, idxSampai(j.ts, t - 2 * p.basisMenit * 60e3));
  if (iB0 >= i - 3) return null;
  const lantai = minRange(j.p, iB0, i), atap = maksRange(j.p, iB0, i - 1);
  const lantaiSblm = iP0 < iB0 ? minRange(j.p, iP0, iB0) : lantai, atapSblm = iP0 < iB0 ? maksRange(j.p, iP0, iB0) : atap;
  // ── STAGE 5 STRUCTURE (hal. 2) ──
  let C: number;
  if (o.tanpaAkumulasi) C = 1;
  else {
    const sw = swingLows(j.p, iHigh + 1, i);
    const hl = sw.length >= 2 && j.p[sw[sw.length - 1]!]! > j.p[sw[sw.length - 2]!]! * 1.02;
    const ll = sw.length >= 2 && j.p[sw[sw.length - 1]!]! < j.p[sw[sw.length - 2]!]! * 0.98;
    let jml = 0, sum = 0; for (let k = iB0; k <= i; k++) { jml++; sum += j.p[k]!; }
    const kompresi = jml > 0 && (maksRange(j.p, iB0, i) - lantai) / (sum / jml) <= p.kompresiMaks;
    const reclaim = harga > atapSblm && harga > atap;
    const jebol = harga < lantaiSblm * 0.97;
    C = jebol || (ll && !reclaim) ? 0 : hl || kompresi || reclaim ? 2 : 1;
  }
  // ── STAGE 6 VOLUME BEHAVIOR (hal. 2–3) ──
  let D: number;
  const volNowRaw = at(j.vol, i);
  if (o.tanpaAkumulasi || volHigh === null || volNowRaw === null) D = 1;
  else {
    const volNow = volNowRaw;
    let volMin = Infinity; for (let k = iHigh; k <= i; k++) { const v = at(j.vol, k); if (v !== null) volMin = Math.min(volMin, v); }
    if (!Number.isFinite(volMin) || volMin <= 0) D = 1;
    else if (volNow < volHigh * 0.05) D = 0;                               // "volume disappears completely"
    else if (volMin <= volHigh * p.volKeringMaks && volNow >= volMin * p.volKembaliMin) D = 2;
    else if (volNow <= volMin * 1.02) D = 0;                               // tidak ada permintaan yang kembali
    else D = 1;
  }
  // ── STAGE 7 HOLDER & SMART-MONEY FLOW (hal. 3) — smart money per menit TIDAK ADA → UNKNOWN, tidak menaikkan skor ──
  let E: number;
  const holdNow = at(j.hold, i), iH60 = idxSampai(j.ts, t - p.basisMenit * 60e3);
  const hold60 = iH60 >= 0 ? at(j.hold, iH60) : null;
  if (o.tanpaAkumulasi || holdNow === null || holdHigh === null || holdHigh <= 0) E = 1;
  else if (holdNow < holdHigh * p.holderJatuhMaks) E = 0;
  else if (holdNow >= holdHigh * 0.98 && (hold60 === null || holdNow >= hold60)) E = 2;
  else E = 1;
  // ── STAGE 3 lanjut: B butuh struktur+flow untuk band atas (hal. 2) ──
  let B: number;
  if (dd > p.ddMaks) { if (!(C === 2 && E === 2)) return null; B = 1; }    // "corpse → exceptional re-accumulation or REJECT"
  else if (dd >= p.ddSehatAtas) B = C === 2 && E === 2 ? 2 : 1;            // 70–85 % butuh struktur + flow kuat
  else if (dd >= p.ddMin) B = C === 2 || E === 2 ? 2 : 1;                  // 50–70 % zona sehat + absorpsi
  else B = 1;                                                              // < 50 % "lower priority", bukan reject
  // ── STAGE 8 LIQUIDITY (hal. 3) — skor untuk PERINGKAT, bukan salah satu dari 6 dimensi ──
  const iL60 = Math.max(0, idxSampai(j.ts, t - p.basisMenit * 60e3));
  const liq60 = at(j.liq, iL60);
  const skorLiq = liqHigh !== null && liq < liqHigh * 0.5 ? 0 : liqHigh !== null && liq >= liqHigh * 0.8 && (liq60 === null || liq >= liq60 * 0.95) ? 2 : 1;
  // ── STAGE 9 SCORING & STAGE 12 THRESHOLD (hal. 4) ──
  const skor = A + B + C + D + E + F;
  if (skor < p.skorMin) return null;
  // ── STAGE 11 ENTRY (hal. 5) ──
  const reclaimEntry = harga > atapSblm && harga > atap && (volNowRaw === null || at(j.vol, iB0) === null || volNowRaw >= at(j.vol, iB0)!);
  const dipDekat = harga <= lantai * p.dipAtas && lantai >= lantaiSblm * 0.97 && E === 2;
  if (!reclaimEntry && !dipDekat) return null;
  const mode: Kandidat["mode"] = reclaimEntry ? "reclaim" : "base-dip";
  // ── STAGE 12 INVALIDATION & STAGE 13 PROFIT PLAN (hal. 5) ──
  const slLevel = lantai * (1 - p.bufferSl);
  // TP1 = resistance terdekat DI ATAS harga: local maxima antara puncak dan kini; bila tidak ada → titik tengah
  let tp1 = Infinity;
  for (let k = iHigh + 1; k <= i - 3; k++) {
    let lokal = true; for (let q = Math.max(iHigh + 1, k - 3); q <= Math.min(i, k + 3); q++) if (j.p[q]! > j.p[k]!) { lokal = false; break; }
    if (lokal && j.p[k]! > harga * 1.05) tp1 = Math.min(tp1, j.p[k]!);
  }
  if (!Number.isFinite(tp1) || tp1 >= priorHigh) tp1 = harga + (priorHigh - harga) / 2;
  return {
    tokenId: j.tokenId, symbol: j.symbol, i, waktu: t, harga, skor, A, B, C, D, E, F, skorLiq,
    dd, priorHigh, rasioRun, lantai: slLevel, tp1, tp2: priorHigh, mode,
    alasan: `${mode} · skor ${skor}/12 (A${A} B${B} C${C} D${D} E${E} F${F}) · run ${rasioRun.toFixed(1)}× · dd ${(dd * 100).toFixed(0)} %`,
  };
}

/** Pindai seluruh semesta: tick tiap `tickMenit`, maks `maksKandidat` kandidat baru per tick (Stage 10), 1 entry/token. */
function pindai(o: OpsiPipe): Kandidat[] {
  const sudah = new Set<number>();
  const out: Kandidat[] = [];
  for (let t = AWAL + o.p.umurJamMin * 3600e3; t <= KINI; t += o.p.tickMenit * 60e3) {
    const tick: Kandidat[] = [];
    for (const j of jalurs) {
      if (sudah.has(j.tokenId)) continue;
      const i = idxSampai(j.ts, t);
      if (i < 20 || t - j.ts[i]! > 5 * 60e3) continue;                      // snapshot tick harus segar
      const k = nilaiTitik(j, i, o);
      if (k) tick.push(k);
    }
    tick.sort((a, b) => b.skor - a.skor || b.E - a.E || b.C - a.C || b.skorLiq - a.skorLiq);
    for (const k of tick.slice(0, o.p.maksKandidat)) { sudah.add(k.tokenId); out.push(k); }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

// ═══════════════════════════ simSW — exit setia PDF (hal. 5) ═══════════════════════════
interface ParamExit {
  slLevel: number; tp1: number; tp2: number; porsiTp1: number;
  /** Penambahan di luar PDF, hanya dipakai untuk 4 "exit tetangga" & sensitivitas; 0/null = mati (setia PDF). */
  trailPct?: number | null; timeStopMnt?: number | null;
}
const GAP_MAKS = 180 * 1000;
/**
 * Invalidation = "loss of accumulation floor" (hal. 5) dengan KONFIRMASI 2 BACAAN berturut di bawah lantai
 * (pelajaran `hasil-r`: cekungan satu titik menipu). TP1 = resistance terdekat, jual `porsiTp1`; sesudah TP1
 * lantai naik ke impas ("protect capital"); TP2 = prior high, jual sisa ("do not marry the position").
 * Tanpa trailing dan tanpa time stop, kecuali dinyalakan untuk uji tetangga.
 */
function simSW(s: Snap[], i0: number, x: ParamExit, modal: number, fee: Fee, pakaiFee = true, rekamTanda = false): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1Kena = false, dibawah = 0;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number): void => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  const mulai = s[i0]!.ts;
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS) {
      const eksposur = sisa * s[i - 1]!.p, kasSblm = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSblm - modal, eksposur, biaya, arus, tanda };
    }
    // lantai berlaku: sebelum TP1 = lantai basis; sesudah TP1 = impas (naik), plus trailing bila dinyalakan
    let lantai = tp1Kena ? hargaMasuk : x.slLevel;
    if (tp1Kena && x.trailPct) lantai = Math.max(lantai, puncak * (1 - x.trailPct / 100));
    if (p <= lantai) {
      dibawah++;
      if (dibawah >= 2 || tp1Kena) { jual(Math.min(p, lantai), 1, ts); return selesai(ts, tp1Kena ? "lantai impas/trailing" : "invalidation (lantai basis)"); }
    } else dibawah = 0;
    if (!tp1Kena && p >= x.tp1) {
      jual(Math.max(x.tp1, lantai), x.porsiTp1, ts); tp1Kena = true;
      if (sisa <= 1e-12) return selesai(ts, "TP1 habis");
    }
    if (tp1Kena && p >= x.tp2) { jual(x.tp2, 1, ts); return selesai(ts, "TP2"); }
    if (p > puncak) puncak = p;
    if (tanda) tanda.push({ ts, nilai: sisa * p });
    if (x.timeStopMnt && ts - mulai >= x.timeStopMnt * 60e3) { jual(p, 1, ts); return selesai(ts, "time stop"); }
  }
  const akhir = s[s.length - 1]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

// cek mesin: simSW dengan lantai = entry×(1−sl), TP1 = entry×(1+tp), porsi 1 harus = simulasi() lib-bt
// pada jalur yang sama (lib berhenti saat sisa nol, simSW juga) — cocok ke sen.
const cekMesin: Array<{ tok: string; lib: number; sw: number; selisih: number }> = [];
{
  const feeC = FEE_DEFAULT[CHAIN] ?? FEE_DEFAULT.solana!;
  for (const j of jalurs) {
    const i0 = 10, e = j.snap[i0]!.p * 1.015;
    const lib = simulasi(j.snap, i0, { sl: 35, tp1: 100, porsi: 1, trail: 45, ts: 10 ** 9 }, 8, feeC, true);
    const sw = simSW(j.snap, i0, { slLevel: e * 0.65, tp1: e * 2, tp2: e * 10 ** 6, porsiTp1: 1 }, 8, feeC, true);
    if (lib.status === "unresolved" || sw.status === "unresolved") continue;
    cekMesin.push({ tok: j.symbol, lib: lib.net, sw: sw.net, selisih: sw.net - lib.net });
  }
}
// simSW butuh 2 bacaan di bawah lantai, lib hanya 1 → selisih wajar hanya pada jalur yang menyentuh lantai sekali.
const cekCocok = cekMesin.filter((c) => Math.abs(c.selisih) < 0.005).length;
console.log(`cek mesin simSW vs lib-bt.simulasi: ${cekCocok}/${cekMesin.length} cocok ke sen (sisanya beda karena konfirmasi 2 bacaan di lantai — disengaja)`);

// ═══════════════════════════ menjalankan satu varian ═══════════════════════════
const FEE_CHAIN = FEE_DEFAULT[CHAIN] ?? FEE_DEFAULT.solana!;
interface HasilVarian { nama: string; nKandidat: number; nToken: number; modal: number; ev: Evaluasi; portofolio?: { pusat: string; stres: string } }

/** Peta 4 "exit tetangga" lib-bt ke perturbasi exit SW (didokumentasikan di RANCANGAN-SW.md §7). */
const X_BASIS: Exit = { sl: 35, tp1: 100, porsi: 0.5, trail: 45, ts: 240 };
function exitSWdari(k: Kandidat, harga: number, p: ParamSW, x: Exit): ParamExit {
  const dasar: ParamExit = { slLevel: k.lantai, tp1: k.tp1, tp2: k.tp2, porsiTp1: p.porsiTp1, trailPct: null, timeStopMnt: null };
  const slBasis = X_BASIS.sl ?? 35;
  if (x.sl !== X_BASIS.sl) return { ...dasar, slLevel: k.lantai * (1 - ((x.sl ?? slBasis) - slBasis) / 100) }; // buffer SL digeser
  if (x.tp1 !== X_BASIS.tp1) return { ...dasar, tp1: harga + (k.tp1 - harga) * (x.tp1 / X_BASIS.tp1) };     // level TP1 digeser
  if (x.trail !== X_BASIS.trail) return { ...dasar, trailPct: x.trail };                                    // trailing dinyalakan
  if (x.ts !== X_BASIS.ts) return { ...dasar, timeStopMnt: x.ts };                                          // time stop dinyalakan
  return dasar;
}

function jalankanVarian(nama: string, kand: Kandidat[], modal: number, p: ParamSW, opsiPort = false): HasilVarian {
  const siap = kand.map((k) => {
    const j = jalurs.find((v) => v.tokenId === k.tokenId)!;
    const m = pilihMasuk(j.snap, k.waktu + JEDA);
    return m.i < 0 ? null : { k, j, i0: m.i };
  }).filter((v): v is NonNullable<typeof v> => v !== null);
  const konteks = { nSinyal: kand.length, nTanpaQuote: kand.length - siap.length, nDataHilang: 0 };
  const jalankan = (x: Exit): Trade[] => siap.map((s) => {
    const t = simSW(s.j.snap, s.i0, exitSWdari(s.k, s.j.snap[s.i0]!.p * (1 + FEE_CHAIN.slip), p, x), modal, FEE_CHAIN, true);
    t.netTanpaFee = simSW(s.j.snap, s.i0, exitSWdari(s.k, s.j.snap[s.i0]!.p, p, x), modal, FEE_CHAIN, false).net;
    return t;
  }).sort((a, b) => a.pada - b.pada);
  const trades = jalankan(X_BASIS);
  const waktu = trades.map((t) => t.pada).sort((a, b) => a - b);
  const tengah = waktu.length ? waktu[Math.floor(waktu.length / 2)]! : (AWAL + KINI) / 2;
  const ev = evaluasi(trades, jalankan, X_BASIS, tengah, MIN_N, konteks);
  let port: { pusat: string; stres: string } | undefined;
  if (opsiPort) {
    const sinyal: SinyalPortofolio[] = siap.map((s) => ({
      id: `${s.k.symbol}#${s.k.tokenId}`, chain: CHAIN, label: s.k.mode, waktu: s.j.snap[s.i0]!.ts,
      jalankan: (m: number) => simSW(s.j.snap, s.i0, exitSWdari(s.k, s.j.snap[s.i0]!.p * (1 + FEE_CHAIN.slip), p, X_BASIS), m, FEE_CHAIN, true, true),
    }));
    const d = replayDuaCabang(sinyal, { saldoAwal: 40 });
    port = { pusat: ringkasPortofolio(d.pusat), stres: ringkasPortofolio(d.stres) };
  }
  return { nama, nKandidat: kand.length, nToken: new Set(kand.map((k) => k.tokenId)).size, modal, ev, portofolio: port };
}

const baris: HasilVarian[] = [];
const cetak = (h: HasilVarian): void => {
  const e = h.ev;
  console.log(`${e.lolos ? "✅" : "—"} ${h.nama.padEnd(34)} $${String(h.modal).padStart(2)} | n ${e.n}/${e.nSinyal} (${h.nToken} tok) menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} tetangga [${e.tetangga.map(f1).join(" ")}] hari ${e.hariTerbesarPct.toFixed(0)}% DD ${f1(e.dd)} | unres ${e.nUnresolved} (eksp ${e.eksposurUnresolved.toFixed(1)}, stres ${f1(e.totalStres)}) | ${e.kenapa}`);
  console.log(`     alasan keluar: ${JSON.stringify(e.alasan)}`);
  if (h.portofolio) {
    console.log(`     portofolio $40 PUSAT: ${h.portofolio.pusat}`);
    console.log(`     portofolio $40 STRES: ${h.portofolio.stres}`);
  }
};

// ── 1. SW setia PDF ──
console.log("\n═══ 1. SW SETIA PDF ═══");
const kandPDF = pindai({ p: PDF });
console.log(`kandidat lolos 13 stage: ${kandPDF.length} (token unik ${new Set(kandPDF.map((k) => k.tokenId)).size})`);
{
  const pm: Record<string, number> = {}; const ps: Record<string, number> = {};
  for (const k of kandPDF) { pm[k.mode] = (pm[k.mode] ?? 0) + 1; ps[String(k.skor)] = (ps[String(k.skor)] ?? 0) + 1; }
  console.log(`  mode: ${JSON.stringify(pm)} · skor: ${JSON.stringify(ps)}`);
}
for (const m of MODALS) { const h = jalankanVarian("SW setia PDF", kandPDF, m, PDF, m === MODALS[0]); baris.push(h); cetak(h); }

// grid exit baku lib-bt pada titik masuk yang sama (pembanding lintas-riset A–S)
console.log("\n── SW entry dengan GRID_EXIT baku lib-bt (pembanding lintas-riset) ──");
const titikPDF: TitikMasuk[] = kandPDF.map((k) => ({ chain: CHAIN, tokenId: k.tokenId, waktu: k.waktu, label: k.mode }));
const gridPDF = ujiKeluarga(titikPDF, { modal: MODALS[0]!, jeda: JEDA, kini: KINI, hari: HARI, jendelaJam: 48, minN: MIN_N });
for (const g of gridPDF.slice(0, 3)) console.log(`  ${g.ev.lolos ? "✅" : "—"} ${namaExit(g.exit)} | n ${g.ev.n}/${g.ev.nSinyal} total ${f1(g.ev.total)} tanpaTerbaik ${f1(g.ev.tanpaTerbaik)} | ${g.ev.kenapa}`);
console.log(`  grid lolos: ${gridPDF.filter((g) => g.ev.lolos).length}/${gridPDF.length}`);

// ── 2. KONTROL ──
console.log("\n═══ 2. KONTROL ═══");
// (a) PDF tanpa syarat akumulasi (stage 5–7 dilucuti)
const kandTanpaAkum = pindai({ p: PDF, tanpaAkumulasi: true });
console.log(`(a) tanpa akumulasi — kandidat ${kandTanpaAkum.length}`);
{ const h = jalankanVarian("kontrol: tanpa akumulasi", kandTanpaAkum, MODALS[0]!, PDF); baris.push(h); cetak(h); }

// (b) momentum bodoh: BUY bila mean5/mean20 > +0,3 % (garis nol) pada semesta yang sama
const kandMomentum: Kandidat[] = (() => {
  const sudah = new Set<number>(); const out: Kandidat[] = [];
  for (let t = AWAL + 24 * 3600e3; t <= KINI; t += PDF.tickMenit * 60e3) {
    for (const j of jalurs) {
      if (sudah.has(j.tokenId)) continue;
      const i = idxSampai(j.ts, t);
      if (i < 25 || t - j.ts[i]! > 5 * 60e3) continue;
      let m5 = 0, m20 = 0; for (let k = i - 4; k <= i; k++) m5 += j.p[k]!; for (let k = i - 19; k <= i; k++) m20 += j.p[k]!;
      if (m5 / 5 / (m20 / 20) - 1 <= 0.003) continue;
      const e = j.p[i]!;
      sudah.add(j.tokenId);
      out.push({ tokenId: j.tokenId, symbol: j.symbol, i, waktu: t, harga: e, skor: 0, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, skorLiq: 0, dd: 0, priorHigh: e * 3, rasioRun: 0, lantai: e * 0.65, tp1: e * 1.8, tp2: e * 3, mode: "reclaim", alasan: "momentum bodoh" });
    }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
})();
console.log(`(b) momentum bodoh — kandidat ${kandMomentum.length}`);
{ const h = jalankanVarian("kontrol: momentum bodoh", kandMomentum, MODALS[0]!, PDF); baris.push(h); cetak(h); }

// (c) acak-sesudah berpasangan: token bekas-runner YANG SAMA, waktu masuk acak sesudah token itu lolos semesta
let rngState = 12345;
const rnd = (): number => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; };
const acakHasil: number[] = []; let acakLolos = 0;
for (let seed = 0; seed < SEED; seed++) {
  rngState = 1000 + seed * 7919;
  const kandAcak: Kandidat[] = kandPDF.map((k) => {
    const j = jalurs.find((v) => v.tokenId === k.tokenId)!;
    const iMin = Math.max(20, idxSampai(j.ts, AWAL + PDF.umurJamMin * 3600e3));
    const iMax = j.ts.length - 5;
    if (iMax <= iMin) return k;
    const i = iMin + Math.floor(rnd() * (iMax - iMin));
    const e = j.p[i]!, iB0 = Math.max(0, idxSampai(j.ts, j.ts[i]! - PDF.basisMenit * 60e3));
    const lantai = minRange(j.p, iB0, i) * (1 - PDF.bufferSl);
    let iHigh = 0; for (let q = 0; q <= i; q++) if (j.p[q]! > j.p[iHigh]!) iHigh = q;
    return { ...k, i, waktu: j.ts[i]!, harga: e, lantai, tp1: e + (Math.max(j.p[iHigh]!, e * 1.2) - e) / 2, tp2: Math.max(j.p[iHigh]!, e * 1.2), alasan: "acak-sesudah" };
  });
  const h = jalankanVarian(`acak#${seed}`, kandAcak, MODALS[0]!, PDF);
  acakHasil.push(h.ev.total); if (h.ev.lolos) acakLolos++;
}
acakHasil.sort((a, b) => a - b);
const swTotal = baris[0]!.ev.total;
const pValue = acakHasil.filter((v) => v >= swTotal).length / Math.max(1, acakHasil.length);
console.log(`(c) acak-sesudah ${SEED} seed berpasangan: rata ${f1(acakHasil.reduce((a, b) => a + b, 0) / Math.max(1, acakHasil.length))} median ${f1(acakHasil[Math.floor(acakHasil.length / 2)] ?? 0)} p5 ${f1(acakHasil[Math.floor(acakHasil.length * 0.05)] ?? 0)} p95 ${f1(acakHasil[Math.floor(acakHasil.length * 0.95)] ?? 0)} | SW ${f1(swTotal)} → p = ${pValue.toFixed(3)} | seed LOLOS ${acakLolos}/${SEED}`);

// ── 2b. JENDELA BASIS & MODE ENTRY — `basisMenit` tidak diberi PDF, dan ±20 % terlalu sempit untuk menguji
//        konsepnya. Ini dilaporkan sebagai KERAPUHAN, bukan dipilih sebagai parameter terbaik. ──
console.log("\n═══ 2b. JENDELA BASIS (angka kami; dilaporkan, bukan dipilih) & MODE ENTRY ═══");
const varianBasis: Array<{ nama: string; n: number; total: number; tanpaTerbaik: number; lolos: boolean }> = [];
for (const menit of [120, 240, 720]) {
  const p: ParamSW = { ...PDF, basisMenit: menit };
  const h = jalankanVarian(`jendela basis ${menit} mnt`, pindai({ p }), MODALS[0]!, p);
  baris.push(h); cetak(h);
  varianBasis.push({ nama: h.nama, n: h.ev.n, total: h.ev.total, tanpaTerbaik: h.ev.tanpaTerbaik, lolos: h.ev.lolos });
}
{
  const hanyaReclaim = kandPDF.filter((k) => k.mode === "reclaim");
  const hanyaDip = kandPDF.filter((k) => k.mode === "base-dip");
  // Bacaan PALING KETAT dari PDF: "PULLBACK 50–85 % off prior high preferred" (hal. 6 order 04) diperlakukan
  // sebagai gate, bukan sekadar prioritas — jadi dd < 50 % ("lower priority", hal. 2) dibuang seluruhnya.
  const hanyaBand = kandPDF.filter((k) => k.dd >= PDF.ddMin && k.dd <= PDF.ddMaks);
  for (const [nm, kk] of [["hanya band dd 50–85 %", hanyaBand], ["hanya RECLAIM entry", hanyaReclaim], ["hanya BASE-DIP entry", hanyaDip]] as Array<[string, Kandidat[]]>) {
    const h = jalankanVarian(nm, kk, MODALS[0]!, PDF); baris.push(h); cetak(h);
    varianBasis.push({ nama: nm, n: h.ev.n, total: h.ev.total, tanpaTerbaik: h.ev.tanpaTerbaik, lolos: h.ev.lolos });
  }
}

// ── 3. SENSITIVITAS ±20 % (satu parameter per kali, BUKAN optimasi) ──
console.log("\n═══ 3. SENSITIVITAS ±20 % (bukan optimasi — melaporkan kerapuhan) ═══");
const sens: Array<{ param: string; arah: string; nilai: number; n: number; total: number; tanpaTerbaik: number; lolos: boolean }> = [];
for (const key of PARAM_SENS) {
  for (const arah of [-0.2, 0.2]) {
    const p: ParamSW = { ...PDF, [key]: PDF[key] * (1 + arah) } as ParamSW;
    if (key === "skorMin") p.skorMin = Math.round(p.skorMin);
    const k = pindai({ p });
    const h = jalankanVarian(`sens ${key}${arah > 0 ? "+" : ""}${(arah * 100).toFixed(0)}%`, k, MODALS[0]!, p);
    sens.push({ param: String(key), arah: arah > 0 ? "+20%" : "−20%", nilai: p[key], n: h.ev.n, total: h.ev.total, tanpaTerbaik: h.ev.tanpaTerbaik, lolos: h.ev.lolos });
    console.log(`  ${h.ev.lolos ? "✅" : "—"} ${String(key).padEnd(14)} ${arah > 0 ? "+20%" : "−20%"} → ${String(p[key]).padStart(10)} | n ${String(h.ev.n).padStart(3)} total ${f1(h.ev.total).padStart(8)} tanpaTerbaik ${f1(h.ev.tanpaTerbaik).padStart(8)}`);
  }
}
// safety hanya field tetap (menghapus bias cap-waktu gmgn/security)
{
  const k = pindai({ p: PDF, safetyTetap: true });
  const h = jalankanVarian("safety hanya field tetap", k, MODALS[0]!, PDF); baris.push(h); cetak(h);
}

// ── 4. keluaran ──
const lolosUtama = baris[0]!.ev.lolos;
const nTokenUnik = new Set(kandPDF.map((k) => k.tokenId)).size;
const kontrolA = baris.find((b) => b.nama.includes("tanpa akumulasi"))?.ev.total ?? 0;
const kontrolB = baris.find((b) => b.nama.includes("momentum bodoh"))?.ev.total ?? 0;
const vonis = !lolosUtama ? "TIDAK LOLOS"
  : swTotal <= Math.max(kontrolA, kontrolB) ? "LOLOS tapi TIDAK mengalahkan kontrol"
  : pValue > 0.05 ? "LOLOS tapi tidak beda dari acak-sesudah"
  : nTokenUnik < 20 ? "LOLOS tapi token unik < 20"
  : "LOLOS & MENGALAHKAN KONTROL";
console.log(`\n═══ VONIS: ${vonis} ═══  (token unik ${nTokenUnik}, p acak ${pValue.toFixed(3)}, kontrol akumulasi ${f1(kontrolA)}, momentum ${f1(kontrolB)})`);

if (TULIS) {
  const out = {
    dibuat: new Date().toISOString(), chain: CHAIN, awal: AWAL, kini: KINI, hari: HARI, jedaDtk: JEDA / 1000,
    modal: MODALS, fee: FEE_CHAIN, minN: MIN_N, param: PDF, paramSensitivitas: PARAM_SENS,
    vonis, pValueAcak: pValue, nTokenUnik, cekMesin: { n: cekMesin.length, cocok: cekCocok, baris: cekMesin },
    keterbatasan: [
      "dampak harga (price impact) diabaikan — sama seperti riset A–S",
      "security_json/gmgn_json tidak bercap waktu → varian 'safety hanya field tetap' dilaporkan terpisah",
      "vol24h_usd agregat 24 jam bergulir, bukan volume per menit → dimensi D (volume tape) kasar",
      "smart money per menit tidak ada → komponen itu UNKNOWN, tidak pernah menaikkan skor E (perintah PDF hal. 7)",
      "bias bertahan hidup: tabel tokens hanya memuat token yang pernah masuk semesta pemantauan kami",
      "jalur berakhir di ekspor; posisi yang belum keluar tercatat 'akhir data'",
    ],
    kandidat: kandPDF.map((k) => ({ ...k, waktuIso: new Date(k.waktu).toISOString() })),
    hasil: baris.map((b) => ({ nama: b.nama, modal: b.modal, nKandidat: b.nKandidat, nToken: b.nToken, portofolio: b.portofolio, ev: b.ev })),
    gridBaku: gridPDF.map((g) => ({ exit: namaExit(g.exit), n: g.ev.n, total: g.ev.total, tanpaTerbaik: g.ev.tanpaTerbaik, lolos: g.ev.lolos, kenapa: g.ev.kenapa })),
    kontrolAcak: { seed: SEED, rata: acakHasil.reduce((a, b) => a + b, 0) / Math.max(1, acakHasil.length), median: acakHasil[Math.floor(acakHasil.length / 2)] ?? 0, p5: acakHasil[Math.floor(acakHasil.length * 0.05)] ?? 0, p95: acakHasil[Math.floor(acakHasil.length * 0.95)] ?? 0, nLolos: acakLolos, semua: acakHasil },
    sensitivitas: sens, varianBasis,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(`${OUT}.json`, JSON.stringify(out, null, 1));
  console.log(`ditulis: ${OUT}.json (${(fs.statSync(`${OUT}.json`).size / 1e6).toFixed(2)} MB)`);
}
