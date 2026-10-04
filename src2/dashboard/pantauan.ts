// DAFTAR PANTAUAN MILIK BOSS (4 Okt 2026) — GET/POST/DELETE /api/v2/pantauan. Tabel `pantauan` (migrasi 169).
// Celah FE peninjau Astra 0725/0240: halaman Pantauan & tombol Pantau di Cek CA dulu sengaja mati karena backend belum ada.
//
// ARTI: token yang boss pilih untuk dipantau (BUKAN posisi/kepemilikan, BUKAN mikro_watch runner otomatis). Tidak membuka posisi,
// tidak mengirim kartu, tidak memanggil jaringan. Data pasar = data TERSIMPAN bot (tokens, token_snapshots terakhir, cache Cek CA kv
// cek_<chain>_<ca>) dengan waktu & sumbernya; tidak ada job yang menyegarkan token pantauan — angka bisa basi, umurnya dikirim.
// Perubahan sejak ditambah dihitung hanya bila ada data BARU sesudah data awal (selain itu null = belum diketahui, bukan 0 %).
// Per item juga: aksi wallet dikenal 7 hari terakhir (grafik.bahanToken — kueri berindeks yang sama) dan kartu keluar/jual 14 hari
// dari kartu_log (idx_kartu_log_ca_pada) yang cocok CA + chain; "terekam sejak" = kartu_log tertua (log baru mulai 3 Okt 2026).
import type Database from "better-sqlite3";
import { kunciCa } from "../pipa/identitas.js";
import { bahanToken, barisToken, cekTersimpan, petaKenal, suplaiDariToken, validasiToken, type Aksi, type PetaKenal } from "./grafik.js";

export const BATAS_PANTAUAN = { maksItem: 100, maksCatatan: 200, aksiPerItem: 3, jendelaAksiMs: 7 * 86_400_000, jendelaKartuMs: 14 * 86_400_000 };

export const SQL_PANTAUAN = {
  satu: "SELECT * FROM pantauan WHERE chain = ? AND ca = ?",
  daftar: "SELECT * FROM pantauan ORDER BY ditambah_pada DESC LIMIT ?",
  hitung: "SELECT COUNT(*) AS n FROM pantauan",
  tambah: `INSERT INTO pantauan (chain, ca, simbol, catatan, sumber, ditambah_pada, harga_awal, mc_awal, liq_awal, awal_pada, awal_sumber)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  hapus: "DELETE FROM pantauan WHERE chain = ? AND ca = ?",
  snapshotTerakhir: "SELECT ts, price_usd, mcap_usd, liquidity_usd FROM token_snapshots WHERE token_id = ? ORDER BY ts DESC LIMIT 1",
  kartuCa: "SELECT pada, jenis, aksi, judul, chain FROM kartu_log WHERE ca = ? AND pada >= ? ORDER BY pada DESC LIMIT 60",
  kartuTertua: "SELECT MIN(pada) AS m FROM kartu_log",
} as const;

export interface BarisPantauan {
  id: number; chain: string; ca: string; simbol: string | null; catatan: string | null; sumber: string; ditambah_pada: number;
  harga_awal: number | null; mc_awal: number | null; liq_awal: number | null; awal_pada: number | null; awal_sumber: string | null;
}
export type SumberPasar = "tokens" | "token_snapshots" | "cek_cache";
export interface DataPasar { harga: number | null; mc: number | null; liq: number | null; pada: number | null; sumber: SumberPasar | null }
export interface ItemPantauan {
  chain: string; ca: string; simbol: string | null; catatan: string | null; sumber: string; ditambahPada: number;
  /** data pasar tersimpan saat ditambah (null = belum diketahui saat itu) */
  awal: DataPasar;
  /** data pasar tersimpan TERBARU (pada = waktu data sumber, bukan waktu permintaan) */
  kini: DataPasar;
  /** % perubahan kini vs awal; null bila salah satu tak diketahui ATAU belum ada data baru sesudah data awal */
  perubahan: { hargaPct: number | null; mcPct: number | null; liqPct: number | null; adaDataBaru: boolean };
  /** ≤ 3 aksi wallet dikenal terbaru (7 hari), terbaru dulu */
  walletTerakhir: Aksi[];
  /** kartu Telegram keluar / jual sebagian / porsi tak jelas untuk CA + chain ini (14 hari) */
  keluar: { n: number; terakhir: { pada: number; jenis: string; aksi: string; judul: string | null } | null };
}

const siapCache = new WeakMap<Database.Database, Map<string, Database.Statement | null>>();
function siap(db: Database.Database, sql: string): Database.Statement | null {
  let m = siapCache.get(db);
  if (!m) { m = new Map(); siapCache.set(db, m); }
  if (m.has(sql)) return m.get(sql) ?? null;
  let s: Database.Statement | null = null;
  try { s = db.prepare(sql); } catch { s = null; }
  m.set(sql, s);
  return s;
}
const positif = (v: unknown): number | null => { if (v === null || v === undefined) return null; const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
const pct = (kini: number | null, awal: number | null): number | null => (kini !== null && awal !== null && awal > 0 ? (kini / awal - 1) * 100 : null);

/** Data pasar tersimpan terbaru untuk chain+CA: kandidat tokens / snapshot terakhir / cache Cek CA → yang waktunya paling baru. */
export function dataPasarTersimpan(db: Database.Database, chain: string, ca: string): DataPasar & { simbol: string | null } {
  const kosong: DataPasar = { harga: null, mc: null, liq: null, pada: null, sumber: null };
  const kandidat: DataPasar[] = [];
  const tok = barisToken(db, chain, ca);
  if (tok) {
    kandidat.push({ harga: positif(tok.price_usd), mc: positif(tok.mcap_usd), liq: positif(tok.liquidity_usd), pada: positif(tok.last_updated_at), sumber: "tokens" });
    const s = siap(db, SQL_PANTAUAN.snapshotTerakhir)?.get(tok.id) as { ts: number; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null } | undefined;
    if (s) {
      const harga = positif(s.price_usd), suplai = suplaiDariToken(tok);
      kandidat.push({ harga, mc: positif(s.mcap_usd) ?? (harga !== null && suplai ? harga * suplai : null), liq: positif(s.liquidity_usd), pada: positif(s.ts), sumber: "token_snapshots" });
    }
  }
  const cek = cekTersimpan(db, chain, ca);
  if (cek) kandidat.push({ harga: cek.harga, mc: cek.mc, liq: cek.liq, pada: cek.pada, sumber: "cek_cache" });
  const terisi = kandidat.filter((k) => k.pada !== null && (k.harga !== null || k.mc !== null || k.liq !== null));
  terisi.sort((a, b) => (b.pada ?? 0) - (a.pada ?? 0));
  return { ...(terisi[0] ?? kosong), simbol: tok?.symbol ?? cek?.simbol ?? null };
}

/** Bersihkan catatan: string ≤ 200 huruf tanpa karakter kendali; null bila kosong. Selain string/absen → galat. */
export function bersihkanCatatan(v: unknown): { ok: true; catatan: string | null } | { ok: false; alasan: string } {
  if (v === undefined || v === null) return { ok: true, catatan: null };
  if (typeof v !== "string") return { ok: false, alasan: "catatan harus teks" };
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length > BATAS_PANTAUAN.maksCatatan) return { ok: false, alasan: `catatan maksimal ${BATAS_PANTAUAN.maksCatatan} huruf` };
  return { ok: true, catatan: t || null };
}

function itemDari(db: Database.Database, r: BarisPantauan, nowMs: number, kenal: PetaKenal | null): ItemPantauan {
  const kini = dataPasarTersimpan(db, r.chain, r.ca);
  const awal: DataPasar = { harga: r.harga_awal, mc: r.mc_awal, liq: r.liq_awal, pada: r.awal_pada, sumber: (r.awal_sumber as SumberPasar | null) ?? null };
  const adaDataBaru = kini.pada !== null && (awal.pada === null || kini.pada > awal.pada);
  const perubahan = adaDataBaru
    ? { hargaPct: pct(kini.harga, awal.harga), mcPct: pct(kini.mc, awal.mc), liqPct: pct(kini.liq, awal.liq), adaDataBaru }
    : { hargaPct: null, mcPct: null, liqPct: null, adaDataBaru };
  let walletTerakhir: Aksi[] = [];
  if (kenal) {
    try {
      const tok = barisToken(db, r.chain, r.ca);
      walletTerakhir = bahanToken(db, r.chain, r.ca, r.ca, nowMs - BATAS_PANTAUAN.jendelaAksiMs, nowMs, kenal, suplaiDariToken(tok)).aksi.slice(-BATAS_PANTAUAN.aksiPerItem).reverse();
    } catch { walletTerakhir = []; }
  }
  let keluar: ItemPantauan["keluar"] = { n: 0, terakhir: null };
  try {
    const rows = (siap(db, SQL_PANTAUAN.kartuCa)?.all(kunciCa(r.chain, r.ca), nowMs - BATAS_PANTAUAN.jendelaKartuMs) ?? []) as Array<{ pada: number; jenis: string; aksi: string; judul: string | null; chain: string | null }>;
    const k = rows.filter((x) => (!x.chain || x.chain === r.chain) && x.jenis !== "cek" && (x.aksi === "keluar" || x.aksi === "jual_sebagian" || x.aksi === "ambigu"));
    const t = k[0];
    keluar = { n: k.length, terakhir: t ? { pada: t.pada, jenis: t.jenis, aksi: t.aksi, judul: t.judul } : null };
  } catch { /* kartu_log belum ada */ }
  const { simbol: simbolKini, ...kiniPasar } = kini;
  return {
    chain: r.chain, ca: r.ca, simbol: r.simbol ?? simbolKini, catatan: r.catatan, sumber: r.sumber, ditambahPada: r.ditambah_pada,
    awal, kini: kiniPasar, perubahan, walletTerakhir, keluar,
  };
}

export interface ResponsPantauan {
  pada: number; ok: true; batas: number; n: number; item: ItemPantauan[];
  /** kartu_log tertua (log kartu mulai merekam 3 Okt 2026) — nol kartu sebelum ini bukan bukti tidak ada sinyal */
  kartuTerekamSejak: number | null;
  rosterGalat: string | null;
}

/** Daftar pantauan (terbaru ditambah dulu, ≤ 100). Opsional satu token (chain+ca sudah divalidasi pemanggil). */
export function daftarPantauan(db: Database.Database, o: { chain?: string; ca?: string; nowMs?: number; kenal?: (chain: string) => PetaKenal } = {}): ResponsPantauan {
  const nowMs = o.nowMs ?? Date.now();
  const rows = o.chain && o.ca
    ? ([siap(db, SQL_PANTAUAN.satu)?.get(o.chain, kunciCa(o.chain, o.ca))].filter(Boolean) as BarisPantauan[])
    : ((siap(db, SQL_PANTAUAN.daftar)?.all(BATAS_PANTAUAN.maksItem) ?? []) as BarisPantauan[]);
  const petaPerChain = new Map<string, PetaKenal | null>();
  const galat: string[] = [];
  const kenalUntuk = (chain: string): PetaKenal | null => {
    if (!petaPerChain.has(chain)) {
      let p: PetaKenal | null = null;
      try { p = o.kenal ? o.kenal(chain) : petaKenal(db, chain, nowMs); } catch (err) { galat.push(`${chain}: ${String(err).slice(0, 80)}`); p = null; }
      if (p?.galat) galat.push(`${chain}: ${p.galat}`);
      petaPerChain.set(chain, p);
    }
    return petaPerChain.get(chain) ?? null;
  };
  const item = rows.map((r) => itemDari(db, r, nowMs, kenalUntuk(r.chain)));
  let kartuTerekamSejak: number | null = null;
  try { kartuTerekamSejak = (siap(db, SQL_PANTAUAN.kartuTertua)?.get() as { m: number | null } | undefined)?.m ?? null; } catch { kartuTerekamSejak = null; }
  return { pada: nowMs, ok: true, batas: BATAS_PANTAUAN.maksItem, n: item.length, item, kartuTerekamSejak, rosterGalat: galat.length ? galat.join("; ") : null };
}

// Daftar penuh di-cache memori 15 dtk (server 1 core; halaman Pantauan memuat ulang tiap 30 dtk; tiap item ±15 kueri berindeks).
// Tambah/hapus mengosongkan cache supaya jawaban sesudahnya langsung benar.
const CACHE_DAFTAR_MS = 15_000;
let cacheDaftar: { db: Database.Database; pada: number; r: ResponsPantauan } | null = null;
/** UJI: kosongkan cache daftar. */
export function _resetCachePantauan(): void { cacheDaftar = null; }
/** GET daftar penuh (rute dashboard) dengan cache 15 dtk; `dariCache` + umur dikirim. */
export function daftarPantauanCache(db: Database.Database, nowMs = Date.now()): ResponsPantauan & { dariCache: boolean } {
  if (cacheDaftar && cacheDaftar.db === db && nowMs >= cacheDaftar.pada && nowMs - cacheDaftar.pada < CACHE_DAFTAR_MS) return { ...cacheDaftar.r, dariCache: true };
  const r = daftarPantauan(db, { nowMs });
  cacheDaftar = { db, pada: nowMs, r };
  return { ...r, dariCache: false };
}

export interface HasilUbah { kode: number; isi: Record<string, unknown> }

/** POST: tambah token (idempoten — sudah ada → 200 sudahAda, data awal & waktu tambah TIDAK direset). */
export function tambahPantauan(db: Database.Database, masukan: unknown, o: { nowMs?: number; kenal?: (chain: string) => PetaKenal; sumber?: string } = {}): HasilUbah {
  const nowMs = o.nowMs ?? Date.now();
  if (!masukan || typeof masukan !== "object" || Array.isArray(masukan)) return { kode: 400, isi: { pada: nowMs, ok: false, alasan: "badan permintaan harus objek JSON {chain, ca, catatan?}" } };
  const m = masukan as { chain?: unknown; ca?: unknown; catatan?: unknown };
  const v = validasiToken(m.chain, m.ca);
  if (!v.ok) return { kode: 400, isi: { pada: nowMs, ok: false, alasan: v.alasan } };
  const c = bersihkanCatatan(m.catatan);
  if (!c.ok) return { kode: 400, isi: { pada: nowMs, ok: false, alasan: c.alasan } };
  const ada = siap(db, SQL_PANTAUAN.satu)?.get(v.chain, v.ca) as BarisPantauan | undefined;
  const satu = (): ItemPantauan | null => daftarPantauan(db, { chain: v.chain, ca: v.ca, nowMs, kenal: o.kenal }).item[0] ?? null;
  if (ada) return { kode: 200, isi: { pada: nowMs, ok: true, sudahAda: true, item: satu() } };
  const n = (siap(db, SQL_PANTAUAN.hitung)?.get() as { n: number } | undefined)?.n ?? 0;
  if (n >= BATAS_PANTAUAN.maksItem) return { kode: 409, isi: { pada: nowMs, ok: false, alasan: `daftar pantauan penuh (${BATAS_PANTAUAN.maksItem} token) — hapus yang tidak dipakai dulu` } };
  const p = dataPasarTersimpan(db, v.chain, v.ca);
  const st = siap(db, SQL_PANTAUAN.tambah);
  if (!st) return { kode: 500, isi: { pada: nowMs, ok: false, alasan: "tabel pantauan belum ada (migrasi 169)" } };
  st.run(v.chain, v.ca, p.simbol, c.catatan, o.sumber ?? "dashboard", nowMs, p.harga, p.mc, p.liq, p.pada, p.sumber);
  cacheDaftar = null;
  return { kode: 201, isi: { pada: nowMs, ok: true, sudahAda: false, item: satu() } };
}

/** DELETE: hapus satu token dari daftar (404 bila tidak ada). */
export function hapusPantauan(db: Database.Database, chain: unknown, ca: unknown, nowMs = Date.now()): HasilUbah {
  const v = validasiToken(chain, ca);
  if (!v.ok) return { kode: 400, isi: { pada: nowMs, ok: false, alasan: v.alasan } };
  const st = siap(db, SQL_PANTAUAN.hapus);
  if (!st) return { kode: 500, isi: { pada: nowMs, ok: false, alasan: "tabel pantauan belum ada (migrasi 169)" } };
  const r = st.run(v.chain, v.ca);
  cacheDaftar = null;
  if (r.changes === 0) return { kode: 404, isi: { pada: nowMs, ok: false, alasan: "token ini tidak ada di daftar pantauan" } };
  return { kode: 200, isi: { pada: nowMs, ok: true, dihapus: { chain: v.chain, ca: v.ca } } };
}
