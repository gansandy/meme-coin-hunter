import type { TokenFakta } from "../../fakta/fakta.js";
import type { Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, tolak, type HasilGerbang } from "../jenis.js";

// GERBANG 6 — STRUKTUR (chart): tangga = jebakan, bearish = jangan dilawan.
//
// Tanpa candle bot "buta" secara teknikal. Bedakan dua sebab:
//  • pair belum ada / tidak diindeks (Robinhood) → struktural → lanjut dengan
//    bendera BUTA_TEKNIKAL; risikoImbalan menaikkan ambang skor (+penaltiTanpaCandle)
//  • pair ada tapi candle kosong (GeckoTerminal 429) → sementara → TIDAK_TAHU,
//    dicoba lagi; setelah 2× gagal berturut, dianggap struktural supaya token
//    tidak terkunci selamanya.
export function gerbangStruktur(f: TokenFakta, k: Konteks): HasilGerbang {
  const ta = f.ta;
  const bukti = {
    candle: f.candles.length,
    struktur: ta.structure,
    jumlahSupport: ta.supports.length,
    support1Disentuh: ta.supports[0]?.touches ?? null,
    kenaikanDariBasePct: ta.kenaikanDariBasePct === null ? null : Math.round(ta.kenaikanDariBasePct),
    antiKejarPct: k.persona.strategi.antiKejarNaikPct ?? k.cfg.strategi.antiKejarNaikPct,
  };

  if (f.candles.length < 10) {
    // Lajur EARLY: chart memang belum ada — itu bagian dari definisi "early",
    // bukan alasan menunggu. Lanjut buta; yang menjaga adalah gerbang distribusi
    // yang lebih ketat, posisi lebih kecil, TP cepat, dan time stop.
    const strukturalButa = !f.token.pair_address || k.gagalBerturut >= 2 || k.lajur === "EARLY";
    if (!strukturalButa && f.jalur === "PENUH") return tidakTahu("struktur", ["candle"]);
    return lolos("struktur", "Tanpa data chart — masuk buta secara teknikal" + (k.lajur === "EARLY" ? " (lajur early)" : ", ambang skor dinaikkan"), bukti, ["BUTA_TEKNIKAL"], ["candle"]);
  }
  if (ta.grafikTangga) {
    return tolak("struktur", "Grafik tangga — naik mulus tanpa koreksi: satu pembeli banyak wallet menunggu korban untuk exit", bukti, ["GRAFIK_TANGGA"]);
  }
  if (ta.structure === "BEARISH") {
    return tahan("struktur", "Struktur bearish (LH/LL) — jangan lawan struktur, tunggu berbalik", bukti);
  }
  return lolos(
    "struktur",
    `${ta.structure}, ${ta.supports.length} support${ta.kenaikanDariBasePct !== null ? `, harga ${Math.round(ta.kenaikanDariBasePct)}% di atas base` : ""}`,
    bukti,
  );
}
