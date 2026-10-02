import crypto from "node:crypto";
import { getJson, isHostBanned } from "../util/http.js";
import { catatKejadianGmgn } from "../util/kejadianGmgn.js";
import { dataGmgnDitahan } from "../util/jalurLive.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import type { Candle, Chain, DiscoveredToken, HolderInfo, HolderReport, SecurityReport } from "./types.js";

// GMGN OpenAPI RESMI (https://openapi.gmgn.ai) — auth: header X-APIKEY + query
// timestamp (DETIK) & client_id. Paket gratis ~5 req/detik.
// Ini menggantikan endpoint web semi-privat yang rawan diblokir Cloudflare.

const HOST = "https://openapi.gmgn.ai";
const CHAIN_PATH: Record<Chain, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };

function aktif(): string | null {
  const key = getConfig().sumberData.gmgnApiKey;
  return key && key.trim().length > 0 ? key.trim() : null;
}
export const kunciOpenApi = aktif;

export function buildUrl(path: string, params: Record<string, string | number> = {}): string {
  const url = new URL(HOST + path);
  const auth = { timestamp: Math.floor(Date.now() / 1000), client_id: crypto.randomUUID() };
  for (const [k, v] of Object.entries({ ...params, ...auth })) url.searchParams.set(k, String(v));
  return url.toString();
}

/** Kunci cache untuk /v1/market/rank TANPA parameter auth (timestamp/client_id berubah tiap panggilan lewat
 *  buildUrl di atas — tanpa ini cache getJson tidak pernah kena, lihat util/http.ts opsi cacheKey). Sama params
 *  (chain/order_by/limit) → sama kunci, dipakai bersama oleh risetNp.ambilRank() & katalis.ts supaya radar (5 mnt)
 *  dan job katalis (60 dtk) tidak dobel memanggil GMGN untuk data yang sama dalam jendela 60 dtk. */
export function cacheKeyRank(params: Record<string, string | number>): string {
  return "rank:" + Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
}

// REM 401/403 rank (24 Sep 2026 malam): openapi.gmgn.ai /v1/market/rank membalas 401 berulang (91x, 20:00-22:15 WIB)
// dan host sempat di-ban rate limit — job katalis (60 dtk) & riset-np (300 dtk) menabrak terus tanpa jeda (tick
// conviction sempat macet 27 mnt). 401/403 PERTAMA → tahan SEMUA panggilan rank 10 mnt; 401/403 KEDUA beruntun
// (tanpa sukses di antaranya) → 30 mnt. Log sekali per penahanan, bukan per panggilan.
let rankTahanSampai = 0;
let rankBeruntun = 0;

export function rankDitahan(): boolean {
  return Date.now() < rankTahanSampai;
}

export function tahanRank(nowMs = Date.now()): void {
  const sudahTertahan = rankDitahan();
  rankBeruntun++;
  const durasiMs = rankBeruntun >= 2 ? 30 * 60_000 : 10 * 60_000;
  rankTahanSampai = Math.max(rankTahanSampai, nowMs + durasiMs);
  if (!sudahTertahan) {
    logger.warn(`gmgn rank: 401/403 beruntun — semua panggilan rank ditahan ${durasiMs / 60_000} mnt sampai ${new Date(rankTahanSampai).toLocaleTimeString("id-ID")}`);
  }
}

/** Panggilan rank BERHASIL (bukan 401/403) → putus rentetan supaya penahanan berikutnya kembali 10 mnt, bukan 30. */
export function catatRankSukses(): void {
  rankBeruntun = 0;
}

/** Error dari getJson berbentuk Error("HTTP <status> untuk <url>") — deteksi 401/403 dari teksnya (regex.test,
 *  bukan .exec, supaya tidak dianggap eksekusi proses oleh pemeriksa keamanan). */
export function is401Atau403(err: unknown): boolean {
  const s = String(err);
  return /HTTP 401\b/.test(s) || /HTTP 403\b/.test(s);
}

/** Reset penahanan rank — HANYA untuk uji. */
export function lepasRankUntukUji(): void {
  rankTahanSampai = 0;
  rankBeruntun = 0;
}

/** Hasil panggilan GMGN dengan keterangan galat (3 Okt 2026, Cek CA: "GMGN gagal" tidak boleh terbaca "tidak ada data" atau
 *  "tidak ada wallet bagus"). `data` null selalu disertai `galat`. */
export interface HasilGmgn<T> { data: T | null; galat: string | null }

/** Galat getJson berbentuk "HTTP 401 untuk https://openapi…?timestamp=…&client_id=…" — URL (tanpa kunci; kunci ada di header)
 *  dipangkas menjadi jalurnya saja supaya pesan pendek dan tidak memuat parameter acak. */
function ringkasGalat(err: unknown, path: string): string {
  return String(err).replace(/^Error:\s*/, "").replace(/https?:\/\/\S+/g, path).slice(0, 160);
}

async function apiGetRinci<T>(path: string, params: Record<string, string | number>, cacheTtlMs: number): Promise<HasilGmgn<T>> {
  const key = aktif();
  if (!key) return { data: null, galat: "kunci GMGN OpenAPI tidak terpasang" };
  try {
    const res = await getJson<{ code?: number; data?: T; msg?: string; message?: string }>(buildUrl(path, params), {
      cacheTtlMs,
      retries: 1,
      timeoutMs: 12_000,
      headers: { "X-APIKEY": key },
    });
    if (res.code !== 0) return { data: null, galat: `GMGN kode ${res.code ?? "?"}${res.msg || res.message ? ` (${String(res.msg ?? res.message).slice(0, 80)})` : ""}` };
    if (res.data === undefined || res.data === null) return { data: null, galat: "GMGN menjawab tanpa data" };
    return { data: res.data, galat: null };
  } catch (err) {
    logger.debug({ err: String(err), path }, "GMGN OpenAPI gagal");
    return { data: null, galat: ringkasGalat(err, path) };
  }
}

async function apiGet<T>(path: string, params: Record<string, string | number>, cacheTtlMs: number): Promise<T | null> {
  return (await apiGetRinci<T>(path, params, cacheTtlMs)).data;
}

async function apiPost<T>(path: string, params: Record<string, string | number>, body: unknown): Promise<T | null> {
  const key = aktif();
  if (!key) return null;
  if (isHostBanned("openapi.gmgn.ai")) return null;
  if (dataGmgnDitahan()) return null; // order live sedang berjalan — data mengalah
  try {
    const res = await fetch(buildUrl(path, params), {
      method: "POST",
      headers: { "X-APIKEY": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    if (res.status === 401 || res.status === 403) catatKejadianGmgn({ pada: Date.now(), jenis: res.status === 401 ? "401" : "403", host: "openapi.gmgn.ai", jalur: path, sampai: null });
    if (!res.ok) return null;
    const j = (await res.json()) as { code?: number; data?: T };
    if (j.code !== 0 || j.data === undefined) return null;
    return j.data;
  } catch (err) {
    logger.debug({ err: String(err), path }, "GMGN OpenAPI POST gagal");
    return null;
  }
}

// ---------- Token info: data terkaya (KOL, dev holding, bundle, rat wallet) ----------
export interface GmgnTokenInfo {
  holderCount: number | null;
  liquidity: number | null;
  price: number | null;
  mcap: number | null;
  launchpad: string | null;
  launchpadProgress: number | null;
  lockedRatio: number | null;
  athPrice: number | null;
  devTokenBurnRatio: number | null;
  top10Pct: number | null;
  kolCount: number | null;
  smartMoneyCount: number | null;
  bundleRatio: number | null;
  ratWalletRatio: number | null;
  sniperRatio: number | null;
  devHoldRatio: number | null;
  openTimestampMs: number | null;
  totalFeeUsd: number | null; // total fee yang sudah dihasilkan pool (ukuran aktivitas nyata)

  // ---- TANDA SHILLER: apakah ada yang sengaja mendorong token ini? ----
  degenCallCount: number | null; // berapa kali di-"call" di grup degen
  signalCount: number | null;
  renownedWallets: number | null; // wallet terkenal (KOL) yang ikut
  dexPaidAd: number | null; // iklan berbayar di DexScreener
  dexPaidBoost: number | null; // boost berbayar
  dexTrendingBar: number | null; // beli slot trending
  twitterCreateTokenCount: number | null; // akun X ini sudah bikin berapa token?
  twitterDelPostCount: number | null; // berapa post token yang dihapus (jejak rug)
  ctoFlag: number | null; // community takeover

  // ---- TANDA WHALE ----
  whaleWallets: number | null;
  smartWallets: number | null;
  topWallets: number | null;

  // ---- HOLDER ASLI vs SCAMMER ----
  freshWalletRate: number | null; // wallet baru dibuat (ciri farming)
  botDegenRate: number | null; // porsi transaksi bot — riset: >70% = graduasi lebih rendah
  entrapmentPct: number | null; // trader "jebakan"
  ratWallets: number | null;
  sniperWallets: number | null;
  bundlerWallets: number | null;

  // ---- KONTEKS SAAT MASIH KECIL ----
  initialLiquidityUsd: number | null; // likuiditas saat pool dibuat
  migrationMcap: number | null; // MCAP saat lulus dari launchpad
  creatorCreatedCount: number | null; // dev ini sudah bikin berapa token

  raw: Record<string, unknown>;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** MC = harga × circulating_supply (cadangan total_supply) — pola yang sama dengan conviction/levelSupport/tanggaKol. */
export function mcDariHarga(d: Record<string, unknown>): number | null {
  const harga = num(d.price) ?? num((d.price as Record<string, unknown> | undefined)?.price);
  const suplai = num(d.circulating_supply) ?? num(d.total_supply);
  return harga && harga > 0 && suplai && suplai > 0 ? harga * suplai : null;
}

export async function fetchTokenInfo(chain: Chain, address: string, cacheTtlMs = 120_000): Promise<GmgnTokenInfo | null> {
  return (await fetchTokenInfoRinci(chain, address, cacheTtlMs)).data;
}

/** fetchTokenInfo + keterangan galat (Cek CA, 3 Okt 2026). */
export async function fetchTokenInfoRinci(chain: Chain, address: string, cacheTtlMs = 120_000): Promise<HasilGmgn<GmgnTokenInfo>> {
  const h = await apiGetRinci<Record<string, unknown>>("/v1/token/info", { chain: CHAIN_PATH[chain], address }, cacheTtlMs);
  if (!h.data) return { data: null, galat: h.galat ?? "GMGN menjawab tanpa data" };
  return { data: petakanTokenInfo(h.data), galat: null };
}

function petakanTokenInfo(d: Record<string, unknown>): GmgnTokenInfo {
  const stat = (d.stat ?? {}) as Record<string, unknown>;
  const dev = (d.dev ?? {}) as Record<string, unknown>;
  const tags = (d.wallet_tags_stat ?? {}) as Record<string, unknown>;
  const pool = (d.pool ?? {}) as Record<string, unknown>;

  return {
    holderCount: num(d.holder_count),
    liquidity: num(d.liquidity) ?? num(pool.liquidity),
    price: num(d.price) ?? num((d.price as Record<string, unknown> | undefined)?.price),
    // 27 Sep 2026: respons /v1/token/info TIDAK memuat market_cap → mcap selalu null; pemanggil yang tidak menghitung sendiri
    // (narasi meledak, early-entry, label katalis) memakai MC basi — kartu PAIDBOT 06:15 tertulis 113k padahal token sudah 2,7k.
    mcap: num(d.market_cap) ?? num(stat.market_cap) ?? mcDariHarga(d),
    launchpad: (d.launchpad_platform as string) ?? (d.launchpad as string) ?? null,
    launchpadProgress: num(d.launchpad_progress),
    lockedRatio: num(d.locked_ratio),
    athPrice: num(d.ath_price),
    devTokenBurnRatio: num(dev.dev_token_burn_ratio),
    // NAMA FIELD SESUAI RESPONS NYATA GMGN. Sebelumnya kode ini membaca
    // `bundler_trader_rate`/`rat_trader_rate`/`sniper_rate`/`kol_count` yang TIDAK
    // ADA di respons — hasilnya selalu null, sehingga flag bundle/rat/sniper tidak
    // pernah menyala sama sekali dan token berbahaya terlihat aman.
    top10Pct: num(stat.top_10_holder_rate) ?? num(dev.top_10_holder_rate) ?? num(d.top_10_holder_rate),
    kolCount: num(tags.renowned_wallets) ?? num(tags.kol_count),
    smartMoneyCount: num(tags.smart_wallets) ?? num(tags.smart_degen_count),
    bundleRatio: num(stat.top_bundler_trader_percentage) ?? num(stat.bundler_trader_rate),
    ratWalletRatio: num(stat.top_rat_trader_percentage) ?? num(stat.rat_trader_rate),
    sniperRatio: num(stat.top70_sniper_hold_rate) ?? num(stat.sniper_rate),
    devHoldRatio: num(stat.dev_team_hold_rate) ?? num(stat.creator_hold_rate) ?? num(dev.dev_hold_rate),
    openTimestampMs: num(d.open_timestamp) ? Number(d.open_timestamp) * 1000 : null,
    totalFeeUsd: num(d.total_fee) ?? num(stat.total_fee) ?? null,

    degenCallCount: num(stat.degen_call_count),
    signalCount: num(stat.signal_count),
    renownedWallets: num(tags.renowned_wallets),
    dexPaidAd: num(dev.dexscr_ad),
    dexPaidBoost: num(dev.dexscr_boost_fee),
    dexTrendingBar: num(dev.dexscr_trending_bar),
    twitterCreateTokenCount: num(dev.twitter_create_token_count),
    twitterDelPostCount: num(dev.twitter_del_post_token_count),
    ctoFlag: num(dev.cto_flag),

    whaleWallets: num(tags.whale_wallets),
    smartWallets: num(tags.smart_wallets),
    topWallets: num(tags.top_wallets),

    freshWalletRate: num(stat.fresh_wallet_rate),
    botDegenRate: num(stat.bot_degen_rate),
    entrapmentPct: num(stat.top_entrapment_trader_percentage),
    ratWallets: num(tags.rat_trader_wallets),
    sniperWallets: num(tags.sniper_wallets),
    bundlerWallets: num(tags.bundler_wallets),

    initialLiquidityUsd: num(pool.initial_liquidity),
    migrationMcap: num(d.migration_market_cap),
    creatorCreatedCount: num(stat.creator_created_count),

    raw: d,
  };
}

// Tag perilaku per wallet dari GMGN (`tags` + `maker_token_tags`): sandwich_bot,
// sniper, bundler, rat_trader, smart_degen, renowned, dev, fresh_wallet, dll.
// Sebelumnya dibuang (hanya "TOP1…" yang disimpan) — padahal inilah yang membedakan
// smart money sungguhan dari bot yang kebetulan untung.
function tagWallet(w: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const k of ["tags", "maker_token_tags"]) {
    const v = w[k];
    if (Array.isArray(v)) for (const t of v) if (typeof t === "string" && t) out.add(t.toLowerCase());
  }
  return [...out];
}

// ---------- Top holders resmi ----------
export async function fetchTopHoldersOpen(chain: Chain, address: string): Promise<HolderReport> {
  const kosong: HolderReport = { holders: [], holderCount: null, sumber: "tidak-ada", dataLengkap: false };
  const d = await apiGet<unknown>("/v1/market/token_top_holders", { chain: CHAIN_PATH[chain], address, limit: 50 }, 300_000);
  const list = (Array.isArray(d) ? d : (d as { list?: unknown[] } | null)?.list) as Array<Record<string, unknown>> | undefined;
  if (!list || list.length === 0) return kosong;
  const holders: HolderInfo[] = list.map((h) => ({
    address: (h.address as string) ?? (h.account_address as string) ?? "",
    usdValue: num(h.usd_value),
    pct: num(h.amount_percentage) !== null ? (num(h.amount_percentage) ?? 0) * 100 : null,
    avgEntryMcapUsd: num(h.avg_bought_mcap) ?? null,
    unrealizedProfitPct: null,
    tag: (h.wallet_tag_v2 as string) ?? (Array.isArray(h.tags) ? (h.tags[0] as string) : null) ?? null,
    tags: tagWallet(h),
    mencurigakan: typeof h.is_suspicious === "boolean" ? h.is_suspicious : null,
    pegangSejak: num(h.start_holding_at),
  }));
  return { holders, holderCount: null, sumber: "gmgn", dataLengkap: true };
}

/** Top holder MENTAH (pipa/deepAnalysis.ts: native_balance, native_transfer, sell_amount_percentage, token_transfer_in, addr_type). */
export async function fetchTopHoldersMentah(chain: Chain, address: string, limit = 50, cacheTtlMs = 300_000): Promise<Array<Record<string, unknown>>> {
  return (await fetchTopHoldersMentahRinci(chain, address, limit, cacheTtlMs)).data ?? [];
}

/** Daftar dari jawaban GMGN (array langsung atau { list }); bentuk lain = null (galat bentuk respons). */
function daftarDari(d: unknown): Array<Record<string, unknown>> | null {
  if (Array.isArray(d)) return d as Array<Record<string, unknown>>;
  const l = (d as { list?: unknown } | null)?.list;
  return Array.isArray(l) ? (l as Array<Record<string, unknown>>) : null;
}

/** fetchTopHoldersMentah + keterangan galat: data [] = GMGN menjawab kosong (bukan gagal); data null = gagal (lihat galat). */
export async function fetchTopHoldersMentahRinci(chain: Chain, address: string, limit = 50, cacheTtlMs = 300_000): Promise<HasilGmgn<Array<Record<string, unknown>>>> {
  const h = await apiGetRinci<unknown>("/v1/market/token_top_holders", { chain: CHAIN_PATH[chain], address, limit }, cacheTtlMs);
  if (h.galat) return { data: null, galat: h.galat };
  const list = daftarDari(h.data);
  return list ? { data: list, galat: null } : { data: null, galat: "bentuk respons top holder tidak dikenal" };
}

// ---------- Top traders: rekam jejak & PnL per trader ("cek holder 1-1") ----------
export interface TraderStat {
  address: string;
  usdValue: number | null;
  profit: number | null;
  realizedProfit: number | null;
  // 10 Sep 2026 (wallet memory §6): harga rata-rata beli GMGN (field mentah avg_cost — sama dengan yang dibaca
  // cekToken.ts dari fetchTopTradersMentah). Sebelumnya tidak dipetakan → wallet_play.avg_cost selalu NULL.
  avgCost: number | null;
  buyTx: number | null;
  sellTx: number | null;
  tag: string | null;
  tags: string[]; // tag perilaku GMGN (sniper, bundler, sandwich_bot, smart_degen, …)
  mencurigakan: boolean | null; // is_suspicious
  pegangSejak: number | null; // start_holding_at (detik epoch)
  masihHold: boolean;
  // Wallet "didebu": tokennya DIKIRIM masuk (Tx In), bukan dibeli. Operator scam
  // menyebar token ke ribuan wallet agar jumlah holder terlihat besar.
  transferIn: number | null;
  didebu: boolean;
}

export interface TopTradersReport {
  traders: TraderStat[];
  jumlahProfit: number;
  jumlahMasihHold: number;
  jumlahBertag: number;
  jumlahDidebu: number;
  dataAda: boolean;
}

/** Top trader MENTAH (untuk pencocokan alert copyfomo ↔ wallet: start_holding_at, buy_volume_cur). */
export async function fetchTopTradersMentah(chain: Chain, address: string, limit = 50): Promise<Array<Record<string, unknown>>> {
  return (await fetchTopTradersMentahRinci(chain, address, limit)).data ?? [];
}

/** fetchTopTradersMentah + keterangan galat: data [] = GMGN menjawab kosong; data null = gagal. */
export async function fetchTopTradersMentahRinci(chain: Chain, address: string, limit = 50): Promise<HasilGmgn<Array<Record<string, unknown>>>> {
  const h = await apiGetRinci<unknown>("/v1/market/token_top_traders", { chain: CHAIN_PATH[chain], address, limit }, 60_000);
  if (h.galat) return { data: null, galat: h.galat };
  const list = daftarDari(h.data);
  return list ? { data: list, galat: null } : { data: null, galat: "bentuk respons top trader tidak dikenal" };
}

export async function fetchTopTraders(chain: Chain, address: string): Promise<TopTradersReport> {
  const kosong: TopTradersReport = { traders: [], jumlahProfit: 0, jumlahMasihHold: 0, jumlahBertag: 0, jumlahDidebu: 0, dataAda: false };
  const d = await apiGet<unknown>("/v1/market/token_top_traders", { chain: CHAIN_PATH[chain], address, limit: 30 }, 300_000);
  const list = (Array.isArray(d) ? d : (d as { list?: unknown[] } | null)?.list) as Array<Record<string, unknown>> | undefined;
  if (!list || list.length === 0) return kosong;

  const traders: TraderStat[] = list.map((t) => {
    const bal = num(t.amount_cur) ?? 0;
    const buyTx = num(t.buy_tx_count_cur);
    const transferIn = num(t.transfer_in_count);
    return {
      address: (t.address as string) ?? (t.account_address as string) ?? "",
      usdValue: num(t.usd_value),
      profit: num(t.profit),
      realizedProfit: num(t.realized_profit),
      avgCost: num(t.avg_cost) ?? num(t.avg_bought_price),
      buyTx,
      sellTx: num(t.sell_tx_count_cur),
      tag: (t.wallet_tag_v2 as string) ?? null,
      tags: tagWallet(t),
      mencurigakan: typeof t.is_suspicious === "boolean" ? t.is_suspicious : null,
      pegangSejak: num(t.start_holding_at),
      masihHold: bal > 0,
      transferIn,
      // Tidak pernah membeli tapi punya token = token dikirim ke dia (dusting)
      didebu: (buyTx ?? 0) === 0 && ((transferIn ?? 0) > 0 || bal > 0),
    };
  });
  return {
    traders,
    jumlahProfit: traders.filter((t) => (t.profit ?? 0) > 0).length,
    jumlahMasihHold: traders.filter((t) => t.masihHold).length,
    jumlahBertag: traders.filter((t) => t.tag && !/normal|^$/i.test(t.tag)).length,
    jumlahDidebu: traders.filter((t) => t.didebu).length,
    dataAda: true,
  };
}

// ---------- Statistik wallet: winrate, PnL, frekuensi transaksi (deteksi bot) ----------
export interface WalletStatsGmgn {
  winratePct: number | null;
  pnl30dUsd: number | null;
  buys30d: number | null;
  sells30d: number | null;
  txPerHari: number | null;
  avgHoldDetik: number | null;
  // Bukti rekam jejak NYATA (bukan profit di atas kertas):
  realizedProfitUsd: number | null; // profit yang benar-benar sudah dicairkan
  boughtCostUsd: number | null; // total modal yang pernah dibelanjakan
  soldIncomeUsd: number | null; // total hasil penjualan
  realizedPnlRatio: number | null; // rasio PnL terealisasi
  raw: Record<string, unknown>;
}

// Feed transaksi wallet pintar / KOL versi GMGN per chain (bobot 1) — sumber kandidat wallet
// bagus (belajar/walletSmart.ts). Item: maker, maker_info{name, twitter_username, tags}, timestamp.
export interface FeedWalletItem {
  wallet: string;
  nama: string | null;
  tags: string[];
  ts: number | null;
}

export async function fetchFeedWallet(chain: Chain, jenis: "smartmoney" | "kol", limit = 100): Promise<FeedWalletItem[]> {
  const d = await apiGet<{ list?: Array<Record<string, unknown>> }>(`/v1/user/${jenis}`, { chain: CHAIN_PATH[chain], limit }, 60_000);
  const list = d?.list ?? [];
  return list
    .map((it) => {
      const mi = (it.maker_info ?? {}) as Record<string, unknown>;
      return {
        wallet: String(it.maker ?? ""),
        nama: typeof mi.name === "string" && mi.name ? mi.name : typeof mi.twitter_username === "string" && mi.twitter_username ? mi.twitter_username : null,
        tags: Array.isArray(mi.tags) ? (mi.tags as unknown[]).map(String) : [],
        ts: num(it.timestamp),
      };
    })
    .filter((x) => x.wallet.length > 0);
}

export async function fetchWalletStats(chain: Chain, walletAddress: string): Promise<WalletStatsGmgn | null> {
  const d = await apiGet<Record<string, unknown>>(
    "/v1/user/wallet_stats",
    { chain: CHAIN_PATH[chain], wallet_address: walletAddress, period: "30d" },
    600_000,
  );
  if (!d) return null;
  const winrate = num(d.winrate) ?? num(d.win_rate);
  const buys = num(d.buy_30d) ?? num(d.buy) ?? null;
  const sells = num(d.sell_30d) ?? num(d.sell) ?? null;
  const txPerHari = buys !== null || sells !== null ? ((buys ?? 0) + (sells ?? 0)) / 30 : null;
  return {
    winratePct: winrate !== null ? (winrate <= 1 ? winrate * 100 : winrate) : null,
    pnl30dUsd: num(d.realized_profit_30d) ?? num(d.realized_profit) ?? num(d.pnl_30d),
    buys30d: buys,
    sells30d: sells,
    txPerHari,
    avgHoldDetik: num(d.avg_holding_peroid) ?? num(d.avg_holding_period),
    realizedProfitUsd: num(d.realized_profit),
    boughtCostUsd: num(d.bought_cost) ?? num(d.total_cost),
    soldIncomeUsd: num(d.sold_income),
    realizedPnlRatio: num(d.realized_profit_pnl),
    raw: d,
  };
}

// ---------- Trenches: token baru dari launchpad (Flap, four.meme, pump.fun) ----------
export async function fetchTrenches(chain: Chain): Promise<DiscoveredToken[]> {
  const d = await apiPost<Record<string, Array<Record<string, unknown>>>>(
    "/v1/trenches",
    { chain: CHAIN_PATH[chain] },
    { limit: 30 },
  );
  if (!d) return [];
  const semua = [...(d.completed ?? []), ...(d.near_completion ?? []), ...(d.new_creation ?? [])];
  return semua
    .filter((t) => typeof t.address === "string" && t.address)
    .map((t) => ({
      chain,
      address: t.address as string,
      symbol: (t.symbol as string) ?? undefined,
      name: (t.name as string) ?? undefined,
      priceUsd: num(t.price) ?? undefined,
      mcapUsd: num(t.market_cap) ?? undefined,
      liquidityUsd: num(t.liquidity) ?? undefined,
      vol24hUsd: num(t.volume) ?? undefined,
      holderCount: num(t.holder_count) ?? undefined,
      pairCreatedAt: num(t.open_timestamp) ? Number(t.open_timestamp) * 1000 : undefined,
      source: `gmgn-open:${(t.launchpad_platform as string) ?? (t.launchpad as string) ?? "trenches"}`,
    }));
}

// ---------- Sinyal token resmi: smart money beli (12), call platform (13), dll ----------
// Pengganti otomatis terdekat untuk data Fomo selama Fomo belum bisa diakses.
// Respons: data[] = {id, token_address, signal_type, trigger_at (detik), trigger_mc,
// signal_times, data:{address, symbol, name, launchpad_platform, usd_market_cap, …}}.
export interface SinyalToken {
  id: string;
  tokenAddress: string;
  signalType: number;
  triggerAt: number; // ms epoch
  triggerMc: number | null;
  mcap: number | null;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
}
export async function fetchTokenSignals(chain: Chain, jenis: number[], limit = 5): Promise<SinyalToken[]> {
  const d = await apiPost<Array<Record<string, unknown>> | { list?: Array<Record<string, unknown>> }>(
    "/v1/market/token_signal",
    {},
    { chain: CHAIN_PATH[chain], groups: [{ signal_type: jenis, limit }] },
  );
  if (!d) return [];
  const list = (Array.isArray(d) ? d : (d.list ?? [])) as Array<Record<string, unknown>>;
  return list
    .map((s) => {
      const data = (s.data ?? {}) as Record<string, unknown>;
      const alamat = (s.token_address as string) ?? (data.address as string) ?? "";
      return {
        id: String(s.id ?? `${alamat}-${s.signal_type}-${s.trigger_at}`),
        tokenAddress: alamat,
        signalType: num(s.signal_type) ?? 0,
        triggerAt: (num(s.trigger_at) ?? 0) * 1000,
        triggerMc: num(s.trigger_mc),
        mcap: num(data.usd_market_cap) ?? num(data.market_cap),
        symbol: (data.symbol as string) ?? null,
        name: (data.name as string) ?? null,
        launchpad: (data.launchpad_platform as string) ?? (data.launchpad as string) ?? null,
      };
    })
    .filter((s) => s.tokenAddress);
}

// ---------- Candle resmi (semua chain, termasuk Robinhood) ----------
// GeckoTerminal tidak punya Robinhood Chain → hampir semua kandidat early "buta
// candle" padahal GMGN punya kline menitan. `from`/`to` dalam MILIDETIK (diuji
// 3 Sep 2026: detik → daftar kosong). Resolusi sah: 30s, 1m, 5m, 15m, 1h, 4h, 1d.
export type ResolusiKline = "30s" | "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
export async function fetchKlineOpen(
  chain: Chain,
  address: string,
  resolution: ResolusiKline,
  jumlah = 120,
  cacheTtlMs = 45_000,
): Promise<Candle[]> {
  const menit = { "30s": 0.5, "1m": 1, "5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440 }[resolution];
  const to = Date.now();
  const from = to - Math.round(jumlah * menit * 60_000);
  const d = await apiGet<{ list?: Array<Record<string, unknown>> }>(
    "/v1/market/token_kline",
    { chain: CHAIN_PATH[chain], address, resolution, from, to },
    cacheTtlMs,
  );
  const list = d?.list ?? [];
  return list
    .map((r) => ({
      ts: Math.round((num(r.time) ?? 0) / 1000),
      open: num(r.open) ?? 0,
      high: num(r.high) ?? 0,
      low: num(r.low) ?? 0,
      close: num(r.close) ?? 0,
      volume: num(r.volume) ?? 0,
    }))
    .filter((c) => c.ts > 0 && c.close > 0)
    .sort((a, b) => a.ts - b.ts);
}

// ---------- Kline RENTANG WAKTU EKSPLISIT (buku_call, 23 Sep 2026) ----------
// `fetchKlineOpen` di atas SELALU berakhir di `Date.now()` — cocok untuk pemantauan langsung, TIDAK cocok
// untuk menilai call lama (mis. call 5 hari lalu perlu lilin dari saat itu s/d +72 j, bukan s/d sekarang).
// Fungsi ini memanggil endpoint yang sama dengan `from`/`to` (MILIDETIK) apa adanya. Pemanggil (bukuCall.ts)
// yang bertanggung jawab menahan jarak antar panggilan (≥ 1,5 dtk) dan memakai SATU cache per (chain, ca).
// BATAS 100 LILIN (diuji 23 Sep 2026): endpoint hanya mengembalikan 100 lilin TERAKHIR dari rentang yang diminta
// (minta 360 lilin 1m → dapat 100, 260 menit pertama hilang). Karena itu rentang dipecah per halaman ≤ 100 lilin.
export const MAKS_LILIN_PER_PANGGILAN = 100;
const MENIT_RESOLUSI: Record<ResolusiKline, number> = { "30s": 0.5, "1m": 1, "5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440 };
/** Jumlah panggilan API yang dibutuhkan fetchKlineOpenRentang untuk rentang ini (untuk anggaran pemanggil). */
export function jumlahHalamanKline(resolution: ResolusiKline, fromMs: number, toMs: number): number {
  const langkah = MAKS_LILIN_PER_PANGGILAN * MENIT_RESOLUSI[resolution] * 60_000;
  return Math.max(1, Math.ceil(Math.max(0, toMs - fromMs) / langkah));
}
export async function fetchKlineOpenRentang(
  chain: Chain,
  address: string,
  resolution: ResolusiKline,
  fromMs: number,
  toMs: number,
  cacheTtlMs = 3_600_000,
  jedaHalamanMs = 400,
): Promise<Candle[]> {
  const langkah = MAKS_LILIN_PER_PANGGILAN * MENIT_RESOLUSI[resolution] * 60_000;
  const list: Array<Record<string, unknown>> = [];
  const awal = Math.max(0, Math.round(fromMs)), akhir = Math.round(toMs);
  for (let a = awal; a < akhir || a === awal; a += langkah) {
    const b = Math.min(akhir, a + langkah);
    if (a > awal && jedaHalamanMs > 0) await new Promise((r) => setTimeout(r, jedaHalamanMs));
    const d = await apiGet<{ list?: Array<Record<string, unknown>> }>(
      "/v1/market/token_kline",
      { chain: CHAIN_PATH[chain], address, resolution, from: a, to: b },
      cacheTtlMs,
    );
    list.push(...(d?.list ?? []));
    if (b >= akhir) break;
  }
  const unik = new Map<number, Record<string, unknown>>();
  for (const r of list) unik.set(num(r.time) ?? 0, r);
  return [...unik.values()]
    .map((r) => ({
      ts: Math.round((num(r.time) ?? 0) / 1000),
      open: num(r.open) ?? 0,
      high: num(r.high) ?? 0,
      low: num(r.low) ?? 0,
      close: num(r.close) ?? 0,
      volume: num(r.volume) ?? 0,
    }))
    .filter((c) => c.ts > 0 && c.close > 0)
    .sort((a, b) => a.ts - b.ts);
}

// ---------- Keamanan resmi ----------
export async function fetchSecurityOpen(chain: Chain, address: string): Promise<SecurityReport | null> {
  return (await fetchSecurityOpenRinci(chain, address)).data;
}

/** fetchSecurityOpen + keterangan galat (Cek CA, 3 Okt 2026). */
export async function fetchSecurityOpenRinci(chain: Chain, address: string): Promise<HasilGmgn<SecurityReport>> {
  const h = await apiGetRinci<Record<string, unknown>>("/v1/token/security", { chain: CHAIN_PATH[chain], address }, 300_000);
  if (!h.data) return { data: null, galat: h.galat ?? "GMGN menjawab tanpa data" };
  return { data: petakanSecurity(chain, address, h.data), galat: null };
}

/** Murni: respons /v1/token/security → SecurityReport (diekspor untuk uji). */
export function petakanSecurity(chain: Chain, address: string, d: Record<string, unknown>): SecurityReport {
  const pct = (v: unknown): number | null => {
    const n = num(v);
    if (n === null) return null;
    return n <= 1 ? n * 100 : n;
  };
  const honeypot = d.is_honeypot;
  const lpLock = pct(d.lock_percent), lpBakar = pct(d.burn_ratio);
  const lpPct = lpLock === null && lpBakar === null ? null : (lpLock ?? 0) + (lpBakar ?? 0);
  // renounced_mint / renounced_freeze adalah konsep SOLANA (mint & freeze authority).
  // Di EVM (BNB/Base) nilainya tidak bermakna — 0 berarti "tidak berlaku", BUKAN
  // "bisa dicetak". Untuk EVM, analisa kontrak diserahkan ke GoPlus (is_mintable).
  const solana = chain === "solana";
  const mintable = solana
    ? d.renounced_mint === 1
      ? false
      : d.renounced_mint === 0
        ? true
        : null
    : null;
  return {
    chain,
    address,
    isHoneypot: honeypot === 1 || honeypot === true ? true : honeypot === 0 || honeypot === false ? false : null,
    buyTaxPct: pct(d.buy_tax),
    sellTaxPct: pct(d.sell_tax),
    isMintable: mintable,
    isOpenSource: d.is_open_source === 1 ? true : d.is_open_source === 0 ? false : null,
    canTakeBackOwnership: null,
    // 3 Okt 2026: lock_percent & burn_ratio KEDUANYA kosong = LP belum diketahui (null), BUKAN 0 % terkunci. Dulu (?? 0) + (?? 0)
    // membuat token tanpa data LP tampil "LP lock 0%" (chip merah) dan lpLockedOrBurned = false. Satu terisi → yang kosong dianggap 0.
    lpLockedOrBurned: lpPct === null ? null : lpPct > 50,
    lpLockedPct: lpPct,
    top10HolderPct: pct(d.top_10_holder_rate),
    holderCount: num(d.holder_count),
    creatorPct: pct(d.creator_percent) ?? pct(d.dev_team_hold_rate),
    freezeAuthority: solana
      ? d.renounced_freeze_account === 1
        ? false
        : d.renounced_freeze_account === 0
          ? true
          : null
      : null,
    mintAuthority: mintable,
    dataLengkap: true,
  };
}
