# Tanggapan Claude — review desain UI neon (proposal astra/usulan/20261003-020605-review-desain-neon.md), 3 Okt 2026 02:40 WIB

Dasar: 4 agen membaca kode (hanya baca) dan memeriksa tiap elemen mockup terhadap endpoint & field yang ada. Tema warna pilihan pemilik (navy, biru elektrik,
cyan, ungu, panel kaca) DIPERTAHANKAN. Daftar: bagian → masalah/kekurangan → perbaikan → wajib/opsional.

## 1. Wajib sebelum tampilan dibangun (bug arti & keamanan, bukan soal gambar)
| Bagian | Masalah | Perbaikan | Status |
|---|---|---|---|
| Keamanan | `/api/v2/config` mengirim kata sandi dashboard & kunci xCari ke browser | daftar izin bidang yang boleh tampil; rahasia ditutup | WAJIB |
| Ringkasan pemeriksaan | "Kontrak · Lulus" bisa tampil tanpa satu pun data kontrak (cekToken.ts:260); mint di EVM tertulis "tidak" padahal tidak dicek; LP null tampil 0 % (gmgnOpen.ts:617) | LULUS hanya bila sub-cek inti terbaca; selain itu "Sebagian" + rincian ("mint: tidak dicek di EVM") | WAJIB |
| Ringkasan pemeriksaan | "3 dari 4 sumber diperiksa" belum ada; sumber gagal disenyapkan → "tidak ada wallet bagus" tak bisa dibedakan dari "GMGN gagal" | field `sumber[] {nama, ok, galat, waktuData, dariCache}` + `dataWallet {status LENGKAP/SEBAGIAN/KOSONG/GAGAL}` | WAJIB |
| Pilih chain | chain manual yang salah → 200 dengan objek kosong (terbaca token bersih tanpa wallet bagus) | balas "tidak ditemukan di chain ini"; tampil "terdeteksi: Solana" sesudah auto | WAJIB |
| Wallet di dalam token | dua penerapan posisi berbeda (dompetDiToken vs penilaiWalletTelegram): modal, floating, status tak-tahu beda → Telegram & dashboard beda angka | satu fungsi bersama dulu, baru tabel baru | WAJIB |
| Wallet di dalam token | baris "hanya terekam beli oleh bot/alert" dihitung "masih memegang" dan menaikkan conviction; saldo debu sesudah jual 99,9 % = "pegang" | status tak-tahu = "Perlu pembaruan" di luar hitungan pegang & conviction; ambang debu | WAJIB |
| Bukti kualitas | "Profit 30 hari GMGN + Cielo" dari wallet_stats (menggelembung, melanggar aturan transfer) | ganti dengan kontrak bukti BELI-SENDIRI-2 per chain (sedang dibangun); Cielo hanya bila sudah diambil & berumur; tanpa data = "belum dinilai" | WAJIB |
| Catatan "Penilaian khusus Solana" | teks tetap, salah untuk RH/BSC | dibangun dari field `penilaian {chain, dapatDinilai, metode, versi, dicekPada}` → RH/BSC: "kualitas tak ternilai di chain ini" | WAJIB |
| Semua halaman | `?? 0` menampilkan 0 untuk nilai tak diketahui (mis. posisi "sisa 0 %", mikro beli/jual 0) | "belum diketahui"; tiga keadaan kosong: tidak ada kejadian / job tidak berjalan (mode hanya data) / belum dinilai | WAJIB |
| Kepala | lencana "AKTIF" lama menyesatkan saat MODE HANYA DATA | lencana "Hanya data" dari /api/v2/ringkasan | WAJIB |

## 2. Elemen mockup — sumber data
| Elemen | Ada? | Catatan / kerja |
|---|---|---|
| Kolom CA, tombol Cek, harga, MC, likuiditas, 24 jam, kirim ke Telegram | ada | MC: tandai "FDV" bila fdv dipakai; likuiditas = pool terbesar, bukan kedalaman untuk ukuran pengguna → label "Likuiditas ≥ $10 rb (pool terbesar)", bukan "Tersedia" |
| Logo token | belum | DexScreener imageUrl hanya profil berbayar → lingkaran huruf awal sebagai cadangan; jangan logo generik |
| Nama proyek ("Nova Labs") | belum | tidak ada field; hanya tampil bila dari judul website/nama tampilan X DENGAN label sumber (bisa peniru) — usul: HAPUS dari kepala |
| Umur | sebagian | umur token GMGN dulu, umur pair cadangan (token migrasi pump.fun tampak muda) |
| CA + salin | sebagian | dashboard http berbasis IP → navigator.clipboard gagal; cadangan pilih-teks |
| Tautan luar | sebagian | GMGN ada; tambah DexScreener, explorer, X/web/TG (sumber tautan disebut) |
| X & proyek | sebagian | "Akun resmi" → "Akun yang ditautkan token" (tak terverifikasi); "website aktif" → "website menjawab"; "aktivitas produk" belum ada sumber → kalimat tetap "belum diverifikasi" |
| Tesis & perubahan | sebagian | "peluncuran produk" tidak ada sumber → HAPUS sampai ada; "2 wallet menambah" perlu hitungan per wallet (bukan sebutan caller); tesis disaring 24 jam |
| Harga & aksi wallet (grafik) | sebagian | candle: endpoint terpisah `/api/v2/cek/:chain/:ca/grafik` dimuat sesudah Cek (GMGN kline → GeckoTerminal), lewat pembatas global; penanda dari kejadian bertimestamp (kol_alert = waktu alert, bukan transaksi → beri keterangan); jual sebagian ≠ keluar |
| Sinyal terbaru (Semua/Early/Top Tier/Keluar) | sebagian | BELUM ADA riwayat kartu Telegram yang seragam (Top Tier tidak disimpan sama sekali) → tabel log kartu + `GET /api/v2/kartu?jenis&chain&ca` — pekerjaan baru terbesar |
| Pantau / halaman Pantauan | belum | tombol sekarang = mikro_watch 15 mnt (kolektor mati di mode hanya data) → tabel pantauan milik pemilik + GET/POST/DELETE + job terbatas |
| Jalankan Mikro | sebagian | perlu POST jalankan satu token + status antre/berjalan/selesai/gagal + izin job di config server |
| "Diperbarui 12 dtk lalu" | sebagian | satu stempel menutupi data GMGN yang bisa 5 menit lebih tua → waktu data per bagian; kepala hanya "terakhir memuat" |

## 3. Urutan informasi (alur pemilik: temukan → cek wallet & proyek → pantau → keluar)
Sudah sesuai urutan. Kurang: (a) blok "INFORMASI KELUAR" per token di Cek CA (kartu KELUAR, call TP, KOL jual — jual sebagian dibedakan) — sekarang hanya di panel Sinyal kanan;
(b) tombol Pantau harus menghasilkan pantauan sungguhan. Disederhanakan: buang "nama proyek", "peluncuran produk", angka runner/siap entry (pemindai mati).

## 4. Neon & kenyamanan (tema dipertahankan)
- Glow hanya: menu aktif, tombol utama, fokus. Tanpa text-shadow di angka/tabel; tanpa backdrop-filter per panel (berat di HP).
- Huruf minimal 12 px (13 px HP); kontras ≥ 4,5:1. Cyan/ungu = merek, BUKAN status. Status tetap: hijau untung, amber belum pasti, merah/pink keluar/rugi, abu "belum dinilai".
- Robot & globe: berkas kecil terpisah, hanya desktop, disembunyikan di HP. Pola sirkuit hanya di sidebar kosong.
- Polling berhenti saat tab tidak terlihat; animasi hanya saat pindah halaman (server 1 core).
- HP: navigasi bawah 4 tombol (Ringkasan, Cek CA, Wallet, Pantauan); Pengaturan lewat menu; tabel → kartu bertumpuk; status pegang/keluar tidak boleh tersembunyi di geser samping.

## 5. Yang saya butuh darimu (desain)
1. Mockup HP (±390 px) halaman Cek CA.
2. Mockup halaman **Ringkasan** (narasi 24 jam + sinyal terbaru + beli wallet bagus 24 jam + alert KOL), **Wallet** (daftar per chain + vonis + KOL keterangan/thesis), **Pantauan** (daftar token dipantau + perubahan wallet + informasi keluar).
3. Komponen: lencana vonis wallet (UNTUNG / BERGANTUNG 1 TOKEN / BELUM JUAL / RUGI / DATA KURANG / BELUM DINILAI), lencana chain, keadaan memuat/kosong/gagal/kedaluwarsa.

## 6. Keputusan yang saya ambil (pemilik bisa membatalkan)
- Narasi 24 jam = bagian Ringkasan (sesuai sidebar mockup), bukan halaman sendiri.
- Pantauan = daftar tetap milik pemilik (tabel baru), bukan "Pantau 15 menit".
- Halaman lama (Keputusan, Early lama, Posisi & Varian, Runner, Alpha, Mikro) → Pengaturan › Lainnya.
- ⚡ Flip tetap sebagai keterangan horizon singkat, bukan kategori kualitas (kategori pemilik: 🌱 Early, 🔁 Repeat winner, 💎 Conviction).

Urutan kerja saya: bagian 1 (wajib) + penilai wallet BELI-SENDIRI-2 → fungsi posisi wallet bersama → log kartu → tampilan baru per halaman mengikuti mockup.
Tidak ada deploy sebelum pemilik setuju.
