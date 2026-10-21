---
name: gmgn-mcap-null
description: 27 Sep — fetchTokenInfo.mcap selalu null (API tanpa market_cap) → kartu narasi pakai MC basi (PAIDBOT 113k padahal 2,7k); diperbaiki e3e90ef harga×circulating_supply
metadata:
  type: project
---

27 Sep 2026 boss: "katamu mc 113rb.. kacau.. itu mc 2.6k". Akar: GMGN /v1/token/info tidak punya market_cap → `fetchTokenInfo().mcap` null → penyegar narasiMeledak (dan early-entry, label ATH katalis, mclaren) diam-diam memakai `katalis_token.mc_saat_deteksi` berjam-jam lalu. Akibat: kartu update_pemimpin 06:15 pindah ke PAIDBOT JCiV… (mati sejak 04:45) karena MC basinya tertinggi; kartu MANIFEST 04:43 tertulis 62k padahal ±200k.
Perbaikan e3e90ef (deploy 07:2x): mcap = market_cap ?? harga × circulating_supply (cadangan total_supply) di gmgnOpen.ts `mcDariHarga`. Diverifikasi: JCiV 2.650, MANIFEST 6,88 jt vs DexScreener 6,70 jt.
Fakta PAIDBOT: JCiV lahir 04:35, puncak 257k dalam 5 mnt, 15k pada 04:45 (pump 10 menit); klaster terdeteksi 04:38, kartu narasi pertama 04:53 = sesudah kedua token jatuh. Riset X 05:12 benar menemukan JCiV sebagai token yang ramai.
**How to apply:** angka MC di kartu/analisis wajib dari harga segar × suplai; curigai kolom mc "saat deteksi". Narasi yang pump < 15 menit tidak bisa ditangkap kartu narasi (jeda deteksi→kartu ±15 mnt). Terkait [[manifest-94x-narasi]], [[gmgn-token-info-fakta]].
