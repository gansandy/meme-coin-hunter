# PLAYBOOK: FUNDAMENTAL MASUK TRADER HEBAT (direktur, 24–25 Sep 2026)

Gabungan semua riset 24 Sep. Setiap aturan menyebut buktinya dan jumlah kasusnya. "n" = jumlah kasus.
Sumber di folder ini:
- SINTESIS-24sep.md
- playbook-dompet-40.md: 40 dompet leaderboard, 7.975 token
- fundamental-masuk-25-runner.md: 20 runner direkonstruksi
- x-solana-trenchers.md, x-katalis-narasi.md, x-trader-25-lanjutan.md: ±40 trader X
- shinra-24sep.md
- ../pr6spr-24sep.md: dompet publik, artikel, kasus Crocs/@bot, video live $75K
- backtest ../skrip/konviksi-bt/HASIL-*.md dan ../skrip/leg2-bt/HASIL-LEG2.md

## 0. Kebenaran dasar (semua sumber sepakat)
- **Profit = ekor yang sangat sempit.**
  - Dari 7.975 token yang disentuh 40 dompet terbaik: 0,21 % > 5×.
  - 1 token = median 31 % profit dompet; 3 token = 52 %.
  - pr6spr: 1 token = 88 % profit hari itu.
  - Winrate 25–70 %; menang rata-rata : kalah rata-rata ≈ 3,8 : 1.
  - Akibatnya: memegang pemenang lebih penting daripada sering menang.
- **Mayoritas pembeli rugi.** Bitquery (dikutip mage): hanya 26,7 % pembeli di 5 launchpad yang profit. Ikut-ikutan buta = sisi yang kalah.

## 1. DUA JALUR PROFIT (penting: angka "kapan masuk" berbeda karena jalurnya berbeda)

| | JALUR A — KATALIS DINI | JALUR B — KONVIKSI (SIAPA YANG MEMBELI) |
|---|---|---|
| Kapan | menit 0–30 sesudah katalis/lahir (top trader runner: median menit ke-9, 27 % ≤ 5 mnt; n = 197 entri) | token sudah hidup berjam-jam (pemenang 40 dompet: median umur 14 jam; > 50 % dibeli saat token > 1 hari) |
| Kunci | mengenali katalis ASLI dan token PEMIMPIN sebelum ramai | beberapa wallet/KOL profit yang tak saling terkait masuk bersamaan dan terus menambah |
| Bukti di data kita | JIRACHI: pemimpin klaster di $21K → puncak 40× (paper np_bayang); np_bayang 41 posisi +27 % kotor, tanpa terbaik −$24 | kartu conviction Solana: +9,4 %/posisi semua kartu (n 395), +73 % matang (n 104); malam 21–07 WIB +26,5 % (n 226) |
| Risiko | 14 dari 16 tiruan mati di menit 0–3; data palsu (pool anomali/bundel) | kartu siang (07–21 WIB) −8,7 %; Robinhood lemah |
| Di bot | detektor katalis Solana+BSC, arm np_katalis & np_bayang (paper) | varian conv_kartu* (paper) + jalur live conviction (saklar mati) |

## 2. CHECKLIST FUNDAMENTAL MASUK (urut)

### A. Katalis: apa yang membuat token ini dicari HARI INI?
1. **Kategori (median lahir→puncak dari 20 runner):**
   - tren viral/budaya (gambar AI, julukan, TikTok) 152× (n 4);
   - tweet tokoh crypto-native 73× (n 2);
   - kultus/komunitas 50× (n 3);
   - proyek/produk dengan thesis tertulis ±104× (n 2 terverifikasi);
   - berita/tribute 21× (n 1).
2. **Sumber katalis yang terbukti:**
   - tweet tokoh (Elon "K2", Trump "Super Intelligence" → SI 2,97× kartu kita);
   - CZ/He Yi untuk BSC (≥ 4 token, trader China);
   - pengumuman resmi merek (Crocs → nama maskot $5K → $600K, pr6spr);
   - perubahan akun resmi (foto profil akun @bot Elon → $5K → $15K);
   - pair saham/tokenisasi (OPTIMUS↔Tesla, meta NVDAx/TSLAx — mage, Jewawut);
   - berita geopolitik (panda Xi–Trump, BSC).
3. **Kesegaran:** berita lama (terbit berbulan-bulan lalu) = jual/hindari (video pr6spr). Katalis BSC memuncak ±5 jam, Solana ±18 jam (n 20) → jendela BSC lebih pendek.
4. **Sumber asli:** cek internet yang sebenarnya — Google, pencarian X lama, situs, Wayback (Shinra). Coin palsu = bukti ada permintaan; cari yang asli (Shinra #8).

### B. Pemimpin: token MANA dari narasi itu?
5. **Pemimpin = holder terbanyak dan bukan pool anomali** (bukan yang lahir pertama).
   - Studi katalis: yang lahir pertama sering kalah.
   - JIRACHI asli dipilih detektor v2.
   - Ticker pendek dan gambar paling jelas (pr6spr).
6. **Nama/CA yang diberikan sosok resmi** mengalahkan tiruan:
   - "Baton" dari co-founder pump.fun, 1 dari 9 tiruan (video pr6spr);
   - CA resmi diposting sendiri (Unipcs);
   - KOL rujukan memposting CA di reply tweet katalis (n 3).
7. **Valuasi relatif:**
   - beta play dari aset induk yang sedang naik (ZEC → meme Zcash; "main" di $100 jt → beta target 3–5 jt);
   - target dari token sejenis (Stonks/SMP 2,5–3 jt → target 3–5 jt).

### C. Siapa di dalam: uang pintar atau bandar?
8. **Sinyal sah = beberapa wallet profitable yang TIDAK saling terkait membeli bersamaan dan terus menambah** (qkl2058). Satu screenshot KOL bukan sinyal. Di data kita: kartu conviction (≥ 2 KOL / averaging) = satu-satunya aturan positif teruji.
9. **Uang nyata:**
   - fee yang benar-benar dibayar (tanpa fee = chart palsu; pr6spr, Ponyin);
   - likuiditas nyata; top-10 wajar (kasus panda Solana: top-10 96 %, likuiditas $0 = palsu).
   - Bundler > 30 % tidak otomatis gagal (4/20 runner), jadi bukan filter tunggal.
10. **Deployer:**
    - reputasi (whale pembakar 2.500 ETH = "skor kepercayaan");
    - pabrik token (≥ 50 token) = tolak;
    - dev yang barusan membuat token mati = tanda merah.
    - Fee kreator diarahkan ke selebriti bisa memicu pengakuan (Billycoin → pencipta Dogecoin).

### D. Waktu & chain
11. **Solana: malam WIB.** 18–24 +16,7 %, 00–06 +24,3 %, 06–12 −2,1 %, 12–18 −7,8 % (kartu conviction). pr6spr (AS): pagi AS bagus, sesudah 16:00 AS (±03:00 WIB) awam masuk.
12. **Setiap chain berbeda (Shinra):**
    - BSC: likuiditas tipis → beli setelah breakout, jual lebih awal (Walter); pemicunya CZ/He Yi.
    - Robinhood: fee farming, beta play, banyak "PnL" yang ternyata iklan referral.

## 3. UKURAN & KELUAR
- **Masuk kecil dulu** (Shinra ≤ 0,1 ETH; zhuifei ≤ 1–3 % aset). Informasi paling sedikit justru saat membeli.
- **DD sesudah masuk = cari alasan KELUAR**, bukan pembenaran (Shinra): dev, tweet terhapus, nama lama, komunitas palsu, sosok asal tidak mengakui.
- **Ambil modal di ±2×, biarkan sisanya jalan:**
  - 89 % top trader jual bertahap (> 3 tx); 37 % masih memegang moonbag.
  - zhuifei 30/30/40; pr6spr: jual ke wick, tambah saat momentum breakout.
  - Kartu conviction: jual semua di 3× tanpa stop = terbaik teruji.
- **Keluar bila:** wallet bagus keluar + volume 1 jam mati + tidak ada penemu baru ("komunitas ramai" bukan alasan tahan — Shinra); tesis patah.

## 4. YANG SUDAH DIUJI DAN GAGAL DI DATA KITA (jangan diulang)
| Aturan populer | Hasil kita |
|---|---|
| Beli gelombang kedua / breakout setelah konsolidasi | −19,7 %/posisi, kalah di semua chain & paruh (n 125) |
| Beli dip besar setelah runner (r80) | gagal out-of-sample |
| Masuk kecil, potong menit 5, tambah bila naik (probe) | lebih buruk (Solana signifikan) |
| Stop −50 % | memperburuk semua varian |
| Ikut jual saat KOL menjual | tidak lebih baik |
| Tunggu KOL menambah dulu baru masuk | seleksinya bagus, tapi menunda masuk menghapus keunggulan |
| Copy wallet/alert mentah | rugi setelah biaya |
| "Wallet insider pra-pump" | tidak ditemukan dompet berulang (n 20 runner, lemah) |

Pelajaran besarnya: **aturan pola harga murni gagal; yang bertahan adalah fundamental (katalis asli + siapa yang membeli) + sabar memegang pemenang.**

## 5. PEMETAAN KE BOT (per 25 Sep 00:00)
| Fundamental | Di bot | Status |
|---|---|---|
| Katalis → klaster tiruan → pemimpin (holder terbanyak) | detektor katalis Solana+BSC (kartu ⚡, label hasil 6 jam) | jalan |
| Masuk kecil otomatis pada pemimpin (Jalur A) | np_katalis (Solana), np_bayang | paper |
| Konfluensi KOL / averaging (Jalur B) | kartu conviction → conv_kartu3x_semua (jual semua 3×), _malam (21–07), _1804 (18–04), _tk (tanpa kejar) | paper |
| DD sesudah masuk, cari alasan keluar; katalis tokoh/merek/akun; coin palsu → asli | riset 15 mnt (Claude, X + GMGN) | jalan |
| Tangga beli terencana (Jewawut 10/20/70) | tangga-kol | paper |
| Eksekusi live | live conviction + Jupiter | saklar MATI (pemilik) |

## 6. YANG MASIH MANUSIA/LLM (belum bisa diotomatiskan)
- Menilai keaslian katalis dari isi tweet (sarkasme, rumor vs resmi).
- Menemukan katalis di luar X (TikTok/Douyin/TG tertutup). 2 dari 3 runner terbesar sampel tidak punya katalis X yang terverifikasi.
- Menghubungkan wallet profit ke identitas/alasan tertulisnya.
- Valuasi relatif ("main di 100 jt → beta 3–5 jt") dan lore.

## 7. Target 2 hari (pemilik 24 Sep)
- Evaluasi 26 Sep, semua paper dengan biaya, dengan dan tanpa 2 terbaik:
  - conv_kartu3x_malam/_1804 vs kontrol siang;
  - np_katalis vs np_bayang;
  - tangga.
- Jujur: 2 hari = sampel kecil; satu runner bisa membalik hasil. Keputusan live hanya bila positif TANPA posisi terbaik atau buktinya konsisten dengan backtest.
