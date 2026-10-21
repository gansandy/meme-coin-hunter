---
name: absorpsi-allinu
description: 12 Sep 2026 malam — kasus $ALLINU (Solana, RugDalio 16× beli): kartu WAJIB saat harga tertahan padahal banyak yang jual (absorpsi sesudah distribusi); detektor absorpsi + snapshot per menit token ber-alert KOL 24 jam; celah data Solana
metadata:
  type: project
---

Kasus: ALLINU lahir 03:02 WIB, $80k → puncak $4,45 jt 04:33 (RugDalio beli 16× $30k dari $1,2 jt sampai $5,6 jt), lalu turun ke
$1,3–1,5 jt (35 % dari puncak) dengan holder 1.004 → 4.240 dan KOL masih masuk. User: di dasar, jual banyak tapi harga tidak turun =
absorpsi = bagus → "kalau ada wajib beritahu".
**Celah data:** snapshot ALLINU kosong 16 jam (04:33 → 20:34) — token_snapshots hanya rapat saat posisi terbuka/watchlist; Solana tanpa
mikro per menit (kolektor EVM saja) dan tidak di runnerWatch. → refreshPanasTick memasukkan semua token ber-alert KOL 24 jam (≤200),
maksSnapshotPanas 180 → 320 (kini ±370 token dipotret per 2 menit).
**Terpasang (commit 6f7bfc9):** `src2/belajar/absorpsi.ts` — nilaiAbsorpsi: turun ≥30 % dari puncak 24 jam, jual1j ≥30 & ≥0,8× beli1j,
rentang 60 mnt ≤12 % & akhir ≥ −6 %, holder tidak turun, liq ≥80 % dari 2 jam lalu; penguat mikro RH/BSC. Job 5 mnt, kartu 🧲 ABSORPSI
(dedup 6 jam/token), catatSinyal sumber "absorpsi", watchlist tier 1, kandidat agen saran. Putaran pertama: 74 dinilai, 13 memenuhi.
**How to apply:** kartu PANTAU, bukan beli. Kalau terlalu ramai, naikkan absorpsi.minJual1j / turunMinPct atau wajibkan KOL beli ≤3 jam.
Solana per tx butuh kolektor mikro Helius (belum ada). Evaluasi sumber "absorpsi" lewat buku sinyal ≥7 hari.

**Varian AB (commit bae82cb, 12 Sep 21:2x):** absorpsi ok + ≥2 bukti akumulasi (holder +3 %/2 jam, KOL menambah ≥2 beli/24 jam terakhir ≤3 jam,
wallet dikenal menambah via walletQ, arus berbalik beli1j ≥ jual1j) → posisi paper kode "AB", SL −35 %, TP baku, time stop 720 mnt, maks 4,
kunci 12 jam, config `absorpsi.ab`. Kartu absorpsi kini memuat bukti akumulasi. Setelah syarat hidup+KOL ≤6 jam: 1–2 kartu per 5 mnt.
**BACKTEST JUJUR (scratchpad uji-ab.cjs, 14 hari, 5.589 token ber-snapshot, 1,2 jt titik):** absorpsi saja 182 titik → 24 jam ≥1,8× 9 %,
exit baku 0,925/$; absorpsi+akumulasi 33 titik (≈8 token unik: FRONG, JUGGERNAUT, SHROOM, TREE…) → 0 % ≥1,8×, exit 0,72/$. Mcap ≤3 jt: 57/4
titik, tetap lemah. Bias: snapshot rapat sebelum hari ini hanya untuk token berposisi (kebanyakan big cap yang sudah lari); tanpa mikro Solana.
Kontras: "KOL BELI saat dip ≥30 %" (alert segar di dasar) = 71 % ≥2× — pemicu yang terbukti adalah BELI KOL-nya, bukan harga flat-nya.
**How to apply:** biarkan AB paper 7 hari (data snapshot per menit baru mulai 12 Sep 20:43) lalu nilai; kalau tetap lemah, matikan
`absorpsi.ab.aktif`. Jangan tawarkan AB untuk live. Konteks dip di F4 (kv konteks_posisi) = pengukur prospektif yang lebih bisa dipercaya.

**AB v3 (12 Sep malam, user "jangan dimatikan, harus dicari sampai dapat… harus ada KOL"):** backtest ulang pada SEMUA alert beli KOL
14 hari dengan snapshot ≤30 mnt (686 titik; scratchpad uji-ab3/uji-ab4.cjs): semua alert 36 % ≥1,8×; dip ≥30 % (6 jam) 43 %, inti 47 %;
**alert + holder naik ≥3 %/2 jam 49–57 %** (inti RH/BSC 57 %/43 % ≥2×, exit 1,18; mcap ≤ $1 jt 57 %, exit 1,25, win 55 %) — dan holder naik
di dekat puncak pun 51 %/47 % → sinyalnya HOLDER NAIK (banyak address membeli), dip hanya bonus kecil. "Dip + absorpsi snapshot" 0–9 %
(negatif). KOL unik ≥2/≥3 tidak menambah. Angka 79 % sebelumnya (sampel 68 alert inti RH/BSC ber-mikro) TIDAK tereplikasi — lebih hati-hati.
Terpasang (commit terakhir): `abDariAlert()` dipanggil dari alertFomo tiap alert beli (inti saja, mcap ≤ $1 jt, semua chain): holder naik
≥3 %/2 jam wajib → posisi paper AB (SL −35, TP baku, time stop 720); dip & absorpsi mikro & KOL unik jadi catatan bukti; job absorpsi hanya
kartu (`ab.dariAbsorpsi=false`). CASHCAT: data kita mulai saat MC $275 jt (loganlim_x) → fase awal tidak tercatat, tidak bisa dipelajari.
**How to apply:** nilai AB setelah ≥30 posisi; kalau ≥50 % ≥1,8× bertahan, usulkan ke live dengan modal kecil. Pertahankan metrik jujur:
bandingkan dengan "semua alert" periode yang sama, bukan angka lama.
