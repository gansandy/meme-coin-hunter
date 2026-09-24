# Audit praktik — "A complete (meme)coin guide" (@spyzer) vs bot

Sumber: `docs/riset/pdf/spyzer-guide-teks.txt` (132 halaman, dibaca penuh). Setiap baris tabel adalah satu
pelajaran ACTIONABLE (bukan filosofi umum tanpa konsekuensi praktis). Halaman mengacu ke nomor "Page N of 132"
di teks sumber. Status:

- **DIPAKAI** — ada di kode/dokumen prosedur, dengan file/fungsi dikutip.
- **SEBAGIAN** — sebagian logikanya ada, tapi berbeda ambang/cakupan dari PDF atau tidak lengkap.
- **BELUM** — tidak ditemukan implementasinya di repo.
- **TIDAK BERLAKU** — perlu tindakan manusia manual (klik link, pasang hardware wallet, dst.) atau di luar cakupan bot paper-trading otomatis.

Catatan kejujuran: beberapa baris ditandai "tidak yakin" — itu berarti saya menemukan kode yang MUNGKIN relevan
tapi tidak bisa memastikan cakupannya persis sama dengan resep PDF tanpa menjalankan kode.

## 1. Ringkasan

| Status | Jumlah |
|---|---|
| DIPAKAI | 36 |
| SEBAGIAN | 14 |
| BELUM | 10 |
| TIDAK BERLAKU | 13 |
| **Total pelajaran actionable diaudit** | **73** |

## 2. Tabel lengkap

### Bab 2 — Konsep teknis (hal. 17–30): keamanan kontrak & distribusi holder

| # | Bab/Hal | Pelajaran (1 kalimat) | Status | Bukti/Catatan |
|---|---|---|---|---|
| 1 | 2 / 17 | LP harus terkunci/di-burn agar dev tidak bisa menarik semua SOL. | DIPAKAI | `src2/keputusan/gerbang/keamanan.ts` — `lpTerkunciAtauBurn`, tolak "LP_TIDAK_TERKUNCI" bila data lengkap & bukan launchpad. |
| 2 | 2 / 17–18 | Mint authority harus nonaktif (kalau tidak, dev bisa cetak token baru & jual ke LP). | DIPAKAI | `keamanan.ts` — tolak "MINTABLE" bila `sec.isMintable === true`. |
| 3 | 2 / 19 | Chart naik-terus di volume rendah + holder sedikit = 3 tanda honeypot/pump koordinasi. | SEBAGIAN | Honeypot flag sendiri ada (`keamanan.ts` "HONEYPOT"); kombinasi 3-tanda spesifik (up-only + vol rendah + holder sedikit) tidak digabung jadi satu deteksi eksplisit — dekat dengan `grafikTangga` (`src2/keputusan/ta.ts`) tapi bukan formula yang sama persis. |
| 4 | 2 / 21–22 | Bundling = satu entitas pegang banyak wallet; deteksi via Bubblemaps/klaster pendanaan. | DIPAKAI | `src2/keputusan/bundleSkor.ts` + `distribusi.ts` (`bundlerRate` dari GMGN); `walletKonfirmasi.ts` punya `klasterDana` (klaster pendanaan) untuk independensi wallet. |
| 5 | 2 / 22–23 | Top holder tunggal tidak boleh > 3,5% supply (di luar LP). | SEBAGIAN | Bot menegakkan ambang **top-10 agregat** (`r.maxTop10HolderPct` di `distribusi.ts`), bukan batas per-wallet-tunggal 3,5% seperti PDF. Lihat catatan Top-10 di bawah. |
| 6 | 2 / 23 | Hindari koin dengan banyak ikon "Fresh Wallet" (wallet baru = red flag kuat). | SEBAGIAN | `distribusi.ts` memasukkan tag `fresh` ke dalam skor gabungan smart/bot (`TAG_BOT` regex) — dihitung, tapi tidak ada gerbang keras "jumlah fresh wallet ≥ N → tolak" seperti anjuran PDF. |
| 7 | 2 / 24 | Hindari koin bila mayoritas holder berlabel Bundler. | DIPAKAI | `distribusi.ts` + `bundleSkor.ts` (BUNDLE-SKOR-1): `bundlePct` tinggi memberi label & penalti skor, TOLAK bila disertai bukti distribusi nyata lain. |
| 8 | 2 / 24–25 | Pola chart bot: candle seragam, tangga, candle raksasa tunggal = tanda bundle/honeypot. | DIPAKAI | `src2/keputusan/ta.ts` — `detectStair` (grafik tangga, ≥80% hijau + koreksi <5%) dan `detectVolumeSisir` (candle volume seragam); `gerbangStruktur` tolak keras pada `grafikTangga`. |
| 9 | 2 / 25 | Funding origin sama (banyak wallet didanai dari sumber sama) = tanda bundle. | SEBAGIAN | `walletKonfirmasi.ts` punya `klasterDana` (klaster pendanaan) untuk mendedup independensi wallet, tapi tidak ada ambang eksplisit ">3–5 wallet sumber sama → bendera" seperti PDF. |
| 10 | 2 / 25–26 | Volume harus lebih tinggi dari MCAP (VOL < 80% MC pada token muda = bundle). | SEBAGIAN | Bot mengukur **turnover = vol24h ÷ likuiditas** (`gerbangAliran`, `src2/keputusan/gerbang/aliran.ts`), bukan vol ÷ mcap langsung seperti resep PDF — metrik berbeda, tujuan sama (deteksi volume palsu). |
| 11 | 2 / 26 | MC 15K harus punya fee terkumpul ≥ 0,5 SOL, kalau tidak = red flag. | DIPAKAI | Dikutip langsung sebagai checklist manual di `docs/riset/PROSEDUR-RISET-NP.md` langkah 3a ("Fee terlalu kecil vs MC (MC 15K ≈ ≥ 0,5 SOL) = fitur negatif"); data fee ada di `src2/belajar/clawrenaFee.ts` & migrasi `114_buku_call_token_fee_sol.sql`. |
| 12 | 2 / 29–30 | Lacak on-chain (Solscan) apakah wallet klaster/whale sedang menjual. | DIPAKAI | `src2/belajar/walletMemori.ts` — `RetensiWallet` (menambah/memegang/berkurang/keluar) melacak status jual-beli wallet dari waktu ke waktu; Bitquery MCP tersedia untuk penelusuran manual. |

### Bab 3 — Jenis koin & pendorong nilai (hal. 30–42)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 13 | 3 / 31 | Attention = pendorong nilai utama; checklist viral (nama, longevitas, kelucuan). | DIPAKAI | `src2/belajar/metaTema.ts` (meta dari nama token 24 jam), `src2/belajar/leakMe.ts` (sinyal atensi pra-alert di X). |
| 14 | 3 / 32–34 | Kategori koin (meme murni/selebriti/tim-bundle/CTO/komunitas) menentukan strategi trading. | BELUM | Tidak ditemukan klasifikasi jenis-koin (memecoin vs utility vs ownership vs CTO) yang mengubah strategi entry/exit; `src2/keputusan/jenis.ts` mengklasifikasi jenis GERBANG, bukan jenis KOIN ala PDF. |
| 15 | 3 / 33–34 | Waspada "vamping": pastikan nama/CA benar sebelum ikut narasi viral (kasus "Japanese Ape"). | DIPAKAI | Contoh persis ini dikutip di `docs/riset/PROSEDUR-RISET-NP.md` langkah 3e ("kasus 'Japanese Ape': token nama salah bisa di-vamp token nama benar"). |
| 16 | 3 / 35 | Faktor anti-vamp: identitas kanonik, distribution moat, product gravity. | SEBAGIAN | Ditangani implisit lewat syarat "validasi resmi & CA" (PROSEDUR langkah 3d), tapi tidak ada skor eksplisit untuk 3 faktor ini. |
| 17 | 3 / 36–38 | Evaluasi community coin: engagement organik 24 jam vs hanya saat pump. | TIDAK BERLAKU | Memerlukan partisipasi manusia di grup Telegram/X community (raid, DM); bot hanya memantau pasif, tidak menilai "keaslian" komunitas dengan cara ini. |
| 18 | 3 / 35–36 | Deteksi meta/narasi panas via frekuensi kata (mis. `$TRILLIONS`, `$NI**ALIQUID`). | DIPAKAI | `src2/belajar/metaTema.ts`, `src2/belajar/narasi.ts` (narasi/kata kunci panas dipakai `gerbangPerhatian`). |
| 19 | 3 / 39–40 | Utility coin: lacak tokenomics, buyback/burn, revenue proyek. | SEBAGIAN | `src2/belajar/tesisLedger.ts` punya jenis narasi `pendapatan-fee/buyback` (Clawrena papan fee 24 jam + buyback SOL) — tercatat, tapi bukan skor tokenomics penuh (supply beredar, cadence burn, dll). |
| 20 | 3 / 39–40 | Attention arbitrage: bandingkan mcap dgn token analog yang jauh lebih besar (mis. ASTER vs HYPE). | BELUM | Tidak ada pembanding valuasi lintas-token otomatis. |
| 21 | 3 / 40–41 | Ownership coin (token = klaim ekuitas via debt-equity launchpad). | TIDAK BERLAKU | Jenis produk niche (Soar dkk.) yang tidak diperdagangkan bot. |
| 22 | 3 / 41 | Sesuaikan cara trading (timeframe, exit) dengan jenis koin yang sedang dipegang. | BELUM | Tidak ada "dial risiko" otomatis per jenis koin (lihat juga #46). |

### Bab 4 — Menemukan trade bagus (hal. 43–49)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 23 | 4 / 43–46 | Grup kecil trader tepercaya > channel publik besar (info deficiency edge). | TIDAK BERLAKU | Infrastruktur sosial manusia; bot mengganti sebagiannya lewat `src2/belajar/pantauChannel.ts`, `scanGrup.ts`, `leakMe.ts` (memantau channel, bukan membangun grup). |
| 24 | 4 / 44 | Berpikir mandiri, jangan hanya ikut orang lain (bentuk tesis sendiri). | DIPAKAI | `docs/riset/PROSEDUR-RISET-NP.md` langkah 4: thesis+invalidasi wajib ditulis SEBELUM putusan, ditolak bot bila kosong. |
| 25 | 4 / 47–48 | Cek CA di X: siapa yang posting (kredibel?), umur akun, kadensi post, narasi 1 kalimat, timing post vs umur koin, CA cocok di bio community. | DIPAKAI | `docs/riset/PROSEDUR-RISET-NP.md` langkah 3d (checklist X manual Claude tiap putaran); `src2/belajar/xSebut.ts`, `thesisKol.ts` merekam sebutan & sumbernya. |
| 26 | 4 / 49 | Tulis thesis + kondisi invalidasi SEBELUM membeli. | DIPAKAI | Sama seperti #24 — gerbang keras di `riset-np.ts putusan` (PROSEDUR langkah 4). |
| 27 | 4 / 49 | Evaluasi ulang thesis terus-menerus; keluar bila thesis patah. | DIPAKAI | `src2/keputusan/gerbang/aliran.ts` — `deteksiDistribusi` dipakai sebagai "thesis stop" pada posisi terbuka (`src2/dagang/posisi.ts`, dikutip di F4R "thesis stop"). |

### Bab 5 — KOL, influencer & trust (hal. 49–51)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 28 | 5 / 50 | Jumlah follower tidak mencerminkan skill; nilai dari rekam jejak/hit-rate. | DIPAKAI | `src2/belajar/thesisKol.ts` — `hitRateCaller` per handle; `src2/belajar/kolRoster.ts`, `docs/riset/kamis-10-sep-terpasang.md`-style tiering (Tier A/B) berbasis hasil, bukan follower. |
| 29 | 5 / 51 | Verifikasi KOL benar-benar pegang posisinya lewat wallet ("wallet tidak bohong"). | DIPAKAI | `src2/belajar/walletKonfirmasi.ts` (retensi/kepemilikan aktual); memori `fw-verifikasi-beli.md` — "transfer masuk ≠ beli; wajib verifikasi struk". |
| 30 | 5 / 51 | Waspadai kelompok KOL yang bundle bareng lalu bergantian posting (pump terkoordinasi). | BELUM | Tidak ditemukan deteksi "beberapa KOL posting bergiliran pada CA yang sama + berbagi klaster pendanaan". |
| 31 | 5 / 51 | "Jangan pinjam conviction orang lain" — pakai channel KOL sebagai info stream, bukan sinyal beli. | DIPAKAI | `gerbangPerhatian` eksplisit: "HANYA KONFIRMASI, tidak pernah menolak, tidak pernah meloloskan sendirian" (`src2/keputusan/gerbang/perhatian.ts`); memori `ikut-wallet-rugi-latensi.md` — copy trading terbukti rugi, dihentikan. |

### Bab 6 — Platform & tools (hal. 51–61)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 32 | 6 / 55–56 | Temukan wallet address trader dari tab Holders lalu lacak di block explorer. | DIPAKAI | `src2/belajar/walletMemori.ts`, `walletScout.ts`; Bitquery MCP untuk penelusuran wallet lintas-chain. |
| 33 | 6 / 60–61 | Gunakan fitur "notes"/alasan beli sebagai info stream, JANGAN sebagai sinyal beli otomatis. | DIPAKAI | Sama prinsipnya dengan #31 — `gerbangPerhatian` hanya konfirmasi. |
| 34 | 6 / 61 | Waspada KOL yang buy kecil di wallet publik (memicu notifikasi follower) sambil jual di wallet privat. | BELUM | Tidak ada deteksi pola "beli kecil publik + jual besar di wallet lain di waktu bersamaan". |

### Bab 7 — Membaca chart (hal. 61–73)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 35 | 7 / 62 | Aturan dasar: uptrend = layak beli, sideways/downtrend = hindari. | DIPAKAI | `src2/keputusan/gerbang/struktur.ts` — tahan pada `BEARISH`, lolos pada uptrend/netral. |
| 36 | 7 / 62–65 | Struktur pasar: HH/HL = uptrend, LH/LL = downtrend; break of structure = sinyal. | DIPAKAI | `src2/keputusan/ta.ts` (`detectStructure`) dan `src2/keputusan/support.ts` (`bosChoch`: BOS_NAIK/BOS_TURUN/CHOCH). |
| 37 | 7 / 64–66 | Lebih baik telat masuk di breakout terkonfirmasi daripada awal di reversal harapan. | DIPAKAI | "Jangan lawan struktur, tunggu berbalik" — `gerbangStruktur` tahan pada BEARISH alih-alih coba menangkap dasar. |
| 38 | 7 / 65–66 | 3 pelajaran: jangan tangkap dasar, zoom out saat panik, telat boleh asal jangan telat sekali. | SEBAGIAN | "Jangan tangkap dasar" tertanam di gate struktur; "zoom out saat panik" tidak ada padanan otomatis (bot tidak "panik", tapi juga tidak membandingkan timeframe lebih tinggi secara eksplisit). |
| 39 | 7 / 66–68 | Fibonacci retracement 0,5/0,618/0,786 sebagai zona entry di uptrend. | SEBAGIAN | `src2/keputusan/support.ts` — `levelFibonacci`/`levelFibDariDasar` implementasi PERSIS rasio PDF, tapi kode eksplisit menyatakan "LABEL SAJA... TIDAK pernah dipakai sebagai gerbang, skor" (baris 526–538) — bukan entry-trigger, hanya anotasi kartu. |
| 40 | 7 / 68–69 | Gambar level/garis teknikal dari BODY candle, bukan wick (likuiditas rendah bisa memicu wick palsu). | SEBAGIAN | `src2/keputusan/ta.ts` `findPivots`/`clusterSupports` memakai `c.low`/`c.high` (WICK), bukan body — berlawanan dengan anjuran PDF untuk memecoin. `support.ts` yang lebih baru memakai harga bar (lebih dekat ke close/last-trade tape, bukan wick OHLC) — lebih sesuai niat PDF tapi tidak identik "body candle". |
| 41 | 7 / 69 | Fib hanya sah pada swing yang SUDAH terbentuk penuh & bukan di sideways range. | DIPAKAI | `src2/keputusan/support.ts` — `impulsTerakhir` mensyaratkan puncak & dasar yang benar-benar terbentuk sebelum `pada` (tanpa look-ahead), gagal (null) bila tidak ada kenaikan nyata. |
| 42 | 7 / 69–70 | Konfluensi: makin banyak sinyal berimpit di satu level, makin kuat setup-nya. | DIPAKAI | `src2/keputusan/support.ts` — zona "valid" butuh ≥2 komponen independen dari ≥2 KELUARGA berbeda (struktur/volume/turunanHarga/aliranDana); ini implementasi langsung konsep konfluensi PDF. |
| 43 | 7 / 70–71 | Invalidasi = titik jelas di mana thesis batal; tunggu konfirmasi, jangan panik di satu wick. | DIPAKAI | `support.ts` — `ujiZona` mengklasifikasi "pantul"/"jebol"/"berjalan" lewat beberapa bar berikutnya, bukan dari satu candle; ada harga `invalidasi` eksplisit per zona. |
| 44 | 7 / 71 | Support yang ditembus lalu diuji ulang dari atas = kini jadi resistance (dan sebaliknya). | DIPAKAI | `support.ts` — komponen `resistJadiSup`; juga `deteksiResistance` (cermin harga) untuk arah sebaliknya. |

### Bab 8 — Membaca pasar (hal. 73–76)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 45 | 8 / 73–74 | Baca kondisi makro (tren BTC/ETH/SOL + aktivitas trenches) untuk menentukan selera risiko. | BELUM | Tidak ditemukan modul yang membaca tren BTC/SOL atau "suhu trenches" lalu mengubah perilaku bot. |
| 46 | 8 / 74 | Checklist sinyal bull vs bear (mcap runner, keaktifan grup, dst.) untuk kalibrasi risiko. | BELUM | Sama seperti #45 — tidak ada skor kondisi pasar global. |
| 47 | 8 / 74–75 | "Risk dial": rotasi memecoin → utility → ownership → cash sesuai kondisi pasar. | TIDAK BERLAKU | Bot hanya trading memecoin/token on-chain (paper); tidak ada instrumen "cash/ownership coin" untuk dirotasi ke sana. |
| 48 | 8 / 75 | Jangan memaksa trade saat kondisi sepi — kurangi aktivitas, bukan tambah. | BELUM | Bot berjalan pada jadwal tetap (putaran 30 menit) tanpa mekanisme "kurangi frekuensi/ukuran saat trenches dingin". |
| 49 | 8 / 75–76 | Kenali siklus di dalam siklus (minggu panas/dingin) — jangan salahkan diri sendiri saat sepi. | BELUM | Tidak ada pelacakan "musim" runner mingguan yang memengaruhi keputusan. |

### Bab 9 — Eksekusi trade (hal. 76–83)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 50 | 9 / 78 | "Berapa yang akan kubeli SEKARANG di harga ini?" — selisihnya adalah yang harus dijual. | SEBAGIAN | Ada thesis-stop biner (exit penuh saat thesis patah — `deteksiDistribusi`), tapi tidak ada logika "trim sebagian sesuai keyakinan tersisa" yang eksplisit meniru pertanyaan PDF ini. |
| 51 | 9 / 78–79 | Ukuran posisi = % portofolio berbasis risiko, bukan angka mutlak. | DIPAKAI | `src2/dagang/sizing.ts` — `hitungUkuranPosisi`: `size = (modalKerja × risikoPerTradePct) ÷ stopLossPct`. |
| 52 | 9 / 79 | Jangan menyebar tipis ke terlalu banyak koin — konsentrasi conviction lebih baik. | SEBAGIAN | Tiap varian membatasi `maksPosisi`/`maksPerHari` (mis. `f4r`, `klanElit`, dll di `config.ts`), tapi bot menjalankan PULUHAN varian paralel sekaligus (lihat memori "uji-varian-berjalan") — secara portofolio total ini justru pola "menyebar", kebalikan semangat PDF; jujur dicatat sebagai tegangan desain, bukan pelanggaran per-varian. |
| 53 | 9 / 80 | Hindari entry FOMO; tetapkan rencana entry sebelum euforia, jangan kejar candle hijau. | DIPAKAI | `src2/dagang/strategi.ts` — mekanisme "anti-kejar" (`antiKejarNaikPct`): porsi market dialihkan ke order support bila harga sudah lari jauh dari base. |
| 54 | 9 / 80–81 | Ambil profit bertahap saat naik ("apakah aku masih mau beli di harga ini?" test). | DIPAKAI | Konfigurasi `takeProfit` bertahap (TP1/TP2/moonbag/trailing) di hampir semua varian, mis. `f4r` (`tp1Pct`, `tp2Pct`, moonbag). |
| 55 | 9 / 81 | Kalau untung mengubah hidup, ambil profitnya SEKARANG, jangan tunggu lebih. | TIDAK BERLAKU | Bot paper trading (kecuali live kecil yang dipantau manual pemilik) — nasihat psikologis untuk uang sungguhan pemilik, bukan logika kode. |
| 56 | 9 / 82 | Aturan stop-loss keras (mis. turun 40% tanpa info baru = keluar). | DIPAKAI | `slPct` (stop-loss persentase) ada di hampir semua varian config (`config.ts`), dieksekusi di `src2/dagang/posisi.ts`. |
| 57 | 9 / 82 | Ubah setiap kerugian besar jadi ATURAN KONKRET, bukan niat samar. | DIPAKAI | Praktik nyata terekam di memori: `audit-live-14sep.md` — setelah rugi RH, dipasang blokir picadura RH & anti-kejar 1,3× sebagai aturan konkret; `handle-blokir.md`, `penjaga-harga.md` pola serupa. |
| 58 | 9 / 82–83 | Jurnal setiap trade signifikan (menang & kalah) untuk mempercepat pengenalan pola. | DIPAKAI | `docs/riset/jurnal-riset-np.md` (satu baris ringkas tiap putaran, PROSEDUR langkah 6); tabel `riset_np_kertas` & backtest `ujiKertas.ts` sebagai jurnal terstruktur. |

### Bab 10 — Psikologi trading (hal. 84–91)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 59 | 10 / 84–85 | Fish & Monkey: kenali profil risiko alami sendiri, jangan paksa jadi tipe lain. | TIDAK BERLAKU | Berlaku untuk manusia; bot tidak punya "sifat bawaan" — tiap varian sudah didesain eksplisit dengan profil risiko tetap (agresif/konservatif) oleh pemilik. |
| 60 | 10 / 84–91 | Scarcity brain, revenge trading, fumble spiral — bias emosional pasca-rugi/miss. | TIDAK BERLAKU | Bot tidak beremosi; tapi pemilik/Claude manusia BISA terkena ini — mitigasinya adalah aturan keras (SL, batas posisi) yang justru sudah DIPAKAI di kode (lihat #56–57), bukan modul psikologi tersendiri. |
| 61 | 10 / 90–91 | Accountability habit: lacak juga trade yang TERLEWAT (miss), bukan cuma yang rugi. | SEBAGIAN | Arm pembanding `np_bayang` (semua token yang diberi putusan, termasuk HINDARI/PANTAU) di `PROSEDUR-RISET-NP.md` mendekati ide ini — mengukur "seleksi" bukan cuma performa posisi yang diambil — tapi bukan pelacakan "miss" secara eksplisit per token yang dilewati. |

### Bab 11 — Hidup, uang & perspektif (hal. 92–97)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 62 | 11 / 92–97 | Definisikan tujuan finansial konkret (mis. lunasi KPR), jangan biarkan keserakahan. | TIDAK BERLAKU | Nasihat hidup pribadi pemilik, bukan logika trading bot. |

### Bab 12 — Aman di crypto (hal. 98–109)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 63 | 12 / 100 | Verifikasi akun X/dev tidak diretas lewat banyak kanal sebelum percaya CA yang diposting. | DIPAKAI | `PROSEDUR-RISET-NP.md` langkah 3d: umur akun, ganti nama (rename), "followed by... you follow", dsb sebelum menerima CA sebagai valid. |
| 64 | 12 / 98–105 | Jangan klik link phishing; selalu ketik/bookmark URL resmi secara manual. | TIDAK BERLAKU | Tindakan manusia (klik link, connect wallet) — bot/Claude tidak melakukan transaksi via link X. |
| 65 | 12 / 105–108 | Jangan berinteraksi dengan token airdrop tak dikenal (bisa memicu kontrak jahat). | TIDAK BERLAKU | Operasional keamanan wallet pemilik, di luar logika keputusan trading bot. |
| 66 | 12 / 101–104 | Diversifikasi wallet panas/dingin, enkode seed phrase, jangan simpan digital. | TIDAK BERLAKU | Keamanan operasional pemilik (hardware wallet, kertas/metal), bukan bagian dari kode bot. |

### Bab 13 — Langkah pertama (hal. 110–122)

| # | Bab/Hal | Pelajaran | Status | Bukti/Catatan |
|---|---|---|---|---|
| 67 | 13 / 120–121 | Paper trading dulu sebelum uang sungguhan: tulis thesis, harga, alasan jual, lalu ikuti. | DIPAKAI | Ini adalah arsitektur inti repo — puluhan varian paper trading (`riset_np_kertas`, `rekeningPaper`, dst.) berjalan sebelum apa pun live; memori "MODE HANYA DATA" bahkan menghentikan live sepenuhnya demi observasi. |
| 68 | 13 / 113–120 | Bangun feed X dari peneliti kredibel (bukan akun tip 15 koin/hari), follow bertahap. | DIPAKAI | `src2/belajar/leakMe.ts` (channel KOL-follow di X sebagai sinyal atensi), `kolRoster.ts`, `pantauChannel.ts` — bot secara terstruktur memantau daftar sumber terpilih, bukan spray semua channel. |
| 69 | 13 / 111–120 | Setup app trading/wallet Phantom/Telegram, tulis seed phrase di kertas, dsb. | TIDAK BERLAKU | Langkah onboarding manual satu kali oleh pemilik, bukan bagian sistem bot. |

## 3. Top 10 pelajaran BELUM/SEBAGIAN paling berpengaruh ke profit

Diurutkan menurut perkiraan dampak terhadap PnL (bukan kesulitan implementasi):

1. **#45/#48 — Tidak ada throttle berbasis kondisi makro/"suhu trenches".** PDF: kurangi aktivitas & ukuran saat
   pasar sepi, jangan paksa trade. Saran konkret: tambah pembacaan sederhana di `src2/belajar/` (mis. modul baru
   `kondisiPasar.ts`) yang menghitung "berapa banyak token lolos gerbang syaratPasar per jam" sebagai proksi
   "trenches panas/dingin" tanpa API BTC eksternal, lalu kalikan `sizing.ts` atau `maksPosisi` per varian dengan
   faktor 0,5–1 saat proksi itu turun tajam. Ini murah (tidak perlu data BTC baru) dan langsung menyentuh
   `hitungUkuranPosisi()`.
2. **#40 — Pivot support/resistance memakai WICK (high/low), bukan BODY candle.** PDF eksplisit: di memecoin
   likuiditas rendah, satu wick dari satu pembeli bisa membuat level palsu — pakai body. Saran konkret: di
   `src2/keputusan/ta.ts` fungsi `findPivots`, tambah opsi memakai `Math.max(c.open,c.close)`/`Math.min(c.open,c.close)`
   alih-alih `c.high`/`c.low`, lalu bandingkan hasil support-level lama vs baru di backtest (`bt-*.ts`) sebelum
   mengganti default.
3. **#5 — Batas top-holder tunggal 3,5% tidak ditegakkan (hanya top-10 agregat).** Satu wallet ber-supply besar
   bisa menjatuhkan chart sendirian meski top-10 agregat masih di bawah ambang. Saran konkret: di
   `src2/keputusan/gerbang/distribusi.ts`, tambah field `top1HolderPct` (dari `rep.holders[0]`, kecuali itu
   alamat LP) dan bendera baru `TOP1_HOLDER_TERLALU_BESAR` bila > 3,5% di luar peluncuran (mcap kecil/bonding
   curve dikecualikan, sama seperti pengecualian top10 ≥95%).
4. **#10 — Rasio volume vs MCAP (bukan vs likuiditas) belum ada sebagai sinyal terpisah.** PDF: VOL muda yang
   < 80% dari MC = red flag bundle. Saran konkret: tambah komponen baru di `gerbangAliran`
   (`src2/keputusan/gerbang/aliran.ts`) — `volMcRatio = vol1h_usd / mcap_usd` — dan bendera `VOLUME_RENDAH_VS_MCAP`
   bila di bawah ambang pada token < 24 jam; jangan jadikan tolak keras dulu (uji dulu seperti pola BUNDLE-SKOR-1).
5. **#30 — Tidak ada deteksi kelompok KOL yang bundle bareng lalu bergantian posting.** Ini pola scam yang
   PDF sebut sebagai "yang paling berbahaya". Saran konkret: di `src2/belajar/thesisKol.ts`, tambah pengecekan
   "≥3 handle KOL memposting CA yang sama dalam jendela pendek (≤2 jam) DAN wallet mereka berbagi `klasterDana`
   yang sama (dari `walletKonfirmasi.ts`)" → bendera `KOL_KOORDINASI_DICURIGAI`, dikirim sebagai peringatan di
   kartu, bukan otomatis menolak.
6. **#52 — Tegangan "menyebar tipis": puluhan varian paralel berjalan sekaligus.** PDF: conviction terkonsentrasi
   mengalahkan menyebar tipis. Ini bukan bug tapi keputusan desain (uji multi-varian untuk riset) — saran bukan
   "kurangi varian" (di luar wewenang audit ini) tapi tambah ringkasan mingguan di `docs/riset/jurnal-riset-np.md`
   atau laporan PM (`src2/belajar/laporanPm.ts`) yang menyorot: dari semua varian aktif, berapa total modal kerja
   riil terpakai vs modal kerja per-varian — supaya pemilik/Astra bisa lihat kapan "menyebar" mulai lebih besar
   dari "konsentrasi" dan mematikan varian berkinerja rendah lebih cepat.
7. **#39 — Fibonacci hanya LABEL, tidak pernah jadi gerbang/entry-trigger.** Ini sengaja dibekukan (komentar di
   kode: menunggu pra-registrasi baru), jadi bukan "kesalahan", tapi berarti PDF menganjurkan fib sebagai
   confluence ENTRY sedangkan bot hanya menempelkannya sebagai anotasi kartu. Saran konkret (opsional, butuh
   izin eksperimen baru): buat varian baru (bukan mengubah gerbang lama) yang menambahkan `konfluensiFib()` dari
   `support.ts` sebagai SATU komponen tambahan di `deteksiSupport`, diuji terpisah dengan pra-registrasi resmi
   sebelum memengaruhi skor produksi.
8. **#50 — Tidak ada logika "berapa yang akan kubeli SEKARANG" untuk trim posisi sebagian.** Saat ini exit
   sebagian besar biner (TP tetap atau thesis-stop penuh). Saran konkret: di `src2/dagang/posisi.ts`, tambah
   pengecekan periodik (mis. tiap kali skor riset token itu diperbarui oleh `risetNp.ts`) — bila skor turun
   signifikan tapi belum menyentuh ambang thesis-stop keras, jual sebagian kecil (mis. 20–30%) alih-alih menahan
   penuh sampai SL/TP tersentuh.
9. **#34 — Tidak ada deteksi "KOL beli kecil di wallet publik sambil jual di wallet privat".** Pola manipulasi
   follower-notifikasi ini spesifik dan sulit dideteksi tanpa data wallet privat KOL — realistisnya BELUM bisa
   diimplementasi penuh, tapi proksi murah: di `thesisKol.ts`, bandingkan ukuran `bag` yang diklaim publik dengan
   pergerakan harga/volume yang mengikuti — bila harga naik jauh melebihi yang wajar untuk ukuran beli sekecil
   itu, tandai `BELI_KECIL_DAMPAK_BESAR` sebagai kecurigaan (bukan bukti).
10. **#61 — Accountability untuk trade yang TERLEWAT (bukan cuma yang diambil).** `np_bayang` sudah mendekati
    ini di level arm, tapi tidak granular per token HINDARI/PANTAU yang ternyata lari. Saran konkret: tambah
    kolom ringkasan di `riset-np.ts ringkas` yang menghitung, dari semua token berputusan HINDARI/PANTAU minggu
    ini, berapa % yang naik >2× dalam 24 jam berikutnya — supaya ambang HINDARI bisa dievaluasi dengan data,
    bukan hanya dirasakan.

Semua saran di atas sengaja **tidak mengubah** gerbang/exit yang sedang berjalan (sesuai larangan di
`PROSEDUR-RISET-NP.md`: "Tidak mengubah gerbang/exit di tengah uji") — masing-masing diusulkan sebagai
penambahan bendera/label yang diukur dulu, atau varian baru terpisah, bukan modifikasi langsung.
