// GRAFIK HARGA/MC + AKSI WALLET untuk satu token (4 Okt 2026) — GET /api/v2/grafik?chain=&ca=&rentang=1h|6h|24h|7d.
// Celah FE peninjau Astra (0725/0240): Cek CA punya kotak "Grafik belum tersedia"; kontrak data ditetapkan di depan supaya UI tidak menebak.
//
// SUMBER HARGA (DB saja, berurutan; kelompok berikut hanya dipakai bila titik < 3):
//   A. pengamatan bot   token_snapshots (idx_snapshots_token_ts) + mikro_token (idx_mikro_token_ts) + cache Cek CA (kv cek_<chain>_<ca>, PK)
//   B. harga transaksi  dt_tape / rh_tape / bsc_tape / kol_fomo_events (harga & MC yang dilaporkan tape — dibaca SEKALI, sama dengan aksi)
//   C. arsip candle     harga_backfill (idx_harga_backfill_ca) — candle GeckoTerminal yang sudah tersimpan
//   D. cadangan luar    GeckoTerminal OHLCV pool tokens.pair_address — HANYA bila A–C < 3 titik, ≤ 1 permintaan per panggilan,
//                       cache memori 90 dtk (gagal juga di-cache), Robinhood tidak ada di Gecko.
// MC titik tanpa MC dari sumbernya = harga × suplai (suplai = mcap_usd / price_usd baris tokens); suplai tak diketahui → mc null.
// Nilai tak diketahui = null, TIDAK PERNAH 0.
//
// AKSI WALLET = beli/jual wallet yang DIKENAL bot di token ini dalam jendela: roster wallet bagus (walletBagus.daftarWalletBagus: pilihan
// boss / kv dompet_pilihan, roster Fomo, fomo_wallet dipercaya) dicocokkan per alamat (kunciCa) atau handle, handle top tier
// (topTier.daftarTopTier: trader inti, conviction.kolBagus, pilihan pemilik, rapor bagus), dan dompet_beli_alpha (beli INSIDER/ALPHA
// yang direkam bot — selalu ikut). Sumber per token, semua BERINDEKS (diperiksa EXPLAIN QUERY PLAN di uji-grafik-pantauan.ts):
//   fomo_wallet_tx (struk on-chain) · dt_tape · rh_tape · bsc_tape · wb_tape · kol_fomo_events · dompet_beli_alpha → waktu TRANSAKSI
//   kol_alert (copyfomo)  → waktu ALERT (bukan waktu transaksi; dilabeli)      buku_call feed lain → waktu PESAN (dilabeli)
// Lookup EVM memakai indeks lower(...) yang memang ada (migrasi 048/096) atau kolom yang disimpan huruf kecil; Solana dicocokkan persis
// (alamat base58 peka huruf). TIDAK ADA lower(kolom) tanpa indeks — itu memblokir event loop (pelajaran migrasi 048).
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { kunciCa } from "../pipa/identitas.js";
import { daftarWalletBagus } from "../belajar/walletBagus.js";
import { daftarTopTier } from "../belajar/topTier.js";
import { getJson } from "../util/http.js";
import type { Chain } from "../collectors/types.js";

// ---------------------------------------------------------------------------------------------------------------------
// Validasi masukan
// ---------------------------------------------------------------------------------------------------------------------
/** Chain yang punya token di DB bot (sama dengan cekToken.CHAIN_SAH). "auto" TIDAK diterima di sini: grafik & pantauan butuh chain pasti. */
export const CHAIN_TOKEN: readonly Chain[] = ["solana", "bsc", "robinhood", "base", "arc"];
const RE_SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RE_EVM = /^0x[0-9a-fA-F]{40}$/;

export type HasilValidasi = { ok: true; chain: Chain; ca: string; caMentah: string } | { ok: false; alasan: string };
/** chain wajib dari daftar; CA wajib sesuai format chain (Solana base58 32–44, EVM 0x + 40 heksa). ca = kunciCa (EVM huruf kecil). */
export function validasiToken(chainMentah: unknown, caMentah: unknown): HasilValidasi {
  if (typeof chainMentah !== "string" || !chainMentah) return { ok: false, alasan: `chain wajib diisi (${CHAIN_TOKEN.join("|")})` };
  if (!(CHAIN_TOKEN as readonly string[]).includes(chainMentah)) return { ok: false, alasan: `chain tidak dikenal: ${chainMentah.slice(0, 20)} (${CHAIN_TOKEN.join("|")})` };
  if (typeof caMentah !== "string" || !caMentah.trim()) return { ok: false, alasan: "alamat kontrak (ca) wajib diisi" };
  const ca = caMentah.trim();
  const chain = chainMentah as Chain;
  if (chain === "solana" ? !RE_SOLANA.test(ca) : !RE_EVM.test(ca)) {
    return { ok: false, alasan: chain === "solana" ? "alamat Solana tidak valid (base58, 32–44 huruf)" : `alamat ${chain} tidak valid (0x + 40 heksa)` };
  }
  return { ok: true, chain, ca: kunciCa(chain, ca), caMentah: ca };
}

export const RENTANG = { "1h": 3_600_000, "6h": 6 * 3_600_000, "24h": 24 * 3_600_000, "7d": 7 * 24 * 3_600_000 } as const;
export type Rentang = keyof typeof RENTANG;
export const rentangSah = (r: unknown): r is Rentang => typeof r === "string" && Object.prototype.hasOwnProperty.call(RENTANG, r);

export const BATAS_GRAFIK = {
  maksTitik: 240,        // titik dikirim ke browser (diringkas per ember waktu: titik TERAKHIR per ember)
  maksBarisSumber: 12_000, // baris mentah per sumber harga (7 hari mikro per menit = 10.080); terbaru dulu bila terpotong + catatan
  maksBarisAksi: 500,    // baris mentah per sumber aksi
  maksAksi: 200,         // aksi dikirim (terbaru)
  minTitik: 3,           // < ini → kelompok sumber berikutnya / cadangan Gecko
  cacheKenalMs: 5 * 60_000,
  cacheGeckoMs: 90_000,
};

// ---------------------------------------------------------------------------------------------------------------------
// Bentuk respons (kontrak data — index.html membaca bidang ini apa adanya)
// ---------------------------------------------------------------------------------------------------------------------
export type SumberTitik = "token_snapshots" | "mikro_token" | "cek_cache" | "dt_tape" | "rh_tape" | "bsc_tape" | "kol_fomo_events" | "harga_backfill" | "geckoterminal";
export interface Titik { t: number; harga: number | null; mc: number | null; sumber: SumberTitik }
export type SumberAksi = "fomo_wallet_tx" | "dt_tape" | "rh_tape" | "bsc_tape" | "wb_tape" | "kol_fomo_events" | "dompet_beli_alpha" | "kol_alert" | "buku_call";
export interface Aksi {
  t: number; wallet: string | null; nama: string; jenis: "beli" | "jual"; usd: number | null; sumber: SumberAksi;
  /** jenis waktu: transaksi on-chain/tape, waktu ALERT copyfomo, atau waktu PESAN feed — alert/pesan BUKAN waktu transaksi */
  waktu: "transaksi" | "alert" | "pesan";
  /** MC saat aksi menurut sumbernya (null = tidak dilaporkan) */
  mc: number | null;
  /** wallet bagus menurut roster (vonis NILAI-POSISI-1 / pilihan boss); null = dikenal lewat top tier / dompet-sinyal, belum ada vonis roster */
  bagus: boolean | null;
}
export interface CakupanGrafik {
  jendela: { dari: number; sampai: number };
  /** titik pertama & terakhir yang dikirim (null = tidak ada titik) */
  dari: number | null; sampai: number | null; nTitik: number; nTitikMentah: number;
  sumber: SumberTitik[]; sumberAksi: SumberAksi[]; nAksi: number; aksiDipotong: number;
  tokenDiDb: boolean; suplai: number | null; mcDihitung: boolean;
  cadangan: null | { sumber: "geckoterminal"; dicoba: boolean; ok: boolean; dariCache: boolean; galat: string | null };
  /** roster tak terbaca → aksi hanya dari dompet_beli_alpha; teks galat untuk UI */
  rosterGalat: string | null;
  catatan: string[];
}
export interface ResponsGrafik {
  pada: number; ok: true; chain: Chain; ca: string; rentang: Rentang; simbol: string | null;
  titik: Titik[]; aksi: Aksi[]; cakupan: CakupanGrafik;
}

// ---------------------------------------------------------------------------------------------------------------------
// SQL — diekspor supaya uji bisa memeriksa EXPLAIN QUERY PLAN tiap kueri (wajib memakai indeks)
// ---------------------------------------------------------------------------------------------------------------------
export const SQL_GRAFIK = {
  token: "SELECT id, symbol, price_usd, mcap_usd, liquidity_usd, last_updated_at, pair_address FROM tokens WHERE chain = ? AND address = ?",
  snapshot: "SELECT ts, price_usd, mcap_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? ORDER BY ts DESC LIMIT ?",
  mikro: "SELECT ts, harga FROM mikro_token WHERE token_id = ? AND ts >= ? AND ts <= ? ORDER BY ts DESC LIMIT ?",
  backfill: "SELECT ts, harga FROM harga_backfill WHERE chain = ? AND ca = ? AND ts >= ? AND ts <= ? ORDER BY ts DESC LIMIT ?",
  kv: "SELECT value FROM kv WHERE key = ?",
  // aksi + harga tape
  fwtEvm: "SELECT ts, wallet, handle, usd FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = ? AND ts >= ? AND ts <= ? AND verifikasi = 'beli' ORDER BY ts DESC LIMIT ?",
  fwtSol: "SELECT ts, wallet, handle, usd FROM fomo_wallet_tx WHERE chain = ? AND token_address = ? AND ts >= ? AND ts <= ? AND verifikasi = 'beli' ORDER BY ts DESC LIMIT ?",
  dtTape: "SELECT ts, wallet_chain AS wallet, handle, side, usd, price, mcap FROM dt_tape WHERE token = ? AND ts >= ? AND ts <= ? AND chain = ? AND kind = 'swap' ORDER BY ts DESC LIMIT ?",
  rhTape: "SELECT ts_ms AS ts, wallet, handle, side, usd, price, mcap FROM rh_tape WHERE lower(token) = ? AND ts_ms >= ? AND ts_ms <= ? AND COALESCE(is_stock, 0) = 0 ORDER BY ts_ms DESC LIMIT ?",
  bscTape: "SELECT ts_ms AS ts, wallet, handle, side, usd, price, mcap FROM bsc_tape WHERE token = ? AND ts_ms >= ? AND ts_ms <= ? ORDER BY ts_ms DESC LIMIT ?",
  wbEvm: "SELECT ts_ms AS ts, wallet, handle, side, usd FROM wb_tape WHERE lower(token_address) = ? AND ts_ms >= ? AND ts_ms <= ? AND chain = ? ORDER BY ts_ms DESC LIMIT ?",
  // INDEXED BY: tanpa statistik, perencana memilih idx_wb_tape_chain_ts (seluruh tape chain di jendela) — dipaksa ke indeks per token
  wbSol: "SELECT ts_ms AS ts, wallet, handle, side, usd FROM wb_tape INDEXED BY idx_wb_tape_token WHERE chain = ? AND token_address = ? AND ts_ms >= ? AND ts_ms <= ? ORDER BY ts_ms DESC LIMIT ?",
  kfe: "SELECT occurred_at AS ts, handle, type, usd_value AS usd, price_usd AS price, mcap_usd AS mcap FROM kol_fomo_events WHERE chain = ? AND token_address IN (?, ?) AND occurred_at >= ? AND occurred_at <= ? ORDER BY occurred_at DESC LIMIT ?",
  dba: "SELECT ts, wallet, usd, kelas FROM dompet_beli_alpha WHERE chain = ? AND ca = ? AND ts >= ? AND ts <= ? ORDER BY ts DESC LIMIT ?",
  alertEvm: "SELECT pada AS ts, handle, arah, size_usd AS usd, mcap_usd AS mcap, chain FROM kol_alert WHERE lower(ca) = ? AND pada >= ? AND pada <= ? ORDER BY pada DESC LIMIT ?",
  alertSol: "SELECT pada AS ts, handle, arah, size_usd AS usd, mcap_usd AS mcap, chain FROM kol_alert WHERE ca = ? AND pada >= ? AND pada <= ? ORDER BY pada DESC LIMIT ?",
  bukuCall: "SELECT pada AS ts, caller, aksi, sumber, chain FROM buku_call WHERE ca = ? AND pada >= ? AND pada <= ? AND aksi IN ('buy', 'sell') ORDER BY pada DESC LIMIT ?",
} as const;

// Statement disiapkan sekali per (db, sql); tabel opsional yang belum ada → null (sumber dilewati, bukan galat)
const cacheStmt = new WeakMap<Database.Database, Map<string, Database.Statement | null>>();
function siap(db: Database.Database, sql: string): Database.Statement | null {
  let m = cacheStmt.get(db);
  if (!m) { m = new Map(); cacheStmt.set(db, m); }
  if (m.has(sql)) return m.get(sql) ?? null;
  let s: Database.Statement | null = null;
  try { s = db.prepare(sql); } catch { s = null; }
  m.set(sql, s);
  return s;
}
const semua = <T>(db: Database.Database, sql: string, ...arg: unknown[]): T[] => {
  const s = siap(db, sql);
  if (!s) return [];
  try { return s.all(...arg) as T[]; } catch { return []; }
};
const angka = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const positif = (v: unknown): number | null => { const x = angka(v); return x !== null && x > 0 ? x : null; };
const bersihHandle = (h: string | null | undefined): string => String(h ?? "").trim().replace(/^@/, "");
const pendek = (w: string): string => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

// ---------------------------------------------------------------------------------------------------------------------
// Data token & pasar tersimpan
// ---------------------------------------------------------------------------------------------------------------------
export interface BarisTokenGrafik { id: number; symbol: string | null; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null; last_updated_at: number | null; pair_address: string | null }
/** Baris tokens (UNIQUE(chain, address) — tokens menyimpan EVM huruf kecil, Solana apa adanya = kunciCa). */
export function barisToken(db: Database.Database, chain: string, ca: string): BarisTokenGrafik | null {
  return (siap(db, SQL_GRAFIK.token)?.get(chain, kunciCa(chain, ca)) as BarisTokenGrafik | undefined) ?? null;
}
/** suplai = MC / harga dari baris tokens (keduanya diperbarui bersama); null bila salah satu tak diketahui. */
export function suplaiDariToken(t: BarisTokenGrafik | null): number | null {
  const mc = positif(t?.mcap_usd), h = positif(t?.price_usd);
  return mc !== null && h !== null ? mc / h : null;
}

interface CekKv { pada?: unknown; cek?: { chain?: unknown; ca?: unknown; simbol?: unknown; pasar?: { harga?: unknown; mc?: unknown; liq?: unknown } } }
/** Objek Cek CA tersimpan (kv cek_<chain>_<ca> dan cek_auto_<ca huruf kecil>) yang benar-benar untuk chain+CA ini. */
export function cekTersimpan(db: Database.Database, chain: string, ca: string): { pada: number; simbol: string | null; harga: number | null; mc: number | null; liq: number | null } | null {
  const kunci = kunciCa(chain, ca);
  const kandidat = [`cek_${chain}_${chain === "solana" ? ca : ca.toLowerCase()}`, `cek_auto_${ca.toLowerCase()}`];
  let terbaik: { pada: number; simbol: string | null; harga: number | null; mc: number | null; liq: number | null } | null = null;
  for (const key of kandidat) {
    const r = siap(db, SQL_GRAFIK.kv)?.get(key) as { value: string } | undefined;
    if (!r) continue;
    let j: CekKv | null = null;
    try { j = JSON.parse(r.value) as CekKv; } catch { j = null; }
    const c = j?.cek;
    const pada = angka(j?.pada);
    if (!c || pada === null || c.chain !== chain || typeof c.ca !== "string" || kunciCa(chain, c.ca) !== kunci) continue;
    const isi = { pada, simbol: typeof c.simbol === "string" ? c.simbol : null, harga: positif(c.pasar?.harga), mc: positif(c.pasar?.mc), liq: positif(c.pasar?.liq) };
    if (!terbaik || isi.pada > terbaik.pada) terbaik = isi;
  }
  return terbaik;
}

// ---------------------------------------------------------------------------------------------------------------------
// Wallet yang dikenal bot (roster + top tier), cache memori 5 mnt per (db, chain)
// ---------------------------------------------------------------------------------------------------------------------
export interface WalletKenal { nama: string; bagus: boolean | null }
export interface PetaKenal { wallet: Map<string, WalletKenal>; handle: Map<string, WalletKenal>; pada: number; galat: string | null }
let cacheKenal = new WeakMap<Database.Database, Map<string, PetaKenal>>();
/** UJI: kosongkan cache roster & cadangan Gecko. */
export function _resetCacheGrafik(): void { cacheKenal = new WeakMap(); cacheGecko.clear(); dalamProses.clear(); }

export function petaKenal(db: Database.Database, chain: string, nowMs = Date.now()): PetaKenal {
  let m = cacheKenal.get(db);
  if (!m) { m = new Map(); cacheKenal.set(db, m); }
  const ada = m.get(chain);
  if (ada && nowMs - ada.pada < BATAS_GRAFIK.cacheKenalMs && nowMs >= ada.pada) return ada;
  const peta: PetaKenal = { wallet: new Map(), handle: new Map(), pada: nowMs, galat: null };
  try {
    for (const a of daftarWalletBagus(chain, db).values()) {
      const isi = { nama: a.nama, bagus: a.bagus };
      peta.wallet.set(kunciCa(chain, a.wallet), isi);
      for (const h of a.handles) { const k = bersihHandle(h).toLowerCase(); if (k && !peta.handle.has(k)) peta.handle.set(k, isi); }
    }
  } catch (err) { peta.galat = `roster wallet tak terbaca: ${String(err).replace(/^Error:\s*/, "").slice(0, 120)}`; }
  try {
    for (const h of daftarTopTier().keys()) { const k = bersihHandle(h).toLowerCase(); if (k && !peta.handle.has(k)) peta.handle.set(k, { nama: bersihHandle(h), bagus: null }); }
  } catch (err) { peta.galat = (peta.galat ? peta.galat + "; " : "") + `top tier tak terbaca: ${String(err).replace(/^Error:\s*/, "").slice(0, 80)}`; }
  m.set(chain, peta);
  return peta;
}

// ---------------------------------------------------------------------------------------------------------------------
// Aksi wallet di token (dipakai grafik & pantauan)
// ---------------------------------------------------------------------------------------------------------------------
interface BarisTape { ts: number; wallet: string | null; handle: string | null; side: string | null; usd: number | null; price?: number | null; mcap?: number | null }
export interface BahanToken { titikTape: Titik[]; /** titik tape yang MC-nya = harga × suplai (sumber tidak melaporkan MC) */ tapeMcDihitung: Set<Titik>; aksi: Aksi[]; sumberAksi: SumberAksi[] }
const PRIORITAS: SumberAksi[] = ["fomo_wallet_tx", "dt_tape", "rh_tape", "bsc_tape", "wb_tape", "kol_fomo_events", "dompet_beli_alpha", "kol_alert", "buku_call"];
const jenisDari = (s: string | null | undefined): "beli" | "jual" | null => {
  const x = String(s ?? "").toLowerCase();
  return x === "buy" || x === "beli" ? "beli" : x === "sell" || x === "jual" ? "jual" : null;
};

/**
 * Baca semua sumber aksi (dan harga tape) untuk satu token di [dari, sampai]. `caMentah` = ejaan masukan (kol_fomo_events menyimpan alamat
 * apa adanya dari API; dicocokkan dengan ejaan masukan DAN kunciCa). Aksi digabung lintas sumber (identitas sama + jenis sama + selisih
 * ≤ 2 mnt antar-transaksi / ≤ 10 mnt bila salah satunya waktu alert/pesan): sumber berwaktu transaksi diutamakan; bidang kosong diisi.
 */
export function bahanToken(db: Database.Database, chain: string, ca: string, caMentah: string, dari: number, sampai: number, kenal: PetaKenal, suplai: number | null): BahanToken {
  const evm = RE_EVM.test(ca);
  const kunci = kunciCa(chain, ca);
  const lower = ca.toLowerCase();
  const N = BATAS_GRAFIK.maksBarisAksi;
  const mentah: Aksi[] = [];
  const titikTape: Titik[] = [];
  const tapeMcDihitung = new Set<Titik>();
  const sumberAda = new Set<SumberAksi>();
  const kenali = (wallet: string | null | undefined, handle: string | null | undefined): WalletKenal | null => {
    if (wallet) { const k = kenal.wallet.get(kunciCa(chain, wallet)); if (k) return k; }
    const h = bersihHandle(handle);
    if (h && !/^KANDIDAT:/i.test(h)) { const k = kenal.handle.get(h.toLowerCase()); if (k) return k; }
    return null;
  };
  const tambah = (sumber: SumberAksi, waktu: Aksi["waktu"], ts: unknown, wallet: string | null, handle: string | null, jenis: "beli" | "jual" | null, usd: unknown, mc: unknown, wajib?: WalletKenal): void => {
    const t = angka(ts);
    if (t === null || !jenis) return;
    const k = wajib ?? kenali(wallet, handle);
    if (!k) return;
    sumberAda.add(sumber);
    mentah.push({ t, wallet: wallet ? wallet.trim() : null, nama: k.nama, jenis, usd: positif(usd), sumber, waktu, mc: positif(mc), bagus: k.bagus });
  };
  const titikDariTape = (sumber: SumberTitik, r: BarisTape): void => {
    const t = angka(r.ts);
    if (t === null) return;
    const mcLapor = positif(r.mcap), hargaLapor = positif(r.price);
    const harga = hargaLapor ?? (mcLapor !== null && suplai ? mcLapor / suplai : null);
    const mc = mcLapor ?? (hargaLapor !== null && suplai ? hargaLapor * suplai : null);
    if (harga === null && mc === null) return;
    const p: Titik = { t, harga, mc, sumber };
    if (mcLapor === null && mc !== null) tapeMcDihitung.add(p);
    titikTape.push(p);
  };

  // 1) struk beli on-chain fomo_wallet_tx (idx_fwt_chain_lower_token / idx_fomo_wallet_tx_tok)
  for (const r of evm ? semua<BarisTape>(db, SQL_GRAFIK.fwtEvm, chain, lower, dari, sampai, N) : semua<BarisTape>(db, SQL_GRAFIK.fwtSol, chain, ca, dari, sampai, N)) {
    tambah("fomo_wallet_tx", "transaksi", r.ts, r.wallet, r.handle, "beli", r.usd, null);
  }
  // 2) degentape (idx_dt_tape_token_ts; token = kunciCa)
  for (const r of semua<BarisTape>(db, SQL_GRAFIK.dtTape, kunci, dari, sampai, chain, N)) {
    tambah("dt_tape", "transaksi", r.ts, r.wallet, r.handle, jenisDari(r.side), r.usd, r.mcap);
    titikDariTape("dt_tape", r);
  }
  // 3) rhtrenches (Robinhood; idx_rht_lower_token_ts)
  if (chain === "robinhood") {
    for (const r of semua<BarisTape>(db, SQL_GRAFIK.rhTape, lower, dari, sampai, N)) {
      tambah("rh_tape", "transaksi", r.ts, r.wallet, r.handle, jenisDari(r.side), r.usd, r.mcap);
      titikDariTape("rh_tape", r);
    }
  }
  // 4) bsctrenches (BSC; token disimpan huruf kecil; idx_bsc_tape_token_ts)
  if (chain === "bsc") {
    for (const r of semua<BarisTape>(db, SQL_GRAFIK.bscTape, lower, dari, sampai, N)) {
      tambah("bsc_tape", "transaksi", r.ts, r.wallet, r.handle, jenisDari(r.side), r.usd, r.mcap);
      titikDariTape("bsc_tape", r);
    }
  }
  // 5) whobought (idx_wb_tape_lower_token_address / idx_wb_tape_token) — tanpa harga
  for (const r of evm ? semua<BarisTape>(db, SQL_GRAFIK.wbEvm, lower, dari, sampai, chain, N) : semua<BarisTape>(db, SQL_GRAFIK.wbSol, chain, ca, dari, sampai, N)) {
    tambah("wb_tape", "transaksi", r.ts, r.wallet, r.handle, jenisDari(r.side), r.usd, null);
  }
  // 6) tape Fomo KOL (idx_kfe_token; alamat apa adanya dari API → dua ejaan)
  for (const r of semua<BarisTape & { type: string }>(db, SQL_GRAFIK.kfe, chain, caMentah, kunci, dari, sampai, N)) {
    tambah("kol_fomo_events", "transaksi", r.ts, null, r.handle, jenisDari(r.type), r.usd, r.mcap);
    titikDariTape("kol_fomo_events", r);
  }
  // 7) dompet_beli_alpha — beli INSIDER/ALPHA yang direkam bot: SELALU ikut (PK chain, ca, wallet)
  for (const r of semua<{ ts: number; wallet: string; usd: number | null; kelas: string | null }>(db, SQL_GRAFIK.dba, chain, kunci, dari, sampai, N)) {
    const k = kenali(r.wallet, null) ?? { nama: `${r.kelas ? `${r.kelas} ` : ""}${pendek(r.wallet)}`, bagus: null };
    tambah("dompet_beli_alpha", "transaksi", r.ts, r.wallet, null, "beli", r.usd, null, k);
  }
  // 8) alert copyfomo — waktu ALERT (idx_kol_alert_lower_ca / idx_kol_alert_ca); chain kosong di baris lama dianggap cocok
  for (const r of evm ? semua<BarisTape & { arah: string; chain: string | null }>(db, SQL_GRAFIK.alertEvm, lower, dari, sampai, N) : semua<BarisTape & { arah: string; chain: string | null }>(db, SQL_GRAFIK.alertSol, ca, dari, sampai, N)) {
    if (r.chain && r.chain !== chain) continue;
    tambah("kol_alert", "alert", r.ts, null, r.handle, jenisDari(r.arah), r.usd, r.mcap);
  }
  // 9) buku_call feed lain (fomoleaderboardfeed dsb.) — waktu PESAN (idx_buku_call_ca); copyfomo & degentape sudah dibaca langsung di atas
  for (const r of semua<{ ts: number; caller: string; aksi: string; sumber: string; chain: string | null }>(db, SQL_GRAFIK.bukuCall, kunci, dari, sampai, N)) {
    if ((r.chain && r.chain !== chain) || r.sumber === "copyfomo" || r.sumber === "degentape") continue;
    tambah("buku_call", "pesan", r.ts, null, r.caller, jenisDari(r.aksi), null, null);
  }

  // gabung lintas sumber
  mentah.sort((a, b) => PRIORITAS.indexOf(a.sumber) - PRIORITAS.indexOf(b.sumber) || b.t - a.t);
  const gabung: Aksi[] = [];
  for (const a of mentah) {
    const nm = a.nama.toLowerCase();
    const sama = gabung.find((x) => x.sumber !== a.sumber && x.jenis === a.jenis && x.nama.toLowerCase() === nm
      && Math.abs(x.t - a.t) <= (x.waktu === "transaksi" && a.waktu === "transaksi" ? 2 * 60_000 : 10 * 60_000));
    if (!sama) { gabung.push({ ...a }); continue; }
    sama.usd ??= a.usd; sama.mc ??= a.mc; sama.wallet ??= a.wallet;
    if (sama.bagus === null) sama.bagus = a.bagus;
  }
  gabung.sort((a, b) => a.t - b.t);
  return { titikTape, tapeMcDihitung, aksi: gabung, sumberAksi: PRIORITAS.filter((s) => sumberAda.has(s)) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Titik harga dari DB
// ---------------------------------------------------------------------------------------------------------------------
/** Ringkas ke ≤ maks titik: satu titik (TERAKHIR) per ember waktu sama lebar di jendela. Masukan urut naik. */
export function ringkasTitik(titik: Titik[], dari: number, sampai: number, maks = BATAS_GRAFIK.maksTitik): Titik[] {
  if (titik.length <= maks) return titik;
  const lebar = Math.max(1, (sampai - dari) / maks);
  const per = new Map<number, Titik>();
  for (const p of titik) per.set(Math.min(maks - 1, Math.max(0, Math.floor((p.t - dari) / lebar))), p); // urut naik → yang terakhir menang
  return [...per.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

function urutUnik(titik: Titik[]): Titik[] {
  const peta = new Map<number, Titik>();
  for (const p of titik) { const ada = peta.get(p.t); if (!ada || (ada.mc === null && p.mc !== null)) peta.set(p.t, p); }
  return [...peta.values()].sort((a, b) => a.t - b.t);
}

export interface HasilGrafikDb {
  respons: ResponsGrafik;
  /** pool untuk cadangan Gecko (tokens.pair_address) — null bila tak diketahui */
  pool: string | null;
}

/** Susun grafik dari DB SAJA (tanpa jaringan). Cadangan Gecko dipasang oleh grafikToken() bila titik < 3. */
export function susunGrafikDb(db: Database.Database, q: { chain: Chain; ca: string; caMentah?: string; rentang: Rentang }, nowMs = Date.now(), kenalOpsi?: PetaKenal): HasilGrafikDb {
  const { chain, rentang } = q;
  const ca = kunciCa(chain, q.ca);
  const sampai = nowMs, dari = nowMs - RENTANG[rentang];
  const N = BATAS_GRAFIK.maksBarisSumber;
  const tok = barisToken(db, chain, ca);
  const suplai = suplaiDariToken(tok);
  const catatan: string[] = [];
  const dihitung = new Set<Titik>(); // titik yang MC-nya = harga × suplai (bukan MC sumber)
  const mcDari = (harga: number | null): number | null => (harga !== null && suplai ? harga * suplai : null);
  const titikDb = (t: number, harga: number | null, mcSumber: number | null, sumber: SumberTitik): Titik => {
    const p: Titik = { t, harga, mc: mcSumber ?? mcDari(harga), sumber };
    if (mcSumber === null && p.mc !== null) dihitung.add(p);
    return p;
  };

  // A. pengamatan bot
  const a: Titik[] = [];
  if (tok) {
    const snap = semua<{ ts: number; price_usd: number | null; mcap_usd: number | null }>(db, SQL_GRAFIK.snapshot, tok.id, dari, sampai, N);
    for (const r of snap) {
      const harga = positif(r.price_usd), mc = positif(r.mcap_usd);
      if (harga !== null || mc !== null) a.push(titikDb(r.ts, harga, mc, "token_snapshots"));
    }
    const mikro = semua<{ ts: number; harga: number | null }>(db, SQL_GRAFIK.mikro, tok.id, dari, sampai, N);
    for (const r of mikro) {
      const harga = positif(r.harga);
      if (harga !== null) a.push(titikDb(r.ts, harga, null, "mikro_token"));
    }
    for (const [nama, n] of [["token_snapshots", snap.length], ["mikro_token", mikro.length]] as const) {
      if (n >= N) catatan.push(`${nama} terpotong ke ${N} baris terbaru — bagian awal jendela bisa tanpa titik dari sumber ini`);
    }
  }
  const cek = cekTersimpan(db, chain, ca);
  if (cek && cek.pada >= dari && cek.pada <= sampai && (cek.harga !== null || cek.mc !== null)) a.push(titikDb(cek.pada, cek.harga, cek.mc, "cek_cache"));

  // aksi (sekaligus harga tape)
  const kenal = kenalOpsi ?? petaKenal(db, chain, nowMs);
  const bahan = bahanToken(db, chain, ca, q.caMentah ?? ca, dari, sampai, kenal, suplai);

  let titik = urutUnik(a);
  if (titik.length < BATAS_GRAFIK.minTitik && bahan.titikTape.length) {
    titik = urutUnik([...titik, ...bahan.titikTape]);
    for (const p of bahan.tapeMcDihitung) dihitung.add(p);
    catatan.push("pengamatan bot di jendela ini < 3 titik — ditambah harga transaksi dari tape (harga & MC menurut sumber tape)");
  }
  if (titik.length < BATAS_GRAFIK.minTitik) {
    const bf = semua<{ ts: number; harga: number | null }>(db, SQL_GRAFIK.backfill, chain, ca, dari, sampai, N)
      .map((r): Titik | null => { const harga = positif(r.harga); return harga === null ? null : titikDb(r.ts, harga, null, "harga_backfill"); })
      .filter((x): x is Titik => x !== null);
    if (bf.length) { titik = urutUnik([...titik, ...bf]); catatan.push("ditambah arsip candle harga_backfill (awal candle, harga close)"); }
  }
  const nMentah = titik.length;
  titik = ringkasTitik(titik, dari, sampai);
  const mcDihitung = titik.some((p) => dihitung.has(p));
  if (!tok) catatan.push("token belum ada di DB bot — snapshot & mikro tidak ada; MC titik tanpa MC sumber tidak bisa dihitung");
  else if (suplai === null) catatan.push("suplai tidak diketahui (MC/harga tokens kosong) — MC titik dari harga saja = null");
  if (mcDihitung) catatan.push("MC sebagian titik = harga × suplai (MC/harga baris tokens), bukan MC yang dilaporkan sumber");
  if (kenal.galat) catatan.push(kenal.galat);

  const aksiSemua = bahan.aksi;
  const aksi = aksiSemua.slice(-BATAS_GRAFIK.maksAksi);
  const respons: ResponsGrafik = {
    pada: nowMs, ok: true, chain, ca, rentang, simbol: tok?.symbol ?? cek?.simbol ?? null,
    titik, aksi,
    cakupan: {
      jendela: { dari, sampai },
      dari: titik[0]?.t ?? null, sampai: titik[titik.length - 1]?.t ?? null, nTitik: titik.length, nTitikMentah: nMentah,
      sumber: [...new Set(titik.map((p) => p.sumber))], sumberAksi: bahan.sumberAksi, nAksi: aksi.length, aksiDipotong: aksiSemua.length - aksi.length,
      tokenDiDb: !!tok, suplai, mcDihitung, cadangan: null, rosterGalat: kenal.galat, catatan,
    },
  };
  return { respons, pool: tok?.pair_address ?? null };
}

// ---------------------------------------------------------------------------------------------------------------------
// Cadangan GeckoTerminal OHLCV (≤ 1 permintaan per panggilan, cache memori 90 dtk termasuk kegagalan)
// ---------------------------------------------------------------------------------------------------------------------
const NET_GECKO: Partial<Record<Chain, string>> = { solana: "solana", bsc: "bsc", base: "base", arc: "arc" }; // Robinhood tidak ada di Gecko
const BINGKAI_GECKO: Record<Rentang, { tf: "minute" | "hour" | "day"; agg: number; limit: number }> = {
  "1h": { tf: "minute", agg: 1, limit: 60 }, "6h": { tf: "minute", agg: 5, limit: 72 }, "24h": { tf: "minute", agg: 15, limit: 96 }, "7d": { tf: "hour", agg: 1, limit: 168 },
};
const cacheGecko = new Map<string, { pada: number; candle: Array<[number, number]> | null; galat: string | null }>();
const dalamProses = new Map<string, Promise<{ candle: Array<[number, number]> | null; galat: string | null }>>();
export type AmbilJson = (url: string) => Promise<unknown>;
const ambilBawaan: AmbilJson = (url) => getJson<unknown>(url, { retries: 0, timeoutMs: 8000, cacheTtlMs: 0, headers: { accept: "application/json" } });

export function urlGecko(chain: Chain, pool: string, ca: string, rentang: Rentang): string | null {
  const net = NET_GECKO[chain];
  if (!net || !/^[A-Za-z0-9]{20,66}$/.test(pool)) return null;
  const b = BINGKAI_GECKO[rentang];
  return `https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${b.tf}?aggregate=${b.agg}&limit=${b.limit}&token=${encodeURIComponent(ca)}`;
}

async function candleGecko(url: string, ambil: AmbilJson, nowMs: number): Promise<{ candle: Array<[number, number]> | null; galat: string | null; dariCache: boolean }> {
  const c = cacheGecko.get(url);
  if (c && nowMs - c.pada < BATAS_GRAFIK.cacheGeckoMs && nowMs >= c.pada) return { candle: c.candle, galat: c.galat, dariCache: true };
  let p = dalamProses.get(url);
  if (!p) {
    p = (async () => {
      try {
        const j = (await ambil(url)) as { data?: { attributes?: { ohlcv_list?: unknown } } } | null;
        const list = j?.data?.attributes?.ohlcv_list;
        if (!Array.isArray(list)) return { candle: null, galat: "jawaban GeckoTerminal tanpa ohlcv_list" };
        const candle: Array<[number, number]> = [];
        for (const row of list) {
          if (!Array.isArray(row)) continue;
          const ts = angka(row[0]), close = positif(row[4]);
          if (ts !== null && close !== null) candle.push([ts * 1000, close]);
        }
        return { candle, galat: null };
      } catch (err) {
        return { candle: null, galat: `GeckoTerminal gagal: ${String(err).replace(/^Error:\s*/, "").slice(0, 120)}` };
      }
    })();
    dalamProses.set(url, p);
  }
  try {
    const h = await p;
    cacheGecko.set(url, { pada: nowMs, ...h });
    return { ...h, dariCache: false };
  } finally { dalamProses.delete(url); }
}

/** Grafik lengkap: DB dulu; cadangan Gecko hanya bila titik DB < 3 (≤ 1 permintaan). `ambil` disuntik uji (tanpa jaringan). */
export async function grafikToken(q: { chain: Chain; ca: string; caMentah?: string; rentang: Rentang }, o: { db?: Database.Database; nowMs?: number; ambil?: AmbilJson; kenal?: PetaKenal } = {}): Promise<ResponsGrafik> {
  const db = o.db ?? getDb();
  const nowMs = o.nowMs ?? Date.now();
  const { respons, pool } = susunGrafikDb(db, q, nowMs, o.kenal);
  if (respons.titik.length >= BATAS_GRAFIK.minTitik) return respons;
  const cak = respons.cakupan;
  if (!NET_GECKO[q.chain]) { cak.catatan.push(`cadangan GeckoTerminal tidak tersedia untuk ${q.chain}`); return respons; }
  const url = pool ? urlGecko(q.chain, pool, respons.ca, q.rentang) : null;
  if (!url) {
    cak.cadangan = { sumber: "geckoterminal", dicoba: false, ok: false, dariCache: false, galat: pool ? "alamat pool tidak valid" : "pool tidak diketahui (token belum ada di DB bot atau tanpa pair)" };
    return respons;
  }
  const h = await candleGecko(url, o.ambil ?? ambilBawaan, nowMs);
  cak.cadangan = { sumber: "geckoterminal", dicoba: true, ok: !!h.candle, dariCache: h.dariCache, galat: h.galat };
  if (!h.candle) return respons;
  const { dari, sampai } = cak.jendela;
  const suplai = cak.suplai;
  const tambahan: Titik[] = h.candle.filter(([t]) => t >= dari && t <= sampai).map(([t, harga]) => ({ t, harga, mc: suplai ? harga * suplai : null, sumber: "geckoterminal" as const }));
  if (!tambahan.length) { cak.catatan.push("GeckoTerminal menjawab tanpa candle di jendela ini"); return respons; }
  const titik = ringkasTitik(urutUnik([...respons.titik, ...tambahan]), dari, sampai);
  respons.titik = titik;
  cak.nTitik = titik.length; cak.nTitikMentah += tambahan.length;
  cak.dari = titik[0]?.t ?? null; cak.sampai = titik[titik.length - 1]?.t ?? null;
  cak.sumber = [...new Set(titik.map((p) => p.sumber))];
  cak.mcDihitung = suplai !== null;
  cak.catatan.push(`ditambah candle GeckoTerminal (harga close${suplai !== null ? "; MC = harga × suplai" : "; MC tidak diketahui"}) — data luar, bukan pengamatan bot`);
  return respons;
}
