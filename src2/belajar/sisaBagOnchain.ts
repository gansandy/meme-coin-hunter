// SISA BAG ON-CHAIN KOL (25 Sep 2026, pemilik: "sisa bag on chain boleh"). Alert jual copyfomo/degentape tidak selalu
// lengkap (jual kecil tak terlihat, porsi tak disebut) → untuk KOL yang dompetnya kita tahu (fomo_wallet + dt_tape,
// alamat asli per chain) baca SALDO token itu langsung di chain dan bandingkan dengan token yang ia beli.
// Contoh kasus: picadura JOLLY — tape mencatat "jual" $18, saldo on-chain 21,5 jt token = ±100 % bag masih dipegang.
// Beban: 1 panggilan RPC per KOL (+1 desimal sekali per token, di-cache kv), maks 6 KOL per kartu, cache 2 mnt per
// (KOL, token). EVM lewat RPC publik (tanpa jatah GMGN), Solana lewat RPC bot (Helius/publik).
import type Database from "better-sqlite3";
import { kvGet, kvSet } from "../db/database.js";
import { desimalMintSolanaRpc, saldoTokenSolana } from "../dagang/solanaRpc.js";

// sama dengan RPC_EVM di dagang/eksekutorLive.ts (tidak diimpor dari sana: modul live tidak disentuh)
const RPC_EVM: Record<string, string> = {
  robinhood: "https://rpc.mainnet.chain.robinhood.com",
  bsc: "https://bsc-dataseed.binance.org",
  base: "https://mainnet.base.org",
};
const normAlamat = (chain: string, a: string): string => (chain === "solana" || !/^0x[0-9a-fA-F]+$/.test(a) ? a : a.toLowerCase());

async function ethCall(chain: string, to: string, data: string): Promise<bigint | null> {
  const rpc = RPC_EVM[chain];
  if (!rpc) return null;
  try {
    const res = await fetch(rpc, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }) });
    const j = (await res.json()) as { result?: string };
    return j.result && /^0x[0-9a-fA-F]*$/.test(j.result) ? BigInt(j.result === "0x" ? "0x0" : j.result) : null;
  } catch { return null; }
}

async function desimal(chain: string, token: string): Promise<number | null> {
  const kunci = chain === "solana" ? `sol_desimal_${token}` : `evm_desimal_${chain}_${token.toLowerCase()}`;
  const c = kvGet(kunci);
  if (c !== null && c !== "" && Number.isInteger(Number(c))) return Number(c);
  const d = chain === "solana" ? await desimalMintSolanaRpc(token) : await ethCall(chain, token, "0x313ce567").then((v) => (v === null ? null : Number(v)));
  if (d !== null && Number.isInteger(d) && d >= 0 && d <= 36) { kvSet(kunci, String(d)); return d; }
  return null;
}

async function saldoMentah(chain: string, wallet: string, token: string): Promise<bigint | null> {
  if (chain === "solana") return saldoTokenSolana(wallet, token);
  return ethCall(chain, token, "0x70a08231" + wallet.toLowerCase().replace(/^0x/, "").padStart(64, "0"));
}

// Alamat dt_tape per (handle, chain) di-cache 10 mnt (4 Okt 2026, lag event loop): DISTINCT … LIMIT 3 memindai SEMUA baris
// tape handle itu bila dompetnya < 3 (kasus umum) — 0,4–1,5 dtk event loop berhenti PER handle, sampai 6 handle per kartu
// conviction (teksSisaBanyak), tepat di jalur pengiriman kartu. Dompet KOL di tape nyaris tidak pernah berubah.
const TTL_DOMPET_TAPE_MS = 10 * 60_000;
const cacheDompetTapePerDb = new WeakMap<Database.Database, Map<string, { pada: number; w: string[] }>>();
function dompetTape(db: Database.Database, handle: string, chain: string): string[] {
  let cacheDompetTape = cacheDompetTapePerDb.get(db);
  if (!cacheDompetTape) { cacheDompetTape = new Map(); cacheDompetTapePerDb.set(db, cacheDompetTape); }
  const k = `${chain}|${handle}`, now = Date.now(), c = cacheDompetTape.get(k);
  if (c && now - c.pada < TTL_DOMPET_TAPE_MS) return c.w;
  let w: string[] = [];
  // 5 Okt 2026 (log server: 16× SQL LAMBAT, total 11,6 dtk/±2,5 j): DISTINCT memindai SEMUA baris handle (dt_tape 1,6 jt baris) + B-tree sementara.
  // Kini 300 baris TERBARU lewat indeks (handle, ts DESC) — berhenti cepat — lalu 3 wallet unik terbaru diambil di JS.
  try { w = [...new Set((db.prepare("SELECT wallet_chain w FROM dt_tape WHERE handle = ? AND chain = ? AND wallet_chain IS NOT NULL ORDER BY ts DESC LIMIT 300").all(handle, chain) as Array<{ w: string }>).map((r) => r.w))].slice(0, 3); }
  catch { return []; } // tabel belum ada / galat: jangan di-cache
  cacheDompetTape.set(k, { pada: now, w });
  if (cacheDompetTape.size > 2_000) for (const [kk, v] of cacheDompetTape) if (now - v.pada >= TTL_DOMPET_TAPE_MS) cacheDompetTape.delete(kk);
  return w;
}

/** Dompet KOL per chain yang kita kenal (fomo_wallet terverifikasi + alamat asli di tape degentape). */
export function walletKol(db: Database.Database, handle: string, chain: string): string[] {
  const w = new Set<string>();
  const aman = <T>(fn: () => T[]): T[] => { try { return fn(); } catch { return []; } };
  for (const r of aman(() => db.prepare("SELECT wallet FROM fomo_wallet WHERE lower(handle) = lower(?) AND chain = ?").all(handle, chain) as Array<{ wallet: string }>)) w.add(normAlamat(chain, r.wallet));
  for (const x of dompetTape(db, handle, chain)) w.add(normAlamat(chain, x));
  return [...w].slice(0, 3);
}

/** Token yang dibeli KOL (perkiraan dari $ ÷ harga): tape degentape (tx on-chain) bila ada, selain itu alert copyfomo. */
export function tokenDibeli(db: Database.Database, handle: string, chain: string, ca: string): number | null {
  const jumlah = (rows: Array<{ u: number | null; p: number | null }>) => rows.reduce((x, r) => x + (r.u && r.p && r.p > 0 ? r.u / r.p : 0), 0);
  try {
    const dt = jumlah(db.prepare("SELECT usd u, price p FROM dt_tape WHERE token = ? AND chain = ? AND handle = ? AND side = 'buy' AND kind = 'swap'").all(ca, chain, handle) as Array<{ u: number | null; p: number | null }>);
    if (dt > 0) return dt;
    const ka = jumlah(db.prepare("SELECT size_usd u, harga p FROM kol_alert WHERE ca = ? AND chain = ? AND lower(handle) = lower(?) AND arah IN ('beli','buy')").all(ca, chain, handle) as Array<{ u: number | null; p: number | null }>);
    return ka > 0 ? ka : null;
  } catch { return null; }
}

/** Harga terakhir yang kita lihat untuk token (alert/tape) — hanya untuk menaksir nilai $ sisa bag. */
export function hargaTerakhir(db: Database.Database, chain: string, ca: string): number | null {
  try {
    const a = db.prepare("SELECT harga p, pada t FROM kol_alert WHERE ca = ? AND chain = ? AND harga > 0 ORDER BY pada DESC LIMIT 1").get(ca, chain) as { p: number; t: number } | undefined;
    const b = db.prepare("SELECT price p, ts t FROM dt_tape WHERE token = ? AND chain = ? AND price > 0 ORDER BY ts DESC LIMIT 1").get(ca, chain) as { p: number; t: number } | undefined;
    return (a && b ? (a.t >= b.t ? a : b) : a ?? b)?.p ?? null;
  } catch { return null; }
}

export interface SisaOnchain { token: number; usd: number | null; pctDariBeli: number | null }

/** FUNGSI MURNI: teks singkat untuk kartu. */
export function teksSisaOnchain(s: SisaOnchain | null): string {
  if (!s) return "";
  if (s.token <= 0) return "⛓ on-chain: <b>0 — sudah keluar semua</b>";
  const pct = s.pctDariBeli === null ? "" : s.pctDariBeli >= 0.995 ? " (±100% bag)" : ` (sisa ±${Math.round(s.pctDariBeli * 100)}% bag)`;
  return `⛓ on-chain: pegang${s.usd !== null ? ` ≈$${Math.round(s.usd).toLocaleString("en-US")}` : ""}${pct}`;
}

const cache = new Map<string, { pada: number; nilai: SisaOnchain | null }>();

/** Sisa bag on-chain satu KOL; null = dompet tidak dikenal atau RPC tidak menjawab (UNKNOWN ≠ 0). */
export async function sisaBagOnchain(db: Database.Database, chain: string, ca: string, handle: string, nowMs = Date.now()): Promise<SisaOnchain | null> {
  const k = `${chain}|${ca}|${handle.toLowerCase()}`;
  const c = cache.get(k);
  if (c && nowMs - c.pada < 120_000) return c.nilai;
  const wallets = walletKol(db, handle, chain);
  if (!wallets.length) return null;
  const des = await desimal(chain, ca);
  if (des === null) return null;
  const saldo = await Promise.all(wallets.map((w) => saldoMentah(chain, w, ca)));
  if (saldo.some((v) => v === null)) { cache.set(k, { pada: nowMs, nilai: null }); return null; }
  const token = Number(saldo.reduce<bigint>((x, v) => x + (v ?? 0n), 0n)) / 10 ** des;
  const beli = tokenDibeli(db, handle, chain, ca), harga = hargaTerakhir(db, chain, ca);
  const nilai: SisaOnchain = { token, usd: harga ? token * harga : null, pctDariBeli: beli ? Math.min(1, token / beli) : null };
  cache.set(k, { pada: nowMs, nilai });
  if (cache.size > 500) for (const [kk, v] of cache) if (nowMs - v.pada > 600_000) cache.delete(kk);
  return nilai;
}

/** Banyak KOL sekaligus (paralel, maks 6) → peta handle(lower) → teks kartu (hanya yang terbaca). */
export async function teksSisaBanyak(db: Database.Database, chain: string, ca: string, handles: string[], nowMs = Date.now()): Promise<Map<string, string>> {
  const unik = [...new Set(handles.map((h) => h.toLowerCase()))].slice(0, 6);
  const asli = new Map(handles.map((h) => [h.toLowerCase(), h]));
  const hasil = await Promise.all(unik.map((h) => sisaBagOnchain(db, chain, ca, asli.get(h)!, nowMs).catch(() => null)));
  const out = new Map<string, string>();
  unik.forEach((h, i) => { const t = teksSisaOnchain(hasil[i] ?? null); if (t) out.set(h, t); });
  return out;
}
