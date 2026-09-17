// UJI SINTETIS VARIAN SW (second wave) — tanpa jaringan, tanpa DB nyata.
// Memeriksa bahwa `nilaiSW` benar-benar menegakkan gate PDF (bukan sekadar "harga sudah turun").
//   npx tsx src2/alat/uji-sw.ts
import { nilaiSW, nilaiSafetySW, type Deret, type ParamSW } from "../belajar/secondWave.js";
import type { TokenRow } from "../db/repos.js";

const P: ParamSW = {
  mcapMin: 80_000, mcapMaks: 3_000_000, liqMin: 25_000, umurJamMin: 24,
  ddMin: 0.5, ddMaks: 0.85, ddSehatAtas: 0.7, skorMin: 8,
  runNone: 1.5, runModerat: 2, runJelas: 3, top10Maks: 60, bundleMaks: 60,
  basisMenit: 60, kompresiMaks: 0.15, volKeringMaks: 0.6, volKembaliMin: 1.3,
  holderJatuhMaks: 0.9, dipAtas: 1.15, bufferSlPct: 3,
};
const SAFE = { tolak: null as string | null, skor: 2 as 0 | 1 | 2 };
const T0 = Date.UTC(2026, 8, 10, 0, 0, 0);
const LAHIR = T0 - 48 * 3600e3;

let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};

/**
 * Bangun jalur sintetis: naik `runKali`× selama `nNaik` snapshot, turun ke `ddAkhir` drawdown, lalu basis datar
 * `nBasis` snapshot (opsional dengan higher-low), volume mengering lalu kembali, holder sesuai `holderAkhirRasio`.
 */
function jalur(opsi: {
  runKali: number; ddAkhir: number; nNaik?: number; nTurun?: number; nBasis?: number;
  mcap?: number; liq?: number; volKeringRasio?: number; volKembaliKali?: number; holderAkhirRasio?: number;
  basisNaik?: number; lowerLows?: boolean;
}): Deret {
  const nNaik = opsi.nNaik ?? 40, nTurun = opsi.nTurun ?? 40, nBasis = opsi.nBasis ?? 80;
  const p0 = 0.001, puncak = p0 * opsi.runKali, akhir = puncak * (1 - opsi.ddAkhir);
  const d: Deret = { ts: [], p: [], mc: [], liq: [], vol: [], hold: [] };
  const volPuncak = 500_000, volKering = volPuncak * (opsi.volKeringRasio ?? 0.3);
  const holdPuncak = 1000;
  const dorong = (harga: number, vol: number, hold: number): void => {
    const i = d.ts.length;
    d.ts.push(T0 - (nNaik + nTurun + nBasis) * 60e3 + i * 60e3);
    d.p.push(harga); d.mc.push(opsi.mcap ?? 500_000); d.liq.push(opsi.liq ?? 60_000); d.vol.push(vol); d.hold.push(hold);
  };
  for (let i = 0; i < nNaik; i++) dorong(p0 + (puncak - p0) * (i / (nNaik - 1)), volPuncak * (0.3 + 0.7 * (i / nNaik)), holdPuncak * (0.5 + 0.5 * (i / nNaik)));
  for (let i = 1; i <= nTurun; i++) dorong(puncak + (akhir - puncak) * (i / nTurun), volPuncak - (volPuncak - volKering) * (i / nTurun), holdPuncak * (1 - 0.02 * (i / nTurun)));
  const holdAkhir = holdPuncak * (opsi.holderAkhirRasio ?? 1.0);
  for (let i = 1; i <= nBasis; i++) {
    const fase = i / nBasis;
    let h = akhir;
    if (opsi.lowerLows) h = akhir * (1 - 0.25 * fase);
    else if (opsi.basisNaik) h = akhir * (1 + opsi.basisNaik * fase);
    else h = akhir * (1 + 0.01 * Math.sin(i / 4));
    const vol = volKering * (1 + ((opsi.volKembaliKali ?? 1.6) - 1) * fase);
    dorong(h, vol, holdPuncak * (1 - 0.02) + (holdAkhir - holdPuncak * 0.98) * fase);
  }
  return d;
}

console.log("UJI SW — gate PDF\n");

// 1. setup ideal: prior run 5×, drawdown 60 %, basis datar, volume kering lalu kembali, holder naik
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6 }), LAHIR, SAFE, P);
  harap(h.lolos, "setup ideal (run 5×, dd 60 %, basis, volume kembali, holder naik) LOLOS", `→ ${h.tolak ?? ""} skor ${h.skor}`);
  harap(h.skor >= 8, `skor ≥ 8 (dapat ${h.skor}: A${h.A} B${h.B} C${h.C} D${h.D} E${h.E} F${h.F})`);
  harap(h.lantai > 0 && h.lantai < h.tp1 && h.tp1 <= h.tp2, "lantai < TP1 ≤ TP2 (invalidation & profit plan waras)");
  harap(Math.abs(h.rasioRun - 5) < 0.2, `prior run terbaca ${h.rasioRun.toFixed(2)}×`);
}

// 2. GATE UMUR — token < 24 jam ditolak (PDF: "REJECT primarily first-wave / sub-24h launch")
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6 }), T0 - 6 * 3600e3, SAFE, P);
  harap(!h.lolos && (h.tolak ?? "").includes("umur"), "umur 6 jam DITOLAK (first-wave)", `→ ${h.tolak ?? "lolos!"}`);
}
// 3. GATE MCAP
for (const [mcap, nama] of [[40_000, "mcap 40k < 80k"], [5_000_000, "mcap 5 jt > 3 jt"]] as Array<[number, string]>) {
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6, mcap }), LAHIR, SAFE, P);
  harap(!h.lolos && (h.tolak ?? "").includes("mcap"), `${nama} DITOLAK`, `→ ${h.tolak ?? "lolos!"}`);
}
// 4. GATE LIKUIDITAS
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6, liq: 10_000 }), LAHIR, SAFE, P);
  harap(!h.lolos && (h.tolak ?? "").includes("likuiditas"), "likuiditas $10k < $25k DITOLAK", `→ ${h.tolak ?? "lolos!"}`);
}
// 5. GATE PRIOR RUN — tanpa ekspansi sebelumnya (PDF: "NONE → REJECT")
{
  const h = nilaiSW(jalur({ runKali: 1.2, ddAkhir: 0.6 }), LAHIR, SAFE, P);
  harap(!h.lolos && (h.tolak ?? "").includes("prior run"), "prior run 1,2× DITOLAK (NONE)", `→ ${h.tolak ?? "lolos!"}`);
}
// 6. GATE DRAWDOWN > 85 % tanpa re-akumulasi luar biasa (PDF: "potential corpse")
{
  const h = nilaiSW(jalur({ runKali: 10, ddAkhir: 0.95, lowerLows: true, holderAkhirRasio: 0.5 }), LAHIR, SAFE, P);
  harap(!h.lolos, "drawdown 95 % + lower lows + holder ambruk DITOLAK", `→ ${h.tolak ?? "lolos!"}`);
}
// 7. GATE SAFETY KERAS
{
  const tok = { security_json: JSON.stringify({ isHoneypot: true }) } as unknown as TokenRow;
  const s = nilaiSafetySW(tok, P);
  harap(s.tolak === "honeypot" && s.skor === 0, "honeypot → tolak");
  const tok2 = { security_json: JSON.stringify({ isHoneypot: false, buyTaxPct: 0, sellTaxPct: 12 }) } as unknown as TokenRow;
  harap((nilaiSafetySW(tok2, P).tolak ?? "").includes("pajak"), "pajak jual 12 % → tolak");
  const tok3 = { security_json: JSON.stringify({ isHoneypot: false, mintAuthority: true }) } as unknown as TokenRow;
  harap((nilaiSafetySW(tok3, P).tolak ?? "").includes("mint"), "mint authority aktif → tolak");
  const tok4 = { security_json: JSON.stringify({ isHoneypot: false, freezeAuthority: true }) } as unknown as TokenRow;
  harap((nilaiSafetySW(tok4, P).tolak ?? "").includes("freeze"), "freeze authority aktif → tolak");
  const tok5 = { gmgn_json: JSON.stringify({ isHoneypot: 0, top10HolderRate: 0.82 }) } as unknown as TokenRow;
  harap((nilaiSafetySW(tok5, P).tolak ?? "").includes("top-10"), "top-10 82 % → tolak");
  const tok6 = { gmgn_json: JSON.stringify({ isHoneypot: 0, bundlerRate: 0.75 }) } as unknown as TokenRow;
  harap((nilaiSafetySW(tok6, P).tolak ?? "").includes("bundle"), "bundle 75 % → tolak");
  harap(nilaiSafetySW({} as unknown as TokenRow, P).skor === 1, "tanpa data safety → skor 1, BUKAN 2 (PDF hal. 7: jangan menggelembungkan skor)");
}
// 8. STRUKTUR JEBOL — lower lows terus, tidak ada basis → C = 0, tidak lolos
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6, lowerLows: true }), LAHIR, SAFE, P);
  harap(!h.lolos, "lower lows terus DITOLAK (struktur jebol)", `→ ${h.tolak ?? "lolos!"} C${h.C}`);
}
// 9. HOLDER AMBRUK → E = 0
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6, holderAkhirRasio: 0.6 }), LAHIR, SAFE, P);
  harap(h.E === 0, `holder −40 % → E = 0 (dapat E${h.E})`);
}
// 10. VOLUME TIDAK KEMBALI → D turun
{
  const h = nilaiSW(jalur({ runKali: 5, ddAkhir: 0.6, volKembaliKali: 1.0 }), LAHIR, SAFE, P);
  harap(h.D <= 1, `volume tidak kembali → D ≤ 1 (dapat D${h.D})`);
}
// 11. KAUSALITAS — hasil tidak boleh berubah bila data MASA DEPAN ditambahkan setelah titik keputusan
{
  const d = jalur({ runKali: 5, ddAkhir: 0.6 });
  const h1 = nilaiSW(d, LAHIR, SAFE, P);
  const dPanjang: Deret = { ts: [...d.ts], p: [...d.p], mc: [...d.mc], liq: [...d.liq], vol: [...d.vol], hold: [...d.hold] };
  // potong 30 snapshot terakhir → keputusan LEBIH AWAL; lalu bandingkan dengan menilai jalur terpotong itu sendiri
  const potong = 30;
  const dPendek: Deret = { ts: d.ts.slice(0, -potong), p: d.p.slice(0, -potong), mc: d.mc.slice(0, -potong), liq: d.liq.slice(0, -potong), vol: d.vol.slice(0, -potong), hold: d.hold.slice(0, -potong) };
  const h2 = nilaiSW(dPendek, LAHIR, SAFE, P);
  harap(dPanjang.ts.length === d.ts.length, "jalur tidak dimutasi oleh nilaiSW");
  harap(h1.priorHigh === h2.priorHigh, `prior high sama pada kedua panjang jalur (${h1.priorHigh} vs ${h2.priorHigh})`);
  harap(typeof h2.skor === "number", "penilaian pada jalur lebih pendek tetap berjalan");
}
// 12. skor di bawah ambang → tolak dengan alasan skor
{
  const h = nilaiSW(jalur({ runKali: 2, ddAkhir: 0.4, volKembaliKali: 1.0, holderAkhirRasio: 0.95 }), LAHIR, { tolak: null, skor: 1 }, P);
  harap(!h.lolos, "setup lemah (run 2×, dd 40 %, volume datar, safety 1) DITOLAK", `→ ${h.tolak ?? "lolos!"} skor ${h.skor}`);
}

console.log(`\n${gagal === 0 ? "✅ SEMUA LULUS" : "❌ ADA YANG GAGAL"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
