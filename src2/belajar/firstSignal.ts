import { getConfig } from "../config.js";
import { lantaiMoonbagPct, slStandarPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import { kvDel, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// VARIAN FF — "first signal" (user 5 Sep 2026 18:00: "paper ambil posisi dari sinyal yang lebih dulu
// masuk; kalau fomo duluan ya fomo, kalau sistemmu duluan ya itu; sinyal kedua untuk token yang sama
// diabaikan"). Satu posisi per token, dibuka oleh yang lebih dulu datang:
//   • jalur "FW"   : beli terverifikasi wallet trader di chain (belajar/pantauWalletFomo.ts), atau
//   • jalur "alert": alert copyfomo yang lolos saringan F4/F5 (belajar/alertFomo.ts, trader inti).
// Aturan keluar persis F4: +43% jual 40%, +130% jual 30%, sisa trailing 35% setelah 2 TP; SL −35%;
// time stop 4 jam (Robinhood) / 12 jam (BSC). F4 dan FW tetap berjalan sendiri sebagai pembanding —
// pemanggil TIDAK menunggu FF (fire-and-forget) agar waktu masuk F4/FW tidak berubah.
// Tinjauan silang 5 Sep 18:30: kunci per token dilepas (kvDel) bila pembukaan gagal/melempar;
// asal sinyal (ff_asal) dicatat hanya setelah posisi benar-benar ada; saklar uji.firstSignal.
// ============================================================================

const KODE = "FF";

export async function bukaPosisiFF(token: TokenRow, sumber: "FW" | "alert", handle: string | null, hargaMasukMin?: number): Promise<number | null> {
  const cfg = getConfig();
  if (!cfg.uji.aktif || !cfg.uji.firstSignal) return null;
  const kunci = `uji_${KODE}_${token.id}`;
  if (kvGet(kunci)) {
    // Sinyal kedua untuk token yang sama: catat siapa yang kalah cepat (untuk laporan), jangan buka lagi
    const sebelumnya = kvGetJson<{ sumber?: string; pada?: number }>(`ff_asal_${token.id}`, {});
    if (sebelumnya.sumber && sebelumnya.sumber !== sumber && kvGet(`ff_kedua_${token.id}`) === null) {
      kvSet(`ff_kedua_${token.id}`, JSON.stringify({ sumber, pada: Date.now() }));
      const jeda = sebelumnya.pada ? ((Date.now() - sebelumnya.pada) / 1000).toFixed(0) : "?";
      logger.info(`FF $${token.symbol ?? "?"}: sinyal kedua dari ${sumber} ${jeda} dtk setelah ${sebelumnya.sumber} — diabaikan`);
    }
    return null;
  }
  const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE).length;
  if (buka >= cfg.uji.maksPerVarian) { logger.info(`FF lewat $${token.symbol ?? "?"}: slot FF penuh (${buka})`); return null; }
  if (!token.price_usd || token.price_usd <= 0) return null;
  kvSet(kunci, String(Date.now())); // kunci dulu: dua sinyal bisa datang dalam detik yang sama
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const asal = sumber === "FW" ? `deteksi chain FW (${handle ?? "wallet trader"})` : `alert copyfomo (${handle ?? "?"})`;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_FF", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: slStandarPct(), slStrukturalPrice: null,
    tps: tpsStandar(token.chain),
    trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: hargaMasukMin ?? token.price_usd,
    catatan: [`Uji varian FF (sinyal pertama yang datang): ${asal}. TP +43%/40%, +130%/30%, sisa trailing 35%; SL -35%.`],
  };
  let posId: number | null = null;
  try {
    const pos = await bukaPosisiUji(token, plan, KODE, hargaMasukMin);
    if (pos) {
      posId = pos.id;
      kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE, sumber, timeStopMenit: token.chain === "bsc" ? 720 : 240, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
      kvSet(`ff_asal_${token.id}`, JSON.stringify({ sumber, pada: Date.now(), handle, posisi: pos.id }));
      notify(`🎯 Sinyal FF ($${token.symbol ?? "?"}, ${token.chain}) dari ${asal}: posisi paper #${pos.id} $${modal}. Sinyal lain untuk token ini akan diabaikan.\nTP +43% jual 40%, +130% jual 30%, sisa trailing 35%; SL -35%.`);
    }
  } finally {
    if (posId === null) kvDel(kunci); // gagal/melempar → token bebas lagi untuk sinyal berikutnya
  }
  return posId;
}
