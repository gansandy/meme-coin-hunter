import { getConfig, screenerFor } from "../config.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { fetchSecurity } from "../collectors/goplus.js";
import { fetchTokenInfo, fetchTopHoldersOpen, fetchTopTraders } from "../collectors/gmgnOpen.js";
import { fetchTopHoldersBirdeye } from "../collectors/birdeye.js";
import type { Chain, HolderReport, SecurityReport } from "../collectors/types.js";
import { evaluateRisk, type RiskFlag } from "./risk.js";
import { evaluateHolders } from "./holders.js";
import { analyze, type TaResult } from "./ta.js";
import { narrativeBoostFor } from "./narrative.js";
import { scoreToken, type ChecklistItem } from "./scorer.js";
import { estimasiBiayaPulangPergi, type EstimasiBiaya } from "./biaya.js";
import { logger } from "../util/logger.js";

// PEMERIKSA TOKEN SESUAI PERMINTAAN — satu fungsi untuk tiga kebutuhan:
//   1. Tombol "Segarkan" pada sinyal yang sudah basi
//   2. Cek manual sebuah contract address
//   3. Riset token yang di-call influencer/KOL (termasuk yang sudah terbang)
//
// Berbeda dengan pipeline otomatis, fungsi ini SELALU mengambil data segar dan
// mengembalikan laporan lengkap, tanpa membuat proposal.

export interface LaporanPeriksa {
  ditemukan: boolean;
  pesan?: string;
  chain?: string;
  address?: string;
  symbol?: string | null;
  name?: string | null;
  harga?: number | null;
  mcap?: number | null;
  likuiditas?: number | null;
  vol24h?: number | null;
  holder?: number | null;
  umurJam?: number | null;
  athPrice?: number | null;
  dariAthPct?: number | null; // berapa persen di bawah puncak
  skor?: number;
  checklist?: ChecklistItem[];
  flagRisiko?: RiskFlag[];
  tolak?: string | null;
  layakSinyal?: boolean;
  alasanTidakLayak?: string | null;
  biaya?: EstimasiBiaya;
  ta?: { struktur: string; jumlahSupport: number; kenaikanDariBasePct: number | null; grafikTangga: boolean; volumeSisir: boolean };
  holderRingkas?: string;
  gmgn?: {
    kol: number | null;
    smartMoney: number | null;
    bundle: number | null;
    ratWallet: number | null;
    sniper: number | null;
    devHold: number | null;
    launchpad: string | null;
  };
  trader?: {
    total: number;
    profit: number;
    masihHold: number;
    didebu: number;
    bertag: number;
  };
  diperiksaPada: number;
}

export async function periksaToken(chain: Chain, addressInput: string): Promise<LaporanPeriksa> {
  const address = addressInput.trim();
  const cfg = getConfig();

  // 1. Ambil data pasar SEGAR
  const pairs = await fetchPairsForTokens(chain, [address]);
  if (pairs.length > 0) upsertToken(pairs[0]!);
  let token: TokenRow | undefined = getTokenByAddress(chain, address);

  // Kalau DexScreener tidak kenal, coba GMGN saja
  const info = await fetchTokenInfo(chain, address);
  if (!token && info) {
    token = upsertToken({
      chain,
      address,
      symbol: info.raw.symbol as string | undefined,
      name: info.raw.name as string | undefined,
      priceUsd: info.price ?? undefined,
      mcapUsd: info.mcap ?? undefined,
      liquidityUsd: info.liquidity ?? undefined,
      holderCount: info.holderCount ?? undefined,
      pairCreatedAt: info.openTimestampMs ?? undefined,
      source: "periksa-manual",
    });
  }
  if (!token) {
    return { ditemukan: false, pesan: "Token tidak ditemukan di DexScreener maupun GMGN untuk chain ini.", diperiksaPada: Date.now() };
  }

  // 2. Data mendalam — paralel
  const [secGoplus, holdersOpen, holdersBirdeye, tt, candles] = await Promise.all([
    fetchSecurity(chain, address),
    fetchTopHoldersOpen(chain, address),
    fetchTopHoldersBirdeye(chain, address, token.price_usd),
    fetchTopTraders(chain, address),
    token.pair_address ? fetchOhlcv(chain, token.pair_address, "minute", 15, 120) : Promise.resolve([]),
  ]);

  const holders: HolderReport = holdersOpen.dataLengkap ? holdersOpen : holdersBirdeye;
  const sec: SecurityReport = {
    ...secGoplus,
    top10HolderPct: secGoplus.top10HolderPct ?? info?.top10Pct ?? null,
    holderCount: secGoplus.holderCount ?? info?.holderCount ?? null,
    dataLengkap: secGoplus.dataLengkap || !!info,
  };

  // 3. Nilai
  const ta: TaResult = analyze(candles, token.price_usd);
  const risk = evaluateRisk(token, sec);
  const hq = evaluateHolders(token, holders);
  const narasi = narrativeBoostFor(token);
  const hasil = scoreToken(token, sec, risk, hq, ta, narasi);

  const sc = screenerFor(chain);
  const modal = cfg.sizing.minPosisiUsd;
  const biaya = estimasiBiayaPulangPergi(Math.max(modal, 20), token.liquidity_usd, 1, 2);

  const umurJam = token.pair_created_at ? (Date.now() - token.pair_created_at) / 3_600_000 : null;
  const dariAth =
    info?.athPrice && token.price_usd && info.athPrice > 0
      ? ((token.price_usd - info.athPrice) / info.athPrice) * 100
      : null;

  logger.info(`Periksa manual ${token.symbol ?? address}: skor ${hasil.score}`);

  return {
    ditemukan: true,
    chain,
    address,
    symbol: token.symbol,
    name: token.name,
    harga: token.price_usd,
    mcap: token.mcap_usd,
    likuiditas: token.liquidity_usd,
    vol24h: token.vol24h_usd,
    holder: token.holder_count ?? info?.holderCount ?? null,
    umurJam,
    athPrice: info?.athPrice ?? null,
    dariAthPct: dariAth,
    skor: hasil.score,
    checklist: hasil.checklist,
    flagRisiko: risk.flags,
    tolak: risk.hardReject ? risk.rejectReason : hq.hardReject ? hq.rejectReason : null,
    layakSinyal: risk.layakSinyal && hasil.score >= sc.skorMinimum && !risk.hardReject && !hq.hardReject,
    alasanTidakLayak: risk.alasanTidakLayak,
    biaya,
    ta: {
      struktur: ta.structure,
      jumlahSupport: ta.supports.length,
      kenaikanDariBasePct: ta.kenaikanDariBasePct,
      grafikTangga: ta.grafikTangga,
      volumeSisir: ta.volumeSisir,
    },
    holderRingkas: hq.ringkasan,
    gmgn: info
      ? {
          kol: info.kolCount,
          smartMoney: info.smartMoneyCount,
          bundle: info.bundleRatio,
          ratWallet: info.ratWalletRatio,
          sniper: info.sniperRatio,
          devHold: info.devHoldRatio,
          launchpad: info.launchpad,
        }
      : undefined,
    trader: tt.dataAda
      ? {
          total: tt.traders.length,
          profit: tt.jumlahProfit,
          masihHold: tt.jumlahMasihHold,
          didebu: tt.jumlahDidebu,
          bertag: tt.jumlahBertag,
        }
      : undefined,
    diperiksaPada: Date.now(),
  };
}
