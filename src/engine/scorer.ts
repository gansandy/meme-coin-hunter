import { getConfig } from "../config.js";
import type { TokenRow } from "../db/repos.js";
import type { SecurityReport } from "../collectors/types.js";
import type { RiskResult } from "./risk.js";
import type { HolderQuality } from "./holders.js";
import type { TaResult } from "./ta.js";
import type { NarrativeBoost } from "./narrative.js";
import { getPersona } from "./persona.js";
import { getSnapshots } from "../db/repos.js";

// Skor komposit 0–100 + checklist ✅/❌ mengikuti alur infografis user.

export interface ChecklistItem {
  label: string;
  ok: boolean | null; // null = data tidak tersedia
  detail: string;
}

export interface ScoreResult {
  score: number;
  checklist: ChecklistItem[];
}

export function scoreToken(
  token: TokenRow,
  sec: SecurityReport,
  risk: RiskResult,
  holders: HolderQuality,
  ta: TaResult,
  narasi: NarrativeBoost,
): ScoreResult {
  const cfg = getConfig();
  const persona = getPersona(cfg.strategi.persona);
  const w = persona.bobot;
  const checklist: ChecklistItem[] = [];
  let score = 0;
  // Total bobot dinormalkan supaya skala skor tetap 0–100 apa pun personanya
  const totalBobotDasar = 100;
  let bobotTerpakai = 0;
  const tambah = (poin: number, maks: number, bobot: number): number => {
    bobotTerpakai += maks * bobot;
    return poin * bobot;
  };

  const mcap = token.mcap_usd ?? 0;
  const liq = token.liquidity_usd ?? 0;
  const vol24 = token.vol24h_usd ?? 0;

  // --- 1. Likuiditas sehat (bobot 15) ---
  // Plateau, bukan band: likuiditas dalam = aman (tidak dihukum); hanya yang TIPIS dipenalti.
  // (Lulusan pump.fun segar mulai ~17-20%; makin naik harga, rasio wajar turun.)
  const liqRatio = mcap >= 10_000 ? liq / mcap : null;
  let liqPts = 0;
  let liqNote = "";
  if (liqRatio !== null) {
    const sehat = cfg.screener.rasioLikuiditasMcapIdealMin; // default 0.12
    if (liqRatio >= 0.6) {
      liqPts = 13;
      liqNote = " (sangat dalam — cek apakah mayoritas supply ada di pool)";
    } else if (liqRatio >= sehat) liqPts = 15;
    else if (liqRatio >= sehat * 0.6) liqPts = 8;
    else if (liqRatio >= sehat * 0.35) liqPts = 4;
    else liqPts = 1;
  }
  score += tambah(liqPts, 15, w.likuiditas);
  checklist.push({
    label: `Likuiditas sehat (≥${(cfg.screener.rasioLikuiditasMcapIdealMin * 100).toFixed(0)}% MCAP)`,
    ok: liqRatio === null ? null : liqPts >= 13,
    detail: liqRatio === null ? "data MCAP tidak wajar/kurang" : `${(liqRatio * 100).toFixed(1)}% dari MCAP${liqNote}`,
  });

  // --- 2. Volume sehat (bobot 15) ---
  // Band lebar: aktivitas nyata 30–120% MCAP = penuh. Terlalu sepi = mati;
  // terlalu gila (>300%) = indikasi wash trading / churn bot.
  const volRatio = mcap >= 10_000 ? vol24 / mcap : null;
  let volPts = 0;
  let volNote = "";
  if (volRatio !== null) {
    if (volRatio >= 0.3 && volRatio <= 1.2) volPts = 15;
    else if (volRatio >= 0.15 && volRatio <= 3) volPts = 10;
    else if (volRatio > 3) {
      volPts = 5;
      volNote = " (tidak wajar — indikasi wash trading)";
    } else volPts = 3;
  }
  score += tambah(volPts, 15, w.volume);
  checklist.push({
    label: "Volume sehat (30–120% MCAP)",
    ok: volRatio === null ? null : volPts >= 10,
    detail: volRatio === null ? "data MCAP tidak wajar/kurang" : `${(volRatio * 100).toFixed(0)}% dari MCAP / 24 jam${volNote}`,
  });

  // --- 3. Band MCAP (bobot 10) ---
  let mcapPts = 0;
  if (mcap > 0) {
    if (mcap >= cfg.screener.mcapSweetSpotMinUsd && mcap <= cfg.screener.mcapSweetSpotMaxUsd) mcapPts = 10;
    else if (mcap < cfg.screener.mcapSweetSpotMinUsd) mcapPts = 5;
    else mcapPts = 6; // di atas sweet spot butuh katalis
  }
  score += tambah(mcapPts, 10, w.mcap);
  checklist.push({
    label: "MCAP di area favorit ($25k–$200k)",
    ok: mcap > 0 ? mcapPts >= 10 : null,
    detail: mcap > 0 ? `$${Math.round(mcap).toLocaleString("en")}` : "data kurang",
  });

  // --- 4. Keamanan kontrak (bobot 10) ---
  let secPts = 0;
  if (sec.dataLengkap) {
    secPts = 10;
    if (risk.flags.includes("DATA_KEAMANAN_TERBATAS")) secPts = 5;
  }
  score += tambah(secPts, 10, w.keamanan);
  checklist.push({
    label: "Keamanan kontrak (bukan honeypot, LP aman)",
    ok: sec.dataLengkap ? !risk.hardReject : null,
    detail: sec.dataLengkap
      ? sec.isHoneypot === false
        ? "bukan honeypot"
        : "cek flag risiko"
      : "data keamanan terbatas",
  });

  // --- 5. Holder aman & berkualitas (bobot 20) ---
  const holderPts = Math.round((holders.skor / 100) * 20);
  score += tambah(holderPts, 20, w.holder);
  checklist.push({
    label: "Holder aman & berkualitas",
    ok: holders.hardReject ? false : holders.flags.includes("DATA_HOLDER_TERBATAS") ? null : holderPts >= 12,
    detail: holders.ringkasan || "—",
  });

  // --- 6. ALIRAN: pertumbuhan holder + KUALITAS volume (bobot 15) ---
  //
  // Riset (MELT, 41.470 launch) memeringkat "aktivitas pasar" — volume, transaksi,
  // trader unik, pertumbuhan holder — sebagai kelompok fitur PALING penting.
  // Tapi volume saja menipu: 21,4% transaksi pump.fun adalah wash trading, dan pada
  // kasus MACRODUCK volume terus naik ($646rb→$714rb) sementara holder BEKU di 488
  // — itu distribusi, bukan permintaan. Karena itu yang dinilai adalah HUBUNGAN
  // keduanya: berapa dolar volume yang dibutuhkan untuk menghasilkan satu holder baru.
  const snaps = getSnapshots(token.id, Date.now() - 12 * 3_600_000);
  let growthOk: boolean | null = null;
  let volPerHolderBaru: number | null = null;
  let detailAliran = "belum cukup riwayat pantauan";

  if (snaps.length >= 3) {
    const first = snaps[0]!;
    const last = snaps[snaps.length - 1]!;
    if (first.holder_count && last.holder_count) {
      const holderBaru = last.holder_count - first.holder_count;
      const volNaik = Math.max(0, (last.vol24h_usd ?? 0) - (first.vol24h_usd ?? 0));
      growthOk = holderBaru > 0;

      let poin = 0;
      if (holderBaru <= 0 && volNaik > 0) {
        // Volume mengalir tapi TIDAK ADA pembeli baru = distribusi
        poin = 0;
        detailAliran = `⚠️ holder mandek di ${last.holder_count} padahal volume naik $${Math.round(volNaik).toLocaleString("en")} — tidak ada pembeli baru`;
      } else if (holderBaru > 0) {
        volPerHolderBaru = volNaik / holderBaru;
        // Makin sedikit dolar volume per holder baru = permintaan makin organik.
        // Patokan kasar: <$2rb/holder sangat sehat, >$20rb/holder mencurigakan.
        if (volPerHolderBaru < 2000) poin = 15;
        else if (volPerHolderBaru < 8000) poin = 11;
        else if (volPerHolderBaru < 20000) poin = 6;
        else poin = 2;
        detailAliran =
          `+${holderBaru} holder baru, $${Math.round(volPerHolderBaru).toLocaleString("en")} volume per holder baru` +
          (volPerHolderBaru >= 20000 ? " ⚠️ terlalu mahal — indikasi volume palsu" : "");
      } else {
        detailAliran = `holder ${holderBaru} (stagnan/turun)`;
      }
      score += tambah(poin, 15, w.pertumbuhanHolder);
    }
  }
  checklist.push({
    label: "Aliran: holder baru vs volume",
    ok: growthOk === null ? null : growthOk && (volPerHolderBaru === null || volPerHolderBaru < 20000),
    detail: detailAliran,
  });

  // --- 7. Struktur chart bullish & floor (bobot 15) ---
  let structPts = 0;
  if (ta.structure === "BULLISH") structPts = 15;
  else if (ta.structure === "NETRAL") structPts = 8;
  else if (ta.structure === "BEARISH") structPts = 0;
  else structPts = 5; // data kurang
  score += tambah(structPts, 15, w.struktur);
  checklist.push({
    label: "Struktur chart tidak bearish (HH/HL)",
    ok: ta.structure === "TIDAK_CUKUP_DATA" ? null : ta.structure !== "BEARISH",
    detail: ta.structure,
  });

  const floorOk = ta.supports.length > 0 && (ta.supports[0]!.touches >= 2);
  score += tambah(floorOk ? 5 : 0, 5, w.floor);
  checklist.push({
    label: "Ada floor/support teruji",
    ok: ta.supports.length === 0 ? null : floorOk,
    detail:
      ta.supports.length > 0
        ? `${ta.supports.length} level, S1 disentuh ${ta.supports[0]!.touches}×`
        : "belum terdeteksi",
  });

  // --- 8. Keseimbangan beli/jual (bobot 5) ---
  const buys = token.buys1h ?? null;
  const sells = token.sells1h ?? null;
  let bsOk: boolean | null = null;
  if (buys !== null && sells !== null && buys + sells > 20) {
    const ratio = buys / Math.max(sells, 1);
    bsOk = ratio >= 0.9;
    score += tambah(ratio >= 1.1 ? 5 : ratio >= 0.9 ? 3 : 0, 5, w.tekananBeli);
  }
  checklist.push({
    label: "Tekanan beli sehat",
    ok: bsOk,
    detail: buys !== null && sells !== null ? `${buys} beli / ${sells} jual (1 jam)` : "data kurang",
  });

  // --- 8b. KONVERGENSI SMART WALLET (bobot besar) ---
  // Dari formula "RH-FOMO SCORE": komponen terbesar (25–30%) adalah berapa banyak
  // wallet pintar/terkenal yang MASUK BERSAMAAN — bukan harga, bukan sosial.
  // Sebelumnya sinyal ini terkubur di dalam sub-skor holder yang bobotnya kecil.
  // Sekarang jadi komponen tersendiri.
  //
  // CATATAN JUJUR: data ini baru terisi sejak nama field GMGN diperbaiki, jadi
  // untuk token lama nilainya null → tidak dinilai (ok: null), bukan dianggap nol.
  let konvergensiPts = 0;
  let konvDetail = "data belum tersedia";
  let konvOk: boolean | null = null;
  try {
    const gk = token.gmgn_json ? (JSON.parse(token.gmgn_json) as Record<string, unknown>) : null;
    const smart = typeof gk?.smartDegenCount === "number" ? gk.smartDegenCount : null;
    const kol = typeof gk?.kolCount === "number" ? gk.kolCount : null;
    if (smart !== null || kol !== null) {
      const s = smart ?? 0;
      const k = kol ?? 0;
      // Smart money dihitung lebih berat daripada KOL: KOL bisa dibayar untuk
      // shill, smart money bertaruh uangnya sendiri.
      konvergensiPts = Math.min(20, Math.round(s * 0.6 + k * 2));
      konvOk = s + k > 0;
      konvDetail = `${s} smart money, ${k} KOL/wallet terkenal`;
      // Klaim dari channel gegemage: token tanpa SATU PUN wallet pintar itu
      // mencurigakan, sebersih apa pun — mereka trenching seharian, kalau tidak
      // satu pun melirik, itu janggal. BELUM TERUJI pada data kita (baru 14 token
      // punya data ini), jadi untuk sekarang hanya dicatat, tanpa penalti.
      if (s === 0 && k === 0) konvDetail += " — tidak satu pun wallet pintar masuk";
    }
  } catch {}
  score += tambah(konvergensiPts, 20, w.konvergensi);
  checklist.push({ label: "Konvergensi smart wallet", ok: konvOk, detail: konvDetail });

  // --- 9. Narasi (boost, maks sesuai config) ---
  score += tambah(narasi.boost, cfg.narasi.boostSkorMaks, w.narasi);
  checklist.push({
    label: "Cocok narasi panas",
    ok: narasi.cocok.length > 0 ? true : null,
    detail: narasi.cocok.length > 0 ? `+${narasi.boost} (${narasi.cocok.join(", ")})` : "tidak ada kecocokan",
  });

  // Normalkan ke skala 0–100 supaya persona dengan bobot besar tidak otomatis
  // menghasilkan skor lebih tinggi — yang berubah adalah PRIORITAS, bukan skalanya.
  if (bobotTerpakai > 0) score = (score / bobotTerpakai) * totalBobotDasar;

  // Penalti flag risiko lunak (setelah normalisasi, agar dampaknya konsisten)
  const softFlags = risk.flags.filter((f) => f !== "DATA_KEAMANAN_TERBATAS");
  score -= softFlags.length * 4;

  checklist.push({
    label: `Persona: ${persona.nama}`,
    ok: null,
    detail: persona.penjelasan,
  });

  return { score: Math.max(0, Math.min(100, Math.round(score))), checklist };
}
