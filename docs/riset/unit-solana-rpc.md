# Unit Solana lewat RPC resmi — uji kelayakan papan VERIFIED

*Dijalankan 18/9/2026, 17.41.51 WIB di laptop · `src2/alat/uji-unit-solana.ts` · 10 signature · batas 40 permintaan, jeda 500 ms.*

## Apa yang diuji

Usul Astra (`astra/jawaban/STATUS-20260918-2.md`): sebelum menyatakan papan wallet Solana tidak mungkin
diverifikasi, **ukur dulu** berapa banyak unit yang bisa diambil dari akses yang SUDAH ada. Sumber signature
= `wb_tape` (tape pihak ketiga), pembacaan = `getTransaction` RPC resmi, dengan
`pre/postTokenBalances` → owner + mint + decimals + slot.

**Yang TIDAK dibuktikan halaman ini:** bahwa cost basis seluruh posisi bisa direkonstruksi. Satu transaksi yang
memberi unit hanya membuktikan satu transaksi. Papan **VERIFIED** Solana tetap kosong sampai cakupan
per-POSISI (bukan per-transaksi) terukur.

## Hasil

| vonis | n | arti |
|---|---|---|
| `unit_terverifikasi` | 10 | saldo token pemilik berubah dua arah → unit dagang NYATA terbaca |
| `transfer_saja` | 0 | perubahan SATU arah → transfer, **bukan** bukti dagang |
| `tanpa_delta` | 0 | tidak ada saldo token milik wallet itu yang berubah |
| `pruned` | 0 | riwayat node dipangkas / `null` → **unknown**, bukan "tidak ada unit" |
| `gagal` | 0 | galat RPC atau transaksi gagal on-chain |
| **total** | **10** | |

**Cakupan unit terverifikasi: 100 %** dari 10 signature.

### Batas sampel ini — baca SEBELUM memakai angkanya

1. **Umur sampel 3.0–3.0 jam.** Signature semuda ini **belum pernah
   berpeluang dipangkas**, jadi `pruned = 0` **bukan** bukti bahwa riwayat RPC cukup untuk
   posisi lama. Pertanyaan pruning baru terjawab oleh sampel berumur berminggu-minggu, dan itu belum diuji.
2. Pada jalan ini `gagal = 0`, tetapi jalan sebelumnya (12 signature, RPC publik) menemukan **2 kegagalan HTTP 429**.
   Artinya batas yang terukur di jalur ini adalah **kuota**, bukan ketersediaan — dua hal yang tidak boleh
   ditukar dalam kesimpulan. Untuk cakupan yang lebih besar, Helius/kunci berbayar akan mengubah angka ini.
3. Sampel diambil dari `wb_tape`, yang cakupannya sendiri **parsial**. Cakupan per-signature ≠ cakupan
   per-posisi ≠ cakupan per-wallet.

| signature | vonis | slot | delta unit | desimal | mint berubah | bentuk | catatan |
|---|---|---|---|---|---|---|---|
| `58ZiZUW74QS9zDw1…` | unit_terverifikasi | 448019659 | -1045260.232737 | 6 | 2 | swap | delta -1045260.232737 unit (6 desimal), 2 mint berubah |
| `2qjoXUWP9LYaysQy…` | unit_terverifikasi | 448019613 | -138758.20632524206 | 9 | 2 | swap | delta -138758.20632524206 unit (9 desimal), 2 mint berubah |
| `5cHkG9CRTanw1zyt…` | unit_terverifikasi | 448019555 | -3318874.736382 | 6 | 2 | swap | delta -3318874.736382 unit (6 desimal), 2 mint berubah |
| `3AFmex9Ma9cneA4n…` | unit_terverifikasi | 448019534 | 867730.068953932 | 9 | 2 | swap | delta 867730.068953932 unit (9 desimal), 2 mint berubah |
| `udPumZouacDrtwJK…` | unit_terverifikasi | 448019535 | -15421029.799861 | 6 | 2 | swap | delta -15421029.799861 unit (6 desimal), 2 mint berubah |
| `32xg48U61JRbzE89…` | unit_terverifikasi | 448019519 | -120766.13870499999 | 6 | 2 | swap | delta -120766.13870499999 unit (6 desimal), 2 mint berubah |
| `5viqGqtaEcen16B3…` | unit_terverifikasi | 448019496 | 87600.23818300001 | 6 | 2 | swap | delta 87600.23818300001 unit (6 desimal), 2 mint berubah |
| `4KTFsDMAYoDJ7dw3…` | unit_terverifikasi | 448019477 | -570969.9199999999 | 6 | 2 | swap | delta -570969.9199999999 unit (6 desimal), 2 mint berubah |
| `53Ew1D5KVEAJJrPo…` | unit_terverifikasi | 448019462 | 10372658.416901 | 6 | 2 | swap | delta 10372658.416901 unit (6 desimal), 2 mint berubah |
| `5ncieAVYYHcwsA6b…` | unit_terverifikasi | 448019452 | 1522690.084769 | 6 | 2 | swap | delta 1522690.084769 unit (6 desimal), 2 mint berubah |

## Aturan yang mengikat sesudah halaman ini

1. **Papan VERIFIED Solana tetap kosong** selama cakupan per-posisi belum memenuhi syarat. Papan kosong lebih
   jujur daripada peringkat yang sebagian unitnya ditebak.
2. **Papan ESTIMATED dibuat dengan namespace/versi TERPISAH** (bukan sekadar label tampilan) dan **TANPA jalur
   ke entry** — tidak ada kohort, tidak ada gerbang, tidak ada posisi yang boleh lahir darinya.
3. `pruned`/`gagal` dihitung sebagai **unknown**, tidak pernah sebagai nol dan tidak pernah dibuang dari
   penyebut.
