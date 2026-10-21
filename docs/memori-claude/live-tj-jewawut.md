---
name: live-tj-jewawut
description: "25 Sep 19:39 — jalur live tangga Jewawut (varian TJ) terpasang di server, SAKLAR MATI; cara menyalakan & dasar buktinya (level Jewawut bertahan 3/4)"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-25T12:40:22.762Z
---

Commit 2224a44 live TJ (25 Sep, migrasi 148 tangga_live). src2/dagang/liveTj.ts: level paper tangga_kol yang baru terisi (≤30 mnt)
dibeli porsi × tanggaLive.modalTjUsd ($20 → $2/$4/$14), anti-kejar MC > level×1,05 batal permanen, satu posisi per token, jual
semua 3× rata-rata tertimbang (2 tick), tanpa SL, hari-14 hanya notifikasi. Keluar manual: `tangga-kol.ts keluar <ca> --ya`.
Status: `tangga-kol.ts live` / baris 🪜 di /pm.

Menyalakan (hanya atas kata pemilik "nyalakan TJ"): tanggaLive.aktif=true; hanyaData.varianIzin += "TJ"; hanyaData.jobIzin +=
"live-tj" (+ "live" untuk cek ulang order); gmgnTrade.aktif=true & chains; saldo dompet GMGN terisi; Solana: eksekutorSolana
"jupiter-simulasi" dulu (kunci config/solana-kunci.json BELUM ada di server 25 Sep). Restart sekali, cek log "TIDAK didaftarkan".

**Why:** satu-satunya jalur dengan bukti MAJU per 25 Sep: level Jewawut bertahan 3/4 (OPTIMUS 3,5–2M → 3,4×, PAIR 5M → +24 %,
MUSEBOOK 15M → +18 %; ARGUS tembus tapi dia exit 20M). n kecil → modal kecil.
**How to apply:** pembacaan tweet Jewawut lewat tugas terjadwal (nitter diblokir). Risiko: minimum order GMGN $2 belum diverifikasi;
saringan top-10/likuiditas bisa menolak token $2–15M. Terkait [[pola-harga-gagal]], [[putuskan-sendiri]], [[mode-hanya-data]].

**KOREKSI 25 Sep 20:00 (docs/riset/metode-trader/level-manusia-25sep.md):** riwayat LENGKAP Jewawut 9 level Agu–Sep = −6 %/posisi,
3/9 bertahan (INDEX, VEX, ARGUS gagal); "3/4" terlalu dini (PAIR/MUSEBOOK belum 7 hari). Gabungan semua level manusia 0,0 % vs
limit mekanis 0,7× harga pesan +6,6 % / 0,5× +10,2 % / beli saat pesan −18,7 %. JANGAN sarankan menyalakan TJ; nilai ada pada
"token pilihan manusia + diskon", bukan angka level. Paper pengganti: grup manusia_badi_l07 (mrbadidoyo, limit 0,7×, jual 1,5×).

**KOREKSI FINAL 25 Sep 20:30 (pemilik benar; dua koreksi sebelumnya SALAH):** uji "level manusia" memakai jual 1,5× dalam 7 hari &
"level harus bertahan" — itu BUKAN cara Jewawut (akumulasi di level, tahan saat turun 40–60 %, tambah di dip, TP limit tinggi
berminggu-minggu). Jalur harga nyata (candle 4h): PONS 39M → dasar 0,44× → puncak 17,4× (kini 11,3×); INDEX 8,75M → 0,49× → 8,7×;
OPTIMUS 3M → 0,49× → 3,6×; VEX 3,25M → 0,39× → 2,3× (dia panen 1 Sep); ARGUS exit 20M untung ±30 % (kata pemilik). 5/5 untung.
Simulasi aturan TJ (10/20/70 di level, jual semua 3× rata-rata, tanpa SL): PONS/INDEX/OPTIMUS +200 %, VEX +10 %, ARGUS +47 % →
±+130 %/token sebelum biaya. TJ = jalur TERBAIK; menunggu pemilik isi saldo GMGN (Robinhood) & bilang "nyalakan TJ".
