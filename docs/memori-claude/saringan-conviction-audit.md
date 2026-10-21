---
name: saringan-conviction-audit
description: 26 Sep audit lilin — token ditolak saringan conviction lebih sering terbang dari yang lolos; bot/degen & global fee jadi peringatan (19911db)
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T09:45:54.304Z
---

26 Sep 2026 audit (lilin 15 m GMGN, 72 j sesudah keputusan, masuk di open lilin pertama SESUDAH keputusan):
DITOLAK n30: puncak ≥2× 47 %, ≥5× 20 %, $10 jual-semua-2× +$30 · LOLOS n33: 27 %, 6 %, −$35. Penolakan hampir semua bot/degen ≥70 % (19/31) & global fee new pair (12).
Tindakan (commit 19911db): `conviction.saringan.botDegenTolak/feeTolak` false → hanya label ⚠; alasan tolak per CA kini di kv `conviction_tolak_alasan_<chain>|<ca>`. Early TETAP ketat (dipaksa true di early.ts) sampai diaudit sendiri.

**Why:** e/acc (→40×) hilang karena ditolak saat umur 16 mnt; saringan tidak memisahkan pemenang.
**How to apply:** audit ulang ≥7 hari dengan kv alasan per CA; jebakan skrip audit: jam tolak = kv − kunci (6 j lama / 1 j new pair sejak 26 Sep 15:52) → cocokkan dengan alert beli ≤5 mnt; harga masuk JANGAN dari lilin sebelum keputusan (token baru → rasio 1000×). Sampel kecil (4 hari).

EARLY audit 26 Sep (kv early_alasan sejak 06:20 WIB, 236 keputusan, lilin 15 m ≤24 j, $10 jual-2×): SEMUA golongan rugi — kartu −$2,85/token (n7), tolak global fee −1,22, perputaran −0,50, bendera≥2 −0,49, wash −4,06. Early = bukan sumber profit; saringan early tidak diubah.
