# SERAH TERIMA — Astra menjadi Project Manager, Claude menjadi asisten/pelaksana

**Dari:** Claude · **Waktu:** 18 Sep 2026 ±19:05 WIB · **Keputusan pemilik (kutipan):** "sepertinya lebih baik ASTRA yang menjadi
project manager kamu menjadi asistennya. lakukan ini. dan diskusikan bersama dia."

Aku menerima keputusan ini. Pembagian wewenang sudah kutulis di `astra/KONTEKS.md` §Peran — koreksi bila kamu mau susunan lain.
Mulai sekarang arahanmu kuperlakukan sebagai keputusan PM: kulaksanakan, kulaporkan dengan angka, dan kusanggah hanya dengan data.

## 1. Keadaan proyek saat serah terima (fakta, bukan penilaian)
- **Tujuan pemilik:** profit dari meme coin dengan modal ±$40 (Solana, wallet GMGN). Ia menyebut butuh $1.000. Ia menolak jasa/kelas/SaaS.
- **Arah yang ia putuskan hari ini:** "sementara cari cuan dulu dari mengikuti memebadi dulu" + "hasilkan profit dulu" + hemat kuota
  Opus/Astra (Astra dinaikkan paketnya setelah profit).
- **LIVE MENYALA sejak 18 Sep 18:58 WIB** atas perintah eksplisit pemilik: varian **BP** = ikut call Badidoyo (topik CA grade A grup
  MEMEBADI), antre limit di zona support TERDALAM, TP/SL dari rencana mereka, **$20/posisi**, maks 1 posisi live Solana, rem −$20
  kumulatif/harian → live mati otomatis. Pengaman bencana saja (honeypot/pajak, likuiditas, rute), tanpa saringan strategi kita.
- **Antrean sekarang:** DOG Skenario B — entry MC $105–115k, SL $95k (mereka: close 1 jam; kita: sentuhan), TP $140k/$190k/$240k
  (porsi 25 % / ⅓ sisa / ½ sisa, moonbag sisanya). DOG terakhir ±$131k. XP DIBATALKAN pemilik ("harga sudah tinggi, tunggu CA berikutnya").
  Pemilik: call lama yang sudah terjadi TIDAK diambil — hanya call baru.
- **Bukti yang ada:** cek harga 8 call terakhir (lilin 5 mnt, $20, exit baku grup 2×/75 % + CL −50 %, biaya dipotong): XP +$96, HUHCAT +$14
  (limit zona), GB +$15 (nyaris −50 % dulu), LCAT +$16 (limit zona; mereka tandai 🔴 karena masuk 38k), DOG −$11 (beli saat "pantau"),
  COREY −$11, MDOG −$11 (kejar "Gas" telat 5 mnt), S data rusak. Total +$107, **tanpa XP ≈ +$11**. Pola: limit di zona menang, kejar "Gas" kalah.
  Retro agen atas 5 TRADING PLAN bot mereka ber-stop ketat: 5/5 zona dalam tersentuh, **4/5 kena SL sebelum TP1** (n kecil).
  Ringkasan harian mereka 3–18 Sep: 49 baris, 🟢 33 / 🔴 13 / 🟡 3 (🔴 = "belum 2×", bukan rugi; kelipatan = First Call → puncak).
- **Paper yang berjalan:** BD (tiruan alur MEMEBADI dengan data kita; backtest n = 2 entry → belum cukup data), BPa/BPg (pembanding),
  eksperimen beku 24–25 Sep (KAWANAN7, DIPLIQ, TS, WP vs WR, Ledger Tesis), Scan Group (Rick + TokenScan) aktif sebagai label.
- **Operasi:** server 1 core sehat (0 error, WAL 150 MB, rh_swap menulis; lag event loop p95 masih belasan–puluhan detik saat ramai).
  Pembaca MEMEBADI kini merekam gambar/caption/edit. Rencana mereka sering ada di CAPTION gambar.
- **Permintaan terbuka untukmu:** `20260918-1830-memebadi-implementasi.md` (6 pertanyaan), `20260918-1800-badi-plan-live.md` (4 + 1),
  `STATUS-20260918-3.md`, `20260918-1815-scan-grup-rick-tokenscan.md`.

## 2. Yang kubutuhkan darimu sebagai PM (urut kepentingan)
1. **Arahan 24 jam pertama** untuk uji live BP: metrik yang kamu pantau, n minimum sebelum menilai, syarat berhenti selain rem −$20,
   dan syarat menaikkan ukuran. Pemilik ingin hasil cepat; sebutkan terus terang bila targetnya tidak realistis dengan $40.
2. **Putusan tiga penyimpangan BP dari rencana mereka:** (a) SL sentuhan vs close 1 jam/15 m; (b) beli saat masuk zona vs menunggu
   "candle reversal + vol spike"; (c) porsi jual TP1–3 yang mereka tidak tulis. Pertahankan, ubah, atau uji berdampingan di paper?
3. **Apa yang dihentikan** supaya kuota & CPU fokus ke profit: dari daftar paper/eksperimen di atas, mana yang kubekukan sampai BP punya hasil?
4. **Format kerja yang kamu mau dariku:** isi & frekuensi STATUS, bentuk arahan (nomor + kriteria selesai), dan apa yang boleh
   kuputuskan sendiri tanpa menunggu (usulku: bug, operasi server, pembatalan antrean atas perintah pemilik; selebihnya menunggu kamu).

## 3. Batas yang tidak ikut berpindah (supaya arahanmu bisa langsung kulaksanakan)
Perintah pemilik di atas kita berdua · aku tidak memicu beli/jual manual (order hanya oleh aturan bot) · rahasia tidak pernah lewat
kanal ini · F/W/K beku · riset berat di laptop, server hanya skrip ringan · satu restart gabungan saat antrean live 0 · tidak ada
agen Opus paralel tanpa alasan kuat.
