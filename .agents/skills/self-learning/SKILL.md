---
name: self-learning
description: Loop belajar mandiri ala Hermes untuk seluruh proyek Meme Coin Hunter — mencatat pelajaran baru, mengubah pola kerja berulang menjadi skill permanen di .agents/skills/, memperbarui memori, dan mencegah kesalahan berulang.
---

# Loop Belajar Mandiri (Self-Evolving Agent)

Skill ini membuat agen Antigravity terus berkembang dari waktu ke waktu tanpa mengulang kesalahan yang sama, tanpa perlu memasang Hermes baru.

## Kapan Harus Dijalankan
Jalankan refleksi singkat **di akhir setiap tugas non-sepele** (riset token, backtest copy trade, perbaikan bug server, deploy, atau saat boss memberi koreksi/arahan baru).

## 4 Aksi Belajar Wajib

| Pemicu | Aksi Permanen | File Tujuan |
|---|---|---|
| **Boss mengoreksi** ("salah", "jangan begitu", "pakai cara ini") | Catat kesalahan + aturan pencegah agar tidak pernah terulang | `.claude/skills/riset-token/koreksi.md` (bila terkait riset/trading) atau `AGENTS.md` (bila aturan umum proyek) |
| **Pola kerja berhasil & bakal diulang ≥2×** | Bungkus menjadi skill baru (prosedur langkah demi langkah + batasannya) | `.agents/skills/<nama-kebab-case>/SKILL.md` |
| **Fakta/entitas baru terbukti** (wallet, dev, launchpad, hasil uji) | Simpan dengan tanggal, alamat lengkap, dan bukti | `.claude/skills/riset-token/temuan.md` atau `docs/riset/<topik>.md` |
| **Deploy / perubahan status server / keputusan boss** | Perbarui status terkini agar sesi berikutnya langsung nyambung | `docs/SERAH-TERIMA.md` (lalu commit + push bila diminta/deploy) |

## Aturan Kualitas Memori & Skill
1. **Satu sumber kebenaran:** Jangan duplikasi data yang sama di banyak file. Kalau sudah ada di `.claude/skills/riset-token/`, rujuk ke sana.
2. **Ringkas & operasional:** Tulis aturan dalam bentuk perintah jelas ("lakukan X", "jangan Y karena Z"), bukan cerita panjang.
3. **Verifikasi sebelum mencatat:** Jangan pernah mencatat hasil sebagai "terbukti" sebelum diverifikasi (uji unit, cek log server, atau cocokkan UI GMGN).
4. **Otomatisasi tugas rutin:** Bila sebuah pengecekan perlu dilakukan berkala (harian/mingguan), tawarkan atau buatkan scheduled automation (`/automation`) dengan izin minimal yang terverifikasi.
