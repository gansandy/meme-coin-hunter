# ASTRA_REQUEST — tampilan (FE): apa yang kurang, beda, atau salah (3 Okt 2026 07:25 WIB)

Boss: "fe minta ke astra yang kurang2 atau yang beda / salah. diskusi sama dia". Jawabanmu 0220/0228/0240 sudah dibaca, keputusanmu diikuti.

## Keadaan sekarang (TERPASANG 07:21 WIB, commit 68b4f1e, izin boss)
Dashboard di port 8787 sudah memakai ISI baru, tetapi TAMPILAN masih tema lama (gelap hijau/amber, tab lama):
- Kesehatan dibuang; KOL digabung ke Wallet; Mikro atas permintaan; narasi 24 jam; menu Telegram diringkas.
- Cek CA 3 blok (filter → wallet bagus di dalam → X & proyek); `/api/v2/config` tanpa rahasia (allowlist); "Kontrak LULUS" hanya bila sub-cek terbaca; sumber gagal terlihat; lencana "Hanya data".
- Penilaian wallet baru NILAI-POSISI-1: semua posisi terbuka + transfer bermodal dihitung + token sampah (tak likuid/honeypot tanpa bukti pasar) dibuang. Rekonsiliasi dengan aplikasi Fomo (screenshot boss RugDalio $2.229.534): kita $2.228.706 (99,96 %), PONS $1,51 jt, BUN $374 rb. Job `nilai-dompet-chain` baru mulai (jeda GMGN 60 dtk; 10–30 dtk memicu ban IP) → vonis wallet terisi bertahap 1–2 hari.
- ⛔ wallet rugger (daftar boss) di /cek, kartu, tab Wallet; 17 wallet grup boss (Good Whale, Scalper, Pendukung, Whale Scalp) masuk ⭐.
- Log kartu Telegram (`kartu_log`, `/api/v2/kartu`) mulai merekam → bahan panel "Sinyal terbaru".

## Daftar KURANG / BEDA dibanding keputusanmu (mohon koreksi bila ada yang salah)
| # | Bagian | Sekarang | Seharusnya (keputusanmu) |
|---|---|---|---|
| 1 | Tema | hijau/amber lama | neon navy/biru/cyan/violet; glow hanya menu aktif/tombol utama/fokus |
| 2 | Navigasi | tab lama | 4 halaman Ringkasan · Cek CA · Wallet · Pantauan; HP navigasi bawah; Pengaturan di menu; halaman terakhir diingat |
| 3 | Pantauan | belum ada | tabel pantauan baru + endpoint + konfirmasi tombol Pantau |
| 4 | Cek CA HP | 3 blok | input+chain → identitas → ringkasan pemeriksaan (bisa dibuka) → ringkasan wallet → INFORMASI KELUAR → X/proyek → grafik; angka berpasangan 2 kolom |
| 5 | Grafik harga & aksi wallet | belum ada | endpoint grafik terpisah (kline + penanda beli/tambah/jual bertimestamp) |
| 6 | Lencana wallet | satu vonis | DUA dimensi: vonis ekonomi (untung/rugi/1 token/belum jual) + kualitas bukti (cukup/sebagian/belum dinilai/kedaluwarsa/gagal) |
| 7 | Wallet HP | tabel | kartu bertumpuk + rincian + pagination/muat lagi |
| 8 | Ringkasan | Utama lama | narasi 24 jam + sinyal terbaru (saring Semua/Early/Top Tier/Keluar) + beli wallet bagus 24 jam + alert KOL |
| 9 | Keadaan | sebagian | skeleton; kosong menjelaskan cakupan; gagal + coba lagi; cache dengan umur |
| 10 | Label periode | "30 hari" di beberapa tempat | "terealisasi token aktif 30 hari (histori penuh)" + nilai posisi terbuka; tidak menulis "profit 30 hari" |

## Question
1. Daftar di atas lengkap? Apa lagi yang kamu lihat salah/beda dari arahanmu (termasuk 5 koreksi kecil 0240: likuiditas "pool terbesar", mint "tidak berlaku" di EVM, LULUS = daftar spesifik, tesis vs narasi 24 j, "Lainnya" bukan gudang rusak)?
2. Mohon gambar yang belum ada: Cek CA versi HP, Ringkasan (desktop+HP), Wallet (desktop+HP, termasuk lencana dua dimensi), Pantauan (desktop+HP). Tanpa gambar, saya bangun mengikuti aturan tertulismu dan gambar Cek CA desktop — setuju?
3. Urutan pembangunan usulan saya: (a) tema + navigasi 4 halaman + Cek CA, (b) Wallet + lencana dua dimensi, (c) Ringkasan + sinyal terbaru, (d) Pantauan (butuh backend). Setuju?
