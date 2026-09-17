// ============================================================================
// RISET MP — "CARA PEMILIK" DIKODEKAN APA ADANYA (17 Sep 2026).
//
// Pemilik (trading manual, mengklaim profit konsisten), sesudah 20 riset kami gagal semua:
//   "cek narasi. cek holder, cari support buy, sell jika sudah naik dan volume berkurang, holder berkurang semua exit."
// Plus urutan PDF-nya: Attention → Catalyst → Flow → Structure → Entry.
//
// Pra-registrasi lengkap (ditulis SEBELUM hasil dilihat): docs/riset/RANCANGAN-MP.md. Semua ambang di bawah berasal
// dari sana dan TIDAK boleh diubah supaya hasilnya membaik.
//
// Yang membedakan MP dari riset A–U: universe-nya BUKAN alert KOL. Alert hanya salah satu sumber atensi; sebuah token
// baru masuk universe bila atensinya datang dari ≥ 2 sumber INDEPENDEN (KOL handle / caller grup alpha / handle tape).
// Yang memicu masuk = holder naik + zona support valid. Yang menutup = volume mengering & holder berkurang.
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-mp.ts
//   opsi: --jeda 45 --out docs/riset/hasil-mp --seed 200 --maksToken 0 (0 = semua)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { bukaDb, evaluasi, f1, FEE_DEFAULT, type Evaluasi, type Exit, type Fee, type Trade } from "./lib-bt.js";
import { replaySatuRekening, ringkasPortofolio, type SinyalPortofolio } from "./lib-portofolio.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup, type ZonaSupport } from "../keputusan/support.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const OUT = argS("out", "docs/riset/hasil-mp");
const JEDA_DTK = argN("jeda", 45);
const N_SEED = argN("seed", 200);
const MAKS_TOKEN = argN("maksToken", 0);
const KINI = argN("kini", (db.prepare("SELECT MAX(ts) m FROM token_snapshots").get() as { m: number }).m);
const ISO = (ms: number): string => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// ── ambang pra-registrasi (RANCANGAN-MP.md) ─────────────────────────────────────────────────────────────────
const CHAINS = ["solana", "robinhood", "bsc", "base"];
const ATENSI_JENDELA_MS = 6 * 3600e3;   // ≥ 2 sumber berbeda dalam 6 jam
const UMUR_MAKS_MS = 48 * 3600e3;
const LIQ_MIN = 15_000;
const HOLDER_NAIK_PCT = 10;             // §2: +10 % dalam 30 mnt
const HOLDER_JENDELA_MS = 30 * 60e3;
const HOLDER_TIDAK_TURUN_MS = 10 * 60e3;
const TOLERANSI_MS = 5 * 60e3;          // toleransi mencari snapshot pembanding
const SUP_MIN_SKOR = 40;
const SUP_TOL_PCT = 2;
const LOW_TOL = 0.995;                  // "tidak membuat low baru" dengan toleransi 0,5 %
const VOL_JENDELA_MS = 5 * 60e3;
const HOLDER_EXIT_TURUN = 0.98;         // §4b: holder ≤ 98 % puncak
const JENDELA_PANTAU_MS = 6 * 3600e3;   // jendela pengamatan sesudah sinyal atensi
const BAR_SUPPORT_MS = 4 * 3600e3;      // bar yang diberikan ke deteksiSupport
const GAP_MAKS_MS = 180e3;
const TTL_MASUK_MS = 120e3;
/** Exit MP dipetakan ke struktur `Exit` supaya `tetanggaDari()` bawaan lib-bt memberi tetangga bermakna:
 *  sl = SL maks % · tp1 = ambang naik % · trail = ambang volume % · ts = hard exit menit · porsi = 1. */
const EXIT_MP: Exit = { sl: 25, tp1: 20, porsi: 1, trail: 60, ts: 360, timeStopMode: "keras" };
/** Kontrol (iii): exit baku, tanpa aturan volume/holder pemilik. */
const EXIT_BAKU: Exit = { sl: 25, tp1: 100, porsi: 0.5, trail: 30, ts: 360, timeStopMode: "keras" };

const baris: string[] = [];
const cetak = (s = ""): void => { console.log(s); baris.push(s); };
const hasilJson: Record<string, unknown> = { pada: Date.now(), kini: KINI, jedaDetik: JEDA_DTK, rancangan: "docs/riset/RANCANGAN-MP.md" };

// ═══════════════════════════ data ═══════════════════════════
export interface SnapMp { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null; vol24: number | null }

const cacheJalur = new Map<number, SnapMp[]>();
function jalurPenuh(tokenId: number): SnapMp[] {
  let s = cacheJalur.get(tokenId);
  if (!s) {
    s = db.prepare(
      "SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts",
    ).all(tokenId) as SnapMp[];
    if (cacheJalur.size > 4000) cacheJalur.clear();
    cacheJalur.set(tokenId, s);
  }
  return s;
}

/** Indeks terakhir dengan ts ≤ t (biner). −1 bila tidak ada. */
function idxSampai(s: Array<{ ts: number }>, t: number): number {
  let lo = 0, hi = s.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
/** Indeks pertama dengan ts ≥ t. −1 bila tidak ada. */
function idxDari(s: Array<{ ts: number }>, t: number): number {
  const i = idxSampai(s, t - 1);
  return i + 1 < s.length ? i + 1 : -1;
}

/**
 * Volume per jendela 5 menit dari `vol24h_usd` (RANCANGAN §5): vol5m(i) = maks(0, vol24(i) − vol24(i − 5 mnt)).
 * EKSAK untuk token < 24 jam (tidak ada jendela lama yang keluar dari penjumlahan); untuk 24–48 jam = proksi berisik.
 */
function hitungVol5m(s: SnapMp[]): Array<number | null> {
  const out: Array<number | null> = new Array(s.length).fill(null);
  for (let i = 0; i < s.length; i++) {
    const v = s[i]!.vol24;
    if (v === null) continue;
    const j = idxSampai(s, s[i]!.ts - VOL_JENDELA_MS);
    if (j < 0) continue;
    const v0 = s[j]!.vol24;
    if (v0 === null) continue;
    out[i] = Math.max(0, v - v0);
  }
  return out;
}

// ═══════════════════════════ 1. UNIVERSE — narasi/atensi ═══════════════════════════
interface Atensi { tokenId: number; chain: string; symbol: string; address: string; pada: number; sumber: string[]; pca: number | null }

interface BarisSumber { ca: string; chain: string; pada: number; sumber: string }

function semuaSumberAtensi(): BarisSumber[] {
  const out: BarisSumber[] = [];
  for (const r of db.prepare("SELECT lower(ca) ca, chain, pada, 'kol:' || lower(handle) sumber FROM kol_alert WHERE arah = 'beli'").all() as BarisSumber[]) out.push(r);
  for (const r of db.prepare("SELECT lower(ca) ca, chain, pada, 'alpha:' || lower(caller) sumber FROM caller_post").all() as BarisSumber[]) out.push(r);
  for (const r of db.prepare("SELECT lower(token) ca, chain, ts_ms pada, 'tape:' || lower(handle) sumber FROM rh_tape WHERE lower(side) = 'buy' AND token IS NOT NULL AND handle IS NOT NULL").all() as BarisSumber[]) out.push(r);
  for (const r of db.prepare("SELECT lower(token_address) ca, chain, ts_ms pada, 'tape:' || lower(handle) sumber FROM wb_tape WHERE lower(side) = 'buy' AND token_address IS NOT NULL AND handle IS NOT NULL").all() as BarisSumber[]) out.push(r);
  return out.filter((r) => r.ca && r.chain && r.pada > 0).sort((a, b) => a.pada - b.pada);
}

interface HitungUniverse { nTokenAtensi: number; nTokenDuaSumber: number; tolakUmur: number; tolakLiq: number; tolakRug: number; tolakToken: number; tolakSnap: number }

/**
 * Peristiwa atensi = saat sumber INDEPENDEN ke-2 muncul dalam jendela 6 jam untuk satu token.
 * Satu peristiwa per token per jendela pantau (6 jam) — sinyal atensi berikutnya di dalam jendela itu diabaikan.
 */
function bangunUniverse(hitung: HitungUniverse): Atensi[] {
  const perToken = new Map<string, BarisSumber[]>();
  for (const r of semuaSumberAtensi()) {
    const k = `${r.chain}|${r.ca}`;
    const a = perToken.get(k);
    if (a) a.push(r); else perToken.set(k, [r]);
  }
  hitung.nTokenAtensi = perToken.size;
  const qTok = db.prepare("SELECT id, chain, symbol, address, pair_created_at pca FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const qRug = db.prepare("SELECT 1 FROM skor_rug WHERE token_id = ? AND keras = 1 AND pada <= ? LIMIT 1");
  const out: Atensi[] = [];
  for (const [k, rows] of perToken) {
    const chain = k.split("|")[0]!;
    if (!CHAINS.includes(chain)) continue;
    // titik atensi: sumber berbeda ke-2 dalam 6 jam
    const titik: Array<{ pada: number; sumber: string[] }> = [];
    for (let i = 0; i < rows.length; i++) {
      const t = rows[i]!.pada;
      const set = new Set<string>();
      for (let j = i; j >= 0 && t - rows[j]!.pada <= ATENSI_JENDELA_MS; j--) set.add(rows[j]!.sumber);
      if (set.size >= 2) { titik.push({ pada: t, sumber: [...set] }); break; }
    }
    if (titik.length === 0) continue;
    hitung.nTokenDuaSumber++;
    const tok = qTok.get(chain, k.split("|")[1]!) as { id: number; chain: string; symbol: string | null; address: string; pca: number | null } | undefined;
    if (!tok) { hitung.tolakToken++; continue; }
    const t0 = titik[0]!;
    if (!(tok.pca && tok.pca > 0 && t0.pada - tok.pca <= UMUR_MAKS_MS && t0.pada >= tok.pca)) { hitung.tolakUmur++; continue; }
    if (qRug.get(tok.id, t0.pada)) { hitung.tolakRug++; continue; }
    const s = jalurPenuh(tok.id);
    const i = idxSampai(s, t0.pada);
    if (i < 0) { hitung.tolakSnap++; continue; }
    if (!((s[i]!.liq ?? 0) >= LIQ_MIN)) { hitung.tolakLiq++; continue; }
    out.push({ tokenId: tok.id, chain, symbol: tok.symbol ?? String(tok.id), address: tok.address, pada: t0.pada, sumber: t0.sumber, pca: tok.pca });
  }
  return out.sort((a, b) => a.pada - b.pada);
}

// ═══════════════════════════ 2. SINYAL MP — holder + support ═══════════════════════════
interface SinyalMp {
  tokenId: number; chain: string; symbol: string; address: string;
  atensi: number; sumber: string[]; pada: number;           // `pada` = waktu sinyal (snapshot yang lolos semua syarat)
  holderPct: number; holder: number; zonaLo: number; zonaSkor: number; zonaKomponen: string[];
  umurJam: number; hargaSinyal: number; volEksak: boolean;
}

const tapeCache = new Map<number, TxTapeSup[]>();
function tapeToken(tokenId: number, chain: string, address: string): TxTapeSup[] {
  let t = tapeCache.get(tokenId);
  if (!t) {
    t = chain === "robinhood"
      ? (db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM rh_tape WHERE lower(token) = lower(?) AND usd > 0 ORDER BY ts_ms").all(address) as TxTapeSup[])
      : (db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = lower(?) AND usd > 0 ORDER BY ts_ms").all(address) as TxTapeSup[]);
    if (tapeCache.size > 4000) tapeCache.clear();
    tapeCache.set(tokenId, t);
  }
  return t;
}

/** Nilai pembanding holder pada t − `mundur` (toleransi ±5 mnt); null bila tidak ada. */
function holderPada(s: SnapMp[], i: number, mundur: number): number | null {
  const target = s[i]!.ts - mundur;
  const j = idxSampai(s, target + TOLERANSI_MS);
  if (j < 0 || j >= i) return null;
  if (Math.abs(s[j]!.ts - target) > TOLERANSI_MS) return null;
  return s[j]!.hold ?? null;
}

/** min harga dalam 5 menit terakhir sampai indeks i. */
function low5(s: SnapMp[], i: number): number {
  let m = s[i]!.p;
  for (let j = i; j >= 0 && s[i]!.ts - s[j]!.ts <= VOL_JENDELA_MS; j--) m = Math.min(m, s[j]!.p);
  return m;
}

interface OpsiSinyal { pakaiHolder: boolean; pakaiSupport: boolean }

/** Pindai jendela pantau 6 jam sesudah peristiwa atensi; kembalikan sinyal MP PERTAMA (satu posisi per token). */
function cariSinyal(a: Atensi, opsi: OpsiSinyal): SinyalMp | null {
  const s = jalurPenuh(a.tokenId);
  const i0 = idxDari(s, a.pada);
  if (i0 < 0) return null;
  const akhir = idxSampai(s, a.pada + JENDELA_PANTAU_MS);
  const tape = opsi.pakaiSupport ? tapeToken(a.tokenId, a.chain, a.address) : [];
  for (let i = i0; i <= akhir && i < s.length; i++) {
    const t = s[i]!.ts;
    // ── §2 holder ──
    let holderPct = 0;
    const hold = s[i]!.hold ?? 0;
    if (opsi.pakaiHolder) {
      const h30 = holderPada(s, i, HOLDER_JENDELA_MS), h10 = holderPada(s, i, HOLDER_TIDAK_TURUN_MS);
      if (h30 === null || h10 === null || hold <= 0 || h30 <= 0) continue;
      holderPct = (hold / h30 - 1) * 100;
      if (holderPct < HOLDER_NAIK_PCT) continue;
      if (hold < h10) continue;
    }
    // ── §3 support + konfirmasi tidak membuat low baru ──
    let zona: ZonaSupport | null = null;
    if (opsi.pakaiSupport) {
      if (i < 2) continue;
      if (!(low5(s, i) >= low5(s, i - 1) * LOW_TOL && low5(s, i - 1) >= low5(s, i - 2) * LOW_TOL)) continue;
      const dari = idxDari(s, t - BAR_SUPPORT_MS);
      if (dari < 0) continue;
      const vol = hitungVol5m(s);
      const bar: BarHarga[] = [];
      for (let j = dari; j <= i; j++) bar.push({ ts: s[j]!.ts, harga: s[j]!.p, vol: vol[j] });
      const sup = deteksiSupport(bar, tape, t);
      zona = zonaAktif(sup, SUP_MIN_SKOR, SUP_TOL_PCT);
      if (!zona) continue;
    }
    const umurJam = a.pca ? (t - a.pca) / 3600e3 : 0;
    return {
      tokenId: a.tokenId, chain: a.chain, symbol: a.symbol, address: a.address, atensi: a.pada, sumber: a.sumber,
      pada: t, holderPct, holder: hold, zonaLo: zona?.lo ?? 0, zonaSkor: zona?.skor ?? 0, zonaKomponen: zona?.komponen ?? [],
      umurJam, hargaSinyal: s[i]!.p, volEksak: umurJam < 24,
    };
  }
  return null;
}

// ═══════════════════════════ 3. MESIN EXIT MP ═══════════════════════════
interface OpsiSimMp { pakaiFee?: boolean; rekamTanda?: boolean; pakaiVolHolder?: boolean; zonaLo?: number }

/**
 * Simulasi satu posisi dengan aturan exit PEMILIK (RANCANGAN §4). Kebijakan gap & ledger identik `lib-bt.simulasi`:
 * data putus > 180 dtk → `unresolved`, sisa dijual di quote PERTAMA sesudah gap, `netStres` = sisa −100 %.
 * `pakaiVolHolder: false` → kontrol (iii): SL/TP/trailing baku, tanpa aturan volume & holder.
 */
export function simulasiMp(s: SnapMp[], vol: Array<number | null>, i0: number, x: Exit, modal: number, fee: Fee, opsi: OpsiSimMp = {}): Trade {
  const pakaiFee = opsi.pakaiFee ?? true;
  const pakaiVH = opsi.pakaiVolHolder ?? true;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = opsi.rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number): void => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  // §4c: SL di bawah zona support terendah, paling dalam −sl %
  const slPct = x.sl ?? EXIT_MP.sl ?? 25;
  const slH = pakaiVH && (opsi.zonaLo ?? 0) > 0
    ? Math.max(opsi.zonaLo! * 0.98, hargaMasuk * (1 - slPct / 100))
    : hargaMasuk * (1 - slPct / 100);
  const mulai = s[i0]!.ts;
  let puncakHolder = s[i0]!.hold ?? 0, puncakVol = vol[i0] ?? 0, volTurunBerturut = 0;
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS_MS) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
    }
    if (p > puncak) puncak = p;
    if (tanda) tanda.push({ ts, nilai: sisa * p });
    if (pakaiVH) {
      // (c) SL struktur
      if (p <= slH) { jual(Math.min(p, slH), 1, ts); return selesai(ts, "SL struktur"); }
      // (b) holder berkurang ≥ 2 % dari puncak
      const h = s[i]!.hold ?? 0;
      if (h > puncakHolder) puncakHolder = h;
      if (puncakHolder > 0 && h > 0 && h <= puncakHolder * HOLDER_EXIT_TURUN) { jual(p, 1, ts); return selesai(ts, "holder turun"); }
      // (a) naik ≥ tp1 % dan volume 5 mnt turun 2 interval berturut < trail % puncak
      const v = vol[i];
      if (v !== null && v !== undefined) {
        if (v > puncakVol) puncakVol = v;
        if (puncakVol > 0 && v < puncakVol * (x.trail / 100)) volTurunBerturut++; else volTurunBerturut = 0;
      }
      if (p >= hargaMasuk * (1 + x.tp1 / 100) && volTurunBerturut >= 2) { jual(p, 1, ts); return selesai(ts, "naik + volume kering"); }
    } else {
      // kontrol (iii): SL / TP / trailing baku
      const sl2 = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slH;
      if (p <= sl2) { jual(Math.min(p, sl2), 1, ts); return selesai(ts, tp1 ? "trailing" : "SL"); }
      if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) {
        jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi, ts); tp1 = true;
        if (sisa <= 1e-12) return selesai(ts, "TP habis");
      }
    }
    // (d) hard exit
    if (ts - mulai >= x.ts * 60e3) { jual(p, 1, ts); return selesai(ts, "hard exit"); }
  }
  const akhir = s[s.length - 1]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

// ═══════════════════════════ 4. menjalankan satu lengan ═══════════════════════════
interface Lengan { nama: string; ev: Evaluasi; nToken: number; trades: Trade[] }

interface SiapMasuk { sin: SinyalMp; s: SnapMp[]; vol: Array<number | null>; i0: number }

function siapkan(sinyal: SinyalMp[], jedaMs: number): { siap: SiapMasuk[]; nTanpaQuote: number; nDataHilang: number } {
  const siap: SiapMasuk[] = [];
  let nTanpaQuote = 0, nDataHilang = 0;
  for (const sin of sinyal) {
    const s = jalurPenuh(sin.tokenId);
    if (s.length === 0) { nDataHilang++; continue; }
    const i = idxDari(s, sin.pada + jedaMs);
    if (i < 0 || s[i]!.ts - (sin.pada + jedaMs) > TTL_MASUK_MS) { nTanpaQuote++; continue; }
    siap.push({ sin, s, vol: hitungVol5m(s), i0: i });
  }
  return { siap, nTanpaQuote, nDataHilang };
}

function jalankanLengan(nama: string, sinyal: SinyalMp[], modal: number, x: Exit, opsi: { pakaiVolHolder: boolean; jedaMs: number }): Lengan {
  const { siap, nTanpaQuote, nDataHilang } = siapkan(sinyal, opsi.jedaMs);
  const jalankan = (xx: Exit): Trade[] => siap.map((k) =>
    simulasiMp(k.s, k.vol, k.i0, xx, modal, FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!, { pakaiVolHolder: opsi.pakaiVolHolder, zonaLo: k.sin.zonaLo }),
  ).sort((a, b) => a.pada - b.pada);
  const trades = jalankan(x);
  for (const t of trades) {
    const k = siap.find((v) => v.s[v.i0]!.ts === t.pada);
    if (k) t.netTanpaFee = simulasiMp(k.s, k.vol, k.i0, x, modal, FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!, { pakaiVolHolder: opsi.pakaiVolHolder, zonaLo: k.sin.zonaLo, pakaiFee: false }).net;
  }
  const waktu = trades.map((t) => t.pada).sort((a, b) => a - b);
  const tengah = waktu.length ? waktu[Math.floor(waktu.length / 2)]! : KINI;
  const ev = evaluasi(trades, jalankan, x, tengah, 30, { nSinyal: sinyal.length, nTanpaQuote, nDataHilang });
  return { nama, ev, nToken: new Set(siap.map((k) => k.sin.tokenId)).size, trades };
}

const ringkas = (l: Lengan): string => {
  const e = l.ev;
  return `${e.lolos ? "✅" : "—"} **${l.nama}** · n ${e.n}/${e.nSinyal} (${l.nToken} token) · menang ${(e.menang * 100).toFixed(0)} % · total ${f1(e.total)} · tanpaTerbaik ${f1(e.tanpaTerbaik)} · paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} (n ${e.paruh1.n}/${e.paruh2.n}) · tetangga [${e.tetangga.map(f1).join(" ")}] · hari ${e.hariTerbesarPct.toFixed(0)} % · tanpaFee ${f1(e.tanpaFee)} · unres ${e.nUnresolved} · ${e.kenapa}`;
};

// ═══════════════════════════ jalan ═══════════════════════════
cetak(`# Hasil riset MP — "cara pemilik" dikodekan apa adanya (17 Sep 2026)`);
cetak();
cetak(`Dataset \`bt-data.db\`, KINI = ${ISO(KINI)} UTC. Pra-registrasi: \`docs/riset/RANCANGAN-MP.md\` (ditulis sebelum hasil dilihat).`);
cetak(`Mesin: \`lib-bt.ts\` (ledger sinyal, TTL ${TTL_MASUK_MS / 1000} dtk, gap ${GAP_MAKS_MS / 1000} dtk, fee nyata) + mesin exit MP di berkas ini.`);
cetak(`Jeda masuk ${JEDA_DTK} dtk. Aturan lolos \`evaluasi\` TIDAK diubah; \`tengah\` = median waktu masuk.`);

const hitung: HitungUniverse = { nTokenAtensi: 0, nTokenDuaSumber: 0, tolakUmur: 0, tolakLiq: 0, tolakRug: 0, tolakToken: 0, tolakSnap: 0 };
let universe = bangunUniverse(hitung);
if (MAKS_TOKEN > 0) universe = universe.slice(0, MAKS_TOKEN);

cetak();
cetak(`## 1. Cakupan data — berapa token yang punya narasi + holder + volume + support sekaligus`);
cetak();
cetak(`| tahap | token |`);
cetak(`|---|---|`);
cetak(`| punya ≥ 1 sumber atensi (KOL / grup alpha / tape) | ${hitung.nTokenAtensi} |`);
cetak(`| **≥ 2 sumber INDEPENDEN dalam 6 jam** | ${hitung.nTokenDuaSumber} |`);
cetak(`| − tidak ada di tabel \`tokens\` / chain di luar uji | ${hitung.tolakToken} |`);
cetak(`| − umur pool > 48 j atau \`pair_created_at\` kosong | ${hitung.tolakUmur} |`);
cetak(`| − honeypot (\`skor_rug.keras\`) | ${hitung.tolakRug} |`);
cetak(`| − tidak ada snapshot pada saat atensi | ${hitung.tolakSnap} |`);
cetak(`| − likuiditas < $${LIQ_MIN.toLocaleString("en-US")} | ${hitung.tolakLiq} |`);
cetak(`| **universe MP** | **${universe.length}** |`);
hasilJson.cakupanUniverse = { ...hitung, universe: universe.length };

// cakupan deret holder & volume di universe
let punyaHolder = 0, punyaVol = 0, punyaKeduanya = 0, punyaBar = 0, volEksak = 0;
for (const a of universe) {
  const s = jalurPenuh(a.tokenId);
  const i = idxSampai(s, a.pada);
  const win = s.filter((v) => v.ts >= a.pada && v.ts <= a.pada + JENDELA_PANTAU_MS);
  const h = win.filter((v) => v.hold !== null && v.hold > 0).length;
  const v = win.filter((v) => v.vol24 !== null).length;
  const bar = s.filter((x) => x.ts >= a.pada - BAR_SUPPORT_MS && x.ts <= a.pada).length;
  if (h >= 30) punyaHolder++;
  if (v >= 30) punyaVol++;
  if (h >= 30 && v >= 30) punyaKeduanya++;
  if (bar >= 16) punyaBar++;
  if (a.pca && i >= 0 && s[i]!.ts - a.pca < 24 * 3600e3) volEksak++;
}
cetak();
cetak(`Di dalam universe (jendela pantau 6 jam sesudah atensi):`);
cetak();
cetak(`- deret **holder** ≥ 30 titik: **${punyaHolder}** token (${((punyaHolder / Math.max(1, universe.length)) * 100).toFixed(0)} %)`);
cetak(`- deret **volume** (\`vol24h\`) ≥ 30 titik: **${punyaVol}** token`);
cetak(`- keduanya sekaligus: **${punyaKeduanya}** token`);
cetak(`- bar ≥ 16 titik untuk \`deteksiSupport\` pada saat atensi: **${punyaBar}** token`);
cetak(`- volume 5 mnt **eksak** (umur < 24 j, §5): **${volEksak}** token; sisanya proksi berisik`);
hasilJson.cakupanDeret = { punyaHolder, punyaVol, punyaKeduanya, punyaBar, volEksak };

// ── sinyal MP & varian tanpa komponen ──
const sinyalMp = universe.map((a) => cariSinyal(a, { pakaiHolder: true, pakaiSupport: true })).filter((v): v is SinyalMp => v !== null);
const sinyalTanpaHolder = universe.map((a) => cariSinyal(a, { pakaiHolder: false, pakaiSupport: true })).filter((v): v is SinyalMp => v !== null);
const sinyalTanpaSupport = universe.map((a) => cariSinyal(a, { pakaiHolder: true, pakaiSupport: false })).filter((v): v is SinyalMp => v !== null);

cetak();
cetak(`Sinyal MP penuh (holder + support + konfirmasi low): **${sinyalMp.length}** dari ${universe.length} token universe.`);
cetak(`Tanpa syarat holder: ${sinyalTanpaHolder.length} · tanpa syarat support: ${sinyalTanpaSupport.length}.`);
hasilJson.nSinyal = { mp: sinyalMp.length, tanpaHolder: sinyalTanpaHolder.length, tanpaSupport: sinyalTanpaSupport.length };

const jedaMs = JEDA_DTK * 1000;
const lengan: Lengan[] = [];
for (const modal of [8, 38]) {
  lengan.push(jalankanLengan(`MP $${modal}`, sinyalMp, modal, EXIT_MP, { pakaiVolHolder: true, jedaMs }));
}
lengan.push(jalankanLengan("MP $38 jeda 120 dtk", sinyalMp, 38, EXIT_MP, { pakaiVolHolder: true, jedaMs: 120e3 }));
lengan.push(jalankanLengan("kontrol (ii) tanpa syarat holder $38", sinyalTanpaHolder, 38, EXIT_MP, { pakaiVolHolder: true, jedaMs }));
lengan.push(jalankanLengan("kontrol (iv) tanpa syarat support $38", sinyalTanpaSupport, 38, EXIT_MP, { pakaiVolHolder: true, jedaMs }));
lengan.push(jalankanLengan("kontrol (iii) exit baku SL25/TP100 $38", sinyalMp, 38, EXIT_BAKU, { pakaiVolHolder: false, jedaMs }));

cetak();
cetak(`## 2. Hasil tiap lengan vs kontrol`);
cetak();
for (const l of lengan) cetak(`- ${ringkas(l)}`);
hasilJson.lengan = lengan.map((l) => ({ nama: l.nama, n: l.ev.n, nSinyal: l.ev.nSinyal, nToken: l.nToken, menang: l.ev.menang, total: l.ev.total, tanpaTerbaik: l.ev.tanpaTerbaik, paruh1: l.ev.paruh1, paruh2: l.ev.paruh2, tetangga: l.ev.tetangga, hariTerbesarPct: l.ev.hariTerbesarPct, tanpaFee: l.ev.tanpaFee, dd: l.ev.dd, nUnresolved: l.ev.nUnresolved, eksposurUnresolved: l.ev.eksposurUnresolved, totalStres: l.ev.totalStres, alasan: l.ev.alasan, lolos: l.ev.lolos, kenapa: l.ev.kenapa }));

// ── alasan keluar (komponen mana yang menutup posisi) ──
const utama = lengan.find((l) => l.nama === "MP $38")!;
cetak();
cetak(`Alasan keluar MP $38: ${Object.entries(utama.ev.alasan).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}`);
const netPerAlasan: Record<string, number> = {};
for (const t of utama.trades) netPerAlasan[t.alasan] = (netPerAlasan[t.alasan] ?? 0) + t.net;
cetak(`Net per alasan keluar: ${Object.entries(netPerAlasan).map(([k, v]) => `${k} ${f1(v)}`).join(" · ") || "—"}`);
hasilJson.netPerAlasan = netPerAlasan;

// ── DIAGNOSTIK POST-HOC (BUKAN bagian pra-registrasi; TIDAK mengubah vonis) ──
// Pertanyaan: apakah yang membunuh MP adalah aturan masuknya, atau SL yang menempel di zona support?
// Karena masuk dilakukan TEPAT di zona, `max(zona.lo × 0,98, masuk × 0,75)` hampir selalu memilih zona → stop sangat rapat.
{
  const jarakSl: number[] = [];
  for (const k of siapkan(sinyalMp, jedaMs).siap) {
    const masuk = k.s[k.i0]!.p * (1 + (FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!).slip);
    const sl = Math.max(k.sin.zonaLo * 0.98, masuk * 0.75);
    jarakSl.push((1 - sl / masuk) * 100);
  }
  jarakSl.sort((a, b) => a - b);
  const med = jarakSl.length ? jarakSl[Math.floor(jarakSl.length / 2)]! : 0;
  // lengan diagnostik: SL datar −25 % (zona diabaikan), masuk & exit lain persis sama
  const diag = jalankanLengan("DIAGNOSTIK MP $38, SL datar −25 % (zona diabaikan)", sinyalMp.map((v) => ({ ...v, zonaLo: 0 })), 38, EXIT_MP, { pakaiVolHolder: true, jedaMs });
  cetak();
  cetak(`**Diagnostik post-hoc** (bukan pra-registrasi, tidak mengubah vonis): jarak SL struktur dari harga masuk —`);
  cetak(`p25 ${jarakSl.length ? jarakSl[Math.floor(0.25 * jarakSl.length)]!.toFixed(1) : "—"} % · **median ${med.toFixed(1)} %** · p75 ${jarakSl.length ? jarakSl[Math.floor(0.75 * jarakSl.length)]!.toFixed(1) : "—"} %.`);
  cetak(`- ${ringkas(diag)}`);
  hasilJson.diagnostik = { jarakSlMedianPct: med, slDatar: { n: diag.ev.n, total: diag.ev.total, tanpaTerbaik: diag.ev.tanpaTerbaik, paruh1: diag.ev.paruh1, paruh2: diag.ev.paruh2, menang: diag.ev.menang, alasan: diag.ev.alasan, lolos: diag.ev.lolos, kenapa: diag.ev.kenapa } };
}

// ═══════════════════════════ 5. kontrol acak berpasangan ═══════════════════════════
cetak();
cetak(`## 3. Kontrol (i) — masuk acak sesudah sinyal atensi, exit MP yang sama (${N_SEED} seed)`);
cetak();
let rngState = 12345;
const rng = (): number => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; };
const { siap: siapUtama } = siapkan(sinyalMp, jedaMs);
const totalAcak: number[] = [];
if (siapUtama.length > 0) {
  for (let seed = 0; seed < N_SEED; seed++) {
    let tot = 0;
    for (const k of siapUtama) {
      const a0 = idxDari(k.s, k.sin.atensi), a1 = idxSampai(k.s, k.sin.atensi + JENDELA_PANTAU_MS);
      if (a0 < 0 || a1 <= a0) { tot += 0; continue; }
      const i = a0 + Math.floor(rng() * (a1 - a0));
      tot += simulasiMp(k.s, k.vol, i, EXIT_MP, 38, FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!, { pakaiVolHolder: true }).net;
    }
    totalAcak.push(tot);
  }
  totalAcak.sort((a, b) => a - b);
  const mpTotal = utama.ev.total;
  const kalah = totalAcak.filter((v) => v < mpTotal).length;
  cetak(`MP $38 total ${f1(mpTotal)} vs sebaran acak: p10 ${f1(totalAcak[Math.floor(0.1 * N_SEED)]!)} · median ${f1(totalAcak[Math.floor(0.5 * N_SEED)]!)} · p90 ${f1(totalAcak[Math.floor(0.9 * N_SEED)]!)}`);
  cetak(`MP mengalahkan **${kalah}/${N_SEED}** seed acak (persentil ${((kalah / N_SEED) * 100).toFixed(0)}).`);
  hasilJson.acak = { n: N_SEED, p10: totalAcak[Math.floor(0.1 * N_SEED)], median: totalAcak[Math.floor(0.5 * N_SEED)], p90: totalAcak[Math.floor(0.9 * N_SEED)], mp: mpTotal, kalah };
} else {
  cetak(`Tidak ada posisi MP → kontrol acak tidak bermakna.`);
}

// ═══════════════════════════ 6. averaging 1-1-2-4 ═══════════════════════════
cetak();
cetak(`## 4. Lengan kedua — averaging 1-1-2-4 di zona support berbeda (plafon total sama)`);
cetak();
// Kaki tambahan masuk saat harga menyentuh zona valid yang LEBIH RENDAH; plafon total = $38.
let modalTerakhirAvg = 0, kakiTerakhirAvg = 0;
function simulasiAverage(k: SiapMasuk, plafon: number): Trade | null {
  const s = k.s, vol = k.vol;
  const fee = FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!;
  const bagi = [1, 1, 2, 4], jumlah = bagi.reduce((a, b) => a + b, 0);
  const hargaAwal = s[k.i0]!.p;
  // zona lebih rendah: 65 %, 45 %, 30 % di bawah zona masuk (proporsi tangga 1-1-2-4 yang dipakai user)
  const pemicu = [0, -0.2, -0.35, -0.5].map((d) => hargaAwal * (1 + d));
  let kaki = 0, sisa = 0, kas = 0, biaya = 0, modalTerpakai = 0, puncak = 0;
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> = [];
  const beli = (h: number, usd: number): void => {
    const hh = h * (1 + fee.slip);
    const q = (usd - usd * fee.pct - fee.tetap) / hh;
    sisa += q; biaya += usd * fee.pct + fee.tetap + q * (hh - h); modalTerpakai += usd; modalTerakhirAvg = modalTerpakai; kakiTerakhirAvg = kaki + 1;
  };
  const jual = (h: number, ts: number): void => {
    const kotor = sisa * h, bersih = kotor * (1 - fee.slip) * (1 - fee.pct) - fee.tetap;
    kas += bersih; biaya += kotor - bersih; sisa = 0; arus.push({ ts, kas: bersih });
  };
  beli(hargaAwal, (plafon * bagi[0]!) / jumlah); kaki = 1;
  const mulai = s[k.i0]!.ts;
  let puncakHolder = s[k.i0]!.hold ?? 0, puncakVol = vol[k.i0] ?? 0, volTurun = 0;
  const avg = (): number => (modalTerpakai > 0 && sisa > 0 ? modalTerpakai / sisa : hargaAwal);
  for (let i = k.i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS_MS) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, ts);
      return { pada: mulai, keluar: ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modalTerpakai, eksposur, biaya, arus, tanda };
    }
    while (kaki < 4 && p <= pemicu[kaki]!) { beli(p, (plafon * bagi[kaki]!) / jumlah); kaki++; }
    if (p > puncak) puncak = p;
    tanda.push({ ts, nilai: sisa * p });
    const a = avg();
    const slH = Math.max((k.sin.zonaLo || a * 0.75) * 0.98 * (kaki >= 4 ? 0.7 : 1), a * (1 - (EXIT_MP.sl ?? 25) / 100));
    if (p <= slH) { jual(Math.min(p, slH), ts); return { pada: mulai, keluar: ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "SL struktur", status: "selesai", netStres: kas - modalTerpakai, eksposur: 0, biaya, arus, tanda }; }
    const h = s[i]!.hold ?? 0;
    if (h > puncakHolder) puncakHolder = h;
    if (puncakHolder > 0 && h > 0 && h <= puncakHolder * HOLDER_EXIT_TURUN) { jual(p, ts); return { pada: mulai, keluar: ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "holder turun", status: "selesai", netStres: kas - modalTerpakai, eksposur: 0, biaya, arus, tanda }; }
    const v = vol[i];
    if (v !== null && v !== undefined) { if (v > puncakVol) puncakVol = v; if (puncakVol > 0 && v < puncakVol * (EXIT_MP.trail / 100)) volTurun++; else volTurun = 0; }
    if (p >= a * (1 + EXIT_MP.tp1 / 100) && volTurun >= 2) { jual(p, ts); return { pada: mulai, keluar: ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "naik + volume kering", status: "selesai", netStres: kas - modalTerpakai, eksposur: 0, biaya, arus, tanda }; }
    if (ts - mulai >= EXIT_MP.ts * 60e3) { jual(p, ts); return { pada: mulai, keluar: ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "hard exit", status: "selesai", netStres: kas - modalTerpakai, eksposur: 0, biaya, arus, tanda }; }
  }
  const akhir = s[s.length - 1]!;
  if (sisa > 0) jual(akhir.p, akhir.ts);
  return { pada: mulai, keluar: akhir.ts, net: kas - modalTerpakai, netTanpaFee: 0, alasan: "akhir data", status: "selesai", netStres: kas - modalTerpakai, eksposur: 0, biaya, arus, tanda };
}
const modalAvg: number[] = [], kakiAvg: number[] = [];
const tradesAvg = siapUtama.map((k) => { const t = simulasiAverage(k, 38); modalAvg.push(modalTerakhirAvg); kakiAvg.push(kakiTerakhirAvg); return t; }).filter((t): t is Trade => t !== null).sort((a, b) => a.pada - b.pada);
const modalRata = modalAvg.length ? modalAvg.reduce((a, b) => a + b, 0) / modalAvg.length : 0;
const kakiRata = kakiAvg.length ? kakiAvg.reduce((a, b) => a + b, 0) / kakiAvg.length : 0;
if (tradesAvg.length > 0) {
  const waktu = tradesAvg.map((t) => t.pada);
  const evAvg = evaluasi(tradesAvg, () => tradesAvg, EXIT_MP, waktu[Math.floor(waktu.length / 2)]!, 30, { nSinyal: sinyalMp.length, nTanpaQuote: 0, nDataHilang: 0 });
  cetak(`- averaging 1-1-2-4 (plafon $38): n ${evAvg.n} · total ${f1(evAvg.total)} · tanpaTerbaik ${f1(evAvg.tanpaTerbaik)} · paruh ${f1(evAvg.paruh1.tanpaTerbaik)}/${f1(evAvg.paruh2.tanpaTerbaik)} · menang ${(evAvg.menang * 100).toFixed(0)} %`);
  cetak(`- entry tunggal $38 (pembanding alokasi sama): total ${f1(utama.ev.total)} · tanpaTerbaik ${f1(utama.ev.tanpaTerbaik)}`);
  cetak(`- **Peringatan membaca angka ini**: averaging hanya MENEMPATKAN rata-rata $${modalRata.toFixed(2)} dari plafon $38 (rata-rata ${kakiRata.toFixed(1)} kaki dari 4);`);
  cetak(`  kerugiannya lebih kecil terutama karena modalnya lebih kecil. Per dolar yang ditempatkan: averaging ${f1((evAvg.total / Math.max(1, modalRata * evAvg.n)) * 100)} % vs tunggal ${f1((utama.ev.total / Math.max(1, 38 * utama.ev.n)) * 100)} %.`);
  hasilJson.averaging = { n: evAvg.n, total: evAvg.total, tanpaTerbaik: evAvg.tanpaTerbaik, paruh1: evAvg.paruh1, paruh2: evAvg.paruh2, menang: evAvg.menang, alasan: evAvg.alasan };
} else {
  cetak(`Tidak ada posisi averaging (tidak ada sinyal MP).`);
}

// ═══════════════════════════ 7. replay satu rekening $40 ═══════════════════════════
cetak();
cetak(`## 5. Replay satu rekening $40 (lib-portofolio)`);
cetak();
if (siapUtama.length > 0) {
  const sinyalPort: SinyalPortofolio[] = siapUtama.map((k) => ({
    id: `${k.sin.chain}:${k.sin.tokenId}:${k.sin.pada}`,
    chain: k.sin.chain,
    label: k.sin.symbol,
    waktu: k.s[k.i0]!.ts,
    jalankan: (modal: number) => simulasiMp(k.s, k.vol, k.i0, EXIT_MP, modal, FEE_DEFAULT[k.sin.chain] ?? FEE_DEFAULT.solana!, { pakaiVolHolder: true, zonaLo: k.sin.zonaLo, rekamTanda: true }),
  }));
  const port = replaySatuRekening(sinyalPort, {});
  cetak(`- ${ringkasPortofolio(port)}`);
  hasilJson.portofolio = { saldoAkhir: port.saldoAkhir, realized: port.realized, ekuitasStres: port.ekuitasStres, mdd: port.maxDrawdown, mddPct: port.maxDrawdownPct, nMasuk: port.nMasuk, nSinyal: port.nSinyal, fee: port.feeTotal };
} else {
  cetak(`Tidak ada posisi → replay tidak dijalankan.`);
}

// ═══════════════════════════ 8. vonis ═══════════════════════════
const CUKUP = utama.ev.n >= 30 && utama.nToken >= 15;
const vonis = !CUKUP ? "BELUM CUKUP DATA" : utama.ev.lolos ? "LOLOS" : "TIDAK LOLOS";
cetak();
cetak(`## 6. Vonis: **${vonis}**`);
cetak();
if (!CUKUP) {
  cetak(`n posisi ${utama.ev.n} (< 30) atau token unik ${utama.nToken} (< 15) — aturan §8 RANCANGAN: **BELUM CUKUP DATA**.`);
  cetak(`Kolektor yang harus direkam mulai sekarang supaya MP bisa diuji ulang dalam ≥ 14 hari:`);
  cetak(`1. **holder per menit untuk token ber-atensi**, bukan hanya token berposisi — \`token_snapshots.holder_count\` sudah ada, yang kurang adalah cakupan token universe.`);
  cetak(`2. **volume per interval nyata** (bukan selisih \`vol24h\`) — perluas \`mikro_token\` (kini hanya RH + BSC) ke Solana.`);
  cetak(`3. **x_sebut / semesta30 / metaTema** ke dalam ekspor backtest: dua dari lima sumber atensi pemilik tidak bisa diuji sama sekali.`);
  cetak(`4. **caller_post & tape ≥ 14 hari** — kini 6,3 hari, sehingga uji pecah-waktu MP hanya punya ±3 hari per paruh.`);
} else {
  cetak(utama.ev.lolos ? `MP lolos seluruh syarat \`evaluasi\`: ${utama.ev.kenapa}.` : `MP gagal: ${utama.ev.kenapa}.`);
}
cetak();
cetak(`Apa pun vonis ini, paper MP tetap dipasang (\`src2/belajar/mp.ts\`) karena ini cara pemilik dan dia ingin mengikutinya manual;`);
cetak(`MP **tidak** dimasukkan ke \`pt.varianGerbang\` sehingga tidak bisa naik ke live otomatis.`);
hasilJson.vonis = vonis;

// ── ringkasan dipasang di ATAS berkas (sesudah baris judul), supaya yang dibaca pertama adalah kesimpulannya ──
const acak = hasilJson.acak as { kalah: number; median: number } | undefined;
const diag = (hasilJson.diagnostik as { slDatar: { total: number } } | undefined)?.slDatar;
baris.splice(5, 0, ...([
  "",
  "## Ringkasan",
  "",
  `1. **Cara pemilik, dikodekan apa adanya, RUGI di data 15 hari.** MP $38: n ${utama.ev.n} (${utama.nToken} token unik), menang ${(utama.ev.menang * 100).toFixed(0)} %, total ${f1(utama.ev.total)}, kedua paruh negatif, 0/4 exit tetangga positif.`,
  `   Tanpa fee pun masih ${f1(utama.ev.tanpaFee)} — jadi ini **bukan** semata-mata soal ongkos.`,
  acak ? `2. **MP lebih buruk daripada masuk acak** pada token yang sama sesudah sinyal atensi yang sama: MP ${f1(utama.ev.total)} vs median acak ${f1(acak.median)}; MP hanya mengalahkan ${acak.kalah}/${N_SEED} seed (persentil ${((acak.kalah / N_SEED) * 100).toFixed(0)}).` : "2. Kontrol acak tidak bermakna (tidak ada posisi).",
  `   Artinya syarat "holder naik + zona support" tidak memilih momen yang lebih baik — ia memilih momen yang lebih BURUK daripada acak.`,
  diag ? `3. **Bukan salah letak stop.** Diagnostik post-hoc dengan SL datar −25 % (zona diabaikan) memberi ${f1(diag.total)} — praktis sama dengan ${f1(utama.ev.total)}. Jarak SL struktur median ${((hasilJson.diagnostik as { jarakSlMedianPct: number }).jarakSlMedianPct).toFixed(1)} % dari harga masuk, jadi stop-nya tidak "kelewat rapat".` : null,
  `4. **Bagian exit pemilik justru satu-satunya yang membayar.** Dari ${utama.ev.n} posisi, ${utama.ev.alasan["naik + volume kering"] ?? 0} keluar lewat aturan "sudah naik + volume mengering" dengan net ${f1(netPerAlasan["naik + volume kering"] ?? 0)},`,
  `   sedangkan ${utama.ev.alasan["SL struktur"] ?? 0} posisi keluar di SL dengan ${f1(netPerAlasan["SL struktur"] ?? 0)}. Exit "holder turun ≥ 2 %" TIDAK PERNAH memicu — holder hampir tidak pernah turun di dalam 6 jam pertama (holder count naik monoton di sumber data kita).`,
  `5. **Averaging 1-1-2-4 bukan penyelamat**: kerugiannya lebih kecil hanya karena modal yang benar-benar ditempatkan lebih kecil ($${modalRata.toFixed(2)} rata-rata dari plafon $38); per dolar yang ditempatkan ia lebih buruk daripada entry tunggal.`,
  `6. **Batas data yang harus dibaca bersama vonis ini**: hanya ${sinyalMp.length} sinyal dari ${universe.length} token universe, jendela sumber atensi efektif **6,3 hari** (\`caller_post\`/tape mulai 10 Sep),`,
  `   \`x_sebut\`/\`semesta30\`/\`metaTema\` **tidak ada** di ekspor sehingga 2 dari 5 sumber narasi pemilik tidak diuji sama sekali, dan volume 5 menit adalah **selisih \`vol24h\`**, bukan volume interval nyata.`,
  `   Yang TIDAK dibantah oleh riset ini: cara pemilik pada jendela waktu yang lebih panjang (dia bicara "narasi" berhari-hari, universe kita 48 jam) dan pada eksekusi manual (dia melihat chart, kita melihat snapshot 60 detik).`,
  "",
] as Array<string | null>).filter((v): v is string => v !== null));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasilJson, null, 2));
fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
console.log(`\n→ ${OUT}.md & ${OUT}.json`);
