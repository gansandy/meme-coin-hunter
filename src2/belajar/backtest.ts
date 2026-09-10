import { getConfig } from "../config.js";
import { biayaTetapPerTxUsd } from "../dagang/biaya.js";
import { listRecentTokens, type TokenRow } from "../db/repos.js";
import { fetchOhlcv, fetchTrendingPools, fetchNewPools } from "../collectors/geckoterminal.js";
import type { Candle, Chain } from "../collectors/types.js";
import { analyze } from "../keputusan/ta.js";
import { buildPlan, type StrategiConfig, type TradePlan } from "../dagang/strategi.js";
import { logger } from "../util/logger.js";

// BACKTEST: uji strategi ladder/SL/TP pada candle beberapa hari terakhir,
// tanpa menunggu paper trading berminggu-minggu.
//
// JUJUR TENTANG BATASNYA: data historis gratis hanya tersedia untuk HARGA (OHLCV).
// Data holder/keamanan/narasi tidak punya riwayat → backtest ini menguji mesin
// TEKNIKAL (entry di support, offset "ditembus 1 level", SL, TP, progresi modal),
// BUKAN kualitas screening holder. Anggap hasilnya validasi mekanik, bukan janji profit.

export interface BacktestTrade {
  symbol: string;
  chain: string;
  entryTs: number;
  exitTs: number;
  invested: number;
  pnlUsd: number;
  pnlPct: number; // terhadap modal penuh posisi
  exitReason: string;
  rungsFilled: string[];
}

export interface VariantResult {
  nama: string;
  trades: BacktestTrade[];
  totalPnlUsd: number;
  winRate: number | null;
  profitFactor: number | null;
  maxDrawdownUsd: number;
  rugs: number;
  // simulasi progresi modal ala Genting di atas urutan trade kronologis
  progresi: { ekuitasAkhir: number; brankas: number; bidTerbesar: number };
}

export interface BacktestReport {
  dibuatPada: number;
  jumlahToken: number;
  variants: VariantResult[];
  catatan: string[];
}

interface SimPos {
  invested: number;
  qty: number;
  avg: number;
  sl: number | null;
  slStruktural: number | null;
  realized: number;
  tps: Array<{ naikPct: number; jualPorsi: number; done: boolean }>;
  pendingRungs: Array<{ label: string; target: number; usd: number; expiresBar: number }>;
  filled: string[];
}

function feePct(): number {
  const p = getConfig().paper;
  return p.feeDexPct + p.feeGmgnPct;
}

function buyFill(pos: SimPos, priceRaw: number, usd: number, isLimit: boolean, chain?: string): void {
  const cfg = getConfig();
  const slip = isLimit ? 0.3 : cfg.paper.slippageDasarPct + 1; // impact ~1% (likuiditas historis tidak ada)
  const price = priceRaw * (1 + slip / 100);
  const fee = (usd * feePct()) / 100 + biayaTetapPerTxUsd(chain); // 10 Sep 2026: biaya tetap per chain
  const qty = Math.max(0, usd - fee) / price;
  pos.avg = pos.qty + qty > 0 ? (pos.qty * pos.avg + qty * price) / (pos.qty + qty) : price;
  pos.qty += qty;
  pos.invested += usd;
  const slPct = pos.avg * (1 - cfg.strategi.stopLossPct / 100);
  pos.sl = pos.slStruktural !== null ? Math.max(pos.slStruktural, slPct) : slPct;
}

function sellFill(pos: SimPos, priceRaw: number, fraction: number, chain?: string): number {
  const cfg = getConfig();
  const qty = pos.qty * fraction;
  const price = priceRaw * (1 - (cfg.paper.slippageDasarPct + 1) / 100);
  const gross = qty * price;
  const fee = (gross * feePct()) / 100 + biayaTetapPerTxUsd(chain); // 10 Sep 2026: biaya tetap per chain
  const net = Math.max(0, gross - fee);
  pos.realized += net - pos.avg * qty;
  pos.qty -= qty;
  return net;
}

function simulateToken(
  token: { symbol: string; chain: string },
  candles: Candle[],
  strategi: Partial<StrategiConfig>,
): BacktestTrade | null {
  const cfg = getConfig();
  const WARMUP = 36; // 36 bar × 5 menit = 3 jam data sebelum keputusan entry
  if (candles.length < WARMUP + 12) return null;

  const decisionBar = candles[WARMUP - 1]!;
  const ta = analyze(candles.slice(0, WARMUP), decisionBar.close);
  if (ta.structure === "BEARISH") return null; // aturan hidup: jangan lawan struktur

  const plan: TradePlan = buildPlan(decisionBar.close, ta, cfg.strategi.modalPerPosisiUsd, strategi, null, token.chain);
  if (plan.rungs.length === 0) return null;

  const barsPerJam = 12;
  const expiryBars = WARMUP + cfg.strategi.kedaluwarsaLadderJam * barsPerJam;
  const pos: SimPos = {
    invested: 0,
    qty: 0,
    avg: 0,
    sl: null,
    slStruktural: plan.slStrukturalPrice,
    realized: 0,
    tps: plan.tps.map((tp) => ({ ...tp, done: false })),
    pendingRungs: [],
    filled: [],
  };

  for (const r of plan.rungs) {
    if (r.tipe === "market") {
      buyFill(pos, decisionBar.close, r.usdAmount, false, token.chain);
      pos.filled.push(r.label);
    } else if (r.targetPrice !== null) {
      pos.pendingRungs.push({ label: r.label, target: r.targetPrice, usd: r.usdAmount, expiresBar: expiryBars });
    }
  }

  let exitReason = "AKHIR_DATA";
  let exitTs = candles[candles.length - 1]!.ts;

  for (let i = WARMUP; i < candles.length; i++) {
    const bar = candles[i]!;

    // 1) limit rung tersentuh (urutan sama dengan live: beli dulu, baru cek SL)
    pos.pendingRungs = pos.pendingRungs.filter((r) => {
      if (i > r.expiresBar) return false; // kedaluwarsa
      if (bar.low <= r.target) {
        buyFill(pos, r.target, r.usd, true, token.chain);
        pos.filled.push(r.label);
        return false;
      }
      return true;
    });

    if (pos.qty <= 0) continue;

    // 2) rug: harga hancur -90% dari rata-rata entry → keluar di close (bukan di SL)
    if (bar.low <= pos.avg * 0.1) {
      sellFill(pos, bar.close, 1, token.chain);
      exitReason = "RUG";
      exitTs = bar.ts;
      break;
    }

    // 3) stop loss
    if (pos.sl !== null && bar.low <= pos.sl) {
      sellFill(pos, pos.sl, 1, token.chain);
      exitReason = "SL";
      exitTs = bar.ts;
      break;
    }

    // 4) take profit bertingkat
    for (const tp of pos.tps) {
      if (tp.done) continue;
      const target = pos.avg * (1 + tp.naikPct / 100);
      if (bar.high >= target) {
        sellFill(pos, target * 0.98, tp.jualPorsi, token.chain);
        tp.done = true;
      }
    }
    if (pos.tps.every((t) => t.done) && pos.qty * bar.close < 1) {
      if (pos.qty > 0) sellFill(pos, bar.close, 1, token.chain);
      exitReason = "TP_SELESAI";
      exitTs = bar.ts;
      break;
    }
  }

  // Posisi masih terbuka di akhir data → tutup mark-to-market (jujur soal sisa)
  if (pos.qty > 0) {
    sellFill(pos, candles[candles.length - 1]!.close, 1, token.chain);
  }
  if (pos.invested === 0) return null;

  return {
    symbol: token.symbol,
    chain: token.chain,
    entryTs: decisionBar.ts,
    exitTs,
    invested: pos.invested,
    pnlUsd: Math.round(pos.realized * 100) / 100,
    pnlPct: Math.round((pos.realized / cfg.strategi.modalPerPosisiUsd) * 10000) / 100,
    exitReason,
    rungsFilled: pos.filled,
  };
}

function aggregate(nama: string, trades: BacktestTrade[]): VariantResult {
  const cfg = getConfig();
  const wins = trades.filter((t) => t.pnlUsd > 0);
  const losses = trades.filter((t) => t.pnlUsd <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlUsd, 0));

  // drawdown dari kurva ekuitas kronologis
  let eq = 0;
  let peak = 0;
  let maxDd = 0;
  const kronologis = [...trades].sort((a, b) => a.entryTs - b.entryTs);
  for (const t of kronologis) {
    eq += t.pnlUsd;
    peak = Math.max(peak, eq);
    maxDd = Math.max(maxDd, peak - eq);
  }

  // progresi modal ala Genting di atas urutan hasil yang sama
  const pm = cfg.progresiModal;
  let step = 0;
  let streak = 0;
  let kas = cfg.paper.saldoAwalUsd;
  let brankas = 0;
  let bidTerbesar = 0;
  for (const t of kronologis) {
    const stake = pm.aktif ? pm.modalDasarUsd * Math.pow(pm.kelipatanSetelahMenang, step) : cfg.strategi.modalPerPosisiUsd;
    bidTerbesar = Math.max(bidTerbesar, stake);
    const pnlScaled = (t.pnlUsd / cfg.strategi.modalPerPosisiUsd) * stake;
    kas += pnlScaled;
    if (pnlScaled > 0) {
      streak++;
      if (streak >= pm.maxLangkah) {
        if (pm.kunciProfit) {
          const lock = Math.min(pnlScaled, kas);
          kas -= lock;
          brankas += lock;
        }
        step = 0;
        streak = 0;
      } else {
        step++;
      }
    } else {
      step = 0;
      streak = 0;
    }
  }

  return {
    nama,
    trades,
    totalPnlUsd: Math.round((grossWin - grossLoss) * 100) / 100,
    winRate: trades.length > 0 ? Math.round((wins.length / trades.length) * 1000) / 10 : null,
    profitFactor: grossLoss > 0 ? Math.round((grossWin / grossLoss) * 100) / 100 : null,
    maxDrawdownUsd: Math.round(maxDd * 100) / 100,
    rugs: trades.filter((t) => t.exitReason === "RUG").length,
    progresi: {
      ekuitasAkhir: Math.round((kas + brankas) * 100) / 100,
      brankas: Math.round(brankas * 100) / 100,
      bidTerbesar,
    },
  };
}

export async function runBacktest(maxTokens = 12): Promise<BacktestReport> {
  const cfg = getConfig();
  const chains = (Object.entries(cfg.chains) as Array<[Chain, boolean]>).filter(([, on]) => on).map(([c]) => c);
  const catatan: string[] = [];

  // Universe: token yang pernah terpantau screener (paling realistis), fallback trending/new live
  let universe = listRecentTokens(300)
    .filter((t) => t.pair_address && chains.includes(t.chain as Chain))
    .filter((t) => (t.liquidity_usd ?? 0) >= cfg.screener.likuiditasMinUsd * 0.5)
    .sort((a, b) => (b.vol1h_usd ?? 0) - (a.vol1h_usd ?? 0));

  if (universe.length < 5) {
    catatan.push("Riwayat screener masih sedikit — universe diambil dari trending/new pools saat ini.");
    const fresh = (
      await Promise.all(chains.flatMap((c) => [fetchTrendingPools(c), fetchNewPools(c)]))
    ).flat();
    const seen = new Set<string>();
    universe = [];
    for (const f of fresh) {
      const key = `${f.chain}:${f.address}`;
      if (seen.has(key) || !f.pairAddress) continue;
      seen.add(key);
      universe.push({
        id: 0,
        chain: f.chain,
        address: f.address,
        pair_address: f.pairAddress,
        symbol: f.symbol ?? null,
        liquidity_usd: f.liquidityUsd ?? null,
        vol1h_usd: f.vol1hUsd ?? null,
      } as TokenRow);
    }
    universe.sort((a, b) => (b.vol1h_usd ?? 0) - (a.vol1h_usd ?? 0));
  }

  const picked = universe.slice(0, maxTokens);
  catatan.push(`Menguji ${picked.length} token dengan candle 5 menit (~3 hari terakhir).`);

  const variants: Array<{ nama: string; override: Partial<StrategiConfig> }> = [
    { nama: "Setelan sekarang (offset+undercut)", override: {} },
    { nama: "Tepat di S1 (tanpa offset/undercut)", override: { offsetSupportLevel: 0, undercutSupportPct: 0 } },
    {
      nama: "Semua market di awal (tanpa ladder)",
      override: { ladder: [{ porsi: 1, tipe: "market" as const }] },
    },
  ];

  const perVariant: BacktestTrade[][] = variants.map(() => []);

  for (const t of picked) {
    const candles = await fetchOhlcv(t.chain as Chain, t.pair_address!, "minute", 5, 1000);
    if (candles.length < 60) continue;
    for (let vi = 0; vi < variants.length; vi++) {
      const trade = simulateToken({ symbol: t.symbol ?? t.address.slice(0, 6), chain: t.chain }, candles, variants[vi]!.override);
      if (trade) perVariant[vi]!.push(trade);
    }
  }

  const report: BacktestReport = {
    dibuatPada: Date.now(),
    jumlahToken: picked.length,
    variants: variants.map((v, i) => aggregate(v.nama, perVariant[i]!)),
    catatan: [
      ...catatan,
      "Backtest hanya menguji sisi TEKNIKAL (harga). Filter holder/keamanan/narasi tidak ikut karena tidak ada data historisnya.",
      "Fill disimulasikan pesimis (slippage+fee), tapi hasil nyata tetap bisa lebih buruk.",
    ],
  };
  logger.info(`Backtest selesai: ${picked.length} token, ${report.variants.map((v) => `${v.nama}=$${v.totalPnlUsd}`).join(" | ")}`);
  return report;
}

export function formatReport(r: BacktestReport): string {
  const lines: string[] = [`🧪 *Backtest* (${r.jumlahToken} token, candle 5m ±3 hari)`];
  for (const v of r.variants) {
    lines.push("");
    lines.push(`*${v.nama}*`);
    lines.push(
      `Trade: ${v.trades.length} | Win rate: ${v.winRate ?? "-"}% | PF: ${v.profitFactor ?? "-"} | Rug: ${v.rugs}`,
    );
    lines.push(
      `PnL total: ${v.totalPnlUsd >= 0 ? "+" : ""}$${v.totalPnlUsd} | Drawdown maks: $${v.maxDrawdownUsd}`,
    );
    lines.push(
      `Dengan progresi modal: ekuitas akhir $${v.progresi.ekuitasAkhir} (brankas $${v.progresi.brankas}, bid terbesar $${v.progresi.bidTerbesar})`,
    );
  }
  lines.push("");
  for (const c of r.catatan) lines.push(`ℹ️ ${c}`);
  return lines.join("\n");
}
