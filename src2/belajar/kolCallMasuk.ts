// POSTING KOL DARI AGEN X (27 Sep 2026). Semua instance Nitter mati (403/451, 0 item sejak 18 Sep) → bot tidak bisa membaca X.
// Agen terjadwal `riset-call-kol` (Claude + browser ber-login, HANYA membaca) membuka timeline tiap handle di kolCall.handle,
// menulis posting baru ke JSON, lalu `src2/alat/kol-call-masuk.ts masuk <file>` memanggil `tulisPostingAgen` (proses terpisah).
// Job kol-call (bot) memanggil `ambilPostingAgen` → posting diproses seperti posting Nitter dulu (ekstrak call, resolusi token,
// simpan kol_call, kartu ke topik riset). Satu kunci kv per kiriman (`kol_call_masuk_<ms>`) supaya penulis & pembaca di dua
// proses tidak saling menimpa; pembaca menghapus kunci yang sudah diambil.
import type Database from "better-sqlite3";
import type { SebutX } from "./xSebut.js";

const AWALAN = "kol_call_masuk_";
// Rentang kunci [AWALAN, AWALAN_ATAS) memakai PK kv; `key LIKE` memindai seluruh kv (±350 rb baris, 0,9 dtk). Sama dengan
// rentangAwalan() di db/database.ts — ditulis langsung supaya modul ini tetap bebas impor DB (dipakai alat proses terpisah).
const AWALAN_ATAS = "kol_call_masuk`";
const CA_EVM = /\b0x[a-fA-F0-9]{40}\b/g;
const CA_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const TICKER = /\$([A-Za-z][A-Za-z0-9]{1,14})\b/g;

export interface PostingMasuk { handle: string; tweetId: string; waktu: number | string; teks: string; url?: string | null }

/** FUNGSI MURNI: validasi & normalisasi satu posting dari agen. null = ditolak (alasan di `tolak`). */
export function normalPosting(p: Partial<PostingMasuk>, nowMs = Date.now()): { ok: SebutX | null; tolak: string | null } {
  const handle = String(p.handle ?? "").trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{1,20}$/.test(handle)) return { ok: null, tolak: "handle tidak sah" };
  const tweetId = String(p.tweetId ?? "").trim();
  if (!/^\d{5,25}$/.test(tweetId)) return { ok: null, tolak: "tweetId harus angka status X" };
  const waktu = typeof p.waktu === "number" ? p.waktu : Date.parse(String(p.waktu ?? ""));
  if (!Number.isFinite(waktu) || waktu > nowMs + 5 * 60_000 || waktu < nowMs - 30 * 86_400_000) return { ok: null, tolak: "waktu tidak sah (ms atau ISO, ≤ 30 hari)" };
  const teks = String(p.teks ?? "").replace(/\s+/g, " ").trim().slice(0, 1000);
  if (!teks) return { ok: null, tolak: "teks kosong" };
  const ca = [...new Set([...(teks.match(CA_EVM) ?? []), ...(teks.match(CA_SOL) ?? []).filter((x) => !/^\d+$/.test(x))])];
  const ticker = [...new Set([...teks.matchAll(TICKER)].map((m) => m[1]!.toUpperCase()))];
  const url = p.url && /^https:\/\/(x|twitter)\.com\//.test(p.url) ? p.url : `https://x.com/${handle}/status/${tweetId}`;
  return { ok: { handle, tweetId, waktu, teks, ticker, ca, chain: null, sumber: "agen-x", url } as SebutX, tolak: null };
}

/** Dipanggil alat (proses terpisah): simpan satu kiriman. Mengembalikan jumlah diterima & alasan tolak. */
export function tulisPostingAgen(db: Database.Database, daftar: Array<Partial<PostingMasuk>>, nowMs = Date.now()): { diterima: number; ditolak: Array<{ i: number; alasan: string }> } {
  const ok: SebutX[] = [], ditolak: Array<{ i: number; alasan: string }> = [];
  daftar.forEach((p, i) => { const n = normalPosting(p, nowMs); if (n.ok) ok.push(n.ok); else ditolak.push({ i, alasan: n.tolak! }); });
  if (ok.length) db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(`${AWALAN}${nowMs}_${Math.floor(Math.random() * 1e6)}`, JSON.stringify(ok));
  return { diterima: ok.length, ditolak };
}

/** Dipanggil job kol-call (bot): ambil SEMUA kiriman agen lalu hapus kuncinya → peta handle → posting. */
export function ambilPostingAgen(db: Database.Database): Map<string, SebutX[]> {
  const out = new Map<string, SebutX[]>();
  const rows = db.prepare("SELECT key, value FROM kv WHERE key >= ? AND key < ? ORDER BY key").all(AWALAN, AWALAN_ATAS) as Array<{ key: string; value: string }>;
  const hapus = db.prepare("DELETE FROM kv WHERE key = ?");
  for (const r of rows) {
    let arr: SebutX[] = [];
    try { arr = JSON.parse(r.value) as SebutX[]; } catch { arr = []; }
    for (const p of arr) { if (!p?.handle) continue; (out.get(p.handle) ?? out.set(p.handle, []).get(p.handle)!).push(p); }
    hapus.run(r.key);
  }
  return out;
}

/** Tweet terakhir yang sudah tercatat per handle — agen memakai ini untuk berhenti menggulir. */
export function terakhirPerHandle(db: Database.Database, handles: string[]): Array<{ handle: string; tweetIdTerakhir: string | null; waktuTerakhir: string | null }> {
  const q = db.prepare("SELECT tweet_id, waktu FROM kol_call WHERE handle = ? AND backfill = 0 ORDER BY waktu DESC LIMIT 1");
  return handles.map((h) => {
    const r = q.get(h) as { tweet_id: string; waktu: number } | undefined;
    return { handle: h, tweetIdTerakhir: r?.tweet_id ?? null, waktuTerakhir: r ? new Date(r.waktu).toISOString() : null };
  });
}
