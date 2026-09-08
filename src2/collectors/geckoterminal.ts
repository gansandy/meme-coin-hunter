import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Candle, Chain, DiscoveredToken } from "./types.js";

// GeckoTerminal API publik (~30 req/menit) â€” sumber pool baru/trending + candle OHLCV.
const BASE = "https://api.geckoterminal.com/api/v2";

// Robinhood Chain belum ada di GeckoTerminal â€” semua fungsi di file ini otomatis
// melewati chain yang tidak terdaftar (return kosong), data lain tetap jalan.
const NETWORK_MAP: Partial<Record<Chain, string>> = { solana: "solana", bsc: "bsc", base: "base" };

interface GtPool {
  id: string;
  attributes?: {
    address?: string;
    name?: string;
    pool_created_at?: string;
    base_token_price_usd?: string;
    market_cap_usd?: string | null;
    fdv_usd?: string | null;
    reserve_in_usd?: string;
    volume_usd?: { h1?: string; h24?: string };
    transactions?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  };
  relationships?: { base_token?: { data?: { id?: string } } };
}

function poolToToken(pool: GtPool, chain: Chain, source: string): DiscoveredToken | null {
  const attrs = pool.attributes;
  if (!attrs) return null;
  // id base_token format: "solana_So11..." â†’ alamat setelah prefix network
  const tokenId = pool.relationships?.base_token?.data?.id ?? "";
  const address = tokenId.replace(`${NETWORK_MAP[chain]}_`, "");
  if (!address) return null;
  const name = attrs.name?.split("/")[0]?.trim();
  return {
    chain,
    address,
    pairAddress: attrs.address,
    symbol: name,
    name,
    priceUsd: attrs.base_token_price_usd ? Number(attrs.base_token_price_usd) : undefined,
    mcapUsd: attrs.market_cap_usd ? Number(attrs.market_cap_usd) : attrs.fdv_usd ? Number(attrs.fdv_usd) : undefined,
    liquidityUsd: attrs.reserve_in_usd ? Number(attrs.reserve_in_usd) : undefined,
    vol24hUsd: attrs.volume_usd?.h24 ? Number(attrs.volume_usd.h24) : undefined,
    vol1hUsd: attrs.volume_usd?.h1 ? Number(attrs.volume_usd.h1) : undefined,
    buys1h: attrs.transactions?.h1?.buys,
    sells1h: attrs.transactions?.h1?.sells,
    buys24h: attrs.transactions?.h24?.buys,
    sells24h: attrs.transactions?.h24?.sells,
    pairCreatedAt: attrs.pool_created_at ? Date.parse(attrs.pool_created_at) : undefined,
    source,
  };
}

export async function fetchNewPools(chain: Chain, page = 1): Promise<DiscoveredToken[]> {
  if (!NETWORK_MAP[chain]) return [];
  try {
    const data = await getJson<{ data?: GtPool[] }>(
      `${BASE}/networks/${NETWORK_MAP[chain]}/new_pools?page=${page}`,
      { cacheTtlMs: 120_000 },
    );
    return (data.data ?? [])
      .map((p) => poolToToken(p, chain, "geckoterminal:new"))
      .filter((t): t is DiscoveredToken => t !== null);
  } catch (err) {
    logger.warn({ err: String(err), chain }, "fetchNewPools gagal");
    return [];
  }
}

// Pool dari satu DEX tertentu â€” dipakai untuk launchpad seperti four.meme (BSC),
// yang token-tokennya jarang muncul di daftar new_pools umum.
export async function fetchDexPools(chain: Chain, dexId: string, page = 1): Promise<DiscoveredToken[]> {
  if (!NETWORK_MAP[chain]) return [];
  try {
    const data = await getJson<{ data?: GtPool[] }>(
      `${BASE}/networks/${NETWORK_MAP[chain]}/dexes/${dexId}/pools?page=${page}`,
      { cacheTtlMs: 120_000 },
    );
    return (data.data ?? [])
      .map((p) => poolToToken(p, chain, `geckoterminal:${dexId}`))
      .filter((t): t is DiscoveredToken => t !== null);
  } catch (err) {
    logger.warn({ err: String(err), chain, dexId }, "fetchDexPools gagal");
    return [];
  }
}

export async function fetchTrendingPools(chain: Chain): Promise<DiscoveredToken[]> {
  if (!NETWORK_MAP[chain]) return [];
  try {
    const data = await getJson<{ data?: GtPool[] }>(
      `${BASE}/networks/${NETWORK_MAP[chain]}/trending_pools?page=1`,
      { cacheTtlMs: 120_000 },
    );
    return (data.data ?? [])
      .map((p) => poolToToken(p, chain, "geckoterminal:trending"))
      .filter((t): t is DiscoveredToken => t !== null);
  } catch (err) {
    logger.warn({ err: String(err), chain }, "fetchTrendingPools gagal");
    return [];
  }
}

// Apakah GeckoTerminal mengenal chain ini (Robinhood: tidak → candle dari GMGN kline)
export function geckoMendukung(chain: Chain): boolean {
  return !!NETWORK_MAP[chain];
}

// OHLCV pool. timeframe: "minute" | "hour" | "day"; aggregate: 1/5/15 (minute), 1/4/12 (hour)
export async function fetchOhlcv(
  chain: Chain,
  poolAddress: string,
  timeframe: "minute" | "hour" | "day",
  aggregate: number,
  limit = 200,
  // Alamat token yang candle-nya diminta. Tanpa ini GeckoTerminal mengembalikan candle token BASE pool —
  // pada pool "terbalik" (token kita = quote, WBNB/SOL = base) itu berarti harga BNB (~$722) / SOL (~$259),
  // bukan harga token (boxcat, BOOMER, Stonks, Hirono, HEMI 6–7 Sep 2026: puncak mustahil, TP palsu).
  tokenAddress?: string,
): Promise<Candle[]> {
  // Chain tanpa peta (Robinhood) → tanpa candle; tanpa penjaga ini URL-nya jadi
  // "networks/undefined/…" → 404 (22× dalam 90 menit) dan ikut memicu 429 Gecko.
  if (!NETWORK_MAP[chain]) return [];
  try {
    const data = await getJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `${BASE}/networks/${NETWORK_MAP[chain]}/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}${tokenAddress ? `&token=${tokenAddress}` : ""}`,
      // Candle 15m/1h berubah lambat â†’ cache lama supaya penilaian ulang tidak
      // membuang jatah API. Candle 1m (pemantauan posisi) tetap segar.
      { cacheTtlMs: timeframe === "minute" && aggregate === 1 ? 45_000 : 420_000 },
    );
    const list = data.data?.attributes?.ohlcv_list ?? [];
    // format: [ts, open, high, low, close, volume] urutan terbaru dulu â†’ balikkan jadi kronologis
    return list
      .map((row) => ({
        ts: row[0] ?? 0,
        open: row[1] ?? 0,
        high: row[2] ?? 0,
        low: row[3] ?? 0,
        close: row[4] ?? 0,
        volume: row[5] ?? 0,
      }))
      .filter((c) => c.ts > 0 && c.close > 0)
      .sort((a, b) => a.ts - b.ts);
  } catch (err) {
    logger.warn({ err: String(err), chain, poolAddress }, "fetchOhlcv gagal");
    return [];
  }
}

