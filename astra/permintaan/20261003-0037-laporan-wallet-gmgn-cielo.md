# ASTRA_REQUEST — laporkan ke pemilik SEBELUM ada perubahan lagi: penilaian wallet (GMGN vs Cielo) + semua perubahan 2 Okt (3 Okt 2026 00:37 WIB)

Perintah pemilik: "fitur yang barusan dibetulkan itu soal wallet dan perbandingan dengan gmgn cielo, coba minta astra bantu laporkan dulu
ke saya sebelum buat perubahan … semua ya termasuk perubahan yang baru2 di telegram".
Semua uang nyata MATI (MODE HANYA DATA). Tidak ada perubahan baru sampai pemilik membaca laporanmu.

## Yang diminta darimu (Astra)
1. Laporan ringkas untuk pemilik (bahasa Indonesia, tanpa singkatan): apa yang berubah, apakah benar, risikonya, dan saranmu.
2. Periksa angka di bawah: mana yang bisa dipercaya, mana yang perlu diuji ulang.
3. Sarankan SATU cara baku menilai wallet (sumber angka mana yang dipakai, ambang apa).

## Perubahan 2 Okt 2026 (semua sudah terpasang di server)
| Commit | Perubahan | Efek ke Telegram/dashboard |
|---|---|---|
| 2e940ae, 096ef81 | Gerbang untung nyata dompet (dompet_pnl, migrasi 161–162): ALPHA/INSIDER/pembeli-dasar dipakai hanya bila untung 30 h GMGN API > 0 & ≥15 % modal; jual >2,5× modal = API menggelembung → ditolak | kartu 🧬 DOMPET ALPHA & baris 🐋 conviction lebih sedikit |
| 396887b | Wallet pilihan (kv dompet_pilihan): BSC/RH didengar pemantau FW (QuickNode), Solana didahulukan di jalur cepat | kartu baru ⭐ PILIHAN BOSS di topik Conviction |
| e975b70, 3762332 | Conviction hanya trader utama: trader_inti F4 (36) + kolIkut + kelas A otomatis (hit runner ≥3× 30 h ≥30 %, n≥10; job trader-kelas 6 jam). Konfluensi = ≥2 trader utama dalam 6 jam; inti = menambah / bersama trader utama lain | kartu conviction KOL jauh lebih sedikit |
| 0d162b3, d57600c, a356d46 | Kinerja: indeks dt_tape(ts), cache pembeli-dasar, buku-call-hasil hanya non-wallet 10 hari + indeks, INDEXED BY idx_buku_call_ca | event loop & WhatsApp lebih stabil |
| a102550, aaee003 | /cek <CA>: blok "⭐ Wallet bagus di dalam" (roster dompet_pilihan 31 + dompet_roster 80) vs top trader/holder GMGN: MC masuk, beli, untung, status, conviction, EXIT | balasan /cek |
| ea82b2c | Wallet Fomo: bukti cocok-ukuran (tanpa event Swap — relayer Fomo kirim token lewat transfer) dinilai kuat bila ukuran 0,7–1,3×, ≤3 mnt sebelum alert, simbol cocok; dipercaya bila ≥3 | status wallet dashboard: dipercaya 218→226, lemah 690→666 |

## Temuan perbandingan sumber (perlu pendapatmu)
- **GMGN API wallet_stats period=30d menggelembung**: 0x6d8ac7… API +$1,29 jt (jual $1,6 jt vs modal $216 rb); halaman GMGN BSC 30D sama +$1,29 jt
  tetapi +$1,57 jt dari SATU token (MarsCoin), sisanya rugi; di Robinhood wallet sama −$107,7 rb 30 h / −$175,6 rb all. Pemilik menilainya "terbusuk".
- **Judul halaman GMGN "30D Realized Profit" = angka tab 7D** (bukan 30D) → sempat saya pakai keliru.
- Yang andal: GMGN profit_stat/30d dari tab 30d (realized, unrealized, avg_holding_period, pnl_detail: winrate + sebaran <−50 %/−50–0/0–2×/2–5×/>5×,
  entry MC 3 kelompok, transfer_in) + Recent PnL per token (untung tanpa token terbaik).
- **Cielo** (app.cielo.finance/profile/<w>): copy_trade_score 0–100 (edge, consistency, copyability, risk), label (copy_fit/fast_scalper/moderate/low),
  activity_pattern (human/automated), median hold, top_token_share, profitable_weeks, entry MC median. Contoh: BvovJe 84 copy_fit (tapi "automated"),
  hexiecs 82, DAEd 72, oznek 59, panic 11, cented 7.
- Perilaku insider dari tape degentape 14 hari (160 rb beli, rata-rata 11,6 % diikuti ≥2× dalam 6 jam tanpa mengejar): youarenotyou 67 %, NATE9169 57 %
  (n 1.073, bot), rikz_ 38 %, cented 35 %, drkwyd 40 %. Lolos GMGN & manusia: OinkersRUs, drkwyd, bigwarzeth, alphaprophet.
- Leaderboard Fomo: kol_fomo.wallet = alamat setoran (buy 0); wallet trading asli di fomo_wallet. 227 wallet-chain dicek → 81 lolos (untung cair & total
  positif, aktif ≤7 h) → kv dompet_roster 80.

## Pertanyaan
1. Sumber baku penilaian wallet: GMGN tab 30d + sebaran token, Cielo copy score, atau gabungan? Ambang yang kau sarankan?
2. Aturan cocok-ukuran ≥3 bukti → dipercaya: cukup aman atau terlalu longgar?
3. Conviction "≥2 trader utama dalam 6 jam": masuk akal atau perlu diuji dulu dengan data kartu lama?
4. Kategori 🌱 early (kebiasaan beli ≤2 jam sejak buka & MC ≤$500 rb), 🔁 repeat (untung tidak bergantung 1 token), 💎 conviction (pegang ≥24 j,
   rugi besar ≤10 %), ⚡ flip — definisinya sudah benar?
