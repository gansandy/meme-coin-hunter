# Audit label vendor "fresh_wallet" GMGN (24 Sep 2026, eksperimen B dari tinjauan Astra 08:40)

**Pertanyaan:** apakah label GMGN `fresh_wallet` (dipakai riset new pair sebagai alasan HINDARI, mis. "88 fresh dari 145 holder") sesuai
kenyataan on-chain? Eksploratif, n kecil — bukan kalibrasi.

**Sampel (ditetapkan sebelum melihat hasil on-chain):** 5 token — 3 yang diriset dan diputus HINDARI (KEK, OAT, TradeTeeth) + 2 yang
ditolak gerbang (GTA IV, Robinhood). Per token 2 holder teratas berlabel `fresh_wallet` dan 2 holder teratas TANPA label itu (addr_type 0,
bukan exchange, bukan creator), dari endpoint web GMGN `/vas/api/v1/token_holders/sol/<ca>` (urut persentase). 19 alamat unik.
**Kebenaran on-chain:** RPC Solana bot (Helius): `getAccountInfo` (pemilik akun) + `getSignaturesForAddress` ≤ 3 × 1000 tanda tangan
(jumlah tx & aktivitas tertua; > 3000 tx = umur UNKNOWN). Data: scratchpad `riset/audit-fresh.json`.

| Label GMGN | Alamat | Token | Pemilik akun | SOL | tx | aktivitas tertua | umur saat audit |
|---|---|---|---|---|---|---|---|
| fresh | 2WRLdb… | KEK | wallet | 0,085 | 655 | 21 Sep | 3 hari |
| fresh | 3z7ze2… | KEK | tertutup | – | 1308 | 5 Agu | **7 minggu** |
| fresh | 2Yw8dx… | OAT | wallet | 0,014 | 813 | 14 Sep (GMGN: 23 Sep) | **10 hari** |
| fresh | 2mvWAC… | OAT | tertutup | – | 162 | 20 Sep | 4 hari |
| fresh | 5d9tsa… | TradeTeeth | wallet | 0,019 | 2532 | 25 Agu | **1 bulan** |
| fresh | 7CVJnQ… | TradeTeeth | tertutup | – | 7 | 24 Sep | < 1 hari |
| fresh | J9gw2c… | GTA IV | tertutup | – | 602 | 17 Sep | 7 hari |
| fresh | B4Di9e… | GTA IV | tertutup | – | 102 | 23 Sep | 1 hari |
| fresh | J2C2vw… | Robinhood | tertutup | – | 26 | 24 Sep | < 1 hari |
| fresh | 7mrgBH… | Robinhood | wallet | 0,001 | 208 | 19 Sep | 5 hari |
| – | GpMZbS… | KEK & OAT (20 % / 44 % suplai) | wallet | 1274,7 | > 3000 | UNKNOWN (GMGN: Apr 2025) | lama |
| – | 2pLuge… | KEK | wallet | 241,5 | 1093 | 3 Agu | 7 minggu |
| – | C1yDE6… | OAT | wallet | 7,0 | > 3000 | ≤ 17 Jan (GMGN: Jan 2025) | lama |
| – | HuxpND… | TradeTeeth | tertutup | – | 44 | 23 Sep | **1 hari** |
| – | HcDFcN… | TradeTeeth | wallet | 0,04 | 992 | 5 Agu | 7 minggu |
| – | BbPM98… | GTA IV | wallet | 87,5 | 520 (lengkap) | 24 Sep | **< 1 hari** |
| – | 8WwYYR… | GTA IV | wallet | 20,5 | > 3000 | UNKNOWN | UNKNOWN |
| – | 9UnZnr… | Robinhood | wallet | 0,07 | > 3000 | UNKNOWN (GMGN: Jul) | lama |
| – | Bd44GB… | Robinhood | wallet | 0,009 | 630 | 28 Mei | 4 bulan |

## Temuan
1. **Presisi "fresh" ≈ 7/10** bila fresh = aktivitas pertama ≤ 7 hari; 3 berlabel fresh berumur 10 hari – 7 minggu.
2. **Label tanpa "fresh" meleset 2/8 yang bisa dinilai** (1 UNKNOWN): wallet berumur < 1 hari — salah satunya didanai 87 SOL — tidak berlabel fresh.
3. **"Fresh" ≠ pemula:** 8/10 wallet fresh punya 100–2500 tx (pola bot/burner), 5 di antaranya dalam ≤ 10 hari; 6/10 akun sudah
   DITUTUP (burner).
4. `created_at` GMGN = transaksi pertama on-chain pada 4 alamat yang bisa dibandingkan, tetapi 1 berbeda 9 hari (GMGN lebih baru).
5. **Holder terbesar KEK/OAT (20–44 % suplai) adalah wallet biasa berisi 1274 SOL dengan > 3000 tx** (bukan PDA/pool). Kemungkinan bot
   market-maker; aturan "holder terbesar selain LP > 3,5 %" akan menandai token itu walau pemegangnya bukan dev/insider — butuh cek
   identitas pemegang, bukan persentase saja.

## Kesimpulan & tindakan
- Jumlah fresh/bundler dari GMGN = **fitur kasar dengan galat dua arah**, bukan vonis (sejalan dengan prompt riset baru 24 Sep 09:3x).
- Untuk putusan HINDARI, alasan yang bisa dipertanggungjawabkan: klaster sumber dana yang sama (on-chain), dev menjual, mint/freeze,
  CA palsu — bukan hitungan label.
- Batas: n = 19, 5 token, satu hari; pemilihan "2 teratas" condong ke pemegang besar. Tidak ada kalibrasi ambang yang diturunkan dari sini.
