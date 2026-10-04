// /cek <CA> [chain] — laporan kelayakan satu token untuk user (7 Sep 2026): pasar, keamanan, holder, siapa yang pegang
// (trader inti F4 / copyfomo / smart money), untung atau floating, rata-rata beli, alert copyfomo, narasi, dan
// verdict saringan F4. Hanya membaca API yang sudah dipakai bot (DexScreener, GMGN) + DB. Tidak membuka posisi.
//
// 10 Sep 2026 (rencana cari-runner §8): dipecah menjadi tiga lapis supaya dashboard "Cek CA" dan Telegram memakai
// data yang sama —
//   ambilSumberCek()   : semua panggilan luar (DexScreener 1× per chain tebakan, GMGN 3×) + bacaan DB → SumberCek
//   susunObjekCek()    : murni (tanpa jaringan) SumberCek → ObjekCek (JSON untuk /api/v2/cek)
//   formatTeksCek()    : ObjekCek → teks Telegram = teks LAMA persis + baris "Volume: …" (label VOLUME-1) + 3 baris
//                        baru (👛 Wallet, 💭 Thesis, 🏃 Runner) + tautan dashboard #cek=<chain>:<ca>
//   laporanCekToken()  : pembungkus lama (/cek) — tidak berubah bagi pemanggil.
// Lapisan wallet (kualitasWalletToken), thesis (thesisToken) dan runner (skorMasukToken) hanya DB.
//
// 3 Okt 2026 (boss: "di ca yang dicek harus ada keterangan ada wallet bagus apa ... yang dibutuhkan filter2, check wallet apa yang ada
// di dalamnya, sisanya cek twitter dan projectnya apakah jalan. sudah profit berapa persen wallet2 bagus ini"): ObjekCek ditambah
// (ADITIF — field lama tetap demi corong/uji) `filter` (filterCek: saringan conviction + bendera early + chip lama, dikelompokkan),
// `walletBagus` (susunWalletBagusCek: roster gabungan walletBagus.ts × top trader/holder GMGN + dompet_beli_alpha + caller KOL terbukti,
// % untung rumus barisDariTrader) dan `sosialTautan` (sosialToken.tautanSosial, tanpa jaringan). Teks /cek Telegram = formatTeksCekV2
// (FILTER → ⭐ WALLET BAGUS → 𝕏 & PROYEK → Caller → Volume → Scan → tautan). /cek kini 4 panggilan GMGN (info, keamanan, top trader 100,
// top holder 100) — dulu 6 karena blokDompetDiToken mengulang 3. formatTeksCek/formatTeksCekLama dipertahankan (uji verbatim).
//
// 3 Okt 2026 (peninjau Astra: kegagalan sumber harus terlihat; data kosong = "belum diketahui"): semua panggilan luar lewat PengambilCek
// (tiruan di uji: _pasangPengambilCekUntukUji); ObjekCek + `sumber[]` (nama, ok, galat, waktuData, dariCache), `dataWallet`
// (LENGKAP/SEBAGIAN/KOSONG/GAGAL — GMGN gagal ≠ "tidak ada wallet bagus"), `deteksi` (terdeteksi otomatis). Filter kontrak: LOLOS hanya
// bila sub-cek inti terbaca, selain itu SEBAGIAN; mint/freeze di EVM "tidak berlaku (EVM)"; global fee di luar Solana TIDAK_BERLAKU. Chain manual tanpa pair & tanpa data GMGN →
// kumpulkanCekTokenRinci kode 404 "tidak ditemukan di chain ini" (dulu 200 objek kosong); DexScreener gagal di semua chain → 502.
//
// 3 Okt 2026 (boss: wallet rugger "harus diketahui (danger)"): `bahaya` = wallet kv dompet_bahaya yang ada di token ini (top trader/holder
// GMGN yang SUDAH diambil + beli terekam bot + degentape dari DB) dengan status pegang/jual. Teks /cek: baris "⛔ WALLET RUGGER (daftar boss)
// ada di token ini — <status>" tepat sesudah judul; dashboard: lencana merah ⛔. Bukan penolakan — peringatan.
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSet } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { fetchTokenInfoRinci, fetchSecurityOpenRinci, fetchTopHoldersMentahRinci, fetchTopTradersMentahRinci, type GmgnTokenInfo, type HasilGmgn } from "../collectors/gmgnOpen.js";
import type { Chain, SecurityReport } from "../collectors/types.js";
import { kualitasWalletToken, type KualitasWalletToken } from "./walletKonfirmasi.js";
import { thesisToken, type ThesisToken } from "./thesisKol.js";
import { alasanScamTransferIn, ringkasTransferIn } from "../keputusan/scamTransferIn.js";
import { skorMasukToken } from "./runnerWatch.js";
import { ringkasKomponenMasuk } from "../runner/skorMasuk.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";
import { kunciCa } from "../pipa/identitas.js";
import { nilaiSaringan } from "./conviction.js";
import { nilaiHolderNewPair, type HolderMentah } from "./bukuCallWallet.js";
import { benderaPonyin, churnBot } from "./early.js";
import { alasanTidakBagus, bacaKonteksKol, daftarWalletBagus, konteksKolKosong, labelSumberWallet, lamaLalu, pctId, pnl30Wallet, teksKategori, usdId, usdTanda, CATATAN_PNL30, CATATAN_VONIS, LEGENDA_KATEGORI, type AnggotaWalletBagus, type KonteksKol } from "./walletBagus.js";
import { cocokkanRoster, posisiBot, ringkasRoster, type AnggotaRoster, type PosisiRoster } from "./dompetDiToken.js";
import { handleKeRoster, labelVonis, muatKonteks, vonisHandle, type VonisHandle } from "./penilaiWalletTelegram.js";
import { chainInternal, type PenilaianDompet } from "./nilaiDompetChain.js";
import { cekSosialToken, denganBatas, tautanSosial, type InfoPairDs, type SosialToken, type TautanSosial } from "./sosialToken.js";
import { bacaJejakBahayaDb, bahayaUntukChain, teksPeringatanBahaya, temuanBahayaDiToken, type DompetBahaya, type JejakBahayaDb, type TemuanBahaya } from "./dompetBahaya.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export interface DsPair {
  chainId?: string; priceUsd?: string; fdv?: number; marketCap?: number; pairCreatedAt?: number; pairAddress?: string;
  liquidity?: { usd?: number }; volume?: { h24?: number; h1?: number; m5?: number };
  txns?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  priceChange?: { h1?: number; h24?: number }; baseToken?: { symbol?: string; name?: string };
  /** 3 Okt 2026: profil token DexScreener (situs & sosial) — sudah ada di respons /tokens/v1, tanpa panggilan tambahan. */
  info?: InfoPairDs;
}
const usd = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "?" : n >= 1000 ? `$${Math.round(n).toLocaleString("en")}` : `$${n.toFixed(2)}`);
const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : `${(x * 100).toFixed(0)}%`);
const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const CHAIN_SAH: Chain[] = ["robinhood", "bsc", "base", "solana", "arc"];
export const chainSah = (c: string | undefined | null): c is Chain => !!c && (CHAIN_SAH as string[]).includes(c);
/** Alamat publik dashboard untuk tautan dari Telegram / Cek CA — config dashboard.urlPublik (5 Okt 2026: https://0xalpha.space lewat
 *  Cloudflare Tunnel; dulu IP tetap http://162.243.55.229:8787 sehingga tombol Back browser kembali ke versi IP). */
export const urlDashboard = (): string => {
  try { return getConfig().dashboard.urlPublik.replace(/\/+$/, ""); } catch { return "https://0xalpha.space"; }
};
export const tautanDashboardCek = (chain: string, ca: string) => `${urlDashboard()}/#cek=${chain}:${ca}`;

export async function pairDexScreener(chain: Chain, ca: string): Promise<DsPair | null> {
  return (await pairDexScreenerRinci(chain, ca)).pair;
}

/** pairDexScreener + keterangan galat (3 Okt 2026): `galat` null & pair null = DexScreener menjawab "tidak ada pair" (bukan gagal). */
export async function pairDexScreenerRinci(chain: Chain, ca: string): Promise<{ pair: DsPair | null; galat: string | null }> {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { pair: null, galat: `DexScreener HTTP ${r.status}` };
    const arr = (await r.json()) as DsPair[];
    if (!Array.isArray(arr)) return { pair: null, galat: "bentuk respons DexScreener tidak dikenal" };
    if (arr.length === 0) return { pair: null, galat: null };
    return { pair: arr.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? null, galat: null };
  } catch (err) { return { pair: null, galat: String(err).replace(/^\w*Error:\s*/, "").slice(0, 120) }; }
}

// ---------------------------------------------------------------------------------------------
// PENGAMBIL (3 Okt 2026): semua panggilan luar Cek CA lewat satu objek supaya uji memakai fetcher tiruan (tanpa jaringan).
// ---------------------------------------------------------------------------------------------
export interface PengambilCek {
  dex(chain: Chain, ca: string): Promise<{ pair: DsPair | null; galat: string | null }>;
  info(chain: Chain, ca: string): Promise<HasilGmgn<GmgnTokenInfo>>;
  sec(chain: Chain, ca: string): Promise<HasilGmgn<SecurityReport>>;
  top(chain: Chain, ca: string): Promise<HasilGmgn<Array<Record<string, unknown>>>>;
  holders(chain: Chain, ca: string): Promise<HasilGmgn<Array<Record<string, unknown>>>>;
}
const PENGAMBIL_BAWAAN: PengambilCek = {
  dex: (chain, ca) => pairDexScreenerRinci(chain, ca),
  info: (chain, ca) => fetchTokenInfoRinci(chain, ca, 0),
  sec: (chain, ca) => fetchSecurityOpenRinci(chain, ca),
  top: (chain, ca) => fetchTopTradersMentahRinci(chain, ca, 100),
  holders: (chain, ca) => fetchTopHoldersMentahRinci(chain, ca, 100),
};
let pengambil: PengambilCek = PENGAMBIL_BAWAAN;
/** UJI: ganti sebagian/semua pengambil dengan tiruan; null = kembali ke bawaan (jaringan sungguhan). */
export function _pasangPengambilCekUntukUji(p: Partial<PengambilCek> | null): void { pengambil = p ? { ...PENGAMBIL_BAWAAN, ...p } : PENGAMBIL_BAWAAN; }
/** Pengaman: pengambil tiruan yang melempar tetap menjadi galat, bukan pengecualian yang menggagalkan seluruh cek. */
const amanGmgn = async <T>(p: Promise<HasilGmgn<T>>): Promise<HasilGmgn<T>> => { try { return await p; } catch (err) { return { data: null, galat: String(err).slice(0, 120) }; } };
const amanDex = async (p: Promise<{ pair: DsPair | null; galat: string | null }>): Promise<{ pair: DsPair | null; galat: string | null }> => { try { return await p; } catch (err) { return { pair: null, galat: String(err).slice(0, 120) }; } };

/** Tebak chain dari bentuk alamat + keberadaan pair di DexScreener. */
export async function tebakChain(ca: string, petunjuk?: string): Promise<{ chain: Chain; pair: DsPair | null } | null> {
  const t = await tebakChainRinci(ca, petunjuk);
  return t.chain ? { chain: t.chain, pair: t.pair } : null;
}

/** tebakChain + jejak tiap chain yang dicoba (galat DexScreener per chain) — dasar status sumber & deteksi otomatis. */
export async function tebakChainRinci(ca: string, petunjuk?: string): Promise<{ chain: Chain | null; pair: DsPair | null; dicoba: Array<{ chain: Chain; galat: string | null }>; waktu: number }> {
  const kandidat: Chain[] = petunjuk ? [petunjuk as Chain] : /^0x[0-9a-fA-F]{40}$/.test(ca) ? ["robinhood", "bsc", "base"] : ["solana"];
  const dicoba: Array<{ chain: Chain; galat: string | null }> = [];
  for (const chain of kandidat) {
    const h = await amanDex(pengambil.dex(chain, ca));
    dicoba.push({ chain, galat: h.galat });
    if (h.pair) return { chain, pair: h.pair, dicoba, waktu: Date.now() };
  }
  return { chain: petunjuk ? (petunjuk as Chain) : null, pair: null, dicoba, waktu: Date.now() };
}

// ---------------------------------------------------------------------------------------------
// 1. Sumber: semua yang dibaca dari luar + DB, dibekukan agar susunObjekCek murni dan bisa diuji
// ---------------------------------------------------------------------------------------------
export interface SumberCek {
  ca: string; chain: Chain; pada: number;
  pair: DsPair | null; info: GmgnTokenInfo | null; sec: SecurityReport | null; top: Array<Record<string, unknown>>;
  inti: Set<string>; handleFomo: Set<string>; walletKe: Map<string, string>; walletKandidat: Map<string, string>;
  alerts: Array<{ pada: number; handle: string; arah: string; size_usd: number; harga: number | null; mcap_usd?: number | null }>;
  tok: { id: number; narrative_tags: string | null; last_score: number | null; symbol: string | null } | null;
  batas: { alertFomoMcapMaksUsd: number; alertFomoUmurMaksJam: number; top10MaksPct: number; maksKelipatanDariTrader: number };
  watch: { tier: number; masuk_pada: number; keluar_pada: number | null; state_pra: string; skor_terakhir: number | null; sumber_json: string | null } | null;
  wallet: KualitasWalletToken | null;
  thesis: ThesisToken;
  runner: ReturnType<typeof skorMasukToken>;
  // ---- 3 Okt 2026 (OPSIONAL, aditif) ----
  /** top holder GMGN mentah (100) — hanya bila ambilSumberCek(…, { holders: true }) (jalur /cek & dashboard, bukan pipa) */
  holders?: Array<Record<string, unknown>>;
  /** roster wallet bagus chain ini + konteks KOL + PnL 30 hari (dompet_pnl) per kunci roster — diisi sumberDbCek.
   *  `vonis` (3 Okt 2026) = penilaiWalletTelegram.vonisHandle untuk chain ini (SATU vonis dengan kartu Telegram): caller alert tanpa
   *  wallet di top 100 hanya menjadi baris ⭐ bila BAGUS; selain itu masuk kolLain dengan alasannya. Absen → tidak ada baris alert. */
  bagus?: { roster: Map<string, AnggotaWalletBagus>; kol: (h: string) => KonteksKol | null; pnl30?: Map<string, { usd: number | null; lolos: boolean; winrate?: number | null }>; vonis?: (h: string) => VonisHandle };
  /** 3 Okt 2026: galat membaca roster (bagus absen karena galat, BUKAN roster kosong) — teks "❔ roster tak terbaca" */
  bagusGalat?: string | null;
  /** beli wallet roster yang terekam bot (dompet_beli_alpha, PK chain+ca+wallet) */
  beliBot?: Array<{ wallet: string; t: number; u: number | null }>;
  // ---- 3 Okt 2026 (OPSIONAL, aditif; temuan peninjau: kegagalan sumber harus terlihat) ----
  /** status tiap sumber luar (DexScreener, GMGN info/keamanan/top trader/top holder). Absen = sumber tidak dicatat (SumberCek uji lama). */
  sumberStatus?: StatusSumber[];
  /** chain dideteksi otomatis (form "auto") — `dicoba` = chain yang ditanyakan ke DexScreener */
  deteksi?: { otomatis: boolean; dicoba: Chain[] };
  // ---- 3 Okt 2026 (OPSIONAL, aditif): wallet bahaya (kv dompet_bahaya) yang berlaku di chain ini + jejaknya di DB (dompet_beli_alpha, dt_tape) ----
  bahaya?: { daftar: DompetBahaya[]; jejak: JejakBahayaDb[] };
}

/** Status satu sumber data Cek CA. ok=false → `galat` terisi; data yang kosong dari sumber gagal = "belum diketahui", bukan nol. */
export interface StatusSumber { nama: string; ok: boolean; galat: string | null; waktuData: number | null; dariCache: boolean }
/** Kelengkapan data wallet (top trader + top holder GMGN) — "GMGN gagal" TIDAK sama dengan "tidak ada wallet bagus". */
export interface DataWalletCek { status: "LENGKAP" | "SEBAGIAN" | "KOSONG" | "GAGAL"; nTopTrader: number | null; nTopHolder: number | null; galat: string[] }

export const NAMA_SUMBER = { dex: "DexScreener", info: "GMGN token info", sec: "GMGN keamanan", top: "GMGN top trader", holders: "GMGN top holder" } as const;

/** Murni: kelengkapan data wallet dari status sumber (bila ada) atau dari isi daftar (SumberCek tanpa sumberStatus). */
export function dataWalletDari(s: Pick<SumberCek, "top" | "holders" | "sumberStatus">): DataWalletCek {
  const st = (nama: string) => s.sumberStatus?.find((x) => x.nama === nama) ?? null;
  const sTop = st(NAMA_SUMBER.top), sHol = st(NAMA_SUMBER.holders);
  const topGagal = !!sTop && !sTop.ok;
  const holDiminta = !!sHol || s.holders !== undefined;
  const holGagal = !!sHol && !sHol.ok;
  const nTopTrader = topGagal ? null : s.top.length;
  const nTopHolder = !holDiminta || holGagal ? null : (s.holders ?? []).length;
  const galat = [sTop && !sTop.ok ? `${sTop.nama}: ${sTop.galat ?? "gagal"}` : null, sHol && !sHol.ok ? `${sHol.nama}: ${sHol.galat ?? "gagal"}` : null].filter((x): x is string => !!x);
  const nGagal = (topGagal ? 1 : 0) + (holGagal ? 1 : 0);
  const nDiminta = 1 + (holDiminta ? 1 : 0);
  const status: DataWalletCek["status"] = nGagal === nDiminta ? "GAGAL" : nGagal > 0 ? "SEBAGIAN" : (nTopTrader ?? 0) + (nTopHolder ?? 0) === 0 ? "KOSONG" : "LENGKAP";
  return { status, nTopTrader, nTopHolder, galat };
}

// Daftar handle copyfomo (SELECT DISTINCT lower(handle) FROM kol_alert = pindaian penuh tabel) — dulu tiap /cek; kini cache memori 10 mnt.
const CACHE_HANDLE_FOMO_MS = 10 * 60_000;
let cacheHandleFomo: { pada: number; isi: Set<string> } | null = null;
/** UJI: kosongkan cache handle copyfomo (uji yang menyisipkan kol_alert lalu memanggil sumberDbCek). */
export function _resetCacheCekUntukUji(): void { cacheHandleFomo = null; }

/** Bacaan DB saja (tanpa jaringan) untuk satu CA di satu chain. */
export function sumberDbCek(chain: Chain, ca: string, pada = Date.now()): Omit<SumberCek, "pair" | "info" | "sec" | "top" | "pada" | "ca" | "chain"> {
  const db = getDb();
  const cfg = getConfig();
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  if (!cacheHandleFomo || Date.now() - cacheHandleFomo.pada > CACHE_HANDLE_FOMO_MS) {
    cacheHandleFomo = { pada: Date.now(), isi: new Set((db.prepare("SELECT DISTINCT lower(handle) AS h FROM kol_alert").all() as Array<{ h: string }>).map((x) => x.h)) };
  }
  const handleFomo = cacheHandleFomo.isi;
  // Hanya wallet TERVERIFIKASI (alamat profil Fomo / ≥2 bukti kuat) yang disebut trader dan dihitung; wallet tebakan
  // ditampilkan sebagai "kandidat … (belum pasti)" tanpa dihitung (8 Sep 2026, StockCat: 0x24e9… "Binkieee" ternyata bukan).
  const walletKe = new Map<string, string>();
  for (const w of walletFomoTerpercaya(chain, cfg.fomoWallet.minHits)) walletKe.set(w.wallet.toLowerCase(), w.handle);
  const walletKandidat = new Map<string, string>();
  for (const w of db.prepare("SELECT lower(wallet) AS w, handle FROM fomo_wallet WHERE chain = ?").all(chain) as Array<{ w: string; handle: string }>) if (!walletKe.has(w.w)) walletKandidat.set(w.w, w.handle);
  const alerts = db.prepare("SELECT pada, handle, arah, size_usd, harga, mcap_usd FROM kol_alert WHERE lower(ca) = lower(?) ORDER BY pada DESC LIMIT 12").all(ca) as SumberCek["alerts"];
  const tok = (db.prepare("SELECT id, narrative_tags, last_score, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as SumberCek["tok"] | undefined) ?? null;
  const adaWatch = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mikro_watch'").get();
  const watch = tok && adaWatch ? ((db.prepare("SELECT tier, masuk_pada, keluar_pada, state_pra, skor_terakhir, sumber_json FROM mikro_watch WHERE token_id = ?").get(tok.id) as SumberCek["watch"]) ?? null) : null;
  let wallet: KualitasWalletToken | null = null;
  if (tok) { try { wallet = kualitasWalletToken(tok.id, pada); } catch { wallet = null; } }
  let thesis: ThesisToken;
  try { thesis = thesisToken(ca, chain); } catch { thesis = { ca, chain, jumlahCaller: 0, perCaller: [], konfluensi: { copyfomo: 0, alpha: 0, china: 0, rhTape: 0, total: 0, jendelaJam: 24 }, conviction: [], ringkasan: "thesis tidak terbaca" }; }
  let runner: SumberCek["runner"] = null;
  if (tok) { try { runner = skorMasukToken(tok.id, pada); } catch { runner = null; } }
  // 3 Okt 2026: roster wallet bagus (walletBagus.ts) + PnL 30 hari per anggota bagus (lookup PK dompet_pnl) + beli terekam bot
  let bagus: SumberCek["bagus"];
  let bagusGalat: string | null = null;
  try {
    const kol = bacaKonteksKol(db);
    const roster = daftarWalletBagus(chain, db, kol);
    const pnl30 = new Map<string, { usd: number | null; lolos: boolean; winrate: number | null }>();
    for (const a of roster.values()) { if (!a.bagus) continue; const p = pnl30Wallet(db, chain, a.wallet); if (p) pnl30.set(a.kunci, { usd: p.usd, lolos: p.lolos, winrate: p.winrate }); }
    const konteksP = muatKonteks(db), hr = handleKeRoster(db, chain);
    bagus = { roster, kol, pnl30, vonis: (h: string) => vonisHandle(h, chain, konteksP, hr) };
  } catch (err) { bagus = undefined; bagusGalat = String(err).replace(/^Error:\s*/, "").slice(0, 120); }
  let beliBot: NonNullable<SumberCek["beliBot"]> = [];
  try { beliBot = db.prepare("SELECT wallet, MIN(ts) t, SUM(usd) u FROM dompet_beli_alpha WHERE chain = ? AND ca = ? GROUP BY wallet").all(chain, kunciCa(chain, ca)) as typeof beliBot; } catch { beliBot = []; }
  // 3 Okt 2026: wallet bahaya chain ini + jejak DB (tanpa jaringan; kosong → tanpa kueri)
  let bahaya: SumberCek["bahaya"];
  try { const daftar = bahayaUntukChain(chain, db); bahaya = { daftar, jejak: daftar.length ? bacaJejakBahayaDb(db, chain, ca, daftar) : [] }; } catch { bahaya = undefined; }
  return {
    inti, handleFomo, walletKe, walletKandidat, alerts, tok,
    batas: { alertFomoMcapMaksUsd: cfg.uji.alertFomoMcapMaksUsd, alertFomoUmurMaksJam: cfg.uji.alertFomoUmurMaksJam, top10MaksPct: cfg.gmgnTrade.top10MaksPct, maksKelipatanDariTrader: cfg.gmgnTrade.maksKelipatanDariTrader },
    watch, wallet, thesis, runner, bagus, bagusGalat, beliBot, bahaya,
  };
}

/** Semua panggilan luar: DexScreener (tebak chain) + GMGN 3× (info, keamanan, top trader) — sama persis dengan /cek lama.
 *  `opsi.holders` (3 Okt 2026, jalur /cek & dashboard): + top holder GMGN 100 (wallet bagus yang pegang tapi tak masuk top trader).
 *  corong.ts / bandingBadi.ts (pipa) memanggil tanpa opsi → biaya pipa tidak berubah. */
export async function ambilSumberCek(caInput: string, chainOpt?: string, opsi: { holders?: boolean } = {}): Promise<SumberCek | null> {
  return (await ambilSumberCekRinci(caInput, chainOpt, opsi)).s;
}

/** Hasil ambilSumberCekRinci: `s` null → `kode` & `alasan` menjelaskan (404 tidak ditemukan, 502 sumber gagal, 400 argumen). */
export interface HasilAmbilCek { s: SumberCek | null; kode: 400 | 404 | 502 | null; alasan: string | null }

/**
 * ambilSumberCek + alasan bila gagal (3 Okt 2026). `opsi.tolakTakDitemukan` (jalur /cek & dashboard): chain dipilih MANUAL tetapi
 * DexScreener tidak punya pair DAN GMGN token info kosong → 404 "tidak ditemukan di chain ini" (dulu 200 objek kosong); GMGN info
 * diambil dulu supaya 3 panggilan GMGN lain tidak terbuang. Tanpa opsi itu (pipa corong/bandingBadi) perilaku lama: objek tetap dibuat.
 */
export async function ambilSumberCekRinci(caInput: string, chainOpt?: string, opsi: { holders?: boolean; tolakTakDitemukan?: boolean } = {}): Promise<HasilAmbilCek> {
  if (!caInput || !caInput.trim()) return { s: null, kode: 400, alasan: "CA tidak diberikan" }; // argumen wajib hilang, bukan token tanpa data
  const ca = caInput.trim();
  const petunjuk = chainOpt && chainOpt !== "auto" ? chainOpt : undefined;
  const tebak = await tebakChainRinci(ca, petunjuk);
  const galatDex = tebak.dicoba.filter((d) => d.galat);
  const stDex: StatusSumber = { nama: NAMA_SUMBER.dex, ok: !!tebak.pair || galatDex.length < tebak.dicoba.length, galat: galatDex.length ? galatDex.map((d) => `${d.chain}: ${d.galat}`).join(" · ") : null, waktuData: tebak.waktu, dariCache: false };
  if (!tebak.chain) {
    const semuaGagal = tebak.dicoba.length > 0 && galatDex.length === tebak.dicoba.length;
    const daftar = tebak.dicoba.map((d) => d.chain).join("/");
    return semuaGagal
      ? { s: null, kode: 502, alasan: `DexScreener gagal saat mendeteksi chain (${stDex.galat}) — coba lagi atau pilih chain manual` }
      : { s: null, kode: 404, alasan: `pair tidak ditemukan untuk ${ca} di ${daftar}${galatDex.length ? ` (sebagian gagal: ${stDex.galat})` : ""}` };
  }
  const chain = tebak.chain, pair = tebak.pair;
  const status = (nama: string, h: { galat: string | null }, waktu: number): StatusSumber => ({ nama, ok: !h.galat, galat: h.galat, waktuData: waktu, dariCache: false });
  const tunggu = async <T>(p: Promise<HasilGmgn<T>>): Promise<{ h: HasilGmgn<T>; t: number }> => { const h = await amanGmgn(p); return { h, t: Date.now() }; };
  let pInfo = tunggu(pengambil.info(chain, ca));
  if (!pair && opsi.tolakTakDitemukan) {
    const i = await pInfo;
    const adaData = !!i.h.data && (i.h.data.price !== null || i.h.data.holderCount !== null || i.h.data.mcap !== null);
    if (!adaData) {
      const gagalSemua = !!stDex.galat && !!i.h.galat && !/kode/i.test(i.h.galat);
      return gagalSemua
        ? { s: null, kode: 502, alasan: `sumber gagal di ${chain}: DexScreener (${stDex.galat}) · GMGN (${i.h.galat})` }
        : { s: null, kode: 404, alasan: `tidak ditemukan di chain ini (${chain}): DexScreener tanpa pair${stDex.galat ? ` (${stDex.galat})` : ""}, GMGN tanpa data token — coba "auto" atau chain lain` };
    }
    pInfo = Promise.resolve(i);
  }
  const [info, sec, top, hol] = await Promise.all([
    pInfo,
    tunggu(pengambil.sec(chain, ca)),
    tunggu(pengambil.top(chain, ca)),
    opsi.holders ? tunggu(pengambil.holders(chain, ca)) : Promise.resolve(null),
  ]);
  const pada = Date.now();
  const sumberStatus: StatusSumber[] = [
    stDex, status(NAMA_SUMBER.info, info.h, info.t), status(NAMA_SUMBER.sec, sec.h, sec.t), status(NAMA_SUMBER.top, top.h, top.t),
    ...(hol ? [status(NAMA_SUMBER.holders, hol.h, hol.t)] : []),
  ];
  const s: SumberCek = {
    ca, chain, pada, pair, info: info.h.data, sec: sec.h.data, top: top.h.data ?? [], ...(hol ? { holders: hol.h.data ?? [] } : {}),
    ...sumberDbCek(chain, ca, pada), sumberStatus, deteksi: { otomatis: !petunjuk, dicoba: tebak.dicoba.map((d) => d.chain) },
  };
  return { s, kode: null, alasan: null };
}

// ---------------------------------------------------------------------------------------------
// 2. Objek hasil (bentuk untuk /api/v2/cek dan tab Cek CA)
// ---------------------------------------------------------------------------------------------
export type HasilSaring = "LOLOS" | "TOLAK" | "TIDAK_TAHU";
export interface TraderCek {
  addr: string; label: string; jenis: "inti" | "fomo" | "kandidat" | "smart"; handle: string | null; twitter: string | null; nama: string | null; tags: string[];
  beliUsd: number; avg: number | null; kiniPct: number | null; pegang: boolean; usdPegang: number | null; floatingPct: number; realisasi: number;
}
export interface HolderTopCek { addr: string; handle: string | null; twitter: string | null; nama: string | null; tags: string[]; usd: number | null; beliUsd: number | null; floatingPct: number | null; realisasi: number | null; buruk: string[] }
export interface ObjekCek {
  ca: string; chain: Chain; simbol: string; nama: string | null; pada: number; tokenId: number | null;
  pasar: { harga: number | null; mc: number | null; liq: number | null; umurMenit: number | null; pairCreatedAt: number | null; vol24: number | null; vol1: number | null; turnover: number | null; volPerHolder: number | null; beli1: number | null; jual1: number | null; hargaH1Pct: number | null; hargaH24Pct: number | null; sumberHarga: "dexscreener" | "gmgn" | null;
    /** 3 Okt 2026 (aditif, opsional demi cache lama): asal angka `mc` — "mc" DexScreener marketCap, "fdv" DexScreener FDV (marketCap kosong),
     *  "gmgn" GMGN mcap; null bila mc tak diketahui. umurTokenMenit = umur TOKEN dari GMGN creation_timestamp (umurMenit = umur PAIR). */
    mcJenis?: "mc" | "fdv" | "gmgn" | null; umurTokenMenit?: number | null };
  /** mintFreezeDicek (3 Okt 2026): false di chain EVM — GMGN hanya membaca mint/freeze authority Solana; null di EVM = "tidak berlaku (EVM)", bukan "tidak" */
  keamanan: { adaData: boolean; honeypot: boolean | null; pajakBeliPct: number | null; pajakJualPct: number | null; mintable: boolean | null; openSource: boolean | null; lpLockedPct: number | null; lpLockedOrBurned: boolean | null; freezeAuthority: boolean | null; mintAuthority: boolean | null; creatorPct: number | null; lockedRatio: number | null; mintFreezeDicek?: boolean };
  distribusi: { holderCount: number | null; top10Pct: number | null; bundlePct: number | null; sniperPct: number | null; devPct: number | null; freshPct: number | null; ratWalletPct: number | null; botDegenPct: number | null; smartMoney: number | null; kol: number | null; launchpad: string | null; launchpadProgress: number | null; holdersTop: HolderTopCek[]; txIn?: { total: number; nDidebu: number; pctDidebu: number; nKol: number; nKolDidebu: number; nKolBeli: number; kolDidebu: string[]; scam: string | null } };
  trader: { nOrang: number; nPegang: number; nSudahJual: number; realisasi: number; pctUntung: number; medianFloatingPct: number | null; nSiapKabur: number; nFomo: number; nInti: number; nSmart: number; daftar: TraderCek[]; baris: string[] };
  alert: { n: number; nBeliInti: number; hargaTraderPertama: number | null; daftar: Array<{ pada: number; handle: string; inti: boolean; arah: string; sizeUsd: number; harga: number | null; kiniPct: number | null }>; teks: string };
  saringanF4: { gagal: number; lolos: boolean; cek: Array<{ nama: string; hasil: HasilSaring; nilai: string; teks: string }> };
  narasi: { tags: string | null; skorBot: number | null };
  wallet: KualitasWalletToken | null;
  thesis: ThesisToken;
  runner: { ada: true; skor: number; skorHalus: number; state: string | null; lintasan: string; menitData: number; komponen: Array<{ nama: string; poin: number | null; maks: number; bobot: number; detail: string }>; ringkasKomponen: string; hardFilter: { lolos: boolean; alasan: string[] }; tanda: Record<string, boolean | number | null>; catatan: string[]; runnerScore: { skor: number; state: string | null; dataCukup: boolean } | null; harga: number | null; liq: number | null; net5: number; net15: number } | { ada: false; alasan: string; menitData: number };
  /** kolektorJalan/kolektorAlasan (3 Okt 2026, aditif): kolektor mikro benar-benar jalan? (statusKolektorMikro) — tombol Pantau mati bila tidak */
  pantau: { dipantau: boolean; sejak: number | null; keluarPada: number | null; tier: number | null; state: string | null; skorTerakhir: number | null; menitData: number; kolektorJalan?: boolean; kolektorAlasan?: string };
  tautan: { dashboard: string; gmgn: string };
  verdict: { f4: string; runner: string };
  // ---- 3 Okt 2026 (aditif; cache kv cek_ lama ≤ 60 dtk belum memuatnya → frontend wajib punya cadangan) ----
  filter: FilterCek;
  walletBagus: WalletBagusCek;
  sosialTautan: TautanSosial;
  // ---- 3 Okt 2026 (aditif; peninjau Astra: kegagalan sumber harus terlihat, data kosong = "belum diketahui") ----
  /** status tiap sumber luar; [] = tidak tercatat (objek dari SumberCek uji/pipa lama) */
  sumber: StatusSumber[];
  /** kelengkapan data wallet GMGN: GAGAL/SEBAGIAN berarti "tidak ada wallet bagus" BELUM bisa disimpulkan */
  dataWallet: DataWalletCek;
  /** chain dideteksi otomatis? (form "auto") — null bila tidak tercatat */
  deteksi: { otomatis: boolean; dicoba: Chain[] } | null;
  // ---- 3 Okt 2026 (aditif, opsional demi cache kv lama): WALLET BAHAYA (rugger daftar boss) di token ini ----
  /** nDaftar = entri kv dompet_bahaya yang berlaku di chain ini; temuan = yang ada di token (status pegang/jual); teks = baris peringatan */
  bahaya?: BahayaCek;
}
export interface BahayaCek { nDaftar: number; temuan: TemuanBahaya[]; teks: string | null }

/** Murni: wallet bahaya di token dari top trader/holder GMGN yang sudah diambil + beli terekam bot + jejak DB. Tanpa s.bahaya → kosong. */
export function susunBahayaCek(s: Pick<SumberCek, "chain" | "top" | "holders" | "beliBot" | "bahaya">): BahayaCek {
  const daftar = s.bahaya?.daftar ?? [];
  if (!daftar.length) return { nDaftar: 0, temuan: [], teks: null };
  const temuan = temuanBahayaDiToken(s.chain, { top: s.top, holders: s.holders ?? [], beliBot: s.beliBot ?? [], jejakDb: s.bahaya?.jejak ?? [] }, daftar);
  return { nDaftar: daftar.length, temuan, teks: teksPeringatanBahaya(temuan) };
}

export type KunciFilterCek = "kontrak" | "likuiditas" | "distribusi" | "holder_asli" | "aktivitas" | "fee" | "kejar" | "jejak_dev";
/** SEBAGIAN (3 Okt 2026) = sebagian sub-cek inti terbaca, sisanya belum diketahui (dulu tetap "LOLOS" — menyesatkan).
 *  TIDAK_BERLAKU (3 Okt 2026, aditif) = cek ini tidak ada artinya di chain token (global fee di luar Solana) — BUKAN "belum diketahui". */
export type HasilFilterCek = "LOLOS" | "GAGAL" | "PERINGATAN" | "SEBAGIAN" | "TIDAK_TAHU" | "TIDAK_BERLAKU";
export interface FilterCek {
  /** nSebagian (3 Okt 2026, opsional demi cache kv lama) */
  lolos: boolean; nGagal: number; nPeringatan: number; nTidakTahu: number; nSebagian?: number;
  item: Array<{ kunci: KunciFilterCek; nama: string; hasil: HasilFilterCek; nilai: string; alasan: string[] }>;
}
export interface BarisWalletBagusCek {
  wallet: string; nama: string; kategori: string; sumber: Array<"pilihan" | "riset" | "roster" | "fomo" | "alert">;
  kol: null | { handle: string; kelas: "A" | "B" | null; inti: boolean; rapor: string | null; followers: number | null; pnlFomo30Usd: number | null };
  pnl30: null | { usd: number | null; lolos: boolean; winrate?: number | null };
  mcMasuk: number | null; modalUsd: number | null; nilaiKiniUsd: number | null; untungUsd: number | null; untungPct: number | null; kiniPct: number | null;
  /** "jual_alert" (3 Okt 2026) = baris alert KOL yang sudah mengirim alert JUAL — sisa posisi tak terbaca (dulu "sebagian") */
  persenTerjual: number | null; status: "pegang" | "sebagian" | "keluar" | "tak_tahu" | "jual_alert"; sejak: number | null; transferTanpaModal: boolean;
  sumberPosisi: "gmgn" | "bot" | "alert"; thesis: null | { teks: string; pada: number; jenis: string };
  // ---- 3 Okt 2026 (aditif; boss: "semua wallet2 bagus ada keterangannya") ----
  /** kategori dalam kata ("conviction holder, repeat winner"); "" bila tanpa kategori */
  ketKategori?: string;
  /** alasan wallet ini bagus (pilihan boss / roster Fomo / kelas A / untung nyata 30 hari …) */
  alasanBagus?: string[];
  skor5?: number | null;
  // ---- 3 Okt 2026 (aditif, agen sambung; opsional demi cache kv lama) ----
  /** penilaian NILAI-POSISI-1 wallet ini DI CHAIN TOKEN INI (nilaiDompetChain.penilaianDompet lewat roster). Baris "alert" tanpa wallet
   *  roster = wallet acuan handle (vonisHandle). null = belum dinilai / alamat tak dikenal — tampil "belum dinilai", BUKAN nol. */
  penilaian?: PenilaianDompet | null;
  /** floating (posisiDompetDiToken) — hanya bila masih pegang/sebagian; null bila keluar / tak tahu */
  floatingPct?: number | null; floatingUsd?: number | null;
}
export interface WalletBagusCek {
  nRoster: number;
  /** 3 Okt 2026 (opsional demi cache lama): roster tak terbaca (galat) vs kosong; kandidat chain ini & yang belum dinilai NILAI-POSISI-1 —
   *  supaya "roster kosong" tidak menyamarkan "job penilaian belum jalan" atau "galat baca". */
  galatRoster?: string | null; nKandidat?: number; nBelumDinilai?: number;
  /** 3 Okt 2026 (aditif, opsional): rincian kandidat chain ini — jumlah per vonis tampilan (UNTUNG … BELUM_DINILAI) + kedaluwarsa + gagal
   *  pengambilan terakhir. Dipakai teks kosong "tidak ada kandidat yang memenuhi kriteria penilaian saat ini" beserta alasannya. */
  alasanKandidat?: { perVonis: Record<string, number>; kedaluwarsa: number; gagal: number };
  /** chain token (3 Okt 2026, opsional demi cache lama) — untuk teks "belum dinilai di <chain>" */
  chain?: string;
  ringkas: {
    /** nTakTahu (3 Okt 2026, opsional demi cache lama) = status pegang tak terbaca (baris bot/alert), TIDAK ikut nPegang/conviction */
    nDi: number; nPegang: number; nSebagian: number; nKeluar: number; nTakTahu?: number; modalUsd: number | null; untungUsd: number | null; untungPct: number | null;
    medianPct: number | null; nUntung: number; nDinilai: number; conviction: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG"; skorConviction: number;
    tanda: "EXIT" | "SEBAGIAN" | null; teksTanda: string | null;
    /** 3 Okt 2026 (opsional demi cache lama): masih memegang = pegang + sebagian (status terbaca); perlu pembaruan = penilaian kualitas
     *  belum ada / kedaluwarsa / pengambilan terakhir gagal (perluPembaruanPenilaian) */
    nMemegang?: number; nPerluPembaruan?: number;
  };
  daftar: BarisWalletBagusCek[];
  kolLain: string[];
}

const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;

// ---------------------------------------------------------------------------------------------
// 2a. FILTER Cek CA (3 Okt 2026) — fungsi murni (config in-memory, tanpa jaringan/DB). Ambang HANYA yang sudah ada:
//   saringan pertama conviction (conviction.nilaiSaringan + config conviction.saringan, newPairJam bukuCall.wallet) — alasan = GAGAL,
//   label = PERINGATAN; bendera early (benderaPonyin/churnBot + config early.bendera); holder curiga (nilaiHolderNewPair, config
//   bukuCall.wallet); likuiditas & perputaran & "jangan kejar" dari saringan F4 lama di bawah; chip sniper/dev/rat dari tab Cek CA.
// ---------------------------------------------------------------------------------------------
/** Dipindah dari chip tab Cek CA (src2/dashboard/public/index.html:1119-1126, warna "buruk" sejak 10 Sep 2026) — angka sama persis. */
export const AMBANG_CHIP_CEK = { sniperMaks: 0.2, devMaks: 0.1, ratMaks: 0.2 } as const;
/** Saringan F4 lama di susunObjekCek ("likuiditas ≥ $10k", "perputaran < 40×"). */
export const AMBANG_F4_CEK = { liqMinUsd: 10_000, perputaranMaks: 40 } as const;
const NAMA_FILTER: Record<KunciFilterCek, string> = {
  kontrak: "Kontrak", likuiditas: "Likuiditas", distribusi: "Distribusi", holder_asli: "Holder asli", aktivitas: "Aktivitas", fee: "Global fee", kejar: "Harga (jangan kejar)", jejak_dev: "Jejak dev",
};
const URUT_FILTER: KunciFilterCek[] = ["kontrak", "likuiditas", "distribusi", "holder_asli", "aktivitas", "fee", "kejar", "jejak_dev"];
const pctBulat = (x: number) => `${Math.round(x * 100)} %`;
/** Angka ketat: null/""/boolean/undefined → null (num() lama mengubah null menjadi 0). */
const angka = (v: unknown): number | null => (v === null || v === undefined || v === "" || typeof v === "boolean" ? null : num(v));

export function filterCek(s: SumberCek, harga: number | null, mc: number | null, liq: number | null, turnover: number | null): FilterCek {
  const cfg = getConfig();
  const isi = new Map<KunciFilterCek, { gagal: string[]; peringatan: string[]; nilai: string[]; ada: boolean }>(URUT_FILTER.map((k) => [k, { gagal: [], peringatan: [], nilai: [], ada: false }]));
  const g = (k: KunciFilterCek, t: string) => { const x = isi.get(k)!; x.gagal.push(t); x.ada = true; };
  const w = (k: KunciFilterCek, t: string) => { const x = isi.get(k)!; x.peringatan.push(t); x.ada = true; };
  const v = (k: KunciFilterCek, t: string) => { const x = isi.get(k)!; x.nilai.push(t); x.ada = true; };
  const info = s.info;
  const raw = (info?.raw ?? {}) as Record<string, unknown>;
  const stat = (raw.stat ?? {}) as Record<string, unknown>, hrg = (raw.price ?? {}) as Record<string, unknown>, dev = (raw.dev ?? {}) as Record<string, unknown>;

  // 1) saringan pertama conviction (rug keras, bot/degen, bundler, top-10, perputaran bot, scam transfer-in, global fee)
  const sar = nilaiSaringan({ sec: s.sec, info: info ? { raw, mcap: info.mcap, price: info.price } : null, traders: s.top.length ? s.top : null, chain: s.chain, nowMs: s.pada },
    { ...cfg.conviction.saringan, newPairJam: cfg.bukuCall.wallet.newPairJam });
  const kelompok = (t: string): KunciFilterCek => /scam transfer-in/i.test(t) ? "holder_asli" : /honeypot|pajak|mint|freeze/i.test(t) ? "kontrak" : /top-10|bundler/i.test(t) ? "distribusi" : /global fee/i.test(t) ? "fee" : "aktivitas";
  for (const a of sar.alasan) g(kelompok(a), a);
  for (const l of sar.label) { const t = l.replace(/\s*[⚠✅]\s*$/u, "").trim(); if (/✅\s*$/u.test(l)) v(kelompok(l), t); else w(kelompok(l), t); }
  // 3 Okt 2026 (peninjau Astra): "Kontrak LOLOS" hanya bila SUB-CEK INTI terbaca — honeypot, pajak beli, pajak jual, dan di Solana mint &
  // freeze authority. Sebagian kosong → SEBAGIAN dengan rincian "belum terbaca: …". Di EVM GMGN tidak membaca mint/freeze → ditulis
  // "mint/freeze authority: tidak berlaku (EVM)", BUKAN "mint tidak" (dulu `isMintable || mintAuthority` null → "tidak" = klaim palsu).
  let kontrakBelum: string[] = [];
  if (s.sec) {
    const sec = s.sec, evm = s.chain !== "solana";
    isi.get("kontrak")!.ada = true;
    kontrakBelum = subCekKontrakBelum(sec, s.chain);
    if (!isi.get("kontrak")!.gagal.length) {
      const yaTidak = (b: boolean | null, ya: string, tidak: string) => (b === null ? "?" : b ? ya : tidak);
      v("kontrak", [
        `honeypot ${yaTidak(sec.isHoneypot, "YA", "tidak")}`,
        `pajak ${sec.buyTaxPct ?? "?"}/${sec.sellTaxPct ?? "?"} %`,
        evm ? "mint/freeze authority: tidak berlaku (EVM)" : `mint ${yaTidak(sec.mintAuthority ?? sec.isMintable, "aktif", "dicabut")} · freeze ${yaTidak(sec.freezeAuthority, "aktif", "dicabut")}`,
        ...(kontrakBelum.length ? [`belum terbaca: ${kontrakBelum.join(", ")}`] : []),
      ].join(" · "));
    }
  }
  const top10 = angka(stat.top_10_holder_rate) ?? info?.top10Pct ?? null;
  const bundler = angka(stat.top_bundler_trader_percentage) ?? info?.bundleRatio ?? null;
  if (top10 !== null || bundler !== null) v("distribusi", [top10 !== null ? `top-10 ${pctBulat(top10)}` : null, bundler !== null ? `bundler ${pctBulat(bundler)}` : null].filter(Boolean).join(" · "));
  const botDegen = angka(stat.bot_degen_rate) ?? info?.botDegenRate ?? null;
  if (botDegen !== null) v("aktivitas", `bot/degen ${pctBulat(botDegen)}`);
  if (s.top.length >= 5) isi.get("holder_asli")!.ada = true;

  // 2) likuiditas & perputaran (saringan F4 lama)
  // 3 Okt 2026 (Astra 0240 #1): ambang & asal angka disebut — "pool terbesar DexScreener" atau GMGN; ambang = saringan F4 lama
  const asalLiq = s.pair?.liquidity?.usd != null ? "pool terbesar DexScreener" : "GMGN";
  const ambangLiq = `ambang saringan F4 lama ≥ ${usdId(AMBANG_F4_CEK.liqMinUsd)}`;
  if (liq !== null) { if (liq < AMBANG_F4_CEK.liqMinUsd) g("likuiditas", `likuiditas ${usdId(liq)} (${asalLiq}) < ${usdId(AMBANG_F4_CEK.liqMinUsd)} — ambang saringan F4 lama`); else v("likuiditas", `${usdId(liq)} (${asalLiq}) · ${ambangLiq}`); }
  if (turnover !== null) { if (turnover >= AMBANG_F4_CEK.perputaranMaks) w("aktivitas", `perputaran vol 24j ÷ likuiditas ${turnover.toFixed(0)}× (≥ ${AMBANG_F4_CEK.perputaranMaks}×)`); else v("aktivitas", `perputaran ${turnover.toFixed(1).replace(".", ",")}×`); }

  // 3) holder curiga (>2 %/wallet, saldo seragam, funder sama) dari top holder mentah
  const holders = (s.holders ?? []) as HolderMentah[];
  if (holders.length) {
    const h = nilaiHolderNewPair(holders, s.chain, cfg.bukuCall.wallet);
    if (h.label === "curiga") w("holder_asli", `holder curiga: ${h.alasan.join("; ")}`); else if (h.label === "bersih") v("holder_asli", "holder bersih");
  }

  // 4) bendera early (Ponyin): wallet fresh, saldo SOL top holder kecil, sudah pump sejak alert pertama
  const bel = [...s.alerts].reverse().filter((a) => /^(beli|buy)$/i.test(a.arah));
  const mcAlertPertama = bel.find((a) => (a.mcap_usd ?? 0) > 0)?.mcap_usd ?? null;
  const freshRate = angka(stat.fresh_wallet_rate) ?? info?.freshWalletRate ?? null;
  const saldo = holders.filter((x) => (angka(x.addr_type) ?? 0) === 0 && !String((x as Record<string, unknown>).exchange ?? "").trim()).slice(0, 10)
    .map((x) => angka(x.native_balance)).filter((x): x is number => x !== null).map((x) => x / (s.chain === "solana" ? 1e9 : 1e18)).sort((a, b) => a - b);
  const medianSaldo = saldo.length ? saldo[Math.floor(saldo.length / 2)]! : null;
  const bp = benderaPonyin({ freshRate, medianSaldoTop: medianSaldo, holder: null, mcSekarang: mc, mcSinyal: mcAlertPertama, chain: s.chain }, cfg.early.bendera);
  if (bp.fresh) w("holder_asli", `wallet fresh ${pctBulat(freshRate!)} (≥ ${pctBulat(cfg.early.bendera.freshMaks)})`);
  else if (freshRate !== null) v("holder_asli", `fresh ${pctBulat(freshRate)}`);
  if (bp.saldoKecil) w("holder_asli", `saldo top holder kecil (median ${medianSaldo!.toFixed(2)} SOL < ${cfg.early.bendera.saldoMinSol})`);
  if (bp.sudahPump) w("kejar", `sudah ${(mc! / mcAlertPertama!).toFixed(1)}× sejak MC alert pertama ${usdId(mcAlertPertama)} (≥ ${cfg.early.bendera.pumpMaks}×)`);

  // 5) churn bot (swap 1 j ÷ holder, volume 1 j ÷ MC)
  const ch = churnBot({ swaps1h: angka(hrg.swaps_1h), holder: angka(raw.holder_count) ?? info?.holderCount ?? null, volume1h: angka(hrg.volume_1h), mcap: mc }, cfg.early.bendera);
  if (ch.wash) g("aktivitas", `wash vol/MC ${ch.volMc!.toFixed(0)}× (> ${cfg.early.bendera.volMcTolak}×)`);
  else if (ch.bendera && ch.teks) w("aktivitas", ch.teks.replace(/^⑤\s*/, ""));
  else if (ch.volMc !== null || ch.swapPerHolderJam !== null) v("aktivitas", [ch.volMc !== null ? `vol/MC 1j ${ch.volMc.toFixed(1).replace(".", ",")}×` : null, ch.swapPerHolderJam !== null ? `swap/holder ${ch.swapPerHolderJam.toFixed(1).replace(".", ",")}/j` : null].filter(Boolean).join(" · "));

  // 6) jangan kejar: harga kini vs harga beli trader pertama (gmgnTrade.maksKelipatanDariTrader)
  const hargaPertama = bel.find((a) => a.harga)?.harga ?? null;
  if (hargaPertama && harga) {
    const x = harga / hargaPertama;
    if (x >= s.batas.maksKelipatanDariTrader) w("kejar", `jangan kejar: harga ${x.toFixed(2).replace(".", ",")}× harga beli trader pertama (≥ ${s.batas.maksKelipatanDariTrader}×)`);
    else v("kejar", `${x.toFixed(2).replace(".", ",")}× harga beli trader pertama`);
  }

  // 7) chip lama: sniper / rat (distribusi), dev hold (jejak dev); jejak X dev dari GMGN
  const sniper = info?.sniperRatio ?? null, rat = info?.ratWalletRatio ?? null, devHold = info?.devHoldRatio ?? null;
  if (sniper !== null) { if (sniper > AMBANG_CHIP_CEK.sniperMaks) w("distribusi", `sniper ${pctBulat(sniper)} (> ${pctBulat(AMBANG_CHIP_CEK.sniperMaks)})`); else v("distribusi", `sniper ${pctBulat(sniper)}`); }
  if (rat !== null) { if (rat > AMBANG_CHIP_CEK.ratMaks) w("distribusi", `rat ${pctBulat(rat)} (> ${pctBulat(AMBANG_CHIP_CEK.ratMaks)})`); else v("distribusi", `rat ${pctBulat(rat)}`); }
  if (devHold !== null) { if (devHold > AMBANG_CHIP_CEK.devMaks) w("jejak_dev", `dev pegang ${pctBulat(devHold)} (> ${pctBulat(AMBANG_CHIP_CEK.devMaks)})`); else v("jejak_dev", `dev pegang ${pctBulat(devHold)}`); }
  const delPost = angka(dev.twitter_del_post_token_count) ?? info?.twitterDelPostCount ?? null;
  if (delPost !== null) { if (delPost > 0) w("jejak_dev", `post token dihapus ${delPost}×`); else v("jejak_dev", "tanpa post dihapus"); }
  const dibuat = angka(stat.creator_created_count) ?? info?.creatorCreatedCount ?? null;
  if (dibuat !== null) v("jejak_dev", `dev sudah membuat ${dibuat} token`);

  const item = URUT_FILTER.map((k) => {
    const x = isi.get(k)!;
    const sebagian = k === "kontrak" && kontrakBelum.length > 0;
    const tidakBerlaku = k === "fee" && s.chain !== "solana" && !x.ada; // global fee hanya dibaca/berarti di Solana
    const hasil: HasilFilterCek = x.gagal.length ? "GAGAL" : x.peringatan.length ? "PERINGATAN" : sebagian ? "SEBAGIAN" : x.ada ? "LOLOS" : tidakBerlaku ? "TIDAK_BERLAKU" : "TIDAK_TAHU";
    const alasan = [...x.gagal, ...x.peringatan];
    const nilai = hasil === "TIDAK_BERLAKU" ? "hanya Solana — tidak berlaku di chain ini" : hasil === "TIDAK_TAHU" ? (k === "kejar" ? "tidak ada alert beli" : "tidak ada data") : x.nilai.length ? x.nilai.join(" · ") : alasan.join(" · ");
    return { kunci: k, nama: NAMA_FILTER[k], hasil, nilai, alasan };
  });
  const nGagal = item.filter((i) => i.hasil === "GAGAL").length;
  return { lolos: nGagal === 0, nGagal, nPeringatan: item.filter((i) => i.hasil === "PERINGATAN").length, nTidakTahu: item.filter((i) => i.hasil === "TIDAK_TAHU").length, nSebagian: item.filter((i) => i.hasil === "SEBAGIAN").length, item };
}

/** Murni: sub-cek inti kontrak yang BELUM terbaca (null). Inti = honeypot, pajak beli, pajak jual; Solana + mint & freeze authority.
 *  EVM: mint/freeze tidak dibaca GMGN → bukan bagian inti (ditulis "mint/freeze authority: tidak berlaku (EVM)"). */
export function subCekKontrakBelum(sec: SecurityReport, chain: Chain): string[] {
  const belum: string[] = [];
  if (sec.isHoneypot === null || sec.isHoneypot === undefined) belum.push("honeypot");
  if (sec.buyTaxPct === null || sec.buyTaxPct === undefined) belum.push("pajak beli");
  if (sec.sellTaxPct === null || sec.sellTaxPct === undefined) belum.push("pajak jual");
  if (chain === "solana") {
    if ((sec.mintAuthority ?? sec.isMintable ?? null) === null) belum.push("mint authority");
    if ((sec.freezeAuthority ?? null) === null) belum.push("freeze authority");
  }
  return belum;
}

// ---------------------------------------------------------------------------------------------
// 2b. WALLET BAGUS DI DALAM (3 Okt 2026) — fungsi murni: roster bagus × top holder + top trader GMGN (+ beli bot + caller KOL terbukti)
// ---------------------------------------------------------------------------------------------
const KOSONG_WALLET_BAGUS = (nRoster: number): WalletBagusCek => ({ nRoster, ringkas: { ...ringkasRoster([]), nMemegang: 0, nPerluPembaruan: 0 }, daftar: [], kolLain: [] });

/** Penilaian kualitas perlu diperbarui: belum pernah dinilai, kedaluwarsa (> 48 jam), atau pengambilan terakhir gagal. Chain yang tidak
 *  didukung penilai (base, arc) TIDAK dihitung — tidak akan pernah diperbarui, jadi angka "perlu pembaruan" tidak menyesatkan. */
export const perluPembaruanPenilaian = (p: PenilaianDompet | null | undefined): boolean =>
  !p ? true : chainInternal(p.chain) === null ? false : p.vonis === "BELUM_DINILAI" || p.kedaluwarsa || !!p.gagalTerakhir;

/** Teks kualitas satu wallet di /cek: label vonis NILAI-POSISI-1 (ikon + angka) + umur data; tanpa penilaian → "belum dinilai di <chain>". */
export function teksKualitasCek(p: PenilaianDompet | null | undefined, chain: string, nowMs: number): string {
  if (!p) return `❔ belum dinilai di ${chain}`;
  // label kedaluwarsa sudah memuat "dicek … lalu"; selain itu umur data ditulis eksplisit
  const umur = p.dicekPada !== null && !p.kedaluwarsa ? ` · data ${lamaLalu(p.dicekPada, nowMs)}` : "";
  return `${p.label}${umur}`;
}

/** Murni (3 Okt 2026): rincian kandidat per vonis tampilan (tanpa penilaian = BELUM_DINILAI), kedaluwarsa, gagal pengambilan terakhir. */
export function alasanKandidatDari(kandidat: Array<{ penilaian?: PenilaianDompet | null }>): NonNullable<WalletBagusCek["alasanKandidat"]> {
  const perVonis: Record<string, number> = {};
  for (const a of kandidat) { const v = a.penilaian?.vonis ?? "BELUM_DINILAI"; perVonis[v] = (perVonis[v] ?? 0) + 1; }
  return { perVonis, kedaluwarsa: kandidat.filter((a) => !!a.penilaian?.kedaluwarsa).length, gagal: kandidat.filter((a) => !!a.penilaian?.gagalTerakhir).length };
}

export function susunWalletBagusCek(s: SumberCek, harga: number | null, suplai: number | null): WalletBagusCek {
  if (!s.bagus) return { ...KOSONG_WALLET_BAGUS(0), chain: s.chain, galatRoster: s.bagusGalat ?? null };
  const { chain } = s;
  const kandidat = [...s.bagus.roster.values()].filter((a) => a.chain === chain);
  const nBelumDinilai = kandidat.filter((a) => !a.penilaian || a.penilaian.vonis === "BELUM_DINILAI").length;
  const anggota = kandidat.filter((a) => a.bagus);
  const roster = new Map<string, AnggotaRoster>();
  const perWallet = new Map<string, AnggotaWalletBagus>();
  for (const a of anggota) {
    const k = kunciCa(chain, a.wallet);
    roster.set(chain === "solana" ? a.wallet : a.wallet.toLowerCase(), { chain, wallet: a.wallet, nama: a.nama, kategori: a.kategori, kol: a.kol, sumber: a.sumber, handles: a.handles, penilaian: a.penilaian ?? null });
    perWallet.set(k, a);
  }
  const pos: PosisiRoster[] = cocokkanRoster(chain, roster, [...(s.holders ?? []), ...s.top], suplai, harga);
  const adaWallet = new Set(pos.map((p) => kunciCa(chain, p.wallet)));
  for (const b of s.beliBot ?? []) {
    const a = perWallet.get(kunciCa(chain, b.wallet));
    if (!a || adaWallet.has(kunciCa(chain, a.wallet))) continue;
    adaWallet.add(kunciCa(chain, a.wallet));
    pos.push(posisiBot({ chain, wallet: a.wallet, nama: a.nama, kategori: a.kategori, kol: a.kol, sumber: a.sumber, handles: a.handles, penilaian: a.penilaian ?? null }, b.t, b.u));
  }
  // caller kol_alert yang vonisnya BAGUS (penilaiWalletTelegram.vonisHandle — SATU vonis dengan kartu Telegram: blokir global/per chain,
  // BAGUS hanya dari wallet ber-vonis UNTUNG di chain ini atau pengecualian pemilik; kelas A/B, inti & rapor = statistik, BUKAN bagus) tapi wallet-nya tidak di 100 teratas GMGN → baris "alert". Caller beli lain → kolLain
  // dengan alasannya (3 Okt 2026, temuan peninjau: dulu kelas B/rapor "bagus"/handle diblokir ikut tampil sebagai ⭐ wallet bagus).
  const handleDiPos = new Set(pos.flatMap((p) => [...(perWallet.get(kunciCa(chain, p.wallet))?.handles ?? []), ...(p.kol ? [p.kol.handle] : [])]).map((h) => h.toLowerCase()));
  const perHandle = new Map<string, Array<SumberCek["alerts"][number]>>();
  for (const a of s.alerts) { const h = a.handle.toLowerCase(); perHandle.set(h, [...(perHandle.get(h) ?? []), a]); }
  const alertExtra: Array<{ pos: PosisiRoster; hargaAlert: number | null }> = [];
  const alasanAlert = new Map<string, string[]>();
  const kolLain: string[] = [];
  const tambahKolLain = (h: string, alasan: string | null) => {
    if (kolLain.some((x) => x.toLowerCase().startsWith(h.toLowerCase() + " (") || x.toLowerCase() === h.toLowerCase())) return;
    kolLain.push(alasan ? `${h} (${alasan})` : h);
  };
  const alasanVonis = (v: VonisHandle | null): string | null => (v ? (v.vonis === "TAKDIKENAL" ? alasanTidakBagus(v).join(" · ") : labelVonis(v)) : null);
  for (const [h, rows] of perHandle) {
    if (handleDiPos.has(h)) continue;
    const beli = rows.filter((r) => /^(beli|buy)$/i.test(r.arah)).sort((a, b) => a.pada - b.pada);
    if (!beli.length) continue;
    const v = s.bagus.vonis ? s.bagus.vonis(rows[0]!.handle) : null;
    if (!v || v.vonis !== "BAGUS") { tambahKolLain(rows[0]!.handle, alasanVonis(v)); continue; }
    const k = s.bagus.kol(rows[0]!.handle) ?? konteksKolKosong(rows[0]!.handle);
    const jual = rows.some((r) => /^(jual|sell)$/i.test(r.arah));
    const milik = anggota.find((a) => a.handles.some((x) => x.toLowerCase() === h));
    const hargaAlert = beli.find((r) => r.harga)?.harga ?? null;
    const modal = beli.reduce((t, r) => t + (r.size_usd ?? 0), 0);
    alertExtra.push({
      hargaAlert,
      pos: {
        nama: k.handle, kategori: milik?.kategori ?? "", wallet: milik?.wallet ?? "", mcMasuk: beli.find((r) => (r.mcap_usd ?? 0) > 0)?.mcap_usd ?? null, beliUsd: modal || null,
        nilaiKiniUsd: null, untungUsd: null, masihPegang: null, pernahJual: jual, sejak: Math.round(beli[0]!.pada / 1000), sumber: "alert", modalUsd: modal || null, jualUsd: null,
        untungPct: null, kiniPct: hargaAlert && harga ? (harga / hargaAlert - 1) * 100 : null, persenTerjual: null, transferTanpaModal: false, kol: k, sumberRoster: milik?.sumber ?? [],
        // kualitas: wallet roster milik handle bila ada, selain itu wallet acuan vonisHandle (wallet BAGUS handle di chain ini)
        status: "tak-tahu", floatingPct: null, floatingUsd: null, penilaian: milik?.penilaian ?? v.penilaian ?? null,
      },
    });
    alasanAlert.set(k.handle.toLowerCase(), v.asal);
  }
  pos.push(...alertExtra.map((x) => x.pos));
  // KOL lain di dalam: handle fomo/inti di top trader GMGN yang wallet-nya tidak bagus — dengan alasan vonisnya
  for (const tr of s.top) {
    const addr = String(tr.address ?? "").toLowerCase();
    if (!addr || adaWallet.has(kunciCa(chain, String(tr.address ?? "")))) continue;
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "").toLowerCase();
    const nama = String(tr.name ?? "").toLowerCase();
    const h = s.walletKe.get(addr) ?? (tw && (s.handleFomo.has(tw) || s.inti.has(tw)) ? tw : nama && (s.handleFomo.has(nama) || s.inti.has(nama)) ? String(tr.name) : null);
    if (!h || handleDiPos.has(h.toLowerCase()) || alertExtra.some((x) => x.pos.nama.toLowerCase() === h.toLowerCase())) continue;
    const a = s.bagus.roster.get(`${chain}|${kunciCa(chain, String(tr.address))}`);
    if (a?.bagus) continue;
    // wallet dikenal tapi tidak bagus (vonis NILAI-POSISI-1 bukan UNTUNG / belum dinilai) → alasan wallet itu; selain itu vonis handle
    tambahKolLain(h, a ? a.alasanBagus[0] ?? null : alasanVonis(s.bagus.vonis ? s.bagus.vonis(h) : null));
  }
  const thesisPer = new Map<string, { teks: string; pada: number; jenis: string }>();
  for (const c of s.thesis.perCaller) if (c.thesisTerakhir) thesisPer.set(c.handle.toLowerCase(), { teks: c.thesisTerakhir.teks.replace(/\s+/g, " ").slice(0, 200), pada: c.thesisTerakhir.pada, jenis: c.thesisTerakhir.jenis });
  const daftar: BarisWalletBagusCek[] = pos.map((p) => {
    const a = p.wallet ? perWallet.get(kunciCa(chain, p.wallet)) : undefined;
    const handles = [...(a?.handles ?? []), ...(p.kol ? [p.kol.handle] : [])].map((h) => h.toLowerCase());
    const th = handles.map((h) => thesisPer.get(h)).find((x) => x) ?? null;
    const sumber: BarisWalletBagusCek["sumber"] = [...(a?.sumber ?? p.sumberRoster ?? [])];
    if (p.sumber === "alert") sumber.push("alert");
    // status pegang tak terbaca (bot/alert) = "tak_tahu"; alert KOL yang sudah mengirim alert JUAL = "jual_alert" (bisa sudah keluar penuh)
    const status: BarisWalletBagusCek["status"] = p.masihPegang === false ? "keluar" : p.masihPegang === null ? (p.sumber === "alert" && p.pernahJual ? "jual_alert" : "tak_tahu") : p.pernahJual ? "sebagian" : "pegang";
    const alasanBagus = a?.alasanBagus.length ? [...a.alasanBagus] : p.kol ? alasanAlert.get(p.kol.handle.toLowerCase()) ?? [] : [];
    return {
      wallet: p.wallet, nama: p.nama, kategori: p.kategori, sumber,
      kol: p.kol ? { handle: p.kol.handle, kelas: p.kol.kelas, inti: p.kol.inti, rapor: p.kol.rapor, followers: p.kol.followers, pnlFomo30Usd: p.kol.pnlFomo30Usd } : null,
      pnl30: a ? s.bagus!.pnl30?.get(a.kunci) ?? null : null,
      mcMasuk: p.mcMasuk, modalUsd: p.modalUsd, nilaiKiniUsd: p.nilaiKiniUsd, untungUsd: p.untungUsd, untungPct: p.untungPct, kiniPct: p.kiniPct,
      persenTerjual: p.persenTerjual, status, sejak: p.sejak !== null ? p.sejak * 1000 : null, transferTanpaModal: p.transferTanpaModal, sumberPosisi: p.sumber, thesis: th,
      ketKategori: teksKategori(p.kategori), alasanBagus, skor5: a?.skor5 ?? null,
      penilaian: p.penilaian ?? a?.penilaian ?? null, floatingPct: p.floatingPct ?? null, floatingUsd: p.floatingUsd ?? null,
    };
  });
  const urutStatus = { pegang: 0, sebagian: 1, tak_tahu: 2, jual_alert: 3, keluar: 4 } as const;
  daftar.sort((x, y) => urutStatus[x.status] - urutStatus[y.status] || (y.modalUsd ?? 0) - (x.modalUsd ?? 0));
  const rk = ringkasRoster(pos);
  return {
    nRoster: anggota.length, chain, daftar, kolLain: kolLain.slice(0, 10), nKandidat: kandidat.length, nBelumDinilai, galatRoster: null,
    alasanKandidat: alasanKandidatDari(kandidat),
    ringkas: { ...rk, nMemegang: rk.nPegang + rk.nSebagian, nPerluPembaruan: daftar.filter((d) => perluPembaruanPenilaian(d.penilaian)).length },
  };
}

/** Murni (3 Okt 2026): umur TOKEN (menit) dari GMGN token info raw.creation_timestamp (detik; ms diterima). null bila tak ada / tak masuk akal. */
export function umurTokenDariGmgn(raw: unknown, nowMs: number): number | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const t = angka(r.creation_timestamp);
  if (t === null || t <= 0) return null;
  const ms = t > 1e12 ? t : t * 1000;
  return ms > nowMs + 5 * 60_000 ? null : Math.max(0, Math.round((nowMs - ms) / 60_000));
}

/** Murni: susun objek dari sumber. Teks Telegram lama dibangun dari objek ini (formatTeksCek). */
export function susunObjekCek(s: SumberCek): ObjekCek {
  const { ca, chain, pair, info, sec, top, inti, handleFomo, walletKe, walletKandidat, alerts, tok, batas: u } = s;
  const simbol = pair?.baseToken?.symbol ?? "?";
  const harga = num(pair?.priceUsd) ?? (info?.price ?? null);
  const liq = pair?.liquidity?.usd ?? info?.liquidity ?? null;
  const mc = pair?.marketCap ?? pair?.fdv ?? info?.mcap ?? null;
  const mcJenis: ObjekCek["pasar"]["mcJenis"] = pair?.marketCap != null ? "mc" : pair?.fdv != null ? "fdv" : info?.mcap != null ? "gmgn" : null;
  const umurMenit = pair?.pairCreatedAt ? Math.round((s.pada - pair.pairCreatedAt) / 60000) : null;
  const umurTokenMenit = umurTokenDariGmgn(info?.raw, s.pada);
  const vol24 = pair?.volume?.h24 ?? null, vol1 = pair?.volume?.h1 ?? null;
  const turnover = liq && vol24 ? vol24 / liq : null;
  const beli1 = pair?.txns?.h1?.buys ?? null, jual1 = pair?.txns?.h1?.sells ?? null;

  // Siapa yang pegang: top trader GMGN (tanpa pool/kontrak), dicocokkan ke trader copyfomo lewat username Twitter
  const orang = top.filter((tr) => Number(tr.addr_type ?? 0) !== 2 && !String(tr.exchange ?? "").trim());
  const pegang = orang.filter((tr) => (num(tr.amount_cur) ?? 0) > 0 && (num(tr.usd_value) ?? 0) > 1);
  const unrealPct = pegang.map((tr) => (num(tr.unrealized_pnl) ?? 0) * 100).sort((x, y) => x - y);
  const medianUnreal = unrealPct.length ? unrealPct[Math.floor(unrealPct.length / 2)]! : null;
  const nUntungFloating = pegang.filter((tr) => (num(tr.unrealized_profit) ?? 0) > 0).length;
  const nSiapKabur = pegang.filter((tr) => (num(tr.unrealized_pnl) ?? 0) >= 1).length; // floating ≥ +100%
  const nSudahJual = orang.filter((tr) => (num(tr.sell_volume_cur) ?? 0) > 0).length;
  const realisasi = orang.reduce((sum, tr) => sum + (num(tr.realized_profit) ?? 0), 0);
  const baris: string[] = [];
  const daftar: TraderCek[] = [];
  const holdersTop: HolderTopCek[] = [];
  let nFomo = 0, nInti = 0, nSmart = 0;
  const tagsDari = (tr: Record<string, unknown>) => ([] as unknown[]).concat((tr.tags as unknown[]) ?? [], (tr.maker_token_tags as unknown[]) ?? [], (tr.wallet_tag_v2 as unknown[]) ?? []).map(String);
  // SCAM TRANSFER-IN (user 10 Sep 2026): top holder dikirimi token (buy_tx 0) dan KOL/fomo tidak membeli → pasti scam
  const txIn = ringkasTransferIn(orang.map((tr) => { const addr = String(tr.address ?? "").toLowerCase(); const buyTx = num(tr.buy_tx_count_cur); const h = walletKe.get(addr) ?? null; return { address: addr, buyTx, didebu: (buyTx ?? 0) === 0 && ((num(tr.transfer_in_count) ?? 0) > 0 || (num(tr.amount_cur) ?? 0) > 0), tags: tagsDari(tr), kol: !!h, handle: h }; }));
  const scamTxIn = alasanScamTransferIn(txIn);
  for (const tr of orang) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "").toLowerCase();
    const nama = String(tr.name ?? "");
    const handle = walletKe.get(addr) ?? (tw && (handleFomo.has(tw) || inti.has(tw)) ? tw : nama && (handleFomo.has(nama.toLowerCase()) || inti.has(nama.toLowerCase())) ? nama : null);
    const kandidat = handle ? null : walletKandidat.get(addr) ?? null;
    const tags = tagsDari(tr);
    const smart = tags.some((x) => /smart|kol|renowned|top_followed/i.test(x));
    if (handle) { nFomo++; if (inti.has(handle.toLowerCase())) nInti++; }
    if (smart) nSmart++;
    if ((handle || smart || kandidat) && baris.length < 10) {
      const avg = num(tr.avg_cost), unreal = (num(tr.unrealized_pnl) ?? 0) * 100, real = num(tr.realized_profit) ?? 0, beliUsd = num(tr.buy_volume_cur) ?? 0;
      const masihPegang = (num(tr.amount_cur) ?? 0) > 0;
      const sisa = masihPegang ? `pegang ${usd(num(tr.usd_value))}` : "sudah keluar";
      const label = handle ? (inti.has(handle.toLowerCase()) ? "INTI " : "fomo ") + handle : kandidat ? `kandidat ${kandidat}? (belum pasti)` : (tw ? "@" + tw : nama || "smart") + " [" + tags.filter((x) => /smart|kol|renowned/i.test(x)).slice(0, 2).join("/") + "]";
      baris.push(`• ${label}: beli ${usd(beliUsd)} avg ${avg ? avg.toPrecision(3) : "?"}${avg && harga ? ` (kini ${((harga / avg - 1) * 100).toFixed(0)}%)` : ""} | ${sisa}, floating ${unreal.toFixed(0)}% | realisasi ${usd(real)}`);
      daftar.push({ addr, label, jenis: handle ? (inti.has(handle.toLowerCase()) ? "inti" : "fomo") : kandidat ? "kandidat" : "smart", handle: handle ?? kandidat, twitter: tw || null, nama: nama || null, tags: tags.slice(0, 6), beliUsd, avg, kiniPct: avg && harga ? (harga / avg - 1) * 100 : null, pegang: masihPegang, usdPegang: masihPegang ? num(tr.usd_value) : null, floatingPct: unreal, realisasi: real });
    }
  }
  // Top-20 pemegang saat ini (dari top trader yang masih pegang, urut nilai USD) + tag buruk untuk .bendera di dashboard
  for (const tr of [...pegang].sort((a, b) => (num(b.usd_value) ?? 0) - (num(a.usd_value) ?? 0)).slice(0, 20)) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tags = tagsDari(tr);
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "");
    const buruk = tags.filter((x) => /sniper|bundl|dev|creator|fresh|rat|bot|phishing|suspect|scam|transfer_in|photon|bluechip_owner_wrong/i.test(x)).map((x) => x.toLowerCase());
    holdersTop.push({ addr, handle: walletKe.get(addr) ?? walletKandidat.get(addr) ?? null, twitter: tw || null, nama: String(tr.name ?? "") || null, tags: tags.slice(0, 8), usd: num(tr.usd_value), beliUsd: num(tr.buy_volume_cur), floatingPct: num(tr.unrealized_pnl) !== null ? (num(tr.unrealized_pnl) ?? 0) * 100 : null, realisasi: num(tr.realized_profit), buruk: [...new Set(buruk)] });
  }

  // Alert copyfomo untuk token ini
  const beliInti = alerts.filter((a) => a.arah === "beli" && inti.has(a.handle.toLowerCase()));
  const hargaTraderPertama = [...alerts].reverse().find((a) => a.arah === "beli" && a.harga)?.harga ?? null;
  const teksAlert = alerts.length === 0 ? "tidak ada alert copyfomo" : alerts.slice(0, 6).map((a) => `${new Date(a.pada + 7 * 3600e3).toISOString().slice(5, 16)} ${a.handle}${inti.has(a.handle.toLowerCase()) ? "*" : ""} ${a.arah} ${usd(a.size_usd)}${a.harga ? ` @${a.harga}` : ""}${a.arah === "beli" && a.harga && harga ? ` → kini ${((harga / a.harga - 1) * 100).toFixed(0)}%` : ""}`).join("\n");

  // Verdict saringan F4 (yang bisa dinilai tanpa alert baru)
  const cek: ObjekCek["saringanF4"]["cek"] = [];
  const ok = (b: boolean | null, nama: string, nilai: string) => cek.push({ nama, hasil: b === null ? "TIDAK_TAHU" : b ? "LOLOS" : "TOLAK", nilai, teks: `${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${nilai}` });
  ok(mc !== null ? mc <= u.alertFomoMcapMaksUsd : null, "MCAP ≤ $3 jt", usd(mc));
  ok(umurMenit !== null ? umurMenit <= u.alertFomoUmurMaksJam * 60 : null, "umur ≤ 48 jam", umurMenit !== null ? `${(umurMenit / 60).toFixed(1)} jam` : "?");
  ok(liq !== null ? liq >= 10_000 : null, "likuiditas ≥ $10k", usd(liq));
  ok(turnover !== null ? turnover < 40 : null, "perputaran < 40×", turnover !== null ? `${turnover.toFixed(0)}×` : "?");
  ok(sec ? !sec.isHoneypot && (sec.sellTaxPct ?? 0) <= 10 && !sec.isMintable : null, "keamanan", sec ? `honeypot(GMGN) ${sec.isHoneypot === null ? "?" : sec.isHoneypot}, pajak jual ${sec.sellTaxPct ?? "?"}%, mintable ${sec.isMintable ?? "?"}` : "tidak ada data");
  const top10: number | null = info?.top10Pct ?? (sec?.top10HolderPct !== undefined && sec?.top10HolderPct !== null ? sec.top10HolderPct / 100 : null);
  ok(top10 !== null ? top10 * 100 <= u.top10MaksPct : null, `top-10 ≤ ${u.top10MaksPct}%`, pct(top10));
  if (chain === "bsc") ok(info ? !!info.launchpad : null, "lahir dari launchpad", info?.launchpad || "bukan");
  ok(txIn.total >= 5 ? !scamTxIn : null, "holder beli sungguhan (bukan transfer-in)", txIn.total >= 5 ? `${txIn.pctDidebu}% didebu, KOL beli ${txIn.nKolBeli}/${txIn.nKol}` : "?");
  ok(hargaTraderPertama && harga ? harga < hargaTraderPertama * u.maksKelipatanDariTrader : null, `harga < ${u.maksKelipatanDariTrader}× harga beli trader`, hargaTraderPertama && harga ? `${(harga / hargaTraderPertama).toFixed(2)}×` : "tidak ada alert");
  const gagal = cek.filter((c) => c.hasil === "TOLAK").length;

  // Runner (Entry Score pra-entry) — hanya bila ada data mikro ≥ 5 menit
  const r = s.runner;
  const menitData = r?.menitData ?? 0;
  const runner: ObjekCek["runner"] = r && menitData >= 5
    ? {
      ada: true, skor: r.hasil.skor, skorHalus: r.aksel.skorHalus, state: r.state, lintasan: r.lintasan, menitData,
      komponen: Object.entries(r.hasil.komponen).map(([nama, k]) => ({ nama, poin: k.adaData ? Math.round(k.nilai * 10) / 10 : null, maks: k.maks, bobot: (r.hasil.bobot as unknown as Record<string, number>)[nama] ?? k.maks, detail: k.catatan })),
      ringkasKomponen: ringkasKomponenMasuk(r.hasil), hardFilter: r.hasil.hardFilter, tanda: { ...r.hasil.tanda }, catatan: r.hasil.catatan,
      runnerScore: r.runner.dataCukup ? { skor: r.runner.skor, state: r.runner.state, dataCukup: true } : null,
      harga: r.metrik.harga, liq: r.metrik.liqKini, net5: r.metrik.j5.netFlow, net15: r.metrik.j15.netFlow,
    }
    : { ada: false, alasan: tok ? (s.watch && s.watch.keluar_pada === null ? `belum ada data mikro — dipantau sejak ${new Date(s.watch.masuk_pada).toISOString().slice(11, 16)} UTC, tunggu ≥5 menit` : "belum ada data mikro — pantau 15 menit") : "token belum ada di DB — pantau 15 menit", menitData };
  const w = s.watch;
  const kolektor = statusKolektorMikro();
  const pantau: ObjekCek["pantau"] = { dipantau: !!w && w.keluar_pada === null, sejak: w?.masuk_pada ?? null, keluarPada: w?.keluar_pada ?? null, tier: w?.tier ?? null, state: w?.state_pra ?? null, skorTerakhir: w?.skor_terakhir ?? null, menitData, kolektorJalan: kolektor.jalan, kolektorAlasan: kolektor.alasan };
  const verdictR = runner.ada ? `Entry Score ${Math.round(runner.skorHalus)} ${runner.state ?? "-"} (${runner.lintasan || "-"})${runner.hardFilter.lolos ? "" : " · HARD FILTER: " + runner.hardFilter.alasan.join("; ")}` : runner.alasan;

  return {
    ca, chain, simbol, nama: pair?.baseToken?.name ?? tok?.symbol ?? null, pada: s.pada, tokenId: tok?.id ?? null,
    pasar: { harga, mc, liq, umurMenit, pairCreatedAt: pair?.pairCreatedAt ?? null, vol24, vol1, turnover, volPerHolder: info?.holderCount && vol24 ? vol24 / info.holderCount : null, beli1, jual1, hargaH1Pct: pair?.priceChange?.h1 ?? null, hargaH24Pct: pair?.priceChange?.h24 ?? null, sumberHarga: num(pair?.priceUsd) !== null ? "dexscreener" : info?.price != null ? "gmgn" : null, mcJenis, umurTokenMenit },
    keamanan: { adaData: !!sec, honeypot: sec?.isHoneypot ?? null, pajakBeliPct: sec?.buyTaxPct ?? null, pajakJualPct: sec?.sellTaxPct ?? null, mintable: sec?.isMintable ?? null, openSource: sec?.isOpenSource ?? null, lpLockedPct: sec?.lpLockedPct ?? null, lpLockedOrBurned: sec?.lpLockedOrBurned ?? null, freezeAuthority: sec?.freezeAuthority ?? null, mintAuthority: sec?.mintAuthority ?? null, creatorPct: sec?.creatorPct ?? null, lockedRatio: info?.lockedRatio ?? null, mintFreezeDicek: chain === "solana" },
    distribusi: { holderCount: info?.holderCount ?? null, top10Pct: top10, bundlePct: info?.bundleRatio ?? null, sniperPct: info?.sniperRatio ?? null, devPct: info?.devHoldRatio ?? null, freshPct: info?.freshWalletRate ?? null, ratWalletPct: info?.ratWalletRatio ?? null, botDegenPct: info?.botDegenRate ?? null, smartMoney: info?.smartMoneyCount ?? null, kol: info?.kolCount ?? null, launchpad: info?.launchpad ?? null, launchpadProgress: info?.launchpadProgress ?? null, holdersTop, txIn: { ...txIn, scam: scamTxIn } },
    trader: { nOrang: orang.length, nPegang: pegang.length, nSudahJual, realisasi, pctUntung: pegang.length ? Math.round((100 * nUntungFloating) / pegang.length) : 0, medianFloatingPct: medianUnreal, nSiapKabur, nFomo, nInti, nSmart, daftar, baris },
    alert: { n: alerts.length, nBeliInti: beliInti.length, hargaTraderPertama, daftar: alerts.map((a) => ({ pada: a.pada, handle: a.handle, inti: inti.has(a.handle.toLowerCase()), arah: a.arah, sizeUsd: a.size_usd, harga: a.harga, kiniPct: a.arah === "beli" && a.harga && harga ? (harga / a.harga - 1) * 100 : null })), teks: teksAlert },
    saringanF4: { gagal, lolos: gagal === 0, cek },
    narasi: { tags: tok?.narrative_tags ?? null, skorBot: tok?.last_score ?? null },
    wallet: s.wallet,
    thesis: s.thesis,
    runner,
    pantau,
    tautan: { dashboard: tautanDashboardCek(chain, ca), gmgn: `https://gmgn.ai/${gmgnPath(chain)}/token/${REF_GMGN}_${ca}` },
    verdict: { f4: gagal === 0 ? "LOLOS semua" : `${gagal} gagal`, runner: verdictR },
    filter: filterCek(s, harga, mc, liq, turnover),
    walletBagus: susunWalletBagusCek(s, harga, info?.price && info?.mcap ? info.mcap / info.price : mc && harga ? mc / harga : null),
    sosialTautan: tautanSosial(pair?.info ?? null, info?.raw ?? null),
    sumber: s.sumberStatus ?? [],
    dataWallet: dataWalletDari(s),
    deteksi: s.deteksi ?? null,
    bahaya: susunBahayaCek(s),
  };
}

// ---------------------------------------------------------------------------------------------
// 3. Teks Telegram: bagian LAMA persis (diuji kesetaraannya di uji-dashboard.ts) + 3 baris baru + tautan
// ---------------------------------------------------------------------------------------------
export function teksWalletRingkas(w: KualitasWalletToken | null): string {
  if (!w) return "token belum ada di DB";
  const tier = (t: string) => w.walletDikenal.filter((x) => x.tier === t).length;
  const inti = w.walletDikenal.filter((x) => x.tier === "A" || x.tier === "B").slice(0, 3).map((x) => x.handle ?? x.wallet.slice(0, 6) + "…").join(", ");
  // 18 Sep 2026: reputasi (rekam jejak) dan dukungan aktif (retensi terukur) dicetak TERPISAH — nama besar yang
  // sudah keluar tidak boleh terbaca sebagai konfirmasi posisi.
  const dukungan = w.dukunganAktif.adaData ? `${Math.round(w.dukunganAktif.nilai)}/40` : "tak terukur";
  return `skor ${w.skor === null ? "–" : Math.round(w.skor)}${w.dataCukup ? "" : " (data belum cukup)"}${w.analisisSekarang ? " [analisis sekarang]" : ""} · dikenal A${tier("A")}/B${tier("B")}/C${tier("C")}/X${tier("X")}${inti ? ` (${inti})` : ""} · reputasi ${Math.round(w.reputasi.nilai)}/40 vs dukungan aktif ${dukungan} · repeat ${w.repeatBuyers.length} · early ${w.earlyWallets.length}${w.rotasi ? ` · rotasi keluar ${w.rotasi.keluar} masuk ${w.rotasi.masuk} (${w.rotasi.masukBerkualitas} berkualitas, harga ${w.rotasi.hargaTerkonfirmasi === null ? "?" : w.rotasi.hargaTerkonfirmasi ? "bertahan" : "turun"})` : ""}${w.catatan[0] ? ` · ${w.catatan[0]}` : ""}`;
}
export function teksThesisRingkas(t: ThesisToken): string {
  if (t.jumlahCaller === 0) return "tidak ada caller/thesis tercatat";
  const conv = t.conviction.slice(0, 3).map((c) => `${c.handle} ke-${c.keN}`).join(", ");
  return `${t.jumlahCaller} caller · konfluensi ${t.konfluensi.total} sumber/${t.konfluensi.jendelaJam}j${conv ? ` · CONVICTION ${conv}` : ""} · ${t.ringkasan.replace(/\s+/g, " ").slice(0, 160)}`;
}
export function teksRunnerRingkas(r: ObjekCek["runner"]): string {
  if (!r.ada) return r.alasan;
  return `Entry Score ${Math.round(r.skorHalus)} ${r.state ?? "-"} (${r.lintasan || "-"}) · ${r.menitData} mnt data · ${r.ringkasKomponen}${r.hardFilter.lolos ? "" : ` · HARD FILTER: ${r.hardFilter.alasan.join("; ")}`}${r.runnerScore ? ` · Runner Score ${Math.round(r.runnerScore.skor)} ${r.runnerScore.state}` : ""}`;
}

/** Teks LAMA persis (tanpa baris baru) — dipisah agar uji kesetaraan bisa membandingkan awalan.
 *  @deprecated 3 Okt 2026: /cek & "Kirim ke penerima sinyal" memakai formatTeksCekV2; dipertahankan demi uji verbatim uji-dashboard. */
export function formatTeksCekLama(o: ObjekCek): string {
  const p = o.pasar; const d = o.distribusi; const t = o.trader;
  return [
    `🔎 ${o.simbol} (${o.chain}) ${o.ca.slice(0, 8)}…`,
    `Harga ${p.harga ? p.harga.toPrecision(4) : "?"} | MC ${usd(p.mc)} | liq ${usd(p.liq)} | umur ${p.umurMenit !== null ? (p.umurMenit / 60).toFixed(1) + " jam" : "?"}`,
    `Volume 24j ${usd(p.vol24)} (perputaran ${p.turnover !== null ? p.turnover.toFixed(0) + "×" : "?"}, per holder ${p.volPerHolder !== null ? usd(p.volPerHolder) : "?"}) | 1 jam ${usd(p.vol1)} | tx 1 jam beli ${p.beli1 ?? "?"} / jual ${p.jual1 ?? "?"} | harga 1j ${p.hargaH1Pct ?? "?"}% 24j ${p.hargaH24Pct ?? "?"}%`,
    `Holder ${d.holderCount ?? "?"} | top-10 ${pct(d.top10Pct)} | bundle ${pct(d.bundlePct)} | sniper ${pct(d.sniperPct)} | dev ${pct(d.devPct)} | smart money ${d.smartMoney ?? "?"} | KOL ${d.kol ?? "?"}${d.launchpad ? ` | launchpad ${d.launchpad} ${d.launchpadProgress !== null && d.launchpadProgress !== undefined ? Math.round(d.launchpadProgress * 100) + "%" : ""}` : ""}`,
    `Narasi: ${o.narasi.tags || "-"} | skor bot ${o.narasi.skorBot ?? "-"}`,
    ``,
    `👥 Top ${t.nOrang} trader GMGN: ${t.nPegang} masih pegang, ${t.nSudahJual} sudah jual (total realisasi ${usd(t.realisasi)})`,
    `   Yang masih pegang: ${t.pctUntung}% sedang untung, floating median ${t.medianFloatingPct === null ? "?" : t.medianFloatingPct.toFixed(0) + "%"}, ${t.nSiapKabur} wallet floating ≥ +100% (rawan ambil untung)`,
    `   Trader copyfomo di dalamnya: ${t.nFomo} (${t.nInti} trader inti F4) | bertag smart/KOL: ${t.nSmart}`,
    ...(t.baris.length ? t.baris : ["• tidak ada trader copyfomo/smart di top trader"]),
    ``,
    `📨 Alert copyfomo (${o.alert.nBeliInti} beli trader inti*):`,
    o.alert.teks,
    ``,
    `🧪 Saringan F4: ${o.verdict.f4}`,
    ...o.saringanF4.cek.map((c) => c.teks),
    ``,
    `Catatan: PnL trader dari GMGN bisa menggelembung oleh kiriman token; "masih pegang" = jual < 90% dari beli. Ini alat bantu, bukan sinyal beli.`,
  ].join("\n");
}

/**
 * Teks /cek: lama + baris baru + tautan dashboard. `barisVol` = LABEL kualitas volume (VOLUME-1),
 * `blokScan` = LABEL kartu Rick/TokenScan dari grup scan (belajar/scanGrup.ts). Keduanya DIUKUR, bukan gerbang.
 * @deprecated 3 Okt 2026: diganti formatTeksCekV2; dipertahankan demi uji verbatim (ekor 7 baris) di uji-dashboard.
 */
export function formatTeksCek(o: ObjekCek, barisVol?: string | null, blokScan?: string | null): string {
  return ([
    formatTeksCekLama(o),
    ``,
    // Diukur, BUKAN gerbang. Baris `Volume 24j` di atas adalah UKURAN; baris ini adalah MUTUnya.
    barisVol ?? "Volume: ❔ tape swap per transaksi hanya ada untuk Robinhood & Arc",
    `👛 Wallet: ${teksWalletRingkas(o.wallet)}`,
    `💭 Thesis: ${teksThesisRingkas(o.thesis)}`,
    `🏃 Runner: ${teksRunnerRingkas(o.runner)}`,
    blokScan ?? null,
    o.tautan.dashboard,
  ] as Array<string | null>).filter((b): b is string => b !== null).join("\n");
}

// ---------------------------------------------------------------------------------------------
// 3b. Teks /cek V2 (3 Okt 2026) — teks biasa tanpa HTML: kepala → 🧪 FILTER → ⭐ WALLET BAGUS → 𝕏 & PROYEK → 💭 Caller → Volume →
//     Scan → tautan dashboard. Dibuang dari teks (tetap di dashboard "Rincian lain"): 👥 Top trader, 📨 Alert, 🧪 Saringan F4,
//     👛 Wallet (confirmation beku), 🏃 Runner (mikro mati).
// ---------------------------------------------------------------------------------------------
const IKON_HASIL: Record<HasilFilterCek, string> = { LOLOS: "✅", GAGAL: "❌", PERINGATAN: "⚠️", SEBAGIAN: "◐", TIDAK_TAHU: "▫️", TIDAK_BERLAKU: "➖" };
const umurTeks = (menit: number | null): string => (menit === null ? "?" : menit < 120 ? `${Math.round(menit)} mnt` : menit < 48 * 60 ? `${(menit / 60).toFixed(1).replace(".", ",")} j` : `${Math.round(menit / 1440)} hari`);
const pctMentah = (v: number | null): string => (v === null || !Number.isFinite(v) ? "?" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(Math.abs(v) >= 10 ? 0 : 1).replace(".", ",")} %`);

/** Baris blok FILTER (tanpa baris kosong di akhir). */
export function barisFilterCek(f: FilterCek): string[] {
  const nSeb = f.nSebagian ?? 0;
  const tambahan = [f.nPeringatan ? `${f.nPeringatan} peringatan` : null, nSeb ? `${nSeb} sebagian terbaca` : null].filter(Boolean).join(" · ");
  const kepala = f.lolos ? `🧪 FILTER: ✅ LOLOS${tambahan ? ` (${tambahan})` : ""}` : `🧪 FILTER: ❌ GAGAL ${f.nGagal}${tambahan ? ` · ${tambahan}` : ""}`;
  const baris = [kepala];
  for (const i of f.item.filter((x) => x.hasil === "GAGAL" || x.hasil === "PERINGATAN")) baris.push(`  ${IKON_HASIL[i.hasil]} ${i.nama}: ${i.alasan.join("; ")}`);
  for (const i of f.item.filter((x) => x.hasil === "SEBAGIAN")) baris.push(`  ${IKON_HASIL.SEBAGIAN} ${i.nama} SEBAGIAN: ${i.nilai}`);
  const lolos = f.item.filter((x) => x.hasil === "LOLOS");
  if (lolos.length) baris.push(`  ✅ ${lolos.map((i) => i.nama).join(" · ")}`);
  const tt = f.item.filter((x) => x.hasil === "TIDAK_TAHU");
  if (tt.length) baris.push(`  ▫️ tak terbaca: ${tt.map((i) => `${i.nama} (${i.nilai})`).join(" · ")}`);
  const tb = f.item.filter((x) => x.hasil === "TIDAK_BERLAKU");
  if (tb.length) baris.push(`  ➖ tidak berlaku: ${tb.map((i) => i.nama).join(" · ")}`);
  return baris;
}

/** Baris blok ⭐ WALLET BAGUS (tanpa baris kosong di akhir). */
export function barisWalletBagusCek(w: WalletBagusCek, nowMs: number): string[] {
  const r = w.ringkas;
  if (!w.daftar.length) {
    const ch = w.chain ?? "chain ini";
    const b = [w.nRoster ? `⭐ Wallet bagus: tidak ada dari ${w.nRoster} wallet bagus di 100 top trader/holder`
      : w.galatRoster ? `⭐ Wallet bagus: ❔ roster tak terbaca (${w.galatRoster}) — bukan berarti tidak ada`
        : w.nBelumDinilai ? `⭐ Wallet bagus: ❔ belum ada wallet ber-vonis UNTUNG di ${ch} (${w.nBelumDinilai} dari ${w.nKandidat ?? w.nBelumDinilai} kandidat belum dinilai — job nilai-dompet-chain)`
          : w.nKandidat ? `⭐ Wallet bagus: belum ada wallet ber-vonis UNTUNG di ${ch} (${w.nKandidat} kandidat sudah dinilai, tidak ada yang untung beli sendiri)`
            : `⭐ Wallet bagus: roster kosong untuk ${ch} (belum ada kandidat wallet)`];
    if (w.kolLain.length) b.push(`  KOL lain di dalam (belum terbukti bagus): ${w.kolLain.join(", ")}`);
    return b;
  }
  const ikon = r.conviction === "TINGGI" ? "🟢" : r.conviction === "SEDANG" ? "🟡" : "⚪";
  const untung = r.untungPct !== null ? ` · modal ${usdId(r.modalUsd)} → ${usdTanda(r.untungUsd)} (${pctId(r.untungPct)}, median ${pctId(r.medianPct)}) · ${r.nUntung}/${r.nDinilai} untung` : "";
  const baris = [`⭐ WALLET BAGUS DI DALAM: ${r.nDi} (${r.nPegang} pegang · ${r.nSebagian} sebagian · ${r.nKeluar} keluar${r.nTakTahu ? ` · ${r.nTakTahu} status tak terbaca` : ""})${untung} · conviction ${ikon} ${r.conviction}`];
  // 3 Okt 2026 (agen sambung): ringkasan pegang & kesegaran penilaian kualitas (cache lama tanpa field → dihitung di sini)
  const nMemegang = r.nMemegang ?? r.nPegang + r.nSebagian;
  const nPerlu = r.nPerluPembaruan ?? w.daftar.filter((d) => perluPembaruanPenilaian(d.penilaian)).length;
  baris.push(`  ${nMemegang} masih memegang · ${nPerlu} perlu pembaruan${nPerlu ? " (penilaian kualitas belum ada / kedaluwarsa / gagal diambil)" : ""}`);
  const chain = w.chain ?? "chain ini";
  let adaPnl = false;
  const STATUS: Record<BarisWalletBagusCek["status"], string> = { pegang: "🟢 pegang", sebagian: "🟠 sebagian dijual", keluar: "🔴 keluar", tak_tahu: "❔ status tak terbaca", jual_alert: "🟠 alert JUAL (sisa tak terbaca)" };
  for (const d of w.daftar.slice(0, 12)) {
    const kol: KonteksKol | null = d.kol ? { ...d.kol, rapor: d.kol.rapor as KonteksKol["rapor"], hitRunner: null, nDinilai: null, rank30: null, winRate: null, handleX: null, xTerkonfirmasi: false } : null;
    const label = labelSumberWallet({ sumber: d.sumber.filter((x) => x !== "alert"), kol, kategori: d.kategori });
    const pnl = d.pnl30 && d.pnl30.usd !== null ? `${label ? " · " : ""}PnL 30h ${usdTanda(d.pnl30.usd)}*` : "";
    if (pnl) adaPnl = true;
    const isi: string[] = [];
    if (d.sumberPosisi === "alert") {
      isi.push(`alert beli @MC ${usdId(d.mcMasuk)}`);
      if (d.modalUsd) isi.push(usdId(d.modalUsd));
      if (d.kiniPct !== null) isi.push(`harga kini ${pctMentah(d.kiniPct)} dari alert`);
      isi.push("di luar 100 teratas GMGN");
    } else if (d.sumberPosisi === "bot") {
      isi.push(`beli terekam bot ${usdId(d.modalUsd)}`);
    } else {
      isi.push(`masuk MC ${usdId(d.mcMasuk)}`, `modal ${usdId(d.modalUsd)}`, `kini ${usdId(d.nilaiKiniUsd)}`);
      if (d.untungPct !== null) isi.push(pctMentah(d.untungPct));
      else if (d.transferTanpaModal) isi.push("modal transfer masuk tak diketahui (% tak dihitung)");
      else if (d.kiniPct !== null) isi.push(`harga ${pctMentah(d.kiniPct)} dari avg`);
      if ((d.status === "pegang" || d.status === "sebagian") && d.floatingPct !== null && d.floatingPct !== undefined) isi.push(`floating ${pctMentah(d.floatingPct)}`);
    }
    isi.push(STATUS[d.status] + (d.status === "sebagian" && d.persenTerjual !== null ? ` ${Math.round(d.persenTerjual)} %` : ""));
    const th = d.thesis ? ` · 💭 "${d.thesis.teks.slice(0, 100)}${d.thesis.teks.length > 100 ? "…" : ""}" (${lamaLalu(d.thesis.pada, nowMs)})` : "";
    baris.push(`  ${d.kategori ? d.kategori + " " : ""}${d.nama}${label || pnl ? ` [${label}${pnl}]` : ""} ${isi.join(" · ")}${th}`);
    // kualitas per chain (NILAI-POSISI-1) di baris sendiri: identitas & posisi di atas, rekam jejak di bawah (peninjau Astra: dipisah)
    baris.push(`     kualitas ${chain}: ${teksKualitasCek(d.penilaian, chain, nowMs)}`);
  }
  if (w.daftar.length > 12) baris.push(`  … ${w.daftar.length - 12} lainnya di dashboard`);
  if (r.teksTanda) baris.push(`  ${r.teksTanda}`);
  if (w.kolLain.length) baris.push(`  KOL lain di dalam (belum terbukti bagus): ${w.kolLain.join(", ")}`);
  if (adaPnl) baris.push(`  ${CATATAN_PNL30}`);
  baris.push(`  ${CATATAN_VONIS}`);
  if (w.daftar.some((d) => d.kategori)) baris.push(`  Kategori: ${LEGENDA_KATEGORI}`);
  return baris;
}

const filterKosong = (): FilterCek => ({ lolos: true, nGagal: 0, nPeringatan: 0, nTidakTahu: URUT_FILTER.length, nSebagian: 0, item: URUT_FILTER.map((k) => ({ kunci: k, nama: NAMA_FILTER[k], hasil: "TIDAK_TAHU" as const, nilai: "tidak ada data", alasan: [] })) });

/** Teks /cek V2 (teks biasa). `sosial` null = 𝕏 & proyek belum terbaca dalam batas waktu. */
export function formatTeksCekV2(o: ObjekCek, ext: { barisVol?: string | null; sosial?: SosialToken | null; barisScan?: string | null } = {}): string {
  const p = o.pasar, d = o.distribusi;
  const gagal = (o.sumber ?? []).filter((x) => !x.ok);
  const kepala = [
    `🔎 $${o.simbol} (${o.chain}${o.deteksi?.otomatis ? ", terdeteksi otomatis" : ""}) ${o.ca.slice(0, 8)}…`,
    // 3 Okt 2026: wallet rugger daftar boss — baris paling atas sesudah judul (peringatan, bukan penolakan)
    ...(o.bahaya?.teks ? [o.bahaya.teks] : []),
    `MC ${usdId(p.mc)} · liq ${usdId(p.liq)} · umur ${umurTeks(p.umurMenit)} · vol 24j ${usdId(p.vol24)}${p.turnover !== null ? ` (${p.turnover.toFixed(0)}×)` : ""} · holder ${d.holderCount !== null ? d.holderCount.toLocaleString("id-ID") : "?"} · harga 1j ${pctMentah(p.hargaH1Pct)} / 24j ${pctMentah(p.hargaH24Pct)}`,
  ];
  const sosial = ext.sosial ? ext.sosial.teks : "𝕏 & PROYEK: ❔ belum terbaca (batas waktu)";
  if (gagal.length) kepala.push(`⚠️ Sumber gagal: ${gagal.map((x) => `${x.nama} (${(x.galat ?? "gagal").slice(0, 60)})`).join(" · ")} — angka dari sumber ini belum diketahui, bukan nol`);
  // 3 Okt 2026: data wallet GMGN gagal ≠ "tidak ada wallet bagus" (blok ⭐ sendiri tidak diubah — disambung agen wallet)
  const dw = o.dataWallet;
  const blokWallet = dw && dw.status === "GAGAL"
    ? [`⭐ Wallet bagus: ❔ belum diketahui — data wallet GMGN gagal (${dw.galat.join("; ") || "top trader/holder tidak terbaca"}); bukan berarti tidak ada wallet bagus`]
    : [...(dw && dw.status === "SEBAGIAN" ? [`⚠️ Data wallet SEBAGIAN: ${dw.galat.join("; ")} — wallet bagus di sumber yang gagal belum terlihat`] : []), ...barisWalletBagusCek(o.walletBagus ?? KOSONG_WALLET_BAGUS(0), o.pada)];
  return [
    ...kepala, "",
    ...barisFilterCek(o.filter ?? filterKosong()), "",
    ...blokWallet, "",
    sosial,
    `💭 Caller: ${teksThesisRingkas(o.thesis)}`,
    ...(ext.barisVol ? [ext.barisVol] : []),
    ...(ext.barisScan ? [ext.barisScan] : []),
    o.tautan.dashboard,
  ].join("\n");
}

/** Potong teks Telegram (batas 4096) di batas "\n\n" (blok utuh); blok yang terlalu panjang dipotong per baris, baris raksasa dipotong paksa. */
export function pecahTeksTelegram(teks: string, maks = 3900): string[] {
  const out: string[] = [];
  let kini = "";
  const dorong = (bagian: string, pemisah: string): void => {
    if (!kini) { kini = bagian; return; }
    if (kini.length + pemisah.length + bagian.length <= maks) { kini += pemisah + bagian; return; }
    out.push(kini); kini = bagian;
  };
  for (const blok of teks.split("\n\n")) {
    if (blok.length <= maks) { dorong(blok, "\n\n"); continue; }
    let pertama = true;
    for (const baris of blok.split("\n")) {
      const potong: string[] = [];
      for (let i = 0; i === 0 || i < baris.length; i += maks) potong.push(baris.slice(i, i + maks));
      for (const x of potong) { dorong(x, pertama ? "\n\n" : "\n"); pertama = false; }
    }
  }
  if (kini) out.push(kini);
  return out.length ? out : [""];
}

/** Objek lengkap untuk dashboard/Telegram; null bila pair tidak ditemukan di chain mana pun. Memuat top holder GMGN (wallet bagus). */
export async function kumpulkanCekToken(caInput: string, chainOpt?: string): Promise<ObjekCek | null> {
  return (await kumpulkanCekTokenRinci(caInput, chainOpt)).cek;
}

/** kumpulkanCekToken + alasan (3 Okt 2026): chain manual tanpa pair & tanpa data GMGN → kode 404 "tidak ditemukan di chain ini". */
export async function kumpulkanCekTokenRinci(caInput: string, chainOpt?: string): Promise<{ cek: ObjekCek | null; kode: 400 | 404 | 502 | null; alasan: string | null }> {
  const h = await ambilSumberCekRinci(caInput, chainOpt, { holders: true, tolakTakDitemukan: true });
  return h.s ? { cek: susunObjekCek(h.s), kode: null, alasan: null } : { cek: null, kode: h.kode ?? 404, alasan: h.alasan };
}

/** Batas waktu /cek (spek 3 Okt): 𝕏 & proyek ≤ 8 dtk; scan grup ≤ 25 dtk (antre ≤ 20 dtk) — dulu /cek bisa menggantung 180 dtk. */
export const BATAS_CEK = { sosialMs: 8_000, scanMs: 25_000, scanAntreMs: 20_000 } as const;

export async function laporanCekToken(caInput: string, chainOpt?: string): Promise<string> {
  if (!caInput || !caInput.trim()) return "Pakai: /cek <alamat kontrak> [robinhood|bsc|base|solana]";
  const ca = caInput.trim();
  const h = await kumpulkanCekTokenRinci(ca, chainOpt);
  const o = h.cek;
  if (!o) return h.kode === 404 && chainOpt && chainOpt !== "auto"
    ? `Tidak ditemukan di chain ${chainOpt}: ${ca}. ${h.alasan ?? ""}\nCoba tanpa chain (deteksi otomatis): /cek <CA>`
    : `${h.alasan ?? `Tidak menemukan pair untuk ${ca}`}. Tambahkan chain: /cek <CA> bsc`;
  let barisVol: string | null = null;
  try { barisVol = barisVolumeToken(getDb(), o.chain, o.ca); } catch { barisVol = null; }
  // 𝕏 & PROYEK (fxtwitter + website, cache 30 mnt) dan Scan (Rick/TokenScan; LABEL, bukan gerbang) paralel dengan batas waktu.
  // Scan yang sudah ada (scanSegar, tanpa jaringan) dipakai dulu; permintaan baru menyerah sesudah 25 dtk.
  const pSosial = denganBatas<SosialToken | null>(cekSosialToken(o), BATAS_CEK.sosialMs, null);
  const pScan = (async (): Promise<string | null> => {
    const m = await import("./scanGrup.js");
    const segar = m.scanSegar(o.ca);
    if (segar) return m.barisScanRingkas(segar);
    const h = await denganBatas(m.mintaScan(o.ca, o.chain, "cek", { batasAntreMs: BATAS_CEK.scanAntreMs }), BATAS_CEK.scanMs, null);
    return m.barisScanRingkas(h);
  })().catch(() => null);
  const [sosial, barisScan] = await Promise.all([pSosial, pScan]);
  return formatTeksCekV2(o, { barisVol, sosial, barisScan });
}

// ---------------------------------------------------------------------------------------------
// 4. Pantau manual (tombol "📡 Pantau 15 menit" di dashboard & /pantau di Telegram): masukkan token ke mikro_watch
//    tier 1 supaya kolektor mikro (agen watchlist/runner-watch) mulai merekam per menit. Token yang belum ada di
//    tabel tokens dibuat lewat DexScreener (sumber yang sama dengan /cek). Tidak membuka posisi.
// ---------------------------------------------------------------------------------------------
/**
 * Kolektor mikro & runner-watch BENAR-BENAR jalan? (3 Okt 2026, boss: "mikro ini dijalankan kalau diminta saja. saat ini tidak butuh").
 * Dari config yang sama dengan pendaftaran job di index.ts: MODE HANYA DATA hanya mendaftarkan job di hanyaData.jobIzin (config SERVER),
 * mikro-posisi butuh mikro.aktif, runner-watch butuh runnerWatch.pindai/aktif. Tidak mengubah apa pun — hanya membaca.
 */
export function statusKolektorMikro(cfg = getConfig()): { jalan: boolean; runnerJalan: boolean; alasan: string } {
  const izin = (j: string) => !cfg.hanyaData.aktif || cfg.hanyaData.jobIzin.includes(j);
  const jalan = !!cfg.mikro.aktif && izin("mikro-posisi");
  const runnerJalan = (!!cfg.runnerWatch.pindai || !!cfg.runnerWatch.aktif) && izin("runner-watch");
  const alasan = jalan
    ? runnerJalan ? "kolektor mikro & runner-watch jalan" : "kolektor mikro jalan; runner-watch (Entry Score) mati"
    : !cfg.mikro.aktif ? "kolektor mikro MATI (mikro.aktif = false) — Pantau hanya mencatat token, data mikro tidak terkumpul"
      : "kolektor mikro MATI — MODE HANYA DATA: job mikro-posisi tidak ada di hanyaData.jobIzin server; Pantau hanya mencatat token, data mikro tidak terkumpul sampai boss menyalakannya";
  return { jalan, runnerJalan, alasan };
}

export interface HasilPantau { ok: boolean; alasan: string; chain: Chain | null; tokenId: number | null; baru: boolean; sejak: number | null; sudahDipantau: boolean; /** 3 Okt 2026: diisi bila kolektor mikro tidak jalan */ peringatan?: string }
export async function pantauTokenManual(caInput: string, chainOpt?: string, sumber = "dashboard"): Promise<HasilPantau> {
  const h = await pantauTokenManualInti(caInput, chainOpt, sumber);
  const k = statusKolektorMikro();
  return h.ok && !k.jalan ? { ...h, peringatan: k.alasan } : h;
}
async function pantauTokenManualInti(caInput: string, chainOpt?: string, sumber = "dashboard"): Promise<HasilPantau> {
  if (!caInput || !caInput.trim()) return { ok: false, alasan: "CA tidak diberikan", chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  const ca = caInput.trim();
  const petunjuk = chainOpt && chainOpt !== "auto" ? chainOpt : undefined;
  if (petunjuk && !chainSah(petunjuk)) return { ok: false, alasan: `chain tidak dikenal: ${petunjuk}`, chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mikro_watch'").get()) return { ok: false, alasan: "tabel mikro_watch belum ada (migrasi 043)", chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  // Token sudah ada di DB? (tanpa jaringan)
  let token: TokenRow | undefined;
  let chain: Chain | null = null;
  for (const c of petunjuk ? [petunjuk as Chain] : CHAIN_SAH) {
    const t = getTokenByAddress(c, ca);
    if (t) { token = t; chain = c; break; }
  }
  let baru = false;
  if (!token) {
    const tebak = await tebakChain(ca, petunjuk);
    if (!tebak || !tebak.pair) return { ok: false, alasan: `pair tidak ditemukan di DexScreener${petunjuk ? ` (${petunjuk})` : ""}`, chain: tebak?.chain ?? null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
    chain = tebak.chain;
    const p = tebak.pair;
    token = upsertToken({
      chain, address: ca, pairAddress: p.pairAddress ?? null, symbol: p.baseToken?.symbol ?? null, name: p.baseToken?.name ?? null, pairCreatedAt: p.pairCreatedAt ?? null,
      priceUsd: num(p.priceUsd), mcapUsd: p.marketCap ?? p.fdv ?? null, liquidityUsd: p.liquidity?.usd ?? null, vol24hUsd: p.volume?.h24 ?? null, vol1hUsd: p.volume?.h1 ?? null,
      buys1h: p.txns?.h1?.buys ?? null, sells1h: p.txns?.h1?.sells ?? null, buys24h: p.txns?.h24?.buys ?? null, sells24h: p.txns?.h24?.sells ?? null, source: `pantau:${sumber}`,
    });
    baru = true;
  }
  const now = Date.now();
  const ada = db.prepare("SELECT masuk_pada, keluar_pada, tier FROM mikro_watch WHERE token_id = ?").get(token.id) as { masuk_pada: number; keluar_pada: number | null; tier: number } | undefined;
  if (ada && ada.keluar_pada === null) {
    // sudah aktif: naikkan ke tier 1 bila lebih rendah prioritasnya, jangan reset masuk_pada
    if (ada.tier > 1) db.prepare("UPDATE mikro_watch SET tier = 1, prioritas = MAX(prioritas, 100), diperbarui_pada = ? WHERE token_id = ?").run(now, token.id);
    kvSet(`runner_${token.id}`, JSON.stringify({ pada: now, skor: 60, tier: 1 }));
    return { ok: true, alasan: `sudah dipantau sejak ${new Date(ada.masuk_pada).toISOString()}`, chain: chain!, tokenId: token.id, baru, sejak: ada.masuk_pada, sudahDipantau: true };
  }
  const sumberJson = JSON.stringify({ sumber: [sumber], alasan: ["pantau manual"], liqMasuk: token.liquidity_usd ?? null, vol1h: token.vol1h_usd ?? null, smart: null });
  db.prepare(
    `INSERT INTO mikro_watch (token_id, chain, tier, sumber_json, prioritas, masuk_pada, diperbarui_pada, keluar_pada, alasan_keluar, state_pra, skor_terakhir)
     VALUES (?, ?, 1, ?, 100, ?, ?, NULL, NULL, 'WATCH', NULL)
     ON CONFLICT(token_id) DO UPDATE SET chain = excluded.chain, tier = 1, sumber_json = excluded.sumber_json, prioritas = 100,
       masuk_pada = excluded.masuk_pada, diperbarui_pada = excluded.diperbarui_pada, keluar_pada = NULL, alasan_keluar = NULL, state_pra = 'WATCH', skor_terakhir = NULL`,
  ).run(token.id, token.chain, sumberJson, now, now);
  // refresh-panas: kolektor mikro membaca kv runner_<id> untuk mengambil snapshot lebih rapat
  kvSet(`runner_${token.id}`, JSON.stringify({ pada: now, skor: 60, tier: 1 }));
  return { ok: true, alasan: baru ? "token dibuat dari DexScreener & masuk pantauan tier 1" : "masuk pantauan tier 1", chain: chain!, tokenId: token.id, baru, sejak: now, sudahDipantau: false };
}
