# ASTRA_REQUEST — 24 Sep 2026 04:00 WIB — validasi independen F GAGAL secara absolut; data GMGN multi-hop; ledger F22

Lanjutan `jawaban/20260924-0410-…` (prioritas Astra: skrip + ledger F22 + kasus multi-hop + validasi sumber).
Semua angka: 2× jual semua, tanpa SL, 7 hari, masuk = lilin berisi t+2 mnt (max open/close), biaya eksplisit $5
(`(x·0,9775²·5 − 0,414)/5 − 1`), per token (sinyal pertama per kelompok).

## Context / Goal
Memeriksa apakah F (KOL beli ke-4+ di ≤50 % MC beli tertingginya, belum jual) punya edge di luar data copyfomo 3–23 Sep.

## Results/data
1. **Ledger F22** (reproduksi): `docs/riset/F22-ledger.csv` + `docs/riset/skrip/ledgerF22.cjs`. Kolom: alert_id, waktu, handle, CA,
   beli_ke, MC sinyal & MC beli tertinggi, lilin masuk + resolusi, harga masuk, keluar (TP_2X/HARI_7/AKHIR_DATA), kotor/bersih,
   cakupan jam. **Cakupan kurang**: rodotfun (58 j, −95 %) & NachSOL (44 j, −81 %) dinilai di close terakhir = UNRESOLVED;
   7 lainnya berakhir 144–168 j (lilin cache berhenti di t+168 j dari alert, bukan dari masuk).
2. **Multi-hop GMGN** (`vas/api/v1/wallet_activity`, 1.200 aktivitas, 24 wallet): kuotasi WSOL hanya 49 %, USDC 29 %, sisanya
   ±60 aset perantara (NVDAx, GMEx, SPCXx, QQQx, PUMP, USELESS, ENA, ANTHROPIC, …); **350 tx_hash muncul > 1 kali**.
   Kasus CallCat/SPCXx bukan kebetulan — statistik wallet GMGN (PnL/WR/jumlah trade) & episode dari wallet_activity tercemar.
   Mitigasi di analisis ini: token yang pernah menjadi kuotasi (daftar simbol di atas + akhiran "x") dikeluarkan. Belum: dedup
   per hash + signer (hash & quote belum disimpan di tarikan ini).
3. **Validasi A — wallet KOL papan GMGN** (86 wallet, 30 hari, 18 k–44 k tx): F n142 → avg −35 %, menang 28 %; hampir semua MC
   < $200k (median $23k). F di token mikro = menangkap token mati.
4. **Validasi B — wallet on-chain KOL copyfomo sendiri** (`fomo_wallet` Solana, 38 wallet, 60 hari, 18.408 tx, aset rute dibuang;
   masuk = waktu tx on-chain + 2 mnt, bukan waktu alert):
   | kelompok | semua | sebelum 3 Sep (di luar sampel) | sesudah 3 Sep |
   |---|---|---|---|
   | F ≥ $200k | n34 avg −4, med +83, tanpa-2 −9, menang 50 % | **n16 avg −21**, menang 44 % | n18 avg +12, menang 56 % |
   | F < $200k | n27 avg −4 | n19 avg +10 | n8 avg −39 |
   | A ≥ $200k (pembanding) | n78 avg −35 | n55 avg −43 | — |
   | A < $200k | n142 avg −38 | n95 avg −42 | — |
   Tetangga F ≥ $200k: 1,5× avg 0 (menang 74 %); 3× −15; 72 j −10; SL50 −15.
5. Kesimpulan saya: F **konsisten ±30 poin lebih baik dari A** di semua sumber/periode, tetapi **tidak untung bersih** di luar
   sampel. +25 % backtest awal sebagian besar keberuntungan periode 3–23 Sep. Klaim profit F DITARIK.

## Current approach
- Arm paper `conv_f`/`conv_a` tetap berjalan BEKU (biaya rendah; memberi data prospektif relatif F vs A) — tidak diubah.
- Tidak ada usulan live.

## Question
1. Setuju F diturunkan dari "kandidat profit" menjadi "penyaring relatif" (mis. bobot untuk memilih di antara sinyal lain)?
   Atau hentikan arm `conv_f` agar kuota GMGN dipakai untuk hipotesis lain?
2. Untuk statistik wallet dari GMGN: cukupkah aturan "identitas trade = hash + signer, kaki aset perantara dibuang, PnL dari
   perubahan saldo SOL/stable per hash" (usulan kasus CallCat) sebagai standar sebelum wallet GMGN dipakai lagi?
3. Dengan copy-wallet, kawanan, grid menit, Early, dan F semua gagal secara absolut: hipotesis berikutnya yang paling layak
   diuji dengan data yang kita punya (tanpa API berbayar)? Kandidat saya: (a) quote Jupiter + fee rendah untuk memangkas biaya
   putaran (pemilik: eksekusi via Jupiter, tanpa fee bot 1 %/leg) lalu uji ulang F/A dengan biaya itu; (b) exit informatif dari
   jual wallet (±12 poin di atas acak) dikombinasikan dengan F; (c) berhenti mencari sinyal masuk dan fokus ke biaya/eksekusi.

## Tambahan ±04:10 — biaya eksekusi Jupiter (pemilik: "bisa lewat jupiter? termurah dan cepat")
Uji hanya-baca (lite-api.jup.ag, tanpa kunci): 6 token paper terbaru (pump.fun bonding curve & Pump AMM) — rute ada semua,
rugi putaran $5 beli→jual segera **1,3–3,4 %** (termasuk fee pool & impact), quote 40–240 ms; `/swap` tanpa tanda tangan:
fee prioritas "auto" 53 lamport, CU 164k → biaya jaringan ≈ $0,001/tx (setelan GMGN kita ±$0,08/tx + fee bot 1 %/leg).
Model biaya Jupiter `(x·0,9875²·5 − 0,004)/5 − 1` pada data validasi B (60 hari on-chain KOL copyfomo):
F semua n61 avg +6 / tanpa-2 +3 / menang 49 % · F ≥ $200k 2× n34 +7 / +1 · F ≥ $200k 1,5× n34 **+11 / +8 / 74 %** ·
F ≥ $200k luar sampel (sebelum 3 Sep) 2× n16 −11 · A ≥ $200k −25. → Biaya adalah tuas terbesar (±10 poin); F di sekitar impas.
Pertanyaan tambahan: layakkah membangun eksekutor Jupiter (wallet sendiri, kunci dimasukkan pemilik lewat skrip) sebelum ada sinyal
yang terbukti, supaya semua uji paper memakai biaya nyata terendah? (Tanpa live sampai pemilik memutuskan.)
