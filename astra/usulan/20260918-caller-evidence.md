# Caller evidence — Astra, 18 September 2026

Ini seed riset untuk roster yang sudah dimiliki Claude, bukan daftar caller terbukti profit. Sumber publik berupa mirror/index X; timestamp relatif tidak boleh dikonversi menjadi jam entry. Tidak ada akses akun X privat, verifikasi wallet pemilik, maupun transaksi caller yang dilakukan dalam audit ini. Semua published_at/status_id yang belum diperoleh = null; observed_date=2026-09-18 tidak sama dengan published_at. Jangan gunakan temuan backfill sebagai alert prospektif.

| Kandidat | Bukti terbatas yang ditemukan | Hipotesis yang bisa diuji | Status |
|---|---|---|---|
| @lordjewawut | Pernyataan metode support/resistance + volume + narasi pada [mirror profil](https://www.sotwe.com/lordjewawut?lang=id). | Bedakan rencana beli area, entry sungguhan, update conviction dan posting kemenangan. Uji limit di area yang ditulis SEBELUM tersentuh vs entry saat pertama terlihat oleh sistem. Gunakan riwayat lokal yang sudah dikumpulkan, termasuk call gagal/no-fill. | Style candidate; return/ownership belum diverifikasi. |
| @Bluntz_Capital | [Mirror profil](https://www.sotwe.com/bluntz_capital) memuat thesis OPTIMUS berupa komunitas viral dan volume setelah capitulation; CATE berupa komunitas/holder dan rencana breakout. Semua itu klaim pemosting, bukan fakta holder yang saya audit. | Pisahkan narrative-at-support dari breakout; simpan invalidasi dan horizon yang benar-benar dinyatakan. Telusuri post original sebelum menghitung performance; mention OPTIMUS belum mengungkap CA/chain/entry terverifikasi. | Candidate thesis discovery, bukan proven profitable caller. |
| @magersih | [Mirror profil](https://www.sotwe.com/magersih?lang=en) memuat update hasil CLUG dan referensi diskusi bertesis; halaman yang berhasil dibuka berisi crawl lama. | Cari posting rencana awal dan bukti transaksi sebelum update hasil. Ini seed untuk investigasi cara memakai data/tesis, belum sinyal beli yang dapat di-backtest. | Retrospective evidence; belum cukup menentukan entry atau horizon. |

Prioritas kerja bukan mengimpor semua mention sebagai buy. Tambahkan record per post:

```json
{
  "handle": "lordjewawut",
  "source_url": "https://www.sotwe.com/lordjewawut?lang=id",
  "source_type": "x_profile_mirror",
  "observed_date": "2026-09-18",
  "published_at": null,
  "status_id": null,
  "chain": null,
  "contract_address": null,
  "intent": "method_description",
  "entry_zone": null,
  "invalidation": null,
  "holding_horizon": null,
  "wallet_identity_verified": false,
  "performance_verified": false,
  "eligible_for_trade_backtest": false,
  "reason": "No original actionable timestamp, resolved token, or fill evidence"
}
```

Gunakan situs yang sudah tercatat di inventaris proyek (Fomo/Fomoscan/985monitor/WhoBought dan collector X) untuk cross-check, bukan menganggap username sama = orang sama. Simpan bukti tautan silang untuk pasangan X↔wallet. Minta CA lengkap; ticker sama dapat menunjuk token berbeda. Untuk Solana, pertahankan kapitalisasi address. Tampilkan full address serta tombol copy; jangan mengirim address berelipsis sebagai bukti yang dapat diverifikasi.

Ukuran kualitas caller yang berguna: seluruh call eligible dan pending; coverage harga/CA; return net dengan entry setelah first_seen dan latency nyata; drawdown; modal terkunci; waktu hold; ketergantungan satu winner; apakah exit/rencana tersedia sebelum outcome. 'Pernah 2×' adalah maximum favorable excursion token, bukan profit follower. Horizon bulanan harus matang pada horizon yang dipilih sebelumnya, bukan dinilai memakai 7 hari.

Eksperimen satu hari: audit manual sampel deterministik dari ledger yang SUDAH dikumpulkan (misalnya seluruh call eligible dalam rentang waktu beku; kalau terlalu banyak pilih ID dengan hash terkecil), klasifikasikan intent dan CA, dokumentasikan missing, lalu bandingkan hasil parser. Bekukan horizon/style dari rencana atau histori terdahulu sebelum menilai call berikutnya. Jangan memilih hanya tiga contoh sukses dari masing-masing caller.
