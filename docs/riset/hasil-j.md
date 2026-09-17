# Keluarga J — "semesta uji tercemar rug & token pajak" (17 Sep 2026)

**Kritik direktur/user yang diuji:** *"Semesta uji tercemar rug & token pajak, jadi semua aturan tampak rugi. Trader
yang untung memilih token yang sudah tersaring pasar (halaman utama/trending DexScreener, bukan rug, bukan tax 99 %),
lalu entry. Uji ulang di semesta BERSIH, dipisah low/mid/high cap."* — plus tambahan wajib: saring juga higiene token
standar (bundler, sniper, top-10, dev/insider, otoritas mint/freeze, fresh/rat wallet, wash volume, nama kembar).

**Jawaban singkat: premisnya salah secara terukur, dan membersihkan semesta membuat hasil LEBIH BURUK, bukan lebih baik.**

1. **Token pajak praktis tidak ada di semesta kita.** Dari 7.800 alert beli yang punya data keamanan, pajak maksimum
   (beli/jual) adalah **10 %**; hanya **4 alert (0,05 %)** berpajak > 5 %; **nol** yang ≥ 50 %, apalagi 99 %.
   Honeypot: **410 alert (5,3 %)**. Jadi "rug & tax" menjelaskan paling banyak ~5 % semesta — bukan penyebab kerugian.
2. **Membersihkan semesta memperburuk hasil per posisi.** Ikut semua alert KOL: KOTOR **−8,17 %/posisi** →
   BERSIH **−10,55 %** → BERSIH+HIGIENE **−13,09 %**. Sepuluh varian saringan diuji; **tidak satu pun membalik tanda**
   di tier mana pun. Yang dibuang saringan justru bagian semesta yang paling murah (token kecil & muda), dan yang
   tersisa adalah token besar-mahal yang edge kotornya sudah nol.
3. **Kontrol acak menang di satu tempat.** Di tier LOW semesta bersih, beli pada waktu ACAK menghasilkan **+$100,3**
   rata-rata sementara ikut alert KOL **−$144,6**. Artinya di tier itu alert KOL bukan sekadar tanpa informasi — ia
   **negatif**: sinyalnya datang setelah harga bergerak.
4. **Nol kandidat baru LOLOS.** Dari **201 baris** yang diuji, 2 lolos lima syarat pada jeda 45 dtk, dan keduanya gugur:
   `bsc @loganlim_x` runtuh pada jeda 120 dtk (tanpa-terbaik +144,8 → **−1,2**), dan `solana @rugdalio` sudah diketahui
   sebelum riset ini (dan itu di semesta KOTOR — saringan bersih justru memotong sampelnya dari n 42 ke n 20 dan
   membuatnya gagal paruh 1).

Skrip: `src2/alat/bt-j.ts` (typecheck lolos). Jalankan:
```
BT_DB="<...>/bt-data.db" npx tsx src2/alat/bt-j.ts            # jeda 45 dtk (baku); ketahanan 120 dtk otomatis
BT_DB="<...>/bt-data.db" npx tsx src2/alat/bt-j.ts --jeda 120 # seluruh tabel pada latensi 120 dtk
```
KINI = `MAX(kol_alert.pada)` = 2026-09-16 17:42 UTC · 14 hari · modal $40/posisi · fee + slippage 1,5 % + biaya tetap
per chain dari `lib-bt.ts` · jendela tahan 6 jam · `tengah` uji pecah-waktu = **median waktu sinyal** keluarga itu
(bukan `kini − hari/2`, yang palsu untuk keluarga dengan sinyal tidak merata). JSON mentah 201 baris: `hasil-j.json`.

---

## 1. Definisi SEMESTA BERSIH (semuanya dihitung PADA waktu sinyal)

| syarat | sumber | catatan look-ahead |
|---|---|---|
| bukan honeypot | `tokens.security_json.isHoneypot`, fallback `gmgn_json.isHoneypot` | **tanpa cap waktu** (lihat §8) |
| pajak beli/jual ≤ 5 % | `security_json.buyTaxPct/sellTaxPct`, fallback `gmgn_json.buyTax/sellTax` | idem |
| `skor_rug` ≤ 40 **bila ada** | `skor_rug` baris terakhir dengan `pada ≤ waktu sinyal` | **bercap waktu, aman** |
| likuiditas ≥ $50k (varian ≥ $100k) | `token_snapshots` terakhir `ts ≤ waktu`, tidak lebih tua dari 60 mnt | aman |
| umur ≥ 1 jam (varian ≥ 24 jam) | `tokens.pair_created_at` | aman |
| holder ≥ 300 | snapshot yang sama | aman |
| vol24h ≥ 2 × likuiditas | snapshot yang sama | aman |

Tier dari mcap pada snapshot itu: **LOW < $300k · MID $300k–$3 jt · HIGH > $3 jt**.

### Berapa % alert yang lolos

| lapis | alert | % dari 7.792 alert beli |
|---|---|---|
| alert beli 14 hari (solana/robinhood/bsc/base) | 7.792 | 100 % |
| punya snapshot ≤ alert & segar ≤ 60 mnt | 4.420 | **56,7 %** |
| **LOLOS saringan bersih** (liq ≥ 50k, umur ≥ 1 j) | **1.916** | **24,6 %** (43,3 % dari yang bersnapshot) |
| LOLOS saringan KETAT (liq ≥ 100k, umur ≥ 24 j) | 1.185 | 15,2 % |
| **LOLOS bersih + HIGIENE penuh** | **536** | **6,9 %** |

Sebab tolak (satu alert bisa gagal beberapa syarat): umur < 1 j **1.302** · likuiditas < 50k **868** ·
vol24h < 2× liq **798** · holder < 300 **662** · honeypot **189** · skor_rug > 40 **70** · **pajak > 5 % — 3**.
Cakupan `skor_rug` pada waktu alert hanya **336/7.841 (4,3 %)**, jadi syarat itu hampir tidak pernah aktif.

Distribusi tier berubah drastis karena saringan: **KOTOR** LOW 904 / MID 1.598 / HIGH 1.870 →
**BERSIH** LOW **33** / MID 670 / HIGH 1.171. Saringan likuiditas + umur praktis **menghapus tier LOW** (−96 %).
Ini penting: tier LOW adalah satu-satunya tempat yang edge kotornya positif di semesta kotor (+7,19 %/posisi).

---

## 2. HIGIENE TOKEN (tambahan wajib direktur) — cakupan field dulu

Cakupan diukur atas **4.420 alert yang punya snapshot** (yang lain tidak bisa diuji sama sekali):

| field | sumber | cakupan | dipakai untuk |
|---|---|---|---|
| `bundlerRate` | gmgn_json | **100,0 %** | bundler ≤ 15 % (varian ≤ 10 %) |
| top-10 holder | `security_json.top10HolderPct` ∥ `gmgn.top10HolderRate` | **100,0 %** | ≤ 30 % (varian ≤ 40 %) |
| `sniperCount` | gmgn_json | 86,0 % | ≤ 60 |
| `sniperRate` | gmgn_json | 79,4 % | ≤ 20 % supply |
| `devTeamHoldRate` | gmgn_json | **100,0 %** | dev/insider ≤ 10 % |
| `devTokenCreatedCount` | gmgn_json | 85,8 % | dev bukan deployer serial (< 20 token) |
| `freshWalletRate` / `ratTraderRate` | gmgn_json | 79,4 % | ≤ 30 % / ≤ 10 % |
| `renouncedMint`/`mintAuthority` (Solana) | gmgn/security | **28,4 % / 28,3 %** | mint & freeze dicabut |
| `lpLockedPct` | security_json | 99,8 % | LP terkunci/dibakar (varian) |
| `isWashTrading` | gmgn_json | 86,0 % | wash + turnover ≤ 40× liq |
| simbol kembar | `tokens` (chain, symbol, pair_created_at) + `token_snapshots` | 99,97 % | copycat |

**Field kosong TIDAK dianggap lolos** — alert tanpa field itu ditolak (terlihat di daftar sebab tolak:
"wallet-tag tak diketahui" 1.104, "otoritas tak diketahui" 652). Itu sebabnya HIGIENIS hanya menyisakan 6,9 %.

Catatan: `creatorCreatedCount` GMGN **sengaja tidak dipakai** — p75 = 445 dan p90 = 18.943, jelas bukan "jumlah token
buatan dev". Yang dipakai `devTokenCreatedCount`, sama dengan `src2/keputusan/skorRug.ts`.
Otoritas mint/freeze hanya diterapkan pada **Solana**: di chain EVM `renouncedMint = 0` untuk hampir semua token
(tidak berlaku), jadi menerapkannya di sana akan membuang semesta tanpa alasan. Di Solana **tidak satu pun** dari
2.500 alert punya `mintAuthority`/`freezeAuthority` aktif — vektor rug keras itu memang sudah tersaring di hulu.

### Berapa yang gugur per saringan (atas 1.916 alert BERSIH)

| saringan | gugur | sisa | % dari semua alert |
|---|---|---|---|
| bundler > 15 % | 740 | 1.176 | 15,1 % |
| dev deployer serial (≥ 20 token) / dev hold > 10 % | 519 | 1.397 | 17,9 % |
| turnover > 40× liq / wash | 263 | 1.653 | 21,2 % |
| top-10 > 30 % | 137 | 1.779 | 22,8 % |
| sniper > 20 % supply / count > 60 | 47 | 1.869 | 24,0 % |
| simbol kembar token lebih besar | 34 | 1.882 | 24,2 % |
| **semua sekaligus (HIGIENIS)** | **1.380** | **536** | **6,9 %** |
| **LP terkunci/dibakar** | **1.913** | **3** | **0,04 %** |

**LP-lock tidak bisa dipakai sebagai saringan di semesta ini**: 78,5 % token punya `lpLockedPct < 1 %` (pump.fun /
bonding curve tidak melaporkan lock), jadi syarat itu menyisakan **3 alert** dari 7.792 — bukan saringan, melainkan
penghapus semesta. Dilaporkan, tidak dipakai di varian baku.

---

## 3. Hasil per tier — KOTOR vs BERSIH vs HIGIENIS (J1: ikut semua alert beli KOL)

`net/pos` dan `kotor/pos` = net dan net-tanpa-fee per posisi dalam % modal $40 — satu-satunya kolom yang bisa
dibandingkan lintas baris dengan `n` berbeda. Lantai ongkos ≈ 7,0–8,5 %/posisi (keluarga H).

| tier | semesta | n (token) | menang | total $ | tanpa terbaik | **net/pos** | **kotor/pos** | paruh 1/2 |
|---|---|---|---|---|---|---|---|---|
| SEMUA | KOTOR | 3.878 (840) | 18 % | −12.667,8 | −13.923,3 | **−8,17 %** | **−0,24 %** | −4.038,9 / −10.156,6 |
| SEMUA | BERSIH | 1.690 (227) | 14 % | −7.129,5 | −7.227,9 | **−10,55 %** | **−3,01 %** | −3.121,1 / −4.167,1 |
| SEMUA | KETAT | 1.081 (104) | 11 % | −4.458,3 | −4.484,3 | −10,31 % | −2,54 % | −2.129,3 / −2.375,8 |
| SEMUA | **HIGIENIS** | 460 (85) | 18 % | −2.408,1 | −2.448,6 | **−13,09 %** | **−5,22 %** | −1.051,7 / −1.414,7 |
| **LOW** | KOTOR | 809 (523) | 33 % | −467,3 | −1.705,9 | **−1,44 %** | **+7,19 %** | +282,8 / −2.244,1 |
| **LOW** | BERSIH | 32 (20) | 28 % | −122,7 | −144,6 | −9,59 % | −1,99 % | −142,1 / −14,4 |
| **LOW** | HIGIENIS | 15 (9) | 20 % | −21,9 | −51,3 | −3,66 % | +4,59 % | −68,4 / −4,4 |
| MID | KOTOR | 1.386 (363) | 22 % | −5.893,9 | −6.054,0 | −10,63 % | −3,04 % | −2.905,3 / −3.277,1 |
| MID | BERSIH | 561 (167) | 19 % | −2.692,0 | −2.773,6 | −12,00 % | −4,42 % | −1.243,8 / −1.564,5 |
| MID | HIGIENIS | 263 (65) | 16 % | −1.521,6 | −1.580,0 | −14,46 % | −6,96 % | −668,6 / −942,5 |
| HIGH | KOTOR | 1.639 (127) | 13 % | −4.584,2 | −4.733,8 | −6,99 % | **+1,62 %** | −1.918,5 / −2.905,0 |
| HIGH | BERSIH | 1.055 (77) | 13 % | −3.870,6 | −3.924,3 | −9,17 % | −1,59 % | −1.757,3 / −2.203,5 |
| HIGH | HIGIENIS | 182 (25) | 18 % | −805,4 | −826,0 | −11,06 % | −3,01 % | −433,2 / −406,3 |

**Tidak ada satu baris pun yang positif. Membersihkan tidak membalik tanda di tier mana pun** — ia justru menurunkan
edge KOTOR dari −0,24 % ke −3,01 % ke −5,22 %.

### Ablasi: saringan mana yang membalik tanda? (tier SEMUA, semesta BERSIH + satu saringan saja)

| semesta | n | net/pos | kotor/pos | selisih kotor vs acuan |
|---|---|---|---|---|
| BERSIH (acuan) | 1.690 | −10,55 % | −3,01 % | — |
| + hanya **bundler ≤ 15 %** | 1.007 | −12,48 % | −5,12 % | **−2,11 pp (memburuk)** |
| + hanya **sniper** | 1.652 | −10,52 % | −2,98 % | +0,03 pp |
| + hanya **top-10 ≤ 30 %** | 1.556 | −10,53 % | −2,94 % | +0,07 pp |
| + hanya dev | 1.229 | −10,51 % | −2,92 % | +0,09 pp |
| + hanya copycat | 1.658 | −10,16 % | −2,61 % | **+0,40 pp (terbaik)** |
| + hanya wash/turnover | 1.493 | −11,28 % | −3,66 % | −0,65 pp |
| HIGIENIS (semua) | 460 | −13,09 % | −5,22 % | −2,21 pp |
| HIG-b10 (bundler ≤ 10 %) | 441 | −12,22 % | −4,36 % | −1,35 pp |
| HIG-t40 (top-10 ≤ 40 %) | 475 | −12,69 % | −4,76 % | −1,75 pp |

**Jawaban: tidak ada.** Saringan copycat sedikit membantu (+0,40 pp); **bundler dan wash justru merusak**
(−2,11 pp dan −0,65 pp); sniper, top-10, dan dev praktis netral (±0,1 pp). Tidak satu pun mendekati lantai ongkos
7–8,5 %. Melonggarkan (top-10 ≤ 40 %) maupun memperketat (bundler ≤ 10 %) sama-sama tidak menolong.

---

## 4. Keluarga lain di semesta bersih

| keluarga | semesta | tier | n (token) | menang | total $ | tanpa terbaik | net/pos | kotor/pos | vonis |
|---|---|---|---|---|---|---|---|---|---|
| **J3** kapitulasi ≤ 0,60 × tinggi 6 j + bertahan | BERSIH | SEMUA | 347 (149) | 33 % | −1.094,3 | −1.177,5 | −7,88 % | **+0,88 %** | GAGAL |
| J3 | BERSIH | LOW | 42 (25) | 26 % | **+96,4** | −15,5 | +5,74 % | **+15,13 %** | GAGAL — tanpa terbaik ≤ 0, kedua paruh ≤ 0 |
| J3 | BERSIH | MID | 255 (124) | 28 % | −1.040,4 | −1.114,0 | −10,20 % | −2,59 % | GAGAL |
| J3 | BERSIH | HIGH | 48 (26) | 35 % | −26,5 | −56,6 | −1,38 % | +6,74 % | GAGAL |
| J3 | HIGIENIS | SEMUA | 131 (62) | 34 % | −434,5 | −475,4 | −8,29 % | −0,11 % | GAGAL — higiene menghapus edge kotor |
| J3 | HIGIENIS | HIGH | 19 (9) | 42 % | +9,5 | −14,9 | +1,24 % | +10,83 % | GAGAL — n 19 |
| **J4** koreksi 20 % + atensi bertahan | BERSIH | SEMUA | 294 (54) | 23 % | −724,9 | −772,0 | −6,16 % | +1,81 % | GAGAL |
| J4 koreksi 30 % + atensi | BERSIH | SEMUA | 157 (46) | 31 % | −72,5 | −144,1 | −1,15 % | **+7,11 %** | GAGAL — kotor persis di lantai ongkos |
| J4 koreksi 30 % + atensi | BERSIH | MID | 83 (29) | 35 % | **+59,8** | −11,8 | +1,80 % | **+10,21 %** | GAGAL — tanpa terbaik ≤ 0, kedua paruh ≤ 0 |
| **J5** tape wb (Solana) | KOTOR | SEMUA | 1.848 (172) | 18 % | −5.263,0 | −5.464,5 | −7,12 % | +1,06 % | GAGAL |
| J5 tape wb | BERSIH | SEMUA | 913 (63) | 19 % | −2.555,9 | −2.692,9 | −7,00 % | +1,22 % | GAGAL |
| J5 tape wb | HIGIENIS | SEMUA | 60 (5) | 20 % | −207,6 | −230,0 | −8,65 % | −0,48 % | GAGAL — 5 token unik |
| J5 tape rh (Robinhood) | KOTOR | SEMUA | 563 (216) | 23 % | −1.057,8 | −1.320,6 | −4,70 % | **+3,71 %** | GAGAL |
| J5 tape rh | BERSIH | SEMUA | 232 (71) | 22 % | −813,9 | −847,1 | −8,77 % | −0,47 % | GAGAL — **bersih memburukkan** |
| J5 tape rh | HIGIENIS | SEMUA | 111 (32) | 29 % | −290,9 | −323,6 | −6,55 % | +1,27 % | GAGAL |

Pola yang berulang di keempat keluarga: **edge kotor tertinggi selalu ada di tier LOW/HIGH semesta KOTOR atau
BERSIH-longgar, dan selalu hilang begitu saringan dipertajam.** `J4 koreksi 30 % MID` (+10,21 % kotor) dan
`J3 kapitulasi LOW` (+15,13 % kotor) adalah dua titik yang kotornya **di atas** lantai ongkos — keduanya tetap gagal
uji pecah-waktu (kedua paruh ≤ 0) dengan n 42–83.

---

## 5. Kontrol negatif: beli ACAK dalam semesta bersih yang sama

5 ulangan per tier; waktu acak pada token yang sama, harus lolos saringan yang sama dan berada di tier yang sama.

| pembanding | aturan (total $) | acak rata | acak min…maks | ulangan acak yang untung |
|---|---|---|---|---|
| J1 BERSIH SEMUA | −7.129,5 | −1.228,2 | −1.493,6 … −938,4 | 0/5 |
| **J1 BERSIH LOW** | **−122,7** | **+100,3** | −55,4 … +208,1 | **4/5** |
| J1 BERSIH MID | −2.692,0 | −636,1 | −976,2 … +103,4 | 1/5 |
| J1 BERSIH HIGH | −3.870,6 | −1.769,0 | −1.975,3 … −1.644,5 | 0/5 |
| J1h HIGIENIS SEMUA | −2.408,1 | −1.838,7 | −1.978,7 … −1.609,6 | 0/5 |
| J1h HIGIENIS MID | −1.521,6 | −989,7 | −1.182,8 … −860,8 | 0/5 |
| J1h HIGIENIS HIGH | −805,4 | −719,0 | −797,5 … −647,0 | 0/5 |
| J3 kapitulasi | −1.094,3 | −1.172,2 | −1.437,6 … −589,3 | 0/5 |

(`n` acak berbeda dari `n` aturan — bandingkan arah & tanda, bukan besar mutlak. Total acak lebih kecil karena
sebagian titik acak tidak lolos saringan/tier dan dibuang.)

**Satu-satunya kontrol yang menang adalah tier LOW**: beli acak **+$100,3** vs ikut alert KOL **−$122,7**. Di semua
tier lain aturan dan acak sama-sama rugi, dan aturan rugi lebih besar karena `n` lebih besar. **Tidak ada satu tier
pun di mana mengikuti alert KOL mengalahkan beli acak di semesta yang sama.**

---

## 6. Kandidat LOLOS — tidak ada yang bertahan

Dari 201 baris, 2 lolos kelima syarat pada jeda 45 dtk:

| kandidat | semesta | n (tok) | menang | total $ | tanpa terbaik | net/pos | kotor/pos | paruh 1/2 | jeda 120 dtk | vonis |
|---|---|---|---|---|---|---|---|---|---|---|
| `bsc @loganlim_x` SL35 TP150/50 tr30 ts60 | BERSIH | 30 (6) | 37 % | +188,6 | +144,8 | +15,71 % | +23,45 % | +98,4 / +3,4 | **tanpa terbaik −1,2, paruh 2 −82,2, tetangga 2/4** | **GAGAL** |
| `solana @rugdalio` SL50 TP150/50 tr45 ts240 | **KOTOR** | 42 (8) | 52 % | +662,5 | +543,5 | +39,44 % | +51,45 % | +43,3 / +462,1 | bertahan | sudah diketahui sebelum riset ini; **hanya 8 token unik** |

Catatan penting soal rugdalio: di semesta **BERSIH** sampelnya menyusut dari n 42 → **n 20** (6 token) dan gagal
(paruh 1 −33,7, satu hari 77 %). Jadi saringan bersih **merusak** satu-satunya aturan yang sudah terbukti.

Baris lain yang tanpa-terbaik > 0 tapi gagal syarat (semua di semesta BERSIH, jeda 45 dtk): `solana @nachsol` +137,6
(satu hari 99 %, 4 token), `bsc @frankdegods` +99,9 (paruh 2 −151,7), `solana @frankdegods` +95,0 (paruh 1 −14,0),
`solana @notarandomuser` +44,2 (tetangga 2/4), `solana @frankdegods HIGH` +3,7. Di semesta HIGIENIS, baris terbaik
adalah `robinhood @fartmansacks` +34,5 dengan **n 8** — di bawah ambang.

**Kandidat LOLOS untuk dipakai: NIHIL.**

---

## 7. Pelajaran

1. **Premis "tercemar rug & tax" tidak terbukti di data kita.** Pajak maksimum 10 %, 4 alert > 5 %, nol yang ≥ 50 %.
   Honeypot 5,3 %. Semesta kita memang sudah tersaring di hulu: token hanya masuk `token_snapshots` kalau bot
   menganggapnya layak dipantau, dan gerbang bot sudah menolak honeypot/pajak besar sejak penemuan.
2. **Menyaring lebih ketat = membuang bagian semesta yang paling murah.** Tier LOW (edge kotor +7,19 %/posisi di
   semesta kotor) tinggal 33 dari 904 alert setelah saringan likuiditas $50k + umur 1 jam. Yang tersisa adalah token
   MID/HIGH yang edge kotornya −3 % … +1,6 % — di bawah lantai ongkos berapa pun saringannya.
3. **Higiene token (bundler/sniper/top-10/dev/wash/copycat) tidak membawa informasi arah harga di horizon 6 jam.**
   Enam ablasi, selisih terbesar +0,40 pp (copycat) dan −2,11 pp (bundler). Ini masuk akal: ciri-ciri itu memprediksi
   **rug**, dan rug sudah hampir tidak ada di semesta ini — jadi tidak ada yang tersisa untuk diprediksi.
4. **Yang benar dari tesis direktur: "trader yang untung memilih token yang sudah tersaring pasar."** Bukti tak
   langsung ada — edge kotor tertinggi memang muncul pada saringan *struktur harga* (kapitulasi LOW +15,1 %,
   koreksi 30 % MID +10,2 %), bukan pada saringan *keamanan token*. Tetapi keduanya gagal uji pecah-waktu dengan
   n 42–83. Yang membedakan trader untung bukan daftar token bersih, melainkan **kapan** mereka masuk.
5. **Kami belum bisa menguji klaim intinya.** "Halaman utama/trending DexScreener" adalah daftar yang berubah tiap
   menit dan **tidak ada rekaman historisnya** di data kita — kita hanya punya token yang sudah ber-alert KOL.
   Karena itu Tugas B memasang pengumpul `dex_trending` (§10): beberapa hari lagi semesta itu bisa diuji langsung,
   bukan didekati lewat alert KOL.
6. **Fee tetap penjelasan utama.** Di semesta terbaik sekalipun (KOTOR HIGH) edge kotornya +1,62 %/posisi melawan
   lantai ongkos 7,0–8,5 %. Menyaring semesta tidak mengubah lantai itu.

---

## 8. Keterbatasan (wajib dibaca sebelum memakai angka di atas)

1. **`security_json`/`gmgn_json` tidak bercap waktu.** Nilainya adalah pembacaan terakhir bot, bukan nilai pada waktu
   sinyal. Untuk ciri yang ditetapkan saat peluncuran (bundler, sniper, dev, otoritas) ini praktis tetap; untuk
   **top-10 holder, fresh/rat wallet, dan honeypot** ia bisa bergeser — honeypot bisa dinyalakan belakangan, sehingga
   saringan "bukan honeypot" berpotensi **look-ahead menguntungkan**. Karena saringan itu justru membuat hasil lebih
   buruk, arah biasnya tidak menyelamatkan kesimpulan — tetapi angkanya tetap harus dibaca dengan catatan ini.
2. **43 % alert tidak bisa diuji sama sekali** (tanpa snapshot ≤ alert yang segar). Token yang mati cepat atau tidak
   pernah lolos gerbang bot otomatis tidak ikut, jadi semua angka di sini condong **optimistis**.
3. **`n` = jumlah posisi, bukan token unik.** J1 BERSIH SEMUA n 1.690 hanya 227 token; J5 tape wb HIGIENIS n 60 hanya
   **5 token**. `Evaluasi` lib belum punya `nToken` — dihitung sendiri dan dicantumkan di setiap tabel.
4. **Tier LOW di semesta bersih hampir kosong** (32 posisi, 20 token). Semua pernyataan tentang LOW bersih bersandar
   pada sampel yang terlalu kecil; yang kuat justru pernyataan tentang LOW **kotor** (809 posisi, 523 token).
5. **Cakupan `skor_rug` 4,3 %** — syarat "skor_rug ≤ 40" nyaris tidak pernah aktif di backtest, meskipun di live ia
   berjalan penuh (job `skor-rug` tiap 5 menit).
6. **Jendela 14 hari, jendela efektif lebih pendek**: `wb_tape` padat hanya sejak 14 Sep (2,7 hari), jadi J5 wb
   pecah-waktunya lemah. Tidak ada data sesudah KINI, jadi time stop 240 mnt adalah yang terpanjang yang benar-benar
   teruji untuk sinyal akhir.
7. **Kontrol acak memakai `n` yang berbeda** dari aturannya (titik acak yang tidak lolos saringan dibuang), jadi
   bandingkan tanda dan arah, bukan besar mutlak.

## 9. Catatan `lib-bt.ts` (tidak diubah)

- `ujiKeluarga` menghitung `tengah = kini − hari/2`. Untuk keluarga J itu salah (sinyal tidak merata), jadi `tengah`
  dipaksa ke **median waktu sinyal** lewat parameter `hari` — trik yang bekerja tapi menyesatkan pembaca kode.
  Menguatkan usul agen sebelumnya: `tengah` harus eksplisit.
- Menguatkan usul keluarga H: **`kotorPct`/`biayaPct` per posisi wajib masuk `Evaluasi`**. Di seluruh riset J,
  kolom itulah satu-satunya yang menjawab "idenya salah arah atau kalah ongkos" — dan jawabannya selalu yang kedua.
- `hariTerbesarPct` dipaksa 0 saat total ≤ 0 → semua baris rugi tampak "0 %" di tabel; menyesatkan saat membaca cepat.
- `tetanggaDari` dinilai dengan `total`, bukan `tanpaTerbaik`.

---

## 10. Tugas B — pengumpul `dex_trending` (pipa data ke depan)

Karena §7.5, klaim intinya belum bisa diuji: tidak ada rekaman historis halaman depan DexScreener. Yang dipasang:

- **Migrasi `057_dex_trending.sql`** — tabel `dex_trending(ts, chain, ca, symbol, nama, pair_address, mcap_usd,
  liq_usd, vol24_usd, vol1h_usd, umur_menit, pair_created_at, sumber, peringkat, token_id, honeypot, pajak_maks_pct,
  skor_rug, rug_keras, bersih, alasan_kotor)`, indeks + kunci unik `(ts, chain, ca, sumber)`.
- **`src2/belajar/dexTrending.ts`** — tiap 15 menit merekam `/token-boosts/top/v1`, `/token-boosts/latest/v1`,
  `/token-profiles/latest/v1` (DexScreener) + `trending_pools` GeckoTerminal untuk solana/robinhood/bsc/base/arc,
  dihidrasi lewat `/tokens/v1/{chain}/{≤30 alamat}`, lalu ditandai `bersih` dengan **ambang yang persis sama dengan
  `bt-j.ts`** (`AMBANG_BERSIH` diekspor supaya keduanya tidak bisa menyimpang diam-diam).
- **Hemat kuota**: ± 17 req/tick (batas DexScreener 60/mnt daftar, 300/mnt pair). GMGN **tidak** dipanggil per token —
  bendera keamanan dibaca dari `tokens.security_json`/`gmgn_json` yang sudah ada; hanya **maks 20 `fetchSecurityOpen`
  per tick** untuk token BARU, dengan memo `kv dex_trending_sec_coba` supaya token yang gagal (mis. seluruh Arc, yang
  GMGN-nya 401) tidak diminta ulang sebelum 24 jam. Tanpa memo itu 20 panggilan sia-sia akan berulang tiap 15 menit.
  Bendera yang sudah pernah direkam diwarisi baris berikutnya (24 jam) supaya label matang tanpa panggilan tambahan.
- **Config `dexTrending`** `{aktif, intervalMenit 15, chains, maksSecurityPerTick 20, cobaLagiJam 24, simpanHari 120}`
  dengan `.default` luar lengkap; job `dex-trending` terdaftar di `src2/index.ts` dengan pola `jobAman`.
- **Uji `src2/alat/uji-dex-trending.ts`** — 19 pemeriksaan parser respons contoh + ambang + skema tabel; semua lolos.
- Murni pengumpul: **tidak membuka posisi, tidak mengirim kartu, tidak menyentuh live.**

Uji jalan nyata (3 tick di laptop): 137 baris/tick, 125 token unik, 9 bersih per tick — `bersih` masih rendah karena
"tanpa data keamanan" mendominasi pada tick-tick pertama; memo mengisi 20 token/tick, jadi label akan matang dalam
beberapa jam. Target: **≥ 7 hari** rekaman sebelum backtest "trending bersih" pertama.
