// CEK MIKRO #7 — LIQUIDITY MIGRATION (★4; Robinhood & BSC, juga Arc). Pertanyaan pemilik: likuiditas TURUN atau hanya
// PINDAH pool? Koreksi PM: total stabil saja BUKAN bukti; cek pool baru/bertambah, token IDENTIK, kesegaran, rute jual →
// label "KEMUNGKINAN MIGRASI" sampai terverifikasi; tidak otomatis rug maupun aman. §2a: kolektor lama menyimpan SATU pair
// → di sini masukan = SEMUA pool token pada dua potret waktu (pengumpul baru di `kumpul.ts`, kolektor lama tidak diubah).
// Bukti perpindahan LP on-chain BELUM ada → kelas TERVERIFIKASI tidak pernah dikeluarkan versi ini.
import { hasil, pos, berkode, takTerukur, usd, type HasilMikro, type PoolToken, type PotretPool } from "./tipe.js";

export interface MasukanMigrasi { asOf: number; ca: string; evm: boolean; lalu: PotretPool | null; kini: PotretPool | null }
export const OPSI_MIGRASI = { turunPct: 20, penggantiPorsiMin: 0.5, segarMenit: 15, jarakMinMenit: 8, jarakMaksMenit: 180 };
export type KelasMigrasi = "STABIL" | "NAIK" | "KEMUNGKINAN_MIGRASI" | "LIKUIDITAS_TURUN" | "UNKNOWN";

const samaToken = (a: string, b: string, evm: boolean): boolean => (evm ? a.toLowerCase() === b.toLowerCase() : a === b);
const total = (p: PoolToken[]): number => p.reduce((a, x) => a + (pos(x.liqUsd) ? x.liqUsd : 0), 0);

/** Porsi likuiditas di pool terbesar (0..1) — bahan komponen "route concentration" Robinhood. */
export function konsentrasiRute(p: ReadonlyArray<PoolToken>): { porsiUtama: number | null; nPool: number } {
  const t = total([...p]); const maks = Math.max(0, ...p.map((x) => (pos(x.liqUsd) ? x.liqUsd : 0)));
  return { porsiUtama: t > 0 ? maks / t : null, nPool: p.filter((x) => pos(x.liqUsd)).length };
}

export function cekMigrasiLikuiditas(m: MasukanMigrasi, o = OPSI_MIGRASI): HasilMikro {
  const K = "migrasiLikuiditas" as const;
  if (!m.kini || m.kini.ts > m.asOf) return berkode("FETCH_FAILED", takTerukur(K, m.asOf, "daftar semua pool token tidak tersedia", {}));
  const identik = (p: PotretPool): PoolToken[] => p.pool.filter((x) => samaToken(x.baseToken, m.ca, m.evm));
  const kini = identik(m.kini);
  const dibuangBukanIdentik = m.kini.pool.length - kini.length;
  const rute = konsentrasiRute(kini);
  const dasar = { nPoolKini: kini.length, totalKini: total(kini), porsiUtama: rute.porsiUtama, dibuangBukanIdentik, poolKini: kini.slice(0, 6) };
  if (!kini.length) return berkode("FETCH_FAILED", takTerukur(K, m.asOf, "tidak ada pool dengan token identik", dasar));
  if ((m.asOf - m.kini.ts) / 60_000 > o.segarMenit) return berkode("STALE", takTerukur(K, m.asOf, `potret pool basi ${Math.round((m.asOf - m.kini.ts) / 60_000)} mnt`, dasar, "UNKNOWN", 0.3));
  if (!m.lalu || m.lalu.ts >= m.kini.ts) return berkode("WARMING_UP", takTerukur(K, m.asOf, "baru satu potret pool — arah likuiditas belum bisa dibandingkan", dasar, "SATU_POTRET", 0.5));
  const jarak = (m.kini.ts - m.lalu.ts) / 60_000;
  if (jarak < o.jarakMinMenit || jarak > o.jarakMaksMenit) return berkode("WARMING_UP", takTerukur(K, m.asOf, `jarak dua potret ${jarak.toFixed(0)} mnt di luar ${o.jarakMinMenit}–${o.jarakMaksMenit} mnt`, dasar, "SATU_POTRET", 0.5));
  const lalu = identik(m.lalu);
  const utamaLalu = [...lalu].sort((a, b) => (b.liqUsd ?? 0) - (a.liqUsd ?? 0))[0];
  if (!utamaLalu || !pos(utamaLalu.liqUsd)) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "pool utama potret sebelumnya tidak terukur", dasar, "UNKNOWN", 0.5));
  const utamaKini = kini.find((x) => x.pair.toLowerCase() === utamaLalu.pair.toLowerCase()) ?? null;
  const liqUtamaKini = utamaKini && pos(utamaKini.liqUsd) ? utamaKini.liqUsd : 0;
  const hilang = utamaLalu.liqUsd - liqUtamaKini;
  const turunPct = (hilang / utamaLalu.liqUsd) * 100;
  const totalLalu = total(lalu); const totalKini = total(kini);
  const dTotalPct = totalLalu > 0 ? (totalKini / totalLalu - 1) * 100 : null;
  // Pool PENERIMA: pool lain (token identik) yang baru muncul atau bertambah, DAN punya rute jual hidup.
  const penerima = kini.filter((x) => x.pair.toLowerCase() !== utamaLalu.pair.toLowerCase()).map((x) => {
    const dulu = lalu.find((y) => y.pair.toLowerCase() === x.pair.toLowerCase());
    return { pair: x.pair, dex: x.dex, tambah: (pos(x.liqUsd) ? x.liqUsd : 0) - (dulu && pos(dulu.liqUsd) ? dulu.liqUsd : 0), baru: !dulu, ruteJual: x.jual1j === null ? null : x.jual1j > 0 };
  }).filter((x) => x.tambah > 0);
  const tambahBerute = penerima.filter((x) => x.ruteJual === true).reduce((a, x) => a + x.tambah, 0);
  const tambahSemua = penerima.reduce((a, x) => a + x.tambah, 0);
  const mentah = { ...dasar, jarakMenit: jarak, poolUtamaLalu: utamaLalu.pair, liqUtamaLalu: utamaLalu.liqUsd, liqUtamaKini, turunUtamaPct: turunPct, totalLalu, dTotalPct, penerima, tambahBeruteUsd: tambahBerute, tambahSemuaUsd: tambahSemua, buktiPerpindahanLp: null };

  if (turunPct < o.turunPct) {
    const naik = dTotalPct !== null && dTotalPct >= 5;
    return hasil(K, m.asOf, { nilai: naik ? 80 : 70, vonis: "LOLOS", label: naik ? "NAIK" : "STABIL", cakupan: 1, mentah, bukti: `pool utama ${usd(utamaLalu.liqUsd)} → ${usd(liqUtamaKini)} (${(-turunPct).toFixed(0)} %), total ${kini.length} pool ${usd(totalKini)}` });
  }
  if (hilang > 0 && tambahBerute >= hilang * o.penggantiPorsiMin) {
    return hasil(K, m.asOf, { nilai: 50, vonis: "WASPADA", label: "KEMUNGKINAN_MIGRASI", cakupan: 0.8, mentah, bukti: `pool utama −${turunPct.toFixed(0)} % (${usd(hilang)}) TETAPI pool lain token identik +${usd(tambahBerute)} dengan rute jual hidup — KEMUNGKINAN MIGRASI, belum terverifikasi (bukan otomatis aman)` });
  }
  const tanpaRute = tambahSemua >= hilang * o.penggantiPorsiMin;
  return hasil(K, m.asOf, { nilai: tanpaRute ? 25 : 10, vonis: "GAGAL", label: "LIKUIDITAS_TURUN", cakupan: 1, mentah, bukti: `pool utama −${turunPct.toFixed(0)} % (${usd(hilang)}); ${tanpaRute ? "pool pengganti ADA tetapi rute jualnya tidak terbukti" : `pengganti hanya +${usd(tambahSemua)}`} — total ${dTotalPct === null ? "❔" : `${dTotalPct.toFixed(0)} %`}` });
}
