const adaKomponen = (rug: MasukanGerbang["rug"], frag: string): boolean =>
  !!rug && rug.komponen.some((k) => k.ciri.toLowerCase().includes(frag));

/**
 * Delapan gerbang fast MEMEBADI, ambang tersurat mereka. Satu ❌ pada gerbang WAJIB = REJECT.
 *
 * ATURAN UNKNOWN yang ditegakkan (bukan basa-basi): gerbang WAJIB yang tidak terukur = `unknown` → hasil
 * `UNKNOWN`, kandidat TIDAK PERNAH lolos dan tidak boleh menghasilkan entry. Gerbang WARN yang tidak terukur
 * dicatat `unknown` tetapi TIDAK memblokir — gerbang yang di sistem mereka pun hanya memperingatkan tidak boleh
 * menolak lewat pintu belakang.
 *
 * GERBANG "OR" (churn_bot, extensions): bila ≥ 1 limb terukur dan tidak melanggar → lolos dengan cakupan parsial
 * (dicetak di detail). Bila tidak satu pun limb terukur → unknown. Murni: tanpa DB & tanpa jaringan.
 */
export function gerbangBd(m: MasukanGerbang, p: ParamBd): HasilGerbang {
  const baris: BarisGerbang[] = [];
  const g = (nama: string, wajib: boolean, vonis: VonisGerbang, detail: string): void => { baris.push({ nama, wajib, vonis, detail }); };
  const uang = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;

  // 1. likuiditas — hard $10k (kartu 15 Sep), soft $20k
  if (m.liqUsd === null || !(m.liqUsd > 0)) g("likuiditas", true, "unknown", "likuiditas tidak terukur");
  else if (m.liqUsd < p.liqHardUsd) g("likuiditas", true, "gagal", `${uang(m.liqUsd)} < hard ${uang(p.liqHardUsd)}`);
  else if (m.liqUsd < p.liqSoftUsd) g("likuiditas", true, "warn", `${uang(m.liqUsd)} (di bawah soft ${uang(p.liqSoftUsd)})`);
  else g("likuiditas", true, "lolos", uang(m.liqUsd));

  // 2. rasio liq/MC ≥ 3 %
  if (m.liqUsd === null || m.mcapUsd === null || !(m.mcapUsd > 0)) g("liq/MC", true, "unknown", "likuiditas atau mcap tidak terukur");
  else {
    const r = (m.liqUsd / m.mcapUsd) * 100;
    if (r < p.liqMcMinPct) g("liq/MC", true, "gagal", `${r.toFixed(1)} % < ${p.liqMcMinPct} %`);
    else g("liq/MC", true, "lolos", `${r.toFixed(1)} %`);
  }

  // 3. marketcap_range $40k–$500k
  if (m.mcapUsd === null || !(m.mcapUsd > 0)) g("marketcap_range", true, "unknown", "mcap tidak terukur");
  else if (m.mcapUsd < p.mcapMinUsd || m.mcapUsd > p.mcapMaksUsd) g("marketcap_range", true, "gagal", `${uang(m.mcapUsd)} di luar ${uang(p.mcapMinUsd)}–${uang(p.mcapMaksUsd)}`);
  else g("marketcap_range", true, "lolos", uang(m.mcapUsd));

  // 4. top-10 konsentrasi — WARN saja (ambang mereka: warn > 30 %)
  if (m.top10Pct === null) g("top10", false, "unknown", "top-10 tidak terukur (WARN, tidak memblokir)");
  else if (m.top10Pct > p.top10WarnPct) g("top10", false, "warn", `${m.top10Pct.toFixed(1)} % > ${p.top10WarnPct} %`);
  else g("top10", false, "lolos", `${m.top10Pct.toFixed(1)} %`);

  // 5. churn_bot — OR: swap/holder per jam > 5, ATAU vol24/MC > 10×
  {
    const limb: string[] = [];
    let langgar: string | null = null;
    if (m.swapPerJam !== null && m.holder !== null && m.holder > 0) {
      const per = m.swapPerJam / m.holder;
      limb.push(`${per.toFixed(2)} swap/holder/jam`);
      if (per > p.churnSwapPerHolderJam) langgar = `${per.toFixed(2)} swap/holder/jam > ${p.churnSwapPerHolderJam}`;
    }
    if (m.vol24Usd !== null && m.mcapUsd !== null && m.mcapUsd > 0) {
      const k = m.vol24Usd / m.mcapUsd;
      limb.push(`vol24/MC ${k.toFixed(1)}×`);
      if (langgar === null && k > p.churnVolMcKali) langgar = `vol24/MC ${k.toFixed(1)}× > ${p.churnVolMcKali}×`;
    }
    if (langgar !== null) g("churn_bot", true, "gagal", langgar);
    else if (limb.length === 0) g("churn_bot", true, "unknown", "tidak satu pun limb churn terukur");
    else g("churn_bot", true, "lolos", `${limb.join(" · ")}${limb.length < 2 ? " (cakupan parsial)" : ""}`);
  }

  // 6. renounced — mint & freeze authority Solana harus sudah dilepas
  {
    const mint = m.mintAuthority ?? (m.rug ? adaKomponen(m.rug, "mint authority") : null);
    const freeze = m.freezeAuthority ?? (m.rug ? adaKomponen(m.rug, "freeze authority") : null);
    if (mint === null && freeze === null) g("renounced", true, "unknown", "authority tidak terukur");
    else if (mint === true || freeze === true) g("renounced", true, "gagal", `${mint ? "mint" : ""}${mint && freeze ? " & " : ""}${freeze ? "freeze" : ""} authority masih aktif`);
    else g("renounced", true, "lolos", "mint & freeze sudah dilepas");
  }

  // 7. extensions — OR: pajak beli/jual, atau kontrak bisa mint
  {
    const pajak = m.pajakMaksPct ?? (m.rug ? (adaKomponen(m.rug, "pajak") ? 99 : 0) : null);
    const limb: string[] = [];
    let langgar: string | null = null;
    if (pajak !== null) {
      limb.push(`pajak ${pajak >= 99 ? "terdeteksi" : `${pajak.toFixed(1)} %`}`);
      if (pajak > 0) langgar = `pajak transfer ${pajak >= 99 ? "terdeteksi" : `${pajak.toFixed(1)} %`}`;
    }
    if (m.rug && adaKomponen(m.rug, "kontrak bisa mint")) { limb.push("mintable"); langgar = langgar ?? "kontrak bisa mint"; }
    else if (m.rug) limb.push("tidak mintable");
    if (langgar !== null) g("extensions", true, "gagal", langgar);
    else if (limb.length === 0) g("extensions", true, "unknown", "extension/pajak tidak terukur");
    else g("extensions", true, "lolos", limb.join(" · "));
  }

  // 8. rugcheck — padanan kita: skorRug keras ATAU skor ≥ 60 (angka kami)
  if (m.rug === null) g("rugcheck", true, "unknown", "skorRug tidak tersedia");
  else if (m.rug.keras) g("rugcheck", true, "gagal", `vektor rug KERAS: ${m.rug.komponen.map((k) => k.ciri).slice(0, 3).join(", ")}`);
  else if (m.rug.skor >= p.rugSkorMaks) g("rugcheck", true, "gagal", `skorRug ${m.rug.skor} ≥ ${p.rugSkorMaks}`);
  else g("rugcheck", true, "lolos", `skorRug ${m.rug.skor}`);

  const nGagal = baris.filter((b) => b.wajib && b.vonis === "gagal").length;
  const nUnknown = baris.filter((b) => b.wajib && b.vonis === "unknown").length;
  const nOk = baris.filter((b) => b.vonis === "lolos").length;
  const skorKepatuhanPct = Math.round((nOk / baris.length) * 100);
  const vonis: HasilGerbang["vonis"] = nGagal > 0 ? "REJECT" : nUnknown > 0 ? "UNKNOWN" : "LOLOS";
  const alasan =
    nGagal > 0 ? `❌ ${baris.filter((b) => b.wajib && b.vonis === "gagal").map((b) => `${b.nama}: ${b.detail}`).join("; ")}`
      : nUnknown > 0 ? `❔ gerbang wajib tidak terukur: ${baris.filter((b) => b.wajib && b.vonis === "unknown").map((b) => b.nama).join(", ")}`
        : "8/8 gerbang fast terlewati";
  const ikon = (v: VonisGerbang): string => (v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");
  return {
    vonis, baris, alasan, nGagal, nUnknown, skorKepatuhanPct,
    ringkas: baris.map((b) => `${ikon(b.vonis)} ${b.nama}`).join(" · "),
  };
}

