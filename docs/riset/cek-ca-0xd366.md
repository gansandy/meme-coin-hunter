# Cek CA atas permintaan pemilik — 0xd366…d1a0 (SolonPad / SOLON, chain arc)

**17 Sep 2026.** Pemilik meneruskan tweet @TalonXBT (32 menit sebelumnya):
"Top 11 ARC Protocol that listed on @DefiLlama defillama.com/chain/arc — MC only $10k so pls dyor —
`0xd36687146385F7Dc84A18FEA3D00319d39D6d1a0`", dengan perintah: "cek ini, kalau bagus kirimkan ke penerima signal."

## 1. Aturan keputusan — DITULIS SEBELUM MENILAI

KIRIM hanya bila **semua** syarat ini terpenuhi:

1. bukan peluncur hitam (`nilaiPeluncurPool` ≠ `hitam`);
2. likuiditas dua sisi ≥ $2.000 USDC nyata;
3. fee pool ≤ 1 %;
4. ada jual (sell) yang sukses;
5. holder puncak (non-LP) ≤ 30 %;
6. umur pool ≥ 30 menit;
7. bukan copycat (tidak memakai nama protokol lain tanpa bukti);
8. kontrak tanpa pajak / blacklist / mint.

Selain itu **TIDAK KIRIM**. Bila sebagian ❔ (tidak terukur), kirim hanya bila **tidak ada ❌**, dan ❔ itu wajib
disebut di kartu.

## 2. Hasil pengukuran

| # | Syarat | Hasil | Bukti |
|---|--------|-------|-------|
| 1 | peluncur bukan hitam | ✅ (dengan ❔) | `arc_pool` untuk 4 pool token ini: `lp_owner`, `pendana`, `deployer`, `kode_hash` semuanya NULL → gerbang "belum", bukan "hitam"; daftar hitam config kosong |
| 2 | likuiditas dua sisi ≥ $2k | ✅ (estimasi ❔) | dari `arc_swap`: L = 2,0505e24, √P = 2,0417e31 → USDC (currency0) ≈ L·2⁹⁶/√P ≈ **$7,9 rb**; sisi token ≈ 528 jt SOLON, cocok dengan `balanceOf(PoolManager)` = 519,6 jt (bukti perhitungan benar). Bahkan bila rentang atas hanya 2× harga kini, sisi USDC tetap ≈ $2,3 rb |
| 3 | fee ≤ 1 % | ✅ | `arc_pool.fee_ppm` = 10.000 = 1,00 % (pas di batas); GeckoTerminal: "SOLON / USDC 1%" |
| 4 | ada jual sukses | ✅ | `arc_swap`: 29 jual senilai $1.071 di jendela indeks (17 Sep 11:13–13:02 UTC); GeckoTerminal 24 j: 273 beli / 108 jual |
| 5 | holder puncak ≤ 30 % | ✅ | rekonstruksi saldo dari log `Transfer` (1.634 transfer, 786 alamat): PoolManager 53,05 % (itu LP), holder non-pool terbesar **4,29 %**, lalu 3,1 / 2,9 / 2,3 % |
| 6 | umur ≥ 30 mnt | ✅ | pool lahir blok 21.153.877 = 16 Sep 12:00 UTC → ± 25,5 jam |
| 7 | bukan copycat | ✅ | situs protokol solonpad.fun (URL resmi di entri DefiLlama) menyebut CA ini sebagai token resmi SOLON. Justru ada ≥ 5 pool tiruan di Arc sejak 16 Sep: `SOLON/USDC` 0x888a…, `Solon/USDC` 0x60a8…, `SOLONPAD/USDC` 0xe8d8…, `SSMK/CRCL` 0xa1f9…, `SOLONG/LONG` 0x25fa… |
| 8 | kontrak bersih | ✅ | `eth_getCode`: 7.154 byte, bukan minimal-proxy; tidak ada selector `mint(address,uint256)`, blacklist, pause, set-fee; `owner()` revert; `decimals()` = 18; `totalSupply()` = 1 miliar |

**Klaim "listed on DefiLlama"**: ✅ **benar sebagian**. `api.llama.fi/protocols` memuat protokol **SolonPad**
(slug `solonpad`, kategori Launchpad, chain Arc, parent `parent#solon`, `listedAt` = 17 Sep 2026 04:16 UTC,
url solonpad.fun, twitter Solonlabs1). **TAPI** "Top 11" tidak benar: TVL-nya **$192**, peringkat **14 dari 16**
protokol Arc di DefiLlama (di bawah Lunya Launchpad $3,3 rb dan arcpad.meme $1,2 rb). Entri DefiLlama sendiri
tidak punya kolom token (`address: null`, `symbol: "-"`) — hubungan protokol ↔ token hanya dari situs resmi.

**Angka pasar (GeckoTerminal `networks/arc/tokens/…`)**: harga $0,0000155, FDV $15,5 rb, volume 24 j $15,97 rb,
+260 % / 24 j, 124 pembeli & 89 penjual dalam 24 j. `reserve_in_usd` GeckoTerminal untuk pool ini **negatif**
(−$3.469) → umpan likuiditasnya rusak untuk pool v4 ini; itulah sebabnya likuiditas dihitung ulang dari L & √P.

## 3. Keputusan

**KIRIM** — tidak ada ❌; dua ❔ (atribusi peluncur belum ada; likuiditas adalah estimasi on-chain, bukan bacaan
langsung) disebut eksplisit di kartu, bersama koreksi klaim "Top 11" dan peringatan token tiruan.

Kartu `🔎 CEK CA (permintaan pemilik)` **seharusnya** ke penerima sinyal (`telegram.chatIdSinyal`) dan grup ARC
(`telegram.chatIdArc`) lewat `src2/alat/kirim-telegram.ts` (hanya HTTP API Telegram; proses bot tidak disentuh,
tidak ada restart, tidak ada live trade).

**Yang benar-benar terjadi (17 Sep 13:5x UTC):** jump host 143.198.87.76 mati di tengah jalan (empat kali
`Connection timed out`; jalur langsung ke 162.243.55.229 memang diblokir firewall). Karena kedua chat id itu
hanya ada di `config/config.json` **server**, kartu dikirim dari laptop ke **chat utama** pemilik
(`telegram.chatId`, msg 68817) dengan catatan kaki alasannya. Dua hal yang masih tertunggak sampai server bisa
dihubungi lagi:

1. kirim ulang kartu ke chat sinyal & grup ARC:
   `node_modules/.bin/tsx src2/alat/kirim-telegram.ts --chat=sinyal,arc --file=kartu.txt`;
2. masukkan token ke watchlist mikro tier 1 — baris `mikro_watch` (tier 1, prioritas 100, `state_pra='WATCH'`)
   untuk `tokens.id` = 4442386 (chain arc, sudah ada di DB, status WATCHING) + kv `runner_4442386` =
   `{"pada":<now>,"skor":60,"tier":1}`, persis seperti `pantauTokenManual()`. Catatan: candle 5 menit pool ini
   **sudah** direkam otomatis oleh arcRadar (`arc_pool_5m`), jadi jejak 24 jam tidak hilang sepenuhnya.

## 4. Catatan untuk pembaca berikutnya

* `arc_pool_liq` **kosong** untuk keempat pool token ini (indexer likuiditas belum menjangkau blok 16 Sep),
  jadi jalur `usdc_nyata` yang biasa dipakai gerbang tidak tersedia; kedalaman dihitung dari `sqrt`+`liq`
  yang tersimpan di `arc_swap`. Kalau pola ini berulang, `arcSwap` perlu backfill likuiditas untuk pool yang
  swap-nya sudah terindeks tetapi event ModifyLiquidity-nya belum.
* Rekonstruksi holder lewat `eth_getLogs` di RPC Arc publik: batas rentang ± 2.000 blok dan ada rate limit
  (23 dari ±86 potongan gagal). Angka holder di atas karena itu "hampir penuh", bukan penuh — cukup untuk
  menolak hipotesis whale ≥ 30 %, tidak cukup untuk laporan distribusi yang presisi.
* Token ini **bukan** tanggung jawab bot: tidak ada posisi paper/live yang dibuka, dan pengiriman kartu tidak
  memicu jalur eksekusi apa pun.
