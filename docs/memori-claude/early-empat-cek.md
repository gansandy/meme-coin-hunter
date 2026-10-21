---
name: early-empat-cek
description: "26 Sep — 4 cek entry di ⚡ EARLY (fee ≥MC/10, liq ≥$40K + umur ≥30 mnt, bukan copycat + distribusi bersih, hammer+volume di zona) + daftar pantau; commit a66d312"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T13:57:05.808Z
---

26 Sep 2026 pemilik meneruskan aturan: "1) fee sesuai (MC/10) & terverifikasi, 2) likuiditas ≥$40K + umur ≥30 menit, 3) bukan copycat / distributor sehat, 4) konfirmasi hammer + volume di zona entry. Kalau ada yang gagal → jangan entry" + "jangan sampai server lemot".
Terpasang (commit a66d312, belajar/earlyEntry.ts, config early.entry): fee SOL-setara ≥ MC USD ÷ 10.000 (total_fee GMGN; EVM dikonversi harga native/SOL; tak terbaca = gagal tetap); copycat = DexScreener search (simbol/nama sama, lebih tua, MC ≥2×; cache 30 mnt; galat → dicek ulang saat refresh); distribusi = nilaiHolderNewPair label "bersih"; cek 4 = lilinE2Ok BDY (zona 5–20 % bawah MC pemicu, hammer ≥2× sumbu, volume ≥1,5× rata 20 lilin 1 m), batal bila tutup < 0,8× acuan. Kartu early memuat blok "4 CEK ENTRY" + 🚫 JANGAN ENTRY / 👀 dipantau; job `early-entry` 60 dtk (sudah di hanyaData.jobIzin server) → kartu "⚡ EARLY · ENTRY ✅" + buku_call caller 'early-entry'.

**Why:** early (masuk di call pertama) rugi di semua golongan (audit 26 Sep, [[saringan-conviction-audit]]); aturan pemilik = tunggu konfirmasi.
**How to apply:** nilai hasil buku_call caller 'early-entry' sesudah ±20 kartu; beban: ≤10 token × 1 panggilan GMGN/menit.
