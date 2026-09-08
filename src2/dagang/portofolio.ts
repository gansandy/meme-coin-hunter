import { getConfig } from "../config.js";
import { kvGet, kvSet } from "../db/database.js";
import { listOpenPositions, getTokenById } from "../db/repos.js";

// Dompet virtual: kas + brankas (profit terkunci). Semua tersimpan di DB (restart-safe).

const KEY_CASH = "paper_cash_usd";
const KEY_VAULT = "paper_vault_usd";

export function initPortfolio(): void {
  if (kvGet(KEY_CASH) === null) {
    kvSet(KEY_CASH, String(getConfig().paper.saldoAwalUsd));
  }
  if (kvGet(KEY_VAULT) === null) {
    kvSet(KEY_VAULT, "0");
  }
}

// RESET PAPER ("mulai dari 0", arahan user 3 Sep 2026): kas kembali ke saldo awal,
// brankas 0, dan garis nol riwayat (kv riwayat_sejak) dipindah ke sekarang — posisi
// lama tetap tersimpan di DB tetapi tidak dihitung/ditampilkan lagi. Ditolak bila
// masih ada posisi terbuka (kas & posisi harus konsisten).
export function resetPortfolio(): { ok: boolean; pesan: string } {
  const open = listOpenPositions();
  if (open.length > 0) return { ok: false, pesan: `Masih ada ${open.length} posisi terbuka — tutup dulu sebelum reset.` };
  const awal = getConfig().paper.saldoAwalUsd;
  const sebelum = { kas: getCashUsd(), brankas: getVaultUsd() };
  const now = Date.now();
  kvSet(KEY_CASH, String(awal));
  kvSet(KEY_VAULT, "0");
  kvSet("riwayat_sejak", String(now));
  kvSet("reset_paper_terakhir", JSON.stringify({ pada: now, ...sebelum }));
  return { ok: true, pesan: `Kas $${sebelum.kas.toFixed(2)} → $${awal}, brankas $${sebelum.brankas.toFixed(2)} → $0, riwayat dihitung mulai sekarang.` };
}

export function getCashUsd(): number {
  return Number(kvGet(KEY_CASH) ?? 0);
}

export function getVaultUsd(): number {
  return Number(kvGet(KEY_VAULT) ?? 0);
}

export function addCash(deltaUsd: number): void {
  kvSet(KEY_CASH, String(round2(getCashUsd() + deltaUsd)));
}

export function lockToVault(usd: number): void {
  if (usd <= 0) return;
  const amt = Math.min(usd, getCashUsd());
  kvSet(KEY_CASH, String(round2(getCashUsd() - amt)));
  kvSet(KEY_VAULT, String(round2(getVaultUsd() + amt)));
}

export interface PortfolioSummary {
  cashUsd: number;
  vaultUsd: number;
  posisiTerbuka: number;
  nilaiPosisiUsd: number;
  totalEquityUsd: number;
}

export function getSummary(): PortfolioSummary {
  const open = listOpenPositions();
  let nilai = 0;
  for (const p of open) {
    const t = getTokenById(p.token_id);
    const price = t?.price_usd ?? p.avg_entry_price ?? 0;
    nilai += p.tokens_qty * price;
  }
  const cash = getCashUsd();
  const vault = getVaultUsd();
  return {
    cashUsd: round2(cash),
    vaultUsd: round2(vault),
    posisiTerbuka: open.length,
    nilaiPosisiUsd: round2(nilai),
    totalEquityUsd: round2(cash + vault + nilai),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
