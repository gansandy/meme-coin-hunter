// ============================================================================
// BADI PLAN (BP) — PEMBACA CALL & RENCANA GRUP MEMEBADI (18 Sep 2026). Modul MURNI: tanpa DB, tanpa jaringan.
//
// PERINTAH PEMILIK (18 Sep 2026 ±17:50 WIB): "kamu bisa jalankan signal dari group meme badi live? ikuti
// saran dia gunakan saldo yang ada per posisi 20 dolar test. ikuti tp dan SL yang dikasi dan ambil di yang
// scenario B yang agak dalam" + "solana sudah kuisi saldo".
// KOREKSI LINGKUP (18 Sep malam): satuan sinyal BP adalah CALL PEMILIK GRUP di topik "CA grade A" beserta
// kalimat instruksinya — BUKAN kartu bot berjudul "TRADING PLAN", dan BUKAN alert BADI ALPHA. Alert yang
// tidak pernah naik ke grade A bukan sinyal BP (dari 399 pesan BADI ALPHA hanya sebagian kecil naik).
//
// SIKAP MODUL INI. Kita TIDAK menambah saringan strategi sendiri di atas keputusan mereka — itu membuat
// sinyal mereka tidak pernah tereksekusi dan uji pemilik tidak menjawab apa pun. Yang ditambahkan hanya
// pengaman bencana (honeypot/pajak/likuiditas/price-impact/rem), dan itu ada di eksekutor live yang sudah
// ada + `mesinBp.ts`, bukan di sini.
//
// ── BENTUK NYATA SATU CALL (dari 197 pesan "CA grade A", 121 di antaranya dari pemilik grup) ──────────
//   [CA grade A/3253, 17 Sep 19:46]  pemilik  : "AxUwe3ex83MCKvsvhXwW2adw5L4dENwHyy5t5MX7crUV"   ← CALL (CA telanjang)
//   [/3254, +0 mnt]                  bot kartu: "🔍 Ledger Cat ($LCAT) … MC: $34.08K … ATH: $159.18K"
//   [/3256, +1 mnt]                  pemilik  : "Entry Area 28k-30k"                              ← ZONA
//   [/3296, +37 mnt]                 pemilik  : "Ikut rencana B masuk di 38k"                     ← PEMBARUAN
// Bentuk instruksi lain yang benar-benar dipakai: "Pantau ini" · "Cari dip" + "50 / 80% dari ath" ·
// "Gas,,, high risk" · "Tipis2 aja... Gas" · "ZEREBLAST kalau dia bisa reclaim 260k dan bertahan di atas
// itu, baru layak untuk entri. Kalau gak bisa, SKIP" · "area entri SATS 80k-90k, di bawah itu jangan entri".
// `/pnl <CA>` BUKAN call — itu pertanyaan hasil ke bot kartu.
//
// ── TEMUAN: HURUF SKENARIO MEREKA TIDAK KONSISTEN ─────────────────────────────────────────────────────
// Pemilik menulis "scenario B yang agak dalam" sambil melihat gambar DOG TRADING PLAN yang di situ memang
// B = "DEEP DISCOUNT" ($105–115k) dan A = "BASE RECLAIM" ($140–150k). Di tujuh rencana teks yang ADA di
// riwayat grup, hurufnya terbalik-balik:
//   • $LCAT [TOKEN HOT DI X/3250]  "SKENARIO A — BELI DI SUPPORT" $28–30K (DALAM) · "SKENARIO B — BREAKOUT" $37,2K (DANGKAL)
//   • ZEREBLAST & UNIPCS [/2755]   "A. Pullback ke support" (DALAM)      · "B. Reclaim resistance" (DANGKAL)
//   • $ROOM [/3349]                "1️⃣ UTAMA — tunggu pullback" (DALAM)  · "2️⃣ BREAKOUT" (DANGKAL)
//   • pill  [/2255]                "Setup reclaim" (DANGKAL)             · "Setup flush" (DALAM)
// Memilih berdasarkan HURUF akan salah lebih sering daripada benar; yang dimaksud pemilik jelas ZONA YANG
// LEBIH DALAM. Karena itu pemilihan memakai ANGKA:
//   BP  = zona dengan batas bawah TERENDAH  (`dalam`)   → boleh live
//   BPa = zona dengan batas bawah TERTINGGI (`dangkal`) → PAPER saja, pembanding
// Label aslinya tetap disimpan apa adanya (`kode`/`nama`) supaya keputusan bisa diaudit ulang.
//
// ── CATATAN PENYAMARAN PENGIRIM (penting, gampang salah) ──────────────────────────────────────────────
// `samarkanPengirim()` di sumberBadi.ts hanya membiarkan handle yang DIAWALI tokenscan|badidog|badidoyo|
// memebadi. Handle pemilik grup adalah `mrbadidoyo` → TIDAK cocok → ia tersimpan sebagai `anggota#ba34f5`
// (949 pesan, penulis semua RINGKASAN HARIAN & 121 pesan CA grade A). Bot kartu TokenScan tersimpan sebagai
// `anggota#d404af`. Identitas hash itu KONSISTEN antara backfill dan pembaca live (hash dari senderId),
// jadi config `badiPlan.pemilikGrup` memuat keduanya: hash DAN handle aslinya. sumberBadi.ts sengaja TIDAK
// diubah — mengubah aturan penyamaran sekarang akan memutus identitas 949 baris yang sudah tersimpan.
//
// Level di rencana mereka = MARKET CAP, tersurat: "Semua level = MARKET CAP, bukan harga" [/2755]. Satu
// rencana ($XP [/3505]) memakai HARGA mentah. Keduanya didukung (`basis`). Angka Indonesia & Inggris
// bercampur: "$24,5K" = 24.500 dan "$1.53M" = 1.530.000.
//
// Diuji: `src2/alat/uji-badi-plan.ts` (fixture = potongan pendek pesan nyata; nama anggota disamarkan).
// ============================================================================
import { ekstrakCa } from "../util/ca.js";

// BP-parser-2 (19 Sep 2026): + format TIGA ZONA bot MEMEBADI (Aggressive/Standard/Conservative, Hard/Soft SL, "Sell 30%" per TP,
// "Runner 15% - trail SL ke breakeven after TP2"). Format lama terbaca persis seperti BP-parser-1.
export const VERSI_PARSER_BP = "BP-parser-2";

/** Kebiasaan exit grup, tersurat sejak INFO PENTING 3 Sep (docs/riset/memebadi-cara-kerja.md §5). */
export const BAWAAN_GRUP = { tpKaliPct: 100, tpPorsi: 0.75, moonbagPorsi: 0.25, slPct: 50 } as const;

// ---------------------------------------------------------------------------
// 0. ANGKA & NORMALISASI
// ---------------------------------------------------------------------------

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const SUF = String.raw`(?:k|rb|ribu|m|jt|juta|b|bn|miliar|milyar)`;

const SKALA: Record<string, number> = {
  k: 1e3, rb: 1e3, ribu: 1e3, m: 1e6, jt: 1e6, juta: 1e6, b: 1e9, bn: 1e9, miliar: 1e9, milyar: 1e9,
};

/**
 * "$24,5K" → 24500 · "1.53M" → 1_530_000 · "959.619M" → 959_619_000 · "0.00130" → 0,0013 · "1.234.567" → 1234567.
 *
 * Grup ini mencampur gaya Indonesia dan Inggris dalam satu pesan, jadi pemisah desimal TIDAK bisa ditebak
 * dari karakternya ("," maupun "." dua-duanya dipakai sebagai desimal). Aturan yang dipakai di sini:
 *   • ≥ 2 pemisah          → semuanya pemisah RIBUAN ("1.234.567").
 *   • tepat 1 pemisah + ADA satuan skala (K/M/jt…) → DESIMAL. Ini yang membuat "959.619M" terbaca
 *     959,619 juta dan bukan 959.619 juta — satuan skala dan pemisah ribuan tidak pernah dipakai bersama.
 *   • tepat 1 pemisah, tanpa satuan, tepat 3 angka di belakangnya → pemisah RIBUAN ("1,530").
 *   • selebihnya           → DESIMAL ("0.00130" → 0,0013).
 * `bacaAngkaSkala()` di kolCall.ts sengaja TIDAK dipakai: aturannya ("desimal hanya bila 1–2 angka di
 * belakang koma") membaca "959.619M" sebagai 959.619 juta dan "0.00151" sebagai 151.
 */
export function bacaLevel(angka: string, satuan?: string | null): number | null {
  const s = angka.trim();
  const pemisah = (s.match(/[.,]/g) ?? []).length;
  const suf = (satuan ?? "").trim().toLowerCase();
  const skala = SKALA[suf] ?? 1;
  let teks: string;
  if (pemisah === 0) teks = s;
  else if (pemisah >= 2) teks = s.replace(/[.,]/g, "");
  else {
    const belakang = s.split(/[.,]/)[1] ?? "";
    const ribuan = skala === 1 && belakang.length === 3;
    teks = ribuan ? s.replace(/[.,]/g, "") : s.replace(/,/, ".");
  }
  const n = Number(teks);
  return Number.isFinite(n) ? n * skala : null;
}

/** Samakan semua tanda hubung panjang jadi "-", butir jadi spasi, NBSP jadi spasi. Angka tidak diubah. */
export function normalTeks(t: string): string {
  return t.replace(/[‐-―−]/g, "-").replace(/[   ]/g, " ").replace(/[•·]/g, " ").replace(/\r/g, "");
}

/** Satuan yang membuat sebuah angka JELAS bukan level (candle, durasi, persen, kelipatan, R:R). */
const RE_BUKAN_LEVEL = new RegExp(String.raw`^\s*(?:m|min|menit|h|j|jam|d|hari|%|x|r\b|bar|candle)`, "i");

/**
 * Level pertama dalam sepotong teks. Angka ber-"$" SELALU menang atas angka telanjang — itulah yang
 * membuat "Stop: close 15m di bawah MC $24,5K" terbaca 24.500 dan bukan 15 (candle 15 menit). Tanpa "$"
 * sama sekali (mis. "SL-0.00130", "masuk di 38k") angka telanjang dipakai asal satuannya bukan candle/durasi.
 */
export function levelPertama(potongan: string): number | null {
  const d = potongan.match(new RegExp(String.raw`\$\s*(${NUM})\s*(${SUF})?`, "i"));
  if (d) return bacaLevel(d[1]!, d[2]);
  for (const m of potongan.matchAll(new RegExp(String.raw`(${NUM})\s*(${SUF})?`, "gi"))) {
    if (!m[2] && RE_BUKAN_LEVEL.test(potongan.slice(m.index + m[0].length))) continue;
    const n = bacaLevel(m[1]!, m[2]);
    if (n !== null && n > 0) return n;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. ZONA ENTRI
// ---------------------------------------------------------------------------

// "Entri: MC $28-30K" · "Area entri kondisional $198K-$205K" · "Area entry setelah konfirmasi: MC $172-176K"
// · "entry $280-320K" · "Entry Area 28k-30k" · "area entri SATS adalah 80k-90k" · "long entry 0.00151-0.00153"
const KATA_ENTRI = String.raw`(?:area\s+entr[iy]|entr[iy]\s*area|entr[iy]|masuk\s+di|beli|buy)`;
const RE_ZONA = new RegExp(
  KATA_ENTRI + String.raw`\b[^\n$\d]{0,40}\$?\s*(${NUM})\s*(${SUF})?\s*-\s*\$?\s*(${NUM})\s*(${SUF})?`,
  "i",
);
// Entri satu level, bukan rentang: "Entri: candle 15m CLOSE di atas MC $37,2K" (LCAT skenario B),
// "masuk di 38k". Dicatat sebagai zona `tunggal` supaya tetap bisa jadi pembanding BPa — TIDAK dilebarkan
// menjadi rentang karangan kita sendiri.
// Sengaja TANPA "beli"/"buy": kalimat ukuran posisi LCAT ("Maks ±$150-300 - beli $300 saja ≈ slippage")
// terbaca sebagai level entri $300 kalau kata itu ikut. Wajib satu baris, dan angkanya wajib ber-"$".
const RE_ZONA_TUNGGAL = new RegExp(
  String.raw`(?:area\s+entr[iy]|entr[iy]\s*area|entr[iy]|masuk\s+di)\b[^\n$]{0,60}?\$\s*(${NUM})\s*(${SUF})?`,
  "i",
);

export interface Zona { bawah: number; atas: number; tunggal: boolean }

/**
 * Rentang zona entri. Satuan yang hilang di angka pertama DIWARISI dari angka kedua: "$28-30K" berarti
 * 28.000–30.000, bukan 28–30.000. Selalu terurut (bawah ≤ atas).
 */
export function bacaZona(potongan: string): Zona | null {
  const m = potongan.match(RE_ZONA);
  if (m) {
    const a = bacaLevel(m[1]!, m[2] ?? m[4]);
    const b = bacaLevel(m[3]!, m[4] ?? m[2]);
    if (a !== null && b !== null && a > 0 && b > 0) return { bawah: Math.min(a, b), atas: Math.max(a, b), tunggal: false };
  }
  const t = potongan.match(RE_ZONA_TUNGGAL);
  if (t) {
    const v = bacaLevel(t[1]!, t[2]);
    if (v !== null && v > 0) return { bawah: v, atas: v, tunggal: true };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 2. SL & TP
// ---------------------------------------------------------------------------

const RE_SL_KATA = /\b(?:sl|stop|stoploss|stop\s*loss|invalidasi|invalid)\b/i;
const RE_JENIS_SUPPORT = /\b(support|suport|pullback|dip|deep\s*discount|discount|flush|pantulan|bounce|akumulasi)\b/i;
const RE_JENIS_BREAKOUT = /\b(breakout|break\s*out|reclaim|tembus|resistance|momentum|base\s*reclaim)\b/i;
// "candle 15m close tetap di atas $27K" · "candle 15m close >$378K" · "5m candle tutup di atas MC $178K"
// Arah "DI ATAS" wajib: tanpa itu, "Trigger mati: 5m close <$450K" (pill) dan "SL: 5m close < $640K" (XP)
// ikut terbaca sebagai syarat konfirmasi masuk, padahal keduanya syarat KELUAR.
const RE_KONFIRMASI_CLOSE = new RegExp(
  String.raw`(?:candle\s*)?\d{1,2}\s*m\s*(?:candle\s*)?(?:close|tutup)[^\n$<]{0,40}?(?:>|di\s*atas)[^\n$<]{0,12}\$\s*(${NUM})\s*(${SUF})?`,
  "i",
);
const RE_SL_CLOSE = /(?:stop|sl|invalidasi)[^\n]{0,40}?(?:close|tutup)\s*\d{0,2}\s*m?\s*(?:balik\s*)?di\s*bawah|(?:close|tutup)\s*\d{1,2}\s*m[^\n]{0,20}di\s*bawah/i;
// Timeframe stop berbasis close, DUA urutan kata yang keduanya nyata dipakai grup:
//   Indonesia: "close 15m di bawah MC $24,5K" — timeframe SESUDAH kata close.
//   Inggris (caption DOG, PM-02): "SL: 1h close < $115K" / "5m close < $640K" — timeframe SEBELUM close,
//   dan arahnya "<" (bukan "di bawah"). Untuk SL, "<" SELALU berarti turun/invalidasi (beda dengan syarat
//   konfirmasi masuk di RE_KONFIRMASI_CLOSE yang wajib "di atas"/">" — di sini tidak ada makna ganda: stop
//   yang tersentuh "di atas" tidak masuk akal).
const RE_SL_CLOSE_TF = new RegExp(
  String.raw`(\d{1,2}\s*(?:m|h))\s*(?:candle\s*)?(?:close|tutup)\b[^\n]{0,30}?(?:<|di\s*bawah)` +
  String.raw`|(?:close|tutup)\s*(\d{1,2}\s*(?:m|h))\b[^\n]{0,30}?(?:<|di\s*bawah)`,
  "i",
);
/** "1h"/"5m"/"15m" dari kalimat SL berbasis close, apa pun urutan katanya. */
function bacaSlCloseTf(teks: string): string | null {
  const m = teks.match(RE_SL_CLOSE_TF);
  const tf = m?.[1] ?? m?.[2] ?? null;
  return tf ? tf.replace(/\s+/g, "").toLowerCase() : null;
}

/**
 * Jenis skenario dari kata kuncinya. Label huruf mereka ("SKENARIO A/B") TIDAK konsisten antar rencana —
 * di $LCAT A = beli di support dan B = breakout, sementara di gambar DOG yang dikirim pemilik A = Base
 * Reclaim dan B = Deep Discount. Karena itu jenis dibaca dari KATA, lalu urutan zona dipakai sebagai
 * penengah. Judul dibaca lebih dulu daripada badan: badan skenario support hampir selalu ikut menyebut
 * kata "resistance" saat menulis TP-nya.
 */
export function jenisSkenario(nama: string, teks: string): "support" | "breakout" | "lain" {
  for (const sumber of [nama, teks]) {
    const s = RE_JENIS_SUPPORT.test(sumber);
    const b = RE_JENIS_BREAKOUT.test(sumber);
    if (s && !b) return "support";
    if (b && !s) return "breakout";
    if (s && b) {
      // keduanya muncul: yang disebut LEBIH DULU menang (judul "BELI DI SUPPORT" sebelum "TP ... resistance")
      const is = sumber.search(RE_JENIS_SUPPORT);
      const ib = sumber.search(RE_JENIS_BREAKOUT);
      return is <= ib ? "support" : "breakout";
    }
  }
  return "lain";
}

/**
 * SL sebuah skenario. Dicari dari kata SL/stop/invalidasi sampai 160 karakter sesudahnya — DOG menulis
 * judulnya di satu baris ("🛑 Invalidasi / SL rencana") dan angkanya di baris berikutnya ("MC $158K").
 */
export function bacaSl(potongan: string): number | null {
  const m = potongan.match(RE_SL_KATA);
  if (!m || m.index === undefined) return null;
  const mulai = m.index + m[0].length;
  return levelPertama(potongan.slice(mulai, mulai + 160));
}

// Rentang ikut ditangkap ("TP3 $66-73K") supaya satuan yang hanya menempel di angka kedua tidak hilang.
const RE_TP_N = new RegExp(
  String.raw`\btp\s*([123])\b\s*:?\s*(?:mc\s*)?\$?\s*(${NUM})\s*(${SUF})?(?:\s*-\s*\$?\s*(${NUM})\s*(${SUF})?)?`,
  "gi",
);
const RE_TP_DERET = new RegExp(String.raw`\btp\b\s*:?\s*((?:\$?\s*${NUM}\s*${SUF}?\s*[\/,]\s*)+\$?\s*${NUM}\s*${SUF}?)`, "i");

/**
 * Level TP urut TP1→TP3. Rentang ("TP3 $66-73K") diambil UJUNG BAWAHNYA — target yang lebih dekat, supaya
 * kita tidak pernah mengklaim hasil lebih baik daripada yang rencana janjikan. Angka di dalam kurung
 * penjelas ("TP1 $204K (2R dari contoh entry $168K/SL $150K)") tidak ikut terbaca karena pencocokan selalu
 * berjangkar pada kata TP<n> itu sendiri.
 */
export function bacaTp(potongan: string): number[] {
  const out = new Map<number, number>();
  for (const m of potongan.matchAll(RE_TP_N)) {
    // "TP3 $66-73K": satuan ada di angka kedua → diwarisi angka pertama, lalu ujung BAWAH yang dipakai.
    const n = bacaLevel(m[2]!, m[3] ?? m[5]);
    if (n !== null && n > 0 && !out.has(Number(m[1]))) out.set(Number(m[1]), n);
  }
  if (out.size > 0) return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  const d = potongan.match(RE_TP_DERET);
  if (!d) return [];
  const lvl: number[] = [];
  for (const x of d[1]!.matchAll(new RegExp(String.raw`\$?\s*(${NUM})\s*(${SUF})?`, "gi"))) {
    const n = bacaLevel(x[1]!, x[2]);
    if (n !== null && n > 0) lvl.push(n);
  }
  return lvl;
}

// ---------------------------------------------------------------------------
// 3. KARTU "TRADING PLAN" DARI BOT
// ---------------------------------------------------------------------------

export interface TpPlan {
  mc: number | null; harga: number | null;
  /** porsi terhadap SISA saat TP terpicu (semantik mesin posisi) — diisi `lengkapiPorsi`. */
  porsiJual: number | null;
  /** BP-2: porsi yang DITULIS rencana mereka, pecahan kuantitas AWAL ("Sell 30%" → 0,30). null/undefined = rencana tidak menulisnya. */
  porsiAwal?: number | null;
}
export interface SlPlan { mc: number | null; harga: number | null; pct: number | null }

export interface SkenarioPlan {
  /** label apa adanya: "A", "B", "1", "2", "reclaim", "flush", "-". */
  kode: string;
  nama: string;
  /** batas zona entri dalam satuan `basis`. */
  mcBawah: number;
  mcAtas: number;
  /** true = rencana hanya menyebut SATU level, bukan rentang (mcBawah === mcAtas). */
  tunggal: boolean;
  /**
   * JENIS skenario menurut kata kuncinya — ini yang menentukan mana yang "agak dalam", bukan hurufnya:
   *   "support"  = beli di support / pullback / dip / deep discount / flush / pantulan
   *   "breakout" = beli saat breakout / reclaim / tembus resistance / pemulihan momentum
   *   "lain"     = tidak bisa dipastikan dari teks
   */
  jenis: "support" | "breakout" | "lain";
  /** "candle 15m close di atas $27K" — syarat konfirmasi MEREKA, dipakai sebelum mengisi. */
  konfirmasiCloseDiAtas: number | null;
  /** true = stop mereka berbasis CLOSE candle, bukan sentuhan harga ("Stop: close 15m di bawah MC $24,5K",
   *  "SL: 1h close < $115K"). */
  slBerbasisClose: boolean;
  /** timeframe stop close ("1h"/"5m"/"15m", dari `slBerbasisClose`); null bila tidak disebutkan/tidak berbasis close.
   *  HANYA label yang dibaca — jalur eksekusi mesinBp tetap memakai SENTUHAN harga apa adanya (lihat catatan
   *  "sl_berbasis_close" di kartu 🟢 BP MASUK); pemilik yang memutuskan bila field ini nanti dipakai mengubah cara SL dinilai. */
  slCloseTf: string | null;
  /** kalimat syarat (candle close, volume) — DICATAT, tidak dijadikan gerbang tambahan. */
  syarat: string | null;
  sl: SlPlan | null;
  tp: TpPlan[];
  urutan: number;
  // ── BP-2: format tiga zona (opsional; rencana format lama tidak memilikinya) ──
  /** Soft SL mereka — LABEL saja (syarat "break trendline + volume spike" tidak dieksekusi); `sl` = HARD SL. */
  softSl?: number | null;
  /** porsi runner (pecahan kuantitas awal, "Runner … 15%"). */
  runnerPorsi?: number | null;
  /** "trail SL ke breakeven after TP2" → 2. */
  runnerBeSetelahTp?: number | null;
  /** kolom Rationale apa adanya. */
  rationale?: string | null;
}

export interface PlanBadi {
  ca: string | null;
  chain: string;
  ticker: string | null;
  /** "mc" = level adalah market cap (6 dari 7 rencana); "harga" = level harga mentah. */
  basis: "mc" | "harga";
  /** circulating supply yang MEREKA sebut — dipakai mengubah level MC → harga. */
  supply: number | null;
  skenario: SkenarioPlan[];
  /** zona TERDALAM → varian BP (boleh live). */
  dalam: SkenarioPlan | null;
  /** zona TERDANGKAL → varian BPa (paper saja). null bila rencana hanya punya satu skenario. */
  dangkal: SkenarioPlan | null;
  invalidasi: number | null;
  sumberTpSl: "plan" | "bawaan_grup";
  versiParser: string;
  kanal: string | null;
  pengirim: string | null;
}

const RE_ADA_PLAN = /trading\s*plan|rencana\s*(?:dagang|entri)|area\s+entr[iy]|entr[iy]\s*area|entr[iy]\s+zones?/i;
const RE_BASIS_MC = /market\s*cap,?\s*bukan\s*harga|semua\s+level\s*=\s*mc|basis\s*:\s*mc|level\s*=\s*market\s*cap|semua\s+level\s+mc/i;
const RE_SUPPLY = new RegExp(String.raw`supply[^\d\n]{0,30}(${NUM})\s*(${SUF})`, "gi");
const RE_TICKER = /\$([A-Za-z][A-Za-z0-9_]{1,14})\b/;
// Judul HANYA dalam satu baris (`[^\S\n]` = spasi mendatar). Tanpa ini, "Trading plan\n• Tidak ada entry"
// terbaca sebagai ticker "TIDAK" dan "TRADING PLAN BERSYARAT" sebagai "BERSYARAT".
const RE_TICKER_SESUDAH = /trading\s*plan[^\S\n]*[-:]?[^\S\n]*\$?([A-Za-z][A-Za-z0-9_]{1,14})(?=\s|$)/i;
const RE_TICKER_SEBELUM = /\$?([A-Za-z][A-Za-z0-9_]{1,14})[^\S\n]+trading\s*plan/i;
/** Kata yang pernah tertangkap sebagai "ticker" padahal hanya kata biasa di judul mereka. */
const BUKAN_TICKER = new Set([
  "BERSYARAT", "TIDAK", "LAPORAN", "REPORT", "UPDATE", "AWAL", "BARU", "STATUS", "BUY", "DAN", "THE", "MC",
  "SKENARIO", "SETUP", "PLAN", "ATURAN", "STRUKTUR", "RISIKO", "UKURAN", "VERDICT", "SNAPSHOT", "RADAR", "FORENSIK",
]);
/** Judul per token di pesan dua token: "🟡 ZEREBLAST - TUNGGU PANTULAN / RECLAIM" (3 baris pertama saja). */
const RE_JUDUL_BARIS = /^[^\w\n]*([A-Z][A-Z0-9_]{2,14})\b\s*-\s/;

/** Supply beredar yang MEREKA sebut. Harus ≥ 1 juta: "holder #1 2,6% supply (cost $2K…)" bukan supply. */
function bacaSupply(teks: string): number | null {
  for (const m of teks.matchAll(RE_SUPPLY)) {
    const n = bacaLevel(m[1]!, m[2]);
    if (n !== null && n >= 1e6) return n;
  }
  return null;
}

/** Ticker: judul satu baris dulu (sebelum/sesudah "TRADING PLAN"), lalu "$TICKER", lalu judul blok. */
function bacaTicker(teks: string, judulBlok?: string | null): string | null {
  for (const re of [RE_TICKER_SEBELUM, RE_TICKER_SESUDAH]) {
    const k = teks.match(re)?.[1]?.toUpperCase();
    if (k && !BUKAN_TICKER.has(k)) return k;
  }
  const d = teks.match(RE_TICKER)?.[1]?.toUpperCase();
  if (d && !BUKAN_TICKER.has(d)) return d;
  for (const baris of [...(judulBlok ?? "").split("\n"), ...teks.split("\n").slice(0, 3)]) {
    const k = baris.match(RE_JUDUL_BARIS)?.[1]?.toUpperCase();
    if (k && !BUKAN_TICKER.has(k)) return k;
  }
  return null;
}
const RE_INVALIDASI = new RegExp(String.raw`invalidasi[^\n]{0,80}?\$\s*(${NUM})\s*(${SUF})?`, "i");

const JUDUL: Array<{ re: RegExp; kode: (m: RegExpMatchArray) => string }> = [
  { re: /^\s*skenario\s+([A-D])\b\s*[-:.]?\s*(.*)$/i, kode: (m) => m[1]!.toUpperCase() },
  { re: /^\s*([A-D])\.\s+(\S.*)$/, kode: (m) => m[1]!.toUpperCase() },
  { re: /^\s*([1-4])️?⃣\s*(.*)$/, kode: (m) => m[1]! },
  { re: /^\s*setup\s+(\w+)\s*[:.-]\s*(.*)$/i, kode: (m) => m[1]!.toLowerCase() },
  // Judul TANPA kata "skenario" dan TANPA titik sesudah huruf — "A — Buy the base reclaim (priority utama
  // — PALING defensible)" (caption DOG, PM-02 19 Sep 2026). Dash sudah disamakan jadi "-" oleh normalTeks()
  // sebelum baris ini diperiksa. Wajib SATU huruf di awal baris lalu "-" lalu spasi, supaya kalimat biasa
  // yang kebetulan diawali huruf besar tidak ikut tertangkap sebagai judul skenario.
  { re: /^\s*([A-D])\s*-\s+(\S.*)$/, kode: (m) => m[1]!.toUpperCase() },
];

interface Blok { kode: string; nama: string; teks: string; urutan: number }

/**
 * Pecah badan rencana jadi blok per skenario. Rencana TANPA judul skenario (DOG, XP pemilik) tetap
 * menghasilkan satu blok berisi seluruh teks.
 */
export function pecahSkenario(teks: string): Blok[] {
  const blok: Blok[] = [];
  let kini: Blok | null = null;
  for (const b of teks.split("\n")) {
    let judul: { kode: string; nama: string } | null = null;
    for (const j of JUDUL) {
      const m = b.match(j.re);
      if (m) { judul = { kode: j.kode(m), nama: (m[2] ?? "").trim().slice(0, 80) }; break; }
    }
    if (judul) { kini = { kode: judul.kode, nama: judul.nama, teks: b + "\n", urutan: blok.length + 1 }; blok.push(kini); }
    else if (kini) kini.teks += b + "\n";
  }
  return blok.length === 0 ? [{ kode: "-", nama: "rencana tunggal", teks, urutan: 1 }] : blok;
}

/** Basis level: MC kalau dikatakan; kalau tidak, ditebak dari besaran angkanya (level harga meme < $1). */
function bacaBasis(teks: string, contoh: number | null): "mc" | "harga" {
  if (RE_BASIS_MC.test(teks)) return "mc";
  if (contoh !== null && contoh < 1) return "harga";
  return "mc";
}

// ---------------------------------------------------------------------------
// 3b. FORMAT TIGA ZONA bot MEMEBADI (BP-2, 19 Sep 2026 — gambar $COINCAT general/3931.jpg)
// ---------------------------------------------------------------------------
//   Entry Zones (Market Cap basis)      | Aggressive | $140K-$155K | … | rationale |  (juga Standard, Conservative)
//   Invalidation / Stop Loss            | Hard SL | $95K | … |   ·   | Soft SL | $105K | … |
//   Take Profit Targets                 | TP1 | $200K | … | 1.5:1 | Sell 30% - … |  …  | Runner | $500K+ | … | 15% - trail SL ke breakeven after TP2 |
// Dibaca PER BARIS (tabel ber-"|" maupun teks bebas "Aggressive: $140K-$155K …"). Kolom "Price Est." ($0.000140) tidak pernah
// terbaca sebagai level karena pencocokan selalu berjangkar pada NAMA baris dan mengambil angka PERTAMA sesudahnya (kolom MC).

export type NamaZonaBadi = "aggressive" | "standard" | "conservative";
export interface TigaZona {
  zona: Array<{ nama: NamaZonaBadi; bawah: number; atas: number; rationale: string | null }>;
  hardSl: number | null; softSl: number | null;
  /** TP urut; `porsiAwal` = pecahan kuantitas AWAL, null bila baris itu tidak menulis "Sell n%". */
  tp: Array<{ n: number; level: number; porsiAwal: number | null }>;
  runnerPorsi: number | null; runnerBeSetelahTp: number | null;
}

const NAMA_ZONA: Array<[RegExp, NamaZonaBadi]> = [[/^ag+res+i[fv]e?$/i, "aggressive"], [/^standar[dt]?$/i, "standard"], [/^[ck]onservati[fv]e?$/i, "conservative"]];
const RE_BARIS_ZONA = new RegExp(String.raw`^[\W_]*([a-z]+)\b[^$\d\n]{0,30}\$?\s*(${NUM})\s*(${SUF})?\s*-\s*\$?\s*(${NUM})\s*(${SUF})?`, "i");
const RE_BARIS_SL = new RegExp(String.raw`^[\W_]*(hard|soft)\s*(?:sl|stop(?:\s*loss)?)\b[^$\d\n]{0,30}\$?\s*(${NUM})\s*(${SUF})?`, "i");
const RE_BARIS_TP = new RegExp(String.raw`^[\W_]*tp\s*([1-4])\b[^$\d\n]{0,30}\$?\s*(${NUM})\s*(${SUF})?`, "i");
const RE_PORSI_JUAL = /(?:sell|jual)\s*:?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/i;
const RE_BARIS_RUNNER = /^[\W_]*(?:runner|moon\s*bag)\b/i;
const RE_BE_SETELAH = /(?:break\s*-?\s*even|\bbe\b|impas)[^\n|]{0,24}?(?:after|setelah|sesudah|stlh)\s*tp\s*([1-4])|(?:after|setelah|sesudah)\s*tp\s*([1-4])[^\n|]{0,40}?(?:break\s*-?\s*even|\bbe\b|impas)/i;

/** Baca format tiga zona. null bila < 2 zona berentang terbaca (= bukan format ini). Murni. */
export function bacaTigaZona(teksAsli: string): TigaZona | null {
  const teks = normalTeks(teksAsli);
  if (!/\bag+res+i[fv]e?\b|\b[ck]onservati[fv]e?\b/i.test(teks)) return null;
  const out: TigaZona = { zona: [], hardSl: null, softSl: null, tp: [], runnerPorsi: null, runnerBeSetelahTp: null };
  for (const baris of teks.split("\n")) {
    const b = baris.replace(/\*+/g, "").trim();
    if (!b) continue;
    const sel = b.split("|").map((x) => x.trim()).filter(Boolean);
    const z = b.match(RE_BARIS_ZONA);
    const nama = z ? NAMA_ZONA.find(([re]) => re.test(z[1]!))?.[1] : undefined;
    if (z && nama) {
      const x = bacaLevel(z[2]!, z[3] ?? z[5]), y = bacaLevel(z[4]!, z[5] ?? z[3]);
      if (x !== null && y !== null && x > 0 && y > 0 && !out.zona.some((q) => q.nama === nama)) {
        const rationale = sel.length >= 3 ? sel[sel.length - 1]! : b.slice((z.index ?? 0) + z[0].length).replace(/^[\s\-:,]+/, "");
        out.zona.push({ nama, bawah: Math.min(x, y), atas: Math.max(x, y), rationale: rationale ? rationale.slice(0, 200) : null });
      }
      continue;
    }
    const sl = b.match(RE_BARIS_SL);
    if (sl) {
      const v = bacaLevel(sl[2]!, sl[3]);
      if (v !== null && v > 0) { if (/hard/i.test(sl[1]!)) out.hardSl ??= v; else out.softSl ??= v; }
      continue;
    }
    const tp = b.match(RE_BARIS_TP);
    if (tp) {
      const v = bacaLevel(tp[2]!, tp[3]);
      const p = b.match(RE_PORSI_JUAL);
      const porsi = p ? Number(p[1]!.replace(",", ".")) / 100 : null;
      if (v !== null && v > 0 && !out.tp.some((q) => q.n === Number(tp[1])))
        out.tp.push({ n: Number(tp[1]), level: v, porsiAwal: porsi !== null && porsi > 0 && porsi <= 1 ? porsi : null });
      continue;
    }
    if (RE_BARIS_RUNNER.test(b)) {
      const p = b.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
      const porsi = p ? Number(p[1]!.replace(",", ".")) / 100 : null;
      if (porsi !== null && porsi > 0 && porsi < 1) out.runnerPorsi ??= porsi;
      const be = b.match(RE_BE_SETELAH);
      if (be) out.runnerBeSetelahTp ??= Number(be[1] ?? be[2]);
    }
  }
  out.tp.sort((a, c) => a.n - c.n);
  // Porsi hanya sah bila SEMUA TP menulisnya dan totalnya (+ runner) tidak melebihi 100 %; selain itu dianggap tidak ditulis.
  const total = out.tp.reduce((a, t) => a + (t.porsiAwal ?? 0), 0) + (out.runnerPorsi ?? 0);
  if (out.tp.some((t) => t.porsiAwal === null) || total > 1.0001) for (const t of out.tp) t.porsiAwal = null;
  return out.zona.length >= 2 ? out : null;
}

/**
 * Porsi "persen kuantitas AWAL" (30/30/25) → porsi terhadap SISA saat TP terpicu (semantik `tps` mesin posisi & GMGN
 * `hold_amount`): 0,30 · 0,30/0,70 = 0,4286 · 0,25/0,40 = 0,625. Sisa sesudah TP terakhir (15 %) = runner. Murni.
 */
export function porsiAwalKeSisa(porsiAwal: number[]): number[] {
  let sisa = 1;
  return porsiAwal.map((p) => {
    const dariSisa = sisa > 1e-9 ? Math.min(1, p / sisa) : 0;
    sisa -= p;
    return Number(dariSisa.toFixed(4));
  });
}

export interface HasilParse {
  plan: PlanBadi[];
  /** alasan kenapa TIDAK ada rencana terbaca — "unknown" TIDAK PERNAH dibaca sebagai lolos. */
  alasan: string | null;
}

/**
 * Baca SEMUA rencana di satu pesan. Satu pesan bisa memuat dua token — [TOKEN HOT DI X/2755, 17 Sep]
 * berisi ZEREBLAST dan UNIPCS dengan skenario masing-masing — jadi hasilnya array, bukan satu.
 */
export function parsePlanBadiSemua(teksAsli: string, kanal?: string | null, pengirim?: string | null): HasilParse {
  const teks = normalTeks(teksAsli);
  if (!RE_ADA_PLAN.test(teks)) return { plan: [], alasan: "tidak ada penanda trading plan / area entri" };

  const semuaCa = ekstrakCa(teks);
  // Satu pesan beberapa token: tiap CA memotong teks jadi bagiannya sendiri. Judul token berada DI ATAS
  // baris CA-nya ("🟡 ZEREBLAST — …\nCA: 4hMv…"), jadi bagian pertama dimulai dari awal pesan.
  const bagian: Array<{ ca: string | null; teks: string; judul: string | null }> = [];
  const unik = semuaCa
    .map((ca) => ({ ca, i: teks.toLowerCase().indexOf(ca.toLowerCase()) }))
    .filter((p) => p.i >= 0)
    .sort((a, b) => a.i - b.i)
    .filter((p, i, arr) => arr.findIndex((q) => q.ca.toLowerCase() === p.ca.toLowerCase()) === i);
  if (unik.length > 1) {
    for (let i = 0; i < unik.length; i++) {
      const awal = i === 0 ? 0 : unik[i]!.i;
      // Judul token berada DI ATAS baris CA-nya ("🟡 UNIPCS - JANGAN TANGKAP…\nCA: Ffbq…"), yaitu di luar
      // potongan ini. Dua baris sebelum batas dibaca TERPISAH hanya untuk mengambil ticker — skenario
      // tetap dibaca dari potongan yang tidak tumpang tindih, supaya tidak ada zona terhitung dua kali.
      const lookback = teks.slice(Math.max(0, awal - 200), awal).split("\n").filter((x) => x.trim()).slice(-2).join("\n");
      bagian.push({
        ca: unik[i]!.ca,
        teks: teks.slice(awal, i + 1 < unik.length ? unik[i + 1]!.i : teks.length),
        judul: i === 0 ? null : lookback,
      });
    }
  } else bagian.push({ ca: unik[0]?.ca ?? null, teks, judul: null });

  const plan: PlanBadi[] = [];
  for (const bg of bagian) {
    const skenario: SkenarioPlan[] = [];
    const mentah: Array<{ sl: number | null; tp: number[]; porsiAwal?: Array<number | null> }> = [];
    // BP-2: format tiga zona → tiap zona = satu skenario JENIS SUPPORT (beli di retrace); SL = HARD SL; TP & porsi dipakai bersama.
    const tz = bacaTigaZona(bg.teks);
    if (tz) {
      tz.zona.forEach((z, i) => {
        skenario.push({
          kode: z.nama, nama: z.nama[0]!.toUpperCase() + z.nama.slice(1), mcBawah: z.bawah, mcAtas: z.atas, tunggal: false,
          jenis: "support", konfirmasiCloseDiAtas: null, slBerbasisClose: false, slCloseTf: null, syarat: null,
          sl: null, tp: [], urutan: i + 1,
          softSl: tz.softSl, runnerPorsi: tz.runnerPorsi, runnerBeSetelahTp: tz.runnerBeSetelahTp, rationale: z.rationale,
        });
        mentah.push({ sl: tz.hardSl, tp: tz.tp.map((t) => t.level), porsiAwal: tz.tp.map((t) => t.porsiAwal) });
      });
    }
    for (const b of tz ? [] : pecahSkenario(bg.teks)) {
      const zona = bacaZona(b.teks);
      if (!zona) continue; // blok tanpa rentang zona (mis. "3️⃣ INVALIDASI") bukan skenario masuk
      const syarat = b.teks.match(/tunggu[^\n.]{0,120}|candle[^\n.]{0,120}|konfirmasi[^\n.]{0,120}/i)?.[0] ?? null;
      const kf = b.teks.match(RE_KONFIRMASI_CLOSE);
      skenario.push({
        kode: b.kode, nama: b.nama, mcBawah: zona.bawah, mcAtas: zona.atas, tunggal: zona.tunggal,
        jenis: jenisSkenario(b.nama, b.teks),
        konfirmasiCloseDiAtas: kf ? bacaLevel(kf[1]!, kf[2]) : null,
        slBerbasisClose: RE_SL_CLOSE.test(b.teks) || RE_SL_CLOSE_TF.test(b.teks),
        slCloseTf: bacaSlCloseTf(b.teks),
        syarat: syarat ? syarat.trim().slice(0, 160) : null,
        sl: null, tp: [], urutan: b.urutan,
      });
      mentah.push({ sl: bacaSl(b.teks), tp: bacaTp(b.teks) });
    }
    if (skenario.length === 0) continue;

    const basis = bacaBasis(bg.teks, skenario[0]!.mcBawah);
    skenario.forEach((s, i) => {
      const { sl, tp, porsiAwal } = mentah[i]!;
      s.sl = sl === null ? null : basis === "mc" ? { mc: sl, harga: null, pct: null } : { mc: null, harga: sl, pct: null };
      s.tp = tp.map((v, j) => ({ ...(basis === "mc" ? { mc: v, harga: null } : { mc: null, harga: v }), porsiJual: null, porsiAwal: porsiAwal?.[j] ?? null }));
    });

    // "ambil yang agak dalam" (perintah pemilik) = skenario JENIS SUPPORT dengan zona TERENDAH. Kalau
    // rencana tidak punya skenario support sama sekali (DOG: satu setup "reclaim + retest"), zona terendah
    // apa pun jenisnya yang dipakai — kalau tidak, rencana itu tidak akan pernah bisa dieksekusi.
    const urut = [...skenario].sort((a, b) => a.mcBawah - b.mcBawah);
    const support = urut.filter((s) => s.jenis === "support");
    const dalam = support[0] ?? urut[0]!;
    const inv = bg.teks.match(RE_INVALIDASI);
    plan.push({
      ca: bg.ca,
      chain: bg.ca && /^0x/i.test(bg.ca) ? "evm" : "solana",
      ticker: bacaTicker(bg.teks, bg.judul),
      basis,
      supply: bacaSupply(bg.teks),
      skenario,
      dalam,
      // pembanding BPa = skenario lain yang zonanya paling tinggi (biasanya breakout/reclaim).
      dangkal: urut.filter((s) => s !== dalam).sort((a, b) => b.mcBawah - a.mcBawah)[0] ?? null,
      invalidasi: inv ? bacaLevel(inv[1]!, inv[2]) : null,
      sumberTpSl: dalam.tp.length > 0 && dalam.sl !== null ? "plan" : "bawaan_grup",
      versiParser: VERSI_PARSER_BP,
      kanal: kanal ?? null, pengirim: pengirim ?? null,
    });
  }
  return plan.length === 0
    ? { plan: [], alasan: "penanda rencana ada, tetapi tidak satu pun zona entri berupa rentang terbaca" }
    : { plan, alasan: null };
}

/** Bentuk satu-rencana (spesifikasi). Mesin antre memakai `parsePlanBadiSemua` agar token kedua tidak hilang. */
export function parsePlanBadi(teks: string, kanal?: string | null, pengirim?: string | null): PlanBadi | null {
  return parsePlanBadiSemua(teks, kanal, pengirim).plan[0] ?? null;
}

// ---------------------------------------------------------------------------
// 4. CALL & INSTRUKSI PEMILIK GRUP  (INI satuan sinyal BP)
// ---------------------------------------------------------------------------

/** `/pnl <CA>` = pertanyaan hasil ke bot kartu, BUKAN call. */
const RE_PERINTAH_BOT = /^\s*\/(?:pnl|p|scan|cek)\b/i;

export function adalahPemilikGrup(pengirim: string | null | undefined, pemilikGrup: string[]): boolean {
  const p = (pengirim ?? "").toLowerCase();
  return !!p && pemilikGrup.some((x) => x.toLowerCase() === p);
}

/**
 * Apakah pesan ini sebuah CALL grade A? Syarat: kanal CA grade A, pengirim pemilik grup, ada CA, dan
 * bukan perintah ke bot kartu. Mengembalikan daftar CA (biasanya satu).
 */
export function bacaCallGradeA(
  teks: string,
  o: { kanal?: string | null; pengirim?: string | null; pemilikGrup: string[]; kanalCall: string[] },
): { ca: string[]; alasan: string | null } {
  if (!adalahPemilikGrup(o.pengirim, o.pemilikGrup)) return { ca: [], alasan: "bukan pemilik grup" };
  const kanal = (o.kanal ?? "").toLowerCase();
  if (!o.kanalCall.some((k) => kanal === k.toLowerCase())) return { ca: [], alasan: `kanal "${o.kanal ?? "-"}" bukan kanal call` };
  if (RE_PERINTAH_BOT.test(teks)) return { ca: [], alasan: "perintah ke bot kartu (/pnl), bukan call" };
  const ca = ekstrakCa(normalTeks(teks));
  return ca.length === 0 ? { ca: [], alasan: "tidak ada CA di pesan" } : { ca, alasan: null };
}

export interface InstruksiPemilik {
  /** true = zona dibaca dari angka ribuan tanpa satuan ("Cari dip 40-50"); wajib dicek kewajarannya terhadap MC. */
  zonaTersirat?: boolean;
  /** zona entri yang DIA tulis sendiri, mis. "Entry Area 28k-30k". */
  zona: Zona | null;
  /** "masuk di 38k" / "ikut rencana B masuk di 38k" — satu harga, bukan rentang. */
  masukDi: number | null;
  /** huruf rencana yang dia sebut ("B" dari "ikut rencana B") — dicatat, tidak dipakai memilih zona. */
  rencanaHuruf: string | null;
  /** "cari dip 50/80 % dari ath" → [50, 80]. */
  dipDariAthPct: [number, number] | null;
  /** "reclaim 260k dan bertahan di atas itu baru layak entri". */
  reclaimLevel: number | null;
  /** "Gas" / "aped" = dia SUDAH beli lebih dulu — harganya bukan harga yang tersedia bagi kita. */
  gas: boolean;
  /** "Pantau" / "Pantau ini" = belum ada perintah masuk. */
  pantau: boolean;
  /** pembatalan tegas (bukan kalimat bersyarat). */
  skip: boolean;
  /** "di bawah itu jangan entri" — batas bawah keras. */
  janganDiBawahZona: boolean;
  tp: number[];
  sl: number | null;
  /** ada isinya = pesan ini memang instruksi; kosong = obrolan biasa. */
  ada: boolean;
}

const RE_GAS = /\b(gas|aped|ap[ae]in|masuk\s+sekarang|running|kejemput)\b/i;
const RE_PANTAU = /\bpantau\b/i;
const RE_BATAL = /\b(skip|cancel|batal|batalkan|dibatalkan|jangan\s+entr[iy]|gak\s+jadi|nggak\s+jadi)\b/i;
/** Kalimat bersyarat BUKAN pembatalan: "kalau gak bisa reclaim 260k, SKIP aja" masih menunggu syarat. */
const RE_BERSYARAT = /\b(kalau|kalo|jika|bila|apabila|selama|asal|if)\b/i;
const RE_DIP = new RegExp(String.raw`(\d{1,3})\s*[\/,-]\s*(\d{1,3})\s*%?\s*(?:dari\s*)?ath`, "i");
const RE_RECLAIM = new RegExp(String.raw`reclaim[^\n]{0,30}?(${NUM})\s*(${SUF})?`, "i");
const RE_MASUK_DI = new RegExp(String.raw`masuk\s+di\s*\$?\s*(${NUM})\s*(${SUF})?`, "i");
const RE_RENCANA_HURUF = /(?:ikut\s+)?rencana\s+([AB])\b/i;
const RE_JANGAN_BAWAH = /di\s*bawah\s*itu\s*jangan|jangan\s*(?:masuk|entri)[^\n]{0,20}di\s*bawah/i;

/**
 * Baca satu kalimat instruksi pemilik grup. Sengaja longgar: satu call biasanya dijawab beberapa pesan
 * pendek ("Pantau ini", lalu "Entry Area 28k-30k", lalu "Cari dip", lalu "50 / 80% dari ath"), jadi
 * `mesinBp` menggabungkan beberapa hasil dengan `gabungInstruksi`.
 */
export function bacaInstruksiPemilik(teksAsli: string): InstruksiPemilik {
  const teks = normalTeks(teksAsli);
  let zona = bacaZona(teks);
  // "Cari dip 40-50" (COINCAT, msg 3885, 19 Sep): pemilik grup menulis zona MC dalam RIBUAN tanpa satuan, tanpa
  // "%"/"ath" — gambar susulannya menegaskan garis $45K. Dibaca sebagai zona TERSIRAT $40k–$50k; kewajaran
  // terhadap MC saat call diperiksa pemanggil (mesinBp) sebelum diantre. Kalimat ber-% / "ath" tetap aturan dip %.
  let zonaTersirat = false;
  if (!zona && !/%|ath/i.test(teks)) {
    const d = teks.match(/\bdip\s+(\d{1,3})\s*-\s*(\d{1,3})(?![\d.,]|\s*[kKmM%])/i);
    if (d) { const a = Number(d[1]) * 1000, b = Number(d[2]) * 1000; if (a > 0 && b > 0) { zona = { bawah: Math.min(a, b), atas: Math.max(a, b), tunggal: false }; zonaTersirat = true; } }
  }
  const dip = teks.match(RE_DIP);
  const reclaim = teks.match(RE_RECLAIM);
  const masuk = teks.match(RE_MASUK_DI);
  const batal = teks.match(RE_BATAL);
  const tp = bacaTp(teks);
  const sl = bacaSl(teks);
  const out: InstruksiPemilik = {
    zona, zonaTersirat,
    masukDi: masuk ? bacaLevel(masuk[1]!, masuk[2]) : null,
    rencanaHuruf: teks.match(RE_RENCANA_HURUF)?.[1]?.toUpperCase() ?? null,
    dipDariAthPct: dip ? [Math.min(Number(dip[1]), Number(dip[2])), Math.max(Number(dip[1]), Number(dip[2]))] : null,
    reclaimLevel: reclaim ? bacaLevel(reclaim[1]!, reclaim[2]) : null,
    gas: RE_GAS.test(teks),
    pantau: RE_PANTAU.test(teks),
    // Pembatalan hanya bila kalimatnya TIDAK bersyarat: "kalau gak bisa reclaim 260k, SKIP aja" masih menunggu.
    skip: !!batal && !RE_BERSYARAT.test(teks),
    janganDiBawahZona: RE_JANGAN_BAWAH.test(teks),
    tp, sl,
    ada: false,
  };
  out.ada = !!(out.zona || out.masukDi !== null || out.dipDariAthPct || out.reclaimLevel !== null || out.gas || out.pantau || out.skip || out.tp.length > 0 || out.sl !== null);
  return out;
}

/** Gabung instruksi berurutan: yang LEBIH BARU menang untuk tiap medan yang ia isi. */
export function gabungInstruksi(daftar: InstruksiPemilik[]): InstruksiPemilik {
  const h: InstruksiPemilik = {
    zona: null, masukDi: null, rencanaHuruf: null, dipDariAthPct: null, reclaimLevel: null,
    gas: false, pantau: false, skip: false, janganDiBawahZona: false, tp: [], sl: null, ada: false,
  };
  for (const i of daftar) {
    if (i.zona) { h.zona = i.zona; h.zonaTersirat = !!i.zonaTersirat; }
    if (i.masukDi !== null) h.masukDi = i.masukDi;
    if (i.rencanaHuruf) h.rencanaHuruf = i.rencanaHuruf;
    if (i.dipDariAthPct) h.dipDariAthPct = i.dipDariAthPct;
    if (i.reclaimLevel !== null) h.reclaimLevel = i.reclaimLevel;
    if (i.tp.length > 0) h.tp = i.tp;
    if (i.sl !== null) h.sl = i.sl;
    h.gas ||= i.gas;
    h.pantau ||= i.pantau;
    h.skip ||= i.skip;
    h.janganDiBawahZona ||= i.janganDiBawahZona;
    h.ada ||= i.ada;
  }
  return h;
}

export interface Pembatalan { batal: boolean; ca: string[]; ticker: string | null; alasan: string | null }

/**
 * Apakah pesan ini membatalkan rencana? Hanya dari PEMILIK GRUP, hanya pesan pendek, hanya bila kalimatnya
 * TIDAK bersyarat. Laporan bot yang memuat "VERDICT: SKIP" sengaja tidak dihitung: yang memutuskan di grup
 * itu manusia, bukan bot.
 */
export function deteksiPembatalanBadi(teksAsli: string, o: { pengirim?: string | null; pemilikGrup: string[] }): Pembatalan {
  const kosong: Pembatalan = { batal: false, ca: [], ticker: null, alasan: null };
  if (!adalahPemilikGrup(o.pengirim, o.pemilikGrup)) return { ...kosong, alasan: "bukan pemilik grup" };
  const teks = normalTeks(teksAsli);
  if (teks.length > 240) return { ...kosong, alasan: "pesan terlalu panjang untuk dibaca sebagai pembatalan" };
  const m = teks.match(RE_BATAL);
  if (!m) return kosong;
  if (RE_BERSYARAT.test(teks)) return { ...kosong, alasan: `kalimat bersyarat ("${m[0]}") — rencana TETAP antre` };
  return { batal: true, ca: ekstrakCa(teks), ticker: teks.match(RE_TICKER)?.[1]?.toUpperCase() ?? null, alasan: `pemilik grup menulis "${m[0]}"` };
}

// ---------------------------------------------------------------------------
// 5. RINGKASAN HARIAN (klaim hasil mereka — untuk retro, BUKAN untuk keputusan)
// ---------------------------------------------------------------------------

export interface BarisRingkasan { ticker: string; hasil: "hijau" | "merah" | "kuning"; kali: number | null; catatan: string | null }
export interface RingkasanHarian { tanggal: string | null; baris: BarisRingkasan[] }

const BULAN = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"];
const RE_TANGGAL = /(?:tgl\s*)?(\d{1,2})\s+([a-z]+)\s+(\d{4})/i;
const RE_BARIS = new RegExp(String.raw`^\s*([\u{1F7E2}\u{1F534}\u{1F7E1}])\s*([A-Za-z][A-Za-z0-9._]*)\s*(.*)$`, "u");

/**
 * Baca kartu RINGKASAN HARIAN pemilik ("Tgl 17 september 2026 / 🟢 Huhcat 4X / 🔴 Corey").
 * PERINGATAN YANG WAJIB IKUT: 🔴 di sini BUKAN berarti rugi. Pemilik sendiri menjelaskan
 * [RINGKASAN HARIAN/3411, 18 Sep]: "Sy kalau belum 2x kuanggap los karena belum ku tp jd kutandain merah".
 * Pada hari yang sama seorang anggota melaporkan +70 % pada $LCAT yang ditandai 🔴 [/3404].
 */
export function uraiRingkasanHarian(teksAsli: string): RingkasanHarian {
  const teks = normalTeks(teksAsli);
  const t = teks.match(RE_TANGGAL);
  let tanggal: string | null = null;
  if (t) {
    const bln = BULAN.indexOf(t[2]!.toLowerCase());
    if (bln >= 0) tanggal = `${t[3]}-${String(bln + 1).padStart(2, "0")}-${String(Number(t[1])).padStart(2, "0")}`;
  }
  const baris: BarisRingkasan[] = [];
  for (const b of teks.split("\n")) {
    const m = b.match(RE_BARIS);
    if (!m) continue;
    const sisa = (m[3] ?? "").trim();
    const kali = sisa.match(new RegExp(String.raw`(${NUM})\s*x`, "i"));
    baris.push({
      ticker: m[2]!.replace(/\.+$/, "").toUpperCase(),
      hasil: m[1] === "🟢" ? "hijau" : m[1] === "🔴" ? "merah" : "kuning",
      kali: kali ? bacaLevel(kali[1]!, "") : null,
      catatan: sisa && !kali ? sisa.slice(0, 60) : null,
    });
  }
  return { tanggal, baris };
}

// ---------------------------------------------------------------------------
// 6. PORSI JUAL & EXIT BAWAAN
// ---------------------------------------------------------------------------

/**
 * Isi `porsiJual` yang tidak pernah ditulis rencana mereka. Kebiasaan grup: sisakan 25 % moonbag, sisanya
 * (75 %) dibagi RATA ke semua TP. Porsi dinyatakan terhadap SISA saat TP itu terpicu — sama dengan semantik
 * `tps` di mesin posisi dan `condition_orders` GMGN (`sell_ratio_type: hold_amount`).
 *   3 TP → 25 % · 33,3 % · 50 % dari sisa  (= 25/25/25 dari posisi awal, moonbag 25 %)
 *   2 TP → 37,5 % lalu 60 % dari sisa      (= 37,5/37,5, moonbag 25 %)
 *   1 TP → 75 % dari sisa
 */
export function lengkapiPorsi(tp: TpPlan[], moonbag = BAWAAN_GRUP.moonbagPorsi): TpPlan[] {
  if (tp.length === 0 || tp.every((t) => t.porsiJual !== null)) return tp;
  const perTp = (1 - moonbag) / tp.length;
  let sisa = 1;
  return tp.map((t) => {
    const porsi = Math.min(1, perTp / sisa);
    sisa -= perTp;
    return { ...t, porsiJual: t.porsiJual ?? Number(porsi.toFixed(4)) };
  });
}

/** Exit bawaan grup saat rencana tidak menyebut TP/SL: TP +100 % jual 75 %, moonbag 25 %, SL −50 %. */
export function exitBawaanGrup(hargaMasuk: number): { tp: Array<{ harga: number; porsiJual: number }>; slHarga: number } {
  return {
    tp: [{ harga: hargaMasuk * (1 + BAWAAN_GRUP.tpKaliPct / 100), porsiJual: BAWAAN_GRUP.tpPorsi }],
    slHarga: hargaMasuk * (1 - BAWAAN_GRUP.slPct / 100),
  };
}
