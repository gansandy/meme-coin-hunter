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
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getTokenByAddress, type TokenRow } from "../db/repos.js";
import { searchPairs } from "../collectors/dexscreener.js";
import { notifyArc, notifySinyal } from "../events.js";
import { getText } from "../util/http.js";
import { logger } from "../util/logger.js";
import { simpanSebut, uraiRssNitter, type SebutX } from "./xSebut.js";
import { simpanTesis, type KandidatTesis } from "./tesisLedger.js";
import { nilaiSkorRugToken } from "./skorRugToken.js";

const KV_ISTIRAHAT = "kol_call_instance_istirahat";  // {host: tsBolehLagi}
const KV_KARTU_JAM = "kol_call_kartu_jam";           // number[] ms kartu terakhir
const KV_CA_CACHE = "kol_call_ca_";                  // + TICKER → {chain, ca, pada}

const JAM = 3_600_000;

export type JenisCall = "rencana" | "sudah-beli" | "tp" | "exit" | "peringatan" | "sebut";

export interface CallEkstrak {
  jenis: JenisCall;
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
  const kandidat = db.prepare(
    `SELECT * FROM tokens WHERE UPPER(symbol) = ? ${saringChain ? "AND chain = ?" : ""}
     ORDER BY COALESCE(liquidity_usd, 0) DESC LIMIT 12`,
  ).all(...(saringChain ? [ticker.toUpperCase(), saringChain] : [ticker.toUpperCase()])) as TokenRow[];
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

export function formatKartuCall(b: BarisCall): string {
  const t = b.tok;
  const baris: string[] = [];
  baris.push(`📣 JEWAWUT — @${b.handle} · ${b.e.jenis.toUpperCase()} $${b.ticker || t.symbol || "?"}${t.chain ? ` (${t.chain})` : ""}`);
  baris.push(`"${b.teks.slice(0, 200)}"`);
  baris.push(`waktu posting: ${wib(b.waktu)}${b.url ? ` · ${b.url}` : ""}`);
  if (t.ca) baris.push(`CA: ${t.ca}`);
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
  baris.push(`umur ${t.umurJam != null ? `${(t.umurJam / 24).toFixed(1)} hr` : "?"} · likuiditas ${fmtUsd(t.liq)}${b.e.alasan ? ` · alasan di teks: ${b.e.alasan}` : ""}`);
  baris.push(gerbangRingkas(t));
  baris.push("⚠ SUMBER TUNGGAL (satu handle X), bukan rekomendasi dan bukan sinyal bot. Tidak ada posisi dibuka dari kartu ini.");
  return baris.join("\n");
}

function kartuJamIni(now: number): number[] {
  return kvGetJson<number[]>(KV_KARTU_JAM, []).filter((t) => now - t < JAM);
}

// ---------------------------------------------------------------------------
// 6. LABEL HASIL (dari data kita sendiri — inilah yang membuat rekam jejak bisa diuji)
// ---------------------------------------------------------------------------
export interface HasilLabel {
  zonaSentuhPada: number | null; zonaSentuhMcap: number | null; dasarUkur: number | null;
  puncak24j: number | null; puncak72j: number | null; puncak7h: number | null; dasar7h: number | null;
}

/** Hitung hasil satu call dari token_snapshots. `null` = belum terukur; TIDAK PERNAH dikarang menjadi 0. */
export function hitungHasilCall(
  db: Database.Database,
  o: { tokenId: number; waktu: number; zonaHi: number | null; mcapSaat: number | null },
  now = Date.now(),
): HasilLabel {
  const rows = db.prepare(
    "SELECT ts, mcap_usd m FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND mcap_usd IS NOT NULL ORDER BY ts",
  ).all(o.tokenId, o.waktu, Math.min(now, o.waktu + 14 * 24 * JAM)) as Array<{ ts: number; m: number }>;
  const kosong: HasilLabel = { zonaSentuhPada: null, zonaSentuhMcap: null, dasarUkur: null, puncak24j: null, puncak72j: null, puncak7h: null, dasar7h: null };
  if (!rows.length) return kosong;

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
    puncak24j: puncak(24), puncak72j: puncak(72), puncak7h: puncak(168),
    dasar7h: sub7.length ? Math.min(...sub7.map((r) => r.m)) : null,
  };
}

/** Isi kolom hasil untuk baris yang sudah cukup tua. Ringan: maks `maks` baris per panggilan. */
export function labelKolCall(db: Database.Database = getDb(), now = Date.now(), maks = 20): number {
  if (!adaTabel(db, "kol_call")) return 0;
  const rows = db.prepare(
    `SELECT id, token_id, waktu, zona_hi, mcap_saat FROM kol_call
     WHERE token_id IS NOT NULL AND (dilabel_pada IS NULL OR dilabel_pada < ?) AND waktu <= ?
     ORDER BY waktu DESC LIMIT ?`,
  ).all(now - 6 * JAM, now - 24 * JAM, maks) as Array<{ id: number; token_id: number; waktu: number; zona_hi: number | null; mcap_saat: number | null }>;
  let n = 0;
  for (const r of rows) {
    const h = hitungHasilCall(db, { tokenId: r.token_id, waktu: r.waktu, zonaHi: r.zona_hi, mcapSaat: r.mcap_saat }, now);
    db.prepare(
      `UPDATE kol_call SET zona_sentuh_pada = ?, zona_sentuh_mcap = ?, dasar_ukur = ?, puncak_24j = ?, puncak_72j = ?,
        puncak_7h = ?, dasar_7h = ?, dilabel_pada = ? WHERE id = ?`,
    ).run(h.zonaSentuhPada, h.zonaSentuhMcap, h.dasarUkur, h.puncak24j, h.puncak72j, h.puncak7h, h.dasar7h, now, r.id);
    n++;
  }
  return n;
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
    let nBaris = 0, nKartu = 0, nPos = 0;

    for (let i = 0; i < handles.length; i++) {
      const handle = handles[i]!;
      const posting = (await ambilPostingHandle(handle)).filter((p) => p.waktu >= batasUmur && p.tweetId !== "0" && p.handle === handle);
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
          const tok = await resolusiToken(tick, eT.ca[0] ?? null, eT.chain ?? p.chain, now,
            { chainPasti: eT.chainPasti, zonaHi: eT.zonaHi });
          const layakKartu = (eT.jenis !== "sebut") && !!(tok.ca || tok.tokenId) && kartuJamIni(now).length < c.maksKartuPerJam;
          const b: BarisCall = {
            handle, tweetId: p.tweetId, waktu: p.waktu, teks: p.teks, url: p.url,
            ticker: tick ?? "", tickerSemua: eT.ticker, e: eT, tok, backfill: false, kartu: layakKartu, tesisId: null,
          };
          b.tesisId = catatTesisDariCall(db, b, now);
          const id = simpanCall(db, b, now);
          if (!id) continue;
          nBaris++;
          catatZonaUntukTs(b);
          if (layakKartu) {
            const teks = formatKartuCall(b);
            notifySinyal(teks);
            if (tok.chain === "arc") notifyArc(teks);
            const daftar = kartuJamIni(now); daftar.push(now); kvSetJson(KV_KARTU_JAM, daftar);
            nKartu++;
          }
          await tidur(1_000);  // DexScreener & instance: ≤ 1 permintaan/detik
        }
      }
      if (i < handles.length - 1) await tidur(c.jedaDetik * 1000);
    }

    const nLabel = labelKolCall(db, now);
    if (c.simpanHari > 0) {
      try { db.prepare("DELETE FROM kol_call WHERE waktu < ? AND kartu = 0").run(now - c.simpanHari * 86_400_000); } catch { /* biarkan */ }
    }
    logger.info({ handle: handles.length, posting: nPos, baru: nBaris, kartu: nKartu, label: nLabel }, "kol-call: tick selesai");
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
  const terukur = rows.filter((r) => r.dasar_ukur != null && r.puncak_7h != null);
  const x2 = terukur.filter((r) => r.puncak_7h! / r.dasar_ukur! >= 2).length;
  const turun90 = terukur.filter((r) => r.dasar_7h != null && r.dasar_7h / r.dasar_ukur! <= 0.1).length;
  const zonaDisebut = rows.filter((r) => r.zona_hi != null);
  const tidakSentuh = zonaDisebut.filter((r) => r.zona_sentuh_pada == null).length;
  const rasio = terukur.map((r) => r.puncak_7h! / r.dasar_ukur!).sort((a, b) => a - b);
  const median = rasio.length ? rasio[Math.floor(rasio.length / 2)]! : null;
  return [
    `📜 Rekam jejak @${handle}: ${rows.length} call tercatat (${terukur.length} terukur penuh).`,
    `≥2× dari dasar dalam 7 hr: ${x2}/${terukur.length} · −90 % dalam 7 hr: ${turun90}/${terukur.length}`,
    `median puncak 7 hr: ${median ? `${median.toFixed(2)}×` : "?"} · zona disebut: ${zonaDisebut.length}, tak tersentuh: ${tidakSentuh}`,
    "Angka ini hanya dari data kita sendiri; call di luar cakupan snapshot tidak dihitung (lihat docs/riset/rekam-jejak-jewawut.md).",
  ].join("\n");
}
