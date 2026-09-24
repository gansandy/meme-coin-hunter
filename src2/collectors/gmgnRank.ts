import { getJson, isHostBanned } from "../util/http.js";
import { logger } from "../util/logger.js";
import { buildUrl, kunciOpenApi, rankDitahan, tahanRank, catatRankSukses, is401Atau403 } from "./gmgnOpen.js";
import type { Chain, DiscoveredToken } from "./types.js";

// Feed pair TERBARU dari GMGN — sumber 29 dari 30 proposal v2 (2 Sep 2026) dan
// hampir satu-satunya sumber token launchpad Robinhood (pons_v2, longxyz, o1_rwa).
//
// Dua jalur, isi & pemetaan sama:
//  1. OpenAPI RESMI `GET /v1/market/rank?order_by=creation_timestamp` (X-APIKEY) —
//     jalan dari server datacenter (diuji 3 Sep 2026 dari DigitalOcean NY).
//  2. Feed web `gmgn.ai/defi/quotation/v1/rank/...` (semi-privat) — cadangan bila
//     kunci tidak ada / OpenAPI gagal; **403 Cloudflare dari IP datacenter**.

const CHAIN_PATH: Record<Chain, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };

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
  // Puncak MCAP sepanjang hidup token (dari feed). Token yang MCAP-nya sudah jauh di
  // bawah puncaknya = sisa dump, bukan early ($BEAVER #57: $288k → $87k dalam 6 menit).
  historyHighestMcap: number | null;
}

export interface GmgnPair {
  token: DiscoveredToken;
  extras: GmgnExtras;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Jalur 1: OpenAPI resmi. Respons dibungkus dua kali: {code, data:{code, data:{rank}}}.
async function rankDariOpenApi(chain: Chain): Promise<Array<Record<string, unknown>> | null> {
  const key = kunciOpenApi();
  if (!key || isHostBanned("openapi.gmgn.ai") || rankDitahan()) return null;
  try {
    const url = buildUrl("/v1/market/rank", {
      chain: CHAIN_PATH[chain], interval: "1h", order_by: "creation_timestamp", direction: "desc", limit: 30,
    });
    const res = await getJson<{ code?: number; data?: { code?: number; data?: { rank?: unknown[] }; rank?: unknown[] } }>(url, {
      cacheTtlMs: 120_000,
      retries: 0,
      timeoutMs: 12_000,
      headers: { "X-APIKEY": key },
    });
    catatRankSukses();
    if (res.code !== 0) return null;
    const rank = (res.data?.data?.rank ?? res.data?.rank ?? []) as Array<Record<string, unknown>>;
    return rank;
  } catch (err) {
    if (is401Atau403(err)) tahanRank();
    logger.debug({ err: String(err), chain }, "rank OpenAPI gagal — coba feed web");
    return null;
  }
}

export async function fetchGmgnNewPairs(chain: Chain): Promise<GmgnPair[]> {
  const dariApi = await rankDariOpenApi(chain);
  if (dariApi !== null) return petakanRank(chain, dariApi);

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
    return petakanRank(chain, rank);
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

// Pemetaan sama untuk kedua jalur (nama field OpenAPI = feed web).
function petakanRank(chain: Chain, rank: Array<Record<string, unknown>>): GmgnPair[] {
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
          // Token launchpad yang belum lulus kurva belum punya open_timestamp —
          // pakai creation_timestamp agar umurnya tetap diketahui (bukan TIDAK_TAHU).
          pairCreatedAt: num(t.open_timestamp)
            ? Number(t.open_timestamp) * 1000
            : num(t.creation_timestamp)
              ? Number(t.creation_timestamp) * 1000
              : undefined,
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
          historyHighestMcap: num(t.history_highest_market_cap),
        };
        // holder_count ikut lewat DiscoveredToken agar tersimpan di kolom utama
        const hc = num(t.holder_count);
        if (hc !== null) token.holderCount = hc;
        return { token, extras };
      });
}
