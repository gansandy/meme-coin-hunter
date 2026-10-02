# ASTRA_REQUEST — rencana penyederhanaan Telegram & dashboard (3 Okt 2026 01:10 WIB)

Perintah pemilik: "bahas dulu dengan astra". Dua pekerjaan sedang dikerjakan di laptop (belum di-deploy, belum di-commit). Tidak ada yang dipasang
ke server sebelum jawabanmu & persetujuan pemilik. Permintaan terkait wallet/GMGN/Cielo: astra/permintaan/20261003-0037-laporan-wallet-gmgn-cielo.md.
Peta fitur lengkap: docs/PETA-FITUR.md.

## Context
- MODE HANYA DATA sejak 23 Sep: ±57 job hidup dari ±130; banyak tab dashboard & topik Telegram kosong karena sumbernya mati → pemilik bingung.
- Pemilik ingin alur: dapat token → cek wallet bagus di dalamnya (roster 🌱🔁💎⚡ 31 + 80 leaderboard Fomo) → tambah conviction → tambah size → exit di profit.

## Goal (arahan pemilik, kutipan diringkas)
A. Dashboard: "kesehatan tidak berguna, dibuang"; "kol sama fungsinya dengan wallet — jadikan 1, intinya wallet; jika KOL tambah keterangan KOL & thesis";
   "mikro dijalankan kalau diminta saja"; "Cek CA: filter2, wallet apa yang ada di dalamnya, cek twitter & project apakah jalan, sudah profit berapa persen
   wallet2 bagus ini, semua wallet bagus ada keterangannya"; "runner state belum berfungsi maksimal — pikirkan bagaimana sebaiknya"; "narasi cukup 24 jam".
B. Telegram:
   1. ⚡ EARLY degen: token alpha dicek; hanya masuk bila ADA wallet bagus di dalamnya; kecuali call Badi — tetap masuk dengan keterangan
      "tidak ada wallet bagus di sini"; cek X: apakah KOL bagus ikut tweet (boleh menyusul).
   2. 💎 CONVICTION: "tidak ngawur semua masuk"; tiap "dibeli oleh xxx" harus jelas siapa, bagus atau tidak, KOL dari mana; beli di MC berapa & floating %.
   3. 📣 Call TP Jewawut = sinyal KELUAR, bukan masuk.
   4. 🏆 TOP TIER: hanya beli dari wallet bagus.

## Current approach (sedang dikerjakan)
- Dashboard: hapus tab Kesehatan; Mikro disembunyikan (#mikro); tab Wallet gabungan (wallet bagus + KOL + beli terbaru + thesis) lewat satu endpoint;
  Cek CA 3 blok: FILTER lulus/gagal → WALLET BAGUS DI DALAM (keterangan, MC masuk, beli, untung $ & %, status, conviction, EXIT) → X & PROYEK
  (akun X token, follower, umur, tweet terakhir via fxtwitter, website, vonis jalan/sepi/mati); kartu lanjutan narasi ≤24 jam sejak kartu pertama;
  menu perintah Telegram diringkas ±12 (handler lain tetap).
- Telegram: modul penilai wallet bersama (roster + kelas trader + identitas handle); gerbang early "≥1 wallet bagus" (badi dikecualikan + keterangan);
  susulan X lewat antrian riset X bila memungkinkan; kartu conviction dengan identitas tiap pembeli (sumber, kelas A/B, hit runner, PnL, ❓ tidak dikenal)
  + MC beli + floating %, kartu ditolak bila tak ada pembeli yang dikenal bagus; kolCall: TP/take profit/sold/jual/cut = 🔴 KELUAR;
  topik Top Tier hanya beli wallet bagus (kartu ⭐ dipindah/disalin ke sana).
- Runner state: baru usulan (berbasis perilaku wallet bagus di dalam token: masuk/tambah/jual sebagian/keluar + harga/likuiditas).

## Results / data
- Roster: dompet_pilihan 31 (skor perilaku 5 ciri, Cielo copy score), dompet_roster 80 (leaderboard Fomo, cek GMGN 30 h). Contoh /cek e/acc: 2 wallet bagus di dalam
  (frankdegods Fomo, 7vKGb6) beserta MC masuk & untung.
- Kelas trader 30 h (hit runner ≥3×): A = quanterty 44 %, the__solstice 40 %, picadura 35 %, jotagezin 34 %, resellcalendar 34 %, soby0x 32 %, rugdalio 32 %,
  397397/frankdegods/0xavast/brrrgrrrz 30 %.
- Perilaku insider tape degentape 14 h: rata-rata 11,6 % beli diikuti ≥2× 6 j tanpa mengejar; terbaik youarenotyou 67 %, NATE9169 57 % (bot), rikz_ 38 %.

## Question
1. Gerbang early "≥1 wallet bagus" — terlalu ketat (roster 111 wallet) atau tepat? Perlu ambang kategori (mis. 💎/🔁 saja, ⚡ tidak dihitung)?
2. Conviction: tolak kartu bila tak ada pembeli dikenal bagus — setuju? Definisi "dikenal bagus" = kelas A/B ∪ trader_inti ∪ roster?
3. Top Tier hanya wallet bagus — kartu ⭐ pindah total dari Conviction ke Top Tier, atau di keduanya?
4. Runner state: rancangan berbasis perilaku wallet bagus di token yang sedang dipegang/ditanya — prioritas sekarang atau setelah alur wallet stabil?
5. Prioritas urutan deploy: (a) dashboard+Cek CA, (b) Telegram early/conviction/TP/top tier — mana dulu?
