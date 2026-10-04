// ============================================================================
// REAKSI MEMEBADI — rekam 👍 Badidoyo pada pesan badidogbot (26 Sep 2026, migrasi 152).
//
// MASALAH. Badidoyo (pemilik grup, handle `mrbadidoyo`, di badi_pesan tersamar `anggota#ba34f5`) menandai token pilihannya dengan
// REAKSI 👍 pada pesan badidogbot di topik "TOKEN HOT DI X", "BADI ALPHA", dan "CA grade A" ("👍 di BADI ALPHA = sudah saya riset,
// saya cari entri", docs/riset/memebadi-cara-kerja.md §3). Reaksi tidak ada di teks pesan → varian BDY hanya melihat sebagian pilihan.
//
// SUMBER REAKSI (semua lewat SATU klien sesi pengguna produksi — telegram/sesiPengguna.ts; tidak ada koneksi kedua):
//   (1) `message.reactions` saat pesan pertama dibaca (jarang sudah ada);
//   (2) update Raw `UpdateMessageReactions` (Telegram mendorongnya saat reaksi berubah — bila dikirim ke akun ini);
//   (3) PINDAI ULANG tiap 5 mnt: pesan badidogbot ≤ 24 jam di 3 topik itu dibaca ulang lewat getMessages(ids) — reaksi datang belakangan.
//   Daftar pemberi reaksi: `recentReactions` (sebagian), lalu messages.GetMessageReactionsList untuk 👍 bila `canSeeList` dan hitungan 👍
//   lebih besar dari yang sudah dikenali. Bila grup menyembunyikan daftar (canSeeList false) → hanya BARIS HITUNGAN per emoji
//   (pengguna "*", tanpa_pengguna = 1) — jujur: 👍 tanpa nama TIDAK PERNAH dianggap pilihan.
//
// MENGENALI BADIDOYO (andal, tanpa username): reaksi membawa `peerId.userId`. samarkanPengirim(null, userId) = sha1(userId)[0..6] — fungsi
// yang SAMA yang menghasilkan `anggota#ba34f5` di badi_pesan (pembaca & backfill menyamarkan lewat senderId karena `mrbadidoyo` tidak cocok
// HANDLE_PUBLIK). Jadi pemilik = samaran userId ∈ {entri `anggota#…` di bdy.pengirim ∪ badiPlan.pemilikGrup} ATAU username (bila ada,
// dari GetMessageReactionsList) ∈ {entri non-`anggota#` di daftar itu: mrbadidoyo, badidoyo}. User id Telegram tidak pernah berubah,
// username bisa — samaran id adalah jalur utama. Pemilik disimpan apa adanya sebagai `mrbadidoyo` (pemilik = 1), anggota lain tersamar.
//
// Modul ini HANYA MENCATAT. Pemicu (pilihan BDY / early) dibaca dari tabel ini oleh dagang/bdy.ts (uraiReaksiBdy, bacaPilihanJempol).
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";
import { samarkanPengirim } from "./sumberBadi.js";

/** Nama topik (badi.topik, huruf kecil) yang reaksinya direkam. */
export const KANAL_REAKSI: readonly string[] = ["token hot di x", "badi alpha", "ca grade a"];
export const EMOJI_PILIH = "👍";
export const PENGGUNA_PEMILIK = "mrbadidoyo";
export const PENGGUNA_HITUNG = "*";
export const JENDELA_PINDAI_MS = 24 * 3_600_000;
export const INTERVAL_PINDAI_MS = 5 * 60_000;
const MAKS_DAFTAR_PER_LINTASAN = 20;
const KV_MULAI = "badi_reaksi_mulai";
const KV_STATUS = "badi_reaksi_status";

/** Buang pemilih variasi & warna kulit: "👍🏻" / "👍️" → "👍". */
export const normalEmoji = (e: string): string => e.replace(/[️\u{1F3FB}-\u{1F3FF}]/gu, "");
export const kanalReaksi = (kanal: string | null | undefined): boolean => KANAL_REAKSI.includes((kanal ?? "").trim().toLowerCase());
/** 5 Okt 2026 (boss: "👍 Badidoyo pada pesan member" — kerjakan): pesan BER-CA di topik CA DARI MEMBER (pengirim siapa pun) ikut direkam
 *  reaksinya. HANYA untuk kartu 📣 CALL BADI (belajar/callBadi.ts); BDY tetap hanya pesan badidogbot (uraiReaksiBdy, aturan beku). */
export const KANAL_REAKSI_MEMBER = "ca dari member";
export const kanalMember = (kanal: string | null | undefined): boolean => (kanal ?? "").trim().toLowerCase() === KANAL_REAKSI_MEMBER;
const adaCaJson = (j: string | null | undefined): boolean => { try { return (JSON.parse(j ?? "[]") as unknown[]).length > 0; } catch { return false; } };
export const pengirimBadidog = (p: string | null | undefined): boolean => /^badidog/i.test(p ?? "");

/** Objek Reaction GramJS → kunci emoji. ReactionEmoji → emotikon; ReactionCustomEmoji → custom:<id>; ReactionPaid → paid. */
export function emojiReaksi(r: unknown): string | null {
  const x = r as { className?: string; emoticon?: unknown; documentId?: unknown } | null | undefined;
  if (!x) return null;
  if (typeof x.emoticon === "string" && x.emoticon) return normalEmoji(x.emoticon);
  if (x.documentId != null) return `custom:${String(x.documentId)}`;
  if (x.className === "ReactionPaid") return "paid";
  return x.className ? `?${x.className}` : null;
}

export interface PenggunaReaksi { userId: string | null; username: string | null; kanalId: string | null; emoji: string; padaReaksi: number | null }
export interface ReaksiTerurai { hitung: Map<string, number>; daftar: PenggunaReaksi[]; bisaLihatDaftar: boolean }

function peerReaksi(p: unknown, users?: Map<string, string | null>): PenggunaReaksi | null {
  const x = p as { peerId?: { userId?: unknown; channelId?: unknown; chatId?: unknown }; reaction?: unknown; date?: unknown } | null;
  const emoji = emojiReaksi(x?.reaction);
  if (!x || !emoji) return null;
  const userId = x.peerId?.userId != null ? String(x.peerId.userId) : null;
  const kanalId = userId ? null : x.peerId?.channelId != null ? String(x.peerId.channelId) : x.peerId?.chatId != null ? String(x.peerId.chatId) : null;
  const d = Number(x.date);
  return { userId, username: userId ? users?.get(userId) ?? null : null, kanalId, emoji, padaReaksi: Number.isFinite(d) && d > 0 ? d * 1000 : null };
}

/** MURNI. `message.reactions` / `UpdateMessageReactions.reactions` (Api.MessageReactions) → hitungan per emoji + daftar yang terlihat. */
export function uraiReaksiTelegram(reactions: unknown): ReaksiTerurai | null {
  const r = reactions as { results?: Array<{ reaction?: unknown; count?: unknown }>; recentReactions?: unknown[]; canSeeList?: boolean } | null | undefined;
  if (!r || !Array.isArray(r.results)) return null;
  const hitung = new Map<string, number>();
  for (const c of r.results) {
    const e = emojiReaksi(c?.reaction);
    const n = Number(c?.count);
    if (e && Number.isFinite(n) && n > 0) hitung.set(e, (hitung.get(e) ?? 0) + n);
  }
  const daftar = (r.recentReactions ?? []).map((p) => peerReaksi(p)).filter((x): x is PenggunaReaksi => x !== null);
  return { hitung, daftar, bisaLihatDaftar: !!r.canSeeList };
}

/** MURNI. Hasil messages.GetMessageReactionsList (reactions + users) → daftar pemberi reaksi, username diisi dari `users`. */
export function uraiDaftarReaksi(res: unknown): PenggunaReaksi[] {
  const r = res as { reactions?: unknown[]; users?: Array<{ id?: unknown; username?: string; usernames?: Array<{ username?: string }> }> } | null | undefined;
  if (!r) return [];
  const users = new Map<string, string | null>();
  for (const u of r.users ?? []) if (u?.id != null) users.set(String(u.id), u.username ?? u.usernames?.[0]?.username ?? null);
  return (r.reactions ?? []).map((p) => peerReaksi(p, users)).filter((x): x is PenggunaReaksi => x !== null);
}

export interface DaftarPemilik { samaran: Set<string>; handle: Set<string> }
/** Identitas pemilik grup dari config: `anggota#…` (samaran user id) & handle (username tanpa @), huruf kecil. */
export function daftarPemilik(): DaftarPemilik {
  const c = getConfig();
  const semua = [...c.bdy.pengirim, ...c.badiPlan.pemilikGrup].map((x) => x.trim().replace(/^@/, "").toLowerCase()).filter(Boolean);
  return { samaran: new Set(semua.filter((x) => x.startsWith("anggota#"))), handle: new Set(semua.filter((x) => !x.startsWith("anggota#"))) };
}

/** Pemberi reaksi → nama yang boleh disimpan. Pemilik → "mrbadidoyo"; bot (HANDLE_PUBLIK) → handle; anggota → anggota#hash; kanal → kanal:id. */
export function identitasReaksi(p: Pick<PenggunaReaksi, "userId" | "username" | "kanalId">, pem: DaftarPemilik = daftarPemilik()): { pengguna: string; pemilik: boolean } {
  const uname = (p.username ?? "").replace(/^@/, "").toLowerCase() || null;
  const samaranId = p.userId ? samarkanPengirim(null, p.userId) : null;
  if ((samaranId && pem.samaran.has(samaranId)) || (uname && pem.handle.has(uname))) return { pengguna: PENGGUNA_PEMILIK, pemilik: true };
  if (p.userId || uname) return { pengguna: samarkanPengirim(uname, p.userId) ?? "?", pemilik: false };
  if (p.kanalId) return { pengguna: `kanal:${p.kanalId}`, pemilik: false };
  return { pengguna: "?", pemilik: false };
}

/** Pesan yang reaksinya direkam: ada di badi_pesan, dan (pengirim badidogbot di topik KANAL_REAKSI) ATAU (pesan ber-CA di topik
 *  CA DARI MEMBER — 5 Okt 2026). */
export function pesanLayakReaksi(db: Database.Database, chatId: string, msgId: number): { id: number; kanal: string | null; pengirim: string | null; pada_pesan: number } | null {
  const r = db.prepare("SELECT id, kanal, pengirim, pada_pesan, ca_json FROM badi_pesan WHERE chat_id = ? AND msg_id = ?").get(chatId, msgId) as
    { id: number; kanal: string | null; pengirim: string | null; pada_pesan: number; ca_json: string | null } | undefined;
  if (!r) return null;
  return (pengirimBadidog(r.pengirim) && kanalReaksi(r.kanal)) || (kanalMember(r.kanal) && adaCaJson(r.ca_json)) ? r : null;
}

export type SumberReaksi = "pesan" | "update" | "pindai";
export interface InputRekam {
  chatId: string; msgId: number; reaksi: ReaksiTerurai; sumber: SumberReaksi; now: number;
  /** true = pindaian pertama sesudah fitur dipasang: baris BARU ditandai awal = 1 (bukan pemicu). */
  awal?: boolean;
  /** GetMessageReactionsList untuk satu emoji (null = tidak bisa / gagal). Dipanggil hanya bila perlu. */
  ambilDaftar?: (emoji: string) => Promise<PenggunaReaksi[] | null>;
}
export interface HasilRekam { dicatat: boolean; baru: number; jempolPemilikBaru: number; daftarDipanggil: boolean; tanpaPengguna: boolean }

/**
 * Catat reaksi satu pesan badidogbot. Idempoten: (chat, msg, emoji, pengguna) unik; `pada_dilihat` = pertama kali terlihat, TIDAK PERNAH
 * ditimpa. Daftar lengkap 👍 (GetMessageReactionsList) diminta hanya bila `canSeeList`, hitungan 👍 > pemberi 👍 yang sudah dikenali, dan
 * hitungan 👍 berubah sejak pencatatan sebelumnya (hemat panggilan).
 */
export async function rekamReaksiBadi(db: Database.Database, x: InputRekam): Promise<HasilRekam> {
  const hasil: HasilRekam = { dicatat: false, baru: 0, jempolPemilikBaru: 0, daftarDipanggil: false, tanpaPengguna: false };
  if (!pesanLayakReaksi(db, x.chatId, x.msgId)) return hasil;
  const kunciP = (p: PenggunaReaksi): string => `${p.emoji}|${p.userId ?? ""}|${p.kanalId ?? ""}|${p.userId || p.kanalId ? "" : p.username ?? ""}`;
  const daftar = new Map<string, PenggunaReaksi>();
  for (const p of x.reaksi.daftar) daftar.set(kunciP(p), p);

  const jempol = x.reaksi.hitung.get(EMOJI_PILIH) ?? 0;
  const dikenaliDb = (db.prepare("SELECT COUNT(*) n FROM badi_reaksi WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pengguna <> ?").get(x.chatId, x.msgId, EMOJI_PILIH, PENGGUNA_HITUNG) as { n: number }).n;
  const hitungLama = (db.prepare("SELECT jumlah FROM badi_reaksi WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pengguna = ?").get(x.chatId, x.msgId, EMOJI_PILIH, PENGGUNA_HITUNG) as { jumlah: number } | undefined)?.jumlah;
  const jempolTerlihat = [...daftar.values()].filter((p) => p.emoji === EMOJI_PILIH).length;
  if (jempol > Math.max(jempolTerlihat, dikenaliDb) && x.reaksi.bisaLihatDaftar && x.ambilDaftar && hitungLama !== jempol) {
    hasil.daftarDipanggil = true;
    const d = await x.ambilDaftar(EMOJI_PILIH);
    for (const p of d ?? []) daftar.set(kunciP(p), p);
  }

  const pem = daftarPemilik();
  const awal = x.awal ? 1 : 0;
  const ins = db.prepare(`INSERT OR IGNORE INTO badi_reaksi (chat_id, msg_id, emoji, pengguna, pemilik, jumlah, tanpa_pengguna, sumber, pada_reaksi, pada_dilihat, terakhir_dilihat, awal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const segarkan = db.prepare("UPDATE badi_reaksi SET terakhir_dilihat = ?, pada_reaksi = COALESCE(pada_reaksi, ?) WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pengguna = ?");
  const hitungUpsert = db.prepare(`INSERT INTO badi_reaksi (chat_id, msg_id, emoji, pengguna, pemilik, jumlah, tanpa_pengguna, sumber, pada_reaksi, pada_dilihat, terakhir_dilihat, awal)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?, NULL, ?, ?, ?)
    ON CONFLICT (chat_id, msg_id, emoji, pengguna) DO UPDATE SET jumlah = excluded.jumlah, tanpa_pengguna = excluded.tanpa_pengguna, terakhir_dilihat = excluded.terakhir_dilihat`);
  db.transaction(() => {
    for (const p of daftar.values()) {
      const id = identitasReaksi(p, pem);
      const r = ins.run(x.chatId, x.msgId, p.emoji, id.pengguna, id.pemilik ? 1 : 0, 1, 0, x.sumber, p.padaReaksi, x.now, x.now, awal);
      if (r.changes === 1) { hasil.baru++; if (id.pemilik && p.emoji === EMOJI_PILIH) hasil.jempolPemilikBaru++; }
      else segarkan.run(x.now, p.padaReaksi, x.chatId, x.msgId, p.emoji, id.pengguna);
    }
    // baris hitungan per emoji; tanpa_pengguna = pemberi reaksi emoji itu tidak semuanya dikenali
    for (const [emoji, n] of x.reaksi.hitung) {
      const dikenal = (db.prepare("SELECT COUNT(*) n FROM badi_reaksi WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pengguna <> ?").get(x.chatId, x.msgId, emoji, PENGGUNA_HITUNG) as { n: number }).n;
      const tanpa = dikenal < n ? 1 : 0;
      if (tanpa && emoji === EMOJI_PILIH) hasil.tanpaPengguna = true;
      hitungUpsert.run(x.chatId, x.msgId, emoji, PENGGUNA_HITUNG, n, tanpa, x.sumber, x.now, x.now, awal);
    }
  })();
  hasil.dicatat = true;
  return hasil;
}

// ---------------------------------------------------------------------------
// PINDAI ULANG BERKALA (dipanggil sesiPengguna tiap INTERVAL_PINDAI_MS dengan klien produksi)
// ---------------------------------------------------------------------------
export interface KlienReaksi {
  /** getMessages(peer, { ids }) — elemen boleh undefined (pesan terhapus). */
  ambilPesan(chatId: string, ids: number[]): Promise<Array<{ id?: number; reactions?: unknown } | undefined>>;
  /** messages.GetMessageReactionsList mentah (reactions + users) untuk satu emoji. */
  daftarReaksi(chatId: string, msgId: number, emoji: string): Promise<unknown>;
}
export interface RingkasPindai {
  pada: number; awal: boolean; pesan: number; dibaca: number; adaReaksi: number; bisaLihatDaftar: number; tidakBisaLihatDaftar: number;
  daftarDipanggil: number; daftarGagal: number; barisBaru: number; jempolPemilikBaru: number; jempolTanpaPengguna: number; berhenti: string | null;
}

let pindaiJalan = false;
/**
 * Pesan badidogbot ≤ 24 jam di 3 topik → getMessages(ids) per 100 → rekamReaksiBadi. Pindaian PERTAMA (kv badi_reaksi_mulai kosong)
 * menandai baris barunya awal = 1 (tumpukan sebelum fitur dipasang — bukan pemicu). FLOOD_WAIT → berhenti, dicoba lintasan berikutnya.
 */
export async function pindaiReaksiBadi(k: KlienReaksi, db: Database.Database = getDb(), now = Date.now()): Promise<RingkasPindai | null> {
  if (pindaiJalan) return null;
  pindaiJalan = true;
  const r: RingkasPindai = { pada: now, awal: !kvGet(KV_MULAI), pesan: 0, dibaca: 0, adaReaksi: 0, bisaLihatDaftar: 0, tidakBisaLihatDaftar: 0, daftarDipanggil: 0, daftarGagal: 0, barisBaru: 0, jempolPemilikBaru: 0, jempolTanpaPengguna: 0, berhenti: null };
  try {
    const tempat = KANAL_REAKSI.map(() => "?").join(", ");
    const rows = db.prepare(`SELECT chat_id, msg_id FROM badi_pesan WHERE pada_pesan >= ? AND chat_id IS NOT NULL
        AND ((pengirim LIKE 'badidog%' AND lower(kanal) IN (${tempat})) OR (lower(kanal) = ? AND ca_json IS NOT NULL AND ca_json <> '[]'))
        ORDER BY pada_pesan`)
      .all(now - JENDELA_PINDAI_MS, ...KANAL_REAKSI, KANAL_REAKSI_MEMBER) as Array<{ chat_id: string; msg_id: number }>;
    r.pesan = rows.length;
    const perChat = new Map<string, number[]>();
    for (const x of rows) perChat.set(x.chat_id, [...(perChat.get(x.chat_id) ?? []), x.msg_id]);
    let sisaDaftar = MAKS_DAFTAR_PER_LINTASAN;
    luar: for (const [chatId, ids] of perChat) {
      for (let i = 0; i < ids.length; i += 100) {
        let pesan: Array<{ id?: number; reactions?: unknown } | undefined>;
        try { pesan = await k.ambilPesan(chatId, ids.slice(i, i + 100)); } catch (err) {
          r.berhenti = String(err).slice(0, 160);
          break luar;
        }
        for (const m of pesan) {
          if (!m || typeof m.id !== "number") continue;
          r.dibaca++;
          const urai = uraiReaksiTelegram(m.reactions);
          if (!urai || urai.hitung.size === 0) continue;
          r.adaReaksi++;
          if (urai.bisaLihatDaftar) r.bisaLihatDaftar++; else r.tidakBisaLihatDaftar++;
          const h = await rekamReaksiBadi(db, {
            chatId, msgId: m.id, reaksi: urai, sumber: "pindai", now, awal: r.awal,
            ambilDaftar: async (emoji) => {
              if (sisaDaftar <= 0 || r.berhenti) return null;
              sisaDaftar--; r.daftarDipanggil++;
              try { return uraiDaftarReaksi(await k.daftarReaksi(chatId, m.id!, emoji)); } catch (err) {
                r.daftarGagal++;
                if (/FLOOD/i.test(String(err))) r.berhenti = String(err).slice(0, 160);
                return null;
              }
            },
          });
          r.barisBaru += h.baru; r.jempolPemilikBaru += h.jempolPemilikBaru; if (h.tanpaPengguna) r.jempolTanpaPengguna++;
        }
        if (r.berhenti) break luar;
      }
    }
    if (r.awal && !r.berhenti) kvSet(KV_MULAI, String(now));
    kvSetJson(KV_STATUS, r);
    if (r.jempolPemilikBaru || r.berhenti || r.awal) logger.info({ ...r }, "MEMEBADI: pindai reaksi");
    if (r.adaReaksi > 0 && r.bisaLihatDaftar === 0 && !kvGet("badi_reaksi_log_tersembunyi")) {
      kvSet("badi_reaksi_log_tersembunyi", String(now));
      logger.warn("MEMEBADI: grup tidak memberi daftar pemberi reaksi (canSeeList false) — hanya hitungan per emoji yang tercatat (tanpa_pengguna)");
    }
    return r;
  } finally { pindaiJalan = false; }
}
