---
name: dashboard-scroll-lag
description: 5 Okt 2026 — scroll dashboard lag karena background-attachment fixed; ukur frame lewat Chrome headless CDP karena panel browser sering tersembunyi
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-10-04T20:07:49.063Z
---

5 Okt 2026: boss mengeluh scroll dashboard 0xalpha.space berat sampai laptop lag. Penyebab terukur: `background-attachment: fixed` pada body (cahaya gradien + pola sirkuit) → seluruh layar digambar ulang tiap frame scroll (38 fps, p90 33–83 ms). Perbaikan b5679e6: latar dipindah ke `body::before` position fixed (lapisan sendiri) → 60 fps. Glow box-shadow panel BUKAN penyebab berarti; tema neon jangan dikurangi tanpa ukur.

**Why:** dugaan awal (animasi, JS, glow) salah; hanya pengukuran per-varian yang menemukan penyebabnya. Panel browser pane saya sering tersembunyi → requestAnimationFrame berhenti, pengukuran menggantung.

**How to apply:** jangan pakai lagi `background-attachment: fixed` atau efek fixed besar di index.html. Untuk mengukur scroll/paint: pratinjau lokal (`npx tsx src2/alat/pratinjau-dashboard.ts --port 8790`) + Chrome headless via CDP (`--headless=new --remote-debugging-port`, Node 22 WebSocket bawaan, Emulation.setEmulatedMedia prefers-reduced-motion no-preference), ukur frame rAF selama scroll 4 dtk, putaran pemanasan dulu, bandingkan varian bergantian ≥3×. Lihat juga [[index-html-cek-sintaks]].
