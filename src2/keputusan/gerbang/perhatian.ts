import type { TokenFakta } from "../../fakta/fakta.js";
import { angka, pct, type Konteks } from "../konteks.js";
import { lolos, type Bendera, type HasilGerbang } from "../jenis.js";
import { bacaCallSmartMoney } from "../../belajar/callSmartMoney.js";
import { bacaFase, terlambat } from "../../belajar/sinyal.js";
import { kemiripanGuru } from "../../belajar/guru.js";

// GERBANG 7 — PERHATIAN (narasi / sosial / call / kemiripan dengan pemenang)
// HANYA KONFIRMASI. Tidak pernah menolak, tidak pernah meloloskan sendirian —
// bobotnya di skor sengaja kecil: "social emang seharusnya jadi confirmation,
// bukan sumber utama signal". Tiga sumber konfirmasi:
//   • narasi/meta panas (kata kunci & kategori)
//   • CALL SMART MONEY — alert Fomo/copyfomo yang diteruskan user ke bot
//   • MIRIP GURU — profil lepas landas menyerupai pemenang di tab Guru:
//     "menyerupai fase awal $HeeHaw sebelum crowd masuk", bukan "bakal naik"
export function gerbangPerhatian(f: TokenFakta, _k: Konteks): HasilGerbang {
  const n = f.narasi;
  const bendera: Bendera[] = [];
  const bagian: string[] = [];
  const bukti: Record<string, string | number | boolean | null> = { boost: n.boost, cocok: n.cocok.join(", ") || null };

  if (n.cocok.length > 0) bagian.push(`narasi ${n.cocok.join(", ")} (+${n.boost})`);

  const call = bacaCallSmartMoney(f.token.id);
  if (call) {
    const menit = Math.round((Date.now() - call.pada) / 60_000);
    bukti.callOleh = call.oleh;
    bukti.callMenitLalu = menit;
    if (call.sumber === "gmgn-signal") {
      // Uji coba: sinyal resmi GMGN dicatat dengan bendera sendiri (tanpa bonus skor)
      // supaya hasilnya bisa dibandingkan dengan call yang diteruskan user.
      bendera.push("SINYAL_GMGN");
      bukti.sinyalJenis = call.jenis ?? null;
      bagian.push(`sinyal GMGN${call.oleh ? ` (${call.oleh})` : ""} ${menit} menit lalu`);
    } else if (call.sumber === "runner") {
      // Runner sendiri (belajar/runner.ts): lonjakan volume/harga/holder vs baseline token
      bendera.push("SINYAL_RUNNER");
      bagian.push(`runner sendiri${call.oleh ? ` (${call.oleh})` : ""} ${menit} menit lalu`);
    } else if (call.sumber === "hood") {
      // HOOD INTEL (Robinhood): runner / smart-feed / alert mereka — bendera sendiri, tanpa bonus,
      // supaya edge-nya terukur sebelum dipercaya.
      bendera.push("SINYAL_HOOD");
      bukti.sinyalJenis = call.jenis ?? null;
      bagian.push(`sinyal HOOD${call.oleh ? ` (${call.oleh})` : ""} ${menit} menit lalu`);
    } else {
      bendera.push("CALL_SMART_MONEY");
      bagian.push(`call smart money${call.oleh ? ` oleh ${call.oleh}` : ""} ${menit} menit lalu`);
    }
  }

  // "Is it too late already?" (kerangka user 4 Sep 2026): fase token & cek terlambat dari buku sinyal
  const fase = bacaFase(f.token.id);
  if (fase) {
    bukti.fase = fase.fase;
    bukti.sinyalPertama = fase.pertama.sumber;
    bukti.menitSejakSinyalPertama = Math.round((Date.now() - fase.pertama.pada) / 60_000);
    const late = terlambat(f.token.id);
    bukti.kaliSejakSinyalPertama = late.kaliSejakPertama === null ? null : Math.round(late.kaliSejakPertama * 100) / 100;
    if (late.ya) {
      bendera.push("TERLAMBAT");
      bagian.push(`⚠️ mungkin terlambat: ${late.alasan}`);
    } else {
      bagian.push(`fase ${fase.fase} (${bukti.menitSejakSinyalPertama} mnt sejak ${fase.pertama.sumber})`);
    }
  }

  const mirip = kemiripanGuru({
    mcapUsd: f.token.mcap_usd,
    umurJam: f.umurMenit === null ? null : f.umurMenit / 60,
    smartMoney: angka(f.gmgnJson.smartDegenCount) ?? f.gmgn?.smartMoneyCount ?? null,
    kol: angka(f.gmgnJson.kolCount) ?? angka(f.gmgnJson.renownedCount) ?? f.gmgn?.kolCount ?? null,
    bundlePct: pct(f.gmgnJson.bundlerRate),
  });
  if (mirip) {
    bukti.miripGuru = mirip.symbol;
    bukti.miripGuruPct = mirip.skor;
    bukti.miripRincian = mirip.rincian;
    if (mirip.skor >= 70) {
      bendera.push("MIRIP_GURU");
      bagian.push(`menyerupai fase awal $${mirip.symbol} (${mirip.skor}%${mirip.perkalianGuru ? `, guru itu lalu ${mirip.perkalianGuru.toFixed(0)}×` : ""})`);
    }
  }

  if (bagian.length === 0) return lolos("perhatian", "Tidak ada konfirmasi sosial — netral (perhatian hanya konfirmasi)", bukti, bendera);
  return lolos("perhatian", bagian.join(" · "), bukti, bendera);
}
