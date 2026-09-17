# Hasil riset MP — "cara pemilik" dikodekan apa adanya (17 Sep 2026)

Dataset `bt-data.db`, KINI = 2026-09-16 17:42 UTC. Pra-registrasi: `docs/riset/RANCANGAN-MP.md` (ditulis sebelum hasil dilihat).
Mesin: `lib-bt.ts` (ledger sinyal, TTL 120 dtk, gap 180 dtk, fee nyata) + mesin exit MP di berkas ini.
Jeda masuk 45 dtk. Aturan lolos `evaluasi` TIDAK diubah; `tengah` = median waktu masuk.

## Ringkasan

1. **Cara pemilik, dikodekan apa adanya, RUGI di data 15 hari.** MP $38: n 59 (59 token unik), menang 17 %, total -299.6, kedua paruh negatif, 0/4 exit tetangga positif.
   Tanpa fee pun masih -127.5 — jadi ini **bukan** semata-mata soal ongkos.
2. **MP lebih buruk daripada masuk acak** pada token yang sama sesudah sinyal atensi yang sama: MP -299.6 vs median acak -189.1; MP hanya mengalahkan 21/200 seed (persentil 11).
   Artinya syarat "holder naik + zona support" tidak memilih momen yang lebih baik — ia memilih momen yang lebih BURUK daripada acak.
3. **Bukan salah letak stop.** Diagnostik post-hoc dengan SL datar −25 % (zona diabaikan) memberi -306.6 — praktis sama dengan -299.6. Jarak SL struktur median 6.9 % dari harga masuk, jadi stop-nya tidak "kelewat rapat".
4. **Bagian exit pemilik justru satu-satunya yang membayar.** Dari 59 posisi, 9 keluar lewat aturan "sudah naik + volume mengering" dengan net +109.7,
   sedangkan 50 posisi keluar di SL dengan -409.3. Exit "holder turun ≥ 2 %" TIDAK PERNAH memicu — holder hampir tidak pernah turun di dalam 6 jam pertama (holder count naik monoton di sumber data kita).
5. **Averaging 1-1-2-4 bukan penyelamat**: kerugiannya lebih kecil hanya karena modal yang benar-benar ditempatkan lebih kecil ($7.08 rata-rata dari plafon $38); per dolar yang ditempatkan ia lebih buruk daripada entry tunggal.
6. **Batas data yang harus dibaca bersama vonis ini**: hanya 61 sinyal dari 355 token universe, jendela sumber atensi efektif **6,3 hari** (`caller_post`/tape mulai 10 Sep),
   `x_sebut`/`semesta30`/`metaTema` **tidak ada** di ekspor sehingga 2 dari 5 sumber narasi pemilik tidak diuji sama sekali, dan volume 5 menit adalah **selisih `vol24h`**, bukan volume interval nyata.
   Yang TIDAK dibantah oleh riset ini: cara pemilik pada jendela waktu yang lebih panjang (dia bicara "narasi" berhari-hari, universe kita 48 jam) dan pada eksekusi manual (dia melihat chart, kita melihat snapshot 60 detik).


## 1. Cakupan data — berapa token yang punya narasi + holder + volume + support sekaligus

| tahap | token |
|---|---|
| punya ≥ 1 sumber atensi (KOL / grup alpha / tape) | 4895 |
| **≥ 2 sumber INDEPENDEN dalam 6 jam** | 2625 |
| − tidak ada di tabel `tokens` / chain di luar uji | 1797 |
| − umur pool > 48 j atau `pair_created_at` kosong | 338 |
| − honeypot (`skor_rug.keras`) | 0 |
| − tidak ada snapshot pada saat atensi | 67 |
| − likuiditas < $15,000 | 68 |
| **universe MP** | **355** |

Di dalam universe (jendela pantau 6 jam sesudah atensi):

- deret **holder** ≥ 30 titik: **258** token (73 %)
- deret **volume** (`vol24h`) ≥ 30 titik: **259** token
- keduanya sekaligus: **258** token
- bar ≥ 16 titik untuk `deteksiSupport` pada saat atensi: **106** token
- volume 5 mnt **eksak** (umur < 24 j, §5): **345** token; sisanya proksi berisik

Sinyal MP penuh (holder + support + konfirmasi low): **61** dari 355 token universe.
Tanpa syarat holder: 221 · tanpa syarat support: 207.

## 2. Hasil tiap lengan vs kontrol

- — **MP $8** · n 59/61 (59 token) · menang 17 % · total -81.3 · tanpaTerbaik -87.9 · paruh -46.2/-44.5 (n 29/30) · tetangga [-81.3 -79.3 -83.9 -93.3] · hari 0 % · tanpaFee -26.8 · unres 0 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- — **MP $38** · n 59/61 (59 token) · menang 17 % · total -299.6 · tanpaTerbaik -333.8 · paruh -178.4/-169.3 (n 29/30) · tetangga [-299.6 -290.1 -311.7 -358.2] · hari 0 % · tanpaFee -127.5 · unres 0 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- — **MP $38 jeda 120 dtk** · n 60/61 (60 token) · menang 27 % · total -128.2 · tanpaTerbaik -277.8 · paruh -99.4/-203.0 (n 30/30) · tetangga [-128.2 -114.9 -115.5 -142.2] · hari 0 % · tanpaFee +93.8 · unres 1 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- — **kontrol (ii) tanpa syarat holder $38** · n 215/221 (215 token) · menang 16 % · total -858.9 · tanpaTerbaik -960.3 · paruh -457.2/-537.5 (n 107/108) · tetangga [-833.7 -835.2 -873.6 -1081.6] · hari 0 % · tanpaFee -205.5 · unres 6 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- — **kontrol (iv) tanpa syarat support $38** · n 184/207 (184 token) · menang 33 % · total -583.6 · tanpaTerbaik -701.6 · paruh -555.6/-226.1 (n 92/92) · tetangga [-583.6 -468.5 -629.1 -673.8] · hari 0 % · tanpaFee -32.4 · unres 21 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- — **kontrol (iii) exit baku SL25/TP100 $38** · n 59/61 (59 token) · menang 17 % · total -381.9 · tanpaTerbaik -422.1 · paruh -59.4/-396.1 (n 29/30) · tetangga [-391.4 -355.3 -375.0 -345.2] · hari 0 % · tanpaFee -225.5 · unres 4 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif

Alasan keluar MP $38: SL struktur 50 · naik + volume kering 9
Net per alasan keluar: SL struktur -409.3 · naik + volume kering +109.7

**Diagnostik post-hoc** (bukan pra-registrasi, tidak mengubah vonis): jarak SL struktur dari harga masuk —
p25 -0.0 % · **median 6.9 %** · p75 13.6 %.
- — **DIAGNOSTIK MP $38, SL datar −25 % (zona diabaikan)** · n 59/61 (59 token) · menang 31 % · total -306.6 · tanpaTerbaik -340.8 · paruh -69.3/-285.4 (n 29/30) · tetangga [-306.6 -188.9 -313.3 -333.0] · hari 0 % · tanpaFee -141.3 · unres 1 · tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif

## 3. Kontrol (i) — masuk acak sesudah sinyal atensi, exit MP yang sama (200 seed)

MP $38 total -299.6 vs sebaran acak: p10 -303.6 · median -189.1 · p90 -33.2
MP mengalahkan **21/200** seed acak (persentil 11).

## 4. Lengan kedua — averaging 1-1-2-4 di zona support berbeda (plafon total sama)

- averaging 1-1-2-4 (plafon $38): n 59 · total -70.5 · tanpaTerbaik -74.0 · paruh -38.7/-37.0 · menang 15 %
- entry tunggal $38 (pembanding alokasi sama): total -299.6 · tanpaTerbaik -333.8
- **Peringatan membaca angka ini**: averaging hanya MENEMPATKAN rata-rata $7.08 dari plafon $38 (rata-rata 1.3 kaki dari 4);
  kerugiannya lebih kecil terutama karena modalnya lebih kecil. Per dolar yang ditempatkan: averaging -16.9 % vs tunggal -13.4 %.

## 5. Replay satu rekening $40 (lib-portofolio)

- PUSAT: [pusat] saldo $40.00 → $6.60 (realized -33.40) | MDD -43.62 (-86.9 %) terendah $6.60 | fee $25.91 | masuk 27/59, lewat modal 32 ($192.00), lewat slot 0, unresolved 0 (eksposur $0.00)
- STRES: [stres] saldo $40.00 → $6.60 (realized -33.40) | MDD -43.62 (-86.9 %) terendah $6.60 | fee $25.91 | masuk 27/59, lewat modal 32 ($192.00), lewat slot 0, unresolved 0 (eksposur $0.00)

## 6. Vonis: **TIDAK LOLOS**

MP gagal: tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif.

Apa pun vonis ini, paper MP tetap dipasang (`src2/belajar/mp.ts`) karena ini cara pemilik dan dia ingin mengikutinya manual;
MP **tidak** dimasukkan ke `pt.varianGerbang` sehingga tidak bisa naik ke live otomatis.
