// PELENGKAP komponen bobot chain yang BUKAN salah satu dari delapan cek mikro (PIPA-RD-1): likuiditas dasar, tren
// holder, memori pasar (bekas runner), konsentrasi rute. Murni, as-of, `{nilai|null}` seperti cek mikro. Absolut =
// titik awal walk-forward.
import type { LilinMc } from "../../belajar/penulisRencana.js";
import { clamp, lilinTertutup, nilaiAsOf, pct, usd, type PoolToken, type TitikSeri } from "./tipe.js";
import { konsentrasiRute } from "./migrasiLikuiditas.js";
import type { KodeStatus } from "../kodeStatus.js";

export type KodePelengkap = "likuiditasDasar" | "trenHolder" | "memoriPasar" | "konsentrasiRute";
/** `tanpaSinyal` (PIPA-RD-2): terukur tetapi DATAR / tidak membedakan apa pun → nilai NETRAL 50, tidak pernah hadiah. */
export interface HasilPelengkap { kode: KodePelengkap; nilai: number | null; bukti: string; mentah: Record<string, unknown>; tanpaSinyal?: boolean; /** kode status alasan — label saja, tidak dibaca rumus skor */ status?: KodeStatus }

/** Likuiditas: tingkat (vs $20k soft MEMEBADI) + arah 2 jam. */
export function likuiditasDasar(seri: ReadonlyArray<TitikSeri>, asOf: number): HasilPelengkap {
  const kini = nilaiAsOf(seri, asOf, "liq"); const lalu = nilaiAsOf(seri, asOf - 2 * 3600e3, "liq", 40 * 60_000);
  if (kini === null) return { kode: "likuiditasDasar", nilai: null, bukti: "❔ likuiditas as-of tidak terbaca", mentah: {}, status: "FETCH_FAILED" };
  const d = lalu !== null ? (kini / lalu - 1) * 100 : null;
  const tingkat = kini >= 100_000 ? 70 : kini >= 50_000 ? 62 : kini >= 20_000 ? 52 : kini >= 10_000 ? 35 : 15;
  // PIPA-RD-2: arah DATAR (−5..+5 %) atau tak terukur = 0 poin (dulu +8 "gratis"); hanya NAIK nyata yang menambah.
  const arah = d === null ? 0 : d >= 5 ? 15 : d >= -5 ? 0 : d >= -15 ? -10 : -30;
  return { kode: "likuiditasDasar", nilai: clamp(tingkat + arah), bukti: `likuiditas ${usd(kini)} (${d === null ? "arah 2 jam ❔ belum ada pembanding" : `${pct(d)} / 2 jam${d >= -5 && d < 5 ? ", datar = tanpa tambahan" : ""}`})`, mentah: { liqKini: kini, liq2jLalu: lalu, dLiq2jPct: d } };
}

/** Tren jumlah holder 1 jam. */
export function trenHolder(seri: ReadonlyArray<TitikSeri>, asOf: number): HasilPelengkap {
  const kini = nilaiAsOf(seri, asOf, "holders", 30 * 60_000); const lalu = nilaiAsOf(seri, asOf - 3600e3, "holders", 40 * 60_000);
  if (kini === null || lalu === null) return { kode: "trenHolder", nilai: null, bukti: "❔ jumlah holder as-of tidak terbaca", mentah: { holdersKini: kini, holders1jLalu: lalu }, status: kini === null ? "FETCH_FAILED" : "WARMING_UP" };
  const d = (kini / lalu - 1) * 100;
  const datar = d > -1 && d < 1;                       // PIPA-RD-2: datar = NETRAL 50 "tanpa sinyal" (dulu 55)
  return { kode: "trenHolder", tanpaSinyal: datar, ...(datar ? { status: "NO_PATTERN" as const } : {}), nilai: clamp(d >= 10 ? 85 : d >= 3 ? 70 : d >= 1 ? 58 : datar ? 50 : d >= -3 ? 40 : 15), bukti: `holder ${lalu}→${kini} (${pct(d)} / jam)${datar ? " — datar, tanpa sinyal" : ""}`, mentah: { holdersKini: kini, holders1jLalu: lalu, dHolderPct: d } };
}

/** Memori pasar: token PERNAH lari (puncak ÷ dasar sebelum puncak) dan kini masih menyimpan sebagian kenaikan. */
export function memoriPasar(lilin: ReadonlyArray<LilinMc>, asOf: number): HasilPelengkap {
  const l = lilinTertutup(lilin, asOf);
  if (l.length < 16) return { kode: "memoriPasar", nilai: null, bukti: `❔ hanya ${l.length} lilin tertutup`, mentah: { nLilin: l.length }, status: "WARMING_UP" };
  let iAth = 0; for (let i = 1; i < l.length; i++) if (l[i]!.high > l[iAth]!.high) iAth = i;
  const ath = l[iAth]!.high; const dasar = Math.min(...l.slice(0, iAth + 1).map((c) => c.low));
  const kali = ath / dasar; const kini = l[l.length - 1]!.close; const ddPct = (1 - kini / ath) * 100;
  const pernahLari = kali >= 3 ? 40 : kali >= 2 ? 30 : kali >= 1.5 ? 18 : 5;
  const posisi = ddPct <= 30 ? 40 : ddPct <= 60 ? 50 : ddPct <= 85 ? 30 : 5;       // koreksi sehat 30–60 % dari puncak = terbaik
  return { kode: "memoriPasar", nilai: clamp(pernahLari + posisi), bukti: `pernah lari ${kali.toFixed(1)}× (puncak ${usd(ath)}), kini −${ddPct.toFixed(0)} % dari puncak`, mentah: { athMc: ath, dasarMc: dasar, lariKali: kali, drawdownPct: ddPct, barSejakAth: l.length - 1 - iAth } };
}

/**
 * Konsentrasi rute (Robinhood). PIPA-RD-2: SATU pool = NETRAL 50 "tanpa sinyal" — ketiadaan pool lain BUKAN informasi
 * (RD-1 memberi 90 hanya karena cuma ada satu pool: kasus $Wire). Nilai tinggi HANYA bila ≥ 2 pool DAN likuiditas sehat
 * (pool utama ≥ $20k) terkonsentrasi di pool utama (≥ 80 % → 60..85). Terpecah (< 50 %) = 35; pool utama tipis = maks 45.
 */
export const OPSI_RUTE = { liqSehatUsd: 20_000, porsiKonsentrasi: 0.8, porsiTerpecah: 0.5 };
export function nilaiKonsentrasiRute(pool: ReadonlyArray<PoolToken> | null, o = OPSI_RUTE): HasilPelengkap {
  if (!pool || !pool.length) return { kode: "konsentrasiRute", nilai: null, bukti: "❔ daftar pool tidak tersedia (DexScreener tidak mengembalikan pair token ini)", mentah: {}, status: "FETCH_FAILED" };
  const k = konsentrasiRute(pool);
  if (k.porsiUtama === null) return { kode: "konsentrasiRute", nilai: null, bukti: "❔ likuiditas pool tidak terukur (pair ada, kolom liquidity.usd kosong)", mentah: { ...k }, status: "PARTIAL_COVERAGE" };
  const liqUtama = Math.max(0, ...pool.map((p) => (typeof p.liqUsd === "number" && p.liqUsd > 0 ? p.liqUsd : 0)));
  const mentah = { ...k, liqUtamaUsd: liqUtama };
  if (k.nPool < 2) return { kode: "konsentrasiRute", nilai: 50, tanpaSinyal: true, status: "NO_PATTERN", bukti: `hanya 1 pool (${usd(liqUtama)}) — tidak ada rute lain untuk dibandingkan: NETRAL 50, tanpa sinyal`, mentah };
  const teks = `${k.nPool} pool, ${(k.porsiUtama * 100).toFixed(0)} % likuiditas di pool utama ${usd(liqUtama)}`;
  if (liqUtama < o.liqSehatUsd) return { kode: "konsentrasiRute", nilai: Math.min(45, k.porsiUtama >= o.porsiTerpecah ? 45 : 35), bukti: `${teks} — pool utama TIPIS (< ${usd(o.liqSehatUsd)})`, mentah };
  if (k.porsiUtama >= o.porsiKonsentrasi) return { kode: "konsentrasiRute", nilai: clamp(60 + ((k.porsiUtama - o.porsiKonsentrasi) / (1 - o.porsiKonsentrasi)) * 25), bukti: `${teks} — terkonsentrasi & sehat`, mentah };
  if (k.porsiUtama >= o.porsiTerpecah) return { kode: "konsentrasiRute", nilai: 50, tanpaSinyal: true, status: "NO_PATTERN", bukti: `${teks} — tidak terkonsentrasi jelas: netral`, mentah };
  return { kode: "konsentrasiRute", nilai: 35, bukti: `${teks} — likuiditas TERPECAH`, mentah };
}
