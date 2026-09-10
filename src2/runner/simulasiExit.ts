// SIMULASI EXIT BERSAMA (10 Sep 2026, rencana cari-runner §5 / A4). Diekstrak APA ADANYA dari alat/backtest-f4r.ts
// supaya backtest F4R (exit pada entry F4) dan backtest runner-watch (entry pra-entry varian R dengan exit yang sama)
// memakai satu fungsi simulasi yang identik — angka backtest-f4r sebelum/sesudah ekstraksi harus sama persis.
//
// Aturan simulasi (sama untuk F4 sim & F4R): tiap baris harga = satu "tick tutup" (konfirmasi = kondisi terpenuhi di tick itu);
// biaya jual = model paper (slippage 1% + price impact, fee 2%, biaya tetap $0,207, sewa akun $0,209 kembali saat jual habis);
// entry & biaya beli = persis trade BUY asli (posisi kembar). Thesis stop umum yang menutup posisi asli (perputaran bot,
// turnover, volume mati, holder beku, rug) DISALIN pada waktu & harga yang sama — aturan itu berlaku untuk semua varian.
// Time stop TIDAK disalin (F4R punya aturannya sendiri: 240 mnt kecuali RUNNER). Deret berakhir → posisi yang masih
// terbuka dinilai di harga terakhir (MTM). Tanpa DB, tanpa RPC.
import { barisMikroDariRow, barisSnapDariRow, deretHarga, hitungMetrik, type DeretToken, type OpsiMetrik } from "./metrik.js";
import { hitungSkor, type BatasState } from "./skor.js";
import { putuskanExitF4R, type KonfigExitF4R } from "./exitF4R.js";

export interface Trade { ts: number; side: string; price: number; qty: number; usd: number; fee_usd: number; reason: string | null }
export interface PosisiData {
  id: number; token_id: number; chain: string; symbol: string | null; opened_at: number; closed_at: number | null; capital_usd: number;
  avg_entry_price: number | null; realized_pnl_usd: number; close_reason: string | null; isi_pertama: number | null;
  trades: Trade[]; mikro: Array<Record<string, number | null>>; snap: Array<Record<string, number | null>>; holder: Array<{ ts: number; address: string; usd_value: number | null }>;
}

/** Ambang simulasi = KonfigExitF4R + parameter metrik/skor (bawaan = config uji.f4r). */
export interface KonfigSimulasi extends KonfigExitF4R {
  kedalamanSwingPct: number;
  minMenitData: number;
  halusMenit: number;
  batas: BatasState;
  lihatMundurMenit: number;
}

// ---- model biaya jual paper (eksekutorPaper.ts) ----
export const PAPER = { slippageDasarPct: 1, feePct: 2, tetapUsd: 0.103 + 0.103 + 0.001, sewaUsd: 0.209, maxImpactPct: 15 };
export function jualBersih(qty: number, harga: number, liq: number | null, jualHabis: boolean): { net: number; fill: number } {
  const gross0 = qty * harga;
  const impact = liq && liq > 0 ? Math.min((gross0 / (liq / 2 + gross0)) * 100, PAPER.maxImpactPct) : PAPER.maxImpactPct;
  const fill = harga * (1 - (PAPER.slippageDasarPct + impact) / 100);
  const gross = qty * fill;
  const fee = (gross * PAPER.feePct) / 100 + PAPER.tetapUsd - (jualHabis ? PAPER.sewaUsd : 0);
  return { net: Math.max(0, gross - fee), fill };
}

/** Biaya beli paper (untuk entry sintetis backtest runner-watch; posisi kembar memakai trade BUY asli). */
export function beliPaper(usd: number, harga: number, liq: number | null): { qty: number; fill: number; invested: number } {
  const impact = liq && liq > 0 ? Math.min((usd / (liq / 2 + usd)) * 100, PAPER.maxImpactPct) : PAPER.maxImpactPct;
  const fill = harga * (1 + (PAPER.slippageDasarPct + impact) / 100);
  const fee = (usd * PAPER.feePct) / 100 + PAPER.tetapUsd + PAPER.sewaUsd;
  const qty = Math.max(0, usd - fee) / fill;
  return { qty, fill, invested: usd };
}

export interface HasilSim { pnl: number; alasan: string; menit: number; terbuka: boolean; states: string; skorMin: number | null; skorMaks: number | null; nTick: number; lini: string[] }

/**
 * Simulasi satu posisi di deret harga per menit. mode "F4" = aturan F4 (SL −35%, TP +43%/40%, TP +130%/50%, trailing 35%, time stop 240);
 * mode "F4R" = metrik → skor → putuskanExitF4R (fungsi bot). detail=true mengisi lini masa per menit (mode F4R).
 */
export function simulasi(p: PosisiData, deret: DeretToken, mode: "F4" | "F4R", cfg: KonfigSimulasi, opsiMetrik: OpsiMetrik, detail = false): HasilSim | null {
  const entry = p.avg_entry_price ?? 0;
  const beli = p.trades.find((t) => t.side === "BUY");
  if (!(entry > 0) || !beli) return null;
  const ts0 = p.isi_pertama ?? p.opened_at;
  let qty = beli.qty; const invested = beli.usd; let kas = 0;
  const titik = deretHarga(deret).filter((t) => t.ts > ts0);
  if (titik.length === 0) return null;
  // Thesis stop umum yang menutup posisi asli → disalin (kecuali time stop)
  const jualThesis = p.trades.filter((t) => t.side === "SELL" && (t.reason === "THESIS_STOP" || t.reason === "RUG"));
  const salinThesis = jualThesis.length > 0 && !/Time stop/i.test(p.close_reason ?? "") ? jualThesis[jualThesis.length - 1]! : null;
  let tp1 = false, tp2 = false, puncak = entry, sl: number | null = mode === "F4" ? entry * 0.65 : null;
  const lini: string[] = []; const urutState: string[] = []; let skorMin: number | null = null, skorMaks: number | null = null;
  const riwayatSkor: number[] = []; // penghalusan skor seperti bot (kv runner_riwayat_<pos>)
  const liqPada = (ts: number): number | null => { let l: number | null = null; for (const m of deret.mikro) if (m.ts <= ts && m.liq) l = m.liq; if (l === null) for (const s of deret.snap) if (s.ts <= ts && s.liq) l = s.liq; return l; };
  const selesai = (harga: number, ts: number, alasan: string, terbuka = false): HasilSim => {
    if (qty > 1e-12) { kas += jualBersih(qty, harga, liqPada(ts), true).net; qty = 0; }
    const states = urutState.filter((s, i) => i === 0 || s !== urutState[i - 1]).join("→");
    return { pnl: kas - invested, alasan, menit: Math.round((ts - ts0) / 60_000), terbuka, states, skorMin, skorMaks, nTick: titik.length, lini };
  };
  for (const t of titik) {
    const harga = t.harga; const umur = (t.ts - ts0) / 60_000;
    if (salinThesis && t.ts >= salinThesis.ts) { // thesis stop asli mendahului tick ini: jual di harga isi asli
      const net = qty * salinThesis.price * (1 - PAPER.feePct / 100) - PAPER.tetapUsd + PAPER.sewaUsd; kas += Math.max(0, net); qty = 0;
      return { pnl: kas - invested, alasan: `thesis F4 (${(p.close_reason ?? "").replace(/^Thesis stop: /, "").slice(0, 28)})`, menit: Math.round((salinThesis.ts - ts0) / 60_000), terbuka: false, states: urutState.filter((s, i) => i === 0 || s !== urutState[i - 1]).join("→"), skorMin, skorMaks, nTick: titik.length, lini };
    }
    if (harga > puncak) puncak = harga;
    const naik = (harga / entry - 1) * 100;
    if (mode === "F4") {
      if (sl !== null && harga <= sl) { const jh = Math.min(sl, harga); kas += jualBersih(qty, jh, liqPada(t.ts), true).net; qty = 0; return selesai(jh, t.ts, tp2 ? "trailing" : tp1 ? "SL +12%" : "SL −35%"); }
      if (!tp1 && harga >= entry * 1.43) { const r = jualBersih(qty * 0.4, Math.max(entry * 1.43 * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 0.6; tp1 = true; sl = entry * 1.12; }
      if (tp1 && !tp2 && harga >= entry * 2.3) { const r = jualBersih(qty * 0.5, Math.max(entry * 2.3 * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 0.5; tp2 = true; }
      if (tp2) sl = Math.max(sl ?? 0, puncak * 0.65, entry * 1.12);
      if (umur >= 240 && naik < 10) return selesai(harga, t.ts, "time stop");
      continue;
    }
    // ---- F4R: metrik → skor → keputusan (fungsi bot)
    const metrik = hitungMetrik(deret, t.ts, opsiMetrik);
    const skor = hitungSkor(metrik, { hargaMasuk: entry, smartKini: null, smartMasuk: null, kolKini: null, kolMasuk: null }, cfg.batas, cfg.minMenitData, riwayatSkor.slice(-(cfg.halusMenit - 1)));
    riwayatSkor.push(skor.skorSaat);
    if (skor.dataCukup) { skorMin = skorMin === null ? skor.skor : Math.min(skorMin, skor.skor); skorMaks = skorMaks === null ? skor.skor : Math.max(skorMaks, skor.skor); }
    const stateTeks: string = skor.state ?? "?";
    urutState.push(stateTeks);
    const k = putuskanExitF4R(
      { entry, harga, umurMenit: umur, tp1Selesai: tp1, slKini: sl, runner: { state: skor.state, skor: skor.skor, dataCukup: skor.dataCukup, struktur: metrik.struktur }, naikKonfirmasi: (x) => harga >= x, turunKonfirmasi: (x) => harga <= x },
      cfg,
    );
    if (detail) lini.push(`${String(Math.round(umur)).padStart(4)}m ${harga.toPrecision(4)} ${naik >= 0 ? "+" : ""}${naik.toFixed(0).padStart(4)}% skor ${skor.dataCukup ? skor.skor.toFixed(0).padStart(3) : "  -"} ${stateTeks.padEnd(17)} net5 ${metrik.j5.netFlow >= 0 ? "+" : "-"}$${Math.abs(metrik.j5.netFlow).toFixed(0).padStart(6)} Δ5 ${(metrik.j5.dHargaPct ?? 0).toFixed(1).padStart(6)}% rasioAbs ${metrik.j5.rasioAbsorpsi === null ? "   -" : metrik.j5.rasioAbsorpsi.toFixed(2).padStart(5)} sl ${(k.slBaru ?? 0).toPrecision(3)} SL@${metrik.struktur.swingLowTerakhir?.harga.toPrecision(3) ?? "-"}${metrik.struktur.higherLow ? " HL" : ""}${metrik.struktur.breakdown ? " BD" : ""}${metrik.struktur.reclaim ? " RC" : ""} ${k.aksi === "jual" ? "JUAL " + k.label : k.catatan ? "tahan (" + k.catatan.slice(0, 40) + ")" : ""}`);
    if (k.slBaru !== null) sl = k.slBaru;
    if (k.aksi === "jual") {
      if (k.label.startsWith("TP+")) { const r = jualBersih(qty * k.porsi, Math.max(entry * (1 + cfg.tp1Pct / 100) * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 1 - k.porsi; tp1 = true; continue; }
      const jh = /^(SL_|TSL_)/.test(k.label) && k.slBaru !== null ? Math.min(k.slBaru, harga) : harga;
      return selesai(jh, t.ts, k.label);
    }
  }
  const akhir = titik[titik.length - 1]!;
  return selesai(akhir.harga, akhir.ts, "terbuka (MTM)", true);
}

export function bangunDeret(p: Pick<PosisiData, "mikro" | "snap" | "holder">): DeretToken {
  return {
    mikro: p.mikro.map((r) => barisMikroDariRow(r as never)),
    snap: p.snap.map((r) => barisSnapDariRow(r as never)),
    holder: p.holder.map((h) => ({ ts: h.ts, address: h.address, usd: h.usd_value })),
  };
}

/** Max drawdown kumulatif urut waktu dari deret PnL per posisi. */
export function maxDrawdown(pnls: number[]): number {
  let kum = 0, puncak = 0, dd = 0;
  for (const p of pnls) { kum += p; puncak = Math.max(puncak, kum); dd = Math.min(dd, kum - puncak); }
  return dd;
}
