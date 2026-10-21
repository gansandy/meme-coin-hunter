---
name: penjaga-harga
description: "Penjaga harga (5 Sep 2026): umpan DexScreener rusak tidak boleh memicu jual/beli — last look ke pool on-chain/GMGN sebelum SL/TP/SISA/rug-harga dan sebelum harga masuk; pump nyata tetap diambil seketika"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-05T10:25:07.348Z
---

Kasus 5 Sep 2026 ($SAYSLOP, FW #1078 dibatalkan): DexScreener melaporkan 5e-24 (dari 0,0018) dengan
likuiditas tetap $1,7 jt; pemantau mengira rug −100% dan menjual 44 dtk kemudian. User: "tidak boleh
terjadi saat live" dan "kalau memang naik 3× harus langsung, jangan nunggu 2 menit — cari kebenarannya".
Dipasang 5 Sep 20:55 WIB (tiga putaran tinjauan silang 3 agen):
- `repos.saringLonjakanHarga` (di `upsertToken`): lonjakan > 3× ditahan (kv `harga_ragu_<id>`) kecuali
  likuiditas ikut bergerak SEBANDING (≈ akar rasio harga, toleransi 3×) → diterima seketika. Token
  berposisi dijaga selalu; token tanpa posisi menerima sendiri setelah 3 pembacaan/90 dtk.
- `dagang/penjagaHarga.ts`: `hargaPoolOnChain` (V2 getReserves, V3 slot0, Uniswap V4 extsload
  keccak256(poolId‖6) di PoolManager 0x8366a39c… Robinhood; `util/keccak.ts` mandiri, uji vektor;
  quote ETH/stable/saham tokenized). `hargaIndependen` = pool on-chain → harga terakhir GMGN → candle,
  cache 5 dtk. `lastLook(token, hargaPemicu)`: beda > 2× → batalkan, pakai harga independen, tandai ragu.
- `posisi.ts`: lastLook sebelum SL, tiap TP, SISA, rug-harga, dan HARGA MASUK `bukaPosisiUji` (semua
  varian; kunci `uji_<kode>_<id>` dilepas bila ditolak). Rug likuiditas dua tick (tick sebelumnya
  < 0,3× puncak). Rug-harga wajib likuiditas < 0,6× saat masuk. THESIS_STOP diisi harga tepercaya.
Uji: harga pool V4 Robinhood 0,91–0,99× DexScreener, 0,2–0,4 dtk. Pump nyata: diterima di pembacaan
yang sama (likuiditas ikut naik) → TP di tick berikutnya (20 dtk), seperti sebelum penjaga.

**Why:** pemantau dipakai paper DAN cermin live; satu angka palsu = jual/beli sungguhan yang salah.
**How to apply:** jangan longgarkan lastLook/penjaga demi kecepatan; kalau menambah chain, tambahkan
PoolManager/quote di `penjagaHarga.ts`. Pesan Telegram "🛡 Last look … DIBATALKAN" / "⚠️ Penjaga
harga" = umpan rusak terdeteksi, bukan bug. Lihat [[fw-verifikasi-beli]], [[latensi-pantau-posisi]].

**12 Sep 2026 malam — pantau cepat.** Kasus STUPIDINU: spike +46 % bertahan ±15 dtk (22:45:59) terlewat karena tick pantau 20 dtk +
konfirmasi dua tick (≥40 dtk) + last look pool on-chain saat eksekusi sudah +24 %. Terpasang `pantauCepatTick` (posisi.ts, job 5 dtk):
posisi yang harga DB-nya ≤10 % dari level TP berikutnya atau SL → baca `hargaPoolOnChain` (EVM saja), tulis setTokenPrice, langsung
processPosition; dua bacaan berturut = konfirmasi (10 dtk); pool menyimpang >3× dari DB diabaikan. Config `strategi.pantauCepat`.
Sumber harga: keputusan tiap 20 dtk dari DexScreener; eksekusi selalu last look pool on-chain; GMGN hanya wasit. GMGN/DexScreener
sama-sama membaca pool dengan jeda, jadi bukan pengganti pool untuk pemicu jual.
