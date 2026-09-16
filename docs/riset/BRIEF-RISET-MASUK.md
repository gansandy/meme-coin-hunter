# Brief riset: cara ambil posisi yang untung bersih setelah fee (17 Sep 2026)

Direktur: Fable 5.1. Pelaksana: agen Opus, satu per keluarga. Tujuan proyek: **profit nyata dengan modal $40 di Solana**
(Robinhood/Arc menyusul bila ada yang lolos). Bukan mencari cerita, tapi aturan masuk/keluar yang lolos uji ketat.

## Yang sudah diketahui (jangan diulang)
- Ikut alert KOL copyfomo secara umum RUGI setelah fee (14 hari: Solana −$1.218/1.703 alert, RH −$2.585/2.464 pada $8).
- Aturan F4S/F4R rugi di kedua paruh. Momentum Arc, gelombang kedua (jatuh 70–90 %), pullback/breakout/higher-low: rugi semua.
- Satu-satunya yang lolos: alert rugdalio di Solana (n 48, $40: +$619, tanpa terbaik +$497, exit SL35 TP150/50 tr45 ts240).
- Pada $8 biaya tetap ≈ 10 %/posisi → semua uji memakai modal $40 (dan $10 sebagai pembanding sizing 25 %).

## Dataset (HANYA BACA)
`BT_DB` = `C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db`
Ekspor 15 hari dari server (16–17 Sep 2026). Tabel: `kol_alert` (alert copyfomo: pada, handle, arah beli/jual, chain, ca, size_usd,
harga, mcap_usd, umur_menit, perilaku_json), `tokens` (id, chain, address, pair_created_at, …), `token_snapshots` (token_id, ts,
price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count; ±70 dtk untuk token ber-alert), `mikro_token` (per menit: harga,
liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual, … untuk token panas), `wb_tape` (tape wallet Solana whobought: ts_ms, wallet,
handle, token_address, side, usd), `rh_tape` (tape wallet Robinhood: ts_ms, wallet, handle, token, side, usd, mcap), `fomo_wallet`
(wallet ↔ handle), `positions` + `kv varian_posisi_*` (paper kita), `kv trader_inti`, `arc_pool` (fee_ppm!), `arc_pool_5m`,
`arc_trader`, `skor_rug`, `caller_post` (grup alpha). KINI = MAX(pada) di kol_alert (jangan pakai Date.now()).

## Mesin uji WAJIB: `src2/alat/lib-bt.ts`
`loadAlerts`, `loadJalur`, `indeksMasuk`, `simulasi`/`simulasiLengkap`, `ujiKeluarga(titik, {modal, jeda, kini, hari})`, `evaluasi`,
`GRID_EXIT`, `ringkasEv`. Contoh: `src2/alat/bt-contoh.ts`. Jalankan: `BT_DB=<path> npx tsx src2/alat/bt-<keluarga>.ts`.
Jangan mengubah lib-bt; kalau menemukan bug, laporkan di hasil. Boleh menambah exit khusus (mis. "jual saat trader jual") dengan
menulis simulasi sendiri, tetapi evaluasinya tetap lewat `evaluasi()` supaya sebanding.

## Aturan kejujuran (pelanggaran = hasil tidak dihitung)
1. Tanpa look-ahead: sinyal hanya memakai data yang ada sebelum/saat waktu masuk; harga masuk = snapshot pertama ≥ waktu sinyal + 45 dtk.
2. Fee nyata (lib), slippage 1,5 %, SL terisi di harga terburuk.
3. Lolos = tanpa posisi terbaik > 0, kedua paruh > 0 (n ≥ 8 tiap paruh), ≥ 3/4 exit tetangga > 0, satu hari ≤ 60 % untung, n ≥ 30.
4. Laporkan yang GAGAL juga, dengan angkanya. Jangan memilih exit terbaik lalu menyembunyikan bahwa 95 % kombinasi rugi.
5. Setiap klaim harus bisa diulang: tulis skrip `src2/alat/bt-<keluarga>.ts` (typecheck lolos) dan cantumkan perintah menjalankannya.

## Keluarga (satu agen per keluarga)
A. **Trader × kondisi**: per handle (≥ 30 alert) × umur token, MC, ukuran beli, alert ke-n token, konfluensi, jam hari; juga
   exit "ikut jual trader" (jual saat kol_alert arah jual dari handle yang sama, dengan/ tanpa SL).
B. **Konfluensi & atensi**: ≥ 2/3 handle berbeda dalam 5/10/30 mnt; kecepatan alert per token per jam; caller_post grup alpha
   sebelum alert copyfomo; urutan (masuk pada pembeli ke-2 vs ke-3).
C. **Struktur on-chain sesudah atensi**: dari token_snapshots & mikro_token — likuiditas naik, holder naik, rasio beli/jual per
   menit, absorpsi (harga tertahan saat jual besar), volume vs likuiditas; masuk N menit sesudah alert bila struktur memenuhi syarat.
D. **Tape wallet lebih awal**: wb_tape/rh_tape — jeda tape → alert copyfomo untuk wallet yang sama; masuk pada beli tape (bukan
   alert); edge per wallet (uji ketat sama); wallet yang belinya mendahului alert ≥ 60 dtk.
E. **Rekayasa exit & sizing** pada 3 titik masuk terbaik yang sudah diketahui (rugdalio Solana + 2 kandidat lain dari keluarga A–D):
   tangga 25/25/25/25, trailing bertingkat, jual saat alert jual trader, re-entry sesudah TP; simulasi saldo dari $40 dengan 25 %/50 %
   per posisi urut waktu (titik terendah, rugi beruntun).
F. **Arc radar**: arc_pool_5m + arc_pool.fee_ppm (hanya pool fee ≤ 1 %): breakout tinggi jam pertama, pullback, beli wallet
   terpantau (arc_trader detail_json per jendela); jujur bila datanya terlalu pendek.

## Keluaran per agen
- `docs/riset/hasil-<huruf>.md` (Indonesia): ringkasan 1 paragraf, tabel kandidat (nama, aturan masuk PERSIS, exit, n, menang %,
  total $, tanpa terbaik $, paruh 1/2 $, tetangga, hari terbesar %, DD $, tanpa fee $, LOLOS/GAGAL + alasan), pelajaran, bug lib.
- `docs/riset/hasil-<huruf>.json`: array kandidat dengan field yang sama (angka mentah) — dipakai agen verifikasi.
- Jangan menyentuh server (tidak ada ssh), jangan mengubah config/kode bot, jangan commit. Waktu: selesaikan dalam ±40 menit.
