// 🖼 LOGO TOKEN (5 Okt 2026, boss: "kita bisa dapat link untuk gambarnya ini untuk dikirim ke api penerima?").
// Sumber: DexScreener /tokens/v1 (info.imageUrl → CDN cdn.dexscreener.com), 30 CA per permintaan — TANPA GMGN (kuota GMGN untuk sinyal,
// perintah boss 5 Okt). Job `logo-token` (60 dtk): token yang muncul di kartu sinyal / alert KOL (24 jam), thesis (72 jam), performa (7 hari)
// yang belum punya logo → maks 3 permintaan/tick. Tidak ada gambar = url NULL, dicek ulang sesudah 6 jam. API luar menempelkan `logo`.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

const JAM = 3_600_000;
const CHAIN_DS: Record<string, string> = { solana: "solana", bsc: "bsc", base: "base", robinhood: "robinhood" };
export const normCaLogo = (chain: string, ca: string): string => (chain === "solana" ? ca : ca.toLowerCase());

type Pasangan = { baseToken?: { address?: string }; info?: { imageUrl?: string } };
export type AmbilDs = (chain: string, cas: string[]) => Promise<Pasangan[]>;
const ambilDsBawaan: AmbilDs = (chain, cas) => getJson<Pasangan[]>(`https://api.dexscreener.com/tokens/v1/${CHAIN_DS[chain]}/${cas.join(",")}`, { cacheTtlMs: 60_000, retries: 0, timeoutMs: 10_000 }).then((x) => x ?? []);

/** CA yang perlu dicari logonya (belum ada baris, atau tanpa gambar & sudah > 6 jam). */
export function calonLogo(db: Database.Database, now: number, maks: number): Array<{ chain: string; ca: string }> {
  const ada = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const sumber: string[] = [], nilai: unknown[] = [];
  const norm = "CASE WHEN ca LIKE '0x%' THEN lower(ca) ELSE ca END";
  if (ada("kartu_log")) { sumber.push(`SELECT chain, ${norm} ca, pada FROM kartu_log WHERE pada > ? AND ca IS NOT NULL AND chain IS NOT NULL`); nilai.push(now - 24 * JAM); }
  if (ada("kol_alert")) { sumber.push(`SELECT chain, ${norm} ca, pada FROM kol_alert WHERE pada > ? AND ca IS NOT NULL AND chain IS NOT NULL`); nilai.push(now - 24 * JAM); }
  if (ada("thesis_kol")) { sumber.push(`SELECT chain, ${norm} ca, pada FROM thesis_kol WHERE pada > ? AND ca IS NOT NULL AND chain IS NOT NULL`); nilai.push(now - 72 * JAM); }
  if (ada("sinyal_performa")) { sumber.push(`SELECT chain, ca, pada FROM sinyal_performa WHERE pada > ?`); nilai.push(now - 7 * 24 * JAM); }
  if (!sumber.length) return [];
  return db.prepare(`SELECT c.chain, c.ca, MAX(c.pada) terakhir FROM (${sumber.join(" UNION ALL ")}) c
    LEFT JOIN token_logo l ON l.chain = c.chain AND l.ca = c.ca
    WHERE c.chain IN ('solana','bsc','base','robinhood') AND (l.ca IS NULL OR (l.url IS NULL AND l.dicek_pada < ?))
    GROUP BY c.chain, c.ca ORDER BY terakhir DESC LIMIT ?`).all(...nilai, now - 6 * JAM, maks) as Array<{ chain: string; ca: string }>;
}

/** Job `logo-token`: maks `maksPermintaan` × 30 CA per tick (terbaru dulu). */
export async function logoTokenTick(now = Date.now(), ambil: AmbilDs = ambilDsBawaan, maksPermintaan = 3, db: Database.Database = getDb()): Promise<number> {
  const calon = calonLogo(db, now, maksPermintaan * 30);
  if (!calon.length) return 0;
  const simpan = db.prepare("INSERT INTO token_logo (chain, ca, url, dicek_pada) VALUES (?, ?, ?, ?) ON CONFLICT(chain, ca) DO UPDATE SET url = COALESCE(excluded.url, token_logo.url), dicek_pada = excluded.dicek_pada");
  let n = 0, permintaan = 0;
  for (const chain of [...new Set(calon.map((c) => c.chain))]) {
    const cas = calon.filter((c) => c.chain === chain).map((c) => c.ca);
    for (let i = 0; i < cas.length && permintaan < maksPermintaan; i += 30) {
      const potong = cas.slice(i, i + 30);
      permintaan++;
      let pasangan: Pasangan[];
      try { pasangan = await ambil(chain, potong); } catch (err) { logger.debug({ err: String(err), chain }, "logo token: DexScreener gagal"); continue; } // gagal ≠ tanpa gambar
      const url = new Map<string, string>();
      for (const p of pasangan) {
        const a = p.baseToken?.address, img = p.info?.imageUrl;
        if (a && img && /^https:\/\//.test(img) && !url.has(normCaLogo(chain, a))) url.set(normCaLogo(chain, a), img);
      }
      db.transaction(() => { for (const ca of potong) { simpan.run(chain, ca, url.get(ca) ?? null, now); if (url.has(ca)) n++; } })();
    }
  }
  return n;
}

/** Pencari logo untuk satu jawaban API (memo per panggilan). null = belum/tidak ada. */
export function pencariLogo(db: Database.Database = getDb()): (chain: string | null | undefined, ca: string | null | undefined) => string | null {
  const ada = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'token_logo'").get();
  if (!ada) return () => null;
  const st = db.prepare("SELECT url FROM token_logo WHERE chain = ? AND ca = ?");
  const memo = new Map<string, string | null>();
  return (chain, ca) => {
    if (!chain || !ca) return null;
    const k = chain + "|" + normCaLogo(chain, ca);
    if (!memo.has(k)) memo.set(k, (st.get(chain, normCaLogo(chain, ca)) as { url: string | null } | undefined)?.url ?? null);
    return memo.get(k)!;
  };
}
