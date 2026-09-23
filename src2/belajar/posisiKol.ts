// POSISI KOL PER TOKEN (23 Sep 2026, pemilik: "aku butuh posisinya, apa dia profit?"). Data lokal saja (tanpa API):
//   copyfomo (kol_alert: arah, size_usd, mcap_usd) · degentape (dt_tape: side, usd, mcap) ·
//   fomoleaderboardfeed (buku_call teks: "Bought:/Sale: $x", "Position: $x", "Unrealized PnL: $y (+z%)", "Market cap").
// Satu transaksi bisa muncul di beberapa feed → dedup per (handle, sisi, ember 2 mnt).
// Perkiraan PnL = MC sekarang ÷ rata-rata MC beli (tertimbang $) − 1 — BUKAN PnL pasti (tidak tahu harga jual/transfer);
// bila leaderboard memuat angka resmi Fomo (Position/Unrealized PnL ≤ 24 j), angka itu yang ditampilkan.
import type Database from "better-sqlite3";

export interface Transaksi { handle: string; sisi: "beli" | "jual"; usd: number | null; mc: number | null; pada: number }
export interface PosisiKol {
  handle: string; nBeli: number; usdBeli: number; nJual: number; usdJual: number; mcRataBeli: number | null;
  resmi: { posisiUsd: number | null; pnlUsd: number | null; pnlPct: number | null; pada: number } | null;
}

const uang = (s: string | undefined): number | null => { if (!s) return null; const n = Number(s.replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : null; };

/** FUNGSI MURNI: transaksi (boleh ganda lintas feed) → posisi per KOL. */
export function hitungPosisi(tx: Transaksi[], resmi: Map<string, PosisiKol["resmi"]>): Map<string, PosisiKol> {
  const unik = new Map<string, Transaksi>();
  for (const t of tx) {
    const k = `${t.handle.toLowerCase()}|${t.sisi}|${Math.floor(t.pada / 120_000)}`;
    const ada = unik.get(k);
    if (!ada || (ada.usd === null && t.usd !== null) || (ada.mc === null && t.mc !== null)) unik.set(k, { ...t, usd: t.usd ?? ada?.usd ?? null, mc: t.mc ?? ada?.mc ?? null });
  }
  const out = new Map<string, PosisiKol>();
  for (const t of unik.values()) {
    const h = t.handle.toLowerCase();
    const p = out.get(h) ?? { handle: t.handle, nBeli: 0, usdBeli: 0, nJual: 0, usdJual: 0, mcRataBeli: null, resmi: resmi.get(h) ?? null };
    if (t.sisi === "beli") { p.nBeli++; p.usdBeli += t.usd ?? 0; } else { p.nJual++; p.usdJual += t.usd ?? 0; }
    out.set(h, p);
  }
  // KOL yang hanya punya angka resmi Fomo (thesis leaderboard memuat Position/PnL) tanpa baris beli/jual teramati
  for (const [h, r] of resmi) if (r && !out.has(h)) out.set(h, { handle: h, nBeli: 0, usdBeli: 0, nJual: 0, usdJual: 0, mcRataBeli: null, resmi: r });
  for (const [h, p] of out) {
    const beli = [...unik.values()].filter((t) => t.handle.toLowerCase() === h && t.sisi === "beli" && t.mc);
    const bobot = beli.reduce((a, t) => a + (t.usd ?? 1), 0);
    p.mcRataBeli = beli.length ? beli.reduce((a, t) => a + t.mc! * (t.usd ?? 1), 0) / bobot : null;
  }
  return out;
}

export function ambilPosisi(db: Database.Database, chain: string, ca: string, sejakMs: number): Map<string, PosisiKol> {
  const tx: Transaksi[] = [];
  const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
  for (const r of aman(() => db.prepare("SELECT handle, arah, size_usd, mcap_usd, pada FROM kol_alert WHERE ca = ? AND chain = ? AND pada >= ?").all(ca, chain, sejakMs) as Array<{ handle: string; arah: string; size_usd: number | null; mcap_usd: number | null; pada: number }>, []))
    if (/^(beli|buy|jual|sell)$/i.test(r.arah)) tx.push({ handle: r.handle, sisi: /^(beli|buy)$/i.test(r.arah) ? "beli" : "jual", usd: r.size_usd, mc: r.mcap_usd, pada: r.pada });
  for (const r of aman(() => db.prepare("SELECT handle, side, usd, mcap, ts FROM dt_tape WHERE token = ? AND chain = ? AND kind = 'swap' AND ts >= ? AND handle IS NOT NULL").all(ca, chain, sejakMs) as Array<{ handle: string; side: string; usd: number | null; mcap: number | null; ts: number }>, []))
    tx.push({ handle: r.handle, sisi: r.side === "buy" ? "beli" : "jual", usd: r.usd, mc: r.mcap, pada: r.ts });
  const resmi = new Map<string, PosisiKol["resmi"]>();
  for (const r of aman(() => db.prepare("SELECT caller, aksi, mc_teks, teks, pada FROM buku_call WHERE ca = ? AND chain = ? AND sumber = 'fomoleaderboardfeed' AND pada >= ? ORDER BY pada").all(ca, chain, sejakMs) as Array<{ caller: string; aksi: string; mc_teks: number | null; teks: string | null; pada: number }>, [])) {
    const t = r.teks ?? "";
    if (r.aksi === "buy" || r.aksi === "sell") tx.push({ handle: r.caller, sisi: r.aksi === "buy" ? "beli" : "jual", usd: uang(t.match(/(?:Bought|Sale|Proceeds)\s*:\s*\$?([\d,.]+)/i)?.[1]), mc: r.mc_teks, pada: r.pada });
    const pos = t.match(/Position\s*:\s*\$?([\d,.]+)/i), pnl = t.match(/Unrealized PnL\s*:\s*-?\$?([\d,.]+)\s*\(([+-]?[\d.]+)%\)/i);
    if (pos || pnl) resmi.set(r.caller.toLowerCase(), { posisiUsd: uang(pos?.[1]), pnlUsd: pnl ? (/Unrealized PnL\s*:\s*-/i.test(t) ? -1 : 1) * (uang(pnl[1]) ?? 0) : null, pnlPct: pnl ? Number(pnl[2]) : null, pada: r.pada });
  }
  return hitungPosisi(tx, resmi);
}

/**
 * Ukuran beli ($) satu baris buku_call dari SUMBER ASLINYA (buku_call tidak menyimpan $):
 *   copyfomo → kol_alert.size_usd (msg_id = kol_alert.id) · degentape → dt_tape.usd (msg_id = dt_tape.id) ·
 *   fomoleaderboardfeed → teks "Bought: $x". null bila tidak diketahui.
 */
export function ukuranBeliUsd(db: Database.Database, sumber: string, msgId: number | null, teks: string | null): number | null {
  try {
    if (sumber === "copyfomo" && msgId !== null) return (db.prepare("SELECT size_usd u FROM kol_alert WHERE id = ?").get(msgId) as { u: number | null } | undefined)?.u ?? null;
    if (sumber === "degentape" && msgId !== null) return (db.prepare("SELECT usd u FROM dt_tape WHERE id = ?").get(msgId) as { u: number | null } | undefined)?.u ?? null;
    if (sumber === "fomoleaderboardfeed") return uang((teks ?? "").match(/Bought\s*:\s*\$?([\d,.]+)/i)?.[1]);
  } catch { /* tabel/kolom tidak ada */ }
  return null;
}

const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : `${Math.round(v)}`);

/** Satu baris ringkas posisi KOL untuk kartu. `mcSekarang` dari saringan (GMGN). */
export function teksPosisi(p: PosisiKol, mcSekarang: number | null, nowMs = Date.now()): string {
  const bagian = p.nBeli ? [`${p.nBeli} beli${p.usdBeli ? ` $${k$(p.usdBeli)}` : ""}`] : [];
  if (p.resmi && nowMs - p.resmi.pada < 24 * 3_600_000 && (p.resmi.posisiUsd !== null || p.resmi.pnlPct !== null)) {
    bagian.push(`posisi $${k$(p.resmi.posisiUsd)}${p.resmi.pnlPct !== null ? `, unrealized ${p.resmi.pnlPct >= 0 ? "+" : ""}${p.resmi.pnlPct.toFixed(0)}% (Fomo)` : ""}`);
  } else if (p.mcRataBeli && mcSekarang) {
    const pct = (mcSekarang / p.mcRataBeli - 1) * 100;
    bagian.push(`rata MC beli ${k$(p.mcRataBeli)} → ${k$(mcSekarang)} (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%)`);
  }
  bagian.push(p.nJual ? `${p.nJual} jual${p.usdJual ? ` $${k$(p.usdJual)}` : ""}` : "belum ada jual teramati");
  return bagian.join(" · ");
}
