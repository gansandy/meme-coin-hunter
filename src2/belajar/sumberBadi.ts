// ============================================================================
// SUMBER BADI — grup Telegram MEMEBADI sebagai sumber yang DIUKUR, bukan dipercaya (18 Sep 2026).
//
// Pemilik anggota grup MEMEBADI (96 anggota) berisi bot sinyal buatan orang lain (TokenScan admin,
// BADIDOG; pemilik grup Badidoyo). Topik yang terlihat: CA grade A, CA DARI MEMBER, TOKEN HOT DI X
// (X-SHILL RADAR), RINGKASAN HARIAN, INFO PENTING, BADI ALPHA, PNL. Pemilik: "kita bisa pelajari ini."
//
// SIKAP MODUL INI. Grup sinyal hanya memamerkan kartu menang ("$XP 28.8x · Called at $61.75K · 1d 10h 8m").
// Kartu semacam itu di sini BUKAN sinyal dan BUKAN bukti: ia disimpan sebagai KLAIM HASIL (`dari_klaim = 1`)
// yang justru dipakai mengukur seberapa selektif pameran mereka — berapa call LAIN yang gagal pada periode
// yang sama. Rekam jejak yang sah hanya dihitung dari call yang kita lihat LANGSUNG saat terjadi.
//
// STATUS: `catat-saja`. Modul ini tidak membuka posisi, tidak mengirim kartu, tidak memasukkan apa pun ke
// antrean call smart money. Ambang & kondisi stop untuk kemungkinan varian paper BD didaftarkan lebih dulu
// sebagai RANCANGAN di `keputusan/aturanVersi.ts` (BD-1) supaya tidak bisa disetel ulang setelah melihat hasil.
//
// Diuji: `src2/alat/uji-sumber-badi.ts`. Rapor: `src2/alat/rapor-sumber-badi.ts` → `docs/riset/sumber-badi.md`.
// ============================================================================
import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { estimasiBiayaPulangPergi } from "../dagang/biaya.js";
import { bacaAngkaSkala, hitungHasilCall, resolusiSebutan } from "./kolCall.js";
import { ekstrakCa } from "../util/ca.js";
import { kunciCa } from "../pipa/identitas.js";
import { logger } from "../util/logger.js";

const JAM = 3_600_000;

export type JenisBadi = "klaim-hasil" | "sinyal" | "x-shill" | "ringkasan" | "ca-member" | "lain";

export interface KartuBadi {
  jenis: JenisBadi;
  ticker: string | null;
  /** CA yang disebut (urut kemunculan); kosong bila pesan hanya menyebut ticker. */
  ca: string[];
  /** mcap yang MEREKA sebut ("Called at"/MC), USD. */
  mcapSaat: number | null;
  /** 28.8 dari "28.8x" — hanya untuk jenis klaim-hasil. */
  klaimKali: number | null;
  /** "1d 10h 8m" → 2048 menit. */
  klaimDurasiMenit: number | null;
  /** baris status apa adanya, mis. "TURUN — SINYAL CAMPUR". */
  status: string | null;
}

// ---------------------------------------------------------------------------
// 1. PARSER (murni — tanpa DB, tanpa jaringan)
// ---------------------------------------------------------------------------

/** "$XP 28.8x · Called at $61.75K · 1d 10h 8m" — kartu hasil retrospektif TokenScan. */
const RE_KLAIM = /\$?([A-Za-z][A-Za-z0-9_]{1,14})\s*[·|:\-—]*\s*(\d+(?:[.,]\d+)?)\s*x\b[^\n]{0,40}?called\s*at\s*\$?\s*(\d+(?:[.,]\d+)?)\s*(k|m|b)?/i;
/** "1d 10h 8m", "10h 8m", "45m" */
const RE_DURASI = /(?:(\d+)\s*d)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)(?![a-z])/i;
const RE_MCAP = /\b(?:mc|mcap|market\s?cap|called\s*at|cap)\b\s*[:=]?\s*\$?\s*(\d{1,3}(?:[.,]\d{3})+(?![.,]?\d)|\d+(?:[.,]\d+)?)\s*(k|m|b|rb|jt)?/i;
const RE_TICKER = /\$([A-Za-z][A-Za-z0-9_]{1,14})\b/;
const RE_XSHILL = /x[-\s]?shill(?:\s*radar)?|token\s+hot\s+di\s+x/i;
const RE_RINGKASAN = /ringkasan\s+harian|rekap\s+harian|daily\s+(?:recap|summary|report)/i;

/** "1d 10h 8m" → menit. null bila tidak ada pola durasi sama sekali. */
export function durasiMenit(teks: string): number | null {
  const m = RE_DURASI.exec(teks);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  const d = Number(m[1] ?? 0), h = Number(m[2] ?? 0), mnt = Number(m[3] ?? 0);
  const total = d * 1440 + h * 60 + mnt;
  return total > 0 ? total : null;
}

/** Baris status: baris pertama yang memuat kata status khas kartu BADI ALPHA. */
function bacaStatus(baris: string[]): string | null {
  const b = baris.find((x) => /\b(sinyal|signal)\b/i.test(x) && /[—\-–]/.test(x));
  if (b) return b.replace(/^[^A-Za-z0-9]+/, "").trim().slice(0, 120) || null;
  const c = baris.find((x) => /^\s*[⚠🔴🟢🟡❗]/.test(x));
  return c ? c.replace(/^[^A-Za-z0-9]+/, "").trim().slice(0, 120) || null : null;
}

/**
 * Kenali satu pesan grup MEMEBADI. `kanal` (nama topik forum) hanya PETUNJUK: bentuk teks selalu menang,
 * karena kartu hasil retrospektif juga muncul di topik sinyal (CA grade A).
 */
export function uraiPesanBadi(teks: string, o: { kanal?: string | null } = {}): KartuBadi {
  const baris = teks.split("\n").map((b) => b.trim()).filter(Boolean);
  const ca = ekstrakCa(teks);
  const kanal = (o.kanal ?? "").toLowerCase();
  const kosong: KartuBadi = { jenis: "lain", ticker: null, ca, mcapSaat: null, klaimKali: null, klaimDurasiMenit: null, status: null };

  const tk = (t: string | null | undefined): string | null => (t ? t.toUpperCase() : null);

  // (a) KARTU HASIL RETROSPEKTIF — "28.8x · Called at $61.75K". Ini KLAIM, bukan sinyal.
  const k = RE_KLAIM.exec(teks);
  if (k) {
    const mcap = bacaAngkaSkala(k[3]!, k[4] ?? "");
    // durasi dicari SESUDAH potongan "Called at ..." supaya angka mcap tidak terbaca sebagai menit
    const sisa = teks.slice(k.index + k[0].length);
    return {
      ...kosong, jenis: "klaim-hasil", ticker: tk(k[1]), mcapSaat: mcap,
      klaimKali: Number(k[2]!.replace(",", ".")), klaimDurasiMenit: durasiMenit(sisa),
      status: null,
    };
  }

  const ticker = tk(RE_TICKER.exec(teks)?.[1] ?? null);
  const mm = RE_MCAP.exec(teks);
  const mcapSaat = mm ? bacaAngkaSkala(mm[1]!, mm[2] ?? "") : null;
  const status = bacaStatus(baris);

  // (d) RINGKASAN HARIAN — banyak token sekaligus, bukan call tunggal
  if (RE_RINGKASAN.test(teks) || kanal.includes("ringkasan")) return { ...kosong, jenis: "ringkasan", ticker, mcapSaat: null, status };
  // (c) X-SHILL RADAR — atensi X, bukan ajakan masuk
  if (RE_XSHILL.test(teks) || kanal.includes("hot di x") || kanal.includes("shill")) return { ...kosong, jenis: "x-shill", ticker, mcapSaat, status };
  // (e) CA DARI MEMBER — anggota menempel CA; bukan produk bot grup
  if (kanal.includes("dari member") || kanal.includes("member")) return { ...kosong, jenis: "ca-member", ticker, mcapSaat, status };
  // (b) SINYAL/ALERT — ada CA (dengan atau tanpa mcap/status)
  if (ca.length > 0) return { ...kosong, jenis: "sinyal", ticker, mcapSaat, status };
  return { ...kosong, ticker, mcapSaat, status };
}

/** Jenis pesan yang layak menjadi baris `badi_call` (menunjuk satu token tertentu). */
export function jenisMenjadiCall(j: JenisBadi): boolean {
  return j === "sinyal" || j === "ca-member" || j === "x-shill" || j === "klaim-hasil";
}

// ---------------------------------------------------------------------------
// 2. PENYIMPANAN (status catat-saja — tidak memicu apa pun)
// ---------------------------------------------------------------------------

export interface PesanBadi {
  /** waktu ASLI pesan (msg.date × 1000) — dasar semua pengukuran. */
  padaPesan: number;
  /** saat proses kita menerimanya — selisihnya adalah jeda eksekusi kita. */
  padaTerima: number;
  chat: string;
  chatId: string;
  topId: number | null;
  msgId: number;
  pengirim: string | null;
  teks: string;
  /** msg.editDate × 1000 — ringkasan harian mereka disunting berkali-kali dalam satu hari (migrasi 094). */
  editDate?: number | null;
  /** asal forward, sudah diringkas & disamarkan ("kanal: …" / "anggota#…"); null = bukan forward. */
  fwdDari?: string | null;
  /** pesan membawa media (foto/video/stiker/dokumen) — gambarnya sendiri ada di data/badi-media/. */
  punyaMedia?: boolean;
  /** msg.groupedId — album: beberapa gambar dikirim sebagai satu pesan di layar. */
  groupedId?: string | null;
  // ── INTAKE-1 (19 Sep 2026, audit PM Astra): KONTEKS pesan. Kasus nyata 19 Sep: pemilik grup mengetik "Cek" sebagai BALASAN ke
  //    pesan ber-CA — teksnya sendiri tanpa CA, token tidak pernah dikenali. Ketiganya hanya SUMBER CA; teks tersimpan tetap `teks`.
  /** msg_id pesan yang DIBALAS (bukan akar topik forum). CA-nya dicari di `badi_pesan` lebih dulu (tanpa jaringan). */
  balasKeMsgId?: number | null;
  /** teks pesan yang dibalas bila pembaca sempat mengambilnya (cadangan bila pesan itu tidak ada di DB). */
  teksBalasan?: string | null;
  /** URL di entitas tautan (MessageEntityTextUrl / tombol) — CA sering hanya ada di URL dexscreener/gmgn, bukan di teks. */
  urlEntitas?: string[];
}

export type AsalCa = "teks" | "tautan" | "balasan" | "suntingan";

/**
 * Handle yang boleh disimpan apa adanya: bot & pemilik grup, bukan anggota biasa.
 * Percakapan anggota adalah data pribadi orang lain — nama mereka tidak pernah masuk DB/dokumen kita.
 */
const HANDLE_PUBLIK = /^(tokenscan|badidog|badidoyo|memebadi)/i;

/** `anggota#<hash>` yang konsisten antar-run (backfill & pembaca live memakai fungsi yang sama). */
export function samarkanPengirim(username: string | null, id: string | null): string | null {
  if (username && HANDLE_PUBLIK.test(username)) return username.toLowerCase();
  const kunci = id ?? username;
  if (!kunci) return null;
  return `anggota#${createHash("sha1").update(String(kunci)).digest("hex").slice(0, 6)}`;
}

/** Nama kanal/topik dari id topik forum, lewat config `badi.topik`. */
export function namaKanal(topId: number | null): string | null {
  if (topId == null) return null;
  const peta = getConfig().badi.topik;
  return peta[String(topId)] ?? null;
}

/**
 * Catat satu pesan MEMEBADI + call-call yang bisa dikenali. Mengembalikan jumlah baris `badi_call` baru.
 * TIDAK PERNAH membuka posisi, mengirim kartu, atau memasukkan CA ke antrean call smart money.
 */
export async function prosesPesanBadi(p: PesanBadi, o: { db?: Database.Database; resolusi?: ResolusiFn } = {}): Promise<number> {
  const db = o.db ?? getDb();
  const kanal = namaKanal(p.topId);
  const kartu = uraiPesanBadi(p.teks, { kanal });
  const r = db.prepare(
    `INSERT OR IGNORE INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, top_id, kanal, msg_id, pengirim,
       jenis, ticker, status, mcap_saat, klaim_kali, klaim_durasi_menit, ca_json, teks,
       edit_date, fwd_dari, punya_media, grouped_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(p.padaPesan, p.padaTerima, p.chat, p.chatId, p.topId, kanal, p.msgId, p.pengirim,
    kartu.jenis, kartu.ticker, kartu.status, kartu.mcapSaat, kartu.klaimKali, kartu.klaimDurasiMenit,
    JSON.stringify(kartu.ca), p.teks.slice(0, 4000),
    p.editDate ?? null, p.fwdDari ?? null, p.punyaMedia ? 1 : 0, p.groupedId ?? null);
  if (r.changes === 0) return 0; // pesan sudah pernah dicatat
  const pesanId = Number(r.lastInsertRowid);
  // VARIAN BP (18 Sep 2026, perintah pemilik "ikuti signal group meme badi live"): satu-satunya jalur yang
  // BOLEH bertindak atas pesan MEMEBADI. Dipasang di sini supaya SETIAP pesan baru (call, kalimat instruksi,
  // kartu TRADING PLAN, pembatalan) lewat satu pintu, dan idempoten karena hanya jalan saat baris ini BARU.
  // Modul ini sendiri tetap `catat-saja`: ia tidak membuka posisi dan tidak mengirim kartu.
  if (getConfig().badiPlan.aktif) {
    void import("./mesinBp.js")
      .then((m) => m.prosesPesanBp({ padaPesan: p.padaPesan, padaTerima: p.padaTerima, msgId: p.msgId, kanal, pengirim: p.pengirim, teks: p.teks }))
      .catch((err) => logger.warn({ err: String(err) }, "BP: hook pesan gagal"));
  }
  // BANDING MEMEBADI vs PIPA (19 Sep 2026, perintah pemilik "setiap dia ada CA baru coba test di tempat kita"): pola hook yang sama
  // dengan BP — hanya saat baris BARU. Hook ini cuma MENGANTRE di badi_banding (tanpa jaringan); cek & kartu dikerjakan job
  // `pipa-banding`. Tidak memasukkan token ke corong, tidak menyentuh mesinBp.
  if (getConfig().pipa.aktif && getConfig().pipa.banding.aktif) {
    void import("../pipa/bandingBadi.js")
      .then((m) => m.hookPesanBanding({ pesanId, padaPesan: p.padaPesan, msgId: p.msgId, kanal, pengirim: p.pengirim, teks: p.teks, jenis: kartu.jenis }, db))
      .catch((err) => logger.warn({ err: String(err) }, "banding MEMEBADI: hook pesan gagal"));
  }
  // CA dari KONTEKS (tautan / pesan yang dibalas) — hanya bila teks sendiri tidak memuat CA.
  const konteks = kartu.ca.length > 0 ? [] : caKonteksBadi(db, p);
  const pewaris = konteks.length > 0 && bolehMewarisiCa(kartu.jenis, p.pengirim);
  if ((konteks.length > 0 || p.balasKeMsgId != null) && kolomAda(db, "badi_pesan", "ca_konteks_json")) db.prepare("UPDATE badi_pesan SET ca_konteks_json = ?, balas_ke_msg_id = ? WHERE id = ?").run(konteks.length ? JSON.stringify(konteks) : null, p.balasKeMsgId ?? null, pesanId);
  if (!jenisMenjadiCall(kartu.jenis) && !pewaris) return 0;

  const dariKlaim = kartu.jenis === "klaim-hasil";
  // Waktu call sebenarnya untuk kartu pamer = saat kartu dikirim MINUS durasi yang mereka klaim.
  const padaCall = dariKlaim && kartu.klaimDurasiMenit != null ? p.padaPesan - kartu.klaimDurasiMenit * 60_000 : p.padaPesan;
  const jedaDetik = Math.max(0, Math.round((p.padaTerima - p.padaPesan) / 1000));
  const dasar: Omit<BahanCall, "ca" | "asalCa"> = { pesanId, msgId: p.msgId, pada: padaCall, kanal, jenis: jenisMenjadiCall(kartu.jenis) ? kartu.jenis : "sinyal", dariKlaim, ticker: kartu.ticker, mcapSaat: kartu.mcapSaat, klaimKali: kartu.klaimKali, jedaDetik };

  let n = 0;
  const target: Array<{ ca: string | null; asalCa: AsalCa }> = kartu.ca.length > 0 ? kartu.ca.map((ca) => ({ ca, asalCa: "teks" as const }))
    : pewaris ? konteks.map((k) => ({ ca: k.ca, asalCa: k.asal })) : [{ ca: null, asalCa: "teks" as const }];
  for (const t of target) {
    if (t.ca === null && !kartu.ticker) continue; // tidak ada yang bisa diidentifikasi
    if ((await bangunCallBadi(db, { ...dasar, ...t }, o.resolusi, p.padaTerima)) === "DIBUAT") n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// 2b. INTAKE-1 — konteks CA, pembangun call idempoten, antrean resolusi TAHAN RESTART (19 Sep 2026)
// ---------------------------------------------------------------------------

/**
 * MURNI. Bentuk pesan GramJS → konteks intake. Di grup FORUM, pesan yang ditulis LANGSUNG di sebuah topik membawa
 * `replyTo.replyToMsgId` = id akar topik (forumTopic = true, tanpa replyToTopId) — itu BUKAN balasan. Balasan sejati di dalam
 * topik membawa replyToTopId (akar) + replyToMsgId (pesan yang dibalas). Di topik umum (General) balasan = replyToMsgId saja.
 * URL: entitas MessageEntityTextUrl (`url`) + tombol inline ber-URL. Entitas MessageEntityUrl sudah ada di teks.
 */
export function konteksDariPesanTelegram(msg: unknown): { balasKeMsgId: number | null; urlEntitas: string[] } {
  const m = (msg ?? {}) as {
    replyTo?: { replyToMsgId?: number; replyToTopId?: number; forumTopic?: boolean } | null;
    entities?: Array<{ url?: unknown }> | null;
    replyMarkup?: { rows?: Array<{ buttons?: Array<{ url?: unknown }> }> } | null;
  };
  const rt = m.replyTo ?? null;
  const balasKeMsgId = rt && typeof rt.replyToMsgId === "number" && !(rt.forumTopic && rt.replyToTopId == null) ? rt.replyToMsgId : null;
  const url: string[] = [];
  for (const e of m.entities ?? []) if (typeof e?.url === "string" && e.url) url.push(e.url);
  for (const r of m.replyMarkup?.rows ?? []) for (const b of r.buttons ?? []) if (typeof b?.url === "string" && b.url) url.push(b.url);
  return { balasKeMsgId, urlEntitas: [...new Set(url)].slice(0, 20) };
}

export type ResolusiFn = typeof resolusiSebutan;
export interface BahanCall {
  pesanId: number; msgId: number | null; pada: number; kanal: string | null; jenis: JenisBadi; dariKlaim: boolean;
  ticker: string | null; ca: string | null; asalCa: AsalCa; mcapSaat: number | null; klaimKali: number | null; jedaDetik: number | null;
}
export type HasilBangunCall = "DIBUAT" | "SUDAH_ADA" | "UNRESOLVED" | "AMBIGU";

/** Jeda retry (menit) — maks 4 percobaan ulang; lebih tua dari `KEDALUWARSA_RESOLUSI_JAM` → EXPIRED (disimpan, tidak dihapus). */
export const JEDA_RESOLUSI_MENIT = [1, 5, 15, 45] as const;
export const KEDALUWARSA_RESOLUSI_JAM = 6;

const adaTabelBadi = (db: Database.Database, n: string): boolean => { try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n); } catch { return false; } };

/** Pewarisan CA konteks: hanya bot/pemilik grup (handle publik + `badiPlan.pemilikGrup`) atau pesan di kanal yang memang ber-jenis call. */
function bolehMewarisiCa(jenis: JenisBadi, pengirim: string | null): boolean {
  if (jenis === "ringkasan" || jenis === "klaim-hasil") return false;
  if (jenisMenjadiCall(jenis)) return true;
  if (!pengirim) return false;
  const pemilik = (() => { try { return getConfig().badiPlan.pemilikGrup.map((x) => x.toLowerCase()); } catch { return [] as string[]; } })();
  return HANDLE_PUBLIK.test(pengirim) || pemilik.includes(pengirim.toLowerCase());
}

/**
 * CA dari KONTEKS pesan, urut prioritas: URL entitas → pesan yang dibalas (DB `badi_pesan` dulu, lalu `teksBalasan`).
 * MURNI terhadap jaringan. Dedup memakai `kunciCa` (Solana peka huruf — dua ejaan = dua token).
 */
export function caKonteksBadi(db: Database.Database, p: Pick<PesanBadi, "chatId" | "balasKeMsgId" | "teksBalasan" | "urlEntitas">): Array<{ ca: string; asal: AsalCa }> {
  const out: Array<{ ca: string; asal: AsalCa }> = []; const lihat = new Set<string>();
  const tambah = (ca: string, asal: AsalCa): void => { const k = kunciCa(null, ca); if (lihat.has(k)) return; lihat.add(k); out.push({ ca, asal }); };
  for (const u of p.urlEntitas ?? []) for (const ca of ekstrakCa(u)) tambah(ca, "tautan");
  if (p.balasKeMsgId != null) {
    const r = db.prepare("SELECT ca_json, teks FROM badi_pesan WHERE chat_id = ? AND msg_id = ?").get(p.chatId, p.balasKeMsgId) as { ca_json: string | null; teks: string | null } | undefined;
    let dariDb: string[] = [];
    try { dariDb = r ? (JSON.parse(r.ca_json ?? "[]") as string[]) : []; } catch { dariDb = []; }
    if (!dariDb.length && r?.teks) dariDb = ekstrakCa(r.teks);
    for (const ca of dariDb) tambah(ca, "balasan");
  }
  if (p.teksBalasan) for (const ca of ekstrakCa(p.teksBalasan)) tambah(ca, "balasan");
  return out.slice(0, 6);
}

function antreResolusi(db: Database.Database, b: BahanCall, status: "UNRESOLVED" | "AMBIGU", kode: string, galat: string, now: number): void {
  if (!adaTabelBadi(db, "badi_resolusi_antre")) { logger.warn({ galat }, "sumberBadi: resolusi gagal & tabel antrean belum ada (migrasi 108)"); return; }
  const kunci = b.ca ? kunciCa(null, b.ca) : `$${(b.ticker ?? "?").toUpperCase()}`;
  db.prepare(
    `INSERT INTO badi_resolusi_antre (pesan_id, msg_id, kunci, ticker, ca, asal_ca, status, kode, percobaan, coba_lagi_pada, galat, bahan_json, dibuat, diperbarui)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
     ON CONFLICT (pesan_id, kunci) DO UPDATE SET galat = excluded.galat, diperbarui = excluded.diperbarui`,
  ).run(b.pesanId, b.msgId, kunci, b.ticker, b.ca, b.asalCa, status, kode, status === "UNRESOLVED" ? now + JEDA_RESOLUSI_MENIT[0] * 60_000 : null, galat.slice(0, 300), JSON.stringify(b), now, now);
}

/**
 * Satu (pesan, CA|ticker) → baris `badi_call`. IDEMPOTEN (kunci = pesan_id + kunciCa). Gagal resolusi TIDAK hilang:
 *   • pengambilan data melempar galat → antrean UNRESOLVED [FETCH_FAILED] (retry terbatas, tahan restart);
 *   • ticker tanpa CA yang tidak/belum ditemukan → UNRESOLVED [UNRESOLVED_CA]; ticker AMBIGU → status AMBIGU (final, terlihat;
 *     tidak pernah ditebak).
 * TIDAK membuka posisi, TIDAK memanggil mesinBp — hanya menulis call.
 */
export async function bangunCallBadi(db: Database.Database, b: BahanCall, resolusi: ResolusiFn = resolusiSebutan, now = Date.now()): Promise<HasilBangunCall> {
  let h: Awaited<ReturnType<ResolusiFn>>;
  try {
    // Resolusi ticker→CA memakai jalur yang sudah ada (kolCall.resolusiSebutan) — tidak diduplikasi di sini.
    h = await resolusi(b.ticker, b.ca, null, { db });
  } catch (err) {
    antreResolusi(db, b, "UNRESOLVED", "FETCH_FAILED", String(err instanceof Error ? err.message : err), now);
    logger.warn({ err: String(err), msgId: b.msgId }, "sumberBadi: resolusi call gagal → antrean UNRESOLVED");
    return "UNRESOLVED";
  }
  const u = h.utama;
  const caFinal = b.ca ?? (h.ambigu ? null : u?.ca ?? null);
  if (!caFinal) {
    // ticker ambigu → lebih baik kosong daripada token salah — TETAPI tercatat, bukan hilang
    antreResolusi(db, b, h.ambigu ? "AMBIGU" : "UNRESOLVED", "UNRESOLVED_CA", h.ambigu ? `ticker $${b.ticker} ambigu (${h.kandidat.length} kandidat)` : h.sebab ?? `ticker $${b.ticker} belum ditemukan`, now);
    return h.ambigu ? "AMBIGU" : "UNRESOLVED";
  }
  const kunci = kunciCa(u?.chain ?? null, caFinal);
  const sudah = (db.prepare("SELECT ca FROM badi_call WHERE pesan_id = ?").all(b.pesanId) as Array<{ ca: string | null }>).some((r) => r.ca !== null && kunciCa(null, r.ca) === kunci);
  if (sudah) return "SUDAH_ADA";
  let tokenId: number | null = null;
  if (u && u.chainDidukung) {
    // kunci primer/indeks (chain, address) — TANPA lower(kolom): Solana peka huruf; EVM dicoba ejaan asli lalu huruf kecil
    const q = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?");
    tokenId = (q.get(u.chain, u.ca) as { id: number } | undefined)?.id ?? (kunciCa(u.chain, u.ca) !== u.ca ? (q.get(u.chain, kunciCa(u.chain, u.ca)) as { id: number } | undefined)?.id ?? null : null);
  }
  const punyaAsal = kolomAda(db, "badi_call", "asal_ca");
  db.prepare(
    `INSERT INTO badi_call (pesan_id, pada, kanal, jenis, dari_klaim, ticker, ca, chain, token_id,
       mcap_saat, mcap_kita, likuiditas, klaim_kali, jeda_detik${punyaAsal ? ", asal_ca" : ""})
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${punyaAsal ? ", ?" : ""})`,
  ).run(...[b.pesanId, b.pada, b.kanal, b.jenis, b.dariKlaim ? 1 : 0, b.ticker, caFinal,
    u?.chain ?? null, tokenId, b.mcapSaat, u?.mcap ?? null, u?.liq ?? null, b.klaimKali, b.jedaDetik, ...(punyaAsal ? [b.asalCa] : [])]);
  return "DIBUAT";
}
const kolomAda = (db: Database.Database, tabel: string, kolom: string): boolean => { try { return !!db.prepare(`SELECT 1 FROM pragma_table_info('${tabel}') WHERE name = ?`).get(kolom); } catch { return false; } };

export interface RingkasResolusi { dicoba: number; pulih: number; final: number; kedaluwarsa: number; masihAntre: number }
/** Layani antrean UNRESOLVED yang jatuh tempo. ≤ `maks` baris per panggilan; retry TERBATAS; status selalu terlihat di tabel. */
export async function ulangResolusiBadi(db: Database.Database = getDb(), now = Date.now(), o: { resolusi?: ResolusiFn; maks?: number } = {}): Promise<RingkasResolusi> {
  const r: RingkasResolusi = { dicoba: 0, pulih: 0, final: 0, kedaluwarsa: 0, masihAntre: 0 };
  if (!adaTabelBadi(db, "badi_resolusi_antre")) return r;
  r.kedaluwarsa = db.prepare("UPDATE badi_resolusi_antre SET status = 'EXPIRED', kode = 'EXPIRED', diperbarui = ? WHERE status = 'UNRESOLVED' AND dibuat < ?").run(now, now - KEDALUWARSA_RESOLUSI_JAM * JAM).changes;
  const baris = db.prepare("SELECT id, percobaan, bahan_json FROM badi_resolusi_antre WHERE status = 'UNRESOLVED' AND coba_lagi_pada <= ? ORDER BY coba_lagi_pada LIMIT ?").all(now, o.maks ?? 3) as Array<{ id: number; percobaan: number; bahan_json: string }>;
  for (const x of baris) {
    let b: BahanCall; try { b = JSON.parse(x.bahan_json) as BahanCall; } catch { db.prepare("UPDATE badi_resolusi_antre SET status = 'GAGAL_FINAL', galat = 'bahan_json rusak', diperbarui = ? WHERE id = ?").run(now, x.id); r.final++; continue; }
    r.dicoba++;
    const percobaan = x.percobaan + 1;
    db.prepare("UPDATE badi_resolusi_antre SET percobaan = ?, diperbarui = ? WHERE id = ?").run(percobaan, now, x.id);   // dicatat SEBELUM mencoba (tahan crash)
    const h = await bangunCallBadi(db, b, o.resolusi, now);
    if (h === "DIBUAT" || h === "SUDAH_ADA") { db.prepare("UPDATE badi_resolusi_antre SET status = 'RESOLVED', coba_lagi_pada = NULL, diperbarui = ? WHERE id = ?").run(now, x.id); r.pulih++; }
    else if (h === "AMBIGU") { db.prepare("UPDATE badi_resolusi_antre SET status = 'AMBIGU', coba_lagi_pada = NULL, diperbarui = ? WHERE id = ?").run(now, x.id); r.final++; }
    else if (percobaan >= JEDA_RESOLUSI_MENIT.length) { db.prepare("UPDATE badi_resolusi_antre SET status = 'GAGAL_FINAL', coba_lagi_pada = NULL, diperbarui = ? WHERE id = ?").run(now, x.id); r.final++; }
    else db.prepare("UPDATE badi_resolusi_antre SET status = 'UNRESOLVED', coba_lagi_pada = ?, diperbarui = ? WHERE id = ?").run(now + JEDA_RESOLUSI_MENIT[percobaan]! * 60_000, now, x.id);
  }
  r.masihAntre = (db.prepare("SELECT COUNT(*) n FROM badi_resolusi_antre WHERE status = 'UNRESOLVED'").get() as { n: number }).n;
  return r;
}

let resolusiJalan = false;
/** Job `badi-resolusi` (60 dtk). Hanya menulis `badi_call` / status antrean — tanpa posisi, tanpa kartu, tanpa BP. */
export async function badiResolusiTick(signal?: AbortSignal): Promise<void> {
  if (resolusiJalan || signal?.aborted || !getConfig().badi.aktif) return;
  resolusiJalan = true;
  try {
    const r = await ulangResolusiBadi();
    if (r.dicoba || r.kedaluwarsa) logger.info({ ...r }, "MEMEBADI: antrean resolusi CA");
  } catch (err) { logger.warn({ err: String(err) }, "badiResolusiTick gagal"); } finally { resolusiJalan = false; }
}

/**
 * SUNTINGAN yang kini memuat CA (klaim PM butir 2): versi lama disimpan `catatSuntinganBadi`; CA yang BARU muncul dibangun menjadi
 * `badi_call` (idempoten; `pada` = waktu SUNTINGAN — saat CA benar-benar tersedia, bukan waktu pesan asli; `asal_ca` = 'suntingan').
 * TIDAK memanggil mesinBp dan TIDAK memutar ulang order/rencana historis.
 */
export async function prosesSuntinganBadi(
  p: { chatId: string; msgId: number; teks: string; editDate?: number | null; punyaMedia?: boolean; groupedId?: string | null; urlEntitas?: string[] },
  o: { db?: Database.Database; now?: number; resolusi?: ResolusiFn } = {},
): Promise<{ berubah: boolean; callBaru: number }> {
  const db = o.db ?? getDb(); const now = o.now ?? Date.now();
  const berubah = catatSuntinganBadi(p, { db, now });
  if (!berubah) return { berubah, callBaru: 0 };
  const r = db.prepare("SELECT id, kanal, jenis, ticker, mcap_saat, klaim_kali, ca_json, pengirim FROM badi_pesan WHERE chat_id = ? AND msg_id = ?").get(p.chatId, p.msgId) as
    { id: number; kanal: string | null; jenis: JenisBadi; ticker: string | null; mcap_saat: number | null; klaim_kali: number | null; ca_json: string | null; pengirim: string | null } | undefined;
  if (!r || r.jenis === "ringkasan" || r.jenis === "klaim-hasil") return { berubah, callBaru: 0 };   // rekap/kartu pamer yang disunting BUKAN call baru
  let ca: string[] = []; try { ca = JSON.parse(r.ca_json ?? "[]") as string[]; } catch { ca = []; }
  const target: Array<{ ca: string; asalCa: AsalCa }> = ca.map((c) => ({ ca: c, asalCa: "suntingan" as const }));
  if (!target.length && bolehMewarisiCa(r.jenis, r.pengirim)) for (const u of p.urlEntitas ?? []) for (const c of ekstrakCa(u)) target.push({ ca: c, asalCa: "tautan" });
  if (!target.length || (!jenisMenjadiCall(r.jenis) && !bolehMewarisiCa(r.jenis, r.pengirim))) return { berubah, callBaru: 0 };
  const pada = p.editDate ?? now; let callBaru = 0;
  for (const t of target.slice(0, 6)) {
    const h = await bangunCallBadi(db, { pesanId: r.id, msgId: p.msgId, pada, kanal: r.kanal, jenis: jenisMenjadiCall(r.jenis) ? r.jenis : "sinyal", dariKlaim: false, ticker: r.ticker, ...t, mcapSaat: r.mcap_saat, klaimKali: r.klaim_kali, jedaDetik: Math.max(0, Math.round((now - pada) / 1000)) }, o.resolusi, now);
    if (h === "DIBUAT") callBaru++;
  }
  return { berubah, callBaru };
}

/**
 * Pesan MEMEBADI yang DISUNTING (migrasi 094). Ringkasan harian mereka diedit berkali-kali dalam satu hari —
 * hasil 🟢/🔴/🟡 sebuah call bisa berubah setelah pertama ditulis, dan versi terakhirlah yang kita lihat.
 * Supaya "apa yang tertulis saat itu" tidak hilang: versi LAMA disalin ke `badi_pesan_versi` lebih dulu,
 * baru baris `badi_pesan` diperbarui. Fungsi INI tidak membuat `badi_call`; CA yang baru muncul lewat suntingan ditangani
 * `prosesSuntinganBadi` (INTAKE-1) — idempoten, tanpa memutar ulang BP/order historis.
 * Mengembalikan true bila ada baris yang benar-benar berubah.
 */
export function catatSuntinganBadi(
  p: { chatId: string; msgId: number; teks: string; editDate?: number | null; punyaMedia?: boolean; groupedId?: string | null },
  o: { db?: Database.Database; now?: number } = {},
): boolean {
  const db = o.db ?? getDb();
  const now = o.now ?? Date.now();
  const lama = db.prepare("SELECT id, teks, edit_date FROM badi_pesan WHERE chat_id = ? AND msg_id = ?")
    .get(p.chatId, p.msgId) as { id: number; teks: string; edit_date: number | null } | undefined;
  if (!lama) return false; // pesan asalnya tidak pernah tercatat (mis. media-saja sebelum kolom ini ada)
  const teksBaru = p.teks.slice(0, 4000);
  if (teksBaru === lama.teks && (p.editDate ?? null) === lama.edit_date) return false;
  const kanal = (db.prepare("SELECT kanal FROM badi_pesan WHERE id = ?").get(lama.id) as { kanal: string | null } | undefined)?.kanal ?? null;
  const kartu = uraiPesanBadi(teksBaru, { kanal });
  db.transaction(() => {
    db.prepare(
      `INSERT INTO badi_pesan_versi (pesan_id, chat_id, msg_id, teks_lama, edit_date_lama, edit_date_baru, direkam)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(lama.id, p.chatId, p.msgId, lama.teks, lama.edit_date, p.editDate ?? null, now);
    db.prepare(
      `UPDATE badi_pesan SET teks = ?, edit_date = ?, jenis = ?, ticker = ?, status = ?, mcap_saat = ?,
         klaim_kali = ?, klaim_durasi_menit = ?, ca_json = ?,
         punya_media = CASE WHEN ? = 1 THEN 1 ELSE punya_media END,
         grouped_id = COALESCE(?, grouped_id)
       WHERE id = ?`,
    ).run(teksBaru, p.editDate ?? null, kartu.jenis, kartu.ticker, kartu.status, kartu.mcapSaat,
      kartu.klaimKali, kartu.klaimDurasiMenit, JSON.stringify(kartu.ca),
      p.punyaMedia ? 1 : 0, p.groupedId ?? null, lama.id);
  })();
  return true;
}

// ---------------------------------------------------------------------------
// 3. PENGUKURAN REKAM JEJAK (dari data kita sendiri)
// ---------------------------------------------------------------------------

export interface HasilUkurBadi {
  dasarUkur: number | null;
  puncak6j: number | null; puncak24j: number | null; puncak72j: number | null; dasar7h: number | null;
  maksKali: number | null; ddMaksPct: number | null; rug: boolean | null;
  dariBackfill: boolean;
  layakEksekusi: boolean | null; biayaPct: number | null; alasanTakLayak: string | null;
}

/** Modal uji kelayakan eksekusi — batas bawah & atas ukuran nyata kita (docs/riset/kurva-quote.md). */
export const MODAL_UJI: [number, number] = [8, 38];

/**
 * Kelayakan masuk $8–$38 pada likuiditas yang tercatat: biaya pulang-pergi (biaya.ts) untuk ukuran TERBESAR
 * yang kita pakai. `null` = likuiditas tidak diketahui → tidak dikarang layak maupun tidak layak.
 */
export function kelayakanEksekusiBadi(likuiditas: number | null, chain: string | null):
  { layak: boolean | null; biayaPct: number | null; alasan: string | null } {
  if (likuiditas == null || likuiditas <= 0) return { layak: null, biayaPct: null, alasan: "likuiditas tidak diketahui" };
  const e = estimasiBiayaPulangPergi(MODAL_UJI[1], likuiditas, 1, 2, chain);
  return { layak: e.layak, biayaPct: e.biayaPct, alasan: e.alasanTidakLayak };
}

/**
 * Ukur satu call dari data kita (token_snapshots, cadangan harga_backfill lewat hitungHasilCall).
 * Semua angka boleh `null` — "belum terukur" tidak pernah ditulis sebagai 0.
 */
export function ukurCallBadi(
  db: Database.Database,
  c: { tokenId: number | null; pada: number; mcapSaat: number | null; chain: string | null; ca: string | null; likuiditas: number | null },
  now = Date.now(),
): HasilUkurBadi {
  const eks = kelayakanEksekusiBadi(c.likuiditas, c.chain);
  const kosong: HasilUkurBadi = {
    dasarUkur: null, puncak6j: null, puncak24j: null, puncak72j: null, dasar7h: null,
    maksKali: null, ddMaksPct: null, rug: null, dariBackfill: false,
    layakEksekusi: eks.layak, biayaPct: eks.biayaPct, alasanTakLayak: eks.alasan,
  };
  if (c.tokenId == null) return kosong;
  const h = hitungHasilCall(db, {
    tokenId: c.tokenId, waktu: c.pada, zonaHi: null, mcapSaat: c.mcapSaat,
    chain: c.chain, ca: c.ca, rasioMcap: null,
  }, now);
  const dasar = h.dasarUkur;
  const maksKali = dasar && dasar > 0 && h.puncak72j != null ? h.puncak72j / dasar : null;
  const dd = dasar && dasar > 0 && h.dasar7h != null ? ((h.dasar7h - dasar) / dasar) * 100 : null;
  // "rug/−90 %" hanya dinyatakan bila memang sudah −90 %; belum −90 % sebelum 7 hari lewat = BELUM TAHU (null).
  const tujuhHariLewat = now >= c.pada + 168 * JAM;
  const rug = dd == null ? null : dd <= -90 ? true : tujuhHariLewat ? false : null;
  return {
    ...kosong,
    dasarUkur: dasar, puncak6j: h.puncak6j, puncak24j: h.puncak24j, puncak72j: h.puncak72j, dasar7h: h.dasar7h,
    maksKali, ddMaksPct: dd, rug,
    dariBackfill: h.dariBackfill,
  };
}

/** Ukur ulang semua call yang belum pernah diukur atau yang pengukurannya masih bisa berubah (< 7 hari). */
export function ukurSemuaBadi(db: Database.Database, now = Date.now()): number {
  const rows = db.prepare(
    `SELECT id, token_id tokenId, pada, mcap_saat mcapSaat, chain, ca, likuiditas
     FROM badi_call WHERE diukur_pada IS NULL OR pada > ?`,
  ).all(now - 168 * JAM) as Array<{ id: number; tokenId: number | null; pada: number; mcapSaat: number | null; chain: string | null; ca: string | null; likuiditas: number | null }>;
  const upd = db.prepare(
    `UPDATE badi_call SET dasar_ukur = ?, puncak6j = ?, puncak24j = ?, puncak72j = ?, dasar7h = ?,
       maks_kali = ?, dd_maks_pct = ?, rug = ?, dari_backfill = ?, layak_eksekusi = ?, biaya_pct = ?,
       alasan_tak_layak = ?, diukur_pada = ? WHERE id = ?`,
  );
  let n = 0;
  for (const r of rows) {
    const h = ukurCallBadi(db, r, now);
    upd.run(h.dasarUkur, h.puncak6j, h.puncak24j, h.puncak72j, h.dasar7h, h.maksKali, h.ddMaksPct,
      h.rug == null ? null : h.rug ? 1 : 0, h.dariBackfill ? 1 : 0,
      h.layakEksekusi == null ? null : h.layakEksekusi ? 1 : 0, h.biayaPct, h.alasanTakLayak, now, r.id);
    n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// 4. RINGKASAN JUJUR (denominator penuh, klaim dipisah)
// ---------------------------------------------------------------------------

export interface RingkasBadi {
  kanal: string;
  n: number;
  terukur: number;
  hit2x: number; hit5x: number;
  rug: number;
  ddMedianPct: number | null;
  jedaMedianDetik: number | null;
  layak: number; takLayak: number; layakTakDiketahui: number;
}

const median = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * Ringkasan per kanal. `dariKlaim` memisahkan dua populasi yang TIDAK BOLEH dicampur:
 * false = call yang kita lihat langsung (rekam jejak sah), true = yang hanya kita tahu dari kartu pamer.
 */
export function ringkasBadi(db: Database.Database, o: { dariKlaim?: boolean; sejak?: number; sampai?: number } = {}): RingkasBadi[] {
  const rows = db.prepare(
    `SELECT COALESCE(kanal, '(tanpa topik)') kanal, maks_kali maksKali, dd_maks_pct dd, rug, jeda_detik jeda,
            layak_eksekusi layak, dasar_ukur dasar
     FROM badi_call WHERE dari_klaim = ? AND pada >= ? AND pada <= ?`,
  ).all(o.dariKlaim ? 1 : 0, o.sejak ?? 0, o.sampai ?? Number.MAX_SAFE_INTEGER) as Array<{
    kanal: string; maksKali: number | null; dd: number | null; rug: number | null; jeda: number | null; layak: number | null; dasar: number | null;
  }>;
  const peta = new Map<string, RingkasBadi & { _dd: number[]; _jeda: number[] }>();
  for (const r of rows) {
    let g = peta.get(r.kanal);
    if (!g) {
      g = { kanal: r.kanal, n: 0, terukur: 0, hit2x: 0, hit5x: 0, rug: 0, ddMedianPct: null, jedaMedianDetik: null, layak: 0, takLayak: 0, layakTakDiketahui: 0, _dd: [], _jeda: [] };
      peta.set(r.kanal, g);
    }
    g.n++;
    if (r.dasar != null && r.maksKali != null) {
      g.terukur++;
      if (r.maksKali >= 2) g.hit2x++;
      if (r.maksKali >= 5) g.hit5x++;
    }
    if (r.rug === 1) g.rug++;
    if (r.dd != null) g._dd.push(r.dd);
    if (r.jeda != null) g._jeda.push(r.jeda);
    if (r.layak === 1) g.layak++; else if (r.layak === 0) g.takLayak++; else g.layakTakDiketahui++;
  }
  return [...peta.values()].map((g) => ({
    kanal: g.kanal, n: g.n, terukur: g.terukur, hit2x: g.hit2x, hit5x: g.hit5x, rug: g.rug,
    ddMedianPct: median(g._dd), jedaMedianDetik: median(g._jeda),
    layak: g.layak, takLayak: g.takLayak, layakTakDiketahui: g.layakTakDiketahui,
  })).sort((a, b) => b.n - a.n);
}

/** Jumlah call TERUKUR yang kita lihat langsung — penentu apakah status `catat-saja` boleh naik. */
export function jumlahCallTerukur(db: Database.Database): number {
  return (db.prepare("SELECT COUNT(*) n FROM badi_call WHERE dari_klaim = 0 AND dasar_ukur IS NOT NULL AND maks_kali IS NOT NULL").get() as { n: number }).n;
}
