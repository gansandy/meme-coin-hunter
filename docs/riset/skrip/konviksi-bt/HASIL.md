# Backtest sinyal CONVICTION — profitabilitas setelah biaya (24 Sep 2026)

Tujuan: menaksir apakah kartu 💎 CONVICTION (src2/belajar/conviction.ts) untung setelah biaya, SEBELUM menunggu 48 jam uji kertas. Dikerjakan di laptop (query berat) + SSH read-only ke server produksi (DB dibuka `{readonly:true}`, skrip `nice -n19 timeout 600`, tidak ada tulis/restart, file sementara di server dihapus setelah selesai).

## Metodologi

- **Pemicu**: direplikasi MANUAL dari `evaluasiPemicu` (conviction.ts baris 46–75) — bukan diimpor, karena mengimpor modul produksi berisiko menyentuh `database.js`/`config.ts` yang membuka koneksi di luar mode readonly. Logika disalin persis: 📉 averaging (beli ke-N ≥3, belum pernah jual, MC ≤ 50% dari MC beli tertingginya sendiri), 👥 konfluensi (≥2 KOL beda dalam 30 mnt), ⭐ kolBagus (10 handle di config, beli ke-3 tanpa jual). Parameter dari default `src2/config.ts` (`conviction`): `minBeliAveraging=3, averagingMaksPct=50, konfluensiMenit=30, minKolKonfluensi=2, jendelaHari=14`.
- **"Kartu" (bukan sekadar kandidat)**: replikasi juga aturan dedup produksi `layakUlang` (conviction.ts baris 210–214) — kartu baru untuk token yang sama hanya terbit bila ≥60 menit sejak kartu terakhir, ATAU jumlah KOL jendela bertambah, ATAU averaging lebih dalam (MC ≤ 70% dari MC kartu averaging sebelumnya). Catatan: instruksi awal menyebut "dedup 6 jam" — itu TIDAK cocok dengan kode aktual (60 menit + syarat lain di atas); yang dipakai di sini adalah kode aktual.
- **Saringan GMGN (rug/honeypot/bot-degen/bundler/top10/scam-transfer-in/fee) DIABAIKAN** — butuh panggilan API langsung, di luar cakupan riset ini. **Ini artinya hasil di bawah kemungkinan MELEBIH-LEBIHKAN performa kartu asli**, karena kartu produksi hanya terkirim untuk token yang lolos saringan tersebut.
- **Harga**: tabel `token_snapshots` (price_usd per token_id per ts) — SUMBER HARGA ASLI hasil polling screener bot sendiri, bukan proksi dari mcap alert KOL. Cakupan: 8658/8875 (97,6%) alert-beli Solana+Robinhood punya snapshot sesudah waktu alert, median ±3000 baris/token. `harga_backfill` kosong (0 baris) sehingga tidak dipakai. Karena ini polling per beberapa menit (bukan tick-by-tick), sentuhan TP/SL sesaat di antara sampel bisa terlewat.
- **Entry** = snapshot harga pertama ≥ (waktu kartu + 2 menit).
- **Horizon** 7 hari sejak entry. Dari 985 kartu (setelah dedup) → 952 punya token+harga (33 tanpa snapshot terpakai) → **671/952 horizonnya TERPOTONG** (kartu terlalu baru relatif ke tanggal tarik data 24 Sep, data belum sampai 7 hari). Untuk event terpotong, "exit hari-7" sebenarnya exit di **harga terakhir yang tersedia**, bukan benar-benar hari ke-7 — bisa terlalu optimis (posisi masih berjalan) ATAU terlalu pesimis (kalau snapshot berhenti karena token drop dari radar/rug, bukan karena harganya nol). Karena arah bias tidak pasti, dua himpunan dilaporkan terpisah:
  - **"semua"** (n=952) — termasuk yang belum matang, batas bawah konservatif tapi bias-arah tidak jelas.
  - **"hanya matang"** (n=281) — horizon 7 hari penuh tersedia, apples-to-apples, tapi condong ke event LEBIH LAMA (perlu 7 hari sejak 3–~17 Sep) sehingga bisa mencerminkan rezim pasar awal periode, bukan kondisi sekarang.
- **Biaya**: `net = (x · 0,9875² · 5 − 0,004) / 5 − 1` per posisi $5, x = kelipatan bruto keluar/masuk (sesuai formula yang diberikan).
- **Aturan exit diuji**: (a) jual semua di 1,5×; (b) separuh di 2×, sisa trailing −40% dari puncak (dihitung sejak 2× tersentuh) atau close hari-7; (c) jual semua di 3×. Masing-masing × (i) tanpa stop (ii) stop −50%. Stop dicek SEBELUM TP tersentuh (siapa duluan secara waktu); pada (b), stop hanya relevan sebelum TP1 (2×) tersentuh.
- **Tidak ada look-ahead**: `evaluasiPemicu` hanya memakai alert ≤ waktu kartu (dicek eksplisit di kode); harga masuk diambil ≥2 menit SESUDAH kartu.

## Tabel utama — HANYA MATANG (n=281, horizon 7 hari penuh, paling adil dibandingkan)

| Aturan exit | n | mean net | median | win% | mean tanpa 2 terbaik |
|---|---:|---:|---:|---:|---:|
| a) TP 1,5× — tanpa stop | 281 | **+12,2%** | +46,2% | 66,9% | +11,9% |
| a) TP 1,5× — stop −50% | 281 | −1,0% | +3,2% | 50,5% | −1,3% |
| b) TP1 2× + trailing −40% — tanpa stop | 281 | **+21,2%** | +10,1% | 56,2% | +16,9% |
| b) TP1 2× + trailing −40% — stop −50% | 281 | +4,9% | −28,3% | 39,9% | +0,4% |
| c) TP 3× — tanpa stop | 281 | **+34,5%** | +3,2% | 50,9% | +33,3% |
| c) TP 3× — stop −50% | 281 | +11,0% | −37,5% | 35,6% | +9,7% |

`meanTanpa2` (buang 2 event terbaik) tetap positif dan dekat mean penuh untuk semua varian "tanpa stop" → keuntungan bukan cuma ditarik 1–2 outlier ekstrem, ada ekor kanan (runner besar) yang tersebar di banyak event.

## Tabel pembanding — SEMUA EVENT (n=952, termasuk 671 belum matang — batas bawah konservatif)

| Aturan exit | n | mean net | median | win% |
|---|---:|---:|---:|---:|
| a) TP 1,5× — tanpa stop | 952 | −6,1% | +2,5% | 50,5% |
| a) TP 1,5× — stop −50% | 952 | −7,0% | −20,4% | 41,6% |
| b) TP1 2×+trail40 — tanpa stop | 952 | −2,9% | −22,0% | 38,7% |
| b) TP1 2×+trail40 — stop −50% | 952 | −4,6% | −51,3% | 29,9% |
| c) TP 3× — tanpa stop | 952 | −1,0% | −32,8% | 31,6% |
| c) TP 3× — stop −50% | 952 | −6,0% | −51,3% | 23,3% |

Pola: SEMUA aturan berubah negatif ketika event yang belum matang diikutsertakan (karena banyak posisi masih "dalam perjalanan" saat data ditarik, ditandai di harga terakhir sebelum sempat naik ke TP). Ini bukan bukti sinyalnya jelek — tapi juga bukan bukti sinyalnya bagus; lihat keterbatasan #2–#3.

## Per jenis pemicu / chain / bucket MC (hanya matang, n=281, aturan c_tp3 tanpa stop sebagai contoh; detail lengkap semua 6×3 pecahan ada di bt-out.json)

| Pecahan | n | mean net | win% |
|---|---:|---:|---:|
| konfluensi | 202 | +34,0% | 51,0% |
| kolBagus | 39 | +30,8% | 48,7% |
| averaging | 43 | **+45,6%** | 53,5% |
| chain: solana | 104 | **+73,4%** | 65,4% |
| chain: robinhood | 177 | +11,6% | 42,4% |
| MC <$300k | 17 | +42,0% | 41,2% |
| MC $300k–1jt | 28 | **+91,3%** | 64,3% |
| MC >$1jt | 236 | +27,2% | 50,0% |

Solana jauh lebih kuat daripada Robinhood pada sample matang ini — konsisten dengan catatan lama di conviction.ts ("BSC jelek → tidak dipakai"; Robinhood tercatat lebih lemah dari Solana di riset averaging sebelumnya).

## Kesimpulan & aturan terbaik

Pada sample yang benar-benar matang 7 hari (n=281), semua 3 aturan TANPA stop −50% net POSITIF setelah biaya, dengan **c) jual semua di 3× tanpa stop** memberi mean tertinggi (+34,5%, tidak digerakkan cuma outlier), dan **b) TP1 2×+trailing−40% tanpa stop** memberi keseimbangan mean/median/win-rate terbaik (+21,2% / +10,1% / 56,2%). Stop −50% KONSISTEN merusak ekspektasi di semua varian (memotong banyak posisi yang sebenarnya baru akan pulih/naik) — sejalan dengan keputusan pemilik sebelumnya yang menolak SL/trailing ketat untuk sinyal serupa (lihat memori 14 Sep, audit-live-14sep). Tapi sample "semua" (termasuk yang belum matang) justru negatif di semua varian, dan saringan GMGN yang diabaikan di sini kemungkinan membuat hasil di atas terlalu optimis dibanding kartu asli yang akan lolos produksi. **Kesimpulan: indikasi awal positif, TAPI belum cukup kuat untuk menggantikan rencana uji kertas 48 jam** — terutama karena bias "belum matang" dan saringan yang diabaikan belum terselesaikan.

## Keterbatasan (jujur, ringkas)

1. Saringan GMGN pertama diabaikan → hasil kemungkinan melebih-lebihkan performa kartu produksi asli.
2. Subset "hanya matang" condong ke event lebih lama (awal periode) → bisa tak mewakili kondisi pasar sekarang.
3. Event "belum matang" (671/952) di-exit pada harga terakhir yang tersedia — arah bias tidak pasti (masih berjalan vs snapshot berhenti karena token di-drop/rug).
4. Harga polling screener (interval median beberapa menit) bukan tick-by-tick → sentuhan TP/SL sesaat bisa terlewat di kedua arah.
5. Rule (b) dua kali jual dihitung dengan SATU kelipatan gabungan lalu SATU kali formula biaya (bukan dua transaksi terpisah) → sedikit meremehkan biaya rule (b), dampak ≤0,1% dari posisi $5.
6. Rate limit produksi (maks 12 kartu/jam) tidak direplikasi → volume kartu asli di jam ramai bisa lebih sedikit/berbeda komposisi dari 952 event di sini.
7. Posisi $5 tanpa model slippage/likuiditas nyata (hanya fee tetap formula) — token mikro-cap kecil bisa slip lebih di eksekusi nyata.
8. Tidak ada look-ahead pada pemicu (alert ≤ waktu kartu) maupun entry (≥2 menit sesudah kartu) — ini titik kuat metodologi ini.

## Berkas

- Skrip backtest (dijalankan di server via SSH, DB readonly, tanpa tulis apa pun, file sementara di server sudah dihapus): `docs/riset/skrip/konviksi-bt/bt-conviction.cjs`
- Output mentah lengkap (semua pecahan per jenis/chain/bucket MC): `docs/riset/skrip/konviksi-bt/bt-out.json`
