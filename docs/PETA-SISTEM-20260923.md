# PETA SISTEM Meme Coin Hunter v2 — 23 Sep 2026
Tujuan: memetakan SEMUA yang sudah dibangun, lalu memutuskan PAKAI / GABUNG / BUANG sebelum alur disusun ulang (perintah pemilik 23 Sep).
Bahan: pembacaan kode (3 agen baca-saja), hasil paper 14 hari & live dari DB produksi (23 Sep 02:50 WIB), log server.
Status: USULAN. Putusan akhir = pemilik; kritik metode = Astra (PM).

## 0. Temuan darurat produksi (dicek 23 Sep 02:52 WIB)
- **Bot crash tiap pagi**: 20 Sep 07:01, 21 Sep 06:40 (kode 137 = dibunuh, kehabisan memori), 21 Sep 06:55, 22 Sep 06:09 (kode 134 = abort, kemungkinan heap JS habis). systemd menyalakan ulang otomatis. Pola jam 06–07 WIB → dugaan job harian berat. Penyebab pasti belum diperiksa.
- **Pipa berhenti menulis sejak ±22 Sep 06:00** (pipa_token/pipa_alpha 21 j, pipa_rd/pipa_kartu 19 j tanpa baris baru); job `pipa-banding` terus tercatat "sedang jalan" di log lag → dugaan macet. Grup GanCrypto praktis tidak menerima kartu baru ±1 hari.
- **Kolektor rh_swap basi 850+ menit** (arus Robinhood tidak terisi). arc_swap basi karena Arc memang dimatikan.
- Lag event loop masih 5–26 dtk.
- Kesimpulan: sebelum menata ulang apa pun, bot harus stabil lagi (P0).

## 1. Ukuran sistem
| Bagian | Jumlah |
|---|---|
| Job terjadwal di index.ts | ±105 |
| Varian posisi | ±35 (F, F4, F4b, F4R, F4S, F4Sb, F5, F5b, FF, FW, FWT, W, K, A, I, T, MK, MP, AB, AP, BD, BP, BPa, BPg, PA, TS, DL, SC, KW×7, WP, WE, R, RA, AW, AS, M, SW) |
| Tabel DB | 140 (token_snapshots 5,1 jt baris, rh_swap 2,8 jt, wallet_profil_snapshot 2,6 jt) |
| Perintah Telegram | 64 |
| Tab dashboard | 11 |
| Berkas src2/alat | 207 (109 uji, 41 backtest, 57 alat/riset) |
| Lapisan penilaian wallet | 6 (walletMemori, walletKonfirmasi, walletHebat, walletEmas, walletSmart, walletFitur) |

## 2. Bukti hasil
**Live (uang nyata, seluruh riwayat):** F4 Robinhood 56 posisi +$121,67 (4–12 Sep) · F4R Robinhood 28 posisi −$2,77 · F4 BSC 16 posisi −$3,31 · F5b BSC −$19,56 · W3 −$10,15 · TES −$4,42 · BP 1 beli GAGAL ($0). Total ≈ +$81.

**Paper 14 hari.** PERINGATAN: `docs/riset/rekon-paper.md` membuktikan tabel paper menggelembung dibanding simulasi biaya nyata. Angka ini hanya untuk peringkat relatif, bukan bukti profit.
- Positif besar: F4S Solana +$751 (113 posisi, menang 63 %), FF Solana +$519, F4R RH +$400, F4R Solana +$338, F4 Solana +$320, AB Solana +$218, F4Sb +$170, AP Solana +$143 (menang 26 %), KWB2/KWB RH +$112/+$88.
- Negatif: K RH −$379, SC40 Solana −$279, W BSC −$238, proposal mesin penilaian BSC −$190 / Solana −$64 / RH −$57, RA Arc −$155, AB RH −$151, W RH −$137, SC40 RH −$114, R RH −$94, FWT −$70, WE RH −$63, K BSC −$54, SC8 Solana −$50, F4A Arc −$49, F5b −$47, AW −$40, KWN/KWE −$26 sampai −$34.
- 5 hari terakhir: FF, F4S, F4, F4R, AB Solana tetap positif; F4b, Fb, F4 RH berbalik negatif.

**Riset (docs/riset):** hampir semua keluarga A–U, SW, K, MP, Q, stoch GAGAL uji kejujuran. AP gagal dibantah (bertahan). Kurva quote: biaya ≤ 1 % tidak tercapai dengan modal $40.

**Satu benang yang konsisten:** sinyal BELI NYATA trader/KOL terpilih di Solana (keluarga F4/FF/F4S) plus konfluensi/conviction. Pemilik juga melihat "conviction dari satu call" pernah profit.

## 3. Putusan usulan per kelompok

### A. PAKAI (inti)
| Komponen | Alasan |
|---|---|
| Pembaca Telegram akun (sesiPengguna) → copyfomo `kol_alert`, grup MEMEBADI (`sumberBadi`, intake baru) | sumber sinyal utama, murah |
| Keluarga F4/FF/F4S Solana (alertFomo, firstSignal, rencanaTp) + thesisKol konfluensi/conviction | satu-satunya benang positif konsisten; pernah untung live di RH |
| BP (mesinBp + badiPlan) | jalur live perintah pemilik; bukti eksekusi perlu diperbaiki |
| Eksekusi: eksekutor, eksekutorPaper, eksekutorLive, gmgnTrade, penjagaHarga, biaya, posisi, stopGmgn, solanaRpc | wajib |
| Data pasar: penemuan, refresh-panas/-watch, collectors (dexscreener, geckoterminal, gmgnOpen, goplus, gmgnRank), util/http | wajib |
| Keamanan token: skorRug, scamTransferIn, bundleSkor, support/ta (murni), cekToken (/cek) | dipakai semua jalur |
| Arus: rhSwap (RH), pipa/arusAkumulasi + arusRh | data arus yang benar |
| Pipa T0–T4 + Runner State + 6 topik GanCrypto | kerangka alur tunggal (setelah stabil) |

### B. GABUNG (banyak modul, satu fungsi)
| Jadi satu | Anggota sekarang | Catatan |
|---|---|---|
| Penilaian wallet baru: grade = hasil PENGIKUT, plus label HOLDER / FLIPPER / PRA-PUMP / INSIDER-CABAL / BUNDLER | walletMemori, walletKonfirmasi, walletHebat, walletEmas, walletSmart, walletFitur, validasiTrader, daftarHijau, edgeTrader | semua lapisan sekarang memakai PnL wallet SENDIRI; tidak ada yang mengukur hasil pengikut; walletEmas & walletSmart condong ke flipper; hanya walletFitur dan walletKonfirmasi yang benar as-of |
| Atensi/narasi satu sumber | pembacaAlpha, narasiAlpha, narasi, metaTema, tesisLedger, thesisKol (bagian narasi), kolCall, kolRoster, xSebut, leakMe, semesta30, dexTrending | satu tabel atensi per token, satu kartu |
| Runner / pasca-entry | runner/* (mesin F4R, akselerasi, skorMasuk runner, watchlist), runnerWatch, pipa RD/RS, mikroPosisi | dua mesin runner paralel → satu (pipa RD/RS) |
| Penulis plan/support | penulisRencana (PR-3), BD, TS, bagian plan mesinBp, dayPhase | satu penulis zona |
| Dashboard 11 tab → 4 | Utama, Posisi & Varian, Cek CA, Wallet (baru) | Keputusan, Early Call, Watchlist Runner, Mikro, KOL Fomo, Alpha, Kesehatan dilebur atau dibuang |

### C. BUANG (bukti negatif, mati, atau di luar fokus Solana + Robinhood)
| Komponen | Bukti |
|---|---|
| Seluruh Arc (arcRadar, arcSwap, arcTrader, arcInti, arcPasar, arcMikro, arcNama, arcPeluncur, arcSiap, arcPaper, arcSniper, arcKelasWallet, trenches-arc) | RA −$155, F4A −$49, AW −$40; sudah dimatikan |
| BSC (F5, F5b, F4 BSC, W BSC, K BSC, trenches-bsc, afeng A) | di luar fokus; live BSC negatif |
| Mesin penilaian lama + proposal (mesin/penilaian, keputusan/pipa, persona, kandidat, jalurC, konteks) | "proposal" negatif di semua chain; job berat |
| Varian W, K, WE, R, FWT, SC8/SC40, MK, MP, SW, M (mclaren), T (tweet), AS | paper negatif, riset GAGAL, atau sudah mati |
| saranAlpha (LLM), narasiSosial, guru, clawrenaFee, sumberChina, whobought, hoodIntel, leakMe, cepat (pantauWalletCepat), klanElit | LLM tidak lebih baik dari acak; 0 pemakai; mati; 0 pesan |
| src/ (v1), worktree lama di .claude/worktrees, 41 backtest + riset sekali pakai di src2/alat | tidak dipakai bot; hasil riset tetap di docs |
| ±60 perintah Telegram yang melayani modul di atas | ikut modulnya |

TUNGGU (jangan buang dulu): AP (paper +$143, lolos uji bantah), Kawanan KWB/KWB2 dan DIPLIQ DL38 (putusan 24–25 Sep).

## 4. Urutan kerja usulan
1. **P0 stabil:** cari penyebab crash pagi (memori), hidupkan lagi pipa dan rh_swap.
2. **Matikan kelompok C lewat config** (bisa dibalik), lalu ukur CPU, memori, lag. Hapus kode setelah 7 hari tanpa keluhan.
3. **Papan skor tunggal** untuk sumber sinyal yang tersisa: hasil bersih per peluang dengan latensi & biaya nyata, no-fill = 0, tanpa 3 terbaik.
4. **Penilaian wallet baru** (B baris 1) plus penanda dari luar: daftar follow akun GMGN, wallet dari grup/bot lain.
5. Susun ulang alur pipa hanya dari sumber yang menang di papan skor; dashboard 4 tab.
