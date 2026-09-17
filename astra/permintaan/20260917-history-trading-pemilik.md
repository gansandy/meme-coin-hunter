# Riwayat trading pemilik — kutipan asli (untuk Astra)

**Dibuat:** 17 September 2026, oleh agen pelaksana (Opus), atas permintaan Astra di
`astra/jawaban/20260917-1600-tanggapan-probe.md` bagian "Yang terlewat".

**Sumber:** ekspor transkrip sesi Claude Code ini (`astra/transkrip/transcript.jsonl`, 39.594 baris JSON,
28 Agu 2026 00:53 UTC – 17 Sep 2026 08:02 UTC). Dari situ 819 baris `type == "user"`, 590 di antaranya
pesan pemilik yang sebenarnya (sisanya `tool_result`, notifikasi tugas, keluaran perintah slash).
Setelah ringkasan kompaksi dan balasan satu kata ("ok", "done", "Try again") dibuang, tersisa **557 pesan**.
Semua kutipan di bawah **verbatim** dari berkas itu, ejaan dan typo dibiarkan apa adanya.

**Waktu:** semua cap waktu **UTC** (WIB = UTC+7). Pemilik memakai WIB.

**Penanda:** teks di dalam `[interpretasi Claude: …]` adalah tafsir saya, bukan kata pemilik.

---

## 0. Sanitasi

Transkrip memuat rahasia yang **sengaja tidak disalin** ke dokumen ini: kunci GMGN OpenAPI, kunci NVIDIA
(`nvapi-…`), token bot Telegram, `api_id`/`api_hash` MTProto, kunci Alchemy/Helius, kredensial dashboard,
IP + kredensial VPS, dan kunci connector. Di tempat pemilik menempelkan kunci, pesannya saya lewati
seluruhnya (bukan disensor sebagian). Saya memeriksa ulang dokumen ini: tidak ada string yang berbentuk
kunci/token.

Alamat wallet publik dan contract address **dipertahankan utuh**, sesuai izin Astra.

---

## 1. Riwayat yang TIDAK tersedia — baca ini dulu

Astra meminta saya tidak mengaku ekspor ini lengkap. Yang tidak ada:

1. **Sesi Claude Desktop / sesi lain.** Ekspor ini hanya satu sesi Claude Code (`72395f4d-…`). Pemilik
   pernah menyinggung memakai Opus di tempat lain ("ini kemarin aku pakai opus untuk alert dan nambah alert
   data di fomo cuma dia bilang ga bisa", 5 Sep 06:10). Percakapan itu tidak ada di sini.
2. **13 titik kompaksi.** Konteks sesi ini penuh 13 kali. Di tiap titik, isi asli diganti ringkasan buatan
   Claude. Pesan pemilik yang **verbatim** masih tersimpan di baris `type == "user"` (itulah yang saya pakai),
   tetapi **jawaban, angka, dan bukti yang saya berikan di antara pesan-pesan itu sebagian besar hilang** dan
   hanya tersisa sebagai ringkasan.
3. **Gambar & lampiran.** Banyak pesan berbunyi "cek ini" / "ini" sambil melampirkan tangkapan layar
   (chart, halaman GMGN, papan Fomo, PDF). Isi gambar **tidak ada** di ekspor. Contoh yang jelas hilang
   isinya: infografis 10 kriteria screening (29 Agu), tangkapan layar grup Fomo, tangkapan McLaren entry
   (10 Sep), grafik entry hijau/merah (16 Sep 20:26).
4. **PDF `Runner_Detection_Absorption_State_Machine.pdf`** — dirujuk pemilik dua kali (7 Sep 15:52,
   10 Sep 09:16) dan menjadi dasar mesin runner. Berkas ada di `C:\Users\Sandy\Downloads\`, **tidak** di repo.
5. **Bagian yang hanya ada sebagai memori ringkas.** Berkas `C:\Users\Sandy\.claude\projects\…\memory\*.md`
   (58 berkas) memuat kesimpulan sesi-sesi lama. Di dokumen ini, apa pun yang berasal dari sana saya beri
   label **[dari memori ringkas, bukan kutipan]**.

**Konsekuensi untuk Astra:** kutipan di bawah bisa dipercaya sebagai kata pemilik. Klaim tentang "apa yang
sudah saya uji" boleh dipercaya karena bisa dicek ke `docs/riset/*.md`. Klaim tentang "apa yang saya jawab
saat itu" hanya sebagian tersedia.

---

## 2. Mandat, modal, dan peran

### Kutipan

**14 Sep 21:04** — pengangkatan sebagai PM, disertai artikel-artikel X yang ia tempelkan:
> "nah sekarang aku akan menunjuk kamu menjadi Project manager.
>
> Tugasmu adalah membuat walletku profit. aku akan menaruh 40 dolar di robinhood dan di solana setelah kamu
> siap. dalam beberapa hari siapkan. […]
>
> kamu bisa gunakan segala cara sekreatif mungkin.
> seperti :
>
> * a rug risk layer that automatically scores every new coin the moment it hits the chain.
>
> * monitors the entire Fomo panel in real time, following those wallets that keep making money, especially
> the ones that get in before it shows up on the charts. As soon as it spots something off—liquidity too thin,
> mint authority not renounced, some wallet holding too concentrated a position—it skips it before spending a dime.
> * cara apapun boleh
>
> pada intinya kamu adalah project manager di proyek ini. kamu bebas melakukan apa saja yang penting hasilkan
> profit. kamu bisa ubah semua design, cara menilai, skor, system dasar dan lain2nya. harus profit!
> hasilkan profit! kalau tidak profit aku akan berhenti berlangganan."

**14 Sep 21:10**
> "kamu project managernya. semua keputusan kamu yang ambil"

**16 Sep 17:00** — kenaikan menjadi direktur, sekaligus penolakan cara lama:
> "kenapa masih pakai cara lama? F4 dll? kamu sudah menjadi director untuk project ini. dan project ini harus
> untung. caranya tidak harus dari cara lama itu. kamu bebas melakukan apapun. dari artikel2 yang kukasi dan
> semua tools web yang kuberikan semua ada di sana. atau kamu menemukan hal2 lain cari di X atau di manapun.
>
> kamu harus mencari strategy untuk profit. kalau kamu jalankan seperti kemarin sebagian hasilnya minus.
> bahkan bisa rugi.
>
> Goalmu: Profit!!
>
> lakukan test termasuk fee nya. cari segala macam cara agar profit. ingat GOALMU PROFIT! ini adalah tujuan utama!"

**16 Sep 17:34** — batas modal, tegas:
> "kok bisa 40 per posisi. kamu hanya kukasi modal 40 dolar. jadikan itu profit. di solana kukasi 40 dolar buat
> profit dari sana. sekali entry gagal mati kau"

**16 Sep 18:04**
> "semua pekerjaan yang bisa dilakukan opus harus kamu serahkan ke opus. kamu fable 5.1 sebagai Direkturnya"

**16 Sep 20:44**
> "ya sudah kamu project managernya. jalankan semua saya bypass"

**17 Sep 06:24** — ancaman penutupan:
> "tidak mungkin.. apa kemampuanmu hanya segini saja? tidak bisa memikirkan hal lain? bagaimana bisa untung dan
> lain lain? strategy apa yang harus dipakai dan buat modul apa. kalau begini ga ada gunanya. ditutup saja semua.
> toh ga bisa untung. padahal kenyataannya banyak sekali yang untung besar dari meme"

**17 Sep 07:59** — penolakan jalur non-trading (langsung menjawab usulan bisnis Astra):
> "gua ga mau jualan jasa atau kelas. intinya saya kasih uang 40 dolar. buat profit dari meme coin ini."

**17 Sep 07:37** — pengangkatan Astra:
> "Kamu adalah AI utama yang mengerjakan project ini.
> Kamu memiliki AI partner bernama Astra yang berfungsi sebagai teman diskusi untuk strategist, researcher, dan
> reviewer. Jangan mencoba menyelesaikan semua masalah sendiri. […]
> Jangan mengikuti Astra secara buta. Gunakan Astra sebagai second brain dan lakukan validasi berdasarkan data."

**17 Sep 08:02** — permintaan yang melahirkan dokumen ini:
> "bagaimana agar astra bisa membaca seluruh percakapan kita ini dari awal?"

**[dari memori ringkas, bukan kutipan]** Astra melaporkan pemilik berkata langsung kepadanya: *"jangan suruh gua
jualan bot. intinya bantu dia yang kreatif dari trading ini supaya profit. bagaimana caranya bisa profit
menggunakan semua tools2 yang ada. tidak terpaku dari 1 atau 2 cara saja. dari scalping, tracking wallet dll."*
Kalimat itu **tidak ada di transkrip ini** — pemilik mengatakannya di sesi Astra.

### Status

| Hal | Keadaan |
|---|---|
| Modal | $40 total, bukan $40/posisi. Sempat saya salah pakai ($40/posisi) dan langsung ditegur 16 Sep 17:34. |
| Peran | Fable 5.1 = direktur/PM; pekerjaan berat → agen Opus. Berlaku sejak 16 Sep 18:04. |
| **DITOLAK pemilik** | Jasa, kelas, SaaS, jual bot, referral (17 Sep 07:59 + pernyataan ke Astra). **Jangan diusulkan lagi.** |
| **DITOLAK pemilik** | "cara lama" F4/F4R dijadikan satu-satunya jalur (16 Sep 17:00). Boleh tetap jalan, tidak boleh jadi jawaban. |
| Asumsi belum disepakati | Apakah $40 boleh habis dalam uji live, atau harus dijaga. Pemilik bilang "sekali entry gagal mati kau" — saya menafsirkan sebagai larangan posisi tunggal seukuran modal, bukan larangan rugi sama sekali. **Belum dikonfirmasi.** |

---

## 3. "Bagaimana trader lain profit" — model mental pemilik

Ini tema paling penting dan paling sering diulang. Pemilik adalah trader manual; ia menjelaskan cara main yang
ia lihat berhasil di grupnya.

### Kutipan

**30 Agu 09:46** — pertama kali, lengkap:
> "kita perlu check x dan check whale yang suka nge hold panjang yang ikut beli. dan perlu check apa whale
> tersebut tidak jual sebelum kita jual.
>
> jadi di sini kamu harus bisa beli di harga bawah dan mendaatkan untung.
>
> cara mainnya belanja dulu dengan porsi 10 persen
>
> averaging lagi di bawah dengan porsi 10 persen
>
> kemudian kalau turun lagi pasang 20 persen.
>
> tapi CA token harus betul2 dianalisa. dari segi projectya bagus tidak, banyak kol besar yang suka ngehold dan
> winrate tinggi ga, banyak shiller di x atau tidak, dan sbagainya.
>
> tujuannya adalah profit dan konsisten
>
> untuk TP di sekitar 60 persen untuk kenaikan 100 persen. jadi setelah naik 100 persen akan di TP 60 persen.
> sisanya adalah moonbag. kalau token naik 10 sampai 100x lipat setelahnya ya berarti jackpot dapat bagus.
>
> hindari token2 rugpull, graphic yang aneh seperti tangga, itu biasanya jebakan. pembelinya 1 orang saja dengan
> banyak wallet. hindari juga bundler super tinggi. jika bundler lumayan tinggi biasakan TP saja 100 persen ga
> usah disisakan. karena akan rug dengan sendirinya ke depannya.
>
> ikuti dan research kol2 terkenal seperti afeng dll. tapi lebih bagus wallet yang jarang pengikutnya tapi win
> rate tinggi dan bukan bot yang main scalp. banyak winrate tinggi tapi itu bot. main ambil posisi bisa puluhan
> dan ratusn tiap hari.
>
> cari wallet bagus yang winrate tinggi serta suka hold kalau bisa. itu bisa dijadikan acuan token bagus.
> research ini sangat penting. jadi ini bisa dijadikan semacam KOL kalau wallet ini ambil posisi.
> suka holding atau tidak. atau sedikit langsung buang. biasanya orang jago trench bisa dapat profit dari sini.
> atau yang suka memanfaatkan follower dia juga bisa kita ikuti misal kol ini ambil posisi terus share ke
> komunitas dia terus dia jual. nah kita ikuti dia begitu dia ambil posisi kita jual di sekitar mungkin tp 30
> persen dari posisi dia. intinya kita harus profit jangan samai keduluan dia jual."

**16 Sep 19:41** — versi paling matang, ditulis setelah tiga minggu melihat hasil uji:
> "trader2 dan kol yang profit gede banyak. ada caranya. kemarin kan sudah kuminta cari wallet2 yang paling
> profit /wallet2 KOL, dan pelajari dari mana meeka bisa profit. darimana mereka dapat thesis dan conviction.
> tidak selalu mereka masuk dari sniper. pada dasarnya entry harus lihat volume, narasi, token bagus pasti
> diriset projectnya apa, darisanalah para kol menemukan thesis. entrynya pun tidak boleh ngawur, entry selalu
> menunggu koreksi, koreksi bisa di berbagai time frame. coba kamu lihat contohnya itu buy dan sellnya.
>
> masuk ke coin2 strong yang memang ada narasi kuat. misal pons, produknya bagus, strong conviction. cek volume,
> wallet2 bagus, dan biasanya trader2 besar mulai ikut masuk. entry pada waktu di support saat koreksi. gunakan
> trading view atau yang lainya.
>
> data wallet ini penting. ada seorang trader dapat sampai 1 juta dolar dalam bbrapa bulan dari modal hanya 100
> dolar saja. dia punya data wallet yang sangat banyak. di X banyak juga kol memberikan thesisnya di sana.
> conviction di sana.. entry pun bisa di averaging contoh: entry 1 kemudian jika turun entry 1 lagi, turun lagi
> entry 2 turun lagi entry 4 begitu balik arah biasanya langsung profit. makanya ada kol yang punya conviction
> kuat mereka nambah terus posisi padahal harga turun terus.."

**16 Sep 20:10** — menegaskan pembagian kerja manusia/mesin, dan McLaren entry:
> "iya tau ya sisanya ya kamu yang berpikir dan menghitung. itu yang aku kasih adalah fakta bagaimana para trader
> mendapat untung. di dalam group seuanya begitu yang profit besar. hanya mereka tidak bisa melakukan cek data
> yang sangat banyak, karena bukan robot. sedangkan kamu punya keunggulan kamu bisa cek data wallet yang entry
> dan di berapa dll. biasanya merekapun mengatakan mclaren entry yaitu di bawah di dalam range bottom terkuat,
> yang bakal mantul ke atas.
> atau kalau kamu menemukan cara untuk profit dengan mengambil banyak posisi yang TP 30 persen pun juga gapapa.
> begini.. selama melakukan test, jika ada token baru yang berpotensi segera kirim ke penerima signal aku akan
> melihat dan melakukan trading manual dari sana untuk sementara"

**16 Sep 20:36** — kesal karena harus menyuapi:
> "jangan lupa bundler dan bot gila juga itu salah satu larangan. heii masa dari saya semua yang kasih tau ini.
> kamu ga bisa cari sendiri?"

**3 Sep 08:56** — menempelkan tulisan trader lain ("bandarmology") lalu:
> "Kalo di stock market sih, istilahnya bandarmology. Bahasa kerennya follow big money & smart money 🤓
> Karena style saya "nebeng" bandar, pengalaman juga di stock market harus sopan santun masuknya.
> Antri rapi, duduk manis dan gak grasa grusu yang bikin bandar ga nyaman. […]
> Ga semua big money pinter, gak semua play harus ada narasi dulu. Semuanya situasional. […]
> jadi cari hubungkan kol copyfomo ini (kol, dll) dengan yang lainnya agar menambah hasil riset token dan bisa
> menciptakan keuntungan trading pada intinya"

**16 Sep 20:21** — kritik metodologi saya, penting:
> "besok kamu harus lakukan ini:
> test low cap , mid cap, hi cap
>
> di dex screener. token2 yang ada di halaman utama , kamu cek. token trending dll. jadi ga asal semua token ga
> jelas di cek. API kamu ya habis quota berapapun ya habis. harus ada sortir yang jelas. token yang bukan rug
> pull, token yang bukan tax 99 persen, dll, sudah kefilter di sana. jadi ukuranmu ini ga ngawur. kalo token rug
> yang kamu test ya jelas hancur thesismu semua yang kamu test ini. kalo dari narasi bagus dan yang entry wallet2
> bagus seharusnya ya cocok cara2 para trader ini. lha mereka nyatanya bisa profit semua, malah hasil testmu
> bilang ga bisa. ya salah analisamu."

**1 Sep 15:41**
> "akumau buat AI agent yang dapat mempelajari berbagai macam bentuk meme yang bisa profit ini. jadi dia bisa tahu
> dan semakin pintar. bagaimana caranya?"

**[dari memori ringkas, bukan kutipan]** Tidak lama sesudah itu ia mengoreksi arah belajarnya: *"jangan asal baca..
itu terlalu banyak. kamu harus belajar dari contract yang di call influencer yang profit"*, lalu *"jadi
mempelajari dari mereka yng profit. ada kejadian apa di saat marketcap kecil. agent ini harus bisa menganalisa
pada saat marketcap masih kecil. mengapa ini bisa besar."* (ringkasan kompaksi 2 Sep).

### Status

**Sudah diuji:**

| Klaim pemilik | Riset | Hasil |
|---|---|---|
| Ikut KOL/trader profit → profit | `hasil-a.md` (639 aturan), `hasil-b.md` | **Rugi setelah fee.** Hanya @rugdalio Solana (10 token) lolos. Semua bentuk konfluensi KOL rugi; makin banyak syarat makin buruk. |
| Tape wallet mendahului alert | `hasil-d.md` | **Premis gugur:** jeda tape→alert median 0 dtk (Solana), 2 dtk (RH). Tape dan alert praktis peristiwa yang sama. |
| Struktur on-chain sesudah atensi (volume, holder, absorpsi) | `hasil-c.md` (333 kombinasi) | **0 lolos.** +$99 tanpa fee vs −$3.916 dengan fee, n 1.185 → seluruh kerugian adalah ongkos. |
| Entry menunggu koreksi/retest harga KOL | `hasil-r.md` | Pola nyaris tidak ada: retrace ketat hanya 3,7–8,8 % sinyal; 67–76 % harga tak pernah meninggalkan area entry KOL. Bagian F (desain Astra) positif per pemicu **tetapi** +1 pengamatan jeda membalik semuanya. |
| "Semestamu ngawur, proyek bagus paling 30 sehari" | `hasil-p.md` + `belajar/semesta30.ts` | Semesta 30 **dibangun dan jalan** (531 kandidat → 30). Scalping di dalamnya tetap gagal 0/27. |
| "Token rug merusak hasil test" | `hasil-j.md` | Semesta bersih (higiene) **tidak membalik tanda, malah memperburuk**; beli acak mengalahkan alert KOL di low-cap bersih. |

**Ditolak pemilik / sikapnya:** ia **tidak menerima** kesimpulan "copy-trading rugi". 16 Sep 20:21: *"lha mereka
nyatanya bisa profit semua, malah hasil testmu bilang ga bisa. ya salah analisamu."* Ini posisi terbuka, bukan
perdebatan yang selesai.

**Asumsi yang belum disepakati:**
1. Pemilik berasumsi trader di grupnya profit **secara konsisten**. Saya belum pernah memverifikasi PnL bersih
   siapa pun setelah fee dari sisi mereka. [interpretasi Claude: kemungkinan besar sampel yang ia lihat bias
   selamat — yang rugi tidak memposting.]
2. "Narasi kuat" dan "conviction" belum pernah saya jadikan variabel yang terukur dan diuji. Tema X baru masuk
   sistem 17 Sep (`hasil-x`/`x-scan`); sebelum itu **0 tweet** pernah masuk.
3. Pemilik menganggap McLaren entry (re-entry di zona dasar bekas runner) sebagai teknik yang sudah terbukti di
   kalangannya. Varian M dibangun tetapi **mati default**; varian MK (kapitulasi) baru jalan 17 Sep, belum ada
   hasil.

---

## 4. Support, koreksi, dan larangan mengejar harga

### Kutipan

**28 Agu 01:04** — permintaan pertama, sudah memuat idenya:
> "bisa ada teknikalnya. pada sat melihat coin bagus. jadi ambil posisinya bisa saya atur. misal dari modal 100
> persen ambil pakai 20 persen dulu dan menunggu ambil posisi pada saat ada penurunan. dan di support agak bawah."

**29 Agu 18:42**
> "kemudian pengambilan posisi harus pakai teknikal pada saat koreksi di support tapi biasanya ditembusin 1 level
> ini bisa kamu atur?"

**29 Agu 20:53**
> "ini ad token bagus inuzard. kan di plan aku perlu teknikal ambil posisinya nda ngawur.. masa langsung aped?
> kan order di support agak bawah"

**17 Sep 07:05** — spesifikasi support paling lengkap yang pernah ia tulis:
> "perilaku wallet + area support.
> PENTING: entry di support tidak boleh dihitung hanya berdasarkan harga turun sekian persen dari pucuk/ATH. Bot
> harus bisa mendeteksi support yang nyata dari struktur chart dan transaksi.
> Support dapat ditentukan dari kombinasi:
>
> * previous resistance yang berubah menjadi support,
> * swing low / higher low,
> * area konsolidasi sebelum impuls naik,
> * volume profile / high-volume node,
> * VWAP/anchored VWAP,
> * liquidity cluster,
> * area dengan banyak historical buy,
> * repeated bounce/rejection,
> * order flow / buy pressure,
> * perubahan struktur market seperti BOS/CHOCH,
> * dynamic support bila relevan."

(pesan yang sama meneruskan: *"Bisa menggunakan scaling 1-1-2-4 di beberapa level support, bukan berdasarkan
penurunan persen secara buta."*)

**17 Sep 07:15** — aturan retest, ditulis sebagai spesifikasi:
> "Tambahan penting untuk logika entry:
> Saat KOL/smart wallet baru entry, jangan langsung ikut beli jika harga sudah naik karena FOMO.
> Dari pengamatan, setelah KOL entry harga sering:
> KOL buy → FOMO naik → retrace kembali ke sekitar harga entry KOL/support → baru lanjut naik.
> Retrace ini bisa terjadi dalam hitungan detik sampai maksimal sekitar 2 menit.
> Jadi:
>
> * catat harga dan waktu entry KOL,
> * tunggu maksimal 120 detik,
> * jika harga kembali ke area entry KOL atau support valid di sekitar area tersebut, baru boleh entry/APE,
> * jika harga terus naik dan tidak kembali dalam 2 menit, skip, jangan mengejar harga.
>
> Yang perlu diuji dari data:
>
> * seberapa sering harga kembali ke entry KOL dalam 10s/30s/60s/120s,
> * apakah retrace menyentuh support,
> * berapa sering setelah retest tersebut harga lanjut naik,
> * bandingkan hasil entry langsung setelah KOL buy vs menunggu retrace.
>
> Intinya: KOL buy hanya menjadi trigger. Entry kita tetap harus di support/retest, bukan membeli di atas harga
> KOL setelah FOMO."

**8 Sep 07:33** — keberatan soal harga masuk paper vs harga live:
> "papaer F4 mendapat harga sama dengan saat varian f4 ambil. ini dapat harga di atasnya 40 persen kalau lagi
> kencang bisa naik turun 50 persenan. kalau sl 30 persen di awal ya sudah kejemput woi. coba baca by data kalau
> naik 40 persen dari harga awal apa sempat turun 30 persen dari harga itu."

**13 Sep 18:48**
> "itu dia di 499 kenapa kita ga masuk? malah masuk di pembelian lebih tinggi yang ke 2?"

**5 Sep 17:27** — menerima anti-kejar, dengan syarat:
> "sudah aku matikan livenya...
>
> "Anti-kejar untuk live: bila harga pool sudah >40% di atas harga alert, beli live dilewati ("sudah terbang")."
> tapi kalau harga lebih rendah harus dibeli ya.. sekalian coba backtest kalau tanpa SL bagaimana"

**16 Sep 20:26** — dengan lampiran grafik (isi gambar tidak ada di ekspor):
> "entry begini di garis hijau dan exit di garis merah.. entry tunggu turun dan exit di hijau. dapat tuh 50
> persen sekali trade"

### Status

**Sudah dikerjakan:** modul support struktural **persis seperti yang ia minta** — `src2/keputusan/support.ts`,
10 komponen (swing/higher low, resistensi→support, konsolidasi sebelum impuls, volume node, VWAP + anchored
VWAP, klaster beli wallet, pantulan berulang, tekanan beli, BOS/CHOCH, EMA), zona valid = ≥2 komponen
independen, uji sintetis `uji-support.ts` 7/7 termasuk bukti tanpa look-ahead. Bukan "turun x % dari ATH".

**Hasil uji (`hasil-q.md`):** zona support = **saringan bahaya, bukan pemicu**. Token di zona valid jatuh
≥30 %/60 mnt hanya **6,5 %** (basis 17,2 %) — bagus. Tetapi memantul ≥+15 % hanya **23,5 %**, kalah acak
**35,9 %**. Level naif "turun ≥40 % dari ATH" justru kebalikannya (pantul 56,4 %, jatuh 30,6 %).

**Hasil uji retest (`hasil-r.md`):** vonis **jangan pasang varian RT** ke live. Detail sudah di KONTEKS. Bagian F
(rancangan Astra) positif per pemicu, tetapi informasi harga tidak bertahan 60 detik.

**Belum ada:** perekam harga pool per 5 dtk selama 120 dtk sesudah tiap alert. Tanpa itu pertanyaan retest tidak
bisa dijawab (snapshot kita 60 dtk). Ini prasyarat yang saya catat, **belum dibangun**.

**Asumsi belum disepakati:** pemilik yakin retrace-ke-harga-KOL adalah pola nyata yang sering. Data 15 hari
berkata 3,7–8,8 %. Salah satu dari dua benar: (a) polanya memang jarang, atau (b) resolusi 60 dtk kita buta
terhadapnya. **Belum bisa dipisahkan.**

---

## 5. Averaging 1-1-2-4 dan ukuran posisi

### Kutipan

**30 Agu 09:46** — versi pertama (10/10/20 persen), dikutip penuh di §3.

**17 Sep 07:05**
> "Bisa menggunakan scaling 1-1-2-4 di beberapa level support, bukan berdasarkan penurunan persen secara buta."

**16 Sep 19:41**
> "entry pun bisa di averaging contoh: entry 1 kemudian jika turun entry 1 lagi, turun lagi entry 2 turun lagi
> entry 4 begitu balik arah biasanya langsung profit. makanya ada kol yang punya conviction kuat mereka nambah
> terus posisi padahal harga turun terus.."

**8 Sep 04:07** — marah ketika bot melakukan averaging yang **tidak** ia minta:
> "ngapain beli 2x di dasar itu woi? saya ga paham?"

**9 Sep 12:19**
> "naikkan sekali ambil posisi untuk robinhood 30 dolar per 1 posisi"

**13 Sep 22:02**
> "20 per posisi"

**[dari memori ringkas, bukan kutipan]** 30 Agu ia juga meminta "sistem Genting": modal 100 → 200 → 400 saat menang,
kunci profit ke vault, reset saat kalah — dan menegaskan itu **bukan** martingale.

### Status

- **Belum pernah diuji sebagai keluarga tersendiri.** Riset E ("rekayasa exit & sizing") menguji tangga
  25/25/25/25 dan simulasi saldo $40, **0 titik baru lolos**; tetapi 1-1-2-4 pada level support (versi yang
  pemilik maksud) belum pernah dijalankan karena support baru jadi modul 17 Sep.
- **Kendala aritmetika yang harus disampaikan:** biaya tetap Solana ≈ $0,21/tx → beli+jual $0,42. Pada kaki $5
  itu 8,4 % posisi. 1-1-2-4 pada modal total $40 berarti kaki pertama $5. Astra sudah menghitung ini di
  jawaban 17 Sep dan sampai pada kesimpulan sama.
- **Tegangan yang belum diselesaikan:** pemilik melihat averaging sebagai ekspresi conviction. Astra memperingatkan
  averaging bisa menyamarkan kerugian. Keduanya bisa benar; pembandingnya harus **alokasi total sama**
  (single-entry $X vs 1-1-2-4 total $X), bukan "3 kaki lebih baik dari 1 kaki".
- **Ditolak pemilik:** averaging otomatis yang **tidak diperintahkan** (8 Sep 04:07). Bot pernah membeli dua kali
  di dasar tanpa instruksi; ia menganggap itu bug, bukan strategi.

---

## 6. Scalping & perputaran cepat

### Kutipan

**17 Sep 06:34** — pemicu seluruh riset scalping:
> "40 dolar itu bisa dapat sehari sampai 100 dolar karena berkali2 putaran masuk. berkali kali buy and sell.
> ngapain nunggu sebulan. scalpingan dll juga bisa. jalankan dulu ini test kemudian cek di x sudah kamu lakukan
> belum? proek bagus itu cuma ada beberapa bukan beberapa ribu. paling ada 30 sehari. semestamu ngawur total"

**17 Sep 06:58** — scalping berbasis wallet, spesifikasi lengkap:
> "bagaimana jika strategy scalping dengan memanfaatkan wallet?
> Idenya: identifikasi wallet yang sering menjadi "penyetor likuiditas/exit liquidity" — bukan rugpull/dev wallet,
> tetapi trader yang berulang kali:
>
> * membeli di tengah kenaikan atau dekat pucuk,
> * average up berkali-kali,
> * masuk setelah harga sudah jauh dari support,
> * sering menjadi pembeli saat smart wallet mulai distribusi.
>
> Bandingkan dengan wallet pintar yang biasanya entry dekat support/dip.
> Tolong riset dan tentukan parameter untuk scoring wallet, misalnya:
>
> * posisi entry terhadap support/resistance dan ATH lokal,
> * % kenaikan harga sebelum wallet membeli,
> * jumlah buy berulang dalam satu pump,
> * average-up vs average-down,
> * PnL/win rate,
> * holding time,
> * buy setelah candle impulsif,
> * posisi terhadap VWAP/EMA/liquidity zone,
> * perilaku saat smart wallet mulai sell,
> * ukuran transaksi dan perubahan size,
> * apakah wallet sering menjadi exit liquidity.
>
> Saya ingin database wallet berdasarkan histori tersebut dan membuat "Dumb Money / Exit Liquidity Score". […]
> Tujuan akhirnya adalah bot scalping otomatis yang belajar dari pola transaksi wallet, bukan hanya indikator chart."

**16 Sep 20:10**
> "atau kalau kamu menemukan cara untuk profit dengan mengambil banyak posisi yang TP 30 persen pun juga gapapa."

**6 Sep 07:30** (scalping TP kecil, pada "beli kecil" trader terpantau)
> "kalau pakai strategy cara tp langsung di 50 persen atau di 40 persen atau di berapa bagusnya di yang kecil2
> ini apa bisa"

**30 Agu 09:46** (pembeda scalper bot vs trader bagus — dikutip penuh di §3):
> "tapi lebih bagus wallet yang jarang pengikutnya tapi win rate tinggi dan bukan bot yang main scalp."

### Status

**Sudah diuji, dua kali, keduanya gagal:**

1. **Riset I** — banyak posisi TP kecil di semesta luas: gagal.
2. **Riset P (`hasil-p.md`) + varian SC** — scalping di Semesta 30 (semesta sempit yang **ia minta sendiri**):
   **0 dari 27 kombinasi exit untung**, pada fee nyata maupun fee 3 %/putaran, modal $8 maupun $40; terbaik
   TP+30 SL−8 ts30 = −$284,67 (n 80, menang 21 %). **Tanpa fee pun negatif di ke-27 kombinasi** → yang rugi
   aturan masuknya, bukan biayanya. Kontrol acak tidak bisa dibedakan dari SC.
3. **Target "$40 → $100 sehari"** butuh **6 menang beruntun**; peluang 0,0093 %; portofolio hanya membuka
   5,7 posisi/hari. Harapan −$3,56/posisi → $40 jadi ±$23,5.
4. **Riset Q** — skor Dumb/Smart Money persis seperti spesifikasi 17 Sep 06:58: 30.658 beli berfitur diukur,
   **0 dari 24 sel lolos**, ketiga sinyal kalah kontrol acak. Sebab utama: **skor wallet tidak stabil** antar
   paruh waktu (Spearman 0,23 Dumb / 0,11 Smart atas 263 wallet).

**Keadaan sekarang:** SC tetap jalan PAPER (uji maju), tetapi `sc.kirimSinyal = false` — kartunya **tidak**
dikirim ke penerima sinyal, karena kartu di sana ditradingkan manual oleh pemilik dan vonisnya negatif.
Kolektor `wallet_trade_fitur` dipasang untuk go/no-go 7 hari (`RANCANGAN-DUMB-MONEY.md` §9).

**Peringatan Astra yang saya terima:** "P tidak menguji semua strategi scalping karena universe dan trigger-nya
spesifik". Benar. Yang saya uji adalah **satu** definisi scalp (tarikan dari puncak 60 mnt + pantulan 3 bacaan +
volume 5 mnt ≥ rata 30 mnt). Scalping rentang, scalping net-flow, dan scalp berbasis kedalaman quote **belum
diuji** — dan data 60 dtk kita memang tidak cukup untuk pola berdurasi detik.

**Asumsi belum disepakati:** apakah scalping di modal $40 masuk akal sama sekali setelah lantai biaya. Saya
belum pernah menyajikan angka ini ke pemilik secara langsung.

---

## 7. Wallet pemenang, bukan bot — dan trader inti

### Kutipan

**30 Agu 18:32**
> "kol kan bisa cek di gmgn untuk x shiller.
> kemudian untuk riset wallet bagus kamu harus cek dari pemenang trending meme / narasi meme terakhir yang
> pemenang terbanyak / top winnernya. kamu cek history dia. apakah dia bot atau memang jago / wallet bagus"

**31 Agu 13:19** — mengajari saya mengenali wallet scam:
> "ini adalah wallet bot scammer. kamu bisa lihat itu graphicnya.
> 3xxFnWrrNt9HGgVzyWv2PAhCEpxLHNBVD77Y3AqaZCuK
>
> wallet begini ga boleh ikut masuk radar. ini penipu.
>
> HsJdNRDPRz593Syi3bUAJprZVzvYpQUqMUM6rvML8fL5
> ini juga wallet lain milik dia sama2 di 1 pair. yang tujuannya hancurin sell sama2."

**4 Sep 11:21**
> "wallet2 bagus bukan bot di bsc bisa kamu cari? cek pemenang2 coin2 bagus tapi bukan bot atau penipu yang punya
> banyak wallet menyamar / wallet utama dia. wallet2 bagus seperti di robinhood. cari di fomo , atau di moby mungkin."

**11 Sep 00:54** — permintaan wallet "SS", paling spesifik:
> "aku perlu data address dari fomo yang biasanya beli sangat early di market cap under 25k. bukan yang punya
> follower banyak seperti frankdegod. tapi yang pemain kecil tapi win rate tinggi dan profitnya ratusan hingga
> ribuan persen bahkan puluhan ribu persen. tapi dia bukan bot. bisakah kamu ambil data dari web2 kemarin yang
> kukirim? kalau tidak bagaimana caranya agar bisa mendapatkan data ini? karena ini sangat penting dan ini akan
> mengubah permainan... wallet2 ini akan ditandaii sebagai wallet special super (SS) untuk bisa kita follow
> tradingnya."

**11 Sep 01:36** — mengoreksi saya:
> "ngawur saja. saya mau address fomo yang followernya bukan ratusan ribu bukan rank2 atas. hanya wallet2 fomo
> yang sering entry di marketcap di bawah 30 ribu yang bisa profit 100 persen saja. SL 50 persen dengan akurasi
> tinggi. exclude frankdegod dan yang masuk leaderboard apan atas."

**11 Sep 07:16** — menegaskan metrik yang ia inginkan (bukan runner, tapi 100 %):
> "saya tiak perduli 50x atau 30x nya.. saya peduli dia bisa dapat 100 persen setelah entry.. itu rencana saya..
> tidak rugi setelah entry dan sissakan moonbag. jadi kalau memang entry bisa profit 100 persen harus kita ikuti"

**10 Sep 17:59** — mengoreksi sistem tier saya:
> "tier ABC mu salah. itu yang1x 24 jam dapat 3x runner harusnya di tier B. tier A adalah wallet yang bisa dapat
> runner menahan tidak jual lebih dari 24 jam sampai seminggu dan hanya ambil 1 hingga beberapa posisi saja
> (biasanya mereka ini dapat hingga di atas 3x hingga ratusan kali lipat di token yang di hold) tingkal sukses
> mereka sangat tinggi.
>
> menurutmu bagaimana? apa ini jadi tier A dan A menjadi B
> atau ini adalah tier S (Super)"

**11 Sep 15:36** — KOL akumulatif (→ varian KP):
> "carikan kol yang tidak banyak aped token tapi akumulatif. dia nambah dan kita bisa ikut beli di awal kemudian
> exit bertahap saat dia menambah"

**11 Sep 09:18** — ide "clan" Fomo:
> "ada cara lagi melalui clan. jadi di fomo ini ada CLAN. dalam satu clan ada banyak address. nah di dalam clan
> tersebut pasti ada 1 token yang sama2 mereka miliki . misal dari 10 orang 7 memegang token itu. mereka akan
> shill token itu. nah kita cari token itu yang belum runner kita aped. bisa kamu lakukan? dapatkan data clan
> fomo dan addressnya"

**12 Sep 11:52** — sikap terhadap beli kecil setelah saya menunjukkan datanya negatif:
> "kalau begitu sebetulnya beli kecil2 dari mereka juga merupakan signal kecil. bisa dijadikan salah satu
> penilaian juga ya. ya bikin FW terpilih.. jadi kita perlu menambah jumlah wallet2 hebat ini ke depannya.. agar
> kita bisa dapat early, dan juga untuk cara penilaianmu ini harus bisa diukur dari sisi early."

**Pembersihan trader, contoh keputusan operasional:**
- 7 Sep 15:27 (rodotfun): "buang dari semua daftar. wallet sampah ini. ya periksa"
- 7 Sep 22:05 (Rowdy): "blacklist rowdy"
- 7 Sep 20:02 — lalu mengoreksi diri: "sebentar.. itu mungkin bukan wallet dia... apa penyemprot salah lagi ?" / "jangan blokir kalau begitu" / "hanya wallet yang tadi itu harus dicek.. walletnya ya bukan rowdynya"
- 12 Sep 09:29: "1 ok tambahkan degentodisciple juga skalian. 397397 kenapa ga ikut masuk? kelihatannya bagus"
- 13 Sep 18:54 (VLAD): "batasnya jadikan 450 saja.. disengaja ini. VLAD ini juga kenapa beli di pucuk ya? aneh"
- 3 Sep 21:01: "5 wallet itu sampah ngapain disimpan. buang!"
- 3 Sep 20:56: "hit rate 100 persen? aneh sekali ga pernah gagal?"

**9 Sep 16:40** — afeng:
> "di bsc ada akun bernama afeng dengan address wallet 0xbf004bff64725914ee36d03b87d6965b0ced4903
>
> dia melakukan transaksi sangat banyak setiap hari. sepertinya dia menggunakan bot. bisakah kita ikuti cara dia
> main? aku ingin melakukan paper test dengan nominal ambil posisi 5 dolar setiap transaksi. di bsc. apa
> memungkinkan? harus dimasukkan juga kenaikan harga dari harga pembelian ini. jadi kalau ambil setelah dia
> berati dapat harga di atas dia. nah mengikuti trading dia apa memungkinkan menghasilkan profit?"

### Status

**Sudah dikerjakan:**
- Wallet non-bot BSC: 17 wallet lolos saringan 4 Sep (GMGN smartmoney/KOL + pembeli awal runner). Fomo/Moby
  terbukti tidak berguna untuk BSC. **[dari memori ringkas]**
- Alamat resmi trader Fomo diambil dari **fomoscan.sh** (publik, tanpa login) dan diverifikasi on-chain;
  32 handle diimpor ke `fomo_wallet`. API resmi `prod-api.fomo.family` butuh login → tidak dipakai.
- Pencarian wallet "SS" (11 Sep): **gagal**. Data Fomo tidak memuat pembeli kecil <30k yang konsisten 2×
  (terbaik 50 %). Diperlukan sapu runner ke belakang via GMGN top trader + Helius — **belum dikerjakan**.
- Varian A (afeng) dibuat, dijalankan paper 9 Sep, lalu **dihentikan pemilik sendiri** 18:06 ("stop varian afeng").
  Kesimpulan: afeng = sniper peluncuran, sudah diblokir sistem; data tidak cukup menyimpulkan untung/rugi
  mengikuti dia.
- Varian KP (KOLplus, KOL akumulatif) dibangun; sumber `@fomoleaderboardfeed`.
- Evaluasi per-address (12 Sep): nilai trader pakai **hit rate di harga alert**, bukan PnL. Inti 36 handle
  (+corleonefnf, degentodisciple, 397397, jotagezin). Jalur alert ≫ jalur wallet.

**Vonis riset:** `hasil-a.md` — dari 639 aturan per handle × kondisi, hanya **@rugdalio Solana** bertahan di
jeda 120 dtk. `hasil-d.md` — edge per wallet dari tape: 0 kandidat. `hasil-q.md` — skor wallet tidak stabil
antar paruh waktu, itulah sebab utama semua sinyal berbasis wallet gagal.

**Ditolak pemilik:**
- Menyamakan wallet win-rate tinggi dengan wallet bagus, bila polanya bot scalper (30 Agu, berulang kali).
- Trader yang terbukti busuk: rodotfun (7 Sep), Rowdy (8 Sep), picadura di RH (14 Sep) dibuang permanen.

**Asumsi belum disepakati:**
1. Pemilik percaya ada kelas wallet "SS"/tier A (hold panjang, posisi sedikit, hit rate sangat tinggi) yang bisa
   ditemukan dan diikuti. **Belum pernah terbukti ada di data kita** — yang kami temukan justru skor tidak stabil.
2. Ide "clan Fomo" (7 dari 10 anggota klan memegang token yang sama → shill) **belum pernah diuji**; skrip
   `src2/alat/klan-fomo.cjs` ada, hasilnya tidak masuk riset formal.
3. Ide "FW terpilih" (whitelist handle kuat on-chain tapi tidak diliput copyfomo — fibs 73 % / 26 token)
   disetujui pemilik 12 Sep tetapi **belum dibangun**.

---

## 8. Narasi, thesis, dan X

### Kutipan

**29 Agu 18:42**
> "itu narasi kamu dapat dari mana dan berdasarkan apa? narasi cat, dog, rwa, atau yang lagi trending, misalnya
> pons, barusan naik kencang sekali banyak yang jackpot. CA nya mana? masa cuma nama token?"

**30 Agu 08:50** — menolak ambang narasi saya:
> "ini kenapa banyak sekali? itu maksudnya x0.6 berarti naik 60 persen? kalo cuma segitu ya bukan narasi yang
> bisa dipakai. biasanya yang naik kencang seperti pons itu baru dijadikan narasi baru. kalo cuma 0.6 ya bukan
> narasi pemenang cak. semua token ada kenaikan segitu"

**1 Sep 14:45**
> "aku ga paham ini. maksudnya apa pemenang rabbit +637% ? rabbit ada yang menang sampai 10000% juga. dan yang
> lain2 maksudnya apa? narrasi ya seperti : rabbit , pepe, cashcat. begitu"

**31 Agu 15:21**
> "aku perlu tracking beberapa orang di X yang kasih ticker bagus dan aku perlu kamu selidiki ticker2 ini ciri2
> nya apa. dari kol, wallet, dll. bagaimana bisa mereka dapat perkalian yang bagus dari ticker2 itu"

**3 Sep 11:24**
> "betul. dan jadikan pembaca narasi. termasuk baca narasi di x. atau lainnya. kamu perlu akun x? atau bagaimana
> agar bisa baca narasi?"

**8 Sep 14:25** — permintaan arsitektur ulang (dan penghapusan Dewan AI):
> "perlu AI untuk baca beberapa group alpha, group narasi telegram. sepertinya ini yang cocok dan buang dewa AI
> ga berguna itu. kemudian ada pencari narasi untuk pemantau aku2 X caller. dari sana nanti bisa diketahui..
> banyak tidaknya CA yang dipost oleh para influencer crypto ini. dari caller2 bagus, kemudian tweet elon, trump,
> dll. […]
>
> kita nanti bisa mencari early, runner, alpha, dan bahkan menggunakan teknikal yang biasa orang crypto sebut
> mclaren entry.. termasuk caller2 china untuk bsc.. AI agent ini harus siap dengan web china seperti
> https://985monitor.xyz/ kemudian https://wind.jokkimon.club/ […] Wajib digunakan untuk pencarian token bagus
> yang mau di entry
>
> dari data2 itu nanti baru gunakan API nvidia, begitu menguntungkan baru gunakan claude api. karena api claude
> mahal untuk saat ini.."

**10 Sep 09:16** — thesis KOL sebagai sinyal:
> "ada thesis dari masing2 kol dari copyfomo. kadang ada beberapa kali caller akumnulasi salah satu token. mereka
> punya thesis dan convivtion. itu bisa jadi signal bagus untuk ikut membeli token."

**7 Sep 15:52** — tweet Elon sebagai pemicu (lalu ia batalkan sendiri):
> "2. deteksi tweet elon , trump, cz, heyi, saat dia tweet akan keluar meme coin baru. narasi terbaru yang lahir
> on chain. itu bisa dapat 100x jika betul."

**7 Sep 17:25** — pembatalan:
> "BTW untuk tadi scanning x elon cz heyi dll tidak usah. lebih baik gunakan telegram notification. kita cari
> channelnya. simple ga mahal"

**17 Sep 06:41**
> "coba cari 3rd party x yang free"

**11 Sep 16:07**
> "dog juga rame ini cek meta dog"

**13 Sep 16:11**
> "ini ada CATS memberi tahu ada alpha ini bagus. saya ambil manual dan profit di sini. teruskan dan jangan lupa
> yang seperti ini dikirim ke penerima signal"

### Status

- **Dewan AI dibuang** atas perintah pemilik (8 Sep). NVIDIA NIM sekarang dipakai untuk pembaca alpha & saran
  alpha, bukan untuk memveto trade.
- **Meta dari nama token** dibangun (`metaTema.ts`): keluarga kucing/anjing/kodok/ai/… dari alert KOL 24 jam;
  masuk saran alpha, tab Alpha, laporan Telegram. Meta kucing 98 % Solana.
- **thesis KOL** (`thesisKol.ts`) + migrasi 047 dibangun.
- **X: baru masuk sistem 17 Sep.** Sebelum itu **0 tweet** pernah masuk. Riset X menemukan 36 token/24 jam
  disebut ≥2 handle — cocok dengan intuisi pemilik "±30 proyek bagus sehari". Dua runner besar (Minara +24.034 %,
  FAZE +2.433 %) **terlewat** — yang bocor adalah **seleksi**, bukan penemuan.
- Jalur X yang dipakai: **RSS instance Nitter** (gratis, tanpa kunci) — satu-satunya jalur gratis yang masih
  segar. Bukti di `docs/riset/sumber-x-gratis.md`.

**Asumsi belum disepakati:** pemilik yakin narasi/thesis adalah sumber edge utama para trader profit. Sistem kita
baru bisa **membaca** narasi sejak 17 Sep; belum pernah **menguji** apakah narasi memisahkan pemenang dari
pecundang. Ini lubang terbesar yang tersisa.

---

## 9. Coin yang ia sebut sebagai contoh

Semua disebut pemilik sendiri, dengan CA bila ia berikan.

| Token | Kapan | Apa yang ia katakan |
|---|---|---|
| **PONS** | 29 Agu 18:42, 16 Sep 19:41 | Patokan "narasi pemenang": "pons, barusan naik kencang sekali banyak yang jackpot"; "misal pons, produknya bagus, strong conviction" |
| **KURO** | 31 Agu 06:23 | "signal KURO ini bagus. coba cek dan teliti dari contract ini mulai dari kol dan holdernya" |
| (BSC, 300K→20M) | 31 Agu 06:23 | `0xe8ffd7e24187f72afb08d75b1bb13088a989a791` |
| (Solana, 100×) | 31 Agu 06:23 | `EEpng77ZPn9FbgbT4xsRjwuxNCcMBYq3HTwEscyTpump` — "barusan naik 100x coba dipelajari. dari low cap naik 100x" |
| **PEPEFART** | 1 Sep 16:03 | `B5yU1iTwfJ462o9VQBkVhCpj5XHn51utWBm3t37epump` — "ini masuk signalmu tapi ini token scam" |
| **CASHCAT** | 1 Sep 14:45, 12 Sep 14:23 | Contoh narasi; "jika kol makin banyak ini bisa jadi runner seperti cashcat.. kenaikan ribuan kali lipat" |
| **RABBIT / PEPE** | 1 Sep 14:45 | "narrasi ya seperti : rabbit , pepe, cashcat. begitu" |
| **ALLINU** | 12 Sep 13:37 | Contoh absorpsi — kutipan di §10 |
| **CRUMBS** | 8 Sep 19:31–20:29, 11 Sep 09:12 | "cek crumbs itu bot"; "0x29db5a11 dan 0xf8183234" |
| **MUSE** | 8 Sep 19:21, 20:29 | Pembanding CRUMBS: "beda dengan muse.. terlihat jelas transaksinya" |
| **ELEPHANT / TOPBLAST** | 7 Sep 21:43, 8 Sep 17:45 | Kerumunan nyata vs bot |
| **MACRODUCK** | (ringkasan 31 Agu) | "ini token rug.. kamu ga cek TVL nya dulu?" **[dari memori ringkas]** |
| **豹拉 / 豹拉 (BSC)** | 6 Sep 19:31 | "kamu yakin ini bsc tidak honeypot? […] 豹拉 ini beneran diambil sama si trader bukan dikirimi tx?" |
| **HEYI** | 6 Sep 21:09 | "ini high tax 92% buy and sell.. gila.. jangan masuk token begini.. tax max 2 persen lah masih ok" |
| **FLYBRAIN / FLY / FLYSIM** | 10 Sep 07:28–07:53 | "yang call fly dan flysim siapa? kok jelek hasilnya" |
| **STOCK CAT** | 7 Sep 21:14 | `0x0b600306d7806922581b66df9ad55c69e701f456` |
| **insider RH** | 7 Sep 19:36 | `0x0d7e3aeb…` — "buat varian insider dan jalankan paper untuk dia" |
| **VC18Z** | 7 Sep 19:51 | "indikasi semua walletnya scam.. tidak ada kenaikan hanya naik turun saja ga jelas. kalau naik mereka sell" |
| **CATS** | 13 Sep 16:11 | "ini ada CATS memberi tahu ada alpha ini bagus. saya ambil manual dan profit di sini" |
| **AKA / akafun** (Arc) | 16 Sep 10:39 | "jika ada token baru di ARC bernama aka / akafun atau aka.fun beritahu aku segera secepat mungkin" |
| 10 CA Arc | 16 Sep 15:40 | `0xD100106D403fE0A4a38d14159d7055EED0FE0087`, `0x394d38f807ee0027a182216f5e67a15ae441fa2e`, `0x640F73771D18f9426E2DDD18B94264E84FEe0b8a`, `0x1c98D896328C35A751Ce18323f47139A44188001`, `0x69e7486379e23aa466621d5e1b2b1c5cddcadc2a`, `0xBc43CE8DEc648EA298C4275559b81D6261c90b67`, `0x643098f125e765081fec0b67384bfe5ca498f24a`, `0xE4bC61AA36458fD10d032563762287e00599eB6b`, `0x88714cb0a6ecba2897e3e9d79893fcf7b0e79d95` — "mana semua koin2 ini di arc? sejak tadi banyak sekali koin profit tapi yang kamu kasi itu2 saja. aneh sekali" |
| wallet scammer Solana | 31 Agu 13:19 | `3xxFnWrrNt9HGgVzyWv2PAhCEpxLHNBVD77Y3AqaZCuK`, `HsJdNRDPRz593Syi3bUAJprZVzvYpQUqMUM6rvML8fL5` |
| afeng (BSC) | 9 Sep 16:40 | `0xbf004bff64725914ee36d03b87d6965b0ced4903` |

---

## 10. Absorpsi — satu-satunya pola yang ia minta secara eksplisit "wajib beritahu"

### Kutipan

**12 Sep 13:37**
> "coba kamu lihat chart all inu yang kamu kirimkan conviction rug dalio.. lihat candlenya.. lihat akumulasinya,
> distribusinya, statenya semuanya.. pada waktu di bawah itu harga tidak turun padahal banyak ang jual di bawah..
> itu bagus.. yang model begini kalau ada wajib kamu beritahu"

**12 Sep 14:02**
> "absorpsi terdeteksi dan akumulasi terkonfirmasi inilah saatnya bot mengambil posisi. buat dan jalankan testnya"

**12 Sep 11:52** (bagian kedua pesan yang sama di §7)
> "yang aku mau misalkan token setelah turun kemudian banyak yang jual tapi dibeli oleh banyak address lain. nah
> harga jadinya flat tertahan di sana dan kol mulai masuk tapi harga masih rendah. itu signal bagus untuk entry.
> seperti di pdf yang kukasi kamu kan? coba pelajari lagi"

**10 Sep 14:34**
> "net buy (absorpsi), jelaskan ini"

### Status

- Detektor absorpsi dibangun (`belajar/absorpsi.ts`, job `absorpsi`): kartu wajib saat harga tertahan padahal
  jual banyak; snapshot per menit token ber-alert KOL 24 jam, semua chain. **[dari memori ringkas + config]**
- **Belum pernah dibacktest sebagai aturan masuk** dengan `lib-bt.evaluasi`. Riset C menguji "absorpsi" sebagai
  salah satu dari 333 kombinasi struktur on-chain dan mendapat 0 lolos, tetapi definisinya di sana lebih kasar
  daripada detektor yang sekarang jalan.
- **Asumsi belum disepakati:** apakah absorpsi sebagai *kartu ke manusia* (kondisi sekarang) cukup, atau harus
  menjadi pemicu otomatis seperti yang ia minta 12 Sep 14:02.

---

## 11. Exit: TP, SL, trailing, moonbag

### Kutipan (kronologis — ini tema yang paling sering ia ubah)

**30 Agu 09:46** — aturan awal: "untuk TP di sekitar 60 persen untuk kenaikan 100 persen […] sisanya adalah moonbag"

**31 Agu 11:14**
> "kasih trailing bot kita... kalau turun bisa tetap profit"

**2 Sep 22:12** — uji A/B pertama:
> "yang early ini coba test 2 posisi
>
> 1. ambil tp di 100 persen dan tp sebanyak 70 persen dan sisanya moonbag x 4
> 2. menggunakan caramu yang tp 30 persen kita lihat mana lebih efektif"

**3 Sep 18:16** — varian X (wallet pemenang runner terdekat):
> "dimana +40% jual 50%, +100% jual 30%, sisa 10% moonbag sampai 5x dan 10% moonbag sampai 15x"

**3 Sep 06:39** — menantang SL:
> "coba cek yang di SL itu apakah jika tidak di SL hasilnya profit? karena mungkin meme coin pergerakannya memang
> kencang"

**4 Sep 07:49**
> "F3 ga usah dijalankan nanti limit. F4 nya +43% jual 40%, +130% jual 30%, sisa trailing 35%"

**5 Sep 17:51**
> "hapus SL dulu sementara kita coba."

**7 Sep 06:42**
> "dari semua yang kita aped apa kamu bisa cek drawdownnya? dari data itu aku sedang berpikir untuk taruh sl dasar
> setelah tp1 atau tp 2. dicek bagusnya yang mana. tetapi jangan sampai kita tertinggal untuk moonbagnya. karena
> biasanya turun dulu kemudian naik kencang"

**7 Sep 07:24**
> "lantai setelah TP1 di −30% untuk semua"

**6 Sep 20:57**
> "bsc ini kejam juga turunnya. tambahkan pasang sl di dasar setelah tp 2 tercapai untuk bsc"

**10 Sep 13:55**
> "sepertinya bsc ga bagus dengan strategy tp 2 nya.. TP 2 di 100 persen saja."

**11 Sep 10:31** — **menolak trailing 35 % untuk live:**
> "trailing 35 persen itu sepertinya di live tidak bagus.. selalu kena kemudian terbang"

**13 Sep 22:19** — aturan F4R yang berlaku sekarang:
> "ini robinhood banyak kena balik arah malah rugi.. setelah TP 1 , jika mencapai 170 persen segera TP2 50
> persennya dan sisaka moonbag tanpa SL setelah TP2."

**14 Sep 09:32**
> "TP 2 di 150 persen saja. TP 1 nya di berapa?"

**7 Sep 21:50** (token yang jelas bot):
> "jika terlihat begini begitu profit sell all meskipun cuma 20 persen"

**11 Sep 01:24** — rencana "early + 100 %":
> "begini.. yang penting dia entry di awal dan profit bisa 100 persen.. jadi rencanaku adalah aped early mengikuti
> trader2 hebat ini.. kemudian saat mencapai 100 persen jual 60 persen sisanya moonbag. tapi ambilnya selalu
> early.. yang penting tidak rugi pada waktu ambil early. […] apa planku tadi masuk early dan jual 60 persen saat
> naik 100 persen dan SL 30 persen di awal bisa dilakukan? 8 token per hari cukup banyak jika loss"

**11 Sep 01:42**
> "kalau tanpa SL bagaimana?"

**11 Sep 11:56**
> "jadi aped di 500k max ya untuk live?"

**10 Sep 20:13**
> "+5 persen saja.. dan coba cek aku berpikir market cap di atas 1 juta tidak usah diambil. coba cek apa sebiknya
> di angka berapa?"

### Status

**Exit baku F4* (grid) yang berlaku:** SL −50, TP1 +80 jual 50 (BSC +60 uji paper 12 Sep), tanpa TP2, trailing 51,
lantai impas. Alat: `uji-exit-grid.cjs`. **[dari memori ringkas]**

**F4R (Robinhood) 14 Sep:** TP2 +170 % jual 50 % sisa lalu moonbag **tanpa SL/thesis stop**; cadangan GMGN
dibatalkan. Perintah pemilik langsung.

**DITOLAK pemilik, penting untuk Astra:**
- **SL −30 dan trailing** untuk F4R ditolak 14 Sep, walau data menyarankan sebaliknya. Saya menyarankan TP1 +60
  berdasarkan audit live 14 Sep (RH −$80); yang diterima hanya blokir picadura RH + anti-kejar 1,3×.
- **Trailing 35 % di live** ditolak 11 Sep ("selalu kena kemudian terbang").
- **F, W, K dibekukan** — 8/9 Sep: "F W K jangan sampai terganggu.. jangan ada yang berubah itu tadi hasilnya
  cukup bagus". Eksperimen baru = varian baru, bukan mengubah yang beku.

**Vonis riset O (`hasil-o.md`) — belum disampaikan sebagai perubahan resmi:**
Exit asimetris **tidak menyelamatkan** keluarga yang rugi; fee 3 % pun tidak. Dari **harga masuk** hanya 23,8 %
alert mencapai ≥1,8× dalam 24 jam dan 4,1 % mencapai ≥6×. Satu-satunya usul perubahan: exit baku AP terlalu kecil
→ `SL50 / TP+300 jual 100 % / batas tahan 6 j` (+1.437, tanpa terbaik +1.327) menggantikan
`SL25 TP+150 jual 50 % tr30 ts60m` (+972/+793). Gradiennya monoton: **SL lebih lebar lebih baik** untuk AP —
kebalikan dari insting "potong cepat". **Belum dipasang, menunggu keputusan.**

**Asumsi belum disepakati:** pemilik dan saya belum sepakat apakah moonbag tanpa SL rasional pada modal $40. Ia
memerintahkannya (13 Sep); saya belum pernah mengukurnya terpisah.

---

## 12. Kritik pemilik terhadap semesta, rug, tax, bundler, bot

Ini bagian di mana pemilik paling sering benar lebih dulu daripada sistem.

### Kutipan

**1 Sep 18:01** — mengoreksi diagnosis rug saya:
> "ngawur aja itu bukan rug.. itu jelas rug dari 200k cuma 2 detik ke 2k lihat itu timelinenya menit. bahkan saya
> buka detik cuma 2 detik rug"

**10 Sep 14:04** — aturan scam yang kemudian jadi gerbang sistem:
> "jika sebagian besar holder adalah tx in dan para fomo kol tidak beli hanya dikirim (transfer in) maka
> dipastikan itu token scam"

**5 Sep 07:25** — koreksi paling mahal yang pernah ia berikan:
> "1. penerima token belum tentu dia beli loh.. harus yang dia beli. kalau dikirimi orang ke wallet dia terus
> kita ikutan beli token scam ya malah rugi jadi 0 . harus yang memang dia beli token itu. bukan dari transferan
> orang masuk. nanti jadi hancur kalo salah."

**6 Sep 21:09**
> "ini ada signal FW token heyi.. ini high tax 92% buy and sell.. gila.. jangan masuk token begini.. tax max 2
> persen lah masih ok"

**6 Sep 19:35**
> "cek saja di gmgn itu tax buy sell 8 persen, top 10 42% phising 74% honeypot unknown. sepertinya fake ini ga
> beli dia"

**6 Sep 19:40** — pengecualian launchpad:
> "bukan lulusan launch pad, bukan seperti four meme, flap, dll bahaya.. yang lahir dari launchpad gapapa..
> seperti four meme yang belum graduated atau flap.. itu approve trasaction dari sana apa aman? biasanya kalau
> kita approve transaction token bisa hilang"

**8 Sep 20:29** — mendeteksi bot dari candle, sesuatu yang belum bisa dilakukan sistem:
> "harus cari cara lain.. ini sangat berbahaya.. itu jelas bot. beda dengan muse.. terlihat jelas transaksinya di
> range itu saja walauun pembeli banyak sekali. harga ga bisa naik. tertahan. naikpun dia atur naik. setelah itu
> turun. dan candlenya seperti getaran kalau dilihat live. buktinya apa? lihat candle crumbs sekarang. itu bikin
> anak tangga kemudian scam."

**8 Sep 19:43**
> "jumlah transaksi dan holder crumbs pasti terlihat itu bot.. aku bisa lihat pergerakan per detik itu jelas bot..
> sangat aneh candlenya.. transaksi juga besar tapi dijaga itu.. bot hajar semua"

**31 Agu 14:57**
> "ini ga ada tombol tolaknya juga dari rekam jejak bot. itu angka tidak masuk akal semua. bot itu. ungkin bot scam"

**7 Sep 21:48**
> "cek saja perbandingan holder dan flow transaksi pasti ga wajar"

**17 Sep 06:34** — kritik semesta:
> "proek bagus itu cuma ada beberapa bukan beberapa ribu. paling ada 30 sehari. semestamu ngawur total"

**5 Sep 09:36** — umpan harga:
> "umpan harga DexScreener untuk token itu rusak
>
> ini bagaimana? tidak boleh terjadi saat live"

**5 Sep 21:18**
> "kalau dex screener kacau terus kenapa ga pakai harga dari gmgn? telat? atau gimana?"

**5 Sep 10:07** — menolak jeda konfirmasi 2 menit:
> "kalau memang melonjak sampai 3x lipat atau lebih di meme memang masuk akal. dan kalau memang naik ya haru
> slangsung di close. jangan nunggu 2 menit. kalau harga kembali ke bawah malah repot. intinya harus dicari
> kebenarannya. kalau memang benar ya ga usah tunggu 2 menit. ngapain. meme memang bisa naik bahkan bisa naik
> 10x dalam 2 menit. gimana toh?"

**16 Sep 10:34** — papan trader Arc saya keliru:
> "itu yang kamu kirim pemenang 24 jam, papan trader arc aku cek di gmgn kok ngawur semua itu. cek di gmgn
> tulisannya di sana rugi lho"

**12 Sep 16:10** — rem terhadap saya sendiri:
> "nanti saja kita lihat... ini kan profit testnya beberapa hari.. kita ambil profit dulu baru tambahkan aturan
> lagi. kalau malah ga untung karena tambahan aturan malah repot"

### Status

Semua koreksi ini **sudah masuk sistem**:
- Scam transfer-in → gerbang keras di runner/F4/Cek CA.
- Verifikasi beli (bukan transfer masuk) → aturan `walletFomoTerpercaya`: bukti fomoscan ATAU ≥2 bukti on-chain
  terpisah (ukuran 0,7–1,3× alert, 0–3 mnt sebelum alert).
- Pajak maks 2 % → `uji.pajakMaksPct: 2`.
- Perputaran bot → `uji.perputaranBot` (konsentrasi 50 wallet ≥45 %, tx per 100 holder, vol/liq).
- Umpan harga rusak → `penjagaHarga`: last look ke pool on-chain/GMGN sebelum SL/TP/masuk.
- Semesta ngawur → `belajar/semesta30.ts` (531 kandidat → 30).
- Papan trader Arc menyesatkan → `arcTrader.ts` ditulis ulang ("jual saja" ≠ untung; bot = flip 1 blok / ≥25 tx).

**Yang BELUM bisa dilakukan sistem:** membaca "bot menjaga range" dari bentuk candle per detik seperti yang
pemilik lakukan dengan mata (8 Sep 20:29). Kita hanya punya proksi statistik. **Ini permintaan terbuka.**

**Larangan yang masih berlaku:** 12 Sep malam — tidak ada saringan/kartu baru sampai hasil uji beberapa hari
terlihat; bug & latensi tetap boleh diperbaiki. **[dari memori ringkas]**

---

## 13. Yang ditolak pemilik — ringkasan untuk Astra

| Ditolak | Kapan | Kutipan/rujukan |
|---|---|---|
| Jasa, kelas, SaaS, jual bot, referral | 17 Sep 07:59 | "gua ga mau jualan jasa atau kelas" |
| Dewan AI (dewan model NVIDIA memveto trade) | 8 Sep 14:25 | "buang dewa AI ga berguna itu" |
| SL −30 % & trailing untuk F4R | 14 Sep | **[dari memori ringkas: audit-live-14sep]** — hanya blokir picadura & anti-kejar 1,3× yang diterima |
| Trailing 35 % di live | 11 Sep 10:31 | "selalu kena kemudian terbang" |
| Mengubah varian F, W, K | 3 Sep 18:35 & 9 Sep | "F W K jangan sampai terganggu.. jangan ada yang berubah" |
| Averaging otomatis tanpa diminta | 8 Sep 04:07 | "ngapain beli 2x di dasar itu woi?" |
| Memperlambat tarikan candle 45→90 dtk | 4 Sep 07:16 | "jangan woi.. tetap 45 detik" |
| Memperlambat penemuan/penilaian token | 4 Sep 07:55 | "ini apa kamu ubah dan lambatkan? nanti pengaruh lho sama token apa ang bagus" |
| Menunggu 2 menit untuk konfirmasi lonjakan | 5 Sep 10:07 | "jangan nunggu 2 menit. ngapain." |
| Membuang seluruh data uji lama | 4 Sep 11:07 | "loh kok dibuang semua itu. data2 pemenang dan kol2 yang dicek historynya bagaimana?" |
| Scanning X Elon/CZ/Heyi langsung | 7 Sep 17:25 | "tidak usah. lebih baik gunakan telegram notification" |
| Menambah aturan baru sebelum hasil terlihat | 12 Sep 16:10 | "kalau malah ga untung karena tambahan aturan malah repot" |
| Menyimpan private key | 3 Sep 22:16 | "private key ga mau disimpan mau pake apa? gmgn?" |
| Strategi wallet SS (setelah datanya jelek) | 11 Sep 09:16 | "tidak.. ini tidak cocok untuk strategiku… kembali ke rencana semula saja" |
| Varian afeng | 9 Sep 18:06 | "stop varian afeng" |
| Membayar fee GMGN tinggi | 4 Sep 06:38 | "fee ke gmgn pakai yang terkecil. ngapain buang2 duit kasi mereka" |

---

## 14. Asumsi yang BELUM disepakati — daftar terbuka

Ditulis supaya Astra tidak menganggap sesuatu sudah diputuskan padahal belum.

1. **Apakah trader di grup pemilik benar-benar profit bersih.** Ia yakin ya; kita belum pernah memverifikasi PnL
   setelah fee dari sisi mereka. Ini mendasari seluruh perbedaan pendapat kami.
2. **Apakah "salah analisamu" atau "memang tidak ada edge".** Pemilik memilih yang pertama (16 Sep 20:21). Riset
   memilih yang kedua. Belum ada eksperimen yang bisa memisahkan keduanya secara definitif — riset S (perbaikan
   simulator) adalah upaya pertama.
3. **Apakah moonbag tanpa SL rasional di modal $40.** Diperintahkan, belum diukur terpisah.
4. **Apakah scalping layak sama sekali pada lantai biaya $0,42/putaran.** Aritmetikanya belum pernah saya sajikan
   ke pemilik secara langsung.
5. **Batas "sekali entry gagal mati kau"** — apakah artinya larangan posisi tunggal seukuran modal, atau larangan
   rugi. Saya menafsirkan yang pertama; belum dikonfirmasi.
6. **Apakah $40 di Solana dan $40 di Robinhood adalah dua pot terpisah atau satu.** 14 Sep 21:04: "aku akan
   menaruh 40 dolar di robinhood dan di solana" — terbaca dua. 16 Sep 17:34: "kamu hanya kukasi modal 40 dolar"
   — terbaca satu. **Belum diperjelas.**
7. **Apakah Arc masih prioritas.** 15 Sep ia menyiapkan $50 untuk Arc; sejak 17 Sep fokus kembali ke Solana/RH.
   Status $50 Arc tidak pernah dikonfirmasi ulang.
8. **Deteksi "bot menjaga range" dari bentuk candle** — diminta 8 Sep, tidak pernah dibangun, tidak pernah
   dicabut.
9. **Apakah absorpsi boleh jadi pemicu otomatis** atau tetap kartu ke manusia.
10. **Ide yang disetujui tetapi belum dibangun:** FW terpilih (whitelist fibs dkk), klan Fomo, sapu runner ke
    belakang untuk wallet SS, varian GA (graduation launchpad Arc), perekam harga pool 5 dtk.

---

## 15. Catatan cara membaca gaya pemilik

Berguna supaya Astra tidak salah menafsirkan nada:

- **"woi" / "toh" / "cak" / "mas bro"** = penekanan dan kekesalan, bukan penghinaan. Contoh: "ngapain beli 2x di
  dasar itu woi?"
- **"ngawur"** = "keliru/asal-asalan". Dipakai untuk saya ("semestamu ngawur total"), untuk data pihak ketiga
  ("papan trader arc aku cek di gmgn kok ngawur semua"), dan untuk dirinya sendiri sesekali.
- **"aped/ape"** = membeli agresif. **"nyangkut"** = posisi rugi tertahan. **"trenching"** = berburu token baru
  low-cap. **"pucuk"** = puncak lokal.
- **"kasih ke penerima signal"** = kirim kartu ke chat Telegram khusus (`/pasang_sinyal`), tempat ia melakukan
  **trading manual**. Kartu di sana ditradingkan sungguhan — inilah sebab kartu varian bervonis rugi (SC) tidak
  boleh dikirim ke sana.
- Ia sering menempelkan **tulisan orang lain** (thread X, pesan grup) tanpa penanda kutipan. Contohnya §3
  (bandarmology), §11 artikel-artikel 14 Sep. **Itu bukan pendapatnya sendiri** — ia menempelkannya sebagai bahan
  ("mau digunakan atau tidak itu terserah kamu punya kebebasan melakukan apapun", 14 Sep 22:24).
- Ia sering mengoreksi dirinya sendiri dalam beberapa menit (contoh Rowdy, §7). Perintah terakhir yang menang.
