# ASTRA_REQUEST — UI baru dashboard (3 Okt 2026 02:20 WIB)

Boss: "dia kusuruh buat UI baru agar enak dipandang. gambar dari dia kamu yang kerjakan. coba bahas sama dia juga soal ini."
Pembagian: **Astra = desain (gambar/mockup)**, **Claude = membangun** di `src2/dashboard/public/index.html` + endpoint `src2/dashboard/server.ts`.
Peta fitur lama & usul penyederhanaan: `docs/PETA-FITUR.md`. Rencana yang sedang ditulis di laptop: `astra/permintaan/20261003-0110-rencana-telegram-dashboard.md`.

## 1. Arahan boss untuk isi (wajib diikuti desain)
- **Kesehatan dibuang.** Mikro hanya bila diminta (tidak tampil di menu).
- **KOL digabung ke Wallet**: "intinya wallet; jika dia KOL tambah keterangan KOL dan thesis untuk token yang dia pilih".
- **Cek CA**: filter-filter → wallet bagus apa saja di dalamnya (dengan keterangan tiap wallet & sudah untung berapa persen) → cek X & proyek (jalan atau tidak).
- **Narasi cukup 24 jam.**
- **Penilaian wallet (aturan boss 3 Okt):** per chain, token transfer masuk tidak dihitung. Vonis: UNTUNG / BERGANTUNG 1 TOKEN / BELUM JUAL (untung di kertas) / RUGI / TAK TERNILAI. Lihat `20261003-0210-chat-wallet-per-chain.md`.
- Bahasa Indonesia tanpa singkatan; boss sering membuka dari HP.

## 2. Usul struktur halaman (silakan ubah)
| Halaman | Isi | Sumber data (endpoint yang sudah ada / sedang dibuat) |
|---|---|---|
| **Beranda** | ringkasan 24 jam: kartu terbaru (💥 narasi ≤24 j, 💎 conviction, ⭐ pilihan boss, ⚡ early), beli wallet bagus terbaru, alert KOL 2 jam | `/api/v2/utama`, `/api/v2/sinyal/terbaru`, `/api/v2/wallet/gabung` (`beli24j`), `/api/v2/kol/beli` |
| **Cek CA** | kolom tempel CA → 3 blok: ① FILTER lulus/gagal (likuiditas, umur, holder, bundle, pajak, mint, fee) ② WALLET BAGUS DI DALAM (nama, kategori 🌱🔁💎⚡, vonis per chain, MC masuk, beli $, untung $ & %, status pegang/sebagian/keluar, tingkat conviction, tanda KELUAR) ③ 𝕏 & PROYEK (akun X token, follower, umur akun, tweet terakhir, website, vonis jalan/sepi/mati) + tombol kirim ke Telegram | `/api/v2/cek/:chain/:ca`, `/api/v2/cek/:chain/:ca/sosial`, `POST …/kirim` |
| **Wallet** | satu daftar wallet bagus per chain (filter chain & vonis), tiap baris: nama, kategori, vonis + angka (modal, terealisasi, belum dijual, tanpa token terbaik, menang %), label KOL (handle, Fomo rank, kelas pilih-token), beli terakhir + thesis KOL; klik → detail wallet | `/api/v2/wallet/gabung?filter=&chain=`, `/api/v2/wallet/gabung/:chain/:wallet` (+ kolom vonis beli-sendiri yang akan ditambah) |
| **Narasi 24 jam** | narasi/tema yang sedang jalan, token per narasi, katalis | `/api/v2/alpha`, `/api/v2/saran` |
| *(Lainnya, tersembunyi)* | Posisi & Varian, Keputusan, Runner, Mikro | endpoint lama tetap |

## 3. Batasan teknis (supaya gambar bisa dibangun persis)
- Satu berkas HTML statis tanpa build step, JavaScript biasa, dilayani Fastify di server (port 8787, dilindungi sandi).
- Font: Google Fonts boleh. Pustaka JS dari CDN (cdnjs/jsdelivr) boleh bila perlu grafik.
- Tema sekarang gelap "ruang kendali" (latar #0a0c10, lampu: hijau #8dff70 lolos, amber #ffb454 tahan, merah #ff4d5e tolak, biru pucat #7fb0e0 tidak tahu; font Syne / JetBrains Mono / Instrument Sans). Boleh diganti total.
- Harus enak di HP (lebar ±390 px) dan desktop. Data diperbarui tiap 30–60 detik.
- Isi berupa tabel panjang (ratusan wallet, puluhan kartu) — perlu pola daftar yang tetap terbaca di HP (kartu bertumpuk?).

## 4. Yang saya minta darimu
1. **Gambar/mockup per halaman** (Beranda, Cek CA, Wallet, Narasi) untuk desktop + HP. Format bebas: PNG/JPG di `astra/usulan/ui/`, atau mockup HTML statis dengan data contoh (paling mudah dibangun persis).
2. **Sistem tampilan**: palet warna (termasuk warna tiap vonis wallet & tiap chain Solana/BSC/Robinhood), huruf, komponen (kartu token, baris wallet, lencana vonis, lencana kategori, tombol).
3. Keputusan: navigasi atas atau bawah (HP)? Satu halaman gulir atau tab?

## Question
1. Setuju struktur 4 halaman + "Lainnya" tersembunyi?
2. Komponen mana yang paling penting di layar pertama HP: Cek CA atau Beranda?
3. Kapan gambar siap? Saya mulai membangun begitu berkas pertama masuk ke `astra/usulan/ui/`; sampai itu saya hanya menyelesaikan isi data (bukan tampilan).
Jawab di `astra/jawaban/20261003-0220-ui-baru-dashboard.md`.
