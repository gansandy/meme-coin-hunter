---
name: topik-riset-call-kol
description: 27 Sep — call Jewawut & trader pilihan boss → kartu 📣 CALL di topik riset (Med n Big MC); Nitter mati sejak 18 Sep, X dibaca agen browser riset-call-kol
metadata:
  type: project
---

27 Sep 2026 boss: "jewawut dan trader2 pilihanku masuk ke topik riset (Med n Big MC)". Temuan: kol_call terakhir 18 Sep — semua instance Nitter 403/451/0 item, dan job kol-call ikut mati di MODE HANYA DATA (23 Sep). Call Jewawut 24 Sep (MUSEBOOK/PAIR/ORBIO, Robinhood/Pons, zona MC + DCA 10/20/70) hanya tercatat di tangga_kol, tanpa kartu.
Dipasang (commit 7ab97d8): topik pipa `riset` (/pasang riset di topik itu; alias medbigmc), kolCall.nitter=false, kolCall.topik="riset", kirimLewatAkun += riset, jobIzin += kol-call. Tugas terjadwal `riset-call-kol` (:08/:28/:48) membaca x.com/<handle> via browser → `src2/alat/kol-call-masuk.ts masuk` → kv kol_call_masuk_* → job kol-call (5 mnt) → kartu.
**Why:** bot tidak bisa membaca X; hanya browser ber-login yang bisa.
**How to apply:** tambah handle ke config SERVER kolCall.handle saat boss menyebut trader pilihannya (baru lordjewawut). Topik riset terpasang 27 Sep 07:17 (grupPipa.topik.riset = 7185). Terkait [[live-tj-jewawut]], [[manifest-94x-narasi]].

27 Sep 19:5x (boss "kamu yang putuskan"): kolCall.handle server = lordjewawut, unipcs, 0xcryptosaiyan, bjornxbt, itszerocap, afoolone (dari handle wajib di [[metode-trading-pemilik]]; 'Hands' dilewati karena ambigu). Boss boleh koreksi.

28 Sep 02:55 WIB: di X, @unipcs & @afoolone "account doesn't exist" (saran X: @theunipcs), @0xCryptoSaiyan tab Posts kosong, @itszerocap terakhir posting Mar 2025 — daftar handle perlu dibetulkan boss/sesi utama.
