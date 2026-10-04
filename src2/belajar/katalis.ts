// DETEKTOR KATALIS (24 Sep 2026, MODE HANYA DATA): PAPER — HANYA DATA + KARTU, TANPA posisi/eksekusi apa pun.
// Fakta pemicu: Elon menulis "K2 economy" + satu post rocket; dalam ±30 menit lahir 16 token Solana bernama
// K2/Kardashev/CUMROCKET. Hampir semua mati di MC ±$3K; 2 pemenang mencapai ATH ±$150K (±45x) dalam beberapa jam.
// Banyak token menaruh URL tweet sumber (x.com/elonmusk/status/…) di kolom twitter/website. Katalis = LEDAKAN
// token baru dengan simbol/nama sama, ATAU URL status X yang sama, dalam jendela waktu pendek.
//
// Studi tambahan (24 Sep, tinjauan token katalis nyata): pemenang NYATA dibedakan oleh (1) launchpad dengan
// likuiditas nyata (pump.fun dkk) — ATH di pool baru/anomali (mis. meteora_virtual_curve dengan holder sangat
// sedikit) sering angka palsu; (2) PERTUMBUHAN holder cepat di menit-menit awal = sinyal terkuat; (3) link tweet
// asli TIDAK menjamin menang; (4) token yang lahir PERTAMA di klaster sering kalah. Karena itu pemimpin klaster
// TIDAK dipilih dari volume semata: urutannya (a) bukan pool anomali (holder >= ambang) lebih diutamakan,
// (b) HOLDER terbanyak, (c) volume tertinggi, (d) laju pertumbuhan holder/menit hanya pemecah seri — lihat
// pilihPemimpin()/pilihPemimpinStabil(). Label hasil (>= 6 jam) tetap mencatat apakah pemimpin-saat-deteksi =
// pemenang akhir (ATH× tertinggi, non-anomali diutamakan).
//
// v2 (24 Sep ±19:30, docs/riset/PRAREG-NP-KATALIS.md): data server 17:10-19:11 menunjukkan bug v1 — klasterKatalis
// berjangkar pada token PERTAMA dalam cache 60 mnt; tiruan sym:JIRACHI terus lahir → jendela bergeser → "klaster
// baru" tiap tick (9 baris, tiap baris kirim kartu = banjir); pemimpin juga salah pilih token asli (MC $851K,
// holder ribuan) kalah dari tiruan MC $7-23K karena laju holder/menit dipakai sbg pemecah seri UTAMA (sudah
// diperbaiki, lihat (b) di atas). v2: SATU baris klaster aktif per kunci selama <= 6 jam (KLASTER_AKTIF_MS,
// gabungTokenKlaster), kartu dibatasi naik >= 3 token & jeda >= 30 mnt & maks 8/jam, pemimpin tidak boleh
// berganti ke kandidat holder < 50% pemimpin lama (pilihPemimpinStabil), np_katalis_alasan diawali "v2:".
//
// Reuse cache rank 60 dtk milik risetNp.ambilRank() — TIDAK ada request GMGN tambahan di luar itu, kecuali label
// hasil (fetchTokenInfo, dibatasi <=20/tick) dan tambah riset (tambahTokenNp, dibatasi 3/jam). Lihat migrasi
// 134_katalis.sql, 137_katalis_v2.sql & alat/katalis.ts.
//
// Cadangan (25 Sep): bila rank GMGN chain itu gagal/ditahan/kosong, token baru diambil dari GeckoTerminal new_pools
// (gratis, tanpa kunci, antrean Gecko bersama) — lihat barisRankDariGeckoPoolBaru/ambilCadanganGecko. Baris cadangan
// tidak membawa holder/twitter (null) dan ditandai launchpad "gecko:<dex>"; pilihPemimpin memperlakukan holder null
// sebagai "tidak diketahui", bukan 0.
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { notifyPipa } from "../events.js";
import {
  fetchTokenInfo, buildUrl, kunciOpenApi, cacheKeyRank, rankDitahan, tahanRank, catatRankSukses, is401Atau403,
} from "../collectors/gmgnOpen.js";
import { getJson } from "../util/http.js";
import { tambahTokenNp, nilaiGerbangRisetNp, bukaPosisiKatalis, bukaPosisiKatalisF1, type BarisRank, type DepsTambahNp } from "./risetNp.js";
import { ambilPenulisTweet, nilaiF1, barisPenulis, type PenulisTweet, type NilaiF1 } from "./penulisTweet.js";
import type { Chain } from "../collectors/types.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// gmgn.ai/<slug>/token/<ca> — sama daftar dipakai di banyak file lain (belajar/cekToken.ts dkk), tautan kartu katalis.
const gmgnPath = (chain: string): string => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" } as Record<string, string>)[chain] ?? chain;

// ---------- kunciKatalis: fungsi murni ------------------------------------------------------------------------

/** Simbol umum yang SELALU ramai di top rank — tidak berarti apa-apa sebagai katalis, diabaikan dari kunciKatalis. */
export const SIMBOL_UMUM = new Set([
  "PUMP", "SOL", "AI", "CAT", "DOG", "INU", "TEST", "MOON", "ELON", "USA", "BTC", "ETH", "USDC", "USDT", "WIF", "BONK",
  "TOKEN", "COIN", "MEME", "BABY", "MINI", "KING", "QUEEN", "TRUMP", "PEPE", "WOJAK", "CHAD",
  // v2 (24 Sep, np_katalis masuk ke klaster "sym:USD"): tambahan simbol umum/stablecoin/kata generik
  "USD", "WSOL", "BNB", "IP", "PACK",
]);

/** Tokoh publik yang postingannya di X sering memicu ledakan token — dipantau lebih ketat (tag "tokoh" di klaster). */
export const TOKOH = new Set([
  "elonmusk", "realdonaldtrump", "cz_binance", "heyibinance", "jensenhuang", "nvidia", "whitehouse", "potus",
  "vitalikbuterin", "saylor", "toly", "jack", "sama",
]);

// \p{L}\p{N} Unicode (bukan [A-Z0-9] ASCII saja) — simbol non-Latin (mis. token China '友谊熊猫') dulu dibuang
// habis oleh regex ASCII → kunci kosong, klaster tidak pernah terbentuk untuk katalis non-Barat (fakta katalis
// panda "Ping Ping and Fu Shuang" 24 Sep malam di BSC).
export const normSimbol = (sym: string | undefined | null): string | null => {
  const s = (sym ?? "").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (s.length < 2 || SIMBOL_UMUM.has(s)) return null;
  return s;
};

/** URL status X (x.com atau twitter.com), toleran query (?s=46) & trailing slash. handle huruf kecil. */
const RE_STATUS_X = /(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)\/status(?:es)?\/(\d+)/i;
export function ekstrakUrlStatusX(s: string | undefined | null): { handle: string; statusId: string } | null {
  if (!s) return null;
  const m = s.match(RE_STATUS_X);
  if (!m) return null;
  return { handle: m[1]!.toLowerCase(), statusId: m[2]! };
}

/** String twitter_username ATAU website mana pun yang memuat URL status X (dipakai juga untuk cache katalis_token
 *  lintas tick — supaya token yang sumber URL-nya ada di `website` tetap terekonstruksi dengan benar). */
function urlStatusDariToken(t: { twitter_username?: string; website?: string }): string | null {
  if (ekstrakUrlStatusX(t.twitter_username)) return t.twitter_username!;
  if (ekstrakUrlStatusX(t.website)) return t.website!;
  return null;
}

/** FUNGSI MURNI: daftar kunci katalis satu token — (a) sym:<SIMBOL ternormalisasi>, (b) x:<handle>/<statusId> bila
 *  twitter_username atau website berisi URL status X. Satu token bisa punya 0, 1, atau 2 kunci. */
export function kunciKatalis(t: Pick<BarisRank, "symbol" | "twitter_username" | "website">): string[] {
  const kunci: string[] = [];
  const sym = normSimbol(t.symbol);
  if (sym) kunci.push(`sym:${sym}`);
  const url = ekstrakUrlStatusX(t.twitter_username) ?? ekstrakUrlStatusX(t.website);
  if (url) kunci.push(`x:${url.handle}/${url.statusId}`);
  return kunci;
}

// ---------- klasterKatalis: fungsi murni -----------------------------------------------------------------------

export interface KlasterKatalis {
  kunci: string;
  chain: Chain;
  n: number;
  pertama: number; // detik (creation_timestamp token pertama)
  terakhir: number; // detik (creation_timestamp token terakhir)
  token: BarisRank[]; // urut lahir (creation_timestamp menaik)
  pemimpin: BarisRank; // pemilihan sederhana (volume tertinggi; seri → holder) — katalisTick memakai pilihPemimpin() yang lebih kaya
  tokoh?: string;
}

/** FUNGSI MURNI: kelompokkan token per kunciKatalis dengan creation_timestamp dalam jendela (detik) dari token
 *  PERTAMA klaster (anchor-window, bukan gap-window) — deterministik, tidak tergantung urutan input. Hanya klaster
 *  dengan >= minToken token BERBEDA (address unik) dikembalikan. nowS menyaring token dengan jam depan (clock skew). */
// Pemisah kunci-per-chain (U+0000, tidak mungkin muncul di kunciKatalis) — klaster sol & bsc dengan kunci sama
// (mis. sym:PEPE) TIDAK boleh bercampur (24 Sep malam: katalis panda meledak di BSC, terpisah dari klaster Solana).
const PEMISAH_CHAIN = "\u0000";

export function klasterKatalis(tokens: BarisRank[], nowS: number, jendelaDtk = 1800, minToken = 3): KlasterKatalis[] {
  const perKunci = new Map<string, Map<string, BarisRank>>(); // "<chain>\0<kunci>" -> address -> token (dedupe alamat)
  for (const t of tokens) {
    if (!t.address || !t.creation_timestamp || t.creation_timestamp > nowS + 60) continue;
    const chain: Chain = t.chain ?? "solana";
    for (const k of kunciKatalis(t)) {
      const kc = `${chain}${PEMISAH_CHAIN}${k}`;
      let m = perKunci.get(kc);
      if (!m) { m = new Map(); perKunci.set(kc, m); }
      if (!m.has(t.address)) m.set(t.address, t);
    }
  }
  const out: KlasterKatalis[] = [];
  for (const [kc, m] of perKunci) {
    const idx = kc.indexOf(PEMISAH_CHAIN);
    const chain = kc.slice(0, idx) as Chain;
    const kunci = kc.slice(idx + 1);
    const arr = [...m.values()].sort((a, b) => (a.creation_timestamp ?? 0) - (b.creation_timestamp ?? 0));
    let i = 0;
    while (i < arr.length) {
      const anchor = arr[i]!.creation_timestamp ?? 0;
      let j = i + 1;
      while (j < arr.length && (arr[j]!.creation_timestamp ?? 0) - anchor <= jendelaDtk) j++;
      const grup = arr.slice(i, j);
      if (grup.length >= minToken) {
        const pemimpin = grup.reduce((a, b) => {
          const va = Number(a.volume ?? 0), vb = Number(b.volume ?? 0);
          if (vb !== va) return vb > va ? b : a;
          return Number(b.holder_count ?? 0) > Number(a.holder_count ?? 0) ? b : a;
        });
        const cl: KlasterKatalis = {
          kunci, chain, n: grup.length, pertama: grup[0]!.creation_timestamp!, terakhir: grup[grup.length - 1]!.creation_timestamp!,
          token: grup, pemimpin,
        };
        if (kunci.startsWith("x:")) {
          const handle = kunci.slice(2, kunci.indexOf("/"));
          if (TOKOH.has(handle)) cl.tokoh = handle;
        }
        out.push(cl);
      }
      i = j;
    }
  }
  return out;
}

// ---------- pilihPemimpin: fungsi murni (studi 24 Sep) ---------------------------------------------------------

/** Holder di bawah ambang ini dianggap "pool anomali" untuk pemilihan PEMIMPIN klaster (pool baru/2-holder, ATH
 *  sering angka palsu — bukan launchpad dengan likuiditas nyata seperti pump.fun). */
export const HOLDER_ANOMALI_PEMIMPIN = 20;
/** Ambang tanda ⚠️ di kartu: holder sangat sedikit TAPI MC sudah tinggi (indikasi pool anomali, bukan pemenang asli). */
export const HOLDER_ANOMALI_KARTU = 10;
export const MC_ANOMALI_KARTU = 50_000;

export interface KandidatPemimpin { ca: string; launchpad: string | null; holder: number | null; lajuHolderPerMenit: number | null; volume: number | null }

/** FUNGSI MURNI: holder di bawah ambang → kemungkinan pool anomali (pool baru/2-holder), bukan launchpad likuid.
 *  holder null dianggap 0 (konservatif) — dipakai gerbang yang harus menolak bila data tidak ada. Untuk MEMBANDINGKAN
 *  kandidat pakai anomaliTerbukti (null ≠ anomali). */
export function poolAnomali(k: { holder: number | null }, ambangHolder = HOLDER_ANOMALI_PEMIMPIN): boolean {
  return (k.holder ?? 0) < ambangHolder;
}

/** FUNGSI MURNI (25 Sep): anomali TERBUKTI = holder DIKETAHUI dan < ambang. holder null (mis. baris cadangan
 *  GeckoTerminal yang tidak membawa holder) BUKAN bukti anomali — tanpa ini token besar dari cadangan (Jev Agents,
 *  vol $300–400K, holder tak diketahui) kalah dari tiruan GMGN berholder 21 hanya karena null dianggap 0. */
export function anomaliTerbukti(k: { holder: number | null }, ambangHolder = HOLDER_ANOMALI_PEMIMPIN): boolean {
  return k.holder !== null && k.holder < ambangHolder;
}

/** FUNGSI MURNI (v2, 24 Sep ±19:30): pilih pemimpin klaster — urutan (1) BUKAN pool anomali (holder >= ambang)
 *  diutamakan atas yang anomali, (2) HOLDER terbanyak, (3) volume tertinggi, (4) laju pertumbuhan holder/menit
 *  hanya pemecah seri terakhir (null/belum cukup data dianggap 0). Sebelum v2 laju dipakai sebagai pemecah seri
 *  UTAMA (setelah anomali) — akibatnya token ASLI yang sudah besar saat pertama terlihat (laju kecil, karena
 *  sudah bertumbuh sebelum terpantau) kalah dari tiruan kecil berlaju tinggi (fakta JIRACHI 24 Sep: token asli
 *  MC $851K/holder ribuan kalah dari tiruan MC $7-23K). Holder mentah jauh lebih tahan manipulasi jangka pendek.
 *
 *  Holder null (25 Sep, cadangan GeckoTerminal): (1) hanya anomali TERBUKTI (anomaliTerbukti) yang disingkirkan;
 *  (2) bila di kolam tersisa ada holder null, holder TIDAK bisa dibandingkan adil → volume jadi kunci utama (holder
 *  diketahui & laju hanya pemecah seri). Keputusan mode diambil per KOLAM (bukan per pasangan) supaya hasil tetap
 *  deterministik, tidak tergantung urutan input. Holder lengkap → urutan v2 persis seperti sebelumnya. */
export function pilihPemimpin<T extends KandidatPemimpin>(kandidat: T[]): T {
  const bukanAnom = kandidat.filter((k) => !anomaliTerbukti(k));
  const kolam = bukanAnom.length ? bukanAnom : kandidat;
  const holderLengkap = kolam.every((k) => k.holder !== null);
  return kolam.reduce((a, b) => {
    const volA = Number(a.volume ?? 0), volB = Number(b.volume ?? 0);
    if (holderLengkap) {
      const holderA = a.holder ?? 0, holderB = b.holder ?? 0;
      if (holderA !== holderB) return holderB > holderA ? b : a;
      if (volA !== volB) return volB > volA ? b : a;
    } else {
      if (volA !== volB) return volB > volA ? b : a;
      const holderA = a.holder ?? -1, holderB = b.holder ?? -1; // seri volume: holder diketahui > tidak diketahui
      if (holderA !== holderB) return holderB > holderA ? b : a;
    }
    const lajuA = a.lajuHolderPerMenit ?? 0, lajuB = b.lajuHolderPerMenit ?? 0;
    return lajuB > lajuA ? b : a;
  });
}

/** FUNGSI MURNI (v2): seperti pilihPemimpin, tapi TIDAK menurunkan pemimpin klaster yang sedang berjalan ke
 *  kandidat dengan holder < 50% holder pemimpin lama — mencegah pemimpin "berkedip" antar tick akibat data
 *  sesaat (mis. holder_terakhir belum sempat diperbarui). pemimpinLamaCa null (klaster baru) → ikuti pilihPemimpin
 *  biasa. Bila pemimpin lama sudah tidak ada di daftar kandidat (keluar dari jendela/cache), ikuti pilihan baru. */
export function pilihPemimpinStabil<T extends KandidatPemimpin>(kandidat: T[], pemimpinLamaCa: string | null): T {
  const pilihan = pilihPemimpin(kandidat);
  if (!pemimpinLamaCa || pilihan.ca === pemimpinLamaCa) return pilihan;
  const lama = kandidat.find((k) => k.ca === pemimpinLamaCa);
  if (!lama) return pilihan;
  // 25 Sep: penjaga 50% hanya bila holder KEDUANYA diketahui — pilihan ber-holder null (cadangan Gecko) dipilih
  // lewat volume (lihat pilihPemimpin), bukan terbukti < 50% holder lama.
  const holderLama = lama.holder ?? 0;
  if (holderLama > 0 && pilihan.holder !== null && pilihan.holder < holderLama * 0.5) return lama;
  return pilihan;
}

// ---------- np_katalis: gerbang pemicu otomatis (24 Sep, keputusan direktur) -----------------------------------

/** Umur maks longgar untuk gerbang keamanan keras np_katalis: pemimpin lahir dalam jendela klaster (≤ 30 mnt dari anchor),
 *  tapi tick bisa berjalan beberapa menit sesudahnya — 1 jam memberi ruang tanpa melonggarkan jendela 30 mnt di katalisTick. */
const UMUR_MAKS_GERBANG_NP_KATALIS_JAM = 1;

export interface KeputusanNpKatalis { masuk: boolean; alasan: string }
/** FUNGSI MURNI: gerbang otomatis pemimpin klaster → np_katalis. BUKAN pool anomali (holder >= HOLDER_ANOMALI_PEMIMPIN) DAN
 *  lolos gerbang keamanan keras riset (nilaiGerbangRisetNp; data keamanan UNKNOWN dianggap TIDAK lolos, alasan tercatat). */
export function nilaiPemicuNpKatalis(pemimpin: KandidatPemimpin, t: BarisRank, nowS: number): KeputusanNpKatalis {
  // 25 Sep: holder tidak diketahui (baris cadangan GeckoTerminal) → tidak masuk, alasan jujur (bukan "holder 0")
  if (pemimpin.holder === null) return { masuk: false, alasan: "holder tidak diketahui (sumber tanpa holder, mis. cadangan gecko)" };
  if (poolAnomali({ holder: pemimpin.holder })) return { masuk: false, alasan: `pool anomali (holder ${pemimpin.holder ?? 0} < ${HOLDER_ANOMALI_PEMIMPIN})` };
  const gr = nilaiGerbangRisetNp(t, nowS, UMUR_MAKS_GERBANG_NP_KATALIS_JAM);
  // P1 (Astra 20260924-1510/1711): nilaiGerbangRisetNp hanya menolak nilai buruk yang DIKETAHUI; kolom keamanan kosong lolos. Kontrak
  // PRAREG-NP-KATALIS: data keamanan UNKNOWN = TIDAK lolos untuk membuka posisi (antrean riset tetap boleh meneliti token UNKNOWN).
  const kosong = KOLOM_KEAMANAN_NP_KATALIS.filter((k) => t[k] === undefined || t[k] === null);
  const alasan = [...gr.alasan, ...(kosong.length ? [`keamanan UNKNOWN: ${kosong.join(",")}`] : [])];
  if (alasan.length) return { masuk: false, alasan: `gerbang riset: ${alasan.join("; ")}` };
  return { masuk: true, alasan: "otomatis: pemimpin klaster lolos gerbang" };
}
/** Kolom keamanan wajib DIKETAHUI untuk membuka posisi np_katalis (Solana; semua tersedia di baris rank GMGN). */
const KOLOM_KEAMANAN_NP_KATALIS = ["is_honeypot", "renounced_mint", "renounced_freeze_account", "is_wash_trading"] as const;

/** FUNGSI MURNI (P1 Astra 20260924-1711): ATH× SESUDAH deteksi. ATH GMGN = puncak sepanjang umur; puncak SEBELUM deteksi tidak boleh
 *  dihitung sebagai hasil. athAwal = ATH yang sudah diketahui saat deteksi (snapshot beku):
 *  - ATH kini > athAwal (toleransi 2 %) → puncak baru terjadi sesudah deteksi → athKini / mcDeteksi;
 *  - ATH tidak bertambah dan athAwal ≈ MC saat deteksi → token di puncaknya saat deteksi, tidak naik lagi → ≈ 1×;
 *  - ATH tidak bertambah dan athAwal > MC deteksi → puncak sesudah deteksi tidak diketahui (antara 1× dan athAwal/MC) → null (UNKNOWN);
 *  - athAwal null (tidak diketahui saat deteksi) → null; athAwal undefined = baris lama tanpa snapshot → perilaku lama (athKini / MC). */
export function athXSesudahDeteksi(athKini: number, athAwal: number | null | undefined, mcDeteksi: number): number | null {
  if (!(mcDeteksi > 0)) return null;
  if (athAwal === undefined) return athKini / mcDeteksi;
  if (athAwal === null || !(athAwal > 0)) return null;
  const TOL = 1.02;
  if (athKini > athAwal * TOL) return athKini / mcDeteksi;
  if (athAwal <= mcDeteksi * TOL) return Math.min(athKini, athAwal) / mcDeteksi;
  return null;
}

// ---------- katalisTick: job 60 dtk -----------------------------------------------------------------------------

interface BarisKatalisToken {
  ca: string; kunci: string; simbol: string | null; lahir: number | null; pertama_terlihat: number;
  mc_saat_deteksi: number | null; volume: number | null; holder_awal: number | null; holder_terakhir: number | null;
  dicek_pada: number | null; twitter: string | null; launchpad: string | null; creator: string | null; klaster_id: number | null;
  chain: string;
}
interface BarisKatalisKlaster {
  id: number; kunci: string; pertama_pada: number; terdeteksi_pada: number; diperbarui_pada: number; n_token: number;
  tokoh: string | null; pemimpin_ca: string | null; pemimpin_mc: number | null; token_json: string; kartu_terkirim: number;
  kartu_terkirim_pada: number | null;
  riset_ditambah_pada: number | null; hasil_json: string | null;
  np_katalis_status: string | null; np_katalis_alasan: string | null; np_katalis_pada: number | null;
  chain: string;
  /** migrasi 170: snapshot BEKU saat deteksi (NULL untuk baris sebelum 4 Okt 2026) */
  pemimpin_awal_ca?: string | null; pemimpin_awal_mc?: number | null; token_awal_json?: string | null; np_katalis_ca?: string | null;
}
/** Token saat deteksi + MC puncak sepanjang umur yang diketahui SAAT ITU (athAwal) — dasar label tanpa ATH pra-deteksi. */
type TokenAwal = TokenRingkas & { athAwal?: number | null };
export interface TokenRingkas { ca: string; symbol: string; mc: number | null; volume: number | null; holder: number | null; lahir: number; launchpad: string | null }

/** FUNGSI MURNI (v2): gabungkan token yang sudah tercatat di klaster (lintas tick, bisa lebih tua dari jendela cache
 *  60 mnt) dengan token terbaru dari tick ini — dedupe per ca, data tick ini menang bila sama. Dipakai supaya
 *  n_token = jumlah token UNIK sepanjang umur klaster (hingga KLASTER_AKTIF_MS), bukan cuma jendela cache terakhir
 *  (akar bug 24 Sep: klasterKatalis berjangkar pada token pertama dalam cache 60 mnt → tiruan terus lahir → jendela
 *  bergeser → "klaster baru" tiap tick, 9 baris sym:JIRACHI dalam ~1 jam). */
export function gabungTokenKlaster(lama: TokenRingkas[], baru: TokenRingkas[]): TokenRingkas[] {
  const peta = new Map<string, TokenRingkas>(lama.map((t) => [t.ca, t]));
  for (const t of baru) peta.set(t.ca, t);
  return [...peta.values()].sort((a, b) => a.lahir - b.lahir);
}

/** Laju pertumbuhan holder/menit dari satu baris cache katalis_token (null bila data < 1 menit — belum cukup ukur). */
function lajuHolder(r: Pick<BarisKatalisToken, "holder_awal" | "holder_terakhir" | "pertama_terlihat" | "dicek_pada">): number | null {
  if (r.holder_awal === null || r.holder_terakhir === null || r.dicek_pada === null) return null;
  const menit = (r.dicek_pada - r.pertama_terlihat) / 60_000;
  if (menit < 1) return null;
  return (r.holder_terakhir - r.holder_awal) / menit;
}

export interface DepsKatalis {
  /** rank chain sol, HANYA order_by=creation_timestamp (24 Sep malam: kurangi beban, satu panggilan/chain/tick — lihat ambilRankKatalisChain). */
  ambilRank: () => Promise<{ rank: BarisRank[]; galat: string | null }>;
  /** rank chain bsc (24 Sep malam, katalis multi-chain) — opsional, dibaca tiap 2 tick (±120 dtk) oleh katalisTick. */
  ambilRankBsc?: () => Promise<{ rank: BarisRank[]; galat: string | null }>;
  /** CADANGAN (25 Sep): GeckoTerminal new_pools — dipanggil HANYA bila rank GMGN chain itu gagal/ditahan/kosong,
   *  maks 1×/chain/tick (bsc tetap ikut cadence 2 tick). Baris tanpa holder/twitter (null, tidak dikarang). */
  ambilRankCadangan?: (chain: "solana" | "bsc") => Promise<{ rank: BarisRank[]; galat: string | null }>;
  kirimKartu: (teks: string) => void;
  tambahRiset: (ca: string) => Promise<{ ok: boolean; pesan: string }>;
  infoToken: (ca: string, chain?: Chain) => Promise<{ price: number | null; mcap: number | null; athPrice: number | null } | null>;
  /** np_katalis (24 Sep): buka posisi paper pada pemimpin klaster — harga = quote Jupiter nyata (bukaPosisiKatalis). */
  bukaNpKatalis: (ca: string, padaMs: number, akhir: boolean) => Promise<"masuk" | "quote_gagal" | "rekening" | "ada">;
  /** (29 Sep) penulis tweet sumber pemimpin (fxtwitter, cache tweet_penulis) — opsional; tanpa ini kartu & F1 dilewati. */
  penulisTweet?: (url: string) => Promise<PenulisTweet | null>;
  /** (29 Sep) arm paper np_katalis_f1 — dibuka pada tick yang sama bila np_katalis masuk DAN F1 lolos. */
  bukaNpKatalisF1?: (ca: string, padaMs: number) => Promise<"masuk" | "quote_gagal" | "rekening" | "ada">;
}

/** Rank GMGN untuk katalis: HANYA order_by=creation_timestamp, satu panggilan per chain per tick (24 Sep malam —
 *  sebelumnya katalis memakai risetNp.ambilRank() yang memanggil DUA order (volume + creation_timestamp) untuk sol
 *  saja; itu untuk radar riset-np, bukan katalis). cacheKey (tanpa timestamp/client_id) → berbagi cache 60 dtk
 *  dengan panggilan creation_timestamp/chain=sol milik risetNp.ambilRank() bila params sama persis. */
// 28 Sep 2026: pemimpin KOYUKI (EhxGFdrH…, Meteora, 05:44 → $932K dalam 40 mnt) tak pernah masuk radar: 100 token TERBARU per menit
// tidak menutup laju lahir token Solana. Tambahan: rank urut VOLUME 1 j tiap 5 mnt (sama dengan params riset-np → berbagi cache),
// +0,2 panggilan GMGN/mnt. Token yang sedang meledak bertahan lama di urutan volume.
let volumeSolTerakhir = 0;
const JEDA_VOLUME_MS = 5 * 60_000;
async function ambilRankKatalisChain(chainPath: "sol" | "bsc"): Promise<{ rank: BarisRank[]; galat: string | null }> {
  const dasar = await ambilRankKatalisUrut(chainPath, "creation_timestamp");
  if (chainPath !== "sol" || Date.now() - volumeSolTerakhir < JEDA_VOLUME_MS || rankDitahan()) return dasar;
  volumeSolTerakhir = Date.now();
  const vol = await ambilRankKatalisUrut("sol", "volume");
  const unik = new Map<string, BarisRank>();
  for (const t of [...dasar.rank, ...vol.rank]) if (!unik.has(t.address)) unik.set(t.address, t);
  return { rank: [...unik.values()], galat: dasar.galat ?? (unik.size ? null : vol.galat) };
}
async function ambilRankKatalisUrut(chainPath: "sol" | "bsc", orderBy: "creation_timestamp" | "volume"): Promise<{ rank: BarisRank[]; galat: string | null }> {
  const key = kunciOpenApi();
  if (!key) return { rank: [], galat: "tanpa kunci GMGN" };
  if (rankDitahan()) return { rank: [], galat: "rank ditahan (401/403)" };
  const params = { chain: chainPath, interval: "1h", order_by: orderBy, direction: "desc", limit: 100 };
  const url = buildUrl("/v1/market/rank", params);
  try {
    const res = await getJson<{ code?: number; data?: { code?: number; data?: { rank?: BarisRank[] }; rank?: BarisRank[] } }>(url, {
      cacheTtlMs: 60_000, cacheKey: cacheKeyRank(params), retries: 0, timeoutMs: 15_000, headers: { "X-APIKEY": key },
    });
    catatRankSukses();
    if (res.code !== 0) return { rank: [], galat: `${chainPath}: code ${res.code}` };
    const rank = res.data?.data?.rank ?? res.data?.rank;
    if (!Array.isArray(rank)) return { rank: [], galat: `${chainPath}: bentuk respons` };
    return { rank: rank.filter((t) => typeof t.address === "string" && t.address), galat: null };
  } catch (err) {
    if (is401Atau403(err)) tahanRank();
    return { rank: [], galat: `${chainPath}: ${String(err).slice(0, 80)}` };
  }
}

// ---------- cadangan GeckoTerminal new_pools (25 Sep 2026) -----------------------------------------------------
// Fakta 25 Sep: rank GMGN ditahan 401/403 sebanyak 222× → radar buta; dua token "Jev Agents" terbesar (Solana,
// Meteora, vol $300–400K) tidak tertangkap. Cadangan GRATIS tanpa kunci: /networks/<net>/new_pools?include=base_token
// (20 pool terbaru lintas DEX, termasuk pump.fun & Meteora). Lewat getJson → token-bucket host api.geckoterminal.com
// yang DIPAKAI BERSAMA semua konsumen Gecko (util/http.ts), jadi tidak menambah risiko 429 di luar antrean itu.

interface GtPoolBaru {
  id?: string;
  type?: string;
  attributes?: {
    name?: string; pool_created_at?: string; base_token_price_usd?: string | null; fdv_usd?: string | null; market_cap_usd?: string | null;
    volume_usd?: { h1?: string | null; h24?: string | null };
  };
  relationships?: { base_token?: { data?: { id?: string } }; dex?: { data?: { id?: string } } };
}
interface GtTokenSertaan { id?: string; type?: string; attributes?: { address?: string; name?: string; symbol?: string } }
export interface JawabanGeckoPoolBaru { data?: GtPoolBaru[]; included?: GtTokenSertaan[] }

const NET_GECKO: Record<"solana" | "bsc", string> = { solana: "solana", bsc: "bsc" };
/** Aset quote (SOL/WBNB/stablecoin) — pool tempat aset ini tercatat sebagai base bukan token baru. */
const ALAMAT_QUOTE = new Set([
  "So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
  "0xe9e7cea3dedca5984780bafc599bd69add087d56",
]);

const angkaAtauKosong = (v: string | null | undefined): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

/** FUNGSI MURNI: petakan jawaban GeckoTerminal new_pools → BarisRank untuk katalis. address/symbol/name dari token
 *  base (included, cadangan: id relasi & nama pool "SYM / SOL"); creation_timestamp = pool_created_at (≈ lahir untuk
 *  pool launchpad; pool migrasi/graduasi lebih lambat dari lahir asli); market_cap = market_cap_usd ?? fdv_usd;
 *  volume = volume h1 ?? h24 (setara interval 1h rank GMGN); launchpad_platform = "gecko:<dex>" (penanda SUMBER yang
 *  ikut tersimpan di katalis_token.launchpad & tampil di kartu); sumber = "gecko". holder_count/twitter/website
 *  TIDAK diisi (Gecko tidak membawanya) — dibiarkan kosong, bukan 0. Satu token dengan banyak pool → pool TERTUA. */
export function barisRankDariGeckoPoolBaru(j: JawabanGeckoPoolBaru, chain: "solana" | "bsc"): BarisRank[] {
  const net = NET_GECKO[chain];
  const tokenById = new Map<string, GtTokenSertaan>();
  for (const t of j.included ?? []) if (t.id && (t.type === undefined || t.type === "token")) tokenById.set(t.id, t);
  const perAlamat = new Map<string, BarisRank>();
  for (const p of j.data ?? []) {
    const a = p.attributes;
    const idBase = p.relationships?.base_token?.data?.id ?? "";
    if (!a || !idBase) continue;
    const tk = tokenById.get(idBase)?.attributes;
    const address = tk?.address || (idBase.startsWith(`${net}_`) ? idBase.slice(net.length + 1) : "");
    if (!address || ALAMAT_QUOTE.has(address) || ALAMAT_QUOTE.has(address.toLowerCase())) continue;
    const lahirMs = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
    if (!Number.isFinite(lahirMs)) continue;
    const symbol = tk?.symbol || a.name?.split("/")[0]?.trim() || undefined;
    const baris: BarisRank = {
      chain, address, symbol, name: tk?.name || undefined, creation_timestamp: Math.floor(lahirMs / 1000),
      price: angkaAtauKosong(a.base_token_price_usd), market_cap: angkaAtauKosong(a.market_cap_usd) ?? angkaAtauKosong(a.fdv_usd),
      volume: angkaAtauKosong(a.volume_usd?.h1) ?? angkaAtauKosong(a.volume_usd?.h24),
      launchpad_platform: `gecko:${p.relationships?.dex?.data?.id ?? "?"}`, sumber: "gecko",
    };
    const ada = perAlamat.get(address);
    if (!ada || (baris.creation_timestamp ?? 0) < (ada.creation_timestamp ?? 0)) perAlamat.set(address, baris);
  }
  return [...perAlamat.values()];
}

/** Satu permintaan new_pools per chain (cache 55 dtk → maks 1 permintaan jaringan/chain/tick 60 dtk; retries 0 →
 *  429 tidak menunggu ulang di dalam tick). Galat dikembalikan, tidak dilempar. */
async function ambilCadanganGecko(chain: "solana" | "bsc"): Promise<{ rank: BarisRank[]; galat: string | null }> {
  const url = `https://api.geckoterminal.com/api/v2/networks/${NET_GECKO[chain]}/new_pools?page=1&include=base_token`;
  try {
    const j = await getJson<JawabanGeckoPoolBaru>(url, { cacheTtlMs: 55_000, retries: 0, timeoutMs: 15_000 });
    return { rank: barisRankDariGeckoPoolBaru(j, chain), galat: null };
  } catch (err) {
    return { rank: [], galat: `gecko ${chain}: ${String(err).slice(0, 80)}` };
  }
}

const DEPS_TAMBAH_NP_ASLI: DepsTambahNp = {
  info: async (ca) => (await fetchTokenInfo("solana", ca, 0))?.raw ?? null,
  // pola sama dengan alat/riset-np.ts CLI `tambah`: /v1/token/security langsung (tambahTokenNp butuh field mentah, bukan SecurityReport terurai)
  keamanan: async (ca) => {
    const k = kunciOpenApi();
    if (!k) return null;
    const j = await getJson<{ code?: number; data?: Record<string, unknown> }>(
      buildUrl("/v1/token/security", { chain: "sol", address: ca }), { retries: 0, timeoutMs: 15_000, headers: { "X-APIKEY": k } },
    );
    return j.code === 0 ? j.data ?? null : null;
  },
};

export const DEPS_KATALIS_ASLI: DepsKatalis = {
  ambilRank: () => ambilRankKatalisChain("sol"),
  ambilRankBsc: () => ambilRankKatalisChain("bsc"),
  ambilRankCadangan: (chain) => ambilCadanganGecko(chain),
  kirimKartu: (teks) => notifyPipa("forensik", teks),
  tambahRiset: (ca) => tambahTokenNp(ca, "katalis", DEPS_TAMBAH_NP_ASLI),
  infoToken: async (ca, chain) => {
    const info = await fetchTokenInfo(chain ?? "solana", ca, 300_000);
    return info ? { price: info.price, mcap: info.mcap, athPrice: info.athPrice } : null;
  },
  bukaNpKatalis: (ca, padaMs, akhir) => bukaPosisiKatalis(ca, padaMs, undefined, akhir),
  penulisTweet: (url) => ambilPenulisTweet(url),
  bukaNpKatalisF1: (ca, padaMs) => bukaPosisiKatalisF1(ca, padaMs),
};

const JENDELA_KLASTER_DTK = 1800;
const MIN_TOKEN_KLASTER = 3;
const MAKS_RISET_PER_JAM = 3;
const MAKS_LABEL_PER_TICK = 20;
const UMUR_LABEL_MS = 6 * 3_600_000;
const CAKUPAN_TOKEN_MS = 60 * 60_000; // gabung token katalis_token 60 mnt terakhir supaya klaster terbentuk lintas tick

// v2 (24 Sep ±19:30, perbaikan banjir kartu JIRACHI — lihat docs/riset/PRAREG-NP-KATALIS.md):
// satu baris klaster aktif per kunci selagi diperbarui_pada <= KLASTER_AKTIF_MS lalu (bukan anchor-window bergeser).
const KLASTER_AKTIF_MS = 6 * 3_600_000;
const NAIK_MIN_KARTU = 3; // n_token harus naik >= ini sejak kartu terakhir kunci itu untuk kirim kartu lagi
const JEDA_KARTU_MS = 30 * 60_000; // & jeda >= ini sejak kartu terakhir kunci itu
const MAKS_KARTU_KATALIS_PER_JAM = 8; // batas global, lintas semua klaster (katalis_kartu_log)

// ARM PAPER np_katalis (24 Sep 2026, keputusan direktur): saklar tunduk pada risetNp.aktif (gate katalisTick di bawah).
export const NP_KATALIS_AKTIF = true;
const MAKS_NP_KATALIS_PER_JAM = 4;
const JENDELA_NP_KATALIS_MS = 30 * 60_000;

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmtMc = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const fmtLaju = (v: number | null): string => (v === null ? "?" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}/mnt`);

/** v2: dibangun dari token GABUNGAN (gabungTokenKlaster, seumur klaster hingga KLASTER_AKTIF_MS) — bukan cuma
 *  cl.token (jendela cache 60 mnt) — supaya angka "n token" di kartu konsisten dengan n_token yang disimpan.
 *  Multi-chain (24 Sep malam): label chain di judul + tautan gmgn.ai/<chain>/token/<ca> per baris token — CA BSC
 *  ditampilkan penuh sama seperti Solana (tidak dipotong). */
function susunKartuKatalis(kunci: string, chain: Chain, tokoh: string | null, pertamaMs: number, tokenGabungan: TokenRingkas[],
  pemimpinCa: string, statByCa: Map<string, BarisKatalisToken>, nowMs: number, barisPenulisTweet: string | null = null): string {
  const menit = Math.max(0, Math.round((nowMs - pertamaMs) / 60_000));
  const top5 = [...tokenGabungan].sort((a, b) => Number(b.volume ?? 0) - Number(a.volume ?? 0)).slice(0, 5);
  const labelChain = chain === "solana" ? "" : ` [${chain.toUpperCase()}]`;
  const baris = [
    `⚡ <b>KATALIS</b>${labelChain}: ${esc(kunci)} — ${tokenGabungan.length} token dalam ${menit} mnt${tokoh ? ` · dari @${esc(tokoh)}` : ""}`,
    ...top5.map((t) => {
      const st = statByCa.get(t.ca);
      const holder = st?.holder_terakhir ?? t.holder ?? null;
      const laju = st ? lajuHolder(st) : null;
      const umurMnt = Math.max(0, Math.round((nowMs - t.lahir) / 60_000));
      const anom = holder !== null && holder < HOLDER_ANOMALI_KARTU && Number(t.mc ?? 0) > MC_ANOMALI_KARTU ? " ⚠️ pool anomali" : "";
      const mahkota = t.ca === pemimpinCa ? "👑 " : "";
      return `${mahkota}$${esc(t.symbol)} · MC ${fmtMc(t.mc)} · vol ${fmtMc(t.volume)} · holder ${holder ?? "?"} (${fmtLaju(laju)}) · umur ${umurMnt} mnt · ${esc(t.launchpad ?? "?")}${anom} · <code>${t.ca}</code>\nhttps://gmgn.ai/${gmgnPath(chain)}/token/${REF_GMGN}_${t.ca}`;
    }),
    ...(barisPenulisTweet ? [barisPenulisTweet] : []),
    `<i>DATA, bukan saran beli.</i>`,
  ];
  return baris.join("\n");
}

/** Job katalis (60 dtk): ambil rank (cache 60 dtk risetNp), cache token relevan (katalis_token), deteksi/GABUNGKAN
 *  klaster (katalis_klaster — v2: SATU baris aktif per kunci selama <= 6 jam, bukan anchor-window baru tiap tick),
 *  kirim kartu untuk klaster BARU atau yang n_token-nya naik >= 3 DAN jeda >= 30 mnt sejak kartu terakhir kunci itu
 *  (maks 8 kartu katalis/jam total), antre pemimpin ke riset Claude (maks 3/jam), buka np_katalis OTOMATIS pada
 *  pemimpin klaster ≤ 30 mnt yang lolos gerbang (maks 4/jam, keputusan sekali per klaster — lihat
 *  nilaiPemicuNpKatalis), dan label hasil klaster berumur >= 6 jam (maks 20 permintaan GMGN/tick). */
// Hitung tick produksi (rankUji tidak menaikkan ini — dipakai HANYA untuk atur cadence baca rank bsc tiap 2 tick).
let tickHitungKatalis = 0;

export async function katalisTick(nowMs = Date.now(), deps: DepsKatalis = DEPS_KATALIS_ASLI, rankUji?: BarisRank[]):
  Promise<{ klasterBaru: number; klasterNaik: number; kartu: number; riset: number; dilabel: number; npKatalisMasuk: number; npKatalisLewat: number }> {
  const out = { klasterBaru: 0, klasterNaik: 0, kartu: 0, riset: 0, dilabel: 0, npKatalisMasuk: 0, npKatalisLewat: 0 };
  if (!getConfig().risetNp.aktif) return out;
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);

  let rank: BarisRank[] = [];
  let galat: string | null = null;
  if (rankUji) {
    rank = rankUji;
  } else {
    tickHitungKatalis++;
    const tambahGalat = (g: string): void => { galat = galat ? `${galat}; ${g}` : g; };
    // CADANGAN GeckoTerminal (25 Sep): HANYA bila rank GMGN chain itu gagal/ditahan/kosong; tidak ada panggilan GMGN tambahan.
    const pakaiCadangan = async (chain: "solana" | "bsc", sebab: string): Promise<void> => {
      if (!deps.ambilRankCadangan) return;
      try {
        const { rank: rG, galat: gG } = await deps.ambilRankCadangan(chain);
        rank.push(...rG.map((t) => ({ ...t, chain: chain as Chain, sumber: "gecko" })));
        if (gG) tambahGalat(`cadangan ${gG}`);
        else logger.info(`katalis: rank GMGN ${chain} tidak tersedia (${sebab.slice(0, 60)}) — cadangan GeckoTerminal new_pools: ${rG.length} token`);
      } catch (err) { tambahGalat(`cadangan gecko ${chain}: ${String(err).slice(0, 80)}`); }
    };
    let gSol: string | null = null;
    let nSol = 0;
    try {
      const hasilSol = await deps.ambilRank();
      gSol = hasilSol.galat;
      nSol = hasilSol.rank.length;
      // GMGN rank membawa field chain "sol" → normalisasi ke "solana" (25 Sep: klaster sesudah 23:01 tercatat "sol", terpisah dari klaster
      // lama "solana" dan tidak memicu np_katalis yang hanya untuk "solana").
      rank.push(...hasilSol.rank.map((t) => ({ ...t, chain: "solana" as Chain })));
    } catch (err) { gSol = String(err).slice(0, 160); }
    if (gSol) tambahGalat(gSol);
    if (gSol || nSol === 0) await pakaiCadangan("solana", gSol ?? "rank kosong");
    // BSC (24 Sep malam, katalis multi-chain): dibaca tiap 2 tick (±120 dtk) — beban lebih ringan, sol tetap tiap tick.
    if (deps.ambilRankBsc && tickHitungKatalis % 2 === 0) {
      let gBsc: string | null = null;
      let nBsc = 0;
      try {
        const hasilBsc = await deps.ambilRankBsc();
        gBsc = hasilBsc.galat;
        nBsc = hasilBsc.rank.length;
        rank.push(...hasilBsc.rank.map((t) => ({ ...t, chain: "bsc" as Chain })));
        if (gBsc) tambahGalat(gBsc);
      } catch (err) { gBsc = String(err).slice(0, 120); logger.debug(`katalis: ambil rank bsc gagal — ${gBsc}`); }
      if (gBsc || nBsc === 0) await pakaiCadangan("bsc", gBsc ?? "rank kosong");
    }
  }
  if (galat) logger.warn(`katalis: ambil rank gagal — ${galat}`);

  // 1) cache/upsert token relevan (punya >= 1 kunci katalis) — holder_terakhir/volume/dicek_pada diperbarui tiap tick
  const adaToken = db.prepare("SELECT ca FROM katalis_token WHERE ca = ?");
  const tambahToken = db.prepare(`INSERT INTO katalis_token (ca, kunci, simbol, lahir, pertama_terlihat, mc_saat_deteksi, volume, holder_awal, holder_terakhir, dicek_pada, twitter, launchpad, creator, chain)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  // COALESCE (25 Sep): baris cadangan Gecko tanpa holder/volume TIDAK boleh menimpa holder GMGN yang sudah diketahui dengan null.
  const perbaruiToken = db.prepare(`UPDATE katalis_token SET holder_terakhir = COALESCE(?, holder_terakhir), volume = COALESCE(?, volume), dicek_pada = ? WHERE ca = ?`);
  for (const t of rank) {
    if (!t.address || !t.creation_timestamp) continue;
    const kunci = kunciKatalis(t);
    if (!kunci.length) continue;
    if (adaToken.get(t.address)) { perbaruiToken.run(t.holder_count ?? null, t.volume ?? null, nowMs, t.address); continue; }
    tambahToken.run(t.address, kunci.join(","), String(t.symbol ?? "") || null, t.creation_timestamp * 1000, nowMs, t.market_cap ?? null, t.volume ?? null,
      t.holder_count ?? null, t.holder_count ?? null, nowMs, urlStatusDariToken(t), String(t.launchpad_platform ?? t.launchpad ?? "") || null, String(t.creator ?? "") || null,
      t.chain ?? "solana");
  }

  // 2) gabungkan token tick ini + cache 60 mnt terakhir (lintas tick) → rekonstruksi BarisRank minimal untuk cache-only
  const cacheRows = db.prepare("SELECT * FROM katalis_token WHERE lahir > ?").all(nowMs - CAKUPAN_TOKEN_MS) as BarisKatalisToken[];
  const statByCa = new Map<string, BarisKatalisToken>(cacheRows.map((r) => [r.ca, r]));
  const gabungan = new Map<string, BarisRank>();
  for (const t of rank) if (t.address) gabungan.set(t.address, t);
  for (const r of cacheRows) {
    if (gabungan.has(r.ca)) continue;
    gabungan.set(r.ca, {
      address: r.ca, symbol: r.simbol ?? undefined, creation_timestamp: r.lahir ? Math.floor(r.lahir / 1000) : undefined,
      volume: r.volume ?? undefined, holder_count: r.holder_terakhir ?? undefined, twitter_username: r.twitter ?? undefined,
      market_cap: r.mc_saat_deteksi ?? undefined, launchpad_platform: r.launchpad ?? undefined, creator: r.creator ?? undefined,
      chain: (r.chain as Chain) ?? "solana",
    });
  }

  // 3) deteksi klaster (>= 3 token berbeda dalam 30 mnt, per simbol atau per URL status X)
  const klaster = klasterKatalis([...gabungan.values()], nowS, JENDELA_KLASTER_DTK, MIN_TOKEN_KLASTER);

  // v2: SATU baris klaster AKTIF per kunci — cari kunci sama yang diperbarui_pada <= KLASTER_AKTIF_MS lalu, GABUNGKAN
  // ke situ, jangan buat baris baru (akar bug 24 Sep: anchor-window bergeser tiap kali tiruan lahir → kunci sama
  // tapi pertama_pada beda → dianggap klaster "baru" → 9 baris sym:JIRACHI dalam ~1 jam, tiap baris kirim kartu).
  // chain masuk filter (24 Sep malam): klaster sol & bsc dengan kunci sama (mis. sym:PEPE) TIDAK boleh gabung.
  const cariAktif = db.prepare("SELECT * FROM katalis_klaster WHERE kunci = ? AND chain = ? AND diperbarui_pada > ? ORDER BY diperbarui_pada DESC LIMIT 1");
  const sisip = db.prepare(`INSERT OR IGNORE INTO katalis_klaster (kunci, chain, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, tokoh, pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim,
      pemimpin_awal_ca, pemimpin_awal_mc, token_awal_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`);
  const perbarui = db.prepare(`UPDATE katalis_klaster SET diperbarui_pada = ?, n_token = ?, tokoh = ?, pemimpin_ca = ?, pemimpin_mc = ?, token_json = ? WHERE id = ?`);
  const tandaiKartu = db.prepare("UPDATE katalis_klaster SET kartu_terkirim = ?, kartu_terkirim_pada = ? WHERE id = ?");
  const catatKartuLog = db.prepare("INSERT INTO katalis_kartu_log (klaster_id, pada) VALUES (?, ?)");
  const tandaiRiset = db.prepare("UPDATE katalis_klaster SET riset_ditambah_pada = ? WHERE id = ?");
  const tautkanToken = db.prepare("UPDATE katalis_token SET klaster_id = ? WHERE ca = ?");
  const tandaiNpKatalis = db.prepare("UPDATE katalis_klaster SET np_katalis_status = ?, np_katalis_alasan = ?, np_katalis_pada = ? WHERE id = ?");
  const tandaiNpKatalisCa = db.prepare("UPDATE katalis_klaster SET np_katalis_ca = ? WHERE id = ?");
  const adaPosisiNpKatalis = db.prepare("SELECT 1 FROM riset_np_kertas WHERE arm = 'np_katalis' AND ca = ?");
  const tandaiF1 = db.prepare("UPDATE katalis_klaster SET f1_status = ?, f1_alasan = ? WHERE id = ?");

  let risetJamIni = (db.prepare("SELECT count(*) n FROM katalis_klaster WHERE riset_ditambah_pada > ?").get(nowMs - 3_600_000) as { n: number }).n;
  let npKatalisJamIni = (db.prepare("SELECT count(*) n FROM riset_np_kertas WHERE arm = 'np_katalis' AND masuk_pada > ?").get(nowMs - 3_600_000) as { n: number }).n;
  let kartuJamIni = (db.prepare("SELECT count(*) n FROM katalis_kartu_log WHERE pada > ?").get(nowMs - 3_600_000) as { n: number }).n;

  for (const cl of klaster) {
    const tokenBaru: TokenRingkas[] = cl.token.map((t) => ({
      ca: t.address, symbol: String(t.symbol ?? "?"), mc: t.market_cap ?? null, volume: t.volume ?? null,
      holder: (t.address ? statByCa.get(t.address)?.holder_terakhir : undefined) ?? t.holder_count ?? null,
      lahir: (t.creation_timestamp ?? 0) * 1000, launchpad: String(t.launchpad_platform ?? t.launchpad ?? "") || null,
    }));

    const lama = cariAktif.get(cl.kunci, cl.chain, nowMs - KLASTER_AKTIF_MS) as BarisKatalisKlaster | undefined;
    const tokenLama: TokenRingkas[] = lama ? (JSON.parse(lama.token_json) as TokenRingkas[]) : [];
    const tokenGabungan = gabungTokenKlaster(tokenLama, tokenBaru);
    const pertamaMs = lama ? lama.pertama_pada : cl.pertama * 1000; // stabil: TIDAK berubah lagi begitu klaster tercatat
    const tokoh = lama?.tokoh ?? cl.tokoh ?? null;

    // data terkini (holder/volume) untuk SELURUH anggota gabungan, termasuk yang sudah keluar dari jendela cache
    // 60 mnt (statByCa) tapi tetap diperbarui di katalis_token selama masih muncul di rank GMGN (langkah 1 di atas
    // tidak dibatasi umur) — supaya token asli lama seperti JIRACHI HMD6LV9… tetap punya holder segar saat dinilai.
    const caGabungan = tokenGabungan.map((t) => t.ca);
    const statGabungan = caGabungan.length
      ? (db.prepare(`SELECT * FROM katalis_token WHERE ca IN (${caGabungan.map(() => "?").join(",")})`).all(...caGabungan) as BarisKatalisToken[])
      : [];
    const statGabunganByCa = new Map(statGabungan.map((r) => [r.ca, r]));

    const kandidat: KandidatPemimpin[] = tokenGabungan.map((t) => {
      const st = statGabunganByCa.get(t.ca);
      return { ca: t.ca, launchpad: st?.launchpad ?? t.launchpad, holder: st?.holder_terakhir ?? t.holder, lajuHolderPerMenit: st ? lajuHolder(st) : null, volume: st?.volume ?? t.volume };
    });
    const pilihan = pilihPemimpinStabil(kandidat, lama?.pemimpin_ca ?? null);
    const pemimpinRingkas = tokenGabungan.find((t) => t.ca === pilihan.ca) ?? tokenGabungan[0]!;
    // BarisRank untuk gerbang keamanan (nilaiPemicuNpKatalis) — dari rank/cache tick ini bila tersedia, fallback minimal dari data gabungan
    const pemimpinBarisRank: BarisRank = gabungan.get(pilihan.ca) ?? {
      address: pemimpinRingkas.ca, symbol: pemimpinRingkas.symbol, creation_timestamp: Math.floor(pemimpinRingkas.lahir / 1000),
      market_cap: pemimpinRingkas.mc ?? undefined, volume: pemimpinRingkas.volume ?? undefined, holder_count: pemimpinRingkas.holder ?? undefined,
      launchpad_platform: pemimpinRingkas.launchpad ?? undefined,
    };

    let id: number;
    let baru: boolean;
    if (!lama) {
      // snapshot BEKU saat deteksi (migrasi 170) — label 6 j & atribusi tidak boleh memakai pemimpin/MC yang diperbarui sesudahnya
      const tokenAwal: TokenAwal[] = tokenGabungan.map((t) => ({ ...t, athAwal: gabungan.get(t.ca)?.history_highest_market_cap ?? null }));
      const r = sisip.run(cl.kunci, cl.chain, pertamaMs, nowMs, nowMs, tokenGabungan.length, tokoh, pemimpinRingkas.ca, pemimpinRingkas.mc, JSON.stringify(tokenGabungan),
        pemimpinRingkas.ca, pemimpinRingkas.mc, JSON.stringify(tokenAwal));
      // bentrok UNIQUE (kunci, pertama_pada) lintas chain (nyaris mustahil) → lewati klaster ini saja, tick tetap jalan
      if (r.changes === 0) { logger.warn(`katalis: klaster ${cl.chain} ${cl.kunci} bentrok UNIQUE — dilewati`); continue; }
      id = Number(r.lastInsertRowid);
      baru = true;
    } else {
      id = lama.id;
      baru = false;
      perbarui.run(nowMs, tokenGabungan.length, tokoh, pemimpinRingkas.ca, pemimpinRingkas.mc, JSON.stringify(tokenGabungan), id);
    }
    for (const t of tokenGabungan) tautkanToken.run(id, t.ca);

    // (29 Sep, "kejar cara fundamental dulu") penulis tweet sumber pemimpin — diambil malas (hanya bila keputusan np/kartu butuh), cache per tweet.
    const urlTweetPemimpin = statGabunganByCa.get(pemimpinRingkas.ca)?.twitter ?? null;
    let penulis: PenulisTweet | null | undefined;
    let f1: NilaiF1 | null = null;
    const muatPenulis = async (): Promise<PenulisTweet | null> => {
      if (penulis === undefined) penulis = deps.penulisTweet && urlTweetPemimpin ? await deps.penulisTweet(urlTweetPemimpin).catch(() => null) : null;
      return penulis;
    };

    // np_katalis (24 Sep, keputusan direktur; v2 24 Sep ±19:30 — alasan diawali "v2:" supaya laporan bisa memisahkan
    // keputusan sebelum/sesudah perbaikan): keputusan SEKALI per klaster, tidak dievaluasi ulang begitu status terisi.
    if (NP_KATALIS_AKTIF && (lama?.np_katalis_status ?? null) === null) {
      const lewat = (alasan: string): void => { tandaiNpKatalis.run("lewat", `v2: ${alasan}`, nowMs, id); out.npKatalisLewat++; };
      const umurKlasterMs = nowMs - pertamaMs;
      if (cl.chain !== "solana") {
        // np_katalis TETAP hanya Solana (quote Jupiter, bukaPosisiKatalis) — BSC dicatat lewat supaya penyebut
        // (masuk+lewat) tetap terukur, TANPA mencoba buka posisi/gerbang keamanan (belum ada jalur paper bsc).
        lewat(`chain ${cl.chain} belum ada paper`);
      } else if (umurKlasterMs > JENDELA_NP_KATALIS_MS) {
        lewat(`klaster > 30 mnt (${Math.round(umurKlasterMs / 60_000)} mnt)`);
      } else {
        const putus = nilaiPemicuNpKatalis(pilihan, pemimpinBarisRank, nowS);
        if (!putus.masuk) {
          lewat(putus.alasan);
        } else if (npKatalisJamIni >= MAKS_NP_KATALIS_PER_JAM) {
          lewat(`batas ${MAKS_NP_KATALIS_PER_JAM}/jam`);
        } else if (adaPosisiNpKatalis.get(pemimpinRingkas.ca)) {
          lewat("CA sudah punya posisi np_katalis (klaster lain)");
        } else {
          try {
            // quote gagal (mis. HTTP 429 Jupiter) dicoba lagi tick berikut selama ≤ 10 mnt sejak klaster pertama terlihat (27 Sep 2026)
            const akhir = nowMs - pertamaMs >= 10 * 60_000;
            const hasilBuka = await deps.bukaNpKatalis(pemimpinRingkas.ca, pertamaMs, akhir);
            if (hasilBuka === "quote_gagal" && !akhir) {
              // klaster TIDAK ditandai → percobaan ulang pada tick berikut
            } else if (hasilBuka === "masuk") {
              npKatalisJamIni++;
              out.npKatalisMasuk++;
              tandaiNpKatalis.run("masuk", `v2: ${putus.alasan}`, nowMs, id);
              tandaiNpKatalisCa.run(pemimpinRingkas.ca, id); // atribusi posisi immutable (bukan pemimpin_ca yang bisa berganti)
              if (deps.bukaNpKatalisF1) {
                f1 = nilaiF1(await muatPenulis(), pemimpinRingkas.mc, pertamaMs);
                let st = "lewat";
                if (f1.lolos) {
                  try { st = await deps.bukaNpKatalisF1(pemimpinRingkas.ca, pertamaMs); }
                  catch (err) { st = `error: ${String(err).slice(0, 80)}`; }
                }
                tandaiF1.run(st, f1.alasan, id);
              }
            } else {
              lewat(`buka gagal: ${hasilBuka}`);
            }
          } catch (err) {
            logger.warn(`katalis: buka np_katalis gagal untuk ${pemimpinRingkas.ca} — ${String(err).slice(0, 120)}`);
            lewat(`error: ${String(err).slice(0, 120)}`);
          }
        }
      }
    }

    // riset Claude (guard sekali per klaster, maks 3/jam) — v2: dilepas dari gate kartu (kartu kini lebih jarang
    // karena jeda 30 mnt & batas 8/jam; riset tetap ingin secepat klaster terdeteksi, bukan menunggu kartu ke-2).
    const risetDitambah = lama?.riset_ditambah_pada ?? null;
    if (risetDitambah === null && risetJamIni < MAKS_RISET_PER_JAM) {
      risetJamIni++;
      tandaiRiset.run(nowMs, id);
      try { await deps.tambahRiset(pemimpinRingkas.ca); out.riset++; }
      catch (err) { logger.warn(`katalis: tambah riset gagal untuk ${pemimpinRingkas.ca} — ${String(err).slice(0, 120)}`); }
    }

    // kartu (v2): kirim saat klaster baru, lalu hanya bila n_token naik >= NAIK_MIN_KARTU sejak kartu terakhir DAN
    // jeda >= JEDA_KARTU_MS sejak kartu terakhir kunci ini, dibatasi MAKS_KARTU_KATALIS_PER_JAM total lintas klaster
    // (akar bug 24 Sep: tanpa jeda/batas, tiruan yang terus lahir memicu kartu baru tiap menit).
    const kartuTerkirimN = lama?.kartu_terkirim ?? 0;
    const kartuTerkirimPada = lama?.kartu_terkirim_pada ?? null;
    const naikCukup = tokenGabungan.length - kartuTerkirimN >= NAIK_MIN_KARTU;
    const jedaCukup = kartuTerkirimPada === null || nowMs - kartuTerkirimPada >= JEDA_KARTU_MS;
    if ((baru || naikCukup) && jedaCukup && kartuJamIni < MAKS_KARTU_KATALIS_PER_JAM) {
      const p = await muatPenulis();
      deps.kirimKartu(susunKartuKatalis(cl.kunci, cl.chain, tokoh, pertamaMs, tokenGabungan, pemimpinRingkas.ca, statGabunganByCa, nowMs,
        barisPenulis(p, f1 ?? (p ? nilaiF1(p, pemimpinRingkas.mc, pertamaMs) : null), nowMs)));
      tandaiKartu.run(tokenGabungan.length, nowMs, id);
      catatKartuLog.run(id, nowMs);
      kartuJamIni++;
      out.kartu++;
      if (baru) out.klasterBaru++; else out.klasterNaik++;
    }
  }

  // 4) label hasil klaster berumur >= 6 jam (maks 20 permintaan GMGN/tick; rank tick ini dipakai gratis dulu)
  const perluLabel = db.prepare("SELECT * FROM katalis_klaster WHERE hasil_json IS NULL AND terdeteksi_pada <= ? ORDER BY terdeteksi_pada LIMIT 50")
    .all(nowMs - UMUR_LABEL_MS) as BarisKatalisKlaster[];
  const holderTerakhirCa = db.prepare("SELECT holder_terakhir FROM katalis_token WHERE ca = ?");
  let budget = MAKS_LABEL_PER_TICK;
  for (const row of perluLabel) {
    if (budget <= 0) break;
    // P1 (Astra 20260924-1711): label memakai snapshot BEKU saat deteksi (token, MC penyebut, pemimpin) — bukan token_json/pemimpin_ca
    // yang terus diperbarui. Baris lama tanpa snapshot (sebelum migrasi 170) dilabel seperti dulu, ditandai beku:false.
    const beku = !!row.token_awal_json;
    const tokens = JSON.parse(row.token_awal_json ?? row.token_json) as TokenAwal[];
    const pemimpinLabel = beku ? (row.pemimpin_awal_ca ?? null) : row.pemimpin_ca;
    const athX: Record<string, number | null> = {};
    let cukupBudget = true;
    for (const tk of tokens) {
      const dariRank = rank.find((r) => r.address === tk.ca);
      let athMc: number | null = dariRank?.history_highest_market_cap ?? null;
      if (athMc === null) {
        if (budget <= 0) { cukupBudget = false; break; }
        budget--;
        try {
          const info = await deps.infoToken(tk.ca, (row.chain as Chain) ?? "solana");
          if (info?.athPrice && info.price && info.mcap) athMc = (info.athPrice / info.price) * info.mcap;
        } catch (err) { logger.debug(`katalis: label ATH gagal untuk ${tk.ca} — ${String(err).slice(0, 120)}`); }
      }
      athX[tk.ca] = athMc !== null && tk.mc && tk.mc > 0 ? athXSesudahDeteksi(athMc, beku ? tk.athAwal ?? null : undefined, tk.mc) : null;
    }
    if (!cukupBudget) break; // sisa baris & token dicoba lagi tick berikut
    // pemenang: ATH× tertinggi, tapi hindari pool anomali (holder terakhir < ambang) kecuali semua kandidat anomali
    const kandidatPemenang = Object.entries(athX).filter((e): e is [string, number] => e[1] !== null).sort((a, b) => b[1] - a[1]);
    const nonAnomali = kandidatPemenang.filter(([ca]) => {
      const h = (holderTerakhirCa.get(ca) as { holder_terakhir: number | null } | undefined)?.holder_terakhir ?? null;
      return !anomaliTerbukti({ holder: h }); // 25 Sep: holder tak diketahui (cadangan Gecko) bukan bukti anomali
    });
    const pemenangCa = (nonAnomali.length ? nonAnomali : kandidatPemenang)[0]?.[0] ?? null;
    const hasil = { pemenangCa, athX, pemimpinCa: pemimpinLabel, pemimpinMenang: pemenangCa !== null && pemenangCa === pemimpinLabel, beku, labelPada: nowMs };
    db.prepare("UPDATE katalis_klaster SET hasil_json = ? WHERE id = ?").run(JSON.stringify(hasil), row.id);
    out.dilabel++;
  }

  return out;
}

// ---------- ringkasKatalis: /ujikertas & CLI ---------------------------------------------------------------------

function median(arr: number[]): number | null {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Ringkasan /ujikertas & CLI ringkas: klaster 24 jam, akurasi pemimpin-saat-deteksi = pemenang akhir, median ATH× pemimpin. */
export function ringkasKatalis(nowMs = Date.now()): string {
  const db = getDb();
  const n24 = (db.prepare("SELECT count(*) n FROM katalis_klaster WHERE terdeteksi_pada > ?").get(nowMs - 24 * 3_600_000) as { n: number }).n;
  const rows = db.prepare("SELECT pemimpin_ca, hasil_json FROM katalis_klaster WHERE hasil_json IS NOT NULL").all() as Array<{ pemimpin_ca: string | null; hasil_json: string }>;
  let menang = 0;
  const xPemimpin: number[] = [];
  for (const r of rows) {
    try {
      const h = JSON.parse(r.hasil_json) as { pemenangCa: string | null; pemimpinMenang: boolean; athX: Record<string, number | null>; pemimpinCa?: string | null };
      if (h.pemimpinMenang) menang++;
      // pemimpin yang DILABEL (beku saat deteksi), bukan pemimpin_ca terkini; label lama tanpa pemimpinCa → pemimpin_ca seperti dulu
      const p = h.pemimpinCa !== undefined ? h.pemimpinCa : r.pemimpin_ca;
      const x = p ? h.athX[p] : null;
      if (x !== null && x !== undefined && Number.isFinite(x)) xPemimpin.push(x);
    } catch { /* baris korup diabaikan */ }
  }
  const med = median(xPemimpin);
  // v2 (24 Sep ±19:30): keputusan pra-v2 masih dicatat (np_katalis_alasan TANPA prefiks "v2:") tapi dipisah dari
  // laporan supaya banjir kartu/keputusan JIRACHI (data v1) tidak mencemari evaluasi aturan baru.
  const npk = db.prepare(`SELECT sum(np_katalis_status = 'masuk') masuk, sum(np_katalis_status = 'lewat') lewat,
      sum(np_katalis_status = 'masuk' AND np_katalis_alasan LIKE 'v2:%') masukV2, sum(np_katalis_status = 'lewat' AND np_katalis_alasan LIKE 'v2:%') lewatV2
    FROM katalis_klaster`).get() as { masuk: number | null; lewat: number | null; masukV2: number | null; lewatV2: number | null };
  return `\n<b>Katalis</b> (ledakan token simbol/URL X sama, hanya data): ${n24} klaster 24 jam · pemimpin-saat-deteksi menang ${menang}/${rows.length} berlabel · median ATH× pemimpin ${med === null ? "?" : `${med.toFixed(2)}×`}`
    + `\nnp_katalis (arm paper otomatis): masuk ${npk.masuk ?? 0} (v2: ${npk.masukV2 ?? 0}) · lewat ${npk.lewat ?? 0} (v2: ${npk.lewatV2 ?? 0})`;
}
