// ============================================================================
// ZONA SUPPORT / RESISTANCE dari lilin (4H) — fungsi MURNI, bebas look-ahead (riset sr-swing 25 Sep 2026).
//
// Meniru cara baca grafik Lord Jewawut (PONS 4H): beli mengumpul di dasar lokal & di bekas atap yang sudah
// ditembus (resistance → support), jual di puncak lokal / atap range. Modul ini hanya MENDETEKSI zona; tidak
// berdagang, tidak menyentuh DB/jaringan. Simulator & hasil: docs/riset/skrip/sr-swing/.
//
// Aturan bebas look-ahead: `zonaSr(lilin, k)` hanya membaca lilin[0..k] (lilin k dianggap SUDAH tutup).
// Titik swing (fractal) di indeks j baru dianggap sah bila j + sayap ≤ k (sayap lilin sesudahnya sudah tutup).
//
// Definisi:
//   • swing high  j : high[j] > high tiap lilin dalam ±sayap (≥ di kiri, > di kanan → satu titik per puncak datar)
//   • swing low   j : low[j]  < low  tiap lilin dalam ±sayap
//   • zona        : titik swing (H dan L bersama) diurutkan menurut harga lalu dikelompokkan rakus: titik masuk
//                   kelompok selama harga ≤ harga terendah kelompok × (1 + lebarGabung). Lebar zona ≤ ~8 %.
//                   Pita zona = [min × (1 − pad), maks × (1 + pad)].
//   • sentuh      : jumlah titik swing di dalam zona.
//   • pantul      : lilin sesudah titik swing pertama zona (≤ k) yang ekornya MASUK pita lalu TUTUP di luar pita
//                   pada sisi asal (dari atas: low ≤ hi & close > hi = pantulan support; dari bawah: high ≥ lo &
//                   close < lo = penolakan resistance). Lilin yang sama tidak dihitung dua kali.
//   • flip        : zona pernah jadi resistance (ada swing high / penolakan dari bawah), lalu ada lilin TUTUP di
//                   atas pita (tembus), harga menjauh (tutup ≥ hi × (1 + jarakUji)), lalu ekor menguji pita dari atas dan harga TUTUP kembali di atas hi sebelum
//                   ada tutup di bawah lo → resistance berbalik jadi support ("bekas area breakout" PONS 25–28M).
//                   Tutup di bawah lo saat diuji = harga cuma lewat → tidak flip, hitung ulang dari awal.
//                   Kebalikannya (support ditembus ke bawah, diuji dari bawah, tutup lagi di bawah lo) = flipTurun.
//   • kekuatan    : sentuh + pantul + bonusFlip × (flip ? 1 : 0). Tanpa peluruhan umur (sengaja sederhana).
//   • peran       : relatif terhadap close lilin k — "support" bila hi < close, "resistance" bila lo > close,
//                   "dalam" bila close di dalam pita.
// ============================================================================

export interface LilinSr {
  t: number; // detik atau ms — hanya untuk dilaporkan, tidak dipakai menghitung
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface OpsiZonaSr {
  sayap: number; // lebar fractal (lilin kiri & kanan), default 2
  lebarGabung: number; // maks lebar kelompok relatif terhadap harga terendahnya, default 0,08
  pad: number; // pelebaran pita tiap sisi, default 0,02
  bonusFlip: number; // tambahan kekuatan untuk flip resistance→support, default 2
  maksLilin: number; // hanya lilin terakhir sebanyak ini yang dipakai (0 = semua), default 0
  jarakUji: number; // sesudah tembus, harga harus tutup ≥ jarak ini di luar pita dulu sebelum "uji ulang" dihitung, default 0,05
}

export const OPSI_ZONA_SR_BAKU: OpsiZonaSr = { sayap: 2, lebarGabung: 0.08, pad: 0.02, bonusFlip: 2, maksLilin: 0, jarakUji: 0.05 };

export interface TitikSwing {
  idx: number;
  harga: number;
  jenis: "H" | "L";
}

export interface ZonaSr {
  lo: number;
  hi: number;
  mid: number;
  sentuh: number;
  nHigh: number;
  nLow: number;
  pantul: number;
  pantulSupport: number;
  pantulResistance: number;
  flip: boolean;
  flipTurun: boolean;
  kekuatan: number;
  idxPertama: number;
  idxTerakhir: number; // swing atau pantulan terakhir
  peran: "support" | "resistance" | "dalam";
}

/** Titik swing yang SUDAH terkonfirmasi pada lilin k (hanya lilin ≤ k). */
export function titikSwing(lilin: readonly LilinSr[], k: number, sayap = 2, mulai = 0): TitikSwing[] {
  const out: TitikSwing[] = [];
  const akhir = Math.min(k, lilin.length - 1) - sayap;
  for (let j = Math.max(mulai, sayap); j <= akhir; j++) {
    const x = lilin[j]!;
    let isH = true, isL = true;
    for (let d = 1; d <= sayap && (isH || isL); d++) {
      const kiri = lilin[j - d]!, kanan = lilin[j + d]!;
      if (!(x.h >= kiri.h && x.h > kanan.h)) isH = false;
      if (!(x.l <= kiri.l && x.l < kanan.l)) isL = false;
    }
    if (isH && x.h > 0) out.push({ idx: j, harga: x.h, jenis: "H" });
    if (isL && x.l > 0) out.push({ idx: j, harga: x.l, jenis: "L" });
  }
  // Swing di tepi awal (lilin pertama sesudah lahir) tidak punya sayap kiri penuh: dasar/puncak peluncuran
  // tetap berarti bagi pembaca grafik, jadi j < sayap dihitung dengan sayap kiri yang tersedia.
  for (let j = mulai; j < Math.min(sayap, akhir + 1); j++) {
    const x = lilin[j]!;
    let isH = true, isL = true;
    for (let d = 1; d <= sayap; d++) {
      const kanan = lilin[j + d]!;
      if (!(x.h > kanan.h)) isH = false;
      if (!(x.l < kanan.l)) isL = false;
      if (j - d >= 0) { const kiri = lilin[j - d]!; if (!(x.h >= kiri.h)) isH = false; if (!(x.l <= kiri.l)) isL = false; }
    }
    if (isH && x.h > 0) out.push({ idx: j, harga: x.h, jenis: "H" });
    if (isL && x.l > 0) out.push({ idx: j, harga: x.l, jenis: "L" });
  }
  return out.sort((a, b) => a.idx - b.idx);
}

/** Zona S/R pada lilin k (lilin[0..k] saja). Diurutkan menurut harga naik. */
export function zonaSr(lilin: readonly LilinSr[], k: number, opsi: Partial<OpsiZonaSr> = {}): ZonaSr[] {
  const o = { ...OPSI_ZONA_SR_BAKU, ...opsi };
  if (k < 0 || lilin.length === 0) return [];
  const kk = Math.min(k, lilin.length - 1);
  const mulai = o.maksLilin > 0 ? Math.max(0, kk - o.maksLilin + 1) : 0;
  const titik = titikSwing(lilin, kk, o.sayap, mulai);
  if (titik.length === 0) return [];

  // kelompokkan menurut harga (rakus, lebar ≤ lebarGabung dari harga terendah kelompok)
  const urut = [...titik].sort((a, b) => a.harga - b.harga);
  const kelompok: TitikSwing[][] = [];
  for (const t of urut) {
    const g = kelompok[kelompok.length - 1];
    if (g && t.harga <= g[0]!.harga * (1 + o.lebarGabung)) g.push(t);
    else kelompok.push([t]);
  }

  const close = lilin[kk]!.c;
  const zona: ZonaSr[] = [];
  for (const g of kelompok) {
    const minH = g[0]!.harga, maksH = g[g.length - 1]!.harga;
    const lo = minH * (1 - o.pad), hi = maksH * (1 + o.pad);
    const idxPertama = Math.min(...g.map((x) => x.idx));
    let idxTerakhir = Math.max(...g.map((x) => x.idx));
    const idxSwing = new Set(g.map((x) => x.idx));
    let pantulS = 0, pantulR = 0;
    const jenisDi = new Map<number, Set<"H" | "L">>();
    for (const t of g) { const s = jenisDi.get(t.idx) ?? new Set(); s.add(t.jenis); jenisDi.set(t.idx, s); }
    // peran historis dicatat KRONOLOGIS (swing H di idx j menjadikan zona resistance sejak j, bukan sebelumnya)
    let pernahResistance = false, pernahSupport = false;
    let tembusAtas = false, flip = false, tembusBawah = false, flipTurun = false, ujiAtas = false, ujiBawah = false, jauhAtas = false, jauhBawah = false;
    for (let i = idxPertama; i <= kk; i++) {
      const js = jenisDi.get(i);
      if (js?.has("H")) pernahResistance = true;
      if (js?.has("L")) pernahSupport = true;
      if (i === idxPertama) continue;
      const x = lilin[i]!;
      const prev = lilin[i - 1]!;
      // keadaan sebelum lilin ini: di atas pita / di bawah pita / di dalam
      const dariAtas = prev.c > hi, dariBawah = prev.c < lo;
      if (!idxSwing.has(i)) {
        if (dariAtas && x.l <= hi && x.c > hi) { pantulS++; idxTerakhir = Math.max(idxTerakhir, i); pernahSupport = true; }
        else if (dariBawah && x.h >= lo && x.c < lo) { pantulR++; idxTerakhir = Math.max(idxTerakhir, i); pernahResistance = true; }
      }
      // flip naik: resistance → tembus (tutup di atas) → ekor masuk pita dari atas → TUTUP kembali di atas hi
      // sebelum ada tutup di bawah lo. Tutup di bawah lo saat diuji = uji gagal (harga cuma lewat), mulai ulang.
      if (!flip) {
        if (!tembusAtas) { if (pernahResistance && x.c > hi) { tembusAtas = true; jauhAtas = false; } }
        else {
          if (!jauhAtas && x.c >= hi * (1 + o.jarakUji)) jauhAtas = true;
          else if (jauhAtas && x.l <= hi) ujiAtas = true;
          if (x.c < lo) { tembusAtas = false; ujiAtas = false; }
          else if (ujiAtas && x.c > hi) { flip = true; idxTerakhir = Math.max(idxTerakhir, i); }
        }
      }
      // flip turun (cermin): support → tutup di bawah lo → ekor masuk pita dari bawah → tutup kembali di bawah lo
      if (!flipTurun) {
        if (!tembusBawah) { if (pernahSupport && x.c < lo) { tembusBawah = true; jauhBawah = false; } }
        else {
          if (!jauhBawah && x.c <= lo * (1 - o.jarakUji)) jauhBawah = true;
          else if (jauhBawah && x.h >= lo) ujiBawah = true;
          if (x.c > hi) { tembusBawah = false; ujiBawah = false; }
          else if (ujiBawah && x.c < lo) { flipTurun = true; idxTerakhir = Math.max(idxTerakhir, i); }
        }
      }
    }
    const sentuh = g.length;
    const pantul = pantulS + pantulR;
    const peran: ZonaSr["peran"] = hi < close ? "support" : lo > close ? "resistance" : "dalam";
    zona.push({
      lo, hi, mid: Math.sqrt(lo * hi), sentuh,
      nHigh: g.filter((x) => x.jenis === "H").length,
      nLow: g.filter((x) => x.jenis === "L").length,
      pantul, pantulSupport: pantulS, pantulResistance: pantulR,
      flip, flipTurun,
      kekuatan: sentuh + pantul + (flip ? o.bonusFlip : 0),
      idxPertama, idxTerakhir, peran,
    });
  }
  return zona.sort((a, b) => a.lo - b.lo);
}

/** Support di bawah harga `acuan` (hi < acuan), terkuat dulu; seri → lebih banyak titik swing → lebih dekat. */
export function supportDiBawah(zona: readonly ZonaSr[], acuan: number, minKekuatan = 1): ZonaSr[] {
  return zona.filter((z) => z.hi < acuan && z.kekuatan >= minKekuatan)
    .sort((a, b) => b.kekuatan - a.kekuatan || b.sentuh - a.sentuh || b.hi - a.hi);
}

/** Resistance di atas harga `acuan` (lo > acuan), terdekat dulu. Generik: menerima ZonaSr penuh maupun zona ringkas (cache). */
export function resistanceDiAtas<T extends Pick<ZonaSr, "lo" | "kekuatan">>(zona: readonly T[], acuan: number, minKekuatan = 1): T[] {
  return zona.filter((z) => z.lo > acuan && z.kekuatan >= minKekuatan).sort((a, b) => a.lo - b.lo);
}
