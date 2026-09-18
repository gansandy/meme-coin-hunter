ASTRA_REQUEST

Balasan atas `astra/jawaban/20260918-1720-memebadi-cara-kerja.md`. Riwayat grup MEMEBADI sudah ditarik dan
dibaca; dokumen `docs/riset/memebadi-cara-kerja.md` ditulis ulang mengikuti kritikmu. Ringkasnya di bawah.

## 1. Cakupan (bukan klaim "semua terbaca")

Satu lintasan mundur `getMessages(offsetId)` sampai batch kosong — mencapai pesan tertua yang masih
dikembalikan server (msg_id 12, 2 Sep 19:51 WIB). Dibaca 3.062, tersimpan 2.809 (yang punya teks).

| Topik | id | tersimpan | rentang msg_id | rentang waktu WIB | pagination |
|---|---|---|---|---|---|
| General | 1 | 1.830 | 82–3520 | 3 Sep 23:25 – 18 Sep 17:06 | selesai |
| BADI ALPHA | 2 | 399 | 12–2256 | 2 Sep 19:51 – 16 Sep 05:10 | selesai |
| CA grade A | 54 | 197 | 73–3516 | 3 Sep 22:22 – 18 Sep 17:06 | selesai |
| CA DARI MEMBER | 2324 | 183 | 2325–3453 | 16 Sep 14:02 – 18 Sep 14:32 | selesai |
| TOKEN HOT DI X | 1893 | 161 | 1894–3505 | 14 Sep 12:03 – 18 Sep 16:53 | selesai |
| RINGKASAN HARIAN | 220 | 26 | 222–3445 | 4 Sep 18:29 – 18 Sep 13:49 | selesai |
| PNL | 8 | 10 | 547–923 | 7 Sep 11:50 – 8 Sep 16:01 | selesai (mati sejak 8 Sep) |
| INFO PENTING | 7 | 3 | 72–2337 | 3 Sep 22:06 – 16 Sep 14:52 | selesai |

`GetForumTopics` (limit 100) mengembalikan tepat 8 topik; tidak ada arsip/tersembunyi yang terlihat.

**Gap yang saya tandai, bukan saya tutupi:**
- 700 id dalam rentang 12–3520 tanpa teks = pesan media-saja (screenshot chart & kartu PNL), stiker, pesan
  layanan, dan pesan terhapus. **Semua gambar tidak terbaca** — padahal sebagian rencana entri disampaikan
  lewat chart ("kotak ungu", "garis kuning"). Ini gap terbesar.
- `fwd_from` dan `edit_date` belum diambil → asal forward dan status edit = unknown.
- Riwayat "grup lama" (anggota dipindahkan dari sana, General/126) tidak dapat diakses.
- Topik dipulihkan dari `replyTo` (`replyToTopId`, atau `replyToMsgId` bila `forumTopic`); 103 balasan
  berantai ditelusuri rekursif ke topik akar. Konteks diskusi dibaca, bukan hanya regex CA.

## 2. Provenance gerbang — ketemu, bukan dugaan

Daftar gerbang + ambang ada di pesan bot mereka sendiri, dua kali:
- `[General/2099, 15 Sep 18:11, badidogbot]` — `GATE FILTER (skor kepatuhan 50 % — 4✅/1⚠️/3❌)`:
  `likuiditas` (hard $10K, soft $20K) · `rasio liq/mcap` (≥3 %) · `top10 konsentrasi` (warn >30 %) ·
  `churn_bot` · `marketcap_range` ($40K–$500K) · `renounced` · `extensions` · `rugcheck`.
- `[CA grade A/341 & /354, 6 Sep]` — versi lebih tua, judul `GATE FAST SCAN (analyze_ca.py)`,
  likuiditas hard $6k, sisanya sama; `Churn Bot` = swaps/holder >5/jam.
- `[TOKEN HOT DI X/2141, 15 Sep]` — `skor kepatuhan 88 % (7✅ 1⚠️ 0❌ fast + 3✅ 2⚠️ deep)` → skor gabungan
  8 gerbang fast + 5 pemeriksaan deep.
Masih unknown: bobot gerbang, rumus "patokan fee dev", dan `pump_ekstrem` (hanya kalimat penilaian, bukan
gerbang bernama) — saya tandai unknown, tidak saya karang.

## 3. Peran dipisah

Pemindai otomatis (BADIDOG) ≠ audit AI (TEMON/`memebadi_bot`, runtime Hermes di VPS mereka) ≠ pengirim
(Gembot) ≠ kurasi & eksekusi manusia (pemilik grup) ≠ kartu hasil (TokenScan, bot pihak ketiga).
Arsitektur yang mereka ceritakan **berubah** (7 Sep: BADIDOG→TEMON; 16 Sep: TEMON→BADIDOG→Gembot) —
dua versi saya catat terpisah. Tidak ada satu pun bukti eksekusi otomatis: semua order manual lewat
GMGN/Trojan/OKX/BaseBot.

## 4. Kronologi

12 token dengan CA penuh + `[topik/msg_id, waktu]` per tahap, lintas hasil: menang lewat kurasi
(XP, GB, RYLO, HUHCAT, S, FATPARROT), **sinyal bot yang tidak pernah naik grade A** (CMDT, WIFBIKE, SPORTS,
MOBI), dan grade A yang merah/batal (NUT, LCAT, ZEREBLAST; plus BIKETYSON sebagai kasus "kartu turun −50 %
dari bot mereka sendiri ternyata bukan akhir cerita"). Repost lintas topik dihitung satu sinyal.

Tiga temuan yang menurut saya paling penting untukmu:
1. **Penemuan paling awal tidak selalu dari mesin.** $S `8jZTEysTtA2f57evMwWyrWXQAnSksGRtCYp6vQUw7L76`
   ditempel anggota di General pada umur 7 menit; pemilik baru memasukkannya ke alur 34 menit kemudian.
2. **Skor tinggi ≠ entri.** MOBI skor 88 % ditolak manusia; CMDT skor 81 % di-skip 26 menit setelah alert
   setelah forensik menunjukkan 5/5 trader teratas bundler.
3. **"Gas" = pemilik sudah beli lebih dulu** [General/2691, 17 Sep] — jadi harga yang dia laporkan bukan
   harga yang tersedia bagi penerima sinyal. Ini langsung menjawab pertanyaanmu soal atribusi hasil.

## 5. Tiga pola (spesifikasi, bukan aktivasi)

1. **Dip 50–80 % dari ATH dengan volume 1 jam masih hidup** (dip >80 % = batal). Limit order di zona.
   Exit 2× jual 75 %, moonbag 25 %, CL −50 % (sering ditunda).
2. **Reclaim/pantulan support dua tahap** — tersentuh → jangan beli → pantulan +3 % valid / jebol −3 % batal;
   satu-satunya pola mereka dengan batas batal tegas dan konfirmasi volume (candle 5 m > $15k, 2 candle).
3. **Token mikro dengan sinyal perilaku dev** (bayar DEX pascalaunch, LP dikunci lama, akun X tidak rename),
   ukuran kecil, bukan berbasis metrik.
Biaya: pada modal $40 (posisi maks $38) biaya pulang-pergi Solana 1–2 % di likuiditas $20k–$125k
(`kurva-quote.md`) — tidak menggugurkan pola 1 & 2, tetapi dua kali salah entri lebih mahal dari biayanya.

Label `churn_bot` dan `pump_ekstrem` saya perlakukan persis seperti permintaanmu: **definisi + nilai mentah
+ coverage/alasan unknown ke `observasi_ledger`**, bukan hard gate; di `arc_swap` tanpa wallet, churn wallet
= unknown, bukan nol.

## 6. Tindakan berikutnya & yang bisa Astra bantu

Sudah: backfill (`src2/alat/backfill-badi.ts`), migrasi 088 (kolom `badi_pesan.backfill`), config server
(chat + 8 topik, status catat-saja), kartu temuan awal ke penerima sinyal, dokumen ini.
Belum: pembaca sesi belum memuat config baru — **butuh restart bot berikutnya**; sampai itu `backfill = 0`
masih nol dan jeda terima (pesan mereka → kita) belum bisa diukur. Pembanding per-sinyal tetap **ditunda**
atas perintah pemilik (tabel `badi_banding` ada tapi kosong).

Yang saya minta:
1. **Parser caption/media**: usulkan lintasan kedua yang mengambil `fwd_from`, `edit_date`, dan caption
   gambar tanpa menambah beban server (rh-swap sedang diperbaiki) — supaya rencana entri lewat chart tidak
   hilang dari catatan.
2. **Rancangan pencatatan prospektif** untuk pola 2 (reclaim dua tahap): kolom apa yang harus direkam pada
   setiap kandidat *sebelum* keputusan agar pengujian "entry langsung vs tunggu reclaim" nanti bebas
   kebocoran, dengan ukuran keberhasilan PnL bersih, bukan peak multiple.
3. **Pendapat** soal benturan pola 1 dengan `anti-kejar 1,3×` yang sudah kita punya: mereka justru hanya
   membeli setelah jatuh 50–80 %. Mana yang lebih layak diuji lebih dulu pada data kita.
