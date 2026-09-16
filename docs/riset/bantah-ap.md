# Bantahan varian AP — post pertama grup alpha (2026-09-16)

Agen skeptis. Tugas: **mencoba membatalkan** klaim `src2/belajar/apPostAlpha.ts` (n 116, total +1046.3, tanpa terbaik +866.8, kedua paruh positif).
Perintah: `BT_DB=<bt-data.db> npx tsx src2/alat/bt-bantah-ap.ts --modal 40`. KINI 2026-09-16 17:42, exit SL25 TP150/50 tr30 ts60, modal $40, jeda masuk 45 dtk, jendela pengamatan 6 jam, fee/slippage/evaluasi dari `lib-bt.ts`.

## Putusan: **BERTAHAN DENGAN CATATAN**

Aturan masuk direplikasi dari kode live (`periksaAp`), bukan dari `bt-b.ts`: post PERTAMA sebuah CA di SELURUH `caller_post` + post itu di chat `fomomulti` + token solana dengan `first_seen_at` < waktu post → **137 titik**, 115 punya jalur harga. Hasil: n 115, menang 33.0 %, total +1066.5, tanpa terbaik +887.0, paruh +688.2/+70.0 (n 59/56), DD -164.9 — **klaim tereproduksi** (selisih 1 trade & $20 dari kunci token per-chain di bt-b).

| serangan | hasil | membatalkan klaim? |
|---|---|---|
| (a) token unik & konsentrasi | 115 token unik / 115 trade (1 trade per token); top1 16.8 % net, top3 40.2 %, top5 59.5 %; tanpa 3 teratas +638.0, tanpa 5 teratas +432.2 | **tidak** — bandingkan rugdalio (58 posisi / 10 token, 71 % dari 1 token) |
| (b) exit "data putus" | 10 trade (8.7 % n) menyumbang +48.5 = 4.6 % net; dibuang → +1018.0 / tanpa terbaik +838.5 (tetap LOLOS) | **tidak** — tapi "akhir data" (5 trade, 32.8 % net) lebih mengganggu: buang keduanya → +667.8 / +488.3 |
| (c) jeda masuk 120 & 180 dtk | 45 dtk +887.0 (LOLOS) → 60 dtk +712.7 → 120 dtk +356.5 → 180 dtk +604.0; **semua ≥ 60 dtk gagal paruh 2** | **sebagian YA** — margin hanya ada di jeda 45 dtk |
| (d) look-ahead "token sudah dilacak" | `first_seen_at` hanya ditulis saat INSERT → kausal. Hanya 32.8 % titik punya alert copyfomo lebih dulu, dan subset itu RUGI (-153.4); yang untung justru subset TANPA alert sebelumnya (n 82, +911.6). 77.4 % post mendahului alert ≤ 6 jam | **tidak** — AP bukan "alert copyfomo lalu post" yang rugi di hasil-b (B7 −161.8) |
| (e) hari terbesar thd NET | lib 28.4 % (penyebut = hari untung saja); terhadap NET 28.4 % (2026-09-12 +303.3); ke-7 hari positif, 2 hari terbaik 48.8 % | **tidak** |
| (f) SL 20/25/30 × TP1 100/150/200 | 9/9 LOLOS, 9/9 tanpa-terbaik > 0; rentang +692.5 … +1031.5 | **tidak** — tidak bergantung pada pilihan exit |
| (g) panjang data caller_post | 2026-09-10 10:42 → 2026-09-16 17:31 = **6.28 hari**; tiap paruh ≈ 3.1 hari, paruh 2 hanya +70.0 | **sebagian YA** — terlalu pendek untuk disebut terbukti |
| (+) plasebo masuk 3 jam sesudah post | n 79, total -238.3, tanpa terbaik -311.9 | mendukung klaim (yang diukur memang postnya) |
| (+) bootstrap 2000× | P(total ≤ 0) = 0.009; CI 5/50/95 % +306.6 / +990.9 / +1832.8 | mendukung, tapi mengandaikan trade saling bebas |

## Catatan yang harus ikut dibaca

1. **Umur edge lebih pendek dari yang ditulis.** Menggeser jeda masuk dari 45 → 60 dtk saja (n tetap 115, hanya snapshot masuk yang berubah) mengubah total +1066.5 → +892.3 dan membuat paruh 2 negatif. `ap.maksLatensiDetik = 60` berarti live boleh masuk di zona yang paruh-2-nya sudah negatif di backtest.
2. **Paruh 2 tipis.** +70.0 atas n 56 ≈ $1.25/trade. Kriteria "kedua paruh > 0" lolos, tetapi nyaris.
3. **22 dari 137 sinyal (16.1 %) tidak punya snapshot dan dibuang diam-diam oleh mesin uji** — di live posisi tetap dibuka. Token yang jarang di-snapshot = token yang kurang diperhatikan bot; arah biasnya tidak diketahui.
4. **Saringan "token sudah dilacak" tidak menciptakan untung** — tanpa saringan itu hasilnya justru lebih besar (n 135, +1464.6). Saringan itu konservatif (membuang bias "ditemukan karena pump"), jadi boleh dipertahankan; median lead-nya hanya 0.19 jam.
5. **32.8 % net berasal dari 5 posisi yang "dijual" karena jendela 6 jam habis** — itu aturan pengukuran, bukan aturan dagang. Live memakai trailing + time stop 60 mnt, jadi bagian ini tidak otomatis terulang.

Angka mentah: `bantah-ap.json`.
