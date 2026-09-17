import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Candle, Chain, DiscoveredToken } from "./types.js";

// GeckoTerminal API publik (~30 req/menit) â€” sumber pool baru/trending + candle OHLCV.
const BASE = "https://api.geckoterminal.com/api/v2";

// Robinhood Chain belum ada di GeckoTerminal â€” semua fungsi di file ini otomatis
// melewati chain yang tidak terdaftar (return kosong), data lain tetap jalan.
const NETWORK_MAP: Partial<Record<Chain, string>> = { solana: "solana", bsc: "bsc", base: "base", arc: "arc" };

interface GtTokenMulti {
  id: string;
  attributes?: { address?: string; name?: string; symbol?: string; price_usd?: string | null; fdv_usd?: string | null; market_cap_usd?: string | null; total_reserve_in_usd?: string | null; volume_usd?: { h24?: string } };
  relationships?: { top_pools?: { data?: Array<{ id?: string }> } };
}
interface GtPoolMulti extends GtPool {
  attributes?: GtPool["attributes"] & { transactions?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } } };
}

/**
 * PENGGANTI DexScreener untuk chain yang belum diindeks DexScreener (Arc, 15 Sep 2026). /networks/<n>/tokens/multi (≤ 30 alamat) +
 * top_pools: harga, FDV/mcap, volume 24 jam dari token; pair, likuiditas, umur pool, transaksi & volume 1 jam dari pool terlikuid.
 * Bentuk keluaran sama dengan fetchPairsForTokens (DiscoveredToken) supaya pemantau posisi & pembuka posisi tidak berubah.
 */
/**
 * Pool tempat token ini menjadi BASE (paling likuid). tokens/multi hanya mengembalikan SATU top pool, dan pool itu
 * bisa saja pool tempat token kita justru QUOTE (CRCL di pool LONG/CRCL, 16 Sep 2026: harga on-chain meleset 22 %).
 * Dipakai terbatas (maks beberapa token per batch) supaya tidak menghabiskan jatah Gecko.
 */
async function poolDasarGecko(net: string, tokenAddr: string, cacheTtlMs: number): Promise<GtPoolMulti | undefined> {
  try {
    const d = await getJson<{ data?: GtPoolMulti[] }>(`${BASE}/networks/${net}/tokens/${tokenAddr}/pools?page=1`, { cacheTtlMs: Math.max(cacheTtlMs, 60_000) });
    const id = `${net}_${tokenAddr.toLowerCase()}`;
    let best: GtPoolMulti | undefined;
    for (const p of d.data ?? []) {
      if ((p.relationships?.base_token?.data?.id ?? "").toLowerCase() !== id) continue;
      if (!best || Number(p.attributes?.reserve_in_usd ?? 0) > Number(best.attributes?.reserve_in_usd ?? 0)) best = p;
    }
    return best;
  } catch { return undefined; }
}

export async function fetchTokensGecko(chain: Chain, addresses: string[], cacheTtlMs = 20_000): Promise<DiscoveredToken[]> {
  const net = NETWORK_MAP[chain];
  if (!net || addresses.length === 0) return [];
  const out: DiscoveredToken[] = [];
  let susulan = 0; // jatah permintaan tambahan pool dasar per pemanggilan
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30).map((a) => a.toLowerCase());
    try {
      const data = await getJson<{ data?: GtTokenMulti[]; included?: GtPoolMulti[] }>(
        `${BASE}/networks/${net}/tokens/multi/${batch.join(",")}?include=top_pools`,
        { cacheTtlMs },
      );
      const pools = new Map<string, GtPoolMulti>();
      for (const p of data.included ?? []) pools.set(p.id, p);
      for (const t of data.data ?? []) {
        const a = t.attributes;
        if (!a?.address || !a.price_usd) continue;
        // Utamakan pool tempat token ini BASE (mis. CRCL/USDC, bukan LONG/CRCL tempat CRCL jadi quote); cadangan pool terlikuid mana pun
        let best: GtPoolMulti | undefined;
        let bestBase: GtPoolMulti | undefined;
        const idToken = `${net}_${a.address.toLowerCase()}`;
        for (const ref of t.relationships?.top_pools?.data ?? []) {
          const p = ref.id ? pools.get(ref.id) : undefined;
          if (!p) continue;
          const lebihLikuid = (x: GtPoolMulti | undefined) => !x || Number(p.attributes?.reserve_in_usd ?? 0) > Number(x.attributes?.reserve_in_usd ?? 0);
          if (lebihLikuid(best)) best = p;
          if ((p.relationships?.base_token?.data?.id ?? "").toLowerCase() === idToken && lebihLikuid(bestBase)) bestBase = p;
        }
        // Tidak ada pool tempat token = base di jawaban multi → satu permintaan susulan (maks 4 per batch)
        if (!bestBase && susulan < 4) { susulan++; bestBase = await poolDasarGecko(net, a.address, cacheTtlMs); }
        const pa = bestBase?.attributes;
        const paLain = best?.attributes; // pool tempat token = quote: hanya untuk umur, JANGAN untuk harga/likuiditas
        out.push({
          chain,
          address: a.address,
          // hanya pool tempat token = base; pool terbalik membuat pembaca harga on-chain salah harga
          pairAddress: pa?.address,
          symbol: a.symbol,
          name: a.name,
          priceUsd: Number(a.price_usd),
          mcapUsd: a.market_cap_usd ? Number(a.market_cap_usd) : a.fdv_usd ? Number(a.fdv_usd) : undefined,
          // Pool bonding curve launchpad (hook V4) dilaporkan reserve 0 oleh Gecko → likuiditas TIDAK DIKETAHUI (undefined), bukan 0
          // (0 membuat saringan likuiditas menolak semua token launchpad, padahal di Robinhood justru token Pons yang lari)
          liquidityUsd: Number(pa?.reserve_in_usd ?? 0) > 0 ? Number(pa!.reserve_in_usd) : Number(a.total_reserve_in_usd ?? 0) > 0 ? Number(a.total_reserve_in_usd) : undefined,
          vol24hUsd: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : undefined,
          vol1hUsd: pa?.volume_usd?.h1 ? Number(pa.volume_usd.h1) : undefined,
          buys1h: pa?.transactions?.h1?.buys,
          sells1h: pa?.transactions?.h1?.sells,
          buys24h: pa?.transactions?.h24?.buys,
          sells24h: pa?.transactions?.h24?.sells,
          pairCreatedAt: pa?.pool_created_at ? Date.parse(pa.pool_created_at) : paLain?.pool_created_at ? Date.parse(paLain.pool_created_at) : undefined,
          source: "geckoterminal",
        });
      }
    } catch (err) {
      logger.warn({ err: String(err), chain }, "fetchTokensGecko batch gagal");
    }
  }
  return out;
}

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

/** Chain kita untuk nama network GeckoTerminal, atau null bila network itu di luar cakupan bot. */
export function chainDariGeckoNet(net: string): Chain | null {
  for (const [c, n] of Object.entries(NETWORK_MAP)) if (n === net) return c as Chain;
  return null;
}

/**
 * CADANGAN pencarian ticker bila DexScreener tidak mengenalnya (dipakai resolusi sebutan KOL, 18 Sep 2026).
 * `/search/pools?query=` — jatah Gecko ±30 permintaan/menit, jadi pemanggil WAJIB menjaga jedanya sendiri.
 *
 * Hasil dikembalikan APA ADANYA termasuk network yang tidak kita dukung (`chain: null`), supaya laporan bisa
 * membedakan "ticker tidak ada di mana pun" dari "ada, tapi di chain yang tidak kita pantau".
 */
export interface PoolCari {
  net: string;
  chain: Chain | null;
  address: string;         // alamat token BASE pool
  pairAddress: string | null;
  symbol: string | null;
  priceUsd: number | null;
  mcapUsd: number | null;
  liquidityUsd: number | null;
  pairCreatedAt: number | null;
}

export async function cariPoolGecko(query: string): Promise<PoolCari[]> {
  try {
    const d = await getJson<{ data?: GtPool[] }>(
      `${BASE}/search/pools?query=${encodeURIComponent(query)}&page=1`,
      { cacheTtlMs: 300_000 },
    );
    const out: PoolCari[] = [];
    for (const p of d.data ?? []) {
      const a = p.attributes;
      if (!a) continue;
      // id base_token: "<net>_<alamat>" — network diambil dari situ karena /search lintas chain
      const idBase = p.relationships?.base_token?.data?.id ?? "";
      const pisah = idBase.indexOf("_");
      if (pisah <= 0) continue;
      const net = idBase.slice(0, pisah);
      const address = idBase.slice(pisah + 1);
      if (!address) continue;
      out.push({
        net,
        chain: chainDariGeckoNet(net),
        address,
        pairAddress: a.address ?? null,
        symbol: a.name?.split("/")[0]?.trim() ?? null,
        priceUsd: a.base_token_price_usd ? Number(a.base_token_price_usd) : null,
        mcapUsd: a.market_cap_usd ? Number(a.market_cap_usd) : a.fdv_usd ? Number(a.fdv_usd) : null,
        liquidityUsd: a.reserve_in_usd ? Number(a.reserve_in_usd) : null,
        pairCreatedAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
      });
    }
    return out;
  } catch (err) {
    logger.debug({ err: String(err), query }, "cariPoolGecko gagal");
    return [];
  }
}

/** Pool paling likuid tempat token ini menjadi BASE (untuk OHLCV historis). 1 permintaan. */
export async function poolTerlikuidGecko(chain: Chain, tokenAddress: string): Promise<string | null> {
  const net = NETWORK_MAP[chain];
  if (!net) return null;
  const p = await poolDasarGecko(net, tokenAddress, 300_000);
  return p?.attributes?.address ?? null;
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
  // Ambil candle yang berakhir SEBELUM detik ini (epoch DETIK). Dipakai backfill jalur harga call KOL lama:
  // tanpa ini Gecko selalu mengembalikan `limit` candle TERAKHIR, dan call 40 hari lalu tidak akan terjangkau.
  beforeTsDetik?: number,
): Promise<Candle[]> {
  // Chain tanpa peta (Robinhood) → tanpa candle; tanpa penjaga ini URL-nya jadi
  // "networks/undefined/…" → 404 (22× dalam 90 menit) dan ikut memicu 429 Gecko.
  if (!NETWORK_MAP[chain]) return [];
  try {
    const data = await getJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `${BASE}/networks/${NETWORK_MAP[chain]}/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}${tokenAddress ? `&token=${tokenAddress}` : ""}${beforeTsDetik ? `&before_timestamp=${Math.floor(beforeTsDetik)}` : ""}`,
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

