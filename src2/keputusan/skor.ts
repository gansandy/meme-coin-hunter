import type { TokenFakta } from "../fakta/fakta.js";
import type { Konteks } from "./konteks.js";
import { angka } from "./konteks.js";
import type { Bendera, ChecklistItem } from "./jenis.js";
import { nilaiKualitasHolder } from "./gerbang/distribusi.js";
import { aliranHolderVolume } from "./gerbang/aliran.js";

export type { ChecklistItem } from "./jenis.js";

export interface KomponenSkor {
  nama: string;
  poin: number | null; // null = tidak ada data → tidak ikut penyebut
  maks: number;
  bobot: number;
  detail: string;
}

export interface ScoreResult {
  score: number;
  checklist: ChecklistItem[];
  komponen: KomponenSkor[];
  bobotTerpakaiPct: number; // berapa % bobot yang benar-benar punya data
}

// ============================================================================
// SKOR 0–100 dengan PENYEBUT HANYA DARI YANG DIKETAHUI.
//
// Sistem lama: komponen tanpa data = 0 poin tapi tetap masuk penyebut, sehingga
// token yang datanya belum lengkap otomatis tampak buruk. Sekarang komponen
// tanpa data DIKELUARKAN dari penyebut; `bobotTerpakaiPct` memberi tahu seberapa
// lengkap dasarnya — dan gerbang risikoImbalan menahan bila terlalu tipis.
// ============================================================================
export function hitungSkor(f: TokenFakta, k: Konteks, benderaLuar: Bendera[]): ScoreResult {
  const cfg = k.cfg;
  const w = k.persona.bobot;
  const t = f.token;
  const komponen: KomponenSkor[] = [];
  const checklist: ChecklistItem[] = [];
  const tambah = (nama: string, poin: number | null, maks: number, bobot: number, detail: string) => {
    komponen.push({ nama, poin, maks, bobot, detail });
  };

  const mcap = t.mcap_usd ?? 0;
  const liq = t.liquidity_usd ?? 0;
  const vol24 = t.vol24h_usd ?? 0;

  // 1. Likuiditas — plateau: dalam = aman, hanya yang tipis dipenalti
  const liqRatio = mcap >= 10_000 && t.liquidity_usd !== null ? liq / mcap : null;
  let liqPts: number | null = null;
  let liqNote = "";
  if (liqRatio !== null) {
    const sehat = cfg.screener.rasioLikuiditasMcapIdealMin;
    if (liqRatio >= 0.6) { liqPts = 13; liqNote = " (sangat dalam — cek apakah mayoritas supply di pool)"; }
    else if (liqRatio >= sehat) liqPts = 15;
    else if (liqRatio >= sehat * 0.6) liqPts = 8;
    else if (liqRatio >= sehat * 0.35) liqPts = 4;
    else liqPts = 1;
  }
  tambah("likuiditas", liqPts, 15, w.likuiditas, liqRatio === null ? "data MCAP/likuiditas kurang" : `${(liqRatio * 100).toFixed(1)}% dari MCAP${liqNote}`);
  checklist.push({ label: `Likuiditas sehat (≥${(cfg.screener.rasioLikuiditasMcapIdealMin * 100).toFixed(0)}% MCAP)`, ok: liqPts === null ? null : liqPts >= 13, detail: komponen[komponen.length - 1]!.detail });

  // 2. Volume — band lebar 30–120% MCAP; >300% = indikasi wash
  const volRatio = mcap >= 10_000 && t.vol24h_usd !== null ? vol24 / mcap : null;
  let volPts: number | null = null;
  let volNote = "";
  if (volRatio !== null) {
    if (volRatio >= 0.3 && volRatio <= 1.2) volPts = 15;
    else if (volRatio >= 0.15 && volRatio <= 3) volPts = 10;
    // Label lama "(indikasi wash trading)" membuat Dewan AI memvonis wash pada
    // runner sehat (HeeHaw 301%: 51.358 beli / 367 jual). Deteksi sisir/wash
    // yang sebenarnya ada di gerbang aliran; di sini hanya angka.
    else if (volRatio > 3) { volPts = 5; volNote = " (sangat tinggi untuk MCAP-nya — cek gerbang aliran, bukan otomatis wash)"; }
    else volPts = 3;
  }
  tambah("volume", volPts, 15, w.volume, volRatio === null ? "data kurang" : `${(volRatio * 100).toFixed(0)}% dari MCAP / 24 jam${volNote}`);
  checklist.push({ label: "Volume sehat (30–120% MCAP)", ok: volPts === null ? null : volPts >= 10, detail: komponen[komponen.length - 1]!.detail });

  // 3. Band MCAP (kontekstual — bobot rendah)
  let mcapPts: number | null = null;
  if (mcap > 0) {
    if (mcap >= cfg.screener.mcapSweetSpotMinUsd && mcap <= cfg.screener.mcapSweetSpotMaxUsd) mcapPts = 10;
    else if (mcap < cfg.screener.mcapSweetSpotMinUsd) mcapPts = 5;
    else mcapPts = 6;
  }
  tambah("mcap", mcapPts, 10, w.mcap, mcap > 0 ? `$${Math.round(mcap).toLocaleString("en")}` : "data kurang");
  checklist.push({ label: "MCAP di area favorit ($25k–$200k)", ok: mcapPts === null ? null : mcapPts >= 10, detail: komponen[komponen.length - 1]!.detail });

  // 4. Keamanan kontrak
  let secPts: number | null = null;
  if (f.keamanan?.dataLengkap) secPts = benderaLuar.includes("DATA_KEAMANAN_TERBATAS") ? 5 : 10;
  tambah("keamanan", secPts, 10, w.keamanan, f.keamanan?.dataLengkap ? (f.keamanan.isHoneypot === false ? "bukan honeypot" : "lihat gerbang keamanan") : "data keamanan terbatas");
  checklist.push({ label: "Keamanan kontrak (bukan honeypot, LP aman)", ok: secPts === null ? null : true, detail: komponen[komponen.length - 1]!.detail });

  // 5. Holder — dari penilaian distribusi (null bila tidak ada data)
  const h = nilaiKualitasHolder(f, k);
  const holderPts = h.skor === null ? null : Math.round((h.skor / 100) * 20);
  tambah("holder", holderPts, 20, w.holder, h.ringkasan || "—");
  checklist.push({ label: "Holder aman & berkualitas", ok: holderPts === null ? null : h.tolak ? false : holderPts >= 12, detail: h.ringkasan || "—" });

  // 6. Aliran: holder baru vs volume (kelompok fitur terpenting menurut riset)
  const al = aliranHolderVolume(f);
  tambah("pertumbuhanHolder", al.poin, 15, w.pertumbuhanHolder, al.detail);
  checklist.push({ label: "Aliran: holder baru vs volume", ok: al.ok, detail: al.detail });

  // 7. Struktur chart
  let structPts: number | null = null;
  if (f.ta.structure === "BULLISH") structPts = 15;
  else if (f.ta.structure === "NETRAL") structPts = 8;
  else if (f.ta.structure === "BEARISH") structPts = 0;
  tambah("struktur", structPts, 15, w.struktur, f.ta.structure);
  checklist.push({ label: "Struktur chart tidak bearish (HH/HL)", ok: structPts === null ? null : f.ta.structure !== "BEARISH", detail: f.ta.structure });

  // 8. Floor/support teruji
  const punyaCandle = f.candles.length >= 10;
  const floorOk = f.ta.supports.length > 0 && f.ta.supports[0]!.touches >= 2;
  tambah("floor", punyaCandle ? (floorOk ? 5 : 0) : null, 5, w.floor, punyaCandle ? (f.ta.supports.length > 0 ? `${f.ta.supports.length} level, S1 disentuh ${f.ta.supports[0]!.touches}×` : "belum terdeteksi") : "tanpa candle");
  checklist.push({ label: "Ada floor/support teruji", ok: punyaCandle ? floorOk : null, detail: komponen[komponen.length - 1]!.detail });

  // 9. Tekanan beli (1 jam)
  const buys = t.buys1h;
  const sells = t.sells1h;
  let bsPts: number | null = null;
  let bsOk: boolean | null = null;
  if (buys !== null && sells !== null && buys + sells > 20) {
    const ratio = buys / Math.max(sells, 1);
    bsOk = ratio >= 0.9;
    bsPts = ratio >= 1.1 ? 5 : ratio >= 0.9 ? 3 : 0;
  }
  tambah("tekananBeli", bsPts, 5, w.tekananBeli, buys !== null && sells !== null ? `${buys} beli / ${sells} jual (1 jam)` : "data kurang");
  checklist.push({ label: "Tekanan beli sehat", ok: bsOk, detail: komponen[komponen.length - 1]!.detail });

  // 10. Konvergensi smart wallet — komponen terbesar di formula RH-FOMO
  const smart = angka(f.gmgnJson.smartDegenCount) ?? f.gmgn?.smartMoneyCount ?? null;
  const kol = angka(f.gmgnJson.kolCount) ?? angka(f.gmgnJson.renownedCount) ?? f.gmgn?.kolCount ?? null;
  let konvPts: number | null = null;
  let konvDetail = "data belum tersedia";
  if (smart !== null || kol !== null) {
    const s = smart ?? 0;
    const c = kol ?? 0;
    konvPts = Math.min(20, Math.round(s * 0.6 + c * 2)); // smart money lebih berat: bertaruh uang sendiri
    konvDetail = `${s} smart money, ${c} KOL/wallet terkenal${s + c === 0 ? " — tidak satu pun wallet pintar masuk" : ""}`;
  }
  // Call smart money yang diteruskan user = bukti langsung wallet pintar masuk
  if (benderaLuar.includes("CALL_SMART_MONEY")) {
    konvPts = Math.min(20, (konvPts ?? 0) + 8);
    konvDetail += " · +8 call smart money (diteruskan user)";
  }
  tambah("konvergensi", konvPts, 20, w.konvergensi, konvDetail);
  checklist.push({ label: "Konvergensi smart wallet", ok: konvPts === null ? null : (smart ?? 0) + (kol ?? 0) > 0, detail: konvDetail });

  // 11. Narasi — konfirmasi, bukan sumber sinyal
  tambah("narasi", f.narasi.boost, cfg.narasi.boostSkorMaks, w.narasi, f.narasi.cocok.length > 0 ? `+${f.narasi.boost} (${f.narasi.cocok.join(", ")})` : "tidak ada kecocokan");
  checklist.push({ label: "Cocok narasi panas", ok: f.narasi.cocok.length > 0 ? true : null, detail: komponen[komponen.length - 1]!.detail });

  // --- Normalisasi: hanya komponen yang PUNYA DATA masuk penyebut ---
  let dapat = 0;
  let penyebut = 0;
  let semuaBobot = 0;
  for (const c of komponen) {
    semuaBobot += c.maks * c.bobot;
    if (c.poin === null) continue;
    dapat += c.poin * c.bobot;
    penyebut += c.maks * c.bobot;
  }
  let score = penyebut > 0 ? (dapat / penyebut) * 100 : 0;
  const bobotTerpakaiPct = semuaBobot > 0 ? Math.round((penyebut / semuaBobot) * 100) : 0;

  // Penalti bendera lunak setelah normalisasi (dampak konsisten lintas persona)
  // Positif = tanpa penalti. Dulu semua awalan "ADA_" dibebaskan — termasuk
  // ADA_WALLET_SERING_RUG yang jelas risiko. BUTA_TEKNIKAL = data tidak ada,
  // bukan temuan buruk (prinsip "tidak tahu ≠ buruk"); ketiadaan chart sudah
  // dibayar lewat ambang yang dinaikkan (normal) atau posisi setengah (early).
  const POSITIF = ["ADA_WALLET_JAGO", "ADA_KOL", "TRADER_CONVICTION", "HOLDER_TAHAN_LAMA", "WALLET_PANTAUAN_PEGANG", "CALL_SMART_MONEY", "MIRIP_GURU", "PENYERAPAN_SEHAT"];
  const INFO = ["DATA_KEAMANAN_TERBATAS", "DATA_HOLDER_TERBATAS", "TWITTER_GANTI_NAMA", "DEV_SERIAL", "BUTA_TEKNIKAL", "SMART_MONEY_BOT_DOMINAN", "SINYAL_GMGN", "SINYAL_HOOD", "SINYAL_RUNNER", "TERLAMBAT", "DEWAN_TIDAK_SETUJU"];
  const lunak = benderaLuar.filter((b) => !INFO.includes(b) && !POSITIF.includes(b));
  score -= lunak.length * 4;
  if (benderaLuar.includes("WALLET_PANTAUAN_PEGANG")) score = Math.min(100, score + 12);
  // Menyerupai fase awal pemenang di tab Guru: konfirmasi kecil, bukan tiket masuk
  if (benderaLuar.includes("MIRIP_GURU")) score = Math.min(100, score + 5);

  checklist.push({ label: `Persona: ${k.persona.nama}`, ok: null, detail: `${k.persona.penjelasan} · dasar skor ${bobotTerpakaiPct}% dari bobot punya data` });

  return { score: Math.max(0, Math.min(100, Math.round(score))), checklist, komponen, bobotTerpakaiPct };
}
