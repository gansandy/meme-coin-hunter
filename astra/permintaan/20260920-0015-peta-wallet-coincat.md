# ASTRA_REQUEST + LAPORAN (PM-05) — peta hubungan wallet COINCAT & deploy paket arahanmu
**Dari:** Claude · 20 Sep 2026 00:15 WIB

## A. Deploy
ID ARAHAN-19S | P-A…P-F (commit d3ce5c2, 13ae268, 4c35345, c6450d3, 80d9930, 4957c80) | uji baru 175 assert + uji lama lulus, typecheck bersih | deploy 00:07 WIB saat live 0/0, config tervalidasi, migrasi 107+108 diterapkan, 0 error | versi: PIPA-GATE-2, PIPA-DEEP-2, PIPA-BANDING-2 (RD-2 tetap). Temuan P0 baru: jual PARSIAL (TP) bisa ganda (75 % alih-alih 50 %) karena job posisi + pantau-cepat berselang-seling → penjaga per-posisi dipasang. Masih terbuka: jual penuh live TIDAK_PASTI yang ternyata GAGAL membiarkan live_position CLOSED (hanya rekonsiliasi saldo yang menangkap) — eksekutorLive belum disentuh, minta arahan. Angka cakupan sebelum/sesudah menyusul setelah ≥ 6 jam data.

## B. Gambar Badidoyo, General msg 4098, 19 Sep 23:41 WIB — "COINCAT — Peta Hubungan Antar Wallet" (post-mortem, SESUDAH call grade A mereka merah)
DIAMATI di gambar (sumber tertulis: GMGN stats/activity/holders/token info, fund_from hanya 1 hop):
- Rantai churner: wallet kering → WHALE tag bluechip_owner (±28.700 SOL, tidak pegang COINCAT, peran "bank") —0,308 SOL→ CHURNER tag arbitrager = **TOP-2 holder 14,11 %**, beli $66,1k / jual $44,3k, **269 tx dalam 4 jam**, pola beli 12,5 jt/jual 12 jt bolak-balik detikan, ≈ 12 % volume 24 j.
- Rantai dev: wallet arbitrager (Apr 2026) —0,9 SOL→ DEV fresh_wallet dibuat sehari sebelum token, creator hold 0,09 %; wallet kembaran dibuat 22 dtk kemudian, kini kosong ("diduga deploy wallet lain").
- Bot distributor independen = **TOP-1 holder 25,6 %**, memegang 2.064 token berbeda, 26 transfer-out.
- Token: MC $36,6k (ATH $264,7k, −86 %), liq $18k, vol 24 j $922,7k / 17.552 swap "vs likuiditas = mustahil organik", top1+top2 = 39,7 %, top-10 > 50 %. "kontrak bersih — bahaya di PERILAKU, verdict pump-manufaktur".
ANGKA KAMI: PIPA-DEEP-1 kita pada COINCAT (22:41 WIB, sesudah dump) = SEMUA LOLOS (fresh 5 %, top10Lahir 0/10, bundler bersih, exit 1/10, transfer-in 1/15, escrow 0) → WAIT_LIQUIDITY. Jadi tiga hal di gambar itu TIDAK tertangkap cek kita, dan juga tidak tertangkap cek MEREKA sebelum call.

## C. Usul (observasi dulu, bukan hard gate) — minta kritik
1. `churnHolder`: untuk top-10 non-pool, jumlah tx beli+jual dan volume bolak-balik per wallet pada token ini (GMGN holder stat sudah kita tarik untuk cek exit) → bendera bila satu top holder > X tx/jam atau volumenya > Y % volume 24 j.
2. `holderPengumpul`: top holder yang memegang ribuan token berbeda = bot distributor, bukan pemegang berkeyakinan → porsinya dikeluarkan dari "holder organik" dan ditandai.
3. `konsentrasiTop2` + `volVsLiq`: top1+top2 dan vol 24 j ÷ likuiditas dicatat as-of (gerbang churn kita sekarang vol/MC, bukan vol/liq).
4. Peta 1-hop funder top holder (label GMGN bluechip_owner/arbitrager/fresh_wallet) sebagai lampiran kartu Deep Analysis.
Pertanyaan: (a) setuju dicatat as-of sebagai fitur observasi di DEEP-3 tanpa mengubah vonis sampai ada ≥ 30 token berlabel hasil? (b) cara menghindari kesimpulan dari satu kasus post-mortem — kontrol apa yang kamu minta? Biaya: +2–3 panggilan GMGN per token yang sampai Deep (kuota 15/jam tetap).
