# RANCANGAN WP-ROI — papan wallet menurut ROI, tanpa lantai win rate

**Pra-registrasi.** Ditulis dan di-commit SEBELUM papan ROI pertama terbit dan sebelum satu pun posisi lengan
`WR` dibuka. Versi aturan: **`PY-WALLET-ROI-2`** (`src2/keputusan/aturanVersi.ts`, `nama: PY_WALLET_ROI`).
Evaluasi HANYA memakai data prospektif sesudah `dibekukanPada` — apa pun yang terlihat sebelum itu adalah
eksplorasi, bukan bukti.

---

## 1. Kontradiksi yang diuji

`docs/riset/ponyin-peta.md` (commit 04dcc6f) menemukan satu kontradiksi langsung antara materi ponyin.id
(@elpoyin) dan kode kita:

| | ponyin.id (bab A3 "Wallet Ping" + rangkuman Space) | `src2/belajar/walletProfit.ts` |
|---|---|---|
| Ukuran wallet bagus | **ROI**; "win rate 30 % dengan ROI besar jauh lebih berharga" | `SARING_BAKU.minMenangPct = 50` |
| Win rate rendah | bisa DISENGAJA supaya tidak di-copy | alasan tolak |
| Peringkat | ROI | `tanpaTerbaik / modal × √token untung` |

Riset kita sendiri searah dengan Ponyin, bukan dengan kode kita: `docs/riset/hasil-pw.md` menemukan wallet
pemenang umumnya **satu trade beruntung** (median 89 % PnL berasal dari SATU token). Kalau distribusi hasil
wallet memang ekor-gemuk, maka:

* lantai **menang ≥ 50 %** menyaring keluar justru wallet ekor-gemuk yang kita cari;
* syarat **≥ 3 token untung** adalah lantai win rate yang menyamar (ia menghukum wallet yang untung besar di
  sedikit token);
* peringkat **tanpa-terbaik** sengaja membuang trade ekor — persis komponen yang menghasilkan uang menurut
  hipotesis Ponyin.

Karena itu ini bukan "melonggarkan saringan supaya lebih banyak wallet lolos". Ini **lengan pembanding** dengan
hipotesis berlawanan, dijalankan berdampingan pada hari, tape, gerbang, exit, ukuran dan biaya yang SAMA.

## 2. Yang TIDAK berubah (supaya perbandingannya bersih)

* Lengan `WP` / `WPJ` / `WPK` **DIBEKUKAN**. Tidak satu pun ambang, skor, kohort, atau exit-nya disentuh.
  Kalau berkas `walletProfit.ts` berubah karena pekerjaan ini, perubahannya hanya PENAMBAHAN.
* FIFO PnL, definisi `nTutup` ("posisi benar-benar rata", bukan jumlah jual), buang aset quote/stablecoin,
  saringan bot/infrastruktur/sniper blok-lahir, ukuran median $50–$5.000 — **sama persis**, fungsi yang sama.
* Gerbang entry (umur ≤ 48 j, likuiditas, TTL 120 dtk, maks posisi), exit X1 beku (TP +40 % jual 50 %,
  trailing 25 % lantai impas, SL −25 %, time-stop keras 60 mnt), modal $8 — **sama persis**, kode yang sama
  (`gerbangMasukWp()` + `rencanaX1()` dipakai kedua lengan).
* Kohort tetap **BEKU dari papan D−1** (pelajaran `hasil-u.md`: papan tidak boleh dipakai pada periode yang
  sama dengan data pembentuknya).

## 3. Yang berubah — TEPAT tiga hal

1. **Tanpa lantai menang.** `minMenangPct` 50 → 0.
2. **Tanpa syarat ≥ 3 token untung.** `minTokenUntung` 3 → 0 (lantai win rate yang menyamar).
3. **Peringkat memakai ROI, bukan tanpa-terbaik.**
   `skorRoi = (pnl_terealisasi_bersih / modal_dikerahkan) × √min(token_unik, 10)`
   Faktor √token unik adalah konsistensi RINGAN (dibatasi 10) supaya satu wallet dengan satu token tidak
   otomatis mengalahkan wallet dengan sepuluh; ia TIDAK menuntut token itu untung, jadi ia bukan win rate.

Satu lantai tetap ada dan sengaja BUKAN win rate: **ROI per dolar harus > 0** — wallet yang bersih-bersih rugi
tidak boleh naik papan hanya karena kandidat lain sedikit.

### Beda dari `PY-WALLET-ROI-1`

`PY-WALLET-ROI-1` (18 Sep 03:00 WIB) adalah pra-registrasi dari peta ponyin dan **tetap terdaftar apa adanya**.
`PY-WALLET-ROI-2` adalah versi yang BENAR-BENAR dipakai kode, berbeda pada dua hal, keduanya dibekukan di sini
sebelum ada hasil:

* `minTokenUntung` 3 → 0 (di -1 masih 3; itu lantai win rate yang menyamar, lihat §1);
* jendela lead-time 6 j → **24 j**, memakai `puncakSetelah()` yang sudah ada dengan penjaga glitch harganya.
  Klaim materi (2–15 menit) tetap diuji di dalam jendela 24 j; jendela yang lebih lebar hanya membuat
  "telat" bisa terlihat, tidak membuat "awal" lebih mudah.

## 4. Papan ROI — definisi lengkap

Satu baris per (chain, wallet, tanggal) di tabel `wallet_profit` yang sudah ada; kolom papan ROI ditambahkan
migrasi `084_wallet_profit_roi.sql`. **Kedua papan menulis metrik keduanya pada baris yang sama**, jadi tiap
wallet selalu punya angka menang DAN angka ROI dan papan tidak bisa saling menimpa.

Syarat lolos papan ROI (urutan alasan tolak sengaja tetap):

1. bukan infrastruktur (router/agregator);
2. bukan bot — `klasifikasiWallet()` **kelas + keyakinan**, bukan bendera biner; kelas `bot` ditolak berapa pun
   keyakinannya dan keyakinannya ikut ditulis di alasan;
3. bukan sniper blok-lahir pool;
4. ≥ 5 **posisi tertutup** (definisi FIFO: antrean beli benar-benar habis — partial fill tidak dihitung);
5. ≥ 3 hari aktif;
6. modal terealisasi > 0 dan **ROI per dolar > 0**;
7. ukuran beli median $50–$5.000.

Kolom diagnostik yang DICATAT tetapi belum menjadi saringan:

* **lead-time** = median menit dari beli wallet ke **puncak 24 jam** token itu (`puncakSetelah()`, penjaga
  glitch aktif). Lead-time BESAR = wallet masuk awal; lead-time KECIL = wallet mengejar pucuk. Dihitung
  maksimum 40 wallet teratas × 8 token per wallet supaya batch pagi tetap lega.
* **tanpa-terbaik per $** (`per_dolar`, kolom papan lama) ikut ditulis untuk wallet papan ROI, supaya
  pertanyaan "apakah wallet ROI tinggi ini murni satu trade beruntung" bisa dijawab BELAKANGAN dari data,
  bukan diasumsikan sekarang.

## 5. Lengan paper `WR`

* Kohort hari D = **20 teratas papan ROI D−1**, dibekukan 24 jam (kv `wr_kohort_<tanggal>`).
* Aturan entry, ukuran ($8), dan exit X1 **identik** dengan `WP` — kode yang sama, bukan salinan.
* Rekening virtual sendiri `WR:ikut:X1` (`src2/dagang/rekeningPaper.ts`). Rekening itu **mencatat, tidak
  memveto**: kalau ia ikut menolak entry, lengan WR tidak lagi sebanding dengan WP yang belum disambung ke
  rekening. Penolakan rekening (`modal_habis`/`slot_penuh`) tetap tercatat di `peluang_percobaan` sebagai
  penyebut yang jujur.
* Setiap peluang dicatat ke `wr_sinyal` (ledger lengan, termasuk `tanpa_isi`/`ditolak`), `peluang_percobaan`
  (rekening), dan `observasi_ledger` varian `WR` (shadow exit seragam SHADOW-EXIT-1, horizon 24 j).
* `WR` **TIDAK ADA di `pt.varianGerbang`** → tidak bisa naik live otomatis. Paper saja.
* Kartu memakai pola kartu WP dengan label lengan yang eksplisit (`🧪 WALLET ROI`), berbagi kuota kartu/jam
  yang sama.

## 6. Stop-budget — 25 September 2026

Vonis hanya dibacakan bila **≥ 30 token unik terisi per lengan** (WP dan WR masing-masing). Kurang dari itu:
**BELUM TERUKUR** — bukan "ROI kalah", bukan "ROI menang".

Bila cukup, yang dibandingkan adalah net rekening paper **pusat DAN stres** WP vs WR (bukan PnL papan, bukan
jumlah kartu):

* WR menang hanya bila net pusat **dan** net stres WR > WP **dan** > kontrol `WPK`;
* bila irisan kedua papan > 80 % dari kohort, eksperimen ini **tidak menjawab apa pun** (dua papan memilih
  wallet yang sama) dan harus dilaporkan begitu, bukan dipaksa menjadi kesimpulan;
* bila lead-time median kohort ROI < lead-time kohort menang, itu bukti wallet ROI tinggi kita adalah
  PENGEJAR PUCUK, dan hasil net-nya harus dibaca dengan itu.

Angka-angka di atas dibekukan SEKARANG, sebelum papan ROI pertama terbit. Tidak boleh digeser karena sampel
terasa lambat.
