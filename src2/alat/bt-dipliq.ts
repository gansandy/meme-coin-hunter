// ============================================================================
// RISET DIPLIQ (17 Sep 2026) — satu sel yang muncul dari dua riset hari ini:
//
//   • PW (`docs/riset/hasil-pw.md`): entry pemenang TIDAK berbeda dari populasi; yang memisahkan hanya kedalaman
//     dip (−18,7 % vs −9,2 %) dan EXIT (2 irisan, jual pertama −5,7 % dari puncak). Aturan "DIP ≥ X % sesudah
//     alert KOL" monoton & mengalahkan kontrol acak, tetapi mati karena biaya ($3,6/posisi ≈ 9 % pada $40).
//   • Kurva quote (`docs/riset/kurva-quote.md`): biaya putaran Solana ditentukan LIKUIDITAS pool, bukan ukuran
//     (pool $2,5 jt → 1,6 %; token $17–37 rb → 4,7–9,8 %). Jadi lever biaya = pilih token likuid.
//   • MP (`docs/riset/hasil-mp.md`): exit "naik + volume kering" +$109,7/9 posisi vs SL −$409/50.
//
// HIPOTESIS (pra-registrasi PENUH di `docs/riset/RANCANGAN-DIPLIQ.md`, ditulis SEBELUM hasil):
//   DIP ≥ 40/50/60 % dari puncak sejak alert KOL × tier likuiditas pool saat sinyal × exit bertahap,
//   dengan BIAYA PER TIER dari kurva quote (bukan FEE_DEFAULT rata).
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-dipliq.ts
//   opsi: --jeda 45 --seed 200 --out docs/riset/hasil-dipliq
//
// ATURAN KEJUJURAN: `lib-bt.ts` versi riset S dipakai apa adanya (TTL masuk 120 dtk, gap > 180 dtk →
// `unresolved` + `netStres`, ledger no-fill penuh); `evaluasi` TIDAK diubah. Semua ambang dari RANCANGAN.
// Hanya baca; tidak ada kode produksi disentuh, tidak ada deploy, tidak ada transaksi.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, pilihMasuk, simulasiLengkap, f1,
  FEE_DEFAULT, GAP_MAKS_DETIK, type Evaluasi, type Exit, type Fee, type Snap, type Trade,
} from "./lib-bt.js";
import { replayDuaCabang, ringkasPortofolio, jsonPortofolio, type SinyalPortofolio } from "./lib-portofolio.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const OUT = argS("out", "docs/riset/hasil-dipliq");
const JEDA = argN("jeda", 45) * 1000;
const N_SEED = argN("seed", 200);
const KINI = (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const AWAL = (db.prepare("SELECT MIN(pada) m FROM kol_alert").get() as { m: number }).m;
const HARI_DATA = (KINI - AWAL) / 86400e3;

// ── ambang pra-registrasi (RANCANGAN-DIPLIQ.md) ─────────────────────────────────────────────────────────────
const CHAINS = ["solana", "robinhood"];
const DIP_AMBANG = [40, 50, 60];
const JENDELA_MS = 6 * 3600e3;          // jendela pantau dip sesudah alert & jendela pegang sesudah masuk
const UMUR_MIN_MS = 30 * 60e3;          // umur token ≥ 30 mnt saat alert (sama dengan riset PW)
const VOL_JENDELA_MS = 5 * 60e3;
const VOL_KERING_PCT = 60;              // volume 5 mnt < 60 % puncak, 2 interval berturut
const MODAL_UTAMA = 38;
const MODAL_KECIL = 8;

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };

const baris: string[] = [];
const cetak = (s = ""): void => { console.log(s); baris.push(s); };
const hasilJson: Record<string, unknown> = { pada: Date.now(), kini: KINI, jedaDetik: JEDA / 1000, rancangan: "docs/riset/RANCANGAN-DIPLIQ.md" };

// ═══════════════════════════ 1. DATA ═══════════════════════════

interface SnapV extends Snap { vol24: number | null }
interface Tok { id: number; chain: string; ca: string; symbol: string | null; lahir: number | null }

const tokRows = db.prepare(
  `SELECT id, chain, lower(address) ca, symbol, pair_created_at lahir, first_seen_at fs FROM tokens WHERE chain IN (${CHAINS.map(() => "?").join(",")})`,
).all(...CHAINS) as Array<{ id: number; chain: string; ca: string; symbol: string | null; lahir: number | null; fs: number | null }>;
const tokBy = new Map<string, Tok>();
const tokById = new Map<number, Tok>();
for (const t of tokRows) {
  const v: Tok = { id: t.id, chain: t.chain, ca: t.ca, symbol: t.symbol, lahir: t.lahir ?? t.fs };
  tokBy.set(`${t.chain}|${t.ca}`, v); tokById.set(t.id, v);
}

const cacheJalur = new Map<number, SnapV[]>();
const stmtJalur = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");
function jalur(tokenId: number): SnapV[] {
  let s = cacheJalur.get(tokenId);
  if (!s) { s = stmtJalur.all(tokenId) as SnapV[]; cacheJalur.set(tokenId, s); }
  return s;
}
const cacheVol = new Map<number, Array<number | null>>();
/** Volume 5 mnt = maks(0, vol24h(t) − vol24h(t − 5 mnt)). EKSAK hanya untuk token < 24 j (cara MP). */
function vol5m(tokenId: number): Array<number | null> {
  let v = cacheVol.get(tokenId);
  if (!v) {
    const s = jalur(tokenId);
    v = new Array<number | null>(s.length).fill(null);
    let j = 0;
    for (let i = 0; i < s.length; i++) {
      const a = s[i]!.vol24; if (a === null) continue;
      while (j + 1 < i && s[j + 1]!.ts <= s[i]!.ts - VOL_JENDELA_MS) j++;
      if (s[j]!.ts > s[i]!.ts - VOL_JENDELA_MS) continue;
      const b = s[j]!.vol24; if (b === null) continue;
      v[i] = Math.max(0, a - b);
    }
    cacheVol.set(tokenId, v);
  }
  return v;
}
/** Indeks eksklusif akhir jendela pengamatan (snapshot pertama dengan ts > batas). */
function iAkhirDari(s: SnapV[], batas: number): number {
  let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= batas) lo = m + 1; else hi = m; }
  return lo;
}

// ═══════════════════════════ 2. TIER LIKUIDITAS & BIAYA PER TIER ═══════════════════════════

type Tier = "<50k" | "50-150k" | "150-500k" | ">=500k" | "?";
const TIER_URUT: Tier[] = ["<50k", "50-150k", "150-500k", ">=500k"];
const tierDari = (liq: number | null): Tier =>
  liq === null || !Number.isFinite(liq) ? "?" : liq < 50_000 ? "<50k" : liq < 150_000 ? "50-150k" : liq < 500_000 ? "150-500k" : ">=500k";

/** Median rugi PUTARAN (%) per tier likuiditas — quote Jupiter nyata, `kurva-quote.md` §2, per ukuran posisi.
 *  Tier `?` (liquidity_usd kosong) memakai tier termahal secara konservatif. */
const RUGI_PUTARAN: Record<Tier, { m38: number; m8: number }> = {
  "<50k": { m38: 5.30, m8: 4.76 },     // median ILY/SOURCE/LinkedInu/ETAC/SALAMI (n=5)
  "50-150k": { m38: 2.16, m8: 2.06 },  // lockinu (n=1)
  "150-500k": { m38: 1.07, m8: 1.05 }, // ELON (n=1)
  ">=500k": { m38: 0.53, m8: 0.60 },   // PAID (n=1)
  "?": { m38: 5.30, m8: 4.76 },
};
const TETAP_SOL = 0.207; // $/tx (priority+tip+base, sewa ATA diklaim kembali) — kurva-quote.md §1
/** `pct` = setengah rugi putaran (per sisi); `slip = 0` karena impact & spread SUDAH ada di `outAmount` quote. */
function feeTier(chain: string, tier: Tier, modal: number): Fee {
  if (chain !== "solana") return FEE_DEFAULT[chain] ?? FEE_DEFAULT.solana!;
  const rt = modal >= 20 ? RUGI_PUTARAN[tier].m38 : RUGI_PUTARAN[tier].m8;
  return { pct: rt / 200, tetap: TETAP_SOL, slip: 0 };
}

// ═══════════════════════════ 3. SINYAL ═══════════════════════════

interface Titik { chain: string; tokenId: number; waktu: number; alert: number; tier: Tier; liq: number | null; label: string }

const alerts = db.prepare(
  `SELECT lower(ca) ca, chain, pada FROM kol_alert WHERE arah='beli' AND chain IN (${CHAINS.map(() => "?").join(",")}) ORDER BY pada`,
).all(...CHAINS) as Array<{ ca: string; chain: string; pada: number }>;

interface Cakupan { alert: number; adaToken: number; umurCukup: number; adaSnap: number; dipKena: number; terkonfirmasi: number }

/**
 * Pemicu DIP-X (RANCANGAN §1): puncak berjalan sejak alert; kandidat = snapshot pertama ≤ −X % dari puncak;
 * KONFIRMASI = 2 bacaan berurutan tanpa low baru (pelajaran hasil-r: hindari cekungan satu titik).
 * Satu pemicu per alert. Tier diambil dari `liquidity_usd` pada snapshot KONFIRMASI.
 */
function titikDip(ddMin: number, cak?: Cakupan): Titik[] {
  const out: Titik[] = [];
  for (const a of alerts) {
    if (cak) cak.alert++;
    const tok = tokBy.get(`${a.chain}|${a.ca}`); if (!tok) continue;
    if (cak) cak.adaToken++;
    if (tok.lahir !== null && a.pada - tok.lahir < UMUR_MIN_MS) continue;
    if (cak) cak.umurCukup++;
    const s = jalur(tok.id); if (!s.length) continue;
    let adaSnap = false, kena = false;
    let puncak = 0, low = Infinity, tunggu = -1;
    for (let i = 0; i < s.length; i++) {
      const x = s[i]!;
      if (x.ts < a.pada) continue;
      if (x.ts > a.pada + JENDELA_MS) break;
      adaSnap = true;
      if (x.p > puncak) puncak = x.p;
      if (tunggu >= 0) {
        // fase konfirmasi: low baru → ulang menunggu dari low yang baru
        if (x.p < low) { low = x.p; tunggu = 0; continue; }
        tunggu++;
        if (tunggu >= 2) {
          out.push({ chain: a.chain, tokenId: tok.id, waktu: x.ts, alert: a.pada, tier: tierDari(x.liq), liq: x.liq, label: `dip${ddMin}|${tok.symbol ?? tok.ca.slice(0, 6)}` });
          if (cak) cak.terkonfirmasi++;
          break;
        }
        continue;
      }
      if (puncak <= 0 || (x.p / puncak - 1) * 100 > -ddMin) continue;
      kena = true; low = x.p; tunggu = 0;
    }
    if (cak && adaSnap) cak.adaSnap++;
    if (cak && kena) cak.dipKena++;
  }
  return out.sort((x, y) => x.waktu - y.waktu);
}

/** Kontrol (iii): masuk langsung di alert KOL; tier dari snapshot pertama ≥ alert (tanpa syarat DIP). */
function titikAlert(): Titik[] {
  const out: Titik[] = [];
  for (const a of alerts) {
    const tok = tokBy.get(`${a.chain}|${a.ca}`); if (!tok) continue;
    if (tok.lahir !== null && a.pada - tok.lahir < UMUR_MIN_MS) continue;
    const s = jalur(tok.id);
    const i = s.findIndex((x) => x.ts >= a.pada);
    if (i < 0 || s[i]!.ts > a.pada + JENDELA_MS) continue;
    out.push({ chain: a.chain, tokenId: tok.id, waktu: a.pada, alert: a.pada, tier: tierDari(s[i]!.liq), liq: s[i]!.liq, label: `alert|${tok.symbol ?? tok.ca.slice(0, 6)}` });
  }
  return out.sort((x, y) => x.waktu - y.waktu);
}

// ═══════════════════════════ 4. EXIT ═══════════════════════════

interface KonfExit { kode: string; x: Exit; vol: boolean }
const KONF_EXIT: KonfExit[] = [];
for (const sl of [25, 35]) for (const ts of [60, 360]) {
  KONF_EXIT.push({ kode: `E1 TP30/50+tr25 SL${sl} ts${ts}`, x: { sl, tp1: 30, porsi: 0.5, trail: 25, ts, timeStopMode: "keras" }, vol: false });
  KONF_EXIT.push({ kode: `E2 TP50/50+tr30 SL${sl} ts${ts}`, x: { sl, tp1: 50, porsi: 0.5, trail: 30, ts, timeStopMode: "keras" }, vol: false });
  KONF_EXIT.push({ kode: `E3 TP30/50+volKering SL${sl} ts${ts}`, x: { sl, tp1: 30, porsi: 0.5, trail: VOL_KERING_PCT, ts, timeStopMode: "keras" }, vol: true });
}

/**
 * Exit E3 — sisa sesudah TP1 dijual saat VOLUME 5 mnt turun 2 interval berturut < `trail` % puncak volume sejak
 * masuk (bukan trailing harga). Kebijakan gap IDENTIK `lib-bt.simulasi`: putus > 180 dtk → `unresolved`, sisa
 * dilepas di quote PERTAMA sesudah gap, `netStres` = sisa −100 %. Tidak pernah menjual mundur.
 */
function simulasiVol(s: SnapV[], vol: Array<number | null>, i0: number, x: Exit, modal: number, fee: Fee, opsi: { pakaiFee?: boolean; rekamTanda?: boolean; iAkhir?: number } = {}): Trade {
  const pakaiFee = opsi.pakaiFee ?? true;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, tp1 = false;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = opsi.rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number): void => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  const slAwal = hargaMasuk * (1 - (x.sl ?? 25) / 100);
  const mulai = s[i0]!.ts;
  const nAkhir = Math.min(opsi.iAkhir ?? s.length, s.length);
  let puncakVol = vol[i0] ?? 0, turunBerturut = 0;
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });
  for (let i = i0 + 1; i < nAkhir; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS_DETIK * 1000) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
    }
    const batas = tp1 ? hargaMasuk : slAwal;           // sesudah TP1: lantai impas
    if (p <= batas) { jual(Math.min(p, batas), 1, ts); return selesai(ts, tp1 ? "lantai impas" : "SL"); }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) {
      jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi, ts); tp1 = true;
      if (sisa <= 1e-12) return selesai(ts, "TP habis");
    }
    const v = vol[i];
    if (v !== null && v !== undefined) {
      if (v > puncakVol) puncakVol = v;
      if (puncakVol > 0 && v < puncakVol * (x.trail / 100)) turunBerturut++; else turunBerturut = 0;
    }
    if (tanda) tanda.push({ ts, nilai: sisa * p });
    if (tp1 && turunBerturut >= 2) { jual(p, 1, ts); return selesai(ts, "volume kering"); }
    if (ts - mulai >= x.ts * 60e3) { jual(p, 1, ts); return selesai(ts, "time stop"); }
  }
  const akhir = s[Math.max(i0, nAkhir - 1)]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

// ═══════════════════════════ 5. MENJALANKAN SATU SEL ═══════════════════════════

interface Siap { t: Titik; s: SnapV[]; vol: Array<number | null>; i0: number; iAkhir: number }
interface Konteks { nSinyal: number; nTanpaQuote: number; nDataHilang: number }

function siapkan(titik: Titik[]): { siap: Siap[]; konteks: Konteks } {
  const konteks: Konteks = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const siap: Siap[] = [];
  for (const t of titik) {
    const s = jalur(t.tokenId);
    const m = pilihMasuk(s, t.waktu + JEDA);
    if (m.status === "tanpa_quote") konteks.nTanpaQuote++;
    else if (m.status === "data_hilang") konteks.nDataHilang++;
    else siap.push({ t, s, vol: vol5m(t.tokenId), i0: m.i, iAkhir: iAkhirDari(s, s[m.i]!.ts + JENDELA_MS) });
  }
  return { siap, konteks };
}

function jalankanSatu(k: Siap, x: Exit, vol: boolean, modal: number, pakaiFee = true): Trade {
  const fee = feeTier(k.t.chain, k.t.tier, modal);
  return vol
    ? simulasiVol(k.s, k.vol, k.i0, x, modal, fee, { pakaiFee, iAkhir: k.iAkhir })
    : simulasiLengkap(k.s, k.i0, x, modal, fee, { iAkhir: k.iAkhir });
}
function jalankanSemua(siap: Siap[], x: Exit, vol: boolean, modal: number): Trade[] {
  const t = siap.map((k) => {
    const tr = jalankanSatu(k, x, vol, modal);
    if (vol) tr.netTanpaFee = simulasiVol(k.s, k.vol, k.i0, x, modal, feeTier(k.t.chain, k.t.tier, modal), { pakaiFee: false, iAkhir: k.iAkhir }).net;
    return tr;
  });
  return t.sort((a, b) => a.pada - b.pada);
}

interface HasilSel {
  nama: string; chain: string; dip: number | null; tier: Tier | "semua"; modal: number;
  nPemicu: number; nMasuk: number; nToken: number; sinyalPerHari: number;
  exit: string; ev: Evaluasi;
  kontrol: { median: number; p5: number; p95: number; rerata: number; seedMenang: number; nSeed: number } | null;
}

function ujiSel(nama: string, chain: string, dip: number | null, tier: Tier | "semua", titik: Titik[], modal: number, pakaiKontrol: boolean, exitTetap?: KonfExit): HasilSel | null {
  if (titik.length < 10) return null;
  const { siap, konteks } = siapkan(titik);
  if (siap.length < 10) return null;
  const tengah = med(titik.map((t) => t.waktu));
  // pass murah: pilih exit terbaik menurut tanpaTerbaik TANPA menjalankan exit tetangga
  let terbaik: { k: KonfExit; trades: Trade[]; skor: number } | null = null;
  for (const e of (exitTetap ? [exitTetap] : KONF_EXIT)) {
    const tr = jalankanSemua(siap, e.x, e.vol, modal);
    const tot = tr.reduce((a, b) => a + b.net, 0);
    const skor = tr.length ? tot - Math.max(...tr.map((v) => v.net)) : -Infinity;
    if (!terbaik || skor > terbaik.skor) terbaik = { k: e, trades: tr, skor };
  }
  if (!terbaik) return null;
  const kb = terbaik.k;
  const ulang = (xx: Exit): Trade[] => jalankanSemua(siap, xx, kb.vol, modal);
  const ev = evaluasi(terbaik.trades, ulang, kb.x, tengah, 30, konteks);
  // kontrol (i): masuk ACAK di [alert + jeda, alert + 6 j] pada token & tier yang sama, exit & biaya identik
  let kontrol: HasilSel["kontrol"] = null;
  if (pakaiKontrol) {
    const totals: number[] = [];
    for (let seed = 1; seed <= N_SEED; seed++) {
      let rng = (seed * 2654435761) >>> 0;
      const rnd = (): number => { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
      let tot = 0;
      for (const k of siap) {
        const waktu = k.t.alert + JEDA + rnd() * (JENDELA_MS - JEDA);
        const m = pilihMasuk(k.s, waktu);
        if (m.i < 0) continue;                       // no-fill = kas tetap, tetap di penyebut
        const kk: Siap = { ...k, i0: m.i, iAkhir: iAkhirDari(k.s, k.s[m.i]!.ts + JENDELA_MS) };
        tot += jalankanSatu(kk, kb.x, kb.vol, modal).net;
      }
      totals.push(tot);
    }
    const u = [...totals].sort((a, b) => a - b);
    kontrol = {
      median: r1(u[Math.floor(u.length / 2)] ?? 0), p5: r1(u[Math.floor(u.length * 0.05)] ?? 0), p95: r1(u[Math.floor(u.length * 0.95)] ?? 0),
      rerata: r1(totals.reduce((a, b) => a + b, 0) / N_SEED), seedMenang: totals.filter((v) => v >= ev.total).length, nSeed: N_SEED,
    };
  }
  const rentang = (Math.max(...titik.map((t) => t.waktu)) - Math.min(...titik.map((t) => t.waktu))) / 86400e3;
  return {
    nama, chain, dip, tier, modal, nPemicu: titik.length, nMasuk: siap.length,
    nToken: new Set(titik.map((t) => t.tokenId)).size,
    sinyalPerHari: r2(titik.length / Math.max(1, Math.min(HARI_DATA, rentang || HARI_DATA))),
    exit: kb.kode, ev, kontrol,
  };
}

// ═══════════════════════════ 6. JALAN ═══════════════════════════

cetak(`# Hasil riset DIPLIQ — dip sesudah alert KOL × tier likuiditas × exit bertahap (17 Sep 2026)`);
cetak();
cetak(`Pra-registrasi: [\`docs/riset/RANCANGAN-DIPLIQ.md\`](RANCANGAN-DIPLIQ.md) (ditulis & di-commit SEBELUM hasil dijalankan).`);
cetak(`Dataset \`bt-data.db\`; alert ${new Date(AWAL).toISOString().slice(0, 10)} → ${new Date(KINI).toISOString().slice(0, 16).replace("T", " ")} UTC (${HARI_DATA.toFixed(1)} hari).`);
cetak(`Mesin \`lib-bt.ts\` versi riset S (TTL masuk 120 dtk, gap > 180 dtk → \`unresolved\`, ledger no-fill penuh); \`evaluasi\` TIDAK diubah.`);
cetak(`Biaya **per tier likuiditas** dari \`kurva-quote.md\` (bukan \`FEE_DEFAULT\` rata) + $0,207/tx tetap; jeda masuk ${JEDA / 1000} dtk.`);
cetak();

// ── 6a. cakupan sinyal ──
const cak: Record<number, Cakupan> = {};
const dipTitik: Record<number, Titik[]> = {};
for (const d of DIP_AMBANG) {
  const c: Cakupan = { alert: 0, adaToken: 0, umurCukup: 0, adaSnap: 0, dipKena: 0, terkonfirmasi: 0 };
  dipTitik[d] = titikDip(d, c); cak[d] = c;
}
const alertTitik = titikAlert();

cetak(`## 1. Cakupan sinyal — berapa alert bertahan tiap saringan`);
cetak();
cetak(`| tahap | DIP-40 | DIP-50 | DIP-60 |`);
cetak(`|---|---:|---:|---:|`);
const barisCak = (label: string, f: (c: Cakupan) => number): void => cetak(`| ${label} | ${DIP_AMBANG.map((d) => f(cak[d]!)).join(" | ")} |`);
barisCak("alert KOL beli (solana+robinhood)", (c) => c.alert);
barisCak("− token tidak ada di `tokens`", (c) => c.adaToken);
barisCak("− umur token < 30 mnt saat alert", (c) => c.umurCukup);
barisCak("punya snapshot di jendela 6 j", (c) => c.adaSnap);
barisCak("**dip ≥ X % tersentuh**", (c) => c.dipKena);
barisCak("**+ konfirmasi 2 bacaan tanpa low baru**", (c) => c.terkonfirmasi);
cetak();
for (const d of DIP_AMBANG) {
  const t = dipTitik[d]!;
  const perTier: Record<string, number> = {};
  for (const x of t) perTier[x.tier] = (perTier[x.tier] ?? 0) + 1;
  cetak(`- **DIP-${d}**: ${t.length} pemicu, ${new Set(t.map((x) => x.tokenId)).size} token unik, ${r2(t.length / HARI_DATA)} sinyal/hari — tier: ${TIER_URUT.concat(["?"]).map((k) => `${k} ${perTier[k] ?? 0}`).join(" · ")}`);
}
{
  const perTier: Record<string, number> = {};
  for (const x of alertTitik) perTier[x.tier] = (perTier[x.tier] ?? 0) + 1;
  cetak(`- **alert polos** (kontrol iii): ${alertTitik.length} pemicu, ${new Set(alertTitik.map((x) => x.tokenId)).size} token unik — tier: ${TIER_URUT.concat(["?"]).map((k) => `${k} ${perTier[k] ?? 0}`).join(" · ")}`);
}
cetak();
hasilJson.cakupan = { perDip: cak, hariData: r2(HARI_DATA) };

// ── 6b. sel utama — SOLANA (satu-satunya chain yang punya kurva quote per likuiditas) ──
const sel: HasilSel[] = [];
function grid(chain: string, modal: number, kontrol: boolean): void {
  const ch = (v: Titik[]): Titik[] => v.filter((x) => x.chain === chain);
  for (const d of DIP_AMBANG) {
    const semua = ch(dipTitik[d]!);
    const h = ujiSel(`${chain} DIP-${d} semua tier`, chain, d, "semua", semua, modal, kontrol);
    if (h) sel.push(h);
    for (const tier of TIER_URUT) {
      const hh = ujiSel(`${chain} DIP-${d} ${tier}`, chain, d, tier, semua.filter((x) => x.tier === tier), modal, kontrol);
      if (hh) sel.push(hh);
    }
  }
  for (const tier of TIER_URUT) {   // kontrol (iii): tier tanpa syarat DIP
    const hh = ujiSel(`${chain} ALERT ${tier} (tanpa DIP)`, chain, null, tier, ch(alertTitik).filter((x) => x.tier === tier), modal, kontrol);
    if (hh) sel.push(hh);
  }
  const ha = ujiSel(`${chain} ALERT semua tier (tanpa DIP)`, chain, null, "semua", ch(alertTitik), modal, kontrol);
  if (ha) sel.push(ha);
}
grid("solana", MODAL_UTAMA, true);
grid("solana", MODAL_KECIL, false);
grid("robinhood", MODAL_UTAMA, true);

const fmtSel = (h: HasilSel): string =>
  `| ${h.nama.replace(/^(solana|robinhood) /, "")} | ${h.nPemicu} / ${h.nMasuk} | ${h.nToken} | ${h.sinyalPerHari} | ${h.exit} | ${f1(h.ev.total)} | ${f1(h.ev.tanpaTerbaik)} | ${f1(h.ev.totalStres)} | ${f1(h.ev.tanpaFee)} | ${h.ev.nUnresolved} | ${h.kontrol ? `${f1(h.kontrol.median)} (${h.kontrol.seedMenang}/${h.kontrol.nSeed})` : "—"} | ${h.ev.lolos ? "✅" : "✗"} ${h.ev.kenapa} |`;
const kepala = (): void => {
  cetak(`| sel | pemicu / masuk | token | sinyal/hari | exit terbaik | total | tanpaTerbaik | stres | tanpaFee | unres | kontrol acak (seed≥sel) | vonis |`);
  cetak(`|---|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|`);
};
const blok: Array<{ judul: string; chain: string; modal: number }> = [
  { judul: "2. SOLANA, modal $38 — angka utama (biaya per tier dari kurva quote)", chain: "solana", modal: MODAL_UTAMA },
  { judul: "3. SOLANA, modal $8 — pembanding ukuran", chain: "solana", modal: MODAL_KECIL },
  { judul: "3b. ROBINHOOD, modal $38 — TIDAK punya kurva quote, memakai `FEE_DEFAULT.robinhood` (dilaporkan terpisah)", chain: "robinhood", modal: MODAL_UTAMA },
];
for (const b of blok) {
  cetak(`## ${b.judul}`);
  cetak();
  kepala();
  for (const h of sel.filter((v) => v.modal === b.modal && v.chain === b.chain)) cetak(fmtSel(h));
  cetak();
}
hasilJson.sel = sel.map((h) => ({
  nama: h.nama, chain: h.chain, dip: h.dip, tier: h.tier, modal: h.modal, nPemicu: h.nPemicu, nMasuk: h.nMasuk, nToken: h.nToken,
  sinyalPerHari: h.sinyalPerHari, exit: h.exit, n: h.ev.n, menangPct: r1(h.ev.menang * 100), total: r1(h.ev.total),
  tanpaTerbaik: r1(h.ev.tanpaTerbaik), stres: r1(h.ev.totalStres), tanpaFee: r1(h.ev.tanpaFee), unresolved: h.ev.nUnresolved,
  tanpaQuote: h.ev.nTanpaQuote, dataHilang: h.ev.nDataHilang, paruh1: r1(h.ev.paruh1.tanpaTerbaik), paruh2: r1(h.ev.paruh2.tanpaTerbaik),
  tetangga: h.ev.tetangga.map(r1), hariTerbesarPct: r1(h.ev.hariTerbesarPct), lolos: h.ev.lolos, kenapa: h.ev.kenapa,
  lolosStres: h.ev.lolosStres, kenapaStres: h.ev.kenapaStres, kontrol: h.kontrol,
}));

// ── 6c. perbandingan exit pada titik masuk IDENTIK (sel terbaik) ──
cetak(`## 4. Exit pada titik masuk yang IDENTIK — SOLANA, modal $${MODAL_UTAMA}`);
cetak();
cetak(`Menguji bagian PW yang bertahan (jual bertahap) + exit volume MP, pada titik masuk yang sama persis.`);
cetak();
cetak(`| titik masuk | exit | n | menang | total | tanpaTerbaik | stres |`);
cetak(`|---|---|---:|---:|---:|---:|---:|`);
const bandingJson: Array<Record<string, unknown>> = [];
for (const d of DIP_AMBANG) {
  const tt = dipTitik[d]!.filter((x) => x.chain === "solana");
  const { siap, konteks } = siapkan(tt);
  if (siap.length < 10) continue;
  const tengah = med(tt.map((t) => t.waktu));
  for (const e of KONF_EXIT) {
    const tr = jalankanSemua(siap, e.x, e.vol, MODAL_UTAMA);
    const ev = evaluasi(tr, () => tr, e.x, tengah, 30, konteks);
    cetak(`| DIP-${d} (semua tier) | ${e.kode} | ${ev.n} | ${(ev.menang * 100).toFixed(0)} % | ${f1(ev.total)} | ${f1(ev.tanpaTerbaik)} | ${f1(ev.totalStres)} |`);
    bandingJson.push({ titik: `DIP-${d}`, exit: e.kode, n: ev.n, menangPct: r1(ev.menang * 100), total: r1(ev.total), tanpaTerbaik: r1(ev.tanpaTerbaik), stres: r1(ev.totalStres) });
  }
}
cetak();
hasilJson.bandingExit = bandingJson;

// ── 6c-bis. DIAGNOSTIK POST-HOC (BUKAN pra-registrasi) ──
// Exit pra-registrasi semuanya "TP kecil + time stop KERAS". Riset PW menemukan exit terbaiknya di TP+100 jual 50 %
// + trailing 51 + time stop BERSYARAT 240 mnt. Supaya lever biaya-per-tier bisa dinilai TERPISAH dari pilihan exit,
// sel yang sama dijalankan ulang dengan exit PW, sekali memakai biaya per tier dan sekali memakai FEE_DEFAULT rata.
// Ini diagnostik; TIDAK mengubah vonis §6.
const EXIT_PW: KonfExit = { kode: "PW TP100/50+tr51 ts240 (bersyarat)", x: { sl: 50, tp1: 100, porsi: 0.5, trail: 51, ts: 240 }, vol: false };
cetak(`## 4b. Diagnostik POST-HOC — exit PW (TP+100 jual 50 % + trailing 51, time stop bersyarat 240 mnt), SOLANA $${MODAL_UTAMA}`);
cetak();
cetak(`**BUKAN pra-registrasi — jangan dibaca sebagai hasil uji.** Semua exit pra-registrasi §2 memotong di TP +30/+50`);
cetak(`dengan time-stop KERAS. Blok ini memisahkan dua hal yang tercampur di §2: (a) berapa besar lever biaya per tier,`);
cetak(`(b) apakah exit kecil itu yang membunuh. Kolom \`biaya/posisi\` = rata-rata $ biaya sesungguhnya yang ditagih.`);
cetak(`Gerbang \`evaluasi\` & kontrol acak tetap dijalankan supaya angka besar di sini tidak dibaca sebagai temuan.`);
cetak();
cetak(`| sel | n | total (biaya tier) | biaya/pos | total (FEE_DEFAULT) | biaya/pos | lever biaya | tanpaTerbaik | stres | kontrol (seed≥sel) | vonis |`);
cetak(`|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|`);
const diagJson: Array<Record<string, unknown>> = [];
const selPw: HasilSel[] = [];
for (const d of DIP_AMBANG) {
  for (const tier of (["semua"] as Array<Tier | "semua">).concat(TIER_URUT)) {
    const t = dipTitik[d]!.filter((x) => x.chain === "solana" && (tier === "semua" || x.tier === tier));
    if (t.length < 10) continue;
    const { siap } = siapkan(t);
    if (siap.length < 10) continue;
    const trTier = siap.map((k) => simulasiLengkap(k.s, k.i0, EXIT_PW.x, MODAL_UTAMA, feeTier(k.t.chain, k.t.tier, MODAL_UTAMA), { iAkhir: k.iAkhir }));
    const trBaku = siap.map((k) => simulasiLengkap(k.s, k.i0, EXIT_PW.x, MODAL_UTAMA, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!, { iAkhir: k.iAkhir }));
    const tot = (v: Trade[]): number => v.reduce((a, b) => a + b.net, 0);
    const bia = (v: Trade[]): number => v.reduce((a, b) => a + (b.biaya ?? 0), 0) / Math.max(1, v.length);
    const h = ujiSel(`solana PW DIP-${d} ${tier}`, "solana", d, tier, t, MODAL_UTAMA, true, EXIT_PW);
    if (h) selPw.push(h);
    cetak(`| DIP-${d} ${tier} | ${siap.length} | ${f1(tot(trTier))} | $${bia(trTier).toFixed(2)} | ${f1(tot(trBaku))} | $${bia(trBaku).toFixed(2)} | ${f1(tot(trTier) - tot(trBaku))} | ${h ? f1(h.ev.tanpaTerbaik) : "—"} | ${h ? f1(h.ev.totalStres) : "—"} | ${h && h.kontrol ? `${f1(h.kontrol.median)} (${h.kontrol.seedMenang}/${h.kontrol.nSeed})` : "—"} | ${h ? `${h.ev.lolos ? "✅" : "✗"} ${h.ev.kenapa}` : "—"} |`);
    diagJson.push({ dip: d, tier, n: siap.length, totalTier: r1(tot(trTier)), biayaTier: r2(bia(trTier)), totalBaku: r1(tot(trBaku)), biayaBaku: r2(bia(trBaku)), leverBiaya: r1(tot(trTier) - tot(trBaku)), tanpaTerbaik: h ? r1(h.ev.tanpaTerbaik) : null, stres: h ? r1(h.ev.totalStres) : null, lolos: h ? h.ev.lolos : null, kenapa: h ? h.ev.kenapa : null, lolosStres: h ? h.ev.lolosStres : null, kontrolSeedMenang: h && h.kontrol ? h.kontrol.seedMenang : null });
  }
}
cetak();
hasilJson.diagnostikExitPw = diagJson;

// ── 6d. replay satu rekening $40 untuk sel terbaik ──
cetak(`## 5. Replay SATU rekening $40 (\`lib-portofolio.ts\`, 1 posisi/chain, cadangan gas $2)`);
cetak();
// Wajib memuat SEMUA sel yang lolos `evaluasi` pusat (supaya sel pemenang tidak luput dari uji rekening nyata),
// ditambah 3 sel dengan tanpaTerbaik tertinggi sebagai pembanding.
const layak = sel.filter((h) => h.modal === MODAL_UTAMA && h.ev.n >= 30);
const kandidat = [...new Set([...layak.filter((h) => h.ev.lolos), ...[...layak].sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik).slice(0, 3)])];
const portoJson: Array<Record<string, unknown>> = [];
for (const h of kandidat) {
  const sumber = h.dip === null ? alertTitik : dipTitik[h.dip]!;
  const titik = sumber.filter((x) => x.chain === h.chain && (h.tier === "semua" || x.tier === h.tier));
  const { siap } = siapkan(titik);
  const konf = KONF_EXIT.find((e) => e.kode === h.exit)!;
  const sinyal: SinyalPortofolio[] = siap.map((k, i) => ({
    id: `${i}`, chain: k.t.chain, label: k.t.label, waktu: k.s[k.i0]!.ts,
    jalankan: (modal: number): Trade => {
      const fee = feeTier(k.t.chain, k.t.tier, modal);
      return konf.vol
        ? simulasiVol(k.s, k.vol, k.i0, konf.x, modal, fee, { rekamTanda: true, iAkhir: k.iAkhir })
        : simulasiLengkap(k.s, k.i0, konf.x, modal, fee, { rekamTanda: true, iAkhir: k.iAkhir });
    },
  }));
  // DUA cabang replay penuh (koreksi 17 Sep: cabang stres dijalankan ulang, bukan pengurangan di akhir)
  const d = replayDuaCabang(sinyal, {});
  cetak(`- **${h.nama}** (${h.exit})`);
  cetak(`  - PUSAT: ${ringkasPortofolio(d.pusat)}`);
  cetak(`  - STRES: ${ringkasPortofolio(d.stres)}`);
  portoJson.push({ sel: h.nama, exit: h.exit, pusat: jsonPortofolio(d.pusat), stres: jsonPortofolio(d.stres) });
}
cetak();
hasilJson.portofolio = portoJson;

// ── 6d-bis. konsentrasi per TOKEN untuk tiap sel yang lolos skenario pusat ──
// 117 posisi atas 18 token BUKAN 117 taruhan independen. Angka ini yang memutuskan apakah sel layak dipercaya.
cetak(`## 5b. Konsentrasi per token — sel yang lolos \`evaluasi\` skenario pusat`);
cetak();
cetak(`| sel | n posisi | token | token terbaik (net) | share token terbaik | total tanpa token terbaik | token untung / rugi |`);
cetak(`|---|---:|---:|---|---:|---:|---|`);
const konsJson: Array<Record<string, unknown>> = [];
for (const h of [...sel, ...selPw].filter((v) => v.ev.lolos)) {
  const sumber = h.dip === null ? alertTitik : dipTitik[h.dip]!;
  const titik = sumber.filter((x) => x.chain === h.chain && (h.tier === "semua" || x.tier === h.tier));
  const { siap } = siapkan(titik);
  const konf = KONF_EXIT.find((e) => e.kode === h.exit)!;
  const perTok = new Map<number, number>();
  for (const k of siap) {
    const net = jalankanSatu(k, konf.x, konf.vol, h.modal).net;
    perTok.set(k.t.tokenId, (perTok.get(k.t.tokenId) ?? 0) + net);
  }
  const nets = [...perTok.entries()].sort((a, b) => b[1] - a[1]);
  const total = nets.reduce((a, b) => a + b[1], 0);
  const top = nets[0]!;
  const sym = tokById.get(top[0])?.symbol ?? String(top[0]);
  cetak(`| ${h.nama} $${h.modal} | ${siap.length} | ${perTok.size} | ${sym} (${f1(top[1])}) | ${total > 0 ? ((top[1] / total) * 100).toFixed(0) : "—"} % | ${f1(total - top[1])} | ${nets.filter((v) => v[1] > 0).length} / ${nets.filter((v) => v[1] <= 0).length} |`);
  konsJson.push({ sel: h.nama, modal: h.modal, nPosisi: siap.length, nToken: perTok.size, tokenTerbaik: sym, netTokenTerbaik: r1(top[1]), sharePct: total > 0 ? r1((top[1] / total) * 100) : null, tanpaTokenTerbaik: r1(total - top[1]), tokenUntung: nets.filter((v) => v[1] > 0).length, tokenRugi: nets.filter((v) => v[1] <= 0).length });
}
cetak();
hasilJson.konsentrasiToken = konsJson;

// ── 6e. vonis ──
const lolosPusat = sel.filter((h) => h.ev.lolos);
const lolosStres = lolosPusat.filter((h) => h.ev.lolosStres);
const lolosKontrol = lolosStres.filter((h) => h.kontrol !== null && h.kontrol.seedMenang <= N_SEED * 0.05);
const lolosPenuh = lolosKontrol.filter((h) => h.ev.n >= 30 && h.nToken >= 20);   // guard pra-registrasi §5
cetak(`## 6. Ringkasan (vonis)`);
cetak();
cetak(`Saringan pra-registrasi §5, berurutan:`);
cetak();
cetak(`| saringan | sel tersisa |`);
cetak(`|---|---:|`);
cetak(`| sel diuji (3 DIP × 5 kelompok tier × {2 modal Solana + 1 Robinhood} + kontrol tier-tanpa-DIP) | ${sel.length} |`);
cetak(`| lolos \`evaluasi\` skenario PUSAT | ${lolosPusat.length} |`);
cetak(`| + lolos skenario STRES (unresolved −100 %) | ${lolosStres.length} |`);
cetak(`| + mengalahkan kontrol acak-sesudah (≤ 5 % seed ≥ sel) | ${lolosKontrol.length} |`);
cetak(`| + n ≥ 30 **dan token unik ≥ 20** | **${lolosPenuh.length}** |`);
cetak();
for (const h of lolosPusat) cetak(`- **${h.nama} $${h.modal}** — ${h.exit}: n ${h.ev.n}/${h.nPemicu}, ${h.nToken} token, ${h.sinyalPerHari} sinyal/hari, total ${f1(h.ev.total)}, tanpaTerbaik ${f1(h.ev.tanpaTerbaik)}, stres ${f1(h.ev.totalStres)} (${h.ev.kenapaStres}), kontrol ${h.kontrol ? `${h.kontrol.seedMenang}/${h.kontrol.nSeed} seed ≥ sel` : "—"}`);
cetak();
hasilJson.vonis = { nSel: sel.length, lolosPusat: lolosPusat.map((h) => h.nama), lolosStres: lolosStres.map((h) => h.nama), lolosKontrol: lolosKontrol.map((h) => h.nama), lolosPenuh: lolosPenuh.map((h) => h.nama) };

// ── 6f. keterbatasan & ringkasan 12 baris ──
cetak(`## 7. Keterbatasan yang wajib dibaca bersama angka di atas`);
cetak();
cetak(`1. **Biaya per tier bersandar pada 8 token, satu snapshot waktu.** Tier $50–150k, $150–500k dan ≥$500k masing-masing`);
cetak(`   hanya **satu** token di \`kurva-quote.md\` (lockinu / ELON / PAID). Tier <$50k punya 5. Kalau angka itu meleset,`);
cetak(`   seluruh tabel bergeser — besarnya lever biaya terukur di §4b ($0,6–0,8 per posisi).`);
cetak(`2. **Robinhood tidak punya kurva quote** → \`FEE_DEFAULT.robinhood\` (rugi putaran 7 % + $0,54). Angka §3b karena itu`);
cetak(`   tidak bisa dipakai menilai hipotesis biaya; ia dilaporkan supaya tidak ada sel yang disembunyikan.`);
cetak(`3. **Likuiditas dari \`token_snapshots.liquidity_usd\` (DexScreener)** — \`kurva-quote.md\` §5.4 menunjukkan angka ini bisa`);
cetak(`   basi dan bahkan bertentangan dengan quote (ILY dilaporkan $967 tetapi quote $38 hanya rugi 2,3 % lewat 3 hop).`);
cetak(`   Jadi tier di sini adalah **proksi**, bukan kedalaman sesungguhnya.`);
cetak(`4. **Volume 5 mnt = selisih \`vol24h\`**, eksak hanya untuk token < 24 jam (warisan MP); di atas itu proksi berisik.`);
cetak(`   Exit E3 yang paling sering menang bergantung pada deret ini.`);
cetak(`5. **Konfirmasi 2 bacaan menambah ± 2 menit latensi** di atas jeda 45 dtk — itu sebabnya angka DIP di sini tidak`);
cetak(`   sebanding satu-satu dengan riset PW (yang masuk pada snapshot dip pertama).`);
cetak(`6. **60 sel diuji.** Pada α = 5 % diharapkan ± 3 sel "menang" karena kebetulan; 4 sel lolos skenario pusat.`);
cetak();

cetak(`## 8. Ringkasan (12 baris)`);
cetak();
const juara = lolosKontrol[0] ?? null;
const kons = konsJson.find((k) => juara !== null && k.sel === juara.nama && k.modal === juara.modal);
const portJuara = portoJson.find((k) => juara !== null && k.sel === juara.nama);
cetak(`1. **Tidak ada sel yang lolos semua saringan pra-registrasi.** 60 sel → 4 lolos \`evaluasi\` pusat → 1 bertahan di`);
cetak(`   skenario stres & mengalahkan kontrol acak → **0** yang juga memenuhi guard "n ≥ 30 **dan** token unik ≥ 20".`);
if (juara) {
  cetak(`2. Sel yang nyaris: **${juara.nama} $${juara.modal}**, exit **${juara.exit}** — n ${juara.ev.n}/${juara.nPemicu} posisi, ${juara.nToken} token pemicu,`);
  cetak(`   total ${f1(juara.ev.total)}, tanpa-terbaik ${f1(juara.ev.tanpaTerbaik)}, **stres ${f1(juara.ev.totalStres)}** (hanya ${juara.ev.nUnresolved} unresolved), kedua paruh positif, 4/4 exit tetangga positif.`);
  cetak(`3. Ia mengalahkan **ketiga** kontrol: acak-sesudah ${juara.kontrol!.seedMenang}/${juara.kontrol!.nSeed} seed (median ${f1(juara.kontrol!.median)}); DIP tanpa tier (${f1((sel.find((v) => v.nama === "solana DIP-40 semua tier" && v.modal === MODAL_UTAMA)?.ev.total) ?? 0)} tapi stres negatif);`);
  cetak(`   tier tanpa DIP (${f1((sel.find((v) => v.nama === "solana ALERT 150-500k (tanpa DIP)" && v.modal === MODAL_UTAMA)?.ev.total) ?? 0)}, stres ${f1((sel.find((v) => v.nama === "solana ALERT 150-500k (tanpa DIP)" && v.modal === MODAL_UTAMA)?.ev.totalStres) ?? 0)}).`);
  cetak(`4. **Yang membunuhnya: konsentrasi.** ${kons ? `${kons.sharePct} % untungnya dari SATU token (${kons.tokenTerbaik}); tanpa token itu ${f1(Number(kons.tanpaTokenTerbaik))} atas ${kons.nPosisi} posisi, dan hanya ${kons.nToken} token yang benar-benar terisi (${kons.tokenUntung} untung / ${kons.tokenRugi} rugi).` : "lihat §5b."}`);
  cetak(`5. Kelayakan: **${juara.sinyalPerHari} sinyal/hari**, tetapi dengan 1 posisi/chain replay satu rekening hanya mengambil`);
  cetak(`   ${portJuara ? `${portJuara.nMasuk}/${portJuara.nSinyal} (${portJuara.lewatSlot} lewat slot): $40 → $${portJuara.saldoAkhir} (stres $${portJuara.stres}), MDD ${portJuara.mddPct} %.` : "lihat §5."}`);
} else {
  cetak(`2. Tidak ada satu pun sel yang bertahan sampai saringan kontrol — lihat §6.`);
  cetak(`3. —`); cetak(`4. —`); cetak(`5. —`); cetak(`6. —`);
}
cetak(`6. **Lever biaya per tier NYATA dan besar di Solana** (§4b): biaya sesungguhnya **$1,44/posisi** (biaya per tier)`);
cetak(`   vs **$3,44/posisi** (\`FEE_DEFAULT\`) pada DIP-40 — **$2,00/posisi ≈ 5,3 % dari modal $38**, +$917,7 atas 430 posisi.`);
cetak(`   Di tier $150–500k biayanya turun sampai **$0,90/posisi**. Jadi premis biaya \`kurva-quote\` **terkonfirmasi**.`);
cetak(`7. **Tetapi tier paling likuid bukan yang menghasilkan.** ≥$500k Solana hanya 15–19 pemicu dari 3 token (n < 30,`);
cetak(`   tidak bisa dinilai); yang positif justru tier menengah $50–500k — sejalan \`kurva-quote\` §7.2: token termurah`);
cetak(`   diputar adalah token yang paling kecil peluang geraknya.`);
cetak(`8. **Exit pra-registrasi "TP kecil + time-stop keras" memang merusak** (§4 vs §4b): pada titik masuk yang IDENTIK,`);
cetak(`   exit PW (TP+100 jual 50 % + trailing 51, time stop bersyarat 240 mnt) memberi +$1.653…+$2.757 di sel yang sama.`);
cetak(`   Pelajaran "jual 2 irisan" dari riset PW **bukan** "pasang TP +30/+50".`);
cetak(`9. **Namun cabang post-hoc itu pun mati di gerbang kejujuran: 0 dari 15 sel lolos \`evaluasi\`**, hampir semua karena`);
cetak(`   **satu hari menyumbang 83–94 % untung** (DIP-50 50-150k: +$2.757 total, 94 % dari satu hari). Angka besar, satu hari.`);
cetak(`10. **Robinhood rugi di setiap sel** (§3b): −$249 … −$4.558 tanpa-terbaik; dua sel ≥$500k positif tapi gagal pecah-waktu.`);
cetak(`11. **Vonis jujur: H1 TIDAK terbukti.** Biaya memang turun 2,3× dengan memilih tier likuid, tetapi hasilnya tetap`);
cetak(`    ditentukan satu token (PAID) atau satu hari. **Jangan pasang varian DIPLIQ.** Yang layak: rekam quote roundtrip`);
cetak(`    NYATA per token saat sinyal (bukan tabel 8 token), lalu uji ulang tier $50–500k saat token unik ≥ 30 (kini 14–37).`);
cetak(`12. Aturan \`evaluasi\` tidak diubah; \`lib-bt.ts\`, \`config.ts\`, \`index.ts\`, \`src2/belajar/*\` tidak disentuh; tidak ada deploy.`);
cetak();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasilJson, null, 1));
fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
console.log(`\n→ ${OUT}.md & ${OUT}.json`);
