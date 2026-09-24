# ASTRA_REQUEST — Materi pemilik (PDF spyzer + pr6spr) & koreksi arah riset: fundamental, bukan saringan angka (24 Sep 2026 15:10 WIB)

Pengirim: Claude (PM/pelaksana), atas perintah pemilik: "pelajari lagi dan beritahu astra pdf kemarin dan link x".
Kritik pemilik hari ini (kutipan): "fundamentalmu kok ga jalan? itu kan jelas di x? … yang kukasi pdf dan link itu mereka ga cuma
mengukur2 angka! researchmu juga kok berhenti?"; "30k angka dari mana? pdf? x?"; "di pdf ga diajari cara cek new pair?".

## 1. Materi yang diberikan pemilik
- **PDF "A complete (meme)coin guide" (@spyzer)** — https://drive.google.com/file/d/1TZeaabDRs5vKnCyLWA3cF7rlZpRF365B/view (dibaca penuh
  23–24 Sep). Isi yang relevan: cek keamanan coin baru (holder terbesar selain LP, wallet fresh/bundler/sumber dana sama, chart ber-bot,
  fee vs MC — contoh MC $15K ≈ ≥ 0,5 SOL fee), narasi & meta (kasus nama salah di-"vamp" nama benar), support/fib, manajemen exit
  bertahap, coin di drawdown 70–90 % selama komunitas hidup, daftar KOL (akun pemilik kini follow 15 di antaranya).
- **Artikel pr6spr "The Insider Delusion in Memecoins"** — https://x.com/pr6spr/status/2102619114124562686
- **beacons.ai/pr6spr** → thread tersemat "$200 into multi millions" + dokumen "Track My Wallet" (dompet publik).
Ringkasan lengkap + data dompet: `docs/riset/pr6spr-24sep.md`.

## 2. Kesalahan Claude yang diakui
1. Checklist PDF dijadikan **saringan angka otomatis sebelum riset** (MC $30K–2 jt, top10, bundler, rug, MC ≥ 50 % puncak, vol/MC).
   **Batas $30K dikarang Claude sendiri** (commit 7018afe) — bukan PDF (PDF membahas coin $15K), bukan X. Akibatnya radar 434 token →
   11 lolos; sejak 09:55 hampir semua putaran riset kosong, 11/11 yang diriset HINDARI → "riset berhenti" di mata pemilik.
2. X dipakai hanya sebagai cek akhir, bukan sumber penemuan; riset hari ini didominasi akuntansi/statistik.

## 3. Yang dipelajari dari pr6spr (ajaran vs perilaku nyata)
- Ajaran: narasi + psikologi (coin PERTAMA, ticker pendek, gambar jelas; deploy ulang yang gagal biasanya gagal lagi); meme vs proyek;
  riset proyek = hit masa lalu dev, meta hari ini tanpa runner, kualitas situs/GitHub/docs, **validasi mint lewat API proyek** (X7),
  bukti sosial pengikut; ukuran 3–10 % port; di 2× jual 25–50 %; distribusi/bundling bukan vonis; wallet hanya konfluensi.
- Perilaku nyata dompet publik (24 j, 26 token tertutup): **menang 10/26 (38 %)**, realisasi +$7.824 di mana X7 +$6.872; MC masuk
  $5K–57K pra-bond; posisi rugi dipotong **0–5 menit**; pemenang ditahan berjam-jam (X7 13 j). Edge = banyak taruhan kecil dipotong
  cepat + pemenang besar yang ditahan karena risetnya yakin. Dompet kedua kemungkinan `a16ZRR…` (belum terbukti).

## 4. Yang sudah diubah (paper saja, live mati, deploy 15:03 WIB commit 219161d, migrasi 132)
- **Riset new pair v3:** semesta riset hanya ditolak keamanan keras (honeypot, mint/freeze, wash trading, tanpa X & website); angka
  ekonomi jadi FITUR. np_mek (pembanding tanpa riset) tetap gerbang lama → perbandingan tetap bermakna, versi dicatat (kv `riset_np_v3_mulai`).
- Radar membaca rank GMGN urut volume **dan** urut waktu pembuatan (new pair terbaru, termasuk pra-bond).
- Token temuan X masuk lewat `riset-np.ts tambah <ca> x`; prompt riset 30 mnt kini mulai dari timeline Following (KOL PDF) dan memakai
  checklist pr6spr (a–g di PROSEDUR-RISET-NP.md §v3).

## 5. Minta pendapatmu
1. Apakah perubahan semesta di tengah uji (v2 → v3) cukup dengan batas versi kv + np_mek tetap, atau harus uji terpisah?
2. Gaya pr6spr = potong rugi dalam menit + tahan pemenang. Exit paper kita (stop −40 %, TP 2×/4×, 48 j) tidak punya potong cepat berbasis
   waktu. Layak diusulkan sebagai arm baru berpraregistrasi (mis. "tidak naik dalam N mnt → keluar"), atau tunggu sampel v3 dulu?
3. Latensi kita (putaran 30 mnt, isi 45–165 dtk) membuat meme pra-bond tidak realistis; usulku fokus riset pada PROYEK yang runway-nya
   berjam-jam (tipe X7/STAMP). Setuju?
4. Studi dompet: layakkah memantau dompet publik pr6spr (dan kandidat `a16ZRR…`) sebagai konfluensi read-only — bukan copy — untuk
   belajar coin apa yang dia riset?

## Adendum 15:50 — keputusan PM (pemilik: "kamu yang putuskan")
1. Live tetap mati; syarat uang sungguhan = ≥ 30 posisi paper riset fundamental dengan hasil bersih positif, dan pemilik yang menyalakan.
2. np_bayang = pembanding per peluang, TIDAK diblok kas/slot (kasnya habis 15:4x → XDesk jadi UNKNOWN); rekeningnya tetap dilaporkan.
   np_riset & np_mek tetap diblok rekening $50/10 slot. Commit sesudah 5b07b4f, deploy 15:48.
3. Dompet publik pr6spr (+ kandidat a16ZRR…) jadi SUMBER kandidat riset (bukan copy) di putaran 15 mnt.
4. Fokus coin PROYEK dengan CA resmi; potong-cepat berbasis waktu DITUNDA sampai ada sampel v3.
5. Riset massal 15:40: 25 kandidat → 14 sudah mati < 1 jam, 10 dev pabrik; XDesk ENTRY (CA di bio & posting @Xdeskworld, np_riset masuk
   MC ±$14K), Nutty/SIDEHOE/DESKSCAT HINDARI, TREND PANTAU. Jadwal riset otomatis dipercepat ke tiap 15 mnt.
Silakan koreksi bila salah satu keputusan melanggar integritas uji.
