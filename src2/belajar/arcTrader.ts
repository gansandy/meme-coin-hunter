// PEMINDAI TRADER & DENYUT PASAR ARC (user 16 Sep 2026: "scan ARC chain siapa trader bagusnya,
// semua signal dan info ARC ke grup ARC").
//
// Arc belum diliput copyfomo (alert KOL) maupun data trader GMGN, jadi satu-satunya sumber "siapa yang
// untung di sana" adalah log on-chain. Semua swap Arc lewat PoolManager V4 tunggal (0x8366a39c…), jadi:
//   beli  = Transfer token KELUAR dari PoolManager  (topics[1] = PM)
//   jual  = Transfer token MASUK ke PoolManager     (topics[2] = PM)
//   nilai = Transfer USDC ERC-20 (0x3600…, 6 desimal) pada tx yang sama, arah berlawanan
// Lawan transaksi di log sering router/agregator, jadi pemilik sebenarnya diambil dari `from` transaksi
// (eth_getTransactionByHash) — hanya untuk tx di atas ambang USD supaya hemat kuota RPC publik.
//
// Hasil disimpan ke tabel arc_trader per jendela; papan 24 jam dipakai untuk (a) kartu ke grup ARC dan
// (b) sinyal: bila wallet yang terbukti untung membeli token baru, kartu dikirim ke grup ARC.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { upsertToken } from "../db/repos.js";
import { fetchNewPools, fetchTrendingPools } from "../collectors/geckoterminal.js";
import type { DiscoveredToken } from "../collectors/types.js";
import { notifyArc } from "../events.js";
import { statTokenArc, teratasRadarArc, type StatTokenArc } from "./arcRadar.js";
import { bukaPaperArc } from "./arcPaper.js";

/**
 * Varian paper AW (Tahap B, 16 Sep 2026): trader Robinhood/Solana yang kita kenal membeli token Arc ≥ ambang →
 * posisi paper di harga radar (pool on-chain), supaya rekam jejak "ikut wallet terpantau di Arc" terukur sebelum live.
 */
async function paperDariWalletTerpantau(cocok: Array<{ wallet: string; handle: string; ca: string; symbol: string | null; usd: number; beli: boolean }>): Promise<void> {
  const cp = getConfig().arcPaper;
  const calon = cocok.filter((t) => t.beli && t.usd >= cp.awMinBeliUsd);
  if (calon.length === 0) return;
  let stat: StatTokenArc[] = [];
  try { stat = statTokenArc(Date.now(), 6); } catch { stat = []; }
  for (const t of calon) {
    const s = stat.find((x) => x.token === t.ca.toLowerCase());
    if (!s || !s.harga) continue;
    if (s.umurJam !== null && s.umurJam > cp.awUmurMaksJam) continue;
    if (s.mc !== null && s.mc > cp.awMcMaksUsd) continue;
    try {
      await bukaPaperArc({ kode: "AW", address: t.ca, symbol: s.simbol ?? t.symbol, nama: s.nama, harga: s.harga, mc: s.mc, poolUtama: s.poolUtama, umurJam: s.umurJam, vol60: s.vol60,
        alasan: `${t.handle} (wallet terpantau) beli ${usdTeks(t.usd)}; radar 1 jam ${s.naik60 === null ? "?" : (s.naik60 >= 0 ? "+" : "") + Math.round(s.naik60) + "%"}` });
    } catch (err) { logger.warn({ err: String(err) }, "arc: paper AW gagal"); }
  }
}
import { logger } from "../util/logger.js";

const RPC = ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"];
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad32 = (a: string) => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const dariTopic = (t: string) => "0x" + t.slice(-40).toLowerCase();
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usdTeks = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
// Token yang meniru nama uang/aset chain (16 Sep 2026: token bernama "USDC" ber-volume $1,6 jt di Arc).
const ASLI: Record<string, string> = { usdc: USDC_ERC20, crcl: "0x2ba0f44bdfc17fba30eda9cdbecb908ca45b043b" };
function labelPalsu(symbol: string | null | undefined, ca: string): string {
  const s = (symbol ?? "").toLowerCase();
  const asli = ASLI[s];
  if (asli && asli !== ca.toLowerCase()) return `⛔ Token ini bernama "${symbol}" tetapi BUKAN ${symbol!.toUpperCase()} asli — tiruan nama.\n`;
  return "";
}

interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string }

let terakhirRpc = 0;
/** RPC Arc publik: panggilan diserialkan + jeda; "rate limit" dicoba ulang dengan mundur bertahap. */
async function rpcArc<T>(method: string, params: unknown[], percobaan = 0, utamaSaja = false): Promise<T> {
  const jeda = getConfig().arcTrader.jedaRpcMs - (Date.now() - terakhirRpc);
  if (jeda > 0) await tidur(jeda);
  terakhirRpc = Date.now();
  // eth_getLogs hanya boleh ke RPC utama: cadangan drpc menolak getLogs di paket gratis
  const url = (utamaSaja ? RPC[0] : RPC[percobaan % RPC.length])!;
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30_000) });
    const j = (await r.json()) as { result?: T; error?: { message?: string } };
    if (j.error) {
      const pesan = j.error.message ?? "rpc error";
      if (/rate limit|timeout|busy/i.test(pesan) && percobaan < 7) { await tidur(2000 * (percobaan + 1)); return rpcArc<T>(method, params, percobaan + 1, utamaSaja); }
      throw new Error(pesan);
    }
    return j.result as T;
  } catch (e) {
    if (percobaan < 3 && !/max results|range too large|not supported/i.test(String(e))) { await tidur(800 * (percobaan + 1)); return rpcArc<T>(method, params, percobaan + 1, utamaSaja); }
    throw e;
  }
}

/** eth_getLogs dengan pembelahan otomatis: RPC Arc menolak > 2000 hasil / rentang terlalu besar. */
const MAKS_RENTANG = 5000; // batas rentang RPC Arc utama
async function logsArc(address: string, topics: (string | null)[], dari: number, sampai: number): Promise<LogRpc[]> {
  if (sampai - dari > MAKS_RENTANG) {
    const out: LogRpc[] = [];
    for (let a = dari; a <= sampai; a += MAKS_RENTANG + 1) out.push(...(await logsArc(address, topics, a, Math.min(a + MAKS_RENTANG, sampai))));
    return out;
  }
  try {
    return await rpcArc<LogRpc[]>("eth_getLogs", [{ address, topics, fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16) }], 0, true);
  } catch (e) {
    if (!/max results|range too large/i.test(String(e)) || sampai - dari < 2) throw e;
    const tengah = Math.floor((dari + sampai) / 2);
    return [...(await logsArc(address, topics, dari, tengah)), ...(await logsArc(address, topics, tengah + 1, sampai))];
  }
}

interface AkuWallet { beli: number; jual: number; tx: number; token: Map<string, { b: number; j: number }>; blokBeli: Set<number>; blokJual: Set<number> }

// WALLET TERPANTAU DI ARC (16 Sep 2026): 123 dari 549 wallet trader yang kita kenal (fomo_wallet + rh_tape)
// sudah bertransaksi di Arc. Copyfomo belum mengirim alert chain arc, jadi kecocokan `from` transaksi pada
// pindaian di bawah ini = satu-satunya cara tahu "trader yang kita ikuti sedang beli apa di Arc".
let cacheTerpantau: { pada: number; peta: Map<string, string> } | null = null;
export function walletTerpantau(): Map<string, string> {
  if (cacheTerpantau && Date.now() - cacheTerpantau.pada < 10 * 60e3) return cacheTerpantau.peta;
  const peta = new Map<string, string>();
  const db = getDb();
  try {
    for (const r of db.prepare("SELECT wallet, handle FROM fomo_wallet WHERE wallet LIKE '0x%'").all() as Array<{ wallet: string; handle: string | null }>) {
      peta.set(r.wallet.toLowerCase(), r.handle ?? "?");
    }
    for (const r of db.prepare("SELECT wallet, handle, COUNT(*) n FROM rh_tape WHERE wallet LIKE '0x%' GROUP BY wallet ORDER BY n DESC LIMIT 200").all() as Array<{ wallet: string; handle: string | null }>) {
      if (!peta.has(r.wallet.toLowerCase())) peta.set(r.wallet.toLowerCase(), r.handle ?? "wallet tape");
    }
  } catch (err) { logger.warn({ err: String(err) }, "arc: daftar wallet terpantau gagal"); }
  // TAPE TRENCHES (17 Sep 2026, migrasi 072): circletrenches memberi handle→wallet EVM langsung di chain Arc.
  // Hanya diambil bila HANDLE-nya sudah ada di fomo_wallet — batas "wallet terpantau" tetap milik kita sendiri,
  // bukan daftar 147 wallet situs orang lain.
  try {
    for (const r of db.prepare(
      `SELECT t.wallet, t.handle, COUNT(*) n FROM arc_tape t
       WHERE t.wallet LIKE '0x%' AND t.handle IS NOT NULL
         AND EXISTS (SELECT 1 FROM fomo_wallet f WHERE lower(f.handle) = lower(t.handle))
       GROUP BY t.wallet ORDER BY n DESC LIMIT 200`,
    ).all() as Array<{ wallet: string; handle: string | null }>) {
      if (!peta.has(r.wallet.toLowerCase())) peta.set(r.wallet.toLowerCase(), r.handle ?? "wallet tape arc");
    }
  } catch { /* migrasi 072 belum jalan */ }
  cacheTerpantau = { pada: Date.now(), peta };
  return peta;
}

/**
 * Beli & jual berlabel handle dari tape circletrenches (`arc_tape`) `menit` menit terakhir.
 * Dipakai arcKelasWallet sebagai sumber KEDUA di samping arc_trader: tape ini melabeli wallet dengan handle,
 * jadi "wallet yang kita kenal" (handle ada di fomo_wallet) bisa dinilai walaupun pemindai RPC melewatkannya.
 * Data pihak ketiga — INFO, bukan gerbang.
 */
export function tapeArcTerpantau(menit: number, db = getDb()): Array<{ wallet: string; handle: string; ca: string; symbol: string | null; usd: number; beli: boolean; pada: number }> {
  const sejak = Date.now() - menit * 60e3;
  try {
    const rows = db.prepare(
      "SELECT wallet, handle, token, symbol, usd, side, ts_ms FROM arc_tape WHERE ts_ms >= ? AND wallet LIKE '0x%' AND handle IS NOT NULL AND token IS NOT NULL ORDER BY ts_ms",
    ).all(sejak) as Array<{ wallet: string; handle: string; token: string; symbol: string | null; usd: number | null; side: string; ts_ms: number }>;
    return rows.map((r) => ({ wallet: r.wallet.toLowerCase(), handle: r.handle, ca: r.token.toLowerCase(), symbol: r.symbol, usd: r.usd ?? 0, beli: r.side === "buy", pada: r.ts_ms }));
  } catch { return []; }  // migrasi 072 belum jalan
}

/** Token Arc teraktif menurut GeckoTerminal (trending + pool baru), sekaligus di-upsert ke tabel tokens. */
export async function tokenArcTeratas(maks: number, minVol24h: number, pakaiGecko = true): Promise<DiscoveredToken[]> {
  // Utamakan RADAR on-chain: token dengan volume 1 jam terbesar DAN yang harganya paling naik, supaya pemindai trader
  // melihat runner yang sedang jalan, bukan 6 token lama bervolume 24 jam terbesar (keluhan user 16 Sep 2026)
  try {
    const radar = [...teratasRadarArc("naik60", Math.ceil(maks / 2), 10_000), ...teratasRadarArc("vol60", maks, 10_000)];
    const unik = new Map<string, DiscoveredToken>();
    for (const s of radar) if (!unik.has(s.token)) unik.set(s.token, { chain: "arc", address: s.token, symbol: s.simbol ?? undefined, name: s.nama ?? undefined, priceUsd: s.harga ?? undefined, mcapUsd: s.mc ?? undefined, vol24hUsd: s.vol6j, source: "arc-radar" });
    if (unik.size >= Math.min(3, maks)) return [...unik.values()].slice(0, maks);
  } catch (err) { logger.warn({ err: String(err) }, "arc: token radar gagal, pakai Gecko/DB"); }
  const semua = pakaiGecko ? [...(await fetchTrendingPools("arc")), ...(await fetchNewPools("arc"))] : [];
  const per = new Map<string, DiscoveredToken>();
  for (const t of semua) {
    if (!t.address || !/^0x[0-9a-fA-F]{40}$/.test(t.address)) continue;
    const k = t.address.toLowerCase();
    const lama = per.get(k);
    if (!lama || (t.vol24hUsd ?? 0) > (lama.vol24hUsd ?? 0)) per.set(k, t);
  }
  const urut = [...per.values()].filter((t) => (t.vol24hUsd ?? 0) >= minVol24h).sort((a, b) => (b.vol24hUsd ?? 0) - (a.vol24hUsd ?? 0));
  // CADANGAN saat GeckoTerminal kena 429 (server kita ±450 penolakan/jam): pakai token Arc yang sudah ada di DB.
  // Tanpa ini pindaian pernah hanya dapat 1 token → 0 tx → papan & sinyal kosong (16 Sep 2026 09:15 UTC).
  if (urut.length < maks) {
    try {
      const rows = getDb().prepare(
        "SELECT address, symbol, name, price_usd, mcap_usd, liquidity_usd, vol24h_usd, pair_address, pair_created_at FROM tokens WHERE chain = 'arc' AND vol24h_usd >= ? ORDER BY vol24h_usd DESC LIMIT ?",
      ).all(minVol24h, maks * 2) as Array<{ address: string; symbol: string | null; name: string | null; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null; vol24h_usd: number | null; pair_address: string | null; pair_created_at: number | null }>;
      for (const r of rows) {
        if (urut.length >= maks) break;
        if (urut.some((t) => t.address.toLowerCase() === r.address.toLowerCase())) continue;
        urut.push({ chain: "arc", address: r.address, symbol: r.symbol ?? undefined, name: r.name ?? undefined, priceUsd: r.price_usd ?? undefined, mcapUsd: r.mcap_usd ?? undefined, liquidityUsd: r.liquidity_usd ?? undefined, vol24hUsd: r.vol24h_usd ?? undefined, pairAddress: r.pair_address ?? undefined, pairCreatedAt: r.pair_created_at ?? undefined, source: "db-arc" });
      }
    } catch (err) { logger.warn({ err: String(err) }, "arc: cadangan token dari DB gagal"); }
  }
  for (const t of urut.slice(0, maks)) {
    try {
      upsertToken({ chain: "arc", address: t.address, symbol: t.symbol ?? null, name: t.name ?? null, priceUsd: t.priceUsd, mcapUsd: t.mcapUsd, liquidityUsd: t.liquidityUsd, vol24hUsd: t.vol24hUsd, pairAddress: t.pairAddress ?? null, pairCreatedAt: t.pairCreatedAt ?? null, source: "arc-pindai" });
    } catch (err) { logger.warn({ err: String(err) }, "arc: upsert token gagal"); }
  }
  return urut.slice(0, maks);
}

/**
 * Pindai satu jendela blok: siapa beli & jual token Arc teraktif, berapa USD-nya.
 * Nilai USD diambil dari kaki USDC pada tx yang sama; tx multi-hop (lebih dari satu kaki USDC di
 * PoolManager) DILEWATI supaya nilainya tidak salah tempel ke token lain.
 */
export async function pindaiTraderArc(opsi?: { blokMundur?: number; minUsdTx?: number; maksTxResolve?: number; tokenTeratas?: number; pakaiGecko?: boolean }): Promise<{
  token: number; wallet: number; tx: number; blokAwal: number; blokAkhir: number;
  papan: Array<{ wallet: string; net: number; beli: number; jual: number; tokenN: number }>;
  beliBaru: Array<{ wallet: string; ca: string; symbol: string | null; usd: number }>;
  terpantau: Array<{ wallet: string; handle: string; ca: string; symbol: string | null; usd: number; beli: boolean }>;
}> {
  const c = { ...getConfig().arcTrader, ...(opsi ?? {}) };
  const blokAkhir = Number(await rpcArc<string>("eth_blockNumber", []));
  const blokAwal = Math.max(1, blokAkhir - c.blokMundur);
  const tokens = await tokenArcTeratas(c.tokenTeratas, c.minVol24hTokenUsd, opsi?.pakaiGecko ?? true);
  const perTx = new Map<string, { ca: string; symbol: string | null; tokKeluar: boolean; usd: number; kakiUsdc: number; kakiToken: number; blok: number }>();

  for (const t of tokens) {
    const ca = t.address.toLowerCase();
    let tOut: LogRpc[] = [], tIn: LogRpc[] = [];
    try {
      tOut = await logsArc(ca, [TRANSFER, pad32(PM), null], blokAwal, blokAkhir);   // pool → pembeli
      tIn = await logsArc(ca, [TRANSFER, null, pad32(PM)], blokAwal, blokAkhir);    // penjual → pool
    } catch (err) { logger.warn({ err: String(err), ca }, "arc-trader: log token gagal, token dilewati"); continue; }
    const hash = new Set<string>([...tOut, ...tIn].map((l) => l.transactionHash));
    if (hash.size === 0) continue;
    for (const l of tOut) {
      const e = perTx.get(l.transactionHash) ?? { ca, symbol: t.symbol ?? null, tokKeluar: true, usd: 0, kakiUsdc: 0, kakiToken: 0, blok: Number(l.blockNumber) };
      e.ca = ca; e.symbol = t.symbol ?? null; e.tokKeluar = true; e.kakiToken++; e.blok = Number(l.blockNumber); perTx.set(l.transactionHash, e);
    }
    for (const l of tIn) {
      const e = perTx.get(l.transactionHash) ?? { ca, symbol: t.symbol ?? null, tokKeluar: false, usd: 0, kakiUsdc: 0, kakiToken: 0, blok: Number(l.blockNumber) };
      e.ca = ca; e.symbol = t.symbol ?? null; e.tokKeluar = false; e.kakiToken++; e.blok = Number(l.blockNumber); perTx.set(l.transactionHash, e);
    }
  }
  if (perTx.size === 0) return { token: tokens.length, wallet: 0, tx: 0, blokAwal, blokAkhir, papan: [], beliBaru: [], terpantau: [] };

  // Kaki USDC di PoolManager pada rentang yang sama (dua arah) → nilai USD per tx
  // Dua bentuk USDC: ERC-20 0x3600 (6 desimal, pool V3/V2) dan USDC NATIVE yang tercatat sebagai Transfer dari alamat
  // sistem 0xffff…fffe (18 desimal, hampir semua pool V4). Sebelum 16 Sep 2026 malam hanya 0x3600 yang dibaca, jadi
  // semua pool V4 native (FAZE, INDEX, RADIAN…) bernilai $0 dan tidak pernah masuk pindaian.
  for (const [kontrak, desimal] of [[USDC_ERC20, 6], ["0xfffffffffffffffffffffffffffffffffffffffe", 18]] as const) {
    for (const arahMasuk of [true, false]) {
      const topics = arahMasuk ? [TRANSFER, null, pad32(PM)] : [TRANSFER, pad32(PM), null];
      let l: LogRpc[] = [];
      try { l = await logsArc(kontrak, topics, blokAwal, blokAkhir); } catch (err) { logger.warn({ err: String(err), kontrak }, "arc-trader: log USDC gagal"); continue; }
      for (const x of l) {
        const e = perTx.get(x.transactionHash);
        if (!e) continue;
        e.kakiUsdc++;
        e.usd += Number(BigInt(x.data)) / 10 ** desimal;
      }
    }
  }

  // Pemilik sebenarnya = pengirim transaksi (router menutupi wallet di log). Hanya tx besar, hemat kuota.
  const kandidat = [...perTx.entries()].filter(([, e]) => e.usd >= c.minUsdTx && e.kakiUsdc <= 2 && e.kakiToken <= 2).sort((a, b) => b[1].usd - a[1].usd).slice(0, c.maksTxResolve);
  const wallet = new Map<string, AkuWallet>();
  const beliBaru: Array<{ wallet: string; ca: string; symbol: string | null; usd: number }> = [];
  const terpantau = walletTerpantau();
  const cocokTerpantau: Array<{ wallet: string; handle: string; ca: string; symbol: string | null; usd: number; beli: boolean }> = [];
  let gagalBeruntun = 0;
  for (const [tx, e] of kandidat) {
    let dari: string | null = null;
    try { dari = (await rpcArc<{ from?: string } | null>("eth_getTransactionByHash", [tx]))?.from?.toLowerCase() ?? null; gagalBeruntun = 0; }
    catch { dari = null; if (++gagalBeruntun >= 5) { logger.warn("arc-trader: RPC menolak beruntun, sisa tx dilewati"); break; } }
    if (!dari) continue;
    const w = wallet.get(dari) ?? { beli: 0, jual: 0, tx: 0, token: new Map<string, { b: number; j: number }>(), blokBeli: new Set<number>(), blokJual: new Set<number>() };
    const pt = w.token.get(e.ca) ?? { b: 0, j: 0 };
    if (e.tokKeluar) { w.beli += e.usd; pt.b += e.usd; w.blokBeli.add(e.blok); } else { w.jual += e.usd; pt.j += e.usd; w.blokJual.add(e.blok); }
    w.tx++; w.token.set(e.ca, pt); wallet.set(dari, w);
    if (e.tokKeluar && e.usd >= c.minBeliSinyalUsd) beliBaru.push({ wallet: dari, ca: e.ca, symbol: e.symbol, usd: e.usd });
    const handle = terpantau.get(dari);
    if (handle) cocokTerpantau.push({ wallet: dari, handle, ca: e.ca, symbol: e.symbol, usd: e.usd, beli: e.tokKeluar });
  }

  // Simpan jendela ini
  const db = getDb();
  const kini = Date.now();
  const ins = db.prepare("INSERT INTO arc_trader (wallet, pada, blok_awal, blok_akhir, beli_usd, jual_usd, net_usd, token_n, tx_n, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const simpan = db.transaction((rows: Array<[string, AkuWallet]>) => {
    for (const [w, a] of rows) {
      const detail: Record<string, { b: number; j: number }> = {};
      for (const [ca, v] of a.token) detail[ca] = { b: Math.round(v.b), j: Math.round(v.j) };
      // CIRI BOT (user 16 Sep 2026: "wallet pemenang dan BUKAN BOT"): beli & jual di blok yang sama
      // (sandwich/arbitrase) atau transaksi sangat banyak dalam satu jendela = mesin, bukan trader.
      const flipSatuBlok = [...a.blokBeli].some((b) => a.blokJual.has(b));
      const bot = flipSatuBlok || a.tx >= getConfig().arcTrader.botMaksTxJendela;
      ins.run(w, kini, blokAwal, blokAkhir, a.beli, a.jual, a.jual - a.beli, a.token.size, a.tx, JSON.stringify({ token: detail, bot, flipSatuBlok }));
    }
  });
  simpan([...wallet.entries()]);

  const papan = [...wallet.entries()].map(([w, a]) => ({ wallet: w, net: a.jual - a.beli, beli: a.beli, jual: a.jual, tokenN: a.token.size })).sort((a, b) => b.net - a.net);
  return { token: tokens.length, wallet: wallet.size, tx: kandidat.length, blokAwal, blokAkhir, papan, beliBaru, terpantau: cocokTerpantau };
}

export interface BarisPapanArc {
  wallet: string; beli: number; jual: number; net: number; tokenN: number; txN: number; jendela: number;
  bot: boolean;            // ciri mesin: flip satu blok atau transaksi sangat banyak
  tokenMenang: number;     // token yang benar-benar diputar: beli > 0 dan jual > beli
  handle: string | null;   // bila wallet ini milik trader yang kita pantau
}

/**
 * Papan wallet Arc dari tabel arc_trader (default 24 jam).
 * "Pemenang" = bukan bot, muncul di ≥ 2 jendela, dan untung pada token yang benar-benar dia beli lalu jual.
 */
export function papanTraderArc(jam = 24, batas = 10, tanpaBot = false): BarisPapanArc[] {
  const sejak = Date.now() - jam * 3600e3;
  const rows = getDb().prepare(
    `SELECT wallet, SUM(beli_usd) beli, SUM(jual_usd) jual, SUM(net_usd) net, SUM(tx_n) txN, COUNT(*) jendela
       FROM arc_trader WHERE pada > ? GROUP BY wallet ORDER BY net DESC LIMIT ?`,
  ).all(sejak, Math.max(batas * 4, 40)) as Array<{ wallet: string; beli: number; jual: number; net: number; txN: number; jendela: number }>;
  const detailQ = getDb().prepare("SELECT detail_json FROM arc_trader WHERE wallet = ? AND pada > ?");
  const terpantau = walletTerpantau();
  const out: BarisPapanArc[] = [];
  for (const r of rows) {
    const per = new Map<string, { b: number; j: number }>();
    let bot = false;
    for (const d of detailQ.all(r.wallet, sejak) as Array<{ detail_json: string | null }>) {
      try {
        const j = JSON.parse(d.detail_json ?? "{}") as { token?: Record<string, { b: number; j: number }>; bot?: boolean };
        if (j.bot) bot = true;
        for (const [ca, v] of Object.entries(j.token ?? {})) {
          const p = per.get(ca) ?? { b: 0, j: 0 };
          p.b += v.b; p.j += v.j; per.set(ca, p);
        }
      } catch { /* abaikan baris rusak */ }
    }
    const tokenMenang = [...per.values()].filter((v) => v.b > 0 && v.j > v.b).length;
    const baris: BarisPapanArc = { wallet: r.wallet, beli: r.beli, jual: r.jual, net: r.net, tokenN: per.size, txN: r.txN, jendela: r.jendela, bot, tokenMenang, handle: terpantau.get(r.wallet) ?? null };
    if (tanpaBot && bot) continue;
    out.push(baris);
    if (out.length >= batas) break;
  }
  return out;
}

// Satu pindaian pada satu waktu: job cepat (arc-inti, 5 mnt) dan job penuh (arc-trader, 60 mnt)
// berbagi RPC publik yang terbatas; yang datang saat pindaian lain berjalan dilewati saja.
let pindaiJalan = false;

/**
 * Job arc-inti (user 16 Sep 2026: "trader inti yang beli koin di ARC beritahu saya tokennya SECEPATNYA").
 * Pindaian ringan tiap beberapa menit: daftar token dari DB (tanpa Gecko), jendela blok pendek, ambang USD
 * kecil — hanya untuk mengabarkan wallet yang kita kenal. Kartu papan & sinyal pemenang tetap di job penuh.
 */
export async function arcIntiTick(): Promise<void> {
  const ci = getConfig().arcInti;
  if (!ci.aktif) return;
  if (pindaiJalan) { logger.info("arc-inti: pindaian lain sedang jalan, dilewati"); return; }
  pindaiJalan = true;
  try {
    const h = await pindaiTraderArc({ blokMundur: ci.blokMundur, minUsdTx: ci.minUsdTx, maksTxResolve: ci.maksTxResolve, pakaiGecko: false });
    const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));
    let kirim = 0;
    for (const t of h.terpantau) {
      const kunci = `arc_terpantau_${t.wallet}_${t.ca}_${t.beli ? "b" : "j"}`;
      if (kvGet(kunci)) continue;
      kvSet(kunci, String(Date.now()));
      kirim++;
      const bintang = inti.has(t.handle.toLowerCase()) ? "★ TRADER INTI " : "";
      notifyArc(
        `${t.beli ? "🟦" : "🔻"} ARC · ${bintang}${t.handle} ${t.beli ? "BELI" : "JUAL"} $${t.symbol ?? "?"} ${usdTeks(t.usd)}\n` +
          `Wallet:\n\`${t.wallet}\`\n` +
          labelPalsu(t.symbol, t.ca) + `CA:\n\`${t.ca}\``,
      );
    }
    await paperDariWalletTerpantau(h.terpantau); // varian paper AW
    logger.info(`arc-inti: ${h.token} token, ${h.tx} tx, ${h.terpantau.length} kecocokan wallet terpantau, ${kirim} kartu`);
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-inti gagal");
  } finally {
    pindaiJalan = false;
  }
}

/** Job arc-trader: pindai, simpan, kirim kartu papan + sinyal wallet ke grup ARC. */
export async function arcTraderTick(): Promise<void> {
  const c = getConfig().arcTrader;
  if (!c.aktif) return;
  if (pindaiJalan) { logger.info("arc-trader: pindaian lain sedang jalan, dilewati"); return; }
  pindaiJalan = true;
  try { await arcTraderInti(c); } finally { pindaiJalan = false; }
}

async function arcTraderInti(c: ReturnType<typeof getConfig>["arcTrader"]): Promise<void> {
  const t0 = Date.now();
  const h = await pindaiTraderArc();
  const menit = Math.round(((h.blokAkhir - h.blokAwal) * 0.5) / 60);
  logger.info(`arc-trader: ${h.token} token, ${h.tx} tx besar, ${h.wallet} wallet, ${menit} mnt, ${Math.round((Date.now() - t0) / 1000)} dtk`);
  if (h.wallet === 0) return;
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));

  // SINYAL 1 — TRADER YANG KITA IKUTI: wallet dikenal dari Robinhood/Solana (123 dari 549 aktif di Arc, 16 Sep 2026).
  // Copyfomo belum mengirim alert chain arc, jadi kecocokan `from` transaksi inilah penggantinya.
  for (const t of h.terpantau) {
    const kunci = `arc_terpantau_${t.wallet}_${t.ca}_${t.beli ? "b" : "j"}`;
    if (kvGet(kunci)) continue;
    kvSet(kunci, String(Date.now()));
    const bintang = inti.has(t.handle.toLowerCase()) ? "★ TRADER INTI " : "";
    notifyArc(
      `${t.beli ? "🟦" : "🔻"} ARC · ${bintang}${t.handle} ${t.beli ? "BELI" : "JUAL"} $${t.symbol ?? "?"} ${usdTeks(t.usd)}
` +
        `Wallet:
\`${t.wallet}\`
` +
        labelPalsu(t.symbol, t.ca) + `CA:
\`${t.ca}\``,
    );
  }

  await paperDariWalletTerpantau(h.terpantau); // varian paper AW

  // SINYAL 2 — WALLET PEMENANG ARC (bukan bot): untung nyata di token yang dia beli lalu jual, muncul di ≥ 2 jendela.
  const papan24 = papanTraderArc(24, 60, true);
  const pemenang = new Map(
    // p.beli > 0 wajib: wallet yang hanya terlihat menjual bukan pemenang, dia membeli sebelum kami memantau
    papan24.filter((p) => !p.bot && p.jendela >= 2 && p.beli > 0 && p.jual - p.beli >= c.minNetBoardUsd && p.tokenMenang >= 1).map((p) => [p.wallet, p]),
  );
  kvSetJson("arc_wallet_pemenang", [...pemenang.keys()]);
  for (const b of h.beliBaru) {
    const p = pemenang.get(b.wallet);
    if (!p) continue;
    const kunci = `arc_sinyal_${b.wallet}_${b.ca}`;
    if (kvGet(kunci)) continue;
    kvSet(kunci, String(Date.now()));
    notifyArc(
      `🟩 ARC WALLET PEMENANG BELI $${b.symbol ?? "?"} ${usdTeks(b.usd)}
` +
        `Terukur 24 jam: beli ${usdTeks(p.beli)} → jual ${usdTeks(p.jual)} (untung ${usdTeks(p.jual - p.beli)}) · ${p.tokenMenang} token dibeli lalu dijual · ${p.txN} tx · bukan bot` +
        (p.handle ? ` · dikenal sebagai ${p.handle}` : "") + `
` +
        `Wallet:
\`${b.wallet}\`
` +
        labelPalsu(b.symbol, b.ca) + `CA:
\`${b.ca}\``,
    );
  }

  if (!c.kartuTiapTick) return;
  // JUJUR SOAL ANGKA (koreksi user 16 Sep 2026: "papan itu ngawur, di GMGN rugi"): pemindai hanya melihat
  // transaksi SEJAK ia menyala. Wallet yang hanya menjual = barang dibeli sebelum kami memantau, jadi arus
  // keluar, BUKAN untung — GMGN yang melihat pembeliannya justru menampilkan rugi. Karena itu:
  //   - baris jendela menyebut "jual saja" / "beli saja" apa adanya, tanpa tanda + seolah profit;
  //   - hanya wallet yang beli DAN jual di jendela kami yang boleh disebut untung.
  const labelArus = (p: { beli: number; jual: number }) =>
    p.beli <= 0 ? "jual saja (barang lama, untung/rugi tidak diketahui)"
    : p.jual <= 0 ? "beli saja (belum jual)"
    : p.jual > p.beli ? `putar: untung ${usdTeks(p.jual - p.beli)}` : `putar: rugi ${usdTeks(p.beli - p.jual)}`;
  const barisJendela = h.papan.filter((p) => p.beli + p.jual >= 400).slice(0, 5)
    .map((p) => `\`${p.wallet}\`
   ${labelArus(p)} · beli ${usdTeks(p.beli)} · jual ${usdTeks(p.jual)} · ${p.tokenN} token`);
  const baris24 = papan24.filter((p) => !p.bot && p.tokenMenang >= 1 && p.beli > 0).slice(0, 5)
    .map((p, i) => `${i + 1}. \`${p.wallet}\`
   untung ${usdTeks(p.jual - p.beli)} dari ${p.tokenMenang} token yang dibeli DAN dijual di depan mata kami · ${p.txN} tx${p.handle ? ` · ${p.handle}` : ""}`);
  const nBot = papanTraderArc(24, 60).filter((p) => p.bot).length;
  notifyArc(
    `👛 PAPAN TRADER ARC (${menit} mnt terakhir, ${h.token} token teraktif, ${h.tx} tx ≥ ${usdTeks(c.minUsdTx)})
` +
      (barisJendela.length ? barisJendela.join("\n") : "tidak ada pergerakan besar di jendela ini") +
      (baris24.length ? `

🏆 UNTUNG TERUKUR 24 JAM (bot disaring, ${nBot} bot dibuang):
${baris24.join("\n")}` : "\n\n(belum ada wallet yang beli lalu jual di depan pemindai — belum ada yang bisa disebut untung)") +
      `
⚠️ Angka ini HANYA dari transaksi yang terlihat sejak pemindai menyala, bukan PnL total. Cek GMGN sebelum mengikuti wallet mana pun.`,
  );
}

/** Job arc-pasar: denyut pasar Arc tiap jam + kartu token baru yang ramai (sumber sinyal saat copyfomo belum meliput Arc). */
export async function arcPasarTick(): Promise<void> {
  const c = getConfig().arcPasar;
  if (!c.aktif) return;
  // Ringkasan pasar dari RADAR on-chain (semua pool V4/V3/V2), tidak bergantung GeckoTerminal — dulu daftar ini
  // hanya 6 token volume Gecko terbesar sehingga "itu-itu saja" (keluhan user 16 Sep 2026)
  if (c.kartuTiapJam && Date.now() - Number(kvGet("arc_pasar_ringkas_pada") ?? 0) >= 55 * 60e3) {
    const naik = teratasRadarArc("naik60", 6, 10_000).filter((s) => (s.naik60 ?? 0) > 0);
    const vol = teratasRadarArc("vol60", 6, 10_000);
    if (naik.length || vol.length) {
      kvSet("arc_pasar_ringkas_pada", String(Date.now()));
      const baris = (s: StatTokenArc) =>
        `$${s.simbol ?? "?"} ${s.naik60 === null ? "" : `${s.naik60 >= 0 ? "+" : ""}${Math.round(s.naik60)}% 1j · `}vol 1j ${usdTeks(s.vol60)}${s.mc ? ` · MC ${usdTeks(s.mc)}` : ""}${s.umurJam !== null ? ` · umur ${s.umurJam < 1 ? Math.round(s.umurJam * 60) + "m" : s.umurJam.toFixed(1) + "j"}` : ""}\n\`${s.token}\``;
      notifyArc(
        `📊 DENYUT PASAR ARC — 1 jam terakhir, semua pool on-chain\n\n🚀 NAIK TERTINGGI (vol ≥ $10k):\n${naik.map(baris).join("\n") || "-"}` +
          `\n\n💰 VOLUME TERBESAR:\n${vol.map(baris).join("\n") || "-"}` +
          `\n\nℹ️ Dari swap on-chain; token bernama sama bisa banyak — pakai CA di atas.`,
      );
    }
  }
  const semua = [...(await fetchTrendingPools("arc")), ...(await fetchNewPools("arc"))];
  if (semua.length === 0) return;
  const per = new Map<string, DiscoveredToken>();
  for (const t of semua) {
    if (!t.address) continue;
    const k = t.address.toLowerCase();
    const lama = per.get(k);
    if (!lama || (t.vol24hUsd ?? 0) > (lama.vol24hUsd ?? 0)) per.set(k, t);
  }
  const daftar = [...per.values()];
  const kini = Date.now();
  const umurJam = (t: DiscoveredToken) => (t.pairCreatedAt ? (kini - t.pairCreatedAt) / 3600e3 : Infinity);

  // Simbol kembar = risiko salinan (kasus ARCHITECTS 3 versi, PEG 2 versi pada 16 Sep)
  const hitungSimbol = new Map<string, number>();
  for (const t of daftar) { const s = (t.symbol ?? "?").toUpperCase(); hitungSimbol.set(s, (hitungSimbol.get(s) ?? 0) + 1); }

  // Kartu token baru ramai: umur ≤ batas, volume 1 jam & pembeli cukup, pembeli > penjual
  for (const t of daftar) {
    if (umurJam(t) > c.umurMaksJam) continue;
    if ((t.vol1hUsd ?? 0) < c.minVol1hUsd || (t.buys1h ?? 0) < c.minBeli1h) continue;
    if ((t.buys1h ?? 0) < (t.sells1h ?? 0) * 1.2) continue;
    const kunci = `arc_pasar_${t.address.toLowerCase()}`;
    if (kvGet(kunci)) continue;
    kvSet(kunci, String(kini));
    const kembar = (hitungSimbol.get((t.symbol ?? "?").toUpperCase()) ?? 0) > 1;
    notifyArc(
      `🆕 ARC RAMAI $${t.symbol ?? "?"} — umur ${umurJam(t) < 1 ? Math.round(umurJam(t) * 60) + " mnt" : umurJam(t).toFixed(1) + " jam"}\n` +
        `vol 1 jam ${usdTeks(t.vol1hUsd ?? 0)} · beli/jual ${t.buys1h ?? 0}/${t.sells1h ?? 0} · liq ${t.liquidityUsd ? usdTeks(t.liquidityUsd) : "? (bonding curve)"} · MC ${t.mcapUsd ? usdTeks(t.mcapUsd) : "?"}` +
        (kembar ? `\n⚠️ ada ${hitungSimbol.get((t.symbol ?? "?").toUpperCase())} token bernama sama di Arc — cocokkan CA dengan akun resmi proyek` : "") +
        "\n" + labelPalsu(t.symbol, t.address) + `CA:\n\`${t.address}\``,
    );
  }

}
