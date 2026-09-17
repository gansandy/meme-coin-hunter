// ============================================================================
// PAPAN FEE CLAWRENA / CLAWPUMP (17 Sep 2026) — NARASI "PENDAPATAN FEE + BUYBACK".
//
// Pemilik menunjukkan tweet KOL Indonesia @Andri_Snnn ("$PUMPRPG maxi") yang memamerkan papan Clawrena:
// proyek diperingkat menurut FEE YANG DIHASILKAN + BUYBACK SOL, bukan menurut hype — #1 SelfMade by SP3ND
// $MADE (1.397 SOL fee / 119 SOL buyback), #2 Ansem.tips $TIPANSEM, #3 Agent Heights $AHTS, #4 PUMP.RPG
// $PUMPRPG, #5 MarketBubbleSearch $MBS, #6 Shinjuku $SHINJUKU; @yizhuosol menimpali "$MADE on TOP".
//
// SUMBER PUBLIK (diuji 17 Sep 2026, tanpa login & tanpa kunci): https://clawpump.tech/analytics — halaman SSR
// Next.js yang MEMUAT data lengkap per proyek di payload React Flight (mint, symbol, xHandle, grossFeesSol,
// platformFeesSol, buybackSol, volumeSol/Usd, volume24hUsd, firstFeeAt/lastFeeAt). Endpoint JSON resmi TIDAK ada
// (/api/leaderboard, /api/projects → 404), jadi parser mengurai payload halaman dan sengaja gagal-diam bila
// bentuk halaman berubah.
//
// PENGUMPUL MURNI: satu baris per proyek per tick di tabel `clawrena_fee`. Tidak membuka posisi, tidak mengirim
// kartu. Nilainya untuk Ledger Tesis: bukti "pendapatan nyata" yang bisa dibaca mesin, bukan klaim di tweet.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

export interface ProyekClawrena {
  mint: string;
  symbol: string | null;
  projectName: string | null;
  xHandle: string | null;
  grossFeesSol: number | null;
  platformFeesSol: number | null;
  buybackSol: number | null;
  buybackUsd: number | null;
  volumeSol: number | null;
  volumeUsd: number | null;
  volume24hUsd: number | null;
  collections: number | null;
  firstFeeAt: number | null;
  lastFeeAt: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const teks = (v: unknown): string | null => { const s = String(v ?? "").trim(); return s && s !== "null" ? s.slice(0, 80) : null; };
const waktu = (v: unknown): number | null => { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? t : null; };

/**
 * Susun ulang payload React Flight dari HTML SSR: semua potongan `self.__next_f.push([1,"…"])` disambung
 * (tiap potongan adalah literal string JSON, jadi JSON.parse sekaligus melepas escape).
 */
export function gabungFlight(html: string): string {
  let out = "";
  for (const m of String(html ?? "").matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { out += JSON.parse(m[1]!) as string; } catch { /* potongan rusak dilewati */ }
  }
  return out;
}

/** Ambil array JSON yang seimbang kurungnya mulai dari `"<kunci>":[`. */
function arrayDariKunci(teksPanjang: string, kunci: string): unknown[] | null {
  const j = teksPanjang.indexOf(`"${kunci}":[`);
  if (j < 0) return null;
  const mulai = teksPanjang.indexOf("[", j);
  let dalam = 0, dalamString = false, lolos = false;
  for (let k = mulai; k < teksPanjang.length; k++) {
    const c = teksPanjang[k]!;
    if (lolos) { lolos = false; continue; }
    if (c === "\\") { lolos = true; continue; }
    if (c === '"') { dalamString = !dalamString; continue; }
    if (dalamString) continue;
    if (c === "[") dalam++;
    else if (c === "]") { dalam--; if (dalam === 0) { try { return JSON.parse(teksPanjang.slice(mulai, k + 1)) as unknown[]; } catch { return null; } } }
  }
  return null;
}

/** HTML halaman analytics → daftar proyek, urut fee kotor menurun. Kembalikan [] bila bentuk halaman berubah. */
export function uraiAnalytics(html: string): ProyekClawrena[] {
  const flight = gabungFlight(html);
  const arr = arrayDariKunci(flight, "projects") ?? arrayDariKunci(html, "projects");
  if (!arr) return [];
  const out: ProyekClawrena[] = [];
  for (const x of arr) {
    const o = x as Record<string, unknown>;
    const mint = teks(o.mint);
    if (!mint || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) continue;
    out.push({
      mint, symbol: teks(o.symbol), projectName: teks(o.projectName), xHandle: teks(o.xHandle),
      grossFeesSol: num(o.grossFeesSol), platformFeesSol: num(o.platformFeesSol),
      buybackSol: num(o.buybackSol), buybackUsd: num(o.buybackUsd),
      volumeSol: num(o.volumeSol), volumeUsd: num(o.volumeUsd), volume24hUsd: num(o.volume24hUsd),
      collections: num(o.collections), firstFeeAt: waktu(o.firstFeeAt), lastFeeAt: waktu(o.lastFeeAt),
    });
  }
  out.sort((a, b) => (b.grossFeesSol ?? 0) - (a.grossFeesSol ?? 0));
  return out;
}

export function simpanClawrena(db: Database.Database, proyek: ProyekClawrena[], ts: number): number {
  const ins = db.prepare(
    `INSERT OR IGNORE INTO clawrena_fee (ts, mint, symbol, project_name, x_handle, peringkat, gross_fees_sol,
       platform_fees_sol, buyback_sol, buyback_usd, volume_sol, volume_usd, volume24h_usd, collections, first_fee_at, last_fee_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let n = 0;
  const tx = db.transaction(() => {
    proyek.forEach((p, i) => {
      n += ins.run(ts, p.mint, p.symbol, p.projectName, p.xHandle, i + 1, p.grossFeesSol, p.platformFeesSol,
        p.buybackSol, p.buybackUsd, p.volumeSol, p.volumeUsd, p.volume24hUsd, p.collections, p.firstFeeAt, p.lastFeeAt).changes;
    });
  });
  tx.immediate();
  return n;
}

export async function clawrenaTick(): Promise<void> {
  const cfg = getConfig().clawrena;
  const db = getDb();
  try {
    const res = await fetch(cfg.url, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(cfg.timeoutDetik * 1000) });
    if (!res.ok) { logger.warn(`clawrena: HTTP ${res.status}`); return; }
    const proyek = uraiAnalytics(await res.text());
    if (proyek.length === 0) { logger.warn("clawrena: payload tidak terbaca (bentuk halaman berubah?)"); return; }
    const ts = Math.floor(Date.now() / (cfg.intervalMenit * 60_000)) * cfg.intervalMenit * 60_000;
    const n = simpanClawrena(db, proyek, ts);
    logger.info(`clawrena: ${proyek.length} proyek, ${n} baris baru — teratas ${proyek.slice(0, 3).map((p) => `$${p.symbol ?? "?"} ${Math.round(p.grossFeesSol ?? 0)} SOL`).join(", ")}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "clawrena gagal");
  }
}

/** Baris terbaru per mint (dipakai Ledger Tesis sebagai bukti pendapatan nyata). */
export function feeTerbaru(db: Database.Database = getDb(), sejak = Date.now() - 7 * 86_400_000): Map<string, { symbol: string | null; projectName: string | null; xHandle: string | null; peringkat: number | null; feeSol: number | null; buybackSol: number | null; vol24Usd: number | null; ts: number }> {
  const out = new Map<string, { symbol: string | null; projectName: string | null; xHandle: string | null; peringkat: number | null; feeSol: number | null; buybackSol: number | null; vol24Usd: number | null; ts: number }>();
  try {
    const rows = db.prepare(
      `SELECT mint, symbol, project_name, x_handle, peringkat, gross_fees_sol, buyback_sol, volume24h_usd, ts
       FROM clawrena_fee WHERE ts > ? ORDER BY ts`,
    ).all(sejak) as Array<{ mint: string; symbol: string | null; project_name: string | null; x_handle: string | null; peringkat: number | null; gross_fees_sol: number | null; buyback_sol: number | null; volume24h_usd: number | null; ts: number }>;
    for (const r of rows) out.set(r.mint, { symbol: r.symbol, projectName: r.project_name, xHandle: r.x_handle, peringkat: r.peringkat, feeSol: r.gross_fees_sol, buybackSol: r.buyback_sol, vol24Usd: r.volume24h_usd, ts: r.ts });
  } catch { /* tabel belum ada */ }
  return out;
}
