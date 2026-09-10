import { getConfig } from "../config.js";
import { getDb, kvSetJson } from "../db/database.js";
import { getJson, getText } from "../util/http.js";
import { logger } from "../util/logger.js";

// KOLEKTOR PASIF whobought.xyz (10 Sep 2026, riset docs/WHOBOUGHT.md).
// "Who's buying what, live": tape swap trader berlabel fomo.family / pump.fun / KOL. Situs SvelteKit di Cloudflare,
// backend OpenDEX (header x-opendex-org). Dua cara ambil, urutan hemat → boros:
//  1. GET /api/v2/wallets/feed?sources=FOMO&chain=SOL&limit=N&minutes=M&minUsd=U[&side=BUY]  → JSON {swaps:[...]}
//     (±4 KB untuk 20 swap; filter di server; ini yang dipakai halaman sendiri tiap 8 dtk).
//  2. Cadangan bila (1) hilang: GET /?src=FOMO&min=U → halaman 50 KB dengan array `items:[{...}]` tersemat sebagai
//     literal objek JS (kunci tanpa kutip) di skrip __sveltekit_*.resolve(...). Diurai dengan regex per kunci.
// Chain yang didukung API: SOL | BSC | BASE | ETH (enum server). "robinhood" belum ada (tombol UI "soon") → dilewati.
// Tidak memicu posisi, tidak notify, tidak menulis fomo_wallet, tidak memanggil RPC. Mati default (whobought.aktif=false).

const ASAL = "https://whobought.xyz";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const H_JSON = { "user-agent": UA, accept: "application/json", referer: `${ASAL}/` };
const H_HTML = { "user-agent": UA, accept: "text/html" };
const LIMIT_PER_TARIKAN = 200;

// nama chain bot → enum chain API whobought (null = belum didukung)
const CHAIN_KE_API: Record<string, string | null> = {
  solana: "SOL",
  bsc: "BSC",
  base: "BASE",
  robinhood: null,
};
const CHAIN_DARI_API: Record<string, string> = { SOL: "solana", BSC: "bsc", BASE: "base", ETH: "eth", BNB: "bsc", HOOD: "robinhood" };

export interface BarisWbTape {
  id_sumber: string;
  ts_ms: number;
  chain: string;
  sumber: string;
  handle: string | null;
  wallet: string | null;
  side: "BUY" | "SELL";
  usd: number | null;
  token_symbol: string | null;
  token_name: string | null;
  pair_address: string | null;
  token_address: string | null;
  json_mentah: string;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/** Waktu sumber bisa detik atau ms. */
function keMs(v: unknown): number | null {
  const n = num(v);
  if (n === null || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

// ---------- 1. Route JSON /api/v2/wallets/feed ----------
interface SwapApi {
  id?: string;
  walletAddress?: string | null;
  labels?: Array<{ label?: string | null; handle?: string | null; source?: string | null; photoId?: string | null }>;
  chain?: string;
  token?: { address?: string; name?: string; symbol?: string; pairAddress?: string } | null;
  side?: string;
  ageSeconds?: number;
  timestamp?: number;
  timestampStr?: string;
  amountUsd?: number | string;
  amountNative?: number | string;
  txHash?: string;
}

/** Pilih label sesuai urutan prioritas config.sumber; null bila tak ada label yang diizinkan. */
function pilihLabel(labels: SwapApi["labels"], sumberIzin: string[]): { handle: string | null; sumber: string } | null {
  if (!labels?.length) return null;
  for (const s of sumberIzin) {
    const l = labels.find((x) => (x.source ?? "").toUpperCase() === s.toUpperCase());
    if (l) return { handle: str(l.handle) ?? str(l.label), sumber: s.toUpperCase() };
  }
  return null;
}

export function normalkanSwapApi(e: SwapApi, chainBot: string, sumberIzin: string[]): BarisWbTape | null {
  if (!e.id) return null;
  const label = pilihLabel(e.labels, sumberIzin);
  if (!label) return null;
  const ts = keMs(e.timestamp) ?? (e.timestampStr ? Date.parse(e.timestampStr) : NaN);
  if (!Number.isFinite(ts)) return null;
  const side = (e.side ?? "").toUpperCase() === "SELL" ? "SELL" : "BUY";
  const chain = e.chain ? (CHAIN_DARI_API[e.chain.toUpperCase()] ?? chainBot) : chainBot;
  return {
    id_sumber: e.id,
    ts_ms: ts,
    chain,
    sumber: label.sumber,
    handle: label.handle,
    wallet: str(e.walletAddress),
    side,
    usd: num(e.amountUsd),
    token_symbol: str(e.token?.symbol),
    token_name: str(e.token?.name),
    pair_address: str(e.token?.pairAddress),
    token_address: str(e.token?.address),
    json_mentah: JSON.stringify({
      labels: e.labels, chain: e.chain, amountNative: num(e.amountNative), txHash: e.txHash, ageSeconds: e.ageSeconds,
    }),
  };
}

export async function ambilFeedApi(opts: {
  chainBot: string; sumber: string[]; minUsd: number; menit: number; limit?: number; side?: "BUY" | "SELL";
}): Promise<BarisWbTape[]> {
  const chainApi = CHAIN_KE_API[opts.chainBot];
  if (!chainApi) throw new Error(`chain ${opts.chainBot} belum didukung API whobought`);
  const q = new URLSearchParams({
    sources: opts.sumber.map((s) => s.toUpperCase()).join(","),
    chain: chainApi,
    limit: String(opts.limit ?? LIMIT_PER_TARIKAN),
    minutes: String(Math.max(1, Math.ceil(opts.menit))),
    minUsd: String(opts.minUsd),
  });
  if (opts.side) q.set("side", opts.side);
  const j = await getJson<{ swaps?: SwapApi[] } | SwapApi[]>(`${ASAL}/api/v2/wallets/feed?${q}`, {
    headers: H_JSON, retries: 0, timeoutMs: 12_000,
  });
  const swaps = Array.isArray(j) ? j : (j.swaps ?? []);
  const out: BarisWbTape[] = [];
  for (const e of swaps) {
    const b = normalkanSwapApi(e, opts.chainBot, opts.sumber);
    if (b) out.push(b);
  }
  return out;
}

// ---------- 2. Cadangan: array tersemat di halaman ----------
// Bentuk (10 Sep 2026): __sveltekit_xxx.resolve(1, () => [{items:[{id:"…",handle:"…",source:"FOMO",href:"/fomo/…",
// side:"BUY",token:"FRIES",tokenAddress:"…",tokenName:"Fries",pairAddress:"…",usd:100,usdNative:.97,at:1789016437000,
// photoId:"…"|null,wallet:"…"},…],error:null,status:200}]). Literal JS, bukan JSON → urai per kunci dengan regex
// yang tahan urutan kunci berubah / kunci baru ditambah.
const RE_STR = (k: string) => new RegExp(`(?:^|[{,])${k}:"((?:[^"\\\\]|\\\\.)*)"`);
const RE_NUM = (k: string) => new RegExp(`(?:^|[{,])${k}:(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)`, "i");

function ambilStr(potongan: string, k: string): string | null {
  const m = potongan.match(RE_STR(k));
  if (!m) return null;
  try { return JSON.parse(`"${m[1]}"`) as string; } catch { return m[1]!; }
}
function ambilNum(potongan: string, k: string): number | null {
  const m = potongan.match(RE_NUM(k));
  return m ? num(m[1]) : null;
}

export function parseTapeTersemat(html: string, chainBot: string, sumberIzin: string[]): BarisWbTape[] {
  const awal = html.indexOf("items:[");
  if (awal < 0) return [];
  // akhir array = "],error:" atau "]}" pertama setelah items (tahan bila field lain ditambah)
  let akhir = html.indexOf("],error:", awal);
  if (akhir < 0) akhir = html.indexOf("]}", awal);
  const badan = akhir > awal ? html.slice(awal + 7, akhir) : html.slice(awal + 7);
  // pecah per item: setiap item dimulai dengan {id:"…"
  const posisi: number[] = [];
  for (const m of badan.matchAll(/\{id:"/g)) posisi.push(m.index!);
  const izin = new Set(sumberIzin.map((s) => s.toUpperCase()));
  const out: BarisWbTape[] = [];
  for (let i = 0; i < posisi.length; i++) {
    const potongan = badan.slice(posisi[i]!, i + 1 < posisi.length ? posisi[i + 1] : undefined);
    const id = ambilStr(potongan, "id");
    const sumber = (ambilStr(potongan, "source") ?? "").toUpperCase();
    const at = keMs(ambilNum(potongan, "at"));
    if (!id || !sumber || !izin.has(sumber) || at === null) continue;
    const tokenAddress = ambilStr(potongan, "tokenAddress");
    const chainItem = ambilStr(potongan, "chain");
    const chain = chainItem ? (CHAIN_DARI_API[chainItem.toUpperCase()] ?? chainItem.toLowerCase())
      : tokenAddress && /^0x[0-9a-fA-F]{40}$/.test(tokenAddress) ? chainBot : "solana";
    out.push({
      id_sumber: id,
      ts_ms: at,
      chain,
      sumber,
      handle: ambilStr(potongan, "handle"),
      wallet: ambilStr(potongan, "wallet"),
      side: (ambilStr(potongan, "side") ?? "").toUpperCase() === "SELL" ? "SELL" : "BUY",
      usd: ambilNum(potongan, "usd"),
      token_symbol: ambilStr(potongan, "token"),
      token_name: ambilStr(potongan, "tokenName"),
      pair_address: ambilStr(potongan, "pairAddress"),
      token_address: tokenAddress,
      json_mentah: JSON.stringify({ cara: "halaman", usdNative: ambilNum(potongan, "usdNative"), href: ambilStr(potongan, "href") }),
    });
  }
  return out;
}

export async function ambilTapeHalaman(opts: { chainBot: string; sumber: string[]; minUsd: number }): Promise<BarisWbTape[]> {
  // Parameter yang dibaca server (uses.search_params di __data.json): src, side, min. Chain hanya SOL saat ini.
  const q = new URLSearchParams({ src: opts.sumber.length === 1 ? opts.sumber[0]!.toUpperCase() : "ALL", min: String(opts.minUsd) });
  const html = await getText(`${ASAL}/?${q}`, { headers: H_HTML, timeoutMs: 15_000 });
  return parseTapeTersemat(html, opts.chainBot, opts.sumber).filter((b) => b.chain === opts.chainBot);
}

// ---------- simpan ----------
export function simpanWbTape(baris: BarisWbTape[]): number {
  if (baris.length === 0) return 0;
  const db = getDb();
  const ins = db.prepare(
    `INSERT OR IGNORE INTO wb_tape (id_sumber, ts_ms, chain, sumber, handle, wallet, side, usd, token_symbol, token_name,
       pair_address, token_address, json_mentah, diterima_pada)
     VALUES (@id_sumber, @ts_ms, @chain, @sumber, @handle, @wallet, @side, @usd, @token_symbol, @token_name,
       @pair_address, @token_address, @json_mentah, @diterima_pada)`,
  );
  const now = Date.now();
  let n = 0;
  const tx = db.transaction((rows: BarisWbTape[]) => {
    for (const r of rows) n += ins.run({ ...r, diterima_pada: now }).changes;
  });
  tx(baris);
  return n;
}

// ---------- tick ----------
export interface HasilChainWb {
  cara: "api" | "halaman" | "lewat";
  diambil: number;
  baru: number;
  gagal?: string;
}
export type HasilTickWhobought = Record<string, HasilChainWb>;

const sudahDiperingatkan = new Set<string>();

/**
 * Satu putaran: per chain aktif satu GET JSON (jendela = 3× pollDetik supaya tak ada celah bila satu tarikan gagal);
 * bila route JSON hilang (4xx/404) coba halaman tersemat. Gagal per chain tidak menghentikan chain lain.
 */
export async function whoboughtTick(opts: { paksa?: boolean; jendelaMenit?: number; limit?: number } = {}): Promise<HasilTickWhobought> {
  const cfg = getConfig().whobought;
  const hasil: HasilTickWhobought = {};
  if (!cfg.aktif && !opts.paksa) return hasil;
  const menit = opts.jendelaMenit ?? Math.max(1, (cfg.pollDetik * 3) / 60);
  for (const chainBot of cfg.chains) {
    const chain = chainBot.toLowerCase();
    if (!CHAIN_KE_API[chain]) {
      if (!sudahDiperingatkan.has(chain)) {
        sudahDiperingatkan.add(chain);
        logger.info(`whobought: chain ${chain} belum didukung API/UI situs (\"soon\") — dilewati sampai ada`);
      }
      hasil[chain] = { cara: "lewat", diambil: 0, baru: 0 };
      continue;
    }
    try {
      const baris = await ambilFeedApi({ chainBot: chain, sumber: cfg.sumber, minUsd: cfg.minUsd, menit, limit: opts.limit });
      hasil[chain] = { cara: "api", diambil: baris.length, baru: simpanWbTape(baris) };
    } catch (err) {
      const pesan = String(err);
      // Route JSON hilang/berubah → cadangan halaman (hanya berarti untuk solana; chain lain akan kosong)
      if (/HTTP 4(?!29|03)\d\d/.test(pesan)) {  // 429/403 = dibatasi/diblokir, jangan malah menambah permintaan halaman
        try {
          const baris = await ambilTapeHalaman({ chainBot: chain, sumber: cfg.sumber, minUsd: cfg.minUsd });
          hasil[chain] = { cara: "halaman", diambil: baris.length, baru: simpanWbTape(baris), gagal: `api: ${pesan.slice(0, 100)}` };
          continue;
        } catch (err2) {
          hasil[chain] = { cara: "halaman", diambil: 0, baru: 0, gagal: `api: ${pesan.slice(0, 80)}; halaman: ${String(err2).slice(0, 80)}` };
          continue;
        }
      }
      hasil[chain] = { cara: "api", diambil: 0, baru: 0, gagal: pesan.slice(0, 160) };
    }
  }
  const gagal = Object.entries(hasil).filter(([, h]) => h.gagal).map(([c, h]) => `${c}: ${h.gagal}`);
  const baru = Object.values(hasil).reduce((a, h) => a + h.baru, 0);
  if (gagal.length) logger.warn({ gagal }, "whobought: sebagian chain gagal");
  else if (baru > 0) logger.debug(hasil, "whobought: swap baru");
  kvSetJson("whobought_terakhir", { pada: Date.now(), hasil });
  return hasil;
}

// ---------- daftar wallet untuk modul lain (BUKAN otomatis dipercaya, tidak menulis fomo_wallet) ----------
export interface WalletWhobought {
  chain: string;
  wallet: string;
  handle: string | null;
  sumber: string;
  nBeli: number;
  nJual: number;
  usdBeli: number;
  pertama: number; // ts_ms swap pertama yang terlihat
  terakhir: number;
  sudahDiFomoWallet: string[]; // "chain:handle" di fomo_wallet untuk wallet ini
}

/**
 * Ringkasan per wallet dari wb_tape untuk satu chain, terbaru dulu. Pemanggil yang memutuskan
 * (verifikasi struk beli dulu sebelum dipakai FW — lihat docs/WHOBOUGHT.md §4).
 */
export function daftarWalletWhobought(chain: string, opts: { minSwap?: number; sejakMs?: number } = {}): WalletWhobought[] {
  const db = getDb();
  const rows = db.prepare(
    `SELECT wallet, chain, MAX(handle) handle, MAX(sumber) sumber,
            SUM(CASE WHEN side = 'BUY' THEN 1 ELSE 0 END) nBeli,
            SUM(CASE WHEN side = 'SELL' THEN 1 ELSE 0 END) nJual,
            COALESCE(SUM(CASE WHEN side = 'BUY' THEN usd ELSE 0 END), 0) usdBeli,
            MIN(ts_ms) pertama, MAX(ts_ms) terakhir
     FROM wb_tape WHERE chain = ? AND wallet IS NOT NULL AND ts_ms >= ?
     GROUP BY wallet HAVING COUNT(*) >= ? ORDER BY terakhir DESC`,
  ).all(chain.toLowerCase(), opts.sejakMs ?? 0, opts.minSwap ?? 1) as Array<Omit<WalletWhobought, "sudahDiFomoWallet">>;
  const adaFw = db.prepare("SELECT chain, handle FROM fomo_wallet WHERE lower(wallet) = ?");
  return rows.map((r) => ({
    ...r,
    sudahDiFomoWallet: (adaFw.all(r.wallet.toLowerCase()) as Array<{ chain: string; handle: string }>).map((x) => `${x.chain}:${x.handle}`),
  }));
}
