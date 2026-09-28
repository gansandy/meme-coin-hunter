// CUITAN TOKOH (28 Sep 2026, P4): diterima dari pembaca X server browser (Chrome login X, dibaca skrip — bukan Claude).
// Validasi ketat + simpan ke x_tokoh (INSERT OR IGNORE per tweet_id). Tidak ada jaringan, posisi, maupun kartu di sini.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";

const CA_EVM = /\b0x[a-fA-F0-9]{40}\b/g;
const CA_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const TICKER = /\$([A-Za-z][A-Za-z0-9]{1,14})\b/g;
const HARI = 86_400_000;

export interface CuitanTokoh { handle: string; tweetId: string; waktu: number; teks: string; url: string; ticker: string[]; ca: string[] }

/** FUNGSI MURNI: satu item kiriman → cuitan sah, atau alasan tolak. waktu: ms / ISO / format klasik X. */
export function normalCuitanTokoh(p: unknown, nowMs = Date.now()): { ok: CuitanTokoh } | { tolak: string } {
  if (!p || typeof p !== "object") return { tolak: "bukan objek" };
  const o = p as Record<string, unknown>;
  const handle = String(o.handle ?? "").trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{1,15}$/.test(handle)) return { tolak: "handle tidak sah" };
  const tweetId = String(o.tweetId ?? "").trim();
  if (!/^\d{5,25}$/.test(tweetId)) return { tolak: "tweetId harus angka status X" };
  const waktu = typeof o.waktu === "number" ? o.waktu : Date.parse(String(o.waktu ?? ""));
  if (!Number.isFinite(waktu) || waktu > nowMs + 5 * 60_000 || waktu < nowMs - 30 * HARI) return { tolak: "waktu tidak sah (≤ 30 hari)" };
  const teks = String(o.teks ?? "").replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!teks) return { tolak: "teks kosong" };
  const url = typeof o.url === "string" && /^https:\/\/(x|twitter)\.com\/\S+$/.test(o.url) ? o.url : `https://x.com/${handle}/status/${tweetId}`;
  const ca = [...new Set([...(teks.match(CA_EVM) ?? []), ...(teks.match(CA_SOL) ?? []).filter((x) => !/^\d+$/.test(x))])];
  const ticker = [...new Set([...teks.matchAll(TICKER)].map((m) => m[1]!.toUpperCase()))];
  return { ok: { handle, tweetId, waktu, teks, url, ticker, ca } };
}

export function simpanCuitanTokoh(daftar: unknown[], nowMs = Date.now(), db: Database.Database = getDb()): { diterima: number; baru: number; ditolak: Array<{ i: number; alasan: string }> } {
  const ins = db.prepare("INSERT OR IGNORE INTO x_tokoh (tweet_id, handle, waktu, teks, url, ticker_json, ca_json, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const out = { diterima: 0, baru: 0, ditolak: [] as Array<{ i: number; alasan: string }> };
  db.transaction(() => {
    daftar.forEach((p, i) => {
      const n = normalCuitanTokoh(p, nowMs);
      if ("tolak" in n) { out.ditolak.push({ i, alasan: n.tolak }); return; }
      const c = n.ok;
      out.diterima++;
      out.baru += ins.run(c.tweetId, c.handle, c.waktu, c.teks, c.url, c.ticker.length ? JSON.stringify(c.ticker) : null, c.ca.length ? JSON.stringify(c.ca) : null, nowMs).changes;
    });
  })();
  return out;
}

/** Cuitan tokoh terbaru (untuk CLI / radar). */
export function cuitanTokohTerbaru(n = 20, db: Database.Database = getDb()): Array<{ handle: string; waktu: string; teks: string; url: string }> {
  return (db.prepare("SELECT handle, waktu, teks, url FROM x_tokoh ORDER BY waktu DESC LIMIT ?").all(n) as Array<{ handle: string; waktu: number; teks: string; url: string }>)
    .map((r) => ({ ...r, waktu: new Date(r.waktu).toISOString() }));
}
