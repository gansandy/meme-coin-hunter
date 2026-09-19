// PIPA ARUS-2 — ARUS ROBINHOOD dari kolektor on-chain SENDIRI `rh_swap` (20 Sep 2026). HANYA MEMBACA: kolektor `collectors/rhSwap.ts`
// dan KAWANAN7 (beku) tidak disentuh. rh_swap = seluruh event Swap V4 chain Robinhood (wallet, arah, jumlah, waktu, pool, token),
// gratis, tanpa batas 300 trade → sumber UTAMA arus cek mikro Robinhood. GeckoTerminal TIDAK punya jaringan robinhood (JARINGAN_GECKO).
//
// DUA PENYEBAB "tidak terukur" yang ditemukan di kode (bukan di rumus):
//   1. `rh_swap.usd` HANYA terisi bila quote = USDG (stabil). Hampir semua token meme Robinhood ber-quote WETH → usd NULL →
//      `kelompokkanKeBin` memberi beliUsd/jualUsd = null untuk bin yang ADA trade-nya → #1 absorpsi, #3 efisiensiTurun, #8
//      volumeTanpaHarga (= komponen WAJIB volumeTvlEfficiency) dan sisi arus #4 reakumulasi SEMUA ❔ walau datanya lengkap.
//      PERBAIKAN: USD = jumlah_quote (WETH, 18 desimal, EKSAK on-chain) × ETH/USD as-of. ETH/USD = priceUsd ÷ priceNative pair
//      ber-quote WETH dari potret DexScreener yang SUDAH diambil untuk #7 (tanpa panggilan tambahan), potret TERAKHIR ≤ asOf.
//      Satu kurs untuk seluruh jendela ≤ 2 jam (ETH bergerak ≪ ambang cek) — dicatat di catatan sebagai konversi, bukan harga pasar token.
//   2. CAKUPAN: `arusBin.cakupanKolektor` menganggap bin terliput bila ADA tick sukses menurut JAM DINDING, dan bin ber-trade selalu
//      "terliput". Kursor kolektor pernah TERTINGGAL (jam dinding maju, blok tidak) dan MELOMPAT (blok dilewati) → di sini cakupan
//      dihitung dari RENTANG BLOK tick sukses (`rh_swap_tick.blok_awal..blok_akhir`, `gagal` kosong): bin terukur HANYA bila seluruh
//      rentang bloknya tertutup gabungan tick sukses; bin separuh-terliput dibuang (UNKNOWN), celah = celah.
import type Database from "better-sqlite3";
import { batasBinUtc, kelompokkanKeBin, type BatasBin, type BinArus, type SwapBaris } from "../keputusan/arusBin.js";
import type { PoolToken, PotretPool } from "./mikro/tipe.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

/** WETH Robinhood (= `QUOTE` di collectors/rhSwap.ts, jenis native 18 desimal). Disalin, bukan diimpor: kolektor tidak disentuh. */
export const WETH_RH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
export const MS_PER_BLOK_RH = 100;
const TOLERANSI_BLOK = 100;               // 10 dtk: jangkar waktu kolektor disegarkan per jam, `pada` = jangkar + 0,1 dtk/blok

/** ETH/USD dari satu potret pool: pair ber-quote WETH/ETH dengan priceUsd & priceNative → rasio (pool terlikuid). null = tidak terbaca. */
export function ethUsdDariPool(pool: ReadonlyArray<PoolToken> | null | undefined): number | null {
  const v = (pool ?? []).filter((p) => /^W?ETH$/i.test(p.quote ?? "") && typeof p.hargaUsd === "number" && typeof p.hargaNatif === "number" && p.hargaUsd! > 0 && p.hargaNatif! > 0)
    .sort((a, b) => (b.liqUsd ?? 0) - (a.liqUsd ?? 0));
  const r = v.length ? v[0]!.hargaUsd! / v[0]!.hargaNatif! : null;
  return r !== null && r > 100 && r < 100_000 ? r : null;       // di luar rentang waras = pair salah baca, bukan kurs
}
/** Kurs as-of: potret kini, kalau tidak ada → potret `pipa_pool` TERAKHIR ≤ asOf (≤ 6 jam). Tidak pernah potret sesudah asOf. */
export function ethUsdAsOf(db: Database.Database, chain: string, caKunci: string, kini: PotretPool | null, asOf: number): { kurs: number; pada: number } | null {
  const k = kini && kini.ts <= asOf ? ethUsdDariPool(kini.pool) : null;
  if (k !== null) return { kurs: k, pada: kini!.ts };
  if (!adaTabel(db, "pipa_pool")) return null;
  const rows = aman(() => db.prepare("SELECT pada, pool_json FROM pipa_pool WHERE chain = ? AND ca_kunci = ? AND pada <= ? AND pada >= ? ORDER BY pada DESC LIMIT 6").all(chain, caKunci, asOf, asOf - 6 * 3600e3) as Array<{ pada: number; pool_json: string }>, []);
  for (const r of rows) { const x = aman(() => ethUsdDariPool(JSON.parse(r.pool_json) as PoolToken[]), null); if (x !== null) return { kurs: x, pada: r.pada }; }
  return null;
}

export interface RentangBlok { awal: number; akhir: number }
/** Gabungan rentang blok tick SUKSES (urut, digabung bila bersambung/bertumpuk). MURNI. */
export function gabungRentangBlok(tick: ReadonlyArray<{ awal: number; akhir: number }>): RentangBlok[] {
  const s = tick.filter((t) => t.akhir >= t.awal).map((t) => ({ awal: t.awal, akhir: t.akhir })).sort((a, b) => a.awal - b.awal);
  const out: RentangBlok[] = [];
  for (const t of s) { const u = out[out.length - 1]; if (u && t.awal <= u.akhir + 1) u.akhir = Math.max(u.akhir, t.akhir); else out.push(t); }
  return out;
}
/** Seluruh [bAwal, bAkhir] (dengan toleransi tepi) berada di dalam SATU rentang gabungan? MURNI. */
export const blokTerliput = (gab: ReadonlyArray<RentangBlok>, bAwal: number, bAkhir: number, tol = TOLERANSI_BLOK): boolean =>
  gab.some((g) => g.awal <= bAwal + tol && g.akhir >= bAkhir - tol);

export interface CakupanRh { diliput: (mulai: number, akhir: number) => boolean; jangkar: { blok: number; pada: number } | null; nTick: number; nLompat: number; rentang: RentangBlok[] }
/** Cakupan kolektor per BLOK untuk jendela [dari, sampai]. Tanpa jangkar/tick → semua bin TIDAK terliput (UNKNOWN), bukan nol. */
export function cakupanRhBlok(db: Database.Database, dari: number, sampai: number): CakupanRh {
  const kosong: CakupanRh = { diliput: () => false, jangkar: null, nTick: 0, nLompat: 0, rentang: [] };
  if (!adaTabel(db, "rh_swap_tick") || !adaTabel(db, "rh_swap")) return kosong;
  // jangkar waktu↔blok dari baris rh_swap sendiri (indeks idx_rh_swap_pada): `pada` kolektor = jangkar + 0,1 dtk/blok
  const j = aman(() => db.prepare("SELECT blok, pada FROM rh_swap WHERE pada <= ? ORDER BY pada DESC LIMIT 1").get(sampai) as { blok: number; pada: number } | undefined, undefined);
  if (!j || sampai - j.pada > 3600e3) return kosong;
  // tick yang memuat blok jendela terjadi pada JAM DINDING ≥ waktu bloknya (kolektor bisa tertinggal ≤ 1 jam sebelum melompat)
  const tick = aman(() => db.prepare("SELECT blok_awal awal, blok_akhir akhir, gagal FROM rh_swap_tick WHERE pada >= ? AND pada <= ? ORDER BY pada LIMIT 20000").all(dari, sampai + 3600e3) as Array<{ awal: number; akhir: number; gagal: string | null }>, []);
  const sukses = tick.filter((t) => !t.gagal);
  const gab = gabungRentangBlok(sukses);
  const keBlok = (ts: number): number => Math.round(j.blok + (ts - j.pada) / MS_PER_BLOK_RH);
  return { diliput: (mulai, akhir) => blokTerliput(gab, keBlok(mulai), keBlok(akhir)), jangkar: j, nTick: sukses.length, nLompat: tick.filter((t) => /lompat/i.test(t.gagal ?? "")).length, rentang: gab };
}

interface BarisRh { ts: number; arah: number | null; usd: number | null; wallet: string | null; tx: string | null; log_index: number | null; quote: string | null; jq: string | null }
/** Baris rh_swap → SwapBaris ber-USD: usd kolektor (USDG) dipakai apa adanya; quote WETH → jumlah WETH × kurs. Selain itu null. MURNI. */
export function barisRhBerUsd(rows: ReadonlyArray<BarisRh>, ethUsd: number | null): { baris: SwapBaris[]; nKonversi: number; nTanpaUsd: number } {
  let nKonversi = 0, nTanpaUsd = 0;
  const baris = rows.map((r) => {
    let usd = r.usd;
    if (usd === null && ethUsd !== null && (r.quote ?? "").toLowerCase() === WETH_RH) { const q = Number(r.jq); if (Number.isFinite(q) && q > 0) { usd = (q / 1e18) * ethUsd; nKonversi++; } }
    if (usd === null) nTanpaUsd++;
    return { ts: r.ts, arah: r.arah === 1 ? 1 : r.arah === 0 ? 0 : null, usd, wallet: r.wallet, tx: r.tx, logIndex: r.log_index } as SwapBaris;
  });
  return { baris, nKonversi, nTanpaUsd };
}

export interface HasilArusRh { bin5: BinArus[]; bin15: BinArus[]; baris: SwapBaris[]; sumber: string; catatan: string[]; bin5Terliput: number; bin15Terliput: number }
/** Bin 5 m × 12 & 15 m × 8 dari rh_swap dengan USD terkonversi & cakupan per blok. null = tabel tidak ada. Hanya DB (indeks token+pada). */
export function arusRhOnchain(db: Database.Database, ca: string, asOf: number, ethUsd: { kurs: number; pada: number } | null): HasilArusRh | null {
  if (!adaTabel(db, "rh_swap")) return null;
  const b5 = batasBinUtc(asOf, 300_000, 12).tertutup; const b15 = batasBinUtc(asOf, 900_000, 8).tertutup;
  const dari = b15[0]!.mulai;
  const rows = aman(() => db.prepare("SELECT pada ts, arah, usd, wallet, tx, log_index, quote, jumlah_quote jq FROM rh_swap WHERE token = lower(?) AND pada >= ? AND pada < ? ORDER BY pada LIMIT 50000").all(ca, dari, asOf) as BarisRh[], []);
  const { baris, nKonversi, nTanpaUsd } = barisRhBerUsd(rows, ethUsd?.kurs ?? null);
  const c = cakupanRhBlok(db, dari, asOf);
  const bin = (batas: BatasBin[]): BinArus[] => kelompokkanKeBin(baris.filter((r) => batas.some((b) => r.ts >= b.mulai && r.ts < b.akhir && c.diliput(b.mulai, b.akhir))), batas, c.diliput);
  const n5 = b5.filter((b) => c.diliput(b.mulai, b.akhir)).length; const n15 = b15.filter((b) => c.diliput(b.mulai, b.akhir)).length;
  const catatan = [
    `arus rh_swap (on-chain, sumber UTAMA Robinhood): ${rows.length} swap · cakupan per BLOK bin 15 m ${n15}/${b15.length} · bin 5 m ${n5}/${b5.length} (${c.nTick} tick sukses${c.nLompat ? `, ${c.nLompat}× kursor MELOMPAT — blok terlewat = celah` : ""}${c.jangkar ? "" : "; jangkar blok tidak ada → semua bin UNKNOWN"})`,
    ethUsd ? `USD swap WETH = jumlah WETH × ETH/USD ${ethUsd.kurs.toFixed(0)} (DexScreener priceUsd÷priceNative, potret ${Math.round((asOf - ethUsd.pada) / 60_000)} mnt lalu): ${nKonversi} swap dikonversi${nTanpaUsd ? `, ${nTanpaUsd} tetap tanpa USD` : ""}`
      : `ETH/USD as-of tidak terbaca (potret pool tanpa pair WETH ber-priceNative) → ${nTanpaUsd} swap tanpa USD, bin-nya TETAP tak terukur`,
  ];
  return { bin5: bin(b5), bin15: bin(b15), baris, sumber: `rh_swap (on-chain penuh; USD WETH dikonversi; cakupan per blok ${n15}/${b15.length})`, catatan, bin5Terliput: n5, bin15Terliput: n15 };
}
