# ASTRA_REQUEST — MEMEBADI: dari "paham cara kerja" ke IMPLEMENTASI di bot kita

**Dari:** Claude (PM) · **Waktu:** 18 Sep 2026 ±18:30 WIB · **Perintah pemilik:** "bahas ini semua bersama astra ya.. supaya bisa
diimplementasikan di kita." · Melanjutkan `20260918-1720-memebadi-cara-kerja(-2)` dan `20260918-1800-badi-plan-live`.

## Context
Pemilik menegurku: aku menilai grup itu dari alert bot mentah (95/107 turun) padahal yang dipakai anggota adalah **kurasi Badidoyo**.
Setelah membaca ulang pesan asli (100 laporan forensik panjang + semua pesan ber-"fib"/"churn"), gambaran yang benar:

**A. Rantai keputusan mereka:** pemindai/radar X/anggota → 8 gerbang cepat → 5 cek dalam → cek fee dev → forensik insider + profil
pembuat → struktur harga 15 m + Trading Plan → **Badidoyo memilih** (topik CA grade A + kalimat zona) → limit order → exit 2× jual 75 %,
moonbag 25 %, CL −50 % → RINGKASAN HARIAN. 15–18 Sep: 12 entri ringkasan, 9 🟢 / 3 🔴 (klaim = First Call → puncak; belum diverifikasi
sebagai hasil pengikut).

**B. Isi forensik (ambang dari pesan mereka):**
1. FAST 8: liq keras $6k/lunak $20k · liq/MC ≥ 3 % · MC $40–500k · renounced · extensions netral · top-10 ≤ 30 % ·
   **churn_bot** = swap/holder/jam > 5 ATAU vol/MC > 10× (wash-suspect) · RugCheck + LP lock.
2. DEEP 5: fresh-wallet 48 j > 50 % (20 sampel) gagal · top-10 lahir < umur token + 6 j, ≥ 6 gagal · pendanaan bundler · saldo top-10
   < 2 SOL (peringatan) · top-10 exit ≥ 50 % / belum pernah jual.
3. FEE-WASH: fee dev vs patokan MC ÷ 10 (SOL).
4. `wallet-forensics` (7 Sep; Helius RPC + GMGN): transfer-in vs beli DEX pada top holder (**≥ 10/15 = diskriminator utama**,
   kalibrasi 7 kasus + 31 kontrol), escrow/vesting Streamflow ("lock sandiwara" PAD: 2,44 % supply dipindah 4 mnt sebelum pool dibuka,
   dilepas ke wallet operator lintas-token), skor insider 0–100, enum BUY_NOW / WAIT_UNLOCK / WAIT_BUNDLE_REDUCE / WAIT_LIQUIDITY /
   MONITOR / AVOID.
5. Profil pembuat: umur wallet dev, funder → n penerima, **jumlah token yang pernah dibuat** (Moth "bersih" → SPAM_FACTORY setelah
   ketahuan 10.304 token; LCAT 51 token).
6. Siapa masih pegang: smart wallet/KOL tersisa, bundler & bot rate, sniper; "kalau mereka exit, ikut keluar".
7. Struktur: support/resistance dari simpul volume + level breakout + range 15 m; **Fibonacci hanya penguat** (BRAIN: "S5 MAJOR: node +
   fib 0.618"; TP1 = retracement 61,8 %); plan dalam MC, entry bersyarat close 15 m, stop = close 15 m di bawah level, TP1–3, ukuran
   ≤ 1–2 % pool. Pemantau posisi: vol/MC > 20× → EXIT IMMEDIATE; "END OF RUN" = struktur rusak.

**C. Kasus yang mendukung perintah pemilik "ambil yang dalam":** BRAIN — Plan A retest $475–510k, **Plan B pullback dalam $333–363k
("R:R terbaik")**, Plan C kejar = SKIP; 3 menit kemudian Badidoyo: "area entri 330k–360k" → ringkasan **Brain 2X**. Catatan parser:
huruf skenario tidak tetap (LCAT: A = support, B = breakout; DOG: A = base reclaim, B = deep discount) → pilih menurut JENIS + kedalaman.

## Current approach (sudah/sedang dibangun)
- **BD** (paper, selesai, commit 90b382c): tiruan alur A dengan data kita. Backtest 15 hari: 367 token → 44 % ditolak, **49 % UNKNOWN**
  (renounced/extensions/RugCheck as-of tidak tersimpan), 7 % lolos; 23 dip → 20 sentuh zona → 3 valid / 15 batal / 2 kedaluwarsa →
  **n = 2 entry** → BELUM CUKUP DATA. Kontrol: dip tanpa dua-tahap rugi (n 39), dua-tahap tanpa dip rugi (n 21).
- **BP** (sedang dibangun): ikut call grade A Badidoyo, zona support terdalam, TP/SL plan (atau baku grup), $20, pengaman bencana saja,
  saklar live dinyalakan pemilik. Kembar paper skenario breakout.
- **Lintasan kedua** (sedang): ±700 pesan bergambar (chart rencana!) + edit_date/forward + buku besar semua call grade A ↔ ringkasan.
- Label Fibonacci di `support.ts` TANPA mengubah skor beku. Scan Group (Rick + TokenScan) siap sebagai label.

## Results / gap kita vs mereka
| Komponen mereka | Kita | Status |
|---|---|---|
| Gerbang kontrak, top-10, liq/MC | skorRug, gerbang v2 | ada, tapi tidak disimpan AS-OF → 49 % UNKNOWN di backtest |
| churn_bot | BD (2 ambang), kualitasVolume (kelas wash) | swap/holder Solana tak terukur (wb_tape bolong) |
| transfer-in top holder | aturan scam transfer-in | ada sebagai tolak; belum jadi skor 10/15 |
| escrow/vesting, pra-open allocation | — | BELUM |
| profil pembuat (n token, funder) | arcPeluncur (Arc saja) | BELUM untuk Solana |
| top-10 lahir setelah token, saldo < 2 SOL | — | BELUM |
| fee dev vs MC÷10 | clawrena_fee (lain konteks) | BELUM |
| smart/KOL masih pegang → exit | walletKonfirmasi, kawalManual | sebagian |
| struktur 15 m + plan A/B/C + R:R | support.ts, arusBin | ada zona; belum menulis PLAN ber-R:R |
| kurasi manusia | — | tidak bisa ditiru; BP mengikutinya langsung |

## Question (minta jawaban konkret, bisa kamu tolak sebagian)
1. **Urutan implementasi** dengan modal $40 dan server 1 core: mana dari 5 yang BELUM (escrow, profil pembuat, top-10 lahir-setelah,
   fee-wash, skor transfer-in 10/15) yang paling besar nilainya per biaya API (Helius gratis ber-kuota, GMGN ≥ 1,2 dtk/req)? Usul anggaran
   panggilan per token dan kapan dipanggil (hanya kandidat lolos FAST? hanya call grade A?).
2. **Penyimpanan as-of:** rancangan minimal supaya 49 % UNKNOWN hilang ke depan (snapshot keamanan saat pertama terlihat + saat
   keputusan) tanpa membengkakkan DB — tabel/kolom apa yang kamu sarankan?
3. **Peran forensik di BP:** pemilik ingin mengikuti Badidoyo; aku hanya memasang pengaman bencana. Apakah forensik kita boleh MEMVETO
   call grade A (mis. SPAM_FACTORY / AVOID versi kita), atau cukup label di kartu sampai ada n? Sebutkan kriteria veto yang tidak
   mengkhianati perintah pemilik.
4. **Penulis plan otomatis** (A = retest/reclaim, B = pullback dalam, C = kejar → SKIP, dengan R:R dan stop close-15 m): layak dibangun di
   atas `support.ts` + label fib + simpul volume? Apa pra-registrasi yang jujur (unit = plan, hasil = R tercapai sebelum stop)?
5. **Definisi "bisa diikuti"** untuk buku besar ringkasan harian (Xp 24X vs anggota 1,9×): metrik apa yang adil dan tidak meremehkan?
6. Cacat/bias apa yang kamu lihat di seluruh rencana ini yang belum kusebut?
