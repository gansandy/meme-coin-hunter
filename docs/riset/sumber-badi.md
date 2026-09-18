# Sumber BADI (grup Telegram MEMEBADI) — pengukuran, bukan kepercayaan

Tanggal: **18 Sep 2026**. Status sumber: **`catat-saja`** (config `badi.status`).
Permintaan pemilik: *"kita bisa pelajari ini."*

Grup **MEMEBADI** (96 anggota) berisi bot sinyal buatan orang lain — `TokenScan` (admin) dan `BADIDOG`;
pemilik grup `Badidoyo`/`mrbadidoyo`. Topik yang terlihat: **CA grade A**, **CA DARI MEMBER**,
**TOKEN HOT DI X** (X-SHILL RADAR), **RINGKASAN HARIAN**, **INFO PENTING**, **BADI ALPHA**, **PNL**, **General**.

---

## 0. Hasil hari ini dalam satu paragraf

**n = 0.** Belum ada satu pun pesan yang bisa dibaca, karena **akun Telegram yang dipakai bot bukan anggota
grup MEMEBADI**. Daftar dialog akun itu dibaca hanya-baca lewat sesi yang sudah ada (30 dialog, arsip 0) dan
tidak ada judul yang memuat "MEMEBADI" — pemilik rupanya anggota grup itu dari akun/perangkat lain. Aturan
keras tugas ini melarang kami bergabung sendiri, jadi seluruh mesin pengukuran dibangun dan diuji lebih dulu,
**ambangnya dibekukan selagi n = 0** (BD-1, lihat §5), dan sumber ini menunggu satu tindakan pemilik (§6).

Angka satu-satunya yang kami punya dari mereka adalah kartu pamer **`$XP 28.8x · Called at $61.75K · 1d 10h 8m`**.
Kartu semacam itu **tidak dihitung sebagai rekam jejak** di sini (§2) — kartu pamer adalah sampel yang dipilih
sesudah hasilnya diketahui, dan satu-satunya cara ia menjadi informasi adalah dengan mengetahui **berapa call
lain pada periode yang sama yang tidak dipamerkan**. Itulah yang diukur tabel di §3.

---

## 1. Apa yang sudah dibangun (dan apa yang sengaja belum)

| Bagian | Berkas | Keterangan |
|---|---|---|
| Parser 5 bentuk pesan | `src2/belajar/sumberBadi.ts` | klaim-hasil, sinyal/alert, X-SHILL RADAR, ringkasan harian, CA dari member |
| Tabel | `src2/db/migrations/086_badi.sql` | `badi_pesan` (semua pesan) + `badi_call` (per pesan × CA) |
| Jalur baca | `src2/telegram/sesiPengguna.ts` | hanya lewat sesi pemilik yang SUDAH ada; grup masuk `telegram.chatCatatSaja` |
| Pengukuran | `ukurCallBadi` / `ukurSemuaBadi` | memakai `hitungHasilCall` yang sudah ada (+ `puncak6j` baru) |
| Kelayakan eksekusi | `kelayakanEksekusiBadi` | `dagang/biaya.ts`, ukuran $8–$38 (`docs/riset/kurva-quote.md`) |
| Rapor | `src2/alat/rapor-sumber-badi.ts` | denominator penuh + baseline alert KOL kita sendiri |
| Uji sintetis | `src2/alat/uji-sumber-badi.ts` | 48 pemeriksaan, semua lulus |
| Pra-registrasi ambang | `src2/keputusan/aturanVersi.ts` → **BD-1** | `rancangan: true`, `aktif: false` |

**Sengaja belum ada:** tidak ada kartu ke penerima sinyal, tidak ada varian paper, tidak ada job penjadwal,
tidak ada CA mereka yang masuk antrean call smart money. Pesan mereka hanya menjadi baris tabel.

---

## 2. Aturan kejujuran yang dipasang di kode, bukan di niat

1. **Klaim ≠ sinyal.** Kartu `28.8x · Called at …` disimpan dengan `dari_klaim = 1` dan **tidak pernah** ikut
   statistik rekam jejak. Waktu call-nya direkonstruksi (`pada_pesan − durasi klaim`) hanya agar bisa dicek
   ulang terhadap data harga kita.
2. **Denominator penuh.** Setiap pesan yang menunjuk satu token menjadi satu baris `badi_call`, termasuk yang
   gagal total. Tidak ada penyaringan "yang menarik saja".
3. **`null`, bukan `0`.** Call yang tokennya tidak ada di data kita, atau yang jendelanya belum lewat,
   tercatat `NULL` — tidak pernah dibulatkan menjadi "tidak naik" atau "tidak rug".
4. **Rug hanya bila terbukti.** `rug = 1` hanya bila drawdown 7 hari ≤ −90 %; "belum −90 % tapi 7 hari belum
   lewat" tetap `NULL`.
5. **Hit di layar ≠ hit di dompet.** Tiap call ikut menyimpan jeda `pesan → kita menerima` dan kelayakan
   biaya pulang-pergi untuk $8–$38. Sumber yang hit-nya bagus tapi jedanya menit-menitan atau poolnya terlalu
   tipis **bukan** sumber yang bisa kita pakai.
6. **Baseline.** Hit ≥2× mereka selalu dibandingkan dengan populasi alert KOL kita sendiri pada jendela waktu
   yang sama — bukan dengan nol.

---

## 3. Angka (akan terisi sendiri oleh `rapor-sumber-badi.ts`)

Perintah: `npx tsx src2/alat/rapor-sumber-badi.ts --hari=30`

| kanal | n call | terukur | ≥2× (72 j) | ≥5× | rug/−90 % 7 h | DD median % | jeda median dtk | layak/tidak/? |
|---|---|---|---|---|---|---|---|---|
| (belum ada data — akun bot belum anggota grup) | 0 | 0 | — | — | — | — | — | — |

**Pesan per jenis:** 0 (semua jenis).
**Call terukur yang kita lihat langsung:** 0 dari ambang 20.
**Apakah kartu 28,8× representatif?** Belum bisa dijawab. Jawabannya baru sah bila pada jendela yang sama kita
memegang seluruh call mereka; rasio yang dilaporkan rapor adalah `kartu pamer ÷ seluruh call langsung`.
Selama rasio itu belum ada, kartu `$XP 28.8x` **tidak boleh dibaca sebagai apa pun** selain iklan.

---

## 4. Kelayakan eksekusi kita ($8–$38)

Dari `docs/riset/kurva-quote.md`: pada modal $40 (maks posisi $38), biaya pulang-pergi Solana **tidak pernah
di bawah 1 %**, dan hanya satu token dari delapan yang di bawah 2 %. Artinya sumber luar baru berguna bila
hit-nya cukup besar untuk menutup ≥ 2–4 % biaya **dan** jedanya cukup kecil. Karena itu ambang BD-1 memuat
syarat eksekusi, bukan hanya syarat hit.

---

## 5. Ambang & kondisi stop — dibekukan SEBELUM ada data (BD-1)

Terdaftar di `src2/keputusan/aturanVersi.ts` sebagai **rancangan** (`aktif: false`, tidak dipakai keputusan
mana pun). Dibekukan 18 Sep 2026 22:00 WIB, saat n masih 0 — jadi tidak mungkin disetel setelah melihat hasil.

**Naik dari `catat-saja` ke kartu-sinyal** hanya bila SEMUA terpenuhi pada ≥ **20** call terukur (`dari_klaim = 0`):

* hit ≥2× dalam 72 j **≥ 35 %**;
* rug / −90 % dalam 7 hari **≤ 25 %**;
* **≥ 60 %** call layak dieksekusi $8–$38 (biaya pulang-pergi ≤ 8 %);
* hit ≥2× mereka **≥ 1,20×** baseline alert KOL kita pada jendela yang sama.

**Varian paper `BD`** baru diusulkan setelah kartu berjalan ≥ 7 hari.

**Kondisi STOP** (kembali ke `catat-saja`, tidak dicoba lagi tanpa data baru):

* hit ≥2× < 25 % pada n ≥ 40; atau
* rug > 40 %; atau
* jeda median pesan → terima > 120 dtk; atau
* ≥ 3 CA yang tidak pernah bisa dipetakan ke token nyata.

---

## 6. Yang butuh tindakan pemilik

1. **Akun bot belum anggota MEMEBADI.** Sesi yang ada (30 dialog) tidak memuat grup itu. Pemilik perlu
   membuka grup MEMEBADI **dari akun yang sama dengan sesi bot** (atau mengundang akun itu ke grup). Kami
   tidak boleh bergabung sendiri — bergabung adalah tindakan pemilik.
2. **Setelah bergabung**, jalankan di server (tanpa restart bot):
   `node scripts/pasang-sumber-badi.cjs --id=<chat id> --topik="<topId>:CA grade A,<topId>:BADI ALPHA,…"`
   Skrip mem-backup config, menambah alias `memebadi`, memasukkannya ke `telegram.chatCatatSaja`, dan menulis
   blok `badi` berstatus `catat-saja`. Chat id & id topik bisa dibaca hanya-baca dari daftar dialog sesi.
3. **Riwayat lama tidak ditarik.** Pengukuran hanya memakai pesan yang datang **setelah** sumber dipasang —
   menarik riwayat berarti mengukur token yang hasilnya sudah kita ketahui (look-ahead), persis kesalahan
   yang membuat kartu pamer mereka tidak berarti.

---

## 7. Peta gerbang MEREKA → gerbang KITA (dari layar "ALPHA / SCREENING LOG", 18 Sep 2026)

Halaman yang ditunjukkan pemilik berbentuk tabel `WAKTU WIB | TOKEN | VERDICT | SKOR % | GERBANG`, tiap baris
"8–9 gerbang tercatat", dengan catatan kaki **"Skor tinggi tidak membatalkan hard FAIL"** dan **"Log ini tidak
mencakup semua token di sumber narasi"**. Enam nama gerbang terlihat: `rugcheck`, `likuiditas`,
`rasio_liq_mcap`, `top10_konsentrasi`, `pump_ekstrem`, `churn_bot`.

**Kesamaan desain yang perlu dicatat.** Dua hal di layar mereka sudah persis aturan kita:

1. *Hard FAIL mengalahkan skor* — `keputusan/pipa.ts` `tentukanHasil()`: satu gerbang TOLAK membuat hasil TOLAK
   berapa pun skornya. Retro produksi kita memuat baris skor 91 yang tetap TOLAK di `distribusi`.
2. *8–9 gerbang tercatat per baris* — kita mencatat **9** (`URUTAN_GERBANG`: syaratPasar, eksekusi, keamanan,
   distribusi, aliran, struktur, perhatian, persona, risikoImbalan) di `keputusan.jejak_json`, satu objek per
   gerbang lengkap dengan alasan dan bukti.

Perbedaannya: log mereka **terlihat oleh anggota grup**, log kita hanya ada di DB. Itu yang diperbaiki `/log`
(§8). Catatan kaki "tidak mencakup semua token" adalah pengakuan denominator parsial yang sama dengan
peringatan kita sendiri di §2 butir 2 — jadi hit rate yang dihitung dari layar mereka tetap tidak sah.

| Gerbang mereka | Padanan kita | Ambang kita hari ini | Status |
|---|---|---|---|
| `rugcheck` | `gerbang/keamanan.ts` + `keputusan/skorRug.ts` + `keputusan/scamTransferIn.ts` | honeypot → TOLAK; pajak beli/jual > 10 % → TOLAK; mint authority aktif → TOLAK; LP wajib terkunci/burn; skor rug 0–100 dari kalibrasi 9.856 token (top-10 ≥ 50 % → rug 83 %, bundler ≥ 60 % → 78 %, likuiditas < 5 % mcap → 64 %) | **ADA**, lebih dalam (skor terkalibrasi, bukan lulus/gagal) |
| `likuiditas` | `gerbang/syaratPasar.ts` | likuiditas ≥ $20.000 (Robinhood ≥ $5.000 + vol24j ≥ $25.000 + fee pool ≥ $250), vol 1 jam ≥ $5.000, umur ≥ 30 mnt, mcap ≤ $2 jt; lajur EARLY / jalur C memakai lantai lebih rendah | **ADA** — gerbang penahan terbanyak kita (139.458 dari 194.838 keputusan) |
| `rasio_liq_mcap` | `screener.rasioLikuiditasMcapIdealMin/Max` (skor) + `skorRug` (pita rug) + `gerbang/eksekusi.ts` | pita ideal 0,12–0,20 dipakai sebagai **SKOR**, bukan gerbang; likuiditas < 5 % mcap memberi poin rug besar; `eksekusi` menolak bila biaya pulang-pergi > 10 % posisi | **SEBAGIAN** — kita tidak punya lantai rasio yang MENOLAK; yang menolak adalah biaya eksekusi turunannya |
| `top10_konsentrasi` | `gerbang/distribusi.ts` | top-10 > 40 % → TOLAK; ≥ 95 % → TOLAK ("belum graduasi"); rat wallet > 25 % → TOLAK; sniper > 35 % → bendera; holder < 40 atau median nominal top holder < $150 → TOLAK | **ADA**, ambang lebih ketat daripada yang terbaca di layar mereka |
| `pump_ekstrem` | anti-kejar `dagang/eksekutorLive.ts` (`antiKejarPct`, `antiKejarTraderKali` 1,3×), `gerbang/struktur.ts`, `screener.mcapMaksUsd`, `risiko.deteksiFakePump` | anti-kejar hanya berlaku **di jalur eksekusi live, relatif harga sinyal / harga beli trader** — bukan sifat token; tidak ada aturan "naik x % dalam y menit → tolak" | **SEBAGIAN — perlu definisi** (§7.1) |
| `churn_bot` | tidak ada padanan langsung. Terdekat: `keputusan/kualitasVolume.ts` (kelas WASH / BOT PUMP), `gerbang/aliran.ts` (volume mesin, holder baru vs volume, turnover), `skorRug` (`isWashTrading`, turnover ≥ 40× likuiditas) | — | **TIDAK ADA** (§7.2) |

### 7.1 `pump_ekstrem` — usulan definisi

*Definisi yang bisa diamati:* `pumpEkstrem = (mcap_t ÷ mcap_{t−y}) ≥ x`, dengan **y = 15 menit** dan **x = 3×**,
dihitung dari `token_snapshots` yang sudah ada **pada saat keputusan** (as-of, aturan `dayPhase.saringAsOf`),
dan `null` bila cakupan snapshot dalam jendela < 2 bacaan — bukan "tidak pump".

*Layak diuji?* **Ya, sebagai LABEL dulu, bukan gerbang.** Alasannya bukan selera: kita sudah punya bukti bahwa
saringan higiene yang dipasang sebagai gerbang merusak hasil (riset J: bundler −2,11 pp, wash −0,65 pp), dan
dua aturan terbaru — VOLUME-1 dan BUNDLE-SKOR-1 — justru *menurunkan* ciri dari gerbang menjadi label/skor
karena retro tidak memisahkan apa pun. Datanya sudah kita pegang (`kol_alert.kelipatan`, snapshot per menit
token ber-alert). Urutan yang benar: catat label di `observasi_ledger` → ukur hit ≥2× dan rug per pita
kelipatan → baru bicara gerbang. Satu hal lagi yang menahan: memori proyek mencatat VLAD membeli pucuk token
5 menit yang sudah 8× dan rugi — itu kasus desain yang **sudah** dilihat, jadi ambang 3× di atas tidak boleh
diklaim out-of-sample.

### 7.2 `churn_bot` — usulan definisi (gerbang yang benar-benar tidak kita punya)

*Tebakan arti:* wallet yang masuk lalu keluar dalam hitungan menit, berulang, sehingga holder dan volume
terlihat ramai padahal tidak ada yang benar-benar memegang.

*Definisi yang bisa diamati:* dalam jendela 30 menit, `churn = (jumlah wallet yang BELI lalu menjual ≥ 80 %
posisinya dalam ≤ 10 menit) ÷ (jumlah wallet pembeli unik)`. Sumbernya sudah ada per chain: `rh_swap`,
`arc_swap`, `bsc_tape`, `wb_tape`. UNKNOWN bila pengirim swap hanyalah ROUTER (batas yang sudah
didokumentasikan di `kualitasVolume.ts`) — jangan ditebak.

*Layak diuji?* **Ya, dan ini yang paling menarik dari enam nama itu**, karena ia mengukur *hold time* — dimensi
yang tidak satu pun gerbang kita sentuh; `kualitasVolume` mengukur fee, wallet unik dan sirkularitas, bukan
lama pegang. Syarat yang sama tetap berlaku: masuk sebagai **kolom di `observasi_ledger`**, diukur
berdampingan, dan tidak boleh menjadi gerbang sebelum retro memisahkan hasil. Ambangnya juga harus dibekukan
di `aturanVersi.ts` sebelum data pertama dilihat, bukan sesudah.

**Sikap keseluruhan:** dari enam gerbang mereka, empat sudah kita punya (dua di antaranya lebih ketat), satu
(`rasio_liq_mcap`) kita punya sebagai skor dan sebagai biaya eksekusi, satu (`churn_bot`) benar-benar tidak
ada. Tidak ada satu pun yang dipasang hari ini — memori proyek *"jangan tambah aturan dulu"* masih berlaku
sampai hasil uji beberapa hari terlihat.

---

## 8. Screening log KITA (`/log [n]`) — membuka penyebut

Dipasang 18 Sep 2026: `src2/belajar/screeningLog.ts`, perintah `/log [n]` (n 1–50, baku 20), uji sintetis
`src2/alat/uji-screening-log.ts` (32 pemeriksaan, semua lulus).

Isi tiap baris: **waktu WIB**, symbol, chain, sumber/varian, **CA penuh di `<code>`**, verdict
(**LULUS / OBSERVASI / TOLAK / TIDAK_TAHU**), skor, nama gerbang yang menahan, **berapa gerbang tercatat**, dan
label alasan. Ditutup ringkasan penyebut 24 jam (berapa keputusan, pecahannya, gerbang penahan terbanyak).

Tiga jalur digabung menurut waktu, karena "keputusan" kita memang terjadi di tiga tempat berbeda:

| jalur | tabel | arti "TOLAK" di sana |
|---|---|---|
| `pipa` | `keputusan` (+ `jejak_json`) | kualitas token — gerbang mana yang gagal |
| `shadow` | `observasi_ledger` | kandidat varian (SW/AB/MP/TS/BG) tidak memenuhi definisi beku |
| `rekening` | `peluang_percobaan` | modal habis / slot penuh / tanpa quote — **bukan** penilaian token |

Aturan isi yang dijaga oleh uji: **tanpa harga mentah** (tidak ada `$`, tidak ada mcap, tidak ada harga
desimal — alasan gerbang dipangkas menjadi label), **CA tidak pernah dipotong**, dan **tanpa penyaringan**:
baris diambil apa adanya menurut waktu, termasuk ribuan baris membosankan yang ditahan `syaratPasar`. Justru
baris membosankan itulah penyebutnya — dan itulah yang membedakan sebuah log dari kartu pamer.

Keadaan produksi saat dipasang (194.838 keputusan, dibaca hanya-baca): LOLOS 1.640 · TAHAN 126.842 ·
TIDAK_TAHU 20.401 · TOLAK 45.955. Gerbang penahan terbanyak: `syaratPasar` 139.458, `distribusi` 27.326,
`aliran` 12.046, `risikoImbalan` 6.650, `keamanan` 6.632, `struktur` 1.058, `eksekusi` 28.

---

## 9. Efek jam WIB — DESKRIPTIF, bukan aturan

Klaim pemilik grup: *"kalau siang begini nggak ada token bagus"*. Diperiksa terhadap data kita sendiri — bukan
diterima, bukan ditolak. Alat: `src2/alat/efek-jam.cjs` (hanya-baca; dijalankan di server 18 Sep 2026
08:42 UTC, jendela **15 hari**).

Metode: semesta = **alert KOL beli** (`kol_alert`, `arah = 'beli'`) yang tokennya benar-benar kita potret.
Dasar ukur = `mcap_usd` **yang tercatat di alert itu sendiri** (as-of, bukan harga hari ini). Hit = puncak mcap
24 jam ≥ 2× dasar; rug = mcap minimum 7 hari ≤ 10 % dasar. Jendela yang belum lewat dan token tanpa snapshot
**tidak masuk penyebut** (`null`, bukan `0`) — karena itu `n terukur` < `n`. Angka utama memakai **dedup
episode token** (`chain:ca:ember 6 jam`), supaya satu token yang di-spam puluhan alert tidak mewarnai satu pita
sendirian.

**Per episode token (angka utama):**

| pita WIB | n episode | n terukur 24 j | hit ≥2× | n terukur 7 h | rug ≤ −90 % | lift hit vs rata-rata |
|---|---|---|---|---|---|---|
| 00–06 | 1.045 | 854 | **38,1 %** | 539 | 9,3 % | 1,07 |
| 06–12 | 798 | 652 | **38,2 %** | 405 | 8,9 % | 1,07 |
| 12–18 | 533 | 402 | **32,8 %** | 287 | 9,4 % | 0,92 |
| 18–24 | 667 | 538 | **31,2 %** | 301 | 9,0 % | 0,87 |
| **semua** | 3.043 | 2.446 | 35,7 % | 1.532 | 9,1 % | — |

**Per alert (pembanding, tanpa dedup):** 00–06 31,3 % (n 2.300) · 06–12 32,6 % (n 2.024) · 12–18 **25,9 %**
(n 1.167) · 18–24 26,2 % (n 1.641); semua 29,6 % (n 7.132). Rug: 16,0 % / 14,2 % / 14,3 % / 13,0 %; semua
14,6 % (n 4.774).

**Apakah "siang tidak ada token bagus" terlihat?** **Arahnya ya, besarnya tidak.** Siang–sore WIB (12–18) memang
pita terlemah pada kedua level pengukuran — 32,8 % vs 38,2 % pagi per episode, 25,9 % vs 32,6 % per alert — dan
sekaligus pita **paling sepi** (533 episode, terendah dari empat). Jadi bagian kalimat itu yang paling terbukti
adalah "nggak ada": jumlah kandidatnya yang turun, bukan kualitasnya yang runtuh. Risiko rug praktis **rata** di
keempat pita (8,9–9,4 % per episode) — jam tidak mengubah kemungkinan rug sama sekali.

**Karena itu `JAM-1` TIDAK didaftarkan di `aturanVersi.ts`.** Syarat yang ditetapkan di muka adalah lift ≥ 1,3×
dengan n ≥ 100 per pita. n terpenuhi dengan longgar (402–854 terukur per pita), tetapi **lift tertinggi hanya
1,07 dan terendah 0,87** — tidak ada pita yang mendekati 1,3×. Mendaftarkan rancangan aturan atas selisih 5 pp
dari satu jendela 15 hari berarti mengarang aturan dari noise musiman, persis kesalahan yang membuat kami
menolak kartu `$XP 28.8x` di §2.

*Batas yang harus ikut dibaca:* (a) satu jendela 15 hari — ini juga mengukur "dua minggu itu", bukan hanya "jam
itu"; (b) `semesta30` belum bisa dipakai: baru 144 baris (± 1 hari) dan hanya 21 berlabel puncak 24 jam yang
seluruhnya kebetulan ≥2×, jadi angkanya bias seleksi dan sengaja tidak dilaporkan sebagai hasil; (c) hit di
layar ≠ hit di dompet — tabel ini tidak menghitung biaya maupun jeda, tidak seperti §4.
