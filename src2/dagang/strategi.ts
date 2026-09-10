import { getConfig, type Config } from "../config.js";
import type { TaResult } from "../keputusan/ta.js";
import { estimasiBiayaPulangPergi } from "./biaya.js";

export type StrategiConfig = Config["strategi"];

// Mesin strategi: mengubah support S1/S2/S3 + config user menjadi rencana ladder.
// Perilaku yang diminta user: "masuk 20% dulu, sisanya menunggu penurunan di support."

export interface PlanRung {
  label: string; // "LADDER_1", "SUPPORT_S1", ...
  tipe: "market" | "limit";
  targetPrice: number | null; // null untuk market
  usdAmount: number;
  diskonPct: number | null; // % di bawah harga saat rencana dibuat
}

export interface PlanTp {
  naikPct: number;
  jualPorsi: number;
}

export interface TradePlan {
  capitalUsd: number;
  rungs: PlanRung[];
  slPct: number;
  slStrukturalPrice: number | null;
  tps: PlanTp[];
  trailingPct: number | null;
  expiresAtMs: number;
  hargaSaatRencana: number;
  catatan: string[];
  biaya?: import("./biaya.js").EstimasiBiaya;
}

/**
 * LADDER ADAPTIF — gabungkan rung yang lebih kecil dari `minRungUsd`.
 * Alasan (riset biaya): tiap transaksi menanggung biaya tetap (priority fee +
 * tip ≈ $0,21). Pada posisi $20, memecah jadi 3 rung membuat biaya tetap
 * menjadi 4,5% per rung — ladder justru merugikan. Pada posisi besar, ladder
 * tetap jalan penuh.
 */
function gabungRungKecil(
  rungs: PlanRung[],
  minRungUsd: number,
  capitalUsd: number,
  catatan: string[],
): PlanRung[] {
  if (minRungUsd <= 0 || rungs.length === 0) return rungs;
  const kecil = rungs.filter((r) => r.usdAmount < minRungUsd);
  if (kecil.length === 0) return rungs;

  const totalUsd = rungs.reduce((s, r) => s + r.usdAmount, 0);
  // Kalau seluruh modal pun tidak cukup untuk dua rung wajar → SATU entry penuh.
  if (totalUsd < minRungUsd * 2) {
    // PENTING: pakai MODAL POSISI PENUH, bukan sisa porsi ladder. Ukuran posisi
    // sudah dihitung dari risiko (risiko ÷ SL%) dengan asumsi terpasang penuh;
    // memasang sebagian membuat risiko meleset DAN biaya tetap membengkak
    // relatif terhadap nominal yang kecil.
    const utama = rungs[0]!;
    catatan.push(
      `💡 Ladder digabung jadi 1 entry penuh $${capitalUsd.toFixed(2)}: rung terpisah akan di bawah $${minRungUsd} dan biaya tetap (~$0,21/transaksi) memakan terlalu besar. Pada posisi kecil, sekali beli jauh lebih murah.`,
    );
    return [{ ...utama, usdAmount: Math.round(capitalUsd * 100) / 100 }];
  }

  // Modal cukup untuk beberapa rung: gabungkan yang kecil ke rung tetangga
  const hasil: PlanRung[] = [];
  let tertunda = 0;
  for (const r of rungs) {
    const nilai = r.usdAmount + tertunda;
    if (nilai < minRungUsd) {
      tertunda = nilai; // tunda, gabungkan ke rung berikutnya
      continue;
    }
    hasil.push({ ...r, usdAmount: Math.round(nilai * 100) / 100 });
    tertunda = 0;
  }
  if (tertunda > 0 && hasil.length > 0) {
    const terakhir = hasil[hasil.length - 1]!;
    terakhir.usdAmount = Math.round((terakhir.usdAmount + tertunda) * 100) / 100;
  }
  if (hasil.length < rungs.length) {
    catatan.push(
      `💡 Ladder disederhanakan ${rungs.length} → ${hasil.length} rung (minimum $${minRungUsd}/rung) untuk menekan biaya tetap per transaksi.`,
    );
  }
  return hasil.length > 0 ? hasil : rungs;
}

export function buildPlan(
  currentPrice: number,
  ta: TaResult,
  capitalUsd: number,
  override?: Partial<StrategiConfig>,
  likuiditasUsd?: number | null,
  chain?: string | null, // 10 Sep 2026: biaya tetap per chain (kosong = Solana/lama)
): TradePlan {
  const cfg = getConfig();
  const s: StrategiConfig = { ...cfg.strategi, ...override };
  const rungs: PlanRung[] = [];
  const catatan: string[] = [];

  // REM ANTI-KEJAR (prinsip user: "entry pakai teknikal saat koreksi di support,
  // jangan langsung ape"). Kalau harga sudah lari > X% dari base-nya, porsi market
  // TIDAK dibeli di harga sekarang — dialihkan ke order support pertama di bawah.
  const kenaikan = ta.kenaikanDariBasePct;
  const terlaluKejar = kenaikan !== null && kenaikan > s.antiKejarNaikPct;
  let porsiDialihkan = 0;
  if (terlaluKejar) {
    catatan.push(
      `⚠️ Harga sudah naik ${kenaikan!.toFixed(0)}% dari base (> ${s.antiKejarNaikPct}%) — porsi market TIDAK dibeli sekarang, dialihkan ke support (anti-kejar).`,
    );
  }

  // NORMALISASI PORSI LADDER: ukuran posisi sudah dihitung dari risiko (risiko ÷ SL%)
  // dengan asumsi terpasang PENUH. Porsi ladder dari config (mis. 10/10/20 = 40%)
  // hanya menyatakan PERBANDINGAN antar-rung, bukan porsi modal kerja. Karena itu
  // dinormalkan agar totalnya 100% dari ukuran posisi — perbandingannya tetap 1:1:2.
  const totalPorsi = s.ladder.reduce((sum, r) => sum + r.porsi, 0);
  const ladderNorm = totalPorsi > 0 && Math.abs(totalPorsi - 1) > 0.001
    ? s.ladder.map((r) => ({ ...r, porsi: r.porsi / totalPorsi }))
    : s.ladder;

  let sisaPorsi = 0;
  for (const rung of ladderNorm) {
    if (rung.tipe === "market") {
      if (terlaluKejar) {
        porsiDialihkan += rung.porsi;
        continue;
      }
      rungs.push({
        label: `LADDER_${rungs.length + 1}`,
        tipe: "market",
        targetPrice: null,
        usdAmount: round2(capitalUsd * rung.porsi),
        diskonPct: null,
      });
      continue;
    }
    // rung support — "support biasanya ditembus 1 level": pakai level lebih dalam + undercut
    const level = rung.level ?? 1;
    const efektifIdx = level - 1 + s.offsetSupportLevel;
    const support = ta.supports[efektifIdx];
    if (!support) {
      if (!rung.opsional) {
        catatan.push(
          `Support S${level}${s.offsetSupportLevel > 0 ? ` (+${s.offsetSupportLevel} level lebih dalam)` : ""} tidak terdeteksi — porsi ${(rung.porsi * 100).toFixed(0)}% disimpan sebagai cadangan.`,
        );
      }
      sisaPorsi += rung.porsi;
      continue;
    }
    const targetPrice = support.price * (1 - s.undercutSupportPct / 100);
    const diskon = ((currentPrice - targetPrice) / currentPrice) * 100;
    if (diskon < s.supportMinDiskonPct || diskon > s.supportMaxDiskonPct) {
      catatan.push(
        `S${level} efektif (${diskon.toFixed(1)}% di bawah harga) di luar rentang ${s.supportMinDiskonPct}–${s.supportMaxDiskonPct}% — porsi disimpan.`,
      );
      sisaPorsi += rung.porsi;
      continue;
    }
    rungs.push({
      label: `SUPPORT_S${level}`,
      tipe: "limit",
      targetPrice,
      usdAmount: round2(capitalUsd * rung.porsi),
      diskonPct: round2(diskon),
    });
    if (s.offsetSupportLevel > 0 || s.undercutSupportPct > 0) {
      catatan.push(
        `Rung S${level} dipasang ${s.offsetSupportLevel > 0 ? `${s.offsetSupportLevel} level lebih dalam` : ""}${s.offsetSupportLevel > 0 && s.undercutSupportPct > 0 ? " + " : ""}${s.undercutSupportPct > 0 ? `${s.undercutSupportPct}% di bawah support` : ""} (antisipasi support jebol).`,
      );
    }
  }

  // Porsi market yang dialihkan (anti-kejar) menumpang ke rung support PERTAMA;
  // kalau tidak ada support valid, porsi itu disimpan sebagai cadangan.
  if (porsiDialihkan > 0) {
    const firstLimit = rungs.find((r) => r.tipe === "limit");
    if (firstLimit) {
      firstLimit.usdAmount = round2(firstLimit.usdAmount + capitalUsd * porsiDialihkan);
      catatan.push(
        `Porsi market ${(porsiDialihkan * 100).toFixed(0)}% dititipkan ke ${firstLimit.label} @ ${firstLimit.targetPrice?.toPrecision(4)}.`,
      );
    } else {
      sisaPorsi += porsiDialihkan;
    }
  }

  if (sisaPorsi > 0) {
    catatan.push(`Total ${(sisaPorsi * 100).toFixed(0)}% modal tidak dipasang (jaga-jaga, tidak dikejar).`);
  }

  // --- LADDER ADAPTIF: gabungkan rung yang terlalu kecil (hemat biaya tetap) ---
  const rungsFinal = gabungRungKecil(rungs, s.minRungUsd, capitalUsd, catatan);

  // SL struktural: sedikit di bawah support terdalam yang dipakai (level invalidasi)
  let slStrukturalPrice: number | null = null;
  if (s.stopLossStruktural) {
    const deepest = rungsFinal.filter((r) => r.tipe === "limit").sort((a, b) => (a.targetPrice! - b.targetPrice!))[0];
    const refSupport = deepest?.targetPrice ?? ta.supports[0]?.price ?? null;
    if (refSupport !== null) slStrukturalPrice = refSupport * 0.92; // 8% di bawah support = jebol
  }

  // --- ESTIMASI BIAYA PULANG-PERGI (prinsip O2: cek exit SEBELUM beli) ---
  const modalTerpasang = rungsFinal.reduce((sum, r) => sum + r.usdAmount, 0);
  const tps = s.takeProfit.map((tp) => ({ naikPct: tp.naikPct, jualPorsi: tp.jualPorsi }));
  const jumlahJual = Math.max(1, tps.length + (tps.reduce((a, t) => a + t.jualPorsi, 0) < 0.999 ? 1 : 0));
  const biaya = estimasiBiayaPulangPergi(
    modalTerpasang > 0 ? modalTerpasang : capitalUsd,
    likuiditasUsd ?? null,
    rungsFinal.length,
    jumlahJual,
    chain,
  );
  catatan.push(
    `💸 Biaya pulang-pergi ~${biaya.biayaPct}% ($${biaya.biayaUsd}) → harus naik +${biaya.breakevenPct}% hanya untuk balik modal.`,
  );

  return {
    capitalUsd,
    rungs: rungsFinal,
    slPct: s.stopLossPct,
    slStrukturalPrice,
    tps,
    trailingPct: s.trailingStopPct,
    expiresAtMs: Date.now() + s.kedaluwarsaLadderJam * 3_600_000,
    hargaSaatRencana: currentPrice,
    catatan,
    biaya,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
