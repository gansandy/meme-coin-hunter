// RADAR ARC — semua swap Arc dibaca langsung dari rantai (16 Sep 2026).
//
// Latar: user mengirim 10 token Arc yang lari (FAZE +4.036 % dalam 6 jam, INDEX +1.479 %, PEPE +866 %, RADIAN +631 %)
// dan bertanya kenapa bot tidak melacak satu pun. Penyebab: penemuan Arc bergantung pada daftar pendek
// GeckoTerminal (trending/new pools halaman 1, sering 429 dari server) dan pemindai trader hanya membaca 6 token
// bervolume terbesar; sebagian runner juga di pool Uniswap V3, padahal pemindai hanya membaca V4.
//
// Radar ini membaca event Swap dari SEMUA pool yang berpasangan USDC:
//   V4: PoolManager 0x8366a39c… topic 0x40e9ce… (poolId di topics[1]); peta poolId → token dari event Initialize
//   V3: topic 0xc42079… tanpa filter alamat (RPC Arc mengizinkan), token0/token1 dibaca sekali per pool
//   V2: topic 0xd78ad9… tanpa filter alamat
// Semua topik diverifikasi langsung di rantai 16 Sep 2026 (src2/alat/cek-arc-swap.ts). Hasil diringkas ke ember
// 5 menit per pool (arc_pool_5m): jumlah swap, beli/jual, volume USD, harga buka/tutup/maks/min.
// Kartu ke grup ARC: 🚀 RUNNER (harga naik tajam + volume nyata) dan 🔥 RAMAI (pool muda dengan volume besar),
// dengan eskalasi saat harga berlipat lagi sejak kartu terakhir.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { notifyArc } from "../events.js";
import { logger } from "../util/logger.js";
import { upsertToken } from "../db/repos.js";
import { bukaPaperArc } from "./arcPaper.js";
import { barisPeluncur, nilaiPeluncurPool } from "./arcPeluncur.js";

const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const USDC_NATIVE = "0x0000000000000000000000000000000000000000";
const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const T_SWAP_V3 = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const T_SWAP_V2 = "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const T_INIT_V4 = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";
const DETIK_PER_BLOK = 0.5;
const EMBER_MS = 5 * 60e3;
const KV_KURSOR = "arc_radar_blok";
const KV_BACKFILL = "arc_radar_backfill_blok";
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usdTeks = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}jt` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
const persen = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x)}%`;

interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string }

// ---------------------------------------------------------------------------------------------------------
// RPC: diserialkan dengan jeda, percobaan ulang saat rate limit, eth_getLogs dibelah saat > 2000 hasil
// ---------------------------------------------------------------------------------------------------------
let terakhirRpc = 0;
async function rpc<T>(method: string, params: unknown[], percobaan = 0): Promise<T> {
  const jeda = getConfig().arcRadar.jedaRpcMs - (Date.now() - terakhirRpc);
  if (jeda > 0) await tidur(jeda);
  terakhirRpc = Date.now();
  let j: { result?: T; error?: { message?: string } };
  try {
    const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30_000) });
    j = (await r.json()) as typeof j;
  } catch (err) {
    if (percobaan < 3) { await tidur(1000 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw err;
  }
  if (j.error) {
    const pesan = j.error.message ?? "rpc error";
    if (/rate limit|internal error|timeout|busy/i.test(pesan) && percobaan < 5) { await tidur(1500 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw new Error(pesan);
  }
  return j.result as T;
}

async function getLogs(filter: { address?: string; topics: (string | null)[] }, dari: number, sampai: number): Promise<LogRpc[]> {
  if (sampai < dari) return [];
  try {
    return await rpc<LogRpc[]>("eth_getLogs", [{ ...filter, fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16) }]);
  } catch (e) {
    if (!/max results|range too large/i.test(String(e)) || sampai - dari < 1) throw e;
    const tengah = Math.floor((dari + sampai) / 2);
    return [...(await getLogs(filter, dari, tengah)), ...(await getLogs(filter, tengah + 1, sampai))];
  }
}

/** eth_call banyak sekaligus dalam satu permintaan HTTP (RPC Arc menerima array JSON-RPC). */
async function callBatch(panggilan: Array<{ to: string; data: string }>): Promise<Array<string | null>> {
  const out: Array<string | null> = new Array(panggilan.length).fill(null);
  for (let i = 0; i < panggilan.length; i += 30) {
    const potong = panggilan.slice(i, i + 30);
    const jeda = getConfig().arcRadar.jedaRpcMs - (Date.now() - terakhirRpc);
    if (jeda > 0) await tidur(jeda);
    terakhirRpc = Date.now();
    try {
      const body = potong.map((p, k) => ({ jsonrpc: "2.0", id: i + k, method: "eth_call", params: [{ to: p.to, data: p.data }, "latest"] }));
      const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      const j = (await r.json()) as Array<{ id: number; result?: string }> | { id: number; result?: string };
      for (const x of Array.isArray(j) ? j : [j]) if (typeof x.id === "number" && x.result && x.result !== "0x") out[x.id] = x.result;
    } catch (err) { logger.warn({ err: String(err) }, "arc-radar: batch eth_call gagal"); }
  }
  return out;
}

const alamatDari = (word: string | undefined) => (word ? ("0x" + word.slice(-40)).toLowerCase() : "");
const wordKe = (data: string, i: number) => data.replace(/^0x/, "").slice(i * 64, (i + 1) * 64);
const uint = (w: string) => (w ? BigInt("0x" + w) : 0n);
const int = (w: string) => { const b = uint(w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
const adalahUsdc = (a: string) => a === USDC_NATIVE || a === USDC_ERC20;
const desimalUsdc = (a: string) => (a === USDC_NATIVE ? 18 : 6);

export function bacaStringAbiRadar(hex: string | null): string | null {
  if (!hex) return null;
  const b = hex.replace(/^0x/, "");
  try {
    if (b.length >= 128) {
      const n = parseInt(b.slice(64, 128), 16);
      if (Number.isFinite(n) && n > 0 && n <= 256) { const t = Buffer.from(b.slice(128, 128 + n * 2), "hex").toString("utf8").replace(/\0/g, "").trim(); if (t) return t; }
    }
    return Buffer.from(b, "hex").toString("utf8").replace(/\0/g, "").trim() || null;
  } catch { return null; }
}

/**
 * Harga USD per 1 token dari sqrtPriceX96 (V3/V4). r = (sqrtP / 2^96)^2 = mentah currency1 per mentah currency0.
 * USDC = currency0 → harga = 10^(decToken − decUsdc) / r ; USDC = currency1 → harga = r × 10^(decToken − decUsdc).
 */
export function hargaDariSqrt(sqrtPriceX96: bigint, usdcSisi: 0 | 1, decUsdc: number, decToken: number): number | null {
  if (sqrtPriceX96 <= 0n) return null;
  const s = Number(sqrtPriceX96) / 2 ** 96;
  const r = s * s;
  if (!Number.isFinite(r) || r <= 0) return null;
  const skala = 10 ** (decToken - decUsdc);
  const h = usdcSisi === 0 ? skala / r : r * skala;
  return Number.isFinite(h) && h > 0 ? h : null;
}

// ---------------------------------------------------------------------------------------------------------
// Peta pool
// ---------------------------------------------------------------------------------------------------------
interface PoolRow { id: string; jenis: string; token: string | null; usdc_sisi: number | null; usdc_dec: number | null; token_dec: number | null; simbol: string | null; nama: string | null; supply: number | null; pada_lahir: number | null; fee_ppm: number | null }

const cachePool = new Map<string, PoolRow | null>();
function poolDariDb(id: string): PoolRow | null | undefined {
  if (cachePool.has(id)) return cachePool.get(id);
  const r = getDb().prepare("SELECT id, jenis, token, usdc_sisi, usdc_dec, token_dec, simbol, nama, supply, pada_lahir, fee_ppm FROM arc_pool WHERE id = ?").get(id) as PoolRow | undefined;
  if (r) cachePool.set(id, r);
  return r;
}

function simpanPool(p: { id: string; jenis: string; token: string | null; usdcSisi: number | null; usdcDec: number | null; blokLahir: number | null; padaLahir: number | null }): void {
  getDb().prepare(
    `INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, blok_lahir, pada_lahir, pada_catat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET blok_lahir = COALESCE(arc_pool.blok_lahir, excluded.blok_lahir), pada_lahir = COALESCE(arc_pool.pada_lahir, excluded.pada_lahir)`,
  ).run(p.id, p.jenis, p.token, p.usdcSisi, p.usdcDec, p.blokLahir, p.padaLahir, Date.now());
  cachePool.delete(p.id);
}

/** Event Initialize V4 → peta poolId → token untuk pool berpasangan USDC. */
function catatInitialize(logs: LogRpc[], waktuBlok: (b: number) => number): number {
  let n = 0;
  const db = getDb();
  const simpan = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const id = (l.topics[1] ?? "").toLowerCase();
      const c0 = alamatDari(l.topics[2]), c1 = alamatDari(l.topics[3]);
      if (!id) continue;
      const blok = Number(l.blockNumber);
      let token: string | null = null, sisi: number | null = null, dec: number | null = null;
      if (adalahUsdc(c0) && !adalahUsdc(c1)) { token = c1; sisi = 0; dec = desimalUsdc(c0); }
      else if (adalahUsdc(c1) && !adalahUsdc(c0)) { token = c0; sisi = 1; dec = desimalUsdc(c1); }
      simpanPool({ id, jenis: "v4", token, usdcSisi: sisi, usdcDec: dec, blokLahir: blok, padaLahir: waktuBlok(blok) });
      n++;
    }
  });
  simpan(logs);
  return n;
}

/** Pool V3/V2 yang belum dikenal: token0/token1 lewat eth_call batch. */
async function kenaliPoolKontrak(alamat: string[], jenis: "v3" | "v2", padaKini: number): Promise<void> {
  const baru = alamat.filter((a) => poolDariDb(a) === undefined);
  if (baru.length === 0) return;
  // token0, token1, fee() (V3; V2 tidak punya fee() → 3000 ppm = 0,3 %)
  const hasil = await callBatch(baru.flatMap((a) => [{ to: a, data: "0x0dfe1681" }, { to: a, data: "0xd21220a7" }, { to: a, data: "0xddca3f43" }]));
  const updFee = getDb().prepare("UPDATE arc_pool SET fee_ppm = ? WHERE id = ?");
  for (let i = 0; i < baru.length; i++) {
    const t0 = hasil[i * 3] ? alamatDari(hasil[i * 3]!) : "";
    const t1 = hasil[i * 3 + 1] ? alamatDari(hasil[i * 3 + 1]!) : "";
    let token: string | null = null, sisi: number | null = null, dec: number | null = null;
    if (t0 && t1) {
      if (adalahUsdc(t0) && !adalahUsdc(t1)) { token = t1; sisi = 0; dec = desimalUsdc(t0); }
      else if (adalahUsdc(t1) && !adalahUsdc(t0)) { token = t0; sisi = 1; dec = desimalUsdc(t1); }
    }
    simpanPool({ id: baru[i]!, jenis, token, usdcSisi: sisi, usdcDec: dec, blokLahir: null, padaLahir: padaKini });
    const feeHex = hasil[i * 3 + 2];
    const fee = jenis === "v2" ? 3000 : feeHex ? Number(uint(wordKe(feeHex, 0))) : null;
    if (fee !== null && Number.isFinite(fee) && fee >= 0 && fee <= 1_000_000) { updFee.run(fee, baru[i]!); cachePool.delete(baru[i]!); }
  }
}

/** Desimal, simbol, nama, supply token yang belum dibaca (batch). */
async function lengkapiToken(poolIds: string[]): Promise<void> {
  const db = getDb();
  const perlu = new Map<string, string[]>(); // token → pool ids
  for (const id of poolIds) {
    const p = poolDariDb(id);
    if (!p || !p.token || p.token_dec !== null) continue;
    perlu.set(p.token, [...(perlu.get(p.token) ?? []), id]);
  }
  const token = [...perlu.keys()].slice(0, 120);
  if (token.length === 0) return;
  await isiMetaToken(token);
  for (const ids of perlu.values()) for (const id of ids) cachePool.delete(id);
}

/**
 * Baca desimal/simbol/nama/supply token lewat batch. Bila panggilan desimal GAGAL (rate limit), baris TIDAK ditulis
 * supaya dicoba lagi tick berikutnya — menulis desimal tebakan 18 membuat harga salah permanen (uji 16 Sep: harga 2,9e-39).
 */
async function isiMetaToken(token: string[]): Promise<void> {
  if (token.length === 0) return;
  const db = getDb();
  const hasil = await callBatch(token.flatMap((t) => [
    { to: t, data: "0x313ce567" }, { to: t, data: "0x95d89b41" }, { to: t, data: "0x06fdde03" }, { to: t, data: "0x18160ddd" },
  ]));
  const upd = db.prepare("UPDATE arc_pool SET token_dec = ?, simbol = ?, nama = ?, supply = ? WHERE token = ?");
  const tulis = db.transaction(() => {
    for (let i = 0; i < token.length; i++) {
      const decHex = hasil[i * 4];
      if (!decHex) continue; // gagal dibaca → coba lagi nanti
      const dec = Number(uint(wordKe(decHex, 0)));
      if (!Number.isFinite(dec) || dec < 0 || dec > 36) continue;
      const decAman = dec;
      const simbol = bacaStringAbiRadar(hasil[i * 4 + 1] ?? null);
      const nama = bacaStringAbiRadar(hasil[i * 4 + 2] ?? null);
      const supplyHex = hasil[i * 4 + 3];
      const supply = supplyHex ? Number(uint(wordKe(supplyHex, 0))) / 10 ** decAman : null;
      upd.run(decAman, simbol, nama, supply !== null && Number.isFinite(supply) ? supply : null, token[i]);
    }
  });
  tulis();
  cachePool.clear(); // baris pool berubah → baca ulang dari DB
}

// ---------------------------------------------------------------------------------------------------------
// Ember 5 menit
// ---------------------------------------------------------------------------------------------------------
interface Ember { n: number; beli: number; jual: number; vol: number; buka: number | null; tutup: number | null; maks: number | null; min: number | null; blokPertama: number; blokTerakhir: number }

function tambahSwap(peta: Map<string, Ember>, kunci: string, blok: number, harga: number | null, volUsd: number, beli: boolean | null): void {
  const e = peta.get(kunci) ?? { n: 0, beli: 0, jual: 0, vol: 0, buka: null, tutup: null, maks: null, min: null, blokPertama: blok, blokTerakhir: blok };
  e.n++;
  if (beli === true) e.beli++; else if (beli === false) e.jual++;
  e.vol += volUsd;
  if (harga !== null) {
    if (e.buka === null || blok < e.blokPertama) { e.buka = e.buka === null ? harga : e.buka; }
    if (blok >= e.blokTerakhir) e.tutup = harga;
    e.maks = e.maks === null ? harga : Math.max(e.maks, harga);
    e.min = e.min === null ? harga : Math.min(e.min, harga);
  }
  e.blokPertama = Math.min(e.blokPertama, blok);
  e.blokTerakhir = Math.max(e.blokTerakhir, blok);
  peta.set(kunci, e);
}

function simpanEmber(peta: Map<string, Ember>): void {
  const db = getDb();
  const up = db.prepare(
    `INSERT INTO arc_pool_5m (pool_id, ember, n_swap, n_beli, n_jual, vol_usd, harga_buka, harga_tutup, harga_maks, harga_min)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(pool_id, ember) DO UPDATE SET
       n_swap = arc_pool_5m.n_swap + excluded.n_swap, n_beli = arc_pool_5m.n_beli + excluded.n_beli, n_jual = arc_pool_5m.n_jual + excluded.n_jual,
       vol_usd = arc_pool_5m.vol_usd + excluded.vol_usd,
       harga_buka = COALESCE(arc_pool_5m.harga_buka, excluded.harga_buka),
       harga_tutup = COALESCE(excluded.harga_tutup, arc_pool_5m.harga_tutup),
       harga_maks = MAX(COALESCE(arc_pool_5m.harga_maks, excluded.harga_maks), COALESCE(excluded.harga_maks, arc_pool_5m.harga_maks)),
       harga_min = MIN(COALESCE(arc_pool_5m.harga_min, excluded.harga_min), COALESCE(excluded.harga_min, arc_pool_5m.harga_min))`,
  );
  const tulis = db.transaction(() => {
    for (const [k, e] of peta) {
      const [pool, ember] = k.split("|");
      up.run(pool, Number(ember), e.n, e.beli, e.jual, e.vol, e.buka, e.tutup, e.maks, e.min);
    }
  });
  tulis();
}

// ---------------------------------------------------------------------------------------------------------
// Statistik per token
// ---------------------------------------------------------------------------------------------------------
export interface StatTokenArc {
  token: string; simbol: string | null; nama: string | null; poolUtama: string; jenis: string; umurJam: number | null;
  harga: number | null; mc: number | null;
  vol15: number; vol60: number; vol6j: number; swap15: number; beli60: number; jual60: number;
  naik15: number | null; naik60: number | null; naik6j: number | null;
}

/** Ringkasan semua token aktif dalam `jam` terakhir, dari ember 5 menit (pool terbesar per token = pool utama). */
export function statTokenArc(kini = Date.now(), jam = 6): StatTokenArc[] {
  const db = getDb();
  const rows = db.prepare(
    `SELECT e.pool_id, e.ember, e.n_swap, e.n_beli, e.n_jual, e.vol_usd, e.harga_buka, e.harga_tutup,
            p.token, p.simbol, p.nama, p.jenis, p.pada_lahir, p.supply
       FROM arc_pool_5m e JOIN arc_pool p ON p.id = e.pool_id
      WHERE e.ember >= ? AND p.token IS NOT NULL
      ORDER BY e.ember ASC`,
  ).all(kini - jam * 3600e3) as Array<{ pool_id: string; ember: number; n_swap: number; n_beli: number; n_jual: number; vol_usd: number; harga_buka: number | null; harga_tutup: number | null; token: string; simbol: string | null; nama: string | null; jenis: string; pada_lahir: number | null; supply: number | null }>;

  // pool utama per token = volume 6 jam terbesar
  const volPool = new Map<string, number>();
  for (const r of rows) volPool.set(r.pool_id, (volPool.get(r.pool_id) ?? 0) + r.vol_usd);
  const utama = new Map<string, string>();
  for (const r of rows) {
    const kini_ = utama.get(r.token);
    if (!kini_ || (volPool.get(r.pool_id) ?? 0) > (volPool.get(kini_) ?? 0)) utama.set(r.token, r.pool_id);
  }
  const out = new Map<string, StatTokenArc>();
  const hargaAwal = new Map<string, { t15: number | null; t60: number | null; t6: number | null }>();
  for (const r of rows) {
    const s = out.get(r.token) ?? {
      token: r.token, simbol: r.simbol, nama: r.nama, poolUtama: utama.get(r.token)!, jenis: r.jenis,
      umurJam: null, harga: null, mc: null,
      vol15: 0, vol60: 0, vol6j: 0, swap15: 0, beli60: 0, jual60: 0, naik15: null, naik60: null, naik6j: null,
    };
    const umurEmber = kini - r.ember;
    s.vol6j += r.vol_usd;
    if (umurEmber <= 60 * 60e3) { s.vol60 += r.vol_usd; s.beli60 += r.n_beli; s.jual60 += r.n_jual; }
    if (umurEmber <= 15 * 60e3) { s.vol15 += r.vol_usd; s.swap15 += r.n_swap; }
    if (r.pool_id === s.poolUtama) {
      // Umur = umur POOL UTAMA; tidak diketahui (dipetakan dari struk, belum ketemu Initialize) → null, jangan menebak
      // dari pool lain yang lebih muda (uji 16 Sep: FAZE umur 8 jam tampil 1,6 jam)
      s.umurJam = r.pada_lahir ? (kini - r.pada_lahir) / 3600e3 : null;
      s.jenis = r.jenis;
      const a = hargaAwal.get(r.token) ?? { t15: null, t60: null, t6: null };
      if (r.harga_buka !== null) {
        if (a.t6 === null) a.t6 = r.harga_buka;
        if (a.t60 === null && umurEmber <= 60 * 60e3) a.t60 = r.harga_buka;
        if (a.t15 === null && umurEmber <= 15 * 60e3) a.t15 = r.harga_buka;
      }
      hargaAwal.set(r.token, a);
      if (r.harga_tutup !== null) s.harga = r.harga_tutup;
      if (s.harga !== null && r.supply) s.mc = s.harga * r.supply;
    }
    out.set(r.token, s);
  }
  for (const s of out.values()) {
    const a = hargaAwal.get(s.token);
    // harga tak masuk akal (desimal salah / pool rusak) → jangan dipakai untuk persen naik
    if (s.harga !== null && (s.harga < 1e-15 || s.harga > 1e9)) { s.harga = null; s.mc = null; }
    if (!a || s.harga === null) continue;
    if (a.t15) s.naik15 = (s.harga / a.t15 - 1) * 100;
    if (a.t60) s.naik60 = (s.harga / a.t60 - 1) * 100;
    if (a.t6) s.naik6j = (s.harga / a.t6 - 1) * 100;
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------------------------------------
let jalan = false;

export async function arcRadarTick(): Promise<void> {
  const c = getConfig().arcRadar;
  if (!c.aktif || jalan) return;
  jalan = true;
  const t0 = Date.now();
  try {
    const top = Number(await rpc<string>("eth_blockNumber", []));
    const kini = Date.now();
    const waktuBlok = (b: number) => kini - (top - b) * DETIK_PER_BLOK * 1000;
    const kursor = Number(kvGet(KV_KURSOR) ?? 0);
    const dari = Math.max(kursor > 0 ? kursor + 1 : top - 600, top - c.maksBlokPerTick);
    if (dari > top) return;

    // 1) pool V4 baru (Initialize) di rentang ini
    const init = await getLogs({ address: PM, topics: [T_INIT_V4] }, dari, top);
    catatInitialize(init, waktuBlok);

    // 2) swap V4 / V3 / V2
    const s4 = await getLogs({ address: PM, topics: [T_SWAP_V4] }, dari, top);
    const s3 = await getLogs({ topics: [T_SWAP_V3] }, dari, top);
    const s2 = await getLogs({ topics: [T_SWAP_V2] }, dari, top);
    await kenaliPoolKontrak([...new Set(s3.map((l) => l.address.toLowerCase()))], "v3", kini);
    await kenaliPoolKontrak([...new Set(s2.map((l) => l.address.toLowerCase()))], "v2", kini);
    const poolAktif = new Set<string>([...s4.map((l) => (l.topics[1] ?? "").toLowerCase()), ...s3.map((l) => l.address.toLowerCase()), ...s2.map((l) => l.address.toLowerCase())]);

    // Pool V4 PANAS yang belum terpetakan (lahir sebelum radar menyala & backfill belum sampai): petakan dari struk
    // transaksinya SEBELUM membaca desimal token, supaya harga pool itu sudah terhitung di tick yang sama.
    const hitungTanpaPeta = new Map<string, { n: number; log: LogRpc }>();
    for (const l of s4) {
      const id = (l.topics[1] ?? "").toLowerCase();
      if (!id || poolDariDb(id) !== undefined) continue;
      const e = hitungTanpaPeta.get(id);
      if (e) e.n++; else hitungTanpaPeta.set(id, { n: 1, log: l });
    }
    await petakanPoolPanas(hitungTanpaPeta, kini);
    cachePool.clear();
    await lengkapiToken([...poolAktif]);

    const ember = new Map<string, Ember>();
    let tanpaPeta = 0;
    const kunciEmber = (pool: string, blok: number) => `${pool}|${Math.floor(waktuBlok(blok) / EMBER_MS) * EMBER_MS}`;

    const feePool = new Map<string, number>(); // V4: fee LP dibaca dari tiap event Swap (word 5, ppm)
    for (const l of s4) {
      const pool = (l.topics[1] ?? "").toLowerCase();
      const p = poolDariDb(pool);
      if (!p) { tanpaPeta++; continue; }
      if (!p.token || p.usdc_sisi === null || p.usdc_dec === null) continue;
      const a0 = int(wordKe(l.data, 0)), a1 = int(wordKe(l.data, 1));
      const sp = uint(wordKe(l.data, 2));
      const fee = Number(uint(wordKe(l.data, 5)));
      if (Number.isFinite(fee) && fee >= 0 && fee <= 1_000_000 && (p.fee_ppm === null || p.fee_ppm !== fee)) feePool.set(pool, fee);
      const usdcAmt = p.usdc_sisi === 0 ? a0 : a1;
      const vol = Math.abs(Number(usdcAmt)) / 10 ** p.usdc_dec;
      // V4: delta dari sisi pemanggil — USDC negatif = pemanggil membayar USDC = BELI token
      const beli = usdcAmt === 0n ? null : usdcAmt < 0n;
      const harga = p.token_dec !== null ? hargaDariSqrt(sp, p.usdc_sisi as 0 | 1, p.usdc_dec, p.token_dec) : null;
      tambahSwap(ember, kunciEmber(pool, Number(l.blockNumber)), Number(l.blockNumber), harga, vol, beli);
    }
    for (const l of s3) {
      const pool = l.address.toLowerCase();
      const p = poolDariDb(pool);
      if (!p || !p.token || p.usdc_sisi === null || p.usdc_dec === null) continue;
      const a0 = int(wordKe(l.data, 0)), a1 = int(wordKe(l.data, 1));
      const sp = uint(wordKe(l.data, 2));
      const usdcAmt = p.usdc_sisi === 0 ? a0 : a1;
      const vol = Math.abs(Number(usdcAmt)) / 10 ** p.usdc_dec;
      // V3: delta dari sisi pool — USDC positif = pool menerima USDC = BELI token
      const beli = usdcAmt === 0n ? null : usdcAmt > 0n;
      const harga = p.token_dec !== null ? hargaDariSqrt(sp, p.usdc_sisi as 0 | 1, p.usdc_dec, p.token_dec) : null;
      tambahSwap(ember, kunciEmber(pool, Number(l.blockNumber)), Number(l.blockNumber), harga, vol, beli);
    }
    for (const l of s2) {
      const pool = l.address.toLowerCase();
      const p = poolDariDb(pool);
      if (!p || !p.token || p.usdc_sisi === null || p.usdc_dec === null || p.token_dec === null) continue;
      const in0 = uint(wordKe(l.data, 0)), in1 = uint(wordKe(l.data, 1)), out0 = uint(wordKe(l.data, 2)), out1 = uint(wordKe(l.data, 3));
      const usdcIn = p.usdc_sisi === 0 ? in0 : in1, usdcOut = p.usdc_sisi === 0 ? out0 : out1;
      const tokIn = p.usdc_sisi === 0 ? in1 : in0, tokOut = p.usdc_sisi === 0 ? out1 : out0;
      const usdc = Number(usdcIn > 0n ? usdcIn : usdcOut) / 10 ** p.usdc_dec;
      const tok = Number(tokIn > 0n ? tokIn : tokOut) / 10 ** p.token_dec;
      const harga = tok > 0 ? usdc / tok : null;
      tambahSwap(ember, kunciEmber(pool, Number(l.blockNumber)), Number(l.blockNumber), harga, usdc, usdcIn > 0n);
    }
    simpanEmber(ember);
    if (feePool.size) {
      const upd = getDb().prepare("UPDATE arc_pool SET fee_ppm = ? WHERE id = ?");
      const tulis = getDb().transaction(() => { for (const [id, fee] of feePool) upd.run(fee, id); });
      tulis();
      for (const id of feePool.keys()) cachePool.delete(id);
    }
    kvSet(KV_KURSOR, String(top));
    segarkanTokenArc(kini);

    // 3) backfill peta pool V4 ke belakang (pool lama yang lahir sebelum radar menyala), beberapa potong per tick
    await backfillInitialize(top, waktuBlok);

    // 4) kartu
    const kartu = await periksaKartu(kini);

    // 5) pangkas ember lama (sekali per jam)
    if (Date.now() - Number(kvGet("arc_radar_pangkas") ?? 0) > 3600e3) {
      getDb().prepare("DELETE FROM arc_pool_5m WHERE ember < ?").run(kini - c.simpanJam * 3600e3);
      kvSet("arc_radar_pangkas", String(Date.now()));
    }
    logger.info(`arc-radar: blok ${dari}-${top}, swap v4 ${s4.length} v3 ${s3.length} v2 ${s2.length}, ${poolAktif.size} pool aktif (${tanpaPeta} swap v4 belum terpetakan), ${kartu} kartu, ${Math.round((Date.now() - t0) / 1000)} dtk`);
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-radar gagal");
  } finally {
    jalan = false;
  }
}

/**
 * Peta cepat pool V4 PANAS dari struk satu transaksi swap-nya (tanpa GeckoTerminal yang sering 429, tanpa menunggu
 * backfill). Diverifikasi di struk FAZE 16 Sep 2026:
 *   - token = Transfer yang jumlahnya PERSIS |amount0| atau |amount1| dari event Swap → sisi token diketahui;
 *   - USDC native tercatat sebagai Transfer dari alamat sistem 0xffff…fffe (18 desimal), bukan kontrak 0x3600;
 *     USDC ERC-20 (0x3600, 6 desimal) tercatat biasa. Native selalu currency0.
 */
const USDC_SISTEM_NATIVE = "0xfffffffffffffffffffffffffffffffffffffffe";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
async function petakanPoolPanas(contoh: Map<string, { n: number; log: LogRpc }>, kini: number): Promise<void> {
  const calon = [...contoh.entries()].filter(([, v]) => v.n >= 10).sort((a, b) => b[1].n - a[1].n).slice(0, 25);
  let n = 0;
  for (const [poolId, v] of calon) {
    try {
      const a0 = int(wordKe(v.log.data, 0)), a1 = int(wordKe(v.log.data, 1));
      const abs0 = a0 < 0n ? -a0 : a0, abs1 = a1 < 0n ? -a1 : a1;
      const struk = await rpc<{ logs: Array<{ address: string; topics: string[]; data: string }> } | null>("eth_getTransactionReceipt", [v.log.transactionHash]);
      if (!struk) continue;
      let token: string | null = null, sisiToken: 0 | 1 | null = null, adaNative = false, adaErc20 = false;
      for (const x of struk.logs) {
        if (x.topics[0] !== TRANSFER) continue;
        const dari = alamatDari(x.topics[1]), ke = alamatDari(x.topics[2]);
        if (dari !== PM && ke !== PM) continue;
        const alamat = x.address.toLowerCase();
        if (alamat === USDC_SISTEM_NATIVE) { adaNative = true; continue; }
        if (alamat === USDC_ERC20) { adaErc20 = true; continue; }
        const jumlah = uint(x.data.replace(/^0x/, "").slice(0, 64));
        if (token === null && jumlah === abs1) { token = alamat; sisiToken = 1; }
        else if (token === null && jumlah === abs0) { token = alamat; sisiToken = 0; }
      }
      if (!token || sisiToken === null || (!adaNative && !adaErc20)) continue;
      const usdcDec = adaNative ? 18 : 6;
      simpanPool({ id: poolId, jenis: "v4", token, usdcSisi: sisiToken === 1 ? 0 : 1, usdcDec, blokLahir: null, padaLahir: null });
      n++;
    } catch (err) { logger.warn({ err: String(err), poolId }, "arc-radar: peta pool dari struk gagal"); }
  }
  if (n) logger.info(`arc-radar: ${n} pool panas dipetakan dari struk transaksi (belum ${Math.max(0, contoh.size - n)} pool sepi)`);
  void kini;
}

/**
 * Tulis harga/MC/pool utama token Arc aktif ke tabel tokens (sumber "arc-radar"): pemantau posisi & pantau cepat memakai
 * harga on-chain ini, tidak lagi bergantung GeckoTerminal yang sering 429. pair_address = pool utama (poolId V4 / alamat V3).
 */
function segarkanTokenArc(kini: number): void {
  let n = 0;
  for (const s of statTokenArc(kini, 1)) {
    if (s.vol60 < 1000 || !s.harga || (s.simbol ?? "").toLowerCase() === "usdc") continue;
    if (n++ >= 200) break;
    try {
      upsertToken({ chain: "arc", address: s.token, symbol: s.simbol, name: s.nama, priceUsd: s.harga, mcapUsd: s.mc, pairAddress: s.poolUtama, vol24hUsd: s.vol6j, vol1hUsd: s.vol60, buys1h: s.beli60, sells1h: s.jual60, source: "arc-radar" });
    } catch (err) { logger.warn({ err: String(err), token: s.token }, "arc-radar: upsert token gagal"); }
  }
}

async function backfillInitialize(top: number, waktuBlok: (b: number) => number): Promise<void> {
  const c = getConfig().arcRadar;
  const target = top - Math.round((c.backfillJam * 3600) / DETIK_PER_BLOK);
  let bawah = Number(kvGet(KV_BACKFILL) ?? 0);
  if (!bawah) bawah = top - 600;
  if (bawah <= target) return;
  for (let i = 0; i < c.backfillPotongPerTick && bawah > target; i++) {
    const dari = Math.max(target, bawah - 2500);
    try {
      const logs = await getLogs({ address: PM, topics: [T_INIT_V4] }, dari, bawah - 1);
      catatInitialize(logs, waktuBlok);
    } catch (err) { logger.warn({ err: String(err), dari }, "arc-radar: backfill gagal"); break; }
    bawah = dari;
    kvSet(KV_BACKFILL, String(bawah));
  }
}

async function periksaKartu(kini: number): Promise<number> {
  const c = getConfig().arcRadar;
  const stat = statTokenArc(kini, 6);
  const db = getDb();
  const kembarQ = db.prepare("SELECT COUNT(DISTINCT token) n FROM arc_pool WHERE lower(simbol) = lower(?) AND token IS NOT NULL");
  let n = 0, nTolakPeluncur = 0;
  for (const s of stat) {
    // Nama belum terbaca (rate limit saat tick) → coba baca sekarang khusus token calon kartu, supaya kartu tidak "$?"
    if (s.simbol === null && s.vol60 >= Math.min(c.minVol60mUsd, c.ramaiVol60mUsd)) {
      await isiMetaToken([s.token]);
      const m = db.prepare("SELECT simbol, nama FROM arc_pool WHERE token = ? AND simbol IS NOT NULL LIMIT 1").get(s.token) as { simbol: string; nama: string | null } | undefined;
      if (m) { s.simbol = m.simbol; s.nama = m.nama; }
    }
    const palsu = (s.simbol ?? "").toLowerCase() === "usdc";
    if (palsu) continue;
    const runner = s.vol60 >= c.minVol60mUsd && s.swap15 >= c.minSwap15m &&
      ((s.naik60 ?? -1e9) >= c.naik60mPct || ((s.naik15 ?? -1e9) >= c.naik15mPct && s.vol15 >= c.minVol15mUsd));
    const ramai = s.vol60 >= c.ramaiVol60mUsd && s.umurJam !== null && s.umurJam <= c.ramaiUmurMaksJam;
    if (!runner && !ramai) continue;
    // GERBANG PELUNCUR (post-mortem NALA 17 Sep 2026): kartu runner/ramai untuk pool dari launchpad ber-riwayat rug
    // tidak pernah dikirim. Ditolak SEBELUM kunci kirim ditulis supaya token yang sama masih bisa dinilai lagi kalau
    // vonis peluncurnya berubah.
    const nPeluncur = nilaiPeluncurPool(s.poolUtama ?? s.token);
    if (getConfig().arcPeluncur.gerbangAktif && nPeluncur.status === "hitam") {
      nTolakPeluncur++;
      continue;
    }
    const kunci = `arc_radar_kirim_${s.token}`;
    const lama = kvGetJson<{ pada: number; harga: number | null; jenis: string } | null>(kunci, null);
    const eskalasi = lama && lama.harga && s.harga ? s.harga >= lama.harga * c.eskalasiKali : false;
    if (lama && !eskalasi) continue;
    kvSetJson(kunci, { pada: kini, harga: s.harga, jenis: runner ? "runner" : "ramai" });
    const kembar = (kembarQ.get(s.simbol ?? "") as { n: number }).n;
    const judul = eskalasi ? `📈 ARC NAIK LAGI ${(s.harga! / lama!.harga!).toFixed(1)}× SEJAK KARTU TERAKHIR` : runner ? "🚀 ARC RUNNER" : "🔥 ARC RAMAI";
    notifyArc(
      `${judul} $${s.simbol ?? "?"}${s.nama && s.nama !== s.simbol ? ` — ${s.nama}` : ""}\n` +
        `Harga: 15 mnt ${s.naik15 === null ? "?" : persen(s.naik15)} · 1 jam ${s.naik60 === null ? "?" : persen(s.naik60)} · 6 jam ${s.naik6j === null ? "?" : persen(s.naik6j)}\n` +
        `Volume: 15 mnt ${usdTeks(s.vol15)} · 1 jam ${usdTeks(s.vol60)} · swap 15 mnt ${s.swap15} · beli/jual 1 jam ${s.beli60}/${s.jual60}\n` +
        `MC ${s.mc ? usdTeks(s.mc) : "?"} · pool ${s.jenis.toUpperCase()} umur ${s.umurJam === null ? "?" : s.umurJam < 1 ? Math.round(s.umurJam * 60) + " mnt" : s.umurJam.toFixed(1) + " jam"}\n` +
        (kembar > 1 ? `⚠️ Ada ${kembar} token bernama "${s.simbol}" di Arc — pastikan CA ini yang dimaksud.\n` : "") +
        `${barisPeluncur(nPeluncur)}\n` +
        `Data dari swap on-chain, bukan GMGN. Cek GMGN sebelum beli.\n` +
        `CA:\n\`${s.token}\``,
    );
    n++;
    // Varian paper RA (Tahap B, 16 Sep 2026): runner muda yang belum parabolik → posisi paper untuk rekam jejak Arc
    const cp = getConfig().arcPaper;
    if (runner && !eskalasi && s.umurJam !== null && s.umurJam <= cp.raUmurMaksJam && (s.naik15 ?? 0) <= cp.raNaik15MaksPct
      && s.vol15 >= cp.raMinVol15Usd && s.beli60 > s.jual60 && s.harga && (s.mc === null || s.mc <= cp.raMcMaksUsd)) {
      try {
        await bukaPaperArc({ kode: "RA", address: s.token, symbol: s.simbol, nama: s.nama, harga: s.harga, mc: s.mc, poolUtama: s.poolUtama, umurJam: s.umurJam, vol60: s.vol60,
          alasan: `Radar: 15 mnt ${persen(s.naik15 ?? 0)}, 1 jam ${persen(s.naik60 ?? 0)}, swap 15 mnt ${s.swap15}, beli/jual 1 jam ${s.beli60}/${s.jual60}` });
      } catch (err) { logger.warn({ err: String(err) }, "arc-radar: paper RA gagal"); }
    }
  }
  if (nTolakPeluncur > 0) logger.info(`arc-radar: ${nTolakPeluncur} kartu ditahan gerbang peluncur (peluncur hitam)`);
  return n;
}

/** Token teratas radar untuk kartu denyut pasar & pemindai trader. */
export function teratasRadarArc(urut: "vol60" | "naik60", batas = 6, minVol60 = 5000): StatTokenArc[] {
  const s = statTokenArc(Date.now(), 6).filter((x) => x.vol60 >= minVol60 && (x.simbol ?? "").toLowerCase() !== "usdc");
  s.sort((a, b) => (urut === "vol60" ? b.vol60 - a.vol60 : (b.naik60 ?? -1e9) - (a.naik60 ?? -1e9)));
  return s.slice(0, batas);
}
