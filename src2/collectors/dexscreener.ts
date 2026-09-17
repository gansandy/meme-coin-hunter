import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Chain, DiscoveredToken } from "./types.js";
import { fetchTokensGecko } from "./geckoterminal.js";

// DexScreener API publik (tanpa key).
// - /token-profiles/latest/v1 dan /token-boosts/*/v1: 60 req/menit
// - /latest/dex/*  dan /tokens/v1/*: 300 req/menit

const BASE = "https://api.dexscreener.com";

const CHAIN_MAP: Record<string, Chain> = { solana: "solana", bsc: "bsc", base: "base", robinhood: "robinhood" };

interface DsPair {
  chainId: string;
  pairAddress: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number; h1?: number };
  txns?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  pairCreatedAt?: number;
}

function pairToToken(p: DsPair, source: string): DiscoveredToken | null {
  const chain = CHAIN_MAP[p.chainId];
  const address = p.baseToken?.address;
  if (!chain || !address) return null;
  return {
    chain,
    address,
    pairAddress: p.pairAddress,
    symbol: p.baseToken?.symbol,
    name: p.baseToken?.name,
    priceUsd: p.priceUsd ? Number(p.priceUsd) : undefined,
    mcapUsd: p.marketCap ?? p.fdv,
    liquidityUsd: p.liquidity?.usd,
    vol24hUsd: p.volume?.h24,
    vol1hUsd: p.volume?.h1,
    buys1h: p.txns?.h1?.buys,
    sells1h: p.txns?.h1?.sells,
    buys24h: p.txns?.h24?.buys,
    sells24h: p.txns?.h24?.sells,
    pairCreatedAt: p.pairCreatedAt,
    source,
  };
}

// Token yang lagi di-boost (bayar promosi) = proxy perhatian/hype.
export async function fetchBoostedTokens(chains: Chain[]): Promise<DiscoveredToken[]> {
  try {
    const data = await getJson<Array<{ chainId: string; tokenAddress: string }>>(
      `${BASE}/token-boosts/latest/v1`,
      { cacheTtlMs: 120_000 },
    );
    const wanted = data
      .filter((d) => CHAIN_MAP[d.chainId] && chains.includes(CHAIN_MAP[d.chainId]!))
      .slice(0, 30);
    const out: DiscoveredToken[] = [];
    // Ambil detail pair per chain secara batch (maks 30 alamat per panggilan)
    const byChain = new Map<string, string[]>();
    for (const d of wanted) {
      const arr = byChain.get(d.chainId) ?? [];
      if (!arr.includes(d.tokenAddress)) arr.push(d.tokenAddress);
      byChain.set(d.chainId, arr);
    }
    for (const [chainId, addrs] of byChain) {
      const pairs = await fetchPairsForTokens(CHAIN_MAP[chainId]!, addrs);
      out.push(...pairs.map((p) => ({ ...p, source: "dexscreener:boost" })));
    }
    return out;
  } catch (err) {
    logger.warn({ err: String(err) }, "fetchBoostedTokens gagal");
    return [];
  }
}

// Profil token terbaru (baru bikin profil = token baru serius promosi)
export async function fetchLatestProfiles(chains: Chain[]): Promise<Array<{ chain: Chain; address: string }>> {
  try {
    const data = await getJson<Array<{ chainId: string; tokenAddress: string }>>(
      `${BASE}/token-profiles/latest/v1`,
      { cacheTtlMs: 120_000 },
    );
    return data
      .filter((d) => CHAIN_MAP[d.chainId] && chains.includes(CHAIN_MAP[d.chainId]!))
      .map((d) => ({ chain: CHAIN_MAP[d.chainId]!, address: d.tokenAddress }));
  } catch (err) {
    logger.warn({ err: String(err) }, "fetchLatestProfiles gagal");
    return [];
  }
}

// Detail pair terbaik untuk daftar alamat token (maks 30). Dipakai juga untuk refresh harga posisi.
export async function fetchPairsForTokens(chain: Chain, addresses: string[], cacheTtlMs = 20_000): Promise<DiscoveredToken[]> {
  if (addresses.length === 0) return [];
  // Arc belum diindeks DexScreener (15 Sep 2026) → GeckoTerminal; cache minimal 15 dtk agar jatah Gecko (±30/mnt) tidak habis
  if (chain === "arc") return fetchTokensGecko(chain, addresses, Math.max(cacheTtlMs, 15_000));
  const out: DiscoveredToken[] = [];
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30);
    try {
      // Pantau posisi memakai cacheTtlMs 0: dengan cache 20 dtk dan tick 20 dtk, "dua tick" sering
      // membaca payload yang sama (tinjauan silang 5 Sep 21:20) — konfirmasi dua tick jadi semu.
      const data = await getJson<DsPair[]>(
        `${BASE}/tokens/v1/${chain}/${batch.join(",")}`,
        { cacheTtlMs },
      );
      // Satu token bisa punya banyak pair; ambil pair dengan likuiditas terbesar.
      const best = new Map<string, DsPair>();
      for (const p of data ?? []) {
        const addr = p.baseToken?.address;
        if (!addr) continue;
        const prev = best.get(addr);
        if (!prev || (p.liquidity?.usd ?? 0) > (prev.liquidity?.usd ?? 0)) best.set(addr, p);
      }
      for (const p of best.values()) {
        const t = pairToToken(p, "dexscreener");
        if (t) out.push(t);
      }
    } catch (err) {
      logger.warn({ err: String(err), chain }, "fetchPairsForTokens batch gagal");
    }
  }
  return out;
}

/** Chain kita untuk `chainId` DexScreener, atau null bila chain itu memang di luar cakupan bot. */
export function chainDariDexId(chainId: string): Chain | null {
  return CHAIN_MAP[chainId] ?? null;
}

/**
 * Hasil pencarian APA ADANYA, termasuk chain yang TIDAK kita dukung (ethereum, polygon, …).
 *
 * Kenapa ada di samping `searchPairs`: resolusi sebutan KOL harus bisa menjawab "kenapa sebutan ini tidak
 * terpetakan". `searchPairs` membuang pair di chain asing secara diam-diam, sehingga ticker yang sebenarnya
 * KETEMU (tapi di Ethereum) tidak bisa dibedakan dari ticker yang memang tidak ada di mana pun. Angka itu yang
 * dilaporkan di docs/riset/kol-roster.md, jadi bedanya harus terlihat.
 */
export interface PairCari {
  chainId: string;
  chain: Chain | null;
  address: string;
  pairAddress: string | null;
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  mcapUsd: number | null;
  liquidityUsd: number | null;
  pairCreatedAt: number | null;
}

export async function searchPairsSemuaChain(query: string): Promise<PairCari[]> {
  const data = await getJson<{ pairs?: DsPair[] }>(
    `${BASE}/latest/dex/search?q=${encodeURIComponent(query)}`,
    { cacheTtlMs: 60_000 },
  );
  const out: PairCari[] = [];
  for (const p of data.pairs ?? []) {
    const address = p.baseToken?.address;
    if (!address) continue;
    out.push({
      chainId: p.chainId,
      chain: chainDariDexId(p.chainId),
      address,
      pairAddress: p.pairAddress ?? null,
      symbol: p.baseToken?.symbol ?? null,
      name: p.baseToken?.name ?? null,
      priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
      mcapUsd: p.marketCap ?? p.fdv ?? null,
      liquidityUsd: p.liquidity?.usd ?? null,
      pairCreatedAt: p.pairCreatedAt ?? null,
    });
  }
  return out;
}

// Pencarian pair (dipakai smoke test / lookup manual)
export async function searchPairs(query: string): Promise<DiscoveredToken[]> {
  const data = await getJson<{ pairs?: DsPair[] }>(
    `${BASE}/latest/dex/search?q=${encodeURIComponent(query)}`,
    { cacheTtlMs: 60_000 },
  );
  return (data.pairs ?? [])
    .map((p) => pairToToken(p, "dexscreener:search"))
    .filter((t): t is DiscoveredToken => t !== null);
}
