// THESIS TOKEN (26 Sep 2026, pemilik: "data thesis kalo ada wajib dimasukkan") — thesis KOL yang SUDAH kita rekam untuk satu token,
// untuk kartu 𝕏 RISET X, kartu NARASI MELEDAK, dan JSON antrean riset X (alat/x-riset.ts antre). Kueri SAMA dengan yang dipakai
// kartu conviction (belajar/conviction.ts): thesis_kol (copyfomo & sumber lain) + buku_call aksi='thesis' (fomoleaderboardfeed/
// degentape; teks mentah → baris sesudah judul sampai sebelum "Position:"), jendela 3 hari, satu thesis terbaru per handle.
// conviction.ts sengaja TIDAK diubah (logikanya tetap); modul ini hanya membaca.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { bacaRaporKol, type RaporKol } from "./kolRapor.js";

export interface ThesisRingkas { handle: string; label: string; pada: number; teks: string; sumber: string }

const JENDELA_MS = 3 * 86_400_000;

/** Label rapor pendek (sama arti dengan labelPendek di conviction.ts): ⭐bagus / 🗑sampah / ⚡cepat jual / ·netral / kosong. */
function labelRapor(r: RaporKol | undefined): string {
  if (!r) return "";
  const n = `(n${r.nDinilai})`;
  return r.label === "bagus" ? `⭐bagus${n}` : r.label === "sampah" ? `🗑sampah${n}` : r.label === "cepatJual" ? `⚡cepat jual${n}` : r.label === "netral" ? `·netral${n}` : "";
}

/** Baris thesis fomoleaderboardfeed/degentape di buku_call: baris pertama sesudah judul yang bukan Position/Unrealized/… (sama conviction). */
export function teksThesisBukuCall(teks: string | null): string {
  return (teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap|Proceeds|Remaining|Realized)/.test(l))[0] ?? "";
}

/** Maks `maks` thesis TERBARU (satu per handle) untuk token ini dalam 3 hari sebelum nowMs. Tidak melempar (tabel hilang → []). */
export function thesisToken(chain: string, ca: string, nowMs: number, maks = 3, db: Database.Database = getDb(), rapor: Record<string, RaporKol> = bacaRaporKol()): ThesisRingkas[] {
  const caL = ca.startsWith("0x") ? ca.toLowerCase() : ca;
  const baris: Array<{ handle: string; teks: string; pada: number; sumber: string }> = [];
  try {
    baris.push(...(db.prepare("SELECT handle, teks, pada, sumber FROM thesis_kol WHERE (ca = ? OR ca = ?) AND (chain = ? OR chain IS NULL) AND pada >= ? AND pada <= ? ORDER BY pada DESC LIMIT 30")
      .all(ca, caL, chain, nowMs - JENDELA_MS, nowMs) as Array<{ handle: string; teks: string | null; pada: number; sumber: string | null }>)
      .map((t) => ({ handle: t.handle, teks: t.teks ?? "", pada: t.pada, sumber: t.sumber ?? "copyfomo" })));
  } catch { /* tabel tidak ada */ }
  try {
    baris.push(...(db.prepare("SELECT caller handle, teks, pada, sumber FROM buku_call WHERE (ca = ? OR ca = ?) AND chain = ? AND aksi = 'thesis' AND pada >= ? AND pada <= ? ORDER BY pada DESC LIMIT 30")
      .all(ca, caL, chain, nowMs - JENDELA_MS, nowMs) as Array<{ handle: string; teks: string | null; pada: number; sumber: string | null }>)
      .map((t) => ({ handle: t.handle, teks: teksThesisBukuCall(t.teks), pada: t.pada, sumber: t.sumber ?? "buku_call" })));
  } catch { /* tabel tidak ada */ }
  const perHandle = new Map<string, (typeof baris)[number]>();
  for (const t of baris.sort((a, b) => b.pada - a.pada)) {
    const teks = t.teks.replace(/\s+/g, " ").trim();
    const k = t.handle.toLowerCase().replace(/^@/, "");
    if (!teks || perHandle.has(k)) continue;
    perHandle.set(k, { ...t, teks });
  }
  return [...perHandle.values()].slice(0, maks).map((t) => ({ handle: t.handle.replace(/^@/, ""), label: labelRapor(rapor[t.handle.toLowerCase().replace(/^@/, "")]), pada: t.pada, teks: t.teks, sumber: t.sumber }));
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const relatif = (pada: number, nowMs: number): string => {
  const m = Math.max(0, Math.round((nowMs - pada) / 60_000));
  return m < 60 ? `${m} mnt lalu` : m < 48 * 60 ? `${Math.round(m / 60)} j lalu` : `${Math.round(m / 1440)} hr lalu`;
};

/** Baris kartu HTML (escape): "📝 thesis:" + satu baris per thesis (handle, label rapor, waktu relatif, ≤ 160 huruf). Tanpa thesis →
 *  array KOSONG (pemilik: jangan tulis "tidak ada"). */
export function barisThesis(ts: ThesisRingkas[], nowMs: number): string[] {
  if (!ts.length) return [];
  return ["📝 <b>thesis</b>:", ...ts.map((t) => {
    const potong = t.teks.length > 160 ? `${t.teks.slice(0, 159)}…` : t.teks;
    return `• ${esc(t.handle)}${t.label ? ` ${esc(t.label)}` : ""} · ${relatif(t.pada, nowMs)}: "${esc(potong)}"`;
  })];
}
