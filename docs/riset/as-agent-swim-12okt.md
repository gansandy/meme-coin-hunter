# [as] agent swim — 3 menit pertama (12 Okt 2026, permintaan boss)

CA `EHEwCZMPYY4JabgvKBTfro66NTR6QQJZ79594XP2pump` · lahir 03:37:50 WIB · sumber: Helius `getTransactionsForAddress` (8.000 tx pertama =
±174 dtk pertama, 848 wallet unik). Angka SOL = perubahan saldo SOL wallet itu sendiri (relayer/penanda tangan lain → bisa 0 / bias).

## Dev + bundle (blok 0)
- Dev (penanda tangan tx pembuatan): `HLQquu2TDoSvKcjR2UxHV3PqyQMm4kduJoa2U9xewgWr` — beli 429 jt di blok 0, jual HABIS dalam 14 tx
  pada detik 2–11 → **+56,7 SOL**. Inilah crash dari ~43K ke ~10K.
- 9 wallet lain beli di blok yang SAMA dengan pembuatan token (bundle), semua jual habis ≤ 92 dtk:
  `F3TRaL8eztKtXC96xeSmmtFq7szYrG36XY3b27HRBA9M` (+4,4 SOL), `3uHwUamFxgPBDW1qjXPrtR6g5qSZdywxqPhGE5p2A5Tq` (+2,4),
  `ECbDPBRCEAWcewgVw9DDqeAuRZKx2NTQhtS5aTCEgH8n` (+1,8), `3A2pPzjztc92fdfbi7Xx9zeb692KGsMjUybeJjuvx5TB`, `C4HAh7otTsBB4boLyGb3vWhswzk5FrwnYZY8Bkfjfo7z`,
  `A9X9AgTwXACgp9UbdjhUPyq15rFPdDBzkD3NHu6YzkdV`, `GGBJfSLF9xVjHsQcVJhVjrqogCEsUEQXxNeWLz79csrJ`, `CWiNFAEk4M1y6SjvnZkmxWDmhqSmnKFcnop1WoDW3S2J`,
  `79ZZGzMeRT8UHYb9bRmfyxMJY42dfyNxbWzm23U794tx`.
- Pengambil untung cepat lain: `tBVFi3uhRxDtn4C5Sxy7D6yUQ2qUfp2qkjcoL6ttmFt` (masuk 9 dtk, +6,7 SOL), `729vbVbH1RxMEZZ5JLkjndVFP3BXBywxM3utU8gaAFpe` (+2,1).

## pr6spr (`sAdNbe1c…`)
| dtk sejak lahir | aksi | SOL |
|---|---|---|
| 10 | BELI 14,4 jt | −3,12 |
| 63 | BELI 2,0 jt | −0,467 |
| 81 | BELI 2,0 jt ×2 | −0,467 ×2 |
| 173 | BELI 4,8 jt | −0,467 |
Tidak ada jual dalam 3 menit. Pola: satu beli besar lalu **tangga beli nominal tetap 0,467 SOL** saat harga jatuh (nominal sama
persis dengan beli FARM 02:35:30) → kemungkinan besar preset/otomatis "beli lagi tiap turun", bukan keputusan per transaksi.
Wallet `8mbbSoJARVMWbKm1fBFyTyfngQbBmkjcL3wnQKbvg1EF` beli 3,20 SOL di blok +1 (mirip ukuran beli pertama pr6spr) lalu jual di 92 dtk —
belum ada bukti hubungan.

## Belum dikerjakan
Asal dana (funding) dev & bundle, apakah wallet bundle pernah muncul di token lain, dan hasil pr6spr setelah menit ke-3 (chart: pulih ke ±38K).

## Siapa beli SEBELUM pr6spr? (13 Okt, 26 token yang dibeli pr6spr ±3 hari, Helius)
- Beli pertama pr6spr: 7–22 dtk setelah token lahir di 6 token ([as] 10 dtk, hKyXZV 7, 4WgA82 9, 2fGgRz 12, CNgPqj 14, 6y57cN 22);
  sisanya 40 dtk – 2 jam.
- Pembuat token 26 token itu SEMUA berbeda → bukan mengikuti satu deployer.
- Wallet yang beli 0–3 dtk di banyak token (27HFmP…, Fn9n3f…, FRQD8L…, Fs9RN3… di 15–16 token) = sniper peluncuran, bukan patokan.
- Satu KLASTER 6 wallet bergerak bersamaan (detik sama) 5–11 dtk setelah lahir, 1–58 dtk sebelum pr6spr, di 5 token yang sama
  (6y57cN, 3abJi8, 4WgA82, CY1PVW, wkQR2z): `4Zxsnmyd9naMqipfvd1YKaHThVVwqSTahH21EaTBjrDK`, `5zWxvqhrow6np1MWujaJ63V76DuDQ5pnKCh6UGnEUT3K`,
  `9jH6foRSjAUfPeKuLaLocC2yhqs7Uy9t29ZqrhDpePrd`, `BohHTVdwVDnSvhpg8GcLjZQ8ipNC6dEWydDWLh6JqVNN`, `Ep4yBraVVnS2U4p3c1yJBNMfHsf8UC9yubUW3rzM8X2e`,
  `B39LrkZhEbMpu6GdgYD5v18ZyNChjVzyqm1N9FnNQ4Py` (+ BVaYTE…, SMccMe… di 4 token). Tidak ada di [as].
- [as]: sebelum pr6spr (dtk 10) hanya dev+bundle (dtk 0) dan pembeli 4–9 dtk; `haqqiUUXB5gp7gDbSjpEkw3phAjQb25r86uXJsZQgWq` (3 SOL)
  juga muncul di 3 token pr6spr lain.
