// KELUARGA O (17 Sep 2026) — "EXIT ASIMETRIS": apakah "potong cepat, biarkan lari 3–10×" membalik keluarga masuk
// yang rugi dengan exit kecil? Semua riset fee-nyata sebelumnya (hasil-a…k, SINTESIS.md, bantah-ap.md) memakai
// GRID_EXIT lib-bt yang TP terbesarnya hanya +150 % dan jendela tahan 6 jam. Pertanyaan direktur: lantai fee
// ≈ 8–10 %/putaran menuntut menang ≥ 65 % untuk TP +30 %, tetapi TP 5× dengan menang 15 % sudah positif — jadi
// mungkin yang salah bukan sinyalnya melainkan exit-nya.
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-o.ts
//   opsi: --hari 15 --kini <ms> --jeda 45 --modal 40,8 --keluarga KOL-RH,AP --tulis 0 --out docs/riset/hasil-o
//
// ATURAN KEJUJURAN (sama dengan lib-bt, tidak ada yang dilonggarkan):
//   • titik masuk hanya dari informasi yang sudah ada saat itu; harga masuk = snapshot pertama ≥ sinyal + 45 dtk;
//   • fee nyata per chain (FEE_DEFAULT) + slippage 1,5 %/sisi + biaya tetap tiap beli DAN tiap jual;
//   • SL/trailing/lantai diisi di harga TERBURUK: min(harga snapshot, harga lantai);
//   • aturan lolos dipakai APA ADANYA lewat evaluasi() lib-bt (tanpa-terbaik > 0, kedua paruh > 0 n ≥ 8,
//     ≥ 3/4 exit tetangga > 0, satu hari ≤ 60 % untung, n ≥ 30) — tidak diubah sedikit pun;
//   • `tengah` = MEDIAN waktu masuk keluarga itu (bukan kini − hari/2) supaya uji pecah-waktu tidak palsu untuk
//     keluarga yang sinyalnya tidak merata (AP hanya ada 10–16 Sep);
//   • dampak harga (price impact) DIABAIKAN, sama seperti riset A–K — ditandai sebagai keterbatasan;
//   • semua kombinasi dilaporkan di json, bukan hanya yang lolos.
//
// GRID_EXIT lama TIDAK DISENTUH. Skrip ini punya mesin exit sendiri (simO) karena lib-bt tidak bisa menyatakan:
// jual 100 % di TP (lib menarik satu biaya tetap ekstra — lihat hasil-i.md), trailing tanpa TP, time stop tanpa
// syarat "< +10 %", TP bertingkat, dan lantai impas sesudah 2×. simO dicek ulang terhadap simulasi() lib-bt
// (mode impas "masuk" + tsLibMnt) dan harus cocok ke sen — hasil cek dicetak & disimpan di json.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, tetanggaDari, f1, FEE_DEFAULT, simulasiLengkap,
  type Exit, type Evaluasi, type Fee, type Snap, type Trade,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const HARI = argN("hari", 15);
const DARI = KINI - HARI * 86400e3;
const JEDA = argN("jeda", 45) * 1000;
const MODALS = argS("modal", "40,8").split(",").map(Number);
const TULIS = argN("tulis", 1) === 1;
const OUT = argS("out", "docs/riset/hasil-o");
const FILTER_KEL = argS("keluarga", "");
const JENDELA_JAM = 24;                    // horizon jalur yang dimuat; time stop tiap exit memotong di dalamnya
const MIN_N = 30;
const ISO = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// Fee "murah" untuk uji sensitivitas: swap langsung tanpa routing GMGN (−1 %/sisi) dan slippage 0,5 %/sisi.
const FEE_MURAH: Record<string, Fee> = {
  solana: { pct: 0.0125, tetap: 0.207, slip: 0.005 },
  robinhood: { pct: 0.01, tetap: 0.27, slip: 0.005 },
  bsc: { pct: 0.01, tetap: 0.033, slip: 0.005 },
  arc: { pct: 0.01, tetap: 0.004, slip: 0.005 },
};

// ═══════════════════════════════════ jalur harga per token (sekali per token) ═══════════════════════════════════
interface Jalur { ts: Float64Array; p: Float64Array; mc: Array<number | null>; liq: Array<number | null>; vol: Array<number | null>; hold: Array<number | null>; hi6?: Float64Array; lo30?: Float64Array }
const qJalur = db.prepare("SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, vol24h_usd vol, holder_count hold FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
const jalurCache = new Map<number, Jalur>();
function jalur(tokenId: number): Jalur {
  let j = jalurCache.get(tokenId);
  if (j) return j;
  const rows = qJalur.all(tokenId, DARI - 2 * 86400e3, KINI) as Array<{ ts: number; p: number; mc: number | null; liq: number | null; vol: number | null; hold: number | null }>;
  j = {
    ts: Float64Array.from(rows.map((r) => r.ts)), p: Float64Array.from(rows.map((r) => r.p)),
    mc: rows.map((r) => r.mc), liq: rows.map((r) => r.liq), vol: rows.map((r) => r.vol), hold: rows.map((r) => r.hold),
  };
  jalurCache.set(tokenId, j);
  return j;
}
/** indeks snapshot terakhir dengan ts ≤ waktu (binary search); −1 bila tidak ada. */
function idxSebelum(ts: Float64Array, waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= waktu) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
/** indeks snapshot pertama dengan ts ≥ waktu; −1 bila tidak ada. */
function idxSesudah(ts: Float64Array, waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! >= waktu) { out = m; hi = m - 1; } else lo = m + 1; }
  return out;
}
function rollMax(ts: Float64Array, v: Float64Array, win: number): Float64Array {
  const out = new Float64Array(v.length); const dq: number[] = []; let head = 0;
  for (let i = 0; i < v.length; i++) {
    while (dq.length > head && v[dq[dq.length - 1]!]! <= v[i]!) dq.pop();
    dq.push(i);
    while (ts[dq[head]!]! < ts[i]! - win) head++;
    out[i] = v[dq[head]!]!;
  }
  return out;
}
function rollMin(ts: Float64Array, v: Float64Array, win: number): Float64Array {
  const out = new Float64Array(v.length); const dq: number[] = []; let head = 0;
  for (let i = 0; i < v.length; i++) {
    while (dq.length > head && v[dq[dq.length - 1]!]! >= v[i]!) dq.pop();
    dq.push(i);
    while (ts[dq[head]!]! < ts[i]! - win) head++;
    out[i] = v[dq[head]!]!;
  }
  return out;
}
const hi6Dari = (j: Jalur) => (j.hi6 ??= rollMax(j.ts, j.p, 6 * 3600e3));
const lo30Dari = (j: Jalur) => (j.lo30 ??= rollMin(j.ts, j.p, 30 * 60e3));

// ═══════════════════════════════════ mesin exit (superset lib-bt) ═══════════════════════════════════
/**
 * `tp`     — tangga TP: tiap tingkat menjual `porsi` dari SISA saat harga ≥ masuk × (1 + naik %).
 * `trailTp`     — trailing % dari puncak, aktif SESUDAH tingkat TP pertama kena.
 * `trailSelalu` — trailing % dari puncak, aktif sejak masuk (dipakai exit "trailing lebar tanpa TP").
 * `impas`  — "tidak" | "masuk" (lantai = harga masuk sesudah TP pertama, persis lib-bt) |
 *            "penuh" (sesudah puncak ≥ 2× masuk, lantai = harga jual yang mengembalikan modal + seluruh fee).
 * `tsJam`  — batas tahan; posisi ditutup tanpa syarat di snapshot pertama ≥ masuk + tsJam.
 * `tsLibMnt` — time stop bersyarat gaya lib-bt (hanya bila belum ada TP dan harga < +10 %); null = tidak dipakai.
 */
interface ExitO {
  kode: string; grup: string; sl: number | null; tp: Array<{ naik: number; porsi: number }>;
  trailTp: number | null; trailSelalu: number | null; impas: "tidak" | "masuk" | "penuh"; tsJam: number; tsLibMnt: number | null;
}
const namaO = (x: ExitO): string => {
  const tp = x.tp.length ? x.tp.map((t) => `+${t.naik}/${Math.round(t.porsi * 100)}%`).join(",") : "tanpaTP";
  const tr = x.trailSelalu !== null ? `trail${x.trailSelalu}(selalu)` : x.trailTp !== null ? `trail${x.trailTp}` : "tanpaTrail";
  return `SL${x.sl ?? "—"} ${tp} ${tr}${x.impas === "penuh" ? " impas2x" : x.impas === "masuk" ? " impasTP" : ""} ts${x.tsJam}j`;
};

function simO(j: Jalur, i0: number, iEnd: number, x: ExitO, modal: number, fee: Fee, pakaiFee = true): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const TS = j.ts, P = j.p;
  const hargaMasuk = P[i0]! * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, nTp = 0;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = TS[i0]!;
  const batas = mulai + x.tsJam * 3600e3;
  const slDasar = x.sl === null ? 0 : hargaMasuk * (1 - x.sl / 100);
  const selesai = (t: number, alasan: string): Trade => ({ pada: mulai, keluar: t, net: kas - modal, netTanpaFee: 0, alasan });
  for (let i = i0 + 1; i <= iEnd; i++) {
    const p = P[i]!, t = TS[i]!;
    if (t - TS[i - 1]! > 15 * 60e3) { jual(P[i - 1]!, 1); return selesai(TS[i - 1]!, "data putus"); }
    // ── lantai (SL / trailing / impas); diisi di harga terburuk ──
    let lantai = slDasar, sebab = "SL";
    if (x.trailSelalu !== null) { const v = puncak * (1 - x.trailSelalu / 100); if (v > lantai) { lantai = v; sebab = "trailing"; } }
    if (nTp > 0 && x.trailTp !== null) { const v = puncak * (1 - x.trailTp / 100); if (v > lantai) { lantai = v; sebab = "trailing"; } }
    if (nTp > 0 && x.impas === "masuk" && hargaMasuk > lantai) { lantai = hargaMasuk; sebab = "lantai impas"; }
    if (x.impas === "penuh" && puncak >= hargaMasuk * 2 && sisa > 0) {
      const v = (modal - kas + tetap) / (sisa * (1 - slip) * (1 - pct));
      if (v > lantai) { lantai = v; sebab = "lantai impas"; }
    }
    if (lantai > 0 && p <= lantai) { jual(Math.min(p, lantai), 1); return selesai(t, sebab); }
    // ── tangga TP ──
    for (let k = nTp; k < x.tp.length; k++) {
      const tgt = hargaMasuk * (1 + x.tp[k]!.naik / 100);
      if (p < tgt) break;
      jual(tgt, x.tp[k]!.porsi); nTp = k + 1;
      if (sisa <= 1e-12) return selesai(t, "TP");
    }
    if (p > puncak) puncak = p;
    if (x.tsLibMnt !== null && nTp === 0 && t - mulai >= x.tsLibMnt * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return selesai(t, "time stop"); }
    if (t >= batas) { jual(p, 1); return selesai(t, "time stop"); }
  }
  if (sisa > 0) jual(P[iEnd]!, 1);
  return selesai(TS[iEnd]!, "akhir data");
}

/** Tetangga exit (satu langkah per sumbu) — dipakai untuk kriteria "≥ 3/4 tetangga > 0" lib-bt. */
const SL_L = [30, 35, 40, 50];
const TS_L = [2, 6, 12, 24];
function tetanggaO(x: ExitO): [ExitO, ExitO, ExitO, ExitO] {
  const naikTs = (v: number) => (v >= 24 ? 12 : TS_L[TS_L.indexOf(v) + 1] ?? 24);
  const naikSl = (v: number | null) => (v === null ? 35 : v >= 50 ? 40 : SL_L[SL_L.indexOf(v) + 1] ?? 50);
  const naikTrail = (v: number) => (v >= 70 ? 50 : v + 10);
  const balikImpas = (v: ExitO["impas"]): ExitO["impas"] => (v === "penuh" ? "tidak" : "penuh");
  const a: ExitO = { ...x, kode: `${x.kode}~ts`, tsJam: naikTs(x.tsJam) };
  const b: ExitO = { ...x, kode: `${x.kode}~sl`, sl: naikSl(x.sl) };
  const c: ExitO = x.tp.length
    ? { ...x, kode: `${x.kode}~tp`, tp: x.tp.map((t, i) => (i === 0 ? { ...t, naik: Math.round(t.naik * 1.5) } : t)) }
    : { ...x, kode: `${x.kode}~tr`, trailSelalu: naikTrail(x.trailSelalu ?? 50) };
  const d: ExitO = x.trailTp !== null
    ? { ...x, kode: `${x.kode}~tr`, trailTp: x.trailTp >= 70 ? 40 : x.trailTp + 10 }
    : { ...x, kode: `${x.kode}~impas`, impas: balikImpas(x.impas) };
  return [a, b, c, d];
}

// Basis Exit lib-bt yang tetanggaDari()-nya menghasilkan 4 slot yang bisa dibedakan (ts 240 / sl 35 / tp1 150 / trail 45).
const X_BASIS: Exit = { sl: 100, tp1: 100, porsi: 0.5, trail: 40, ts: 60 };
const slotTetangga = (xx: Exit): number => (xx.ts === 240 ? 0 : xx.sl === 35 ? 1 : xx.tp1 === 150 ? 2 : xx.trail === 45 ? 3 : -1);

// ═══════════════════════════════════ grid exit O ═══════════════════════════════════
const GRID_O: ExitO[] = [];
const tambah = (x: Omit<ExitO, "kode"> & { kode?: string }) => { const e = { ...x, kode: "" } as ExitO; e.kode = namaO(e); GRID_O.push(e); };
// A. TP tunggal +100/+200/+300/+500/+900 % jual SEMUA
for (const tp of [100, 200, 300, 500, 900]) {
  for (const sl of SL_L) for (const tsJam of [6, 24]) tambah({ grup: "A-TP", sl, tp: [{ naik: tp, porsi: 1 }], trailTp: null, trailSelalu: null, impas: "tidak", tsJam, tsLibMnt: null });
  for (const tsJam of [2, 12]) tambah({ grup: "A-TP", sl: 35, tp: [{ naik: tp, porsi: 1 }], trailTp: null, trailSelalu: null, impas: "tidak", tsJam, tsLibMnt: null });
}
// B. TP bertingkat 2×: jual 30 % di +100 %, sisa 70 % lari dengan trailing 50 % (± lantai impas sesudah 2×)
for (const impas of ["tidak", "penuh"] as const) for (const sl of SL_L) for (const tsJam of TS_L) {
  tambah({ grup: "B-2x30", sl, tp: [{ naik: 100, porsi: 0.3 }], trailTp: 50, trailSelalu: null, impas, tsJam, tsLibMnt: null });
}
// C. trailing lebar 50/60/70 % tanpa TP
for (const tr of [50, 60, 70]) {
  for (const sl of SL_L) for (const tsJam of [6, 24]) tambah({ grup: "C-trail", sl, tp: [], trailTp: null, trailSelalu: tr, impas: "tidak", tsJam, tsLibMnt: null });
  for (const tsJam of [2, 12]) tambah({ grup: "C-trail", sl: 35, tp: [], trailTp: null, trailSelalu: tr, impas: "tidak", tsJam, tsLibMnt: null });
  for (const sl of [35, 50]) tambah({ grup: "C-trail", sl, tp: [], trailTp: null, trailSelalu: tr, impas: "penuh", tsJam: 24, tsLibMnt: null });
}
// D. pembanding: exit baku yang dipakai paper/live sekarang, direplikasi PERSIS gaya lib-bt (jendela 6 jam).
tambah({ grup: "D-baku", sl: 35, tp: [{ naik: 150, porsi: 0.5 }], trailTp: 45, trailSelalu: null, impas: "masuk", tsJam: 6, tsLibMnt: 240 });
tambah({ grup: "D-baku", sl: 25, tp: [{ naik: 150, porsi: 0.5 }], trailTp: 30, trailSelalu: null, impas: "masuk", tsJam: 6, tsLibMnt: 60 });
tambah({ grup: "D-baku", sl: 50, tp: [{ naik: 50, porsi: 1 }], trailTp: 30, trailSelalu: null, impas: "masuk", tsJam: 24, tsLibMnt: null }); // MK riset G

// ═══════════════════════════════════ keluarga masuk ═══════════════════════════════════
interface Titik { chain: string; tokenId: number; waktu: number; label?: string }
interface Keluarga { kode: string; nama: string; aturan: string; titik: Titik[] }

const tokById = new Map<number, { chain: string; sym: string; pca: number | null; hp: boolean | null; tax: number | null }>();
{
  const rows = db.prepare("SELECT id, chain, symbol, pair_created_at pca, security_json sec, gmgn_json gm FROM tokens").all() as Array<{ id: number; chain: string; symbol: string | null; pca: number | null; sec: string | null; gm: string | null }>;
  for (const r of rows) {
    let hp: boolean | null = null, tax: number | null = null;
    let s: Record<string, unknown> | null = null, g: Record<string, unknown> | null = null;
    if (r.sec) try { s = JSON.parse(r.sec) as Record<string, unknown>; } catch { /* json rusak = tidak ada data */ }
    if (r.gm) try { g = JSON.parse(r.gm) as Record<string, unknown>; } catch { /* idem */ }
    if (s) {
      if (typeof s.isHoneypot === "boolean") hp = s.isHoneypot;
      const bt = Number(s.buyTaxPct ?? NaN), st = Number(s.sellTaxPct ?? NaN);
      if (Number.isFinite(bt) || Number.isFinite(st)) tax = Math.max(Number.isFinite(bt) ? bt : 0, Number.isFinite(st) ? st : 0);
    }
    if (g) {
      if (hp === null && g.isHoneypot != null) hp = Number(g.isHoneypot) === 1;
      if (tax === null) {
        const bt = Number(g.buyTax ?? NaN), st = Number(g.sellTax ?? NaN);
        if (Number.isFinite(bt) || Number.isFinite(st)) { const m = Math.max(Number.isFinite(bt) ? bt : 0, Number.isFinite(st) ? st : 0); tax = m <= 1 ? m * 100 : m; }
      }
    }
    tokById.set(r.id, { chain: r.chain, sym: r.symbol ?? "?", pca: r.pca, hp, tax });
  }
}
const rugByTok = new Map<number, Array<{ pada: number; skor: number }>>();
for (const r of db.prepare("SELECT token_id, pada, skor FROM skor_rug ORDER BY pada").all() as Array<{ token_id: number; pada: number; skor: number }>) {
  const a = rugByTok.get(r.token_id) ?? []; a.push({ pada: r.pada, skor: r.skor }); rugByTok.set(r.token_id, a);
}
function skorRugPada(tokenId: number, waktu: number): number | null {
  const a = rugByTok.get(tokenId); if (!a) return null;
  let out: number | null = null;
  for (const r of a) { if (r.pada > waktu) break; out = r.skor; }
  return out;
}
/** Semesta BERSIH (ambang identik bt-j.ts §J1): dinilai PADA waktu sinyal saja. */
function bersihPada(tokenId: number, waktu: number): boolean {
  const t = tokById.get(tokenId); if (!t) return false;
  const j = jalur(tokenId); const i = idxSebelum(j.ts, waktu);
  if (i < 0 || waktu - j.ts[i]! > 60 * 60e3) return false;
  const liq = j.liq[i], vol = j.vol[i], hold = j.hold[i];
  const umurJam = t.pca ? (waktu - t.pca) / 3600e3 : null;
  if (t.hp === true) return false;
  if (t.tax != null && t.tax > 5) return false;
  if (t.hp === null && t.tax === null) return false;
  const sr = skorRugPada(tokenId, waktu);
  if (sr != null && sr > 40) return false;
  if (liq == null || liq < 50_000) return false;
  if (umurJam == null || umurJam < 1) return false;
  if (hold == null || hold < 300) return false;
  if (vol == null || vol < 2 * liq) return false;
  return true;
}

interface Al { pada: number; handle: string; chain: string; tokenId: number; sym: string | null }
const alerts = db.prepare(
  `SELECT a.pada, lower(a.handle) handle, a.chain, a.symbol sym, t.id tokenId
     FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.pada > ? AND a.pada <= ? AND a.chain IN ('solana','robinhood') ORDER BY a.pada`,
).all(DARI, KINI) as Al[];

const kvGet = (k: string): string | null => (db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null;
const INTI = new Set<string>(JSON.parse(kvGet("trader_inti") ?? "[]") as string[]);
const edgeHandle = (chain: string): string[] => {
  const v = kvGet(`edge_trader_${chain}`); if (!v) return [];
  try { return ((JSON.parse(v) as { lolos?: Array<{ handle: string }> }).lolos ?? []).map((x) => x.handle.toLowerCase()); } catch { return []; }
};
const EDGE_SOL = edgeHandle("solana"), EDGE_RH = edgeHandle("robinhood");

const keTitik = (aa: Al[]): Titik[] => aa.map((a) => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada, label: a.sym ?? undefined }));

// (d) KOL masuk saat DIP ≥ 30 % dari puncak 6 jam (harga snapshot terakhir ≤ alert vs tinggi bergulir 6 j).
function dipTitik(chain: string): Titik[] {
  const out: Titik[] = [];
  for (const a of alerts) {
    if (a.chain !== chain) continue;
    const j = jalur(a.tokenId); if (j.ts.length < 10) continue;
    const i = idxSebelum(j.ts, a.pada);
    if (i < 0 || a.pada - j.ts[i]! > 60 * 60e3) continue;
    const hi = hi6Dari(j)[i]!;
    if (!(hi > 0) || j.p[i]! > 0.7 * hi) continue;
    out.push({ chain, tokenId: a.tokenId, waktu: a.pada, label: a.sym ?? undefined });
  }
  return out;
}
// (e) KAPITULASI ≥ 40 % (varian MK) — definisi bt-j.ts §J3: harga ≤ 0,60 × tinggi 6 j DAN ≥ terendah 30 mnt × 1,03,
//     hanya pada token yang pernah punya alert KOL (sesudah alert pertamanya), maks 1 sinyal/token/6 jam.
function mkTitik(): Titik[] {
  const pertama = new Map<number, { chain: string; sejak: number; sym: string | null }>();
  for (const a of alerts) { const e = pertama.get(a.tokenId); if (!e || a.pada < e.sejak) pertama.set(a.tokenId, { chain: a.chain, sejak: a.pada, sym: a.sym }); }
  const out: Titik[] = [];
  for (const [tokenId, meta] of pertama) {
    const j = jalur(tokenId); if (j.ts.length < 20) continue;
    const hi = hi6Dari(j), lo = lo30Dari(j);
    let terakhir = 0;
    for (let i = 0; i < j.ts.length; i++) {
      const ts = j.ts[i]!;
      if (ts < meta.sejak || ts <= DARI || ts > KINI) continue;
      if (ts - terakhir < 6 * 3600e3) continue;
      if (!(hi[i]! > 0) || j.p[i]! > 0.6 * hi[i]!) continue;
      if (!(j.p[i]! >= lo[i]! * 1.03)) continue;
      terakhir = ts;
      out.push({ chain: meta.chain, tokenId, waktu: ts, label: meta.sym ?? undefined });
    }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}
// (c) AP — replikasi PERSIS bt-bantah-ap.ts / apPostAlpha.ts::periksaAp
function apTitik(): Titik[] {
  const semua = db.prepare("SELECT lower(ca) ca, chat, pada FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chat: string; pada: number }>;
  const pertamaPerCa = new Map<string, { ca: string; chat: string; pada: number }>();
  for (const p of semua) if (!pertamaPerCa.has(p.ca)) pertamaPerCa.set(p.ca, p);
  const stmtTok = db.prepare("SELECT id, first_seen_at fs FROM tokens WHERE lower(address) = ? AND chain = 'solana' ORDER BY first_seen_at ASC LIMIT 1");
  const out: Titik[] = [];
  for (const p of pertamaPerCa.values()) {
    if (p.chat !== "fomomulti") continue;
    const tok = stmtTok.get(p.ca) as { id: number; fs: number } | undefined;
    if (!tok || !(tok.fs < p.pada)) continue;
    out.push({ chain: "solana", tokenId: tok.id, waktu: p.pada });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

const KELUARGA: Keluarga[] = [
  { kode: "KOL-SOL", nama: "semua alert beli KOL, Solana", aturan: "setiap kol_alert arah=beli chain=solana", titik: keTitik(alerts.filter((a) => a.chain === "solana")) },
  { kode: "KOL-RH", nama: "semua alert beli KOL, Robinhood", aturan: "setiap kol_alert arah=beli chain=robinhood", titik: keTitik(alerts.filter((a) => a.chain === "robinhood")) },
  { kode: "INTI-SOL", nama: "handle inti (kv trader_inti), Solana", aturan: `alert beli dari ${INTI.size} handle inti, chain solana`, titik: keTitik(alerts.filter((a) => a.chain === "solana" && INTI.has(a.handle))) },
  { kode: "INTI-RH", nama: "handle inti (kv trader_inti), Robinhood", aturan: `alert beli dari ${INTI.size} handle inti, chain robinhood`, titik: keTitik(alerts.filter((a) => a.chain === "robinhood" && INTI.has(a.handle))) },
  { kode: "EDGE-SOL", nama: `handle edge Solana (${EDGE_SOL.join(", ") || "—"})`, aturan: "alert beli dari handle di kv edge_trader_solana.lolos", titik: keTitik(alerts.filter((a) => a.chain === "solana" && EDGE_SOL.includes(a.handle))) },
  { kode: "EDGE-RH", nama: `handle edge Robinhood (${EDGE_RH.join(", ") || "—"})`, aturan: "alert beli dari handle di kv edge_trader_robinhood.lolos", titik: keTitik(alerts.filter((a) => a.chain === "robinhood" && EDGE_RH.includes(a.handle))) },
  { kode: "AP", nama: "post pertama grup alpha fomomulti, Solana", aturan: "post PERTAMA sebuah CA di seluruh caller_post, chat=fomomulti, token solana dengan first_seen_at < post", titik: apTitik() },
  { kode: "DIP-SOL", nama: "alert KOL saat dip ≥ 30 % dari puncak 6 j, Solana", aturan: "alert beli solana dengan harga(snapshot ≤ alert) ≤ 0,70 × tinggi bergulir 6 j", titik: dipTitik("solana") },
  { kode: "DIP-RH", nama: "alert KOL saat dip ≥ 30 % dari puncak 6 j, Robinhood", aturan: "alert beli robinhood dengan harga(snapshot ≤ alert) ≤ 0,70 × tinggi bergulir 6 j", titik: dipTitik("robinhood") },
  { kode: "MK", nama: "kapitulasi ≥ 40 % (varian MK)", aturan: "token pernah alert KOL; harga ≤ 0,60 × tinggi 6 j DAN ≥ terendah 30 mnt × 1,03; maks 1 sinyal/token/6 j", titik: mkTitik() },
  { kode: "BERSIH-SOL", nama: "alert KOL di semesta BERSIH, Solana", aturan: "alert beli solana + saringan bersih bt-j (liq ≥ 50k, umur ≥ 1 j, holder ≥ 300, vol24 ≥ 2× liq, pajak ≤ 5 %, bukan honeypot, skor_rug ≤ 40)", titik: [] },
  { kode: "BERSIH-RH", nama: "alert KOL di semesta BERSIH, Robinhood", aturan: "idem, chain robinhood", titik: [] },
];
KELUARGA.find((k) => k.kode === "BERSIH-SOL")!.titik = keTitik(alerts.filter((a) => a.chain === "solana" && bersihPada(a.tokenId, a.pada)));
KELUARGA.find((k) => k.kode === "BERSIH-RH")!.titik = keTitik(alerts.filter((a) => a.chain === "robinhood" && bersihPada(a.tokenId, a.pada)));

// dex_trending: pengumpul baru dipasang 17 Sep — cek apakah tabelnya sudah ada isinya di ekspor ini.
const adaDexTrending = !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='dex_trending'").get();
const nDexTrending = adaDexTrending ? (db.prepare("SELECT COUNT(*) n FROM dex_trending").get() as { n: number }).n : 0;

// ═══════════════════════════════════ mesin uji ═══════════════════════════════════
interface Siap { t: Titik; j: Jalur; i0: number; iEnd: number; fee: Fee }
function siapkan(titik: Titik[]): Siap[] {
  const out: Siap[] = [];
  for (const t of titik) {
    const j = jalur(t.tokenId);
    if (j.ts.length < 3) continue;
    const i0 = idxSesudah(j.ts, t.waktu + JEDA);
    if (i0 < 0) continue;
    const iEnd = idxSebelum(j.ts, j.ts[i0]! + JENDELA_JAM * 3600e3);
    if (iEnd - i0 < 2) continue;                       // minSisa 3 snapshot, sama dengan indeksMasuk() lib-bt
    out.push({ t, j, i0, iEnd, fee: FEE_DEFAULT[t.chain] ?? FEE_DEFAULT.solana! });
  }
  return out.sort((a, b) => a.j.ts[a.i0]! - b.j.ts[b.i0]!);
}

interface Baris {
  keluarga: string; namaKeluarga: string; aturanMasuk: string; modal: number; fee: string;
  grup: string; exit: string; slPct: number | null; tpUtama: number | null; trail: number | null; impas: string; tsJam: number;
  n: number; nToken: number; menangPct: number; total: number; perPos: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; nP1: number; nP2: number; tetangga: number[]; tetanggaPositif: number;
  hariTerbesarPct: number; top3PctNet: number; tanpaTop3: number; dd: number; tanpaFee: number; median: number;
  alasan: Record<string, number>; netPerAlasan: Record<string, number>; tahanMntMedian: number; lolos: boolean; kenapa: string;
  netPengukuran: number; pctNetPengukuran: number; buangUkur?: boolean;
}

// "alasan pengukuran" = posisi yang ditutup oleh keterbatasan data, bukan oleh aturan dagang:
//   • "data putus"  — jeda antar snapshot > 15 mnt, posisi dijual di harga snapshot terakhir sebelum jeda;
//   • "akhir data"  — jalur harga habis sebelum time stop tercapai, posisi dijual di snapshot terakhir.
// Di live keduanya TIDAK terjadi: posisi tetap terbuka. Kontribusinya wajib dilaporkan terpisah.
const ALASAN_UKUR = new Set(["data putus", "akhir data"]);

function ujiSatu(kel: Keluarga, siap: Siap[], tengah: number, x: ExitO, modal: number, fee: Record<string, Fee>, labelFee: string, buangUkur = false): Baris {
  const jalankan = (xx: ExitO, pakaiFee = true): Trade[] => {
    const t = siap.map((k) => simO(k.j, k.i0, k.iEnd, xx, modal, fee[k.t.chain] ?? fee.solana!, pakaiFee));
    return buangUkur ? t.filter((v) => !ALASAN_UKUR.has(v.alasan)) : t;
  };
  const tet = tetanggaO(x);
  const ulang = (xx: Exit): Trade[] => { const s = slotTetangga(xx); return jalankan(s < 0 ? x : tet[s]!); };
  // netTanpaFee dipasangkan pada posisi yang SAMA (dihitung sebelum penyaringan, supaya indeksnya sejajar)
  const penuh = siap.map((k) => simO(k.j, k.i0, k.iEnd, x, modal, fee[k.t.chain] ?? fee.solana!, true));
  const penuhTanpaFee = siap.map((k) => simO(k.j, k.i0, k.iEnd, x, modal, fee[k.t.chain] ?? fee.solana!, false));
  for (let i = 0; i < penuh.length; i++) penuh[i]!.netTanpaFee = penuhTanpaFee[i]!.net;
  const trades = buangUkur ? penuh.filter((v) => !ALASAN_UKUR.has(v.alasan)) : penuh;
  const ev: Evaluasi = evaluasi(trades, ulang, X_BASIS, tengah, MIN_N);
  const urut = [...trades].sort((a, b) => b.net - a.net);
  const top3 = urut.slice(0, 3).reduce((a, b) => a + b.net, 0);
  const netPerAlasan: Record<string, number> = {};
  for (const t of trades) netPerAlasan[t.alasan] = +(((netPerAlasan[t.alasan] ?? 0) + t.net).toFixed(2));
  const tahan = trades.map((t) => (t.keluar - t.pada) / 60e3).sort((a, b) => a - b);
  return {
    keluarga: kel.kode, namaKeluarga: kel.nama, aturanMasuk: kel.aturan, modal, fee: labelFee,
    grup: x.grup, exit: namaO(x), slPct: x.sl, tpUtama: x.tp[0]?.naik ?? null, trail: x.trailSelalu ?? x.trailTp, impas: x.impas, tsJam: x.tsJam,
    n: ev.n, nToken: new Set(siap.map((k) => k.t.tokenId)).size, menangPct: +(ev.menang * 100).toFixed(1),
    total: +ev.total.toFixed(2), perPos: +(ev.total / Math.max(1, ev.n)).toFixed(3), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2),
    paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2), nP1: ev.paruh1.n, nP2: ev.paruh2.n,
    tetangga: ev.tetangga.map((v) => +v.toFixed(1)), tetanggaPositif: ev.tetangga.filter((v) => v > 0).length,
    hariTerbesarPct: +ev.hariTerbesarPct.toFixed(0), top3PctNet: ev.total > 0 ? +((top3 / ev.total) * 100).toFixed(1) : 0,
    tanpaTop3: +(ev.total - top3).toFixed(2), dd: +ev.dd.toFixed(2), tanpaFee: +ev.tanpaFee.toFixed(2), median: +ev.median.toFixed(3),
    alasan: ev.alasan, netPerAlasan, tahanMntMedian: +(tahan[Math.floor(tahan.length / 2)] ?? 0).toFixed(1),
    lolos: ev.lolos, kenapa: ev.kenapa,
    netPengukuran: +((netPerAlasan["data putus"] ?? 0) + (netPerAlasan["akhir data"] ?? 0)).toFixed(2),
    pctNetPengukuran: ev.total !== 0 ? +((((netPerAlasan["data putus"] ?? 0) + (netPerAlasan["akhir data"] ?? 0)) / ev.total) * 100).toFixed(0) : 0,
    buangUkur,
  };
}

// ═══════════════════════════════════ cek mesin: simO vs simulasi() lib-bt ═══════════════════════════════════
// ExitO gaya lib (impas "masuk", tanpa time stop keras) harus menghasilkan net yang sama persis dengan lib-bt.
const cekMesin = (() => {
  const xLib: Exit = { sl: 35, tp1: 150, porsi: 0.5, trail: 45, ts: 100000 };
  const xO: ExitO = { kode: "cek", grup: "cek", sl: 35, tp: [{ naik: 150, porsi: 0.5 }], trailTp: 45, trailSelalu: null, impas: "masuk", tsJam: 6, tsLibMnt: null };
  let n = 0, beda = 0, maksBeda = 0;
  for (const t of KELUARGA.find((k) => k.kode === "KOL-SOL")!.titik.slice(0, 400)) {
    const j = jalur(t.tokenId);
    const i0 = idxSesudah(j.ts, t.waktu + JEDA);
    if (i0 < 0) continue;
    const iEnd = idxSebelum(j.ts, j.ts[i0]! + 6 * 3600e3);
    if (iEnd - i0 < 2) continue;
    // array Snap versi lib untuk potongan jendela yang sama
    const s: Snap[] = [];
    for (let i = 0; i <= iEnd; i++) s.push({ ts: j.ts[i]!, p: j.p[i]!, liq: null, hold: null, mcap: null });
    const a = simulasiLengkap(s, i0, xLib, 40, FEE_DEFAULT.solana!).net;
    const b = simO(j, i0, iEnd, { ...xO, tsJam: 1e6 }, 40, FEE_DEFAULT.solana!).net;
    n++; const d = Math.abs(a - b); if (d > 1e-6) beda++; if (d > maksBeda) maksBeda = d;
  }
  return { n, beda, maksBeda: +maksBeda.toFixed(8) };
})();
console.log(`cek mesin simO vs simulasi() lib-bt (SL35 TP150/50 tr45, jendela 6 j, n ${cekMesin.n}): ${cekMesin.beda} selisih, maks ${cekMesin.maksBeda}`);

// ═══════════════════════════════════ jalankan semua ═══════════════════════════════════
const semuaBaris: Baris[] = [];
const ringkasKeluarga: Array<Record<string, unknown>> = [];
const pilih = FILTER_KEL ? new Set(FILTER_KEL.split(",")) : null;
const t0 = Date.now();

for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  const siap = siapkan(kel.titik);
  const waktuMasuk = siap.map((k) => k.j.ts[k.i0]!);
  const tengah = waktuMasuk[Math.floor(waktuMasuk.length / 2)] ?? KINI;
  const jamJalur = siap.map((k) => (k.j.ts[k.iEnd]! - k.j.ts[k.i0]!) / 3600e3).sort((a, b) => a - b);
  const medJalur = jamJalur[Math.floor(jamJalur.length / 2)] ?? 0;
  const penuh24 = jamJalur.filter((v) => v >= 23).length;
  const ringkas = {
    kode: kel.kode, nama: kel.nama, aturan: kel.aturan, nTitik: kel.titik.length, nDipakai: siap.length,
    nToken: new Set(siap.map((k) => k.t.tokenId)).size, pctTanpaJalur: kel.titik.length ? +(((kel.titik.length - siap.length) / kel.titik.length) * 100).toFixed(1) : 0,
    tengah: new Date(tengah).toISOString(), jalurJamMedian: +medJalur.toFixed(1), pctJalurPenuh24j: siap.length ? +((penuh24 / siap.length) * 100).toFixed(1) : 0,
    mulai: waktuMasuk.length ? new Date(waktuMasuk[0]!).toISOString() : null, akhir: waktuMasuk.length ? new Date(waktuMasuk[waktuMasuk.length - 1]!).toISOString() : null,
  };
  ringkasKeluarga.push(ringkas);
  console.log(`\n═══ ${kel.kode} — ${kel.nama}`);
  console.log(`    titik ${kel.titik.length} → dipakai ${siap.length} (${ringkas.pctTanpaJalur} % tanpa jalur masuk), token unik ${ringkas.nToken}, jalur median ${ringkas.jalurJamMedian} j, penuh 24 j ${ringkas.pctJalurPenuh24j} %`);
  if (siap.length < 12) { console.log("    terlalu sedikit — dilewati"); continue; }
  for (const modal of MODALS) {
    const baris = GRID_O.map((x) => ujiSatu(kel, siap, tengah, x, modal, FEE_DEFAULT, "nyata"));
    baris.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
    semuaBaris.push(...baris);
    const lolos = baris.filter((b) => b.lolos);
    const b0 = baris[0]!;
    console.log(`    modal $${modal}: ${lolos.length} lolos dari ${baris.length} exit | terbaik ${b0.exit} → n ${b0.n} (${b0.nToken} token) menang ${b0.menangPct}% total ${f1(b0.total)} tanpaTerbaik ${f1(b0.tanpaTerbaik)} paruh ${f1(b0.paruh1)}/${f1(b0.paruh2)} top3 ${b0.top3PctNet}% | ${b0.kenapa}`);
    for (const l of lolos) console.log(`      ✅ ${l.exit} | n ${l.n} (${l.nToken} tok) menang ${l.menangPct}% total ${f1(l.total)} tanpaTerbaik ${f1(l.tanpaTerbaik)} paruh ${f1(l.paruh1)}/${f1(l.paruh2)} tetangga [${l.tetangga.join(" ")}] top3 ${l.top3PctNet}%`);
    // per grup: exit terbaik tiap grup (supaya terlihat arah, bukan hanya juara)
    for (const g of ["A-TP", "B-2x30", "C-trail", "D-baku"]) {
      const gb = baris.filter((b) => b.grup === g)[0];
      if (gb) console.log(`      ${g.padEnd(8)} terbaik: ${gb.exit} | total ${f1(gb.total)} tanpaTerbaik ${f1(gb.tanpaTerbaik)} menang ${gb.menangPct}% perPos ${f1(gb.perPos)}`);
    }
  }
}
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(0)} dtk untuk ${semuaBaris.length} baris)`);

// ═══════════════════════════════════ kontrol acak + sensitivitas fee ═══════════════════════════════════
let seed = 20260917;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

/**
 * Kontrol acak: titik masuk acak pada TOKEN yang sama, exit identik, 5 ulangan. Dua mode:
 *   "jamSama"  — jam kalender yang sama dengan sinyal (sesuai perintah direktur). CATATAN: ~separuh titiknya jatuh
 *                SEBELUM sinyal, jadi sebagiannya tidak bisa dijalankan di live — kontrol ini menjawab "apakah
 *                menitnya penting", bukan "apakah aturan ini bisa dikalahkan aturan acak yang bisa dijalankan".
 *   "sesudah"  — acak dalam 60 menit SESUDAH sinyal; kontrol yang bisa dijalankan di live.
 */
function kontrolAcak(kel: Keluarga, x: ExitO, modal: number, ulang = 5, mode: "jamSama" | "sesudah" = "jamSama"): { rata: number; min: number; maks: number; nRata: number; menangUlangan: number; lolosUlangan: number; perUlangan: number[] } {
  const totals: number[] = []; let nTot = 0, nLolos = 0;
  for (let u = 0; u < ulang; u++) {
    const titik: Titik[] = [];
    for (const t of kel.titik) {
      const j = jalur(t.tokenId); if (j.ts.length < 3) continue;
      const dari = mode === "jamSama" ? Math.floor(t.waktu / 3600e3) * 3600e3 : t.waktu + JEDA;
      const sampai = dari + 3600e3;
      const a = idxSesudah(j.ts, dari), b = idxSebelum(j.ts, sampai);
      if (a < 0 || b < a) continue;
      const i = a + Math.floor(rnd() * (b - a + 1));
      titik.push({ chain: t.chain, tokenId: t.tokenId, waktu: j.ts[Math.min(i, b)]! - JEDA });
    }
    const siap = siapkan(titik);
    if (siap.length < 12) continue;
    const w = siap.map((k) => k.j.ts[k.i0]!);
    const tengah = w[Math.floor(w.length / 2)]!;
    const r = ujiSatu(kel, siap, tengah, x, modal, FEE_DEFAULT, "nyata");
    totals.push(r.total); nTot += r.n; if (r.lolos) nLolos++;
  }
  if (!totals.length) return { rata: 0, min: 0, maks: 0, nRata: 0, menangUlangan: 0, lolosUlangan: 0, perUlangan: [] };
  return {
    rata: +(totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1), min: +Math.min(...totals).toFixed(1), maks: +Math.max(...totals).toFixed(1),
    nRata: Math.round(nTot / totals.length), menangUlangan: totals.filter((v) => v > 0).length, lolosUlangan: nLolos, perUlangan: totals.map((v) => +v.toFixed(1)),
  };
}

console.log(`\n═══ KONTROL ACAK (masuk acak pada token yang sama di jam yang sama, exit terbaik keluarga, modal $${MODALS[0]}, 5 ulangan) ═══`);
const kontrol: Array<Record<string, unknown>> = [];
const sensitivitasFee: Array<Record<string, unknown>> = [];
for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  const baris = semuaBaris.filter((b) => b.keluarga === kel.kode && b.modal === MODALS[0]);
  if (!baris.length) continue;
  const b0 = [...baris].sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)[0]!;
  const x = GRID_O.find((g) => namaO(g) === b0.exit)!;
  const k = kontrolAcak(kel, x, MODALS[0]!, 5, "jamSama");
  const k2 = kontrolAcak(kel, x, MODALS[0]!, 5, "sesudah");
  kontrol.push({ keluarga: kel.kode, exit: b0.exit, nyata: b0.total, nyataTanpaTerbaik: b0.tanpaTerbaik, nyataLolos: b0.lolos, ...k, sesudah: k2 });
  console.log(`  ${kel.kode.padEnd(11)} ${b0.exit} | nyata ${f1(b0.total)} (${b0.lolos ? "LOLOS" : "gagal"})`);
  console.log(`               acak jam-sama rata ${f1(k.rata)} (min ${f1(k.min)} maks ${f1(k.maks)}, ${k.lolosUlangan}/5 LOLOS, n≈${k.nRata}) | acak 60 mnt SESUDAH sinyal rata ${f1(k2.rata)} (${k2.lolosUlangan}/5 LOLOS, n≈${k2.nRata})`);
  console.log(`               net dari alasan pengukuran (data putus + akhir data): ${f1(b0.netPengukuran)} = ${b0.pctNetPengukuran} % net → sisa "dagang nyata" ${f1(b0.total - b0.netPengukuran)}`);
  // sensitivitas fee: baris terbaik diulang dengan fee murah (≈ 3 % per putaran)
  const siap = siapkan(kel.titik);
  if (siap.length >= 12) {
    const w = siap.map((s) => s.j.ts[s.i0]!);
    const tengah = w[Math.floor(w.length / 2)]!;
    const murah = ujiSatu(kel, siap, tengah, x, MODALS[0]!, FEE_MURAH, "murah3pct");
    semuaBaris.push(murah);
    sensitivitasFee.push({ keluarga: kel.kode, exit: b0.exit, feeNyata: b0.total, feeNyataTanpaTerbaik: b0.tanpaTerbaik, feeMurah: murah.total, feeMurahTanpaTerbaik: murah.tanpaTerbaik, feeMurahLolos: murah.lolos, tanpaFee: b0.tanpaFee, kenapaMurah: murah.kenapa });
    console.log(`               fee: nyata ${f1(b0.total)} → murah≈3 % ${f1(murah.total)} → tanpa fee sama sekali ${f1(b0.tanpaFee)} | murah ${murah.lolos ? "LOLOS" : murah.kenapa}`);
  }
}

// ═══════════════════════════════════ uji "buang exit pengukuran" untuk baris LOLOS ═══════════════════════════════════
// Posisi yang ditutup "data putus"/"akhir data" tidak ada di live. Kalau sebuah baris hanya lolos berkat posisi-posisi
// itu, ia bukan aturan dagang. Di sini seluruh posisi ber-alasan pengukuran DIBUANG (juga di exit tetangga).
console.log(`\n═══ BAKU: baris LOLOS diulang TANPA posisi yang ditutup "data putus"/"akhir data" ═══`);
const ujiBuangUkur: Array<Record<string, unknown>> = [];
const lolosUnik = new Map<string, Baris>();
for (const b of semuaBaris) if (b.lolos && b.fee === "nyata") { const k = `${b.keluarga}|${b.modal}|${b.exit}`; if (!lolosUnik.has(k)) lolosUnik.set(k, b); }
for (const [, b] of lolosUnik) {
  const kel = KELUARGA.find((k) => k.kode === b.keluarga)!;
  const siap = siapkan(kel.titik);
  const w = siap.map((s) => s.j.ts[s.i0]!);
  const tengah = w[Math.floor(w.length / 2)]!;
  const x = GRID_O.find((g) => namaO(g) === b.exit)!;
  const r = ujiSatu(kel, siap, tengah, x, b.modal, FEE_DEFAULT, "nyata", true);
  ujiBuangUkur.push({ keluarga: b.keluarga, modal: b.modal, exit: b.exit, nPenuh: b.n, totalPenuh: b.total, tanpaTerbaikPenuh: b.tanpaTerbaik, nSisa: r.n, totalSisa: r.total, tanpaTerbaikSisa: r.tanpaTerbaik, lolosSisa: r.lolos, kenapaSisa: r.kenapa });
}
for (const u of ujiBuangUkur.slice(0, 40)) console.log(`  ${String(u.keluarga).padEnd(11)} $${u.modal} ${String(u.exit).padEnd(42)} | n ${u.nPenuh} → ${u.nSisa} | total ${f1(u.totalPenuh as number)} → ${f1(u.totalSisa as number)} | tanpaTerbaik ${f1(u.tanpaTerbaikPenuh as number)} → ${f1(u.tanpaTerbaikSisa as number)} | ${u.lolosSisa ? "tetap LOLOS" : u.kenapaSisa}`);
const nBuangLolos = ujiBuangUkur.filter((u) => u.lolosSisa).length;
console.log(`  → ${nBuangLolos}/${ujiBuangUkur.length} baris LOLOS bertahan sesudah posisi ber-alasan pengukuran dibuang`);

// ═══════════════════════════════════ uji lanjutan untuk kandidat yang bertahan ═══════════════════════════════════
// Kandidat = baris yang LOLOS DAN tetap LOLOS sesudah posisi ber-alasan pengukuran dibuang. Untuk tiap keluarga
// diambil kandidat dengan tanpaTerbaik-sisa terbesar, lalu dua serangan: (1) kontrol acak jam-sama, (2) plasebo
// masuk 3 jam SESUDAH sinyal (kalau plasebo tetap untung, yang diukur bukan sinyalnya melainkan token/periodenya).
console.log(`\n═══ UJI LANJUTAN kandidat yang bertahan (kontrol acak + plasebo +3 jam) ═══`);
const lanjut: Array<Record<string, unknown>> = [];
for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  const kandidatKel = ujiBuangUkur.filter((u) => u.keluarga === kel.kode && u.lolosSisa && u.modal === MODALS[0]).sort((a, b) => (b.tanpaTerbaikSisa as number) - (a.tanpaTerbaikSisa as number)).slice(0, 4);
  if (!kandidatKel.length) { console.log(`  ${kel.kode.padEnd(11)} — tidak ada kandidat yang bertahan`); continue; }
  for (const kand of kandidatKel) {
  const x = GRID_O.find((g) => namaO(g) === kand.exit)!;
  const k = kontrolAcak(kel, x, MODALS[0]!, 5, "jamSama");
  const kS = kontrolAcak(kel, x, MODALS[0]!, 5, "sesudah");
  const titikGeser = kel.titik.map((t) => ({ ...t, waktu: t.waktu + 3 * 3600e3 }));
  const siapGeser = siapkan(titikGeser);
  let plasebo: Baris | null = null;
  if (siapGeser.length >= 12) {
    const w = siapGeser.map((s) => s.j.ts[s.i0]!);
    plasebo = ujiSatu(kel, siapGeser, w[Math.floor(w.length / 2)]!, x, MODALS[0]!, FEE_DEFAULT, "nyata");
  }
  const baku = semuaBaris.filter((b) => b.keluarga === kel.kode && b.modal === MODALS[0] && b.fee === "nyata" && b.grup === "D-baku").sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)[0]!;
  lanjut.push({
    keluarga: kel.kode, exit: kand.exit, bakuExit: baku.exit, bakuTotal: baku.total, bakuTanpaTerbaik: baku.tanpaTerbaik,
    total: kand.totalPenuh, tanpaTerbaik: kand.tanpaTerbaikPenuh, nSisa: kand.nSisa, totalSisa: kand.totalSisa, tanpaTerbaikSisa: kand.tanpaTerbaikSisa,
    acakRata: k.rata, acakMin: k.min, acakMaks: k.maks, acakLolos: k.lolosUlangan, acakN: k.nRata,
    acakSesudahRata: kS.rata, acakSesudahMin: kS.min, acakSesudahMaks: kS.maks, acakSesudahLolos: kS.lolosUlangan, acakSesudahN: kS.nRata,
    plaseboN: plasebo?.n ?? 0, plaseboTotal: plasebo?.total ?? 0, plaseboTanpaTerbaik: plasebo?.tanpaTerbaik ?? 0, plaseboLolos: plasebo?.lolos ?? false,
  });
  console.log(`  ${kel.kode.padEnd(11)} ${String(kand.exit).padEnd(42)} | baku ${f1(baku.total)} → kandidat ${f1(kand.totalPenuh as number)} (sisa nyata ${f1(kand.totalSisa as number)}, n ${kand.nSisa})`);
  console.log(`              acak jam-sama ${f1(k.rata)} (${k.lolosUlangan}/5 LOLOS) | acak 60 mnt sesudah sinyal ${f1(kS.rata)} (min ${f1(kS.min)} maks ${f1(kS.maks)}, ${kS.lolosUlangan}/5 LOLOS) | plasebo +3 j: n ${plasebo?.n ?? 0} total ${f1(plasebo?.total ?? 0)} tanpaTerbaik ${f1(plasebo?.tanpaTerbaik ?? 0)} ${plasebo?.lolos ? "LOLOS" : "gagal"}`);
  }
}

// ═══════════════════════════════════ keluaran ═══════════════════════════════════
const lolosSemua = semuaBaris.filter((b) => b.lolos);
console.log(`\n═══ TOTAL ${semuaBaris.length} baris (keluarga × exit × modal), ${lolosSemua.length} LOLOS ═══`);
for (const b of lolosSemua) console.log(`  ✅ ${b.keluarga} $${b.modal} ${b.fee} | ${b.exit} | n ${b.n} (${b.nToken} tok) menang ${b.menangPct}% total ${f1(b.total)} tanpaTerbaik ${f1(b.tanpaTerbaik)} paruh ${f1(b.paruh1)}/${f1(b.paruh2)} top3 ${b.top3PctNet}%`);

if (TULIS) {
  const hasil = {
    dibuat: new Date().toISOString(), kini: KINI, hari: HARI, jedaDtk: JEDA / 1000, jendelaJam: JENDELA_JAM, minN: MIN_N,
    modal: MODALS, feeNyata: FEE_DEFAULT, feeMurah: FEE_MURAH, nExit: GRID_O.length,
    catatanKeterbatasan: [
      "dampak harga (price impact) diabaikan — sama seperti riset A–K; pada $40 di pool tipis ini optimistis",
      "jalur harga berakhir di ekspor; exit yang butuh > jalur yang ada keluar sebagai 'akhir data' (aturan pengukuran, bukan aturan dagang)",
      "gmgn_json/security_json tidak bercap waktu (dipakai saringan BERSIH)",
      `tabel dex_trending ${adaDexTrending ? `ada tetapi berisi ${nDexTrending} baris` : "belum ada di ekspor ini"} → keluarga (f) diwakili semesta BERSIH bt-j`,
    ],
    cekMesin, dexTrending: { ada: adaDexTrending, nBaris: nDexTrending },
    keluarga: ringkasKeluarga, grid: GRID_O.map((x) => ({ kode: x.kode, grup: x.grup, sl: x.sl, tp: x.tp, trailTp: x.trailTp, trailSelalu: x.trailSelalu, impas: x.impas, tsJam: x.tsJam, tsLibMnt: x.tsLibMnt })),
    kontrolAcak: kontrol, sensitivitasFee, ujiBuangUkur, ujiLanjutan: lanjut, lolos: lolosSemua, baris: semuaBaris,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 1));
  console.log(`\nditulis: ${OUT}.json (${(fs.statSync(`${OUT}.json`).size / 1e6).toFixed(1)} MB)`);
}
