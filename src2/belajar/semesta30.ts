// ============================================================================
// SEMESTA 30 (17 Sep 2026) — jawaban atas kritik user (pemilik):
//   "proyek bagus itu cuma ada beberapa, paling 30 sehari, bukan beberapa ribu — semestamu ngawur."
//
// Semua varian kita sampai sekarang memakai semesta LUAS: tiap alert KOL adalah kandidat (ribuan token per hari),
// lalu exit yang menyaring. Modul ini membalik urutannya: pilih dulu ≤ `semesta30.maksToken` token per saat yang
// BENAR-BENAR diperhatikan pasar, dari sumber yang SUDAH kita punya (tidak ada pengumpul baru, tidak ada kuota baru):
//
//   SUMBER PENEMUAN (konfluensi dihitung dari empat ini)
//     • trending — tabel `dex_trending` (halaman depan DexScreener + trending Gecko, 15 mnt sekali) yang lolos
//       higiene (`bersih = 1`): +2. Bila token itu HANYA muncul lewat boost/iklan berbayar: −1.
//     • kol      — alert beli copyfomo (`kol_alert`): ≥ 2 handle berbeda dalam 6 jam +2, +1 tiap handle tambahan
//       (maksimum +4). Handle inti (kv `trader_inti`) & handle lolos mesin edge (kv `edge_trader_<chain>`)
//       dihitung DUA KALI dalam jumlah handle — atensi dari trader terbukti lebih berarti daripada spray.
//     • alpha    — ≥ 1 posting grup alpha (`caller_post`, fomomulti dll): +2.
//     • wallet   — beli oleh wallet papan pemenang (`wallet_emas`), trader inti/edge, atau wallet kelas A/B Arc
//       (kv `arc_kelas_wallet`, ditulis belajar/arcKelasWallet.ts): +2.
//   PENGUAT (bukan sumber penemuan, tidak dihitung konfluensi)
//     • meta     — nama/ticker masuk meta tema yang sedang aktif (kv `meta_tema_terakhir`): +1.
//     • volume   — volume 1 jam ≥ $50k DAN pembeli > penjual: +1.
//     • konfluensi ≥ 2 sumber penemuan berbeda: +2 — DAN wajib untuk bisa masuk 10 besar.
//
// SARINGAN KERAS (gugur, tidak masuk semesta sama sekali): umur ≤ 48 jam ("masih baru", perintah user),
// likuiditas ≥ $15k, MC $30k–$10 jt, skor rug ≤ 55 bila diketahui, bukan honeypot, pajak ≤ 5 %, bukan copycat
// (simbol sama dengan token yang jauh lebih besar), fee pool Arc ≤ 3 %.
// Field yang KOSONG bukan alasan gugur — hanya "belum diketahui": token itu tidak boleh masuk 10 besar,
// tetapi boleh berada di peringkat 11–30 dengan tanda ❔. Ini disengaja: menolak token karena datanya belum
// sampai berarti menghukum token yang paling baru, padahal justru itu yang dicari.
//
// Keluaran: tabel `semesta30` (satu baris = satu episode keanggotaan), kv `semesta30_terkini` (dibaca varian SC),
// perintah `/semesta`, kartu harian 08:00 WIB, dan kartu "⭐ MASUK SEMESTA 10 BESAR" ke penerima sinyal.
// Modul ini TIDAK membuka posisi dan TIDAK menyentuh live — ia hanya menentukan semesta.
//
// RAPOR (yang menjawab "semesta ini ngawur atau tidak" dalam 3–5 hari): tiap anggota dicatat harga masuknya dan
// puncak 6/24 jam sesudahnya (aturan sama persis dengan populasi pembanding: harga = snapshot PERTAMA ≥ waktu),
// lalu `/semesta hasil` membandingkan % anggota yang mencapai ≥ 1,5× / 2× / 3× dengan populasi alert KOL biasa.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta, jakartaDateKey, jakartaHour } from "../util/time.js";
import { cocokKeluarga, KELUARGA_BAKU, type MetaTema } from "./metaTema.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";

export const KV_TERKINI = "semesta30_terkini";
const KV_KARTU10 = "semesta30_top10_";       // + chain|ca → ts kartu 10 besar terakhir
const KV_REM = "semesta30_rem_kartu";        // {jam, n} — rem 20 kartu/jam
const KV_KARTU_HARIAN = "semesta30_kartu_harian";
const KV_RAPOR = "semesta30_rapor_cache";

const JENDELA_MS = 24 * 3600e3;              // jendela bergulir atensi
const JENDELA_KOL_MS = 6 * 3600e3;           // jendela handle KOL berbeda
const MAKS_KARTU_PER_JAM = 20;
const DEDUP_KARTU_MS = 24 * 3600e3;          // maks 1 kartu 10 besar per token per hari
const MAKS_PERIKSA = 500;                    // pagu keras kandidat per tick (jaga event loop)
const MAKS_FAKTA = 200;                      // kandidat teratas menurut praSkor yang faktanya benar-benar dibaca
const VOL_MIN_USD = 50_000;                  // syarat penguat "volume 1 jam"
const SKOR_RUG_MAKS = 55;
const PAJAK_MAKS_PCT = 5;
const COPYCAT_KALI = 3;                      // simbol sama & MC ≥ 3× dan ≥ $1 jt = copycat
const COPYCAT_MIN_USD = 1_000_000;
const SNAP_BASI_MS = 60 * 60e3;              // snapshot lebih tua dari ini tidak dianggap fakta terkini
const JEDA_RAPOR_DETIK = 45;                 // sama dengan pt.jedaDetik: harga = snapshot pertama ≥ waktu + jeda

export interface OpsiSemesta {
  maksToken: number; umurMaksJam: number; liqMinUsd: number; mcapMinUsd: number; mcapMaksUsd: number;
}
export function opsiDariConfig(): OpsiSemesta {
  const c = getConfig().semesta30;
  return {
    maksToken: c.maksToken, umurMaksJam: c.umurMaksJam, liqMinUsd: c.liqMinUsd,
    mcapMinUsd: c.mcapMinUsd, mcapMaksUsd: c.mcapMaksUsd,
  };
}

export interface PoinSumber { nama: string; poin: number; detail: string }
export interface AnggotaSemesta {
  chain: string; ca: string; tokenId: number | null; symbol: string | null;
  skor: number; sumber: PoinSumber[]; nSumber: number; konfluensi: boolean;
  lengkap: boolean; belum: string[];
  mcapUsd: number | null; liqUsd: number | null; umurJam: number | null; harga: number | null;
  peringkat: number;
}
export interface HasilSemesta { daftar: AnggotaSemesta[]; nKandidat: number; nTolak: number; sebabTolak: Record<string, number> }

// ---------------------------------------------------------------------------
// Pengumpulan sinyal mentah (semua DB, tanpa jaringan)
// ---------------------------------------------------------------------------
interface Mentah {
  chain: string; ca: string; symbol: string | null; nama: string | null;
  trendingBersih: boolean; trendingKotor: boolean; hanyaBoost: boolean;
  handle6j: Set<string>; handleKuat: Set<string>;
  alpha: Set<string>; wallet: string[];
}
const kunci = (chain: string, ca: string) => `${chain}|${ca.toLowerCase()}`;

/** Query yang tabelnya mungkin belum ada (DB uji in-memory / server lama) — kembalikan [] alih-alih melempar. */
function aman<T>(fn: () => T[], nama: string): T[] {
  try { return fn(); } catch (err) {
    logger.debug({ err: String(err) }, `semesta30: sumber ${nama} dilewati`);
    return [];
  }
}

/**
 * Cache statement per (DB, SQL). `faktaToken` dipanggil ±400 kali per tick dengan 4 query masing-masing;
 * tanpa cache itu 1.600 kali `prepare()` (parse + rencana query) per tick — di produksi 2.147 ms, padahal
 * eksekusi tiap query-nya sendiri 0 ms. WeakMap supaya DB uji in-memory tetap bisa dikumpulkan sampah.
 */
const cacheStmt = new WeakMap<Database.Database, Map<string, Database.Statement>>();
function siapkan(db: Database.Database, sql: string): Database.Statement {
  let m = cacheStmt.get(db);
  if (!m) { m = new Map(); cacheStmt.set(db, m); }
  let s = m.get(sql);
  if (!s) { s = db.prepare(sql); m.set(sql, s); }
  return s;
}

/** kv dibaca dari DB yang DIBERIKAN (bukan getDb()) supaya seluruh perhitungan bisa diuji in-memory. */
function kvJson<T>(db: Database.Database, key: string, fallback: T): T {
  try {
    const v = (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value;
    return v ? (JSON.parse(v) as T) : fallback;
  } catch { return fallback; }
}

export function kumpulkanMentah(db: Database.Database, kini: number): Map<string, Mentah> {
  const peta = new Map<string, Mentah>();
  const ambil = (chain: string, ca: string): Mentah => {
    const k = kunci(chain, ca);
    let m = peta.get(k);
    if (!m) {
      m = { chain, ca, symbol: null, nama: null, trendingBersih: false, trendingKotor: false, hanyaBoost: false, handle6j: new Set(), handleKuat: new Set(), alpha: new Set(), wallet: [] };
      peta.set(k, m);
    }
    return m;
  };
  const sejak = kini - JENDELA_MS;

  // 1) trending DexScreener / Gecko (tabel dex_trending, job dex-trending 15 mnt)
  const tren = aman<{ chain: string; ca: string; symbol: string | null; nama: string | null; bersih: number; sumber: string }>(
    () => siapkan(db,
      `SELECT chain, ca, MAX(symbol) symbol, MAX(nama) nama, MAX(bersih) bersih, GROUP_CONCAT(DISTINCT sumber) sumber
         FROM dex_trending WHERE ts > ? AND ts <= ? GROUP BY chain, lower(ca)`,
    ).all(sejak, kini) as never,
    "dex_trending",
  );
  for (const t of tren) {
    const m = ambil(t.chain, t.ca);
    m.symbol ??= t.symbol; m.nama ??= t.nama;
    if (t.bersih === 1) m.trendingBersih = true; else m.trendingKotor = true;
    const sb = (t.sumber ?? "").split(",");
    m.hanyaBoost = sb.length > 0 && sb.every((s) => s.startsWith("ds:boost"));
  }

  // 2) alert beli KOL — handle berbeda dalam 6 jam terakhir; handle inti/edge dihitung dua kali
  const inti = new Set(kvJson<string[]>(db, "trader_inti", []).map((h) => String(h).toLowerCase()));
  const kuat = new Set(inti);
  for (const chain of ["solana", "robinhood", "bsc", "base", "arc"]) {
    const st = kvJson<{ lolos?: Array<{ handle: string }> } | null>(db, `edge_trader_${chain}`, null);
    for (const l of st?.lolos ?? []) kuat.add(String(l.handle).toLowerCase());
  }
  const alerts = aman<{ chain: string | null; ca: string; symbol: string | null; nama: string | null; handle: string; pada: number }>(
    () => siapkan(db,
      `SELECT chain, ca, symbol, nama, handle, pada FROM kol_alert
        WHERE arah = 'beli' AND ca IS NOT NULL AND pada > ? AND pada <= ?`,
    ).all(sejak, kini) as never,
    "kol_alert",
  );
  for (const a of alerts) {
    if (!a.chain) continue;
    const m = ambil(a.chain, a.ca);
    m.symbol ??= a.symbol; m.nama ??= a.nama;
    if (a.pada > kini - JENDELA_KOL_MS) {
      const h = String(a.handle ?? "").toLowerCase();
      if (!h) continue;
      m.handle6j.add(h);
      if (kuat.has(h)) m.handleKuat.add(h);
    }
  }

  // 3) posting grup alpha (caller_post; chain kosong → dicari di tabel tokens)
  const qChain = siapkan(db, "SELECT chain FROM tokens WHERE lower(address) = ? ORDER BY id LIMIT 1");
  const post = aman<{ chain: string | null; ca: string; caller: string }>(
    () => siapkan(db, "SELECT chain, ca, caller FROM caller_post WHERE pada > ? AND pada <= ?").all(sejak, kini) as never,
    "caller_post",
  );
  for (const p of post) {
    if (!p.ca) continue;
    let chain = p.chain;
    if (!chain) {
      try { chain = (qChain.get(p.ca.toLowerCase()) as { chain: string } | undefined)?.chain ?? null; } catch { chain = null; }
    }
    if (!chain) continue;
    ambil(chain, p.ca).alpha.add(String(p.caller ?? "?").toLowerCase());
  }

  // 4a) beli wallet papan pemenang (wallet_emas) di tape Solana/Robinhood.
  //     SATU SEEK PER WALLET, bukan join: dengan join, perencana SQLite memilih wb_tape sebagai tabel luar
  //     ("SCAN t") dan memindai seluruh tape tiap tick — 3.078 ms di produksi. wallet_emas hanya +-20 baris
  //     per chain, jadi 40 seek lewat indeks ekspresi (migrasi 063) jauh lebih murah dan lebih pasti.
  for (const w of aman<{ chain: string; wallet: string }>(
    () => siapkan(db, "SELECT chain, wallet FROM wallet_emas").all() as never, "wallet_emas",
  )) {
    const dompet = String(w.wallet ?? "").toLowerCase();
    if (!dompet) continue;
    for (const r of aman<{ ca: string }>(
      () => siapkan(db,
        `SELECT token_address ca FROM wb_tape
          WHERE chain = ? AND lower(wallet) = ? AND ts_ms > ? AND ts_ms <= ? AND side = 'BUY' AND token_address IS NOT NULL`,
      ).all(w.chain, dompet, sejak, kini) as never, "wb_tape",
    )) ambil(w.chain, r.ca).wallet.push(`emas ${dompet.slice(0, 6)}`);
    if (w.chain !== "robinhood") continue;
    for (const r of aman<{ ca: string }>(
      () => siapkan(db,
        `SELECT token ca FROM rh_tape
          WHERE lower(wallet) = ? AND ts_ms > ? AND ts_ms <= ? AND lower(side) = 'buy' AND token IS NOT NULL`,
      ).all(dompet, sejak, kini) as never, "rh_tape",
    )) ambil("robinhood", r.ca).wallet.push(`emas ${dompet.slice(0, 6)}`);
  }

  // 4b) alert dari trader inti / trader lolos mesin edge = "wallet terbukti membeli"
  for (const a of alerts) {
    if (!a.chain) continue;
    const h = String(a.handle ?? "").toLowerCase();
    if (kuat.has(h)) ambil(a.chain, a.ca).wallet.push(inti.has(h) ? `inti ${h}` : `edge ${h}`);
  }

  // 4c) Arc: wallet kelas A/B (kv arc_kelas_wallet ditulis belajar/arcKelasWallet.ts) yang membeli token itu
  const kelas = kvJson<{ pada: number; peta: Record<string, { kelas: string }> } | null>(db, "arc_kelas_wallet", null);
  if (kelas?.peta && Object.keys(kelas.peta).length) {
    for (const r of aman<{ wallet: string; detail_json: string | null }>(
      () => siapkan(db, "SELECT wallet, detail_json FROM arc_trader WHERE pada > ? AND pada <= ?").all(sejak, kini) as never,
      "arc_trader",
    )) {
      const k = kelas.peta[r.wallet.toLowerCase()];
      if (!k || !r.detail_json) continue;
      try {
        const d = JSON.parse(r.detail_json) as { token?: Record<string, { b?: number }> };
        for (const [ca, v] of Object.entries(d.token ?? {})) {
          if ((v.b ?? 0) > 0) ambil("arc", ca).wallet.push(`kelas ${k.kelas} ${r.wallet.slice(0, 6)}`);
        }
      } catch { /* detail_json rusak */ }
    }
  }
  return peta;
}

// ---------------------------------------------------------------------------
// Fakta token (harga/MC/likuiditas/umur/keamanan) — dari tokens + token_snapshots, cadangan dex_trending
// ---------------------------------------------------------------------------
export interface FaktaToken {
  tokenId: number | null; symbol: string | null; nama: string | null;
  harga: number | null; mcap: number | null; liq: number | null; umurJam: number | null;
  vol1h: number | null; beli1h: number | null; jual1h: number | null;
  skorRug: number | null; honeypot: number | null; pajak: number | null; feePoolPct: number | null;
}

export function faktaToken(db: Database.Database, chain: string, ca: string, kini: number): FaktaToken {
  const f: FaktaToken = {
    tokenId: null, symbol: null, nama: null, harga: null, mcap: null, liq: null, umurJam: null,
    vol1h: null, beli1h: null, jual1h: null, skorRug: null, honeypot: null, pajak: null, feePoolPct: null,
  };
  const tok = aman<{ id: number; symbol: string | null; name: string | null; pca: number | null }>(
    () => siapkan(db, "SELECT id, symbol, name, pair_created_at pca FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1").all(chain, ca.toLowerCase()) as never,
    "tokens",
  )[0];
  if (tok) {
    f.tokenId = tok.id; f.symbol = tok.symbol; f.nama = tok.name;
    if (tok.pca && tok.pca > 0) f.umurJam = (kini - tok.pca) / 3600e3;
    const s = aman<{ ts: number; p: number; mc: number | null; liq: number | null; v1: number | null; b1: number | null; s1: number | null }>(
      () => siapkan(db,
        `SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, vol1h_usd v1, buys1h b1, sells1h s1
           FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1`,
      ).all(tok.id, kini) as never, "token_snapshots",
    )[0];
    if (s && kini - s.ts <= SNAP_BASI_MS) {
      f.harga = s.p; f.mcap = s.mc; f.liq = s.liq; f.vol1h = s.v1; f.beli1h = s.b1; f.jual1h = s.s1;
    }
    const r = aman<{ skor: number }>(
      () => siapkan(db, "SELECT skor FROM skor_rug WHERE token_id = ? AND pada <= ? ORDER BY pada DESC LIMIT 1").all(tok.id, kini) as never,
      "skor_rug",
    )[0];
    if (r) f.skorRug = r.skor;
  }
  // cadangan: baris dex_trending terakhir (punya angka & bendera keamanan pada saat snapshot)
  const dt = aman<{ ts: number; symbol: string | null; nama: string | null; mcap: number | null; liq: number | null; v1: number | null; umur: number | null; hp: number | null; pajak: number | null; skor: number | null }>(
    () => siapkan(db,
      `SELECT ts, symbol, nama, mcap_usd mcap, liq_usd liq, vol1h_usd v1, umur_menit umur,
              honeypot hp, pajak_maks_pct pajak, skor_rug skor
         FROM dex_trending WHERE chain = ? AND lower(ca) = ? AND ts <= ? ORDER BY ts DESC LIMIT 1`,
    ).all(chain, ca.toLowerCase(), kini) as never, "dex_trending",
  )[0];
  if (dt) {
    f.symbol ??= dt.symbol; f.nama ??= dt.nama;
    f.honeypot = dt.hp; f.pajak = dt.pajak;
    if (f.skorRug === null) f.skorRug = dt.skor;
    if (kini - dt.ts <= SNAP_BASI_MS) {
      f.mcap ??= dt.mcap; f.liq ??= dt.liq; f.vol1h ??= dt.v1;
      if (f.umurJam === null && dt.umur != null) f.umurJam = dt.umur / 60 + (kini - dt.ts) / 3600e3;
    }
  }
  if (chain === "arc") {
    const p = aman<{ fee: number | null }>(
      () => siapkan(db, "SELECT fee_ppm fee FROM arc_pool WHERE lower(token) = ? AND fee_ppm IS NOT NULL ORDER BY pada_catat DESC LIMIT 1").all(ca.toLowerCase()) as never,
      "arc_pool",
    )[0];
    if (p?.fee != null) f.feePoolPct = p.fee / 10_000;
  }
  return f;
}

export interface TokenBesar { chain: string; address: string; mcap: number }
/**
 * Token TERBESAR per simbol untuk sekumpulan simbol — SATU query untuk seluruh daftar.
 * (Versi per-token memakai `lower(symbol) = ?` tanpa indeks: ±67 ms per kandidat di DB produksi,
 *  yaitu 6 detik event loop terblokir untuk 90 kandidat. Satu pindaian untuk semuanya ±0,1 dtk.)
 */
export function petaTerbesarPerSimbol(db: Database.Database, simbol: string[]): Map<string, TokenBesar> {
  const unik = [...new Set(simbol.filter((s) => s && s.length >= 2).map((s) => s.toLowerCase()))];
  const peta = new Map<string, TokenBesar>();
  for (let i = 0; i < unik.length; i += 400) {
    const potong = unik.slice(i, i + 400);
    for (const r of aman<{ sym: string; chain: string; address: string; mcap: number }>(
      () => db.prepare(
        `SELECT lower(symbol) sym, chain, address, MAX(mcap_usd) mcap FROM tokens
          WHERE lower(symbol) IN (${potong.map(() => "?").join(",")}) AND mcap_usd IS NOT NULL GROUP BY lower(symbol)`,
      ).all(...potong) as never, "tokens/copycat",
    )) peta.set(r.sym, { chain: r.chain, address: r.address, mcap: r.mcap });
  }
  return peta;
}

/** Simbol yang sama dengan token lain yang JAUH lebih besar = copycat (nama dibajak dari runner yang sudah jadi). */
export function adalahCopycat(peta: Map<string, TokenBesar>, chain: string, ca: string, symbol: string | null, mcap: number | null): { ya: boolean; detail: string } {
  if (!symbol || symbol.length < 2) return { ya: false, detail: "" };
  const lain = peta.get(symbol.toLowerCase());
  if (!lain) return { ya: false, detail: "" };
  // MAX(mcap) bisa jadi token ini sendiri; bandingkan alamatnya sebelum menuduh
  if (lain.chain === chain && lain.address.toLowerCase() === ca.toLowerCase()) return { ya: false, detail: "" };
  const batas = Math.max((mcap ?? 0) * COPYCAT_KALI, COPYCAT_MIN_USD);
  return lain.mcap >= batas
    ? { ya: true, detail: `copycat $${symbol}: ada token ${lain.chain} MC $${Math.round(lain.mcap).toLocaleString("en-US")}` }
    : { ya: false, detail: "" };
}

/** Versi satu token (dipakai uji & pemanggil tunggal). */
export function copycat(db: Database.Database, chain: string, ca: string, symbol: string | null, mcap: number | null): { ya: boolean; detail: string } {
  return adalahCopycat(petaTerbesarPerSimbol(db, symbol ? [symbol] : []), chain, ca, symbol, mcap);
}

/** Saringan keras + daftar field yang belum diketahui. Field kosong TIDAK menggugurkan, hanya menandai. */
export function saringanKeras(f: FaktaToken, opsi: OpsiSemesta): { tolak: string[]; belum: string[] } {
  const tolak: string[] = [], belum: string[] = [];
  if (f.umurJam === null) belum.push("umur");
  else if (f.umurJam > opsi.umurMaksJam) tolak.push(`umur ${f.umurJam.toFixed(0)} j > ${opsi.umurMaksJam} j`);
  if (f.liq === null) belum.push("likuiditas");
  else if (f.liq < opsi.liqMinUsd) tolak.push(`liq $${Math.round(f.liq / 1000)}k < $${opsi.liqMinUsd / 1000}k`);
  if (f.mcap === null) belum.push("MC");
  else if (f.mcap < opsi.mcapMinUsd) tolak.push(`MC $${Math.round(f.mcap / 1000)}k < $${opsi.mcapMinUsd / 1000}k`);
  else if (f.mcap > opsi.mcapMaksUsd) tolak.push(`MC $${(f.mcap / 1e6).toFixed(1)} jt > $${opsi.mcapMaksUsd / 1e6} jt`);
  if (f.skorRug === null) belum.push("skor rug");
  else if (f.skorRug > SKOR_RUG_MAKS) tolak.push(`skor rug ${f.skorRug} > ${SKOR_RUG_MAKS}`);
  if (f.honeypot === 1) tolak.push("honeypot");
  if (f.pajak === null) belum.push("pajak");
  else if (f.pajak > PAJAK_MAKS_PCT) tolak.push(`pajak ${f.pajak.toFixed(1)} % > ${PAJAK_MAKS_PCT} %`);
  if (f.feePoolPct !== null && f.feePoolPct > 3) tolak.push(`fee pool ${f.feePoolPct.toFixed(1)} % > 3 %`);
  return { tolak, belum };
}

/** Keluarga meta yang sedang aktif menurut kv `meta_tema_terakhir` (ditulis job meta-tema tiap 15 mnt). */
export function metaAktif(db: Database.Database, kini: number): Set<string> {
  const c = getConfig().metaTema;
  const simpan = kvJson<{ pada: number; meta: MetaTema[] } | null>(db, "meta_tema_terakhir", null);
  const out = new Set<string>();
  if (!simpan || kini - simpan.pada > 2 * 3600e3) return out;
  for (const m of simpan.meta ?? []) {
    if (m.nAlert6j >= c.minAlert6j && m.momentum >= c.minMomentum && m.nToken24j >= c.minToken24j) out.add(m.keluarga);
  }
  return out;
}

/** Skor atensi satu token dari sinyal mentahnya. Murni aritmetika — inti yang diuji uji-semesta30.ts. */
/**
 * Skor dari SUMBER PENEMUAN saja (tanpa fakta token). Dipakai sebagai saringan murah sebelum membaca fakta:
 * di produksi 516 kandidat/tick, ±300 di antaranya hanya baris dex_trending yang tidak lolos higiene (skor 0).
 * Membaca fakta untuk mereka memakan 3–4 query per token dan memblokir event loop ±3 detik tanpa guna.
 * Konsekuensi yang DISENGAJA: token tanpa satu pun sumber penemuan positif tidak bisa masuk semesta hanya
 * karena penguat (meta/volume) — penguat menambah nilai atensi, bukan menciptakannya.
 */
export function praSkor(m: Mentah): number {
  const nHandle = m.handle6j.size + m.handleKuat.size;
  return (m.trendingBersih ? 2 : 0) + (m.hanyaBoost ? -1 : 0) + (nHandle >= 2 ? Math.min(4, 2 + (nHandle - 2)) : 0) +
    (m.alpha.size > 0 ? 2 : 0) + (m.wallet.length > 0 ? 2 : 0);
}

export function skorAtensi(m: Mentah, f: FaktaToken, meta: Set<string>): { skor: number; sumber: PoinSumber[]; nSumber: number } {
  const sumber: PoinSumber[] = [];
  let nSumber = 0;
  if (m.trendingBersih) {
    sumber.push({ nama: "trending", poin: 2, detail: "trending DexScreener/Gecko, lolos higiene" });
    nSumber++;
  }
  if (m.hanyaBoost) sumber.push({ nama: "boost", poin: -1, detail: "hanya muncul lewat boost/iklan berbayar" });
  // handle inti/edge dihitung dua kali
  const nHandle = m.handle6j.size + m.handleKuat.size;
  if (nHandle >= 2) {
    const poin = Math.min(4, 2 + (nHandle - 2));
    sumber.push({ nama: "kol", poin, detail: `${m.handle6j.size} handle KOL/6 j${m.handleKuat.size ? ` (${m.handleKuat.size} inti/edge, dihitung ganda)` : ""}` });
    nSumber++;
  }
  if (m.alpha.size > 0) {
    sumber.push({ nama: "alpha", poin: 2, detail: `${m.alpha.size} posting grup alpha (${[...m.alpha].slice(0, 3).join(", ")})` });
    nSumber++;
  }
  if (m.wallet.length > 0) {
    const unik = [...new Set(m.wallet)];
    sumber.push({ nama: "wallet", poin: 2, detail: `beli wallet terbukti: ${unik.slice(0, 3).join(", ")}${unik.length > 3 ? ` +${unik.length - 3}` : ""}` });
    nSumber++;
  }
  const keluarga = getConfig().metaTema.keluarga;
  const kel = cocokKeluarga(m.symbol ?? f.symbol, m.nama ?? f.nama, Object.keys(keluarga).length ? keluarga : KELUARGA_BAKU);
  if (kel && meta.has(kel)) sumber.push({ nama: "meta", poin: 1, detail: `meta ${kel} sedang aktif` });
  if (f.vol1h !== null && f.vol1h >= VOL_MIN_USD && f.beli1h !== null && f.jual1h !== null && f.beli1h > f.jual1h) {
    sumber.push({ nama: "volume", poin: 1, detail: `vol 1 j $${Math.round(f.vol1h / 1000)}k, beli ${f.beli1h} > jual ${f.jual1h}` });
  }
  if (nSumber >= 2) sumber.push({ nama: "konfluensi", poin: 2, detail: `${nSumber} sumber berbeda` });
  return { skor: sumber.reduce((a, b) => a + b.poin, 0), sumber, nSumber };
}

/**
 * Semesta pada satu titik waktu. Hanya membaca DB (tanpa jaringan, tanpa menulis) supaya bisa diuji
 * dengan DB in-memory. Urutan: 10 besar HANYA untuk token yang konfluensi ≥ 2 sumber DAN datanya lengkap.
 */
export function hitungSemesta(db: Database.Database, kini: number, opsi: OpsiSemesta): HasilSemesta {
  const mentah = kumpulkanMentah(db, kini);
  const meta = metaAktif(db, kini);
  const sebabTolak: Record<string, number> = {};
  // Pagu baca fakta. Kandidat diurutkan memakai praSkor — yang EKSAK, bukan tebakan: skor akhir = praSkor
  // ditambah penguat yang paling banyak bernilai +2 (meta +1, volume +1), jadi 30 besar menurut skor akhir pasti
  // ada di dalam 200 besar menurut praSkor. Membaca fakta 531 kandidat memakan 1,7 dtk event loop tanpa guna.
  const urutMentah = [...mentah.values()]
    .map((m) => ({ m, pra: praSkor(m) }))
    .sort((a, b) => b.pra - a.pra)
    .slice(0, Math.min(MAKS_PERIKSA, Math.max(MAKS_FAKTA, opsi.maksToken * 5)))
    .map((x) => x.m);

  const lolos: AnggotaSemesta[] = [];
  let nTolak = 0;
  for (const m of urutMentah) {
    // saringan murah dulu: tanpa satu pun sumber penemuan positif, fakta token tidak perlu dibaca
    if (praSkor(m) <= 0) { nTolak++; sebabTolak["skor ≤ 0"] = (sebabTolak["skor ≤ 0"] ?? 0) + 1; continue; }
    const f = faktaToken(db, m.chain, m.ca, kini);
    const s = skorAtensi(m, f, meta);
    if (s.skor <= 0) { nTolak++; sebabTolak["skor ≤ 0"] = (sebabTolak["skor ≤ 0"] ?? 0) + 1; continue; }
    const { tolak, belum } = saringanKeras(f, opsi);
    if (tolak.length) {
      nTolak++;
      const sebab = tolak[0]!.split(" ")[0]!;
      sebabTolak[sebab] = (sebabTolak[sebab] ?? 0) + 1;
      continue;
    }
    lolos.push({
      chain: m.chain, ca: m.ca, tokenId: f.tokenId, symbol: m.symbol ?? f.symbol,
      skor: s.skor, sumber: s.sumber, nSumber: s.nSumber, konfluensi: s.nSumber >= 2,
      lengkap: belum.length === 0, belum,
      mcapUsd: f.mcap, liqUsd: f.liq, umurJam: f.umurJam, harga: f.harga, peringkat: 0,
    });
  }
  // copycat diperiksa terakhir (satu query per kandidat) dan hanya untuk yang mungkin masuk daftar
  const urut = lolos.sort((a, b) => b.skor - a.skor || (b.nSumber - a.nSumber)).slice(0, opsi.maksToken * 3);
  const petaSimbol = petaTerbesarPerSimbol(db, urut.map((k) => k.symbol ?? ""));
  const bersih: AnggotaSemesta[] = [];
  for (const k of urut) {
    if (adalahCopycat(petaSimbol, k.chain, k.ca, k.symbol, k.mcapUsd).ya) {
      nTolak++; sebabTolak.copycat = (sebabTolak.copycat ?? 0) + 1; continue;
    }
    bersih.push(k);
  }
  // 10 besar: wajib konfluensi + data lengkap. Sisanya (termasuk yang datanya belum lengkap) mengisi 11–30.
  const layak = bersih.filter((k) => k.konfluensi && k.lengkap);
  const sisa = bersih.filter((k) => !(k.konfluensi && k.lengkap));
  const daftar = [...layak.slice(0, 10), ...[...layak.slice(10), ...sisa].sort((a, b) => b.skor - a.skor)].slice(0, opsi.maksToken);
  daftar.forEach((k, i) => { k.peringkat = i + 1; });
  return { daftar, nKandidat: mentah.size, nTolak, sebabTolak };
}

// ---------------------------------------------------------------------------
// Penyimpanan episode + kv
// ---------------------------------------------------------------------------
export interface RingkasTerkini { pada: number; n: number; daftar: Array<{ peringkat: number; chain: string; ca: string; symbol: string | null; skor: number; nSumber: number; lengkap: boolean; umurJam: number | null; mcapUsd: number | null }> }

/** Semesta terkini menurut kv (dibaca varian SC). Kosong bila job belum pernah jalan. */
export function semestaTerkini(): RingkasTerkini {
  return kvGetJson<RingkasTerkini>(KV_TERKINI, { pada: 0, n: 0, daftar: [] });
}
/** Peringkat token dalam semesta terkini, atau null bila bukan anggota. */
export function peringkatSemesta(chain: string, ca: string, maksUmurKvMs = 45 * 60e3, kini = Date.now()): number | null {
  const t = semestaTerkini();
  if (!t.pada || kini - t.pada > maksUmurKvMs) return null;
  const c = ca.toLowerCase();
  return t.daftar.find((d) => d.chain === chain && d.ca.toLowerCase() === c)?.peringkat ?? null;
}

/** Tulis episode: token baru → baris baru; anggota lama → perbarui; yang hilang dari daftar → keluar_pada. */
export function simpanSemesta(db: Database.Database, daftar: AnggotaSemesta[], kini: number): { baru: AnggotaSemesta[]; keluar: number } {
  const buka = db.prepare("SELECT id, chain, ca, masuk_pada, peringkat_terbaik, skor_maks FROM semesta30 WHERE keluar_pada IS NULL")
    .all() as Array<{ id: number; chain: string; ca: string; masuk_pada: number; peringkat_terbaik: number | null; skor_maks: number }>;
  const petaBuka = new Map(buka.map((b) => [kunci(b.chain, b.ca), b]));
  const ins = db.prepare(
    `INSERT OR IGNORE INTO semesta30 (chain, ca, token_id, symbol, masuk_pada, diperbarui_pada, skor, skor_maks, peringkat, peringkat_terbaik,
        n_sumber, lengkap, sumber, mcap_usd, liq_usd, umur_jam, harga_masuk)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const upd = db.prepare(
    `UPDATE semesta30 SET diperbarui_pada = ?, skor = ?, skor_maks = MAX(skor_maks, ?), peringkat = ?,
        peringkat_terbaik = MIN(COALESCE(peringkat_terbaik, 999), ?), n_sumber = ?, lengkap = ?, sumber = ?,
        mcap_usd = ?, liq_usd = ?, umur_jam = ? WHERE id = ?`,
  );
  const tutup = db.prepare("UPDATE semesta30 SET keluar_pada = ?, diperbarui_pada = ? WHERE id = ?");
  const baru: AnggotaSemesta[] = [];
  const hadir = new Set<string>();
  let nKeluar = 0;
  db.transaction(() => {
    for (const k of daftar) {
      const kk = kunci(k.chain, k.ca);
      hadir.add(kk);
      const sumberJson = JSON.stringify(k.sumber);
      const lama = petaBuka.get(kk);
      if (lama) {
        upd.run(kini, k.skor, k.skor, k.peringkat, k.peringkat, k.nSumber, k.lengkap ? 1 : 0, sumberJson, k.mcapUsd, k.liqUsd, k.umurJam, lama.id);
      } else {
        ins.run(k.chain, k.ca, k.tokenId, k.symbol, kini, kini, k.skor, k.skor, k.peringkat, k.peringkat,
          k.nSumber, k.lengkap ? 1 : 0, sumberJson, k.mcapUsd, k.liqUsd, k.umurJam, k.harga);
        baru.push(k);
      }
    }
    for (const b of buka) if (!hadir.has(kunci(b.chain, b.ca))) { tutup.run(kini, kini, b.id); nKeluar++; }
  })();
  return { baru, keluar: nKeluar };
}

// ---------------------------------------------------------------------------
// Format
// ---------------------------------------------------------------------------
export const uang = (n: number | null): string =>
  n === null ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}jt` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`;
const umurTeks = (j: number | null): string => (j === null ? "?" : j >= 24 ? `${(j / 24).toFixed(1)}h` : j >= 1 ? `${j.toFixed(0)}j` : `${Math.round(j * 60)}m`);
const tagSumber = (k: AnggotaSemesta): string =>
  k.sumber.filter((s) => s.poin > 0 && s.nama !== "konfluensi").map((s) => s.nama[0]!.toUpperCase()).join("") || "-";

/** Satu baris /semesta: peringkat, simbol, chain, MC, umur, skor, sumber, CA penuh dalam backtick. */
export function barisSemesta(k: AnggotaSemesta): string {
  const tanda = k.lengkap ? "" : " ❔";
  return `${k.peringkat}. $${k.symbol ?? "?"} ${k.chain} MC ${uang(k.mcapUsd)} · ${umurTeks(k.umurJam)} · skor ${k.skor} · ${tagSumber(k)}${tanda} \`${k.ca}\``;
}

export function teksSemesta(h: HasilSemesta, pada: number): string {
  const kepala = `🌐 SEMESTA ${h.daftar.length} — ${formatJakarta(pada)}\n` +
    `${h.nKandidat} kandidat 24 jam → ${h.daftar.length} anggota (${h.nTolak} gugur saringan keras). ` +
    `Kode sumber: T trending · K KOL · A grup alpha · W wallet terbukti · M meta · V volume. ❔ = data belum lengkap (tidak boleh 10 besar).`;
  if (!h.daftar.length) return `${kepala}\n(kosong — belum ada token yang lolos)`;
  return [kepala, "", ...h.daftar.map(barisSemesta)].join("\n");
}

/** Kartu "masuk 10 besar" ke penerima sinyal (trading manual user). */
export function kartuMasuk10(k: AnggotaSemesta, barisVol?: string | null): string {
  const rinci = k.sumber.filter((s) => s.poin !== 0).map((s) => `${s.poin > 0 ? "+" : ""}${s.poin} ${s.detail}`).join("\n");
  return (
    `⭐ MASUK SEMESTA 10 BESAR — $${k.symbol ?? "?"} (${k.chain}), peringkat ${k.peringkat}, skor ${k.skor}\n` +
    `MC ${uang(k.mcapUsd)} · liq ${uang(k.liqUsd)} · umur ${umurTeks(k.umurJam)} · ${k.nSumber} sumber berbeda\n` +
    `${rinci}\n` +
    // LABEL kualitas volume (VOLUME-1) — diukur, BUKAN gerbang: peringkat semesta tidak dipengaruhi.
    (barisVol ? `${barisVol}\n` : "") +
    `Semesta 30 = daftar token yang sedang diperhatikan pasar; ini BUKAN perintah beli dan bukan sinyal masuk.\n` +
    `CA:\n\`${k.ca}\``
  );
}

// ---------------------------------------------------------------------------
// Rem kartu & dedup
// ---------------------------------------------------------------------------
export function bolehKartu10(db: Database.Database, chain: string, ca: string, kini: number): boolean {
  const kKey = KV_KARTU10 + kunci(chain, ca);
  const baca = (key: string): string | null => ((db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null);
  const tulis = (key: string, v: string): void => { db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, v); };
  const lama = Number(baca(kKey) ?? 0);
  if (lama > 0 && kini - lama < DEDUP_KARTU_MS) return false;
  const jam = Math.floor(kini / 3600e3);
  let rem = { jam, n: 0 };
  try { const r = JSON.parse(baca(KV_REM) ?? "null") as { jam: number; n: number } | null; if (r && r.jam === jam) rem = r; } catch { /* kv rusak */ }
  if (rem.n >= MAKS_KARTU_PER_JAM) return false;
  tulis(kKey, String(kini));
  tulis(KV_REM, JSON.stringify({ jam, n: rem.n + 1 }));
  return true;
}

// ---------------------------------------------------------------------------
// RAPOR: harga masuk + puncak 6/24 jam, dibanding populasi alert
// ---------------------------------------------------------------------------
interface Snap { ts: number; p: number }
function jalur(db: Database.Database, tokenId: number, dari: number, sampai: number): Snap[] {
  return aman<Snap>(() => db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, dari, sampai) as never, "token_snapshots/jalur");
}
/** Harga masuk (snapshot pertama ≥ waktu + jeda) dan puncak kelipatan sampai `jam` sesudahnya. */
export function puncakSesudah(s: Snap[], waktu: number, jam: number, jedaDetik = JEDA_RAPOR_DETIK): { masuk: number | null; puncak: number | null } {
  const mulai = waktu + jedaDetik * 1000;
  const i = s.findIndex((x) => x.ts >= mulai);
  if (i < 0) return { masuk: null, puncak: null };
  const masuk = s[i]!.p;
  const sesudah = s.slice(i).filter((x) => x.ts <= waktu + jam * 3600e3);
  if (!sesudah.length || masuk <= 0) return { masuk, puncak: null };
  return { masuk, puncak: Math.max(...sesudah.map((x) => x.p)) / masuk };
}

/** Isi kolom rapor untuk episode yang sudah cukup tua. Dipanggil tiap tick; murah (dibatasi `maks` baris). */
export function labelSemesta(db: Database.Database, kini: number, maks = 200): number {
  const rows = aman<{ id: number; token_id: number | null; masuk_pada: number }>(
    () => db.prepare(
      `SELECT id, token_id, masuk_pada FROM semesta30
        WHERE dilabel_pada IS NULL AND token_id IS NOT NULL AND masuk_pada <= ? ORDER BY masuk_pada LIMIT ?`,
    ).all(kini - 6 * 3600e3, maks) as never, "semesta30",
  );
  const up = db.prepare("UPDATE semesta30 SET harga_masuk = COALESCE(?, harga_masuk), puncak_6j = ?, puncak_24j = ?, dilabel_pada = ? WHERE id = ?");
  let n = 0;
  for (const r of rows) {
    const s = jalur(db, r.token_id!, r.masuk_pada, Math.min(kini, r.masuk_pada + 24 * 3600e3) + 60e3);
    const a6 = puncakSesudah(s, r.masuk_pada, 6);
    if (a6.puncak === null) {
      // tanpa jalur snapshot sama sekali dan sudah lewat 30 jam → tutup supaya tidak diperiksa selamanya
      if (kini - r.masuk_pada > 30 * 3600e3) { up.run(null, null, null, kini, r.id); n++; }
      continue;
    }
    const a24 = kini >= r.masuk_pada + 24 * 3600e3 ? puncakSesudah(s, r.masuk_pada, 24) : { masuk: a6.masuk, puncak: null };
    const selesai = a24.puncak !== null || kini - r.masuk_pada > 30 * 3600e3;
    up.run(a6.masuk, a6.puncak, a24.puncak, selesai ? kini : null, r.id);
    n++;
  }
  return n;
}

export interface BarisRapor { n: number; x15: number; x2: number; x3: number; medianPuncak: number | null }
export interface RaporSemesta { hari: number; pada: number; semesta: BarisRapor; alert: BarisRapor; belumDilabel: number; nSampelAlert: number }

const raporDari = (v: number[]): BarisRapor => {
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length,
    x15: v.filter((x) => x >= 1.5).length,
    x2: v.filter((x) => x >= 2).length,
    x3: v.filter((x) => x >= 3).length,
    medianPuncak: s.length ? s[Math.floor(s.length / 2)]! : null,
  };
};

/**
 * Rapor ukur: % anggota semesta yang mencapai ≥1,5×/2×/3× dalam 6 jam, dibanding populasi alert KOL.
 * Aturan harga DISAMAKAN (snapshot pertama ≥ waktu + 45 dtk) supaya perbandingannya jujur.
 */
export function raporSemesta(hari = 7, db: Database.Database = getDb(), kini = Date.now(), maksSampelAlert = 400): RaporSemesta {
  const sejak = kini - hari * 86400e3;
  const sem = aman<{ puncak_6j: number }>(
    () => db.prepare("SELECT puncak_6j FROM semesta30 WHERE masuk_pada > ? AND puncak_6j IS NOT NULL").all(sejak) as never, "semesta30",
  ).map((r) => r.puncak_6j);
  const belum = aman<{ n: number }>(
    () => db.prepare("SELECT COUNT(*) n FROM semesta30 WHERE masuk_pada > ? AND puncak_6j IS NULL").all(sejak) as never, "semesta30",
  )[0]?.n ?? 0;
  const alerts = aman<{ pada: number; tokenId: number }>(
    () => db.prepare(
      `SELECT a.pada pada, t.id tokenId FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
        WHERE a.arah = 'beli' AND a.pada > ? AND a.pada <= ? ORDER BY RANDOM() LIMIT ?`,
    ).all(sejak, kini - 6 * 3600e3, maksSampelAlert) as never, "kol_alert",
  );
  const pAlert: number[] = [];
  for (const a of alerts) {
    const s = jalur(db, a.tokenId, a.pada, a.pada + 6 * 3600e3 + 60e3);
    const v = puncakSesudah(s, a.pada, 6);
    if (v.puncak !== null) pAlert.push(v.puncak);
  }
  return { hari, pada: kini, semesta: raporDari(sem), alert: raporDari(pAlert), belumDilabel: belum, nSampelAlert: alerts.length };
}

const pct = (a: number, n: number): string => (n ? `${Math.round((a / n) * 100)} %` : "-");
export function teksRapor(r: RaporSemesta): string {
  const baris = (nama: string, b: BarisRapor) =>
    `${nama}: n ${b.n} · ≥1,5× ${pct(b.x15, b.n)} · ≥2× ${pct(b.x2, b.n)} · ≥3× ${pct(b.x3, b.n)} · median puncak ${b.medianPuncak?.toFixed(2) ?? "-"}×`;
  const beda = r.semesta.n && r.alert.n ? (r.semesta.x2 / r.semesta.n) / Math.max(1e-9, r.alert.x2 / r.alert.n) : null;
  return [
    `📏 RAPOR SEMESTA ${r.hari} hari (puncak 6 jam sesudah masuk; harga = snapshot pertama ≥ waktu + ${JEDA_RAPOR_DETIK} dtk)`,
    baris("Semesta 30", r.semesta),
    baris(`Populasi alert KOL (sampel acak ${r.nSampelAlert})`, r.alert),
    beda !== null && r.alert.x2 > 0 ? `Rasio ≥2×: semesta ${beda.toFixed(2)}× populasi alert.` : "Rasio ≥2× belum bisa dihitung (sampel pembanding kosong).",
    r.belumDilabel ? `${r.belumDilabel} episode belum dilabel (belum 6 jam / tanpa jalur snapshot).` : "",
    r.semesta.n < 20 ? "⚠️ n masih kecil — angka ini belum bisa dipakai memutuskan apa pun (butuh 3–5 hari)." : "",
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------------------
// Perintah /semesta & job
// ---------------------------------------------------------------------------
export function ringkasSemesta(arg = ""): string {
  const a = arg.trim().toLowerCase();
  if (a.startsWith("hasil")) {
    const hari = Math.max(1, Math.min(30, Number(a.split(/\s+/)[1]) || 7));
    const cache = kvGetJson<RaporSemesta | null>(KV_RAPOR, null);
    const r = cache && cache.hari === hari && Date.now() - cache.pada < 30 * 60e3 ? cache : raporSemesta(hari);
    if (r !== cache) kvSetJson(KV_RAPOR, r);
    return teksRapor(r);
  }
  const t = semestaTerkini();
  if (!t.pada) return "Semesta 30 belum pernah dihitung (job semesta30 belum jalan / semesta30.aktif = false).";
  const umur = Math.round((Date.now() - t.pada) / 60e3);
  const kepala = `🌐 SEMESTA ${t.n} — ${formatJakarta(t.pada)} (${umur} mnt lalu)\n` +
    "T trending · K KOL · A grup alpha · W wallet terbukti · M meta · V volume · ❔ data belum lengkap\n";
  const baris = t.daftar.map((d) => {
    const tanda = d.lengkap ? "" : " ❔";
    return `${d.peringkat}. $${d.symbol ?? "?"} ${d.chain} MC ${uang(d.mcapUsd)} · ${umurTeks(d.umurJam)} · skor ${d.skor} · ${d.nSumber} sumber${tanda} \`${d.ca}\``;
  });
  return (kepala + baris.join("\n") + "\n\n/semesta hasil — rapor ukur semesta vs populasi alert").slice(0, 3900);
}

let jalan = false;
/** Job `semesta30` (baku 10 menit): hitung semesta, simpan episode, kirim kartu 10 besar & kartu harian, label rapor. */
export async function semesta30Tick(): Promise<void> {
  const c = getConfig().semesta30;
  if (!c.aktif || jalan) return;
  jalan = true;
  const t0 = Date.now();
  try {
    const db = getDb();
    const kini = Date.now();
    const h = hitungSemesta(db, kini, opsiDariConfig());
    const { baru, keluar } = simpanSemesta(db, h.daftar, kini);
    kvSetJson(KV_TERKINI, {
      pada: kini, n: h.daftar.length,
      daftar: h.daftar.map((k) => ({ peringkat: k.peringkat, chain: k.chain, ca: k.ca, symbol: k.symbol, skor: k.skor, nSumber: k.nSumber, lengkap: k.lengkap, umurJam: k.umurJam, mcapUsd: k.mcapUsd })),
    } satisfies RingkasTerkini);

    for (const k of h.daftar) {
      if (k.peringkat > 10) continue;
      if (!baru.some((b) => b.chain === k.chain && b.ca === k.ca) && (kvGet(KV_KARTU10 + kunci(k.chain, k.ca)) ?? null) !== null) continue;
      if (!bolehKartu10(db, k.chain, k.ca, kini)) continue;
      const teks = kartuMasuk10(k, barisVolumeToken(db, k.chain, k.ca));
      notify(teks); notifySinyal(teks);
    }

    const hari = jakartaDateKey();
    if (jakartaHour() === c.jamKartuHarian && kvGet(KV_KARTU_HARIAN) !== hari) {
      kvSet(KV_KARTU_HARIAN, hari);
      const teks = teksSemesta(h, kini).slice(0, 3900);
      notify(teks); notifySinyal(teks);
    }

    const nLabel = labelSemesta(db, kini);
    logger.info(
      { n: h.daftar.length, baru: baru.length, keluar, kandidat: h.nKandidat, tolak: h.nTolak, label: nLabel, ms: Date.now() - t0 },
      `semesta30: ${h.daftar.length} anggota (${baru.length} baru, ${keluar} keluar) dari ${h.nKandidat} kandidat`,
    );
  } catch (err) {
    logger.warn({ err: String(err) }, "semesta30 gagal");
  } finally {
    jalan = false;
  }
}
