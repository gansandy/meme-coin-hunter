// RUNNER ENGINE — KEPUTUSAN EXIT VARIAN F4R (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md A4).
// Fungsi MURNI: dipanggil posisi.ts (cabang khusus kode "F4R") dan backtest (alat/backtest-f4r.ts) dengan masukan yang sama,
// sehingga yang diuji di backtest persis yang dijalankan bot. Satu keputusan per tick.
//
// Aturan (PDF Mage — drawdown bukan sinyal; yang dibaca adalah state pasar):
//   SEBELUM TP1: SL struktural = di bawah swing low bermakna terakhir (buffer), lantai keras −50% dari masuk;
//                jebol swing low tapi skor ≥ skorTahan (absorpsi) → TAHAN; DEAD → keluar; DISTRIBUTION_RISK → keluar
//                (bawaan: hanya saat rugi, uji.f4r.keluarDistribusiHanyaSaatRugi).
//   TP1 +43% jual 40% (persis F4, supaya sebanding).
//   SESUDAH TP1: RUNNER/EXPANSION → sisa dipegang dengan TSL struktural di bawah higher-low terakhir (ratchet naik);
//                REACCUMULATION/RECOVERY → tahan (lantai sesudah TP1); DISTRIBUTION_RISK/DEAD → jual sisa.
//   Time stop timeStopMenit bila belum naik minNaikPct — kecuali state RUNNER.
//   Thesis stop umum (rug, turnover, volume mati, perputaran bot) tetap berlaku di posisi.ts sebelum fungsi ini.
import type { Struktur } from "./metrik.js";
import type { StateRunner } from "./skor.js";

export interface KonfigExitF4R {
  lantaiKerasPct: number; // SL keras sebelum TP1 (% di bawah masuk) saat data runner cukup, mis. 50
  lantaiTanpaDataPct: number; // SL keras sebelum TP1 saat data runner BELUM cukup (tanpa bukti absorpsi, jangan lebih dalam dari F4), mis. 35
  lantaiSetelahTp1Pct: number; // lantai sisa sesudah TP1 relatif harga masuk saat data cukup, mis. −30 (= 0,7× masuk)
  lantaiSetelahTp1TanpaDataPct: number; // lantai sisa sesudah TP1 saat data belum cukup, mis. 12 (= BEP+12% seperti F4)
  bufferSwingPct: number; // SL = swing low × (1 − buffer%)
  skorTahan: number; // jebol swing low ditahan bila skor ≥ ini (absorpsi/reakumulasi)
  keluarDistribusiHanyaSaatRugi: boolean;
  tp1Pct: number;
  tp1Porsi: number;
  timeStopMenit: number;
  minNaikPct: number;
  minMenitState: number; // umur posisi minimal sebelum state boleh menjual
}

export interface RunnerUntukExit {
  state: StateRunner | null;
  skor: number;
  dataCukup: boolean;
  struktur: Pick<Struktur, "swingLowTerakhir" | "higherLowTerakhir" | "higherLow" | "breakdown" | "reclaim">;
}

export interface MasukanExitF4R {
  entry: number;
  harga: number;
  umurMenit: number;
  tp1Selesai: boolean;
  slKini: number | null; // sl_price posisi saat ini (ratchet TSL sesudah TP1)
  runner: RunnerUntukExit | null;
  naikKonfirmasi: (target: number) => boolean; // harga terkonfirmasi ≥ target (candle tutup / dua tick)
  turunKonfirmasi: (batas: number) => boolean; // harga terkonfirmasi ≤ batas
}

export interface KeputusanF4R {
  aksi: "tahan" | "jual";
  porsi: number; // 0..1 dari qty saat ini
  label: string; // alasan ringkas untuk trades.reason (SL_STRUKTUR, SL_LANTAI, TP+43%, STATE_DEAD, TSL_STRUKTUR, TIME_STOP…)
  alasan: string; // kalimat untuk notifikasi / close_reason
  slBaru: number | null; // level SL efektif yang dipakai tick ini (untuk positions.sl_price & dashboard)
  catatan: string | null; // mis. "jebol swing low ditahan: skor 71 (REACCUMULATION)"
}

const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`;

export function putuskanExitF4R(x: MasukanExitF4R, c: KonfigExitF4R): KeputusanF4R {
  const naikPct = x.entry > 0 ? (x.harga / x.entry - 1) * 100 : 0;
  const r = x.runner;
  const adaData = !!r && r.dataCukup;
  const state: StateRunner | null = adaData && x.umurMenit >= c.minMenitState ? r!.state : null;
  const skor = adaData ? r!.skor : null;
  const swingLow = r?.struktur.swingLowTerakhir?.harga ?? null;
  const tahan = (slBaru: number | null, catatan: string | null = null): KeputusanF4R => ({ aksi: "tahan", porsi: 0, label: "", alasan: "", slBaru, catatan });
  const jual = (porsi: number, label: string, alasan: string, slBaru: number | null): KeputusanF4R => ({ aksi: "jual", porsi, label, alasan, slBaru, catatan: null });

  // ---- TP1 (+43% jual 40%) — didahulukan: harga sedang di atas, bukan kondisi bahaya
  if (!x.tp1Selesai && x.naikKonfirmasi(x.entry * (1 + c.tp1Pct / 100))) {
    return jual(c.tp1Porsi, `TP+${c.tp1Pct}%`, `TP1 +${c.tp1Pct}% jual ${Math.round(c.tp1Porsi * 100)}%`, x.slKini);
  }

  if (!x.tp1Selesai) {
    // ---- SEBELUM TP1. Lantai keras −50% hanya bila state pasar terbaca (ada data mikro); tanpa data → lantai F4 (−35%)
    const lantaiPct = adaData ? c.lantaiKerasPct : c.lantaiTanpaDataPct;
    const lantai = x.entry * (1 - lantaiPct / 100);
    const slStruk = swingLow !== null ? swingLow * (1 - c.bufferSwingPct / 100) : null;
    // SL efektif yang dilaporkan: struktural bila ada & di atas lantai, kalau tidak lantai keras
    const slEfektif = slStruk !== null && slStruk > lantai ? slStruk : lantai;
    if (x.turunKonfirmasi(lantai)) return jual(1, "SL_LANTAI", `SL lantai keras −${lantaiPct}%${adaData ? "" : " (data runner belum cukup)"} (harga ${pct(naikPct)} dari masuk)`, lantai);
    if (state === "DEAD") return jual(1, "STATE_DEAD", `state DEAD (skor ${skor?.toFixed(0)}) — pasar mati, keluar tanpa menunggu SL (${pct(naikPct)})`, slEfektif);
    if (state === "DISTRIBUTION_RISK" && (!c.keluarDistribusiHanyaSaatRugi || x.harga < x.entry)) {
      return jual(1, "STATE_DISTRIBUSI", `state DISTRIBUTION_RISK (skor ${skor?.toFixed(0)}) saat ${pct(naikPct)} — distribusi, keluar`, slEfektif);
    }
    if (slStruk !== null && slStruk > lantai && x.turunKonfirmasi(slStruk)) {
      if (skor !== null && skor >= c.skorTahan) return tahan(slEfektif, `jebol swing low ${swingLow!.toPrecision(3)} DITAHAN: skor ${skor.toFixed(0)} (${state ?? "?"}) ≥ ${c.skorTahan}`);
      return jual(1, "SL_STRUKTUR", `SL struktural: jebol swing low ${swingLow!.toPrecision(3)} (skor ${skor === null ? "?" : skor.toFixed(0)}, ${state ?? "state belum ada"}), ${pct(naikPct)}`, slStruk);
    }
    if (x.umurMenit >= c.timeStopMenit && naikPct < c.minNaikPct && state !== "RUNNER") {
      return jual(1, "TIME_STOP", `time stop F4R: ${Math.round(x.umurMenit)} mnt, baru ${pct(naikPct)} (< ${c.minNaikPct}%), state ${state ?? "?"}`, slEfektif);
    }
    return tahan(slEfektif);
  }

  // ---- SESUDAH TP1: sisa 60%. Lantai −30% hanya bila state terbaca; tanpa data → BEP+12% seperti F4. SL hanya naik (ratchet).
  const lantaiTp1Pct = adaData ? c.lantaiSetelahTp1Pct : c.lantaiSetelahTp1TanpaDataPct;
  const lantaiTp1 = x.entry * (1 + lantaiTp1Pct / 100);
  let sl = Math.max(x.slKini ?? 0, lantaiTp1);
  let catatan: string | null = null;
  if (state === "RUNNER" || state === "EXPANSION") {
    const hl = r?.struktur.higherLowTerakhir ?? swingLow;
    if (hl !== null) {
      const tsl = hl * (1 - c.bufferSwingPct / 100);
      if (tsl > sl) { sl = tsl; catatan = `TSL struktural dinaikkan ke ${tsl.toPrecision(3)} (di bawah higher-low ${hl.toPrecision(3)}, ${state})`; }
    }
  }
  if (x.turunKonfirmasi(sl)) {
    const label = sl <= lantaiTp1 * 1.0001 ? "SL_LANTAI_TP1" : "TSL_STRUKTUR";
    return jual(1, label, label === "SL_LANTAI_TP1" ? `lantai sesudah TP1 (${pct(lantaiTp1Pct)} dari masuk${adaData ? "" : ", data runner belum cukup"}) tersentuh, ${pct(naikPct)}` : `TSL struktural ${sl.toPrecision(3)} tersentuh (${state ?? "?"}), ${pct(naikPct)}`, sl);
  }
  if (state === "DEAD" || state === "DISTRIBUTION_RISK") return jual(1, `STATE_${state === "DEAD" ? "DEAD" : "DISTRIBUSI"}`, `state ${state} (skor ${skor?.toFixed(0)}) sesudah TP1 — jual sisa di ${pct(naikPct)}`, sl);
  if (x.umurMenit >= c.timeStopMenit && naikPct < c.minNaikPct && state !== "RUNNER") {
    return jual(1, "TIME_STOP", `time stop F4R sesudah TP1: ${Math.round(x.umurMenit)} mnt, sisa ${pct(naikPct)}, state ${state ?? "?"}`, sl);
  }
  return tahan(sl, catatan);
}
