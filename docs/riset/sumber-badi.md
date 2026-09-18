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
