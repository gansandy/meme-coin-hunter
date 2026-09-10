import type { TokenFakta } from "../../fakta/fakta.js";
import type { Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, type Bendera, type HasilGerbang } from "../jenis.js";
import type { ScoreResult } from "../skor.js";
import { buildPlan, type StrategiConfig, type TradePlan } from "../../dagang/strategi.js";
import { hitungUkuranPosisi } from "../../dagang/sizing.js";
import { syaratJalurC } from "../jalurC.js";

// GERBANG 9 — RISIKO / IMBALAN
// Skor ≥ ambang (dinaikkan bila buta teknikal), dasar skor cukup lengkap,
// rencana entry bisa dipasang (anti-kejar), ukuran posisi layak, biaya wajar.
// Mengembalikan rencana entry bila LOLOS.
export type HasilRisikoImbalan = HasilGerbang & { plan: TradePlan | null };

export function gerbangRisikoImbalan(
  f: TokenFakta,
  k: Konteks,
  skor: ScoreResult,
  bendera: Bendera[],
): HasilRisikoImbalan {
  const cfg = k.cfg;
  const sc = k.sc;
  const buta = bendera.includes("BUTA_TEKNIKAL");
  const early = k.lajur === "EARLY";
  // Lajur early punya ambang sendiri dan TIDAK dikenai penalti tanpa candle —
  // ketiadaan chart sudah dibayar lewat posisi setengah, TP cepat, dan time stop.
  const jalurC = early && syaratJalurC(f, k);
  const dasarAmbang = early
    ? (jalurC ? Math.min(cfg.earlyCall.skorMinimum, cfg.ujiEarly.skorMinC) : cfg.earlyCall.skorMinimum)
    : (k.persona.ambangSkor ?? sc.skorMinimum);
  const ambang = buta && !early ? dasarAmbang + cfg.screener.penaltiTanpaCandle : dasarAmbang;
  const bukti: Record<string, string | number | boolean | null> = {
    skor: skor.score,
    ambang,
    dasarSkorPct: skor.bobotTerpakaiPct,
    butaTeknikal: buta,
    jalurC,
  };

  // Dasar skor terlalu tipis = kita belum tahu, bukan tokennya jelek
  if (skor.bobotTerpakaiPct < 50) {
    return { ...tidakTahu("risikoImbalan", ["dasar skor (hanya " + skor.bobotTerpakaiPct + "% bobot punya data)"]), plan: null };
  }
  if (skor.score < ambang) {
    return {
      ...tahan("risikoImbalan", `Skor ${skor.score}/100 di bawah ambang ${ambang}${buta && !early ? " (ambang dinaikkan: tanpa data chart)" : jalurC ? " (ambang jalur C)" : early ? " (ambang lajur early)" : ""}`, bukti),
      plan: null,
    };
  }

  const price = f.ta.lastPrice ?? f.token.price_usd;
  if (!price || price <= 0) return { ...tidakTahu("risikoImbalan", ["harga"]), plan: null };

  const sizing = hitungUkuranPosisi();
  if (!sizing.layak) return { ...tahan("risikoImbalan", sizing.alasan, bukti), plan: null };
  let modalUsd = early ? sizing.usd * cfg.earlyCall.porsiModal : sizing.usd;
  if (early) bukti.porsiEarly = cfg.earlyCall.porsiModal;
  // Ukuran mengikuti kualitas bukti (skor): bukti lemah → posisi kecil.
  const sb = cfg.skalaBukti;
  if (sb.aktif) {
    const porsi = skor.score >= sb.skorPenuh ? 1 : skor.score >= sb.skorSedang ? sb.porsiSedang : sb.porsiKecil;
    modalUsd *= porsi;
    bukti.porsiBukti = porsi;
  }
  bukti.posisiUsd = Math.round(modalUsd * 100) / 100;

  // Gaya entry mengikuti persona; aturan user untuk kasus khusus:
  //  • bundler lumayan tinggi → di TP jual SEMUA (tanpa moonbag)
  //  • ikut wallet FLIPPER → TP cepat sebelum dia buang
  const override: Partial<StrategiConfig> = { ...k.persona.strategi };
  const bundlerModerat = bendera.includes("BUNDLE_TINGGI");
  if (bundlerModerat && cfg.strategi.jualHabisJikaBundler) {
    override.takeProfit = [{ naikPct: 100, jualPorsi: 1 }];
    override.trailingStopPct = null;
  }
  const adaFlipper = f.walletPantau.some((w) => w.gaya === "FLIPPER") && bendera.includes("WALLET_PANTAUAN_PEGANG");
  if (adaFlipper) {
    override.takeProfit = [{ naikPct: cfg.walletPantau.tpIkutFlipperPct, jualPorsi: 1 }];
    override.trailingStopPct = null;
    override.antiKejarNaikPct = 25;
  }
  if (early) {
    // Early = ikut running-nya wallet pintar: TP cepat jual semua, tanpa moonbag,
    // anti-kejar dilonggarkan (token muda memang bergerak), time stop di posisi.
    override.takeProfit = [{ naikPct: cfg.earlyCall.tpPct, jualPorsi: 1 }];
    override.trailingStopPct = null;
    override.antiKejarNaikPct = Math.max(override.antiKejarNaikPct ?? cfg.strategi.antiKejarNaikPct, 60);
  }
  const plan = buildPlan(price, f.ta, modalUsd, override, f.token.liquidity_usd, f.token.chain);
  if (early) {
    plan.catatan.unshift(
      `⚡ EARLY CALL — RISIKO TINGGI: token ${Math.round(f.umurMenit ?? 0)} menit, chart ${f.candles.length >= 10 ? "tipis" : "belum ada"}. ` +
        `Posisi ${Math.round(cfg.earlyCall.porsiModal * 100)}% dari normal, TP +${cfg.earlyCall.tpPct}% jual semua, time stop ${cfg.earlyCall.timeStopMenit} menit bila belum naik ${cfg.earlyCall.timeStopMinNaikPct}%.`,
    );
  }
  if (bundlerModerat && cfg.strategi.jualHabisJikaBundler) {
    plan.catatan.push("⚠️ Bundler lumayan tinggi → TP jual SEMUA di +100%, tanpa moonbag (rawan rug ke depan).");
  }
  if (adaFlipper) {
    plan.catatan.push(`⚡ Ikut wallet FLIPPER → TP cepat +${cfg.walletPantau.tpIkutFlipperPct}% jual semua (jangan keduluan dia).`);
  }
  if (plan.biaya) {
    bukti.biayaPct = plan.biaya.biayaPct;
    bukti.breakevenPct = plan.biaya.breakevenPct;
    // Lajur early: posisi setengah di pool muda → biaya tetap jadi porsi besar
    // ($CAT9 skor 80 tertahan di 10,0% vs batas 10%). TP early +30% masih menyisakan
    // ekspektasi positif sampai batas biaya yang sedikit lebih longgar.
    const batasBiaya = early ? cfg.earlyCall.batasBiayaPct : cfg.paper.batasBiayaPulangPergiPct;
    bukti.batasBiayaPct = batasBiaya;
    if (plan.biaya.biayaPct > batasBiaya) {
      return {
        ...tahan("risikoImbalan", `Biaya pulang-pergi ${plan.biaya.biayaPct.toFixed(1)}% melebihi batas ${batasBiaya}%${early ? " (early)" : ""} — harus naik ${plan.biaya.breakevenPct.toFixed(1)}% hanya untuk balik modal`, bukti),
        plan: null,
      };
    }
  }
  if (plan.rungs.length === 0) {
    return {
      ...tahan("risikoImbalan", `Harga sudah lari ${f.ta.kenaikanDariBasePct?.toFixed(0) ?? "?"}% dari base — tidak ada order yang bisa dipasang, menunggu koreksi ke support (anti-kejar)`, bukti),
      plan: null,
    };
  }
  bukti.rung = plan.rungs.length;
  bukti.slPct = plan.slPct;
  return {
    ...lolos("risikoImbalan", `Skor ${skor.score} ≥ ${ambang}; ${plan.rungs.length} rung, SL -${plan.slPct}%, posisi $${bukti.posisiUsd}`, bukti),
    plan,
  };
}
