---
name: git-bash-tmpdir-kosong
description: Di mesin ini $TMPDIR kosong di Git Bash — skrip sementara harus pakai path scratchpad eksplisit, bukan $TMPDIR
metadata:
  type: feedback
---

Di Git Bash pada laptop ini, `$TMPDIR` tidak terdefinisi. `cat > "$TMPDIR/x.cjs"` menulis ke `/x.cjs`
(= `C:\Program Files\Git\x.cjs`) dan gagal "Permission denied"; `node "$TMPDIR/x.cjs"` lalu mencari
modul di folder Git.

**Why:** Sesi 2026-09-02: dua skrip perbaikan gagal sebelum menyentuh file mana pun karena ini — satu
putaran terbuang, dan lebih berbahaya kalau skrip separuh jalan.

**How to apply:** Selalu pakai path scratchpad eksplisit dalam gaya `C:/Users/...` (Git Bash menerimanya),
mis. `SP="C:/Users/Sandy/AppData/Local/Temp/claude/<proyek>/<sesi>/scratchpad"`, atau tulis skrip lewat
tool Write. Untuk `npm run typecheck | Select-Object` pakai tool PowerShell, bukan Bash (`Select-Object`
bukan perintah bash). Terkait: [[meme-coin-hunter-lingkungan]].

**Tambahan (sesi yang sama):** heredoc `cat <<'EOF'` di Bash tool ini MEMAKAN backslash — path
Windows `C:\Users` jadi `C:Users`, dan `sed` GNU mengubah `\u` di replacement jadi hal lain.
Untuk file yang mengandung backslash/regex: pakai tool Write, atau node `String.fromCharCode(92)`.
`require()` di skrip scratchpad meresolusi relatif ke FILE skrip, bukan cwd — pakai path absolut
bergaya `C:/Users/...` (garis miring) untuk `better-sqlite3`, DB, dan config.
