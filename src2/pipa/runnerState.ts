// PIPA FASE 2 — RUNNER STATE (pasca-entry, PIPA-RS-1, 19 Sep 2026). Job 60 dtk, ≤ 6 posisi, kartu "🧭 RUNNER STATE" → topik pascaEntry.
//
// SUBJEK: posisi paper PA (`pipa_antre` TERISI) · posisi LIVE BP terbuka (`live_positions` varian BP — BACA SAJA) · entry manual
// pemilik (`pipa_token` asal manual, status MANUAL_MASUK; `/keluar` menghentikan pemantauan).
// PENERAPAN: HANYA paper PA yang dieksekusi (di tabel `pipa_antre`/`pipa_rs_*`, tanpa eksekutor). BP live & manual = KARTU SARAN
// saja — berkas ini tidak mengimpor eksekutor/GMGN/mesinBp dan tidak pernah menulis ke `positions`/`live_positions`/`badi_plan`.
//
// LAPISAN (dipisah, kontrak PM C): (1) enam cek berurutan pemilik → (2) TIGA STATE dari LIMA KONDISI (bukan dari pita skor;
// konflik = MIXED, data kurang = UNKNOWN, tidak dipaksa) → (3) Runner Score 30/20/15/15/10/10 + pita → (4) akselerasi deret
// as-of (hanya antar-snapshot berhimpunan komponen sama) → (5) TSL struktural kausal → (6) TP parsial = perubahan state.
// Runner Score: komponen hilang TETAP di penyebut (nilai 0 di pembilang) → tidak pernah menaikkan skor (kontrak PM D);
// `skorTerukur` (dinormalisasi ulang) hanya untuk audit. Komponen WAJIB hilang / cakupan < 60 % → pita UNKNOWN.
// Skor ABSOLUT = titik awal walk-forward, BUKAN probabilitas. Modul beku (`runner/metrik.ts`, mikro/*) hanya dipanggil.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import type { BinArus, SwapBaris } from "../keputusan/arusBin.js";
import { hitungStruktur, OPSI_METRIK_DEFAULT, type TitikHarga } from "../runner/metrik.js";
import { cariToken, yieldLoop } from "./alphaMasuk.js";
import { catatGalat } from "./corong.js";
import { kunciCa } from "./identitas.js";
import { kirimKartuPipa } from "./kartu.js";
import { bacaTrade } from "./arusPenuh.js";
import { alatKumpulBaku, kumpulMikro, type AlatKumpul, type DataMikro } from "./mikro/kumpul.js";
import { bermutu, binSampai, clamp, kunciW, lilinTertutup, nilaiAsOf, tierSah, PANJANG_LILIN_MS, type PembeliMikro, type TitikSeri } from "./mikro/tipe.js";
import { nilaiRunnerDetection, type HasilRd, type KirimKartu } from "./runnerDetection.js";
import { akselerasiSkor, type AkselerasiRd, type TitikSkorRd } from "./skorMasuk.js";
import { alatPaBaku, type AlatPa } from "./paperPa.js";

export const VERSI_RS = "PIPA-RS-1";
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const uang = (n: number | null): string => (n === null ? "❔" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
const bulat1 = (x: number): number => Math.round(x * 10) / 10;

// ═══════════════════════════ 1. Enam cek berurutan (MURNI) ═══════════════════════════
export type Arah = "↑↑" | "↑" | "→" | "↓";
export type KodeCekRs = "sellPressure" | "priceResponse" | "liquidity" | "smartWallets" | "newBuyers" | "structure";
export const URUTAN_CEK_RS: KodeCekRs[] = ["sellPressure", "priceResponse", "liquidity", "smartWallets", "newBuyers", "structure"];
export const NAMA_CEK_RS: Record<KodeCekRs, string> = { sellPressure: "SELL PRESSURE", priceResponse: "PRICE IMPACT (price response)", liquidity: "LIQUIDITY", smartWallets: "SMART WALLETS (retensi wallet sama)", newBuyers: "NEW BUYERS", structure: "STRUCTURE" };
export interface CekRs { kode: KodeCekRs; arah: Arah | null; nilai: number | null; bukti: string; mentah: Record<string, unknown> }
const naik = (a: Arah | null): boolean => a === "↑" || a === "↑↑";

export const AMBANG_RS = { kuat: 2, naik: 1.25, turun: 0.8, liqPct: 5, minTekananUsd: 200, minBerprofil: 2, wajibCakupanPct: 60 } as const;
export function arahRasio(kini: number, lalu: number): Arah {
  if (!(lalu > 0)) return kini > 0 ? "↑↑" : "→";
  const r = kini / lalu;
  return r >= AMBANG_RS.kuat ? "↑↑" : r >= AMBANG_RS.naik ? "↑" : r <= AMBANG_RS.turun ? "↓" : "→";
}

export interface MasukanCekRs {
  asOf: number; entryTs: number;
  bin15: ReadonlyArray<BinArus>; seri: ReadonlyArray<TitikSeri>; titik: ReadonlyArray<{ ts: number; harga: number }>;
  pembeli: ReadonlyArray<PembeliMikro> | null; arusBerwallet: boolean;
  /** wallet BERKUALITAS (tier A/B as-of) yang memegang SAAT ENTRY — himpunan tetap; retensi diukur atas wallet yang SAMA. */
  walletEntry: ReadonlyArray<string> | null;
  /** anggota `walletEntry` yang terlihat MENJUAL sejak entry (akumulatif). */
  walletKeluar: ReadonlyArray<string>;
  lalu: { retensi: number | null; nBaruBermutu: number } | null;
  /** cek #7 berlabel KEMUNGKINAN_MIGRASI: penurunan likuiditas pool utama belum terverifikasi ≠ rug ≠ aman → kondisi likuiditas = tak terukur. */
  migrasiBelumVerif: boolean;
}
export interface HasilCekRs { cek: Record<KodeCekRs, CekRs>; beli: Arah | null; volume: Arah | null; responsBeli: Arah | null; retensi: number | null; nBaruBermutu: number; reclaim: boolean; strukturDiAtasSupport: boolean | null }

export function cekRunnerState(m: MasukanCekRs): HasilCekRs {
  const b = binSampai(m.bin15, m.asOf, 4);
  const lengkap = b.length === 4 && b.every((x) => x.beliUsd !== null && x.jualUsd !== null);
  const [l1, l2, k1, k2] = b as [BinArus, BinArus, BinArus, BinArus];
  const jum = (x: BinArus[], f: "beliUsd" | "jualUsd"): number => x.reduce((a, y) => a + (y[f] ?? 0), 0);
  const tak = (kode: KodeCekRs, alasan: string, mentah: Record<string, unknown> = {}): CekRs => ({ kode, arah: null, nilai: null, bukti: `❔ ${alasan}`, mentah });

  // (1) sell pressure + pendamping beli/volume
  let sell: CekRs = tak("sellPressure", "butuh 4 bin 15 m terukur (arus penuh)"); let beli: Arah | null = null; let volume: Arah | null = null;
  let jK = 0, jL = 0, bK = 0, bL = 0;
  if (lengkap) {
    jK = jum([k1, k2], "jualUsd"); jL = jum([l1, l2], "jualUsd"); bK = jum([k1, k2], "beliUsd"); bL = jum([l1, l2], "beliUsd");
    beli = arahRasio(bK, bL); volume = arahRasio(bK + jK, bL + jL);
    const a = arahRasio(jK, jL);
    sell = { kode: "sellPressure", arah: a, nilai: null, bukti: `jual 30 m ${uang(jK)} vs ${uang(jL)} sebelumnya (${a}) · beli ${uang(bK)} vs ${uang(bL)} (${beli})`, mentah: { jualKini: jK, jualLalu: jL, beliKini: bK, beliLalu: bL } };
  }
  // (2) price response — DUA deret terpisah (jual & beli), tidak pernah satu rasio campur (kontrak PM B)
  let resp: CekRs = tak("priceResponse", "arus/harga tidak cukup"); let responsBeli: Arah | null = null;
  if (lengkap) {
    const kol = (["harga", "mc"] as const).find((c) => [l1.mulai, k1.mulai, k2.akhir].every((t) => nilaiAsOf(m.seri, t, c, 25 * 60_000) !== null));
    if (kol) {
      const p0 = nilaiAsOf(m.seri, l1.mulai, kol, 25 * 60_000)!, p1 = nilaiAsOf(m.seri, k1.mulai, kol, 25 * 60_000)!, p2 = nilaiAsOf(m.seri, k2.akhir, kol, 25 * 60_000)!;
      const dL = (p1 / p0 - 1) * 100, dK = (p2 / p1 - 1) * 100;
      const per = (d: number, usd: number): number | null => (usd >= AMBANG_RS.minTekananUsd ? Math.max(0, d) / (usd / 1000) : null);
      const rjK = per(-dK, jK), rjL = per(-dL, jL), rbK = per(dK, bK), rbL = per(dL, bL);
      const arahJual = rjK === null || rjL === null ? null : arahRasio(rjK, rjL);
      responsBeli = rbK === null || rbL === null ? null : arahRasio(rbK, rbL);
      resp = { kode: "priceResponse", arah: arahJual, nilai: null, bukti: `harga ${dK >= 0 ? "+" : ""}${dK.toFixed(1)} % (30 m) · turun per $1k jual ${rjK?.toFixed(3) ?? "❔"} vs ${rjL?.toFixed(3) ?? "❔"} (${arahJual ?? "❔"}) · naik per $1k beli ${rbK?.toFixed(3) ?? "❔"} vs ${rbL?.toFixed(3) ?? "❔"} (${responsBeli ?? "❔"})`, mentah: { dKiniPct: dK, dLaluPct: dL, responsJualKini: rjK, responsJualLalu: rjL, responsBeliKini: rbK, responsBeliLalu: rbL } };
    }
  }
  // (3) liquidity
  let liq: CekRs = tak("liquidity", "likuiditas as-of tidak terukur (snapshot & reserve pool kosong)");
  {
    const kini = nilaiAsOf(m.seri, m.asOf, "liq", 20 * 60_000), dulu = nilaiAsOf(m.seri, m.asOf - 30 * 60_000, "liq", 30 * 60_000);
    if (kini !== null && dulu !== null) {
      const d = (kini / dulu - 1) * 100;
      const a: Arah = d >= AMBANG_RS.liqPct ? "↑" : d <= -AMBANG_RS.liqPct ? "↓" : "→";
      if (a === "↓" && m.migrasiBelumVerif) liq = tak("liquidity", `pool utama ${d.toFixed(1)} % tetapi KEMUNGKINAN MIGRASI belum terverifikasi — bukan rug, bukan aman`, { dPct: d, kini, dulu, migrasiBelumVerif: true });
      else liq = { kode: "liquidity", arah: a, nilai: clamp(60 + d * 2), bukti: `likuiditas ${uang(kini)} (${d >= 0 ? "+" : ""}${d.toFixed(1)} % / 30 m)`, mentah: { dPct: d, kini, dulu } };
    }
  }
  // (4) smart wallets = RETENSI wallet berkualitas yang SAMA sejak entry (bukan jumlah wallet pintar saat ini)
  const tier = tierSah(m.pembeli, m.asOf);
  const keluar = new Set(m.walletKeluar.map(kunciW));
  const entrySet = m.walletEntry ? [...new Set(m.walletEntry.map(kunciW))] : null;
  const baruBermutu = (m.pembeli ?? []).filter((p) => !p.viaTransfer && p.masukTs !== null && p.masukTs >= m.entryTs && p.masukTs <= m.asOf && p.nJual === 0 && bermutu(tier?.get(kunciW(p.wallet))) && !(entrySet ?? []).includes(kunciW(p.wallet)));
  let retensi: number | null = null;
  let smart: CekRs = tak("smartWallets", "tidak ada wallet berkualitas teridentifikasi saat entry (profil as-of kosong)");
  if (entrySet && entrySet.length) {
    const tinggal = entrySet.filter((w) => !keluar.has(w)).length;
    retensi = tinggal / entrySet.length;
    const a: Arah = m.lalu && m.lalu.retensi !== null ? (retensi < m.lalu.retensi - 1e-9 ? "↓" : baruBermutu.length > m.lalu.nBaruBermutu ? "↑" : "→") : retensi < 1 - 1e-9 ? "↓" : baruBermutu.length > 0 ? "↑" : "→";
    smart = { kode: "smartWallets", arah: a, nilai: retensi * 100, bukti: `${tinggal}/${entrySet.length} wallet berkualitas SEJAK ENTRY masih pegang (retensi ${(retensi * 100).toFixed(0)} %) · wallet berkualitas baru ${baruBermutu.length}`, mentah: { nEntry: entrySet.length, tinggal, retensi, nBaruBermutu: baruBermutu.length } };
  } else if (entrySet && m.lalu && baruBermutu.length > m.lalu.nBaruBermutu) smart = { kode: "smartWallets", arah: "↑", nilai: null, bukti: `wallet berkualitas baru ${baruBermutu.length} (retensi tak terukur: himpunan entry kosong)`, mentah: { nEntry: 0, nBaruBermutu: baruBermutu.length } };
  // (5) new buyers: hitungan + KUALITAS = riwayat wallet pembeli baru
  let nb: CekRs = tak("newBuyers", m.arusBerwallet ? "butuh 4 bin 15 m terukur" : "arus tanpa atribusi wallet");
  if (lengkap && m.arusBerwallet) {
    const semua = binSampai(m.bin15, m.asOf);
    const sebelum = (t: number): Set<string> => { const s = new Set<string>(); for (const x of semua) if (x.akhir <= t) for (const w of x.pembeli) s.add(kunciW(w)); for (const p of m.pembeli ?? []) if (p.masukTs !== null && p.masukTs < t && p.nBeli > 0) s.add(kunciW(p.wallet)); return s; };
    const baruDi = (bins: BinArus[], t: number): string[] => { const s = sebelum(t); return [...new Set(bins.flatMap((x) => x.pembeli.map(kunciW)))].filter((w) => !s.has(w)); };
    const nK = baruDi([k1, k2], k1.mulai), nL = baruDi([l1, l2], l1.mulai);
    const berprofil = nK.map((w) => tier?.get(w)).filter((t): t is NonNullable<typeof t> => !!t);
    const mutu = berprofil.length >= AMBANG_RS.minBerprofil ? (berprofil.reduce((a, t) => a + (t === "A" || t === "B" ? 1 : t === "C" ? 0.5 : 0), 0) / berprofil.length) * 100 : null;
    const a = arahRasio(nK.length, nL.length);
    nb = { kode: "newBuyers", arah: a, nilai: mutu, bukti: `pembeli baru ${nK.length} vs ${nL.length} (${a}) · kualitas ${mutu === null ? `❔ (${berprofil.length} berprofil < ${AMBANG_RS.minBerprofil})` : `${mutu.toFixed(0)} dari ${berprofil.length} berprofil`}`, mentah: { nKini: nK.length, nLalu: nL.length, nBerprofil: berprofil.length, mutu } };
  }
  // (6) structure — hanya titik ≤ asOf (swing low butuh konfirmasi k titik SESUDAHNYA yang juga ≤ asOf → kausal)
  const tt: TitikHarga[] = m.titik.filter((t) => t.ts <= m.asOf && t.harga > 0).sort((a, c) => a.ts - c.ts).map((t) => ({ ts: t.ts, harga: t.harga, sumber: "snap" as const }));
  let st: CekRs = tak("structure", `deret harga ${tt.length} titik (< 6)`); let reclaim = false; let diAtas: boolean | null = null;
  if (tt.length >= 6) {
    const s = hitungStruktur(tt, OPSI_METRIK_DEFAULT); reclaim = s.reclaim; diAtas = s.breakdown ? false : s.diAtasSwingLow;
    const a: Arah = s.breakdown ? "↓" : s.reclaim || (s.higherLow === true && s.diAtasSwingLow === true) ? "↑" : "→";
    const nilai = s.breakdown ? 10 : s.higherLow === true && s.diAtasSwingLow ? 85 : s.reclaim ? 70 : s.swingLowTerakhir ? (s.higherLow === false ? 35 : 55) : 50;
    st = { kode: "structure", arah: a, nilai, bukti: s.breakdown ? `BREAKDOWN di bawah swing low ${uang(s.swingLowTerakhir!.harga)}` : s.higherLow ? `higher-low ${uang(s.higherLowTerakhir)} bertahan` : s.reclaim ? "failed breakdown → reclaim" : `${s.swingLows.length} swing low terkonfirmasi, belum ada higher-low`, mentah: { nSwingLow: s.swingLows.length, higherLow: s.higherLow, breakdown: s.breakdown, reclaim: s.reclaim, swingLowTerakhir: s.swingLowTerakhir?.harga ?? null } };
  }
  return { cek: { sellPressure: sell, priceResponse: resp, liquidity: liq, smartWallets: smart, newBuyers: nb, structure: st }, beli, volume, responsBeli, retensi, nBaruBermutu: baruBermutu.length, reclaim, strukturDiAtasSupport: diAtas };
}

// ═══════════════════════════ 2. Tiga state dari LIMA KONDISI (MURNI) ═══════════════════════════
export type StateRs = "DISTRIBUTION" | "ABSORPTION" | "EXPANSION" | "MIXED" | "UNKNOWN";
export interface HasilState { state: StateRs; cocok: Record<"DISTRIBUTION" | "ABSORPTION" | "EXPANSION", { cocok: number; lawan: number; dari: number }>; alasan: string }
type Uji = (a: Arah | null) => boolean | null;   // true cocok · false BERLAWANAN · null tak terukur/netral
const u = (cocok: Arah[], lawan: Arah[]): Uji => (a) => (a === null ? null : cocok.includes(a) ? true : lawan.includes(a) ? false : null);

export function klasifikasiState(h: HasilCekRs): HasilState {
  const c = h.cek;
  const daftar: Record<"DISTRIBUTION" | "ABSORPTION" | "EXPANSION", Array<boolean | null>> = {
    // sell↑ · liq↓ · smart wallet↓ · new buyers↓ · price response(jual)↑
    DISTRIBUTION: [u(["↑", "↑↑"], ["↓"])(c.sellPressure.arah), u(["↓"], ["↑", "↑↑"])(c.liquidity.arah), u(["↓"], ["↑", "↑↑"])(c.smartWallets.arah), u(["↓"], ["↑", "↑↑"])(c.newBuyers.arah), u(["↑", "↑↑"], ["↓"])(c.priceResponse.arah)],
    // sell↑↑ · liq stabil · wallet stabil/↑ · new buyers↑ · price response(jual)↓
    ABSORPTION: [u(["↑", "↑↑"], ["↓"])(c.sellPressure.arah), u(["→", "↑", "↑↑"], ["↓"])(c.liquidity.arah), u(["→", "↑", "↑↑"], ["↓"])(c.smartWallets.arah), u(["↑", "↑↑"], ["↓"])(c.newBuyers.arah), u(["↓"], ["↑", "↑↑"])(c.priceResponse.arah)],
    // buy↑↑ · vol↑↑ · liq↑ · price response(beli)↑ · quality wallets↑ · structure↑
    EXPANSION: [u(["↑↑"], ["↓"])(h.beli), u(["↑", "↑↑"], ["↓"])(h.volume), u(["↑", "↑↑"], ["↓"])(c.liquidity.arah), u(["↑", "↑↑"], ["↓"])(h.responsBeli), u(["↑", "↑↑"], ["↓"])(c.smartWallets.arah), u(["↑", "↑↑"], ["↓"])(c.structure.arah)],
  };
  const cocok = Object.fromEntries(Object.entries(daftar).map(([k, v]) => [k, { cocok: v.filter((x) => x === true).length, lawan: v.filter((x) => x === false).length, dari: v.length }])) as HasilState["cocok"];
  // Demand/smart-wallet memburuk TIDAK boleh tertutup volume besar: EXPANSION gugur bila smart wallet ATAU pembeli baru turun.
  if (c.smartWallets.arah === "↓" || c.newBuyers.arah === "↓") cocok.EXPANSION.lawan++;
  const terukur = [c.sellPressure, c.priceResponse, c.liquidity, c.smartWallets, c.newBuyers].filter((x) => x.arah !== null).length;
  const lolos = (["DISTRIBUTION", "ABSORPTION", "EXPANSION"] as const).filter((k) => cocok[k].lawan === 0 && cocok[k].cocok >= cocok[k].dari - 1);
  if (lolos.length === 1) return { state: lolos[0]!, cocok, alasan: `${cocok[lolos[0]!].cocok}/${cocok[lolos[0]!].dari} kondisi ${lolos[0]} terpenuhi, tanpa kondisi berlawanan` };
  if (terukur < 3) return { state: "UNKNOWN", cocok, alasan: `hanya ${terukur}/5 kondisi terukur — UNKNOWN (bukan HOLD, bukan EXIT)` };
  return { state: "MIXED", cocok, alasan: lolos.length > 1 ? `kondisi cocok ke ${lolos.join(" & ")} sekaligus — MIXED` : "kondisi saling berlawanan — MIXED (tidak dipaksa ke satu state)" };
}

// ═══════════════════════════ 3. Runner Score 30/20/15/15/10/10 (MURNI, fungsi BARU) ═══════════════════════════
export const BOBOT_RS = { absorption: 30, structure: 20, liquidityRegime: 15, smartWalletPersistence: 15, newBuyerQuality: 10, volumeEfficiency: 10 } as const;
export type KomponenRs = keyof typeof BOBOT_RS;
export const WAJIB_RS: KomponenRs[] = ["absorption", "structure", "liquidityRegime"];
export type PitaRs = "DEAD" | "DISTRIBUTION RISK" | "RECOVERY" | "REACCUMULATION" | "EXPANSION" | "RUNNER" | "UNKNOWN";
export const pitaDari = (s: number): Exclude<PitaRs, "UNKNOWN"> => (s < 40 ? "DEAD" : s < 55 ? "DISTRIBUTION RISK" : s < 65 ? "RECOVERY" : s < 75 ? "REACCUMULATION" : s < 85 ? "EXPANSION" : "RUNNER");
export interface HasilSkorRs { skor: number | null; skorTerukur: number | null; pita: PitaRs; pitaMentah: PitaRs; cakupanPct: number; wajibHilang: KomponenRs[]; himpunan: string; komponen: Array<{ nama: KomponenRs; bobot: number; nilai: number | null }> }

export function hitungRunnerScoreRs(k: Partial<Record<KomponenRs, number | null>>): HasilSkorRs {
  const komponen = (Object.keys(BOBOT_RS) as KomponenRs[]).map((nama) => { const v = k[nama]; return { nama, bobot: BOBOT_RS[nama], nilai: v === null || v === undefined || !Number.isFinite(v) ? null : clamp(v) }; });
  const terukur = komponen.filter((x) => x.nilai !== null);
  const bobotTerukur = terukur.reduce((a, x) => a + x.bobot, 0);
  const atas = terukur.reduce((a, x) => a + x.bobot * x.nilai!, 0);
  const skor = terukur.length ? bulat1(atas / 100) : null;                       // penyebut = SELURUH bobot (100): hilang tidak menaikkan
  const skorTerukur = bobotTerukur > 0 ? bulat1(atas / bobotTerukur) : null;      // audit saja
  const wajibHilang = WAJIB_RS.filter((w) => komponen.find((x) => x.nama === w)!.nilai === null);
  const pitaMentah: PitaRs = skor === null ? "UNKNOWN" : pitaDari(skor);
  const sah = skor !== null && wajibHilang.length === 0 && bobotTerukur >= AMBANG_RS.wajibCakupanPct;
  return { skor, skorTerukur, pita: sah ? pitaMentah : "UNKNOWN", pitaMentah, cakupanPct: bobotTerukur, wajibHilang, himpunan: terukur.map((x) => x.nama).sort().join("+"), komponen };
}

// ═══════════════════════════ 4. TSL struktural KAUSAL (MURNI) ═══════════════════════════
export interface HasilTsl { stop: number | null; hlTerakhir: number | null; hlTs: number | null; nHl: number; naik: boolean }
/**
 * Stop di bawah higher-low TERAKHIR yang SUDAH TERKONFIRMASI pada `asOf`. Titik > asOf dibuang lebih dulu, dan swing low
 * `runner/metrik.hitungStruktur` hanya sah bila k titik SESUDAHNYA (juga ≤ asOf) lebih tinggi + kedalaman ≥ 8 % → tidak ada
 * pivot dari lilin masa depan. Aktif SEJAK ENTRY (`stopLama` = stop awal), TIDAK PERNAH turun.
 */
export function tslStruktural(titik: ReadonlyArray<{ ts: number; harga: number }>, entry: { ts: number; harga: number }, stopLama: number | null, asOf: number, bufferPct: number): HasilTsl {
  const tt: TitikHarga[] = [{ ts: entry.ts, harga: entry.harga, sumber: "snap" as const }, ...titik.filter((t) => t.ts > entry.ts && t.ts <= asOf && t.harga > 0).sort((a, b) => a.ts - b.ts).map((t) => ({ ts: t.ts, harga: t.harga, sumber: "snap" as const }))];
  const s = hitungStruktur(tt, OPSI_METRIK_DEFAULT);
  let acuan = entry.harga; let hl: { ts: number; harga: number } | null = null; let nHl = 0;
  for (const l of s.swingLows) { if (l.harga > acuan) { hl = { ts: l.ts, harga: l.harga }; nHl++; } acuan = l.harga; }
  const calon = hl ? hl.harga * (1 - bufferPct / 100) : null;
  const stop = calon === null ? stopLama : stopLama === null ? calon : Math.max(stopLama, calon);
  return { stop, hlTerakhir: hl?.harga ?? null, hlTs: hl?.ts ?? null, nHl, naik: stop !== null && (stopLama === null || stop > stopLama + 1e-9) };
}

// ═══════════════════════════ 5. TP parsial = perubahan state + keputusan PA (MURNI) ═══════════════════════════
export const TP_RS = [{ aksi: "TP1" as const, kali: 1.5, qtyPct: 20 }, { aksi: "TP2" as const, kali: 2, qtyPct: 20 }];
export interface AksiRs { aksi: "TP1" | "TP2" | "KELUAR"; qtyPct: number; mc: number; alasan: string }
export interface PosRingkas { entryMc: number; entryTs: number; qtySisaPct: number; stopMc: number | null; aksiSudah: ReadonlyArray<string> }

/** qtyPct SELALU persen KUANTITAS AWAL: 20 % + 20 % → sisa 60 % (bukan 64 %). */
export function putuskanRs(p: PosRingkas, mc: number | null, state: StateRs, now: number, o: { tahanMaksJam: number }): AksiRs[] {
  if (mc === null || !(mc > 0) || p.qtySisaPct <= 0 || p.aksiSudah.includes("KELUAR")) return [];
  if (p.stopMc !== null && mc <= p.stopMc) return [{ aksi: "KELUAR", qtyPct: p.qtySisaPct, mc: Math.min(mc, p.stopMc), alasan: `TSL struktural ${uang(p.stopMc)} tersentuh` }];
  const out: AksiRs[] = []; let sisa = p.qtySisaPct;
  for (const t of TP_RS) if (!p.aksiSudah.includes(t.aksi) && mc >= p.entryMc * t.kali && sisa >= t.qtyPct) { out.push({ aksi: t.aksi, qtyPct: t.qtyPct, mc: p.entryMc * t.kali, alasan: `+${Math.round((t.kali - 1) * 100)} % → jual ${t.qtyPct} % kuantitas AWAL` }); sisa -= t.qtyPct; }
  if (state === "DISTRIBUTION") out.push({ aksi: "KELUAR", qtyPct: sisa, mc, alasan: "state DISTRIBUTION → EXIT" });
  else if (now - p.entryTs > o.tahanMaksJam * 3600e3) out.push({ aksi: "KELUAR", qtyPct: sisa, mc, alasan: `batas tahan ${o.tahanMaksJam} jam` });
  return out;
}
export const pnlAksiUsd = (modalUsd: number, entryMc: number, a: Pick<AksiRs, "qtyPct" | "mc">, biayaPct: number): number => modalUsd * (a.qtyPct / 100) * (a.mc / entryMc - 1 - biayaPct / 100);

export type Saran = "TAHAN" | "KURANGI" | "KELUAR";
export function saranDari(state: StateRs, pita: PitaRs, stopKena: boolean): Saran {
  if (stopKena || state === "DISTRIBUTION") return "KELUAR";
  if (state === "ABSORPTION" || state === "EXPANSION") return "TAHAN";
  return pita === "DEAD" || pita === "DISTRIBUTION RISK" ? "KURANGI" : "TAHAN";
}
/** Evaluasi ulang WAJIB sesudah TP: demand, likuiditas, wallet berkualitas masih pegang, harga di atas support struktural. */
export function evaluasiUlangTp(h: HasilCekRs, state: StateRs): { runner: boolean; butir: string[] } {
  const butir = [
    `demand ${h.cek.newBuyers.arah !== "↓" && h.cek.sellPressure.arah !== null ? "✅" : h.cek.newBuyers.arah === "↓" ? "❌" : "❔"}`,
    `likuiditas ${h.cek.liquidity.arah === null ? "❔" : h.cek.liquidity.arah !== "↓" ? "✅" : "❌"}`,
    `wallet berkualitas pegang ${h.retensi === null ? "❔" : h.cek.smartWallets.arah !== "↓" ? "✅" : "❌"}`,
    `di atas support struktural ${h.strukturDiAtasSupport === null ? "❔" : h.strukturDiAtasSupport ? "✅" : "❌"}`,
  ];
  return { runner: state === "EXPANSION" && butir.every((x) => x.endsWith("✅")), butir };
}

// ═══════════════════════════ 6. DB: subjek, klaim aksi, tick ═══════════════════════════
export interface BarisPos {
  id: number; jenis: "PA" | "BP" | "MANUAL"; ref_id: number; pipa_token_id: number | null; chain: string; ca: string; ca_kunci: string; symbol: string | null; token_id: number | null; status: string;
  entry_mc: number | null; entry_label: string | null; entry_ts: number; stop_awal: number | null; stop_mc: number | null; qty_sisa_pct: number; modal_usd: number | null; pnl_usd: number;
  state_terakhir: string | null; eval_pada: number | null; kartu_pada: number | null; kartu_state: string | null; kartu_skor: number | null; kartu_stop: number | null;
  wallet_entry_json: string | null; wallet_keluar_json: string | null; jejak_json: string | null;
}

/** Sinkronkan subjek dari tiga sumber. HANYA SELECT ke tabel milik modul lain. */
export function sinkronSubjek(db: Database.Database, now: number): { baru: number; selesai: number } {
  let baru = 0, selesai = 0;
  const ins = db.prepare(`INSERT OR IGNORE INTO pipa_rs_pos (jenis, ref_id, pipa_token_id, chain, ca, ca_kunci, symbol, token_id, entry_mc, entry_label, entry_ts, stop_awal, stop_mc, modal_usd, dibuat_pada, diperbarui_pada, versi_aturan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const hidup = new Set<string>();
  if (adaTabel(db, "pipa_antre")) for (const r of aman(() => db.prepare("SELECT id, pipa_token_id, chain, ca, symbol, mc_isi, pada_isi, sl_mc, modal_usd FROM pipa_antre WHERE status = 'TERISI' AND mc_isi IS NOT NULL").all() as Array<{ id: number; pipa_token_id: number; chain: string; ca: string; symbol: string | null; mc_isi: number; pada_isi: number | null; sl_mc: number; modal_usd: number }>, [])) {
    hidup.add(`PA|${r.id}`);
    baru += ins.run("PA", r.id, r.pipa_token_id, r.chain, r.ca, kunciCa(r.chain, r.ca), r.symbol, cariToken(db, r.chain, r.ca)?.id ?? null, r.mc_isi, "MC isi paper", r.pada_isi ?? now, r.sl_mc, r.sl_mc, r.modal_usd, now, now, VERSI_RS).changes;
  }
  if (adaTabel(db, "live_positions")) for (const r of aman(() => db.prepare("SELECT id, chain, token_address ca, symbol, opened_at, usd_in FROM live_positions WHERE varian = 'BP' AND status = 'OPEN'").all() as Array<{ id: number; chain: string; ca: string; symbol: string | null; opened_at: number; usd_in: number }>, [])) {
    hidup.add(`BP|${r.id}`);
    baru += ins.run("BP", r.id, null, r.chain, r.ca, kunciCa(r.chain, r.ca), r.symbol, cariToken(db, r.chain, r.ca)?.id ?? null, null, null, r.opened_at, null, null, r.usd_in, now, now, VERSI_RS).changes;
  }
  for (const r of aman(() => db.prepare("SELECT id, chain, ca, symbol, token_id, dibuat_pada FROM pipa_token WHERE asal = 'manual' AND status = 'MANUAL_MASUK'").all() as Array<{ id: number; chain: string; ca: string; symbol: string | null; token_id: number | null; dibuat_pada: number }>, [])) {
    hidup.add(`MANUAL|${r.id}`);
    baru += ins.run("MANUAL", r.id, r.id, r.chain, r.ca, kunciCa(r.chain, r.ca), r.symbol, r.token_id ?? cariToken(db, r.chain, r.ca)?.id ?? null, null, null, r.dibuat_pada, null, null, null, now, now, VERSI_RS).changes;
  }
  for (const p of aman(() => db.prepare("SELECT id, jenis, ref_id FROM pipa_rs_pos WHERE status = 'PANTAU'").all() as Array<{ id: number; jenis: string; ref_id: number }>, []))
    if (!hidup.has(`${p.jenis}|${p.ref_id}`)) selesai += aman(() => db.prepare("UPDATE pipa_rs_pos SET status = 'SELESAI', diperbarui_pada = ? WHERE id = ? AND status = 'PANTAU'").run(now, p.id).changes, 0);
  return { baru, selesai };
}

/**
 * KLAIM PER AKSI (idempoten): `INSERT OR IGNORE` pada kunci unik (pos_id, aksi) di dalam SATU transaksi bersama pengurangan
 * kuantitas. Pemanggil kedua (tick bersamaan / ulang sesudah crash) mendapat changes = 0 → tidak ada jual ganda.
 * HANYA jenis PA — BP & MANUAL ditolak di sini (pengaman terakhir: tidak ada order, tidak ada perubahan posisi).
 */
export function terapkanAksiPa(db: Database.Database, pos: Pick<BarisPos, "id" | "jenis" | "ref_id" | "entry_mc" | "modal_usd">, a: AksiRs, now: number, biayaPct: number): { diterima: boolean; pnlUsd: number } {
  if (pos.jenis !== "PA" || pos.entry_mc === null || !(pos.entry_mc > 0)) return { diterima: false, pnlUsd: 0 };
  const modal = pos.modal_usd ?? 0; const pnl = pnlAksiUsd(modal, pos.entry_mc, a, biayaPct);
  const ok = db.transaction(() => {
    const i = db.prepare("INSERT OR IGNORE INTO pipa_rs_aksi (pos_id, aksi, qty_pct, mc, pnl_usd, alasan, pada) VALUES (?, ?, ?, ?, ?, ?, ?)").run(pos.id, a.aksi, a.qtyPct, a.mc, pnl, a.alasan.slice(0, 200), now);
    if (i.changes !== 1) return false;
    const u2 = db.prepare("UPDATE pipa_rs_pos SET qty_sisa_pct = qty_sisa_pct - ?, pnl_usd = pnl_usd + ?, status = CASE WHEN ? = 'KELUAR' THEN 'SELESAI' ELSE status END, diperbarui_pada = ? WHERE id = ? AND status = 'PANTAU' AND qty_sisa_pct >= ? - 0.000001")
      .run(a.qtyPct, pnl, a.aksi, now, pos.id, a.qtyPct);
    if (u2.changes !== 1) throw new Error("kuantitas sisa tidak cukup / posisi sudah selesai");   // batalkan klaim (rollback)
    if (a.aksi === "KELUAR") {
      const tot = (db.prepare("SELECT pnl_usd FROM pipa_rs_pos WHERE id = ?").get(pos.id) as { pnl_usd: number }).pnl_usd;
      db.prepare("UPDATE pipa_antre SET status = 'RS_KELUAR', mc_tutup = ?, pada_tutup = ?, pnl_usd = ?, pnl_pct = ?, alasan = ? WHERE id = ? AND status = 'TERISI'").run(a.mc, now, tot, modal > 0 ? (tot / modal) * 100 : null, `Runner State: ${a.alasan}`.slice(0, 300), pos.ref_id);
    }
    return true;
  });
  try { return { diterima: ok(), pnlUsd: pnl }; } catch { return { diterima: false, pnlUsd: 0 }; }
}

// ─────────── kartu ───────────
export interface EvaluasiRs { cek: HasilCekRs; state: HasilState; skor: HasilSkorRs; rd: HasilRd; ak: AkselerasiRd; reakumulasi: boolean; tsl: HasilTsl; mc: number | null; saran: Saran; sumberArus: string | null; catatan: string[] }
const IKON_STATE: Record<StateRs, string> = { DISTRIBUTION: "🔴 DISTRIBUTION → EXIT", ABSORPTION: "🟡 ABSORPTION → HOLD", EXPANSION: "🟢 EXPANSION → RUNNER", MIXED: "⚪ MIXED (kondisi berlawanan — tidak dipaksa)", UNKNOWN: "❔ UNKNOWN (data kurang — bukan HOLD, bukan EXIT)" };

export function kartuRunnerState(p: Pick<BarisPos, "jenis" | "symbol" | "chain" | "ca" | "entry_mc" | "entry_label" | "qty_sisa_pct">, e: EvaluasiRs, aksi: AksiRs[], evalTp: { runner: boolean; butir: string[] } | null): string {
  const jenis = p.jenis === "PA" ? "paper PA — aturan DITERAPKAN (paper)" : p.jenis === "BP" ? "LIVE BP — SARAN SAJA, exit BP tidak diubah" : "entry manual — SARAN SAJA";
  const ubah = p.entry_mc && e.mc ? ` (${((e.mc / p.entry_mc - 1) * 100).toFixed(1)} %)` : "";
  return [
    `🧭 <b>RUNNER STATE</b> — $${esc(p.symbol ?? "?")} (${p.chain}) · ${jenis}`,
    `<code>${esc(p.ca)}</code>`,
    `${IKON_STATE[e.state.state]}`,
    `Runner Score ${e.skor.skor ?? "❔"} · pita ${e.skor.pita}${e.skor.pita === "UNKNOWN" && e.skor.pitaMentah !== "UNKNOWN" ? ` (mentah ${e.skor.pitaMentah}; ${e.skor.wajibHilang.length ? `wajib hilang: ${e.skor.wajibHilang.join(", ")}` : `cakupan ${e.skor.cakupanPct} %`})` : ""} · cakupan ${e.skor.cakupanPct} %${e.ak.arah ? ` · arah ${e.ak.arah}${e.ak.delta !== null ? ` (${e.ak.delta >= 0 ? "+" : ""}${e.ak.delta})` : ""}` : " · arah ❔ (himpunan komponen berubah / snapshot pertama)"}`,
    ...(e.ak.deret.length >= 2 ? [`Deret sebanding: ${e.ak.deret.slice(-5).join(" → ")}`] : []),
    ...(e.reakumulasi ? ["♻️ <b>REACCUMULATION STATE</b>: LADS↑ + likuiditas↑ + smart wallet↑ + structure reclaim"] : []),
    `Entry ${uang(p.entry_mc)}${p.entry_label ? ` (${esc(p.entry_label)})` : ""} → kini ${uang(e.mc)}${ubah} · sisa ${p.qty_sisa_pct.toFixed(0)} %`,
    `TSL struktural: ${e.tsl.stop === null ? "❔ belum ada (belum ada higher-low terkonfirmasi & tanpa stop awal)" : `${uang(e.tsl.stop)}${e.tsl.hlTerakhir !== null ? ` (di bawah HL terkonfirmasi ${uang(e.tsl.hlTerakhir)}; tidak pernah turun)` : " (stop awal rencana)"}`}`,
    "",
    ...URUTAN_CEK_RS.map((k, i) => `${i + 1}. ${NAMA_CEK_RS[k]} ${e.cek.cek[k].arah ?? "❔"}\n   ${esc(e.cek.cek[k].bukti)}`),
    "",
    `Komponen: ${e.skor.komponen.map((k) => `${k.nama}${WAJIB_RS.includes(k.nama) ? "*" : ""} ${k.nilai === null ? "❔" : Math.round(k.nilai)}×${k.bobot}`).join(" · ")}  (* wajib; ❔ dihitung 0 — tidak menaikkan skor)`,
    `LADS v2 ${e.rd.lads.lads ?? "❔"} (cakupan ${e.rd.lads.cakupanPct} %) · ${esc(e.state.alasan)}`,
    ...aksi.map((a) => `🧾 PAPER ${a.aksi}: ${a.qtyPct.toFixed(0)} % kuantitas awal @ ${uang(a.mc)} — ${esc(a.alasan)}`),
    ...(evalTp ? [`Evaluasi ulang pasca-TP: ${evalTp.butir.join(" · ")} → ${evalTp.runner ? "RUNNER: sisa mengikuti TSL struktural" : `sisa mengikuti state ${e.state.state}`}`] : []),
    `<b>Saran: ${e.saran}</b>${p.jenis === "PA" ? "" : " — tidak ada order yang dikirim bot."}`,
    `Arus: ${esc(e.sumberArus ?? "❔ tidak ada")} · ${VERSI_RS} · skor ABSOLUT, BUKAN probabilitas`,
  ].join("\n");
}

export function perluKartuRs(p: Pick<BarisPos, "kartu_pada" | "kartu_state" | "kartu_skor" | "kartu_stop">, e: { state: StateRs; skor: number | null; stop: number | null }, adaAksi: boolean, deltaSkor: number): boolean {
  if (adaAksi || p.kartu_pada === null) return true;
  if (p.kartu_state !== e.state) return true;
  if (e.skor !== null && p.kartu_skor !== null && Math.abs(e.skor - p.kartu_skor) >= deltaSkor) return true;
  return e.stop !== null && (p.kartu_stop === null || e.stop > p.kartu_stop * 1.001);
}

// ─────────── tick ───────────
export interface RingkasTickRs { subjek: number; dievaluasi: number; aksiPa: number; kartu: number; baru: number; selesai: number; galat: string[]; msMaks: number; panggilanMaks: number; ditundaBatas: number }
const kirimBaku: KirimKartu = (db, topik, chain, ca, teks, now) => kirimKartuPipa(db, topik, chain, ca, teks, now, { tanpaDedup: true });
const URUT_JENIS: Record<string, number> = { BP: 0, MANUAL: 1, PA: 2 };
const MAKS_JEJAK = 360;

function titikHarga(jejak: Array<[number, number]>, d: DataMikro | null, entryTs: number, asOf: number): Array<{ ts: number; harga: number }> {
  const out = new Map<number, number>();
  if (d) {
    for (const c of lilinTertutup(d.lilin, asOf)) if (c.ts + PANJANG_LILIN_MS > entryTs) { out.set(c.ts + Math.floor(PANJANG_LILIN_MS / 2), c.low); out.set(c.ts + PANJANG_LILIN_MS, c.close); }
    for (const s of d.seri) if (s.mc !== null && s.mc > 0 && s.harga !== null && s.ts <= asOf) out.set(s.ts, s.mc);   // hanya snapshot asli (mc & harga keduanya ada)
  }
  for (const [ts, mc] of jejak) if (ts <= asOf) out.set(ts, mc);
  return [...out.entries()].map(([ts, harga]) => ({ ts, harga })).sort((a, b) => a.ts - b.ts);
}

/** MC entry untuk BP/manual: harga entry × (MC/harga tersirat snapshot) → kalau tidak ada, penutupan lilin yang memuat waktu entry. */
function taksirEntryMc(db: Database.Database, p: BarisPos, d: DataMikro): { mc: number; label: string } | null {
  let harga: number | null = null;
  if (p.jenis === "MANUAL") harga = aman(() => (db.prepare("SELECT k.masuk_harga h FROM pipa_token t JOIN keputusan_manual k ON k.id = t.keputusan_manual_id WHERE t.id = ?").get(p.ref_id) as { h: number | null } | undefined)?.h ?? null, null);
  if (p.jenis === "BP") harga = aman(() => (db.prepare("SELECT ps.avg_entry_price h FROM live_positions l JOIN positions ps ON ps.id = l.position_id WHERE l.id = ?").get(p.ref_id) as { h: number | null } | undefined)?.h ?? null, null);
  const s = [...d.seri].reverse().find((x) => x.harga !== null && x.harga > 0 && x.mc !== null && x.mc > 0 && Math.abs(x.mc / x.harga - 1) > 1e-6);
  if (harga !== null && harga > 0 && s) return { mc: harga * (s.mc! / s.harga!), label: "harga entry × pasokan tersirat" };
  const c = lilinTertutup(d.lilin, d.asOf).filter((x) => x.ts <= p.entry_ts).pop();
  return c ? { mc: c.close, label: "PERKIRAAN: penutupan lilin 15 m saat entry" } : null;
}

export async function rsTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatKumpul, alatHarga?: AlatPa, kirim: KirimKartu = kirimBaku, kumpulFn: typeof kumpulMikro = kumpulMikro): Promise<RingkasTickRs | null> {
  if (!adaTabel(db, "pipa_rs_pos")) return null;
  const c = getConfig().pipa; const o = c.rs;
  const ring: RingkasTickRs = { subjek: 0, dievaluasi: 0, aksiPa: 0, kartu: 0, baru: 0, selesai: 0, galat: [], msMaks: 0, panggilanMaks: 0, ditundaBatas: 0 };
  const sk = aman(() => sinkronSubjek(db, now), { baru: 0, selesai: 0 }); ring.baru = sk.baru; ring.selesai = sk.selesai;
  const semua = aman(() => db.prepare("SELECT * FROM pipa_rs_pos WHERE status = 'PANTAU'").all() as BarisPos[], []).sort((a, b) => (URUT_JENIS[a.jenis] ?? 9) - (URUT_JENIS[b.jenis] ?? 9) || a.entry_ts - b.entry_ts);
  const pos = semua.slice(0, o.maksPosisi); ring.subjek = pos.length; ring.ditundaBatas = semua.length - pos.length;
  if (!pos.length) return ring;
  const ah = alatHarga ?? await alatPaBaku();
  const mcPeta = new Map<string, number>();
  for (const chain of new Set(pos.map((p) => p.chain))) { if (signal?.aborted) break; const m = await ah.mcKini(chain, [...new Set(pos.filter((p) => p.chain === chain).map((p) => p.ca))]).catch(() => new Map<string, number>()); for (const [k, v] of m) mcPeta.set(`${chain}|${k}`, v); }
  let ak: AlatKumpul | null = alat ?? null;

  for (const p0 of pos) {
    if (signal?.aborted) break;
    const t0 = Date.now();
    try {
      const mc = mcPeta.get(`${p0.chain}|${p0.chain === "solana" ? p0.ca : p0.ca.toLowerCase()}`) ?? null;
      const jejak = aman(() => JSON.parse(p0.jejak_json ?? "[]") as Array<[number, number]>, []);
      if (mc !== null) { jejak.push([now, mc]); while (jejak.length > MAKS_JEJAK) jejak.shift(); }
      const aksiSudah = aman(() => (db.prepare("SELECT aksi FROM pipa_rs_aksi WHERE pos_id = ?").all(p0.id) as Array<{ aksi: string }>).map((x) => x.aksi), []);
      const terapkan = p0.jenis === "PA" && o.terapkanPa && p0.entry_mc !== null;
      const tpMenunggu = terapkan && mc !== null && TP_RS.some((t) => !aksiSudah.includes(t.aksi) && mc >= p0.entry_mc! * t.kali);
      const waktunya = p0.eval_pada === null || now - p0.eval_pada >= o.intervalEvalMenit * 60_000 - 5_000 || tpMenunggu;

      // ── jalur CEPAT (tiap tick): TSL dari jejak + stop tersimpan; evaluasi state penuh hanya bila waktunya ──
      let e: EvaluasiRs | null = null; let d: DataMikro | null = null; let entryMc = p0.entry_mc; let entryLabel = p0.entry_label;
      let walletEntry = p0.wallet_entry_json === null ? null : aman(() => JSON.parse(p0.wallet_entry_json!) as string[], []);
      let walletKeluar = aman(() => JSON.parse(p0.wallet_keluar_json ?? "[]") as string[], []);
      if (waktunya) {
        ak = ak ?? await alatKumpulBaku();
        d = await kumpulFn(db, { chain: p0.chain, ca: p0.ca, tokenId: p0.token_id }, now, ak, { maksPanggilan: o.maksPanggilanPerPosisi, signal });
        ring.panggilanMaks = Math.max(ring.panggilanMaks, d.nPanggilan);
        if (entryMc === null) { const t = taksirEntryMc(db, p0, d); if (t) { entryMc = t.mc; entryLabel = t.label; } }
        const tier = tierSah(d.pembeli, now);
        if (walletEntry === null && d.pembeli) walletEntry = d.pembeli.filter((x) => !x.viaTransfer && x.nBeli > 0 && x.nJual === 0 && x.masukTs !== null && x.masukTs <= Math.max(p0.entry_ts, now - 1) && bermutu(tier?.get(kunciW(x.wallet)))).map((x) => kunciW(x.wallet));
        // penjual sejak entry: arus penuh tersimpan (pipa_trade) + bin 15 m + pembeli ber-nJual
        const penjual = new Set<string>(walletKeluar);
        const baris: SwapBaris[] = d.pool ? bacaTrade(db, p0.chain, d.pool, p0.entry_ts, now + 1) : (d.barisArus ?? []);
        for (const r of baris) if (r.arah === 0 && r.wallet && r.ts >= p0.entry_ts) penjual.add(kunciW(r.wallet));
        for (const b of d.bin15) if (b.akhir > p0.entry_ts) for (const w of b.penjual) penjual.add(kunciW(w));
        walletKeluar = (walletEntry ?? []).filter((w) => penjual.has(w));
      }
      const titik = titikHarga(jejak, d, p0.entry_ts, now);
      const tsl = entryMc !== null ? tslStruktural(titik, { ts: p0.entry_ts, harga: entryMc }, p0.stop_mc ?? p0.stop_awal, now, o.tslBufferPct) : { stop: p0.stop_mc, hlTerakhir: null, hlTs: null, nHl: 0, naik: false };

      if (waktunya && d) {
        const rd = nilaiRunnerDetection(d);
        const laluRs = aman(() => db.prepare("SELECT pada, skor, himpunan, cakupan_pct, lads, cek_json FROM pipa_rs WHERE pos_id = ? ORDER BY pada DESC LIMIT 30").all(p0.id) as Array<{ pada: number; skor: number | null; himpunan: string; cakupan_pct: number; lads: number | null; cek_json: string }>, []);
        const cekLalu = laluRs[0] ? aman(() => JSON.parse(laluRs[0]!.cek_json) as { retensi?: number | null; nBaruBermutu?: number }, null) : null;
        const cek = cekRunnerState({ asOf: now, entryTs: p0.entry_ts, bin15: d.arusParsial ? [] : d.bin15, seri: d.seri, titik, pembeli: d.pembeli, arusBerwallet: d.arusBerwallet && !d.arusParsial, walletEntry, walletKeluar,
          lalu: cekLalu ? { retensi: cekLalu.retensi ?? null, nBaruBermutu: cekLalu.nBaruBermutu ?? 0 } : null, migrasiBelumVerif: rd.mikro.migrasiLikuiditas.label === "KEMUNGKINAN_MIGRASI" });
        const state = klasifikasiState(cek);
        const liqDasar = rd.pelengkap.likuiditasDasar.nilai; const liqTren = cek.cek.liquidity.nilai;
        const skor = hitungRunnerScoreRs({
          absorption: d.arusParsial ? null : rd.mikro.absorpsi.nilai, structure: cek.cek.structure.nilai,
          liquidityRegime: liqTren === null ? null : liqDasar === null ? liqTren : (liqTren + liqDasar) / 2,
          smartWalletPersistence: cek.cek.smartWallets.nilai, newBuyerQuality: cek.cek.newBuyers.nilai, volumeEfficiency: d.arusParsial ? null : rd.mikro.volumeTanpaHarga.nilai,
        });
        const deret: TitikSkorRd[] = [...laluRs].reverse().map((r) => ({ ts: r.pada, skor: r.skor, himpunan: r.himpunan, cakupanPct: r.cakupan_pct }));
        deret.push({ ts: now, skor: skor.skor, himpunan: skor.himpunan, cakupanPct: skor.cakupanPct });
        const akl = akselerasiSkor(deret);
        const ladsNaik = rd.lads.lads !== null && laluRs[0]?.lads !== null && laluRs[0]?.lads !== undefined && laluRs[0].himpunan === skor.himpunan && rd.lads.lads > laluRs[0].lads;
        const reakumulasi = ladsNaik && naik(cek.cek.liquidity.arah) && naik(cek.cek.smartWallets.arah) && (cek.reclaim || rd.mikro.reclaim.vonis === "LOLOS");
        const stopKena = mc !== null && tsl.stop !== null && mc <= tsl.stop;
        e = { cek, state, skor, rd, ak: akl, reakumulasi, tsl, mc, saran: saranDari(state.state, skor.pita, stopKena), sumberArus: d.sumberArus, catatan: d.catatan };
      }

      // ── keputusan PA (paper) — BP/MANUAL tidak pernah masuk ke sini ──
      const stateKini: StateRs = e?.state.state ?? ((p0.state_terakhir as StateRs | null) ?? "UNKNOWN");
      const aksiJalan: AksiRs[] = [];
      if (terapkan) {
        for (const a of putuskanRs({ entryMc: p0.entry_mc!, entryTs: p0.entry_ts, qtySisaPct: p0.qty_sisa_pct, stopMc: tsl.stop, aksiSudah }, mc, e ? stateKini : "UNKNOWN", now, { tahanMaksJam: o.tahanMaksJam })) {
          const r = terapkanAksiPa(db, p0, a, now, c.pa.biayaPct);
          if (r.diterima) { aksiJalan.push(a); ring.aksiPa++; }
        }
      }
      const selesaiPa = aksiJalan.some((a) => a.aksi === "KELUAR");
      const qtyKini = p0.qty_sisa_pct - aksiJalan.reduce((a, x) => a + x.qtyPct, 0);

      aman(() => db.prepare("UPDATE pipa_rs_pos SET entry_mc = COALESCE(entry_mc, ?), entry_label = COALESCE(entry_label, ?), stop_mc = CASE WHEN ? IS NULL THEN stop_mc WHEN stop_mc IS NULL OR ? > stop_mc THEN ? ELSE stop_mc END, jejak_json = ?, wallet_entry_json = ?, wallet_keluar_json = ?, state_terakhir = COALESCE(?, state_terakhir), eval_pada = COALESCE(?, eval_pada), diperbarui_pada = ? WHERE id = ?")
        .run(entryMc, entryLabel, tsl.stop, tsl.stop, tsl.stop, JSON.stringify(jejak), walletEntry === null ? null : JSON.stringify(walletEntry), JSON.stringify(walletKeluar), e?.state.state ?? null, e ? now : null, now, p0.id), null);

      // ── stop tersentuh di antara evaluasi penuh (BP/manual): kartu saran KELUAR memakai evaluasi terakhir yang tersimpan ──
      let rsId = 0;
      if (e) {
        ring.dievaluasi++;
        rsId = aman(() => Number(db.prepare("INSERT INTO pipa_rs (pos_id, pada, as_of, state, skor, pita, cakupan_pct, himpunan, wajib_hilang, lads, arah, delta, reakumulasi, mc, stop_mc, saran, cek_json, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(p0.id, now, now, e.state.state, e.skor.skor, e.skor.pita, e.skor.cakupanPct, e.skor.himpunan, e.skor.wajibHilang.join(",") || null, e.rd.lads.lads, e.ak.arah, e.ak.delta, e.reakumulasi ? 1 : 0, mc, tsl.stop, e.saran,
            JSON.stringify({ retensi: e.cek.retensi, nBaruBermutu: e.cek.nBaruBermutu, cek: e.cek.cek, beli: e.cek.beli, volume: e.cek.volume, responsBeli: e.cek.responsBeli, cocok: e.state.cocok, komponen: e.skor.komponen, skorTerukur: e.skor.skorTerukur, hl: tsl.hlTerakhir, aksi: aksiJalan, cakupanArus: d?.cakupanArus ?? null, sumberArus: e.sumberArus }), VERSI_RS).lastInsertRowid), 0);
        if (p0.pipa_token_id !== null) aman(() => db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'RS', ?, ?, 'CATAT', ?, ?, ?)")
          .run(p0.pipa_token_id, now, now, `RS ${e.state.state} · skor ${e.skor.skor ?? "❔"} ${e.skor.pita} · saran ${e.saran}`.slice(0, 400), JSON.stringify({ jenis: p0.jenis, state: e.state, skor: e.skor, lads: e.rd.lads, akselerasi: e.ak, reakumulasi: e.reakumulasi, tsl, mc, cek: e.cek.cek, aksi: aksiJalan, catatan: e.catatan }), VERSI_RS), null);
        const pKartu = { ...p0, entry_mc: entryMc, entry_label: entryLabel, qty_sisa_pct: qtyKini };
        if (perluKartuRs(p0, { state: e.state.state, skor: e.skor.skor, stop: tsl.stop }, aksiJalan.length > 0, o.kartuDeltaSkor)) {
          const evalTp = aksiJalan.some((a) => a.aksi !== "KELUAR") ? evaluasiUlangTp(e.cek, e.state.state) : null;
          if (aman(() => kirim(db, "pascaEntry", p0.chain, p0.ca, kartuRunnerState(pKartu, e!, aksiJalan, evalTp), now), false)) {
            ring.kartu++;
            aman(() => db.prepare("UPDATE pipa_rs_pos SET kartu_pada = ?, kartu_state = ?, kartu_skor = ?, kartu_stop = ? WHERE id = ?").run(now, e!.state.state, e!.skor.skor, tsl.stop, p0.id), null);
            if (rsId) aman(() => db.prepare("UPDATE pipa_rs SET kartu = 1 WHERE id = ?").run(rsId), null);
          }
        }
      } else if (aksiJalan.length || (tsl.stop !== null && mc !== null && mc <= tsl.stop && p0.kartu_state !== "STOP")) {
        const teks = [`🧭 <b>RUNNER STATE</b> — $${esc(p0.symbol ?? "?")} (${p0.chain}) · ${p0.jenis === "PA" ? "paper PA" : `${p0.jenis === "BP" ? "LIVE BP" : "entry manual"} — SARAN SAJA`}`, `<code>${esc(p0.ca)}</code>`,
          `TSL struktural ${uang(tsl.stop)} TERSENTUH (MC ${uang(mc)}).`, ...aksiJalan.map((a) => `🧾 PAPER ${a.aksi}: ${a.qtyPct.toFixed(0)} % kuantitas awal @ ${uang(a.mc)} — ${esc(a.alasan)}`),
          `<b>Saran: KELUAR</b>${p0.jenis === "PA" ? "" : " — tidak ada order yang dikirim bot; exit BP tetap oleh mesin BP."}`, VERSI_RS].join("\n");
        if (aman(() => kirim(db, "pascaEntry", p0.chain, p0.ca, teks, now), false)) { ring.kartu++; aman(() => db.prepare("UPDATE pipa_rs_pos SET kartu_pada = ?, kartu_state = 'STOP' WHERE id = ?").run(now, p0.id), null); }
      }
      if (selesaiPa) ring.selesai++;
    } catch (err) { ring.galat.push(String(err instanceof Error ? err.message : err).slice(0, 120)); catatGalat(db, "rs:posisi", err, p0.chain, p0.ca, now); }
    ring.msMaks = Math.max(ring.msMaks, Date.now() - t0);
    await yieldLoop();
  }
  aman(() => db.prepare("DELETE FROM pipa_rs WHERE pada < ?").run(now - 14 * 86400e3), null);
  return ring;
}

let jalan = false;
/** Job `pipa-rs` (60 dtk). */
export async function pipaRsTick(signal?: AbortSignal): Promise<void> {
  const c = getConfig().pipa;
  if (!c.aktif || !c.rs.aktif || jalan) return;
  jalan = true;
  try {
    const r = await rsTick(Date.now(), signal);
    if (r && (r.dievaluasi || r.aksiPa || r.baru || r.selesai || r.galat.length)) logger.debug(`PIPA RS: subjek ${r.subjek} (+${r.ditundaBatas} di luar batas) · evaluasi ${r.dievaluasi} · aksi PA ${r.aksiPa} · kartu ${r.kartu} · baru ${r.baru} · selesai ${r.selesai} · maks ${r.msMaks} ms/${r.panggilanMaks} panggilan · galat ${r.galat.length}`);
  } catch (err) { logger.warn({ err: String(err) }, "pipaRsTick gagal"); } finally { jalan = false; }
}
