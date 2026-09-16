# Keluarga G — "beli koreksi ke support pada token berumur dengan atensi bertahan" (17 Sep 2026)

Tesis direktur/user: trader yang untung besar (PONS +280 % dalam 39 hari, Index +188 %, microduck +1.111 %) tidak menembak token
baru; mereka masuk ke token bernarasi kuat yang **sudah berumur**, atensinya **bertahan**, strukturnya sehat, lalu **membeli
koreksi ke support** dan **menambah bertahap saat turun (tangga 1-1-2-4)**, keluar saat balik arah.

**Hasil: TIDAK ADA kandidat yang LOLOS.** Dari 204 kombinasi (aturan masuk × semesta × tangga × chain, tiap kombinasi memilih
exit terbaik dari 36 grid) hanya 51 yang `tanpaTerbaik > 0` dan nol yang lolos uji ketat. Tesis ini **tidak sepenuhnya salah**:
arahnya benar (beli koreksi jauh lebih baik daripada beli di puncak, dan jauh lebih baik daripada beli acak pada token yang
sama), tetapi tiga dari empat komponennya tidak terbukti pada data kita: koreksi dangkal (20–30 %) **rugi besar**, "sentuh
support" **rugi**, dan **tangga 1-1-2-4 justru membunuh edge** (ia hanya penuh terisi pada posisi yang kalah). Satu-satunya
daerah positif — koreksi **≥ 40 % dari tinggi 6 jam** — punya n 35–42, untung +$108…+$121 pada modal $40/posisi, bertahan pada
jeda 120 dtk dan mengalahkan 20/20 ulangan kontrol acak, **tetapi gagal uji pecah-waktu**: seluruh untung paruh kedua berasal
dari satu posisi (paruh 2 tanpa-terbaik −$5,8), dan 2 dari 22 token menyumbang 74 % net.

Perintah ulang: `BT_DB=<path bt-data.db> npx tsx src2/alat/bt-g.ts` (± `--jeda 120 --hari 14 --kini <ms>`). Skrip: `src2/alat/bt-g.ts` (typecheck lolos).

## Semesta & cara uji

- **Kausal**: token "lolos atensi" pada alert pertama yang memenuhi (≥ 3 handle berbeda) **dan** (rentang alert ≥ 2 hari);
  sinyal hanya boleh muncul sesudah waktu itu. Dari 1.027 token ber-alert (solana + robinhood) → **94 token** (36 solana,
  58 robinhood); 918 gagal syarat atensi, 15 jalur harganya < 200 titik.
- Saringan pada waktu sinyal: umur ≥ 24 j, MC ≥ $500k (varian ≥ $1 jt), holder(t) ≥ holder(t−24 j), likuiditas(t) ≥ 0,7 ×
  liq(t−24 j) ("sehat"; varian "ketat" = liq tidak turun sama sekali; varian kontrol = tanpa saringan sehat).
- Masuk: koreksi X % (20/30/40/50) dari tinggi 6 j / 24 j + tanda bertahan (harga ≥ terendah 30/60 mnt × 1,03); atau sentuh
  support (swing low terkonfirmasi 60 mnt, umur ≤ 24 j); tangga 1-1-2-4 dengan Y = 10/15/20 % (maks 8 unit × $5 = $40) atau
  tanpa tangga ($40 sekali). Maks 1 sinyal per token per 24 jam. Harga masuk = snapshot pertama ≥ sinyal + 45 dtk (diulang 120 dtk).
- Keluar: TP +30/+50/+100 dari **rata-rata masuk**, trailing 20/30 dari puncak sesudah +20 %, SL −35/−50 dari rata-rata,
  time stop 1/3/7 hari, jendela tahan maksimum 7 hari. Fee nyata per chain + slippage 1,5 % **dibayar pada setiap cicilan**.
- Evaluasi: `evaluasi()` dari `lib-bt.ts` (tanpa-terbaik, pecah waktu pada **median waktu masuk**, tetangga, hari terbesar
  ≤ 60 %, n ≥ 30) + syarat tambahan G: token unik ≥ 15 dan harus diulang pada jeda 120 dtk.

## Tabel kandidat (semua memilih exit terbaik dari 36 grid; $ = net sesudah fee, modal $40/posisi)

| # | aturan masuk PERSIS | exit | n (token) | menang | total $ | tanpa terbaik | paruh 1/2 (tanpa terbaik) | tetangga lib | hari terbesar | DD $ | tanpa fee | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| G1 | solana+RH, atensi bertahan, umur ≥24 j, **MC ≥ $1 jt**, holder↑ & liq ≥0,7×24 j; harga ≤ **0,60 × tinggi 6 j** & ≥ terendah 30 mnt ×1,03; **tanpa tangga $40**; masuk +45 dtk | SL50 TP50/100 tr30 ts4320 | 35 (22) | 51 % | **+120,6** | +104,5 | +94,3 / **−5,8** (n 17/18) | [−47,4 +93,9 +108,8 +143,4] | 35 % | −44,6 | +245,3 | **GAGAL** — paruh 2 tanpa-terbaik ≤ 0 |
| G2 | sama, **MC ≥ $500k** | SL50 TP50/100 tr30 ts4320 | 42 (27) | 48 % | +108,1 | +92,0 | +81,3 / **−5,4** (21/21) | [−70,8 +87,7 +59,7 +130,9] | 43 % | −54,4 | +254,8 | **GAGAL** — paruh 2 ≤ 0 |
| G3 | hanya **solana**, MC ≥ $500k, sisanya sama seperti G2 | SL50 TP50/100 tr30 ts4320 | 23 (12) | 52 % | +107,4 | +91,4 | +71,2 / +4,3 | [−17,6 +75,3 +87,8 +117,3] | 33 % | −27,7 | +193,8 | **GAGAL** — n 23 < 30, token unik 12 < 15 |
| G4 | G1 tapi **jeda masuk 120 dtk** (32/35 titik benar-benar bergeser) | SL50 TP50/100 tr30 ts1440 | 35 (22) | 49 % | +111,9 | +95,8 | +89,8 / **−10,1** | [−53,5 +90,8 +99,2 +135,7] | 37 % | −45,5 | +228,2 | **GAGAL** — paruh 2 ≤ 0 (tapi edge tidak hilang oleh latensi) |
| G5 | koreksi **50 %** dari tinggi 6 j, MC ≥ $500k, tanpa tangga | SL35 TP30/100 tr20 ts1440 | 14 (11) | 71 % | +61,1 | +52,5 | +13,6 / +30,5 (7/7) | [+10,5 +61,1 +54,8 +49,1] | 40 % | −12,1 | +108,3 | **GAGAL** — n 14 < 30 (paruh terlalu kecil); satu-satunya baris dengan kedua paruh & 4/4 tetangga positif |
| G6 | G2 dengan **tangga 1-1-2-4 Y15** (rata-rata hanya 1,9 dari 8 unit terpakai) | SL50 TP50/100 tr30 ts1440 | 42 (27) | 50 % | +11,7 | −3,4 | +9,2 / −15,9 | [−27,1 +5,5 −19,4 −0,5] | 50 % | −20,6 | +35,5 | **GAGAL** — tangga menghapus edge |
| G7 | koreksi **30 %** dari tinggi 6 j, MC ≥ $500k, tanpa tangga | SL50 TP30/100 tr30 ts4320 | 89 (45) | 49 % | −86,5 | −95,1 | −14,7 / −89,0 | semua negatif | 0 % | −197,4 | +274,3 | **GAGAL** — rugi |
| G8 | koreksi **20 %** dari tinggi 24 j, MC ≥ $500k, tanpa tangga | SL50 TP30/100 tr30 ts1440 | 189 (64) | 38 % | −541,3 | −549,9 | −244,7 / −313,8 | semua negatif | 0 % | −555,3 | +65,8 | **GAGAL** — rugi berat |
| G9 | **sentuh support** (swing low ≤ 24 j) + bertahan 30 mnt, MC ≥ $500k, tanpa tangga | SL50 TP30/100 tr30 ts1440 | 130 (53) | 49 % | −226,5 | −235,1 | −56,8 / −186,8 | semua negatif | 0 % | −280,8 | +209,9 | **GAGAL** — rugi |
| K1 | **kontrol arah**: beli di puncak 24 j (harga ≥ 0,995 × tinggi 24 j) | SL35 TP30/100 tr20 ts1440 | 132 (61) | 23 % | −503,3 | −511,9 | −266,5 / −254,0 | semua negatif | 0 % | −511,8 | −66,6 | kontrol — arah tesis benar |
| K2 | **kontrol jenuh**: semua titik semesta (tanpa syarat harga) | SL50 TP30/100 tr20 ts1440 | 298 (72) | 22 % | −1.236,1 | −1.244,7 | −597,8 / −655,5 | semua negatif | 0 % | −1.244,5 | −211,0 | kontrol — semestanya sendiri mesin rugi |
| K3 | **kontrol premis atensi**: aturan G2 pada 120 token ber-alert **tanpa** atensi bertahan | SL50 TP50/100 tr20 ts1440 | 30 (22) | 43 % | +33,0 | +16,9 | +20,3 / −19,5 | [−50,1 −0,2 +61,8 −20,2] | 28 % | −65,5 | +109,8 | kontrol — atensi bertahan menambah, tapi tidak menentukan |

JSON mentah (semua 214 baris, termasuk tiap kombinasi yang rugi): `docs/riset/hasil-g.json`.

### Uji tambahan pada kandidat teratas (G1)
- **Kontrol beli acak pada token yang sama** (20 ulangan, jumlah beli per token identik, exit identik): aturan **+120,6** vs
  acak rata-rata **−156,7** (min −274,8 / maks −57,4); **0/20** ulangan acak menyamai aturan. Pada G2: +108,1 vs −221,2, 0/20.
  → sinyal koreksi-dalam membawa informasi nyata; yang tidak terbukti adalah kestabilannya antar waktu.
- **Simulasi saldo $40 urut waktu** (modal dikunci selama posisi terbuka, jadi maksimal satu posisi): G1 mengambil 14 dari 35
  sinyal → **$40 → $121,36**, titik terendah **$29,37**, rugi beruntun maks **1**, menang 64 %; urutan itu tanpa-terbaik +65,3
  dengan kedua paruh positif (+17,0 / +32,4) tetapi **n hanya 14**. G2 (MC ≥ $500k) dengan saldo yang sama hanya sempat
  mengambil **2 dari 42** sinyal dan berakhir **$18,60** — dengan $40 hasil nyata ditentukan oleh sinyal mana yang kebetulan
  datang lebih dulu, bukan oleh rata-rata aturan.
- **Konsentrasi**: 22 token unik, dua token (INU +48,3 dan NEARKAT +40,6) = **74 %** dari net; token terbaik saja 40 %.
- **Net per alasan keluar** (G1): TP +240,0 (15 posisi), trailing −41,6 (6), SL −21,5 (1), **data putus −50,2 (9)**,
  akhir data −6,1 (4). Exit pengukuran ("data putus"/"akhir data") menyumbang **−46,7 %** dari net → untungnya **bukan**
  artefak pengukuran, tetapi 26 % posisi ditutup karena lubang data.

## Pelajaran

1. **Yang bertahan dari tesis: arah.** Beli koreksi ≥ 40 % dari tinggi 6 jam = +$108 (ROI +6,4 % atas modal terpakai);
   beli di puncak 24 jam = −$503 (−9,5 %); beli acak pada token yang sama = −$157…−$221. Ada gradien yang rapi dan monoton:
   koreksi 20 % −541 → 30 % −86 → 40 % **+108** → 50 % +61 (n tinggal 14). Yang menghasilkan uang bukan "dip" biasa,
   melainkan **kapitulasi**: hanya penurunan ≥ 40 % dalam 6 jam yang cukup dalam untuk membayar fee 8 % bolak-balik.
2. **Yang gugur: tangga 1-1-2-4.** Pada 122 pasangan yang sebanding, tangga lebih baik per dolar hanya di 41 pasangan;
   rata-rata ROI tangga **−2,75 %** vs tanpa tangga **+0,31 %**. Sebabnya mekanis: pada posisi yang langsung memantul hanya
   1 dari 8 unit terisi ($5), sedangkan pada posisi yang terus jatuh semua 8 unit terisi ($40). Tangga menaruh modal terbesar
   tepat di posisi terburuk. Pada G2 tangga menurunkan untung dari +108,1 → +11,7.
3. **Yang gugur: "sentuh support".** Swing low pada time frame ≤ 24 jam tidak menahan apa pun di memecoin (−$226 atas n 130);
   yang berguna adalah *kedalaman* koreksi, bukan levelnya.
4. **Premis "sudah berumur" tidak bisa diuji terpisah** dengan data ini: syarat "atensi tersebar ≥ 2 hari" secara struktural
   memaksa token berumur ≥ 2 hari, sehingga kontrol "umur < 24 jam" menghasilkan **0 sinyal**.
5. **Premis "atensi bertahan" menambah, tapi tidak menentukan**: aturan yang sama pada token tanpa atensi bertahan tetap
   +$33 (ROI +2,8 %) vs +$108 (+6,4 %) dengan atensi. Jadi saringan atensi memperbaiki mutu, tidak menciptakan edge.
6. **Semestanya sendiri mesin rugi**: membeli titik apa pun pada token-token ini = −$1.236 atas 298 posisi (−10,4 %).
   Seluruh nilai keluarga G ada pada saringan koreksi-dalam, dan nilai itu belum cukup untuk lolos uji pecah-waktu.
7. **Untuk $40, "hold berhari-hari" mahal dalam hal kesempatan**, bukan hanya fee: exit terbaik adalah time stop 3 hari, dan
   dengan satu posisi pada satu waktu hanya 14 dari 35 sinyal (40 %) yang benar-benar bisa diambil.

## Bias data (wajib dibaca sebelum memakai angka di atas)

1. **Jendela efektif hanya ~10,5 hari.** Ekspor 15 hari, tetapi syarat atensi (≥ 2 hari) memakan awal setiap token: sinyal
   pertama baru 6 Sep, terakhir 16 Sep 17:42 (= KINI = akhir jalur harga; tidak ada satu jam pun data sesudah KINI).
2. **Time stop 7 hari tidak pernah benar-benar teruji**: posisi yang dibuka sesudah 9 Sep pasti tertutup oleh "akhir data"/
   "jendela habis". Bahkan ts 3 hari (exit terbaik G1) tidak lengkap untuk sinyal sesudah 13 Sep.
3. **Lubang data**: 26 % posisi G1 ditutup oleh aturan "data putus" (jeda snapshot > 60 mnt; sebagian token hanya punya
   cadence 10 menit). Ambang lib 15 menit tidak bisa dipakai untuk strategi tahan berhari-hari.
4. **n ≠ token unik**: G1 n 35 tapi hanya 22 token, dan 2 token = 74 % net. Syarat tambahan "token unik ≥ 15" saya pasang
   sendiri karena `Evaluasi` belum punya `nToken`.
5. **Paruh dipecah pada median waktu masuk** (bukan `kini − hari/2`), karena sinyal G baru mulai 6 Sep; memakai rumus lib
   akan menaruh hampir semua sinyal di satu paruh dan membuat uji pecah-waktu palsu.
6. **Semesta 94 token adalah token yang memang dilacak bot** (punya snapshot). Token bernarasi yang tidak pernah masuk radar
   copyfomo tidak ada di sini — jadi tesis "token dengan produk bagus & narasi kuat" hanya teruji sejauh irisannya dengan
   alert KOL.

## Catatan / bug `lib-bt.ts` (tidak diubah, sesuai aturan riset)

1. `tetanggaDari` memakai `ts: x.ts <= 60 ? 240 : 60` — untuk strategi tahan berhari-hari, tetangga itu berarti "time stop
   1 jam", strategi yang sama sekali lain. Itu **satu-satunya** tetangga yang negatif pada G1 ([−47,4] dari 4). Dengan
   tetangga di dalam grid sendiri (satu langkah ts/sl/tp/trail) G1 justru **4/4 positif** ([+112,5 +93,9 +48,8 +81,6]).
   Saran: tetangga relatif terhadap grid pemakai, bukan angka mati.
2. `simulasi` mengunci "data putus" pada 15 menit dan hanya mendukung **satu** pembelian; untuk tangga (rata-rata masuk,
   TP/SL dari rata-rata) saya menulis `simTangga` sendiri, evaluasi tetap lewat `evaluasi()`.
3. `evaluasi` menerima `tengah` dari pemakai, tetapi `ujiKeluarga` menghitungnya `kini − hari/2` — salah untuk keluarga yang
   sinyalnya tidak merata di 14 hari (persis kasus G).
4. `hariTerbesarPct` = 0 saat total ≤ 0, jadi aturan yang rugi selalu "lolos" sub-uji hari terbesar — menyesatkan saat
   membaca tabel cepat.
5. `Evaluasi` tidak punya `nToken` maupun "net per alasan keluar"; keduanya saya hitung sendiri dan keduanya menentukan
   vonis (konsentrasi token, porsi net dari exit pengukuran).
