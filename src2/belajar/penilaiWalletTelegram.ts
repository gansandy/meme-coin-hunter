// PENILAI WALLET & HANDLE UNTUK KARTU TELEGRAM (3 Okt 2026). Boss:
//   "untuk early degen, setelah dapat token alpha maka dicek ... kalau ada wallet2 tertentu bagus yang ada di dalamnya baru masuk ke
//    early degen ... kecuali dari badi. tetap masuk tapi harus dikasi keterangan"
//   "di conviction pun tidak ngawur semua masuk. banyak tulisan dibeli oleh xxxxx yang ga tau siapa itu. bagus atau ga? kol darimana
//    itu. posisi juga perlu tau beli di berapa si wallet bagus dan floating berapa"
//   "top tier trader itu wallet bagus kalo beli yang dikirim ke sana"
//
// SATU tempat untuk menjawab "siapa ini, bagus atau tidak, dari mana, beli di MC berapa, floating berapa" bagi kartu ⚡ EARLY,
// 💎 CONVICTION, 🏆 TOP TIER, ⭐ PILIHAN dan susulan 𝕏. TANPA jaringan: semua dari kv/DB yang sudah ada + baris GMGN yang SUDAH
// diambil pemanggil. Tidak mengimpor dompetDiToken.ts (sedang diubah paralel) — logika cocokkanRoster DISALIN dan diperluas di sini.
//
//   WALLET BAGUS = roster = kv dompet_pilihan (pilihan boss, kategori 🌱🔁💎⚡) ∪ kv dompet_roster (leaderboard Fomo yang lolos GMGN 30 h)
//                  ∪ config dompetPilihan.wallets. Alamat: Solana apa adanya, EVM huruf kecil. Alamat ganda → pilihan boss menang.
//   HANDLE ber-wallet-bagus = handle yang punya baris fomo_wallet ber-tingkat "dipercaya" (nilaiWallet) dengan alamat di roster,
//                  ditambah handle dari NAMA roster: dompet_roster "<handle> (Fomo)" / "<handle>" / "@handle", dompet_pilihan "@handle"
//                  (nama/label) — sama dengan walletBagus.ts (roster /cek).
//   DIBUANG dari roster (sama dengan walletBagus.ts): wallet di fomoWallet.walletBlokir, wallet yang handle-nya di uji.handleBlokir
//                  (juga uji.handleBlokirChain untuk chain itu) — kecuali handle conviction.kolIkut (vonisHandle memakai pengecualian sama). Wallet KOL fomo_wallet dipercaya (tingkat (c) walletBagus.ts) BELUM ikut —
//                  ganti rosterBagus/handleKeRoster dengan walletBagus.ts setelah pekerjaan paralel itu stabil (SATU definisi).
//   VONIS HANDLE (vonisHandle, murni): blokir → BURUK · wallet bagus / kelas A / trader inti F4 / kolIkut / pilihan pemilik → BAGUS ·
//                  kelas B / KOL backtest lama → B · rapor sampah / cepat jual → BURUK · sisanya TAK DIKENAL.
//
// 3 Okt 2026 (boss: "kol ini sama aja fungsinya dengan wallet. wallet bagus atau tidak ... dijadikan 1 saja"): vonisHandle kini SATU-
// SATUNYA vonis handle — dipakai kartu Telegram DAN walletBagus.ts (Cek CA, /wallet, tab Wallet). Ditambah VETO UNTUNG NYATA (aturan boss
// "Total PnL negatif = buang", gerbang dompetPnl.nilaiLolos): bila PnL 30 hari GMGN (dompet_pnl) wallet milik handle SUDAH dicek dan TIDAK
// lolos → bukan BAGUS (rugi → BURUK 📉, untung tipis/menggelembung → B 📉), kecuali pilihan eksplisit pemilik (kolIkut, topTier.tambahan).
// Lolos gerbang → BAGUS 💰 walau tanpa kelas. Belum dicek / GMGN kosong = tidak ada veto (bukan bukti). Roster leaderboard Fomo
// (kv dompet_roster) yang PnL-nya dicek & tidak lolos juga dikeluarkan dari rosterBagus; pilihan boss tidak pernah.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { konteksBuktiDb, nilaiWallet, saringWalletDb, type FomoWalletRow } from "../db/fomoWallet.js";
import { nilaiLolos, type BarisPnl } from "./dompetPnl.js";
import { bacaRaporKol, type RaporKol } from "./kolRapor.js";
import { logger } from "../util/logger.js";

const MENIT = 60_000, JAM = 60 * MENIT, HARI = 24 * JAM;

/** Alamat ternormalisasi: Solana (dan alamat non-0x) apa adanya, EVM huruf kecil. */
export const normDompet = (chain: string, w: string): string => (chain === "solana" || !/^0x[0-9a-fA-F]+$/.test(w) ? w : w.toLowerCase());
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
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
// ROSTER WALLET BAGUS
// ============================================================================================================================
export interface AnggotaBagus { chain: string; wallet: string; nama: string; kategori: string; sumber: "pilihan" | "fomo"; skor5: number | null; cielo: number | null;
  /** handle KOL (huruf kecil) dari nama kv — lihat handleDariNama; null/absen = bukan handle */
  handle?: string | null }

/**
 * FUNGSI MURNI — handle KOL dari nama kv (3 Okt 2026, temuan peninjau; sama dengan walletBagus.ts): dompet_roster (sumber 'fomo') menulis
 * "<handle> (Fomo)" → handle tanpa akhiran (juga "<handle>" / "@handle"); dompet_pilihan & config hanya "@handle" di nama ATAU label.
 */
export function handleDariNama(nama: Array<string | null | undefined>, sumber: "pilihan" | "fomo"): string | null {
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

const cacheRoster = new Map<string, { pada: number; peta: Map<string, AnggotaBagus> }>();
const cacheHandle = new Map<string, { pada: number; peta: Map<string, AnggotaBagus[]> }>();
const cachePnlHandle = new Map<string, { pada: number; peta: Map<string, PnlVonis> }>();
let cacheKonteks: { pada: number; k: KonteksPenilai } | null = null;
const warnKosong = new Map<string, number>();
/** UJI SAJA: kosongkan semua cache (roster 60 dtk, handle 5 mnt, PnL handle 5 mnt, konteks 60 dtk). */
export function _resetCachePenilai(): void { cacheRoster.clear(); cacheHandle.clear(); cachePnlHandle.clear(); cacheKonteks = null; }

// ============================================================================================================================
// UNTUNG NYATA 30 HARI (dompet_pnl, job dompet-pnl) — bahan veto vonis & roster
// ============================================================================================================================
/** PnL 30 hari yang SUDAH dicek: usd = untung terealisasi 30 hari GMGN, lolos = gerbang dompetPnl.nilaiLolos. */
export interface PnlVonis { usd: number | null; lolos: boolean }

/** Baris dompet_pnl satu wallet (alamat apa adanya ATAU ternormalisasi). null = belum dicek / GMGN kosong ("gagal") / baris lama tanpa
 *  jual_usd (nilaiLolos selalu menolaknya; job dompet-pnl mengecek ulang) — BUKAN bukti, tidak memveto. */
export function pnlDompet(db: Database.Database, chain: string, wallet: string): PnlVonis | null {
  try {
    const r = db.prepare("SELECT pnl30_usd, modal_usd, rasio, jual_usd, gagal FROM dompet_pnl WHERE chain = ? AND (wallet = ? OR wallet = ?) ORDER BY dicek_pada DESC LIMIT 1")
      .get(chain, wallet, normDompet(chain, wallet)) as (BarisPnl & { gagal: string | null }) | undefined;
    if (!r || r.gagal || r.pnl30_usd === null || r.pnl30_usd === undefined || r.jual_usd === null || r.jual_usd === undefined) return null;
    return { usd: r.pnl30_usd, lolos: nilaiLolos(r) };
  } catch { return null; } // tabel opsional (DB uji lama)
}

/** Teks veto PnL (dipakai vonisHandle & walletBagus supaya kalimatnya satu): rugi → BURUK, untung tipis/menggelembung → B. */
export function vetoPnl(p: PnlVonis): { vonis: "BURUK" | "B"; ikon: string; teks: string } {
  return p.usd !== null && p.usd <= 0
    ? { vonis: "BURUK", ikon: "📉", teks: `rugi 30 hari (PnL ${usdId(p.usd)})` }
    : { vonis: "B", ikon: "📉", teks: `PnL 30 hari +${usdId(p.usd)} belum lolos gerbang untung nyata (≥ 15 % modal, jual ≤ 2,5× modal)` };
}
export const teksUntungLolos = (p: PnlVonis): string => `untung nyata 30 hari lolos (PnL +${usdId(p.usd)})`;

/**
 * Handle (huruf kecil) → PnL 30 hari GABUNGAN wallet fomo_wallet DIPERCAYA miliknya: lolos bila SALAH SATU wallet lolos; usd = jumlah.
 * Handle tanpa wallet yang sudah dicek tidak ada di peta. Cache 5 mnt per chain (tabel kecil + lookup PK dompet_pnl).
 */
export function pnlHandleKe(db: Database.Database, chain: string): Map<string, PnlVonis> {
  const c = cachePnlHandle.get(chain);
  if (c && Date.now() - c.pada < 5 * MENIT) return c.peta;
  const out = new Map<string, PnlVonis>();
  let rows: FomoWalletRow[] = [];
  try { rows = db.prepare("SELECT id, handle, chain, wallet, hits, bukti, first_seen, last_seen FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[]; } catch { /* tabel opsional */ }
  if (rows.length) {
    const ctx = konteksBuktiDb(), s = saringWalletDb();
    for (const r of rows) {
      if (nilaiWallet(r, ctx, s).tingkat !== "dipercaya") continue;
      const p = pnlDompet(db, chain, r.wallet);
      if (!p) continue;
      const k = r.handle.toLowerCase().replace(/^@/, "");
      const lama = out.get(k);
      out.set(k, { lolos: (lama?.lolos ?? false) || p.lolos, usd: (lama?.usd ?? 0) + (p.usd ?? 0) });
    }
  }
  cachePnlHandle.set(chain, { pada: Date.now(), peta: out });
  return out;
}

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

/** Roster wallet bagus per chain (kunci = alamat ternormalisasi). Cache 60 dtk per chain. Roster kosong → WARN (≤ 1×/jam/chain). */
export function rosterBagus(chain: string): Map<string, AnggotaBagus> {
  const c = cacheRoster.get(chain);
  if (c && Date.now() - c.pada < MENIT) return c.peta;
  const peta = new Map<string, AnggotaBagus>();
  const pasang = (w: Record<string, unknown>, sumber: "pilihan" | "fomo") => {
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
  for (const w of daftarKv("dompet_pilihan")) pasang(w, "pilihan");
  // blokir (sama dengan walletBagus.ts): wallet busuk & wallet milik handle yang dibuang boss (global + chain ini)
  try {
    const cfg = getConfig();
    const wb = new Set(cfg.fomoWallet.walletBlokir.map((x) => x.trim().toLowerCase()));
    // kecuali handle yang disebut eksplisit di conviction.kolIkut (aturan lama conviction, perintah boss 26 Sep: rodotfun ada di keduanya)
    const ikut = new Set(cfg.conviction.kolIkut.map((h) => h.toLowerCase().replace(/^@/, "")));
    const hb = new Set([...cfg.uji.handleBlokir, ...(cfg.uji.handleBlokirChain?.[chain] ?? [])].map((h) => h.toLowerCase().replace(/^@/, "")).filter((h) => !ikut.has(h)));
    for (const [k, a] of peta) if (wb.has(a.wallet.toLowerCase()) || (a.handle && hb.has(a.handle))) peta.delete(k);
  } catch { /* config uji */ }
  // VETO UNTUNG NYATA (3 Okt 2026, sama dengan walletBagus.ts): wallet leaderboard Fomo yang PnL 30 hari-nya SUDAH dicek dan tidak lolos
  // gerbang (dompetPnl.nilaiLolos) bukan wallet bagus lagi. Pilihan boss tidak pernah diveto. Belum dicek = tetap (bukan bukti).
  try {
    const db = getDb();
    for (const [k, a] of peta) { if (a.sumber !== "fomo") continue; const p = pnlDompet(db, chain, a.wallet); if (p && !p.lolos) peta.delete(k); }
  } catch { /* DB uji tanpa tabel */ }
  if (!peta.size && Date.now() - (warnKosong.get(chain) ?? 0) > JAM) {
    warnKosong.set(chain, Date.now());
    logger.warn({ chain }, "penilai wallet: roster wallet bagus KOSONG untuk chain ini (kv dompet_pilihan/dompet_roster) — gerbang early menolak semua token chain ini");
  }
  cacheRoster.set(chain, { pada: Date.now(), peta });
  return peta;
}

/**
 * Handle → wallet roster miliknya. Sumber: fomo_wallet (tabel kecil, indeks chain) beririsan dengan roster, hanya tingkat "dipercaya"
 * (nilaiWallet) — ditambah handle dari nama roster (handleDariNama: "<handle> (Fomo)", "@handle"). Cache 5 mnt per chain. TIDAK memakai dt_tape.
 */
export function handleKeRoster(db: Database.Database, chain: string): Map<string, AnggotaBagus[]> {
  const c = cacheHandle.get(chain);
  if (c && Date.now() - c.pada < 5 * MENIT) return c.peta;
  const roster = rosterBagus(chain);
  const out = new Map<string, AnggotaBagus[]>();
  const tambah = (h: string, a: AnggotaBagus) => {
    const k = h.toLowerCase().replace(/^@/, "");
    if (!k) return;
    const arr = out.get(k) ?? [];
    if (!arr.some((x) => x.wallet === a.wallet)) arr.push(a);
    out.set(k, arr);
  };
  if (roster.size) {
    let rows: FomoWalletRow[] = [];
    try { rows = db.prepare("SELECT id, handle, chain, wallet, hits, bukti, first_seen, last_seen FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[]; } catch { /* tabel opsional */ }
    const cocok = rows.filter((r) => roster.has(normDompet(chain, r.wallet)));
    if (cocok.length) {
      const ctx = konteksBuktiDb(), s = saringWalletDb();
      for (const r of cocok) if (nilaiWallet(r, ctx, s).tingkat === "dipercaya") tambah(r.handle, roster.get(normDompet(chain, r.wallet))!);
    }
    for (const a of roster.values()) if (a.handle) tambah(a.handle, a);
  }
  cacheHandle.set(chain, { pada: Date.now(), peta: out });
  return out;
}

// ============================================================================================================================
// KONTEKS & VONIS HANDLE
// ============================================================================================================================
export interface KelasHandle { kelas: "A" | "B"; hitRunner: number; hitTp1: number | null; n: number }
export interface KonteksPenilai {
  kelas: Record<string, KelasHandle>; inti: Set<string>; kolIkut: Set<string>; blokir: Set<string>; blokirChain: Record<string, Set<string>>;
  tambahan: Set<string>; kolBagusLama: Set<string>; rapor: Record<string, RaporKol>;
  /** 3 Okt 2026: PnL 30 hari gabungan wallet dipercaya milik handle (pnlHandleKe). Absen (uji murni) = tanpa veto PnL. */
  pnlHandle?: (chain: string, handle: string) => PnlVonis | null;
}
const lowerSet = (a: string[]): Set<string> => new Set(a.map((h) => h.toLowerCase().replace(/^@/, "")));

/** Handle dibuang boss di chain ini (uji.handleBlokir global / handleBlokirChain), KECUALI disebut eksplisit di conviction.kolIkut. */
export const handleDiblokir = (handle: string, chain: string, k: KonteksPenilai): boolean => {
  const h = handle.toLowerCase().replace(/^@/, "");
  return (k.blokir.has(h) || !!k.blokirChain[chain]?.has(h)) && !k.kolIkut.has(h);
};

/** kv trader_kelas · kv trader_inti · config kolIkut/blokir/topTier.tambahan/kolBagus · rapor KOL · PnL handle. Cache 60 dtk. */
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
    pnlHandle: (chain, handle) => { try { return pnlHandleKe(getDb(), chain).get(handle.toLowerCase().replace(/^@/, "")) ?? null; } catch { return null; } },
  };
  cacheKonteks = { pada: Date.now(), k };
  return k;
}

export type JenisVonis = "BAGUS" | "B" | "BURUK" | "TAKDIKENAL";
export interface VonisHandle { vonis: JenisVonis; ikon: string; asal: string[]; kelas?: KelasHandle; roster?: AnggotaBagus[] }

const teksKelas = (k: KelasHandle): string => `runner ${Math.round(k.hitRunner * 100)}%, n${k.n}`;
const labelSumberRoster = (s: "pilihan" | "fomo"): string => (s === "pilihan" ? "pilihan boss" : "leaderboard Fomo");
const kategoriGabung = (ros: AnggotaBagus[]): string => [...new Set(ros.flatMap((r) => Array.from(r.kategori)))].join("");

/**
 * FUNGSI MURNI — vonis satu handle. Urutan:
 *  1. blokir (uji.handleBlokir / handleBlokirChain) → BURUK, KECUALI handle disebut eksplisit di kolIkut (aturan lama conviction:
 *     "dikurangi blokir kecuali yang disebut eksplisit di kolIkut" — mis. rodotfun ada di keduanya).
 *  2. 3 Okt 2026 — VETO UNTUNG NYATA: PnL 30 hari (opsi.pnl = wallet tertentu; tanpa opsi = gabungan wallet dipercaya handle lewat
 *     k.pnlHandle) SUDAH dicek dan TIDAK lolos → BURUK 📉 (rugi) / B 📉 (untung belum lolos gerbang), KECUALI kolIkut / pilihan pemilik.
 *  3. punya wallet roster → BAGUS ("wallet bagus"); 4. kelas A / trader inti F4 / kolIkut / pilihan pemilik → BAGUS dengan asal yang benar.
 *  5. PnL 30 hari lolos gerbang → BAGUS 💰 (walau tanpa kelas).
 *  6. kelas B → B; 7. conviction.kolBagus saja → B ("KOL backtest lama"); 8. rapor sampah / cepat jual → BURUK; 9. TAK DIKENAL
 *     (termasuk rapor alert "bagus" tanpa kelas/wallet — rapor bukan bukti untung).
 */
export function vonisHandle(handle: string, chain: string, k: KonteksPenilai, handleRoster: Map<string, AnggotaBagus[]>, opsi: { pnl?: PnlVonis | null } = {}): VonisHandle {
  const h = handle.toLowerCase().replace(/^@/, "");
  const kelas = k.kelas[h];
  const r = k.rapor[h];
  if (handleDiblokir(h, chain, k)) return { vonis: "BURUK", ikon: "🚫", asal: [k.blokir.has(h) ? "diblokir (uji.handleBlokir)" : `diblokir di ${chain}`], kelas };
  const utama: Array<[string, string]> = [];
  if (kelas?.kelas === "A") utama.push(["🅰", `kelas A (${teksKelas(kelas)})`]);
  if (k.inti.has(h)) utama.push(["🔹", "trader inti F4"]);
  if (k.kolIkut.has(h)) utama.push(["🤝", "kolIkut"]);
  if (k.tambahan.has(h)) utama.push(["📌", "pilihan pemilik"]);
  const ros = handleRoster.get(h);
  const pnl = opsi.pnl !== undefined ? opsi.pnl : k.pnlHandle?.(chain, h) ?? null;
  // pilihan eksplisit pemilik (kolIkut, topTier.tambahan, wallet pilihan boss) tidak diveto — sama dengan rosterBagus
  if (pnl && !pnl.lolos && !k.kolIkut.has(h) && !k.tambahan.has(h) && !ros?.some((x) => x.sumber === "pilihan")) {
    const v = vetoPnl(pnl);
    return { vonis: v.vonis, ikon: v.ikon, asal: [v.teks, ...utama.map((x) => x[1]), ...(kelas?.kelas === "B" ? [`kelas B (${teksKelas(kelas)})`] : [])], kelas };
  }
  const untung = pnl?.lolos ? [teksUntungLolos(pnl)] : [];
  if (ros?.length) {
    const sumber = ros.some((x) => x.sumber === "pilihan") ? "pilihan" : "fomo";
    const kat = kategoriGabung(ros);
    return { vonis: "BAGUS", ikon: `⭐${kat}`, asal: [`wallet bagus${kat ? ` ${kat}` : ""} (${labelSumberRoster(sumber)} · ${ros.map((x) => pendekW(x.wallet)).slice(0, 2).join(", ")})`, ...utama.map((x) => x[1]), ...untung], kelas, roster: ros };
  }
  if (utama.length) return { vonis: "BAGUS", ikon: utama[0]![0], asal: [...utama.map((x) => x[1]), ...untung], kelas };
  if (untung.length) return { vonis: "BAGUS", ikon: "💰", asal: [...untung, ...(kelas?.kelas === "B" ? [`kelas B (${teksKelas(kelas)})`] : [])], kelas };
  if (kelas?.kelas === "B") return { vonis: "B", ikon: "🅱", asal: [`kelas B (${teksKelas(kelas)})`], kelas };
  if (k.kolBagusLama.has(h)) return { vonis: "B", ikon: "📜", asal: ["KOL backtest lama (23 Sep)"] };
  if (r?.label === "sampah") return { vonis: "BURUK", ikon: "🗑", asal: [`rapor sampah (n${r.nDinilai})`] };
  if (r?.label === "cepatJual") return { vonis: "BURUK", ikon: "⚡", asal: [`rapor cepat jual (n${r.nDinilai})`] };
  const lbl = r ? (r.label === "kurang" ? "data kurang" : r.label === "netral" ? `rapor netral (n${r.nDinilai})` : r.label === "bagus" ? `rapor alert bagus (n${r.nDinilai}) tapi belum dinilai wallet/kelas` : r.label) : "tak dikenal";
  return { vonis: "TAKDIKENAL", ikon: "❓", asal: [lbl] };
}

/** Label satu baris pendek: "🅰 kelas A (runner 44%, n25)". */
export const labelVonis = (v: VonisHandle): string => `${v.ikon} ${v.asal[0] ?? ""}`.trim();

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
  return [`${v.ikon} ${esc(handle)} — ${v.asal.map(esc).join(" · ")}`, ...(feed.length ? [`via ${feed.map(esc).join("+")}`] : []), ...bagianProfil(profil)].join(" · ");
}

// ============================================================================================================================
// POSISI WALLET BAGUS DI TOKEN (baris GMGN top trader/holder yang sudah diambil pemanggil)
// ============================================================================================================================
export type StatusDompet = "pegang" | "sebagian" | "keluar" | "?";
export interface PosisiWallet {
  nama: string; kategori: string; wallet: string; sumberRoster: "pilihan" | "fomo"; sumber: "gmgn" | "bot";
  mcMasuk: number | null; beliUsd: number | null; nilaiKini: number | null; untung: number | null; realisasi: number | null;
  floatingPct: number | null; status: StatusDompet; sejak: number | null;
}

/**
 * FUNGSI MURNI — baris GMGN mentah (top trader dulu, lalu holder) ∩ roster → posisi per wallet. Baris ganda (trader + holder) digabung
 * per field (nilai pertama yang terisi menang). MC masuk = avg_cost (cadangan avg_bought_price) × suplai; floating = unrealized_pnl × 100
 * (rasio, seperti cekToken.ts) atau harga/avg − 1; status dari saldo (amount_cur/balance) & jumlah jual.
 */
export function posisiWalletBagus(chain: string, roster: Map<string, AnggotaBagus>, baris: Array<Record<string, unknown>>, suplai: number | null, harga: number | null): PosisiWallet[] {
  const per = new Map<string, Record<string, unknown>>();
  for (const t of baris) {
    const addr = str(t.address) ?? str(t.account_address) ?? str(t.wallet_address);
    if (!addr) continue;
    const k = normDompet(chain, addr);
    if (!roster.has(k)) continue;
    const g = per.get(k) ?? {};
    for (const [f, v] of Object.entries(t)) if (g[f] === undefined || g[f] === null || g[f] === "") g[f] = v;
    per.set(k, g);
  }
  const out: PosisiWallet[] = [];
  for (const [k, t] of per) {
    const r = roster.get(k)!;
    const avg = num(t.avg_cost) ?? num(t.avg_bought_price);
    const bal = num(t.amount_cur) ?? num(t.balance) ?? num(t.amount);
    const jual = (num(t.sell_tx_count_cur) ?? num(t.sell_tx_count) ?? 0) > 0 || (num(t.sell_volume_cur) ?? 0) > 0;
    const status: StatusDompet = bal === null ? "?" : bal > 0 ? (jual ? "sebagian" : "pegang") : "keluar";
    const unreal = num(t.unrealized_pnl);
    const sejak = num(t.start_holding_at);
    out.push({
      nama: r.nama, kategori: r.kategori, wallet: r.wallet, sumberRoster: r.sumber, sumber: "gmgn",
      mcMasuk: avg && avg > 0 && suplai && suplai > 0 ? avg * suplai : null,
      beliUsd: num(t.buy_volume_cur) ?? num(t.history_bought_cost),
      nilaiKini: num(t.usd_value),
      untung: num(t.profit) ?? num(t.total_profit),
      realisasi: num(t.realized_profit),
      floatingPct: status === "keluar" ? null : unreal !== null ? unreal * 100 : harga && avg && avg > 0 ? (harga / avg - 1) * 100 : null,
      status, sejak: sejak === null ? null : sejak < 1e12 ? sejak * 1000 : sejak,
    });
  }
  return out;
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
      pos.push({ nama: a.nama, kategori: a.kategori, wallet: a.wallet, sumberRoster: a.sumber, sumber: "bot", mcMasuk: null, beliUsd: r.u, nilaiKini: null, untung: null, realisasi: null, floatingPct: null, status: "?", sejak: r.t });
    }
  } catch { /* tabel opsional */ }
  return pos;
}

export interface RingkasDompet { nPegang: number; nSebagian: number; nKeluar: number; nTakTahu: number; skor: number; tingkat: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG" }
/** FUNGSI MURNI — bobot sama dengan /cek: 💎 2 · 🔁 2 · 🌱 1 · ⚡ 0,5 (tanpa kategori = 1) untuk wallet yang belum keluar penuh. */
export function ringkasDompet(pos: PosisiWallet[]): RingkasDompet {
  let skor = 0, nPegang = 0, nSebagian = 0, nKeluar = 0, nTakTahu = 0;
  for (const p of pos) {
    if (p.status === "keluar") { nKeluar++; continue; }
    nPegang++;
    if (p.status === "sebagian") nSebagian++;
    if (p.status === "?") nTakTahu++;
    const k = p.kategori;
    skor += (k.includes("💎") ? 2 : 0) + (k.includes("🔁") ? 2 : 0) + (k.includes("🌱") ? 1 : 0) + (k.includes("⚡") ? 0.5 : 0) || 1;
  }
  return { nPegang, nSebagian, nKeluar, nTakTahu, skor, tingkat: !pos.length ? "KOSONG" : skor >= 4 ? "TINGGI" : skor >= 2 ? "SEDANG" : "RENDAH" };
}

const IKON_STATUS: Record<StatusDompet, string> = { pegang: "🟢 pegang", sebagian: "🟠 sebagian dijual", keluar: "🔴 sudah keluar", "?": "❔" };
export const ikonStatus = (s: StatusDompet): string => IKON_STATUS[s];
/** Urutan tampil: masih pegang dulu, lalu $ beli terbesar. */
export const urutPosisi = (pos: PosisiWallet[]): PosisiWallet[] =>
  [...pos].sort((a, b) => Number(a.status === "keluar") - Number(b.status === "keluar") || Number(a.sumber === "bot") - Number(b.sumber === "bot") || (b.beliUsd ?? 0) - (a.beliUsd ?? 0));

/** FUNGSI MURNI: "🌱 tullytubs (pilihan boss): masuk MC 45k · beli $1,2rb · floating +80% · 🟢 pegang". */
export function teksPosisiWallet(p: PosisiWallet): string {
  const kepala = `${p.kategori ? `${p.kategori} ` : ""}${esc(p.nama)} (${labelSumberRoster(p.sumberRoster)})`;
  if (p.sumber === "bot") return `${kepala}: beli ${usdId(p.beliUsd)} terekam bot · tak di top 100 GMGN · ❔`;
  const b: string[] = [];
  if (p.mcMasuk !== null) b.push(`masuk MC ${mcTeks(p.mcMasuk)}`);
  if (p.beliUsd !== null) b.push(`beli ${usdId(p.beliUsd)}`);
  if (p.status === "keluar") { const r = p.realisasi ?? p.untung; if (r !== null) b.push(`realisasi ${r >= 0 ? "+" : ""}${usdId(r)}`); }
  else if (p.floatingPct !== null) b.push(`floating ${pctTeks(p.floatingPct)}`);
  b.push(IKON_STATUS[p.status]);
  return `${kepala}: ${b.join(" · ")}`;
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
export interface PutusanGerbang { lolos: boolean; alasan: string | null; keterangan: string | null; lewat: "wallet" | "badi" | "traderUtama" | null }
/**
 * FUNGSI MURNI — gerbang wallet bagus untuk ⚡ EARLY (boss 3 Okt). `pos` = posisi roster dari GMGN + beli terekam bot; `nHandleRoster` =
 * handle ber-wallet-bagus yang beli (alert 24 j, belum ada jual) tetapi wallet-nya tak terlihat di `pos`; `traderUtama` = handle kelas A /
 * inti / kolIkut tanpa wallet roster (hanya info kecuali hitungTraderUtama).
 *   pilihan Badi tanpa wallet bagus → LOLOS + keterangan ⚪ · roster chain kosong → tolak · wallet bagus belum keluar ≥ minWallet → lolos ·
 *   hitungTraderUtama && traderUtama ≥ 1 → lolos · selain itu tolak "tanpa wallet bagus".
 */
export function putusanGerbangEarly(d: { sumber: string; chain: string; pos: PosisiWallet[]; nRoster: number; nHandleRoster?: number; traderUtama: number },
  cfg: { minWallet: number; hitungTraderUtama: boolean }): PutusanGerbang {
  const nPegang = d.pos.filter((p) => p.status !== "keluar").length + (d.nHandleRoster ?? 0);
  const nKeluar = d.pos.filter((p) => p.status === "keluar").length;
  const rinci = `${nPegang} dari ${d.nRoster} wallet roster ${d.chain} di top trader/holder GMGN & beli terekam bot${nKeluar ? `; ${nKeluar} sudah keluar` : ""}`;
  if (d.sumber === "memebadi") {
    return nPegang >= Math.max(1, cfg.minWallet)
      ? { lolos: true, alasan: null, keterangan: null, lewat: "wallet" }
      : { lolos: true, alasan: null, keterangan: `⚪ <b>tidak ada wallet bagus di sini</b> (${rinci}) — lolos karena pilihan Badi`, lewat: "badi" };
  }
  if (d.nRoster === 0) return { lolos: false, alasan: `roster ${d.chain} kosong (kv dompet_pilihan/dompet_roster)`, keterangan: null, lewat: null };
  if (nPegang >= Math.max(1, cfg.minWallet)) return { lolos: true, alasan: null, keterangan: null, lewat: "wallet" };
  if (cfg.hitungTraderUtama && d.traderUtama >= 1) return { lolos: true, alasan: null, keterangan: `⚪ tanpa wallet roster (${rinci}) — lolos karena ${d.traderUtama} trader utama (kelas A/inti)`, lewat: "traderUtama" };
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
  return `⭐ wallet bagus ${pos.length} (pegang ${c.nPegang}, keluar ${c.nKeluar}) · conviction ${c.tingkat}: ${nama}`;
}

