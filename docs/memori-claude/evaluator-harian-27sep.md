---
name: evaluator-harian-27sep
description: "Evaluator profit 27 Sep 04:45 WIB — uji_kertas 'selesai' bias pemenang (yang rugi tetap aktif) → nilai pakai realisasi + mark-to-market; awsnum dimatikan (−$1.815/949); kartu ⚡ early-entry tak pernah tercatat di buku_call"
metadata:
  node_type: memory
  type: project
  originSessionId: 50434ba5-decf-4096-a90f-661b16f19887
  modified: 2026-09-26T21:44:58.733Z
---

Evaluator harian 27 Sep 2026 04:45 WIB (run pertama):
- uji_kertas: baris `selesai=1` hampir hanya yang kena TP (hasil_x 2–8×); yang rugi tetap status 'aktif' dengan hasil_x = nilai kini. Menilai hanya "selesai" = SELALU positif palsu. Pakai total realisasi + open MTM (10·(hasil_x·0,98−1)).
- awsnum: 34 selesai +$2.326, 915 terbuka −$4.140 → total −$1.815 (t2 −$1.952), 881 baris belum dinilai → DIMATIKAN (config.json.bak-eval-20260927, restart 04:44, live 0).
- MTM lain: pemimpin −$652 (3 selesai, belum 25), badi_hot_plan −$97, wa_noin −$86, dompet_alpha +$48 (5 pos), manusia_badi_l07 +$14, conv_tangga_t1 +$8; gaya_besar_7h 6 pos −$7 (baru mulai).
- BDY paper 5 posisi $35 masuk: −$10,9 (3 cut −20 % tanpa E2, 1 SL impas +1,3, ALX terbuka 0,77×).
- buku_call caller 'early-entry' = 0 baris sepanjang masa (yang ada early-0/1bendera). Early RH 24 j (9 terbaca): median 0,55×, 4 ≤0,5×, 2 ≥2× → −$19,5/$10 each; conviction Solana terbaru ≈ impas (+$4,8/9).
- QuickNode 27 Sep ≈ 5.840 kredit/jam (ws RH 250 + BSC 42) — aman.
- Log: WAL DB 1,48 GB > 1 GB, arc_swap basi 7 hari; "kirim kartu riset X gagal" (bind SQLite) terakhir 03:26 sebelum restart.

**Why:** aturan matikan evaluator ("≥25 selesai & total negatif") tak pernah terpicu bila selesai hanya berisi pemenang.
**How to apply:** evaluator berikut hitung total = realisasi + MTM terbuka; cek apakah kartu ⚡ ENTRY 4 cek ([[early-empat-cek]]) memang ditulis ke buku_call. Lihat [[gaya-trader-besar]].

Run 2 (27 Sep 07:40 WIB):
- narasi_kartu puncak_x = puncak dalam jendela yang SUDAH dinilai (60 mnt pertama dulu): MANIFEST tercatat 3,73× padahal nyata 95× di 1j39m → jangan simpulkan "0 kartu ≥10×" sebelum final=1 (24 j). 8 kartu baru: jual puncak(1 j) +$71/$80, tahan 1 j +$14, paper bawaan −$3.
- Dimatikan (MTM, dinilai ≥25, total & tanpa-2-terbaik negatif; aturan "selesai ≥25" ditafsir sebagai dinilai karena bias pemenang): pemimpin −$787/293 (24 j −$355), badi_hot_plan −$89/55, wa_noin −$99/29. Cadangan config.json.bak-eval-20260927b, restart 07:36, live 0.
- Kartu ⚡ early 24 j: 14 terbaca −$75 (median ≈0,2×) — rugi 2 hari berturut. Conviction RH 4 +$15, Solana 8 ≈ $0.
- np_katalis sesudah fix 05:46: 6/6 terisi. QuickNode ≈ 4–6 rb kredit/jam (aman). WAL DB 1,55 GB.
- DexScreener batch /tokens/<30 ca> bisa kosong untuk token yang pair-nya kalah jatah → harga per CA satu-satu.

Run 3 (28 Sep 07:44 WIB; judul laporan salah tulis 07:50):
- narasi_kartu 37 kartu (33 dinilai): puncak_x MANIFEST final 175×; ≥3× hanya 2, ≥10× 1. $10/kartu: jual puncak +$1.822, tahan 24 j −$174, paper bawaan −$145. 24 j terakhir 29 kartu: 0 ≥3×, jual puncak +$66, tahan −$130 → kartu narasi tanpa MANIFEST = rugi bila ditahan.
- Kertas MTM: tak ada grup aktif ≥25 dinilai & rugi → tidak ada yang dimatikan; conv_kartu3x_semua 24 dinilai −$54 (t2 −$93) → kemungkinan mati besok. gaya_besar_7h 11 pos −$69 (median −$9). badi_a_tp4 3/3 kalah.
- Early-1bendera 24 j 15 token: −$123, semua ≤0,5× (hari ke-3 rugi). Job early-entry terdaftar tapi 0 kartu ENTRY sejak dipasang (4 cek tak pernah lolos).
- np_katalis 24 j: 54 tutup −$112/$270, tidak_terisi 19 % (429). BDY 7 pos −$21,6. QuickNode 27 Sep ≈173 rb kredit.
- Skrip siap pakai di server: /tmp/eval.cjs (ringkasan semua), /tmp/ca.cjs (CA early+conviction 24 j), /tmp/np.cjs; DexScreener per CA dijalankan di laptop.
