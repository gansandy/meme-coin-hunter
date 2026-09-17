// ============================================================================
// DEPTH AS-OF — kedalaman yang DIKETAHUI PADA AWAL tiap periode (18 Sep 2026).
//
// Perintah Astra (`astra/jawaban/20260917-pdf-fidelity-profit.md` §4):
//   "untuk perbandingan kausal gunakan depth/quote yang diketahui pada AWAL masing-masing periode, bukan depth
//    TERKINI untuk keduanya. TVL tidak sama dengan executable depth, terlebih concentrated liquidity. … Jika LP
//    berubah besar di tengah, segmentasikan atau tandai TIDAK SEBANDING. Rasio price response/flow tidak
//    mengisolasi tekanan jual secara kausal ketika ada buy bersamaan; laporkan keduanya. Jika depth tidak ada,
//    metrik ini UNKNOWN."
//
// Modul MURNI (tanpa DB/jaringan): masukan = deret kedalaman bertimestamp + dua periode tertutup; keluaran =
// respons harga per 1 % kedalaman untuk MASING-MASING periode memakai depth awalnya sendiri, ditambah status
// SEBANDING / TAK_SEBANDING / UNKNOWN.
//
// CATATAN KONTRAK: modul ini sengaja TIDAK ditempel ke `src2/keputusan/arusBin.ts` pada 18 Sep 2026 karena sesi
// lain sedang menggabungkan dua arusBin (kontrak tunggal) di berkas itu; menyisipkan fungsi baru di tengah
// penggabungan akan mencampur dua pekerjaan dalam satu commit. Isinya adalah pelengkap `responsJual()` di modul
// bin dan boleh dilipat ke sana setelah penggabungan mendarat — kontraknya tidak berubah (tanda mengikuti harga,
// penyebut adalah tekanan SEARAH, bukan net).
//
// BATAS YANG TIDAK DITUTUPI: `likuiditasUsd` di DB kita adalah TVL pool dari feed, BUKAN executable depth pada
// ukuran order kita. Karena itu nilainya dilaporkan sebagai PROKSI; tanpa quote/slippage pada ukuran & rute yang
// sama di awal dan akhir, angka ini asosiasi, bukan dampak kausal.
// Diuji: `src2/alat/uji-observasi-ledger.ts`.
// ============================================================================

export interface TitikDepth { ts: number; depthUsd: number | null }

export interface PeriodeDepth {
  t0: number; t1: number;
  hargaAwal: number | null; hargaAkhir: number | null;
  /** tekanan JUAL USD pada periode; null = UNKNOWN (gap kolektor), BUKAN nol. */
  jualUsd: number | null;
  /** tekanan BELI USD pada periode — dilaporkan bersama jual (buy bersamaan merusak klaim kausal). */
  beliUsd: number | null;
  /** depth yang diketahui pada AWAL periode; null = UNKNOWN. */
  depthAwal: number | null;
  /** depth pada AKHIR periode — hanya untuk memeriksa perubahan LP di tengah. */
  depthAkhir: number | null;
}

export type StatusBanding = "SEBANDING" | "TAK_SEBANDING" | "UNKNOWN";

export interface ResponsPeriode {
  /** poin-persen perubahan harga per 1 % kedalaman (depth AWAL) yang dijual; null = UNKNOWN. */
  perPctDepth: number | null;
  dHargaPct: number | null;
  /** porsi kedalaman awal yang dijual (%). */
  jualPctDepth: number | null;
  netUsd: number | null;
  unknown: string[];
}

export interface BandingDepth {
  status: StatusBanding;
  kini: ResponsPeriode;
  sblm: ResponsPeriode;
  /** tekanan kini ÷ tekanan sebelumnya; < 1 = jual yang sama menekan harga lebih sedikit. */
  rasio: number | null;
  /** perubahan LP terbesar yang terlihat (%) antara awal & akhir periode, atau antar dua periode. */
  lpUbahPct: number | null;
  detail: string;
}

export interface OpsiDepth {
  /** tekanan jual minimum agar penyebut stabil. */
  jualMinUsd: number;
  /** perubahan LP di atas ini = periode TIDAK SEBANDING (segmentasi/tandai, jangan dirasiokan). */
  lpUbahMaksPct: number;
}
export const OPSI_DEPTH: OpsiDepth = { jualMinUsd: 3_000, lpUbahMaksPct: 25 };

/**
 * Depth yang DIKETAHUI pada waktu `pada`: titik terakhir dengan ts ≤ pada. Tidak pernah mengambil titik sesudahnya
 * (itulah look-ahead yang dilarang), dan tidak pernah menebak dari titik terdekat di masa depan.
 */
export function depthAsOf(deret: ReadonlyArray<TitikDepth>, pada: number): number | null {
  let out: number | null = null;
  for (const t of deret) {
    if (t.ts > pada) break;
    if (t.depthUsd !== null && Number.isFinite(t.depthUsd) && t.depthUsd > 0) out = t.depthUsd;
  }
  return out;
}

/** Periode siap-nilai dari deret depth: `depthAwal` = depth as-of t0, `depthAkhir` = depth as-of t1. */
export function periodeDenganDepth(
  deret: ReadonlyArray<TitikDepth>,
  p: Omit<PeriodeDepth, "depthAwal" | "depthAkhir">,
): PeriodeDepth {
  return { ...p, depthAwal: depthAsOf(deret, p.t0), depthAkhir: depthAsOf(deret, p.t1) };
}

/** Respons harga satu periode, dinormalisasi dengan depth AWAL periode itu sendiri. */
export function responsPeriode(p: PeriodeDepth, o: OpsiDepth = OPSI_DEPTH): ResponsPeriode {
  const unknown: string[] = [];
  const dHargaPct = p.hargaAwal !== null && p.hargaAkhir !== null && p.hargaAwal > 0
    ? (p.hargaAkhir / p.hargaAwal - 1) * 100
    : null;
  if (dHargaPct === null) unknown.push("harga awal/akhir periode tidak terbaca");
  if (p.jualUsd === null) unknown.push("tekanan jual UNKNOWN (gap kolektor)");
  else if (p.jualUsd < o.jualMinUsd) unknown.push(`tekanan jual $${Math.round(p.jualUsd)} < $${o.jualMinUsd} (penyebut tidak stabil)`);
  if (p.depthAwal === null) unknown.push("depth pada AWAL periode tidak diketahui — metrik UNKNOWN (bukan 0)");
  const jualPctDepth = p.jualUsd !== null && p.depthAwal !== null && p.depthAwal > 0
    ? (p.jualUsd / p.depthAwal) * 100 : null;
  const perPctDepth = dHargaPct !== null && jualPctDepth !== null && jualPctDepth > 0
    && p.jualUsd !== null && p.jualUsd >= o.jualMinUsd
    ? dHargaPct / jualPctDepth : null;
  return {
    perPctDepth, dHargaPct, jualPctDepth,
    netUsd: p.beliUsd !== null && p.jualUsd !== null ? p.beliUsd - p.jualUsd : null,
    unknown,
  };
}

/** Perubahan LP (%) terbesar yang terlihat: di dalam tiap periode dan antara awal kedua periode. */
export function perubahanLp(kini: PeriodeDepth, sblm: PeriodeDepth): number | null {
  const d = (a: number | null, b: number | null): number | null =>
    a !== null && b !== null && a > 0 ? Math.abs(b / a - 1) * 100 : null;
  const v = [d(sblm.depthAwal, sblm.depthAkhir), d(kini.depthAwal, kini.depthAkhir), d(sblm.depthAwal, kini.depthAwal)]
    .filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
}

/**
 * Bandingkan respons harga dua periode TERTUTUP yang tidak tumpang tindih, masing-masing memakai depth AWAL-nya
 * sendiri. Aturan:
 *   • depth/harga/tekanan salah satu periode tidak terukur     → UNKNOWN (tidak pernah "absorpsi").
 *   • LP berubah > `lpUbahMaksPct` di tengah atau antar periode → TAK_SEBANDING (rasio tetap dihitung untuk
 *     dilaporkan, tetapi TIDAK boleh menjadi gerbang; perubahan kedalaman menyamar sebagai perubahan respons).
 *   • selain itu                                               → SEBANDING.
 * `rasio` hanya sahih bila respons pembanding POSITIF (harga memang turun saat dijual); baseline non-positif
 * berarti "tidak ada tekanan yang perlu diserap", bukan absorpsi.
 */
export function bandingkanDepthAsOf(kini: PeriodeDepth, sblm: PeriodeDepth, o: OpsiDepth = OPSI_DEPTH): BandingDepth {
  const rKini = responsPeriode(kini, o), rSblm = responsPeriode(sblm, o);
  const lpUbahPct = perubahanLp(kini, sblm);
  // tanda mengikuti harga: negatif = harga turun. "Tekanan" = besarnya penurunan → dibalik tandanya.
  const tekanKini = rKini.perPctDepth === null ? null : -rKini.perPctDepth;
  const tekanSblm = rSblm.perPctDepth === null ? null : -rSblm.perPctDepth;
  const rasio = tekanKini !== null && tekanSblm !== null && tekanSblm > 0 ? tekanKini / tekanSblm : null;
  if (tekanKini === null || tekanSblm === null) {
    return {
      status: "UNKNOWN", kini: rKini, sblm: rSblm, rasio, lpUbahPct,
      detail: `respons tidak terukur — kini: ${rKini.unknown.join("; ") || "-"} · sebelumnya: ${rSblm.unknown.join("; ") || "-"}`,
    };
  }
  if (lpUbahPct !== null && lpUbahPct > o.lpUbahMaksPct) {
    return {
      status: "TAK_SEBANDING", kini: rKini, sblm: rSblm, rasio, lpUbahPct,
      detail: `LP berubah ${lpUbahPct.toFixed(0)} % (> ${o.lpUbahMaksPct} %) — dua periode tidak sebanding, rasio ${rasio?.toFixed(2) ?? "?"} hanya dilaporkan`,
    };
  }
  return {
    status: "SEBANDING", kini: rKini, sblm: rSblm, rasio, lpUbahPct,
    detail: `${tekanKini.toFixed(2)} vs ${tekanSblm.toFixed(2)} poin-% per 1 % kedalaman (depth as-of awal periode: `
      + `$${Math.round(kini.depthAwal ?? 0)} vs $${Math.round(sblm.depthAwal ?? 0)})`
      + `${rasio !== null ? ` → rasio ${rasio.toFixed(2)}` : " — baseline tidak positif, rasio tidak sahih"}`
      + ` · beli bersamaan: kini $${Math.round(kini.beliUsd ?? 0)} vs sebelumnya $${Math.round(sblm.beliUsd ?? 0)}`,
  };
}
