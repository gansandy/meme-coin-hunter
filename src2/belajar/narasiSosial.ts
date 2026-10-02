import { getConfig } from "../config.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import type { TokenRow } from "../db/repos.js";
import { bacaForensikHood } from "./hoodIntel.js";

// ============================================================================
// PEMBACA NARASI (langkah SOCIAL di kerangka trenching user, 3 Sep 2026)
//
// Gerbang angka tidak bisa menilai "ceritanya nyata atau tidak". Modul ini
// mengumpulkan bahan sosial mentah untuk dibaca Dewan AI belakangan:
//   1. Profil DexScreener: website, X, Telegram (gratis, tanpa kunci)
//   2. Teks website token (judul, deskripsi, isi ringkas)
//   3. X lewat twitterapi.io (opsional, bayar per permintaan, TANPA akun X):
//      cuitan terakhir akun token + pencarian $SIMBOL / alamat kontrak
//   4. Jejak X dari GMGN yang sudah ada: ganti nama, dev serial, post dihapus
// Semua teks dari internet diperlakukan sebagai DATA (bukan perintah).
//
// 10 Sep 2026: Dewan AI dibuang (dewanAi.ts & dewanLatar.ts dihapus). Modul ini
// TIDAK dipanggil siapa pun sekarang — dipertahankan sebagai pengumpul bahan
// untuk "agen pembaca" yang sedang dibangun; kalau agen itu tidak memakainya,
// hapus bersama blok config `narasiSosial`.
// ============================================================================

export interface TweetRingkas {
  akun: string;
  pengikut: number | null;
  teks: string;
  suka: number;
  tayang: number;
  pada: string;
}

export interface BahanNarasi {
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  judulWeb: string | null;
  teksWeb: string | null;
  tweetAkun: TweetRingkas[];
  pengikutAkun: number | null;
  tweetPencarian: TweetRingkas[];
  akunUnikPencarian: number;
  duplikatPencarianPct: number | null;
  jejakX: { gantiNama: number | null; tokenDibuat: number | null; postDihapus: number | null };
  // Forensik HOOD INTEL (Robinhood saja): duplikat sosial, pengikut, dev serial, bendera mereka
  hood?: { legit: number | null; followers: number | null; twitterDup: number | null; websiteDup: number | null; imageDup: number | null; renames: number | null; creatorTokens: number | null; flags: string[] };
  sumber: string[];
}

const DS = "https://api.dexscreener.com";
const X_API = "https://api.twitterapi.io";
export const HOST_BUKAN_WEBSITE = /(^|\.)(x\.com|twitter\.com|t\.me|telegram\.me|pump\.fun|dexscreener\.com|gmgn\.ai|discord\.gg|discord\.com|youtube\.com|tiktok\.com|instagram\.com)$/i;

const cache = new Map<string, { pada: number; bahan: BahanNarasi }>();
const CACHE_MS = 15 * 60_000;

interface DsInfo { websites?: Array<{ label?: string; url?: string }>; socials?: Array<{ type?: string; url?: string }> }

async function sosialDexScreener(token: TokenRow): Promise<{ website: string | null; twitter: string | null; telegram: string | null; ada: boolean }> {
  const kosong = { website: null, twitter: null, telegram: null, ada: false };
  try {
    const data = await getJson<Array<{ liquidity?: { usd?: number }; info?: DsInfo }>>(
      `${DS}/tokens/v1/${token.chain}/${token.address}`,
      { cacheTtlMs: 10 * 60_000, timeoutMs: 8000 },
    );
    const pair = (data ?? []).filter((p) => p.info).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    if (!pair?.info) return kosong;
    const web = pair.info.websites?.map((w) => w.url).find((u): u is string => !!u && /^https?:\/\//i.test(u)) ?? null;
    const sos = pair.info.socials ?? [];
    const cari = (t: RegExp) => sos.find((s) => (s.type && t.test(s.type)) || (s.url && t.test(s.url)))?.url ?? null;
    return { website: web, twitter: cari(/twitter|x\.com/i), telegram: cari(/telegram|t\.me/i), ada: true };
  } catch (err) {
    logger.debug({ err: String(err) }, "sosialDexScreener gagal");
    return kosong;
  }
}

function bersihkanHtml(html: string): { judul: string | null; teks: string } {
  const judul = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1]?.trim() ?? null;
  const desk = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']{1,400})["']/i)?.[1] ?? "";
  const badan = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  const teks = (desk ? desk + " | " : "") + badan;
  return { judul, teks: teks.slice(0, 1500) };
}

async function bacaWebsite(url: string): Promise<{ judul: string | null; teks: string } | null> {
  try {
    const host = new URL(url).hostname;
    if (HOST_BUKAN_WEBSITE.test(host)) return null;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; MemeCoinHunter/2.0)", accept: "text/html,*/*" },
    });
    if (!res.ok) return null;
    const tipe = res.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/xhtml/i.test(tipe)) return null;
    const html = (await res.text()).slice(0, 300_000);
    const b = bersihkanHtml(html);
    if (b.teks.length < 20) return { judul: b.judul, teks: b.teks || "(halaman hampir kosong — kemungkinan aplikasi JavaScript tanpa isi statis)" };
    return b;
  } catch (err) {
    logger.debug({ err: String(err), url }, "bacaWebsite gagal");
    return null;
  }
}

function handleX(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:x\.com|twitter\.com)\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
  const h = m?.[1] ?? null;
  if (!h || /^(i|home|search|hashtag|explore|intent|share|settings)$/i.test(h)) return null;
  return h;
}

interface TweetApi { text?: string; createdAt?: string; likeCount?: number; viewCount?: number; author?: { userName?: string; followers?: number } }

function ringkasTweet(t: TweetApi): TweetRingkas {
  return {
    akun: t.author?.userName ?? "?",
    pengikut: typeof t.author?.followers === "number" ? t.author.followers : null,
    teks: (t.text ?? "").replace(/\s+/g, " ").slice(0, 220),
    suka: Number(t.likeCount ?? 0),
    tayang: Number(t.viewCount ?? 0),
    pada: t.createdAt ?? "",
  };
}

async function ambilX(path: string, apiKey: string): Promise<TweetApi[]> {
  const res = await fetch(`${X_API}${path}`, { headers: { "X-API-Key": apiKey }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`twitterapi ${res.status}`);
  const j = (await res.json()) as { tweets?: TweetApi[]; data?: { tweets?: TweetApi[] } };
  return j.tweets ?? j.data?.tweets ?? [];
}

export async function kumpulkanNarasi(token: TokenRow): Promise<BahanNarasi> {
  const kunci = `${token.chain}:${token.address}`;
  const c = cache.get(kunci);
  if (c && Date.now() - c.pada < CACHE_MS) return c.bahan;

  const cfg = getConfig().narasiSosial;
  const bahan: BahanNarasi = {
    website: null, twitter: null, telegram: null, judulWeb: null, teksWeb: null,
    tweetAkun: [], pengikutAkun: null, tweetPencarian: [], akunUnikPencarian: 0, duplikatPencarianPct: null,
    jejakX: { gantiNama: null, tokenDibuat: null, postDihapus: null }, sumber: [],
  };
  if (!cfg.aktif) return bahan;

  // Jejak X dari GMGN (sudah ada di DB)
  try {
    const g = token.gmgn_json ? (JSON.parse(token.gmgn_json) as Record<string, unknown>) : {};
    const n = (k: string) => (typeof g[k] === "number" ? (g[k] as number) : null);
    bahan.jejakX = { gantiNama: n("twitterRenameCount"), tokenDibuat: n("devTokenCreatedCount") ?? n("twitterCreateTokenCount"), postDihapus: n("twitterDelPostCount") };
    if (bahan.jejakX.gantiNama !== null || bahan.jejakX.tokenDibuat !== null) bahan.sumber.push("GMGN (jejak akun X)");
  } catch { /* abaikan */ }

  const sos = await sosialDexScreener(token);
  bahan.website = sos.website; bahan.twitter = sos.twitter; bahan.telegram = sos.telegram;
  if (sos.ada) bahan.sumber.push("DexScreener (profil)");

  // Robinhood: forensik HOOD INTEL melengkapi tautan & memberi jejak duplikat/dev serial
  if (token.chain === "robinhood") {
    const fh = bacaForensikHood(token.address);
    if (fh) {
      bahan.hood = {
        legit: fh.legit, followers: fh.followers, twitterDup: fh.twitterDup, websiteDup: fh.websiteDup, imageDup: fh.imageDup,
        renames: fh.renames, creatorTokens: fh.creatorTokens, flags: fh.flags.map((x) => (x.bad ? "⚠ " : "") + x.text).slice(0, 6),
      };
      if (!bahan.twitter && fh.twitter) bahan.twitter = /^https?:/i.test(fh.twitter) ? fh.twitter : `https://x.com/${fh.twitter.replace(/^@/, "")}`;
      if (!bahan.website && fh.website) bahan.website = fh.website;
      if (!bahan.telegram && fh.telegram) bahan.telegram = fh.telegram;
      bahan.sumber.push("HOOD forensik");
    }
  }

  if (cfg.bacaWebsite && bahan.website) {
    const w = await bacaWebsite(bahan.website);
    if (w) { bahan.judulWeb = w.judul; bahan.teksWeb = w.teks; bahan.sumber.push("website"); }
  }

  if (cfg.xApiKey) {
    const handle = handleX(bahan.twitter);
    const tugas: Array<Promise<void>> = [];
    if (handle) {
      tugas.push(ambilX(`/twitter/user/last_tweets?userName=${encodeURIComponent(handle)}`, cfg.xApiKey)
        .then((tw) => {
          bahan.tweetAkun = tw.slice(0, Math.min(10, cfg.maksTweet)).map(ringkasTweet);
          bahan.pengikutAkun = bahan.tweetAkun.find((t) => t.pengikut !== null)?.pengikut ?? null;
          bahan.sumber.push(`X @${handle} (${bahan.tweetAkun.length} cuitan)`);
        })
        .catch((err) => logger.debug({ err: String(err) }, "X last_tweets gagal")));
    }
    const sym = (token.symbol ?? "").replace(/[^A-Za-z0-9_]/g, "");
    const q = [`"${token.address}"`, sym.length >= 3 ? `$${sym}` : ""].filter(Boolean).join(" OR ");
    tugas.push(ambilX(`/twitter/tweet/advanced_search?queryType=Latest&query=${encodeURIComponent(q)}`, cfg.xApiKey)
      .then((tw) => {
        const semua = tw.slice(0, cfg.maksTweet).map(ringkasTweet);
        const akun = new Set(semua.map((t) => t.akun));
        const teksUnik = new Set(semua.map((t) => t.teks.toLowerCase().replace(/https?:\/\/\S+/g, "").trim()));
        bahan.akunUnikPencarian = akun.size;
        bahan.duplikatPencarianPct = semua.length > 0 ? Math.round((1 - teksUnik.size / semua.length) * 100) : null;
        bahan.tweetPencarian = semua.sort((a, b) => b.tayang - a.tayang).slice(0, 8);
        bahan.sumber.push(`X pencarian (${semua.length} cuitan, ${akun.size} akun)`);
      })
      .catch((err) => logger.debug({ err: String(err) }, "X advanced_search gagal")));
    await Promise.all(tugas);
  }

  cache.set(kunci, { pada: Date.now(), bahan });
  return bahan;
}

function baris(t: TweetRingkas): string {
  return `- @${t.akun}${t.pengikut !== null ? ` (${t.pengikut.toLocaleString("en")} pengikut)` : ""} · ${t.suka} suka · ${t.tayang} tayang: "${t.teks}"`;
}

// Teks untuk dossier Dewan AI. Kosong bila tidak ada bahan sama sekali.
export function teksNarasi(b: BahanNarasi): string {
  if (b.sumber.length === 0) return "";
  const out: string[] = [];
  out.push(`Tautan: website ${b.website ?? "-"} | X ${b.twitter ?? "-"} | Telegram ${b.telegram ?? "-"}`);
  const jx: string[] = [];
  if (b.jejakX.gantiNama !== null) jx.push(`akun X ganti nama ${b.jejakX.gantiNama}×`);
  if (b.jejakX.tokenDibuat !== null) jx.push(`akun X ini sudah membuat ${b.jejakX.tokenDibuat} token`);
  if (b.jejakX.postDihapus !== null) jx.push(`${b.jejakX.postDihapus} post token dihapus`);
  if (jx.length) out.push(`Jejak akun X (GMGN): ${jx.join(", ")}`);
  if (b.hood) {
    const h = b.hood;
    const bag: string[] = [];
    if (h.legit !== null) bag.push(`skor legit ${h.legit}/100`);
    if (h.followers !== null) bag.push(`${h.followers.toLocaleString("en")} pengikut X`);
    if ((h.twitterDup ?? 0) + (h.websiteDup ?? 0) + (h.imageDup ?? 0) > 0) bag.push(`duplikat: X ${h.twitterDup ?? 0}, website ${h.websiteDup ?? 0}, gambar ${h.imageDup ?? 0} token lain`);
    if (h.renames) bag.push(`ganti nama ${h.renames}×`);
    if (h.creatorTokens !== null) bag.push(`pembuat sudah membuat ${h.creatorTokens} token`);
    if (h.flags.length) bag.push(`catatan: ${h.flags.join("; ")}`);
    if (bag.length) out.push(`Forensik HOOD (Robinhood): ${bag.join(" · ")}`);
  }
  if (b.teksWeb) out.push(`Website${b.judulWeb ? ` "${b.judulWeb}"` : ""}: ${b.teksWeb}`);
  if (b.tweetAkun.length) out.push(`Cuitan terakhir akun token${b.pengikutAkun !== null ? ` (${b.pengikutAkun.toLocaleString("en")} pengikut)` : ""}:\n${b.tweetAkun.map(baris).join("\n")}`);
  if (b.tweetPencarian.length) out.push(`Pembicaraan di X (${b.akunUnikPencarian} akun unik${b.duplikatPencarianPct !== null ? `, ${b.duplikatPencarianPct}% teks duplikat/spam` : ""}):\n${b.tweetPencarian.map(baris).join("\n")}`);
  return out.join("\n");
}
