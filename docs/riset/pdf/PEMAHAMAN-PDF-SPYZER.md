# PEMAHAMAN PENUH: "A complete (meme)coin guide" — @spyzer (132 hlm) → kerangka keputusan trading Claude

Dibaca utuh oleh Claude (Opus) 24–25 Sep 2026, bab 1–13 + daftar bacaan. Ditulis sebagai ATURAN YANG SAYA PAKAI saat meriset/memutuskan,
parafrase (bukan salinan). Angka dari PDF ditandai [PDF]; bukti data kita ditandai [DATA]; konflik ditandai ⚠️.
Terkait: docs/riset/metode-trader/PLAYBOOK-FUNDAMENTAL-MASUK.md, audit-praktik-pdf.md (73 ajaran vs bot), bacaan-lanjutan-1/2.md.

## INTI SATU KALIMAT
Harga memecoin = ATENSI yang mengalir lebih cepat dari pasar menyadarinya. Edge = informasi yang belum diketahui orang lain (information
deficiency) + mengenali token yang BENAR (pemimpin, bukan tiruan/bundel) + eksekusi disiplin (tesis tertulis, ukuran sesuai keyakinan,
ambil profit bertahap). Manajemen trade > entry.

## 1. MEKANIKA (bab 2) — wajib paham supaya tidak dijebak
- Harga = rasio isi LP (SOL : token). Beli mendorong harga naik sepanjang order (slippage); order orang lain sebelum kita = slippage eksternal.
  Satu beli $1.000 = empat beli $250 dampak totalnya (hanya waktunya beda).
- MC = suplai × harga; kepemilikan % = nilai pegangan ÷ MC. TVL/likuiditas kecil → beli/jual kecil menggerakkan harga besar; MC ≠ uang yang bisa dijual
  (jual besar di pool tipis = harga turun tiap irisan).
- Token di luar launchpad: LP HARUS terkunci, mint & freeze authority DIMATIKAN (cek rugcheck). Pump.fun/Bonk menangani ini otomatis; bonding curve →
  graduation/migrasi ke pool DEX.
- HONEYPOT = chart indah naik terus + volume rendah + holder sedikit (3 tanda merah) → hindari seindah apa pun.
- Keamanan dompet: seed phrase = kunci master; "wallet baru" dari seed yang sama ikut bocor. Pisahkan dompet trading & dompet navigasi. (Bot: kunci
  Jupiter terpisah, ditaruh pemilik.)

## 2. DETEKSI BUNDEL/MANIPULASI (bab 2) — gerbang sebelum apa pun
| Cek | Ambang [PDF] | Di bot |
|---|---|---|
| Top holder non-LP | ≤ 3,5 % suplai per dompet | gerbang riset (i) & rug/bundle |
| Fresh wallet (daun hijau) | "beberapa" fresh wallet di new pair → hindari | DataScan freshPct |
| Ikon bundler | MAYORITAS holder bertanda bundler → hindari (sebagian wajar) | bundleSkor |
| Sumber dana | > 3–5 dompet didanai sumber sama ± jam sama → bundel | walletKonfirmasi.klasterDana |
| Volume vs MC | token muda: VOL ≥ MC; VOL < 80 % MC = hampir pasti bundel | PY-FEEHIDUP/vol-MC |
| Fee | MC $15K harus > 0,5 SOL fee dibayar | global fee (GMGN total_fee) |
| Pola chart bot | candle identik; candle raksasa instan + dev buy besar; hanya candle raksasa; "tangga" | belum otomatis → riset manual |
| Bubblemaps | klaster kuning besar (50–80 % suplai) = bundel penuh | belum (riset manual) |
- Bundel TIDAK selalu jahat (tim menahan suplai = supply control) — yang menentukan niat; tapi "99 % trader on-chain kalah oleh bundel" [PDF].
  ⚠️ [DATA] 4/20 runner kita tetap 22–335× meski bundler > 30 % → bundle rate bukan saringan tunggal; kombinasikan dengan fee/VOL/top holder.
- Cara cek klaster menjual: Bubblemaps → dompet klaster → Solscan Balance Changes difilter CA.

## 3. JENIS KOIN & PENGGERAK NILAI (bab 3)
Semua jalan menuju ATENSI + akrual nilai, lewat mekanisme berbeda — tentukan jenisnya dulu karena variabel, horizon, dan exit berbeda:
1. **Meme viral (hewan/kejadian/kalimat/angka/karakter/parodi)**: nilai = atensi; gap antara viralitas & tren koin = inefisiensi yang dipanen.
   Checklist: nama resmi? viralitas tahan lama/spesial? lucu? orang akan beli di 2× harga sekarang? SUDAHKAH INI KOIN YANG BENAR?
2. **Selebriti/koin resmi** ($TRUMP): tidak masuk akal secara nilai, tapi "trade dengan pasar, bukan setuju dengan pasar".
3. **Koin tim/bundel terencana**: meme lama/tak viral yang naik tinggi → kemungkinan dibundel tim; baik-buruk tergantung niat.
4. **CTO** (community takeover, $WIF): komunitas mengambil alih setelah dev pergi; bisa ke miliaran tanpa katalis luar.
5. **Community coin (permainan panjang)**: bundler sudah tersaring, komunitas aktif di semua jam (bukan hanya saat pump), konten asli,
   inti yang tetap posting saat −50 %. Raiding & onboarding. Pump.fun poll: 81,5 % memilih "community conviction". Meme miliaran = komunitas
   keras + meme abadi + diluncurkan tepat sebelum bull run.
6. **Utility**: akrual (buyback, burn, revenue, pemakaian). Tetap atensi bisa dominan: $ASTER = "DEX Binance vs Hyperliquid, selisih 120×" —
   makin mudah dijelaskan satu kalimat, makin besar potensinya.
7. **Ownership coin** (Soar/$CPT): token = utang ekuitas perusahaan; valuasi proyeksi vs IPO/akuisisi; horizon panjang.
- **VAMPING**: koin lain dengan narasi sama merebut kepemimpinan (nama salah sebelum nama resmi keluar, launchpad beda). Contoh PDF: "Japanese Ape"
  $550K → nama asli ape dicari di situs kebun binatang → koin nama asli $75K → $750K dalam 1 jam, koin salah turun.
  Tahan-vamp = identitas kanonik (dev/kreator dikenal), moat distribusi (platform menampilkannya sebagai pemimpin), gravitasi produk.
- **Attention arbitrage** di dalam crypto: kata yang paling sering diulang di narasi besar jadi meme ($TRILLIONS dari Plasma; "Hyperliquid killer").
  → Bot: detektor katalis menangkap tiruan; riset: hitung kata yang diulang di pengumuman besar hari ini.

## 4. MENEMUKAN TRADE (bab 4)
- Grup chat kecil tepercaya > channel publik 50K (asimetri informasi di token baru: dev pernah rug? akun diretas?). Kasus PDF: teman menemukan Discord
  dev yang bilang akunnya diretas → jual 10 mnt sebelum bundel dibuang.
- Berpikir mandiri; baca di luar crypto (yen carry trade, kelangkaan barang mewah).
- Cari koin di X (CA & ticker, tab Top & Latest; lewati posting bot "join TG, sudah Nx"): siapa yang kredibel (akun kecil dengan tesis > akun besar
  shill)? verifikasi dompetnya MEMEGANG (bio/Solscan/fomo) — "wallets don't lie, people do"; poster yang menjual sambil bullish = merah; beli 3 hari
  lalu & masih posting = perhatikan. Narasi satu kalimat? Umur posting tertua vs umur koin (masih awal?). X community: CA di bio, pinned post.
  Dev punya akun? (untuk utility: di situlah riset sebenarnya).
- Contoh neobank: koin 15 mnt, $200K; dev membangun neobank, diikuti orang reputasi, penasihat neobank lain yang koinnya $50M, akun tidak diretas
  (dikonfirmasi) → selisih 250× → $2K jadi $40K.
- **Tulis 1–2 kalimat: kenapa beli & apa yang membuat jual — sebelum beli.** Tidak bisa → jangan beli.

## 5. KOL (bab 5)
- Follower ≠ kemampuan (satu "lotre" bisa menghasilkan ribuan follower; follower bisa dibot). Nilai dari rekam jejak & kejujuran (update buruk juga).
- Bahaya terbesar: KOL membundel dari peluncuran lalu bergiliran posting → tampak organik → kamu exit liquidity. "Jangan pinjam keyakinan".
- Saat KOL cukup yakin untuk posting publik, biasanya SUDAH berposisi. Pakai channel sebagai ARUS INFORMASI, bukan sinyal beli.
- fomo: orang besar beli di dompet pribadi dulu, lalu beli kecil di akun fomo (notifikasi ke pengikut), jual dari dompet pribadi.
  ⚠️ [DATA] konfirmasi: copy alert/wallet mentah RUGI; yang positif = konfluensi beberapa KOL tak terkait (kartu conviction), bukan satu KOL.

## 6. MEMBACA CHART (bab 7)
- Satu pertanyaan: naik, turun, atau datar? Naik = mungkin beli; datar = mungkin tidak; turun = kemungkinan tidak; turun→naik = mungkin.
- Struktur: uptrend = HH & HL; downtrend = LL & LH. Tembus HL terakhir = struktur patah ke bawah (jual/kurangi); tembus LH terakhir = patah ke atas
  (mulai menarik). "Terlambat tapi terkonfirmasi > awal berharap pembalikan" — tapi jangan TERLALU terlambat (bandingkan narasi sejenis,
  cek top holder besar mulai jual).
- Timeframe: koin baru = chart detik; beberapa hari = garis/zona mulai bermakna (harga punya memori).
- Fib: tarik dari low → high sesudah swing terbentuk; zona masuk 0,5–0,786 (0,618 emas); memecoin = BADAN ke badan, bukan wick (wick = satu orang);
  jangan di range datar; konfluensi (support lama, trendline, angka bulat, area volume) = 2 sinyal tradable, 3+ keyakinan tinggi.
- Invalidasi: tutup di bawah 0,786 / HL patah; memecoin sering overshoot → tunggu reaksi, jangan satu candle. Flip: tembus bawah lalu retest ditolak = selesai.
- Tesis dulu (narasi, dev, on-chain, komunitas), chart untuk menentukan titik masuk.
  ⚠️ [DATA] aturan harga murni (gelombang kedua/breakout konsolidasi −20 %; runner-dip gagal OOS) gagal di data kita → chart hanya sebagai
  pelengkap tesis, sesuai PDF sendiri ("chart confirms or challenges the thesis").

## 7. MEMBACA PASAR (bab 8)
- Indikator: harga BTC/ETH/SOL + kondisi on-chain (seberapa tinggi koin baru mencapai MC: 5–10M rutin = panas; top di 500K lalu mati = dingin;
  grup ramai/sepi; orang awam bertanya lagi?).
- Mode risiko tinggi (lebih banyak modal/waktu/setup agresif) vs rendah (lebih sedikit, lebih kecil, lebih banyak hidup di luar). Saat buruk:
  LINDUNGI MODAL. Jangan paksa trade di pasar mati (makin banyak trade saat sepi = kebalikan yang benar). Siklus di dalam siklus.
- Dial risiko: meme ↔ utility ↔ ownership ↔ kas, geser sesuai kondisi.
- Game makin sulit (sniper, multiwallet 5 dtk setelah berita) → edge informasi makin penting.
  → [DATA] riset 15 mnt mencatat "suhu pasar" (>80 % kandidat mati = maks 1 ENTRY); kartu siang WIB jelek, malam bagus.

## 8. EKSEKUSI (bab 9) — "manajemen trade > entry"
- Tesis tertulis = mengukur seberapa besar keunggulan informasimu. Tiap info baru: "tesis awal masih utuh?" Ya = tahan, tidak = bertindak.
- Trade terbaik = INFORMATION DEFICIENCY (tahu sesuatu yang hampir tak ada yang tahu & akan membuat mereka beli). Contoh: dev AI Minecraft —
  akun Reddit lama + pengikut bereputasi + rumor Discord → masuk besar sebelum publik.
- Hari 1 vs hari 7 = pertanyaan berbeda (legit/segar/awal? → tim membangun/produk/komunitas tumbuh?). **"Kalau baru menemukan sekarang, beli berapa?
  Selisih dengan yang dipegang = yang dijual."** Jangan pegang tesis peluncuran lewat masa berlakunya.
- Ukuran: % portofolio, bukan angka absolut; "kalau ke nol, besok masih bisa trading normal?"; ukuran menurut keyakinan (info eksklusif = besar;
  info publik + keunggulan hanya waktu = kecil). Konsentrasi > menyebar ke 20 koin.
- Hindari masuk FOMO: "Beli ini sekarang kalau belum pernah lihat chart?" Late entry disengaja (tesis) ≠ mengejar (emosi).
- Ambil profit BERTAHAP: sebagian saat untung bagus, sebagian saat euforia, sisanya jalan bila tesis ≈ harga masih utuh. Rencana sebelum beli.
  Untung mengubah hidup = ambil SEKARANG (roundtrip penulis: $1 jt → $17).
- Potong rugi: rugi besar = kelemahan proses (bundel tak dicek, tesis lemah, ukuran terlalu besar). Aturan keras: turun 40 % TANPA info baru =
  pasar memberi tahu sesuatu. Setelah rugi: jangan balas dendam, jangan berhenti total — ubah jadi ATURAN spesifik.
  ⚠️ [DATA] untuk kartu conviction, stop −50 % dan potong cepat MEMPERBURUK hasil (pemenang sering turun dulu). Jalan tengah: stop hanya bila
  tesis patah/info buruk, bukan harga semata (sesuai kalimat PDF "tanpa info baru" → cek dulu info).
- Jurnal trade (terutama rugi) — bot kita: jurnal-riset-np.md + buku_call + paper per arm.

## 9. PSIKOLOGI (bab 10) — berlaku juga untuk direktur bot
- Fish (stabil) vs Monkey (moonshot) — kenali tipe; jangan berganti tipe karena frustrasi. Bot: dua jalur (conviction 3× = fish-ish; katalis/moonbag = monkey).
- Scarcity brain: memegang pemenang terlalu lama/menjual terlalu cepat/oversize/menahan posisi mati. Obat: jaring pengaman dulu; berpikir skenario;
  ukur seolah portofolio sudah besar; hitung biaya peluang modal mati.
- Fumble spiral: ketinggalan satu runner → mengejar yang berikutnya → rusak. "Peluang berlimpah."
- Akuntabilitas: kelewatan trade yang jelas harus diambil juga dihitung kegagalan (tanya kenapa, ubah proses).
- Optimisme delusional + bersenang-senang + biarkan orang lain.

## 10. HIDUP & UANG (bab 11)
- Generasi terkunci dari jalan kekayaan tradisional → taruhan asimetris rasional; tetapi definisikan tujuan (contoh: hapus/kecilkan KPR) SEBELUM uang datang;
  1 jt vs 2 jt beda kecil untuk hidup → jangan pertaruhkan yang pertama untuk yang kedua. Jangan pamer jumlah.

## 11. KEAMANAN (bab 12) & LANGKAH PERTAMA (bab 13)
- Phishing/URL mirip, support palsu, DM ramah berujung tautan, akun X diretas memposting CA, honeypot, airdrop palsu (jangan interaksi), CEX bisa membekukan.
  Hot wallet minimal, cold wallet untuk simpanan, seed di kertas/logam, dienkode, multisig untuk besar; jangan beri tahu jumlah.
- Mulai kecil (setoran pertama = uang sekolah); bangun feed X (akun kecil-menengah yang menulis tesis; follow ±20/hari — X soft-ban);
  grup TG + bot Rick; **paper trading dulu** (tulis koin, alasan, harga, kapan jual, lalu ikuti) — persis yang bot lakukan sekarang;
  win besar pertama: tarik sebagian ke bank.

## 12. BACAAN (ringkasan PDF + oldcoinbad yang saya baca)
- oldcoinbad "crypto MMO": kelas trader (trench warrior butuh analitik on-chain; "good new thing hunter" masuk $50–100M keluar ~$1B; meme priest
  beli & tidur; leverage wizard dihindari); tier modal (< $10K: bekerja lebih baik dari trading; $10–99K: amunisi untuk 10×; $100K–1M: sweet spot);
  grup kepercayaan tinggi; hindari tilt/euforia/roundtrip ("siapa lagi yang tersisa untuk membeli?"), proximity bias (jauh dari sumber = exit liquidity),
  average-down pecundang, koin lama (arus memihak koin baru).
- Ga__ke "Of nadirs and bidding death": meta terfragmentasi; token lama di drawdown 70–90 % dengan komunitas/tech masih hidup = peluang; tanya
  "siapa pembeli masa depan"; bagi eksposur ke beberapa kandidat, tarik modal awal cepat, biarkan pasar memilih pemenang.
- absolquant ($50 → jutaan): tesis & risk/reward sendiri, gym, jurnal, infrastruktur; wallet tracker hanya untuk MENEMUKAN, jangan copy.
- linkkzyy "Memecoins for Dummies": trenching (masuk < $10K pair tersegar) vs mid-cap ($80–150K) = keahlian berbeda; konsisten; adapt or die; grup
  banyak tapi aktif di dua; potong sumber informasi yang tak menambah edge.
- tradinghoex "Attention Arbitrage": pantau kata kunci & kecepatan diskursus narasi fundamental, beli meme cerminannya sebelum atensi memuncak.
- clukz "Has the game been solved?": pasar memecoin "peluruhan eksponensial" (kesenjangan skill, fee kreator, bleed launchpad) → lebih sulit untuk pendatang.
- xydotdot: jangan jadi pengamat chart penuh waktu; jendela keputusan frekuensi rendah; nilai katalis & pendorong inti.
- (Detail 27 tautan: bacaan-lanjutan-1.md & -2.md, sedang dibaca agen.)

## 13. PROSEDUR KEPUTUSAN CLAUDE (dipakai di riset 15 mnt & saran ke pemilik)
1. **Jenis koin?** (meme viral / selebriti / tim / CTO / komunitas / utility / ownership / beta dari induk). Horizon & exit ikut jenisnya.
2. **Katalis & atensi:** apa yang membuatnya dicari HARI INI, segar atau basi, masih bisa menyebar (orang akan beli di 2×)? Kata kunci narasi besar?
3. **Koin yang BENAR?** nama resmi/kanonik, CA dari sumber asli, pemimpin (holder terbanyak, bukan pool anomali), risiko vamp (nama belum resmi?).
4. **Gerbang manipulasi (§2):** top holder ≤ 3,5 %, fresh/bundler/sumber dana, VOL ≥ ~MC (muda), fee (≥ 0,5 SOL per $15K MC), chart bot, honeypot 3 tanda.
5. **Siapa di dalam:** beberapa dompet/KOL profit TAK TERKAIT (bukan satu KOL), apakah mereka masih pegang (dompet tidak bohong), poster yang menjual = merah.
6. **Information edge?** apa yang saya tahu yang pasar belum (dev, akun, Discord, pengumuman, perbandingan valuasi satu kalimat)? Makin eksklusif = makin besar ukuran.
7. **Chart & waktu:** struktur (naik/datar/turun), jangan mengejar lonjakan > 2× dalam menit (LIMIT di pullback 0,5–0,786 badan-ke-badan);
   kondisi pasar (suhu, jam WIB malam untuk Solana).
8. **Tulis:** tesis 1–2 kalimat + invalidasi + rencana profit bertahap (modal di ±2×, sisa jalan) SEBELUM masuk.
9. **Sesudah masuk:** cari alasan KELUAR (Shinra); tanya "beli berapa kalau baru menemukan sekarang?" → jual selisihnya; keluar bila tesis patah /
   dompet bagus keluar + volume mati; bukan karena satu candle.
10. **Sesudah hasil:** catat di jurnal; ubah kesalahan jadi aturan spesifik; jangan mengejar setelah ketinggalan runner.

## 14. KALAU BERTENTANGAN — cara direktur memutuskan (tujuan = PROFIT BERSIH)
Urutan bukti (atas menang):
1. **Data kita dengan biaya nyata, diuji di luar sampel / praregistrasi, dipisah per chain & paruh waktu** (mis. backtest conviction, gelombang
   kedua, probe, jam WIB).
2. **Konsensus banyak trader profit independen yang arahnya cocok dengan data kita** (mis. ambil modal di 2×, masuk kecil, jangan copy wallet).
3. **Saran satu sumber** (PDF, satu trader) → dipakai di area yang BELUM punya data, dan dijalankan sebagai paper pembanding.
Aturan tambahan:
- **Aturan keselamatan tidak pernah dikalahkan** (honeypot, mint/freeze, bundel ekstrem, phishing): biayanya kecil bila salah, kerugiannya total bila diabaikan.
- **Konflik yang belum terbukti tidak dibuang**: dijalankan sebagai dua arm paper A/B dengan kriteria yang dikunci sebelumnya (PnL bersih per
  chain, dengan & tanpa 2 terbaik, dua paruh waktu). Pemenang → kandidat live (saklar pemilik).
- **Konteks menentukan**: saran chart/stop untuk aset likuid (BTC, altcoin) tidak otomatis berlaku untuk memecoin baru; sebaliknya.
Keputusan untuk konflik yang sudah diketahui:
| Konflik | PDF/trader | Data kita | Putusan |
|---|---|---|---|
| Stop −40 % tanpa info baru | PDF | stop −50 %/potong cepat memperburuk kartu conviction | Conviction: TANPA stop harga, keluar bila TESIS patah (info buruk). Arm katalis/new pair: stop −40 % sebelum TP tetap (risiko rug) — diukur |
| Beli setelah breakout struktur | PDF, macnbtc, spicyofc | gelombang kedua −19,7 % (n 125) | Tidak jadi pemicu masuk memecoin; chart hanya timing di dalam tesis |
| "Terlambat terkonfirmasi lebih baik" | PDF, Shinra | katalis dini JIRACHI 40×; kartu conviction (token berjam-jam) positif | Dua jalur paralel (np_katalis vs conviction), keduanya diukur |
| Ambil profit bertahap | PDF, mayoritas trader | kartu conviction: jual SEMUA di 3× terbaik di backtest | Conviction & live: jual semua 3× (data); arm new pair: bertahap 50/25/trailing (PDF) — dibandingkan |
| Bundler > X % = hindari | PDF | 4/20 runner tetap 22–335× dengan bundler > 30 % | Bukan saringan tunggal; kombinasi fee + VOL/MC + top holder 3,5 % |
| Jangan ikuti KOL | PDF | ikut satu KOL rugi; ≥ 2 KOL tak terkait (conviction) untung | KOL = arus informasi; hanya KONFLUENSI yang jadi sinyal |
| Masuk di jam apa pun | — | Solana malam WIB +26,5 % vs siang −8,7 % | Paper jam 21–07 & 18–04; live kelak dibatasi jam bila terbukti maju |

## 15. TAMBAHAN DARI 27 BACAAN LANJUTAN (bacaan-lanjutan-1.md & -2.md; 23/27 terbaca, 4 terkunci/dihapus)
Baru dan akan dipakai/diuji:
- **Fee saat migrasi ≥ 7 SOL** (linkkzyy) sebagai saringan rug/bot Solana — ambang konkret, DIUJI dulu terhadap data runner kita sebelum dipakai.
- **Ukuran bertingkat menurut keyakinan awal**: info minim + volume besar → masuk 1/3 ukuran sambil verifikasi, tambah bila terverifikasi (jacknuked).
  Beda dengan "probe potong menit 5" yang gagal: ini menambah karena INFO terverifikasi, bukan karena harga.
- **Koin turunan/ikutan jarang menyamai MC koin asli** (absolquant) — dukung aturan "pemimpin = yang asli"; diuji di 20 runner.
- **Trade yang seharusnya diambil tapi dilewati = dihitung rugi** (jacknuked, PDF bab 10) → metrik riset: pemimpin klaster/kartu yang
  kita HINDARI lalu 5×+ dicatat sebagai "kelewatan" di jurnal.
- **Word-frequency & narrative fatigue** (tradinghoex): kata yang diulang di narasi besar, dan pelesetan dari narasi yang membosankan → langkah riset.
- **Margin of error** (spicyofc): pilih skenario dengan toleransi salah terbesar; berani tidak trade.
- **Jual profit ke stabil secara berkala** (absolquant) — aturan rekening kerja.
- **Jeda berita → gerak harga 10–15 mnt** (route2fi) — diukur dengan label hasil detektor katalis.
Bertentangan dengan data kita (sikap di §14): "bundle 99 % di-nuke" (linkkzyy) vs 4/20 runner ber-bundler tinggi; Fibonacci/ICT sebagai pemicu masuk
vs aturan pola harga murni gagal → Fib hanya untuk memilih harga LIMIT di dalam tesis.
