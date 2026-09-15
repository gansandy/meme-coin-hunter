// Tipe umum antar-collector.
// "arc" (Circle L1, gas = USDC, mainnet 16 Sep 2026): harga dari GeckoTerminal (DexScreener belum mengindeks), dagang GMGN.
export type Chain = "solana" | "bsc" | "base" | "robinhood" | "arc";

export interface DiscoveredToken {
  chain: Chain;
  address: string;
  pairAddress?: string;
  symbol?: string;
  name?: string;
  priceUsd?: number;
  mcapUsd?: number;
  liquidityUsd?: number;
  vol24hUsd?: number;
  vol1hUsd?: number;
  buys1h?: number;
  sells1h?: number;
  buys24h?: number;
  sells24h?: number;
  holderCount?: number;
  pairCreatedAt?: number;
  source: string;
}

export interface Candle {
  ts: number; // detik epoch
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SecurityReport {
  chain: Chain;
  address: string;
  isHoneypot: boolean | null;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  isMintable: boolean | null;
  isOpenSource: boolean | null;
  canTakeBackOwnership: boolean | null;
  lpLockedOrBurned: boolean | null;
  lpLockedPct: number | null;
  top10HolderPct: number | null;
  holderCount: number | null;
  creatorPct: number | null;
  freezeAuthority: boolean | null; // solana
  mintAuthority: boolean | null; // solana
  dataLengkap: boolean;
  raw?: unknown;
}

export interface HolderInfo {
  address: string;
  usdValue: number | null;
  pct: number | null;
  avgEntryMcapUsd?: number | null;
  unrealizedProfitPct?: number | null;
  tag?: string | null;
  tags?: string[]; // tag perilaku GMGN (sniper, bundler, sandwich_bot, smart_degen, …)
  mencurigakan?: boolean | null; // is_suspicious
  pegangSejak?: number | null; // start_holding_at (detik epoch)
}

export interface HolderReport {
  holders: HolderInfo[];
  holderCount: number | null;
  sumber: "gmgn" | "birdeye" | "goplus" | "tidak-ada";
  dataLengkap: boolean;
}
