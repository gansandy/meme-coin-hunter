// ARUS DOMPET (25 Sep 2026, permintaan pemilik): "lihat inflow token, siapa jual & beli realtime, berapa % mereka jual,
// wallet bagus jual berapa % tasnya, wallet B suka hold, wallet C menambah, whale D masuk — pantau semua realtime untuk
// memutuskan". Pemantau arus dompet PER POSISI TERBUKA (riset_np_kertas aktif, uji_kertas conv_kartu*/nadir_* belum
// selesai, live_positions OPEN):
//   1) snapshot top holder GMGN (/v1/market/token_top_holders — JUMLAH TOKEN amount_cur, bukan USD; harga berubah saja
//      bukan jual/beli) → arus_snapshot;
//   2) beda dua snapshot berurutan → kejadian per wallet MASUK/TAMBAH/KURANGI/KELUAR + % tas + USD + kelas wallet
//      (profil wallet_profil_snapshot + tag GMGN) → arus_kejadian;
//   3) kejadian 60 mnt → state EKSPANSI/ABSORPSI/DISTRIBUSI/MATI/UNKNOWN → arus_state;
//   4) kartu "🧭 ARUS DOMPET" hanya bila state BERUBAH atau ada kejadian besar (maks 10/jam, PAPER/pantauan).
// JADWAL MENGIKUTI PASAR (tambahan pemilik 25 Sep): tingkat per posisi dari token_snapshots terakhir — PANAS (MC < $500K &
// gerak/transaksi ekstrem) tiap 40 dtk (maks 2 posisi PANAS), HANGAT tiap 60 dtk, DINGIN tiap 3 mnt. Anggaran total
// ≤ 10 panggilan GMGN/menit (jendela geser); kelebihan permintaan → turunkan tingkat posisi paling dingin dulu.
// Hormati ban/401: host di-ban (util/http), rank GMGN ditahan (401 beruntun), order live berjalan, atau hasil kosong
// beruntun ≥ 3 → tahan 10 mnt.
// STREAM (tahap 2, src2/cepat/streamPosisi.ts): trade on-chain per transaksi (websocket Helius) untuk posisi PANAS Solana
// mengalir ke logika state/kartu yang SAMA (nilaiArus, putuskanKartu); token yang sedang di-stream tidak lagi menghasilkan
// kejadian dari beda snapshot (anti dobel, tandaiStreamArus). `terimaKejadianStream(trade)` = jalur satu-trade lama (uji/CLI).
//
// BELUM MENGUBAH EXIT ARM MANA PUN: state disimpan untuk dievaluasi. Exit berbasis arus (mis. jual saat DISTRIBUSI)
// MENUNGGU hasil backtest arus (docs/riset/skrip/arus-bt/HASIL-ARUS.md). Ambang di AMBANG_ARUS = v0 sementara.
import type Database from "better-sqlite3";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { logger } from "../util/logger.js";
import { kelasDompet, type KelasDompet } from "./bukuPraPump.js";

const MENIT = 60_000, JAM = 60 * MENIT;

// ---------------------------------------------------------------------------------------------------------------------
// AMBANG — v0, akan dikalibrasi dari docs/riset/skrip/arus-bt/HASIL-ARUS.md bila sudah ada. SATU objek supaya mudah diubah.
// ---------------------------------------------------------------------------------------------------------------------
export const AMBANG_ARUS = {
  versi: "v0",
  jendelaMs: 60 * MENIT,              // kejadian yang dinilai nilaiArus
  // kelas wallet
  bagusHitRunner: 0.30,               // BAGUS = tier A/B, ATAU hit_runner ≥ 0,30 dengan n_dinilai ≥ 5 (acuan populasi 0,32); tier X tidak pernah BAGUS
  bagusMinDinilai: 5,
  penahanHoldMenit: 360,              // PENAHAN: hold_median_menit ≥ 360
  scalperHoldMenit: 30,               // SCALPER: hold_median_menit < 30
  whaleUsd: 5_000,                    // WHALE: ≥ $5K ATAU ≥ persentil 90 usd holder token (…)
  whaleP90MinUsd: 500,                // (…) persentil 90 hanya berlaku bila ≥ $500 — token mikro tidak punya "whale" $50
  // kebisingan
  perubahanMinPct: 5,                 // perubahan tas < 5 % diabaikan (transfer kecil/pembulatan)
  usdMin: 20,                         // kejadian < $20 diabaikan
  keluarSisaPct: 1,                   // sisa ≤ 1 % tas lama = KELUAR
  // state
  distribusiBagusJualPct: 40,         // DISTRIBUSI: bagus jual tertimbang ≥ 40 % (≥ 2 wallet) …
  distribusiMinWallet: 2,
  distribusiTop10TurunPct: 25,        // … ATAU tas top-10 non-LP turun ≥ 25 %/60 mnt
  ekspansiMinWallet: 2,               // EKSPANSI: ≥ 2 wallet BAGUS/WHALE masuk atau tambah ≥ 50 %, dan netSmartUsd > 0
  ekspansiTambahPct: 50,
  matiTanpaBeliMs: 3 * JAM,           // MATI: tidak ada kejadian beli 3 jam dan holder_count turun
  // kartu
  besarBagusJualPct: 40,              // kejadian besar: wallet BAGUS jual ≥ 40 % tas …
  besarWhaleMasukUsd: 5_000,          // … atau whale masuk/tambah ≥ $5K
  maksKartuPerJam: 10,
  maksKejadianKartu: 6,
};

// Jadwal & anggaran API (tambahan pemilik 25 Sep: "mengikuti pasar").
export const JADWAL_ARUS = {
  intervalMs: { PANAS: 40_000, HANGAT: 60_000, DINGIN: 180_000 } as Record<TingkatPantau, number>,
  toleransiMs: 3_000,                 // tick job 15 dtk → toleransi kecil supaya 60 dtk tidak meleset jadi 75
  maksPanas: 2,
  anggaranPerMenit: 10,               // total panggilan GMGN modul ini per 60 dtk (jendela geser)
  maksPosisiPerTick: 8,
  batasHolder: 50,
  // tingkatPantau
  panasMcMaks: 500_000,
  panasD1Pct: 15, panasD5Pct: 30, panasTxKali: 3,
  hangatD1Pct: 5, hangatD5Pct: 10, hangatTxKali: 1.5,
  tahanKosongBeruntun: 3,
  tahanMs: 10 * MENIT,
  simpanSnapshotMs: 3 * 24 * JAM,     // arus_snapshot dipangkas > 3 hari (kejadian & state disimpan)
};

// Saklar modul (paper/pantauan). Mati → job tidak memanggil apa pun.
export const ARUS_AKTIF = true;
// PENILAIAN DOMPET BELAJAR (25 Sep 2026, belajar/bukuPraPump.ts → dompet_skor): INSIDER/ALPHA ikut dihitung BAGUS, BAHAYA
// tidak pernah BAGUS (seperti tier X); label INSIDER/ALPHA/BAHAYA/PAUS ditambahkan ke kelas kejadian. Mati → perilaku lama persis.
export const ARUS_PAKAI_KELAS_BELAJAR = true;

export type JenisKejadian = "MASUK" | "TAMBAH" | "KURANGI" | "KELUAR";
export type KelasWallet = "BAGUS" | "PENAHAN" | "SCALPER" | "WHALE" | "SNIPER" | "BUNDLER" | "KOL" | "SMART" | "INSIDER" | "ALPHA" | "BAHAYA" | "PAUS" | "UNKNOWN";
export type StateArus = "EKSPANSI" | "ABSORPSI" | "DISTRIBUSI" | "MATI" | "UNKNOWN";
export type TingkatPantau = "PANAS" | "HANGAT" | "DINGIN";

export interface HolderArus {
  wallet: string;
  jumlah: number;             // jumlah token (amount_cur)
  usd: number | null;         // usd_value
  tags: string[];             // tag GMGN huruf kecil (+ "lp", "twitter")
  lp: boolean;                // pool/bursa: addr_type != 0 atau exchange terisi
  pegangSejakMs?: number | null;
}
export interface SnapshotArus { ts: number; holders: HolderArus[]; limit: number }
export interface ProfilWallet {
  tier: string | null; skorEdge: number | null; hitRate: number | null; hitRunner: number | null; nDinilai: number | null;
  holdMedianMenit: number | null; sprayIndex: number | null; roiMedian: number | null;
  /** Kelas dompet belajar (dompet_skor, bukuPraPump.ts) — opsional; null/absen = belum dinilai. */
  kelasBelajar?: KelasDompet | null;
}
export interface KejadianArus {
  wallet: string; jenis: JenisKejadian;
  pctTas: number | null;      // KURANGI/KELUAR: % tas terjual; TAMBAH: % tambahan thd tas lama; MASUK: null
  usd: number | null;
  kelas: KelasWallet[];
  jumlahLama: number | null; jumlahBaru: number | null;
  batasBawah?: boolean;       // wallet keluar/masuk batas daftar top-N: angka = batas bawah perubahan
  profil?: ProfilWallet | null;
}
export interface RingkasArus {
  bagusJualPctTertimbang: number | null; bagusJualN: number; bagusMasukN: number; whaleMasukUsd: number; netSmartUsd: number;
  penahanMasihPegangPct: number | null; tambahN: number; kurangiN: number; top10TurunPct: number | null;
  holderCountKini: number | null; holderCountLalu: number | null;
}
export interface PasarArus {
  nowMs: number;
  adaPembanding: boolean;              // sudah ada ≥ 2 snapshot (atau kejadian stream)
  snapshotKini: SnapshotArus | null;
  top10TurunPct: number | null;        // tas top-10 non-LP vs snapshot ~60 mnt lalu (positif = turun)
  holderCountKini: number | null;      // token_snapshots.holder_count terakhir
  holderCountLalu: number | null;      // ≈ 3 jam lalu
  beliTerakhirMs: number | null;       // kejadian MASUK/TAMBAH terakhir token ini (seluruh riwayat)
  pengamatanSejakMs: number | null;    // snapshot arus pertama token ini
}
export interface HasilNilaiArus { state: StateArus; ringkas: RingkasArus; alasan: string[] }

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
/** Identitas wallet/CA: EVM huruf kecil, Solana apa adanya (sama dengan wallet_profil_snapshot). */
export const normAlamat = (chain: string, a: string): string => (chain === "solana" ? a : a.toLowerCase());

// ---------------------------------------------------------------------------------------------------------------------
// FUNGSI MURNI
// ---------------------------------------------------------------------------------------------------------------------

/** Satu baris mentah GMGN token_top_holders → HolderArus. Field nyata (dicek 25 Sep 2026): address, addr_type (0 = wallet),
 *  exchange, amount_cur/balance, usd_value, tags[], maker_token_tags[], twitter_username, start_holding_at (detik). */
export function holderDariMentah(chain: string, h: Record<string, unknown>): HolderArus | null {
  const alamat = typeof h.address === "string" && h.address ? h.address : typeof h.account_address === "string" ? h.account_address : "";
  const jumlah = num(h.amount_cur) ?? num(h.balance);
  if (!alamat || jumlah === null || jumlah < 0) return null;
  const tags = new Set<string>();
  for (const k of ["tags", "maker_token_tags"]) {
    const v = h[k];
    if (Array.isArray(v)) for (const t of v) if (typeof t === "string" && t) tags.add(t.toLowerCase());
  }
  if (typeof h.twitter_username === "string" && h.twitter_username.trim()) tags.add("twitter");
  const lp = (num(h.addr_type) ?? 0) !== 0 || (typeof h.exchange === "string" && h.exchange.trim().length > 0);
  if (lp) tags.add("lp");
  const sejak = num(h.start_holding_at);
  return { wallet: normAlamat(chain, alamat), jumlah, usd: num(h.usd_value), tags: [...tags], lp, pegangSejakMs: sejak && sejak > 0 ? sejak * 1000 : null };
}

/** Harga per token dari snapshot (Σ usd / Σ jumlah holder yang keduanya > 0); null bila tidak bisa. */
export function hargaSnapshot(s: SnapshotArus): number | null {
  let u = 0, j = 0;
  for (const h of s.holders) if (h.usd !== null && h.usd > 0 && h.jumlah > 0) { u += h.usd; j += h.jumlah; }
  return j > 0 ? u / j : null;
}

function persentil(v: number[], p: number): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor((p / 100) * (s.length - 1))))]!;
}

/** Ambang WHALE token ini: min($5K, persentil 90 usd holder non-LP), persentil hanya dipakai bila ≥ $500. */
export function ambangWhale(s: SnapshotArus | null): number {
  if (!s) return AMBANG_ARUS.whaleUsd;
  const p90 = persentil(s.holders.filter((h) => !h.lp && h.usd !== null && h.usd > 0).map((h) => h.usd!), 90);
  return p90 !== null && p90 >= AMBANG_ARUS.whaleP90MinUsd ? Math.min(AMBANG_ARUS.whaleUsd, p90) : AMBANG_ARUS.whaleUsd;
}

/** Kelas wallet dari profil (wallet_profil_snapshot), ukuran (USD) & tag GMGN. Tanpa profil/tag/ukuran → UNKNOWN (BUKAN BAGUS). */
export function kelasWallet(tags: string[], usd: number | null, profil: ProfilWallet | null | undefined, ambangWhaleUsd: number): KelasWallet[] {
  const k: KelasWallet[] = [];
  if (profil) {
    const tierBagus = profil.tier === "A" || profil.tier === "B";
    const hitBagus = (profil.hitRunner ?? 0) >= AMBANG_ARUS.bagusHitRunner && (profil.nDinilai ?? 0) >= AMBANG_ARUS.bagusMinDinilai;
    const kb = ARUS_PAKAI_KELAS_BELAJAR ? profil.kelasBelajar ?? null : null;
    const belajarBagus = kb === "INSIDER" || kb === "ALPHA";
    if (profil.tier !== "X" && kb !== "BAHAYA" && (tierBagus || hitBagus || belajarBagus)) k.push("BAGUS");
    if (kb === "INSIDER" || kb === "ALPHA" || kb === "BAHAYA" || kb === "PAUS") k.push(kb);
    if (profil.holdMedianMenit !== null && profil.holdMedianMenit >= AMBANG_ARUS.penahanHoldMenit) k.push("PENAHAN");
    if (profil.holdMedianMenit !== null && profil.holdMedianMenit < AMBANG_ARUS.scalperHoldMenit) k.push("SCALPER");
  }
  if (usd !== null && usd >= ambangWhaleUsd) k.push("WHALE");
  const t = new Set(tags);
  if (t.has("kol") || t.has("renowned") || t.has("twitter")) k.push("KOL");
  if (t.has("smart_degen") || t.has("smart_money") || t.has("smart")) k.push("SMART");
  if (t.has("sniper")) k.push("SNIPER");
  if (t.has("bundler")) k.push("BUNDLER");
  return k.length ? k : ["UNKNOWN"];
}

const pintar = (k: KelasWallet[]): boolean => k.includes("BAGUS") || k.includes("SMART") || k.includes("KOL") || k.includes("WHALE");
const bagusAtauSmart = (k: KelasWallet[]): boolean => k.includes("BAGUS") || k.includes("SMART");

/**
 * FUNGSI MURNI: beda dua snapshot top holder → kejadian per wallet (LP/pool diabaikan).
 * - Dibandingkan JUMLAH TOKEN (harga berubah tapi jumlah tetap = bukan jual/beli). USD = perubahan × harga snapshot baru.
 * - Daftar top-N terpotong (holders ≥ limit): wallet yang hilang/baru muncul di bawah batas terkecil daftar lain = ambigu
 *   (bisa jadi hanya tergeser) → dilewati; di atas batas → kejadian dengan `batasBawah` (angka = batas bawah).
 */
export function bandingkanSnapshot(lama: SnapshotArus, baru: SnapshotArus, profil: Map<string, ProfilWallet>): KejadianArus[] {
  const A = AMBANG_ARUS;
  const harga = hargaSnapshot(baru) ?? hargaSnapshot(lama);
  const whale = ambangWhale(baru);
  const mLama = new Map(lama.holders.filter((h) => !h.lp).map((h) => [h.wallet, h]));
  const mBaru = new Map(baru.holders.filter((h) => !h.lp).map((h) => [h.wallet, h]));
  const penuhLama = lama.holders.length >= lama.limit, penuhBaru = baru.holders.length >= baru.limit;
  const batasLama = penuhLama && lama.holders.length ? Math.min(...lama.holders.map((h) => h.jumlah)) : 0;
  const batasBaru = penuhBaru && baru.holders.length ? Math.min(...baru.holders.map((h) => h.jumlah)) : 0;
  const usdDari = (jml: number): number | null => (harga !== null ? jml * harga : null);
  const out: KejadianArus[] = [];
  const dorong = (w: string, jenis: JenisKejadian, pct: number | null, jml: number, tags: string[], jl: number | null, jb: number | null, batasBawah = false) => {
    const usd = usdDari(jml);
    if (usd !== null && usd < A.usdMin) return;
    const p = profil.get(w) ?? null;
    const tasUsd = usdDari(Math.max(jl ?? 0, jb ?? 0));
    out.push({ wallet: w, jenis, pctTas: pct, usd, kelas: kelasWallet(tags, tasUsd, p, whale), jumlahLama: jl, jumlahBaru: jb, batasBawah: batasBawah || undefined, profil: p });
  };
  for (const [w, hb] of mBaru) {
    const hl = mLama.get(w);
    if (hl) {
      const d = hb.jumlah - hl.jumlah;
      if (hl.jumlah <= 0) continue;
      const rel = (Math.abs(d) / hl.jumlah) * 100;
      if (rel < A.perubahanMinPct) continue;
      if (d > 0) dorong(w, "TAMBAH", rel, d, hb.tags, hl.jumlah, hb.jumlah);
      else if (hb.jumlah <= hl.jumlah * (A.keluarSisaPct / 100)) dorong(w, "KELUAR", 100, -d, hl.tags, hl.jumlah, hb.jumlah);
      else dorong(w, "KURANGI", rel, -d, hl.tags, hl.jumlah, hb.jumlah);
    } else {
      // baru muncul: bila daftar lama terpotong dan jumlahnya ≤ batas lama, mungkin sudah pegang (tak terlihat) — ambigu
      if (penuhLama && hb.jumlah <= batasLama) continue;
      const sudahPegang = penuhLama && hb.pegangSejakMs != null && hb.pegangSejakMs <= lama.ts;
      if (sudahPegang) dorong(w, "TAMBAH", null, hb.jumlah - batasLama, hb.tags, null, hb.jumlah, true);
      else dorong(w, "MASUK", null, hb.jumlah, hb.tags, null, hb.jumlah);
    }
  }
  for (const [w, hl] of mLama) {
    if (mBaru.has(w)) continue;
    if (!penuhBaru) { dorong(w, "KELUAR", 100, hl.jumlah, hl.tags, hl.jumlah, 0); continue; }
    if (hl.jumlah <= batasBaru) continue; // bisa jadi hanya tergeser ke bawah top-N — ambigu
    const turun = hl.jumlah - batasBaru;
    const pct = (turun / hl.jumlah) * 100;
    if (pct < A.perubahanMinPct) continue;
    dorong(w, "KURANGI", pct, turun, hl.tags, hl.jumlah, null, true);
  }
  return out;
}

/** FUNGSI MURNI: % turun Σ tas top-10 non-LP (menurut snapshot lama) dari lama → baru. Positif = turun. Wallet yang hilang
 *  dari daftar baru terpotong dihitung di batas terkecil daftar baru (perkiraan konservatif, bukan 0). */
export function top10TurunPct(lama: SnapshotArus, baru: SnapshotArus): number | null {
  const top = lama.holders.filter((h) => !h.lp).sort((a, b) => b.jumlah - a.jumlah).slice(0, 10);
  const sumLama = top.reduce((s, h) => s + h.jumlah, 0);
  if (sumLama <= 0) return null;
  const mBaru = new Map(baru.holders.map((h) => [h.wallet, h.jumlah]));
  const penuh = baru.holders.length >= baru.limit;
  const batas = penuh && baru.holders.length ? Math.min(...baru.holders.map((h) => h.jumlah)) : 0;
  const sumBaru = top.reduce((s, h) => s + (mBaru.get(h.wallet) ?? (penuh ? Math.min(batas, h.jumlah) : 0)), 0);
  return ((sumLama - sumBaru) / sumLama) * 100;
}

/**
 * FUNGSI MURNI: kejadian 60 mnt + profil + pasar → state arus.
 * Urutan: UNKNOWN (belum ada pembanding) → DISTRIBUSI → MATI → EKSPANSI → ABSORPSI (DISTRIBUSI menang bila bentrok —
 * konservatif). "bagus" untuk jual = BAGUS ∪ SMART; "pintar" untuk netSmartUsd = BAGUS ∪ SMART ∪ KOL ∪ WHALE.
 */
export function nilaiArus(kejadian: KejadianArus[], profil: Map<string, ProfilWallet>, pasar: PasarArus): HasilNilaiArus {
  const A = AMBANG_ARUS;
  const beli = (k: KejadianArus) => k.jenis === "MASUK" || k.jenis === "TAMBAH";
  const jual = (k: KejadianArus) => k.jenis === "KURANGI" || k.jenis === "KELUAR";
  // tas bagus yang MASIH dipegang (snapshot kini) — penyebut jual tertimbang
  const s = pasar.snapshotKini;
  const whale = ambangWhale(s);
  let tasBagusKini = 0, penahanKini = 0;
  for (const h of s?.holders ?? []) {
    if (h.lp) continue;
    const k = kelasWallet(h.tags, h.usd, profil.get(h.wallet), whale);
    if (bagusAtauSmart(k)) tasBagusKini += h.usd ?? 0;
    if (k.includes("PENAHAN")) penahanKini++;
  }
  const jualBagus = kejadian.filter((k) => jual(k) && bagusAtauSmart(k.kelas));
  const jualBagusUsd = jualBagus.reduce((a, k) => a + (k.usd ?? 0), 0);
  const bagusJualN = new Set(jualBagus.map((k) => k.wallet)).size;
  const bagusJualPctTertimbang = jualBagusUsd + tasBagusKini > 0 ? (100 * jualBagusUsd) / (jualBagusUsd + tasBagusKini) : null;
  const bagusMasuk = new Set(kejadian.filter((k) => (k.kelas.includes("BAGUS") || k.kelas.includes("WHALE")) &&
    (k.jenis === "MASUK" || (k.jenis === "TAMBAH" && (k.pctTas === null || k.pctTas >= A.ekspansiTambahPct)))).map((k) => k.wallet));
  const whaleMasukUsd = kejadian.filter((k) => beli(k) && k.kelas.includes("WHALE")).reduce((a, k) => a + (k.usd ?? 0), 0);
  const netSmartUsd = kejadian.filter((k) => pintar(k.kelas)).reduce((a, k) => a + (beli(k) ? 1 : -1) * (k.usd ?? 0), 0);
  const penahanKeluar = new Set(kejadian.filter((k) => k.jenis === "KELUAR" && k.kelas.includes("PENAHAN")).map((k) => k.wallet)).size;
  const ringkas: RingkasArus = {
    bagusJualPctTertimbang, bagusJualN, bagusMasukN: bagusMasuk.size, whaleMasukUsd, netSmartUsd,
    penahanMasihPegangPct: penahanKini + penahanKeluar > 0 ? (100 * penahanKini) / (penahanKini + penahanKeluar) : null,
    tambahN: kejadian.filter(beli).length, kurangiN: kejadian.filter(jual).length,
    top10TurunPct: pasar.top10TurunPct, holderCountKini: pasar.holderCountKini, holderCountLalu: pasar.holderCountLalu,
  };
  const alasan: string[] = [];
  if (!pasar.adaPembanding) return { state: "UNKNOWN", ringkas, alasan: ["snapshot pertama — belum ada pembanding"] };

  const distBagus = bagusJualPctTertimbang !== null && bagusJualPctTertimbang >= A.distribusiBagusJualPct && bagusJualN >= A.distribusiMinWallet;
  const distTop10 = pasar.top10TurunPct !== null && pasar.top10TurunPct >= A.distribusiTop10TurunPct;
  if (distBagus) alasan.push(`wallet bagus jual ${bagusJualPctTertimbang!.toFixed(0)}% tas (tertimbang, ${bagusJualN} wallet) ≥ ${A.distribusiBagusJualPct}%`);
  if (distTop10) alasan.push(`tas top-10 non-LP turun ${pasar.top10TurunPct!.toFixed(0)}% ≥ ${A.distribusiTop10TurunPct}%/60 mnt`);
  if (distBagus || distTop10) return { state: "DISTRIBUSI", ringkas, alasan };

  const lamaDiamati = pasar.pengamatanSejakMs !== null && pasar.nowMs - pasar.pengamatanSejakMs >= A.matiTanpaBeliMs;
  const tanpaBeli = pasar.beliTerakhirMs === null || pasar.nowMs - pasar.beliTerakhirMs >= A.matiTanpaBeliMs;
  const holderTurun = pasar.holderCountKini !== null && pasar.holderCountLalu !== null && pasar.holderCountKini < pasar.holderCountLalu;
  if (lamaDiamati && tanpaBeli && holderTurun) {
    alasan.push(`tidak ada beli ≥ ${A.matiTanpaBeliMs / JAM} jam & holder turun ${pasar.holderCountLalu} → ${pasar.holderCountKini}`);
    return { state: "MATI", ringkas, alasan };
  }
  if (bagusMasuk.size >= A.ekspansiMinWallet && netSmartUsd > 0) {
    alasan.push(`${bagusMasuk.size} wallet BAGUS/WHALE masuk/tambah ≥ ${A.ekspansiTambahPct}% · net smart +$${Math.round(netSmartUsd)}`);
    return { state: "EKSPANSI", ringkas, alasan };
  }
  alasan.push(`tidak ada pola kuat (jual bagus ${bagusJualPctTertimbang === null ? "–" : bagusJualPctTertimbang.toFixed(0) + "%"}, masuk bagus/whale ${bagusMasuk.size}, net smart $${Math.round(netSmartUsd)})`);
  return { state: "ABSORPSI", ringkas, alasan };
}

/** Kejadian besar (memicu kartu walau state tetap): wallet BAGUS/SMART jual ≥ 40 % tas (atau keluar), atau whale masuk/tambah ≥ $5K. */
export function kejadianBesar(k: KejadianArus): boolean {
  const A = AMBANG_ARUS;
  if (bagusAtauSmart(k.kelas) && (k.jenis === "KELUAR" || (k.jenis === "KURANGI" && (k.pctTas ?? 0) >= A.besarBagusJualPct))) return true;
  return k.kelas.includes("WHALE") && (k.jenis === "MASUK" || k.jenis === "TAMBAH") && (k.usd ?? 0) >= A.besarWhaleMasukUsd;
}

/** Kartu hanya bila state BERUBAH (UNKNOWN → state biasa ABSORPSI tidak dihitung) atau ada kejadian besar. */
export function perluKartu(stateLama: StateArus | null, stateBaru: StateArus, adaBesar: boolean): boolean {
  if (adaBesar) return true;
  if (stateBaru === "UNKNOWN") return false;
  if (stateLama === null || stateLama === "UNKNOWN") return stateBaru !== "ABSORPSI";
  return stateLama !== stateBaru;
}

/** Batas global kartu per jam (log ts kartu). */
export function bolehKartuJam(log: number[], nowMs: number, maks = AMBANG_ARUS.maksKartuPerJam): boolean {
  return log.filter((t) => nowMs - t < JAM).length < maks;
}

// ---------- tingkat pantau (jadwal mengikuti pasar) ----------
export interface PasarTingkat {
  mcUsd: number | null;
  dHarga1mPct: number | null;          // % perubahan harga ± 1 mnt terakhir
  dHarga5mPct: number | null;          // % perubahan harga ± 5 mnt terakhir
  txPerMenit: number | null;           // transaksi/menit ± 5 mnt terakhir
  txRata30m: number | null;            // rata-rata transaksi/menit 30 mnt
}
export interface HasilTingkat { tingkat: TingkatPantau; skor: number; alasan: string }

/** FUNGSI MURNI: PANAS bila MC < $500K DAN (|Δ1m| ≥ 15 % ATAU |Δ5m| ≥ 30 % ATAU tx/mnt ≥ 3× rata 30 mnt); HANGAT bila bergerak
 *  (|Δ1m| ≥ 5 %, |Δ5m| ≥ 10 %, tx ≥ 1,5× rata, atau ekstrem tapi MC ≥ $500K) atau data harga tidak ada; selain itu DINGIN.
 *  `skor` = seberapa ekstrem (dipakai memilih 2 PANAS teratas & urutan penurunan tingkat). */
export function tingkatPantau(p: PasarTingkat): HasilTingkat {
  const J = JADWAL_ARUS;
  const d1 = p.dHarga1mPct === null ? null : Math.abs(p.dHarga1mPct);
  const d5 = p.dHarga5mPct === null ? null : Math.abs(p.dHarga5mPct);
  const rasioTx = p.txPerMenit !== null && p.txRata30m !== null && p.txRata30m > 0 ? p.txPerMenit / p.txRata30m : null;
  const skor = Math.max((d1 ?? 0) / J.panasD1Pct, (d5 ?? 0) / J.panasD5Pct, (rasioTx ?? 0) / J.panasTxKali);
  const ekstrem = (d1 !== null && d1 >= J.panasD1Pct) || (d5 !== null && d5 >= J.panasD5Pct) || (rasioTx !== null && rasioTx >= J.panasTxKali);
  const bergerak = (d1 !== null && d1 >= J.hangatD1Pct) || (d5 !== null && d5 >= J.hangatD5Pct) || (rasioTx !== null && rasioTx >= J.hangatTxKali);
  const rinci = `Δ1m ${d1 === null ? "–" : d1.toFixed(0) + "%"} · Δ5m ${d5 === null ? "–" : d5.toFixed(0) + "%"} · tx ${rasioTx === null ? "–" : rasioTx.toFixed(1) + "×"} · MC ${p.mcUsd === null ? "–" : "$" + Math.round(p.mcUsd / 1000) + "K"}`;
  if (ekstrem && p.mcUsd !== null && p.mcUsd < J.panasMcMaks) return { tingkat: "PANAS", skor, alasan: rinci };
  if (ekstrem || bergerak) return { tingkat: "HANGAT", skor, alasan: rinci };
  if (d1 === null && d5 === null && rasioTx === null) return { tingkat: "HANGAT", skor: 0, alasan: "data pasar tidak ada — " + rinci };
  return { tingkat: "DINGIN", skor, alasan: rinci };
}

const lajuTingkat = (t: TingkatPantau): number => 60_000 / JADWAL_ARUS.intervalMs[t];

/**
 * FUNGSI MURNI: batasi PANAS (maks 2, skor tertinggi; sisanya HANGAT), lalu bila permintaan panggilan/menit melebihi anggaran,
 * turunkan tingkat posisi PALING DINGIN dulu (HANGAT skor terendah → DINGIN; baru sesudah HANGAT habis, PANAS → HANGAT → …).
 */
export function rencanaTingkat(items: Array<{ key: string; tingkat: TingkatPantau; skor: number }>, anggaranPerMenit = JADWAL_ARUS.anggaranPerMenit, maksPanas = JADWAL_ARUS.maksPanas): Map<string, TingkatPantau> {
  const t = new Map(items.map((i) => [i.key, i.tingkat]));
  const skor = new Map(items.map((i) => [i.key, i.skor]));
  const panas = items.filter((i) => i.tingkat === "PANAS").sort((a, b) => b.skor - a.skor);
  for (const i of panas.slice(maksPanas)) t.set(i.key, "HANGAT");
  const permintaan = () => [...t.values()].reduce((a, x) => a + lajuTingkat(x), 0);
  while (permintaan() > anggaranPerMenit + 1e-9) {
    const turunkan = (dari: TingkatPantau, ke: TingkatPantau): boolean => {
      const cal = [...t.entries()].filter(([, x]) => x === dari).sort((a, b) => (skor.get(a[0]) ?? 0) - (skor.get(b[0]) ?? 0))[0];
      if (!cal) return false;
      t.set(cal[0], ke);
      return true;
    };
    if (turunkan("HANGAT", "DINGIN")) continue;
    if (turunkan("PANAS", "HANGAT")) continue;
    break; // semua DINGIN — penjadwal tetap membatasi lewat jendela anggaran (round-robin, tertua dulu)
  }
  return t;
}

/**
 * FUNGSI MURNI: posisi yang dipanggil tick ini. Jatuh tempo = sekarang − snapshot terakhir ≥ interval tingkat − toleransi.
 * Urutan: PANAS dulu, lalu HANGAT, lalu DINGIN; dalam tingkat: belum pernah / paling terlambat dulu. Dibatasi sisa anggaran
 * jendela menit & maks posisi per tick.
 */
export function pilihJadwal(items: Array<{ key: string; tingkat: TingkatPantau; terakhirMs: number | null }>, nowMs: number, sisaAnggaran: number, maksPosisi = JADWAL_ARUS.maksPosisiPerTick): string[] {
  const urut: Record<TingkatPantau, number> = { PANAS: 0, HANGAT: 1, DINGIN: 2 };
  const jatuh = items
    .map((i) => ({ ...i, lambat: i.terakhirMs === null ? Infinity : (nowMs - i.terakhirMs) / JADWAL_ARUS.intervalMs[i.tingkat] }))
    .filter((i) => i.terakhirMs === null || nowMs - i.terakhirMs >= JADWAL_ARUS.intervalMs[i.tingkat] - JADWAL_ARUS.toleransiMs)
    .sort((a, b) => urut[a.tingkat] - urut[b.tingkat] || b.lambat - a.lambat);
  return jatuh.slice(0, Math.max(0, Math.min(sisaAnggaran, maksPosisi))).map((i) => i.key);
}

// ---------------------------------------------------------------------------------------------------------------------
// DB
// ---------------------------------------------------------------------------------------------------------------------
const CHAIN_OK = new Set<string>(["solana", "bsc", "base", "robinhood"]); // arc: GMGN arc belum andal

export interface PosisiArus { chain: Chain; ca: string; sumber: string[]; hargaMasuk: number | null; pada: number }

/** Posisi terbuka (dedup per chain+ca): riset_np_kertas aktif (Solana), uji_kertas conv_kartu… & nadir_… belum selesai (≤ 8 hari),
 *  live_positions OPEN. */
export function daftarPosisiTerbuka(nowMs = Date.now(), db: Database.Database = getDb()): PosisiArus[] {
  const peta = new Map<string, PosisiArus>();
  const tambah = (chain: string, ca: string, sumber: string, harga: number | null, pada: number) => {
    if (!CHAIN_OK.has(chain) || !ca) return;
    const kunci = `${chain}:${normAlamat(chain, ca)}`;
    const ada = peta.get(kunci);
    if (ada) { if (!ada.sumber.includes(sumber)) ada.sumber.push(sumber); if (ada.hargaMasuk === null) ada.hargaMasuk = harga; ada.pada = Math.min(ada.pada, pada); return; }
    peta.set(kunci, { chain: chain as Chain, ca: normAlamat(chain, ca), sumber: [sumber], hargaMasuk: harga, pada });
  };
  for (const r of db.prepare("SELECT arm, ca, harga_masuk h, COALESCE(masuk_pada, pada) p FROM riset_np_kertas WHERE status = 'aktif'").all() as Array<{ arm: string; ca: string; h: number | null; p: number }>) {
    tambah("solana", r.ca, `np:${r.arm}`, r.h, r.p);
  }
  for (const r of db.prepare(
    `SELECT grup, COALESCE(chain, 'solana') chain, ca, harga_masuk h, pada p FROM uji_kertas
     WHERE ((grup >= 'conv_kartu' AND grup < 'conv_kartv') OR (grup >= 'nadir_' AND grup < 'nadir\`'))
       AND pada >= ? AND selesai = 0 AND harga_masuk > 0 AND COALESCE(status, 'aktif') NOT IN ('tidak_terisi', 'unknown', 'tutup')`,
  ).all(nowMs - 8 * 24 * JAM) as Array<{ grup: string; chain: string; ca: string; h: number | null; p: number }>) {
    tambah(r.chain, r.ca, `uji:${r.grup}`, r.h, r.p);
  }
  for (const r of db.prepare("SELECT chain, token_address ca, varian, opened_at p FROM live_positions WHERE status = 'OPEN'").all() as Array<{ chain: string; ca: string; varian: string | null; p: number }>) {
    tambah(r.chain, r.ca, `live:${r.varian ?? "?"}`, null, r.p);
  }
  // 14 Okt 2026: 🛡 penjaga harga (belajar/penjaga.ts) — token sinyal 48 jam & /penjaga <CA> ikut snapshot holder (tanpa kartu arus)
  try {
    // 21 Okt: dibatasi 30 (perintah dulu, lalu sinyal terbaru) — 484 token membuat snapshot tak pernah diulang
    for (const r of db.prepare("SELECT chain, ca, mulai FROM penjaga_pantau WHERE sampai > ? ORDER BY (sumber = 'perintah') DESC, mulai DESC LIMIT 30").all(nowMs) as Array<{ chain: string; ca: string; mulai: number }>) tambah(r.chain, r.ca, "penjaga", null, r.mulai);
  } catch { /* tabel belum ada (migrasi 177) */ }
  return [...peta.values()];
}

const kunciPos = (chain: string, ca: string) => `${chain}:${ca}`;

/** Profil terbaru per wallet dari wallet_profil_snapshot (idx_wps_asof: chain, wallet, as_of DESC — tanpa lower()) + kelas
 *  dompet belajar (dompet_skor, PK). Wallet tanpa profil tapi punya kelas belajar → profil kosong berisi kelas itu saja. */
export function muatProfil(db: Database.Database, chain: string, wallets: string[]): Map<string, ProfilWallet> {
  const st = db.prepare(
    "SELECT tier, skor_edge, hit_rate, hit_runner, n_dinilai, hold_median_menit, spray_index, roi_median FROM wallet_profil_snapshot WHERE chain = ? AND wallet = ? ORDER BY as_of DESC LIMIT 1",
  );
  const out = new Map<string, ProfilWallet>();
  for (const w of new Set(wallets)) {
    const r = st.get(chain, w) as Record<string, number | string | null> | undefined;
    const kb = ARUS_PAKAI_KELAS_BELAJAR ? kelasDompet(chain, w, db)?.kelas ?? null : null;
    if (!r) {
      if (kb) out.set(w, { tier: null, skorEdge: null, hitRate: null, hitRunner: null, nDinilai: null, holdMedianMenit: null, sprayIndex: null, roiMedian: null, kelasBelajar: kb });
      continue;
    }
    out.set(w, {
      tier: (r.tier as string | null) ?? null, skorEdge: num(r.skor_edge), hitRate: num(r.hit_rate), hitRunner: num(r.hit_runner), nDinilai: num(r.n_dinilai),
      holdMedianMenit: num(r.hold_median_menit), sprayIndex: num(r.spray_index), roiMedian: num(r.roi_median), ...(kb ? { kelasBelajar: kb } : {}),
    });
  }
  return out;
}

function muatSnapshot(db: Database.Database, chain: string, ca: string, ts: number): SnapshotArus {
  const rows = db.prepare("SELECT wallet, jumlah_token j, usd, tags FROM arus_snapshot WHERE chain = ? AND ca = ? AND ts = ?").all(chain, ca, ts) as Array<{ wallet: string; j: number; usd: number | null; tags: string | null }>;
  return {
    ts, limit: JADWAL_ARUS.batasHolder,
    holders: rows.map((r) => { const tags = r.tags ? r.tags.split(",").filter(Boolean) : []; return { wallet: r.wallet, jumlah: r.j, usd: r.usd, tags, lp: tags.includes("lp") }; }),
  };
}
const tsSnapshotTerakhir = (db: Database.Database, chain: string, ca: string, sebelum = Infinity): number | null =>
  (db.prepare("SELECT MAX(ts) t FROM arus_snapshot WHERE chain = ? AND ca = ? AND ts < ?").get(chain, ca, Number.isFinite(sebelum) ? sebelum : Number.MAX_SAFE_INTEGER) as { t: number | null }).t;

/** tokens.address dinormalisasi sama (repos.normalizeAddress: EVM huruf kecil) → pencocokan persis, pakai UNIQUE(chain, address). */
function tokenId(db: Database.Database, chain: string, ca: string): number | null {
  const r = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(chain, normAlamat(chain, ca)) as { id: number } | undefined;
  return r?.id ?? null;
}

interface BarisTs { ts: number; price_usd: number | null; mcap_usd: number | null; holder_count: number | null; buys1h: number | null; sells1h: number | null }

/** Data pasar dari token_snapshots (tanpa panggilan API): harga Δ1m/Δ5m, perkiraan tx/menit dari hitungan bergulir 1 jam
 *  (buys1h+sells1h: laju Δ mnt ≈ (N(t) − N(t−Δ))/Δ + N(t−Δ)/60), MC, holder_count kini & ≈ 3 jam lalu. */
export function pasarDariSnapshot(db: Database.Database, chain: string, ca: string, nowMs: number): { tingkat: PasarTingkat; holderKini: number | null; holderLalu: number | null } {
  const kosong = { tingkat: { mcUsd: null, dHarga1mPct: null, dHarga5mPct: null, txPerMenit: null, txRata30m: null }, holderKini: null, holderLalu: null };
  const id = tokenId(db, chain, ca);
  if (id === null) return kosong;
  const pada = db.prepare("SELECT ts, price_usd, mcap_usd, holder_count, buys1h, sells1h FROM token_snapshots WHERE token_id = ? AND ts <= ? ORDER BY ts DESC LIMIT 1");
  const L = pada.get(id, nowMs) as BarisTs | undefined;
  if (!L) return kosong;
  const lalu3j = pada.get(id, nowMs - 3 * JAM) as BarisTs | undefined;
  const holderLalu = lalu3j && nowMs - lalu3j.ts <= 4 * JAM ? lalu3j.holder_count : null;
  if (nowMs - L.ts > 5 * MENIT) return { tingkat: { ...kosong.tingkat, mcUsd: L.mcap_usd }, holderKini: L.holder_count, holderLalu };
  const ref = (mnt: number, maksMnt: number): BarisTs | null => {
    const r = pada.get(id, L.ts - mnt * MENIT) as BarisTs | undefined;
    return r && L.ts - r.ts <= maksMnt * MENIT ? r : null;
  };
  const dP = (r: BarisTs | null) => (r && r.price_usd && L.price_usd ? ((L.price_usd - r.price_usd) / r.price_usd) * 100 : null);
  const n = (r: BarisTs) => (r.buys1h ?? 0) + (r.sells1h ?? 0);
  const adaTx = L.buys1h !== null || L.sells1h !== null;
  const laju = (r: BarisTs | null) => (r && adaTx ? Math.max(0, (n(L) - n(r)) / Math.max(1, (L.ts - r.ts) / MENIT) + n(r) / 60) : null);
  const r1 = ref(1, 3), r5 = ref(5, 10), r30 = ref(30, 45);
  return {
    tingkat: { mcUsd: L.mcap_usd, dHarga1mPct: dP(r1), dHarga5mPct: dP(r5), txPerMenit: laju(r5), txRata30m: r30 ? laju(r30) : adaTx ? n(L) / 60 : null },
    holderKini: L.holder_count, holderLalu,
  };
}

function simpanKejadian(db: Database.Database, chain: string, ca: string, ts: number, kej: KejadianArus[]): void {
  const ins = db.prepare("INSERT INTO arus_kejadian (chain, ca, ts, wallet, jenis, pct_tas, usd, kelas, profil_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const k of kej) {
    const pj = k.profil || k.batasBawah ? JSON.stringify({ ...(k.profil ?? {}), batasBawah: k.batasBawah ?? false, jumlahLama: k.jumlahLama, jumlahBaru: k.jumlahBaru }) : null;
    ins.run(chain, ca, ts, k.wallet, k.jenis, k.pctTas, k.usd, k.kelas.join(","), pj);
  }
}

/** Kejadian + ts (jendela di memori stream per transaksi — kejadian kedaluwarsa dibuang per detik). */
export interface KejadianBerwaktu { ts: number; k: KejadianArus }

function kejadianJendelaTs(db: Database.Database, chain: string, ca: string, nowMs: number): KejadianBerwaktu[] {
  return (db.prepare("SELECT ts, wallet, jenis, pct_tas, usd, kelas FROM arus_kejadian WHERE chain = ? AND ca = ? AND ts > ? AND ts <= ?")
    .all(chain, ca, nowMs - AMBANG_ARUS.jendelaMs, nowMs) as Array<{ ts: number; wallet: string; jenis: JenisKejadian; pct_tas: number | null; usd: number | null; kelas: string | null }>)
    .map((r) => ({ ts: r.ts, k: { wallet: r.wallet, jenis: r.jenis, pctTas: r.pct_tas, usd: r.usd, kelas: (r.kelas ? r.kelas.split(",") : ["UNKNOWN"]) as KelasWallet[], jumlahLama: null, jumlahBaru: null } }));
}
function kejadianJendela(db: Database.Database, chain: string, ca: string, nowMs: number): KejadianArus[] {
  return kejadianJendelaTs(db, chain, ca, nowMs).map((x) => x.k);
}

function stateTerakhir(db: Database.Database, chain: string, ca: string): StateArus | null {
  const r = db.prepare("SELECT state FROM arus_state WHERE chain = ? AND ca = ? ORDER BY ts DESC LIMIT 1").get(chain, ca) as { state: StateArus } | undefined;
  return r?.state ?? null;
}

function simbol(db: Database.Database, chain: string, ca: string): string {
  const r = db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { symbol: string | null } | undefined;
  return r?.symbol || ca.slice(0, 6);
}

// ---------- kartu ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usdPendek = (v: number | null): string => {
  if (v === null) return "$?";
  const a = Math.abs(v);
  return (v < 0 ? "−" : "") + (a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(1)}K` : `$${a.toFixed(0)}`);
};
const walletPendek = (w: string) => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

function barisKejadian(k: KejadianArus): string {
  const kelas = k.kelas.join("/");
  const bb = k.batasBawah ? "≥" : "";
  const aksi = k.jenis === "MASUK" ? `MASUK +${usdPendek(k.usd)}`
    : k.jenis === "TAMBAH" ? `TAMBAH ${k.pctTas === null ? "" : `${bb}+${k.pctTas.toFixed(0)}% tas `}(+${usdPendek(k.usd)})`
      : k.jenis === "KELUAR" ? `KELUAR 100% tas (−${usdPendek(k.usd)})`
        : `KURANGI ${bb}${(k.pctTas ?? 0).toFixed(0)}% tas (−${usdPendek(k.usd)})`;
  return `• <b>${kelas}</b> <code>${walletPendek(k.wallet)}</code> ${aksi}${kejadianBesar(k) ? " ⚠️" : ""}`;
}

/** Teks kartu 🧭 ARUS DOMPET (maks 6 kejadian terpenting: besar dulu, lalu USD terbesar). */
export function susunKartuArus(o: { sym: string; chain: string; ca: string; stateLama: StateArus | null; nilai: HasilNilaiArus; kejadian: KejadianArus[]; tingkat: TingkatPantau | null; sumber: string[] }): string {
  const r = o.nilai.ringkas;
  const top = [...o.kejadian].sort((a, b) => Number(kejadianBesar(b)) - Number(kejadianBesar(a)) || Math.abs(b.usd ?? 0) - Math.abs(a.usd ?? 0)).slice(0, AMBANG_ARUS.maksKejadianKartu);
  const baris = [
    `🧭 <b>ARUS DOMPET $${esc(o.sym)}</b> · ${o.chain}${o.tingkat ? ` · ${o.tingkat}` : ""}`,
    `<i>PAPER / pantauan, bukan saran</i> (ambang ${AMBANG_ARUS.versi})`,
    `State: <b>${o.nilai.state}</b>${o.stateLama && o.stateLama !== o.nilai.state ? ` (sebelumnya ${o.stateLama})` : ""}`,
    ...o.nilai.alasan.map((a) => `– ${esc(a)}`),
  ];
  if (top.length) baris.push("", "Kejadian penting (60 mnt):", ...top.map(barisKejadian));
  baris.push("", `Ringkas 60 mnt: jual bagus ${r.bagusJualPctTertimbang === null ? "–" : r.bagusJualPctTertimbang.toFixed(0) + "%"} (${r.bagusJualN} wallet) · net smart ${usdPendek(r.netSmartUsd)} · whale masuk ${usdPendek(r.whaleMasukUsd)} · beli ${r.tambahN} / jual ${r.kurangiN}` +
    (r.penahanMasihPegangPct !== null ? ` · penahan masih pegang ${r.penahanMasihPegangPct.toFixed(0)}%` : "") +
    (r.top10TurunPct !== null ? ` · top-10 ${r.top10TurunPct >= 0 ? "turun" : "naik"} ${Math.abs(r.top10TurunPct).toFixed(0)}%` : ""));
  baris.push(`Posisi: ${esc(o.sumber.join(", "))}`, `<code>${o.ca}</code>`);
  return baris.join("\n");
}

// ---------- evaluasi bersama (snapshot & stream) ----------
export interface HasilProses {
  state: StateArus; stateLama: StateArus | null; kejadianBaru: KejadianArus[]; nilai: HasilNilaiArus; kartu: string | null;
}

// token yang sedang dialiri stream on-chain: kejadian dari beda snapshot dimatikan (anti dobel), snapshot tetap disimpan.
const streamAktifSampai = new Map<string, number>();
const STREAM_BERLAKU_MS = 5 * MENIT;

type PasarTk = { tingkat: PasarTingkat; holderKini: number | null; holderLalu: number | null };

/** Konteks pasar satu token dari DB (snapshot kini, top-10 60 mnt, holder_count, beli terakhir, awal pengamatan, profil holder).
 *  Dipakai evaluasi snapshot DAN stream per transaksi (stream memuatnya ≤ 1×/30 dtk, bukan per trade). */
export interface KonteksArus {
  kini: SnapshotArus | null; top10: number | null; pt: PasarTk; beliTerakhir: number | null; sejak: number | null; profil: Map<string, ProfilWallet>;
}
function muatKonteks(db: Database.Database, chain: string, ca: string, nowMs: number, snapshotKini: SnapshotArus | null, pasarTk: PasarTk | null): KonteksArus {
  const kini = snapshotKini ?? (() => { const t = tsSnapshotTerakhir(db, chain, ca, nowMs + 1); return t === null ? null : muatSnapshot(db, chain, ca, t); })();
  let top10: number | null = null;
  if (kini) {
    const tRef = (db.prepare("SELECT MAX(ts) t FROM arus_snapshot WHERE chain = ? AND ca = ? AND ts <= ?").get(chain, ca, nowMs - AMBANG_ARUS.jendelaMs) as { t: number | null }).t
      ?? (db.prepare("SELECT MIN(ts) t FROM arus_snapshot WHERE chain = ? AND ca = ? AND ts > ? AND ts < ?").get(chain, ca, nowMs - AMBANG_ARUS.jendelaMs, kini.ts) as { t: number | null }).t;
    if (tRef !== null && tRef < kini.ts) top10 = top10TurunPct(muatSnapshot(db, chain, ca, tRef), kini);
  }
  const profil = muatProfil(db, chain, (kini?.holders ?? []).filter((h) => !h.lp).map((h) => h.wallet));
  const pt = pasarTk ?? pasarDariSnapshot(db, chain, ca, nowMs);
  const beliTerakhir = (db.prepare("SELECT MAX(ts) t FROM arus_kejadian WHERE chain = ? AND ca = ? AND jenis IN ('MASUK','TAMBAH')").get(chain, ca) as { t: number | null }).t;
  const sejak = (db.prepare("SELECT MIN(ts) t FROM arus_snapshot WHERE chain = ? AND ca = ?").get(chain, ca) as { t: number | null }).t;
  return { kini, top10, pt, beliTerakhir, sejak, profil };
}

/** PasarArus untuk nilaiArus dari konteks (+ beli terakhir yang mungkin lebih baru dari DB — stream). */
export function pasarDariKonteks(k: KonteksArus, nowMs: number, adaPembanding: boolean, beliTerakhirMs: number | null = k.beliTerakhir): PasarArus {
  return { nowMs, adaPembanding, snapshotKini: k.kini, top10TurunPct: k.top10, holderCountKini: k.pt.holderKini, holderCountLalu: k.pt.holderLalu, beliTerakhirMs, pengamatanSejakMs: k.sejak };
}

/** Kartu bersama snapshot & stream: perluKartu (state berubah / kejadian besar) + batas global 10/jam (kv arus_kartu_log). */
export function putuskanKartu(db: Database.Database, o: { chain: string; ca: string; sumber: string[]; stateLama: StateArus | null; nilai: HasilNilaiArus; kejadianBaru: KejadianArus[]; jendela: KejadianArus[]; tingkat: TingkatPantau | null; sym?: string }, nowMs: number): string | null {
  if (!perluKartu(o.stateLama, o.nilai.state, o.kejadianBaru.some(kejadianBesar))) return null;
  const log = kvGetJson<number[]>("arus_kartu_log", []).filter((t) => nowMs - t < JAM);
  if (!bolehKartuJam(log, nowMs)) return null;
  kvSetJson("arus_kartu_log", [...log, nowMs]);
  return susunKartuArus({ sym: o.sym ?? simbol(db, o.chain, o.ca), chain: o.chain, ca: o.ca, stateLama: o.stateLama, nilai: o.nilai, kejadian: o.jendela.length ? o.jendela : o.kejadianBaru, tingkat: o.tingkat, sumber: o.sumber });
}

const sisipState = (db: Database.Database, chain: string, ca: string, ts: number, nilai: HasilNilaiArus, tingkat: TingkatPantau | null, pasarTingkat: PasarTingkat | null, ekstra: Record<string, unknown> = {}) =>
  db.prepare("INSERT OR REPLACE INTO arus_state (chain, ca, ts, state, tingkat, skor_json, alasan) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(chain, ca, ts, nilai.state, tingkat, JSON.stringify({ ...nilai.ringkas, pasar: pasarTingkat, ambang: AMBANG_ARUS.versi, ...ekstra }), nilai.alasan.join(" | "));

function evaluasi(db: Database.Database, pos: { chain: string; ca: string; sumber: string[] }, nowMs: number, kejadianBaru: KejadianArus[], snapshotKini: SnapshotArus | null,
  tingkat: TingkatPantau | null, pasarTk: PasarTk | null, adaPembanding: boolean, tanpaKartu = false): HasilProses {
  const { chain, ca } = pos;
  const jendela = kejadianJendela(db, chain, ca, nowMs);
  const kt = muatKonteks(db, chain, ca, nowMs, snapshotKini, pasarTk);
  const nilai = nilaiArus(jendela, kt.profil, pasarDariKonteks(kt, nowMs, adaPembanding));
  const stateLama = stateTerakhir(db, chain, ca);
  sisipState(db, chain, ca, nowMs, nilai, tingkat, kt.pt.tingkat);
  // token sedang di-stream: kartu hanya dari mesin stream (penilaian per detik) — snapshot tidak ikut mengirim (anti dobel)
  const kartu = tanpaKartu ? null : putuskanKartu(db, { chain, ca, sumber: pos.sumber, stateLama, nilai, kejadianBaru, jendela, tingkat }, nowMs);
  return { state: nilai.state, stateLama, kejadianBaru, nilai, kartu };
}

/**
 * Proses satu snapshot holder mentah untuk satu posisi (SINKRON, tanpa jaringan): simpan snapshot, beda dengan snapshot
 * sebelumnya → kejadian, nilai state, simpan state, susun kartu bila perlu. Dipakai job & CLI.
 */
export function prosesSnapshot(pos: { chain: string; ca: string; sumber: string[] }, mentah: Array<Record<string, unknown>>, nowMs: number, tingkat: TingkatPantau | null = null, db: Database.Database = getDb()): HasilProses {
  const chain = pos.chain, ca = normAlamat(chain, pos.ca);
  const holders = mentah.map((h) => holderDariMentah(chain, h)).filter((h): h is HolderArus => h !== null);
  // wallet ganda (akun token berbeda milik wallet sama) → dijumlah supaya PK unik & tas utuh
  const gabung = new Map<string, HolderArus>();
  for (const h of holders) {
    const a = gabung.get(h.wallet);
    if (a) { a.jumlah += h.jumlah; a.usd = (a.usd ?? 0) + (h.usd ?? 0); } else gabung.set(h.wallet, { ...h });
  }
  const baru: SnapshotArus = { ts: nowMs, holders: [...gabung.values()], limit: JADWAL_ARUS.batasHolder };
  const tLama = tsSnapshotTerakhir(db, chain, ca, nowMs);
  const lama = tLama === null ? null : muatSnapshot(db, chain, ca, tLama);
  const ins = db.prepare("INSERT OR REPLACE INTO arus_snapshot (chain, ca, ts, wallet, jumlah_token, usd, tags) VALUES (?, ?, ?, ?, ?, ?, ?)");
  let kej: KejadianArus[] = [];
  const streamAktif = (streamAktifSampai.get(kunciPos(chain, ca)) ?? 0) > nowMs;
  db.transaction(() => {
    for (const h of baru.holders) ins.run(chain, ca, nowMs, h.wallet, h.jumlah, h.usd, h.tags.join(","));
    if (lama && !streamAktif) {
      const profil = muatProfil(db, chain, [...lama.holders, ...baru.holders].filter((h) => !h.lp).map((h) => h.wallet));
      kej = bandingkanSnapshot(lama, baru, profil);
      simpanKejadian(db, chain, ca, nowMs, kej);
    }
  })();
  const adaPembanding = lama !== null || kejadianJendela(db, chain, ca, nowMs).length > 0;
  return evaluasi(db, { chain, ca, sumber: pos.sumber }, nowMs, kej, baru, tingkat, null, adaPembanding, streamAktif);
}

// ---------- titik sambung STREAM on-chain (agen berikutnya) ----------
export interface TradeStream {
  chain: string; ca: string; ts: number; wallet: string;
  arah: "beli" | "jual";
  jumlahToken: number;
  usd: number | null;
  tags?: string[];
  sumber?: string[];
}

/**
 * Satu trade on-chain → kejadian arus dengan logika state/kartu yang SAMA. % tas dihitung terhadap tas wallet di snapshot
 * holder terakhir (bila wallet tidak ada di snapshot: beli = MASUK, jual = KURANGI tanpa %). Menandai token "stream aktif"
 * 5 mnt → beda snapshot tidak lagi menghasilkan kejadian (anti dobel); snapshot tetap dipakai untuk penyebut & top-10.
 */
export function terimaKejadianStream(t: TradeStream, db: Database.Database = getDb()): HasilProses {
  const chain = t.chain, ca = normAlamat(chain, t.ca), w = normAlamat(chain, t.wallet);
  streamAktifSampai.set(kunciPos(chain, ca), t.ts + STREAM_BERLAKU_MS);
  const tKini = tsSnapshotTerakhir(db, chain, ca, t.ts + 1);
  const kini = tKini === null ? null : muatSnapshot(db, chain, ca, tKini);
  const h = kini?.holders.find((x) => x.wallet === w) ?? null;
  const tas = h?.jumlah ?? null;
  const harga = kini ? hargaSnapshot(kini) : null;
  const usd = t.usd ?? (harga !== null ? t.jumlahToken * harga : null);
  let jenis: JenisKejadian, pct: number | null;
  if (t.arah === "beli") { jenis = tas && tas > 0 ? "TAMBAH" : "MASUK"; pct = tas && tas > 0 ? (100 * t.jumlahToken) / tas : null; }
  else if (tas && tas > 0) { pct = Math.min(100, (100 * t.jumlahToken) / tas); jenis = pct >= 100 - AMBANG_ARUS.keluarSisaPct ? "KELUAR" : "KURANGI"; }
  else { jenis = "KURANGI"; pct = null; }
  const profil = muatProfil(db, chain, [w]).get(w) ?? null;
  const tasUsd = harga !== null ? Math.max(tas ?? 0, t.jumlahToken) * harga : usd;
  const k: KejadianArus = { wallet: w, jenis, pctTas: pct, usd, kelas: kelasWallet([...(t.tags ?? []), ...(h?.tags ?? [])], tasUsd, profil, ambangWhale(kini)), jumlahLama: tas, jumlahBaru: null, profil };
  simpanKejadian(db, chain, ca, t.ts, [k]);
  return evaluasi(db, { chain, ca, sumber: t.sumber ?? ["stream"] }, t.ts, [k], kini, null, null, true);
}

// ---------- API stream per transaksi (tahap 2, src2/cepat/streamPosisi.ts) ----------
/** Tandai token "sedang di-stream" sampai `sampaiMs` (0 = lepas → beda snapshot kembali menghasilkan kejadian: fallback). */
export function tandaiStreamArus(chain: string, ca: string, sampaiMs: number): void {
  const k = kunciPos(chain, normAlamat(chain, ca));
  if (sampaiMs > 0) streamAktifSampai.set(k, sampaiMs); else streamAktifSampai.delete(k);
}
export function streamArusAktif(chain: string, ca: string, nowMs: number): boolean {
  return (streamAktifSampai.get(kunciPos(chain, normAlamat(chain, ca))) ?? 0) > nowMs;
}

/** Konteks awal/segar untuk stream: konteks pasar + jendela kejadian 60 mnt (ber-ts) + state terakhir + simbol. Beberapa query
 *  ringan — dipanggil saat berlangganan & ≤ 1×/30 dtk per token, BUKAN per trade. */
export function konteksStream(db: Database.Database, chain: string, ca: string, nowMs: number): KonteksArus & { jendela: KejadianBerwaktu[]; stateLama: StateArus | null; sym: string } {
  const c = normAlamat(chain, ca);
  return { ...muatKonteks(db, chain, c, nowMs, null, null), jendela: kejadianJendelaTs(db, chain, c, nowMs), stateLama: stateTerakhir(db, chain, c), sym: simbol(db, chain, c) };
}

export interface BarisStream {
  chain: string; ca: string;
  kejadian: Array<{ ts: number; k: KejadianArus; ekstra?: Record<string, unknown> }>;
  state: { ts: number; nilai: HasilNilaiArus; tingkat: TingkatPantau | null; pasar: PasarTingkat | null } | null;
}
/** Tulis batch stream (kejadian + state terakhir per token) dalam SATU transaksi — dipanggil tiap 5 dtk, bukan per trade. */
export function simpanBatchStream(db: Database.Database, baris: BarisStream[]): { kejadian: number; state: number } {
  const ins = db.prepare("INSERT INTO arus_kejadian (chain, ca, ts, wallet, jenis, pct_tas, usd, kelas, profil_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let nk = 0, ns = 0;
  db.transaction(() => {
    for (const b of baris) {
      const ca = normAlamat(b.chain, b.ca);
      for (const { ts, k, ekstra } of b.kejadian) {
        const pj = JSON.stringify({ ...(k.profil ?? {}), sumber: "stream", jumlahLama: k.jumlahLama, jumlahBaru: k.jumlahBaru, ...(ekstra ?? {}) });
        ins.run(b.chain, ca, ts, k.wallet, k.jenis, k.pctTas, k.usd, k.kelas.join(","), pj);
        nk++;
      }
      if (b.state) { sisipState(db, b.chain, ca, b.state.ts, b.state.nilai, b.state.tingkat, b.state.pasar, { sumber: "stream" }); ns++; }
    }
  })();
  return { kejadian: nk, state: ns };
}

// ---------------------------------------------------------------------------------------------------------------------
// JOB
// ---------------------------------------------------------------------------------------------------------------------
export interface DepsArus {
  ambilHolder: (chain: Chain, ca: string) => Promise<Array<Record<string, unknown>>>;
  kirimKartu: (teks: string) => void;
  bolehPanggil: () => boolean;         // host tidak di-ban, rank GMGN tidak ditahan (401), tidak ada order live berjalan, kunci ada
}

let logPanggilan: number[] = [];
let kosongBeruntun = 0;
let tahanSampai = 0;
let pangkasTerakhir = 0;

/** Reset state modul — HANYA untuk uji. */
export function _resetArusUntukUji(): void { logPanggilan = []; kosongBeruntun = 0; tahanSampai = 0; pangkasTerakhir = 0; streamAktifSampai.clear(); }
export function _panggilanJendela(nowMs: number): number { return logPanggilan.filter((t) => nowMs - t < MENIT).length; }

async function depsAsli(): Promise<DepsArus> {
  const [{ fetchTopHoldersMentah, kunciOpenApi, rankDitahan }, { isHostBanned }, { dataGmgnDitahan }, { notifyPipa }] = await Promise.all([
    import("../collectors/gmgnOpen.js"), import("../util/http.js"), import("../util/jalurLive.js"), import("../events.js"),
  ]);
  return {
    ambilHolder: (chain, ca) => fetchTopHoldersMentah(chain, ca, JADWAL_ARUS.batasHolder, 20_000),
    kirimKartu: (teks) => notifyPipa("pascaEntry", teks),
    bolehPanggil: () => !!kunciOpenApi() && !isHostBanned("openapi.gmgn.ai") && !rankDitahan() && !dataGmgnDitahan(),
  };
}

/**
 * Job `arus-dompet` (tiap 15 dtk; gate: ada posisi terbuka). Tingkat per posisi dari token_snapshots → rencana anggaran →
 * posisi jatuh tempo (PANAS dulu) → ≤ sisa anggaran jendela 60 dtk (≤ 10) & ≤ 8 posisi per tick.
 */
export async function arusTick(nowMs = Date.now(), deps?: DepsArus): Promise<{ posisi: number; diproses: number; panggilan: number; kartu: number; tingkat: Record<string, TingkatPantau> }> {
  const hasil = { posisi: 0, diproses: 0, panggilan: 0, kartu: 0, tingkat: {} as Record<string, TingkatPantau> };
  if (!ARUS_AKTIF) return hasil;
  const db = getDb();
  const posisi = daftarPosisiTerbuka(nowMs, db);
  hasil.posisi = posisi.length;
  if (!posisi.length) return hasil;
  if (nowMs < tahanSampai) return hasil;
  const d = deps ?? (await depsAsli());
  if (!d.bolehPanggil()) return hasil;

  if (nowMs - pangkasTerakhir >= JAM) {
    pangkasTerakhir = nowMs;
    db.prepare("DELETE FROM arus_snapshot WHERE ts < ?").run(nowMs - JADWAL_ARUS.simpanSnapshotMs);
  }

  const pasarPer = new Map<string, ReturnType<typeof pasarDariSnapshot>>();
  const kandidat = posisi.map((p) => {
    const key = kunciPos(p.chain, p.ca);
    const pt = pasarDariSnapshot(db, p.chain, p.ca, nowMs);
    pasarPer.set(key, pt);
    const t = tingkatPantau(pt.tingkat);
    return { key, pos: p, tingkat: t.tingkat, skor: t.skor, terakhirMs: tsSnapshotTerakhir(db, p.chain, p.ca, nowMs + 1) };
  });
  const rencana = rencanaTingkat(kandidat);
  for (const k of kandidat) hasil.tingkat[k.key] = rencana.get(k.key) ?? k.tingkat;

  logPanggilan = logPanggilan.filter((t) => nowMs - t < MENIT);
  const sisa = JADWAL_ARUS.anggaranPerMenit - logPanggilan.length;
  const dipilih = pilihJadwal(kandidat.map((k) => ({ key: k.key, tingkat: hasil.tingkat[k.key]!, terakhirMs: k.terakhirMs })), nowMs, sisa);
  const perKey = new Map(kandidat.map((k) => [k.key, k]));
  for (const key of dipilih) {
    if (logPanggilan.filter((t) => nowMs - t < MENIT).length >= JADWAL_ARUS.anggaranPerMenit) break;
    const k = perKey.get(key)!;
    logPanggilan.push(nowMs);
    hasil.panggilan++;
    let mentah: Array<Record<string, unknown>> = [];
    try { mentah = await d.ambilHolder(k.pos.chain, k.pos.ca); } catch (err) { logger.debug({ err: String(err), ca: k.pos.ca }, "arus: ambil holder gagal"); }
    if (!mentah.length) {
      kosongBeruntun++;
      if (kosongBeruntun >= JADWAL_ARUS.tahanKosongBeruntun) {
        tahanSampai = nowMs + JADWAL_ARUS.tahanMs;
        kosongBeruntun = 0;
        logger.warn(`arus-dompet: holder GMGN kosong ${JADWAL_ARUS.tahanKosongBeruntun}× beruntun — ditahan ${JADWAL_ARUS.tahanMs / MENIT} mnt`);
        break;
      }
      continue;
    }
    kosongBeruntun = 0;
    try {
      const r = prosesSnapshot(k.pos, mentah, nowMs, hasil.tingkat[key]!, db);
      hasil.diproses++;
      if (r.kartu && !k.pos.sumber.every((s) => s === "penjaga")) { d.kirimKartu(r.kartu); hasil.kartu++; }
    } catch (err) {
      logger.warn({ err: String(err), ca: k.pos.ca }, "arus: proses snapshot gagal");
    }
  }
  if (hasil.kartu) logger.info({ diproses: hasil.diproses, kartu: hasil.kartu }, "arus-dompet");
  return hasil;
}

/** Riwayat state & kejadian satu token (CLI). */
export function riwayatArus(ca: string, chain = "solana", batas = 30, db: Database.Database = getDb()): { state: Array<Record<string, unknown>>; kejadian: Array<Record<string, unknown>> } {
  const c = normAlamat(chain, ca);
  return {
    state: db.prepare("SELECT ts, state, tingkat, alasan, skor_json FROM arus_state WHERE chain = ? AND ca = ? ORDER BY ts DESC LIMIT ?").all(chain, c, batas) as Array<Record<string, unknown>>,
    kejadian: db.prepare("SELECT ts, wallet, jenis, pct_tas, usd, kelas FROM arus_kejadian WHERE chain = ? AND ca = ? ORDER BY ts DESC LIMIT ?").all(chain, c, batas * 3) as Array<Record<string, unknown>>,
  };
}
export { tsSnapshotTerakhir as _tsSnapshotTerakhir };
