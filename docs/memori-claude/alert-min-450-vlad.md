---
name: alert-min-450-vlad
description: 14 Sep 2026 batas ukuran alert F/F4 jadi $450 atas perintah user (TOOLS $499 terlewat); kasus VLAD live beli pucuk token umur 5 mnt yang sudah 8× dalam 4 mnt
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-13T18:56:49.853Z
---

**Batas $450 (perintah user, 14 Sep 2026 ~01:55 WIB):** `uji.alertFomoMinUsd` 500 → 450 di config server dan default kode.
Pemicu: $TOOLS (Robinhood) — ogle (inti) beli pertama $499,07 di MC $167k dilewati F4/F4R/live; bot baru masuk di beli ke-2
$998 pada 1,9× (MC ±$367k) → live F4R −$9,71 (SL struktural swing low, −27%). User: "batasnya jadikan 450 saja.. disengaja ini".
Ini memengaruhi LIVE (inti → F4 → F4R → cermin live). `fomoWallet.minBeliUsd` (FW/FF jalur wallet) tetap 500.
Data 14 hari trader inti: pola "beli pertama <$500 lalu beli lanjutan ≥$500" hanya 4 kasus (masuk di beli pertama 75 % ≥1,8× vs
beli lanjutan 50 %) — terlalu sedikit; riset lama [[riset-beli-kecil]] (<$500 negatif) tetap relevan untuk beli yang jauh lebih kecil.

**Kasus VLAD (Robinhood, 14 Sep 01:45 WIB), belum ada aturan baru:** pair lahir 01:40, MC $22k → $166k dalam 4 mnt.
picadura beli $3.000 di MC $176,7k (umur 5 mnt); bot masuk 2 dtk kemudian di harga pool 0,000227 = 1,28× harga alert (MC ±$227k),
puncak $272k semenit kemudian lalu dump ke $120k dalam 3 mnt. Live F4R $30 → $13,37 (−$16,70): lantai keras −35 % (data runner
belum cukup) tapi terisi −52 % karena turun ±50 % dalam 2 mnt (pantau cepat 10 dtk × konfirmasi dua tick). Kartu konteks F4 sudah
berkata "dekat puncak 6 jam". picadura di Robinhood kini 0/4 (TWINE, DOOMCAT, RWI, VLAD) padahal kuat di Solana — lihat [[per-address-varian]].
Ide yang BELUM dipasang (butuh keputusan user, lihat [[jangan-tambah-aturan-dulu]]): tolak masuk bila token < 15 mnt sudah ≥5× dari
harga pertama tercatat, atau harga pool > 1,2× harga alert trader; saring picadura untuk Robinhood.
