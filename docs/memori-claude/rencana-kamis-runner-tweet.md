---
name: rencana-kamis-runner-tweet
description: mulai Kamis 10 Sep 2026 11:00 WIB bangun F4R (runner state machine, PDF Mage) dan varian T (pemicu tweet Elon/Trump/CZ/He Yi); rencana di docs/RENCANA-RUNNER-ENGINE.md
metadata:
  type: project
---

User (7 Sep 2026 malam): "mulai kamis aku membutuhkan ini" → (1) Runner Engine dari PDF
Runner_Detection_Absorption_State_Machine.pdf (Mage): state pasca-entry DISTRIBUTION/ABSORPTION/EXPANSION,
absorption = harga turun sedikit walau net sell besar, TSL struktural di bawah higher-low, runner score;
(2) deteksi tweet Elon/Trump/CZ/He Yi → token narasi baru on-chain (contoh iklan "grok.terminal SLINK 100x
0,01 dtk" — angkanya saling bertentangan, tidak kredibel; kelas strateginya nyata).

Rencana lengkap: docs/RENCANA-RUNNER-ENGINE.md. Keputusan desain: F4R = entry PERSIS F4, hanya exit yang
beda (isolasi edge exit), paper dulu, backtest 69 posisi F4 on-chain sebelum paper; varian T = channel Telegram
repost tweet (ukur latensi lewat snowflake ID), cashtag → token lahir SEBELUM tweet, kata kunci → cluster token
baru 0–15 mnt sesudah tweet, pilih pemimpin. Butuh dari user: daftar channel repost, persetujuan F4R, chain
prioritas T.

**Why:** F/W/K beku dan F4 pemandu live tidak boleh diubah; eksperimen harus varian baru dan terukur.
**How to apply:** Kamis: pengumpul mikrostruktur 1 mnt per posisi (RPC publik, bukan Alchemy) → metrik → score/state
→ exit F4R → backtest → paper; lalu parser tweet + pencocokan → T paper. Lihat [[fwk-beku]], [[alur-trenching-user]],
[[hemat-kuota-fable]], [[alchemy-kuota-habis]].

**Update 8 Sep 2026 01:15 WIB:** tahap A1 (pengumpul mikrostruktur) sudah hidup di server: tabel `mikro_token` & `mikro_wallet`,
modul `src2/belajar/mikroPosisi.ts`, job tiap 60 dtk, config `mikro`. Pasif, RPC publik. Kamis mulai dari A2 (metrik turunan)
dengan data nyata ≥ 2 hari. Uji: `npx tsx src2/alat/uji-mikro.ts <chain> <alamat> --menit 3`.

**Tambahan (disetujui 8 Sep 04:20 WIB):** kandidat wallet mode pantau-saja — kandidat ≥1 bukti kuat dipantau on-chain tanpa posisi;
beli yang disusul alert handle ≤5 mnt & ukuran cocok = bukti kuat kedua → otomatis dipercaya + Telegram; 3× beli tanpa alert → dicoret.
Rincian di docs/RENCANA-RUNNER-ENGINE.md bagian "Tambahan Kamis". User: "kalau nemu wallet lain gapapa, tapi harus dipastikan, jangan diabaikan".

**Arah besar (8 Sep malam, user):** agen pembaca grup alpha/narasi Telegram (NVIDIA API dulu, Claude API bila sudah untung);
buang Dewan AI; pemantau caller X + tweet tokoh; sumber China wajib untuk BSC: 985monitor.xyz, wind.jokkimon.club (听风),
robinhoodtrenches.com (t.co/5qJwbxGIgW; ditandai unsafe oleh X → hati-hati); buang warisan v1 di dashboard; cari early/runner/
alpha + "McLaren entry" (definisi dari user). Solana live belum siap teknis (saldo SPL, harga on-chain, mikro); F4S paper
2 hari 13 posisi 11 menang +$50 → paper 1 minggu lagi dulu. Rincian: docs/RENCANA-RUNNER-ENGINE.md bagian C.
