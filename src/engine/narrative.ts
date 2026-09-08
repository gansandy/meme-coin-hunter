import { getConfig } from "../config.js";
import {
  countTokensWithKeyword,
  deleteExpiredNarratives,
  listActiveNarratives,
  listRecentTokens,
  setNarrativeHeat,
  upsertNarrative,
  type TokenRow,
} from "../db/repos.js";
import { extractKeywords, type NewsSignal } from "../collectors/news.js";
import { getSnapshots } from "../db/repos.js";
import { logger } from "../util/logger.js";

// Pelacak narasi/meta: coin bagus sering meniru narasi coin yang baru terbang.
// - Token pemenang (naik besar & bukan fake pump) → kata kuncinya jadi "narasi panas"
// - Token baru yang cocok narasi panas dapat boost skor (checklist tetap wajib lolos)
// - Narasi meluruh otomatis setelah beberapa hari

const GENERIC = new Set([
  "the", "coin", "token", "meme", "moon", "baby", "mini", "official", "erc20", "bsc",
  "sol", "base", "chain", "swap", "finance", "protocol", "network", "inu2",
  // kata berita umum yang bukan narasi
  "crypto", "bitcoin", "btc", "eth", "ethereum", "solana", "bnb", "price", "prices",
  "market", "markets", "million", "billion", "week", "month", "year", "day", "morning",
  "minute", "hour", "today", "now", "out", "best", "worst", "since", "level", "levels",
  "high", "low", "rises", "falls", "pumps", "dumps", "wall", "street", "senate", "bill",
  "passes", "ban", "puts", "lays", "firm", "fund", "etf", "sec", "ceo", "says", "amid",
  "after", "before", "over", "under", "into", "about", "against", "record", "top",
  "new", "first", "last", "next", "big", "major", "launch", "launches", "trading",
  "trader", "traders", "investors", "analyst", "analysts", "report", "reports", "news",
  "update", "here", "why", "how", "what", "could", "would", "should", "will", "may",
  "promoted", "brand", "touts", "stock", "stocks", "tokenized", "transfer", "volume",
  "validators", "approve", "proposal", "accelerate", "biz", "having", "print", "less",
  "asset", "assets", "gold", "jumps", "surge", "surges", "rally", "rallies", "gains",
  // kata pengisi nama perusahaan/produk — sering ikut terbawa dari nama pemenang
  // tapi sama sekali bukan tema (contoh nyata: "GoPro Inc" melahirkan narasi "inc")
  "inc", "ltd", "llc", "corp", "corporation", "company", "group", "holdings", "labs",
  "capital", "ventures", "partners", "global", "international", "systems", "solutions",
  "technologies", "tech", "industries", "enterprise", "studio", "studios", "media",
  // kata sifat/penentu umum yang bukan tema
  "all", "lil", "big", "little", "white", "black", "red", "blue", "green", "golden",
  "silver", "super", "mega", "ultra", "real", "true", "good", "bad", "rich", "poor",
  "loyal", "lone", "finally", "off", "one", "two", "three", "and", "for", "you", "your",
  "data", "trust", "hood", "brother", "sister", "father", "mother", "goose",
  "that", "this", "these", "those", "seems", "held", "native", "limited",
  "founder", "peer", "undervalued", "home", "made", "very", "just", "still",
]);

// Sebuah kata baru pantas disebut NARASI kalau ada yang MENIRU. Kalau cuma satu
// token memakainya, itu bukan narasi — itu cuma nama token tersebut.
const MIN_TOKEN_MENIRU = 3;

// Kenaikan di atas angka ini hampir pasti kerusakan data (harga awal berupa debu,
// snapshot pertama diambil sebelum likuiditas nyata masuk), bukan kemenangan.
// Contoh nyata dari DB: "+1.166.781.458%".
const KENAIKAN_MAKS_MASUK_AKAL = 20_000;

export function tokenKeywords(token: TokenRow): string[] {
  const text = `${token.symbol ?? ""} ${token.name ?? ""}`.toLowerCase();
  // Nama spam (ratusan ticker digabung) tidak boleh melahirkan narasi/kategori apa pun
  if (text.length > 60) return [];
  const words = text
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !GENERIC.has(w));
  return [...new Set(words)];
}

// Kategori meme klasik: token pemenang otomatis "memanaskan" kategorinya,
// dan token baru yang masuk kategori panas dapat boost.
const KATEGORI: Record<string, string[]> = {
  "kategori:dog": ["dog", "inu", "doge", "shib", "shiba", "pup", "puppy", "hound", "wif", "bonk"],
  "kategori:cat": ["cat", "kitty", "kitten", "neko", "meow", "paw", "popcat"],
  "kategori:frog": ["frog", "pepe", "toad", "kek"],
  "kategori:ai": ["ai", "agent", "gpt", "neural", "bot", "sentient", "singularity"],
  "kategori:rwa": ["rwa", "estate", "commodity", "treasury", "bond"],
  "kategori:politik": ["trump", "maga", "election", "president", "politic"],
  "kategori:anime": ["anime", "waifu", "chan", "kun", "manga", "chibi"],
  "kategori:hewan-lain": [
    "bear", "bull", "monkey", "ape", "penguin", "duck", "hamster", "capybara",
    "snake", "dragon", "elephant", "gajah", "fox", "wolf", "lion", "tiger",
    "panda", "koala", "sloth", "goat", "horse", "pig", "chicken", "owl", "bird",
  ],
  "kategori:makanan": ["burger", "pizza", "taco", "sushi", "banana", "coffee", "beer", "cake", "donut", "noodle"],
  "kategori:budaya-net": ["chad", "wojak", "gm", "wagmi", "based", "sigma", "skibidi", "rizz", "brainrot"],
};

export const DAFTAR_KATEGORI = Object.keys(KATEGORI);

export function categoriesFor(token: TokenRow): string[] {
  const kws = new Set(tokenKeywords(token));
  const out: string[] = [];
  for (const [kategori, words] of Object.entries(KATEGORI)) {
    if (words.some((w) => kws.has(w))) out.push(kategori);
  }
  return out;
}

// Dipanggil saat token terpantau naik besar dan lolos filter fake pump.
export function recordWinner(token: TokenRow, kenaikanPct = 0): void {
  const cfg = getConfig();
  if (!cfg.narasi.aktif) return;
  const ttlMs = cfg.narasi.umurHari * 24 * 3_600_000;
  const label = token.symbol ?? token.address.slice(0, 6);
  // Bobot sesuai besarnya kemenangan: makin kencang, makin panas narasinya
  const bobot = kenaikanPct >= 1000 ? 5 : kenaikanPct >= 500 ? 3 : 2;
  const sumber = `pemenang ${label} +${Math.round(kenaikanPct)}%`;
  const kws = tokenKeywords(token).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
  for (const kw of kws) {
    // GERBANG NARASI: hanya kata yang sudah DITIRU token lain yang boleh jadi narasi.
    // Tanpa ini, tiap kata di nama pemenang jadi "narasi" sendiri — itulah asal
    // sampah seperti "gevano", "jobscoin", "tardigrade": cuma dipakai 1 token.
    if (countTokensWithKeyword(kw) < MIN_TOKEN_MENIRU) continue;
    upsertNarrative(kw, { heat: bobot, ttlMs, source: sumber });
  }
  // Kategori (dog/cat/ai/rwa) ikut panas kalau pemenang termasuk kategorinya
  for (const kategori of categoriesFor(token)) {
    upsertNarrative(kategori, { heat: bobot * 0.75, ttlMs, source: sumber });
  }
}

// Narasi dari BERITA sengaja DIMATIKAN.
// Alasan (masukan user): kata seperti "vote"/"disinflation"/"tokenization" dari judul
// berita bukan narasi memecoin — dia cuma sering muncul, bukan tanda ada coin terbang.
// Narasi hanya sah kalau lahir dari token yang benar-benar naik kencang (seperti PONS).
export function recordNewsNarratives(_signals: NewsSignal[]): void {
  // sengaja kosong — dipertahankan agar pemanggil tidak perlu diubah
}

// Deteksi pemenang: naik >= kenaikanPemenangPct dalam 24 jam & masih bertahan.
// Mengembalikan besarnya kenaikan (%) kalau menang, atau null kalau bukan pemenang.
export function detectWinnerFromSnapshots(token: TokenRow): number | null {
  const cfg = getConfig();
  const snaps = getSnapshots(token.id, Date.now() - 24 * 3_600_000);
  if (snaps.length < 4) return null;
  const first = snaps[0]!;
  const last = snaps[snaps.length - 1]!;
  if (!first.price_usd || !last.price_usd) return null;
  const risePct = ((last.price_usd - first.price_usd) / first.price_usd) * 100;
  if (risePct < cfg.narasi.kenaikanPemenangPct) return null;
  // masih bertahan: harga terakhir tidak jatuh > 40% dari puncak snapshot
  const peak = Math.max(...snaps.map((s) => s.price_usd ?? 0));
  if (last.price_usd < peak * 0.6) return null;
  // holder ikut tumbuh (bukan fake pump)
  if (first.holder_count && last.holder_count && last.holder_count <= first.holder_count) return null;
  // Harus punya ukuran nyata — pump dari MCAP $5rb ke $15rb bukan "narasi baru"
  if ((token.mcap_usd ?? 0) < cfg.narasi.mcapMinPemenangUsd) return null;
  // Angka mustahil = harga awal berupa debu, bukan kemenangan nyata
  if (risePct > KENAIKAN_MAKS_MASUK_AKAL) return null;
  return risePct;
}

export interface NarrativeBoost {
  boost: number;
  cocok: string[];
}

export function narrativeBoostFor(token: TokenRow): NarrativeBoost {
  const cfg = getConfig();
  if (!cfg.narasi.aktif) return { boost: 0, cocok: [] };
  const active = listActiveNarratives();
  if (active.length === 0) return { boost: 0, cocok: [] };
  const kws = new Set(tokenKeywords(token));
  const kategoriToken = new Set(categoriesFor(token)); // "kategori:cat" dst.
  const cocok: string[] = [];
  let heat = 0;
  for (const n of active) {
    const isKategori = n.keyword.startsWith("kategori:");
    const match = isKategori ? kategoriToken.has(n.keyword) : kws.has(n.keyword);
    if (match && n.heat > 0) {
      cocok.push(isKategori ? `meta ${n.keyword.replace("kategori:", "")}` : n.keyword);
      heat += n.heat;
    }
  }
  if (cocok.length === 0) return { boost: 0, cocok: [] };
  const maxHeat = Math.max(...active.map((n) => n.heat), 1);
  const boost = Math.round(Math.min(1, heat / maxHeat) * cfg.narasi.boostSkorMaks);
  return { boost, cocok };
}

export function cleanupNarratives(): void {
  const n = deleteExpiredNarratives();
  if (n > 0) logger.debug(`${n} narasi kedaluwarsa dihapus`);
}

// ---------- Panas kategori dari kondisi pasar SEKARANG ----------
// Tidak menunggu "pemenang" berhari-hari: kalau saat ini banyak token kucing
// yang diluncurkan & ramai diperdagangkan, berarti meta kucing sedang panas.

export interface KategoriHeat {
  kategori: string; // "cat", "dog", ...
  jumlahToken: number;
  volume1hUsd: number;
  contoh: string[];
  panas: number; // 0..100
}

export function computeCategoryHeat(): KategoriHeat[] {
  const sejak = Date.now() - 24 * 3_600_000;
  const tokens = listRecentTokens(500).filter((t) => t.last_updated_at >= sejak);

  const acc = new Map<string, { jumlah: number; vol: number; contoh: string[] }>();
  for (const k of DAFTAR_KATEGORI) acc.set(k, { jumlah: 0, vol: 0, contoh: [] });

  for (const t of tokens) {
    // token raksasa (WETH, cbBTC) bukan meme — jangan ikut hitung meta
    if ((t.mcap_usd ?? 0) > 50_000_000) continue;
    for (const k of categoriesFor(t)) {
      const e = acc.get(k);
      if (!e) continue;
      e.jumlah++;
      e.vol += t.vol1h_usd ?? 0;
      if (e.contoh.length < 4 && t.symbol) e.contoh.push(t.symbol.slice(0, 14));
    }
  }

  const rows = [...acc.entries()].map(([kategori, e]) => ({
    kategori: kategori.replace("kategori:", ""),
    jumlahToken: e.jumlah,
    volume1hUsd: Math.round(e.vol),
    contoh: e.contoh,
    panas: 0,
  }));

  // Panas relatif: gabungan jumlah token & volume, dinormalkan ke yang paling ramai
  const maxJumlah = Math.max(...rows.map((r) => r.jumlahToken), 1);
  const maxVol = Math.max(...rows.map((r) => r.volume1hUsd), 1);
  for (const r of rows) {
    const skor = (r.jumlahToken / maxJumlah) * 0.6 + (r.volume1hUsd / maxVol) * 0.4;
    r.panas = Math.round(skor * 100);
  }
  rows.sort((a, b) => b.panas - a.panas);
  return rows;
}

// Simpan panas kategori ke tabel narasi supaya ikut memberi boost skor.
export function refreshCategoryNarratives(): KategoriHeat[] {
  const cfg = getConfig();
  const heat = computeCategoryHeat();
  if (!cfg.narasi.aktif) return heat;
  const ttlMs = 12 * 3_600_000; // kategori dihitung ulang terus, TTL pendek saja
  for (const h of heat) {
    // hanya kategori yang benar-benar ramai yang diberi bobot
    const bobot = h.jumlahToken >= 3 ? (h.panas / 100) * 3 : 0;
    setNarrativeHeat(`kategori:${h.kategori}`, bobot, ttlMs, "meta-pasar");
  }
  return heat;
}
