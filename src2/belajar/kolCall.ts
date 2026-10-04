// ============================================================================
// REKAM JEJAK & PANTAU CALL KOL — `lordjewawut` dan handle lain di `kolCall.handle` (17 Sep 2026).
//
// Pemilik: "si Jewawut ini yang profit dari PONS, dia tidak pernah kena rugpull dan profitnya selalu besar;
// OPTIMUS tadi dan ARGUS ini dari dia." Itu HIPOTESIS orang lain, bukan temuan kita. Modul ini dibangun supaya
// hipotesis itu bisa diuji dengan angka: tiap posting yang menyebut token disimpan APA ADANYA (waktu posting
// asli, kutipan, zona mcap yang ia sebut) ke tabel `kol_call`, lalu job label mengisi hasilnya dari data kita
// sendiri (`token_snapshots`). Rekam jejak lengkap + gap datanya: docs/riset/rekam-jejak-jewawut.md.
//
// SIFAT MODUL: PENGUMPUL + KARTU. Tidak membuka posisi, tidak menyentuh live, tidak menambah saringan pada
// varian mana pun. Kartu `📣 JEWAWUT` adalah INFORMASI SUMBER TUNGGAL, bukan rekomendasi — kalimat itu ikut
// dicetak di setiap kartu, dan `tesis_ledger` menerima barisnya dengan kepercayaan `rendah` sesuai aturan
// ledger (satu sumber = rendah).
//
// SUMBER POSTING: RSS instance Nitter (gratis, tanpa kunci, tanpa login) — daftar instance & jeda dipinjam dari
// `xSebut.instance` supaya hanya ada satu tempat mengurus instance yang mati-hidup. Tiap posting yang terbaca
// juga ditulis ke `x_sebut` (pipa mentah) supaya modul lain — semesta30, tesisLedger, MP — ikut melihatnya.
//
// KOORDINASI DENGAN VARIAN TS (dibangun pelaksana lain): zona yang disebut KOL ditulis ke kv
// `kol_call_zona_<chain>_<ca>`. Baris `ts_watch` SENGAJA TIDAK ditulis dari sini: TS adalah eksperimen
// terpra-registrasi dengan penyebut sendiri (`ts_kandidat` + lengan kontrol S0), dan menyuntik rencana asing
// ke tabelnya akan merusak statistiknya. TS boleh membaca kv ini kapan saja.
//
// BATAS: maks `maksKartuPerJam` (baku 6) kartu/jam, satu kartu per (tweet, ticker), hanya posting yang lebih
// muda dari `umurMaksJam`.
//
// ARAH POSTING (3 Okt 2026, boss: "call TP dari jemawut itu kalau dia bilang TP bukan signal masuk itu signal keluar. aneh juga ini
// malah jadi signal"): `arahCall` (murni, per jendela ticker) memisahkan MASUK / KELUAR / INFO. Posting TP/jual/exit → kartu 🔴 TP/KELUAR
// (kuota sendiri) yang menautkan call masuk sebelumnya, jenis kol_call dikoreksi ke 'tp'/'exit' tanpa zona, dan TIDAK menulis
// tesis_ledger maupun zona TS. Parser lama (ekstrakCall/KATA_*/kelasDariPosting) TETAP BEKU — statistik roster membacanya ulang.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { ambilPostingAgen } from "./kolCallMasuk.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { searchPairs, searchPairsSemuaChain } from "../collectors/dexscreener.js";
import { cariPoolGecko } from "../collectors/geckoterminal.js";
import type { Chain } from "../collectors/types.js";
import { notifyArc, notifyPipa } from "../events.js";
import { getText } from "../util/http.js";
import { logger } from "../util/logger.js";
import { simpanSebut, uraiRssNitter, type SebutX } from "./xSebut.js";
import { simpanTesis, type KandidatTesis } from "./tesisLedger.js";
import { nilaiSkorRugToken } from "./skorRugToken.js";

const KV_ISTIRAHAT = "kol_call_instance_istirahat";  // {host: tsBolehLagi}
const KV_KARTU_JAM = "kol_call_kartu_jam";           // number[] ms kartu terakhir
const KV_KARTU_KELUAR_JAM = "kol_call_kartu_keluar_jam"; // number[] ms kartu 🔴 TP/KELUAR (kuota kolCall.maksKartuKeluarPerJam)
const KV_CA_CACHE = "kol_call_ca_";                  // + TICKER → {chain, ca, pada}

const JAM = 3_600_000;

export type JenisCall = "rencana" | "sudah-beli" | "tp" | "exit" | "peringatan" | "sebut";

/**
 * KELAS CALL (18 Sep 2026, koreksi Asisten PM) — taksonomi TERPISAH dari `JenisCall`, dipakai statistik roster.
 *
 * `JenisCall` menjawab "sikap posting ini apa" untuk keperluan kartu; `KelasCall` menjawab pertanyaan yang
 * berbeda dan lebih keras: POSTING INI BOLEH DIHITUNG SEBAGAI CALL ATAU TIDAK.
 *
 *   mention       — token disebut, tanpa rencana/posisi ("cakep nih $X")
 *   plan          — rencana + zona ("serok di 3.5m - 2m")
 *   entry         — mengaku sudah masuk ("terjemput", "aped")
 *   update        — kabar posisi yang sudah berjalan ("masih hold", "hari ke-3")
 *   exit          — TP / jual / cut loss
 *   retrospective — CERITA HASIL SESUDAH NAIK ("$X udah 10× dari call ane kemarin")
 *
 * `retrospective` BUKAN CALL dan tidak pernah masuk penyebut rekam jejak. Menghitungnya sebagai call akan
 * memberi hit rate gratis: orang menulisnya justru KARENA harganya sudah naik, jadi "harga acuan saat posting"
 * adalah harga SESUDAH kenaikan, bukan sebelum. Itu hindsight yang dikemas sebagai prestasi.
 *
 * PARSER INI BEKU: kata kuncinya tidak boleh diubah tanpa menghitung ulang seluruh statistik yang sudah
 * dilaporkan (docs/riset/kol-roster.md). Menambah satu kata saja akan memindahkan posting antar kelas dan
 * membuat angka "sebelum/sesudah" tidak bisa dibandingkan lagi.
 */
export type KelasCall = "mention" | "plan" | "entry" | "update" | "exit" | "retrospective";

/**
 * Horizon yang DIRENCANAKAN penulisnya, dibaca dari kata di postingnya sendiri ("scalp", "swing", "tahan").
 *
 * Kenapa penting (koreksi Asisten PM 18 Sep 2026): horizon yang ditentukan dari WAKTU PUNCAK pada kumpulan
 * hasil yang sedang dinilai adalah hindsight — seorang KOL jadi "bulanan" hanya karena pemenangnya kebetulan
 * puncaknya lambat, lalu ia dinilai di jendela 30 hari tempat hit paling mudah didapat. Rencana yang ia tulis
 * SENDIRI, sebelum hasilnya diketahui, bebas dari masalah itu. Parser ini juga BEKU.
 */
export type HorizonRencana = "harian" | "mingguan" | "bulanan";

// --- PARSER KELAS & HORIZON (BEKU 18 Sep 2026) -----------------------------
/**
 * Cerita hasil: kelipatan yang SUDAH tercapai ("udah 10x", "3x dari call"), mcap "dari A ke B", atau rujukan
 * eksplisit ke call sendiri yang terbukti. Sengaja menuntut PENANDA HASIL — kata "kemarin" saja tidak cukup,
 * karena "kemarin ane serok, hari ini nambah" adalah update, bukan pamer hasil.
 */
const RE_RETRO = new RegExp(
  "\\b(?:udah|sudah|uda|dah|sempat|sempet|tembus|nyentuh|kena|nyampe)\\s*\\d+(?:[.,]\\d+)?\\s*[x×]\\b"
  + "|\\b\\d+(?:[.,]\\d+)?\\s*[x×]\\s*(?:dari|sejak|dalam|in)\\b"
  + "|\\bdari\\s*\\$?\\d+(?:[.,]\\d+)?\\s*(?:k|rb|m|jt|juta|b)\\b[^.!?]{0,30}\\bke\\s*\\$?\\d+"
  + "|\\b(?:rekap|recap|called it|as i (?:said|told)|told you|sesuai (?:analisa|call))\\b"
  + "|\\bcall(?:an)?\\s+(?:ane|gue|saya|gw)\\s+(?:kemarin|kmrn|lalu|dulu|waktu itu)\\b",
  "i",
);
/** Kabar posisi yang sedang berjalan — bukan ajakan masuk baru, bukan pula pamer hasil. */
const RE_UPDATE = /\b(update|masih (?:hold|pegang|nyangkut|sabar)|still (?:holding|in)|hari ke-? ?\d|day \d|belum (?:jual|keluar))\b/i;

const RE_HORIZON_HARIAN = /\b(scalp\w*|intraday|day ?trad\w*|flip|quick flip|hari ini juga|jual hari ini|cepat keluar)\b/i;
const RE_HORIZON_BULANAN = /\b(hold\w*|hodl|tahan|ditahan|sabar|jangka|long ?term|bulanan|berbulan|sebulan|investasi|sampai matang|slow ?cook\w*)\b/i;
// awalan "di-" ikut ditangkap: pemilik akun menulis "diswing", dan `\bswing` meleset di sana (pelajaran yang
// sama dengan KATA_RENCANA di atas, tetapi di sini boleh diperbaiki karena parsernya baru).
//
// "SEROK" SENGAJA TIDAK ADA DI SINI (18 Sep 2026). Kata itu menjelaskan CARA MASUK (mengambil di bawah), bukan
// lama memegang: @lordjewawut menulis "serok" di 9 postingnya dan "slow cook"/"sabar" di 2 — memetakan "serok"
// ke mingguan membuat penggarisnya 7 hari, dan arsip 6 minggunya sendiri (6 dari 8 call ≥2× baru setelah 19–23
// hari) membuktikan itu penggaris yang salah. Kata rencana masuk bila ia bicara WAKTU, bukan bila ia bicara dip.
const RE_HORIZON_MINGGUAN = /\b(?:di)?(swing\w*|mingguan|seminggu|minggu (?:ini|depan)|beberapa hari|weekly)\b/i;

/**
 * Kelas satu posting. Urutan sengaja: retrospective lebih dulu dari apa pun (cerita hasil sering memuat kata
 * "hold"/"tp" juga), lalu exit → plan → update → entry → mention.
 */
export function kelasDariPosting(teks: string, jenis: JenisCall): KelasCall {
  const t = String(teks ?? "");
  if (RE_RETRO.test(t)) return "retrospective";
  if (jenis === "exit" || jenis === "tp") return "exit";
  if (jenis === "rencana") return "plan";
  if (RE_UPDATE.test(t)) return "update";
  if (jenis === "sudah-beli") return "entry";
  return "mention";                      // termasuk 'peringatan': itu bukan ajakan beli, jadi bukan call
}

/** Horizon yang ia rencanakan sendiri di teks. `null` = tidak menyebut rencana waktu sama sekali. */
export function horizonDariRencana(teks: string): HorizonRencana | null {
  const t = String(teks ?? "");
  if (RE_HORIZON_HARIAN.test(t)) return "harian";      // paling spesifik: orang tidak menulis "scalp" asal-asalan
  if (RE_HORIZON_BULANAN.test(t)) return "bulanan";    // "tahan/hold/jangka" = komitmen terpanjang yang ia sebut
  if (RE_HORIZON_MINGGUAN.test(t)) return "mingguan";
  return null;
}

export interface CallEkstrak {
  jenis: JenisCall;
  /** Kelas statistik (lihat `KelasCall`). `retrospective` TIDAK boleh dihitung sebagai call. */
  kelas: KelasCall;
  /** Horizon yang ia rencanakan sendiri di teks — dasar penilaian yang bebas hindsight. */
  horizonRencana: HorizonRencana | null;
  ticker: string[];
  ca: string[];
  chain: string | null;
  /** true hanya bila chain disebut/terbaca EKSPLISIT (kata kunci chain, bukan tebakan dari bentuk alamat) */
  chainPasti: boolean;
  /** tangga angka yang ia sebut, urut seperti di teks (mis. [25e6, 20e6, 15e6]) */
  zona: number[];
  zonaLo: number | null;
  zonaHi: number | null;
  satuan: "mcap" | "harga" | null;
  target: number | null;
  alasan: string | null;
}

// ---------------------------------------------------------------------------
// 1. EKSTRAKSI (murni — inilah yang diuji `src2/alat/uji-kol-call.ts`)
// ---------------------------------------------------------------------------

/** Cashtag yang BUKAN memecoin (quote/aset besar/saham yang dipakai sebagai pasangan pair di Robinhood Chain). */
const BUKAN_TICKER = new Set([
  "BTC", "ETH", "WETH", "SOL", "BNB", "WBNB", "USDC", "USDT", "DAI", "USD", "EUR", "XRP", "ADA", "AVAX", "MATIC", "TRX", "LTC",
  "NVDA", "TSLA", "AAPL", "AMZN", "GOOGL", "MSFT", "META", "SPY", "QQQ", "GME", "AMC", "HOOD", "COIN", "MSTR", "LLY", "TSM",
  "RBLX", "DELL", "USO", "UPS", "SNAP", "LULU", "FIG", "MRNA", "PFE", "RIVN", "MRVL", "JNJ", "SNOW", "RCAT", "LMT", "INTC",
  "NET", "BA", "GLXY", "RKLB", "CEG", "AXS", "WYFI", "SKYHY",
  "AI", "NFT", "DEX", "CEX", "LP", "TVL", "APY", "APR", "IPO", "ETF", "DAO", "ATH", "FDV", "MC", "OG", "CA", "UI", "API",
  "KOL", "CEO", "CTO", "PNL", "ROI", "TP", "SL",
]);

const RE_EVM = /\b0x[a-fA-F0-9]{40}\b/g;
const RE_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const RE_TICKER = /\$([A-Za-z][A-Za-z0-9]{1,14})\b/g;

const PETA_CHAIN: Array<[RegExp, string]> = [
  [/\brobinhood\b|\bhood chain\b|\brh chain\b|\bpons\b|\bponsdotfamily\b/i, "robinhood"],
  [/\barc\b(?!hive)|arc\.?chain|arguspad/i, "arc"],
  [/\bsolana\b|pump\.?fun|raydium|meteora|bonk\.?fun|jupiter/i, "solana"],
  [/\bbase\b(?! rate| case| layer)|\bbasechain\b/i, "base"],
  [/\bbsc\b|four\.?meme|pancakeswap/i, "bsc"],
  [/\bethereum\b|\bmainnet\b|uniswap/i, "ethereum"],
];

/** "3.5m" → 3_500_000 · "800k" → 800_000 · "1B" → 1e9 · "2,5 jt" → 2_500_000. */
export function bacaAngkaSkala(angka: string, satuan: string): number | null {
  // 27 Sep 2026: "MC: $42,042" (kartu badidogbot) dulu terbaca 42.042 → acuan BDY $42. Tanpa satuan + grup 3 digit = ribuan.
  if (!satuan && /^\d{1,3}([.,]\d{3})+$/.test(angka)) return Number(angka.replace(/[.,]/g, ""));
  const n = Number(angka.replace(/\./g, (m, i, s: string) => (/\.\d{1,2}$/.test(s.slice(i)) ? "." : "")).replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const s = satuan.toLowerCase();
  if (s === "k" || s === "rb" || s === "ribu") return n * 1_000;
  if (s === "m" || s === "jt" || s === "juta" || s === "mio") return n * 1_000_000;
  if (s === "b" || s === "miliar" || s === "milyar" || s === "bn") return n * 1_000_000_000;
  return n;
}

/** Angka berskala di teks, urut kemunculan. "25M - 20M - 15M" → [25e6, 20e6, 15e6]. */
const RE_SKALA = /(\d+(?:[.,]\d+)?)\s*(k|rb|ribu|m|jt|juta|mio|b|bn|miliar|milyar)\b/gi;

// "serok\w*" sengaja memuat akhiran: pemilik akun menulis "serokan", "seroknya", "diserok" — `\bserok\b` meleset.
const KATA_RENCANA = /\b(serok\w*|nunggu|menunggu|tunggu|rencana|zona|support|siap tampung|tampung|entry|masuk di|beli di|akumulasi|akum|dca|aped|list)\b/i;
const KATA_TP = /\b(tp|take ?profit|panen|limit sell|limit tp|profit|cuan|terjemput tp|jual sebagian|cukur)\b/i;
const KATA_EXIT = /\b(exit|jual semua|jual all|tp all|cut ?loss|cutloss|keluar|sell all|sudah sell|udah sell|sell init)\b/i;
const KATA_PERINGATAN = /\b(rug|rugpull|scam|hati-?hati|ati-?ati|awas|bahaya|honeypot|penipu)\b/i;
const KATA_SUDAH = /\b(terjemput|kejemput|sudah masuk|udah masuk|sudah entry|akumulasi|akum|aped|ane hold|masih hold|sisa bag|gue|punya ane)\b/i;
const KATA_ALASAN: Array<[RegExp, string]> = [
  [/\bnarasi|narrative|thesis|tesis|conviction|fundamental|proyek\b/i, "narasi"],
  [/\bsupport|dip|koreksi|dasar|bottom|pantul\b/i, "support/dip"],
  [/\bvolume|vol\b|likuid|liquidity/i, "volume/likuiditas"],
  [/\bchart|rsi|tf \d|teknikal|candle|sideway/i, "chart"],
  [/\bburn|buyback|revenue|fee|listing|launchpad/i, "fee/buyback/listing"],
  [/\balert|signal|sinyal|grup\b/i, "alert/grup"],
];

/** Kata yang membuat sebuah angka berskala bukan zona beli (mis. "sudah $2000", "supply 1B terbakar"). */
const RE_BUKAN_ZONA = /\b(supply|burn|burned|revenue|volume|followers|holder|wallet|tvl|fee)\b/i;
/**
 * Konteks TEPAT SEBELUM angka yang membuatnya TARGET/riwayat, bukan zona beli: "tembus 60m", "goes to 100M",
 * "rally sampai 67m", "set limit TP di 1B". Tanpa ini, cerita retrospektif ("dibanting ke 3m an") dan
 * angan-angan ("siapa tau tembus 60m") ikut tersimpan sebagai zona serokan — dan rekam jejaknya jadi bohong.
 */
const RE_KONTEKS_TARGET = /(tembus|goes to|menuju|sampai|smp|target|tp|take ?profit|limit sell|ath|puncak|soon|naik ke|dibawa naik ke|dibanting ke|terbang)\s*(?:di|ke|to|mc|mcap)?\s*\$?\s*$/i;

/** Pisahkan angka berskala di teks menjadi calon ZONA dan calon TARGET (dipakai ekstrakCall & ekstrakCallTicker). */
export function pindaiAngka(t: string): { zona: number[]; angkaTarget: number[] } {
  const zona: number[] = [];
  const angkaTarget: number[] = [];
  if (RE_BUKAN_ZONA.test(t)) return { zona, angkaTarget };
  for (const m of t.matchAll(RE_SKALA)) {
    const v = bacaAngkaSkala(m[1]!, m[2]!);
    if (v == null || v < 1_000 || v > 100_000_000_000) continue;
    const sebelum = t.slice(Math.max(0, m.index! - 24), m.index!);
    if (RE_KONTEKS_TARGET.test(sebelum)) angkaTarget.push(v);
    else zona.push(v);
  }
  return { zona, angkaTarget };
}

/**
 * Ekstraksi satu posting → sikap + token + zona. MURNI: tidak menyentuh DB/jaringan.
 *
 * Keputusan jenis dibaca dari kata yang BENAR-BENAR ada di teks, dengan urutan: peringatan → exit → tp →
 * rencana (zona + kata tunggu) → sudah-beli → sebut. "Rencana" sengaja diperiksa sebelum "sudah-beli" hanya
 * bila ada ANGKA zona: "ane nunggu di 3.5m - 2m" adalah rencana, "terjemput semua" adalah sudah-beli.
 */
export function ekstrakCall(teks: string): CallEkstrak {
  const t = String(teks ?? "");
  const ticker: string[] = [];
  for (const m of t.matchAll(RE_TICKER)) {
    const s = m[1]!.toUpperCase();
    if (!BUKAN_TICKER.has(s) && !ticker.includes(s)) ticker.push(s);
  }
  const ca: string[] = [];
  let adaEvm = false, adaSol = false;
  for (const m of t.matchAll(RE_EVM)) { const a = m[0]!.toLowerCase(); if (!ca.includes(a)) { ca.push(a); adaEvm = true; } }
  for (const m of t.matchAll(RE_SOL)) {
    const a = m[0]!;
    if (ca.some((x) => x.includes(a.toLowerCase()))) continue;
    if (!/[0-9]/.test(a) || !/[A-Z]/.test(a) || !/[a-z]/.test(a)) continue;
    if (!ca.includes(a)) { ca.push(a); adaSol = true; }
  }
  let chain: string | null = null;
  let chainPasti = false;
  for (const [re, c] of PETA_CHAIN) if (re.test(t)) { chain = c; chainPasti = true; break; }
  // Tebakan dari BENTUK alamat tidak pernah "pasti": teks RSS memuat URL & id tweet, dan base58 palsu pernah
  // membuat $OPTIMUS (Robinhood, mcap jt-an) tertukar dengan token Solana bernama sama bermcap $75 rb.
  if (!chain && adaSol && !adaEvm) chain = "solana";

  // angka berskala → zona; dibuang bila kalimatnya jelas bukan tentang harga
  const { zona, angkaTarget } = pindaiAngka(t);
  const adaKataRencana = KATA_RENCANA.test(t);
  const adaKataTp = KATA_TP.test(t);
  // TANGGA TURUN tanpa kata kunci tetap rencana: "$ARGUS @Arguspad 25M - 20M - 15M 0x…" adalah tangga serokan,
  // dan posting ARGUS 16 Sep memang ditulis persis seperti itu (tanpa kata "serok"/"nunggu").
  const adaTangga = zona.length >= 2 && zona.every((v, i) => i === 0 || v <= zona[i - 1]!) && zona[0]! > zona[zona.length - 1]!;

  // target TP: angka sesudah kata TP ("set limit TP di 1B", "goes to 100M")
  let target: number | null = null;
  const mTarget = t.match(/(?:tp|take ?profit|target|goes to|menuju|tembus)\D{0,12}(\d+(?:[.,]\d+)?)\s*(k|rb|m|jt|juta|b|bn|miliar|milyar)\b/i);
  if (mTarget) target = bacaAngkaSkala(mTarget[1]!, mTarget[2]!);

  let jenis: JenisCall = "sebut";
  if (KATA_PERINGATAN.test(t)) jenis = "peringatan";
  else if (KATA_EXIT.test(t)) jenis = "exit";
  else if (adaKataTp && !(zona.length >= 1 && adaKataRencana)) jenis = "tp";
  else if ((zona.length >= 1 && adaKataRencana) || adaTangga) jenis = "rencana";
  else if (KATA_SUDAH.test(t)) jenis = "sudah-beli";
  else if (adaKataRencana) jenis = "rencana";

  // zona hanya berlaku untuk rencana / sudah-beli; untuk TP angka itu target, bukan zona beli
  const zonaDipakai = jenis === "rencana" || jenis === "sudah-beli" ? zona : [];
  if (target == null && angkaTarget.length) target = Math.max(...angkaTarget);
  if (jenis === "tp" && target == null && zona.length) target = Math.max(...zona);

  let alasan: string | null = null;
  const sebab: string[] = [];
  for (const [re, nama] of KATA_ALASAN) if (re.test(t)) sebab.push(nama);
  if (sebab.length) alasan = sebab.join(", ");

  return {
    jenis,
    kelas: kelasDariPosting(t, jenis),
    horizonRencana: horizonDariRencana(t),
    ticker,
    ca,
    chain,
    chainPasti,
    zona: zonaDipakai,
    zonaLo: zonaDipakai.length ? Math.min(...zonaDipakai) : null,
    zonaHi: zonaDipakai.length ? Math.max(...zonaDipakai) : null,
    // semua angka yang dipakai pemilik & KOL Indonesia untuk "m/jt/k" pada memecoin adalah MCAP, bukan harga
    satuan: zonaDipakai.length ? "mcap" : null,
    target,
    alasan,
  };
}

/**
 * Zona MILIK SATU TICKER pada posting yang menyebut beberapa token sekaligus.
 *
 * Bentuk khas pemilik akun ini: "list kamis serok ane : $INDEX - MC 8.5m - 9m $VEX - MC 3m - 3.5m $PONS MC
 * 38m - 40m". Kalau seluruh teks dibaca sekaligus, INDEX ikut mewarisi zona 40 jt milik PONS dan rekam jejaknya
 * jadi salah. Jadi untuk posting multi-ticker, angka hanya diambil dari POTONGAN antara ticker itu dan ticker
 * berikutnya. Untuk posting satu ticker, seluruh teks dipakai — karena tickernya sering ditulis PALING AKHIR
 * ("ane nunggu di 3.5m - 2m siapa tau terjemput $OPTIMUS").
 */
export function ekstrakCallTicker(teks: string, tick: string): CallEkstrak {
  const penuh = ekstrakCall(teks);
  if (penuh.ticker.length <= 1 || !tick) return penuh;
  const posisi = penuh.ticker
    .map((t) => ({ t, i: teks.toUpperCase().indexOf(`$${t}`) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i);
  const idx = posisi.findIndex((x) => x.t === tick.toUpperCase());
  if (idx < 0) return { ...penuh, zona: [], zonaLo: null, zonaHi: null, satuan: null };
  const mulai = posisi[idx]!.i;
  const selesai = idx + 1 < posisi.length ? posisi[idx + 1]!.i : teks.length;
  // angka dibaca LANGSUNG dari potongan: kata rencana ("serok") biasanya ada di awal kalimat, di luar potongan
  const { zona, angkaTarget } = pindaiAngka(teks.slice(mulai, selesai));
  const pakaiZona = penuh.jenis === "rencana" || penuh.jenis === "sudah-beli" ? zona : [];
  return {
    ...penuh,
    zona: pakaiZona,
    zonaLo: pakaiZona.length ? Math.min(...pakaiZona) : null,
    zonaHi: pakaiZona.length ? Math.max(...pakaiZona) : null,
    satuan: pakaiZona.length ? "mcap" : null,
    target: angkaTarget.length ? Math.max(...angkaTarget) : null,
  };
}

// ---------------------------------------------------------------------------
// 1b. ARAH POSTING — MASUK / KELUAR / INFO (3 Okt 2026). MURNI. Parser BARU (boleh diperbaiki), terpisah dari parser beku di atas.
// ---------------------------------------------------------------------------
export type ArahCall = "MASUK" | "KELUAR" | "INFO";
export interface HasilArah {
  arah: ArahCall;
  /** KELUAR yang sekaligus menyebut rencana masuk ULANG ("TP 50%, sisa nunggu 20m") */
  campuran: boolean;
  alasan: string;
  /** zona masuk ulang yang ia sebut sesudah kata keluar (bukan sinyal sekarang) */
  zonaMasukUlang: number[];
  /** zona masuk untuk arah MASUK (dipakai memulihkan zona posting tangga + "TP <angka>") */
  zonaMasuk: number[];
  /** MASUK yang menyebut level jual/stop ("cut 4m", "jual di 3m"): zonaMasuk = angka SEBELUM level itu dan WAJIB dipakai koreksiArah
   *  (parser beku ikut memasukkan level jual/stop ke zona beli). */
  zonaDariArah?: boolean;
}

/** Kata KELUAR kuat: TP/TP1/TPed, take/took profit, sold/sell, jual, exit, keluar, cut loss, "I'm out", secured, trim, ambil modal, free ride. */
const RE_A_KELUAR = new RegExp(
  "\\btp\\d*(?:'?d|ed|nya)?\\b|\\b(?:take|took|taking)\\s?profits?\\b|\\bprofits?\\s+taken\\b|\\bpartial\\s+tp\\b|\\blimit\\s+(?:sell|tp)\\b"
  + "|\\bsold\\b|\\bsell(?:ing)?\\b|\\b(?:di)?jual\\w*|\\bexit(?!\\s?liq)\\w*|(?<!baru\\s)\\bkeluar\\b|\\bcut(?:\\s?loss)?\\b|\\bcutloss\\b"
  + "|\\b(?:i'?m|im|fully|half|all)\\s+out\\b|\\bout\\s+dari\\b|\\bsecured\\b|\\btrim(?:med)?\\b|\\b(?:ambil|balik|tarik)\\s+modal\\b|\\bmodal\\s+aman\\b"
  + "|\\bfree\\s?ride\\b|\\binit\\s+out\\b|\\bnyicil\\s+jual\\b",
  "gi",
);
/** Kata untung lemah — KELUAR hanya bila tidak ada kata MASUK. */
const RE_A_LEMAH = /\b(?:cuan|profit|panen|cukur)\w*/i;
const RE_A_MASUK = /\b(?:call|ape[ds]?|aping|entry|entri|buy|bought|beli|masuk|(?:di)?serok\w*|akum\w*|dca|load(?:ed|ing)?|nambah|add(?:ed)?|terjemput|kejemput)\b/i;
const RE_A_TUNGGU = /\b(?:nunggu|menunggu|tunggu|siap\s+tampung|tampung)\b/i;
/** Rencana masuk ULANG sesudah kata keluar. "nunggu"/"tunggu" hanya dihitung bila diikuti zona. */
const RE_A_ULANG = /\b(?:re-?entry|re-?buy|rebuy|buy\s?back|beli\s+lagi|masuk\s+lagi|(?:di)?serok\w*\s+lagi|load\s+lagi|tampung\s+lagi|nunggu|menunggu|tunggu|siap\s+tampung)\b/i;
/** "TP 15m" / "take profit di 1B" / "target 20m" = LEVEL target pada posting rencana, bukan kata keluar. */
const RE_TP_TARGET_G = /\b(?:tp\d?|take\s?profit|target)\s*(?:di|at|@|:|ke|to)?\s*\$?\d+(?:[.,]\d+)?\s*(?:k|rb|m|jt|juta|b|bn)\b/gi;
const RE_TP_TARGET = new RegExp(RE_TP_TARGET_G.source, "i");
/** "TP 15m" / "take profit di 1B" TANPA rencana masuk = level JUAL (boss 3 Okt: TP = sinyal keluar). "target 20m" saja tidak. */
const RE_TP_LEVEL = /\b(?:tp\d?|take\s?profit)\s*(?:di|at|@|:|ke|to)?\s*\$?\d+(?:[.,]\d+)?\s*(?:k|rb|m|jt|juta|b|bn)\b/i;
const RE_NEGASI = /(?:jangan|belum|blm|ga|gak|nggak|ngga|tidak|tdk|gk|don'?t|not|never|no)\s+$/i;
/** TP yang SUDAH terjadi: "udah TP di 5m", "kena TP1", "TP di 6m done", "tp done", "TP1 $X hit" — diperiksa SEBELUM target dibuang. */
const RE_TP_SELESAI = new RegExp(
  "\\b(?:udah|sudah|uda|dah|sdh|telah|kena|hit)\\s+(?:tp\\d*|take\\s?profits?)\\b"
  + "|\\b(?:tp\\d*|take\\s?profits?)\\b(?:(?!\\b(?:kalau|kalo|klo|jika|if|when|bila)\\b)[^.!?\\n]){0,24}?\\b(?:done|hit|kena|tercapai|kesentuh|tersentuh|achieved)\\b",
  "i",
);
/** Kata keluar yang bisa menjadi LEVEL/RENCANA pada posting masuk ("TP 2x", "jual di 3m", "cut 4m", "exit plan di 10m"). Bentuk lain
 *  (sold, took profit, TPed, secured, trimmed, I'm out, free ride, ambil modal, nyicil jual …) selalu aksi keluar. */
const RE_A_KELUAR_NIAT = /^(?:tp\d*|take\s?profits?|limit\s+(?:sell|tp)|sell|(?:di)?jual\w*|exit\w*|keluar|cut(?:\s?loss)?|cutloss)$/i;
/** Penanda aksi lampau/sekarang tepat sebelum kata keluar: "udah jual", "sekarang jual", "barusan cut". */
const RE_A_LAMPAU_SEBELUM = /\b(?:udah|sudah|uda|dah|sdh|telah|barusan|just|already|sekarang|skrg|now)\s+(?:[\w$]+\s+)?$/i;
/** Penanda aksi selesai/sekarang sesudah kata keluar: "TP 50% dulu", "jual now", "tp done" — kecuali di dalam syarat ("jual kalau udah 3x"). */
const RE_A_LAMPAU_SESUDAH = /^(?:(?!\b(?:kalau|kalo|klo|jika|if|when|bila|pas|saat)\b)[^.!?\n]){0,20}?\b(?:dulu|done|now|sekarang|skrg|barusan|udah|sudah|tercapai)\b/i;
/** Level/syarat SESUDAH kata keluar: "di 3m", "sebagian di 3m", "at 2x", "kalau close di bawah", "4m", "2x", "bertahap". */
const RE_A_LEVEL_SESUDAH = /^\s*(?:(?:[\w%$]+\s+){0,3}?(?:di|at|@|ke|to|on|kalau|kalo|klo|jika|if|when|bila|pas|saat|once|setelah|after)\b|(?:[\w%$]+\s+){0,2}?\$?\d+(?:[.,]\d+)?\s*(?:k|rb|m|jt|juta|b|bn|x|×|%)?|(?:bertahap|sebagian|separuh|half|partial)\b)/i;
/** Niat/syarat SEBELUM kata keluar: "will sell", "target jual", "kalau sentuh 10m ane jual". */
const RE_A_LEVEL_SEBELUM = /\b(?:will|akan|mau|target|plan|rencana|nanti|kalau|kalo|klo|jika|if|when|bila)\b[^.!?\n]{0,25}$/i;
/** Subjek ORANG LAIN tepat sebelum kata keluar ("banyak yang jual", "dev sold", "whales selling") — bukan aksi KOL. */
const RE_A_SUBJEK_LAIN = /\b(?:yang|orang|org|pada|banyak|para|dev|devs|whales?|people|everyone|holders?|paperhands?|jeets?|they)\s+(?:[\w$]+\s+)?$/i;
/** Penanda konteks MASUK sebelum kata keluar (kata masuk/tunggu/rencana). Kata masuk yang didahului "dari/sejak/avg" = rujukan lampau. */
const RE_A_KONTEKS_MASUK_G = /\b(?:call|ape[ds]?|aping|entry|entri|buy|bought|beli|masuk|(?:di)?serok\w*|akum\w*|dca|load(?:ed|ing)?|nambah|add(?:ed)?|terjemput|kejemput|nunggu|menunggu|tunggu|siap\s+tampung|tampung|zona|support|rencana|plan|watch\s?list)\b/gi;

interface KataKeluar { index: number; kata: string; level: boolean; potong: number }

/** Semua kata keluar (bukan negasi, bukan subjek orang lain, bukan "sell pressure"/"cut the noise"), dengan tanda LEVEL: bentuk niat +
 *  syarat/level sesudahnya ATAU niat/syarat sebelumnya. `potong` = awal bagian level (angka sebelum ini = zona beli). */
function daftarKeluar(t: string): KataKeluar[] {
  const out: KataKeluar[] = [];
  for (const m of t.matchAll(RE_A_KELUAR)) {
    const i = m.index!, kata = m[0], j = i + kata.length;
    const sebelum = t.slice(Math.max(0, i - 30), i), sesudah = t.slice(j, j + 30);
    if (RE_NEGASI.test(t.slice(Math.max(0, i - 10), i))) continue;
    if (RE_A_SUBJEK_LAIN.test(sebelum)) continue;
    if (/^sell(?:ing)?$/i.test(kata) && /^\s*(?:pressure|walls?|off|side|orders?|tax|signal)\b/i.test(sesudah)) continue;
    if (/^cut$/i.test(kata) && /^\s*(?:the|this|that|off|out|it|through)\b/i.test(sesudah)) continue;
    const niat = RE_A_KELUAR_NIAT.test(kata.trim()) && !RE_A_LAMPAU_SEBELUM.test(sebelum) && !RE_A_LAMPAU_SESUDAH.test(sesudah);
    const mSebelum = niat ? sebelum.match(RE_A_LEVEL_SEBELUM) : null;
    const level = niat && (!!mSebelum || RE_A_LEVEL_SESUDAH.test(sesudah));
    out.push({ index: i, kata, level, potong: mSebelum ? i - sebelum.length + mSebelum.index! : i });
  }
  return out;
}

/** Ada konteks MASUK sebelum indeks `i`: kata masuk/tunggu/rencana (bukan negasi, bukan "dari entry") atau tangga turun. */
function konteksMasukSebelum(t: string, i: number): boolean {
  const awal = t.slice(0, i);
  for (const m of awal.matchAll(RE_A_KONTEKS_MASUK_G)) {
    const pre = awal.slice(Math.max(0, m.index! - 12), m.index!);
    if (RE_NEGASI.test(pre) || /(?:dari|from|sejak|since|avg|rata-?rata)\s*$/i.test(pre)) continue;
    return true;
  }
  const z = pindaiAngka(awal).zona;
  return z.length >= 2 && z.every((v, k) => k === 0 || v <= z[k - 1]!) && z[0]! > z[z.length - 1]!;
}

/**
 * Potongan teks milik satu ticker pada posting multi-ticker: dari pemisah sesudah ticker sebelumnya sampai pemisah sebelum ticker
 * berikutnya ("sold $ARGUS, aped $PONS" → "sold $ARGUS," dan " aped $PONS"). Tanpa pemisah (",", ";", "|", baris baru, titik akhir
 * kalimat, "dan/and/&/terus/lalu/then") segmen di antara dua ticker dipakai bersama. Satu ticker → seluruh teks.
 */
export function jendelaTicker(teks: string, tick?: string | null): string {
  if (!tick) return teks;
  const pos: Array<{ t: string; i: number; j: number }> = [];
  for (const m of teks.matchAll(RE_TICKER)) { const sym = m[1]!.toUpperCase(); if (!BUKAN_TICKER.has(sym)) pos.push({ t: sym, i: m.index!, j: m.index! + m[0].length }); }
  if (pos.length <= 1) return teks;
  const idx = pos.findIndex((x) => x.t === tick.toUpperCase());
  if (idx < 0) return teks;
  const pisah = (a: number, b: number): number => {
    const m = teks.slice(a, b).match(/[,;|\n]|\.(?=\s|$)|\s(?:dan|and|&|terus|lalu|then)\s/i);
    return m ? a + m.index! + m[0].length : -1;
  };
  let awal = 0, akhir = teks.length;
  if (idx > 0) { const sb = pos[idx - 1]!, c = pisah(sb.j, pos[idx]!.i); awal = c >= 0 ? c : sb.j; }
  if (idx < pos.length - 1) { const sd = pos[idx + 1]!, c = pisah(pos[idx]!.j, sd.i); akhir = c >= 0 ? c : sd.i; }
  return teks.slice(awal, akhir);
}

function nilaiArah(w: string): HasilArah & { kosong: boolean } {
  const info = (alasan: string, kosong = false) => ({ arah: "INFO" as const, campuran: false, alasan, zonaMasukUlang: [], zonaMasuk: [], kosong });
  // 1. peringatan rug/scam → INFO (bukan ajakan masuk, bukan kabar jual)
  if (KATA_PERINGATAN.test(w)) return info("peringatan rug/scam");
  // 2. TP yang SUDAH terjadi ("udah TP di 5m", "kena TP1 di 6m", "TP di 6m done") → KELUAR, diperiksa sebelum "TP <angka>" dibuang
  const mSel = w.match(RE_TP_SELESAI);
  // target "TP/target <angka>" diganti spasi SEPANJANG aslinya (indeks tetap sejajar w); "limit TP di 1B" dibiarkan = kata keluar
  const tanpaTarget = w.replace(RE_TP_TARGET_G, (x: string, off: number) => (/limit\s+$/i.test(w.slice(Math.max(0, off - 8), off)) ? x : " ".repeat(x.length)));
  const retro = RE_RETRO.test(w);
  const semua = daftarKeluar(tanpaTarget);
  // kata keluar berbentuk LEVEL pada rencana masuk ("serok 5m - 4.5m, cut 4m", "beli di 1m, jual di 3m", "TP 2x") bukan aksi keluar —
  // kecuali posting retrospektif ("dah 3x … TP sebagian")
  const rencana = (x: KataKeluar) => x.level && !retro && konteksMasukSebelum(w, x.index);
  const k = mSel ? { index: mSel.index!, kata: mSel[0] } : semua.find((x) => !rencana(x)) ?? null;
  // 3. cerita hasil sesudah naik tanpa kata keluar → INFO
  if (retro && !k) return info("cerita hasil (retrospektif)");
  // 4. kata keluar → KELUAR; campuran bila sesudahnya ada rencana masuk ulang (re-entry/serok lagi, atau nunggu + zona)
  if (k) {
    const sisa = tanpaTarget.slice(k.index + k.kata.length);
    const u = sisa.match(RE_A_ULANG);
    const zonaU = u ? pindaiAngka(sisa.slice(u.index!)).zona : [];
    const campuran = !!u && (zonaU.length > 0 || !/^(?:nunggu|menunggu|tunggu|siap\s+tampung)$/i.test(u[0]));
    return { arah: "KELUAR", campuran, alasan: `${mSel ? "TP sudah terjadi" : "kata keluar"} "${k.kata.trim()}"${campuran ? ` + rencana masuk ulang "${u![0]}"` : ""}`, zonaMasukUlang: campuran ? zonaU : [], zonaMasuk: [], kosong: false };
  }
  // 5. semua kata keluar = LEVEL jual/stop pada rencana masuk → MASUK; zona beli = angka SEBELUM level pertama
  if (semua.length) {
    const potong = Math.min(...semua.map((x) => x.potong));
    return { arah: "MASUK", campuran: false, alasan: `rencana masuk + level jual/stop "${semua[0]!.kata.trim()}"`, zonaMasukUlang: [], zonaMasuk: pindaiAngka(w.slice(0, potong)).zona, zonaDariArah: true, kosong: false };
  }
  const { zona } = pindaiAngka(w);
  const adaTangga = zona.length >= 2 && zona.every((v, i) => i === 0 || v <= zona[i - 1]!) && zona[0]! > zona[zona.length - 1]!;
  const m = w.match(RE_A_MASUK);
  // 6. tangga/zona + "TP <angka>" (tanpa kata keluar) → MASUK dengan target
  if (RE_TP_TARGET.test(w) && (adaTangga || (zona.length >= 1 && (KATA_RENCANA.test(w) || !!m)))) return { arah: "MASUK", campuran: false, alasan: "tangga/zona + target TP", zonaMasukUlang: [], zonaMasuk: zona, kosong: false };
  // 7. "TP di X" TANPA rencana masuk = level jual → KELUAR (boss: "kalau dia bilang TP bukan signal masuk itu signal keluar")
  if (RE_TP_LEVEL.test(w)) return { arah: "KELUAR", campuran: false, alasan: `level TP "${w.match(RE_TP_LEVEL)![0].trim()}" tanpa rencana masuk`, zonaMasukUlang: [], zonaMasuk: [], kosong: false };
  // 8. kata untung lemah (cuan/profit/panen/cukur) tanpa kata masuk → KELUAR
  if (RE_A_LEMAH.test(w) && !m && !(RE_A_TUNGGU.test(w) && zona.length)) return { arah: "KELUAR", campuran: false, alasan: `kata untung "${w.match(RE_A_LEMAH)![0]}" tanpa kata masuk`, zonaMasukUlang: [], zonaMasuk: [], kosong: false };
  // 9. kata masuk / nunggu + zona / tangga turun / kata rencana + zona ("zona 3m", "support 3m", "watch list 3m") → MASUK
  if (m) return { arah: "MASUK", campuran: false, alasan: `kata masuk "${m[0]}"`, zonaMasukUlang: [], zonaMasuk: zona, kosong: false };
  if (RE_A_TUNGGU.test(w) && zona.length) return { arah: "MASUK", campuran: false, alasan: "nunggu + zona", zonaMasukUlang: [], zonaMasuk: zona, kosong: false };
  if (adaTangga) return { arah: "MASUK", campuran: false, alasan: "tangga turun", zonaMasukUlang: [], zonaMasuk: zona, kosong: false };
  if (zona.length && KATA_RENCANA.test(w)) return { arah: "MASUK", campuran: false, alasan: `kata rencana "${w.match(KATA_RENCANA)![0]}" + zona`, zonaMasukUlang: [], zonaMasuk: zona, kosong: false };
  return info("tanpa kata masuk/keluar", true);
}

/**
 * FUNGSI MURNI — arah satu posting untuk satu ticker. Prioritas: peringatan → INFO · TP sudah terjadi → KELUAR · retrospektif tanpa kata
 * keluar → INFO · kata keluar yang BUKAN level rencana → KELUAR (+campuran) · kata keluar yang semuanya level jual/stop sesudah kata masuk
 * / tangga ("serok 5m - 4.5m, cut 4m", "beli 1m, jual di 3m", "TP 2x") → MASUK · tangga/zona + "TP <angka>" → MASUK · "TP <angka>" tanpa
 * rencana → KELUAR · kata untung lemah tanpa kata masuk → KELUAR · kata masuk / nunggu+zona / tangga / kata rencana + zona → MASUK · selain
 * itu INFO, kecuali parser lama menyebutnya rencana/sudah-beli (`eT`) → MASUK. Multi-ticker dinilai per jendela (jendelaTicker); jendela
 * tanpa kata arah memakai arah seluruh posting. zonaMasuk untuk MASUK: zona ticker dari ekstrakCallTicker (`eT`) bila ada — KECUALI
 * posting menyebut level jual/stop (zonaDariArah: angka sebelum level itu saja).
 */
export function arahCall(teks: string, eT?: CallEkstrak | null, tick?: string | null): HasilArah {
  const penuh = String(teks ?? "");
  const w = jendelaTicker(penuh, tick);
  let h = nilaiArah(w);
  if (h.kosong && w !== penuh) { const hp = nilaiArah(penuh); if (!hp.kosong) h = { ...hp, alasan: `${hp.alasan} (seluruh posting)` }; }
  // tanpa kata arah sama sekali: ikuti parser lama bila ia menyebut rencana/sudah-beli ("ane hold", "masih hold") — dulu tetap dikartu CALL
  if (h.kosong && (eT?.jenis === "rencana" || eT?.jenis === "sudah-beli")) h = { ...h, arah: "MASUK", alasan: `parser lama: ${eT.jenis}`, zonaMasuk: [...eT.zona] };
  const { kosong: _k, ...hasil } = h;
  void _k;
  if (hasil.arah === "MASUK" && eT?.zona.length && !hasil.zonaDariArah) hasil.zonaMasuk = [...eT.zona];
  return hasil;
}

/**
 * FUNGSI MURNI — ekstraksi yang DISIMPAN ke kol_call sesudah arah diketahui: KELUAR → jenis 'tp' (atau 'exit' bila parser lama sudah
 * exit) tanpa zona (angka di posting TP adalah level jual, bukan zona beli); MASUK yang parser lama anggap 'tp'/'exit'/'sebut' atau yang
 * menyebut level jual/stop (zonaDariArah) → 'rencana' (sudah-beli tetap) dengan zona beli dari arah; selain itu apa adanya.
 */
export function koreksiArah(eT: CallEkstrak, a: HasilArah): CallEkstrak {
  if (a.arah === "KELUAR") return { ...eT, jenis: eT.jenis === "exit" ? "exit" : "tp", zona: [], zonaLo: null, zonaHi: null, satuan: null };
  if (a.arah === "MASUK" && (eT.jenis === "tp" || eT.jenis === "exit" || a.zonaDariArah)) {
    const z = a.zonaDariArah ? a.zonaMasuk : eT.zona.length ? eT.zona : a.zonaMasuk;
    return { ...eT, jenis: eT.jenis === "sudah-beli" ? "sudah-beli" : "rencana", zona: z, zonaLo: z.length ? Math.min(...z) : null, zonaHi: z.length ? Math.max(...z) : null, satuan: z.length ? "mcap" : null };
  }
  return eT;
}

// ---------------------------------------------------------------------------
// 2. PENGAMBILAN POSTING (Nitter RSS, jeda sopan, rotasi instance)
// ---------------------------------------------------------------------------
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ambil timeline satu handle. Mengembalikan [] bila semua instance gagal — modul ini tidak boleh menjatuhkan bot. */
export async function ambilPostingHandle(handle: string): Promise<SebutX[]> {
  const c = getConfig();
  const instance = c.xSebut.instance.filter(Boolean);
  if (!instance.length) return [];
  const istirahat = kvGetJson<Record<string, number>>(KV_ISTIRAHAT, {});
  const hidup = instance.filter((h) => (istirahat[h] ?? 0) < Date.now());
  const dipakai = hidup.length ? hidup : instance;
  for (const host of dipakai) {
    try {
      const xml = await getText(`https://${host}/${handle}/rss`, {
        timeoutMs: c.xSebut.timeoutDetik * 1000,
        headers: { accept: "application/rss+xml, application/xml;q=0.9" },
      });
      if (!/<rss|<feed/i.test(xml)) throw new Error(`bukan RSS dari ${host}`);
      delete istirahat[host];
      kvSetJson(KV_ISTIRAHAT, istirahat);
      return uraiRssNitter(xml, handle, `nitter:${host}`);
    } catch (err) {
      istirahat[host] = Date.now() + 30 * 60_000;
      logger.debug({ host, handle, err: String(err) }, "kol-call: instance gagal, rotasi");
      await tidur(c.kolCall.jedaDetik * 1000);
    }
  }
  kvSetJson(KV_ISTIRAHAT, istirahat);
  return [];
}

// ---------------------------------------------------------------------------
// 3. RESOLUSI TOKEN (DB dulu, DexScreener hanya bila perlu, ≤ 1 permintaan/detik)
// ---------------------------------------------------------------------------
export interface TokenCall {
  chain: string | null;
  ca: string | null;
  tokenId: number | null;
  symbol: string | null;
  mcap: number | null;
  harga: number | null;
  liq: number | null;
  umurJam: number | null;
  row: TokenRow | null;
}

const KOSONG: TokenCall = { chain: null, ca: null, tokenId: null, symbol: null, mcap: null, harga: null, liq: null, umurJam: null, row: null };

/** Alamat EVM disimpan huruf kecil; alamat Solana peka huruf besar-kecil, jadi dibiarkan apa adanya. */
const norm = (a: string): string => (/^0x/i.test(a) ? a.toLowerCase() : a);

const CHAIN_EVM = ["robinhood", "arc", "base", "bsc", "ethereum"];

function dariRow(row: TokenRow, now: number): TokenCall {
  const lahir = row.pair_created_at ?? row.first_seen_at;
  return {
    chain: row.chain, ca: row.address, tokenId: row.id, symbol: row.symbol,
    mcap: row.mcap_usd, harga: row.price_usd, liq: row.liquidity_usd,
    umurJam: lahir ? (now - lahir) / JAM : null, row,
  };
}

/**
 * Pilih satu baris token dari beberapa kandidat bersimbol sama.
 * Urutan pertimbangan: (1) mcap masuk akal terhadap zona yang disebut KOL, (2) chain yang ditebak dari teks,
 * (3) likuiditas. Tanpa zona, jatuh kembali ke likuiditas — perilaku lama.
 */
export function pilihKandidat(rows: TokenRow[], o: { chainPetunjuk: string | null; zonaHi: number | null }): TokenRow | null {
  if (!rows.length) return null;
  let pakai = rows;
  if (o.zonaHi != null) {
    // Buang kandidat yang mcap-nya MUSTAHIL untuk zona yang disebut (di luar 1/20 … 20 kali). Lebih baik
    // "token tidak dikenali" daripada kartu dengan mcap salah 98 % — kartu tanpa token memang tidak dikirim.
    const masukAkal = rows.filter((r) => {
      if (r.mcap_usd == null || r.mcap_usd <= 0) return true;    // tanpa mcap: biarkan dinilai kolom lain
      const rasio = r.mcap_usd / o.zonaHi!;
      return rasio >= 0.05 && rasio <= 20;
    });
    if (!masukAkal.length) return null;
    pakai = masukAkal;
  }
  const nilai = (r: TokenRow): number => {
    let n = 0;
    if (o.zonaHi != null && r.mcap_usd != null && r.mcap_usd > 0) n -= Math.abs(Math.log10(r.mcap_usd / o.zonaHi));
    if (o.chainPetunjuk && r.chain === o.chainPetunjuk) n += 10;
    n += Math.min(5, Math.log10(Math.max(1, r.liquidity_usd ?? 1)));
    return n;
  };
  return [...pakai].sort((a, b) => nilai(b) - nilai(a))[0] ?? null;
}

/** Cari token dari CA (DB semua chain EVM) atau dari ticker (DB → cache kv → DexScreener). */
export async function resolusiToken(
  ticker: string | null,
  ca: string | null,
  chainPetunjuk: string | null,
  now = Date.now(),
  opsi: { chainPasti?: boolean; zonaHi?: number | null } = {},
): Promise<TokenCall> {
  const db = getDb();
  // Chain hanya boleh MENYARING kandidat bila ia benar-benar disebut; tebakan bentuk alamat hanya mengurutkan.
  const saringChain = opsi.chainPasti ? chainPetunjuk : null;
  if (ca) {
    const urut = chainPetunjuk ? [chainPetunjuk, ...CHAIN_EVM.filter((c) => c !== chainPetunjuk)] : CHAIN_EVM;
    const daftar = /^0x/.test(ca) ? urut : ["solana"];
    for (const ch of daftar) {
      const row = getTokenByAddress(ch, /^0x/.test(ca) ? ca.toLowerCase() : ca);
      if (row) return dariRow(row, now);
    }
    return { ...KOSONG, chain: chainPetunjuk, ca };
  }
  if (!ticker) return { ...KOSONG };

  // 1) token yang sudah dikenal bot. Simbol memecoin sering kembar di banyak chain, jadi kandidat DIPILIH,
  //    bukan sekadar "yang paling likuid": bila KOL menyebut zona mcap, token yang mcap-nya jauh dari zona itu
  //    hampir pasti token kembar (kasus nyata: $OPTIMUS Robinhood $5 jt vs $OPTIMUS Solana $75 rb).
  // `lower(symbol) = lower(?)` (4 Okt 2026, lag event loop): syarat yang TERSIRAT oleh UPPER(symbol) = ticker ASCII, ditambahkan
  // hanya supaya idx_tokens_lower_symbol terpakai — tanpa itu UPPER(symbol) memindai ±10 jt baris tokens (0,25–8,6 dtk).
  const kandidat = db.prepare(
    `SELECT * FROM tokens WHERE lower(symbol) = lower(?) AND UPPER(symbol) = ? ${saringChain ? "AND chain = ?" : ""}
     ORDER BY COALESCE(liquidity_usd, 0) DESC LIMIT 12`,
  ).all(...(saringChain ? [ticker.toUpperCase(), ticker.toUpperCase(), saringChain] : [ticker.toUpperCase(), ticker.toUpperCase()])) as TokenRow[];
  const terbaik = pilihKandidat(kandidat, { chainPetunjuk, zonaHi: opsi.zonaHi ?? null });
  if (terbaik) return dariRow(terbaik, now);

  // 2) cache kv (supaya ticker yang sama tidak memanggil DexScreener berulang)
  const cache = kvGetJson<{ chain: string; ca: string; pada: number } | null>(`${KV_CA_CACHE}${ticker.toUpperCase()}`, null);
  if (cache && now - cache.pada < 24 * JAM) {
    const r2 = getTokenByAddress(cache.chain, cache.ca);
    return r2 ? dariRow(r2, now) : { ...KOSONG, chain: cache.chain, ca: cache.ca };
  }

  // 3) DexScreener search — satu permintaan, dipilih pair paling likuid dengan simbol persis
  try {
    const hasil = await searchPairs(ticker);
    const cocok = hasil
      .filter((h) => (h.symbol ?? "").toUpperCase() === ticker.toUpperCase())
      .filter((h) => !saringChain || h.chain === saringChain)
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0];
    if (cocok) {
      kvSetJson(`${KV_CA_CACHE}${ticker.toUpperCase()}`, { chain: cocok.chain, ca: norm(cocok.address), pada: now });
      const r3 = getTokenByAddress(cocok.chain, cocok.address);
      if (r3) return dariRow(r3, now);
      return {
        // EVM selalu huruf kecil: kunci UNIQUE kol_call/tokens memakai bentuk itu
        ...KOSONG, chain: cocok.chain, ca: norm(cocok.address), symbol: cocok.symbol ?? ticker,
        mcap: cocok.mcapUsd ?? null, harga: cocok.priceUsd ?? null, liq: cocok.liquidityUsd ?? null,
        umurJam: cocok.pairCreatedAt ? (now - cocok.pairCreatedAt) / JAM : null,
      };
    }
  } catch (err) {
    logger.debug({ ticker, err: String(err) }, "kol-call: DexScreener search gagal");
  }
  return { ...KOSONG, chain: chainPetunjuk };
}

// ---------------------------------------------------------------------------
// 3b. RESOLUSI SEBUTAN → CA (18 Sep 2026)
//
// KENAPA ADA: roster 17 Sep menemukan 67 posting ber-token dari 326, tetapi hanya 8 yang cocok dengan tabel
// `tokens` — 59 hilang di situ, dan karena itu NOL handle bisa divonis. `resolusiToken` di atas hanya menutup
// kasus "token sudah dikenal bot"; fungsi ini menutup kasus "token belum pernah masuk semesta kita sama sekali":
// DexScreener search → (cadangan) GeckoTerminal search, lalu token itu DITULIS ke `tokens` dan dimasukkan ke
// pantauan 7 hari supaya jalur harganya terekam KE DEPAN.
//
// Yang sengaja TIDAK dilakukan: menebak. Bila satu ticker cocok beberapa token yang sama-sama likuid, semua
// kandidat disimpan dengan tanda `ambigu` dan TIDAK ada kartu — lebih baik "tidak dikenali" daripada rekam jejak
// yang menilai orang dari token yang salah (pelajaran $OPTIMUS Robinhood $5 jt vs kembaran Solana $75 rb).
// ---------------------------------------------------------------------------
export interface KandidatSebutan {
  chain: string;              // chain kita, atau nama chain asing apa adanya bila belum didukung
  chainDidukung: boolean;
  ca: string;
  symbol: string | null;
  pair: string | null;
  liq: number | null;
  mcap: number | null;
  harga: number | null;
  pairCreatedAt: number | null;
  sumber: "db" | "dexscreener" | "geckoterminal";
}

export type JalurSebutan = "ca" | "db" | "cache" | "dexscreener" | "geckoterminal" | "gagal";

export interface HasilSebutan {
  ticker: string | null;
  caDisebut: string | null;
  utama: KandidatSebutan | null;
  /** SEMUA kandidat yang terlihat, termasuk chain yang tidak kita dukung — bahan laporan "kenapa tak terpetakan". */
  kandidat: KandidatSebutan[];
  ambigu: boolean;
  jalur: JalurSebutan;
  sebab: string | null;
}

const KOSONG_SEBUTAN: HasilSebutan = { ticker: null, caDisebut: null, utama: null, kandidat: [], ambigu: false, jalur: "gagal", sebab: null };

/** Ambang "dua kandidat sama kuat": likuiditas runner-up ≥ 30 % dari yang teratas. */
export const AMBANG_AMBIGU = 0.3;

const liqDari = (k: KandidatSebutan): number => k.liq ?? 0;

/**
 * Pilih satu kandidat dari hasil pencarian. Sama semangatnya dengan `pilihKandidat` (baris DB), tetapi bekerja
 * pada hasil pencarian lintas-chain dan IKUT MELAPORKAN keambiguan alih-alih menyembunyikannya.
 */
export function pilihSebutan(
  kandidat: KandidatSebutan[],
  o: { ticker?: string | null; chainPetunjuk?: string | null; chainPasti?: boolean; zonaHi?: number | null } = {},
): { utama: KandidatSebutan | null; urut: KandidatSebutan[]; ambigu: boolean; sebab: string | null } {
  if (!kandidat.length) return { utama: null, urut: [], ambigu: false, sebab: "tidak ditemukan di DexScreener maupun GeckoTerminal" };
  let pakai = kandidat;
  if (o.ticker) {
    const persis = pakai.filter((k) => (k.symbol ?? "").toUpperCase() === o.ticker!.toUpperCase());
    if (persis.length) pakai = persis;
  }
  const asing = pakai.filter((k) => !k.chainDidukung);
  pakai = pakai.filter((k) => k.chainDidukung);
  if (!pakai.length) {
    const chainAsing = [...new Set(asing.map((k) => k.chain))].slice(0, 3).join("/");
    return { utama: null, urut: [], ambigu: false, sebab: `hanya ada di chain yang tidak kita dukung (${chainAsing || "?"})` };
  }
  if (o.chainPasti && o.chainPetunjuk) {
    const diChain = pakai.filter((k) => k.chain === o.chainPetunjuk);
    if (diChain.length) pakai = diChain;
  }
  if (o.zonaHi != null && o.zonaHi > 0) {
    // buang kandidat yang mcap-nya mustahil untuk zona yang disebut (di luar 1/20 … 20 kali) — aturan sama
    // dengan pilihKandidat supaya dua jalur resolusi tidak pernah berbeda pendapat
    const masukAkal = pakai.filter((k) => {
      if (k.mcap == null || k.mcap <= 0) return true;
      const rasio = k.mcap / o.zonaHi!;
      return rasio >= 0.05 && rasio <= 20;
    });
    if (!masukAkal.length) return { utama: null, urut: [], ambigu: false, sebab: `mcap semua kandidat mustahil untuk zona ${fmtUsd(o.zonaHi)}` };
    pakai = masukAkal;
  }
  const nilai = (k: KandidatSebutan): number => {
    let n = 0;
    if (o.zonaHi != null && o.zonaHi > 0 && k.mcap != null && k.mcap > 0) n -= Math.abs(Math.log10(k.mcap / o.zonaHi));
    if (o.chainPetunjuk && k.chain === o.chainPetunjuk) n += 10;
    n += Math.min(5, Math.log10(Math.max(1, liqDari(k))));
    return n;
  };
  const urut = [...pakai].sort((a, b) => nilai(b) - nilai(a));
  const utama = urut[0] ?? null;
  const kedua = urut[1];
  const ambigu = !!kedua && liqDari(kedua) >= AMBANG_AMBIGU * liqDari(urut[0]!) && !(o.chainPasti && o.chainPetunjuk);
  return { utama, urut, ambigu, sebab: null };
}

// --- cache per (ticker, chain, hari) ---------------------------------------
const KV_SEBUT_CACHE = "kol_sebut_";
const hariKunci = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const kunciCacheSebutan = (ticker: string, chain: string | null, now: number): string =>
  `${KV_SEBUT_CACHE}${ticker.toUpperCase()}_${chain ?? "any"}_${hariKunci(now)}`;

interface IsiCacheSebutan { kandidat: KandidatSebutan[]; ambigu: boolean; jalur: JalurSebutan; sebab: string | null }

function bacaCacheSebutan(db: Database.Database, kunci: string): IsiCacheSebutan | null {
  try {
    const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(kunci) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as IsiCacheSebutan) : null;
  } catch { return null; }
}

function tulisCacheSebutan(db: Database.Database, kunci: string, isi: IsiCacheSebutan): void {
  try {
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(kunci, JSON.stringify(isi));
  } catch { /* kv belum ada (uji) */ }
}

// --- sumber pencarian (bisa diganti pada uji) ------------------------------
export interface SumberSebutan {
  dex: (q: string) => Promise<KandidatSebutan[]>;
  gecko: (q: string) => Promise<KandidatSebutan[]>;
}

const dexAsli = async (q: string): Promise<KandidatSebutan[]> =>
  (await searchPairsSemuaChain(q)).map((p) => ({
    chain: p.chain ?? p.chainId,
    chainDidukung: !!p.chain,
    ca: p.chain && /^0x/i.test(p.address) ? p.address.toLowerCase() : p.address,
    symbol: p.symbol, pair: p.pairAddress, liq: p.liquidityUsd, mcap: p.mcapUsd, harga: p.priceUsd,
    pairCreatedAt: p.pairCreatedAt, sumber: "dexscreener" as const,
  }));

const geckoAsli = async (q: string): Promise<KandidatSebutan[]> =>
  (await cariPoolGecko(q)).map((p) => ({
    chain: p.chain ?? p.net,
    chainDidukung: !!p.chain,
    ca: p.chain && /^0x/i.test(p.address) ? p.address.toLowerCase() : p.address,
    symbol: p.symbol, pair: p.pairAddress, liq: p.liquidityUsd, mcap: p.mcapUsd, harga: p.priceUsd,
    pairCreatedAt: p.pairCreatedAt, sumber: "geckoterminal" as const,
  }));

export const SUMBER_ASLI: SumberSebutan = { dex: dexAsli, gecko: geckoAsli };

let sebutanTerakhir = 0;   // penjaga ≤1 permintaan/detik ke DexScreener

/**
 * Resolusi satu SEBUTAN (CA eksplisit atau `$TICKER`/nama) menjadi kandidat token.
 *
 * Urutan: CA eksplisit → tabel `tokens` → cache hari ini → DexScreener search (≤1 req/dtk) →
 * GeckoTerminal search (cadangan). Hasilnya TIDAK ditulis ke `tokens` di sini — penulisan dan pantauan
 * dipisah ke `simpanTokenSebutan` / `catatPantauSebutan` supaya fungsi ini bisa diuji tanpa DB produksi.
 */
export async function resolusiSebutan(
  ticker: string | null,
  ca: string | null,
  chainPetunjuk: string | null,
  o: {
    chainPasti?: boolean; zonaHi?: number | null; now?: number;
    db?: Database.Database; sumber?: SumberSebutan; pakaiCache?: boolean; jedaMs?: number;
  } = {},
): Promise<HasilSebutan> {
  const now = o.now ?? Date.now();
  const db = o.db ?? getDb();
  const sumber = o.sumber ?? SUMBER_ASLI;

  // 1) CA eksplisit: tidak ada yang perlu ditebak
  if (ca) {
    const caN = norm(ca);
    const urut = chainPetunjuk ? [chainPetunjuk, ...CHAIN_EVM.filter((c) => c !== chainPetunjuk)] : CHAIN_EVM;
    // lookup lewat `db` yang dioper (bukan getTokenByAddress global) supaya alat riset bisa memakai DB salinan
    const qCa = db.prepare("SELECT * FROM tokens WHERE chain = ? AND address = ?");
    for (const ch of /^0x/.test(caN) ? urut : ["solana"]) {
      const row = qCa.get(ch, caN) as TokenRow | undefined;
      if (row) {
        return {
          ...KOSONG_SEBUTAN, ticker, caDisebut: caN, jalur: "ca",
          utama: { chain: row.chain, chainDidukung: true, ca: row.address, symbol: row.symbol, pair: row.pair_address, liq: row.liquidity_usd, mcap: row.mcap_usd, harga: row.price_usd, pairCreatedAt: row.pair_created_at, sumber: "db" },
          kandidat: [],
        };
      }
    }
    // CA yang belum dikenal: cari pair-nya supaya token bisa DITULIS ke tokens (inilah 59 posting yang hilang)
    const hasil = await cariDuaSumber(caN, sumber, o.jedaMs ?? 1_000);
    const p = pilihSebutan(hasil.kandidat.filter((k) => k.ca.toLowerCase() === caN.toLowerCase()), { chainPetunjuk, chainPasti: o.chainPasti });
    return {
      ticker, caDisebut: caN, utama: p.utama, kandidat: hasil.kandidat, ambigu: p.ambigu,
      jalur: p.utama ? hasil.jalur : "gagal",
      sebab: p.utama ? null : (p.sebab ?? "CA tidak dikenal DexScreener maupun GeckoTerminal (token mati?)"),
    };
  }

  if (!ticker) return { ...KOSONG_SEBUTAN, sebab: "posting tidak menyebut ticker maupun CA" };
  const tick = ticker.toUpperCase();

  // 2) sudah dikenal bot → jalur lama (pilihKandidat), tanpa jaringan sama sekali
  const saringChain = o.chainPasti ? chainPetunjuk : null;
  const rows = db.prepare(
    `SELECT * FROM tokens WHERE lower(symbol) = lower(?) AND UPPER(symbol) = ? ${saringChain ? "AND chain = ?" : ""}
     ORDER BY COALESCE(liquidity_usd, 0) DESC LIMIT 12`,
  ).all(...(saringChain ? [tick, tick, saringChain] : [tick, tick])) as TokenRow[];
  const terbaik = pilihKandidat(rows, { chainPetunjuk, zonaHi: o.zonaHi ?? null });
  if (terbaik) {
    const semua: KandidatSebutan[] = rows.map((r) => ({
      chain: r.chain, chainDidukung: true, ca: r.address, symbol: r.symbol, pair: r.pair_address,
      liq: r.liquidity_usd, mcap: r.mcap_usd, harga: r.price_usd, pairCreatedAt: r.pair_created_at, sumber: "db" as const,
    }));
    const p = pilihSebutan(semua, { ticker: tick, chainPetunjuk, chainPasti: o.chainPasti, zonaHi: o.zonaHi ?? null });
    const utama = semua.find((k) => k.ca === terbaik.address && k.chain === terbaik.chain) ?? p.utama;
    return { ticker: tick, caDisebut: null, utama, kandidat: semua, ambigu: p.ambigu, jalur: "db", sebab: null };
  }

  // 3) cache hari ini (ticker, chain) — satu ticker tidak boleh memanggil DexScreener berulang kali
  const kunci = kunciCacheSebutan(tick, saringChain, now);
  if (o.pakaiCache !== false) {
    const c = bacaCacheSebutan(db, kunci);
    if (c) {
      const p = pilihSebutan(c.kandidat, { ticker: tick, chainPetunjuk, chainPasti: o.chainPasti, zonaHi: o.zonaHi ?? null });
      return { ticker: tick, caDisebut: null, utama: p.utama, kandidat: c.kandidat, ambigu: p.ambigu, jalur: "cache", sebab: p.utama ? null : (p.sebab ?? c.sebab) };
    }
  }

  // 4) DexScreener → GeckoTerminal
  const hasil = await cariDuaSumber(tick, sumber, o.jedaMs ?? 1_000);
  const p = pilihSebutan(hasil.kandidat, { ticker: tick, chainPetunjuk, chainPasti: o.chainPasti, zonaHi: o.zonaHi ?? null });
  const out: HasilSebutan = {
    ticker: tick, caDisebut: null, utama: p.utama, kandidat: hasil.kandidat, ambigu: p.ambigu,
    jalur: p.utama ? hasil.jalur : "gagal", sebab: p.utama ? null : p.sebab,
  };
  if (o.pakaiCache !== false) tulisCacheSebutan(db, kunci, { kandidat: hasil.kandidat, ambigu: out.ambigu, jalur: out.jalur, sebab: out.sebab });
  return out;
}

/** DexScreener dulu (≤1 permintaan/detik); GeckoTerminal hanya bila DexScreener tidak menemukan apa pun. */
async function cariDuaSumber(q: string, sumber: SumberSebutan, jedaMs: number): Promise<{ kandidat: KandidatSebutan[]; jalur: JalurSebutan }> {
  const lewat = Date.now() - sebutanTerakhir;
  if (jedaMs > 0 && lewat < jedaMs) await tidur(jedaMs - lewat);
  sebutanTerakhir = Date.now();
  let dex: KandidatSebutan[] = [];
  try { dex = await sumber.dex(q); } catch (err) { logger.debug({ q, err: String(err) }, "sebutan: DexScreener gagal"); }
  if (dex.some((k) => k.chainDidukung)) return { kandidat: dex, jalur: "dexscreener" };
  let gt: KandidatSebutan[] = [];
  try { gt = await sumber.gecko(q); } catch (err) { logger.debug({ q, err: String(err) }, "sebutan: GeckoTerminal gagal"); }
  return { kandidat: [...dex, ...gt], jalur: gt.some((k) => k.chainDidukung) ? "geckoterminal" : "gagal" };
}

/** Chain yang boleh ditulis ke `tokens` (skema kolektor kita) — selebihnya dilaporkan sebagai tak didukung. */
const CHAIN_TULIS = ["solana", "bsc", "base", "robinhood", "arc"];

/**
 * Catat hasil resolusi satu sebutan ke `kol_sebut_resolusi` (migrasi 077) — TERMASUK yang gagal dan yang ambigu.
 *
 * Kenapa harus disimpan: penilaian call (`kolRoster.cariToken`) berjalan SINKRON tanpa jaringan, jadi ia tidak
 * bisa mengulang penimbangan chain/zona/likuiditas yang baru saja dilakukan di sini. Tanpa baris ini, ticker
 * yang kembarannya banyak akan tetap dibuang sebagai "ambigu" walau kita sudah tahu jawabannya.
 */
export function simpanResolusiSebutan(
  db: Database.Database,
  b: { handle: string; tweetId: string; ticker: string | null; waktu: number; tokenId: number | null; hasil: HasilSebutan },
  now = Date.now(),
): number {
  if (!adaTabel(db, "kol_sebut_resolusi")) return 0;
  const h = b.hasil;
  return db.prepare(
    `INSERT INTO kol_sebut_resolusi (handle, tweet_id, ticker, ca_disebut, waktu, chain, ca, token_id, symbol, ambigu, jalur, sebab, kandidat_json, pada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(handle, tweet_id, ticker) DO UPDATE SET
       chain = excluded.chain, ca = excluded.ca, token_id = COALESCE(excluded.token_id, kol_sebut_resolusi.token_id),
       symbol = excluded.symbol, ambigu = excluded.ambigu, jalur = excluded.jalur, sebab = excluded.sebab,
       kandidat_json = excluded.kandidat_json, pada = excluded.pada`,
  ).run(
    b.handle, b.tweetId, b.ticker ?? "", h.caDisebut, b.waktu,
    h.utama?.chain ?? null, h.utama?.ca ?? null, b.tokenId, h.utama?.symbol ?? null,
    h.ambigu ? 1 : 0, h.jalur, h.sebab, JSON.stringify(h.kandidat.slice(0, 6)), now,
  ).changes;
}

/** Tulis kandidat terpilih ke `tokens` (upsert minimal). Mengembalikan baris token, atau null bila chain asing. */
export function simpanTokenSebutan(k: KandidatSebutan, sumber = "kol-sebutan"): TokenRow | null {
  if (!k.chainDidukung || !CHAIN_TULIS.includes(k.chain)) return null;
  try {
    return upsertToken({
      chain: k.chain as Chain, address: k.ca, pairAddress: k.pair, symbol: k.symbol, name: k.symbol,
      pairCreatedAt: k.pairCreatedAt, priceUsd: k.harga, mcapUsd: k.mcap, liquidityUsd: k.liq, source: sumber,
    });
  } catch (err) {
    logger.debug({ ca: k.ca, err: String(err) }, "sebutan: upsert tokens gagal");
    return null;
  }
}

// --- pantauan 7 hari -------------------------------------------------------
export const HARI_PANTAU_SEBUTAN = 7;
const KV_PANTAU = "kol_call_pantau_sebut";
/** skor kv runner_<id> untuk tier 3 (refreshPanasTick menuntut ≥40; pola sama dengan runner/watchlist.ts) */
const SKOR_PANTAU = 48;

interface EntriPantau { id: number; chain: string; handle: string; sampai: number }

export function daftarPantauSebutan(db: Database.Database): EntriPantau[] {
  try {
    const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(KV_PANTAU) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as EntriPantau[]) : [];
  } catch { return []; }
}

function tulisPantau(db: Database.Database, daftar: EntriPantau[]): void {
  try {
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(KV_PANTAU, JSON.stringify(daftar.slice(-200)));
  } catch { /* kv belum ada */ }
}

/**
 * Masukkan token yang disebut KOL ke pantauan SNAPSHOT selama 7 hari.
 *
 * Caranya hanya kv `runner_<id>` yang disegarkan tiap tick: `pengamatan.refreshPanasTick` memotret semua token
 * dengan kv itu (skor ≥40, umur kv ≤30 menit) per menit. Itu persis yang dibutuhkan roster — jalur harga ke
 * depan — dan tidak lebih.
 *
 * SENGAJA TIDAK menulis baris `mikro_watch`. Anggota mikro_watch dinilai runner-watch dan bisa naik ke
 * SETUP/KANDIDAT/ENTRY, artinya sebutan seorang KOL akan diam-diam menambah kolam kandidat varian R. Modul ini
 * pengumpul, bukan saringan baru (catatan pemilik: "jangan tambah aturan dulu"), jadi batasnya di snapshot.
 */
export function catatPantauSebutan(db: Database.Database, tokenId: number, chain: string, handle: string, now = Date.now()): void {
  const daftar = daftarPantauSebutan(db).filter((e) => e.id !== tokenId);
  daftar.push({ id: tokenId, chain, handle, sampai: now + HARI_PANTAU_SEBUTAN * 24 * JAM });
  tulisPantau(db, daftar);
  segarkanSatu(db, { id: tokenId, chain, handle, sampai: now + HARI_PANTAU_SEBUTAN * 24 * JAM }, now);
}

function segarkanSatu(db: Database.Database, e: EntriPantau, now: number): void {
  try {
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(`runner_${e.id}`, JSON.stringify({ pada: now, skor: SKOR_PANTAU, tier: 3, sebutan: e.handle }));
  } catch (err) {
    logger.debug({ id: e.id, err: String(err) }, "sebutan: pantau gagal");
  }
}

/**
 * Segarkan kv runner_<id> untuk semua sebutan yang belum 7 hari; buang yang sudah lewat.
 * Wajib dipanggil tiap tick: `refreshPanasTick` mengabaikan kv yang lebih tua dari 30 menit.
 */
export function segarkanPantauSebutan(db: Database.Database, now = Date.now()): { aktif: number; keluar: number } {
  const daftar = daftarPantauSebutan(db);
  if (!daftar.length) return { aktif: 0, keluar: 0 };
  const hidup: EntriPantau[] = [];
  let keluar = 0;
  for (const e of daftar) {
    if (e.sampai <= now) {
      keluar++;
      try { db.prepare("DELETE FROM kv WHERE key = ?").run(`runner_${e.id}`); } catch { /* biarkan */ }
      continue;
    }
    hidup.push(e);
    segarkanSatu(db, e, now);
  }
  tulisPantau(db, hidup);
  return { aktif: hidup.length, keluar };
}

/**
 * Resolusi LUAS untuk tick: `resolusiToken` (DB/cache lama) dulu, lalu `resolusiSebutan` bila token belum
 * dikenal — dan bila ketemu, token ditulis ke `tokens` + masuk pantauan 7 hari.
 */
export async function resolusiTokenLuas(
  ticker: string | null,
  ca: string | null,
  chainPetunjuk: string | null,
  posting: { handle: string; tweetId: string; waktu: number },
  now = Date.now(),
  opsi: { chainPasti?: boolean; zonaHi?: number | null; db?: Database.Database; pantau?: boolean } = {},
): Promise<{ tok: TokenCall; sebutan: HasilSebutan | null }> {
  const db = opsi.db ?? getDb();
  const tok = await resolusiToken(ticker, ca, chainPetunjuk, now, { chainPasti: opsi.chainPasti, zonaHi: opsi.zonaHi });
  if (tok.tokenId) return { tok, sebutan: null };

  const s = await resolusiSebutan(ticker, ca ?? tok.ca, chainPetunjuk, {
    chainPasti: opsi.chainPasti, zonaHi: opsi.zonaHi, now, db,
  });
  const catat = (tokenId: number | null): void => {
    try { simpanResolusiSebutan(db, { handle: posting.handle, tweetId: posting.tweetId, ticker, waktu: posting.waktu, tokenId, hasil: s }, now); }
    catch (err) { logger.debug({ err: String(err) }, "sebutan: simpan resolusi gagal"); }
  };
  if (!s.utama || s.ambigu) { catat(null); return { tok, sebutan: s }; }   // ambigu → JANGAN tebak
  const row = simpanTokenSebutan(s.utama);
  catat(row?.id ?? null);
  if (!row) return { tok, sebutan: s };
  if (opsi.pantau !== false) catatPantauSebutan(db, row.id, row.chain, posting.handle, now);
  return { tok: dariRow(row, now), sebutan: s };
}

// ---------------------------------------------------------------------------
// 4. SIMPAN
// ---------------------------------------------------------------------------
export const adaTabel = (db: Database.Database, nama: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);

export interface BarisCall {
  handle: string; tweetId: string; waktu: number; teks: string; url: string | null;
  ticker: string; tickerSemua: string[]; e: CallEkstrak; tok: TokenCall;
  backfill: boolean; kartu: boolean; tesisId: number | null;
}

/** Tulis satu baris kol_call. Mengembalikan id baris baru, atau 0 bila baris itu sudah ada. */
export function simpanCall(db: Database.Database, b: BarisCall, now = Date.now()): number {
  const r = db.prepare(
    `INSERT OR IGNORE INTO kol_call (pada, handle, tweet_id, waktu, teks, url, ticker, ticker_json, chain, ca, token_id,
       jenis, zona_lo, zona_hi, zona_json, satuan, target, alasan, mcap_saat, harga_saat, backfill, kartu, tesis_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    now, b.handle, b.tweetId, b.waktu, b.teks.slice(0, 280), b.url, b.ticker, JSON.stringify(b.tickerSemua),
    b.tok.chain ?? b.e.chain, b.tok.ca, b.tok.tokenId, b.e.jenis, b.e.zonaLo, b.e.zonaHi, JSON.stringify(b.e.zona),
    b.e.satuan, b.e.target, b.e.alasan, b.tok.mcap, b.tok.harga, b.backfill ? 1 : 0, b.kartu ? 1 : 0, b.tesisId,
  );
  return r.changes ? Number(r.lastInsertRowid) : 0;
}

/** Zona yang disebut KOL → kv untuk varian TS (lihat catatan koordinasi di kepala berkas). */
export function catatZonaUntukTs(b: BarisCall): void {
  if (!b.tok.ca || b.e.zonaLo == null) return;
  const kunci = `kol_call_zona_${b.tok.chain ?? "?"}_${b.tok.ca}`;
  const lama = kvGetJson<Array<Record<string, unknown>>>(kunci, []);
  lama.push({
    handle: b.handle, tweetId: b.tweetId, waktu: b.waktu, jenis: b.e.jenis,
    zonaLo: b.e.zonaLo, zonaHi: b.e.zonaHi, zona: b.e.zona, satuan: b.e.satuan,
    kutipan: b.teks.slice(0, 200), url: b.url, sumberTunggal: true,
  });
  kvSetJson(kunci, lama.slice(-10));
}

/** Baris tesis_ledger dari satu call: bukti = posting itu sendiri, kepercayaan SELALU `rendah` (satu sumber). */
export function catatTesisDariCall(db: Database.Database, b: BarisCall, now = Date.now()): number | null {
  if (!adaTabel(db, "tesis_ledger") || !b.tok.ca || !b.tok.chain) return null;
  const k: KandidatTesis = {
    chain: b.tok.chain, ca: b.tok.ca, tokenId: b.tok.tokenId, symbol: b.tok.symbol ?? (b.ticker || null),
    umurJam: b.tok.umurJam, harga: b.tok.harga, mcap: b.tok.mcap,
    bukti: [{ sumber: "x", aktor: b.handle, pada: b.waktu, kutipan: b.teks.slice(0, 200), mcap: b.tok.mcap, url: b.url }],
    nIndependen: 1, buktiTerbaru: b.waktu,
  };
  const zona = b.e.zonaLo != null ? ` Zona yang ia sebut: ${fmtUsd(b.e.zonaHi)}–${fmtUsd(b.e.zonaLo)} mcap.` : "";
  const tesis = `Call @${b.handle} (${b.e.jenis}) atas $${b.ticker || b.tok.symbol || "?"}.${zona} SUMBER TUNGGAL — belum ada konfirmasi independen.`;
  try {
    return simpanTesis(db, k, { tesis, jenis: "KOL-hype", nSumberModel: 1, kepercayaan: "rendah" },
      { pada: now, model: null, backfill: b.backfill, kartu: b.kartu, nIndependen: 1 });
  } catch (err) {
    logger.debug({ err: String(err) }, "kol-call: tulis tesis_ledger gagal");
    return null;
  }
}

// ---------------------------------------------------------------------------
// 5. KARTU
// ---------------------------------------------------------------------------
export const fmtUsd = (n: number | null | undefined): string => {
  if (n == null || !Number.isFinite(n)) return "?";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}jt`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}rb`;
  return `$${n.toFixed(2)}`;
};

const wib = (ms: number) => new Date(ms + 7 * JAM).toISOString().slice(5, 16).replace("T", " ") + " WIB";

/** Gerbang keamanan RINGKAS dari data yang sudah ada — tidak memanggil jaringan. */
export function gerbangRingkas(tok: TokenCall): string {
  if (!tok.row) return "gerbang: ❔ token belum ada di DB bot (skor rug/keamanan belum terukur)";
  try {
    const h = nilaiSkorRugToken(tok.row, {}, "cek", false, getDb());
    const batas = getConfig().gmgnTrade.gerbangV2.skorRugMaks;
    const vonis = h.skor > batas ? `❌ > ambang ${batas}` : "✅ ≤ ambang";
    return `gerbang: skor rug ${h.skor}/100 ${vonis}${h.keras ? " · ADA VEKTOR RUG KERAS" : ""} · status bot ${tok.row.status}${tok.row.reject_reason ? ` (${tok.row.reject_reason.slice(0, 60)})` : ""}`;
  } catch {
    return "gerbang: ❔ skor rug gagal dihitung";
  }
}

const escH = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LABEL_JENIS: Record<string, string> = { rencana: "RENCANA", "sudah-beli": "SUDAH BELI" };

/** Kartu CALL MASUK (rencana / sudah beli) atau PERINGATAN (3 Okt 2026: judul tidak lagi "CALL" untuk peringatan). */
export function formatKartuCall(b: BarisCall): string {
  const t = b.tok;
  const baris: string[] = [];
  const tokenTeks = `$${escH(b.ticker || t.symbol || "?")}${t.chain ? ` (${t.chain})` : ""}${t.mcap != null ? ` · MC ${fmtUsd(t.mcap)}` : ""}`;
  baris.push(b.e.jenis === "peringatan"
    ? `⚠️ <b>PERINGATAN @${escH(b.handle)}</b> · ${tokenTeks}`
    : `🟢 <b>CALL MASUK @${escH(b.handle)}</b> · ${LABEL_JENIS[b.e.jenis] ?? b.e.jenis.toUpperCase()} ${tokenTeks}`);
  baris.push(`"${escH(b.teks.slice(0, 280))}"`);
  baris.push(`waktu posting: ${wib(b.waktu)}${b.url ? ` · ${escH(b.url)}` : ""}`);
  if (t.ca) baris.push(`CA: <code>${t.ca}</code>`);
  if (b.e.zonaLo != null) {
    const tangga = b.e.zona.map((z) => fmtUsd(z)).join(" → ");
    baris.push(`zona yang ia sebut: ${tangga} (${b.e.satuan})`);
    if (t.mcap != null && b.e.zonaHi != null) {
      const jarak = ((t.mcap / b.e.zonaHi) - 1) * 100;
      baris.push(`mcap sekarang ${fmtUsd(t.mcap)} · ${jarak > 0 ? `${jarak.toFixed(0)}% DI ATAS` : `${Math.abs(jarak).toFixed(0)}% DI BAWAH`} batas atas zona`);
    }
  } else if (t.mcap != null) {
    baris.push(`mcap sekarang: ${fmtUsd(t.mcap)}`);
  }
  if (b.e.target != null) baris.push(`target yang ia sebut: ${fmtUsd(b.e.target)}`);
  baris.push(`umur ${t.umurJam != null ? `${(t.umurJam / 24).toFixed(1)} hr` : "?"} · likuiditas ${fmtUsd(t.liq)}${b.e.alasan ? ` · alasan di teks: ${escH(b.e.alasan)}` : ""}`);
  baris.push(escH(gerbangRingkas(t)));
  baris.push("⚠ SUMBER TUNGGAL (satu handle X), bukan rekomendasi dan bukan sinyal bot. Tidak ada posisi dibuka dari kartu ini.");
  return baris.join("\n");
}

function kartuJamIni(now: number): number[] {
  return kvGetJson<number[]>(KV_KARTU_JAM, []).filter((t) => now - t < JAM);
}
function kartuKeluarJamIni(now: number): number[] {
  return kvGetJson<number[]>(KV_KARTU_KELUAR_JAM, []).filter((t) => now - t < JAM);
}

export interface CallSebelumnya { id: number; handle: string; waktu: number; jenis: string; zona_lo: number | null; zona_hi: number | null; zona_json: string | null; mcap_saat: number | null; url: string | null }

/**
 * Call MASUK (rencana / sudah-beli) sebelum posting keluar ini. Utama: token yang sama (idx_kol_call_token), handle yang sama didahulukan.
 * Cadangan bila CA kosong / tak ketemu: handle + ticker 30 hari (idx_kol_call_handle). Maks 3 baris.
 */
export function callMasukSebelumnya(db: Database.Database, chain: string | null, ca: string | null, handle: string, ticker: string | null, waktu: number): CallSebelumnya[] {
  const kolom = "id, handle, waktu, jenis, zona_lo, zona_hi, zona_json, mcap_saat, url";
  try {
    let rows: CallSebelumnya[] = [];
    if (chain && ca) rows = db.prepare(`SELECT ${kolom} FROM kol_call WHERE chain = ? AND ca = ? AND waktu < ? AND jenis IN ('rencana','sudah-beli') ORDER BY waktu DESC LIMIT 10`).all(chain, ca, waktu) as CallSebelumnya[];
    if (!rows.length && ticker) rows = db.prepare(`SELECT ${kolom} FROM kol_call WHERE handle = ? AND ticker = ? AND waktu >= ? AND waktu < ? AND jenis IN ('rencana','sudah-beli') ORDER BY waktu DESC LIMIT 10`)
      .all(handle, ticker, waktu - 30 * 24 * JAM, waktu) as CallSebelumnya[];
    const h = handle.toLowerCase();
    return rows.sort((a, b) => Number(b.handle.toLowerCase() === h) - Number(a.handle.toLowerCase() === h) || b.waktu - a.waktu).slice(0, 3);
  } catch { return []; }
}

/** FUNGSI MURNI (3 Okt 2026, peninjau: "jual sebagian ≠ keluar"): porsi yang disebut posting TP/keluar — "50%" / "semua" / null (tidak
 *  disebut). Aturan boss "TP Jewawut = sinyal keluar" tetap; kartu hanya menulis porsinya supaya TP sebagian tidak terbaca keluar penuh. */
export function porsiTpDariTeks(teks: string): { teks: string; penuh: boolean | null } | null {
  const t = teks.replace(/\s+/g, " ");
  if (/\b(full(y)? (exit|out)|all out|sold all|sell all|exit all|closed? (all|full)|jual semua|keluar semua|cut semua|habis)\b/i.test(t)) return { teks: "semua", penuh: true };
  const m = t.match(/\b(?:tp|take ?profit|sold|sell|jual|took|cut|out)\b[^\d%\n]{0,20}(\d{1,3})\s*%/i) ?? t.match(/(\d{1,3})\s*%\s*(?:tp|take ?profit|sold|dijual|terjual|out)\b/i);
  if (m) { const n = Number(m[1]); if (n > 0 && n <= 100) return { teks: `${n}%`, penuh: n >= 100 }; }
  return null;
}

/** FUNGSI MURNI — kartu 🔴 TP/KELUAR: kutipan, call masuk sebelumnya (MC saat call → kini), level & rencana masuk ulang yang ia sebut. */
export function susunKartuKeluar(b: BarisCall, sebelumnya: CallSebelumnya[], arah?: HasilArah | null): string {
  const t = b.tok;
  const baris = [
    `🔴 <b>TP/KELUAR @${escH(b.handle)}</b> · $${escH(b.ticker || t.symbol || "?")}${t.chain ? ` (${t.chain})` : ""}${t.mcap != null ? ` · MC kini ${fmtUsd(t.mcap)}` : ""}`,
    `"${escH(b.teks.slice(0, 280))}"`,
    `waktu posting: ${wib(b.waktu)}${b.url ? ` · ${escH(b.url)}` : ""}`,
  ];
  // porsi yang disebut (jual sebagian ≠ habis) — kata "keluar"/"jual semua" sengaja tidak dipakai di baris ini (kartuLog membaca aksinya)
  const porsi = porsiTpDariTeks(b.teks);
  baris.push(porsi ? `📦 porsi yang ia sebut: ${porsi.teks}${porsi.penuh ? "" : " (sebagian — sisa masih dipegang)"}` : "📦 porsi tidak disebut (bisa sebagian)");
  const h = b.handle.toLowerCase();
  const milik = sebelumnya.filter((x) => x.handle.toLowerCase() === h), lain = sebelumnya.filter((x) => x.handle.toLowerCase() !== h);
  const u = milik[0];
  if (u) {
    let zona: number[] = [];
    try { const z = JSON.parse(u.zona_json ?? "[]") as unknown; if (Array.isArray(z)) zona = z.filter((v): v is number => typeof v === "number"); } catch { /* biarkan */ }
    const zonaTeks = zona.length ? zona.map((z) => fmtUsd(z)).join("→") : u.zona_hi != null ? `${fmtUsd(u.zona_hi)}${u.zona_lo != null && u.zona_lo !== u.zona_hi ? `→${fmtUsd(u.zona_lo)}` : ""}` : "";
    const rasio = u.mcap_saat && t.mcap ? t.mcap / u.mcap_saat : null;
    baris.push(`↩ call masuk sebelumnya: ${wib(u.waktu)} ${LABEL_JENIS[u.jenis] ?? u.jenis.toUpperCase()}${zonaTeks ? ` zona ${zonaTeks}` : ""}${u.mcap_saat ? ` · MC saat call ${fmtUsd(u.mcap_saat)}` : ""}${rasio !== null ? ` → kini ${rasio.toFixed(2).replace(".", ",")}×` : ""}${u.url ? ` · ${escH(u.url)}` : ""}`);
  } else baris.push(`↩ call masuk sebelumnya dari @${escH(b.handle)} tidak tercatat (sebelum pemantauan / tanpa CA)`);
  if (lain.length) baris.push(`   (juga di-call ${lain.slice(0, 2).map((x) => `@${escH(x.handle)} ${wib(x.waktu)}`).join(", ")})`);
  const lv = [b.e.target != null ? `🎯 level yang ia sebut: ${fmtUsd(b.e.target)}` : null,
    arah?.zonaMasukUlang.length ? `↪ rencana masuk ulang yang ia sebut: zona ${arah.zonaMasukUlang.map((z) => fmtUsd(z)).join(" → ")} (bukan sinyal sekarang)` : null].filter(Boolean);
  if (lv.length) baris.push(lv.join(" · "));
  if (t.ca) baris.push(`CA: <code>${t.ca}</code>`);
  baris.push(`Ini sinyal KELUAR dari @${escH(b.handle)}, BUKAN sinyal masuk. Tidak ada posisi dibuka.`);
  return baris.join("\n");
}

// ---------------------------------------------------------------------------
// 6. LABEL HASIL (dari data kita sendiri — inilah yang membuat rekam jejak bisa diuji)
// ---------------------------------------------------------------------------
export interface HasilLabel {
  zonaSentuhPada: number | null; zonaSentuhMcap: number | null; dasarUkur: number | null;
  /** puncak6j ditambah 18 Sep 2026 untuk pengukuran sumber luar (belajar/sumberBadi.ts); sifatnya sama. */
  puncak6j: number | null;
  puncak24j: number | null; puncak72j: number | null; puncak7h: number | null; dasar7h: number | null;
  /** true = angka di atas berasal dari `harga_backfill` (candle bursa), BUKAN snapshot pengamatan kita. */
  dariBackfill: boolean;
}

/**
 * Hitung hasil satu call dari token_snapshots. `null` = belum terukur; TIDAK PERNAH dikarang menjadi 0.
 *
 * CADANGAN BACKFILL (18 Sep 2026): bila kita sama sekali tidak memotret token itu, jalur harga boleh diambil
 * dari `harga_backfill` (OHLCV GeckoTerminal, migrasi 077). Backfill menyimpan HARGA, sedangkan kolom hasil
 * di sini berbicara MCAP, jadi harga dikalikan `rasioMcap` (= mcap ÷ harga pada titik acuan, yaitu pasokan
 * beredar). Tanpa rasio itu angkanya tidak bisa dibandingkan dengan zona mcap yang disebut KOL, jadi
 * backfill dilewati — lebih baik kosong daripada mcap karangan. Hasil yang memakai jalur ini SELALU
 * ditandai `dariBackfill` dan dicetak sebagai "dari backfill" di kolom `catatan`.
 */
export function hitungHasilCall(
  db: Database.Database,
  o: { tokenId: number; waktu: number; zonaHi: number | null; mcapSaat: number | null; chain?: string | null; ca?: string | null; rasioMcap?: number | null },
  now = Date.now(),
): HasilLabel {
  const kosong: HasilLabel = { zonaSentuhPada: null, zonaSentuhMcap: null, dasarUkur: null, puncak6j: null, puncak24j: null, puncak72j: null, puncak7h: null, dasar7h: null, dariBackfill: false };
  const sampaiMs = Math.min(now, o.waktu + 14 * 24 * JAM);
  let rows = db.prepare(
    "SELECT ts, mcap_usd m FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND mcap_usd IS NOT NULL ORDER BY ts",
  ).all(o.tokenId, o.waktu, sampaiMs) as Array<{ ts: number; m: number }>;
  let dariBackfill = false;
  if (!rows.length && o.chain && o.ca && o.rasioMcap && o.rasioMcap > 0 && adaTabel(db, "harga_backfill")) {
    const bf = db.prepare(
      "SELECT ts, harga h FROM harga_backfill WHERE chain = ? AND ca = ? AND ts >= ? AND ts <= ? AND harga > 0 ORDER BY ts",
    ).all(o.chain, o.ca, o.waktu, sampaiMs) as Array<{ ts: number; h: number }>;
    if (bf.length) { rows = bf.map((b) => ({ ts: b.ts, m: b.h * o.rasioMcap! })); dariBackfill = true; }
  }
  if (!rows.length) return kosong;
  kosong.dariBackfill = dariBackfill;

  let sentuhPada: number | null = null, sentuhMcap: number | null = null;
  if (o.zonaHi != null) {
    const r = rows.find((x) => x.m <= o.zonaHi!);
    if (r) { sentuhPada = r.ts; sentuhMcap = r.m; }
  }
  const t1 = sentuhPada ?? o.waktu;
  // DASAR pengukuran hanya sah bila kita benar-benar punya harga DI SEKITAR titik itu. Snapshot pertama yang
  // baru muncul berhari-hari kemudian bukan "harga saat call" — memakainya membuat rasio puncak palsu (call
  // Agustus PONS sempat terbaca 1,00× hanya karena satu-satunya snapshot ada 8 hari sesudahnya).
  const pertama = rows[0]!;
  const dasar = sentuhMcap ?? o.mcapSaat ?? (Math.abs(pertama.ts - t1) <= 12 * JAM ? pertama.m : null);
  const sesudah = rows.filter((r) => r.ts >= t1);
  if (!sesudah.length) return { ...kosong, zonaSentuhPada: sentuhPada, zonaSentuhMcap: sentuhMcap, dasarUkur: dasar };
  const puncak = (jam: number): number | null => {
    const sub = sesudah.filter((r) => r.ts <= t1 + jam * JAM);
    return sub.length ? Math.max(...sub.map((r) => r.m)) : null;
  };
  const sub7 = sesudah.filter((r) => r.ts <= t1 + 168 * JAM);
  return {
    zonaSentuhPada: sentuhPada, zonaSentuhMcap: sentuhMcap, dasarUkur: dasar,
    puncak6j: puncak(6), puncak24j: puncak(24), puncak72j: puncak(72), puncak7h: puncak(168),
    dasar7h: sub7.length ? Math.min(...sub7.map((r) => r.m)) : null,
    dariBackfill,
  };
}

/** Isi kolom hasil untuk baris yang sudah cukup tua. Ringan: maks `maks` baris per panggilan. */
export function labelKolCall(db: Database.Database = getDb(), now = Date.now(), maks = 20): number {
  if (!adaTabel(db, "kol_call")) return 0;
  const rows = db.prepare(
    `SELECT id, token_id, waktu, zona_hi, mcap_saat, harga_saat, chain, ca FROM kol_call
     WHERE token_id IS NOT NULL AND (dilabel_pada IS NULL OR dilabel_pada < ?) AND waktu <= ?
     ORDER BY waktu DESC LIMIT ?`,
  ).all(now - 6 * JAM, now - 24 * JAM, maks) as Array<{ id: number; token_id: number; waktu: number; zona_hi: number | null; mcap_saat: number | null; harga_saat: number | null; chain: string | null; ca: string | null }>;
  let n = 0;
  for (const r of rows) {
    const h = hitungHasilCall(db, {
      tokenId: r.token_id, waktu: r.waktu, zonaHi: r.zona_hi, mcapSaat: r.mcap_saat,
      chain: r.chain, ca: r.ca, rasioMcap: rasioMcapCall(db, r),
    }, now);
    db.prepare(
      `UPDATE kol_call SET zona_sentuh_pada = ?, zona_sentuh_mcap = ?, dasar_ukur = ?, puncak_24j = ?, puncak_72j = ?,
        puncak_7h = ?, dasar_7h = ?, dilabel_pada = ?, catatan = ? WHERE id = ?`,
    ).run(h.zonaSentuhPada, h.zonaSentuhMcap, h.dasarUkur, h.puncak24j, h.puncak72j, h.puncak7h, h.dasar7h, now,
      h.dariBackfill ? "dari backfill (gecko:hour)" : null, r.id);
    n++;
  }
  return n;
}

/**
 * Pasokan beredar (mcap ÷ harga) untuk mengubah harga backfill menjadi mcap. Urutan: angka SAAT CALL (paling
 * sahih, karena itulah pasokan waktu itu), baru baris `tokens` hari ini. Memecoin biasanya bersuplai tetap,
 * tetapi kalau keduanya kosong kita berhenti — jangan mengarang mcap.
 */
function rasioMcapCall(db: Database.Database, r: { token_id: number; mcap_saat: number | null; harga_saat: number | null }): number | null {
  if (r.mcap_saat && r.harga_saat && r.harga_saat > 0) return r.mcap_saat / r.harga_saat;
  const t = db.prepare("SELECT mcap_usd m, price_usd h FROM tokens WHERE id = ?").get(r.token_id) as { m: number | null; h: number | null } | undefined;
  return t?.m && t.h && t.h > 0 ? t.m / t.h : null;
}

// ---------------------------------------------------------------------------
// 7. TICK
// ---------------------------------------------------------------------------
let sedangJalan = false;

/**
 * Satu putaran: baca timeline tiap handle, simpan posting ke `x_sebut`, ekstrak call ke `kol_call`,
 * kirim kartu untuk call baru yang memuat token + kata rencana. Backfill/arsip TIDAK PERNAH memicu kartu.
 */
export async function kolCallTick(): Promise<void> {
  const c = getConfig().kolCall;
  if (!c.aktif) return;
  if (sedangJalan) { logger.debug("kol-call: tick sebelumnya masih jalan"); return; }
  sedangJalan = true;
  const db = getDb();
  const now = Date.now();
  try {
    if (!adaTabel(db, "kol_call")) { logger.warn("kol-call: tabel kol_call belum ada (migrasi 075 belum jalan)"); return; }
    const handles = c.handle.map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter((h) => /^[a-z0-9_]{1,20}$/.test(h));
    if (!handles.length) return;
    const batasUmur = now - c.umurMaksJam * JAM;
    let nBaris = 0, nKartu = 0, nPos = 0, nBaruPetak = 0, nAmbigu = 0, nTakPetak = 0;
    // Pantauan sebutan: segarkan dulu (kv runner_<id> harus < 30 menit agar refreshPanasTick memotret)
    const pantau = segarkanPantauSebutan(db, now);
    const agen = ambilPostingAgen(db);   // posting dari agen X (browser) — dikonsumsi (dihapus dari kv) di sini

    for (let i = 0; i < handles.length; i++) {
      const handle = handles[i]!;
      const mentah = [...(c.nitter ? await ambilPostingHandle(handle) : []), ...(agen.get(handle) ?? [])];
      const posting = [...new Map(mentah.map((p) => [p.tweetId, p])).values()].filter((p) => p.waktu >= batasUmur && p.tweetId !== "0" && p.handle === handle);
      nPos += posting.length;
      if (posting.length) simpanSebut(posting);
      for (const p of posting.sort((a, b) => a.waktu - b.waktu)) {
        const e = ekstrakCall(p.teks);
        const daftarTicker: Array<string | null> = e.ticker.length ? e.ticker : e.ca.length ? [null] : [];
        if (!daftarTicker.length) continue;
        for (const tick of daftarTicker.slice(0, 3)) {
          const sudah = db.prepare("SELECT 1 FROM kol_call WHERE handle = ? AND tweet_id = ? AND ticker = ?").get(handle, p.tweetId, tick ?? "");
          if (sudah) continue;
          const eT = tick ? ekstrakCallTicker(p.teks, tick) : e;   // zona milik ticker ini saja
          // ARAH (3 Okt 2026): TP/jual/exit = KELUAR, bukan sinyal masuk. Yang disimpan = ekstraksi terkoreksi arah.
          const arah = arahCall(p.teks, eT, tick);
          const eSimpan = koreksiArah(eT, arah);
          // Resolusi LUAS: token yang belum pernah masuk semesta kita ikut dicari (DexScreener → Gecko),
          // ditulis ke `tokens`, dan dipantau 7 hari — inilah penutup 59 posting yang hilang 17 Sep.
          const { tok, sebutan } = await resolusiTokenLuas(tick, eT.ca[0] ?? null, eT.chain ?? p.chain,
            { handle, tweetId: p.tweetId, waktu: p.waktu }, now,
            { chainPasti: eT.chainPasti, zonaHi: eSimpan.zonaHi ?? eT.zonaHi, db });
          if (sebutan?.ambigu) nAmbigu++;
          else if (sebutan && !sebutan.utama) nTakPetak++;
          else if (sebutan?.utama && tok.tokenId) nBaruPetak++;
          // kartu: MASUK (kuota lama, bukan 'sebut') · KELUAR (kuota sendiri) · peringatan (kartu INFO, kuota lama). 'sebut' tanpa kartu.
          const adaToken = !!(tok.ca || tok.tokenId);
          const jenisKartu: "masuk" | "keluar" | "peringatan" | null = !adaToken ? null
            : arah.arah === "KELUAR" ? (kartuKeluarJamIni(now).length < c.maksKartuKeluarPerJam ? "keluar" : null)
            : arah.arah === "MASUK" ? (eSimpan.jenis !== "sebut" && kartuJamIni(now).length < c.maksKartuPerJam ? "masuk" : null)
            : eSimpan.jenis === "peringatan" && kartuJamIni(now).length < c.maksKartuPerJam ? "peringatan" : null;
          const b: BarisCall = {
            handle, tweetId: p.tweetId, waktu: p.waktu, teks: p.teks, url: p.url,
            ticker: tick ?? "", tickerSemua: eT.ticker, e: eSimpan, tok, backfill: false, kartu: !!jenisKartu, tesisId: null,
          };
          // tesis & zona TS hanya untuk call MASUK — posting TP/KELUAR/INFO bukan rencana beli
          if (arah.arah === "MASUK") b.tesisId = catatTesisDariCall(db, b, now);
          const id = simpanCall(db, b, now);
          if (!id) continue;
          nBaris++;
          if (arah.arah === "MASUK") catatZonaUntukTs(b);
          if (jenisKartu) {
            const teks = jenisKartu === "keluar" ? susunKartuKeluar(b, callMasukSebelumnya(db, tok.chain ?? eT.chain, tok.ca, handle, tick, p.waktu), arah) : formatKartuCall(b);
            notifyPipa(c.topik, teks);
            if (tok.chain === "arc") notifyArc(teks);
            if (jenisKartu === "keluar") { const d = kartuKeluarJamIni(now); d.push(now); kvSetJson(KV_KARTU_KELUAR_JAM, d); }
            else { const daftar = kartuJamIni(now); daftar.push(now); kvSetJson(KV_KARTU_JAM, daftar); }
            nKartu++;
          }
          await tidur(1_000);  // DexScreener & instance: ≤ 1 permintaan/detik
        }
      }
      if (c.nitter && i < handles.length - 1) await tidur(c.jedaDetik * 1000);
    }

    const nLabel = labelKolCall(db, now);
    if (c.simpanHari > 0) {
      try { db.prepare("DELETE FROM kol_call WHERE waktu < ? AND kartu = 0").run(now - c.simpanHari * 86_400_000); } catch { /* biarkan */ }
    }
    logger.info({
      handle: handles.length, posting: nPos, baru: nBaris, kartu: nKartu, label: nLabel,
      sebutanBaru: nBaruPetak, ambigu: nAmbigu, takTerpetakan: nTakPetak, pantau: pantau.aktif, pantauKeluar: pantau.keluar,
    }, "kol-call: tick selesai");
  } catch (err) {
    logger.warn({ err: String(err) }, "kol-call: tick gagal");
  } finally {
    sedangJalan = false;
  }
}

/** Ringkasan rekam jejak untuk laporan/Telegram: berapa call, berapa yang ≥2×, berapa yang −90 %. */
export function ringkasRekamJejak(handle = "lordjewawut", db: Database.Database = getDb()): string {
  if (!adaTabel(db, "kol_call")) return "kol_call belum ada.";
  const rows = db.prepare(
    "SELECT jenis, zona_hi, zona_sentuh_pada, dasar_ukur, puncak_24j, puncak_7h, dasar_7h FROM kol_call WHERE handle = ? ORDER BY waktu",
  ).all(handle) as Array<{ jenis: string; zona_hi: number | null; zona_sentuh_pada: number | null; dasar_ukur: number | null; puncak_24j: number | null; puncak_7h: number | null; dasar_7h: number | null }>;
  if (!rows.length) return `Belum ada call tercatat untuk @${handle}.`;
  // 3 Okt 2026: posting TP/KELUAR bukan call — hasil dihitung atas call MASUK saja; jumlah keduanya ditulis terpisah
  const masuk = rows.filter((r) => r.jenis === "rencana" || r.jenis === "sudah-beli");
  const keluar = rows.filter((r) => r.jenis === "tp" || r.jenis === "exit");
  const terukur = masuk.filter((r) => r.dasar_ukur != null && r.puncak_7h != null);
  const x2 = terukur.filter((r) => r.puncak_7h! / r.dasar_ukur! >= 2).length;
  const turun90 = terukur.filter((r) => r.dasar_7h != null && r.dasar_7h / r.dasar_ukur! <= 0.1).length;
  const zonaDisebut = masuk.filter((r) => r.zona_hi != null);
  const tidakSentuh = zonaDisebut.filter((r) => r.zona_sentuh_pada == null).length;
  const rasio = terukur.map((r) => r.puncak_7h! / r.dasar_ukur!).sort((a, b) => a - b);
  const median = rasio.length ? rasio[Math.floor(rasio.length / 2)]! : null;
  return [
    `📜 Rekam jejak @${handle}: ${rows.length} posting bertoken — call MASUK ${masuk.length} (${terukur.length} terukur penuh) · posting TP/KELUAR ${keluar.length} · lain ${rows.length - masuk.length - keluar.length}.`,
    `≥2× dari dasar dalam 7 hr: ${x2}/${terukur.length} · −90 % dalam 7 hr: ${turun90}/${terukur.length}`,
    `median puncak 7 hr: ${median ? `${median.toFixed(2)}×` : "?"} · zona disebut: ${zonaDisebut.length}, tak tersentuh: ${tidakSentuh}`,
    "Angka ini hanya dari data kita sendiri; call di luar cakupan snapshot tidak dihitung (lihat docs/riset/rekam-jejak-jewawut.md).",
  ].join("\n");
}
