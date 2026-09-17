// KELUARGA J (17 Sep 2026) — kritik direktur/user: "semesta uji tercemar rug & token pajak, jadi semua aturan
// tampak rugi. Trader yang untung memilih token yang SUDAH TERSARING PASAR (halaman utama/trending DexScreener,
// bukan rug, bukan tax 99 %), lalu entry. Uji ulang di semesta BERSIH, dipisah low/mid/high cap."
//
// Jalankan:
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-j.ts
//   opsional: --jeda 45 --hari 14 --kini <ms> --tulis 0
//
// Aturan kejujuran:
//   • SEMESTA BERSIH dihitung PADA WAKTU SINYAL saja: snapshot terakhir dengan ts ≤ waktu sinyal (dan tidak lebih
//     tua dari 60 mnt), `skor_rug` baris terakhir dengan pada ≤ waktu sinyal, umur dari tokens.pair_created_at.
//     Satu-satunya nilai yang TIDAK bercap waktu adalah tokens.security_json / gmgn_json (honeypot & pajak) —
//     dicatat sebagai keterbatasan di hasil-j.md, bukan disembunyikan.
//   • Harga masuk = snapshot pertama ≥ waktu sinyal + jeda (45 dtk; setiap kandidat diulang pada 120 dtk).
//   • Fee nyata per chain + slippage 1,5 % + biaya tetap (FEE_DEFAULT lib-bt), modal $40/posisi.
//   • Evaluasi lewat evaluasi()/ujiKeluarga() lib-bt; `tengah` dipaksa = MEDIAN waktu masuk keluarga itu
//     (lewat parameter `hari`), supaya uji pecah-waktu tidak palsu untuk keluarga yang sinyalnya tidak merata.
//   • Setiap aturan dijalankan pada semesta KOTOR dan BERSIH, plus KONTROL ACAK di semesta bersih yang sama.
//   • Semua baris dilaporkan, termasuk yang rugi.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, ujiKeluarga, evaluasi, namaExit, GRID_EXIT, FEE_DEFAULT, f1,
  type TitikMasuk, type Exit, type Evaluasi,
} from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const db = bukaDb();
const KINI = argN("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = argN("hari", 14);
const DARI = KINI - HARI * 86400e3;
const JEDA = argN("jeda", 45) * 1000;
const MODAL = argN("modal", 40);
const TULIS = argN("tulis", 1) === 1;
const CHAINS = ["solana", "robinhood", "bsc", "base"];

// ── ambang semesta bersih ──────────────────────────────────────────────────────────────────────
const TAX_MAKS = 5;             // pajak beli/jual ≤ 5 %
const SKOR_RUG_MAKS = 40;       // bila ada baris skor_rug ≤ waktu sinyal
const LIQ_MIN = 50_000;         // varian ketat 100_000
const LIQ_MIN_KETAT = 100_000;
const UMUR_MIN_JAM = 1;         // varian ketat 24 jam
const UMUR_MIN_JAM_KETAT = 24;
const HOLDER_MIN = 300;
const VOL_RASIO_MIN = 2;        // vol24h ≥ 2 × likuiditas
const SEGAR_MAKS = 60 * 60e3;   // snapshot dasar tidak boleh lebih tua dari 60 mnt

const TIER = (mcap: number | null): "LOW" | "MID" | "HIGH" | null =>
  mcap == null || !(mcap > 0) ? null : mcap < 300_000 ? "LOW" : mcap <= 3_000_000 ? "MID" : "HIGH";

// ── ambang HIGIENE TOKEN (tambahan wajib direktur 17 Sep 2026) ─────────────────────────────────
interface OpsiHigiene {
  bundlerMaks: number | null;   // rasio 0–1
  top10Maks: number | null;     // persen
  sniper: boolean;              // sniperRate ≤ 20 % & sniperCount ≤ 60
  dev: boolean;                 // devTeamHoldRate ≤ 10 % & devTokenCreatedCount < 20
  otoritas: boolean;            // Solana: mint & freeze dicabut (bila datanya ada)
  wallet: boolean;              // freshWalletRate ≤ 30 % & ratTraderRate ≤ 10 %
  wash: boolean;                // isWashTrading ≠ true & vol24h ≤ 40 × likuiditas
  copycat: boolean;             // simbol kembar dengan token lebih tua & lebih besar di chain yang sama
  lp: boolean;                  // LP terkunci/dibakar (hanya bila datanya ada) — varian, bukan baku
}
const HIG_PENUH: OpsiHigiene = { bundlerMaks: 0.15, top10Maks: 30, sniper: true, dev: true, otoritas: true, wallet: true, wash: true, copycat: true, lp: false };
const HIG_MATI: OpsiHigiene = { bundlerMaks: null, top10Maks: null, sniper: false, dev: false, otoritas: false, wallet: false, wash: false, copycat: false, lp: false };

// ── metadata token (security + umur + higiene) ─────────────────────────────────────────────────
interface Tok {
  id: number; chain: string; sym: string; pca: number | null; hp: boolean | null; tax: number | null;
  bundler: number | null; top10: number | null; sniperRate: number | null; sniperCount: number | null;
  devHold: number | null; devBuat: number | null; fresh: number | null; rat: number | null;
  renMint: number | null; renFreeze: number | null; mintAuth: boolean | null; freezeAuth: boolean | null;
  lpLockPct: number | null; lpLockedOrBurned: boolean | null; burnRatio: number | null; wash: boolean | null;
  adaGmgn: boolean;
}
const tokById = new Map<number, Tok>();
const nAda: Record<string, number> = {}; // cakupan field higiene (dihitung atas alert, di bawah)
{
  const rows = db.prepare(
    `SELECT id, chain, symbol, pair_created_at pca, security_json sec, gmgn_json gm FROM tokens WHERE chain IN (${CHAINS.map(() => "?").join(",")})`,
  ).all(...CHAINS) as Array<{ id: number; chain: string; symbol: string | null; pca: number | null; sec: string | null; gm: string | null }>;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
  for (const r of rows) {
    let hp: boolean | null = null, tax: number | null = null;
    let s: Record<string, unknown> | null = null, g: Record<string, unknown> | null = null;
    if (r.sec) try { s = JSON.parse(r.sec) as Record<string, unknown>; } catch { /* json rusak = dianggap tidak ada data */ }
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
        // GMGN memberi pajak sebagai pecahan (0,05) ATAU persen; > 1 dianggap sudah persen
        if (Number.isFinite(bt) || Number.isFinite(st)) {
          const m = Math.max(Number.isFinite(bt) ? bt : 0, Number.isFinite(st) ? st : 0);
          tax = m <= 1 ? m * 100 : m;
        }
      }
    }
    // higiene: top-10 dari security (persen) atau gmgn (rasio); sisanya gmgn.
    // `creatorCreatedCount` SENGAJA TIDAK dipakai (p75 = 445, p90 = 18.943 → jelas bukan "jumlah token buatan dev");
    // yang dipakai `devTokenCreatedCount`, sama dengan src2/keputusan/skorRug.ts.
    const top10 = num(s?.top10HolderPct) ?? (num(g?.top10HolderRate) != null ? num(g?.top10HolderRate)! * 100 : null);
    tokById.set(r.id, {
      id: r.id, chain: r.chain, sym: r.symbol ?? "?", pca: r.pca, hp, tax,
      bundler: num(g?.bundlerRate), top10, sniperRate: num(g?.sniperRate), sniperCount: num(g?.sniperCount),
      devHold: num(g?.devTeamHoldRate), devBuat: num(g?.devTokenCreatedCount), fresh: num(g?.freshWalletRate), rat: num(g?.ratTraderRate),
      renMint: num(g?.renouncedMint), renFreeze: num(g?.renouncedFreeze), mintAuth: bool(s?.mintAuthority), freezeAuth: bool(s?.freezeAuthority),
      lpLockPct: num(s?.lpLockedPct), lpLockedOrBurned: bool(s?.lpLockedOrBurned), burnRatio: num(g?.burnRatio),
      wash: bool(g?.isWashTrading), adaGmgn: !!g,
    });
  }
}

// ── simbol kembar: token lain di chain yang sama, simbol sama, pair LEBIH TUA ──────────────────
const perSimbol = new Map<string, Array<{ id: number; pca: number }>>();
for (const t of tokById.values()) {
  if (!t.pca || t.sym === "?" || !t.sym) continue;
  const k = `${t.chain}|${t.sym.toLowerCase()}`;
  perSimbol.set(k, [...(perSimbol.get(k) ?? []), { id: t.id, pca: t.pca }]);
}

// ── jalur snapshot per token (sekali muat, dipakai untuk fitur & saringan) ──────────────────────
interface Jalur { ts: number[]; p: number[]; mc: (number | null)[]; liq: (number | null)[]; vol: (number | null)[]; hold: (number | null)[] }
const jalurCache = new Map<number, Jalur>();
const qJalur = db.prepare(
  "SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, vol24h_usd vol, holder_count hold FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
);
function jalur(tokenId: number): Jalur {
  let j = jalurCache.get(tokenId);
  if (j) return j;
  const rows = qJalur.all(tokenId, DARI - 2 * 86400e3, KINI) as Array<{ ts: number; p: number; mc: number | null; liq: number | null; vol: number | null; hold: number | null }>;
  j = { ts: rows.map((r) => r.ts), p: rows.map((r) => r.p), mc: rows.map((r) => r.mc), liq: rows.map((r) => r.liq), vol: rows.map((r) => r.vol), hold: rows.map((r) => r.hold) };
  jalurCache.set(tokenId, j);
  return j;
}
/** indeks snapshot terakhir dengan ts ≤ waktu (binary search); −1 bila tidak ada. */
function idxSebelum(ts: number[], waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= waktu) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}

// ── skor_rug per token (urut waktu) ────────────────────────────────────────────────────────────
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

// ── HIGIENE TOKEN pada waktu sinyal ────────────────────────────────────────────────────────────
// CATATAN KEJUJURAN: gmgn_json/security_json TIDAK bercap waktu — nilainya adalah pembacaan terakhir bot, bukan
// nilai pada waktu sinyal. Untuk ciri yang ditetapkan saat peluncuran (bundler, sniper, dev, otoritas mint/freeze)
// ini praktis tetap; untuk top-10 holder & fresh/rat wallet ia BISA bergeser. Dilaporkan sebagai keterbatasan.
const TOLAK_HIG: Record<string, number> = {};
/** prefix-maks mcap per token (untuk uji "simbol kembar dengan token yang lebih besar"). */
const prefMaxMc = new Map<number, number[]>();
function maxMcSebelum(tokenId: number, waktu: number): number | null {
  let pm = prefMaxMc.get(tokenId);
  if (!pm) {
    const j = jalur(tokenId);
    pm = new Array<number>(j.mc.length);
    let m = 0;
    for (let i = 0; i < j.mc.length; i++) { m = Math.max(m, j.mc[i] ?? 0); pm[i] = m; }
    prefMaxMc.set(tokenId, pm);
  }
  const j = jalur(tokenId);
  const i = idxSebelum(j.ts, waktu);
  return i < 0 ? null : (pm[i] ?? 0) || null;
}
function cekHigiene(t: Tok, waktu: number, mcap: number | null, liq: number | null, vol: number | null, o: OpsiHigiene): string[] {
  const gagal: string[] = [];
  if (o.bundlerMaks != null) {
    if (t.bundler == null) gagal.push("bundler tak diketahui");
    else if (t.bundler > o.bundlerMaks) gagal.push(`bundler > ${(o.bundlerMaks * 100).toFixed(0)} %`);
  }
  if (o.top10Maks != null) {
    if (t.top10 == null) gagal.push("top-10 tak diketahui");
    else if (t.top10 > o.top10Maks) gagal.push(`top-10 > ${o.top10Maks} %`);
  }
  if (o.sniper) {
    if (t.sniperRate == null && t.sniperCount == null) gagal.push("sniper tak diketahui");
    else {
      if (t.sniperRate != null && t.sniperRate > 0.20) gagal.push("sniper > 20 % supply");
      if (t.sniperCount != null && t.sniperCount > 60) gagal.push("sniper count > 60");
    }
  }
  if (o.dev) {
    if (t.devHold == null && t.devBuat == null) gagal.push("dev tak diketahui");
    else {
      if (t.devHold != null && t.devHold > 0.10) gagal.push("dev hold > 10 %");
      if (t.devBuat != null && t.devBuat >= 20) gagal.push("dev deployer serial (≥ 20 token)");
    }
  }
  if (o.otoritas && t.chain === "solana") {
    // Solana saja: renouncedMint/renouncedFreeze GMGN = 1 berarti dicabut. Di chain EVM field ini 0 untuk
    // hampir semua token (tidak berlaku), jadi menerapkannya di sana akan membuang semesta tanpa alasan.
    if (t.mintAuth === true || t.freezeAuth === true) gagal.push("mint/freeze authority aktif");
    else if (t.renMint === 0 || t.renFreeze === 0) gagal.push("mint/freeze belum dicabut");
    else if (t.renMint == null && t.mintAuth == null) gagal.push("otoritas tak diketahui");
  }
  if (o.wallet) {
    if (t.fresh == null && t.rat == null) gagal.push("wallet-tag tak diketahui");
    else {
      if (t.fresh != null && t.fresh > 0.30) gagal.push("fresh wallet > 30 %");
      if (t.rat != null && t.rat > 0.10) gagal.push("rat trader > 10 %");
    }
  }
  if (o.wash) {
    if (t.wash === true) gagal.push("wash trading (GMGN)");
    if (liq != null && vol != null && liq > 0 && vol > 40 * liq) gagal.push("turnover > 40× liq");
  }
  if (o.lp) {
    if (t.lpLockedOrBurned === true || (t.lpLockPct != null && t.lpLockPct >= 50) || (t.burnRatio != null && t.burnRatio >= 0.5)) { /* ok */ }
    else if (t.lpLockPct == null && t.lpLockedOrBurned == null) gagal.push("LP-lock tak diketahui");
    else gagal.push("LP tidak terkunci/dibakar");
  }
  if (o.copycat && t.sym !== "?" && t.pca) {
    const saudara = (perSimbol.get(`${t.chain}|${t.sym.toLowerCase()}`) ?? []).filter((x) => x.id !== t.id && x.pca < t.pca!).slice(0, 5);
    for (const s of saudara) {
      const mm = maxMcSebelum(s.id, waktu);
      if (mm != null && mcap != null && mm >= mcap) { gagal.push("simbol kembar token lebih besar"); break; }
    }
  }
  for (const g of gagal) TOLAK_HIG[g] = (TOLAK_HIG[g] ?? 0) + 1;
  return gagal;
}

// ── saringan semesta bersih pada waktu sinyal ──────────────────────────────────────────────────
interface Bersih { ok: boolean; gagal: string[]; mcap: number | null; liq: number | null; vol: number | null; hold: number | null; umurJam: number | null; tier: "LOW" | "MID" | "HIGH" | null; harga: number | null }
const TOLAK_SEBAB: Record<string, number> = {};
function cekBersih(tokenId: number, waktu: number, ketat = false): Bersih {
  const t = tokById.get(tokenId);
  const j = jalur(tokenId);
  const i = idxSebelum(j.ts, waktu);
  const kosong: Bersih = { ok: false, gagal: [], mcap: null, liq: null, vol: null, hold: null, umurJam: null, tier: null, harga: null };
  if (!t) return { ...kosong, gagal: ["token tak dikenal"] };
  if (i < 0 || waktu - j.ts[i]! > SEGAR_MAKS) return { ...kosong, gagal: ["tanpa snapshot segar"] };
  const mcap = j.mc[i] ?? null, liq = j.liq[i] ?? null, vol = j.vol[i] ?? null, hold = j.hold[i] ?? null, harga = j.p[i]!;
  const umurJam = t.pca ? (waktu - t.pca) / 3600e3 : null;
  const gagal: string[] = [];
  if (t.hp === true) gagal.push("honeypot");
  if (t.tax != null && t.tax > TAX_MAKS) gagal.push("pajak > 5 %");
  if (t.hp === null && t.tax === null) gagal.push("tanpa data keamanan");
  const sr = skorRugPada(tokenId, waktu);
  if (sr != null && sr > SKOR_RUG_MAKS) gagal.push("skor_rug > 40");
  const liqMin = ketat ? LIQ_MIN_KETAT : LIQ_MIN;
  if (liq == null) gagal.push("likuiditas tak diketahui"); else if (liq < liqMin) gagal.push(`likuiditas < ${liqMin / 1000}k`);
  const umurMin = ketat ? UMUR_MIN_JAM_KETAT : UMUR_MIN_JAM;
  if (umurJam == null) gagal.push("umur tak diketahui"); else if (umurJam < umurMin) gagal.push(`umur < ${umurMin} j`);
  if (hold == null) gagal.push("holder tak diketahui"); else if (hold < HOLDER_MIN) gagal.push("holder < 300");
  if (vol == null) gagal.push("vol24h tak diketahui"); else if (liq != null && vol < VOL_RASIO_MIN * liq) gagal.push("vol24h < 2× liq");
  for (const g of gagal) TOLAK_SEBAB[g] = (TOLAK_SEBAB[g] ?? 0) + 1;
  return { ok: gagal.length === 0, gagal, mcap, liq, vol, hold, umurJam, tier: TIER(mcap), harga };
}

// ── pemuat alert ───────────────────────────────────────────────────────────────────────────────
interface Al { id: number; pada: number; handle: string; chain: string; tokenId: number; sym: string | null }
const alerts = db.prepare(
  `SELECT a.id, a.pada, a.handle, a.chain, a.symbol sym, t.id tokenId
     FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.pada > ? AND a.pada <= ? AND a.chain IN (${CHAINS.map(() => "?").join(",")}) ORDER BY a.pada`,
).all(DARI, KINI, ...CHAINS) as Al[];

// ── mesin uji: satu keluarga, satu tier ────────────────────────────────────────────────────────
interface Baris {
  nama: string; aturan: string; semesta: string; tier: string; jeda: number; exit: string;
  n: number; nToken: number; menang: number; total: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; nP1: number; nP2: number; tetangga: number[];
  hariTerbesarPct: number; dd: number; tanpaFee: number; netPct: number; kotorPct: number;
  alasan: Record<string, number>; lolos: boolean; kenapa: string;
}
const hasil: Baris[] = [];

function medianWaktu(titik: TitikMasuk[]): number {
  const w = titik.map((t) => t.waktu).sort((a, b) => a - b);
  return w[Math.floor(w.length / 2)] ?? KINI;
}

function jalankan(nama: string, aturan: string, semesta: string, tier: string, titik: TitikMasuk[], jeda = JEDA, minN = 30, grid: Exit[] = GRID_EXIT): Baris | null {
  if (titik.length < 8) return null;
  const med = medianWaktu(titik);
  const hariSemu = Math.max(0.1, (2 * (KINI - med)) / 86400e3); // memaksa tengah = median waktu sinyal
  const r = ujiKeluarga(titik, { modal: MODAL, jeda, kini: KINI, hari: hariSemu, grid, minN })[0];
  if (!r) return null;
  const e: Evaluasi = r.ev;
  const nTok = new Set(titik.map((t) => t.tokenId)).size;
  const b: Baris = {
    nama, aturan, semesta, tier, jeda: jeda / 1000, exit: namaExit(r.exit),
    n: e.n, nToken: nTok, menang: e.menang, total: e.total, tanpaTerbaik: e.tanpaTerbaik,
    paruh1: e.paruh1.tanpaTerbaik, paruh2: e.paruh2.tanpaTerbaik, nP1: e.paruh1.n, nP2: e.paruh2.n,
    tetangga: e.tetangga, hariTerbesarPct: e.hariTerbesarPct, dd: e.dd, tanpaFee: e.tanpaFee,
    // net & kotor per posisi (% modal) — usul keluarga H: memisahkan "idenya salah arah" dari "kalah ongkos"
    netPct: e.n ? (e.total / (e.n * MODAL)) * 100 : 0,
    kotorPct: e.n ? (e.tanpaFee / (e.n * MODAL)) * 100 : 0,
    alasan: e.alasan, lolos: e.lolos, kenapa: e.kenapa,
  };
  hasil.push(b);
  return b;
}

const rk = (b: Baris | null) => b ? `${b.lolos ? "✅" : "—"} ${b.nama} [${b.semesta}/${b.tier}/j${b.jeda}] ${b.exit} | n ${b.n} (${b.nToken} tok) menang ${(b.menang * 100).toFixed(0)}% total ${f1(b.total)} tt ${f1(b.tanpaTerbaik)} net/pos ${b.netPct.toFixed(2)}% kotor/pos ${b.kotorPct.toFixed(2)}% paruh ${f1(b.paruh1)}/${f1(b.paruh2)} (${b.nP1}/${b.nP2}) tet [${b.tetangga.map(f1).join(" ")}] hari ${b.hariTerbesarPct.toFixed(0)}% | ${b.kenapa}` : "  (titik < 8)";

// ═══════════════════ 0. laporan saringan ═══════════════════
console.log(`KINI ${new Date(KINI).toISOString()} | alert beli ${alerts.length} | jeda ${JEDA / 1000} dtk | modal $${MODAL}`);
interface Sin { pada: number; tokenId: number; chain: string; handle: string; tier: string; label: string }
const sinyalKotor: Sin[] = [];
const sinyalBersih: Sin[] = [];
const sinyalKetat: Sin[] = [];
let nTanpaSnap = 0;
const tierKotor: Record<string, number> = { LOW: 0, MID: 0, HIGH: 0, "?": 0 };
// varian higiene: nama → {opsi, sinyal}
const HIG_VARIAN: Array<{ nama: string; o: OpsiHigiene }> = [
  { nama: "HIGIENIS", o: HIG_PENUH },
  { nama: "HIG-b10", o: { ...HIG_PENUH, bundlerMaks: 0.10 } },
  { nama: "HIG-t40", o: { ...HIG_PENUH, top10Maks: 40 } },
  { nama: "HIG-LP", o: { ...HIG_PENUH, lp: true } },
  // ablasi: bersih + SATU saringan saja, untuk melihat saringan mana yang membalik tanda
  { nama: "abl-bundler", o: { ...HIG_MATI, bundlerMaks: 0.15 } },
  { nama: "abl-sniper", o: { ...HIG_MATI, sniper: true } },
  { nama: "abl-top10", o: { ...HIG_MATI, top10Maks: 30 } },
  { nama: "abl-dev", o: { ...HIG_MATI, dev: true } },
  { nama: "abl-copycat", o: { ...HIG_MATI, copycat: true } },
  { nama: "abl-wash", o: { ...HIG_MATI, wash: true } },
];
const sinyalHig = new Map<string, Sin[]>(HIG_VARIAN.map((v) => [v.nama, [] as Sin[]]));
// cakupan field higiene atas alert (persen alert yang PUNYA field itu) — wajib dilaporkan
const FIELD_HIG: Array<[string, (t: Tok) => unknown]> = [
  ["bundlerRate", (t) => t.bundler], ["top10", (t) => t.top10], ["sniperRate", (t) => t.sniperRate], ["sniperCount", (t) => t.sniperCount],
  ["devTeamHoldRate", (t) => t.devHold], ["devTokenCreatedCount", (t) => t.devBuat], ["freshWalletRate", (t) => t.fresh], ["ratTraderRate", (t) => t.rat],
  ["renouncedMint(sol)", (t) => (t.chain === "solana" ? t.renMint : undefined)], ["mintAuthority(sol)", (t) => (t.chain === "solana" ? t.mintAuth : undefined)],
  ["lpLockedPct", (t) => t.lpLockPct], ["isWashTrading", (t) => t.wash],
];
for (const a of alerts) {
  const c = cekBersih(a.tokenId, a.pada, false);
  if (c.harga == null) { nTanpaSnap++; continue; }
  const tier = c.tier ?? "?";
  tierKotor[tier] = (tierKotor[tier] ?? 0) + 1;
  const s: Sin = { pada: a.pada, tokenId: a.tokenId, chain: a.chain, handle: a.handle.toLowerCase(), tier, label: a.sym ?? "" };
  sinyalKotor.push(s);
  const t = tokById.get(a.tokenId);
  if (t) for (const [nama, f] of FIELD_HIG) { if (f(t) != null) nAda[nama] = (nAda[nama] ?? 0) + 1; }
  if (c.ok) {
    sinyalBersih.push(s);
    const k = cekBersih(a.tokenId, a.pada, true);
    if (k.ok) sinyalKetat.push(s);
    if (t) for (const v of HIG_VARIAN) {
      if (cekHigiene(t, a.pada, c.mcap, c.liq, c.vol, v.o).length === 0) sinyalHig.get(v.nama)!.push(s);
    }
  }
}
const pct = (a: number, b: number) => b ? ((a / b) * 100).toFixed(1) + " %" : "-";
console.log(`\n### SARINGAN SEMESTA BERSIH (dihitung pada waktu alert)`);
console.log(`alert dengan snapshot ≤ alert & segar ≤ 60 mnt: ${sinyalKotor.length}/${alerts.length} (${pct(sinyalKotor.length, alerts.length)}); tanpa snapshot segar ${nTanpaSnap}`);
console.log(`LOLOS saringan bersih (liq ≥ 50k, umur ≥ 1 j): ${sinyalBersih.length}/${alerts.length} (${pct(sinyalBersih.length, alerts.length)}) — dari yang punya snapshot: ${pct(sinyalBersih.length, sinyalKotor.length)}`);
console.log(`LOLOS saringan KETAT (liq ≥ 100k, umur ≥ 24 j): ${sinyalKetat.length}/${alerts.length} (${pct(sinyalKetat.length, alerts.length)})`);
console.log(`sebab tolak (boleh lebih dari satu per alert):`, Object.entries(TOLAK_SEBAB).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · "));
const tierBersih: Record<string, number> = { LOW: 0, MID: 0, HIGH: 0, "?": 0 };
for (const s of sinyalBersih) tierBersih[s.tier] = (tierBersih[s.tier] ?? 0) + 1;
console.log(`tier KOTOR  LOW ${tierKotor.LOW} MID ${tierKotor.MID} HIGH ${tierKotor.HIGH} ?${tierKotor["?"]}`);
console.log(`tier BERSIH LOW ${tierBersih.LOW} MID ${tierBersih.MID} HIGH ${tierBersih.HIGH} ?${tierBersih["?"]}`);

console.log(`\n### HIGIENE TOKEN (tambahan direktur) — cakupan field atas ${sinyalKotor.length} alert bersnapshot`);
for (const [nama] of FIELD_HIG) console.log(`  ${nama.padEnd(22)} ada pada ${String(nAda[nama] ?? 0).padStart(5)} alert (${pct(nAda[nama] ?? 0, sinyalKotor.length)})`);
console.log(`sebab tolak higiene (atas ${sinyalBersih.length} alert BERSIH × ${HIG_VARIAN.length} varian):`, Object.entries(TOLAK_HIG).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · "));
const tierHig: Record<string, Record<string, number>> = {};
for (const v of HIG_VARIAN) {
  const ss = sinyalHig.get(v.nama)!;
  const th: Record<string, number> = { LOW: 0, MID: 0, HIGH: 0, "?": 0 };
  for (const s of ss) th[s.tier] = (th[s.tier] ?? 0) + 1;
  tierHig[v.nama] = th;
  console.log(`  ${v.nama.padEnd(12)} ${String(ss.length).padStart(5)}/${sinyalBersih.length} bersih (${pct(ss.length, sinyalBersih.length)}) = ${pct(ss.length, alerts.length)} dari semua alert | LOW ${th.LOW} MID ${th.MID} HIGH ${th.HIGH}`);
}

const TIERS = ["SEMUA", "LOW", "MID", "HIGH"] as const;
const keTitik = (ss: Sin[]): TitikMasuk[] => ss.map((s) => ({ chain: s.chain, tokenId: s.tokenId, waktu: s.pada, label: s.label }));
const perTier = (ss: Sin[], t: string) => t === "SEMUA" ? ss : ss.filter((s) => s.tier === t);
/** saring daftar sinyal apa pun dengan saringan higiene (dipakai J2/J3/J5 & kontrol acak). */
function saringHig(ss: Sin[], o: OpsiHigiene): Sin[] {
  return ss.filter((s) => {
    const t = tokById.get(s.tokenId);
    if (!t) return false;
    const c = cekBersih(s.tokenId, s.pada);
    return cekHigiene(t, s.pada, c.mcap, c.liq, c.vol, o).length === 0;
  });
}

// ═══════════════════ J1. ikut alert KOL — semua, kotor vs bersih, per tier ═══════════════════
console.log(`\n### J1 — ikut SEMUA alert beli KOL (kotor vs bersih, per tier)`);
for (const t of TIERS) {
  console.log(rk(jalankan("J1 semua alert KOL", "masuk pada tiap alert beli copyfomo", "KOTOR", t, keTitik(perTier(sinyalKotor, t)))));
  console.log(rk(jalankan("J1 semua alert KOL", "masuk pada tiap alert beli copyfomo di semesta bersih", "BERSIH", t, keTitik(perTier(sinyalBersih, t)))));
}
console.log(`\n### J1k — semesta KETAT (liq ≥ 100k, umur ≥ 24 j)`);
for (const t of TIERS) console.log(rk(jalankan("J1k semua alert KOL", "alert beli, semesta ketat", "KETAT", t, keTitik(perTier(sinyalKetat, t)))));

console.log(`\n### J1h — semesta BERSIH + HIGIENE (bundler/sniper/top-10/dev/otoritas/wallet/wash/copycat)`);
for (const v of HIG_VARIAN) {
  const ss = sinyalHig.get(v.nama)!;
  const tiers = v.nama.startsWith("abl-") ? (["SEMUA", "MID", "HIGH"] as const) : TIERS;
  for (const t of tiers) console.log(rk(jalankan("J1h semua alert KOL", `alert beli, semesta bersih + ${v.nama}`, v.nama, t, keTitik(perTier(ss, t)))));
}

// ═══════════════════ J2. per handle (≥ 20 alert di semesta bersih) ═══════════════════
console.log(`\n### J2 — per handle (≥ 20 alert bersih), per tier`);
const perHandle = new Map<string, Sin[]>();
for (const s of sinyalBersih) { const k = `${s.chain} @${s.handle}`; perHandle.set(k, [...(perHandle.get(k) ?? []), s]); }
const perHandleHig = new Map<string, Sin[]>();
for (const s of sinyalHig.get("HIGIENIS")!) { const k = `${s.chain} @${s.handle}`; perHandleHig.set(k, [...(perHandleHig.get(k) ?? []), s]); }
const barisJ2: Baris[] = [];
for (const [nama, ss] of perHandle) {
  if (ss.length < 20) continue;
  for (const t of TIERS) {
    const sub = perTier(ss, t);
    if (sub.length < 20) continue;
    const b = jalankan(`J2 ${nama}`, `alert beli ${nama} di semesta bersih`, "BERSIH", t, keTitik(sub), JEDA, 20);
    if (b) barisJ2.push(b);
  }
}
for (const [nama, ss] of perHandleHig) {
  if (ss.length < 20) continue;
  const b = jalankan(`J2 ${nama}`, `alert beli ${nama} di semesta bersih + higiene`, "HIGIENIS", "SEMUA", keTitik(ss), JEDA, 20);
  if (b) barisJ2.push(b);
}
barisJ2.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
for (const b of barisJ2.slice(0, 20)) console.log(rk(b));
console.log(`  (J2: ${barisJ2.length} sel diuji, ${barisJ2.filter((b) => b.lolos).length} lolos, ${barisJ2.filter((b) => b.tanpaTerbaik > 0).length} tanpaTerbaik > 0)`);
// pembanding kotor untuk handle yang sama
const barisJ2k: Baris[] = [];
for (const [nama] of perHandle) {
  const ss = sinyalKotor.filter((s) => `${s.chain} @${s.handle}` === nama);
  if (ss.length < 20) continue;
  const b = jalankan(`J2 ${nama}`, `alert beli ${nama} (semesta kotor)`, "KOTOR", "SEMUA", keTitik(ss), JEDA, 20);
  if (b) barisJ2k.push(b);
}

// ═══════════════════ fitur jalur untuk keluarga struktur (kapitulasi & koreksi) ═════════════════
/** tinggi bergulir `win` ms sampai indeks i (inklusif), dihitung sekali per token. */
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

// token yang pernah punya alert bersih = kandidat semesta struktur
const tokBersih = new Map<number, { chain: string; sejak: number; sym: string }>();
for (const s of sinyalBersih) { const e = tokBersih.get(s.tokenId); if (!e || s.pada < e.sejak) tokBersih.set(s.tokenId, { chain: s.chain, sejak: s.pada, sym: s.label }); }
console.log(`\ntoken dengan ≥ 1 alert bersih: ${tokBersih.size}`);

/** sinyal struktur: rasio harga terhadap tinggi 6 j ≤ ambang, DAN bertahan (≥ terendah 30 mnt × 1,03). */
function sinyalStruktur(ambangRasio: number, pakaiBertahan: boolean, cooldownMs = 6 * 3600e3, wajibBersih = true): Sin[] {
  const out: Sin[] = [];
  for (const [tokenId, meta] of tokBersih) {
    const j = jalur(tokenId);
    if (j.ts.length < 20) continue;
    const hi6 = rollMax(j.ts, j.p, 6 * 3600e3);
    const lo30 = rollMin(j.ts, j.p, 30 * 60e3);
    let terakhir = 0;
    for (let i = 0; i < j.ts.length; i++) {
      const ts = j.ts[i]!;
      if (ts < meta.sejak || ts <= DARI || ts > KINI) continue;        // kausal: hanya sesudah token masuk semesta
      if (ts - terakhir < cooldownMs) continue;
      if (!(hi6[i]! > 0) || j.p[i]! > ambangRasio * hi6[i]!) continue;
      if (pakaiBertahan && !(j.p[i]! >= lo30[i]! * 1.03)) continue;
      const c = wajibBersih ? cekBersih(tokenId, ts) : cekBersih(tokenId, ts);
      if (wajibBersih && !c.ok) continue;
      terakhir = ts;
      out.push({ pada: ts, tokenId, chain: meta.chain, handle: "-", tier: c.tier ?? "?", label: meta.sym });
    }
  }
  return out.sort((a, b) => a.pada - b.pada);
}

// ═══════════════════ J3. kapitulasi (harga ≤ 0,6 × tinggi 6 j + bertahan) ═══════════════════
console.log(`\n### J3 — kapitulasi: harga ≤ 0,60 × tinggi 6 j & ≥ terendah 30 mnt × 1,03 (token bersih)`);
const sKap = sinyalStruktur(0.6, true);
console.log(`  sinyal ${sKap.length} (LOW ${sKap.filter((s) => s.tier === "LOW").length} MID ${sKap.filter((s) => s.tier === "MID").length} HIGH ${sKap.filter((s) => s.tier === "HIGH").length})`);
for (const t of TIERS) console.log(rk(jalankan("J3 kapitulasi 0,60×hi6", "harga ≤ 0,60 × tinggi 6 j & ≥ terendah 30 mnt × 1,03; token pernah alert & bersih saat sinyal", "BERSIH", t, keTitik(perTier(sKap, t)))));
const sKapHig = saringHig(sKap, HIG_PENUH);
console.log(`  + higiene: ${sKapHig.length}/${sKap.length} (${pct(sKapHig.length, sKap.length)})`);
for (const t of TIERS) console.log(rk(jalankan("J3 kapitulasi 0,60×hi6", "kapitulasi pada token bersih + higiene", "HIGIENIS", t, keTitik(perTier(sKapHig, t)))));

// ═══════════════════ J4. koreksi 20/30 % pada token atensi bertahan ═══════════════════
console.log(`\n### J4 — koreksi dangkal 20 %/30 % dari tinggi 6 j (token bersih, atensi bertahan)`);
// atensi bertahan: ≥ 3 handle berbeda DAN rentang alert ≥ 2 hari (kausal — waktu syarat terpenuhi)
const atensiSejak = new Map<number, number>();
{
  const per = new Map<number, Al[]>();
  for (const a of alerts) per.set(a.tokenId, [...(per.get(a.tokenId) ?? []), a]);
  for (const [tokenId, aa] of per) {
    const hs = new Set<string>(); let pertama = aa[0]!.pada;
    for (const a of aa) {
      hs.add(a.handle.toLowerCase());
      if (hs.size >= 3 && a.pada - pertama >= 2 * 86400e3) { atensiSejak.set(tokenId, a.pada); break; }
    }
  }
}
console.log(`  token dengan atensi bertahan: ${atensiSejak.size}`);
for (const amb of [0.8, 0.7]) {
  const semua = sinyalStruktur(amb, true).filter((s) => { const a = atensiSejak.get(s.tokenId); return a != null && s.pada >= a; });
  console.log(`  koreksi ${Math.round((1 - amb) * 100)} %: sinyal ${semua.length}`);
  for (const t of TIERS) console.log(rk(jalankan(`J4 koreksi ${Math.round((1 - amb) * 100)} % + atensi`, `harga ≤ ${amb} × tinggi 6 j & bertahan, token bersih dengan atensi bertahan (≥ 3 handle, rentang ≥ 2 hari)`, "BERSIH", t, keTitik(perTier(semua, t)))));
}

// ═══════════════════ J5. tape wallet pada token bersih ═══════════════════
console.log(`\n### J5 — beli tape wallet (wb Solana / rh Robinhood) pada token bersih`);
const addrKeTok = new Map<string, number>();
for (const [id, t] of tokById) addrKeTok.set(`${t.chain}|`, 0); // placeholder supaya tipe jelas
{
  const rows = db.prepare(`SELECT id, chain, lower(address) a FROM tokens WHERE chain IN ('solana','robinhood')`).all() as Array<{ id: number; chain: string; a: string }>;
  addrKeTok.clear();
  for (const r of rows) addrKeTok.set(`${r.chain}|${r.a}`, r.id);
}
function tapeSinyal(tabel: "wb" | "rh", cooldownMs = 60 * 60e3): { bersih: Sin[]; kotor: Sin[] } {
  const rows = tabel === "wb"
    ? db.prepare("SELECT ts_ms ts, lower(token_address) a, token_symbol sym FROM wb_tape WHERE side='BUY' AND ts_ms > ? AND ts_ms <= ? ORDER BY ts_ms").all(DARI, KINI) as Array<{ ts: number; a: string; sym: string | null }>
    : db.prepare("SELECT ts_ms ts, lower(token) a, symbol sym FROM rh_tape WHERE side='buy' AND is_stock=0 AND ts_ms > ? AND ts_ms <= ? ORDER BY ts_ms").all(DARI, KINI) as Array<{ ts: number; a: string; sym: string | null }>;
  const chain = tabel === "wb" ? "solana" : "robinhood";
  const terakhir = new Map<number, number>();
  const bersih: Sin[] = [], kotor: Sin[] = [];
  for (const r of rows) {
    const tokenId = addrKeTok.get(`${chain}|${r.a}`);
    if (!tokenId) continue;
    const t0 = terakhir.get(tokenId) ?? 0;
    if (r.ts - t0 < cooldownMs) continue;
    terakhir.set(tokenId, r.ts);
    const c = cekBersih(tokenId, r.ts);
    if (c.harga == null) continue;
    const s: Sin = { pada: r.ts, tokenId, chain, handle: "-", tier: c.tier ?? "?", label: r.sym ?? "" };
    kotor.push(s);
    if (c.ok) bersih.push(s);
  }
  return { bersih, kotor };
}
for (const tab of ["wb", "rh"] as const) {
  const { bersih, kotor } = tapeSinyal(tab);
  console.log(`  ${tab}: sinyal kotor ${kotor.length} → bersih ${bersih.length} (${pct(bersih.length, kotor.length)})`);
  console.log(rk(jalankan(`J5 tape ${tab}`, `beli tape ${tab} (maks 1 sinyal/token/60 mnt)`, "KOTOR", "SEMUA", keTitik(kotor))));
  for (const t of TIERS) console.log(rk(jalankan(`J5 tape ${tab}`, `beli tape ${tab} pada token bersih (maks 1 sinyal/token/60 mnt)`, "BERSIH", t, keTitik(perTier(bersih, t)))));
  const hig = saringHig(bersih, HIG_PENUH);
  console.log(`  ${tab} + higiene: ${hig.length}/${bersih.length} (${pct(hig.length, bersih.length)})`);
  for (const t of TIERS) console.log(rk(jalankan(`J5 tape ${tab}`, `beli tape ${tab} pada token bersih + higiene`, "HIGIENIS", t, keTitik(perTier(hig, t)))));
}

// ═══════════════════ K. kontrol negatif: beli acak dalam semesta bersih yang sama ═══════════════
console.log(`\n### K — kontrol acak di semesta bersih (waktu acak pada token & tier yang sama)`);
let seed = 20260917;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
function acakDalamBersih(contoh: Sin[], ulang = 5, hig: OpsiHigiene | null = null): { rata: number; min: number; maks: number; menang: number; n: number } {
  const totals: number[] = []; let nTot = 0, kalah = 0;
  for (let u = 0; u < ulang; u++) {
    const titik: TitikMasuk[] = [];
    for (const s of contoh) {
      const j = jalur(s.tokenId);
      if (j.ts.length < 10) continue;
      // acak dalam rentang jalur token yang sama, harus lolos saringan bersih (+higiene) & tier sama
      for (let coba = 0; coba < 12; coba++) {
        const i = Math.floor(rnd() * j.ts.length);
        const ts = j.ts[i]!;
        if (ts <= DARI || ts > KINI) continue;
        const c = cekBersih(s.tokenId, ts);
        if (!c.ok || (c.tier ?? "?") !== s.tier) continue;
        if (hig) { const t = tokById.get(s.tokenId); if (!t || cekHigiene(t, ts, c.mcap, c.liq, c.vol, hig).length) continue; }
        titik.push({ chain: s.chain, tokenId: s.tokenId, waktu: ts });
        break;
      }
    }
    if (titik.length < 10) continue;
    titik.sort((a, b) => a.waktu - b.waktu);
    const med = medianWaktu(titik);
    const r = ujiKeluarga(titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: Math.max(0.1, (2 * (KINI - med)) / 86400e3), minN: 10 })[0];
    if (!r) continue;
    totals.push(r.ev.total); nTot += r.ev.n; if (r.ev.total <= 0) kalah++;
  }
  if (!totals.length) return { rata: 0, min: 0, maks: 0, menang: 0, n: 0 };
  return { rata: totals.reduce((a, b) => a + b, 0) / totals.length, min: Math.min(...totals), maks: Math.max(...totals), menang: totals.length - kalah, n: Math.round(nTot / totals.length) };
}
const kontrol: Record<string, { rata: number; min: number; maks: number; menang: number; n: number }> = {};
for (const t of TIERS) {
  const sub = perTier(sinyalBersih, t);
  if (sub.length < 30) continue;
  const c = acakDalamBersih(sub.length > 600 ? sub.filter((_, i) => i % Math.ceil(sub.length / 600) === 0) : sub);
  kontrol[`alertKOL-${t}`] = c;
  console.log(`  acak vs J1 BERSIH ${t}: rata ${f1(c.rata)} (min ${f1(c.min)} maks ${f1(c.maks)}) atas n≈${c.n} × 5 ulangan`);
}
{
  const c = acakDalamBersih(sKap);
  kontrol["kapitulasi"] = c;
  console.log(`  acak vs J3 kapitulasi: rata ${f1(c.rata)} (min ${f1(c.min)} maks ${f1(c.maks)}) atas n≈${c.n}`);
}
for (const t of TIERS) {
  const sub = perTier(sinyalHig.get("HIGIENIS")!, t);
  if (sub.length < 30) continue;
  const c = acakDalamBersih(sub.length > 600 ? sub.filter((_, i) => i % Math.ceil(sub.length / 600) === 0) : sub, 5, HIG_PENUH);
  kontrol[`higienis-${t}`] = c;
  console.log(`  acak vs J1h HIGIENIS ${t}: rata ${f1(c.rata)} (min ${f1(c.min)} maks ${f1(c.maks)}) atas n≈${c.n}`);
}

// ═══════════════════ ketahanan latensi 120 dtk untuk baris yang tanpaTerbaik > 0 ═════════════════
console.log(`\n### Ketahanan jeda 120 dtk (hanya baris dengan tanpaTerbaik > 0 pada jeda ${JEDA / 1000} dtk)`);
const kandidat = hasil.filter((b) => b.tanpaTerbaik > 0 && b.semesta !== "KOTOR").slice();
kandidat.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const ulangTitik = new Map<string, TitikMasuk[]>();
ulangTitik.set("J1 semua alert KOL|BERSIH|SEMUA", keTitik(sinyalBersih));
for (const t of ["LOW", "MID", "HIGH"]) ulangTitik.set(`J1 semua alert KOL|BERSIH|${t}`, keTitik(perTier(sinyalBersih, t)));
for (const t of TIERS) ulangTitik.set(`J1k semua alert KOL|KETAT|${t}`, keTitik(perTier(sinyalKetat, t)));
for (const t of TIERS) ulangTitik.set(`J3 kapitulasi 0,60×hi6|BERSIH|${t}`, keTitik(perTier(sKap, t)));
for (const t of TIERS) ulangTitik.set(`J3 kapitulasi 0,60×hi6|HIGIENIS|${t}`, keTitik(perTier(sKapHig, t)));
for (const v of HIG_VARIAN) for (const t of TIERS) ulangTitik.set(`J1h semua alert KOL|${v.nama}|${t}`, keTitik(perTier(sinyalHig.get(v.nama)!, t)));
for (const [nama, ss] of perHandle) for (const t of TIERS) { const sub = perTier(ss, t); if (sub.length >= 20) ulangTitik.set(`J2 ${nama}|BERSIH|${t}`, keTitik(sub)); }
for (const [nama, ss] of perHandleHig) if (ss.length >= 20) ulangTitik.set(`J2 ${nama}|HIGIENIS|SEMUA`, keTitik(ss));
let n120 = 0;
for (const b of kandidat.slice(0, 30)) {
  const key = `${b.nama}|${b.semesta}|${b.tier}`;
  const titik = ulangTitik.get(key);
  if (!titik) continue;
  const r = jalankan(b.nama, b.aturan, b.semesta, b.tier, titik, 120_000, b.n >= 30 ? 30 : 20);
  if (r) { console.log(rk(r)); n120++; }
}
console.log(`  (${n120} baris diulang pada 120 dtk)`);

// ═══════════════════ keluaran ═══════════════════
const lolos = hasil.filter((b) => b.lolos);
console.log(`\n=== TOTAL ${hasil.length} baris diuji, ${lolos.length} lolos ===`);
for (const b of lolos) console.log(rk(b));

if (TULIS) {
  const dir = path.join(process.cwd(), "docs", "riset");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "hasil-j.json"), JSON.stringify({
    kini: KINI, hari: HARI, modal: MODAL, jedaDtk: JEDA / 1000,
    saringan: {
      alertBeli: alerts.length, denganSnapshot: sinyalKotor.length, bersih: sinyalBersih.length, ketat: sinyalKetat.length,
      pctBersihDariSemua: alerts.length ? (sinyalBersih.length / alerts.length) * 100 : 0,
      pctBersihDariBersnapshot: sinyalKotor.length ? (sinyalBersih.length / sinyalKotor.length) * 100 : 0,
      sebabTolak: TOLAK_SEBAB, tierKotor, tierBersih,
      higiene: {
        cakupanField: nAda, cakupanDari: sinyalKotor.length, sebabTolak: TOLAK_HIG, tier: tierHig,
        jumlah: Object.fromEntries(HIG_VARIAN.map((v) => [v.nama, sinyalHig.get(v.nama)!.length])),
        pctDariAlert: Object.fromEntries(HIG_VARIAN.map((v) => [v.nama, alerts.length ? (sinyalHig.get(v.nama)!.length / alerts.length) * 100 : 0])),
      },
    },
    kontrolAcak: kontrol,
    baris: hasil,
  }, null, 1));
  console.log(`\nditulis: docs/riset/hasil-j.json (${hasil.length} baris)`);
}
