// PENGUMPUL MIKROSTRUKTUR per token per menit — PASIF: hanya menulis tabel mikro_token / mikro_wallet, tidak pernah
// menyentuh keputusan beli/jual. Bahan Runner Engine / F4R (docs/RENCANA-RUNNER-ENGINE.md, PDF Mage "Runner
// Detection"): yang diukur bukan berapa persen harga turun, tetapi apa yang terjadi selama turun — siapa menyerap
// jualan, berapa net flow, pembeli baru vs pembeli ulang, likuiditas bertahan atau tidak.
//
// Sumber: event Transfer token (topik ERC-20 standar) lewat RPC PUBLIK SAJA (rpc(..., { hanyaPublik: true })
//   pantauWalletFomo) — tidak pernah jatuh ke RPC berkunci (Alchemy); jatah berkunci untuk penjaga harga & live.
//   beli = Transfer dari VAULT ke trader · jual = Transfer dari trader ke VAULT
//   vault = pair V2/V3 (alamat 40 hex), PoolManager V4 (pair_address 66 hex = poolId), atau kontrak launchpad
//   (four.meme/flap sebelum lulus) yang dikenali sebagai lawan transaksi terbanyak.
// Trader dilacak melewati router/agregator dalam tx yang sama (vault → router → pengguna). Nilai USD = jumlah token ×
// harga token saat tick (harga pool on-chain / GMGN / DB), jadi pasangan kuota apa pun (WBNB, DOGE, USD1) tidak masalah.
//
// 10 Sep 2026 (rencana cari-runner §1.3–§1.4) — WATCHLIST & MULTI-ALAMAT:
//   Token = T0 (posisi paper terbuka + lanjutMenitSetelahTutup sesudah tutup; perilaku lama) ∪ daftarWatch(chain)
//   (runner/watchlist.ts, urut tier lalu prioritas), dibatasi cfg.mikro.maksToken. Per chain per tick:
//   1 eth_blockNumber (cache 10 dtk) + eth_getLogs MULTI-ALAMAT (address = array chunk cfg.mikro.alamatPerGetLogs[chain])
//   + eth_call harga hanya untuk T0 & token ber-state_pra ≥ SETUP. Panggilan BERURUTAN berjeda 150–200 ms (bukan
//   Promise.all — Robinhood 429 saat burst); pagu keras cfg.mikro.maksRpcPerMenit[chain].
//   Harga token watchlist: pool on-chain (V4 quote di-cache kv, penjagaHarga) bila state tinggi; selain itu tokens.price_usd
//   bila segar ≤ 2 mnt (dijamin refresh-panas), kalau tidak harga=null (baris tetap ditulis, sumber_harga "tanpa").
//   TIDAK PERNAH fetchTokenInfo/fetchKlineOpen untuk watchlist (hargaIndependen hanya untuk T0, seperti semula).
//
// 10 Sep 2026 malam (tinjauan adversarial A1–A8; data mikro_token dipakai aturan jual LIVE → kebenaran data > cakupan):
//   A1 Jendela UTUH-ATAU-TIDAK: sebelum getLogs dihitung perluRpc = ceil(alamat/chunk); bila melampaui pagu → tick chain
//      berhenti (jendela tidak disentuh). Chunk gagal (bukan pagu) → "hutang" kv mikro_hutang_<chain>
//      [{alamat[], dari, sampai, coba}] diulang di awal tick berikut, maks 3× lalu dilog & dibuang. Bila ada alamat T0
//      di antara yang gagal → jendela itu TIDAK ditulis sama sekali & penunjuk TIDAK maju (diulang utuh tick berikut;
//      tidak ada baris ganda).
//   A2 Error SEMENTARA (429/rate limit/capacity/quota/timeout/abort/ECONN) → tunggu 1 dtk, ulang maks 2× TANPA membelah
//      chunk; hanya pola BATAS HASIL (limit exceeded/too many results/response size/block range/log limit/more than N
//      results) yang membelah. kv mikro_chunk_<chain> ditulis hanya bila penolakan batas terjadi 2× berturut; pemulihan:
//      60 tick tanpa penolakan → chunk = min(cfg, chunk×2).
//   A3 Pembagian jendela: total blok ≤ 1,5×perMenit → satu jendela; sisa ≤ ½ perMenit dibawa ke tick berikut (tidak
//      ditulis) — tidak ada baris "menit" sepersekian detik.
//   A4 ts jendela tidak boleh mundur dari baris terakhir chain (kv mikro_ts_terakhir_<chain>; bila terjadi digeser +1 dtk);
//      jendela kejar-celah / hutang ditandai sumber_harga "kejar:<sumber>" (harga backfill = harga saat tick, datar).
//   A5 RPC publik saja (lihat atas). A7 kv mikro_blok_<token> lama dihapus setelah migrasi ke penunjuk chain;
//      kumpulkanMikroToken --tulis ditolak bila penunjuk chain sudah ada. A8 log bila watchlist terpotong maksToken.
//   Bagian MURNI (tanpa RPC/DB; diuji alat/uji-mikro-jendela.ts): bagiJendela, klasifikasiError, tsMonoton,
//   langkahChunk, jalankanJendela (mesin jendela dengan deps yang disuntik).
import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { rpc, TOPIK_TRANSFER } from "./pantauWalletFomo.js";
import { hargaIndependen, hargaPoolOnChain } from "../dagang/penjagaHarga.js";
import { daftarWatch, STATE_TINGGI } from "../runner/watchlist.js";
import { logger } from "../util/logger.js";

const POOL_MANAGER_V4: Record<string, string> = {
  robinhood: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
  bsc: "0x28e2ea090877bf75740558f6bfb36a5ffee9e9df",
  base: "0x498581ff718922c3f8e6a244956af099b2652b2b",
};
export const BLOK_PER_MENIT: Record<string, number> = { robinhood: 600, bsc: 80, base: 30 };
const NOL = "0x0000000000000000000000000000000000000000";
const JEDA_RPC_MS = 170; // 150–200 ms antar panggilan RPC (aturan anti-burst)
const CACHE_BLOK_MS = 10_000;
const HARGA_DB_SEGAR_MS = 2 * 60_000;
/** A2: error sementara (RPC sibuk/kuota/jaringan) → tunggu & ulang, JANGAN belah chunk. Diperiksa lebih dulu. */
export const RE_SEMENTARA = /429|rate[ -]?limit|too many requests|capacity|quota|timeout|abort|ECONN/i;
/** A2: RPC menolak karena hasil terlalu besar → chunk alamat dibelah dua. */
export const RE_BATAS_HASIL = /limit exceeded|too many results|response size|block range|log limit|more than \d+ results/i;
export const ULANG_SEMENTARA_MAKS = 2; // ulangan tambahan untuk error sementara (total 3 percobaan)
export const JEDA_ULANG_MS = 1000;
export const HUTANG_COBA_MAKS = 3;
export const TICK_PULIH_CHUNK = 60; // tick tanpa penolakan batas sebelum chunk digandakan kembali

export interface Transfer { tx: string; idx: number; from: string; to: string; jumlah: bigint }
interface LogRpc { address?: string; topics?: string[]; data?: string; transactionHash?: string; logIndex?: string }
export interface RingkasMikro {
  tokenId: number; ts: number; blokDari: number; blokSampai: number;
  harga: number | null; sumberHarga: string;
  beliUsd: number; jualUsd: number; nBeli: number; nJual: number;
  pembeliUnik: number; pembeliBaru: number; pembeliUlang: number; penjualUnik: number;
  beliMaksUsd: number; jualMaksUsd: number; nTransfer: number; vault: string | null;
  pembeli: Map<string, number>; penjual: Map<string, number>;
}
/** Penghitung RPC per chain per tick (dilaporkan di log; hargaCall = taksiran eth_call di penjagaHarga, 1 per harga). */
export interface HitungRpc { blok: number; getLogs: number; hargaCall: number; lain: number; rpc: number }
export const hitungBaru = (): HitungRpc => ({ blok: 0, getLogs: 0, hargaCall: 0, lain: 0, rpc: 0 });

const hex = (n: number) => "0x" + n.toString(16);
const alamatDariTopik = (t: string) => "0x" + t.slice(-40).toLowerCase();
export const jeda = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type FnRpc = (chain: string, method: string, params: unknown[]) => Promise<unknown>;
/** RPC modul ini: PUBLIK SAJA (A5) — tidak pernah jatuh ke RPC berkunci. */
const rpcPublik: FnRpc = (chain, method, params) => rpc(chain, method, params, { hanyaPublik: true });

let rpcTerakhir = 0;
/** rpc() berjeda ≥ JEDA_RPC_MS dari panggilan sebelumnya (modul ini saja) + hitung. `via` hanya untuk uji (stub RPC). */
async function panggil(chain: string, method: string, params: unknown[], hitung: HitungRpc, jenis: keyof HitungRpc, via: FnRpc = rpcPublik, jedaMs = JEDA_RPC_MS): Promise<unknown> {
  const tunggu = jedaMs - (Date.now() - rpcTerakhir);
  if (tunggu > 0) await jeda(tunggu);
  rpcTerakhir = Date.now();
  hitung[jenis]++;
  hitung.rpc++;
  return via(chain, method, params);
}

const cacheBlok = new Map<string, { pada: number; blok: number }>();
/** eth_blockNumber per chain, cache 10 dtk (dulu 1× per token). */
export async function blokKini(chain: string, hitung: HitungRpc = hitungBaru()): Promise<number> {
  const c = cacheBlok.get(chain);
  if (c && Date.now() - c.pada < CACHE_BLOK_MS) return c.blok;
  const r = await panggil(chain, "eth_blockNumber", [], hitung, "blok");
  const n = parseInt(String(r), 16);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`eth_blockNumber ${chain} tidak valid: ${String(r)}`);
  cacheBlok.set(chain, { pada: Date.now(), blok: n });
  return n;
}

export async function desimalToken(token: TokenRow, hitung: HitungRpc = hitungBaru()): Promise<number> {
  const k = `mikro_desimal_${token.id}`;
  const c = kvGet(k);
  if (c !== null) return Number(c);
  let dec = 18;
  try {
    const r = await panggil(token.chain, "eth_call", [{ to: token.address, data: "0x313ce567" }, "latest"], hitung, "lain");
    const d = typeof r === "string" && r.length >= 3 ? parseInt(r, 16) : NaN;
    if (Number.isFinite(d) && d >= 0 && d <= 36) dec = d;
  } catch { /* 18 */ }
  kvSet(k, String(dec));
  return dec;
}

/** Alamat yang memegang token di sisi pasar. Dari pair_address bila jelas; kalau tidak, lawan transaksi terbanyak. */
function tebakVault(token: TokenRow, transfers: Transfer[]): string | null {
  const pair = (token.pair_address ?? "").toLowerCase();
  if (/^0x[0-9a-f]{64}$/.test(pair)) return POOL_MANAGER_V4[token.chain] ?? null;
  if (/^0x[0-9a-f]{40}$/.test(pair)) return pair;
  return hubTransfer(transfers);
}
function hubTransfer(transfers: Transfer[]): string | null {
  if (transfers.length < 5) return null;
  const hit = new Map<string, number>();
  for (const t of transfers) for (const a of [t.from, t.to]) if (a !== NOL) hit.set(a, (hit.get(a) ?? 0) + 1);
  const urut = [...hit.entries()].sort((a, b) => b[1] - a[1]);
  const best = urut[0];
  return best && best[1] >= transfers.length * 0.25 ? best[0] : null;
}

/** Kelompokkan per tx: beli = keluar dari vault (ikuti sampai penerima akhir), jual = masuk ke vault (telusuri asal). */
function klasifikasi(transfers: Transfer[], vault: string): { beli: Array<{ trader: string; jumlah: bigint }>; jual: Array<{ trader: string; jumlah: bigint }> } {
  const perTx = new Map<string, Transfer[]>();
  for (const t of transfers) { const a = perTx.get(t.tx) ?? []; a.push(t); perTx.set(t.tx, a); }
  const beli: Array<{ trader: string; jumlah: bigint }> = [];
  const jual: Array<{ trader: string; jumlah: bigint }> = [];
  for (const ts of perTx.values()) {
    ts.sort((a, b) => a.idx - b.idx);
    const keluar = ts.filter((t) => t.from === vault && t.to !== vault);
    const masuk = ts.filter((t) => t.to === vault && t.from !== vault);
    if (keluar.length) {
      let trader = keluar[keluar.length - 1]!.to;
      for (let i = 0; i < 4; i++) { const lanjut = ts.find((t) => t.from === trader && t.to !== vault && t.to !== NOL); if (!lanjut) break; trader = lanjut.to; }
      beli.push({ trader, jumlah: keluar.reduce((s, t) => s + t.jumlah, 0n) });
    }
    if (masuk.length) {
      let trader = masuk[0]!.from;
      for (let i = 0; i < 4; i++) { const asal = ts.find((t) => t.to === trader && t.from !== vault && t.from !== NOL); if (!asal) break; trader = asal.from; }
      jual.push({ trader, jumlah: masuk.reduce((s, t) => s + t.jumlah, 0n) });
    }
  }
  return { beli, jual };
}

/** Log mentah eth_getLogs → Transfer per alamat token (lower). Log tanpa address (RPC aneh) masuk kunci "?". */
export function pisahLog(mentah: unknown): Map<string, Transfer[]> {
  const peta = new Map<string, Transfer[]>();
  if (!Array.isArray(mentah)) throw new Error("eth_getLogs bukan array");
  for (const l of mentah as LogRpc[]) {
    if (!l.topics || l.topics.length < 3 || !l.transactionHash) continue;
    const from = alamatDariTopik(l.topics[1]!), to = alamatDariTopik(l.topics[2]!);
    if (from === to) continue;
    let jumlah = 0n;
    try { jumlah = l.data && l.data !== "0x" ? BigInt(l.data) : 0n; } catch { continue; }
    const alamat = (l.address ?? "?").toLowerCase();
    const arr = peta.get(alamat) ?? [];
    arr.push({ tx: l.transactionHash, idx: parseInt(l.logIndex ?? "0", 16) || 0, from, to, jumlah });
    peta.set(alamat, arr);
  }
  return peta;
}

// ---------------------------------------------------------------------------------------------------------------
// Bagian MURNI (tanpa RPC/DB) — diuji alat/uji-mikro-jendela.ts
// ---------------------------------------------------------------------------------------------------------------
export type JenisError = "sementara" | "batas" | "lain";
/** A2: sementara diperiksa lebih dulu ("capacity … exceeded" adalah kuota, bukan batas hasil). */
export function klasifikasiError(pesan: string): JenisError {
  if (RE_SEMENTARA.test(pesan)) return "sementara";
  if (RE_BATAS_HASIL.test(pesan)) return "batas";
  return "lain";
}

export interface Jendela { a: number; b: number }
/**
 * A3: bagi rentang [dari, kini] menjadi jendela ~1 menit. Total ≤ 1,5×perMenit → satu jendela (kalau ≥ ½ perMenit).
 * Selebihnya jendela penuh perMenit; sisa akhir ≤ ½ perMenit DIBAWA ke tick berikut (sisa > ½ jadi jendela sendiri).
 * maksBlok membatasi lebar satu panggilan getLogs. Contoh Robinhood (600/mnt): 610 → 1 jendela; 1500 → 600+600, sisa 300.
 */
export function bagiJendela(dari: number, kini: number, perMenit: number, maksBlok = Infinity): { jendela: Jendela[]; sisa: number } {
  const jendela: Jendela[] = [];
  if (kini < dari) return { jendela, sisa: 0 };
  const total = kini - dari + 1;
  const setengah = Math.ceil(perMenit / 2);
  const lebar = (n: number) => Math.min(n, maksBlok);
  if (total <= 1.5 * perMenit) {
    if (total < setengah) return { jendela, sisa: total };
    let a = dari;
    while (a <= kini) { const b = Math.min(kini, a + lebar(total) - 1); jendela.push({ a, b }); a = b + 1; }
    return { jendela, sisa: 0 };
  }
  let a = dari;
  while (kini - a + 1 > perMenit) { const b = a + lebar(perMenit) - 1; jendela.push({ a, b }); a = b + 1; }
  const sisa = kini - a + 1;
  if (sisa === perMenit || sisa > setengah) { jendela.push({ a, b: kini }); return { jendela, sisa: 0 }; }
  return { jendela, sisa };
}

/** A4: ts jendela tidak boleh ≤ ts baris terakhir chain; bila terjadi digeser +1 dtk. */
export function tsMonoton(taksiran: number, tsTerakhir: number): number {
  return taksiran > tsTerakhir ? Math.round(taksiran) : tsTerakhir + 1000;
}

export interface KeadaanChunk { tolak: number; bebas: number }
/**
 * A2 (langkah per tick): penolakan batas beruntun ≥ 2 → chunk kecil disimpan (tulis kv); tick tanpa penolakan dihitung,
 * tiap TICK_PULIH_CHUNK → chunk = min(cfg, chunk×2). Mengembalikan chunk yang harus ditulis ke kv (null = tidak ada).
 */
export function langkahChunk(k: KeadaanChunk, tolakTick: number, chunkKini: number, chunkCfg: number): number | null {
  if (tolakTick > 0) {
    k.tolak += tolakTick; k.bebas = 0;
    return k.tolak >= 2 ? chunkKini : null;
  }
  k.tolak = 0; k.bebas++;
  if (k.bebas >= TICK_PULIH_CHUNK) {
    k.bebas = 0;
    if (chunkKini < chunkCfg) return Math.min(chunkCfg, chunkKini * 2);
  }
  return null;
}

export interface Hutang { alamat: string[]; dari: number; sampai: number; coba: number }
export interface KeadaanChain { penunjuk: number; hutang: Hutang[]; tsTerakhir: number }
export interface HasilAmbil { peta: Map<string, Transfer[]>; gagal: Set<string> }
export interface BarisJendela { alamat: string; transfers: Transfer[] }
export interface InfoJendela { dari: number; sampai: number; ts: number; kejar: boolean }
export interface DepsJendela {
  ambil(alamat: string[], dari: number, sampai: number): Promise<HasilAmbil>;
  /** Tulis baris (boleh kosong) + keadaan baru SECARA ATOMIK (tickChain: satu transaksi DB). */
  simpan(baris: BarisJendela[], info: InfoJendela | null, keadaan: KeadaanChain): void;
  perluRpc(nAlamat: number): number;
  rpcKini(): number;
  pagu: number;
  now(): number;
  log(pesan: string): void;
}
export interface LaporanJendela {
  jendela: number; baris: number; transfer: number; gagal: number; terhenti: string | null;
  hutangDiulang: number; hutangBeres: number; hutangDibuang: number; hutangDitunda: number; hutangBaru: number; tidakMaju: number;
}
/**
 * Mesin jendela per chain (MURNI; RPC/DB lewat deps): (1) ulang hutang lama — hanya bila sisa pagu masih cukup untuk
 * SEMUA jendela tick ini (jendela hidup/T0 lebih penting daripada backfill), (2) tiap jendela utuh-atau-tidak.
 * Penunjuk hanya maju bila tidak ada alamat T0 yang gagal; hutang untuk alamat non-T0 yang gagal.
 */
export async function jalankanJendela(p: { alamat: string[]; alamatT0: Set<string>; jendela: Jendela[]; kini: number; perMenit: number; blokTertua: number; keadaan: KeadaanChain; deps: DepsJendela }): Promise<{ keadaan: KeadaanChain; laporan: LaporanJendela }> {
  const { deps, perMenit, kini } = p;
  const lama: Hutang[] = p.keadaan.hutang.map((h) => ({ ...h, alamat: [...h.alamat] }));
  const k: KeadaanChain = { penunjuk: p.keadaan.penunjuk, hutang: lama, tsTerakhir: p.keadaan.tsTerakhir };
  const lap: LaporanJendela = { jendela: 0, baris: 0, transfer: 0, gagal: 0, terhenti: null, hutangDiulang: 0, hutangBeres: 0, hutangDibuang: 0, hutangDitunda: 0, hutangBaru: 0, tidakMaju: 0 };
  const anggota = new Set(p.alamat.map((a) => a.toLowerCase()));
  const taksirTs = (b: number) => tsMonoton(deps.now() - ((kini - b) * 60_000) / perMenit, k.tsTerakhir);
  const kejarKah = (b: number) => kini - b >= perMenit;
  const cadanganJendela = p.jendela.length * deps.perluRpc(p.alamat.length);

  // (1) hutang: alamat yang keluar daftar / jendela lebih tua dari batas kejar dibuang; sisanya diulang bila pagu cukup
  const sisa: Hutang[] = [];
  let kotor = false; // ada keputusan hutang yang belum tersimpan lewat deps.simpan
  for (let i = 0; i < lama.length; i++) {
    const h = lama[i]!;
    const alamat = h.alamat.filter((a) => anggota.has(a));
    if (alamat.length !== h.alamat.length) kotor = true;
    if (alamat.length === 0 || h.dari < p.blokTertua) { kotor = true; lap.hutangDibuang++; deps.log(`hutang blok ${h.dari}–${h.sampai} dibuang (${alamat.length === 0 ? "alamat keluar daftar" : "lebih tua dari batas kejar"})`); continue; }
    if (deps.rpcKini() + deps.perluRpc(alamat.length) + cadanganJendela > deps.pagu) { lap.hutangDitunda++; sisa.push({ ...h, alamat }); continue; }
    kotor = true;
    lap.hutangDiulang++;
    const { peta, gagal } = await deps.ambil(alamat, h.dari, h.sampai);
    const baris: BarisJendela[] = alamat.filter((a) => !gagal.has(a)).map((a) => ({ alamat: a, transfers: peta.get(a) ?? [] }));
    if (gagal.size) {
      const coba = h.coba + 1;
      if (coba >= HUTANG_COBA_MAKS) { lap.hutangDibuang++; deps.log(`hutang blok ${h.dari}–${h.sampai} (${gagal.size} alamat) gagal ${coba}× — dibuang: ${[...gagal].map((a) => a.slice(0, 10)).join(",")}`); }
      else sisa.push({ alamat: [...gagal], dari: h.dari, sampai: h.sampai, coba });
    }
    if (baris.length) {
      lap.hutangBeres += baris.length;
      const ts = taksirTs(h.sampai);
      k.tsTerakhir = ts;
      k.hutang = [...sisa, ...lama.slice(i + 1)]; // keadaan sah pada titik ini (entri i sudah diputuskan)
      deps.simpan(baris, { dari: h.dari, sampai: h.sampai, ts, kejar: true }, k);
      kotor = false;
      lap.baris += baris.length; lap.transfer += baris.reduce((s, b) => s + b.transfers.length, 0);
    }
  }
  k.hutang = sisa;
  if (kotor) deps.simpan([], null, k);

  // (2) jendela: utuh-atau-tidak
  for (const { a, b } of p.jendela) {
    if (deps.rpcKini() + deps.perluRpc(p.alamat.length) > deps.pagu) { lap.terhenti = "pagu"; break; }
    const { peta, gagal } = await deps.ambil(p.alamat, a, b);
    if (gagal.size === p.alamat.length) { lap.terhenti = "semua alamat gagal (RPC mati?)"; break; }
    const t0Gagal = [...gagal].filter((x) => p.alamatT0.has(x));
    if (t0Gagal.length) {
      lap.tidakMaju++; lap.gagal += gagal.size; lap.terhenti = `T0 gagal (${t0Gagal.map((x) => x.slice(0, 10)).join(",")}) — jendela ${a}–${b} tidak ditulis, penunjuk tetap ${k.penunjuk}`;
      break;
    }
    const ts = taksirTs(b);
    const baris: BarisJendela[] = p.alamat.filter((x) => !gagal.has(x)).map((x) => ({ alamat: x, transfers: peta.get(x) ?? [] }));
    if (gagal.size) { k.hutang.push({ alamat: [...gagal], dari: a, sampai: b, coba: 0 }); lap.hutangBaru++; lap.gagal += gagal.size; }
    k.penunjuk = b; k.tsTerakhir = ts;
    deps.simpan(baris, { dari: a, sampai: b, ts, kejar: kejarKah(b) }, k);
    lap.jendela++; lap.baris += baris.length; lap.transfer += baris.reduce((s, x) => s + x.transfers.length, 0);
  }
  return { keadaan: k, laporan: lap };
}

// ---------------------------------------------------------------------------------------------------------------
// eth_getLogs multi-alamat (RPC)
// ---------------------------------------------------------------------------------------------------------------
/**
 * eth_getLogs MULTI-ALAMAT untuk satu rentang blok: alamat dipecah per chunk (kv mikro_chunk_<chain> atau
 * cfg.mikro.alamatPerGetLogs[chain]). Error SEMENTARA → tunggu JEDA_ULANG_MS, ulang maks ULANG_SEMENTARA_MAKS× tanpa
 * membelah; BATAS HASIL → chunk dibelah dua & diulang (kv ditulis pemanggil lewat langkahChunk bila 2× berturut; di sini
 * hanya bila opsi.tulisKv === true — jalur lama). Sebab lain / ulangan habis → alamat masuk `gagal`.
 * Panggilan berurutan, berjeda. Berhenti bila hitung.rpc mencapai `pagu` (sisa alamat masuk `gagal`).
 * `tolak` = jumlah penolakan batas hasil dalam panggilan ini.
 */
export async function ambilLogMulti(chain: string, alamat: string[], dari: number, sampai: number, hitung: HitungRpc, opsi: { pagu?: number; chunk?: number; tulisKv?: boolean; via?: FnRpc; jedaMs?: number; jedaUlangMs?: number } = {}): Promise<{ peta: Map<string, Transfer[]>; gagal: Set<string>; chunk: number; tolak: number }> {
  const kunciChunk = `mikro_chunk_${chain}`;
  let chunk = opsi.chunk ?? chunkChain(chain);
  const peta = new Map<string, Transfer[]>();
  const gagal = new Set<string>();
  const antre = [...new Set(alamat.map((a) => a.toLowerCase()))];
  const pagu = opsi.pagu ?? Infinity;
  const via = opsi.via ?? rpcPublik;
  const jedaMs = opsi.jedaMs ?? JEDA_RPC_MS;
  const jedaUlang = opsi.jedaUlangMs ?? JEDA_ULANG_MS;
  let tolak = 0, ulang = 0;
  while (antre.length) {
    if (hitung.rpc >= pagu) { for (const a of antre) gagal.add(a); break; }
    const bagian = antre.splice(0, chunk);
    try {
      const mentah = await panggil(chain, "eth_getLogs", [{ fromBlock: hex(dari), toBlock: hex(sampai), address: bagian.length === 1 ? bagian[0] : bagian, topics: [TOPIK_TRANSFER] }], hitung, "getLogs", via, jedaMs);
      for (const [a, tr] of pisahLog(mentah)) peta.set(a, [...(peta.get(a) ?? []), ...tr]);
      ulang = 0;
    } catch (err) {
      const pesan = String(err).slice(0, 200);
      const jenis = klasifikasiError(pesan);
      if (jenis === "sementara" && ulang < ULANG_SEMENTARA_MAKS) {
        ulang++;
        logger.debug(`mikro: getLogs ${chain} sementara (${pesan.slice(0, 80)}) — ulang ${ulang}/${ULANG_SEMENTARA_MAKS} tanpa membelah`);
        await jeda(jedaUlang);
        antre.unshift(...bagian);
        continue;
      }
      if (jenis === "batas" && bagian.length > 1) {
        tolak++;
        chunk = Math.max(1, Math.floor(bagian.length / 2));
        if (opsi.tulisKv === true) kvSet(kunciChunk, String(chunk));
        logger.warn(`mikro: getLogs ${chain} ${bagian.length} alamat ditolak batas hasil (${pesan.slice(0, 80)}) → chunk ${chunk}`);
        antre.unshift(...bagian); // ulang dengan chunk lebih kecil
        continue;
      }
      ulang = 0;
      logger.warn({ err: pesan }, `mikro: getLogs ${chain} blok ${dari}–${sampai} (${bagian.length} alamat) gagal (${jenis})`);
      for (const a of bagian) gagal.add(a);
    }
  }
  return { peta, gagal, chunk, tolak };
}

/** Chunk alamat per getLogs untuk chain: kv mikro_chunk_<chain> (hasil pembelahan) atau cfg. */
function chunkChain(chain: string): number {
  const cfg = getConfig().mikro;
  return Math.max(1, Number(kvGet(`mikro_chunk_${chain}`) ?? cfg.alamatPerGetLogs[chain] ?? 10));
}

/**
 * Ringkas satu jendela untuk satu token dari transfer yang sudah dipisah (MURNI kecuali kv vault & DB saat tulis=true).
 * Harga sudah ditentukan pemanggil (kebijakan harga per tier ada di mikroTick).
 */
export function ringkasJendela(token: TokenRow, transfers: Transfer[], p: { dari: number; sampai: number; ts: number; harga: number | null; sumberHarga: string; dec: number; tulis: boolean }): RingkasMikro {
  // vault: dari kv, pair_address, atau hub; bila pair tidak menghasilkan klasifikasi padahal transfer ramai → pakai hub
  const kunciVault = `mikro_vault_${token.id}`;
  let vault: string | null = kvGet(kunciVault) ?? tebakVault(token, transfers);
  let kelas = vault ? klasifikasi(transfers, vault) : { beli: [], jual: [] };
  if (transfers.length >= 5 && kelas.beli.length + kelas.jual.length === 0) {
    const hub = hubTransfer(transfers);
    if (hub && hub !== vault) { vault = hub; kelas = klasifikasi(transfers, vault); }
  }
  if (vault && p.tulis) kvSet(kunciVault, vault);

  const { harga, sumberHarga, dec, ts } = p;
  const keUsd = (j: bigint) => (harga && harga > 0 ? (Number(j) / 10 ** dec) * harga : 0);
  const pembeli = new Map<string, number>(), penjual = new Map<string, number>();
  let beliUsd = 0, jualUsd = 0, beliMaks = 0, jualMaks = 0;
  for (const b of kelas.beli) { const u = keUsd(b.jumlah); beliUsd += u; beliMaks = Math.max(beliMaks, u); pembeli.set(b.trader, (pembeli.get(b.trader) ?? 0) + u); }
  for (const j of kelas.jual) { const u = keUsd(j.jumlah); jualUsd += u; jualMaks = Math.max(jualMaks, u); penjual.set(j.trader, (penjual.get(j.trader) ?? 0) + u); }

  const db = getDb();
  const sudahBeli = db.prepare("SELECT n_beli FROM mikro_wallet WHERE token_id = ? AND wallet = ?");
  let pembeliUlang = 0;
  for (const w of pembeli.keys()) { const r = sudahBeli.get(token.id, w) as { n_beli: number } | undefined; if (r && r.n_beli > 0) pembeliUlang++; }
  const ringkas: RingkasMikro = {
    tokenId: token.id, ts, blokDari: p.dari, blokSampai: p.sampai, harga, sumberHarga,
    beliUsd, jualUsd, nBeli: kelas.beli.length, nJual: kelas.jual.length,
    pembeliUnik: pembeli.size, pembeliBaru: pembeli.size - pembeliUlang, pembeliUlang, penjualUnik: penjual.size,
    beliMaksUsd: beliMaks, jualMaksUsd: jualMaks, nTransfer: transfers.length, vault, pembeli, penjual,
  };
  if (!p.tulis) return ringkas;

  const upsert = db.prepare(
    `INSERT INTO mikro_wallet (token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(token_id, wallet) DO UPDATE SET n_beli = n_beli + excluded.n_beli, usd_beli = usd_beli + excluded.usd_beli,
     n_jual = n_jual + excluded.n_jual, usd_jual = usd_jual + excluded.usd_jual, last_ts = excluded.last_ts`,
  );
  const nBeliPer = new Map<string, number>(), nJualPer = new Map<string, number>();
  for (const b of kelas.beli) nBeliPer.set(b.trader, (nBeliPer.get(b.trader) ?? 0) + 1);
  for (const j of kelas.jual) nJualPer.set(j.trader, (nJualPer.get(j.trader) ?? 0) + 1);
  for (const w of new Set([...pembeli.keys(), ...penjual.keys()])) upsert.run(token.id, w, nBeliPer.get(w) ?? 0, pembeli.get(w) ?? 0, nJualPer.get(w) ?? 0, penjual.get(w) ?? 0, ts, ts);
  db.prepare(
    `INSERT INTO mikro_token (token_id, ts, blok_dari, blok_sampai, harga, sumber_harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual,
     pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd, n_transfer, vault)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(token.id, ts, p.dari, p.sampai, harga, sumberHarga, token.liquidity_usd ?? null, token.holder_count ?? null, beliUsd, jualUsd,
    ringkas.nBeli, ringkas.nJual, ringkas.pembeliUnik, ringkas.pembeliBaru, ringkas.pembeliUlang, ringkas.penjualUnik, beliMaks, jualMaks, transfers.length, vault);
  return ringkas;
}

/**
 * Jalur SATU TOKEN (alat uji & kompatibilitas): tulis=false membaca `menit` terakhir tanpa menyentuh penunjuk blok;
 * tulis=true lanjut dari penunjuk kv mikro_blok_<token> (celah > 5 menit dilewati). Harga: hargaIndependen (boleh GMGN).
 * A7: tulis=true DITOLAK bila penunjuk chain (mikro_blok_chain_<chain>) sudah ada — jalur per token akan menulis
 * jendela ganda di samping tick chain.
 */
export async function kumpulkanMikroToken(token: TokenRow, tulis: boolean, menit = 1, hitung: HitungRpc = hitungBaru()): Promise<RingkasMikro | null> {
  const cfg = getConfig().mikro;
  const chain = token.chain;
  if (tulis && kvGet(`mikro_blok_chain_${chain}`) !== null) throw new Error(`penunjuk blok chain ${chain} sudah ada (mikro_blok_chain_${chain}) — jalur per token dengan --tulis ditolak agar tidak ada jendela ganda`);
  const perMenit = BLOK_PER_MENIT[chain] ?? 100;
  const kini = await blokKini(chain, hitung);
  const kunciBlok = `mikro_blok_${token.id}`;
  let dari = tulis ? Number(kvGet(kunciBlok) ?? 0) + 1 : kini - perMenit * menit + 1;
  if (dari <= 1 || kini - dari > 5 * perMenit) dari = kini - perMenit * menit + 1;
  if (dari > kini) return null;
  const sampai = Math.min(kini, dari + cfg.maksBlokPerPanggilan - 1);
  const { peta, gagal } = await ambilLogMulti(chain, [token.address], dari, sampai, hitung, { chunk: 1, tulisKv: false });
  if (gagal.size) throw new Error(`eth_getLogs ${chain} gagal untuk ${token.address.slice(0, 10)}`);
  const transfers = peta.get(token.address.toLowerCase()) ?? [];
  const dec = await desimalToken(token, hitung);
  let sumberHarga = "DB"; let harga: number | null = token.price_usd ?? null;
  try { const h = await hargaIndependen(token); hitung.hargaCall++; hitung.rpc++; if (h && h.harga > 0) { harga = h.harga; sumberHarga = h.nama; } } catch { /* DB */ }
  const ringkas = ringkasJendela(token, transfers, { dari, sampai, ts: Date.now(), harga, sumberHarga, dec, tulis });
  if (tulis) kvSet(kunciBlok, String(sampai));
  return ringkas;
}

// ---------------------------------------------------------------------------------------------------------------
// Tick per chain: daftar token (T0 ∪ watchlist) → harga per kebijakan → jendela multi-alamat (jalankanJendela) → tulis
// ---------------------------------------------------------------------------------------------------------------
interface AnggotaTick { token: TokenRow; tier: number; state: string }

/** T0 (posisi) dulu, lalu watchlist urut tier/prioritas; dibatasi cfg.mikro.maksToken; hanya alamat EVM di chain ini. */
function susunDaftar(chain: string): { daftar: AnggotaTick[]; nT0: number; terpotong: number; nWatch: number } {
  const cfg = getConfig().mikro;
  const ids = new Map<number, AnggotaTick>();
  const ambil = (id: number, tier: number, state: string) => {
    if (ids.has(id)) return;
    const t = getTokenById(id);
    if (t && t.chain === chain && /^0x[0-9a-fA-F]{40}$/.test(t.address)) ids.set(id, { token: t, tier, state });
  };
  for (const p of listOpenPositions()) ambil(p.token_id, 0, "POSISI");
  const batas = Date.now() - cfg.lanjutMenitSetelahTutup * 60_000;
  for (const r of getDb().prepare("SELECT DISTINCT token_id FROM positions WHERE status != 'OPEN' AND closed_at > ?").all(batas) as Array<{ token_id: number }>) ambil(r.token_id, 0, "POSISI");
  const nT0 = ids.size;
  const watch = daftarWatch(chain);
  let terpotong = 0;
  for (const w of watch) {
    if (ids.has(w.tokenId)) continue;
    if (ids.size >= cfg.maksToken) { terpotong++; continue; }
    ambil(w.tokenId, Math.max(1, w.tier), w.state_pra);
  }
  return { daftar: [...ids.values()].slice(0, cfg.maksToken), nT0, terpotong, nWatch: watch.length };
}

const bersihBlokToken = new Set<string>(); // chain yang kv mikro_blok_<token>-nya sudah dibersihkan (sekali per proses)
/** Penunjuk blok per chain; bila belum ada, migrasi dari kv mikro_blok_<token> (nilai terbesar di antara daftar), lalu kv lama dihapus (A7). */
function penunjukBlok(chain: string, daftar: AnggotaTick[], kini: number, perMenit: number): number {
  const kunci = `mikro_blok_chain_${chain}`;
  const v = Number(kvGet(kunci) ?? 0);
  let awal = v;
  if (v <= 0) {
    let maks = 0;
    for (const d of daftar) maks = Math.max(maks, Number(kvGet(`mikro_blok_${d.token.id}`) ?? 0));
    awal = maks > 0 ? maks : kini - perMenit;
    logger.info(`mikro: penunjuk blok ${chain} dimulai di ${awal}${maks > 0 ? " (migrasi dari mikro_blok_<token>)" : ""}`);
    kvSet(kunci, String(awal));
  }
  if (!bersihBlokToken.has(chain)) {
    bersihBlokToken.add(chain);
    const n = getDb().prepare("DELETE FROM kv WHERE key LIKE 'mikro_blok_%' AND key NOT LIKE 'mikro_blok_chain_%' AND CAST(substr(key, 12) AS INTEGER) IN (SELECT id FROM tokens WHERE chain = ?)").run(chain).changes;
    if (n > 0) logger.info(`mikro: ${n} kv mikro_blok_<token> lama chain ${chain} dihapus (penunjuk chain dipakai)`);
  }
  return awal;
}

/** Kebijakan harga per anggota (sekali per tick): T0 → hargaIndependen; state tinggi → pool on-chain; lainnya DB segar / tanpa. */
async function hargaAnggota(d: AnggotaTick, hitung: HitungRpc, pagu: number): Promise<{ harga: number | null; sumber: string }> {
  const t = d.token;
  const dbSegar = Date.now() - t.last_updated_at <= HARGA_DB_SEGAR_MS && (t.price_usd ?? 0) > 0;
  if (d.tier === 0) {
    try {
      hitung.hargaCall++; hitung.rpc++;
      await jeda(JEDA_RPC_MS);
      const h = await hargaIndependen(t);
      if (h && h.harga > 0) return { harga: h.harga, sumber: h.nama };
    } catch { /* DB */ }
    return { harga: t.price_usd ?? null, sumber: "DB" };
  }
  if (STATE_TINGGI.has(d.state) && t.pair_address && hitung.rpc < pagu) {
    try {
      hitung.hargaCall++; hitung.rpc++;
      await jeda(JEDA_RPC_MS);
      const h = await hargaPoolOnChain(t.chain, t.pair_address, t.address);
      if (h && h > 0) return { harga: h, sumber: "pool on-chain" };
    } catch { /* DB */ }
  }
  return dbSegar ? { harga: t.price_usd, sumber: "DB" } : { harga: null, sumber: "tanpa" };
}

const keadaanChunk = new Map<string, KeadaanChunk>();

async function tickChain(chain: string): Promise<void> {
  const cfg = getConfig().mikro;
  const t0 = Date.now();
  const hitung = hitungBaru();
  const pagu = cfg.maksRpcPerMenit[chain] ?? 60;
  const perMenit = BLOK_PER_MENIT[chain] ?? 100;
  const { daftar, nT0, terpotong, nWatch } = susunDaftar(chain);
  if (terpotong > 0) logger.warn(`mikro: ${chain} watchlist terpotong — ${terpotong} dari ${nWatch} anggota tidak dipantau (maksToken ${cfg.maksToken}, T0 ${nT0}, dipantau ${daftar.length})`);
  if (daftar.length === 0) return;
  const kini = await blokKini(chain, hitung);
  const kunciBlok = `mikro_blok_chain_${chain}`, kunciHutang = `mikro_hutang_${chain}`, kunciTs = `mikro_ts_terakhir_${chain}`, kunciChunk = `mikro_chunk_${chain}`;
  const penunjuk = penunjukBlok(chain, daftar, kini, perMenit);
  let dari = penunjuk + 1;
  const maksKejar = cfg.maksKejarMenit * perMenit;
  const blokTertua = kini - maksKejar + 1;
  if (kini - dari + 1 > maksKejar) {
    logger.warn(`mikro: ${chain} tertinggal ${Math.round((kini - dari + 1) / perMenit)} mnt > maksKejarMenit ${cfg.maksKejarMenit} — celah blok ${dari}–${blokTertua - 1} dilewati`);
    dari = blokTertua;
  }
  const { jendela, sisa } = bagiJendela(dari, kini, perMenit, cfg.maksBlokPerPanggilan);
  const hutangLama = kvGetJson<Hutang[]>(kunciHutang, []);
  if (jendela.length === 0 && hutangLama.length === 0) { logger.debug(`mikro: ${chain} belum cukup blok baru (${kini - dari + 1} blok dibawa, penunjuk ${penunjuk})`); return; }

  // harga & desimal sekali per tick (berurutan)
  const harga = new Map<number, { harga: number | null; sumber: string }>();
  const dec = new Map<number, number>();
  for (const d of daftar) {
    harga.set(d.token.id, await hargaAnggota(d, hitung, pagu));
    dec.set(d.token.id, await desimalToken(d.token, hitung));
  }

  const alamat = daftar.map((d) => d.token.address.toLowerCase());
  const perAlamat = new Map(daftar.map((d) => [d.token.address.toLowerCase(), d]));
  const alamatT0 = new Set(daftar.filter((d) => d.tier === 0).map((d) => d.token.address.toLowerCase()));
  const chunkKini = chunkChain(chain);
  let chunkPakai = chunkKini; // chunk yang sudah dibelah dipakai jendela berikutnya dalam tick yang sama
  let tolakTick = 0;
  const db = getDb();
  const deps: DepsJendela = {
    pagu,
    rpcKini: () => hitung.rpc,
    perluRpc: (n) => Math.ceil(n / chunkPakai),
    now: () => Date.now(),
    log: (m) => logger.warn(`mikro: ${chain} ${m}`),
    ambil: async (al, a, b) => {
      const r = await ambilLogMulti(chain, al, a, b, hitung, { pagu, chunk: chunkPakai, tulisKv: false });
      tolakTick += r.tolak;
      chunkPakai = Math.min(chunkPakai, r.chunk);
      return { peta: r.peta, gagal: r.gagal };
    },
    simpan: (baris, info, k) => db.transaction(() => {
      if (info) {
        for (const x of baris) {
          const d = perAlamat.get(x.alamat); if (!d) continue;
          const h = harga.get(d.token.id)!;
          ringkasJendela(d.token, x.transfers, { dari: info.dari, sampai: info.sampai, ts: info.ts, harga: h.harga, sumberHarga: info.kejar ? `kejar:${h.sumber}` : h.sumber, dec: dec.get(d.token.id) ?? 18, tulis: true });
        }
      }
      kvSet(kunciBlok, String(k.penunjuk));
      kvSet(kunciTs, String(k.tsTerakhir));
      if (k.hutang.length) kvSet(kunciHutang, JSON.stringify(k.hutang)); else kvDel(kunciHutang);
    })(),
  };
  const keadaan: KeadaanChain = { penunjuk: dari - 1, hutang: hutangLama, tsTerakhir: Number(kvGet(kunciTs) ?? 0) };
  const { keadaan: k, laporan: lap } = await jalankanJendela({ alamat, alamatT0, jendela, kini, perMenit, blokTertua, keadaan, deps });

  // A2: chunk — tulis kv hanya bila penolakan batas 2× berturut; pulih tiap 60 tick bersih
  const kc = keadaanChunk.get(chain) ?? { tolak: 0, bebas: 0 };
  keadaanChunk.set(chain, kc);
  const chunkBaru = langkahChunk(kc, tolakTick, chunkPakai, cfg.alamatPerGetLogs[chain] ?? 10);
  if (chunkBaru !== null && chunkBaru !== chunkKini) {
    kvSet(kunciChunk, String(chunkBaru));
    logger.info(`mikro: ${chain} chunk alamat per getLogs ${chunkKini} → ${chunkBaru} (${tolakTick > 0 ? `ditolak batas ${kc.tolak}× berturut` : `${TICK_PULIH_CHUNK} tick tanpa penolakan`})`);
  }

  const ms = Date.now() - t0;
  const pesan = `mikro: chain ${chain} — ${daftar.length} token (T0 ${nT0}, watch ${daftar.length - nT0}), ${hitung.getLogs} getLogs, ${hitung.hargaCall} eth_call harga, ${hitung.rpc} RPC, ${ms} ms` +
    ` | ${lap.jendela}/${jendela.length} jendela blok ${dari}–${k.penunjuk}${sisa ? ` (+${sisa} blok dibawa)` : ""}${kini > k.penunjuk + sisa ? ` (tertinggal ${Math.ceil((kini - k.penunjuk) / perMenit)} mnt)` : ""}, ${lap.baris} baris, ${lap.transfer} transfer` +
    `${lap.gagal ? `, ${lap.gagal} alamat gagal` : ""}${lap.hutangBaru ? `, hutang baru ${lap.hutangBaru}` : ""}${lap.hutangDiulang ? `, hutang diulang ${lap.hutangDiulang} (beres ${lap.hutangBeres} baris, dibuang ${lap.hutangDibuang})` : lap.hutangDibuang ? `, hutang dibuang ${lap.hutangDibuang}` : ""}${lap.hutangDitunda ? `, hutang ditunda ${lap.hutangDitunda} (pagu)` : ""}` +
    `${k.hutang.length ? `, hutang tersisa ${k.hutang.length}` : ""}${tolakTick ? `, ditolak batas ${tolakTick}×` : ""}${lap.terhenti ? `, BERHENTI: ${lap.terhenti}` : ""}`;
  if (hitung.rpc > pagu) logger.warn(`${pesan} — RPC ${hitung.rpc} > pagu ${pagu}`);
  else if (lap.terhenti || lap.gagal > 0 || lap.hutangDiulang > 0 || tick % 5 === 1) logger.info(pesan);
  else logger.debug(pesan);
}

let sibuk = false;
let tick = 0;
/** Dipanggil scheduler tiap 60 dtk. Chain diproses BERURUTAN (bukan paralel) — anti-burst RPC publik. */
export async function mikroTick(): Promise<void> {
  const cfg = getConfig().mikro;
  if (!cfg.aktif || sibuk) return;
  sibuk = true;
  tick++;
  try {
    for (const chain of cfg.chains) {
      if (!BLOK_PER_MENIT[chain]) continue; // hanya chain EVM yang dikenal
      try {
        await tickChain(chain);
      } catch (err) {
        logger.warn({ err: String(err).slice(0, 200) }, `mikro: chain ${chain} gagal`);
      }
    }
  } finally {
    sibuk = false;
  }
}
