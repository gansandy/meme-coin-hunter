---
name: metode-trading-pemilik
description: "Poin penting dari semua prompt/artikel pemilik tentang cara trading yang harus dipakai bot (narasi, holder, support, exit volume, klan Fomo, wallet pemenang, rotasi kawanan, handle yang wajib dianalisis) — pemilik 17 Sep 2026: \"jangan lupa dan catat point pentingnya\""
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-17T09:48:05.025Z
---

Pemilik marah bila poin dari prompt/artikelnya terlupa. Riwayat kutipan lengkap urut waktu: `astra/permintaan/20260917-history-trading-pemilik.md` (repo). Ringkasan yang HARUS dipakai:

**Cara trading manual pemilik (klaim profit konsisten):** cek narasi → cek holder (naik) → beli di SUPPORT nyata (struktur: swing low, resistance→support, konsolidasi pra-impuls, volume node, VWAP/anchored VWAP, klaster beli, pantulan berulang, BOS/CHOCH; BUKAN "turun x % dari ATH") → jual saat sudah naik & volume berkurang; holder berkurang = semua exit. Averaging 1-1-2-4 di beberapa level support. "McLaren entry" = dasar rentang terkuat. KOL buy hanya pemicu; entry di retest ≤120 dtk, jangan kejar FOMO. Contoh WIF: beli tarikan pertama, jual di puncak sebelumnya (+50 %). Boleh banyak posisi TP 30 %.

**Sumber sinyal yang diminta dianalisis:** (1) **Clan Elit Global di Fomo** (aliansi; data `sumber_china` jenis alliance/event, skrip `src2/alat/klan-fomo.cjs`, riset KE `docs/riset/RANCANGAN-KLAN.md`): token yang dibeli bersama, token baru yang mayoritas mereka ambil, alamat & posisi mereka, side wallet (deteksi bila side wallet keluar). (2) **Handle Fomo wajib dianalisis cara kerjanya & dipakai:** unipcs, 0xcryptosaiyan, bjornXBT, Hands, itszerocap, AFoolOne (+ anggota klan ber-PnL tinggi); sebelumnya juga rugdalio, binkieee, frankdegods, corleonefnf, resellcalendar, picadura, solswizzle, degentodisciple, 0xAvast, quanterty, bluntz_capital. (3) **Wallet pemenang terbanyak** (bukan alamat pemilik): pelajari mengapa masuk di sana & keluar di mana (riset PW: pembeda = dip dalam & exit 2 irisan dekat puncak). (4) **Rotasi kawanan (STAMPEDE, Robinhood launchpad):** wallet jual A → beli B serempak, hitung wallet berbeda per 8 mnt, peringkat laju pertumbuhan; butuh kolektor seluruh-chain `rh_swap` (riset ST). (5) Semesta ±30 proyek bagus/hari (bukan ribuan alert), DexScreener trending bersih, X/narasi (RSS Nitter x_sebut). (6) **Lord Jewawut (X: lordjewawut)** = sumber utama pemilik: profit dari PONS, OPTIMUS (rencana 10 Sep serokan kedua mcap 3,5m–2m → 3× 17 Sep), ARGUS (entry pemilik 17 Sep); klaim pemilik "tidak pernah rug, profit selalu besar" → rekam jejak diverifikasi di docs/riset/rekam-jejak-jewawut.md, posting baru → kartu 📣 JEWAWUT + tesis_ledger + watchlist TS. (7) Tools: TradingView MCP tidak perlu kecuali ada OHLCV DEX 1 mnt; Bitquery kredit habis; Cove/GMGN untuk manual.

**Arus wallet (17 Sep malam, kasus ARGUS):** JANGAN pakai jendela kumulatif mundur 1/3/6/24 j untuk menilai balik arah — angkanya didominasi penjualan lama dan tidak pernah berbalik positif. Pakai BIN non-tumpang-tindih 5/15 mnt & per jam (beli, jual, netto, pembeli/penjual unik, jual ≥$1k) dan KEMIRINGANNYA: penjual besar mengering (5→2→0), netto bin terakhir positif, pembeli unik naik, top-20 menambah — template OPTIMUS (RH, 17 Sep 08:00 UTC, 3,25×/1 j) muncul 1–3 j sebelum naik. Kapitulasi = netto negatif panjang + pembeli baru banyak + pemegang besar menambah + LP utuh; itu sinyal ENTRY menurut pemilik, bukan alasan menolak.

**Yang ditolak pemilik:** jasa/kelas/SaaS (hanya profit trading dari $40); alamat wallet pribadinya tidak diberikan; "semua gagal" tidak diterima → banting setir ke cara di atas.

**How to apply:** setiap riset/varian baru harus memetakan diri ke poin di atas; sebelum menyimpulkan "tidak ada edge", pastikan cara pemilik & sumber (1)–(4) sudah diuji sebagai satu kesatuan. Terkait: [[profit-v1-progres]], [[astra-partner]], [[mclaren-entry]], [[alur-trenching-user]].
