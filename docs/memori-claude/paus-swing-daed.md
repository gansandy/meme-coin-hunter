---
name: paus-swing-daed
description: "2 Okt — boss minta wallet tipe DAEd… (paus cicil beli, swing, pegang hari); daftar 11 hasil cari-paus di server"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-10-01T20:14:58.400Z
---

**Pola acuan.** Boss (2 Okt 2026) minta wallet "seperti DAEdBmTPEKM6xkwfzC3d411QUe6coKpkND6UURa4CvHC" untuk GMGN. Pola DAEd…:
- beli 2–200 SOL, dicicil berhari-hari (10× 4 SOL dalam 30 detik);
- swing di token yang sama (jual sebagian, beli lagi di bawah);
- jual besar cepat (726 SOL dalam 3 menit);
- rugi dipotong ≤20 menit.
DAEd… tidak ada di dompet_skor.

**Cara mencari.** Skrip scratchpad cari-paus.cjs + peringkat-paus.cjs dijalankan di server (/tmp/cari-paus-hasil.json):
- kandidat = pump_pembeli Solana dengan beli ≥$1.500 di ≥2 runner yang untung;
- gaya dibaca dari riwayat swap Helius (akumulasi, swing, swap per hari untuk saring bot).
- PnL Helius 4 halaman TIDAK andal: jendelanya cuma ±3 hari dan rute USDC tidak terhitung. Untung pakai profit_usd GMGN per runner.

**Daftar 2 Okt yang dikirim ke boss:**
- oznek 9PLvx6…
- LuckyNiu 4GELpp…
- panic 8k1BPp…
- nova6 2E5rJK…
- GrandSafeAnt Fk4aTU…
- HaHToY…
- jakeyPRMR HDPULy…
- 3e1Dhs…
- MomoOnChain FuzdmL…
- 8UPSoa…
- DCp17u…

Sampelnya 2–9 runner per wallet, jadi masih tipis.

**Why:** boss memasukkan wallet ini ke GMGN untuk diikuti manual.
**How to apply:** ulangi pencarian setelah runner bertambah, lalu masukkan pola paus ke [[dompet-belajar]]. Wallet seperti ini terlewat oleh kelas ALPHA.

**KOREKSI 2 Okt (boss: "BvApEL9H… wallet jelek"):**
- BvApEL9H (midtermdevv) realized 30 hari −$130 rb. Hit rate dompet_skor dan untung per runner TIDAK cukup.
- WAJIB cek GMGN wallet_stats 30 hari (fetchWalletStats: realized_profit, rasio) sebelum memberi wallet ke boss.
- Hasil ulang, rasio realized 30 hari:
  - lolos: panic 8k1BPp… +$214 rb (61 %); oznek 9PLvx6… +$200 rb (43 %); DCp17u… +$25 rb (26 %); GrandSafeAnt Fk4aTU… +$40 rb (15 %);
  - acuan: DAEd… +$113 rb (25 %);
  - tipis: jakeyPRMR, MomoOnChain, 8UPSoa…;
  - RUGI: nova6, LuckyNiu, HaHToY…, 3e1Dhs….

**Kalibrasi rank boss (2 Okt):**
- CNudZY… (+$199 rb, 64 % modal 30 hari) = "lumayan", dimasukkan rank STANDARD.
- oznek 9PLvx6… (+$200 rb, 43 %) = "mayan".
- Jadi untung 40–65 % modal 30 hari baru level standar. "Super" jauh di atas itu; ukurannya belum disebut boss dan sudah saya tanyakan.

**Following afeng (2 Okt):**
- Cara: profil GMGN (@aa_AFeng, 336 following; daftarnya hanya bisa dibuka di aplikasi HP) → video boss → 298 handle → wallet lewat pencocokan saldo holder di browser (214 ketemu) → wallet_stats 30 hari.
- Hasil di /tmp/afeng-stat.json server. 35 baris dengan rasio ≥0,4; tidak satu pun wallet Solana.
- Super kandidat (rasio ≥1): SincerePledgedNutria 0x6d8ac7… (BSC 4,2×), 0xyukaz 0xa05ec3…, tuna_ix 0x2bed73…, BMooon97_ 0x5f9bc3….
- Angka GMGN kadang rusak (HunterOnlyETH pnl 153 miliar) → buang yang tidak masuk akal.

**Afeng following — cek benar (2 Okt malam):**
- Cara: browser GMGN; profit_stat 30d dan all ditangkap dari panggilan aplikasi sendiri, ditambah Recent PnL 50 token (hijau/merah, tanpa terbaik).
- 292 wallet-chain dicek. Lolos (30 hari dan semua waktu positif, rasio 30 hari ≥0,2, tanpa token terbaik >0, hijau ≥ merah) = 19.
- Kelas standar ke atas: rob02643673_rob 0x2ce9d4… BSC, hexiecs 0xeb8905…, 0xyukaz 0xa05ec3…, shitcoin69 0xc694bc…, MidApedRaven 0x3c5083… (BSC+RH), technoviking46 0x3d0631… (RH+BSC), ni_ke22863 0x80a65f….

**Paus Solana model DAEd (2 Okt malam, cek benar):**
- Alur: pool 1.134 pembeli besar runner → API kasar (311) → rasio ≥0,2 & modal ≥$30rb (95/90) → browser GMGN (35 lolos) → gaya Helius gaya-paus.cjs (akum ≥2, swing ≥2, rasio jual ≥0,6, bukan bot).
- 10 terpilih, masuk kv dompet_pilihan (total 26, kartu ⭐): 4hjkmh…, HjJQ9N…, rgdedn…, 99EYUt…, 3L7s94…, 49MHZz…, GsVfkZ…, BvovJe…, 6wVaq2…, Dt2tZy….
- Dibuang: yang tidak pernah jual (DNfuF1, Ak6gss), bot (Ga9XJQ, A92hHR), scalper (DmG8cL).
