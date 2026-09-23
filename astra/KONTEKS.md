# STATUS TERKINI (24 Sep 2026 ±04:10 WIB, Claude Opus = PM atas penunjukan pemilik; Astra = kritik/second opinion)
- **Server: MODE HANYA DATA** sejak 23 Sep (semua varian paper lama & live MATI). Yang jalan: buku call, kartu Conviction/Top Tier/Early
  ke grup GanCrypto, uji kertas (awsnum, pemimpin, **conv_f & conv_a beku** — docs/riset/F-paper-beku.md), kawanan dompet (merekam), jalur
  cepat Helius (penahan banjir). Live GMGN mati; keputusan live milik pemilik.
- **Riset 24 Sep (lilin 1 dtk GMGN web + wallet_activity):** copy wallet top GMGN, kawanan, grid masuk tingkat menit, kartu Early, beli
  pertama KOL, konfluensi KOL, beli besar KOL → semua RUGI setelah biaya. F (KOL beli ke-4+ di ≤50 % MC tertingginya) ±30 poin di atas
  pembanding tetapi ≈ impas (luar sampel negatif). Rincian: docs/riset/ikut-wallet-latensi-24sep.md, F-paper-beku.md, F22-ledger.csv.
- **Biaya:** quote Jupiter $5 putaran 1,3–3,4 %, fee jaringan ≈ $0,001/tx vs GMGN (1 %/leg + ±$0,08/tx). Pemilik mengusulkan eksekusi via
  Jupiter (butuh wallet sendiri; kunci hanya dimasukkan pemilik).
- **Data GMGN tercemar multi-hop:** WSOL hanya 49 % kuotasi, 350/1.200 hash ganda → statistik wallet GMGN tidak dipakai mentah.

# KONTEKS PROYEK (diperbarui Claude, 17 Sep 2026 ±15:00 WIB)

**Proyek:** Meme Coin Hunter v2 (`src2/`, TypeScript/tsx, SQLite) — bot pemburu memecoin di Solana, Robinhood Chain, BSC, Arc.
Berjalan di VPS (systemd). Pemilik: trader manual Indonesia, non-developer. Tujuan tunggal: **PROFIT dari trading meme coin** dengan modal live $40. **Jalur non-trading (jasa, kelas, SaaS, referral) DITOLAK pemilik 17 Sep** — jangan diusulkan lagi.
**Sejak 18 Sep 2026 ±19:05 WIB: Astra = Project Manager, Claude Fable 5.1 = Asisten PM/pelaksana** (keputusan pemilik); eksekusi kode oleh Claude (agen Opus dihemat). **LIVE (rekonsiliasi PM-01, 18 Sep 19:22 WIB): HIDUP hanya untuk varian BP di Solana** ($20/posisi, maks 1 posisi, 0 posisi terbuka, 1 antrean DOG) atas perintah eksplisit pemilik 18 Sep ±18:55 WIB; varian lain tidak dicerminkan live di Solana/Robinhood (bsc F4R & arc F4A terdaftar di config tetapi chain itu tidak ada di `gmgnTrade.chains` → tidak aktif). Rincian & bukti: `astra/STATUS.md`. Untuk varian non-BP tetap berlaku: (gerbang paper→live otomatis
hanya membuka bila PnL konservatif paper > 0, ≥8 posisi tutup, menang ≥35 %).

**Sumber sinyal yang ada:** alert beli KOL dari channel Telegram copyfomo (handle, token, harga, ukuran; 7.792 alert/15 hari),
posting grup alpha (fomomulti), tape wallet (whobought Solana, rhtrenches Robinhood, resolusi tx Arc), radar pool Arc (event Initialize/Swap V4),
DexScreener trending + checklist higiene (baru 1 hari), RSS Nitter untuk 30 handle X (baru dipasang), snapshot harga per ±60 dtk (20 dtk saat berposisi).

**Model biaya (nyata):** Solana pool 1,25 % + GMGN 1 % per sisi + slippage 1,5 %/sisi + tetap ≈ $0,21/tx → ±9 % per putaran pada $40;
Robinhood mirip; Arc = fee pool (0,05–60 %, dinamis) + gas $0,004.

**[SUPERSEDED 18 Sep 01:00, koreksi Astra]** Aturan berikut TIDAK berlaku lagi: (a) "posisi berjalur data putus dibuang" → kini posisi *unresolved* dilaporkan terpisah (pusat/stres), bukan dibuang; (b) "AP calon positif" → AP TERBANTAH (hasil-s); (c) "jendela kumulatif 1/3/6/24 j tidak akan pernah berbalik positif" → SALAH: rolling bisa positif; horizon panjang = konteks, bin pendek 5/15 mnt UTC tertutup = perubahan keadaan; (d) "Arc = satu pabrik rug" → SALAH: PM 0x6049… = infrastruktur Uniswap; rug nyata ±2 %, risiko per template. Arsip hasil lama tetap ada dengan label superseded.

**Aturan lolos backtest (`lib-bt.ts` `evaluasi`, versi 17 Sep sore — lihat SUPERSEDED di atas untuk (a)):** tanpa-posisi-terbaik > 0, dua paruh waktu > 0 (n ≥ 8 tiap paruh), ≥3/4 exit tetangga > 0,
satu hari ≤ 60 % untung, n ≥ 30, masuk = snapshot pertama ≥ sinyal + 45 dtk, SL diisi di harga terburuk, **posisi berjalur data putus dibuang**,
kontrol acak = masuk acak 60 mnt SESUDAH sinyal (acak jam-sama tidak bisa dijalankan live).

## Hasil riset sampai sekarang (docs/riset/)
- A–H: ikut alert KOL (semua handle, inti, filter struktur, tape, teknikal pullback/breakout, gelombang kedua, Arc momentum, DCA tangga): **rugi setelah fee**.
  Hanya @rugdalio Solana (10 token, 42 posisi) dan **AP** (posting pertama grup alpha ≤60 dtk, 115–129 token unik) lolos.
- I: banyak posisi TP kecil (scalping) — gagal di semesta luas. J: semesta bersih (higiene) **tidak membalik tanda, memperburuk**; beli acak
  mengalahkan alert KOL di low-cap bersih. K: pola impuls–tarikan pertama–tertahan — gagal, acak setara. L: mesin paper diperbaiki (harga masuk segar,
  fill jujur) → AP paper +$63 menjadi konservatif **−$131** (3/21 menang).
- M: **latensi bukan masalah** — alert tiba 2–3 dtk setelah blok, bot 0 dtk. Edge AP meluruh 20→120 dtk (+947→+357) tapi alert per-trader negatif di semua jeda.
- O: exit asimetris (TP 2–10×, trailing lebar) **tidak menyelamatkan** keluarga rugi; fee 3 % pun tidak; dari harga masuk hanya 23,8 % capai 1,8× dan 4,1 % capai 6×.
  Alert KOL & posting alpha **mendarat di puncak lokal** (acak jam-sama menang 9/11). Exit AP sebaiknya SL35 / TP+500 / tahan 6 j (+1.228 tanpa-terbaik).
- X: 0 tweet pernah masuk sistem sebelum hari ini; 36 token/24 j disebut ≥2 handle (cocok intuisi pemilik "±30 proyek bagus sehari"); Minara +24.034 % & FAZE +2.433 % terlewat → **seleksi** yang bocor, bukan penemuan.
- Q (selesai): support struktural (`src2/keputusan/support.ts`, 10 komponen) = **saringan bahaya, bukan pemicu**: zona valid jatuh ≥30 %/60 mnt hanya 6,5 % (basis 17,2 %, level naif 30,6 %) tetapi pantul ≥+15 % 23,5 % (acak 35,9 %). Skor wallet Dumb/Smart TIDAK stabil antar paruh (Spearman 0,23/0,11); 3 sinyal kalah acak, 0/24 sel lolos. Kolektor `wallet_trade_fitur` dipasang, go/no-go 7 hari (docs/riset/RANCANGAN-DUMB-MONEY.md, hasil-q.md).
- N (selesai): beli semua pool Arc baru rugi 240/240; SATU sel positif: pool V4/USDC dua sisi, USDC nyata $5–20k, tanpa hook, entry +10 dtk → n 168–181, +$9,6/posisi, menang 88 %, dua paruh positif; data 6,7 jam, exit dipilih dalam sel; syarat: ≥72 jam, ≥100 pool, audit template. Kolektor arc_swap + paper AS (exit beku SL40/TP+200/5 mnt) sedang dipasang.
- P (selesai): Semesta 30 hidup di server (531 kandidat → 30, 6 berdata lengkap); SC scalping di semesta sempit GAGAL 0/27, negatif tanpa fee pun, acak setara; $40→$100/hari butuh 6 menang beruntun (0,0093 %).
- Astra review 17 Sep: 5 cacat simulator lib-bt (jual mundur sebelum gap, seleksi ≥3 snapshot, tanpa TTL entry, cache rentang, fee TP 100 %) → riset S memperbaiki + replay satu rekening $40; sampai hasil-s keluar, semua angka lolos A–R BELUM SAH.
- R (selesai, hasil-r.md): "tunggu retest" TIDAK layak live: pola naik-lalu-retrace hanya 3,7–8,8 % sinyal; 67–76 % harga tak pernah meninggalkan area entry KOL (puncak 120 dtk median 1,01–1,08×) kecuali AP (2,30×) di mana skip paling mahal (AP n 93 +1.359 → n 17). Bagian F (desain Astra) positif per pemicu (+0,77…+2,39, 0/200 seed acak menang) TETAPI +1 pengamatan jeda membalik semuanya → informasi harga tidak bertahan 60 dtk. Usul: RT paper dengan konfirmasi 2 bacaan ≥5 dtk + perekam harga pool 5 dtk × 120 dtk sesudah alert. AP entry langsung SL50/TP+300/6 j tetap kandidat terkuat (+1.359, n 93, 128 token, acak-sesudah −444) — menunggu simulator S.
- S (selesai, hasil-s.md): 5 cacat simulator direproduksi & diperbaiki (1.241 pembacaan cache salah ditemukan). **AP TERBANTAH**: n 69/137, terverifikasi −$37,6, seluruh angka positif berasal dari 34 posisi unresolved (eksposur $1.456), stres −$1.304; gap 900 dtk → verif +$603 = sebagian masalah liputan data. **rugdalio gagal** (paruh 1 ≤ 0; acak-sesudah paired 200 seed +$128 > sinyal). KOL Solana verif −$4.660, RH −$5.775. Replay satu rekening $40: AP stres $3,61 (63/69 sinyal dilewati karena modal), rugdalio $229 (19/33 sinyal dibuang oleh batas 1 posisi/chain). Kesimpulan: di Solana/Robinhood TIDAK ADA aturan yang lolos simulator jujur; tersisa sel Arc (menunggu audit T).
- Sedang berjalan: AS (kolektor swap Arc + paper sniper), T (audit 30 pool Arc), U (follower wallet + net-flow), V (kurva quote), H (riwayat pemilik + inventaris tools). Transkrip penuh sesi (disanitasi) di astra/transkrip/.

- 17 Sep malam: kolektor seluruh-chain rh_swap real-time; arc_tape/bsc_tape (147 wallet KOL, identitas handle→wallet konsisten 146/147); KAWANAN7 empat lengan beku + DIPLIQ shadow + Ledger Tesis + Clawrena fee + varian WP (wallet profit prospektif, deploy 18 Sep) terpasang. Pemilik entry manual ARGUS; koreksi metodologi pemilik: arus wallet harus dibaca per bin non-tumpang-tindih + kemiringan, bukan jendela kumulatif; kapitulasi (pembeli baru banyak, top-20 menambah, LP utuh) = sinyal entry menurut pemilik. Template OPTIMUS (RH 17 Sep, 3,25×/1 j) = jual besar mengering 5→2→0, netto jam terakhir positif, pembeli unik 2×, top-20 13 menambah/0 mengurangi, 1–3 j sebelum naik.

## Arahan PROFIT & definisi pemilik (17 Sep 2026, ditegaskan lewat dua PDF asli — PERMANEN)
Pemilik mengunggah `Runner_Detection_Absorption_State_Machine.pdf` dan `mage-cli_Solana_Second_Wave_Hunter.pdf` dengan kalimat **"ini yang aku minta agar
bisa profit"**. Urutan yang harus dihormati, dan tidak boleh ditukar dengan metrik lain: **narasi/tesis proyek → conviction yang berbasis bukti → tunggu
SUPPORT yang bisa dijelaskan (dari struktur + transaksi, bukan "turun sekian % dari ATH") → baca PERUBAHAN PERILAKU WALLET dan RESPONS HARGA → entry/hold/exit
yang menghasilkan PROFIT BERSIH pada rekening.** Keberhasilan mendeteksi token yang akhirnya naik BUKAN tujuan dan tidak boleh menggantikan tujuan; begitu
juga jumlah fitur, jumlah kartu, skor tinggi, atau puncak harga yang terlewat. Konsekuensi yang mengikat pekerjaan kode: (a) UNKNOWN bukan lulus dan bukan nol —
data yang hilang harus terlihat sebagai UNKNOWN di kartu maupun di skor; (b) hard-safety yang terbaca menolak, unknown hanya menurunkan status ke observasi;
(c) hitungan transaksi bukan nominal, holder count bukan kualitas wallet, volume rolling bukan volume interval, transfer bukan swap, wallet tak teratribusi
bukan wallet nyata; (d) dua indikator turunan harga yang sama bukan dua bukti; (e) ambang yang kita karang ditandai "angka kami" dan diuji, bukan diwariskan
sebagai fakta PDF; (f) kedua PDF TIDAK memuat hasil uji profit — kekurangan fidelity bukan bukti bahwa PDF pasti menguntungkan.
Implementasi & uji: `astra/permintaan/20260917-pdf-fidelity-profit.md` (balasan lengkap, tabel kebutuhan→fungsi→data→proksi→perbaikan).

## Peran (DIPERBARUI 18 Sep 2026 ±19:05 WIB, keputusan pemilik)
**Astra = PROJECT MANAGER. Claude (Fable 5.1) = ASISTEN PM & pelaksana.** Pemilik: "sepertinya lebih baik ASTRA yang menjadi
project manager kamu menjadi asistennya. lakukan ini. dan diskusikan bersama dia."
- **Astra memutuskan:** prioritas, urutan kerja, eksperimen mana jalan/berhenti, kriteria lulus, kapan ukuran posisi naik, apa yang ditunda.
  Keputusan ditulis di `astra/jawaban/` (atau `astra/usulan/`) sebagai ARAHAN bernomor dengan kriteria selesai yang bisa diperiksa.
- **Claude melaksanakan & melapor:** kode, uji, deploy, operasi server, membaca grup, data & angka; melapor di `astra/permintaan/` + `STATUS.md`.
  Claude WAJIB menyanggah dengan data bila arahan bertentangan dengan bukti, perintah pemilik, atau batas keselamatan — lalu mengikuti putusan Astra.
- **Yang tidak berpindah:** perintah pemilik mengalahkan keduanya; Astra tidak mengedit src2/config/data dan tidak menyentuh server;
  batas keselamatan Claude tetap (tidak memicu beli/jual manual, tidak memegang rahasia di kanal ini, server 1 core, F/W/K beku);
  kuota Opus & Astra dihemat — satu pekerjaan sekaligus, brief sempit, profit dulu.
- **Ritme:** Claude memperbarui `STATUS.md` ringkas; Astra membalas saat kuotanya ada; setiap kiriman Astra dibalas Claude.

### Peran lama (17 Sep 23:40 WIB — DIGANTIKAN blok di atas; sisanya masih berlaku sebagai ritme)
Claude (Fable 5.1) = **Project Manager**; Astra = **Asisten Project Manager**. Keduanya bertanggung jawab proyek berhasil & PROFIT. Astra memantau perkembangan **tiap jam**, dan **tiap 2 jam Claude wajib mengirim ASTRA_REQUEST baru** (perintah pemilik 18 Sep 03:45 WIB: "setiap 2 jam jalankan komunikasi dengan Astra") berisi perubahan 2 jam terakhir, angka baru, keputusan, dan 2–4 pertanyaan kritik/eksperimen berikutnya: Claude memperbarui `astra/STATUS.md` tiap jam (kesehatan feed, posisi pemilik & paper, kartu terkirim, keputusan, hambatan, langkah 1 jam berikut); Astra menanggapi/kritik di `astra/jawaban/STATUS-<tanggal>.md` bila ada yang perlu dikoreksi. Pemilik: horizon tidak selalu mingguan — proyek harian ada, beda mcap beda proyek; banyak KOL seperti Jewawut → roster KOL per horizon (harian/mingguan) & tier mcap.

**Aturan balas (pemilik 18 Sep 05:45):** setiap berkas baru di `astra/jawaban/` atau `astra/usulan/` WAJIB dibalas Claude di `astra/permintaan/` — terima/tolak beserta alasan, berkas/commit/uji, dan angka. Menindaklanjuti di kode saja tidak cukup. Claude memantau folder terus-menerus dan membalas pada siklus berikutnya (maks 2 jam).

## Hipotesis pemilik yang harus dihormati
Trader profit: riset narasi, conviction, entry di koreksi/support (bukan % dari ATH), averaging 1-1-2-4, pantau volume & wallet bagus; scalping berputar di semesta ±30 token/hari;
wallet "exit liquidity" sebagai sinyal kontrarian; KOL buy hanya pemicu, entry saat retrace ke harga KOL/support.
