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
const RE_MCAP = /\b(?:mc|mcap|market\s?cap|called\s*at|cap)\b\s*[:=]?\s*\$?\s*(\d+(?:[.,]\d+)?)\s*(k|m|b|rb|jt)?/i;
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
}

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
export async function prosesPesanBadi(p: PesanBadi, o: { db?: Database.Database } = {}): Promise<number> {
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
  if (!jenisMenjadiCall(kartu.jenis)) return 0;

  const dariKlaim = kartu.jenis === "klaim-hasil";
  // Waktu call sebenarnya untuk kartu pamer = saat kartu dikirim MINUS durasi yang mereka klaim.
  const padaCall = dariKlaim && kartu.klaimDurasiMenit != null ? p.padaPesan - kartu.klaimDurasiMenit * 60_000 : p.padaPesan;
  const jedaDetik = Math.max(0, Math.round((p.padaTerima - p.padaPesan) / 1000));

  let n = 0;
  const target: Array<string | null> = kartu.ca.length > 0 ? [...kartu.ca] : [null];
  for (const caDisebut of target) {
    if (caDisebut === null && !kartu.ticker) continue; // tidak ada yang bisa diidentifikasi
    try {
      // Resolusi ticker→CA memakai jalur yang sudah ada (kolCall.resolusiSebutan) — tidak diduplikasi di sini.
      const h = await resolusiSebutan(kartu.ticker, caDisebut, null, { db });
      const u = h.utama;
      const caFinal = caDisebut ?? (h.ambigu ? null : u?.ca ?? null);
      if (!caFinal) continue; // ticker ambigu → lebih baik kosong daripada token salah
      const sudah = db.prepare("SELECT 1 FROM badi_call WHERE pesan_id = ? AND lower(ca) = lower(?)").get(pesanId, caFinal);
      if (sudah) continue;
      const tokenId = u && u.chainDidukung
        ? ((db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(u.chain, u.ca) as { id: number } | undefined)?.id ?? null)
        : null;
      db.prepare(
        `INSERT INTO badi_call (pesan_id, pada, kanal, jenis, dari_klaim, ticker, ca, chain, token_id,
           mcap_saat, mcap_kita, likuiditas, klaim_kali, jeda_detik)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(pesanId, padaCall, kanal, kartu.jenis, dariKlaim ? 1 : 0, kartu.ticker, caFinal,
        u?.chain ?? null, tokenId, kartu.mcapSaat, u?.mcap ?? null, u?.liq ?? null, kartu.klaimKali, jedaDetik);
      n++;
    } catch (err) {
      logger.warn({ err: String(err) }, "sumberBadi: resolusi call gagal");
    }
  }
  return n;
}

/**
 * Pesan MEMEBADI yang DISUNTING (migrasi 094). Ringkasan harian mereka diedit berkali-kali dalam satu hari —
 * hasil 🟢/🔴/🟡 sebuah call bisa berubah setelah pertama ditulis, dan versi terakhirlah yang kita lihat.
 * Supaya "apa yang tertulis saat itu" tidak hilang: versi LAMA disalin ke `badi_pesan_versi` lebih dulu,
 * baru baris `badi_pesan` diperbarui. Tidak pernah membuat `badi_call` baru — suntingan bukan call baru.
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
