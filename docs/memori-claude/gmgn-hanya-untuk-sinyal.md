---
name: gmgn-hanya-untuk-sinyal
description: 5 Okt 2026 aturan boss — kuota GMGN OpenAPI untuk SINYAL saja; fitur tambahan (performa, statistik, backfill) jangan pakai GMGN & jangan ubah rate limit
metadata:
  type: feedback
---

Boss 5 Okt 2026: "sebaiknya dipindah jangan ke gmgn, karena kita butuh untuk signal.. performa jangan ganggu dan mengubah system rate limit".
Kejadian: isi balik performa sinyal (lilin GMGN 5m, 6 token/30 dtk) menambah beban saat GMGN sudah sering RATE_LIMIT_BANNED (blokir hampir tiap
jam sejak dini hari); jawaban kosong saat diblokir sempat tercatat "tanpa_data". Isi balik dihapus (commit f5aca8c); performa = DexScreener saja.

**Why:** GMGN OpenAPI berbagi satu kuota dengan jalur sinyal (fundamental, narasi, cek, early); blokir host memukul SEMUA job.
**How to apply:** fitur non-sinyal pakai DexScreener / data DB sendiri / GeckoTerminal hemat; jangan tambah panggilan GMGN massal; jangan sentuh
pengaturan rate limit (util/http.ts). Diagnosa di server pun hemat GMGN. Lihat [[performa-sinyal]], [[server-satu-core]].
