// UJI REGRESI PUSTAKA BACKTEST (17 Sep 2026, riset S) — harga SINTETIS, tanpa jaringan, tanpa DB produksi.
//   npx tsx src2/alat/uji-lib-bt.ts
//
// Bagian [1]–[5] adalah port TypeScript dari lima probe Astra (`astra/usulan/20260917-1500-probe-lib-bt.mjs`),
// dibalik menjadi uji regresi: masing-masing membuktikan bahwa cacat lama TIDAK ADA LAGI. Bagian [6]–[9] menguji
// mesin ledger satu rekening `lib-portofolio.ts`. Satu-satunya berkas yang disentuh adalah DB sementara sintetis
// di direktori temp OS (dibuat & dihapus oleh uji ini) untuk membuktikan kunci cache `loadJalur` presisi.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

const dirTemp = fs.mkdtempSync(path.join(os.tmpdir(), "uji-lib-bt-"));
const dbPath = path.join(dirTemp, "sintetis.db");
{
  const d = new Database(dbPath);
  d.prepare("CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL, liquidity_usd REAL, holder_count INTEGER, mcap_usd REAL)").run();
  const ins = d.prepare("INSERT INTO token_snapshots VALUES (?, ?, ?, NULL, NULL, NULL)");
  for (const ts of [1000, 20000, 65000, 80000]) ins.run(7, ts, 1);
  d.close();
}
process.env.BT_DB = dbPath;

const {
  simulasi, simulasiLengkap, indeksMasuk, pilihMasuk, loadJalur, evaluasi, GAP_MAKS_DETIK, TTL_MASUK_DETIK,
} = await import("./lib-bt.js");
const { replaySatuRekening } = await import("./lib-portofolio.js");
type Snap = { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null };
type Exit = import("./lib-bt.js").Exit;
type Trade = import("./lib-bt.js").Trade;

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const dekat = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
const snap = (menit: number, p: number): Snap => ({ ts: menit * 60_000, p, liq: null, hold: null, mcap: null });
const EXIT: Exit = { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 };
const NOL = { pct: 0, tetap: 0, slip: 0 };
/** Geser SELURUH stempel waktu sebuah trade sintetis (pada, keluar, arus, tanda) ke waktu masuk `waktu`. */
const geser = (t: Trade, waktu: number): Trade => { const d = waktu - t.pada; return { ...t, pada: waktu, keluar: t.keluar + d, arus: (t.arus ?? []).map((a) => ({ ...a, ts: a.ts + d })), tanda: (t.tanda ?? []).map((m) => ({ ...m, ts: m.ts + d })) }; };

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("[1] cacat 1 — TIDAK menjual mundur sebelum data putus (probe Astra: gap)");
{
  // Probe lama: 100 → 110 (menit 1) → 1 (menit 20). Mesin lama menjual di menit 1 seharga 110 → +$4 dari modal $40.
  const g = simulasi([snap(0, 100), snap(1, 110), snap(20, 1)], 0, EXIT, 40, NOL);
  harap(g.status === "unresolved", `status unresolved (${g.status})`);
  harap(g.keluar === 20 * 60_000, `keluar di quote pertama SESUDAH gap, bukan menit 1 (${g.keluar / 60_000} mnt)`);
  harap(dekat(g.net, -39.6, 0.01), `PnL pusat "terisi sesudah gap" = ${g.net.toFixed(2)} (bukan +4 seperti mesin lama)`);
  harap(dekat(g.netStres ?? 0, -40, 0.01), `skenario stres sisa −100 % = ${(g.netStres ?? 0).toFixed(2)}`);
  harap(dekat(g.eksposur ?? 0, 44, 0.01), `eksposur pada quote terakhir sebelum gap = ${(g.eksposur ?? 0).toFixed(2)}`);
  harap(g.net > (g.netStres ?? 0), "pusat > stres (dua skenario dilaporkan terpisah)");

  // Gap TEPAT di ambang masih dianggap bersambung; satu milidetik lebih → unresolved.
  const batas = GAP_MAKS_DETIK * 1000;
  const pas = simulasi([{ ...snap(0, 100) }, { ...snap(0, 100), ts: batas }], 0, EXIT, 40, NOL);
  const lewat = simulasi([{ ...snap(0, 100) }, { ...snap(0, 100), ts: batas + 1 }], 0, EXIT, 40, NOL);
  harap(pas.status === "selesai" && lewat.status === "unresolved", `ambang gap ${GAP_MAKS_DETIK} dtk tepat (${pas.status} / ${lewat.status})`);

  // Posisi yang selesai normal tidak pernah bertanda unresolved dan eksposurnya nol.
  const sl = simulasi([snap(0, 100), snap(1, 60)], 0, EXIT, 40, NOL);
  harap(sl.alasan === "SL" && sl.status === "selesai" && (sl.eksposur ?? -1) === 0, `SL normal tetap "selesai" (${sl.alasan})`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[2] cacat 2 — entry tidak lagi menuntut jalur bertahan ≥ 3 snapshot (probe: futureCoverage)");
{
  harap(indeksMasuk([snap(0, 100), snap(1, 1)], 0) === 0, "2 baris: entry DITERIMA (dulu −1)");
  harap(indeksMasuk([snap(0, 100), snap(1, 1), snap(2, 1)], 0) === 0, "3 baris: entry diterima");
  harap(indeksMasuk([snap(0, 100)], 0) === 0, "1 baris (posisi langsung tanpa jalur lanjut): entry diterima");
  harap(pilihMasuk([], 0).status === "data_hilang", "jalur kosong → data_hilang, bukan diam-diam dibuang");
  // Ledger: status dibedakan supaya penyebut laporan = SEMUA sinyal.
  harap(pilihMasuk([snap(0, 100)], 10 * 60_000).status === "tanpa_quote", "tidak ada snapshot ≥ waktu → tanpa_quote");
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[3] cacat 3 — TTL entry (probe: entryExpiry)");
{
  harap(indeksMasuk([snap(120, 100), snap(121, 100), snap(122, 100)], 45_000) === -1,
    `entry diminta detik 45, quote pertama menit 120 → TIDAK masuk (TTL ${TTL_MASUK_DETIK} dtk)`);
  const tepat = [{ ...snap(0, 100), ts: 45_000 + TTL_MASUK_DETIK * 1000 }];
  const telat = [{ ...snap(0, 100), ts: 45_000 + TTL_MASUK_DETIK * 1000 + 1 }];
  harap(indeksMasuk(tepat, 45_000) === 0, "quote tepat di TTL → masuk");
  harap(indeksMasuk(telat, 45_000) === -1, "quote 1 ms sesudah TTL → tanpa_quote");
  harap(indeksMasuk(telat, 45_000, { ttlDetik: null }) === 0, "ttlDetik: null mematikan TTL (hanya untuk membandingkan mesin lama)");
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[4] cacat 4 — cache jalur presisi (probe: cache)");
{
  const a = loadJalur(7, 0, 90_000), b = loadJalur(7, 15_000, 95_000);
  harap(a !== b, "dua rentang berbeda TIDAK berbagi array cache");
  harap(a[0]!.ts === 1000, "[0,90000] memuat ts 1000");
  harap(b[0]!.ts === 20_000, `[15000,95000] TIDAK memuat ts 1000 di luar batas (mulai ${b[0]!.ts})`);
  harap(b.every((s) => s.ts >= 15_000 && s.ts <= 95_000), "seluruh baris berada di dalam batas yang diminta");
  harap(loadJalur(7, 15_000, 95_000) === b, "panggilan ulang batas sama tetap kena cache");
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[5] cacat 5 — TP jual 100 % berhenti saat sisa nol (probe: fullTp)");
{
  const tp = simulasi([snap(0, 100), snap(1, 210), snap(2, 100)], 0, { ...EXIT, tp1: 100, porsi: 1 }, 40, { pct: 0, tetap: 1, slip: 0 });
  harap(dekat(tp.net, 37, 0.001), `net ${tp.net.toFixed(2)} = beli + satu penjualan penuh (mesin lama 36: biaya tetap ditagih dua kali)`);
  harap(tp.alasan === "TP habis", `alasan "${tp.alasan}"`);
  harap(tp.keluar === 60_000, `waktu keluar = saat TP terisi (${tp.keluar / 1000} dtk), bukan menit 2`);
  harap((tp.arus ?? []).length === 1, `hanya SATU penjualan tercatat (${(tp.arus ?? []).length})`);
  // TP parsial tetap berlanjut ke trailing.
  const sepa = simulasi([snap(0, 100), snap(1, 260), snap(2, 150)], 0, { ...EXIT, tp1: 100, porsi: 0.5 }, 40, NOL);
  harap(sepa.alasan === "trailing" && (sepa.arus ?? []).length === 2, `TP 50 % → sisa keluar lewat trailing (${sepa.alasan}, ${(sepa.arus ?? []).length} penjualan)`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[5b] time stop eksplisit: bersyarat (lama) vs keras");
{
  const jalur = Array.from({ length: 62 }, (_, m) => snap(m, m === 0 ? 100 : m <= 30 ? 130 : 125)); // rapat 1 mnt: tanpa gap
  const bersyarat = simulasi(jalur, 0, { ...EXIT, tp1: 150, ts: 60 }, 40, NOL);
  const keras = simulasi(jalur, 0, { ...EXIT, tp1: 150, ts: 60, timeStopMode: "keras" }, 40, NOL);
  harap(bersyarat.alasan === "akhir data", `bersyarat: harga +25 % (> +10 %) → time stop TIDAK berlaku (${bersyarat.alasan})`);
  harap(keras.alasan === "time stop" && keras.keluar === 60 * 60_000, `keras: dijual saat batas tahan lewat (${keras.alasan})`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[5c] evaluasi: ledger sinyal & skenario stres");
{
  const jalurGap = [snap(0, 100), snap(1, 110), snap(20, 1)];
  const jalurSl = [snap(0, 100), snap(1, 60)];
  const buat = (): Trade[] => {
    const a = simulasiLengkap(jalurGap, 0, EXIT, 40, NOL); a.pada = 0;
    const b = simulasiLengkap(jalurSl, 0, EXIT, 40, NOL); b.pada = 10 * 86_400e3;
    return [a, b];
  };
  const tr = buat();
  const ev = evaluasi(tr, () => buat(), EXIT, 5 * 86_400e3, 1, { nSinyal: 5, nTanpaQuote: 2, nDataHilang: 1 });
  harap(ev.nSinyal === 5 && ev.nTanpaQuote === 2 && ev.nDataHilang === 1, `penyebut = SEMUA sinyal (${ev.n} posisi dari ${ev.nSinyal} sinyal)`);
  harap(ev.nUnresolved === 1 && dekat(ev.eksposurUnresolved, 44, 0.01), `unresolved 1, eksposur ${ev.eksposurUnresolved.toFixed(2)}`);
  harap(dekat(ev.totalTerverifikasi, -16, 0.01), `PnL terverifikasi (tanpa unresolved) = ${ev.totalTerverifikasi.toFixed(2)}`);
  harap(ev.totalStres < ev.total, `total stres ${ev.totalStres.toFixed(2)} < total pusat ${ev.total.toFixed(2)}`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[6] ledger satu rekening: ukuran 25 % saldo, min $6, 1 posisi per chain");
{
  const rugi = [snap(0, 100), snap(1, 50)];                    // SL −25 % → jual di 50 → −50 % modal
  const datar = [snap(0, 100), snap(1, 100), snap(2, 100)];
  const mk = (id: string, chain: string, waktu: number, jalur: Snap[]) => ({
    id, chain, waktu, jalankan: (modal: number) => geser(simulasi(jalur, 0, EXIT, modal, NOL, { rekamTanda: true }), waktu),
  });
  const h = replaySatuRekening([
    mk("s1", "a", 0, rugi),                 // modal 25 % × 40 = $10 → net −$5
    mk("s2", "a", 30_000, datar),           // slot chain a masih terpakai (tutup menit 1) → skipped_slot
    mk("s3", "b", 120_000, datar),          // saldo 35 → modal $8,75 → net 0
  ], { saldoAwal: 40, cadanganGas: 2, pctSaldo: 25, minUsd: 6, maksPosisiChain: 1 });
  harap(h.nMasuk === 2 && h.nDilewatiSlot === 1, `2 masuk, 1 lewat slot (${h.nMasuk}/${h.nDilewatiSlot})`);
  harap(dekat(h.baris[0]!.modal, 10, 1e-9), `ukuran posisi 1 = 25 % × $40 = $${h.baris[0]!.modal.toFixed(2)}`);
  harap(dekat(h.baris[2]!.modal, 8.75, 1e-9), `ukuran posisi 3 mengecil ikut saldo = $${h.baris[2]!.modal.toFixed(2)}`);
  harap(dekat(h.saldoAkhir, 35, 1e-9), `saldo akhir $${h.saldoAkhir.toFixed(2)} (realized ${h.realized.toFixed(2)})`);
  harap(dekat(h.maxDrawdown, -5, 1e-9), `MDD dari KURVA EKUITAS = ${h.maxDrawdown.toFixed(2)} (ekuitas 40 → 35)`);
  harap(h.kurva.length > 0 && dekat(h.kurva[0]!.ekuitas, 40, 1e-9), `ekuitas awal kurva $${h.kurva[0]!.ekuitas.toFixed(2)} (kas + nilai posisi terbuka)`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[7] ledger: sinyal dilewati karena modal (skipped_capital), tanpa top-up");
{
  const rugiTotal = [snap(0, 100), snap(1, 1)];               // SL → hampir seluruh modal hilang
  const mk = (id: string, waktu: number) => ({
    id, chain: "a", waktu, jalankan: (modal: number) => geser(simulasi(rugiTotal, 0, EXIT, modal, NOL, { rekamTanda: true }), waktu),
  });
  const sinyal = Array.from({ length: 30 }, (_, i) => mk(`s${i}`, i * 300_000));
  const h = replaySatuRekening(sinyal, { saldoAwal: 40, cadanganGas: 2, pctSaldo: 25, minUsd: 6, maksPosisiChain: 1 });
  harap(h.nDilewatiModal > 0, `${h.nDilewatiModal} sinyal dilewati karena modal habis (denominator tetap ${h.nSinyal})`);
  harap(h.nMasuk + h.nDilewatiModal + h.nDilewatiSlot === h.nSinyal, "semua sinyal terhitung di salah satu status");
  harap(h.saldoAkhir >= 2 - 1e-9, `cadangan gas $2 tidak pernah terpakai (saldo akhir $${h.saldoAkhir.toFixed(2)})`);
  harap(h.saldoAkhir < 40, "tanpa top-up: saldo turun, ukuran ikut mengecil");
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[8] ledger: TP parsial melepas modal SEBELUM posisi tutup");
{
  // TP1 +100 % jual 50 % di menit 1, sisa keluar trailing di menit 5. Sinyal chain lain di menit 2 harus bisa
  // memakai kas yang sudah dilepas TP1.
  const naik = [snap(0, 100), snap(1, 260), snap(2, 250), snap(3, 240), snap(4, 200), snap(5, 150)];
  const datar = [snap(0, 100), snap(1, 100), snap(2, 100)];
  const mk = (id: string, chain: string, waktu: number, jalur: Snap[], x: Exit) => ({
    id, chain, waktu, jalankan: (modal: number) => geser(simulasi(jalur, 0, x, modal, NOL, { rekamTanda: true }), waktu),
  });
  const h = replaySatuRekening([
    mk("s1", "a", 0, naik, { ...EXIT, tp1: 100, porsi: 0.5 }),
    mk("s2", "b", 120_000, datar, EXIT),
  ], { saldoAwal: 12, cadanganGas: 2, pctSaldo: 50, minUsd: 6, maksPosisiChain: 1 });
  harap(h.baris[0]!.status === "masuk" && dekat(h.baris[0]!.modal, 6, 1e-9), `posisi 1 $${h.baris[0]!.modal.toFixed(2)}`);
  harap(h.baris[1]!.status === "masuk", `posisi 2 tetap bisa dibuka dari kas hasil TP1 (${h.baris[1]!.status}, $${h.baris[1]!.modal.toFixed(2)})`);
  harap(h.baris[1]!.saldoSebelum > 6, `kas saat sinyal 2 sudah naik oleh TP parsial ($${h.baris[1]!.saldoSebelum.toFixed(2)})`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[9] ledger: eksposur unresolved & saldo skenario stres");
{
  const gap = [snap(0, 100), snap(1, 110), snap(20, 1)];
  const h = replaySatuRekening([{
    id: "g", chain: "a", waktu: 0,
    jalankan: (modal: number) => simulasi(gap, 0, EXIT, modal, NOL, { rekamTanda: true }),
  }], { saldoAwal: 40, cadanganGas: 2, pctSaldo: 25, minUsd: 6 });
  harap(h.nUnresolved === 1, `1 posisi unresolved (${h.nUnresolved})`);
  harap(dekat(h.eksposurUnresolved, 11, 0.01), `eksposur $${h.eksposurUnresolved.toFixed(2)} (modal $10 × 1,1)`);
  harap(h.ekuitasStres < h.saldoAkhir, `saldo stres (penyajian ulang) $${h.ekuitasStres.toFixed(2)} < saldo pusat $${h.saldoAkhir.toFixed(2)}`);
  // Mode stres DIJALANKAN ULANG: pelepasan sesudah gap dibatalkan → modal posisi itu benar-benar hilang.
  const hs = replaySatuRekening([{
    id: "g", chain: "a", waktu: 0,
    jalankan: (modal: number) => simulasi(gap, 0, EXIT, modal, NOL, { rekamTanda: true }),
  }], { saldoAwal: 40, cadanganGas: 2, pctSaldo: 25, minUsd: 6, stres: true });
  harap(dekat(hs.saldoAkhir, 30, 1e-9), `stres dijalankan ulang: saldo akhir $${hs.saldoAkhir.toFixed(2)} (modal $10 hangus penuh)`);
  harap(dekat(hs.ekuitasStres, hs.saldoAkhir, 1e-9), "pada mode stres, ekuitasStres = saldo akhir (bukan penyajian ulang)");
}

try { fs.rmSync(dirTemp, { recursive: true, force: true }); } catch { /* Windows: better-sqlite3 masih memegang berkas */ }
console.log(gagal === 0 ? "\n✅ SEMUA UJI LIB-BT LULUS" : `\n❌ ${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
