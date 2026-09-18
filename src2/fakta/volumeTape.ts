// ============================================================================
// ADAPTER DB → `keputusan/kualitasVolume.ts` (VOLUME-1). 18 Sep 2026.
//
// Modul keputusannya MURNI; berkas ini yang kotor: ia membaca tape swap produksi dan menyusun masukan.
// Dipakai kartu ARC MIKRO / CEK CA / TESIS BARU / SEMESTA / WATCHLIST TS dan perintah `/cek`.
//
// SEBAGAI LABEL, BUKAN GERBANG. Uji lintas token (`docs/riset/hasil-volume.md`) menemukan membuang kelas
// `wash` hanya menaikkan peluang ≥ 2× sekitar +1,5 pp pada horizon 6 jam dan +2,0 pp pada keluarga alert KOL
// (proksi), sedangkan membuang `bot_pump` justru −0,09 pp. Itu terlalu tipis, dan horizon 24 j/7 hari untuk
// definisi baru masih BELUM CUKUP DATA. Karena itu tidak ada satu pun pemanggil yang boleh menolak token
// berdasarkan hasil di sini sampai ada bukti; yang dilakukan hanyalah MENCETAK dan MENCATAT.
//
// CAKUPAN NYATA PER CHAIN (diukur, bukan diperkirakan — lihat hasil-volume.md §1.1):
//   • robinhood → `rh_swap`  : wallet NYATA ada; USD hanya saat quote stabil; tarif hook dinamis bisa diukur.
//   • arc       → `arc_swap` : USD & fee_ppm lengkap, TAPI `pengirim` adalah ROUTER — wallet UNKNOWN,
//                              jadi sirkularitas & wallet/swap TIDAK PERNAH diisi untuk Arc.
//   • solana/bsc/base        : tidak ada tape swap per transaksi → null (tidak ada baris di kartu).
// ============================================================================
import type Database from "better-sqlite3";
import { kualitasVolume, barisVolume, type HasilKualitasVolume, type SwapVol } from "../keputusan/kualitasVolume.js";
import type { TitikDepth } from "../keputusan/depthAsOf.js";

/** Berapa jam tape ke belakang yang dinilai. */
const JENDELA_JAM = 6;
/** Batas baris supaya kartu tidak pernah memblokir event loop pada token paling ramai. */
const MAKS_SWAP = 4_000;

const adaTabel = (db: Database.Database, n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);

const modus = (v: number[]): number | null => {
  if (!v.length) return null;
  const c = new Map<number, number>();
  for (const x of v) c.set(x, (c.get(x) ?? 0) + 1);
  let best: number | null = null, bn = -1;
  for (const [k, n] of c) if (n > bn) { bn = n; best = k; }
  return best;
};

interface BarisRh { pada: number; wallet: string | null; arah: number | null; usd: number | null; fee_ppm: number | null; jumlah_token: string | null; jumlah_quote: string | null }
interface BarisArc { pada: number; arah: number | null; usd: number | null; fee_ppm: number | null; harga: number | null }

/**
 * Nilai kualitas volume sebuah token dari tape produksi.
 * @returns null bila chain tidak punya tape atau tidak ada swap sama sekali (BUKAN "organik", BUKAN "wash").
 */
export function kualitasVolumeToken(db: Database.Database, chain: string, ca: string, now = Date.now()): HasilKualitasVolume | null {
  const t1 = now;
  const t0 = now - JENDELA_JAM * 3_600_000;
  try {
    if (chain === "robinhood") {
      if (!adaTabel(db, "rh_swap")) return null;
      const rows = db.prepare(
        // `token = lower(?)`, bukan `lower(token) = lower(?)`: yang kedua membuang indeks token dan memaksa
        // pemindaian rentang waktu penuh — 851 ms vs 1 ms pada data produksi (lihat commit d9d62ee).
        `SELECT pada, wallet, arah, usd, fee_ppm, jumlah_token, jumlah_quote FROM rh_swap
          WHERE token = lower(?) AND pada BETWEEN ? AND ? AND arah IS NOT NULL
          ORDER BY pada LIMIT ?`).all(ca, t0, t1, MAKS_SWAP) as BarisRh[];
      if (rows.length < 5) return null;
      const swap: SwapVol[] = rows.map((r) => {
        const jt = Number(r.jumlah_token), jq = Number(r.jumlah_quote);
        const h = r.jumlah_token && r.jumlah_quote && Number.isFinite(jt) && Number.isFinite(jq) && jt > 0 && jq > 0 ? jq / jt : null;
        return { ts: r.pada, wallet: r.wallet, arah: (r.arah === 1 ? 1 : 0) as 1 | 0, usd: r.usd, feePpm: r.fee_ppm, harga: h };
      });
      // Tarif "nominal" untuk hook fee dinamis = modus tarif pada tape token ini (tarif yang dibayar
      // perdagangan biasa). Taksiran, dan dilabeli begitu — sisi ATAS rasio tidak dipercaya (lihat VOLUME-1).
      const nominal = modus(rows.map((r) => r.fee_ppm).filter((x): x is number => typeof x === "number"));
      const depth = bacaDepthSnapshot(db, chain, ca);
      return kualitasVolume({
        swap, t0, t1, depth,
        poolLahirPada: bacaLahir(db, chain, ca),
        feeNominalPpm: nominal, feeNominalSumber: "modus tarif hook pada tape token",
        walletSebelum: bacaWalletSebelum(db, ca, t0),
      });
    }

    if (chain === "arc") {
      if (!adaTabel(db, "arc_swap")) return null;
      const pool = db.prepare("SELECT id, fee_ppm, pada_lahir FROM arc_pool WHERE lower(token) = lower(?) ORDER BY pada_lahir LIMIT 1")
        .get(ca) as { id: string; fee_ppm: number | null; pada_lahir: number | null } | undefined;
      if (!pool) return null;
      const rows = db.prepare(
        `SELECT pada, arah, usd, fee_ppm, harga FROM arc_swap
          WHERE pool_id = ? AND pada BETWEEN ? AND ? AND arah IS NOT NULL ORDER BY pada LIMIT ?`)
        .all(pool.id, t0, t1, MAKS_SWAP) as BarisArc[];
      if (rows.length < 5) return null;
      // `pengirim` Arc = router → wallet SELALU null di sini. Jangan pernah memperlakukannya sebagai orang.
      const swap: SwapVol[] = rows.map((r) => ({
        ts: r.pada, wallet: null, arah: (r.arah === 1 ? 1 : 0) as 1 | 0, usd: r.usd, feePpm: r.fee_ppm, harga: r.harga,
      }));
      const depth = adaTabel(db, "arc_pool_liq")
        ? (db.prepare("SELECT pada ts, kedalaman_usd d FROM arc_pool_liq WHERE pool_id = ? AND kedalaman_usd IS NOT NULL ORDER BY pada LIMIT 200")
          .all(pool.id) as Array<{ ts: number; d: number }>).map((x) => ({ ts: x.ts, depthUsd: x.d }))
        : [];
      return kualitasVolume({
        swap, t0, t1, depth, poolLahirPada: pool.pada_lahir,
        feeNominalPpm: pool.fee_ppm, feeNominalSumber: "arc_pool.fee_ppm",
      });
    }
  } catch {
    return null;  // kartu tidak boleh gagal karena label tambahan
  }
  return null;
}

/**
 * Satu baris siap tempel untuk kartu Telegram, atau null bila tidak ada tape untuk chain/token ini.
 * Sengaja mengembalikan null (bukan "❔") supaya kartu chain tanpa tape tidak penuh baris kosong.
 */
export function barisVolumeToken(db: Database.Database, chain: string, ca: string, now = Date.now()): string | null {
  const h = kualitasVolumeToken(db, chain, ca, now);
  return h ? barisVolume(h) : null;
}

/**
 * Simpan label volume ke baris `observasi_ledger` yang sudah dibuat `catatObservasi()`.
 * SENGAJA terpisah dari INSERT di `belajar/observasiLedger.ts`: ini fitur yang DIUKUR, bukan bagian keputusan,
 * jadi tidak boleh ikut menentukan `status`/`fill` dan tidak boleh menggagalkan pencatatan kandidat.
 * Aman dipanggil pada DB lama (sebelum migrasi 083): kolomnya dicek dulu.
 */
export function catatVolumeObservasi(db: Database.Database, obsId: number | null, h: HasilKualitasVolume | null): void {
  if (obsId === null || !h) return;
  try {
    const ada = (db.prepare("PRAGMA table_info(observasi_ledger)").all() as Array<{ name: string }>).some((k) => k.name === "vol_kelas");
    if (!ada) return;
    db.prepare(
      `UPDATE observasi_ledger SET vol_kelas = ?, vol_skor = ?, vol_cakupan = ?, vol_versi = ?,
         vol_metrik_json = ?, vol_bukti = ? WHERE id = ?`,
    ).run(h.kelas, h.skor, h.cakupan, h.versi, JSON.stringify(h.metrik), h.bukti.join(" · ").slice(0, 1000), obsId);
  } catch { /* label tambahan tidak pernah menggagalkan ledger */ }
}

function bacaLahir(db: Database.Database, chain: string, ca: string): number | null {
  try {
    const t = db.prepare("SELECT pair_created_at, first_seen_at FROM tokens WHERE chain = ? AND lower(address) = lower(?)")
      .get(chain, ca) as { pair_created_at: number | null; first_seen_at: number | null } | undefined;
    return t ? (t.pair_created_at ?? t.first_seen_at ?? null) : null;
  } catch { return null; }
}

function bacaDepthSnapshot(db: Database.Database, chain: string, ca: string): TitikDepth[] {
  try {
    const t = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { id: number } | undefined;
    if (!t) return [];
    return (db.prepare("SELECT ts, liquidity_usd d FROM token_snapshots WHERE token_id = ? AND liquidity_usd IS NOT NULL ORDER BY ts DESC LIMIT 200")
      .all(t.id) as Array<{ ts: number; d: number }>).map((x) => ({ ts: x.ts, depthUsd: x.d })).reverse();
  } catch { return []; }
}

/** Wallet yang sudah terlihat SEBELUM jendela (union) — untuk rasio wallet baru. */
function bacaWalletSebelum(db: Database.Database, ca: string, t0: number): Set<string> | null {
  try {
    const r = db.prepare(
      // `token` di rh_swap SELALU disimpan huruf kecil (rhSwap.ts: l.address.toLowerCase()), diperiksa di produksi:
      // 0 baris dengan token <> lower(token). `lower(token)` di sisi KOLOM membuat indeks idx_rh_swap_token_pada
      // tak terpakai — SQLite malah memindai idx_rh_swap_wallet_pada seluruhnya: 92.834 ms untuk SATU panggilan,
      // yaitu 93 detik event loop mati (better-sqlite3 sinkron). Dengan `token = lower(?)`: 6 ms. (18 Sep 2026)
      `SELECT DISTINCT wallet FROM rh_swap WHERE token = lower(?) AND pada < ? AND wallet IS NOT NULL LIMIT 20000`)
      .all(ca, t0) as Array<{ wallet: string }>;
    return r.length ? new Set(r.map((x) => x.wallet)) : null;
  } catch { return null; }
}
