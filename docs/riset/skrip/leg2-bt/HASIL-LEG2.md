# LEG2 — backtest "gelombang kedua sesudah konsolidasi" (hipotesis trader BSC/China & James Bull)

Sumber pertanyaan: `docs/riset/metode-trader/x-trader-25-lanjutan.md` — "jangan beli gelombang pertama; masuk di
GELOMBANG KEDUA setelah konsolidasi (sideways) pasca pump pertama". Skrip: `bt-leg2.cjs` (dibangun dari pola
`docs/riset/skrip/konviksi-bt/{bt-conviction.cjs,bt-kejar.cjs,bt-probe.cjs}`, tidak mengubah file itu).
Dijalankan di server (readonly `/opt/memehunter/data/hunter.db`), 1 proses, selesai ~68 detik.

## ATURAN DIKUNCI (sebelum melihat hasil)
- SEMESTA: token Solana & Robinhood (& BSC bila cukup) yang PERTAMA muncul di `kol_alert` 3–24 Sep 2026, dengan
  snapshot ≥ 6 jam sesudah alert pertama.
- P1: dari harga alert A, H1(t) = harga maksimum berjalan sejak A (causal). P1 terjadi saat H1(t) ≥ 2×A.
- Konsolidasi (dicari hanya dalam 24 jam sejak alert, setelah P1): harga masuk zona 45–80% H1 → jendela ≥ 30 mnt
  berturut-turut dengan rentang (maks/min−1) ≤ 35% dan tanpa low baru < 40% H1 → R = batas atas jendela.
- MASUK L2: snapshot pertama harga > R×1,05, ≤ 24 jam sejak alert. Satu masuk per token.
- Pembanding L1 (masuk di A) dan L1s (masuk di snapshot pertama ≥ 2×A, dicari di seluruh riwayat harga yang diambil).
- EXIT sama (horizon 72 jam DARI TITIK MASUK masing-masing, bukan dari alert — pilihan desain, lihat Batasan):
  jual 50% di 2×, 25% di 4×, sisa 25% trailing −40% dari puncak sejak masuk; tanpa stop sebelum 2× kecuali −60%.
  Biaya: model per-transaksi `bt-probe.cjs` (FEE_FACTOR 0,9875 + FIXED_PER_TX 0,002/transaksi), diverifikasi
  aljabar identik dengan formula asli untuk 1 beli+1 jual.

## Cakupan (berapa token semesta memenuhi konsolidasi)
| chain | lolos filter dasar | P1 tercapai | konsolidasi terkonfirmasi | breakout L2 (≤24j) | L1s tercapai |
|---|---|---|---|---|---|
| solana | 636 | 176 (28%) | 106 (17%) | 68 (11% semesta, 64% dari konsolidasi) | 210 |
| robinhood | 588 | 128 (22%) | 74 (13%) | 49 (8%, 66%) | 173 |
| bsc | 152 | 36 (24%) | 17 (11%) | 8 (5%, 47%) | 41 |
| **gabungan** | **1376** | **340 (25%)** | **197 (14%)** | **125 (9%, 64%)** | **424** |

Dari 2079 kandidat (alert pertama 3–24 Sep), 120 tanpa baris `tokens`, 193 tanpa snapshot entry, 390 tanpa data
≥6 jam → 1376 lolos dasar. Pola "gelombang kedua" jarang: hanya ~14% token semesta pernah membentuk konsolidasi
valid dalam 24 jam, dan hanya ~9% benar-benar breakout jadi posisi L2.

## Hasil per strategi ($5/posisi, net biaya)
| chain | strategi | n | winrate | rata PnL% | total $ | total $ tanpa 2 terbaik | median tahan (jam) |
|---|---|---|---|---|---|---|---|
| solana | L1 | 636 | 33% | +5,7% | +181,68 | +3,80 | 6,7 |
| solana | L1s | 210 | 31% | −10,4% | −108,82 | −134,01 | 7,8 |
| solana | **L2** | 68 | 25% | **−18,9%** | −64,18 | −84,74 | 11,4 |
| robinhood | L1 | 588 | 30% | −7,3% | −215,14 | −295,21 | 6,6 |
| robinhood | L1s | 173 | 32% | −6,8% | −58,69 | −101,91 | 4,8 |
| robinhood | **L2** | 49 | 22% | **−23,1%** | −56,67 | −76,57 | 17,1 |
| bsc (n kecil) | L1 | 152 | 30% | −13,3% | −101,11 | −134,83 | 5,1 |
| bsc | L1s | 41 | 15% | −34,7% | −71,09 | −90,49 | 2,1 |
| bsc | **L2** | 8 | 25% | −6,0% | −2,39 | −16,53 | 20,2 |
| **gabungan** | L1 | 1376 | 32% | −2,0% | −134,57 | −312,45 | 6,5 |
| **gabungan** | L1s | 424 | 30% | −11,3% | −238,60 | −281,82 | 6,3 |
| **gabungan** | **L2** | 125 | **24%** | **−19,7%** | −123,24 | −146,00 | 12,8 |

Split waktu (gabungan, rata PnL%): L1 3–13 Sep **+10,3%** → 14–24 Sep **−14,6%**; L2 3–13 Sep **−32,3%** →
14–24 Sep **−12,6%**. L2 kalah di KEDUA periode, di ketiga chain, tanpa pengecualian.

## Bootstrap per hari (1000×), selisih berpasangan per token (token yang sama, L2 vs hasil L1/L1s-nya)
| chain | L2 − L1 (poin) | CI90% | L2 − L1s (poin) | CI90% |
|---|---|---|---|
| solana | −130% | [−156%, −107%] | −26% | [−46%, −4%] |
| robinhood | −143% | [−166%, −116%] | −43% | [−63%, −22%] |
| bsc (n=8) | −140% | [−221%, −48%] | −43% | [−80%, −2%] |
| **gabungan (n=125)** | **−135%** | **[−154%, −118%]** | **−34%** | **[−50%, −18%]** |

Semua interval CI90% negatif dan TIDAK memuat nol — di ketiga chain, untuk selisih vs L1 maupun vs L1s.

## Kesimpulan
**Hipotesis DITOLAK oleh data ini.** Menunggu konsolidasi lalu masuk saat breakout gelombang kedua (L2) kalah
telak dari membeli langsung di alert KOL (L1) dan dari mengejar pucuk pump pertama (L1s) — konsisten di Solana,
Robinhood, BSC (n kecil), dan di kedua periode waktu. Mekanisme yang mungkin: token yang sampai membentuk pola
"pump-konsolidasi-breakout" dalam 24 jam sering sudah kehabisan tenaga di leg kedua (breakout gagal lanjut,
dump), sementara L1 masih menangkap sisa momentum leg pertama. Pola ini juga JARANG (≤ 9–11% semesta per chain)
sehingga bukan aturan entry yang bisa dipakai sebagai andalan meski hasilnya positif sekalipun.

## Batasan (jujur)
- **Bukan pra-registrasi** — aturan dikunci oleh pemilik SEBELUM skrip dijalankan (baik), tapi operasionalisasi
  detail zona/reset (45–80%, ambang 35%/40%, freeze-vs-berjalan H1) adalah interpretasi saya atas spek verbal;
  implementasi lain yang wajar bisa memberi angka berbeda meski arah kesimpulan (L2 kalah telak, n=125,
  CI jauh dari nol) kemungkinan besar tetap.
- **Horizon 72 jam dihitung dari titik MASUK masing-masing strategi**, bukan dari waktu alert — pilihan agar
  ketiga strategi mendapat jendela eksposur yang adil; bukan yang secara literal tertulis di brief.
- A (harga alert pertama) memakai eksekusi +2 menit (konvensi kodebase, bukan instan) — sama seperti
  `bt-conviction.cjs`/`bt-kejar.cjs`/`bt-probe.cjs`.
- **Bootstrap dipasangkan per token** (diff L2 vs L1/L1s milik token yang sama), bukan selisih rata-rata dua
  grup independen — menjawab "andai token ini ditunggu breakout-nya, lebih baik atau tidak", bukan
  "populasi L2 vs populasi L1 yang berbeda anggota".
- BSC n=8 untuk L2 — jangan dipakai sebagai kesimpulan per-chain sendiri, hanya pelengkap gabungan.
- Tanpa slippage/kedalaman likuiditas di luar model biaya baku; snapshot rapat (~60 dtk) untuk token ber-alert
  KOL diasumsikan cukup mewakili harga eksekusi nyata.
- Eksploratif satu-lintasan (tidak digrid/tuning ulang) — mengurangi risiko overfit, tapi juga belum diuji
  out-of-sample terpisah seperti validasi `runner-dip` yang GAGAL; angka ini adalah hasil in-sample penuh
  3–24 Sep.
