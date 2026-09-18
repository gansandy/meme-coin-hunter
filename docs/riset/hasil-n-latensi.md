# Riset N — uji latensi Arc (syarat (c) sebelum live)

Dijalankan 2026-09-17T21:25:59.675Z · jendela pengukuran 5 menit · satu permintaan tiap 2000 ms per RPC.

## 1. Latensi RPC `eth_blockNumber`

| RPC | sampel | gagal | p50 | p95 | p99 | min | maks |
|---|---|---|---|---|---|---|---|
| rpc.mainnet.arc.io | 140 | 0 | 132 ms | 154 ms | 298 ms | 120 ms | 305 ms |
| arc.drpc.org | 146 | 0 | 46 ms | 59 ms | 123 ms | 39 ms | 216 ms |

> Ini biaya SATU perjalanan pulang-pergi ke RPC. Mengirim transaksi butuh setidaknya: baca state → susun → tanda tangan → broadcast → masuk blok (Arc ±0,5 dtk/blok). Jadi p95 di atas adalah LANTAI, bukan perkiraan waktu eksekusi.

## 2. Latensi deteksi nyata (blok ModifyLiquidity → kandidat tertulis)

Belum ada baris `arc_as_kandidat` (job `arc-swap` belum mengumpulkan kandidat, atau --db tidak diberikan).

## 3. Quote GMGN Arc $1 (baca saja — TIDAK ada swap yang dieksekusi)

❌ walletEvm kosong (tidak dijalankan) · waktu jawab 0 ms

## 4. Yang BELUM terukur (jangan diisi tebakan)

- Waktu `eth_sendRawTransaction` sungguhan: butuh kunci privat + gas nyata. Belum pernah diukur di Arc.
- Waktu tanda tangan + broadcast lewat API GMGN Arc: endpoint quote diuji di §3, jalur `tx/submit` TIDAK disentuh sama sekali.
- Waktu masuk blok (inclusion) dan perilaku antrean saat pool baru ramai.
- Apakah pool $5–20k berasal dari satu template launchpad yang sama — pengirim ModifyLiquidity sudah disimpan di `arc_pool_liq.pengirim` untuk menjawab ini setelah data terkumpul.

