import type { TokenFakta } from "../../fakta/fakta.js";
import { angka, type Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, type HasilGerbang } from "../jenis.js";
import { bacaCallSmartMoney } from "../../belajar/callSmartMoney.js";

// GERBANG 8 — PERSONA: syarat wajib gaya berburu yang dipilih user.
// Syarat yang datanya tidak ada → TIDAK_TAHU (dulu: dianggap 0 dan ditahan).
export function gerbangPersona(f: TokenFakta, k: Konteks): HasilGerbang {
  const s = k.persona.syarat;
  const g = f.gmgnJson;
  const bukti: Record<string, string | number | boolean | null> = { persona: k.persona.nama };
  const hilang: string[] = [];

  // LAJUR EARLY menggantikan syarat persona dengan satu syarat wajib: BUKTI WALLET
  // PINTAR MASUK — smart money ≥ N, atau KOL ≥ M, atau call smart money yang
  // diteruskan user. Tanpa itu, token muda hanyalah token muda.
  if (k.lajur === "EARLY") {
    const e = k.cfg.earlyCall;
    const smart = angka(g.smartDegenCount) ?? f.gmgn?.smartMoneyCount ?? null;
    const kol = angka(g.kolCount) ?? angka(g.renownedCount) ?? f.gmgn?.kolCount ?? null;
    const call = bacaCallSmartMoney(f.token.id) !== null;
    bukti.smartMoney = smart;
    bukti.kol = kol;
    bukti.call = call;
    if ((smart ?? 0) >= e.minSmartMoney || (kol ?? 0) >= e.minKol || call) {
      return lolos("persona", `Lajur early: wallet pintar masuk (${smart ?? 0} smart money, ${kol ?? 0} KOL${call ? ", call smart money" : ""})`, bukti);
    }
    // Syarat varian C uji early (user 3 Sep): MCAP < $10k dan smart money ≥ 3 —
    // hanya membuka posisi C ("langsung aped"), ditandai hanyaSyaratC untuk aktivasi.
    const u = k.cfg.ujiEarly;
    const mcap = f.token.mcap_usd ?? 0;
    if (u.aktif && u.apedUnderMcapUsd > 0 && mcap > 0 && mcap < u.apedUnderMcapUsd && (smart ?? 0) >= u.minSmartMoneyC) {
      bukti.hanyaSyaratC = true;
      return lolos("persona", `Lajur early, syarat varian C: MCAP $${Math.round(mcap).toLocaleString("en")} < $${u.apedUnderMcapUsd.toLocaleString("en")} dan ${smart} smart money ≥ ${u.minSmartMoneyC} (hanya posisi C)`, bukti);
    }
    if (smart === null && kol === null) return tidakTahu("persona", ["smart money / KOL (syarat lajur early)"]);
    return tahan("persona", `Lajur early butuh bukti wallet pintar: smart money ${smart ?? 0} < ${e.minSmartMoney} dan KOL ${kol ?? 0} < ${e.minKol}`, bukti);
  }

  if (s.minSmartMoney !== undefined) {
    const smart = angka(g.smartDegenCount) ?? f.gmgn?.smartMoneyCount ?? null;
    bukti.smartMoney = smart;
    if (smart === null) hilang.push("smart money");
    else if (smart < s.minSmartMoney) return tahan("persona", `smart money ${smart} < ${s.minSmartMoney} (syarat ${k.persona.nama})`, bukti);
  }
  if (s.minKol !== undefined) {
    const kol = angka(g.kolCount) ?? angka(g.renownedCount) ?? f.gmgn?.kolCount ?? null;
    bukti.kol = kol;
    if (kol === null) hilang.push("KOL");
    else if (kol < s.minKol) return tahan("persona", `KOL ${kol} < ${s.minKol} (syarat ${k.persona.nama})`, bukti);
  }
  if (s.wajibNarasiCocok && f.narasi.cocok.length === 0) {
    return tahan("persona", `tidak cocok narasi/meta panas (syarat ${k.persona.nama})`, bukti);
  }
  if (s.wajibStrukturBullish) {
    if (f.ta.structure === "TIDAK_CUKUP_DATA") hilang.push("struktur chart");
    else if (f.ta.structure !== "BULLISH") return tahan("persona", `struktur ${f.ta.structure}, bukan BULLISH (syarat ${k.persona.nama})`, bukti);
  }
  if (s.minHolder !== undefined) {
    const hc = f.holders.holderCount ?? f.token.holder_count ?? null;
    bukti.holder = hc;
    if (hc === null) hilang.push("jumlah holder");
    else if (hc < s.minHolder) return tahan("persona", `holder ${hc} < ${s.minHolder} (syarat ${k.persona.nama})`, bukti);
  }
  if (s.maksUmurJam !== undefined && f.umurMenit !== null && f.umurMenit / 60 > s.maksUmurJam) {
    return tahan("persona", `umur ${(f.umurMenit / 60).toFixed(1)} jam > ${s.maksUmurJam} jam (syarat ${k.persona.nama})`, bukti);
  }
  if (hilang.length > 0) return tidakTahu("persona", hilang);
  return lolos("persona", `Memenuhi syarat persona ${k.persona.nama}`, bukti);
}
