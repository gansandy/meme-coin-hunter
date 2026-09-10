import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

// KOLEKTOR PASIF SUMBER CHINA (10 Sep 2026, riset docs/SUMBER-CHINA.md).
// Tiga umpan publik tanpa login, hanya GET, disimpan ke tabel sumber_china:
//  1. 985monitor.xyz /fomo-leaderboards.json — papan PnL fomo.family 24h/7d/30d/all + aliansi (handle, uid, pnl; TANPA wallet).
//  2. 985monitor.xyz /fomo-events.json      — ±800 event terakhir beli/jual/tesis trader fomo.family lintas chain
//     (BSC ≈20%, Robinhood ≈33%), cermin publik feed 听风 (wind.jokkimon.club, yang aslinya wajib login).
//     Event BSC/Robinhood membawa txHash → bahan pencocokan handle ↔ wallet untuk FW (tanpa menunggu alert copyfomo).
//  3. rhtrenches.com /api/traders           — 147 trader fomo.family di Robinhood chain LENGKAP dengan alamat EVM.
//     Alamat fomo.family sama di semua chain EVM (29/29 yang sudah ada di fomo_wallet cocok handle-nya) →
//     KANDIDAT wallet BSC; tidak otomatis dipercaya (lihat daftarKandidatWallet()).
// Tidak memicu posisi, tidak memanggil RPC. Mati default (config sumberChina.aktif=false).

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const H985 = { "user-agent": UA, accept: "application/json", referer: "https://985monitor.xyz/" };
const HRH = { "user-agent": UA, accept: "application/json" };

// networkId fomo.family / defined.fi → nama chain bot
const CHAIN_DARI_NETWORK: Record<number, string> = {
  56: "bsc",
  4663: "robinhood",
  8453: "base",
  1399811149: "solana",
  792703809: "solana",
  1337: "hyperliquid",
};

export interface BarisSumberChina {
  sumber: string;
  jenis: string;
  chain: string | null;
  handle: string | null;
  wallet: string | null;
  ca: string | null;
  skor: number | null;
  peringkat: number | null;
  kunci: string;
  json_mentah: string;
  pada: number;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function chainDariEvent(e: { networkId?: unknown; chainName?: unknown }): string | null {
  const id = num(e.networkId);
  if (id !== null && CHAIN_DARI_NETWORK[id]) return CHAIN_DARI_NETWORK[id]!;
  const nama = String(e.chainName ?? "").toLowerCase();
  if (!nama) return null;
  if (nama === "bnb") return "bsc";
  return nama;
}

// ---------- 1. Leaderboard 985monitor ----------
interface Lb985 {
  updatedAt?: number;
  boards?: Record<string, Array<Record<string, unknown>>>;
  alliances?: Array<{ rank?: number; id?: string; name?: string; pnl?: number; memberCount?: number; members?: Array<Record<string, unknown>> }>;
  alliancesUpdatedAt?: number;
}

export async function ambilLeaderboard985(): Promise<BarisSumberChina[]> {
  const j = await getJson<Lb985>(`https://985monitor.xyz/fomo-leaderboards.json?t=${Date.now()}`, {
    headers: H985, retries: 0, timeoutMs: 20_000,
  });
  const pada = num(j.updatedAt) ?? Date.now();
  const out: BarisSumberChina[] = [];
  for (const [papan, baris] of Object.entries(j.boards ?? {})) {
    for (const r of baris) {
      const handle = String(r.handle ?? "");
      if (!handle) continue;
      out.push({
        sumber: "985monitor", jenis: "leaderboard", chain: null, handle, wallet: null, ca: null,
        skor: num(r.pnl), peringkat: num(r.rank),
        kunci: `985:lb:${papan}:${handle.toLowerCase()}:${pada}`,
        json_mentah: JSON.stringify({ papan, uid: r.uid, name: r.name, followers: r.followers, numTrades: r.numTrades, volume: r.volume, pnl: r.pnl }),
        pada,
      });
    }
  }
  const padaAl = num(j.alliancesUpdatedAt) ?? pada;
  for (const a of j.alliances ?? []) {
    for (const m of a.members ?? []) {
      const handle = String(m.handle ?? "");
      if (!handle) continue;
      out.push({
        sumber: "985monitor", jenis: "alliance", chain: null, handle, wallet: null, ca: null,
        skor: num(m.pnl), peringkat: num(a.rank),
        kunci: `985:al:${a.id ?? a.name}:${handle.toLowerCase()}:${padaAl}`,
        json_mentah: JSON.stringify({ aliansi: a.name, aliansiPnl: a.pnl, memberCount: a.memberCount, uid: m.uid, followers: m.followers, pnl: m.pnl, role: m.role }),
        pada: padaAl,
      });
    }
  }
  return out;
}

// ---------- 2. Feed event fomo.family (cermin 听风) ----------
interface Ev985 {
  key?: string; eventType?: string; feedType?: string; handle?: string; userName?: string; followers?: number;
  side?: string; usd?: number; amount?: number; tokenAddress?: string; networkId?: number; chainName?: string;
  symbol?: string; marketCap?: number; priceUsd?: number; vol24h?: number; pairCreatedAt?: number; comment?: string;
  ts?: number; receivedAt?: number; windLane?: string; windLatencyMs?: number; txHash?: string; windPos?: unknown;
}

export async function ambilEvents985(chains: string[], maks: number): Promise<BarisSumberChina[]> {
  const j = await getJson<{ ok?: boolean; updatedAt?: number; events?: Ev985[] }>(
    `https://985monitor.xyz/fomo-events.json?t=${Date.now()}`,
    { headers: H985, retries: 0, timeoutMs: 25_000 },
  );
  const izin = new Set(chains.map((c) => c.toLowerCase()));
  const out: BarisSumberChina[] = [];
  for (const e of (j.events ?? []).slice(0, maks)) {
    if (!e.key || !e.handle) continue;
    const chain = chainDariEvent(e);
    if (!chain || !izin.has(chain)) continue;
    const jenisEv = String(e.eventType ?? e.side ?? "").replace(/^FOMO_/, "").toLowerCase(); // buy/sell/thesis/transfer_in/cash/refund
    if (!["buy", "sell", "thesis", "transfer_in"].includes(jenisEv)) continue;
    const ts = num(e.ts);
    const pada = ts === null ? Date.now() : ts < 1e12 ? ts * 1000 : ts;
    out.push({
      sumber: "985monitor", jenis: "event", chain, handle: e.handle, wallet: null,
      ca: e.tokenAddress ? String(e.tokenAddress) : null,
      skor: num(e.usd), peringkat: null,
      kunci: `985:ev:${e.key}`,
      json_mentah: JSON.stringify({
        sisi: jenisEv, feedType: e.feedType, followers: e.followers, usd: e.usd, amount: e.amount, symbol: e.symbol,
        marketCap: e.marketCap, priceUsd: e.priceUsd, vol24h: e.vol24h, pairCreatedAt: e.pairCreatedAt,
        txHash: e.txHash ?? null, windLane: e.windLane, windLatencyMs: e.windLatencyMs, receivedAt: e.receivedAt,
        windPos: e.windPos ?? null, komentar: e.comment ? String(e.comment).slice(0, 300) : null,
      }),
      pada,
    });
  }
  return out;
}

// ---------- 3. Trader rhtrenches (Robinhood chain, dengan alamat) ----------
interface TraderRh {
  address?: string; handle?: string; display_name?: string; followers?: number; volume?: number; fills?: number;
  buys?: number; sells?: number; last_ts?: number; realized_pnl?: number; unrealized_pnl?: number; net_pnl?: number;
  closed_trades?: number; wins?: number; win_rate?: number | null; open_bags?: number; state?: string; active?: boolean;
}

export async function ambilTraderRh(jendela: string): Promise<BarisSumberChina[]> {
  const rows = await getJson<TraderRh[]>(`https://rhtrenches.com/api/traders?window=${encodeURIComponent(jendela)}&stocks=false`, {
    headers: HRH, retries: 0, timeoutMs: 20_000,
  });
  if (!Array.isArray(rows)) return [];
  const hari = new Date().toISOString().slice(0, 10); // satu potret per wallet per hari
  const out: BarisSumberChina[] = [];
  rows.forEach((t, i) => {
    const wallet = String(t.address ?? "").toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(wallet)) return;
    out.push({
      sumber: "rhtrenches", jenis: "trader", chain: "robinhood", handle: t.handle ? String(t.handle) : null, wallet, ca: null,
      skor: num(t.net_pnl), peringkat: i + 1,
      kunci: `rh:trader:${wallet}:${jendela}:${hari}`,
      json_mentah: JSON.stringify({
        jendela, display_name: t.display_name, followers: t.followers, volume: t.volume, fills: t.fills, buys: t.buys, sells: t.sells,
        last_ts: t.last_ts, realized_pnl: t.realized_pnl, unrealized_pnl: t.unrealized_pnl, net_pnl: t.net_pnl,
        closed_trades: t.closed_trades, wins: t.wins, win_rate: t.win_rate, open_bags: t.open_bags, state: t.state, active: t.active,
      }),
      pada: num(t.last_ts) ? Number(t.last_ts) * 1000 : Date.now(),
    });
  });
  return out;
}

// ---------- simpan ----------
export function simpanSumberChina(baris: BarisSumberChina[]): number {
  if (baris.length === 0) return 0;
  const db = getDb();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO sumber_china (sumber, jenis, chain, handle, wallet, ca, skor, peringkat, kunci, json_mentah, pada, dicatat)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const now = Date.now();
  let n = 0;
  const tx = db.transaction((rows: BarisSumberChina[]) => {
    for (const r of rows) {
      const res = ins.run(r.sumber, r.jenis, r.chain, r.handle, r.wallet, r.ca, r.skor, r.peringkat, r.kunci, r.json_mentah, r.pada, now);
      if (res.changes > 0) n++;
    }
  });
  tx(baris);
  return n;
}

export interface HasilTickSumberChina {
  leaderboard: number;
  events: number;
  trader: number;
  gagal: string[];
}

// Satu putaran: tiga GET, masing-masing gagal sendiri-sendiri tanpa menghentikan yang lain.
export async function sumberChinaTick(opts: { paksa?: boolean } = {}): Promise<HasilTickSumberChina> {
  const cfg = getConfig().sumberChina;
  const hasil: HasilTickSumberChina = { leaderboard: 0, events: 0, trader: 0, gagal: [] };
  if (!cfg.aktif && !opts.paksa) return hasil;
  if (cfg.leaderboard) {
    try { hasil.leaderboard = simpanSumberChina(await ambilLeaderboard985()); }
    catch (err) { hasil.gagal.push(`leaderboard: ${String(err).slice(0, 120)}`); }
  }
  if (cfg.events) {
    try { hasil.events = simpanSumberChina(await ambilEvents985(cfg.chains, cfg.maksEventPerTick)); }
    catch (err) { hasil.gagal.push(`events: ${String(err).slice(0, 120)}`); }
  }
  if (cfg.rhtrenches && cfg.chains.includes("robinhood")) {
    try { hasil.trader = simpanSumberChina(await ambilTraderRh(cfg.jendelaRh)); }
    catch (err) { hasil.gagal.push(`rhtrenches: ${String(err).slice(0, 120)}`); }
  }
  if (hasil.gagal.length) logger.warn({ gagal: hasil.gagal }, "sumber-china: sebagian umpan gagal");
  else logger.info(hasil, "sumber-china: baris baru");
  return hasil;
}

// ---------- kandidat wallet untuk FW (BUKAN otomatis dipercaya) ----------
export interface KandidatWallet {
  handle: string;
  wallet: string;
  netPnlUsd: number | null;
  fills: number | null;
  followers: number | null;
  sudahDiFomoWallet: string[]; // "chain:handle" yang sudah ada di fomo_wallet untuk wallet ini
}

// Alamat EVM fomo.family sama di semua chain → trader rhtrenches (Robinhood) = kandidat wallet BSC/Base.
// Mengembalikan potret terbaru per wallet; pemanggil yang memutuskan (verifikasi struk beli di chain tujuan dulu).
export function daftarKandidatWallet(minFills = 3): KandidatWallet[] {
  const db = getDb();
  const rows = db.prepare(
    `SELECT handle, wallet, skor, json_mentah FROM sumber_china
     WHERE sumber = 'rhtrenches' AND jenis = 'trader' AND wallet IS NOT NULL
     ORDER BY pada DESC`,
  ).all() as Array<{ handle: string | null; wallet: string; skor: number | null; json_mentah: string }>;
  const adaFw = db.prepare("SELECT chain, handle FROM fomo_wallet WHERE lower(wallet) = ?");
  const lihat = new Set<string>();
  const out: KandidatWallet[] = [];
  for (const r of rows) {
    if (!r.handle || lihat.has(r.wallet)) continue;
    lihat.add(r.wallet);
    let j: { fills?: number; followers?: number } = {};
    try { j = JSON.parse(r.json_mentah) as typeof j; } catch { /* abaikan */ }
    if ((num(j.fills) ?? 0) < minFills) continue;
    const sudah = (adaFw.all(r.wallet) as Array<{ chain: string; handle: string }>).map((x) => `${x.chain}:${x.handle}`);
    out.push({ handle: r.handle, wallet: r.wallet, netPnlUsd: r.skor, fills: num(j.fills), followers: num(j.followers), sudahDiFomoWallet: sudah });
  }
  return out;
}
