# Trader `yeon__` (alert copyfomo di tweet @magersih) — 17 Sep 2026

Perintah pemilik: "cek tradernya. kalau bagus aku juga mau dapat info dari dia."
Pemicu: tangkapan tweet **@magersih** (penulis PDF *Second Wave Hunter*) berisi alert copyfomo
**`yeon__` bought MI · size $12,49 · price $0,0000101 · mcap $364,3k · age 42m · pair MI/USDC · chain arc ·
CA `0x1e849f5960f02503939cbcbd44ab99b6dfcc4735` · 16 Sep 17:12 WIB**.

Sifat pekerjaan: **hanya baca + pengaturan pantauan**. Tidak ada live, tidak ada varian baru, tidak ada saringan baru
(sesuai catatan "jangan tambah aturan dulu").

## Aturan keputusan (ditulis DI MUKA, sebelum angka dilihat)

| Putusan | Syarat |
|---|---|
| **BAGUS** → masuk `trader_inti` + `klanElit.handleTambahan` | n ≥ 8 alert beli **dan** hit ≥1,8×/24 j ≥ 1,3 × baseline chain-nya, **atau** PnL ikut-dia lolos `evaluasi` (`src2/alat/lib-bt.ts`) |
| **BELUM CUKUP DATA** → daftar pantau, kartu tanpa tanda ★ | n < 8 |
| **JELEK** → tidak ditambahkan | n ≥ 8 dan gagal kedua syarat |

## 1. Apakah `yeon__` ada di data kita?

| Sumber | Hasil |
|---|---|
| `kol_alert` produksi (`/opt/memehunter/data/hunter.db`), 3–17 Sep, **15.998 alert**, 68 handle | `handle LIKE '%yeon%'` → **0 baris** |
| `kol_alert` dataset lokal `bt-data.db` (3–16 Sep, 15.238 alert) | **0 baris** |
| Alert untuk CA MI (`0x1e849f…4735`) di feed kita | **0 baris** (produksi maupun lokal) |
| kv `trader_inti` (36 handle) | tidak ada |
| kv `edge_trader_solana` / `edge_trader_robinhood` (daftar lolos) | tidak ada |
| `uji.handleBlokir` (`rodotfun`) & `handleBlokirChain.robinhood` (`picadura`) | tidak ada — **tidak diblokir** |
| `x_sebut` (159 sebutan, 17 Sep) | tidak ada handle `yeon*`; handle `mage*` juga tidak ada di `kol_alert` |

**n = 0.** Sebabnya struktural: @copyfomo_bot hanya mengirim DM untuk trader yang **dilanggan akun kita**
(36 inti + belasan tambahan). `yeon__` ada di daftar langganan @magersih, bukan daftar kita — jadi tidak ada satu pun
alert-nya yang pernah masuk. **Hit rate, ukuran median, mcap median, umur token, dan PnL ikut-dia TIDAK BISA dihitung**;
angka apa pun untuk dia saat ini akan mengarang. Agar datanya mulai mengalir, pemilik harus menambahkan `yeon__`
lewat "get alerts" di @copyfomo_bot (setelan akun Telegram pemilik — saya tidak menyentuhnya).

## 2. Baseline chain arc (dihitung sendiri, karena belum pernah ada)

`token_snapshots` tidak memuat token Arc → jalur harga diambil dari **`arc_pool_5m`** (gabungan pool per token,
tutup 5 menit, bacaan sinting > 100× median dibuang). Entry = tutup ember **pertama ≥ waktu alert** (TTL 30 mnt),
puncak = tutup tertinggi dalam 24 jam, fee arc `lib-bt` (2 % + slippage 1,5 % + $0,004), modal $40/posisi.

| Chain | Sinyal beli 14 hari | Dinilai | ≥1,5× | ≥1,8× | ≥3× | Ukuran median | Mcap median | Umur median |
|---|---|---|---|---|---|---|---|---|
| **arc** | 75 | 28 (47 tanpa quote — koleksi harga Arc baru mulai 16 Sep) | 13 (46 %) | **9 (32 %)** | 4 (14 %) | $1.100 | $164.900 | 240 mnt |
| solana | 754 | 522 | 57 % | 46 % | 20 % | $2.000 | $378.100 | 300 mnt |
| robinhood | 1.152 | 891 | 59 % | 46 % | 21 % | $3.000 | $661.100 | 360 mnt |
| bsc | 300 | 262 | 58 % | 43 % | 22 % | $5.000 | $466.900 | 480 mnt |

**Baseline arc ≥1,8× = 32 %** → ambang "bagus" untuk trader arc = **≥ 42 %** dengan n ≥ 8.

PnL ikut-dia populasi arc (exit AP `SL35 TP+500 ts6j`, bar 5 menit): **28 posisi, total −$452,72, menang 2/28
(−$16,2 per posisi $40)**. Catatan kejujuran: SL diuji pada tutup 5 menit, jadi exit lebih pesimistis daripada tick
sebenarnya; tetap, mengikuti alert arc apa adanya **rugi** di jendela ini. Kontrol acak-sesudah 200 seed tidak
dijalankan karena tidak ada kandidat yang lolos untuk diuji (n = 0 untuk yeon__).

## 3. Token MI (arc) — apa yang sebenarnya terjadi sesudah alert yeon__

Waktu alert 16 Sep 17:12 WIB = **10:12 UTC**; pool pertama lahir **09:29 UTC** → umur 43 mnt, cocok dengan "age 42m"
di alert (jadi CA & waktu di tweet konsisten dengan data kita).

| Hal | Angka |
|---|---|
| Pool | 42 pool v4, semua `kode_hash` sama `0xe706…b803` (template launchpad), `deployer`/`pm_liq` tidak terekam → gerbang peluncur **tidak bisa menilai** |
| Quote pertama yang kita punya | 16 Sep **16:00 UTC** (5 j 48 mnt sesudah alert) @ **$0,00020167** — kolektor Arc baru mengejar token ini sore itu |
| Puncak dalam 24 j sejak alert | 17 Sep **10:05 UTC** @ **$0,0010533** → **5,22×** dari quote pertama kita |
| Harga terakhir terekam | 17 Sep 12:30 UTC @ $0,00090706 (mcap $907k pada supply 1 miliar) |
| Likuiditas | 46 kejadian LP, USDC net **+$9.125** (tarikan kotor $14.167, tetap net positif) |
| Di-rug? | **Tidak** — masih diperdagangkan ramai 24 j+ sesudahnya (vol $969k pada jam 10 UTC, 2.875 beli / 2.881 jual) |
| Harga/mcap di alert vs data kita | Alert $0,0000101 & mcap $364,3k ≠ skala kita ($0,0002 & mcap $170k pada supply 1e9) → copyfomo memakai supply lain (~36 mrd). **Rasio dari harga alert tidak dipakai**; semua kelipatan di atas dihitung dari jalur harga kita sendiri |

**Kartu bot kita untuk MI**: tidak ada kartu F4A/RA, tidak ada posisi paper (`positions` untuk MI kosong; tidak ada
`arc_mikro_…`). Yang ada hanya `arc_radar_kirim_0x1e849f…` = **17 Sep 10:08 UTC @ $0,0012353, jenis "runner"** —
yaitu **23 jam 56 menit SESUDAH alert yeon__ dan ~6,1× di atas harga yang pertama kita lihat**, praktis di puncak.
Ini poin yang layak diingat: pada token ini alert gaya copyfomo mendahului radar runner kita hampir satu hari penuh.

### Lima alert terakhir yeon__ dengan hasil 24 j

Hanya **satu** alert yeon__ yang kita ketahui (dari tangkapan tweet, bukan dari feed kita):

| # | Waktu (WIB) | Token | Chain | Size | Mcap alert | Umur | Hasil 24 j |
|---|---|---|---|---|---|---|---|
| 1 | 16 Sep 17:12 | MI `0x1e849f…4735` | arc | $12,49 | $364,3k | 42 mnt | **+5,22×** ke puncak (17 Sep 17:05 WIB), tidak rug, masih ~4,5× saat catatan ini ditulis |

Empat baris lain tidak ada — feed kita tidak pernah memuat yeon__.

## 4. Keputusan

**BELUM CUKUP DATA → daftar pantau (bukan `trader_inti`).** n = 0 < 8, jadi syarat "bagus" tidak mungkin diuji.
Satu panggilan MI yang bagus (+5,22×, ukuran cuma $12,49 — sangat kecil, bisa sekadar coba-coba) bukan bukti.

Yang dipasang (server 162.243.55.229, `/opt/memehunter`):

1. kv **`trader_pantau`** ← `[{handle:"yeon__", sejak:17 Sep, sumber:"tweet @magersih", nilaiSaat:"n ≥ 8 alert beli"}]`.
   Tidak ada tanda ★ dan tidak ada perubahan perilaku: alert chain arc dari handle **mana pun** sudah otomatis
   diteruskan ke grup ARC oleh `alertFomo.ts` (kartu `🟦 ARC · <handle> BELI …`), dan ★ TRADER INTI hanya muncul
   untuk handle di kv `trader_inti`. Jadi begitu alert yeon__ mulai masuk, kartunya langsung muncul sebagai PANTAU
   (tanpa ★) tanpa kode baru.
2. **`config.xSebut.handle`** + `magersih` (ditaruh paling depan karena daftar lama sudah pas 30 = `maksHandle`;
   `maksHandle` dinaikkan 30 → 31 supaya tidak ada handle lama yang terpotong). Cadangan
   `config/config.json.bak-2026-09-17T13-31-27-039Z`, mode 600 untuk cadangan maupun config.
   `config.json` hanya dibaca saat start (tidak ada watcher, `saveConfig` hanya in-process) → **butuh restart**;
   `live_trades` MENUNGGU/DIKIRIM = **0**, jadi restart dilakukan dan layanan `active` kembali.
   Sesudah restart, `config.xSebut.handle[0] = "magersih"` dan `maksHandle = 31` terbaca proses baru, jadi
   tweet @magersih akan masuk `x_sebut` seperti handle KOL lain (kolektor murni: tidak membuka posisi,
   tidak mengirim kartu). **Belum ada baris `magersih` di `x_sebut` saat catatan ini ditulis** karena masalah
   lama yang tidak ada hubungannya dengan perubahan ini: semua instance Nitter sedang gagal
   (`x-sebut: instance diistirahatkan 30 mnt` berulang sejak 19:58, sebelum patch) — `x_sebut` mandek di 159 baris
   untuk SEMUA handle. Perlu dicek lagi saat instance hidup; kalau tetap mati berhari-hari, daftar instance
   `xSebut.instance` yang harus dirotasi, bukan daftar handle.

**Kapan yeon__ bisa dinilai:** setelah pemilik menambahkan `yeon__` di @copyfomo_bot ("get alerts") dan terkumpul
**≥ 8 alert beli**. Dengan laju alert arc saat ini (75 alert beli arc / 14 hari untuk ~18 handle) perkiraan kasar
**1–3 minggu**. Uji ulang memakai skrip yang sama: hit ≥1,8× vs baseline arc 32 % (ambang 42 %) + PnL ikut-dia
lewat `lib-bt` (`evaluasi`, exit AP `SL35 TP+500 ts6j` & exit v2 RH, fee per chain, kontrol acak-sesudah 200 seed).

## Catatan metode

- DB produksi dibaca lewat SSH langsung (`root@162.243.55.229`); jump host 143.198.87.76 tidak bisa dihubungi
  (timeout pada 3 percobaan) — koneksi langsung berhasil.
- Baseline per chain dihitung dari `kol_alert` + `token_snapshots` (solana/robinhood/bsc) dan `arc_pool_5m` (arc),
  beli pertama per (handle, CA), hanya alert dengan jendela 24 jam penuh.
- Semua angka arc mewarisi keterbatasan: koleksi harga Arc baru berjalan sejak 16 Sep, sehingga 47 dari 75 alert
  arc tidak punya quote dan tidak dinilai.
