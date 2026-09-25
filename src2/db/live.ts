import { getDb } from "./database.js";

// Repo dagang LIVE (GMGN) — terpisah dari positions/trades paper agar PnL paper
// tidak tercemar dan PnL live bisa dilaporkan sendiri.

export interface LivePositionRow {
  id: number;
  position_id: number | null;
  chain: string;
  token_address: string;
  symbol: string | null;
  varian: string | null;
  opened_at: number;
  closed_at: number | null;
  status: "OPEN" | "CLOSED";
  usd_in: number;
  usd_out: number;
  native_in: number;
  native_out: number;
  sisa_bps: number;
  pnl_usd: number | null;
  catatan: string | null;
}

export interface LiveTradeRow {
  id: number;
  live_position_id: number | null;
  position_id: number | null;
  ts: number;
  chain: string;
  token_address: string;
  symbol: string | null;
  side: "BUY" | "SELL";
  bps: number | null;
  usd: number | null;
  native_amount: number | null;
  token_amount: string | null;
  order_id: string | null;
  tx_hash: string | null;
  status: string;
  reason: string | null;
  raw_json: string | null;
  gas_usd: number | null;
  price_usd: number | null;
}

export function insertLivePosition(p: {
  positionId: number | null;
  chain: string;
  tokenAddress: string;
  symbol: string | null;
  varian: string | null;
  usdIn: number;
  nativeIn: number;
  catatan?: string | null;
}): LivePositionRow {
  const res = getDb()
    .prepare(
      `INSERT INTO live_positions (position_id, chain, token_address, symbol, varian, opened_at, status, usd_in, native_in, sisa_bps, catatan)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, 10000, ?)`,
    )
    .run(p.positionId, p.chain, p.tokenAddress, p.symbol, p.varian, Date.now(), p.usdIn, p.nativeIn, p.catatan ?? null);
  return getLivePosition(Number(res.lastInsertRowid))!;
}

export function getLivePosition(id: number): LivePositionRow | undefined {
  return getDb().prepare("SELECT * FROM live_positions WHERE id = ?").get(id) as LivePositionRow | undefined;
}

export function getLivePositionByPaper(positionId: number): LivePositionRow | undefined {
  return getDb()
    .prepare("SELECT * FROM live_positions WHERE position_id = ? ORDER BY id DESC LIMIT 1")
    .get(positionId) as LivePositionRow | undefined;
}

export function listOpenLivePositions(): LivePositionRow[] {
  return getDb().prepare("SELECT * FROM live_positions WHERE status = 'OPEN' ORDER BY opened_at").all() as LivePositionRow[];
}

export function listLivePositions(limit = 50): LivePositionRow[] {
  return getDb().prepare("SELECT * FROM live_positions ORDER BY opened_at DESC LIMIT ?").all(limit) as LivePositionRow[];
}

/**
 * VARIAN TJ (tangga Jewawut, 25 Sep 2026): beli level berikutnya MENAMBAH ke posisi live yang sama (satu posisi per token —
 * jual live memakai persen saldo wallet, jadi dua posisi pada token yang sama akan saling makan). Hanya menambah modal masuk;
 * sisa_bps tidak berubah (TJ tidak pernah jual sebagian sebelum menambah).
 */
export function tambahModalLivePosition(id: number, usdIn: number, nativeIn: number): LivePositionRow {
  getDb().prepare("UPDATE live_positions SET usd_in = usd_in + ?, native_in = native_in + ? WHERE id = ?").run(usdIn, nativeIn, id);
  return getLivePosition(id)!;
}

/** Kebalikan tambahModalLivePosition: beli tambahan TJ ternyata gagal di jaringan → modal masuknya dikeluarkan lagi. */
export function kurangiModalLivePosition(id: number, usdIn: number, nativeIn: number): void {
  getDb().prepare("UPDATE live_positions SET usd_in = MAX(0, usd_in - ?), native_in = MAX(0, native_in - ?) WHERE id = ?").run(usdIn, nativeIn, id);
}

export function updateLivePositionAfterSell(id: number, sisaBps: number, usdOutTambah: number, nativeOutTambah: number): void {
  getDb()
    .prepare("UPDATE live_positions SET sisa_bps = ?, usd_out = usd_out + ?, native_out = native_out + ? WHERE id = ?")
    .run(sisaBps, usdOutTambah, nativeOutTambah, id);
}

export function closeLivePosition(id: number, pnlUsd: number, catatan: string | null): void {
  getDb()
    .prepare("UPDATE live_positions SET status = 'CLOSED', closed_at = ?, sisa_bps = 0, pnl_usd = ?, catatan = COALESCE(?, catatan) WHERE id = ?")
    .run(Date.now(), pnlUsd, catatan, id);
}

export function insertLiveTrade(t: {
  livePositionId: number | null;
  positionId: number | null;
  chain: string;
  tokenAddress: string;
  symbol: string | null;
  side: "BUY" | "SELL";
  bps: number | null;
  usd: number | null;
  nativeAmount: number | null;
  reason: string | null;
  status?: string;
}): number {
  const res = getDb()
    .prepare(
      `INSERT INTO live_trades (live_position_id, position_id, ts, chain, token_address, symbol, side, bps, usd, native_amount, status, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(t.livePositionId, t.positionId, Date.now(), t.chain, t.tokenAddress, t.symbol, t.side, t.bps, t.usd, t.nativeAmount, t.status ?? "DIKIRIM", t.reason);
  return Number(res.lastInsertRowid);
}

export function updateLiveTrade(
  id: number,
  patch: { status?: string; orderId?: string | null; txHash?: string | null; tokenAmount?: string | null; nativeAmount?: number | null; usd?: number | null; rawJson?: string | null; livePositionId?: number | null; gasUsd?: number | null; priceUsd?: number | null },
): void {
  const set: string[] = [];
  const val: unknown[] = [];
  if (patch.gasUsd !== undefined) { set.push("gas_usd = ?"); val.push(patch.gasUsd); }
  if (patch.priceUsd !== undefined) { set.push("price_usd = ?"); val.push(patch.priceUsd); }
  if (patch.status !== undefined) { set.push("status = ?"); val.push(patch.status); }
  if (patch.orderId !== undefined) { set.push("order_id = ?"); val.push(patch.orderId); }
  if (patch.txHash !== undefined) { set.push("tx_hash = ?"); val.push(patch.txHash); }
  if (patch.tokenAmount !== undefined) { set.push("token_amount = ?"); val.push(patch.tokenAmount); }
  if (patch.nativeAmount !== undefined) { set.push("native_amount = ?"); val.push(patch.nativeAmount); }
  if (patch.usd !== undefined) { set.push("usd = ?"); val.push(patch.usd); }
  if (patch.rawJson !== undefined) { set.push("raw_json = ?"); val.push(patch.rawJson); }
  if (patch.livePositionId !== undefined) { set.push("live_position_id = ?"); val.push(patch.livePositionId); }
  if (set.length === 0) return;
  val.push(id);
  getDb().prepare(`UPDATE live_trades SET ${set.join(", ")} WHERE id = ?`).run(...val);
}

/** Total gas nyata (USD) semua order sebuah posisi live. */
export function gasLivePosisi(livePositionId: number): number {
  const r = getDb().prepare("SELECT COALESCE(SUM(gas_usd),0) AS g FROM live_trades WHERE live_position_id = ?").get(livePositionId) as { g: number };
  return r.g;
}

export function listLiveTrades(limit = 100): LiveTradeRow[] {
  return getDb().prepare("SELECT * FROM live_trades ORDER BY ts DESC LIMIT ?").all(limit) as LiveTradeRow[];
}

export function listLiveTradesSince(sinceMs: number): LiveTradeRow[] {
  return getDb().prepare("SELECT * FROM live_trades WHERE ts >= ? ORDER BY ts").all(sinceMs) as LiveTradeRow[];
}

export function listLiveTradesPending(): LiveTradeRow[] {
  return getDb()
    .prepare("SELECT * FROM live_trades WHERE status IN ('MENUNGGU','TIDAK_PASTI') AND order_id IS NOT NULL ORDER BY ts")
    .all() as LiveTradeRow[];
}

/** PnL live terealisasi (posisi tertutup) sejak waktu tertentu. */
export function pnlLiveSejak(sinceMs: number): { pnl: number; jumlah: number; menang: number } {
  const r = getDb()
    .prepare("SELECT COALESCE(SUM(pnl_usd),0) AS pnl, COUNT(*) AS n, SUM(CASE WHEN pnl_usd > 0 THEN 1 ELSE 0 END) AS menang FROM live_positions WHERE status = 'CLOSED' AND closed_at >= ?")
    .get(sinceMs) as { pnl: number; n: number; menang: number | null };
  return { pnl: r.pnl, jumlah: r.n, menang: r.menang ?? 0 };
}
