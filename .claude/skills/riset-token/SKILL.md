---
name: riset-token
description: Riset token/dev/wallet/launchpad meme (Solana, BSC, Robinhood, Base) atas pertanyaan boss — dev kabur, token peniru, kontrak, CoinGecko, penjaga, wallet. Pakai setiap boss bertanya "cek token/CA/dev/kontrak/launchpad ini". Skill ini BERKEMBANG: wajib diperbarui sesudah tiap riset.
---

# Agen riset token (berkembang sendiri)

Tujuan: setiap pertanyaan boss dijawab dengan resep yang makin tajam. Otak = Claude (sesi ini);
format SKILL.md + resep + alat sengaja dibuat portabel ke Hermes Agent / API lain nanti.

## Alur wajib
1. **Baca dulu** `resep/INDEX.md` → pilih resep yang cocok. Cek `temuan.md` (dev/wallet/launchpad yang sudah dikenal) untuk alamat di pertanyaan.
2. Jalankan resep. Alat siap pakai di `alat/` (node, tanpa GMGN). GMGN hanya lewat browser login (same-origin) — lihat `resep/gmgn-browser.md`.
3. Jawab boss: bahasa Indonesia, tabel, angka nyata, **alamat lengkap**, sebut batasan data, "bukan nasihat keuangan".
4. **Belajar (jangan dilewati):**
   - Resep baru/berubah → tulis/perbarui file di `resep/` + baris di `resep/INDEX.md`.
   - Fakta baru (dev nakal, wallet buang, launchpad, pabrik kontrak) → tambah baris di `temuan.md` (tanggal, alamat lengkap, bukti).
   - Boss mengoreksi ("salah", "bukan itu") → tulis di `koreksi.md` dengan aturan pencegahnya; resep terkait diperbaiki.
   - Alat sekali pakai yang berguna lagi → simpan ke `alat/`.
5. Commit perubahan skill (`git add .claude/skills/riset-token`).

## Aturan keras (dari AGENTS.md)
- Hanya data; tidak trading, tidak kunci privat, tidak ubah setelan GMGN; GMGN tanpa beban tambahan berat.
- Sebut wallet hanya bila terbukti transaksi. Bedakan "terbukti" vs "dugaan".
- Jangan membantu membuat token peniru (nama/akun X orang lain).
