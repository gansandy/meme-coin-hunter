// KELUARGA K — "IMPULS → TARIKAN PERTAMA → TERTAHAN" (pola user, 17 Sep 2026).
//
// Pola yang diuji (contoh user: WIF di Arc, chart 1 menit, umur 5 jam, MC $23k, pool $10k, pajak 2 %/2 %):
//   1. IMPULS  : harga naik ≥ X× dari dasar ke puncak di dalam jendela ≤ W menit (W = 120 mnt snapshot, 60 mnt Arc);
//   2. TARIKAN : sesudah puncak, harga turun ≥ D % dari puncak (dibatasi ≤ 75 % supaya bukan rug/kolaps);
//   3. TERTAHAN: sesudah terendah tarikan (L), harga ≥ L × (1 + H %) dan sudah lewat ≥ M menit sejak L
//                (karena L adalah minimum sejak puncak, "tidak membuat dasar baru" otomatis terpenuhi);
//   4. MASUK   : snapshot/ember pertama sesudah waktu sinyal + jeda (45 atau 120 dtk; Arc: pembukaan ember berikutnya);
//   5. KELUAR  : target = puncak impuls × {0,9 | 1,0 | 1,2} (dikonversi ke % di atas harga masuk), jual 50 % lalu trailing;
//                SL −15 % / −25 %; time stop 30/60/120 menit bila belum +10 %.
//
// Kejujuran: tanpa look-ahead (puncak/dasar/tarikan hanya dari data sebelum waktu sinyal), fee + slippage lib-bt,
// SL terisi di harga terburuk, evaluasi lewat evaluasi() lib (tanpa-terbaik, pecah paruh, tetangga, hari terbesar, n ≥ 30),
// ditambah KONTROL ACAK pada token yang sama dengan bentuk exit identik.
//
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-k.ts [--minN 30] [--cepat 0]
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, simulasi, simulasiLengkap, evaluasi, FEE_DEFAULT, f1,
  type Snap, type Exit, type Fee, type Trade, type Evaluasi,
} from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const MIN_N = arg("minN", 30);
const MODALS = [40, 10];
const DAMPAKS = [false, true];          // false = slippage rata 1,5 %; true = 1,5 % + dampak harga produk-konstan
const JEDAS = [45_000, 120_000];
const JENDELA_MS = 4 * 3600e3;          // posisi maksimum dipegang 4 jam (time stop terbesar 120 mnt + ruang trailing)
const W_SNAP = 120 * 60e3;              // jendela impuls untuk token_snapshots
const W_ARC = 60 * 60e3;                // jendela impuls untuk Arc (data Arc hanya ~2 jam → 120 mnt mustahil)
const TARIKAN_MAKS = 0.75;              // > 75 % di bawah puncak = kolaps/rug, bukan "tarikan pertama"
const PAJAK_ARC = 0.02;                 // asumsi pajak beli & jual Arc bila tidak diketahui (contoh user: 2 %/2 %)

const db = bukaDb();
const KINI = (db.prepare("SELECT MAX(pada) k FROM kol_alert").get() as { k: number }).k;
const HARI = 15;
const TENGAH_SNAP = KINI - (HARI / 2) * 86400e3;

// ---------------------------------------------------------------------------------------------- tipe
type Tier = "LOW" | "MID" | "HIGH" | "?";
const tierDari = (m: number | null): Tier => (m === null || !(m > 0) ? "?" : m < 300_000 ? "LOW" : m < 1_000_000 ? "MID" : "HIGH");

interface Siap {
  sumber: "solana" | "robinhood" | "arc";
  chain: string;
  kunci: string;            // token_id / pool_id (aturan satu posisi per token)
  tsSinyal: number;
  s: Snap[];                // jalur harga mulai dari titik masuk (index 0 = masuk)
  puncak: number;           // harga puncak impuls (target = puncak × mult)
  fee: Fee;
  mcap: number | null; liq: number | null; hold: number | null;
  bersih: boolean;
  tier: Tier;
}

interface SpecExit { sl: number; targetMult: number; ts: number; trail: number }
const kunciSpec = (x: SpecExit) => `sl${x.sl}|t${x.targetMult}|ts${x.ts}|tr${x.trail}`;
const namaSpec = (x: SpecExit) => `SL${x.sl} target×${x.targetMult} tr${x.trail} ts${x.ts}`;
const GRID: SpecExit[] = [];
for (const sl of [15, 25]) for (const targetMult of [0.9, 1.0, 1.2]) for (const ts of [30, 60, 120]) GRID.push({ sl, targetMult, ts, trail: 30 });

interface ParamMasuk { impuls: number; tarikan: number; tertahan: number; menit: number }
const namaParam = (p: ParamMasuk) => `imp≥${p.impuls}× tarikan≥${p.tarikan * 100}% tertahan+${p.tertahan * 100}%/${p.menit}m`;
const PARAMS: ParamMasuk[] = [];
for (const impuls of [2, 3, 5]) for (const tarikan of [0.3, 0.4, 0.5]) for (const tertahan of [0.03, 0.05]) for (const menit of [3, 5]) PARAMS.push({ impuls, tarikan, tertahan, menit });

interface TradeK { t: Trade; sig: Siap; hit50: boolean }

// ---------------------------------------------------------------------------------------------- deteksi pola
/** Untuk tiap indeks t: puncak P di [t−W, t], dasar B = minimum sebelum P, terendah tarikan L = minimum di [P, t]. */
function sinyalPola(s: Snap[], W: number, hargaMaks?: (i: number) => number, hargaMin?: (i: number) => number)
  : Array<{ t: number; P: number; B: number; L: number; param: number }> {
  const hi = hargaMaks ?? ((i: number) => s[i]!.p), lo = hargaMin ?? ((i: number) => s[i]!.p);
  const out: Array<{ t: number; P: number; B: number; L: number; param: number }> = [];
  const dipakai = new Set<string>();
  let a = 0;
  for (let t = 2; t < s.length; t++) {
    while (s[a]!.ts < s[t]!.ts - W) a++;
    if (t - a < 3) continue;
    let P = a; for (let i = a; i <= t; i++) if (hi(i) > hi(P)) P = i;
    if (P >= t) continue;
    let B = a; for (let i = a; i <= P; i++) if (lo(i) < lo(B)) B = i;
    if (B >= P || !(lo(B) > 0)) continue;
    let L = P; for (let i = P; i <= t; i++) if (lo(i) < lo(L)) L = i;
    if (L >= t || !(lo(L) > 0)) continue;
    // jaga-jaga: puncak harus didukung ≥ 2 bacaan (bukan satu tick gila)
    let dukung = 0; for (let i = a; i <= t; i++) if (hi(i) >= hi(P) * 0.8) dukung++;
    if (dukung < 2) continue;
    const imp = hi(P) / lo(B), dd = 1 - lo(L) / hi(P);
    if (dd > TARIKAN_MAKS) continue;
    const naik = s[t]!.p / lo(L) - 1, tahanMnt = (s[t]!.ts - s[L]!.ts) / 60e3;
    for (let k = 0; k < PARAMS.length; k++) {
      const q = PARAMS[k]!;
      if (imp < q.impuls || dd < q.tarikan || naik < q.tertahan || tahanMnt < q.menit) continue;
      const kk = `${k}|${s[P]!.ts}`;                 // TARIKAN PERTAMA: satu sinyal per puncak impuls
      if (dipakai.has(kk)) continue;
      dipakai.add(kk);
      out.push({ t, P, B, L, param: k });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- muat data snapshot
interface TokenInfo { id: number; chain: string; bersihStatis: boolean }
function muatToken(chain: string): TokenInfo[] {
  const rows = db.prepare(
    `SELECT DISTINCT t.id, t.chain, t.security_json sj
       FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
      WHERE a.chain = ?`,
  ).all(chain) as Array<{ id: number; chain: string; sj: string | null }>;
  return rows.map((r) => {
    let bersih = false;
    if (r.sj) {
      try {
        const j = JSON.parse(r.sj) as { isHoneypot?: boolean | null; buyTaxPct?: number | null; sellTaxPct?: number | null };
        bersih = j.isHoneypot !== true && (j.buyTaxPct ?? 0) <= 5 && (j.sellTaxPct ?? 0) <= 5;
      } catch { bersih = false; }
    }
    return { id: r.id, chain: r.chain, bersihStatis: bersih };
  });
}

const stmtJalur = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");

/** Potong jalur mulai indeks i0 sampai i0 + JENDELA_MS. */
function potong(s: Snap[], i0: number): Snap[] {
  let j = i0; while (j < s.length && s[j]!.ts <= s[i0]!.ts + JENDELA_MS) j++;
  return s.slice(i0, j);
}

let sampelHarga: Array<{ liq: number; tier: Tier }> = [];

function siapkanSnapshot(sumber: "solana" | "robinhood", jeda: number): { per: Siap[][]; acak: Siap[][]; statistik: Record<string, number> } {
  const per: Siap[][] = PARAMS.map(() => []), acak: Siap[][] = PARAMS.map(() => []);
  const fee = FEE_DEFAULT[sumber]!;
  const st = { token: 0, tokenJalur: 0, sinyal: 0, tanpaMasuk: 0 };
  let seed = 20260917;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const tok of muatToken(sumber)) {
    st.token++;
    const s = stmtJalur.all(tok.id) as Snap[];
    if (s.length < 20) continue;
    st.tokenJalur++;
    const sig = sinyalPola(s, W_SNAP);
    for (const g of sig) {
      st.sinyal++;
      const tsSinyal = s[g.t]!.ts;
      let i0 = g.t; while (i0 < s.length && s[i0]!.ts < tsSinyal + jeda) i0++;
      if (i0 >= s.length || s.length - i0 < 3) { st.tanpaMasuk++; continue; }
      const jalur = potong(s, i0);
      if (jalur.length < 3) { st.tanpaMasuk++; continue; }
      const masuk = jalur[0]!;
      const rasio = s[g.P]!.p / (masuk.p * (1 + fee.slip));
      const bersih = tok.bersihStatis && (masuk.liq ?? 0) >= 20_000 && (masuk.hold ?? 0) >= 100;
      const tier = tierDari(masuk.mcap);
      per[g.param]!.push({ sumber, chain: sumber, kunci: `t${tok.id}`, tsSinyal: masuk.ts, s: jalur, puncak: s[g.P]!.p, fee, mcap: masuk.mcap, liq: masuk.liq, hold: masuk.hold, bersih, tier });
      if (sampelHarga.length < 200000) sampelHarga.push({ liq: masuk.liq ?? 0, tier });
      // kontrol acak: token yang sama, waktu acak, bentuk exit identik (rasio puncak/masuk disalin)
      const r = 3 + Math.floor(rnd() * Math.max(1, s.length - 8));
      if (r < s.length - 3) {
        const ja = potong(s, r);
        if (ja.length >= 3) {
          const m2 = ja[0]!;
          acak[g.param]!.push({ sumber, chain: sumber, kunci: `t${tok.id}`, tsSinyal: m2.ts, s: ja, puncak: m2.p * (1 + fee.slip) * rasio, fee, mcap: m2.mcap, liq: m2.liq, hold: m2.hold, bersih: tok.bersihStatis && (m2.liq ?? 0) >= 20_000 && (m2.hold ?? 0) >= 100, tier: tierDari(m2.mcap) });
        }
      }
    }
  }
  for (const a of per) a.sort((x, y) => x.tsSinyal - y.tsSinyal);
  for (const a of acak) a.sort((x, y) => x.tsSinyal - y.tsSinyal);
  return { per, acak, statistik: st };
}

// ---------------------------------------------------------------------------------------------- Arc
interface Ember { ts: number; buka: number; tutup: number; maks: number; min: number }
interface PoolArc { id: string; token: string; fee: number; supply: number | null; b: Ember[] }

function muatArc(): { pools: PoolArc[]; info: Record<string, number> } {
  const rows = db.prepare(
    `SELECT e.pool_id, e.ember, e.harga_buka, e.harga_tutup, e.harga_maks, e.harga_min, p.token, p.fee_ppm, p.supply
       FROM arc_pool_5m e JOIN arc_pool p ON p.id = e.pool_id
      WHERE p.token IS NOT NULL AND p.fee_ppm IS NOT NULL AND p.fee_ppm <= 30000
        AND lower(coalesce(p.simbol,'')) != 'usdc'
        AND e.harga_buka > 0 AND e.harga_tutup > 0 AND e.harga_maks > 0 AND e.harga_min > 0
      ORDER BY e.pool_id, e.ember`,
  ).all() as Array<{ pool_id: string; ember: number; harga_buka: number; harga_tutup: number; harga_maks: number; harga_min: number; token: string; fee_ppm: number; supply: number | null }>;
  const m = new Map<string, PoolArc>();
  let buang = 0;
  for (const r of rows) {
    if (r.harga_maks / r.harga_min > 50) { buang++; continue; }
    const p = m.get(r.pool_id) ?? { id: r.pool_id, token: r.token, fee: r.fee_ppm / 1e6, supply: r.supply, b: [] };
    p.b.push({ ts: r.ember, buka: r.harga_buka, tutup: r.harga_tutup, maks: r.harga_maks, min: r.harga_min });
    m.set(r.pool_id, p);
  }
  return { pools: [...m.values()], info: { pool: m.size, ember: rows.length, emberBuang: buang } };
}

/** Jalur sintetis per ember, MERUGIKAN: buka → min → maks → tutup (bila SL & TP di ember yang sama, SL menang). */
function jalurArc(b: Ember[], dari: number): Snap[] {
  const out: Snap[] = [];
  for (let j = dari; j < b.length; j++) {
    const e = b[j]!;
    if (e.ts - b[dari]!.ts > JENDELA_MS) break;
    out.push({ ts: e.ts, p: e.buka, liq: null, hold: null, mcap: null });
    out.push({ ts: e.ts + 75e3, p: e.min, liq: null, hold: null, mcap: null });
    out.push({ ts: e.ts + 150e3, p: e.maks, liq: null, hold: null, mcap: null });
    out.push({ ts: e.ts + 225e3, p: e.tutup, liq: null, hold: null, mcap: null });
  }
  return out;
}

function siapkanArc(): { per: Siap[][]; acak: Siap[][]; info: Record<string, number>; tengah: number } {
  const { pools, info } = muatArc();
  const per: Siap[][] = PARAMS.map(() => []), acak: Siap[][] = PARAMS.map(() => []);
  let seed = 424242;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let minTs = Infinity, maksTs = -Infinity, sinyal = 0, poolSinyal = 0;
  for (const p of pools) {
    for (const e of p.b) { minTs = Math.min(minTs, e.ts); maksTs = Math.max(maksTs, e.ts); }
    if (p.b.length < 4) continue;
    // "snapshot" untuk deteksi = penutupan ember (data ember baru ada saat ember tutup)
    const tutup: Snap[] = p.b.map((e) => ({ ts: e.ts + 5 * 60e3, p: e.tutup, liq: null, hold: null, mcap: null }));
    const sig = sinyalPola(tutup, W_ARC, (i) => p.b[i]!.maks, (i) => p.b[i]!.min);
    if (sig.length) poolSinyal++;
    const fee: Fee = { pct: p.fee + PAJAK_ARC, tetap: FEE_DEFAULT.arc!.tetap, slip: FEE_DEFAULT.arc!.slip };
    for (const g of sig) {
      sinyal++;
      const i1 = g.t + 1;                                   // masuk pada PEMBUKAAN ember berikutnya
      if (i1 >= p.b.length) continue;
      if (p.b[i1]!.ts - p.b[g.t]!.ts > 2 * 5 * 60e3) continue; // pool berhenti berdagang → harga masuk basi
      const jalur = jalurArc(p.b, i1);
      if (jalur.length < 3) continue;
      const masuk = jalur[0]!;
      const rasio = p.b[g.P]!.maks / (masuk.p * (1 + fee.slip));
      const mcap = p.supply && p.supply > 0 ? p.supply * masuk.p : null;
      per[g.param]!.push({ sumber: "arc", chain: "arc", kunci: p.id, tsSinyal: masuk.ts, s: jalur, puncak: p.b[g.P]!.maks, fee, mcap, liq: null, hold: null, bersih: false, tier: tierDari(mcap) });
      const r = 1 + Math.floor(rnd() * Math.max(1, p.b.length - 2));
      const ja = jalurArc(p.b, r);
      if (ja.length >= 3) acak[g.param]!.push({ sumber: "arc", chain: "arc", kunci: p.id, tsSinyal: ja[0]!.ts, s: ja, puncak: ja[0]!.p * (1 + fee.slip) * rasio, fee, mcap: p.supply && p.supply > 0 ? p.supply * ja[0]!.p : null, liq: null, hold: null, bersih: false, tier: tierDari(p.supply && p.supply > 0 ? p.supply * ja[0]!.p : null) });
    }
  }
  for (const a of per) a.sort((x, y) => x.tsSinyal - y.tsSinyal);
  for (const a of acak) a.sort((x, y) => x.tsSinyal - y.tsSinyal);
  info.poolBersinyal = poolSinyal; info.sinyal = sinyal; info.mulai = minTs; info.selesai = maksTs;
  info.menitData = Math.round((maksTs - minTs) / 60e3);
  return { per, acak, info, tengah: (minTs + maksTs) / 2 };
}

// ---------------------------------------------------------------------------------------------- simulasi
let klampTp = 0, totalTrade = 0;
/** Likuiditas DexScreener ≈ 2× cadangan sisi quote → dampak harga produk-konstan ≈ modal / cadangan. */
const LIQ_ANGGAP = 10_000;
function feeUntuk(g: Siap, modal: number, dampak: boolean): Fee {
  if (!dampak) return g.fee;
  const cadangan = ((g.liq !== null && g.liq > 0 ? g.liq : LIQ_ANGGAP)) / 2;
  return { pct: g.fee.pct, tetap: g.fee.tetap, slip: Math.min(0.10, g.fee.slip + modal / cadangan) };
}
function jalankan(sigs: Siap[], spec: SpecExit, modal: number, dampak: boolean, lengkap: boolean): TradeK[] {
  const out: TradeK[] = [];
  const sibuk = new Map<string, number>();
  for (const g of sigs) {
    const sampai = sibuk.get(g.kunci);
    if (sampai !== undefined && g.tsSinyal <= sampai) continue;     // satu posisi per token/pool pada satu waktu
    const fee = feeUntuk(g, modal, dampak);
    const hargaMasuk = g.s[0]!.p * (1 + fee.slip);
    let tp1 = (g.puncak * spec.targetMult / hargaMasuk - 1) * 100;
    if (tp1 < 5) { tp1 = 5; klampTp++; }
    const x: Exit = { sl: spec.sl, tp1, porsi: 0.5, trail: spec.trail, ts: spec.ts };
    const t = lengkap ? simulasiLengkap(g.s, 0, x, modal, fee) : simulasi(g.s, 0, x, modal, fee);
    sibuk.set(g.kunci, t.keluar);
    let hit50 = false;
    for (const q of g.s) { if (q.ts > t.keluar) break; if (q.ts > t.pada && q.p >= hargaMasuk * 1.5) { hit50 = true; break; } }
    out.push({ t, sig: g, hit50 });
    totalTrade++;
  }
  return out.sort((a, b) => a.t.pada - b.t.pada);
}

// ---------------------------------------------------------------------------------------------- pelaporan
interface Baris {
  sumber: string; semesta: string; tier: string; masuk: string; exit: string; modal: number; jeda: number; dampak: boolean;
  n: number; tokenUnik: number; menangPct: number; total: number; tanpaTerbaik: number; tanpa2: number; tanpa3: number; median: number;
  paruh1: number; paruh1n: number; paruh2: number; paruh2n: number; tetangga: number[]; hariTerbesarPct: number;
  tokenTerbesarPct: number; liqMedian: number; mcapMedian: number;
  dd: number; tanpaFee: number; dataPutusPct: number; hit50Pct: number; alasan: Record<string, number>;
  lolos: boolean; kenapa: string;
}
const baris: Baris[] = [];
const med = (a: number[]) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]! : 0);

function tambah(o: {
  sumber: string; semesta: string; tier: string; param: ParamMasuk; spec: SpecExit; modal: number; jeda: number; dampak: boolean;
  trades: TradeK[]; ulang: (x: Exit) => Trade[]; tengah: number;
}): Baris | null {
  if (o.trades.length === 0) return null;
  const tr = o.trades.map((v) => v.t);
  const xNom: Exit = { sl: o.spec.sl, tp1: 100, porsi: 0.5, trail: o.spec.trail, ts: o.spec.ts };
  const ev: Evaluasi = evaluasi(tr, o.ulang, xNom, o.tengah, MIN_N);
  const tokenUnik = new Set(o.trades.map((v) => v.sig.kunci)).size;
  const urut = tr.map((t) => t.net).sort((a, b) => b - a);
  const perToken = new Map<string, number>();
  for (const v of o.trades) perToken.set(v.sig.kunci, (perToken.get(v.sig.kunci) ?? 0) + v.t.net);
  const tokenTerbaik = Math.max(...perToken.values());
  const b: Baris = {
    sumber: o.sumber, semesta: o.semesta, tier: o.tier, masuk: namaParam(o.param), exit: namaSpec(o.spec), modal: o.modal, jeda: o.jeda / 1000, dampak: o.dampak,
    n: ev.n, tokenUnik, menangPct: +(ev.menang * 100).toFixed(1), total: +ev.total.toFixed(2), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2),
    tanpa2: +(ev.total - (urut[0] ?? 0) - (urut[1] ?? 0)).toFixed(2), tanpa3: +(ev.total - (urut[0] ?? 0) - (urut[1] ?? 0) - (urut[2] ?? 0)).toFixed(2),
    median: +ev.median.toFixed(2), paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh1n: ev.paruh1.n, paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2), paruh2n: ev.paruh2.n,
    tetangga: ev.tetangga.map((v) => +v.toFixed(1)), hariTerbesarPct: +ev.hariTerbesarPct.toFixed(1),
    tokenTerbesarPct: ev.total > 0 ? +((tokenTerbaik / ev.total) * 100).toFixed(1) : 0,
    liqMedian: +med(o.trades.map((v) => v.sig.liq ?? 0)).toFixed(0), mcapMedian: +med(o.trades.map((v) => v.sig.mcap ?? 0)).toFixed(0),
    dd: +ev.dd.toFixed(2), tanpaFee: +ev.tanpaFee.toFixed(2),
    dataPutusPct: +(((ev.alasan["data putus"] ?? 0) / ev.n) * 100).toFixed(1),
    hit50Pct: +((o.trades.filter((v) => v.hit50).length / o.trades.length) * 100).toFixed(1),
    alasan: ev.alasan, lolos: ev.lolos, kenapa: ev.kenapa,
  };
  baris.push(b);
  return b;
}

// ---------------------------------------------------------------------------------------------- mesin utama per sumber
function ujiSumber(nama: string, per: Siap[][], acak: Siap[][], tengah: number, jeda: number) {
  // kotor & bersih memakai daftar sinyal YANG SAMA → satu memo simulasi, disaring sesudahnya (hemat ±1/3 waktu)
  const grup: Array<{ sigs: Siap[][]; semesta: Array<{ nama: string; pred: (g: Siap) => boolean }> }> = [
    { sigs: per, semesta: [{ nama: "kotor", pred: () => true }, { nama: "bersih", pred: (g) => g.bersih }] },
    { sigs: acak, semesta: [{ nama: "ACAK", pred: () => true }] },
  ];
  const tiers: Array<{ nama: string; pred: (g: Siap) => boolean }> = [
    { nama: "SEMUA", pred: () => true },
    { nama: "LOW", pred: (g) => g.tier === "LOW" },
    { nama: "MID", pred: (g) => g.tier === "MID" },
    { nama: "HIGH", pred: (g) => g.tier === "HIGH" },
  ];
  for (let pi = 0; pi < PARAMS.length; pi++) {
    const param = PARAMS[pi]!;
    for (const gr of grup) {
      const sig = gr.sigs[pi]!;
      if (sig.length === 0) continue;
      for (const modal of MODALS) for (const dampak of DAMPAKS) {
        const memo = new Map<string, TradeK[]>();
        const ambil = (spec: SpecExit, lengkap: boolean): TradeK[] => {
          const k = kunciSpec(spec) + (lengkap ? "|L" : "");
          let v = memo.get(k);
          if (!v) { v = jalankan(sig, spec, modal, dampak, lengkap); memo.set(k, v); }
          return v;
        };
        for (const spec of GRID) {
          const dasar = ambil(spec, true);
          for (const sm of gr.semesta) for (const tier of tiers) {
            const pred = (g: Siap) => sm.pred(g) && tier.pred(g);
            const trades = dasar.filter((v) => pred(v.sig));
            if (trades.length < 5) continue;
            const ulang = (xx: Exit): Trade[] => {
              const s2: SpecExit = { sl: xx.sl ?? spec.sl, targetMult: +(spec.targetMult * (xx.tp1 / 100)).toFixed(4), ts: xx.ts, trail: xx.trail };
              return ambil(s2, false).filter((v) => pred(v.sig)).map((v) => v.t);
            };
            tambah({ sumber: nama, semesta: sm.nama, tier: tier.nama, param, spec, modal, jeda, dampak, trades, ulang, tengah });
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------- jalan
const t0 = Date.now();
const info: Record<string, unknown> = { kini: KINI, hari: HARI, tengahSnap: TENGAH_SNAP, minN: MIN_N, jendelaJam: JENDELA_MS / 3600e3, wSnapMenit: W_SNAP / 60e3, wArcMenit: W_ARC / 60e3 };
for (const sumber of ["solana", "robinhood"] as const) {
  for (const jeda of JEDAS) {
    const { per, acak, statistik } = siapkanSnapshot(sumber, jeda);
    info[`${sumber}_jeda${jeda / 1000}`] = { ...statistik, sinyalSiap: per.reduce((a, b) => a + b.length, 0), acak: acak.reduce((a, b) => a + b.length, 0) };
    ujiSumber(sumber, per, acak, TENGAH_SNAP, jeda);
    console.log(`[${sumber} jeda ${jeda / 1000}s] token ${statistik.token} sinyal ${statistik.sinyal} siap ${per.reduce((a, b) => a + b.length, 0)} — ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}
{
  const { per, acak, info: ia, tengah } = siapkanArc();
  info.arc = { ...ia, tengah, pajakAsumsi: PAJAK_ARC, sinyalSiap: per.reduce((a, b) => a + b.length, 0) };
  ujiSumber("arc", per, acak, tengah, 0);
  console.log(`[arc] pool ${ia.pool} ember ${ia.ember} data ${ia.menitData} mnt sinyal ${ia.sinyal} siap ${per.reduce((a, b) => a + b.length, 0)} — ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

// dampak harga (produk konstan) — masuk ke anggaran slippage
const dampak = (modal: number, likuiditasTotal: number) => {
  const cad = likuiditasTotal / 2;               // likuiditas DexScreener ≈ 2× cadangan sisi quote
  return { satuSisi: (modal / cad) * 100, bolakBalik: ((modal / cad) + (modal / cad)) * 100, cadangan: cad };
};
const liqAda = sampelHarga.filter((v) => v.liq > 0).map((v) => v.liq).sort((a, b) => a - b);
const medLiq = liqAda.length ? liqAda[Math.floor(liqAda.length / 2)]! : 0;
info.dampakHarga = {
  contohUser: { poolUsd: 10000, modal40: dampak(40, 10000), modal10: dampak(10, 10000) },
  medianLikuiditasMasuk: medLiq,
  padaMedian: medLiq > 0 ? { modal40: dampak(40, medLiq), modal10: dampak(10, medLiq) } : null,
  slippageDipakaiPct: 1.5,
};
info.klampTp = klampTp; info.totalTrade = totalTrade; info.detik = Math.round((Date.now() - t0) / 1000);

// ---------------------------------------------------------------------------------------------- ringkas & tulis
baris.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const kanonik = baris.filter((b) => b.modal === 40 && b.jeda === 45 && !b.dampak && b.semesta !== "ACAK" && b.n >= MIN_N);
const lolos = baris.filter((b) => b.lolos);
console.log(`\nbaris total ${baris.length}; n ≥ ${MIN_N}: ${baris.filter((b) => b.n >= MIN_N).length}; tanpaTerbaik > 0: ${baris.filter((b) => b.n >= MIN_N && b.tanpaTerbaik > 0).length}; LOLOS: ${lolos.length}`);
console.log(`kanonik (modal 40, jeda 45, slip rata, bukan ACAK, n ≥ ${MIN_N}): ${kanonik.length} baris`);
for (const b of kanonik.slice(0, 12)) {
  console.log(`${b.lolos ? "✅" : "—"} ${b.sumber}/${b.semesta}/${b.tier} | ${b.masuk} | ${b.exit} | n ${b.n} (tok ${b.tokenUnik}) menang ${b.menangPct}% total ${f1(b.total)} tt ${f1(b.tanpaTerbaik)} t2 ${f1(b.tanpa2)} t3 ${f1(b.tanpa3)} paruh ${f1(b.paruh1)}/${f1(b.paruh2)} tokMax ${b.tokenTerbesarPct}% liq ${b.liqMedian} hit50 ${b.hit50Pct}% putus ${b.dataPutusPct}% | ${b.kenapa}`);
}
// ringkasan per sumber × semesta × modal × dampak
const ringkasan: Array<Record<string, unknown>> = [];
for (const s of ["solana", "robinhood", "arc"]) for (const sm of ["kotor", "bersih", "ACAK"]) for (const modal of MODALS) for (const dampak of DAMPAKS) {
  const sub = baris.filter((b) => b.sumber === s && b.semesta === sm && b.modal === modal && b.dampak === dampak && b.n >= MIN_N);
  if (!sub.length) continue;
  const r = { sumber: s, semesta: sm, modal, dampak, barisN: sub.length, rataTotal: +(sub.reduce((a, b) => a + b.total, 0) / sub.length).toFixed(1), positif: sub.filter((b) => b.total > 0).length, tanpaTerbaikPositif: sub.filter((b) => b.tanpaTerbaik > 0).length, tanpa3Positif: sub.filter((b) => b.tanpa3 > 0).length, lolos: sub.filter((b) => b.lolos).length, hit50Rata: +(sub.reduce((a, b) => a + b.hit50Pct, 0) / sub.length).toFixed(1), dataPutusRata: +(sub.reduce((a, b) => a + b.dataPutusPct, 0) / sub.length).toFixed(1) };
  ringkasan.push(r);
  if (modal === 40 && !dampak) console.log(`  ${s}/${sm} modal ${modal}: ${sub.length} baris n≥${MIN_N}, rata total $${r.rataTotal}, positif ${r.positif}, tanpaTerbaik>0 ${r.tanpaTerbaikPositif}, tanpa3>0 ${r.tanpa3Positif}, LOLOS ${r.lolos}, hit50 rata ${r.hit50Rata}%, putus ${r.dataPutusRata}%`);
}
// ringkasan per tier (modal 40, slip rata, jeda 45)
const perTier: Array<Record<string, unknown>> = [];
for (const s of ["solana", "robinhood", "arc"]) for (const sm of ["kotor", "bersih", "ACAK"]) for (const tier of ["SEMUA", "LOW", "MID", "HIGH"]) {
  const sub = baris.filter((b) => b.sumber === s && b.semesta === sm && b.tier === tier && b.modal === 40 && !b.dampak && (s === "arc" || b.jeda === 45) && b.n >= MIN_N);
  if (!sub.length) continue;
  perTier.push({ sumber: s, semesta: sm, tier, barisN: sub.length, nMedian: med(sub.map((b) => b.n)), tokenMedian: med(sub.map((b) => b.tokenUnik)), menangRata: +(sub.reduce((a, b) => a + b.menangPct, 0) / sub.length).toFixed(1), rataTotal: +(sub.reduce((a, b) => a + b.total, 0) / sub.length).toFixed(1), terbaikTotal: +Math.max(...sub.map((b) => b.total)).toFixed(1), terbaikTanpaTerbaik: +Math.max(...sub.map((b) => b.tanpaTerbaik)).toFixed(1), positif: sub.filter((b) => b.total > 0).length, lolos: sub.filter((b) => b.lolos).length, hit50Rata: +(sub.reduce((a, b) => a + b.hit50Pct, 0) / sub.length).toFixed(1), dataPutusRata: +(sub.reduce((a, b) => a + b.dataPutusPct, 0) / sub.length).toFixed(1), liqMedian: med(sub.map((b) => b.liqMedian)) });
}
console.log("\nper tier (modal 40, slip rata, jeda 45):");
for (const r of perTier) console.log(`  ${r.sumber}/${r.semesta}/${r.tier}: baris ${r.barisN} nMed ${r.nMedian} tokMed ${r.tokenMedian} menang ${r.menangRata}% rataTotal $${r.rataTotal} maxTotal $${r.terbaikTotal} maxTT $${r.terbaikTanpaTerbaik} LOLOS ${r.lolos} hit50 ${r.hit50Rata}% putus ${r.dataPutusRata}% liqMed $${r.liqMedian}`);

// baris TERBAIK (tanpaTerbaik tertinggi) per sumber × semesta × kap pada irisan kanonik — untuk tabel laporan
const perTierTerbaik: Baris[] = [];
for (const s of ["solana", "robinhood", "arc"]) for (const sm of ["kotor", "bersih", "ACAK"]) for (const tier of ["SEMUA", "LOW", "MID", "HIGH"]) {
  const sub = baris.filter((b) => b.sumber === s && b.semesta === sm && b.tier === tier && b.modal === 40 && !b.dampak && (s === "arc" || b.jeda === 45) && b.n >= MIN_N);
  if (sub.length) perTierTerbaik.push(sub.reduce((a, b) => (b.tanpaTerbaik > a.tanpaTerbaik ? b : a)));
}
console.log("\nbaris terbaik per sumber/semesta/kap (modal 40, slip rata, jeda 45):");
for (const b of perTierTerbaik) console.log(`  ${b.sumber}/${b.semesta}/${b.tier} | ${b.masuk} | ${b.exit} | n ${b.n} tok ${b.tokenUnik} menang ${b.menangPct}% total ${f1(b.total)} tt ${f1(b.tanpaTerbaik)} t3 ${f1(b.tanpa3)} paruh ${f1(b.paruh1)}(${b.paruh1n})/${f1(b.paruh2)}(${b.paruh2n}) tokMax ${b.tokenTerbesarPct}% hari ${b.hariTerbesarPct}% hit50 ${b.hit50Pct}% putus ${b.dataPutusPct}% | ${b.lolos ? "LOLOS" : "GAGAL: " + b.kenapa}`);
info.perTierTerbaik = perTierTerbaik;

// FOKUS: aturan terbaik dari irisan kanonik, ditelusuri ke SEMUA dimensi lain (semesta, kap, modal, jeda, dampak harga)
const juara = kanonik[0];
if (juara) {
  const fokus = baris.filter((b) => b.sumber === juara.sumber && b.masuk === juara.masuk && b.exit === juara.exit)
    .sort((a, b) => (a.semesta < b.semesta ? -1 : 1));
  info.fokus = { aturan: { sumber: juara.sumber, masuk: juara.masuk, exit: juara.exit }, baris: fokus };
  console.log(`\nFOKUS ${juara.sumber} | ${juara.masuk} | ${juara.exit}`);
  for (const b of fokus.filter((x) => x.n >= 10)) {
    console.log(`  ${b.semesta.padEnd(6)} ${b.tier.padEnd(5)} modal ${String(b.modal).padStart(2)} jeda ${String(b.jeda).padStart(3)} dampak ${b.dampak ? "Y" : "N"} | n ${String(b.n).padStart(3)} tok ${String(b.tokenUnik).padStart(3)} menang ${String(b.menangPct).padStart(5)}% total ${f1(b.total).padStart(8)} tt ${f1(b.tanpaTerbaik).padStart(8)} t2 ${f1(b.tanpa2).padStart(8)} t3 ${f1(b.tanpa3).padStart(8)} tokMax ${String(b.tokenTerbesarPct).padStart(5)}% hari ${String(b.hariTerbesarPct).padStart(5)}% liqMed ${b.liqMedian} hit50 ${b.hit50Pct}% putus ${b.dataPutusPct}% | ${b.lolos ? "LOLOS" : b.kenapa}`);
  }
}
info.ringkasan = ringkasan; info.perTier = perTier;
info.barisTotal = baris.length; info.barisMinN = baris.filter((b) => b.n >= MIN_N).length;
info.barisTanpaTerbaikPositif = baris.filter((b) => b.n >= MIN_N && b.tanpaTerbaik > 0).length; info.barisLolos = lolos.length;

// JSON dijaga kecil: semua baris LOLOS + semua baris tanpaTerbaik > 0 (n ≥ MIN_N) + seluruh irisan kanonik tier SEMUA
// (irisan lengkap untuk aturan juara ada di info.fokus)
const simpan = baris.filter((b) => b.n >= MIN_N && (b.lolos || b.tanpaTerbaik > 0 || (b.modal === 40 && b.jeda === 45 && !b.dampak && b.tier === "SEMUA")))
  .map((b) => ({ ...b, alasan: b.n >= MIN_N && (b.lolos || b.tanpaTerbaik > 0) ? b.alasan : undefined }));
const keluar = path.join(process.cwd(), "docs", "riset", "hasil-k.json");
fs.writeFileSync(keluar, JSON.stringify({ info, kandidat: simpan, lolos }));
console.log(`\nditulis ${keluar} (${simpan.length} baris disimpan dari ${baris.length})`);
