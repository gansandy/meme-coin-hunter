---
name: per-address-varian
description: Audit 12 Sep 2026 per handle/wallet di semua varian paper 14 hari (1.715 posisi) — jalur alert copyfomo jauh lebih baik dari jalur wallet on-chain untuk handle yang SAMA; calon promosi corleonefnf/degentodisciple, calon cabut iknowwhyy/aki11a
metadata:
  type: project
---

Alat sekali pakai (scratchpad cek-address.cjs): tiap posisi paper dilacak ke sumber — kol_alert (handle) untuk F/Fb/F4/F4b/F4S/F5,
fomo_wallet_tx (wallet) untuk FW/FF/W. 14 hari: trader inti +38 % modal (704 posisi, runner ≥2× 51 %), trader bukan inti +11 % (308),
jalur wallet Fomo −8 % (404, runner 36 %).
**Temuan utama:** handle yang sama lewat jalur WALLET (FW/W/FF) hancur padahal lewat ALERT bagus — quanterty +385 % vs −35 %,
cardinalsaint2 +32 % vs −41 %, fartmansacks +29 % vs −48 %, frankdegods +30 % vs −6 %. Jalur wallet masuk pada tx apa pun (beli kecil,
tambah, transfer) tanpa saringan ukuran/beli-pertama seperti alert copyfomo. Varian FW/W tidak menambah nilai (lihat [[riset-beli-kecil]]).
**Calon promosi ke trader inti (bukan inti, Fb/F4b):** corleonefnf n=25 +58 % (tanpa terbaik +44 %, ≥2× 64 %), degentodisciple n=8 +33 %/+26 %
(≥2× 75 %), jotagezin n=13 +53 % tapi tanpa terbaik +17 %, 397397 n=7 +21 %, resellcalendar n=66 +14 %/+11 %.
**Calon cabut dari inti:** iknowwhyy n=23 −12 % (jalur wallet −20 %), aki11a n=11 −5 %; bluntz_capital +19 % tapi tanpa terbaik −2 %.
**How to apply:** trader_inti adalah daftar user (kv `trader_inti`) — usulkan, jangan ubah sendiri. Kalau user setuju, ubah lewat perintah
Telegram/skrip yang ada (cek bot.ts /trader). Untuk penilaian ulang, jalankan kembali analisis per address, bukan per varian saja.

**Koreksi & tindakan 12 Sep 2026 (user bertanya "kenapa cabut iknowwhyy & aki11a?").** PnL paper mencampur kualitas trader dengan
kualitas exit kita. Ukuran bersih = % token naik ≥1,8× dari HARGA ALERT dia sendiri, 14 hari (populasi 32 inti: 841 token, 54 %):
aki11a 47 % (15 token) → NORMAL, usul cabut DITARIK; iknowwhyy 30 % (30 token) → lemah tapi sebagian rugi karena SL BSC −35 % lama,
diputuskan PANTAU 7 hari dengan exit baru dulu. corleonefnf 57 % (30 token, ≥3× 30 %), degentodisciple 71 % (7 token),
397397 67 % (12 token) tapi MC median $1,11 jt (di atas batas live $500k → dampak kecil), jotagezin 67 % (15 token, ≥3× 53 %),
resellcalendar 54 % (78 token) = persis rata-rata.
**Dilakukan 12 Sep:** kv `trader_inti` 32 → 36, ditambah **corleonefnf, degentodisciple, 397397, jotagezin** (perintah user). Tidak perlu restart —
alertFomo membaca kv tiap alert. Ingat: menambah trader inti LANGSUNG memengaruhi live (inti → F4 → kembar F4R → cermin live),
jadi penambahan harus atas persetujuan user.
**How to apply:** nilai trader dengan hit rate di harga alert-nya, bukan PnL paper. PnL baru sahih untuk membandingkan EXIT
(mis. F4 vs F4R pada entry yang sama).

**Catatan jotagezin (12 Sep):** dua ukuran bisa terlihat bertentangan — PnL paper kita 13 posisi +53 % tapi tanpa posisi terbaik
(SEXFLY F4b +$104) tinggal +17 %; sementara di harga alert-nya 8 dari 15 token menyentuh ≥3×. Jurangnya ada di KITA: 3 dari 8 token
yang lari (RIDE 33,7×, PENIS 9,4×, WEN 7,1×) tidak pernah jadi posisi F4/Fb. Tambahan: sebagian besar call bagusnya sudah dipanggil
anggota inti lain (RIDE 9 caller, SEXFLY 5) → nilai tambah alert BARU lebih kecil dari yang disiratkan 53 %. Cara memeriksa
tumpang tindih ini: hitung caller lain dalam ±1 jam dari alert-nya (scratchpad cek-jota.cjs).

**Wallet W (12 Sep):** 76 wallet pemicu W ≥4 posisi; hanya 8 punya handle (inti = handle copyfomo, jadi wallet tanpa handle TIDAK
bisa masuk trader inti). Hit rate MANDIRI (semua token yang wallet itu beli, puncak ≥1,8× 24 jam) terbaik 38–44 % pada sampel kecil,
umumnya 20–35 % — di bawah inti 54 %. Yang ber-handle: loganlim_x (sudah inti), fibs 38 %/34 token, ResellCalendar 20 %.
Memori wallet sudah menilai mereka (tier A: 0xdd9c, 0xd269, 0x05c1) → dipakai sebagai KONFIRMASI (walletQ), bukan pemicu.
Kesimpulan: tidak ada wallet W yang layak inti; hasil W datang dari kelompok wallet, bukan individu.
