// NARASI ALPHA → SINYAL & DASHBOARD (10 Sep 2026 malam, keluhan user: "pembaca alpha kok ga keliatan, ga bersuara,
// narasi alphanya mana, ga disesuaikan dengan signal"). Pembaca alpha (pembacaAlpha.ts) sudah menulis narasi_pesan
// (call/thesis/news/chatter per pesan grup alpha) dan caller_post/caller_stat, tetapi:
//   • tab dashboard "Agen pembaca" membaca kv agen_pembaca_* yang tidak pernah ditulis siapa pun;
//   • kartu runner-watch / conviction tidak menyebut apa kata grup alpha tentang CA itu;
//   • tidak ada pantauan kesehatan per chat (Whale_AI_net, elonalert, elonvitalikalerts tidak pernah masuk dm_pantau).
// Modul ini DB saja (tanpa LLM, tanpa RPC): membaca narasi_pesan/dm_pantau/sinyal/caller_stat untuk kartu & dashboard.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson } from "../db/database.js";
import { hitungMetaTema } from "./metaTema.js";
import { daftarLeakMe } from "./leakMe.js";

export interface NarasiCa { pada: number; chat: string | null; caller: string | null; jenis: string | null; tema: string | null; narasi: string | null; sentimen: string | null; simbol: string | null; chain: string | null }

const adaTabel = (db: Database.Database, nama: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);

/** Narasi grup alpha (call/thesis/news, status ok) untuk satu CA dalam `jam` terakhir, terbaru dulu. */
export function narasiTerbaruUntukCa(ca: string, jam = 24, db: Database.Database = getDb(), batas = 3): NarasiCa[] {
  if (!ca || !adaTabel(db, "narasi_pesan")) return [];
  const pola = `%${ca.length > 12 ? ca.slice(2, 12) : ca}%`; // ca_json memuat alamat lengkap; potongan tengah aman untuk EVM & Solana
  const rows = db.prepare(
    `SELECT pada, chat, caller, jenis, tema, narasi, sentimen, simbol, chain FROM narasi_pesan
     WHERE pada > ? AND status = 'ok' AND jenis IN ('call','thesis','news') AND ca_json LIKE ? AND lower(ca_json) LIKE ?
     ORDER BY pada DESC LIMIT ?`,
  ).all(Date.now() - jam * 3_600_000, pola, `%${ca.toLowerCase()}%`, batas) as NarasiCa[];
  return rows;
}

const jamLalu = (ts: number, now: number) => { const j = (now - ts) / 3_600_000; return j < 1 ? `${Math.round(j * 60)} mnt lalu` : `${j.toFixed(1)} jam lalu`; };

/** Satu baris untuk kartu Telegram: "Alpha: <tema> — <narasi> (<caller>@<chat>, x jam lalu)"; null bila tidak ada. */
export function barisNarasiAlpha(ca: string, jam = 24, now = Date.now(), db: Database.Database = getDb()): string | null {
  const rows = narasiTerbaruUntukCa(ca, jam, db, 2);
  if (rows.length === 0) return null;
  const potong = (s: string | null, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const bagian = rows.map((r) => `${r.jenis === "news" ? "📰" : r.jenis === "thesis" ? "💭" : "📣"} ${r.tema ? potong(r.tema, 40) + " — " : ""}${potong(r.narasi, 150)} (${r.caller ?? "?"}@${r.chat ?? "?"}, ${jamLalu(r.pada, now)}${r.sentimen && r.sentimen !== "netral" ? `, ${r.sentimen}` : ""})`);
  return `Alpha: ${bagian.join(" · ")}`;
}

export interface StatusChatAlpha { chat: string; peran: string; ditemukan: boolean | null; jenis: string | null; judul: string | null; pesan24j: number; terakhirPesan: number | null }

/** Kesehatan tiap chat yang dikonfigurasi (dmPantau, chatPantau, chatCatatSaja, tweet.chats, pembacaAlpha.chats). */
export function kesehatanChatAlpha(db: Database.Database = getDb(), now = Date.now()): StatusChatAlpha[] {
  const cfg = getConfig();
  const status = kvGetJson<Record<string, { ditemukan: boolean; jenis: string | null; judul: string | null }>>("sesi_chat_status", {});
  const peran = new Map<string, Set<string>>();
  const tambah = (nama: string, p: string) => { const k = nama.replace(/^@/, "").toLowerCase(); if (!peran.has(k)) peran.set(k, new Set()); peran.get(k)!.add(p); };
  for (const c of cfg.telegram.dmPantau) tambah(c, "dm");
  for (const c of cfg.telegram.chatPantau) tambah(c, "call");
  for (const c of cfg.telegram.chatCatatSaja) tambah(c, "catat");
  for (const c of cfg.tweet.chats) tambah(c, "tweet");
  for (const c of cfg.pembacaAlpha.chats) tambah(c, "alpha");
  for (const c of Object.keys(cfg.telegram.chatIdAlias ?? {})) tambah(c, "alias");
  const j24 = now - 86_400_000;
  const per = new Map<string, { n: number; m: number }>();
  if (adaTabel(db, "dm_pantau")) {
    // 23 Okt: GROUP BY seluruh dm_pantau (±760 rb baris) = 5 dtk event loop beku; cukup 3 hari terakhir (indeks pada; 14 hari masih 1,2 dtk)
    for (const r of db.prepare("SELECT lower(CASE WHEN instr(dari, '/') > 0 THEN substr(dari, 1, instr(dari, '/') - 1) ELSE dari END) p, SUM(CASE WHEN pada > ? THEN 1 ELSE 0 END) n, MAX(pada) m FROM dm_pantau WHERE pada > ? GROUP BY p").all(j24, now - 3 * 86_400_000) as Array<{ p: string; n: number; m: number }>) per.set(r.p, { n: r.n, m: r.m });
  }
  return [...peran.entries()].map(([chat, ps]) => {
    const st = status[chat];
    const d = per.get(chat);
    return { chat, peran: [...ps].join("+"), ditemukan: st ? st.ditemukan : null, jenis: st?.jenis ?? null, judul: st?.judul ?? null, pesan24j: d?.n ?? 0, terakhirPesan: d?.m ?? null };
  }).sort((a, b) => (b.terakhirPesan ?? 0) - (a.terakhirPesan ?? 0));
}

/** Ringkasan untuk tab Alpha dashboard (rute /api/v2/alpha). */
export function ringkasanAlpha(jam = 24, db: Database.Database = getDb(), now = Date.now()) {
  const sejak = now - jam * 3_600_000;
  const narasi = adaTabel(db, "narasi_pesan")
    ? (db.prepare(
        `SELECT n.pada, n.chat, n.ca_json, n.simbol, n.chain, n.narasi, n.tema, n.jenis, n.caller, n.sentimen, n.status
         FROM narasi_pesan n WHERE n.pada > ? AND n.jenis IN ('call','thesis','news') ORDER BY n.pada DESC LIMIT 200`,
      ).all(sejak) as Array<{ pada: number; chat: string | null; ca_json: string | null; simbol: string | null; chain: string | null; narasi: string | null; tema: string | null; jenis: string | null; caller: string | null; sentimen: string | null; status: string }>).map((r) => {
        let ca: string | null = null;
        try { const a = JSON.parse(r.ca_json ?? "[]") as unknown; ca = Array.isArray(a) && typeof a[0] === "string" ? a[0] : null; } catch { ca = null; }
        return { ...r, ca };
      })
    : [];
  const tema = new Map<string, { n: number; simbol: Set<string>; chats: Set<string>; terakhir: number; jenis: Map<string, number> }>();
  for (const r of narasi) {
    const k = (r.tema ?? "").trim() || "(tanpa tema)";
    const g = tema.get(k) ?? { n: 0, simbol: new Set<string>(), chats: new Set<string>(), terakhir: r.pada, jenis: new Map<string, number>() };
    g.n++; if (r.simbol) g.simbol.add(r.simbol); if (r.chat) g.chats.add(r.chat); g.terakhir = Math.max(g.terakhir, r.pada); g.jenis.set(r.jenis ?? "?", (g.jenis.get(r.jenis ?? "?") ?? 0) + 1);
    tema.set(k, g);
  }
  const temaList = [...tema.entries()].map(([t, g]) => ({ tema: t, n: g.n, simbol: [...g.simbol].slice(0, 8), chats: [...g.chats], terakhir: g.terakhir, jenis: Object.fromEntries(g.jenis) })).sort((a, b) => b.n - a.n).slice(0, 25);
  const chatter = adaTabel(db, "narasi_pesan") ? (db.prepare("SELECT chat, COUNT(*) n FROM narasi_pesan WHERE pada > ? AND jenis = 'chatter' GROUP BY chat").all(sejak) as Array<{ chat: string; n: number }>) : [];
  const gagal = adaTabel(db, "narasi_pesan") ? ((db.prepare("SELECT COUNT(*) n FROM narasi_pesan WHERE pada > ? AND status != 'ok'").get(sejak) as { n: number }).n) : 0;
  const konfluensi = adaTabel(db, "sinyal")
    ? (db.prepare(
        `SELECT s.pada, s.kekuatan, s.detail, s.mcap_usd, s.hasil_1j, s.hasil_6j, s.hasil_24j, t.symbol, t.chain, t.address, t.mcap_usd mcap_kini
         FROM sinyal s JOIN tokens t ON t.id = s.token_id WHERE s.sumber = 'alpha-konfluensi' AND s.pada > ? ORDER BY s.pada DESC LIMIT 40`,
      ).all(sejak) as Array<Record<string, unknown>>)
    : [];
  const callerStat = adaTabel(db, "caller_stat")
    ? (db.prepare("SELECT caller, n_ca, n_dinilai, n_lari, n_belum_ada, hit_rate, lari_median, lari_maks, terakhir_pada FROM caller_stat WHERE n_dinilai >= 3 ORDER BY hit_rate DESC, n_dinilai DESC LIMIT 20").all() as Array<Record<string, unknown>>)
    : [];
  const perChain = new Map<string, number>();
  for (const r of narasi) perChain.set(r.chain ?? "?", (perChain.get(r.chain ?? "?") ?? 0) + 1);
  return {
    pada: now, jam,
    chat: kesehatanChatAlpha(db, now),
    ringkas: { narasi: narasi.length, gagal, chatter: chatter.reduce((a, c) => a + c.n, 0), perChain: Object.fromEntries(perChain), chainWatchlist: getConfig().runnerWatch.chains },
    tema: temaList,
    meta: (() => { try { return hitungMetaTema(db, now); } catch { return []; } })(),
    leakme: (() => { try { return daftarLeakMe(24, db); } catch { return []; } })(),
    narasi: narasi.slice(0, 120),
    konfluensi, callerStat,
  };
}
