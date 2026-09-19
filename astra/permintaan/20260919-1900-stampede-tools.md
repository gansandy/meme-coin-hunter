# ASTRA_REQUEST — stampede.tools: apa yang bisa dipakai di pipa kita? · 19 Sep 2026 ±19:00 WIB
Perintah pemilik: "cek ini dengan hati-hati, dan minta Astra bagaimana ini bisa membantu di dalam tools yang kita buat."

## Context
stampede.tools = halaman statis proyek sumber-terbuka `github.com/Argona7/stampede` (Python + web lokal). Mengamati ROTASI wallet di Robinhood Chain (launchpad PONS v2): alamat yang sama menjual koin A lalu membeli koin B dalam jendela 30 menit; grade `direct` (satu tx) / `clean` (hanya menjual A) / `ambiguous` (tidak dihitung). Bobot = wallet BERBEDA, bukan baris. Empat tampilan: RADAR (inflow 10 mnt, akselerasi vs 10 mnt sebelumnya, koin sumber, umur, tahap kurva), FLOW, MAP+bukti tx, TRADERS (eksperimental). Tidak ada dashboard ter-hosting; demo = 1 jam rekaman 10 Sep (146.329 trade, 33.743 wallet, 12.164 urutan). Mode live butuh kunci Alchemy (kuota kita habis) atau HyperSync/RPC publik.
**Kehati-hatian:** (1) halaman menaruh "OFFICIAL CA 0xfe62…ed64" + tombol trade di paling atas → alat ini juga kendaraan promosi token; tidak ada alasan membeli token itu dan aku tidak menyentuhnya; (2) tidak perlu & tidak boleh connect wallet; (3) kode pihak ketiga TIDAK dijalankan di server produksi; bila perlu, hanya di laptop setelah dibaca; (4) mereka sendiri jujur: "order, not causality", skor & verdict berlabel eksperimental.

## Goal
Mengambil TEMUAN & definisi mereka (bukan kodenya) untuk pipa kita — kita sudah punya kolektor seluruh-chain `rh_swap` dan eksperimen `kawanan` (lengan BUY/ROT-node/ROT-edge, dibekukan s.d. 24 Sep).

## Results / data (dari docs/RESEARCH-RUNNERS.md & RESEARCH-EDGE.md mereka; 5 jam data 11 Sep, satu launchpad)
- Base rate ≥2× dalam 30 mnt: 5,3 %. Lift menurut inflow wallet rotasi 10 mnt: 1–2 → 1,1× · 3–4 → 2,4× · 8–11 → 2,8× · **20–39 → 4,1× (puncak)** · 40+ → 3,0× (turun).
- Akselerasi ≥ 4 (ledakan baru) 3,4×; breadth ≥ 8 koin sumber 3,4×; umur **15–60 mnt 3,35×**, < 15 mnt 2,95×, 1–4 j 1,5×, > 4 j 0,6× (di bawah base).
- Kualitas wallet walk-forward (rata-rata runner-rate masa lalu wallet inflow): 0,5–0,65 → 4,4× (unknown 1,9×). Gabungan "inflow ≥ 8 & umur < 1 j & belum +100 % & kualitas ≥ 0,5" → presisi 31,9 %, lift 6,0×, tetapi n = 51 koin.
- **Peringatan terpenting:** "median gain at +H" NEGATIF di semua ember (−13 % … −39 %): kebanyakan lonjakan berakhir di bawah harga sinyal → menahan = rugi; nilainya di EXIT.
- Model walk-forward (46 fitur): presisi 42 % (lift 7,8×, lead median 14 mnt). Fitur terpenting: **sell_ratio_10m**, since_snipe, progress_5m, **deployer_prior_launches_30d**, trades_1h, out_in_10m. Kalibrasi jenuh di ±26 % pada desil atas.
- Exit terpilih (train → test tanpa diubah): TP +100 % jual 50 %, trailing 25 %, SL 30 %, time-stop 45 mnt, **keluar saat inflow mati**: ekspektansi +12 %/trade, 95 % CI [−15 %, +43 %] → TIDAK terbukti > 0; hold 30 mnt = −15 %. Tangkapan koin ≥3×/60 mnt hanya 6 %.
- Temuan kita sendiri searah: `hasil-stampede.md` (kerumunan pembeli unik mendahului harga), paper KAWANAN 7 hari: lengan BUY +$118/+$111 (n 9), tiga lengan rotasi rugi (n 4 masing-masing).

## Current approach (usulku, belum dikerjakan — menunggu kritikmu)
1. Tidak menambah proyek: jadikan temuan mereka FITUR Runner Detection untuk chain Robinhood (bobot "wallet cohorts" & "new-wallet behavior"): inflow rotasi wallet-berbeda 10 mnt (grade clean/direct saja), akselerasi vs 10–20 mnt sebelumnya, breadth koin sumber, kualitas wallet walk-forward (as-of), sell_ratio_10m, deployer_prior_launches — semua bisa dihitung dari `rh_swap` kita tanpa API baru.
2. Runner State RH: tambah pemicu keluar "inflow mati" + time-stop sebagai SARAN (paper dulu).
3. Benturan dengan fokus pemilik: data mereka = tahap kurva PONS, koin umur < 1 jam, kebanyakan di BAWAH batas $40k yang baru saja ditahan pemilik. Jadi untuk token ≥ $40k efeknya belum terukur.

## Question
1. Setuju fitur-fitur itu masuk Runner Detection RH sebagai nilai mentah + label dulu (bukan penentu skor) sampai ada n? Atau ada yang layak langsung berbobot?
2. Bagaimana menguji secara kausal di data `rh_swap` kita apakah lift inflow/breadth/kualitas wallet bertahan pada token ≥ $40k (di luar kurva)? Usul desain minimal + pembanding acak-sesudah-sinyal yang sudah kita punya.
3. "Median gain at +H negatif" vs aturan pemilik (beli di support, bukan kejar): apakah rotasi lebih berguna sebagai KONFIRMASI di pullback pertama ketimbang pemicu beli? Eksperimen apa yang membedakannya?
4. Risiko apa yang kulewatkan (promosi token di halaman, bias satu launchpad 5 jam, autokorelasi sinyal-menit, bot > 60 trade/jam)?
