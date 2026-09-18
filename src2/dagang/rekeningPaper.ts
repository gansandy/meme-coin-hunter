// ============================================================================================================
// REKENING PAPER $40 PER KEBIJAKAN (18 Sep 2026) — Astra P2, `astra/jawaban/20260917-2115-progres-profit.md`
// §"Prioritas 2": "Rekening paper 40 per kebijakan yang benar-benar membatasi kas dan posisi, dengan fill/no-fill,
// fee, realized/unrealized, drawdown. Utamakan ini sebelum menambah varian supaya hasil punya arti bagi modal
// pemilik." Dan §"Yang terlewat": ledger EXPECTED ATTEMPT per opportunity × arm × exit, jam nol per sumber
// (`eligible_from`), serta dedup peluang per TOKEN-EPISODE (8.760 baris `kawanan_peluang` = evaluasi tick berulang).
//
// APA YANG DIUBAH MODUL INI. Sampai 17 Sep tiap lengan membuka posisi paper dengan modal yang SELALU tersedia:
// tidak ada pembatas kas, tidak ada batas slot, posisi bersamaan tidak direkonsiliasi. Karena itu "net +$X" pada
// laporan lengan tidak bisa dibaca sebagai "rekening $40 pemilik tumbuh". Di sini setiap kebijakan memegang
// rekening SENDIRI:
//   • kas awal $40, cadangan biaya $2 yang tidak boleh dipakai beli, TANPA top-up;
//   • ukuran = min(aturan lengan yang BEKU, `pctSaldo` % kas, kas tersedia); di bawah `minPosisiUsd` → ditolak;
//   • maksimum `maksSlot` posisi terbuka per kebijakan (config, default 3);
//   • entry yang ditolak `modal_habis` / `slot_penuh` DICATAT sebagai percobaan — bukan dibuang diam-diam;
//   • fee/slippage dihitung ULANG pada UKURAN REKENING (biaya tetap per tx tidak proporsional; menskalakan hasil
//     $8 ke $10 akan berbohong), memakai rumus yang sama dengan `eksekutorPaper` lewat `biaya.feeTotalPct`;
//   • TP parsial MELEPASKAN kas pada waktunya sendiri, sehingga slot & modal berikutnya ikut bebas;
//   • realized/unrealized/marked equity/drawdown dari KURVA EKUITAS (kas + nilai tanda posisi terbuka).
//
// DUA CABANG dijalankan berdampingan, masing-masing dengan kas, slot, ukuran, dan JUMLAH ENTRY sendiri:
//   pusat = posisi `unresolved` (harga hilang) tetap dipercaya;
//   stres = `unresolved` dianggap HILANG SAAT TERJADI — sisa posisi dihapus pada saat gap terdeteksi, jadi kas
//           yang mengecil ikut mengecilkan ukuran dan jumlah entry BERIKUTNYA. Ini koreksi 17 Sep terhadap
//           `lib-portofolio`: skenario stres tidak boleh menjadi pengurangan di akhir di atas kertas.
//
// KUNCI KEBIJAKAN = varian:lengan:exit — `KW:BUY:X1`, `TS:B:struktural`, `DL:E3`, `WP:ikut:X1`.
// Rekening antar kebijakan TIDAK BOLEH DIJUMLAHKAN: masing-masing adalah $40 yang berbeda.
//
// BEBAN CPU (batch pagi 06:08 harus tetap lega): semua saldo, slot dan kurva ekuitas dihitung DI MEMORI; tulis
// ke SQLite hanya sekali per `tulisDetik` (default 60 dtk) dalam satu transaksi. Baris percobaan ditulis saat
// keputusan karena pemanggil butuh id-nya, dan jumlahnya kecil (satu per token-episode per kebijakan).
//
// Uji sintetis tanpa jaringan & tanpa DB produksi: `npx tsx src2/alat/uji-rekening-paper.ts`.
// ============================================================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { biayaTetapPerTxUsd, feeTotalPct, priceImpactPct, sewaAkunTokenUsd } from "./biaya.js";
import { logger } from "../util/logger.js";

export type Cabang = "pusat" | "stres";
export const CABANG: Cabang[] = ["pusat", "stres"];

/** Status percobaan — Astra: filled/rejected/expired/error/skipped + tiga alasan khas rekening. */
export type StatusPercobaan =
  | "filled" | "rejected" | "expired" | "error" | "skipped"
  | "modal_habis" | "slot_penuh" | "no_quote";

/** Kunci kebijakan = varian:lengan:exit. Bagian kosong dilewati (`DL:E3`, bukan `DL::E3`). */
export function kunciKebijakan(varian: string, lengan?: string | null, exit?: string | null): string {
  return [varian, lengan, exit].filter((x) => x !== null && x !== undefined && String(x).length > 0).join(":");
}

/** Ember token-episode: entry berulang pada token yang sama dalam satu ember = SATU unit token independen. */
export function episodeToken(chain: string, ca: string, pada: number, emberJam = getConfig().rekeningPaper.emberJam): string {
  const ms = Math.max(1, emberJam) * 3600e3;
  return `${chain.toLowerCase()}:${ca.toLowerCase()}:${Math.floor(pada / ms)}`;
}

// ───────────────────────────────── keadaan di memori ─────────────────────────────────

interface Akun {
  kebijakan: string; cabang: Cabang; varian: string; lengan: string | null; exitKode: string | null;
  dibuat: number; saldoAwal: number; cadangan: number; maksSlot: number;
  kas: number; realized: number; feeTotal: number;
  puncak: number; terendah: number; mdd: number;
  nPercobaan: number; nMasuk: number; nTolakModal: number; nTolakSlot: number; nTolakLain: number;
  modalDilewati: number; nUnresolved: number; eksposurUnresolved: number;
  kotor: boolean;
}

interface SisiPosisi {
  modal: number; qty: number; kredit: number; fee: number; nilai: number;
  /** masih memakai SLOT (qty > 0 dan belum dihapus cabang stres). */
  hidup: boolean;
  /** net (kredit − modal) sudah masuk `realized` — jaga agar tidak dihitung dua kali saat posisi tutup. */
  direalisasi: boolean;
}

interface PosisiAkun {
  percobaanId: number; posId: number; kebijakan: string; tokenId: number | null;
  chain: string; liq: number | null; pairAddress: string | null;
  masuk: number; sisi: Record<Cabang, SisiPosisi>;
}

interface BarisLedger {
  pada: number; kebijakan: string; cabang: Cabang; jenis: string; percobaanId: number | null; posId: number | null;
  usd: number; feeUsd: number; kasSesudah: number; ekuitas: number; slot: number; catatan: string | null;
}

const akun = new Map<string, Akun>();                 // `${kebijakan}|${cabang}`
const posisi = new Map<number, PosisiAkun>();         // posId → posisi rekening
const percobaanKePos = new Map<number, number>();     // percobaanId → posId
const episodeKeId = new Map<string, number>();        // `${kebijakan}|${episode}` → peluang_percobaan.id
const antreLedger: BarisLedger[] = [];
let dbPakai: Database.Database | null = null;
let termuat = false;

const kunciAkun = (kebijakan: string, cabang: Cabang): string => `${kebijakan}|${cabang}`;
const dbRek = (): Database.Database => dbPakai ?? getDb();

/** Dipakai UJI: arahkan modul ke SQLite in-memory dan kosongkan keadaan. Jangan dipanggil dari bot. */
export function pakaiDbRekening(db: Database.Database | null): void {
  dbPakai = db;
  akun.clear(); posisi.clear(); percobaanKePos.clear(); episodeKeId.clear();
  antreLedger.length = 0;
  termuat = false;
}

function adaTabel(db: Database.Database, nama: string): boolean {
  try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?").get(nama); } catch { return false; }
}

/** Muat saldo & posisi terbuka dari DB sekali per proses (restart tidak boleh me-reset rekening). */
function pastikanMuat(): boolean {
  if (termuat) return true;
  const db = dbRek();
  if (!adaTabel(db, "rekening_paper")) return false;       // migrasi 078 belum jalan
  termuat = true;
  for (const r of db.prepare("SELECT * FROM rekening_paper").all() as Array<Record<string, unknown>>) {
    const a: Akun = {
      kebijakan: String(r.kebijakan), cabang: String(r.cabang) as Cabang, varian: String(r.varian),
      lengan: (r.lengan as string | null) ?? null, exitKode: (r.exit_kode as string | null) ?? null,
      dibuat: Number(r.dibuat), saldoAwal: Number(r.saldo_awal), cadangan: Number(r.cadangan), maksSlot: Number(r.maks_slot),
      kas: Number(r.kas), realized: Number(r.realized), feeTotal: Number(r.fee_total),
      puncak: Number(r.ekuitas_puncak), terendah: Number(r.ekuitas_terendah), mdd: Number(r.mdd),
      nPercobaan: Number(r.n_percobaan), nMasuk: Number(r.n_masuk), nTolakModal: Number(r.n_tolak_modal),
      nTolakSlot: Number(r.n_tolak_slot), nTolakLain: Number(r.n_tolak_lain), modalDilewati: Number(r.modal_dilewati),
      nUnresolved: Number(r.n_unresolved), eksposurUnresolved: Number(r.eksposur_unresolved), kotor: false,
    };
    akun.set(kunciAkun(a.kebijakan, a.cabang), a);
  }
  const buka = db.prepare(
    `SELECT id, pos_id, kebijakan, chain, ukuran_usd, qty, kredit, fee, harga_masuk,
            ukuran_stres, qty_stres, kredit_stres, fee_stres, harga_masuk_stres, unresolved_stres, pada
       FROM peluang_percobaan WHERE status = 'filled' AND pos_id IS NOT NULL AND keluar_pada IS NULL`,
  ).all() as Array<Record<string, unknown>>;
  for (const r of buka) {
    const posId = Number(r.pos_id);
    const p: PosisiAkun = {
      percobaanId: Number(r.id), posId, kebijakan: String(r.kebijakan), tokenId: null,
      chain: String(r.chain), liq: null, pairAddress: null, masuk: Number(r.pada),
      sisi: {
        pusat: { modal: Number(r.ukuran_usd), qty: Number(r.qty), kredit: Number(r.kredit), fee: Number(r.fee), nilai: Number(r.qty) * Number(r.harga_masuk ?? 0), hidup: Number(r.qty) > 0, direalisasi: false },
        stres: { modal: Number(r.ukuran_stres), qty: Number(r.qty_stres), kredit: Number(r.kredit_stres), fee: Number(r.fee_stres), nilai: Number(r.qty_stres) * Number(r.harga_masuk_stres ?? 0), hidup: Number(r.unresolved_stres) === 0 && Number(r.ukuran_stres) > 0, direalisasi: Number(r.unresolved_stres) === 1 },
      },
    };
    // token_id & likuiditas dipulihkan dari tabel posisi/token supaya penilaian tanda tetap jalan sesudah restart
    try {
      const t = db.prepare(
        "SELECT t.id, t.liquidity_usd liq, t.pair_address pa FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.id = ?",
      ).get(posId) as { id: number; liq: number | null; pa: string | null } | undefined;
      if (t) { p.tokenId = t.id; p.liq = t.liq; p.pairAddress = t.pa; }
    } catch { /* tabel positions tidak ada di uji in-memory */ }
    posisi.set(posId, p);
    percobaanKePos.set(p.percobaanId, posId);
  }
  return true;
}

function ambilAkun(kebijakan: string, cabang: Cabang, varian: string, lengan: string | null, exitKode: string | null, pada: number): Akun {
  const k = kunciAkun(kebijakan, cabang);
  const ada = akun.get(k);
  if (ada) return ada;
  const c = getConfig().rekeningPaper;
  const maks = Math.max(1, Math.round((c.maksSlotKebijakan as Record<string, number>)[kebijakan] ?? c.maksSlot));
  const baru: Akun = {
    kebijakan, cabang, varian, lengan, exitKode, dibuat: pada,
    saldoAwal: c.saldoAwalUsd, cadangan: c.cadanganUsd, maksSlot: maks,
    kas: c.saldoAwalUsd, realized: 0, feeTotal: 0,
    puncak: c.saldoAwalUsd, terendah: c.saldoAwalUsd, mdd: 0,
    nPercobaan: 0, nMasuk: 0, nTolakModal: 0, nTolakSlot: 0, nTolakLain: 0,
    modalDilewati: 0, nUnresolved: 0, eksposurUnresolved: 0, kotor: true,
  };
  akun.set(k, baru);
  return baru;
}

const posisiAkun = (kebijakan: string, cabang: Cabang): PosisiAkun[] =>
  [...posisi.values()].filter((p) => p.kebijakan === kebijakan && p.sisi[cabang].hidup);

const slotTerpakai = (kebijakan: string, cabang: Cabang): number => posisiAkun(kebijakan, cabang).length;

const nilaiTanda = (kebijakan: string, cabang: Cabang): number =>
  posisiAkun(kebijakan, cabang).reduce((a, p) => a + p.sisi[cabang].nilai, 0);

const ekuitasAkun = (a: Akun): number => a.kas + nilaiTanda(a.kebijakan, a.cabang);

/** Perbarui puncak/terendah/MDD dari kurva ekuitas. Dipanggil sesudah SETIAP perubahan kas atau tanda. */
function sentuhEkuitas(a: Akun): number {
  const eq = ekuitasAkun(a);
  a.puncak = Math.max(a.puncak, eq);
  a.terendah = Math.min(a.terendah, eq);
  a.mdd = Math.min(a.mdd, eq - a.puncak);
  a.kotor = true;
  return eq;
}

function ledger(a: Akun, jenis: string, o: { pada: number; percobaanId?: number | null; posId?: number | null; usd?: number; feeUsd?: number; catatan?: string | null }): void {
  antreLedger.push({
    pada: o.pada, kebijakan: a.kebijakan, cabang: a.cabang, jenis,
    percobaanId: o.percobaanId ?? null, posId: o.posId ?? null,
    usd: o.usd ?? 0, feeUsd: o.feeUsd ?? 0, kasSesudah: a.kas, ekuitas: sentuhEkuitas(a),
    slot: slotTerpakai(a.kebijakan, a.cabang), catatan: o.catatan ?? null,
  });
}

// ───────────────────────────── eligible_from & outage per sumber ─────────────────────────────

export interface BarisEligible { sumber: string; amatiSejak: number; lookbackMs: number; eligibleFrom: number; denyut: number | null; nOutage: number }

/**
 * Daftarkan sumber sinyal beserta LOOKBACK FITUR TERPANJANG-nya. `eligible_from` = amati_sejak + lookback —
 * bukan otomatis waktu proses start (Astra §1). Pemanggilan ulang TIDAK memundurkan `amati_sejak`: jam nol
 * hanya boleh bergeser lewat outage yang tercatat, supaya tidak ada reset diam-diam saat hasil tidak bagus.
 */
export function daftarSumber(sumber: string, lookbackMs: number, alasan?: string, pada = Date.now()): number {
  const db = dbRek();
  if (!adaTabel(db, "sinyal_eligible")) return pada + lookbackMs;
  const ada = db.prepare("SELECT * FROM sinyal_eligible WHERE sumber = ?").get(sumber) as Record<string, unknown> | undefined;
  if (!ada) {
    db.prepare("INSERT INTO sinyal_eligible (sumber, amati_sejak, lookback_ms, eligible_from, denyut, n_outage, alasan, diperbarui) VALUES (?,?,?,?,?,0,?,?)")
      .run(sumber, pada, lookbackMs, pada + lookbackMs, pada, alasan ?? null, pada);
    return pada + lookbackMs;
  }
  const amati = Number(ada.amati_sejak);
  if (Number(ada.lookback_ms) !== lookbackMs) {
    db.prepare("UPDATE sinyal_eligible SET lookback_ms = ?, eligible_from = ?, alasan = ?, diperbarui = ? WHERE sumber = ?")
      .run(lookbackMs, amati + lookbackMs, alasan ?? (ada.alasan as string | null), pada, sumber);
    return amati + lookbackMs;
  }
  return Number(ada.eligible_from);
}

export function eligibleFrom(sumber: string): number | null {
  const db = dbRek();
  if (!adaTabel(db, "sinyal_eligible")) return null;
  const r = db.prepare("SELECT eligible_from FROM sinyal_eligible WHERE sumber = ?").get(sumber) as { eligible_from: number } | undefined;
  return r ? Number(r.eligible_from) : null;
}

export function bacaEligible(): BarisEligible[] {
  const db = dbRek();
  if (!adaTabel(db, "sinyal_eligible")) return [];
  return (db.prepare("SELECT * FROM sinyal_eligible ORDER BY sumber").all() as Array<Record<string, unknown>>).map((r) => ({
    sumber: String(r.sumber), amatiSejak: Number(r.amati_sejak), lookbackMs: Number(r.lookback_ms),
    eligibleFrom: Number(r.eligible_from), denyut: r.denyut === null ? null : Number(r.denyut), nOutage: Number(r.n_outage),
  }));
}

/**
 * Denyut umpan. Jeda lebih lama dari `outageMenit` dicatat di `feed_outage` dan MENUNDA `eligible_from`
 * (amati_sejak = akhir outage). Outage tidak pernah dihapus — "jangan reset jam nol diam-diam".
 */
export function denyutSumber(sumber: string, pada = Date.now(), ambangMs = getConfig().rekeningPaper.outageMenit * 60e3): void {
  const db = dbRek();
  if (!adaTabel(db, "sinyal_eligible")) return;
  const r = db.prepare("SELECT * FROM sinyal_eligible WHERE sumber = ?").get(sumber) as Record<string, unknown> | undefined;
  if (!r) return;
  const denyut = r.denyut === null ? null : Number(r.denyut);
  if (denyut !== null && pada - denyut > ambangMs) {
    db.prepare("INSERT OR IGNORE INTO feed_outage (sumber, mulai, selesai, terdeteksi, durasi_ms, alasan) VALUES (?,?,?,?,?,?)")
      .run(sumber, denyut, pada, pada, pada - denyut, `tanpa denyut ${Math.round((pada - denyut) / 60e3)} mnt`);
    db.prepare("UPDATE sinyal_eligible SET amati_sejak = ?, eligible_from = ?, denyut = ?, n_outage = n_outage + 1, diperbarui = ? WHERE sumber = ?")
      .run(pada, pada + Number(r.lookback_ms), pada, pada, sumber);
    logger.warn(`rekening paper: outage umpan "${sumber}" ${Math.round((pada - denyut) / 60e3)} mnt — eligible_from ditunda ke ${new Date(pada + Number(r.lookback_ms)).toISOString()}`);
    return;
  }
  db.prepare("UPDATE sinyal_eligible SET denyut = ?, diperbarui = ? WHERE sumber = ?").run(pada, pada, sumber);
}

/** Catat outage yang diketahui dari luar (mis. kolektor melapor gagal). */
export function catatOutage(sumber: string, mulai: number, selesai: number | null, alasan: string): void {
  const db = dbRek();
  if (!adaTabel(db, "feed_outage")) return;
  db.prepare("INSERT OR IGNORE INTO feed_outage (sumber, mulai, selesai, terdeteksi, durasi_ms, alasan) VALUES (?,?,?,?,?,?)")
    .run(sumber, mulai, selesai, Date.now(), selesai === null ? null : selesai - mulai, alasan);
  if (selesai !== null) {
    const r = db.prepare("SELECT lookback_ms FROM sinyal_eligible WHERE sumber = ?").get(sumber) as { lookback_ms: number } | undefined;
    if (r) {
      db.prepare("UPDATE sinyal_eligible SET amati_sejak = ?, eligible_from = ?, n_outage = n_outage + 1, diperbarui = ? WHERE sumber = ?")
        .run(selesai, selesai + Number(r.lookback_ms), Date.now(), sumber);
    }
  }
}

// ───────────────────────────────── percobaan & gerbang kas ─────────────────────────────────

export interface PermintaanEntry {
  varian: string;
  lengan?: string | null;
  exit?: string | null;
  /** Sumber sinyal — kunci `sinyal_eligible` untuk `eligible_from`. */
  sumber: string;
  chain: string;
  ca: string;
  symbol?: string | null;
  /** Ukuran menurut aturan lengan yang BEKU ($8 / $38 / …). Rekening hanya boleh MENGECILKAN, tidak membesarkan. */
  aturanUsd: number;
  pada?: number;
  peluangRef?: string | null;
  /** Quote yang TERCATAT saat keputusan: harga, umurnya, dan latensi pemicu→keputusan. */
  quote?: { harga?: number | null; pada?: number | null; latensiMs?: number | null } | null;
  episodeId?: string | null;
}

export interface SisiIzin { boleh: boolean; status: StatusPercobaan; alasan: string; ukuranUsd: number }

export interface IzinEntry {
  id: number;
  kebijakan: string;
  episodeId: string;
  /** true = cabang PUSAT mengizinkan entry (posisi paper boleh dibuka). */
  boleh: boolean;
  ukuranUsd: number;
  status: StatusPercobaan;
  alasan: string;
  /** Sinyal sebelum `eligible_from` → eksplorasi: dicatat, TIDAK masuk evaluasi utama. */
  eksplorasi: boolean;
  stres: SisiIzin;
  /** Episode token ini sudah pernah terisi pada kebijakan yang sama (bukan unit independen baru). */
  duplikat: boolean;
}

const IZIN_MATI: IzinEntry = {
  id: 0, kebijakan: "", episodeId: "", boleh: true, ukuranUsd: 0, status: "skipped",
  alasan: "rekening paper mati (config.rekeningPaper.aktif = false)", eksplorasi: false,
  stres: { boleh: true, status: "skipped", alasan: "rekening paper mati", ukuranUsd: 0 }, duplikat: false,
};

interface KonteksPercobaan {
  kebijakan: string; episodeId: string; pada: number; eligible: boolean; ef: number | null; id: number; baru: boolean;
  lama: Record<Cabang, string>;
}

/** Status "belum dinilai": baris sudah ada tetapi belum pernah masuk ember hitungan mana pun. */
const BELUM = "belum";

/**
 * Pindahkan satu token-episode dari ember hitungan lama ke ember baru. Hitungan rekening adalah PER
 * TOKEN-EPISODE, bukan per tick: evaluasi ulang tick berikutnya tidak boleh menggandakan "ditolak modal".
 */
function emberHitung(a: Akun, lama: string, baru: string): void {
  if (lama === baru) return;
  const ubah = (st: string, d: number): void => {
    if (st === "filled") a.nMasuk += d;
    else if (st === "modal_habis") a.nTolakModal += d;
    else if (st === "slot_penuh") a.nTolakSlot += d;
    else if (st !== BELUM) a.nTolakLain += d;
  };
  ubah(lama, -1); ubah(baru, +1);
  a.nMasuk = Math.max(0, a.nMasuk); a.nTolakModal = Math.max(0, a.nTolakModal);
  a.nTolakSlot = Math.max(0, a.nTolakSlot); a.nTolakLain = Math.max(0, a.nTolakLain);
  a.kotor = true;
}

function siapkanBaris(q: PermintaanEntry, db: Database.Database): KonteksPercobaan {
  const pada = q.pada ?? Date.now();
  const kebijakan = kunciKebijakan(q.varian, q.lengan ?? null, q.exit ?? null);
  const episodeId = q.episodeId ?? episodeToken(q.chain, q.ca, pada);
  const ef = eligibleFrom(q.sumber);
  const eligible = ef === null ? true : pada >= ef;
  const cache = episodeKeId.get(`${kebijakan}|${episodeId}`);
  const ada = (cache !== undefined
    ? db.prepare("SELECT id, status, status_stres FROM peluang_percobaan WHERE id = ?").get(cache)
    : db.prepare("SELECT id, status, status_stres FROM peluang_percobaan WHERE kebijakan = ? AND token_episode_id = ?").get(kebijakan, episodeId)) as { id: number; status: string; status_stres: string | null } | undefined;
  if (ada) {
    db.prepare("UPDATE peluang_percobaan SET terakhir_pada = ?, n_ulang = n_ulang + 1 WHERE id = ?").run(pada, ada.id);
    episodeKeId.set(`${kebijakan}|${episodeId}`, ada.id);
    return {
      kebijakan, episodeId, pada, eligible, ef, id: ada.id, baru: false,
      lama: { pusat: ada.status === "skipped" ? BELUM : ada.status, stres: (ada.status_stres ?? BELUM) === "skipped" ? BELUM : (ada.status_stres ?? BELUM) },
    };
  }
  const umur = q.quote?.pada ? pada - q.quote.pada : null;
  const info = db.prepare(
    `INSERT INTO peluang_percobaan (pada, terakhir_pada, n_ulang, kebijakan, varian, lengan, exit_kode, sumber, peluang_ref,
       chain, ca, symbol, token_episode_id, eligible, eligible_from, aturan_usd, status, alasan,
       harga_quote, quote_pada, quote_umur_ms, latensi_ms)
     VALUES (?,?,0,?,?,?,?,?,?,?,?,?,?,?,?,?,'skipped','belum dinilai',?,?,?,?)`,
  ).run(pada, pada, kebijakan, q.varian, q.lengan ?? null, q.exit ?? null, q.sumber, q.peluangRef ?? null,
    q.chain, q.ca.toLowerCase(), q.symbol ?? null, episodeId, eligible ? 1 : 0, ef,
    q.aturanUsd, q.quote?.harga ?? null, q.quote?.pada ?? null, umur, q.quote?.latensiMs ?? null);
  const id = Number(info.lastInsertRowid);
  episodeKeId.set(`${kebijakan}|${episodeId}`, id);
  return { kebijakan, episodeId, pada, eligible, ef, id, baru: true, lama: { pusat: BELUM, stres: BELUM } };
}

/**
 * Catat percobaan yang DIHARAPKAN tetapi tidak sampai ke gerbang kas (ditolak saringan, kedaluwarsa, error).
 * Tidak menyentuh kas. Satu baris per token-episode per kebijakan — evaluasi tick berikutnya hanya `n_ulang++`.
 */
export function catatPercobaan(q: PermintaanEntry, status: StatusPercobaan, alasan: string): number {
  const c = getConfig().rekeningPaper;
  if (!c.aktif || !pastikanMuat()) return 0;
  const db = dbRek();
  const ctx = siapkanBaris(q, db);
  if (ctx.lama.pusat === "filled") return ctx.id;     // sudah terisi: jangan diturunkan statusnya
  db.prepare("UPDATE peluang_percobaan SET status = ?, alasan = ?, status_stres = ?, alasan_stres = ? WHERE id = ?")
    .run(status, alasan.slice(0, 400), status, alasan.slice(0, 400), ctx.id);
  for (const cabang of CABANG) {
    const a = ambilAkun(ctx.kebijakan, cabang, q.varian, q.lengan ?? null, q.exit ?? null, ctx.pada);
    if (ctx.baru) a.nPercobaan++;
    emberHitung(a, ctx.lama[cabang], status);
  }
  return ctx.id;
}

/**
 * GERBANG KAS & SLOT. Mengembalikan izin untuk cabang PUSAT (posisi paper nyata mengikuti cabang ini) dan
 * keputusan TERPISAH cabang STRES. Kas cabang yang mengizinkan langsung DIDEBIT — kalau pembukaan posisi
 * kemudian gagal, pemanggil WAJIB memanggil `batalkanEntry()` supaya kas kembali.
 */
export function mintaEntry(q: PermintaanEntry): IzinEntry {
  const c = getConfig().rekeningPaper;
  if (!c.aktif || !pastikanMuat()) return { ...IZIN_MATI, ukuranUsd: q.aturanUsd, stres: { ...IZIN_MATI.stres, ukuranUsd: q.aturanUsd } };
  const db = dbRek();
  const ctx = siapkanBaris(q, db);

  if (ctx.lama.pusat === "filled" || ctx.lama.stres === "filled") {
    return {
      id: ctx.id, kebijakan: ctx.kebijakan, episodeId: ctx.episodeId, boleh: false, ukuranUsd: 0,
      status: "skipped", alasan: "token-episode ini sudah terisi pada kebijakan yang sama (bukan unit independen baru)",
      eksplorasi: !ctx.eligible, duplikat: true,
      stres: { boleh: false, status: "skipped", alasan: "duplikat token-episode", ukuranUsd: 0 },
    };
  }

  const hasil: Record<Cabang, SisiIzin> = { pusat: { boleh: false, status: "error", alasan: "", ukuranUsd: 0 }, stres: { boleh: false, status: "error", alasan: "", ukuranUsd: 0 } };
  for (const cabang of CABANG) {
    const a = ambilAkun(ctx.kebijakan, cabang, q.varian, q.lengan ?? null, q.exit ?? null, ctx.pada);
    if (ctx.baru) a.nPercobaan++;
    const slot = slotTerpakai(ctx.kebijakan, cabang);
    if (q.quote && (q.quote.harga === null || q.quote.harga === undefined || !(q.quote.harga > 0))) {
      hasil[cabang] = { boleh: false, status: "no_quote", alasan: "tidak ada harga quote saat keputusan", ukuranUsd: 0 };
      emberHitung(a, ctx.lama[cabang], "no_quote");
      ledger(a, "tolak", { pada: ctx.pada, percobaanId: ctx.id, catatan: "no_quote" });
      continue;
    }
    if (slot >= a.maksSlot) {
      hasil[cabang] = { boleh: false, status: "slot_penuh", alasan: `slot penuh ${slot}/${a.maksSlot}`, ukuranUsd: 0 };
      emberHitung(a, ctx.lama[cabang], "slot_penuh");
      ledger(a, "tolak", { pada: ctx.pada, percobaanId: ctx.id, catatan: `slot_penuh ${slot}/${a.maksSlot}` });
      continue;
    }
    const tersedia = a.kas - a.cadangan;
    const ukuran = Math.min(q.aturanUsd, (a.kas * c.pctSaldo) / 100, tersedia);
    if (!(ukuran >= c.minPosisiUsd)) {
      hasil[cabang] = {
        boleh: false, status: "modal_habis", ukuranUsd: Math.max(0, ukuran),
        alasan: `kas $${a.kas.toFixed(2)} − cadangan $${a.cadangan.toFixed(2)} → ukuran $${Math.max(0, ukuran).toFixed(2)} < minimum $${c.minPosisiUsd}`,
      };
      emberHitung(a, ctx.lama[cabang], "modal_habis");
      if (ctx.lama[cabang] !== "modal_habis") a.modalDilewati += q.aturanUsd;
      ledger(a, "tolak", { pada: ctx.pada, percobaanId: ctx.id, catatan: `modal_habis (aturan $${q.aturanUsd})` });
      continue;
    }
    const modal = Math.round(ukuran * 100) / 100;
    a.kas -= modal;
    emberHitung(a, ctx.lama[cabang], "filled");
    hasil[cabang] = { boleh: true, status: "filled", alasan: `dialokasikan $${modal.toFixed(2)} dari kas $${(a.kas + modal).toFixed(2)}`, ukuranUsd: modal };
    ledger(a, "debit", { pada: ctx.pada, percobaanId: ctx.id, usd: -modal, catatan: `entry (aturan $${q.aturanUsd})` });
  }

  const aP = akun.get(kunciAkun(ctx.kebijakan, "pusat"))!;
  const aS = akun.get(kunciAkun(ctx.kebijakan, "stres"))!;
  db.prepare(
    `UPDATE peluang_percobaan SET status = ?, alasan = ?, ukuran_usd = ?, kas_sebelum = ?, slot_sebelum = ?,
       status_stres = ?, alasan_stres = ?, ukuran_stres = ?, kas_stres = ?, slot_stres = ? WHERE id = ?`,
  ).run(hasil.pusat.status, hasil.pusat.alasan.slice(0, 400), hasil.pusat.ukuranUsd, aP.kas + hasil.pusat.ukuranUsd, slotTerpakai(ctx.kebijakan, "pusat"),
    hasil.stres.status, hasil.stres.alasan.slice(0, 400), hasil.stres.ukuranUsd, aS.kas + hasil.stres.ukuranUsd, slotTerpakai(ctx.kebijakan, "stres"), ctx.id);

  return {
    id: ctx.id, kebijakan: ctx.kebijakan, episodeId: ctx.episodeId,
    boleh: hasil.pusat.boleh, ukuranUsd: hasil.pusat.ukuranUsd, status: hasil.pusat.status, alasan: hasil.pusat.alasan,
    eksplorasi: !ctx.eligible, stres: hasil.stres, duplikat: false,
  };
}

/** Kas dikembalikan karena posisi paper batal terbuka sesudah izin diberikan (harga basi, penjaga harga, error). */
export function batalkanEntry(percobaanId: number, status: StatusPercobaan, alasan: string, pada = Date.now()): void {
  if (!percobaanId || !getConfig().rekeningPaper.aktif || !pastikanMuat()) return;
  const db = dbRek();
  const r = db.prepare("SELECT kebijakan, ukuran_usd, ukuran_stres, status, status_stres FROM peluang_percobaan WHERE id = ?").get(percobaanId) as
    { kebijakan: string; ukuran_usd: number; ukuran_stres: number; status: string; status_stres: string | null } | undefined;
  if (!r) return;
  for (const cabang of CABANG) {
    const a = akun.get(kunciAkun(r.kebijakan, cabang));
    const st = cabang === "pusat" ? r.status : r.status_stres;
    const modal = cabang === "pusat" ? r.ukuran_usd : r.ukuran_stres;
    if (!a || st !== "filled" || !(modal > 0)) continue;
    a.kas += modal;
    emberHitung(a, "filled", status);
    ledger(a, "tolak", { pada, percobaanId, usd: modal, catatan: `batal: ${alasan.slice(0, 80)}` });
  }
  db.prepare("UPDATE peluang_percobaan SET status = ?, alasan = ?, status_stres = ?, alasan_stres = ?, ukuran_usd = 0, ukuran_stres = 0 WHERE id = ?")
    .run(status, alasan.slice(0, 400), status, alasan.slice(0, 400), percobaanId);
}

export interface InfoPosisiPaper {
  /** Harga fill posisi paper (sudah termasuk slippage pada ukuran paper). */
  hargaFill: number;
  /** Modal posisi paper (ukuran lengan beku) — dipakai membalik slippage ke harga dasar. */
  investedUsd: number;
  chain: string | null;
  liqUsd: number | null;
  pairAddress?: string | null;
  tokenId?: number | null;
}

/**
 * Sambungkan posisi paper yang BERHASIL terbuka ke rekening. Rekening menghitung ULANG fill & fee pada
 * UKURAN REKENING: slippage dibalik dulu ke harga dasar (`hargaFill / (1 + slipPaper)`) lalu dikenakan kembali
 * pada ukuran rekening. Menskalakan PnL $8 ke $10 akan menyembunyikan biaya tetap per tx yang tidak proporsional.
 */
export function daftarkanPosisi(percobaanId: number, posId: number, info: InfoPosisiPaper, pada = Date.now()): void {
  if (!percobaanId || !getConfig().rekeningPaper.aktif || !pastikanMuat()) return;
  const db = dbRek();
  const r = db.prepare("SELECT kebijakan, chain, ukuran_usd, ukuran_stres, status, status_stres FROM peluang_percobaan WHERE id = ?").get(percobaanId) as
    { kebijakan: string; chain: string; ukuran_usd: number; ukuran_stres: number; status: string; status_stres: string | null } | undefined;
  if (!r || !(info.hargaFill > 0)) return;
  const cfg = getConfig();
  const tokenInfo = { chain: info.chain, pair_address: info.pairAddress ?? null };
  const slipPaper = cfg.paper.slippageDasarPct + priceImpactPct(info.investedUsd, info.liqUsd);
  const dasar = info.hargaFill / (1 + slipPaper / 100);
  const feePct = feeTotalPct(tokenInfo);
  const tetap = biayaTetapPerTxUsd(info.chain);
  const sewa = sewaAkunTokenUsd(info.chain);

  const p: PosisiAkun = {
    percobaanId, posId, kebijakan: r.kebijakan, tokenId: info.tokenId ?? null, chain: info.chain ?? r.chain,
    liq: info.liqUsd, pairAddress: info.pairAddress ?? null, masuk: pada,
    sisi: {
      pusat: { modal: 0, qty: 0, kredit: 0, fee: 0, nilai: 0, hidup: false, direalisasi: false },
      stres: { modal: 0, qty: 0, kredit: 0, fee: 0, nilai: 0, hidup: false, direalisasi: false },
    },
  };
  const harga: Record<Cabang, number> = { pusat: 0, stres: 0 };
  for (const cabang of CABANG) {
    const st = cabang === "pusat" ? r.status : r.status_stres;
    const modal = cabang === "pusat" ? r.ukuran_usd : r.ukuran_stres;
    if (st !== "filled" || !(modal > 0)) continue;
    const a = akun.get(kunciAkun(r.kebijakan, cabang));
    if (!a) continue;
    const slip = cfg.paper.slippageDasarPct + priceImpactPct(modal, info.liqUsd);
    const hargaMasuk = dasar * (1 + slip / 100);
    const fee = (modal * feePct) / 100 + tetap + sewa;
    const qty = hargaMasuk > 0 ? Math.max(0, modal - fee) / hargaMasuk : 0;
    p.sisi[cabang] = { modal, qty, kredit: 0, fee, nilai: qty * hargaMasuk, hidup: qty > 0, direalisasi: false };
    harga[cabang] = hargaMasuk;
    a.feeTotal += fee; a.kotor = true;
    ledger(a, "mark", { pada, percobaanId, posId, feeUsd: fee, catatan: `masuk $${modal.toFixed(2)} @ ${hargaMasuk.toPrecision(5)} (fee $${fee.toFixed(3)})` });
  }
  posisi.set(posId, p);
  percobaanKePos.set(percobaanId, posId);
  db.prepare("UPDATE peluang_percobaan SET pos_id = ?, harga_masuk = ?, qty = ?, fee = ?, harga_masuk_stres = ?, qty_stres = ?, fee_stres = ? WHERE id = ?")
    .run(posId, harga.pusat || null, p.sisi.pusat.qty, p.sisi.pusat.fee, harga.stres || null, p.sisi.stres.qty, p.sisi.stres.fee, percobaanId);
}

/**
 * PELEPASAN KAS saat posisi paper menjual (TP parsial maupun habis). Dipanggil dari `eksekutorPaper.executeSell`
 * untuk SEMUA posisi paper; posisi yang tidak terdaftar di rekening keluar lewat lookup Map (tanpa query).
 */
export function rekeningJual(posId: number, hargaPasar: number, porsi: number, pada = Date.now(), alasan = ""): void {
  if (!getConfig().rekeningPaper.aktif) return;
  if (!termuat && !pastikanMuat()) return;
  const p = posisi.get(posId);
  if (!p || !(hargaPasar > 0) || !(porsi > 0)) return;
  const cfg = getConfig();
  const feePct = feeTotalPct({ chain: p.chain, pair_address: p.pairAddress });
  const tetap = biayaTetapPerTxUsd(p.chain);
  for (const cabang of CABANG) {
    const s = p.sisi[cabang];
    if (!s.hidup || s.qty <= 0) continue;
    const a = akun.get(kunciAkun(p.kebijakan, cabang));
    if (!a) continue;
    const qtyJual = s.qty * Math.min(1, porsi);
    const slip = cfg.paper.slippageDasarPct + priceImpactPct(qtyJual * hargaPasar, p.liq);
    const fill = hargaPasar * (1 - slip / 100);
    const gross = qtyJual * fill;
    const habis = s.qty - qtyJual < s.qty * 0.001;
    const klaimSewa = habis && cfg.paper.klaimSewaAkun ? sewaAkunTokenUsd(p.chain) : 0;
    const fee = (gross * feePct) / 100 + tetap - klaimSewa;
    const net = Math.max(0, gross - fee);
    s.qty -= qtyJual; s.kredit += net; s.fee += fee;
    s.nilai = s.qty * fill;
    if (s.qty <= 0) s.hidup = false;
    a.kas += net; a.feeTotal += fee; a.kotor = true;
    ledger(a, "kredit", { pada, percobaanId: p.percobaanId, posId, usd: net, feeUsd: fee, catatan: `jual ${(porsi * 100).toFixed(0)} % — ${alasan.slice(0, 60)}` });
  }
}

/**
 * Cabang STRES menghapus sisa posisi PADA SAAT gap terjadi (bukan pengurangan di akhir): kas tidak menerima apa
 * pun lagi dari posisi ini, slot dibebaskan, dan karena kas mengecil, ukuran + jumlah entry berikutnya ikut kecil.
 */
export function tandaiUnresolved(posId: number, pada = Date.now(), alasan = "harga hilang"): void {
  if (!getConfig().rekeningPaper.aktif || !pastikanMuat()) return;
  const p = posisi.get(posId);
  const s = p?.sisi.stres;
  if (!p || !s || !s.hidup) return;
  const a = akun.get(kunciAkun(p.kebijakan, "stres"));
  if (!a) return;
  const eksposur = s.nilai;
  s.hidup = false; s.qty = 0; s.nilai = 0; s.direalisasi = true;
  a.realized += s.kredit - s.modal;
  a.nUnresolved++; a.eksposurUnresolved += eksposur; a.kotor = true;
  ledger(a, "unresolved", { pada, percobaanId: p.percobaanId, posId, catatan: `${alasan} — sisa $${eksposur.toFixed(2)} dihapus` });
  dbRek().prepare("UPDATE peluang_percobaan SET unresolved_stres = 1, qty_stres = 0, net_stres = ?, kredit_stres = ? WHERE id = ?")
    .run(s.kredit - s.modal, s.kredit, p.percobaanId);
}

/** Posisi paper tutup: sisa nilai dibuang, realized dikunci, slot dibebaskan. Dipanggil dari `finishPosition`. */
export function rekeningTutup(posId: number, alasan = "", pada = Date.now()): void {
  if (!getConfig().rekeningPaper.aktif) return;
  if (!termuat && !pastikanMuat()) return;
  const p = posisi.get(posId);
  if (!p) return;
  const net: Record<Cabang, number> = { pusat: 0, stres: 0 };
  for (const cabang of CABANG) {
    const s = p.sisi[cabang];
    net[cabang] = s.kredit - s.modal;
    if (s.modal <= 0) continue;
    const a = akun.get(kunciAkun(p.kebijakan, cabang));
    if (!a) continue;
    // Realized dikunci SEKALI. `hidup` sudah menjadi false begitu sisa terjual habis (slot bebas lebih awal),
    // jadi penjaga yang benar adalah `direalisasi` — bukan `hidup` (bug 18 Sep: TP habis → realized 0).
    if (!s.direalisasi) {
      s.hidup = false; s.qty = 0; s.nilai = 0; s.direalisasi = true;
      a.realized += net[cabang];
    }
    a.kotor = true;
    ledger(a, "tutup", { pada, percobaanId: p.percobaanId, posId, catatan: `${alasan.slice(0, 80)} — net ${net[cabang] >= 0 ? "+" : "−"}$${Math.abs(net[cabang]).toFixed(2)}` });
  }
  posisi.delete(posId);
  percobaanKePos.delete(p.percobaanId);
  dbRek().prepare(
    `UPDATE peluang_percobaan SET keluar_pada = ?, keluar_alasan = ?, kredit = ?, fee = ?, net = ?,
       kredit_stres = ?, fee_stres = ?, net_stres = ?, qty = 0, qty_stres = 0 WHERE id = ?`,
  ).run(pada, alasan.slice(0, 200), p.sisi.pusat.kredit, p.sisi.pusat.fee, net.pusat,
    p.sisi.stres.kredit, p.sisi.stres.fee, net.stres, p.percobaanId);
}

// ───────────────────────────────── tanda (mark) + tulis batch ─────────────────────────────────

/** Nilai tanda posisi terbuka dari harga token terakhir; harga basi → `unresolved` (cabang stres menghapusnya). */
export function tandaiSemua(pada = Date.now()): { ditandai: number; basi: number } {
  const c = getConfig().rekeningPaper;
  const db = dbRek();
  let ditandai = 0, basi = 0;
  if (!adaTabel(db, "tokens")) return { ditandai, basi };
  const q = db.prepare("SELECT price_usd p, last_updated_at u FROM tokens WHERE id = ?");
  for (const p of [...posisi.values()]) {
    if (p.tokenId === null) continue;
    const t = q.get(p.tokenId) as { p: number | null; u: number | null } | undefined;
    const segar = t && t.p !== null && t.p > 0 && pada - (t.u ?? 0) <= c.basiMenit * 60e3;
    if (!segar) {
      if (p.sisi.stres.hidup && pada - p.masuk > c.basiMenit * 60e3) { tandaiUnresolved(p.posId, pada, `harga basi > ${c.basiMenit} mnt`); basi++; }
      continue;
    }
    for (const cabang of CABANG) {
      const s = p.sisi[cabang];
      if (!s.hidup || s.qty <= 0) continue;
      const slip = cfg2Slip(s.qty * t!.p!, p.liq);
      s.nilai = s.qty * t!.p! * (1 - slip / 100);
      ditandai++;
    }
  }
  for (const a of akun.values()) sentuhEkuitas(a);
  return { ditandai, basi };
}

const cfg2Slip = (gross: number, liq: number | null): number =>
  getConfig().paper.slippageDasarPct + priceImpactPct(gross, liq);

/** Tulis semua akun kotor + antrean ledger dalam SATU transaksi. */
export function tulisRekening(pada = Date.now()): number {
  const db = dbRek();
  if (!adaTabel(db, "rekening_paper")) return 0;
  const kotor = [...akun.values()].filter((a) => a.kotor);
  if (!kotor.length && !antreLedger.length) return 0;
  const upsert = db.prepare(
    `INSERT INTO rekening_paper (kebijakan, cabang, varian, lengan, exit_kode, dibuat, saldo_awal, cadangan, kas,
        realized, unrealized, fee_total, ekuitas, ekuitas_puncak, ekuitas_terendah, mdd, mdd_pct, n_percobaan,
        n_masuk, n_tolak_modal, n_tolak_slot, n_tolak_lain, modal_dilewati, slot_terpakai, maks_slot,
        n_unresolved, eksposur_unresolved, diperbarui)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(kebijakan, cabang) DO UPDATE SET kas = excluded.kas, realized = excluded.realized,
        unrealized = excluded.unrealized, fee_total = excluded.fee_total, ekuitas = excluded.ekuitas,
        ekuitas_puncak = excluded.ekuitas_puncak, ekuitas_terendah = excluded.ekuitas_terendah, mdd = excluded.mdd,
        mdd_pct = excluded.mdd_pct, n_percobaan = excluded.n_percobaan, n_masuk = excluded.n_masuk,
        n_tolak_modal = excluded.n_tolak_modal, n_tolak_slot = excluded.n_tolak_slot, n_tolak_lain = excluded.n_tolak_lain,
        modal_dilewati = excluded.modal_dilewati, slot_terpakai = excluded.slot_terpakai, maks_slot = excluded.maks_slot,
        n_unresolved = excluded.n_unresolved, eksposur_unresolved = excluded.eksposur_unresolved,
        diperbarui = excluded.diperbarui`,
  );
  const insLedger = db.prepare(
    `INSERT INTO rekening_paper_ledger (pada, kebijakan, cabang, jenis, percobaan_id, pos_id, usd, fee_usd, kas_sesudah, ekuitas, slot, catatan)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const tx = db.transaction(() => {
    for (const a of kotor) {
      const eq = ekuitasAkun(a);
      const unreal = posisiAkun(a.kebijakan, a.cabang).reduce((s, p) => s + (p.sisi[a.cabang].kredit + p.sisi[a.cabang].nilai - p.sisi[a.cabang].modal), 0);
      upsert.run(a.kebijakan, a.cabang, a.varian, a.lengan, a.exitKode, a.dibuat, a.saldoAwal, a.cadangan, a.kas,
        a.realized, unreal, a.feeTotal, eq, a.puncak, a.terendah, a.mdd, a.puncak > 0 ? (a.mdd / a.puncak) * 100 : 0,
        a.nPercobaan, a.nMasuk, a.nTolakModal, a.nTolakSlot, a.nTolakLain, a.modalDilewati,
        slotTerpakai(a.kebijakan, a.cabang), a.maksSlot, a.nUnresolved, a.eksposurUnresolved, pada);
      a.kotor = false;
    }
    for (const l of antreLedger) {
      insLedger.run(l.pada, l.kebijakan, l.cabang, l.jenis, l.percobaanId, l.posId, l.usd, l.feeUsd, l.kasSesudah, l.ekuitas, l.slot, l.catatan);
    }
  });
  const n = antreLedger.length;
  tx();
  antreLedger.length = 0;
  return n + kotor.length;
}

/** Job 60 dtk: nilai tanda posisi terbuka, perbarui kurva ekuitas, lalu tulis batch. Tidak ada panggilan jaringan. */
export async function rekeningPaperTick(): Promise<void> {
  const c = getConfig().rekeningPaper;
  if (!c.aktif || !pastikanMuat()) return;
  const pada = Date.now();
  try {
    tandaiSemua(pada);
    tulisRekening(pada);
  } catch (err) {
    logger.warn({ err: String(err) }, "rekeningPaperTick gagal");
  }
}

// ───────────────────────────────── laporan ─────────────────────────────────

export interface RingkasKebijakan {
  kebijakan: string; varian: string; lengan: string | null; exitKode: string | null;
  cabang: Record<Cabang, {
    saldoAwal: number; kas: number; realized: number; unrealized: number; fee: number; ekuitas: number;
    mdd: number; mddPct: number; slot: number; maksSlot: number;
    nPercobaan: number; nMasuk: number; nTolakModal: number; nTolakSlot: number; nTolakLain: number;
    nUnresolved: number; eksposurUnresolved: number;
  }>;
  eligibleFrom: number | null; sumber: string | null; nEpisode: number; nEpisodeTerisi: number; nUlang: number;
}

export function ringkasRekening(): RingkasKebijakan[] {
  if (!pastikanMuat()) return [];
  const db = dbRek();
  const out = new Map<string, RingkasKebijakan>();
  for (const a of akun.values()) {
    let r = out.get(a.kebijakan);
    if (!r) {
      r = {
        kebijakan: a.kebijakan, varian: a.varian, lengan: a.lengan, exitKode: a.exitKode,
        cabang: {} as RingkasKebijakan["cabang"], eligibleFrom: null, sumber: null, nEpisode: 0, nEpisodeTerisi: 0, nUlang: 0,
      };
      out.set(a.kebijakan, r);
    }
    const eq = ekuitasAkun(a);
    r.cabang[a.cabang] = {
      saldoAwal: a.saldoAwal, kas: a.kas, realized: a.realized,
      unrealized: posisiAkun(a.kebijakan, a.cabang).reduce((s, p) => s + (p.sisi[a.cabang].kredit + p.sisi[a.cabang].nilai - p.sisi[a.cabang].modal), 0),
      fee: a.feeTotal, ekuitas: eq, mdd: a.mdd, mddPct: a.puncak > 0 ? (a.mdd / a.puncak) * 100 : 0,
      slot: slotTerpakai(a.kebijakan, a.cabang), maksSlot: a.maksSlot,
      nPercobaan: a.nPercobaan, nMasuk: a.nMasuk, nTolakModal: a.nTolakModal, nTolakSlot: a.nTolakSlot,
      nTolakLain: a.nTolakLain, nUnresolved: a.nUnresolved, eksposurUnresolved: a.eksposurUnresolved,
    };
  }
  if (!adaTabel(db, "peluang_percobaan")) return [...out.values()];
  for (const r of db.prepare(
    `SELECT kebijakan, sumber, COUNT(DISTINCT token_episode_id) ep,
            COUNT(DISTINCT CASE WHEN status = 'filled' THEN token_episode_id END) terisi,
            COALESCE(SUM(n_ulang), 0) ulang, MAX(eligible_from) ef
       FROM peluang_percobaan GROUP BY kebijakan`,
  ).all() as Array<{ kebijakan: string; sumber: string; ep: number; terisi: number; ulang: number; ef: number | null }>) {
    const o = out.get(r.kebijakan);
    if (!o) continue;
    o.nEpisode = r.ep; o.nEpisodeTerisi = r.terisi; o.nUlang = r.ulang;
    o.sumber = r.sumber; o.eligibleFrom = r.ef;
  }
  return [...out.values()].sort((a, b) => a.kebijakan.localeCompare(b.kebijakan));
}

// ───────────────────────────────── kapasitas rekening vs ukuran posisi ─────────────────────────────────
//
// ARITMATIKA YANG TIDAK BOLEH DISEMBUNYIKAN (Astra, 18 Sep 2026): $38 × 3 slot = $114 sedangkan rekeningnya $40.
// Kapasitas maksimum 3 slot boleh tetap tertulis, tetapi PADA UKURAN $38 kas hanya mendanai SATU posisi
// (sesudah cadangan biaya). Sinyal bersamaan lain menjadi `modal_habis` dan DICATAT sebagai no-fill — bukan
// diam-diam dilewati. Kalau yang diinginkan benar-benar "tiga posisi kecil", itu RANCANGAN BERBEDA dengan
// versi aturannya sendiri; return gabungan tiga rekening tidak pernah boleh dibaca sebagai return pemilik.
//
// Stop 35 % pada $38 = risiko harga $13,30 = 33,25 % REKENING sebelum biaya/gap. Angka akun inilah yang
// ditampilkan `/pm`, bukan hanya "SL −35 %" pada token.

export interface DampakUkuran {
  saldoAwal: number; cadangan: number; ukuranUsd: number; maksSlot: number;
  /** berapa posisi seukuran itu yang benar-benar bisa didanai kas (sesudah cadangan). */
  slotTerdanai: number;
  /** ukuran × maksSlot — dibandingkan dengan kas untuk menunjukkan selisihnya apa adanya. */
  butuhUsd: number;
  slPct: number;
  /** kerugian USD bila SL kena pada satu posisi seukuran itu. */
  slUsd: number;
  /** kerugian itu sebagai persen REKENING, sebelum biaya & gap. */
  slPctRekening: number;
  teks: string;
}

/** Dampak akun dari satu ukuran posisi + satu SL. Murni aritmatika — tidak membaca DB dan tidak mengubah apa pun. */
export function dampakUkuranAkun(ukuranUsd: number, slPct: number, opsi: { saldoAwal?: number; cadangan?: number; maksSlot?: number } = {}): DampakUkuran {
  const c = getConfig().rekeningPaper;
  const saldoAwal = opsi.saldoAwal ?? c.saldoAwalUsd;
  const cadangan = opsi.cadangan ?? c.cadanganUsd;
  const maksSlot = opsi.maksSlot ?? c.maksSlot;
  const belanja = Math.max(0, saldoAwal - cadangan);
  const slotTerdanai = ukuranUsd > 0 ? Math.min(maksSlot, Math.floor(belanja / ukuranUsd)) : 0;
  const slUsd = (ukuranUsd * slPct) / 100;
  return {
    saldoAwal, cadangan, ukuranUsd, maksSlot, slotTerdanai,
    butuhUsd: ukuranUsd * maksSlot, slPct, slUsd,
    slPctRekening: saldoAwal > 0 ? (slUsd / saldoAwal) * 100 : 0,
    teks:
      `ukuran $${ukuranUsd.toFixed(2)} × ${maksSlot} slot = $${(ukuranUsd * maksSlot).toFixed(2)} vs kas belanja ` +
      `$${belanja.toFixed(2)} (rekening $${saldoAwal.toFixed(2)} − cadangan $${cadangan.toFixed(2)}) → ` +
      `hanya ${slotTerdanai} posisi terdanai; sinyal bersamaan lain = no-fill 'modal_habis' yang DICATAT. ` +
      `SL ${slPct} % = −$${slUsd.toFixed(2)} = ${(saldoAwal > 0 ? (slUsd / saldoAwal) * 100 : 0).toFixed(2)} % REKENING sebelum biaya/gap`,
  };
}

const uang = (v: number): string => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
const wib = (ts: number | null): string =>
  ts === null ? "-" : new Date(ts).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Baris `/pm` untuk rekening paper. Tiap kebijakan adalah $40 TERPISAH — sengaja tidak ada baris "total".
 * Aturan berhenti dicetak PERSIS seperti rancangan beku (KAWANAN7 §7 ≥ 30 token unik + pembanding BUY polos;
 * DL 30 token BARU; TS 30 token & 20 episode) — tidak boleh bergeser ke 20 karena sampel terasa lambat.
 */
export function barisPmRekening(): string[] {
  const c = getConfig().rekeningPaper;
  if (!c.aktif) return [];
  const r = ringkasRekening();
  const out: string[] = [
    `\n💼 REKENING PAPER $${c.saldoAwalUsd} PER KEBIJAKAN (cadangan $${c.cadanganUsd}, maks ${c.maksSlot} slot, tanpa top-up) — ` +
    `tiap baris rekening TERPISAH, JANGAN dijumlahkan`,
  ];
  if (!r.length) { out.push("  belum ada kebijakan yang mencatat percobaan."); }
  for (const k of r) {
    const p = k.cabang.pusat, s = k.cabang.stres;
    if (!p) continue;
    out.push(
      `  ${k.kebijakan}: kas $${p.kas.toFixed(2)} · realized ${uang(p.realized)} · unrealized ${uang(p.unrealized)} · fee $${p.fee.toFixed(2)} · ` +
      `MDD ${p.mddPct.toFixed(1)} % · slot ${p.slot}/${p.maksSlot} · ditolak modal ${p.nTolakModal} / slot ${p.nTolakSlot} · ` +
      `${k.nEpisodeTerisi}/${k.nEpisode} token-episode terisi (${k.nUlang} evaluasi ulang) · eligible ${wib(k.eligibleFrom)}`,
    );
    if (s) {
      out.push(`    stres: kas $${s.kas.toFixed(2)} · realized ${uang(s.realized)} · masuk ${s.nMasuk} · ditolak modal ${s.nTolakModal} / slot ${s.nTolakSlot} · unresolved ${s.nUnresolved} (eksposur $${s.eksposurUnresolved.toFixed(2)})`);
    }
  }
  const el = bacaEligible();
  if (el.length) {
    out.push(`  eligible_from per sumber: ${el.map((e) => `${e.sumber} ${wib(e.eligibleFrom)} (lookback ${Math.round(e.lookbackMs / 60e3)} mnt, outage ${e.nOutage}×)`).join(" · ")}`);
  }
  const db = dbRek();
  if (adaTabel(db, "feed_outage")) {
    const o = db.prepare("SELECT sumber, mulai, selesai FROM feed_outage WHERE terdeteksi >= ? ORDER BY mulai DESC LIMIT 5").all(Date.now() - 86400e3) as Array<{ sumber: string; mulai: number; selesai: number | null }>;
    if (o.length) out.push(`  outage 24 j: ${o.map((x) => `${x.sumber} ${wib(x.mulai)}→${x.selesai === null ? "berjalan" : wib(x.selesai)}`).join(" · ")}`);
  }
  // DAMPAK AKUN dari ukuran yang dipakai rancangan Day Phase ($38, SL 35 %) — ditampilkan sebagai persen
  // REKENING, bukan hanya persen token, supaya "SL −35 %" tidak terbaca kecil.
  const dp = dampakUkuranAkun(38, 35);
  out.push(`  DAY PHASE (PY-DAYPHASE-1, discovery saja — belum ada entry): ${dp.teks}`);
  out.push(
    "  ATURAN BERHENTI (BEKU, jangan digeser): KAWANAN7 §7 = ≥ 30 token unik DAN pembanding BUY polos · " +
    "DL = 30 token BARU · TS = 30 token & 20 episode. Kurang dari itu → BELUM TERUKUR, bukan \"strategi gagal\".",
  );
  return out;
}

// ───────────────────────────────── antarmuka varian WP (belum disambung) ─────────────────────────────────
//
// WP (walletProfit/walletKonfirmasi) sedang diubah agen lain (18 Sep 2026). Antarmukanya sudah siap di sini dan
// TIDAK memerlukan perubahan modul ini: panggil `mintaEntryWp()` sebelum membuka posisi, lalu `daftarkanPosisi()`.
// DISAMBUNGKAN SETELAH MERGE — jangan menambahkan impor ke walletProfit.ts sebelum cabang itu masuk.
//
// CATATAN 18 Sep 2026: lengan PEMBANDING `WR` (papan ROI, docs/riset/RANCANGAN-WP-ROI.md) SUDAH tersambung ke
// modul ini lewat `mintaEntry({ varian: "WR", lengan: "ikut", exit: "X1" })` → kebijakan `WR:ikut:X1`. Itu lengan
// BARU, bukan WP: lengan WP yang beku tetap belum tersambung, persis seperti peringatan di atas. Rekening WR
// sengaja MENCATAT tanpa MEMVETO entry — kalau ia memveto sedangkan WP tidak, kedua lengan berhenti sebanding.
export const SUMBER_WP = "wp:wallet_konfirmasi";
export const mintaEntryWp = (q: Omit<PermintaanEntry, "varian" | "sumber"> & { sumber?: string }): IzinEntry =>
  mintaEntry({ ...q, varian: "WP", sumber: q.sumber ?? SUMBER_WP });
