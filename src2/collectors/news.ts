import { getText, getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { getConfig } from "../config.js";

// Konektor berita: RSS (tanpa key) + CryptoPanic (opsional, kalau user isi API key).
// Pola dari MemeToro: konektor mengembalikan Signal[] ternormalisasi; sumber yang
// gagal cukup menghasilkan array kosong, tidak boleh melempar error ke pipeline.

export interface NewsSignal {
  source: string;
  title: string;
  keywords: string[];
  ts: number;
}

const STOPWORDS = new Set(
  "the a an and or of to in on for with is are was be as at by from this that it its new all you your will can has have not but what how why when more market price today report says say said".split(
    " ",
  ),
);

export function extractKeywords(title: string): string[] {
  return [
    ...new Set(
      title
        .toLowerCase()
        .replace(/[^a-z0-9$ ]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w)),
    ),
  ];
}

function parseRssTitles(xml: string): string[] {
  const titles: string[] = [];
  const re = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi;
  for (const m of xml.matchAll(re)) {
    const t = (m[1] ?? "").trim();
    if (t && !/^(rss|feed)$/i.test(t)) titles.push(t);
  }
  return titles.slice(1, 40); // buang judul feed itu sendiri
}

export async function fetchNewsSignals(): Promise<NewsSignal[]> {
  const cfg = getConfig();
  const out: NewsSignal[] = [];
  const now = Date.now();

  for (const feed of cfg.sumberData.rssFeeds) {
    try {
      const xml = await getText(feed, { cacheTtlMs: 600_000 });
      for (const title of parseRssTitles(xml)) {
        out.push({ source: `rss:${new URL(feed).host}`, title, keywords: extractKeywords(title), ts: now });
      }
    } catch (err) {
      logger.debug({ err: String(err), feed }, "RSS gagal (dilewati)");
    }
  }

  const cpKey = cfg.sumberData.cryptoPanicApiKey;
  if (cpKey) {
    try {
      const data = await getJson<{ results?: Array<{ title?: string }> }>(
        `https://cryptopanic.com/api/v1/posts/?auth_token=${cpKey}&kind=news&filter=hot`,
        { cacheTtlMs: 600_000 },
      );
      for (const r of data.results ?? []) {
        if (r.title) {
          out.push({ source: "cryptopanic", title: r.title, keywords: extractKeywords(r.title), ts: now });
        }
      }
    } catch (err) {
      logger.debug({ err: String(err) }, "CryptoPanic gagal (dilewati)");
    }
  }

  return out;
}
