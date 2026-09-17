// ============================================================================
// DAFTAR KOL VALID (roster) — 17 Sep 2026, perintah pemilik: "influencer-influencer kripto yang valid kamu
// harus punya Twitter-nya."
//
// PERTANYAAN YANG DIJAWAB MODUL INI: dari semua handle yang pernah lewat di data kita (fomo_wallet, kol_fomo,
// sumber_china, x_sebut, sebutan pemilik), SIAPA yang punya akun X yang bisa kita baca, dan siapa di antara
// mereka yang call-nya benar-benar jalan?
//
// ATURAN VALIDASI (sengaja keras, sengaja pelit):
//   • Validasi = REKAM JEJAK CALL, bukan follower. kol_fomo.followers sudah ada dan tidak dipakai di sini sama
//     sekali: unipcs 650 rb follower tidak membuat call-nya benar.
//   • Satu call = satu posting X yang memuat CA (atau ticker yang cocok token yang kita kenal) DAN punya harga
//     acuan pada detik posting. Tanpa harga acuan, posting itu bukan call terverifikasi — dibuang, bukan dihitung 0.
//   • Ambang vonis: n_call ≥ MIN_CALL (5). Di bawah itu statusnya "belum" — BELUM DINILAI, bukan "jelek".
//     Ini penting: 90 % handle akan berstatus "belum" di hari pertama karena x_sebut baru mulai mengisi.
//   • "ditolak" hanya untuk sebab yang tidak bergantung jumlah sampel: handle diblokir pemilik
//     (uji.handleBlokir), atau n_call ≥ MIN_CALL dengan hasil jelek (rug7 tinggi / hit24 nol).
//
// JENIS MAIN (tambahan pemilik, 17 Sep 2026: "tidak selalu berminggu-minggu seperti ARGUS; di proyek harian pun
// ada — beda mcap beda proyek"). Tiap handle diberi HORIZON (harian ≤24 j / mingguan ≤7 h / bulanan ≤30 h),
// TIER MCAP saat ia memposting, dan DRAWDOWN LANJUTAN setelah zonanya tersentuh. Vonis memakai `hitHorizon` —
// KOL harian diukur pada 24 jam, KOL mingguan pada 7 hari, KOL bulanan pada 30 hari.
//
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// TIGA KOREKSI ASISTEN PM (18 Sep 2026, astra/jawaban/STATUS-20260918.md) — ini yang membedakan versi ini dari
// versi 17 Sep, dan ketiganya menjawab cara yang sama untuk berbohong pada diri sendiri:
//
// 1. MATURITAS (censoring ≠ negatif). Versi lama membagi jumlah hit dengan SELURUH call (`s.n`), termasuk call
//    yang jendelanya belum lewat. Call kemarin belum punya 7 hari ke depan; menghitungnya sebagai "tidak kena"
//    membuat setiap KOL yang rajin posting terlihat makin buruk hanya karena ia baru saja posting. Sekarang
//    penyebutnya `nEligible24/7d/30d` = call yang jendelanya SUDAH LENGKAP, dan sisanya dilaporkan sebagai
//    `pending` — bukan nol. Call pending yang KEBETULAN sudah 2× pun tidak ikut ke pembilang: memasukkan
//    peristiwa yang sudah terjadi tetapi membuang non-peristiwa yang belum matang akan membalik biasnya ke atas.
//
// 2. HORIZON BULANAN DIUKUR DI 30 HARI, bukan 7. Versi lama memakai `hit7h` untuk horizon bulanan — persis
//    kesalahan "menilai KOL bulanan dengan penggaris pendek" yang dokumen ini sendiri larang.
//
// 3. HORIZON TANPA HINDSIGHT. Versi lama menentukan horizon dari median waktu puncak PADA KUMPULAN HASIL YANG
//    SEDANG DINILAI: seorang KOL jadi "bulanan" karena pemenangnya kebetulan puncaknya lambat, lalu ia dinilai
//    di jendela 30 hari tempat hit paling mudah. Sekarang horizon datang dari (a) RENCANA yang ia tulis sendiri
//    di posting ("scalp"/"swing"/"serok"/"tahan"/"jangka" — parser beku `kolCall.horizonDariRencana`), atau
//    (b) HISTORI CALL SEBELUMNYA yang puncaknya sudah terjadi SEBELUM call yang dinilai ditulis. Asalnya
//    disimpan di `horizon_sumber` supaya pembaca tahu penggarisnya datang dari mana.
//
// Ikutan koreksi yang sama: `retrospective` ("$X udah 10× dari call ane kemarin") BUKAN call dan tidak masuk
// penyebut mana pun — lihat `kolCall.KelasCall`. Dan `backfill` (jalur harga dari candle bursa) dipisah dari
// `prospektif` (yang kita saksikan sendiri) di SEMUA statistik, bukan hanya di satu kolom hitungan.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────
//
// HORIZON MASIH KOSONG → handle tetap "belum", BUKAN ditolak dengan penggaris 24 jam (18 Sep 2026: begitu
// resolusi sebutan menaikkan @lordjewawut ke 5 call, aturan lama langsung menjatuhkannya di 24 jam — persis
// kesalahan yang dokumen ini larang). Kecualinya hanya bila ≥minCall call-nya sudah matang penuh (30 hari) dan
// tetap jarang ≥2× di seluruh jendela: itu vonis yang sah tanpa horizon.
//
// IDENTITAS DIPISAH DUA BENDERA (koreksi Asisten PM): `xAda` = timeline X-nya benar-benar pernah kita baca;
// `identitasTerverifikasi` = ada TAUTAN LINTAS-PLATFORM eksplisit (field `twitter` fomoscan / bio) yang
// membuktikan handle Fomo dan handle X itu orang yang sama. Handle Fomo yang dipakai apa adanya sebagai handle
// X hanya DUGAAN — 5 dari 58 profil fomoscan yang kita periksa memang cocok, tetapi itu bukan bukti untuk 981
// handle lainnya.
//
// JALUR HARGA BOLEH DARI BACKFILL (18 Sep 2026, migrasi 077): call lama yang tokennya tak pernah kita potret
// dinilai dari `harga_backfill` (OHLCV GeckoTerminal). Itu SELALU dihitung terpisah di kolom `n_call_backfill`
// dan ikut tercetak di alasan vonis — vonis yang bersandar pada candle bursa tidak sekuat vonis dari snapshot
// yang kita saksikan sendiri.
//
// KOLOM ALERT DIPISAH: alert_hit18 dihitung dari kol_alert (copyfomo) dan TIDAK PERNAH dicampur ke n_call/hit24.
// Alert copyfomo adalah jejak BELI on-chain yang dilaporkan pihak ketiga; call X adalah ucapan si orang sendiri.
// Mencampurnya akan membuat handle yang rajin di-alert terlihat "valid" tanpa pernah ngomong apa pun.
//
// BATAS TEGAS: modul ini TIDAK membuka posisi, TIDAK mengirim kartu 📣, TIDAK menyentuh live. Kartu untuk
// posting baru handle valid adalah tugas modul kolCall (agen lain); modul itu memanggil `handleValid()` /
// `callDariPosting()` dari sini supaya daftar valid hanya ada satu salinan; parser call-nya sendiri
// dipinjam BALIK dari kolCall.ekstrakCall, jadi tidak ada dua parser yang bisa berbeda pendapat.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getText } from "../util/http.js";
import { logger } from "../util/logger.js";
import { ekstrakCall as ekstrakCallKol, type JenisCall, type KelasCall } from "./kolCall.js";
import { punyaBackfill } from "./hargaBackfill.js";

/** Ambang call terverifikasi sebelum sebuah handle boleh divonis sama sekali. */
export const MIN_CALL = 5;

export type StatusRoster = "valid" | "belum" | "ditolak";

/** Dari mana penggaris horizon datang. `null` = belum ada penggaris yang sah (bukan "harian"). */
export type SumberHorizon = "rencana" | "histori" | null;

/** Hitungan per jendela: berapa call yang jendelanya lengkap, berapa yang masih pending, berapa yang kena. */
export interface Jendela {
  /** call yang jendelanya SUDAH lengkap — satu-satunya penyebut yang sah */
  eligible: number;
  /** call yang jendelanya belum lewat. Bukan gagal, bukan nol: belum jatuh tempo. */
  pending: number;
  /** bagian eligible yang mencapai ≥2×. `null` bila belum ada satu pun call eligible. */
  hit: number | null;
}

const JENDELA_KOSONG: Jendela = { eligible: 0, pending: 0, hit: null };

export interface BarisRoster {
  handleX: string;
  handleFomo: string | null;
  wallet: Record<string, string>;
  chain: string | null;
  sumber: string[];
  /** timeline X-nya benar-benar pernah kita baca (x_sebut) */
  xAda: boolean;
  /** ada TAUTAN lintas-platform eksplisit (fomoscan `twitter` / bio) — handle Fomo = handle X TERBUKTI, bukan diduga */
  identitasTerverifikasi: boolean;
  identitasSumber: string | null;
  nCall: number;
  /** call yang jalur harganya kita saksikan sendiri (bukan candle bursa) */
  nCallProspektif: number;
  /** berapa dari nCall yang jalur harganya datang dari backfill (candle bursa), bukan snapshot kita sendiri */
  nCallBackfill: number;
  /** posting ber-token yang bercerita HASIL sesudah naik — sengaja TIDAK dihitung sebagai call */
  nRetrospektif: number;
  /** hitungan kelas posting ber-token: mention/plan/entry/update/exit/retrospective */
  kelas: Record<KelasCall, number>;
  // === per jendela (eligible / pending / hit) — penyebutnya call MATANG, bukan seluruh call ===
  j24: Jendela;
  j7d: Jendela;
  j30d: Jendela;
  hit24: number | null;           // = j24.hit (dipertahankan: dibaca modul & laporan lama)
  hit72: number | null;
  hit7h: number | null;           // = j7d.hit
  hit30h: number | null;          // = j30d.hit
  rug7: number | null;
  /** penyebut rug7: call yang jendela 7 harinya sudah lengkap */
  nEligibleRug: number;
  puncakMed: number | null;
  nZona: number;
  nZonaSentuh: number;
  // jenis main (perintah pemilik: "beda mcap beda proyek; tidak selalu berminggu-minggu")
  horizon: Horizon | null;
  /** 'rencana' = dari kata di postingnya sendiri · 'histori' = dari call sebelumnya · null = belum ada */
  horizonSumber: SumberHorizon;
  jamPuncakMed: number | null;    // deskriptif saja — TIDAK LAGI dipakai menentukan horizon (hindsight)
  jam2xMed: number | null;
  hitHorizon: number | null;      // hit ≥2× DI HORIZONNYA SENDIRI — inilah angka yang dipakai vonis
  nEligibleHorizon: number;
  nPendingHorizon: number;
  /** angka yang sama, tetapi HANYA dari call yang kita saksikan sendiri (tanpa backfill) */
  hitHorizonProspektif: number | null;
  nEligibleHorizonProspektif: number;
  tierMcap: TierMcap | null;
  mcapMed: number | null;
  ddMed: number | null;           // penurunan lanjutan median sesudah zonanya tersentuh
  nRencana: number;               // posting bergaya "narasi + zona + tahan"
  nAlert: number;
  alertHit18: number | null;
  status: StatusRoster;
  alasan: string;
}

// ---------------------------------------------------------------------------
// 1. KANDIDAT
// ---------------------------------------------------------------------------

export const normHandle = (h: string | null | undefined): string =>
  String(h ?? "").trim().replace(/^@/, "").replace(/^KANDIDAT:/i, "").trim().toLowerCase();

/** Handle X yang sah secara bentuk (X: 1–15 karakter alfanumerik/underscore; kita longgarkan ke 20 seperti xSebut). */
export const handleSah = (h: string): boolean => /^[a-z0-9_]{1,20}$/.test(h);

/** Handle yang pemilik sebut langsung (17 Sep 2026). Selalu masuk roster walau belum ada jejaknya di DB. */
export const HANDLE_PEMILIK = [
  "lordjewawut", "magersih", "socratesxbt", "talonxbt", "alytcihuy",
  "andri_snnn", "yizhuosol", "minarafun", "arc", "minara",
];

export interface Kandidat { handleX: string; handleFomo: string | null; wallet: Record<string, string>; chain: string | null; sumber: Set<string> }

/** kv `trader_inti` dari DB yang dioper (uji sintetis memakai DB memori, bukan hunter.db). */
function bacaTraderInti(db: Database.Database): string[] {
  try {
    const r = db.prepare("SELECT value v FROM kv WHERE key = 'trader_inti'").get() as { v: string } | undefined;
    const d = r ? JSON.parse(r.v) : [];
    return Array.isArray(d) ? d.map(String) : [];
  } catch { return []; }
}

/**
 * Kumpulkan kandidat handle X dari SEMUA sumber yang sudah ada di DB, tanpa satu pun permintaan jaringan.
 * fomoscan (tautan x.com resmi) ditambahkan terpisah lewat `lengkapiDariFomoscan` karena itu butuh jaringan.
 */
export function kumpulkanKandidat(db: Database.Database = getDb(), now = Date.now()): Map<string, Kandidat> {
  const out = new Map<string, Kandidat>();
  const ambil = (h: string, sumber: string): Kandidat | null => {
    const k = normHandle(h);
    if (!handleSah(k)) return null;
    const ada = out.get(k) ?? { handleX: k, handleFomo: null, wallet: {}, chain: null, sumber: new Set<string>() };
    ada.sumber.add(sumber);
    out.set(k, ada);
    return ada;
  };

  // (b) sebutan pemilik — prioritas, tidak boleh hilang walau tanpa jejak
  for (const h of HANDLE_PEMILIK) ambil(h, "pemilik");

  // (a) handle Fomo: trader_inti (kv) + fomo_wallet (dengan alamatnya) + kol_fomo (papan Elit Global).
  // kv dibaca lewat `db` yang dioper (bukan kvGetJson global) supaya uji sintetis bisa memakai DB memori.
  for (const h of bacaTraderInti(db)) {
    const k = ambil(h, "fomo");
    if (k) k.handleFomo = normHandle(h);
  }
  const perChain = new Map<string, Map<string, number>>();
  try {
    const rows = db.prepare("SELECT handle, chain, wallet, hits FROM fomo_wallet").all() as Array<{ handle: string; chain: string; wallet: string; hits: number }>;
    for (const r of rows) {
      const k = ambil(r.handle, "fomo");
      if (!k) continue;
      k.handleFomo = normHandle(r.handle);
      k.wallet[r.chain] = r.wallet;
      const p = perChain.get(k.handleX) ?? new Map<string, number>();
      p.set(r.chain, (p.get(r.chain) ?? 0) + (r.hits || 1));
      perChain.set(k.handleX, p);
    }
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: fomo_wallet tak terbaca"); }
  try {
    const rows = db.prepare("SELECT handle, chain, wallet FROM kol_fomo WHERE handle IS NOT NULL AND aktif = 1").all() as Array<{ handle: string; chain: string | null; wallet: string | null }>;
    for (const r of rows) {
      const k = ambil(r.handle, "leaderboard");
      if (!k) continue;
      k.handleFomo = normHandle(r.handle);
      if (r.wallet && r.chain && !k.wallet[r.chain]) k.wallet[r.chain] = r.wallet;
    }
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: kol_fomo tak terbaca"); }

  // (d) leaderboard publik yang sudah kita cermin: sumber_china (985monitor / rhtrenches)
  try {
    const rows = db.prepare(
      "SELECT handle, chain, wallet, COUNT(*) n FROM sumber_china WHERE handle IS NOT NULL AND handle <> '' GROUP BY lower(handle) ORDER BY n DESC LIMIT 300",
    ).all() as Array<{ handle: string; chain: string | null; wallet: string | null; n: number }>;
    for (const r of rows) {
      const k = ambil(r.handle, "leaderboard");
      if (!k) continue;
      k.handleFomo = k.handleFomo ?? normHandle(r.handle);
      if (r.wallet && r.chain && !k.wallet[r.chain]) k.wallet[r.chain] = r.wallet;
    }
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: sumber_china tak terbaca"); }

  // (c) siapa pun yang timeline X-nya sudah pernah kita baca (kapan pun — handle yang sedang sepi tetap harus
  //     ada di roster supaya call lamanya ikut dinilai), plus akun yang paling sering di-mention/di-RT 48 jam.
  try {
    for (const r of db.prepare("SELECT DISTINCT handle FROM x_sebut").all() as Array<{ handle: string }>) ambil(r.handle, "x_sebut");
    const rows = db.prepare("SELECT teks FROM x_sebut WHERE waktu > ?").all(now - 48 * 3_600_000) as Array<{ teks: string }>;
    const sebut = new Map<string, number>();
    for (const r of rows) {
      for (const m of String(r.teks ?? "").matchAll(/@([A-Za-z0-9_]{2,20})/g)) {
        const k = normHandle(m[1]!);
        if (k) sebut.set(k, (sebut.get(k) ?? 0) + 1);
      }
    }
    for (const [h, n] of [...sebut].sort((a, b) => b[1] - a[1])) {
      if (n < 2) break;                                 // sekali sebut = kebisingan
      ambil(h, "x_sebut");
    }
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: x_sebut tak terbaca"); }

  // chain fokus = chain dengan bukti wallet terbanyak
  for (const [h, p] of perChain) {
    const k = out.get(h);
    if (!k) continue;
    k.chain = [...p].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }
  return out;
}

/**
 * Tautan X RESMI dari halaman publik fomoscan.sh/<handle> (field `twitter` di data yang dirender server).
 * Dipanggil terbatas (`maks`, baku 60) dengan jeda `jedaDetik` — halaman publik, tanpa login, tanpa kunci.
 * Mengembalikan peta handleFomo → handleX. `null` berarti profilnya memang tidak menautkan X.
 */
export function ekstrakTwitterFomoscan(html: string): string | null {
  // dirender sebagai JSON yang di-escape di dalam HTML: \"twitter\":\"https://x.com/frankdegods\"
  const m = html.match(/twitter\\?"\s*:\s*\\?"(?:https?:)?\\?\/\\?\/(?:www\.)?(?:x|twitter)\.com\\?\/([A-Za-z0-9_]{1,20})/i)
    ?? html.match(/"twitter"\s*:\s*"(?:https?:)?\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,20})/i);
  return m ? normHandle(m[1]!) : null;
}

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function lengkapiDariFomoscan(handleFomo: string[], maks = 60, jedaDetik = 2, timeoutMs = 15_000): Promise<Map<string, string | null>> {
  const hasil = new Map<string, string | null>();
  const daftar = handleFomo.slice(0, maks);
  for (let i = 0; i < daftar.length; i++) {
    const h = daftar[i]!;
    try {
      const html = await getText(`https://www.fomoscan.sh/wallet-checker/${encodeURIComponent(h)}`, { timeoutMs, headers: { accept: "text/html" } });
      hasil.set(h, ekstrakTwitterFomoscan(html));
    } catch (err) {
      logger.debug({ handle: h, err: String(err) }, "kol-roster: fomoscan gagal");
    }
    if (i < daftar.length - 1) await tidur(jedaDetik * 1000);
  }
  return hasil;
}

// ---------------------------------------------------------------------------
// 2. CALL: ekstraksi & penilaian
// ---------------------------------------------------------------------------

export interface CallX {
  handle: string;
  tweetId: string;
  waktu: number;
  teks: string;
  ticker: string[];
  ca: string[];
  chain: string | null;
  /** Sikap posting menurut kolCall: rencana / sudah-beli / tp / exit / peringatan / sebut. */
  jenis: JenisCall;
  /** Kelas statistik menurut kolCall. `retrospective` TIDAK pernah dihitung sebagai call. */
  kelas: KelasCall;
  /** Horizon yang ia rencanakan sendiri di teks — penggaris tanpa hindsight. */
  horizonRencana: Horizon | null;
  /** Zona/rencana yang ia sebut sendiri (kolCall: angka "3.5m - 2m" dibaca sebagai MCAP). null = tanpa rencana. */
  zona: { lo: number; hi: number; satuan: "harga" | "mcap" } | null;
}

/**
 * Sebuah posting X menjadi CALL bila memuat CA atau ticker.
 *
 * PARSER TIDAK DIGANDAKAN: ticker/CA/chain/zona/jenis seluruhnya datang dari `kolCall.ekstrakCall` (modul
 * pelaksana lain, 17 Sep 2026). Roster hanya MEMBUNGKUS hasilnya dengan identitas posting (handle, id, waktu).
 * Kalau kolCall memperbaiki cara membaca "ane nunggu di 3.5m - 2m", roster ikut membaik tanpa disentuh.
 */
export function callDariPosting(teks: string, handle: string, tweetId: string, waktu: number): CallX | null {
  const e = ekstrakCallKol(teks);
  if (!e.ticker.length && !e.ca.length) return null;
  const zona = e.zonaLo !== null && e.zonaHi !== null && e.satuan
    ? { lo: e.zonaLo, hi: e.zonaHi, satuan: e.satuan }
    : null;
  return {
    handle: normHandle(handle), tweetId, waktu, teks: teks.slice(0, 280),
    ticker: e.ticker, ca: e.ca, chain: e.chain,
    jenis: e.jenis, kelas: e.kelas, horizonRencana: e.horizonRencana, zona,
  };
}

/** Baca call 14 hari dari x_sebut (tabel yang diisi xSebutTick dari RSS Nitter). */
export function callDariXSebut(hari: number, db: Database.Database = getDb(), now = Date.now()): CallX[] {
  let rows: Array<{ handle: string; tweet_id: string; waktu: number; teks: string }> = [];
  try {
    rows = db.prepare("SELECT handle, tweet_id, waktu, teks FROM x_sebut WHERE waktu > ? ORDER BY waktu").all(now - hari * 86400e3) as typeof rows;
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: x_sebut tak terbaca"); return []; }
  const out: CallX[] = [];
  for (const r of rows) {
    const c = callDariPosting(r.teks, r.handle, r.tweet_id, r.waktu);
    if (c) out.push(c);
  }
  return out;
}

export type Horizon = "harian" | "mingguan" | "bulanan";
export type TierMcap = "mikro" | "kecil" | "menengah" | "besar";

/** Lebar jendela tiap horizon, dalam jam. Ini juga ambang MATURITAS: di bawahnya call masih `pending`. */
export const JENDELA_JAM: Record<Horizon, number> = { harian: 24, mingguan: 24 * 7, bulanan: 24 * 30 };

/** Jam tindak lanjut yang membuat sebuah call dianggap MATANG PENUH = jendela terpanjang yang kita ukur. */
export const JAM_MATANG_PENUH = JENDELA_JAM.bulanan;

export interface HasilCall {
  hit24: boolean; hit72: boolean; hit7h: boolean; hit30h: boolean;
  rug7: boolean;
  puncak: number;                       // puncak 24 jam ÷ harga saat posting (pembanding lama, tetap dipertahankan)
  /** Jam dari posting ke puncak tertinggi di jendela teramati. DESKRIPTIF — bukan lagi penentu horizon. */
  jamPuncak: number | null;
  /** Jam ke sentuhan 2× PERTAMA; null bila tidak pernah tercapai di jendela. */
  jam2x: number | null;
  /** Jam tindak lanjut yang benar-benar tersedia (call kemarin belum punya 7 hari ke depan). */
  jamTerpantau: number;
  mcap0: number | null;
  zonaSentuh: boolean | null;
  /** Penurunan LANJUTAN setelah zonanya tersentuh (0,35 = −35 %). null bila zona tak disebut / tak tersentuh. */
  ddSetelahZona: number | null;
  /** true = jalur harganya (sebagian/seluruhnya) dari `harga_backfill`, bukan pengamatan langsung kita. */
  dariBackfill: boolean;
}

/** Ambang horizon (jam). Harian = puncak biasanya datang dalam sehari; mingguan = dalam sepekan. */
export const AMBANG_HORIZON = { harian: JENDELA_JAM.harian, mingguan: JENDELA_JAM.mingguan };

/**
 * Horizon dari sebuah median jam-ke-puncak.
 *
 * PERINGATAN PEMAKAIAN (18 Sep 2026): fungsi ini TIDAK BOLEH dipanggil dengan waktu puncak dari call yang
 * sedang dinilai — itu hindsight. Pemakaian yang sah hanya `horizonDariHistori` (call yang puncaknya sudah
 * terjadi sebelum call yang dinilai ditulis).
 */
export function horizonDari(jamPuncakMed: number | null): Horizon | null {
  if (jamPuncakMed === null || !Number.isFinite(jamPuncakMed)) return null;
  if (jamPuncakMed <= AMBANG_HORIZON.harian) return "harian";
  if (jamPuncakMed <= AMBANG_HORIZON.mingguan) return "mingguan";
  return "bulanan";
}

const med = (a: number[]): number | null => { const z = a.filter(Number.isFinite).sort((x, y) => x - y); return z.length ? z[Math.floor(z.length / 2)]! : null; };

/** Satu call sebelumnya, sebagaimana diketahui pada saat call berikutnya ditulis. */
export interface CallSebelumnya { waktu: number; jamPuncak: number | null }

/**
 * Horizon dari HISTORI call yang sudah selesai SEBELUM `waktuCall` — penggaris tanpa hindsight.
 *
 * Dua saringan yang membuatnya kausal, dan keduanya perlu:
 *   • call lama harus punya tindak lanjut PANJANG sebelum call baru ditulis — minimal satu jendela mingguan
 *     (168 jam), bukan 48 jam. Sebab: waktu-ke-puncak itu sendiri tersensor. Call yang baru diamati 2 hari
 *     TIDAK MUNGKIN menunjukkan puncak di hari ke-20, jadi histori pendek selalu berbunyi "harian" dan akan
 *     menjatuhkan KOL bulanan dengan penggaris sehari — persis kesalahan yang koreksi ini perbaiki.
 *     (Nyata: @lordjewawut terbaca "harian" dari histori 14 hari, padahal arsip 6 minggunya menunjukkan
 *     6 dari 8 call baru ≥2× setelah 19–23 hari.)
 *   • puncaknya harus sudah terjadi sebelum call baru ditulis (`jamPuncak ≤ jam yang tersedia waktu itu`) —
 *     kalau puncaknya baru datang minggu depan, penulis call ini belum mungkin mengetahuinya.
 * Tanpa saringan kedua, "histori" hanyalah hindsight yang dipindahkan satu baris ke atas.
 */
export function horizonDariHistori(sebelum: CallSebelumnya[], waktuCall: number, minSampel = 3): Horizon | null {
  const pakai: Array<{ jamPuncak: number; tersedia: number }> = [];
  for (const p of sebelum) {
    if (p.jamPuncak === null) continue;
    const tersedia = (waktuCall - p.waktu) / 3600e3;
    if (tersedia + 1e-9 < JENDELA_JAM.mingguan || p.jamPuncak > tersedia) continue;
    pakai.push({ jamPuncak: p.jamPuncak, tersedia });
  }
  if (pakai.length < minSampel) return null;
  const h = horizonDari(med(pakai.map((p) => p.jamPuncak)));
  if (!h) return null;
  // PENGGARIS HARUS BISA MELIHAT LEBIH JAUH DARI JAWABANNYA SENDIRI. Kalau kita hanya menonton 7 hari, "puncak
  // datang dalam sehari" bisa saja berarti "puncak sebenarnya belum datang". Jadi 'harian' baru sah bila call
  // lamanya sempat ditonton sepekan, dan 'mingguan' baru sah bila sempat ditonton sebulan. Bila tidak: null,
  // dan handle itu berstatus "belum" — bukan divonis dengan penggaris yang kita tahu terlalu pendek.
  const butuh: Record<Horizon, number> = {
    harian: JENDELA_JAM.mingguan, mingguan: JENDELA_JAM.bulanan, bulanan: JENDELA_JAM.bulanan,
  };
  return pakai.filter((p) => p.tersedia + 1e-9 >= butuh[h]).length >= minSampel ? h : null;
}

/** Tier mcap saat ia memposting. "beda mcap beda proyek" — proyek $80 rb dan proyek $20 jt bukan main yang sama. */
export function tierDari(mcapMed: number | null): TierMcap | null {
  if (mcapMed === null || !(mcapMed > 0)) return null;
  if (mcapMed < 100_000) return "mikro";
  if (mcapMed < 1_000_000) return "kecil";
  if (mcapMed < 10_000_000) return "menengah";
  return "besar";
}

interface TitikHarga { ts: number; h: number }

interface JalurHarga {
  harga0: number;                                    // harga pada detik posting
  maks24: number; maks72: number; maks7h: number; maks30h: number;
  min7: number;
  low24: number;                                     // dasar 24 jam (untuk cek zona tersentuh)
  mcap0: number | null;
  deret: TitikHarga[] | null;                        // hanya diisi jalur RINCI (penilaian call), bukan jalur alert
  /** true = sebagian jalurnya datang dari `harga_backfill` (candle bursa), bukan pengamatan kita sendiri. */
  dariBackfill: boolean;
}

/**
 * Potongan SQL jalur harga. Sumbernya tiga: `mikro_token` & `token_snapshots` (pengamatan kita) dan sejak
 * 18 Sep 2026 `harga_backfill` (OHLCV GeckoTerminal, migrasi 077) untuk call lama yang saat itu tidak kita
 * potret sama sekali. Kolom `bf` membawa asal-usulnya sampai ke vonis — call yang hanya berdiri di atas
 * backfill WAJIB dilaporkan sebagai "dari backfill", bukan disamakan dengan call yang kita saksikan sendiri.
 */
function sumberHarga(db: Database.Database): string {
  const bf = punyaBackfill(db)
    ? " UNION ALL SELECT ts ts, harga h, 1 bf FROM harga_backfill WHERE token_id = ? AND ts BETWEEN ? AND ? AND harga > 0"
    : "";
  return "SELECT ts ts, harga h, 0 bf FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? AND harga > 0"
    + " UNION ALL SELECT ts ts, price_usd h, 0 bf FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0"
    + bf;
}

/** Parameter untuk `sumberHarga` (2 atau 3 kali triplet token/rentang, tergantung ada tidaknya harga_backfill). */
function paramHarga(db: Database.Database, tokenId: number, a: number, b: number): unknown[] {
  const p = [tokenId, a, b, tokenId, a, b];
  return punyaBackfill(db) ? [...p, tokenId, a, b] : p;
}

/**
 * Harga (dan mcap) ACUAN pada detik posting. Snapshot kita dulu; bila tidak ada satu pun — kasus semua call
 * lama yang tokennya belum pernah masuk semesta kita — dipakai `harga_backfill`, dan mcap-nya diturunkan dari
 * pasokan beredar hari ini (tokens.mcap ÷ tokens.harga). Kalau pasokan itu pun tidak diketahui, mcap dibiarkan
 * `null`: tier mcap dan zona bersatuan mcap memang tidak bisa dihitung, dan itu ditulis apa adanya.
 */
function qHarga0(db: Database.Database, tokenId: number, ts: number): { h: number; m: number | null; bf: boolean } | undefined {
  const s = db.prepare("SELECT price_usd h, mcap_usd m FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1")
    .get(tokenId, ts + 120e3) as { h: number; m: number | null } | undefined;
  if (s?.h) return { h: s.h, m: s.m, bf: false };
  if (!punyaBackfill(db)) return undefined;
  // backfill berformat candle JAM: titik ≤ ts dipakai, dengan toleransi 1 jam ke depan (candle yang memuat ts)
  const b = db.prepare("SELECT harga h FROM harga_backfill WHERE token_id = ? AND ts <= ? AND harga > 0 ORDER BY ts DESC LIMIT 1")
    .get(tokenId, ts + 3_600e3) as { h: number } | undefined;
  if (!b?.h) return undefined;
  const t = db.prepare("SELECT mcap_usd m, price_usd p FROM tokens WHERE id = ?").get(tokenId) as { m: number | null; p: number | null } | undefined;
  const rasio = t?.m && t.p && t.p > 0 ? t.m / t.p : null;
  return { h: b.h, m: rasio ? b.h * rasio : null, bf: true };
}

/**
 * Jalur harga MURAH (hanya MIN/MAX per rentang) — dipakai jalur alert copyfomo yang pasangannya ribuan.
 * Pola query mengikuti walletHebat.ts supaya angka roster dan angka wallet hebat berasal dari sumber yang sama.
 */
function jalurHarga(db: Database.Database, tokenId: number, ts: number): JalurHarga | null {
  const s0 = qHarga0(db, tokenId, ts);
  if (!s0?.h) return null;
  const rentang = (a: number, b: number): { mx: number | null; mn: number | null; bf: number | null } =>
    db.prepare(`SELECT MAX(h) mx, MIN(h) mn, MAX(bf) bf FROM (${sumberHarga(db)})`)
      .get(...paramHarga(db, tokenId, a, b)) as { mx: number | null; mn: number | null; bf: number | null };
  const j24 = rentang(ts, ts + 24 * 3600e3);
  if (j24.mx === null) return null;                    // tanpa jalur harga sesudahnya, call ini tidak terverifikasi
  const j7 = rentang(ts, ts + 7 * 86400e3);
  // harga pada detik posting ikut dihitung sebagai bagian jalur: harga itu memang terjadi, jadi zona yang
  // menyebut harga saat posting memang tersentuh, dan dasar 7 hari tidak boleh lebih tinggi dari harga masuk.
  const m7 = Math.max(j7.mx ?? j24.mx, s0.h);
  return {
    harga0: s0.h,
    maks24: Math.max(j24.mx, s0.h), maks72: Math.max(rentang(ts, ts + 72 * 3600e3).mx ?? j24.mx, s0.h),
    // jalur MURAH sengaja berhenti di 7 hari: satu-satunya pemakainya (alert copyfomo) hanya butuh 24 jam,
    // dan menambah satu rentang 30 hari berarti satu query lagi × ratusan pasangan di server 1 core.
    maks7h: m7, maks30h: m7,
    min7: Math.min(j7.mn ?? j24.mn ?? s0.h, s0.h),
    low24: Math.min(j24.mn ?? s0.h, s0.h), mcap0: s0.m, deret: null,
    dariBackfill: s0.bf || !!(j24.bf || j7.bf),
  };
}

/**
 * Jalur harga RINCI (deret waktu) — dipakai HANYA untuk menilai call, karena horizon ("berapa jam sampai
 * puncak") tidak bisa dijawab MAX(). Mahal, maka dibatasi `maksTitik` baris dan hanya dipanggil untuk posting
 * yang sudah lolos pencocokan token (di produksi 17 Sep 2026: 8 posting dari 326).
 */
function jalurRinci(db: Database.Database, tokenId: number, ts: number, sampai: number, maksTitik = 20_000): JalurHarga | null {
  const s0 = qHarga0(db, tokenId, ts);
  if (!s0?.h) return null;
  const deret = db.prepare(
    `SELECT ts, h, bf FROM (${sumberHarga(db)}) ORDER BY ts LIMIT ?`,
  ).all(...paramHarga(db, tokenId, ts, sampai), maksTitik) as Array<TitikHarga & { bf: number }>;
  if (!deret.length) return null;
  const hingga = (jam: number): TitikHarga[] => deret.filter((d) => d.ts <= ts + jam * 3600e3);
  const mx = (a: TitikHarga[]): number => a.reduce((m, d) => Math.max(m, d.h), s0.h);
  const mn = (a: TitikHarga[]): number => a.reduce((m, d) => Math.min(m, d.h), s0.h);
  const d24 = hingga(24);
  // TIAP JENDELA DIPOTONG PERSIS (18 Sep 2026). Versi lama memakai `mx(deret)` untuk maks7h, padahal `deret`
  // memanjang sampai 30 hari — jadi "hit 7 hari" sebenarnya hit 30 hari, dan horizon bulanan tidak punya angka
  // sendiri sama sekali. Dua pembacaan salah dari satu baris.
  const d7 = hingga(JENDELA_JAM.mingguan);
  return {
    harga0: s0.h,
    maks24: mx(d24), maks72: mx(hingga(72)), maks7h: mx(d7), maks30h: mx(hingga(JENDELA_JAM.bulanan)),
    min7: mn(d7), low24: mn(d24), mcap0: s0.m, deret,
    dariBackfill: s0.bf || deret.some((d) => d.bf === 1),
  };
}

/**
 * Token yang dimaksud sebuah call: resolusi tersimpan dulu, lalu CA (pasti), baru ticker (hanya bila SATU token
 * cocok — kalau ambigu, dibuang).
 *
 * RESOLUSI TERSIMPAN (`kol_sebut_resolusi`, migrasi 077) didahulukan karena di sanalah chain, zona mcap dan
 * likuiditas sudah ditimbang saat posting itu dibaca (dengan jaringan). Fungsi ini sinkron dan tanpa jaringan,
 * jadi tanpa baris itu ticker yang punya banyak kembaran akan selamanya dibuang sebagai "ambigu" walaupun
 * jawabannya sudah kita ketahui. Baris ber-`ambigu = 1` tetap TIDAK dipakai — itu memang jawaban "tidak tahu".
 */
export function cariToken(c: CallX, db: Database.Database = getDb(), now = Date.now()): { id: number; chain: string } | null {
  try {
    const tick = [...c.ticker.map((t) => t.toUpperCase()), ""];
    const tanda = tick.map(() => "?").join(",");
    const r = db.prepare(
      `SELECT token_id, chain FROM kol_sebut_resolusi
        WHERE handle = ? AND tweet_id = ? AND ambigu = 0 AND token_id IS NOT NULL AND UPPER(ticker) IN (${tanda})
        ORDER BY pada DESC LIMIT 1`,
    ).get(c.handle, c.tweetId, ...tick) as { token_id: number; chain: string } | undefined;
    if (r) return { id: r.token_id, chain: r.chain };
  } catch { /* tabel belum ada (migrasi 077 belum jalan) */ }
  for (const ca of c.ca) {
    const t = db.prepare("SELECT id, chain FROM tokens WHERE lower(address) = lower(?) ORDER BY last_updated_at DESC LIMIT 1").get(ca) as { id: number; chain: string } | undefined;
    if (t) return t;
  }
  for (const tk of c.ticker) {
    // ticker hanya dipercaya bila persis satu token aktif (60 hari) memakai simbol itu — kalau tidak, ambigu
    const rows = db.prepare(
      "SELECT id, chain FROM tokens WHERE upper(symbol) = upper(?) AND last_updated_at > ? ORDER BY last_updated_at DESC LIMIT 3",
    ).all(tk, now - 60 * 86400e3) as Array<{ id: number; chain: string }>;
    if (rows.length === 1) return rows[0]!;
  }
  return null;
}

/**
 * Nilai satu call. Jendela pengamatan = sampai `horizonMaksHari` (baku 30) ATAU sampai sekarang, mana yang lebih
 * dulu — call kemarin memang belum punya 7 hari ke depan, dan itu dicatat jujur di `jamTerpantau` supaya
 * penentuan horizon tidak memakai call yang belum matang.
 */
export function nilaiCall(c: CallX, db: Database.Database = getDb(), now = Date.now(), horizonMaksHari = 30): HasilCall | null {
  if (c.waktu > now - 24 * 3600e3) return null;        // belum genap 24 jam → belum bisa dinilai
  const tok = cariToken(c, db, now);
  if (!tok) return null;
  const sampai = Math.min(now, c.waktu + horizonMaksHari * 86400e3);
  const j = jalurRinci(db, tok.id, c.waktu, sampai);
  if (!j) return null;
  const puncak = j.maks24 / j.harga0;
  const deret = j.deret ?? [];

  // jam ke puncak & jam ke 2× pertama
  let tsPuncak = c.waktu, hPuncak = j.harga0, ts2x: number | null = null;
  for (const d of deret) {
    if (d.h > hPuncak) { hPuncak = d.h; tsPuncak = d.ts; }
    if (ts2x === null && d.h >= j.harga0 * 2) ts2x = d.ts;
  }
  const jamPuncak = hPuncak > j.harga0 ? (tsPuncak - c.waktu) / 3600e3 : null;

  // zona: tersentuh? lalu berapa jauh ia MASIH turun sesudah tersentuh (yang harus ditahan pemilik)
  let zonaSentuh: boolean | null = null;
  let ddSetelahZona: number | null = null;
  if (c.zona) {
    const batasHarga = c.zona.satuan === "harga"
      ? c.zona.hi
      : (j.mcap0 && j.mcap0 > 0 ? (c.zona.hi / j.mcap0) * j.harga0 : null);
    if (batasHarga !== null) {
      const sentuh = j.harga0 <= batasHarga ? { ts: c.waktu, h: j.harga0 } : deret.find((d) => d.h <= batasHarga);
      zonaSentuh = !!sentuh;
      if (sentuh) {
        const dasar = deret.filter((d) => d.ts >= sentuh.ts).reduce((m, d) => Math.min(m, d.h), sentuh.h);
        ddSetelahZona = sentuh.h > 0 ? 1 - dasar / sentuh.h : null;
      }
    }
  }
  return {
    hit24: puncak >= 2, hit72: j.maks72 / j.harga0 >= 2, hit7h: j.maks7h / j.harga0 >= 2,
    hit30h: j.maks30h / j.harga0 >= 2,
    rug7: j.min7 / j.harga0 <= 0.1,
    puncak, jamPuncak, jam2x: ts2x === null ? null : (ts2x - c.waktu) / 3600e3,
    jamTerpantau: (sampai - c.waktu) / 3600e3,
    mcap0: j.mcap0, zonaSentuh, ddSetelahZona, dariBackfill: j.dariBackfill,
  };
}

/** Kolom TERPISAH: hit ≥1,8× / 24 jam dari alert beli copyfomo (kol_alert), pola sama dengan walletHebat. */
export type PetaAlert = Map<string, { n: number; hit18: number | null }>;

/**
 * Kolom TERPISAH: hit ≥1,8× / 24 jam dari alert beli copyfomo (kol_alert), pola perhitungan sama dengan
 * walletHebat.ts supaya angkanya sebanding.
 *
 * DIBATASI DENGAN SENGAJA (`maks`, baku 300 pasangan handle×token, yang TERBARU dulu). Pengukuran 17 Sep 2026
 * di server produksi: satu pasangan butuh ≈0,6 dtk (lookup token + dua rentang harga), jadi 14 hari penuh
 * (≈3.800 alert) akan menyita ≈40 menit CPU. Server hanya punya 1 core dan bot berjalan di core yang sama —
 * lihat catatan "indeks lower() & event loop". Batas ini membuat rapor sedikit kurang lengkap tetapi TIDAK
 * PERNAH memblokir bot; `hitAlertPelan` dipakai job harian supaya event loop tetap bernapas.
 */
export function hitAlert(hari: number, db: Database.Database = getDb(), now = Date.now(), maks = 300): PetaAlert {
  const out: PetaAlert = new Map();
  for (const _ of langkahAlert(hari, db, now, maks, out)) { /* sinkron: habiskan sekaligus */ }
  return out;
}

/** Versi job harian: sama persis, tetapi melepas event loop tiap `jedaTiap` pasangan supaya bot tetap responsif. */
export async function hitAlertPelan(hari: number, db: Database.Database = getDb(), now = Date.now(), maks = 300, jedaTiap = 20): Promise<PetaAlert> {
  const out: PetaAlert = new Map();
  let i = 0;
  for (const _ of langkahAlert(hari, db, now, maks, out)) {
    if (++i % jedaTiap === 0) await new Promise((r) => setImmediate(r));
  }
  return out;
}

/** Inti perhitungan alert sebagai generator: satu `yield` per pasangan handle×token yang benar-benar dinilai. */
function* langkahAlert(hari: number, db: Database.Database, now: number, maks: number, out: PetaAlert): Generator<void> {
  let rows: Array<{ handle: string; chain: string | null; ca: string | null; harga: number | null; pada: number }> = [];
  try {
    // TERBARU dulu: kalau batas terpakai, yang tersisa adalah alert lama — bukan alert yang sedang relevan.
    rows = db.prepare("SELECT handle, chain, ca, harga, pada FROM kol_alert WHERE pada > ? AND arah = 'beli' AND ca IS NOT NULL ORDER BY pada DESC")
      .all(now - hari * 86400e3) as typeof rows;
  } catch (err) { logger.debug({ err: String(err) }, "kol-roster: kol_alert tak terbaca"); return; }
  const per = new Map<string, { n: number; a18: number }>();
  const lihat = new Set<string>();
  const qTok = db.prepare("SELECT id FROM tokens WHERE lower(address) = lower(?) ORDER BY last_updated_at DESC LIMIT 1");
  for (const r of rows) {
    if (lihat.size >= maks) break;
    const h = normHandle(r.handle);
    if (!h) continue;
    const kunci = `${h}|${r.chain}|${String(r.ca).toLowerCase()}`;
    if (lihat.has(kunci)) continue;                    // alert pertama handle×token saja
    lihat.add(kunci);
    yield;
    const tok = qTok.get(r.ca) as { id: number } | undefined;
    if (!tok) continue;
    const j = jalurHarga(db, tok.id, r.pada);
    if (!j) continue;
    const h0 = r.harga && r.harga > 0 ? r.harga : j.harga0;
    const s = per.get(h) ?? { n: 0, a18: 0 };
    s.n++;
    if (j.maks24 / h0 >= 1.8) s.a18++;
    per.set(h, s);
  }
  for (const [h, s] of per) out.set(h, { n: s.n, hit18: s.n ? s.a18 / s.n : null });
}

// ---------------------------------------------------------------------------
// 3. VONIS
// ---------------------------------------------------------------------------

export interface AmbangRoster { minCall: number; minHit24: number; maksRug7: number }
export const AMBANG_BAKU: AmbangRoster = { minCall: MIN_CALL, minHit24: 0.3, maksRug7: 0.5 };

/** Label jendela per horizon, dipakai di alasan vonis dan /kol supaya penggarisnya selalu tercetak. */
export const LABEL_JENDELA: Record<Horizon, string> = { harian: "≥2×/24 j", mingguan: "≥2×/7 h", bulanan: "≥2×/30 h" };

/** Bahan vonis. Semua angka hit sudah berpenyebut call MATANG (eligible), bukan seluruh call. */
export interface DasarVonis {
  nCall: number;
  rug7: number | null;
  nEligibleRug: number;
  xAda: boolean;
  horizon: Horizon | null;
  horizonSumber?: SumberHorizon;
  hitHorizon: number | null;
  nEligibleHorizon: number;
  nPendingHorizon: number;
  /** hit di jendela terpanjang (30 hari) + penyebutnya — dipakai jalur "matang penuh tanpa horizon" */
  hit30h?: number | null;
  nEligible30d?: number;
  nCallBackfill?: number | null;
}

/**
 * Vonis satu handle. Sengaja hanya tiga keluaran dan satu di antaranya berarti "saya belum tahu".
 * Handle yang diblokir pemilik langsung ditolak tanpa melihat angka — itu keputusan pemilik, bukan data.
 *
 * DUA SEBAB "BELUM" YANG BERBEDA, dan keduanya harus terbaca di alasannya:
 *   • sampel kurang  — call terverifikasinya belum ${minCall};
 *   • BELUM JATUH TEMPO — call-nya cukup, tetapi jendela horizonnya belum lewat (`pending`). Ini bukan hasil
 *     jelek; memaksakan vonis di sini sama saja menghitung call kemarin sebagai gagal.
 */
export function vonis(b: DasarVonis, diblokir: boolean, a: AmbangRoster = AMBANG_BAKU): { status: StatusRoster; alasan: string } {
  const bf = (b.nCallBackfill ?? 0) > 0 ? ` (${b.nCallBackfill} dari backfill)` : "";
  if (diblokir) return { status: "ditolak", alasan: "dibuang pemilik (uji.handleBlokir)" };
  if (!b.xAda) return { status: "belum", alasan: "timeline X-nya belum pernah terbaca (handle masih dugaan)" };
  if (b.nCall < a.minCall) return { status: "belum", alasan: `baru ${b.nCall} call terverifikasi (butuh ≥${a.minCall})` };
  // Rug pun butuh jendela lengkap: satu call kemarin yang jatuh 90 % tidak boleh menjadi "100 % call rug".
  if ((b.rug7 ?? 0) > a.maksRug7 && b.nEligibleRug >= a.minCall) {
    return { status: "ditolak", alasan: `${Math.round((b.rug7 ?? 0) * 100)} % dari ${b.nEligibleRug} call matang rug/−90 % dalam 7 hari${bf}` };
  }
  const h = b.horizon;
  // HORIZON BELUM DIKETAHUI (tak ada rencana tertulis & histori call sebelumnya belum cukup): jangan pakai
  // penggaris 24 jam. Menilai KOL yang mungkin bulanan dengan jendela sehari persis kesalahan yang dilarang
  // dokumen ini sendiri — dan "belum tahu horizonnya" itu murni soal UKURAN SAMPEL, sebab yang menurut aturan
  // modul ini tidak boleh berbuah "ditolak". Pengecualian supaya tidak jadi celah: bila ≥minCall call-nya sudah
  // MATANG PENUH (30 hari tindak lanjut) dan tetap jarang ≥2× di seluruh jendela, itu vonis yang sah.
  if (!h) {
    const matang = b.nEligible30d ?? 0;
    const nilaiPenuh = b.hit30h ?? 0;
    if (matang >= a.minCall && nilaiPenuh < a.minHit24) {
      return { status: "ditolak", alasan: `${matang} call matang penuh (30 hari), hanya ${Math.round(nilaiPenuh * 100)} % pernah ≥2×${bf}` };
    }
    return { status: "belum", alasan: `${b.nCall} call terverifikasi tetapi horizon belum terbaca (tak ada rencana tertulis, histori call sebelumnya <3) — belum ada penggaris yang sah${bf}` };
  }
  const label = LABEL_JENDELA[h];
  const asal = b.horizonSumber === "rencana" ? "rencana tertulis" : b.horizonSumber === "histori" ? "histori call sebelumnya" : "?";
  // MATURITAS: penyebutnya hanya call yang jendela horizonnya sudah lengkap. Call `pending` dilaporkan apa
  // adanya — censored bukan negatif (koreksi Asisten PM 18 Sep 2026).
  if (b.nEligibleHorizon < a.minCall) {
    return {
      status: "belum",
      alasan: `${b.nCall} call, baru ${b.nEligibleHorizon} yang jendela ${h} (${label}) nya lengkap`
        + `, ${b.nPendingHorizon} masih pending — vonis ditunda, bukan gagal${bf}`,
    };
  }
  const nilai = b.hitHorizon ?? 0;
  // Jalur harga yang dipinjam dari candle bursa TIDAK disembunyikan: vonis yang berdiri di atasnya harus
  // terbaca sebagai vonis yang lebih lemah daripada vonis dari snapshot yang kita saksikan sendiri.
  if (nilai < a.minHit24) {
    // MENOLAK BUTUH JENDELA TERPANJANG. "Belum 2× dalam 7 hari" bukan kegagalan selama call-nya masih mungkin
    // 2× dalam 30 hari — dan penggaris horizon kita sendiri tersensor oleh panjang jendela data. Jadi vonis
    // 'ditolak' karena hit rendah baru sah bila ≥minCall call-nya sudah MATANG PENUH. Kalau belum: 'belum'.
    // (Kasus nyata: @lordjewawut, 18 call dalam 14 hari, 11 %/24 j — arsip 6 minggunya menunjukkan 6 dari 8
    // call baru ≥2× setelah 19–23 hari. Aturan lama menolaknya; itu vonis dari data yang belum jatuh tempo.)
    const matang30 = b.nEligible30d ?? 0;
    if (matang30 < a.minCall) {
      return {
        status: "belum",
        alasan: `baru ${Math.round(nilai * 100)} % dari ${b.nEligibleHorizon} call matang ${label}, tetapi hanya ${matang30} call`
          + ` yang sudah matang penuh (30 hari) — vonis 'ditolak' ditahan sampai jendela terpanjang lewat${bf}`,
      };
    }
    return { status: "ditolak", alasan: `hanya ${Math.round(nilai * 100)} % dari ${b.nEligibleHorizon} call matang ${label}, ${matang30} matang penuh (butuh ≥${Math.round(a.minHit24 * 100)} %)${bf}` };
  }
  return {
    status: "valid",
    alasan: `${b.nEligibleHorizon} call matang ${h} (horizon dari ${asal}), ${Math.round(nilai * 100)} % ${label}`
      + `, ${b.nPendingHorizon} pending, rug ${Math.round((b.rug7 ?? 0) * 100)} %${bf}`,
  };
}

/** Label pendek untuk kartu 📣 kolCall: "harian · mikro <$100k · dd −38 %". Satu tempat saja supaya seragam. */
export function labelJenisMain(b: Pick<BarisRoster, "horizon" | "tierMcap" | "mcapMed" | "ddMed" | "chain">): string {
  const rentang: Record<TierMcap, string> = { mikro: "<$100k", kecil: "$100k–1 jt", menengah: "$1–10 jt", besar: ">$10 jt" };
  const bagian = [
    b.horizon ?? "horizon?",
    b.tierMcap ? `${b.tierMcap} ${rentang[b.tierMcap]}` : "tier mcap?",
  ];
  if (b.ddMed !== null && b.ddMed !== undefined) bagian.push(`dd setelah zona −${Math.round(b.ddMed * 100)} %`);
  if (b.chain) bagian.push(b.chain);
  return bagian.join(" · ");
}

// ---------------------------------------------------------------------------
// 3b. AKUMULASI PER HANDLE (maturitas + horizon kausal)
// ---------------------------------------------------------------------------

const KELAS_KOSONG = (): Record<KelasCall, number> =>
  ({ mention: 0, plan: 0, entry: 0, update: 0, exit: 0, retrospective: 0 });

interface Akum {
  kelas: Record<KelasCall, number>;
  nRetro: number;                       // posting ber-token yang bercerita hasil (tidak pernah jadi call)
  n: number; nBf: number; nPro: number; // call terverifikasi: total / dari backfill / kita saksikan sendiri
  h72: number;
  el: Record<Horizon, number>; hit: Record<Horizon, number>;            // semua call
  elPro: Record<Horizon, number>; hitPro: Record<Horizon, number>;      // hanya call prospektif
  elRug: number; rug: number;
  horizonCall: Array<{ h: Horizon; sumber: Exclude<SumberHorizon, null> }>;
  puncak: number[]; jamPuncak: number[]; jam2x: number[]; mcap: number[]; dd: number[];
  zona: number; sentuh: number;
}

const akumKosong = (): Akum => ({
  kelas: KELAS_KOSONG(), nRetro: 0, n: 0, nBf: 0, nPro: 0, h72: 0,
  el: { harian: 0, mingguan: 0, bulanan: 0 }, hit: { harian: 0, mingguan: 0, bulanan: 0 },
  elPro: { harian: 0, mingguan: 0, bulanan: 0 }, hitPro: { harian: 0, mingguan: 0, bulanan: 0 },
  elRug: 0, rug: 0, horizonCall: [], puncak: [], jamPuncak: [], jam2x: [], mcap: [], dd: [],
  zona: 0, sentuh: 0,
});

/**
 * Nilai seluruh call `hari` terakhir dan kumpulkan per handle, DENGAN MATURITAS dan horizon kausal.
 *
 * Urutan waktu itu wajib: horizon sebuah call boleh dibentuk dari call SEBELUMNYA milik handle yang sama,
 * jadi call diproses dari yang terlama. Call `retrospective` dibuang dari penilaian sebelum apa pun dihitung.
 */
export function nilaiSemuaCall(hari = 14, db: Database.Database = getDb(), now = Date.now()): Map<string, Akum> {
  const perHandle = new Map<string, Akum>();
  const histori = new Map<string, CallSebelumnya[]>();
  for (const c of [...callDariXSebut(hari, db, now)].sort((x, y) => x.waktu - y.waktu)) {
    const s = perHandle.get(c.handle) ?? akumKosong();
    perHandle.set(c.handle, s);
    s.kelas[c.kelas]++;
    // CERITA HASIL BUKAN CALL: ia ditulis justru karena harganya sudah naik, jadi "harga saat posting" adalah
    // harga sesudah kenaikan. Menghitungnya = memberi hit rate gratis pada hindsight orang lain.
    if (c.kelas === "retrospective") { s.nRetro++; continue; }
    const r = nilaiCall(c, db, now);
    if (!r) continue;
    const lalu = histori.get(c.handle) ?? [];
    // penggaris: rencana yang ia tulis sendiri dulu, baru histori call sebelumnya yang puncaknya SUDAH terjadi
    const hRencana = c.horizonRencana;
    const hHistori = hRencana ? null : horizonDariHistori(lalu, c.waktu);
    if (hRencana) s.horizonCall.push({ h: hRencana, sumber: "rencana" });
    else if (hHistori) s.horizonCall.push({ h: hHistori, sumber: "histori" });
    lalu.push({ waktu: c.waktu, jamPuncak: r.jamPuncak });
    histori.set(c.handle, lalu);

    s.n++;
    if (r.dariBackfill) s.nBf++; else s.nPro++;
    if (r.hit72) s.h72++;
    // MATURITAS per jendela: hanya call yang jendelanya SUDAH lengkap yang masuk penyebut. Call pending yang
    // kebetulan sudah 2× juga tidak masuk pembilang — memasukkan peristiwa tetapi membuang non-peristiwa yang
    // belum matang akan membalik bias ke atas.
    const kena: Record<Horizon, boolean> = { harian: r.hit24, mingguan: r.hit7h, bulanan: r.hit30h };
    for (const h of ["harian", "mingguan", "bulanan"] as const) {
      if (r.jamTerpantau + 1e-9 < JENDELA_JAM[h]) continue;
      s.el[h]++;
      if (kena[h]) s.hit[h]++;
      if (!r.dariBackfill) { s.elPro[h]++; if (kena[h]) s.hitPro[h]++; }
    }
    if (r.jamTerpantau + 1e-9 >= JENDELA_JAM.mingguan) { s.elRug++; if (r.rug7) s.rug++; }
    s.puncak.push(r.puncak);
    // jam-ke-puncak tetap DICATAT (deskriptif, muncul di /kol) tetapi TIDAK LAGI menentukan horizon.
    if (r.jamPuncak !== null && r.jamTerpantau >= 48) s.jamPuncak.push(r.jamPuncak);
    if (r.jam2x !== null) s.jam2x.push(r.jam2x);
    if (r.mcap0) s.mcap.push(r.mcap0);
    if (r.ddSetelahZona !== null) s.dd.push(r.ddSetelahZona);
    if (r.zonaSentuh !== null) { s.zona++; if (r.zonaSentuh) s.sentuh++; }
  }
  return perHandle;
}

/** Horizon handle = suara terbanyak dari horizon per call. Seri → jendela TERPANJANG (menunda, bukan meluluskan). */
function horizonHandle(daftar: Akum["horizonCall"]): { horizon: Horizon | null; sumber: SumberHorizon } {
  if (!daftar.length) return { horizon: null, sumber: null };
  const urutPanjang: Horizon[] = ["bulanan", "mingguan", "harian"];
  let pilih: Horizon | null = null, terbanyak = 0;
  for (const h of urutPanjang) {
    const n = daftar.filter((x) => x.h === h).length;
    if (n > terbanyak) { terbanyak = n; pilih = h; }
  }
  if (!pilih) return { horizon: null, sumber: null };
  const sumber = daftar.filter((x) => x.h === pilih);
  const nRencana = sumber.filter((x) => x.sumber === "rencana").length;
  return { horizon: pilih, sumber: nRencana >= sumber.length - nRencana ? "rencana" : "histori" };
}

const bagi = (atas: number, bawah: number): number | null => (bawah > 0 ? atas / bawah : null);

const jendelaDari = (s: Akum | undefined, h: Horizon): Jendela =>
  (s ? { eligible: s.el[h], pending: s.n - s.el[h], hit: bagi(s.hit[h], s.el[h]) } : JENDELA_KOSONG);

/** Rangkai satu baris roster dari akumulasi call (tanpa kolom alert & vonis — itu diisi pemanggil). */
function barisDariAkum(
  k: Kandidat,
  s: Akum | undefined,
  xAda: boolean,
  identitasTerverifikasi: boolean,
): Omit<BarisRoster, "nAlert" | "alertHit18" | "status" | "alasan"> {
  const { horizon, sumber } = horizonHandle(s?.horizonCall ?? []);
  const j24 = jendelaDari(s, "harian"), j7d = jendelaDari(s, "mingguan"), j30d = jendelaDari(s, "bulanan");
  const jH = horizon ? jendelaDari(s, horizon) : JENDELA_KOSONG;
  const mcapMed = s ? med(s.mcap) : null;
  return {
    handleX: k.handleX,
    handleFomo: k.handleFomo,
    wallet: k.wallet,
    chain: k.chain,
    sumber: [...k.sumber].sort(),
    xAda,
    identitasTerverifikasi,
    identitasSumber: identitasTerverifikasi ? "fomoscan" : null,
    nCall: s?.n ?? 0,
    nCallProspektif: s?.nPro ?? 0,
    nCallBackfill: s?.nBf ?? 0,
    nRetrospektif: s?.nRetro ?? 0,
    kelas: s?.kelas ?? KELAS_KOSONG(),
    j24, j7d, j30d,
    hit24: j24.hit, hit7h: j7d.hit, hit30h: j30d.hit,
    hit72: s && s.n ? s.h72 / s.n : null,
    rug7: s ? bagi(s.rug, s.elRug) : null,
    nEligibleRug: s?.elRug ?? 0,
    puncakMed: s ? med(s.puncak) : null,
    nZona: s?.zona ?? 0,
    nZonaSentuh: s?.sentuh ?? 0,
    horizon,
    horizonSumber: sumber,
    jamPuncakMed: s ? med(s.jamPuncak) : null,
    jam2xMed: s ? med(s.jam2x) : null,
    hitHorizon: jH.hit,
    nEligibleHorizon: jH.eligible,
    nPendingHorizon: jH.pending,
    hitHorizonProspektif: s && horizon ? bagi(s.hitPro[horizon], s.elPro[horizon]) : null,
    nEligibleHorizonProspektif: s && horizon ? s.elPro[horizon] : 0,
    tierMcap: tierDari(mcapMed),
    mcapMed,
    ddMed: s ? med(s.dd) : null,
    nRencana: s?.kelas.plan ?? 0,
  };
}

/** Bahan vonis dari satu baris roster — satu tempat saja supaya alat riset & job memakai aturan yang sama. */
export function dasarVonis(b: Omit<BarisRoster, "nAlert" | "alertHit18" | "status" | "alasan">): DasarVonis {
  return {
    nCall: b.nCall, rug7: b.rug7, nEligibleRug: b.nEligibleRug, xAda: b.xAda,
    horizon: b.horizon, horizonSumber: b.horizonSumber,
    hitHorizon: b.hitHorizon, nEligibleHorizon: b.nEligibleHorizon, nPendingHorizon: b.nPendingHorizon,
    hit30h: b.hit30h, nEligible30d: b.j30d.eligible, nCallBackfill: b.nCallBackfill,
  };
}

/** Susun seluruh roster dari DB (tanpa jaringan). `twitterResmi` opsional: peta handleFomo → handleX dari fomoscan. */
export function susunRoster(
  hari = 14,
  db: Database.Database = getDb(),
  now = Date.now(),
  twitterResmi: Map<string, string | null> = new Map(),
  alertSiap?: PetaAlert,
): BarisRoster[] {
  const kandidat = kumpulkanKandidat(db, now);
  // tautan X resmi fomoscan: bisa MEMINDAHKAN kandidat ke handle X yang berbeda dari handle Fomo-nya
  for (const [hFomo, hX] of twitterResmi) {
    if (!hX || !handleSah(hX)) continue;
    const asal = kandidat.get(normHandle(hFomo));
    if (!asal) continue;
    if (hX === asal.handleX) { asal.sumber.add("fomoscan"); continue; }
    const tuj = kandidat.get(hX) ?? { handleX: hX, handleFomo: normHandle(hFomo), wallet: {}, chain: null, sumber: new Set<string>() };
    tuj.handleFomo = tuj.handleFomo ?? normHandle(hFomo);
    for (const [c, w] of Object.entries(asal.wallet)) tuj.wallet[c] = tuj.wallet[c] ?? w;
    tuj.chain = tuj.chain ?? asal.chain;
    for (const s of asal.sumber) tuj.sumber.add(s);
    tuj.sumber.add("fomoscan");
    kandidat.set(hX, tuj);
    kandidat.delete(asal.handleX);
  }

  // handle yang timeline X-nya benar-benar pernah terbaca → X terkonfirmasi
  const terbaca = new Set<string>();
  try {
    for (const r of db.prepare("SELECT DISTINCT handle FROM x_sebut").all() as Array<{ handle: string }>) terbaca.add(normHandle(r.handle));
  } catch { /* tabel belum ada */ }
  const resmiX = new Set<string>();
  for (const [, hX] of twitterResmi) if (hX) resmiX.add(hX);

  const cfg = getConfig();
  const diblokir = new Set((cfg.uji?.handleBlokir ?? []).map(normHandle));
  const ambang: AmbangRoster = { minCall: cfg.kolRoster.minCall, minHit24: cfg.kolRoster.minHit24, maksRug7: cfg.kolRoster.maksRug7 };
  const alert = alertSiap ?? hitAlert(hari, db, now, cfg.kolRoster.maksAlertPasangan);

  const perCall = nilaiSemuaCall(hari, db, now);

  const out: BarisRoster[] = [];
  for (const k of kandidat.values()) {
    const s = perCall.get(k.handleX);
    const a = alert.get(k.handleFomo ?? k.handleX) ?? alert.get(k.handleX);
    // DUA BENDERA TERPISAH (koreksi Asisten PM): timeline terbaca ≠ identitas terbukti. Tautan `twitter` di
    // fomoscan membuktikan handle Fomo dan handle X itu orang yang sama; timeline yang terbaca hanya
    // membuktikan akun X dengan nama itu ADA dan bisa kita baca.
    const xAda = terbaca.has(k.handleX);
    const identitasTerverifikasi = resmiX.has(k.handleX);
    const baris = barisDariAkum(k, s, xAda, identitasTerverifikasi);
    const v = vonis(dasarVonis(baris), diblokir.has(k.handleX) || diblokir.has(k.handleFomo ?? ""), ambang);
    out.push({ ...baris, nAlert: a?.n ?? 0, alertHit18: a?.hit18 ?? null, status: v.status, alasan: v.alasan });
  }
  const urut = { valid: 0, belum: 1, ditolak: 2 } as const;
  return out.sort((x, y) => urut[x.status] - urut[y.status] || y.nCall - x.nCall || (y.alertHit18 ?? -1) - (x.alertHit18 ?? -1) || x.handleX.localeCompare(y.handleX));
}

// ---------------------------------------------------------------------------
// 4. SIMPAN / BACA / LAPOR
// ---------------------------------------------------------------------------

/**
 * Simpan roster. Kolom maturitas/identitas (migrasi 078) ditulis LEWAT JALUR TERPISAH supaya alat riset yang
 * memakai DB salinan berskema lama tidak gagal total: bila kolomnya belum ada, hanya kolom baru yang dilewati.
 */
export function simpanRoster(baris: BarisRoster[], db: Database.Database = getDb(), now = Date.now()): number {
  const ins = db.prepare(`INSERT INTO kol_roster
      (handle_x, handle_fomo, wallet_json, chain, sumber, x_terkonfirmasi, n_call, hit24, hit72, rug7, puncak_med,
       n_zona, n_zona_sentuh, horizon, jam_puncak_med, jam_2x_med, hit_horizon, hit7h, tier_mcap, mcap_med, dd_med,
       n_rencana, n_call_backfill, n_alert, alert_hit18, status, alasan, pertama, diperbarui)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(handle_x) DO UPDATE SET
      handle_fomo = COALESCE(excluded.handle_fomo, kol_roster.handle_fomo),
      wallet_json = excluded.wallet_json, chain = COALESCE(excluded.chain, kol_roster.chain),
      sumber = excluded.sumber, x_terkonfirmasi = excluded.x_terkonfirmasi,
      n_call = excluded.n_call, hit24 = excluded.hit24, hit72 = excluded.hit72, rug7 = excluded.rug7,
      puncak_med = excluded.puncak_med, n_zona = excluded.n_zona, n_zona_sentuh = excluded.n_zona_sentuh,
      horizon = excluded.horizon, jam_puncak_med = excluded.jam_puncak_med, jam_2x_med = excluded.jam_2x_med,
      hit_horizon = excluded.hit_horizon, hit7h = excluded.hit7h, tier_mcap = excluded.tier_mcap,
      mcap_med = excluded.mcap_med, dd_med = excluded.dd_med, n_rencana = excluded.n_rencana,
      n_call_backfill = excluded.n_call_backfill, n_alert = excluded.n_alert, alert_hit18 = excluded.alert_hit18,
      status = excluded.status, alasan = excluded.alasan, diperbarui = excluded.diperbarui`);
  const adaKolomBaru = punyaKolom(db, "kol_roster", "n_eligible_horizon");
  const insBaru = adaKolomBaru
    ? db.prepare(`UPDATE kol_roster SET x_ada = ?, identitas_verif = ?, identitas_sumber = ?, horizon_sumber = ?,
        hit30h = ?, n_call_prospektif = ?, n_retrospektif = ?,
        n_eligible24 = ?, n_eligible7d = ?, n_eligible30d = ?, n_pending24 = ?, n_pending7d = ?, n_pending30d = ?,
        n_eligible_horizon = ?, n_pending_horizon = ?, hit_horizon_prospektif = ?, n_eligible_horizon_pro = ?,
        n_eligible_rug = ?, kelas_json = ? WHERE handle_x = ?`)
    : null;
  let n = 0;
  const tulis = db.transaction((rows: BarisRoster[]) => {
    for (const b of rows) {
      n += ins.run(
        b.handleX, b.handleFomo, JSON.stringify(b.wallet), b.chain, b.sumber.join("+"), b.xAda ? 1 : 0,
        b.nCall, b.hit24, b.hit72, b.rug7, b.puncakMed, b.nZona, b.nZonaSentuh,
        b.horizon, b.jamPuncakMed, b.jam2xMed, b.hitHorizon, b.hit7h, b.tierMcap, b.mcapMed, b.ddMed, b.nRencana,
        b.nCallBackfill, b.nAlert, b.alertHit18, b.status, b.alasan, now, now,
      ).changes;
      insBaru?.run(
        b.xAda ? 1 : 0, b.identitasTerverifikasi ? 1 : 0, b.identitasSumber, b.horizonSumber,
        b.hit30h, b.nCallProspektif, b.nRetrospektif,
        b.j24.eligible, b.j7d.eligible, b.j30d.eligible, b.j24.pending, b.j7d.pending, b.j30d.pending,
        b.nEligibleHorizon, b.nPendingHorizon, b.hitHorizonProspektif, b.nEligibleHorizonProspektif,
        b.nEligibleRug, JSON.stringify(b.kelas), b.handleX,
      );
    }
  });
  tulis(baris);
  return n;
}

// cache per INSTANSI DB: uji memakai beberapa DB memori sekaligus, jadi kunci global akan saling mencemari.
const kolomCache = new WeakMap<Database.Database, Map<string, boolean>>();

/** Apakah sebuah kolom sudah ada (migrasi 078 belum tentu jalan di DB salinan alat riset). */
export function punyaKolom(db: Database.Database, tabel: string, kolom: string): boolean {
  const peta = kolomCache.get(db) ?? new Map<string, boolean>();
  kolomCache.set(db, peta);
  const kunci = `${tabel}.${kolom}`;
  const c = peta.get(kunci);
  if (c !== undefined) return c;
  let ada = false;
  try {
    ada = (db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name: string }>).some((x) => x.name === kolom);
  } catch { ada = false; }
  peta.set(kunci, ada);
  return ada;
}

export function bacaRoster(db: Database.Database = getDb()): BarisRoster[] {
  let rows: Array<Record<string, unknown>> = [];
  try { rows = db.prepare("SELECT * FROM kol_roster").all() as Array<Record<string, unknown>>; } catch { return []; }
  const urut = { valid: 0, belum: 1, ditolak: 2 } as Record<string, number>;
  const angka = (v: unknown): number | null => (v == null ? null : Number(v));
  const bulat = (v: unknown): number => Number(v ?? 0);
  return rows.map((r) => {
    const nCall = bulat(r["n_call"]);
    const jd = (el: unknown, hit: unknown): Jendela => {
      const e = bulat(el);
      return { eligible: e, pending: Math.max(0, nCall - e), hit: angka(hit) };
    };
    return {
      handleX: String(r["handle_x"]),
      handleFomo: (r["handle_fomo"] as string | null) ?? null,
      wallet: (() => { try { return JSON.parse(String(r["wallet_json"] ?? "{}")) as Record<string, string>; } catch { return {}; } })(),
      chain: (r["chain"] as string | null) ?? null,
      sumber: String(r["sumber"] ?? "").split("+").filter(Boolean),
      xAda: bulat(r["x_ada"] ?? r["x_terkonfirmasi"]) === 1,
      identitasTerverifikasi: bulat(r["identitas_verif"]) === 1,
      identitasSumber: (r["identitas_sumber"] as string | null) ?? null,
      nCall,
      nCallProspektif: bulat(r["n_call_prospektif"]),
      nCallBackfill: bulat(r["n_call_backfill"]),
      nRetrospektif: bulat(r["n_retrospektif"]),
      kelas: (() => {
        try { return { ...KELAS_KOSONG(), ...(JSON.parse(String(r["kelas_json"] ?? "{}")) as Record<KelasCall, number>) }; }
        catch { return KELAS_KOSONG(); }
      })(),
      j24: jd(r["n_eligible24"], r["hit24"]),
      j7d: jd(r["n_eligible7d"], r["hit7h"]),
      j30d: jd(r["n_eligible30d"], r["hit30h"]),
      hit24: angka(r["hit24"]),
      hit72: angka(r["hit72"]),
      hit7h: angka(r["hit7h"]),
      hit30h: angka(r["hit30h"]),
      rug7: angka(r["rug7"]),
      nEligibleRug: bulat(r["n_eligible_rug"]),
      puncakMed: angka(r["puncak_med"]),
      nZona: bulat(r["n_zona"]),
      nZonaSentuh: bulat(r["n_zona_sentuh"]),
      horizon: (r["horizon"] as Horizon | null) ?? null,
      horizonSumber: (r["horizon_sumber"] as SumberHorizon) ?? null,
      jamPuncakMed: angka(r["jam_puncak_med"]),
      jam2xMed: angka(r["jam_2x_med"]),
      hitHorizon: angka(r["hit_horizon"]),
      nEligibleHorizon: bulat(r["n_eligible_horizon"]),
      nPendingHorizon: bulat(r["n_pending_horizon"]),
      hitHorizonProspektif: angka(r["hit_horizon_prospektif"]),
      nEligibleHorizonProspektif: bulat(r["n_eligible_horizon_pro"]),
      tierMcap: (r["tier_mcap"] as TierMcap | null) ?? null,
      mcapMed: angka(r["mcap_med"]),
      ddMed: angka(r["dd_med"]),
      nRencana: bulat(r["n_rencana"]),
      nAlert: bulat(r["n_alert"]),
      alertHit18: angka(r["alert_hit18"]),
      status: String(r["status"] ?? "belum") as StatusRoster,
      alasan: String(r["alasan"] ?? ""),
    };
  }).sort((x, y) => (urut[x.status] ?? 9) - (urut[y.status] ?? 9) || y.nCall - x.nCall || (y.alertHit18 ?? -1) - (x.alertHit18 ?? -1));
}

/** Handle yang boleh dipakai modul lain (kolCall) sebagai "KOL valid". Hanya status 'valid'. */
export function handleValid(db: Database.Database = getDb()): string[] {
  return bacaRoster(db).filter((b) => b.status === "valid").map((b) => b.handleX);
}

/** Handle yang layak dipantau timeline-nya: valid + belum dinilai (yang ditolak tidak usah dibaca lagi). */
export function handlePantau(db: Database.Database = getDb()): string[] {
  return bacaRoster(db).filter((b) => b.status !== "ditolak").map((b) => b.handleX);
}

const pct = (x: number | null): string => (x === null ? "–" : `${Math.round(x * 100)} %`);

/**
 * Teks /kol. Ringkas, angka dulu, alasan kedua — tidak ada kata "bagus" tanpa angka di belakangnya.
 *
 * Sejak 18 Sep 2026 tiap baris WAJIB mencetak: n eligible per jendela, berapa yang masih pending, hit per
 * horizon dengan penyebutnya, dan apakah identitas lintas-platformnya terbukti atau baru dugaan. Persentase
 * tanpa penyebut adalah cara paling mudah menipu pembacanya sendiri.
 */
export function ringkasKolRoster(maks = 15, db: Database.Database = getDb()): string {
  const b = bacaRoster(db);
  if (!b.length) return "Roster KOL masih kosong — job `kol-roster` belum sempat jalan sekali pun (interval " + getConfig().kolRoster.intervalJam + " jam sejak start). Rinciannya: docs/riset/kol-roster.md";
  const nV = b.filter((x) => x.status === "valid").length;
  const nB = b.filter((x) => x.status === "belum").length;
  const nT = b.filter((x) => x.status === "ditolak").length;
  const nX = b.filter((x) => x.xAda).length;
  const nId = b.filter((x) => x.identitasTerverifikasi).length;
  const nPending = b.reduce((s, x) => s + x.nPendingHorizon, 0);
  const minCall = getConfig().kolRoster.minCall;
  const jd = (nama: string, j: Jendela): string => `${nama} ${j.hit === null ? "–" : pct(j.hit)} (${j.eligible} matang${j.pending ? `, ${j.pending} pending` : ""})`;
  const baris = (x: BarisRoster): string => {
    const hMed = x.jamPuncakMed === null ? "" : ` · puncak ~${x.jamPuncakMed < 24 ? `${Math.round(x.jamPuncakMed)} j` : `${(x.jamPuncakMed / 24).toFixed(1)} h`}`;
    const bf = x.nCallBackfill ? ` · ${x.nCallBackfill} backfill / ${x.nCallProspektif} prospektif` : "";
    const retro = x.nRetrospektif ? ` · ${x.nRetrospektif} posting retrospektif (tidak dihitung)` : "";
    const call = x.nCall
      ? `${x.nCall} call · ${jd("≥2×/24j", x.j24)} · ${jd("≥2×/7h", x.j7d)} · ${jd("≥2×/30h", x.j30d)}`
        + ` · rug ${pct(x.rug7)} (${x.nEligibleRug} matang)${hMed}${bf}${retro}`
      : `belum ada call terverifikasi${x.nRencana ? ` (${x.nRencana} posting bergaya rencana+zona)` : ""}${retro}`;
    const hor = x.horizon
      ? `\n   horizon ${x.horizon} (dari ${x.horizonSumber ?? "?"}) → ${pct(x.hitHorizon)} dari ${x.nEligibleHorizon} call matang, ${x.nPendingHorizon} pending`
        + (x.nEligibleHorizonProspektif ? ` · tanpa backfill ${pct(x.hitHorizonProspektif)} dari ${x.nEligibleHorizonProspektif}` : "")
      : "";
    const zona = x.nZona ? ` · zona ${x.nZonaSentuh}/${x.nZona} tersentuh` : "";
    const al = x.nAlert ? ` · [alert copyfomo ${x.nAlert}, ≥1,8×/24j ${pct(x.alertHit18)}]` : "";
    const id = x.identitasTerverifikasi
      ? `identitas X↔Fomo TERBUKTI (${x.identitasSumber})`
      : x.xAda ? "identitas X↔Fomo masih DUGAAN (timeline terbaca, tautan belum)" : "timeline X belum terbaca";
    return `@${x.handleX}${x.handleFomo && x.handleFomo !== x.handleX ? ` (fomo: ${x.handleFomo})` : ""} — ${labelJenisMain(x)}\n   ${call}${zona}${al}${hor}\n   ${id}\n   ${x.alasan} — sumber ${x.sumber.join("+")}`;
  };
  const valid = b.filter((x) => x.status === "valid").slice(0, maks);
  const belum = b.filter((x) => x.status === "belum").sort((p, q) => q.nCall - p.nCall || (q.alertHit18 ?? -1) - (p.alertHit18 ?? -1)).slice(0, maks);
  return [
    `📣 ROSTER KOL — ${b.length} handle X (${nX} timeline terbaca · ${nId} identitas X↔Fomo terbukti)`,
    `valid ${nV} · belum dinilai ${nB} · ditolak ${nT} · ambang vonis ≥${minCall} call MATANG di horizonnya`,
    `${nPending} call masih pending (jendela horizonnya belum lewat) — pending BUKAN gagal`,
    "",
    nV ? `VALID (${nV}):\n${valid.map(baris).join("\n")}` : `VALID: belum ada. Semua handle masih di bawah ${minCall} call matang — itu kekurangan DATA/waktu, bukan vonis jelek.`,
    "",
    `BELUM DINILAI, teratas (${Math.min(belum.length, maks)}/${nB}):\n${belum.map(baris).join("\n")}`,
    "",
    nT ? `DITOLAK (${nT}): ${b.filter((x) => x.status === "ditolak").slice(0, 25).map((x) => `@${x.handleX}`).join(", ")}` : "",
  ].filter(Boolean).join("\n");
}

/** Job harian: susun ulang roster dari DB dan simpan. Tanpa jaringan — fomoscan hanya dipakai alat manual. */
export async function kolRosterTick(): Promise<void> {
  const c = getConfig().kolRoster;
  if (!c.aktif) return;
  const db = getDb();
  // bagian termahal (alert copyfomo) dijalankan dengan jeda event loop; sisanya murah (≤ beberapa ratus posting)
  const alert = await hitAlertPelan(c.hari, db, Date.now(), c.maksAlertPasangan);
  const baris = susunRoster(c.hari, db, Date.now(), new Map(), alert);
  simpanRoster(baris, db);
  const nV = baris.filter((b) => b.status === "valid").length;
  logger.info({ handle: baris.length, valid: nV, belum: baris.filter((b) => b.status === "belum").length }, "kol-roster: roster diperbarui");
}
