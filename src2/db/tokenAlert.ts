// Token ber-alert KOL sejak waktu tertentu (25 Sep 2026). Pengganti join `lower(a.ca) = lower(t.address) AND (a.chain IS NULL OR
// a.chain = t.chain)`: OR pada chain membuat SQLite memindai seluruh tabel tokens → event loop berhenti 15–46 dtk tiap refresh-panas.
// Dua langkah berindeks: alert (idx_kol_alert_pada) → tokens(chain, lower(address)). Urutan = alert terbaru dulu.
import type Database from "better-sqlite3";

const CHAIN_SEMUA = ["solana", "bsc", "base", "robinhood", "arc"] as const;

export function tokenBerAlertKol(db: Database.Database, sejakMs: number, opsi: { hanyaBeli?: boolean; mcap?: [number, number] } = {}): number[] {
  const alert = db.prepare(`SELECT lower(ca) ca, chain, MAX(pada) p FROM kol_alert WHERE pada > ? AND ca IS NOT NULL${opsi.hanyaBeli ? " AND arah = 'beli'" : ""}
    GROUP BY lower(ca), chain ORDER BY p DESC`).all(sejakMs) as Array<{ ca: string; chain: string | null; p: number }>;
  const saringMc = opsi.mcap ? " AND mcap_usd IS NOT NULL AND mcap_usd BETWEEN ? AND ?" : "";
  const mc = opsi.mcap ?? [];
  const perChain = db.prepare(`SELECT id FROM tokens WHERE chain = ? AND lower(address) = ? AND status <> 'RUGGED'${saringMc}`);
  const semua = db.prepare(`SELECT id FROM tokens WHERE chain IN (${CHAIN_SEMUA.map(() => "?").join(",")}) AND lower(address) = ? AND status <> 'RUGGED'${saringMc}`);
  const hasil: number[] = [];
  const lihat = new Set<number>();
  for (const a of alert) {
    const rows = (a.chain ? perChain.all(a.chain, a.ca, ...mc) : semua.all(...CHAIN_SEMUA, a.ca, ...mc)) as Array<{ id: number }>;
    for (const r of rows) if (!lihat.has(r.id)) { lihat.add(r.id); hasil.push(r.id); }
  }
  return hasil;
}
