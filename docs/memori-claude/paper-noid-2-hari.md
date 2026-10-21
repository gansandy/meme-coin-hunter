---
name: paper-noid-2-hari
description: "Paper noid (call admin WA Moonchad) 24–26 Sep 2026, tiga aturan beku, quote Jupiter; pemilik: kalau tak berguna buang semua"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-23T23:29:28.207Z
---

24 Sep 2026 06:28 WIB terpasang (commit 9273df5) atas izin pemilik: "setuju coba pasang. test.. 2 hari saja. kalau ga guna ya
sampah di buang aja semua". Modul `src2/belajar/noidKertas.ts`, tabel `noid_kertas`, job `noid-kertas` (30 dtk, masuk jobIzin),
kait di `wa/klienWa.ts` (pengirim izin selain hiieell), ringkasan di /ujikertas, uji `src2/alat/uji-noid-kertas.ts` (15/15).
Arm: n_langsung (beli quote saat pesan, jual 3×) · n_pk20 (quote tiap 3 dtk ≤ 60 dtk, beli ≤ 80 % puncak sebelumnya, jual 2×,
di memori → restart = 'terputus') · n_p50 (quote tiap 30 dtk ≤ 1 jam, beli ≤ 50 % quote pertama, jual 3×). $5, tanpa SL; TP bila
quote JUAL ≥ tpX × harga masuk. Menerima call sampai `ujiKertas.noid.sampaiMs` = 26 Sep 06:30 WIB.
Backtest ekspor 21–24 Sep (docs/riset/wa-noid-24sep.md): langsung 3× −5 %/trade, varian tunggu dip terbaik +$3…+$9 dari 3–15 trade,
positif paruh 1, negatif paruh 2 → bukan edge.

**Why:** pemilik ingin bukti nyata cara noid ($5, TP ≥ 3×) dan cara "tunggu turun dulu" dalam hitungan detik.
**How to apply:** 26 Sep ±06:30 laporkan PnL per arm (quote nyata) + pembanding backtest; bila tidak ada arm yang jelas positif,
usulkan hapus (config noid.aktif=false, job, kode) — hapus kode/tabel hanya setelah pemilik mengiyakan.

28 Sep 17:17 (52e62df): setiap CA dari noid di WA langsung diteruskan ke topik EARLY (kartu 📲 CALL NOID berisi teks asli noid + CA + tautan), tanpa panggilan jaringan — permintaan boss 'hitungan detik'.

28 Sep 20:0x: boss membeli SENDIRI $4 per call noid (manual, dari kartu 📲 CALL NOID di topik early). Boss: 'nanti setelah berhasil kamu lihat caraku' → saat boss melaporkan berhasil, pelajari transaksinya (waktu masuk vs kartu, MC masuk, cara & waktu jual) dan turunkan aturan dari transaksi pemenang boss — jangan mengarang aturan. Terkait [[jewawut-sr-swing]], [[pola-harga-gagal]].
