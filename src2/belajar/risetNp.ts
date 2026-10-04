// RISET NEW PAIR (24 Sep 2026, pemilik: "kamu project managernya … tujuannya profit … gunakan ilmu dari pdf dan artikel pr6spr").
// Dua lapis, dibandingkan lewat paper $5 (live TIDAK disentuh):
//   1. RADAR (job riset-np, 5 mnt): GMGN OpenAPI rank 1 jam urut volume → token Solana yang SUDAH AKTIF (top-100 volume), umur ≤ 6 jam.
//      Ini bukan pemindai semua peluncuran dan belum menguji antisipasi peluncuran ala X7. Data AS-OF saat pertama terlihat disimpan ke
//      riset_np; gerbang dari "A complete (meme)coin guide" (@spyzer). Kolom keamanan yang kosong = UNKNOWN (dicatat sebagai cakupan),
//      bukan "lolos keamanan".
//   2. RISET CLAUDE (tiap 30 mnt, src2/alat/riset-np.ts; prosedur docs/riset/PROSEDUR-RISET-NP.md): metode pr6spr → putusan ENTRY / LIMIT /
//      PANTAU / HINDARI / KELUAR.
// Arm paper (riset_np_kertas), exit sama (PDF bab 9): stop −40 % sebelum TP, jual 50 % di 2×, 25 % di 4×, sisa trailing 40 % dari puncak,
// horizon 48 jam. KONTRAK PAPER v2 (tinjauan Astra 24 Sep 08:40): keputusan keluar (stop/trailing/48 j/KELUAR) TERCATAT lalu menunggu quote
// jual jumlah tepat; quote gagal apa pun (rute mati/429/timeout/400) TIDAK menutup posisi — inventori belum terselesaikan, dinilai 0 hanya
// pada valuasi STRES; > 7 hari sejak keputusan tanpa quote → 'belum_selesai' (akhir observasi, bukan penjualan). Jual parsial di-quote untuk
// raw yang benar-benar dijual. Rekening per arm ($50, 10 slot, batas rugi $25) menahan modal & slot termasuk posisi belum terselesaikan.
//   np_mek     = sampel 1/4 (hash CA) dari yang lolos gerbang dengan cakupan lengkap, masuk saat radar, tanpa riset
//   np_bayang  = SEMUA kandidat yang diberi putusan, masuk saat putusan PERTAMA apa pun isinya (pembanding kemampuan memilih)
//   np_riset   = hanya ENTRY / LIMIT Claude
//   np_katalis = (24 Sep, keputusan direktur) OTOMATIS pada pemimpin klaster detektor katalis (belajar/katalis.ts), tanpa menunggu
//                riset Claude; exit sama (langkahKeluarNp); lihat docs/riset/PRAREG-NP-KATALIS.md
//   np_katalis_f1 = (29 Sep) subset np_katalis dengan penulis tweet sumber persona 100K–1 jt, tweet segar, MC < $30K (penulisTweet.ts)
import { getDb, kvGet, kvSet, kvSetJson, kvGetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { notifyPipa } from "../events.js";
import { getJson } from "../util/http.js";
import { buildUrl, kunciOpenApi, cacheKeyRank, rankDitahan, tahanRank, catatRankSukses, is401Atau403 } from "../collectors/gmgnOpen.js";
import { DEPS_ASLI, type DepsNoid } from "./noidKertas.js";
import { hitungRekening, type KeadaanRekening } from "./ujiKertas.js";
import { klasifikasiGagal, bersihPaper, bersihPraReg, REKENING_BAKU, type JenisGagal } from "./kontrakPaper.js";
import type { Chain } from "../collectors/types.js";

export type ArmNp = "np_mek" | "np_bayang" | "np_riset" | "np_katalis" | "np_katalis_f1";
export type PutusanNp = "ENTRY" | "LIMIT" | "PANTAU" | "HINDARI" | "KELUAR";
const PUTUSAN_SAH: PutusanNp[] = ["ENTRY", "LIMIT", "PANTAU", "HINDARI", "KELUAR"];
export const JENDELA_DAFTAR_MS = 3 * 3_600_000;
export const JENDELA_SEMESTA_MS = 24 * 3_600_000;
export const MAKS_JAM_PEGANG = 48;
export const BATAS_BELUM_SELESAI_MS = 7 * 86_400_000;
const ENTRY_SEGAR_MS = 60 * 60_000;
const MARK_BASI_MS = 30 * 60_000;
/** Posisi yang quote jualnya gagal dicoba ulang paling cepat tiap 5 mnt (hemat anggaran quote untuk entry & posisi sehat). */
const ULANG_GAGAL_MS = 5 * 60_000;
/** Anggaran quote per tick yang selalu disisakan untuk posisi; sisanya dipakai entry lebih dulu (entry peka waktu ≤ 60 mnt). */
const MIN_QUOTE_POSISI = 5;

/** Baris rank GMGN (OpenAPI /v1/market/rank) yang dipakai; field lain disimpan mentah. */
export interface BarisRank {
  /** Chain sumber baris (24 Sep, katalis multi-chain) — kosong = solana (radar riset-np hanya Solana). */
  chain?: Chain;
  address: string; symbol?: string; name?: string; creation_timestamp?: number; price?: number | string; market_cap?: number;
  volume?: number; holder_count?: number; top_10_holder_rate?: number; bundler_rate?: number; rug_ratio?: number; sniper_count?: number;
  smart_degen_count?: number; renowned_count?: number; dev_team_hold_rate?: number; twitter_create_token_count?: number;
  twitter_username?: string; website?: string; telegram?: string; launchpad_platform?: string; launchpad?: string; creator?: string;
  is_honeypot?: number; renounced_mint?: number; renounced_freeze_account?: number; is_wash_trading?: boolean;
  history_highest_market_cap?: number; [k: string]: unknown;
}
const KOLOM_MENTAH = ["price", "market_cap", "volume", "liquidity", "holder_count", "top_10_holder_rate", "bundler_rate", "rug_ratio", "sniper_count",
  "smart_degen_count", "renowned_count", "dev_team_hold_rate", "creator_token_status", "twitter_create_token_count", "twitter_rename_count", "history_highest_market_cap",
  "is_honeypot", "renounced_mint", "renounced_freeze_account", "buys", "sells", "swaps", "hot_level", "is_wash_trading", "rat_trader_amount_rate", "entrapment_ratio",
  "bluechip_owner_percentage", "cto_flag", "dexscr_ad", "dexscr_boost_fee", "image_dup", "launchpad_status", "fund_from_address", "gas_fee", "open_timestamp",
  "creation_timestamp"];
/** Kolom keamanan kritis untuk cakupan gerbang (UNKNOWN bila kosong). */
const KOLOM_KRITIS = ["is_honeypot", "renounced_mint", "renounced_freeze_account", "is_wash_trading", "top_10_holder_rate", "bundler_rate", "rug_ratio", "history_highest_market_cap", "volume"] as const;

export interface GerbangNp {
  umurMaksJam: number; mcMin: number; mcMaks: number; top10Maks: number; bundlerMaks: number; rugMaks: number;
  volMcMin: number; mcPerPuncakMin: number; butuhSosial: boolean;
}

/** FUNGSI MURNI: gerbang as-of. `lolos` = tidak ada pelanggaran pada data yang TERSEDIA; `hilang` = kolom kritis UNKNOWN (cakupan < 1). */
export function nilaiGerbangNp(t: BarisRank, g: GerbangNp, nowS: number): { lolos: boolean; alasan: string[]; hilang: string[]; cakupan: number } {
  const alasan: string[] = [];
  const mc = Number(t.market_cap ?? 0);
  const ts = t.creation_timestamp;
  const umurJam = ts && ts > 0 && ts <= nowS + 60 ? (nowS - ts) / 3600 : null;
  if (umurJam === null) alasan.push("umur invalid/tak diketahui");
  else if (umurJam > g.umurMaksJam) alasan.push(`umur ${umurJam.toFixed(1)} j`);
  if (!(mc >= g.mcMin && mc <= g.mcMaks)) alasan.push(`MC ${Math.round(mc)}`);
  if (t.is_honeypot === 1) alasan.push("honeypot");
  if (t.renounced_mint === 0 || t.renounced_freeze_account === 0) alasan.push("mint/freeze aktif");
  if (t.is_wash_trading === true) alasan.push("wash trading");
  if (t.top_10_holder_rate != null && t.top_10_holder_rate > g.top10Maks) alasan.push(`top10 ${(t.top_10_holder_rate * 100).toFixed(0)}%`);
  if (t.bundler_rate != null && t.bundler_rate > g.bundlerMaks) alasan.push(`bundler ${(t.bundler_rate * 100).toFixed(0)}%`);
  if (t.rug_ratio != null && t.rug_ratio > g.rugMaks) alasan.push(`rug ${(t.rug_ratio * 100).toFixed(0)}%`);
  if (mc > 0 && t.volume != null && t.volume / mc < g.volMcMin) alasan.push(`vol/MC ${(t.volume / mc).toFixed(2)}`);
  const puncak = Number(t.history_highest_market_cap ?? 0);
  if (puncak > 0 && mc / puncak < g.mcPerPuncakMin) alasan.push(`MC ${(mc / puncak * 100).toFixed(0)}% dari puncak`);
  if (g.butuhSosial && !t.twitter_username && !t.website) alasan.push("tanpa X/website");
  const hilang = KOLOM_KRITIS.filter((k) => t[k] === undefined || t[k] === null);
  return { lolos: alasan.length === 0, alasan, hilang, cakupan: (KOLOM_KRITIS.length - hilang.length) / KOLOM_KRITIS.length };
}

/** FUNGSI MURNI v3 (24 Sep ±15:00): gerbang SEMESTA RISET — hanya keamanan keras. Angka ekonomi (MC, bundler, rug, jarak dari puncak,
 *  vol/MC) tidak menolak; itu fitur yang dinilai riset fundamental (dev, situs, validasi CA, narasi — metode PDF & pr6spr). */
export function nilaiGerbangRisetNp(t: BarisRank, nowS: number, umurMaksJam: number): { lolos: boolean; alasan: string[] } {
  const alasan: string[] = [];
  const ts = t.creation_timestamp;
  if (!(ts && ts > 0 && ts <= nowS + 60)) alasan.push("umur invalid/tak diketahui");
  else if ((nowS - ts) / 3600 > umurMaksJam) alasan.push(`umur ${((nowS - ts) / 3600).toFixed(1)} j`);
  if (!(Number(t.price ?? 0) > 0)) alasan.push("tanpa harga");
  if (t.is_honeypot === 1) alasan.push("honeypot");
  if (t.renounced_mint === 0 || t.renounced_freeze_account === 0) alasan.push("mint/freeze aktif");
  if (t.is_wash_trading === true) alasan.push("wash trading");
  if (!t.twitter_username && !t.website) alasan.push("tanpa X/website");
  return { lolos: alasan.length === 0, alasan };
}

/** FUNGSI MURNI: skor prioritas antrean riset (bukan sinyal beli). */
export function skorNp(t: BarisRank): number {
  const mc = Number(t.market_cap ?? 0);
  const volMc = mc > 0 ? Math.min(5, Number(t.volume ?? 0) / mc) : 0;
  return Number(t.renowned_count ?? 0) * 4 + Math.min(80, Number(t.smart_degen_count ?? 0)) * 0.5 + volMc * 4 + (t.twitter_username ? 5 : 0) + (t.website ? 5 : 0);
}

export interface KeadaanPosisi { tahap: number; sisa: number; realisasi: number; puncak_x: number | null; n_jual: number }
export type AksiKeluar = { jual: number; alasan: string; selesai: boolean } | null;
/** FUNGSI MURNI (exit PDF bab 9): x = harga quote jual ÷ harga masuk. `jual` = porsi posisi AWAL yang dijual sekarang. */
export function langkahKeluarNp(st: KeadaanPosisi, x: number, umurJam: number): AksiKeluar {
  const puncak = Math.max(st.puncak_x ?? 0, x);
  if (umurJam >= MAKS_JAM_PEGANG) return { jual: st.sisa, alasan: `horizon ${MAKS_JAM_PEGANG} jam`, selesai: true };
  if (st.tahap === 0) {
    if (x <= 0.6) return { jual: st.sisa, alasan: "stop −40%", selesai: true };
    if (x >= 2) return { jual: 0.5, alasan: "TP 2× (50%)", selesai: false };
    return null;
  }
  if (st.tahap === 1 && x >= 4) return { jual: 0.25, alasan: "TP 4× (25%)", selesai: false };
  if (x <= puncak * 0.6) return { jual: st.sisa, alasan: "trailing 40% dari puncak", selesai: true };
  return null;
}

/** Porsi raw (integer, BigInt) — jual parsial dihitung dari raw AWAL supaya 50 % + 25 % + sisa = 100 % tanpa pembulatan menumpuk. */
export function rawPorsi(rawAwal: string, porsi: number, rawSisa: string): string {
  const a = BigInt(rawAwal), s = BigInt(rawSisa);
  const j = (a * BigInt(Math.round(porsi * 1_000_000))) / 1_000_000n;
  return (j > s ? s : j).toString();
}

const fnv = (s: string): number => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
/** Sampel arm mekanis: 1/4 kandidat lolos gerbang, deterministik per CA (tidak tergantung urutan/jam). */
export const sampelMek = (ca: string): boolean => (fnv(ca) & 3) === 0;

/** Radar v3: dua bacaan rank GMGN digabung — urut VOLUME 1 j (yang sudah ramai) dan urut WAKTU PEMBUATAN (new pair terbaru, termasuk
 *  yang belum bond; cara pr6spr: pantau pair baru & masuk sebelum ramai). Galat satu bacaan tidak menggagalkan yang lain. */
export async function ambilRank(): Promise<{ rank: BarisRank[]; galat: string | null }> {
  const key = kunciOpenApi();
  if (!key) return { rank: [], galat: "tanpa kunci GMGN" };
  if (rankDitahan()) return { rank: [], galat: "rank ditahan (401/403)" };
  const baca = async (order_by: string): Promise<{ rank: BarisRank[]; galat: string | null }> => {
    const params = { chain: "sol", interval: "1h", order_by, direction: "desc", limit: 100 };
    const url = buildUrl("/v1/market/rank", params);
    let res: { code?: number; data?: { code?: number; data?: { rank?: BarisRank[] }; rank?: BarisRank[] } };
    try {
      res = await getJson<{ code?: number; data?: { code?: number; data?: { rank?: BarisRank[] }; rank?: BarisRank[] } }>(url, { cacheTtlMs: 60_000, cacheKey: cacheKeyRank(params), retries: 0, timeoutMs: 15_000, headers: { "X-APIKEY": key } });
    } catch (err) {
      if (is401Atau403(err)) tahanRank();
      throw err;
    }
    catatRankSukses();
    if (res.code !== 0) return { rank: [], galat: `${order_by}: code ${res.code}` };
    if (res.data?.code !== undefined && res.data.code !== 0) return { rank: [], galat: `${order_by}: code dalam ${res.data.code}` };
    const rank = res.data?.data?.rank ?? res.data?.rank;
    if (!Array.isArray(rank)) return { rank: [], galat: `${order_by}: bentuk respons` };
    return { rank: rank.filter((t) => typeof t.address === "string" && t.address), galat: null };
  };
  const hasil = await Promise.all(["volume", "creation_timestamp"].map((o) => baca(o).catch((e) => ({ rank: [] as BarisRank[], galat: `${o}: ${String(e).slice(0, 80)}` }))));
  const unik = new Map<string, BarisRank>();
  for (const h of hasil) for (const t of h.rank) if (!unik.has(t.address)) unik.set(t.address, t);
  const galat = hasil.map((h) => h.galat).filter(Boolean).join("; ") || null;
  return { rank: [...unik.values()], galat: unik.size ? (galat ? `sebagian: ${galat}` : null) : galat };
}

type BarisKertas = { id: number; arm: ArmNp; ca: string; pada: number; status: string; harga_masuk: number | null; harga_terakhir: number | null; sisa: number;
  realisasi: number; hasil_usd: number; n_jual: number; tahap: number; puncak_x: number | null; masuk_pada: number | null; q_token_raw: string | null;
  raw_awal: string | null; raw_sisa: string | null; sukses_pada: number | null; gagal_sejak: number | null; keluar_diputuskan: number | null;
  alasan_keluar: string | null; jenis_gagal: string | null; modal_usd: number | null };

/** Modal posisi dicatat PER BARIS saat masuk (mengubah config tidak menskala ulang posisi lama). */
const modalBaris = (r: { modal_usd: number | null }): number => r.modal_usd ?? getConfig().ujiKertas.modalUsd;
/** Jumlah transaksi nyata untuk biaya tetap: 1 beli + jual yang sudah terjadi + 1 jual lagi bila masih ada sisa terbuka. */
export const nTxPosisi = (r: { n_jual: number; sisa: number; status: string }): number => 1 + r.n_jual + ((r.status === "aktif" || r.status === "belum_selesai") && r.sisa > 0 ? 1 : 0);

/** Nilai posisi (USD kotor, sebelum biaya kontrak). biasa = hasil + sisa × mark sukses terakhir; stres = hasil + 0 bila mark basi atau keluar
 *  sudah diputuskan tanpa fill. `basi` = quote jual SUKSES terakhir > 30 mnt lalu (satu kali 429 tidak langsung membuat basi) atau keluar
 *  diputuskan menunggu quote. */
export function nilaiPosisiNp(r: BarisKertas, nowMs: number): { biasa: number; stres: number; basi: boolean; terbuka: boolean } | null {
  if (!r.harga_masuk || r.status === "tidak_terisi") return null;
  const tokenAwal = modalBaris(r) / r.harga_masuk;
  const terbuka = r.status === "aktif" || r.status === "belum_selesai";
  const mark = r.harga_terakhir && r.sisa > 0 ? r.harga_terakhir * tokenAwal * r.sisa : 0;
  const basi = terbuka && r.sisa > 0 && (r.keluar_diputuskan !== null || r.sukses_pada === null || nowMs - r.sukses_pada > MARK_BASI_MS);
  return { biasa: r.hasil_usd + (terbuka ? mark : 0), stres: r.hasil_usd + (terbuka && !basi ? mark : 0), basi, terbuka };
}

/** Rekening satu arm (kontrak v2): posisi terbuka/belum terselesaikan menahan modal & slot; valuasi stres dipakai untuk izin buka posisi. */
export function rekeningNp(arm: ArmNp, nowMs = Date.now()): KeadaanRekening & { stres: KeadaanRekening } {
  const modal = getConfig().ujiKertas.modalUsd;
  const rows = getDb().prepare("SELECT * FROM riset_np_kertas WHERE arm = ?").all(arm) as BarisKertas[];
  const bentuk = (pakaiStres: boolean) => rows.map((r) => {
    if (r.status === "tidak_terisi") return { status: "tidak_terisi", hasil_x: null, chain: "solana" };
    const v = nilaiPosisiNp(r, nowMs);
    const usd = v ? (pakaiStres ? v.stres : v.biasa) : 0;
    return { status: r.status === "tutup" ? "tutup" : "aktif", hasil_x: usd / modalBaris(r), chain: "solana", n_tx: nTxPosisi(r) };
  });
  const bersih = (x: number, _chain: string | null, nTx?: number) => bersihPaper(x, "solana", nTx);
  const biasa = hitungRekening(bentuk(false), REKENING_BAKU, modal, bersih);
  const stres = hitungRekening(bentuk(true), REKENING_BAKU, modal, bersih);
  return { ...biasa, bolehBuka: stres.bolehBuka, alasan: stres.alasan, stres };
}

type Quote = Awaited<ReturnType<DepsNoid["beli"]>>;
/** Buka posisi paper: cek rekening arm (stres) → quote beli nyata. `simpanGagal` false = quote gagal tidak dicatat (dicoba lagi). */
async function bukaPosisi(arm: ArmNp, ca: string, padaMs: number, deps: DepsNoid, opsi: { qSiap?: Quote; putusanAwal?: string | null; simpanGagal: boolean }): Promise<"masuk" | "quote_gagal" | "rekening" | "ada"> {
  const db = getDb();
  // np_bayang = PEMBANDING per peluang (bukan akun): tidak diblok kas/slot supaya setiap putusan terukur (keputusan PM 24 Sep 15:50,
  // sesudah kas bayang habis dan XDesk jadi UNKNOWN). Rekeningnya tetap dihitung & dilaporkan. np_mek & np_riset tetap diblok rekening.
  // np_katalis (24 Sep, keputusan direktur) ikut perilaku np_bayang: setiap pemimpin klaster yang lolos gerbang harus TERUKUR,
  // tidak boleh dilewati hanya karena kas/slot bayang habis; ringkasan tetap menampilkan rekening $50/10 slot seperti arm lain.
  const rek = rekeningNp(arm, deps.now());
  if (!rek.bolehBuka && arm !== "np_bayang" && arm !== "np_katalis" && arm !== "np_katalis_f1") {
    db.prepare("INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, alasan) VALUES (?, ?, ?, ?, 'tidak_terisi', ?)").run(arm, ca, padaMs, opsi.putusanAwal ?? null, `rekening: ${rek.alasan}`);
    return "rekening";
  }
  const q = opsi.qSiap ?? (await deps.beli(ca, getConfig().ujiKertas.modalUsd));
  const now = deps.now();
  if (!q.harga || !q.raw) {
    if (opsi.simpanGagal) db.prepare("INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, alasan, q_gagal, jenis_gagal) VALUES (?, ?, ?, ?, 'tidak_terisi', 'quote beli gagal', ?, ?)")
      .run(arm, ca, padaMs, opsi.putusanAwal ?? null, q.gagal, klasifikasiGagal(q.gagal));
    return "quote_gagal";
  }
  const r = db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, harga_masuk, q_token_raw, raw_awal, raw_sisa, masuk_pada, puncak_x, harga_terakhir,
    terakhir_pada, sukses_pada, modal_usd) VALUES (?, ?, ?, ?, 'aktif', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`)
    .run(arm, ca, padaMs, opsi.putusanAwal ?? null, q.harga, q.raw, q.raw, q.raw, now, q.harga, now, now, getConfig().ujiKertas.modalUsd);
  return r.changes > 0 ? "masuk" : "ada";
}

/** Buka posisi np_katalis (dipanggil dari belajar/katalis.ts): pemimpin klaster otomatis, tanpa menunggu putusan riset Claude.
 *  Harga = quote Jupiter nyata (seperti arm lain); quote gagal TIDAK dicatat sebagai baris (dicoba lagi tick berikut oleh katalis.ts
 *  hanya bila klaster belum diputuskan — dalam praktiknya katalis.ts mencatat keputusan sekali per klaster, lihat np_katalis_status). */
export async function bukaPosisiKatalis(ca: string, padaMs: number, deps: DepsNoid = DEPS_ASLI, simpanGagal = true): Promise<"masuk" | "quote_gagal" | "rekening" | "ada"> {
  // 27 Sep 2026: katalis.ts mengirim simpanGagal=false selama ≤ 10 mnt pertama → gagal quote SEMENTARA (HTTP 429 Jupiter, 29/87 pada
  // 26 Sep) dicoba lagi tick berikut, baru dicatat tidak_terisi pada percobaan terakhir (dulu langsung dicatat & klaster hilang).
  return bukaPosisi("np_katalis", ca, padaMs, deps, { simpanGagal });
}

/** np_katalis_f1 (29 Sep 2026, "kejar cara fundamental dulu"): subset np_katalis yang lolos F1 (penulis tweet persona 100K–1 jt, tweet segar,
 *  MC < $30K — belajar/penulisTweet.ts). Masuk pada tick yang sama dengan np_katalis (quote sendiri), exit sama; tidak diblok rekening. */
export async function bukaPosisiKatalisF1(ca: string, padaMs: number, deps: DepsNoid = DEPS_ASLI): Promise<"masuk" | "quote_gagal" | "rekening" | "ada"> {
  return bukaPosisi("np_katalis_f1", ca, padaMs, deps, { simpanGagal: true });
}

/** Simpan satu token as-of ke riset_np: gerbang lama (np_mek) + gerbang riset v3 (status antri bila lolos keamanan keras). */
export function simpanKandidatNp(t: BarisRank, nowMs: number, sumber: "radar" | "x" | "manual" | "katalis", umurMaksRisetJam: number):
  { g: ReturnType<typeof nilaiGerbangNp>; gr: ReturnType<typeof nilaiGerbangRisetNp> } {
  const cfg = getConfig().risetNp;
  const nowS = Math.floor(nowMs / 1000);
  const g = nilaiGerbangNp(t, cfg.gerbang, nowS);
  const gr = nilaiGerbangRisetNp(t, nowS, umurMaksRisetJam);
  const harga = Number(t.price ?? 0);
  const mentah = Object.fromEntries(KOLOM_MENTAH.filter((k) => t[k] !== undefined && t[k] !== null).map((k) => [k, t[k]]));
  const alasan = [...g.alasan, ...(g.hilang.length ? [`UNKNOWN: ${g.hilang.join(",")}`] : [])].join("; ") || null;
  getDb().prepare(`INSERT OR IGNORE INTO riset_np (ca, symbol, name, pertama_pada, dibuat_pada, mc, vol1h, holders, top10, bundler, rug, sniper, smart, renowned,
    dev_hold, tw_token_count, twitter, website, telegram, launchpad, creator, gerbang_lolos, gerbang_alasan, gerbang_cakupan, gerbang_hilang, skor, status, mentah_json, supply,
    riset_lolos, riset_alasan, sumber_temuan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(t.address, String(t.symbol ?? "").slice(0, 40), String(t.name ?? "").slice(0, 80), nowMs, (t.creation_timestamp ?? 0) * 1000, t.market_cap ?? null, t.volume ?? null,
      t.holder_count ?? null, t.top_10_holder_rate ?? null, t.bundler_rate ?? null, t.rug_ratio ?? null, t.sniper_count ?? null, t.smart_degen_count ?? null,
      t.renowned_count ?? null, t.dev_team_hold_rate ?? null, t.twitter_create_token_count ?? null, String(t.twitter_username ?? "") || null, String(t.website ?? "") || null,
      String(t.telegram ?? "") || null, String(t.launchpad_platform ?? t.launchpad ?? "") || null, String(t.creator ?? "") || null,
      g.lolos ? 1 : 0, alasan, g.cakupan, g.hilang.join(",") || null, skorNp(t), gr.lolos ? "antri" : "dilewati", JSON.stringify(mentah),
      harga > 0 && t.market_cap ? t.market_cap / harga : null, gr.lolos ? 1 : 0, gr.alasan.join("; ") || null, sumber);
  return { g, gr };
}

/** Token temuan X/manual → riset_np (data GMGN OpenAPI as-of sekarang). Umur maks 30 hari (narasi X tidak harus new pair). */
export interface DepsTambahNp { info: (ca: string) => Promise<Record<string, unknown> | null>; keamanan: (ca: string) => Promise<Record<string, unknown> | null> }
export async function tambahTokenNp(ca: string, sumber: "x" | "manual" | "katalis", deps: DepsTambahNp, nowMs = Date.now()): Promise<{ ok: boolean; pesan: string }> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ca)) return { ok: false, pesan: "bukan CA Solana" };
  const db = getDb();
  const lama = db.prepare("SELECT status, riset_lolos, riset_alasan FROM riset_np WHERE ca = ?").get(ca) as { status: string; riset_lolos: number | null; riset_alasan: string | null } | undefined;
  if (lama && (lama.riset_lolos === 1 || lama.status === "diriset")) return { ok: lama.riset_lolos === 1, pesan: `sudah ada (${lama.status}${lama.riset_alasan ? `: ${lama.riset_alasan}` : ""})` };
  const [i, s] = await Promise.all([deps.info(ca).catch(() => null), deps.keamanan(ca).catch(() => null)]);
  if (!i) return { ok: false, pesan: "info GMGN tidak ada" };
  const o = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : Number(v));
  const price = o(i.price), link = o(i.link), dev = o(i.dev), stat = o(i.stat);
  const harga = n(price.price) ?? 0, supply = n(i.circulating_supply) ?? n(i.total_supply) ?? 0;
  const bit = (v: unknown) => (v === true || v === 1 ? 1 : v === false || v === 0 ? 0 : undefined);
  const t: BarisRank = { address: ca, symbol: String(i.symbol ?? ""), name: String(i.name ?? ""), creation_timestamp: n(i.creation_timestamp), price: harga,
    market_cap: harga * supply || undefined, volume: n(price.volume_1h), holder_count: n(i.holder_count), top_10_holder_rate: n(stat.top_10_holder_rate),
    bundler_rate: n(stat.top_bundler_trader_percentage), dev_team_hold_rate: n(stat.dev_team_hold_rate), twitter_create_token_count: n(dev.twitter_create_token_count),
    twitter_username: String(link.twitter_username ?? "") || undefined, website: String(link.website ?? "") || undefined, telegram: String(link.telegram ?? "") || undefined,
    launchpad_platform: String(i.launchpad_platform ?? "") || undefined, creator: String(dev.creator_address ?? "") || undefined,
    history_highest_market_cap: n(i.ath_price) !== undefined ? n(i.ath_price)! * supply : undefined,
    is_honeypot: s ? (n(s.honeypot) ?? bit(s.is_honeypot)) : undefined,
    renounced_mint: s ? bit(s.renounced_mint) : undefined, renounced_freeze_account: s ? bit(s.renounced_freeze_account) : undefined };
  if (lama) {
    // tercatat radar sebelumnya tetapi tidak lolos (mis. gerbang angka lama sebelum v3): nilai ulang dengan gerbang keamanan v3 dari data segar;
    // data as-of radar pertama (mentah_json, gerbang lama) TIDAK ditimpa
    const gr = nilaiGerbangRisetNp(t, Math.floor(nowMs / 1000), 30 * 24);
    db.prepare("UPDATE riset_np SET riset_lolos = ?, riset_alasan = ?, status = ?, sumber_temuan = COALESCE(sumber_temuan, ?) || '+' || ? WHERE ca = ?")
      .run(gr.lolos ? 1 : 0, gr.alasan.join("; ") || null, gr.lolos ? "antri" : lama.status, "radar", sumber, ca);
    return { ok: gr.lolos, pesan: gr.lolos ? `dinilai ulang v3 → antrean riset (${t.symbol})` : `dinilai ulang v3, ditolak keamanan keras: ${gr.alasan.join("; ")}` };
  }
  const { gr } = simpanKandidatNp(t, nowMs, sumber, 30 * 24);
  return { ok: gr.lolos, pesan: gr.lolos ? `masuk antrean riset (${t.symbol}, MC $${Math.round((t.market_cap ?? 0) / 1000)}K)` : `ditolak keamanan keras: ${gr.alasan.join("; ")}` };
}

/** Job riset-np (5 mnt): catat kandidat baru + buka np_mek untuk sampel yang lolos gerbang DENGAN cakupan lengkap. Detak ke kv riset_np_radar. */
export async function radarNpTick(nowMs = Date.now(), deps: DepsNoid = DEPS_ASLI, rankUji?: BarisRank[]): Promise<{ baru: number; lolos: number; mek: number }> {
  const cfg = getConfig().risetNp;
  const out = { baru: 0, lolos: 0, mek: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);
  let daftar: BarisRank[] = [];
  let galat: string | null = null;
  try {
    if (rankUji) daftar = rankUji; else ({ rank: daftar, galat } = await ambilRank());
  } catch (err) { galat = String(err).slice(0, 160); }
  if (galat) logger.warn(`riset new pair: radar GMGN gagal — ${galat}`);
  const muda = daftar.filter((t) => t.creation_timestamp && t.creation_timestamp <= nowS + 60 && nowS - t.creation_timestamp <= cfg.gerbang.umurMaksJam * 3600);
  const ada = db.prepare("SELECT 1 FROM riset_np WHERE ca = ?");
  const nasibMek = db.prepare("UPDATE riset_np SET mek = ? WHERE ca = ?");
  const mekJamIni = (db.prepare("SELECT count(*) n FROM riset_np WHERE mek = 'masuk' AND pertama_pada > ?").get(nowMs - 3_600_000) as { n: number }).n;
  let slot = Math.max(0, cfg.maksMekPerJam - mekJamIni);
  for (const t of muda) {
    if (ada.get(t.address)) continue;
    const { g, gr } = simpanKandidatNp(t, nowMs, "radar", cfg.gerbang.umurMaksJam);
    out.baru++;
    if (gr.lolos) out.lolos++;
    // np_mek (pembanding TANPA riset) tetap memakai gerbang lama yang ketat + cakupan penuh
    if (!g.lolos) continue;
    if (!cfg.armMek || !sampelMek(t.address)) { nasibMek.run("luar_sampel", t.address); continue; }
    if (g.cakupan < 1) { nasibMek.run("cakupan_kurang", t.address); continue; }
    if (slot <= 0) { nasibMek.run("batas", t.address); continue; }
    const h = await bukaPosisi("np_mek", t.address, nowMs, deps, { simpanGagal: true });
    nasibMek.run(h, t.address);
    if (h === "masuk") { out.mek++; slot--; }
  }
  // Penolakan TIDAK dihapus (false negative harus bisa diukur, Astra); hanya data mentah lama dipangkas supaya DB tidak membengkak.
  db.prepare("UPDATE riset_np SET mentah_json = NULL WHERE status = 'dilewati' AND pertama_pada < ? AND mentah_json IS NOT NULL").run(nowMs - 14 * 86_400_000);
  kvSetJson("riset_np_radar", { pada: nowMs, nRank: daftar.length, nMuda: muda.length, ...out, galat });
  if (out.baru) logger.info(`riset new pair: ${out.baru} token baru, ${out.lolos} lolos gerbang, ${out.mek} paper mekanis`);
  return out;
}

/** LAPORAN RISET FUNDAMENTAL (pemilik 24 Sep: "report fundamental kirim kan juga") → topik 🔬 DEEP ANALYSIS grup GanCrypto
 *  (`/pasang deepAnalysis` di dalam topik; belum dipasang → chat utama bot). SEMUA putusan baru (ENTRY/LIMIT/PANTAU/HINDARI/KELUAR) dengan
 *  thesis, invalidasi, sumber & MC as-of; satu pesan per kartu, kursor maju sesudah semua terkirim. Label jelas: PAPER, bukan saran beli. */
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const IKON: Record<string, string> = { ENTRY: "🟢", LIMIT: "🟡", PANTAU: "👀", HINDARI: "🔴", KELUAR: "⏏️" };
export function susunLaporanNp(k: { ca: string; symbol: string | null; putusan: string; skor: number | null; thesis: string | null; invalidasi: string | null;
  sumber_json: string | null; limit_mc: number | null; mc: number | null; twitter: string | null; website: string | null; sumber_temuan: string | null }): string {
  let sumber: string[] = [];
  try { sumber = (JSON.parse(k.sumber_json ?? "[]") as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 4); } catch { /* kosong */ }
  const baris = [
    `${IKON[k.putusan] ?? "•"} <b>RISET FUNDAMENTAL · ${esc(k.putusan)} · $${esc(k.symbol ?? "?")}</b> · SOLANA${k.skor !== null ? ` · skor ${k.skor}` : ""}`,
    `MC saat terdeteksi ${k.mc ? `$${Math.round(k.mc / 1000)}K` : "?"}${k.limit_mc ? ` · LIMIT di MC ≤ $${Math.round(k.limit_mc / 1000)}K` : ""}${k.sumber_temuan ? ` · sumber ${esc(k.sumber_temuan)}` : ""}`,
    `📝 ${esc((k.thesis ?? "").slice(0, 700))}`,
    k.invalidasi ? `❌ batal bila: ${esc(k.invalidasi.slice(0, 250))}` : "",
    [k.twitter ? `X: ${esc(k.twitter)}` : "", k.website ? `web: ${esc(k.website)}` : ""].filter(Boolean).join(" · "),
    sumber.length ? `🔗 ${sumber.map(esc).join(" | ")}` : "",
    `<code>${k.ca}</code>`,
    `<i>PAPER (uji $5), bukan saran beli.</i>`,
  ];
  return baris.filter(Boolean).join("\n");
}
function kirimKabar(): void {
  const db = getDb();
  const kursor = Number(kvGet("riset_np_kabar") ?? 0);
  const baris = db.prepare(`SELECT p.ca, n.symbol, p.putusan, p.skor, p.thesis, p.invalidasi, p.sumber_json, p.limit_mc, p.pada, n.mc, n.twitter, n.website, n.sumber_temuan
    FROM riset_np_putusan p LEFT JOIN riset_np n ON n.ca = p.ca WHERE p.pada > ? ORDER BY p.pada, p.id LIMIT 30`).all(kursor) as Array<Parameters<typeof susunLaporanNp>[0] & { pada: number }>;
  if (!baris.length) return;
  for (const k of baris) notifyPipa("forensik", susunLaporanNp(k));
  kvSet("riset_np_kabar", String(baris[baris.length - 1]!.pada));
}

let kertasBerjalan = false;
/** Job riset-np-kertas (60 dtk): (1) ENTRY → np_riset, (2) np_bayang untuk putusan pertama, (3) LIMIT bergilir — dengan jatah ≤ anggaran −
 *  MIN_QUOTE_POSISI (tinjauan 24 Sep: pemantauan posisi tidak boleh menghabiskan anggaran sampai ENTRY kedaluwarsa tanpa pernah di-quote);
 *  lalu (4) posisi aktif — keputusan keluar & fill jumlah tepat; posisi yang quote jualnya gagal dicoba ulang paling cepat tiap 5 mnt.
 *  Tick tidak pernah tumpang tindih (bendera modul + penjaga optimistik per baris). */
export async function kertasNpTick(nowMs = Date.now(), deps: DepsNoid = DEPS_ASLI): Promise<number> {
  const cfg = getConfig().risetNp;
  if (!cfg.aktif || kertasBerjalan) return 0;
  kertasBerjalan = true;
  try {
    const db = getDb();
    const modal = getConfig().ujiKertas.modalUsd;
    kirimKabar();
    let anggaran = cfg.maksQuotePerTick;
    let jatahEntry = Math.max(1, anggaran - MIN_QUOTE_POSISI);
    let n = 0;
    const tanpaAktif = "NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = ? AND k.ca = riset_np.ca AND (k.pada = riset_np.putusan_pada OR k.status IN ('aktif','belum_selesai')))";
    // (1) ENTRY segar (≤ 60 mnt) → np_riset; quote gagal / belum sempat dicoba lagi tick berikut, lewat jendela → tidak_terisi (tercatat)
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, status, alasan) SELECT 'np_riset', ca, putusan_pada, 'tidak_terisi', 'ENTRY kedaluwarsa (tak terisi ≤ 60 mnt)'
      FROM riset_np WHERE putusan = 'ENTRY' AND putusan_pada BETWEEN ? AND ? AND ${tanpaAktif}`).run(nowMs - 6 * 3_600_000, nowMs - ENTRY_SEGAR_MS, "np_riset");
    const entry = db.prepare(`SELECT ca, putusan_pada FROM riset_np WHERE putusan = 'ENTRY' AND putusan_pada > ? AND ${tanpaAktif} ORDER BY putusan_pada`)
      .all(nowMs - ENTRY_SEGAR_MS, "np_riset") as Array<{ ca: string; putusan_pada: number }>;
    for (const r of entry) {
      if (jatahEntry <= 0) break;
      jatahEntry--; anggaran--; n++;
      await bukaPosisi("np_riset", r.ca, r.putusan_pada, deps, { simpanGagal: false });
    }
    // (2) np_bayang: putusan PERTAMA per token (≤ 60 mnt) → masuk apa pun putusannya
    const bayang = db.prepare(`SELECT p.ca, p.putusan, p.pada FROM riset_np_putusan p WHERE p.id = (SELECT min(id) FROM riset_np_putusan q WHERE q.ca = p.ca)
      AND p.pada > ? AND p.putusan <> 'KELUAR' AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_bayang' AND k.ca = p.ca) ORDER BY p.pada`)
      .all(nowMs - ENTRY_SEGAR_MS) as Array<{ ca: string; putusan: string; pada: number }>;
    for (const b of bayang) {
      if (jatahEntry <= 0) break;
      jatahEntry--; anggaran--; n++;
      await bukaPosisi("np_bayang", b.ca, b.pada, deps, { putusanAwal: b.putusan, simpanGagal: false });
    }
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, alasan) SELECT 'np_bayang', p.ca, p.pada, p.putusan, 'tidak_terisi', 'tak terisi ≤ 60 mnt'
      FROM riset_np_putusan p WHERE p.id = (SELECT min(id) FROM riset_np_putusan q WHERE q.ca = p.ca) AND p.pada BETWEEN ? AND ? AND p.putusan <> 'KELUAR'
      AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_bayang' AND k.ca = p.ca)`).run(nowMs - 6 * 3_600_000, nowMs - ENTRY_SEGAR_MS);
    // (3) LIMIT: kedaluwarsa dicatat; yang berlaku dicek bergilir dengan sisa jatah entry (satu quote = pemicu sekaligus harga isi)
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, status, alasan) SELECT 'np_riset', ca, putusan_pada, 'tidak_terisi', 'LIMIT kedaluwarsa'
      FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai <= ? AND ${tanpaAktif}`).run(nowMs, "np_riset");
    const limit = db.prepare(`SELECT ca, putusan_pada, limit_mc, supply FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ? AND supply > 0 AND ${tanpaAktif}
      ORDER BY COALESCE(limit_cek_pada, 0) LIMIT ?`).all(nowMs, "np_riset", Math.max(0, jatahEntry)) as Array<{ ca: string; putusan_pada: number; limit_mc: number; supply: number }>;
    for (const r of limit) {
      anggaran--; n++;
      const q = await deps.beli(r.ca, modal);
      db.prepare("UPDATE riset_np SET limit_cek_pada = ? WHERE ca = ?").run(deps.now(), r.ca);
      if (q.harga && q.raw && q.harga <= r.limit_mc / r.supply) await bukaPosisi("np_riset", r.ca, r.putusan_pada, deps, { qSiap: q, simpanGagal: false });
    }
    // (4) posisi aktif, urut yang paling lama tidak dicek; yang gagal quote baru dicoba lagi sesudah ULANG_GAGAL_MS
    const aktif = db.prepare(`SELECT id FROM riset_np_kertas WHERE status = 'aktif' AND (gagal_sejak IS NULL OR COALESCE(terakhir_pada, 0) <= ?)
      ORDER BY COALESCE(terakhir_pada, 0) LIMIT ?`).all(deps.now() - ULANG_GAGAL_MS, Math.max(0, anggaran)) as Array<{ id: number }>;
    const baca = db.prepare("SELECT * FROM riset_np_kertas WHERE id = ?");
    const keluarSesudah = db.prepare("SELECT 1 FROM riset_np WHERE ca = ? AND putusan = 'KELUAR' AND putusan_pada > ?");
    const catatGagal = (id: number, now: number, gagal: string | null, p: BarisKertas): void => {
      db.prepare("UPDATE riset_np_kertas SET terakhir_pada = ?, q_gagal = ?, jenis_gagal = ?, gagal_sejak = COALESCE(gagal_sejak, ?) WHERE id = ? AND status = 'aktif'")
        .run(now, gagal, klasifikasiGagal(gagal), now, id);
      // keputusan keluar menunggu quote terlalu lama → akhir observasi (BUKAN penjualan; realisasi tidak bertambah)
      if (p.keluar_diputuskan !== null && now - p.keluar_diputuskan > BATAS_BELUM_SELESAI_MS)
        db.prepare("UPDATE riset_np_kertas SET status = 'belum_selesai' WHERE id = ? AND status = 'aktif'").run(id);
    };
    for (const { id } of aktif) {
      const awal = baca.get(id) as BarisKertas | undefined;
      if (!awal || awal.status !== "aktif" || !awal.raw_sisa || !awal.raw_awal || !awal.harga_masuk || !awal.masuk_pada) continue;
      if (anggaran <= 0) break;
      anggaran--; n++;
      const qInd = await deps.jual(awal.ca, awal.raw_sisa); // quote indikatif untuk SELURUH sisa (juga fill bila keputusan = jual semua)
      const now = deps.now();
      const p = baca.get(id) as BarisKertas | undefined; // baca ulang sinkron sesudah await (atomik terhadap tick lain dalam proses ini)
      if (!p || p.status !== "aktif" || p.raw_sisa !== awal.raw_sisa || !p.harga_masuk || !p.masuk_pada || !p.raw_awal || !p.raw_sisa) continue;
      const umurJam = (now - p.masuk_pada) / 3_600_000;
      const tokenAwal = modalBaris(p) / p.harga_masuk;
      const keluar = p.arm === "np_riset" && !!keluarSesudah.get(p.ca, p.pada);
      if (!qInd.harga) {
        // gagal: catat; bila horizon/KELUAR tercapai, keputusan keluar DICATAT (menunggu quote) — posisi tetap terbuka
        const putus = p.keluar_diputuskan === null && (umurJam >= MAKS_JAM_PEGANG || keluar);
        if (putus) db.prepare("UPDATE riset_np_kertas SET keluar_diputuskan = ?, alasan_keluar = ? WHERE id = ? AND status = 'aktif'").run(now, keluar ? "putusan KELUAR" : `horizon ${MAKS_JAM_PEGANG} jam`, id);
        catatGagal(id, now, qInd.gagal, { ...p, keluar_diputuskan: p.keluar_diputuskan ?? (putus ? now : null) });
        continue;
      }
      const x = qInd.harga / p.harga_masuk;
      const puncak = Math.max(p.puncak_x ?? 0, x);
      const aksi: AksiKeluar = p.keluar_diputuskan !== null ? { jual: p.sisa, alasan: p.alasan_keluar ?? "keluar diputuskan", selesai: true }
        : keluar ? { jual: p.sisa, alasan: "putusan KELUAR (thesis patah)", selesai: true } : langkahKeluarNp(p, x, umurJam);
      // mark dari quote indikatif yang SUKSES dicatat dulu; kegagalan lama dibersihkan
      db.prepare("UPDATE riset_np_kertas SET harga_terakhir = ?, terakhir_pada = ?, sukses_pada = ?, puncak_x = ?, gagal_sejak = NULL, q_gagal = NULL, jenis_gagal = NULL WHERE id = ? AND status = 'aktif'")
        .run(qInd.harga, now, now, puncak, id);
      if (!aksi) continue;
      if (aksi.selesai) {
        // fill = quote indikatif (jumlahnya = seluruh raw sisa, tepat)
        const hasil = qInd.harga * tokenAwal * Number(BigInt(p.raw_sisa) * 1_000_000n / BigInt(p.raw_awal)) / 1_000_000;
        db.prepare(`UPDATE riset_np_kertas SET status = 'tutup', hasil_usd = hasil_usd + ?, realisasi = realisasi + ?, sisa = 0, raw_sisa = '0', n_jual = n_jual + 1, alasan = ?,
          alasan_keluar = COALESCE(alasan_keluar, ?), keluar_diputuskan = COALESCE(keluar_diputuskan, ?), keluar_pada = ? WHERE id = ? AND status = 'aktif' AND n_jual = ?`)
          .run(hasil, p.sisa * x, aksi.alasan, aksi.alasan, now, now, id, p.n_jual);
        continue;
      }
      // jual parsial: quote TEPAT untuk raw yang dijual (dampak harga tidak linear), bukan harga seluruh sisa; bila anggaran habis atau quote
      // parsial gagal, TP dicoba lagi tick berikut (tahap belum naik)
      if (anggaran <= 0) continue;
      anggaran--;
      const rawJual = rawPorsi(p.raw_awal, aksi.jual, p.raw_sisa);
      const qJ = await deps.jual(p.ca, rawJual);
      const now2 = deps.now();
      const p2 = baca.get(id) as BarisKertas | undefined;
      if (!p2 || p2.status !== "aktif" || p2.raw_sisa !== p.raw_sisa) continue;
      if (!qJ.harga) { catatGagal(id, now2, qJ.gagal, p2); continue; }
      const porsiNyata = Number(BigInt(rawJual) * 1_000_000n / BigInt(p.raw_awal)) / 1_000_000;
      const rawSisaBaru = (BigInt(p.raw_sisa) - BigInt(rawJual)).toString();
      db.prepare(`UPDATE riset_np_kertas SET terakhir_pada = ?, hasil_usd = hasil_usd + ?, realisasi = realisasi + ?, sisa = sisa - ?, raw_sisa = ?, n_jual = n_jual + 1,
        tahap = tahap + 1, alasan = ? WHERE id = ? AND status = 'aktif' AND n_jual = ?`)
        .run(now2, qJ.harga * tokenAwal * porsiNyata, porsiNyata * (qJ.harga / p.harga_masuk), porsiNyata, rawSisaBaru, aksi.alasan, id, p.n_jual);
    }
    return n;
  } finally {
    kertasBerjalan = false;
  }
}

/** PnL bersih $ satu posisi dengan kontrak biaya v2 (fee GMGN konservatif di atas quote, biaya tetap per transaksi nyata) + model biaya
 *  praregistrasi (Jupiter). null = tidak berposisi. */
export function pnlPosisiNp(r: BarisKertas, nowMs = Date.now()): { biasa: number; stres: number; praReg: number; basi: boolean; terbuka: boolean } | null {
  const v = nilaiPosisiNp(r, nowMs);
  if (!v) return null;
  const m = modalBaris(r), nTx = nTxPosisi(r);
  return { biasa: m * bersihPaper(v.biasa / m, "solana", nTx, m) - m, stres: m * bersihPaper(v.stres / m, "solana", nTx, m) - m,
    praReg: m * bersihPraReg(v.biasa / m, nTx, m) - m, basi: v.basi, terbuka: v.terbuka };
}

const rata = (a: number[]): number => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : NaN);
/** Nilai satu arm pada satu token: jumlah SEMUA posisinya (masuk ulang tidak saling menimpa). */
type NilaiToken = { biasa: number; basi: boolean; nPosisi: number; tidakTerisiMekanis: boolean };
export function ringkasRisetNp(nowMs = Date.now()): string {
  const cfg = getConfig();
  const db = getDb();
  const c = db.prepare("SELECT count(*) n, sum(gerbang_lolos) lolos, sum(gerbang_lolos = 1 AND gerbang_cakupan < 1) lolosUnknown, sum(gerbang_lolos = 1 AND gerbang_cakupan IS NULL) lolosLama, sum(n_didaftar > 0) didaftar FROM riset_np")
    .get() as { n: number; lolos: number | null; lolosUnknown: number | null; lolosLama: number | null; didaftar: number | null };
  const pu = db.prepare("SELECT count(DISTINCT ca) diriset, sum(putusan IN ('ENTRY','LIMIT')) masuk FROM riset_np_putusan").get() as { diriset: number; masuk: number | null };
  const radar = kvGetJson<{ pada?: number; nRank?: number; galat?: string | null } | null>("riset_np_radar", null);
  const v2 = Number(kvGet("kontrak_paper_v2_mulai") ?? 0);
  const baris = [`\n<b>Riset new pair</b> (${cfg.risetNp.aktif ? "aktif" : "mati"}; kontrak paper v2 sejak ${v2 ? new Date(v2 + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ") + " WIB" : "?"}; radar ${radar?.pada ? `${Math.round((nowMs - radar.pada) / 60000)} mnt lalu, rank ${radar.nRank}${radar.galat ? `, GALAT ${radar.galat}` : ""}` : "belum jalan"})`,
    `${c.n} token terlihat · ${c.lolos ?? 0} lolos gerbang (${c.lolosUnknown ?? 0} dengan data keamanan UNKNOWN, ${c.lolosLama ?? 0} sebelum cakupan direkam) · ${c.didaftar ?? 0} ditampilkan · ${pu.diriset} diriset · ${pu.masuk ?? 0} putusan ENTRY/LIMIT`];
  const perArm: Record<string, Map<string, NilaiToken>> = {};
  for (const arm of ["np_mek", "np_bayang", "np_riset", "np_katalis", "np_katalis_f1"] as ArmNp[]) {
    const rows = db.prepare("SELECT * FROM riset_np_kertas WHERE arm = ?").all(arm) as Array<BarisKertas & { alasan: string | null }>;
    // np_katalis v2 (24 Sep ±19:30, docs/riset/PRAREG-NP-KATALIS.md): posisi lama (pra-v2, banjir kartu JIRACHI)
    // TIDAK diubah, tapi dipisah di laporan — hanya CA pemimpin klaster berkeputusan "masuk" beralasan "v2:...".
    const v2Cas = arm === "np_katalis"
      // P1 (Astra 20260924-1711): CA posisi = np_katalis_ca (immutable, migrasi 170), bukan pemimpin_ca terkini yang bisa berganti
      // sesudah masuk; baris sebelum migrasi 170 jatuh ke pemimpin_ca (tidak bisa direkonstruksi).
      ? new Set((db.prepare("SELECT COALESCE(np_katalis_ca, pemimpin_ca) AS ca FROM katalis_klaster WHERE np_katalis_status = 'masuk' AND np_katalis_alasan LIKE 'v2:%'").all() as Array<{ ca: string }>).map((r) => r.ca))
      : null;
    const st: Record<string, number> = {};
    const peta = new Map<string, NilaiToken>();
    perArm[arm] = peta;
    let realisasi = 0, belum = 0, stres = 0, basi = 0, praReg = 0, praRegUnknown = 0;
    let v2N = 0, v2Realisasi = 0, v2Belum = 0;
    for (const r of rows) {
      st[r.status] = (st[r.status] ?? 0) + 1;
      const e = peta.get(r.ca) ?? { biasa: 0, basi: false, nPosisi: 0, tidakTerisiMekanis: false };
      peta.set(r.ca, e);
      // tak terisi karena mesin (quote/rekening/kedaluwarsa entry) ≠ memilih diam; LIMIT kedaluwarsa = pilihan yang tidak terpicu (idle 0)
      if (r.status === "tidak_terisi" && !(r.alasan ?? "").startsWith("LIMIT kedaluwarsa")) e.tidakTerisiMekanis = true;
      const v = pnlPosisiNp(r, nowMs);
      if (!v) continue;
      e.biasa += v.biasa; e.basi ||= v.basi; e.nPosisi++;
      if (v.terbuka) { belum += v.biasa; if (v.basi) basi++; } else realisasi += v.biasa;
      stres += v.stres;
      if (v.basi) praRegUnknown++; else praReg += v.praReg;
      if (v2Cas?.has(r.ca)) { v2N++; if (v.terbuka) v2Belum += v.biasa; else v2Realisasi += v.biasa; }
    }
    const rek = rekeningNp(arm, nowMs);
    baris.push(`${arm}: ${Object.entries(st).map(([k, v]) => `${k} ${v}`).join(", ") || "-"} · terealisasi $${realisasi.toFixed(2)} · belum terealisasi $${belum.toFixed(2)}${basi ? ` (${basi} mark basi/gagal)` : ""} · stres $${stres.toFixed(2)} · biaya Jupiter (praregistrasi, tanpa mark basi${praRegUnknown ? ` ${praRegUnknown} UNKNOWN` : ""}) $${praReg.toFixed(2)} · kas $${rek.kas.toFixed(2)} · ekuitas stres $${rek.stres.ekuitas.toFixed(2)}`);
    if (arm === "np_katalis") baris.push(`  ↳ v2 sejak 24 Sep ±19:30: ${v2N} posisi · terealisasi $${v2Realisasi.toFixed(2)} · belum terealisasi $${v2Belum.toFixed(2)}`);
  }
  // PEMBANDING per PELUANG (Astra): SEMUA token yang diberi putusan pertama. np_riset tidak berposisi karena memilih diam / LIMIT tak
  // terpicu = idle 0; tak terisi karena mesin, atau mark basi di salah satu arm = UNKNOWN (dipisah); semua posisi per token dijumlah.
  const peluang = db.prepare(`SELECT p.ca, p.putusan FROM riset_np_putusan p WHERE p.id = (SELECT min(id) FROM riset_np_putusan q WHERE q.ca = p.ca) AND p.putusan <> 'KELUAR'`).all() as Array<{ ca: string; putusan: string }>;
  let nSah = 0, nUnknown = 0, nTanpaBayang = 0;
  const selisih: number[] = [], bayangMasuk: number[] = [], bayangTolak: number[] = [];
  for (const pl of peluang) {
    const b = perArm.np_bayang!.get(pl.ca);
    if (!b || !b.nPosisi) { nTanpaBayang++; continue; }
    const r = perArm.np_riset!.get(pl.ca);
    if (b.basi || r?.basi || (r && !r.nPosisi && r.tidakTerisiMekanis)) { nUnknown++; continue; }
    nSah++;
    selisih.push((r?.nPosisi ? r.biasa : 0) - b.biasa);
    (pl.putusan === "ENTRY" || pl.putusan === "LIMIT" ? bayangMasuk : bayangTolak).push(b.biasa);
  }
  if (peluang.length) baris.push(`pembanding per peluang (${peluang.length} token diputuskan): np_riset − np_bayang rata $${nSah ? rata(selisih).toFixed(2) : "-"} (n ${nSah}; UNKNOWN ${nUnknown}; tanpa bayang ${nTanpaBayang}) · seleksi: bayang ENTRY/LIMIT rata $${bayangMasuk.length ? rata(bayangMasuk).toFixed(2) : "-"} (n ${bayangMasuk.length}) vs HINDARI/PANTAU $${bayangTolak.length ? rata(bayangTolak).toFixed(2) : "-"} (n ${bayangTolak.length})`);
  return baris.join("\n");
}

/** CLI riset: kandidat antre ≤ 3 jam (dicatat sebagai sudah ditampilkan), PANTAU ≤ 24 jam, LIMIT menunggu, posisi np_riset aktif. */
export function daftarKandidatNp(n: number, nowMs = Date.now()): { radar: unknown; kandidat: Array<Record<string, unknown>>; pantau: unknown[]; limitTunggu: unknown[]; posisi: unknown[] } {
  const db = getDb();
  const kandidat = db.prepare(`SELECT ca, symbol, name, round((? - dibuat_pada) / 60000.0) umur_mnt, round(mc) mc, round(vol1h) vol1h, holders, top10, bundler, rug, sniper, smart,
    renowned, dev_hold, tw_token_count, twitter, website, telegram, launchpad, creator, round(skor, 1) skor, gerbang_cakupan, gerbang_hilang,
    gerbang_alasan fitur_angka, sumber_temuan FROM riset_np
    WHERE status = 'antri' AND riset_lolos = 1 AND pertama_pada > ? ORDER BY (sumber_temuan = 'x') DESC, skor DESC LIMIT ?`).all(nowMs, nowMs - JENDELA_DAFTAR_MS, n) as Array<Record<string, unknown>>;
  const tandai = db.prepare("UPDATE riset_np SET didaftar_pada = COALESCE(didaftar_pada, ?), n_didaftar = n_didaftar + 1 WHERE ca = ?");
  db.transaction(() => { for (const k of kandidat) tandai.run(nowMs, k.ca); })();
  const pantau = db.prepare(`SELECT ca, symbol, round((? - dibuat_pada) / 60000.0) umur_mnt, round(mc) mc_awal, twitter, website, creator, putusan_pada, thesis, invalidasi
    FROM riset_np WHERE putusan = 'PANTAU' AND pertama_pada > ? ORDER BY putusan_pada LIMIT ?`).all(nowMs, nowMs - JENDELA_SEMESTA_MS, n);
  const limitTunggu = db.prepare(`SELECT ca, symbol, round(limit_mc) limit_mc, limit_sampai, thesis FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ?
    AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_riset' AND k.ca = riset_np.ca AND (k.pada = riset_np.putusan_pada OR k.status IN ('aktif','belum_selesai')))`).all(nowMs);
  const posisi = db.prepare(`SELECT k.ca, n.symbol, k.harga_masuk, k.harga_terakhir, round(k.harga_terakhir / k.harga_masuk, 2) x, round(k.puncak_x, 2) puncak_x, k.tahap, k.sisa,
    round((? - k.masuk_pada) / 3600000.0, 1) umur_jam, round((? - COALESCE(k.sukses_pada, k.masuk_pada)) / 60000.0) umur_mark_mnt, k.q_gagal, k.jenis_gagal, k.keluar_diputuskan,
    n.thesis, n.invalidasi FROM riset_np_kertas k JOIN riset_np n ON n.ca = k.ca WHERE k.arm = 'np_riset' AND k.status = 'aktif'`).all(nowMs, nowMs);
  return { radar: kvGetJson("riset_np_radar", null), kandidat, pantau, limitTunggu, posisi };
}

export interface PutusanMasuk { ca: string; putusan: PutusanNp; skor?: number; thesis?: string; invalidasi?: string; sumber?: string[]; limitMc?: number; berlakuJam?: number }
/** CLI riset: validasi SEMUA dulu, lalu tulis dalam satu transaksi. ENTRY/LIMIT wajib thesis, invalidasi, dan sumber tidak kosong. */
export function terapkanPutusanNp(daftar: unknown, nowMs = Date.now()): { ok: number; tolak: string[] } {
  const db = getDb();
  const tolak: string[] = [];
  if (!Array.isArray(daftar)) return { ok: 0, tolak: ["bukan array"] };
  const baca = db.prepare("SELECT riset_lolos, riset_alasan, pertama_pada FROM riset_np WHERE ca = ?");
  const nLimitHidup = (db.prepare(`SELECT count(*) n FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ?
    AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_riset' AND k.ca = riset_np.ca AND k.pada = riset_np.putusan_pada)`).get(nowMs) as { n: number }).n;
  let limitBaru = 0;
  const sah: Array<PutusanMasuk & { limitSampai: number | null }> = [];
  const angka = (v: unknown): boolean => v === undefined || (typeof v === "number" && Number.isFinite(v));
  const teks = (v: unknown): boolean => typeof v === "string" && v.trim().length > 0;
  for (const x of daftar as Array<Record<string, unknown>>) {
    const p = x as unknown as PutusanMasuk;
    if (!x || typeof x !== "object" || typeof p.ca !== "string" || !p.ca) { tolak.push(`item cacat: ${JSON.stringify(x).slice(0, 80)}`); continue; }
    if (!PUTUSAN_SAH.includes(p.putusan)) { tolak.push(`${p.ca}: putusan ${String(p.putusan)}`); continue; }
    if (!angka(p.skor) || !angka(p.limitMc) || !angka(p.berlakuJam) || (p.thesis !== undefined && typeof p.thesis !== "string") || (p.invalidasi !== undefined && typeof p.invalidasi !== "string")
      || (p.sumber !== undefined && !(Array.isArray(p.sumber) && p.sumber.every((s) => typeof s === "string")))) { tolak.push(`${p.ca}: tipe kolom salah`); continue; }
    if ((p.putusan === "ENTRY" || p.putusan === "LIMIT") && (!teks(p.thesis) || !teks(p.invalidasi) || !(p.sumber ?? []).some(teks))) { tolak.push(`${p.ca}: ${p.putusan} wajib thesis, invalidasi, dan sumber`); continue; }
    const r = baca.get(p.ca) as { riset_lolos: number | null; riset_alasan: string | null; pertama_pada: number } | undefined;
    if (!r) { tolak.push(`${p.ca}: tidak ada di riset_np`); continue; }
    if ((p.putusan === "ENTRY" || p.putusan === "LIMIT") && r.riset_lolos !== 1) { tolak.push(`${p.ca}: luar semesta — gagal keamanan keras (${r.riset_alasan ?? "?"})`); continue; }
    if (p.putusan !== "KELUAR" && p.putusan !== "HINDARI" && r.pertama_pada <= nowMs - JENDELA_SEMESTA_MS) { tolak.push(`${p.ca}: luar semesta — > 24 j sejak terlihat`); continue; }
    let limitSampai: number | null = null;
    if (p.putusan === "LIMIT") {
      if (!(p.limitMc && p.limitMc > 0)) { tolak.push(`${p.ca}: LIMIT tanpa limitMc`); continue; }
      if (nLimitHidup + limitBaru >= getConfig().risetNp.maksLimitAktif) { tolak.push(`${p.ca}: LIMIT aktif sudah ${getConfig().risetNp.maksLimitAktif}`); continue; }
      limitBaru++;
      limitSampai = nowMs + Math.min(24, Math.max(0.5, p.berlakuJam ?? 6)) * 3_600_000;
    }
    sah.push({ ...p, limitSampai });
  }
  const upd = db.prepare(`UPDATE riset_np SET status = 'diriset', putusan = ?, putusan_pada = ?, putusan_skor = ?, thesis = ?, invalidasi = ?, sumber_json = ?,
    limit_mc = ?, limit_sampai = ?, limit_cek_pada = NULL WHERE ca = ?`);
  const log = db.prepare("INSERT INTO riset_np_putusan (ca, putusan, pada, skor, thesis, invalidasi, sumber_json, limit_mc, limit_sampai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    for (const p of sah) {
      const thesis = (p.thesis ?? "").slice(0, 1500), inval = (p.invalidasi ?? "").slice(0, 500), sumber = JSON.stringify(p.sumber ?? []).slice(0, 3000);
      const lmc = p.putusan === "LIMIT" ? p.limitMc! : null;
      upd.run(p.putusan, nowMs, p.skor ?? null, thesis, inval, sumber, lmc, p.limitSampai, p.ca);
      log.run(p.ca, p.putusan, nowMs, p.skor ?? null, thesis, inval, sumber, lmc, p.limitSampai);
    }
  }).immediate();
  return { ok: sah.length, tolak };
}

export type { JenisGagal };
