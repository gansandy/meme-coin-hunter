// ============================================================================
// GRUP SCAN (Rick / TokenScan) — SATU-SATUNYA JALUR MENULIS KE TELEGRAM LEWAT SESI AKUN PEMILIK.
//
// Pemilik membuat sebuah grup Telegram khusus ("Scan Group", 3 anggota: akun pemilik + bot Rick + bot
// TokenScan) dan mengizinkan bot ini MENGIRIM alamat kontrak ke grup itu supaya kartu data tokennya bisa
// kita baca. Bot API tidak bisa dipakai (bot Telegram tidak menerima pesan dari bot lain), jadi jalurnya
// sesi MTProto (GramJS) di `telegram/sesiPengguna.ts` yang selama ini HANYA MEMBACA.
//
// ══════════ PAGAR KERAS (diuji di `src2/alat/uji-scan-grup.ts` — jangan dilonggarkan tanpa perintah pemilik)
//   1. SATU CHAT SAJA. Pengiriman hanya ke chat yang di-whitelist: `scanGrup.chatId`, atau di-resolve dari
//      `scanGrup.judul` PERSIS satu kali saat start. Tidak ketemu / ambigu (≥ 2 chat berjudul sama) /
//      komposisi anggota tidak cocok → fitur MATI + log warn. Tidak ada jalur lain: `jalankanSatu()`
//      hanya bisa memakai peer yang tersimpan di `terpasang`.
//   2. ISI PESAN DIBATASI REGEX. Yang boleh dikirim hanya `^(\/<perintah> |@<bot> )?<CA>$` — CA telanjang,
//      atau CA dengan SATU awalan perintah pindai / mention bot. Apa pun selain itu ditolak, termasuk
//      kalimat yang KEBETULAN memuat CA (kalimat bebas = jalur kebocoran data).
//   3. TIDAK MEMBALAS ORANG, TIDAK MENEKAN TOMBOL, TIDAK JOIN, TIDAK MENGUNDANG. Bergabung ke grup adalah
//      tindakan PEMILIK: bila akun sesi bukan anggota (grupnya tidak ada di daftar dialog akun), fitur
//      tetap mati dan `/scan` menjelaskan itu — tautan undangan tidak pernah dipakai.
//   4. REM: ≤ 1 kiriman / `jedaDetik` (20), ≤ `maksHarian` (150) per hari, dedup per CA `dedupMenit` (30).
//      Antrean berprioritas: permintaan pemilik `/cek` > kandidat kartu > latar.
//   5. SEMUA kiriman & balasan dicatat di tabel `scan_bot` (migrasi 089), termasuk yang gagal/timeout.
//      Baris ditulis SEBELUM pesan dikirim, jadi kiriman tanpa baris tidak mungkin ada.
//   6. SATU KLIEN SESI. Modul ini tidak pernah membuat koneksi sesi sendiri (AUTH_KEY_DUPLICATED);
//      ia memakai klien yang sudah hidup di proses bot lewat `pasangScanGrup()`.
//
// ══════════ MODE PRIVASI BOT (tangkapan layar pemilik, 18 Sep 2026)
// Di "Scan Group": TokenScan "has access to messages" (melihat CA polos), Rick "has no access to messages"
// (mode privasi AKTIF → hanya melihat perintah `/…`, mention, dan balasan ke pesannya). Karena itu bentuk
// kiriman DIKONFIGURASI per bot lewat `scanGrup.formatPerBot`, mis. {"tokenscan":"{ca}","rick":"/x {ca}"}.
// Dua format yang menghasilkan teks SAMA hanya dikirim SEKALI (kalau pemilik menjadikan Rick admin, CA polos
// cukup untuk keduanya → hemat kuota). Perintah Rick yang benar ditentukan dari uji nyata `/scan <CA>`
// sesudah deploy, bukan ditebak di sini.
//
// ══════════ SIKAP TERHADAP DATANYA
// Hasil scan adalah LABEL, BUKAN GERBANG. Tidak ada satu pun pemanggil yang boleh menolak token karena
// angka di sini, sampai ada bukti terukur (aturan repo: fitur baru diukur dulu). Nilainya ditempel ke
// `observasi_ledger` (kolom `scan_*`) supaya bisa dievaluasi belakangan tanpa look-ahead.
//
// FIELD YANG TIDAK TERBACA = null, TIDAK PERNAH 0. Kartu bot pihak ketiga menghilangkan baris yang datanya
// tidak mereka punya; membaca baris hilang sebagai "bundle 0 %" membuat token yang TIDAK diperiksa terlihat
// lebih bersih daripada token yang diperiksa. `teks_mentah` selalu disimpan supaya parser bisa diperbaiki
// belakangan TANPA mengirim ulang apa pun (kuota grup = kuota nyata).
//
// CATATAN FORMAT: format balasan Rick/TokenScan BELUM pernah kita lihat langsung. Parser di bawah sengaja
// berbasis POLA UMUM (label → nilai) dengan banyak alias, dan diuji dengan contoh sintetis. Setelah deploy,
// `/scan <CA>` di chat pemilik menampilkan hasil terurai + teks mentah supaya alias bisa ditambah.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

// ---------------------------------------------------------------------------
// 0. Tipe
// ---------------------------------------------------------------------------

/** Prioritas antrean: permintaan pemilik dulu, latar terakhir. */
export type SumberScan = "cek" | "kartu" | "latar";
const PRIORITAS: Record<SumberScan, number> = { cek: 0, kartu: 1, latar: 2 };

/** Satu kartu scan yang sudah diurai. Semua field boleh null — null berarti TIDAK TERBACA, bukan nol. */
export interface DataScan {
  nama: string | null;
  simbol: string | null;
  chain: string | null;
  mcapUsd: number | null;
  fdvUsd: number | null;
  likuiditasUsd: number | null;
  volume24hUsd: number | null;
  umurMenit: number | null;
  athUsd: number | null;
  /** Negatif = mcap sekarang DI BAWAH ATH. */
  athJarakPct: number | null;
  /** true = jarak ATH tidak tertulis di kartu, kita hitung dari mcap vs ATH (label turunan). */
  athJarakDihitung: boolean;
  holder: number | null;
  top10Pct: number | null;
  devHoldPct: number | null;
  /** Riwayat dev apa adanya ("3 previous rugs", "1 token before"). */
  devRiwayat: string | null;
  bundlePct: number | null;
  sniperPct: number | null;
  freshPct: number | null;
  insiderPct: number | null;
  dexPaid: boolean | null;
  boost: number | null;
  ads: boolean | null;
  lpBurnPct: number | null;
  lpLock: boolean | null;
  /** true = mint authority MASIH aktif (bahaya). false = sudah dicabut. */
  mintAktif: boolean | null;
  freezeAktif: boolean | null;
  pajakBeliPct: number | null;
  pajakJualPct: number | null;
  /** Skor/risiko bawaan bot apa adanya — BUKAN skor kita. */
  skorBot: number | null;
  risikoBot: string | null;
  sosial: { x: string | null; web: string | null; tg: string | null };
  calledBy: string[];
  firstCall: string | null;
  ca: string | null;
  /** Berapa field terisi — MUTU PARSER pada balasan ini, bukan mutu token. */
  terbacaN: number;
}

export interface HasilScan {
  ca: string;
  chain: string | null;
  bot: string | null;
  diminta: number;
  dibalas: number | null;
  latensiMs: number | null;
  teksMentah: string | null;
  data: DataScan;
  /** true = tidak mengirim apa pun, memakai balasan yang masih segar (dedup). */
  dariCache: boolean;
  gagal: boolean;
  alasan: string | null;
}

/** Bentuk minimal klien GramJS yang dipakai — sengaja sesempit mungkin supaya modul ini tidak bisa berbuat lain. */
export interface KlienScan {
  sendMessage(peer: unknown, params: { message: string }): Promise<{ id: number }>;
}

/** Satu baris dialog akun, seperti yang sudah dibaca `sesiPengguna.mulaiSesiPengguna()`. */
export interface DialogRingkas { id: string; judul: string | null; entity: unknown }
/** Satu peserta grup. `username` diambil APA ADANYA dari Telegram — nama bot tidak pernah ditebak. */
export interface PesertaRingkas { username: string | null; nama: string | null; bot: boolean }

// ---------------------------------------------------------------------------
// 1. PAGAR 2 — validasi isi pesan (murni, bisa diuji tanpa Telegram)
// ---------------------------------------------------------------------------

export const RE_CA_EVM = /^0x[a-fA-F0-9]{40}$/;
export const RE_CA_SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function caSah(ca: string): boolean {
  return RE_CA_EVM.test(ca) || RE_CA_SOL.test(ca);
}

/** chain yang dikira dari BENTUK alamat saja (bukan klaim bot). null = tidak bisa ditentukan. */
export function chainDariBentuk(ca: string): "evm" | "solana" | null {
  if (RE_CA_EVM.test(ca)) return "evm";
  if (RE_CA_SOL.test(ca)) return "solana";
  return null;
}

/**
 * PAGAR 2. Satu-satunya penilai isi pesan. Pola yang diizinkan PERSIS:
 *     ^(\/[a-z]{1,12} |@[A-Za-z0-9_]{5,32} )?<CA>$
 * yaitu CA telanjang (TokenScan), atau CA dengan SATU awalan perintah pindai / mention bot (Rick, yang
 * mode privasinya aktif). Segala hal lain ditolak — termasuk kalimat yang kebetulan memuat CA.
 */
export function isiPesanSah(teks: string): { ok: boolean; ca: string | null; alasan: string } {
  if (typeof teks !== "string") return { ok: false, ca: null, alasan: "bukan string" };
  if (teks !== teks.trim()) return { ok: false, ca: null, alasan: "ada spasi di tepi" };
  if (teks.length === 0 || teks.length > 80) return { ok: false, ca: null, alasan: "panjang di luar 1-80" };
  if (/[\n\r\t]/.test(teks)) return { ok: false, ca: null, alasan: "pesan lebih dari satu baris" };
  const m = teks.match(/^(?:(\/[a-z]{1,12}|@[A-Za-z0-9_]{5,32}) )?([^ ]+)$/);
  if (!m) return { ok: false, ca: null, alasan: "bukan CA dan bukan (perintah|mention) + CA" };
  const ca = m[2] ?? "";
  if (!caSah(ca)) return { ok: false, ca: null, alasan: "bagian terakhir bukan CA sah" };
  return { ok: true, ca, alasan: m[1] ? `awalan "${m[1]}"` : "CA telanjang" };
}

/** Terapkan template format bot ("{ca}", "/x {ca}", "@rickburpbot {ca}") ke satu CA. */
export function terapkanFormat(format: string, ca: string): string {
  return (format.includes("{ca}") ? format.replace(/\{ca\}/g, ca) : `${format} ${ca}`).trim().replace(/\s+/g, " ");
}

export interface RencanaKirim { bot: string | null; teks: string }

/**
 * Susun daftar kiriman untuk satu CA. MURNI — diuji tanpa Telegram.
 *   • `formatPerBot` kosong, atau tidak ada kuncinya yang hadir di grup → SATU kiriman CA telanjang.
 *   • dua format yang menghasilkan teks SAMA → dikirim SEKALI (Rick admin = CA polos cukup untuk keduanya).
 *   • format yang hasilnya tidak lolos `isiPesanSah` DIBUANG (dan dilaporkan lewat `ditolak`).
 */
export function rencanaKirim(
  ca: string,
  formatPerBot: Record<string, string>,
  botHadir: string[],
): { kirim: RencanaKirim[]; ditolak: Array<{ bot: string; alasan: string }> } {
  const hadir = new Set(botHadir.map((b) => b.replace(/^@/, "").toLowerCase()));
  const kirim: RencanaKirim[] = [];
  const ditolak: Array<{ bot: string; alasan: string }> = [];
  const sudah = new Set<string>();
  for (const [botMentah, format] of Object.entries(formatPerBot ?? {})) {
    const bot = botMentah.replace(/^@/, "").toLowerCase();
    if (hadir.size > 0 && !hadir.has(bot)) { ditolak.push({ bot, alasan: "bot tidak ada di daftar peserta grup" }); continue; }
    const teks = terapkanFormat(format, ca);
    const sah = isiPesanSah(teks);
    if (!sah.ok || sah.ca !== ca) { ditolak.push({ bot, alasan: `format "${format}" menghasilkan pesan tidak sah (${sah.alasan})` }); continue; }
    if (sudah.has(teks)) continue;   // teks identik → satu kiriman melayani kedua bot
    sudah.add(teks);
    kirim.push({ bot, teks });
  }
  if (kirim.length === 0) kirim.push({ bot: null, teks: ca });
  return { kirim, ditolak };
}

// ---------------------------------------------------------------------------
// 2. PAGAR 1 — whitelist chat + verifikasi komposisi anggota
// ---------------------------------------------------------------------------

interface Terpasang { klien: KlienScan; chatId: string; peer: unknown; judul: string | null; botHadir: string[] }
let terpasang: Terpasang | null = null;
let alasanMati: string | null = null;

/**
 * Cari chat scan di antara dialog akun. MURNI — dipakai uji tanpa Telegram.
 * `chatId` menang atas `judul`. Judul dicocokkan PERSIS (trim + case-insensitive); ≥ 2 kecocokan = ambigu.
 * Grup yang tidak ada di daftar dialog berarti AKUN SESI BUKAN ANGGOTANYA — itu urusan pemilik, bukan kita.
 */
export function pilihChatScan(
  dialog: DialogRingkas[],
  cfg: { chatId: string | null; judul: string },
): { ok: true; dialog: DialogRingkas } | { ok: false; alasan: string } {
  const id = (cfg.chatId ?? "").trim();
  if (id) {
    const cocok = dialog.filter((d) => String(d.id).trim() === id);
    if (cocok.length === 1) return { ok: true, dialog: cocok[0]! };
    if (cocok.length === 0) return { ok: false, alasan: `chatId "${id}" tidak ada di daftar dialog akun — akun sesi belum menjadi anggota grup itu` };
    return { ok: false, alasan: `chatId "${id}" cocok ${cocok.length} dialog (mustahil — tidak dipasang)` };
  }
  const judul = cfg.judul.trim().toLowerCase();
  if (!judul) return { ok: false, alasan: "scanGrup.judul & scanGrup.chatId dua-duanya kosong" };
  const cocok = dialog.filter((d) => (d.judul ?? "").trim().toLowerCase() === judul);
  if (cocok.length === 1) return { ok: true, dialog: cocok[0]! };
  if (cocok.length === 0) return { ok: false, alasan: `tidak ada chat berjudul persis "${cfg.judul}" di dialog akun sesi — akun sesi belum menjadi anggota grup itu` };
  return { ok: false, alasan: `judul "${cfg.judul}" AMBIGU (${cocok.length} chat berjudul sama) — isi scanGrup.chatId` };
}

/**
 * Verifikasi komposisi anggota supaya grup lain yang kebetulan berjudul sama tidak pernah dikirimi.
 * MURNI. Syarat: jumlah anggota ≤ `maksAnggota` DAN setiap bot di `botWajib` benar-benar hadir.
 */
export function periksaPeserta(
  peserta: PesertaRingkas[],
  cfg: { maksAnggota: number; botWajib: string[] },
): { ok: true; botHadir: string[] } | { ok: false; alasan: string } {
  if (peserta.length === 0) return { ok: false, alasan: "daftar peserta kosong/tidak terbaca" };
  if (peserta.length > cfg.maksAnggota) {
    return { ok: false, alasan: `grup berisi ${peserta.length} anggota, lebih dari scanGrup.maksAnggota (${cfg.maksAnggota}) — kemungkinan besar grup yang salah` };
  }
  const nama = new Set(peserta.map((p) => (p.username ?? "").replace(/^@/, "").toLowerCase()).filter(Boolean));
  const kurang = cfg.botWajib.map((b) => b.replace(/^@/, "").toLowerCase()).filter((b) => b && !nama.has(b));
  if (kurang.length > 0) return { ok: false, alasan: `bot ${kurang.map((b) => "@" + b).join(", ")} tidak ada di grup ini` };
  return { ok: true, botHadir: peserta.filter((p) => p.bot && p.username).map((p) => p.username!.replace(/^@/, "").toLowerCase()) };
}

/**
 * Pasang klien + chat whitelist sekali saat sesi mulai. Gagal resolve/verifikasi → fitur MATI
 * (`terpasang` tetap null), bukan "kirim ke chat terdekat". Dipanggil dari `telegram/sesiPengguna.ts`.
 */
export async function pasangScanGrup(
  klien: KlienScan,
  dialog: DialogRingkas[],
  ambilPeserta?: (peer: unknown) => Promise<PesertaRingkas[]>,
): Promise<boolean> {
  terpasang = null;
  alasanMati = null;
  const cfg = getConfig().scanGrup;
  if (!cfg.aktif) { alasanMati = "scanGrup.aktif = false"; logger.info("scan grup: scanGrup.aktif = false — tidak ada pengiriman sama sekali"); return false; }
  const pilih = pilihChatScan(dialog, { chatId: cfg.chatId, judul: cfg.judul });
  if (!pilih.ok) {
    alasanMati = pilih.alasan;
    logger.warn(`scan grup MATI: ${pilih.alasan}. Isi scanGrup.judul dengan judul grup PERSIS (atau scanGrup.chatId) lalu restart. Bergabung ke grup adalah tindakan pemilik — bot tidak pernah memakai tautan undangan.`);
    return false;
  }
  let botHadir: string[] = [];
  if (ambilPeserta) {
    let peserta: PesertaRingkas[] = [];
    try { peserta = await ambilPeserta(pilih.dialog.entity); }
    catch (err) { alasanMati = `daftar peserta gagal dibaca: ${String(err).slice(0, 120)}`; logger.warn(`scan grup MATI: ${alasanMati}`); return false; }
    const cek = periksaPeserta(peserta, { maksAnggota: cfg.maksAnggota, botWajib: cfg.bot });
    if (!cek.ok) { alasanMati = cek.alasan; logger.warn(`scan grup MATI: ${cek.alasan} (chat "${pilih.dialog.judul ?? "?"}", id ${pilih.dialog.id})`); return false; }
    botHadir = cek.botHadir;
  }
  terpasang = { klien, chatId: String(pilih.dialog.id), peer: pilih.dialog.entity, judul: pilih.dialog.judul, botHadir };
  logger.info(`scan grup AKTIF → "${pilih.dialog.judul ?? "?"}" (id ${terpasang.chatId}), bot hadir: ${botHadir.length ? botHadir.join(", ") : "(tidak diperiksa)"}, rem ${cfg.jedaDetik} dtk / ${cfg.maksHarian} per hari, tunggu balasan ${cfg.tungguBalasDetik} dtk`);
  return true;
}

export function lepasScanGrup(): void { terpasang = null; alasanMati = null; }

/** true HANYA untuk chat scan yang terpasang — dipakai `sesiPengguna` sebelum meneruskan balasan. */
export function chatScanAktif(chatId: string): boolean {
  return terpasang !== null && String(chatId).trim() === terpasang.chatId;
}

export function statusScanGrup(): { aktif: boolean; chatId: string | null; judul: string | null; botHadir: string[]; alasanMati: string | null } {
  return { aktif: terpasang !== null, chatId: terpasang?.chatId ?? null, judul: terpasang?.judul ?? null, botHadir: terpasang?.botHadir ?? [], alasanMati };
}

// ---------------------------------------------------------------------------
// 3. PARSER (murni — tanpa DB, tanpa jaringan)
// ---------------------------------------------------------------------------

/**
 * Angka berskala dari potongan teks. "$41.6k" → 41600, "1,234" → 1234, "1.2M" → 1200000.
 * Konvensi Inggris (koma = pemisah ribuan, titik = desimal) karena Rick/TokenScan berbahasa Inggris;
 * bila titik muncul ≥ 2 kali ia diperlakukan sebagai pemisah ribuan juga.
 */
export function angkaSkala(mentah: string | null | undefined): number | null {
  if (!mentah) return null;
  const t = mentah.replace(/[$\s_]/g, "");
  const m = t.match(/^([+-]?[\d.,]+)([kmbt])?$/i);
  if (!m) return null;
  let angka = (m[1] ?? "").replace(/,/g, "");
  if ((angka.match(/\./g) ?? []).length >= 2) angka = angka.replace(/\./g, "");
  const n = Number(angka);
  if (!Number.isFinite(n)) return null;
  const s = (m[2] ?? "").toLowerCase();
  if (s === "k") return n * 1_000;
  if (s === "m") return n * 1_000_000;
  if (s === "b") return n * 1_000_000_000;
  if (s === "t") return n * 1_000_000_000_000;
  return n;
}

const UANG = "\\$?\\s*[+-]?[\\d.,]+\\s*[kmbtKMBT]?";
const PCT = "[+-]?[\\d.,]+\\s*%";
const BILANGAN = "[+-]?[\\d.,]+";
// Pemisah label→nilai. Tanda hubung HARUS berspasi supaya tidak memakan minus pada "-78 %".
// `\[?` di belakang: TokenScan menulis nilainya di dalam kurung siku ("Top 10 Holders [38.74%]").
const SEP = "(?:\\s*[:=]\\s*|\\s+[–—-]\\s+|\\s+)\\[?\\s*";

function cari(teks: string, alias: string[], pola: string): string | null {
  for (const a of alias) {
    const m = teks.match(new RegExp(`(?:^|[^A-Za-z0-9])(?:${a})\\b${SEP}(${pola})`, "i"));
    if (m?.[1]) return m[1];
  }
  return null;
}

/** Baris (dipisah newline) pertama yang memuat pola ini — dipakai untuk penanda yang khas per baris. */
function baris(teks: string, pola: RegExp): string | null {
  return teks.split("\n").find((b) => pola.test(b)) ?? null;
}

/** Potongan teks TEPAT setelah label (untuk nilai yang bukan angka: ✅/❌, "burned", "revoked"). */
function ekor(teks: string, alias: string[], panjang = 44): string | null {
  for (const a of alias) {
    const m = teks.match(new RegExp(`(?:^|[^A-Za-z0-9])(?:${a})\\b`, "i"));
    if (m && m.index !== undefined) {
      const akhir = m.index + m[0].length;
      return teks.slice(akhir, akhir + panjang);
    }
  }
  return null;
}

const uang = (teks: string, alias: string[]) => angkaSkala(cari(teks, alias, UANG));
const pct = (teks: string, alias: string[]) => angkaSkala((cari(teks, alias, PCT) ?? "").replace("%", "") || null);
const bil = (teks: string, alias: string[]) => angkaSkala(cari(teks, alias, BILANGAN));

const RE_YA = /(^|[^a-z])(✅|✔|🟢|🔥|yes\b|ya\b|paid\b|true\b|safe\b|burn(ed|t)?\b|lock(ed)?\b|revoked\b|renounced\b|disabled\b|none\b|clean\b|aman\b)/i;
const RE_TIDAK = /(^|[^a-z])(❌|✖|❎|🔴|⛔|no\b|not\b|unpaid\b|false\b|enabled\b|active\b|belum\b|tidak\b|masih\b)/i;

/** true / false / null (tidak terbaca). `RE_TIDAK` diuji lebih dulu: "not burned" tidak boleh terbaca "burned". */
function bool(teks: string, alias: string[], panjang = 44): boolean | null {
  const e = ekor(teks, alias, panjang);
  if (e === null) return null;
  if (RE_TIDAK.test(e)) return false;
  if (RE_YA.test(e)) return true;
  return null;
}

/** "3d 4h", "2h 15m", "45m", "1 jam" → menit. null bila tidak ada satuan waktu sama sekali. */
export function umurMenitDari(potongan: string | null): number | null {
  if (!potongan) return null;
  let total = 0, ada = false;
  for (const m of potongan.matchAll(/(\d+(?:[.,]\d+)?)\s*(mo|bln|y|thn|w|mgg|d|hr|hari|h|j|jam|m|mnt|menit|s|dtk)\b/gi)) {
    const n = Number((m[1] ?? "").replace(",", "."));
    if (!Number.isFinite(n)) continue;
    const u = (m[2] ?? "").toLowerCase();
    if (u === "y" || u === "thn") total += n * 525_600;
    else if (u === "mo" || u === "bln") total += n * 43_200;
    else if (u === "w" || u === "mgg") total += n * 10_080;
    else if (u === "d" || u === "hr" || u === "hari") total += n * 1_440;
    else if (u === "h" || u === "j" || u === "jam") total += n * 60;
    else if (u === "s" || u === "dtk") total += n / 60;
    else total += n;
    ada = true;
  }
  return ada ? total : null;
}

const PETA_CHAIN: Record<string, string> = {
  solana: "solana", sol: "solana", ethereum: "ethereum", eth: "ethereum", bsc: "bsc", bnb: "bsc",
  binance: "bsc", base: "base", arbitrum: "arbitrum", arb: "arbitrum", polygon: "polygon", matic: "polygon",
  tron: "tron", arc: "arc", robinhood: "robinhood", hood: "robinhood",
};

/** Balasan yang jelas-jelas BUKAN kartu data (bot tidak menemukan token / disuruh menunggu). */
export const RE_TIDAK_KETEMU = /\b(not found|no (?:token|pair|data|results?)|couldn'?t find|invalid (?:address|token|ca)|tidak ditemukan|unknown token|try again|rate limit)\b/i;

const kosong = (): DataScan => ({
  nama: null, simbol: null, chain: null, mcapUsd: null, fdvUsd: null, likuiditasUsd: null, volume24hUsd: null,
  umurMenit: null, athUsd: null, athJarakPct: null, athJarakDihitung: false, holder: null, top10Pct: null,
  devHoldPct: null, devRiwayat: null, bundlePct: null, sniperPct: null, freshPct: null, insiderPct: null,
  dexPaid: null, boost: null, ads: null, lpBurnPct: null, lpLock: null, mintAktif: null, freezeAktif: null,
  pajakBeliPct: null, pajakJualPct: null, skorBot: null, risikoBot: null,
  sosial: { x: null, web: null, tg: null }, calledBy: [], firstCall: null, ca: null, terbacaN: 0,
});

export const dataScanKosong = kosong;

/**
 * Urai satu balasan Rick/TokenScan. TOLERAN: label yang tidak dikenali dilewati dan field-nya tetap null.
 * Tidak pernah melempar. Tidak pernah mengarang 0.
 */
export function uraiKartuScan(teksMentah: string): DataScan {
  const d = kosong();
  const teks = (teksMentah ?? "").replace(/ /g, " ");
  if (!teks.trim()) return d;

  // ── identitas ──────────────────────────────────────────────────────────
  // Bentuk NYATA yang sudah terlihat (uji 18 Sep 2026):
  //   TokenScan  "🔍‍ Bonk ($Bonk)"            → nama di depan, simbol dalam kurung biasa
  //   Rick       "💊 Bonk [248M/5%] $BONK"     → nama, kurung siku berisi FDV/perubahan, simbol di belakang
  const s1 = teks.match(/\$([A-Za-z][A-Za-z0-9_]{0,14})\b/);
  if (s1?.[1]) d.simbol = s1[1].toUpperCase();
  const n1 = teks.match(/\$[A-Za-z][A-Za-z0-9_]{0,14}\s*[|·⋅–—-]\s*([^\n|·⋅]{2,48})/)
    ?? teks.match(/^[^A-Za-z0-9$([]*([^\n$([]{2,48}?)\s*\(\s*\$[A-Za-z]/)
    ?? teks.match(/^[^A-Za-z0-9$([]*([^\n$[\]]{2,48}?)\s*\[[^\]\n]*\]\s*\$[A-Za-z]/)
    ?? teks.match(/\$[A-Za-z][A-Za-z0-9_]{0,14}\s*\(([^)\n]{2,48})\)/);
  if (n1?.[1]) d.nama = n1[1].replace(/^[^A-Za-z0-9]+/, "").trim() || null;
  if (!d.simbol) {
    const s2 = cari(teks, ["symbol", "ticker", "simbol"], "[A-Za-z][A-Za-z0-9_]{0,14}");
    if (s2) d.simbol = s2.toUpperCase();
  }
  if (!d.nama) d.nama = cari(teks, ["name", "token name", "nama"], "[^\\n]{2,48}")?.trim() ?? null;

  // CA: token utuh, bukan potongan
  d.ca = teks.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0]
    ?? (teks.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g) ?? []).find((x) => !/^[0-9]+$/.test(x) && !/^[a-zA-Z]+$/.test(x))
    ?? null;

  // chain: hashtag dulu (paling eksplisit), lalu penanda 🌐 (Rick: "🌐 Solana @ Pump" / "🌐 Arc @ Argus"),
  // lalu label, lalu kata bebas, lalu bentuk CA
  const tag = teks.match(/#(solana|sol|ethereum|eth|bsc|bnb|binance|base|arbitrum|arb|polygon|matic|tron|arc|robinhood|hood)\b/i);
  const globe = teks.match(/🌐\s*([A-Za-z]{2,12})\b/);
  const lbl = cari(teks, ["chain", "network", "jaringan"], "[A-Za-z]{2,12}");
  const bebas = teks.match(/\b(solana|ethereum|bsc|binance|base|arbitrum|polygon|tron|robinhood)\b/i);
  const chainMentah = tag?.[1] ?? globe?.[1] ?? lbl ?? bebas?.[1] ?? null;
  if (chainMentah) d.chain = PETA_CHAIN[chainMentah.toLowerCase()] ?? chainMentah.toLowerCase();
  else if (d.ca && RE_CA_SOL.test(d.ca)) d.chain = "solana";

  // ── ukuran pasar ───────────────────────────────────────────────────────
  d.mcapUsd = uang(teks, ["mcap", "mc", "market ?cap", "marketcap", "cap"]);
  d.fdvUsd = uang(teks, ["fdv", "fully diluted(?: valuation)?"]);
  d.likuiditasUsd = uang(teks, ["liq", "liquidity", "likuiditas", "pool", "lp value"]);
  d.volume24hUsd = uang(teks, ["vol ?24h?", "24h vol(?:ume)?", "volume ?24h?", "volume", "vol"]);
  // Potong di baris yang sama: "Age: 3y" diikuti baris "1H: 9K ⋅ 0.1%" — tanpa potongan, "1H" ikut terbaca umur.
  const ekorUmur = ekor(teks, ["age", "umur", "created", "launched", "lahir"], 24)?.split("\n")[0] ?? null;
  d.umurMenit = umurMenitDari(ekorUmur);
  if (d.umurMenit === null) {
    // TokenScan menulis umur sebagai penanda saja: "➰🟣 🌱1356d 👀326". Tanda ":" sesudahnya berarti itu
    // BUKAN umur melainkan baris lain milik Rick ("🌱 Fresh 1D: 3%") — sengaja tidak dibaca.
    d.umurMenit = umurMenitDari(teks.match(/🌱\s*(\d+(?:[.,]\d+)?\s*(?:mo|y|w|d|h|m)\b)(?!\s*[:%])/i)?.[1] ?? null);
  }

  // ── ATH & jarak dari ATH ───────────────────────────────────────────────
  d.athUsd = uang(teks, ["ath", "all ?time ?high", "peak", "puncak"]);
  // Rick menulis ATH sebagai panah dari nilai sekarang: "💎 FDV: 248M ⇨ 4.9B [22mo]".
  if (d.athUsd === null) {
    const panah = teks.match(new RegExp(`(?:fdv|mcap|mc)\\b${SEP}(${UANG})\\s*[⇨→➔➡=]+>?\\s*(${UANG})`, "i"));
    if (panah?.[2]) { d.athUsd = angkaSkala(panah[2]); if (d.fdvUsd === null) d.fdvUsd = angkaSkala(panah[1]); }
  }
  const athEkor = ekor(teks, ["ath", "all ?time ?high"], 48) ?? "";
  const athPctTeks = cari(teks, ["from ath", "off ath", "below ath", "dari ath", "ath diff", "drawdown", "dd"], PCT)
    ?? athEkor.match(/([+-]?[\d.,]+)\s*%/)?.[1] ?? null;
  if (athPctTeks !== null) {
    const v = angkaSkala(athPctTeks.replace("%", ""));
    // kartu sering menulis "78 %" untuk "78 % DI BAWAH ATH" → tanda dinormalkan ke negatif
    if (v !== null) d.athJarakPct = v > 0 && /(from|off|below|dari|down|drawdown|dd)/i.test(athPctTeks + athEkor) ? -v : v;
  }
  const acuan = d.mcapUsd ?? d.fdvUsd;
  if (d.athJarakPct === null && d.athUsd !== null && d.athUsd > 0 && acuan !== null) {
    d.athJarakPct = (acuan / d.athUsd - 1) * 100;
    d.athJarakDihitung = true;
  }

  // ── sebaran kepemilikan ────────────────────────────────────────────────
  // holder: "HLD: 1,019,789" (TokenScan) atau penanda "🤝 Total: 1M ⋅ avg 38w old" (Rick, perlu skala k/M).
  // Lookbehind membuang jebakan "Top 10 Holders [38.74%]" — itu persentase, BUKAN jumlah holder.
  const holder = bil(teks, ["hld", "(?<!top ?\\d{1,3} )holders?", "hodlers?", "pemegang"])
    ?? angkaSkala(teks.match(new RegExp(`🤝\\s*(?:total|holders?)\\b${SEP}(${UANG})`, "i"))?.[1] ?? null);
  d.holder = holder === null ? null : Math.round(holder);
  // Rick meringkas sebaran sebagai "👥 TH: 6.6⋅3.8⋅3.1⋅3.1⋅3.0 [32%]" — angka dalam kurung = total teratas.
  d.top10Pct = pct(teks, ["top ?10(?: holders?)?", "t10", "10 teratas"])
    ?? angkaSkala((teks.match(/\bTH\b\s*[:=]\s*[^\n[]*\[\s*([\d.,]+)\s*%\s*\]/i)?.[1] ?? "") || null);
  d.devHoldPct = pct(teks, ["dev(?: holds?| holding| wallet| bag)?", "creator(?: holds?| holding)?", "deployer(?: holds?)?", "owner holds?"]);
  d.devRiwayat = ekor(teks, ["dev history", "creator history", "riwayat dev", "past tokens", "prev(?:ious)? tokens", "dev rugs?", "rug history"], 64)?.replace(/\s+/g, " ").trim() || null;
  d.bundlePct = pct(teks, ["bundle[ds]?", "bundled?(?: buy| supply| holders?)?", "bundling"]);
  d.sniperPct = pct(teks, ["snipers?", "sniped", "sniping"]);
  // "🌱 Fresh 1D: 3% ⋅ 7D: 8%" (Rick) — jendela 1 hari yang dipakai, 7 hari sengaja tidak dicampur
  d.freshPct = pct(teks, ["fresh ?1d", "fresh(?: wallets?)?", "new wallets?", "wallet baru"]);
  d.insiderPct = pct(teks, ["insiders?", "insider (?:holdings?|supply)"]);

  // ── promosi & keamanan ─────────────────────────────────────────────────
  // TokenScan menulis baris audit "✅ DEX [PAID] [info]" / "❌ DEX [NOT PAID]" — tanda di depan yang menentukan.
  const dexBaris = teks.match(/([✅❌⚠️🟢🔴🟧🟥]?)\s*DEX\s*\[\s*([^\]\n]{2,12})\s*\]/i);
  if (dexBaris) d.dexPaid = /^not|^un/i.test((dexBaris[2] ?? "").trim()) || dexBaris[1] === "❌" ? false : /paid/i.test(dexBaris[2] ?? "");
  else d.dexPaid = bool(teks, ["dex ?(?:screener )?paid", "dexs? paid", "paid dex", "dexscreener"]);
  d.boost = bil(teks, ["boosts?", "boosted"]);
  d.ads = bool(teks, ["ads?", "advertis(?:ing|ement)", "iklan"], 24);
  d.lpBurnPct = pct(teks, ["lp burn(?:ed|t)?", "burn(?:ed|t)? lp", "lp"]);
  if (d.lpBurnPct === null && bool(teks, ["lp burn(?:ed|t)?", "burn(?:ed|t)? lp"]) === true) d.lpBurnPct = 100;
  // Rick menandai LP terbakar dengan 🔥 di baris likuiditas: "💦 Liq: 58.4K [x4249] ⋅ 🔥"
  if (d.lpBurnPct === null && /🔥/.test(baris(teks, /\bliq\b/i) ?? "")) d.lpBurnPct = 100;
  d.lpLock = bool(teks, ["lp lock(?:ed)?", "lock(?:ed)? lp", "locked"]);
  if (d.lpLock === null && d.lpBurnPct !== null && d.lpBurnPct >= 99) d.lpLock = true;
  // ✅ pada baris "Mint"/"Freeze" artinya SUDAH DICABUT → authority TIDAK aktif
  const mint = bool(teks, ["mint(?: auth(?:ority)?)?", "mintable"]);
  d.mintAktif = mint === null ? null : !mint;
  const freeze = bool(teks, ["freeze(?: auth(?:ority)?)?", "freezable", "frozen"]);
  d.freezeAktif = freeze === null ? null : !freeze;

  // pajak: "Tax: 5/5" atau "Buy tax 5% | Sell tax 5%"
  const pajakGabung = teks.match(/\b(?:tax|taxes|pajak|fees?)\b\s*[:=]?\s*([\d.,]+)\s*%?\s*\/\s*([\d.,]+)\s*%?/i);
  if (pajakGabung) {
    d.pajakBeliPct = angkaSkala(pajakGabung[1]);
    d.pajakJualPct = angkaSkala(pajakGabung[2]);
  } else {
    d.pajakBeliPct = pct(teks, ["buy ?tax", "b ?tax", "pajak beli", "buy"]);
    d.pajakJualPct = pct(teks, ["sell ?tax", "s ?tax", "pajak jual", "sell"]);
  }

  // skor/risiko bawaan bot
  const skor = teks.match(/\b(?:score|skor|rating|safety)\b\s*[:=]?\s*([\d.,]+)/i);
  if (skor) d.skorBot = angkaSkala(skor[1]);
  const risiko = teks.match(/\b(?:risk|risiko|verdict)\b\s*[:=]?\s*([A-Za-z ]{2,24})/i)
    // TokenScan meringkas auditnya jadi kotak warna: "⚠️ Audit 🟧🟧" — disimpan APA ADANYA, bukan diterjemahkan.
    ?? teks.match(/\bAudit\b\s*([🟩🟢🟨🟡🟧🟠🟥🔴⬜🔶]{1,6})/i);
  if (risiko?.[1]) d.risikoBot = risiko[1].trim();

  // ── sosial & call ──────────────────────────────────────────────────────
  for (const u of teks.match(/https?:\/\/[^\s)\]]+/g) ?? []) {
    if (/(?:x\.com|twitter\.com)\//i.test(u)) d.sosial.x ??= u;
    else if (/t\.me\//i.test(u)) d.sosial.tg ??= u;
    else if (!/(?:dexscreener|dextools|gmgn|birdeye|pump\.fun|photon|bullx|solscan|etherscan|bscscan)/i.test(u)) d.sosial.web ??= u;
  }
  const called = ekor(teks, ["called by", "calls?", "dipanggil", "shilled by"], 96);
  if (called) d.calledBy = [...new Set((called.match(/@[A-Za-z0-9_]{3,32}/g) ?? []).map((x) => x.slice(1).toLowerCase()))];
  d.firstCall = ekor(teks, ["first call(?:ed)?(?: by| at)?", "call pertama", "1st call"], 64)?.replace(/\s+/g, " ").trim() || null;

  d.terbacaN = hitungTerbaca(d);
  return d;
}

function hitungTerbaca(d: DataScan): number {
  let n = 0;
  for (const [k, v] of Object.entries(d)) {
    if (k === "terbacaN" || k === "athJarakDihitung") continue;
    if (k === "sosial") { const s = v as DataScan["sosial"]; n += [s.x, s.web, s.tg].filter((x) => x !== null).length; continue; }
    if (Array.isArray(v)) { if (v.length > 0) n++; continue; }
    if (v !== null && v !== undefined) n++;
  }
  return n;
}

/** Gabung dua kartu (Rick + TokenScan) — field non-null yang pertama menang, sisanya mengisi lubang. */
export function gabungDataScan(a: DataScan, b: DataScan): DataScan {
  const out = { ...a, sosial: { ...a.sosial } };
  for (const k of Object.keys(out) as Array<keyof DataScan>) {
    if (k === "terbacaN" || k === "sosial" || k === "athJarakDihitung") continue;
    if (k === "calledBy") { if (out.calledBy.length === 0) out.calledBy = b.calledBy; continue; }
    if (out[k] === null || out[k] === undefined) (out as Record<string, unknown>)[k] = b[k];
  }
  // jarak ATH terukur selalu mengalahkan yang kita hitung sendiri
  if (a.athJarakDihitung && !b.athJarakDihitung && b.athJarakPct !== null) { out.athJarakPct = b.athJarakPct; out.athJarakDihitung = false; }
  out.sosial.x ??= b.sosial.x; out.sosial.web ??= b.sosial.web; out.sosial.tg ??= b.sosial.tg;
  out.terbacaN = hitungTerbaca(out);
  return out;
}

// ---------------------------------------------------------------------------
// 4. Baris ringkas untuk kartu (LABEL, bukan gerbang)
// ---------------------------------------------------------------------------

const p1 = (v: number | null) => (v === null ? null : `${v.toFixed(v >= 10 || v <= -10 ? 0 : 1)} %`);

/**
 * 1–2 baris siap tempel untuk kartu Telegram, atau null bila tidak ada satu pun field yang terbaca.
 * Sengaja null (bukan "❔") supaya kartu token yang belum dipindai tidak penuh baris kosong.
 */
export function barisScanRingkas(h: HasilScan | null): string | null {
  if (!h || !h.teksMentah) return null;
  const d = h.data;
  const a: string[] = [];
  if (d.bundlePct !== null) a.push(`bundle ${p1(d.bundlePct)}`);
  if (d.sniperPct !== null) a.push(`sniper ${p1(d.sniperPct)}`);
  if (d.devHoldPct !== null) a.push(`dev ${p1(d.devHoldPct)}`);
  if (d.top10Pct !== null) a.push(`top10 ${p1(d.top10Pct)}`);
  if (d.insiderPct !== null) a.push(`insider ${p1(d.insiderPct)}`);
  if (d.dexPaid !== null) a.push(`dex paid ${d.dexPaid ? "✅" : "❌"}`);
  const b: string[] = [];
  if (d.holder !== null) b.push(`holder ${d.holder.toLocaleString("en-US")}`);
  if (d.freshPct !== null) b.push(`fresh ${p1(d.freshPct)}`);
  if (d.athJarakPct !== null) b.push(`ATH ${d.athJarakPct >= 0 ? "+" : ""}${d.athJarakPct.toFixed(0)} %${d.athJarakDihitung ? " (hitung)" : ""}`);
  if (d.lpBurnPct !== null) b.push(`LP burn ${p1(d.lpBurnPct)}`);
  else if (d.lpLock !== null) b.push(`LP ${d.lpLock ? "terkunci" : "BEBAS"}`);
  if (d.mintAktif !== null) b.push(`mint ${d.mintAktif ? "AKTIF ⚠️" : "dicabut"}`);
  if (d.devRiwayat) b.push(`dev: ${d.devRiwayat.slice(0, 40)}`);
  if (a.length === 0 && b.length === 0) return null;
  const kepala = `🔎 Scan ${h.bot ? `(${h.bot})` : "(bot pemindai)"} — LABEL, bukan gerbang`;
  return [a.length ? `${kepala}: ${a.join(" · ")}` : kepala, b.length ? `   ${b.join(" · ")}` : null].filter(Boolean).join("\n");
}

/** Blok lengkap untuk `/cek` — field yang tidak terbaca ditulis "?" supaya kelihatan HILANG, bukan nol. */
export function blokScanCek(h: HasilScan | null): string {
  if (!h) {
    const st = statusScanGrup();
    return `🔎 Scan (Rick/TokenScan): belum tersedia — ${st.alasanMati ?? "fitur mati, kuota habis, atau CA tidak sah"}`;
  }
  if (h.gagal || !h.teksMentah) return `🔎 Scan (Rick/TokenScan): tidak ada balasan — ${h.alasan ?? "gagal"}`;
  const d = h.data;
  const u = (v: number | null) => (v === null ? "?" : `$${Math.round(v).toLocaleString("en-US")}`);
  const q = (v: number | null) => (v === null ? "?" : p1(v));
  const y = (v: boolean | null) => (v === null ? "?" : v ? "ya" : "tidak");
  return [
    `🔎 Scan (${h.bot ?? "bot pemindai"}${h.dariCache ? ", cache" : ""}${h.latensiMs !== null ? `, ${(h.latensiMs / 1000).toFixed(1)} dtk` : ""}) — LABEL, bukan gerbang`,
    `   ${d.simbol ? `$${d.simbol}` : "$?"}${d.nama ? ` — ${d.nama}` : ""}${d.chain ? ` · ${d.chain}` : ""} · MC ${u(d.mcapUsd)} · FDV ${u(d.fdvUsd)} · liq ${u(d.likuiditasUsd)} · vol24 ${u(d.volume24hUsd)}`,
    `   umur ${d.umurMenit === null ? "?" : d.umurMenit < 60 ? `${Math.round(d.umurMenit)} mnt` : `${(d.umurMenit / 60).toFixed(1)} jam`} · ATH ${u(d.athUsd)} · jarak ATH ${d.athJarakPct === null ? "?" : `${d.athJarakPct.toFixed(0)} %${d.athJarakDihitung ? " (hitung)" : ""}`} · holder ${d.holder ?? "?"}`,
    `   bundle ${q(d.bundlePct)} · sniper ${q(d.sniperPct)} · fresh ${q(d.freshPct)} · insider ${q(d.insiderPct)} · top10 ${q(d.top10Pct)}`,
    `   dev hold ${q(d.devHoldPct)}${d.devRiwayat ? ` · riwayat dev: ${d.devRiwayat}` : ""} · dex paid ${y(d.dexPaid)}${d.boost !== null ? ` · boost ${d.boost}` : ""}`,
    `   LP burn ${q(d.lpBurnPct)} · LP lock ${y(d.lpLock)} · mint ${d.mintAktif === null ? "?" : d.mintAktif ? "AKTIF ⚠️" : "dicabut"} · freeze ${d.freezeAktif === null ? "?" : d.freezeAktif ? "AKTIF ⚠️" : "dicabut"} · pajak ${q(d.pajakBeliPct)}/${q(d.pajakJualPct)}`,
    d.skorBot !== null || d.risikoBot ? `   skor bot ${d.skorBot ?? "?"}${d.risikoBot ? ` · ${d.risikoBot}` : ""}` : null,
    d.calledBy.length || d.firstCall ? `   ${d.calledBy.length ? `called by @${d.calledBy.slice(0, 6).join(", @")}` : ""}${d.firstCall ? ` · first call ${d.firstCall}` : ""}` : null,
    `   (${d.terbacaN} field terbaca — field kosong = TIDAK TERBACA, bukan nol)`,
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------------------
// 5. Rem, kuota, dedup — semuanya dari tabel `scan_bot` supaya tetap berlaku sesudah restart
// ---------------------------------------------------------------------------

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const tidur = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const adaTabelScan = (db: Database.Database): boolean =>
  aman(() => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scan_bot'").get(), false);

/** Awal hari WIB (UTC+7) dalam ms — kuota harian mengikuti hari pemilik, bukan UTC. */
export function awalHariWib(now: number): number {
  return Math.floor((now + 7 * 3_600_000) / 86_400_000) * 86_400_000 - 7 * 3_600_000;
}

export interface StatusRem { kirimHariIni: number; sisaHarian: number; terakhirKirim: number | null; sisaJedaMs: number }

export function statusRem(db: Database.Database = getDb(), now = Date.now()): StatusRem {
  const cfg = getConfig().scanGrup;
  if (!adaTabelScan(db)) return { kirimHariIni: 0, sisaHarian: 0, terakhirKirim: null, sisaJedaMs: 0 };
  const n = aman(() => (db.prepare("SELECT COUNT(*) n FROM scan_bot WHERE diminta_pada >= ?").get(awalHariWib(now)) as { n: number }).n, 0);
  const t = aman(() => (db.prepare("SELECT MAX(diminta_pada) t FROM scan_bot").get() as { t: number | null }).t, null);
  return {
    kirimHariIni: n,
    sisaHarian: Math.max(0, cfg.maksHarian - n),
    terakhirKirim: t,
    sisaJedaMs: t === null ? 0 : Math.max(0, cfg.jedaDetik * 1000 - (now - t)),
  };
}

interface BarisScan {
  ca: string; chain: string | null; bot: string | null; diminta_pada: number; dibalas_pada: number | null;
  latensi_ms: number | null; teks_mentah: string | null; json_terurai: string | null;
}

/** Balasan sah terakhir untuk CA ini yang masih di dalam jendela dedup. null = boleh kirim lagi. */
export function scanSegar(ca: string, db: Database.Database = getDb(), now = Date.now()): HasilScan | null {
  const cfg = getConfig().scanGrup;
  if (!adaTabelScan(db)) return null;
  const r = aman(() => db.prepare(
    `SELECT ca, chain, bot, diminta_pada, dibalas_pada, latensi_ms, teks_mentah, json_terurai
       FROM scan_bot WHERE lower(ca) = lower(?) AND diminta_pada >= ? AND gagal = 0 AND teks_mentah IS NOT NULL
      ORDER BY diminta_pada DESC LIMIT 1`).get(ca, now - cfg.dedupMenit * 60_000) as BarisScan | undefined, undefined);
  if (!r) return null;
  return {
    ca: r.ca, chain: r.chain, bot: r.bot, diminta: r.diminta_pada, dibalas: r.dibalas_pada,
    latensiMs: r.latensi_ms, teksMentah: r.teks_mentah,
    data: aman(() => (r.json_terurai ? JSON.parse(r.json_terurai) as DataScan : uraiKartuScan(r.teks_mentah ?? "")), kosong()),
    dariCache: true, gagal: false, alasan: null,
  };
}

// ---------------------------------------------------------------------------
// 6. Antrean berprioritas + pengiriman + penantian balasan
// ---------------------------------------------------------------------------

interface Tugas {
  ca: string; chain: string | null; sumber: SumberScan; prioritas: number;
  masuk: number; batasAntreMs: number; db: Database.Database; selesai: (h: HasilScan | null) => void;
}
const antrean: Tugas[] = [];
let bekerja = false;

interface Balasan { bot: string | null; teks: string; msgId: number; pada: number }
interface Menunggu { caLower: string; msgIdKirim: number | null; sah: Set<string>; terima: (b: Balasan) => void }
const menunggu: Menunggu[] = [];

/**
 * Dipanggil `telegram/sesiPengguna.ts` untuk SETIAP pesan masuk di chat scan. Tidak memicu posisi, kartu,
 * atau antrean call apa pun — hanya menempel balasan ke permintaan yang sedang menunggu.
 */
export function terimaBalasanScan(p: { chatId: string; msgId: number; balasKe: number | null; pengirim: string | null; teks: string; pada: number }): void {
  if (!chatScanAktif(p.chatId)) return;
  const teksL = (p.teks ?? "").toLowerCase();
  const pengirim = (p.pengirim ?? "").replace(/^@/, "").toLowerCase();
  const i = menunggu.findIndex((m) =>
    (m.sah.size === 0 || m.sah.has(pengirim))
    && ((p.balasKe !== null && m.msgIdKirim !== null && p.balasKe === m.msgIdKirim) || teksL.includes(m.caLower)));
  if (i < 0) return;
  const m = menunggu.splice(i, 1)[0]!;
  m.terima({ bot: p.pengirim, teks: p.teks, msgId: p.msgId, pada: p.pada });
}

/**
 * PERMINTAAN SCAN. Mengembalikan null bila fitur mati, CA tidak sah, kuota habis, klien belum terpasang,
 * atau antrean terlalu panjang untuk `batasAntreMs`. TIDAK PERNAH melempar ke pemanggil: kartu dan `/cek`
 * harus tetap terkirim walau grup scan bermasalah.
 */
export async function mintaScan(
  caInput: string,
  chain: string | null,
  sumber: SumberScan,
  opsi: { batasAntreMs?: number; db?: Database.Database } = {},
): Promise<HasilScan | null> {
  try {
    const cfg = getConfig().scanGrup;
    if (!cfg.aktif) return null;
    const ca = (caInput ?? "").trim();
    if (!caSah(ca)) { logger.debug(`scan grup: "${ca.slice(0, 20)}" bukan CA sah — tidak dikirim`); return null; }
    const db = opsi.db ?? getDb();
    const segar = scanSegar(ca, db);
    if (segar) return segar;
    if (terpasang === null) return null;
    const rem = statusRem(db);
    if (rem.sisaHarian <= 0) {
      logger.info(`scan grup: kuota harian ${cfg.maksHarian} habis (${rem.kirimHariIni} kiriman) — permintaan ${sumber} dilewati`);
      return null;
    }
    const batasAntreMs = opsi.batasAntreMs ?? (sumber === "cek" ? 180_000 : sumber === "kartu" ? 45_000 : 600_000);
    return await new Promise<HasilScan | null>((resolve) => {
      antrean.push({ ca, chain, sumber, prioritas: PRIORITAS[sumber], masuk: Date.now(), batasAntreMs, db, selesai: resolve });
      antrean.sort((a, b) => a.prioritas - b.prioritas || a.masuk - b.masuk);
      void pompa();
    });
  } catch (err) {
    logger.warn({ err: String(err) }, "scan grup: mintaScan gagal");
    return null;
  }
}

async function pompa(): Promise<void> {
  if (bekerja) return;
  bekerja = true;
  try {
    while (antrean.length > 0) {
      const t = antrean.shift()!;
      try {
        const cfg = getConfig().scanGrup;
        const db = t.db;
        if (!cfg.aktif || terpasang === null) { t.selesai(null); continue; }
        const segar = scanSegar(t.ca, db);
        if (segar) { t.selesai(segar); continue; }               // CA yang sama baru saja dipindai tugas lain
        t.selesai(await jalankanSatu(t, db));
      } catch (err) {
        logger.warn({ err: String(err) }, "scan grup: satu permintaan gagal");
        t.selesai(null);
      }
    }
  } finally {
    bekerja = false;
  }
}

/** Satu CA bisa butuh ≥ 1 kiriman (Rick butuh perintah, TokenScan cukup CA polos). Hasilnya digabung. */
async function jalankanSatu(t: Tugas, db: Database.Database): Promise<HasilScan | null> {
  const cfg = getConfig().scanGrup;
  const pasang = terpasang;
  if (pasang === null) return null;
  const rencana = rencanaKirim(t.ca, cfg.formatPerBot, pasang.botHadir);
  for (const x of rencana.ditolak) logger.warn(`scan grup: format bot ${x.bot} dilewati — ${x.alasan}`);

  let gabung: HasilScan | null = null;
  for (const r of rencana.kirim) {
    const rem = statusRem(db);
    if (rem.sisaHarian <= 0) { logger.info(`scan grup: kuota harian habis di tengah rencana ${t.ca.slice(0, 10)}…`); break; }
    if (Date.now() + rem.sisaJedaMs - t.masuk > t.batasAntreMs) break;   // menyerah, kartu tidak boleh tertahan
    if (rem.sisaJedaMs > 0) await tidur(rem.sisaJedaMs);
    const h = await kirimSatu(t, r, pasang, db, cfg.tungguBalasDetik);
    if (!h) continue;
    const lama: HasilScan | null = gabung;
    if (lama === null) { gabung = h; continue; }
    gabung = {
      ...lama,
      data: gabungDataScan(lama.data, h.data),
      bot: [lama.bot, h.bot].filter(Boolean).join("+") || null,
      gagal: lama.gagal && h.gagal,
      teksMentah: lama.teksMentah ?? h.teksMentah,
      latensiMs: lama.latensiMs ?? h.latensiMs,
    };
  }
  if (gabung && !gabung.gagal) tempelScanKeLedger(db, t.chain ?? gabung.data.chain, t.ca, gabung);
  return gabung;
}

async function kirimSatu(t: Tugas, r: RencanaKirim, pasang: Terpasang, db: Database.Database, tungguDetik: number): Promise<HasilScan | null> {
  // PAGAR 2 sekali lagi, tepat sebelum kirim: apa pun yang lolos sampai sini divalidasi ULANG.
  const sah = isiPesanSah(r.teks);
  if (!sah.ok || sah.ca !== t.ca) {
    logger.warn(`scan grup: isi pesan DITOLAK (${sah.alasan}) — tidak ada yang dikirim`);
    return null;
  }
  const diminta = Date.now();
  const barisId = aman(() => {
    if (!adaTabelScan(db)) return null;
    const x = db.prepare(
      "INSERT INTO scan_bot (ca, chain, diminta_pada, sumber_permintaan, chat_id, teks_kirim, bot) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(t.ca, t.chain, diminta, t.sumber, pasang.chatId, r.teks, r.bot);
    return Number(x.lastInsertRowid);
  }, null);
  const perbarui = (sql: string, ...arg: unknown[]) => { if (barisId !== null) aman(() => db.prepare(sql).run(...arg, barisId), undefined); };

  let msgIdKirim: number | null = null;
  try {
    const kirim = await pasang.klien.sendMessage(pasang.peer, { message: r.teks });
    msgIdKirim = typeof kirim?.id === "number" ? kirim.id : null;
    perbarui("UPDATE scan_bot SET msg_id_kirim = ? WHERE id = ?", msgIdKirim);
  } catch (err) {
    const alasan = `kirim gagal: ${String(err).slice(0, 160)}`;
    logger.warn(`scan grup: ${alasan}`);
    perbarui("UPDATE scan_bot SET gagal = 1, alasan = ? WHERE id = ?", alasan);
    return { ca: t.ca, chain: t.chain, bot: r.bot, diminta, dibalas: null, latensiMs: null, teksMentah: null, data: kosong(), dariCache: false, gagal: true, alasan };
  }

  const balas = await tungguBalasan(t.ca, msgIdKirim, tungguDetik * 1000, r.bot ? [r.bot] : getConfig().scanGrup.bot);
  if (!balas) {
    const alasan = `tidak ada balasan ${r.bot ? `dari ${r.bot} ` : ""}dalam ${tungguDetik} dtk`;
    perbarui("UPDATE scan_bot SET gagal = 1, timeout = 1, alasan = ? WHERE id = ?", alasan);
    logger.info(`scan grup: ${t.ca.slice(0, 10)}… ${alasan}`);
    return { ca: t.ca, chain: t.chain, bot: r.bot, diminta, dibalas: null, latensiMs: null, teksMentah: null, data: kosong(), dariCache: false, gagal: true, alasan };
  }

  const data = uraiKartuScan(balas.teks);
  const tidakKetemu = RE_TIDAK_KETEMU.test(balas.teks) && data.terbacaN <= 2;
  const latensi = balas.pada - diminta;
  perbarui(
    `UPDATE scan_bot SET bot = ?, dibalas_pada = ?, msg_id_balas = ?, latensi_ms = ?, teks_mentah = ?,
       json_terurai = ?, terbaca_n = ?, gagal = ?, alasan = ? WHERE id = ?`,
    balas.bot ?? r.bot, balas.pada, balas.msgId, latensi, balas.teks.slice(0, 8000), JSON.stringify(data), data.terbacaN,
    tidakKetemu ? 1 : 0, tidakKetemu ? "bot menjawab 'tidak ditemukan'" : null);
  logger.info(`scan grup: ${t.ca.slice(0, 10)}… dibalas ${balas.bot ?? r.bot ?? "?"} dalam ${(latensi / 1000).toFixed(1)} dtk, ${data.terbacaN} field terbaca (${t.sumber})`);
  return {
    ca: t.ca, chain: t.chain, bot: balas.bot ?? r.bot, diminta, dibalas: balas.pada, latensiMs: latensi,
    teksMentah: balas.teks, data, dariCache: false, gagal: tidakKetemu,
    alasan: tidakKetemu ? "bot menjawab 'tidak ditemukan'" : null,
  };
}

/**
 * Tunggu balasan yang cocok (reply-to pesan kita, atau memuat CA). Pengirim di luar `botSah` diabaikan
 * bila daftar itu diisi — grup scan boleh berisi manusia (pemilik) yang pesannya bukan kartu data.
 */
function tungguBalasan(ca: string, msgIdKirim: number | null, batasMs: number, botSah: string[]): Promise<Balasan | null> {
  const sah = new Set(botSah.map((b) => b.replace(/^@/, "").toLowerCase()).filter(Boolean));
  return new Promise((resolve) => {
    const entri: Menunggu = { caLower: ca.toLowerCase(), msgIdKirim, sah, terima: (b) => { clearTimeout(jam); resolve(b); } };
    menunggu.push(entri);
    const jam = setTimeout(() => {
      const i = menunggu.indexOf(entri);
      if (i >= 0) menunggu.splice(i, 1);
      resolve(null);
    }, batasMs);
  });
}

// ---------------------------------------------------------------------------
// 7. Tempel ke `observasi_ledger` (kolom scan_*) — label, tidak mengubah status/fill keputusan
// ---------------------------------------------------------------------------

const normCa = (chain: string | null, a: string): string => (a.startsWith("0x") ? a.toLowerCase() : chain === "solana" ? a : a.toLowerCase());

/**
 * Tempel hasil scan ke baris `observasi_ledger` token yang sama yang masih dalam ember dedup (6 jam) dan
 * belum punya data scan. SENGAJA terpisah dari INSERT di `belajar/observasiLedger.ts`: ini fitur yang
 * DIUKUR, bukan bagian keputusan, jadi tidak boleh ikut menentukan `status`/`fill` dan tidak boleh
 * menggagalkan pencatatan kandidat. Aman pada DB lama (kolomnya dicek dulu).
 */
export function tempelScanKeLedger(db: Database.Database, chain: string | null, ca: string, h: HasilScan): number {
  return aman(() => {
    const ada = (db.prepare("PRAGMA table_info(observasi_ledger)").all() as Array<{ name: string }>).some((k) => k.name === "scan_pada");
    if (!ada) return 0;
    const d = h.data;
    const pada = h.dibalas ?? h.diminta;
    const r = db.prepare(
      `UPDATE observasi_ledger SET scan_pada = ?, scan_bot = ?, scan_bundle_pct = ?, scan_sniper_pct = ?,
         scan_top10_pct = ?, scan_dev_pct = ?, scan_fresh_pct = ?, scan_insider_pct = ?, scan_holder = ?,
         scan_dex_paid = ?, scan_json = ?
       WHERE lower(ca) = lower(?) AND scan_pada IS NULL AND pada >= ?`)
      .run(pada, h.bot, d.bundlePct, d.sniperPct, d.top10Pct, d.devHoldPct, d.freshPct, d.insiderPct, d.holder,
        d.dexPaid === null ? null : d.dexPaid ? 1 : 0, JSON.stringify(d), normCa(chain, ca), pada - 6 * 3_600_000);
    return r.changes;
  }, 0);
}

// ---------------------------------------------------------------------------
// 8. Pembungkus untuk kartu — satu panggilan, tidak pernah melempar, cepat menyerah
// ---------------------------------------------------------------------------

/**
 * Baris scan untuk sebuah kartu sinyal. Menyerah cepat (≤ `batasAntreMs`) supaya kartu tidak pernah
 * tertahan oleh kuota grup; null = kartu dikirim tanpa baris scan, persis seperti sebelumnya.
 */
export async function barisScanUntukKartu(ca: string, chain: string | null, batasAntreMs = 45_000): Promise<string | null> {
  try {
    return barisScanRingkas(await mintaScan(ca, chain, "kartu", { batasAntreMs }));
  } catch { return null; }
}

/** Ringkasan tabel `scan_bot` untuk `/scan` tanpa argumen & laporan. */
export function teksStatusScan(db: Database.Database = getDb(), now = Date.now()): string {
  const cfg = getConfig().scanGrup;
  const st = statusScanGrup();
  if (!adaTabelScan(db)) return "🔎 Grup scan: tabel scan_bot belum ada (migrasi 089 belum jalan).";
  const rem = statusRem(db, now);
  const r = aman(() => db.prepare(
    `SELECT COUNT(*) n, SUM(CASE WHEN gagal = 1 THEN 1 ELSE 0 END) g, SUM(CASE WHEN timeout = 1 THEN 1 ELSE 0 END) t,
            AVG(latensi_ms) l, AVG(terbaca_n) f FROM scan_bot WHERE diminta_pada >= ?`)
    .get(now - 7 * 86_400_000) as { n: number; g: number | null; t: number | null; l: number | null; f: number | null }, null);
  return [
    `🔎 GRUP SCAN — ${st.aktif ? `AKTIF → "${st.judul ?? "?"}" (id ${st.chatId})` : `MATI: ${st.alasanMati ?? "belum di-resolve (sesi pengguna belum jalan?)"}`}`,
    st.aktif && st.botHadir.length ? `Bot di grup: ${st.botHadir.join(", ")}` : "",
    `Format per bot: ${Object.keys(cfg.formatPerBot).length ? Object.entries(cfg.formatPerBot).map(([b, f]) => `${b}="${f}"`).join(" · ") : "(kosong → CA polos sekali)"}`,
    `Rem ${cfg.jedaDetik} dtk · maks ${cfg.maksHarian}/hari · dedup ${cfg.dedupMenit} mnt · tunggu ${cfg.tungguBalasDetik} dtk · maks anggota grup ${cfg.maksAnggota}`,
    `Hari ini: ${rem.kirimHariIni} kiriman, sisa ${rem.sisaHarian}${rem.sisaJedaMs > 0 ? ` · rem aktif ${Math.ceil(rem.sisaJedaMs / 1000)} dtk` : ""} · antrean ${antrean.length}`,
    r ? `7 hari: ${r.n} permintaan, ${r.g ?? 0} gagal (${r.t ?? 0} timeout), latensi rata ${r.l === null ? "?" : (r.l / 1000).toFixed(1)} dtk, ${r.f === null ? "?" : r.f.toFixed(1)} field terbaca/balasan` : "",
  ].filter(Boolean).join("\n");
}
