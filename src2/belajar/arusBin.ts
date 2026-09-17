// ARUS PER BIN TERTUTUP — MODUL MURNI (17 Sep 2026, review Astra `astra/usulan/20260917-pdf-fidelity-profit.md` §2/§5.1
// dan `astra/usulan/20260917-2241-review-argus-absorpsi.md` butir 1–5).
//
// Satu tempat untuk lima kontrak data yang selama ini dilanggar diam-diam:
//   1. SWAP ≠ TRANSFER — hanya baris `jenis === "swap"` masuk beli/jual. Transfer biasa, deposit/withdraw LP,
//      flash/donation TIDAK PERNAH dihitung sebagai permintaan/penawaran. Baris yang dibuang dilaporkan (`bukanSwap`).
//   2. MISSING ≠ ZERO — `usd === null` (nominal tidak terukur) dan `arah === null` TIDAK menjadi 0; keduanya masuk
//      penghitung unknown dan menurunkan `cakupanUsd`. Bin tanpa satu pun baris terukur = `terukur: false`, BUKAN net 0.
//   3. WALLET UNKNOWN ≠ NONBOT — `wallet === null` (router/agregator/anonim) tidak dihitung sebagai alamat nyata dan
//      tidak boleh dipakai menyimpulkan "pembeli manusia". Ia dihitung terpisah (`tanpaWallet`).
//   4. ROLLING ≠ INTERVAL — bin di sini SELALU [t0, t1) tertutup-kiri/terbuka-kanan pada kisi UTC tetap
//      (`binMs`), jadi menjumlahkan bin = menjumlahkan periode yang sama persis, tanpa tumpang tindih.
//      `adaTumpangTindih()` dipakai untuk memeriksa sumber yang SUDAH teragregasi (mis. `mikro_token`).
//   5. WALLET UNIK TIDAK DIJUMLAHKAN ANTARBIN — `unionWallet()` menyatukan identitas; satu pembeli yang muncul di
//      tiga bin tetap SATU pembeli (uji Astra 2241 butir 4: 1 vs 2, bukan 3 vs 2).
//
// Modul ini tidak menyentuh DB, jaringan, maupun config. Diuji di `src2/alat/uji-semantik-data.ts`.
//
// ⚠ DUPLIKASI YANG DISENGAJA & HARUS DIGABUNG. Agen varian TS menulis `src2/keputusan/arusBin.ts` pada malam yang
// sama, dengan kontrak yang sama (batas bin UTC, unknown eksplisit, cakupan) plus fitur tambahan (`batasBinUtc`,
// `sellDecay`, `ledgerCakupan`, keandalan sumber). Berkas ini dipakai SW + absorpsi dan sengaja dibiarkan terpisah
// agar dua pekerjaan paralel tidak saling merusak pada 17 Sep malam. Setelah keduanya masuk main, gabungkan:
// pertahankan `src2/keputusan/arusBin.ts` sebagai kontrak tunggal dan ubah berkas ini menjadi adaptor tipis.

export type JenisArus = "swap" | "transfer" | "lp" | "unknown";

export interface BarisArus {
  ts: number;                      // ms epoch
  jenis: JenisArus;                // hanya "swap" yang dihitung sebagai arus beli/jual
  arah: "beli" | "jual" | null;    // null = tidak terbaca → unknown, BUKAN netral/0
  usd: number | null;              // null = nominal tidak terukur → unknown, BUKAN 0
  wallet: string | null;           // null = tidak teratribusi (router/anonim) → unknown, BUKAN "wallet nyata"
}

export interface BinArus {
  t0: number; t1: number;          // [t0, t1) — kisi UTC tetap, tidak tumpang tindih
  beliUsd: number; jualUsd: number; netUsd: number;
  nBeli: number; nJual: number;
  pembeli: string[]; penjual: string[];   // alamat TERATRIBUSI saja (unik dalam bin ini)
  tanpaUsd: number;                // baris swap yang nominalnya unknown
  tanpaWallet: number;             // baris swap yang walletnya unknown
  arahUnknown: number;             // baris swap yang arahnya unknown
  bukanSwap: number;               // baris transfer/LP/unknown yang dibuang
  terukur: boolean;                // ada ≥ 1 baris swap dengan usd terukur
}

export interface RingkasArus {
  bin: BinArus[];
  beliUsd: number; jualUsd: number; netUsd: number;
  binTerukur: number; binKosong: number;
  cakupanUsd: number;              // 0–1: baris swap ber-usd / seluruh baris swap (null bila tidak ada swap)
  cakupanWallet: number;           // 0–1: baris swap ber-wallet / seluruh baris swap
  nSwap: number; nBukanSwap: number;
}

const kisi = (ts: number, binMs: number): number => Math.floor(ts / binMs) * binMs;

/**
 * Bin tertutup [t0, t1) pada kisi UTC tetap `binMs`, dari `dari` (dibulatkan ke bawah ke kisi) sampai `sampai`.
 * Bin BERJALAN (yang t1-nya > `sampai`) TIDAK dibuat — bandingkan hanya bin yang sudah penuh.
 */
export function binTertutup(rows: BarisArus[], dari: number, sampai: number, binMs: number): RingkasArus {
  if (!(binMs > 0)) throw new Error("binMs harus > 0");
  const mulai = kisi(dari, binMs);
  const bin: BinArus[] = [];
  const idx = new Map<number, number>();
  for (let t = mulai; t + binMs <= sampai; t += binMs) {
    idx.set(t, bin.length);
    bin.push({ t0: t, t1: t + binMs, beliUsd: 0, jualUsd: 0, netUsd: 0, nBeli: 0, nJual: 0, pembeli: [], penjual: [], tanpaUsd: 0, tanpaWallet: 0, arahUnknown: 0, bukanSwap: 0, terukur: false });
  }
  const setBeli = bin.map(() => new Set<string>()), setJual = bin.map(() => new Set<string>());
  let nSwap = 0, nBukanSwap = 0, swapBerUsd = 0, swapBerWallet = 0;
  for (const r of rows) {
    if (!Number.isFinite(r.ts) || r.ts < mulai || r.ts >= sampai) continue;
    const j = idx.get(kisi(r.ts, binMs));
    if (j === undefined) continue;
    const b = bin[j]!;
    if (r.jenis !== "swap") { b.bukanSwap++; nBukanSwap++; continue; }   // KONTRAK 1: swap ≠ transfer/LP
    nSwap++;
    if (r.wallet === null || r.wallet === "") b.tanpaWallet++; else swapBerWallet++;   // KONTRAK 3
    if (r.arah === null) { b.arahUnknown++; if (r.usd !== null) swapBerUsd++; continue; }
    if (r.usd === null || !Number.isFinite(r.usd)) { b.tanpaUsd++; continue; }         // KONTRAK 2: missing ≠ 0
    swapBerUsd++;
    b.terukur = true;
    if (r.arah === "beli") { b.beliUsd += r.usd; b.nBeli++; if (r.wallet) setBeli[j]!.add(r.wallet.toLowerCase()); }
    else { b.jualUsd += r.usd; b.nJual++; if (r.wallet) setJual[j]!.add(r.wallet.toLowerCase()); }
  }
  let beliUsd = 0, jualUsd = 0, binTerukur = 0;
  for (let i = 0; i < bin.length; i++) {
    const b = bin[i]!;
    b.netUsd = b.beliUsd - b.jualUsd;
    b.pembeli = [...setBeli[i]!]; b.penjual = [...setJual[i]!];
    beliUsd += b.beliUsd; jualUsd += b.jualUsd;
    if (b.terukur) binTerukur++;
  }
  return {
    bin, beliUsd, jualUsd, netUsd: beliUsd - jualUsd,
    binTerukur, binKosong: bin.length - binTerukur,
    cakupanUsd: nSwap > 0 ? swapBerUsd / nSwap : 0,
    cakupanWallet: nSwap > 0 ? swapBerWallet / nSwap : 0,
    nSwap, nBukanSwap,
  };
}

/** Union identitas lintas bin (KONTRAK 5) — jumlah pembeli/penjual UNIK, bukan penjumlahan per bin. */
export function unionWallet(bins: BinArus[]): { pembeli: number; penjual: number; tanpaWallet: number } {
  const b = new Set<string>(), s = new Set<string>();
  let tanpa = 0;
  for (const x of bins) { for (const w of x.pembeli) b.add(w); for (const w of x.penjual) s.add(w); tanpa += x.tanpaWallet; }
  return { pembeli: b.size, penjual: s.size, tanpaWallet: tanpa };
}

/** Apakah daftar interval (mis. baris `mikro_token`) saling tumpang tindih? Dipakai SEBELUM menjumlahkan. */
export function adaTumpangTindih(iv: Array<{ mulai: number; selesai: number }>): boolean {
  const u = iv.filter((x) => Number.isFinite(x.mulai) && Number.isFinite(x.selesai) && x.selesai > x.mulai)
    .sort((a, b) => a.mulai - b.mulai);
  for (let i = 1; i < u.length; i++) if (u[i]!.mulai < u[i - 1]!.selesai) return true;
  return false;
}

/** Buang interval yang tumpang tindih dengan interval sebelumnya (pertahankan yang paling awal). */
export function saringTumpangTindih<T extends { mulai: number; selesai: number }>(iv: T[]): { pakai: T[]; dibuang: number } {
  const u = [...iv].sort((a, b) => a.mulai - b.mulai);
  const pakai: T[] = [];
  let batas = -Infinity, dibuang = 0;
  for (const x of u) {
    if (!(Number.isFinite(x.mulai) && Number.isFinite(x.selesai) && x.selesai > x.mulai)) { dibuang++; continue; }
    if (x.mulai < batas) { dibuang++; continue; }
    pakai.push(x); batas = x.selesai;
  }
  return { pakai, dibuang };
}

export interface ResponsHarga {
  jualUsd: number; beliUsd: number; netUsd: number;
  dHargaPct: number;
  /** poin-persen perubahan harga per $1.000 tekanan jual; null bila jual terlalu kecil (denominator tidak stabil). */
  per1kJual: number | null;
  /** poin-persen perubahan harga per 1 % kedalaman yang dijual; null bila likuiditas/jual tidak diketahui. */
  perPctLiq: number | null;
  unknown: string[];
}

/**
 * Respons harga terhadap TEKANAN JUAL, dinormalisasi kedalaman (koreksi Astra §3: ΔPrice/NetFlow tidak stabil
 * di sekitar net ≈ 0 dan mudah salah tanda — jadi denominator di sini adalah tekanan JUAL, bukan net).
 * Ini ukuran ASOSIASI, bukan estimasi dampak kausal.
 */
export function responsJual(o: { beliUsd: number; jualUsd: number; dHargaPct: number; likuiditasUsd: number | null; jualMinUsd?: number }): ResponsHarga {
  const jualMin = o.jualMinUsd ?? 1_000;
  const unknown: string[] = [];
  const per1kJual = o.jualUsd >= jualMin ? o.dHargaPct / (o.jualUsd / 1_000) : null;
  if (per1kJual === null) unknown.push(`tekanan jual $${Math.round(o.jualUsd)} < $${jualMin} (denominator tidak stabil)`);
  let perPctLiq: number | null = null;
  if (o.likuiditasUsd === null || !(o.likuiditasUsd > 0)) unknown.push("likuiditas/kedalaman tidak diketahui");
  else if (o.jualUsd >= jualMin) perPctLiq = o.dHargaPct / ((o.jualUsd / o.likuiditasUsd) * 100);
  return { jualUsd: o.jualUsd, beliUsd: o.beliUsd, netUsd: o.beliUsd - o.jualUsd, dHargaPct: o.dHargaPct, per1kJual, perPctLiq, unknown };
}

/** Median sederhana (dipakai untuk baseline token sendiri, bukan ambang lintas token). */
export function median(v: number[]): number | null {
  const s = v.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
