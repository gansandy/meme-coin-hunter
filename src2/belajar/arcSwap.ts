// KOLEKTOR SWAP ARC BERKELANJUTAN (18 Sep 2026) — supaya 72 jam data Riset N terkumpul sendiri.
//
// Riset N (docs/riset/hasil-n.md) dijalankan atas 6,7 jam data yang diambil sekali ke DB scratchpad. Kesimpulannya
// — satu-satunya sel sah yang positif: pool V4/USDC DUA SISI dengan USDC nyata $5–20k, masuk sebelum swap pertama,
// +$9,6/posisi atas 181 posisi — karena itu berstatus SEMENTARA: uji "dua paruh waktu" dan "satu hari ≤ 60 % untung"
// tidak sah di bawah satu hari. Modul ini menyalin bagian pengambilan data alat riset (src2/alat/ambil-arc-swap.ts)
// menjadi job produksi yang berjalan tiap menit, menulis ke DB bot:
//
//   arc_swap      — satu baris per event Swap V4 pool berpasangan USDC (jalur harga per swap, bukan ember 5 menit)
//   arc_pool_liq  — satu baris per event ModifyLiquidity + rekonstruksi kedalaman USDC pool pada harga lahir
//   arc_pool      — kolom baru hooks / fee_init / tick_spacing / sqrt0 / quote_aset dari event Initialize
//
// Dua hal yang WAJIB benar di sini (keduanya pernah salah 17 Sep):
//   1. int128/int24 di ABI di-SIGN-EXTEND ke 32 byte penuh, jadi tandanya ada di bit 255 — bukan bit 127/23.
//      Ambang 2^127 membuat setiap angka negatif terbaca ~1,16e71 (semua swap terlihat "jual" bernilai $1e71).
//   2. Kedalaman USDC dihitung dari state SEBELUM keputusan saja: sqrtPriceX96 dari Initialize + ModifyLiquidity
//      yang sudah diterima (urut blok, logIndex). Memakai field `liquidity` event Swap = memakai state SESUDAH
//      orang lain berdagang. Dan tanpa rentang tick, L×√P membuat pool SATU SISI (75 % pool Arc, isinya $0)
//      terlihat berisi ribuan dolar.
//
// Beban RPC: 4 permintaan per tick (blockNumber + 3 getLogs) = ±0,07 req/dtk pada interval 60 dtk, di atas
// arcRadar (±0,3/dtk) dan arcMikro (±0,7/dtk) yang sudah ada. Diukur tiap tick dan dilaporkan di log.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { KECCAK_OK, hexDari, hexKe, keccak256 } from "../util/keccak.js";
import { logger } from "../util/logger.js";
import { hargaDariSqrt } from "./arcRadar.js";

const RPC = "https://rpc.mainnet.arc.io";
export const ARC_CHAIN_ID = 5042;
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
export const USDC_NATIVE = "0x0000000000000000000000000000000000000000";
export const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const T_INIT_V4 = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";
const T_MODLIQ_V4 = "0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec";
export const FEE_DINAMIS = 0x800000;
const DETIK_PER_BLOK = 0.5;
const KV_KURSOR = "arc_swap_blok";
const KV_PANGKAS = "arc_swap_pangkas";
const KV_TICK = "arc_swap_tick";
const P2_96 = 2 ** 96;

// ---------------------------------------------------------------------------------------------------------
// ANGGARAN KERJA PER TICK (18 Sep 2026 — perbaikan tick menggantung)
//
// Kejadian: sejak ±20:02 WIB job arc-swap MENULIS data baru tetapi tidak pernah MENYELESAIKAN satu tick
// (penanda beban basi 48 menit). RPC & config sehat. Akarnya ada di jalur getLogs:
//   * getLogsPotong() membelah dua rentang setiap kali RPC menjawab "max results". Satu potongan 5.000 blok
//     yang ramai bisa berakhir jadi ribuan panggilan daun, masing-masing DIJEDA jedaRpcMs (≥ 400 ms) dan
//     masing-masing boleh mengulang sampai 5 kali (+1,8/3,6/5,4/7,2 dtk) → satu tick bisa berjam-jam.
//   * kursor hanya ditulis SESUDAH ketiga getLogs selesai, jadi tick yang menggantung membuat backlog tumbuh,
//     yang membuat potongan berikutnya lebih ramai lagi — makin lama makin menggantung.
//   * `jalan` (dan j.running di scheduler) memblokir SEMUA tick berikutnya selama itu, tanpa satu pun log.
// Perbaikan: batas waktu per panggilan RPC, anggaran chunk & tx per tick, batas keras waktu tick, kursor maju
// sampai blok terakhir yang BENAR-BENAR terbaca, dan penanda tick selalu ditulis di finally.
// ---------------------------------------------------------------------------------------------------------
/** batas satu panggilan RPC (fetch + baca body) — di bawah interval job. */
export const BATAS_RPC_MS = 15_000;
/** anggaran kerja normal satu tick; di atas ini tidak ada pekerjaan RPC baru yang dimulai. */
export const BATAS_TICK_MS = 45_000;
/** batas KERAS: apa pun yang masih menggantung setelah ini dilepas supaya tick berikutnya jalan. */
export const BATAS_TICK_KERAS_MS = 75_000;
/** panggilan eth_getLogs per tick, termasuk pembelahan "max results". */
export const MAKS_CHUNK_GETLOGS = 3;
/** resolusi tx per tick (eth_getCode + eth_getTransactionByHash + penelusuran pendana). */
export const MAKS_TX_PER_TICK = 6;

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Kesalahan batas waktu/anggaran — dipisahkan supaya pemanggil bisa "berhenti rapi" alih-alih meledak. */
export class BatasKerja extends Error {}

/** Promise.race dengan pesan yang jelas. Tidak membatalkan kerja di dalamnya — hanya berhenti MENUNGGUnya. */
export function denganBatasWaktu<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((selesai, gagal) => {
    const t = setTimeout(() => gagal(new BatasKerja(`batas waktu ${ms} ms terlampaui: ${label}`)), Math.max(ms, 1));
    p.then((v) => { clearTimeout(t); selesai(v); }, (e) => { clearTimeout(t); gagal(e); });
  });
}

export interface AnggaranTick { batasPada: number; chunk: number; tx: number }
export function anggaranBaru(batasMs = BATAS_TICK_MS, chunk = MAKS_CHUNK_GETLOGS, tx = MAKS_TX_PER_TICK): AnggaranTick {
  return { batasPada: Date.now() + batasMs, chunk, tx };
}
/** null = masih boleh bekerja; string = alasan berhenti (dicatat di penanda tick). */
export function anggaranHabis(a: AnggaranTick | null | undefined, jenis: "chunk" | "tx" = "chunk"): string | null {
  if (!a) return null;
  if (Date.now() >= a.batasPada) return "waktu tick habis";
  if (jenis === "chunk" && a.chunk <= 0) return "anggaran getLogs habis";
  if (jenis === "tx" && a.tx <= 0) return "anggaran tx habis";
  return null;
}
const sisaWaktu = (a: AnggaranTick | null | undefined): number => (a ? Math.max(a.batasPada - Date.now(), 1) : BATAS_RPC_MS);

export interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string; logIndex: string }

// ---------------------------------------------------------------------------------------------------------
// Pembacaan ABI — sign-extend BENAR (lihat catatan 1 di kepala berkas)
// ---------------------------------------------------------------------------------------------------------
export const wordKe = (data: string, i: number): string => data.replace(/^0x/, "").slice(i * 64, (i + 1) * 64);
export const uint = (w: string): bigint => (w ? BigInt("0x" + w) : 0n);
/** int ABI: nilai sudah di-sign-extend ke 256 bit, jadi tandanya dibaca di bit 255. */
export const int256 = (w: string): bigint => { const b = uint(w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
export const int24 = (w: string): number => Number(int256(w));
export const alamatDari = (w: string | undefined): string => (w ? ("0x" + w.slice(-40)).toLowerCase() : "");
export const adalahUsdc = (a: string): boolean => a === USDC_NATIVE || a === USDC_ERC20;
export const desimalUsdc = (a: string): number => (a === USDC_NATIVE ? 18 : 6);
export const quoteAset = (a: string): "native" | "erc20" => (a === USDC_NATIVE ? "native" : "erc20");

// ---------------------------------------------------------------------------------------------------------
// Matematika pool (murni — diuji di src2/alat/uji-arc-swap.ts tanpa jaringan)
// ---------------------------------------------------------------------------------------------------------
export interface IsiPool {
  /** USDC yang BENAR-BENAR dipegang posisi ini pada harga √P (batas keras berapa yang bisa ditarik saat jual). */
  usdc: number;
  /** L×√P dalam USDC — dipakai HANYA untuk dampak harga x·y=k, bukan untuk menilai isi pool. */
  kedalaman: number;
  /** rentang LP tidak memuat USDC pada harga ini (pool "satu sisi" gaya peluncuran Arc). */
  satuSisi: boolean;
}

/**
 * USDC nyata & kedalaman satu posisi LP pada harga √P.
 * USDC = currency1 → x·(√P) : usdc = L × (min(√P, √atas) − √bawah)
 * USDC = currency0 → usdc = L × (1/max(√P, √bawah) − 1/√atas)
 * Rentang tidak diketahui (null) → dianggap penuh; itu OPTIMISTIS dan ditandai lewat satuSisi = false.
 */
export function isiPosisiLp(
  sqrtX96: bigint, likuiditas: bigint, tickBawah: number | null, tickAtas: number | null, usdcSisi: 0 | 1, usdcDec: number,
): IsiPool {
  const s = Number(sqrtX96) / P2_96;
  const L = Number(likuiditas);
  if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(L) || L === 0) return { usdc: 0, kedalaman: 0, satuSisi: true };
  const kedalaman = (usdcSisi === 0 ? L / s : L * s) / 10 ** usdcDec;
  let usdc = kedalaman;
  if (tickBawah !== null && tickAtas !== null) {
    const sBawah = Math.sqrt(1.0001 ** tickBawah), sAtas = Math.sqrt(1.0001 ** tickAtas);
    const v = usdcSisi === 1
      ? L * Math.max(Math.min(s, sAtas) - sBawah, 0)
      : L * Math.max(1 / Math.max(s, sBawah) - 1 / sAtas, 0);
    usdc = Number.isFinite(v) ? v / 10 ** usdcDec : 0;
  }
  const kd = Number.isFinite(kedalaman) ? kedalaman : 0;
  return { usdc, kedalaman: kd, satuSisi: !(Math.abs(usdc) >= 0.02 * Math.abs(kd)) };
}

/**
 * Harga isi beli/jual $M pada pool berkedalaman L$ (hasil x·y=k, diverifikasi pada pool nyata di Riset N:
 * beli $2.000 pada L$ ≈ $2.479 → harga ×3,27 hitung vs ×3,23 terbaca di rantai). Fee pool & slippage pelaksana
 * ditambahkan di atasnya. `arah` −1 = jual (harga isi LEBIH RENDAH dari spot).
 */
export function hargaIsiAmm(spot: number, modalUsd: number, kedalamanUsd: number, feePct: number, slipPct: number, arah: 1 | -1 = 1): number {
  if (!(spot > 0)) return 0;
  const dampak = kedalamanUsd > 0 ? Math.max(1 + (arah * modalUsd) / kedalamanUsd, 0.01) : 1;
  const ongkos = (1 + feePct / 100) * (1 + slipPct / 100);
  return arah === 1 ? spot * dampak * ongkos : (spot * dampak) / ongkos;
}

// ---------------------------------------------------------------------------------------------------------
// Pembacaan event (murni — diuji dengan log sintetis, tanpa jaringan)
// ---------------------------------------------------------------------------------------------------------
export interface SwapTerbaca { poolId: string; a0: bigint; a1: bigint; sqrt: bigint; liq: bigint; tick: number; feePpm: number; pengirim: string }
export function bacaSwapLog(l: LogRpc): SwapTerbaca {
  return {
    poolId: (l.topics[1] ?? "").toLowerCase(),
    a0: int256(wordKe(l.data, 0)), a1: int256(wordKe(l.data, 1)),
    sqrt: uint(wordKe(l.data, 2)), liq: uint(wordKe(l.data, 3)),
    tick: int24(wordKe(l.data, 4)), feePpm: Number(uint(wordKe(l.data, 5))),
    pengirim: alamatDari(l.topics[2]),
  };
}

export interface LiqTerbaca { poolId: string; tickBawah: number; tickAtas: number; delta: bigint; pengirim: string }
export function bacaLiqLog(l: LogRpc): LiqTerbaca {
  return {
    poolId: (l.topics[1] ?? "").toLowerCase(),
    tickBawah: int24(wordKe(l.data, 0)), tickAtas: int24(wordKe(l.data, 1)),
    delta: int256(wordKe(l.data, 2)), pengirim: alamatDari(l.topics[2]),
  };
}

/** V4: delta dari sisi pemanggil — USDC negatif = pemanggil MEMBAYAR USDC = BELI token. */
export function arahSwap(usdcAmt: bigint): 1 | 0 | null {
  return usdcAmt === 0n ? null : usdcAmt < 0n ? 1 : 0;
}

// ---------------------------------------------------------------------------------------------------------
// RPC (serial + jeda + percobaan ulang — aturan sama dengan arcRadar/arcMikro)
// ---------------------------------------------------------------------------------------------------------
let terakhirRpc = 0;
let nReqTick = 0;
/** anggaran tick yang sedang berjalan — dibaca rpcArc supaya percobaan ulang tidak melewati batas tick. */
let anggaranSekarang: AnggaranTick | null = null;

export async function rpcArc<T>(method: string, params: unknown[], percobaan = 0): Promise<T> {
  const habis = anggaranHabis(anggaranSekarang);
  if (habis === "waktu tick habis") throw new BatasKerja(`${habis} sebelum ${method}`);
  const jeda = getConfig().arcSwap.jedaRpcMs - (Date.now() - terakhirRpc);
  if (jeda > 0) await tidur(jeda);
  terakhirRpc = Date.now();
  nReqTick++;
  // Batas ganda: AbortSignal memutus soket, denganBatasWaktu memutus PENUNGGUAN (mis. body yang tidak pernah
  // selesai atau fetch yang ditambal). Keduanya ≤ 15 dtk, dan tidak pernah melewati sisa waktu tick.
  const batas = Math.min(BATAS_RPC_MS, sisaWaktu(anggaranSekarang));
  let j: { result?: T; error?: { message?: string } };
  try {
    j = await denganBatasWaktu((async () => {
      const r = await fetch(RPC, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(batas),
      });
      return (await r.json()) as { result?: T; error?: { message?: string } };
    })(), batas, `rpc ${method}`);
  } catch (err) {
    if (percobaan < 2 && !anggaranHabis(anggaranSekarang)) { await tidur(1200 * (percobaan + 1)); return rpcArc<T>(method, params, percobaan + 1); }
    throw err;
  }
  if (j.error) {
    const pesan = j.error.message ?? "rpc error";
    if (/rate limit|internal error|timeout|busy|try again/i.test(pesan) && percobaan < 4 && !anggaranHabis(anggaranSekarang)) {
      await tidur(1800 * (percobaan + 1));
      return rpcArc<T>(method, params, percobaan + 1);
    }
    throw new Error(pesan);
  }
  return j.result as T;
}

export type PanggilLogs = (topic: string, dari: number, sampai: number) => Promise<LogRpc[]>;
export interface HasilLogs {
  logs: LogRpc[];
  /** blok terakhir yang BENAR-BENAR terbaca (kursor tidak boleh melewati ini). */
  sampai: number;
  penuh: boolean;
  alasan: string | null;
}

const panggilLogsRpc: PanggilLogs = (topic, dari, sampai) =>
  rpcArc<LogRpc[]>("eth_getLogs", [{ address: PM, topics: [topic], fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16) }]);

/**
 * getLogs BERANGGARAN: potongan ≤ 5000 blok, dibelah dua saat RPC mengeluh "max results" (batas 2000 hasil),
 * tetapi seluruh rentang hanya boleh menghabiskan `a.chunk` panggilan dan sisa waktu tick.
 *
 * Saat anggaran habis fungsi ini TIDAK melempar: ia mengembalikan apa yang sudah terbaca beserta blok terakhir
 * yang lengkap, supaya kursor tetap MAJU dan tick berikutnya melanjutkan alih-alih mengulang rentang yang sama
 * (persis lingkaran setan yang membekukan job 18 Sep).
 */
export async function ambilLogsTerbatas(
  panggil: PanggilLogs, topic: string, dari: number, sampai: number, a: AnggaranTick,
): Promise<HasilLogs> {
  const out: LogRpc[] = [];
  let lengkapSampai = dari - 1;
  for (let b = dari; b <= sampai; b += 5000) {
    const akhir = Math.min(b + 4999, sampai);
    const habis = anggaranHabis(a);
    if (habis) return { logs: out, sampai: lengkapSampai, penuh: false, alasan: habis };
    try {
      out.push(...(await potongTerbatas(panggil, topic, b, akhir, a)));
      lengkapSampai = akhir;
    } catch (e) {
      if (e instanceof BatasKerja) return { logs: out, sampai: lengkapSampai, penuh: false, alasan: e.message };
      throw e;
    }
  }
  return { logs: out, sampai, penuh: true, alasan: null };
}

async function potongTerbatas(panggil: PanggilLogs, topic: string, dari: number, sampai: number, a: AnggaranTick): Promise<LogRpc[]> {
  if (sampai < dari) return [];
  const habis = anggaranHabis(a);
  if (habis) throw new BatasKerja(`${habis} (getLogs ${dari}-${sampai})`);
  a.chunk--;
  try {
    return await denganBatasWaktu(panggil(topic, dari, sampai), Math.min(BATAS_RPC_MS, sisaWaktu(a)), `getLogs ${dari}-${sampai}`);
  } catch (e) {
    if (e instanceof BatasKerja) throw e;
    if (!/max results|range too large|more than|limit|too many/i.test(String(e)) || sampai - dari < 1) throw e;
    const tengah = Math.floor((dari + sampai) / 2);
    return [...(await potongTerbatas(panggil, topic, dari, tengah, a)), ...(await potongTerbatas(panggil, topic, tengah + 1, sampai, a))];
  }
}

// ---------------------------------------------------------------------------------------------------------
// Peta pool (cache kecil; dibersihkan tiap tick supaya kolom baru ikut terbaca)
// ---------------------------------------------------------------------------------------------------------
export interface BarisPool {
  id: string; token: string | null; usdc_sisi: number | null; usdc_dec: number | null; token_dec: number | null;
  simbol: string | null; nama: string | null; supply: number | null; hooks: string | null; fee_init: number | null;
  sqrt0: string | null; blok_lahir: number | null; quote_aset: string | null;
}
const cachePool = new Map<string, BarisPool | null>();
export function poolArc(id: string): BarisPool | null {
  if (cachePool.has(id)) return cachePool.get(id) ?? null;
  const r = getDb().prepare(
    `SELECT id, token, usdc_sisi, usdc_dec, token_dec, simbol, nama, supply, hooks, fee_init, sqrt0, blok_lahir, quote_aset
       FROM arc_pool WHERE id = ?`,
  ).get(id) as BarisPool | undefined;
  cachePool.set(id, r ?? null);
  return r ?? null;
}

/** Initialize V4 → baris arc_pool + fakta yang tidak pernah disimpan radar (hook, fee statis, tickSpacing, sqrt lahir). */
function catatInit(logs: LogRpc[], waktuBlok: (b: number) => number): number {
  const db = getDb();
  const ins = db.prepare(
    `INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, blok_lahir, pada_lahir, pada_catat, hooks, fee_init, tick_spacing, sqrt0, quote_aset)
     VALUES (?, 'v4', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       token = COALESCE(arc_pool.token, excluded.token),
       usdc_sisi = COALESCE(arc_pool.usdc_sisi, excluded.usdc_sisi),
       usdc_dec = COALESCE(arc_pool.usdc_dec, excluded.usdc_dec),
       blok_lahir = COALESCE(arc_pool.blok_lahir, excluded.blok_lahir),
       pada_lahir = COALESCE(arc_pool.pada_lahir, excluded.pada_lahir),
       hooks = COALESCE(arc_pool.hooks, excluded.hooks),
       fee_init = COALESCE(arc_pool.fee_init, excluded.fee_init),
       tick_spacing = COALESCE(arc_pool.tick_spacing, excluded.tick_spacing),
       sqrt0 = COALESCE(arc_pool.sqrt0, excluded.sqrt0),
       quote_aset = COALESCE(arc_pool.quote_aset, excluded.quote_aset)`,
  );
  let n = 0;
  const tulis = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const id = (l.topics[1] ?? "").toLowerCase();
      if (!id) continue;
      const c0 = alamatDari(l.topics[2]), c1 = alamatDari(l.topics[3]);
      const u0 = adalahUsdc(c0), u1 = adalahUsdc(c1);
      if (u0 === u1) continue; // bukan pasangan USDC (atau USDC/USDC) → tidak diteliti
      const blok = Number(l.blockNumber);
      const usdc = u0 ? c0 : c1;
      ins.run(id, u0 ? c1 : c0, u0 ? 0 : 1, desimalUsdc(usdc), blok, waktuBlok(blok), Date.now(),
        alamatDari(wordKe(l.data, 2)), Number(uint(wordKe(l.data, 0))), int24(wordKe(l.data, 1)),
        uint(wordKe(l.data, 3)).toString(), quoteAset(usdc));
      n++;
    }
  });
  tulis(logs);
  return n;
}

/**
 * ModifyLiquidity V4 → rekonstruksi kedalaman USDC pool memakai HARGA LAHIR (state sebelum ada swap).
 *
 * PENARIKAN (delta < 0) SAMA PENTINGNYA dengan setoran (audit docs/riset/audit-arc-30.md): 93 % pool sel sniper
 * ternyata rug pada median +259 dtk, dan itu tidak terlihat di DB karena hanya angka kumulatif yang disimpan.
 * Sejak migrasi 065 setiap event menyimpan usdc_delta bertanda, flag `tarik`, dan `usdc_tarik` (USDC yang keluar).
 * Pengirim ModifyLiquidity PERTAMA disalin ke arc_pool.pm_liq sebagai separuh sidik jari peluncur.
 */
function catatLiq(logs: LogRpc[], waktuBlok: (b: number) => number): { n: number; nTarik: number; pool: Set<string> } {
  const db = getDb();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO arc_pool_liq (pool_id, blok, log_index, tx, pada, tick_bawah, tick_atas, delta_liq, liq_kumulatif, usdc_nyata, kedalaman_usd, satu_sisi, pengirim, usdc_delta, tarik, usdc_tarik)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const sebelum = db.prepare(
    `SELECT liq_kumulatif l, usdc_nyata u, kedalaman_usd k FROM arc_pool_liq WHERE pool_id = ? ORDER BY blok DESC, log_index DESC LIMIT 1`,
  );
  // pm_liq = `sender` log = PositionManager v4 untuk ±97 % pool: DIAGNOSTIK SAJA, tidak pernah lagi jadi kunci
  // peluncur (docs/riset/atribusi-peluncur-arc.md). Identitas pelaku diambil dari tx.from lewat isiLpOwner().
  const setPm = db.prepare(
    `UPDATE arc_pool SET pm_liq = ?, lp_tx = COALESCE(lp_tx, ?) WHERE id = ? AND (pm_liq IS NULL OR pm_liq = '')`,
  );
  const pool = new Set<string>();
  let n = 0, nTarik = 0;
  const tulis = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const { poolId: id, tickBawah: tb, tickAtas: ta, delta, pengirim } = bacaLiqLog(l);
      const p = id ? poolArc(id) : null;
      if (!p || p.usdc_sisi === null || p.usdc_dec === null || !p.sqrt0) continue;
      const isi = isiPosisiLp(BigInt(p.sqrt0), delta, tb, ta, p.usdc_sisi as 0 | 1, p.usdc_dec);
      const lama = sebelum.get(id) as { l: string | null; u: number | null; k: number | null } | undefined;
      // Kumulatif: delta yang rentangnya memuat harga lahir menambah kedalaman; burn (delta < 0) menguranginya.
      const lKum = (lama?.l ? BigInt(lama.l) : 0n) + (isi.kedalaman !== 0 ? delta : 0n);
      const uKum = (lama?.u ?? 0) + isi.usdc;
      const kKum = (lama?.k ?? 0) + isi.kedalaman;
      const tarik = delta < 0n ? 1 : 0;
      ins.run(id, Number(l.blockNumber), Number(l.logIndex), l.transactionHash, waktuBlok(Number(l.blockNumber)),
        tb, ta, delta.toString(), lKum.toString(), uKum, kKum, uKum >= 0.02 * Math.abs(kKum) ? 0 : 1, pengirim,
        isi.usdc, tarik, tarik ? Math.abs(isi.usdc) : 0);
      if (pengirim) setPm.run(pengirim, l.transactionHash, id);
      pool.add(id);
      n++;
      if (tarik) nTarik++;
    }
  });
  tulis(logs);
  return { n, nTarik, pool };
}

// ---------------------------------------------------------------------------------------------------------
// Sidik jari bytecode token (separuh kedua kunci peluncur)
// ---------------------------------------------------------------------------------------------------------
/** keccak256 dari eth_getCode token — SATU panggilan per token seumur hidup (di-cache di arc_pool.kode_pada). */
export async function isiKodeHash(maks: number, a?: AnggaranTick): Promise<number> {
  const jatah = a ? Math.min(maks, a.tx) : maks;
  if (jatah <= 0 || !KECCAK_OK) return 0;
  const db = getDb();
  const kandidat = db.prepare(
    `SELECT DISTINCT token FROM arc_pool
      WHERE token IS NOT NULL AND kode_pada IS NULL AND pada_lahir IS NOT NULL
      ORDER BY pada_lahir DESC LIMIT ?`,
  ).all(jatah) as Array<{ token: string }>;
  const simpan = db.prepare(`UPDATE arc_pool SET kode_hash = ?, kode_pada = ? WHERE token = ?`);
  let n = 0;
  for (const { token } of kandidat) {
    if (anggaranHabis(a, "tx")) break;
    if (a) a.tx--;
    try {
      // rpcArc sudah serial + berjeda jedaRpcMs (≥ 400 ms), jadi beban tambahan ≤ maks panggilan per tick.
      const kode = await rpcArc<string>("eth_getCode", [token, "latest"]);
      const bersih = (kode ?? "0x").replace(/^0x/, "");
      const hash = bersih.length === 0 ? "kosong" : hexDari(keccak256(hexKe(bersih)));
      simpan.run(hash, Date.now(), token);
      n++;
    } catch (err) {
      logger.warn({ err: String(err), token }, "arc-swap: eth_getCode gagal");
      break; // RPC sedang bermasalah — jangan habiskan sisa jatah tick ini
    }
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------
// ATRIBUSI PELUNCUR (17 Sep 2026, docs/riset/atribusi-peluncur-arc.md)
// ---------------------------------------------------------------------------------------------------------
/**
 * PEMILIK LP = `tx.from` transaksi ModifyLiquidity pertama pool. SATU panggilan RPC per pool, sekali seumur
 * hidup (di-cache di arc_pool.atribusi_pada).
 *
 * Kenapa bukan `sender` di log: di Uniswap v4 `sender` adalah msg.sender ke PoolManager, jadi untuk semua orang
 * yang memakai antarmuka normal nilainya PositionManager 0x6049c9a0… (97,3 % pool Arc 24 jam). Itu infrastruktur
 * bersama, bukan pelaku. tx.from memisahkan 60 pool acak menjadi 50 pemilik berbeda.
 */
export async function isiLpOwner(maks: number, a?: AnggaranTick): Promise<number> {
  const jatah = a ? Math.min(maks, a.tx) : maks;
  if (jatah <= 0) return 0;
  const db = getDb();
  const kandidat = db.prepare(
    `SELECT id, lp_tx FROM arc_pool
      WHERE lp_tx IS NOT NULL AND atribusi_pada IS NULL
      ORDER BY COALESCE(pada_lahir, 0) DESC LIMIT ?`,
  ).all(jatah) as Array<{ id: string; lp_tx: string }>;
  const simpan = db.prepare(`UPDATE arc_pool SET lp_owner = ?, atribusi_pada = ? WHERE id = ?`);
  let n = 0;
  for (const { id, lp_tx } of kandidat) {
    if (anggaranHabis(a, "tx")) break;
    if (a) a.tx--;
    try {
      const tx = await rpcArc<{ from?: string } | null>("eth_getTransactionByHash", [lp_tx]);
      const dari = (tx?.from ?? "").toLowerCase();
      // Tandai atribusi_pada walau `from` kosong supaya tx yang hilang tidak dicoba terus tiap tick.
      simpan.run(dari.length === 42 ? dari : null, Date.now(), id);
      n++;
    } catch (err) {
      logger.warn({ err: String(err), pool: id }, "arc-swap: eth_getTransactionByHash (lp_owner) gagal");
      break; // RPC sedang bermasalah — jangan habiskan sisa jatah tick ini
    }
  }
  return n;
}

/**
 * PENDANA = pengirim dana native pertama ke pemilik LP, dicari dengan membagi dua rentang blok atas
 * `eth_getBalance` (±18 panggilan + 1 `eth_getBlockByNumber` per dompet).
 *
 * BAKU MATI (`maksPendanaPerTick = 0`). Alasannya diukur, bukan diasumsikan: 11 dompet peluncur segar
 * menghasilkan 28 pendana BERBEDA, dan 4 pendana yang muncul dua kali semuanya hot wallet (nonce 1.277–1.512).
 * Jadi pendana TIDAK mengelompokkan peluncur Arc dan tidak layak ±19 permintaan RPC per pool. Kolomnya tetap
 * ada, dan job ini bisa dinyalakan bila suatu saat ada dugaan dompet induk yang nyata.
 */
export async function isiPendana(maks: number, jendelaBlok = 172_800, a?: AnggaranTick): Promise<number> {
  const jatah = a ? Math.min(maks, a.tx) : maks;
  if (jatah <= 0) return 0;
  const db = getDb();
  const kandidat = db.prepare(
    `SELECT id, lp_owner, blok_lahir FROM arc_pool
      WHERE lp_owner IS NOT NULL AND lp_owner <> '' AND pendana_pada IS NULL AND blok_lahir IS NOT NULL
      ORDER BY COALESCE(pada_lahir, 0) DESC LIMIT ?`,
  ).all(jatah) as Array<{ id: string; lp_owner: string; blok_lahir: number }>;
  const simpan = db.prepare(`UPDATE arc_pool SET pendana = ?, pendana_pada = ? WHERE id = ?`);
  const saldo = async (a: string, b: number): Promise<bigint> =>
    BigInt(await rpcArc<string>("eth_getBalance", [a, "0x" + b.toString(16)]));
  let n = 0;
  for (const k of kandidat) {
    if (anggaranHabis(a, "tx")) break;
    if (a) a.tx--;
    try {
      let lo = Math.max(1, k.blok_lahir - jendelaBlok), hi = k.blok_lahir;
      // Sudah bersaldo sebelum jendela → bukan dompet segar, tidak ada "pendana peluncuran" yang bisa ditunjuk.
      if ((await saldo(k.lp_owner, lo)) > 0n) { simpan.run(null, Date.now(), k.id); n++; continue; }
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((await saldo(k.lp_owner, m)) > 0n) hi = m; else lo = m; }
      const blk = await rpcArc<{ transactions?: Array<{ from: string; to: string | null; value: string }> }>(
        "eth_getBlockByNumber", ["0x" + hi.toString(16), true],
      );
      const masuk = (blk?.transactions ?? []).filter((t) => (t.to ?? "").toLowerCase() === k.lp_owner && BigInt(t.value ?? "0x0") > 0n);
      // Beberapa pengirim di blok yang sama → ambil yang nilainya terbesar (setoran modal peluncuran).
      const utama = masuk.sort((a, b) => (BigInt(b.value) > BigInt(a.value) ? 1 : -1))[0];
      simpan.run(utama ? utama.from.toLowerCase() : null, Date.now(), k.id);
      n++;
    } catch (err) {
      logger.warn({ err: String(err), pool: k.id }, "arc-swap: penelusuran pendana gagal");
      break;
    }
  }
  return n;
}

/** Swap V4 → jalur harga per swap untuk pool berpasangan USDC. */
function catatSwap(logs: LogRpc[], waktuBlok: (b: number) => number): { n: number; pool: Set<string> } {
  const db = getDb();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO arc_swap (pool_id, blok, log_index, tx, pada, arah, usd, jumlah_token, harga, sqrt, liq, fee_ppm, pengirim)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const pool = new Set<string>();
  let n = 0;
  const tulis = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const s = bacaSwapLog(l);
      const p = s.poolId ? poolArc(s.poolId) : null;
      if (!p || p.usdc_sisi === null || p.usdc_dec === null) continue;
      const usdcAmt = p.usdc_sisi === 0 ? s.a0 : s.a1;
      const tokAmt = p.usdc_sisi === 0 ? s.a1 : s.a0;
      const usd = Math.abs(Number(usdcAmt)) / 10 ** p.usdc_dec;
      const harga = p.token_dec !== null ? hargaDariSqrt(s.sqrt, p.usdc_sisi as 0 | 1, p.usdc_dec, p.token_dec) : null;
      ins.run(s.poolId, Number(l.blockNumber), Number(l.logIndex), l.transactionHash, waktuBlok(Number(l.blockNumber)),
        arahSwap(usdcAmt), usd, (tokAmt < 0n ? -tokAmt : tokAmt).toString(), harga, s.sqrt.toString(), s.liq.toString(),
        s.feePpm, s.pengirim);
      pool.add(s.poolId);
      n++;
    }
  });
  tulis(logs);
  return { n, pool };
}

// ---------------------------------------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------------------------------------
let jalan = false;
let mulaiTick = 0;

/** Penanda tick — SELALU ditulis (juga saat gagal/kehabisan waktu). Ini yang dipakai memantau kebekuan job. */
function catatTick(isi: Record<string, unknown>): void {
  try { kvSet(KV_TICK, JSON.stringify(isi)); } catch (err) { logger.warn({ err: String(err) }, "arc-swap: penanda tick gagal ditulis"); }
}

/** Satu tick kerja. Dipanggil dari arcSwapTick di dalam batas waktu keras. */
async function kerjaTick(c: ReturnType<typeof getConfig>["arcSwap"], a: AnggaranTick): Promise<{ dari: number; sampai: number; alasan: string | null }> {
  const top = Number(await rpcArc<string>("eth_blockNumber", []));
  const kini = Date.now();
  const waktuBlok = (b: number): number => kini - (top - b) * DETIK_PER_BLOK * 1000;
  const kursor = Number(kvGet(KV_KURSOR) ?? 0);
  const dari = Math.max(kursor > 0 ? kursor + 1 : top - 240, top - c.maksBlokPerTick);
  if (dari > top) return { dari, sampai: top, alasan: "tidak ada blok baru" };

  // Anggaran chunk disegarkan PER TOPIK (≤ 3 panggilan masing-masing, ≤ 9 per tick). Kalau dibagi bertiga,
  // satu pembelahan "max results" di topik pertama akan membuat topik Swap kehabisan jatah — dan karena kursor
  // memakai nilai TERKECIL dari ketiganya, kolektor tidak akan pernah maju lagi.
  cachePool.clear();
  a.chunk = MAKS_CHUNK_GETLOGS;
  const hInit = await ambilLogsTerbatas(panggilLogsRpc, T_INIT_V4, dari, top, a);
  const nInit = catatInit(hInit.logs, waktuBlok);
  cachePool.clear(); // pool yang baru lahir harus terbaca oleh dua pencatat di bawah
  a.chunk = MAKS_CHUNK_GETLOGS;
  const hLiq = await ambilLogsTerbatas(panggilLogsRpc, T_MODLIQ_V4, dari, top, a);
  const liq = catatLiq(hLiq.logs, waktuBlok);
  a.chunk = MAKS_CHUNK_GETLOGS;
  const hSw = await ambilLogsTerbatas(panggilLogsRpc, T_SWAP_V4, dari, top, a);
  const sw = catatSwap(hSw.logs, waktuBlok);

  // Kursor hanya boleh maju sampai blok yang KETIGA topik sudah baca seluruhnya; kalau anggaran habis di tengah,
  // tick berikutnya melanjutkan dari sana (tanpa ini backlog menumpuk dan tick berikutnya makin berat).
  const sampaiEfektif = Math.min(hInit.sampai, hLiq.sampai, hSw.sampai);
  const alasan = hInit.alasan ?? hLiq.alasan ?? hSw.alasan;
  if (sampaiEfektif >= dari) kvSet(KV_KURSOR, String(sampaiEfektif));
  if (alasan) logger.warn({ dari, top, sampaiEfektif, alasan }, "arc-swap: rentang blok dipotong anggaran");

  const nKode = await isiKodeHash(c.maksKodePerTick, a);
  const nLp = await isiLpOwner(c.maksLpOwnerPerTick, a);
  const nPendana = await isiPendana(c.maksPendanaPerTick, 172_800, a);

  // Varian paper AS — impor dinamis supaya tidak ada lingkaran impor dan supaya kolektor tetap jalan
  // meski modul varian dimatikan/rusak (data 72 jam lebih penting daripada varian bayangan).
  let asTeks = "";
  try {
    const m = await import("./arcSniper.js");
    asTeks = await denganBatasWaktu(
      m.asTick({ top, kini, poolLiqBaru: liq.pool, poolSwapBaru: sw.pool, waktuBlok }), sisaWaktu(a), "varian AS",
    );
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-swap: varian AS gagal");
  }

  if (Date.now() - Number(kvGet(KV_PANGKAS) ?? 0) > 3600e3) {
    const batas = kini - c.simpanJam * 3600e3;
    const db = getDb();
    db.prepare("DELETE FROM arc_swap WHERE pada < ?").run(batas);
    db.prepare("DELETE FROM arc_pool_liq WHERE pada < ?").run(batas);
    db.prepare("DELETE FROM arc_as_kandidat WHERE pada < ?").run(batas);
    kvSet(KV_PANGKAS, String(Date.now()));
  }

  const detik = (Date.now() - mulaiTick) / 1000;
  kvSet("arc_swap_beban", JSON.stringify({ pada: Date.now(), req: nReqTick, detik, perDetik: nReqTick / Math.max(detik, 1) }));
  logger.info(
    `arc-swap: blok ${dari}-${sampaiEfektif}${sampaiEfektif < top ? `/${top}` : ""}, init ${nInit}, liq ${liq.n}/${liq.nTarik} tarik (${liq.pool.size} pool), swap ${sw.n} (${sw.pool.size} pool), kode ${nKode}, lpOwner ${nLp}${nPendana ? `, pendana ${nPendana}` : ""}` +
    `${asTeks ? ", " + asTeks : ""}, ${nReqTick} req / ${detik.toFixed(1)} dtk`,
  );
  return { dari, sampai: sampaiEfektif, alasan };
}

export async function arcSwapTick(): Promise<void> {
  const c = getConfig().arcSwap;
  if (!c.aktif) return;
  if (jalan) {
    // Sebelumnya kebekuan ini TIDAK terlihat sama sekali: tick dilewati diam-diam selama berjam-jam.
    const umur = Math.round((Date.now() - mulaiTick) / 1000);
    logger.warn({ umurDtk: umur }, "arc-swap: tick sebelumnya masih berjalan — tick ini dilewati");
    catatTick({ pada: Date.now(), status: "dilewati", umurTickLamaDtk: umur });
    return;
  }
  jalan = true;
  mulaiTick = Date.now();
  nReqTick = 0;
  const a = anggaranBaru(BATAS_TICK_MS, MAKS_CHUNK_GETLOGS, MAKS_TX_PER_TICK);
  anggaranSekarang = a;
  let alasan = "selesai";
  let dari = 0, sampai = 0;
  try {
    const r = await denganBatasWaktu(kerjaTick(c, a), BATAS_TICK_KERAS_MS, "tick arc-swap");
    dari = r.dari; sampai = r.sampai;
    if (r.alasan) alasan = r.alasan;
  } catch (err) {
    alasan = String(err);
    logger.warn({ err: alasan }, "arc-swap gagal");
  } finally {
    const durasi = (Date.now() - mulaiTick) / 1000;
    catatTick({ pada: Date.now(), mulai: mulaiTick, selesai: Date.now(), durasiDtk: Number(durasi.toFixed(1)), alasan, dari, sampai, req: nReqTick });
    if (durasi > BATAS_TICK_MS / 1000) logger.warn({ durasiDtk: durasi.toFixed(1), alasan, req: nReqTick }, "arc-swap: tick melebihi 45 dtk");
    anggaranSekarang = null;
    jalan = false;
  }
}
