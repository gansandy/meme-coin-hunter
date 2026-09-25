// ============================================================================
// REKONSILIASI PILIHAN BADIDOYO (26 Sep 2026) — daftar nama di "RINGKASAN HARIAN" (laporan manual Badidoyo) vs pilihan yang KITA deteksi
// (CA grade A · kartu First Call · 👍 pada pesan badidogbot). Target: semua nama terdeteksi (mis. 25 Sep: 8/8).
//
//   MCH_RISET=1 npx tsx src2/alat/rekonsiliasi-badi.ts --tanggal=2026-09-25 [--telegram] [--nama="Superbowl,RWA,SWARM"] [--msg=<id>,<id>] [--json]
//
//   --tanggal   tanggal WIB yang direkonsiliasi (wajib).
//   --nama      daftar nama manual (dipakai bila ringkasan belum ada di DB / penguraiannya salah); menggantikan hasil urai ringkasan.
//   --msg       msg_id pesan RINGKASAN HARIAN yang dipakai (menggantikan pemilihan otomatis per tanggal).
//   --telegram  SATU lintasan baca reaksi pesan badidogbot di jendela lewat sesi pengguna (getMessages ids + GetMessageReactionsList
//               untuk 👍). Pola persis backfill-badi-media.ts: DIJALANKAN DI HOST YANG SAMA dengan bot produksi (auth key yang sama dari IP
//               lain berisiko AUTH_KEY_DUPLICATED) — jangan jalankan di laptop. Hasil TIDAK ditulis ke DB (tidak memicu BDY/early).
//
// HANYA MEMBACA DB. Tidak mengirim pesan, tidak memberi reaksi, tidak membuka posisi.
//
// ATURAN PENCOCOKAN NAMA → CA (tertulis, bukan tebakan):
//   Kandidat = pesan badi_pesan dalam 72 jam SEBELUM ringkasan terakhir yang dipakai (atau akhir tanggal+06:00 WIB bila --nama) yang
//   (pengirim badidogbot ATAU topik TOKEN HOT DI X / BADI ALPHA / CA grade A) DAN memuat CA Solana (teks, atau CA konteks/tautan).
//   Kunci tiap CA = kolom ticker, semua "$TICKER" di teks, nama pada pola "nama ($TICKER)", baris "Nama/Name/Token: X", ditambah
//   tokens.symbol & tokens.name untuk CA itu. Semua kunci dinormalkan: huruf besar, hanya A–Z 0–9.
//   Tingkat (yang terbaik menang): (1) PERSIS — kunci sama; (2) EJAAN — jarak edit ≤ 1 (≥ 5 huruf) atau ≤ 2 (≥ 8 huruf);
//   (3) AWALAN — satu adalah awalan yang lain dan yang pendek ≥ 4 huruf. Lebih dari satu CA di tingkat terbaik → yang sudah terdeteksi
//   sebagai pilihan didahulukan; bila masih > 1 → AMBIGU (semua kandidat dicetak, yang paling baru disebut dipakai).
//
// ATURAN MEMILIH PESAN RINGKASAN untuk tanggal D: pesan topik RINGKASAN HARIAN dengan waktu [D 00:00, D+2 00:00) WIB. Bila teksnya
//   memuat judul tanggal (mis. "25 Sep", "25/9", "25-09-2026"), hanya bagian di bawah judul tanggal D yang dipakai. Pesan tanpa
//   judul tanggal dipakai hanya bila waktunya [D 00:00, D+1 06:00) WIB. Teks = versi TERAKHIR (suntingan) yang ada di badi_pesan.
// ATURAN NAMA DI RINGKASAN: baris ber-tanda 🟢/🔴/🟡/✅/❌/⚪/🟠 → nama = teks sesudah tanda sampai kelipatan ("2X", "24x") / pemisah
//   ("-", ":", "(", "|"); "$" dibuang. Bila satu pesan tidak punya baris ber-tanda sama sekali → tiap baris pendek (≤ 3 kata, ≤ 30 huruf)
//   yang bukan judul dipakai sebagai nama.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { ekstrakCa } from "../util/ca.js";
import { caSolana, uraiPesanBdy, type PesanBdy } from "../dagang/bdy.js";
import {
  EMOJI_PILIH, KANAL_REAKSI, daftarPemilik, identitasReaksi, normalEmoji, uraiDaftarReaksi, uraiReaksiTelegram,
} from "../belajar/badiReaksi.js";

const JAM = 3_600_000;
const WIB = 7 * JAM;
const wib = (ms: number | null | undefined): string => (ms ? new Date(ms + WIB).toISOString().slice(5, 16).replace("T", " ") : "—");

// ---------------------------------------------------------------------------
// 1. FUNGSI MURNI (diuji di uji-badi-reaksi.ts)
// ---------------------------------------------------------------------------
export const kunciNama = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const RE_TANDA = /^(?:🟢|🔴|🟡|✅|❌|⚪|🟠|🟩|🟥|🟨)/u;
const RE_JUDUL = /ringkasan|rekap|harian|hasil|total|win\s*rate|winrate|tanggal|profit|loss|summary|recap/i;
const BULAN: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
/** Tanggal di sebuah baris judul → {hari, bulan} atau null. "25 Sep", "25 September 2026", "25/9", "25-09-2026". */
export function tanggalDiBaris(b: string): { hari: number; bulan: number } | null {
  const a = b.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\b/i);
  if (a) return { hari: Number(a[1]), bulan: BULAN[a[2]!.toLowerCase().slice(0, 3)] ?? 0 };
  const c = b.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-]\d{2,4})?\b/);
  if (c && !/\d\s*x\b/i.test(b)) { const h = Number(c[1]), m = Number(c[2]); if (h >= 1 && h <= 31 && m >= 1 && m <= 12) return { hari: h, bulan: m }; }
  return null;
}

function namaDariBaris(b0: string): string | null {
  let b = b0.replace(RE_TANDA, "").replace(/^[\s\p{Extended_Pictographic}️‍•·*\-–—>]+/u, "").trim();
  b = b.split(/\s+\d+(?:[.,]\d+)?\s*x\b|\s+[-–—|:(]\s*|\s*\(/i)[0]!.replace(/\$/g, "").replace(/[\p{Extended_Pictographic}️‍]/gu, "").trim();
  const k = kunciNama(b);
  return k.length >= 2 && k.length <= 30 && /[A-Z]/.test(k) ? b : null;
}

/** MURNI. Teks ringkasan harian → nama token (urut kemunculan, unik per kunci). `tanggal` diisi → hanya bagian di bawah judul tanggal itu. */
export function uraiNamaRingkasan(teks: string, tanggal: { hari: number; bulan: number } | null = null): string[] {
  const baris = teks.split("\n").map((x) => x.trim()).filter(Boolean);
  const adaJudulTgl = baris.some((b) => !RE_TANDA.test(b) && tanggalDiBaris(b));
  let pakai = baris;
  if (tanggal && adaJudulTgl) {
    pakai = [];
    let aktif = false;
    for (const b of baris) {
      const t = !RE_TANDA.test(b) ? tanggalDiBaris(b) : null;
      if (t) { aktif = t.hari === tanggal.hari && t.bulan === tanggal.bulan; continue; }
      if (aktif) pakai.push(b);
    }
  }
  const bertanda = pakai.filter((b) => RE_TANDA.test(b.replace(/^[\s•·*\-–—\d.)]+/, "")));
  const sumber = bertanda.length ? bertanda.map((b) => b.replace(/^[\s•·*\-–—\d.)]+/, ""))
    : pakai.filter((b) => !RE_JUDUL.test(b) && !tanggalDiBaris(b) && b.split(/\s+/).length <= 3 && kunciNama(b).length <= 30);
  const out: string[] = []; const lihat = new Set<string>();
  for (const b of sumber) {
    const n = namaDariBaris(b);
    if (!n || lihat.has(kunciNama(n))) continue;
    lihat.add(kunciNama(n)); out.push(n);
  }
  return out;
}

/** MURNI. Kunci nama dari teks satu pesan (ticker kolom, $TICKER, "nama ($TICKER)", "Nama/Name/Token: X"). */
export function kunciDariPesan(teks: string, ticker: string | null): string[] {
  const k = new Set<string>();
  if (ticker) k.add(kunciNama(ticker));
  for (const m of teks.matchAll(/\$([A-Za-z][A-Za-z0-9_]{1,19})\b/g)) k.add(kunciNama(m[1]!));
  for (const m of teks.matchAll(/([^\n()$]{2,40}?)\s*\(\s*\$[A-Za-z0-9_]{1,20}\s*\)/g)) k.add(kunciNama(m[1]!.replace(/^[^A-Za-z0-9]+/, "")));
  for (const m of teks.matchAll(/^\s*[^\n:]{0,4}\s*(?:nama|name|token|symbol|simbol)\s*[:=]\s*\$?([^\n|]{2,40})/gim)) k.add(kunciNama(m[1]!));
  // Format kartu badidog (26 Sep, rekonsiliasi pertama 2/11 gagal di sini): "✅ CLEAN — DISTRIBUSI SEHAT — Ecat (Explosion Cat)",
  // "🪙 RWA — Real World Assets", "BADIDOYO ALPHA — SWARM 🟢", "🚀 MOON — ONIT", "TURUN — END OF RUN — 0xquit".
  for (const b of teks.split("\n")) {
    for (const m of b.matchAll(/—\s*\$?([A-Za-z0-9][A-Za-z0-9&._]{1,19})\s*\(([^)\n]{2,40})\)/g)) { k.add(kunciNama(m[1]!)); k.add(kunciNama(m[2]!)); }
    const koin = b.match(/🪙\s*\$?([^\s—]{2,20})\s*—\s*([^\n|]{2,40})/u);
    if (koin) { k.add(kunciNama(koin[1]!)); k.add(kunciNama(koin[2]!)); }
    const akhir = b.match(/—\s*\$?([A-Za-z0-9][A-Za-z0-9&._]{1,19})\s*(?:🟢|🟡|🔴|⚡|$)/u);
    if (akhir && !/^(MOON|DUMP|KOREKSI|TURUN|CLEAN|SUSPECT|NETWORK|SEHAT|RUN|CAMPUR|DISTRIBUSI|INDIKASI|MANIPULASI|ALPHA)$/i.test(akhir[1]!)) k.add(kunciNama(akhir[1]!));
  }
  return [...k].filter((x) => x.length >= 2);
}

export function jarakEdit(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

export interface KandidatCa { ca: string; kunci: Set<string>; terakhir: number }
export type Tingkat = "persis" | "ejaan" | "awalan";
/** MURNI. Nama ringkasan → CA menurut aturan di kepala berkas. `terdeteksi` = CA yang sudah terdeteksi sebagai pilihan (didahulukan). */
export function cocokkanNama(nama: string, kandidat: KandidatCa[], terdeteksi: Set<string> = new Set()): { ca: string | null; tingkat: Tingkat | null; ambigu: string[] } {
  const n = kunciNama(nama);
  if (n.length < 2) return { ca: null, tingkat: null, ambigu: [] };
  const uji: Array<[Tingkat, (k: string) => boolean]> = [
    ["persis", (k) => k === n],
    ["ejaan", (k) => { const m = Math.min(k.length, n.length); return m >= 5 && jarakEdit(k, n) <= (m >= 8 ? 2 : 1); }],
    ["awalan", (k) => { const [p, q] = k.length <= n.length ? [k, n] : [n, k]; return p.length >= 4 && q.startsWith(p); }],
  ];
  for (const [tingkat, f] of uji) {
    let cocok = kandidat.filter((c) => [...c.kunci].some(f));
    if (!cocok.length) continue;
    const det = cocok.filter((c) => terdeteksi.has(c.ca));
    if (det.length) cocok = det;
    cocok.sort((a, b) => b.terakhir - a.terakhir);
    return { ca: cocok[0]!.ca, tingkat, ambigu: cocok.length > 1 ? cocok.map((c) => c.ca) : [] };
  }
  return { ca: null, tingkat: null, ambigu: [] };
}

// ---------------------------------------------------------------------------
// 2. DATA (DB, hanya baca)
// ---------------------------------------------------------------------------
type BarisPesan = PesanBdy & { chat_id: string; ca_konteks_json: string | null };
const caBaris = (p: BarisPesan): string[] => {
  let ca: string[] = [];
  try { ca = JSON.parse(p.ca_json ?? "[]") as string[]; } catch { ca = []; }
  if (!ca.length) ca = ekstrakCa(p.teks ?? "");
  if (!ca.length && p.ca_konteks_json) { try { ca = (JSON.parse(p.ca_konteks_json) as Array<{ ca?: string }>).map((k) => k.ca ?? "").filter(Boolean); } catch { /* kosong */ } }
  return [...new Set(ca.filter((c) => typeof c === "string" && caSolana(c)))];
};

export interface Deteksi { sumber: string; pada: number; msgId: number; catatan?: string }
export interface ReaksiTg { jempol: number; pemilik: boolean | null; catatan: string }

function pilihRingkasan(db: Database.Database, mulaiD: number, tgl: { hari: number; bulan: number }, msgIds: number[] | null): Array<{ msg_id: number; pada_pesan: number; pengirim: string | null; teks: string }> {
  const rows = (msgIds?.length
    ? db.prepare(`SELECT msg_id, pada_pesan, pengirim, teks FROM badi_pesan WHERE msg_id IN (${msgIds.map(() => "?").join(",")}) AND lower(kanal) = 'ringkasan harian' ORDER BY pada_pesan`).all(...msgIds)
    : db.prepare("SELECT msg_id, pada_pesan, pengirim, teks FROM badi_pesan WHERE lower(kanal) = 'ringkasan harian' AND pada_pesan >= ? AND pada_pesan < ? ORDER BY pada_pesan").all(mulaiD, mulaiD + 48 * JAM)) as Array<{ msg_id: number; pada_pesan: number; pengirim: string | null; teks: string }>;
  if (msgIds?.length) return rows;
  // Hanya laporan Badidoyo sendiri (bukan balasan memebadi_bot / anggota lain — "Siap, siap", "Noted tambahan …").
  const pemilik = new Set([...(getConfig().bdy.pengirim ?? []), "mrbadidoyo", "badidoyo"].map((x) => x.toLowerCase()));
  return rows.filter((r) => pemilik.has((r.pengirim ?? "").toLowerCase())).filter((r) => {
    const judul = r.teks.split("\n").map((b) => b.trim()).filter((b) => b && !RE_TANDA.test(b)).map(tanggalDiBaris).filter((t): t is { hari: number; bulan: number } => t !== null);
    if (judul.length) return judul.some((t) => t.hari === tgl.hari && t.bulan === tgl.bulan);
    return r.pada_pesan < mulaiD + 30 * JAM;
  });
}

async function lintasanTelegram(pesan: Array<{ chat_id: string; msg_id: number }>): Promise<Map<string, ReaksiTg>> {
  const { TelegramClient, Api } = await import("telegram");
  const { StringSession } = await import("telegram/sessions/index.js");
  const t = getConfig().telegram;
  if (!t.sesiPengguna || !t.apiId || !t.apiHash) throw new Error("sesi pengguna belum dipasang");
  const klien = new TelegramClient(new StringSession(t.sesiPengguna), t.apiId, t.apiHash, { connectionRetries: 5, deviceModel: "MemeCoinHunter", appVersion: "v2" });
  await klien.connect();
  const out = new Map<string, ReaksiTg>();
  try {
    if (!(await klien.isUserAuthorized())) throw new Error("sesi pengguna tidak sah");
    const pem = daftarPemilik();
    const perChat = new Map<string, number[]>();
    for (const p of pesan) perChat.set(p.chat_id, [...(perChat.get(p.chat_id) ?? []), p.msg_id]);
    for (const [chatId, ids] of perChat) {
      let ent: unknown;
      try { ent = await klien.getEntity(Number(chatId)); } catch { await klien.getDialogs({ limit: 500 }); ent = await klien.getEntity(Number(chatId)); }
      for (let i = 0; i < ids.length; i += 100) {
        const batch = await klien.getMessages(ent as never, { ids: ids.slice(i, i + 100) });
        for (const m of batch as unknown as Array<{ id?: number; reactions?: unknown } | undefined>) {
          if (!m || typeof m.id !== "number") continue;
          const u = uraiReaksiTelegram(m.reactions);
          const jempol = u?.hitung.get(EMOJI_PILIH) ?? 0;
          if (!u || jempol === 0) { out.set(`${chatId}|${m.id}`, { jempol: 0, pemilik: false, catatan: "tanpa 👍" }); continue; }
          let daftar = u.daftar.filter((p) => p.emoji === EMOJI_PILIH);
          let catatan = `recent ${daftar.length}/${jempol}`;
          if (!daftar.some((p) => identitasReaksi(p, pem).pemilik) && daftar.length < jempol) {
            if (u.bisaLihatDaftar) {
              try {
                const r = await klien.invoke(new Api.messages.GetMessageReactionsList({ peer: ent as never, id: m.id, reaction: new Api.ReactionEmoji({ emoticon: EMOJI_PILIH }), limit: 100 }));
                daftar = uraiDaftarReaksi(r).filter((p) => normalEmoji(p.emoji) === EMOJI_PILIH);
                catatan = `daftar ${daftar.length}/${jempol}`;
              } catch (err) { catatan = `daftar gagal: ${String(err).slice(0, 60)}`; }
              await new Promise((r) => setTimeout(r, 400));
            } else catatan += " · grup menyembunyikan daftar (canSeeList false)";
          }
          const pemilik = daftar.some((p) => identitasReaksi(p, pem).pemilik);
          out.set(`${chatId}|${m.id}`, { jempol, pemilik: pemilik ? true : daftar.length >= jempol ? false : null, catatan });
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  } finally { await klien.disconnect().catch(() => undefined); }
  return out;
}

// ---------------------------------------------------------------------------
// 3. MAIN
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  const arg = (n: string): string | null => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? null;
  const tglStr = arg("tanggal");
  if (!tglStr || !/^\d{4}-\d{2}-\d{2}$/.test(tglStr)) throw new Error("--tanggal=YYYY-MM-DD wajib");
  const [y, mo, d] = tglStr.split("-").map(Number) as [number, number, number];
  const mulaiD = Date.UTC(y, mo - 1, d) - WIB;
  const tgl = { hari: d, bulan: mo };
  const db = getDb();
  const pengirimBdy = getConfig().bdy.pengirim;

  // (1) nama dari ringkasan
  const msgIds = arg("msg")?.split(",").map(Number).filter((x) => Number.isFinite(x) && x > 0) ?? null;
  const ringkasan = pilihRingkasan(db, mulaiD, tgl, msgIds);
  const namaManual = arg("nama")?.split(",").map((x) => x.trim()).filter(Boolean) ?? null;
  const nama: string[] = namaManual ?? [];
  if (!namaManual) {
    const lihat = new Set<string>();
    for (const r of ringkasan) for (const n of uraiNamaRingkasan(r.teks, tgl)) if (!lihat.has(kunciNama(n))) { lihat.add(kunciNama(n)); nama.push(n); }
  }
  const akhir = ringkasan.length ? Math.max(...ringkasan.map((r) => r.pada_pesan)) : mulaiD + 30 * JAM;
  const awal = akhir - 72 * JAM;

  // (2) kandidat CA dari pesan badidog / 3 topik dalam 72 jam
  const tempat = KANAL_REAKSI.map(() => "?").join(", ");
  const pesan = db.prepare(`SELECT id, chat_id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ticker, mcap_saat, ca_konteks_json FROM badi_pesan
    WHERE pada_pesan >= ? AND pada_pesan <= ? AND (pengirim LIKE 'badidog%' OR lower(kanal) IN (${tempat})) ORDER BY pada_pesan`).all(awal, akhir, ...KANAL_REAKSI) as BarisPesan[];
  const kand = new Map<string, KandidatCa>();
  const qTok = db.prepare("SELECT symbol, name FROM tokens WHERE chain = 'solana' AND address = ?");
  for (const p of pesan) {
    const cas = caBaris(p);
    if (!cas.length) continue;
    const kunci = kunciDariPesan(p.teks ?? "", p.ticker ?? null);
    for (const ca of cas) {
      const c = kand.get(ca) ?? { ca, kunci: new Set<string>(), terakhir: 0 };
      for (const k of kunci) c.kunci.add(k);
      c.terakhir = Math.max(c.terakhir, p.pada_pesan);
      kand.set(ca, c);
    }
  }
  for (const c of kand.values()) {
    try { const t = qTok.get(c.ca) as { symbol: string | null; name: string | null } | undefined; if (t?.symbol) c.kunci.add(kunciNama(t.symbol)); if (t?.name) c.kunci.add(kunciNama(t.name)); } catch { /* tabel tokens opsional */ }
  }

  // (3) deteksi pilihan per CA: CA grade A / First Call (uraiPesanBdy — aturan BDY yang sama) + 👍 (badi_reaksi)
  const det = new Map<string, Deteksi[]>();
  const tambah = (ca: string, x: Deteksi): void => { det.set(ca, [...(det.get(ca) ?? []), x]); };
  for (const p of pesan) {
    const a = uraiPesanBdy(p, pengirimBdy);
    if (a?.jenis === "pilih") for (const ca of a.ca) tambah(ca, { sumber: a.pemicu === "first_call" ? "First Call" : "CA grade A", pada: p.pada_pesan, msgId: p.msg_id });
  }
  const badidog = pesan.filter((p) => /^badidog/i.test(p.pengirim ?? "") && KANAL_REAKSI.includes((p.kanal ?? "").toLowerCase()) && caBaris(p).length);
  const qReaksi = db.prepare(`SELECT pada_dilihat, awal FROM badi_reaksi WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pemilik = 1 ORDER BY pada_dilihat LIMIT 1`);
  const qHitung = db.prepare(`SELECT jumlah, tanpa_pengguna FROM badi_reaksi WHERE chat_id = ? AND msg_id = ? AND emoji = ? AND pengguna = '*'`);
  let adaTabelReaksi = true;
  for (const p of badidog) {
    try {
      const r = qReaksi.get(p.chat_id, p.msg_id, EMOJI_PILIH) as { pada_dilihat: number; awal: number } | undefined;
      if (r) for (const ca of caBaris(p)) tambah(ca, { sumber: "👍 (DB)", pada: r.pada_dilihat, msgId: p.msg_id, catatan: r.awal ? "tumpukan pindaian pertama — bukan pemicu" : undefined });
      else {
        const h = qHitung.get(p.chat_id, p.msg_id, EMOJI_PILIH) as { jumlah: number; tanpa_pengguna: number } | undefined;
        if (h && h.tanpa_pengguna) for (const ca of caBaris(p)) tambah(ca, { sumber: "👍 tanpa nama (DB)", pada: 0, msgId: p.msg_id, catatan: `${h.jumlah}× 👍, pemberi tidak diketahui — BUKAN pilihan` });
      }
    } catch { adaTabelReaksi = false; break; }
  }
  let tg: Map<string, ReaksiTg> | null = null;
  if (process.argv.includes("--telegram") && badidog.length) {
    tg = await lintasanTelegram(badidog.map((p) => ({ chat_id: p.chat_id, msg_id: p.msg_id })));
    for (const p of badidog) {
      const r = tg.get(`${p.chat_id}|${p.msg_id}`);
      if (r?.pemilik) for (const ca of caBaris(p)) tambah(ca, { sumber: "👍 (Telegram)", pada: 0, msgId: p.msg_id, catatan: r.catatan });
      else if (r && r.jempol > 0 && r.pemilik === null) for (const ca of caBaris(p)) tambah(ca, { sumber: "👍 ? (Telegram)", pada: 0, msgId: p.msg_id, catatan: `${r.catatan} — pemberi tidak semuanya terbaca` });
    }
  }
  const pilihanSah = (x: Deteksi): boolean => !/tanpa nama|\?/.test(x.sumber) && !(x.catatan ?? "").startsWith("tumpukan");
  const terdeteksi = new Set([...det.entries()].filter(([, v]) => v.some(pilihanSah)).map(([k]) => k));
  const qBdy = db.prepare("SELECT pemicu, pada, status FROM bdy_posisi WHERE ca = ?");

  // (4) tabel
  const baris: Array<Record<string, unknown>> = [];
  for (const n of nama) {
    const c = cocokkanNama(n, [...kand.values()], terdeteksi);
    const d0 = c.ca ? det.get(c.ca) ?? [] : [];
    let bdy: { pemicu: string; pada: number; status: string } | undefined;
    try { bdy = c.ca ? (qBdy.get(c.ca) as typeof bdy) : undefined; } catch { bdy = undefined; }
    baris.push({
      nama: n, ca: c.ca, cocok: c.tingkat, ambigu: c.ambigu.length ? c.ambigu : undefined,
      terdeteksi: c.ca ? terdeteksi.has(c.ca) : false,
      sumber: d0.map((x) => `${x.sumber}${x.pada ? ` ${wib(x.pada)}` : ""} #${x.msgId}${x.catatan ? ` (${x.catatan})` : ""}`),
      bdy: bdy ? `${bdy.pemicu} ${wib(bdy.pada)} ${bdy.status}` : null,
    });
  }
  const nDet = baris.filter((b) => b.terdeteksi).length;
  if (process.argv.includes("--json")) { console.log(JSON.stringify({ tanggal: tglStr, ringkasan: ringkasan.map((r) => ({ msgId: r.msg_id, pada: wib(r.pada_pesan), pengirim: r.pengirim })), jendela: [wib(awal), wib(akhir)], baris, terdeteksi: nDet, total: nama.length }, null, 1)); return; }
  console.log(`REKONSILIASI BADI ${tglStr} (WIB) — hanya baca`);
  console.log(`Ringkasan dipakai: ${ringkasan.length ? ringkasan.map((r) => `#${r.msg_id} ${wib(r.pada_pesan)} ${r.pengirim ?? "?"}`).join(", ") : "(tidak ada di DB)"}${namaManual ? " · NAMA MANUAL (--nama)" : ""}`);
  console.log(`Jendela kandidat: ${wib(awal)} → ${wib(akhir)} · ${pesan.length} pesan · ${kand.size} CA kandidat · ${badidog.length} pesan badidog ber-CA di 3 topik${adaTabelReaksi ? "" : " · tabel badi_reaksi BELUM ADA (migrasi 152)"}${tg ? ` · lintasan Telegram: ${tg.size} pesan dibaca` : ""}`);
  console.log("");
  for (const b of baris) {
    console.log(`${b.terdeteksi ? "✅" : "❌"} ${String(b.nama).padEnd(14)} ${b.ca ? String(b.ca) : "(CA tidak ditemukan)"}${b.cocok ? ` [${b.cocok}]` : ""}${b.ambigu ? ` AMBIGU: ${(b.ambigu as string[]).join(" / ")}` : ""}`);
    for (const s of b.sumber as string[]) console.log(`      sumber: ${s}`);
    if (b.bdy) console.log(`      bdy_posisi: ${b.bdy}`);
  }
  console.log(`\nTerdeteksi ${nDet}/${nama.length}.`);
}

if (process.argv[1]?.includes("rekonsiliasi-badi")) {
  if (process.env.MCH_RISET !== "1") {
    console.log("Alat riset (hanya baca): MCH_RISET=1 npx tsx src2/alat/rekonsiliasi-badi.ts --tanggal=YYYY-MM-DD [--telegram] [--nama=a,b] [--msg=id,id] [--json]");
    process.exit(1);
  }
  main().then(() => process.exit(0)).catch((e) => { console.error(String(e).slice(0, 400)); process.exit(1); });
}
