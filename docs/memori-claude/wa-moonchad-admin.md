---
name: wa-moonchad-admin
description: Admin WA Moonchad yang dipakai uji kertas bernama "noid" (bukan noin) + hiieell; nomor WA noid hanya di config server
metadata:
  type: project
---

24 Sep 2026 pemilik mengoreksi: admin grup WA Moonchad = **noid** (bukan "noin") dan Hiieell. Sejak 23 Sep penyaring "noin" membuang
pesan noid → paper wa_noin 0 posisi. Perbaikan 04:41: `ujiKertas.grup[wa_noin].pengirim` += "noid" + nomor WA noid (dari pemilik,
disimpan HANYA di config server, jangan ditulis ke repo/dokumen); klienWa mencocokkan nama ATAU nomor/JID peserta, membuka pesan
sementara/view-once, dan mencatat hitungan per jam + nama admin yang tidak cocok (tanpa isi pesan anggota).

**Why:** privasi anggota grup; hanya pesan admin untuk uji kertas yang boleh disimpan.
**How to apply:** kalau wa_noin masih kosong, cek log "WhatsApp 1 jam:" sebelum menyimpulkan admin tidak posting.

**Riwayat (24 Sep 06:05):** permintaan riwayat on-demand WA (fetchMessageHistory, kv `wa_riwayat_minta`) tidak dijawab HP 3× (ms & detik)
→ pemilik mengirim EKSPOR chat (.zip) ke grup GanCrypto; diunduh lewat kv `riset_riwayat_minta` {chat:"grupPipa", unduh:true} ke
server `data/riset/1895-WhatsApp_Chat_with_Moonchad_Degen…zip`. Format tanggal ekspor = **M/D/YY** (WA_MD=1 di scratchpad wa-ekspor.cjs),
jam WIB, resolusi menit. Isi 21–24 Sep: noid 73 pesan ber-CA (69 CA Solana, format "CA + MC"), hiieell 0 CA; admin lain: B. W Napitupulu,
Lily (belum diuji — tanya pemilik). Teks hasil ekstrak dihapus dari /tmp; hanya daftar CA noid yang dipakai.
