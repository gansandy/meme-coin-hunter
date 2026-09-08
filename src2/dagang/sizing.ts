import { getConfig } from "../config.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";

// Sistem progresi modal ala paroli ("main di Genting" versi aman):
// - Menang → modal posisi berikutnya dilipatgandakan (100 → 200 → 400)
// - Siklus penuh (maxLangkah menang beruntun) → profit dikunci ke brankas, balik ke modal dasar
// - Kalah → reset ke modal dasar. TIDAK ADA martingale (gandakan saat kalah).

interface ProgressionState {
  step: number; // 0 = modal dasar
  streakWins: number;
}

const KEY = "progresi_modal";

export function getProgressionState(): ProgressionState {
  return kvGetJson<ProgressionState>(KEY, { step: 0, streakWins: 0 });
}

export interface HasilSizing {
  usd: number;
  layak: boolean;
  alasan: string;
  risikoUsd: number;
  risikoPctModal: number;
}

/**
 * Ukuran posisi dari RISIKO, bukan angka tetap (prinsip O5 user):
 *   size = (modalKerja × risikoPerTrade%) ÷ stopLoss%
 * Progresi kemenangan hanya boleh MENGALIKAN di bawah plafon risiko — tidak
 * boleh melampauinya. Kalau hasilnya di bawah batas kelayakan biaya → NO TRADE.
 */
export function hitungUkuranPosisi(): HasilSizing {
  const cfg = getConfig();
  const r = cfg.sizing;
  const slPct = cfg.strategi.stopLossPct;

  const risikoUsd = (r.modalKerjaUsd * r.risikoPerTradePct) / 100;
  let size = slPct > 0 ? (risikoUsd / slPct) * 100 : r.minPosisiUsd;

  // Progresi kemenangan sebagai pengali, tetap dibatasi plafon risiko
  if (cfg.progresiModal.aktif) {
    const st = getProgressionState();
    size *= Math.pow(cfg.progresiModal.kelipatanSetelahMenang, st.step);
  }

  size = Math.min(size, r.maxPosisiUsd, r.modalKerjaUsd); // tidak boleh melebihi modal
  size = Math.round(size * 100) / 100;

  if (size < r.minPosisiUsd) {
    return {
      usd: size,
      layak: false,
      alasan: `Ukuran posisi $${size.toFixed(2)} di bawah batas kelayakan biaya $${r.minPosisiUsd} — biaya tetap akan memakan terlalu besar. Naikkan modal kerja atau risiko per trade.`,
      risikoUsd,
      risikoPctModal: r.risikoPerTradePct,
    };
  }

  return {
    usd: size,
    layak: true,
    alasan: `$${size.toFixed(2)} = risiko $${risikoUsd.toFixed(2)} (${r.risikoPerTradePct}% modal) ÷ SL ${slPct}%`,
    risikoUsd,
    risikoPctModal: r.risikoPerTradePct,
  };
}

/** Berapa posisi terbuka yang mampu ditanggung modal kerja. */
export function maxPosisiTerbukaEfektif(): number {
  const cfg = getConfig();
  const sizing = hitungUkuranPosisi();
  if (!sizing.layak || sizing.usd <= 0) return 0;
  const muat = Math.floor(cfg.sizing.modalKerjaUsd / sizing.usd);
  return Math.max(1, Math.min(cfg.strategi.maxPosisiTerbuka, muat));
}

export function currentStakeUsd(): number {
  return hitungUkuranPosisi().usd;
}

// Dipanggil setiap posisi DITUTUP. pnlUsd = profit bersih setelah fee.
// Mengembalikan jumlah USD yang harus dikunci ke brankas (0 kalau tidak ada).
export function onPositionClosed(pnlUsd: number): { vaultLockUsd: number; keterangan: string } {
  const cfg = getConfig();
  if (!cfg.progresiModal.aktif) return { vaultLockUsd: 0, keterangan: "" };

  const st = getProgressionState();
  const menang = pnlUsd > 0;

  if (!menang) {
    if (cfg.progresiModal.resetSetelahKalah) {
      kvSetJson(KEY, { step: 0, streakWins: 0 });
      return { vaultLockUsd: 0, keterangan: "Kalah — modal bid kembali ke dasar." };
    }
    return { vaultLockUsd: 0, keterangan: "" };
  }

  const nextStreak = st.streakWins + 1;
  if (nextStreak >= cfg.progresiModal.maxLangkah) {
    // Siklus selesai: kunci profit, kembali ke modal dasar
    kvSetJson(KEY, { step: 0, streakWins: 0 });
    const lock = cfg.progresiModal.kunciProfit ? Math.max(0, pnlUsd) : 0;
    logger.info(`Siklus progresi selesai — profit $${lock.toFixed(2)} dikunci ke brankas.`);
    return {
      vaultLockUsd: lock,
      keterangan: `Siklus menang ${nextStreak}× selesai 🎉 — profit dikunci ke brankas, bid balik ke $${cfg.progresiModal.modalDasarUsd}.`,
    };
  }

  kvSetJson(KEY, { step: st.step + 1, streakWins: nextStreak });
  return {
    vaultLockUsd: 0,
    keterangan: `Menang ke-${nextStreak} — modal posisi berikutnya naik ke $${currentStakeUsd().toFixed(0)}.`,
  };
}
