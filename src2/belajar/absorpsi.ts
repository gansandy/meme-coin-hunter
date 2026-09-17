// ABSORPSI SESUDAH DISTRIBUSI (user 12 Sep 2026, $ALLINU/RugDalio: "pada waktu di bawah itu harga tidak turun padahal banyak yang
// jual di bawah — itu bagus, yang model begini kalau ada wajib kamu beritahu").
//
// ── PERBAIKAN FIDELITY 17 Sep 2026 (review Astra `astra/usulan/20260917-pdf-fidelity-profit.md` §2 + §3) ──
// GATE LAMA memakai HITUNGAN `sells1h`/`buys1h` (jumlah transaksi). Itu bisa berlawanan arah dengan nominal:
// seribu beli kecil yang menyerap satu jual besar GAGAL rasio hitungan, padahal justru itu absorpsi. Gate baru:
//   • TEKANAN JUAL dalam USD (bukan hitungan) dari bin TERTUTUP 5 mnt — tape swap `wb_tape`/`rh_swap` bila ada,
//     kalau tidak `mikro_token` yang SUDAH disaring agar intervalnya tidak tumpang tindih (rolling ≠ interval);
//   • RESPONS HARGA dinormalisasi kedalaman: poin-persen penurunan harga per 1 % likuiditas yang dijual,
//     periode kini (30 mnt) DIBANDINGKAN periode sebelumnya (30 mnt sebelumnya, tidak tumpang tindih).
//     Absorpsi = tekanan yang sama menghasilkan penurunan yang jauh lebih kecil, atau harga malah naik.
//   • HITUNGAN transaksi & cohort holder/KOL turun pangkat menjadi PELENGKAP (dilaporkan, tidak menggerbang).
//   • Tanpa data USD → `status: "unknown"` dan `ok = false`. UNKNOWN BUKAN absorpsi (koreksi Astra: "'HOLD ketika
//     absorpsi' tidak berlaku jika data hilang disangka penjual mengering"). TIDAK PERNAH membuka posisi.
//     Keputusan direktur 17 Sep: untuk trading MANUAL pemilik, kartu berlabel `🧲 ABSORPSI — KANDIDAT
//     (arus USD: UNKNOWN, dari hitungan saja)` tetap boleh dikirim bila seluruh syarat LAIN yang terukur lulus
//     dan tekanan jual versi hitungan tx nyata — maks 4/jam, saklar `absorpsi.kartuObservasi` (default true).
// Catatan Astra §3 yang dipakai: ΔPrice/NetFlow tidak stabil saat net ≈ 0 → denominator di sini adalah tekanan
// JUAL (selalu ≥ 0), dengan ambang nominal minimum; ukuran ini ASOSIASI, bukan estimasi dampak kausal.
//
// Syarat lain tetap (config absorpsi.*): sudah turun turunMinPct–turunMaksPct dari puncak 24 j, harga bertahan
// dalam jendela, likuiditas tidak anjlok, holder tidak ambruk, volume/likuiditas minimum, KOL beli ≤ butuhKolBeliJam.
// Hasil: kartu ke chat sinyal + Telegram (dedup jedaJam/token), catatSinyal sumber "absorpsi", watchlist runner
// tier 1, dan kandidat agen saran.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { binTertutup, saringTumpangTindih, type BarisArus } from "./arusBin.js";
import { bandingkanDepthAsOf, periodeDenganDepth, type BandingDepth, type TitikDepth } from "../keputusan/depthAsOf.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";
import { ambilJatahKartuObservasi, MAKS_KARTU_OBSERVASI, muatTape } from "./secondWave.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { lantaiMoonbagPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import type { TradePlan } from "../dagang/strategi.js";
import { kualitasWalletToken } from "./walletKonfirmasi.js";
import { catatSinyal } from "./sinyal.js";
import { pantauTokenManual } from "./cekToken.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usdK = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

/**
 * Ambang gate absorpsi versi USD — DIBEKUKAN 17 Sep 2026 (angka kami, bukan PDF).
 * Metadata pembekuan (rationale/versi/waktu/universe/kasus desain yang sudah dilihat) ada di
 * `src2/keputusan/aturanVersi.ts` → `ABSORPSI-2`; tiap keputusan mencatat versi itu di shadow ledger.
 * ABSORPSI-2 (18 Sep 2026) hanya mengubah PENGUKURAN kedalaman menjadi as-of awal periode — ambang
 * 3000/0,6/30 mnt TIDAK diubah, dan hasil ABSORPSI-1 tidak boleh disambung dengan hasil ABSORPSI-2.
 */
export const AMBANG_ABSORPSI = {
  binMenit: 5,            // lebar bin tertutup
  periodeMenit: 30,       // periode "kini"; periode pembanding = 30 mnt SEBELUMNYA (tidak tumpang tindih)
  jualMinUsd: 3_000,      // tekanan jual minimum agar denominator stabil (Astra §3)
  membaikMaks: 0.6,       // tekanan harga per 1 % kedalaman harus ≤ 60 % periode sebelumnya
  lpUbahMaksPct: 25,      // LP berubah lebih dari ini di tengah → dua periode TIDAK SEBANDING (Astra §4)
} as const;
/** Nilai ambang apa adanya untuk pencatatan versi (mendeteksi drift diam-diam). */
export const NILAI_AMBANG_ABSORPSI: Record<string, number | string> = {
  binMenit: AMBANG_ABSORPSI.binMenit, periodeMenit: AMBANG_ABSORPSI.periodeMenit,
  jualMinUsd: AMBANG_ABSORPSI.jualMinUsd, membaikMaks: AMBANG_ABSORPSI.membaikMaks,
  lpUbahMaksPct: AMBANG_ABSORPSI.lpUbahMaksPct, depth: "as-of awal periode",
};

/** Arus satu periode TERTUTUP [t0, t1) dalam USD, beserta respons harga yang dinormalisasi kedalaman. */
export interface PeriodeArus {
  t0: number; t1: number;
  beliUsd: number; jualUsd: number; netUsd: number;
  hargaAwal: number | null; hargaAkhir: number | null; dHargaPct: number | null;
  /**
   * poin-persen PENURUNAN harga per 1 % kedalaman yang dijual; negatif = harga naik meski ada jual.
   * Kedalaman yang dipakai = depth AS-OF AWAL periode ini (`depthAwal`), BUKAN likuiditas terkini.
   */
  tekanPerPctLiq: number | null;
  /** depth (TVL pool — PROKSI, bukan executable depth) yang diketahui pada AWAL periode; null = UNKNOWN. */
  depthAwal: number | null;
  /** depth pada AKHIR periode — hanya untuk memeriksa perubahan LP di tengah. */
  depthAkhir: number | null;
  sumber: string; cakupanUsd: number; binTerukur: number; dibuangTumpangTindih: number;
}

export interface HasilAbsorpsi {
  tokenId: number; ok: boolean; status: "terukur" | "unknown"; alasan: string[]; unknown: string[];
  /** Bagian `alasan` yang berasal dari GATE INTI (tekanan jual/respons harga) — sisanya = syarat kondisi pasar. */
  gerbangInti: string[];
  /** Perbandingan respons harga dua periode dengan depth AS-OF masing-masing; null = arus tidak terbaca. */
  banding: BandingDepth | null;
  /** ts snapshot TERAKHIR yang dipakai (quote_at) — bukan `now`. null = tidak ada snapshot. */
  snapPada: number | null;
  drawdownPct: number | null; rentangPct: number | null; perubahanPct: number | null;
  /** HITUNGAN transaksi 1 jam — PELENGKAP saja, tidak menggerbang (bisa berlawanan dengan nominal). */
  sells1h: number | null; buys1h: number | null;
  holder0: number | null; holder1: number | null; liqPct: number | null;
  kini: PeriodeArus | null; sblm: PeriodeArus | null;
  /** tekanan kini ÷ tekanan sebelumnya; < 1 = jual yang sama menekan harga lebih sedikit. */
  rasioTekan: number | null;
}

/**
 * Arus USD satu periode tertutup. Sumber 1 = tape swap mentah (`wb_tape`/`rh_swap`): tiap baris satu swap,
 * mustahil tumpang tindih. Sumber 2 = `mikro_token` (agregat interval RH/BSC) — DISARING dulu dengan
 * `saringTumpangTindih` pada rentang blok, karena baris yang tumpang tindih akan menghitung jual dua kali.
 */
function arusPeriode(token: TokenRow, t0: number, t1: number, hargaPada: (t: number) => number | null): PeriodeArus | null {
  const db = getDb();
  const binMs = AMBANG_ABSORPSI.binMenit * 60e3;
  const hargaAwal = hargaPada(t0), hargaAkhir = hargaPada(t1);
  const dHargaPct = hargaAwal !== null && hargaAkhir !== null && hargaAwal > 0 ? (hargaAkhir / hargaAwal - 1) * 100 : null;
  const rakit = (beliUsd: number, jualUsd: number, sumber: string, cakupanUsd: number, binTerukur: number, dibuang: number): PeriodeArus => ({
    t0, t1, beliUsd, jualUsd, netUsd: beliUsd - jualUsd, hargaAwal, hargaAkhir, dHargaPct,
    tekanPerPctLiq: null, depthAwal: null, depthAkhir: null, sumber, cakupanUsd, binTerukur, dibuangTumpangTindih: dibuang,
  });
  const tape = muatTape(token, t0, t1);
  if (tape.sumber !== null) {
    const ring = binTertutup(tape.rows as BarisArus[], t0, t1, binMs);
    if (ring.binTerukur > 0) return rakit(ring.beliUsd, ring.jualUsd, tape.sumber, ring.cakupanUsd, ring.binTerukur, 0);
  }
  const mk = db.prepare(
    "SELECT ts, blok_dari, blok_sampai, beli_usd, jual_usd FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts",
  ).all(token.id, t0, t1) as Array<{ ts: number; blok_dari: number | null; blok_sampai: number | null; beli_usd: number | null; jual_usd: number | null }>;
  if (!mk.length) return null;
  // ROLLING ≠ INTERVAL: hanya baris dengan rentang blok yang jelas & tidak tumpang tindih boleh dijumlahkan.
  const berlabel = mk.filter((r) => r.blok_dari !== null && r.blok_sampai !== null);
  if (berlabel.length < mk.length) return null;                         // sebagian tanpa rentang → tidak bisa dipastikan
  const { pakai, dibuang } = saringTumpangTindih(berlabel.map((r) => ({ mulai: r.blok_dari!, selesai: r.blok_sampai!, r })));
  let beli = 0, jual = 0, terukur = 0, adaUsd = 0;
  for (const x of pakai) {
    if (x.r.beli_usd === null && x.r.jual_usd === null) continue;       // MISSING ≠ ZERO
    beli += x.r.beli_usd ?? 0; jual += x.r.jual_usd ?? 0; terukur++; adaUsd++;
  }
  if (terukur === 0) return null;
  return rakit(beli, jual, "mikro_token", pakai.length ? adaUsd / pakai.length : 0, terukur, dibuang);
}

/** Nilai satu token (murni dari DB). */
export function nilaiAbsorpsi(tokenId: number, now = Date.now()): HasilAbsorpsi {
  const cfg = getConfig().absorpsi;
  const db = getDb();
  const out: HasilAbsorpsi = { tokenId, ok: false, status: "unknown", alasan: [], unknown: [], gerbangInti: [], banding: null, snapPada: null, drawdownPct: null, rentangPct: null, perubahanPct: null, sells1h: null, buys1h: null, holder0: null, holder1: null, liqPct: null, kini: null, sblm: null, rasioTekan: null };
  const snap = db.prepare("SELECT ts, price_usd p, holder_count h, buys1h b, sells1h s, liquidity_usd l, vol1h_usd v FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, now - 24 * 3600e3, now) as Array<{ ts: number; p: number; h: number | null; b: number | null; s: number | null; l: number | null; v: number | null }>;
  if (snap.length < 6) { out.alasan.push("snapshot < 6"); return out; }
  const akhir = snap[snap.length - 1]!;
  out.snapPada = akhir.ts;
  if (now - akhir.ts > 20 * 60e3) { out.alasan.push("snapshot terakhir > 20 mnt"); return out; }
  const puncak = Math.max(...snap.map((s) => s.p));
  out.drawdownPct = Math.round((1 - akhir.p / puncak) * 100);
  const jendela = snap.filter((s) => s.ts >= now - cfg.jendelaMenit * 60e3);
  if (jendela.length < 4) { out.alasan.push(`titik jendela ${jendela.length} < 4`); return out; }
  const hi = Math.max(...jendela.map((s) => s.p)), lo = Math.min(...jendela.map((s) => s.p));
  out.rentangPct = Math.round((hi / lo - 1) * 100);
  out.perubahanPct = Math.round((akhir.p / jendela[0]!.p - 1) * 100);
  out.sells1h = akhir.s; out.buys1h = akhir.b;
  const duaJam = snap.filter((s) => s.ts >= now - 2 * 3600e3);
  out.holder0 = duaJam.find((s) => s.h)?.h ?? null; out.holder1 = akhir.h ?? null;
  const liq0 = duaJam.find((s) => s.l)?.l ?? null; out.liqPct = liq0 && akhir.l ? Math.round((akhir.l / liq0) * 100) : null;

  // ── ARUS USD + RESPONS HARGA pada dua periode TERTUTUP yang TIDAK tumpang tindih ──
  const token = getTokenById(tokenId);
  const P = AMBANG_ABSORPSI.periodeMenit * 60e3;
  const hargaPada = (t: number): number | null => {
    let hasil: number | null = null;
    for (const s of snap) { if (s.ts <= t) hasil = s.p; else break; }
    return hasil ?? (snap.length ? snap[0]!.p : null);
  };
  if (token) {
    out.kini = arusPeriode(token, now - P, now, hargaPada);
    out.sblm = arusPeriode(token, now - 2 * P, now - P, hargaPada);
  }
  // DEPTH AS-OF (Astra §4): tiap periode dinormalisasi dengan kedalaman yang DIKETAHUI PADA AWAL periode itu —
  // bukan likuiditas TERKINI untuk keduanya (itu membuat perubahan LP menyamar sebagai perubahan respons).
  const deretDepth: TitikDepth[] = snap.map((s) => ({ ts: s.ts, depthUsd: s.l }));
  const periode = (a: PeriodeArus | null, t0: number, t1: number) => periodeDenganDepth(deretDepth, {
    t0, t1,
    hargaAwal: a?.hargaAwal ?? hargaPada(t0), hargaAkhir: a?.hargaAkhir ?? hargaPada(t1),
    jualUsd: a ? a.jualUsd : null, beliUsd: a ? a.beliUsd : null,
  });
  const pKini = periode(out.kini, now - P, now), pSblm = periode(out.sblm, now - 2 * P, now - P);
  const banding = bandingkanDepthAsOf(pKini, pSblm, { jualMinUsd: AMBANG_ABSORPSI.jualMinUsd, lpUbahMaksPct: AMBANG_ABSORPSI.lpUbahMaksPct });
  out.banding = banding;
  const tanda = (v: number | null): number | null => (v === null ? null : -v);   // positif = harga TURUN saat dijual
  if (out.kini) { out.kini.depthAwal = pKini.depthAwal; out.kini.depthAkhir = pKini.depthAkhir; out.kini.tekanPerPctLiq = tanda(banding.kini.perPctDepth); }
  if (out.sblm) { out.sblm.depthAwal = pSblm.depthAwal; out.sblm.depthAkhir = pSblm.depthAkhir; out.sblm.tekanPerPctLiq = tanda(banding.sblm.perPctDepth); }
  const tKini = out.kini?.tekanPerPctLiq ?? null, tSblm = out.sblm?.tekanPerPctLiq ?? null;
  out.rasioTekan = banding.rasio;

  // ── syarat kondisi pasar (snapshot) ──
  if (out.drawdownPct < cfg.turunMinPct) out.alasan.push(`baru turun ${out.drawdownPct}% dari puncak (min ${cfg.turunMinPct}%)`);
  if (out.drawdownPct > cfg.turunMaksPct) out.alasan.push(`turun ${out.drawdownPct}% dari puncak — bangkai, bukan absorpsi`);
  if ((akhir.v ?? 0) < cfg.volMin1jUsd) out.alasan.push(`volume 1 jam ${Math.round(akhir.v ?? 0)} < ${cfg.volMin1jUsd}`);
  if ((akhir.l ?? 0) < cfg.liqMinUsd) out.alasan.push(`likuiditas ${Math.round(akhir.l ?? 0)} < ${cfg.liqMinUsd}`);
  if (cfg.butuhKolBeliJam > 0) {
    const kol = token ? db.prepare("SELECT 1 FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ? LIMIT 1").get(token.address, now - cfg.butuhKolBeliJam * 3600e3) : null;
    if (!kol) out.alasan.push(`belum ada KOL beli dalam ${cfg.butuhKolBeliJam} jam`);
  }
  if (out.rentangPct > cfg.rentangMaksPct) out.alasan.push(`harga tidak tertahan (rentang ${out.rentangPct}% > ${cfg.rentangMaksPct}%)`);
  if (out.perubahanPct < -cfg.turunJendelaMaksPct) out.alasan.push(`harga masih turun ${out.perubahanPct}% dalam jendela`);
  if (out.holder0 !== null && out.holder1 !== null && out.holder1 < out.holder0 * 0.98) out.alasan.push(`holder turun ${out.holder0}→${out.holder1}`);
  if (out.liqPct !== null && out.liqPct < 80) out.alasan.push(`likuiditas tinggal ${out.liqPct}% dari 2 jam lalu`);

  // ── GATE INTI: tekanan jual USD + respons harga (bukan hitungan transaksi), depth AS-OF awal tiap periode ──
  // `inti()` menandai alasan yang berasal dari gate ini, supaya "syarat kondisi pasar sudah lulus" bisa dibaca
  // terpisah oleh shadow ledger (kandidat yang memenuhi definisi beku kecuali pemicunya tetap wajib dicatat).
  const inti = (s: string): void => { out.gerbangInti.push(s); out.alasan.push(s); };
  if (out.kini === null || out.sblm === null) out.unknown.push("arus USD per bin tidak tersedia (tape swap/mikro) untuk dua periode");
  else if (pKini.depthAwal === null || pSblm.depthAwal === null) out.unknown.push("kedalaman pada AWAL periode tidak diketahui — respons harga tidak bisa dinormalisasi (UNKNOWN, bukan nol)");
  else if (out.kini.jualUsd < AMBANG_ABSORPSI.jualMinUsd) inti(`tekanan jual $${Math.round(out.kini.jualUsd)} < $${AMBANG_ABSORPSI.jualMinUsd} (belum ada yang perlu diserap)`);
  else if (out.kini.jualUsd < cfg.rasioJualBeli * out.kini.beliUsd) inti(`jual $${Math.round(out.kini.jualUsd)} < ${cfg.rasioJualBeli}× beli $${Math.round(out.kini.beliUsd)} — bukan fase tekanan jual`);
  else if (banding.status === "TAK_SEBANDING") out.unknown.push(`dua periode TIDAK SEBANDING — ${banding.detail}`);
  else if (tKini === null) out.unknown.push(`respons harga periode kini tidak terukur (${banding.kini.unknown.join("; ") || "-"})`);
  else if (tKini > 0 && tSblm === null) out.unknown.push(`respons harga periode pembanding tidak terukur (${banding.sblm.unknown.join("; ") || "tidak ada baseline"})`);
  else if (tKini > 0 && out.rasioTekan !== null && out.rasioTekan > AMBANG_ABSORPSI.membaikMaks) {
    inti(`respons harga belum membaik: ${tKini.toFixed(2)} vs ${tSblm!.toFixed(2)} poin-% per 1 % kedalaman dijual pada depth as-of awal periode (rasio ${out.rasioTekan.toFixed(2)} > ${AMBANG_ABSORPSI.membaikMaks})`);
  } else if (tKini > 0 && out.rasioTekan === null) out.unknown.push("baseline respons harga tidak positif — perbandingan antarperiode tidak sahih");

  out.status = out.unknown.length ? "unknown" : "terukur";
  out.ok = out.status === "terukur" && out.alasan.length === 0;
  return out;
}

export const KODE_AB = "AB";
export interface BuktiAkumulasi { n: number; daftar: string[]; holder: string | null; kolMenambah: string | null; walletMenambah: string | null; arusBalik: string | null }
/** Akumulasi terkonfirmasi? Bukti dari DB: holder naik, KOL menambah, wallet dikenal menambah (walletQ), arus berbalik. */
export function buktiAkumulasi(t: TokenRow, h: HasilAbsorpsi, now = Date.now()): BuktiAkumulasi {
  const cfg = getConfig().absorpsi.ab;
  const db = getDb();
  const out: BuktiAkumulasi = { n: 0, daftar: [], holder: null, kolMenambah: null, walletMenambah: null, arusBalik: null };
  if (h.holder0 !== null && h.holder1 !== null && h.holder0 > 0 && h.holder1 >= h.holder0 * (1 + cfg.holderNaikPct / 100)) { out.holder = `holder ${h.holder0}→${h.holder1} (+${Math.round((h.holder1 / h.holder0 - 1) * 100)}%)`; out.daftar.push(out.holder); }
  const kol = db.prepare("SELECT handle, count(*) n, max(pada) terakhir FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ? GROUP BY handle HAVING n >= 2 AND terakhir > ? ORDER BY terakhir DESC LIMIT 3").all(t.address, now - 24 * 3600e3, now - 3 * 3600e3) as Array<{ handle: string; n: number }>;
  if (kol.length) { out.kolMenambah = kol.map((k) => `${k.handle} ${k.n}×`).join(", "); out.daftar.push(`KOL menambah: ${out.kolMenambah}`); }
  try { const wq = kualitasWalletToken(t.id, now); const rep = wq.repeatBuyers.filter((r) => r.menambah); if (rep.length) { out.walletMenambah = `${rep.length} wallet dikenal menambah${wq.skor !== null ? ` (walletQ ${wq.skor})` : ""}`; out.daftar.push(out.walletMenambah); } } catch { /* stub */ }
  // arus berbalik dinilai dalam USD (hitungan tx tidak dipakai lagi sebagai bukti — Astra §2)
  if (h.kini !== null && h.kini.netUsd > 0) { out.arusBalik = `arus berbalik: netto +$${Math.round(h.kini.netUsd)} dalam ${AMBANG_ABSORPSI.periodeMenit} mnt (beli $${Math.round(h.kini.beliUsd)} vs jual $${Math.round(h.kini.jualUsd)})`; out.daftar.push(out.arusBalik); }
  out.n = out.daftar.length;
  return out;
}

/** Buka posisi paper AB. Kunci per token kunciJam, maks maksPosisi terbuka. h boleh null (pemicu alert tanpa penilaian absorpsi). */
export async function bukaPosisiAB(t: TokenRow, h: HasilAbsorpsi | null, b: BuktiAkumulasi, now: number, hargaTrader?: number): Promise<number | null> {
  const cfg = getConfig().absorpsi.ab;
  if (!cfg.aktif || !cfg.chains.includes(t.chain)) return null;
  const kunci = `uji_${KODE_AB}_${t.id}`;
  if (now - Number(kvGet(kunci) ?? 0) < cfg.kunciJam * 3600e3) return null;
  const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_AB).length;
  if (buka >= cfg.maksPosisi) { logger.info(`AB lewat $${t.symbol ?? "?"}: slot penuh (${buka}/${cfg.maksPosisi})`); return null; }
  if (!(t.price_usd && t.price_usd > 0)) return null;
  kvSet(kunci, String(now));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${KODE_AB}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: cfg.slPct, slStrukturalPrice: null,
    tps: tpsStandar(t.chain),
    trailingPct: trailingStandarPct(), expiresAtMs: now + 3600e3, hargaSaatRencana: t.price_usd,
    catatan: [`Varian AB: ${h ? `absorpsi (−${h.drawdownPct}% dari puncak 24j, jual $${Math.round(h.kini?.jualUsd ?? 0)} vs beli $${Math.round(h.kini?.beliUsd ?? 0)} per ${AMBANG_ABSORPSI.periodeMenit} mnt, respons ${h.rasioTekan !== null ? `${h.rasioTekan.toFixed(2)}× periode sebelumnya` : "UNKNOWN"}, rentang ${h.rentangPct}%) + ` : ""}akumulasi (${b.daftar.join("; ")}). SL −${cfg.slPct}% (dasar jebol), TP baku, time stop ${cfg.timeStopMenit} mnt.`],
  };
  const pos = await bukaPosisiUji(t, plan, KODE_AB, undefined, hargaTrader);
  if (!pos) return null;
  kvSet(`varian_posisi_${pos.id}`, KODE_AB);
  kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_AB, timeStopMenit: cfg.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() });
  kvSetJson(`ab_bukti_${pos.id}`, { absorpsi: h, akumulasi: b, pada: now });
  return pos.id;
}

/**
 * SHADOW LEDGER — "memenuhi definisi beku" untuk absorpsi = seluruh syarat KONDISI PASAR (drawdown, rentang,
 * volume, likuiditas, holder, KOL) lulus. Gerbang inti (tekanan jual & respons harga) boleh gagal atau UNKNOWN:
 * justru itu yang sedang diukur. Dicatat SEBELUM dan TANPA memandang apakah kartunya jadi dikirim.
 */
export function pasarLulusAbsorpsi(h: HasilAbsorpsi): boolean {
  return h.alasan.filter((a) => !h.gerbangInti.includes(a)).length === 0;
}

function rekamObservasiAb(t: TokenRow, h: HasilAbsorpsi, now: number, kartu: boolean, posisi: boolean): void {
  const cfg = getConfig().absorpsi;
  const entry = t.price_usd ?? null;
  const hilang: Array<"harga" | "tape" | "depth" | "holder"> = [];
  if (!(entry !== null && entry > 0)) hilang.push("harga");
  if (h.kini === null || h.sblm === null) hilang.push("tape");
  if (h.kini?.depthAwal == null || h.sblm?.depthAwal == null) hilang.push("depth");
  if (h.holder0 === null || h.holder1 === null) hilang.push("holder");
  // Gerbang TERUKUR: kondisi pasar selalu terukur; tiga gerbang inti hanya terukur bila tidak ada UNKNOWN.
  const intiTerukur = h.unknown.length === 0;
  const observedMax = 1 + (intiTerukur ? 3 : 0);
  const observedScore = (pasarLulusAbsorpsi(h) ? 1 : 0) + (intiTerukur ? Math.max(0, 3 - h.gerbangInti.length) : 0);
  catatObservasi({
    varian: "AB", aturan: "ABSORPSI", nilaiAmbang: NILAI_AMBANG_ABSORPSI, pada: now,
    chain: t.chain, ca: t.address, tokenId: t.id, symbol: t.symbol ?? null,
    status: h.ok ? "lulus" : h.status === "unknown" ? "observasi" : "ditolak",
    missingRequired: h.unknown, hilang, alasan: [...h.alasan, ...h.unknown].join("; ") || "seluruh gerbang lulus",
    observedScore, observedMax, coverage: h.kini?.cakupanUsd ?? null,
    entryHarga: entry, entrySumber: "token_snapshots (harga terakhir)",
    quotePada: h.snapPada, pemicuPada: now, alertDilihatPada: null,
    horizonJam: HORIZON_BEKU.AB,
    invalidasiHarga: entry !== null && entry > 0 ? entry * (1 - cfg.ab.slPct / 100) : null,
    tp1Harga: null, tp2Harga: null, kartuDikirim: kartu, posisiDibuka: posisi,
    catatan: h.banding ? `depth as-of (${h.banding.status}): ${h.banding.detail}` : "arus USD tidak terbaca",
  });
}

/** Job 5 mnt: periksa token ber-alert KOL 24 jam (+ posisi terbuka), kirim kartu bila absorpsi terpenuhi. */
export async function absorpsiTick(): Promise<void> {
  const cfg = getConfig().absorpsi;
  if (!cfg.aktif) return;
  const db = getDb();
  const now = Date.now();
  const kandidat = db.prepare(`SELECT DISTINCT t.id FROM tokens t JOIN kol_alert a ON lower(a.ca) = lower(t.address) AND (a.chain IS NULL OR a.chain = t.chain)
    WHERE a.pada > ? AND a.arah = 'beli' AND t.status <> 'RUGGED' AND t.mcap_usd IS NOT NULL AND t.mcap_usd BETWEEN ? AND ?`).all(now - 24 * 3600e3, cfg.mcapMinUsd, cfg.mcapMaksUsd) as Array<{ id: number }>;
  let nOk = 0, nDinilai = 0, nUnknown = 0, nKandidat = 0;
  for (const { id } of kandidat.slice(0, 400)) {
    const h = nilaiAbsorpsi(id, now);
    if (h.alasan[0]?.startsWith("snapshot")) continue;
    nDinilai++;
    // SHADOW LEDGER lebih dulu: kandidat dicatat walau kartunya nanti tidak dikirim (kuota/jeda/saklar).
    const tokLedger = getTokenById(id);
    if (tokLedger && pasarLulusAbsorpsi(h)) rekamObservasiAb(tokLedger, h, now, false, false);
    // UNKNOWN ≠ ABSORPSI. Tanpa arus USD + respons harga terukur kita TIDAK PERNAH menyebutnya absorpsi dan
    // TIDAK PERNAH membuka posisi. Keputusan direktur 17 Sep: kartu KANDIDAT berlabel eksplisit tetap boleh
    // dikirim untuk trading manual pemilik — hanya bila seluruh syarat LAIN yang terukur lulus, tekanan jual
    // versi hitungan tx tetap nyata, maks MAKS_KARTU_OBSERVASI per jam, dan `absorpsi.kartuObservasi` menyala.
    if (h.status === "unknown") {
      nUnknown++;
      const t = getTokenById(id); if (!t) continue;
      const bolehObservasi = (cfg as { kartuObservasi?: boolean }).kartuObservasi ?? true;
      const s1 = h.sells1h ?? 0, b1 = h.buys1h ?? 0;
      const jualNyataHitungan = s1 >= cfg.minJual1j && s1 >= cfg.rasioJualBeli * b1;
      if (!bolehObservasi || h.alasan.length > 0 || !jualNyataHitungan) continue;
      const kunciK = `absorpsi_kandidat_kirim_${id}`;
      if (now - Number(kvGet(kunciK) ?? 0) < cfg.jedaJam * 3600e3) continue;
      if (!ambilJatahKartuObservasi("absorpsi_kartu_observasi_jam", MAKS_KARTU_OBSERVASI, now)) continue;
      kvSet(kunciK, String(now));
      nKandidat++;
      const teksK = `🧲 ABSORPSI — KANDIDAT (arus USD: UNKNOWN, dari hitungan saja) $${t.symbol ?? "?"} (${t.chain})\n` +
        `BUKAN absorpsi terkonfirmasi: ${h.unknown.join("; ")}.\n` +
        `MC ${usdK(t.mcap_usd)} (−${h.drawdownPct}% dari puncak 24 jam) · harga ${h.perubahanPct! >= 0 ? "+" : ""}${h.perubahanPct}% dalam ${cfg.jendelaMenit} mnt (rentang ${h.rentangPct}%)` +
        `${h.holder0 !== null && h.holder1 !== null ? ` · holder ${h.holder0}→${h.holder1}` : ""}${h.liqPct !== null ? ` · liq ${h.liqPct}% dari 2 jam lalu` : ""}\n` +
        `Hitungan tx 1 jam: jual ${s1} vs beli ${b1} (HITUNGAN, bukan nominal — seribu beli kecil bisa menyerap satu jual besar tanpa terlihat di sini).\n` +
        `Tidak ada posisi paper/live dibuka dari kartu ini.\n\`${t.address}\`\nhttps://gmgn.ai/${gmgnPath(t.chain)}/token/${t.address}`;
      notify(teksK); notifySinyal(teksK);
      rekamObservasiAb(t, h, now, true, false);          // kartu = SUBSET ledger, ditandai di baris yang sama
      continue;
    }
    if (!h.ok) continue;
    nOk++;
    const kunci = `absorpsi_kirim_${id}`;
    if (now - Number(kvGet(kunci) ?? 0) < cfg.jedaJam * 3600e3) continue;
    kvSet(kunci, String(now));
    const t = getTokenById(id); if (!t) continue;
    const kol = db.prepare("SELECT handle, arah, size_usd, pada FROM kol_alert WHERE lower(ca) = lower(?) AND pada > ? ORDER BY pada DESC LIMIT 6").all(t.address, now - 3 * 3600e3) as Array<{ handle: string; arah: string; size_usd: number | null; pada: number }>;
    const kolTeks = kol.length ? kol.map((k) => `${k.handle} ${k.arah} ${usdK(k.size_usd)}`).join(", ") : "belum ada 3 jam terakhir";
    // AKUMULASI TERKONFIRMASI → varian AB membuka posisi paper (user 12 Sep 2026)
    const bukti = buktiAkumulasi(t, h, now);
    const minBukti = getConfig().absorpsi.ab.minBukti;
    let posAb: number | null = null;
    if (bukti.n >= minBukti && getConfig().absorpsi.ab.dariAbsorpsi) { try { posAb = await bukaPosisiAB(t, h, bukti, now); } catch (err) { logger.warn({ err: String(err) }, "AB gagal membuka"); } }
    const teksAkum = bukti.n ? `Akumulasi: ${bukti.daftar.join("; ")}${posAb ? `\n🎯 Varian AB membuka posisi paper #${posAb} (absorpsi + akumulasi terkonfirmasi)` : bukti.n < minBukti ? ` — bukti ${bukti.n}/${minBukti}, belum masuk` : ""}` : "Akumulasi belum terkonfirmasi — pantau: tunggu KOL/holder menambah di harga ini";
    try { catatSinyal({ tokenId: id, sumber: "absorpsi", kekuatan: h.drawdownPct, detail: `dd ${h.drawdownPct}% jualUSD ${Math.round(h.kini?.jualUsd ?? 0)} beliUSD ${Math.round(h.kini?.beliUsd ?? 0)} rasioTekan ${h.rasioTekan?.toFixed(2) ?? "?"} rentang ${h.rentangPct}%` }); } catch { /* opsional */ }
    try { await pantauTokenManual(t.address, t.chain, "absorpsi"); } catch { /* chain di luar watchlist */ }
    const per = AMBANG_ABSORPSI.periodeMenit;
    const arus = h.kini && h.sblm
      ? `${per} mnt terakhir: jual ${usdK(h.kini.jualUsd)} vs beli ${usdK(h.kini.beliUsd)} (netto ${h.kini.netUsd >= 0 ? "+" : ""}${usdK(Math.abs(h.kini.netUsd))}), harga ${h.kini.dHargaPct !== null ? `${h.kini.dHargaPct >= 0 ? "+" : ""}${h.kini.dHargaPct.toFixed(1)}%` : "?"}\n` +
        `Respons harga per 1 % kedalaman yang dijual: ${h.kini.tekanPerPctLiq?.toFixed(2) ?? "?"} sekarang vs ${h.sblm.tekanPerPctLiq?.toFixed(2) ?? "?"} pada ${per} mnt sebelumnya${h.rasioTekan !== null ? ` (${h.rasioTekan.toFixed(2)}×)` : ""}\n` +
        `Sumber arus: ${h.kini.sumber}, cakupan USD ${(h.kini.cakupanUsd * 100).toFixed(0)} %${h.kini.dibuangTumpangTindih ? `, ${h.kini.dibuangTumpangTindih} interval tumpang tindih dibuang` : ""}`
      : "Arus USD tidak terukur";
    const teks = `🧲 ABSORPSI $${t.symbol ?? "?"} (${t.chain}) — jual besar tidak lagi menekan harga.\n` +
      `MC ${usdK(t.mcap_usd)} (−${h.drawdownPct}% dari puncak 24 jam) · harga ${h.perubahanPct! >= 0 ? "+" : ""}${h.perubahanPct}% dalam ${cfg.jendelaMenit} mnt (rentang ${h.rentangPct}%)` +
      `${h.holder0 !== null && h.holder1 !== null ? ` · holder ${h.holder0}→${h.holder1}` : ""}${h.liqPct !== null ? ` · liq ${h.liqPct}% dari 2 jam lalu` : ""}\n` +
      `${arus}\n` +
      `Pelengkap (BUKAN gerbang): hitungan tx 1 jam jual ${h.sells1h ?? "?"} vs beli ${h.buys1h ?? "?"}\n` +
      `KOL 3 jam terakhir: ${kolTeks}\n${teksAkum}\n\`${t.address}\`\nhttps://gmgn.ai/${gmgnPath(t.chain)}/token/${t.address}`;
    notify(teks); notifySinyal(teks);
    rekamObservasiAb(t, h, now, true, posAb !== null);
  }
  if (nDinilai) logger.info(`absorpsi: ${nDinilai} token dinilai, ${nOk} memenuhi, ${nUnknown} UNKNOWN (arus USD/respons harga tidak terukur — bukan absorpsi), ${nKandidat} kartu KANDIDAT berlabel`);
}

/**
 * AB v3 — pemicu ALERT BELI KOL (user 12 Sep 2026: "salah satunya harus ada KOL… jika KOL makin banyak bisa jadi runner").
 * Backtest 14 hari (686 alert dengan snapshot ≤30 mnt): alert + holder naik ≥3 %/2 jam → 57 % ≥1,8× (mcap ≤ $1 jt), win 55 %,
 * exit 1,25/$; semua alert 36 %. Dip dan absorpsi mikro dicatat sebagai keterangan (bukan syarat). Dipanggil fire-and-forget.
 */
export async function abDariAlert(t: TokenRow, handle: string, inti: boolean, hargaTrader?: number): Promise<number | null> {
  const cfg = getConfig().absorpsi.ab;
  if (!cfg.aktif || !cfg.chains.includes(t.chain)) return null;
  if (cfg.hanyaInti && !inti) return null;
  if ((t.mcap_usd ?? 0) > cfg.mcapMaksUsd) return null;
  const now = Date.now();
  const db = getDb();
  const snap = db.prepare("SELECT ts, holder_count h, price_usd p, buys1h b, sells1h s FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(t.id, now - 2 * 3600e3, now) as Array<{ ts: number; h: number | null; p: number | null; b: number | null; s: number | null }>;
  const dgHolder = snap.filter((x) => x.h);
  if (dgHolder.length < 2) return null;                                   // belum ada dua titik holder dalam 2 jam
  const h0 = dgHolder[0]!.h!, h1 = dgHolder[dgHolder.length - 1]!.h!;
  const holderNaik = h0 > 0 && h1 >= h0 * (1 + cfg.holderNaikPct / 100);
  const bukti: BuktiAkumulasi = { n: 0, daftar: [], holder: null, kolMenambah: null, walletMenambah: null, arusBalik: null };
  if (!holderNaik) return null;
  bukti.holder = `holder ${h0}→${h1} (+${Math.round((h1 / h0 - 1) * 100)}% dalam 2 jam)`; bukti.daftar.push(bukti.holder);
  bukti.kolMenambah = `alert beli @${handle}${inti ? " (inti)" : ""}`; bukti.daftar.push(bukti.kolMenambah);
  const nKol6 = (db.prepare("SELECT count(DISTINCT lower(handle)) n FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ?").get(t.address, now - 6 * 3600e3) as { n: number }).n;
  if (nKol6 >= 2) bukti.daftar.push(`${nKol6} KOL unik beli dalam 6 jam`);
  let h: HasilAbsorpsi | null = null;
  try {
    h = nilaiAbsorpsi(t.id, now);
    if (h.drawdownPct !== null && h.drawdownPct >= 30) bukti.daftar.push(`dip −${h.drawdownPct}% dari puncak 24 jam`);
    if (h.status === "terukur" && h.kini && h.rasioTekan !== null && h.rasioTekan <= AMBANG_ABSORPSI.membaikMaks) {
      bukti.daftar.push(`absorpsi terukur: jual ${usdK(h.kini.jualUsd)} / ${AMBANG_ABSORPSI.periodeMenit} mnt, respons harga ${h.rasioTekan.toFixed(2)}× periode sebelumnya`);
    }
  } catch { h = null; }
  bukti.n = bukti.daftar.length;
  const posId = await bukaPosisiAB(t, null, bukti, now, hargaTrader);
  if (posId) notify(`🧲 AB masuk $${t.symbol ?? "?"} (${t.chain}) #${posId}: ${bukti.daftar.join("; ")}. MC ${usdK(t.mcap_usd)}. SL −${cfg.slPct}%, TP baku, time stop ${cfg.timeStopMenit} mnt.`);
  return posId;
}
