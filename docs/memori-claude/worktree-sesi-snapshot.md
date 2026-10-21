---
name: worktree-sesi-snapshot
description: Sesi worktree tidak melihat pekerjaan belum-commit di checkout utama; agen lain sering mengedit main bersamaan — pola snapshot WIP + patch + apply --check
metadata: 
  node_type: memory
  type: project
  originSessionId: 0fcef975-f7fc-4e6e-9384-b26c13e780ff
  modified: 2026-09-17T16:38:09.805Z
---

Sesi Claude yang dibuka sebagai worktree (`.claude/worktrees/<nama>`) hanya berisi commit terakhir; berkas
yang masih belum di-commit di `C:\Users\Sandy\Meme Coin Hunter` (sering: hasil beberapa agen paralel pada malam
yang sama) TIDAK ada di worktree, dan worktree tidak punya `node_modules`.

**Why:** 17 Sep 2026 tugas penggabungan `arusBin` menunjuk berkas yang hanya ada sebagai untracked di main;
sementara dikerjakan, agen TS & agen fidelity terus menyentuh `keputusan/arusBin.ts`, `uji-ts.ts`, `absorpsi.ts`.

**How to apply:** (1) salin semua berkas `git -C main status --porcelain` ke worktree, commit sebagai "WIP snapshot"
supaya diff pekerjaan sendiri bersih; (2) `New-Item -ItemType Junction node_modules → main\node_modules` (jangan
`Remove-Item -Recurse` pada junction); (3) hindari mengedit berkas yang mtime-nya masih bergerak — pakai adaptor/
lapisan yang tidak menyentuhnya; (4) di akhir: `git diff > patch`, cmp berkas yang disentuh vs main, lalu
`git -C main apply --check` sebelum `apply`; jalankan tsc/uji di main lewat `-p main/tsconfig.json` dan
`npx tsx main/src2/alat/...` tanpa cd. Terkait: [[server-satu-core]] (jangan restart bot dari sini).
