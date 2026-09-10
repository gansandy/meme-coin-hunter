// RUNNER ENGINE — RUNNER SCORE & STATE (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md A3, PDF Mage).
// Bobot awal PDF: Absorption 30 · Structure 20 · Liquidity regime 15 · Smart-wallet persistence 15 ·
// New-buyer quality 10 · Volume efficiency 10. State: 0–40 DEAD · 40–55 DISTRIBUTION_RISK · 55–65 RECOVERY ·
// 65–75 REACCUMULATION · 75–85 EXPANSION · 85+ RUNNER.
// Komponen tanpa data (mis. smart wallet bila gmgn_json kosong) TIDAK diberi nilai tebakan: bobotnya dikeluarkan
// dari penyebut (skor = terkumpul / maksTersedia × 100) dan dicatat, supaya skor tetap sebanding 0–100.
// hitungSkor() murni (dipakai backtest); nilaiRunnerPosisi()/runnerStateTick() = sisi bot (DB + Telegram, tanpa RPC).
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSetJson } from "../db/database.js";
import { getTokenById, listOpenPositions, type PositionRow, type TokenRow } from "../db/repos.js";
import { notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { hitungMetrik, muatDeretToken, OPSI_METRIK_DEFAULT, type MetrikJendela, type MetrikRunner, type OpsiMetrik } from "./metrik.js";

export type StateRunner = "DEAD" | "DISTRIBUTION_RISK" | "RECOVERY" | "REACCUMULATION" | "EXPANSION" | "RUNNER";
export const URUTAN_STATE: StateRunner[] = ["DEAD", "DISTRIBUTION_RISK", "RECOVERY", "REACCUMULATION", "EXPANSION", "RUNNER"];

export interface BatasState { dead: number; distribusi: number; recovery: number; reakumulasi: number; ekspansi: number }
export const BATAS_STATE_DEFAULT: BatasState = { dead: 40, distribusi: 55, recovery: 65, reakumulasi: 75, ekspansi: 85 };

export interface KomponenSkor { nilai: number; maks: number; adaData: boolean; catatan: string }
export interface HasilSkor {
  skor: number; // 0–100 DIHALUSKAN: rata-rata skorSaat dengan riwayat (halusMenit terakhir) — dasar state, agar state tidak berkedip tiap menit
  skorSaat: number; // skor sesaat menit ini (0–100 setelah penskalaan ke bobot yang tersedia)
  skorMentah: number;
  maksTersedia: number;
  state: StateRunner | null; // null = data belum cukup
  dataCukup: boolean;
  komponen: { absorpsi: KomponenSkor; struktur: KomponenSkor; likuiditas: KomponenSkor; smart: KomponenSkor; pembeli: KomponenSkor; volume: KomponenSkor };
  catatan: string[];
}

export interface KonteksSkor {
  hargaMasuk: number | null;
  smartKini: number | null; // smart money / smart wallet count GMGN saat ini (null = tidak ada data)
  smartMasuk: number | null;
  kolKini: number | null;
  kolMasuk: number | null;
}

export function stateDariSkor(skor: number, b: BatasState = BATAS_STATE_DEFAULT): StateRunner {
  if (skor < b.dead) return "DEAD";
  if (skor < b.distribusi) return "DISTRIBUTION_RISK";
  if (skor < b.recovery) return "RECOVERY";
  if (skor < b.reakumulasi) return "REACCUMULATION";
  if (skor < b.ekspansi) return "EXPANSION";
  return "RUNNER";
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const f1 = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : "?");

/** Absorpsi satu jendela → 0..1. Net sell diserap (harga turun jauh lebih sedikit dari mekanis AMM) = tinggi. */
export function absorpsiJendela(j: MetrikJendela): { nilai: number; ket: string } | null {
  if (j.nBaris === 0 || j.dHargaPct === null) return null;
  if (j.netFlowPctLiq === null) return { nilai: j.dHargaPct >= 0 ? 0.6 : 0.3, ket: `tanpa liq, Δ ${f1(j.dHargaPct)}%` };
  if (j.rasioAbsorpsi !== null) {
    // net sell berarti: rasio 0 (harga tidak turun) → 1,0; rasio 1 (persis mekanis) → 0,35; ≥ 2 (jatuh 2× mekanis) → 0
    const r = j.rasioAbsorpsi;
    const nilai = r <= 1 ? 1 - 0.65 * r : clamp(0.35 - 0.35 * (r - 1), 0, 0.35);
    return { nilai, ket: `net sell ${f1(-j.netFlowPctLiq)}% liq, Δ ${f1(j.dHargaPct)}% (rasio ${f1(r)}× mekanis)` };
  }
  // Net buy (atau net sell sangat kecil): harga bertahan/naik = wajar (0,7); harga turun saat net buy = jual besar tersembunyi/umpan (0,25)
  if (j.dHargaPct >= -1) return { nilai: j.netFlowPctLiq >= 0.2 ? 0.75 : 0.65, ket: `net buy ${f1(j.netFlowPctLiq)}% liq, Δ ${f1(j.dHargaPct)}%` };
  return { nilai: 0.25, ket: `harga turun ${f1(j.dHargaPct)}% padahal net flow ${f1(j.netFlowPctLiq)}% liq` };
}

/**
 * @param riwayatSkor skorSaat beberapa menit sebelumnya (paling lama dulu) — dirata-rata bersama skor menit ini (penghalusan).
 *   Bot menyimpannya di kv runner_riwayat_<pos>; backtest memeliharanya sendiri. Kosong = tanpa penghalusan.
 */
export function hitungSkor(m: MetrikRunner, k: KonteksSkor, batas: BatasState = BATAS_STATE_DEFAULT, minMenitData = 5, riwayatSkor: number[] = []): HasilSkor {
  const catatan: string[] = [];
  // 1) ABSORPSI (30): 60% jendela pendek, 40% jendela panjang
  const a5 = absorpsiJendela(m.j5), a15 = absorpsiJendela(m.j15);
  let absorpsi: KomponenSkor;
  if (!a5 && !a15) absorpsi = { nilai: 0, maks: 30, adaData: false, catatan: "tanpa data aliran" };
  else {
    const nilai = a5 && a15 ? 0.6 * a5.nilai + 0.4 * a15.nilai : (a5 ?? a15)!.nilai;
    absorpsi = { nilai: nilai * 30, maks: 30, adaData: true, catatan: `5m: ${a5?.ket ?? "-"}; 15m: ${a15?.ket ?? "-"}` };
  }
  // 2) STRUKTUR (20)
  const s = m.struktur;
  let struktur: KomponenSkor;
  if (s.nTitik < 3 || m.harga === null) struktur = { nilai: 0, maks: 20, adaData: false, catatan: "deret harga terlalu pendek" };
  else if (s.swingLowTerakhir === null) {
    const diAtasMasuk = k.hargaMasuk !== null && k.hargaMasuk > 0 ? m.harga >= k.hargaMasuk : true;
    struktur = { nilai: diAtasMasuk ? 11 : 6, maks: 20, adaData: true, catatan: `belum ada swing low bermakna, harga ${diAtasMasuk ? "≥" : "<"} masuk` };
  } else {
    let n = 0; const ket: string[] = [];
    if (s.breakdown) { n = 0; ket.push(`BREAKDOWN di bawah swing low ${s.swingLowTerakhir.harga.toPrecision(3)}`); }
    else {
      if (s.higherLow === true) { n += 10; ket.push("higher-low"); } else if (s.higherLow === false) { n += 2; ket.push("lower-low"); } else { n += 6; ket.push("1 swing low"); }
      if (s.diAtasSwingLow) { n += 5; ket.push("di atas swing low"); }
      if (s.reclaim) { n += 5; ket.push("failed-breakdown RECLAIM"); }
      else if (s.puncak !== null && m.harga >= s.puncak * 0.97) { n += 3; ket.push("dekat puncak"); }
    }
    struktur = { nilai: clamp(n, 0, 20), maks: 20, adaData: true, catatan: ket.join(", ") };
  }
  // 3) REZIM LIKUIDITAS (15)
  let likuiditas: KomponenSkor;
  if (m.trenLiq15Pct === null) likuiditas = { nilai: 0, maks: 15, adaData: false, catatan: "tanpa tren likuiditas 15m" };
  else {
    const t = m.trenLiq15Pct;
    const n = t >= 5 ? 15 : t >= -5 ? 11 : t >= -15 ? 6 : t >= -30 ? 2 : 0;
    likuiditas = { nilai: n, maks: 15, adaData: true, catatan: `liq 15m ${t >= 0 ? "+" : ""}${f1(t)}%` };
  }
  // 4) SMART-WALLET PERSISTENCE (15): hanya bila ada data GMGN saat masuk & kini
  let smart: KomponenSkor;
  if (k.smartKini === null || k.smartMasuk === null) smart = { nilai: 0, maks: 15, adaData: false, catatan: "tanpa data smart wallet GMGN (bobot dikeluarkan)" };
  else {
    const rasio = k.smartMasuk > 0 ? k.smartKini / k.smartMasuk : k.smartKini > 0 ? 1 : 0.5;
    let n = rasio >= 1 ? 12 : rasio >= 0.8 ? 8 : rasio >= 0.5 ? 4 : 0;
    if (k.kolKini !== null && k.kolMasuk !== null) n += k.kolKini >= k.kolMasuk && k.kolKini > 0 ? 3 : k.kolKini >= k.kolMasuk * 0.7 ? 2 : 0;
    else n = Math.min(15, Math.round(n * 1.25));
    smart = { nilai: clamp(n, 0, 15), maks: 15, adaData: true, catatan: `smart ${k.smartMasuk}→${k.smartKini}${k.kolMasuk !== null ? `, KOL ${k.kolMasuk}→${k.kolKini}` : ""}` };
  }
  // 5) KUALITAS PEMBELI BARU (10)
  const j = m.j15;
  let pembeli: KomponenSkor;
  if (j.nBaris === 0 || j.pembeliUnik + j.penjualUnik === 0) pembeli = { nilai: 0, maks: 10, adaData: j.nBaris > 0, catatan: j.nBaris > 0 ? "tidak ada pembeli 15m" : "tanpa data" };
  else {
    let n = 0; const ket: string[] = [];
    const rb = j.rasioBaru ?? 0;
    n += rb >= 0.6 ? 4 : rb >= 0.4 ? 3 : rb >= 0.2 ? 2 : 1; ket.push(`baru ${Math.round(rb * 100)}%`);
    const br = j.beliRata ?? 0;
    n += br >= 100 ? 3 : br >= 30 ? 2 : br > 0 ? 1 : 0; ket.push(`rata $${Math.round(br)}`);
    if (j.pembeliUnik > j.penjualUnik) { n += 2; ket.push(`pembeli ${j.pembeliUnik} > penjual ${j.penjualUnik}`); } else ket.push(`pembeli ${j.pembeliUnik} ≤ penjual ${j.penjualUnik}`);
    if (m.rotasi && m.rotasi.rotasiPct >= 15 && (m.j15.dHargaPct ?? 0) >= -3) { n += 1; ket.push(`rotasi holder ${Math.round(m.rotasi.rotasiPct)}% harga bertahan`); }
    pembeli = { nilai: clamp(n, 0, 10), maks: 10, adaData: true, catatan: ket.join(", ") };
  }
  // 6) EFISIENSI VOLUME (10)
  let volume: KomponenSkor;
  if (j.nBaris === 0 || j.dHargaPct === null) volume = { nilai: 0, maks: 10, adaData: false, catatan: "tanpa data" };
  else if (j.volPctLiq === null) volume = { nilai: j.dHargaPct > 0 ? 6 : 4, maks: 10, adaData: true, catatan: "tanpa liq" };
  else {
    let n: number; let ket: string;
    if (j.dHargaPct > 0) { const e = j.efisiensiVolume ?? 0; n = e >= 1 ? 10 : e >= 0.3 ? 7 : 5; ket = `naik ${f1(j.dHargaPct)}% pada vol ${f1(j.volPctLiq)}% liq (efisiensi ${f1(e)})`; }
    else if (j.volPctLiq >= 50) { n = 2; ket = `churn: vol ${f1(j.volPctLiq)}% liq tanpa kemajuan (${f1(j.dHargaPct)}%)`; }
    else if (j.volPctLiq >= 10) { n = 4; ket = `vol ${f1(j.volPctLiq)}% liq, Δ ${f1(j.dHargaPct)}%`; }
    else { n = 3; ket = `sepi: vol ${f1(j.volPctLiq)}% liq`; }
    volume = { nilai: n, maks: 10, adaData: true, catatan: ket };
  }
  const komponen = { absorpsi, struktur, likuiditas, smart, pembeli, volume };
  let skorMentah = 0, maksTersedia = 0;
  for (const c of Object.values(komponen)) { if (!c.adaData) { catatan.push(c.catatan); continue; } skorMentah += c.nilai; maksTersedia += c.maks; }
  const skorSaat = maksTersedia > 0 ? (skorMentah / maksTersedia) * 100 : 0;
  const dataCukup = m.menitData >= minMenitData && absorpsi.adaData && maksTersedia >= 50;
  const deret = [...riwayatSkor.filter((v) => Number.isFinite(v)), skorSaat];
  const skor = deret.reduce((a, b) => a + b, 0) / deret.length;
  return { skor: Math.round(skor * 10) / 10, skorSaat: Math.round(skorSaat * 10) / 10, skorMentah, maksTersedia, state: dataCukup ? stateDariSkor(skor, batas) : null, dataCukup, komponen, catatan };
}

// ---------------------------------------------------------------------------------------------
// SISI BOT: nilai satu posisi (DB saja), simpan runner_state, kabari Telegram saat state berubah.
// ---------------------------------------------------------------------------------------------
export interface HasilRunnerPosisi {
  ts: number;
  posisiId: number;
  metrik: MetrikRunner;
  skor: HasilSkor;
  slStruktural: number | null;
}

function smartDariToken(t: TokenRow): { smart: number | null; kol: number | null } {
  try {
    const g = t.gmgn_json ? (JSON.parse(t.gmgn_json) as Record<string, unknown>) : null;
    if (!g) return { smart: null, kol: null };
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const smart = n(g.smartDegenCount) ?? n(g.smartWallets);
    const kol = n(g.kolCount) ?? n(g.renownedCount);
    return { smart, kol };
  } catch { return { smart: null, kol: null }; }
}

export function opsiMetrikDariConfig(): OpsiMetrik {
  const f = getConfig().uji.f4r;
  return { ...OPSI_METRIK_DEFAULT, kedalamanSwingPct: f.kedalamanSwingPct, jendelaPendekMenit: f.jendelaPendekMenit, jendelaPanjangMenit: f.jendelaPanjangMenit };
}

/** Hitung metrik + skor + state untuk satu posisi terbuka pada saat ini. DB saja, tanpa RPC. */
export function nilaiRunnerPosisi(pos: PositionRow, token: TokenRow, waktuMasuk: number, tsKini = Date.now()): HasilRunnerPosisi {
  const f = getConfig().uji.f4r;
  const deret = muatDeretToken(token.id, waktuMasuk - f.lihatMundurMenit * 60_000, tsKini);
  const metrik = hitungMetrik(deret, tsKini, opsiMetrikDariConfig());
  // Smart wallet saat masuk dicatat sekali (kv) dari gmgn_json — bila kosong, komponen ini tanpa data
  const kunciSmart = `runner_smart_masuk_${pos.id}`;
  const kini = smartDariToken(token);
  let masuk = kvGetJson<{ smart: number | null; kol: number | null } | null>(kunciSmart, null);
  if (!masuk) { masuk = kini; kvSetJson(kunciSmart, masuk); }
  // Riwayat skor sesaat untuk penghalusan (halusMenit − 1 nilai sebelumnya). Panggilan ulang dalam menit yang sama
  // (job + cabang exit) tidak menambah entri baru, hanya mengganti yang terakhir.
  const kunciRiwayat = `runner_riwayat_${pos.id}`;
  const riwayat = kvGetJson<Array<{ ts: number; skor: number }>>(kunciRiwayat, []).filter((r) => tsKini - r.ts <= f.halusMenit * 60_000 + 30_000);
  const terakhir = riwayat[riwayat.length - 1];
  const sebelumnya = terakhir && tsKini - terakhir.ts < 45_000 ? riwayat.slice(0, -1) : riwayat;
  const skor = hitungSkor(metrik, { hargaMasuk: pos.avg_entry_price, smartKini: kini.smart, smartMasuk: masuk.smart, kolKini: kini.kol, kolMasuk: masuk.kol }, f.batasState, f.minMenitData, sebelumnya.slice(-(f.halusMenit - 1)).map((r) => r.skor));
  kvSetJson(kunciRiwayat, [...sebelumnya, { ts: tsKini, skor: skor.skorSaat }].slice(-f.halusMenit));
  const sl = metrik.struktur.swingLowTerakhir ? metrik.struktur.swingLowTerakhir.harga * (1 - f.bufferSwingPct / 100) : null;
  return { ts: tsKini, posisiId: pos.id, metrik, skor, slStruktural: sl };
}

export function ringkasKomponen(h: HasilSkor): string {
  const c = h.komponen;
  const k = (x: KomponenSkor) => (x.adaData ? `${Math.round(x.nilai)}/${x.maks}` : `–/${x.maks}`);
  return `absorpsi ${k(c.absorpsi)} · struktur ${k(c.struktur)} · liq ${k(c.likuiditas)} · smart ${k(c.smart)} · pembeli ${k(c.pembeli)} · vol ${k(c.volume)}`;
}

/** Simpan satu baris runner_state + cache kv runner_kini_<pos>; kembalikan state sebelumnya (untuk deteksi perubahan). */
export function catatRunnerState(h: HasilRunnerPosisi, tokenId: number, varian: string): StateRunner | null | undefined {
  const m = h.metrik; const s = h.skor;
  getDb().prepare(
    `INSERT INTO runner_state (position_id, token_id, varian, ts, harga, skor, state, absorpsi, struktur, likuiditas, smart, pembeli, volume,
       net5_usd, net15_usd, d5_pct, d15_pct, liq_tren_pct, swing_low, higher_low, sl_struktural, detail_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(h.posisiId, tokenId, varian, h.ts, m.harga, s.skor, s.state, s.komponen.absorpsi.nilai, s.komponen.struktur.nilai, s.komponen.likuiditas.nilai,
    s.komponen.smart.adaData ? s.komponen.smart.nilai : null, s.komponen.pembeli.nilai, s.komponen.volume.nilai,
    m.j5.netFlow, m.j15.netFlow, m.j5.dHargaPct, m.j15.dHargaPct, m.trenLiq15Pct, m.struktur.swingLowTerakhir?.harga ?? null,
    m.struktur.higherLow === null ? null : m.struktur.higherLow ? 1 : 0, h.slStruktural,
    JSON.stringify({ skorSaat: s.skorSaat, komponen: Object.fromEntries(Object.entries(s.komponen).map(([k, v]) => [k, { n: Math.round(v.nilai * 10) / 10, ada: v.adaData, ket: v.catatan }])), catatan: s.catatan, rotasi: m.rotasi, reclaim: m.struktur.reclaim, breakdown: m.struktur.breakdown, menitData: m.menitData, rasioAbs5: m.j5.rasioAbsorpsi, rasioAbs15: m.j15.rasioAbsorpsi }));
  const kunci = `runner_kini_${h.posisiId}`;
  const sebelum = kvGetJson<{ state: StateRunner | null } | null>(kunci, null);
  kvSetJson(kunci, { ts: h.ts, skor: s.skor, state: s.state, dataCukup: s.dataCukup, swingLow: m.struktur.swingLowTerakhir?.harga ?? null, higherLow: m.struktur.higherLowTerakhir, slStruktural: h.slStruktural, breakdown: m.struktur.breakdown, reclaim: m.struktur.reclaim });
  return sebelum ? sebelum.state : undefined;
}

let sibuk = false;
/** Job runner-state (60 dtk): posisi F4R terbuka (+ uji.f4r.catatVarian) dinilai, dicatat, dan dikabari saat state berubah. */
export async function runnerStateTick(): Promise<void> {
  const f = getConfig().uji.f4r;
  if (sibuk) return;
  sibuk = true;
  try {
    const ikut = new Set<string>(["F4R", "R", ...f.catatVarian]); // R = varian pra-entry (10 Sep 2026)
    let n = 0;
    for (const p of listOpenPositions()) {
      const varian = kvGet(`varian_posisi_${p.id}`);
      if (!varian || !ikut.has(varian) || p.tokens_qty <= 0) continue;
      const token = getTokenById(p.token_id);
      if (!token) continue;
      try {
        const isi = Number(kvGet(`isi_pertama_${p.id}`) ?? 0);
        const h = nilaiRunnerPosisi(p, token, isi > 0 ? isi : p.opened_at);
        const sebelum = catatRunnerState(h, token.id, varian);
        n++;
        const kini = h.skor.state;
        if (varian === "F4R" && sebelum !== undefined && sebelum !== kini && kini !== null) {
          const st = h.metrik.struktur;
          notifySinyal(
            `🧭 F4R $${token.symbol ?? "?"} #${p.id}: ${sebelum ?? "—"} → ${kini} (skor ${h.skor.skor.toFixed(0)})\n` +
              `${ringkasKomponen(h.skor)}\n` +
              `harga ${h.metrik.harga?.toPrecision(4) ?? "?"}${p.avg_entry_price ? ` (${(((h.metrik.harga ?? 0) / p.avg_entry_price - 1) * 100).toFixed(0)}% dari masuk)` : ""}` +
              ` · net 5m ${h.metrik.j5.netFlow >= 0 ? "+" : "−"}$${Math.abs(h.metrik.j5.netFlow).toFixed(0)}, 15m ${h.metrik.j15.netFlow >= 0 ? "+" : "−"}$${Math.abs(h.metrik.j15.netFlow).toFixed(0)}` +
              (st.swingLowTerakhir ? ` · swing low ${st.swingLowTerakhir.harga.toPrecision(3)}${st.higherLow ? " (HL)" : ""}` : "") +
              (st.reclaim ? " · reclaim" : st.breakdown ? " · breakdown" : ""),
          );
        }
      } catch (err) {
        logger.warn({ err: String(err), positionId: p.id }, "runner-state gagal");
      }
    }
    if (n > 0) logger.debug(`runner-state: ${n} posisi dinilai`);
  } finally {
    sibuk = false;
  }
}

/** Cache state terakhir untuk posisi (dipakai posisi.ts). null bila belum ada. */
export function bacaRunnerKini(posId: number): { ts: number; skor: number; state: StateRunner | null; dataCukup: boolean; swingLow: number | null; higherLow: number | null; slStruktural: number | null; breakdown: boolean; reclaim: boolean } | null {
  return kvGetJson<{ ts: number; skor: number; state: StateRunner | null; dataCukup: boolean; swingLow: number | null; higherLow: number | null; slStruktural: number | null; breakdown: boolean; reclaim: boolean } | null>(`runner_kini_${posId}`, null);
}
