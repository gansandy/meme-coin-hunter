import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Chain, SecurityReport } from "./types.js";

// GoPlus Security API (gratis, rate-limited). EVM & Solana punya endpoint berbeda.
const BASE = "https://api.gopluslabs.io/api/v1";

const EVM_CHAIN_ID: Record<string, string> = { bsc: "56", base: "8453" };

function num(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function boolStr(v: unknown): boolean | null {
  if (v === "1") return true;
  if (v === "0") return false;
  return null;
}

export async function fetchSecurity(chain: Chain, address: string): Promise<SecurityReport> {
  const empty: SecurityReport = {
    chain,
    address,
    isHoneypot: null,
    buyTaxPct: null,
    sellTaxPct: null,
    isMintable: null,
    isOpenSource: null,
    canTakeBackOwnership: null,
    lpLockedOrBurned: null,
    lpLockedPct: null,
    top10HolderPct: null,
    holderCount: null,
    creatorPct: null,
    freezeAuthority: null,
    mintAuthority: null,
    dataLengkap: false,
  };

  try {
    if (chain === "solana") {
      const data = await getJson<{ result?: Record<string, SolanaSec> }>(
        `${BASE}/solana/token_security?contract_addresses=${address}`,
        // Cepat menyerah: kalau GoPlus lambat, penilaian lanjut dengan data GMGN/Birdeye
        { cacheTtlMs: 600_000, timeoutMs: 8_000, retries: 0 },
      );
      const sec = data.result?.[address];
      if (!sec) return empty;
      // Kecualikan akun pool/kontrak dari konsentrasi holder (tag/token_account)
      const holders = (sec.holders ?? []).filter((h) => !h.tag && h.is_locked !== 1);
      const top10 = holders.slice(0, 10).reduce((s, h) => s + (num(h.percent) ?? 0), 0);
      // LP burned: cek lp_holders yang tag "burn" / is_locked
      const lpHolders = sec.lp_holders ?? [];
      const lpBurnedPct = lpHolders
        .filter((h) => h.tag === "burn" || h.is_locked === 1)
        .reduce((s, h) => s + (num(h.percent) ?? 0) * 100, 0);
      return {
        ...empty,
        isHoneypot: sec.transfer_hook_whitelist === undefined ? null : false,
        isMintable: sec.mintable?.status === "1",
        mintAuthority: sec.mintable?.status === "1",
        freezeAuthority: sec.freezable?.status === "1",
        top10HolderPct: holders.length > 0 ? top10 * 100 : null,
        holderCount: num(sec.holder_count),
        creatorPct: num(sec.creator_percent) !== null ? (num(sec.creator_percent) ?? 0) * 100 : null,
        lpLockedOrBurned: lpHolders.length > 0 ? lpBurnedPct > 50 : null,
        lpLockedPct: lpHolders.length > 0 ? lpBurnedPct : null,
        dataLengkap: holders.length > 0,
        raw: sec,
      };
    }

    const chainId = EVM_CHAIN_ID[chain];
    const data = await getJson<{ result?: Record<string, EvmSec> }>(
      `${BASE}/token_security/${chainId}?contract_addresses=${address}`,
      { cacheTtlMs: 600_000, timeoutMs: 10_000, retries: 1 },
    );
    const key = Object.keys(data.result ?? {}).find(
      (k) => k.toLowerCase() === address.toLowerCase(),
    );
    const sec = key ? data.result![key] : undefined;
    if (!sec) return empty;

    const lpHolders = sec.lp_holders ?? [];
    const lpLockedPct = lpHolders
      .filter((h) => h.is_locked === 1 || h.tag === "burn" || /dead|0{6,}/i.test(h.address ?? ""))
      .reduce((s, h) => s + (num(h.percent) ?? 0) * 100, 0);
    // Kecualikan kontrak (pool, locker, dead address) dari konsentrasi holder
    const holders = (sec.holders ?? []).filter(
      (h) => h.is_contract !== 1 && h.is_locked !== 1 && !/dead|0{6,}$/i.test(h.address ?? ""),
    );
    const top10 = holders.slice(0, 10).reduce((s, h) => s + (num(h.percent) ?? 0), 0) * 100;

    return {
      ...empty,
      isHoneypot: boolStr(sec.is_honeypot),
      buyTaxPct: num(sec.buy_tax) !== null ? (num(sec.buy_tax) ?? 0) * 100 : null,
      sellTaxPct: num(sec.sell_tax) !== null ? (num(sec.sell_tax) ?? 0) * 100 : null,
      isMintable: boolStr(sec.is_mintable),
      isOpenSource: boolStr(sec.is_open_source),
      canTakeBackOwnership: boolStr(sec.can_take_back_ownership),
      lpLockedOrBurned: lpHolders.length > 0 ? lpLockedPct > 50 : null,
      lpLockedPct: lpHolders.length > 0 ? lpLockedPct : null,
      top10HolderPct: holders.length > 0 ? top10 : null,
      holderCount: num(sec.holder_count),
      creatorPct: num(sec.creator_percent) !== null ? (num(sec.creator_percent) ?? 0) * 100 : null,
      dataLengkap: sec.is_honeypot !== undefined,
      raw: sec,
    };
  } catch (err) {
    logger.warn({ err: String(err), chain, address }, "fetchSecurity gagal");
    return empty;
  }
}

interface EvmSec {
  is_honeypot?: string;
  buy_tax?: string;
  sell_tax?: string;
  is_mintable?: string;
  is_open_source?: string;
  can_take_back_ownership?: string;
  holder_count?: string;
  creator_percent?: string;
  holders?: Array<{ address?: string; percent?: string; is_contract?: number; is_locked?: number; tag?: string }>;
  lp_holders?: Array<{ address?: string; percent?: string; is_locked?: number; tag?: string }>;
}

interface SolanaSec {
  mintable?: { status?: string };
  freezable?: { status?: string };
  holder_count?: string;
  creator_percent?: string;
  transfer_hook_whitelist?: unknown;
  holders?: Array<{ address?: string; percent?: string; is_locked?: number; tag?: string }>;
  lp_holders?: Array<{ address?: string; percent?: string; is_locked?: number; tag?: string }>;
}
