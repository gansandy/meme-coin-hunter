---
name: katalis-jirachi
description: "24 Sep — detektor katalis + arm np_katalis; JIRACHI: pemimpin klaster di MC $21K → 40×, np_bayang otomatis menang, riset manual terlambat; riset kini = cari alasan KELUAR"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-24T12:25:27.282Z
---

**Kasus JIRACHI (24 Sep):**
- Klaster token bernama sama terdeteksi 17:42. Pemimpinnya HMD6LV9… (asli, 140 holder) di MC $21,6K.
- Arm np_bayang masuk otomatis 17:46 dan mencapai puncak 40×; $5 jadi ±$84.
- corleonefnf baru membeli di $473–791K. Riset manual menilai di $770K, jadi hanya LIMIT.

**Paper 24 Sep 18:40:**
- np_bayang: 41 posisi, 22 % menang, +$55 (+27 %) kotor; tanpa terbaik −$24.
- np_riset: 6 posisi, −33 %; semua puncaknya 1,0–1,1×, artinya masuk terlambat.

**Keputusan direktur:**
- Masuk kecil otomatis (np_bayang, np_katalis).
- Riset 15 mnt = mencari JEBAKAN/alasan KELUAR (metode Shinra, docs/riset/metode-trader/shinra-24sep.md), bukan syarat masuk.

**Bug v1 detektor (diperbaiki ±19:30, v2):**
- Klaster ganda per simbol → banjir kartu.
- Pemimpin dipilih dengan laju holder → tiruan kecil mengalahkan token asli besar.
- Simbol umum (USD) ikut.
- v2: satu klaster aktif per kunci selama 6 jam, pemimpin = holder terbanyak, kartu terbatas. Posisi v1 dipisah di laporan.

**Why:** pemilik: "cari yang mau naik, kita ngikut"; data menunjukkan profit dari segelintir runner yang dimasuki dini dan dibiarkan jalan.
**How to apply:** nilai np_katalis vs np_bayang vs conviction setelah ≥ 30 posisi per arm; laporkan dengan dan tanpa posisi terbaik. Terkait [[riset-new-pair-30mnt]], [[pm-inisiatif-katalis]].

27 Sep (commit 6acb9ac): celah — detektor narasi meledak hanya menangkap banyak token BARU; pemimpin LAMA yang bangkit karena tweet tokoh (KARDASHEV +45 %/1 j sesudah Elon mengutip "Kardashev") tanpa kartu. Dipasang belajar/pemimpinBangkit.ts (menumpang job narasi-meledak, tiap 10 mnt): pemimpin+2 terbesar klaster katalis 7 hari (±835 token, 28 panggilan DexScreener, ±4 dtk), syarat pair ≥6 j, +≥30 %/1 j, vol 1 j ≥$20k & ≥2× rata-rata, likuiditas ≥$20k, MC ≥$100k → kartu 🔁 PEMIMPIN NARASI BANGKIT (maks 4/jam) + antre riset X.
