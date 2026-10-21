---
name: kamis-10-sep-terpasang
description: Gelombang Kamis 10 Sep 2026 sudah terpasang di server (komit 7cf06a9) — F4R paper hidup, varian T merekam, pembaca alpha NVIDIA hidup, sumber China pasif, kandidat wallet hidup, DB dipangkas+VACUUM; daftar catatan peninjau yang ditunda
metadata:
  type: project
---

Deploy 10 Sep 2026 ~12:10 WIB lewat `git archive HEAD src2 scripts docs ... | ssh tar xf -` (server BUKAN repo git). Migrasi 022_* (indeks tokens lower(address), narasi, runner_state, sumber_china, tweet_pemicu) terpasang.

Saklar config server: `uji.f4r.aktif=true` (F4R = kembar paper tiap posisi F4 trader inti, exit state machine; backtest DB-only 36 posisi: F4 sim +$64 → F4R +$113); `tweet.chats=["elonalert","elonvitalikalerts"]`, `tweet.aktif=false` (hanya merekam & mengukur latensi snowflake; nyalakan setelah latensi terukur); `pembacaAlpha.aktif=true` chats fomomulti, fomomultievm, topfomoalerts, Whale_AI_net, ggxyztrading (model nemotron-3-super-120b, cadangan lightning); `sumberChina.aktif=true` (985monitor leaderboard+events, rhtrenches /api/traders, tabel sumber_china); `fomoWallet.kandidat` default aktif (mode pantau-saja, strike 3); Dewan AI dibuang dari runtime (blok config `dewanAi` dipertahankan untuk kunci NVIDIA); dashboard warisan v1 dibersihkan; `paper.biayaTetapPerTxUsd` per chain (bsc 0,014; robinhood 0,33 dari gas_usd GMGN, belum diverifikasi on-chain); /stop_gmgn; kartu "F4 lewat" dikirim ulang >6 jam ke chat sinyal.

DB: `scripts/pangkas-db.cjs --jalankan` (disetujui user "ya yang ga butuh pangkas") hapus 87.252 keputusan non-LOLOS >3 hari; VACUUM 32 dtk saat bot berhenti → 1.918 MB → 1.145 MB. Backup retensi 3 harian + 1 mingguan.

**Ditunda (catatan peninjau, belum diperbaiki):** Solana rekonsiliasi memajukan kursor walau getTransaction gagal & quote GMGN Solana tanpa path/harga → saringan hop/anti-kejar diam-diam lewat (perbaiki SEBELUM menyalakan Solana live); kandidat wallet: cocokkanAlertKandidat dipanggil sebelum upsert token & strike memakai waktu deteksi (bukan blok); pembacaAlpha memajukan kursor saat HTTP 401/404/timeout; monitor985 dedup fallback Date.now(); tweetPemicu mode tidur menandai dipilih=1.

**Why:** supaya sesi berikutnya tahu apa yang hidup dan apa yang sengaja belum dinyalakan.
**How to apply:** menyalakan T: `tweet.aktif=true` setelah latensi channel terukur (tabel tweet_pemicu.latensi_ms). Solana live: prasyarat di [[helius-solana-terpasang]] + perbaikan di atas. McLaren entry dikonfirmasi user (lihat [[mclaren-entry]]). Terkait [[rencana-kamis-runner-tweet]], [[live-gmgn]].

**Update 12:55 WIB (komit e48e060):** + kolektor rhtrenches hidup (WS, rh_tape/rh_trader; 118 alamat trader diimpor ke fomo_wallet sebagai bukti resmi → 150 handle Robinhood terpercaya); + kolektor whobought.xyz hidup (`whobought.aktif=true`, chains ["solana"] saja — API /api/v2/wallets/feed hanya Solana berisi, BSC/Robinhood "soon"; tabel wb_tape; 187 wallet Solana trader Fomo baru per 10 mnt); + varian M McLaren dipasang **pindai-saja** (`mclaren.pindai=true`, `aktif=false`, tabel mclaren_kandidat, maksTokenPerTick 1500). Uji balik M: mode ketat 0 sinyal (zona pra-lari hampir tidak pernah terekam karena snapshot mulai saat token sudah lari), mode cadangan pasca-ATH 10 sinyal: 1 naik ≥50%, 6 jebol → ekspektasi negatif → posisi M TIDAK dinyalakan; butuh rekaman harga pra-lari (candle GMGN historis) sebelum diuji sungguhan. 'M' sengaja tidak di telegram.varianSinyal (kartu ganda). Grup alpha user: Whale_AI_net & ggxyztrading ("discus alpha" = judul).
