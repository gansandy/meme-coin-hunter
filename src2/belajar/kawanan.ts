// ============================================================================
// KAWANAN 7 HARI (jalur utama partner Astra §A, 17 Sep 2026) — varian paper "KW".
//
// HIPOTESIS. Riset ST (`docs/riset/hasil-stampede.md` §3.5) menemukan kerumunan pembeli MENDAHULUI harga
// (22–36 % pemicu mencapai +50 % dalam 60 mnt vs 9–14 % pada momen acak, jeda median 4–10 mnt) — tetapi pada
// sampel 120 wallet `rh_tape`, sehingga ROT-5 hanya memicu SATU kali dalam 6,5 hari. Rotasi BELUM terbukti.
// Yang kurang adalah CAKUPAN, dan cakupan itu sekarang ada: `rh_swap` (migrasi 066) merekam SELURUH swap V4
// chain Robinhood. Modul ini menjalankan uji PROSPEKTIF 7 hari di atas feed itu.
//
// TIGA LENGAN — DIPISAH, tidak dianggap identik (kritik Astra §2: "kawanan(B,t)" lama mencampur dua hal):
//   1. BUY      = jumlah pembeli UNIK menuju token B dalam jendela.
//   2. ROT-node = pembeli B yang menjual token LAIN ≤ rotasiMenit sebelum membelinya (rotasi perilaku per wallet).
//   3. ROT-edge = wallet BERBEDA yang pindah dari sumber A yang SAMA ke B (sisi A→B yang sama).
// ROT-* adalah ROTASI PERILAKU. Tanpa pelacakan saldo, ini TIDAK membuktikan dolar hasil jual A membiayai B.
//
// KEJUJURAN PENGUKURAN yang dikunci di sini:
//   • Jendela dihitung MUNDUR dari sekarang — anggota yang datang SESUDAH entry tidak pernah ikut dihitung
//     (kebocoran look-ahead yang paling mudah terjadi pada uji kerumunan).
//   • Dedup raw log → LOGICAL TRADE: satu rute multi-hop/multicall = SATU beli (DISTINCT tx+wallet+token+arah).
//   • Filter tambahan (peringkat 1, umur ≤ 24 j, anti-pump, konfirmasi 2 bacaan) disimpan sebagai KOLOM
//     TERPISAH di `kawanan_peluang`. Gabungan filter yang menghasilkan nol trade TIDAK boleh dibaca sebagai
//     "mekanismenya kalah".
//   • SETIAP peluang dicatat, lolos maupun gagal, beserta alasannya. `unknown` (swap tanpa wallet) dicatat
//     sebagai persentase, bukan didiamkan — missing-data bukan gagal.
//   • Momentum SEBELUM sinyal, umur, likuiditas, dan jam dicatat pada tiap baris supaya pembanding setara
//     bisa dibentuk belakangan (pra-registrasi: docs/riset/RANCANGAN-KAWANAN7.md).
//
// PAPER SAJA. Kode varian KW* TIDAK dimasukkan `pt.varianGerbang`, jadi tidak pernah bisa naik live otomatis.
// Exit dibekukan SEBELUM hasil dilihat: X1 = TP +40 % jual 50 % + trailing 25 % sisa, SL −25 %, time stop 60 mnt.
// X2 (lengan exit sekunder) = TP +100 % jual 100 %, SL −25 %, time stop 30 mnt, dibuka pada entry yang SAMA
// (harga kembar) supaya dua kebijakan exit dibandingkan pada entry identik — bukan pada trade yang berbeda.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress, listOpenPositions, upsertToken, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { batalkanEntry, catatPercobaan, daftarSumber, daftarkanPosisi, denyutSumber, mintaEntry } from "../dagang/rekeningPaper.js";
import type { TradePlan } from "../dagang/strategi.js";
import { deteksiSupport, zonaAktif, PELENGKAP, type BarHarga, type TxTapeSup } from "../keputusan/support.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { bacaIntelHood } from "./hoodIntel.js";
import { statVarianDuaBiaya } from "./rekonPaper.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const CHAIN = "robinhood";
export type Lengan = "BUY" | "ROT-node" | "ROT-edge" | "BUY+SUP";
/** Lengan yang dinilai SEKETIKA dari feed. BUY+SUP tidak di sini: ia menunggu zona support (lihat §8). */
export const LENGAN: Lengan[] = ["BUY", "ROT-node", "ROT-edge"];
const HURUF: Record<Lengan, string> = { "BUY": "B", "ROT-node": "N", "ROT-edge": "E", "BUY+SUP": "S" };
/** Kode varian paper per lengan × exit. X1 tanpa akhiran, X2 berakhiran "2". */
export const kodeVarian = (lengan: Lengan, exit: "X1" | "X2"): string => `KW${HURUF[lengan]}${exit === "X2" ? "2" : ""}`;
export const KODE_KW = [...LENGAN.flatMap((l) => [kodeVarian(l, "X1"), kodeVarian(l, "X2")]), kodeVarian("BUY+SUP", "X1")];

/** Sumber sinyal KW untuk `eligible_from` (rekening paper $40): seluruh tape swap V4 chain Robinhood. */
export const SUMBER_KW = "kawanan:rh_swap";
/** Exit yang DIHARAPKAN per lengan — dasar ledger percobaan (peluang × lengan × exit). */
const exitDiharapkan = (lengan: Lengan): Array<"X1" | "X2"> =>
  lengan === "BUY+SUP" || !getConfig().kawanan.x2.aktif ? ["X1"] : ["X1", "X2"];

/**
 * Lookback fitur TERPANJANG KW: jendela kerumunan, jendela rotasi, jendela momentum, dan bar support BUY+SUP.
 * `eligible_from` = awal pengamatan + angka ini (Astra §1: jam nol statistik bukan waktu proses start).
 */
export function lookbackKw(): number {
  const c = getConfig().kawanan;
  return Math.max(c.jendelaMenit, c.rotasiMenit, c.momentumMenit, c.sup.barJam * 60) * 60_000;
}

/** Satu baris percobaan per (peluang, lengan, exit) yang TIDAK lolos saringan — penyebut tidak boleh hilang. */
function catatTolakKw(b: BarisPeluang, idPeluang: number, tok: TokenRow | undefined): void {
  for (const x of exitDiharapkan(b.lengan)) {
    catatPercobaan({
      varian: "KW", lengan: b.lengan, exit: x, sumber: SUMBER_KW, chain: CHAIN, ca: b.token,
      symbol: tok?.symbol ?? null, aturanUsd: getConfig().kawanan.ukuranUsd, pada: b.pada,
      peluangRef: `kawanan_peluang:${idPeluang}`,
      quote: { harga: b.harga, pada: tok?.last_updated_at ?? null, latensiMs: b.latensiMs },
    }, "rejected", b.alasan ?? "tidak lolos saringan");
  }
}

/** Alamat INFRASTRUKTUR, bukan token/trader (pelajaran retro-kawanan: PoolManager muncul di semua token). */
const INFRA = new Set([
  "0x8366a39cc670b4001a1121b8f6a443a643e40951", // Uniswap V4 PoolManager (Robinhood)
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73", // WETH
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168", // USDG
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
]);
export const infra = (a: string): boolean => INFRA.has(a) || a.startsWith("0x00000000") || a.endsWith("dead");

const usdFmt = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`;
const wib = (ts: number): string => new Date(ts).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
const med = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const kuantil = (v: number[], q: number): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; };

// ───────────────────────────── 1. Logical trade ─────────────────────────────

export interface Perdagangan {
  tx: string; wallet: string; token: string; arah: number; pada: number; usd: number | null;
  /** harga mentah = jumlah_quote / jumlah_token (satuan mentah). Rasio antar waktu BEBAS desimal. */
  hargaMentah: number | null; quote: string | null;
  /** topics[2] event Swap = router/pemanggil. Disimpan karena dompet kontrak Fomo bisa muncul di sisi ini. */
  pengirim: string | null;
  blok: number | null;
  diterima: number | null;
  /** handle pemilik bila alamatnya ada di `fomo_wallet` (dompet KONTRAK per pengguna), kalau tidak null. */
  handle: string | null;
  /** dari sisi mana handle cocok: kaki Transfer atau pengirim. */
  cocok: "wallet" | "pengirim" | null;
}

/**
 * Peta alamat EVM → handle dari `fomo_wallet`. Alamat Fomo adalah dompet KONTRAK per pengguna, jadi alamat
 * kontrak itulah yang diperlakukan sebagai pemilik ekonomi — bukan pembayar gas dan bukan router.
 */
export function petaHandleFomo(db = getDb()): Map<string, string> {
  const out = new Map<string, string>();
  try {
    for (const r of db.prepare("SELECT handle, lower(wallet) w FROM fomo_wallet WHERE wallet LIKE '0x%'").all() as Array<{ handle: string; w: string }>) {
      if (r.w && r.handle && !out.has(r.w)) out.set(r.w, r.handle);
    }
  } catch { /* tabel belum ada */ }
  return out;
}

/**
 * DEDUP raw log → logical trade. Kunci raw log adalah (chain, txHash, logIndex); di tabel satu-chain ini
 * PRIMARY KEY (blok, log_index) setara. Satu rute multi-hop / multicall menghasilkan BEBERAPA log Swap untuk
 * satu keputusan manusia, jadi logical trade = DISTINCT (tx, wallet, token, arah) dan waktunya = log PERTAMA.
 */
export function bacaPerdagangan(sejak: number, sampai: number, db = getDb(), handles?: Map<string, string>): Perdagangan[] {
  const rows = db.prepare(
    `SELECT tx, wallet, token, arah, MIN(pada) pada, SUM(usd) usd, quote,
            MIN(jumlah_quote) jq, MIN(jumlah_token) jt, MIN(pengirim) pengirim, MIN(blok) blok, MIN(diterima) diterima
       FROM rh_swap
      WHERE pada > ? AND pada <= ? AND wallet IS NOT NULL AND token IS NOT NULL AND arah IS NOT NULL
      GROUP BY tx, wallet, token, arah`,
  ).all(sejak, sampai) as Array<{ tx: string; wallet: string; token: string; arah: number; pada: number; usd: number | null; quote: string | null; jq: string | null; jt: string | null; pengirim: string | null; blok: number | null; diterima: number | null }>;
  const out: Perdagangan[] = [];
  for (const r of rows) {
    const w = r.wallet.toLowerCase(), t = r.token.toLowerCase();
    if (infra(w) || infra(t)) continue;
    const jq = r.jq ? Number(r.jq) : 0, jt = r.jt ? Number(r.jt) : 0;
    const p = r.pengirim ? r.pengirim.toLowerCase() : null;
    const hW = handles?.get(w) ?? null;
    const hP = hW ? null : (p ? handles?.get(p) ?? null : null);
    out.push({
      tx: r.tx, wallet: w, token: t, arah: r.arah, pada: r.pada, usd: r.usd,
      hargaMentah: jq > 0 && jt > 0 ? jq / jt : null, quote: r.quote,
      pengirim: p, blok: r.blok, diterima: r.diterima,
      handle: hW ?? hP, cocok: hW ? "wallet" : hP ? "pengirim" : null,
    });
  }
  return out.sort((a, b) => a.pada - b.pada);
}

// ───────────────────────────── 2. Tiga lengan ─────────────────────────────

export interface HitungLengan {
  token: string;
  buy: Set<string>;
  rotNode: Set<string>;
  /** sumber A terbaik (wallet terbanyak pindah A→B) */
  rotEdge: { sumber: string | null; wallets: Set<string> };
  nSwap: number;
}

/**
 * Hitung ketiga lengan untuk SEMUA token tujuan, dari jendela yang dihitung MUNDUR dari `kini`.
 * @param beli   logical trade beli dalam [kini − jendelaMs, kini]
 * @param jual   logical trade jual dalam [kini − jendelaMs − rotasiMs, kini] (butuh ekor lebih panjang)
 */
export function hitungLengan(beli: Perdagangan[], jual: Perdagangan[], rotasiMs: number): Map<string, HitungLengan> {
  const per = new Map<string, HitungLengan>();
  // jual per wallet, urut waktu — untuk mencari "menjual token lain ≤ rotasiMs SEBELUM membeli B"
  const jualPerWallet = new Map<string, Perdagangan[]>();
  for (const j of jual) {
    if (!jualPerWallet.has(j.wallet)) jualPerWallet.set(j.wallet, []);
    jualPerWallet.get(j.wallet)!.push(j);
  }
  // edge A→B: token sumber → wallet
  const edge = new Map<string, Map<string, Set<string>>>();
  for (const b of beli) {
    let h = per.get(b.token);
    if (!h) { h = { token: b.token, buy: new Set(), rotNode: new Set(), rotEdge: { sumber: null, wallets: new Set() }, nSwap: 0 }; per.set(b.token, h); }
    h.nSwap++;
    h.buy.add(b.wallet);
    const sebelum = (jualPerWallet.get(b.wallet) ?? []).filter((j) => j.token !== b.token && j.pada <= b.pada && j.pada >= b.pada - rotasiMs);
    if (sebelum.length) {
      h.rotNode.add(b.wallet);
      for (const j of sebelum) {
        if (!edge.has(b.token)) edge.set(b.token, new Map());
        const m = edge.get(b.token)!;
        if (!m.has(j.token)) m.set(j.token, new Set());
        m.get(j.token)!.add(b.wallet);
      }
    }
  }
  for (const [tokenB, m] of edge) {
    const h = per.get(tokenB);
    if (!h) continue;
    let terbaik: { sumber: string; wallets: Set<string> } | null = null;
    for (const [a, w] of m) if (!terbaik || w.size > terbaik.wallets.size) terbaik = { sumber: a, wallets: w };
    if (terbaik) h.rotEdge = terbaik;
  }
  return per;
}

export const nilaiLengan = (h: HitungLengan, l: Lengan): number =>
  l === "BUY" ? h.buy.size : l === "ROT-node" ? h.rotNode.size : h.rotEdge.wallets.size;
export const walletLengan = (h: HitungLengan, l: Lengan): string[] =>
  [...(l === "BUY" ? h.buy : l === "ROT-node" ? h.rotNode : h.rotEdge.wallets)];

// ───────────────────────────── 3. Semesta launchpad ─────────────────────────────

export interface Semesta { ya: boolean; umurMenit: number | null; alasan: string; launchpad: string | null }

/**
 * SEMESTA LAUNCHPAD — DIBEKUKAN 17 Sep 2026, ditulis sebelum hasil dilihat:
 *   token T masuk semesta bila T diperdagangkan di PoolManager V4 chain Robinhood (semua baris `rh_swap`)
 *   DAN ( launchpad T dikenal lewat intel HOOD  ATAU  umur pool T ≤ umurMaksJam ).
 * Umur diambil dari `tokens.pair_created_at` bila ada; kalau tidak, dari swap PERTAMA yang pernah kita lihat
 * di `rh_swap`. Bila swap pertama itu jatuh pada tepi retensi data (72 jam), umur DISENSOR → `null`
 * (tidak diketahui), BUKAN "tua" dan bukan "muda". Token quote/infrastruktur selalu di luar semesta.
 */
export function semesta(token: string, kini: number, umurMaksJam: number, db = getDb()): Semesta {
  if (infra(token)) return { ya: false, umurMenit: null, alasan: "alamat infrastruktur/quote", launchpad: null };
  const intel = bacaIntelHood(token);
  const launchpad = intel?.launchpad ?? null;
  const t = getTokenByAddress(CHAIN, token);
  let lahir: number | null = t?.pair_created_at ?? null;
  let disensor = false;
  if (!lahir) {
    const r = db.prepare("SELECT MIN(pada) m FROM rh_swap WHERE token = ?").get(token) as { m: number | null };
    const tepi = db.prepare("SELECT MIN(pada) m FROM rh_swap").get() as { m: number | null };
    if (r.m) {
      lahir = r.m;
      // swap pertama kita ≈ awal retensi → token sudah ada sebelum data ini: umur tidak diketahui.
      if (tepi.m !== null && r.m - tepi.m < 5 * 60_000) disensor = true;
    }
  }
  const umurMenit = lahir && !disensor ? (kini - lahir) / 60_000 : null;
  if (launchpad) return { ya: true, umurMenit, alasan: `launchpad ${launchpad}`, launchpad };
  if (umurMenit !== null && umurMenit <= umurMaksJam * 60) return { ya: true, umurMenit, alasan: `pool umur ${Math.round(umurMenit)} mnt ≤ ${umurMaksJam} j`, launchpad: null };
  return { ya: false, umurMenit, alasan: disensor ? "umur tersensor retensi & launchpad tak dikenal" : `umur ${umurMenit === null ? "?" : Math.round(umurMenit) + " mnt"} > ${umurMaksJam} j & launchpad tak dikenal`, launchpad: null };
}

// ───────────────────────────── 4. Momentum sebelum sinyal ─────────────────────────────

/**
 * Momentum SEBELUM sinyal (%), dari harga mentah pool (jumlah_quote / jumlah_token). Rasio antar waktu bebas
 * desimal, jadi tidak perlu tahu desimal token. NULL bila salah satu sisi jendela kosong — `null` berarti
 * TIDAK DIKETAHUI dan tidak boleh diganti 0.
 */
export function momentumPct(trades: Perdagangan[], kini: number, menit: number): number | null {
  const q = trades.filter((t) => t.hargaMentah !== null);
  if (!q.length) return null;
  const quoteDominan = [...q.reduce((m, t) => m.set(t.quote ?? "", (m.get(t.quote ?? "") ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  const s = q.filter((t) => (t.quote ?? "") === quoteDominan);
  const akhir = med(s.filter((t) => t.pada >= kini - 2 * 60_000).map((t) => t.hargaMentah!));
  const awal = med(s.filter((t) => t.pada >= kini - (menit + 2) * 60_000 && t.pada <= kini - menit * 60_000).map((t) => t.hargaMentah!));
  if (akhir === null || awal === null || awal <= 0) return null;
  return (akhir / awal - 1) * 100;
}

// ───────────────────────────── 5. Tick ─────────────────────────────

interface BarisPeluang {
  pada: number; lengan: Lengan; token: string; poolId: string | null; sumberA: string | null;
  n: number; nBuy: number; nRotNode: number; nRotEdge: number; wallets: string[]; nSwap: number;
  umurMenit: number | null; likuiditas: number | null; harga: number | null; momPct: number | null;
  unknownPct: number | null; lagP50: number | null; lagP95: number | null;
  fRank1: boolean; fUmur: boolean; fAntipump: boolean; fKonfirmasi: boolean;
  lolos: boolean; alasan: string; latensiMs: number | null;
  pasanganId?: number | null; tungguMs?: number | null; supSkor?: number | null; supKomponen?: string[] | null;
}

function simpanPeluang(b: BarisPeluang, db = getDb()): number {
  const r = db.prepare(
    `INSERT INTO kawanan_peluang (pada, lengan, token, pool_id, sumber_a, n, n_buy, n_rot_node, n_rot_edge,
       wallets, swap_jendela, umur_menit, likuiditas, harga, mom_pct, unknown_pct, lag_p50, lag_p95,
       f_rank1, f_umur, f_antipump, f_konfirmasi, lolos, alasan, latensi_ms,
       pasangan_id, tunggu_ms, sup_skor, sup_komponen)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(b.pada, b.lengan, b.token, b.poolId, b.sumberA, b.n, b.nBuy, b.nRotNode, b.nRotEdge,
    JSON.stringify(b.wallets.slice(0, 40)), b.nSwap, b.umurMenit, b.likuiditas, b.harga, b.momPct, b.unknownPct,
    b.lagP50, b.lagP95, b.fRank1 ? 1 : 0, b.fUmur ? 1 : 0, b.fAntipump ? 1 : 0, b.fKonfirmasi ? 1 : 0,
    b.lolos ? 1 : 0, b.alasan, b.latensiMs,
    b.pasanganId ?? null, b.tungguMs ?? null, b.supSkor ?? null, b.supKomponen ? JSON.stringify(b.supKomponen) : null);
  return Number(r.lastInsertRowid);
}

export async function kawananTick(): Promise<void> {
  const cfg = getConfig().kawanan;
  if (!cfg.aktif) return;
  tandaiMulai();
  const db = getDb();
  const kini = Date.now();
  const jendelaMs = cfg.jendelaMenit * 60_000;
  const rotasiMs = cfg.rotasiMenit * 60_000;

  // Jam nol statistik (Astra §1): sinyal sebelum lookback fitur TERPANJANG lengkap = `eksplorasi`, bukan bagian
  // evaluasi utama. Outage umpan menunda `eligible_from`; tidak pernah di-reset diam-diam.
  daftarSumber(SUMBER_KW, lookbackKw(), `kawanan: jendela ${cfg.jendelaMenit} mnt, rotasi ${cfg.rotasiMenit} mnt, bar support ${cfg.sup.barJam} j`, kini);

  // Kolektor sehat? Data basi → JANGAN menilai apa pun (kawanan turun ≠ kolektor tertinggal).
  // DUA kueri, bukan satu (18 Sep 2026). Optimasi MAX() SQLite hanya berlaku untuk kueri dengan SATU agregat:
  // "SELECT MAX(pada), MAX(diterima)" jatuh ke SCAN rh_swap — 5.304 ms tiap tick 30 dtk, yaitu 5 detik event
  // loop MATI (better-sqlite3 sinkron) yang ikut membekukan kolektor rh-swap. Dipisah: 0 ms + 0 ms, masing-masing
  // lewat idx_rh_swap_pada / idx_rh_swap_diterima (migrasi 090).
  const feed = {
    p: (db.prepare("SELECT MAX(pada) p FROM rh_swap").get() as { p: number | null }).p,
    d: (db.prepare("SELECT MAX(diterima) d FROM rh_swap").get() as { d: number | null }).d,
  };
  if (!feed.p || kini - feed.p > cfg.feedBasiDetik * 1000) {
    if (kini - Number(kvGet("kawanan_peringatan_feed") ?? 0) > 3600e3) {
      kvSet("kawanan_peringatan_feed", String(kini));
      logger.warn(`kawanan: feed rh_swap basi (${feed.p ? Math.round((kini - feed.p) / 1000) : "?"} dtk) — tick dilewati`);
    }
    return;   // denyut sengaja TIDAK diperbarui: jeda ini yang nanti tercatat sebagai outage
  }
  denyutSumber(SUMBER_KW, kini);

  const handles = petaHandleFomo(db);
  const semua = bacaPerdagangan(kini - jendelaMs - rotasiMs, kini, db, handles);
  const beli = semua.filter((t) => t.arah === 1 && t.pada > kini - jendelaMs);
  const jual = semua.filter((t) => t.arah === 0);
  if (!beli.length) return;

  // wallet infrastruktur/MM: terlalu banyak swap dalam 1 jam → dihitung terpisah, tidak masuk kawanan.
  // INDEXED BY (18 Sep 2026): tanpa petunjuk ini SQLite memilih idx_rh_swap_wallet_pada karena GROUP BY wallet
  // jadi tidak perlu diurutkan — tetapi itu berarti MEMINDAI SELURUH indeks wallet (2 juta entri): 4.604 ms tiap
  // tick. Dengan idx_rh_swap_pada_wallet (migrasi 090) yang dibaca hanya baris satu jam terakhir: 71 ms (65x).
  // Fallback tanpa petunjuk dipertahankan supaya DB uji/DB lama yang belum punya indeks itu tetap jalan.
  const sqlSibuk = (petunjuk: string): string =>
    `SELECT wallet FROM rh_swap ${petunjuk} WHERE wallet IS NOT NULL AND pada > ? GROUP BY wallet HAVING count(*) >= ?`;
  const barisSibuk = ((): Array<{ wallet: string }> => {
    try { return db.prepare(sqlSibuk("INDEXED BY idx_rh_swap_pada_wallet")).all(kini - 3600e3, cfg.walletSibukMinSwapJam) as Array<{ wallet: string }>; }
    catch { return db.prepare(sqlSibuk("")).all(kini - 3600e3, cfg.walletSibukMinSwapJam) as Array<{ wallet: string }>; }
  })();
  const sibuk = new Set(barisSibuk.map((r) => r.wallet.toLowerCase()));
  const beliBersih = beli.filter((t) => !sibuk.has(t.wallet));
  const per = hitungLengan(beliBersih, jual.filter((t) => !sibuk.has(t.wallet)), rotasiMs);

  // kesehatan jendela: % swap tanpa wallet + latensi kolektor
  const kes = db.prepare(
    `SELECT count(*) n, sum(wallet IS NULL) kosong FROM rh_swap WHERE pada > ?`,
  ).get(kini - jendelaMs) as { n: number; kosong: number };
  const unknownPct = kes.n ? (kes.kosong / kes.n) * 100 : null;
  const lags = (db.prepare(
    `SELECT diterima - pada d FROM rh_swap WHERE diterima IS NOT NULL AND pada > ?`,
  ).all(kini - jendelaMs) as Array<{ d: number }>).map((r) => r.d);
  const lagP50 = kuantil(lags, 0.5), lagP95 = kuantil(lags, 0.95);

  // peringkat 1 = token dengan pembeli unik terbanyak pada tick ini (filter TERPISAH, bukan gerbang)
  const urutBuy = [...per.values()].sort((a, b) => b.buy.size - a.buy.size);
  const rank1 = urutBuy[0]?.token ?? null;

  let nKartu = Number(kvGet(`kawanan_kartu_${new Date(kini).toISOString().slice(0, 13)}`) ?? 0);
  const terbuka = listOpenPositions();
  const bukaPer = new Map<string, number>();
  for (const p of terbuka) { const v = kvGet(`varian_posisi_${p.id}`) ?? ""; if (KODE_KW.includes(v)) bukaPer.set(v, (bukaPer.get(v) ?? 0) + 1); }

  for (const h of per.values()) {
    // Chain Robinhood menghasilkan ribuan token per jendela; jangan menjalankan query semesta/momentum untuk
    // token yang tidak satu lengan pun mencapai N (tick 30 dtk harus tetap murah).
    if (Math.max(h.buy.size, h.rotNode.size, h.rotEdge.wallets.size) < cfg.n) continue;
    const sem = semesta(h.token, kini, cfg.umurMaksJam, db);
    const tradesToken = semua.filter((t) => t.token === h.token);
    const momPct = momentumPct(tradesToken, kini, cfg.momentumMenit);
    const tok = getTokenByAddress(CHAIN, h.token);
    const pemicuTerakhir = Math.max(...beliBersih.filter((t) => t.token === h.token).map((t) => t.pada));
    let idBuy: number | null = null, buyLolos = false;

    for (const lengan of LENGAN) {
      const n = nilaiLengan(h, lengan);
      if (n < cfg.n) continue;                                    // di bawah N: bukan peluang, tidak dicatat
      const kunciBacaan = `kawanan_bacaan_${lengan}_${h.token}`;
      const bacaanLalu = Number(kvGet(kunciBacaan) ?? 0);
      kvSet(kunciBacaan, String(kini));
      const fKonfirmasi = kini - bacaanLalu <= cfg.intervalDetik * 1000 * 2.5;
      const fRank1 = h.token === rank1;
      const fUmur = sem.umurMenit !== null && sem.umurMenit <= cfg.umurMaksJam * 60;
      const fAntipump = momPct === null ? false : momPct <= cfg.antiPumpPct;

      const gagal: string[] = [];
      if (!sem.ya) gagal.push(`di luar semesta (${sem.alasan})`);
      if (!cfg.lengan.includes(lengan)) gagal.push("lengan dimatikan config");
      if (!fRank1) gagal.push("bukan peringkat 1 tick ini");
      if (!fUmur) gagal.push(sem.umurMenit === null ? "umur tidak diketahui" : `umur ${Math.round(sem.umurMenit)} mnt > ${cfg.umurMaksJam} j`);
      if (!fAntipump) gagal.push(momPct === null ? "momentum tidak terbaca" : `sudah +${momPct.toFixed(0)} %/${cfg.momentumMenit} mnt > +${cfg.antiPumpPct} %`);
      if (!fKonfirmasi) gagal.push("baru 1 bacaan (butuh 2)");
      const jedaKunci = `kawanan_jeda_${lengan}_${h.token}`;
      if (kini - Number(kvGet(jedaKunci) ?? 0) < cfg.jedaUlangMenit * 60_000) gagal.push("token ini baru dinilai (jeda ulang)");

      const baris: BarisPeluang = {
        pada: kini, lengan, token: h.token, poolId: null, sumberA: lengan === "ROT-edge" ? h.rotEdge.sumber : null,
        n, nBuy: h.buy.size, nRotNode: h.rotNode.size, nRotEdge: h.rotEdge.wallets.size,
        wallets: walletLengan(h, lengan), nSwap: h.nSwap,
        umurMenit: sem.umurMenit, likuiditas: tok?.liquidity_usd ?? null, harga: tok?.price_usd ?? null,
        momPct, unknownPct, lagP50, lagP95,
        fRank1, fUmur, fAntipump, fKonfirmasi, lolos: gagal.length === 0,
        alasan: gagal.length ? gagal.join("; ") : `lolos semua filter (${sem.alasan})`,
        latensiMs: Number.isFinite(pemicuTerakhir) ? kini - pemicuTerakhir : null,
      };
      const idPeluang = simpanPeluang(baris, db);
      if (lengan === "BUY") { idBuy = idPeluang; buyLolos = baris.lolos; }
      // Ledger percobaan (Astra): satu baris per peluang × lengan × exit yang DIHARAPKAN, di-dedup per
      // TOKEN-EPISODE supaya evaluasi tick berulang tidak dihitung sebagai token baru.
      if (!baris.lolos) { catatTolakKw(baris, idPeluang, tok); continue; }

      kvSet(jedaKunci, String(kini));
      if (nKartu >= cfg.maksKartuPerJam) {
        logger.info(`kawanan: kartu dibatasi (${nKartu}/jam) — peluang ${idPeluang} tetap tercatat`);
        catatTolakKw({ ...baris, alasan: `kartu dibatasi ${cfg.maksKartuPerJam}/jam` }, idPeluang, tok);
        continue;
      }
      try {
        await bukaDanKartu(baris, idPeluang, bukaPer, db);
        nKartu++;
        kvSet(`kawanan_kartu_${new Date(kini).toISOString().slice(0, 13)}`, String(nKartu));
      } catch (err) {
        logger.warn({ err: String(err).slice(0, 200) }, "kawanan: gagal membuka posisi/kartu");
      }
    }

    // Lengan ke-4: sinyal BUY yang sama, tetapi entry menunggu zona support valid (TTL cfg.sup.ttlMenit).
    if (buyLolos && idBuy !== null && cfg.lengan.includes("BUY+SUP")) {
      const k = `kawanan_sup_${h.token}`;
      if (!kvGet(k)) {
        kvSetJson(k, {
          token: h.token, pemicu: kini, kadaluarsa: kini + cfg.sup.ttlMenit * 60_000, pasangan: idBuy,
          n: h.buy.size, nBuy: h.buy.size, nRotNode: h.rotNode.size, nRotEdge: h.rotEdge.wallets.size,
          wallets: [...h.buy].slice(0, 40), umurMenit: sem.umurMenit, momPct, unknownPct,
          bacaan: 0, lowSejak: null as number | null,
        });
        logger.info(`kawanan BUY+SUP: $${tok?.symbol ?? h.token.slice(0, 8)} menunggu zona support (TTL ${cfg.sup.ttlMenit} mnt)`);
      }
    }
  }

  await prosesTungguSupport(kini, bukaPer, { unknownPct, lagP50, lagP95 }, db);
  await catatTerpantau(semua, per, kini, db);
}

// ───────────── 7b. Wallet terpantau (Elit Global) di tape rh_swap — PENGAMATAN + kartu ─────────────

/**
 * Tandai logical trade yang alamatnya ada di `fomo_wallet` (dompet KONTRAK per pengguna = pemilik ekonomi),
 * simpan ke `wallet_terpantau_trade`, dan kirim kartu 👑 ELIT GLOBAL saat anggota MEMBELI token muda.
 * Riset KE: 6 dari 8 handle Elit Global nol baris di semua sumber lama — cakupan inilah yang selama ini hilang.
 * Ini TIDAK mengubah lengan uji yang sudah dibekukan; ia tidak pernah membuka posisi.
 */
async function catatTerpantau(trades: Perdagangan[], per: Map<string, HitungLengan>, kini: number, db = getDb()): Promise<void> {
  const cfg = getConfig().kawanan;
  const dengan = trades.filter((t) => t.handle !== null);
  if (!dengan.length) return;
  const ins = (() => {
    try {
      return db.prepare(
        `INSERT OR IGNORE INTO wallet_terpantau_trade (handle, wallet, cocok, chain, token, arah, usd, blok, tx, pada, diterima, umur_menit, pembeli8)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      );
    } catch { return null; }  // migrasi 069 belum jalan
  })();
  if (!ins) return;

  for (const t of dengan) {
    const sem = semesta(t.token, kini, cfg.umurMaksJam, db);
    const pembeli8 = per.get(t.token)?.buy.size ?? null;
    const baru = ins.run(t.handle, t.cocok === "pengirim" ? (t.pengirim ?? t.wallet) : t.wallet, t.cocok ?? "wallet",
      CHAIN, t.token, t.arah, t.usd, t.blok, t.tx, t.pada, t.diterima, sem.umurMenit, pembeli8).changes > 0;
    if (!baru || t.arah !== 1) continue;
    // Kartu hanya untuk BELI token umur ≤ 24 jam, maksimum 1 kartu per token per jam.
    if (sem.umurMenit === null || sem.umurMenit > cfg.umurMaksJam * 60) continue;
    const kunci = `kawanan_elit_${t.token}`;
    if (kini - Number(kvGet(kunci) ?? 0) < 3600e3) continue;
    kvSet(kunci, String(kini));
    const tok = await tokenRow(t.token);
    const teks = [
      `👑 ELIT GLOBAL beli — @${t.handle} · $${tok?.symbol ?? "?"} (robinhood)`,
      `Ukuran ${t.usd === null ? "? (quote bukan stabil)" : usdFmt(t.usd)} · umur token ${Math.round(sem.umurMenit)} mnt · likuiditas ${usdFmt(tok?.liquidity_usd)}`,
      `Pembeli unik ${cfg.jendelaMenit} mnt terakhir: ${pembeli8 ?? "?"}`,
      `Cocok lewat ${t.cocok === "pengirim" ? "pengirim (topics[2])" : "kaki Transfer"} — alamat Fomo = dompet KONTRAK per pengguna.`,
      `⚠️ Pengamatan dari tape chain, bukan posisi dan bukan ajakan beli.`,
      `\`${t.token}\``,
      `https://gmgn.ai/robinhood/token/${REF_GMGN}_${t.token}`,
    ].join("\n");
    logger.info(teks); notify(teks); notifySinyal(teks);
  }
}

// ───────────────────────── 8. Lengan BUY+SUP: menunggu zona support ─────────────────────────

interface Tunggu {
  token: string; pemicu: number; kadaluarsa: number; pasangan: number; n: number;
  nBuy: number; nRotNode: number; nRotEdge: number; wallets: string[];
  umurMenit: number | null; momPct: number | null; unknownPct: number | null;
  bacaan: number; lowSejak: number | null;
}

/** Bar 1 menit + tape dari `rh_swap` untuk satu token (harga MENTAH: rasio bebas desimal). */
export function barDanTape(token: string, sejak: number, sampai: number, db = getDb()): { bar: BarHarga[]; tape: TxTapeSup[] } {
  const t = bacaPerdagangan(sejak, sampai, db).filter((x) => x.token === token);
  const perMenit = new Map<number, number[]>();
  for (const x of t) {
    if (x.hargaMentah === null) continue;
    const m = Math.floor(x.pada / 60_000) * 60_000;
    if (!perMenit.has(m)) perMenit.set(m, []);
    perMenit.get(m)!.push(x.hargaMentah);
  }
  const bar: BarHarga[] = [...perMenit.entries()].sort((a, b) => a[0] - b[0])
    .map(([ts, v]) => ({ ts, harga: med(v)!, vol: null }));
  const tape: TxTapeSup[] = t.filter((x) => (x.usd ?? 0) > 0)
    .map((x) => ({ ts: x.pada, wallet: x.wallet, side: x.arah === 1 ? "buy" : "sell", usd: x.usd! }));
  return { bar, tape };
}

async function prosesTungguSupport(
  kini: number, bukaPer: Map<string, number>,
  kes: { unknownPct: number | null; lagP50: number | null; lagP95: number | null }, db = getDb(),
): Promise<void> {
  const cfg = getConfig().kawanan;
  const rows = db.prepare("SELECT key, value FROM kv WHERE key LIKE 'kawanan_sup_%'").all() as Array<{ key: string; value: string }>;
  for (const r of rows) {
    let t: Tunggu;
    try { t = JSON.parse(r.value) as Tunggu; } catch { db.prepare("DELETE FROM kv WHERE key = ?").run(r.key); continue; }
    const sem = semesta(t.token, kini, cfg.umurMaksJam, db);
    const tok = getTokenByAddress(CHAIN, t.token);
    const dasar = (lolos: boolean, alasan: string, extra: Partial<BarisPeluang> = {}): BarisPeluang => ({
      pada: kini, lengan: "BUY+SUP", token: t.token, poolId: null, sumberA: null,
      n: t.n, nBuy: t.nBuy, nRotNode: t.nRotNode, nRotEdge: t.nRotEdge, wallets: t.wallets, nSwap: 0,
      umurMenit: sem.umurMenit, likuiditas: tok?.liquidity_usd ?? null, harga: tok?.price_usd ?? null,
      momPct: t.momPct, unknownPct: kes.unknownPct, lagP50: kes.lagP50, lagP95: kes.lagP95,
      fRank1: true, fUmur: sem.umurMenit !== null && sem.umurMenit <= cfg.umurMaksJam * 60, fAntipump: true,
      fKonfirmasi: t.bacaan >= cfg.sup.konfirmasiBacaan, lolos, alasan,
      latensiMs: kini - t.pemicu, pasanganId: t.pasangan, tungguMs: kini - t.pemicu, ...extra,
    });

    // TTL habis tanpa zona valid → DENOMINATOR, ditulis ke ledger. Jangan pernah dibuang diam-diam.
    if (kini > t.kadaluarsa) {
      const b = dasar(false, `tanpa_support: TTL ${cfg.sup.ttlMenit} mnt habis, tidak ada zona valid (≥2 komponen) yang tersentuh`);
      const idP = simpanPeluang(b, db);
      catatPercobaan({
        varian: "KW", lengan: "BUY+SUP", exit: "X1", sumber: SUMBER_KW, chain: CHAIN, ca: t.token,
        symbol: tok?.symbol ?? null, aturanUsd: cfg.ukuranUsd, pada: kini, peluangRef: `kawanan_peluang:${idP}`,
      }, "expired", b.alasan ?? "TTL habis tanpa zona support valid");
      db.prepare("DELETE FROM kv WHERE key = ?").run(r.key);
      continue;
    }

    const { bar, tape } = barDanTape(t.token, kini - cfg.sup.barJam * 3600e3, kini, db);
    if (bar.length < 12) { kvSetJson(r.key, { ...t, bacaan: 0 }); continue; }
    const hasil = deteksiSupport(bar, tape, kini);
    const zona = zonaAktif(hasil, cfg.sup.minSkor, cfg.sup.tolPct);
    const hargaKini = hasil.harga;
    if (!zona || hargaKini === null) { kvSetJson(r.key, { ...t, bacaan: 0, lowSejak: null }); continue; }

    // Konfirmasi 2 bacaan TANPA low baru: bacaan kedua dibatalkan bila harga menembus di bawah low bacaan pertama.
    const lowSejak = t.lowSejak === null ? hargaKini : Math.min(t.lowSejak, hargaKini);
    const lowBaru = t.lowSejak !== null && hargaKini < t.lowSejak * (1 - cfg.sup.lowBaruTolPct / 100);
    const bacaan = lowBaru ? 1 : t.bacaan + 1;
    if (bacaan < cfg.sup.konfirmasiBacaan) { kvSetJson(r.key, { ...t, bacaan, lowSejak }); continue; }

    const komponen = zona.komponen.filter((k) => !PELENGKAP.includes(k));
    const baris = dasar(true, `entry di zona support ${zona.lo.toPrecision(4)}–${zona.hi.toPrecision(4)} (skor ${Math.round(zona.skor)}, ${komponen.join("+")}), ${bacaan} bacaan tanpa low baru`,
      { supSkor: zona.skor, supKomponen: komponen });
    const idPeluang = simpanPeluang(baris, db);
    db.prepare("DELETE FROM kv WHERE key = ?").run(r.key);
    try { await bukaDanKartu(baris, idPeluang, bukaPer, db); }
    catch (err) { logger.warn({ err: String(err).slice(0, 200) }, "kawanan BUY+SUP: gagal membuka posisi/kartu"); }
  }
}

// ───────────────────────────── 6. Posisi paper + kartu ─────────────────────────────

async function tokenRow(ca: string): Promise<TokenRow | undefined> {
  let t = getTokenByAddress(CHAIN, ca);
  if (t && Date.now() - (t.last_updated_at ?? 0) < 60_000) return t;
  try { const p = await fetchPairsForTokens(CHAIN as never, [ca]); if (p[0]) t = upsertToken({ ...p[0], source: "kawanan" }); } catch { /* pakai baris lama */ }
  return t;
}

async function bukaDanKartu(b: BarisPeluang, idPeluang: number, bukaPer: Map<string, number>, db = getDb()): Promise<void> {
  const cfg = getConfig().kawanan;
  const tok = await tokenRow(b.token);
  const sym = tok?.symbol ?? "?";
  const ekor = `\n\`${b.token}\`\nhttps://gmgn.ai/robinhood/token/${REF_GMGN}_${b.token}`;
  const kepala = `🐦 KAWANAN (uji 7 hari) — $${sym} · lengan ${b.lengan}`;
  // LABEL kartu Rick/TokenScan (belajar/scanGrup.ts) — menyerah cepat bila kuota grup penuh; kartu KAWANAN
  // tidak pernah tertahan karenanya, dan tidak ada peluang yang ditolak karena angkanya (diukur, bukan gerbang).
  const { barisScanUntukKartu } = await import("./scanGrup.js");
  const barisScan = await barisScanUntukKartu(b.token, CHAIN);
  const badan = [
    `${b.n} wallet ${b.lengan === "BUY" ? "membeli" : b.lengan === "ROT-node" ? "rotasi (jual token lain ≤ " + cfg.rotasiMenit + " mnt lalu beli ini)" : b.lengan === "ROT-edge" ? `pindah dari SATU sumber yang sama (\`${(b.sumberA ?? "?").slice(0, 12)}…\`)` : "membeli"} dalam ${cfg.jendelaMenit} mnt`,
    ...(b.lengan === "BUY+SUP"
      ? [`📐 Entry TEKNIKAL: harga menyentuh zona support VALID (skor ${Math.round(b.supSkor ?? 0)}, komponen ${b.supKomponen?.join("+") ?? "?"}), ${cfg.sup.konfirmasiBacaan} bacaan tanpa low baru; menunggu ${Math.round((b.tungguMs ?? 0) / 60_000)} mnt sejak sinyal BUY.`]
      : []),
    `Pembeli unik ${b.nBuy} · ROT-node ${b.nRotNode} · ROT-edge ${b.nRotEdge}`,
    `Umur ${b.umurMenit === null ? "?" : Math.round(b.umurMenit) + " mnt"} · likuiditas ${usdFmt(b.likuiditas)} · momentum 15 mnt ${b.momPct === null ? "?" : (b.momPct >= 0 ? "+" : "") + b.momPct.toFixed(0) + " %"}`,
    `unknown (swap tanpa wallet) ${b.unknownPct === null ? "?" : b.unknownPct.toFixed(0) + " %"} · latensi kolektor p50 ${b.lagP50 ?? "?"} ms · jeda pemicu→keputusan ${b.latensiMs === null ? "?" : Math.round(b.latensiMs / 1000) + " dtk"}`,
    ...(barisScan ? [barisScan] : []),
    `⚠️ EKSPERIMEN, BELUM TERBUKTI — uji 7 hari, paper saja, bukan ajakan beli.`,
  ].join("\n");

  if (!tok || !tok.price_usd || tok.price_usd <= 0) {
    const t = `${kepala}\n${badan}\n⚪ Paper DILEWATI: harga token tidak tersedia.${ekor}`;
    db.prepare("UPDATE kawanan_peluang SET alasan = ? WHERE id = ?").run("lolos filter, tetapi harga token tidak tersedia", idPeluang);
    for (const x of exitDiharapkan(b.lengan)) {
      catatPercobaan({
        varian: "KW", lengan: b.lengan, exit: x, sumber: SUMBER_KW, chain: CHAIN, ca: b.token,
        symbol: tok?.symbol ?? null, aturanUsd: cfg.ukuranUsd, pada: b.pada, peluangRef: `kawanan_peluang:${idPeluang}`,
      }, "no_quote", "harga token tidak tersedia saat keputusan");
    }
    logger.info(t); notify(t); notifySinyal(t); return;
  }

  const exits: Array<{ exit: "X1" | "X2"; tpPct: number; porsi: number; trailing: number | null; sl: number; ts: number }> = [
    { exit: "X1", tpPct: cfg.x1.tpPct, porsi: cfg.x1.porsiTp1, trailing: cfg.x1.trailingPct, sl: cfg.x1.slPct, ts: cfg.x1.timeStopMenit },
  ];
  // BUY+SUP hanya memakai X1 (perintah direktur): yang diuji adalah ENTRY-nya, bukan exit-nya.
  if (cfg.x2.aktif && b.lengan !== "BUY+SUP") exits.push({ exit: "X2", tpPct: cfg.x2.tpPct, porsi: cfg.x2.porsiTp1, trailing: null, sl: cfg.x2.slPct, ts: cfg.x2.timeStopMenit });

  let hargaKembar: number | undefined;
  const dibuka: string[] = [];
  for (const x of exits) {
    const kode = kodeVarian(b.lengan, x.exit);
    // GERBANG REKENING $40 (kebijakan KW:<lengan>:<exit>): kas, slot, dan dedup token-episode. Ditolak pun
    // tetap tercatat sebagai percobaan — "0 no-fill" tidak boleh lahir dari peluang yang tidak pernah dicoba.
    const izin = mintaEntry({
      varian: "KW", lengan: b.lengan, exit: x.exit, sumber: SUMBER_KW, chain: CHAIN, ca: b.token,
      symbol: tok.symbol, aturanUsd: cfg.ukuranUsd, pada: Date.now(), peluangRef: `kawanan_peluang:${idPeluang}`,
      quote: { harga: tok.price_usd, pada: tok.last_updated_at, latensiMs: b.latensiMs },
    });
    if (!izin.boleh) { dibuka.push(`${kode} ${izin.status}`); continue; }
    if ((bukaPer.get(kode) ?? 0) >= cfg.maksPosisi) {
      batalkanEntry(izin.id, "skipped", `maksPosisi varian ${cfg.maksPosisi} tercapai`);
      dibuka.push(`${kode} penuh (${cfg.maksPosisi})`); continue;
    }
    const plan: TradePlan = {
      capitalUsd: cfg.ukuranUsd,
      rungs: [{ label: `UJI_${kode}`, tipe: "market", targetPrice: null, usdAmount: cfg.ukuranUsd, diskonPct: 0 }],
      slPct: x.sl, slStrukturalPrice: null,
      tps: [{ naikPct: x.tpPct, jualPorsi: x.porsi }],
      trailingPct: x.trailing, expiresAtMs: Date.now() + x.ts * 60_000, hargaSaatRencana: hargaKembar ?? tok.price_usd,
      catatan: [`Varian ${kode} (KAWANAN7 ${x.exit}, lengan ${b.lengan}): ${b.n} wallet / ${cfg.jendelaMenit} mnt. ` +
        `TP +${x.tpPct} % jual ${Math.round(x.porsi * 100)} %${x.trailing ? `, sisa trailing ${x.trailing} %` : ""}; SL −${x.sl} %; time stop ${x.ts} mnt. Paper, tidak di pt.varianGerbang.`],
    };
    // X2 memakai harga masuk KEMBAR dengan X1: dua kebijakan exit WAJIB dibandingkan pada entry identik.
    const pos = await bukaPosisiUji(tok, plan, kode, undefined, undefined, hargaKembar);
    if (!pos) {
      batalkanEntry(izin.id, "no_quote", "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)");
      dibuka.push(`${kode} tidak terbuka`); continue;
    }
    if (hargaKembar === undefined) hargaKembar = pos.avg_entry_price ?? tok.price_usd;
    daftarkanPosisi(izin.id, pos.id, {
      hargaFill: pos.avg_entry_price ?? tok.price_usd, investedUsd: pos.invested_usd || cfg.ukuranUsd,
      chain: tok.chain, liqUsd: tok.liquidity_usd ?? null, pairAddress: tok.pair_address, tokenId: tok.id,
    });
    bukaPer.set(kode, (bukaPer.get(kode) ?? 0) + 1);
    kvSet(`varian_posisi_${pos.id}`, kode);
    kvSetJson(`uji_posisi_${pos.id}`, { kode, timeStopMenit: x.ts, minNaikPct: 0, trailingSetelahTp: x.trailing ? 1 : 0, lantaiProfitPct: 0 });
    kvSetJson(`kawanan_pos_${pos.id}`, { peluang: idPeluang, lengan: b.lengan, exit: x.exit, token: b.token, n: b.n, masuk: Date.now() });
    if (x.exit === "X1") db.prepare("UPDATE kawanan_peluang SET pos_id = ?, exit_kode = ? WHERE id = ?").run(pos.id, "X1", idPeluang);
    dibuka.push(`${kode} #${pos.id} $${cfg.ukuranUsd}`);
  }

  const teks = `${kepala}\n${badan}\n📝 Paper: ${dibuka.join(" · ")}${ekor}`;
  logger.info(teks); notify(teks); notifySinyal(teks);
}

// ───────────────────────────── 7. Laporan harian /pm ─────────────────────────────

export function ringkasKawanan(jam = 24, db = getDb()): string {
  const cfg = getConfig().kawanan;
  const sejak = Date.now() - jam * 3600e3;
  const baris: string[] = [
    `\n🐦 KAWANAN7 (uji ${cfg.aktif ? "AKTIF" : "mati"}, paper, bukan gerbang live) — N ${cfg.n}, jendela ${cfg.jendelaMenit} mnt, rotasi ${cfg.rotasiMenit} mnt`,
  ];
  let rows: Array<{ lengan: string; n: number; lolos: number; tok: number; unk: number | null; l50: number | null; l95: number | null; lat: number | null }> = [];
  try {
    rows = db.prepare(
      `SELECT lengan, count(*) n, sum(lolos) lolos, count(DISTINCT token) tok, avg(unknown_pct) unk,
              avg(lag_p50) l50, avg(lag_p95) l95, avg(latensi_ms) lat
         FROM kawanan_peluang WHERE pada >= ? GROUP BY lengan`,
    ).all(sejak) as never;
  } catch { return baris.concat("  (tabel kawanan_peluang belum ada — migrasi 068 belum jalan)").join("\n"); }
  if (!rows.length) return baris.concat(`  0 peluang ≥ N dalam ${jam} jam terakhir.`).join("\n");
  for (const r of rows) {
    const s1 = statVarianDuaBiaya(kodeVarian(r.lengan as Lengan, "X1"), jam, getConfig().sc.feeSkenarioPct, db);
    const s2 = statVarianDuaBiaya(kodeVarian(r.lengan as Lengan, "X2"), jam, getConfig().sc.feeSkenarioPct, db);
    const net = (s: { nyata: { n: number; kons: number; menang: number } }): string =>
      s.nyata.n === 0 ? "0 tutup" : `${s.nyata.n} tutup ${s.nyata.kons >= 0 ? "+" : "−"}$${Math.abs(s.nyata.kons).toFixed(2)} (menang ${s.nyata.menang})`;
    baris.push(`${r.lengan}: ${r.n} peluang · lolos ${r.lolos} · ${r.tok} token unik · X1 ${net(s1)} · X2 ${net(s2)}`);
  }
  const tolak = db.prepare(
    `SELECT alasan, count(*) n FROM kawanan_peluang WHERE pada >= ? AND lolos = 0 GROUP BY alasan ORDER BY n DESC LIMIT 5`,
  ).all(sejak) as Array<{ alasan: string; n: number }>;
  if (tolak.length) baris.push(`Alasan gagal tersering: ${tolak.map((t) => `${t.alasan.slice(0, 40)} ×${t.n}`).join(" · ")}`);
  // DEDUP PELUANG (Astra §"Yang terlewat" + §2): baris `kawanan_peluang` adalah evaluasi TICK berulang.
  // Unit yang benar adalah TOKEN-EPISODE; di bawah ini token eligible/hari dan penyebab tersaring per episode.
  try {
    const ep = db.prepare(
      `SELECT COUNT(DISTINCT token_episode_id) ep,
              COUNT(DISTINCT CASE WHEN eligible = 1 THEN token_episode_id END) el,
              COUNT(DISTINCT CASE WHEN status = 'filled' THEN token_episode_id END) isi,
              COALESCE(SUM(n_ulang), 0) ulang
         FROM peluang_percobaan WHERE varian = 'KW' AND pada >= ?`,
    ).get(sejak) as { ep: number; el: number; isi: number; ulang: number };
    if (ep.ep) {
      baris.push(`Token-episode ${jam} j: ${ep.ep} unik (eligible ${ep.el}, terisi ${ep.isi}) dari ${ep.ep + ep.ulang} evaluasi tick — ` +
        `${(ep.el / Math.max(1, jam / 24)).toFixed(1)} token eligible/hari`);
      const sebab = db.prepare(
        `SELECT status, COUNT(DISTINCT token_episode_id) n FROM peluang_percobaan
          WHERE varian = 'KW' AND pada >= ? AND status != 'filled' GROUP BY status ORDER BY n DESC`,
      ).all(sejak) as Array<{ status: string; n: number }>;
      if (sebab.length) baris.push(`  tersaring per token-episode: ${sebab.map((s) => `${s.status} ${s.n}`).join(" · ")}`);
    }
  } catch { /* migrasi 078 belum jalan */ }
  // efek tiap filter SENDIRI-SENDIRI (bukan gabungan) — Astra §A: jangan sampai gabungan filter = nol trade.
  const f = db.prepare(
    `SELECT count(*) n, sum(f_rank1) r1, sum(f_umur) u, sum(f_antipump) ap, sum(f_konfirmasi) k
       FROM kawanan_peluang WHERE pada >= ?`,
  ).get(sejak) as { n: number; r1: number; u: number; ap: number; k: number };
  if (f.n) baris.push(`Filter sendiri-sendiri dari ${f.n} peluang: rank1 ${f.r1} · umur≤24j ${f.u} · anti-pump ${f.ap} · konfirmasi2 ${f.k}`);
  try {
    const wt = db.prepare(
      `SELECT count(*) n, count(DISTINCT handle) h, count(DISTINCT token) tk, sum(arah = 1) beli
         FROM wallet_terpantau_trade WHERE pada >= ?`,
    ).get(sejak) as { n: number; h: number; tk: number; beli: number | null };
    if (wt.n) {
      const top = db.prepare(
        `SELECT handle, count(*) n FROM wallet_terpantau_trade WHERE pada >= ? GROUP BY handle ORDER BY n DESC LIMIT 5`,
      ).all(sejak) as Array<{ handle: string; n: number }>;
      baris.push(`👑 Wallet terpantau di tape rh_swap: ${wt.n} trade (${wt.beli ?? 0} beli) · ${wt.h} handle · ${wt.tk} token — ${top.map((t) => `@${t.handle} ${t.n}`).join(", ")}`);
    } else baris.push(`👑 Wallet terpantau di tape rh_swap: 0 trade dalam ${jam} jam (cakupan masih kosong, bukan bukti mereka tidak berdagang)`);
  } catch { /* migrasi 069 belum jalan */ }
  const tkUnik = db.prepare(`SELECT count(DISTINCT token) n FROM kawanan_peluang WHERE pos_id IS NOT NULL`).get() as { n: number };
  const mulai = kvGet("kawanan_mulai");
  // ATURAN BERHENTI BEKU (RANCANGAN-KAWANAN7 §7): ≥ 30 token unik DAN pembanding BUY polos. Astra 17 Sep:
  // "laporanmu menyebut 20 token, kontrol acak … Kembalikan laporan pada versi beku." Jangan geser ke 20.
  baris.push(`Token unik TERISI sejak mulai: ${tkUnik.n}/30${mulai ? ` · mulai ${wib(Number(mulai))}` : ""}`);
  baris.push(`Aturan berhenti BEKU §7: ≥ 30 token unik DAN pembanding BUY polos (lengan BUY/X1) — kurang dari itu = BELUM TERUKUR, bukan "mekanisme kalah".`);
  const unk = rows.map((r) => r.unk).filter((x): x is number => x !== null);
  if (unk.length) baris.push(`unknown rata-rata ${(unk.reduce((a, b) => a + b, 0) / unk.length).toFixed(1)} % · latensi kolektor p50 ${Math.round(rows[0]?.l50 ?? 0)} ms / p95 ${Math.round(rows[0]?.l95 ?? 0)} ms · jeda pemicu→keputusan ${Math.round((rows[0]?.lat ?? 0) / 1000)} dtk`);
  return baris.join("\n");
}

/** Dipanggil sekali saat job pertama kali hidup: menandai awal periode 7 hari. */
export function tandaiMulai(): void {
  if (!kvGet("kawanan_mulai")) kvSet("kawanan_mulai", String(Date.now()));
}
export const bacaCatatanPos = (posId: number): { peluang: number; lengan: Lengan; exit: string; token: string; n: number; masuk: number } | null =>
  kvGetJson(`kawanan_pos_${posId}`, null as never);
