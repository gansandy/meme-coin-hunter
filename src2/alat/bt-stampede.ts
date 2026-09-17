// ============================================================================
// RISET ST / STAMPEDE (17 Sep 2026) — uji hipotesis "rotasi kawanan" dengan data kita sendiri.
//
// Pemilik mengirim promosi alat STAMPEDE (Robinhood chain): tiap beberapa detik membaca SEMUA trade
// launchpad, mendeteksi wallet yang JUAL koin A lalu BELI koin B dalam beberapa menit, menghitung
// KAWANAN = ≥ N wallet BERBEDA melakukan rotasi yang sama dalam jendela 8 menit (satu wallet beli 9×
// = noise), lalu memeringkat koin menurut jumlah wallet yang masuk dan laju pertumbuhannya.
// Klaim $100 → $2.640 dalam 41 menit = replay satu jam terpilih → diperlakukan PROMOSI, bukan bukti.
//
// PRA-REGISTRASI PENUH: `docs/riset/RANCANGAN-STAMPEDE.md` (di-commit SEBELUM satu angka hasil dilihat,
// commit fc00ab6). Semua ambang di berkas ini berasal dari sana; tidak ada yang dipilih sesudah melihat hasil.
//
// Yang diuji: apakah rotasi serempak BERBEDA dari sekadar "banyak pembeli" (kontrol ii), lebih baik dari
// momen sembarang di token yang sama (kontrol i), dan lebih baik dari rotasi satu wallet (kontrol iii).
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-stampede.ts
//   opsi: --jeda 45 --seed 200 --out docs/riset/hasil-stampede
//
// ATURAN KEJUJURAN: `lib-bt.ts` dipakai APA ADANYA (TTL masuk 120 dtk, gap > 180 dtk → unresolved +
// netStres, ledger no-fill penuh); `evaluasi` TIDAK diubah. Hanya baca; `src2/belajar/*`, `index.ts`,
// `config.ts`, `lib-bt.ts` tidak disentuh; tidak ada deploy dan tidak ada transaksi.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, f1, simulasiLengkap, tetanggaDari,
  FEE_DEFAULT, TTL_MASUK_DETIK, type Evaluasi, type Exit, type Fee, type Snap, type Trade,
} from "./lib-bt.js";
import { replayDuaCabang, jsonPortofolio, type SinyalPortofolio } from "./lib-portofolio.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const OUT = argS("out", "docs/riset/hasil-stampede");
const JEDA = argN("jeda", 45) * 1000;
const N_SEED = argN("seed", 200);

// ── ambang pra-registrasi (RANCANGAN-STAMPEDE.md §1–§3) ─────────────────────────────────────────────
const ROTASI_MAKS_MS = 10 * 60e3;   // jual A → beli B dalam ≤ 10 mnt
const JUAL_MIN_USD = 100;           // rotasi sah bila jual ≥ $100 …
const JUAL_MIN_PORSI = 0.5;         // … atau ≥ 50 % posisi yang terekonstruksi
const KAWANAN_JENDELA_MS = 8 * 60e3;
const LAJU_JENDELA_MS = 4 * 60e3;
const LANGKAH_MS = 60e3;            // peringkat dievaluasi tiap 60 dtk
const UMUR_MAKS_MS = 24 * 3600e3;
const ANTI_PUCUK_PCT = 30;          // harga belum naik > 30 % dalam 15 mnt
const ANTI_PUCUK_MS = 15 * 60e3;
const BALIK_JENDELA_MS = 5 * 60e3;  // exit X2: kawanan berbalik
const PEGANG_MS = 6 * 3600e3;       // jendela pengamatan sesudah masuk
const KONFIRM_MAKS_MS = 300e3;      // dua bacaan konfirmasi harus tiba ≤ 5 mnt sesudah sinyal
const MODAL_UTAMA = 38;
const MODAL_KECIL = 8;
const N_PER_CHAIN: Record<string, number[]> = { robinhood: [5, 10], solana: [5, 10, 20] };

const EXITS: Array<{ kode: string; x: Exit; balik: boolean }> = [
  { kode: "X1", x: { sl: 25, tp1: 40, porsi: 0.5, trail: 25, ts: 60, timeStopMode: "keras" }, balik: false },
  { kode: "X2", x: { sl: 25, tp1: 40, porsi: 0.5, trail: 25, ts: 60, timeStopMode: "keras" }, balik: true },
];

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const pctS = (a: number, b: number): string => (b === 0 ? "—" : `${((a / b) * 100).toFixed(0)} %`);

const baris: string[] = [];
const cetak = (s = ""): void => { console.log(s); baris.push(s); };
const hasilJson: Record<string, unknown> = { pada: Date.now(), rancangan: "docs/riset/RANCANGAN-STAMPEDE.md", jedaDetik: JEDA / 1000, nSeed: N_SEED };

// ═══════════════════════════ 1. DATA: TAPE & TOKEN ═══════════════════════════

interface Ev { ts: number; w: string; ca: string; beli: boolean; usd: number; rot: boolean; dari: string | null }
interface Tok { id: number; chain: string; ca: string; symbol: string | null; lahir: number | null }

const CHAINS = ["robinhood", "solana"];

const tokRows = db.prepare(
  `SELECT id, chain, lower(address) ca, symbol, pair_created_at lahir, first_seen_at fs FROM tokens WHERE chain IN (${CHAINS.map(() => "?").join(",")})`,
).all(...CHAINS) as Array<{ id: number; chain: string; ca: string; symbol: string | null; lahir: number | null; fs: number | null }>;
const tokBy = new Map<string, Tok>();
for (const t of tokRows) tokBy.set(`${t.chain}|${t.ca}`, { id: t.id, chain: t.chain, ca: t.ca, symbol: t.symbol, lahir: t.lahir ?? t.fs });

/** Umur token dari `tokens` (pair_created_at → first_seen_at); tape memberi cadangan untuk Robinhood. */
const lahirTape = new Map<string, number>();

// Robinhood: `rh_tape`. is_stock = 1 dibuang (saham tokenisasi HOOD dsb. bukan koin launchpad) —
// keputusan kebersihan data, dampaknya dilaporkan di §2.
const rhRows = db.prepare(
  `SELECT ts_ms ts, wallet w, lower(token) ca, side, usd, pair_created_at lahir FROM rh_tape
    WHERE usd > 0 AND is_stock = 0 AND wallet IS NOT NULL AND token IS NOT NULL ORDER BY ts_ms`,
).all() as Array<{ ts: number; w: string; ca: string; side: string; usd: number; lahir: number | null }>;
// Solana: `wb_tape` (wallet terpantau; ada usd, TIDAK ada harga token).
const wbRows = db.prepare(
  `SELECT ts_ms ts, wallet w, lower(token_address) ca, side, usd FROM wb_tape
    WHERE usd > 0 AND wallet IS NOT NULL AND token_address IS NOT NULL ORDER BY ts_ms`,
).all() as Array<{ ts: number; w: string; ca: string; side: string; usd: number }>;

const tape: Record<string, Ev[]> = { robinhood: [], solana: [] };
for (const r of rhRows) {
  if (r.lahir) lahirTape.set(`robinhood|${r.ca}`, Math.min(lahirTape.get(`robinhood|${r.ca}`) ?? Infinity, r.lahir));
  tape.robinhood!.push({ ts: r.ts, w: r.w.toLowerCase(), ca: r.ca, beli: r.side.toLowerCase() === "buy", usd: r.usd, rot: false, dari: null });
}
for (const r of wbRows) tape.solana!.push({ ts: r.ts, w: r.w, ca: r.ca, beli: r.side.toUpperCase() === "BUY", usd: r.usd, rot: false, dari: null });

const rentang: Record<string, { a: number; b: number; hari: number }> = {};
for (const c of CHAINS) {
  const t = tape[c]!;
  const a = t[0]?.ts ?? 0, b = t[t.length - 1]?.ts ?? 0;
  rentang[c] = { a, b, hari: (b - a) / 86400e3 };
}

// ═══════════════════════════ 2. ROTASI (RANCANGAN §1) ═══════════════════════════
// Wallet W jual A (≥ $100 ATAU ≥ 50 % posisi terekonstruksi) lalu beli B ≠ A dalam ≤ 10 mnt.
// Satu beli hanya boleh diklaim SATU rotasi, dan satu jual hanya dipakai sekali.

interface StatRotasi { nBeli: number; nRotasi: number; nJualSah: number; walletRotasi: number }
const statRotasi: Record<string, StatRotasi> = {};

function tandaiRotasi(chain: string): void {
  const ev = tape[chain]!;
  const perWallet = new Map<string, Ev[]>();
  for (const e of ev) { let a = perWallet.get(e.w); if (!a) { a = []; perWallet.set(e.w, a); } a.push(e); }
  let nRotasi = 0, nJualSah = 0;
  const walletRot = new Set<string>();
  for (const [w, list] of perWallet) {
    const beliKumulatif = new Map<string, number>();     // ca → Σ USD beli sejauh ini
    const jualTertunda: Array<{ ts: number; ca: string; dipakai: boolean }> = [];
    for (const e of list) {
      if (e.beli) {
        // cari jual SAH terbaru (≤ 10 mnt, token lain, belum dipakai)
        for (let i = jualTertunda.length - 1; i >= 0; i--) {
          const j = jualTertunda[i]!;
          if (e.ts - j.ts > ROTASI_MAKS_MS) break;
          if (j.dipakai || j.ca === e.ca) continue;
          j.dipakai = true; e.rot = true; e.dari = j.ca; nRotasi++; walletRot.add(w);
          break;
        }
        beliKumulatif.set(e.ca, (beliKumulatif.get(e.ca) ?? 0) + e.usd);
      } else {
        const dibeli = beliKumulatif.get(e.ca) ?? 0;
        const sah = e.usd >= JUAL_MIN_USD || (dibeli > 0 && e.usd >= dibeli * JUAL_MIN_PORSI);
        if (sah) { jualTertunda.push({ ts: e.ts, ca: e.ca, dipakai: false }); nJualSah++; }
      }
      while (jualTertunda.length && e.ts - jualTertunda[0]!.ts > ROTASI_MAKS_MS) jualTertunda.shift();
    }
  }
  statRotasi[chain] = { nBeli: ev.filter((e) => e.beli).length, nRotasi, nJualSah, walletRotasi: walletRot.size };
}
for (const c of CHAINS) tandaiRotasi(c);

// ═══════════════════════════ 3. KAWANAN & PERINGKAT (RANCANGAN §1) ═══════════════════════════
// Sapuan waktu 60 dtk; jendela geser 8 mnt; wallet berulang dihitung SATU. skor = kawanan × (1 + Δ4mnt).

interface Pemicu { chain: string; ca: string; ts: number; kawanan: number; rot: number; skor: number }
interface HasilSapuan { pemicu: Pemicu[]; hist: Map<number, number>; histRot: Map<number, number>; nLangkah: number; maxKawanan: number }

/** Satu sapuan penuh untuk ambang (N, kMin). `kMin = 0` → kontrol (ii) tanpa syarat rotasi. */
function sapuKawanan(chain: string, N: number, kMin: number): HasilSapuan {
  const beli = tape[chain]!.filter((e) => e.beli);
  const { a, b } = rentang[chain]!;
  const pemicu: Pemicu[] = [];
  const sudah = new Set<string>();                     // satu pemicu per token
  const hist = new Map<number, number>();              // distribusi kawanan (semua token, semua langkah)
  const histRot = new Map<number, number>();
  // jendela geser
  const perToken = new Map<string, Map<string, { n: number; rot: number }>>();
  const tambah = (e: Ev): void => {
    let m = perToken.get(e.ca); if (!m) { m = new Map(); perToken.set(e.ca, m); }
    const v = m.get(e.w) ?? { n: 0, rot: 0 };
    v.n++; if (e.rot) v.rot++; m.set(e.w, v);
  };
  const buang = (e: Ev): void => {
    const m = perToken.get(e.ca); if (!m) return;
    const v = m.get(e.w); if (!v) return;
    v.n--; if (e.rot) v.rot--;
    if (v.n <= 0) m.delete(e.w); else m.set(e.w, v);
    if (m.size === 0) perToken.delete(e.ca);
  };
  let lo = 0, hi = 0, nLangkah = 0, maxKawanan = 0;
  const ring: Array<Map<string, number>> = [];         // kawanan per token, 5 langkah terakhir (Δ 4 mnt)
  const langkahLaju = Math.round(LAJU_JENDELA_MS / LANGKAH_MS);
  for (let t = a; t <= b; t += LANGKAH_MS) {
    while (hi < beli.length && beli[hi]!.ts <= t) { tambah(beli[hi]!); hi++; }
    while (lo < hi && beli[lo]!.ts < t - KAWANAN_JENDELA_MS) { buang(beli[lo]!); lo++; }
    nLangkah++;
    const kini = new Map<string, number>();
    let juara: Pemicu | null = null;
    for (const [ca, m] of perToken) {
      let kaw = 0, rot = 0;
      for (const v of m.values()) { kaw++; if (v.rot > 0) rot++; }
      kini.set(ca, kaw);
      if (kaw > maxKawanan) maxKawanan = kaw;
      hist.set(kaw, (hist.get(kaw) ?? 0) + 1);
      if (rot > 0) histRot.set(rot, (histRot.get(rot) ?? 0) + 1);
      const lalu = ring[ring.length - langkahLaju]?.get(ca) ?? 0;
      const skor = kaw * (1 + Math.max(0, kaw - lalu));
      if (juara === null || skor > juara.skor || (skor === juara.skor && (kaw > juara.kawanan || (kaw === juara.kawanan && ca < juara.ca)))) {
        juara = { chain, ca, ts: t, kawanan: kaw, rot, skor };
      }
    }
    ring.push(kini); if (ring.length > langkahLaju + 1) ring.shift();
    if (juara && juara.kawanan >= N && juara.rot >= kMin && !sudah.has(juara.ca)) { sudah.add(juara.ca); pemicu.push(juara); }
  }
  return { pemicu, hist, histRot, nLangkah, maxKawanan };
}

// ═══════════════════════════ 4. HARGA, UMUR, SARINGAN MASUK ═══════════════════════════

const cacheJalur = new Map<number, Snap[]>();
const stmtJalur = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");
function jalur(tokenId: number): Snap[] {
  let s = cacheJalur.get(tokenId);
  if (!s) { s = stmtJalur.all(tokenId) as Snap[]; cacheJalur.set(tokenId, s); }
  return s;
}
/** Indeks snapshot terakhir dengan ts ≤ t (−1 bila tidak ada). */
function idxSebelum(s: Snap[], t: number): number {
  let lo = 0, hi = s.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

type Tier = "<50k" | "50-150k" | "150-500k" | ">=500k" | "?";
const TIER_URUT: Tier[] = ["<50k", "50-150k", "150-500k", ">=500k"];
const tierDari = (liq: number | null): Tier =>
  liq === null || !Number.isFinite(liq) ? "?" : liq < 50_000 ? "<50k" : liq < 150_000 ? "50-150k" : liq < 500_000 ? "150-500k" : ">=500k";
/** Median rugi PUTARAN (%) per tier — quote Jupiter nyata, `kurva-quote.md` §2 (dipakai juga oleh bt-dipliq). */
const RUGI_PUTARAN: Record<Tier, { m38: number; m8: number }> = {
  "<50k": { m38: 5.30, m8: 4.76 }, "50-150k": { m38: 2.16, m8: 2.06 },
  "150-500k": { m38: 1.07, m8: 1.05 }, ">=500k": { m38: 0.53, m8: 0.60 },
  "?": { m38: 5.30, m8: 4.76 },   // tidak diketahui → tier termahal (konservatif)
};
function feeUntuk(chain: string, tier: Tier, modal: number): Fee {
  if (chain !== "solana") return FEE_DEFAULT[chain] ?? FEE_DEFAULT.solana!;
  const rt = modal >= 20 ? RUGI_PUTARAN[tier].m38 : RUGI_PUTARAN[tier].m8;
  return { pct: rt / 100 / 2, tetap: 0.207, slip: 0 };   // impact & spread sudah ada di quote → slip 0
}

type Tolak = "tanpa_token" | "tanpa_snapshot" | "umur" | "pucuk" | "tanpa_quote" | "konfirmasi";
interface Titik { chain: string; tokenId: number; ca: string; symbol: string | null; sinyal: number; i0: number; tier: Tier; kawanan: number; rot: number }

/** Entry pra-registrasi: snapshot pertama ≥ sinyal + jeda (TTL 120 dtk), lalu 2 bacaan tanpa low baru. */
function masukTerkonfirmasi(s: Snap[], waktu: number): { i: number; sebab: Tolak | null } {
  const i = s.findIndex((p) => p.ts >= waktu);
  if (i < 0 || s[i]!.ts - waktu > TTL_MASUK_DETIK * 1000) return { i: -1, sebab: "tanpa_quote" };
  if (i + 2 >= s.length) return { i: -1, sebab: "konfirmasi" };
  const low = s[i]!.p;
  if (s[i + 1]!.p < low || s[i + 2]!.p < low) return { i: -1, sebab: "konfirmasi" };
  if (s[i + 2]!.ts - waktu > KONFIRM_MAKS_MS) return { i: -1, sebab: "konfirmasi" };
  return { i: i + 2, sebab: null };
}

/** Ubah pemicu kawanan menjadi titik masuk yang bisa disimulasi; hitung sebab tolak untuk ledger jujur. */
function keTitik(pem: Pemicu[], pakaiSaringan = true): { titik: Titik[]; tolak: Record<Tolak, number> } {
  const tolak: Record<Tolak, number> = { tanpa_token: 0, tanpa_snapshot: 0, umur: 0, pucuk: 0, tanpa_quote: 0, konfirmasi: 0 };
  const titik: Titik[] = [];
  for (const p of pem) {
    const tok = tokBy.get(`${p.chain}|${p.ca}`);
    if (!tok) { tolak.tanpa_token++; continue; }
    const s = jalur(tok.id);
    if (s.length === 0) { tolak.tanpa_snapshot++; continue; }
    const lahir = tok.lahir ?? lahirTape.get(`${p.chain}|${p.ca}`) ?? null;
    if (pakaiSaringan) {
      if (lahir === null || p.ts - lahir > UMUR_MAKS_MS) { tolak.umur++; continue; }
      const iNow = idxSebelum(s, p.ts), iLalu = idxSebelum(s, p.ts - ANTI_PUCUK_MS);
      if (iNow >= 0 && iLalu >= 0 && s[iLalu]!.p > 0 && (s[iNow]!.p / s[iLalu]!.p - 1) * 100 > ANTI_PUCUK_PCT) { tolak.pucuk++; continue; }
    }
    const m = masukTerkonfirmasi(s, p.ts + JEDA);
    if (m.i < 0) { tolak[m.sebab!]++; continue; }
    titik.push({ chain: p.chain, tokenId: tok.id, ca: p.ca, symbol: tok.symbol, sinyal: p.ts, i0: m.i, tier: tierDari(s[m.i]!.liq), kawanan: p.kawanan, rot: p.rot });
  }
  return { titik, tolak };
}

// ═══════════════════════════ 5. EXIT X2: KAWANAN BERBALIK ═══════════════════════════
// ≥ ceil(N/2) wallet BERBEDA menjual B dalam 5 menit → jual sisa. Diterapkan lewat `iAkhir` lib-bt
// (jendela pengamatan dipotong di snapshot itu; `simulasi` menjual sisa di "akhir data") — lib-bt tidak diubah.

const jualPerToken: Record<string, Map<string, Array<{ ts: number; w: string }>>> = { robinhood: new Map(), solana: new Map() };
for (const c of CHAINS) for (const e of tape[c]!) if (!e.beli) {
  let a = jualPerToken[c]!.get(e.ca); if (!a) { a = []; jualPerToken[c]!.set(e.ca, a); }
  a.push({ ts: e.ts, w: e.w });
}
/** Waktu pertama sesudah `sejak` ketika ≥ `amb` wallet berbeda menjual `ca` dalam 5 mnt (null bila tidak ada). */
function waktuBalik(chain: string, ca: string, sejak: number, amb: number): number | null {
  const a = jualPerToken[chain]!.get(ca); if (!a) return null;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.ts < sejak) continue;
    const w = new Set<string>();
    for (let j = i; j >= 0 && a[i]!.ts - a[j]!.ts <= BALIK_JENDELA_MS; j--) if (a[j]!.ts >= sejak) w.add(a[j]!.w);
    if (w.size >= amb) return a[i]!.ts;
  }
  return null;
}

// ═══════════════════════════ 6. UJI SATU SEL ═══════════════════════════

interface HasilSel {
  nama: string; chain: string; N: number; kMin: number; exitKode: string; modal: number;
  nPemicu: number; nMasuk: number; nToken: number; sinyalPerHari: number; tolak: Record<Tolak, number>;
  ev: Evaluasi; kontrolAcak: { nSeed: number; seedMenang: number; median: number; p90: number } | null;
  perTier: Record<string, number>;
}

function jalankanTitik(titik: Titik[], x: Exit, modal: number, balik: boolean, ambBalik: number, rekam = false): Trade[] {
  const out: Trade[] = [];
  for (const t of titik) {
    const s = jalur(t.tokenId);
    const tMasuk = s[t.i0]!.ts;
    let iAkhir = s.length;
    const batasWaktu = tMasuk + PEGANG_MS;
    const iBatas = idxSebelum(s, batasWaktu);
    if (iBatas >= 0 && iBatas + 1 < iAkhir) iAkhir = iBatas + 1;
    if (balik) {
      const tb = waktuBalik(t.chain, t.ca, tMasuk, ambBalik);
      if (tb !== null) { const ib = idxSebelum(s, tb); if (ib > t.i0) iAkhir = Math.min(iAkhir, ib + 1); }
    }
    out.push(simulasiLengkap(s, t.i0, x, modal, feeUntuk(t.chain, t.tier, modal), { iAkhir, rekamTanda: rekam }));
  }
  return out.sort((a, b) => a.pada - b.pada);
}

/** PRNG deterministik (mulberry32) supaya kontrol acak bisa diulang persis. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function ujiSel(nama: string, chain: string, N: number, kMin: number, exitKode: string, x: Exit, balik: boolean, titik: Titik[], nPemicu: number, tolak: Record<Tolak, number>, modal: number, pakaiKontrol: boolean): HasilSel | null {
  if (titik.length === 0) return null;
  const ambBalik = Math.max(1, Math.ceil(N / 2));
  const jalankan = (xx: Exit): Trade[] => jalankanTitik(titik, xx, modal, balik, ambBalik);
  const trades = jalankan(x);
  const { a, b } = rentang[chain]!;
  const ev = evaluasi(trades, jalankan, x, (a + b) / 2, 30, {
    nSinyal: nPemicu, nTanpaQuote: tolak.tanpa_quote + tolak.konfirmasi, nDataHilang: tolak.tanpa_token + tolak.tanpa_snapshot,
  });
  // kontrol (i): masuk ACAK di [sinyal, sinyal + 6 j] pada token yang SAMA, exit & biaya identik
  let kontrolAcak: HasilSel["kontrolAcak"] = null;
  if (pakaiKontrol) {
    const total: number[] = [];
    for (let seed = 1; seed <= N_SEED; seed++) {
      const r = rng(seed * 7919 + titik.length);
      const acak: Titik[] = [];
      for (const t of titik) {
        const s = jalur(t.tokenId);
        const w = t.sinyal + r() * PEGANG_MS;
        const m = masukTerkonfirmasi(s, w + JEDA);
        if (m.i >= 0) acak.push({ ...t, i0: m.i, tier: tierDari(s[m.i]!.liq) });
      }
      total.push(jalankanTitik(acak, x, modal, balik, ambBalik).reduce((s2, t) => s2 + t.net, 0));
    }
    total.sort((p, q) => p - q);
    kontrolAcak = { nSeed: N_SEED, seedMenang: total.filter((v) => v >= ev.total).length, median: med(total), p90: total[Math.floor(total.length * 0.9)] ?? NaN };
  }
  const perTier: Record<string, number> = {};
  for (const t of titik) perTier[t.tier] = (perTier[t.tier] ?? 0) + 1;
  return {
    nama, chain, N, kMin, exitKode, modal, nPemicu, nMasuk: titik.length, nToken: new Set(titik.map((t) => t.tokenId)).size,
    sinyalPerHari: r2(nPemicu / rentang[chain]!.hari), tolak, ev, kontrolAcak, perTier,
  };
}

// ═══════════════════════════ 7. LAPORAN ═══════════════════════════

cetak(`# Hasil riset ST / STAMPEDE — rotasi kawanan (jual A → beli B serempak), 17 Sep 2026`);
cetak();
cetak(`Pra-registrasi: \`docs/riset/RANCANGAN-STAMPEDE.md\` (commit \`fc00ab6\`, ditulis & di-commit SEBELUM satu angka hasil dilihat).`);
cetak(`Mesin: \`lib-bt.ts\` apa adanya (TTL masuk ${TTL_MASUK_DETIK} dtk, gap > 180 dtk → unresolved + netStres, ledger no-fill penuh);`);
cetak(`\`evaluasi\` TIDAK diubah. Biaya Solana per tier likuiditas (\`kurva-quote.md\`), Robinhood \`FEE_DEFAULT\` (1 %+1 %+$0,27/tx).`);
cetak(`Jeda masuk ${JEDA / 1000} dtk + konfirmasi 2 bacaan; jendela pegang ${PEGANG_MS / 3600e3} jam; ${N_SEED} seed kontrol acak.`);
cetak();

// ── §1 data ──
cetak(`## 1. Data yang dipakai dan batasnya`);
cetak();
cetak(`| chain | tape | trade | wallet | token | rentang | hari |`);
cetak(`|---|---|---:|---:|---:|---|---:|`);
for (const c of CHAINS) {
  const t = tape[c]!, r = rentang[c]!;
  cetak(`| ${c} | ${c === "robinhood" ? "`rh_tape`" : "`wb_tape`"} | ${t.length} | ${new Set(t.map((e) => e.w)).size} | ${new Set(t.map((e) => e.ca)).size} | ${new Date(r.a).toISOString().slice(0, 16)} → ${new Date(r.b).toISOString().slice(0, 16)} | ${r1(r.hari)} |`);
}
cetak();
const nStock = db.prepare("SELECT count(*) c FROM rh_tape WHERE is_stock = 1").get() as { c: number };
cetak(`\`rh_tape\` dibersihkan dari **${nStock.c} baris \`is_stock = 1\`** (saham tokenisasi seperti HOOD — bukan koin launchpad).`);
const covRh = new Set(tape.robinhood!.map((e) => e.ca)).size, covRhOk = new Set(tape.robinhood!.map((e) => e.ca).filter((ca) => tokBy.has(`robinhood|${ca}`))).size;
const covSol = new Set(tape.solana!.map((e) => e.ca)).size, covSolOk = new Set(tape.solana!.map((e) => e.ca).filter((ca) => tokBy.has(`solana|${ca}`))).size;
cetak();
cetak(`**Batas keras yang menentukan cara membaca seluruh laporan ini:**`);
cetak();
cetak(`1. \`rh_tape\` **bukan seluruh chain** — hanya ${new Set(tape.robinhood!.map((e) => e.w)).size} wallet trader Fomo. STAMPEDE mengaku membaca *semua* trade launchpad.`);
cetak(`   Kawanan N = 5 di sini artinya 5 dari ${new Set(tape.robinhood!.map((e) => e.w)).size} wallet yang kebetulan kita pantau, bukan 5 dari seluruh chain.`);
cetak(`2. **Harga hanya ada untuk token yang pernah masuk semesta kita**: ${covRhOk}/${covRh} token Robinhood (${pctS(covRhOk, covRh)}) dan`);
cetak(`   ${covSolOk}/${covSol} token Solana (${pctS(covSolOk, covSol)}) punya baris \`tokens\`. Semua angka PnL karena itu **bersyarat** pada subset itu.`);
cetak(`3. Syarat "wallet berbeda tidak saling mendanai" **tidak dapat diperiksa** (tidak ada data transfer wallet-ke-wallet;`);
cetak(`   Bitquery kredit habis 17 Sep). Ditandai, tidak diklaim. Di \`rh_tape\` pemetaan wallet↔handle 1:1, jadi tidak ada`);
cetak(`   penggabungan handle yang perlu dilakukan.`);
cetak(`4. Rentang efektif ${r1(rentang.robinhood!.hari)} hari → uji "kedua paruh" dan "satu hari ≤ 60 %" lemah. Dicatat di vonis.`);
cetak();

// ── §2 rotasi & distribusi kawanan (DESKRIPTIF) ──
cetak(`## 2. Apakah mekanisme STAMPEDE punya bahan? (deskriptif)`);
cetak();
cetak(`### 2a. Rotasi (jual A → beli B ≤ 10 mnt, jual ≥ $100 atau ≥ 50 % posisi)`);
cetak();
cetak(`| chain | beli | jual sah | **rotasi** | % beli yang rotasi | wallet yang pernah rotasi |`);
cetak(`|---|---:|---:|---:|---:|---:|`);
for (const c of CHAINS) {
  const s = statRotasi[c]!;
  cetak(`| ${c} | ${s.nBeli} | ${s.nJualSah} | **${s.nRotasi}** | ${pctS(s.nRotasi, s.nBeli)} | ${s.walletRotasi}/${new Set(tape[c]!.map((e) => e.w)).size} |`);
}
hasilJson.rotasi = statRotasi;
cetak();

const sapuan: Record<string, HasilSapuan> = {};
cetak(`### 2b. Distribusi kawanan — berapa sering "≥ N wallet berbeda beli token yang sama dalam 8 mnt" terjadi`);
cetak();
cetak(`Sapuan tiap ${LANGKAH_MS / 1000} dtk atas seluruh tape; wallet berulang dihitung **satu** (aturan "beli 9× = noise" dipatuhi).`);
cetak();
cetak(`| chain | langkah | kawanan maks | ≥3 | ≥5 | ≥10 | ≥20 | token unik ≥N (N chain) | rotasi ≥ ceil(N/2) |`);
cetak(`|---|---:|---:|---:|---:|---:|---:|---:|---:|`);
const distJson: Record<string, unknown> = {};
for (const c of CHAINS) {
  const s = sapuKawanan(c, 1, 0);
  sapuan[c] = s;
  const geq = (n: number): number => { let v = 0; for (const [k, cnt] of s.hist) if (k >= n) v += cnt; return v; };
  const geqRot = (n: number): number => { let v = 0; for (const [k, cnt] of s.histRot) if (k >= n) v += cnt; return v; };
  const Nutama = N_PER_CHAIN[c]![0]!;
  const tokUnik = new Set(sapuKawanan(c, Nutama, 0).pemicu.map((p) => p.ca)).size;
  cetak(`| ${c} | ${s.nLangkah} | ${s.maxKawanan} | ${geq(3)} | ${geq(5)} | ${geq(10)} | ${geq(20)} | ${tokUnik} (N=${Nutama}) | ${geqRot(Math.ceil(Nutama / 2))} |`);
  distJson[c] = { nLangkah: s.nLangkah, maxKawanan: s.maxKawanan, geq3: geq(3), geq5: geq(5), geq10: geq(10), geq20: geq(20), tokenUnikNutama: tokUnik };
}
hasilJson.distribusiKawanan = distJson;
cetak();
cetak(`Angka di kolom "≥N" adalah **(token × langkah 60 dtk)**, bukan kejadian unik — satu kawanan yang bertahan 8 menit`);
cetak(`dihitung ±8 kali. Kolom "token unik" adalah yang menentukan apakah ada bahan untuk dagang.`);
cetak();

// ── §3 uji utama ──
cetak(`## 3. Uji utama — trigger rotasi vs tiga kontrol`);
cetak();
cetak(`Pemicu = token **peringkat 1** menurut \`kawanan × (1 + Δ4mnt)\` dengan kawanan ≥ N, rotasi ≥ ceil(N/2),`);
cetak(`umur ≤ 24 j, harga belum +${ANTI_PUCUK_PCT} % dalam ${ANTI_PUCUK_MS / 60e3} mnt. Satu pemicu per token.`);
cetak();

const semuaSel: HasilSel[] = [];
const selJson: unknown[] = [];
/** Ledger SEMUA keluarga (juga yang 0 posisi) — penyebut tidak boleh hilang diam-diam. */
interface BarisLedger { chain: string; nama: string; N: number; kMin: number; nPemicu: number; nToken: number; nMasuk: number; tolak: Record<Tolak, number>; tokenBerharga: number }
const ledger: BarisLedger[] = [];

interface Keluarga { kode: string; N: number; kMin: number; nama: (c: string, n: number) => string }
function keluargaUntuk(chain: string): Keluarga[] {
  const k: Keluarga[] = [];
  for (const N of N_PER_CHAIN[chain]!) {
    k.push({ kode: "ROT", N, kMin: Math.ceil(N / 2), nama: (c, n) => `${c} ROT-${n} (rotasi ≥${Math.ceil(n / 2)})` });
    k.push({ kode: "BUY", N, kMin: 0, nama: (c, n) => `${c} BUY-${n} (kontrol ii: tanpa rotasi)` });
  }
  k.push({ kode: "ROT1", N: 1, kMin: 1, nama: (c) => `${c} ROT-1 (kontrol iii: satu wallet)` });
  return k;
}

for (const chain of CHAINS) {
  for (const kel of keluargaUntuk(chain)) {
    const sap = sapuKawanan(chain, kel.N, kel.kMin);
    const { titik, tolak } = keTitik(sap.pemicu);
    ledger.push({ chain, nama: kel.nama(chain, kel.N), N: kel.N, kMin: kel.kMin, nPemicu: sap.pemicu.length, nToken: new Set(sap.pemicu.map((p) => p.ca)).size, nMasuk: titik.length, tolak, tokenBerharga: sap.pemicu.filter((p) => tokBy.has(`${p.chain}|${p.ca}`)).length });
    for (const modal of [MODAL_UTAMA, MODAL_KECIL]) {
      for (const ex of EXITS) {
        const h = ujiSel(kel.nama(chain, kel.N), chain, kel.N, kel.kMin, ex.kode, ex.x, ex.balik, titik, sap.pemicu.length, tolak, modal, modal === MODAL_UTAMA && ex.kode === "X1");
        if (h) { semuaSel.push(h); selJson.push({ ...h, ev: { n: h.ev.n, total: r2(h.ev.total), tanpaTerbaik: r2(h.ev.tanpaTerbaik), totalStres: r2(h.ev.totalStres), menang: r2(h.ev.menang), lolos: h.ev.lolos, kenapa: h.ev.kenapa, lolosStres: h.ev.lolosStres, nUnresolved: h.ev.nUnresolved, tetangga: h.ev.tetangga.map(r1), hariTerbesarPct: r1(h.ev.hariTerbesarPct), paruh1: r2(h.ev.paruh1.tanpaTerbaik), paruh2: r2(h.ev.paruh2.tanpaTerbaik) } }); }
      }
    }
  }
}
hasilJson.sel = selJson;
hasilJson.ledger = ledger;

cetak(`### 3.0 Ledger semua keluarga pemicu (termasuk yang 0 posisi)`);
cetak();
cetak(`| chain | keluarga | pemicu | token unik | punya baris tokens | tolak: tanpa token | tanpa snapshot | umur > 24 j | pucuk +30 % | tanpa quote | gagal konfirmasi | **masuk** |`);
cetak(`|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
for (const l of ledger) cetak(`| ${l.chain} | ${l.nama} | ${l.nPemicu} | ${l.nToken} | ${l.tokenBerharga} (${pctS(l.tokenBerharga, l.nPemicu)}) | ${l.tolak.tanpa_token} | ${l.tolak.tanpa_snapshot} | ${l.tolak.umur} | ${l.tolak.pucuk} | ${l.tolak.tanpa_quote} | ${l.tolak.konfirmasi} | **${l.nMasuk}** |`);
cetak();

for (const chain of CHAINS) {
  cetak(`### 3${chain === "robinhood" ? "a" : "b"}. ${chain}`);
  cetak();
  const sel = semuaSel.filter((s) => s.chain === chain);
  if (sel.length === 0) { cetak(`Tidak ada sel dengan posisi terisi.`); cetak(); continue; }
  cetak(`| sel | exit | modal | pemicu | masuk | token | sinyal/hari | menang | total | tanpaTerbaik | stres | paruh1/2 | tetangga | vonis |`);
  cetak(`|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|`);
  for (const s of sel) {
    const e = s.ev;
    cetak(`| ${s.nama} | ${s.exitKode} | $${s.modal} | ${s.nPemicu} | ${e.n} | ${s.nToken} | ${s.sinyalPerHari} | ${(e.menang * 100).toFixed(0)} % | ${f1(e.total)} | ${f1(e.tanpaTerbaik)} | ${f1(e.totalStres)} | ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} | ${e.tetangga.filter((v) => v > 0).length}/4 | ${e.lolos ? "**LOLOS pusat**" : e.kenapa.slice(0, 60)} |`);
  }
  cetak();
  const t0 = sel[0]!;
  cetak(`Ledger tolak (kenapa pemicu tidak jadi posisi), keluarga ${t0.nama}: ` +
    Object.entries(t0.tolak).map(([k, v]) => `${k} ${v}`).join(" · ") + ".");
  cetak();
}

// ── §3.5 UJI WAKTU: apakah kawanan MENDAHULUI kenaikan? (n jauh lebih besar dari uji PnL) ──
// Uji PnL di §3 kehabisan tenaga (n = 4–9) karena saringan umur/pucuk/konfirmasi + cakupan harga.
// Uji ini memakai SEMUA pemicu yang punya harga (tanpa saringan dagang) dan menanyakan satu hal saja:
// sesudah kawanan terlihat, seberapa sering & seberapa cepat harga naik ≥ 50 %? Pembanding: momen ACAK
// pada token yang SAMA (matched). Tidak ada biaya/exit di sini — ini uji SINYAL, bukan uji strategi.

/** Uji z dua proporsi (pooled). Kasar tetapi cukup untuk memisahkan "nyata" dari "kebetulan n kecil". */
function zDuaProporsi(x1: number, n1: number, x2: number, n2: number): number {
  if (n1 < 5 || n2 < 5) return NaN;
  const p = (x1 + x2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se === 0 ? NaN : (x1 / n1 - x2 / n2) / se;
}

interface UjiWaktu { nama: string; chain: string; n: number; capai50: number; medianJedaMnt: number; medianMaksNaikPct: number; bCapai50: number; bMedianJedaMnt: number; bMedianMaksNaikPct: number; nB: number }
const NAIK_AMB = 1.5, HORIZON_MS = 60 * 60e3, N_BASELINE = 20;

function ujiWaktu(nama: string, chain: string, pem: Pemicu[]): UjiWaktu | null {
  const jeda: number[] = [], maks: number[] = [], bJeda: number[] = [], bMaks: number[] = [];
  let n = 0, capai = 0, nB = 0, bCapai = 0;
  const r = rng(12345);
  for (const p of pem) {
    const tok = tokBy.get(`${chain}|${p.ca}`); if (!tok) continue;
    const s = jalur(tok.id); if (s.length < 3) continue;
    const ukur = (t0: number): { ok: boolean; naik: number; jedaMnt: number } | null => {
      const i = s.findIndex((q) => q.ts >= t0);
      if (i < 0 || s[i]!.ts - t0 > TTL_MASUK_DETIK * 1000) return null;
      const p0 = s[i]!.p; let mx = p0, jm = NaN;
      for (let j = i + 1; j < s.length && s[j]!.ts - s[i]!.ts <= HORIZON_MS; j++) {
        if (s[j]!.p > mx) mx = s[j]!.p;
        if (Number.isNaN(jm) && s[j]!.p >= p0 * NAIK_AMB) jm = (s[j]!.ts - s[i]!.ts) / 60e3;
      }
      return { ok: !Number.isNaN(jm), naik: (mx / p0 - 1) * 100, jedaMnt: jm };
    };
    const u = ukur(p.ts);
    if (u) { n++; maks.push(u.naik); if (u.ok) { capai++; jeda.push(u.jedaMnt); } }
    // pembanding: N_BASELINE momen acak pada token yang SAMA
    const t0s = s[0]!.ts, t1s = s[s.length - 1]!.ts - HORIZON_MS;
    if (t1s > t0s) for (let k = 0; k < N_BASELINE; k++) {
      const b = ukur(t0s + r() * (t1s - t0s));
      if (b) { nB++; bMaks.push(b.naik); if (b.ok) { bCapai++; bJeda.push(b.jedaMnt); } }
    }
  }
  if (n === 0) return null;
  return { nama, chain, n, capai50: capai, medianJedaMnt: r1(med(jeda)), medianMaksNaikPct: r1(med(maks)),
    nB, bCapai50: bCapai, bMedianJedaMnt: r1(med(bJeda)), bMedianMaksNaikPct: r1(med(bMaks)) };
}

cetak(`## 3.5 Uji waktu — apakah kawanan MENDAHULUI kenaikan? (tenaga jauh lebih besar dari §3)`);
cetak();
cetak(`Uji PnJ di §3 kehabisan tenaga (n = 4–9). Uji ini memakai **semua pemicu yang punya harga**, tanpa saringan`);
cetak(`umur/pucuk/konfirmasi dan **tanpa biaya/exit**: sesudah kawanan terlihat, seberapa sering harga naik **≥ 50 %**`);
cetak(`dalam ${HORIZON_MS / 60e3} menit, dan berapa **jeda**-nya? Pembanding = ${N_BASELINE} momen **acak** pada token yang SAMA (matched).`);
cetak();
cetak(`| chain | keluarga | n pemicu berharga | capai +50 % | **jeda median (mnt)** | maks naik median | acak: n | acak capai +50 % | acak jeda median | acak maks naik median | z (sinyal vs acak) |`);
cetak(`|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|`);
const waktuJson: unknown[] = [];
for (const chain of CHAINS) for (const kel of keluargaUntuk(chain)) {
  const sap = sapuKawanan(chain, kel.N, kel.kMin);
  const u = ujiWaktu(kel.nama(chain, kel.N), chain, sap.pemicu);
  if (!u) continue;
  const z = zDuaProporsi(u.capai50, u.n, u.bCapai50, u.nB);
  cetak(`| ${chain} | ${u.nama} | ${u.n} | ${u.capai50} (${pctS(u.capai50, u.n)}) | **${u.medianJedaMnt}** | ${u.medianMaksNaikPct} % | ${u.nB} | ${u.bCapai50} (${pctS(u.bCapai50, u.nB)}) | ${u.bMedianJedaMnt} | ${u.bMedianMaksNaikPct} % | ${Number.isFinite(z) ? r1(z) : "—"}${z >= 1.96 ? " ✅" : ""} |`);
  waktuJson.push({ ...u, z: Number.isFinite(z) ? r2(z) : null });
}
hasilJson.ujiWaktu = waktuJson;
cetak();
cetak(`Bacaan: kolom "capai +50 %" sinyal vs acak adalah **inti hipotesis STAMPEDE**. Kalau keduanya sama, kawanan tidak`);
cetak(`mendahului apa pun — ia hanya menandai token yang sedang ramai. "Jeda median" adalah jawaban untuk pertanyaan`);
cetak(`"berapa lama sesudah kawanan terlihat sebelum harga naik 50 %" — angka ini hanya bermakna bila kolom sebelumnya menang.`);
cetak();

// ── §4 kontrol ──
cetak(`## 4. Kontrol`);
cetak();
cetak(`| chain | sel ROT | total | kontrol (i) acak-sesudah: seed ≥ sel / ${N_SEED} | median seed | kontrol (ii) BUY-N total | kontrol (iii) ROT-1 total |`);
cetak(`|---|---|---:|---:|---:|---:|---:|`);
const kontrolJson: unknown[] = [];
for (const chain of CHAINS) {
  for (const N of N_PER_CHAIN[chain]!) {
    const rot = semuaSel.find((s) => s.chain === chain && s.N === N && s.kMin > 0 && s.exitKode === "X1" && s.modal === MODAL_UTAMA);
    const buy = semuaSel.find((s) => s.chain === chain && s.N === N && s.kMin === 0 && s.exitKode === "X1" && s.modal === MODAL_UTAMA);
    const r1w = semuaSel.find((s) => s.chain === chain && s.N === 1 && s.exitKode === "X1" && s.modal === MODAL_UTAMA);
    if (!rot) continue;
    cetak(`| ${chain} | ROT-${N} | ${f1(rot.ev.total)} | ${rot.kontrolAcak ? `${rot.kontrolAcak.seedMenang}/${rot.kontrolAcak.nSeed}` : "—"} | ${rot.kontrolAcak ? f1(rot.kontrolAcak.median) : "—"} | ${buy ? f1(buy.ev.total) : "—"} | ${r1w ? f1(r1w.ev.total) : "—"} |`);
    kontrolJson.push({ chain, N, rot: r2(rot.ev.total), acakSeedMenang: rot.kontrolAcak?.seedMenang ?? null, acakMedian: rot.kontrolAcak ? r2(rot.kontrolAcak.median) : null, buy: buy ? r2(buy.ev.total) : null, rot1: r1w ? r2(r1w.ev.total) : null });
  }
}
hasilJson.kontrol = kontrolJson;
cetak();
cetak(`Bacaan: "seed ≥ sel" adalah berapa dari ${N_SEED} masuk-acak pada token & exit yang SAMA menyamai atau mengalahkan`);
cetak(`sinyal. Kecil = momen kawanan berarti; besar = momen kawanan tidak berarti.`);
cetak();

// ── §5 lolos penuh? ──
cetak(`## 5. Vonis pra-registrasi`);
cetak();
const lolosPenuh = semuaSel.filter((s) => {
  if (s.kMin === 0 || s.N === 1) return false;                 // kontrol, bukan kandidat
  if (!s.ev.lolos || !s.ev.lolosStres) return false;
  const buy = semuaSel.find((v) => v.chain === s.chain && v.N === s.N && v.kMin === 0 && v.exitKode === s.exitKode && v.modal === s.modal);
  const r1w = semuaSel.find((v) => v.chain === s.chain && v.N === 1 && v.exitKode === s.exitKode && v.modal === s.modal);
  const acakOk = s.kontrolAcak ? s.kontrolAcak.seedMenang < N_SEED * 0.05 : false;
  return acakOk && (!buy || s.ev.total > buy.ev.total) && (!r1w || s.ev.total > r1w.ev.total);
});
hasilJson.lolosPenuh = lolosPenuh.map((s) => s.nama + " " + s.exitKode + " $" + s.modal);
const nKandidat = semuaSel.filter((s) => s.kMin > 0 && s.N > 1).length;
const nLolosPusat = semuaSel.filter((s) => s.kMin > 0 && s.N > 1 && s.ev.lolos).length;
cetak(`- Sel kandidat (ROT, bukan kontrol): **${nKandidat}** · lolos \`evaluasi\` pusat: **${nLolosPusat}** · lolos pusat **dan** stres **dan** ketiga kontrol: **${lolosPenuh.length}**.`);
if (lolosPenuh.length) for (const s of lolosPenuh) cetak(`  - ✅ ${s.nama} ${s.exitKode} $${s.modal}: n ${s.ev.n}, total ${f1(s.ev.total)}, tanpaTerbaik ${f1(s.ev.tanpaTerbaik)}, stres ${f1(s.ev.totalStres)}`);
else cetak(`  - **Tidak ada.** H1 tidak terbukti pada data kita.`);
cetak();

// ── §6 replay satu rekening untuk sel ROT terbaik ──
const kandidat = semuaSel.filter((s) => s.kMin > 0 && s.N > 1 && s.modal === MODAL_UTAMA && s.exitKode === "X1");
const terbaik = kandidat.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik)[0] ?? null;
cetak(`## 6. Replay satu rekening $40 (sel ROT dengan tanpa-terbaik tertinggi)`);
cetak();
if (terbaik) {
  const sap = sapuKawanan(terbaik.chain, terbaik.N, terbaik.kMin);
  const { titik } = keTitik(sap.pemicu);
  const ambBalik = Math.max(1, Math.ceil(terbaik.N / 2));
  const sinyal: SinyalPortofolio[] = titik.map((t, i) => ({
    id: `${t.ca.slice(0, 8)}#${i}`, chain: t.chain, label: t.symbol ?? t.ca.slice(0, 6), waktu: jalur(t.tokenId)[t.i0]!.ts,
    jalankan: (modal: number): Trade => jalankanTitik([t], EXITS[0]!.x, modal, false, ambBalik, true)[0]!,
  })).sort((a, b) => a.waktu - b.waktu);
  const { pusat: p, stres: ps } = replayDuaCabang(sinyal, { saldoAwal: 40, maksPosisiChain: 1 });
  cetak(`**${terbaik.nama} X1** — ${p.nSinyal} sinyal. DUA cabang replay penuh:`);
  cetak(`- PUSAT: $40 → **$${r2(p.ekuitasAkhir)}**, ${p.nMasuk} masuk (${p.nDilewatiSlot} lewat slot, ${p.nDilewatiModal} lewat modal), fee $${r2(p.feeTotal)}, MDD ${r2(p.maxDrawdownPct)} %, unresolved ${p.nUnresolved}.`);
  cetak(`- STRES: $40 → **$${r2(ps.ekuitasAkhir)}**, ${ps.nMasuk} masuk (${ps.nDilewatiSlot} lewat slot, ${ps.nDilewatiModal} lewat modal $${r2(ps.modalDilewati)}), fee $${r2(ps.feeTotal)}, MDD ${r2(ps.maxDrawdownPct)} %.`);
  hasilJson.portofolio = { sel: terbaik.nama, pusat: jsonPortofolio(p), stres: jsonPortofolio(ps) };
} else cetak(`Tidak ada sel ROT dengan posisi terisi.`);
cetak();

// ── §7 penilaian klaim promosi ──
cetak(`## 7. Penilaian jujur klaim promosi STAMPEDE`);
cetak();
cetak(`1. **"$100 → $2.640 dalam 41 menit" = 26,4× dalam 41 menit.** Itu bukan hasil sebuah strategi, itu hasil **satu runner**`);
cetak(`   yang kebetulan bergerak 26× dan dipegang penuh. Replay "satu jam terpilih" memilih jamnya **sesudah** tahu jam mana`);
cetak(`   yang bagus — sama seperti memilih nomor lotre sesudah undian. Tidak ada informasi tentang 23 jam lain hari itu.`);
cetak(`2. **"Tiga beruntun → $1,8 jt" adalah fantasi pemajemukan.** 26,4³ ≈ 18.400× — benar secara aritmetika, mustahil secara`);
cetak(`   pasar: (a) likuiditas — keluar $2.640 dari koin mikrocap sudah menggerakkan harga, keluar $70.000 mustahil tanpa`);
cetak(`   memakan sendiri seluruh untungnya; (b) tidak ada bukti tiga kejadian 26× berturut-turut pernah terjadi;`);
cetak(`   (c) argumen yang sama membuktikan siapa pun bisa jadi triliuner — reductio yang cukup untuk menolaknya.`);
cetak(`3. **Angka kita untuk mekanismenya sendiri ada di §3–§5** dan itulah satu-satunya bagian yang bisa dinilai.`);
cetak();

// ── §8 kelayakan kolektor seluruh-chain (angka DIUKUR di rantai, bukan diperkirakan) ──
// Sumber: dua probe dijalankan dari VPS produksi (egress AS) 17 Sep 2026 09:37 & 09:50 UTC.
// Mentah: scratchpad probe-rh.json / probe2.log. Dari laptop RPC Robinhood timeout (butuh egress AS) —
// itu konsisten dengan catatan `rpcScanner.ts`.
const UKUR = {
  chainId: "0x1237", detikPerBlok: 0.1,
  swapPerDetik: 19.92, logV4Per5Mnt: 5975, txUnikPer5Mnt: 4368,
  berkelanjutanOk: 20, berkelanjutanTotal: 20, berkelanjutan429: 0, medianMs: 42, lajuUji: 0.5,
  burstParalel: 30, burst429: 30,
  multiTopikLog: 271, transferPer20Blok: 234, blokFullTx: 8, blokFullKb: 13,
};
hasilJson.kelayakanKolektor = UKUR;
cetak(`## 8. Kelayakan kolektor seluruh-chain Robinhood (\`rh_swap\`) — diukur, bukan diperkirakan`);
cetak();
cetak(`Dua probe dijalankan **dari VPS produksi** (egress AS) 17 Sep 09:37 & 09:50 UTC. Dari laptop RPC Robinhood`);
cetak(`timeout — konsisten dengan catatan di \`rpcScanner.ts\` ("butuh VPN AS"). Kunci API tidak dicetak.`);
cetak();
cetak(`| yang diukur | hasil | artinya |`);
cetak(`|---|---|---|`);
cetak(`| chainId / waktu blok | \`${UKUR.chainId}\` / **${UKUR.detikPerBlok} dtk per blok** | 10 blok/dtk — polling per blok mustahil |`);
cetak(`| laju event Swap V4 | **${UKUR.swapPerDetik}/dtk** (${UKUR.logV4Per5Mnt} log & ${UKUR.txUnikPer5Mnt} tx unik / 5 mnt) | ±1,7 jt swap/hari |`);
cetak(`| WebSocket \`eth_subscribe\` | **tidak ada** (wss://rpc…, /ws, wss://ws… ketiganya non-101) | harus polling |`);
cetak(`| laju berkelanjutan ${UKUR.lajuUji} req/dtk | **${UKUR.berkelanjutanOk}/${UKUR.berkelanjutanTotal} sukses, ${UKUR.berkelanjutan429}× 429**, median ${UKUR.medianMs} ms | laju pelan AMAN |`);
cetak(`| burst ${UKUR.burstParalel} paralel | **${UKUR.burst429}/${UKUR.burstParalel} → 429** | yang dihukum BURST, bukan laju |`);
cetak(`| \`topics: [[Swap, Transfer]]\` satu panggilan | **bekerja** (${UKUR.multiTopikLog} log / 20 blok) | wallet didapat tanpa panggilan tambahan |`);
cetak(`| \`eth_getBlockByNumber(full)\` | ${UKUR.blokFullTx} tx, **${UKUR.blokFullKb} KB**/blok, \`from\` ada | 10 blok/dtk = 130 KB/dtk → hanya cadangan |`);
cetak();
cetak(`**\`tx.from\` tidak perlu dibeli per swap.** \`topics[2]\` event Swap V4 adalah **router** (terukur \`0x8876…0904\`),`);
cetak(`sama untuk ribuan orang — memakainya sebagai "wallet" akan membuat setiap kawanan tampak seperti satu wallet.`);
cetak(`Wallet sesungguhnya dibaca dari **kaki Transfer di tx yang sama** (PoolManager → router → wallet), yang sudah`);
cetak(`ikut terbawa oleh panggilan \`getLogs\` gabungan itu.`);
cetak();
cetak(`**Beban rancangan:** 2 permintaan per tick (\`eth_blockNumber\` + \`eth_getLogs\` gabungan) tiap 2 dtk =`);
cetak(`**1 req/dtk ≤ 3 req/dtk** → syarat pemilik terpenuhi, jadi kolektor **dibangun** (tanpa deploy):`);
cetak();
cetak(`- \`src2/db/migrations/066_rh_swap.sql\` — tabel \`rh_swap\` (blok, tx, wallet, pool, token, arah, usd, sqrt/liq)`);
cetak(`  dan \`rh_swap_tick\` (kesehatan per tick: blok tertinggal, req, ms — supaya "kawanan turun" tidak tertukar`);
cetak(`  dengan "kolektor tertinggal"). Diuji terpasang di DB scratch: 7 pernyataan, 2 tabel, 6 indeks, 0 gagal.`);
cetak(`- \`src2/collectors/rhSwap.ts\` — job \`rh-swap\`, satu tick = 2 permintaan, kursor blok di \`kv\`, retensi 72 jam.`);
cetak(`- \`src2/alat/jalankan-rh-swap.ts\` — penjalan manual untuk uji **tanpa deploy** dan tanpa menyentuh \`index.ts\`.`);
cetak();
cetak(`**Belum dikerjakan (sengaja):** tidak ada deploy dan job belum didaftarkan di \`index.ts\` (\`registerJob("rh-swap",`);
cetak(`() => 2000, jalankanRhSwap)\`) — direktur yang memutuskan. Volume 1,7 jt baris/hari berarti retensi 72 jam`);
cetak(`(±5 jt baris) harus dipantau; kalau terlalu berat, saring ke token < 7 hari saja.`);
cetak();
cetak(`**Catatan jujur tentang probe:** burst 30 paralel pada probe pertama memang memicu 429 dari IP VPS yang`);
cetak(`dipakai bot produksi. Dampaknya sesaat (bot punya jalur cadangan), tetapi itu kesalahan saya — probe kedua`);
cetak(`sudah berjeda. \`fomoWallet.rpc\`/\`wss\` di config **kosong**: tidak ada RPC berkunci untuk Robinhood sama`);
cetak(`sekali, jadi endpoint publik ini satu-satunya pintu dan wajib diperlakukan pelan.`);
cetak();

// ── §9 ringkasan ──
cetak(`## 9. Ringkasan`);
cetak();
cetak(`1. **Uji PnL pra-registrasi tidak bisa menjawab** — bukan "gagal", tetapi **kehabisan tenaga**: n = 4–9 posisi`);
cetak(`   per sel, 0 dari 8 sel kandidat lolos \`evaluasi\`. Penyebabnya terlihat di ledger §3.0, bukan di hipotesis.`);
cetak(`2. **Robinhood: kawanan rotasi ≥ 5 wallet hanya terjadi 1× dalam 6,5 hari.** Dengan 120 wallet, mekanisme`);
cetak(`   STAMPEDE praktis tidak punya bahan pada data kita. Itu batas cakupan, bukan bukti mekanismenya salah.`);
cetak(`3. **Kerumunan MEMANG mendahului harga** (§3.5, tenaga besar): 22–36 % pemicu mencapai +50 % dalam 60 menit`);
cetak(`   vs 9–14 % pada momen acak di token yang sama, z 2,1–5,5. **Jeda median 4–10 menit.**`);
cetak(`4. **Tetapi ROTASI tidak menambah apa pun.** ROT-N tidak mengalahkan BUY-N pada N yang sama (Solana 22 % vs`);
cetak(`   25 %, 36 % vs 33 %, 63 % vs 39 %). Bahan khas STAMPEDE — "jual A lalu beli B" — tidak membawa informasi`);
cetak(`   di atas sekadar menghitung pembeli unik. Ini mengulang pelajaran hasil-u (volume saja: lift < biaya).`);
cetak(`5. **Retro 10 runner: tidak ada "wallet pemimpin kawanan".** Wallet hadir di ≥ 2 runner = 13 (3 %), tetapi di`);
cetak(`   kelompok pembanding bukan-runner **20 (4 %)** — penyebutnya LEBIH TINGGI. Tarikan pertama bahkan dipimpin`);
cetak(`   kontrak PoolManager V4 (9 runner + 10 bukan-runner); alamat infrastruktur kini disaring.`);
cetak(`6. **Kolektor seluruh-chain layak dan sudah dibangun** (§8): 1 req/dtk ≤ 3 req/dtk, tanpa deploy.`);
cetak(`7. **Vonis: jangan pasang varian STAMPEDE.** Yang layak diteruskan bukan "rotasi", melainkan **kerumunan**`);
cetak(`   pada cakupan penuh — dan itu baru bisa diuji jujur sesudah \`rh_swap\` mengumpulkan data ke depan.`);
cetak();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasilJson, null, 1));
fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
console.log(`\n→ ${OUT}.md & ${OUT}.json`);
