// ============================================================================
// BUNDLE-SKOR-1 — bundle berhenti menjadi GERBANG KERAS, menjadi SKOR + LABEL (18 Sep 2026).
//
// Dua bukti independen menyuruh perubahan ini:
//   (a) `docs/riset/kasus-allinu.md` — ALLINU 121×: dari 134 keputusan, 68 TOLAK oleh gerbang `distribusi`
//       dengan alasan "Bundle 40–68 %". Token itu lahir di launchpad stonkfun yang MEMANG mem-bundle, dan
//       `bundlerRate` meluruh 68 % → 40 % selama lima hari; jadi seluruh kelas token launchpad tertutup
//       3–5 hari pertama. Pemilik tidak pernah menerima kartu di mcap $240–640 rb.
//   (b) `docs/riset/hasil-j.md` ablasi higiene — saringan bundler adalah saringan PALING MERUSAK dari sepuluh
//       yang diuji (−2,11 pp); bundler ≤ 10 % maupun ≤ 40 % sama-sama gagal membalik tanda.
//   (c) retro produksi 15 hari (lihat `docs/riset/RANCANGAN-BUNDLE-SKOR.md` §3): token yang DITOLAK karena
//       bundle berperilaku hampir sama dengan token yang LOLOS semua gerbang (≥2× 25,3 % vs 28,5 %;
//       rug −90 % 15,5 % vs 16,8 %) — gerbang ini tidak memisahkan apa pun. KECUALI pita ≥ 70 %: rug 42,9 %
//       (n = 14) → bobot besar, bukan gerbang.
//
// Aturan baru (lihat `aturanVersi.ts` → BUNDLE-SKOR-1 untuk nilai beku & pengakuan bias):
//   • bundle ≥ 40 %  → PENALTI SKOR + label `Bundle 40–68 %` di kartu. TIDAK menolak sendirian.
//   • bundle ≥ 68 %  → penalti BESAR (pita yang retro-nya memang lebih sering rug) — tetap bukan gerbang.
//   • TOLAK hanya bila bundle tinggi DAN ada ≥ 1 bukti pendukung DISTRIBUSI NYATA (honeypot, LP ditarik,
//     dev/insider besar, rat wallet, top-10 terkonsentrasi, farming/didebu, scam transfer-in, semua nyangkut,
//     trader kabur, rug-ratio GMGN) ATAU peluncurnya berstatus HITAM (`arcPeluncur`).
//   • Launchpad yang mem-bundle secara STRUKTURAL (stonkfun, pump-style) dicatat `struktural = true` dan
//     penaltinya dipotong — jangan menghukum dua kali untuk satu fakta yang sama.
//
// Modul ini MURNI: tanpa DB, tanpa jaringan, tanpa config — supaya bisa diuji sintetis dan supaya ambangnya
// hanya hidup di satu tempat (ATURAN_BEKU). Diuji: `src2/alat/uji-bundle-skor.ts`.
// CATATAN CAKUPAN: hanya jalur KARTU/paper (pipa keputusan v2). Jalur live (`eksekutorLive`) tidak memakai
// modul ini sama sekali dan TIDAK berubah.
// ============================================================================

/** Ambang beku BUNDLE-SKOR-1. Nilai yang sama didaftarkan di `aturanVersi.ts` — jangan ubah salah satunya saja. */
export const AMBANG_BUNDLE = {
  /** ≥ ini = "bundle tinggi": label + penalti (dulu: TOLAK). */
  ambangPct: 40,
  /** ≥ ini = pita yang retro-nya lebih sering rug (42,9 % pada n = 14) → penalti besar. */
  ambangEkstremPct: 68,
  /** Pita lama 20–40 % (penalti lunak) — tidak diubah. */
  ambangSedangPct: 20,
  penaltiSedang: 8,
  penaltiTinggi: 12,
  penaltiEkstrem: 25,
  /** Launchpad yang memang mem-bundle: penalti dipotong ke nilai ini (jangan hukum ganda). */
  penaltiStruktural: 6,
  /** Berapa bukti pendukung distribusi nyata yang dibutuhkan sebelum bundle boleh MENOLAK. */
  minBuktiPendukung: 1,
} as const;

/** Bukti "distribusi nyata sedang terjadi / supply memang dikuasai" — bukan sekadar cara token itu lahir. */
export interface BuktiDistribusiNyata {
  honeypot: boolean;
  /** Likuiditas turun tajam dari puncak jendela pantau, atau LP terbukti tidak terkunci di pool non-launchpad. */
  lpDitarik: boolean;
  /** devTeamHoldRate di atas batas — dev/insider masih memegang porsi besar yang bisa dilepas. */
  devInsiderBesar: boolean;
  ratWalletTinggi: boolean;
  top10Terkonsentrasi: boolean;
  farmingAtauDidebu: boolean;
  scamTransferIn: boolean;
  semuaNyangkut: boolean;
  /** Top trader sudah keluar (rasio masih-hold rendah) — pelepasan yang benar-benar terlihat. */
  traderKabur: boolean;
  rugRatioTinggi: boolean;
}

const NAMA_BUKTI: Record<keyof BuktiDistribusiNyata, string> = {
  honeypot: "honeypot",
  lpDitarik: "LP ditarik",
  devInsiderBesar: "dev/insider pegang besar",
  ratWalletTinggi: "rat wallet tinggi",
  top10Terkonsentrasi: "top-10 terkonsentrasi",
  farmingAtauDidebu: "farming/holder didebu",
  scamTransferIn: "scam transfer-in",
  semuaNyangkut: "semua nyangkut",
  traderKabur: "top trader kabur",
  rugRatioTinggi: "rug-ratio GMGN tinggi",
};

export interface MasukanBundle {
  /** Persen 0–100. null = TIDAK DIKETAHUI — bukan nol, bukan buruk (tidak ada label, tidak ada penalti). */
  bundlePct: number | null;
  /** Token lahir di launchpad yang mem-bundle secara struktural (stonkfun/pump-style). */
  struktural: boolean;
  launchpad: string | null;
  /** Peluncur berstatus HITAM (`arcPeluncur.tolakPeluncurHitam`). */
  peluncurHitam: boolean;
  peluncurAlasan?: string | null;
  bukti: Partial<BuktiDistribusiNyata>;
}

export interface VonisBundle {
  bundlePct: number | null;
  struktural: boolean;
  /** Label untuk kartu, mis. "Bundle 40–68 %". null = tidak ada yang perlu dilabeli. */
  label: string | null;
  /** Poin skor yang DIKURANGI (≥ 0). */
  penalti: number;
  /** Pasang bendera BUNDLE_TINGGI? */
  benderaTinggi: boolean;
  /** Alasan TOLAK, atau null = lolos dengan label + penalti. */
  tolak: string | null;
  /** Bukti pendukung yang benar-benar ditemukan (nama manusiawi). */
  pendukung: string[];
  /** Apa yang aturan LAMA (`bundle > 40 → TOLAK`) akan putuskan — untuk hitung shadow. */
  vonisLama: "tolak" | "lolos";
}

/** Pita label. Dua pita di atas ambang supaya kartu menyebut kelasnya, bukan angka mentah yang meluruh. */
export function labelBundle(b: number, struktural: boolean, launchpad: string | null): string {
  const pita = b >= AMBANG_BUNDLE.ambangEkstremPct
    ? `Bundle ≥ ${AMBANG_BUNDLE.ambangEkstremPct} %`
    : b >= AMBANG_BUNDLE.ambangPct
      ? `Bundle ${AMBANG_BUNDLE.ambangPct}–${AMBANG_BUNDLE.ambangEkstremPct} %`
      : `Bundle ${AMBANG_BUNDLE.ambangSedangPct}–${AMBANG_BUNDLE.ambangPct} %`;
  return struktural ? `${pita} (launchpad ${launchpad ?? "bundled"} — struktural)` : pita;
}

/**
 * Vonis bundle. MURNI. Tidak pernah menolak hanya karena angka bundle: penolakan butuh bukti distribusi nyata
 * atau peluncur hitam. `bundlePct === null` = tidak diketahui → tanpa label, tanpa penalti, tanpa tolak.
 */
export function nilaiBundle(m: MasukanBundle): VonisBundle {
  const b = m.bundlePct;
  const kosong: VonisBundle = {
    bundlePct: b, struktural: m.struktural, label: null, penalti: 0, benderaTinggi: false,
    tolak: null, pendukung: [], vonisLama: "lolos",
  };
  if (b === null || !Number.isFinite(b)) return kosong;

  const pendukung = (Object.keys(NAMA_BUKTI) as Array<keyof BuktiDistribusiNyata>)
    .filter((k) => m.bukti[k] === true)
    .map((k) => NAMA_BUKTI[k]);
  const vonisLama: "tolak" | "lolos" = b > AMBANG_BUNDLE.ambangPct ? "tolak" : "lolos";

  if (b < AMBANG_BUNDLE.ambangSedangPct) return { ...kosong, vonisLama };
  if (b < AMBANG_BUNDLE.ambangPct) {
    // Pita 20–40 %: perilaku lama dipertahankan (penalti lunak, bendera, tanpa tolak).
    return {
      ...kosong, vonisLama, benderaTinggi: true,
      label: labelBundle(b, m.struktural, m.launchpad),
      penalti: m.struktural ? Math.min(AMBANG_BUNDLE.penaltiSedang, AMBANG_BUNDLE.penaltiStruktural) : AMBANG_BUNDLE.penaltiSedang,
    };
  }

  const dasar = b >= AMBANG_BUNDLE.ambangEkstremPct ? AMBANG_BUNDLE.penaltiEkstrem : AMBANG_BUNDLE.penaltiTinggi;
  // Launchpad bundled: fakta "dia mem-bundle" sudah dijelaskan oleh cara lahirnya → penalti dipotong,
  // TAPI tidak dihapus (ekstrem tetap berat: separuh, bukan penaltiStruktural).
  const penalti = m.struktural
    ? (b >= AMBANG_BUNDLE.ambangEkstremPct ? Math.round(dasar / 2) : AMBANG_BUNDLE.penaltiStruktural)
    : dasar;
  const label = labelBundle(b, m.struktural, m.launchpad);

  if (m.peluncurHitam) {
    return {
      bundlePct: b, struktural: m.struktural, label, penalti, benderaTinggi: true, pendukung, vonisLama,
      tolak: `${label} dan peluncurnya HITAM${m.peluncurAlasan ? ` — ${m.peluncurAlasan}` : ""}`,
    };
  }
  if (pendukung.length >= AMBANG_BUNDLE.minBuktiPendukung) {
    return {
      bundlePct: b, struktural: m.struktural, label, penalti, benderaTinggi: true, pendukung, vonisLama,
      tolak: `${label} DAN distribusi nyata: ${pendukung.join(", ")}`,
    };
  }
  // Bundle tinggi sendirian → LOLOS dengan label + penalti. Inilah perubahan BUNDLE-SKOR-1.
  return { bundlePct: b, struktural: m.struktural, label, penalti, benderaTinggi: true, tolak: null, pendukung, vonisLama };
}
