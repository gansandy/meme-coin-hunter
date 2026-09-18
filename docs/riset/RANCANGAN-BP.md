# RANCANGAN BP ("Badi Plan") — pra-registrasi aturan beku

**Versi `BP-1`, dibekukan 18 September 2026 pukul 18:30 WIB** (`keputusan/aturanVersi.ts` → `BP_PLAN`).
Evaluasi hanya sah dari baris `badi_plan` yang dicatat **sesudah** waktu itu.

## Perintah pemilik (kutipan)

> "kamu bisa jalankan signal dari group meme badi live? ikuti saran dia gunakan saldo yang ada per posisi
> 20 dolar test. ikuti tp dan SL yang dikasi dan ambil di yang scenario B yang agak dalam" + "solana sudah kuisi saldo"

Koreksi lingkup malam harinya: **satuan sinyal BP adalah CALL PEMILIK GRUP di topik "CA grade A" beserta
kalimat instruksinya** — bukan kartu bot "TRADING PLAN", dan bukan alert BADI ALPHA (399 pesan; hanya
sebagian kecil naik ke grade A).

## Yang sengaja TIDAK ditambahkan

Tidak ada saringan strategi kita sendiri di jalur ini (skor rug, daftar hijau trader, umur token, anti-kejar
konfluensi). Kalau ditambahkan, sinyal mereka tidak akan pernah tereksekusi dan uji pemilik tidak menjawab
apa pun. Yang tetap berlaku hanya **pengaman bencana** di eksekutor live yang sudah ada: honeypot/pajak jual
segar, likuiditas pool ≥ $10k, price impact & rute swap, maks 2 posisi BP, 1 beli per token per hari, dan
rem rugi BP (−$20 total / −$20 harian → `badiPlan.live` dimatikan otomatis).

## Aturan yang dibekukan

| Bagian | Aturan | Sumber |
|---|---|---|
| Sinyal | CA yang ditempel pemilik grup di "CA grade A" (`/pnl <CA>` bukan call) | mereka |
| Zona | urutan: zona tulisan pemilik → "masuk di X" → kartu TRADING PLAN → syarat reclaim → "Gas" (paper) | mereka |
| Pilih skenario | **jenis** (support/pullback/dip/flush vs breakout/reclaim), lalu zona **terendah** di antara yang support | pemilik ("agak dalam") |
| TP/SL | dari teks rencana apa adanya; bila tidak ada → kebiasaan grup TP +100 % jual 75 %, moonbag 25 %, CL −50 % | mereka |
| Porsi jual | tidak pernah mereka tulis → 75 % dibagi **rata** ke semua TP, moonbag 25 % | turunan |
| Time-stop | **tidak ada** | perintah pemilik |
| Ukuran | $20/posisi, Solana, maks 2 posisi BP terbuka | pemilik |

**Kenapa jenis, bukan huruf.** Huruf skenario mereka tidak konsisten: di `$LCAT`
[TOKEN HOT DI X/3250] A = "BELI DI SUPPORT" ($28–30K) dan B = "BELI SAAT BREAKOUT" ($37,2K), sedangkan pada
gambar DOG yang dikirim pemilik A = "Base Reclaim" (atas) dan B = "Deep Discount" (bawah). Memilih menurut
huruf akan salah lebih sering daripada benar; yang dimaksud pemilik jelas **zona yang lebih dalam**.

## ANGKA KAMI (bukan angka mereka — mengubahnya berarti versi BP-2)

trailing moonbag 40 % · kedaluwarsa rencana 24 jam · toleransi isi 1 % di atas batas atas zona · last look
menunda isi bila umpan vs pool beda ≥ 2× · jendela kalimat instruksi 90 menit · umur kartu TRADING PLAN yang
boleh dipakai 12 jam.

## Tiga varian (sengaja dipisah)

- **BP** — zona support terdalam. **Satu-satunya** yang boleh naik live.
- **BPa** — zona terdangkal (breakout/reclaim). Paper selamanya; pembanding A vs B.
- **BPg** — call "Gas" tanpa zona. Paper selamanya: "Gas" berarti pemilik grup **sudah** beli lebih dulu
  [General/2691, 17 Sep], jadi harga yang dia laporkan bukan harga yang tersedia bagi penerima sinyal.

## Penyimpangan yang diakui

1. **Stop**: sebagian rencana mereka memakai *close* candle 15 m; SL paper kita memakai **sentuhan** harga →
   kita keluar lebih cepat daripada rencana mereka. Hasil BP cenderung **understate** rencana itu.
   (Retro 18 Sep: kesimpulannya ternyata sama untuk kedua definisi — lihat `hasil-bp-retro.md`.)
2. **Syarat candle** ("candle 15m close di atas $X") diperiksa pada candle yang sudah tutup; bila data candle
   kosong, posisi **tetap** dibuka dan kartunya menyebut syaratnya tak terverifikasi — ini syarat mereka,
   bukan gerbang kita, dan memblokir saat data hilang akan membuat sinyal mereka tidak pernah tereksekusi.
3. **Identitas pengirim**: `samarkanPengirim()` hanya membiarkan handle berawalan `tokenscan|badidog|badidoyo|memebadi`.
   Handle pemilik grup `mrbadidoyo` tidak cocok sehingga ia tersimpan sebagai **`anggota#ba34f5`**
   (949 pesan; penulis semua RINGKASAN HARIAN dan 121 dari 197 pesan CA grade A). `sumberBadi.ts` sengaja
   tidak diubah — mengubah aturan penyamaran sekarang akan memutus identitas 949 baris yang sudah tersimpan.
   Config `badiPlan.pemilikGrup` memuat hash **dan** handle aslinya.

## Saklar live

Uang nyata mengalir hanya bila SEMUA benar: `badiPlan.live = true` **dan** `"BP"` ada di
`gmgnTrade.varianChain.solana` **dan** `gmgnTrade.modalVarianUsd.BP = 20` **dan** `gmgnTrade.aktif`.
Ketiganya dipasang sekaligus oleh `node scripts/pasang-badi-plan.cjs --live=ya`, **dijalankan pemilik sendiri**.
Dimatikan dengan `--live=tidak`. Tanpa argumen = cetak status saja.
