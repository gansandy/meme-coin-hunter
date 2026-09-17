// UJI REGRESI DUA CABANG REPLAY (17 Sep 2026) — port TypeScript dari probe Astra `astra/usulan/probe-portofolio.mjs`.
//   npx tsx src2/alat/uji-portofolio.ts
//
// Cacat yang dijaga (temuan Astra §3): dulu `replaySatuRekening(sinyal, {})` melaporkan field `ekuitasStres` yang
// hanya MENGURANGI saldo akhir di atas kertas. Modal yang hangus tidak pernah mengecilkan kas, jadi jumlah entry
// tetap sama dan skenario stres jadi terlalu optimistis. Probe Astra memakai 6 sinyal $8 tetap yang SEMUA unresolved:
//   • penyajian lama  → saldo 40, "stres" −8, 6 entry  (mustahil: rekening $40 tidak bisa membuka 6 posisi $8 yang hangus)
//   • replay sebenarnya → saldo 8, 4 entry, 2 sinyal ditolak karena kas kurang (skipped_capital)
// Uji ini membuktikan `replayDuaCabang()` memberi angka yang kedua. Tanpa DB, tanpa jaringan, harga sintetis.
import type { Trade } from "./lib-bt.js";
import { replayDuaCabang, ringkasDuaCabang, type SinyalPortofolio } from "./lib-portofolio.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const dekat = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("[1] probe Astra: 6 sinyal $8 tetap, SEMUA unresolved (netStres = −modal)");
{
  const sinyal: SinyalPortofolio[] = Array.from({ length: 6 }, (_, i) => ({
    id: String(i), chain: "sintetis", waktu: i * 10,
    jalankan: (modal: number): Trade => ({
      pada: i * 10, keluar: i * 10 + 5, net: 0, netTanpaFee: 0, alasan: "sintetis unresolved",
      status: "unresolved", netStres: -modal, eksposur: modal, biaya: 0,
      arus: [{ ts: i * 10 + 5, kas: modal }], tanda: [],
    }),
  }));
  const d = replayDuaCabang(sinyal, { ukuranTetap: 8 });
  console.log(ringkasDuaCabang(d, "     "));

  // cabang pusat: penjualan sesudah gap dipercaya → modal kembali utuh, 6 entry
  harap(dekat(d.pusat.saldoAkhir, 40), `pusat: saldo akhir $${d.pusat.saldoAkhir.toFixed(2)} (modal kembali utuh)`);
  harap(d.pusat.nMasuk === 6 && d.pusat.nDilewatiModal === 0, `pusat: ${d.pusat.nMasuk} entry, 0 lewat modal`);

  // cabang stres: replay PENUH — tiap $8 hangus saat terjadi, jadi kas cuma cukup untuk 4 posisi
  harap(dekat(d.stres.saldoAkhir, 8), `stres: saldo akhir $${d.stres.saldoAkhir.toFixed(2)} (BUKAN −8)`);
  harap(d.stres.nMasuk === 4, `stres: hanya ${d.stres.nMasuk} entry (kas mengecil membatasi entry)`);
  harap(d.stres.nDilewatiModal === 2, `stres: ${d.stres.nDilewatiModal} sinyal ditolak karena kas kurang`);
  harap(dekat(d.stres.modalDilewati, 16), `stres: nominal dilewati $${d.stres.modalDilewati.toFixed(2)}`);
  harap(d.stres.saldoAkhir >= 0, "stres: saldo tidak pernah negatif (rekening nyata tidak bisa minus)");

  // yang lama menyesatkan: pengurangan di atas kertas memberi −8 dan tetap 6 entry
  const stresKertas = d.pusat.saldoAkhir - d.pusat.baris.filter((b) => b.unresolved).reduce((a, b) => a + (b.net - b.netStres), 0);
  harap(dekat(stresKertas, -8), `penyajian lama (dihapus) akan menulis $${stresKertas.toFixed(2)} dengan ${d.pusat.nMasuk} entry — inilah yang salah`);

  // field yang menyesatkan sudah hilang dari objek hasil
  harap(!("ekuitasStres" in d.pusat), "field `ekuitasStres` sudah dihapus dari HasilPortofolio");
  harap(d.pusat.cabang === "pusat" && d.stres.cabang === "stres", "tiap cabang menandai dirinya sendiri");
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[2] tanpa posisi unresolved, kedua cabang WAJIB identik");
{
  const sinyal: SinyalPortofolio[] = Array.from({ length: 4 }, (_, i) => ({
    id: String(i), chain: "sintetis", waktu: i * 10,
    jalankan: (modal: number): Trade => ({
      pada: i * 10, keluar: i * 10 + 5, net: modal * 0.2, netTanpaFee: modal * 0.2, alasan: "tp1",
      status: "selesai", netStres: modal * 0.2, eksposur: 0, biaya: 0.1,
      arus: [{ ts: i * 10 + 5, kas: modal * 1.2 }], tanda: [],
    }),
  }));
  const d = replayDuaCabang(sinyal, { ukuranTetap: 8 });
  harap(dekat(d.pusat.saldoAkhir, d.stres.saldoAkhir), `saldo sama: $${d.pusat.saldoAkhir.toFixed(2)}`);
  harap(d.pusat.nMasuk === d.stres.nMasuk && d.pusat.nMasuk === 4, `entry sama (${d.pusat.nMasuk})`);
  harap(dekat(d.pusat.maxDrawdown, d.stres.maxDrawdown), `MDD sama (${d.pusat.maxDrawdown.toFixed(2)})`);
  harap(dekat(d.pusat.feeTotal, 0.4) && dekat(d.stres.feeTotal, 0.4), `fee kedua cabang $${d.pusat.feeTotal.toFixed(2)}`);
}

// ───────────────────────────────────────────────────────────────────────────────────────────
console.log("\n[3] MDD cabang stres dihitung dari kurva ekuitasnya SENDIRI");
{
  const sinyal: SinyalPortofolio[] = Array.from({ length: 3 }, (_, i) => ({
    id: String(i), chain: "sintetis", waktu: i * 100,
    jalankan: (modal: number): Trade => ({
      pada: i * 100, keluar: i * 100 + 50, net: 0, netTanpaFee: 0, alasan: "sintetis unresolved",
      status: "unresolved", netStres: -modal, eksposur: modal, biaya: 0,
      // tanda pada waktu masuk supaya kurva pusat tidak "berlubang" antara debit kas dan mark pertama
      arus: [{ ts: i * 100 + 50, kas: modal }], tanda: [{ ts: i * 100, nilai: modal }, { ts: i * 100 + 10, nilai: modal }],
    }),
  }));
  const d = replayDuaCabang(sinyal, { ukuranTetap: 10 });
  harap(dekat(d.pusat.maxDrawdown, 0), `pusat: MDD ${d.pusat.maxDrawdown.toFixed(2)} (tidak ada kerugian)`);
  harap(d.stres.maxDrawdown < -9, `stres: MDD ${d.stres.maxDrawdown.toFixed(2)} dari kurva ekuitasnya sendiri`);
  harap(d.stres.ekuitasTerendah < d.pusat.ekuitasTerendah, `stres terendah $${d.stres.ekuitasTerendah.toFixed(2)} < pusat $${d.pusat.ekuitasTerendah.toFixed(2)}`);
  harap(dekat(d.stres.eksposurUnresolved, d.stres.nMasuk * 10), `stres: eksposur unresolved $${d.stres.eksposurUnresolved.toFixed(2)} atas ${d.stres.nMasuk} posisi`);
}

console.log(gagal === 0 ? "\n✅ SEMUA UJI PORTOFOLIO LULUS" : `\n❌ ${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
