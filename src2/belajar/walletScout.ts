import { getConfig } from "../config.js";
import {
  addWalletCandidate,
  findRecentRisers,
  listWalletWatch,
  getTokenByAddress,
} from "../db/repos.js";
import {
  fetchTopTraders,
  fetchWalletStats,
  type TraderStat,
  type WalletStatsGmgn,
} from "../collectors/gmgnOpen.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { analyze } from "../keputusan/ta.js";
import type { Chain } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// RISET WALLET OTOMATIS + PENYARING ANTI-SCAMMER.
//
// Pelajaran dari kasus nyata (wallet 3xxFnWrr… & HsJdNRDP… di token grafik tangga):
// "profit" yang belum dicairkan BUKAN bukti kepintaran. Wallet yang memompa harga
// sendiri akan terlihat sangat untung di atas kertas, padahal dia belum menjual
// sepeser pun — dan begitu dia menjual, kitalah yang jadi korban.
// Karena itu wallet hanya lolos kalau punya bukti NYATA: pernah menjual, profit
// sudah dicairkan, modal bukan debu, dan riwayatnya panjang.

export function klasifikasiGaya(stats: WalletStatsGmgn): string {
  const cfg = getConfig();
  if ((stats.txPerHari ?? 0) > cfg.walletPantau.maxTxPerHariBot) return "BOT";
  if ((stats.avgHoldDetik ?? 0) >= 24 * 3600) return "HOLDER";
  if (stats.avgHoldDetik !== null && stats.avgHoldDetik < 4 * 3600) return "FLIPPER";
  return "AUTO";
}

export interface HasilSaring {
  lolos: boolean;
  alasan: string;
}

/** Penyaring kualitas wallet — mengembalikan alasan penolakan yang jelas. */
export function saringWallet(stats: WalletStatsGmgn, diToken: TraderStat | null): HasilSaring {
  const cfg = getConfig();
  const beli = stats.buys30d ?? 0;
  const jual = stats.sells30d ?? 0;
  const modal = stats.boughtCostUsd ?? 0;
  const realized = stats.realizedProfitUsd ?? 0;

  // 1) Wallet debu / kosong — tidak punya rekam jejak sama sekali.
  //    (Kasus HsJdNRDP…: 1 beli, 0 jual, modal $0,00004 — wallet baru untuk bundel.)
  if (modal < cfg.walletPantau.minModalHistorisUsd) {
    return { lolos: false, alasan: `wallet debu (total modal historis hanya $${modal.toFixed(2)})` };
  }
  if (beli < cfg.walletPantau.minTransaksiBeli) {
    return { lolos: false, alasan: `riwayat terlalu pendek (${beli} pembelian, minimal ${cfg.walletPantau.minTransaksiBeli})` };
  }

  // 2) BELUM PERNAH MENJUAL = profitnya masih di atas kertas, bukan bukti keahlian.
  if (jual < cfg.walletPantau.minTransaksiJual) {
    return { lolos: false, alasan: `belum terbukti mencairkan profit (${jual} penjualan)` };
  }

  // 3) Profit terealisasi harus positif — bukan sekadar "unrealized".
  if (realized <= 0) {
    return { lolos: false, alasan: "profit terealisasi tidak positif (untungnya baru di atas kertas)" };
  }

  // 4) Bot scalper — winrate tinggi tapi cuma mesin, tidak bisa jadi acuan.
  if ((stats.txPerHari ?? 0) > cfg.walletPantau.maxTxPerHariBot) {
    return { lolos: false, alasan: `bot scalper (${(stats.txPerHari ?? 0).toFixed(0)} transaksi/hari)` };
  }

  // 5) Winrate: kalau datanya ADA harus memenuhi ambang. Kalau TIDAK ADA, jangan
  //    dianggap lulus — pakai rasio PnL terealisasi sebagai pengganti.
  if (stats.winratePct !== null) {
    if (stats.winratePct < cfg.walletPantau.minWinratePct) {
      return { lolos: false, alasan: `winrate ${stats.winratePct.toFixed(0)}% di bawah ${cfg.walletPantau.minWinratePct}%` };
    }
  } else if ((stats.realizedPnlRatio ?? 0) <= 0) {
    return { lolos: false, alasan: "tidak ada data winrate dan rasio PnL tidak positif" };
  }

  // 6) Perilaku di token ini: kalau dia belum menjual sedikit pun di token yang
  //    sedang terbang, dia belum membuktikan apa-apa di sini.
  if (diToken && (diToken.sellTx ?? 0) === 0 && (diToken.buyTx ?? 0) <= 2) {
    return { lolos: false, alasan: "di token ini hanya membeli sekali dan belum menjual (pola pemompa)" };
  }

  return { lolos: true, alasan: "lolos semua saringan" };
}

let sedangJalan = false;

export async function runWalletScout(maxToken = 3): Promise<{ diperiksa: number; kandidatBaru: number; ditolak: number }> {
  if (sedangJalan) return { diperiksa: 0, kandidatBaru: 0, ditolak: 0 };
  sedangJalan = true;
  try {
    const cfg = getConfig();
    const risers = findRecentRisers(150, maxToken);
    if (risers.length === 0) {
      logger.debug("Wallet scout: belum ada pemenang 24 jam terakhir.");
      return { diperiksa: 0, kandidatBaru: 0, ditolak: 0 };
    }

    const sudahAda = new Set(listWalletWatch(false).map((w) => `${w.chain}:${w.address}`));
    let diperiksa = 0;
    let kandidatBaru = 0;
    let ditolak = 0;
    const temuan: string[] = [];

    for (const r of risers) {
      // --- Kenaikan tidak masuk akal (mis. +1.388.196.024.483%) = harga awal
      //     hampir nol / dimanipulasi, bukan pemenang sungguhan. ---
      if (r.risePct > cfg.walletPantau.maxKenaikanWajarPct) {
        logger.info(
          `Scout: lewati $${r.symbol ?? "?"} — kenaikan +${Math.round(r.risePct).toLocaleString("en")}% tidak masuk akal (harga awal ~nol/manipulasi).`,
        );
        continue;
      }

      // --- Tolak token GRAFIK TANGGA: kenaikannya dibuat-buat, "pemenang"-nya
      //     adalah si pemompa sendiri. Jangan panen wallet dari sini. ---
      const row = getTokenByAddress(r.chain, r.address);
      if (row?.pair_address) {
        const candles = await fetchOhlcv(r.chain as Chain, row.pair_address, "minute", 15, 60);
        const ta = analyze(candles, row.price_usd);
        if (ta.grafikTangga) {
          logger.info(`Scout: lewati $${r.symbol ?? "?"} — grafik tangga (kenaikan dibuat-buat).`);
          continue;
        }
      }

      const tt = await fetchTopTraders(r.chain as Chain, r.address);
      if (!tt.dataAda) continue;

      const calon = tt.traders
        .filter((t) => (t.profit ?? 0) > 100 && t.address && !sudahAda.has(`${r.chain}:${t.address}`))
        .sort((a, b) => (b.profit ?? 0) - (a.profit ?? 0))
        .slice(0, 5);

      // --- Deteksi wallet terkoordinasi: banyak "pemenang" di token yang sama
      //     yang sama-sama belum menjual = satu orang dengan banyak wallet. ---
      const belumJual = calon.filter((c) => (c.sellTx ?? 0) === 0).length;
      if (belumJual >= 2) {
        logger.info(
          `Scout: lewati $${r.symbol ?? "?"} — ${belumJual} top trader belum menjual sama sekali (indikasi wallet terkoordinasi).`,
        );
        ditolak += calon.length;
        continue;
      }

      for (const c of calon) {
        const stats = await fetchWalletStats(r.chain as Chain, c.address);
        diperiksa++;
        if (!stats) continue;

        const saring = saringWallet(stats, c);
        if (!saring.lolos) {
          ditolak++;
          logger.debug(`Scout tolak ${c.address.slice(0, 6)}…: ${saring.alasan}`);
          continue;
        }

        const gaya = klasifikasiGaya(stats);
        const label = `riset: top trader $${r.symbol ?? "?"} (+${Math.round(r.risePct)}%)`;
        const ok = addWalletCandidate(
          r.chain,
          c.address,
          label,
          gaya,
          JSON.stringify({ ...stats, raw: undefined, profitDiTokenIni: c.profit }),
        );
        if (ok) {
          sudahAda.add(`${r.chain}:${c.address}`);
          kandidatBaru++;
          temuan.push(
            `${c.address.slice(0, 6)}… (${gaya}, ${stats.sells30d ?? 0} penjualan, profit cair $${Math.round(stats.realizedProfitUsd ?? 0).toLocaleString("en")}) dari $${r.symbol ?? "?"}`,
          );
        }
      }
    }

    if (kandidatBaru > 0) {
      logger.info(`Wallet scout: ${kandidatBaru} kandidat lolos, ${ditolak} ditolak saringan.`);
      notify(
        `🔍 Riset wallet: ${kandidatBaru} kandidat LOLOS saringan (${ditolak} ditolak):\n` +
          temuan.map((t) => `• ${t}`).join("\n") +
          `\nBuka dashboard → tab Wallet untuk mengaktifkan.`,
      );
    } else if (ditolak > 0) {
      logger.info(`Wallet scout: 0 lolos, ${ditolak} wallet ditolak saringan anti-scammer.`);
    }
    return { diperiksa, kandidatBaru, ditolak };
  } finally {
    sedangJalan = false;
  }
}
