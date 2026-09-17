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

export type NamaAturan = "SW_ENTRY" | "ABSORPSI" | "TS" | "KAWAL" | "MP" | "VOLUME" | "BUNDLE";

export interface AturanBeku {
  nama: NamaAturan;
  versi: string;
  /** ms UTC — saat ambang DIBEKUKAN, bukan saat baris ini ditulis. Evaluasi hanya sah sesudah tanggal ini. */
  dibekukanPada: number;
  /** false = versi lama; tetap terdaftar sebagai audit, tidak boleh dipakai keputusan baru. */
  aktif: boolean;
  rationale: string;
  universe: string;
  /** Kasus yang SUDAH dilihat saat ambang dikarang → bukan bukti out-of-sample. */
  kasusDesainDilihat: string[];
  nilai: Record<string, number | string | boolean>;
}

/** Waktu pembekuan ditulis dalam UTC. Tanggal harian yang dipakai tim adalah WIB (UTC+7) — lihat komentar per baris. */
const HARI = (y: number, m: number, d: number, jam = 0): number => Date.UTC(y, m - 1, d, jam, 0, 0);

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

/** Ringkasan untuk rapor `/observasi`. */
export function teksAturanVersi(): string[] {
  return ATURAN_BEKU.filter((a) => a.aktif).map((a) =>
    `${a.nama} ${a.versi} (beku ${new Date(a.dibekukanPada).toISOString().slice(0, 16)}Z, kasus desain dilihat: ${a.kasusDesainDilihat.join("/")})`);
}
