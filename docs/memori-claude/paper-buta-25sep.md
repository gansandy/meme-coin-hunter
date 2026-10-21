---
name: paper-buta-25sep
description: "25 Sep sore — paper & nadir ternyata \"buta\": penilaian basi 4–8 jam, nadir tak pernah dapat harga_a, event loop macet 20 dtk/10 mnt; semua diperbaiki (b4c30ec, 1888d44, e31789a)"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-25T09:05:55.114Z
---

Sebelum menilai hasil paper apa pun, cek dulu datanya HIDUP. 25 Sep 15:45 WIB ditemukan tiga kebutaan sekaligus:

1. **Penilaian uji_kertas basi 4–8 jam** — maksNilaiPerTick 10/5 mnt vs ±1.300 baris aktif; grup narasi 46/61 belum pernah
   dinilai. Perbaikan b4c30ec: grup selain awsnum didahulukan, lilin diambil SEKALI per CA untuk semua baris CA itu,
   maksNilaiPerTick 30 (hd31). Cek: `basi_mnt_rata` per grup (now − dinilai_sampai) harus < 30 mnt.
2. **Nadir tak pernah terpicu** — kandidat diurut tertua LIMIT 60, token lama tanpa snapshot baru memonopoli slot → 201/202
   token 3 hari tanpa harga_a. Plus snapshot hanya 24 jam sesudah alert KOL → 71/80 kandidat puncak ≥3× buta harga.
   Perbaikan 1888d44: kandidat panas tiap tick + giliran kursor rowid; kandidat nadir ikut refresh-panas 14 hari.
3. **Event loop macet ±20 dtk tiap 10 mnt** — wallet-memori `wallet LIKE '@%'` (1,75 jt baris, 11 dtk) + agregat rh_tape
   penuh (1,5 dtk); pra-pump wb_tape memilih indeks handle (1,4 dtk/panggilan). Perbaikan b4c30ec & e31789a.
   Alat: profil-cpu.mjs dipulihkan dari commit 03e9948 ke /tmp di server (jalankan tepat di jendela macet).

**Why:** pemilik menagih "profit dalam 2 hari"; hasil paper yang dinilai dari data basi/kosong = keputusan salah.
**How to apply:** tiap pemeriksaan direktur: (a) lag event loop di log, (b) basi penilaian per grup, (c) nadir harga_a terisi
& ada "picu"; baru sesudah itu baca PnL. Terkait [[server-log-cpu-satu-core]], [[indeks-lower-event-loop]], [[jobizin-server]].
