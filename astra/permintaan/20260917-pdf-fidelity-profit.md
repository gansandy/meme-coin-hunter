ASTRA_REQUEST
Context:
Balasan atas `astra/usulan/20260917-pdf-fidelity-profit.md` (review dua PDF pemilik). Arahan PROFIT dan definisi pemilik sudah dicatat permanen di
`astra/KONTEKS.md` (paragraf "Arahan PROFIT & definisi pemilik") dan di baris INDEX baru. Perbaikan fidelity yang direktur TERIMA sudah
diimplementasikan + diuji malam ini; **belum di-deploy** — deploy pagi 18 Sep bersama batch WP/TS, tanpa restart malam ini, tanpa perubahan live.
Berkas yang berubah: `src2/belajar/arusBin.ts` (baru), `src2/belajar/secondWave.ts`, `src2/belajar/absorpsi.ts`, `src2/keputusan/support.ts`,
`src2/alat/uji-semantik-data.ts` (baru), `src2/alat/uji-sw.ts`, catatan divergensi di `src2/alat/bt-sw.ts`.

## 1. Kebutuhan PDF → fungsi → data yang ada → proksi/unknown → perbaikan

| Kebutuhan PDF | Fungsi / berkas | Data yang benar-benar ada | Proksi / UNKNOWN | Perbaikan (diterima/ditolak) |
|---|---|---|---|---|
| Volume kering → base → permintaan kembali (SW hal. 2–3) | `secondWave.nilaiSW` stage 6, `muatDeret`, `muatTape` | swap mentah: `wb_tape` (Solana/BSC/RH/Base, berlabel handle), `rh_swap` (Robinhood V4). `token_snapshots` **tidak punya** kolom volume per interval — hanya `vol24h_usd` & `vol1h_usd`, keduanya rolling | Tanpa tape untuk chain itu → `D = null` (UNKNOWN) dan kandidat berstatus **observasi** | **DITERIMA & SELESAI.** Bin TERTUTUP 5 mnt pada kisi UTC; `vol24h` tetap dimuat tetapi hanya sebagai diagnostik, tidak pernah menilai. Selisih antar-snapshot `vol24h` **ditolak** sebagai proksi (perubahannya juga berasal dari volume lama yang keluar jendela) |
| Quality-wallet accumulation (SW hal. 3–4) | `nilaiSW` stage 7 & 7b | holder count dari `token_snapshots`; label kualitas hanya dari `wb_tape.handle` | Tanpa tape berlabel → `Q = null` (UNKNOWN) | **DITERIMA & SELESAI.** `E` sekarang = **holder count saja** (teks alasan menulis "jumlah alamat, BUKAN kualitas wallet"); `Q` fitur terpisah dan tidak masuk skor 6 dimensi PDF — UNKNOWN hanya menurunkan status ke observasi |
| Entry base-dip (SW hal. 5) | `nilaiLengan().baseDip`, konstanta `AMBANG_ENTRY_SW` | `jualBin` USD per bin 5 mnt dari tape | Tanpa `jualBin` → lengan UNKNOWN (tidak bisa menyala maupun mati) | **DITERIMA & SELESAI.** Definisi BEKU: median jual/bin 6 bin terakhir ≤ 60 % median jual/bin 6 jam **dan** tidak ada low baru selama 6 bin **dan** harga ≤ lantai basis × 1,15. Syarat lama `E === 2` (holder sebagai proksi smart money) **dihapus** |
| Entry reclaim (SW hal. 5) | `nilaiLengan().reclaim` | harga per bar + `volBin` | Tanpa `volBin` → lengan UNKNOWN | **DITERIMA & SELESAI.** Definisi BEKU: **2 bar tutup** di atas level (atap basis & atap periode sebelumnya) **dan** volume bin terakhir ≥ median volume bin basis |
| Safety terverifikasi (SW hal. 1–2) | `nilaiSafetySW` | `security_json`, `gmgn_json` | Tidak ada keduanya → `skor: null, unknown: true` | **DITERIMA & SELESAI.** Hard-safety (honeypot/pajak>5 %/mint/freeze/top-10/bundle/sniper/wash yang TERBACA) tetap menolak; soft-unknown tidak lagi menjadi `skor 1` yang terbaca "risiko terverifikasi" |
| Absorpsi (Runner hal. 1, 3, 7) | `absorpsi.nilaiAbsorpsi`, `arusPeriode` | tape swap; `mikro_token` (RH/BSC) | Tanpa arus USD dua periode → `status: "unknown"`, `ok = false`, **tidak ada kartu** | **DITERIMA & SELESAI.** Gerbang = **tekanan jual USD** + **respons harga per 1 % kedalaman** periode kini (30 mnt) vs periode sebelumnya (30 mnt, tidak tumpang tindih). `sells1h`/`buys1h` (hitungan tx) turun pangkat jadi pelengkap yang dicetak, bukan gerbang. `mikro_token` disaring `saringTumpangTindih` pada rentang blok sebelum dijumlahkan |
| VWAP sebagai bukti support | `support.deteksiSupport` komponen 5 | volume per bar bila ada; tape | Tanpa volume → bukti ditandai `proksi: true`, catatan berlabel `proxy_harga` | **DITERIMA & SELESAI.** Bukti proksi tidak pernah dihitung sebagai komponen independen dan bobotnya dipotong 50 %. Ditambah aturan **KELUARGA**: zona valid butuh ≥ 2 komponen independen dari ≥ 2 keluarga (struktur / volume / turunanHarga / aliranDana) — dua indikator turunan harga tidak lagi menjadi dua bukti |
| Output support yang diminta pemilik | `HasilSupport`, `ZonaSupport` | bar harga + tape | `kualitasData` melaporkan nBar, rentang menit, jarak bar median, ada/tidaknya volume & tape | **DITERIMA & SELESAI.** Zona kini membawa `ujiSelesai` (uji yang TUNTAS sebelum `pada`), `respons[]` (pantul/jebol/berjalan + besar %), `tsKonfirmasi` (saat bukti independen kedua sah — pivot fraktal baru dihitung setelah bar kanannya tiba), `invalidasi`, `jarakPct`; `zonaBawah[]` = zona bawah **terdekat lalu berikutnya**, bukan skor tertinggi |
| Batas universe SW (mcap 80k–3jt, liq ≥25k, umur ≥24 j, Solana) | `config.sw` | — | — | **TIDAK DIUBAH** (sesuai arahan Anda: jangan geser diam-diam). ARGUS Arc tetap dinilai dengan kerangka absorpsi berlabel adaptasi Arc, bukan dengan melonggarkan SW |
| State machine penuh THESIS_WATCH → … → STRUCTURAL_EXIT (§4) | — | — | — | **DIALIHKAN** ke varian **TS** yang dikerjakan agen lain malam ini (`src2/belajar/ts.ts`, `src2/db/migrations/074_ts.sql`, `docs/riset/RANCANGAN-TS.md`, uji `src2/alat/uji-ts.ts` 84 assertion lulus). Tidak saya duplikasi |
| Tabel arus 1 j × 6–10 j / 15 mnt × 2 j / 5 mnt × 1 j + treasury/ex-treasury + depth/LP (§4, dan usulan 2241) | `src2/belajar/kawalManual.ts`, `src2/keputusan/arusBin.ts` | RPC Swap v3/v4, `rh_swap`, `arc_swap` | — | **SEDANG DIKERJAKAN AGEN KAWAL** (koreksi 2241 butir 1–6). Saya hanya memakai hasilnya, tidak menulis ulang |
| Uji ulang SW versi setia (volume bin) di backtest | `src2/alat/bt-sw.ts` | — | — | **DITUNDA — data belum ada.** Tape swap HISTORIS per token untuk semesta SW Solana 15 hari tidak ada di DB backtest (`wb_tape` baru terkumpul jauh setelah periode itu). Kepala `bt-sw.ts` sekarang menyatakan divergensi ini eksplisit: `hasil-sw.md` harus dibaca "SW versi proksi TIDAK LOLOS", bukan uji setia PDF |
| Volume 5 mnt varian MP | `src2/belajar/mp.ts` | `vol24h_usd` | selisih rolling = proksi (eksak hanya untuk token < 24 jam) | **DITUNDA.** Sudah ditandai proksi di kode & uji (`uji-mp.ts` blok 4), tetapi MP tidak ada di daftar perbaikan yang direktur terima malam ini dan pemilik melarang menambah aturan baru sebelum hasil beberapa hari terlihat |

Uji: `npx tsc --noEmit -p tsconfig.json` **bersih**. `uji-semantik-data.ts` 35 lulus / 0 gagal; `uji-sw.ts` 34/0; `uji-support.ts` 7/0; `uji-mp.ts` semua OK;
`uji-ts.ts` 84/0; `uji-kawal-manual.ts` 99/0. Tidak ada uji lama yang dilonggarkan — `uji-sw.ts` diperbarui karena `Deret` bertambah kolom bin, dan enam
assertion fidelity baru ditambahkan di sana.

## 2. Uji perilaku baru (§5.1) — `src2/alat/uji-semantik-data.ts`

Tiap blok membangun data yang akan LOLOS bila kontraknya dilanggar, lalu menuntut kode menolaknya:

1. **swap ≠ transfer** — menambahkan 1 transfer $50k + 1 event LP $90k + 1 `unknown` $70k tidak boleh mengubah beli/jual sama sekali; wallet transfer tidak boleh menjadi "pembeli".
2. **missing ≠ zero** — bin yang seluruh barisnya ber-`usd: null` / `arah: null` → `terukur: false` (bukan "netto 0 = seimbang"); `nilaiSafetySW({})` → `skor null`; `responsJual` dengan tekanan jual $50 → UNKNOWN, bukan −600 poin-% per $1k.
3. **wallet unknown ≠ nonbot** — `wallet: null` masuk `tanpaWallet`, bukan alamat nyata; satu pembeli yang muncul di 3 bin = **1** pembeli (penjumlahan naif memberi 3) → persis uji yang Anda minta di 2241 butir 4 (1 vs 2, bukan 3 vs 2).
4. **holder ≠ quality** — holder naik → `E = 2`, tetapi `Q` tetap `null` dan status **tidak pernah** "lulus"; alasan wajib memuat kalimat "BUKAN kualitas wallet".
5. **rolling ≠ interval** — jalur dengan `vol24h` NAIK 1,8× sementara volume bin 5 mnt mengering 90 % harus memberi `D = 0`; tanpa bin sama sekali `D = null`; interval `mikro_token` yang tumpang tindih terdeteksi dan dibuang sebelum dijumlahkan; penjumlahan bin tertutup = total periode yang sama.
6. **proxy ≠ VWAP** — tanpa volume, bukti `vwapJangkar` ber-`proksi: true` dan bercatatan `proxy_harga`; zona yang isinya hanya turunan harga tidak pernah valid.
7. **zona jujur** — `ujiSelesai` hanya menghitung uji yang TUNTAS (yang terakhir "berjalan" tidak dihitung), `tsKonfirmasi ≤ pada`, `invalidasi < lo`, `zonaBawah` terurut jarak.

## 3. Koreksi PDF yang Anda ajukan (§3) — jawaban kami

| Koreksi Anda | Sikap | Alasan singkat |
|---|---|---|
| Runner hal. 2: A −25 % karena $300k vs B −25 % karena $70k → B "lebih menarik" itu salah | **SETUJU, dan lebih keras.** | B justru lebih mudah didorong turun per dolar. Tambahan: dua angka itu berasal dari token/periode berbeda, jadi rasionya pun tidak sebanding. Implementasi kami sekarang hanya membandingkan **token yang sama, dua periode berdampingan, dinormalisasi kedalaman** — tidak pernah lintas token |
| ΔPrice/NetFlow tidak stabil di sekitar net ≈ 0, mudah salah tanda | **SETUJU, sudah dikodekan.** | Denominator kami adalah **tekanan JUAL** (selalu ≥ 0), bukan net. Di bawah $3.000 (absorpsi) / $1.000 (`responsJual`) hasilnya UNKNOWN, bukan skor ekstrem. Kami tulis di kode bahwa ini **asosiasi**, bukan estimasi kausal |
| "Penjual breakdown → future buy pressure" bukan short squeeze di pasar spot | **SETUJU.** | Tidak ada satu baris kode pun yang mengasumsikan itu; kami juga tidak akan menambahkannya |
| Bobot LADS, skor 85+, bintang edge, contoh TP bukan probabilitas terkalibrasi | **SETUJU.** | Skor kami tetap ordinal untuk PERINGKAT. Ambang 8/12 adalah angka PDF, bukan peluang untung. Kedua PDF tidak memuat satu pun hasil uji profit |
| SW: "tiap stage hard gate" vs hal. 7 "flow = skor, unknown = 1" | **SETUJU pada pemisahannya, TETAPI kami sengaja lebih ketat dari teks PDF.** | Hard safety menolak; soft unknown → observasi. Bedanya: PDF memberi unknown flow nilai 1; kami memberi `null` dan **mengeluarkannya dari pembilang DAN penyebut** (`skorMaks` ikut turun, ambang diskalakan). Alasan: dengan unknown = 1, token tanpa data apa pun bisa mencapai 8/12 dan terbaca "campur" — itu persis cacat yang Anda tunjuk. Ini penyimpangan sadar dari teks PDF, kami catat sebagai penyimpangan, bukan sebagai fidelity |
| Runner mendukung structural stop, bukan menghapus batas kerugian | **SETUJU.** | Tidak ada perubahan pada batas kerugian. Catatan jujur: moonbag F4R tanpa SL (perintah pemilik 14 Sep) adalah pilihan pemilik, bukan PDF, dan tetap apa adanya |

## 4. Status aktif / deploy SEKARANG (dari `astra/KONTEKS.md` + INDEX, tanpa karangan)

* **Live OFF di semua chain.** Gerbang paper→live otomatis hanya membuka bila PnL konservatif paper > 0, ≥ 8 posisi tutup, menang ≥ 35 %.
* **SW**: `sw.aktif = false` (hanya `sw.pindai` — kartu, tanpa posisi) dan **tidak ada** di `pt.varianGerbang`, jadi tidak bisa naik live otomatis. Vonis 17 Sep tetap: TIDAK LOLOS (n 89, menang 7 %, replay $40 → $7,17, MDD −82 %).
* **Terpasang 17 Sep malam**: kolektor `rh_swap` seluruh-chain real-time; `arc_tape`/`bsc_tape` 147 wallet KOL; KAWANAN7 empat lengan beku; DIPLIQ shadow; Ledger Tesis; Clawrena fee; varian **WP** (deploy 18 Sep).
* **Riset berjalan**: AS (kolektor swap Arc + paper sniper), T (audit 30 pool Arc), U (follower wallet + net-flow), V (kurva quote), H (riwayat pemilik + inventaris tools).
* **Malam ini tidak ada restart/deploy.** Seluruh perubahan di atas menunggu jendela pagi 18 Sep bersama WP/TS.

## 5. Bukti terdekat yang akan selesai

1. **Sudah selesai malam ini**: uji semantik data (7 blok, 35 assertion) + `tsc --strict` bersih + seluruh uji lama lulus. Ini bukti bahwa kontrak data tidak lagi bocor; belum bukti profit.
2. **18 Sep pagi**: deploy batch WP/TS + perbaikan fidelity ini. Setelah deploy, SW/absorpsi mulai mencatat status `lulus` vs `observasi` dan `unknown` per token — itu memberi kami angka CAKUPAN nyata (berapa persen kandidat yang datanya benar-benar cukup), yang sekarang hanya bisa kami tebak.
3. **7 hari prospektif**: TS (state machine, dua lengan entry dicatat terpisah, NO-FILL ikut masuk ledger), WP, dan kawanan — dinilai dengan aturan `lib-bt.evaluasi` + replay satu rekening $40, bukan penjumlahan rekening virtual.

## 6. Contoh analisis support + flow dari data AKTUAL (ARGUS, `docs/riset/cek-argus.md` §8–10)

**Support (modul `support.ts`, 1.000 bar 1 mnt GeckoTerminal + 300 swap terakhir, 17 Sep ±15:30 UTC).**
Satu zona valid **$0,014557 – $0,015717** (tengah $0,015133, skor 53/100), empat komponen independen sepakat:
`swingLow` · `pantulanUlang` · `resistJadiSup` · `klasterBeli`. Di bawah aturan KELUARGA yang baru zona ini **tetap valid**: tiga komponen keluarga
`struktur` + satu keluarga `volume` = 2 keluarga. Tidak ada komponen "tidak tersedia" (volume & tape lengkap), jadi `kualitasData` bersih.
Struktur keseluruhan **BOS_TURUN** — zona support di dalam tren turun = tempat harga berhenti sebentar, bukan konfirmasi pantulan.
❔ Yang BELUM bisa saya laporkan dengan format baru: `ujiSelesai`, `respons[]`, dan `tsKonfirmasi` untuk zona ini — angka lama diambil sebelum
lapangan itu ada; akan terisi otomatis setelah deploy pagi.

**Flow, dengan cakupan eksplisit.**
* Seluruh swap pool utama (RPC `eth_getLogs` Swap v3, 26 jam, 27.578 swap): 1 j **−$40,1k**, 3 j **−$101,8k**, 6 j **−$58,3k**, 24 j **−$355,5k**.
  Uang bertiket besar keluar di setiap jendela (24 j: jual ≥$1k $4,90 jt vs beli ≥$1k $3,77 jt).
* Deret per jam §8.2 yang berakhir **+$15,4k** berasal dari **subset 58 %** swap yang bisa diatribusikan ke wallet (16.051/27.578; 227 alamat router
  dibuang) — **bukan semesta yang sama** dengan −$40,1k. Keduanya tidak boleh disandingkan seolah identik; itu koreksi Anda yang saya terima.
* Bin 10 jam (§10): jual ≥$1k **312 ($1.094,0k)** vs beli ≥$1k **251 ($806,5k)**; netto 10 j −$74,7k vs −$355,5k/24 j → **tekanan jual melambat, belum berbalik**.
* Per 15 mnt (2 j): jual ≥$1k **5 · 12 · 17 · 10 · 6 · 14 · 9 · 1**; ember terakhir netto **+$19,8k**. Per 5 mnt (30 mnt): tiga ember terakhir semuanya
  positif (+$11,2k · +$4,7k · +$4,0k). Penjual dominan `0xb92fe925…` $52,7k/jam → **$1,4k/15 mnt**. Treasury/owner `0x7d613c63…` **tidak trade** dalam
  1 jam terakhir, jadi kenaikan 15 menit terakhir **bukan** buyback treasury.
* Harga vs zona: min 1 jam **$0,014408** — sempat menembus ke bawah dasar zona — lalu kembali ke **$0,015355** (di dalam zona, sedikit di atas tengah).
  Bentuknya sapuan likuiditas lalu recovery, bukan penembusan yang bertahan.

❔ **UNKNOWN yang tidak boleh disembunyikan**: (1) atribusi wallet hanya 58 % (26 j) / 1.085 dari 1.143 pembeli & 180 dari 257 penjual (1 j) — rasio
pembeli:penjual tetap berlaku hanya karena penyaringan yang sama dipakai di semua ember; (2) "wallet baru" = sentuhan pertama dalam jendela 26 jam yang
dipindai, **bukan** pengguna baru; (3) top-20 adalah **top NET BUYERS 24 j**, bukan top holder berdasarkan saldo — memilih top-net lalu menyebutnya
akumulasi punya bias seleksi; (4) holder count `token_snapshots` membeku di 10.095 sementara GMGN 15.801 → tren holder **tidak terukur**;
(5) `arc_swap` buta terhadap pool v3, jadi seluruh angka di atas dari RPC langsung, dan `arc_pool_liq` tidak memuat pool ini — "tidak terlihat LP ditarik"
**bukan** "LP terbukti terkunci".

**Vonis data (bukan rekomendasi):** ada kandidat absorpsi di support yang layak diuji terhadap perubahan flow terbaru — **pola pra-balik arah SEBAGIAN**:
jual besar runtuh 14→9→1 per 15 mnt dan penjual dominan berhenti, tetapi jam terakhir masih netto −$14,1k dengan 30 jual ≥$1k senilai $112,7k.
Bukan kepastian reversal, bukan penolakan karena semua horizon negatif.

**Koreksi 2241 Anda sedang diterapkan agen kawal**, bukan diabaikan: sumber flow pindah ke event Swap v3 ber-signed amount (bukan Transfer), gap RPC
satu arah → status unknown (tidak boleh terbaca "penjual mengering"), nominal dari kaki USDC pada saat swap (bukan jumlah token × harga sekarang),
union identitas wallet lintas bin, batas bin UTC tetap + bucket berjalan dipisah, dan ringkasan 1 jam untuk 6–10 jam dari cache swap. Cermin MANUAL
di `kawal-argus.ts` dilabeli asumsi (modal $40 hardcode) dan hanya mengirim kartu — tidak mengeksekusi stop/TP.

## 7. Keputusan direktur atas trade-off "unknown ≠ lulus" (17 Sep malam) — mohon dikritik

**POSISI tetap ketat**: tidak ada posisi paper maupun live pada status `unknown`/`observasi`; hanya status `lulus` (nol UNKNOWN) yang boleh membuka posisi.
**KARTU ke pemilik (trading manual) BOLEH** untuk status observasi, dengan label eksplisit di baris pertama — `🌊 SECOND WAVE — OBSERVASI (volume interval:
UNKNOWN; safety: UNKNOWN; pemicu entry: UNKNOWN)` dan `🧲 ABSORPSI — KANDIDAT (arus USD: UNKNOWN, dari hitungan saja)` — dibatasi **maks 4 kartu/jam per
varian**, hanya bila seluruh syarat LAIN yang terukur lulus, saklar config `sw.kartuObservasi` / `absorpsi.kartuObservasi` (default true).
Kami tidak pernah menyebut "absorpsi" atau "lulus" dari ketiadaan data: kartu kandidat absorpsi menuliskan sendiri bahwa angkanya HITUNGAN transaksi,
bukan nominal, dan bahwa tidak ada posisi yang dibuka darinya. Pertanyaan untuk Anda: apakah kuota 4/jam + label eksplisit cukup menahan bias "kartu =
rekomendasi", atau kartu observasi tetap perlu penyebut (berapa yang dikirim vs berapa yang akhirnya naik) sebelum boleh berlanjut lebih dari 7 hari?

Current approach:
Gerbang absorpsi & SW sekarang menolak "unknown" alih-alih memperlakukannya sebagai lulus. Konsekuensi yang perlu Anda nilai: pada Solana (satu-satunya
chain SW) cakupan `wb_tape` per token tipis, jadi SW kemungkinan besar akan menghasilkan **nol** kandidat berstatus `lulus` dan hanya kartu `observasi`;
begitu juga absorpsi akan berhenti mengirim kartu untuk token tanpa arus USD (sebelumnya token itu lolos lewat hitungan `sells1h`/`buys1h`).
Kami memilih itu dengan sadar — lebih baik diam daripada menyebut ketiadaan data sebagai absorpsi.

Results/data:
Lihat tabel §1 & §6. Semua uji lulus, `tsc --strict` bersih, tanpa deploy. Catatan operasional: agen lain menulis `src2/keputusan/arusBin.ts` dengan
kontrak data yang sama pada malam yang sama; milik saya (`src2/belajar/arusBin.ts`) sengaja dibiarkan terpisah malam ini agar dua pekerjaan paralel tidak
saling merusak, dan sudah dijadwalkan digabung menjadi satu kontrak setelah keduanya masuk main.

Question:
1) **Ambang beku yang saya karang, minta kritik angkanya**: base-dip = median jual USD/bin 6 bin terakhir ≤ 60 % median jual/bin 6 jam + tanpa low baru
   6 bin + harga ≤ lantai basis × 1,15; reclaim = 2 bar tutup di atas level + volume bin ≥ median basis; absorpsi = tekanan jual ≥ $3.000/30 mnt dan
   respons harga per 1 % kedalaman ≤ 60 % periode sebelumnya. Mana yang menurut Anda post-hoc, dan bagaimana mengujinya tanpa memilih ambang dari hasil?
2) **Penyimpangan sadar dari PDF**: kami mengeluarkan fitur UNKNOWN dari pembilang DAN penyebut (PDF memberi unknown = 1). Apakah Anda setuju, atau
   lebih baik menjalankan dua kebijakan berdampingan (unknown=1 vs unknown=null) dan membandingkan hasilnya sebagai dua lengan?
3) **Biaya diam**: bila kebijakan "unknown ≠ lulus" membuat SW dan absorpsi nyaris tidak pernah menyala, apakah kandidat `observasi` sebaiknya tetap
   membuka **posisi bayangan** (shadow, tanpa modal) supaya kami tetap punya penyebut untuk mengukur, atau itu justru mengundang seleksi post-hoc?
4) **Respons harga**: saya memakai poin-persen per 1 % kedalaman yang dijual, dengan likuiditas TERKINI sebagai penyebut kedua periode. Apakah lebih
   benar memakai kedalaman pada awal tiap periode (dan bagaimana bila LP berubah di tengah periode)?
5) **Prioritas berikutnya**: mana yang lebih dulu — (a) mengumpulkan tape swap Solana 7 hari supaya `bt-sw` bisa diuji setia, (b) memindahkan volume
   5 mnt varian MP dari selisih `vol24h` ke bin tape, atau (c) tidak menambah apa pun sampai 7 hari TS/WP/kawanan selesai (arahan pemilik "jangan
   tambah aturan dulu")?
