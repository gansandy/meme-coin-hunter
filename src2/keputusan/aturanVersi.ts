// ============================================================================
// METADATA PEMBEKUAN AMBANG — "kapan angka ini dikarang, dari melihat apa, untuk semesta mana" (18 Sep 2026).
//
// Perintah Astra (`astra/jawaban/20260917-pdf-fidelity-profit.md` §1):
//   "ambang yang dikarang tidak otomatis post-hoc; menjadi post-hoc bila dipilih setelah melihat outcome yang
//    sama lalu hasil itu dianggap validasi. Simpan rationale, versi, waktu pembekuan, universe, dan kasus desain
//    yang sudah dilihat (termasuk ARGUS). Mulai evaluasi sesudah pembekuan; hasil desain hanya eksplorasi."
//   dan §5: "Perubahan fitur tetap butuh versi: jangan sambung PnL sebelum/sesudah sebagai satu eksperimen homogen."
//
// Modul ini MURNI (tanpa DB/jaringan) untuk bagian datanya; penulisan ke tabel `aturan_versi` (migrasi 080)
// dipisah di bawah. Aturan pemakaian:
//   • Ambang berubah  → VERSI BARU (baris baru). Baris lama tidak pernah diedit, hasil lama tetap berlabel
//     versi lamanya. Ambang lama tetap terdaftar di sini supaya "hasil sebelum/sesudah" tidak tersambung.
//   • `kasusDesainDilihat` adalah pengakuan bias: ARGUS/OPTIMUS/MUSEBOOK SUDAH dilihat saat ambang dikarang,
//     jadi ketiganya BUKAN validasi out-of-sample untuk ambang ini.
//   • `hash` membuat perubahan diam-diam terlihat: nilai berubah tanpa `versi` naik → `versiEfektif()` menambah
//     akhiran `+drift`, dan keputusan yang memakainya ikut berlabel drift.
// Diuji: `src2/alat/uji-observasi-ledger.ts`.
// ============================================================================
import type Database from "better-sqlite3";

export type NamaAturan =
  | "SW_ENTRY" | "ABSORPSI" | "TS" | "KAWAL" | "MP" | "VOLUME" | "BUNDLE"
  // RANCANGAN Ponyin (18 Sep 2026) — terdaftar sebagai pra-registrasi, `aktif: false`, TIDAK dipakai keputusan.
  | "PY_DAYPHASE" | "PY_WALLET_ROI" | "PY_FEEHIDUP" | "PY_SCALP4" | "PY_DEXPAID"
  // RANCANGAN sumber luar MEMEBADI (18 Sep 2026) — pra-registrasi, `aktif: false`, sumber masih `catat-saja`.
  | "BD_SUMBER"
  // ALUR MEMEBADI dikodekan apa adanya sebagai varian paper BD (18 Sep 2026) — docs/riset/RANCANGAN-BD.md.
  | "BD_DIP2TAHAP"
  // Varian BP: MENGIKUTI call grup MEMEBADI apa adanya, atas perintah pemilik (18 Sep 2026).
  | "BP_PLAN"
  // PENULIS RENCANA: bot MENULIS trading plan sendiri dengan cara mereka (19 Sep 2026) — paper & kartu saja.
  | "PR_PLAN"
  // PIPA TERPADU Fase 1 (19 Sep 2026): lem ALPHA → T0 → T1 → T2 → T3 + aturan masuk topik ALPHA. Tanpa posisi.
  | "PIPA"
  | "PIPA-DEEP"
  // Koreksi P1 PIPA (19 Sep 2026) — didaftarkan menyusul bersama PIPA-RD (sebelumnya hanya konstanta di berkasnya).
  | "PIPA-GATE" | "PIPA-KEBIJAKAN"
  // RUNNER DETECTION (T4): 8 cek mikro + skor entry per chain + LADS v2 + paper PA (19 Sep 2026).
  | "PIPA-RD"
  // RUNNER STATE pasca-entry + ARUS PENUH GeckoTerminal (19 Sep 2026).
  | "PIPA-RS"
  // STANDARD CHECK minim UNKNOWN: valuasi berjenis, otoritas mint RPC, retry + EXPIRED, scan tidak memblokir, batas chain (19 Sep 2026).
  | "PIPA-CEK"
  // PERUBAHAN URUTAN corong: deep analysis pindah dari T1 ke tahap T3D (sesudah T3, sebelum T4) — PIPA-2 (19 Sep 2026).
  | "PIPA-URUTAN"
  // PEMBANDING MEMEBADI vs pipa (alat belajar, di luar corong) — didaftarkan menyusul bersama PIPA-BANDING-2 (19 Sep 2026).
  | "PIPA-BANDING";

export interface AturanBeku {
  nama: NamaAturan;
  versi: string;
  /** ms UTC — saat ambang DIBEKUKAN, bukan saat baris ini ditulis. Evaluasi hanya sah sesudah tanggal ini. */
  dibekukanPada: number;
  /** false = versi lama; tetap terdaftar sebagai audit, tidak boleh dipakai keputusan baru. */
  aktif: boolean;
  /**
   * true = PRA-REGISTRASI sebuah eksperimen yang BELUM PERNAH DIJALANKAN. Ambangnya dibekukan lebih dulu
   * supaya tidak bisa disetel ulang sesudah melihat hasil; kodenya belum memakainya di mana pun (tidak ada
   * gerbang, tidak ada varian paper). Selalu berpasangan dengan `aktif: false` sehingga `aturanAktif()`
   * tidak pernah mengembalikannya.
   */
  rancangan?: boolean;
  rationale: string;
  universe: string;
  /** Kasus yang SUDAH dilihat saat ambang dikarang → bukan bukti out-of-sample. */
  kasusDesainDilihat: string[];
  nilai: Record<string, number | string | boolean>;
}

/** Waktu pembekuan ditulis dalam UTC. Tanggal harian yang dipakai tim adalah WIB (UTC+7) — lihat komentar per baris. */
const HARI = (y: number, m: number, d: number, jam = 0): number => Date.UTC(y, m - 1, d, jam, 0, 0);
/** Sama, tetapi sampai MENIT — dipakai ketika waktu pembekuan yang sebenarnya harus tercatat apa adanya. */
const BEKU = (y: number, m: number, d: number, jam: number, menit: number): number => Date.UTC(y, m - 1, d, jam, menit, 0);

/** Kasus desain yang sudah dilihat pemilik & agen saat ambang-ambang di bawah dikarang (pengakuan bias). */
export const KASUS_DESAIN_DILIHAT = ["ARGUS", "OPTIMUS", "MUSEBOOK"] as const;

export const ATURAN_BEKU: AturanBeku[] = [
  {
    nama: "SW_ENTRY", versi: "SW-ENTRY-1", dibekukanPada: HARI(2026, 9, 17, 13), aktif: true,   // = 17 Sep 20:00 WIB
    rationale:
      "Dua entry PDF Second Wave hal. 5 diubah menjadi definisi OBSERVABLE: 'penjualan mereda' = tekanan jual USD " +
      "per bin 5 mnt turun ≥ 40 % vs median 6 jam token SENDIRI (baseline token sendiri, bukan ambang lintas token); " +
      "'tidak membuat low baru' = 6 bin (30 mnt); 'reclaim' = 2 bar tutup di atas level + volume bin ≥ median basis. " +
      "Angka 40/6/2 dikarang dari membaca PDF dan kasus desain di bawah — BUKAN dioptimalkan pada outcome.",
    universe: "Solana/RH/Base · mcap 80k–3jt · likuiditas ≥ 25k · umur ≥ 24 j · pullback 50–85 % dari prior high",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: { binMenit: 5, medianJam: 6, jualTurunMinPct: 40, binTanpaLowBaru: 6, reclaimBar: 2 },
  },
  {
    nama: "ABSORPSI", versi: "ABSORPSI-1", dibekukanPada: HARI(2026, 9, 17, 13), aktif: false,  // = 17 Sep 20:00 WIB
    rationale:
      "Versi pertama gate absorpsi versi USD. DIGANTIKAN ABSORPSI-2 karena respons harga kedua periode memakai " +
      "likuiditas TERKINI untuk keduanya — hasil ABSORPSI-1 tidak boleh disambung dengan ABSORPSI-2.",
    universe: "token ber-alert KOL beli 24 jam, mcap dalam batas config absorpsi",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: { binMenit: 5, periodeMenit: 30, jualMinUsd: 3000, membaikMaks: 0.6, depth: "likuiditas TERKINI untuk kedua periode" },
  },
  {
    nama: "ABSORPSI", versi: "ABSORPSI-2", dibekukanPada: HARI(2026, 9, 17, 18), aktif: true,   // = 18 Sep 01:00 WIB
    rationale:
      "Sama dengan ABSORPSI-1 KECUALI kedalaman: respons harga tiap periode dinormalisasi dengan depth yang " +
      "DIKETAHUI PADA AWAL periode itu (Astra §4: 'gunakan depth/quote yang diketahui pada awal masing-masing " +
      "periode, bukan depth terkini untuk keduanya'), dan perbandingan dibatalkan (TAK_SEBANDING) bila LP berubah " +
      "> 25 % di tengah. Ini PERBAIKAN PENGUKURAN, bukan pelonggaran ambang: 3000/0,6/30 mnt tidak diubah.",
    universe: "token ber-alert KOL beli 24 jam, mcap dalam batas config absorpsi",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: { binMenit: 5, periodeMenit: 30, jualMinUsd: 3000, membaikMaks: 0.6, lpUbahMaksPct: 25, depth: "as-of awal periode" },
  },
  {
    nama: "TS", versi: "TS-2", dibekukanPada: HARI(2026, 9, 17, 15), aktif: true,   // = 17 Sep 22:00 WIB
    rationale:
      "Zona sah = ≥ 2 komponen independen dari ≥ 2 KELUARGA bukti dengan skor ≥ 40; SELL_DECAY = 2 bin 15 mnt " +
      "terakhir ≤ 50 % median 8 bin sebelumnya dengan baseline ≥ 30 swap; invalidasi = dasar zona − 2,5 % pada 2 " +
      "bacaan; TTL masuk 120 dtk. Semua dikarang SEBELUM kandidat pertama masuk (pra-registrasi " +
      "docs/riset/RANCANGAN-TS.md) dan tidak boleh dicari ulang pada tujuh hari tes yang sama.",
    universe: "token ber-tesis (tesis_ledger backfill=0, ≥ 2 sumber independen, kepercayaan ≥ sedang, umur ≤ 7 hari, likuiditas ≥ 15k)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      supportMinSkor: 40, minKeluarga: 2, konfirmasiBacaan: 2, invalidasiPct: 2.5, invalidasiBacaan: 2,
      decayAmbangPct: 50, decayBaselineBin: 8, decayBinTerbaru: 2, decayMinSwap: 30,
      reclaimMedianBin: 8, retestTolPct: 1, ttlDetik: 120, tp1Pct: 30, tp1Porsi: 0.5, trailingPct: 25,
    },
  },
  {
    nama: "MP", versi: "MP-1", dibekukanPada: HARI(2026, 9, 17, 10), aktif: true,   // = 17 Sep 17:00 WIB
    rationale:
      "Kalimat pemilik dikodekan apa adanya ('cek narasi, cek holder, cari support buy, sell jika sudah naik dan " +
      "volume berkurang, holder berkurang semua exit') dengan definisi observable: narasi = ≥ 2 sumber atensi " +
      "INDEPENDEN dalam 6 jam; holder = +10 % dalam 30 mnt dan tidak sedang turun; support = zona VALID " +
      "`keputusan/support.ts` (≥ 2 komponen independen), BUKAN 'turun sekian % dari ATH'. Pra-registrasi " +
      "docs/riset/RANCANGAN-MP.md ditulis SEBELUM hasil dilihat; backtest vonisnya TIDAK LOLOS dan ambang ini " +
      "sengaja TIDAK disetel ulang sesudah melihat hasil itu.",
    universe: "token ber-atensi ≥ 2 sumber independen di solana/robinhood/bsc/base · umur ≤ 48 j · likuiditas ≥ 15k",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      minSumber: 2, atensiJendelaJam: 6, umurMaksJam: 48, liqMinUsd: 15_000, holderNaikPct: 10,
      holderJendelaMenit: 30, supportMinSkor: 40, supportTolPct: 2,
      exitNaikMinPct: 20, exitVolTurunPct: 60, exitVolBerturut: 2, exitHolderTurunPct: 2, exitSlPct: 25, hardExitMenit: 360,
    },
  },
  {
    nama: "KAWAL", versi: "KAWAL-1", dibekukanPada: HARI(2026, 9, 17, 15), aktif: true,   // = 17 Sep 22:00 WIB
    rationale:
      "Ambang pengawal posisi manual: bin 15 mnt = unit keputusan, baseline 8 bin dengan ≥ 30 swap, SELL_DECAY " +
      "≤ 50 % median, 'jual besar' = P90 distribusi baseline (bukan $1k tetap), exit bin = 2 bin netto negatif / " +
      "rasio pembeli:penjual < 3×. Dikarang saat mengawal ARGUS — jadi ARGUS BUKAN uji out-of-sample untuk ambang ini.",
    universe: "posisi manual pemilik pada pool Arc (kawalManual.posisi)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      baselineBin: 8, baselineMinSwap: 30, sellDecayPct: 50, p90: 0.9, naikMinPct: 20, volTurunPct: 60,
      volBerturut: 2, holderTurunPct: 2, jualPeringatanUsd: 5000, binNettoBerturut: 2, rasioMin: 3,
    },
  },
  {
    nama: "VOLUME", versi: "VOLUME-1", dibekukanPada: HARI(2026, 9, 17, 19), aktif: true,   // = 18 Sep 02:00 WIB
    rationale:
      "Kerangka TIGA TIPE VOLUME dari pemilik (organik / wash / bot pump) diterjemahkan ke definisi observable " +
      "SEBELUM satu pun hasil ke depan dilihat: (1) bot pump = ≥ 50 % volume jendela jatuh di 60 dtk pertama " +
      "umur pool DAN burst ≥ 5 swap/dtk (atau median jeda < 1 dtk) DAN umur pool ≤ 15 mnt; (2) wash = fee " +
      "terealisasi ≤ 0,5 × tarif nominal, ATAU wallet-unik/swap ≤ 0,35 bersama sirkularitas ≥ 0,35 (volume " +
      "wallet bolak-balik ≥ 2 flip dalam 120 dtk, atau komponen graf pasangan timbal-balik/pendanaan); " +
      "(3) organik = wallet-unik/swap ≥ 0,55, wallet baru ≥ 0,25, fee ≥ 0,9 × nominal bila terukur, dan harga " +
      "bergerak ≥ 0,3 poin-% per 1 % kedalaman (depth AS-OF awal jendela) yang diperdagangkan. " +
      "Angka 0,5/5/15/0,35/0,55/0,25/0,9/0,3 dikarang dari kalimat pemilik + kasus desain di bawah, BUKAN " +
      "dioptimalkan pada outcome: `src2/alat/bt-volume.ts` baru dijalankan SESUDAH baris ini ditulis, dan " +
      "hasilnya TIDAK dipakai untuk menyetel ulang ambang (kalau meleset → VOLUME-2, bukan edit di tempat). " +
      "Saringan wash LAMA (turnover ≥ 40 × likuiditas, skorRug.ts) tetap hidup berdampingan sebagai pembanding " +
      "karena riset J mengukurnya −0,65 pp; VOLUME-1 dipasang sebagai LABEL yang diukur, bukan gerbang.",
    universe:
      "jendela swap mana pun dengan ≥ 30 swap: rh_swap (Robinhood, wallet nyata + tarif hook dinamis), " +
      "arc_swap (Arc, fee_ppm + harga USD, `pengirim` = router sehingga metrik wallet UNKNOWN), " +
      "serta sumber fee independen (clawrena_fee) bila ada",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU"],
    nilai: {
      minSwap: 30, cakupanMin: 0.5, sirkularDetik: 120, sirkularMinUlang: 2, maksTetangga: 40,
      botDetikPertama: 60, botBagianVolMin: 0.5, botBurstMin: 5, botUmurMaksMenit: 15,
      washFeeRasioMaks: 0.5, washWalletPerSwapMaks: 0.35, washSirkularMin: 0.35, washGerakMaks: 0.15,
      organikWalletPerSwapMin: 0.55, organikWalletBaruMin: 0.25, organikFeeRasioMin: 0.9,
      feeRasioMasukAkalMaks: 3, organikGerakMin: 0.3,
    },
  },
  {
    nama: "BUNDLE", versi: "BUNDLE-SKOR-1", dibekukanPada: HARI(2026, 9, 17, 19), aktif: true,   // = 18 Sep 02:00 WIB
    rationale:
      "Bundle berhenti menjadi GERBANG KERAS dan menjadi SKOR + LABEL pada jalur KARTU/paper. Sebelumnya " +
      "`gerbang/distribusi.ts` menolak sendirian pada bundle > 40 %. Tiga bukti: (a) ALLINU 121× — 68 dari 134 " +
      "keputusan TOLAK dengan alasan 'Bundle 40–68 %' karena token stonkfun memang bundled dan bundlerRate " +
      "meluruh 68 %→40 % dalam lima hari; (b) riset J: ablasi bundler adalah saringan PALING MERUSAK dari " +
      "sepuluh yang diuji (−2,11 pp), ≤10 % maupun ≤40 % sama-sama gagal; (c) retro produksi 15 hari: token " +
      "yang ditolak karena bundle berperilaku seperti token yang LOLOS semua gerbang (≥2× 25,3 % vs 28,5 %; " +
      "rug −90 % 15,5 % vs 16,8 %), sementara penolakan distribusi sebab LAIN memang memisahkan (≥2× 9,9 %). " +
      "Aturan baru: ≥40 % = penalti skor + label; TOLAK hanya bila ada ≥1 bukti distribusi NYATA atau " +
      "peluncur HITAM; launchpad bundled dicatat struktural dan penaltinya dipotong (jangan hukum ganda). " +
      "Pita ≥68 % tetap dihukum berat karena retro-nya lebih sering rug (42,9 % pada n = 14) — bobot, bukan gerbang. " +
      "PENGAKUAN BIAS: ambang ini dikarang SESUDAH melihat ALLINU dan retro 15 hari di atas, jadi keduanya " +
      "BUKAN validasi out-of-sample. Evaluasi hanya sah dari baris `observasi_ledger` varian BG yang dicatat " +
      "SESUDAH waktu pembekuan ini. Pra-registrasi: docs/riset/RANCANGAN-BUNDLE-SKOR.md.",
    universe:
      "jalur KARTU/paper saja (pipa keputusan v2, lajur NORMAL) — semua chain, token dengan bundlerRate GMGN " +
      "diketahui. Lajur EARLY tetap memakai gerbang keras earlyCall.maksBundlePct (tanpa chart, struktur " +
      "peluncuran satu-satunya pelindung). Jalur LIVE (eksekutorLive) tidak memakai aturan ini sama sekali.",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU"],
    nilai: {
      ambangPct: 40, ambangEkstremPct: 68, ambangSedangPct: 20,
      penaltiSedang: 8, penaltiTinggi: 12, penaltiEkstrem: 25, penaltiStruktural: 6, minBuktiPendukung: 1,
    },
  },

  // ══════════════════════════════════════════════════════════════════════════════════════════════════════
  // RANCANGAN — pra-registrasi 5 aturan dari materi ponyin.id (@elpoyin) Vol. 1 & 2.
  // Peta lengkap + pra-registrasi penuh (pemicu/exit/ukuran/penyebut/kontrol/periode/kondisi stop):
  //   docs/riset/ponyin-peta.md §6.
  // SEMUANYA `aktif: false, rancangan: true` — belum dijalankan, belum dipakai satu pun keputusan, dan
  // TIDAK ada gerbang yang dipasang. Ambangnya dibekukan SEKARANG justru supaya tidak bisa disetel ulang
  // sesudah hasil pertama terlihat (kalau meleset → versi baru, bukan edit di tempat).
  // Materi Ponyin ditulis untuk manusia bermodal 1–10 SOL dengan eksekusi milidetik; konteks kita berbeda
  // (live OFF, $40, lantai biaya 6–9 %/putaran, latensi fill 45–165 dtk) dan itu sudah ikut membentuk
  // pilihan kelimanya. Bab yang menuntut kecepatan (A1/A5) atau relasi manusia (A2/A8/A9) sengaja TIDAK
  // didaftarkan sama sekali.
  // ══════════════════════════════════════════════════════════════════════════════════════════════════════
  {
    nama: "PY_DAYPHASE", versi: "PY-DAYPHASE-0-DRAFT", dibekukanPada: HARI(2026, 9, 17, 20), aktif: false, rancangan: true,  // = 18 Sep 03:00 WIB
    rationale:
      "DRAFT PERTAMA, DIGANTI PY-DAYPHASE-1 (18 Sep 08:20 UTC). Disimpan APA ADANYA sebagai jejak audit; tidak " +
      "boleh dipakai keputusan baru. Dua cacat yang membuatnya diganti, keduanya ditemukan Astra: (a) universe-nya " +
      "mensyaratkan token 'punya jalur harga ≥ 10 hari SESUDAH sinyal' — itu FUTURE-DATA FILTER yang membuat " +
      "semesta menyeleksi survivor secara otomatis; (b) 'ATH' `token_snapshots` bukan ATH, hanya puncak yang " +
      "kebetulan tercakup riwayat kita. Isi aslinya: dip 50–70 % dari ATH, ATH ≥ 3 hari lalu, SIDEWAY ≥ 3 hari " +
      "(rentang ≤ ±25 %, tanpa low baru), holder_count tidak turun vs 3 hari lalu, narasi hidup = ≥ 1 sebutan " +
      "dalam 72 j, mcap ≥ $1 jt, likuiditas ≥ $50k; exit TP +50 %, SL −35 %, time stop 7 hari.",
    universe:
      "VERSI MATI — jangan dipakai. (asli: solana/robinhood/bsc/base · mcap ≥ $1 jt · likuiditas ≥ $50k · ATH " +
      "≥ 3 hari lalu · punya jalur harga ≥ 10 hari sesudah sinyal ← syarat masa depan yang membatalkan versi ini)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      mcapMinUsd: 1_000_000, liqMinUsd: 50_000, dipMinPct: 50, dipMaksPct: 70, athMinHari: 3,
      sidewayMinHari: 3, sidewayRentangMaksPct: 25, holderTurunMaksPct: 0, narasiJendelaJam: 72,
      tp1Pct: 50, tp1Porsi: 1, slPct: 35, timeStopHari: 7, modalUsd: 38, maksSlot: 3,
    },
  },
  {
    // BEKU 18 Sep 2026 08:20 UTC = 15:20 WIB — waktu keputusan definisi final ini BENAR-BENAR diambil, bukan
    // 03:00 WIB milik draft (rincian di bawah belum ada pada jam itu). Hash nilai tercatat di `aturan_versi`.
    nama: "PY_DAYPHASE", versi: "PY-DAYPHASE-1", dibekukanPada: BEKU(2026, 9, 18, 8, 20), aktif: false,
    rationale:
      "DIPENSIUNKAN 18 Sep 2026 10:20 UTC, DIGANTI PY-DAYPHASE-2. Tetap terdaftar apa adanya sebagai jejak " +
      "audit. Sebab penggantian (probe Astra `astra/usulan/probe-dayphase-holder-20260918.mjs`): aturan holder " +
      "versi ini hanya menyaring `fetched_at ≤ keputusan` dan `source_as_of` berbeda, sehingga TIGA masukan " +
      "yang jelas cacat tetap dinilai `stabil` — `source_as_of` endpoint KINI satu jam DI MASA DEPAN, endpoint " +
      "KINI berumur 100 jam, dan baris berlabel `histori72j` yang datanya ternyata hanya 1 jam lalu. Definisi " +
      "kesegaran berubah = versi baru; ambang lain TIDAK disentuh. Isi asli versi ini:\n" +
      "DEFINISI FINAL Day Phase (ponyin.id '✦ Day Phase Trade'), disepakati dengan Astra pada balasan lanjutan " +
      "`astra/jawaban/STATUS-20260918.md`. AKTIF HANYA UNTUK DISCOVERY + COVERAGE AUDIT PROSPEKTIF: tidak ada " +
      "gerbang, tidak ada kartu, tidak ada kas, tidak ada entry. Enam keputusan definisi, semuanya diambil " +
      "SEBELUM satu pun outcome dilihat:\n" +
      "(1) TANPA FUTURE-DATA FILTER. Kelayakan kandidat ditentukan HANYA dari data yang ada pada ts keputusan. " +
      "Syarat draft 'punya jalur harga ≥ 10 hari sesudah sinyal' DIHAPUS. Outcome berstatus TERPISAH " +
      "(mature/pending/missing/unresolved); backfill boleh memperkaya outcome tetapi TIDAK PERNAH mengubah apa " +
      "yang dianggap diketahui saat entry. Quote keluar tidak ada = UNRESOLVED + skenario stres, bukan nol.\n" +
      "(2) OBSERVED_PEAK AS-OF, bukan 'ATH'. Puncak yang diketahui dari riwayat kita pada ts keputusan, dengan " +
      "timestamp puncak itu. Riwayat tidak mencakup peluncuran/puncak relevan → `ATH_TERPOTONG`: kandidat masuk " +
      "OBSERVASI, tidak masuk lengan utama yang mengklaim drawdown dari puncak. Lengan observed-peak boleh " +
      "menjadi studi lain kelak; jangan dicampur.\n" +
      "(3) KAPITALISASI DINYATAKAN. Angka sumber ponyin memakai FDV; kalau kita memakai circulating mcap, itu " +
      "ADAPTASI dan ditulis di `dasar_kapitalisasi`. FDV dan mcap tidak pernah dipertukarkan diam-diam.\n" +
      "(4) SIDEWAYS = 72 jam bar 1 JAM TERTUTUP UTC dengan (H/L − 1) ≤ 0,25 sebagai RANGE PENUH (bukan pita " +
      "±25 % yang dua kali lebih lebar), DAN `recent_min(24 j) ≥ prior_min(48 j sebelumnya)` untuk 'tanpa low " +
      "baru'. Coverage ≥ 90 % bar dan tidak ada gap > 2 jam; bar hilang TIDAK di-forward-fill menjadi flat. " +
      "Gagal coverage → `MISSING_HISTORY`, tetap dicatat, tidak pernah dibaca sebagai sideways. Ini definisi " +
      "PENGUKURAN, bukan ambang profit terbukti.\n" +
      "(5) NARASI butuh baris `tesis_ledger` dengan identitas token, bukti SEBELUM keputusan, dan invalidasi. " +
      "SATU sebutan = atensi/kovariat, BUKAN tesis. Nitter tipis = UNKNOWN, bukan 'narasi mati'. Frekuensi " +
      "sebutan tidak pernah dilaporkan sebagai 'metode narasi teruji'.\n" +
      "(6) HOLDER butuh DUA pembacaan endpoint valid (histori 72 j DAN kini) dengan metode hitung SAMA dan " +
      "provenance (`fetched_at`, `source_as_of`, kesehatan umpan). Dua baris dengan `source_as_of` sama = SATU " +
      "observasi. Perubahan supply/rebase/migrasi dicatat. Jumlah holder tidak tersedia → JANGAN diganti jumlah " +
      "buyer: itu hipotesis lain dan butuh versi lain.\n" +
      "MATURITY 7 hari dihitung SEJAK FILL masing-masing kandidat, bukan deadline kalender; banyak `pending` di " +
      "akhir studi berarti BELUM TERUKUR, bukan 'gagal'. Follow-up prospektif berjalan pada cadence & horizon " +
      "YANG SAMA untuk kandidat DITOLAK maupun DITERIMA (sampling deterministik hash-ID bila beban terbatas, " +
      "probabilitasnya dicatat sejak keputusan). Angka 50/70/3/0,25/50/35/7 dikarang dari membaca materi, BUKAN " +
      "dioptimalkan pada outcome; exit belum dipakai sama sekali pada versi discovery ini.",
    universe:
      "solana/robinhood/bsc/base · HANYA data ≤ ts keputusan · mcap/FDV ≥ $1 jt (dasar dinyatakan) · likuiditas " +
      "≥ $50k · observed_peak as-of ≥ 3 hari lalu dari riwayat yang kita punya · TANPA syarat apa pun tentang " +
      "data SESUDAH sinyal (harga, holder, maupun kelangsungan hidup token)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      mcapMinUsd: 1_000_000, liqMinUsd: 50_000, dipMinPct: 50, dipMaksPct: 70, peakMinHari: 3,
      sidewaysJam: 72, sidewaysBarMenit: 60, sidewaysRangeMaks: 0.25,
      sidewaysCoverageMin: 0.9, sidewaysGapMaksJam: 2, recentMinJam: 24, priorMinJam: 48,
      holderEndpointMin: 2, holderHistoriJam: 72, narasiJendelaJam: 72, narasiButuhTesis: true,
      tp1Pct: 50, tp1Porsi: 1, slPct: 35, timeStopHari: 7, maturitySejak: "fill",
      modalUsd: 38, maksSlot: 1, samplingHashProspektif: true, entryAktif: false,
    },
  },
  {
    // BEKU 18 Sep 2026 10:20 UTC = 17:20 WIB — waktu NYATA kontrak kesegaran holder ditulis, bukan waktu
    // pembekuan versi 1. Satu-satunya perbedaan terhadap PY-DAYPHASE-1 adalah §6 (holder) yang diperketat.
    nama: "PY_DAYPHASE", versi: "PY-DAYPHASE-2", dibekukanPada: BEKU(2026, 9, 18, 10, 20), aktif: true,
    rationale:
      "PY-DAYPHASE-1 + KONTRAK KESEGARAN HOLDER YANG EKSPLISIT. Semua keputusan definisi (1)–(5) versi 1 " +
      "berlaku APA ADANYA dan tidak satu pun ambangnya digeser: tanpa future-data filter, observed_peak as-of, " +
      "kapitalisasi dinyatakan, sideways 72 j bar 1 j tertutup UTC (range penuh ≤ 0,25 + recent_min ≥ " +
      "prior_min, coverage ≥ 90 %, gap ≤ 2 j), narasi butuh baris `tesis_ledger`. Yang BERUBAH hanya §6:\n" +
      "(6') HOLDER — kontrak dengan TOLERANSI TERTULIS, bukan tersirat. H1 urutan waktu " +
      "`source_as_of ≤ fetched_at ≤ ts_keputusan` (satu pun terbalik = data masa depan, ditolak). H2 endpoint " +
      "KINI segar: `ts_keputusan − source_as_of ≤ holderKiniSegarJam` = 6 jam. H3 endpoint HISTORI benar-benar " +
      "berada di sekitar `ts_keputusan − 72 j`, toleransi ±`holderHistoriTolJam` = 12 jam. H4 `n_holder` " +
      "finite dan ≥ 0 (null = endpoint tidak memberi, BUKAN nol, dan tidak pernah diganti jumlah buyer). " +
      "H5 metode hitung SAMA, `source_as_of` BERBEDA, umpan terbukti sehat. H6 LABEL `titik` DARI PEMANGGIL " +
      "TIDAK DIPERCAYA sebagai bukti umur: peran 'kini'/'histori72j' dihitung ulang dari `source_as_of`. " +
      "Pelanggaran mana pun → `missing_history` dengan klausa yang dilanggar ditulis apa adanya, BUKAN " +
      "`stabil`.\n" +
      "Angka 6 jam dan ±12 jam dikarang dari cadence kolektor kita (endpoint holder dipanggil per tick, jadi " +
      "6 jam sudah sangat longgar) DAN dari kenyataan bahwa endpoint histori pihak ketiga hanya menjanjikan " +
      "resolusi harian — BUKAN dioptimalkan pada outcome mana pun; belum ada satu pun kandidat yang dinilai " +
      "saat angka ini dibekukan. Entry tetap MATI: versi ini hanya untuk discovery + coverage audit.",
    universe:
      "solana/robinhood/bsc/base · HANYA data ≤ ts keputusan · mcap/FDV ≥ $1 jt (dasar dinyatakan) · likuiditas " +
      "≥ $50k · observed_peak as-of ≥ 3 hari lalu dari riwayat yang kita punya · holder wajib DUA pembacaan " +
      "endpoint yang lolos kontrak kesegaran H1–H6 · TANPA syarat apa pun tentang data SESUDAH sinyal",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      mcapMinUsd: 1_000_000, liqMinUsd: 50_000, dipMinPct: 50, dipMaksPct: 70, peakMinHari: 3,
      sidewaysJam: 72, sidewaysBarMenit: 60, sidewaysRangeMaks: 0.25,
      sidewaysCoverageMin: 0.9, sidewaysGapMaksJam: 2, recentMinJam: 24, priorMinJam: 48,
      holderEndpointMin: 2, holderHistoriJam: 72, holderKiniSegarJam: 6, holderHistoriTolJam: 12,
      narasiJendelaJam: 72, narasiButuhTesis: true,
      tp1Pct: 50, tp1Porsi: 1, slPct: 35, timeStopHari: 7, maturitySejak: "fill",
      modalUsd: 38, maksSlot: 1, samplingHashProspektif: true, entryAktif: false,
    },
  },
  {
    nama: "PY_WALLET_ROI", versi: "PY-WALLET-ROI-1", dibekukanPada: HARI(2026, 9, 17, 20), aktif: false, rancangan: true,  // = 18 Sep 03:00 WIB
    rationale:
      "Bab A3 'Wallet Ping' + rangkuman Space ponyin.id: smart wallet dinilai dari ROI, BUKAN win rate — " +
      "'win rate 30 % dengan ROI besar jauh lebih berharga', dan trader jago kadang sengaja merusak win rate " +
      "agar tidak di-copy. Ini BERTABRAKAN LANGSUNG dengan `walletProfit.ts:SARING_BAKU.minMenangPct = 50`. " +
      "Eksperimen mengubah TEPAT DUA hal dan tidak lebih: (a) lantai win rate 50 → 0, (b) peringkat memakai ROI " +
      "per dolar yang ditempatkan (tanpaTerbaik ÷ modal). Fitur kedua yang dicatat (belum jadi saringan): LEAD " +
      "TIME = median menit antara beli wallet dan puncak harga 6 jam berikutnya; materi mengklaim 2–15 menit. " +
      "Exit DIBEKUKAN mengikuti lengan WP/WPJ X1 yang sudah ada supaya hanya PEMILIHAN wallet yang berubah. " +
      "Harus mengalahkan DUA kontrol: wallet acak sepadan (WPK) dan papan lama dengan minMenangPct 50.",
    universe:
      "wallet di rh_tape (PnL eksak, basis utama) dan wb_tape Solana (perkiraan, wajib dilabeli — harga per " +
      "trade dari snapshot ±90 dtk, hasil-pw.md) · saringan lain SARING_BAKU tidak diubah",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      minMenangPct: 0, minTradeTutup: 5, minTokenUntung: 3, minHariAktif: 3,
      peringkat: "roi = tanpaTerbaik / modal", leadTimeMinMenit: 2, leadTimeMaksMenit: 15,
      spearmanMaksVsLama: 0.9, minWalletLolos: 10,
    },
  },
  {
    nama: "PY_WALLET_ROI", versi: "PY-WALLET-ROI-2", dibekukanPada: HARI(2026, 9, 17, 20), aktif: true,  // = 18 Sep 03:00 WIB
    rationale:
      "VERSI YANG BENAR-BENAR DIPAKAI KODE (papan `roi` di walletProfit.ts + lengan paper WR). PY-WALLET-ROI-1 " +
      "tetap terdaftar apa adanya sebagai pra-registrasi peta ponyin; versi ini berbeda pada DUA hal, keduanya " +
      "dibekukan SEBELUM papan ROI pertama terbit: (a) minTokenUntung 3 → 0, karena 'wajib ≥ 3 token untung' " +
      "adalah lantai win rate yang menyamar dan justru menghukum wallet ekor-gemuk yang dicari hipotesis ini " +
      "(hasil-pw.md: median 89 % PnL wallet pemenang dari SATU token); (b) jendela lead-time 6 j → 24 j supaya " +
      "memakai `puncakSetelah()` yang sudah ada beserta penjaga glitch harganya — klaim materi 2–15 menit tetap " +
      "diuji di dalam jendela itu. Peringkat = ROI bersih terealisasi per dolar yang dikerahkan (pnl ÷ modal, " +
      "BUKAN tanpaTerbaik) × √min(token unik, 10) sebagai konsistensi ringan. Satu-satunya lantai yang tersisa " +
      "adalah ROI per dolar > 0 — itu bukan win rate. Saringan lain (bot lewat kelas+keyakinan klasifikasiWallet, " +
      "infrastruktur, sniper blok-lahir, ≥ 5 posisi tertutup FIFO, ≥ 3 hari aktif, ukuran median $50–$5.000), " +
      "gerbang entry, ukuran $8 dan exit X1 SAMA PERSIS dengan WP — kode yang sama, supaya yang berbeda antara " +
      "kedua lengan hanya PEMILIHAN wallet. Pra-registrasi: docs/riset/RANCANGAN-WP-ROI.md, stop-budget 25 Sep.",
    universe:
      "wallet di tape yang sama dengan papan WP (rh_swap eksak; arc_tape/bsc_tape; wb_tape Solana mode " +
      "PERKIRAAN dan wajib dilabeli) · jendela 7 hari · kohort = 20 teratas papan ROI D−1, beku 24 jam",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU", "RugDalio"],
    nilai: {
      minMenangPct: 0, minTokenUntung: 0, minTradeTutup: 5, minHariAktif: 3,
      ukuranMinUsd: 50, ukuranMaksUsd: 5_000, roiPerDolarMin: 0,
      peringkat: "roi = (pnl / modal) * sqrt(min(nToken,10))", leadTimeJendelaJam: 24,
      leadTimeMinMenit: 2, leadTimeMaksMenit: 15, kohortN: 20, modalUsd: 8,
      minTokenUnikVonis: 30, irisanMaksPct: 80,
    },
  },
  {
    nama: "PY_FEEHIDUP", versi: "PY-FEEHIDUP-1", dibekukanPada: HARI(2026, 9, 17, 20), aktif: false, rancangan: true,  // = 18 Sep 03:00 WIB
    rationale:
      "Bab 2 'Global Fees' ponyin.id dalam versi yang BUKAN tautologi. Versi materinya (fee LP ÷ volume) sudah " +
      "kita buktikan tautologis bila tarif pool konstan (`kualitasVolume.ts:metrikFee`; hasil-volume.md §1.1 " +
      "426 token, §1.5 clawrena_fee rasio konstan 0,01000). Versi Space-nya berbeda: 'mcap 10.000 → minimal " +
      "gas fee 0,8–1 SOL' = LANTAI FEE KUMULATIF RELATIF MCAP. Karena fee = tarif × volume, pernyataan itu " +
      "setara dengan `volume kumulatif sejak lahir ÷ mcap` — penyebutnya mcap, bukan volume, jadi ia mengukur " +
      "sesuatu yang nyata. ARAHNYA BERLAWANAN dengan saringan wash lama kita (turnover ≥ 40 × likuiditas = " +
      "buruk, diukur −0,65 pp di hasil-j.md): Ponyin menghukum ekor RENDAH, kita menghukum ekor TINGGI. " +
      "Karena itu diukur DUA-EKOR sebagai LABEL di observasi_ledger, bukan gerbang. Pita 0,5/2/10/40 dikarang " +
      "dari membaca materi + pita saringan lama, BUKAN dioptimalkan pada outcome.",
    universe:
      "token dengan ≥ 30 swap di tape (wb_tape/rh_swap/arc_swap) DAN mcap terbaca; kegagalan cakupan dilaporkan " +
      "apa adanya (tidak diisi nol). Kolektor swap hidup 17 Sep → horizon 24 j/7 hari akan BELUM CUKUP DATA berminggu-minggu.",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      minSwap: 30, pitaMati: 0.5, pitaRendah: 2, pitaWajar: 10, pitaTinggi: 40,
      horizonJam: "6/24/168", selisihMinPp: 2, cakupanMinPct: 40,
    },
  },
  {
    nama: "PY_SCALP4", versi: "PY-SCALP4-1", dibekukanPada: HARI(2026, 9, 17, 20), aktif: false, rancangan: true,  // = 18 Sep 03:00 WIB
    rationale:
      "Bab A7 'Instant Scalping' ponyin.id: empat saringan new pair dengan ATURAN HITUNG 'kena ≥ 2 → skip, " +
      "kena 1 → jalan'. Yang baru bagi kita BUKAN tiap saringan (tiga dari empat sudah ada terpisah) melainkan " +
      "aturan hitungnya. Padanan observable: (1) freshWalletRate ≥ 40 % sebagai proksi 'wallet didanai < 1 hari'; " +
      "(2) median USD top-10 holder < $150 sebagai proksi 'top holder < 0,2 SOL' (memakai ambang " +
      "minNominalTopHolderUsd yang sudah ada); (3) harga ≥ 3 × snapshot pertama sebagai proksi 'sudah ngepump " +
      "sejak deploy'; (4) sniperRate ≥ 35 % sebagai PENGGANTI syarat kongesti jaringan — kita TIDAK punya fee " +
      "jaringan per tx di satu pun tabel, jadi ini PENYIMPANGAN dari materi yang harus ikut dilaporkan, bukan " +
      "padanan. Diukur sebagai LABEL PY4=0..4, tanpa membuka posisi. HIPOTESIS NOL KUAT: hasil-j.md sudah " +
      "mengukur bahwa menumpuk saringan higiene MEMPERBURUK hasil (−8,17 % → −10,55 % → −13,09 %), jadi " +
      "rancangan ini sengaja diprioritaskan paling bawah bersama PY_DEXPAID.",
    universe: "token umur pool ≤ 60 mnt di solana/robinhood/bsc/base dengan keempat fitur terbaca; fitur hilang → kelompok UNKNOWN sendiri (BUKAN dianggap lolos)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      umurMaksMenit: 60, freshWalletMinPct: 40, medianTop10MaksUsd: 150, pumpKelipatanMin: 3,
      sniperMinPct: 35, skipBilaKena: 2, selisihMinPp: 2, cakupanMinPct: 50,
    },
  },
  {
    nama: "PY_DEXPAID", versi: "PY-DEXPAID-1", dibekukanPada: HARI(2026, 9, 17, 20), aktif: false, rancangan: true,  // = 18 Sep 03:00 WIB
    rationale:
      "Bab 5 'Dex Paid, Ads & Boost' ponyin.id: yang menentukan bukan ADA-nya visibilitas berbayar melainkan " +
      "KAPAN — dipasang di awal launch = dev serius; muncul mendadak SESUDAH pump besar = sinyal distribusi. " +
      "`semesta30.ts:skorAtensi` sudah memberi −1 untuk `hanyaBoost` tetapi TANPA DIMENSI WAKTU; kalau boost " +
      "AWAL ternyata positif, penalti sekarang menghukum kelompok yang salah. Kelas: AWAL = kemunculan berbayar " +
      "pertama ≤ 6 j sesudah pair lahir DAN harga ≤ 1,5 × harga pertama; LAMBAT = terjadi saat harga sudah " +
      "≥ 3 × harga pertama; TENGAH = selebihnya. HANYA KE DEPAN: `dex_trending` baru hidup ±16 Sep 2026, dan " +
      "bendera dexPaidAd/dexPaidBoost di gmgn_json TANPA CAP WAKTU — memakainya untuk retro = look-ahead.",
    universe: "token yang muncul di dex_trending sumber ds:boost-* pada periode observasi, plus kelompok pembanding tanpa boost yang sepadan tier likuiditas & umur (1:1)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: {
      awalMaksJam: 6, awalHargaMaksKelipatan: 1.5, lambatHargaMinKelipatan: 3,
      horizonJam: "6/24/72", minTokenBoost: 30, selisihMinPp: 5, hanyaKeDepan: true, minggMinObservasi: 3,
    },
  },
  {
    nama: "BD_SUMBER", versi: "BD-1", dibekukanPada: HARI(2026, 9, 18, 15), aktif: false, rancangan: true,  // = 18 Sep 22:00 WIB
    rationale:
      "Ambang untuk sumber luar grup MEMEBADI (TokenScan/BADIDOG) DIBEKUKAN SEBELUM satu pun call mereka terukur " +
      "— saat baris ini ditulis n = 0, jadi tidak mungkin dipilih setelah melihat hasil. Sumber berstatus `catat-saja` " +
      "(config badi.status) sampai >= 20 call yang KITA LIHAT LANGSUNG terukur (dari_klaim = 0; kartu pamer " +
      "'28.8x Called at' tidak pernah ikut menghitung). Naik ke kartu-sinyal hanya bila, pada >= 20 call terukur: " +
      "hit >= 2x dalam 72 j >= 35 % DAN rug/-90 % 7 hari <= 25 % DAN >= 60 % call layak dieksekusi $8-$38 " +
      "(biaya pulang-pergi <= 8 %) DAN hit >= 2x mereka >= 1,2x baseline token seumur pada periode yang sama. " +
      "Varian paper BD hanya sesudah kartu berjalan >= 7 hari. STOP: hit >= 2x < 25 % pada n >= 40, atau rug > 40 %, " +
      "atau jeda median pesan->terima > 120 dtk (tidak bisa dieksekusi), atau >= 3 kasus CA yang tidak pernah " +
      "terpetakan ke token nyata — sumber dikembalikan ke catat-saja dan tidak dicoba lagi tanpa data baru.",
    universe: "semua pesan MEMEBADI yang terbaca sesi pemilik, seluruh topik, tanpa penyaringan mcap/chain",
    kasusDesainDilihat: ["kartu pamer $XP 28.8x Called at $61.75K (satu-satunya contoh yang pernah kami lihat)"],
    nilai: { minCallTerukur: 20, minHit2xPct: 35, maksRugPct: 25, minLayakEksekusiPct: 60, minRasioBaseline: 1.2, maksJedaDetik: 120, stopHit2xPct: 25, stopN: 40, stopRugPct: 40 },
  },
  {
    nama: "BD_DIP2TAHAP", versi: "BD-2", dibekukanPada: BEKU(2026, 9, 18, 11, 0), aktif: true,   // = 18 Sep 18:00 WIB
    rationale:
      "ALUR MEMEBADI DIKODEKAN APA ADANYA (perintah pemilik: 'pelajari cara kerja bot mereka, lalu pakai'). Ini BUKAN " +
      "varian hasil optimasi kami: semesta, 8 gerbang fast, pemicu entry dan exit memakai ANGKA MEREKA yang tersurat di " +
      "riwayat grup (docs/riset/memebadi-cara-kerja.md §2 provenance, §3 alur, §5 pelajaran entri, §6 tiga pola). " +
      "Gerbang fast: likuiditas hard $10k (kartu 15 Sep; versi 6 Sep $6k diuji sebagai lengan sensitivitas) / soft $20k; " +
      "liq/MC >= 3 %; marketcap_range $40k-$500k; top10 WARN > 30 % (warn TIDAK PERNAH menolak); churn_bot > 5 swap/holder/jam " +
      "ATAU vol24/MC > 10x; renounced; extensions; rugcheck. Satu tanda silang = REJECT. Gerbang WAJIB yang tidak terukur = " +
      "UNKNOWN -> status `observasi`, TIDAK PERNAH lolos; gerbang WARN yang tidak terukur tidak memblokir. Entry = Pola 1 + " +
      "Pola 2 berurutan: dip 50-80 % dari ATH TERAMATI AS-OF (> 80 % batal) + volume 1 jam masih hidup, lalu support DUA TAHAP " +
      "(sentuh zona -> JANGAN beli -> valid bila memantul +3 % dengan konfirmasi volume 5 mnt dua bar, batal bila jebol -3 %), " +
      "TTL masuk 120 dtk dengan tiruan limit order 'isi hanya bila harga <= pemicu + 1 %'. Exit mereka: TP 2x jual 75 %, moonbag " +
      "25 % trailing 40 %, CL -50 % dua bacaan harga terburuk, churn exit vol24/MC > 20x, likuiditas ditarik, horizon 7 hari. " +
      "ANGKA KAMI (dokumen tidak menyebut, tidak boleh disetel ulang sesudah hasil -> BD-3): volume 1 jam 'hidup' = >= 25 % " +
      "puncak vol 1 j sejak lahir; konfirmasi 5 mnt = 2 bar >= median 5 mnt 60 menit sebelum sentuhan; trailing moonbag 40 %; " +
      "likuiditas ditarik = < 50 % puncak sejak masuk; sentuhan kadaluarsa 6 jam; rugcheck = skorRug keras ATAU skor >= 60. " +
      "BIAYA: klaim 1-2 % di dokumen studi DITOLAK — kurva-quote.md mengukur 5,12-9,78 % roundtrip quote pada likuiditas " +
      "$17-37k (pita semesta BD), jadi model biaya BD memakai pita likuiditas terukur + $0,207 biaya tetap per tx. " +
      "PENGAKUAN BIAS: 12 token kronologi dokumen studi (XP, GB, RYLO, HUHCAT, S, FATPARROT, CMDT, WIFBIKE, SPORTS, MOBI, " +
      "NUT, LCAT, ZEREBLAST, BIKETYSON) SUDAH dilihat saat ambang ini dikarang — backtest 15 hari adalah EKSPLORASI DESAIN, " +
      "dan evaluasi hanya sah dari baris observasi_ledger varian BD yang dicatat SESUDAH waktu pembekuan ini. " +
      "Pra-registrasi penuh: docs/riset/RANCANGAN-BD.md.",
    universe:
      "Solana; pasangan baru / token umur <= 72 j; MC $40k-$500k; sumber kandidat baru|trending|xsebut(>=3 akun X unik)|kol|badi(backfill=0)",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "XP", "GB", "RYLO", "HUHCAT", "S", "FATPARROT", "CMDT", "WIFBIKE", "SPORTS", "MOBI", "NUT", "LCAT", "ZEREBLAST", "BIKETYSON",
    ],
    nilai: {
      umurMaksJam: 72, mcapMinUsd: 40_000, mcapMaksUsd: 500_000,
      liqHardUsd: 10_000, liqSoftUsd: 20_000, liqMcMinPct: 3, top10WarnPct: 30,
      churnSwapPerHolderJam: 5, churnVolMcKali: 10, churnExitVolMcKali: 20, rugSkorMaks: 60,
      xSebutMinAkun: 3, dipMinPct: 50, dipMaksPct: 80, vol1jHidupPct: 25,
      pantulPct: 3, jebolPct: 3, konfirmasiBar: 2, konfirmasiBarMenit: 5, konfirmasiBaselineMenit: 60,
      sentuhKadaluarsaJam: 6, ttlDetik: 120, isiMaksDiAtasPemicuPct: 1,
      tpKali: 2, tpPorsi: 0.75, moonbagTrailPct: 40, clPct: 50, clBacaan: 2,
      liqDitarikPct: 50, horizonHari: 7, supportMinSkor: 40, supportTolPct: 2,
      modalUsd: 38, modalBandingUsd: 8,
    },
  },
  {
    nama: "BP_PLAN", versi: "BP-1", dibekukanPada: BEKU(2026, 9, 18, 11, 30), aktif: false,   // = 18 Sep 18:30 WIB; DIGANTI BP-2 19 Sep (tetap terdaftar & beku, baris badi_plan BP-1 tetap terbaca)
    rationale:
      "MENGIKUTI CALL GRUP MEMEBADI APA ADANYA — perintah pemilik 18 Sep 2026: 'ikuti saran dia gunakan saldo yang ada " +
      "per posisi 20 dolar test. ikuti tp dan SL yang dikasi dan ambil di yang scenario B yang agak dalam'. Ini BUKAN " +
      "varian hasil optimasi kami dan sengaja TIDAK memakai saringan strategi kami sendiri (skor rug, daftar hijau, umur " +
      "token, anti-kejar konfluensi): menambahkannya akan membuat sinyal mereka tidak pernah tereksekusi sehingga uji " +
      "pemilik tidak menjawab apa pun. SATUAN SINYAL = call pemilik grup (Badidoyo) di topik 'CA grade A' + kalimat " +
      "instruksinya; alert BADI ALPHA yang tidak naik ke grade A BUKAN sinyal BP. ZONA: huruf skenario mereka TIDAK " +
      "konsisten ($LCAT A = beli di support & B = breakout; gambar DOG A = Base Reclaim & B = Deep Discount), jadi yang " +
      "dipakai adalah JENIS (support/pullback/dip/flush vs breakout/reclaim) lalu zona TERENDAH di antara yang berjenis " +
      "support; tanpa skenario support sama sekali, zona terendah apa pun jenisnya. EXIT: TP & SL dari teks rencana " +
      "mereka apa adanya; bila rencana tidak menyebut, kebiasaan grup TP +100 % jual 75 %, moonbag 25 %, CL -50 % " +
      "(ditandai sumberTpSl='bawaan_grup' di kartu). Porsi jual tidak pernah mereka tulis -> 75 % dibagi RATA ke semua " +
      "TP, moonbag 25 %. TANPA time-stop buatan kami. " +
      "ANGKA KAMI (bukan angka mereka, tidak boleh disetel ulang sesudah melihat hasil -> BP-2): trailing moonbag 40 %, " +
      "kedaluwarsa rencana 24 jam, toleransi isi 1 % di atas batas atas zona, last look tunda bila umpan vs pool beda >= 2x, " +
      "jendela kalimat instruksi 90 menit, umur kartu TRADING PLAN yang boleh dipakai 12 jam. " +
      "PENYIMPANGAN YANG DIAKUI: stop sebagian rencana mereka berbasis CLOSE candle 15m, sedangkan SL paper kami berbasis " +
      "SENTUHAN harga -> kami keluar LEBIH CEPAT daripada rencana mereka, jadi hasil BP cenderung UNDERSTATE rencana itu. " +
      "PENGAKUAN BIAS: tujuh rencana teks (pill, ZEREBLAST, UNIPCS, DOG, LCAT, ROOM, XP) dan 16 kartu RINGKASAN HARIAN " +
      "SUDAH dilihat saat aturan ini ditulis; evaluasi hanya sah dari baris badi_plan yang dicatat SESUDAH pembekuan ini. " +
      "Pra-registrasi penuh: docs/riset/RANCANGAN-BP.md.",
    universe:
      "Solana; CA yang ditempel pemilik grup MEMEBADI di topik 'CA grade A' (121 dari 197 pesan topik itu), tanpa " +
      "penyaringan mcap/likuiditas/umur dari pihak kami",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "pill", "ZEREBLAST", "UNIPCS", "DOG", "LCAT", "ROOM", "XP", "RINGKASAN HARIAN 3-18 Sep",
    ],
    nilai: {
      modalUsd: 20, maksPosisi: 2, kedaluwarsaJam: 24, remRugiTotalUsd: 20, remRugiHarianUsd: 20,
      tpKaliBawaanPct: 100, tpPorsiBawaan: 0.75, moonbagPorsi: 0.25, clBawaanPct: 50,
      trailingMoonbagPct: 40, toleransiZonaPct: 1, tolakBedaHargaKali: 2,
      jendelaInstruksiMenit: 90, umurKartuJam: 12, tfKonfirmasi: "15m",
      liqMinLiveUsd: 10_000, impactMaksPct: 5,
    },
  },
  {
    nama: "PR_PLAN", versi: "PR-1", dibekukanPada: BEKU(2026, 9, 18, 20, 58), aktif: false,   // = 19 Sep 03:58 WIB; DIGANTI PR-2 19 Sep (tetap terdaftar & beku, baris rencana_bot PR-1 tetap terbaca)
    rationale:
      "PENULIS RENCANA — perintah pemilik 19 Sep 2026: 'tiru cara grup MEMEBADI sepenuhnya oleh BOT: alpha dari banyak " +
      "sumber kita sendiri, forensik bot, bot MENULIS TRADING PLAN (level support + Fibonacci), kartu ke pemilik'. " +
      "Berbeda dari BP (yang MENYALIN rencana mereka) dan dari BD (yang menyalin MESIN ENTRY mereka): PR menulis " +
      "rencananya SENDIRI dengan cara mereka menggambar level. SEMESTA: token yang muncul di >= 1 sumber alpha kita " +
      "dalam 24 jam (kol_alert beli, dex_trending, semesta30, x_sebut, tesis_ledger, badi_pesan backfill=0) DAN tidak " +
      "REJECT pada 8 gerbang cepat BD; gerbang wajib yang tidak terukur tetap UNKNOWN (dicetak ❔, TIDAK PERNAH ✅ dan " +
      "tidak pernah disebut lolos di kartu). LEVEL (satuan MARKET CAP, lilin 15 m, 48 jam, as-of): (a) retest breakout = " +
      "pivot high yang sudah ditembus close >= +2 % dan kini di bawah harga; (b) pangkal impuls = low lilin pembuka " +
      "lompatan >= 1,3x dalam <= 8 lilin; (c) dasar rentang = bin volume terbanyak (40 bin) yang low-nya diuji >= 2x. " +
      "Zona = level +/- 5 %. Konfluensi fib 0,5/0,618/0,786 dari impuls terakhir dengan toleransi 3 %; berimpit 0,618 = " +
      "label MAJOR (label saja, bukan skor — skor support.ts TIDAK disentuh). SKENARIO: A retest dangkal (level " +
      "tertinggi di bawah harga), B pullback dalam (level terdalam masih di atas invalidasi = low impuls), C kejar di " +
      "atas resistance terdekat; konfirmasi = close 15 m di atas batas bawah zona, SL = close 15 m di bawah level " +
      "struktur berikutnya - 3 %, TP1-3 = resistance berikutnya/ATH jendela, R:R < 1,5 => SKIP. Ukuran <= 1-2 % " +
      "likuiditas pool; likuiditas tidak terukur => ukuran tidak dihitung. " +
      "ANGKA KAMI (dokumen grup tidak menyebutnya; meleset => PR-2, bukan edit di tempat): zona +/- 5 %, toleransi fib " +
      "3 %, R:R minimum 1,5, pivot n=2, 40 bin volume, impuls <= 8 lilin & >= 1,3x, breakout >= +2 %, buffer SL 3 %, " +
      "dedup level 3 %, minimum 32 lilin 15 m, horizon pelacak hasil 48 jam. " +
      "PELACAK HASIL: per skenario ditandai zona tersentuh (A/B dari atas lewat low, C dari bawah lewat high) lalu mana " +
      "duluan TP1 (high) atau SL (CLOSE 15 m, aturan kartu); satu lilin kena keduanya => dicatat SL (konservatif). " +
      "PENGAKUAN BIAS: kartu rencana DOG/LCAT/XP grup SUDAH dilihat saat cara menggambar level ini dikarang, jadi " +
      "kecocokan angka pada token-token itu adalah EKSPLORASI DESAIN, bukan validasi. Evaluasi hanya sah dari baris " +
      "rencana_bot yang ditulis SESUDAH waktu pembekuan ini. PAPER & KARTU SAJA: tidak pernah membuka posisi.",
    universe:
      "Solana; token yang muncul di >= 1 sumber alpha internal dalam 24 jam; tanpa batas umur token; gerbang cepat BD " +
      "bukan REJECT; lilin 15 m GMGN >= 32 bar dan pasokan (mcap/harga) terukur",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "DOG", "LCAT", "XP", "HUHCAT", "rencana TRADING PLAN MEMEBADI 15-18 Sep",
    ],
    nilai: {
      jamSumber: 24, lilinMenit: 15, lilinJumlah: 192, minBar: 32, zonaLebarPct: 5, tolFibPct: 3, rrMin: 1.5,
      pivotN: 2, binVolume: 40, impulsMaksBar: 8, impulsMinKali: 1.3, breakoutMinPct: 2, slBufferPct: 3,
      dedupPct: 3, horizonLacakJam: 48, maksTokenPerTick: 12, maksKartuPerJam: 4, dedupJam: 6, modalUsd: 0,
    },
  },
  {
    nama: "PR_PLAN", versi: "PR-2", dibekukanPada: BEKU(2026, 9, 19, 13, 17), aktif: false,   // waktu nyata penulisan (UTC) = 19 Sep 20:17 WIB; DIGANTI PR-3 19 Sep (tetap terdaftar & beku)
    rationale:
      "PR-2 menggantikan PR-1 karena DUA bukti baru dari pemilik grup MEMEBADI (Badidoyo). " +
      "(1) ARAH FIB: chart RICH 11 Sep 13:06 WIB (data/badi-media/badi-alpha/1475.jpg) — ia menggambar retracement dengan " +
      "0 = DASAR impuls ($1,46K) dan 1 = PUNCAK ($134K): 0,786 $106K, 0,618 $83,6K, 0,5 $67,9K, 0,382 $52,3K, 0,236 $32,8K " +
      "(disorot); harga menembus 0,236 => ia menulis SKIP. PR-1 mengukur dari PUNCAK (arah sebaliknya) dan tidak punya " +
      "0,236, sehingga hitungan fib PR-1 (mis. CDOG, juicelee) TIDAK sebanding dengan miliknya. PR-2: level(r) = dasar + " +
      "r x (puncak - dasar), r = 0,236/0,382/0,5/0,618/0,786; dasar = LOW SUMBU terendah sampai dengan puncak, puncak = " +
      "HIGH SUMBU tertinggi as-of (PR-1 memakai close). Konfluensi = tengah zona struktur berjarak <= 3 % dari sebuah " +
      "level. MAJOR = berimpit 0,5 ATAU 0,618 — pilihan MAJOR ini TITIK AWAL, BUKAN TEMUAN (kartu grup menyebut 'fib " +
      "0.618' sebagai MAJOR; 0,5 kami tambahkan tanpa data) dan harus dinilai dari hasil. strukturHabis = MC as-of di " +
      "bawah 0,236 => skenario beli-di-support (A dan B) TIDAK diterbitkan dari impuls itu (SKIP beralasan); C (kejar di " +
      "atas resistance) tetap dinilai karena bukan beli-di-support. " +
      "(2) POOL MUDA: COINCAT 19 Sep 19:36 WIB (pool 80 menit) — PR-1 menjawab 'data kurang: 22 lilin 15 m (minimum 32)' " +
      "padahal Badidoyo menggambar support $45K dari +/- 12 lilin (konsolidasi tepat sesudah migrasi = pangkal impuls). " +
      "PR-2: lilin 15 m < 32 => lilin 5 m (>= 24) => lilin 1 m (>= 30), jeda 1,5 dtk; semua kurang => TIDAK ADA RENCANA. " +
      "Resolusi dicatat di rencana & kartu ('pool muda, level lebih rapuh'); konfirmasi/SL kartu memakai resolusi itu. " +
      "PANGKAL IMPULS kini = MEDIAN close lilin KONSOLIDASI (lilin bersebelahan dengan lilin pangkal yang close-nya " +
      "dalam +/- 10 % badan-bawah lilin pangkal), bukan low satu lilin; dan 'lompatan terbesar' kini = kenaikan market " +
      "cap terbesar dalam USD (<= 8 lilin, >= 1,3x), bukan rasio terbesar — pada COINCAT nyata rasio terbesar jatuh di " +
      "bonding curve $3k->$20k, bukan lompatan $45K->$200K yang digambar Badidoyo. Level terdalam (B) sah bila batas atas zonanya di " +
      "atas invalidasi (dasar sumbu) DAN tidak di bawah pangkal impuls (level di bawahnya milik struktur sebelumnya, " +
      "mis. retest bonding curve $7k pada COINCAT). Selebihnya SAMA dengan PR-1 (semesta, gerbang cepat, retest breakout, simpul " +
      "volume, zona +/- 5 %, R:R >= 1,5, SL, TP, pelacak hasil). Pelacak hasil tetap membaca lilin 15 m. " +
      "ANGKA KAMI (tanpa data; meleset => PR-3): minimum 24 lilin 5 m / 30 lilin 1 m, pita konsolidasi 10 %, MAJOR 0,5. " +
      "PENGAKUAN BIAS: RICH, COINCAT, CDOG, juicelee SUDAH dilihat saat PR-2 dikarang => kecocokan pada token itu = " +
      "eksplorasi desain. Evaluasi hanya sah dari baris rencana_bot ber-versi PR-2 sesudah waktu pembekuan; rekap " +
      "/rencana memisahkan PR-1 dan PR-2. PAPER & KARTU SAJA.",
    universe:
      "Solana; token yang muncul di >= 1 sumber alpha internal dalam 24 jam; tanpa batas umur token; gerbang cepat BD " +
      "bukan REJECT; lilin GMGN 15 m >= 32, atau 5 m >= 24, atau 1 m >= 30; pasokan (mcap/harga) terukur",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "DOG", "LCAT", "XP", "HUHCAT", "rencana TRADING PLAN MEMEBADI 15-18 Sep", "RICH", "COINCAT", "CDOG", "juicelee",
    ],
    nilai: {
      jamSumber: 24, lilinMenit: 15, lilinJumlah: 192, minBar: 32, minBar5m: 24, minBar1m: 30, zonaLebarPct: 5, tolFibPct: 3,
      rrMin: 1.5, pivotN: 2, binVolume: 40, impulsMaksBar: 8, impulsMinKali: 1.3, konsolidasiPct: 10, breakoutMinPct: 2,
      slBufferPct: 3, dedupPct: 3, horizonLacakJam: 48, maksTokenPerTick: 12, maksKartuPerJam: 4, dedupJam: 6, modalUsd: 0,
      fibArah: "dasar=0,puncak=1", fibRasio: "0.236/0.382/0.5/0.618/0.786", fibMajor: "0.5/0.618", fibHabis: 0.236, lompatanUkuran: "usd",
    },
  },
  {
    nama: "BP_PLAN", versi: "BP-2", dibekukanPada: BEKU(2026, 9, 19, 13, 47), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 20:47 WIB
    rationale:
      "BP-2 = BP-1 + PORSI TP MENGIKUTI RENCANA MEREKA. PERUBAHAN PERILAKU LIVE ATAS PERINTAH PEMILIK 19 Sep 2026: " +
      "'ikuti cara bot dia yang kamu lihat barusan' — TRADING PLAN bot MEMEBADI $COINCAT (gambar 19 Sep 20:14 WIB, " +
      "data/badi-media/general/3931.jpg). Format baru mereka: tiga zona Aggressive/Standard/Conservative (MC), Hard SL + " +
      "Soft SL, TP1 jual 30 % / TP2 jual 30 % / TP3 jual 25 % / Runner 15 % 'trail SL ke breakeven after TP2', ukuran " +
      "maks 2-3 % portofolio. BP-1 menulis 'porsi jual tidak pernah mereka tulis -> 75 % dibagi rata, moonbag 25 %'; " +
      "kini mereka MENULISNYA, jadi: bila rencana memuat porsi -> dipakai PERSIS sebagai persen KUANTITAS AWAL " +
      "(30+30+25 = 85 %, sisa 15 % runner; mesin posisi memakai porsi-dari-sisa sehingga dikonversi 30 % / 42,86 % / " +
      "62,5 %); bila rencana menulis breakeven sesudah TP-n -> trailing & lantai impas baru aktif sesudah TP ke-n " +
      "(kv uji_posisi: trailingSetelahTp = n, lantaiProfitPct = 0, TANPA time-stop); bila rencana TIDAK memuat porsi -> " +
      "perilaku BP-1 apa adanya (kartu menulis 'porsi bawaan'). ZONA: tiga zona format baru semuanya berjenis support; " +
      "zona terdalam = Conservative -> varian BP (perintah pemilik tetap 'yang agak dalam', dan pemilik grup sendiri " +
      "menyorot Conservative); Aggressive -> BPa paper. SL = HARD SL; SOFT SL hanya DICATAT sebagai label (syaratnya " +
      "'break trendline + volume spike sell' tidak bisa dieksekusi mesin sentuhan-harga kami) — penyimpangan yang diakui. " +
      "Rencana yang sudah ANTRE/TERISI TIDAK diubah otomatis; satu-satunya jalur ubah = alat src2/alat/bp-perbarui-porsi.ts " +
      "untuk baris ANTRE (menolak TERISI), dijalankan koordinator. Selebihnya SAMA dengan BP-1 (satuan sinyal, modal $20, " +
      "kedaluwarsa, toleransi zona, last look, trailing moonbag 40 % = ANGKA KAMI). " +
      "PENGAKUAN BIAS: rencana COINCAT 19 Sep SUDAH dilihat saat BP-2 ditulis; evaluasi hanya sah dari baris badi_plan " +
      "ber-versi BP-2 sesudah pembekuan ini.",
    universe:
      "Solana; CA yang ditempel pemilik grup MEMEBADI di topik 'CA grade A', tanpa penyaringan mcap/likuiditas/umur dari pihak kami",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "pill", "ZEREBLAST", "UNIPCS", "DOG", "LCAT", "ROOM", "XP", "RINGKASAN HARIAN 3-18 Sep", "COINCAT",
    ],
    nilai: {
      modalUsd: 20, maksPosisi: 2, kedaluwarsaJam: 24, remRugiTotalUsd: 20, remRugiHarianUsd: 20,
      tpKaliBawaanPct: 100, tpPorsiBawaan: 0.75, moonbagPorsi: 0.25, clBawaanPct: 50,
      trailingMoonbagPct: 40, toleransiZonaPct: 1, tolakBedaHargaKali: 2,
      jendelaInstruksiMenit: 90, umurKartuJam: 12, tfKonfirmasi: "15m",
      liqMinLiveUsd: 10_000, impactMaksPct: 5,
      porsiDariRencana: true, porsiSatuan: "kuantitas-awal", slDipakai: "hard", softSl: "label", runnerBeDariRencana: true,
    },
  },
  {
    nama: "PR_PLAN", versi: "PR-3", dibekukanPada: BEKU(2026, 9, 19, 13, 47), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 20:47 WIB
    rationale:
      "PR-3 menggantikan PR-2 atas PERINTAH PEMILIK 19 Sep 2026 'ikuti cara bot dia yang kamu lihat barusan' — TRADING PLAN " +
      "bot MEMEBADI $COINCAT (data/badi-media/general/3931.jpg): Entry Zones Aggressive $140-155K 'near VWAP + 50 % retrace " +
      "dari ATH, higher low support' / Standard $125-140K '0,618 fib retrace, volume cluster' / Conservative $110-125K " +
      "'0,786 fib, ATL second base + trendline support'; Hard SL $95K 'break VWAP + lower low', Soft SL $105K 'break " +
      "trendline naik, volume spike sell'; TP1 $200K jual 30 % (retest ATH), TP2 $280K jual 30 % (ekstensi fib 1,618), TP3 " +
      "$400K jual 25 %, Runner 15 % trail SL ke breakeven sesudah TP2; ukuran maks 2-3 % portofolio. " +
      "KONVENSI FIB PR-3: RETRACE DIUKUR DARI PUNCAK impuls TERAKHIR (level = puncak - r x (puncak - dasar), r = 0,5 / " +
      "0,618 / 0,786; makin dalam makin besar r) — ditulis eksplisit di kartu ('retrace 0,618 dari puncak'). Ini hampir " +
      "simetris dengan cara gambar Badidoyo di PR-2 (r dari dasar = 1 - r dari puncak) tetapi BUKAN himpunan level yang " +
      "sama, jadi hasil PR-2 dan PR-3 tidak dicampur. IMPULS TERAKHIR = zigzag mundur dari high sumbu tertinggi as-of: " +
      "dasar = low terendah sebelum ada lilin lebih awal yang high-nya >= dasar x 1,25, kaki >= 1,3x dan >= 3 lilin. Zona = level +/- 5 % " +
      "(zona lebih dalam dipotong agar tidak menimpa). RATIONALE DIHITUNG, bukan ditempel: level struktur PR-2 " +
      "(retest-breakout / pangkal impuls / dasar rentang) yang tengahnya di dalam zona, klaster volume (bin >= 2x rata-rata), " +
      "VWAP berjangkar dari awal impuls (Sigma tipikal x volume / Sigma volume; volume nol => null, 'VWAP tidak terukur'), " +
      "higher-low terakhir; tanpa satu pun => 'fib saja (lemah)' (tetap dilacak agar bisa dibandingkan). HARD SL = 3 % di " +
      "bawah penyangga tertinggi (level struktur / VWAP / dasar impuls) yang masih di bawah zona Conservative; SOFT SL = " +
      "trendline naik (dasar impuls -> higher-low) atau higher-low terakhir di antara Hard SL dan zona Conservative + " +
      "syarat lilin merah bervolume >= 2x rata-rata 20 lilin — LABEL SAJA, pelacak memakai Hard SL. TP1 = resistance " +
      "terdekat di atas harga / ATH; TP2 = ekstensi 1,618 dari impuls (dasar + 1,618 x rentang) atau resistance berikutnya " +
      "bila lebih dekat; TP3 = ekstensi berikutnya (2,618) dibulatkan ke angka psikologis bila selisih <= 10 %; tiap TP >= " +
      "10 % di atas TP sebelumnya. PORSI 30/30/25 dari kuantitas AWAL + runner 15 %, stop sisa ke breakeven sesudah TP2. " +
      "R:R per zona per TP terhadap Hard SL; zona SKIP bila R:R ke TP1 < 1,5, MC sudah di bawah zona, atau MC <= Hard SL " +
      "(strukturHabis). 'Kejar di atas resistance' (C) tetap DINILAI tetapi hanya catatan SKIP. PELACAK: per zona -> " +
      "tersentuh? -> TP1/TP2/TP3 vs Hard SL (close), hasil berbobot porsi dalam R (runner sesudah TP3 dinilai 0 R, stop " +
      "breakeven = 0 R untuk sisa); rekap /rencana per versi. Catatan ukuran: maks 2-3 % portofolio DAN <= 1-2 % " +
      "likuiditas pool, pakai yang lebih kecil. Selebihnya SAMA dengan PR-2 (semesta, gerbang cepat, mundur resolusi 15 m " +
      "-> 5 m -> 1 m, level struktur, tanpa look-ahead). " +
      "ANGKA KAMI (tanpa data; meleset => PR-4): zigzag 25 %, klaster 2x, jarak TP 10 %, pembulatan psikologis 10 %, " +
      "volume Soft SL 2x, MAJOR = zona 0,618 berkonfluensi (TITIK AWAL, bukan temuan — mereka menyebutnya 'sweet spot'). " +
      "PENGAKUAN BIAS: rencana COINCAT mereka SUDAH dilihat dan PR-3 dicoba pada COINCAT nyata saat dikarang => kecocokan " +
      "pada token itu = eksplorasi desain. Evaluasi hanya sah dari baris rencana_bot ber-versi PR-3 sesudah pembekuan. " +
      "PAPER & KARTU SAJA.",
    universe:
      "Solana; token yang muncul di >= 1 sumber alpha internal dalam 24 jam; tanpa batas umur token; gerbang cepat BD " +
      "bukan REJECT; lilin GMGN 15 m >= 32, atau 5 m >= 24, atau 1 m >= 30; pasokan (mcap/harga) terukur; ada impuls >= 1,3x",
    kasusDesainDilihat: [
      ...KASUS_DESAIN_DILIHAT,
      "DOG", "LCAT", "XP", "HUHCAT", "rencana TRADING PLAN MEMEBADI 15-18 Sep", "RICH", "COINCAT", "CDOG", "juicelee",
      "TRADING PLAN bot MEMEBADI COINCAT 19 Sep (3931.jpg)",
    ],
    nilai: {
      jamSumber: 24, lilinMenit: 15, lilinJumlah: 192, minBar: 32, minBar5m: 24, minBar1m: 30, zonaLebarPct: 5, tolFibPct: 3,
      rrMin: 1.5, pivotN: 2, binVolume: 40, impulsMaksBar: 8, impulsMinKali: 1.3, konsolidasiPct: 10, breakoutMinPct: 2,
      slBufferPct: 3, dedupPct: 3, horizonLacakJam: 48, maksTokenPerTick: 12, maksKartuPerJam: 4, dedupJam: 6, modalUsd: 0,
      fibArah: "retrace-dari-puncak", fibRasio: "0.5/0.618/0.786", zona: "Aggressive/Standard/Conservative",
      zigzagPct: 25, impulsMinBar: 3, klasterVolKali: 2, tpJarakMinPct: 10, softSlVolKali: 2,
      porsiTp: "30/30/25", porsiRunner: 15, runnerBeSetelahTp: 2, ekstensiTp: "1.618/2.618/4.236", slPelacak: "hard",
    },
  },
  {
    nama: "PIPA", versi: "PIPA-1", dibekukanPada: BEKU(2026, 9, 19, 2, 53), aktif: true,   // waktu nyata penulisan (UTC)
    rationale:
      "PIPA TERPADU FASE 1 — perintah pemilik 19 Sep 2026: 'kita sudah memiliki banyak strategy, hanya perlu " +
      "menggabungkannya menjadi 1'. Fase ini HANYA lem: tidak ada logika strategi baru, tidak ada posisi. " +
      "ATURAN MASUK TOPIK ALPHA: token berkartu bila (i) muncul di >= 2 KELUARGA sumber berbeda dalam 24 jam " +
      "(A beli nyata: kol_alert beli, sinyal gmgn-signal, sinyal wallet, thesis_kol; B atensi KOL: kol_call, " +
      "leakme_sinyal, tesis_ledger; C pasar: dex_trending, semesta30; D grup: badi_call, badi_plan, rencana_bot) ATAU " +
      "(ii) 1 sumber KUAT: call grade A MEMEBADI (badi_plan.sumber = call_grade_a atau badi_call di kanal grade A), " +
      "kol_call dari handle roster status valid / daftar handleKuat, kol_alert beli >= $450 oleh trader daftar hijau " +
      "chain itu, atau >= 3 handle berbeda membeli (konfluensi). Sisanya dicatat di pipa_alpha TANPA kartu. " +
      "TAHAP: T0 cek ringan (scanGrup + susunObjekCek): TOLAK bila honeypot / mint atau freeze aktif / pajak >= 10 % / " +
      "scam transfer-in; LOLOS hanya bila harga+mcap+likuiditas terukur DAN data keamanan ada; selain itu UNKNOWN. " +
      "T1 forensik: gerbangBd REJECT, skorRug keras, nilaiBundle tolak, gerbangDistribusi TOLAK, scam transfer-in => " +
      "TOLAK; gerbangBd LOLOS tanpa penolak => LOLOS; selain itu UNKNOWN. deep-5 (fresh/insider/dev/top10/bundle) " +
      "berasal dari PROKSI kartu scan dan berlabel 'proksi kartu' — dicatat, TIDAK menolak. T2 narasi: dicatat " +
      "(meta tema, tesis, jumlah sebutan); LOLOS bila >= 1 bukti narasi terukur, tanpa bukti = UNKNOWN tetapi TIDAK " +
      "menghentikan corong (narasi bukan gerbang keras di Fase 1) — status vonis tetap tercatat UNKNOWN. " +
      "T3 struktur: penulisRencana.tulisRencana apa adanya; ada skenario 'ambil' => SIAP, selain itu TANPA_RENCANA. " +
      "UNKNOWN TIDAK PERNAH dibaca sebagai LOLOS pada T0/T1; data hilang = null. Jalur (NEW_PAIR < 6 jam / STRUKTUR / " +
      "DAY_PHASE >= 3 hari) hanya FIELD di fase ini. Evaluasi hanya sah dari baris sesudah waktu pembekuan.",
    universe:
      "solana, bsc, robinhood; token yang muncul di >= 1 sumber alpha internal dalam 24 jam; corong hanya untuk yang " +
      "memenuhi aturan masuk ALPHA; dedup 6 jam per token; batch <= 4 token per tahap per menit",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "DOG", "LCAT", "XP"],
    nilai: {
      jendelaJam: 24, minKeluarga: 2, hijauMinUsd: 450, konfluensiMinCaller: 3, dedupJam: 6, maksBatch: 4,
      pajakTolakPct: 10, newPairJam: 6, dayPhaseHari: 3, maksKartuPerJam: 6, modalUsd: 0,
    },
  },  {
    nama: "PIPA-DEEP", versi: "PIPA-DEEP-1", dibekukanPada: BEKU(2026, 9, 19, 9, 5), aktif: false,   // diganti PIPA-DEEP-2 (19 Sep malam); baris lama tetap terbaca   // waktu nyata penulisan (UTC)
    rationale:
      "DEEP ANALYSIS topik T1 — perintah pemilik 19 Sep 2026: forensik dalam dihitung SENDIRI meniru cek bot MEMEBADI " +
      "(deep_ca.py, fee-wash gate, wallet-forensics), 'samakan untuk under 500k': ambang mereka dipakai PERSIS hanya bila " +
      "MC <= $500k; di atas itu / MC tak terukur setiap komponen melaporkan nilai mentah dengan vonis UNKNOWN. Hanya token " +
      "SOLANA yang gerbang cepat T1-nya LOLOS. Komponen: (1) fresh wallet 48 j dari 20 sampel holder non-pool, GAGAL > 50 % " +
      "(min 10 terukur); (2) top-10 lahir < umur token + 6 j, GAGAL >= 6; (3) wallet fresh top-10 satu funder >= 2 = WARN; " +
      "(4) saldo top-10 < 2 SOL = WARN saja; (5) top-10 exit >= 50 % — MEMEBADI hanya pernah menulis PASS (0-1/10), > 1 = WARN; " +
      "(6) fee dev (GMGN total_fee, SOL) vs patokan MC/10000 SOL: >= 70 % LOLOS, 40-70 % WARN, < 40 % GAGAL; (7) transfer-in " +
      ">= 10/15 top holder = bendera (WARN), sumber berulang >= 15 % supply = WAIT_BUNDLE_REDUCE; (8) dev >= 100 token = " +
      "GAGAL/AVOID, 20-99 WARN; (9) escrow kasar (pemilik akun = Streamflow/Jupiter Lock/akun token mandiri) = WARN + " +
      "WAIT_UNLOCK. Skor insider 0-100: transfer-in >=10 +30 (7-9 +15), sumber berulang >=15 % +20 (5-15 % +10), escrow +15, " +
      "pra-open +10, funder sama +5/wallet maks 15, top-10 fresh +2/wallet maks 10, fresh48 > 50 % +5, dev pabrik +5, dev " +
      "wallet < 48 j saat token lahir +5. Rekomendasi: AVOID (dev pabrik / komponen GAGAL / skor >= 70) > WAIT_UNLOCK > " +
      "WAIT_BUNDLE_REDUCE > WAIT_LIQUIDITY (< $20k soft, BUKAN $2M mereka) > MONITOR (skor >= 30 / bendera transfer-in / " +
      "cakupan < 50 %) > BUY_NOW. T1: komponen GAGAL atau AVOID = TOLAK; WARN tidak menolak; cakupan < 50 % / kuota / RPC " +
      "gagal = T1 tetap maju bertanda 'deep: ❔'. UNKNOWN tidak pernah dibaca lolos; data hilang = null. Tanpa posisi. " +
      "FIELD jalur sejak versi ini (keputusan pemilik 19 Sep): NEW_PAIR = MC < $40k (bukan umur < 6 jam seperti PIPA-1); " +
      "$40k-$500k = ambang MEMEBADI; > $500k = nilai mentah. MC tak terukur = jalur null. Masih field saja.",
    universe:
      "solana; token pipa yang lolos gerbang cepat T1; <= 6 token/jam, <= 25 panggilan jaringan & <= 45 dtk per token, cache 30 menit",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "PVP", "PAD", "Moth", "LCAT"],
    nilai: {
      mcMaksUsd: 500000, freshJam: 48, freshSampel: 20, freshMinTerukur: 10, freshGagalPct: 50, top10LahirJam: 6, top10LahirGagal: 6,
      saldoSolMin: 2, exitJualPct: 50, exitLolosMaks: 1, feePembagiMc: 10000, feeLolosPct: 70, feeWarnPct: 40, transferInSampel: 15,
      transferInBendera: 10, sumberBerulangPctSupply: 15, devPabrik: 100, devWarnMin: 20, likuiditasSoftUsd: 20000,
      newPairMcUsd: 40000, skorAvoid: 70, skorMonitor: 30, cakupanMinPct: 50, maksTokenPerJam: 6, maksPanggilanPerToken: 25, cacheMenit: 30, modalUsd: 0,
    },
  },
  {
    nama: "PIPA-DEEP", versi: "PIPA-DEEP-2", dibekukanPada: BEKU(2026, 9, 19, 16, 30), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 23:30 WIB
    rationale:
      "PIPA-DEEP-1 + BATAS CAKUPAN PARSIAL (kritik PM Astra 'perbandingan-badi' butir 4-5, terverifikasi di deepAnalysis.ts DEEP-1 baris " +
      "151/155: 1 dari 10 wallet terukur & tidak fresh = LOLOS; funder kosong = 'berbeda-beda'). AMBANG ANGKA MEMEBADI TIDAK BERUBAH. " +
      "(2) top-10 lahir: GAGAL bila fresh TERBUKTI >= 6; LOLOS hanya bila fresh terbukti + wallet tak terukur < 6; selain itu UNKNOWN " +
      "(nilai batas bawah tetap disimpan & tetap menyumbang poin risiko). Umur batas-atas yang jatuh di jendela fresh = tak terukur. " +
      "(3) pendanaan bundler: WARN bila TERBUKTI >= 2 fresh satu funder; LOLOS hanya bila semua funder fresh terbaca & berbeda dan tidak " +
      "ada umur tak terukur, atau calon pasangan < 2; selain itu UNKNOWN — funder hilang BUKAN funder berbeda. Komponen parsial tidak " +
      "dihitung dalam cakupan. REKOMENDASI: enum BUY_NOW tetap, teks kartu = 'RISIKO RENDAH — bukan sinyal entry', dan hanya keluar bila " +
      "fresh48, top10Lahir, bundlerDana, transferIn, escrow terukur PENUH (transferIn/escrow: terukur = diminta); kurang satu = MONITOR " +
      "'tidak terdeteksi pada data tersedia' (bukan 'tidak ada'). Cache pipa_deep versi lama dinilai ulang dari masukan tersimpan. " +
      "Aturan T3D tidak berubah (GAGAL/AVOID = TOLAK). Hasil DEEP-1 dan DEEP-2 tidak boleh disambung sebagai satu kohort.",
    universe:
      "solana; token pipa yang lolos gerbang cepat T1; <= 6 token/jam, <= 25 panggilan jaringan & <= 45 dtk per token, cache 30 menit",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "PVP", "PAD", "Moth", "LCAT", "HABIBINU (BUY_NOW terbaca sinyal beli, 19 Sep)"],
    nilai: {
      mcMaksUsd: 500000, freshJam: 48, freshSampel: 20, freshMinTerukur: 10, freshGagalPct: 50, top10LahirJam: 6, top10LahirGagal: 6,
      saldoSolMin: 2, exitJualPct: 50, exitLolosMaks: 1, feePembagiMc: 10000, feeLolosPct: 70, feeWarnPct: 40, transferInSampel: 15,
      transferInBendera: 10, sumberBerulangPctSupply: 15, devPabrik: 100, devWarnMin: 20, likuiditasSoftUsd: 20000,
      newPairMcUsd: 40000, skorAvoid: 70, skorMonitor: 30, cakupanMinPct: 50, maksTokenPerJam: 6, maksPanggilanPerToken: 25, cacheMenit: 30,
      top10LahirBatasAtas: true, funderHilangUnknown: true, buyNowButuhPendukungPenuh: "fresh48,top10Lahir,bundlerDana,transferIn,escrow", modalUsd: 0,
    },
  },
  {
    nama: "PIPA-GATE", versi: "PIPA-GATE-1", dibekukanPada: BEKU(2026, 9, 19, 9, 59), aktif: false,   // diganti PIPA-GATE-2 (19 Sep malam); baris lama tetap terbaca   // = waktu commit 12cb6ef (19 Sep 16:59 WIB); didaftarkan menyusul
    rationale:
      "Gerbang cepat T1 PIPA (src2/pipa/gerbangCepat.ts) — membungkus gerbangBd BD-2 TANPA mengubahnya. (a) renounced LOLOS hanya " +
      "bila mint DAN freeze DIKETAHUI nonaktif; satu aktif = GAGAL; selain itu UNKNOWN; EVM tidak berlaku. (b) churn dari matriks " +
      "67 kartu nyata: vol24/MC > 10x = GAGAL; swaps/holder/jam > 5 tanpa vol/MC > 10x = WARN (sumber bertentangan), tidak menebak AND. " +
      "(c) marketcap di luar $40k-$500k = OUTSIDE_BADI_SCOPE (bukan REJECT); batas ikut di dalam (40.000 & 500.000 DALAM).",
    universe: "token pipa di T1; semua chain pipa (renounced hanya Solana)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "PVP", "kartu MEMEBADI 341/354/1464"],
    nilai: { mcMinUsd: 40000, mcMaksUsd: 500000, volMcGagalKali: 10, swapsPerHolderWarn: 5, renouncedButuhKeduanyaDiketahui: true, luarLingkupBukanReject: true, modalUsd: 0 },
  },
  {
    nama: "PIPA-GATE", versi: "PIPA-GATE-2", dibekukanPada: BEKU(2026, 9, 19, 16, 30), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 23:30 WIB
    rationale:
      "PIPA-GATE-1 + BUKTI LANGSUNG (surat PM 'standard-check' butir 2 + data produksi 19 Sep: 12 dari 20 UNKNOWN T1 = renounced tidak " +
      "terukur, 7 = extensions/rugcheck). AMBANG TIDAK BERUBAH; yang berubah SUMBER bukti: (d) authority mint/freeze, daftar extension " +
      "Token-2022 dan TransferFee dari akun mint Solana via RPC (hasil T0, atau 1 panggilan segar di T1) diteruskan ke gerbang; skorRug " +
      "SEGAR (dihitung T1 dari security/gmgn) dipakai bila tabel skor_rug belum punya baris as-of. Parse gagal / extension tak dikenal / " +
      "pajak tak terbaca / mint authority tak terbaca = TETAP UNKNOWN; extension berbahaya, pajak > 0, authority aktif = GAGAL. " +
      "(e) authority/freeze/extension DIPISAH dari sellability: baris informasi 'sellability' hanya diisi bukti uji jual pihak ketiga; " +
      "authority nonaktif TIDAK PERNAH menjadi bukti bisa dijual. (f) cek khas Solana di chain EVM = NOT_APPLICABLE, keluar dari penyebut " +
      "kepatuhan. Hasil T1 sebelum/sesudah versi ini TIDAK boleh disambung sebagai satu kohort.",
    universe: "token pipa di T1; semua chain pipa (renounced & extension RPC hanya Solana)",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "PVP", "kartu MEMEBADI 341/354/1464", "HABIBINU (T1 UNKNOWN renounced 19 Sep)"],
    nilai: { mcMinUsd: 40000, mcMaksUsd: 500000, volMcGagalKali: 10, swapsPerHolderWarn: 5, renouncedButuhKeduanyaDiketahui: true, luarLingkupBukanReject: true,
      otoritasRpcDiteruskan: true, extensionTakDikenalUnknown: true, rugSegarCadangan: true, sellabilityTerpisah: true, evmTidakBerlaku: true, modalUsd: 0 },
  },
  {
    nama: "PIPA-BANDING", versi: "PIPA-BANDING-1", dibekukanPada: BEKU(2026, 9, 19, 12, 0), aktif: false,   // didaftarkan menyusul; diganti PIPA-BANDING-2
    rationale:
      "Pembanding MEMEBADI vs pipa versi pertama (src2/pipa/bandingBadi.ts): hasil 24 j NAIK_1_5X / TURUN_50 / DATAR / TENGAH dari titik " +
      "harga APA PUN (satu quote cukup untuk DATAR), lilin TP+SL = TURUN_50 (konservatif dianggap fakta), AMATI digabung HINDARI sebagai " +
      "'tidak meloloskan', tabel 'siapa benar'. Cacat dibuktikan probe PM (astra/usulan/banding-probe.mjs). Baris hasil lama = versi_hasil NULL.",
    universe: "CA di pesan grup MEMEBADI; alat belajar, tanpa posisi",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "juicelee"],
    nilai: { tp: 1.5, sl: 0.5, datarMaks: 1.2, minTitik: 1, celahMaksMenit: 0, amatiDigabungHindari: true, siapaBenar: true, modalUsd: 0 },
  },
  {
    nama: "PIPA-BANDING", versi: "PIPA-BANDING-2", dibekukanPada: BEKU(2026, 9, 19, 16, 40), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 23:40 WIB
    rationale:
      "Koreksi atas kritik PM Astra 'perbandingan-badi' (terverifikasi di bandingBadi.ts BANDING-1 baris 382-383). Hasil 24 j = DESKRIPSI " +
      "berbasis cakupan: < 6 titik = UNKNOWN; celah > 180 mnt / jendela terpotong = CENSORED; kejadian TP/SL sesudah celah panjang = " +
      "CENSORED + batas; lilin pertama yang memuat TP dan SL = AMBIGUOUS + batas optimis/konservatif (bukan kemenangan faktual). Empat " +
      "label keputusan BUY / AMATI (plan bersyarat) / REJECT / UNKNOWN; LOLOS saringan kita = AMATI, bukan BUY; pertentangan = satu REJECT " +
      "dan lain tidak. Evaluasi bukan as-of keluar dari rekap; harga dasar susulan hanya titik <= waktu pesan. 'Siapa benar' dihapus; " +
      "rekap per TOKEN UNIK (chain+CA, evaluasi as-of pertama) + cakupan hasil pasti. Ambang cakupan 6 titik / 180 mnt = TITIK AWAL.",
    universe: "CA di pesan grup MEMEBADI; alat belajar, tanpa posisi",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "juicelee", "probe PM satu-quote & lilin TP+SL", "HABIBINU", "INURANUS"],
    nilai: { tp: 1.5, sl: 0.5, datarMaks: 1.2, minTitik: 6, celahMaksMenit: 180, amatiDigabungHindari: false, siapaBenar: false, rekapPerTokenUnik: true, bukanAsOfDikeluarkan: true, modalUsd: 0 },
  },
  {
    nama: "PIPA-KEBIJAKAN", versi: "PIPA-KEBIJAKAN-1", dibekukanPada: BEKU(2026, 9, 19, 9, 59), aktif: true,   // = waktu commit 12cb6ef; didaftarkan menyusul
    rationale:
      "Tabel komponen WAJIB vs OPSIONAL T0-T2 (src2/pipa/kebijakan.ts): WAJIB hilang = tahap UNKNOWN & berhenti; OPSIONAL hilang = " +
      "maju dengan tanda tanya terlihat di kartu; terukur BURUK = TOLAK di kedua peran. T0 wajib: pasar + data keamanan. T1 wajib: " +
      "gerbang cepat. T2: tidak ada yang wajib (narasi bukan gerbang keras). Menuliskan perilaku PIPA-1, tidak menambah saringan.",
    universe: "token pipa T0-T2; kelas chain solana | evm",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT],
    nilai: { t0Wajib: "pasar,data keamanan", t1Wajib: "gerbang cepat", t2Wajib: "", modalUsd: 0 },
  },
  {
    nama: "PIPA-RD", versi: "PIPA-RD-1", dibekukanPada: BEKU(2026, 9, 19, 10, 25), aktif: false,   // diganti PIPA-RD-2 (19 Sep malam); baris lama tetap terbaca // waktu nyata penulisan (UTC) = 19 Sep 17:25 WIB
    rationale:
      "RUNNER DETECTION (T4) + SKOR ENTRY (T5) + paper PA — dokumen pemilik 19 Sep 2026 (tujuh gambar) + kontrak rumus PM A-F. Delapan " +
      "cek mikro murni as-of (src2/pipa/mikro): #1 absorpsi (harga akhir >= -5 %, lembah >= -12 %, >= 60 % bar volume naik & paruh akhir " +
      ">= 1,2x, beli naik & beli >= 0,9 jual, likuiditas -5..+25 %, >= 1 wallet akumulasi WAJIB); #2 failed breakdown reclaim (support " +
      "levelStruktur dari lilin SEBELUM pemicu; tembus = < garis x 0,99; CLOSE-breakdown rebut <= 4 lilin vs WICK-sweep dipisah; diserap = " +
      "tembus <= 15 %; pembeli kembali > median baseline); #3 downside efficiency (net flow / depth awal; guard 0,05 % & 0,2 % dari " +
      "runner/metrik.ts; sisi jual & beli terpisah; LP berubah > 25 % = tak sebanding; net flow ~0 = UNKNOWN); #4 ugly reaccumulation " +
      "(rentang lilin <= 0,7x + >= 4 lilin tenang |d| <= 8 %, likuiditas >= 90 %, >= 2 jual terserap ef <= 0,5, wallet bermutu tidak turun); " +
      "#5 wallet memory (profil as-of <= sinyal, transfer dibuang, satu klaster = satu suara, tier A10/B5/C1 penuh 25 poin, Solana = " +
      "perkiraan); #6 rotasi (pemegang lama keluar + wallet BARU bermutu bertahan + harga >= -10 %; retensi wallet sama dipisah); #7 " +
      "migrasi likuiditas (pool utama turun >= 20 % + pool lain token identik bertambah >= 50 % yang hilang + rute jual hidup = " +
      "KEMUNGKINAN MIGRASI nilai 50, tidak pernah otomatis aman/rug); #8 volume tanpa harga (beli >= 1,5x + respons turun: smart naik & " +
      "liq stabil = SERAP, smart turun & liq turun = DISTRIBUSI, tak terukur = UNKNOWN). Skor = rata berbobot komponen TERUKUR per chain; " +
      "tiap cek masuk tepat satu komponen, bintang TIDAK dikalikan lagi; aksi butuh cakupan >= 60 % DAN komponen wajib terukur, selain itu " +
      "UNKNOWN. Interval: <55 reject, 55-<65 watch, 65-<75 small probe, 75-<85 valid entry, >=85 high conviction; skor BUKAN probabilitas. " +
      "LADS v2: 0,25/0,20/0,20/0,15/0,10/0,10 lalu DIKURANGI 0,20 x penalti respons harga (hanya sisi jual memburuk), clamp 0-100. " +
      "Akselerasi hanya antar snapshot dengan himpunan komponen & cakupan SAMA. Evaluasi tiap 5 menit <= 6 jam sejak PLAN, <= 8 token, " +
      "<= 15 panggilan jaringan/token. Aksi >= valid entry -> SIAP + antre limit tiruan PA $20 di entry skenario terpilih T3 (R:R " +
      "tertinggi), exit sementara TP1/SL rencana, antre 24 j, tahan 72 j, biaya 2 %. PA TIDAK PERNAH live. Bobot Robinhood rata 20 = " +
      "TITIK AWAL (pemilik hanya memberi lima fokus). Semua nilai ABSOLUT = titik awal walk-forward, bukan hasil uji.",
    universe: "token pipa berstatus PLAN/T4_ANTRE (lolos T0-T3); solana, bsc, robinhood (arc memakai tabel robinhood); paper saja",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU", "DOG", "XP", "contoh sintetis pemilik 100-92-95-91-96-94-99", "contoh $100k -25 % lalu -4 %"],
    nilai: {
      solLiquidity: 15, solBuySellFlow: 20, solWalletQuality: 20, solHolderDistribution: 15, solVolumeAcceleration: 10, solStructure: 10, solMarketMemory: 10,
      bscLiquidityRegime: 25, bscHolderRotation: 20, bscBuySellFlow: 15, bscVolumeExpansion: 15, bscWalletQuality: 10, bscStructure: 10, bscMemory: 5,
      rhLiquidityMigration: 20, rhRouteConcentration: 20, rhWalletCohorts: 20, rhVolumeTvlEfficiency: 20, rhNewWalletBehavior: 20,
      solWajib: "buySellFlow,liquidity,structure", bscWajib: "buySellFlow,liquidityRegime,structure", rhWajib: "volumeTvlEfficiency,liquidityMigration",
      batasWatch: 55, batasProbe: 65, batasValid: 75, batasHigh: 85, cakupanMinPct: 60,
      ladsDemand: 0.25, ladsLiquidity: 0.2, ladsSmartWallet: 0.2, ladsRotation: 0.15, ladsRunnerMemory: 0.1, ladsVolumeEfficiency: 0.1, ladsPenalti: 0.2,
      guardNetFlowPct: 0.05, guardNetArahPct: 0.2, lpUbahMaksPct: 25, tolJebol: 0.01, maksBarRebut: 4, maksTembusPct: 15,
      intervalMenit: 5, jendelaJam: 6, maksToken: 8, maksPanggilanPerToken: 15, maksKartuPerJam: 6, kartuUlangDeltaSkor: 8,
      paModalUsd: 20, paAntreJam: 24, paTahanJam: 72, paBiayaPct: 2, paLive: false,
    },
  },
  {
    nama: "PIPA-RD", versi: "PIPA-RD-2", dibekukanPada: BEKU(2026, 9, 19, 14, 0), aktif: false,   // diganti PIPA-RD-3 (20 Sep); baris lama tetap terbaca   // waktu nyata penulisan (UTC) = 19 Sep 21:00 WIB
    rationale:
      "KOREKSI PIPA-RD-1 atas keluhan pemilik (kasus $Wire robinhood 19 Sep 18:03 WIB: skor 76 VALID_ENTRY + antre paper padahal reclaim = " +
      "BREAKDOWN nilai 5, absorpsi = BUKAN_ABSORPSI 36, memoriWallet 100 dari '1 dari 432 pembeli terbukti', konsentrasiRute 90 hanya karena " +
      "satu pool; di kelas robinhood cek bintang-5 #1/#2/#4 tidak menentukan). PERUBAHAN: (1) memoriWallet = PANGSA pembeli terbukti profit " +
      "berbobot ukuran beli (USD dijepit 50-5000; penyebut = SEMUA pembeli independen): tipis (< 3 wallet terbukti ATAU pangsa < 5 %) -> " +
      "nilai 10-35 WASPADA, tidak pernah > 35; 0 terbukti padahal >= 50 % berprofil -> 15 GAGAL; cukup -> 40 + 60 x (pangsa-5 %)/(25 %-5 %), " +
      "LOLOS bila >= 60; poin tier hanya dicatat. (2) Tanpa hadiah untuk ketiadaan informasi: konsentrasiRute satu pool = 50 'tanpa sinyal', " +
      "tinggi (60-85) hanya bila >= 2 pool, pool utama >= $20k dan porsi >= 80 %; terpecah < 50 % = 35; trenHolder datar (|d| < 1 %) = 50; " +
      "likuiditasDasar arah datar = +0 (dulu +8). (3) Robinhood/Arc: komponen structure (#2 reclaim + #4 reakumulasi) DITAMBAH dan WAJIB; " +
      "bobot 15/10/15/20/15/25 (liquidityMigration/routeConcentration/walletCohorts/volumeTvlEfficiency/newWalletBehavior/structure) = TITIK " +
      "AWAL dalam semangat lima fokus pemilik; #1 absorpsi tetap di volumeTvlEfficiency. Solana & BSC tidak berubah (sudah membobot absorpsi " +
      "& structure). (4) VETO di atas skor, tidak bisa ditutup komponen lain: reclaim bervonis GAGAL (BREAKDOWN / JEBOL_BELUM_REBUT / " +
      "REBUT_LALU_JEBOL_LAGI) -> aksi maks WATCH; absorpsi BUKAN_ABSORPSI bersamaan volume-tanpa-harga DISTRIBUSI -> REJECT; MC as-of <= SL " +
      "semua skenario T3 yang diambil -> REJECT. (5) SYARAT bintang-5 (#1-#5): aksi >= VALID_ENTRY butuh >= 3 LOLOS, 0 GAGAL, <= 1 UNKNOWN, " +
      "selain itu turun ke SMALL_PROBE; SMALL_PROBE butuh >= 2 LOLOS & 0 GAGAL, selain itu WATCH. Ambang = TITIK AWAL. (6) Pengumpul: harga " +
      "dari lilin diisi-maju saat lilin kosong (tanpa trade = harga tetap, <= 4 bar), Robinhood mendapat seri harga & likuiditas dari rh_swap " +
      "(harga = quote/token per menit dijangkarkan ke skala lilin; likuiditas = L x sqrt(harga) dijangkarkan ke reserve USD terukur, berlabel " +
      "perkiraan) sehingga likuiditas 2 jam ke belakang tidak lagi kosong hanya karena potret pool baru mulai saat token masuk T4. (7) Kartu " +
      "menampilkan nilai + label + bukti tiap cek, hitungan bintang-5, kontribusi komponen, veto, alasan aksi, penyebab tiap UNKNOWN. Deret " +
      "akselerasi & kartu-terakhir hanya antar baris versi SAMA. Interval skor, cakupan >= 60 %, LADS v2, batas tick, paper PA = sama dengan " +
      "RD-1. Posisi/antre PA dari RD-1 dibiarkan berjalan; antre baru bertanda PIPA-RD-2.",
    universe: "token pipa berstatus PLAN/T4_ANTRE (lolos T0-T3); solana, bsc, robinhood (arc memakai tabel robinhood); paper saja",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU", "DOG", "XP", "WIRE (robinhood 0x15f3...0859, 19 Sep 18:03 WIB)"],
    nilai: {
      solLiquidity: 15, solBuySellFlow: 20, solWalletQuality: 20, solHolderDistribution: 15, solVolumeAcceleration: 10, solStructure: 10, solMarketMemory: 10,
      bscLiquidityRegime: 25, bscHolderRotation: 20, bscBuySellFlow: 15, bscVolumeExpansion: 15, bscWalletQuality: 10, bscStructure: 10, bscMemory: 5,
      rhLiquidityMigration: 15, rhRouteConcentration: 10, rhWalletCohorts: 15, rhVolumeTvlEfficiency: 20, rhNewWalletBehavior: 15, rhStructure: 25,
      solWajib: "buySellFlow,liquidity,structure", bscWajib: "buySellFlow,liquidityRegime,structure", rhWajib: "volumeTvlEfficiency,liquidityMigration,structure",
      batasWatch: 55, batasProbe: 65, batasValid: 75, batasHigh: 85, cakupanMinPct: 60,
      b5ValidLolosMin: 3, b5ValidUnknownMaks: 1, b5ProbeLolosMin: 2, b5GagalMaks: 0,
      vetoBreakdownMaks: "WATCH", vetoDistribusi: "REJECT", vetoInvalidasiT3: "REJECT",
      memMinTerbukti: 3, memPangsaMin: 0.05, memPangsaPenuh: 0.25, memUsdMin: 50, memUsdMaks: 5000, memTipisMaks: 35, memCakupanNegatif: 0.5,
      ruteSatuPool: 50, ruteLiqSehatUsd: 20000, rutePorsiKonsentrasi: 0.8, rutePorsiTerpecah: 0.5, holderDatar: 50, liqArahDatar: 0,
      isiMajuLilinBar: 4,
      ladsDemand: 0.25, ladsLiquidity: 0.2, ladsSmartWallet: 0.2, ladsRotation: 0.15, ladsRunnerMemory: 0.1, ladsVolumeEfficiency: 0.1, ladsPenalti: 0.2,
      intervalMenit: 5, jendelaJam: 6, maksToken: 8, maksPanggilanPerToken: 15, maksKartuPerJam: 6, kartuUlangDeltaSkor: 8,
      paModalUsd: 20, paAntreJam: 24, paTahanJam: 72, paBiayaPct: 2, paLive: false,
    },
  },
  {
    nama: "PIPA-RD", versi: "PIPA-RD-3", dibekukanPada: BEKU(2026, 9, 19, 17, 55), aktif: true,   // waktu nyata penulisan (UTC) = 20 Sep 00:55 WIB
    rationale:
      "PIPA-RD-2 + ARUS-2 atas perintah pemilik 20 Sep ('kenapa banyak yang tidak terukur? harus terukur itu'; produksi: 42 % evaluasi " +
      "UNKNOWN, dominan komponen arus WAJIB - Solana buySellFlow, Robinhood volumeTvlEfficiency). RUMUS cek, bobot, ambang aksi, veto, syarat " +
      "bintang-5, cakupan >= 60 % TIDAK BERUBAH dan TIDAK dilonggarkan. Yang berubah = DARI DATA APA cek arus dihitung: (1) JENDELA EFEKTIF - " +
      "bila bin baku (5 m x 7 / 15 m x 8 sejajar UTC) tidak terliput karena 300 trade GeckoTerminal hanya menutup beberapa menit, cek #1/#3/#6/#8 " +
      "(dan #4 bila jendela >= 30 mnt) dihitung ulang pada rentang yang BENAR-BENAR terliput bersambung sampai panggilan terakhir (<= 6 mnt " +
      "lalu, <= 2 jam), dibagi <= 8 bin sama panjang >= 60 dtk dari transaksi lengkap, HANYA bila >= 5 menit DAN >= 100 trade; bukti diberi " +
      "label jendela, cakupan cek <= porsi jendela baku yang terliput; hasil baku yang TERUKUR tidak pernah diganti; di bawah ambang -> " +
      "WARMING_UP + perkiraan siap (nilai tetap null). (2) AGREGAT - #8 volumeTanpaHarga boleh memakai dua total volume 1 jam DexScreener " +
      "yang tidak tumpang tindih (volume TOTAL, tanpa wallet): hanya VOLUME_DATAR / EKSPANSI_SEHAT yang bisa diputuskan, cabang SERAP vs " +
      "DISTRIBUSI tetap UNKNOWN, cakupan 0,5, dan komponen arus WAJIB yang hanya terisi dari agregat tetap dianggap tidak terukur. #3 " +
      "efisiensiTurun TIDAK diisi agregat (agregat tidak punya net flow USD); #5/#6/#1 sisi wallet tidak pernah dari agregat. (3) ROBINHOOD - " +
      "rh_swap (kolektor on-chain sendiri) = sumber utama; USD swap ber-quote WETH (dulu NULL -> semua bin arus null) = jumlah WETH on-chain x " +
      "ETH/USD as-of (DexScreener priceUsd/priceNative potret #7); cakupan bin dari RENTANG BLOK tick sukses rh_swap_tick (kursor " +
      "tertinggal/melompat = celah; bin separuh-terliput dibuang) - lebih KETAT daripada RD-2 yang menganggap bin ber-trade selalu terliput. " +
      "KETERSEDIAAN data (bukan rumus): akumulator arus sejak LOLOS T1 (pipa/arusAkumulasi.ts, jadwal adaptif 1/2 rentang 300 trade, <= 12 " +
      "token, <= 4 panggilan/tick, rem 8 req/mnt), arsip rentang terliput saat PUTUS (pipa_trade_segmen: celah = celah), snapshot per menit " +
      "token pipa aktif lewat refresh-panas. Skor RD-3 tidak dibandingkan dengan RD-2 (deret akselerasi & kartu-terakhir per versi).",
    universe: "token pipa berstatus PLAN/T4_ANTRE (lolos T0-T3); solana, bsc, robinhood (arc memakai tabel robinhood); paper saja",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU", "DOG", "XP", "WIRE (robinhood 0x15f3...0859, 19 Sep 18:03 WIB)", "laporan produksi 20 Sep: 11/17 UNKNOWN Solana = buySellFlow; RH cakupan 65 % wajibHilang volumeTvlEfficiency"],
    nilai: {
      solLiquidity: 15, solBuySellFlow: 20, solWalletQuality: 20, solHolderDistribution: 15, solVolumeAcceleration: 10, solStructure: 10, solMarketMemory: 10,
      bscLiquidityRegime: 25, bscHolderRotation: 20, bscBuySellFlow: 15, bscVolumeExpansion: 15, bscWalletQuality: 10, bscStructure: 10, bscMemory: 5,
      rhLiquidityMigration: 15, rhRouteConcentration: 10, rhWalletCohorts: 15, rhVolumeTvlEfficiency: 20, rhNewWalletBehavior: 15, rhStructure: 25,
      solWajib: "buySellFlow,liquidity,structure", bscWajib: "buySellFlow,liquidityRegime,structure", rhWajib: "volumeTvlEfficiency,liquidityMigration,structure",
      batasWatch: 55, batasProbe: 65, batasValid: 75, batasHigh: 85, cakupanMinPct: 60,
      b5ValidLolosMin: 3, b5ValidUnknownMaks: 1, b5ProbeLolosMin: 2, b5GagalMaks: 0,
      vetoBreakdownMaks: "WATCH", vetoDistribusi: "REJECT", vetoInvalidasiT3: "REJECT",
      memMinTerbukti: 3, memPangsaMin: 0.05, memPangsaPenuh: 0.25, memUsdMin: 50, memUsdMaks: 5000, memTipisMaks: 35, memCakupanNegatif: 0.5,
      ruteSatuPool: 50, ruteLiqSehatUsd: 20000, rutePorsiKonsentrasi: 0.8, rutePorsiTerpecah: 0.5, holderDatar: 50, liqArahDatar: 0,
      isiMajuLilinBar: 4,
      ladsDemand: 0.25, ladsLiquidity: 0.2, ladsSmartWallet: 0.2, ladsRotation: 0.15, ladsRunnerMemory: 0.1, ladsVolumeEfficiency: 0.1, ladsPenalti: 0.2,
      intervalMenit: 5, jendelaJam: 6, maksToken: 8, maksPanggilanPerToken: 15, maksKartuPerJam: 6, kartuUlangDeltaSkor: 8,
      paModalUsd: 20, paAntreJam: 24, paTahanJam: 72, paBiayaPct: 2, paLive: false,
      efektifMinMenit: 5, efektifMinTrade: 100, efektifMinBinDetik: 60, efektifMaksBin: 8, efektifMaksMenit: 120, efektifBasiMaksMenit: 6, efektifMinMenitReakumulasi: 30,
      agregatJendelaMenit: 60, agregatCakupan: 0.5, agregatMemenuhiWajib: false, rhToleransiBlok: 100, rhKursEthMaksUmurJam: 6,
      arusMaksToken: 12, arusMaksPanggilanPerTick: 4, arusSegarMenit: 4, arusSegarMinDetik: 60,
    },
  },
  {
    nama: "PIPA-RS", versi: "PIPA-RS-1", dibekukanPada: BEKU(2026, 9, 19, 11, 0), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 18:00 WIB
    rationale:
      "RUNNER STATE pasca-entry + ARUS PENUH — dokumen pemilik 19 Sep 2026 (SS3-SS6) + kontrak rumus PM B-F/P2. ARUS: urutan sumber on-chain " +
      "penuh (rh_swap/arc_swap) -> GeckoTerminal trades seluruh pool (300 trade/panggilan, dedup ke pipa_trade, rentang terliput di " +
      "pipa_trade_liput: bin kosong di dalam rentang = nol, di luar = UNKNOWN, retensi 48 j, rem 8 req/mnt di atas token-bucket host) -> tape " +
      "parsial (TIDAK memenuhi komponen arus wajib; berlaku juga untuk skor entry PIPA-RD-1 sejak versi ini). ENAM CEK berurutan: sell " +
      "pressure -> price response (dua deret jual/beli terpisah, per $1k, tekanan min $200) -> liquidity (+-5 %/30 m; kemungkinan migrasi " +
      "belum terverifikasi = tak terukur) -> smart wallets (RETENSI wallet tier A/B yang SAMA sejak entry) -> new buyers (hitungan + kualitas " +
      "riwayat, min 2 berprofil) -> structure (runner/metrik.hitungStruktur kausal). Arah: rasio 30 m vs 30 m sebelumnya >= 2 = naik kuat, >= " +
      "1,25 naik, <= 0,8 turun. TIGA STATE dari lima kondisi (EXPANSION enam): state sah bila cocok >= n-1 dan TANPA kondisi berlawanan; smart " +
      "wallet/pembeli baru turun menggugurkan EXPANSION; < 3 kondisi terukur = UNKNOWN; selain itu MIXED. RUNNER SCORE 30/20/15/15/10/10 " +
      "dengan komponen hilang TETAP di penyebut (tidak menaikkan skor), wajib absorption+structure+liquidityRegime, cakupan >= 60 %, pita " +
      "40/55/65/75/85. Akselerasi hanya antar snapshot berhimpunan sama. REACCUMULATION STATE = LADS naik + likuiditas naik + smart wallet " +
      "naik + structure reclaim. TSL STRUKTURAL: di bawah higher-low terakhir yang sudah terkonfirmasi (kedalaman >= 8 %, konfirmasi 2 titik, " +
      "buffer 2,5 % — contoh pemilik HL 177 -> stop 170-175 dan 172 = keluar; buffer 3 % memberi 171,7 sehingga 172 belum keluar), aktif " +
      "sejak entry (stop awal = SL rencana), tidak pernah turun. TP PARSIAL: +50 % jual 20 % kuantitas AWAL, +100 % jual 20 % kuantitas AWAL, " +
      "sisa 60 %; evaluasi ulang wajib; DISTRIBUTION = keluar sisa. Diterapkan HANYA pada paper PA (klaim per aksi unik); LIVE BP & entry " +
      "manual = kartu saran. Semua nilai ABSOLUT = titik awal walk-forward, bukan hasil uji.",
    universe: "posisi paper PA TERISI, live_positions varian BP OPEN (baca saja), entry manual /entry; <= 6 posisi; solana, bsc, robinhood, arc",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "ALLINU", "jalur pemilik 100-118-143-177-205", "contoh TP 20 %+20 % = sisa 60 %"],
    nilai: {
      bobotAbsorption: 30, bobotStructure: 20, bobotLiquidityRegime: 15, bobotSmartWalletPersistence: 15, bobotNewBuyerQuality: 10, bobotVolumeEfficiency: 10,
      wajib: "absorption,structure,liquidityRegime", cakupanMinPct: 60, pitaDead: 40, pitaDistRisk: 55, pitaRecovery: 65, pitaReacc: 75, pitaExpansion: 85,
      rasioNaikKuat: 2, rasioNaik: 1.25, rasioTurun: 0.8, liqArahPct: 5, minTekananUsd: 200, minBerprofil: 2, minKondisiTerukur: 3,
      tslKedalamanPct: 8, tslKonfirmasiTitik: 2, tslBufferPct: 2.5, tp1Kali: 1.5, tp1QtyAwalPct: 20, tp2Kali: 2, tp2QtyAwalPct: 20,
      intervalEvalMenit: 5, maksPosisi: 6, maksPanggilanPerPosisi: 8, kartuDeltaSkor: 8, tahanMaksJam: 72,
      geckoMaksPerMenit: 8, geckoSegarMenit: 4, tradeRetensiJam: 48, parsialMemenuhiWajib: false, bpLive: false, manualOrder: false,
    },
  },
  {
    nama: "PIPA-URUTAN", versi: "PIPA-2", dibekukanPada: BEKU(2026, 9, 19, 11, 36), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 18:36 WIB
    rationale:
      "PERUBAHAN URUTAN corong (perintah pemilik 19 Sep: deep analysis mahal & berkuota jangan dijalankan sebelum token lolos cek lain; " +
      "bukti produksi: 29 dari 51 token lolos T1 berakhir TANPA_RENCANA di T3 = lebih dari separuh kuota deep terbuang). T1 TIDAK lagi " +
      "memanggil deep (tetap: gerbang cepat PIPA-GATE-1 + rug + bundle + distribusi + scam + deep-5 proksi kartu). Tahap baru T3D " +
      "SESUDAH T3 LOLOS dan SEBELUM T4_ANTRE: T3D_ANTRE -> klaim ber-klaim_id -> deep (hanya Solana; chain lain lewat bercatatan) -> " +
      "aturan putusan PIPA-DEEP-1 TIDAK diubah (komponen GAGAL / AVOID = TOLAK; WARN tidak menolak; tak terukur / cakupan < 50 % = maju " +
      "bertanda 'deep: ❔'). Kuota habis = MENUNGGU di T3D_ANTRE (bukan dilewati/ditolak), maks 30 menit sejak T3 lalu maju bertanda " +
      "'deep: ❔ kuota'; urutan layanan n_sumber terbanyak lalu tertua. Kuota 6 -> 15 token/jam; cache 30 menit & anggaran per token " +
      "tetap. Nilai mentah ke pipa_nilai tahap 'T3D' (versi_aturan PIPA-2); baris PIPA-1 lama (deep di nilai T1) tetap terbaca. " +
      "Tidak menambah saringan — hanya memindahkan yang sudah ada. Kartu PLAN (siapEntry) DITAHAN sampai T3D diterima: token yang " +
      "di-TOLAK deep tidak pernah berkartu PLAN. NAMA (perintah pemilik 19 Sep): OUTSIDE_BADI_SCOPE -> OUTSIDE_STANDARD_SCOPE / 'di luar " +
      "lingkup standar'; MC < $40k = BERHENTI di gerbang (T0 bila valuasi pasti < batas, atau T1) TANPA kartu, status OUTSIDE_STANDARD_SCOPE " +
      "(jalur new pair ditunda pemilik); status lama NEW_PAIR_BELUM_ADA = alias baca (migrasi 105). > $500k perilaku tetap (maju, nilai mentah).",
    universe: "token pipa yang lolos T3 (punya plan); deep hanya solana",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "snapshot produksi 19 Sep: 51 lolos T1 / 29 TANPA_RENCANA"],
    nilai: { deepDiTahap: "T3D", t1MemanggilDeep: false, maksTokenPerJam: 15, tungguKuotaMenit: 30, cacheMenit: 30, maksPanggilanPerToken: 25, urutanLayanan: "n_sumber DESC, dibuat_pada", modalUsd: 0 },
  },
  {
    nama: "PIPA-CEK", versi: "PIPA-CEK-1", dibekukanPada: BEKU(2026, 9, 19, 11, 15), aktif: true,   // waktu nyata penulisan (UTC) = 19 Sep 18:15 WIB
    rationale:
      "STANDARD CHECK (T0) minim UNKNOWN tanpa mengarang bukti — perintah pemilik 19 Sep + koreksi PM (astra/usulan/20260919-standard-check-dan-" +
      "fokus-terbaru.md). VALUASI berjenjang dengan JENIS: harga x pasokan beredar / DexScreener marketCap (bila != fdv) = mc_sirkulasi; " +
      "marketCap == fdv, fdv, GMGN mcap = fdv; harga x total supply (RPC mint Solana / totalSupply() EVM) = proksi_total_supply. FDV/proksi = " +
      "BATAS ATAS MC: < $40k pasti NEW_PAIR; [40k, 40k x margin 2) = jalur UNKNOWN berlabel; [500k, 1 jt) = lingkup Badi ditandai. OTORITAS " +
      "mint Solana via getAccountInfo jsonParsed (1 panggilan, hanya bila sumber pihak ketiga kosong): authority aktif = bendera (aturan " +
      "mint/freeze lama tetap TOLAK), extension berbahaya (nonTransferable, permanentDelegate, transferHook, defaultAccountState=frozen, " +
      "pausable) = TOLAK setara freeze authority, extension tak dikenal / parse gagal = UNKNOWN, TransferFee = pajak (aturan >= 10 % lama). " +
      "SELLABILITY/honeypot TIDAK PERNAH diisi RPC — hanya data yang mengukur kemampuan jual. Data keamanan wajib boleh dipenuhi RPC akun " +
      "mint (sumber langsung). RETRY T0/T1: UNKNOWN berjenis GALAT_AMBIL/CAKUPAN antre ulang 5/15/45 mnt (maks 3x) dengan data segar, " +
      "kedaluwarsa 120 mnt -> EXPIRED (disimpan); kartu hanya hasil final/LOLOS/TOLAK. SCAN grup tidak memblokir T0: hanya cache; permintaan " +
      "baru di latar untuk token LOLOS T0, ditempel ke pipa_nilai tahap SCAN (enrichment). CORONG hanya solana+robinhood; chain lain " +
      "CHAIN_DITUNDA tanpa kartu; NEW_PAIR_BELUM_ADA tanpa kartu; SIAP pra-RD = SIAP_LEGACY tanpa backfill.",
    universe: "token pipa asal alpha di T0/T1; solana + robinhood",
    kasusDesainDilihat: [...KASUS_DESAIN_DILIHAT, "Click (RH, mc null)", "xp (Solana, semua null)", "GREENLAND (honeypot/mint-freeze null)", "PYUSD & USDC (uji parse RPC nyata)"],
    nilai: { batasBawahUsd: 40000, batasAtasUsd: 500000, valuasiProksiMargin: 2, retryJeda1: 5, retryJeda2: 15, retryJeda3: 45, kedaluwarsaMenit: 120, pajakTolakPct: 10,
      chains: "solana,robinhood", scanMemblokir: false, rpcMengisiSellability: false, extBerbahaya: "nonTransferable,permanentDelegate,transferHook,defaultAccountState=frozen,pausable" },
  },
];

/** Hash stabil (djb2 heksadesimal) atas nilai ambang — perubahan diam-diam akan terlihat di `aturan_versi`. */
export function hashAturan(nilai: Record<string, number | string | boolean>): string {
  const s = JSON.stringify(Object.keys(nilai).sort().map((k) => [k, nilai[k]]));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Versi AKTIF sebuah aturan (yang boleh dipakai keputusan baru); null bila tidak ada. */
export function aturanAktif(nama: NamaAturan): AturanBeku | null {
  return ATURAN_BEKU.find((a) => a.nama === nama && a.aktif) ?? null;
}

/**
 * Label versi yang DICATAT pada tiap keputusan. Bila `nilaiKini` (nilai yang benar-benar dipakai kode saat ini)
 * berbeda dari nilai yang dibekukan, label mendapat akhiran `+drift:<hash>` — supaya baris hasil tidak diam-diam
 * ikut versi beku padahal ambangnya sudah bergeser.
 */
export function versiEfektif(nama: NamaAturan, nilaiKini?: Record<string, number | string | boolean>): string {
  const a = aturanAktif(nama);
  if (!a) return `${nama}-TIDAK-TERDAFTAR`;
  if (!nilaiKini) return a.versi;
  const h = hashAturan(nilaiKini);
  return h === hashAturan(a.nilai) ? a.versi : `${a.versi}+drift:${h}`;
}

/** Sudah lewat waktu pembekuan? Hasil sebelum ini hanya EKSPLORASI desain, bukan evaluasi. */
export function sesudahPembekuan(nama: NamaAturan, pada: number): boolean {
  const a = aturanAktif(nama);
  return a !== null && pada >= a.dibekukanPada;
}

const adaTabel = (db: Database.Database, n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);

/**
 * Tulis seluruh metadata pembekuan ke `aturan_versi` (idempoten). Baris yang sudah ada TIDAK pernah diubah;
 * bila nilainya bergeser tanpa versi naik, dicatat baris TERPISAH `<versi>+drift@<ts>` sebagai jejak audit.
 */
export function catatAturanVersi(db: Database.Database, now = Date.now()): number {
  if (!adaTabel(db, "aturan_versi")) return 0;
  let n = 0;
  for (const a of ATURAN_BEKU) {
    const h = hashAturan(a.nilai);
    const lama = db.prepare("SELECT hash FROM aturan_versi WHERE nama = ? AND versi = ?").get(a.nama, a.versi) as { hash: string } | undefined;
    const versi = lama && lama.hash !== h ? `${a.versi}+drift@${now}` : a.versi;
    if (lama && lama.hash === h) continue;
    db.prepare(
      `INSERT OR IGNORE INTO aturan_versi (nama, versi, dibekukan_pada, rationale, universe, kasus_desain_dilihat, nilai_json, hash, dicatat_pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(a.nama, versi, a.dibekukanPada, a.rationale, a.universe, JSON.stringify(a.kasusDesainDilihat), JSON.stringify(a.nilai), h, now);
    n++;
  }
  return n;
}

/** Rancangan = pra-registrasi yang BELUM dijalankan dan belum dipakai satu pun keputusan. */
export const RANCANGAN = ATURAN_BEKU.filter((a) => a.rancangan === true && !a.aktif);

/** Ringkasan untuk rapor `/observasi`. Rancangan ikut ditampilkan, ditandai jelas agar tidak terbaca aktif. */
export function teksAturanVersi(): string[] {
  const baris = ATURAN_BEKU.filter((a) => a.aktif).map((a) =>
    `${a.nama} ${a.versi} (beku ${new Date(a.dibekukanPada).toISOString().slice(0, 16)}Z, kasus desain dilihat: ${a.kasusDesainDilihat.join("/")})`);
  if (RANCANGAN.length) {
    baris.push(`RANCANGAN (belum dijalankan, tanpa gerbang): ${RANCANGAN.map((a) => a.versi).join(", ")} — docs/riset/ponyin-peta.md §6`);
  }
  return baris;
}
