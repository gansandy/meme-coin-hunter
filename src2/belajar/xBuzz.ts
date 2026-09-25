// 𝕏 BUZZ (26 Sep 2026, perintah pemilik): "untuk CA conviction, cek CA/ticker di X: siapa yang tweet (bot? tukang promo
// 'up up up'? orang bagus?), berapa banyak, masih hangat (10 menit berpengaruh)". Contoh pemilik: follower 5 = sampah,
// follower 5k = luar biasa.
//
// Isi modul:
//   1. PENYEDIA pencarian X yang bisa dicolok (PenyediaCariX). Bawaan = "tidak" (tanpa akses). Adapter twitterapi.io
//      (GET /twitter/tweet/advanced_search, header X-API-Key) dan socialdata.tools (GET /twitter/search, Bearer) ditulis dari
//      dokumentasi publik mereka (dibaca 26 Sep 2026) — BELUM DIUJI dengan kunci nyata (kunci belum ada).
//   2. cariX(): gerbang config xCari + batas panggilan/hari (kv, per tanggal WIB) + cache 5 mnt per query. Kunci TIDAK pernah
//      dicetak/di-log: galat hanya membawa kode status HTTP.
//   3. nilaiBuzz(): FUNGSI MURNI — kelas per akun unik (BOT / PROMO / BAGUS / KECIL / BIASA), hitungan 10 vs 60 mnt (hangat),
//      CA yang paling banyak disebut akun BAGUS (untuk narasi), teks satu baris untuk kartu.
//   4. barisBuzzToken(): satu baris siap tempel untuk kartu. Tidak pernah melempar; tanpa akses → "𝕏 ❔ belum ada akses
//      pencarian X" (BUKAN "sepi" — sepi hanya bila ada akses dan memang 0 tweet).
// PERUBAHAN SPEK (26 Sep, pemilik): jalur UTAMA cek X = riset agen AI di browser (belajar/xRiset.ts, kartu 𝕏 RISET X menyusul);
// API di sini hanya OPSI config (bawaan "tidak"). nilaiBuzz tetap dipakai xRiset untuk menghitung ringkas dari tweet mentah agen.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { logger } from "../util/logger.js";

// ---------- tipe ----------------------------------------------------------------------------------------------
export interface PenulisX {
  username: string;
  id: string | null;
  followers: number | null;
  following: number | null;
  tweets: number | null;
  dibuat: number | null; // ms epoch akun dibuat
  verified?: boolean | null;
}
export interface TweetX { id: string; teks: string; waktu: number; penulis: PenulisX }

export interface PenyediaCariX {
  nama: string;
  /** Cari tweet (terbaru dulu) sejak `sejakMs`. Mengembalikan juga jumlah permintaan HTTP yang dipakai (untuk batas harian). */
  cari(query: string, sejakMs: number): Promise<TweetX[]>;
  /** permintaan HTTP yang dipakai panggilan cari() terakhir (adapter berhalaman bisa > 1) */
  panggilanTerakhir?: () => number;
}

export type StatusCari = "ok" | "tanpa_akses" | "batas" | "galat";
export interface HasilCari { status: StatusCari; tweets: TweetX[]; galat?: string }

// ---------- AMBANG (SEMUA di sini) ------------------------------------------------------------------------------
/** PILIHAN AWAL, DIKALIBRASI nanti dengan data nyata (belum ada akses X saat ditulis). Contoh pemilik: follower 5 = sampah,
 *  5k = luar biasa. Semua ambang kelas & hangat ada di objek ini — jangan menaruh angka ajaib di fungsi. */
export const AMBANG_BUZZ = {
  // BOT
  botUmurHariMaks: 30,            // akun lebih muda dari ini …
  botTweetPerHariMin: 150,        // … DAN rata-rata tweet/hari sejak dibuat ≥ ini → BOT
  botTeksSamaMinAkun: 3,          // teks (ternormalisasi) identik diposting ≥ N akun berbeda → semua akun itu BOT (raid salin-tempel)
  botTeksSamaMinDiriSendiri: 3,   // satu akun memposting teks identik ≥ N kali → BOT
  // PROMO
  promoSisaHurufMaks: 12,         // teks sesudah CA/$ticker/URL/@mention/kata shill/emoji dibuang tinggal ≤ N huruf → teks promo
  promoMinCaBerbeda: 3,           // akun menyebut ≥ N CA berbeda di hasil yang sama → PROMO (tukang sebar)
  // KECIL / sampah
  followerSampahMaks: 50,         // follower < ini → KECIL (pemilik: "follower 5 ya sampah")
  // BAGUS
  bagusFollowerMin: 5_000,        // pemilik: "follower 5k ya luar biasa"
  bagusUmurHariMin: 365,
  bagusRasioMin: 1,               // follower ÷ following ≥ ini (rasio wajar, bukan akun follow-for-follow)
  // HANGAT
  hangatMenit: 10,
  jendelaMenit: 60,
  hangatProporsiMin: 0.3,         // tweet 10 mnt ÷ tweet 60 mnt ≥ ini (merata = 0,17) …
  hangatMinTweet: 3,              // … DAN minimal sekian tweet dalam 10 mnt → 🔥
} as const;

/** Kata shill yang tidak dihitung sebagai "isi" tweet (huruf kecil). */
const KATA_SHILL = new Set([
  "up", "send", "sending", "sent", "gem", "gems", "lfg", "moon", "mooning", "pump", "pumping", "buy", "buying", "bought", "ape", "aped",
  "aping", "next", "x", "xx", "xxx", "100x", "1000x", "10x", "50x", "go", "lets", "let's", "letsgo", "ser", "gm", "wagmi", "bullish",
  "huge", "big", "early", "dont", "don't", "miss", "fade", "this", "it", "is", "the", "a", "ca", "chart", "cto", "run", "runner", "rocket",
  "easy", "free", "money", "now", "soon", "just", "launched", "live", "new", "sol", "solana", "bsc", "eth", "base", "hood", "robinhood",
]);

const RE_CA_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const RE_CA_EVM = /\b0x[a-fA-F0-9]{40}\b/g;

/** CA (Solana base58 32–44 / EVM 0x…40) yang disebut di teks — EVM dinormalkan huruf kecil. */
export function caDiTeks(teks: string): string[] {
  const out = new Set<string>();
  for (const m of teks.match(RE_CA_EVM) ?? []) out.add(m.toLowerCase());
  for (const m of teks.match(RE_CA_SOL) ?? []) if (/[0-9]/.test(m) || m.length >= 40) out.add(m); // kata biasa panjang tanpa angka jarang CA
  return [...out];
}

/** FUNGSI MURNI: teks ternormalisasi untuk deteksi salin-tempel (huruf kecil, tanpa URL/angka/spasi ganda). */
function normTeks(t: string): string {
  return t.toLowerCase().replace(/https?:\/\/\S+/g, "").replace(/@\w+/g, "@").replace(/\s+/g, " ").trim();
}

/** FUNGSI MURNI: tweet ini hanya promo (CA/$ticker + 'up/send/gem/100x/LFG', emoji) tanpa isi? */
export function teksPromo(teks: string): boolean {
  const sisa = teks
    .replace(/https?:\/\/\S+/g, " ")
    .replace(RE_CA_EVM, " ").replace(RE_CA_SOL, " ")
    .replace(/[$#@][\p{L}\p{N}_]+/gu, " ")
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter((w) => w && !KATA_SHILL.has(w) && !/^\d+x?$/.test(w))
    .join("");
  return sisa.replace(/[^\p{L}]/gu, "").length <= AMBANG_BUZZ.promoSisaHurufMaks;
}

export type KelasAkun = "BOT" | "PROMO" | "BAGUS" | "KECIL" | "BIASA";

export interface HasilBuzz {
  nAkun: number;
  nTweet: number;              // tweet yang menyebut CA/ticker dalam jendela 60 mnt
  n10: number;                 // … dalam 10 mnt terakhir
  hangat: boolean;
  kelas: Record<KelasAkun, number>;
  akun: Array<{ username: string; kelas: KelasAkun; followers: number | null; nTweet: number }>;
  caTeratasBagus: Array<{ ca: string; nAkunBagus: number }>; // CA yang paling banyak disebut akun BAGUS (semua tweet hasil)
  teks: string;
}

const HARI = 86_400_000;

/**
 * FUNGSI MURNI. `tweets` = hasil pencarian (boleh memuat tweet yang tidak relevan); hanya tweet yang menyebut `ca` (EVM tanpa
 * peka huruf) atau `$ticker` (tanpa peka huruf) dalam 60 mnt sebelum `nowMs` dihitung sebagai buzz token. `caTeratasBagus` memakai
 * SEMUA tweet (untuk narasi: CA mana yang dipromosikan akun bagus). `daftarKolBagus` = username X huruf kecil tanpa '@'.
 */
export function nilaiBuzz(tweets: TweetX[], ca: string | null, ticker: string | null, nowMs: number, daftarKolBagus: Set<string>): HasilBuzz {
  const A = AMBANG_BUZZ;
  const caL = ca ? ca.toLowerCase() : null;
  const tick = ticker ? ticker.replace(/^\$/, "").toLowerCase() : null;
  const reTick = tick ? new RegExp(`\\$${tick.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "iu") : null;
  const dedup = new Map<string, TweetX>();
  for (const t of tweets) if (t && t.id && !dedup.has(t.id)) dedup.set(t.id, t);
  const semua = [...dedup.values()].filter((t) => t.waktu <= nowMs + 60_000);
  const relevan = semua.filter((t) => t.waktu >= nowMs - A.jendelaMenit * 60_000
    && ((caL && t.teks.toLowerCase().includes(caL)) || (reTick && reTick.test(t.teks))));

  // per akun (semua tweet hasil — kelas akun memakai seluruh bukti yang kita punya)
  const kunciAkun = (p: PenulisX) => (p.id ?? p.username).toLowerCase();
  const perAkun = new Map<string, { p: PenulisX; t: TweetX[] }>();
  for (const t of semua) {
    const k = kunciAkun(t.penulis);
    const r = perAkun.get(k) ?? { p: t.penulis, t: [] };
    r.t.push(t);
    perAkun.set(k, r);
  }
  // raid salin-tempel: teks ternormalisasi yang sama dari ≥ N akun berbeda
  const akunPerTeks = new Map<string, Set<string>>();
  for (const [k, r] of perAkun) for (const t of r.t) {
    const n = normTeks(t.teks);
    if (n.length < 8) continue;
    (akunPerTeks.get(n) ?? akunPerTeks.set(n, new Set()).get(n)!).add(k);
  }
  const akunRaid = new Set<string>();
  for (const s of akunPerTeks.values()) if (s.size >= A.botTeksSamaMinAkun) for (const k of s) akunRaid.add(k);

  const kelasAkun = new Map<string, KelasAkun>();
  for (const [k, r] of perAkun) {
    const p = r.p;
    const u = p.username.toLowerCase().replace(/^@/, "");
    const umurHari = p.dibuat ? (nowMs - p.dibuat) / HARI : null;
    let kelas: KelasAkun;
    if (daftarKolBagus.has(u)) kelas = "BAGUS";
    else {
      const ulangDiri = (() => { const c = new Map<string, number>(); for (const t of r.t) { const n = normTeks(t.teks); c.set(n, (c.get(n) ?? 0) + 1); } return Math.max(0, ...c.values()); })();
      const tweetPerHari = umurHari !== null && p.tweets !== null ? p.tweets / Math.max(1, umurHari) : null;
      const bot = akunRaid.has(k) || ulangDiri >= A.botTeksSamaMinDiriSendiri
        || (umurHari !== null && umurHari < A.botUmurHariMaks && tweetPerHari !== null && tweetPerHari >= A.botTweetPerHariMin);
      const caBerbeda = new Set(r.t.flatMap((t) => caDiTeks(t.teks))).size;
      const promo = caBerbeda >= A.promoMinCaBerbeda || (r.t.length > 0 && r.t.every((t) => teksPromo(t.teks)));
      const rasio = p.followers !== null && p.following !== null ? p.followers / Math.max(1, p.following) : null;
      if (bot) kelas = "BOT";
      else if (promo) kelas = "PROMO";
      else if (p.followers !== null && p.followers < A.followerSampahMaks) kelas = "KECIL";
      else if (p.followers !== null && p.followers >= A.bagusFollowerMin && umurHari !== null && umurHari >= A.bagusUmurHariMin && rasio !== null && rasio >= A.bagusRasioMin) kelas = "BAGUS";
      else kelas = "BIASA";
    }
    kelasAkun.set(k, kelas);
  }

  // hitungan token (hanya tweet relevan)
  const akunRelevan = new Map<string, { p: PenulisX; n: number }>();
  for (const t of relevan) {
    const k = kunciAkun(t.penulis);
    const r = akunRelevan.get(k) ?? { p: t.penulis, n: 0 };
    r.n++;
    akunRelevan.set(k, r);
  }
  const kelas: Record<KelasAkun, number> = { BOT: 0, PROMO: 0, BAGUS: 0, KECIL: 0, BIASA: 0 };
  const akun: HasilBuzz["akun"] = [];
  for (const [k, r] of akunRelevan) {
    const kl = kelasAkun.get(k) ?? "BIASA";
    kelas[kl]++;
    akun.push({ username: r.p.username, kelas: kl, followers: r.p.followers, nTweet: r.n });
  }
  akun.sort((a, b) => (b.kelas === "BAGUS" ? 1 : 0) - (a.kelas === "BAGUS" ? 1 : 0) || (b.followers ?? 0) - (a.followers ?? 0));
  const n10 = relevan.filter((t) => t.waktu >= nowMs - A.hangatMenit * 60_000).length;
  const hangat = relevan.length > 0 && n10 >= A.hangatMinTweet && n10 / relevan.length >= A.hangatProporsiMin;

  // CA paling banyak disebut akun BAGUS (semua tweet hasil)
  const caBagus = new Map<string, Set<string>>();
  for (const [k, r] of perAkun) {
    if (kelasAkun.get(k) !== "BAGUS") continue;
    for (const c of new Set(r.t.flatMap((t) => caDiTeks(t.teks)))) (caBagus.get(c) ?? caBagus.set(c, new Set()).get(c)!).add(k);
  }
  const caTeratasBagus = [...caBagus.entries()].map(([c, s]) => ({ ca: c, nAkunBagus: s.size })).sort((a, b) => b.nAkunBagus - a.nAkunBagus || a.ca.localeCompare(b.ca));

  const nAkun = akunRelevan.size;
  const teks = nAkun === 0
    ? `𝕏 buzz: sepi — 0 tweet menyebut CA/ticker dalam ${A.jendelaMenit} mnt`
    : `𝕏 buzz: ${nAkun} akun · 10 mnt ${n10} tweet${hangat ? " 🔥" : ""} (60 mnt ${relevan.length}) · ${kelas.BAGUS} bagus · ${kelas.PROMO + kelas.BOT} promo/bot${kelas.KECIL ? ` · ${kelas.KECIL} akun kecil` : ""}`;
  return { nAkun, nTweet: relevan.length, n10, hangat, kelas, akun, caTeratasBagus, teks };
}

/** Teks baris kartu bila tidak ada hasil pencarian (status bukan 'ok'). */
export function teksTanpaHasil(status: StatusCari, galat?: string): string {
  if (status === "tanpa_akses") return "𝕏 ❔ belum ada akses pencarian X";
  if (status === "batas") return "𝕏 ❔ batas panggilan pencarian X hari ini habis";
  return `𝕏 ❔ pencarian X gagal${galat ? ` (${galat.slice(0, 40)})` : ""}`;
}

// ---------- adapter penyedia -------------------------------------------------------------------------------------

const BULAN: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** "Tue Dec 10 07:00:30 +0000 2024" (format klasik X) atau ISO 8601 → ms; tidak terbaca → null. */
export function uraiWaktuX(s: unknown): number | null {
  if (typeof s === "number" && Number.isFinite(s)) return s < 1e12 ? s * 1000 : s;
  if (typeof s !== "string" || !s) return null;
  const m = s.match(/^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2}) (\d{4})$/);
  if (m && BULAN[m[1]!] !== undefined) {
    const utc = Date.UTC(Number(m[9]), BULAN[m[1]!]!, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
    const off = (Number(m[7]) * 60 + Number(m[8])) * 60_000 * (m[6] === "+" ? 1 : -1);
    return utc - off;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}
const angka = (v: unknown): number | null => { const n = Number(v); return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : n; };

/** Galat HTTP tanpa isi respons/URL (kunci tidak ikut). */
class GalatX extends Error {}

type AmbilJson = (url: string, headers: Record<string, string>) => Promise<{ status: number; json: unknown }>;
const ambilJsonAsli: AmbilJson = async (url, headers) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return { status: res.status, json: null };
  return { status: res.status, json: await res.json() };
};

interface TwApiTweet { id?: string; text?: string; createdAt?: string; author?: { userName?: string; id?: string; followers?: number; following?: number; statusesCount?: number; createdAt?: string; isBlueVerified?: boolean } }
/** twitterapi.io — GET https://api.twitterapi.io/twitter/tweet/advanced_search?query=…&queryType=Latest[&cursor=…], header
 *  X-API-Key. Respons {tweets:[{id,text,createdAt,author:{userName,id,followers,following,statusesCount,createdAt,isBlueVerified}}],
 *  has_next_page, next_cursor}. BELUM DIUJI dengan kunci nyata (dari dokumentasi publik, dibaca 26 Sep 2026). */
export function penyediaTwitterApi(kunci: string, maksHalaman = 1, ambil: AmbilJson = ambilJsonAsli): PenyediaCariX {
  let terakhir = 0;
  return {
    nama: "twitterapi",
    panggilanTerakhir: () => terakhir,
    async cari(query, sejakMs) {
      terakhir = 0;
      const q = `${query} since_time:${Math.floor(sejakMs / 1000)}`;
      const out: TweetX[] = [];
      let cursor = "";
      for (let h = 0; h < maksHalaman; h++) {
        const url = `https://api.twitterapi.io/twitter/tweet/advanced_search?query=${encodeURIComponent(q)}&queryType=Latest${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        terakhir++;
        const r = await ambil(url, { "X-API-Key": kunci });
        if (r.status !== 200) throw new GalatX(`twitterapi HTTP ${r.status}`);
        const j = (r.json ?? {}) as { tweets?: TwApiTweet[]; has_next_page?: boolean; next_cursor?: string };
        for (const t of j.tweets ?? []) {
          const waktu = uraiWaktuX(t.createdAt);
          if (!t.id || waktu === null || !t.author?.userName) continue;
          out.push({ id: String(t.id), teks: String(t.text ?? ""), waktu, penulis: {
            username: t.author.userName, id: t.author.id ? String(t.author.id) : null, followers: angka(t.author.followers), following: angka(t.author.following),
            tweets: angka(t.author.statusesCount), dibuat: uraiWaktuX(t.author.createdAt), verified: t.author.isBlueVerified ?? null,
          } });
        }
        if (!j.has_next_page || !j.next_cursor) break;
        cursor = j.next_cursor;
      }
      return out;
    },
  };
}

interface SdTweet { id_str?: string; full_text?: string; text?: string; tweet_created_at?: string; user?: { screen_name?: string; id_str?: string; followers_count?: number; friends_count?: number; statuses_count?: number; created_at?: string; verified?: boolean } }
/** socialdata.tools — GET https://api.socialdata.tools/twitter/search?query=…&type=Latest[&cursor=…], header
 *  "Authorization: Bearer <kunci>". Respons {tweets:[{id_str, full_text|text, tweet_created_at (ISO), user:{screen_name, id_str,
 *  followers_count, friends_count, statuses_count, created_at, verified}}], next_cursor}. 402 = kredit habis. BELUM DIUJI dengan
 *  kunci nyata (dari dokumentasi publik, dibaca 26 Sep 2026). */
export function penyediaSocialData(kunci: string, maksHalaman = 1, ambil: AmbilJson = ambilJsonAsli): PenyediaCariX {
  let terakhir = 0;
  return {
    nama: "socialdata",
    panggilanTerakhir: () => terakhir,
    async cari(query, sejakMs) {
      terakhir = 0;
      const q = `${query} since_time:${Math.floor(sejakMs / 1000)}`;
      const out: TweetX[] = [];
      let cursor = "";
      for (let h = 0; h < maksHalaman; h++) {
        const url = `https://api.socialdata.tools/twitter/search?query=${encodeURIComponent(q)}&type=Latest${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        terakhir++;
        const r = await ambil(url, { Authorization: `Bearer ${kunci}`, Accept: "application/json" });
        if (r.status !== 200) throw new GalatX(`socialdata HTTP ${r.status}`);
        const j = (r.json ?? {}) as { tweets?: SdTweet[]; next_cursor?: string | null };
        for (const t of j.tweets ?? []) {
          const waktu = uraiWaktuX(t.tweet_created_at);
          if (!t.id_str || waktu === null || !t.user?.screen_name) continue;
          out.push({ id: String(t.id_str), teks: String(t.full_text ?? t.text ?? ""), waktu, penulis: {
            username: t.user.screen_name, id: t.user.id_str ? String(t.user.id_str) : null, followers: angka(t.user.followers_count), following: angka(t.user.friends_count),
            tweets: angka(t.user.statuses_count), dibuat: uraiWaktuX(t.user.created_at), verified: t.user.verified ?? null,
          } });
        }
        if (!j.next_cursor) break;
        cursor = j.next_cursor;
      }
      return out;
    },
  };
}

// ---------- gerbang: config, batas harian, cache ----------------------------------------------------------------

const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { pada: number; hasil: HasilCari }>();
let penyediaUji: PenyediaCariX | null | undefined; // undefined = pakai config; null = paksa tanpa akses
/** UJI SAJA: paksa penyedia (null = tanpa akses; undefined = kembali ke config). Membersihkan cache. */
export function _pakaiPenyediaUntukUji(p: PenyediaCariX | null | undefined): void { penyediaUji = p; cache.clear(); }

function penyediaAktif(): PenyediaCariX | null {
  if (penyediaUji !== undefined) return penyediaUji;
  const c = getConfig().xCari;
  if (c.penyedia === "tidak" || !c.kunci.trim()) return null;
  if (c.penyedia === "twitterapi") return penyediaTwitterApi(c.kunci.trim(), c.maksHalaman);
  if (c.penyedia === "socialdata") return penyediaSocialData(c.kunci.trim(), c.maksHalaman);
  return null;
}

/** true bila API pencarian X terpasang (xCari.penyedia ≠ "tidak" dan kunci ada) atau penyedia uji dipaksa. */
export function aksesApiX(): boolean { return penyediaAktif() !== null; }

const tanggalWib = (ms: number): string => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

/** Cari di X lewat penyedia aktif: tanpa akses → 'tanpa_akses'; batas harian (kv xcari_panggilan_<tgl WIB>) → 'batas';
 *  cache 5 mnt per (penyedia, query). Tidak pernah melempar. */
export async function cariX(query: string, sejakMs: number, nowMs = Date.now()): Promise<HasilCari> {
  const p = penyediaAktif();
  if (!p) return { status: "tanpa_akses", tweets: [] };
  const kunciCache = `${p.nama}|${query}`;
  const c = cache.get(kunciCache);
  if (c && nowMs - c.pada < CACHE_MS) return c.hasil;
  const kKv = `xcari_panggilan_${tanggalWib(nowMs)}`;
  const dipakai = Number(kvGet(kKv) ?? 0) || 0;
  const maks = getConfig().xCari.maksPanggilanHari;
  if (dipakai >= maks) return { status: "batas", tweets: [] };
  let hasil: HasilCari;
  try {
    const tweets = await p.cari(query, sejakMs);
    hasil = { status: "ok", tweets };
  } catch (err) {
    // HANYA pesan galat kita sendiri (kode HTTP) atau nama galat jaringan — tidak pernah header/kunci.
    const pesan = err instanceof GalatX ? err.message : (err as Error)?.name ?? "galat";
    hasil = { status: "galat", tweets: [], galat: pesan };
    logger.warn(`xBuzz: pencarian ${p.nama} gagal — ${pesan}`);
  }
  kvSet(kKv, String(dipakai + Math.max(1, p.panggilanTerakhir?.() ?? 1)));
  cache.set(kunciCache, { pada: nowMs, hasil });
  return hasil;
}

/** Handle X KOL "bagus" kita: roster KOL (kol_roster.handle_x) + conviction.kolBagus — huruf kecil tanpa '@'. */
export function daftarKolBagusX(): Set<string> {
  const out = new Set<string>(getConfig().conviction.kolBagus.map((h) => h.toLowerCase().replace(/^@/, "")));
  try {
    for (const r of getDb().prepare("SELECT handle_x h FROM kol_roster WHERE handle_x IS NOT NULL").all() as Array<{ h: string }>) out.add(r.h.toLowerCase().replace(/^@/, ""));
  } catch { /* tabel belum ada di DB uji */ }
  return out;
}

/** Query pencarian untuk satu token: CA (dalam kutip) ATAU $ticker. */
export function queryToken(ca: string | null, ticker: string | null): string {
  const bagian: string[] = [];
  if (ca) bagian.push(`"${ca}"`);
  const t = (ticker ?? "").replace(/^\$/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  if (t && t.length <= 20) bagian.push(`$${t}`);
  return bagian.length > 1 ? `(${bagian.join(" OR ")})` : bagian[0] ?? "";
}

/** Satu baris "𝕏 buzz" siap tempel untuk kartu (conviction, narasi). Batas waktu keras 12 dtk; tidak pernah melempar. */
export async function buzzToken(ca: string | null, ticker: string | null, nowMs = Date.now()): Promise<{ teks: string; hasil: HasilBuzz | null; status: StatusCari }> {
  const q = queryToken(ca, ticker);
  if (!q) return { teks: teksTanpaHasil("galat", "tanpa CA/ticker"), hasil: null, status: "galat" };
  try {
    const cari = await Promise.race([
      cariX(q, nowMs - AMBANG_BUZZ.jendelaMenit * 60_000, nowMs),
      new Promise<HasilCari>((r) => setTimeout(() => r({ status: "galat", tweets: [], galat: "waktu habis" }), 12_000).unref?.()),
    ]);
    if (cari.status !== "ok") return { teks: teksTanpaHasil(cari.status, cari.galat), hasil: null, status: cari.status };
    const h = nilaiBuzz(cari.tweets, ca, ticker, nowMs, daftarKolBagusX());
    return { teks: h.teks, hasil: h, status: "ok" };
  } catch (err) {
    return { teks: teksTanpaHasil("galat", (err as Error)?.name), hasil: null, status: "galat" };
  }
}

/** Baris HTML (escape) untuk kartu. */
export async function barisBuzzToken(ca: string | null, ticker: string | null, nowMs = Date.now()): Promise<string> {
  const { teks } = await buzzToken(ca, ticker, nowMs);
  return teks.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
