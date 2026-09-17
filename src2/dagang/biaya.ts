import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";

// MESIN BIAYA EKSEKUSI — menghitung ongkos pulang-pergi SEBELUM entry.
//
// Prinsip O2 user: "Pertanyaan pertama bukan 'bisa naik berapa', tapi 'kalau saya
// salah, apakah saya masih bisa keluar?'" — dan pada posisi $20, beberapa persen
// biaya eksekusi berdampak besar pada PnL.
//
// Angka default berasal dari riset sumber primer (Solana docs, Jito tip API,
// Jupiter docs, pump.fun help center, GMGN docs), diverifikasi Agustus 2026:
//   • fee bot 1%/leg, fee pool pump.fun/PumpSwap 1,25% di mcap kecil
//   • priority fee + Jito tip default bot 0,001 SOL masing-masing (~$0,103)
//     — ini 100–500× harga jaringan sesungguhnya, dan pada $20 jadi biaya
//     terkendali terbesar
//   • sewa akun token (ATA) $0,209 — REFUNDABLE penuh saat akun ditutup
//   • price impact di $20 hampir nol (0,2% di pool $20rb) — bukan masalah utama

/**
 * BIAYA TETAP PER TRANSAKSI PER CHAIN (10 Sep 2026).
 * Dulu semua chain memakai angka Solana (priority + Jito tip + base ≈ $0,207/tx) → BSC
 * dilebihkan ~15× (gas nyata BSC median $0,014/tx dari live_trades). Sekarang:
 *   • chain ada di paper.biayaTetapPerTxUsd dan nilainya angka → pakai angka itu
 *   • null / chain tak dikenal / chain kosong → jumlah priority + jito + base (perilaku lama)
 * Solana default null → hasil Solana TIDAK berubah.
 */
export function biayaTetapPerTxUsd(chain?: string | null): number {
  const p = getConfig().paper;
  const lama = p.priorityFeeUsd + p.jitoTipUsd + p.baseFeeUsd;
  const c = (chain ?? "").toLowerCase();
  const tabel = p.biayaTetapPerTxUsd as Record<string, number | null | undefined>;
  const v = c ? tabel[c] : undefined;
  return typeof v === "number" ? v : lama;
}

/**
 * FEE PERSEN SATU LEG (fee pool + fee GMGN). Dipindah ke sini 18 Sep 2026 supaya `rekeningPaper` bisa
 * menghitung ulang biaya pada UKURAN REKENING tanpa bergantung pada `eksekutorPaper` (cegah impor melingkar).
 * ARC: fee LP pool dibaca dari radar (`arc_pool.fee_ppm`, 5–92 % ada), bukan 1 % rata.
 */
export function feeTotalPct(token?: { chain?: string | null; pair_address?: string | null } | null): number {
  const p = getConfig().paper;
  if (token?.chain === "arc" && token.pair_address) {
    try {
      const r = getDb().prepare("SELECT fee_ppm FROM arc_pool WHERE id = ?").get(token.pair_address.toLowerCase()) as { fee_ppm: number | null } | undefined;
      if (r && r.fee_ppm !== null) return r.fee_ppm / 10_000 + p.feeGmgnPct;
    } catch { /* tabel belum ada */ }
  }
  return p.feeDexPct + p.feeGmgnPct;
}

/** Sewa akun token (ATA) hanya ada di Solana; chain EVM (bsc/robinhood/base) = 0. */
export function sewaAkunTokenUsd(chain?: string | null): number {
  const c = (chain ?? "solana").toLowerCase();
  return c === "solana" ? getConfig().paper.sewaAkunTokenUsd : 0;
}

export interface RincianBiaya {
  label: string;
  usd: number;
  catatan?: string;
}

export interface EstimasiBiaya {
  biayaUsd: number;
  biayaPct: number; // terhadap modal posisi
  breakevenPct: number; // kenaikan harga yang dibutuhkan hanya untuk balik modal
  layak: boolean;
  alasanTidakLayak: string | null;
  rincian: RincianBiaya[];
}

/** Price impact satu leg untuk AMM produk-konstan. Riset: cost = d / (x + d), x = L/2. */
export function priceImpactPct(orderUsd: number, likuiditasUsd: number | null): number {
  const cfg = getConfig();
  if (!likuiditasUsd || likuiditasUsd <= 0) return cfg.paper.maxPriceImpactPct;
  const cadanganKuotasi = likuiditasUsd / 2;
  const impact = (orderUsd / (cadanganKuotasi + orderUsd)) * 100;
  return Math.min(impact, cfg.paper.maxPriceImpactPct);
}

/**
 * Estimasi biaya pulang-pergi (beli + jual) untuk sebuah rencana posisi.
 * @param posisiUsd total modal yang akan dibelanjakan
 * @param likuiditasUsd likuiditas pool token
 * @param jumlahBeli berapa transaksi pembelian (rung ladder)
 * @param jumlahJual berapa transaksi penjualan (tingkat TP + sisa)
 * @param chain chain token (10 Sep 2026: biaya tetap & sewa ATA per chain; kosong = Solana/lama)
 */
export function estimasiBiayaPulangPergi(
  posisiUsd: number,
  likuiditasUsd: number | null,
  jumlahBeli: number,
  jumlahJual: number,
  chain?: string | null,
): EstimasiBiaya {
  const p = getConfig().paper;
  const rincian: RincianBiaya[] = [];

  const feePersenPerLeg = p.feeDexPct + p.feeGmgnPct;
  const tetapPerTx = biayaTetapPerTxUsd(chain);

  // --- Sisi beli ---
  const perBeli = posisiUsd / Math.max(jumlahBeli, 1);
  const impactBeli = priceImpactPct(perBeli, likuiditasUsd);
  const feeBeli = (posisiUsd * feePersenPerLeg) / 100;
  const slipBeli = (posisiUsd * (p.slippageDasarPct + impactBeli)) / 100;
  const tetapBeli = tetapPerTx * jumlahBeli;

  // --- Sisi jual (diperkirakan pada nilai posisi yang sama) ---
  const perJual = posisiUsd / Math.max(jumlahJual, 1);
  const impactJual = priceImpactPct(perJual, likuiditasUsd);
  const feeJual = (posisiUsd * feePersenPerLeg) / 100;
  const slipJual = (posisiUsd * (p.slippageDasarPct + impactJual)) / 100;
  const tetapJual = tetapPerTx * jumlahJual;

  // --- Sewa akun token: dibayar sekali, dikembalikan penuh bila akun ditutup ---
  const sewaBersih = p.klaimSewaAkun ? 0 : sewaAkunTokenUsd(chain);

  rincian.push(
    { label: `Fee platform + DEX (${feePersenPerLeg}% × 2 leg)`, usd: feeBeli + feeJual },
    {
      label: `Biaya tetap (${chain ? `gas ${chain}` : "priority fee + tip"}) × ${jumlahBeli + jumlahJual} transaksi`,
      usd: tetapBeli + tetapJual,
      catatan:
        tetapPerTx > 0.05
          ? "pakai setelan bawaan bot — bisa ditekan drastis di setelan bot Anda"
          : undefined,
    },
    { label: "Slippage + price impact", usd: slipBeli + slipJual },
    {
      label: "Sewa akun token",
      usd: sewaBersih,
      catatan: p.klaimSewaAkun ? "diklaim kembali setelah jual habis" : "TIDAK diklaim — terbuang",
    },
  );

  const biayaUsd = feeBeli + feeJual + tetapBeli + tetapJual + slipBeli + slipJual + sewaBersih;
  const biayaPct = posisiUsd > 0 ? (biayaUsd / posisiUsd) * 100 : 100;
  // Untuk balik modal: harga harus naik sehingga nilai setelah biaya = modal awal
  const breakevenPct = biayaPct >= 100 ? Infinity : (1 / (1 - biayaPct / 100) - 1) * 100;

  const batas = p.batasBiayaPulangPergiPct;
  const layak = biayaPct <= batas;

  return {
    biayaUsd: Math.round(biayaUsd * 1000) / 1000,
    biayaPct: Math.round(biayaPct * 100) / 100,
    breakevenPct: Math.round(breakevenPct * 100) / 100,
    layak,
    alasanTidakLayak: layak
      ? null
      : `Biaya pulang-pergi ${biayaPct.toFixed(1)}% melebihi batas ${batas}% — harus naik ${breakevenPct.toFixed(1)}% hanya untuk balik modal`,
    rincian,
  };
}

/**
 * Ukuran posisi minimum agar biaya TETAP (tidak menyusut dengan size) tetap wajar.
 * Riset: pada setelan bawaan bot, biaya tetap $0,41/putaran → posisi $41 agar 1%.
 */
export function ukuranMinimumWajar(dragMaksPct = 2, chain?: string | null): number {
  const p = getConfig().paper;
  const tetapPerPutaran = biayaTetapPerTxUsd(chain) * 2 +
    (p.klaimSewaAkun ? 0 : sewaAkunTokenUsd(chain));
  if (dragMaksPct <= 0) return 0;
  return Math.ceil((tetapPerPutaran / dragMaksPct) * 100);
}
