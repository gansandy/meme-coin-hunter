import { getConfig } from "../config.js";
import { getTokenByAddress, insertSnapshot, setTokenGmgn, upsertToken } from "../db/repos.js";
import { fetchBoostedTokens } from "../collectors/dexscreener.js";
import { fetchDexPools, fetchNewPools, fetchTrendingPools } from "../collectors/geckoterminal.js";
import { fetchGmgnNewPairs } from "../collectors/gmgnRank.js";
import { fetchTokenMetaRpc, rpcTersedia, scanNewPoolsRpc } from "../collectors/rpcScanner.js";
import { fetchTrenches } from "../collectors/gmgnOpen.js";
import { fetchNewsSignals } from "../collectors/news.js";
import type { Chain, DiscoveredToken } from "../collectors/types.js";
import {
  cleanupNarratives,
  detectWinnerFromSnapshots,
  recordNewsNarratives,
  recordWinner,
  refreshCategoryNarratives,
} from "../belajar/narasi.js";
import { creditEarlyHoldersForToken } from "../belajar/walletrep.js";
import { kvGet, kvSet } from "../db/database.js";
import { logger } from "../util/logger.js";
import { isPaused, modeSekarang } from "./penilaian.js";

// PENEMUAN token baru dari semua sumber. Di mode BAYANGAN tidak dijalankan —
// sistem lama masih menemukan & mencatat snapshot; menggandakannya hanya
// membebani rate limit untuk keduanya.
let pageBaruToggle = 1;
let siklusPenemuan = 0;
let trenchesKosong: Map<Chain, number> | null = null;

export async function discoveryTick(): Promise<void> {
  if (isPaused()) return;
  const mode = modeSekarang();
  const cfg = getConfig();
  const chains = (Object.entries(cfg.chains) as Array<[Chain, boolean]>).filter(([, on]) => on).map(([c]) => c);
  if (chains.length === 0) return;

  // GeckoTerminal adalah jatah paling sempit (≈15/menit nyata) dan dipakai juga
  // untuk CANDLE — satu-satunya hal yang menahan token skor 82–90 dari jadi sinyal.
  // Penemuan dihemat: pool baru hanya 2 chain per siklus (bergilir, tiap chain
  // tetap dikunjungi tiap 6 menit), trending tiap siklus ke-3. GMGN trenches &
  // DexScreener tetap penuh — mereka bukan pembatasnya.
  siklusPenemuan++;
  pageBaruToggle = pageBaruToggle === 1 ? 2 : 1;
  trenchesKosong ??= new Map<Chain, number>();
  const giliran = chains.filter((_, i) => i % 2 === siklusPenemuan % 2);
  const found: DiscoveredToken[] = [
    ...(chains.includes("bsc") && siklusPenemuan % 2 === 0 ? await fetchDexPools("bsc", "four-meme") : []),
    ...(await fetchBoostedTokens(chains)),
    ...(await Promise.all(giliran.map((c) => fetchNewPools(c, pageBaruToggle)))).flat(),
    ...(siklusPenemuan % 3 === 0 ? (await Promise.all(chains.map((c) => fetchTrendingPools(c)))).flat() : []),
  ];

  let baru = 0;
  const ingest = (t: DiscoveredToken): void => {
    const existing = getTokenByAddress(t.chain, t.address);
    const row = upsertToken(t);
    if (!existing) baru++;
    if (mode === "AKTIF" && ["NEW", "WATCHING", "PROPOSED"].includes(row.status)) {
      insertSnapshot(row.id, {
        priceUsd: row.price_usd, mcapUsd: row.mcap_usd, liquidityUsd: row.liquidity_usd,
        vol24hUsd: row.vol24h_usd, holderCount: row.holder_count,
        vol1hUsd: row.vol1h_usd, buys1h: row.buys1h, sells1h: row.sells1h,
      });
    }
    if (kvGet(`winner_${row.id}`) === null) {
      const naikPct = detectWinnerFromSnapshots(row);
      if (naikPct !== null) {
        recordWinner(row, naikPct);
        void creditEarlyHoldersForToken(row.id, "win");
        kvSet(`winner_${row.id}`, "1");
      }
    }
  };
  for (const t of found) ingest(t);

  let dariRpc = 0;
  for (const chain of chains) {
    if (!rpcTersedia(chain)) continue;
    for (const t of await scanNewPoolsRpc(chain)) {
      const meta = await fetchTokenMetaRpc(chain, t.address);
      ingest({ ...t, symbol: meta?.symbol, name: meta?.name });
      dariRpc++;
    }
  }

  let dariGmgn = 0;
  for (const chain of chains) {
    // Trenches (POST, bobot 3 pada kuota OpenAPI) terbukti mengembalikan daftar kosong
    // untuk sol/robinhood/base (uji 3 Sep 2026) — setelah 3× kosong berturut, chain itu
    // hanya dicoba lagi tiap siklus ke-10 agar jatah dipakai token_info/holder/candle.
    const kosongBeruntun = trenchesKosong.get(chain) ?? 0;
    if (kosongBeruntun < 3 || siklusPenemuan % 10 === 0) {
      const trenches = await fetchTrenches(chain);
      trenchesKosong.set(chain, trenches.length === 0 ? kosongBeruntun + 1 : 0);
      for (const t of trenches) {
        ingest(t);
        dariGmgn++;
      }
    }
    for (const p of await fetchGmgnNewPairs(chain)) {
      ingest(p.token);
      const row = getTokenByAddress(p.token.chain, p.token.address);
      if (row) setTokenGmgn(row.id, JSON.stringify(p.extras));
      dariGmgn++;
    }
  }
  logger.info(`Penemuan: ${found.length} token (+${dariGmgn} GMGN, +${dariRpc} RPC), ${baru} baru.`);
  refreshCategoryNarratives();
}

export async function newsTick(): Promise<void> {
  if (isPaused()) return;
  const signals = await fetchNewsSignals();
  recordNewsNarratives(signals);
  cleanupNarratives();
}
