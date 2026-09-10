import type { TokenFakta } from "../../fakta/fakta.js";
import type { Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, type HasilGerbang } from "../jenis.js";
import { estimasiBiayaPulangPergi } from "../../dagang/biaya.js";
import { hitungUkuranPosisi } from "../../dagang/sizing.js";

// GERBANG 2 — EKSEKUSI (prinsip O2 user: cek ongkos & jalan keluar SEBELUM beli)
// Berapa biaya pulang-pergi pada ukuran posisi kita, dan apakah likuiditasnya
// cukup untuk keluar. Dihitung untuk satu kali beli + satu kali jual (ladder
// adaptif menggabungkan rung kecil, jadi ini taksiran paling optimis yang wajar).
export function gerbangEksekusi(f: TokenFakta, k: Konteks): HasilGerbang {
  const liq = f.token.liquidity_usd;
  if (liq === null) return tidakTahu("eksekusi", ["likuiditas"]);

  const sizing = hitungUkuranPosisi();
  if (!sizing.layak) {
    return tahan("eksekusi", sizing.alasan, { modalKerjaUsd: k.cfg.sizing.modalKerjaUsd });
  }
  const est = estimasiBiayaPulangPergi(sizing.usd, liq, 1, 1, f.token.chain); // 10 Sep 2026: biaya tetap per chain
  const bukti = {
    posisiUsd: Math.round(sizing.usd * 100) / 100,
    likuiditasUsd: Math.round(liq),
    biayaUsd: Math.round(est.biayaUsd * 100) / 100,
    biayaPct: Math.round(est.biayaPct * 10) / 10,
    breakevenPct: Math.round(est.breakevenPct * 10) / 10,
    batasBiayaPct: k.cfg.paper.batasBiayaPulangPergiPct,
  };
  if (!est.layak) {
    return tahan("eksekusi", est.alasanTidakLayak ?? `Biaya pulang-pergi ${bukti.biayaPct}% melebihi batas`, bukti);
  }
  return lolos(
    "eksekusi",
    `Biaya pulang-pergi ~${bukti.biayaPct}% ($${bukti.biayaUsd}) pada posisi $${bukti.posisiUsd} — butuh +${bukti.breakevenPct}% untuk BEP`,
    bukti,
  );
}
