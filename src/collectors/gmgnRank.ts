import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Chain, DiscoveredToken } from "./types.js";

// Feed pair TERBARU dari GMGN (semi-privat, sama seperti data holder GMGN:
// bisa diblokir Cloudflare kapan saja → wajib gagal dengan anggun).
// Inilah satu-satunya sumber gratis untuk launchpad Flap di BSC, plus bonus
// data kaya: smart_degen_count, rug_ratio, honeypot, wash trading, dll.

const CHAIN_PATH: Record<Chain, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" };

const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36",
  accept: "application/json",
  referer: "https://gmgn.ai/",
};

let gagalBeruntun = 0;
let nonaktifSampai = 0;

// Subset field GMGN yang disimpan ke tokens.gmgn_json dan dipakai engine.
export interface GmgnExtras {
  launchpad: string | null;
  launchpadStatus: number | null;
  isHoneypot: number | null;
  buyTax: number | null;
  sellTax: number | null;
  lockPercent: number | null;
  burnRatio: number | null;
  renouncedMint: number | null;
  renouncedFreeze: number | null;
  rugRatio: number | null;
  isWashTrading: boolean | null;
  sniperCount: number | null;
  smartDegenCount: number | null;
  renownedCount: number | null;
  bluechipOwnerPct: number | null;
  devTeamHoldRate: number | null;
  bundlerRate: number | null;
  top10HolderRate: number | null;
  hotLevel: number | null;
  twitterRenameCount: number | null; // akun X sering ganti nama = daur ulang akun scam
  devTokenCreatedCount: number | null; // dev serial pembuat token
}

export interface GmgnPair {
  token: DiscoveredToken;
  extras: GmgnExtras;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function fetchGmgnNewPairs(chain: Chain): Promise<GmgnPair[]> {
  if (Date.now() < nonaktifSampai) return [];
  try {
    const url = `https://gmgn.ai/defi/quotation/v1/rank/${CHAIN_PATH[chain]}/swaps/1h?orderby=open_timestamp&direction=desc&limit=30`;
    const data = await getJson<{ data?: { rank?: Array<Record<string, unknown>> } }>(url, {
      cacheTtlMs: 120_000,
      retries: 0,
      headers: HEADERS,
    });
    const rank = data.data?.rank ?? [];
    if (rank.length === 0) return [];
    gagalBeruntun = 0;
    return rank
      .filter((t) => typeof t.address === "string" && t.address)
      .map((t) => {
        const launchpad = (t.launchpad_platform as string) || (t.launchpad as string) || null;
        const token: DiscoveredToken = {
          chain,
          address: t.address as string,
          symbol: (t.symbol as string) ?? undefined,
          name: (t.name as string) ?? undefined,
          priceUsd: num(t.price) ?? undefined,
          mcapUsd: num(t.market_cap) ?? undefined,
          liquidityUsd: num(t.liquidity) ?? undefined,
          vol24hUsd: num(t.volume) ?? undefined,
          buys1h: num(t.buys) ?? undefined,
          sells1h: num(t.sells) ?? undefined,
          pairCreatedAt: num(t.open_timestamp) ? Number(t.open_timestamp) * 1000 : undefined,
          source: `gmgn:${launchpad ?? "new"}`,
        };
        const extras: GmgnExtras = {
          launchpad,
          launchpadStatus: num(t.launchpad_status),
          isHoneypot: num(t.is_honeypot),
          buyTax: num(t.buy_tax),
          sellTax: num(t.sell_tax),
          lockPercent: num(t.lock_percent),
          burnRatio: num(t.burn_ratio),
          renouncedMint: num(t.renounced_mint),
          renouncedFreeze: num(t.renounced_freeze_account),
          rugRatio: num(t.rug_ratio),
          isWashTrading: typeof t.is_wash_trading === "boolean" ? t.is_wash_trading : null,
          sniperCount: num(t.sniper_count),
          smartDegenCount: num(t.smart_degen_count),
          renownedCount: num(t.renowned_count),
          bluechipOwnerPct: num(t.bluechip_owner_percentage),
          devTeamHoldRate: num(t.dev_team_hold_rate),
          bundlerRate: num(t.bundler_rate),
          top10HolderRate: num(t.top_10_holder_rate),
          hotLevel: num(t.hot_level),
          twitterRenameCount: num(t.twitter_rename_count),
          devTokenCreatedCount: num(t.twitter_create_token_count),
        };
        // holder_count ikut lewat DiscoveredToken agar tersimpan di kolom utama
        const hc = num(t.holder_count);
        if (hc !== null) token.holderCount = hc;
        return { token, extras };
      });
  } catch (err) {
    gagalBeruntun++;
    if (gagalBeruntun >= 3) {
      nonaktifSampai = Date.now() + 30 * 60_000;
      gagalBeruntun = 0;
      logger.warn("Feed GMGN new-pairs tidak bisa diakses — nonaktif 30 menit (discovery lain tetap jalan).");
    } else {
      logger.debug({ err: String(err), chain }, "fetchGmgnNewPairs gagal");
    }
    return [];
  }
}
