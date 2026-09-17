// ============================================================================
// ISI-MUNDUR JALUR HARGA UNTUK CALL KOL LAMA (18 Sep 2026)
//
// MASALAH YANG DITUTUP: roster KOL 17 Sep menemukan 326 posting 14 hari, 67 menyebut token, hanya 8 cocok
// dengan tabel `tokens`, dan hanya 6 punya jalur harga → NOL handle bisa divonis (ambang ≥5 call terverifikasi).
// Penyempitnya bukan Nitter, melainkan cakupan harga kita. Modul ini mengambil OHLCV JAM dari GeckoTerminal
// untuk token yang saat call diposting belum pernah kita potret, dan menaruhnya di tabel TERPISAH
// `harga_backfill` (migrasi 077).
//
// KENAPA BUKAN token_snapshots: snapshot = pengamatan langsung bot dan dipakai pemantau posisi, kapitulasi,
// absorpsi, runner. Menyuntik candle bursa ke sana membuat backfill menyamar jadi data live dan mencemari
// semuanya. Di sini backfill berdiri sendiri, berlabel sumber, dan penilaian yang memakainya WAJIB berkata
// "dari backfill" (kol_call.catatan, alasan kol_roster, kolom n_call_backfill).
//
// BATAS BIAYA: GeckoTerminal ±30 permintaan/menit. Jeda antar permintaan 2,1 dtk dijaga di sini, dan tiap
// pemanggil memberi ANGGARAN permintaan (baku 300). Tanpa anggaran, isi-mundur satu jalan bisa memakan jatah
// Gecko milik pemantau posisi — pelajaran "Alchemy kuota habis" 6 Sep.
//
// SIFAT MODUL: arsip harga. Tidak membuka posisi, tidak mengirim kartu, tidak menambah saringan.
// ============================================================================
import type Database from "better-sqlite3";
import { fetchOhlcv, geckoMendukung, poolTerlikuidGecko } from "../collectors/geckoterminal.js";
import { searchPairsSemuaChain } from "../collectors/dexscreener.js";
import type { Candle, Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { randomUUID } from "node:crypto";

const JAM = 3_600_000;
const JEDA_GECKO_MS = 2_100;          // ±30 permintaan/menit
const CHAIN_GECKO: Chain[] = ["solana", "bsc", "base", "arc"];
/** Nama chain di GMGN kline (Robinhood tidak ada di GeckoTerminal — inilah satu-satunya candle historisnya). */
const CHAIN_GMGN: Record<string, string> = { robinhood: "robinhood", bsc: "bsc", base: "base", solana: "sol" };

export const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function chainGecko(chain: string): Chain | null {
  const c = CHAIN_GECKO.find((x) => x === chain);
  return c && geckoMendukung(c) ? c : null;
}

export const adaTabel = (db: Database.Database, nama: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);

const punya = new WeakMap<Database.Database, boolean>();
/** Apakah DB ini punya tabel harga_backfill (di-cache: dipanggil per penilaian call). */
export function punyaBackfill(db: Database.Database): boolean {
  const c = punya.get(db);
  if (c !== undefined) return c;
  const v = adaTabel(db, "harga_backfill");
  punya.set(db, v);
  return v;
}

export interface BarisBackfill {
  tokenId: number | null;
  chain: string;
  ca: string;
  pool: string | null;
  ts: number;               // ms, awal candle
  harga: number;            // close
  tinggi: number | null;
  rendah: number | null;
  volume: number | null;
  sumber: string;
}

/** Tulis baris backfill (INSERT OR IGNORE — kunci unik chain+ca+ts+sumber membuat isi-mundur idempoten). */
export function simpanBackfill(db: Database.Database, rows: BarisBackfill[], now = Date.now()): number {
  if (!rows.length || !punyaBackfill(db)) return 0;
  const ins = db.prepare(
    `INSERT OR IGNORE INTO harga_backfill (token_id, chain, ca, pool, ts, harga, tinggi, rendah, volume, sumber, diambil_pada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let n = 0;
  db.transaction((rs: BarisBackfill[]) => {
    for (const r of rs) {
      if (!(r.harga > 0) || !Number.isFinite(r.ts)) continue;
      n += ins.run(r.tokenId, r.chain, r.ca, r.pool, Math.round(r.ts), r.harga, r.tinggi, r.rendah, r.volume, r.sumber, now).changes;
    }
  })(rows);
  return n;
}

/** Sudahkah token ini punya jalur harga LANGSUNG (snapshot/mikro) di rentang ini? */
export function adaJalurLangsung(db: Database.Database, tokenId: number, dari: number, sampai: number): boolean {
  const cek = (sql: string): boolean => {
    try { return !!db.prepare(sql).get(tokenId, dari, sampai); } catch { return false; }
  };
  return cek("SELECT 1 FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 LIMIT 1")
    || cek("SELECT 1 FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? AND harga > 0 LIMIT 1");
}

export function adaJalurBackfill(db: Database.Database, chain: string, ca: string, dari: number, sampai: number): boolean {
  if (!punyaBackfill(db)) return false;
  return !!db.prepare("SELECT 1 FROM harga_backfill WHERE chain = ? AND ca = ? AND ts BETWEEN ? AND ? LIMIT 1").get(chain, ca, dari, sampai);
}

/** Tautkan baris backfill ke tokens.id sesudah token-nya masuk DB (resolusi sebutan menulis token belakangan). */
export function tautkanTokenBackfill(db: Database.Database, tokenId: number, chain: string, ca: string): number {
  if (!punyaBackfill(db)) return 0;
  return db.prepare("UPDATE harga_backfill SET token_id = ? WHERE token_id IS NULL AND chain = ? AND ca = ?").run(tokenId, chain, ca).changes;
}

// ---------------------------------------------------------------------------
// Pengambilan
// ---------------------------------------------------------------------------
export interface Anggaran {
  /** sisa permintaan jaringan yang boleh dipakai (Gecko + DexScreener) */
  sisa: number;
  terakhir: number;         // ms permintaan Gecko terakhir (penjaga jeda)
}

export const anggaranBaru = (maks = 300): Anggaran => ({ sisa: maks, terakhir: 0 });

async function jaga(a: Anggaran): Promise<boolean> {
  if (a.sisa <= 0) return false;
  const lewat = Date.now() - a.terakhir;
  if (lewat < JEDA_GECKO_MS) await tidur(JEDA_GECKO_MS - lewat);
  a.sisa--;
  a.terakhir = Date.now();
  return true;
}

/** Pengambil candle yang bisa diganti pada uji (tanpa jaringan). */
export type AmbilCandle = (chain: Chain, pool: string, tokenCa: string, limit: number, beforeDetik?: number) => Promise<Candle[]>;
const ambilCandleAsli: AmbilCandle = (chain, pool, tokenCa, limit, beforeDetik) =>
  fetchOhlcv(chain, pool, "hour", 1, limit, tokenCa, beforeDetik);

export interface PermintaanBackfill {
  tokenId: number | null;
  chain: string;
  ca: string;
  pool: string | null;
  dari: number;             // ms
  sampai: number;           // ms
}

export interface HasilBackfill {
  baris: number;
  req: number;
  sumber: string | null;
  sebab: string | null;     // kenapa gagal — dilaporkan apa adanya di docs/riset/kol-roster.md
}

/**
 * Isi-mundur satu token dari OHLCV jam GeckoTerminal. Maksimal `maksHalaman` permintaan candle (tiap halaman
 * ≤1000 jam ≈ 41 hari), plus ≤1 permintaan untuk mencari pool bila `pool` belum diketahui.
 */
export async function backfillTokenGecko(
  db: Database.Database,
  p: PermintaanBackfill,
  a: Anggaran,
  o: { maksHalaman?: number; ambil?: AmbilCandle; now?: number } = {},
): Promise<HasilBackfill> {
  const now = o.now ?? Date.now();
  const ambil = o.ambil ?? ambilCandleAsli;
  const maksHalaman = o.maksHalaman ?? 2;
  const chain = chainGecko(p.chain);
  if (!chain) return { baris: 0, req: 0, sumber: null, sebab: `chain ${p.chain} tidak didukung GeckoTerminal` };

  let req = 0;
  let pool = p.pool;
  if (!pool) {
    if (!(await jaga(a))) return { baris: 0, req, sumber: null, sebab: "anggaran permintaan habis" };
    req++;
    pool = await poolTerlikuidGecko(chain, p.ca);
    if (!pool) return { baris: 0, req, sumber: null, sebab: "pool tidak ditemukan di GeckoTerminal" };
  }

  const rows: BarisBackfill[] = [];
  let before = Math.floor(Math.min(now, p.sampai) / 1000);
  for (let h = 0; h < maksHalaman; h++) {
    const butuhJam = Math.ceil((Math.min(now, p.sampai) - p.dari) / JAM) + 2;
    const limit = Math.min(1000, Math.max(24, butuhJam));
    if (!(await jaga(a))) break;
    req++;
    const candles = await ambil(chain, pool, p.ca, limit, before);
    if (!candles.length) break;
    for (const c of candles) {
      rows.push({
        tokenId: p.tokenId, chain: p.chain, ca: p.ca, pool,
        ts: c.ts * 1000, harga: c.close, tinggi: c.high, rendah: c.low, volume: c.volume,
        sumber: "gecko:hour",
      });
    }
    const paling = Math.min(...candles.map((c) => c.ts));
    if (paling * 1000 <= p.dari) break;        // sudah menjangkau waktu call
    before = paling;                           // mundur satu halaman lagi
  }
  if (!rows.length) return { baris: 0, req, sumber: null, sebab: "GeckoTerminal tidak punya candle untuk pool ini" };
  const n = simpanBackfill(db, rows, now);
  return { baris: n, req, sumber: "gecko:hour", sebab: null };
}

/**
 * ROBINHOOD (dan chain lain yang tidak diindeks GeckoTerminal): candle jam dari GMGN kline — sumber yang sama
 * dengan `alat/backtest-sl.ts`, jadi angkanya sebanding dengan backtest kita yang lain.
 *
 * Kenapa perlu: jalan pertama 18 Sep 2026, 11 dari 13 target backfill gagal hanya karena chain-nya `robinhood`,
 * dan justru di situlah sebagian besar token yang disebut KOL berada. Tanpa jalur ini, "isi-mundur" hanya
 * menyentuh Solana/BSC/Base dan roster tetap kosong.
 *
 * BATAS: GMGN memberi ≤100 candle per permintaan (≈4 hari pada resolusi 1 jam) dan jatahnya DIBAGI dengan
 * order live (lihat penjaga `dataGmgnDitahan` di util/http). Karena itu `maksHalaman` kecil dan semua
 * permintaan lewat anggaran yang sama.
 */
export async function backfillTokenGmgn(
  db: Database.Database,
  p: PermintaanBackfill,
  a: Anggaran,
  o: { maksHalaman?: number; now?: number; apiKey?: string | null } = {},
): Promise<HasilBackfill> {
  const now = o.now ?? Date.now();
  // 100 candle jam per permintaan → halaman dihitung dari lebar jendela, dibatasi 8 (≈33 hari)
  const maksHalaman = o.maksHalaman ?? Math.min(8, Math.max(1, Math.ceil((Math.min(now, p.sampai) - p.dari) / (100 * JAM))));
  const ch = CHAIN_GMGN[p.chain];
  if (!ch) return { baris: 0, req: 0, sumber: null, sebab: `chain ${p.chain} tidak ada di GMGN kline` };
  const key = o.apiKey ?? getConfig().sumberData.gmgnApiKey ?? "";
  if (!key) return { baris: 0, req: 0, sumber: null, sebab: "kunci GMGN tidak ada di config" };

  const rows: BarisBackfill[] = [];
  let req = 0;
  let sampai = Math.min(now, p.sampai);
  for (let h = 0; h < maksHalaman; h++) {
    if (!(await jaga(a))) break;
    req++;
    let list: Array<Record<string, unknown>> = [];
    try {
      const u = `https://openapi.gmgn.ai/v1/market/token_kline?chain=${ch}&address=${p.ca}&resolution=1h`
        + `&from=${Math.round(p.dari)}&to=${Math.round(sampai)}&timestamp=${Math.floor(Date.now() / 1000)}&client_id=${randomUUID()}`;
      // `timestamp` + `client_id` adalah NONCE AUTH, bukan parameter data: keduanya harus memakai jam NYATA
      // (bukan `now` alat riset yang bisa mundur berjam-jam) dan hanya boleh dipakai sekali. Salah satu saja
      // meleset → 401 AUTH_CLIENT_ID_REPLAYED, dan seluruh isi-mundur Robinhood kosong (terukur 18 Sep 2026).
      // retries 0 + tanpa cache DISENGAJA: `client_id` di URL hanya boleh dipakai SEKALI. Percobaan ulang
      // otomatis mengirim ulang URL yang sama dan GMGN menolaknya 401 AUTH_CLIENT_ID_REPLAYED (terukur
      // 18 Sep 2026: 22 permintaan, semuanya 401, nol baris). Gagal sekali = mundur, jangan diulang.
      const j = await getJson<{ data?: { list?: Array<Record<string, unknown>> } | Array<Record<string, unknown>> }>(u, { headers: { "X-APIKEY": key }, cacheTtlMs: 0, retries: 0, timeoutMs: 15_000 });
      list = Array.isArray(j.data) ? j.data : (j.data?.list ?? []);
    } catch (err) {
      return { baris: rows.length, req, sumber: null, sebab: `GMGN kline gagal: ${String(err).slice(0, 80)}` };
    }
    if (!list.length) break;
    let paling = Infinity;
    for (const c of list) {
      const ts = Number(c["time"]);
      const close = Number(c["close"]);
      if (!Number.isFinite(ts) || !(close > 0)) continue;
      paling = Math.min(paling, ts);
      rows.push({
        tokenId: p.tokenId, chain: p.chain, ca: p.ca, pool: null, ts,
        harga: close, tinggi: Number(c["high"]) || null, rendah: Number(c["low"]) || null, volume: Number(c["volume"]) || null,
        sumber: "gmgn:1h",
      });
    }
    // JANGAN berhenti hanya karena satu halaman < 100 candle: token yang jarang diperdagangkan memberi
    // halaman tipis di tengah jalan, dan berhenti di situ membuat jendela sekitar call justru tidak terambil
    // (terukur 18 Sep 2026: call terverifikasi turun 30 → 22 gara-gara syarat itu). Berhenti hanya bila sudah
    // menjangkau `dari`, halaman kosong, atau tidak ada kemajuan mundur.
    if (!Number.isFinite(paling) || paling <= p.dari || paling >= sampai) break;
    sampai = paling - 1;                         // mundur satu halaman
  }
  if (!rows.length) return { baris: 0, req, sumber: null, sebab: "GMGN kline kosong untuk token ini (token mati / di luar indeks)" };
  return { baris: simpanBackfill(db, rows, now), req, sumber: "gmgn:1h", sebab: null };
}

/**
 * Cadangan terakhir: DexScreener TIDAK punya OHLCV, jadi yang bisa diisi hanya HARGA KINI. Itu tidak
 * memverifikasi call apa pun (tidak ada harga di detik posting), tetapi menjawab satu hal yang ikut dilaporkan:
 * token itu masih hidup atau sudah mati.
 */
export async function backfillHargaKini(
  db: Database.Database,
  p: { tokenId: number | null; chain: string; ca: string },
  a: Anggaran,
  now = Date.now(),
): Promise<HasilBackfill> {
  if (a.sisa <= 0) return { baris: 0, req: 0, sumber: null, sebab: "anggaran permintaan habis" };
  a.sisa--;
  try {
    const hasil = await searchPairsSemuaChain(p.ca);
    const cocok = hasil.filter((h) => h.address.toLowerCase() === p.ca.toLowerCase()).sort((x, y) => (y.liquidityUsd ?? 0) - (x.liquidityUsd ?? 0))[0];
    if (!cocok?.priceUsd) return { baris: 0, req: 1, sumber: null, sebab: "DexScreener tidak mengenal alamat ini (token mati / chain di luar cakupan)" };
    const n = simpanBackfill(db, [{
      tokenId: p.tokenId, chain: p.chain, ca: p.ca, pool: cocok.pairAddress,
      ts: now, harga: cocok.priceUsd, tinggi: null, rendah: null, volume: null, sumber: "dexscreener:kini",
    }], now);
    return { baris: n, req: 1, sumber: "dexscreener:kini", sebab: "hanya harga kini — tanpa OHLCV, call lama tetap tidak terverifikasi" };
  } catch (err) {
    return { baris: 0, req: 1, sumber: null, sebab: `DexScreener gagal: ${String(err).slice(0, 80)}` };
  }
}

// ---------------------------------------------------------------------------
// Penggerak: isi-mundur semua call yang belum punya jalur harga
// ---------------------------------------------------------------------------
export interface TargetBackfill {
  tokenId: number | null;
  chain: string;
  ca: string;
  pool: string | null;
  /** waktu call paling AWAL untuk token ini (ms) — jalur harga harus mundur sampai sini */
  waktu: number;
  /** waktu call paling AKHIR (ms). Satu token sering disebut berkali-kali berminggu-minggu; kalau jendela
   *  hanya dibangun dari call pertama, call-call berikutnya tetap tanpa jalur harga (terukur 18 Sep 2026:
   *  PONS punya 200+ baris backfill, semuanya sebelum call 10 & 14 Sep, jadi tak satu pun terverifikasi). */
  waktuAkhir?: number;
}

export interface RingkasBackfill {
  target: number;
  lewatPunyaJalur: number;
  berhasil: number;
  baris: number;
  req: number;
  gagal: Array<{ chain: string; ca: string; sebab: string }>;
}

/**
 * Kumpulkan token yang disebut di `kol_call` (dan opsional daftar tambahan dari resolusi sebutan) yang BELUM
 * punya jalur harga di jendela [waktu, waktu+horizonHari].
 */
export function targetDariKolCall(db: Database.Database, o: { horizonHari?: number; maks?: number } = {}): TargetBackfill[] {
  if (!adaTabel(db, "kol_call")) return [];
  const rows = db.prepare(
    `SELECT chain, ca, waktu, MAX(token_id) token_id FROM kol_call
      WHERE ca IS NOT NULL AND chain IS NOT NULL GROUP BY chain, ca, waktu ORDER BY waktu DESC LIMIT ?`,
  ).all((o.maks ?? 500) * 5) as Array<{ chain: string; ca: string; waktu: number; token_id: number | null }>;

  const grup = new Map<string, { chain: string; ca: string; tokenId: number | null; waktu: number[] }>();
  for (const r of rows) {
    const k = `${r.chain}:${r.ca}`;
    const g = grup.get(k) ?? { chain: r.chain, ca: r.ca, tokenId: r.token_id, waktu: [] };
    g.tokenId = g.tokenId ?? r.token_id;
    g.waktu.push(r.waktu);
    grup.set(k, g);
  }

  const out: TargetBackfill[] = [];
  for (const g of grup.values()) {
    // Cakupan diperiksa PER CALL, bukan per token. Satu snapshot di ujung jendela tidak berarti call yang
    // lain punya harga: 18 Sep 2026 pemeriksaan per token membuat 3 token PONS/OPTIMUS dilewati padahal
    // call 10 & 14 Sep-nya kosong, dan call terverifikasi turun 30 → 22.
    const belum = g.waktu.filter((t) => {
      if (g.tokenId && adaJalurLangsung(db, g.tokenId, t, t + 24 * JAM)) return false;
      return !adaJalurBackfill(db, g.chain, g.ca, t, t + 24 * JAM);
    });
    if (!belum.length) continue;
    let pool: string | null = null;
    if (g.tokenId) {
      const t = db.prepare("SELECT pair_address FROM tokens WHERE id = ?").get(g.tokenId) as { pair_address: string | null } | undefined;
      pool = t?.pair_address ?? null;
    }
    out.push({ tokenId: g.tokenId, chain: g.chain, ca: g.ca, pool, waktu: Math.min(...belum), waktuAkhir: Math.max(...belum) });
    if (out.length >= (o.maks ?? 500)) break;
  }
  return out;
}

export async function jalankanBackfill(
  db: Database.Database,
  target: TargetBackfill[],
  o: { maksReq?: number; horizonHari?: number; ambil?: AmbilCandle; now?: number; tanpaGmgn?: boolean } = {},
): Promise<RingkasBackfill> {
  const now = o.now ?? Date.now();
  const horizon = (o.horizonHari ?? 7) * 24 * JAM;
  const a = anggaranBaru(o.maksReq ?? 300);
  const r: RingkasBackfill = { target: target.length, lewatPunyaJalur: 0, berhasil: 0, baris: 0, req: 0, gagal: [] };
  for (const t of target) {
    if (a.sisa <= 0) { r.gagal.push({ chain: t.chain, ca: t.ca, sebab: "anggaran permintaan habis" }); continue; }
    const sampai = Math.min(now, (t.waktuAkhir ?? t.waktu) + horizon);
    const permintaan = { tokenId: t.tokenId, chain: t.chain, ca: t.ca, pool: t.pool, dari: t.waktu - JAM, sampai };
    let h = await backfillTokenGecko(db, permintaan, a, { ambil: o.ambil, now });
    r.req += h.req;
    // Chain di luar GeckoTerminal (Robinhood) → candle jam GMGN. Urutan ini disengaja: Gecko gratis & tak
    // berbagi jatah dengan order live, GMGN sebaliknya, jadi GMGN hanya dipakai kalau memang tidak ada jalan lain.
    if (h.baris === 0 && !o.tanpaGmgn && CHAIN_GMGN[t.chain]) {
      const g = await backfillTokenGmgn(db, permintaan, a, { now });
      r.req += g.req;
      // sebab kedua sumber digabung supaya laporan tahu keduanya sudah dicoba (bukan hanya Gecko)
      h = g.baris > 0 ? g : { ...g, sebab: `${h.sebab ?? "gecko gagal"}; GMGN: ${g.sebab ?? "kosong"}` };
    }
    if (h.baris > 0) {
      r.berhasil++;
      r.baris += h.baris;
      if (t.tokenId) tautkanTokenBackfill(db, t.tokenId, t.chain, t.ca);
    } else {
      r.gagal.push({ chain: t.chain, ca: t.ca, sebab: h.sebab ?? "tanpa sebab" });
    }
  }
  logger.info({ target: r.target, berhasil: r.berhasil, baris: r.baris, req: r.req }, "harga-backfill: selesai");
  return r;
}
