// META DARI NAMA TOKEN (user 11 Sep 2026 malam: "sekarang ini keliatannya banyak meta kucing… kucing bisa jadi banyak runner").
// Pembaca alpha (model) memberi label tema generik ("info token robinhood", "thesis trader robinhood"), jadi meta seperti KUCING
// tidak pernah muncul sebagai narasi. Di sini meta dihitung DETERMINISTIK dari nama/ticker token yang dibeli KOL 24 jam terakhir
// (kol_alert copyfomo + kol_fomo_events tape fomo.family + alert wallet Fomo fomomulti/fomomultievm): keluarga kata kunci → jumlah token, alert, KOL, per chain, momentum 6 jam
// vs 18 jam sebelumnya, token kecil di chain live. Dipakai: prompt agen saran, ringkasan tab Alpha, dan laporan Telegram saat
// sebuah meta melonjak. DB saja, tanpa API.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export interface TokenMeta { simbol: string; chain: string; ca: string; nAlert: number; nHandle: number; mcapPertama: number | null; mcapKini: number | null; kaliAth: number | null; status: string | null; pertama: number }
export interface MetaTema {
  keluarga: string; emoji: string;
  nToken24j: number; nAlert24j: number; nAlert6j: number; nHandle24j: number;
  /** alert 6 jam terakhir dibagi rata-rata per 6 jam dari 18 jam sebelumnya (>1 = makin ramai) */
  momentum: number;
  perChain: Record<string, number>;
  token: TokenMeta[];            // urut alert terbanyak
  kecilChainLive: TokenMeta[];   // mcap kini ≤ batas & chain live/watchlist & belum rug
}

export const KELUARGA_BAKU: Record<string, string[]> = {
  kucing: ["cat", "meow", "kitty", "kitten", "neko", "purr", "nyan", "猫", "kucing", "gato"],
  anjing: ["dog", "doge", "inu", "shib", "shiba", "pup", "puppy", "woof", "corgi", "husky", "hound", "doggo", "floki", "bonk", "狗", "犬", "anjing"],
  kodok: ["frog", "pepe", "toad", "kek", "蛙", "kodok"],
  ai: ["ai", "gpt", "agent", "llm", "claude", "grok", "neural"],
  tokoh: ["trump", "elon", "musk", "maga", "biden", "vitalik", "putin"],
  saham: ["stock", "stonk", "nasdaq", "spx", "tsla", "nvda", "aapl", "ipo", "etf"],
  kripto: ["btc", "bitcoin", "eth", "sol", "bnb", "pump"],
  hewanlain: ["monkey", "ape", "duck", "penguin", "bear", "bull", "cow", "pig", "rat", "hamster", "chicken", "fish", "whale", "bird", "goat"],
};
const EMOJI: Record<string, string> = { kucing: "🐱", anjing: "🐶", kodok: "🐸", ai: "🤖", tokoh: "🎩", saham: "📈", kripto: "🪙", hewanlain: "🐾" };

/** Cocokkan simbol/nama ke keluarga meta. Kata 2 huruf = kata utuh ("ai" ≠ "chain"), 3 huruf = kata/awalan/akhiran ("cat" ⊂ raycat), lebih panjang = substring. */
export function cocokKeluarga(simbol: string | null | undefined, nama: string | null | undefined, keluarga: Record<string, string[]> = KELUARGA_BAKU): string | null {
  const s = String(simbol ?? "").toLowerCase(), n = String(nama ?? "").toLowerCase();
  const teks = `${s} ${n}`;
  const kata = teks.split(/[^a-z0-9一-鿿]+/).filter(Boolean);
  for (const [k, daftar] of Object.entries(keluarga)) {
    for (const kunci of daftar) {
      const q = kunci.toLowerCase();
      if (!/^[a-z0-9]+$/.test(q)) { if (teks.includes(q)) return k; continue; }          // CJK dll: substring
      if (q.length <= 2) { if (kata.includes(q)) return k; }                              // "ai": kata utuh saja
      else if (q.length === 3) { if (kata.some((w) => w === q || w.startsWith(q) || w.endsWith(q))) return k; } // "cat": raycat, catgirl
      else if (teks.includes(q)) return k;
    }
  }
  return null;
}

interface Beli { simbol: string | null; nama: string | null; ca: string; chain: string; handle: string; pada: number; mcap: number | null }

/** Alert wallet Fomo (channel fomomulti/fomomultievm): "3 wallets purchased #CINDER / 📊 MC: $41.6k / 🔍 Wallets: a, b, c / Token: <CA> / #solana | …" */
export function urutkanAlertWalletFomo(teks: string): { simbol: string; ca: string; chainTag: string | null; mcap: number | null; wallets: string[] } | null {
  const kepala = teks.match(/^(\d+)\s+wallets?\s+purchased\s+#(\S+)/i);
  if (!kepala) return null;
  const ca = teks.match(/Token:\s*(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/)?.[1];
  if (!ca) return null;
  const mc = teks.match(/MC:\s*\$\s*([\d,.]+)\s*([kKmMbB])?/);
  const mcap = mc ? Number(mc[1]!.replace(/,/g, "")) * ((mc[2] ?? "").toLowerCase() === "k" ? 1e3 : (mc[2] ?? "").toLowerCase() === "m" ? 1e6 : (mc[2] ?? "").toLowerCase() === "b" ? 1e9 : 1) : null;
  const w = teks.match(/Wallets:\s*([^\n]+)/)?.[1] ?? "";
  const wallets = w.split(",").map((x) => x.replace(/🕔.*$/, "").trim()).filter(Boolean);
  const tag = teks.match(/#(solana|bnb|bsc|base|ethereum|robinhood)\b/i)?.[1]?.toLowerCase() ?? null;
  return { simbol: kepala[2]!, ca, chainTag: tag === "bnb" ? "bsc" : tag, mcap: mcap && Number.isFinite(mcap) ? mcap : null, wallets };
}

export function hitungMetaTema(db: Database.Database = getDb(), now = Date.now()): MetaTema[] {
  const cfg = getConfig().metaTema;
  const keluarga = Object.keys(cfg.keluarga).length ? cfg.keluarga : KELUARGA_BAKU;
  const j24 = now - 86_400_000, j6 = now - 6 * 3_600_000;
  const beli: Beli[] = [];
  try {
    for (const r of db.prepare("SELECT symbol, nama, ca, chain, handle, pada, mcap_usd FROM kol_alert WHERE pada > ? AND arah = 'beli' AND ca IS NOT NULL").all(j24) as Array<{ symbol: string | null; nama: string | null; ca: string; chain: string | null; handle: string; pada: number; mcap_usd: number | null }>)
      beli.push({ simbol: r.symbol, nama: r.nama, ca: r.ca.toLowerCase(), chain: r.chain ?? "?", handle: String(r.handle ?? "").toLowerCase(), pada: r.pada, mcap: r.mcap_usd });
  } catch { /* tabel belum ada */ }
  try {
    for (const r of db.prepare("SELECT ticker, token_address, chain, handle, occurred_at, mcap_usd FROM kol_fomo_events WHERE occurred_at > ? AND type = 'buy' AND token_address IS NOT NULL").all(j24) as Array<{ ticker: string | null; token_address: string; chain: string; handle: string | null; occurred_at: number; mcap_usd: number | null }>)
      beli.push({ simbol: r.ticker, nama: null, ca: r.token_address.toLowerCase(), chain: r.chain, handle: String(r.handle ?? "").toLowerCase(), pada: r.occurred_at, mcap: r.mcap_usd });
  } catch { /* tabel belum ada */ }
  // 3) alert wallet Fomo dari channel fomomulti/fomomultievm (dm_pantau) — pembeli kecil & awal (MC puluhan ribu) yang tidak
  //    tercatat sebagai KOL; chain dari tabel tokens (alamat), cadangan tag #solana/#bnb/#base
  try {
    // 23 Okt: dulu `WHERE lower(address) = ?` tanpa chain = SCAN seluruh tabel tokens per alert (meta 17–70 dtk, event loop beku,
    // dashboard tab Alpha macet). chain IN (…) memakai idx_tokens_chain_lower_address.
    const qChain = db.prepare("SELECT chain FROM tokens WHERE chain IN ('solana','bsc','base','robinhood','arc') AND lower(address) = ? ORDER BY id LIMIT 1");
    for (const r of db.prepare("SELECT pada, teks FROM dm_pantau WHERE pada > ? AND dari LIKE 'fomomulti%' AND teks LIKE '%wallets purchased #%'").all(j24) as Array<{ pada: number; teks: string | null }>) {
      const a = r.teks ? urutkanAlertWalletFomo(r.teks) : null;
      if (!a) continue;
      const chain = (qChain.get(a.ca.toLowerCase()) as { chain: string } | undefined)?.chain ?? a.chainTag ?? "evm";
      for (const w of a.wallets) beli.push({ simbol: a.simbol, nama: null, ca: a.ca.toLowerCase(), chain, handle: "w:" + w.toLowerCase(), pada: r.pada, mcap: a.mcap });
    }
  } catch { /* tabel belum ada */ }
  // dedup transaksi yang sama dari dua sumber (handle+ca dalam 2 menit)
  beli.sort((a, b) => a.pada - b.pada);
  const unik: Beli[] = [];
  const terakhir = new Map<string, number>();
  for (const b of beli) { const k = `${b.handle}|${b.ca}`; const t = terakhir.get(k); if (t !== undefined && b.pada - t < 120_000) continue; terakhir.set(k, b.pada); unik.push(b); }

  const qTok = db.prepare("SELECT symbol, name, mcap_usd, status, gmgn_json FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const chainLive = new Set<string>([...getConfig().gmgnTrade.chains, ...getConfig().runnerWatch.chains].map(String));
  const per = new Map<string, { tok: Map<string, TokenMeta & { handles: Set<string> }>; n24: number; n6: number; nPrior: number; handles: Set<string>; perChain: Record<string, number> }>();
  const cacheKel = new Map<string, string | null>();
  for (const b of unik) {
    let kel = cacheKel.get(b.ca);
    if (kel === undefined) {
      const t = qTok.get(b.chain, b.ca) as { symbol: string | null; name: string | null } | undefined;
      kel = cocokKeluarga(b.simbol ?? t?.symbol, t?.name ?? b.nama, keluarga);
      cacheKel.set(b.ca, kel);
    }
    if (!kel) continue;
    const g = per.get(kel) ?? { tok: new Map(), n24: 0, n6: 0, nPrior: 0, handles: new Set<string>(), perChain: {} as Record<string, number> };
    g.n24++; if (b.pada > j6) g.n6++; else g.nPrior++;
    if (b.handle) g.handles.add(b.handle);
    g.perChain[b.chain] = (g.perChain[b.chain] ?? 0) + 1;
    const tk = g.tok.get(b.ca) ?? { simbol: b.simbol ?? "?", chain: b.chain, ca: b.ca, nAlert: 0, nHandle: 0, mcapPertama: b.mcap, mcapKini: null, kaliAth: null, status: null, pertama: b.pada, handles: new Set<string>() };
    tk.nAlert++; if (b.handle) tk.handles.add(b.handle); tk.nHandle = tk.handles.size;
    if (b.pada < tk.pertama) { tk.pertama = b.pada; tk.mcapPertama = b.mcap ?? tk.mcapPertama; }
    if (tk.mcapPertama === null && b.mcap) tk.mcapPertama = b.mcap;
    g.tok.set(b.ca, tk);
    per.set(kel, g);
  }
  const hasil: MetaTema[] = [];
  for (const [kel, g] of per) {
    const token: TokenMeta[] = [];
    for (const tk of g.tok.values()) {
      const t = qTok.get(tk.chain, tk.ca) as { symbol: string | null; mcap_usd: number | null; status: string | null; gmgn_json: string | null } | undefined;
      let ath: number | null = null; try { ath = t?.gmgn_json ? ((JSON.parse(t.gmgn_json) as { historyHighestMcap?: number }).historyHighestMcap ?? null) : null; } catch { ath = null; }
      const { handles: _h, ...sisa } = tk;
      token.push({ ...sisa, simbol: tk.simbol === "?" ? (t?.symbol ?? "?") : tk.simbol, mcapKini: t?.mcap_usd ?? null, status: t?.status ?? null, kaliAth: ath && tk.mcapPertama ? ath / tk.mcapPertama : null });
    }
    token.sort((a, b) => b.nAlert - a.nAlert || b.nHandle - a.nHandle);
    const kecil = token.filter((t) => chainLive.has(t.chain) && t.status !== "RUGGED" && (t.mcapKini ?? t.mcapPertama ?? Infinity) <= cfg.mcapKecilUsd).sort((a, b) => b.pertama - a.pertama);
    hasil.push({ keluarga: kel, emoji: EMOJI[kel] ?? "🏷️", nToken24j: token.length, nAlert24j: g.n24, nAlert6j: g.n6, nHandle24j: g.handles.size, momentum: Math.round((g.n6 / Math.max(1, g.nPrior / 3)) * 100) / 100, perChain: g.perChain, token: token.slice(0, 12), kecilChainLive: kecil.slice(0, 8) });
  }
  return hasil.sort((a, b) => b.nAlert6j - a.nAlert6j || b.nAlert24j - a.nAlert24j);
}

const usdK = (n: number | null | undefined) => (n === null || n === undefined ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}jt` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);
export function barisMeta(m: MetaTema, lengkap = true): string {
  const chain = Object.entries(m.perChain).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(", ");
  const kepala = `${m.emoji} META ${m.keluarga.toUpperCase()}: ${m.nToken24j} token, ${m.nAlert24j} alert KOL/24j (${m.nAlert6j} dalam 6j, momentum ${m.momentum}×), ${m.nHandle24j} KOL · ${chain}`;
  if (!lengkap) return kepala;
  const top = m.token.slice(0, 6).map((t) => `$${t.simbol} ${t.chain} ${t.nAlert}× ${usdK(t.mcapPertama)}→${usdK(t.mcapKini)}${t.kaliAth ? ` ATH ${t.kaliAth.toFixed(1)}×` : ""}`).join("; ");
  const kecil = m.kecilChainLive.slice(0, 5).map((t) => `$${t.simbol} ${t.chain} ${usdK(t.mcapKini ?? t.mcapPertama)}`).join("; ");
  return `${kepala}\nTeratas: ${top || "-"}\nKecil (≤${usdK(getConfig().metaTema.mcapKecilUsd)}) di chain live/watchlist: ${kecil || "belum ada"}`;
}

/** Job 15 mnt: simpan meta terbaru (kv) dan laporkan meta yang melonjak, sekali per jedaLaporJam per keluarga. */
export async function metaTemaTick(): Promise<void> {
  const cfg = getConfig().metaTema;
  if (!cfg.aktif) return;
  const now = Date.now();
  const meta = hitungMetaTema(getDb(), now);
  kvSetJson("meta_tema_terakhir", { pada: now, meta });
  for (const m of meta) {
    if (m.nAlert6j < cfg.minAlert6j || m.momentum < cfg.minMomentum || m.nToken24j < cfg.minToken24j) continue;
    const kunci = `meta_tema_lapor_${m.keluarga}`;
    const lalu = Number(kvGet(kunci) ?? 0);
    if (now - lalu < cfg.jedaLaporJam * 3_600_000) continue;
    kvSet(kunci, String(now));
    const teks = `${barisMeta(m)}\n${m.kecilChainLive.length ? "Cek CA di dashboard sebelum masuk." : "Belum ada token kecil di chain live — meta ini baru ramai di chain lain."}`;
    logger.info(teks.split("\n")[0]!);
    notify(teks);
    notifySinyal(teks + (m.kecilChainLive[0] ? `\n\`${m.kecilChainLive[0].ca}\`` : ""));
  }
}
