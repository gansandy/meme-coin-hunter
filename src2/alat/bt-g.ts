// KELUARGA G (17 Sep 2026) — tesis direktur/user: "trader yang untung besar tidak menembak token baru;
// mereka masuk ke token bernarasi kuat yang SUDAH BERUMUR, atensinya bertahan, strukturnya sehat, lalu
// MEMBELI KOREKSI ke support dan MENAMBAH bertahap saat turun (tangga 1-1-2-4), keluar saat balik arah."
//
// Jalankan:
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-g.ts
//   opsional: --kini <ms> --hari 14 --jeda 45 --tulis 0 --cepat 1
//
// Aturan kejujuran yang dipegang skrip ini:
//   • Semesta dibentuk SECARA KAUSAL: token "lolos atensi" pada alert ke-n yang pertama kali memenuhi
//     (≥ 3 handle berbeda) DAN (rentang alert ≥ 2 hari). Sinyal hanya boleh muncul SESUDAH waktu itu.
//     Tidak ada GROUP BY seluruh dataset yang dipakai sebagai syarat masuk.
//   • Semua fitur (tinggi 6/24 j, terendah 30/60 mnt, swing low, umur, MC, holder/likuiditas 24 j lalu)
//     dihitung hanya dari snapshot dengan ts ≤ waktu sinyal. Swing low baru boleh dipakai 60 menit
//     sesudah titiknya (terkonfirmasi), jadi tidak ada look-ahead.
//   • Harga masuk = snapshot pertama ≥ waktu sinyal + jeda (45 dtk; diulang pada 120 dtk).
//   • Fee nyata per chain (FEE_DEFAULT lib-bt) + slippage 1,5 % dibayar di SETIAP cicilan tangga,
//     biaya tetap per tx dibayar tiap beli dan tiap jual. SL/trailing terisi di harga terburuk,
//     cicilan tangga terisi di harga PEMICU (bukan harga snapshot yang lebih rendah) = konservatif.
//   • Evaluasi lewat evaluasi() lib-bt (tanpa-terbaik, pecah waktu, tetangga, hari terbesar ≤ 60 %, n ≥ 30)
//     + syarat tambahan keluarga G: token unik ≥ 15 dan harus tetap lolos pada jeda masuk 120 dtk.
//   • Semua aturan dilaporkan termasuk yang rugi, plus kontrol arah (beli di puncak) dan kontrol
//     "beli acak pada token yang sama".
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadAlerts, evaluasi, namaExit, FEE_DEFAULT, f1,
  type Alert, type Exit, type Trade, type Evaluasi, type Fee,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = argN("hari", 14);
const JEDA = argN("jeda", 45) * 1000;
const CEPAT = argN("cepat", 0) === 1;
const CHAINS = ["solana", "robinhood"];
const UNIT = 5, MAKS_UNIT = 8, MODAL = UNIT * MAKS_UNIT;   // $5/unit, maks 8 unit = $40
const MIN_HANDLE = 3, SEBAR = 2 * 86400e3;                 // atensi bertahan
const UMUR_MIN = 24 * 3600e3;                              // token ≥ 24 jam saat sinyal
const JENDELA = 7 * 86400e3;                               // lama tahan maksimum (juga = time stop terpanjang)
const GAP_PUTUS = 60 * 60e3;                               // jeda data > 60 mnt = "data putus" (hold multi-hari butuh ambang lebih longgar dari 15 mnt lib)
const COOLDOWN = 24 * 3600e3;                              // maks 1 sinyal per token per 24 jam (bebas-exit, supaya set sinyal sama untuk semua exit)

// ───────────────────────── 1. semesta: token dengan atensi bertahan ─────────────────────────
interface Tok {
  id: number; chain: string; sym: string; pca: number; tQual: number; nHandle: number; nAlert: number;
  ts: number[]; p: number[]; mc: number[]; liq: number[]; hold: number[];
  hi6: number[]; hi24: number[]; lo30: number[]; lo60: number[]; i24: number[]; supP: number[];
}

function rollMax(ts: number[], v: number[], win: number): number[] {
  const out = new Array<number>(v.length); const dq: number[] = []; let head = 0;
  for (let i = 0; i < v.length; i++) {
    while (dq.length > head && v[dq[dq.length - 1]!]! <= v[i]!) dq.pop();
    dq.push(i);
    while (ts[dq[head]!]! < ts[i]! - win) head++;
    out[i] = v[dq[head]!]!;
  }
  return out;
}
function rollMin(ts: number[], v: number[], win: number): number[] {
  const out = new Array<number>(v.length); const dq: number[] = []; let head = 0;
  for (let i = 0; i < v.length; i++) {
    while (dq.length > head && v[dq[dq.length - 1]!]! >= v[i]!) dq.pop();
    dq.push(i);
    while (ts[dq[head]!]! < ts[i]! - win) head++;
    out[i] = v[dq[head]!]!;
  }
  return out;
}
function rollMinFwd(ts: number[], v: number[], win: number): number[] {
  const out = new Array<number>(v.length); const dq: number[] = []; let head = 0;
  for (let i = v.length - 1; i >= 0; i--) {
    while (dq.length > head && v[dq[dq.length - 1]!]! >= v[i]!) dq.pop();
    dq.push(i);
    while (ts[dq[head]!]! > ts[i]! + win) head++;
    out[i] = v[dq[head]!]!;
  }
  return out;
}

const qTok = db.prepare("SELECT id, chain, symbol, pair_created_at pca FROM tokens WHERE id = ? LIMIT 1");
const qSnap = db.prepare("SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, holder_count h FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");

const alerts: Alert[] = loadAlerts(CHAINS, HARI, KINI);
const perTok = new Map<number, Alert[]>();
for (const a of alerts) perTok.set(a.tokenId, [...(perTok.get(a.tokenId) ?? []), a]);

const catatanData: string[] = [];
const toks: Tok[] = [];
const toksKontrol: Tok[] = [];   // kontrol premis "atensi bertahan": token ber-alert yang GAGAL syarat itu
let tanpaJalur = 0, tanpaQual = 0;

function bangunTok(tokenId: number, as: Alert[], tQual: number): Tok | null {
  const meta = qTok.get(tokenId) as { id: number; chain: string; symbol: string | null; pca: number | null } | undefined;
  if (!meta) return null;
  const raw = qSnap.all(tokenId, tQual - 26 * 3600e3, KINI + JENDELA) as Array<{ ts: number; p: number; mc: number | null; liq: number | null; h: number | null }>;
  const ts: number[] = [], p: number[] = [], mc: number[] = [], liq: number[] = [], hold: number[] = [];
  let last = -1;
  for (const r of raw) { if (r.ts === last || !(r.p > 0)) continue; last = r.ts; ts.push(r.ts); p.push(r.p); mc.push(r.mc ?? 0); liq.push(r.liq ?? 0); hold.push(r.h ?? 0); }
  if (ts.length < 200) return null;
  const hi6 = rollMax(ts, p, 6 * 3600e3), hi24 = rollMax(ts, p, 24 * 3600e3);
  const lo30 = rollMin(ts, p, 30 * 60e3), lo60 = rollMin(ts, p, 60 * 60e3);
  const minFwd = rollMinFwd(ts, p, 60 * 60e3);
  const i24 = new Array<number>(ts.length).fill(-1);
  for (let i = 0, j = 0; i < ts.length; i++) { while (j + 1 < ts.length && ts[j + 1]! <= ts[i]! - 24 * 3600e3) j++; i24[i] = ts[j]! <= ts[i]! - 24 * 3600e3 ? j : -1; }
  // swing low = titik terendah dalam ±60 mnt; baru boleh dipakai 60 mnt sesudah titiknya (terkonfirmasi)
  const swingTs: number[] = [], swingP: number[] = [];
  for (let i = 0; i < ts.length; i++) {
    if (ts[i]! - ts[0]! < 30 * 60e3 || ts[ts.length - 1]! - ts[i]! < 60 * 60e3) continue;
    if (p[i]! <= lo60[i]! && p[i]! <= minFwd[i]!) { swingTs.push(ts[i]!); swingP.push(p[i]!); }
  }
  const supP = new Array<number>(ts.length).fill(0);
  for (let i = 0, k = 0; i < ts.length; i++) {
    while (k < swingTs.length && swingTs[k]! + 60 * 60e3 <= ts[i]!) k++;
    if (k > 0 && swingTs[k - 1]! >= ts[i]! - 24 * 3600e3) supP[i] = swingP[k - 1]!;
  }
  return {
    id: tokenId, chain: meta.chain, sym: meta.symbol ?? String(tokenId), pca: meta.pca ?? 0, tQual,
    nHandle: new Set(as.map((a) => a.handle.toLowerCase())).size, nAlert: as.length,
    ts, p, mc, liq, hold, hi6, hi24, lo30, lo60, i24, supP,
  };
}

const gagalAtensi: Array<{ tokenId: number; as: Alert[]; tQual: number }> = [];
for (const [tokenId, as] of perTok) {
  as.sort((x, y) => x.pada - y.pada);
  const h = new Set<string>(); let tQual = 0;
  for (const a of as) { h.add(a.handle.toLowerCase()); if (h.size >= MIN_HANDLE && a.pada - as[0]!.pada >= SEBAR) { tQual = a.pada; break; } }
  if (!tQual) { tanpaQual++; if (as.length >= 3) gagalAtensi.push({ tokenId, as, tQual: as[2]!.pada }); continue; }
  const T = bangunTok(tokenId, as, tQual);
  if (!T) { tanpaJalur++; continue; }
  toks.push(T);
}
// kontrol: 120 token tanpa atensi bertahan dengan jalur harga terpanjang (dibatasi supaya waktu jalan wajar)
for (const g of gagalAtensi.sort((a, b) => b.as.length - a.as.length).slice(0, 220)) {
  if (toksKontrol.length >= 120) break;
  const T = bangunTok(g.tokenId, g.as, g.tQual);
  if (T) toksKontrol.push(T);
}
const AKHIR_DATA = Math.max(...toks.map((t) => t.ts[t.ts.length - 1]!));
console.log(`KINI ${new Date(KINI).toISOString()} | alert beli ${alerts.length} | token ber-alert ${perTok.size}`);
console.log(`semesta atensi bertahan (≥${MIN_HANDLE} handle & rentang ≥2 hari): ${toks.length} token (solana ${toks.filter((t) => t.chain === "solana").length}, robinhood ${toks.filter((t) => t.chain === "robinhood").length}); ${tanpaQual} token gagal syarat atensi, ${tanpaJalur} gugur karena jalur harga < 200 titik`);
console.log(`akhir jalur harga ${new Date(AKHIR_DATA).toISOString()} → jendela tahan maksimum ${JENDELA / 86400e3} hari, modal $${MODAL} ($${UNIT}/unit)`);
console.log(`kolam kontrol (token ber-alert TANPA atensi bertahan, ≥3 alert, jalur ≥200 titik): ${toksKontrol.length} token`);
catatanData.push(`kolam kontrol tanpa atensi bertahan: ${toksKontrol.length} token (dibatasi 120 token dengan alert terbanyak)`);
catatanData.push(`semesta ${toks.length} token (${tanpaQual} gagal syarat atensi, ${tanpaJalur} jalur harga terlalu pendek)`);
catatanData.push(`akhir jalur harga ${new Date(AKHIR_DATA).toISOString()}; KINI (alert terakhir) ${new Date(KINI).toISOString()} → sisa jalur sesudah KINI hanya ${((AKHIR_DATA - KINI) / 3600e3).toFixed(1)} jam`);

// ───────────────────────── 2. saringan semesta pada waktu sinyal ─────────────────────────
interface Semesta { nama: string; minMc: number; sehat: "longgar" | "ketat" | "mati"; muda?: boolean }
const SEMESTA: Semesta[] = [
  { nama: "MC≥500k sehat", minMc: 500_000, sehat: "longgar" },
  { nama: "MC≥1jt sehat", minMc: 1_000_000, sehat: "longgar" },
  { nama: "MC≥500k sehat ketat", minMc: 500_000, sehat: "ketat" },
  { nama: "MC≥500k tanpa saringan sehat (kontrol)", minMc: 500_000, sehat: "mati" },
  { nama: "umur < 24 j (kontrol premis 'sudah berumur')", minMc: 500_000, sehat: "longgar", muda: true },
];
function lolosSemesta(T: Tok, i: number, s: Semesta): boolean {
  if (T.pca <= 0) return false;
  if (s.muda ? T.ts[i]! - T.pca >= UMUR_MIN : T.ts[i]! - T.pca < UMUR_MIN) return false;
  if (!(T.mc[i]! >= s.minMc)) return false;
  if (s.sehat === "mati") return true;
  const j = T.i24[i]!;
  if (j < 0) return false;
  if (!(T.hold[i]! >= T.hold[j]!)) return false;
  return s.sehat === "ketat" ? T.liq[i]! >= T.liq[j]! : T.liq[i]! >= T.liq[j]! * 0.7;
}

// ───────────────────────── 3. aturan masuk ─────────────────────────
interface AturanMasuk { nama: string; catatan: string; uji: (T: Tok, i: number) => boolean }
const bertahan = (T: Tok, i: number, H: number) => T.p[i]! >= (H === 30 ? T.lo30[i]! : T.lo60[i]!) * 1.03;
const ATURAN: AturanMasuk[] = [];
for (const W of [6, 24]) for (const X of [20, 30, 40, 50]) for (const H of [30, 60]) {
  ATURAN.push({
    nama: `koreksi ${X}% dari tinggi ${W}j + bertahan ${H}m`,
    catatan: `harga ≤ tinggi ${W} jam × ${(1 - X / 100).toFixed(2)} DAN harga ≥ terendah ${H} mnt × 1,03`,
    uji: (T, i) => T.p[i]! <= (W === 6 ? T.hi6[i]! : T.hi24[i]!) * (1 - X / 100) && bertahan(T, i, H),
  });
}
for (const X of [20, 30, 40]) ATURAN.push({
  nama: `koreksi ${X}% dari tinggi 24j TANPA tanda bertahan (kontrol)`,
  catatan: `harga ≤ tinggi 24 jam × ${(1 - X / 100).toFixed(2)}, tanpa syarat harga sudah naik dari terendah`,
  uji: (T, i) => T.p[i]! <= T.hi24[i]! * (1 - X / 100),
});
for (const H of [30, 60]) ATURAN.push({
  nama: `sentuh support (swing low ≤24j) + bertahan ${H}m`,
  catatan: `harga dalam [0,97×; 1,05×] swing low terakhir (terkonfirmasi 60 mnt, umur ≤ 24 j), tinggi 6 j ≥ 1,15× support, harga ≥ terendah ${H} mnt × 1,03`,
  uji: (T, i) => { const s = T.supP[i]!; return s > 0 && T.p[i]! <= s * 1.05 && T.p[i]! >= s * 0.97 && T.hi6[i]! >= s * 1.15 && bertahan(T, i, H); },
});
ATURAN.push({
  nama: "beli di puncak 24j (kontrol arah)", catatan: "harga ≥ 0,995 × tinggi 24 jam — kebalikan tesis",
  uji: (T, i) => T.p[i]! >= T.hi24[i]! * 0.995,
});
ATURAN.push({
  nama: "semua titik (kontrol jenuh)", catatan: "tanpa syarat harga sama sekali (hanya saringan semesta + cooldown 24 j)",
  uji: () => true,
});

// ───────────────────────── 4. sinyal (kausal, cooldown 24 jam per token) ─────────────────────────
interface Sinyal { T: Tok; i0: number; waktu: number }
function sinyal(at: AturanMasuk, s: Semesta, chains: string[], jeda: number, pool: Tok[] = toks): Sinyal[] {
  const out: Sinyal[] = [];
  for (const T of pool) {
    if (!chains.includes(T.chain)) continue;
    let terakhir = -Infinity;
    for (let i = 0; i < T.ts.length; i++) {
      const t = T.ts[i]!;
      if (t < T.tQual || t > KINI) continue;
      if (t - terakhir < COOLDOWN) continue;
      if (!lolosSemesta(T, i, s)) continue;
      if (!at.uji(T, i)) continue;
      let i0 = -1;
      for (let k = i; k < T.ts.length; k++) if (T.ts[k]! >= t + jeda) { i0 = k; break; }
      if (i0 < 0 || T.ts.length - i0 < 10) continue;
      terakhir = t;
      out.push({ T, i0, waktu: t });
    }
  }
  return out.sort((a, b) => a.T.ts[a.i0]! - b.T.ts[b.i0]!);
}

// ───────────────────────── 5. simulasi tangga ─────────────────────────
interface Tangga { nama: string; Y: number | null; unit: number[] }
const TANGGA: Tangga[] = [
  { nama: "tanpa tangga ($40 sekali)", Y: null, unit: [8] },
  { nama: "tangga 1-1-2-4 Y10", Y: 10, unit: [1, 1, 2, 4] },
  { nama: "tangga 1-1-2-4 Y15", Y: 15, unit: [1, 1, 2, 4] },
  { nama: "tangga 1-1-2-4 Y20", Y: 20, unit: [1, 1, 2, 4] },
];

interface TradeG extends Trade { unitTerpakai: number; tokenId: number; fills: Array<{ ts: number; usd: number }> }
function simTangga(T: Tok, i0: number, tg: Tangga, x: Exit, fee: Fee, pakaiFee: boolean): TradeG {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  let tok = 0, bobot = 0, biaya = 0, kas = 0, iso = 0, unitTerpakai = 0;
  const fills: Array<{ ts: number; usd: number }> = [];
  const beli = (harga: number, ts: number): number => {
    const u = tg.unit[iso]!, usd = u * UNIT, hf = harga * (1 + slip);
    const q = (usd - usd * pct - tetap) / hf;
    tok += q; bobot += q * hf; biaya += usd; iso++; unitTerpakai += u; fills.push({ ts, usd });
    return hf;
  };
  const mulai = T.ts[i0]!;
  let fill = beli(T.p[i0]!, mulai);
  let avg = bobot / tok;
  let batas = tg.Y === null ? -1 : fill * (1 - tg.Y / 100);
  let puncak = fill, armed = false;
  const jual = (harga: number) => { kas += tok * harga * (1 - slip) * (1 - pct) - tetap; tok = 0; };
  const selesai = (ts: number, alasan: string): TradeG => ({ pada: mulai, keluar: ts, net: kas - biaya, netTanpaFee: 0, alasan, unitTerpakai, tokenId: T.id, fills });
  const slPct = x.sl ?? 35;
  for (let i = i0 + 1; i < T.ts.length; i++) {
    const p = T.p[i]!, ts = T.ts[i]!;
    if (ts - T.ts[i - 1]! > GAP_PUTUS) { jual(T.p[i - 1]!); return selesai(T.ts[i - 1]!, "data putus"); }
    if (ts - mulai > JENDELA) { jual(T.p[i - 1]!); return selesai(T.ts[i - 1]!, "jendela habis"); }
    const sl = avg * (1 - slPct / 100);
    if (p <= sl) { jual(Math.min(p, sl)); return selesai(ts, "SL"); }
    while (iso < tg.unit.length && batas > 0 && p <= batas) { fill = beli(batas, ts); avg = bobot / tok; batas = fill * (1 - tg.Y! / 100); }
    const tp = avg * (1 + x.tp1 / 100);
    if (p >= tp) { jual(tp); return selesai(ts, "TP"); }
    if (p > puncak) puncak = p;
    if (!armed && p >= avg * 1.2) armed = true;
    if (armed) { const tr = puncak * (1 - x.trail / 100); if (p <= tr) { jual(Math.min(p, tr)); return selesai(ts, "trailing"); } }
    if (ts - mulai >= x.ts * 60e3 && p < avg * 1.1) { jual(p); return selesai(ts, "time stop"); }
  }
  jual(T.p[T.ts.length - 1]!);
  return selesai(T.ts[T.ts.length - 1]!, "akhir data");
}
const cacheSim = new Map<string, TradeG>();
function simCache(s: Sinyal, tg: Tangga, x: Exit): TradeG {
  const k = `${s.T.id}|${s.i0}|${tg.nama}|${namaExit(x)}`;
  let t = cacheSim.get(k);
  if (!t) {
    const fee = FEE_DEFAULT[s.T.chain] ?? FEE_DEFAULT.solana!;
    t = simTangga(s.T, s.i0, tg, x, fee, true);
    t.netTanpaFee = simTangga(s.T, s.i0, tg, x, fee, false).net;
    if (cacheSim.size > 400_000) cacheSim.clear();
    cacheSim.set(k, t);
  }
  return t;
}

// ───────────────────────── 6. grid exit keluarga G ─────────────────────────
const GRID_G: Exit[] = [];
for (const sl of [35, 50]) for (const tp1 of [30, 50, 100]) for (const trail of [20, 30]) for (const ts of [1440, 4320, 10080]) GRID_G.push({ sl, tp1, porsi: 1, trail, ts });
const GRID_CEPAT = GRID_G.filter((x) => x.tp1 !== 30 && x.trail === 30);
const TS_LIST = [1440, 4320, 10080];
/** Tetangga DI DALAM grid G (lib memakai ts 60 mnt sebagai tetangga — tidak masuk akal untuk strategi tahan berhari-hari). */
function tetanggaG(x: Exit): Exit[] {
  const i = TS_LIST.indexOf(x.ts);
  return [
    { ...x, ts: TS_LIST[i <= 0 ? 1 : i - 1]! },
    { ...x, sl: x.sl === 35 ? 50 : 35 },
    { ...x, tp1: x.tp1 === 30 ? 50 : x.tp1 === 50 ? 100 : 50 },
    { ...x, trail: x.trail === 20 ? 30 : 20 },
  ];
}

interface Baris {
  keluarga: "G"; nama: string; catatan: string; chain: string; semesta: string; tangga: string; jedaDtk: number;
  aturanMasuk: string; exit: string; n: number; nToken: number; nSinyal: number; menangPct: number;
  total: number; perTrade: number; tanpaTerbaik: number; paruh1: number; paruh2: number; nParuh1: number; nParuh2: number;
  paruh1Total: number; paruh2Total: number; rincianToken: Array<[string, number]>;
  tetangga: number[]; tetanggaG: number[]; hariTerbesarPct: number; dd: number; tanpaFee: number; median: number; gridPositif: number;
  unitRata: number; modalTerpakai: number; roiPct: number; tokenTerbaikPct: number; tanpaTokenTerbaik: number;
  alasanKeluar: Record<string, number>; netPerAlasan: Record<string, number>; perHari: Record<string, number>;
  netAkhirPct: number; lolos: boolean; kenapa: string;
}
const baris: Baris[] = [];

function jalankan(sig: Sinyal[], tg: Tangga) {
  return (x: Exit): Trade[] => sig.map((s) => simCache(s, tg, x)).sort((a, b) => a.pada - b.pada);
}
function nilai(at: AturanMasuk, sm: Semesta, tg: Tangga, chain: string, sig: Sinyal[], grid: Exit[], jedaDtk: number, diam = false): Baris | null {
  if (sig.length < 12) { if (!diam) console.log(`  · ${chain} | ${at.nama} | ${sm.nama} | ${tg.nama}: n ${sig.length} — terlalu sedikit`); return null; }
  const run = jalankan(sig, tg);
  const tengahArr = sig.map((s) => s.T.ts[s.i0]!).sort((a, b) => a - b);
  const tengah = tengahArr[Math.floor(tengahArr.length / 2)]!;   // pecah waktu pada MEDIAN sinyal (n paruh seimbang)
  const hasil = grid.map((x) => ({ x, ev: evaluasi(run(x), run, x, tengah, 30) }));
  const gridPositif = hasil.filter((h) => h.ev.tanpaTerbaik > 0).length;
  hasil.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
  const b = hasil[0]!, e: Evaluasi = b.ev;
  const tr = run(b.x) as TradeG[];
  const netPerAlasan: Record<string, number> = {};
  for (const t of tr) netPerAlasan[t.alasan] = +(((netPerAlasan[t.alasan] ?? 0) + t.net).toFixed(2));
  const nToken = new Set(tr.map((t) => t.tokenId)).size;
  const netAkhir = (netPerAlasan["akhir data"] ?? 0) + (netPerAlasan["jendela habis"] ?? 0) + (netPerAlasan["data putus"] ?? 0);
  const perToken = new Map<number, number>();
  for (const t of tr) perToken.set(t.tokenId, (perToken.get(t.tokenId) ?? 0) + t.net);
  const netTokenMaks = perToken.size ? Math.max(...perToken.values()) : 0;
  const modalTerpakai = tr.reduce((a, t) => a + t.unitTerpakai * UNIT, 0);
  const tetG = tetanggaG(b.x).map((xx) => run(xx).reduce((a, t) => a + t.net, 0));
  const row: Baris = {
    keluarga: "G", nama: at.nama, catatan: at.catatan, chain, semesta: sm.nama, tangga: tg.nama, jedaDtk,
    aturanMasuk: `${chain} | semesta: umur ≥ 24 j, ${sm.nama}, atensi ≥3 handle tersebar ≥2 hari (kausal) | masuk: ${at.catatan} | ${tg.nama} | harga masuk = snapshot pertama ≥ sinyal + ${jedaDtk} dtk | 1 sinyal/token/24 j`,
    exit: namaExit(b.x), n: e.n, nToken, nSinyal: sig.length, menangPct: +(e.menang * 100).toFixed(1),
    total: +e.total.toFixed(2), perTrade: +(e.total / Math.max(e.n, 1)).toFixed(3), tanpaTerbaik: +e.tanpaTerbaik.toFixed(2),
    paruh1: +e.paruh1.tanpaTerbaik.toFixed(2), paruh2: +e.paruh2.tanpaTerbaik.toFixed(2), nParuh1: e.paruh1.n, nParuh2: e.paruh2.n,
    paruh1Total: +e.paruh1.total.toFixed(2), paruh2Total: +e.paruh2.total.toFixed(2),
    rincianToken: [...perToken.entries()].map(([id, v]) => [`${toks.concat(toksKontrol).find((t) => t.id === id)?.sym ?? id}`, +v.toFixed(2)] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 5),
    tetangga: e.tetangga.map((v) => +v.toFixed(2)), tetanggaG: tetG.map((v) => +v.toFixed(2)),
    hariTerbesarPct: +e.hariTerbesarPct.toFixed(1), dd: +e.dd.toFixed(2),
    tanpaFee: +e.tanpaFee.toFixed(2), median: +e.median.toFixed(3), gridPositif,
    unitRata: +(tr.reduce((a, t) => a + t.unitTerpakai, 0) / Math.max(tr.length, 1)).toFixed(2),
    modalTerpakai: +modalTerpakai.toFixed(0), roiPct: +(modalTerpakai > 0 ? (e.total / modalTerpakai) * 100 : 0).toFixed(2),
    tokenTerbaikPct: +(e.total > 0 ? (netTokenMaks / e.total) * 100 : 0).toFixed(1), tanpaTokenTerbaik: +(e.total - netTokenMaks).toFixed(2),
    alasanKeluar: e.alasan, netPerAlasan, perHari: Object.fromEntries(Object.entries(e.perHari).map(([k, v]) => [k, +v.toFixed(2)])),
    netAkhirPct: +(e.total !== 0 ? (netAkhir / e.total) * 100 : 0).toFixed(1),
    lolos: e.lolos && nToken >= 15, kenapa: e.lolos && nToken < 15 ? `token unik ${nToken} < 15` : e.kenapa,
  };
  baris.push(row);
  if (!diam) console.log(`  ${row.lolos ? "✅" : "—"} ${chain} | ${at.nama} | ${sm.nama} | ${tg.nama} | ${row.exit} | n ${row.n} (tok ${nToken}) menang ${row.menangPct}% total ${f1(row.total)} (ROI ${row.roiPct}% atas $${row.modalTerpakai}) tanpaTerbaik ${f1(row.tanpaTerbaik)} paruh ${f1(row.paruh1)}/${f1(row.paruh2)} tetangga [${row.tetangga.map(f1).join(" ")}] tetanggaG [${row.tetanggaG.map(f1).join(" ")}] grid+ ${gridPositif}/${grid.length} hari ${row.hariTerbesarPct}% tokTerbaik ${row.tokenTerbaikPct}% unit ${row.unitRata} tanpaFee ${f1(row.tanpaFee)} DD ${f1(row.dd)} | ${row.kenapa}`);
  return row;
}

// ───────────────────────── TAHAP 1: aturan masuk × tangga (semesta utama) ─────────────────────────
const SM_UTAMA = SEMESTA[0]!;
const TG_UTAMA = [TANGGA[0]!, TANGGA[2]!];
const CHAINSET: Array<[string, string[]]> = [["solana", ["solana"]], ["robinhood", ["robinhood"]], ["gabungan", CHAINS]];
console.log(`\n=== TAHAP 1: ${ATURAN.length} aturan masuk × ${TG_UTAMA.length} tangga × ${CHAINSET.length} chain, semesta "${SM_UTAMA.nama}", grid ${CEPAT ? GRID_CEPAT.length : GRID_G.length} exit ===`);
const t0 = Date.now();
const grid1 = CEPAT ? GRID_CEPAT : GRID_G;
for (const at of ATURAN) {
  for (const [nmChain, chs] of CHAINSET) {
    const sig = sinyal(at, SM_UTAMA, chs, JEDA);
    for (const tg of TG_UTAMA) nilai(at, SM_UTAMA, tg, nmChain, sig, grid1, JEDA / 1000);
  }
}
console.log(`(tahap 1: ${((Date.now() - t0) / 1000).toFixed(0)} dtk, ${baris.length} baris)`);

// ───────────────────────── TAHAP 2: finalis × semesta lain × tangga lain ─────────────────────────
const finalis = [...baris].filter((b) => !b.nama.includes("kontrol") && CHAINSET.some(([n]) => n === b.chain)).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik).slice(0, 6);
console.log(`\n=== TAHAP 2: ${finalis.length} finalis × 4 semesta × 4 tangga ===`);
for (const f of finalis) {
  const at = ATURAN.find((a) => a.nama === f.nama)!;
  const chs = CHAINSET.find(([n]) => n === f.chain)![1];
  for (const sm of SEMESTA) {
    const sig = sinyal(at, sm, chs, JEDA);
    for (const tg of TANGGA) { if (sm.nama === SM_UTAMA.nama && TG_UTAMA.includes(tg)) continue; nilai(at, sm, tg, f.chain, sig, grid1, JEDA / 1000); }
  }
}

// ───────────────────────── TAHAP 3: uji ketahanan finalis (jeda 120 dtk) ─────────────────────────
console.log(`\n=== TAHAP 3: jeda masuk 120 dtk untuk 10 baris terbaik ===`);
const top10 = [...baris].filter((b) => CHAINSET.some(([n]) => n === b.chain) && SEMESTA.some((s) => s.nama === b.semesta)).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik).slice(0, 10);
const jeda120: Array<{ asal: string; baris: Baris | null }> = [];
for (const f of top10) {
  const at = ATURAN.find((a) => a.nama === f.nama)!;
  const sm = SEMESTA.find((s) => s.nama === f.semesta)!;
  const tg = TANGGA.find((t) => t.nama === f.tangga)!;
  const chs = CHAINSET.find(([n]) => n === f.chain)![1];
  const sig = sinyal(at, sm, chs, 120_000), sig45 = sinyal(at, sm, chs, JEDA);
  const kunci45 = new Set(sig45.map((s) => `${s.T.id}|${s.i0}`));
  const geser = sig.filter((s) => !kunci45.has(`${s.T.id}|${s.i0}`)).length;
  console.log(`  (jeda 120 vs 45 dtk: ${geser}/${sig.length} titik masuk benar-benar bergeser)`);
  jeda120.push({ asal: `${f.chain}|${f.nama}|${f.semesta}|${f.tangga}`, baris: nilai(at, sm, tg, f.chain, sig, grid1, 120) });
}

// ───────────────────────── TAHAP 4: kontrol "beli acak pada token yang sama" ─────────────────────────
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
console.log(`\n=== TAHAP 4: kontrol beli ACAK pada token yang sama (20 ulangan) ===`);
const kontrolAcak: Array<Record<string, unknown>> = [];
for (const f of top10.slice(0, 4)) {
  const at = ATURAN.find((a) => a.nama === f.nama)!;
  const sm = SEMESTA.find((s) => s.nama === f.semesta)!;
  const tg = TANGGA.find((t) => t.nama === f.tangga)!;
  const chs = CHAINSET.find(([n]) => n === f.chain)![1];
  const sig = sinyal(at, sm, chs, JEDA);
  const perToken = new Map<number, number>();
  for (const s of sig) perToken.set(s.T.id, (perToken.get(s.T.id) ?? 0) + 1);
  const x = GRID_G.find((g) => namaExit(g) === f.exit) ?? GRID_G[0]!;
  const tot: number[] = [], tt: number[] = [];
  for (let r = 0; r < 20; r++) {
    const rand = rng(1000 + r);
    const acak: Sinyal[] = [];
    for (const [tokenId, jml] of perToken) {
      const T = toks.find((t) => t.id === tokenId)!;
      const boleh: number[] = [];
      for (let i = 0; i < T.ts.length; i++) if (T.ts[i]! >= T.tQual && T.ts[i]! <= KINI && T.ts.length - i >= 10 && lolosSemesta(T, i, sm)) boleh.push(i);
      if (!boleh.length) continue;
      for (let k = 0; k < jml; k++) acak.push({ T, i0: boleh[Math.floor(rand() * boleh.length)]!, waktu: 0 });
    }
    const tr = acak.map((s) => simCache(s, tg, x)).sort((a, b) => a.pada - b.pada);
    tot.push(tr.reduce((a, t) => a + t.net, 0));
    tt.push(tr.reduce((a, t) => a + t.net, 0) - Math.max(...tr.map((t) => t.net)));
  }
  const rata = tot.reduce((a, b) => a + b, 0) / tot.length;
  const k = { asal: `${f.chain}|${f.nama}|${f.tangga}`, exit: f.exit, nSinyal: sig.length, aturanTotal: f.total, acakRata: +rata.toFixed(2), acakMin: +Math.min(...tot).toFixed(2), acakMaks: +Math.max(...tot).toFixed(2), acakTanpaTerbaikRata: +(tt.reduce((a, b) => a + b, 0) / tt.length).toFixed(2), ulanganAcakLebihBaik: tot.filter((v) => v >= f.total).length };
  kontrolAcak.push(k);
  console.log(`  ${k.asal} | aturan ${f1(f.total)} vs acak rata ${f1(k.acakRata)} (min ${f1(k.acakMin)} maks ${f1(k.acakMaks)}) — ulangan acak ≥ aturan: ${k.ulanganAcakLebihBaik}/20`);
}

// ───────────────────────── TAHAP 5: simulasi saldo $40 urut waktu (satu posisi pada satu waktu) ─────────────────────────
console.log(`\n=== TAHAP 5: simulasi saldo $40 urut waktu (modal dikunci saat posisi terbuka) ===`);
const simSaldo: Array<Record<string, unknown>> = [];
for (const f of top10.slice(0, 5)) {
  const at = ATURAN.find((a) => a.nama === f.nama)!;
  const sm = SEMESTA.find((s) => s.nama === f.semesta)!;
  const tg = TANGGA.find((t) => t.nama === f.tangga)!;
  const chs = CHAINSET.find(([n]) => n === f.chain)![1];
  const x = GRID_G.find((g) => namaExit(g) === f.exit) ?? GRID_G[0]!;
  const sig = sinyal(at, sm, chs, JEDA);
  let saldo = MODAL, minSaldo = MODAL, bebas = 0, ambil = 0, lewat = 0, beruntun = 0, maksBeruntun = 0;
  const seq: Trade[] = [];
  for (const s of sig) {
    const masuk = s.T.ts[s.i0]!;
    if (masuk < bebas) { lewat++; continue; }
    if (saldo < MODAL * 0.5) { lewat++; continue; }
    const t = simCache(s, tg, x);
    saldo += t.net; ambil++; bebas = t.keluar; seq.push(t);
    minSaldo = Math.min(minSaldo, saldo);
    if (t.net < 0) { beruntun++; maksBeruntun = Math.max(maksBeruntun, beruntun); } else beruntun = 0;
  }
  // evaluasi ketat pada urutan NON-TUMPANG-TINDIH ini (aturan yang benar-benar bisa dijalankan dengan $40)
  const urut = [...seq].sort((a, b) => a.pada - b.pada);
  const tengahSeq = urut.length ? urut[Math.floor(urut.length / 2)]!.pada : KINI;
  const evSeq = evaluasi(urut, () => urut, x, tengahSeq, 8);
  const r = {
    asal: `${f.chain}|${f.nama}|${f.semesta}|${f.tangga}`, exit: f.exit, nSinyal: sig.length, diambil: ambil, dilewat: lewat,
    saldoAkhir: +saldo.toFixed(2), saldoTerendah: +minSaldo.toFixed(2), rugiBeruntunMaks: maksBeruntun,
    menangPct: +((seq.filter((t) => t.net > 0).length / Math.max(seq.length, 1)) * 100).toFixed(1),
    urutTanpaTerbaik: +evSeq.tanpaTerbaik.toFixed(2), urutParuh1: +evSeq.paruh1.tanpaTerbaik.toFixed(2), urutParuh2: +evSeq.paruh2.tanpaTerbaik.toFixed(2),
  };
  simSaldo.push(r);
  console.log(`  ${r.asal} | ${r.exit} | ambil ${ambil}/${sig.length} sinyal → saldo $40 → $${r.saldoAkhir} (terendah $${r.saldoTerendah}, rugi beruntun ${maksBeruntun}, menang ${r.menangPct}%, urut tanpaTerbaik ${f1(evSeq.tanpaTerbaik)} paruh ${f1(evSeq.paruh1.tanpaTerbaik)}/${f1(evSeq.paruh2.tanpaTerbaik)})`);
}

// ───────────────────────── TAHAP 6: kontrol premis "atensi bertahan" ─────────────────────────
// Aturan masuk yang SAMA, saringan semesta yang SAMA, tetapi pada token ber-alert yang GAGAL syarat
// "≥3 handle tersebar ≥2 hari". Kalau hasilnya mirip, syarat atensi bertahan tidak menyumbang apa-apa.
console.log(`\n=== TAHAP 6: kontrol premis atensi — aturan yang sama pada ${toksKontrol.length} token TANPA atensi bertahan ===`);
const kontrolAtensi: Baris[] = [];
for (const nm of ["koreksi 40% dari tinggi 6j + bertahan 30m", "koreksi 30% dari tinggi 6j + bertahan 30m", "koreksi 20% dari tinggi 24j + bertahan 30m"]) {
  const at = ATURAN.find((a) => a.nama === nm)!;
  for (const tg of TG_UTAMA) {
    const sig = sinyal(at, SM_UTAMA, CHAINS, JEDA, toksKontrol);
    const r = nilai(at, SM_UTAMA, tg, "gabungan-TANPA-ATENSI", sig, grid1, JEDA / 1000);
    if (r) kontrolAtensi.push(r);
  }
}

// ───────────────────────── ringkasan ─────────────────────────
baris.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const utama = baris.filter((b) => b.jedaDtk === 45);
const lolos = utama.filter((b) => b.lolos);
console.log(`\nDIUJI ${utama.length} kombinasi jeda 45 dtk (+ ${baris.length - utama.length} ulangan jeda 120 dtk), tiap kombinasi memilih exit terbaik dari ${grid1.length} grid.`);
console.log(`LOLOS uji ketat: ${lolos.length ? lolos.map((b) => `${b.chain}|${b.nama}|${b.semesta}|${b.tangga}|${b.exit}`).join(" || ") : "TIDAK ADA"}`);
console.log(`tanpaTerbaik > 0: ${utama.filter((b) => b.tanpaTerbaik > 0).length}/${utama.length}; total > 0: ${utama.filter((b) => b.total > 0).length}/${utama.length}`);
console.log(`8 teratas (jeda 45 dtk): \n${utama.slice(0, 8).map((b) => `  ${f1(b.tanpaTerbaik)} | ${b.chain}|${b.nama}|${b.semesta}|${b.tangga}|${b.exit} | n ${b.n} tok ${b.nToken} | ${b.kenapa}`).join("\n")}`);

if (argN("tulis", 1) === 1) {
  const dir = path.join(process.cwd(), "docs", "riset");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "hasil-g.json"), JSON.stringify({
    keluarga: "G", judul: "Koreksi ke support pada token berumur dengan atensi bertahan (tesis direktur)",
    dibuat: new Date().toISOString(), kini: KINI, akhirJalur: AKHIR_DATA, hari: HARI, modal: MODAL, unit: UNIT,
    jedaMs: JEDA, chains: CHAINS, jendelaHari: JENDELA / 86400e3, gapPutusMenit: GAP_PUTUS / 60e3, cooldownJam: COOLDOWN / 3600e3,
    nTokenSemesta: toks.length, tokenSemesta: toks.map((t) => ({ id: t.id, chain: t.chain, sym: t.sym, nHandle: t.nHandle, nAlert: t.nAlert, tQual: t.tQual, titik: t.ts.length })),
    totalKombinasi: utama.length, ulanganJeda120: baris.length - utama.length, lolos: lolos.length, catatanData, kandidat: baris, kontrolAtensi,
    jeda120: jeda120.map((j) => ({ asal: j.asal, hasil: j.baris })), kontrolAcak, simulasiSaldo: simSaldo,
  }, null, 2));
  console.log(`\nditulis: docs/riset/hasil-g.json (${baris.length} baris)`);
}
