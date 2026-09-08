import type { TokenFakta } from "../../fakta/fakta.js";
import type { Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, type HasilGerbang } from "../jenis.js";
import { getMaxSnapshotMcap } from "../../db/repos.js";
import { bacaCallSmartMoney } from "../../belajar/callSmartMoney.js";

// GERBANG 1 — SYARAT PASAR
// Likuiditas, volume 1 jam, umur, MCAP. Gagal di sini BUKAN bahaya — token tetap
// dinilai (jalur hemat) dan dipantau, hanya belum boleh jadi sinyal. Data yang
// hilang (vol1h dari feed GMGN, umur tanpa pair_created_at) = TIDAK_TAHU.
export function gerbangSyaratPasar(f: TokenFakta, k: Konteks): HasilGerbang {
  const t = f.token;
  const s = k.sc;
  const liq = t.liquidity_usd;
  const vol1h = t.vol1h_usd;
  const mcap = t.mcap_usd;
  const bukti = {
    likuiditasUsd: liq, vol1hUsd: vol1h, mcapUsd: mcap, umurMenit: f.umurMenit === null ? null : Math.round(f.umurMenit),
    syaratLikuiditas: s.likuiditasMinUsd, syaratVol1h: s.volume1JamMinUsd, syaratUmurMenit: s.umurMinMenit,
  };

  const hilang: string[] = [];
  if (liq === null) hilang.push("likuiditas");
  if (vol1h === null) hilang.push("vol1h");
  if (mcap === null) hilang.push("mcap");
  if (f.umurMenit === null) hilang.push("umur");
  if (hilang.length > 0) return tidakTahu("syaratPasar", hilang);

  const alasan: string[] = [];
  if (k.lajur === "EARLY") {
    // LAJUR EARLY: umur minimum dilepas (justru harus muda), syarat likuiditas &
    // volume lebih longgar — token 30 menit belum sempat menumpuk keduanya.
    const e = k.cfg.earlyCall;
    // Jalur varian C (uji, user 3 Sep): token < $10k dengan smart money ≥ 3 memakai lantai
    // MCAP/likuiditas yang lebih rendah — di bawah $10k token biasanya masih di kurva
    // launchpad (MCAP ~$3k, likuiditas ~$6k) dan lantai early biasa menahan semuanya.
    const u = k.cfg.ujiEarly;
    const smartC = Number(f.gmgnJson.smartDegenCount ?? f.gmgn?.smartMoneyCount ?? 0);
    const jalurC = u.aktif && u.apedUnderMcapUsd > 0 && mcap! > 0 && mcap! < u.apedUnderMcapUsd && smartC >= u.minSmartMoneyC;
    const liqMin = jalurC ? Math.min(e.likuiditasMinUsd, u.likuiditasMinC) : e.likuiditasMinUsd;
    const mcapMin = jalurC ? Math.min(5_000, u.mcapMinC) : 5_000;
    if (jalurC) (bukti as Record<string, unknown>).jalurC = true;
    if (f.umurMenit! > e.umurMaksMenit) alasan.push(`umur ${Math.round(f.umurMenit!)} menit > ${e.umurMaksMenit} (bukan early lagi)`);
    // Jendela sniper/rug: proposal early pertama pada umur 6 & 8 menit ($GPRO, $SKINNYCOIN)
    // −83% / −77%; 7 dari 8 token early < 15 menit turun 50–83% (2 Sep malam).
    if (f.umurMenit! < e.umurMinMenit) alasan.push(`umur ${Math.round(f.umurMenit!)} menit < ${e.umurMinMenit} (jendela sniper/rug belum lewat)`);
    if (liq! < liqMin) alasan.push(`likuiditas $${Math.round(liq!).toLocaleString("en")} < $${liqMin.toLocaleString("en")} (${jalurC ? "jalur C" : "early"})`);
    if (vol1h! < e.volume1JamMinUsd) alasan.push(`volume 1 jam $${Math.round(vol1h!).toLocaleString("en")} < $${e.volume1JamMinUsd.toLocaleString("en")} (early)`);
    if (mcap! < mcapMin) alasan.push(`MCAP $${Math.round(mcap!).toLocaleString("en")} < $${mcapMin.toLocaleString("en")}${jalurC ? " (jalur C)" : ""}`);
    // Batas MCAP KHUSUS early. Data 2 Sep malam (16 keputusan early): semua token
    // yang dinilai pada MCAP ≥ $150k turun 43–72% dalam 10–30 menit berikutnya
    // ($MICROWAVE 195k → -43%, $ROBINCOIN 196k → -72%, $pippo 218k → -71%);
    // yang naik hanya di bawah $50k ($MEMORYMAN 12k → +107%). Token 12 menit
    // dengan 1.155 holder dan $790k MCAP ($IOO) bukan "early" — itu puncak.
    // Prinsip user: "analisa saat marketcap masih kecil".
    if (mcap! > e.mcapMaksUsd) alasan.push(`MCAP $${Math.round(mcap!).toLocaleString("en")} > batas early $${e.mcapMaksUsd.toLocaleString("en")} — sudah lari, bukan early lagi (lajur normal menyusul)`);
    // SISA DUMP bukan early. $BEAVER #57: $288k → $87k dalam 6 menit, diproposal di
    // $87k karena syarat early hanya melihat umur & MCAP saat itu. Puncak dari feed
    // (history_highest_market_cap) — cadangan: snapshot kita sendiri.
    const puncakFeed = f.gmgnJson.historyHighestMcap;
    const puncak = (typeof puncakFeed === "number" && puncakFeed > 0 ? puncakFeed : null) ?? getMaxSnapshotMcap(t.id);
    if (puncak !== null && puncak > 0) {
      const rasio = mcap! / puncak;
      (bukti as Record<string, unknown>).puncakMcapUsd = Math.round(puncak);
      (bukti as Record<string, unknown>).rasioDariPuncak = Math.round(rasio * 100) / 100;
      if (rasio < e.minRasioDariPuncak) {
        alasan.push(`MCAP $${Math.round(mcap!).toLocaleString("en")} tinggal ${Math.round(rasio * 100)}% dari puncak $${Math.round(puncak).toLocaleString("en")} — sisa dump, bukan early`);
      }
    }
    if (alasan.length > 0) return tahan("syaratPasar", alasan.join("; "), bukti);
    return lolos("syaratPasar", `Lajur EARLY: umur ${Math.round(f.umurMenit!)} menit, likuiditas & volume memenuhi syarat early`, bukti);
  }
  if (liq! < s.likuiditasMinUsd) alasan.push(`likuiditas $${Math.round(liq!).toLocaleString("en")} < $${s.likuiditasMinUsd.toLocaleString("en")}`);
  if (vol1h! < s.volume1JamMinUsd) alasan.push(`volume 1 jam $${Math.round(vol1h!).toLocaleString("en")} < $${s.volume1JamMinUsd.toLocaleString("en")}`);
  if (s.volume24JamMinUsd > 0 && (t.vol24h_usd ?? 0) < s.volume24JamMinUsd) alasan.push(`volume 24 jam < $${s.volume24JamMinUsd.toLocaleString("en")}`);
  if (mcap! < 10_000) alasan.push(`MCAP $${Math.round(mcap!).toLocaleString("en")} < $10.000 (data tidak wajar / terlalu kecil)`);
  if (mcap! > s.mcapMaksUsd) alasan.push(`MCAP $${Math.round(mcap!).toLocaleString("en")} > batas $${s.mcapMaksUsd.toLocaleString("en")}`);
  if (f.umurMenit! < s.umurMinMenit) alasan.push(`umur ${Math.round(f.umurMenit!)} menit < ${s.umurMinMenit} (gelombang sniper belum mereda)`);
  // Jendela buruan dilonggarkan untuk sinyal HOOD (keputusan user 3 Sep 2026 malam):
  // runner/coil HOOD adalah token yang SEDANG akselerasi, umurnya sering > 96 jam
  // (SNOP skor 95 umur 167 jam, COAT 390 jam). Batas: hoodIntel.umurMaksJamSinyal.
  const callAktif = bacaCallSmartMoney(f.token.id);
  const sinyalHood = callAktif?.sumber === "hood";
  const umurMaksJam = sinyalHood ? Math.max(s.umurMaksJam, k.cfg.hoodIntel.umurMaksJamSinyal) : s.umurMaksJam;
  if (sinyalHood) (bukti as Record<string, unknown>).jendelaHoodJam = umurMaksJam;
  if (f.umurMenit! > umurMaksJam * 60) alasan.push(`umur ${(f.umurMenit! / 60).toFixed(1)} jam > ${umurMaksJam} jam (di luar jendela buruan${sinyalHood ? " HOOD" : ""})`);

  if (alasan.length > 0) return tahan("syaratPasar", alasan.join("; "), bukti);
  return lolos("syaratPasar", "Likuiditas, volume, umur, dan MCAP memenuhi syarat sinyal", bukti);
}
