# Rancangan — "Dumb Money / Exit Liquidity Score" per wallet (Riset Q, 17 Sep 2026)

Sumber: ide user 17 Sep 2026 — *"identifikasi wallet yang sering menjadi exit liquidity — bukan dev wallet, tetapi
trader yang berulang kali membeli di tengah kenaikan atau dekat pucuk, average up berkali-kali, masuk setelah harga
jauh dari support, sering menjadi pembeli saat smart wallet mulai distribusi"* — ditambah perintah susulan user:
**support TIDAK boleh dihitung dari "turun sekian % dari pucuk/ATH"; support harus dari struktur chart + transaksi.**

Urutan dokumen mengikuti perintah user: support detection → wallet database → feature extraction → wallet scoring →
entry/exit signal → scaling 1-1-2-4 → risk → backtest.

Hasil uji empiris dari rancangan ini: `docs/riset/hasil-q.md` (+ `hasil-q.json`). Kode: `src2/keputusan/support.ts`,
`src2/alat/bt-q.ts`, `src2/belajar/walletFitur.ts`, migrasi `062_wallet_fitur.sql`, uji `src2/alat/uji-support.ts`
dan `src2/alat/uji-wallet-fitur.ts`.

---

## 1. Support detection (`src2/keputusan/support.ts`) — modul MURNI

Masuk: `bar: {ts, harga, vol?}[]` (20 dtk–1 mnt) + `tape: {ts, wallet, side, usd}[]` + `pada` (waktu keputusan).
Keluar: `{zona: {lo, hi, tengah, skor 0–100, valid, komponen[], bukti[], jarakPct}[], struktur, komponenTersedia,
komponenTakTersedia}`. **Semua perhitungan hanya memakai bar dengan `ts ≤ pada`** — diuji langsung
(`uji-support.ts` #6: menambahkan bar masa depan tidak mengubah hasil satu digit pun).

| # | komponen | cara | bobot | butuh |
|---|---|---|---|---|
| 1 | `swingLow` | fraktal n-bar (n = 3); *higher low* dapat bobot penuh, swing low biasa 0,7× | 22 | harga |
| 2 | `resistJadiSup` | swing high yang ditembus > 3 % lalu **diuji ulang** dari atas | 18 | harga |
| 3 | `konsolidasi` | rentang ≤ 8 % selama ≥ 6 bar tepat sebelum impuls ≥ +25 %/5 bar | 14 | harga |
| 4 | `volumeNode` | histogram volume per bin harga (bin 2 %), node ≥ 1,5× median | 14 | volume **atau** tape |
| 5 | `vwapJangkar` | VWAP 60 bar + anchored VWAP (jangkar: bar pertama ≈ lahir pool, dan awal impuls terakhir) | 10 | harga |
| 6 | `klasterBeli` | bin harga dengan ≥ 3 pembeli unik dan USD beli ≥ 1,5× median | 16 | tape |
| 7 | `pantulanUlang` | ≥ 2 sentuhan level, tiap sentuhan diikuti pantulan ≥ 8 % dalam 30 bar | 20 | harga |
| 8 | `tekananBeli` | order flow 5 mnt di dalam zona: USD beli > 1,2× jual dan ≥ 2 pembeli unik | 10 (**pelengkap**) | tape |
| 9 | `bosChoch` | dua swing high & low terakhir → BOS naik (HH+HL) menjadikan HL terakhir support; BOS/CHOCH turun melemahkan semua zona 25 % | 12 | harga |
| 10 | `emaDinamis` | EMA 20 & 50 pada bar 1 mnt | 6 (**pelengkap**) | harga |

Penggabungan: semua bukti diurut per harga, level yang berjarak ≤ 2,5 % digabung jadi satu zona; skor zona =
jumlah bobot per komponen (maks 100). **Zona `valid` bila ≥ 2 komponen INDEPENDEN sepakat** — `tekananBeli` dan
`emaDinamis` hanya menambah skor, tidak pernah membuat zona valid sendirian.

### Yang terukur sekarang vs yang butuh kolektor baru

| komponen | Robinhood | Solana | Arc | catatan |
|---|---|---|---|---|
| 1, 2, 3, 5, 7, 9, 10 (harga) | ✅ | ✅ | ❌ | `token_snapshots` ±1 mnt, 20 dtk saat berposisi |
| 4 `volumeNode` | ⚠️ proksi | ⚠️ proksi | ❌ | `token_snapshots` **tidak punya volume per bar**; dipakai Δ`vol24h_usd` antar snapshot (proksi yang sama dengan riset P) |
| 6 `klasterBeli`, 8 `tekananBeli` | ✅ `rh_tape` | ✅ `wb_tape` | ❌ | tape nyata per wallet |

**Butuh kolektor baru** (belum dibangun, bukan pekerjaan riset ini): (a) volume beli/jual per ember 1 menit per token
(kolektor pasif dari tape sudah cukup untuk token ber-tape; untuk token lain butuh sumber pair candle), (b) tape per-swap
Arc — `arc_trader` hanya agregat per jendela pindaian, jadi tidak ada satu pun komponen di atas yang bisa dihitung di Arc.

---

## 2. Wallet database — apa yang disimpan (migrasi `062_wallet_fitur.sql`)

**`wallet_trade_fitur`** — satu baris per BELI di tape, ditulis saat jendela hasil 60 menit sudah tertutup.
Kunci unik `(sumber, sumber_id)` sehingga aman diulang. Kolom: identitas (`ts, chain, wallet, handle, token_id, usd,
harga`), posisi entry **struktural** (`zona_skor, zona_lo, zona_hi, zona_komponen, n_zona_valid, struktur`),
posisi statistik pembanding (`posisi_1h, posisi_6h, dari_puncak_6h`), konteks (`naik_5m/15m/60m, beli_ke_n, avg_up,
jarak_vwap_1h, jarak_ema20, setelah_impuls, smart_jual_15m, size_rasio`), lalu hasil (`ret_60, maks_60, min_60`) dan
label (`label_exit_liq, label_turun30, label_naik30`). **Kolom hasil tidak pernah boleh dipakai sebagai fitur.**

**`wallet_skor`** — `(hari, chain, wallet)` → `n, r_pucuk, r_avg_up, r_exit_liq, r_dip, hit, hold_med_menit,
skor_dumb, skor_smart`. Baris hari D dihitung **hanya** dari `wallet_trade_fitur` dengan `ts < D` — itulah yang
dibaca bot pada hari D, jadi backtest dan produksi memakai angka yang sama.

Pengisi: `src2/belajar/walletFitur.ts` (job `wallet-fitur`, 10 menit, `config.walletFitur`). Membaca tape yang sudah
masuk + `token_snapshots`; **tidak memanggil API baru**, tidak membuka posisi, tidak mengirim kartu.

---

## 3. Feature extraction — per trade beli

1. **Posisi entry struktural**: `zona_skor` zona support valid yang sedang disentuh (0 = di luar zona), `zona_lo/hi`
   (dipakai untuk SL), `n_zona_valid` (dipakai untuk scaling), `struktur` (BOS/CHOCH).
2. **Posisi statistik (pembanding saja, bukan definisi support)**: `posisi_1h`, `posisi_6h` = (p − low)/(high − low);
   `dari_puncak_6h` = p / high 6 jam — ini persis level "naif" yang user tolak, disimpan untuk membuktikan bahwa
   pendekatan struktural lebih baik atau tidak.
3. **% kenaikan sebelum beli**: `naik_5m`, `naik_15m`, `naik_60m` (harga = snapshot TERDEKAT dalam ±90 dtk).
4. **Beli ke-n dalam pump yang sama**: `beli_ke_n` = beli ke-berapa wallet itu di token itu dalam 6 jam.
5. **Average-up vs average-down**: `avg_up` (1 / 0 / −1 untuk beli pertama).
6. **Jarak ke VWAP & EMA**: `jarak_vwap_1h`, `jarak_ema20`.
7. **Beli setelah candle impulsif**: `setelah_impuls` = 1 bila ada lonjakan ≥ +30 % dalam 5 menit yang berakhir
   ≤ 7 menit sebelum beli.
8. **Perilaku saat smart wallet distribusi**: `smart_jual_15m` = 1 bila wallet ber-`skor_smart` tinggi **net jual**
   token itu dalam 15 menit sebelum beli ini.
9. **Ukuran & perubahan size**: `usd`, `size_rasio` = usd / median usd beli wallet itu sebelumnya.
10. **Label exit-liquidity**: beli dalam 10 % dari puncak 6 jam **lalu** harga −40 % dalam 60 menit **tanpa wallet itu
    menjual lebih dulu**. (Dua label bantu: `label_turun30` = min 60 mnt ≤ −30 %, `label_naik30` = maks ≥ +30 %.)

---

## 4. Wallet scoring — walk-forward

Agregat per wallet dari trade **< hari D**: `n`, `r_pucuk` (bagian beli dalam 10 % puncak 6 jam), `r_avg_up`,
`r_exit_liq`, `r_dip` (bagian beli **di dalam zona support valid** — bukan "turun x % dari ATH"), `hit` (bagian beli
yang naik ≥ 30 % dalam 60 menit), holding time median, PnL terealisasi & win rate (dari `walletEmas.hitungStatWallet`
yang sudah ada).

```
skor_dumb  = 100 × (0,40·r_exit_liq + 0,30·r_pucuk + 0,30·r_avg_up)
skor_smart = 100 × (0,50·r_dip      + 0,50·hit)
```

Wallet baru diberi skor setelah `minTradeSkor` (baku 5) beli berfitur. Ambang baku: Dumb ≥ 45, Smart ≥ 50.

**Belajar otomatis (bukan LLM).** Bobot di atas adalah tebakan awal. Begitu `wallet_trade_fitur` punya ≥ 7 hari,
bobot diganti **regresi logistik** pada 16 fitur → P(turun ≥ 30 % dalam 60 menit), dilatih ulang tiap hari pada
jendela 14 hari terakhir, dinilai pada hari berikutnya (walk-forward), dengan standardisasi z-score + regularisasi L2
kecil. Implementasi acuan sudah ada di `src2/alat/bt-q.ts` (`latihLogit` / `prediksi`, ±30 baris, tanpa pustaka).
Model dipromosikan hanya bila AUC uji > AUC model bobot-tangan pada hari yang sama, dan skor tetap ditulis ke
`wallet_skor` supaya jalur baca bot tidak berubah.

---

## 5. Entry / exit signal

**Entry (long, scalping).** Semua syarat harus benar **pada waktu keputusan**. Catatan hasil uji: syarat 1 terbukti
menurunkan risiko jatuh (6,5 % vs basis 17,2 %) tetapi juga menurunkan peluang pantulan (23,5 % vs acak 35,9 %),
jadi zona support paling berguna sebagai **saringan bahaya**, bukan sebagai pemicu masuk berdiri sendiri:
1. harga berada di dalam **zona support valid** (≥ 2 komponen independen) dengan skor ≥ 40;
2. konfirmasi order flow di zona: USD beli > 1,2× jual dan ≥ 2 pembeli unik dalam 5 menit (`tekananBeli`);
3. **wallet Smart membeli** di token itu dalam 15 menit;
4. **tidak ada wallet Dumb** membeli dalam 15 menit sebelumnya;
5. struktur bukan BOS/CHOCH turun.

**Exit / distribusi (sinyal kontra).** ≥ 2 wallet Dumb membeli dalam 15 menit ketika harga dalam 10 % dari puncak
6 jam, sementara wallet Smart net jual → keluar / jangan masuk. **Belum terbukti**: pada 15 hari data hanya 19,7 %
kasus turun ≥ 30 %/60 mnt vs basis 16,0 % (n 66), dan **kalah dari kontrol acak** (`hasil-q.md` §4b). Angka awal yang
menggoda (45,6 %) ternyata artefak bug pencarian harga; lihat catatan bug di `hasil-q.md`.

**Saringan untuk keluarga lain.** Tolak masuk AP/PT/alert KOL bila kerumunan Dumb sedang aktif di token itu.

---

## 6. Scaling 1-1-2-4 — di ZONA yang berbeda, bukan level % buta

Modal posisi penuh dipecah 1 : 1 : 2 : 4 (8 bagian). Tiap tahap ditempatkan pada **zona support valid yang berbeda**
(`n_zona_valid` ≥ jumlah tahap yang dipakai), diurut dari zona tertinggi ke terendah:

| tahap | bagian | ditempatkan di |
|---|---|---|
| 1 | 1/8 | zona valid pertama yang disentuh (skor tertinggi di dekat harga) |
| 2 | 1/8 | zona valid berikutnya di bawahnya, **jarak ≥ 4 %** dari tahap 1 |
| 3 | 2/8 | zona valid ketiga, jarak ≥ 4 % dari tahap 2 |
| 4 | 4/8 | zona valid terendah yang masih punya skor ≥ 40 |

Bila hanya ada 1–2 zona valid, hanya tahap 1–2 yang dipakai dan sisa modal **tidak** ditempatkan (jangan memaksa
tangga di level buta). Tahap berikutnya dibatalkan bila muncul BOS turun atau kerumunan Dumb.

---

## 7. Risk management

- **SL total ≤ −25 % dari modal posisi**, dipasang di bawah **zona terendah yang dipakai** (bukan −25 % dari harga
  entry tahap 1): harga SL = `zona_lo × 0,97` dari zona terendah; ukuran tiap tahap dihitung mundur dari situ supaya
  kerugian total bila SL kena tidak melebihi 25 %.
- Ukuran posisi $8 (uji) / $40 (kandidat live), sama dengan keluarga PT.
- Maksimum 3 posisi DM terbuka bersamaan, maksimum 1 per token, maksimum 2 per chain.
- **Rem**: mati otomatis bila 5 posisi DM terakhir rugi, atau bila PnL harian varian ≤ −15 % modal harian, atau bila
  `skor_dumb`/`skor_smart` belum ada untuk chain itu pada hari berjalan (skor kosong = tidak ada sinyal, bukan
  "anggap aman").
- Biaya: lantai fee nyata per chain ≈ 8–10 % per putaran (`FEE_DEFAULT`) — setiap TP di bawah +15 % otomatis kalah.

---

## 8. Metode backtest

1. **Walk-forward harian**: skor wallet hari D hanya dari trade < D; tidak ada satu pun fitur yang memakai harga
   sesudah waktu keputusan.
2. **Aturan lolos `lib-bt.evaluasi` dipakai apa adanya**: tanpa-terbaik > 0, kedua paruh > 0 dengan n ≥ 8, ≥ 3/4 exit
   tetangga > 0, tidak ada satu hari > 60 % untung, n ≥ 30. Tidak ada satu syarat pun yang dilonggarkan.
3. **Fee nyata + skenario 3 %/sisi** untuk tiap sel.
4. **Tiga pembanding wajib pada keluarga token yang sama**: entry support **struktural** vs entry **naif**
   ("turun ≥ 40 % dari ATH 6 jam") vs **acak** (titik waktu acak, jumlah disamakan).
5. **Kontrol acak 5 ulangan**: (a) wallet acak berjumlah sama diberi label Smart/Dumb — sinyal harus mengalahkan
   sebaran kontrol, bukan sekadar positif; (b) titik masuk acak.
6. **Stabilitas skor antar paruh**: korelasi rank Spearman `skor_dumb` dan `skor_smart` paruh-1 vs paruh-2 untuk wallet
   dengan ≥ 5 beli di kedua paruh. Korelasi ≈ 0 berarti "Dumb" bukan sifat wallet melainkan kebetulan, dan seluruh
   rancangan gugur betapapun bagus angka backtest-nya.
7. **Ukuran mentah sebelum uang**: berapa % zona valid yang benar-benar memantul ≥ +15 % dalam 60 menit, vs level
   naif, vs acak.
8. **Sel dengan n < 30 ditulis "BELUM CUKUP DATA"**, bukan disembunyikan; semua sel masuk `hasil-q.json`.

---

## 9. Apa yang harus direkam mulai sekarang

Riset Q dijalankan pada dataset 15 hari dan **tidak menemukan satu sel pun yang lolos `evaluasi`**, dan **tidak ada
satu pun dari tiga sinyal yang mengalahkan kontrol acak** (lihat `hasil-q.md` §4–5). Penyebab utama terukur:
**skor wallet tidak stabil** (Spearman antar paruh 0,23 Dumb / 0,11 Smart atas 263 wallet) — dengan ±10 beli per wallet
dalam 15 hari, "Dumb" masih lebih banyak kebetulan daripada sifat. Penyebab lain yang bisa diperbaiki dengan data:

- `token_snapshots` hanya ada untuk token yang ber-alert/berposisi → sebagian besar beli tape tidak punya harga;
- tidak ada volume per bar → komponen `volumeNode` jalan dengan proksi;
- skor wallet tidak pernah tersimpan saat kejadian, jadi tidak bisa diuji "seperti yang akan dilihat bot";
- Arc tidak punya tape per-swap sama sekali.

Yang sudah dibangun hari ini: `wallet_trade_fitur` + `wallet_skor` + job `wallet-fitur` (10 menit). Setelah **7 hari**
tabel itu berisi fitur + hasil setiap beli tape yang punya harga, direkam saat kejadian. Ambang keputusan yang
ditetapkan **di muka** supaya tidak ada tafsir belakangan: rancangan ini diteruskan hanya bila pada data baru
(a) Spearman antar paruh skor Dumb **≥ 0,40** atas ≥ 300 wallet dengan ≥ 8 beli, DAN (b) kerumunan Dumb memberi
turun ≥ 30 %/60 mnt **≥ 1,5× basis** dengan n ≥ 100 sambil mengalahkan kelima kontrol acak. Bila salah satu gagal,
hentikan jalur "skor per wallet" dan simpan hanya `zonaSkor` sebagai saringan bahaya untuk keluarga lain.

Yang **belum** dibangun dan perlu keputusan direktur/user: (a) volume beli/jual per ember 1 menit per token,
(b) kolektor tape per-swap Arc, (c) perluasan `token_snapshots` ke token ber-tape yang belum pernah ber-alert.
