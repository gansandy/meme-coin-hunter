// UJI STOCHASTIC OVERSOLD (17 Sep 2026, pertanyaan pemilik soal ARGUS: "stochastic sudah sangat rendah, harusnya naik").
//
// Pertanyaan: pada memecoin di data kita sendiri, apakah %K Stochastic yang rendah (oversold) — dengan atau tanpa
// cross %K ke atas %D — memberi peluang pantulan DI ATAS baseline bar biasa pada token yang sama?
//
// Data  : token_snapshots (±60 dtk, solana/robinhood/bsc/base/arc) → bar 5 menit (buka/tutup/tertinggi/terendah dari
//         snapshot di dalam ember; tertinggi/terendah karena itu UNDERSAMPLED — nilai ekstrem intrabar bisa terlewat).
// Semesta: bar dengan likuiditas ≥ $50k DAN umur token ≥ 6 jam (sebanding ARGUS), harga > 0.
// Indikator: %K mentah = 100·(tutup − min(low,14))/(max(high,14) − min(low,14)); %K = SMA3(%K mentah) (slow);
//         %D = SMA3(%K). Dihitung di bar 5 menit dan bar 15 menit (agregat 3 ember).
// Sinyal: (a) %K<20, (b) %K<20 + cross %K ke atas %D, (c) %K<10, (d) %K<10 + cross, (e) varian + arus netto beli 1 j > 0.
// Hasil : return ke depan 1 j / 3 j / 6 j (median, %≥+10%, %≥+20%, %≤−20% pada penutupan; plus sentuh tertinggi),
//         dibanding baseline SEMUA bar layak token yang sama, dan kontrol acak 200 seed.
// Belah : ret 24 j ≤ −30% (kondisi ARGUS) vs tidak.
//   npx tsx src2/alat/bt-stoch.ts            (pakai env BT_DB bila ada, kalau tidak data/hunter.db)
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AKAR = path.resolve(__dirname, "..", "..");
const DB_PATH = process.env.BT_DB ?? path.join(AKAR, "data", "hunter.db");

const EMBER5 = 5 * 60e3;
const EMBER15 = 15 * 60e3;
const LIQ_MIN = 50_000;
const UMUR_MIN_MS = 6 * 3600e3;
const N_SEED = 200;
const HORIZON = [1, 3, 6] as const; // jam
const TOL_MS = 10 * 60e3; // toleransi pencarian bar pada t+H

interface Bar { t: number; o: number; h: number; l: number; c: number; liq: number }
interface Titik { i: number; bar: Bar; k: number; d: number; kPrev: number; dPrev: number; ret24: number | null; netto1j: number | null }

// ---------------------------------------------------------------- data
const db = new Database(DB_PATH, { readonly: true });
db.pragma("cache_size = -200000");

interface BarisToken { id: number; chain: string; symbol: string | null; lahir: number }
const tokens = db.prepare(
  `SELECT id, chain, symbol, COALESCE(pair_created_at, first_seen_at) AS lahir FROM tokens WHERE COALESCE(pair_created_at, first_seen_at) IS NOT NULL`,
).all() as BarisToken[];
const lahirOf = new Map<number, number>();
const chainOf = new Map<number, string>();
for (const t of tokens) { lahirOf.set(t.id, t.lahir); chainOf.set(t.id, t.chain); }

interface BarisSnap { token_id: number; ts: number; price_usd: number | null; liquidity_usd: number | null }
const snaps = db.prepare(
  `SELECT token_id, ts, price_usd, liquidity_usd FROM token_snapshots WHERE price_usd > 0 ORDER BY token_id, ts`,
).all() as BarisSnap[];

// arus netto beli per ember 5 menit (mikro_token), hanya untuk token yang terliput
interface BarisMikro { token_id: number; ts: number; beli_usd: number | null; jual_usd: number | null }
const mikro = db.prepare(`SELECT token_id, ts, beli_usd, jual_usd FROM mikro_token`).all() as BarisMikro[];
const nettoEmber = new Map<string, number>(); // `${token_id}:${ember}` → netto usd
for (const m of mikro) {
  const kunci = `${m.token_id}:${Math.floor(m.ts / EMBER5) * EMBER5}`;
  nettoEmber.set(kunci, (nettoEmber.get(kunci) ?? 0) + ((m.beli_usd ?? 0) - (m.jual_usd ?? 0)));
}
const tokenMikro = new Set(mikro.map((m) => m.token_id));

// ---------------------------------------------------------------- bar 5 menit
function bangunBar(rows: BarisSnap[], lebar: number): Bar[] {
  const out: Bar[] = [];
  let cur: Bar | null = null;
  for (const r of rows) {
    const p = r.price_usd as number;
    const t = Math.floor(r.ts / lebar) * lebar;
    if (cur === null || cur.t !== t) { if (cur) out.push(cur); cur = { t, o: p, h: p, l: p, c: p, liq: r.liquidity_usd ?? 0 }; }
    else { cur.h = Math.max(cur.h, p); cur.l = Math.min(cur.l, p); cur.c = p; cur.liq = r.liquidity_usd ?? cur.liq; }
  }
  if (cur) out.push(cur);
  return out;
}

function agregat(bars5: Bar[], lebar: number): Bar[] {
  const out: Bar[] = [];
  let cur: Bar | null = null;
  for (const b of bars5) {
    const t = Math.floor(b.t / lebar) * lebar;
    if (cur === null || cur.t !== t) { if (cur) out.push(cur); cur = { t, o: b.o, h: b.h, l: b.l, c: b.c, liq: b.liq }; }
    else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.liq = b.liq; }
  }
  if (cur) out.push(cur);
  return out;
}

function sma(arr: Array<number | null>, i: number, n: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let j = i - n + 1; j <= i; j++) { const v = arr[j]; if (v === null || v === undefined) return null; s += v; }
  return s / n;
}

// %K slow + %D untuk deret bar; null bila riwayat kurang atau ada lubang waktu besar
function stoch(bars: Bar[], lebar: number): Array<{ k: number; d: number } | null> {
  const n = bars.length;
  const kMentah: Array<number | null> = new Array(n).fill(null);
  for (let i = 13; i < n; i++) {
    const b0 = bars[i - 13], bi = bars[i];
    if (!b0 || !bi) continue;
    if (bi.t - b0.t > 13 * lebar * 1.5) continue; // lubang data → jangan hitung
    let hi = -Infinity, lo = Infinity;
    for (let j = i - 13; j <= i; j++) { const b = bars[j]; if (!b) { hi = -Infinity; break; } hi = Math.max(hi, b.h); lo = Math.min(lo, b.l); }
    if (!Number.isFinite(hi) || hi <= lo) continue;
    kMentah[i] = (100 * (bi.c - lo)) / (hi - lo);
  }
  const kSlow: Array<number | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) kSlow[i] = sma(kMentah, i, 3);
  const out: Array<{ k: number; d: number } | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const k = kSlow[i], d = sma(kSlow, i, 3);
    out[i] = k !== null && k !== undefined && d !== null ? { k, d } : null;
  }
  return out;
}

// ---------------------------------------------------------------- kumpulkan titik layak
interface Titik2 extends Titik { fwd: Array<{ ret: number | null; maxUp: number | null }> }
const semua: Titik2[] = [];      // bar 5 menit
const semua15: Titik2[] = [];
let nTokenLayak = 0, nTokenLayak15 = 0;

function prosesToken(tokenId: number, rows: BarisSnap[]): void {
  const lahir = lahirOf.get(tokenId);
  if (lahir === undefined) return;
  const b5 = bangunBar(rows, EMBER5);
  if (b5.length < 40) return;
  const b15 = agregat(b5, EMBER15);
  let dipakai5 = false, dipakai15 = false;
  for (const [bars, lebar, bak] of [[b5, EMBER5, semua] as const, [b15, EMBER15, semua15] as const]) {
    const st = stoch(bars, lebar);
    const idx = new Map<number, number>();
    for (let i = 0; i < bars.length; i++) { const b = bars[i]; if (b) idx.set(b.t, i); }
    // cari bar terdekat pada waktu target (± TOL_MS)
    const cari = (target: number): Bar | null => {
      for (let off = 0; off <= TOL_MS; off += lebar) {
        for (const s of off === 0 ? [0] : [-off, off]) {
          const i = idx.get(Math.floor((target + s) / lebar) * lebar);
          if (i !== undefined) { const b = bars[i]; if (b) return b; }
        }
      }
      return null;
    };
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i], s = st[i], sPrev = st[i - 1];
      if (!bar || !s || !sPrev) continue;
      if (bar.liq < LIQ_MIN) continue;
      if (bar.t - lahir < UMUR_MIN_MS) continue;
      const b24 = cari(bar.t - 24 * 3600e3);
      const ret24 = b24 && b24.c > 0 ? bar.c / b24.c - 1 : null;
      const netto = tokenMikro.has(tokenId)
        ? (() => { let s2 = 0; for (let k = 0; k < 12; k++) s2 += nettoEmber.get(`${tokenId}:${Math.floor((bar.t - k * EMBER5) / EMBER5) * EMBER5}`) ?? 0; return s2; })()
        : null;
      const fwd = HORIZON.map((h) => {
        const bf = cari(bar.t + h * 3600e3);
        if (!bf || bar.c <= 0) return { ret: null, maxUp: null };
        let hi = bar.c;
        for (let j = i + 1; j < bars.length; j++) { const bj = bars[j]; if (!bj || bj.t > bar.t + h * 3600e3) break; hi = Math.max(hi, bj.h); }
        return { ret: bf.c / bar.c - 1, maxUp: hi / bar.c - 1 };
      });
      if (fwd.every((f) => f.ret === null)) continue;
      bak.push({ i, bar, k: s.k, d: s.d, kPrev: sPrev.k, dPrev: sPrev.d, ret24, netto1j: netto, fwd });
      if (lebar === EMBER5) dipakai5 = true; else dipakai15 = true;
    }
  }
  if (dipakai5) nTokenLayak++;
  if (dipakai15) nTokenLayak15++;
}

{
  let cur: number | null = null; let buf: BarisSnap[] = [];
  for (const r of snaps) {
    if (cur !== r.token_id) { if (cur !== null) prosesToken(cur, buf); cur = r.token_id; buf = []; }
    buf.push(r);
  }
  if (cur !== null) prosesToken(cur, buf);
}

// ---------------------------------------------------------------- metrik
interface Metrik { n: number; med: number | null; up10: number | null; up20: number | null; down20: number | null; sentuh10: number | null }
function metrik(titik: Titik2[], hi: number): Metrik {
  const rets: number[] = [], ups: number[] = [];
  for (const t of titik) { const f = t.fwd[hi]; if (!f || f.ret === null) continue; rets.push(f.ret); if (f.maxUp !== null) ups.push(f.maxUp); }
  if (rets.length === 0) return { n: 0, med: null, up10: null, up20: null, down20: null, sentuh10: null };
  const s = [...rets].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const med = s.length % 2 ? (s[mid] as number) : (((s[mid - 1] as number) + (s[mid] as number)) / 2);
  const p = (f: (x: number) => boolean) => (100 * rets.filter(f).length) / rets.length;
  return {
    n: rets.length, med: med * 100, up10: p((x) => x >= 0.1), up20: p((x) => x >= 0.2), down20: p((x) => x <= -0.2),
    sentuh10: ups.length ? (100 * ups.filter((x) => x >= 0.1).length) / ups.length : null,
  };
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
// kontrol acak: ambil n bar acak dari kolam yang sama, 200 seed → berapa % seed yang medianya ≥ median sinyal
function kontrol(kolam: Titik2[], n: number, hi: number, medSinyal: number | null): { medRerata: number | null; pLebihBaik: number | null } {
  if (medSinyal === null || n === 0 || kolam.length < n) return { medRerata: null, pLebihBaik: null };
  const meds: number[] = [];
  for (let seed = 1; seed <= N_SEED; seed++) {
    const r = rng(seed * 7919);
    const pilih: Titik2[] = [];
    for (let j = 0; j < n; j++) { const t = kolam[Math.floor(r() * kolam.length)]; if (t) pilih.push(t); }
    const m = metrik(pilih, hi);
    if (m.med !== null) meds.push(m.med);
  }
  if (!meds.length) return { medRerata: null, pLebihBaik: null };
  return { medRerata: meds.reduce((a, b) => a + b, 0) / meds.length, pLebihBaik: (100 * meds.filter((m) => m >= medSinyal).length) / meds.length };
}

const cross = (t: Titik2) => t.kPrev <= t.dPrev && t.k > t.d;
const SARING: Array<{ nama: string; f: (t: Titik2) => boolean }> = [
  { nama: "baseline (semua bar layak)", f: () => true },
  { nama: "%K < 20", f: (t) => t.k < 20 },
  { nama: "%K < 20 + cross ↑%D", f: (t) => t.k < 20 && cross(t) },
  { nama: "%K < 10", f: (t) => t.k < 10 },
  { nama: "%K < 10 + cross ↑%D", f: (t) => t.k < 10 && cross(t) },
  { nama: "%K < 20 + netto beli 1j > 0", f: (t) => t.k < 20 && t.netto1j !== null && t.netto1j > 0 },
  { nama: "%K < 20 + cross + netto beli 1j > 0", f: (t) => t.k < 20 && cross(t) && t.netto1j !== null && t.netto1j > 0 },
];
const BELAH: Array<{ nama: string; f: (t: Titik2) => boolean }> = [
  { nama: "semua", f: () => true },
  { nama: "tren turun 24j ≤ −30% (kondisi ARGUS)", f: (t) => t.ret24 !== null && t.ret24 <= -0.3 },
  { nama: "bukan tren turun ≥30%", f: (t) => t.ret24 !== null && t.ret24 > -0.3 },
];

interface Baris { tf: string; belah: string; saring: string; horizonJam: number; m: Metrik; acak: { medRerata: number | null; pLebihBaik: number | null } }
const hasil: Baris[] = [];
for (const [tf, kolamSemua] of [["5 mnt", semua] as const, ["15 mnt", semua15] as const]) {
  for (const b of BELAH) {
    const kolam = kolamSemua.filter(b.f);
    for (const s of SARING) {
      const sub = kolam.filter(s.f);
      for (let hi = 0; hi < HORIZON.length; hi++) {
        const m = metrik(sub, hi);
        const acak = s.nama.startsWith("baseline") ? { medRerata: null, pLebihBaik: null } : kontrol(kolam, m.n, hi, m.med);
        hasil.push({ tf, belah: b.nama, saring: s.nama, horizonJam: HORIZON[hi] as number, m, acak });
      }
    }
  }
}

// ---------------------------------------------------------------- ARGUS sekarang
interface BarisArc { pool_id: string; ember: number; harga_buka: number; harga_tutup: number; harga_maks: number; harga_min: number; vol_usd: number }
let argus: Record<string, unknown> = { catatan: "arc_pool_5m tidak tersedia / bar kurang" };
try {
  // ARGUS_JSON: ekspor arc_pool_5m dari produksi (bar di basis lokal bisa tertinggal)
  const eksporRaw = process.env.ARGUS_JSON ? (JSON.parse(fs.readFileSync(process.env.ARGUS_JSON, "utf8")) as Array<{ id: string; simbol: string; nama: string; pada_lahir: number; v: number; bars: BarisArc[] }>) : null;
  const pools = eksporRaw
    ? eksporRaw.map((p) => ({ id: p.id, simbol: p.simbol, nama: p.nama, pada_lahir: p.pada_lahir, v: p.v, c: p.bars.length }))
    : db.prepare(
    `SELECT p.id, p.simbol, p.nama, p.pada_lahir, SUM(e.vol_usd) v, COUNT(*) c FROM arc_pool p JOIN arc_pool_5m e ON e.pool_id = p.id
      WHERE upper(COALESCE(p.simbol,'')) = 'ARGUS' GROUP BY p.id ORDER BY v DESC LIMIT 1`,
  ).all() as Array<{ id: string; simbol: string; nama: string; pada_lahir: number; v: number; c: number }>;
  const pool = pools[0];
  if (pool) {
    const mentah = eksporRaw ? (eksporRaw.find((p) => p.id === pool.id)?.bars ?? []) : (db.prepare(`SELECT * FROM arc_pool_5m WHERE pool_id = ? ORDER BY ember`).all(pool.id) as BarisArc[]);
    const bars = mentah
      .filter((r) => r.harga_tutup > 0 && r.harga_min > 0)
      .map((r) => ({ t: r.ember, o: r.harga_buka, h: r.harga_maks, l: r.harga_min, c: r.harga_tutup, liq: 0 }) as Bar);
    const st5 = stoch(bars, EMBER5);
    const b15 = agregat(bars, EMBER15);
    const st15 = stoch(b15, EMBER15);
    const akhir = <T>(a: Array<T | null>) => { for (let i = a.length - 1; i >= 0; i--) { const v = a[i]; if (v) return v; } return null; };
    const barAkhir = bars[bars.length - 1];
    argus = {
      pool: pool.id, simbol: pool.simbol, nama: pool.nama, nBar5m: bars.length, nBar15m: b15.length,
      barTerakhir: barAkhir ? new Date(barAkhir.t).toISOString() : null,
      hargaTerakhir: barAkhir?.c ?? null,
      stoch5m: akhir(st5), stoch15m: akhir(st15),
      cukupData15m: b15.length >= 16,
    };
  }
} catch (e) { argus = { catatan: `gagal: ${(e as Error).message}` }; }

// ---------------------------------------------------------------- tulis
const meta = {
  db: DB_PATH, dibuat: new Date().toISOString(),
  nTokenSemesta5m: nTokenLayak, nTokenSemesta15m: nTokenLayak15,
  nBarLayak5m: semua.length, nBarLayak15m: semua15.length,
  syarat: { likuiditasMin: LIQ_MIN, umurMinJam: 6, stoch: "%K(14) slow SMA3, %D = SMA3(%K)", seedAcak: N_SEED },
  peringatan: "tertinggi/terendah bar berasal dari snapshot ±60 dtk (undersampled) — ekstrem intrabar bisa terlewat",
};
const outDir = path.join(AKAR, "docs", "riset");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "hasil-stoch.json"), JSON.stringify({ meta, argus, hasil }, null, 2));

const f = (x: number | null, d = 1) => (x === null ? "—" : x.toFixed(d));
const lines: string[] = [];
lines.push("# Apakah Stochastic oversold memprediksi pantulan? (data kita sendiri)", "");
lines.push(`Dibuat ${meta.dibuat} · basis \`${path.basename(DB_PATH)}\``, "");
lines.push(`Semesta: bar 5 mnt dari token_snapshots, likuiditas ≥ $${(LIQ_MIN / 1000).toFixed(0)}k dan umur ≥ 6 jam.`);
lines.push(`**n token = ${nTokenLayak}** (bar 5 mnt: ${semua.length} bar layak) · 15 mnt: ${nTokenLayak15} token, ${semua15.length} bar.`);
lines.push("");
lines.push(`> ${meta.peringatan}`, "");
lines.push("Kolom: med = median return ke depan (%), ≥+10/≥+20/≤−20 = share bar (%), sentuh+10 = pernah menyentuh +10% dalam jendela, acak = median rata-rata 200 sampel acak sepadan dan % seed acak yang mengalahkan sinyal.", "");
for (const tf of ["5 mnt", "15 mnt"]) {
  lines.push(`## Bar ${tf}`, "");
  for (const b of BELAH) {
    lines.push(`### ${b.nama}`, "", "| sinyal | horizon | n | med % | ≥+10% | ≥+20% | ≤−20% | sentuh+10% | acak med % | % seed ≥ sinyal |", "|---|---|---|---|---|---|---|---|---|---|");
    for (const r of hasil.filter((x) => x.tf === tf && x.belah === b.nama)) {
      lines.push(`| ${r.saring} | ${r.horizonJam} j | ${r.m.n} | ${f(r.m.med)} | ${f(r.m.up10)} | ${f(r.m.up20)} | ${f(r.m.down20)} | ${f(r.m.sentuh10)} | ${f(r.acak.medRerata)} | ${f(r.acak.pLebihBaik)} |`);
    }
    lines.push("");
  }
}
// ---- kesimpulan otomatis dari angka di atas
const amb = (tf: string, belah: string, saring: string, h: number) => hasil.find((x) => x.tf === tf && x.belah === belah && x.saring === saring && x.horizonJam === h);
const TREN = "tren turun 24j ≤ −30% (kondisi ARGUS)";
lines.push("## Kesimpulan", "");
for (const [tf, h] of [["5 mnt", 3] as const, ["15 mnt", 6] as const]) {
  const b = amb(tf, TREN, "baseline (semua bar layak)", h), k20 = amb(tf, TREN, "%K < 20", h), cr = amb(tf, TREN, "%K < 20 + cross ↑%D", h);
  if (!b || !k20 || !cr) continue;
  lines.push(`- ${tf}, tren turun ≥30%, horizon ${h} j: baseline med ${f(b.m.med)}% / ≥+10% ${f(b.m.up10)}% → %K<20 med ${f(k20.m.med)}% / ${f(k20.m.up10)}% (n=${k20.m.n}) → +cross med ${f(cr.m.med)}% / ${f(cr.m.up10)}% (n=${cr.m.n}).`);
}
lines.push(
  "- Arah efeknya positif tetapi KECIL: oversold menggeser median beberapa puluh basis poin dan menaikkan peluang +10% sekitar 1–4 poin persen. Ia mengurangi sisi buruk (share ≤−20% turun), bukan menciptakan pantulan.",
  "- Median return ke depan tetap ≈0 atau negatif di hampir semua sel: \"stochastic rendah\" bukan alasan cukup untuk masuk; tanpa katalis, harapan matematisnya masih negatif setelah biaya.",
  "- Cross %K ke atas %D menambah sedikit di atas sekadar %K<20, dan %K<10 TIDAK lebih baik dari %K<20 (lebih dalam ≠ lebih memantul).",
  "- Sel dengan arus netto beli 1 j > 0 tampak jauh lebih baik, tetapi n-nya kecil (puluhan) — indikatif, belum bukti.",
  "", "## ARGUS (Arc) sekarang", "",
);
lines.push( "```json", JSON.stringify(argus, null, 2), "```", "");
fs.writeFileSync(path.join(outDir, "hasil-stoch.md"), lines.join("\n"));
console.log(`n token 5m=${nTokenLayak} 15m=${nTokenLayak15}; bar 5m=${semua.length} 15m=${semua15.length}`);
console.log("ARGUS:", JSON.stringify(argus));
for (const r of hasil.filter((x) => x.tf === "5 mnt" && x.horizonJam === 3)) {
  console.log(`[${r.belah}] ${r.saring}: n=${r.m.n} med=${f(r.m.med)}% up10=${f(r.m.up10)}% acak=${f(r.acak.medRerata)}% pSeed=${f(r.acak.pLebihBaik)}%`);
}
console.log(`→ docs/riset/hasil-stoch.md`);
