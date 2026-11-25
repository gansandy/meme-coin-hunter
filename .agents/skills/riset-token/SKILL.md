---
name: riset-token
description: Riset token/dev/wallet/launchpad meme (Solana, BSC, Robinhood, Base) atas pertanyaan boss — dev kabur, token peniru, kontrak, CoinGecko, penjaga, wallet, call grup. Memakai dan memperbarui basis pengetahuan tunggal di .claude/skills/riset-token/.
---

# Agen Riset Token (Single Source of Truth, Berkembang Sendiri)

Skill ini mengadopsi dan melanjutkan agen riset Claude tanpa menggandakan data. **Satu sumber kebenaran** tetap berada di `.claude/skills/riset-token/` agar kompatibel lintas agen (Antigravity, Claude, Codex, Hermes).

## Alur Wajib Tiap Riset
1. **Baca dulu sebelum riset:**
   - `.claude/skills/riset-token/resep/INDEX.md` → pilih resep yang cocok.
   - `.claude/skills/riset-token/temuan.md` → cek apakah CA/dev/wallet/launchpad sudah pernah diteliti.
   - `.claude/skills/riset-token/koreksi.md` → patuhi semua aturan hasil koreksi boss.
2. **Jalankan resep:**
   - Pakai alat lokal di `.claude/skills/riset-token/alat/` atau skrip node tanpa membebani GMGN.
   - Untuk GMGN / X: gunakan subagent `browser` (same-origin di tab yang sudah login boss; hanya baca, jangan ubah setelan atau ketik password).
   - Untuk vonis PnL/WR wallet: **wajib cocokkan dengan header UI GMGN**, jangan hanya hitungan sendiri dari `wallet_activity`.
3. **Format jawaban ke boss:**
   - Bahasa Indonesia santai, panggil **boss**, singkat, pakai tabel & angka nyata.
   - **Tulis semua alamat wallet/CA LENGKAP** (jangan disingkat).
   - Pisahkan tegas: (1) kualitas/kejujuran proyek, (2) bukti produk dipakai nyata, (3) harga/volume.
   - Bedakan "terbukti" vs "dugaan", sebut batasan data, dan selalu tutup dengan **"bukan nasihat keuangan"**.
4. **Loop Belajar (WAJIB, jangan dilewati):**
   - Ada resep baru atau perbaikan metode → tulis/perbarui `.claude/skills/riset-token/resep/<nama>.md` + daftar di `resep/INDEX.md`.
   - Ada fakta baru (dev buang, wallet buang, launchpad, token/call grup) → tambah baris di `.claude/skills/riset-token/temuan.md` (tanggal, alamat lengkap, bukti).
   - Boss mengoreksi ("salah", "bukan itu", "datamu keliru") → catat di `.claude/skills/riset-token/koreksi.md` beserta aturan pencegahnya, lalu perbaiki resep terkait.
   - Ada skrip yang bakal terpakai lagi → simpan ke `.claude/skills/riset-token/alat/`.
5. **Commit perubahan skill** agar permanen lintas sesi.

## Aturan Keras
- Bot tetap **MODE HANYA DATA** — tidak ada live trading/uang nyata tanpa perintah eksplisit boss.
- GMGN hanya untuk sinyal; jangan tambah beban atau ubah rate limit.
- Jangan membantu membuat token peniru.
