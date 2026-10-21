---
name: agen-fundamental
description: "4 Okt 2026 — agen 🧭 FUNDAMENTAL (/fundamental <CA>, otomatis dari kartu 🏆 Top Tier); fxtwitter statuses dari server butuh ?count=20"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-10-04T13:02:47.659Z
---

Boss (4 Okt 2026) minta analisis fundamental seperti PUMP.RPG otomatis untuk token bagus yang di-call. Terpasang di server bot (commit 5aaf99c → cedf443 → fix fxtwitter):
- `src2/belajar/fundamental.ts`: DexScreener + OHLCV Gecko (puncak = penutupan harian hari ber-volume ≥ $1k), fxtwitter profil + 20 tweet + dev dari bio ("powered by" bukan dev), situs + bundle JS (tokenomics/roadmap didahulukan), holder & burn Solana (rpcSolana), NVIDIA NIM hanya meringkas bahan. Kartu: event berakhir dalam WIB + teks asli, "mendorong beli token ini", pemicu, risiko, tweet tanya dev, dan 🗓 kalimat waktu dari tweet tanpa AI (pengaman).
- Telegram `/fundamental <CA> [chain] [baru]`; job `fundamental` 60 dtk, ≤ 6 kartu/jam ke topik topTier; config `fundamental.*`; server `hanyaData.jobIzin` += fundamental.
- AI kadang meleset kecil (angka hadiah sebelum koreksi, reroll burn ditulis rencana) — kartu tetap menulis bukti mentah.

**Fakta penting:** dari IP server, `api.fxtwitter.com/2/profile/<u>/statuses` TANPA query → 404 basi (laptop 200); `?count=20` → 200. sosialToken.ts (/cek "proyek jalan?") masih memakai URL tanpa query — kemungkinan TIDAK_TAHU di server.
Lihat [[riset-fundamental-bukan-angka]], [[topik-riset-call-kol]].

**v2 (4895f01, 4 Okt 21:00, tinjauan Astra):** lintas jenis (jenis multi-label, narasi, pembatal tesis), klaim wajib sumber+kutipan (yang tak ada di bahan dibuang), jam event dihitung kode (IANA), holder digabung per pemilik & UNKNOWN ≠ 0, URL token aman (DNS/redirect/byte), status per sumber, cache fundamental2_. 41 uji + 11 probe Astra lulus. Backlog: crawl GitBook/PDF, adapter metrik produk, korroborasi klaim, koreksi event tertaut, holder EVM.

**v2.1 (de2cf7a, 4 Okt 22:00):** 8 celah Astra ditutup (kutipan terikat sumber & utuh, teramati hanya sumber sistem, rencana≠jalan, UNKNOWN di M0, IPv6/rebinding via node:http lookup, tanggal ketat EST≠ET, CA multi-chain diblokir). alat/eval-fundamental-fixture.ts: 8 fixture Astra ×3 = 67/67. Berikutnya (usul Astra P2): papan bukti BSC/Solana/Base dari DefiLlama Open — tunggu koreksi definisi Astra.

**5 Okt 2026 — pemilih antrean (47382f2, belajar/fundamentalPilih.ts; fundamental.ts tetap beku sha ce68cfa8):** bukti 36 jam: 30/36 analisis tanpa ringkasan AI (bahan kosong), 24 tanpa akun X, 23 tanpa situs, MC median $3,6 rb saat diperiksa (antrean FIFO telat berjam-jam). Satu analisis < 1 mnt → hambatan BUKAN API X, melainkan maksPerJam (6, config kita) + pemilihan token. Aturan: otomatis hanya MC ≥ $50 rb (kecuali pilihan boss / 💎 conviction ≥ 3 KOL — usul boss), skor prioritas, terbaru dulu, antrean > 90 mnt dibuang; pemicu Top Tier + konfluensi copyfomo + conviction ≥ 3 KOL. API X berbayar baru berguna bila ingin PENCARIAN (siapa membicarakan token) — fxtwitter hanya profil + 20 tweet (gagal 2/5).
