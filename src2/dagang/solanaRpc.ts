import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { catatRpc, hematUrut } from "../util/kreditRpc.js";

// RPC SOLANA UNTUK JALUR LIVE (10 Sep 2026): pembacaan saldo & transaksi wallet dagang GMGN di Solana —
// pasangan saldoTokenEvm()/rpcEvm() di eksekutorLive.ts. Hanya panggilan BACA, sedikit, lewat Helius
// (fomoWallet.rpc.solana[0], terpasang 8 Sep 2026) → cadangan RPC publik. Modul ini TANPA DB supaya bisa
// dipakai skrip uji readonly (src2/alat/dry-run-solana.ts); cache desimal per mint diurus pemanggil (kv).
// URL RPC tidak pernah dicetak/dilempar dalam pesan galat (mengandung api-key).

export const WSOL = "So11111111111111111111111111111111111111112";
const RPC_SOLANA_PUBLIK = "https://api.mainnet-beta.solana.com";
const DESIMAL_SOL = 9;

/** Daftar URL RPC Solana: config fomoWallet.rpc.solana (Helius) lalu cadangan publik, tanpa duplikat. */
export function urlRpcSolana(): string[] {
  const c = getConfig().fomoWallet.rpc["solana" satisfies Chain] ?? [];
  return hematUrut([...new Set([...c, RPC_SOLANA_PUBLIK].filter(Boolean))]); // QuickNode (berbayar) paling akhir (27 Sep)
}

/** Samarkan api-key untuk log/laporan. */
export function samarkanUrl(url: string): string {
  return url.replace(/api-key=[^&]+/i, "api-key=***").replace(/\/[A-Za-z0-9_-]{24,}(\/|$)/, "/***$1");
}

/** JSON-RPC Solana sederhana: coba tiap URL berurutan; galat RPC ({error}) → URL berikutnya. */
export async function rpcSolana<T = unknown>(method: string, params: unknown[], timeoutMs = 12_000): Promise<T> {
  let terakhir: unknown = null;
  for (const url of urlRpcSolana()) {
    try {
      catatRpc(url, "http");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const j = (await res.json()) as { result?: T; error?: { message?: string; code?: number } };
      if (j.error) { terakhir = new Error(`${method}: ${j.error.message ?? "rpc error"} (${j.error.code ?? "?"})`); continue; }
      return j.result as T;
    } catch (err) {
      terakhir = err instanceof Error ? new Error(`${method}: ${err.message}`) : new Error(`${method}: ${String(err)}`);
    }
  }
  throw terakhir ?? new Error(`${method}: rpc solana gagal`);
}

interface AkunTokenParsed {
  pubkey: string;
  account: { data?: { parsed?: { info?: { mint?: string; owner?: string; tokenAmount?: { amount?: string; decimals?: number } } } } };
}

/**
 * Saldo SPL token (satuan mentah, bigint) milik wallet untuk satu mint: getTokenAccountsByOwner(jsonParsed, filter mint)
 * — mencakup Token-2022 (filter mint tidak bergantung program). Semua akun token dijumlahkan; tidak ada akun → 0n.
 * null hanya bila RPC tidak menjawab.
 */
export async function saldoTokenSolana(wallet: string, mint: string): Promise<bigint | null> {
  try {
    const r = await rpcSolana<{ value?: AkunTokenParsed[] }>("getTokenAccountsByOwner", [wallet, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    let total = 0n;
    for (const a of r?.value ?? []) {
      const amt = a.account?.data?.parsed?.info?.tokenAmount?.amount;
      if (amt && /^\d+$/.test(amt)) total += BigInt(amt);
    }
    return total;
  } catch {
    return null;
  }
}

/** Alamat akun token (ATA/akun lain) wallet untuk satu mint — untuk log; kosong bila tidak ada akun. */
export async function akunTokenSolana(wallet: string, mint: string): Promise<string[]> {
  try {
    const r = await rpcSolana<{ value?: AkunTokenParsed[] }>("getTokenAccountsByOwner", [wallet, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    return (r?.value ?? []).map((a) => a.pubkey).filter(Boolean);
  } catch {
    return [];
  }
}

/** Desimal mint: getTokenSupply (murah) → cadangan getAccountInfo jsonParsed. null bila keduanya gagal. */
export async function desimalMintSolanaRpc(mint: string): Promise<number | null> {
  try {
    const r = await rpcSolana<{ value?: { decimals?: number } }>("getTokenSupply", [mint, { commitment: "confirmed" }]);
    const d = r?.value?.decimals;
    if (typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 18) return d;
  } catch { /* coba getAccountInfo */ }
  try {
    const r = await rpcSolana<{ value?: { data?: { parsed?: { info?: { decimals?: number } } } } }>("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
    const d = r?.value?.data?.parsed?.info?.decimals;
    if (typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 18) return d;
  } catch { /* abaikan */ }
  return null;
}

/** Saldo SOL wallet (lamport, bigint); null bila RPC tidak menjawab. */
export async function saldoNativeSolana(wallet: string): Promise<bigint | null> {
  try {
    const r = await rpcSolana<{ value?: number | string }>("getBalance", [wallet, { commitment: "confirmed" }]);
    const v = r?.value;
    if (v === undefined || v === null) return null;
    return BigInt(String(v).split(".")[0]!);
  } catch {
    return null;
  }
}

export interface SignaturSolana { signature: string; slot: number; blockTime: number | null; err: unknown }

/** Signature transaksi terbaru wallet (terbaru dulu), maksimal `limit`; `until` = berhenti di signature yang sudah diperiksa. */
export async function signaturWallet(wallet: string, limit: number, until?: string | null): Promise<SignaturSolana[]> {
  const opsi: Record<string, unknown> = { limit: Math.max(1, Math.min(1000, limit)), commitment: "confirmed" };
  if (until) opsi.until = until;
  const r = await rpcSolana<SignaturSolana[] | null>("getSignaturesForAddress", [wallet, opsi]);
  return (r ?? []).filter((s) => typeof s?.signature === "string");
}

export interface RingkasTxSolana {
  signature: string;
  slot: number;
  blockTime: number | null;
  gagal: boolean;
  /** lamport masuk ke wallet (post − pre pada akun wallet; sudah bersih biaya karena wallet pembayar fee); negatif = keluar */
  deltaLamport: bigint;
  /** token mint keluar dari wallet (pre − post, satuan mentah, semua akun token milik wallet); negatif = masuk */
  tokenKeluar: bigint;
}

interface SaldoTokenTx { accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { amount?: string } }
interface TxParsed {
  slot?: number;
  blockTime?: number | null;
  meta?: {
    err?: unknown;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: SaldoTokenTx[];
    postTokenBalances?: SaldoTokenTx[];
  };
  transaction?: { message?: { accountKeys?: Array<{ pubkey?: string } | string> } };
}

/**
 * Baca satu transaksi (jsonParsed, versi 0 didukung) dan ringkas pengaruhnya pada wallet untuk satu mint.
 * null bila transaksi tidak ditemukan / RPC gagal.
 */
export async function ringkasTxSolana(signature: string, wallet: string, mint: string): Promise<RingkasTxSolana | null> {
  let tx: TxParsed | null;
  try {
    tx = await rpcSolana<TxParsed | null>("getTransaction", [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]);
  } catch {
    return null;
  }
  if (!tx?.meta) return null;
  const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey ?? ""));
  const idx = keys.indexOf(wallet);
  const pre = tx.meta.preBalances ?? [];
  const post = tx.meta.postBalances ?? [];
  const deltaLamport = idx >= 0 && pre[idx] !== undefined && post[idx] !== undefined ? BigInt(post[idx]!) - BigInt(pre[idx]!) : 0n;
  const jumlah = (arr: SaldoTokenTx[] | undefined): bigint => {
    let t = 0n;
    for (const b of arr ?? []) {
      if (b.mint !== mint || (b.owner && b.owner !== wallet)) continue;
      const a = b.uiTokenAmount?.amount;
      if (a && /^\d+$/.test(a)) t += BigInt(a);
    }
    return t;
  };
  const tokenKeluar = jumlah(tx.meta.preTokenBalances) - jumlah(tx.meta.postTokenBalances);
  return { signature, slot: tx.slot ?? 0, blockTime: tx.blockTime ?? null, gagal: tx.meta.err !== null && tx.meta.err !== undefined, deltaLamport, tokenKeluar };
}

export function lamportKeSol(l: bigint): number {
  return Number(l) / 10 ** DESIMAL_SOL;
}
