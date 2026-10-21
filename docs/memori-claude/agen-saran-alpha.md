---
name: agen-saran-alpha
description: "Agen saran entry dari narasi grup alpha (10 Sep 2026 malam) — job 30 mnt, /saran, dashboard Utama & tab Alpha; kesehatan chat Telegram; Whale_AI_net & fomomultirobinhood tidak ada di akun user"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-10T16:46:57.917Z
---

User (10 Sep malam): "pembaca alpha kok ga keliatan, ga bersuara? narasi alphanya mana? … dijadikan narasi apa yang sedang
jalan dan digunakan untuk entry ke token apa — kamu bisa menyarankan entry token xxx karena narasi sesuai, thesis masuk".

Yang dibangun: `src2/belajar/saranAlpha.ts` (job `saran-alpha` tiap `saranAlpha.intervalMenit` 30): bahan deterministik
(tema narasi 24j vs 6j = momentum, kandidat dari watchlist SETUP+/sinyal conviction-konfluensi-runner/narasi ber-CA 6j/alert
KOL ≥2 handle; dibuang bila scam transfer-in, rugged, hard filter gagal, liq <$5k) → NVIDIA NIM (model pembacaAlpha, cadangan
lightning) → JSON narasi[status naik/stabil/turun] + saran ENTRY/PANTAU/HINDARI (hanya CA dari kandidat, ENTRY butuh ≥60) →
kv `agen_pembaca_saran`, tabel `saran_alpha` (migrasi 049), catatSinyal `saran-alpha:<aksi>` (hasil 1/6/24j), kartu ke chat
utama + penerima sinyal hanya bila ada CA baru (dedup 2 jam). Telegram `/saran`, `/saran ulang`. Dashboard: Utama bagian
"Narasi yang sedang jalan & saran entry" + tombol Jalankan; tab Alpha (kesehatan chat, konfluensi, tema, narasi, caller).
`narasiAlpha.ts`: narasi per CA untuk kartu runner-watch & tabel Utama. Tema dari chat umpan alert (copyfomo/fomomulti/
topfomoalerts) & label generik ("alert beli wallet fomo") TIDAK dihitung narasi (putaran pertama salah menganggapnya narasi).

Putaran pertama nyata: 17 dtk, 20 kandidat, ENTRY $Orus 75 % & $MANY 68 %, PANTAU $IQ, HINDARI $MOO/$FRIEND (caller sudah jual).

**Kesehatan sumber** (sesiPengguna.ts membaca getDialogs saat mulai → kv `sesi_chat_status`, log peringatan):
`@whale_ai_net` dan `@fomomultirobinhood` TIDAK ADA di dialog akun user (belum join / username salah) → tidak pernah terbaca.
`@elonalert`, `@elonvitalikalerts` ADA tapi belum pernah mengirim pesan ke dm_pantau (tweet.aktif=false, varian T tidur);
`@topfomoalerts` berhenti 9 Sep 06:56 UTC. Chat lain yang akun ikuti tapi tidak dikonfigurasi dicatat sekali di log
("tidak dipantau"), mis. @intelhoodvantis.

**How to apply:** saran = bahan keputusan, tidak membuka posisi; watchlist runner masih Robinhood saja sehingga narasi
Solana/BSC hanya lewat kandidat sinyal/narasi, bukan runner. Nilai kegunaan saran lewat papan sinyal sumber `saran-alpha:*`
sebelum dipercaya. Lihat [[mesin-runner-pra-entry]], [[state-lengket-distribusi]].
