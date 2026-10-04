// LEAK.ME — Crypto KOL Tracker (user 12 Sep 2026: "t.me/leakmealpha coba kamu pelajari dan gunakan… agar dapat token bagus").
// Channel memantau akun X para KOL: saat banyak KOL yang dilacak mem-follow akun proyek baru, ia memposting
//   "NEW PROJECT: @inuapple launched $INU today on Robinhood Chain. It trades as an INU/AAPL pool … 7 KOLs we track followed in the last 24h."
// Ini sinyal ATENSI (lapisan pertama alur trenching user: Attention → Catalyst → Flow → Structure → Entry), datang SEBELUM alert beli
// KOL: FLYBRAIN (47×) dan INU (39×) muncul di sini lebih dulu. Pesan TIDAK memuat CA → simbol + chain dipetakan ke token lewat DB
// lalu DexScreener. Token yang terpetakan: dicatat ke buku sinyal (sumber "leakme" → hasil 1/6/24 jam otomatis), dimasukkan ke
// watchlist runner tier 1, ditandai kv leakme_<tokenId> (konfluensi untuk kartu/saran), dan dikirim ke chat sinyal bila labelnya
// NEW PROJECT/LIVE CAMPAIGN/PRE-LAUNCH dengan ≥ minKol KOL dan mcap masih kecil. Pesan masuk lewat sesi Telegram user (chatCatatSaja).
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress, getTokenById, upsertToken, type TokenRow } from "../db/repos.js";
import { searchPairs } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { catatSinyal } from "./sinyal.js";
import { pantauTokenManual } from "./cekToken.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export interface PesanLeakMe { label: string | null; handleX: string | null; simbol: string | null; chain: string | null; nKol: number | null; pair: string | null }

const PETA_CHAIN: Array<[RegExp, string]> = [
  [/robinhood/i, "robinhood"], [/\bsolana\b|pump\.fun|raydium|meteora/i, "solana"], [/\bbase\b(?! rate)/i, "base"],
  [/\bbnb\b|\bbsc\b|four\.meme|pancakeswap/i, "bsc"], [/\bethereum\b|\bmainnet\b/i, "ethereum"],
];
// bukan simbol token (saham ter-tokenisasi sebagai quote, singkatan umum)
const BUKAN_SIMBOL = new Set(["NVDA", "TSLA", "GME", "SPY", "AAPL", "AMZN", "GOOGL", "SPCX", "MSFT", "META", "ETH", "WETH", "SOL", "USDC", "USDT", "BNB", "BTC", "WBNB",
  "KOL", "KOLS", "CBO", "CEO", "CTO", "CFO", "AI", "NFT", "DEX", "LP", "V2", "V3", "V4", "APY", "APR", "TVL", "IPO", "ETF", "DAO", "USD", "ATH", "FDV", "MC", "OG", "CA", "UI", "API"]);
const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usdFmt = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

/** Urai satu pesan leak.me. Mengembalikan null bila bukan pos berlabel (mis. pesan admin). */
export function urutkanPesanLeakMe(teks: string): PesanLeakMe | null {
  const t = teks.replace(/\[(@[A-Za-z0-9_]+)\]\([^)]*\)/g, "$1").trim();   // "[@x](url)" → "@x"
  const label = t.match(/^([A-Z][A-Z'’ ]{2,24}?):\s/)?.[1]?.replace(/’/g, "'").trim() ?? null;
  if (!label) return null;
  const handleX = t.match(/@([A-Za-z0-9_]{2,32})/)?.[1] ?? null;
  const nKolTeks = t.match(/(\d+)\s+KOLs?\s+we\s+track\s+followed/i)?.[1];
  const nKol = nKolTeks ? Number(nKolTeks) : null;
  let chain: string | null = null;
  for (const [re, c] of PETA_CHAIN) if (re.test(t)) { chain = c; break; }
  const pair = t.match(/\b([A-Za-z0-9]{2,15})\/([A-Za-z0-9]{2,8})\b/)?.[0] ?? null;
  const kandidat: string[] = [];
  for (const m of t.matchAll(/\$([A-Za-z][A-Za-z0-9]{1,14})\b/g)) kandidat.push(m[1]!);
  const trading = t.match(/\b([A-Z0-9]{2,15})\s+is\s+(?:trading|live)\s+now/);
  if (trading) kandidat.push(trading[1]!);
  const launched = t.match(/launched\s+\$?([A-Z][A-Z0-9]{1,14})\b/);
  if (launched) kandidat.push(launched[1]!);
  if (pair) kandidat.push(pair.split("/")[0]!);
  const simbol = kandidat.map((s) => s.replace(/^\$/, "")).find((s) => !BUKAN_SIMBOL.has(s.toUpperCase())) ?? null;
  return { label, handleX, simbol, chain, nKol, pair };
}

/** Petakan simbol (+chain bila diketahui) ke token: DB dulu (token muda, likuiditas terbesar), lalu DexScreener. */
export async function petakanSimbol(simbol: string, chain: string | null, umurMaksHari: number, chains: string[]): Promise<TokenRow | null> {
  const db = getDb();
  const batas = Date.now() - umurMaksHari * 86400e3;
  const daftarChain = chain ? [chain] : chains;
  const marks = daftarChain.map(() => "?").join(",");
  const row = db.prepare(`SELECT id FROM tokens WHERE upper(symbol) = upper(?) AND chain IN (${marks}) AND status <> 'RUGGED' AND (pair_created_at IS NULL OR pair_created_at > ?) ORDER BY COALESCE(liquidity_usd, 0) DESC LIMIT 1`)
    .get(simbol, ...daftarChain, batas) as { id: number } | undefined;
  if (row) return getTokenById(row.id) ?? null;
  try {
    const hasil = await searchPairs(simbol);
    const cocok = hasil.filter((h) => (h.symbol ?? "").toUpperCase() === simbol.toUpperCase() && daftarChain.includes(h.chain) && (h.pairCreatedAt === undefined || h.pairCreatedAt > batas) && (h.liquidityUsd ?? 0) >= 1_000)
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
    if (cocok[0]) return upsertToken({ ...cocok[0], source: "leakme" }) ?? getTokenByAddress(cocok[0].chain, cocok[0].address) ?? null;
  } catch (err) { logger.debug({ err: String(err) }, "leak.me: DexScreener search gagal"); }
  return null;
}

function kursorAwal(db: Database.Database): number {
  const v = kvGet("leakme_kursor_dm");
  if (v !== null) return Number(v);
  const m = (db.prepare("SELECT max(id) m FROM dm_pantau").get() as { m: number | null }).m ?? 0;
  kvSet("leakme_kursor_dm", String(m)); return m;
}

/** Job 60 dtk: simpan pos baru dari dm_pantau, petakan simbol → token, catat sinyal, watchlist, kartu. */
export async function leakMeTick(): Promise<void> {
  const cfg = getConfig().leakMe;
  if (!cfg.aktif) return;
  const db = getDb();
  const now = Date.now();
  // 1) pos baru
  const k = kursorAwal(db);
  const baris = db.prepare("SELECT id, pada, msg_id, teks FROM dm_pantau WHERE id > ? AND dari LIKE ? ORDER BY id LIMIT 200").all(k, `${cfg.chat}%`) as Array<{ id: number; pada: number; msg_id: number | null; teks: string | null }>;
  let maks = k;
  const ins = db.prepare("INSERT OR IGNORE INTO leakme_sinyal (pada, dm_id, msg_id, label, handle_x, simbol, chain, n_kol, pair, teks, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let baru = 0;
  for (const r of baris) {
    maks = Math.max(maks, r.id);
    const p = r.teks ? urutkanPesanLeakMe(r.teks) : null;
    if (!p) continue;
    const res = ins.run(r.pada, r.id, r.msg_id, p.label, p.handleX, p.simbol, p.chain, p.nKol, p.pair, (r.teks ?? "").slice(0, 1500), p.simbol ? "baru" : "tanpa_simbol");
    if (res.changes > 0) baru++;
  }
  const semua = (db.prepare("SELECT max(id) m FROM dm_pantau").get() as { m: number | null }).m ?? 0;
  kvSet("leakme_kursor_dm", String(Math.max(maks, semua)));
  if (baru) logger.info(`leak.me: ${baru} pos baru disimpan`);
  // 2) pemetaan (ulangi sampai 6 jam; DexScreener ≤ 1 panggilan/dtk)
  const tunggu = db.prepare("SELECT * FROM leakme_sinyal WHERE status = 'baru' AND pada > ? ORDER BY pada DESC LIMIT 12").all(now - 6 * 3600e3) as Array<{ id: number; pada: number; label: string | null; handle_x: string | null; simbol: string; chain: string | null; n_kol: number | null; pair: string | null }>;
  for (const s of tunggu) {
    let token: TokenRow | null = null;
    try { token = await petakanSimbol(s.simbol, s.chain, cfg.umurMaksHari, cfg.chains); } catch { token = null; }
    if (!token) { db.prepare("UPDATE leakme_sinyal SET diproses_pada = ? WHERE id = ?").run(now, s.id); await new Promise((r) => setTimeout(r, 1100)); continue; }
    db.prepare("UPDATE leakme_sinyal SET token_id = ?, ca = ?, chain = ?, status = 'terpetakan', diproses_pada = ? WHERE id = ?").run(token.id, token.address, token.chain, now, s.id);
    try { catatSinyal({ tokenId: token.id, sumber: "leakme", kekuatan: s.n_kol ?? null, detail: `${s.label ?? "?"} @${s.handle_x ?? "?"} (${s.n_kol ?? "?"} KOL follow)` }); } catch { /* buku sinyal opsional */ }
    kvSetJson(`leakme_${token.id}`, { pada: s.pada, label: s.label, handleX: s.handle_x, nKol: s.n_kol, pair: s.pair });
    if (cfg.pantauWatchlist) { try { await pantauTokenManual(token.address, token.chain, "leakme"); } catch { /* chain di luar watchlist */ } }
    const layakKirim = (s.n_kol ?? 0) >= cfg.minKol && cfg.labelKirim.some((l) => (s.label ?? "").toUpperCase().startsWith(l.toUpperCase())) && ((token.mcap_usd ?? 0) === 0 || (token.mcap_usd ?? 0) <= cfg.mcapMaksUsd);
    const kunciKirim = `leakme_kirim_${token.id}`;
    if (layakKirim && now - Number(kvGet(kunciKirim) ?? 0) > 12 * 3600e3) {
      kvSet(kunciKirim, String(now));
      const umurJam = token.pair_created_at ? Math.round((now - token.pair_created_at) / 3600e3) : null;
      const teks = `🕵️ leak.me ${s.label}: $${token.symbol ?? s.simbol} (${token.chain}) — ${s.n_kol} KOL follow @${s.handle_x ?? "?"} dalam 24 jam.\n` +
        `MC ${usdFmt(token.mcap_usd)} · liq ${usdFmt(token.liquidity_usd)}${umurJam !== null ? ` · umur ${umurJam} jam` : ""}${s.pair ? ` · ${s.pair}` : ""}\n` +
        `Sinyal atensi, BELUM ada beli KOL — cek CA dulu.\n\`${token.address}\`\nhttps://gmgn.ai/${gmgnPath(token.chain)}/token/${REF_GMGN}_${token.address}${s.handle_x ? `\nhttps://x.com/${s.handle_x}` : ""}`;
      notify(teks); notifySinyal(teks);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  // 3) kedaluwarsa
  db.prepare("UPDATE leakme_sinyal SET status = 'tidak_ketemu' WHERE status = 'baru' AND pada <= ?").run(now - 6 * 3600e3);
}

export interface BarisLeakMe { pada: number; label: string | null; handleX: string | null; simbol: string | null; chain: string | null; nKol: number | null; status: string; tokenId: number | null; ca: string | null; mcapKini: number | null; hasil1j: number | null; hasil6j: number | null; hasil24j: number | null }
/** Daftar pos leak.me N jam terakhir + hasil harga dari buku sinyal (sumber leakme). */
export function daftarLeakMe(jam = 24, db: Database.Database = getDb()): BarisLeakMe[] {
  const rows = db.prepare(`SELECT l.pada, l.label, l.handle_x, l.simbol, l.chain, l.n_kol, l.status, l.token_id, l.ca, t.mcap_usd,
      (SELECT hasil_1j FROM sinyal s WHERE s.token_id = l.token_id AND s.sumber = 'leakme' ORDER BY s.pada DESC LIMIT 1) h1,
      (SELECT hasil_6j FROM sinyal s WHERE s.token_id = l.token_id AND s.sumber = 'leakme' ORDER BY s.pada DESC LIMIT 1) h6,
      (SELECT hasil_24j FROM sinyal s WHERE s.token_id = l.token_id AND s.sumber = 'leakme' ORDER BY s.pada DESC LIMIT 1) h24
    FROM leakme_sinyal l LEFT JOIN tokens t ON t.id = l.token_id WHERE l.pada > ? ORDER BY l.pada DESC LIMIT 200`).all(Date.now() - jam * 3600e3) as Array<Record<string, unknown>>;
  return rows.map((r) => ({ pada: Number(r.pada), label: (r.label as string) ?? null, handleX: (r.handle_x as string) ?? null, simbol: (r.simbol as string) ?? null, chain: (r.chain as string) ?? null, nKol: (r.n_kol as number) ?? null, status: String(r.status), tokenId: (r.token_id as number) ?? null, ca: (r.ca as string) ?? null, mcapKini: (r.mcap_usd as number) ?? null, hasil1j: (r.h1 as number) ?? null, hasil6j: (r.h6 as number) ?? null, hasil24j: (r.h24 as number) ?? null }));
}

export function ringkasLeakMe(jam = 24): string {
  const rows = daftarLeakMe(jam);
  if (!rows.length) return `🕵️ leak.me: belum ada pos dalam ${jam} jam (channel @${getConfig().leakMe.chat} harus ada di akun Telegram bot).`;
  const kali = (v: number | null) => (v === null ? "-" : `${v.toFixed(2)}×`);
  const baris = rows.slice(0, 25).map((r) => `• ${new Date(r.pada).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} ${r.label ?? "?"} $${r.simbol ?? "?"} ${r.chain ?? ""} ${r.nKol ?? "?"} KOL${r.status === "terpetakan" ? ` → MC ${usdFmt(r.mcapKini)} | 1j ${kali(r.hasil1j)} 6j ${kali(r.hasil6j)} 24j ${kali(r.hasil24j)}` : ` (${r.status})`}`);
  const terpetakan = rows.filter((r) => r.status === "terpetakan"), dinilai = terpetakan.filter((r) => r.hasil24j !== null);
  const naik = dinilai.filter((r) => (r.hasil24j ?? 0) >= 1.43).length;
  return `🕵️ leak.me ${jam} jam: ${rows.length} pos, ${terpetakan.length} terpetakan ke CA, dinilai 24j ${dinilai.length}, naik ≥43% ${naik}\n${baris.join("\n")}`;
}
