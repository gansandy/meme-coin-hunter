import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { lantaiMoonbagPct, slStandarPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions, upsertToken, type TokenRow } from "../db/repos.js";
import type { Chain, DiscoveredToken } from "../collectors/types.js";
import { fetchPairsForTokens, searchPairs } from "../collectors/dexscreener.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";

// ============================================================================
// VARIAN T — PEMICU TWEET → TOKEN NARASI (PAPER). Ditulis 10 Sep 2026 (docs/RENCANA-RUNNER-ENGINE.md bagian B).
//
// Alur: channel Telegram repost tweet (config tweet.chats, dibaca sesiPengguna.ts) → parser (penulis, teks,
// URL/ID tweet) → waktu tweet dari ID snowflake → latensi channel = pada − waktuTweet → kata kunci (cashtag,
// nama diri, emoji) → pencocokan on-chain dua mode:
//   (a) cashtag / nama token yang SUDAH ADA: cari simbol di tabel tokens (4 chain), hanya yang lahir SEBELUM
//       tweet (yang lahir sesudahnya = tiruan), pilih likuiditas terbesar per chain.
//   (b) kata kunci BARU: pantau token yang lahir 0–15 mnt sesudah tweet (tabel tokens diisi collectors yang
//       sudah ada + pencarian DexScreener; TANPA RPC tambahan) yang nama/simbolnya memuat kata kunci →
//       cluster; pemimpin = liq terbesar + holder naik tercepat + bundle rendah + bukan honeypot + pajak ≤ 2%.
// Entry: satu per tweet per chain, modal hitungUkuranPosisi(), exit PERSIS F4 (TP +43%/40%, +130%/50%,
// trailing 35%, SL −35%, time stop 240 mnt), kode varian "T", kv uji_posisi. Dicatat: latensi tweet→entry,
// jumlah kandidat, dan penilaian pemimpin N menit kemudian (siapa yang sebenarnya lari).
// F/W/K/F4 tidak disentuh. Tidak pernah live (gmgnTrade.varianChain tidak memuat "T").
// ============================================================================

export const KODE_VARIAN_T = "T";
const EPOCH_TWITTER = 1288834974657n;

// ---------------------------------------------------------------------------
// 1. PARSER PESAN REPOST
// ---------------------------------------------------------------------------
export interface KataKunci {
  cashtag: string[]; // $DOGE → "DOGE"
  kata: string[]; // nama diri / kata unik (kapital, ≥ 4 huruf, bukan stopword), frasa dua kata ikut
  emoji: string[];
  semua: string[]; // urutan prioritas pencocokan (cashtag → ALL CAPS → hashtag → frasa → kata)
}

export interface TweetTerurai {
  penulis: string | null; // handle huruf kecil
  penulisDikenal: boolean; // ada di config tweet.akun
  sumber: "x" | "truthsocial" | null;
  tweetId: string | null;
  url: string | null;
  waktuTweet: number | null; // ms, dari ID snowflake
  latensiMs: number | null; // pada − waktuTweet
  teks: string; // isi tweet bersih
  kata: KataKunci;
}

const RE_URL_X = /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx|fixvx)\.com\/(\w{1,15})\/status(?:es)?\/(\d{15,20})/i;
const RE_URL_TRUTH = /(?:https?:\/\/)?(?:www\.)?truthsocial\.com\/@(\w{1,30})\/(?:posts\/)?(\d{12,20})/i;
const RE_URL_SEMUA = /https?:\/\/\S+|\b(?:x|twitter|truthsocial)\.com\/\S+|\bt\.co\/\S+/g;
// Bendera `u` WAJIB: tanpa itu kelas emoji berisi separuh surrogate (\uD83D) dan mencocokkan hampir semua emoji lain (🐸 di isi tweet ikut terbuang).
const RE_HEADER = /\b(tweeted|tweets?|posted|posts?|retweeted|reposted|replied|replying|quoted|new (?:tweet|post)|truth social|on x\b|via @|from @|source)\b|[🐦🔔📢📣🔗🆕]|𝕏/iu;
const RE_FOOTER = /^(?:—|–|-{2,}|source|via|join|follow|subscribe|t\.me\/|@\w+$)/i;

/** Nama tokoh → handle (dipakai hanya pada baris kepala pesan bila tidak ada URL/@handle). */
const NAMA_KE_HANDLE: Array<[RegExp, string]> = [
  [/\belon\s*musk\b|\belon\b/i, "elonmusk"],
  [/\bdonald\s*(?:j\.?\s*)?trump\b|\btrump\b|\bpotus\b/i, "realdonaldtrump"],
  [/\bchangpeng\s*zhao\b|\bcz\b/i, "cz_binance"],
  [/\bhe\s*yi\b|\byi\s*he\b|\bheyi\b/i, "heyibinance"],
];

/** ID snowflake X/Twitter → waktu buat (ms UTC). Null bila bukan snowflake yang masuk akal (2011–2096). */
export function waktuDariSnowflake(id: string): number | null {
  if (!/^\d{15,20}$/.test(id)) return null;
  const ms = Number((BigInt(id) >> 22n) + EPOCH_TWITTER);
  return ms > 1.3e12 && ms < 4e12 ? ms : null;
}

/** ID Truth Social (Mastodon: ms << 16). Perkiraan; belum diverifikasi terhadap data nyata. */
export function waktuDariIdTruth(id: string): number | null {
  if (!/^\d{12,20}$/.test(id)) return null;
  const ms = Number(BigInt(id) >> 16n);
  return ms > 1.3e12 && ms < 4e12 ? ms : null;
}

function setAkun(akun?: string[]): Set<string> {
  return new Set((akun ?? getConfig().tweet.akun).map((a) => a.replace(/^@/, "").toLowerCase()));
}

/** Urai satu pesan channel repost: penulis, ID/URL tweet, waktu tweet, teks bersih, kata kunci. */
export function parsePesanTweet(teksMentah: string, pada: number, akun?: string[]): TweetTerurai {
  const dikenal = setAkun(akun);
  const teksAsli = teksMentah.replace(/\r/g, "");
  let penulis: string | null = null;
  let sumber: TweetTerurai["sumber"] = null;
  let tweetId: string | null = null;
  let url: string | null = null;
  let waktuTweet: number | null = null;

  const mX = teksAsli.match(RE_URL_X);
  const mT = teksAsli.match(RE_URL_TRUTH);
  if (mX) {
    penulis = mX[1]!.toLowerCase();
    tweetId = mX[2]!;
    url = mX[0];
    sumber = "x";
    waktuTweet = waktuDariSnowflake(tweetId);
  } else if (mT) {
    penulis = mT[1]!.toLowerCase();
    tweetId = mT[2]!;
    url = mT[0];
    sumber = "truthsocial";
    waktuTweet = waktuDariIdTruth(tweetId);
  }
  const baris = teksAsli.split("\n").map((b) => b.trim());
  const kepala = baris.slice(0, 3).join(" ");
  if (!penulis) {
    // @handle yang dikenal — utamakan di kepala pesan
    const cari = (s: string): string | null => {
      for (const m of s.matchAll(/@(\w{1,15})/g)) {
        const h = m[1]!.toLowerCase();
        if (dikenal.has(h)) return h;
      }
      return null;
    };
    penulis = cari(kepala) ?? cari(teksAsli);
  }
  if (!penulis) {
    for (const [re, h] of NAMA_KE_HANDLE) {
      if (re.test(kepala)) { penulis = h; break; }
    }
  }
  // ID tweet tanpa URL (beberapa channel menulis "ID: 1234…")
  if (!tweetId) {
    const mId = teksAsli.match(/\b(?:id|tweet id)\s*[:#]?\s*(\d{15,20})\b/i);
    if (mId) { tweetId = mId[1]!; waktuTweet = waktuDariSnowflake(tweetId); sumber = sumber ?? "x"; }
  }

  // Teks bersih: buang URL, baris kepala/kaki channel, baris yang hanya nama/handle
  const isi: string[] = [];
  baris.forEach((b, i) => {
    const tanpaUrl = b.replace(RE_URL_SEMUA, "").trim();
    if (!tanpaUrl) return;
    if (/^(?:replying to|in reply to)\b/i.test(tanpaUrl)) return;
    if (RE_FOOTER.test(tanpaUrl)) return;
    if (i < 3 && tanpaUrl.length <= 90 && (RE_HEADER.test(tanpaUrl) || (penulis && new RegExp(`@?${penulis}\\b`, "i").test(tanpaUrl) && tanpaUrl.length <= 60))) return;
    if (i < 2 && tanpaUrl.length <= 40 && NAMA_KE_HANDLE.some(([re]) => re.test(tanpaUrl)) && /^[\w\s.@()|:\-–—]+$/.test(tanpaUrl) && tanpaUrl.split(/\s+/).length <= 5) return;
    isi.push(tanpaUrl);
  });
  let teks = isi.join("\n").replace(/[ \t]{2,}/g, " ").trim();
  if (!teks) teks = teksAsli.replace(RE_URL_SEMUA, "").replace(/\s+/g, " ").trim();

  return {
    penulis,
    penulisDikenal: penulis !== null && dikenal.has(penulis),
    sumber,
    tweetId,
    url,
    waktuTweet,
    latensiMs: waktuTweet !== null ? pada - waktuTweet : null,
    teks,
    kata: ekstrakKataKunci(teks),
  };
}

// ---------------------------------------------------------------------------
// 2. EKSTRAKSI KATA KUNCI
// ---------------------------------------------------------------------------
const STOPWORD = new Set(
  (
    "the and for but not you all any can our out its his her him she who one two get got let say see now way day man men too use why age off yet " +
    "this that these those with from have has had will would could should just when what where which who whom whose why how they them their there here about " +
    "very thank thanks today tonight tomorrow yesterday morning night week month year years time times great good best better much many more most some such " +
    "than then also only even ever never always still again back over under after before into onto upon your yours ours mine ourselves yourself himself herself " +
    "itself themselves been being were was are does doing done did make makes made take takes took come comes came goes going gone want wants wanted need needs " +
    "know knows knew think thinks thought look looks looked like likes liked love loves loved people world country nation right left true truth real really " +
    "please welcome congratulations happy proud amazing incredible huge massive big small little long short soon fast quick hard easy free live life work " +
    "working works done every each other another both either neither none some thing things something nothing everything anything must might maybe okay " +
    "yes well wow lol haha yeah sure indeed exactly absolutely totally literally actually honestly obviously definitely probably " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december " +
    "tweet tweets tweeted post posts posted retweet reply replying quote source breaking news alert update follow join channel telegram twitter truth social " +
    "elon musk donald trump president binance bnb tesla spacex xai grok starlink potus america american americans united states usa maga ceo founder " +
    "coin coins token tokens crypto cryptocurrency bitcoin ethereum solana blockchain chain market markets price prices million billion trillion percent " +
    "stock stocks company companies government official officially announce announced announcement statement interview report reports says said saying " +
    "first second third last next new old high low strong weak win wins won lost loss deal deals trade trades tariff tariffs border borders war peace"
  ).split(/\s+/),
);

const EMOJI_HIAS = new Set(["🐦", "📢", "📣", "🔗", "🔔", "🆕", "✅", "➡️", "▶️", "🔽", "🔼", "⬆️", "⬇️", "❗", "‼️", "⚠️"]);
/** Emoji → kata yang sering dipakai nama token (bahan mode b, bobot lemah). */
export const EMOJI_KE_KATA: Record<string, string[]> = {
  "🐕": ["DOG", "DOGE"], "🐶": ["DOG", "DOGE"], "🐸": ["FROG", "PEPE"], "🚀": ["ROCKET", "MOON"], "🌕": ["MOON"], "🌙": ["MOON"],
  "🔥": ["FIRE"], "💎": ["DIAMOND"], "🇺🇸": ["USA", "AMERICA"], "🦅": ["EAGLE"], "🐂": ["BULL"], "🐻": ["BEAR"], "🐱": ["CAT"], "🐈": ["CAT"],
  "🐧": ["PENGUIN"], "🦆": ["DUCK"], "🐒": ["MONKEY", "APE"], "🦍": ["APE", "GORILLA"], "🐷": ["PIG"], "🐔": ["CHICKEN"], "🍆": ["EGGPLANT"],
  "🍌": ["BANANA"], "🥜": ["PEANUT", "PNUT"], "🧠": ["BRAIN"], "👑": ["KING"], "🤖": ["ROBOT", "BOT"], "🛸": ["UFO", "ALIEN"], "👽": ["ALIEN"],
  "🔫": ["GUN"], "💊": ["PILL"], "🧢": ["CAP"], "🦖": ["DINO"], "🐉": ["DRAGON"], "🦁": ["LION"], "🐺": ["WOLF"], "🦊": ["FOX"], "🐢": ["TURTLE"],
  "🍑": ["PEACH"], "🥕": ["CARROT"], "⚡": ["LIGHTNING", "BOLT"], "🌭": ["HOTDOG"], "🍕": ["PIZZA"], "🍔": ["BURGER"], "☕": ["COFFEE"], "🥦": ["BROCCOLI"],
};

function unik<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}

function bersihKata(raw: string): string {
  return raw.replace(/^[^A-Za-z]+|[^A-Za-z0-9]+$/g, "").replace(/['’]s$/i, "");
}

/** Cashtag $XXX, kata unik/nama diri (kapital, ≥ 4 huruf, bukan stopword), hashtag, frasa kapital, emoji. */
export function ekstrakKataKunci(teks: string): KataKunci {
  const cashtag = unik((teks.match(/\$[A-Za-z][A-Za-z0-9]{1,14}\b/g) ?? []).map((m) => m.slice(1).toUpperCase()));
  const hashtag = unik((teks.match(/#[A-Za-z][A-Za-z0-9_]{2,30}/g) ?? []).map((m) => m.slice(1)))
    .filter((h) => !STOPWORD.has(h.toLowerCase()));
  const emoji = unik([...teks.matchAll(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu)].map((m) => m[0]))
    .filter((e) => !EMOJI_HIAS.has(e));

  const allCaps: string[] = [];
  const kapital: string[] = [];
  const awalKalimat: string[] = [];
  const frasa: string[] = [];
  const badan = teks.replace(RE_URL_SEMUA, " ").replace(/[$#]\w+/g, " ");
  for (const kalimat of badan.split(/(?<=[.!?…])\s+|\n+/)) {
    const words = kalimat.trim().split(/\s+/).filter(Boolean);
    // Kalimat yang seluruhnya huruf besar ("THE GOLDEN AGE OF AMERICA IS HERE") = berteriak, bukan menamai:
    // kata-katanya diturunkan ke peringkat kapital biasa (ALL CAPS di kalimat campuran tetap kuat: "DOGE will …")
    const alfabet = words.map(bersihKata).filter((w) => /[A-Za-z]{3,}/.test(w));
    const teriak = alfabet.length >= 3 && alfabet.every((w) => w === w.toUpperCase());
    let runKapital: string[] = [];
    const tutupRun = () => {
      if (runKapital.length >= 2 && runKapital.length <= 3) frasa.push(runKapital.join(" "));
      runKapital = [];
    };
    words.forEach((raw, i) => {
      const w = bersihKata(raw);
      const rendah = w.toLowerCase();
      const isAllCaps = !teriak && /^[A-Z][A-Z0-9]{2,}$/.test(w) && /[A-Z]{3,}/.test(w);
      const isKapital = /^[A-Z][a-z][A-Za-z0-9]{2,}$/.test(w) || /^[A-Z][a-zA-Z0-9]{3,}$/.test(w);
      if (w.length < 4 && !(isAllCaps && w.length >= 3)) { tutupRun(); return; }
      if (STOPWORD.has(rendah)) { tutupRun(); return; }
      if (isAllCaps) { allCaps.push(w); runKapital.push(w); return; }
      if (isKapital) {
        if (i === 0) awalKalimat.push(w); else kapital.push(w);
        runKapital.push(w);
        return;
      }
      tutupRun();
    });
    tutupRun();
  }
  const kata = unik([...allCaps, ...kapital, ...frasa, ...awalKalimat]);
  const semua = unik([...cashtag, ...allCaps, ...hashtag, ...frasa, ...kapital, ...awalKalimat]).slice(0, 8);
  return { cashtag, kata, emoji, semua };
}

// ---------------------------------------------------------------------------
// 3. PENCOCOKAN ON-CHAIN (fungsi murni terhadap handle DB — bisa diuji dengan DB readonly / in-memory)
// ---------------------------------------------------------------------------
export interface KandidatToken {
  tokenId: number | null;
  chain: Chain;
  address: string;
  symbol: string | null;
  name: string | null;
  liqUsd: number;
  holders: number | null;
  holderPerMenit: number | null;
  pairCreatedAt: number | null;
  firstSeenAt: number | null;
  hargaSaat: number | null;
  cocok: string; // kata kunci yang cocok
  prioritasKata: number; // 0 = cashtag (paling kuat)
  skor: number;
  alasanTolak: string | null;
}

interface BarisTokenRingkas {
  id: number; chain: string; address: string; symbol: string | null; name: string | null; first_seen_at: number;
  pair_created_at: number | null; price_usd: number | null; liquidity_usd: number | null; holder_count: number | null;
  gmgn_json: string | null; security_json: string | null;
}

const KOLOM_RINGKAS = "id, chain, address, symbol, name, first_seen_at, pair_created_at, price_usd, liquidity_usd, holder_count, gmgn_json, security_json";
const norm = (s: string | null | undefined): string => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Keamanan dari gmgn_json (feed rank / OpenAPI) dan security_json; nilai ≤ 1 dianggap pecahan → persen. */
export function bacaKeamanan(t: { gmgn_json: string | null; security_json: string | null }): { honeypot: boolean | null; pajakPct: number | null; bundlePct: number | null } {
  const pct = (v: unknown): number | null => { const n = Number(v); if (v === null || v === undefined || !Number.isFinite(n)) return null; return n <= 1 ? n * 100 : n; };
  let g: Record<string, unknown> = {};
  let s: Record<string, unknown> = {};
  try { g = t.gmgn_json ? (JSON.parse(t.gmgn_json) as Record<string, unknown>) : {}; } catch { g = {}; }
  try { s = t.security_json ? (JSON.parse(t.security_json) as Record<string, unknown>) : {}; } catch { s = {}; }
  const hp = s.isHoneypot === true || g.isHoneypot === 1 || g.isHoneypot === true ? true
    : s.isHoneypot === false || g.isHoneypot === 0 || g.isHoneypot === false ? false : null;
  const pajakS = Math.max(Number(s.buyTaxPct ?? -1), Number(s.sellTaxPct ?? -1));
  const pajakG = Math.max(pct(g.buyTax) ?? -1, pct(g.sellTax) ?? -1);
  const pajak = Math.max(pajakS, pajakG);
  return { honeypot: hp, pajakPct: pajak >= 0 ? pajak : null, bundlePct: pct(g.bundlerRate) };
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

function keKandidat(r: BarisTokenRingkas, cocok: string, prioritasKata: number, sampai: number, db: Database.Database): KandidatToken {
  const lahir = r.pair_created_at ?? r.first_seen_at;
  const umurMenit = Math.max(1, (sampai - lahir) / 60_000);
  // Laju holder: dari dua snapshot terakhir bila ada, kalau tidak holder_count / umur
  let hpm: number | null = null;
  try {
    const snap = db.prepare("SELECT ts, holder_count FROM token_snapshots WHERE token_id = ? AND holder_count IS NOT NULL AND ts >= ? ORDER BY ts DESC LIMIT 2").all(r.id, sampai - 30 * 60_000) as Array<{ ts: number; holder_count: number }>;
    if (snap.length === 2 && snap[0]!.ts > snap[1]!.ts) hpm = (snap[0]!.holder_count - snap[1]!.holder_count) / ((snap[0]!.ts - snap[1]!.ts) / 60_000);
  } catch { hpm = null; }
  if (hpm === null && r.holder_count !== null) hpm = r.holder_count / umurMenit;
  return {
    tokenId: r.id, chain: r.chain as Chain, address: r.address, symbol: r.symbol, name: r.name,
    liqUsd: r.liquidity_usd ?? 0, holders: r.holder_count, holderPerMenit: hpm, pairCreatedAt: r.pair_created_at,
    firstSeenAt: r.first_seen_at, hargaSaat: r.price_usd, cocok, prioritasKata, skor: 0, alasanTolak: null,
  };
}

/**
 * Mode (a): cashtag / nama → token yang SUDAH ADA di tabel tokens, lahir sebelum tweet, per chain pilih liq
 * terbesar. Kandidat diurutkan: prioritas kata kunci (cashtag dulu) lalu likuiditas.
 */
export function cariTokenLama(db: Database.Database, kata: KataKunci, waktuTweet: number, chains: Chain[], liqMinUsd: number): KandidatToken[] {
  if (chains.length === 0) return [];
  const hasil = new Map<string, KandidatToken>();
  const stmt = db.prepare(
    `SELECT ${KOLOM_RINGKAS} FROM tokens WHERE chain IN (${placeholders(chains.length)})
       AND (upper(symbol) = ? OR upper(replace(replace(name, ' ', ''), '-', '')) = ?)
       AND COALESCE(pair_created_at, first_seen_at) < ? AND COALESCE(liquidity_usd, 0) >= ?
     ORDER BY liquidity_usd DESC LIMIT 12`,
  );
  kata.semua.forEach((kw, prio) => {
    const k = norm(kw);
    if (k.length < 2) return;
    const rows = stmt.all(...chains, k, k, waktuTweet, liqMinUsd) as BarisTokenRingkas[];
    for (const r of rows) {
      const kunci = `${r.chain}:${r.address.toLowerCase()}`;
      if (hasil.has(kunci)) continue;
      const kandidat = keKandidat(r, kw, prio, waktuTweet, db);
      const aman = bacaKeamanan(r);
      if (aman.honeypot === true) kandidat.alasanTolak = "honeypot";
      kandidat.skor = Math.log10(1 + kandidat.liqUsd) - prio * 0.5;
      hasil.set(kunci, kandidat);
    }
  });
  return [...hasil.values()].sort((a, b) => a.prioritasKata - b.prioritasKata || b.liqUsd - a.liqUsd);
}

/**
 * Mode (b): token BARU (lahir ≥ waktu tweet − 2 mnt, ≤ sampai) yang nama/simbolnya memuat kata kunci → cluster.
 * Skor pemimpin = 0,5·liq/liqMaks + 0,3·lajuHolder/lajuMaks + 0,2·(lahir paling awal); saringan keras: honeypot,
 * pajak > pajakMaksPct, bundle > bundleMaksPct, liq < liqMinUsd (ditandai alasanTolak, tetap dicatat).
 */
export function cariTokenBaru(
  db: Database.Database, kata: KataKunci, waktuTweet: number, chains: Chain[], sampai: number,
  saring: { liqMinUsd: number; pajakMaksPct: number; bundleMaksPct: number },
): KandidatToken[] {
  if (chains.length === 0) return [];
  const hasil = new Map<string, KandidatToken>();
  const stmt = db.prepare(
    `SELECT ${KOLOM_RINGKAS} FROM tokens WHERE chain IN (${placeholders(chains.length)})
       AND COALESCE(pair_created_at, first_seen_at) BETWEEN ? AND ?
       AND (upper(name) LIKE ? OR upper(symbol) LIKE ?)
     ORDER BY liquidity_usd DESC LIMIT 20`,
  );
  const daftar: Array<{ kw: string; prio: number; pola: string }> = [];
  kata.semua.forEach((kw, prio) => {
    const k = norm(kw);
    if (k.length >= 4 || (kata.cashtag.includes(kw) && k.length >= 2)) daftar.push({ kw, prio, pola: `%${k}%` });
  });
  for (const e of kata.emoji) for (const w of EMOJI_KE_KATA[e] ?? []) daftar.push({ kw: `${e}${w}`, prio: 20, pola: `%${w}%` });
  for (const { kw, prio, pola } of daftar) {
    const rows = stmt.all(...chains, waktuTweet - 2 * 60_000, sampai, pola, pola) as BarisTokenRingkas[];
    for (const r of rows) {
      const kunci = `${r.chain}:${r.address.toLowerCase()}`;
      if (hasil.has(kunci)) continue;
      hasil.set(kunci, keKandidat(r, kw, prio, sampai, db));
    }
  }
  const semua = [...hasil.values()];
  for (const k of semua) {
    const r = db.prepare("SELECT gmgn_json, security_json FROM tokens WHERE id = ?").get(k.tokenId) as { gmgn_json: string | null; security_json: string | null } | undefined;
    const aman = bacaKeamanan(r ?? { gmgn_json: null, security_json: null });
    if (aman.honeypot === true) k.alasanTolak = "honeypot";
    else if (aman.pajakPct !== null && aman.pajakPct > saring.pajakMaksPct) k.alasanTolak = `pajak ${aman.pajakPct.toFixed(0)}% > ${saring.pajakMaksPct}%`;
    else if (aman.bundlePct !== null && aman.bundlePct > saring.bundleMaksPct) k.alasanTolak = `bundle ${aman.bundlePct.toFixed(0)}% > ${saring.bundleMaksPct}%`;
    else if (k.liqUsd < saring.liqMinUsd) k.alasanTolak = `likuiditas $${Math.round(k.liqUsd)} < $${saring.liqMinUsd}`;
  }
  const liqMaks = Math.max(1, ...semua.map((k) => k.liqUsd));
  const hpmMaks = Math.max(1e-9, ...semua.map((k) => k.holderPerMenit ?? 0));
  const lahirAwal = Math.min(...semua.map((k) => k.pairCreatedAt ?? k.firstSeenAt ?? sampai));
  for (const k of semua) {
    const lahir = k.pairCreatedAt ?? k.firstSeenAt ?? sampai;
    const awal = 1 - Math.min(1, (lahir - lahirAwal) / (15 * 60_000));
    k.skor = 0.5 * (k.liqUsd / liqMaks) + 0.3 * ((k.holderPerMenit ?? 0) / hpmMaks) + 0.2 * awal - (k.prioritasKata >= 20 ? 0.15 : 0);
    if (k.alasanTolak) k.skor -= 1;
  }
  return semua.sort((a, b) => b.skor - a.skor);
}

/** Pemimpin per chain (kandidat tanpa alasanTolak dengan skor tertinggi). */
export function pilihPemimpinPerChain(kandidat: KandidatToken[], chains: Chain[]): Map<Chain, KandidatToken> {
  const out = new Map<Chain, KandidatToken>();
  for (const c of chains) {
    const k = kandidat.filter((x) => x.chain === c && !x.alasanTolak).sort((a, b) => a.prioritasKata - b.prioritasKata || b.skor - a.skor)[0];
    if (k) out.set(c, k);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 4. ALUR BOT: catat pesan → mode a → (PANTAU mode b) → entry paper T → penilaian pemimpin
// ---------------------------------------------------------------------------
interface TweetRow {
  id: number; pada: number; chat: string | null; msg_id: number | null; penulis: string | null; tweet_id: string | null;
  waktu_tweet: number | null; latensi_ms: number | null; teks: string | null; kata_kunci_json: string | null; chains: string | null;
  mode: string | null; n_kandidat: number; token_id: number | null; position_id: number | null; status: string; alasan: string | null; nilai_pada: number | null;
}

function chainsUntuk(penulis: string): Chain[] {
  const cfg = getConfig();
  const t = cfg.tweet;
  const cocok = Object.entries(t.chainPrioritas).find(([h]) => h.toLowerCase() === penulis)?.[1] ?? "bsc";
  const semua = unik([cocok, ...t.chainTambahan]).filter((c): c is Chain => c in cfg.chains && (cfg.chains as Record<string, boolean>)[c] === true);
  return semua;
}

/** Pencarian DexScreener (HTTP, bukan RPC; cache 60 dtk) untuk ≤ 2 kata kunci utama → tokens (upsert). */
async function cariDexScreener(kata: KataKunci, chains: Chain[], maksKata = 2): Promise<number> {
  if (!getConfig().tweet.cariDexScreener) return 0;
  let n = 0;
  for (const kw of kata.semua.slice(0, maksKata)) {
    try {
      const pairs = await searchPairs(kw);
      const per = new Map<string, DiscoveredToken>();
      for (const p of pairs) {
        if (!chains.includes(p.chain)) continue;
        const kunci = `${p.chain}:${p.address.toLowerCase()}`;
        const lama = per.get(kunci);
        if (!lama || (p.liquidityUsd ?? 0) > (lama.liquidityUsd ?? 0)) per.set(kunci, p);
      }
      for (const p of per.values()) { upsertToken({ ...p, source: "dexscreener:tweet" }); n++; }
    } catch (err) {
      logger.debug({ err: String(err) }, `tweet: pencarian DexScreener "${kw}" gagal`);
    }
  }
  return n;
}

function simpanKandidat(pemicuId: number, mode: "a" | "b", kandidat: KandidatToken[]): void {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO tweet_kandidat (pemicu_id, pada, token_id, chain, address, symbol, name, mode, cocok, skor, liq_usd, holders, holder_per_menit, pair_created_at, alasan_tolak, harga_saat)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(pemicu_id, chain, address) DO UPDATE SET skor = excluded.skor, liq_usd = excluded.liq_usd, holders = excluded.holders,
       holder_per_menit = excluded.holder_per_menit, alasan_tolak = excluded.alasan_tolak, harga_saat = COALESCE(harga_saat, excluded.harga_saat)`,
  );
  const now = Date.now();
  for (const k of kandidat) stmt.run(pemicuId, now, k.tokenId, k.chain, k.address, k.symbol, k.name, mode, k.cocok, k.skor, k.liqUsd, k.holders, k.holderPerMenit, k.pairCreatedAt, k.alasanTolak, k.hargaSaat);
}

function chainSudahMasuk(pemicuId: number): Set<Chain> {
  const rows = getDb().prepare("SELECT chain FROM tweet_kandidat WHERE pemicu_id = ? AND dipilih = 1").all(pemicuId) as Array<{ chain: string }>;
  return new Set(rows.map((r) => r.chain as Chain));
}

function ringkasKandidat(k: KandidatToken): string {
  return `$${(k.symbol ?? "?").replace(/^\$/, "")} (${k.chain}, liq $${Math.round(k.liqUsd / 1000)}k, holder ${k.holders ?? "?"}${k.alasanTolak ? `, ✗ ${k.alasanTolak}` : ""})`;
}

/** Entry paper varian T pada pemimpin satu chain. Exit persis F4. */
async function masukVarianT(tw: TweetRow, k: KandidatToken, mode: "a" | "b"): Promise<boolean> {
  const cfg = getConfig();
  if (!cfg.tweet.aktif || !cfg.uji.aktif || k.tokenId === null) return false;
  const token = getTokenById(k.tokenId);
  if (!token || (token.price_usd ?? 0) <= 0) return false;
  const bukaT = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_VARIAN_T).length;
  if (bukaT >= cfg.tweet.maksPosisi) { logger.info(`T: $${token.symbol ?? "?"} dilewati — ${bukaT} posisi T terbuka (maks ${cfg.tweet.maksPosisi})`); return false; }
  const kunci = `uji_${KODE_VARIAN_T}_${token.id}`;
  if (kvGet(kunci) !== null) return false; // token ini sudah pernah dicoba T (bukaPosisiUji melepas kunci bila gagal)
  kvSet(kunci, String(Date.now()));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const sumber = `tweet @${tw.penulis ?? "?"} ${tw.waktu_tweet ? formatJakarta(tw.waktu_tweet) : ""} mode ${mode} cocok "${k.cocok}"`;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_T", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: slStandarPct(), slStrukturalPrice: null,
    tps: tpsStandar(k.chain),
    trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
    catatan: [`Uji varian T (pemicu tweet, exit = F4): ${sumber}. TP +43%/40%, +130%/50% sisa, trailing 35% dari puncak; SL -35%; time stop 240 mnt.`],
  };
  const pos = await bukaPosisiUji(token, plan, KODE_VARIAN_T);
  if (!pos) return false;
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_VARIAN_T, timeStopMenit: 240, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
  const latensiEntry = tw.waktu_tweet ? pos.opened_at - tw.waktu_tweet : null;
  const db = getDb();
  db.prepare("UPDATE tweet_kandidat SET dipilih = 1, position_id = ?, harga_saat = COALESCE(?, harga_saat) WHERE pemicu_id = ? AND chain = ? AND lower(address) = lower(?)")
    .run(pos.id, pos.avg_entry_price, tw.id, k.chain, k.address);
  db.prepare("UPDATE tweet_pemicu SET status = 'MASUK', mode = COALESCE(mode, ?), token_id = COALESCE(token_id, ?), position_id = COALESCE(position_id, ?), latensi_entry_ms = COALESCE(latensi_entry_ms, ?) WHERE id = ?")
    .run(mode, token.id, pos.id, latensiEntry, tw.id);
  notify(
    `🐦 Varian T (paper) $${token.symbol ?? "?"} (${k.chain}) #${pos.id} $${modal} — tweet @${tw.penulis} mode ${mode === "a" ? "a (token lama)" : "b (token baru)"}, cocok "${k.cocok}".\n` +
      `Latensi channel ${tw.latensi_ms !== null ? (tw.latensi_ms / 1000).toFixed(0) + " dtk" : "?"}, tweet→entry ${latensiEntry !== null ? (latensiEntry / 1000).toFixed(0) + " dtk" : "?"}. Exit = F4 (TP +43%/40%, +130%/50%, trailing 35%, SL -35%, time stop 4 jam).`,
  );
  return true;
}

/** Dipanggil sesiPengguna.ts untuk tiap pesan dari chat di config tweet.chats. Selalu mencatat (ukur latensi). */
export async function prosesPesanTweet(p: { pada: number; chat: string; msgId: number; teks: string }): Promise<void> {
  const cfg = getConfig();
  const t = parsePesanTweet(p.teks, p.pada);
  const db = getDb();
  const chains = t.penulis ? chainsUntuk(t.penulis) : [];
  const info = db.prepare(
    `INSERT OR IGNORE INTO tweet_pemicu (pada, chat, msg_id, penulis, sumber, tweet_id, url, waktu_tweet, latensi_ms, teks, teks_mentah, kata_kunci_json, chains, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BARU')`,
  ).run(p.pada, p.chat, p.msgId, t.penulis, t.sumber, t.tweetId, t.url, t.waktuTweet, t.latensiMs, t.teks.slice(0, 2000), p.teks.slice(0, 4000), JSON.stringify(t.kata), chains.join(","));
  if (info.changes === 0) return;
  const id = Number(info.lastInsertRowid);
  const lewat = (alasan: string): void => { db.prepare("UPDATE tweet_pemicu SET status = 'LEWAT', alasan = ? WHERE id = ?").run(alasan, id); };
  if (!t.penulis || !t.penulisDikenal) { lewat(`penulis ${t.penulis ?? "tidak terbaca"} di luar daftar tweet.akun`); return; }
  if (t.waktuTweet === null) { lewat("ID tweet tidak terbaca — waktu tweet tidak diketahui"); return; }
  if (chains.length === 0) { lewat("tidak ada chain aktif untuk penulis ini"); return; }
  if (t.kata.semua.length === 0 && t.kata.emoji.length === 0) { lewat("tidak ada kata kunci"); return; }
  const latensi = t.latensiMs !== null ? `${(t.latensiMs / 1000).toFixed(0)} dtk` : "?";
  logger.info(`tweet @${t.penulis} via ${p.chat} (latensi ${latensi}): kata kunci ${t.kata.semua.join(", ") || "-"} ${t.kata.emoji.join("")} → chain ${chains.join("/")}`);
  if (t.latensiMs !== null && t.latensiMs > 30 * 60_000) { lewat(`tweet sudah ${(t.latensiMs / 60_000).toFixed(0)} mnt saat diterima — basi`); return; }

  const tw = db.prepare("SELECT * FROM tweet_pemicu WHERE id = ?").get(id) as TweetRow;
  // Mode (a): token yang sudah ada. Pencarian DexScreener dulu agar tabel tokens punya pair terbesarnya.
  await cariDexScreener(t.kata, chains);
  const lama = cariTokenLama(db, t.kata, t.waktuTweet, chains, cfg.tweet.liqMinUsd);
  let nMasuk = 0;
  if (lama.length > 0) {
    simpanKandidat(id, "a", lama);
    db.prepare("UPDATE tweet_pemicu SET mode = 'a', n_kandidat = ? WHERE id = ?").run(lama.length, id);
    const pemimpin = pilihPemimpinPerChain(lama, chains);
    for (const [, k] of pemimpin) if (await masukVarianT(tw, k, "a")) nMasuk++;
  }
  const sisaChain = chains.filter((c) => !chainSudahMasuk(id).has(c));
  const ringkas = lama.slice(0, 4).map(ringkasKandidat).join(", ");
  if (sisaChain.length > 0) {
    // Mode (b): pantau token baru 0–N mnt sesudah tweet (tick tweetTick)
    db.prepare("UPDATE tweet_pemicu SET status = 'PANTAU', alasan = ? WHERE id = ?").run(lama.length > 0 ? `mode a ${nMasuk} entry; pantau token baru di ${sisaChain.join("/")}` : `tidak ada token lama cocok; pantau token baru ${cfg.tweet.jendelaBaruMenit} mnt`, id);
  }
  // Saat tweet.aktif=false hanya merekam & mengukur latensi — jangan banjiri chat utama (Elon puluhan tweet/hari).
  if (!cfg.tweet.aktif) return;
  notify(
    `🐦 Tweet @${t.penulis} (${p.chat}, latensi channel ${latensi}): "${t.teks.slice(0, 140).replace(/\s+/g, " ")}"\n` +
      `Kata kunci: ${t.kata.semua.join(", ") || "-"} ${t.kata.emoji.join("")} · chain ${chains.join("/")}\n` +
      (lama.length > 0 ? `Mode a: ${lama.length} kandidat — ${ringkas}${nMasuk > 0 ? ` → ${nMasuk} entry T` : cfg.tweet.aktif ? " → tidak ada entry" : " (tweet.aktif=false, hanya dicatat)"}` : "Mode a: tidak ada token lama yang cocok") +
      (sisaChain.length > 0 ? `\nMode b: memantau token baru ${cfg.tweet.jendelaBaruMenit} mnt di ${sisaChain.join("/")}.` : ""),
  );
}

/** Job tiap 30 dtk: jendela mode b untuk tweet berstatus PANTAU + penilaian pemimpin N menit sesudah tweet. */
export async function tweetTick(): Promise<void> {
  const cfg = getConfig();
  const db = getDb();
  const now = Date.now();
  const pantau = db.prepare("SELECT * FROM tweet_pemicu WHERE status = 'PANTAU'").all() as TweetRow[];
  for (const tw of pantau) {
    if (!tw.waktu_tweet || !tw.kata_kunci_json || !tw.penulis) { db.prepare("UPDATE tweet_pemicu SET status = 'LEWAT', alasan = 'data tidak lengkap' WHERE id = ?").run(tw.id); continue; }
    const kata = JSON.parse(tw.kata_kunci_json) as KataKunci;
    const chains = (tw.chains ?? "").split(",").filter((c): c is Chain => c.length > 0) as Chain[];
    const sudah = chainSudahMasuk(tw.id);
    const sisa = chains.filter((c) => !sudah.has(c));
    const habis = now > tw.waktu_tweet + cfg.tweet.jendelaBaruMenit * 60_000;
    if (sisa.length === 0 || habis) {
      const status = sudah.size > 0 ? "MASUK" : "LEWAT";
      db.prepare("UPDATE tweet_pemicu SET status = ?, alasan = ? WHERE id = ?").run(status, sudah.size > 0 ? `${sudah.size} entry` : `jendela ${cfg.tweet.jendelaBaruMenit} mnt habis tanpa pemimpin yang lolos`, tw.id);
      if (status === "LEWAT" && cfg.tweet.aktif) notify(`🐦 Tweet @${tw.penulis} ${formatJakarta(tw.waktu_tweet)}: jendela mode b habis — ${tw.n_kandidat} kandidat, tidak ada pemimpin yang lolos saringan.`);
      continue;
    }
    // Setiap tick: pencarian DexScreener kata kunci utama (cache 60 dtk) + tabel tokens (collectors penemuan)
    await cariDexScreener(kata, sisa, 2);
    const baru = cariTokenBaru(db, kata, tw.waktu_tweet, sisa, now, { liqMinUsd: cfg.tweet.liqMinUsd, pajakMaksPct: cfg.tweet.pajakMaksPct, bundleMaksPct: cfg.tweet.bundleMaksPct });
    if (baru.length > 0) {
      simpanKandidat(tw.id, "b", baru);
      const total = (db.prepare("SELECT count(*) n FROM tweet_kandidat WHERE pemicu_id = ?").get(tw.id) as { n: number }).n;
      db.prepare("UPDATE tweet_pemicu SET n_kandidat = ?, mode = COALESCE(mode, 'b') WHERE id = ?").run(total, tw.id);
    }
    if (now < tw.waktu_tweet + cfg.tweet.tungguMenitBaru * 60_000) continue; // beri waktu cluster terbentuk
    // holder_count sering null untuk token BSC yang hanya dikenal DexScreener → ganti syarat: likuiditas ≥ 3× batas
    const pemimpin = pilihPemimpinPerChain(baru.filter((k) => (k.holders === null ? k.liqUsd >= 3 * cfg.tweet.liqMinUsd : k.holders >= cfg.tweet.holderMinBaru)), sisa);
    for (const [, k] of pemimpin) {
      const ok = await masukVarianT(tw, k, "b");
      if (!ok && !cfg.tweet.aktif && kvGet(`tweet_pemimpin_${tw.id}_${k.chain}`) === null) {
        kvSet(`tweet_pemimpin_${tw.id}_${k.chain}`, String(now));
        db.prepare("UPDATE tweet_kandidat SET dipilih = 1 WHERE pemicu_id = ? AND chain = ? AND lower(address) = lower(?)").run(tw.id, k.chain, k.address);
        logger.info(`T (tidur): pemimpin mode b tweet #${tw.id} ${k.chain} = ${ringkasKandidat(k)} — tidak dibuka (tweet.aktif=false)`);
      }
    }
  }
  await nilaiPemimpinTick(now);
}

/** N menit sesudah tweet: harga tiap kandidat (DexScreener batch per chain) + puncak snapshot → siapa yang benar lari. */
async function nilaiPemimpinTick(now: number): Promise<void> {
  const cfg = getConfig();
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM tweet_pemicu WHERE nilai_pada IS NULL AND status IN ('MASUK', 'LEWAT') AND n_kandidat > 0 AND waktu_tweet IS NOT NULL AND waktu_tweet + ? <= ? LIMIT 3",
  ).all(cfg.tweet.nilaiSetelahMenit * 60_000, now) as TweetRow[];
  for (const tw of rows) {
    const kandidat = db.prepare("SELECT id, token_id, chain, address, symbol, harga_saat, dipilih, alasan_tolak FROM tweet_kandidat WHERE pemicu_id = ?").all(tw.id) as Array<{ id: number; token_id: number | null; chain: string; address: string; symbol: string | null; harga_saat: number | null; dipilih: number; alasan_tolak: string | null }>;
    const perChain = new Map<Chain, string[]>();
    for (const k of kandidat) perChain.set(k.chain as Chain, [...(perChain.get(k.chain as Chain) ?? []), k.address]);
    const hargaKini = new Map<string, number>();
    for (const [chain, alamat] of perChain) {
      try {
        for (const p of await fetchPairsForTokens(chain, alamat.slice(0, 30), 0)) if (p.priceUsd) hargaKini.set(`${chain}:${p.address.toLowerCase()}`, p.priceUsd);
      } catch (err) { logger.debug({ err: String(err) }, "tweet nilai: harga DexScreener gagal"); }
    }
    const hasil: Array<{ symbol: string | null; chain: string; dipilih: boolean; ditolak: string | null; kelipatan: number | null; puncak: number | null }> = [];
    for (const k of kandidat) {
      const kini = hargaKini.get(`${k.chain}:${k.address.toLowerCase()}`) ?? null;
      let puncak: number | null = null;
      if (k.token_id !== null && tw.waktu_tweet) {
        const s = db.prepare("SELECT max(price_usd) p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ?").get(k.token_id, tw.waktu_tweet, now) as { p: number | null };
        puncak = s.p;
      }
      if (kini !== null) puncak = Math.max(puncak ?? 0, kini);
      const kelipatan = k.harga_saat && k.harga_saat > 0 && puncak ? puncak / k.harga_saat : null;
      db.prepare("UPDATE tweet_kandidat SET harga_nilai = ?, puncak_nilai = ?, kelipatan_nilai = ?, dinilai_pada = ? WHERE id = ?").run(kini, puncak, kelipatan, now, k.id);
      hasil.push({ symbol: k.symbol, chain: k.chain, dipilih: k.dipilih === 1, ditolak: k.alasan_tolak, kelipatan, puncak });
    }
    const dinilai = hasil.filter((h) => h.kelipatan !== null);
    const terbaik = dinilai.sort((a, b) => (b.kelipatan ?? 0) - (a.kelipatan ?? 0))[0] ?? null;
    const dipilih = hasil.filter((h) => h.dipilih);
    const benar = terbaik && dipilih.length > 0 ? dipilih.some((d) => d.kelipatan !== null && d.kelipatan >= (terbaik.kelipatan ?? 0) * 0.8) : null;
    const nilai = { terbaik, dipilih, benar, nKandidat: kandidat.length, nDinilai: dinilai.length, menit: cfg.tweet.nilaiSetelahMenit };
    db.prepare("UPDATE tweet_pemicu SET nilai_pada = ?, nilai_json = ? WHERE id = ?").run(now, JSON.stringify(nilai), tw.id);
    const f = (x: number | null) => (x === null ? "?" : `${x.toFixed(2)}×`);
    logger.info(`tweet #${tw.id} @${tw.penulis} penilaian ${cfg.tweet.nilaiSetelahMenit} mnt: terbaik ${terbaik ? `$${terbaik.symbol} ${f(terbaik.kelipatan)}` : "-"}; dipilih ${dipilih.map((d) => `$${d.symbol} ${f(d.kelipatan)}`).join(", ") || "-"}; benar=${benar}`);
    if (cfg.tweet.aktif && (dipilih.length > 0 || dinilai.length > 0)) {
      notify(
        `🐦 Penilaian tweet @${tw.penulis} ${tw.waktu_tweet ? formatJakarta(tw.waktu_tweet) : ""} (${cfg.tweet.nilaiSetelahMenit} mnt): ${kandidat.length} kandidat.\n` +
          `Terbaik: ${terbaik ? `$${terbaik.symbol} (${terbaik.chain}) puncak ${f(terbaik.kelipatan)}` : "-"} · dipilih: ${dipilih.map((d) => `$${d.symbol} ${f(d.kelipatan)}`).join(", ") || "tidak ada"} → ${benar === null ? "tidak dinilai" : benar ? "pemimpin BENAR" : "pemimpin SALAH"}.`,
      );
    }
  }
}

/** Statistik latensi channel repost dari tweet_pemicu (untuk memilih channel tercepat). */
export function statistikLatensi(db: Database.Database, sejakMs = 0): Array<{ chat: string; n: number; medianDtk: number; p90Dtk: number; minDtk: number }> {
  const rows = db.prepare("SELECT chat, latensi_ms FROM tweet_pemicu WHERE latensi_ms IS NOT NULL AND pada >= ? ORDER BY chat").all(sejakMs) as Array<{ chat: string; latensi_ms: number }>;
  const per = new Map<string, number[]>();
  for (const r of rows) per.set(r.chat, [...(per.get(r.chat) ?? []), r.latensi_ms / 1000]);
  const q = (arr: number[], p: number) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
  return [...per.entries()].map(([chat, l]) => ({ chat, n: l.length, medianDtk: q(l, 0.5), p90Dtk: q(l, 0.9), minDtk: Math.min(...l) })).sort((a, b) => a.medianDtk - b.medianDtk);
}
