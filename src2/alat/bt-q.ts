// KELUARGA Q (17 Sep 2026) — "DUMB MONEY / EXIT LIQUIDITY SCORE" per wallet.
//
// Ide user: ada trader (bukan dev) yang BERULANG kali jadi exit liquidity — beli di tengah kenaikan/dekat pucuk,
// average up berkali-kali, masuk jauh dari support, dan sering jadi pembeli saat wallet pintar mulai distribusi.
// Kalau wallet seperti itu bisa DIBERI SKOR dari tape yang sudah kita rekam, skornya bisa dipakai dua arah:
//   (a) entry: beli di support ketika wallet Smart membeli dan wallet Dumb TIDAK ada;
//   (b) exit/kontra: kerumunan wallet Dumb yang beli berulang di dekat pucuk = penanda distribusi;
//   (c) saringan: tolak masuk keluarga lain (alert KOL) bila kerumunan Dumb sedang aktif.
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/…/scratchpad/bt-data.db npx tsx src2/alat/bt-q.ts
//   opsi: --hari 15 --kini <ms> --jeda 45 --modal 40,8 --minN 30 --ulangAcak 5 --tulis 0 --out docs/riset/hasil-q
//
// ATURAN KEJUJURAN (sama dengan lib-bt, tidak ada yang dilonggarkan):
//   • fitur sebuah trade hanya dari harga ≤ waktu trade; label hasil hanya dipakai untuk MENILAI, tidak pernah
//     masuk ke fitur pada waktu yang sama;
//   • skor wallet WALK-FORWARD: skor yang berlaku pada hari D dihitung HANYA dari trade wallet itu < hari D
//     (dan hanya dari trade yang jendela hasil 60 menitnya sudah lewat sebelum D) — jadi tidak ada look-ahead;
//   • titik masuk memakai jeda 45 dtk, harga masuk = snapshot pertama ≥ sinyal + jeda (indeksMasuk lib-bt);
//   • fee nyata per chain (FEE_DEFAULT) + skenario 3 %/sisi; aturan lolos dipakai apa adanya lewat evaluasi();
//   • kontrol acak 5 ulangan: wallet acak dengan JUMLAH TRADE SAMA diberi label Smart/Dumb, lalu sinyal yang
//     sama persis dijalankan ulang — sinyal harus mengalahkan sebaran kontrol, bukan cuma positif.
//   • dampak harga (price impact) diabaikan, sama seperti riset A–P.
import fs from "node:fs";
import path from "node:path";
import { deteksiSupport, zonaAktif, type BarHarga, type HasilSupport, type TxTapeSup as TxSup } from "../keputusan/support.js";
import {
  bukaDb, evaluasi, indeksMasuk, loadJalur, simulasiLengkap, f1,
  FEE_DEFAULT, GRID_EXIT, type Evaluasi, type Exit, type Fee, type Trade,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const HARI = argN("hari", 15);
const DARI = KINI - HARI * 86400e3;
const JEDA = argN("jeda", 45) * 1000;
const MODALS = argS("modal", "40,8").split(",").map(Number);
const MIN_N = argN("minN", 30);
const N_ACAK = argN("ulangAcak", 5);
const TULIS = argN("tulis", 1) === 1;
const OUT = argS("out", "docs/riset/hasil-q");
const ISO = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);
const HARI_KUNCI = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const FEE_3PCT: Record<string, Fee> = Object.fromEntries(
  Object.entries(FEE_DEFAULT).map(([k, v]) => [k, { pct: 0.03, tetap: v.tetap, slip: 0.015 }]),
) as Record<string, Fee>;

// ═══════════════════════════════════════ 1. muat tape ═══════════════════════════════════════
interface Tx { ts: number; chain: string; wallet: string; handle: string | null; side: "buy" | "sell"; usd: number; tokenId: number; ca: string }

function muatTape(): Tx[] {
  const out: Tx[] = [];
  const rh = db.prepare(
    `SELECT r.ts_ms ts, r.wallet, r.handle, lower(r.side) side, r.usd, t.id tokenId, r.token ca
       FROM rh_tape r JOIN tokens t ON t.chain = 'robinhood' AND lower(t.address) = lower(r.token)
      WHERE r.ts_ms > ? AND r.ts_ms <= ? AND r.wallet IS NOT NULL AND r.usd > 0`,
  ).all(DARI, KINI) as Array<Omit<Tx, "chain">>;
  for (const r of rh) if (r.side === "buy" || r.side === "sell") out.push({ ...r, chain: "robinhood" });
  const wb = db.prepare(
    `SELECT w.ts_ms ts, w.chain, w.wallet, w.handle, lower(w.side) side, w.usd, t.id tokenId, w.token_address ca
       FROM wb_tape w JOIN tokens t ON t.chain = w.chain AND lower(t.address) = lower(w.token_address)
      WHERE w.ts_ms > ? AND w.ts_ms <= ? AND w.wallet IS NOT NULL AND w.usd > 0`,
  ).all(DARI, KINI) as Tx[];
  for (const r of wb) if (r.side === "buy" || r.side === "sell") out.push(r);
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

// ═══════════════════════════════════════ 2. jalur harga ═══════════════════════════════════════
interface Jalur { ts: Float64Array; p: Float64Array; vol: Float64Array }
const qJalur = db.prepare("SELECT ts, price_usd p, vol24h_usd v FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
const jalurCache = new Map<number, Jalur>();
function jalur(tokenId: number): Jalur {
  let j = jalurCache.get(tokenId);
  if (j) return j;
  const rows = qJalur.all(tokenId, DARI - 7 * 3600e3, KINI + 7 * 3600e3) as Array<{ ts: number; p: number; v: number | null }>;
  // token_snapshots tidak punya volume per bar; proksi = kenaikan vol24h antar snapshot (dipakai juga di riset P).
  const vol = new Float64Array(rows.length);
  for (let i = 1; i < rows.length; i++) { const d = (rows[i]!.v ?? 0) - (rows[i - 1]!.v ?? 0); vol[i] = d > 0 ? d : 0; }
  j = { ts: Float64Array.from(rows.map((r) => r.ts)), p: Float64Array.from(rows.map((r) => r.p)), vol };
  jalurCache.set(tokenId, j);
  return j;
}
function idxSebelum(ts: Float64Array, waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= waktu) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
/**
 * Harga pada waktu t = snapshot TERDEKAT dalam ±tol; null bila tidak ada.
 * (Versi pertama mengambil snapshot TERBARU yang masih masuk toleransi — "harga 5 menit lalu" bisa terambil
 *  dari 3 menit lalu sehingga kenaikan sebelum beli tercatat terlalu kecil. Ditemukan lewat uji sintetis.)
 */
function hargaPada(j: Jalur, t: number, tol = 90e3): number | null {
  const k = idxSebelum(j.ts, t);
  let terbaik: number | null = null, jarak = Infinity;
  for (const i of [k, k + 1]) {
    if (i < 0 || i >= j.ts.length) continue;
    const d = Math.abs(j.ts[i]! - t);
    if (d < jarak) { jarak = d; terbaik = j.p[i]!; }
  }
  return jarak <= tol ? terbaik : null;
}
/** min, max, dan rata-rata harga pada [t0, t1]; null bila tidak ada titik. */
function statRentang(j: Jalur, t0: number, t1: number): { lo: number; hi: number; avg: number; n: number } | null {
  const a = idxSebelum(j.ts, t0), b = idxSebelum(j.ts, t1);
  const mulai = a < 0 ? 0 : (j.ts[a]! < t0 ? a + 1 : a);
  if (b < 0 || b < mulai) return null;
  let lo = Infinity, hi = -Infinity, jum = 0, n = 0;
  for (let i = mulai; i <= b; i++) { const p = j.p[i]!; if (p < lo) lo = p; if (p > hi) hi = p; jum += p; n++; }
  return n === 0 ? null : { lo, hi, avg: jum / n, n };
}

// ════════════════════════ 2b. zona support STRUKTURAL (src2/keputusan/support.ts) ════════════════════════
// Perintah user: support TIDAK boleh "turun x % dari ATH". Zona dihitung dari struktur chart + tape,
// hanya dari data ≤ waktu keputusan. Cache per (token, ember 5 menit) karena zona bergerak lambat.
const tapePerToken = new Map<number, TxSup[]>();
const supCache = new Map<string, HasilSupport>();
function supportPada(tokenId: number, ts: number): HasilSupport {
  const k = `${tokenId}|${Math.floor(ts / (5 * 60e3))}`;
  let h = supCache.get(k);
  if (h) return h;
  const j = jalur(tokenId);
  const bar: BarHarga[] = [];
  const t0 = ts - 6 * 3600e3;
  const a0 = Math.max(0, idxSebelum(j.ts, t0));
  for (let i = a0; i < j.ts.length; i++) { const t = j.ts[i]!; if (t < t0) continue; if (t > ts) break; bar.push({ ts: t, harga: j.p[i]!, vol: j.vol[i]! }); }
  const tp = (tapePerToken.get(tokenId) ?? []).filter((x) => x.ts >= t0 && x.ts <= ts);
  h = deteksiSupport(bar, tp, ts);
  if (supCache.size > 60000) supCache.clear();
  supCache.set(k, h);
  return h;
}

// ═══════════════════════════════════════ 3. fitur per trade beli ═══════════════════════════════════════
export interface FiturBeli {
  ts: number; chain: string; wallet: string; tokenId: number; usd: number; harga: number;
  posisi1h: number;       // (p − low1h) / (high1h − low1h); 0 = di support, 1 = di pucuk
  posisi6h: number;
  dariPuncak6h: number;   // p / high6h; 1 = tepat di ATH lokal 6 jam
  naik5m: number; naik15m: number; naik60m: number;
  beliKeN: number;        // beli ke-berapa wallet ini di token ini dalam 6 jam terakhir
  avgUp: number;          // 1 = harga ini > rata-rata harga beli wallet sebelumnya di token ini; 0 = average-down; −1 = beli pertama
  jarakVwap1h: number;    // p / rata-rata harga 1 jam − 1
  jarakEma20: number;     // p / EMA(20 snapshot) − 1
  setelahImpuls: number;  // 1 = ada lonjakan ≥ +30 % dalam 5 mnt yang berakhir ≤ 2 mnt sebelum beli
  smartJual15m: number;   // 1 = wallet Smart (walk-forward) net JUAL di token ini dalam 15 mnt terakhir
  sizeRasio: number;      // usd / median usd beli wallet ini sebelumnya (1 bila belum ada riwayat)
  zonaSkor: number;       // skor zona support STRUKTURAL yang sedang disentuh (0 = tidak di zona valid)
  nZonaValid: number;     // jumlah zona support valid yang terlihat saat itu (untuk scaling 1-1-2-4)
  strukturNaik: number;   // 1 = BOS_NAIK/CHOCH_NAIK, 0 = netral, −1 = BOS_TURUN/CHOCH_TURUN
  // hasil (hanya untuk penilaian & pelatihan, tidak pernah jadi fitur)
  ret60: number;          // harga 60 mnt sesudah / harga − 1
  maks60: number;         // puncak 60 mnt sesudah / harga − 1
  min60: number;          // dasar 60 mnt sesudah / harga − 1
  labelExitLiq: number;   // 1 = beli dalam 10 % puncak 6 jam LALU −40 % dalam 60 mnt tanpa wallet itu jual dulu
  labelTurun30: number;   // 1 = min60 ≤ −30 %
  labelNaik30: number;    // 1 = maks60 ≥ +30 %
}

function ema(j: Jalur, i: number, n = 20): number {
  const k = 2 / (n + 1);
  let e = j.p[Math.max(0, i - n * 3)]!;
  for (let x = Math.max(0, i - n * 3) + 1; x <= i; x++) e = j.p[x]! * k + e * (1 - k);
  return e;
}

function hitungFitur(tape: Tx[], smartSet: Set<string>): FiturBeli[] {
  // riwayat beli per (wallet, token) untuk beliKeN / avgUp, dan ukuran per wallet
  const riwayat = new Map<string, Array<{ ts: number; harga: number }>>();
  const sizeWallet = new Map<string, number[]>();
  // jual bersih wallet Smart per token dalam jendela berjalan
  const jualSmart = new Map<number, Array<{ ts: number; usd: number }>>();
  const out: FiturBeli[] = [];
  for (const tx of tape) {
    const j = jalur(tx.tokenId);
    if (j.ts.length < 5) continue;
    const kunciST = `${tx.chain}|${tx.wallet.toLowerCase()}`;
    if (smartSet.has(kunciST)) {
      const arr = jualSmart.get(tx.tokenId) ?? [];
      arr.push({ ts: tx.ts, usd: tx.side === "sell" ? tx.usd : -tx.usd });
      jualSmart.set(tx.tokenId, arr);
    }
    if (tx.side !== "buy") continue;
    const p = hargaPada(j, tx.ts);
    if (p === null || p <= 0) continue;
    const i = idxSebelum(j.ts, tx.ts + 90e3);
    const s1 = statRentang(j, tx.ts - 3600e3, tx.ts);
    const s6 = statRentang(j, tx.ts - 6 * 3600e3, tx.ts);
    if (!s1 || !s6) continue;
    const span1 = s1.hi - s1.lo, span6 = s6.hi - s6.lo;
    const h5 = hargaPada(j, tx.ts - 5 * 60e3, 120e3), h15 = hargaPada(j, tx.ts - 15 * 60e3, 180e3), h60 = hargaPada(j, tx.ts - 3600e3, 300e3);
    // impuls: lonjakan ≥ +30 % dalam 5 mnt yang berakhir antara 7 dan 0 mnt sebelum beli
    let impuls = 0;
    for (let a = i; a >= 0 && j.ts[a]! >= tx.ts - 7 * 60e3; a--) {
      const b = hargaPada(j, j.ts[a]! - 5 * 60e3, 120e3);
      if (b !== null && b > 0 && j.p[a]! / b - 1 >= 0.3) { impuls = 1; break; }
    }
    // Smart net jual 15 mnt
    const arrS = jualSmart.get(tx.tokenId) ?? [];
    let netSmart = 0;
    for (let a = arrS.length - 1; a >= 0 && arrS[a]!.ts >= tx.ts - 15 * 60e3; a--) if (arrS[a]!.ts < tx.ts) netSmart += arrS[a]!.usd;
    // riwayat wallet-token
    const kunci = `${kunciST}|${tx.tokenId}`;
    const rw = (riwayat.get(kunci) ?? []).filter((r) => r.ts >= tx.ts - 6 * 3600e3);
    const avgPrev = rw.length ? rw.reduce((a, b) => a + b.harga, 0) / rw.length : null;
    const sz = sizeWallet.get(kunciST) ?? [];
    const medSz = sz.length ? [...sz].sort((a, b) => a - b)[Math.floor((sz.length - 1) / 2)]! : null;
    // hasil 60 menit
    const depan = statRentang(j, tx.ts, tx.ts + 3600e3);
    const p60 = hargaPada(j, tx.ts + 3600e3, 300e3);
    if (!depan) { riwayat.set(kunci, [...rw, { ts: tx.ts, harga: p }]); sizeWallet.set(kunciST, [...sz, tx.usd]); continue; }
    // apakah wallet ini menjual sebelum harga −40 %?
    let jualDulu = 0;
    for (const t2 of tape) { if (t2.ts <= tx.ts) continue; if (t2.ts > tx.ts + 3600e3) break; }
    const f: FiturBeli = {
      ts: tx.ts, chain: tx.chain, wallet: tx.wallet.toLowerCase(), tokenId: tx.tokenId, usd: tx.usd, harga: p,
      posisi1h: span1 > 0 ? Math.max(0, Math.min(1, (p - s1.lo) / span1)) : 0.5,
      posisi6h: span6 > 0 ? Math.max(0, Math.min(1, (p - s6.lo) / span6)) : 0.5,
      dariPuncak6h: s6.hi > 0 ? p / s6.hi : 1,
      naik5m: h5 ? p / h5 - 1 : 0, naik15m: h15 ? p / h15 - 1 : 0, naik60m: h60 ? p / h60 - 1 : 0,
      beliKeN: rw.length + 1,
      avgUp: avgPrev === null ? -1 : (p > avgPrev ? 1 : 0),
      jarakVwap1h: s1.avg > 0 ? p / s1.avg - 1 : 0,
      jarakEma20: i >= 0 ? (() => { const e = ema(j, i); return e > 0 ? p / e - 1 : 0; })() : 0,
      setelahImpuls: impuls,
      smartJual15m: netSmart > 0 ? 1 : 0,
      sizeRasio: medSz && medSz > 0 ? tx.usd / medSz : 1,
      zonaSkor: 0, nZonaValid: 0, strukturNaik: 0,
      ret60: p60 ? p60 / p - 1 : depan.n ? 0 : 0,
      maks60: depan.hi / p - 1, min60: depan.lo / p - 1,
      labelExitLiq: 0, labelTurun30: 0, labelNaik30: 0,
    };
    const sup = supportPada(tx.tokenId, tx.ts);
    const za = zonaAktif(sup, 0, 2);
    f.zonaSkor = za ? za.skor : 0;
    f.nZonaValid = sup.zona.filter((z) => z.valid).length;
    f.strukturNaik = sup.struktur === "BOS_NAIK" || sup.struktur === "CHOCH_NAIK" ? 1 : sup.struktur === "BOS_TURUN" || sup.struktur === "CHOCH_TURUN" ? -1 : 0;
    f.labelTurun30 = f.min60 <= -0.3 ? 1 : 0;
    f.labelNaik30 = f.maks60 >= 0.3 ? 1 : 0;
    f.labelExitLiq = f.dariPuncak6h >= 0.9 && f.min60 <= -0.4 && jualDulu === 0 ? 1 : 0;
    out.push(f);
    riwayat.set(kunci, [...rw, { ts: tx.ts, harga: p }]);
    sizeWallet.set(kunciST, [...sz, tx.usd]);
  }
  // koreksi labelExitLiq: buang kasus wallet menjual token itu sebelum dasar 60 mnt tercapai
  const jualIdx = new Map<string, number[]>();
  for (const tx of tape) if (tx.side === "sell") {
    const k = `${tx.chain}|${tx.wallet.toLowerCase()}|${tx.tokenId}`;
    const a = jualIdx.get(k) ?? []; a.push(tx.ts); jualIdx.set(k, a);
  }
  for (const f of out) if (f.labelExitLiq === 1) {
    const a = jualIdx.get(`${f.chain}|${f.wallet}|${f.tokenId}`) ?? [];
    if (a.some((t) => t > f.ts && t <= f.ts + 3600e3)) f.labelExitLiq = 0;
  }
  return out;
}

// ═══════════════════════════════════════ 4. skor wallet walk-forward ═══════════════════════════════════════
export interface SkorWallet { n: number; rPucuk: number; rAvgUp: number; rExitLiq: number; rDip: number; hit: number; dumb: number; smart: number }
const kunciW = (chain: string, wallet: string) => `${chain}|${wallet.toLowerCase()}`;

function agregat(fs2: FiturBeli[]): SkorWallet {
  const n = fs2.length;
  const bagi = (v: number) => (n ? v / n : 0);
  const rPucuk = bagi(fs2.filter((f) => f.dariPuncak6h >= 0.9).length);
  const ulang = fs2.filter((f) => f.avgUp >= 0);
  const rAvgUp = ulang.length ? ulang.filter((f) => f.avgUp === 1).length / ulang.length : 0;
  const rExitLiq = bagi(fs2.filter((f) => f.labelExitLiq === 1).length);
  const rDip = bagi(fs2.filter((f) => f.posisi6h <= 0.3).length);
  const hit = bagi(fs2.filter((f) => f.labelNaik30 === 1).length);
  return { n, rPucuk, rAvgUp, rExitLiq, rDip, hit, dumb: 100 * (0.4 * rExitLiq + 0.3 * rPucuk + 0.3 * rAvgUp), smart: 100 * (0.5 * rDip + 0.5 * hit) };
}

/** skor per hari: hari D memakai hanya trade < awal hari D yang jendela hasilnya (60 mnt) sudah lewat. */
function skorWalkForward(fitur: FiturBeli[]): Map<string, Map<string, SkorWallet>> {
  const hari = [...new Set(fitur.map((f) => HARI_KUNCI(f.ts)))].sort();
  const out = new Map<string, Map<string, SkorWallet>>();
  for (const d of hari) {
    const batas = Date.parse(`${d}T00:00:00Z`) - 3600e3; // jendela hasil 60 mnt harus sudah tertutup
    const per = new Map<string, FiturBeli[]>();
    for (const f of fitur) { if (f.ts >= batas) continue; const k = kunciW(f.chain, f.wallet); const a = per.get(k) ?? []; a.push(f); per.set(k, a); }
    const m = new Map<string, SkorWallet>();
    for (const [k, v] of per) m.set(k, agregat(v));
    out.set(d, m);
  }
  return out;
}

// ═══════════════════════════════════════ 5. AUC per fitur ═══════════════════════════════════════
function auc(nilai: number[], label: number[]): number {
  const idx = nilai.map((v, i) => [v, label[i]!] as const).sort((a, b) => a[0] - b[0]);
  let r = 0, i = 0, pos = 0, neg = 0;
  const rank = new Array<number>(idx.length);
  while (i < idx.length) {
    let jx = i; while (jx + 1 < idx.length && idx[jx + 1]![0] === idx[i]![0]) jx++;
    const rr = (i + jx) / 2 + 1;
    for (let k = i; k <= jx; k++) rank[k] = rr;
    i = jx + 1;
  }
  for (let k = 0; k < idx.length; k++) { if (idx[k]![1] === 1) { pos++; r += rank[k]!; } else neg++; }
  return pos === 0 || neg === 0 ? 0.5 : (r - (pos * (pos + 1)) / 2) / (pos * neg);
}

// ═══════════════════════════════════════ 6. regresi logistik (inti belajar otomatis) ═══════════════════════════════════════
const NAMA_FITUR = ["posisi1h", "posisi6h", "dariPuncak6h", "naik5m", "naik15m", "naik60m", "beliKeN", "avgUp", "jarakVwap1h", "jarakEma20", "setelahImpuls", "smartJual15m", "sizeRasio", "zonaSkor", "nZonaValid", "strukturNaik"] as const;
const vektor = (f: FiturBeli): number[] => [f.posisi1h, f.posisi6h, f.dariPuncak6h, Math.max(-1, Math.min(3, f.naik5m)), Math.max(-1, Math.min(5, f.naik15m)), Math.max(-1, Math.min(10, f.naik60m)), Math.min(10, f.beliKeN), f.avgUp, Math.max(-1, Math.min(3, f.jarakVwap1h)), Math.max(-1, Math.min(3, f.jarakEma20)), f.setelahImpuls, f.smartJual15m, Math.min(10, f.sizeRasio), f.zonaSkor, Math.min(6, f.nZonaValid), f.strukturNaik];

function latihLogit(X: number[][], y: number[], iter = 400, lr = 0.35): { w: number[]; b: number; mu: number[]; sd: number[] } {
  const d = X[0]!.length, n = X.length;
  const mu = new Array(d).fill(0), sd = new Array(d).fill(1);
  for (let k = 0; k < d; k++) { mu[k] = X.reduce((a, r) => a + r[k]!, 0) / n; sd[k] = Math.sqrt(X.reduce((a, r) => a + (r[k]! - mu[k]) ** 2, 0) / n) || 1; }
  const Z = X.map((r) => r.map((v, k) => (v - mu[k]!) / sd[k]!));
  const w = new Array(d).fill(0); let b = 0;
  for (let it = 0; it < iter; it++) {
    const gw = new Array(d).fill(0); let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b; for (let k = 0; k < d; k++) z += w[k]! * Z[i]![k]!;
      const e = 1 / (1 + Math.exp(-z)) - y[i]!;
      for (let k = 0; k < d; k++) gw[k] += e * Z[i]![k]!;
      gb += e;
    }
    for (let k = 0; k < d; k++) w[k] -= (lr * gw[k]!) / n + lr * 0.002 * w[k]!;
    b -= (lr * gb) / n;
  }
  return { w, b, mu, sd };
}
const prediksi = (m: { w: number[]; b: number; mu: number[]; sd: number[] }, x: number[]): number => {
  let z = m.b; for (let k = 0; k < x.length; k++) z += m.w[k]! * ((x[k]! - m.mu[k]!) / m.sd[k]!);
  return 1 / (1 + Math.exp(-z));
};

// ═══════════════════════════════════════ 7. mesin uji sinyal ═══════════════════════════════════════
interface Titik { chain: string; tokenId: number; waktu: number }
// Sel dengan puluhan ribu titik (mis. "struktural saja") disampel SISTEMATIS (tiap k-titik, urut waktu) supaya
// waktu jalan masuk akal; sampel sistematis menjaga sebaran waktu, jadi uji pecah-waktu tetap sahih.
const MAKS_TITIK = 6000;
function ujiTitik(titikIn: Titik[], modal: number, fee: Record<string, Fee>, minN: number): { exit: Exit; ev: Evaluasi } | null {
  if (titikIn.length === 0) return null;
  const urutT = [...titikIn].sort((a, b) => a.waktu - b.waktu);
  const k = Math.ceil(urutT.length / MAKS_TITIK);
  const titik = k <= 1 ? urutT : urutT.filter((_, i) => i % k === 0);
  const siap = titik.map((t) => { const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + 6 * 3600e3); const i0 = indeksMasuk(s, t.waktu + JEDA); return i0 < 0 ? null : { t, s, i0 }; })
    .filter((v): v is NonNullable<typeof v> => v !== null);
  if (siap.length === 0) return null;
  const waktu = siap.map((k) => k.t.waktu).sort((a, b) => a - b);
  const tengah = waktu[Math.floor(waktu.length / 2)]!;
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, x, modal, fee[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  const hasil = GRID_EXIT.map((x) => ({ exit: x, ev: evaluasi(jalankan(x), jalankan, x, tengah, minN) }));
  hasil.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
  return hasil[0]!;
}

// ═══════════════════════════════════════ jalan ═══════════════════════════════════════
const laporan: string[] = [];
const J: Record<string, unknown> = { dibuat: new Date().toISOString(), kini: KINI, hari: HARI, jedaDtk: JEDA / 1000, minN: MIN_N };
const tulis = (s: string) => { laporan.push(s); console.log(s); };

tulis(`# Riset Q — Dumb Money / Exit Liquidity Score per wallet (${ISO(KINI)})`);
tulis("");
tulis(`Rentang data: ${ISO(DARI)} → ${ISO(KINI)} (${HARI} hari). Skrip: \`src2/alat/bt-q.ts\`.`);
tulis("");

const tape = muatTape();
for (const t of tape) {
  const a = tapePerToken.get(t.tokenId) ?? [];
  a.push({ ts: t.ts, wallet: `${t.chain}|${t.wallet.toLowerCase()}`, side: t.side, usd: t.usd });
  tapePerToken.set(t.tokenId, a);
}
tulis("## 1. Kelayakan data per chain");
tulis("");
const perChain = new Map<string, { tx: number; beli: number; wallet: Set<string>; token: Set<number> }>();
for (const t of tape) {
  const c = perChain.get(t.chain) ?? { tx: 0, beli: 0, wallet: new Set<string>(), token: new Set<number>() };
  c.tx++; if (t.side === "buy") c.beli++; c.wallet.add(t.wallet.toLowerCase()); c.token.add(t.tokenId);
  perChain.set(t.chain, c);
}
tulis("| chain | tx tape (token dikenal) | beli | wallet | token |");
tulis("|---|---|---|---|---|");
for (const [c, v] of perChain) tulis(`| ${c} | ${v.tx} | ${v.beli} | ${v.wallet.size} | ${v.token.size} |`);
tulis("");
const arcN = (db.prepare("SELECT COUNT(*) n, MIN(pada) a, MAX(pada) b FROM arc_trader").get() as { n: number; a: number; b: number });
tulis(`**Arc**: \`arc_trader\` berisi ${arcN.n} baris tetapi agregat per JENDELA pindaian (${ISO(arcN.a)} → ${ISO(arcN.b)}, ≈ ${((arcN.b - arcN.a) / 3600e3).toFixed(1)} jam), bukan per-trade dengan harga → **tidak bisa dipakai** untuk fitur posisi-entry. Butuh kolektor per-swap (lihat rancangan).`);
tulis("");

console.error("menghitung fitur pass-1…");
let fitur = hitungFitur(tape, new Set());       // pass 1: tanpa set Smart (smartJual15m = 0)
let skorHari = skorWalkForward(fitur);
// pass 2: set Smart dari pass 1 (walk-forward per hari) untuk mengisi fitur smartJual15m
const smartGlobal = new Set<string>();
{
  const akhir = [...skorHari.keys()].sort().pop();
  if (akhir) for (const [k, v] of skorHari.get(akhir)!) if (v.n >= 5 && v.smart >= 50) smartGlobal.add(k);
}
console.error(`pass-2 dengan ${smartGlobal.size} wallet Smart…`);
fitur = hitungFitur(tape, smartGlobal);
skorHari = skorWalkForward(fitur);

J.fitur = { n: fitur.length, perChain: Object.fromEntries([...perChain].map(([c, v]) => [c, { tx: v.tx, beli: v.beli, wallet: v.wallet.size, token: v.token.size }])) };
tulis(`Beli dengan harga saat trade **dan** jalur 60 mnt sesudahnya: **${fitur.length}** (${[...new Set(fitur.map((f) => f.chain))].map((c) => `${c} ${fitur.filter((f) => f.chain === c).length}`).join(", ")}).`);
tulis("");

// ── 2. daya pisah fitur ──────────────────────────────────────────────────────────────────
tulis("## 2. Fitur mana yang memisahkan?");
tulis("");
tulis("AUC = peluang sebuah fitur memberi nilai lebih tinggi pada kasus positif daripada negatif (0,50 = tidak berguna).");
tulis("");
tulis("| fitur | AUC vs turun −30 %/60 mnt | AUC vs naik +30 %/60 mnt | AUC vs label exit-liquidity |");
tulis("|---|---|---|---|");
const aucTab: Record<string, number[]> = {};
for (let k = 0; k < NAMA_FITUR.length; k++) {
  const v = fitur.map((f) => vektor(f)[k]!);
  const a1 = auc(v, fitur.map((f) => f.labelTurun30)), a2 = auc(v, fitur.map((f) => f.labelNaik30)), a3 = auc(v, fitur.map((f) => f.labelExitLiq));
  aucTab[NAMA_FITUR[k]!] = [a1, a2, a3];
  tulis(`| ${NAMA_FITUR[k]} | ${a1.toFixed(3)} | ${a2.toFixed(3)} | ${a3.toFixed(3)} |`);
}
J.auc = aucTab;
tulis("");
tulis(`Basis: turun −30 %/60 mnt **${(100 * fitur.filter((f) => f.labelTurun30).length / fitur.length).toFixed(1)} %**, naik +30 %/60 mnt **${(100 * fitur.filter((f) => f.labelNaik30).length / fitur.length).toFixed(1)} %**, label exit-liquidity **${(100 * fitur.filter((f) => f.labelExitLiq).length / fitur.length).toFixed(1)} %** dari ${fitur.length} beli.`);
tulis("");

// regresi logistik walk-forward (paruh 1 latih → paruh 2 uji)
const urut = [...fitur].sort((a, b) => a.ts - b.ts);
const potong = Math.floor(urut.length / 2);
const latih = urut.slice(0, potong), uji = urut.slice(potong);
const mdl = latihLogit(latih.map(vektor), latih.map((f) => f.labelTurun30));
const aucUji = auc(uji.map((f) => prediksi(mdl, vektor(f))), uji.map((f) => f.labelTurun30));
const aucLatih = auc(latih.map((f) => prediksi(mdl, vektor(f))), latih.map((f) => f.labelTurun30));
J.logit = { aucLatih, aucUji, bobot: Object.fromEntries(NAMA_FITUR.map((n, i) => [n, mdl.w[i]!])) };
tulis(`**Regresi logistik** (13 fitur → P(turun −30 % dalam 60 mnt)), dilatih pada paruh-1 (${latih.length} beli) dan diuji pada paruh-2 (${uji.length} beli): AUC latih ${aucLatih.toFixed(3)}, **AUC uji ${aucUji.toFixed(3)}**. Bobot terbesar: ${NAMA_FITUR.map((n, i) => [n, mdl.w[i]!] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5).map(([n, w]) => `${n} ${w >= 0 ? "+" : ""}${w.toFixed(2)}`).join(", ")}.`);
tulis("");

// ── 3. papan wallet ─────────────────────────────────────────────────────────────────────
const hariAkhir = [...skorHari.keys()].sort().pop()!;
const papan = [...skorHari.get(hariAkhir)!].filter(([, v]) => v.n >= 8).sort((a, b) => b[1].dumb - a[1].dumb);
tulis("## 3. Papan wallet (skor akhir rentang, n ≥ 8 beli)");
tulis("");
tulis(`Wallet dengan ≥ 8 beli berfitur: **${papan.length}**.`);
tulis("");
tulis("| peringkat Dumb | wallet | chain | n | rPucuk | rAvgUp | rExitLiq | hit +30 % | Dumb | Smart |");
tulis("|---|---|---|---|---|---|---|---|---|---|");
for (const [k, v] of papan.slice(0, 12)) {
  const [c, w] = k.split("|");
  tulis(`| | ${w!.slice(0, 10)}… | ${c} | ${v.n} | ${(v.rPucuk * 100).toFixed(0)}% | ${(v.rAvgUp * 100).toFixed(0)}% | ${(v.rExitLiq * 100).toFixed(0)}% | ${(v.hit * 100).toFixed(0)}% | ${v.dumb.toFixed(0)} | ${v.smart.toFixed(0)} |`);
}
tulis("");
// stabilitas skor antar paruh (korelasi rank Spearman)
{
  const tengahTs = urut[potong]!.ts;
  const p1 = new Map<string, FiturBeli[]>(), p2 = new Map<string, FiturBeli[]>();
  for (const f of fitur) { const k = kunciW(f.chain, f.wallet); const m = f.ts < tengahTs ? p1 : p2; const a = m.get(k) ?? []; a.push(f); m.set(k, a); }
  const sama = [...p1.keys()].filter((k) => (p1.get(k)!.length >= 5) && (p2.get(k)?.length ?? 0) >= 5);
  const rankDari = (v: number[]) => { const s = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]); const r = new Array(v.length); s.forEach(([, i], j) => (r[i] = j)); return r as number[]; };
  const spearman = (a: number[], b: number[]) => {
    if (a.length < 3) return NaN;
    const ra = rankDari(a), rb = rankDari(b), n = a.length;
    const ma = (n - 1) / 2;
    let num = 0, da = 0, dbb = 0;
    for (let i = 0; i < n; i++) { num += (ra[i]! - ma) * (rb[i]! - ma); da += (ra[i]! - ma) ** 2; dbb += (rb[i]! - ma) ** 2; }
    return num / Math.sqrt(da * dbb);
  };
  const d1 = sama.map((k) => agregat(p1.get(k)!).dumb), d2 = sama.map((k) => agregat(p2.get(k)!).dumb);
  const s1 = sama.map((k) => agregat(p1.get(k)!).smart), s2 = sama.map((k) => agregat(p2.get(k)!).smart);
  const rd = spearman(d1, d2), rs = spearman(s1, s2);
  J.stabilitas = { nWallet: sama.length, spearmanDumb: rd, spearmanSmart: rs };
  tulis(`**Stabilitas skor antar paruh** (wallet dengan ≥ 5 beli di kedua paruh, n = ${sama.length}): korelasi rank Spearman skor Dumb **${Number.isFinite(rd) ? rd.toFixed(2) : "—"}**, skor Smart **${Number.isFinite(rs) ? rs.toFixed(2) : "—"}**. Skor yang tidak stabil (≈ 0) berarti "Dumb" bukan sifat wallet melainkan kebetulan.`);
  tulis("");
}

// ── 4. sinyal ───────────────────────────────────────────────────────────────────────────
// indeks fitur per token: tanpa ini setiap pencarian "ada wallet Dumb 15 mnt terakhir" memindai seluruh
// daftar fitur (O(n²) ≈ 3 miliar operasi untuk 56 rb beli).
const fiturPerToken = new Map<number, FiturBeli[]>();
for (const f of fitur) { const a = fiturPerToken.get(f.tokenId) ?? []; a.push(f); fiturPerToken.set(f.tokenId, a); }
for (const a of fiturPerToken.values()) a.sort((x, y) => x.ts - y.ts);
/** fitur token itu dalam jendela [t0, t1]. */
const fiturJendela = (tokenId: number, t0: number, t1: number): FiturBeli[] =>
  (fiturPerToken.get(tokenId) ?? []).filter((g) => g.ts >= t0 && g.ts <= t1);
const skorPada = (ts: number, chain: string, wallet: string): SkorWallet | null => skorHari.get(HARI_KUNCI(ts))?.get(kunciW(chain, wallet)) ?? null;
const AMB_DUMB = 45, AMB_SMART = 50, MIN_TRADE_SKOR = 5;

tulis("## 4. Tiga sinyal + kontrol acak");
tulis("");

// (a) entry di support + Smart beli + Dumb absen.
// Perintah user: support HARUS struktural (src2/keputusan/support.ts), bukan "turun x % dari ATH".
// Karena itu tiga jenis entry diuji BERDAMPINGAN pada keluarga token yang sama:
//   struktural = harga sedang menyentuh zona support VALID (≥ 2 komponen independen) ber-skor ≥ AMB_ZONA;
//   naif       = harga ≤ 60 % ATH 6 jam (persis pendekatan "turun 40 % dari pucuk" yang user tolak);
//   acak       = titik waktu acak pada token yang sama, jumlahnya disamakan dengan struktural.
const AMB_ZONA = 40;
const hasilSinyal: Record<string, unknown> = {};
type JenisEntry = "struktural" | "naif" | "acak";
const diZona = (f: FiturBeli) => f.zonaSkor >= AMB_ZONA;
const diNaif = (f: FiturBeli) => f.dariPuncak6h <= 0.6;
/** konfirmasi order flow di zona: tape 5 mnt terakhir beli > jual dan ≥ 2 pembeli unik (komponen tekananBeli). */
const adaTekananBeli = (f: FiturBeli) => supportPada(f.tokenId, f.ts).zona.some((z) => z.komponen.includes("tekananBeli") && z.valid);

function titikEntry(jenis: JenisEntry, smartPred: ((f: FiturBeli) => boolean) | null, dumbPred: (f: FiturBeli) => boolean, pakaiFlow: boolean, nAcak = 0): Titik[] {
  if (jenis === "acak") {
    const kolam = fitur.map((f) => ({ chain: f.chain, tokenId: f.tokenId, waktu: f.ts }));
    const c = [...kolam].sort(() => Math.random() - 0.5).slice(0, Math.min(nAcak, kolam.length));
    return c.sort((a, b) => a.waktu - b.waktu);
  }
  const out: Titik[] = [];
  for (const f of fitur) {
    if (jenis === "struktural" ? !diZona(f) : !diNaif(f)) continue;
    if (smartPred && !smartPred(f)) continue;
    if (pakaiFlow && !adaTekananBeli(f)) continue;
    if (fiturJendela(f.tokenId, f.ts - 15 * 60e3, f.ts - 1).some(dumbPred)) continue;
    out.push({ chain: f.chain, tokenId: f.tokenId, waktu: f.ts });
  }
  return out;
}
const smartAsli = (f: FiturBeli) => { const s = skorPada(f.ts, f.chain, f.wallet); return !!s && s.n >= MIN_TRADE_SKOR && s.smart >= AMB_SMART; };
const dumbAsli = (f: FiturBeli) => { const s = skorPada(f.ts, f.chain, f.wallet); return !!s && s.n >= MIN_TRADE_SKOR && s.dumb >= AMB_DUMB; };

// ── 4a-0. apakah zona struktural benar-benar memantul? (ukuran murni, sebelum uang) ──────
tulis("### (a0) Apakah zona support struktural benar-benar memantul?");
tulis("");
{
  const pantul = (a: FiturBeli[]) => (a.length ? (100 * a.filter((f) => f.maks60 >= 0.15).length) / a.length : 0);
  const med = (a: FiturBeli[]) => (a.length ? `${(100 * [...a].map((f) => f.ret60).sort((x, y) => x - y)[Math.floor(a.length / 2)]!).toFixed(1)} %` : "—");
  const zStruk = fitur.filter(diZona), zStrukFlow = zStruk.filter(adaTekananBeli), zNaif = fitur.filter(diNaif);
  const acakN = Math.min(zStruk.length, fitur.length);
  const sampelAcak: FiturBeli[][] = [];
  for (let r = 0; r < N_ACAK; r++) sampelAcak.push([...fitur].sort(() => Math.random() - 0.5).slice(0, acakN));
  const pAcak = sampelAcak.map(pantul);
  tulis("| kelompok titik | n | pantul ≥ +15 %/60 mnt | turun ≥ −30 %/60 mnt | median ret60 |");
  tulis("|---|---|---|---|---|");
  const turun = (a: FiturBeli[]) => (a.length ? (100 * a.filter((f) => f.labelTurun30).length) / a.length : 0);
  tulis(`| semua beli (basis) | ${fitur.length} | ${pantul(fitur).toFixed(1)} % | ${turun(fitur).toFixed(1)} % | ${med(fitur)} |`);
  tulis(`| **zona support STRUKTURAL valid (skor ≥ ${AMB_ZONA})** | ${zStruk.length} | **${pantul(zStruk).toFixed(1)} %** | ${turun(zStruk).toFixed(1)} % | ${med(zStruk)} |`);
  tulis(`| zona struktural + konfirmasi order flow | ${zStrukFlow.length} | **${pantul(zStrukFlow).toFixed(1)} %** | ${turun(zStrukFlow).toFixed(1)} % | ${med(zStrukFlow)} |`);
  tulis(`| level NAIF "turun ≥ 40 % dari ATH 6 jam" | ${zNaif.length} | ${pantul(zNaif).toFixed(1)} % | ${turun(zNaif).toFixed(1)} % | ${med(zNaif)} |`);
  tulis(`| acak (${N_ACAK} sampel, n ${acakN}) | ${acakN} | ${(pAcak.reduce((a, b) => a + b, 0) / N_ACAK).toFixed(1)} % (rentang ${Math.min(...pAcak).toFixed(1)}–${Math.max(...pAcak).toFixed(1)}) | — | — |`);
  tulis("");
  hasilSinyal.a0_pantul = {
    semua: { n: fitur.length, pantul15: pantul(fitur), turun30: turun(fitur) },
    struktural: { n: zStruk.length, pantul15: pantul(zStruk), turun30: turun(zStruk) },
    strukturalFlow: { n: zStrukFlow.length, pantul15: pantul(zStrukFlow), turun30: turun(zStrukFlow) },
    naif: { n: zNaif.length, pantul15: pantul(zNaif), turun30: turun(zNaif) },
    acak: { n: acakN, pantul15: pAcak },
  };
}

for (const modal of MODALS) {
  tulis(`### (a) Entry support + Smart beli + Dumb absen — modal $${modal}`);
  tulis("");
  const varian: Array<[string, Titik[]]> = [];
  const tStruk = titikEntry("struktural", smartAsli, dumbAsli, false);
  varian.push(["STRUKTURAL + Smart beli + Dumb absen", tStruk]);
  varian.push(["STRUKTURAL + order flow + Smart + Dumb absen", titikEntry("struktural", smartAsli, dumbAsli, true)]);
  varian.push(["STRUKTURAL saja (tanpa syarat wallet)", titikEntry("struktural", null, () => false, false)]);
  varian.push(["NAIF ≥40 % di bawah ATH 6 jam + Smart + Dumb absen", titikEntry("naif", smartAsli, dumbAsli, false)]);
  varian.push([`ACAK (n disamakan ${tStruk.length})`, titikEntry("acak", null, () => false, false, tStruk.length)]);
  const simpan: Record<string, unknown> = {};
  for (const [nama, t] of varian) {
    const r = ujiTitik(t, modal, FEE_DEFAULT, MIN_N), r3 = ujiTitik(t, modal, FEE_3PCT, MIN_N);
    tulis(`- **${nama}** (n titik ${t.length}) — fee nyata: ${r ? ringkas(r) : "BELUM CUKUP DATA"}`);
    tulis(`  - fee 3 %/sisi: ${r3 ? ringkas(r3) : "—"}`);
    simpan[nama] = { nTitik: t.length, feeNyata: r?.ev, fee3: r3?.ev };
  }
  // kontrol acak label wallet: wallet acak berjumlah sama diberi label Smart/Dumb
  const kontrol: number[] = [];
  const semuaW = [...new Set(fitur.map((f) => kunciW(f.chain, f.wallet)))];
  const nSmart = new Set(fitur.filter(smartAsli).map((f) => kunciW(f.chain, f.wallet))).size;
  const nDumb = new Set(fitur.filter(dumbAsli).map((f) => kunciW(f.chain, f.wallet))).size;
  for (let r = 0; r < N_ACAK; r++) {
    const acak = [...semuaW].sort(() => Math.random() - 0.5);
    const sS = new Set(acak.slice(0, nSmart)), sD = new Set(acak.slice(nSmart, nSmart + nDumb));
    const t = titikEntry("struktural", (f) => sS.has(kunciW(f.chain, f.wallet)), (f) => sD.has(kunciW(f.chain, f.wallet)), false);
    const rr = ujiTitik(t, modal, FEE_DEFAULT, MIN_N);
    kontrol.push(rr ? rr.ev.tanpaTerbaik : 0);
  }
  const rStruk = ujiTitik(tStruk, modal, FEE_DEFAULT, MIN_N);
  tulis("");
  tulis(`Kontrol acak ${N_ACAK}× (zona struktural sama, tetapi label wallet diacak: ${nSmart} Smart / ${nDumb} Dumb): tanpaTerbaik [${kontrol.map(f1).join(" ")}].`);
  // `Math.max(...kontrol, 0)` dulu dipakai di teks dan membuat kontrol yang semuanya negatif tercetak "+0.0"
  // (perbandingannya sendiri sudah benar) — sekarang angka yang dicetak sama dengan angka yang dibandingkan.
  const kontrolMaks = kontrol.length ? Math.max(...kontrol) : Number.NEGATIVE_INFINITY;
  tulis(`**Mengalahkan kontrol:** ${rStruk && rStruk.ev.tanpaTerbaik > kontrolMaks ? "YA" : "TIDAK"} (sinyal ${rStruk ? f1(rStruk.ev.tanpaTerbaik) : "—"} vs kontrol maks ${kontrol.length ? f1(kontrolMaks) : "—"}).`);
  tulis("");
  hasilSinyal[`a_modal${modal}`] = { varian: simpan, kontrolLabelWallet: kontrol, nSmart, nDumb };
}

function ringkas(r: { exit: Exit; ev: Evaluasi }): string {
  const e = r.ev;
  return `${e.lolos ? "✅ LOLOS" : "—"} SL${r.exit.sl} TP${r.exit.tp1}/${Math.round(r.exit.porsi * 100)} tr${r.exit.trail} ts${r.exit.ts} | n ${e.n} menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} | ${e.kenapa}`;
}

// (b) kerumunan Dumb di atas = penanda distribusi? (ukuran murni, bukan trade)
tulis("### (b) Kerumunan Dumb beli di dekat pucuk → apakah harga turun?");
tulis("");
{
  const K = 2, JEND = 15 * 60e3;
  const atas = fitur.filter((f) => f.dariPuncak6h >= 0.9);
  const kerumunan: FiturBeli[] = [];
  for (const f of atas) {
    if (!dumbAsli(f)) continue;
    const w = new Set<string>([kunciW(f.chain, f.wallet)]);
    for (const g of fiturJendela(f.tokenId, f.ts - JEND, f.ts)) if (dumbAsli(g)) w.add(kunciW(g.chain, g.wallet));
    if (w.size >= K) kerumunan.push(f);
  }
  const pTurun = (a: FiturBeli[]) => (a.length ? (100 * a.filter((f) => f.labelTurun30).length) / a.length : 0);
  const pNaik = (a: FiturBeli[]) => (a.length ? (100 * a.filter((f) => f.labelNaik30).length) / a.length : 0);
  tulis(`| kelompok | n | turun ≥30 %/60 mnt | naik ≥30 %/60 mnt | median ret60 |`);
  tulis("|---|---|---|---|---|");
  const med = (a: FiturBeli[]) => { if (!a.length) return "—"; const s = a.map((f) => f.ret60).sort((x, y) => x - y); return `${(100 * s[Math.floor(s.length / 2)]!).toFixed(1)} %`; };
  tulis(`| semua beli | ${fitur.length} | ${pTurun(fitur).toFixed(1)} % | ${pNaik(fitur).toFixed(1)} % | ${med(fitur)} |`);
  tulis(`| beli di ≥90 % puncak 6 jam (basis) | ${atas.length} | ${pTurun(atas).toFixed(1)} % | ${pNaik(atas).toFixed(1)} % | ${med(atas)} |`);
  tulis(`| **kerumunan ≥${K} wallet Dumb di atas** | ${kerumunan.length} | **${pTurun(kerumunan).toFixed(1)} %** | ${pNaik(kerumunan).toFixed(1)} % | ${med(kerumunan)} |`);
  // kontrol acak: wallet acak dengan n trade sama
  const kontrolB: number[] = [];
  const semuaW = [...new Set(fitur.map((f) => kunciW(f.chain, f.wallet)))];
  const nDumb = new Set(fitur.filter(dumbAsli).map((f) => kunciW(f.chain, f.wallet))).size;
  for (let r = 0; r < N_ACAK; r++) {
    const sD = new Set([...semuaW].sort(() => Math.random() - 0.5).slice(0, nDumb));
    const kk: FiturBeli[] = [];
    for (const f of atas) {
      if (!sD.has(kunciW(f.chain, f.wallet))) continue;
      const w = new Set<string>([kunciW(f.chain, f.wallet)]);
      for (const g of fiturJendela(f.tokenId, f.ts - JEND, f.ts)) if (sD.has(kunciW(g.chain, g.wallet))) w.add(kunciW(g.chain, g.wallet));
      if (w.size >= K) kk.push(f);
    }
    kontrolB.push(pTurun(kk));
  }
  tulis("");
  tulis(`Kontrol acak ${N_ACAK}× (wallet acak berjumlah sama): turun ≥30 % pada [${kontrolB.map((v) => v.toFixed(1)).join(" ")}] %.`);
  tulis(kerumunan.length < 30 ? `**BELUM CUKUP DATA** untuk sel ini (n ${kerumunan.length} < 30).` : `**Mengalahkan kontrol:** ${pTurun(kerumunan) > Math.max(...kontrolB) ? "YA" : "TIDAK"}.`);
  tulis("");
  hasilSinyal.b = { nAtas: atas.length, nKerumunan: kerumunan.length, pTurunSemua: pTurun(fitur), pTurunAtas: pTurun(atas), pTurunKerumunan: pTurun(kerumunan), kontrol: kontrolB };
}

// (c) saringan pada alert KOL
tulis("### (c) Saringan \"tolak bila kerumunan Dumb aktif\" pada alert KOL");
tulis("");
{
  const alerts = db.prepare(
    `SELECT a.pada, a.chain, t.id tokenId FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
      WHERE a.arah = 'beli' AND a.pada > ? AND a.pada <= ? AND a.chain IN ('solana','robinhood') ORDER BY a.pada`,
  ).all(DARI, KINI) as Array<{ pada: number; chain: string; tokenId: number }>;
  const dumbAktif = (tokenId: number, ts: number) =>
    fiturJendela(tokenId, ts - 15 * 60e3, ts).some((g) => g.dariPuncak6h >= 0.9 && dumbAsli(g));
  const semua: Titik[] = alerts.map((a) => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada }));
  const disaring = semua.filter((t) => !dumbAktif(t.tokenId, t.waktu));
  const ditolak = semua.length - disaring.length;
  for (const modal of MODALS) {
    const r0 = ujiTitik(semua, modal, FEE_DEFAULT, MIN_N), r1 = ujiTitik(disaring, modal, FEE_DEFAULT, MIN_N);
    tulis(`**Modal $${modal}** — tanpa saringan (n ${semua.length}): ${r0 ? ringkas(r0) : "—"}`);
    tulis(`**Modal $${modal}** — dengan saringan (n ${disaring.length}, ditolak ${ditolak} = ${((100 * ditolak) / Math.max(1, semua.length)).toFixed(1)} %): ${r1 ? ringkas(r1) : "—"}`);
    tulis("");
    hasilSinyal[`c_modal${modal}`] = { nSemua: semua.length, nDisaring: disaring.length, ditolak, tanpa: r0?.ev, dengan: r1?.ev };
  }
}
J.sinyal = hasilSinyal;

// ── 5. putusan ──────────────────────────────────────────────────────────────────────────
tulis("## 5. Putusan");
tulis("");
const semuaEv: Array<[string, Evaluasi]> = [];
const kumpul = (pre: string, v: unknown) => {
  if (!v || typeof v !== "object") return;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (x && typeof x === "object" && "lolos" in (x as object)) semuaEv.push([`${pre}${k}`, x as Evaluasi]);
    else if (x && typeof x === "object") kumpul(`${pre}${k}.`, x);
  }
};
kumpul("", hasilSinyal);
const lolosList = semuaEv.filter(([, e]) => e.lolos);
const adaLolos = lolosList.length > 0;
J.lolosList = lolosList.map(([k, e]) => ({ sel: k, n: e.n, total: e.total, tanpaTerbaik: e.tanpaTerbaik }));
tulis(`Sel yang diuji: ${semuaEv.length}; LOLOS aturan \`evaluasi\`: **${lolosList.length}**${lolosList.length ? ` (${lolosList.map(([k]) => k).join(", ")})` : ""}.`);
tulis("");
J.adaLolos = adaLolos;
tulis(adaLolos ? "Ada sel yang LOLOS aturan `evaluasi` — lihat rancangan varian DM di RANCANGAN-DUMB-MONEY.md." : "**Tidak ada sel yang lolos aturan `evaluasi` dan mengalahkan kontrol acak.** Yang harus direkam mulai sekarang ada di `docs/riset/RANCANGAN-DUMB-MONEY.md` §7 (kolektor `src2/belajar/walletFitur.ts`, tabel `wallet_trade_fitur` + `wallet_skor`).");
tulis("");

if (TULIS) {
  fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  fs.writeFileSync(`${OUT}.md`, `${laporan.join("\n")}\n`, "utf8");
  fs.writeFileSync(`${OUT}.json`, `${JSON.stringify(J, null, 2)}\n`, "utf8");
  console.error(`ditulis ${OUT}.md & ${OUT}.json`);
}
