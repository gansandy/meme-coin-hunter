// ============================================================================
// KONTRAK KEPUTUSAN v2
//
// Semua gerbang berbicara dalam bahasa yang sama. Tidak ada `setTokenStatus`
// di gerbang; gerbang hanya MENGEMBALIKAN penilaian, pipa yang memutuskan.
//
// Empat hasil — dan aturan yang tidak boleh dilanggar:
//   LOLOS       gerbang ini lewat
//   TAHAN       belum cukup (skor, umur, volume) → dinilai lagi nanti
//   TOLAK       terbukti buruk → dibuang
//   TIDAK_TAHU  fakta yang DIBUTUHKAN tidak tersedia → bukan tolak, bukan tahan;
//               dijadwalkan ulang. "Tidak tahu" ≠ "buruk". Kelas bug ini muncul
//               empat kali di sistem lama (KOL kosong, fee kosong, launchpad tak
//               diketahui, candle gagal) dan mematikan sinyal 1,5 hari.
// ============================================================================

export type Hasil = "LOLOS" | "TAHAN" | "TOLAK" | "TIDAK_TAHU";

// LAJUR: NORMAL = aturan penuh. EARLY = token sangat muda dengan wallet pintar
// sudah masuk — risiko tinggi, aturan berbeda di gerbang yang sama (lihat
// config.earlyCall). Satu jejak, satu buku, dua lajur — bukan dua sistem.
export type Lajur = "NORMAL" | "EARLY";

export type NamaGerbang =
  | "syaratPasar" // likuiditas/volume/umur/mcap — bukan bahaya, hanya "belum layak sinyal"
  | "eksekusi" // biaya pulang-pergi & kemampuan keluar
  | "keamanan" // honeypot, pajak, mint/freeze, LP, kepemilikan
  | "distribusi" // holder debu, farming, semua-nyangkut, top-10, bundle/rat/sniper
  | "aliran" // volume nyata vs mesin, holder baru vs volume, beku+volume, smart wallet, turnover
  | "struktur" // support, tangga, arah, anti-kejar
  | "perhatian" // narasi — HANYA konfirmasi
  | "persona" // syarat wajib gaya berburu yang dipilih
  | "risikoImbalan"; // skor ≥ ambang, rencana entry & ukuran posisi layak
// "dewanAi" (beberapa model AI menilai independen) dibuang 10 Sep 2026 — jejak lama di tabel
// keputusan masih memuat gerbang bernama itu; pembaca jejak jangan menganggapnya ada di URUTAN_GERBANG.

export const URUTAN_GERBANG: NamaGerbang[] = [
  "syaratPasar",
  "eksekusi",
  "keamanan",
  "distribusi",
  "aliran",
  "struktur",
  "perhatian",
  "persona",
  "risikoImbalan",
];

// Bendera = penanda temuan (dulu tersebar sebagai RiskFlag & HolderFlag).
// Dipakai untuk penalti skor lunak dan tampilan.
export type Bendera =
  // keamanan
  | "HONEYPOT"
  | "PAJAK_TINGGI"
  | "MINTABLE"
  | "OWNER_BERBAHAYA"
  | "LP_TIDAK_TERKUNCI"
  | "DATA_KEAMANAN_TERBATAS"
  // distribusi
  | "HOLDER_SEDIKIT"
  | "HOLDER_TERKONSENTRASI"
  | "TOP_HOLDER_RECEH"
  | "HOLDER_FARMING"
  | "HOLDER_DIDEBU_BANYAK"
  | "SCAM_TRANSFER_IN" // user 10 Sep 2026: mayoritas didebu + KOL hanya dikirimi → pasti scam
  | "SEMUA_NYANGKUT"
  | "EARLY_HOLDER_DUMP_RISK"
  | "BUNDLE_TINGGI"
  | "RAT_WALLET_TINGGI"
  | "SNIPER_DOMINAN"
  | "DEV_PEGANG_BANYAK"
  | "ADA_WALLET_SERING_RUG"
  | "DATA_HOLDER_TERBATAS"
  // aliran
  | "WASH_TRADING"
  | "VOLUME_SISIR"
  | "DIVERGENSI_HARGA_VOLUME"
  | "CALL_SMART_MONEY" // CA diteruskan user dari alert Fomo/copyfomo (smart money masuk)
  | "MIRIP_GURU" // profil aliran menyerupai fase awal pemenang di tab Guru
  | "TURNOVER_EKSTREM"
  | "RAWAN_DUMP"
  | "HOLDER_BEKU_VOLUME_NAIK"
  | "RUG_RATIO_TINGGI"
  | "BOT_FARMING"
  | "HOLDER_CEPAT_KABUR"
  | "TRADER_KABUR"
  // penyerapan penjual (kerangka trenching): dip diserap & reclaim vs pembeli hilang
  | "PENYERAPAN_SEHAT"
  | "PENYERAPAN_LEMAH"
  // sinyal positif
  | "ADA_WALLET_JAGO"
  | "ADA_KOL"
  | "TRADER_CONVICTION"
  | "HOLDER_TAHAN_LAMA"
  | "WALLET_PANTAUAN_PEGANG"
  // struktur
  | "GRAFIK_TANGGA"
  | "BUTA_TEKNIKAL"
  // informasi (tanpa penalti — riset: daya prediksi minimal)
  | "TWITTER_GANTI_NAMA"
  | "DEV_SERIAL"
  // uji coba 3 Sep 2026 — dicatat untuk diukur, tidak mengubah keputusan
  | "SMART_MONEY_BOT_DOMINAN" // wallet bertag bot/sniper lebih banyak dari smart money bersih
  | "SINYAL_GMGN" // token datang dari feed sinyal resmi GMGN (smart money beli / call platform)
  | "SINYAL_HOOD" // token datang dari HOOD INTEL (runner / smart-feed / alert) — Robinhood
  | "SINYAL_RUNNER" // skor runner sendiri (belajar/runner.ts) — semua chain
  | "TERLAMBAT" // "is it too late already?": harga ≥2,5× sejak sinyal pertama atau sinyal pertama >6 jam lalu (info, diukur)
  | "FORENSIK_HOOD_BURUK" // forensik HOOD: honeypot / duplikat sosial / dev serial parah (Robinhood)
  | "DEWAN_TIDAK_SETUJU"; // warisan: Dewan AI (dibuang 10 Sep 2026) — masih ada di jejak keputusan lama, tidak dipasang lagi

// Bukti angka yang ditunjukkan ke user — bukan kalimat, tapi nilai yang bisa dicek.
export type Bukti = Record<string, string | number | boolean | null>;

export interface HasilGerbang {
  nama: NamaGerbang;
  hasil: Hasil;
  alasan: string; // satu kalimat, bahasa Indonesia, untuk manusia
  bukti: Bukti; // angka-angka yang mendasari
  bendera: Bendera[]; // temuan (positif & negatif)
  // Fakta yang TIDAK tersedia. Diisi bila hasil TIDAK_TAHU, atau bila gerbang
  // tetap LOLOS tapi sebagian penilaiannya dilewati karena data kosong.
  faktaHilang: string[];
  // Poin skor yang disumbangkan gerbang ini (kalau ada) — diisi risikoImbalan
  // saat merangkum, bukan tiap gerbang.
  durasiMs?: number;
}

// Item checklist — bentuk lama dipertahankan supaya Telegram yang dipindah utuh
// tetap bisa membacanya. `ok: null` = data tidak tersedia.
export interface ChecklistItem {
  label: string;
  ok: boolean | null;
  detail: string;
}

export interface JejakKeputusan {
  tokenId: number;
  pada: number;
  mode: "BAYANGAN" | "AKTIF";
  hasil: Hasil;
  gerbangPenahan: NamaGerbang | null;
  skor: number | null;
  persona: string;
  gerbang: HasilGerbang[];
  checklist: ChecklistItem[]; // ringkasan untuk Telegram/dossier
  bendera: Bendera[];
  cobaLagiPada: number | null; // TIDAK_TAHU / TAHAN: kapan dinilai ulang
  jalur: "PENUH" | "HEMAT"; // HEMAT = tanpa panggilan API (data DB saja)
  lajur: Lajur;
  faktaRingkas: Record<string, unknown>; // snapshot fakta inti + asal & waktu
}

// Kapan sebuah keputusan TIDAK_TAHU dicoba lagi: 3 → 6 → 10 → 10 … menit.
// Dibatasi 10 menit: memecoin bergerak dalam hitungan menit — $911 (skor 82) pernah
// terjadwal 48 menit hanya karena satu candle gagal empat kali berturut.
export function jadwalCobaLagi(kegagalanBerturut: number): number {
  const menit = Math.min(10, 3 * Math.pow(2, Math.max(0, kegagalanBerturut)));
  return Date.now() + menit * 60_000;
}

// Helper pembuat hasil gerbang — supaya setiap gerbang seragam dan ringkas.
export function lolos(nama: NamaGerbang, alasan: string, bukti: Bukti = {}, bendera: Bendera[] = [], faktaHilang: string[] = []): HasilGerbang {
  return { nama, hasil: "LOLOS", alasan, bukti, bendera, faktaHilang };
}
export function tahan(nama: NamaGerbang, alasan: string, bukti: Bukti = {}, bendera: Bendera[] = []): HasilGerbang {
  return { nama, hasil: "TAHAN", alasan, bukti, bendera, faktaHilang: [] };
}
export function tolak(nama: NamaGerbang, alasan: string, bukti: Bukti = {}, bendera: Bendera[] = []): HasilGerbang {
  return { nama, hasil: "TOLAK", alasan, bukti, bendera, faktaHilang: [] };
}
export function tidakTahu(nama: NamaGerbang, faktaHilang: string[], alasan?: string): HasilGerbang {
  return {
    nama,
    hasil: "TIDAK_TAHU",
    alasan: alasan ?? `Data belum tersedia: ${faktaHilang.join(", ")} — dicoba lagi nanti, bukan ditolak`,
    bukti: {},
    bendera: [],
    faktaHilang,
  };
}
