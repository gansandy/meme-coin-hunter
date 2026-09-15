import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Chain, HolderReport } from "./types.js";

// Endpoint data GMGN bersifat semi-privat (dipakai web app mereka) dan bisa berubah/
// diblokir Cloudflare sewaktu-waktu. Karena itu SELURUH pemanggilan di sini wajib
// gagal dengan anggun: kalau gagal → HolderReport kosong dengan dataLengkap=false,
// dan engine memperlakukan "data terbatas" sebagai risiko tambahan, bukan error.

const CHAIN_PATH: Record<Chain, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };

let gagalBeruntun = 0;
let nonaktifSampai = 0;

export async function fetchTopHolders(chain: Chain, address: string): Promise<HolderReport> {
  const kosong: HolderReport = { holders: [], holderCount: null, sumber: "tidak-ada", dataLengkap: false };
  if (Date.now() < nonaktifSampai) return kosong;

  try {
    const url = `https://gmgn.ai/defi/quotation/v1/tokens/top_holders/${CHAIN_PATH[chain]}/${address}?limit=50`;
    const data = await getJson<{ data?: Array<GmgnHolder> }>(url, {
      cacheTtlMs: 300_000,
      retries: 0,
      headers: {
        referer: "https://gmgn.ai/",
      },
    });
    const list = data.data ?? [];
    if (list.length === 0) return kosong;
    gagalBeruntun = 0;
    return {
      holders: list.map((h) => ({
        address: h.address ?? "",
        usdValue: h.usd_value ?? h.amount_usd ?? null,
        pct: h.amount_percentage !== undefined ? h.amount_percentage * 100 : null,
        avgEntryMcapUsd: h.avg_bought_mcap ?? null,
        unrealizedProfitPct:
          h.unrealized_pnl !== undefined && h.usd_value
            ? (h.unrealized_pnl / Math.max(h.usd_value - h.unrealized_pnl, 1)) * 100
            : null,
        tag: h.tag ?? (Array.isArray(h.tags) ? h.tags[0] : null) ?? null,
      })),
      holderCount: null,
      sumber: "gmgn",
      dataLengkap: true,
    };
  } catch (err) {
    gagalBeruntun++;
    if (gagalBeruntun >= 3) {
      // Jangan hantam terus endpoint yang lagi blokir; istirahat 30 menit.
      nonaktifSampai = Date.now() + 30 * 60_000;
      gagalBeruntun = 0;
      logger.warn("Data GMGN tidak bisa diakses, dinonaktifkan sementara 30 menit (bot tetap jalan dengan data GoPlus).");
    } else {
      logger.debug({ err: String(err), chain, address }, "fetchTopHolders GMGN gagal");
    }
    return kosong;
  }
}

interface GmgnHolder {
  address?: string;
  usd_value?: number;
  amount_usd?: number;
  amount_percentage?: number;
  avg_bought_mcap?: number;
  unrealized_pnl?: number;
  tag?: string;
  tags?: string[];
}
