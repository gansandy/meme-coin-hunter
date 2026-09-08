import { getConfig } from "../config.js";
import {
  closePosition,
  getOrder,
  getPosition,
  getProposal,
  getTokenById,
  insertOrder,
  insertPosition,
  listOpenPositions,
  listPendingOrders,
  setOrderStatus,
  updatePositionHighestPrice,
  updatePositionSl,
  updatePositionTp,
  upsertToken,
  type PositionRow,
  type ProposalRow,
} from "../db/repos.js";
import type { TradePlan, PlanTp } from "../engine/strategy.js";
import { executeBuy, executeSell } from "../exec/paperExecutor.js";
import { onPositionClosed, currentStakeUsd } from "../engine/staking.js";
import { creditEarlyHoldersForToken } from "../engine/walletrep.js";
import { lockToVault } from "./portfolio.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { fetchTopTraders } from "../collectors/gmgnOpen.js";
import { listWalletWatch, getMaxSnapshotLiquidity } from "../db/repos.js";
import { screenerFor } from "../config.js";
import { deteksiDistribusi } from "../engine/risk.js";
import { kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";

// Manajer posisi: aktivasi proposal → posisi + order; loop pemantauan harga →
// fill limit/SL/TP dari harga live + backfill candle 1 menit; deteksi rug jujur.

export function activateProposal(proposal: ProposalRow): PositionRow | null {
  const plan = JSON.parse(proposal.plan_json) as TradePlan;
  const token = getTokenById(proposal.token_id);
  if (!token) return null;

  const cfg = getConfig();
  const open = listOpenPositions();
  if (open.length >= cfg.strategi.maxPosisiTerbuka) {
    notify(`⚠️ Proposal ${token.symbol ?? token.address} tidak diaktifkan: posisi terbuka sudah ${open.length}/${cfg.strategi.maxPosisiTerbuka}.`);
    return null;
  }
  if (open.some((p) => p.token_id === token.id)) {
    return null; // sudah ada posisi token ini
  }

  const pos = insertPosition({
    tokenId: token.id,
    proposalId: proposal.id,
    capitalUsd: plan.capitalUsd,
    slPct: plan.slPct,
    tpJson: JSON.stringify(plan.tps.map((tp) => ({ ...tp, done: false }))),
    trailingPct: plan.trailingPct,
    progressionStep: 0,
  });

  for (const rung of plan.rungs) {
    if (rung.tipe === "market") {
      const price = token.price_usd ?? plan.hargaSaatRencana;
      const order = insertOrder({
        positionId: pos.id,
        kind: "MARKET",
        rungLabel: rung.label,
        side: "BUY",
        targetPrice: null,
        usdAmount: rung.usdAmount,
        sellFraction: null,
        expiresAt: null,
      });
      const fill = executeBuy(getPosition(pos.id)!, order, price, rung.usdAmount, rung.label);
      setOrderStatus(order.id, fill ? "FILLED" : "CANCELLED");
    } else {
      insertOrder({
        positionId: pos.id,
        kind: "LIMIT_SUPPORT",
        rungLabel: rung.label,
        side: "BUY",
        targetPrice: rung.targetPrice,
        usdAmount: rung.usdAmount,
        sellFraction: null,
        expiresAt: plan.expiresAtMs,
      });
    }
  }

  // Terapkan SL struktural bila lebih ketat masuk akal (pakai yang LEBIH TINGGI antara SL% dan struktural agar keluar lebih cepat saat jebol)
  const withFills = getPosition(pos.id)!;
  if (plan.slStrukturalPrice !== null && withFills.avg_entry_price) {
    const slPctPrice = withFills.avg_entry_price * (1 - plan.slPct / 100);
    updatePositionSl(pos.id, Math.max(plan.slStrukturalPrice, slPctPrice));
  }

  logger.info(`Posisi #${pos.id} dibuka untuk ${token.symbol ?? token.address} (modal $${plan.capitalUsd})`);

  // Catat wallet pantauan yang sedang pegang token ini + jumlah barangnya —
  // dipakai penjaga posisi: kalau mereka buang, kita harus tahu SEBELUM terlambat.
  void (async () => {
    try {
      const watch = listWalletWatch().filter((w) => w.chain === token.chain);
      if (watch.length === 0) return;
      const tt = await fetchTopTraders(token.chain as Chain, token.address);
      if (!tt.dataAda) return;
      const dipegang = tt.traders
        .filter((t) => watch.some((w) => w.address === t.address) && t.masihHold)
        .map((t) => ({ address: t.address, usd: t.usdValue ?? 0 }));
      if (dipegang.length > 0) {
        kvSetJson(`poswatch_${pos.id}`, dipegang);
        logger.info(`Posisi #${pos.id}: ${dipegang.length} wallet pantauan ikut pegang — dijaga.`);
      }
    } catch {}
  })();

  return getPosition(pos.id)!;
}

// Penjaga: cek apakah wallet pantauan yang ikut pegang sudah mulai buang barang.
async function checkWalletExit(positionId: number): Promise<void> {
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN" || pos.tokens_qty <= 0) return;
  const dipegang = kvGetJson<Array<{ address: string; usd: number }>>(`poswatch_${positionId}`, []);
  if (dipegang.length === 0) return;
  if (kvGet(`poswatch_alerted_${positionId}`) !== null) return;

  const token = getTokenById(pos.token_id);
  if (!token) return;
  const tt = await fetchTopTraders(token.chain as Chain, token.address);
  if (!tt.dataAda) return;

  const byAddr = new Map(tt.traders.map((t) => [t.address, t]));
  const sudahJual = dipegang.filter((d) => {
    const now = byAddr.get(d.address);
    if (!now) return true; // hilang dari daftar = sudah keluar
    return !now.masihHold || (now.usdValue ?? 0) < d.usd * 0.5; // buang >50%
  });

  if (sudahJual.length === 0) return;
  kvSet(`poswatch_alerted_${positionId}`, "1");
  const cfg = getConfig();
  const nama = token.symbol ?? "?";
  if (cfg.walletPantau.autoJualIkutWallet) {
    executeSell(pos, null, token.price_usd ?? 0, 1, "IKUT_WALLET");
    cancelPendingForPosition(positionId);
    finishPosition(positionId, "CLOSED", "Wallet pantauan jual — ikut keluar");
    notify(`🚨 $${nama}: ${sudahJual.length} wallet pantauan BUANG barang → posisi DIJUAL otomatis (jangan keduluan dia).`);
  } else {
    notify(
      `🚨 $${nama}: ${sudahJual.length} wallet pantauan mulai BUANG barangnya!\n` +
        `Pertimbangkan jual sekarang — jangan sampai keduluan. (Auto-jual bisa diaktifkan: walletPantau.autoJualIkutWallet)`,
    );
  }
}

// ---- Loop pemantauan (dipanggil scheduler tiap ~45 detik) ----
export async function monitorTick(): Promise<void> {
  const open = listOpenPositions();
  const pending = listPendingOrders();
  if (open.length === 0 && pending.length === 0) return;

  // 1) Refresh harga token terkait (batch per chain via DexScreener)
  const tokenIds = new Set<number>([...open.map((p) => p.token_id), ...pending.map((o) => getPosition(o.position_id)?.token_id ?? -1)]);
  tokenIds.delete(-1);
  const byChain = new Map<Chain, string[]>();
  const idByAddr = new Map<string, number>();
  for (const id of tokenIds) {
    const t = getTokenById(id);
    if (!t) continue;
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
    idByAddr.set(`${t.chain}:${t.address}`, id);
  }
  for (const [chain, addrs] of byChain) {
    const fresh = await fetchPairsForTokens(chain, addrs);
    for (const f of fresh) {
      upsertToken({ ...f, source: undefined });
    }
  }

  // 2) Proses tiap posisi terbuka (+ penjaga wallet pantauan)
  for (const p of open) {
    try {
      await processPosition(p.id);
      await checkWalletExit(p.id); // hasil top-traders di-cache 5 menit, hemat API
    } catch (err) {
      logger.warn({ err: String(err), positionId: p.id }, "processPosition gagal");
    }
  }

  // 3) POSISI ZOMBIE: terbuka tapi tidak pernah terisi & tidak ada order menunggu.
  //    Contoh nyata: posisi KURO menganggur 35 jam dengan qty 0 karena semua rung
  //    limit-nya kedaluwarsa tanpa tersentuh. Tutup otomatis agar slot posisi bebas.
  for (const p of listOpenPositions()) {
    if (p.tokens_qty > 0) continue;
    const adaPending = listPendingOrders(p.id).length > 0;
    if (adaPending) continue;
    const t = getTokenById(p.token_id);
    closePosition(p.id, "CLOSED", "Tidak pernah terisi — semua order kedaluwarsa");
    notify(
      `⌛ Posisi $${t?.symbol ?? "?"} ditutup: harga tidak pernah turun ke level order. ` +
        `Modal $${p.capital_usd} tidak pernah keluar — slot posisi dibebaskan.`,
    );
  }

  // 4) Ladder kedaluwarsa
  const now = Date.now();
  for (const o of listPendingOrders()) {
    if (o.expires_at !== null && o.expires_at < now) {
      setOrderStatus(o.id, "EXPIRED");
      const pos = getPosition(o.position_id);
      const t = pos ? getTokenById(pos.token_id) : undefined;
      notify(`⌛ Rung ${o.rung_label} untuk ${t?.symbol ?? "?"} kedaluwarsa (tidak tersentuh) — modal tetap aman di kas.`);
    }
  }
}

async function processPosition(positionId: number): Promise<void> {
  const cfg = getConfig();
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN") return;
  const token = getTokenById(pos.token_id);
  if (!token) return;
  const price = token.price_usd;
  if (!price || price <= 0) return;

  // --- Deteksi RUG: pakai ambang YANG SAMA dengan deteksi level token, yaitu
  //     likuiditas anjlok >80% DARI PUNCAKNYA SENDIRI. Sebelumnya di sini dipakai
  //     ambang global (likuiditasMinUsd × 0,2) sehingga token yang sudah ditandai
  //     RUGGED tetap dipegang posisinya — persis yang terjadi pada MACRODUCK. ---
  const liq = token.liquidity_usd ?? null;
  const puncakLiq = getMaxSnapshotLiquidity(token.id);
  const rugByLiqDrop = liq !== null && puncakLiq !== null && puncakLiq > 0 && liq < puncakLiq * 0.2;
  const rugByLiqAbsolut = liq !== null && liq < screenerFor(token.chain).likuiditasMinUsd * 0.2;
  const rugByStatus = token.status === "RUGGED";
  const rugByPrice = pos.avg_entry_price !== null && price < pos.avg_entry_price * 0.1;
  if ((rugByLiqDrop || rugByLiqAbsolut || rugByStatus || rugByPrice) && pos.tokens_qty > 0) {
    executeSell(pos, null, price, 1, "RUG");
    cancelPendingForPosition(pos.id);
    const alasan = rugByPrice
      ? "Harga hancur -90% (rug)"
      : rugByLiqDrop
        ? `Likuiditas anjlok ${Math.round((1 - liq! / puncakLiq!) * 100)}% dari puncak (rug)`
        : "Likuiditas ditarik (rug)";
    finishPosition(pos.id, "RUG", alasan);
    return;
  }

  // --- THESIS STOP: alasan masuk sudah rusak → keluar tanpa menunggu stop-loss.
  //     (Prinsip O6 user; dipicu oleh kasus MACRODUCK yang rug 80 menit setelah entry) ---
  if (pos.tokens_qty > 0) {
    const alasanRusak: string[] = [];

    // 1) Fase distribusi: holder berhenti bertambah tapi volume melonjak
    const dist = deteksiDistribusi(token.id);
    if (dist.terdeteksi) alasanRusak.push(dist.alasan!);

    // 2) Turnover ekstrem: volume 24 jam berkali-kali lipat likuiditas
    const turnover = liq && liq > 0 ? (token.vol24h_usd ?? 0) / liq : 0;
    if (turnover >= 25) alasanRusak.push(`Turnover ${turnover.toFixed(0)}× likuiditas — pola sebelum LP ditarik`);

    // 3) Likuiditas menyusut tajam dari puncak (belum sampai ambang rug penuh)
    if (liq !== null && puncakLiq !== null && puncakLiq > 0 && liq < puncakLiq * 0.5) {
      alasanRusak.push(`Likuiditas turun ${Math.round((1 - liq / puncakLiq) * 100)}% dari puncak`);
    }

    if (alasanRusak.length > 0) {
      executeSell(pos, null, price, 1, "THESIS_STOP");
      cancelPendingForPosition(pos.id);
      finishPosition(pos.id, "CLOSED", `Thesis stop: ${alasanRusak[0]}`);
      notify(
        `🛑 $${token.symbol ?? "?"}: ALASAN MASUK RUSAK — posisi ditutup sebelum stop-loss.\n` +
          alasanRusak.map((a) => `• ${a}`).join("\n"),
      );
      return;
    }
  }

  // --- Ambil candle 1 menit untuk deteksi sentuhan limit/SL di antara polling ---
  let lowSince: number | null = null;
  let highSince: number | null = null;
  if (token.pair_address) {
    const candles = await fetchOhlcv(token.chain as Chain, token.pair_address, "minute", 1, 5);
    if (candles.length > 0) {
      lowSince = Math.min(...candles.map((c) => c.low));
      highSince = Math.max(...candles.map((c) => c.high));
    }
  }
  const effLow = lowSince !== null ? Math.min(lowSince, price) : price;
  const effHigh = highSince !== null ? Math.max(highSince, price) : price;

  // --- Isi limit support yang tersentuh ---
  for (const o of listPendingOrders(pos.id)) {
    if (o.kind === "LIMIT_SUPPORT" && o.target_price !== null && effLow <= o.target_price) {
      const fill = executeBuy(getPosition(pos.id)!, o, o.target_price, o.usd_amount ?? 0, o.rung_label ?? "SUPPORT");
      setOrderStatus(o.id, fill ? "FILLED" : "CANCELLED");
      if (fill) {
        const updated = getPosition(pos.id)!;
        notify(
          `🟢 Rung ${o.rung_label} TERISI untuk $${token.symbol ?? "?"} @ ${fill.price.toPrecision(4)}\n` +
            `Rata-rata entry baru: ${updated.avg_entry_price?.toPrecision(4)} | SL baru: ${updated.sl_price?.toPrecision(4) ?? "-"}`,
        );
      }
    }
  }

  // --- Update highest & trailing ---
  const cur = getPosition(pos.id)!;
  if (cur.highest_price === null || effHigh > cur.highest_price) {
    updatePositionHighestPrice(cur.id, effHigh);
  }
  // --- TRAILING PENGUNCI PROFIT ---
  // Aturan: trailing baru aktif setelah untung >= trailingAktifSetelahPct, dan SL
  // tidak boleh turun di bawah "lantai profit" (harga masuk + kunciProfitMinPct).
  // Hasilnya: begitu posisi pernah untung cukup, harga turun pun kita TETAP PROFIT.
  const highest = Math.max(cur.highest_price ?? 0, effHigh);
  if (cur.trailing_pct !== null && cur.avg_entry_price !== null) {
    const untungPuncakPct = ((highest - cur.avg_entry_price) / cur.avg_entry_price) * 100;
    if (untungPuncakPct >= cfg.strategi.trailingAktifSetelahPct) {
      const lantaiProfit = cur.avg_entry_price * (1 + cfg.strategi.kunciProfitMinPct / 100);
      const trailSl = Math.max(highest * (1 - cur.trailing_pct / 100), lantaiProfit);
      if (cur.sl_price === null || trailSl > cur.sl_price) {
        const pertamaKali = (cur.sl_price ?? 0) < lantaiProfit;
        updatePositionSl(cur.id, trailSl);
        if (pertamaKali) {
          notify(
            `🔒 $${token.symbol ?? "?"}: profit TERKUNCI. Puncak +${untungPuncakPct.toFixed(0)}%, ` +
              `stop dinaikkan ke ${trailSl.toPrecision(4)} (minimal +${cfg.strategi.kunciProfitMinPct}% dari harga masuk). ` +
              `Turun pun posisi ini tetap untung.`,
          );
        }
      }
    }
  }

  // --- Stop loss ---
  const after = getPosition(pos.id)!;
  if (after.sl_price !== null && effLow <= after.sl_price && after.tokens_qty > 0) {
    // isi di harga SL (dengan slippage di executor) — kecuali rug, sudah ditangani di atas
    executeSell(after, null, Math.min(after.sl_price, price), 1, "SL");
    cancelPendingForPosition(after.id);
    finishPosition(after.id, "CLOSED", "Stop-loss");
    return;
  }

  // --- Take profit bertingkat ---
  if (after.avg_entry_price !== null && after.tokens_qty > 0 && after.tp_json) {
    const tps = JSON.parse(after.tp_json) as Array<PlanTp & { done: boolean }>;
    let changed = false;
    for (const tp of tps) {
      if (tp.done) continue;
      const target = after.avg_entry_price * (1 + tp.naikPct / 100);
      if (effHigh >= target) {
        const sellPrice = Math.max(price, target * 0.98);
        const fill = executeSell(getPosition(after.id)!, null, sellPrice, tp.jualPorsi, `TP+${tp.naikPct}%`);
        tp.done = true;
        changed = true;
        if (fill) {
          notify(
            `🎯 TP +${tp.naikPct}% tercapai untuk $${token.symbol ?? "?"} — jual ${(tp.jualPorsi * 100).toFixed(0)}% → $${fill.usd.toFixed(2)}`,
          );
        }
      }
    }
    if (changed) updatePositionTp(after.id, JSON.stringify(tps));

    const fin = getPosition(after.id)!;
    const semuaTpSelesai = (JSON.parse(fin.tp_json ?? "[]") as Array<{ done: boolean }>).every((t) => t.done);
    const nilaiSisa = fin.tokens_qty * price;
    if ((semuaTpSelesai && nilaiSisa < 1) || (fin.tokens_qty > 0 && nilaiSisa < 0.5)) {
      if (fin.tokens_qty > 0) executeSell(fin, null, price, 1, "SISA");
      cancelPendingForPosition(fin.id);
      finishPosition(fin.id, "CLOSED", "Take-profit selesai");
    }
  }
}

export function cancelPendingForPosition(positionId: number): void {
  for (const o of listPendingOrders(positionId)) {
    setOrderStatus(o.id, "CANCELLED");
  }
}

export function finishPosition(positionId: number, status: "CLOSED" | "RUG", reason: string): void {
  const pos = getPosition(positionId);
  if (!pos) return;
  closePosition(positionId, status, reason);
  // Rekam jejak wallet: early holder token yang me-rug kita diberi catatan buruk
  if (status === "RUG") void creditEarlyHoldersForToken(pos.token_id, "rug");
  const done = getPosition(positionId)!;
  const token = getTokenById(done.token_id);
  const pnl = done.realized_pnl_usd;

  const prog = onPositionClosed(pnl);
  if (prog.vaultLockUsd > 0) lockToVault(prog.vaultLockUsd);

  const emoji = status === "RUG" ? "💀" : pnl >= 0 ? "✅" : "🔻";
  notify(
    `${emoji} Posisi $${token?.symbol ?? "?"} DITUTUP (${reason}) — PnL: ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}\n` +
      `${prog.keterangan ? prog.keterangan + "\n" : ""}Dibuka ${formatJakarta(done.opened_at)}, modal $${done.capital_usd}.`,
  );
}

// Jual manual (tombol Telegram)
export function manualSell(positionId: number, fraction: number): boolean {
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN" || pos.tokens_qty <= 0) return false;
  const token = getTokenById(pos.token_id);
  const price = token?.price_usd;
  if (!price) return false;
  executeSell(pos, null, price, fraction, "MANUAL");
  const after = getPosition(positionId)!;
  if (after.tokens_qty * price < 0.5) {
    cancelPendingForPosition(positionId);
    finishPosition(positionId, "CLOSED", "Jual manual");
  }
  return true;
}

// Stop darurat: batalkan semua order pending; opsional jual semua posisi.
export function emergencyStop(jualSemua: boolean): string {
  let cancelled = 0;
  for (const o of listPendingOrders()) {
    setOrderStatus(o.id, "CANCELLED");
    cancelled++;
  }
  let sold = 0;
  if (jualSemua) {
    for (const p of listOpenPositions()) {
      const t = getTokenById(p.token_id);
      if (t?.price_usd && p.tokens_qty > 0) {
        executeSell(p, null, t.price_usd, 1, "DARURAT");
        finishPosition(p.id, "CLOSED", "Stop darurat");
        sold++;
      }
    }
  }
  return `Stop darurat: ${cancelled} order dibatalkan${jualSemua ? `, ${sold} posisi dijual` : ""}.`;
}
