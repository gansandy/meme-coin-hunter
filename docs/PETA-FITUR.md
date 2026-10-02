# PETA FITUR MEME COIN HUNTER (diperbarui 3 Okt 2026, 03:50 WIB)

Diminta pemilik: "tools yang dimiliki sangat banyak tapi jadinya bingung … petakan semua termasuk yang baru di Telegram, pilih yang benar-benar
berguna, sederhanakan". Status job dari server (MODE HANYA DATA sejak 23 Sep): ±57 job hidup (hanyaData.jobIzin), ±79 job MATI tapi sebagian
tab/kartunya masih ada. Versi 00:50 WIB berisi usul; versi ini mencatat KEPUTUSAN yang sudah dipasang 3 Okt (belum di-deploy ke server).

## 0. Keputusan 3 Okt 2026 (boss + peninjau Astra)
1. **Wallet dinilai PER CHAIN** ("ya sesuai chainnya lah"): hasil Solana TIDAK diwariskan ke Robinhood/BSC. **Token transfer masuk tidak dihitung**
   ("dianggap tidak ada"). Satu sumber kualitas = `src2/belajar/nilaiDompetChain.ts`, metode **BELI-SENDIRI-2** (tabel `dompet_nilai_chain`,
   migrasi 166, job `nilai-dompet-chain` tiap 120 dtk, segarkan 24 jam, kedaluwarsa 48 jam). Vonis: ✅ UNTUNG (= wallet bagus) · 🎯 UNTUNG 1 TOKEN
   (bergantung satu token) · ⏳ BELUM JUAL UNTUNG · 📉 RUGI · ❔ DATA KURANG · ❔ BELUM DINILAI. Pengecualian pemilik (pilihan boss, kolIkut,
   topTier.tambahan) tetap bagus dengan vonisnya ditampilkan.
2. **Kelas A/B, trader inti F4, rapor alert, PnL 30 hari GMGN = statistik saja**, bukan bukti kualitas/profit (peninjau Astra). Veto `dompet_pnl`
   dibuang dari walletBagus & penilai Telegram; PnL 30h hanya ditampilkan sebagai data.
3. **Data kosong = "belum diketahui"**, bukan nol dan bukan "tidak ada"; kegagalan sumber (DexScreener/GMGN) terlihat di /cek & dashboard.
4. **Satu fungsi posisi** (`penilaiWalletTelegram.posisiDompetDiToken`) untuk kartu Telegram & /cek: modal = `history_bought_cost`, status
   pegang / sebagian / keluar / tak-tahu (ambang debu: sisa ≤ 1 % unit dibeli atau < $1 = keluar), floating hanya bila masih pegang.
   **Jual sebagian ≠ keluar**; status tak-tahu tidak dihitung pegang dan tidak menambah conviction.
5. **Satu tempat utama per kejadian**: 🏆 Top Tier = beli wallet berkualitas (hanya wallet bagus); 💎 Conviction = hanya perubahan bermakna, tiap
   pembeli jelas siapa (via feed/X/Fomo), bagus atau tidak (vonis per chain + angka), beli di MC berapa, modal, floating ("tidak ngawur semua masuk");
   ⚡ Early hanya bila ada wallet bagus (Badi tetap, dengan keterangan "tidak ada wallet bagus di sini"); **TP Jewawut = sinyal keluar**.

## A. Dashboard (src2/dashboard/public/index.html)
| Tab | Isi | Status 3 Okt |
|---|---|---|
| 🏠 Utama | Cek CA, kartu terbaru, alert KOL, saran narasi, sinyal 24 j | SISA; tabel kosong membedakan "tidak ada kejadian" dari "job tidak berjalan (MODE HANYA DATA)" |
| Keputusan, ⚡ Early Call, Posisi & Varian | keputusan gerbang, lajur early, paper/live | masih tampil; job sumbernya MATI → teks kosong menyebut job tidak berjalan |
| 🔎 Cek CA | 🧪 Filter → ⭐ wallet bagus di dalam → 𝕏 & proyek → thesis/caller; rincian lama dilipat | SISA. Kontrak SEBAGIAN bila sub-cek belum terbaca; mint/freeze EVM "tidak dicek"; LP kosong = null; status tiap sumber; 404 chain manual / 502 sumber gagal; "terdeteksi: <chain>". Blok ⭐: kolom **Kualitas di <chain>** (lencana vonis + angka nyata + umur data), status · floating, chip filter kualitas, ringkasan "N masih memegang · M perlu pembaruan" |
| 👛 Wallet | **KOL digabung ke Wallet** (satu roster: pilihan boss ∪ roster Fomo ∪ wallet KOL dipercaya; KOL = wallet + keterangan + thesis) | SISA. Filter bagus/KOL/semua × chain × **kualitas**; kolom Kualitas (per chain) dengan lencana (✅ hijau · 🎯/⏳ amber · 📉 merah · ❔ abu), kartu "Sudah dinilai"; rincian wallet memuat vonis + alasan. Rincian wallet Fomo lama & Wallet Memory (beku) di bagian lipat |
| 🧠 Alpha | narasi, konfluensi, tema, caller | SISA |
| 🏃 Watchlist Runner | runner state machine | DISEMBUNYIKAN (runner-watch MATI), buka lewat `#runner` |
| 🔬 Mikro | struktur per menit token | **Atas permintaan**: tombol tersembunyi, buka lewat `#mikro`; kolektor hanya dijalankan bila diminta |
| 🐋 KOL Fomo | — | **DIBUANG sebagai tab** (isinya di 👛 Wallet) |
| 🩺 Kesehatan | — | **DIBUANG**; lencana kepala kini "Hanya data" (dari `/api/v2/ringkasan.hanyaData`) dan lampu = detak job |

API terkait: `GET /api/v2/wallet/gabung?filter=bagus|kol|semua&chain=` (cache 5 mnt) — tiap wallet membawa `penilaian` {vonis, bagus, kedaluwarsa,
dicekPada, metode, label, angka, alasan, gagalTerakhir}; `ringkas.punyaVonis`, `ringkas.perVonis`, `ringkas.kedaluwarsa`.
`GET /api/v2/wallet/gabung/:chain/:wallet` (rincian + penilaian). `GET /api/v2/config` = daftar izin (`configAman`, tanpa kunci/RPC/alamat).

## B. Telegram — topik grup (notifyPipa)
| Topik | Kartu yang HIDUP | Catatan 3 Okt |
|---|---|---|
| 💎 CONVICTION | 💥 NARASI MELEDAK, 𝕏 RISET X, 💎 CONVICTION KOL (≥2 trader utama 6 j / menambah), ⭐ PILIHAN BOSS, 🧬 DOMPET ALPHA, 💸 X MONEY | per pembeli: identitas (feed, X, Fomo), vonis per chain + angka, MC beli, modal, floating, status; "sebagian dijual (bukan keluar)" |
| 🏆 TOP TIER | 🏆 TOP TIER | hanya beli wallet bagus (vonis UNTUNG di chain itu / pilihan boss); baris "kualitas <chain>: …" |
| ⚡ EARLY | ⚡ EARLY, 🚫 JANGAN ENTRY, ⚡ ENTRY ✅, 📲 CALL NOID (WA) | hanya bila ada wallet bagus; Badi tetap dengan "tidak ada wallet bagus di sini" |
| 🔬 DEEP ANALYSIS | ⚡ KATALIS, 🔬 RISET FUNDAMENTAL | — |
| 🔎 RISET | 📣 CALL @handle (Jewawut dkk) | TP Jewawut = sinyal keluar |
| 🧭 RUNNER STATE | 🧭 ARUS DOMPET | nilai: masih dibaca? |
| 🛰 ALPHA, ✅ CEK STANDAR, 🏃 RUNNER DETECTION, 📐 READY ENTRY | — (job `pipa` MATI) | arsipkan topik |

**Log kartu** (`belajar/kartuLog.ts`, tabel `kartu_log` migrasi 167): setiap kartu `notifyPipa`/`notifySinyal` dicatat sesudah dikirim (jenis, aksi
beli/jual sebagian/keluar/ambigu, CA, chain), dipangkas > 14 hari; dibaca lewat `GET /api/v2/kartu?jenis=&chain=&ca=&aksi=` (berindeks). Gagal
tulis tidak menggagalkan kirim; `HUNTER_KARTU_LOG=0` mematikan.

Chat kedua (notifySinyal) & chat utama: ±25 jenis kartu lama (KONFLUENSI, PT, F4R, THESIS, leak.me, ABSORPSI, KOLplus, KAPITULASI, EDGE, ELIT/KLAN,
MP, BD, BP, TS, SECOND WAVE, SEMESTA, ARC, RENCANA, TESIS, WALLET ROI, SCALP, posisi paper) — hampir semua jobnya MATI. Kode diarsipkan dari menu,
tidak dihapus (data tetap).

## C. Perintah Telegram
Menu ±12: /cek, /kartu, /conviction, /kol, /rapor, /wallet, /fomowallet, /laporan, /jobs, /uji20, /bdy, /live (+ live_on/off/cek hanya pemilik).
- `/cek <CA>`: blok ⭐ wallet bagus — tiap wallet dua baris: identitas & posisi (MC masuk, modal, kini, %, floating, status) lalu
  `kualitas <chain>: <vonis + angka> · data <umur>` (atau "❔ belum dinilai di <chain>" / "belum ternilai"); ringkasan "N masih memegang · M perlu
  pembaruan"; data wallet GMGN gagal = "❔ belum diketahui", bukan "tidak ada".
- `/wallet`: label vonis BELI-SENDIRI-2 per chain menggantikan PnL 30h sebagai ukuran kualitas.

## D. Yang masih harus dikerjakan / diputuskan
- **Server**: tambahkan `"nilai-dompet-chain"` ke `hanyaData.jobIzin` di config server; sebelum job berjalan, roster bagus praktis hanya pilihan boss
  (early/topTier/conviction lolos lewat pilihan boss, kolIkut, atau Badi). Deploy migrasi 166 & 167 dengan pra-uji `ujimig.cjs`.
- Sumber kualitas kedua masih ada: `bukuPraPump.ts` memakai `lolosPnl` (dompet_pnl) untuk kelas ALPHA/INSIDER — belum diganti karena wallet ALPHA
  belum masuk kandidat penilai.
- Gerbang LP (`keputusan/gerbang/keamanan.ts`, `distribusi.ts`) kini tidak menolak token yang data LP-nya kosong (null, bukan 0 %).
- Tingkat fomo_wallet baru `cocok` (cocok ukuran saja) tidak lagi "dipercaya" → wallet itu tidak dipantau sampai ada ≥ 2 bukti on-chain.
