---
name: meta-klaim-fee
description: 27 Sep — meta "fee dikirim ke tokoh X, klaim = endorse → pump" (Ethan): BAGS punya API claim-events + handle→wallet (butuh API key dev.bags.fm dari boss); pump.fun/UsePaid belum terverifikasi
metadata:
  type: reference
---

Riset agen 27 Sep 23:5x (belum diverifikasi sendiri):
- BAGS (bags.fm): fee 1 % volume bisa dibagi ke handle X mana pun. Program `BAGSB9TpGrZxQbEsrEznv5jXXdwyP6AXerN8aVRiAmcv` (di atas Meteora DBC). API resmi docs.bags.fm (header `x-api-key`, kunci dari dev.bags.fm): `GET /fee-share/token/claim-events` (wallet, lamports, flag creator, signature, waktu), `fee-share/get-fee-share-wallet?provider=twitter&username=`, lifetime fees, creators. Bitquery Bags API TIDAK memuat klaim.
- pump.fun: Creator Fee Sharing sejak 9 Jan 2026 (≤10 wallet). UsePaid (PAID, X Money) mengklaim via `distribute_creator_fees` → `claim_social_fee_pda`, pantau `onProgramAccountChange` — klaim pihak ketiga, program ID resmi belum diverifikasi. Penyaluran X Money off-chain.
- Statistik "klaim → pump" tidak ada yang siap pakai; RALPH ATH ±$59 jt lalu −80–95 %.
**How to apply:** jalur termurah = BAGS claim-events + harga GMGN di sekitar waktu klaim (backtest dulu, paper, tanpa live). Membuat akun/API key = tindakan boss, bukan saya. Terkait [[manifest-94x-narasi]].

28 Sep 00:14 (f77ff81): pemantau UsePaid/X Money TERPASANG — usepaid.app/explore publik (±159 token, pump 155 / pons 4, handle penerima + MC + fee terkirim) tiap 5 mnt → tabel usepaid_token + kartu 💸 X MONEY (MC ≥ $50K, umur ≤ 6 j, maks 4/jam, topik conviction) + antre riset X. BAGS: di radar katalis 3 hari hanya ±47 token meteora_virtual_curve vs Pump.fun 9.267 → boss benar, BAGS tidak relevan sekarang; kunci API BAGS tidak diperlukan. Nilai kartu X MONEY dengan data usepaid_token + lilin sesudah 2–3 hari.
