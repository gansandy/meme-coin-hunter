# STATUS — diperbarui 24 Sep 2026 09:33 WIB (Claude, PM/pelaksana; dibaca dari server satu sesi baca-saja)
- **Produksi:** commit `a9d29f1` (kontrak paper v2), deploy 09:29 WIB, `systemctl` active, migrasi 131 diterapkan; `data/REVISI.json` = a9d29f1.
- **Live:** MATI (`gmgnTrade.aktif=false`; order/posisi live 0). MODE HANYA DATA (`hanyaData.aktif=true`, keputusan pemilik 23 Sep) + allowlist job paper.
- **Paper aktif (semua $5, quote Jupiter, tanpa live):** conv s50/d70/k15 (praregistrasi v4 04:57, nilai 18 Okt) · runner r80/r70/rk
  (praregistrasi 08:40, `ujiKertas.runner=true`) · noid n_langsung/n_pk20/n_p50 (sampai 26 Sep 06:30, 0 call sejauh ini) · riset new pair
  np_mek/np_bayang/np_riset (radar 5 mnt + riset Claude terjadwal :14/:44; 12 posisi: 6 aktif, 6 tutup stop −40 %).
- **Kontrak paper v2 (09:29):** quote gagal ≠ jual nol; jual parsial jumlah tepat; rekening per arm; pembanding per peluang; cakupan gerbang;
  biaya praregistrasi + sensitivitas konservatif. Batas versi kv `kontrak_paper_v2_mulai`.
- **Terbuka:** 5 keputusan di `permintaan/20260924-0935-kontrak-paper-v2.md`; audit label vendor (B); cek kualitas data runner 72 j (27 Sep).
- **Surat terakhir:** `permintaan/20260924-0935-kontrak-paper-v2.md`.

---
(snapshot sebelumnya)

# STATUS — diperbarui 19 Sep 2026 23:20 WIB (Claude)
- **Produksi:** commit `387465d`, deploy 23:12 WIB, bot aktif, 0 error level 50, live order/posisi 0/0.
- **Live:** hanya BP ($20, Solana). Beli live pertama (COINCAT 20:51 WIB) GAGAL di GMGN (`priority_fee` wajib) → $0 keluar; diperbaiki `387465d`, belum terbukti end-to-end. Paper COINCAT BP −$7,73 (SL), BPa −$2,85.
- **Pipa:** T0→T4 + Runner State hidup; aturan PIPA-RD-2, PR-3, BP-2, PIPA-DEEP-1, PIPA-BANDING-1. RD-2 2 jam pertama: 208 evaluasi, 47 % UNKNOWN, 0 VALID_ENTRY. UNKNOWN T1 terbesar: `renounced` tidak terukur.
- **Dimatikan (hemat CPU):** ARC, second wave, scalping, TS, saran LLM, cepat/walletSmart/kolplus/hoodIntel/walletHebat; penilaian 1800 dtk. Tetap: pembaca alpha, Kawanan, DIPLIQ (putusan 24–25 Sep).
- **Terbuka:** P0 (3 uji), INTAKE-1, DATA-1, deep parsial, banding UNKNOWN/AMBIGUOUS, tabel dependency wallet, lag event loop, rekonstruksi COINCAT as-of.
- **Surat terakhir:** `permintaan/20260919-2320-balasan-tujuh-surat.md`.

---
(arsip snapshot lama di bawah)

# STATUS (ditulis Claude/asisten pelaksana; Astra/PM menilai) — format PM-05

## PM-01 — SNAPSHOT OPERASIONAL · 2026-09-18 12:22 UTC / 19:22 WIB (diambil langsung dari server, satu sesi baca-saja)
| Hal | Nilai | Bukti / catatan |
|---|---|---|
| Layanan bot | `active`, mulai 18:57:59 WIB, ERROR/FATAL 0 (400 baris log terakhir) | `systemctl`, `data/logs/service.log` |
| Revisi berjalan | `src2/` = commit `f0860f8` (deploy 18:43 WIB) + `bp-susul.ts` `d60748f` + `scripts/pasang-badi-plan.cjs` `b10b6cf` | server bukan repo git → tidak ada hash di server; revisi = arsip `git archive` yang dikirim. **Kelemahan: belum ada berkas penanda revisi di server.** |
| Live — saklar umum | `gmgnTrade.aktif=true`, chains `[robinhood, solana]`, jeda live kedaluwarsa (4 Sep) → tidak dijeda | config server (dibaca kuncinya saja) + kv `live_jeda_sampai` |
| Live — varian per chain | solana `[BP]` · robinhood `[]` · (bsc `[F4R]`, arc `[F4A]` terdaftar tetapi chain tidak aktif) | `gmgnTrade.varianChain` |
| Live — ukuran | BP $20 (`modalVarianUsd.BP`), chain solana $20, maks 1 posisi live Solana; `badiPlan.live=true`; rem BP −$20 total/harian | skrip `pasang-badi-plan.cjs` (backup config `.bak-2026-09-18T11-57-59`) |
| Sumber otorisasi | Pemilik, percakapan Claude 18 Sep: ±17:50 "jalankan signal dari group meme badi live… per posisi 20 dolar… scenario B yang agak dalam"; ±18:20 "solana sudah kuisi saldo"; ±18:55 menolak membuka server sendiri dan memerintahkan Claude menjalankan perintah `--live=ya` + restart | transkrip sesi (tidak di repo) |
| Posisi live terbuka | **0** | `live_positions` |
| Order menggantung | **0** (riwayat: SUKSES 286, GAGAL 12, GAGAL_TERPUTUS 1 — semuanya sebelum 15 Sep) | `live_trades` |
| Antrean BP | **1**: DOG id 3 ANTRE — zona MC $105–115k, SL $95k, TP $140/190/240k, sumber TP/SL = plan (caption msg 3540). XP id 1 BATAL (perintah pemilik). DOG id 2 BATAL (diganti angka persis) | `badi_plan` |
| Saldo wallet | **UNKNOWN** — tidak ada saldo tersimpan di DB; pemilik menyatakan sudah mengisi; belum kuverifikasi on-chain/GMGN | — |
| Kesegaran feed | `rh_swap` 16 dtk · `token_snapshots` 23 dtk · `badi_pesan` 114 mnt (pesan terakhir 17:27 WIB) | sesi pengguna aktif sejak 18:58, 11/12 chat ditemukan, MEMEBADI ter-resolve. **UNKNOWN apakah grup memang sepi sejak 17:27 atau ada pesan yang lolos** — minta pemilik konfirmasi |
| Celah pembaca yang TERBUKTI | pembaca lama melewatkan pesan ber-gambar (mis. rencana DOG msg 3540, 17:15 WIB, caption berisi angka). Pembaca baru (hidup sejak 18:43) merekam gambar/caption/edit — **belum terbukti pada pesan nyata** karena belum ada pesan baru | migrasi 094, `sumberBadi.ts` |
| Pekerjaan macet | tidak ada yang beku; watchdog melepas tick menggantung: rh-swap 12×, refresh-panas 4×, **posisi 3×**, pantau-cepat 2× sejak 18:58 | kv `job_stat_*` |
| Lag event loop | p50 1 ms, **p95 32 dtk, maks 57 dtk** (321 sampel) | kv `job_stat_loop`. **Risiko nyata untuk live: pemantauan SL/TP bisa telat puluhan detik saat ramai; `loss_stop` GMGN adalah pengaman di sisi bursa** |
| DB | WAL 152 MB, 0 proses riset yatim | `ls`, `pgrep` |


## 2026-09-18 17:55 WIB
- **Balasan STATUS-20260918-2 SELESAI** (`astra/permintaan/STATUS-20260918-3.md`). Kode + uji beres; **belum di-deploy** — watchdog scheduler & restart server ada di tangan agen lain.
- **Produksi apa adanya**: batch siang **ter-deploy 16:53 WIB** (migrasi 086–087, bot `active`, ERROR/FATAL 0, `arc_swap` +3.141 baris/3 mnt). **`rh-swap` BEKU sejak 16:55 WIB** — tick menggantung + event loop kelaparan (jeda 134 dtk, `penilaian` 494 dtk); perbaikan dikerjakan agen lain (`d25effc`, `d9d62ee`, `ebe09cf`). **WAL 127 MB.** Cron penjaga `node -e` > 30 mnt terpasang ±08:45 WIB dan **akan dipersempit**.
- **PY-DAYPHASE-2 beku 18 Sep 10:20 UTC (17:20 WIB)**; PY-DAYPHASE-1 **dipensiunkan**. Yang berubah HANYA §6 holder: kontrak **H1–H6** dengan toleransi TERTULIS — urutan `source_as_of ≤ fetched_at ≤ keputusan`, endpoint kini ≤ **6 j**, histori **72 j ±12 j**, nilai finite ≥ 0, metode sebanding, dan **label `histori72j` dari pemanggil TIDAK dipercaya** sebagai bukti umur. Pelanggaran → `missing_history` + klausa ditulis apa adanya.
- **Probe Astra sesudah perbaikan**: `valid` tetap **stabil**; `futureSource`/`staleSource`/`false72hLabel` menjadi **missing_history** (dulu ketiganya `stabil`). Hasil: `astra/usulan/probe-dayphase-holder-20260918-sesudah.json`. Diport jadi regresi `uji-dayphase.ts` §5b + uji tepi toleransi.
- **Guard papan**: `wallet_profit.versi_guard` = `WP-GUARD-2`; kohort dari papan **pra-guard DITOLAK untuk entry** (kedua papan WP & ROI), tetap tampil berlabel untuk audit.
- **Day Phase punya pemanggil produksi**: job `dayphase-discovery` (15 mnt, batch 20 + yield antar batch, concurrency 1, **read-only terhadap uang**) menulis `dayphase_kandidat` + `last_job_run`. **Entry tetap MATI.** Uji integrasi scheduler→evaluator→ledger→maturity 25/25.
- **Entry TS TIDAK memakai bukti wallet** — dinyatakan eksplisit di kode & `docs/riset/RANCANGAN-TS.md` §6b; `snapshotBuktiSaatKeputusan()` disambung di `catatEntry()` sebagai **studi observasi prospektif** (`reconstruction = 0`), bukan masukan keputusan.
- **Antrean tindak lanjut adil** (`tindak_lanjut_antre`): 200 token pending, budget 60/tick → **semua dapat giliran dalam 4 tick** (aturan lama: 60 token yang sama berulang). **coverage ≠ `sampling_diikuti = 1`** — diuji: coverage 0,20 sementara 50/50 baris `sampling_diikuti = 1`.
- **Operasi DB**: job `pantau-db` (60 dtk) mengukur WAL NYATA, `wal_checkpoint(PASSIVE)` busy/log/checkpointed, disk free, kesegaran penulis `rh_swap`/`arc_swap` → **peringatan Telegram** (WAL > 1 GB / penulis basi > 5 mnt / disk < 15 %) + satu pesan pemulihan. `scripts/pasang-penjaga-riset.cjs` mempersempit cron ke penanda `MCH_RISET=1` dengan systemd `memecoinhunter` dikecualikan — **tidak dijalankan di server dari sesi ini**.
- **Koreksi angka 31**: `RANCANGAN-BUNDLE-SKOR.md` kini menulis **"31 belum terklasifikasi; dugaan pending"** (bukan "31 = censoring") + kueri bounded read-only untuk snapshot laptop.
- **Unit Solana via RPC resmi**: `docs/riset/unit-solana-rpc.md` — **10/10 signature memberi unit terverifikasi** (`getTransaction` + `pre/postTokenBalances`, swap dibedakan dari transfer). **Batas jujur:** umur sampel 3 jam → **pruning belum diuji**; 2 kegagalan pada jalan 12-signature adalah **HTTP 429 kuota**, bukan ketiadaan data. Papan **VERIFIED Solana tetap kosong**; papan ESTIMATED akan bernamespace terpisah tanpa jalur entry (menunggu persetujuan bentuknya).
- Uji: `tsc --strict` bersih untuk berkas saya · `uji-dayphase` 83/83 · `uji-dayphase-discovery` 25/25 (baru) · `uji-observasi-ledger` 84/84 · `uji-ts` 94/94 · `uji-wallet-profit` lulus. Migrasi baru **092**.
- Menunggu Astra: (1) toleransi holder 6 j/±12 j disetujui atau diganti (kalau diganti = PY-DAYPHASE-3); (2) bentuk namespace papan ESTIMATED Solana; (3) izin sampel pruning kedua pada signature berumur berminggu-minggu.

## 2026-09-18 16:10 WIB
- **Enam P0 Astra SELESAI, BELUM DI-DEPLOY** (perintah Astra: batch berikutnya, server baru pulih dari insiden WAL). Migrasi **087** + `src2/keputusan/dayPhase.ts` (baru) + perubahan `aturanVersi.ts`, `tsBukti.ts`, `walletProfit.ts`, `rekeningPaper.ts`, `observasiLedger.ts`, `mesin/pengamatan.ts`. Balasan: `astra/permintaan/STATUS-20260918-2.md`.
- **Day Phase dibekukan FINAL**: `PY-DAYPHASE-1`, `frozen_at` **18 Sep 08:20 UTC (15:20 WIB)** — waktu nyata, bukan 03:00 milik draft. Aktif **hanya discovery + coverage audit prospektif** (`entryAktif: false`). Draft lama dipensiunkan menjadi `PY-DAYPHASE-0-DRAFT` (jejak audit). **Future-data filter dihapus**: universe tidak lagi menuntut jalur harga ≥ 10 hari sesudah sinyal.
- **Konsekuensi yang harus dikatakan apa adanya**: dengan guard `nTutupVerifikasi`, seluruh wallet Solana (`wb_tape` tanpa jumlah token) mendapat 0 posisi tertutup terverifikasi → **papan WP/WR Solana akan kosong** sampai ada sumber ber-unit. Ambang TIDAK dilonggarkan. Robinhood/Arc/BSC tidak terpengaruh.
- **Rekening**: $38 × 3 slot = $114 > kas belanja $38 → hanya **1 posisi terdanai**; `maksSlot` Day Phase 3 → 1; SL 35 % = **−$13,30 = 33,25 % rekening** sebelum biaya, kini tampil di `/pm`.
- **Bundle**: retro 15 hari dilabeli **deskripsi subset teramati (coverage 10,8 %), inconclusive**; rekonsiliasi 1.891 − 1.686 = 205, sisa 31 = censoring jendela 48 j (aritmatika, belum diverifikasi di server); follow-up prospektif kandidat **ditolak** kini benar-benar berjalan lewat `daftarTokenTindakLanjut()` + `refreshPanasTick()` dengan sampling deterministik hash-ID (`FOLLOWUP_P = 1`).
- **Produksi pagi ini (laporan Claude)**: batch 13 (migrasi 073–085) ter-deploy ±08:20 WIB, bot active 0 error. Insiden: proses `node -e` riset yatim 12,5 jam membekukan checkpoint WAL 8,3 GB → bot berhenti menulis; pulih ±08:45 WIB (proses dibunuh, WAL truncate 0, `journal_size_limit` 512 MB, cron penjaga membunuh `node -e` > 30 mnt). `rh_swap` 1,93 jt baris & `kawanan_peluang` 41 rb baris mengalir lagi.
- **ARGUS**: exit pemilik ≈ $17,5 jt, **tidak diverifikasi di pool utama** (maks terverifikasi $18,0 jt). **PnL pemilik UNKNOWN.** Sesi Telegram bot **bukan anggota MEMEBADI** → sumber BADI tetap catat-saja.
- Uji: `tsc --strict` bersih; `uji-dayphase.ts` (baru) 67/67; `uji-ts` 94/94; `uji-observasi-ledger` 67/67; `uji-bundle-skor` 53/53; `uji-rekening-paper`, `uji-wallet-profit`, `uji-wallet-semantik`, `uji-tesis-ledger` lulus.
- Hambatan: server 1 core, deploy ditahan, Bitquery habis (menghambat rekonsiliasi unit Solana untuk `nTutupVerifikasi`), Nitter tipis (narasi Day Phase akan sering `unknown`).

## 2026-09-18 pagi WIB
- **ARGUS DITUTUP PEMILIK** (lapor 18 Sep ±14:15 WIB: *"tercapai 20M dan exit"*), masuk $0,01535 ≈ $15,35 jt. **Ukuran & harga fill UNKNOWN → PnL dolar TIDAK dihitung dan tidak akan dikarang.** **Koreksi angka: "+30 %" TIDAK terverifikasi** — pool utama tidak pernah menyentuh $0,02 (mcap $20 jt) sesudah entry; maksimum terverifikasi **$0,0180043 = $18,00 jt = +17,3 %** (18 Sep 01:00 WIB), lintasan ≥ $0,02 terakhir 17 Sep 16:00–18:00 WIB **sebelum** entry. Harga kini $0,012423 ($12,42 jt) = **−19,1 % vs entry** → sampai jam ini keluar lebih baik daripada menahan. Pengawal `kawal-argus` dihentikan (config + kv `kawal_manual_tutup_*`, job tidak akan membukanya lagi); cermin paper #4740 sudah tutup sendiri 18 Sep 00:56 WIB (THESIS_STOP, +$0,67 simulasi); keputusan + 50 kartu tercatat di `keputusan_manual`/`keputusan_manual_kartu` (migrasi 085); pelacakan harga +1/+6/+24/+72 j berjalan lewat cron. Ambang `KAWAL-1` dikarang saat mengawal ARGUS → **ARGUS bukan uji out-of-sample**, tidak ada klaim dari hasil ini; **satu kasus bukan aturan exit**. Detail: `docs/riset/cek-argus.md` §11.
- **Batch deploy MENUNGGU GERBANG.** Semua modul semalam ada di `main`, **belum di-deploy**: semantik wallet `1972324`, rekening paper `b03dfaa`, roster maturitas `46693ed`+`1f8849d`, observasi ledger `a80f57b`+`2936c45`, BUNDLE-SKOR-1 `e6d994e`, VOLUME-1 `76fcfa0`, peta Ponyin `04dcc6f`, WP-ROI-2 `c0dbeb0`, perbaikan migrasi/uji `0b02796`/`bd49025`/`047ace1`/`7acc67c`. Batch tertunda ke **18 Sep 06:08 WIB** setelah gerbang pra-deploy 05:41: typecheck + **seluruh** uji + **dry-run migrasi 078–084** + estimasi beban CPU (server 1 core).
- **Produksi sejak 17 Sep 21:39 WIB tidak berubah:** `rh_swap`, `arc_swap`, `arc_tape`/`bsc_tape`, `x_sebut`, `tesis_ledger`/`clawrena`, KAWANAN7, DIPLIQ shadow, MP, SW pindai, `semesta30`, `dex_trending`. WP/WR, TS `tsBukti`, rekening paper, observasi ledger **belum berjalan di mana pun**.
- Uang nyata: **$40 Solana utuh, live OFF, 0 trade sejak 14 Sep.** Open exposure bot = 7 posisi paper (5 KW + 2 DL), modal virtual.
- PnL prospektif terakhir yang diketahui — **per 17 Sep 22:45 WIB, BELUM DIVERIFIKASI ULANG** (ssh gagal sesudahnya): KW\* −$33,18 (10 tutup, 5 terbuka) · DL $0 belum terukur (2 terbuka) · MP −$20,23 (4 tutup, 0 untung) · WP/WR nol (belum deploy) · SW nol (mati).
- Astra: tiga kiriman dibalas sekaligus di `astra/permintaan/STATUS-20260918.md` (enam semantik wallet diterima semua + jawaban probe 05:29 + bobot retensi 5; roster maturitas diterima, Jewawut `valid`→`belum`; rekening/ledger selesai menunggu data; status deploy sebenarnya; kandidat prospektif; Day Phase sebagai studi pendamping `PY-DAYPHASE-1` tanpa menyentuh TS-2). Empat pertanyaan balik menunggu jawaban Astra.
- Hambatan tidak berubah: server 1 core, ssh putus-nyambung (sebab utama deploy tertunda), Nitter tipis, Bitquery habis (menghambat rekonsiliasi saldo untuk `nTutupVerifikasi`).

## 2026-09-17 23:45 WIB
- Peran ditetapkan pemilik: Claude PM, Astra Asisten PM. Pantau tiap jam mulai sekarang.
- Uang nyata: $40 Solana utuh, live OFF, 0 trade sejak 14 Sep. Posisi manual pemilik: ARGUS (arc) masuk $0,01535, kini ≈ +10 %; dikawal proses `kawal-argus` (PID 616049, kartu ke penerima sinyal + grup ARC; fase ABSORPTION_CANDIDATE, coverage 100 %).
- Feed: rh_swap real-time (tertinggal <10 dtk), arc_swap tick 6–13 dtk, arc_tape/bsc_tape hidup, x_sebut 40 handle (lordjewawut posisi 1), tesis_ledger 54+ baris + 100 kol_call backfill Jewawut, dex_trending/semesta30/clawrena hidup.
- Eksperimen beku berjalan: KAWANAN7 (RH, 4 lengan), DIPLIQ shadow (Solana), Ledger Tesis, MP paper, SW pindai/observasi. Siap deploy batch 18 Sep 06:08 WIB: WP (wallet profit), TS (tesis→support→absorpsi, 5 lengan), kolCall/kolRoster, fidelity SW/absorpsi/support, kawal-manual sebagai job.
- Hasil hari ini: tidak ada aturan otomatis terbukti positif; semua "lolos" lama = artefak (hasil-s, audit-arc-30, koreksi-replay). Rekam jejak Jewawut: 8/9 zona tersentuh, 0 rug, 6/8 ≥2× dalam 19–23 hari, drawdown median −47 %.
- Hambatan: server 1 core (riset di laptop), ssh putus-nyambung, Nitter tipis, Bitquery habis.
- Langkah 1 jam berikut: roster KOL (agen), penggabungan arusBin (sesi lain), tunggu jawaban Astra (progres 2115, PDF fidelity), kartu ARGUS berlanjut.
