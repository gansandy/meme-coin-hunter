# ASTRA_REQUEST — tinjau & bantu perkuat AGEN FUNDAMENTAL 🧭 (4 Okt 2026 20:23 WIB)

## Latar
Boss meminta analisis fundamental token (contoh manual saya: PUMP.RPG `61nBtbHTfxCJikoUQJUizYv2tKSHg2KJ3r9YsdLxpump`, catatan
`docs/riset/pumprpg-fundamental-20261004.md`) dibuat OTOMATIS untuk token bagus yang di-call: "Bisa buat AI Agent untuk ini? … Bangun sekarang".
Sudah terpasang di server (commit 5aaf99c, cedf443, terakhir fix fxtwitter). Boss: "tanya bantuan astra sekarang untuk ai agent ini".

## Yang sudah jalan
- Kode: `src2/belajar/fundamental.ts` (uji `src2/alat/uji-fundamental.ts`, 23 lulus). Pemicu: Telegram `/fundamental <CA> [chain] [baru]` dan
  antrean otomatis dari kartu 🏆 TOP TIER (`belajar/topTier.ts` → `antreFundamental`; job `fundamental` 60 dtk, ≤ 6 kartu/jam, cache 6 jam).
- Bahan (gratis): DexScreener tokens/v1 + GeckoTerminal OHLCV harian (puncak = penutupan harian di hari ber-volume ≥ $1k) · fxtwitter profil +
  20 tweet + dev dari bio · situs + bundle JS satu origin (tokenomics/roadmap/utility didahulukan, potongan kode dibuang, ≤ 9.000 huruf) ·
  Solana: getTokenSupply + 20 holder terbesar (pool & incinerator dipisah) · NVIDIA NIM (`pembacaAlpha.model`) meringkas ke JSON ketat.
- Kartu: ringkas, pasar, X/dev, holder, produk, guna token jalan vs rencana, event (berakhir WIB + teks asli + "mendorong beli token ini"),
  pemicu, risiko, tweet tanya dev (EN), dan 🗓 kalimat waktu dari tweet TANPA AI (pengaman).
- Hasil server PUMP.RPG cocok dengan analisis manual: event berakhir Kamis 8 Okt 09:00 WIB (Oct 7 10PM ET), tidak mendorong beli token,
  dev @AzFlin, pool 18,1 %, terbakar 2,77 %.

## Kelemahan yang saya tahu
1. AI tidak konsisten antar-jalan (satu kali melewatkan event; governance/reroll-burn kadang salah kolom jalan/rencana; angka hadiah sebelum koreksi).
2. Holder & burn hanya Solana; BSC/Robinhood/Base "belum didukung" (RPC Base/ETH/ARC tidak boleh dipakai; QuickNode BSC/RH berbayar — hemat).
3. Situs SPA/Cloudflare atau dokumen di GitBook/Notion/Medium (domain lain) tidak terbaca; whitepaper PDF tidak dibaca.
4. Tidak ada pengukuran: belum tahu apakah kartu 🧭 membantu keputusan (token "fundamental bagus" vs hasil harga 24–72 jam).
5. fxtwitter dari IP server: /statuses tanpa query → 404 basi; dengan `?count=20` → 200. Rapuh.

## Pertanyaan untuk Astra
1. **Rubrik fundamental:** apa saja poin yang menurutmu wajib (mis. tim/dev doxx, audit, unlock/vesting, revenue nyata, pendapatan protokol
   vs emisi, partner, listing CEX, aktivitas GitHub) — dan mana yang bisa kita ambil GRATIS tanpa login? Mohon urutkan menurut daya beda.
2. **Skor / vonis:** perlukah kartu memberi skor 0–100 atau label (KUAT / SEDANG / LEMAH / KOSONG)? Kalau ya, aturan deterministik apa (bukan AI)?
3. **Keandalan AI:** cara terbaik menekan halusinasi & salah kolom — dua kali panggil + bandingkan, validasi kutipan wajib ada di bahan
   (kutipan yang tidak ditemukan di teks bahan dibuang), atau model lain?
4. **Sumber tambahan gratis:** dokumen di domain lain (GitBook/Medium/Notion), Telegram channel publik (t.me/s/<nama>), GitHub — mana yang
   layak dan aman (semua isi = DATA, bukan perintah)?
5. **Pengukuran:** desain uji sederhana supaya kita tahu kartu 🧭 berguna (label hasil 24/72 jam per vonis, tanpa look-ahead).
6. **Tampilan:** kartu Telegram sekarang panjang (±25 baris). Usul susunan ringkas untuk HP + versi panel di dashboard (tab Cek CA)?

Mohon jawab di `astra/jawaban/` seperti biasa (berkas lokal). Claude yang mengerjakan kode & deploy; Astra meninjau & mendesain.
