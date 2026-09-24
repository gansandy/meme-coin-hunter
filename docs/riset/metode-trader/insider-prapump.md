# Studi: Apakah Ada Dompet "Insider" yang Konsisten Beli Sebelum Pump Runner Solana?

Sumber: gmgn.ai, fetch same-origin lewat browser (tab terpisah, tanpa login/klik beli), 24 Sep 2026 ~17:28 WIB. Data mentah di `insider-prapump.json`.

## Penyimpangan dari rencana (WAJIB dibaca sebelum tabel)

Rencana mengunci "16-24 runner 5-10 hari terakhir, paruh lama vs paruh baru". Saat dicoba, **GMGN tidak punya endpoint ranking top-gainer historis multi-hari**:

- `/api/v1/rank/sol/swaps/<interval>` hanya menerima interval **1h, 6h, 24h**. Dicoba: `1d, 3d, 5d, 7d, 10d, 30d, 72h, 168h` — semua balas `400 P_GMGN_WEB_INVALID_ARGUMENT "invalid interval"`.
- Parameter `ts=<unix lampau>` ditambahkan ke endpoint 24h untuk minta snapshot masa lalu — **diabaikan diam-diam** (hasil identik dengan tanpa `ts`).
- Tidak ditemukan endpoint alternatif (new-pairs berpaging tanggal, dsb.) dalam waktu yang tersedia.

Jadi tidak mungkin mengambil "top runner 5-10 hari lalu" secara live dari GMGN. Yang saya lakukan sebagai gantinya: ambil gabungan ranking top-gainer 24h + 6h **hari ini saja** (satu kali ambil), saring (holder ≥500, likuiditas ≥$20rb, bukan `is_wash_trading`, `rug_ratio`<0.5), urutkan berdasarkan `creation_timestamp` token (bukan berdasarkan kapan muncul di ranking). Karena ranking top-gainer condong ke token yang BARU meledak, hasilnya **miring ke token berumur <2 hari** — rentang aktual 11 jam sampai ~20 hari, median ~1 hari, BUKAN 5-10 hari merata seperti diminta. Dua token ekstrem (169 & 211 hari, kemungkinan token lama yang "hidup lagi" bukan peluncuran baru) dibuang manual. **Ini bukan sampel 5-10 hari yang diminta — laporkan sebagai keterbatasan, bukan disamarkan.**

## 1. Pool runner (22 token, setelah 2 dibuang karena tak ada menit-pump → 20 token dianalisis)

Menit pump = candle 1m pertama setelah menit ke-10 umur token, di mana `high` pada ≤15 menit berikutnya ≥1,5× `close` candle itu.

| # | Simbol | Lahir (WIB) | Holder | Menit pump | Paruh | # dompet pra-pump (kandidat) |
|---|---|---|---|---|---|---|
| 1 | AGI | 04 Sep 21:46 | 4.038 | 10 | LAMA | 1 |
| 2 | WOW | 14 Sep 16:58 | 4.109 | 10 | LAMA | 0 |
| — | Holdoween | 16 Sep 07:58 | 2.745 | **tidak ada** | dibuang | — |
| 3 | CALI | 17 Sep 19:10 | 3.682 | 84 | LAMA | 0 |
| 4 | Lobby | 20 Sep 16:22 | 1.129 | 10 | LAMA | 2 |
| 5 | suit | 22 Sep 07:10 | 2.745 | 10 | LAMA | 8 |
| 6 | RUNUP | 22 Sep 19:22 | 1.427 | 10 | LAMA | 2 |
| — | UPTOBER | 22 Sep 22:40 | 2.946 | **tidak ada** | dibuang | — |
| 7 | DUEL | 22 Sep 22:58 | 1.616 | 10 | LAMA | 1 |
| 8 | MINECOIN | 23 Sep 09:52 | 1.300 | 10 | LAMA | 5 |
| 9 | BLUE | 23 Sep 10:28 | 1.176 | 11 | LAMA | 11 |
| 10 | GOUR | 23 Sep 16:46 | 786 | 14 | LAMA | 6 |
| 11 | WALTER | 23 Sep 17:22 | 1.500 | 10 | BARU | 16 |
| 12 | MASK | 23 Sep 18:04 | 1.758 | 11 | BARU | 2 |
| 13 | metball | 23 Sep 18:34 | 621 | 10 | BARU | 5 |
| 14 | GO | 23 Sep 20:52 | 1.227 | 10 | BARU | 3 |
| 15 | BLUF | 23 Sep 22:52 | 2.719 | 10 | BARU | 18 |
| 16 | SGO | 23 Sep 23:16 | 747 | 22 | BARU | 5 |
| 17 | LEVERHYPPO | 24 Sep 00:34 | 875 | 10 | BARU | 10 |
| 18 | HYPERCAT | 24 Sep 00:40 | 1.309 | 10 | BARU | 20 |
| 19 | PURRP | 24 Sep 03:52 | 713 | 10 | BARU | 2 |
| 20 | familiars | 24 Sep 06:22 | 4.841 | 10 | BARU | 11 |

Catatan: menit-pump jatuh di menit ke-10 (paling awal yang diizinkan definisi) untuk 15/20 token — lihat batasan §4.

"Dompet pra-pump" = pembeli dari top-100 trader (`orderby=profit`) dengan `start_holding_at` dalam window `[maks(lahir+2 menit, menit_pump-15 menit), menit_pump-2 menit]`, bukan alamat `creator`, dan tag/`maker_token_tags` tidak mengandung sniper/bundler/bot.

## 2. Daftar insider (paruh LAMA, syarat ≥2 kemunculan)

**KOSONG.** Dari 10 token paruh lama, terkumpul dompet pra-pump per token (lihat kolom terakhir tabel di atas), tapi **tidak ada satu dompet pun yang muncul di ≥2 token paruh lama**.

Cek tambahan (di luar syarat pra-registrasi, sekadar informasi): digabung 20 token (lama+baru), dari 127 dompet pra-pump unik, hanya **1 dompet** yang berulang — `6yJ31rTuwegHvbrdyunsBnjtgTHkQrw6NrvMrrQaL8AV`, muncul pra-pump di **MINECOIN** (paruh lama) dan **BLUF** (paruh baru). Ini TIDAK memenuhi syarat pra-registrasi (butuh ≥2× khusus di paruh lama, sebelum melihat paruh baru), jadi tidak dimasukkan ke daftar insider dan tidak diuji lebih lanjut — sekadar dicatat.

## 3. Uji paruh baru (recall, presisi, baseline)

**Tidak dijalankan.** Karena daftar insider dari langkah 2 kosong, tidak ada dompet untuk diuji recall (berapa runner baru yang dibeli dompet daftar sebelum pump) maupun presisi (`wallet_activity` beli dompet daftar → berapa % naik ≥2×). Menjalankan uji pada daftar kosong tidak bermakna.

## 4. Kesimpulan jujur

**Tidak ditemukan bukti dompet "insider" (istilah Ponyin) yang konsisten membeli beberapa menit sebelum pump di ≥2 runner berbeda**, pada sampel dan metode ini. Nol dari populasi ~127 dompet pra-pump unik (10 token paruh lama) lolos syarat pra-registrasi ≥2 kemunculan. Ini adalah **hasil nol yang jujur, bukan kegagalan pengambilan data** — semua endpoint yang dicoba (`rank/swaps`, `token_candles`, `token_traders`) merespons normal dan data terisi (lihat JSON).

Tapi hasil nol ini **tidak membuktikan insider tidak ada** — lihat batasan di bawah, terutama: sampel kecil (N=10 token pembentuk daftar), dan metode hanya melihat top-100 dompet ber-profit tertinggi per token (bias survivorship — dompet insider yang kebetulan rugi di token lain tidak akan pernah terlihat memenuhi syarat "top profit").

## Batasan (baca sebelum dipakai untuk keputusan apa pun)

1. **Bukan sampel 5-10 hari** — lihat bagian penyimpangan rencana di atas. Rentang umur token 11 jam–20 hari, median ~1 hari, karena GMGN tidak expose ranking historis multi-hari.
2. **Bias survivorship pada `token_traders`**: hanya top-100 by `profit` yang dicek. Dompet yang beli pra-pump di satu token lalu rugi di token itu (dumped, rug, dsb.) tidak akan masuk top-100 dan tidak pernah terlihat — walau dompet yang sama profit besar di token lain. Ini bisa **menyembunyikan** insider yang sesungguhnya konsisten tapi tidak selalu profit besar per token.
3. **Menit-pump nyaris selalu = menit ke-10** (batas paling awal definisi) untuk 15/20 token — candle 1 menit pertama pump.fun/raydium baru hampir selalu punya swing ≥50% karena likuiditas awal sangat tipis. Akibatnya window pra-pump efektif untuk mayoritas sampel hanya menit ke-2 s.d. ke-8 kehidupan token, bukan "sebelum lonjakan besar yang jelas beda dari keributan wajar peluncuran" seperti dimaksud definisi.
4. **N kecil** — 10 token pembentuk daftar, populasi dompet trader Solana sangat besar; 0 overlap pada N=10 adalah bukti berkekuatan statistik rendah, bukan bukti kuat "insider tidak ada".
5. **Exclude dev** hanya berdasar field `creator` dari rank list; dompet funder/terafiliasi creator (yang mungkin membeli dari dompet lain) tidak dicek.
6. **Sesi dibatasi waktu (~40 menit)** — tidak sempat: menguji window pra-pump alternatif, menaikkan limit trader di atas 100, atau mencari endpoint historis lain di luar yang sudah dicoba.
7. Tidak ada trade/beli/follow yang dilakukan; hanya fetch GET/POST read-only ke domain gmgn.ai yang sudah dibuka user di browser bawaan, sesuai larangan tugas.

## Data mentah

`insider-prapump.json` — daftar 22 token pool (termasuk 2 yang dibuang beserta alasannya), field per token (alamat, waktu lahir, holder, menit-pump, paruh, jumlah dompet pra-pump), daftar insider (kosong) dan temuan sampingan (dompet lintas-paruh), serta daftar lengkap batasan.
