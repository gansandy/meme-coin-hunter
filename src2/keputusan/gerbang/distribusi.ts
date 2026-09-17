import { syaratJalurC } from "../jalurC.js";
import type { TokenFakta } from "../../fakta/fakta.js";
import { angka, pct, type Konteks } from "../konteks.js";
import { lolos, tahan, tidakTahu, tolak, type Bendera, type HasilGerbang } from "../jenis.js";
import { alasanScamTransferIn, ringkasDariGmgnJson, ringkasTransferIn } from "../scamTransferIn.js";
import { nilaiBundle, type BuktiDistribusiNyata, type VonisBundle } from "../bundleSkor.js";
import { tokenDariLaunchpad } from "./keamanan.js";
import { tolakPeluncurHitam } from "../../belajar/arcPeluncur.js";

// GERBANG 4 — DISTRIBUSI (siapa yang memegang, dan bagaimana mereka masuk)
//
// Metodologi Fomo dari user + temuan riset, dipindahkan setia dari sistem lama:
//  • holder terlalu sedikit → tolak
//  • top holder pegang recehan (median < $150) → tidak ada conviction → tolak
//  • nominal identik di banyak wallet → farming → tolak
//  • pemegang "didebu" (punya token tapi buy_tx_count = 0) → penalti berat
//  • SEMUA NYANGKUT: ≥70% top trader masih hold tapi ≤15% profit → rug 29% vs 15,6%
//  • bundle: SKOR + LABEL, bukan gerbang (BUNDLE-SKOR-1, 18 Sep 2026 — dulu "bundle > 40% tolak").
//    ≥40% = penalti + label "Bundle 40–68 %"; TOLAK hanya bila disertai bukti distribusi NYATA atau
//    peluncur HITAM; launchpad bundled (stonkfun/pump-style) dicatat struktural, penaltinya dipotong.
//    Alasan: ALLINU 121× tertutup 68× oleh gerbang ini, ablasi riset J −2,11 pp, retro 15 hari tidak
//    memisahkan (docs/riset/RANCANGAN-BUNDLE-SKOR.md). Lajur EARLY TIDAK ikut berubah.
//  • rat wallet > 25% tolak; sniper > 35% flag; top-10 > batas tolak (≥95% = belum graduasi)
//  • rekam jejak wallet kita sendiri: wallet jago +, wallet sering rug −
//  • konvergensi smart money / KOL: dinilai di skor, tercatat di sini sebagai bendera
//
// Skor holder (0–100) dipakai komponen skor "holder". Data yang hilang tidak
// menurunkan skor — ia mengeluarkan komponen dari penyebut (lihat skor.ts).

export interface NilaiHolder {
  skor: number | null; // null = tidak cukup data untuk menilai
  bendera: Bendera[];
  tolak: string | null;
  ringkasan: string;
  hilang: string[];
  bukti: Record<string, string | number | boolean | null>;
  /** Vonis BUNDLE-SKOR-1 (skor + label, bukan gerbang). null = bundle tidak diketahui. */
  bundle: VonisBundle | null;
}

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1]! + s[m]!) / 2 : s[m]!;
}

export function nilaiKualitasHolder(f: TokenFakta, k: Konteks): NilaiHolder {
  const r = k.cfg.risiko;
  const rep = f.holders;
  const bendera: Bendera[] = [];
  const hilang: string[] = [];
  const bukti: NilaiHolder["bukti"] = {};
  let skor = 50;
  let tolakAlasan: string | null = null;
  let adaData = false;

  // holderCount 0 hampir selalu "belum ada data", bukan nol pemegang
  const hcRaw = rep.holderCount ?? f.token.holder_count ?? null;
  const holderCount = hcRaw === 0 ? null : hcRaw;
  bukti.holderCount = holderCount;
  // Jalur C (token < $10k, smart ≥ 3) memakai lantai holder lebih rendah — user 3 Sep.
  const jalurC = syaratJalurC(f, k);
  const minHolder = jalurC ? Math.min(r.minHolder, k.cfg.ujiEarly.holderMinC) : r.minHolder;
  bukti.minHolder = minHolder;
  if (jalurC) bukti.jalurC = true;
  if (holderCount !== null) {
    adaData = true;
    if (holderCount < minHolder) {
      bendera.push("HOLDER_SEDIKIT");
      tolakAlasan = `Holder cuma ${holderCount} (< ${minHolder}${jalurC ? " jalur C" : ""})`;
      skor -= 30;
    } else if (holderCount >= 200) skor += 15;
    else if (holderCount >= 80) skor += 8;
  } else hilang.push("holderCount");

  // --- Top-10 (dari keamanan/GMGN) ---
  const top10 = f.keamanan?.top10HolderPct ?? pct(f.gmgnJson.top10HolderRate) ?? f.gmgn?.top10Pct ?? null;
  bukti.top10Pct = top10 === null ? null : Math.round(top10 * 10) / 10;
  if (top10 !== null) {
    adaData = true;
    if (top10 >= 95) {
      // supply masih di bonding curve — bukan konsentrasi whale; ditangani syarat pasar
      bukti.catatanTop10 = "≥95% = belum graduasi";
    } else if (top10 > r.maxTop10HolderPct) {
      bendera.push("HOLDER_TERKONSENTRASI");
      tolakAlasan ??= `Top-10 holder pegang ${Math.round(top10)}% (> ${r.maxTop10HolderPct}%)`;
    }
  } else hilang.push("top10");

  // --- Struktur peluncuran: bundle / rat / sniper / dev ---
  const bundle = pct(f.gmgnJson.bundlerRate) ?? (f.gmgn ? pct(f.gmgn.bundleRatio) : null);
  const rat = pct(f.gmgnJson.ratTraderRate) ?? (f.gmgn ? pct(f.gmgn.ratWalletRatio) : null);
  const sniper = pct(f.gmgnJson.sniperRate) ?? (f.gmgn ? pct(f.gmgn.sniperRatio) : null);
  const devHold = pct(f.gmgnJson.devTeamHoldRate);
  bukti.bundlePct = bundle === null ? null : Math.round(bundle * 10) / 10;
  bukti.ratPct = rat === null ? null : Math.round(rat * 10) / 10;
  bukti.sniperPct = sniper === null ? null : Math.round(sniper * 10) / 10;
  bukti.devHoldPct = devHold === null ? null : Math.round(devHold * 10) / 10;
  // BUNDLE-SKOR-1 (18 Sep 2026): bundle TIDAK lagi menolak di sini. Vonisnya dihitung di akhir fungsi,
  // sesudah semua bukti distribusi nyata (rat/dev/top-10/trader/scam/LP) diketahui — lihat `bundleSkor.ts`.
  if (bundle === null) hilang.push("bundle");
  else adaData = true;
  if (rat !== null) {
    if (rat > 25) { bendera.push("RAT_WALLET_TINGGI"); tolakAlasan ??= `Rat wallet ${Math.round(rat)}% — wallet tikus dev terlalu banyak`; }
    else if (rat > 10) { bendera.push("RAT_WALLET_TINGGI"); skor -= 6; }
  }
  if (sniper !== null && sniper > 35) { bendera.push("SNIPER_DOMINAN"); skor -= 6; }
  if (devHold !== null && devHold > 30) { bendera.push("DEV_PEGANG_BANYAK"); skor -= 8; }

  // --- Daftar holder (nominal, farming, entry) ---
  if (!rep.dataLengkap || rep.holders.length === 0) {
    bendera.push("DATA_HOLDER_TERBATAS");
    hilang.push("daftar holder");
  } else {
    adaData = true;
    const withUsd = rep.holders.filter((h) => h.usdValue !== null);
    const top = withUsd.slice(0, 10);
    if (top.length >= 3) {
      const med = median(top.map((h) => h.usdValue!));
      bukti.medianTop10Usd = Math.round(med);
      if (med < r.minNominalTopHolderUsd) {
        bendera.push("TOP_HOLDER_RECEH");
        tolakAlasan ??= `Top holder pegang nominal kecil (median ~$${Math.round(med)}) — tidak ada conviction`;
        skor -= 25;
      } else if (med >= 1000) skor += 15;
      else if (med >= 400) skor += 8;
    }
    if (r.deteksiWalletFarming && withUsd.length >= 8) {
      const freq = new Map<number, number>();
      for (const h of withUsd) {
        const v = Math.round(h.usdValue! * 100);
        freq.set(v, (freq.get(v) ?? 0) + 1);
      }
      const maxSame = Math.max(...freq.values());
      bukti.nominalIdentikMaks = maxSame;
      if (maxSame >= Math.max(5, Math.floor(withUsd.length * 0.4))) {
        bendera.push("HOLDER_FARMING");
        tolakAlasan ??= `${maxSame} wallet pegang nominal persis sama — indikasi airdrop/bot farming`;
        skor -= 30;
      }
    }
    // Early holder yang sudah untung besar → rawan dump ke kita
    const withEntry = rep.holders.filter((h) => (h.avgEntryMcapUsd ?? 0) > 0);
    const mcap = f.token.mcap_usd;
    if (withEntry.length >= 3 && mcap) {
      const farBelow = withEntry.filter((h) => mcap / h.avgEntryMcapUsd! >= 5).length;
      const ratio = farBelow / withEntry.length;
      bukti.porsiEntryJauhDiBawah = Math.round(ratio * 100) / 100;
      if (ratio >= 0.7) { bendera.push("EARLY_HOLDER_DUMP_RISK"); skor -= 15; }
      else if (ratio <= 0.3) skor += 10;
    }
    const inProfit = rep.holders.filter((h) => (h.unrealizedProfitPct ?? 0) > 0);
    if (inProfit.length / rep.holders.length >= 0.5) skor += 5;
    if (rep.holders.some((h) => h.tag && /smart|kol|whale/i.test(h.tag))) skor += 5;
  }

  // --- Rekam jejak wallet kita sendiri ---
  let jago = 0;
  let seringRug = 0;
  for (const s of f.reputasi.values()) {
    if (s.wins >= 2 && s.wins > s.rugs) jago++;
    if (s.rugs >= 2 && s.rugs > s.wins) seringRug++;
  }
  bukti.walletJago = jago;
  bukti.walletSeringRug = seringRug;
  if (jago >= 2) { bendera.push("ADA_WALLET_JAGO"); skor += 12; } else if (jago === 1) skor += 5;
  if (seringRug >= 2) { bendera.push("ADA_WALLET_SERING_RUG"); skor -= 15; }

  // --- UJI COBA (3 Sep 2026): smart money BERSIH vs wallet bot. Label "smart money"
  //     GMGN berbasis profit, jadi sniper/bundler/sandwich bot yang untung ikut
  //     terhitung. Di sini HANYA diukur & dicatat (bukti + bendera informasi) —
  //     keputusan belum diubah; hasilnya dibandingkan dulu (arahan user: "trial"). ---
  {
    const semua: Array<{ address: string; tags?: string[]; mencurigakan?: boolean | null }> = [
      ...(f.trader?.traders ?? []),
      ...rep.holders,
    ];
    const TAG_SMART = /smart|renowned|kol|whale|bluechip/i;
    const TAG_BOT = /sniper|bundl|rat_|sandwich|_bot|bot_|suspicious|fresh|dev_|insider|entrap/i;
    const hitung: Record<string, number> = {};
    const lihat = new Set<string>();
    let wBertag = 0, wSmart = 0, wBot = 0, wSmartBot = 0;
    for (const w of semua) {
      if (!w.address || lihat.has(w.address)) continue;
      lihat.add(w.address);
      const tags = w.tags ?? [];
      for (const t of tags) hitung[t] = (hitung[t] ?? 0) + 1;
      const curiga = w.mencurigakan === true;
      if (tags.length === 0 && !curiga) continue;
      wBertag++;
      const s = tags.some((t) => TAG_SMART.test(t));
      const b = curiga || tags.some((t) => TAG_BOT.test(t));
      if (s) wSmart++;
      if (b) wBot++;
      if (s && b) wSmartBot++;
    }
    bukti.walletBertag = wBertag;
    bukti.walletSmartTag = wSmart;
    bukti.walletBotTag = wBot;
    bukti.smartJugaBot = wSmartBot;
    bukti.smartBersih = wSmart - wSmartBot;
    bukti.tagTerbanyak = Object.entries(hitung).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t}:${n}`).join(" ") || null;
    if (wBot >= 3 && wBot > wSmart - wSmartBot) bendera.push("SMART_MONEY_BOT_DOMINAN");
  }

  // --- Smart money & KOL (GMGN) — "banyak KOL masuk juga indikator" ---
  const smart = angka(f.gmgnJson.smartDegenCount) ?? f.gmgn?.smartMoneyCount ?? null;
  const kol = angka(f.gmgnJson.kolCount) ?? angka(f.gmgnJson.renownedCount) ?? f.gmgn?.kolCount ?? null;
  bukti.smartMoney = smart;
  bukti.kol = kol;
  if (smart !== null) {
    adaData = true;
    if (smart >= 10) { skor += 14; if (!bendera.includes("ADA_WALLET_JAGO")) bendera.push("ADA_WALLET_JAGO"); }
    else if (smart >= 3) skor += 8;
  }
  if (kol !== null && kol >= 5) { skor += 12; bendera.push("ADA_KOL"); }
  else if (kol !== null && kol >= 2) { skor += 7; bendera.push("ADA_KOL"); }

  // --- Top trader: didebu, conviction, kabur, semua nyangkut ---
  const total = angka(f.gmgnJson.traderTotal) ?? f.trader?.traders.length ?? 0;
  if (total >= 5) {
    adaData = true;
    const didebu = angka(f.gmgnJson.traderDidebuCount) ?? f.trader?.jumlahDidebu ?? 0;
    const hold = angka(f.gmgnJson.traderHoldCount) ?? f.trader?.jumlahMasihHold ?? 0;
    const profit = angka(f.gmgnJson.traderProfitCount) ?? f.trader?.jumlahProfit ?? 0;
    const rDebu = didebu / total;
    const rHold = hold / total;
    const rProfit = profit / total;
    bukti.traderTotal = total;
    bukti.traderDidebuPct = Math.round(rDebu * 100);
    bukti.traderHoldPct = Math.round(rHold * 100);
    bukti.traderProfitPct = Math.round(rProfit * 100);
    if (rDebu >= 0.5) { bendera.push("HOLDER_DIDEBU_BANYAK"); skor -= 20; }
    else if (rDebu >= 0.25) { bendera.push("HOLDER_DIDEBU_BANYAK"); skor -= 10; }
    // SCAM TRANSFER-IN (user 10 Sep 2026): mayoritas didebu DAN KOL/smart money hanya dikirimi, tak satu pun membeli → pasti scam, TOLAK
    const scamTxIn = alasanScamTransferIn(ringkasDariGmgnJson(f.gmgnJson as Record<string, unknown>) ?? (f.trader ? ringkasTransferIn(f.trader.traders) : null));
    if (scamTxIn) { bendera.push("SCAM_TRANSFER_IN"); tolakAlasan = scamTxIn; skor -= 40; bukti.scamTransferIn = true; }
    if (rHold >= 0.6 && rProfit >= 0.5) { bendera.push("TRADER_CONVICTION"); skor += 10; }
    else if (rHold < 0.3) { bendera.push("TRADER_KABUR"); skor -= 8; }
    if (rHold >= 0.7 && rProfit <= 0.15) { bendera.push("SEMUA_NYANGKUT"); skor -= 25; }
  } else hilang.push("top trader");

  // --- Retensi 6 jam (bagwork) ---
  if (f.retensi6Jam !== null) {
    bukti.retensi6JamPct = Math.round(f.retensi6Jam * 100);
    if (f.retensi6Jam >= 0.7) { bendera.push("HOLDER_TAHAN_LAMA"); skor += 8; }
    else if (f.retensi6Jam < 0.3) { bendera.push("HOLDER_CEPAT_KABUR"); skor -= 8; }
  }

  // --- Wallet pantauan user ikut pegang ---
  if (f.walletPantau.length > 0) {
    const pemegang = new Set<string>([
      ...(f.trader?.traders.filter((t) => t.masihHold).map((t) => t.address) ?? []),
      ...rep.holders.map((h) => h.address),
    ]);
    const cocok = f.walletPantau.filter((w) => pemegang.has(w.address));
    if (cocok.length > 0) {
      bendera.push("WALLET_PANTAUAN_PEGANG");
      bukti.walletPantauan = cocok.map((w) => w.label ?? w.address.slice(0, 6)).join(", ");
      bukti.adaFlipper = cocok.some((w) => w.gaya === "FLIPPER");
    }
  }

  // --- BUNDLE-SKOR-1: skor + label, TOLAK hanya bersama bukti distribusi nyata / peluncur hitam ---
  // (18 Sep 2026, jalur KARTU/paper. Rationale & pengakuan bias: aturanVersi.ts → BUNDLE-SKOR-1.)
  const lp = tokenDariLaunchpad(f);
  const peluncur = (() => {
    try { return tolakPeluncurHitam(f.token.pair_address ?? f.token.address); } catch { return null; }
  })();
  // LP ditarik: likuiditas turun ≥ 50 % dari puncak jendela snapshot (pool yang pernah punya kedalaman nyata),
  // atau LP terbukti tidak terkunci pada pool NON-launchpad (di launchpad, LP dikelola protokol — lihat keamanan.ts).
  const liqPuncak = Math.max(0, ...f.snapshots.map((s) => s.liquidity_usd ?? 0));
  const liqKini = f.token.liquidity_usd ?? 0;
  const lpDitarik =
    (liqPuncak >= 5_000 && liqKini > 0 && liqKini / liqPuncak <= 0.5) ||
    (!lp.ya && f.keamanan?.dataLengkap === true && f.keamanan.lpLockedOrBurned === false);
  const rugRatio = pct(f.gmgnJson.rugRatio);
  const buktiBundle: Partial<BuktiDistribusiNyata> = {
    honeypot: f.keamanan?.isHoneypot === true,
    lpDitarik,
    devInsiderBesar: devHold !== null && devHold > 30,
    ratWalletTinggi: rat !== null && rat > 25,
    top10Terkonsentrasi: top10 !== null && top10 < 95 && top10 > r.maxTop10HolderPct,
    farmingAtauDidebu: bendera.includes("HOLDER_FARMING") || (bukti.traderDidebuPct as number | undefined ?? 0) >= 50,
    scamTransferIn: bendera.includes("SCAM_TRANSFER_IN"),
    semuaNyangkut: bendera.includes("SEMUA_NYANGKUT"),
    traderKabur: bendera.includes("TRADER_KABUR"),
    rugRatioTinggi: rugRatio !== null && rugRatio >= 30,
  };
  const vonisBundle = nilaiBundle({
    bundlePct: bundle, struktural: lp.ya, launchpad: lp.dari,
    peluncurHitam: peluncur !== null, peluncurAlasan: peluncur?.alasan ?? null,
    bukti: buktiBundle,
  });
  if (vonisBundle.benderaTinggi && !bendera.includes("BUNDLE_TINGGI")) bendera.push("BUNDLE_TINGGI");
  skor -= vonisBundle.penalti;
  if (vonisBundle.tolak) tolakAlasan ??= vonisBundle.tolak;
  if (bundle !== null) {
    bukti.bundleLabel = vonisBundle.label;
    bukti.bundleStruktural = vonisBundle.struktural;
    bukti.bundlePenalti = vonisBundle.penalti;
    bukti.bundleVonisLama = vonisBundle.vonisLama;   // shadow: apa yang gerbang LAMA akan putuskan
    bukti.bundlePendukung = vonisBundle.pendukung.join(", ") || null;
  }

  const parts: string[] = [];
  if (holderCount !== null) parts.push(`${holderCount} holder`);
  if (bukti.medianTop10Usd != null) parts.push(`median top-10 ~$${(bukti.medianTop10Usd as number).toLocaleString("en")}`);
  if ((smart ?? 0) > 0) parts.push(`🧠 ${smart} smart money`);
  if ((kol ?? 0) > 0) parts.push(`👑 ${kol} KOL`);
  if ((bukti.walletBotTag as number) > 0) parts.push(`🤖 ${bukti.walletBotTag} wallet bot/sniper${(bukti.smartJugaBot as number) > 0 ? ` (${bukti.smartJugaBot} juga bertag smart)` : ""}`);
  if (bukti.traderTotal != null) parts.push(`top trader: ${bukti.traderHoldPct}% hold, ${bukti.traderProfitPct}% profit, ${bukti.traderDidebuPct}% didebu`);
  if (jago > 0) parts.push(`⭐ ${jago} wallet jago`);
  if (seringRug > 0) parts.push(`☠️ ${seringRug} wallet sering rug`);
  if (bendera.includes("SEMUA_NYANGKUT")) parts.push("🚩 semua nyangkut");
  if (bendera.includes("SCAM_TRANSFER_IN")) parts.push("🚩 SCAM transfer-in: KOL hanya dikirimi, tidak ada yang membeli");
  if (bendera.includes("HOLDER_DIDEBU_BANYAK")) parts.push("🚩 banyak pemegang tidak pernah membeli");
  // Label bundle SELALU ikut ke kartu — token bundled tetap boleh lewat, pemilik tetap melihat faktanya.
  if (vonisBundle.label) parts.push(`📦 ${vonisBundle.label}${vonisBundle.penalti > 0 ? ` (−${vonisBundle.penalti} skor)` : ""}`);
  if (hilang.length > 0) parts.push(`(belum ada: ${hilang.join(", ")})`);

  return {
    skor: adaData ? Math.max(0, Math.min(100, Math.round(skor))) : null,
    bendera, tolak: tolakAlasan, ringkasan: parts.join(", "), hilang, bukti,
    bundle: bundle === null ? null : vonisBundle,
  };
}

// BUNDLE_TINGGI DIKELUARKAN dari daftar ini (BUNDLE-SKOR-1): bendera itu kini hanya label + penalti skor,
// jadi ia tidak boleh lagi mengubah "holder sedikit pada token baru" dari TAHAN menjadi TOLAK. Bila bundle
// benar-benar MENOLAK (bundle tinggi + bukti distribusi nyata), itu terbaca dari `n.bundle.tolak`.
const BUKTI_BURUK_TERBUKTI: Bendera[] = ["TOP_HOLDER_RECEH", "HOLDER_FARMING", "RAT_WALLET_TINGGI", "HOLDER_TERKONSENTRASI", "SCAM_TRANSFER_IN"];

export function gerbangDistribusi(f: TokenFakta, k: Konteks): HasilGerbang {
  const n = nilaiKualitasHolder(f, k);
  if (n.skor === null) return tidakTahu("distribusi", n.hilang.length ? n.hilang : ["data holder"]);
  // LAJUR EARLY: satu-satunya pelindung saat chart & riwayat belum ada adalah
  // STRUKTUR PELUNCURAN — bundle dan konsentrasi harus lebih ketat dari normal.
  // BUNDLE-SKOR-1 SENGAJA TIDAK menyentuh lajur ini: semesta berbeda (umur ≤ 60 mnt, tanpa chart, tanpa
  // riwayat), jadi bukti ALLINU/riset J/retro 15 hari — yang semuanya dari lajur NORMAL — tidak berlaku
  // di sini. Kalau nanti mau dilonggarkan juga, itu versi terpisah (BUNDLE-SKOR-EARLY-1), bukan efek samping.
  if (k.lajur === "EARLY") {
    const e = k.cfg.earlyCall;
    const b = n.bukti.bundlePct as number | null;
    const t10 = n.bukti.top10Pct as number | null;
    if (b !== null && b > e.maksBundlePct) return tolak("distribusi", `Lajur early: bundle ${b}% > ${e.maksBundlePct}% — terlalu berisiko tanpa chart`, n.bukti, n.bendera);
    if (t10 !== null && t10 < 95 && t10 > e.maksTop10Pct) return tolak("distribusi", `Lajur early: top-10 ${t10}% > ${e.maksTop10Pct}% — terlalu terkonsentrasi tanpa chart`, n.bukti, n.bendera);
  }
  if (n.tolak) {
    // Holder sedikit pada token yang baru lahir BELUM membuktikan apa-apa — token
    // 10 menit selalu punya holder sedikit. Itu "belum", bukan "buruk": TAHAN, dan
    // dinilai lagi nanti. TOLAK tetap untuk bukti yang tidak berubah dengan waktu
    // (nominal receh, farming, bundle, rat, konsentrasi).
    const hanyaSedikit = n.bendera.includes("HOLDER_SEDIKIT")
      && !n.bendera.some((b) => BUKTI_BURUK_TERBUKTI.includes(b))
      && !n.bundle?.tolak;
    if (hanyaSedikit && f.umurMenit !== null && f.umurMenit < 90) {
      return tahan("distribusi", `${n.tolak} — token baru ${Math.round(f.umurMenit)} menit, belum layak divonis`, n.bukti, n.bendera);
    }
    return tolak("distribusi", n.tolak, n.bukti, n.bendera);
  }
  return lolos("distribusi", n.ringkasan || "Distribusi holder wajar", n.bukti, n.bendera, n.hilang);
}
