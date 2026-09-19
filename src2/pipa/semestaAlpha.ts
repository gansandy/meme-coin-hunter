// SEMESTA ALPHA BERSAMA (Pipa Fase 1, 19 Sep 2026).
//
// Bagian 1 = `semestaRencana` yang DIPINDAH apa adanya dari `belajar/penulisRencana.ts` (PR-1 beku: isi fungsi
// tidak diubah satu karakter pun; penulisRencana mengekspor ulang). Bagian 2 = pembaca sumber per KELUARGA untuk
// tabel `pipa_alpha`. Semua query memakai kolom apa adanya — TIDAK ADA `lower(kolom)`; huruf kecil di memori.
import type Database from "better-sqlite3";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

// ═══════════════════════════ 1. Semesta penulis rencana (pindahan, tidak diubah) ═══════════════════════════

export type SumberAlpha = "kol" | "trending" | "semesta30" | "xsebut" | "tesis" | "badi";

export interface KandidatRencana {
  tokenId: number | null; chain: string; ca: string; symbol: string | null;
  sumber: SumberAlpha[]; sumberPertama: SumberAlpha; pertamaPada: number;
}

/**
 * Semesta penulis rencana: token yang muncul di ≥ 1 sumber alpha KITA dalam `jamSumber` jam terakhir.
 * Beda dari `semestaBd`: tidak ada batas umur token (rencana justru berguna untuk bekas runner), dan
 * `semesta30` + `tesis_ledger` ikut dibaca. Semua query memakai kolom apa adanya — TIDAK ADA `lower(kolom)`
 * pada kolom tanpa indeks (perbandingan huruf kecil dilakukan di memori).
 */
export function semestaRencana(db: Database.Database, chain: string, kini: number, jamSumber: number, maks = 300): KandidatRencana[] {
  const peta = new Map<string, { sumber: Set<SumberAlpha>; pertama: SumberAlpha; pada: number }>();
  const tambah = (ca: string | null | undefined, s: SumberAlpha, pada: number): void => {
    if (!ca || typeof ca !== "string") return;
    const k = ca.toLowerCase();
    const a = peta.get(k);
    if (!a) { peta.set(k, { sumber: new Set([s]), pertama: s, pada }); return; }
    a.sumber.add(s);
    if (pada < a.pada) { a.pertama = s; a.pada = pada; }
  };
  const q = <T>(sql: string, ...a: unknown[]): T[] => aman(() => db.prepare(sql).all(...(a as never[])) as T[], []);
  const dari = kini - jamSumber * 3600e3;

  for (const r of q<{ ca: string; pada: number }>("SELECT ca, pada FROM kol_alert WHERE arah = 'beli' AND chain = ? AND pada >= ? AND pada <= ?", chain, dari, kini)) tambah(r.ca, "kol", r.pada);
  for (const r of q<{ ca: string; ts: number }>("SELECT ca, ts FROM dex_trending WHERE chain = ? AND ts >= ? AND ts <= ?", chain, dari, kini)) tambah(r.ca, "trending", r.ts);
  if (adaTabel(db, "semesta30")) for (const r of q<{ ca: string; masuk_pada: number }>("SELECT ca, masuk_pada FROM semesta30 WHERE chain = ? AND diperbarui_pada >= ? AND masuk_pada <= ?", chain, dari, kini)) tambah(r.ca, "semesta30", r.masuk_pada);
  if (adaTabel(db, "tesis_ledger")) for (const r of q<{ ca: string; pada: number }>("SELECT ca, pada FROM tesis_ledger WHERE chain = ? AND pada >= ? AND pada <= ?", chain, dari, kini)) tambah(r.ca, "tesis", r.pada);
  if (adaTabel(db, "x_sebut")) {
    for (const r of q<{ ca_json: string; waktu: number }>("SELECT ca_json, waktu FROM x_sebut WHERE waktu >= ? AND waktu <= ?", dari, kini)) {
      const d = aman(() => JSON.parse(r.ca_json) as unknown, null);
      if (Array.isArray(d)) for (const ca of d) tambah(typeof ca === "string" ? ca : null, "xsebut", r.waktu);
    }
  }
  if (adaTabel(db, "badi_pesan")) {
    for (const r of q<{ ca_json: string; pada_pesan: number }>("SELECT ca_json, pada_pesan FROM badi_pesan WHERE backfill = 0 AND pada_pesan >= ? AND pada_pesan <= ? AND ca_json IS NOT NULL", dari, kini)) {
      const d = aman(() => JSON.parse(r.ca_json) as unknown, null);
      if (Array.isArray(d)) for (const ca of d) tambah(typeof ca === "string" ? ca : null, "badi", r.pada_pesan);
    }
  }

  const qTok = db.prepare("SELECT id, address, symbol FROM tokens WHERE chain = ? AND address = ? COLLATE NOCASE LIMIT 1");
  const out: KandidatRencana[] = [];
  for (const [ca, a] of peta) {
    const t = aman(() => qTok.get(chain, ca) as { id: number; address: string; symbol: string | null } | undefined, undefined);
    out.push({ tokenId: t?.id ?? null, chain, ca: t?.address ?? ca, symbol: t?.symbol ?? null, sumber: [...a.sumber], sumberPertama: a.pertama, pertamaPada: a.pada });
    if (out.length >= maks) break;
  }
  // Prioritas: jumlah sumber alpha terbanyak lebih dulu (MAJOR fib baru diketahui sesudah rencana ditulis).
  return out.sort((x, y) => y.sumber.length - x.sumber.length || y.pertamaPada - x.pertamaPada);
}


// ═══════════════════════════ 2. Pembaca sumber per KELUARGA (untuk `pipa_alpha`) ═══════════════════════════

/** A = beli nyata trader/KOL · B = sebutan/atensi KOL · C = pasar · D = grup (MEMEBADI + kartu rencana bot). */
export type KeluargaAlpha = "A" | "B" | "C" | "D";

export type NamaSumberPipa =
  | "kol_alert" | "gmgn_sinyal" | "wallet" | "thesis_kol"          // A
  | "kol_call" | "leakme" | "tesis_ledger"                          // B
  | "dex_trending" | "semesta30"                                     // C  (TODO Fase 1b: penemuan & arc radar — lihat catatan)
  | "badi_call" | "badi_plan" | "rencana_bot";                       // D

export const KELUARGA_SUMBER: Record<NamaSumberPipa, KeluargaAlpha> = {
  kol_alert: "A", gmgn_sinyal: "A", wallet: "A", thesis_kol: "A",
  kol_call: "B", leakme: "B", tesis_ledger: "B",
  dex_trending: "C", semesta30: "C",
  badi_call: "D", badi_plan: "D", rencana_bot: "D",
};

/** Satu penampakan token di satu sumber. `handle`/`usd`/`tanda` hanya diisi bila sumbernya memang punya. */
export interface JejakAlpha {
  ca: string; sumber: NamaSumberPipa; keluarga: KeluargaAlpha; pada: number;
  handle: string | null; usd: number | null; symbol: string | null;
  /** penanda apa adanya dari sumber: mis. "call_grade_a", kanal badi. */
  tanda: string | null;
}

/**
 * Baca SEMUA sumber alpha satu chain dalam jendela [kini − jam, kini]. Hanya query berindeks waktu / kecil:
 *  - TODO (Fase 1b): `penemuan` (tokens.first_seen_at) dan radar Arc (`arc_pool.pada_lahir`) TIDAK punya indeks
 *    waktu → sengaja TIDAK dibaca di sini agar tidak memindai tabel penuh tiap tick di server 1 core. Token Arc
 *    tetap masuk lewat `dex_trending` (Gecko). Tambahkan sesudah ada indeks.
 *  - `wallet_play` juga tanpa indeks waktu → keluarga A sisi wallet dibaca dari tabel `sinyal` (idx pada).
 */
export function bacaJejakAlpha(db: Database.Database, chain: string, kini: number, jam: number): JejakAlpha[] {
  return bacaJejakAlphaRinci(db, chain, kini, jam).jejak;
}

export interface GalatSumber { sumber: string; pesan: string }

/**
 * Sama dengan `bacaJejakAlpha`, tetapi kueri yang GAGAL dilaporkan di `galat` — "kueri gagal" TIDAK BOLEH terlihat
 * sama dengan "sumber tidak punya token" (review PM 19 Sep). Pemanggil mencatatnya ke `pipa_galat`.
 */
export function bacaJejakAlphaRinci(db: Database.Database, chain: string, kini: number, jam: number): { jejak: JejakAlpha[]; galat: GalatSumber[] } {
  const dari = kini - jam * 3600e3;
  const out: JejakAlpha[] = [];
  const galat: GalatSumber[] = [];
  const q = <T>(sql: string, ...a: unknown[]): T[] => {
    try { return db.prepare(sql).all(...(a as never[])) as T[]; }
    catch (err) { galat.push({ sumber: sql.match(/FROM\s+(\w+)/i)?.[1] ?? "?", pesan: String(err instanceof Error ? err.message : err).slice(0, 200) }); return []; }
  };
  const t = (ca: unknown, sumber: NamaSumberPipa, pada: number, x: Partial<JejakAlpha> = {}): void => {
    if (typeof ca !== "string" || ca.length < 20 || !Number.isFinite(pada)) return;
    out.push({ ca, sumber, keluarga: KELUARGA_SUMBER[sumber], pada, handle: x.handle ?? null, usd: x.usd ?? null, symbol: x.symbol ?? null, tanda: x.tanda ?? null });
  };

  // ── A. beli nyata ──
  if (adaTabel(db, "kol_alert")) for (const r of q<{ ca: string; pada: number; handle: string; size_usd: number | null; symbol: string | null }>(
    "SELECT ca, pada, handle, size_usd, symbol FROM kol_alert WHERE arah = 'beli' AND chain = ? AND pada >= ? AND pada <= ?", chain, dari, kini)) t(r.ca, "kol_alert", r.pada, { handle: r.handle, usd: r.size_usd, symbol: r.symbol });
  if (adaTabel(db, "sinyal")) for (const r of q<{ ca: string; pada: number; sumber: string; symbol: string | null; kekuatan: number | null }>(
    `SELECT t.address ca, s.pada, s.sumber, t.symbol, s.kekuatan FROM sinyal s JOIN tokens t ON t.id = s.token_id
      WHERE s.pada >= ? AND s.pada <= ? AND t.chain = ?`, dari, kini, chain)) {
    if (r.sumber === "gmgn-signal") t(r.ca, "gmgn_sinyal", r.pada, { symbol: r.symbol });
    else if (r.sumber.startsWith("wallet") || r.sumber.startsWith("fw")) t(r.ca, "wallet", r.pada, { symbol: r.symbol, tanda: r.sumber });
  }
  if (adaTabel(db, "thesis_kol")) for (const r of q<{ ca: string; pada: number; handle: string; bag_usd: number | null; symbol: string | null }>(
    "SELECT ca, pada, handle, bag_usd, symbol FROM thesis_kol WHERE pada >= ? AND pada <= ? AND chain = ? AND ca IS NOT NULL", dari, kini, chain)) t(r.ca, "thesis_kol", r.pada, { handle: r.handle, usd: r.bag_usd, symbol: r.symbol });

  // ── B. atensi KOL ──
  if (adaTabel(db, "kol_call")) for (const r of q<{ ca: string; waktu: number; handle: string; ticker: string | null }>(
    "SELECT ca, waktu, handle, ticker FROM kol_call WHERE waktu >= ? AND waktu <= ? AND backfill = 0 AND chain = ? AND ca IS NOT NULL", dari, kini, chain)) t(r.ca, "kol_call", r.waktu, { handle: r.handle, symbol: r.ticker });
  if (adaTabel(db, "leakme_sinyal")) for (const r of q<{ ca: string; pada: number; handle_x: string | null; simbol: string | null }>(
    "SELECT ca, pada, handle_x, simbol FROM leakme_sinyal WHERE pada >= ? AND pada <= ? AND chain = ? AND ca IS NOT NULL", dari, kini, chain)) t(r.ca, "leakme", r.pada, { handle: r.handle_x, symbol: r.simbol });
  if (adaTabel(db, "tesis_ledger")) for (const r of q<{ ca: string; pada: number }>(
    "SELECT ca, pada FROM tesis_ledger WHERE pada >= ? AND pada <= ? AND chain = ?", dari, kini, chain)) t(r.ca, "tesis_ledger", r.pada);

  // ── C. pasar ──
  if (adaTabel(db, "dex_trending")) for (const r of q<{ ca: string; ts: number }>(
    "SELECT ca, MIN(ts) ts FROM dex_trending WHERE ts >= ? AND ts <= ? AND chain = ? GROUP BY ca", dari, kini, chain)) t(r.ca, "dex_trending", r.ts);
  if (adaTabel(db, "semesta30")) for (const r of q<{ ca: string; masuk_pada: number }>(
    "SELECT ca, masuk_pada FROM semesta30 WHERE masuk_pada >= ? AND masuk_pada <= ? AND chain = ?", dari, kini, chain)) t(r.ca, "semesta30", r.masuk_pada);

  // ── D. grup ──
  if (adaTabel(db, "badi_call")) for (const r of q<{ ca: string; pada: number; kanal: string | null; ticker: string | null; chain: string | null }>(
    "SELECT ca, pada, kanal, ticker, chain FROM badi_call WHERE pada >= ? AND pada <= ? AND dari_klaim = 0 AND COALESCE(dari_backfill, 0) = 0 AND ca IS NOT NULL", dari, kini)) {
    if ((r.chain ?? "solana") === chain) t(r.ca, "badi_call", r.pada, { tanda: r.kanal, symbol: r.ticker });
  }
  if (adaTabel(db, "badi_plan")) for (const r of q<{ ca: string; pada_pesan: number; sumber: string; ticker: string | null }>(
    "SELECT ca, pada_pesan, sumber, ticker FROM badi_plan WHERE pada_antre >= ? AND pada_antre <= ? AND chain = ?", dari, kini, chain)) t(r.ca, "badi_plan", r.pada_pesan, { tanda: r.sumber, symbol: r.ticker });
  if (adaTabel(db, "rencana_bot")) for (const r of q<{ ca: string; pada: number; symbol: string | null }>(
    "SELECT ca, pada, symbol FROM rencana_bot WHERE pada >= ? AND pada <= ? AND chain = ? AND ada_rencana = 1", dari, kini, chain)) t(r.ca, "rencana_bot", r.pada, { symbol: r.symbol });

  return { jejak: out, galat };
}
