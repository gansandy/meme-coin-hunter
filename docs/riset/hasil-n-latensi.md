# Riset N — uji latensi Arc (syarat (c) sebelum live)

Dijalankan 2026-09-17T08:15:42.321Z · jendela pengukuran 5 menit · satu permintaan tiap 2000 ms per RPC.

## 1. Latensi RPC `eth_blockNumber`

| RPC | sampel | gagal | p50 | p95 | p99 | min | maks |
|---|---|---|---|---|---|---|---|
| rpc.mainnet.arc.io | 138 | 0 | 130 ms | 300 ms | 859 ms | 118 ms | 1651 ms |
| arc.drpc.org | 146 | 0 | 47 ms | 125 ms | 250 ms | 39 ms | 264 ms |

> Ini biaya SATU perjalanan pulang-pergi ke RPC. Mengirim transaksi butuh setidaknya: baca state → susun → tanda tangan → broadcast → masuk blok (Arc ±0,5 dtk/blok). Jadi p95 di atas adalah LANTAI, bukan perkiraan waktu eksekusi.

## 2. Latensi deteksi nyata (blok ModifyLiquidity → kandidat tertulis)

| n kandidat | p50 | p95 | min | maks | lolos saringan AS | ditolak karena sudah ada swap |
|---|---|---|---|---|---|---|
| 133 | 69.0 dtk | 150.5 dtk | 0.5 dtk | 284.0 dtk | 0 | 35 |

> Jendela yang harus dimenangkan menurut Riset N: 2,5–10 dtk pada 149 dari 178 pool sel sah. Bandingkan dengan p50 di atas: selama job `arc-swap` berdenyut tiap 60 dtk, latensi deteksi TIDAK MUNGKIN di bawah jendela itu kecuali pool lahir persis sebelum tick. Kolom "ditolak karena sudah ada swap" adalah ukuran langsung berapa sering kita terlambat.

## 3. Quote GMGN Arc $1 (baca saja — TIDAK ada swap yang dieksekusi)

❌ walletEvm kosong (tidak dijalankan) · waktu jawab 0 ms

## 4. Yang BELUM terukur (jangan diisi tebakan)

- Waktu `eth_sendRawTransaction` sungguhan: butuh kunci privat + gas nyata. Belum pernah diukur di Arc.
- Waktu tanda tangan + broadcast lewat API GMGN Arc: endpoint quote diuji di §3, jalur `tx/submit` TIDAK disentuh sama sekali.
- Waktu masuk blok (inclusion) dan perilaku antrean saat pool baru ramai.
- Apakah pool $5–20k berasal dari satu template launchpad yang sama — pengirim ModifyLiquidity sudah disimpan di `arc_pool_liq.pengirim` untuk menjawab ini setelah data terkumpul.

