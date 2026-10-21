---
name: migrasi-pra-uji
description: "24 Sep — migrasi DROP/rebuild tabel yang dirujuk FK membuat bot crash-loop di server; wajib pra-uji migrasi pada struktur asli + sampel data (DB memori), jangan salin hunter.db yang sedang jalan"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-24T16:02:14.945Z
---

**Kejadian 24 Sep 22:43–22:49:**
- Migrasi 138 versi pertama membangun ulang katalis_klaster (DROP TABLE + rename).
- Di server gagal "FOREIGN KEY constraint failed", karena katalis_token dan katalis_kartu_log merujuk tabel itu dan berisi data (foreign_keys = ON). Bot restart berulang ±6 mnt.
- Di laptop lolos karena tabel anak kosong.
- Perbaikan: migrasi hanya `ALTER TABLE … ADD COLUMN` + indeks.

**Why:** uji lokal tidak mewakili data server. Menyalin data/hunter.db yang sedang dipakai (tanpa WAL) menghasilkan salinan SQLITE_CORRUPT. Server 1 core, DB besar; backup penuh berat.

**How to apply:**
- Hindari DROP/rebuild tabel yang punya anak FK; pakai ADD COLUMN.
- Sebelum deploy migrasi baru, jalankan pra-uji skrip scratchpad `ujimig.cjs` di server:
  - salin CREATE tabel terkait dari sqlite_master + sampel baris ke DB memori dengan foreign_keys ON;
  - jalankan SQL migrasi (buang komentar dulu, baru pisah `;`);
  - batalkan deploy bila gagal.
- Pola ini sudah ada di scratchpad pasang31.sh.
- Setelah restart, cek `systemctl show -p NRestarts` dan log "Gagal start".
- Terkait [[server-satu-core]].
