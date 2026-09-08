import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { getConfig } from "../config.js";
import type { Chain, HolderReport } from "./types.js";

// Birdeye API (key gratis dari https://bds.birdeye.so — paket Standard/free).
// Memberi daftar top holder yang STABIL (tidak diblokir seperti GMGN) untuk
// Solana/BSC/Base. Nominal USD dihitung dari jumlah token × harga sekarang.
// Catatan jujur: avg-entry & PnL per holder (seperti tampilan Fomo/GMGN) TIDAK
// tersedia di endpoint ini — cek "early holder dump risk" tetap butuh GMGN.

// Birdeye belum mendukung Robinhood Chain — panggilan untuk chain itu langsung kosong
const CHAIN_HEADER: Partial<Record<Chain, string>> = { solana: "solana", bsc: "bsc", base: "base" };

export async function fetchTopHoldersBirdeye(
  chain: Chain,
  address: string,
  priceUsd: number | null,
): Promise<HolderReport> {
  const kosong: HolderReport = { holders: [], holderCount: null, sumber: "tidak-ada", dataLengkap: false };
  const key = getConfig().sumberData.birdeyeApiKey;
  const chainHeader = CHAIN_HEADER[chain];
  if (!key || !chainHeader) return kosong;

  try {
    const data = await getJson<{
      success?: boolean;
      data?: { items?: Array<{ owner?: string; ui_amount?: number; amount?: string }> };
    }>(`https://public-api.birdeye.so/defi/v3/token/holder?address=${address}&offset=0&limit=50`, {
      cacheTtlMs: 300_000,
      retries: 1,
      headers: { "X-API-KEY": key, "x-chain": chainHeader, accept: "application/json" },
    });
    const items = data.data?.items ?? [];
    if (items.length === 0) return kosong;
    return {
      holders: items.map((h) => ({
        address: h.owner ?? "",
        usdValue: priceUsd !== null && h.ui_amount !== undefined ? h.ui_amount * priceUsd : null,
        pct: null,
        avgEntryMcapUsd: null, // tidak tersedia di Birdeye
        unrealizedProfitPct: null,
        tag: null,
      })),
      holderCount: null,
      sumber: "birdeye",
      dataLengkap: true,
    };
  } catch (err) {
    logger.debug({ err: String(err), chain, address }, "fetchTopHoldersBirdeye gagal");
    return kosong;
  }
}
