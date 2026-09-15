import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getConfig, ROOT_DIR } from "../config.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { Chain } from "../collectors/types.js";

// KLIEN DAGANG GMGN OpenAPI (https://openapi.gmgn.ai) — permintaan BERTANDA TANGAN.
// Format (dari gmgn-cli 1.6.0 client/signer.js):
//   query  = {...param, timestamp (detik), client_id (uuid)}
//   pesan  = `${subPath}:${query terurut abjad k=v&k=v}:${body JSON atau ""}:${timestamp}`
//   tanda  = Ed25519 atas byte UTF-8 pesan → base64 → header X-Signature; kunci API → X-APIKEY.
// Kunci tanda tangan = kunci PERMINTAAN (bukan kunci wallet): dibuat di server
// (config/gmgn-signing.key, chmod 600); user hanya mengunggah kunci publiknya ke gmgn.ai/ai.
// Kunci wallet TIDAK PERNAH ada di sisi kita — GMGN yang memegang wallet dagangnya.

const HOST = "https://openapi.gmgn.ai";
const UA = "gmgn-cli/1.6.0 (memehunter-v2)";
export const CHAIN_GMGN: Record<Chain, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
// Arc: USDC native 18 desimal (eth_getBalance/msg.value); antarmuka ERC-20 USDC 0x3600…0000 memakai 6 desimal — satu saldo, jangan dicampur.
export const DESIMAL_NATIVE: Record<Chain, number> = { solana: 9, bsc: 18, base: 18, robinhood: 18, arc: 18 };
export const SIMBOL_NATIVE: Record<Chain, string> = { solana: "SOL", bsc: "BNB", base: "ETH", robinhood: "ETH", arc: "USDC" };

let pemCache: { path: string; pem: string } | null = null;

function jalurKunci(): string {
  const rel = getConfig().gmgnTrade.kunciTandaTangan;
  return path.isAbsolute(rel) ? rel : path.join(ROOT_DIR, rel);
}

function kunciPem(): string | null {
  const p = jalurKunci();
  if (pemCache && pemCache.path === p) return pemCache.pem;
  try {
    const pem = fs.readFileSync(p, "utf8");
    crypto.createPrivateKey(pem); // validasi format
    pemCache = { path: p, pem };
    return pem;
  } catch {
    return null;
  }
}

export function kunciApiTrade(): string | null {
  const k = getConfig().gmgnTrade.apiKey;
  return k && k.trim().length > 0 ? k.trim() : null;
}

/** Kunci publik (PEM) pasangan kunci tanda tangan — untuk ditempel user di formulir GMGN. */
export function kunciPublikPem(): string | null {
  const pem = kunciPem();
  if (!pem) return null;
  try {
    return crypto.createPublicKey(pem).export({ type: "spki", format: "pem" }).toString().trim();
  } catch {
    return null;
  }
}

export function walletUntuk(chain: Chain): string | null {
  const t = getConfig().gmgnTrade;
  if (chain === "solana") return t.walletSolana && t.walletSolana.trim() ? t.walletSolana.trim() : null;
  return t.walletEvm && t.walletEvm.trim() ? t.walletEvm.trim().toLowerCase() : null;
}

export function alamatToken(chain: Chain, address: string): string {
  return chain === "solana" ? address : address.toLowerCase();
}

/** Kesiapan modul: kunci API, kunci tanda tangan, wallet untuk chain yang diaktifkan. */
export function siapTrade(): { siap: boolean; alasan: string[] } {
  const t = getConfig().gmgnTrade;
  const alasan: string[] = [];
  if (!kunciApiTrade()) alasan.push("kunci API dagang belum dipasang (scripts/pasang-gmgn-trade.cjs)");
  if (!kunciPem()) alasan.push(`kunci tanda tangan tidak terbaca (${jalurKunci()})`);
  for (const c of t.chains) if (!walletUntuk(c as Chain)) alasan.push(`alamat wallet untuk ${c} belum diisi`);
  return { siap: alasan.length === 0, alasan };
}

export interface HasilGmgn<T = Record<string, unknown>> {
  ok: boolean;
  code: number | null;
  msg: string;
  data: T | null;
  http: number;
  raw: string;
}

function buildMessage(subPath: string, query: Record<string, string | number>, body: string, timestamp: number): string {
  const sorted = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(query[k]))}`)
    .join("&");
  return `${subPath}:${sorted}:${body}:${timestamp}`;
}

export async function permintaanTandaTangan<T = Record<string, unknown>>(
  method: "GET" | "POST",
  subPath: string,
  query: Record<string, string | number>,
  body: unknown | null,
): Promise<HasilGmgn<T>> {
  const apiKey = kunciApiTrade();
  const pem = kunciPem();
  if (!apiKey) return { ok: false, code: null, msg: "kunci API dagang belum dipasang", data: null, http: 0, raw: "" };
  if (!pem) return { ok: false, code: null, msg: "kunci tanda tangan tidak terbaca", data: null, http: 0, raw: "" };

  const timestamp = Math.floor(Date.now() / 1000);
  const q: Record<string, string | number> = { ...query, timestamp, client_id: crypto.randomUUID() };
  const bodyStr = body !== null && body !== undefined ? JSON.stringify(body) : "";
  const pesan = buildMessage(subPath, q, bodyStr, timestamp);
  let signature: string;
  try {
    signature = crypto.sign(null, Buffer.from(pesan, "utf8"), pem).toString("base64");
  } catch (err) {
    return { ok: false, code: null, msg: `gagal menandatangani: ${String(err)}`, data: null, http: 0, raw: "" };
  }
  const url = new URL(HOST + subPath);
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, String(v));

  try {
    const res = await fetch(url, {
      method,
      headers: { "X-APIKEY": apiKey, "X-Signature": signature, "Content-Type": "application/json", "User-Agent": UA },
      body: method === "POST" ? bodyStr || undefined : undefined,
      signal: AbortSignal.timeout(25_000),
    });
    const raw = await res.text();
    let j: { code?: unknown; msg?: unknown; message?: unknown; error?: unknown; data?: unknown } | null = null;
    try {
      j = JSON.parse(raw);
    } catch {
      j = null;
    }
    const code = j && typeof j.code === "number" ? j.code : null;
    const msg = String(j?.msg ?? j?.message ?? j?.error ?? (res.ok ? "" : `HTTP ${res.status}`));
    const ok = res.ok && code === 0;
    if (!ok) logger.warn({ subPath, http: res.status, code, msg, raw: raw.slice(0, 400) }, "GMGN dagang: permintaan gagal");
    return { ok, code, msg, data: (j?.data as T | undefined) ?? null, http: res.status, raw: raw.slice(0, 3000) };
  } catch (err) {
    return { ok: false, code: null, msg: String(err), data: null, http: 0, raw: "" };
  }
}

// ---------------- Endpoint dagang ----------------

export interface ParamSwap {
  chain: string;
  from_address: string;
  input_token: string;
  output_token: string;
  input_amount: string; // unit terkecil (wei/lamport); "0" bila memakai input_amount_bps
  input_amount_bps?: string; // persen saldo × 100 (5000 = 50%) — hanya bila input_token bukan mata uang chain
  slippage?: number;
  auto_slippage?: boolean;
  is_anti_mev?: boolean;
  gas_price?: string;
  priority_fee?: string;
  tip_fee?: string;
  // Order kondisi sisi server GMGN yang ditempelkan ke swap (dibuat GMGN setelah swap sukses, best-effort)
  condition_orders?: KondisiOrder[];
  sell_ratio_type?: "buy_amount" | "hold_amount";
}

/** Sub-order kondisi GMGN (gmgn-cli 1.6.0 StrategyConditionOrder): profit_stop / loss_stop (+_trace = trailing,
 *  butuh drawdown_rate). price_scale = % naik (profit) atau % turun (loss) dari harga beli; sell_ratio = % dijual. */
export interface KondisiOrder {
  order_type: "profit_stop" | "loss_stop" | "profit_stop_trace" | "loss_stop_trace";
  side: "sell";
  price_scale?: string;
  sell_ratio: string;
  drawdown_rate?: string;
}

/** group_tag wajib: "STMix" = order kondisi/smart trade (yang ditempelkan ke swap), "LimitOrder" = limit biasa. */
export function daftarStrategi(chain: Chain, extra: Record<string, string | number> = {}) {
  return permintaanTandaTangan("GET", "/v1/trade/strategy/orders", { chain: CHAIN_GMGN[chain], group_tag: "STMix", ...extra }, null);
}

export function batalkanStrategi(chain: Chain, from: string, orderId: string, extra: Record<string, unknown> = {}) {
  // Order LimitOrder (stop_loss/take_profit mandiri) HANYA batal bila body memuat order_type: "limit_order" (uji 8 Sep 2026
  // 14:55: tanpa itu jawaban code 0 tapi order tetap open/running). Order swap (STMix) tetap tanpa extra.
  return permintaanTandaTangan("POST", "/v1/trade/strategy/cancel", {}, { chain: CHAIN_GMGN[chain], from_address: from, order_id: orderId, ...extra });
}

export function quoteTrade(chain: Chain, from: string, input: string, output: string, amount: string, slippage: number) {
  return permintaanTandaTangan("GET", "/v1/trade/quote", {
    chain: CHAIN_GMGN[chain],
    from_address: from,
    input_token: input,
    output_token: output,
    input_amount: amount,
    slippage,
  }, null);
}

export function swapTrade(params: ParamSwap) {
  return permintaanTandaTangan("POST", "/v1/trade/swap", {}, params);
}

export function queryOrder(orderId: string, chain: Chain) {
  return permintaanTandaTangan("GET", "/v1/trade/query_order", { order_id: orderId, chain: CHAIN_GMGN[chain] }, null);
}

export function gasPrice(chain: Chain) {
  return permintaanTandaTangan("GET", "/v1/trade/gas_price", { chain: CHAIN_GMGN[chain] }, null);
}

// ---------------- Pembantu ----------------

/** Ambil nilai pertama yang ada dari beberapa nama field (bentuk respons GMGN belum baku). */
export function ambil(obj: unknown, kunci: string[]): unknown {
  if (!obj || typeof obj !== "object") return undefined;
  const o = obj as Record<string, unknown>;
  for (const k of kunci) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  // satu tingkat lebih dalam (data.order, data.result, data.tx; query_order GMGN: data.report)
  for (const anak of ["report", "order", "result", "tx", "transaction", "swap"]) {
    const a = o[anak];
    if (a && typeof a === "object") {
      const r = ambil(a, kunci);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

/** Jumlah native (mis. 0,0025 ETH) → string unit terkecil tanpa kehilangan presisi. */
export function keUnit(jumlah: number, desimal: number): string {
  if (!Number.isFinite(jumlah) || jumlah <= 0) return "0";
  const nano = BigInt(Math.round(jumlah * 1e9));
  return desimal >= 9 ? (nano * 10n ** BigInt(desimal - 9)).toString() : (nano / 10n ** BigInt(9 - desimal)).toString();
}

export function dariUnit(unit: string | number | bigint | undefined | null, desimal: number): number | null {
  if (unit === undefined || unit === null || unit === "") return null;
  try {
    const b = BigInt(String(unit).split(".")[0]!);
    return Number(b) / 10 ** desimal;
  } catch {
    const n = Number(unit);
    return Number.isFinite(n) ? n / 10 ** desimal : null;
  }
}

const ID_COINGECKO: Record<Chain, string> = { solana: "solana", bsc: "binancecoin", base: "ethereum", robinhood: "ethereum", arc: "usd-coin" };
const WRAPPED: Partial<Record<Chain, string>> = {
  solana: "So11111111111111111111111111111111111111112",
  bsc: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  base: "0x4200000000000000000000000000000000000006",
};
const DEX_CHAIN: Record<Chain, string> = { solana: "solana", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
const hargaCache = new Map<Chain, { pada: number; usd: number }>();

/** Harga USD mata uang chain (ETH/BNB/SOL) — CoinGecko, cadangan DexScreener pair wrapped. */
export async function hargaNativeUsd(chain: Chain): Promise<number | null> {
  if (chain === "arc") return 1; // gas Arc = USDC
  const c = hargaCache.get(chain);
  if (c && Date.now() - c.pada < 60_000) return c.usd;
  try {
    const id = ID_COINGECKO[chain];
    const j = await getJson<Record<string, { usd?: number }>>(
      `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`,
      { cacheTtlMs: 60_000, retries: 0, timeoutMs: 8_000 },
    );
    const usd = j?.[id]?.usd;
    if (typeof usd === "number" && usd > 0) {
      hargaCache.set(chain, { pada: Date.now(), usd });
      return usd;
    }
  } catch (err) {
    logger.debug({ err: String(err) }, "harga native CoinGecko gagal");
  }
  const w = WRAPPED[chain];
  if (w) {
    try {
      const pairs = await getJson<Array<{ priceUsd?: string }>>(`https://api.dexscreener.com/tokens/v1/${DEX_CHAIN[chain]}/${w}`, {
        cacheTtlMs: 60_000,
        retries: 0,
        timeoutMs: 8_000,
      });
      const usd = Number(pairs?.[0]?.priceUsd);
      if (Number.isFinite(usd) && usd > 0) {
        hargaCache.set(chain, { pada: Date.now(), usd });
        return usd;
      }
    } catch (err) {
      logger.debug({ err: String(err) }, "harga native DexScreener gagal");
    }
  }
  return c?.usd ?? null;
}
