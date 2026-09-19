// PIPA FASE 2 — PENGUMPUL DATA cek mikro, BERBATAS ANGGARAN (PIPA-RD-1). SATU-SATUNYA berkas `mikro/` yang ber-I/O.
//   • ≤ `maksPanggilan` (≤ 15) panggilan jaringan per token per evaluasi — dihitung `Anggaran`; habis = komponen null + alasan.
//   • AbortSignal dihormati di antara tiap langkah; cache TTL kecil; tidak ada `lower(kolom)` tak berindeks yang BARU
//     (pembaca lama `arusBin.bacaSwap` dipanggil apa adanya — kuerinya sudah berindeks: rh_swap.token, wb_tape lower(token_address)).
//   • Sumber arus per chain: robinhood `rh_swap` · arc `arc_swap` (TANPA wallet) · bsc `bsc_tape` (tape wallet terpantau,
//     PARSIAL) · solana `wb_tape` (tape pihak ketiga, PARSIAL). Cadangan agregat tanpa wallet: `mikro_token`.
//     URUTAN (PIPA-RS-1, 19 Sep): on-chain penuh (rh_swap/arc_swap) → GeckoTerminal trades seluruh pool (`arusPenuh.ts`,
//     ber-rem, terakumulasi di `pipa_trade`) → tape parsial (`arusParsial = true`: TIDAK memenuhi syarat komponen wajib).
//     Arus per-wallet tidak ada → bin tanpa alamat → cek yang butuh wallet = null + alasan (UNKNOWN ≠ lolos).
//   • #7: SEMUA pair token dari DexScreener (`semuaPairToken`, pemanggil BARU — `fetchPairsForTokens` lama tidak diubah),
//     potret disimpan ke `pipa_pool` supaya evaluasi berikutnya punya pembanding.
//   • PIPA-RD-2 — CADANGAN BERJENJANG harga & likuiditas (kasus $Wire: "harga as-of tidak terbaca" / "likuiditas tidak terukur"
//     pada token Robinhood yang jelas punya harga & pool). PENYEBAB: (1) `token_snapshots` RH jarang → harga hanya dari
//     penutupan lilin 15 m; satu lilin KOSONG (tanpa trade) atau kline telat membuat titik terakhir > 20 mnt (`nilaiAsOf` basi)
//     → null; (2) likuiditas hanya dari `pipa_pool`, yang BARU mulai diisi saat token masuk T4 → likuiditas "2 jam lalu" (cek
//     #4/#8) PASTI kosong pada jam-jam pertama. JENJANG harga: snapshot rapat → penutupan lilin + ISI-MAJU lilin kosong (≤ 4 bar)
//     → rh_swap per menit (quote ÷ token, dijangkarkan ke skala yang ada). JENJANG likuiditas: token_snapshots → reserve
//     DexScreener (`pipa_pool`) → rh_swap `liq` (L × √harga dijangkarkan ke reserve USD terukur; PERKIRAAN, hanya mengisi celah).
import type Database from "better-sqlite3";
import { arusToken, batasBinUtc, kelompokkanKeBin, type BinArus, type SwapBaris } from "../../keputusan/arusBin.js";
import type { LilinMc } from "../../belajar/penulisRencana.js";
import { kunciCa } from "../identitas.js";
import { arusPenuh, poolUtama, type AmbilTrade, type CakupanArus, type StatusEfektif } from "../arusPenuh.js";
import type { AgregatVolume } from "./volumeTanpaHarga.js";
import { kunciW, PANJANG_LILIN_MS, type PembeliMikro, type PoolToken, type PotretPool, type TierWallet, type TitikSeri } from "./tipe.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

export class Anggaran {
  terpakai = 0;
  constructor(readonly maks: number) {}
  /** true = boleh memanggil (dan sudah dicatat). */
  pakai(n = 1): boolean { if (this.terpakai + n > this.maks) return false; this.terpakai += n; return true; }
}

export interface AlatKumpul {
  /** lilin 15 m MARKET CAP (GMGN kline; ≤ 3 panggilan: kline + info token + DexScreener cadangan pasokan). */
  lilin(chain: string, ca: string, pasokan: number | null, liq: number | null): Promise<{ lilin: LilinMc[]; pasokan: number | null; liq: number | null; alasan: string | null }>;
  /** SEMUA pool token (1 panggilan). null = gagal/tidak didukung. */
  semuaPair(chain: string, ca: string): Promise<PoolToken[] | null>;
  /** Trade SELURUH pool (GeckoTerminal). Tidak diisi = sumber Gecko dilewati (uji lama tanpa jaringan). */
  tradePool?: AmbilTrade;
  /** Pool token di chain MANA PUN (untuk likuiditas saat token_snapshots jarang). Tidak diisi = dilewati. */
  likuiditasPool?(chain: string, ca: string): Promise<PoolToken[] | null>;
}

export interface DataMikro {
  asOf: number; chain: string; ca: string;
  lilin: LilinMc[]; seri: TitikSeri[];
  bin5: BinArus[]; bin15: BinArus[];
  sumberArus: string | null; arusBerwallet: boolean;
  /** true = arus hanya tape wallet terpantau → TIDAK memenuhi syarat komponen wajib (PIPA-RS-1). */
  arusParsial?: boolean; cakupanArus?: CakupanArus | null; barisArus?: SwapBaris[]; pool?: string | null;
  /** ARUS-2: cakupan bin 5 m (untuk #1) + jendela efektif token ramai (arusPenuh.jendelaEfektif). Hanya ada bila sumber arus = Gecko. */
  cakupanArus5?: CakupanArus | null; efektif?: StatusEfektif | null;
  /** ARUS-2: agregat volume 1 jam DexScreener (token_snapshots.vol1h_usd) — TANPA wallet, TANPA pemisahan beli/jual USD. Hanya untuk #8. */
  agregat?: AgregatVolume | null;
  pembeli: PembeliMikro[] | null; pemegangLama: string[] | null; tier: Map<string, TierWallet> | null;
  potretLalu: PotretPool | null; potretKini: PotretPool | null;
  nPanggilan: number; catatan: string[];
}

// ─────────── cache kecil (TTL) ───────────
const cache = new Map<string, { pada: number; nilai: unknown }>();
function cacheAmbil<T>(kunci: string, ttlMs: number, now: number): T | undefined { const c = cache.get(kunci); return c && now - c.pada < ttlMs ? (c.nilai as T) : undefined; }
function cacheSimpan(kunci: string, nilai: unknown, now: number): void { if (cache.size > 64) { const tua = [...cache.entries()].sort((a, b) => a[1].pada - b[1].pada)[0]; if (tua) cache.delete(tua[0]); } cache.set(kunci, { pada: now, nilai }); }
export const _kosongkanCacheKumpul = (): void => cache.clear();

// ─────────── #7: semua pair DexScreener (pemanggil BARU) ───────────
interface DsPairPenuh { priceUsd?: string | number; priceNative?: string | number; chainId?: string; pairAddress?: string; dexId?: string; baseToken?: { address?: string }; quoteToken?: { symbol?: string }; liquidity?: { usd?: number }; volume?: { h1?: number }; txns?: { h1?: { sells?: number } }; pairCreatedAt?: number }
export function pairKePool(data: ReadonlyArray<DsPairPenuh>): PoolToken[] {
  return data.filter((p) => p.pairAddress && p.baseToken?.address).map((p) => ({
    pair: p.pairAddress!, dex: p.dexId ?? null, baseToken: p.baseToken!.address!, quote: p.quoteToken?.symbol ?? null,
    liqUsd: typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null, vol1jUsd: typeof p.volume?.h1 === "number" ? p.volume.h1 : null,
    jual1j: typeof p.txns?.h1?.sells === "number" ? p.txns.h1.sells : null, dibuatPada: typeof p.pairCreatedAt === "number" ? p.pairCreatedAt : null,
    hargaUsd: Number(p.priceUsd) > 0 ? Number(p.priceUsd) : null, hargaNatif: Number(p.priceNative) > 0 ? Number(p.priceNative) : null,
  }));
}
export const CHAIN_MIGRASI = new Set(["robinhood", "bsc", "base"]);
export async function semuaPairToken(chain: string, ca: string, semuaChain = false): Promise<PoolToken[] | null> {
  if (!semuaChain && !CHAIN_MIGRASI.has(chain)) return null;
  if (chain === "arc") return null;   // belum diindeks DexScreener
  const { getJson } = await import("../../util/http.js");
  const data = await getJson<DsPairPenuh[]>(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`, { cacheTtlMs: 60_000, timeoutMs: 8000, retries: 1 }).catch(() => null);
  return Array.isArray(data) ? pairKePool(data) : null;
}
export async function alatKumpulBaku(): Promise<AlatKumpul> {
  const pr = await import("../../belajar/penulisRencana.js");
  const { getConfig } = await import("../../config.js");
  return { lilin: (chain, ca, pasokan, liq) => pr.ambilLilinMc(chain, ca, getConfig().penulisRencana.lilinJumlah, pasokan, liq), semuaPair: (chain, ca) => semuaPairToken(chain, ca),
    tradePool: (await import("../arusPenuh.js")).ambilTradeGecko, likuiditasPool: (chain, ca) => semuaPairToken(chain, ca, true) };
}

// ─────────── PIPA-RD-2: seri harga & likuiditas dari rh_swap (murni) ───────────
export interface BarisSwapHarga { ts: number; pool: string; quote: string | null; jt: string | null; jq: string | null; liq: string | null }
export interface TitikSwap { ts: number; harga: number; L: number | null }
/** rh_swap → satu titik per menit dari pasangan (pool, quote) TERBANYAK: harga relatif = jumlah_quote ÷ jumlah_token (median), L terakhir. */
export function titikSwapPerMenit(rows: ReadonlyArray<BarisSwapHarga>): TitikSwap[] {
  const hitung = new Map<string, number>();
  for (const r of rows) { const k = `${r.pool}|${r.quote ?? ""}`; hitung.set(k, (hitung.get(k) ?? 0) + 1); }
  const utama = [...hitung.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!utama) return [];
  const perMenit = new Map<number, { h: number[]; L: number | null }>();
  for (const r of rows) {
    if (`${r.pool}|${r.quote ?? ""}` !== utama) continue;
    const jt = Number(r.jt), jq = Number(r.jq);
    if (!(jt > 0) || !(jq > 0)) continue;
    const m = Math.floor(r.ts / 60_000) * 60_000 + 60_000;            // titik = AKHIR menit (tidak pernah mendahului swap-nya)
    const x = perMenit.get(m) ?? { h: [], L: null }; x.h.push(jq / jt);
    const L = Number(r.liq); if (L > 0) x.L = L;
    perMenit.set(m, x);
  }
  return [...perMenit.entries()].sort((a, b) => a[0] - b[0]).map(([ts, x]) => { const v = [...x.h].sort((a, b) => a - b); return { ts, harga: v[Math.floor(v.length / 2)]!, L: x.L }; });
}
/**
 * Sisipkan titik swap ke `seri` pada SKALA yang sudah ada: harga dijangkarkan ke titik harga terakhir seri (lilin/snapshot);
 * likuiditas USD ≈ g × L × √harga dengan g dari titik likuiditas TERUKUR terdekat — hanya mengisi waktu yang tidak punya
 * likuiditas terukur dalam 20 menit sebelumnya. Tanpa jangkar likuiditas → liq tetap null (tidak dikarang).
 */
export function sisipSeriSwap(seri: ReadonlyArray<TitikSeri>, titik: ReadonlyArray<TitikSwap>, asOf: number): { seri: TitikSeri[]; nHarga: number; nLiq: number } {
  const t = titik.filter((x) => x.ts <= asOf);
  if (!t.length) return { seri: [...seri], nHarga: 0, nLiq: 0 };
  const swapPada = (ts: number): TitikSwap | null => { let k: TitikSwap | null = null; for (const x of t) { if (x.ts <= ts) k = x; else break; } return k ?? t[0]!; };
  const berHarga = seri.filter((x) => x.harga !== null && x.harga > 0 && x.ts <= asOf).sort((a, b) => a.ts - b.ts);
  const jh = berHarga[berHarga.length - 1] ?? null;
  const f = jh ? jh.harga! / swapPada(jh.ts)!.harga : 1;
  const berLiq = seri.filter((x) => x.liq !== null && x.liq > 0 && x.ts <= asOf).sort((a, b) => a.ts - b.ts);
  const jl = berLiq[berLiq.length - 1] ?? null; const sj = jl ? swapPada(jl.ts) : null;
  const g = jl && sj && sj.L ? jl.liq! / (sj.L * Math.sqrt(sj.harga)) : null;
  const keluar = [...seri]; let nLiq = 0;
  for (const x of t) {
    const adaTerukur = berLiq.some((r) => r.ts <= x.ts && x.ts - r.ts <= 20 * 60_000);
    const liq = g !== null && x.L && !adaTerukur ? g * x.L * Math.sqrt(x.harga) : null;
    if (liq !== null) nLiq++;
    keluar.push({ ts: x.ts, harga: x.harga * f, mc: null, liq, holders: null });
  }
  keluar.sort((a, b) => a.ts - b.ts);
  return { seri: keluar, nHarga: t.length, nLiq };
}
export const ISI_MAJU_MAKS_BAR = 4;
/** Penutupan lilin → titik harga; lilin KOSONG (tanpa trade = harga tetap) diisi-maju ≤ 4 bar, juga dari lilin terakhir ke asOf. */
export function titikDariLilin(lilin: ReadonlyArray<LilinMc>, asOf: number): { titik: TitikSeri[]; nIsiMaju: number } {
  const l = lilin.filter((c) => c.ts + PANJANG_LILIN_MS <= asOf && c.close > 0).sort((a, b) => a.ts - b.ts);
  const titik: TitikSeri[] = []; let nIsiMaju = 0;
  for (let i = 0; i < l.length; i++) {
    const c = l[i]!; const tutup = c.ts + PANJANG_LILIN_MS;
    titik.push({ ts: tutup, harga: c.close, mc: c.close, liq: null, holders: null });
    const sampai = i + 1 < l.length ? l[i + 1]!.ts : asOf;            // lilin berikutnya BUKA di sini; penutupannya menyusul sendiri
    for (let k = 1; k <= ISI_MAJU_MAKS_BAR && tutup + k * PANJANG_LILIN_MS <= sampai; k++) { titik.push({ ts: tutup + k * PANJANG_LILIN_MS, harga: c.close, mc: c.close, liq: null, holders: null }); nIsiMaju++; }
  }
  return { titik, nIsiMaju };
}

// ─────────── arus ───────────
function binDariBaris(rows: SwapBaris[], asOf: number, panjangMs: number, n: number): BinArus[] {
  const { tertutup } = batasBinUtc(asOf, panjangMs, n);
  return kelompokkanKeBin(rows, tertutup, () => false);     // kolektor tanpa tabel kesehatan → bin kosong = UNKNOWN, bukan nol
}
function arusBsc(db: Database.Database, ca: string, asOf: number): SwapBaris[] | null {
  if (!adaTabel(db, "bsc_tape")) return null;
  // `token` disimpan huruf kecil oleh trenchesTape.ts → bandingkan langsung (indeks idx_bsc_tape_token_ts, migrasi 102).
  const rows = aman(() => db.prepare("SELECT ts_ms ts, side, usd, wallet, tx FROM bsc_tape WHERE token = ? AND ts_ms >= ? AND ts_ms < ? ORDER BY ts_ms").all(ca.toLowerCase(), asOf - 3 * 3600e3, asOf) as Array<{ ts: number; side: string | null; usd: number | null; wallet: string | null; tx: string | null }>, null);
  if (!rows || !rows.length) return null;
  return rows.map((r) => ({ ts: r.ts, arah: r.side?.toUpperCase() === "BUY" ? 1 : r.side?.toUpperCase() === "SELL" ? 0 : null, usd: r.usd, wallet: r.wallet, tx: r.tx, logIndex: null }));
}
/** Agregat per menit `mikro_token` → bin TANPA alamat wallet (cadangan; hanya ada untuk token yang dipantau modul mikro). */
function binDariMikroToken(db: Database.Database, tokenId: number, asOf: number, panjangMs: number, n: number): BinArus[] | null {
  if (!adaTabel(db, "mikro_token")) return null;
  const { tertutup } = batasBinUtc(asOf, panjangMs, n);
  if (!tertutup.length) return null;
  const rows = aman(() => db.prepare("SELECT ts, beli_usd b, jual_usd j, n_beli nb, n_jual nj FROM mikro_token WHERE token_id = ? AND ts >= ? AND ts < ? ORDER BY ts").all(tokenId, tertutup[0]!.mulai, asOf) as Array<{ ts: number; b: number | null; j: number | null; nb: number | null; nj: number | null }>, []);
  if (!rows.length) return null;
  return tertutup.map((t) => {
    const di = rows.filter((r) => r.ts >= t.mulai && r.ts < t.akhir);
    const ada = di.length > 0;
    return { mulai: t.mulai, akhir: t.akhir, tertutup: true, beliUsd: ada ? di.reduce((a, r) => a + (r.b ?? 0), 0) : null, jualUsd: ada ? di.reduce((a, r) => a + (r.j ?? 0), 0) : null,
      nBeli: di.reduce((a, r) => a + (r.nb ?? 0), 0), nJual: di.reduce((a, r) => a + (r.nj ?? 0), 0), pembeli: [], penjual: [], nTanpaUsd: 0, nTanpaWallet: di.length, nTanpaArah: 0, cakupanUsdPct: ada ? 100 : null } as BinArus;
  });
}

// ─────────── pengumpul utama ───────────
export interface OpsiKumpul { pool?: string | null; maksPanggilan: number; signal?: AbortSignal; pasokan?: number | null; liq?: number | null }

export async function kumpulMikro(db: Database.Database, t: { chain: string; ca: string; tokenId: number | null }, asOf: number, alat: AlatKumpul, o: OpsiKumpul): Promise<DataMikro> {
  const ang = new Anggaran(Math.min(15, o.maksPanggilan));
  const catatan: string[] = [];
  const berhenti = (): boolean => !!o.signal?.aborted;
  const kunci = `${t.chain}|${kunciCa(t.chain, t.ca)}`;

  // 1) lilin 15 m (jaringan, ≤ 3 panggilan; cache 4 menit — lilin 15 m tidak berubah lebih cepat dari itu)
  let lilin: LilinMc[] = []; let pasokan = o.pasokan ?? null;
  const cl = cacheAmbil<{ lilin: LilinMc[]; pasokan: number | null }>(`lilin|${kunci}`, 4 * 60_000, asOf);
  if (cl) { lilin = cl.lilin; pasokan = cl.pasokan; }
  else if (berhenti()) catatan.push("dibatalkan sebelum lilin");
  else if (!ang.pakai(3)) catatan.push("anggaran panggilan habis sebelum lilin");
  else {
    const d = await alat.lilin(t.chain, t.ca, pasokan, o.liq ?? null).catch((e: unknown) => ({ lilin: [] as LilinMc[], pasokan: null, liq: null, alasan: String(e).slice(0, 120) }));
    if (d.alasan) catatan.push(`lilin: ${d.alasan}`); else { lilin = d.lilin; pasokan = d.pasokan; cacheSimpan(`lilin|${kunci}`, { lilin, pasokan }, asOf); }
  }
  lilin = lilin.filter((c) => c.ts <= asOf);

  // 2) seri token_snapshots (DB, indeks token_id+ts)
  let seri: TitikSeri[] = [];
  if (t.tokenId !== null) {
    seri = aman(() => (db.prepare("SELECT ts, price_usd harga, mcap_usd mc, liquidity_usd liq, holder_count holders FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? ORDER BY ts").all(t.tokenId, asOf - 8 * 3600e3, asOf) as TitikSeri[]), []);
  }
  const rapat = seri.filter((s) => s.ts >= asOf - 3600e3 && s.harga !== null && s.harga > 0).length >= 6;
  if (!rapat && lilin.length) {
    // Snapshot harga jarang → SATU sumber harga yang konsisten: penutupan lilin (harga relatif = MC; hanya rasio yang dipakai cek).
    seri = seri.map((s) => ({ ...s, harga: null }));
    const tl = titikDariLilin(lilin, asOf);
    seri.push(...tl.titik);
    seri.sort((a, b) => a.ts - b.ts);
    catatan.push(`harga: penutupan lilin 15 m (snapshot per menit tidak rapat)${tl.nIsiMaju ? `; ${tl.nIsiMaju} bar kosong diisi-maju (tanpa trade = harga tetap)` : ""}`);
  }
  if (!seri.length) catatan.push("token_snapshots kosong — likuiditas/holder as-of tidak terukur");

  // 3) arus → bin 5 m × 12 & 15 m × 8
  let bin5: BinArus[] = []; let bin15: BinArus[] = []; let sumberArus: string | null = null; let baris: SwapBaris[] = [];
  let arusParsial = false; let cakupanArus: CakupanArus | null = null; let cakupanArus5: CakupanArus | null = null; let efektif: StatusEfektif | null = null;
  const terukurN = (b: BinArus[]): number => b.filter((x) => x.beliUsd !== null && x.jualUsd !== null).length;
  const a5 = aman(() => arusToken(db, t.chain, t.ca, asOf, "m5"), null); const a15 = aman(() => arusToken(db, t.chain, t.ca, asOf, "m15"), null);
  // (a) on-chain penuh milik kita
  if (a5?.ada && a15?.ada && a15.keandalan === "swap-onchain" && terukurN(a15.bin) > 0) { bin5 = a5.bin; bin15 = a15.bin; sumberArus = `${a15.sumber} (on-chain penuh)`; }
  // (b) GeckoTerminal: seluruh trade pool, terakumulasi
  const pool = o.pool ?? poolUtama(db, t.tokenId);
  if (!sumberArus && alat.tradePool && !berhenti()) {
    const g = await arusPenuh(db, { chain: t.chain, ca: t.ca, pool }, asOf, { ambil: alat.tradePool, bolehPanggil: () => ang.pakai(1), signal: o.signal }).catch(() => null);
    if (g) { catatan.push(...g.catatan); cakupanArus = g.cakupan15; cakupanArus5 = g.cakupan5; efektif = g.efektif; if (terukurN(g.bin15) > 0 || g.efektif.efektif) { bin5 = g.bin5; bin15 = g.bin15; baris = g.baris; sumberArus = g.sumber; } }
    else if (!pool) catatan.push("arus Gecko: pool utama token tidak diketahui (tokens.pair_address kosong)");
  }
  // (c) tape parsial — dipakai untuk TAMPIL & atribusi wallet, tetapi TIDAK memenuhi syarat wajib
  if (!sumberArus && t.chain === "bsc") { const r = arusBsc(db, t.ca, asOf); if (r) { baris = r; arusParsial = true; sumberArus = "bsc_tape (tape wallet terpantau — PARSIAL)"; bin5 = binDariBaris(r, asOf, 300_000, 12); bin15 = binDariBaris(r, asOf, 900_000, 8); } }
  if (!sumberArus && a5?.ada && a15?.ada) { bin5 = a5.bin; bin15 = a15.bin; arusParsial = a15.keandalan === "tape-pihak-ketiga"; sumberArus = `${a15.sumber}${arusParsial ? " (tape pihak ketiga — PARSIAL)" : ""}`; }
  const terukur = (b: BinArus[]): number => b.filter((x) => x.beliUsd !== null && x.jualUsd !== null).length;
  if (terukur(bin15) === 0 && t.tokenId !== null) {
    const m5 = binDariMikroToken(db, t.tokenId, asOf, 300_000, 12); const m15 = binDariMikroToken(db, t.tokenId, asOf, 900_000, 8);
    if (m5 && m15 && terukur(m15) > 0) { bin5 = m5; bin15 = m15; arusParsial = false; sumberArus = "mikro_token (agregat on-chain, TANPA wallet)"; }
  }
  if (arusParsial) catatan.push("arus PARSIAL (tape wallet terpantau) — komponen arus wajib dianggap TIDAK terukur");
  if (!sumberArus) catatan.push(`arus: chain ${t.chain} tidak punya umpan arus untuk token ini`);
  let arusBerwallet = bin15.some((b) => b.pembeli.length + b.penjual.length > 0);
  if (sumberArus && !arusBerwallet) catatan.push("arus tanpa atribusi wallet → cek #5/#6 dan syarat wallet #1/#4/#8 tak terukur dari arus");

  // 4) pembeli + profil as-of
  let pembeli: PembeliMikro[] | null = null; let pemegangLama: string[] | null = null; let tier: Map<string, TierWallet> | null = null;
  if (!berhenti()) {
    const wm = await import("../../belajar/walletMemori.js");
    const peta = new Map<string, PembeliMikro>();
    const dasar = (w: string): PembeliMikro => ({ wallet: w, masukTs: null, nBeli: 0, nJual: 0, usdBeli: null, viaTransfer: false, klasterDana: null, tier: null, hitRate: null, nDinilai: null, roiMedian: null, profilAsOf: null, labelPnl: null });
    const wt = adaTabel(db, "wallet_token") ? aman(() => wm.pembeliToken(t.chain, t.ca, asOf, db), []) : [];
    for (const r of wt.slice(0, 400)) { if (r.wallet.startsWith("@")) continue; const p = dasar(r.wallet); p.masukTs = r.masuk_ts; p.nBeli = r.n_beli; p.nJual = r.n_jual; p.usdBeli = r.usd_masuk; p.viaTransfer = r.n_beli === 0; peta.set(kunciW(r.wallet), p); }
    const dariArus = new Set<string>();
    for (const r of baris) {   // bsc_tape: baris mentah tersedia → hitung beli/jual per wallet
      if (!r.wallet || r.arah === null) continue;
      const k = kunciW(r.wallet);
      if (peta.has(k) && !dariArus.has(k)) continue;                  // sudah dihitung wallet_token — jangan dobel
      const p = peta.get(k) ?? dasar(r.wallet); dariArus.add(k); peta.set(k, p);
      if (r.arah === 1) { p.nBeli++; p.usdBeli = (p.usdBeli ?? 0) + (r.usd ?? 0); p.masukTs = p.masukTs === null ? r.ts : Math.min(p.masukTs, r.ts); } else p.nJual++;
    }
    for (const b of bin15) for (const w of b.pembeli) if (!peta.has(kunciW(w))) { const p = dasar(w); p.nBeli = 1; p.masukTs = b.mulai; peta.set(kunciW(w), p); }
    if (peta.size) {
      const wallets = [...peta.values()].map((p) => p.wallet);
      let profil = aman(() => wm.profilBanyakAsOf(t.chain, wallets, asOf, db).profil, new Map());
      let sumberProfil = "snapshot as-of";
      if (!profil.size && adaTabel(db, "wallet_profil")) { profil = aman(() => wm.profilBanyak(t.chain, wallets, db), new Map()); sumberProfil = "wallet_profil kini (diperbarui ≤ asOf saja yang dipakai)"; }
      for (const [w, pr] of profil) {
        const p = peta.get(kunciW(w)); if (!p) continue;
        p.tier = pr.tier === "A" || pr.tier === "B" || pr.tier === "C" || pr.tier === "X" ? pr.tier : null;
        p.hitRate = pr.hit_rate; p.nDinilai = pr.n_dinilai; p.roiMedian = pr.roi_median; p.profilAsOf = pr.as_of ?? pr.diperbarui;
        p.labelPnl = t.chain !== "solana" && /rh_tape|fomo_tx/.test(pr.sumber_json ?? "") ? "terverifikasi" : "perkiraan";
      }
      if (t.chain === "bsc" && adaTabel(db, "bsc_tape")) {
        for (const r of aman(() => db.prepare("SELECT wallet, funding, payer FROM bsc_tape WHERE token = ? AND ts_ms <= ? AND wallet IS NOT NULL").all(t.ca.toLowerCase(), asOf) as Array<{ wallet: string; funding: string | null; payer: string | null }>, [])) {
          const p = peta.get(kunciW(r.wallet)); const k = r.funding ?? r.payer; if (p && k && k.toLowerCase() !== r.wallet.toLowerCase()) p.klasterDana = k.toLowerCase();
        }
      }
      pembeli = [...peta.values()];
      const awalJendela = asOf - 8 * 900_000;
      pemegangLama = pembeli.filter((p) => !p.viaTransfer && p.nBeli > 0 && p.masukTs !== null && p.masukTs < awalJendela).map((p) => p.wallet);
      tier = new Map(); for (const p of pembeli) if (!p.viaTransfer && p.tier && p.profilAsOf !== null && p.profilAsOf <= asOf) tier.set(kunciW(p.wallet), p.tier);
      catatan.push(`wallet: ${pembeli.length} pembeli dikenal, ${tier.size} berprofil (${sumberProfil})`);
    } else catatan.push("wallet: tidak ada pembeli teratribusi (wallet_token & arus kosong)");
  }

  // 5) #7 — semua pool (jaringan 1×) + potret pembanding dari pipa_pool
  let potretKini: PotretPool | null = null; let potretLalu: PotretPool | null = null;
  if (!CHAIN_MIGRASI.has(t.chain)) catatan.push(t.chain === "arc" ? "#7: Arc belum diindeks DexScreener; pembaca pool Arc (arc_pool_liq) BELUM dibuat" : "#7: tidak berlaku di chain ini (pemilik: Robinhood & BSC, juga Arc)");
  else if (berhenti()) catatan.push("dibatalkan sebelum pool");
  else {
    const cp = cacheAmbil<PotretPool>(`pool|${kunci}`, 4 * 60_000, asOf);
    if (cp) potretKini = cp;
    else if (!ang.pakai(1)) catatan.push("anggaran panggilan habis sebelum pool");
    else {
      const pool = await alat.semuaPair(t.chain, t.ca).catch(() => null);
      if (pool) { potretKini = { ts: asOf, pool }; cacheSimpan(`pool|${kunci}`, potretKini, asOf); if (adaTabel(db, "pipa_pool")) aman(() => db.prepare("INSERT INTO pipa_pool (chain, ca_kunci, pada, sumber, pool_json) VALUES (?, ?, ?, 'dexscreener', ?)").run(t.chain, kunciCa(t.chain, t.ca), asOf, JSON.stringify(pool.slice(0, 20))), null); }
      else catatan.push("#7: DexScreener tidak mengembalikan daftar pair");
    }
    if (adaTabel(db, "pipa_pool")) {
      const r = aman(() => db.prepare("SELECT pada, pool_json FROM pipa_pool WHERE chain = ? AND ca_kunci = ? AND pada <= ? AND pada >= ? ORDER BY pada DESC LIMIT 1").get(t.chain, kunciCa(t.chain, t.ca), asOf - 8 * 60_000, asOf - 180 * 60_000) as { pada: number; pool_json: string } | undefined, undefined);
      if (r) potretLalu = aman(() => ({ ts: r.pada, pool: JSON.parse(r.pool_json) as PoolToken[] }), null);
    }
  }
  // 5b) ARUS-2 — Robinhood: rh_swap (kolektor on-chain sendiri) = sumber UTAMA; USD swap ber-quote WETH dikonversi dengan ETH/USD as-of
  //     dari potret pool di atas (tanpa panggilan tambahan); cakupan per RENTANG BLOK tick sukses (kursor tertinggal/melompat = celah).
  if (t.chain === "robinhood") {
    const rh = await import("../arusRh.js");
    const r = aman(() => rh.arusRhOnchain(db, t.ca, asOf, rh.ethUsdAsOf(db, t.chain, kunciCa(t.chain, t.ca), potretKini, asOf)), null);
    if (r && r.baris.length) { bin5 = r.bin5; bin15 = r.bin15; sumberArus = r.sumber; arusParsial = false; arusBerwallet = bin15.some((b) => b.pembeli.length + b.penjual.length > 0); catatan.push(...r.catatan); }
    else if (r) catatan.push(...r.catatan);
  }
  // 6) LIKUIDITAS: token_snapshots jarang → reserve pool utama (potret DexScreener; Solana memanggil sendiri, 1 panggilan)
  const liqRapat = seri.filter((x) => x.ts >= asOf - 3600e3 && x.liq !== null && x.liq > 0).length >= 3;
  if (!liqRapat && adaTabel(db, "pipa_pool")) {
    const evm = t.chain !== "solana";
    const liqDari = (pl: PoolToken[]): number | null => { const v = pl.filter((p) => (evm ? p.baseToken.toLowerCase() === t.ca.toLowerCase() : p.baseToken === t.ca) && typeof p.liqUsd === "number" && p.liqUsd > 0).map((p) => p.liqUsd!); return v.length ? Math.max(...v) : null; };
    if (!potretKini && alat.likuiditasPool && !berhenti() && !cacheAmbil(`liq|${kunci}`, 4 * 60_000, asOf) && ang.pakai(1)) {
      const pl = await alat.likuiditasPool(t.chain, t.ca).catch(() => null);
      cacheSimpan(`liq|${kunci}`, true, asOf);
      if (pl && pl.length) aman(() => db.prepare("INSERT INTO pipa_pool (chain, ca_kunci, pada, sumber, pool_json) VALUES (?, ?, ?, 'dexscreener-liq', ?)").run(t.chain, kunciCa(t.chain, t.ca), asOf, JSON.stringify(pl.slice(0, 20))), null);
    }
    const rw = aman(() => db.prepare("SELECT pada, pool_json FROM pipa_pool WHERE chain = ? AND ca_kunci = ? AND pada <= ? AND pada >= ? ORDER BY pada").all(t.chain, kunciCa(t.chain, t.ca), asOf, asOf - 8 * 3600e3) as Array<{ pada: number; pool_json: string }>, []);
    let n = 0;
    for (const r of rw) { const l = aman(() => liqDari(JSON.parse(r.pool_json) as PoolToken[]), null); if (l !== null) { seri.push({ ts: r.pada, harga: null, mc: null, liq: l, holders: null }); n++; } }
    if (n) { seri.sort((a, b) => a.ts - b.ts); catatan.push(`likuiditas: ${n} titik reserve pool utama (DexScreener) — token_snapshots jarang`); }
  }
  // 7) PIPA-RD-2 — Robinhood: harga per menit & likuiditas historis dari rh_swap (indeks token+pada; ≤ 3 jam, ≤ 20.000 baris)
  const liqRapat2j = seri.filter((x) => x.ts >= asOf - 150 * 60_000 && x.ts <= asOf - 100 * 60_000 && x.liq !== null && x.liq > 0).length > 0;
  if (t.chain === "robinhood" && (!rapat || !liqRapat2j) && adaTabel(db, "rh_swap")) {
    const rw = aman(() => db.prepare("SELECT pada ts, pool_id pool, quote, jumlah_token jt, jumlah_quote jq, liq FROM rh_swap WHERE token = lower(?) AND pada >= ? AND pada <= ? ORDER BY pada LIMIT 20000").all(t.ca, asOf - 3 * 3600e3, asOf) as BarisSwapHarga[], []);
    const asli = new Set(seri);
    const ss = sisipSeriSwap(seri, titikSwapPerMenit(rw), asOf);
    if (ss.nHarga && rapat) {                                          // harga snapshot sudah rapat → hanya likuiditas yang ditambal
      seri = [...seri, ...ss.seri.filter((x) => !asli.has(x) && x.liq !== null).map((x) => ({ ...x, harga: null }))].sort((a, b) => a.ts - b.ts);
      if (ss.nLiq) catatan.push(`likuiditas: ${ss.nLiq} titik PERKIRAAN dari rh_swap (L × √harga, dijangkarkan ke reserve terukur)`);
    } else if (ss.nHarga) {
      seri = ss.seri;
      catatan.push(`harga: ${ss.nHarga} titik per menit dari rh_swap (dijangkarkan ke skala lilin)${ss.nLiq ? `; likuiditas: ${ss.nLiq} titik PERKIRAAN dari rh_swap (L × √harga)` : "; likuiditas rh_swap tanpa jangkar USD → tidak dipakai"}`);
    } else catatan.push("rh_swap: tidak ada swap ber-jumlah untuk token ini dalam 3 jam (cadangan harga/likuiditas kosong)");
  }
  // 8) ARUS-2 — agregat volume 1 jam (pelengkap TINGKAT-AGREGAT untuk #8 saja): dua total 1 jam yang TIDAK tumpang tindih, dibaca as-of.
  const agregat = t.tokenId === null ? null : agregatVolume(db, t.tokenId, asOf);
  return { cakupanArus5, efektif, agregat, arusParsial, cakupanArus, barisArus: baris, pool, asOf, chain: t.chain, ca: t.ca, lilin, seri, bin5, bin15, sumberArus, arusBerwallet, pembeli, pemegangLama, tier, potretLalu, potretKini, nPanggilan: ang.terpakai, catatan };
}

/** Dua total volume 1 jam DexScreener yang tidak tumpang tindih: as-of `asOf` dan as-of `asOf − 60 mnt` (titik ≤ 10 mnt lebih tua). */
export function agregatVolume(db: Database.Database, tokenId: number, asOf: number): AgregatVolume | null {
  const ambil = (pada: number): { ts: number; v: number | null; b: number | null; s: number | null } | undefined => aman(() => db.prepare("SELECT ts, vol1h_usd v, buys1h b, sells1h s FROM token_snapshots WHERE token_id = ? AND ts <= ? AND ts >= ? AND vol1h_usd IS NOT NULL ORDER BY ts DESC LIMIT 1").get(tokenId, pada, pada - 10 * 60_000) as { ts: number; v: number | null; b: number | null; s: number | null } | undefined, undefined);
  const akhir = ambil(asOf); const awal = ambil(asOf - 3600e3);
  if (!akhir || !awal || akhir.v === null || awal.v === null) return null;
  return { tsAwal: awal.ts, tsAkhir: akhir.ts, volAwalUsd: awal.v, volAkhirUsd: akhir.v, nBeliAkhir: akhir.b, nJualAkhir: akhir.s, sumber: "agregat DexScreener h1 (token_snapshots.vol1h_usd) — volume TOTAL, tanpa wallet" };
}

/** Rawat `pipa_pool` (dipanggil sekali per tick). */
export function pangkasPipaPool(db: Database.Database, now: number): void {
  if (adaTabel(db, "pipa_pool")) aman(() => db.prepare("DELETE FROM pipa_pool WHERE pada < ?").run(now - 24 * 3600e3), null);
}
