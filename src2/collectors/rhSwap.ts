// ============================================================================
// KOLEKTOR SWAP SELURUH-CHAIN ROBINHOOD (17 Sep 2026, riset ST / STAMPEDE) — job `rh-swap`.
//
// KENAPA. Riset ST (`docs/riset/hasil-stampede.md`) menemukan batasnya ada di DATA, bukan di hipotesis:
//   • `rh_tape` hanya 120 wallet trader Fomo → "kawanan rotasi ≥ 5 wallet" hanya terjadi 1× dalam 6,5 hari;
//   • tetapi uji waktu (§3.5) menunjukkan kerumunan pembeli MEMANG mendahului harga: 22–36 % pemicu mencapai
//     +50 % dalam 60 mnt vs 9–14 % pada momen acak di token yang sama (z 2,1–5,5), jeda median 4–10 menit.
// Jadi yang kurang adalah CAKUPAN. Modul ini merekam SEMUA swap V4 chain Robinhood, bukan 120 wallet.
//
// KELAYAKAN — DIUKUR LANGSUNG DI RANTAI dari VPS (bukan perkiraan), `docs/riset/hasil-stampede.md` §8:
//   • blok 0,1 dtk (chainId 0x1237); ±20 event Swap V4/dtk pada 09:37 UTC (5.975 log / 5 mnt, 4.368 tx unik);
//   • TIDAK ADA WebSocket: wss://rpc…, wss://rpc…/ws, wss://ws… ketiganya gagal upgrade (non-101). Jadi polling.
//   • RPC publik menerima **0,5 req/dtk berkelanjutan: 20/20 sukses, 0× 429, median 42 ms**. Yang memicu 429
//     adalah BURST (30 paralel → 30× 429), bukan laju. Kolektor ini karena itu berjalan berjeda, tidak pernah paralel.
//   • `tx.from` TIDAK perlu dibeli per swap: satu eth_getLogs dengan topics [[Swap, Transfer]] mengembalikan
//     kedua jenis log sekaligus (diuji: 271 log / 20 blok), jadi wallet ujung dibaca dari kaki Transfer di tx
//     yang sama. eth_getBlockByNumber(full) memang memuat `from` (8 tx/blok, 13 KB) tetapi 10 blok/dtk = 130 KB/dtk
//     → hanya dipakai sebagai cadangan bertarget, tidak pernah sebagai jalur utama.
//   • BEBAN: 2 permintaan per tick (blockNumber + getLogs gabungan) tiap 2 dtk = **1 req/dtk** ≤ 3 req/dtk. ✅
//
// topics[2] event Swap V4 adalah ROUTER (terukur 0x8876…0904), sama untuk ribuan orang berbeda — memakainya
// sebagai "wallet" akan membuat setiap kawanan terlihat seperti satu wallet. Wallet sesungguhnya = ujung kaki
// Transfer token yang bukan PoolManager/router.
//
// BELUM DI-DEPLOY (direktur yang men-deploy). `index.ts` tidak disentuh: daftarkan job di sana saat deploy —
//   registerJob("rh-swap", () => 2000, jalankanRhSwap)
// Uji tanpa deploy: `npx tsx src2/alat/jalankan-rh-swap.ts --tick 5`.
// ============================================================================
import type DatabaseType from "better-sqlite3";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

const RPC = "https://rpc.mainnet.chain.robinhood.com";
export const RH_CHAIN_ID = 0x1237;
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const T_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Token quote tepercaya Robinhood (alamat kontrak asli; sama dengan daftar `pantauWalletFomo`). */
const QUOTE: Record<string, { jenis: "native" | "stable"; dec: number }> = {
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73": { jenis: "native", dec: 18 },  // WETH
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168": { jenis: "stable", dec: 6 },   // USDG
};
const DETIK_PER_BLOK = 0.1;
/** Blok maksimum per tarikan. 2 dtk × 10 blok/dtk = 20; 60 memberi ruang mengejar tanpa respons raksasa. */
const BLOK_MAKS = 60;
/**
 * MODE KEJAR (17 Sep 2026, temuan hari 1 KAWANAN7): di produksi kolektor TERTINGGAL 29.395 blok — hanya
 * 28 menit data terkumpul dalam ~3 jam jalan. Dengan 60 blok/tick, satu tick yang memakan > 6 detik sudah
 * kalah dari chain yang melahirkan 10 blok/detik, jadi jaraknya tidak pernah tertutup. Saat tertinggal jauh,
 * satu tarikan diperbesar (jumlah PERMINTAAN tetap sama — RPC Robinhood menghukum burst, bukan rentang).
 */
const KEJAR_AMBANG = 600;                 // > 1 menit di belakang = mulai mengejar
const BLOK_KEJAR = 600;                   // 10× rentang normal, tetap 1 getLogs per tick
/** Tertinggal lebih dari ini (≈ 1 jam) tidak mungkin dikejar dengan berguna: LOMPAT ke dekat ujung dan
 *  CATAT rentang yang dilewati di rh_swap_tick — lubang data tidak boleh pernah diam-diam. */
const LOMPAT_AMBANG = 36_000;
/**
 * BUG PRODUKSI 17 Sep 2026 (kolektor MANDEK ±3 jam, `max(blok)` beku di 65301916). Cabang LOMPAT hanya MENCATAT
 * lubangnya lalu melanjutkan tick yang sama; kursor baru cuma disimpan di baris terakhir tick (sesudah getLogs).
 * Begitu satu `fetch failed` muncul, tick batal SEBELUM kursor tersimpan, tick berikutnya membaca kursor LAMA,
 * menghitung ketertinggalan yang sama, dan melompat lagi — selamanya, dengan `n_req 0` dan `blok_awal` identik.
 * Aturan sekarang: LOMPAT MENYIMPAN kursor lalu return (satu urusan per tick), dan setiap TARIKAN yang sukses
 * menyimpan kursornya sendiri dalam transaksi yang sama dengan barisnya — tidak ada kemajuan yang bisa hilang.
 */
const TARIKAN_MAKS = 3;                   // tarikan getLogs per tick saat mengejar (normal: 1)
const JEDA_TARIKAN_MS = 300;              // RPC Robinhood menghukum BURST — tarikan kejar tetap berjeda
const ANGGARAN_TICK_MS = 1_600;           // tick 2 dtk: berhenti mengejar sebelum tick berikutnya jatuh tempo
const BACKOFF_DASAR_MS = 1_000;           // `fetch failed` → diam sebentar, kursor TIDAK digeser
const BACKOFF_MAKS_MS = 30_000;
const KV_GAGAL_BERUNTUN = "rh_swap_gagal_beruntun";
const KV_KURSOR = "rh_swap_blok";
const KV_JANGKAR = "rh_swap_jangkar";
const KV_PANGKAS = "rh_swap_pangkas";
const KV_BEBAN = "rh_swap_beban";
const KV_BACKOFF = "rh_swap_backoff_sampai";
const SIMPAN_JAM = 72;

export interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string; logIndex: string }

const word = (data: string, i: number): string => data.replace(/^0x/, "").slice(i * 64, (i + 1) * 64);
const uint = (w: string): bigint => (w ? BigInt("0x" + w) : 0n);
/** int ABI sudah di-sign-extend ke 256 bit → tanda dibaca di bit 255 (pelajaran arcSwap: jangan pakai 2^127). */
const int256 = (w: string): bigint => { const b = uint(w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
const alamatTopic = (t: string | undefined): string => (t ? ("0x" + t.slice(-40)).toLowerCase() : "");
const abs = (b: bigint): bigint => (b < 0n ? -b : b);

let nReq = 0;
/**
 * Berapa banyak tick jalankanRhSwap yang sedang hidup. DULU ini `let jalan = false`, dan itu adalah penjaga
 * KEDUA yang bisa membekukan kolektor selamanya (yang pertama `job.running` di scheduler): begitu satu tick
 * menggantung — 18 Sep 2026: tick 45.452 ms berakhir TimeoutError lalu NOL tick > 9 menit — `jalan` tidak
 * pernah kembali false dan setiap tick berikutnya langsung `return`. Watchdog scheduler melepas `job.running`,
 * jadi penjaga di sini harus ikut melonggar: maksimal DUA tick hidup bersamaan (yang menggantung + penggantinya).
 * Tulisan rh_swap idempoten (INSERT OR IGNORE) dan kursor maju dalam transaksi, jadi tumpang tindih singkat aman.
 */
let jalan = 0;
const JALAN_MAKS = 2;
// 13 Okt 2026 21:19: watchdog membatalkan satu tick, tick itu (dan satu lagi) tidak pernah sampai `finally` → `jalan` tertahan di 2,
// setiap tick sesudahnya pulang diam-diam di baris pertama → rh_swap mati 3,5 jam tanpa satu log pun. Bila pencacah penuh lebih lama
// dari JALAN_BASI_MS sejak tick terakhir dimulai, anggap tick lama yatim: reset & catat.
let mulaiTerakhir = 0;
const JALAN_BASI_MS = 120_000;

/** Satu panggilan JSON-RPC. Disuntikkan pada uji supaya skenario tertinggal/kejar/gagal bisa dijalankan tanpa jaringan. */
export type PanggilRpc = <T>(method: string, params: unknown[]) => Promise<T>;

/**
 * RPC jaringan. `sig` adalah sinyal watchdog scheduler: begitu tick dinyatakan menggantung, fetch yang sedang
 * berjalan DIBATALKAN sungguhan. `AbortSignal.timeout(15_000)` sendirian tidak cukup — timer itu juga korban
 * event loop yang kelaparan (18 Sep: timeout 15 dtk baru menyala di detik ke-45), sedangkan abort dari watchdog
 * datang dari timer scheduler yang sudah menyerah lebih dulu. Keduanya dipakai bersama lewat AbortSignal.any.
 */
const buatRpcJaringan = (sig?: AbortSignal): PanggilRpc => async <T,>(method: string, params: unknown[]): Promise<T> => {
  const batas = AbortSignal.timeout(15_000);
  const r = await fetch(RPC, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nReq, method, params }),
    signal: sig ? AbortSignal.any([batas, sig]) : batas,
  });
  if (r.status === 429) throw new Error("429 (rate limit) — turunkan laju tick");
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) throw new Error(j.error.message ?? "rpc error");
  return j.result as T;
};

// KV dibaca & ditulis pada HANDLE DB YANG SAMA dengan baris rh_swap tick ini (bukan lewat getDb() global):
// itu yang membuat "kursor ditulis ke kunci/DB lain dari yang dibaca" tidak mungkin terjadi lagi, sekaligus
// membuat kolektor bisa diuji di atas SQLite in-memory.
const kvAmbil = (db: DatabaseType.Database, k: string): string | null =>
  ((db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null);
const kvTulis = (db: DatabaseType.Database, k: string, v: string): void => {
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, v);
};

/** Waktu blok tanpa satu permintaan per blok: jangkar (blok, ms) + 0,1 dtk/blok, disegarkan tiap jam. */
async function waktuBlok(db: DatabaseType.Database, panggil: PanggilRpc, blok: number, blokKini: number): Promise<number> {
  const mentah = kvAmbil(db, KV_JANGKAR);
  let jangkar = mentah ? (JSON.parse(mentah) as { blok: number; ms: number }) : null;
  if (!jangkar || Math.abs(blok - jangkar.blok) > 36_000 || Date.now() - jangkar.ms > 3600e3) {
    const b = await panggil<{ timestamp?: string } | null>("eth_getBlockByNumber", ["0x" + blokKini.toString(16), false]);
    if (b?.timestamp) { jangkar = { blok: blokKini, ms: parseInt(b.timestamp, 16) * 1000 }; kvTulis(db, KV_JANGKAR, JSON.stringify(jangkar)); }
  }
  return jangkar ? jangkar.ms + (blok - jangkar.blok) * DETIK_PER_BLOK * 1000 : Date.now();
}

interface Swap {
  blok: number; logIndex: number; tx: string; poolId: string; pengirim: string;
  amount0: bigint; amount1: bigint; sqrt: string; liq: string; feePpm: number;
}
interface Transfer { tx: string; token: string; dari: string; ke: string; nilai: bigint }

/** Decode event Swap V4: topics [sig, poolId, sender]; data = int128 a0, int128 a1, uint160 sqrt, uint128 L, int24 tick, uint24 fee. */
function decodeSwap(l: LogRpc): Swap | null {
  if (l.topics[0] !== T_SWAP_V4 || l.address.toLowerCase() !== PM) return null;
  const d = l.data;
  if (d.replace(/^0x/, "").length < 64 * 6) return null;
  return {
    blok: parseInt(l.blockNumber, 16), logIndex: parseInt(l.logIndex, 16), tx: l.transactionHash,
    poolId: (l.topics[1] ?? "").toLowerCase(), pengirim: alamatTopic(l.topics[2]),
    amount0: int256(word(d, 0)), amount1: int256(word(d, 1)),
    sqrt: uint(word(d, 2)).toString(), liq: uint(word(d, 3)).toString(), feePpm: Number(uint(word(d, 5))),
  };
}

/**
 * Pasangkan swap dengan kaki Transfer di tx yang SAMA untuk menemukan token, quote, arah, dan wallet ujung.
 * beli  = token KELUAR dari PoolManager (Transfer.from = PM) → wallet = Transfer.to
 * jual  = token MASUK ke PoolManager    (Transfer.to   = PM) → wallet = Transfer.from
 * Transfer ke/dari router diabaikan sebagai "wallet" hanya bila ujungnya PM juga (hop antara), sehingga alamat
 * yang tersisa adalah ujung manusia. Bila tidak jelas → wallet NULL (dicatat, tidak ditebak).
 */
function petakan(sw: Swap, trs: Transfer[]): { token: string | null; quote: string | null; arah: number | null; wallet: string | null; jumlahToken: string | null; jumlahQuote: string | null; usd: number | null } {
  const diTx = trs.filter((t) => t.tx === sw.tx);
  const kakiPm = diTx.filter((t) => t.dari === PM || t.ke === PM);
  const tokenKaki = kakiPm.filter((t) => !QUOTE[t.token]);
  const quoteKaki = kakiPm.filter((t) => QUOTE[t.token]);
  const tk = tokenKaki[0] ?? null, qk = quoteKaki[0] ?? null;
  if (!tk) return { token: null, quote: qk?.token ?? null, arah: null, wallet: null, jumlahToken: null, jumlahQuote: qk ? qk.nilai.toString() : null, usd: null };
  const beli = tk.dari === PM;
  // ujung: telusuri hop token berikutnya dalam tx yang sama (PM → router → wallet)
  let ujung = beli ? tk.ke : tk.dari;
  for (let hop = 0; hop < 3; hop++) {
    const lanjut = beli
      ? diTx.find((t) => t.token === tk.token && t.dari === ujung && t.ke !== PM)
      : diTx.find((t) => t.token === tk.token && t.ke === ujung && t.dari !== PM);
    if (!lanjut) break;
    ujung = beli ? lanjut.ke : lanjut.dari;
  }
  const q = qk ? QUOTE[qk.token] : null;
  const usd = q && q.jenis === "stable" ? Number(qk!.nilai) / 10 ** q.dec : null;
  return {
    token: tk.token, quote: qk?.token ?? null, arah: beli ? 1 : 0,
    wallet: ujung === PM || ujung === "" ? null : ujung,
    jumlahToken: tk.nilai.toString(), jumlahQuote: qk ? qk.nilai.toString() : null, usd,
  };
}

export interface OpsiRhSwap {
  /** RPC pengganti (uji). Baku: fetch ke RPC Robinhood. */
  rpc?: PanggilRpc;
  /** DB pengganti (uji, in-memory). Baku: DB produksi. */
  db?: DatabaseType.Database;
  /** Anggaran waktu satu tick saat mengejar. */
  anggaranMs?: number;
  /** Jeda antar tarikan kejar (uji memakai 0 supaya cepat). */
  jedaTarikanMs?: number;
  /** Sinyal batal dari watchdog scheduler — diteruskan ke setiap fetch dan diperiksa antar tarikan. */
  signal?: AbortSignal;
}

/** `pada` adalah PRIMARY KEY rh_swap_tick — beberapa tarikan dalam satu milidetik tidak boleh saling menimpa. */
let padaTerakhir = 0;
function catatTick(
  db: DatabaseType.Database,
  b: { awal: number; akhir: number; nLog: number; nSwap: number; nWallet: number; nReq: number; ms: number; tertinggal: number; gagal: string | null },
): void {
  const pada = Math.max(Date.now(), padaTerakhir + 1);
  padaTerakhir = pada;
  try {
    db.prepare(
      `INSERT OR REPLACE INTO rh_swap_tick (pada, blok_awal, blok_akhir, n_log, n_swap, n_wallet, n_req, ms, tertinggal, gagal)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).run(pada, b.awal, b.akhir, b.nLog, b.nSwap, b.nWallet, b.nReq, b.ms, b.tertinggal, b.gagal);
  } catch { /* DB belum siap — jangan menutupi jalur utama */ }
}

const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Satu tick job `rh-swap`. Normal: 2 permintaan (blockNumber + getLogs gabungan) = ±1 req/dtk pada interval 2 dtk.
 * Saat tertinggal: sampai TARIKAN_MAKS tarikan berjeda, dan SETIAP tarikan sukses menyimpan kursornya sendiri.
 */
export async function jalankanRhSwap(opsiAtauSignal: OpsiRhSwap | AbortSignal = {}): Promise<void> {
  // Scheduler memanggil tick sebagai fn(signal); alat & uji memanggil dengan objek opsi. Terima keduanya.
  const opsi: OpsiRhSwap = opsiAtauSignal instanceof AbortSignal ? { signal: opsiAtauSignal } : opsiAtauSignal;
  if (jalan >= JALAN_MAKS) {
    if (Date.now() - mulaiTerakhir < JALAN_BASI_MS) return;
    logger.warn(`rh-swap: ${jalan} tick tak pernah selesai sejak ${Math.round((Date.now() - mulaiTerakhir) / 1000)} dtk — pencacah direset (tick yatim)`);
    jalan = 0;
  }
  jalan++;
  mulaiTerakhir = Date.now();
  const sig = opsi.signal;
  // nReq dihitung DI SINI, bukan di dalam pemanggil jaringan: `n_req` di rh_swap_tick harus jujur untuk RPC
  // apa pun (termasuk RPC uji), dan baris "n_req 0" adalah gejala pertama bug mandek 17 Sep.
  const dasar = opsi.rpc ?? buatRpcJaringan(sig);
  const panggil: PanggilRpc = async <T,>(m: string, p: unknown[]): Promise<T> => { nReq++; return await dasar<T>(m, p); };
  const anggaranMs = opsi.anggaranMs ?? ANGGARAN_TICK_MS;
  const jedaTarikan = opsi.jedaTarikanMs ?? JEDA_TARIKAN_MS;
  const t0 = Date.now();
  nReq = 0;
  let db: DatabaseType.Database | null = null;
  try {
    db = opsi.db ?? getDb();
    // Backoff sesudah gagal jaringan: diam tanpa menyentuh kursor (kursor TIDAK pernah bergeser karena gagal).
    const backoffSampai = Number(kvAmbil(db, KV_BACKOFF) ?? 0);
    if (Date.now() < backoffSampai) return;   // pencacah `jalan` diturunkan di finally

    const top = parseInt(await panggil<string>("eth_blockNumber", []), 16);
    if (!Number.isFinite(top)) throw new Error("blockNumber tidak sah");
    let kursor = Number(kvAmbil(db, KV_KURSOR) ?? 0);
    if (!Number.isFinite(kursor) || kursor <= 0) kursor = Math.max(0, top - 20) - 1;

    // Tertinggal ekstrem: LOMPAT ke dekat ujung, SIMPAN kursor baru, catat lubangnya, lalu SUDAHI tick ini.
    // Tick berikutnya langsung menarik dari kursor baru. (Sebelum 18 Sep kursor tidak disimpan di sini → mandek.)
    if (top - kursor > LOMPAT_AMBANG) {
      const lompatDari = kursor + 1, kursorBaru = Math.max(0, top - BLOK_KEJAR);
      kvTulis(db, KV_KURSOR, String(kursorBaru));
      kvTulis(db, KV_GAGAL_BERUNTUN, "0");
      const tersimpan = Number(kvAmbil(db, KV_KURSOR) ?? -1);
      logger.warn(`rh-swap: tertinggal ${top - kursor} blok — LOMPAT kursor ke ${kursorBaru} (tersimpan ${tersimpan}), blok ${lompatDari}-${kursorBaru} tidak terekam`);
      catatTick(db, {
        awal: lompatDari, akhir: kursorBaru, nLog: 0, nSwap: 0, nWallet: 0, nReq, ms: Date.now() - t0,
        tertinggal: top - kursorBaru,
        gagal: `lompat kursor: blok ${lompatDari}-${kursorBaru} DILEWATI (${top - kursor} blok tertinggal > ${LOMPAT_AMBANG}); kursor disimpan = ${tersimpan}`,
      });
      return;   // pencacah `jalan` diturunkan di finally
    }

    for (let tarikan = 0; tarikan < TARIKAN_MAKS; tarikan++) {
      // Watchdog sudah menyerah pada tick ini → berhenti dengan rapi. Kursor yang sudah tersimpan tetap sah,
      // jadi tick berikutnya melanjutkan persis dari blok terakhir yang benar-benar ditulis (bukan mengulang).
      if (sig?.aborted) { logger.warn("rh-swap: tick di-abort watchdog — berhenti, kursor tersimpan dipakai tick berikutnya"); break; }
      const dari = kursor + 1;
      if (dari > top) break;
      // Rentang menyusut sesudah gagal beruntun (mis. respons terlalu besar / timeout), lalu pulih sendiri.
      const beruntun = Number(kvAmbil(db, KV_GAGAL_BERUNTUN) ?? 0);
      const rentang = Math.max(20, Math.round((top - kursor > KEJAR_AMBANG ? BLOK_KEJAR : BLOK_MAKS) / 2 ** Math.min(beruntun, 4)));
      const sampai = Math.min(top, dari + rentang - 1);
      if (sampai < dari) break;
      const tt = Date.now();

      // SATU permintaan untuk kedua topik (diukur: bekerja, 271 log / 20 blok)
      const logs = await panggil<LogRpc[]>("eth_getLogs", [{
        fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16), topics: [[T_SWAP_V4, T_TRANSFER]],
      }]);

      const swaps: Swap[] = [], trs: Transfer[] = [];
      for (const l of logs) {
        if (l.topics[0] === T_SWAP_V4) { const s = decodeSwap(l); if (s) swaps.push(s); }
        else if (l.topics[0] === T_TRANSFER && l.topics.length >= 3) {
          trs.push({ tx: l.transactionHash, token: l.address.toLowerCase(), dari: alamatTopic(l.topics[1]), ke: alamatTopic(l.topics[2]), nilai: uint(l.data.replace(/^0x/, "").slice(0, 64)) });
        }
      }

      const msDari = await waktuBlok(db, panggil, dari, top);
      // `diterima` (migrasi 068): waktu baris ini BENAR-BENAR diterima bot, berbeda dari `pada` yang diturunkan
      // dari nomor blok. Tanpa keduanya, "kawanan turun" tidak bisa dibedakan dari "kolektor tertinggal".
      const ins = db.prepare(
        `INSERT OR IGNORE INTO rh_swap (blok, log_index, tx, pada, diterima, pool_id, token, quote, arah, wallet, pengirim,
           jumlah_token, jumlah_quote, usd, sqrt, liq, fee_ppm)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      );
      const diterima = Date.now();
      let nWallet = 0;
      const dbT = db;
      // Baris + KURSOR dalam SATU transaksi: kalau baris commit, kemajuan kursor ikut commit — tidak bisa terpisah.
      dbT.transaction(() => {
        for (const s of swaps) {
          const p = petakan(s, trs);
          if (p.wallet) nWallet++;
          ins.run(s.blok, s.logIndex, s.tx, Math.round(msDari + (s.blok - dari) * DETIK_PER_BLOK * 1000), diterima,
            s.poolId, p.token, p.quote, p.arah, p.wallet, s.pengirim,
            p.jumlahToken, p.jumlahQuote, p.usd, s.sqrt, s.liq, s.feePpm);
        }
        kvTulis(dbT, KV_KURSOR, String(sampai));
        kvTulis(dbT, KV_GAGAL_BERUNTUN, "0");
      })();
      kursor = sampai;

      const ms = Date.now() - tt;
      catatTick(db, { awal: dari, akhir: sampai, nLog: logs.length, nSwap: swaps.length, nWallet, nReq, ms, tertinggal: top - sampai, gagal: null });
      kvTulis(db, KV_BEBAN, JSON.stringify({ pada: Date.now(), req: nReq, ms: Date.now() - t0, perDetik: nReq / Math.max((Date.now() - t0) / 1000, 1) }));
      logger.debug(`rh-swap: blok ${dari}-${sampai} (tertinggal ${top - sampai}), ${logs.length} log → ${swaps.length} swap, ${nWallet} berwallet, ${nReq} req / ${ms} ms`);

      if (top - kursor <= KEJAR_AMBANG) break;          // sudah menempel ujung: kembali ke 1 tarikan/tick
      if (Date.now() - t0 > anggaranMs) break;          // jangan menumpuk ke tick berikutnya
      if (jedaTarikan > 0) await tidur(jedaTarikan);    // RPC menghukum burst, bukan laju
    }

    if (Date.now() - Number(kvAmbil(db, KV_PANGKAS) ?? 0) > 3600e3) {
      const batas = Date.now() - SIMPAN_JAM * 3600e3;
      db.prepare("DELETE FROM rh_swap WHERE pada < ?").run(batas);
      db.prepare("DELETE FROM rh_swap_tick WHERE pada < ?").run(batas);
      kvTulis(db, KV_PANGKAS, String(Date.now()));
    }
  } catch (err) {
    const gagal = String(err).slice(0, 200);
    // 429 / `fetch failed` bukan alasan menggeser kursor: tarikan berikutnya mengulang rentang yang sama,
    // dengan rentang separuh dan jeda pendek yang menaik.
    if (db) {
      const beruntun = Number(kvAmbil(db, KV_GAGAL_BERUNTUN) ?? 0) + 1;
      kvTulis(db, KV_GAGAL_BERUNTUN, String(beruntun));
      kvTulis(db, KV_BACKOFF, String(Date.now() + Math.min(BACKOFF_DASAR_MS * 2 ** Math.min(beruntun - 1, 5), BACKOFF_MAKS_MS)));
      const kursorKini = Number(kvAmbil(db, KV_KURSOR) ?? 0);
      catatTick(db, { awal: kursorKini + 1, akhir: kursorKini, nLog: 0, nSwap: 0, nWallet: 0, nReq, ms: Date.now() - t0, tertinggal: -1, gagal });
    }
    logger.warn({ err: gagal }, "rh-swap gagal");
  } finally {
    jalan = Math.max(0, jalan - 1);
  }
}
