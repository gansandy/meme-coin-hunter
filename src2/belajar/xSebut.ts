// ============================================================================
// PENGUMPUL `x_sebut` — X/TWITTER SEBAGAI SUMBER SINYAL TANPA X API RESMI (17 Sep 2026).
// Perintah user: "coba cari 3rd party X yang free". Riset kelayakan lengkap: docs/riset/sumber-x-gratis.md.
//
// Hasil uji nyata (curl, 17 Sep 2026):
//   • RSS Nitter (mis. https://nitter.netbub.com/<handle>/rss) → HTTP 200, 20 pos, pos terbaru berumur 42 menit,
//     dan /search/rss?f=tweets&q=$BONK → 19 pos yang MEMUAT CA mentah. GRATIS, TANPA KUNCI. Ini satu-satunya
//     jalur tanpa kunci yang benar-benar segar. Kelemahannya: instance publik mati-hidup (dari 7 instance yang
//     ditandai sehat, hanya 1 yang benar-benar melayani RSS dari laptop maupun server) → WAJIB rotasi + toleran.
//   • Sindikasi X (syndication.twitter.com/srv/timeline-profile/screen-name/<h>) hidup (HTTP 200, 100 tweet JSON
//     di __NEXT_DATA__) tetapi isinya CACHE non-kronologis (elonmusk tertinggal 2 hari; akun kecil berbulan-bulan)
//     → dipakai hanya sebagai CADANGAN pengisi riwayat, tidak pernah sebagai sinyal cepat.
//
// SIFAT MODUL: PENGUMPUL MURNI, seperti dexTrending.ts. Tidak membuka posisi, tidak mengirim kartu, tidak
// menyentuh live. Baku `xSebut.aktif = false` (di repo maupun di server) — direktur yang menyalakan setelah
// melihat hasil uji. Sesuai catatan "jangan tambah aturan dulu": ini pipa data, bukan saringan baru.
//
// HEMAT KUOTA & SOPAN: ≤ `maksHandle` (baku 30) permintaan per tick, jeda ≥ `jedaDetik` (baku 2) antar
// permintaan, satu instance dipakai bergiliran, instance yang gagal 3× berturut-turut diistirahatkan 30 menit.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getText } from "../util/http.js";
import { logger } from "../util/logger.js";

export interface SebutX {
  handle: string;
  tweetId: string;
  waktu: number;      // ms
  teks: string;       // sudah dipotong 280
  ticker: string[];
  ca: string[];
  chain: string | null;
  sumber: string;
  url: string | null;
}

const KV_ISTIRAHAT = "x_sebut_instance_istirahat";  // {host: tsBolehLagi}
const KV_GILIRAN = "x_sebut_giliran";               // index instance berikutnya

// Cashtag yang BUKAN token memecoin (quote/aset besar/singkatan umum) — sejalan dengan daftar di leakMe.ts.
const BUKAN_TICKER = new Set([
  "BTC", "ETH", "WETH", "SOL", "BNB", "WBNB", "USDC", "USDT", "DAI", "USD", "EUR", "XRP", "ADA", "DOGE", "AVAX", "MATIC", "TRX", "LTC",
  "NVDA", "TSLA", "AAPL", "AMZN", "GOOGL", "MSFT", "META", "SPY", "QQQ", "GME", "AMC", "SPCX", "HOOD", "COIN", "MSTR",
  "AI", "NFT", "DEX", "CEX", "LP", "TVL", "APY", "APR", "IPO", "ETF", "DAO", "ATH", "FDV", "MC", "OG", "CA", "UI", "API", "KOL", "CEO", "CTO", "PNL", "ROI",
]);

const PETA_CHAIN: Array<[RegExp, string]> = [
  [/\brobinhood\b|\bhood chain\b|\brh chain\b/i, "robinhood"],
  [/\barc\b(?!hive)|arc\.?chain/i, "arc"],
  [/\bsolana\b|\bsol\b|pump\.?fun|raydium|meteora|bonk\.?fun|jupiter/i, "solana"],
  [/\bbase\b(?! rate| case| layer)|\bbasechain\b/i, "base"],
  [/\bbsc\b|\bbnb\b|four\.?meme|pancakeswap/i, "bsc"],
  [/\bethereum\b|\bmainnet\b|uniswap/i, "ethereum"],
];

/** Alamat EVM: 0x + 40 hex. */
const RE_EVM = /\b0x[a-fA-F0-9]{40}\b/g;
/** Alamat Solana: base58 32–44 karakter (tanpa 0 O I l). */
const RE_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
/** Cashtag $TICKER. */
const RE_TICKER = /\$([A-Za-z][A-Za-z0-9]{1,14})\b/g;

/**
 * Ekstraksi ticker + CA + tebakan chain dari teks tweet.
 * Solana base58 sengaja diperketat (wajib ada angka DAN huruf besar) supaya kata/hash biasa tidak lolos.
 */
export function ekstrakSebut(teks: string): { ticker: string[]; ca: string[]; chain: string | null } {
  const ticker: string[] = [];
  for (const m of teks.matchAll(RE_TICKER)) {
    const t = m[1]!.toUpperCase();
    if (!BUKAN_TICKER.has(t) && !ticker.includes(t)) ticker.push(t);
  }
  const ca: string[] = [];
  let adaEvm = false, adaSol = false;
  for (const m of teks.matchAll(RE_EVM)) {
    const a = m[0]!.toLowerCase();
    if (!ca.includes(a)) { ca.push(a); adaEvm = true; }
  }
  // Solana: buang yang sebenarnya potongan alamat EVM ("0x…" sudah ditangkap di atas) dan yang terlalu "polos".
  for (const m of teks.matchAll(RE_SOL)) {
    const a = m[0]!;
    if (ca.some((x) => x.includes(a.toLowerCase()))) continue;
    if (!/[0-9]/.test(a) || !/[A-Z]/.test(a) || !/[a-z]/.test(a)) continue;  // butuh campuran angka+besar+kecil
    if (!ca.includes(a)) { ca.push(a); adaSol = true; }
  }
  let chain: string | null = null;
  for (const [re, c] of PETA_CHAIN) if (re.test(teks)) { chain = c; break; }
  if (!chain && adaSol && !adaEvm) chain = "solana";
  return { ticker, ca, chain };
}

const lepasEntitas = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<br\s*\/?>/gi, " ")
  .replace(/<\/p>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" } as Record<string, string>)[e] ?? "")
  .replace(/\s+/g, " ")
  .trim();

const isiTag = (blok: string, tag: string): string | null => {
  const m = blok.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? m[1]! : null;
};

/**
 * Urai RSS Nitter (timeline `/<handle>/rss` maupun `/search/rss?f=tweets&q=…`).
 * `handleBaku` dipakai bila item tidak menyebut penulis (feed timeline); pada feed pencarian penulis diambil
 * dari <dc:creator> atau dari URL tweet.
 */
export function uraiRssNitter(xml: string, handleBaku: string, sumber: string): SebutX[] {
  const out: SebutX[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const blok = m[1]!;
    const link = lepasEntitas(isiTag(blok, "link") ?? "");
    const idM = link.match(/status\/(\d{5,25})/);
    const tweetId = idM?.[1] ?? "0";
    const pub = lepasEntitas(isiTag(blok, "pubDate") ?? "");
    const waktu = pub ? Date.parse(pub) : NaN;
    if (!Number.isFinite(waktu)) continue;
    const judul = lepasEntitas(isiTag(blok, "title") ?? "");
    const deskripsi = lepasEntitas(isiTag(blok, "description") ?? "");
    const teksPenuh = (judul.length >= deskripsi.length ? judul : deskripsi) || judul || deskripsi;
    if (!teksPenuh) continue;
    const creator = lepasEntitas(isiTag(blok, "dc:creator") ?? "").replace(/^@/, "").toLowerCase();
    const dariUrl = link.match(/https?:\/\/[^/]+\/([A-Za-z0-9_]{1,20})\/status/)?.[1]?.toLowerCase() ?? "";
    const handle = (creator || dariUrl || handleBaku).toLowerCase();
    // Buang retweet/kutipan yang ditulis orang lain bila kita sedang membaca timeline satu handle:
    // Nitter menandainya "RT by @handle:" — tetap disimpan karena atensi KOL juga sinyal, ditandai di teks.
    const { ticker, ca, chain } = ekstrakSebut(`${teksPenuh} ${link}`);
    out.push({ handle, tweetId, waktu, teks: teksPenuh.slice(0, 280), ticker, ca, chain, sumber, url: link || null });
  }
  return out;
}

/** Urai HTML sindikasi X (__NEXT_DATA__). CADANGAN: isinya cache, bisa tertinggal berhari-hari. */
export function uraiSindikasi(html: string, handleBaku: string): SebutX[] {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let data: unknown;
  try { data = JSON.parse(m[1]!); } catch { return []; }
  const entries = (data as { props?: { pageProps?: { timeline?: { entries?: unknown[] } } } })?.props?.pageProps?.timeline?.entries ?? [];
  const out: SebutX[] = [];
  for (const e of entries) {
    const t = (e as { content?: { tweet?: Record<string, unknown> } })?.content?.tweet;
    if (!t) continue;
    const teks = String(t["full_text"] ?? t["text"] ?? "");
    const waktu = Date.parse(String(t["created_at"] ?? ""));
    if (!teks || !Number.isFinite(waktu)) continue;
    const user = t["user"] as { screen_name?: string } | undefined;
    const handle = (user?.screen_name ?? handleBaku).toLowerCase();
    const { ticker, ca, chain } = ekstrakSebut(teks);
    out.push({
      handle, tweetId: String(t["id_str"] ?? "0"), waktu, teks: teks.slice(0, 280), ticker, ca, chain,
      sumber: "sindikasi", url: typeof t["permalink"] === "string" ? `https://x.com${t["permalink"] as string}` : null,
    });
  }
  return out;
}

/** Simpan sebutan baru; mengembalikan jumlah baris yang benar-benar masuk (UNIQUE handle+tweet_id). */
export function simpanSebut(daftar: SebutX[]): number {
  if (!daftar.length) return 0;
  const db = getDb();
  const ins = db.prepare(`INSERT OR IGNORE INTO x_sebut (pada, handle, tweet_id, waktu, teks, ticker_json, ca_json, chain, sumber, url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  let n = 0;
  const tulis = db.transaction((rows: SebutX[]) => {
    for (const s of rows) {
      const r = ins.run(Date.now(), s.handle, s.tweetId, s.waktu, s.teks, JSON.stringify(s.ticker), JSON.stringify(s.ca), s.chain, s.sumber, s.url);
      n += r.changes;
    }
  });
  tulis(daftar);
  return n;
}

/** Daftar handle yang dipantau: config dulu, lalu kv trader_inti, lalu daftar lolos mesin edge. Maks `maksHandle`. */
export function daftarHandle(maks: number, dariConfig: string[]): string[] {
  const set = new Set<string>();
  const tambah = (h: string) => { const x = h.trim().replace(/^@/, "").toLowerCase(); if (/^[a-z0-9_]{1,20}$/.test(x)) set.add(x); };
  for (const h of dariConfig) tambah(h);
  if (set.size < maks) for (const h of kvGetJson<string[]>("trader_inti", [])) { if (set.size >= maks) break; tambah(h); }
  if (set.size < maks) {
    try {
      const db = getDb();
      const rows = db.prepare("SELECT value v FROM kv WHERE key LIKE 'edge_trader_%'").all() as Array<{ v: string }>;
      for (const r of rows) {
        const st = JSON.parse(r.v) as { lolos?: Array<{ handle?: string }> };
        for (const l of st.lolos ?? []) { if (set.size >= maks) break; if (l.handle) tambah(l.handle); }
      }
    } catch (err) { logger.debug({ err: String(err) }, "x-sebut: baca edge_trader gagal"); }
  }
  return [...set].slice(0, maks);
}

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ambil satu handle dari instance Nitter; melempar bila instance gagal (pemanggil yang merotasi). */
async function ambilNitter(host: string, handle: string, timeoutMs: number): Promise<SebutX[]> {
  const xml = await getText(`https://${host}/${handle}/rss`, { timeoutMs, headers: { accept: "application/rss+xml, application/xml;q=0.9" } });
  if (!/<rss|<feed/i.test(xml)) throw new Error(`bukan RSS dari ${host} (kemungkinan halaman error/limit)`);
  return uraiRssNitter(xml, handle, `nitter:${host}`);
}

/**
 * Satu tick: baca ≤ maksHandle timeline handle dari instance Nitter yang hidup, simpan sebutan yang lebih muda
 * dari `umurMaksJam`. Instance yang gagal 3× berturut-turut diistirahatkan 30 menit; bila SEMUA instance mati,
 * tick berakhir tenang (hanya log) — modul ini tidak boleh pernah menjatuhkan bot.
 */
export async function xSebutTick(): Promise<void> {
  const c = getConfig().xSebut;
  if (!c.aktif) return;
  const instance = c.instance.filter(Boolean);
  if (!instance.length) { logger.warn("x-sebut: daftar instance kosong"); return; }
  const handles = daftarHandle(c.maksHandle, c.handle);
  if (!handles.length) { logger.debug("x-sebut: belum ada handle (config.handle / kv trader_inti / edge_trader kosong)"); return; }

  const istirahat = kvGetJson<Record<string, number>>(KV_ISTIRAHAT, {});
  const hidup = instance.filter((h) => (istirahat[h] ?? 0) < Date.now());
  const dipakai = hidup.length ? hidup : instance;      // semua istirahat → coba lagi apa adanya
  let giliran = kvGetJson<number>(KV_GILIRAN, 0) % dipakai.length;
  const gagalBeruntun: Record<string, number> = {};
  const batasWaktu = Date.now() - c.umurMaksJam * 3_600_000;

  let baris = 0, terbaca = 0, gagal = 0;
  for (let i = 0; i < handles.length; i++) {
    const handle = handles[i]!;
    let hasil: SebutX[] | null = null;
    for (let coba = 0; coba < dipakai.length && !hasil; coba++) {
      const host = dipakai[(giliran + coba) % dipakai.length]!;
      try {
        hasil = await ambilNitter(host, handle, c.timeoutDetik * 1000);
        gagalBeruntun[host] = 0;
      } catch (err) {
        gagal++;
        gagalBeruntun[host] = (gagalBeruntun[host] ?? 0) + 1;
        if ((gagalBeruntun[host] ?? 0) >= 3) { istirahat[host] = Date.now() + 30 * 60_000; logger.warn({ host }, "x-sebut: instance diistirahatkan 30 mnt"); }
        logger.debug({ host, handle, err: String(err) }, "x-sebut: ambil gagal, rotasi instance");
        await tidur(c.jedaDetik * 1000);
      }
    }
    giliran = (giliran + 1) % dipakai.length;
    if (hasil) {
      terbaca += hasil.length;
      baris += simpanSebut(hasil.filter((s) => s.waktu >= batasWaktu && s.tweetId !== "0"));
    }
    if (i < handles.length - 1) await tidur(c.jedaDetik * 1000);
  }

  kvSetJson(KV_ISTIRAHAT, istirahat);
  kvSetJson(KV_GILIRAN, giliran);
  if (c.simpanHari > 0) {
    try { getDb().prepare("DELETE FROM x_sebut WHERE waktu < ?").run(Date.now() - c.simpanHari * 86400e3); } catch { /* tabel belum ada */ }
  }
  logger.info({ handle: handles.length, terbaca, baru: baris, gagal, instance: dipakai.length }, "x-sebut: tick selesai");
}
