// PENILAI WALLET & HANDLE UNTUK KARTU TELEGRAM (3 Okt 2026). Boss:
//   "untuk early degen, setelah dapat token alpha maka dicek ... kalau ada wallet2 tertentu bagus yang ada di dalamnya baru masuk ke
//    early degen ... kecuali dari badi. tetap masuk tapi harus dikasi keterangan"
//   "di conviction pun tidak ngawur semua masuk. banyak tulisan dibeli oleh xxxxx yang ga tau siapa itu. bagus atau ga? kol darimana
//    itu. posisi juga perlu tau beli di berapa si wallet bagus dan floating berapa"
//   "top tier trader itu wallet bagus kalo beli yang dikirim ke sana"
//   "ya sesuai chainnya lah" — wallet dinilai PER CHAIN; "token transfer masuk ga usah dihitung, dianggap tidak ada" — diperjelas boss
//   3 Okt 05:16 (screenshot aplikasi Fomo RugDalio): maksudnya token SAMPAH (airdrop/scam), BUKAN beli lewat Fomo (di Robinhood tercatat
//   transfer dari relayer). Transfer ber-modal (history_transfer_in_cost) = perolehan; hanya transfer TANPA modal diketahui yang % tak dihitung.
//
// SATU tempat untuk menjawab "siapa ini, bagus atau tidak, dari mana, beli di MC berapa, floating berapa" bagi kartu ⚡ EARLY,
// 💎 CONVICTION, 🏆 TOP TIER, ⭐ PILIHAN dan susulan 𝕏. TANPA jaringan: semua dari kv/DB yang sudah ada + baris GMGN yang SUDAH
// diambil pemanggil.
//
// SATU SUMBER KUALITAS (3 Okt 2026, reviewer Astra): kualitas wallet = nilaiDompetChain.penilaianDompet (metode NILAI-POSISI-1, tabel
// dompet_nilai_chain, per chain). PnL 30 hari GMGN wallet_stats (dompet_pnl, menggelembung) TIDAK lagi dipakai sebagai bukti/veto.
//   KANDIDAT  = kv dompet_pilihan + config dompetPilihan.wallets (pilihan boss) ∪ kv dompet_roster (leaderboard Fomo) ∪ fomo_wallet
//               tingkat "dipercaya" (wallet KOL; "cocok" = cocok ukuran saja TIDAK ikut). Alamat: Solana apa adanya, EVM huruf kecil.
//               Dibuang: fomoWallet.walletBlokir, wallet milik handle uji.handleBlokir / handleBlokirChain (kecuali conviction.kolIkut),
//               WALLET BAHAYA kv dompet_bahaya (3 Okt 2026, rugger daftar boss — tanpa pengecualian, juga bila pilihan boss).
//   BAGUS     = vonis UNTUNG yang belum kedaluwarsa DI CHAIN ITU. UNTUNG_1_TOKEN / BELUM_JUAL_UNTUNG / RUGI = bukan bagus (label jujur);
//               DATA_KURANG = "belum ternilai"; tanpa baris = "belum dinilai". PENGECUALIAN PEMILIK: wallet pilihan boss, wallet milik
//               handle conviction.kolIkut / topTier.tambahan → lolos sebagai "pilihan boss", vonisnya tetap ditampilkan.
//   VONIS HANDLE (vonisHandle) per chain: BAGUS hanya bila handle punya wallet di chain ITU yang bagus (UNTUNG) atau pengecualian pemilik.
//               Kelas A/B, trader inti F4, rapor alert, KOL backtest lama = KETERANGAN statistik (harga sesudah alert), bukan bukti
//               untung, tidak membuat BAGUS. Hasil Solana tidak dipakai untuk Robinhood/BSC.
//   POSISI DI TOKEN (posisiDompetDiToken) = SATU penerapan untuk Telegram (posisiWalletBagus) dan /cek (dompetDiToken.cocokkanRoster):
//               modal = history_bought_cost, floating hanya bila masih pegang, status pegang/sebagian/keluar/tak-tahu, ambang debu.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { konteksBuktiDb, nilaiWallet, saringWalletDb, type FomoWalletRow } from "../db/fomoWallet.js";
import { bacaRaporKol, type RaporKol } from "./kolRapor.js";
import { penilaianDompet, type PenilaianDompet } from "./nilaiDompetChain.js";
import { cariBahaya, daftarDompetBahaya } from "./dompetBahaya.js";
import { barisDariTrader } from "./pemenangLama.js";
import { logger } from "../util/logger.js";

const MENIT = 60_000, JAM = 60 * MENIT, HARI = 24 * JAM;

/** Alamat ternormalisasi: Solana (dan alamat non-0x) apa adanya, EVM huruf kecil. */
export const normDompet = (chain: string, w: string): string => (chain === "solana" || !/^0x[0-9a-fA-F]+$/.test(w) ? w : w.toLowerCase());
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** "7vKGq…Xb6" → "7vKG…b6" */
export const pendekW = (w: string): string => (w.length > 10 ? `${w.slice(0, 4)}…${w.slice(-2)}` : w);
/** MC ringkas untuk kartu: 45k · 1.20M · 950. */
export const mcTeks = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : `${Math.round(v)}`);
/** $ ringkas gaya kartu Indonesia: $950 · $1,2rb · $1,25jt. */
export function usdId(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "$?";
  const a = Math.abs(v), t = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return `${v < 0 ? "−" : ""}$${a >= 1e6 ? `${t(a / 1e6, 2)}jt` : a >= 1e3 ? `${t(a / 1e3, 1)}rb` : Math.round(a)}`;
}
/** +80% · −35% */
export const pctTeks = (p: number): string => `${p >= 0 ? "+" : "−"}${Math.abs(Math.round(p))}%`;

// ============================================================================================================================
// KANDIDAT & ROSTER WALLET BAGUS (per chain)
// ============================================================================================================================
/** pilihan = pilihan boss (config dompetPilihan / kv dompet_pilihan BERTANDA grupBoss) · riset = kv dompet_pilihan TANPA grupBoss (riset bot
 *  2 Okt — boss 3 Okt: "Saya ga pernah pilih itu"; tanpa pengecualian pemilik, harus vonis UNTUNG) · fomo = leaderboard Fomo
 *  (kv dompet_roster) · kol = wallet KOL fomo_wallet dipercaya */
export type SumberRoster = "pilihan" | "riset" | "fomo" | "kol";
/** Baris kv dompet_pilihan = pilihan boss hanya bila bertanda grupBoss (wallet GMGN yang boss track, 3 Okt); sisanya riset bot. */
export const barisPilihanBoss = (w: { grupBoss?: unknown } | null | undefined): boolean => typeof w?.grupBoss === "string" && w.grupBoss.trim().length > 0;
export interface AnggotaBagus { chain: string; wallet: string; nama: string; kategori: string; sumber: SumberRoster; skor5: number | null; cielo: number | null;
  /** handle KOL (huruf kecil) dari nama kv / fomo_wallet — lihat handleDariNama; null/absen = bukan handle */
  handle?: string | null;
  /** penilaian NILAI-POSISI-1 wallet ini DI CHAIN INI (absen = belum dimuat; pemanggil menganggapnya belum dinilai) */
  penilaian?: PenilaianDompet;
  /** wallet bagus: vonis UNTUNG segar, atau pengecualian pemilik (pilihan boss / kolIkut / topTier.tambahan). Absen = tidak diketahui. */
  bagus?: boolean;
  /** "pilihan boss" / "pilihan boss (kolIkut @h)" / ringkas vonis UNTUNG; null bila bukan bagus */
  alasanBagus?: string | null }

/**
 * FUNGSI MURNI — handle KOL dari nama kv (3 Okt 2026, temuan peninjau; sama dengan walletBagus.ts): dompet_roster (sumber 'fomo') menulis
 * "<handle> (Fomo)" → handle tanpa akhiran (juga "<handle>" / "@handle"); dompet_pilihan & config hanya "@handle" di nama ATAU label.
 */
export function handleDariNama(nama: Array<string | null | undefined>, sumber: "pilihan" | "riset" | "fomo"): string | null {
  for (const x of nama) {
    const t = String(x ?? "").trim();
    const at = t.match(/(?:^|\s)@([A-Za-z0-9_]{1,30})$/);
    if (at) return at[1]!.toLowerCase();
  }
  if (sumber !== "fomo") return null;
  const b = String(nama.find((x) => !!x && !!String(x).trim()) ?? "").trim().replace(/\s*\(Fomo\)\s*$/i, "").replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,30}$/.test(b) ? b.toLowerCase() : null;
}
/** Nama tampilan tanpa akhiran " (Fomo)" (label sumber sudah ditulis terpisah). */
const namaTampil = (s: string): string => s.replace(/\s*\(Fomo\)\s*$/i, "").trim() || s;
const lowerH = (h: string): string => h.toLowerCase().replace(/^@/, "").trim();

const cacheKandidat = new Map<string, { pada: number; peta: Map<string, AnggotaBagus> }>();
const cacheHandle = new Map<string, { pada: number; peta: Map<string, AnggotaBagus[]> }>();
const cacheFomo = new Map<string, { pada: number; rows: FomoWalletRow[] }>();
let cacheKonteks: { pada: number; k: KonteksPenilai } | null = null;
const warnKosong = new Map<string, number>();
/** UJI SAJA: kosongkan semua cache (kandidat 60 dtk, handle 60 dtk, konteks 60 dtk). */
export function _resetCachePenilai(): void { cacheKandidat.clear(); cacheHandle.clear(); cacheFomo.clear(); cacheKonteks = null; }

/** Isi kv bisa array atau objek {kunci: baris} — format kv dompet_roster di server belum terverifikasi (dibuat 2 Okt di server). */
function daftarKv(kunci: string): Array<Record<string, unknown>> {
  const v = kvGetJson<unknown>(kunci, []);
  const arr = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Record<string, unknown>) : [];
  return arr.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
}

/** Copy score Cielo bila kv memuatnya (nama field belum baku): angka 0–100 atau objek {skor|score}. */
function cieloDari(w: Record<string, unknown>): number | null {
  for (const f of ["cielo", "copyScore", "copy_trade_score", "cieloSkor", "cielo_skor"]) {
    const v = w[f];
    const x = num(v) ?? (v && typeof v === "object" ? num((v as Record<string, unknown>).skor) ?? num((v as Record<string, unknown>).score) ?? num((v as Record<string, unknown>).copy_trade_score) : null);
    if (x !== null) return x;
  }
  return null;
}

/** fomo_wallet tingkat "dipercaya" satu chain (tabel kecil, indeks chain). Tingkat "cocok" (cocok ukuran — belum pasti) tidak ikut.
 *  Cache 60 dtk per chain (dipakai rosterKandidat & handleKeDompet pada tick yang sama). */
function fomoDipercaya(db: Database.Database, chain: string): FomoWalletRow[] {
  const c = cacheFomo.get(chain);
  if (c && Date.now() - c.pada < MENIT) return c.rows;
  let rows: FomoWalletRow[] = [];
  try { rows = db.prepare("SELECT id, handle, chain, wallet, hits, bukti, first_seen, last_seen FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[]; } catch { return []; }
  if (rows.length) { const ctx = konteksBuktiDb(), s = saringWalletDb(); rows = rows.filter((r) => nilaiWallet(r, ctx, s).tingkat === "dipercaya"); }
  cacheFomo.set(chain, { pada: Date.now(), rows });
  return rows;
}

/**
 * SEMUA kandidat wallet satu chain (bagus atau tidak) beserta penilaian NILAI-POSISI-1 chain itu. Kunci = alamat ternormalisasi.
 * Cache 60 dtk per chain (lookup PK dompet_nilai_chain per wallet). Dipakai kartu untuk menampilkan vonis wallet yang BUKAN bagus juga.
 */
export function rosterKandidat(chain: string): Map<string, AnggotaBagus> {
  const c = cacheKandidat.get(chain);
  if (c && Date.now() - c.pada < MENIT) return c.peta;
  const peta = new Map<string, AnggotaBagus>();
  const pasang = (w: Record<string, unknown>, sumber: "pilihan" | "riset" | "fomo") => {
    const wallet = str(w.wallet) ?? str(w.alamat) ?? str(w.address);
    if (!wallet || str(w.chain) !== chain) return;
    const k = normDompet(chain, wallet);
    const lama = peta.get(k);
    const namaKv = str(w.nama) ?? str(w.label);
    peta.set(k, {
      chain, wallet, sumber,
      nama: namaKv ? namaTampil(namaKv) : lama?.nama ?? pendekW(wallet),
      kategori: str(w.kategori) ?? lama?.kategori ?? "",
      skor5: num(w.skor5) ?? lama?.skor5 ?? null,
      cielo: cieloDari(w) ?? lama?.cielo ?? null,
      handle: handleDariNama([str(w.nama), str(w.label)], sumber) ?? lama?.handle ?? null,
    });
  };
  // urutan = prioritas naik: leaderboard dulu, lalu pilihan boss (config, kemudian kv) menimpa
  for (const w of daftarKv("dompet_roster")) pasang(w, "fomo");
  try { for (const w of getConfig().dompetPilihan.wallets) pasang(w as unknown as Record<string, unknown>, "pilihan"); } catch { /* config uji */ }
  for (const w of daftarKv("dompet_pilihan")) pasang(w, barisPilihanBoss(w) ? "pilihan" : "riset");
  let db: Database.Database | null = null;
  try { db = getDb(); } catch { db = null; }
  // wallet KOL fomo_wallet dipercaya (fomoscan / ≥ 2 bukti on-chain) — tidak menimpa pilihan/leaderboard, hanya melengkapi handle
  if (db) for (const r of fomoDipercaya(db, chain)) {
    const k = normDompet(chain, r.wallet);
    const lama = peta.get(k);
    if (lama) { if (!lama.handle) lama.handle = lowerH(r.handle); continue; }
    peta.set(k, { chain, wallet: r.wallet, sumber: "kol", nama: r.handle.replace(/^@/, ""), kategori: "", skor5: null, cielo: null, handle: lowerH(r.handle) });
  }
  // blokir & pengecualian pemilik (sama dengan walletBagus.ts / vonisHandle)
  let ikut = new Set<string>(), tambahan = new Set<string>();
  try {
    const cfg = getConfig();
    const wb = new Set(cfg.fomoWallet.walletBlokir.map((x) => x.trim().toLowerCase()));
    ikut = new Set(cfg.conviction.kolIkut.map(lowerH));
    tambahan = new Set(cfg.topTier.tambahan.map(lowerH));
    const hb = new Set([...cfg.uji.handleBlokir, ...(cfg.uji.handleBlokirChain?.[chain] ?? [])].map(lowerH).filter((h) => !ikut.has(h)));
    for (const [k, a] of peta) if (wb.has(a.wallet.toLowerCase()) || (a.handle && hb.has(a.handle))) peta.delete(k);
  } catch { /* config uji */ }
  // 3 Okt 2026: wallet bahaya (rugger daftar boss) tidak pernah kandidat/bagus — dibuang sebelum penilaian, tanpa pengecualian pemilik
  { const bahaya = daftarDompetBahaya(db ?? undefined); if (bahaya.length) for (const [k, a] of peta) if (cariBahaya(chain, a.wallet, db ?? undefined, bahaya)) peta.delete(k); }
  for (const a of peta.values()) {
    a.penilaian = penilaianDompet(chain, a.wallet, db ?? undefined);
    const pemilik = a.handle && ikut.has(a.handle) ? `kolIkut @${a.handle}` : a.handle && tambahan.has(a.handle) ? `topTier.tambahan @${a.handle}` : null;
    a.bagus = a.sumber === "pilihan" || !!pemilik || a.penilaian.bagus;
    a.alasanBagus = a.sumber === "pilihan" ? "pilihan boss" : pemilik ? `pilihan boss (${pemilik})` : a.penilaian.bagus ? a.penilaian.ringkas : null;
  }
  cacheKandidat.set(chain, { pada: Date.now(), peta });
  return peta;
}

/** Roster wallet BAGUS satu chain: vonis UNTUNG segar di chain ini atau pengecualian pemilik. Roster kosong → WARN (≤ 1×/jam/chain). */
export function rosterBagus(chain: string): Map<string, AnggotaBagus> {
  const peta = new Map([...rosterKandidat(chain)].filter(([, a]) => a.bagus));
  if (!peta.size && Date.now() - (warnKosong.get(chain) ?? 0) > JAM) {
    warnKosong.set(chain, Date.now());
    logger.warn({ chain }, "penilai wallet: belum ada wallet bagus di chain ini (vonis UNTUNG NILAI-POSISI-1 / pilihan boss) — gerbang early menolak semua token chain ini kecuali pilihan Badi");
  }
  return peta;
}

/**
 * Handle → SEMUA wallet kandidat miliknya di chain ini (bagus atau tidak, dengan penilaian). Sumber: fomo_wallet tingkat "dipercaya"
 * (pemetaan handle→wallet hanya "dipercaya") + handle dari nama roster ("<handle> (Fomo)", "@handle"). Cache 60 dtk per chain.
 */
export function handleKeDompet(db: Database.Database, chain: string): Map<string, AnggotaBagus[]> {
  const c = cacheHandle.get(chain);
  if (c && Date.now() - c.pada < MENIT) return c.peta;
  const kandidat = rosterKandidat(chain);
  const out = new Map<string, AnggotaBagus[]>();
  const tambah = (h: string, a: AnggotaBagus) => {
    const k = lowerH(h);
    if (!k) return;
    const arr = out.get(k) ?? [];
    if (!arr.some((x) => x.wallet === a.wallet)) arr.push(a);
    out.set(k, arr);
  };
  if (kandidat.size) {
    for (const r of fomoDipercaya(db, chain)) { const a = kandidat.get(normDompet(chain, r.wallet)); if (a) tambah(r.handle, a); }
    for (const a of kandidat.values()) if (a.handle) tambah(a.handle, a);
  }
  cacheHandle.set(chain, { pada: Date.now(), peta: out });
  return out;
}

/** Handle → wallet BAGUS miliknya di chain ini (subset handleKeDompet: UNTUNG segar / pengecualian pemilik). Handle tanpa wallet bagus absen. */
export function handleKeRoster(db: Database.Database, chain: string): Map<string, AnggotaBagus[]> {
  const out = new Map<string, AnggotaBagus[]>();
  for (const [h, arr] of handleKeDompet(db, chain)) { const b = arr.filter((a) => a.bagus); if (b.length) out.set(h, b); }
  return out;
}

// ============================================================================================================================
// KONTEKS & VONIS HANDLE
// ============================================================================================================================
export interface KelasHandle { kelas: "A" | "B"; hitRunner: number; hitTp1: number | null; n: number }
export interface KonteksPenilai {
  kelas: Record<string, KelasHandle>; inti: Set<string>; kolIkut: Set<string>; blokir: Set<string>; blokirChain: Record<string, Set<string>>;
  tambahan: Set<string>; kolBagusLama: Set<string>; rapor: Record<string, RaporKol>;
  /** 3 Okt 2026: SEMUA wallet kandidat handle di chain itu (bagus atau tidak) untuk label vonis — handleKeDompet. Absen (uji murni) = hanya roster. */
  dompetHandle?: (chain: string, handle: string) => AnggotaBagus[];
  /** @deprecated 3 Okt 2026: DIABAIKAN — veto PnL 30 hari GMGN (dompet_pnl) dihapus; kualitas hanya dari penilaian NILAI-POSISI-1. */
  pnlHandle?: (chain: string, handle: string) => unknown;
}
const lowerSet = (a: string[]): Set<string> => new Set(a.map(lowerH));

/** Handle dibuang boss di chain ini (uji.handleBlokir global / handleBlokirChain), KECUALI disebut eksplisit di conviction.kolIkut. */
export const handleDiblokir = (handle: string, chain: string, k: KonteksPenilai): boolean => {
  const h = lowerH(handle);
  return (k.blokir.has(h) || !!k.blokirChain[chain]?.has(h)) && !k.kolIkut.has(h);
};

/** kv trader_kelas · kv trader_inti · config kolIkut/blokir/topTier.tambahan/kolBagus · rapor KOL · wallet handle per chain. Cache 60 dtk. */
export function muatKonteks(_db?: Database.Database, _nowMs?: number): KonteksPenilai {
  if (cacheKonteks && Date.now() - cacheKonteks.pada < MENIT) return cacheKonteks.k;
  const cfg = getConfig();
  const kelasMentah = kvGetJson<Record<string, KelasHandle>>("trader_kelas", {});
  const kelas: Record<string, KelasHandle> = {};
  for (const [h, v] of Object.entries(kelasMentah && typeof kelasMentah === "object" ? kelasMentah : {})) if (v && (v.kelas === "A" || v.kelas === "B")) kelas[h.toLowerCase()] = v;
  const blokirChain: Record<string, Set<string>> = {};
  for (const [ch, arr] of Object.entries(cfg.uji.handleBlokirChain ?? {})) blokirChain[ch] = lowerSet(arr);
  const k: KonteksPenilai = {
    kelas, inti: lowerSet(kvGetJson<string[]>("trader_inti", [])), kolIkut: lowerSet(cfg.conviction.kolIkut), blokir: lowerSet(cfg.uji.handleBlokir), blokirChain,
    tambahan: lowerSet(cfg.topTier.tambahan), kolBagusLama: lowerSet(cfg.conviction.kolBagus), rapor: bacaRaporKol(),
    dompetHandle: (chain, handle) => { try { return handleKeDompet(getDb(), chain).get(lowerH(handle)) ?? []; } catch { return []; } },
  };
  cacheKonteks = { pada: Date.now(), k };
  return k;
}

export type JenisVonis = "BAGUS" | "B" | "BURUK" | "TAKDIKENAL";
export interface VonisHandle {
  vonis: JenisVonis; ikon: string;
  /** [kualitas, ...pemilik, ...keterangan] — asal[0] = kalimat kualitas per chain (labelVonis) */
  asal: string[];
  kelas?: KelasHandle;
  /** wallet BAGUS milik handle di chain ini (roster) */
  roster?: AnggotaBagus[];
  /** 3 Okt 2026: kalimat kualitas per chain (= asal[0]), keterangan statistik (kelas A/B, inti, rapor — bukan bukti), wallet acuan */
  kualitas?: string; keterangan?: string[]; penilaian?: PenilaianDompet | null; wallet?: AnggotaBagus | null;
}

const teksKelas = (k: KelasHandle): string => `runner ${Math.round(k.hitRunner * 100)}%, n${k.n}`;
/** Label sumber wallet kandidat: pilihan boss / leaderboard Fomo / wallet KOL. */
export const labelSumberRoster = (s: SumberRoster): string => (s === "pilihan" ? "pilihan boss" : s === "riset" ? "riset bot" : s === "kol" ? "wallet KOL" : "leaderboard Fomo");
const kategoriGabung = (ros: AnggotaBagus[]): string => [...new Set(ros.flatMap((r) => Array.from(r.kategori)))].join("");

/** Peringkat penilaian untuk memilih wallet acuan sebuah handle (kecil = lebih kuat). */
const PERINGKAT_VONIS: Record<string, number> = { UNTUNG: 0, UNTUNG_1_TOKEN: 1, BELUM_JUAL_UNTUNG: 2, UNTUNG_KEDALUWARSA: 3, RUGI: 4, DATA_KURANG: 5, BELUM_DINILAI: 6 };
const peringkatPenilaian = (p: PenilaianDompet | undefined): number =>
  !p ? 7 : p.vonis === "UNTUNG" ? (p.bagus ? 0 : PERINGKAT_VONIS.UNTUNG_KEDALUWARSA!) : PERINGKAT_VONIS[p.vonis] ?? 7;
/** FUNGSI MURNI: wallet acuan (penilaian terkuat) dari daftar wallet handle. */
export function walletAcuan(dompet: AnggotaBagus[]): AnggotaBagus | null {
  return [...dompet].sort((a, b) => peringkatPenilaian(a.penilaian) - peringkatPenilaian(b.penilaian))[0] ?? null;
}
/** "✅ untung beli sendiri di solana +$86 rb (…) · wallet 7vKG…b6" — kalimat kualitas satu wallet (tanpa penilaian = belum dinilai). */
export function teksKualitasWallet(a: AnggotaBagus, chain: string): string {
  const p = a.penilaian;
  return `${p ? p.label : `❔ belum dinilai di ${chain}`} · wallet ${pendekW(a.wallet)}`;
}

/** Keterangan STATISTIK satu handle (bukan bukti untung): kelas A/B, trader inti F4, KOL backtest lama, rapor alert. */
export function keteranganStatistik(h: string, k: KonteksPenilai): string[] {
  const out: string[] = [];
  const kelas = k.kelas[h], r = k.rapor[h];
  if (kelas) out.push(`${kelas.kelas === "A" ? "🅰" : "🅱"} statistik harga sesudah alert: kelas ${kelas.kelas} (${teksKelas(kelas)})`);
  if (k.inti.has(h)) out.push("🔹 trader inti F4 (statistik)");
  if (k.kolBagusLama.has(h)) out.push("📜 KOL backtest lama (statistik)");
  if (r?.label === "sampah") out.push(`🗑 rapor alert sampah (n${r.nDinilai})`);
  else if (r?.label === "cepatJual") out.push(`⚡ rapor alert cepat jual (n${r.nDinilai})`);
  else if (r?.label === "bagus") out.push(`rapor alert bagus (n${r.nDinilai}, statistik)`);
  else if (r?.label === "netral") out.push(`rapor alert netral (n${r.nDinilai})`);
  return out;
}

/**
 * FUNGSI MURNI — vonis satu handle DI SATU CHAIN (3 Okt 2026, satu sumber kualitas: penilaian NILAI-POSISI-1 wallet handle di chain itu).
 *  1. blokir (uji.handleBlokir / handleBlokirChain) → BURUK 🚫, KECUALI handle disebut eksplisit di kolIkut.
 *  2. punya wallet di chain ini dengan vonis UNTUNG segar → BAGUS ⭐ (kualitas = kalimat vonis + angka).
 *  3. pengecualian pemilik: wallet pilihan boss / kolIkut / topTier.tambahan → BAGUS "pilihan boss" + vonis wallet tetap ditulis.
 *  4. selain itu dari wallet acuan (penilaian terkuat): UNTUNG_1_TOKEN / BELUM_JUAL_UNTUNG → B; RUGI → BURUK 📉; UNTUNG kedaluwarsa /
 *     DATA_KURANG / belum dinilai → TAK DIKENAL ("belum ternilai" / "belum dinilai di <chain>").
 *  Kelas A/B, trader inti F4, rapor alert = KETERANGAN statistik (asal sesudah kualitas), tidak pernah membuat BAGUS.
 *  `opsi.dompet` = semua wallet handle di chain ini (tanpa itu k.dompetHandle, lalu roster).
 */
export function vonisHandle(handle: string, chain: string, k: KonteksPenilai, handleRoster: Map<string, AnggotaBagus[]>, opsi: { dompet?: AnggotaBagus[] } = {}): VonisHandle {
  const h = lowerH(handle);
  const kelas = k.kelas[h];
  const ket = keteranganStatistik(h, k);
  if (handleDiblokir(h, chain, k)) {
    const kual = k.blokir.has(h) ? "diblokir boss (uji.handleBlokir)" : `diblokir boss di ${chain}`;
    return { vonis: "BURUK", ikon: "🚫", asal: [kual, ...ket], kelas, kualitas: kual, keterangan: ket, penilaian: null, wallet: null };
  }
  const ros = handleRoster.get(h) ?? [];
  const semua = [...(opsi.dompet ?? k.dompetHandle?.(chain, h) ?? [])];
  for (const a of ros) if (!semua.some((x) => x.wallet === a.wallet)) semua.push(a);
  const untung = semua.filter((a) => a.penilaian?.bagus);
  const hasil = (vonis: JenisVonis, ikon: string, kualitas: string, pemilik: string[], acuan: AnggotaBagus | null): VonisHandle =>
    ({ vonis, ikon, asal: [kualitas, ...pemilik, ...ket], kelas, roster: ros.length ? ros : undefined, kualitas, keterangan: ket, penilaian: acuan?.penilaian ?? null, wallet: acuan });
  if (untung.length) {
    const a0 = walletAcuan(untung)!;
    const pilihan = ros.some((x) => x.sumber === "pilihan") ? ["pilihan boss"] : [];
    return hasil("BAGUS", `⭐${kategoriGabung(untung)}`, teksKualitasWallet(a0, chain), pilihan, a0);
  }
  const acuan = walletAcuan(semua);
  const kualAcuan = acuan ? teksKualitasWallet(acuan, chain) : `❔ belum dinilai di ${chain}: wallet ${chain} belum dikenal`;
  const pilihanW = ros.find((x) => x.sumber === "pilihan");
  if (pilihanW || k.kolIkut.has(h) || k.tambahan.has(h)) {
    const asalP = pilihanW ? `pilihan boss (wallet ${pendekW(pilihanW.wallet)})` : k.kolIkut.has(h) ? "pilihan boss (kolIkut)" : "pilihan boss (topTier.tambahan)";
    const ikon = pilihanW ? `⭐${kategoriGabung([pilihanW])}` : k.kolIkut.has(h) ? "🤝" : "📌";
    return hasil("BAGUS", ikon, asalP, [kualAcuan], pilihanW ?? acuan);
  }
  if (!acuan?.penilaian) return hasil("TAKDIKENAL", "❔", kualAcuan, [], acuan);
  const p = acuan.penilaian;
  if (p.vonis === "UNTUNG_1_TOKEN" || p.vonis === "BELUM_JUAL_UNTUNG") return hasil("B", p.ikon, kualAcuan, [], acuan);
  if (p.vonis === "RUGI") return hasil("BURUK", p.ikon, kualAcuan, [], acuan);
  return hasil("TAKDIKENAL", p.ikon, kualAcuan, [], acuan);
}

/** Label satu baris pendek: "✅ untung beli sendiri di solana +$86 rb (…) · wallet 7vKG…b6". */
export const labelVonis = (v: VonisHandle): string => (v.asal[0]?.startsWith(v.ikon) ? v.asal[0] : `${v.ikon} ${v.asal[0] ?? ""}`).trim();

// ============================================================================================================================
// PROFIL HANDLE (X, Fomo)
// ============================================================================================================================
export interface ProfilHandle {
  handleX: string | null; handleFomo: string | null; xTerkonfirmasi: boolean; sumberRoster: string | null; statusRoster: string | null; hit72: number | null;
  rank30: number | null; pnl30: number | null; followers: number | null;
}

/**
 * DB, tabel kecil (kol_roster ±100 baris, kol_fomo ±1.000): profil per handle huruf kecil. Dicocokkan ke handle_fomo ATAU handle_x
 * (jadi username X dari susulan riset juga bisa dicari). Maks 30 handle per kueri.
 */
export function profilHandle(db: Database.Database, handles: string[]): Map<string, ProfilHandle> {
  const out = new Map<string, ProfilHandle>();
  const daftar = [...new Set(handles.map((h) => h.toLowerCase().replace(/^@/, "")).filter(Boolean))];
  const kosong = (): ProfilHandle => ({ handleX: null, handleFomo: null, xTerkonfirmasi: false, sumberRoster: null, statusRoster: null, hit72: null, rank30: null, pnl30: null, followers: null });
  for (let i = 0; i < daftar.length; i += 30) {
    const potong = daftar.slice(i, i + 30), ph = potong.map(() => "?").join(",");
    const ada = new Set(potong);
    try {
      const rows = db.prepare(`SELECT handle_x, handle_fomo, x_terkonfirmasi, sumber, status, hit72 FROM kol_roster WHERE lower(handle_fomo) IN (${ph}) OR lower(handle_x) IN (${ph})`)
        .all(...potong, ...potong) as Array<{ handle_x: string; handle_fomo: string | null; x_terkonfirmasi: number; sumber: string | null; status: string | null; hit72: number | null }>;
      for (const r of rows) {
        for (const kk of [r.handle_fomo?.toLowerCase(), r.handle_x?.toLowerCase()]) {
          if (!kk || !ada.has(kk)) continue;
          const lama = out.get(kk);
          if (lama?.handleX && lama.handleFomo?.toLowerCase() === kk) continue; // baris yang cocok lewat handle_fomo didahulukan
          out.set(kk, { ...(lama ?? kosong()), handleX: r.handle_x, handleFomo: r.handle_fomo, xTerkonfirmasi: !!r.x_terkonfirmasi, sumberRoster: r.sumber, statusRoster: r.status, hit72: r.hit72 });
        }
      }
    } catch { /* tabel opsional */ }
    try {
      const rows = db.prepare(`SELECT handle, followers, pnl_30d_usd, rank_30d FROM kol_fomo WHERE lower(handle) IN (${ph})`).all(...potong) as
        Array<{ handle: string; followers: number | null; pnl_30d_usd: number | null; rank_30d: number | null }>;
      for (const r of rows) {
        const kk = r.handle.toLowerCase();
        const p = out.get(kk) ?? kosong();
        const lebihBaik = r.rank_30d !== null && (p.rank30 === null || r.rank_30d < p.rank30);
        out.set(kk, { ...p, followers: Math.max(p.followers ?? 0, r.followers ?? 0) || null, rank30: lebihBaik ? r.rank_30d : p.rank30, pnl30: lebihBaik || p.pnl30 === null ? r.pnl_30d_usd ?? p.pnl30 : p.pnl30 });
      }
    } catch { /* tabel opsional */ }
  }
  return out;
}

/** FUNGSI MURNI: potongan profil — ["X @h ✔", "Fomo #12 (30 h +$34rb)"]. */
export function bagianProfil(p: ProfilHandle | null | undefined): string[] {
  if (!p) return [];
  const out: string[] = [];
  if (p.handleX) out.push(`X @${esc(p.handleX)} ${p.xTerkonfirmasi ? "✔" : "(diduga)"}`);
  if (p.rank30 !== null) out.push(`Fomo #${p.rank30}${p.pnl30 !== null ? ` (30 h ${p.pnl30 >= 0 ? "+" : ""}${usdId(p.pnl30)})` : ""}`);
  else if (p.pnl30 !== null) out.push(`Fomo 30 h ${p.pnl30 >= 0 ? "+" : ""}${usdId(p.pnl30)}`);
  return out;
}

/** FUNGSI MURNI: "🅰 quanterty — kelas A (runner 44%, n25) · via copyfomo+degentape · X @quanterty ✔ · Fomo #12 (30 h +$34rb)". */
export function teksIdentitas(handle: string, v: VonisHandle, profil: ProfilHandle | null | undefined, sumberFeed: string[] = []): string {
  const feed = [...new Set(sumberFeed.filter(Boolean))];
  // ikon kalimat kualitas yang sama dengan ikon handle tidak diulang ("🎯 satu — 🎯 untung…" → "🎯 satu — untung…")
  const asal = v.asal.map((a, i) => (i === 0 && a.startsWith(`${v.ikon} `) ? a.slice(v.ikon.length + 1) : a));
  return [`${v.ikon} ${esc(handle)} — ${asal.map(esc).join(" · ")}`, ...(feed.length ? [`via ${feed.map(esc).join("+")}`] : []), ...bagianProfil(profil)].join(" · ");
}

// ============================================================================================================================
// POSISI WALLET DI TOKEN — SATU penerapan untuk Telegram (posisiWalletBagus) & /cek (dompetDiToken.cocokkanRoster)
// ============================================================================================================================
/** Status posisi: tak-tahu = saldo tak terbaca (TIDAK dihitung pegang, tidak menambah conviction). */
export type StatusPosisi = "pegang" | "sebagian" | "keluar" | "tak-tahu";
/** Ambang debu: sisa ≤ 1 % dari unit dibeli ATAU nilai sisa < $1 → dianggap sudah keluar. */
export const AMBANG_DEBU = { porsiSisa: 0.01, nilaiUsd: 1 } as const;
/** % untung hanya bila modal ≥ ini (modal debu membuat persen tak bermakna). */
export const MODAL_MIN_PCT_USD = 10;

export interface PosisiDiToken {
  /** alamat ternormalisasi (kunci roster) */
  kunci: string;
  mcMasuk: number | null; avgCost: number | null;
  /** modal = history_bought_cost seumur posisi (cadangan total_cost) — BUKAN buy_volume_cur (siklus kini) */
  modalUsd: number | null; jualUsd: number | null; nilaiKiniUsd: number | null;
  /** profit seumur posisi (cadangan realized + unrealized) */
  untungUsd: number | null; untungPct: number | null; realisasiUsd: number | null;
  /** floating hanya bila masih pegang/sebagian (null bila keluar / tak tahu / transfer masuk tanpa modal diketahui) */
  floatingUsd: number | null; floatingPct: number | null;
  /** harga kini ÷ avg_cost − 1 (tanpa memandang status; /cek) */
  kiniPct: number | null;
  status: StatusPosisi; pernahJual: boolean; persenTerjual: number | null; transferTanpaModal: boolean;
  /** start_holding_at dalam DETIK (null bila kosong) */
  sejakDetik: number | null;
}

/**
 * FUNGSI MURNI — baris GMGN mentah (top trader / top holder) ∩ kunci roster → posisi per wallet. Baris ganda satu wallet digabung per
 * field: nilai PERTAMA yang terisi menang (pemanggil menentukan prioritas lewat urutan). MC masuk & persen terjual & dari-transfer dari
 * pemenangLama.barisDariTrader (dicek pada respons nyata GMGN). Status dari saldo (amount_cur/balance) dengan ambang debu.
 */
export function posisiDompetDiToken(chain: string, roster: { has(k: string): boolean }, baris: Array<Record<string, unknown>>, suplai: number | null, harga: number | null): PosisiDiToken[] {
  const per = new Map<string, Record<string, unknown>>();
  for (const t of baris) {
    const addr = str(t.address) ?? str(t.account_address) ?? str(t.wallet_address);
    if (!addr) continue;
    const k = normDompet(chain, addr);
    if (!roster.has(k)) continue;
    const g = per.get(k) ?? { address: addr };
    for (const [f, v] of Object.entries(t)) if (g[f] === undefined || g[f] === null || g[f] === "") g[f] = v;
    per.set(k, g);
  }
  const out: PosisiDiToken[] = [];
  for (const [k, t] of per) {
    const b = barisDariTrader(t, chain, "", 0, { hargaPuncak: null, supply: suplai });
    const avgB = b?.avg_cost ?? num(t.avg_bought_price);
    const avg = avgB !== null && avgB > 0 ? avgB : null;
    const bal = num(t.amount_cur) ?? num(t.balance) ?? num(t.amount);
    const unitBeli = num(t.history_bought_amount) ?? num(t.buy_amount_cur);
    const nilai = num(t.usd_value) ?? (bal !== null && harga && harga > 0 ? bal * harga : null);
    const persenTerjual = b?.persen_terjual ?? null;
    const pernahJual = (num(t.sell_tx_count_cur) ?? 0) > 0 || (num(t.sell_tx_count) ?? 0) > 0 || (num(t.sell_volume_cur) ?? 0) > 0
      || (num(t.history_sold_amount) ?? 0) > 0 || (persenTerjual ?? 0) > 0;
    const debu = bal !== null && bal > 0 && ((unitBeli !== null && unitBeli > 0 && bal <= AMBANG_DEBU.porsiSisa * unitBeli) || (nilai !== null && nilai < AMBANG_DEBU.nilaiUsd));
    const status: StatusPosisi = bal === null ? "tak-tahu" : bal <= 0 || debu ? "keluar" : pernahJual ? "sebagian" : "pegang";
    const modal = b?.modal_usd !== null && b?.modal_usd !== undefined && b.modal_usd > 0 ? b.modal_usd : null;
    const rp = num(t.realized_profit), up = num(t.unrealized_profit);
    const untung = num(t.profit) ?? (rp !== null || up !== null ? (rp ?? 0) + (up ?? 0) : null);
    const transferTanpaModal = b?.dari_transfer === 1;
    const masih = status === "pegang" || status === "sebagian";
    const unrealPct = num(t.unrealized_pnl);
    const sejak = num(t.start_holding_at);
    out.push({
      kunci: k, avgCost: avg,
      mcMasuk: b?.mc_masuk ?? (avg && suplai && suplai > 0 ? avg * suplai : null),
      modalUsd: modal, jualUsd: num(t.history_sold_income) ?? num(t.sell_volume_cur), nilaiKiniUsd: num(t.usd_value),
      untungUsd: transferTanpaModal ? null : untung, untungPct: modal !== null && modal >= MODAL_MIN_PCT_USD && !transferTanpaModal && untung !== null ? (untung / modal) * 100 : null,
      // 3 Okt 2026 (SATU aturan dengan nilaiDompetChain NILAI-POSISI-1): transfer masuk = perolehan dengan modal history_transfer_in_cost
      // (modal = beli + fee + transfer, barisDariTrader). HANYA transfer TANPA modal diketahui (> 2 % unit; airdrop/kiriman) → untung,
      // realisasi & floating GMGN tidak dipakai (unit tanpa modal menggelembungkan angka GMGN): "modal transfer masuk tak diketahui"
      realisasiUsd: transferTanpaModal ? null : rp,
      floatingUsd: masih && !transferTanpaModal ? up : null,
      floatingPct: !masih || transferTanpaModal ? null : unrealPct !== null ? unrealPct * 100 : harga && avg ? (harga / avg - 1) * 100 : null,
      kiniPct: harga && avg ? (harga / avg - 1) * 100 : null,
      status, pernahJual, persenTerjual, transferTanpaModal,
      sejakDetik: sejak === null || sejak <= 0 ? null : sejak > 1e12 ? Math.round(sejak / 1000) : sejak,
    });
  }
  return out;
}

export type StatusDompet = "pegang" | "sebagian" | "keluar" | "?";
export interface PosisiWallet {
  nama: string; kategori: string; wallet: string; sumberRoster: SumberRoster; sumber: "gmgn" | "bot";
  /** beliUsd = modal (history_bought_cost), sama dengan modalUsd */
  mcMasuk: number | null; beliUsd: number | null; nilaiKini: number | null; untung: number | null; realisasi: number | null;
  floatingPct: number | null; status: StatusDompet; sejak: number | null;
  /** 3 Okt 2026 (aditif): modal, floating $, penilaian NILAI-POSISI-1 wallet di chain ini (null = belum dimuat) */
  modalUsd?: number | null; floatingUsd?: number | null; penilaian?: PenilaianDompet | null;
  /** 3 Okt 2026: transfer masuk TANPA modal diketahui (> 2 % unit) → untung/floating/realisasi tidak dihitung (transfer ber-modal = perolehan) */
  transferTanpaModal?: boolean;
}

/** Telegram: posisi wallet roster (anggota bagus) dari baris GMGN (top trader dulu, lalu holder — nilai pertama menang). */
export function posisiWalletBagus(chain: string, roster: Map<string, AnggotaBagus>, baris: Array<Record<string, unknown>>, suplai: number | null, harga: number | null): PosisiWallet[] {
  return posisiDompetDiToken(chain, roster, baris, suplai, harga).map((p) => {
    const r = roster.get(p.kunci)!;
    return {
      nama: r.nama, kategori: r.kategori, wallet: r.wallet, sumberRoster: r.sumber, sumber: "gmgn" as const,
      mcMasuk: p.mcMasuk, beliUsd: p.modalUsd, modalUsd: p.modalUsd, nilaiKini: p.nilaiKiniUsd, untung: p.transferTanpaModal ? null : p.untungUsd, realisasi: p.realisasiUsd, transferTanpaModal: p.transferTanpaModal,
      floatingPct: p.floatingPct, floatingUsd: p.floatingUsd, status: p.status === "tak-tahu" ? "?" as const : p.status,
      sejak: p.sejakDetik === null ? null : p.sejakDetik * 1000, penilaian: r.penilaian ?? null,
    };
  });
}

/** Beli roster yang terekam bot (dompet_beli_alpha, PK chain+ca+wallet) di luar baris GMGN → ditambahkan sumber 'bot', status '?'. */
export function tambahDariBot(db: Database.Database, chain: string, ca: string, roster: Map<string, AnggotaBagus>, pos: PosisiWallet[]): PosisiWallet[] {
  if (!roster.size) return pos;
  try {
    const ada = new Set(pos.map((p) => normDompet(chain, p.wallet)));
    for (const r of db.prepare("SELECT wallet, MIN(ts) t, SUM(usd) u FROM dompet_beli_alpha WHERE chain = ? AND ca = ? GROUP BY wallet").all(chain, normDompet(chain, ca)) as Array<{ wallet: string; t: number; u: number | null }>) {
      const k = normDompet(chain, r.wallet), a = roster.get(k);
      if (!a || ada.has(k)) continue;
      ada.add(k);
      pos.push({ nama: a.nama, kategori: a.kategori, wallet: a.wallet, sumberRoster: a.sumber, sumber: "bot", mcMasuk: null, beliUsd: r.u, modalUsd: r.u, nilaiKini: null, untung: null, realisasi: null,
        floatingPct: null, floatingUsd: null, status: "?", sejak: r.t, penilaian: a.penilaian ?? null });
    }
  } catch { /* tabel opsional */ }
  return pos;
}

export interface RingkasDompet { nPegang: number; nSebagian: number; nKeluar: number; nTakTahu: number; skor: number; tingkat: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG" }
/** FUNGSI MURNI — bobot sama dengan /cek: 💎 2 · 🔁 2 · 🌱 1 · ⚡ 0,5 (tanpa kategori = 1) untuk wallet yang TERBUKTI masih pegang.
 *  3 Okt 2026: status "?" (tak tahu — baris bot) dihitung nTakTahu saja: bukan pegang, tidak menambah skor conviction. nPegang = pegang + sebagian. */
export function ringkasDompet(pos: PosisiWallet[]): RingkasDompet {
  let skor = 0, nPegang = 0, nSebagian = 0, nKeluar = 0, nTakTahu = 0;
  for (const p of pos) {
    if (p.status === "keluar") { nKeluar++; continue; }
    if (p.status === "?") { nTakTahu++; continue; }
    nPegang++;
    if (p.status === "sebagian") nSebagian++;
    const k = p.kategori;
    skor += (k.includes("💎") ? 2 : 0) + (k.includes("🔁") ? 2 : 0) + (k.includes("🌱") ? 1 : 0) + (k.includes("⚡") ? 0.5 : 0) || 1;
  }
  return { nPegang, nSebagian, nKeluar, nTakTahu, skor, tingkat: !pos.length ? "KOSONG" : skor >= 4 ? "TINGGI" : skor >= 2 ? "SEDANG" : "RENDAH" };
}

const IKON_STATUS: Record<StatusDompet, string> = { pegang: "🟢 pegang", sebagian: "🟠 sebagian dijual (bukan keluar)", keluar: "🔴 sudah keluar", "?": "❔ status tak terbaca" };
export const ikonStatus = (s: StatusDompet): string => IKON_STATUS[s];
/** Urutan tampil: masih pegang dulu, lalu $ modal terbesar. */
export const urutPosisi = (pos: PosisiWallet[]): PosisiWallet[] =>
  [...pos].sort((a, b) => Number(a.status === "keluar") - Number(b.status === "keluar") || Number(a.sumber === "bot") - Number(b.sumber === "bot") || (b.beliUsd ?? 0) - (a.beliUsd ?? 0));

/** FUNGSI MURNI: "🌱 tullytubs (pilihan boss): masuk MC 45k · modal $1,2rb · floating +80% · 🟢 pegang · ✅ untung beli sendiri di solana …". */
export function teksPosisiWallet(p: PosisiWallet): string {
  const kepala = `${p.kategori ? `${p.kategori} ` : ""}${esc(p.nama)} (${labelSumberRoster(p.sumberRoster)})`;
  const kual = p.penilaian ? ` · ${esc(p.penilaian.label)}` : "";
  if (p.sumber === "bot") return `${kepala}: beli ${usdId(p.beliUsd)} terekam bot · tak di top 100 GMGN · ${IKON_STATUS["?"]}${kual}`;
  const b: string[] = [];
  if (p.mcMasuk !== null) b.push(`masuk MC ${mcTeks(p.mcMasuk)}`);
  if (p.beliUsd !== null) b.push(`modal ${usdId(p.beliUsd)}`);
  if (p.transferTanpaModal) b.push("❔ modal transfer masuk tak diketahui (floating/realisasi tidak dihitung)");
  else if (p.status === "keluar") { const r = p.realisasi ?? p.untung; if (r !== null) b.push(`realisasi ${r >= 0 ? "+" : ""}${usdId(r)}`); }
  else if (p.floatingPct !== null) b.push(`floating ${pctTeks(p.floatingPct)}${p.floatingUsd !== null && p.floatingUsd !== undefined ? ` (${p.floatingUsd >= 0 ? "+" : ""}${usdId(p.floatingUsd)})` : ""}`);
  b.push(IKON_STATUS[p.status]);
  return `${kepala}: ${b.join(" · ")}${kual}`;
}

/** FUNGSI MURNI: (MC kini ÷ MC masuk − 1) × 100; null bila data tak lengkap. */
export function floatingPct(mcMasuk: number | null | undefined, mcKini: number | null | undefined): number | null {
  return mcMasuk && mcMasuk > 0 && mcKini && mcKini > 0 ? (mcKini / mcMasuk - 1) * 100 : null;
}

/** FUNGSI MURNI: data kita (MC saat alert) vs GMGN (avg_cost × suplai) — selisih > batas → "⚠ data beda X%". */
export function bandingkanMc(mcDataKita: number | null | undefined, mcGmgn: number | null | undefined, batasPct: number): string | null {
  if (!mcDataKita || !mcGmgn || mcDataKita <= 0 || mcGmgn <= 0) return null;
  const d = Math.abs(mcDataKita / mcGmgn - 1) * 100;
  return d > batasPct ? `⚠ data beda ${Math.round(d)}%` : null;
}

/** Suplai beredar = MC ÷ harga; cadangan raw.circulating_supply / total_supply (GMGN token info). */
export function suplaiDari(mcap: number | null | undefined, harga: number | null | undefined, raw?: Record<string, unknown> | null): number | null {
  if (mcap && harga && mcap > 0 && harga > 0) return mcap / harga;
  return num(raw?.circulating_supply) ?? num(raw?.total_supply) ?? null;
}

// ============================================================================================================================
// GERBANG EARLY
// ============================================================================================================================
export interface PutusanGerbang { lolos: boolean; alasan: string | null; keterangan: string | null; lewat: "wallet" | "badi" | "traderUtama" | "traderInti" | null;
  /** 3 Okt 2026: true = TIDAK diketahui (top trader/holder GMGN gagal) — pemanggil menunda/cek ulang, BUKAN tolak "tanpa wallet bagus" */
  tunda?: boolean }
/**
 * FUNGSI MURNI — gerbang wallet bagus untuk ⚡ EARLY (boss 3 Okt). `pos` = posisi wallet BAGUS (vonis UNTUNG per chain / pilihan boss)
 * dari GMGN + beli terekam bot; `nHandleRoster` = handle ber-wallet-bagus yang beli (alert 24 j, belum ada jual) tetapi wallet-nya tak
 * terlihat di `pos`; `traderUtama` = handle pengecualian pemilik tanpa wallet bagus (hanya info kecuali hitungTraderUtama).
 * Kehadiran dihitung (pegang, sebagian, status tak terbaca); yang sudah keluar penuh tidak.
 *   pilihan Badi tanpa wallet bagus → LOLOS + keterangan ⚪ · belum ada wallet bagus di chain → tolak · wallet bagus belum keluar ≥ minWallet →
 *   lolos · hitungTraderUtama && traderUtama ≥ 1 → lolos · selain itu tolak "tanpa wallet bagus".
 */
export function putusanGerbangEarly(d: { sumber: string; chain: string; pos: PosisiWallet[]; nRoster: number; nHandleRoster?: number; traderUtama: number;
  /** 3 Okt 2026: galat top trader/holder GMGN (null/absen = terbaca). Gagal → "belum diketahui", bukan "tidak ada wallet bagus". */
  gmgnGagal?: string | null;
  /** 6 Okt 2026: handle trader inti ★ yang memicu / membeli token ini (24 j, belum keluar penuh) */
  traderInti?: string[] },
  cfg: { minWallet: number; hitungTraderUtama: boolean; lolosTraderInti?: boolean }): PutusanGerbang {
  const nAda = d.pos.filter((p) => p.status !== "keluar").length + (d.nHandleRoster ?? 0);
  const nKeluar = d.pos.filter((p) => p.status === "keluar").length;
  const rinci = `${nAda} dari ${d.nRoster} wallet bagus ${d.chain} (vonis untung per chain / pilihan boss) di top trader/holder GMGN & beli terekam bot${nKeluar ? `; ${nKeluar} sudah keluar` : ""}`;
  const cukup = nAda >= Math.max(1, cfg.minWallet);
  const gagal = d.gmgnGagal ? `❔ wallet bagus di dalam <b>belum diketahui</b> (${esc(d.gmgnGagal)}; terlihat ${nAda} dari beli terekam bot/alert)` : null;
  if (d.sumber === "memebadi") {
    return cukup
      ? { lolos: true, alasan: null, keterangan: null, lewat: "wallet" }
      : { lolos: true, alasan: null, keterangan: gagal ? `${gagal} — lolos karena pilihan Badi` : `⚪ <b>tidak ada wallet bagus di sini</b> (${rinci}) — lolos karena pilihan Badi`, lewat: "badi" };
  }
  // 6 Okt 2026 (boss): dibeli trader inti ★ → lolos walau tanpa wallet bagus (juga di chain yang belum punya wallet bagus), dengan ⚠
  if (!cukup && cfg.lolosTraderInti && d.traderInti?.length)
    return { lolos: true, alasan: null, keterangan: `⚠ <b>tanpa wallet bagus</b> (${d.nRoster ? rinci : `belum ada wallet bagus ${d.chain}`}) — lolos karena dibeli trader inti ★ ${esc(d.traderInti.slice(0, 4).join(", "))}`, lewat: "traderInti" };
  if (d.nRoster === 0) return { lolos: false, alasan: `belum ada wallet bagus ${d.chain} (vonis untung NILAI-POSISI-1 / pilihan boss)`, keterangan: null, lewat: null };
  if (cukup) return { lolos: true, alasan: null, keterangan: null, lewat: "wallet" };
  if (cfg.hitungTraderUtama && d.traderUtama >= 1) return { lolos: true, alasan: null, keterangan: `⚪ tanpa wallet bagus (${rinci}) — lolos karena ${d.traderUtama} trader pilihan boss`, lewat: "traderUtama" };
  if (gagal) return { lolos: false, alasan: `belum diketahui: ${d.gmgnGagal} — dicek ulang (bukan "tanpa wallet bagus")`, keterangan: null, lewat: null, tunda: true };
  return { lolos: false, alasan: `tanpa wallet bagus (${rinci})`, keterangan: null, lewat: null };
}

// ============================================================================================================================
// ANTI-DOBEL 🏆 (jalur handle topTier.ts vs jalur ⭐ wallet laporanInsider.ts) — kv per (chain, wallet, ca), 7 hari
// ============================================================================================================================
const kunciTopTier = (chain: string, wallet: string, ca: string) => `toptier_w_${chain}|${normDompet(chain, wallet)}|${normDompet(chain, ca)}`;
export function sudahTopTier(chain: string, wallet: string, ca: string, nowMs = Date.now()): boolean {
  const v = Number(kvGet(kunciTopTier(chain, wallet, ca)) ?? NaN);
  return Number.isFinite(v) && nowMs - v < 7 * HARI;
}
export function tandaiTopTier(chain: string, wallet: string, ca: string, nowMs = Date.now()): void { kvSet(kunciTopTier(chain, wallet, ca), String(nowMs)); }

/** Kartu ⭐/🏆 untuk wallet ini boleh dianggap "milik" handle roster? (dipakai conviction & topTier untuk predikat yang sama). */
export function handleBerWalletBagus(handle: string, hRoster: Map<string, AnggotaBagus[]>, tambahan: Set<string>): boolean {
  const h = handle.toLowerCase().replace(/^@/, "");
  return (hRoster.get(h)?.length ?? 0) > 0 || tambahan.has(h);
}

/** Satu baris ringkas untuk daftar pantau ⚡ ENTRY. */
export function ringkasSatuBaris(pos: PosisiWallet[], keterangan: string | null): string {
  if (!pos.length) return keterangan ? keterangan.replace(/<\/?b>/g, "") : "⚪ tanpa wallet bagus";
  const c = ringkasDompet(pos);
  const nama = urutPosisi(pos).slice(0, 3).map((p) => `${p.kategori}${esc(p.nama)}`).join(", ");
  return `⭐ wallet bagus ${pos.length} (pegang ${c.nPegang}, keluar ${c.nKeluar}${c.nTakTahu ? `, tak terbaca ${c.nTakTahu}` : ""}) · conviction ${c.tingkat}: ${nama}`;
}
