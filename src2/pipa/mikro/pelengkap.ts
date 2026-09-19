// PELENGKAP komponen bobot chain yang BUKAN salah satu dari delapan cek mikro (PIPA-RD-1): likuiditas dasar, tren
// holder, memori pasar (bekas runner), konsentrasi rute. Murni, as-of, `{nilai|null}` seperti cek mikro. Absolut =
// titik awal walk-forward.
import type { LilinMc } from "../../belajar/penulisRencana.js";
import { clamp, lilinTertutup, nilaiAsOf, pct, usd, type PoolToken, type TitikSeri } from "./tipe.js";
import { konsentrasiRute } from "./migrasiLikuiditas.js";

export type KodePelengkap = "likuiditasDasar" | "trenHolder" | "memoriPasar" | "konsentrasiRute";
export interface HasilPelengkap { kode: KodePelengkap; nilai: number | null; bukti: string; mentah: Record<string, unknown> }

/** Likuiditas: tingkat (vs $20k soft MEMEBADI) + arah 2 jam. */
export function likuiditasDasar(seri: ReadonlyArray<TitikSeri>, asOf: number): HasilPelengkap {
  const kini = nilaiAsOf(seri, asOf, "liq"); const lalu = nilaiAsOf(seri, asOf - 2 * 3600e3, "liq", 40 * 60_000);
  if (kini === null) return { kode: "likuiditasDasar", nilai: null, bukti: "❔ likuiditas as-of tidak terbaca", mentah: {} };
  const d = lalu !== null ? (kini / lalu - 1) * 100 : null;
  const tingkat = kini >= 100_000 ? 70 : kini >= 50_000 ? 62 : kini >= 20_000 ? 52 : kini >= 10_000 ? 35 : 15;
  const arah = d === null ? 0 : d >= 5 ? 15 : d >= -5 ? 8 : d >= -15 ? -10 : -30;
  return { kode: "likuiditasDasar", nilai: clamp(tingkat + arah), bukti: `likuiditas ${usd(kini)} (${pct(d)} / 2 jam)`, mentah: { liqKini: kini, liq2jLalu: lalu, dLiq2jPct: d } };
}

/** Tren jumlah holder 1 jam. */
export function trenHolder(seri: ReadonlyArray<TitikSeri>, asOf: number): HasilPelengkap {
  const kini = nilaiAsOf(seri, asOf, "holders", 30 * 60_000); const lalu = nilaiAsOf(seri, asOf - 3600e3, "holders", 40 * 60_000);
  if (kini === null || lalu === null) return { kode: "trenHolder", nilai: null, bukti: "❔ jumlah holder as-of tidak terbaca", mentah: { holdersKini: kini, holders1jLalu: lalu } };
  const d = (kini / lalu - 1) * 100;
  return { kode: "trenHolder", nilai: clamp(d >= 10 ? 85 : d >= 3 ? 70 : d >= 0 ? 55 : d >= -3 ? 40 : 15), bukti: `holder ${lalu}→${kini} (${pct(d)} / jam)`, mentah: { holdersKini: kini, holders1jLalu: lalu, dHolderPct: d } };
}

/** Memori pasar: token PERNAH lari (puncak ÷ dasar sebelum puncak) dan kini masih menyimpan sebagian kenaikan. */
export function memoriPasar(lilin: ReadonlyArray<LilinMc>, asOf: number): HasilPelengkap {
  const l = lilinTertutup(lilin, asOf);
  if (l.length < 16) return { kode: "memoriPasar", nilai: null, bukti: `❔ hanya ${l.length} lilin tertutup`, mentah: { nLilin: l.length } };
  let iAth = 0; for (let i = 1; i < l.length; i++) if (l[i]!.high > l[iAth]!.high) iAth = i;
  const ath = l[iAth]!.high; const dasar = Math.min(...l.slice(0, iAth + 1).map((c) => c.low));
  const kali = ath / dasar; const kini = l[l.length - 1]!.close; const ddPct = (1 - kini / ath) * 100;
  const pernahLari = kali >= 3 ? 40 : kali >= 2 ? 30 : kali >= 1.5 ? 18 : 5;
  const posisi = ddPct <= 30 ? 40 : ddPct <= 60 ? 50 : ddPct <= 85 ? 30 : 5;       // koreksi sehat 30–60 % dari puncak = terbaik
  return { kode: "memoriPasar", nilai: clamp(pernahLari + posisi), bukti: `pernah lari ${kali.toFixed(1)}× (puncak ${usd(ath)}), kini −${ddPct.toFixed(0)} % dari puncak`, mentah: { athMc: ath, dasarMc: dasar, lariKali: kali, drawdownPct: ddPct, barSejakAth: l.length - 1 - iAth } };
}

/** Konsentrasi rute (Robinhood): porsi likuiditas di pool terbesar. Titik awal: satu pool dalam = rute jual sederhana. */
export function nilaiKonsentrasiRute(pool: ReadonlyArray<PoolToken> | null): HasilPelengkap {
  if (!pool || !pool.length) return { kode: "konsentrasiRute", nilai: null, bukti: "❔ daftar pool tidak tersedia", mentah: {} };
  const k = konsentrasiRute(pool);
  if (k.porsiUtama === null) return { kode: "konsentrasiRute", nilai: null, bukti: "❔ likuiditas pool tidak terukur", mentah: { ...k } };
  return { kode: "konsentrasiRute", nilai: clamp(30 + k.porsiUtama * 60), bukti: `${k.nPool} pool, ${(k.porsiUtama * 100).toFixed(0)} % likuiditas di pool utama`, mentah: { ...k } };
}
