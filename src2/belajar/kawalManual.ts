// KAWAL POSISI MANUAL PEMILIK (17 Sep 2026, entry manual $ARGUS di chain arc).
//
// Pemilik masuk SENDIRI. Modul ini HANYA mengawasi dan mengirim kartu — tidak pernah mengeksekusi apa pun.
// Posisi paper "cermin" $40 adalah SIMULASI terpisah: bukan ukuran nyata pemilik, dan kartu BUKAN stop/TP
// yang terpasang di bursa. Kalimat itu ikut dicetak di setiap kartu (syarat review Astra 17 Sep 22:41).
//
// KONTRAK DATA (perbaikan review Astra — dipakai sebelum label apa pun boleh keluar):
//   1. Sumber arus = event **Swap v3** pool (kaki USDC bertanda), BUKAN Transfer masuk/keluar pool. Transfer
//      ikut menghitung deposit/withdraw LP, donation, dan lalu lintas router sebagai "beli/jual".
//   2. Nominal USD = |kaki USDC| pada swap itu sendiri — bukan jumlah token × harga sekarang (kalau tidak,
//      ambang "jual besar" berubah hanya karena harga terbaru bergerak).
//   3. Bin = jendela UTC TETAP (kelipatan 5/15 menit) yang batasnya dikunci ke NOMOR BLOK nyata dari header
//      (tabel kawal_blok). Bucket berjalan dilaporkan TERPISAH dengan coverage-nya sendiri.
//   4. Kegagalan RPC parsial dicatat sebagai lubang coverage → status **UNKNOWN**; tidak ada vonis YA/BELUM.
//   5. Pembeli/penjual unik = UNION identitas pada jendela (tidak dijumlahkan antar bin); router disaring
//      (wallet dengan lalu lintas swap sangat tinggi) dan dihitung sebagai identitas tak tervalidasi.
//   6. Konteks 6–10 jam dihitung dari cache swap yang sudah diambil (tabel kawal_swap), tanpa scan ulang.
//
// DEFINISI (Astra §1, ambang BEKU — jangan disetel ulang setelah melihat hasil):
//   • Bin 15 menit LENGKAP = unit keputusan; 5 menit = rincian; 1 jam = konteks.
//   • Baseline sellUSD/bin = median 8 bin 15 mnt SEBELUM dua bin terbaru; < 30 swap di baseline → UNKNOWN.
//   • SELL_DECAY = dua bin terbaru masing-masing sellUSD ≤ 50 % median baseline.
//   • Jual besar = total jual per wallet per bin ≥ P90 distribusi baseline (identitas tervalidasi), dilaporkan
//     nominalnya dan bagiannya terhadap total sell — BUKAN ambang $1k tetap.
//   • Fase: ABSORPTION_CANDIDATE → BASE_DIP → RECLAIM. "3 bin positif + harga di atas zona" = KONFIRMASI
//     TERLAMBAT, bukan satu-satunya entry sah.
//
// ATURAN PENGAWAL (kartu, bukan eksekusi):
//   (a) SL     : DUA bacaan harga dari BLOK BERBEDA di bawah `slHarga` → 🔴 KELUAR. Stop tidak pernah
//                dilebarkan sesudah breakdown.
//   (b) VOLUME : setelah pernah +20 %, volume BELI (bukan total) mengering dua bin berturut < 60 % puncak →
//                🟠 AMBIL UNTUNG, dengan catatan konsolidasi bila harga masih bertahan.
//   (c) HOLDER : holder turun ≥ 2 % dari puncak sejak masuk (null = tak terukur, tidak dikarang).
//   (d) JUAL BESAR ≥ $5k pada bin 15 mnt = ⚠ PERINGATAN (bukan exit otomatis) — disandingkan dengan respons
//                harga dan coverage.
//   (e) EXIT BIN: dua bin 15 mnt netto negatif · jual besar (P90) menumpuk saat netto negatif · rasio
//                pembeli:penjual union < 3× · lower high + tutup < low sebelumnya (→ jual semua).
//   (f) TP     : TP1/TP2 dari zona resistance yang DIBEKUKAN sebelum dipakai; sisa runner memakai ratchet
//                stop pada higher-low 15 mnt terkonfirmasi (stop hanya naik, tidak pernah melebar).
//   (g) RESISTANCE $20 jt + lantai impas setelah zona tersentuh.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress } from "../db/repos.js";
import { deteksiResistance, resistanceTerdekat } from "../keputusan/support.js";
import { notifyArc, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

/** Uniswap v3 `Swap(address,address,int256,int256,uint160,uint128,int24)`. */
export const TOPIC_SWAP_V3 = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const RPC_ARC = ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"];
/** Arc ± 0,5 dtk per blok — HANYA untuk menaksir titik awal pencarian batas bin, tidak pernah jadi timestamp. */
export const DETIK_PER_BLOK = 0.5;
const CHUNK = 1500;

export interface PosisiKawal {
  ca: string; chain: string; pool: string;
  hargaMasuk: number; zonaLo: number; zonaHi: number;
  symbol?: string | null; posisiId?: number | null;
}

export type JenisKartu =
  | "sl" | "volume" | "holder" | "distribusi" | "tp1" | "tp2" | "ratchet" | "balik"
  | "binNetto" | "binJual" | "binRasio" | "struktur" | "resist" | "lantai" | "unknown";

export interface StatusKawal {
  mulai: number;
  hargaMasuk: number;
  puncakHarga: number;
  puncakBeli: number;          // puncak volume BELI per bin 5 mnt sejak masuk ($)
  binTerakhir: number;         // ember/bin terakhir yang sudah dinilai (ms)
  volTurunBerturut: number;
  bawahBerturut: number;
  blokBawah: number[];         // blok bacaan SL (harus BERBEDA)
  puncakHolder: number | null;
  pernahNaik20: boolean;
  tp1: boolean; tp2: boolean;
  ratchetStop: number | null;  // stop hanya naik
  sentuhResist?: boolean;
  keluar: boolean;
  kartuTerakhir: Record<string, number>;
}

export function statusAwal(hargaMasuk: number, kini = Date.now()): StatusKawal {
  return {
    mulai: kini, hargaMasuk, puncakHarga: hargaMasuk, puncakBeli: 0, binTerakhir: 0,
    volTurunBerturut: 0, bawahBerturut: 0, blokBawah: [], puncakHolder: null, pernahNaik20: false,
    tp1: false, tp2: false, ratchetStop: null, keluar: false, kartuTerakhir: {},
  };
}

export interface OpsiKawal {
  slHarga: number; slBacaan: number;
  naikMinPct: number; volTurunPct: number; volBerturut: number;
  holderTurunPct: number; jualPeringatanUsd: number;
  tp1Porsi: number; tp2Porsi: number; trailingPct: number; jedaKartuMenit: number;
  binNettoBerturut: number; binJualBesar15: number; binJualBesar5: number; rasioMin: number; minAktivitasUsd: number;
  resistLo: number; resistHi: number; jedaResistMenit: number; lantaiImpasPct: number;
  // ambang BEKU review Astra
  baselineBin: number;          // 8 bin 15 mnt
  baselineMinSwap: number;      // 30 swap
  sellDecayPct: number;         // 50 %
  p90: number;                  // kuantil jual besar
}

export function opsiBaku(zonaLo: number): OpsiKawal {
  return {
    slHarga: Math.round(zonaLo * 0.975 * 1e8) / 1e8, slBacaan: 2,
    naikMinPct: 20, volTurunPct: 60, volBerturut: 2,
    holderTurunPct: 2, jualPeringatanUsd: 5000,
    tp1Porsi: 0.5, tp2Porsi: 0.5, trailingPct: 25, jedaKartuMenit: 15,
    binNettoBerturut: 2, binJualBesar15: 5, binJualBesar5: 3, rasioMin: 3, minAktivitasUsd: 2000,
    resistLo: 0.0195, resistHi: 0.0205, jedaResistMenit: 10, lantaiImpasPct: 3,
    baselineBin: 8, baselineMinSwap: 30, sellDecayPct: 50, p90: 0.9,
  };
}

// =========================================================================================================
// 1. RENTANG BLOK & COVERAGE (ledger) — murni
// =========================================================================================================
export type Rentang = [number, number];

/** Gabung rentang blok yang tumpang tindih/bersambung menjadi daftar minimal, urut naik. */
export function gabungRentang(r: Rentang[]): Rentang[] {
  const s = [...r].filter(([a, b]) => b >= a).sort((x, y) => x[0] - y[0]);
  const out: Rentang[] = [];
  for (const [a, b] of s) {
    const t = out[out.length - 1];
    if (t && a <= t[1] + 1) t[1] = Math.max(t[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Bagian [dari,sampai] yang tercakup daftar rentang (0..1). 1 = seluruh rentang terbaca. */
export function cakupanBlok(cover: Rentang[], dari: number, sampai: number): number {
  if (sampai < dari) return 1;
  const total = sampai - dari + 1;
  let ada = 0;
  for (const [a, b] of gabungRentang(cover)) {
    const lo = Math.max(a, dari), hi = Math.min(b, sampai);
    if (hi >= lo) ada += hi - lo + 1;
  }
  return Math.min(1, ada / total);
}

// =========================================================================================================
// 2. PEMBACAAN SWAP v3 — murni
// =========================================================================================================
export interface SwapBaris { blok: number; logIndex: number; tx: string; usd: number; beli: boolean; wallet: string; pengirim: string }

const int256 = (v: bigint) => (v >= 1n << 255n ? v - (1n << 256n) : v);
const kata = (data: string, i: number) => BigInt("0x" + data.slice(2 + i * 64, 66 + i * 64));
const alamatTopic = (t: string | undefined) => "0x" + (t ?? "").slice(-40).toLowerCase();

export interface LogMentah { topics: string[]; data: string; blockNumber?: string; transactionHash?: string; logIndex?: string }

/**
 * Satu event Swap v3 → arah & nominal USD dari KAKI USDC (bukan token × harga sekarang).
 * `beli` = pool MENERIMA USDC (amount USDC positif) = trader membeli token.
 * `wallet` = recipient saat beli / sender saat jual (perkiraan pemilik ekonomi; router disaring terpisah).
 */
export function bacaSwapV3(l: LogMentah, usdcAdalah0: boolean, decUsdc: number): SwapBaris | null {
  if ((l.data?.length ?? 0) < 2 + 64 * 5) return null;
  const a0 = int256(kata(l.data, 0)), a1 = int256(kata(l.data, 1));
  const usdcAmt = usdcAdalah0 ? a0 : a1;
  if (usdcAmt === 0n) return null;
  const beli = usdcAmt > 0n;
  const abs = usdcAmt < 0n ? -usdcAmt : usdcAmt;
  return {
    blok: l.blockNumber ? Number(BigInt(l.blockNumber)) : 0,
    logIndex: l.logIndex ? Number(BigInt(l.logIndex)) : 0,
    tx: l.transactionHash ?? "",
    usd: Number(abs) / 10 ** decUsdc,
    beli,
    wallet: beli ? alamatTopic(l.topics[2]) : alamatTopic(l.topics[1]),
    pengirim: alamatTopic(l.topics[1]),
  };
}

// =========================================================================================================
// 3. BIN — murni
// =========================================================================================================
export interface BinArus {
  mulai: number; akhir: number;          // batas UTC tetap (ms)
  blokMulai: number; blokAkhir: number;  // blok [mulai, akhir)
  beliUsd: number; jualUsd: number; netto: number;
  nSwap: number;
  pembeli: number; penjual: number;      // identitas TERVALIDASI unik di bin ini
  takTervalidasi: number;                // swap lewat router / identitas tak pasti
  jualBesar: number; jualBesarUsd: number;
  jualWallet: Array<[string, number]>;
  cakupan: number;
  status: "ok" | "unknown" | "berjalan";
}

export interface Baseline { median: number; nSwap: number; p90Jual: number; ok: boolean; alasan: string }

const kosongBin = (mulai: number, akhir: number): BinArus => ({
  mulai, akhir, blokMulai: 0, blokAkhir: 0, beliUsd: 0, jualUsd: 0, netto: 0, nSwap: 0,
  pembeli: 0, penjual: 0, takTervalidasi: 0, jualBesar: 0, jualBesarUsd: 0, jualWallet: [], cakupan: 0, status: "unknown",
});

/** Agregasi satu bin dari baris swap (identitas router dianggap tak tervalidasi). */
export function agregatBin(
  rows: SwapBaris[], mulai: number, akhir: number, blokMulai: number, blokAkhir: number,
  router: Set<string>, ambangJualBesar: number, cakupan: number, berjalan = false,
): BinArus {
  const b = kosongBin(mulai, akhir);
  b.blokMulai = blokMulai; b.blokAkhir = blokAkhir; b.cakupan = cakupan;
  b.status = berjalan ? "berjalan" : cakupan >= 0.99 ? "ok" : "unknown";
  const pembeli = new Set<string>(), penjual = new Map<string, number>();
  for (const r of rows) {
    b.nSwap += 1;
    const sah = r.wallet !== "0x" && !router.has(r.wallet);
    if (!sah) b.takTervalidasi += 1;
    if (r.beli) { b.beliUsd += r.usd; if (sah) pembeli.add(r.wallet); }
    else { b.jualUsd += r.usd; if (sah) penjual.set(r.wallet, (penjual.get(r.wallet) ?? 0) + r.usd); }
  }
  b.netto = b.beliUsd - b.jualUsd;
  b.pembeli = pembeli.size;
  b.penjual = penjual.size;
  b.jualWallet = [...penjual.entries()].sort((x, y) => y[1] - x[1]);
  const besar = b.jualWallet.filter(([, v]) => ambangJualBesar > 0 && v >= ambangJualBesar);
  b.jualBesar = besar.length;
  b.jualBesarUsd = besar.reduce((a, [, v]) => a + v, 0);
  return b;
}

/**
 * Batas bin UTC TETAP (lama → baru), kelipatan `lebarMenit`, hanya bin yang SUDAH tertutup.
 * Dua pemanggilan pada detik berbeda di dalam bin yang sama menghasilkan batas yang identik.
 */
export function batasBin(kini: number, lebarMenit: number, jumlah: number): Array<{ mulai: number; akhir: number }> {
  const lebar = lebarMenit * 60_000;
  const akhirTertutup = Math.floor(kini / lebar) * lebar;
  const out: Array<{ mulai: number; akhir: number }> = [];
  for (let i = jumlah; i >= 1; i--) out.push({ mulai: akhirTertutup - i * lebar, akhir: akhirTertutup - (i - 1) * lebar });
  return out;
}

/** UNION identitas tervalidasi (bukan penjumlahan antar bin): satu wallet di tiga bin tetap satu identitas. */
export function unionIdentitas(rows: SwapBaris[], router: Set<string>): { pembeli: number; penjual: number; takTervalidasi: number } {
  const beli = new Set<string>(), jual = new Set<string>();
  let takTervalidasi = 0;
  for (const r of rows) {
    if (!r.wallet || r.wallet === "0x" || router.has(r.wallet)) { takTervalidasi += 1; continue; }
    (r.beli ? beli : jual).add(r.wallet);
  }
  return { pembeli: beli.size, penjual: jual.size, takTervalidasi };
}

const kuantil = (v: number[], q: number): number => {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i]!;
};
export const median = (v: number[]): number => kuantil(v, 0.5);

/**
 * Baseline (Astra §1, BEKU): median sellUSD/bin dari `baselineBin` bin 15 menit SEBELUM dua bin terbaru.
 * `< baselineMinSwap` swap pada baseline → tidak sah (UNKNOWN). P90 jual-per-wallet-per-bin dari bin yang sama.
 */
export function hitungBaseline(bin15: BinArus[], o: OpsiKawal): Baseline {
  const dasar = bin15.slice(0, -2).slice(-o.baselineBin).filter((b) => b.status === "ok");
  const nSwap = dasar.reduce((a, b) => a + b.nSwap, 0);
  const nilaiJual = dasar.flatMap((b) => b.jualWallet.map(([, v]) => v));
  if (dasar.length < Math.min(4, o.baselineBin) || nSwap < o.baselineMinSwap) {
    return { median: 0, nSwap, p90Jual: 0, ok: false, alasan: `baseline tipis (${dasar.length} bin sah, ${nSwap} swap < ${o.baselineMinSwap})` };
  }
  return { median: median(dasar.map((b) => b.jualUsd)), nSwap, p90Jual: kuantil(nilaiJual, o.p90), ok: true, alasan: `${dasar.length} bin, ${nSwap} swap` };
}

/** SELL_DECAY: dua bin terbaru masing-masing sellUSD ≤ 50 % median baseline. null = UNKNOWN. */
export function sellDecay(bin15: BinArus[], base: Baseline, o: OpsiKawal): boolean | null {
  if (!base.ok) return null;
  const dua = bin15.slice(-2);
  if (dua.length < 2 || dua.some((b) => b.status !== "ok")) return null;
  return dua.every((b) => b.jualUsd <= base.median * (o.sellDecayPct / 100));
}

export type Fase = "UNKNOWN" | "TIDAK" | "ABSORPTION_CANDIDATE" | "BASE_DIP" | "RECLAIM";
export interface HasilFase { fase: Fase; detail: string; konfirmasiTerlambat: boolean }

export interface Bin15Harga { mulai: number; high: number; low: number; close: number }

/**
 * Fase absorpsi (Astra §1). Netto negatif BOLEH pada fase kandidat — yang diukur adalah tekanan jual yang
 * mengecil, zona yang bertahan, dan (untuk RECLAIM) penutupan di atas atap zona dengan buyUSD di atas median.
 */
export function faseAbsorpsi(
  bin15: BinArus[], harga15: Bin15Harga[], base: Baseline, decay: boolean | null,
  harga: number, zonaLo: number, zonaHi: number, o: OpsiKawal,
): HasilFase {
  const t = bin15[bin15.length - 1];
  if (!base.ok || !t || t.status !== "ok") {
    return { fase: "UNKNOWN", detail: `data tidak lengkap — ${base.ok ? "bin terakhir tidak lengkap" : base.alasan}`, konfirmasiTerlambat: false };
  }
  const medianBeli = median(bin15.filter((b) => b.status === "ok").slice(-o.baselineBin - 2, -2).map((b) => b.beliUsd));
  const tutupDiAtas = harga15.length >= 1 && harga15[harga15.length - 1]!.close > zonaHi;
  const retest = harga15.length >= 2 && harga15[harga15.length - 2]!.low >= zonaLo;
  const tiga = bin15.slice(-3);
  const konfirmasiTerlambat = tiga.length === 3 && tiga.every((b) => b.status === "ok" && b.netto > 0) && harga >= zonaHi;
  if (tutupDiAtas && retest && t.beliUsd > medianBeli && medianBeli > 0) {
    return { fase: "RECLAIM", detail: `tutup 15 mnt di atas atap zona $${zonaHi}, retest bertahan, beli bin ${uang(t.beliUsd)} > median ${uang(medianBeli)}`, konfirmasiTerlambat };
  }
  if (harga < zonaLo) return { fase: "TIDAK", detail: `harga ${harga.toPrecision(4)} di bawah invalidasi zona $${zonaLo}`, konfirmasiTerlambat };
  if (decay === true && t.beliUsd > 0 && t.pembeli >= 2) {
    return { fase: "BASE_DIP", detail: `di zona, sell mengering (2 bin ≤ ${o.sellDecayPct}% median ${uang(base.median)}), beli bin ${uang(t.beliUsd)} dari ${t.pembeli} identitas`, konfirmasiTerlambat };
  }
  if (decay === null) return { fase: "UNKNOWN", detail: "SELL_DECAY tak terukur (bin terbaru tidak lengkap)", konfirmasiTerlambat };
  return {
    fase: "ABSORPTION_CANDIDATE",
    detail: `harga bertahan di zona $${zonaLo}–$${zonaHi}; sell bin terakhir ${uang(t.jualUsd)} vs median baseline ${uang(base.median)}; netto ${tandaUang(t.netto)} (netto negatif boleh pada fase ini)`,
    konfirmasiTerlambat,
  };
}

// =========================================================================================================
// 4. PEMICU EXIT & RESISTANCE — murni
// =========================================================================================================
export interface PemicuExit { jenis: JenisKartu; judul: string; alasan: string; porsi: "semua" | "separuh" | "peringatan" }

/** Pemicu exit dari bin (kebalikan konfirmasi balik arah). Bin tidak lengkap TIDAK menghasilkan pemicu. */
export function evaluasiExitBin(bin5: BinArus[], bin15: BinArus[], harga15: Bin15Harga[], base: Baseline, o: OpsiKawal): PemicuExit[] {
  const out: PemicuExit[] = [];
  const ok = (b: BinArus | undefined) => !!b && b.status === "ok" && b.beliUsd + b.jualUsd >= o.minAktivitasUsd;
  const t15 = bin15[bin15.length - 1], s15 = bin15[bin15.length - 2], t5 = bin5[bin5.length - 1];

  const berturut = bin15.slice(-o.binNettoBerturut);
  if (berturut.length === o.binNettoBerturut && berturut.every((b) => ok(b) && b.netto < 0)) {
    out.push({
      jenis: "binNetto", judul: "🔴 KELUAR / AMBIL UNTUNG", porsi: "separuh",
      alasan: `${o.binNettoBerturut} bin 15 mnt UTC berturut netto NEGATIF (${berturut.map((b) => tandaUang(b.netto)).join(" → ")}).`,
    });
  }
  // jual besar = P90 baseline (bukan $1k tetap); tanpa baseline sah, pemicu ini TIDAK berbunyi
  if (base.ok && ok(t15) && t15!.jualBesar >= o.binJualBesar15 && t15!.netto < 0) {
    const bagian = t15!.jualUsd > 0 ? (t15!.jualBesarUsd / t15!.jualUsd) * 100 : 0;
    out.push({
      jenis: "binJual", judul: "🔴 KELUAR / AMBIL UNTUNG", porsi: "separuh",
      alasan: `${t15!.jualBesar} wallet menjual ≥ P90 baseline (${uang(base.p90Jual)}) di bin 15 mnt terakhir = ${uang(t15!.jualBesarUsd)} (${bagian.toFixed(0)}% total sell), netto ${tandaUang(t15!.netto)}.`,
    });
  } else if (base.ok && ok(t5) && t5!.jualBesar >= o.binJualBesar5 && t5!.netto < 0) {
    out.push({
      jenis: "binJual", judul: "🔴 KELUAR / AMBIL UNTUNG", porsi: "separuh",
      alasan: `${t5!.jualBesar} wallet menjual ≥ P90 baseline (${uang(base.p90Jual)}) di bin 5 mnt terakhir = ${uang(t5!.jualBesarUsd)}, netto ${tandaUang(t5!.netto)}.`,
    });
  }
  return out.concat(exitRasio(t15, s15, o), exitStruktur(harga15));
}

function exitRasio(t15: BinArus | undefined, s15: BinArus | undefined, o: OpsiKawal): PemicuExit[] {
  if (!t15 || t15.status !== "ok" || t15.beliUsd + t15.jualUsd < o.minAktivitasUsd || t15.penjual === 0) return [];
  const rasio = t15.pembeli / t15.penjual;
  if (rasio >= o.rasioMin) return [];
  const sebelum = s15 && s15.penjual > 0 ? ` (bin sebelumnya ${(s15.pembeli / s15.penjual).toFixed(1)}×)` : "";
  return [{
    jenis: "binRasio", judul: "🔴 KELUAR / AMBIL UNTUNG", porsi: "separuh",
    alasan: `rasio pembeli:penjual identitas tervalidasi bin 15 mnt ${rasio.toFixed(1)}× (${t15.pembeli}:${t15.penjual}) < ${o.rasioMin}×${sebelum}.`,
  }];
}

function exitStruktur(harga15: Bin15Harga[]): PemicuExit[] {
  const th = harga15[harga15.length - 1], sh = harga15[harga15.length - 2];
  if (!th || !sh || !(th.high < sh.high && th.close < sh.low)) return [];
  return [{
    jenis: "struktur", judul: "🔴 KELUAR", porsi: "semua",
    alasan: `struktur patah: high ${th.high.toPrecision(4)} < high sebelumnya ${sh.high.toPrecision(4)} DAN tutup ${th.close.toPrecision(4)} < low sebelumnya ${sh.low.toPrecision(4)}.`,
  }];
}

export interface SaranResist { saran: "SEMUA" | "SEPARUH" | "TAHAN" | "UNKNOWN"; detail: string }

/** Bacaan bin saat harga berada di zona resistance (perintah pemilik 17 Sep 2026). */
export function saranResistance(bin5: BinArus[], bin15: BinArus[], harga15: Bin15Harga[], zonaHi: number, base: Baseline): SaranResist {
  const t15 = bin15[bin15.length - 1], s15 = bin15[bin15.length - 2], t5 = bin5[bin5.length - 1];
  if (!t15 || t15.status !== "ok") return { saran: "UNKNOWN", detail: "bin 15 mnt terakhir tidak lengkap (coverage) — tidak ada vonis." };
  const rasio = (b: BinArus | undefined) => (b && b.penjual > 0 ? b.pembeli / b.penjual : b && b.pembeli > 0 ? Infinity : 0);
  const rasioTurun = !!s15 && s15.status === "ok" && rasio(t15) < rasio(s15);
  const jualBesar = Math.max(t15.jualBesar, t5?.jualBesar ?? 0);
  const angka = `bin 15 mnt: beli ${uang(t15.beliUsd)} / jual ${uang(t15.jualUsd)} = netto ${tandaUang(t15.netto)}, jual besar (≥P90 ${uang(base.p90Jual)}) ${t15.jualBesar}, pembeli:penjual ${t15.pembeli}:${t15.penjual}` +
    (t5 && t5.status !== "unknown" ? ` · bin 5 mnt: netto ${tandaUang(t5.netto)}, jual besar ${t5.jualBesar}` : "");
  if (jualBesar >= 3 && t15.netto < 0 && rasioTurun) {
    return { saran: "SEMUA", detail: `zona MENOLAK — ${angka}; rasio pembeli:penjual turun dari ${rasio(s15).toFixed(1)}× ke ${rasio(t15).toFixed(1)}×.` };
  }
  const duaTutupDiAtas = harga15.length >= 2 && harga15.slice(-2).every((h) => h.close > zonaHi);
  if (t15.netto > 0 && t15.jualBesar <= 1 && duaTutupDiAtas) {
    return { saran: "SEPARUH", detail: `zona DITEMBUS — ${angka}; 2 bin 15 mnt menutup di atas $${zonaHi}.` };
  }
  return { saran: "TAHAN", detail: `belum tegas — ${angka}.` };
}

// =========================================================================================================
// 5. EVALUASI KARTU — murni
// =========================================================================================================
export interface BacaanKawal {
  kini: number;
  harga: number;
  blokHarga: number | null;                 // SL butuh dua bacaan dari BLOK BERBEDA
  beliBin: { bin: number; beli: number; harga: number } | null;  // volume BELI bin 5 mnt (bukan total)
  holder: number | null;
  jualPeringatan: { usd: number; wallet: string | null; respons: string } | null;
  exitBin?: PemicuExit[] | null;
  resist?: SaranResist | null;
  ratchet?: { low: number; naik: boolean } | null;  // higher-low 15 mnt terkonfirmasi
  tp?: { tp1: number; tp2: number } | null;         // zona TP yang DIBEKUKAN sebelum dipakai
  cakupanOk: boolean;                                // false → tidak ada vonis arus
}

export interface KartuKawal { jenis: JenisKartu; judul: string; alasan: string }

const pct = (a: number, b: number) => ((a - b) / b) * 100;

export function evaluasiKawal(st: StatusKawal, b: BacaanKawal, o: OpsiKawal): { st: StatusKawal; kartu: KartuKawal[] } {
  const kartu: KartuKawal[] = [];
  if (st.keluar) return { st, kartu };
  const naikPct = pct(b.harga, st.hargaMasuk);
  if (b.harga > st.puncakHarga) st.puncakHarga = b.harga;
  if (naikPct >= o.naikMinPct) st.pernahNaik20 = true;
  if (b.holder !== null && b.holder > 0) st.puncakHolder = Math.max(st.puncakHolder ?? 0, b.holder);

  const jedaMenit = (j: JenisKartu): number => (j === "resist" ? o.jedaResistMenit : o.jedaKartuMenit);
  const boleh = (j: JenisKartu): boolean => b.kini - (st.kartuTerakhir[j] ?? 0) >= jedaMenit(j) * 60_000;
  const tandai = (j: JenisKartu, judul: string, alasan: string): boolean => {
    if (!boleh(j)) return false;
    st.kartuTerakhir[j] = b.kini;
    kartu.push({ jenis: j, judul, alasan });
    return true;
  };

  // (a) SL — dua bacaan dari BLOK BERBEDA
  if (b.harga < o.slHarga) {
    const blok = b.blokHarga ?? 0;
    if (blok === 0 || !st.blokBawah.includes(blok)) st.blokBawah = [...st.blokBawah, blok].slice(-4);
    st.bawahBerturut = st.blokBawah.filter((x) => x > 0).length || st.bawahBerturut + 1;
    if (st.bawahBerturut >= o.slBacaan) {
      if (tandai("sl", "🔴 KELUAR", `${st.bawahBerturut} bacaan harga dari blok BERBEDA (${st.blokBawah.filter((x) => x > 0).join(", ") || "blok tak terbaca"}) di bawah $${o.slHarga} — dasar zona ditembus. Stop TIDAK dilebarkan.`)) st.keluar = true;
    }
  } else { st.bawahBerturut = 0; st.blokBawah = []; }

  // (b) volume BELI mengering setelah +20 % (buy/sell dipisah; sepi + harga bertahan = konsolidasi)
  if (b.beliBin && b.beliBin.bin > st.binTerakhir) {
    st.binTerakhir = b.beliBin.bin;
    if (b.beliBin.beli > st.puncakBeli) st.puncakBeli = b.beliBin.beli;
    if (st.pernahNaik20 && st.puncakBeli > 0) {
      if (b.beliBin.beli < st.puncakBeli * (o.volTurunPct / 100)) st.volTurunBerturut += 1; else st.volTurunBerturut = 0;
      if (st.volTurunBerturut >= o.volBerturut) {
        const bertahan = b.harga >= st.puncakHarga * 0.93;
        tandai("volume", bertahan ? "🟡 VOLUME BELI KERING (harga bertahan)" : "🟠 AMBIL UNTUNG",
          `volume BELI 5 mnt turun ${st.volTurunBerturut} bin berturut di bawah ${o.volTurunPct}% puncak (${uang(b.beliBin.beli)} vs ${uang(st.puncakBeli)}). ` +
          (bertahan ? "Harga masih ≤7 % dari puncak → bisa konsolidasi, bukan otomatis exit; pantau bin berikut."
                    : "Harga ikut turun dari puncak → permintaan habis, ambil untung."));
        st.volTurunBerturut = 0;
      }
    }
  }

  // (c) holder
  if (b.holder !== null && b.holder > 0 && st.puncakHolder && st.puncakHolder > 0) {
    const turun = pct(st.puncakHolder, b.holder);
    if (turun >= o.holderTurunPct) tandai("holder", "🟠 HOLDER TURUN", `holder ${st.puncakHolder} → ${b.holder} (−${turun.toFixed(1)}% dari puncak, ambang ${o.holderTurunPct}%).`);
  }

  // (d) jual besar ≥ $5k = PERINGATAN, bukan exit otomatis
  if (b.jualPeringatan && b.jualPeringatan.usd >= o.jualPeringatanUsd) {
    tandai("distribusi", "⚠ PERINGATAN DISTRIBUSI",
      `jual ${uang(b.jualPeringatan.usd)} pada bin 15 mnt${b.jualPeringatan.wallet ? ` (terbesar ${b.jualPeringatan.wallet})` : ""}. ` +
      `${b.jualPeringatan.respons} Ini PERINGATAN — exit hanya bila struktur/rasio ikut rusak.`);
  }

  // (g) zona resistance + lantai impas
  if (b.harga >= o.resistLo) {
    st.sentuhResist = true;
    if (b.harga <= o.resistHi) {
      const s = b.resist;
      const saran = s?.saran === "SEMUA" ? "Saran: JUAL SEMUA."
        : s?.saran === "SEPARUH" ? `Saran: JUAL SEBAGIAN (50 %), sisa pakai ratchet stop di higher-low 15 mnt.`
        : s?.saran === "UNKNOWN" ? "Saran: UNKNOWN — data arus tidak lengkap, putuskan dari harga/struktur saja."
        : "Saran: TAHAN dulu — bacaan bin belum tegas.";
      tandai("resist", "🎯 RESISTANCE $20M", `harga masuk zona $${o.resistLo}–$${o.resistHi} (mcap ≈ $20 jt pada supply 1 miliar). ${s ? s.detail : "bacaan bin tak terukur."} ${saran}`);
    }
  }
  if (st.sentuhResist && b.harga < st.hargaMasuk * (1 + o.lantaiImpasPct / 100)) {
    if (tandai("lantai", "🔴 LANTAI IMPAS", `harga ${b.harga.toPrecision(4)} kembali di bawah masuk +${o.lantaiImpasPct}% setelah menyentuh zona $${o.resistLo}. Saran: JUAL SEMUA, kunci impas.`)) st.keluar = true;
  }

  // (f) TP dari zona yang dibekukan + ratchet stop
  if (b.tp) {
    if (!st.tp1 && b.harga >= b.tp.tp1) {
      st.tp1 = true;
      tandai("tp1", "🎯 TP1 (zona resistance)", `harga ${b.harga.toPrecision(4)} mencapai TP1 $${b.tp.tp1.toPrecision(4)} (zona yang dicatat SEBELUM dipakai). Saran: jual ${Math.round(o.tp1Porsi * 100)}%; sisa pakai ratchet stop.`);
    } else if (st.tp1 && !st.tp2 && b.harga >= b.tp.tp2) {
      st.tp2 = true;
      tandai("tp2", "🎯 TP2 (atap zona)", `harga ${b.harga.toPrecision(4)} mencapai TP2 $${b.tp.tp2.toPrecision(4)}. Saran: jual ${Math.round(o.tp2Porsi * 100)}% sisa; runner mengikuti higher-low terkonfirmasi.`);
    }
  }
  if (st.tp1 && b.ratchet && b.ratchet.naik) {
    st.ratchetStop = Math.max(st.ratchetStop ?? 0, b.ratchet.low); // stop HANYA naik
  }
  if (st.tp1 && st.ratchetStop && b.harga < st.ratchetStop) {
    if (tandai("ratchet", "🔴 RATCHET STOP", `harga ${b.harga.toPrecision(4)} di bawah higher-low terkonfirmasi $${st.ratchetStop.toPrecision(4)} — struktur runner patah. Saran: keluarkan sisa.`)) st.keluar = true;
  }

  // (e) exit dari bin
  for (const t of b.exitBin ?? []) {
    const saran = t.porsi === "semua" ? "Saran: JUAL SEMUA."
      : t.porsi === "peringatan" ? "Ini peringatan, bukan perintah keluar."
      : "Saran: jual 50 %, sisa pakai ratchet stop di higher-low 15 mnt.";
    const terkirim = tandai(t.jenis, t.judul, `${t.alasan} ${saran}`);
    if (t.porsi === "semua" && terkirim) st.keluar = true;
  }
  return { st, kartu };
}

// =========================================================================================================
// 6. RPC + CACHE (jaringan/DB)
// =========================================================================================================
async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  for (const url of RPC_ARC) {
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12_000),
      });
      const j = (await r.json()) as { result?: T; error?: { message?: string } };
      if (j.error) continue;
      if (j.result !== undefined) return j.result;
    } catch { /* RPC berikutnya */ }
  }
  return null;
}

const KV_ST = (ca: string) => `kawal_manual_st_${ca.toLowerCase()}`;
const KV_COVER = (pool: string) => `kawal_cover_${pool.toLowerCase()}`;
const KV_META = (pool: string) => `kawal_meta_${pool.toLowerCase()}`;
const KV_ROUTER = (pool: string) => `kawal_router_${pool.toLowerCase()}`;
const KV_TP = (ca: string) => `kawal_tp_${ca.toLowerCase()}`;
export const KV_POS = (ca: string) => `kawal_manual_pos_${ca.toLowerCase()}`;

export const potong = (w: string) => `${w.slice(0, 6)}…${w.slice(-4)}`;
export const uang = (n: number) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
export const tandaUang = (n: number) => `${n >= 0 ? "+" : "−"}${uang(Math.abs(n))}`;

interface MetaPool { usdcAdalah0: boolean; decUsdc: number }

/** token0/token1 pool + sisi & desimal USDC (sekali, lalu dari kv). */
async function metaPool(pool: string): Promise<MetaPool | null> {
  const ada = kvGetJson<MetaPool | null>(KV_META(pool), null);
  if (ada) return ada;
  const [t0, t1] = await Promise.all([
    rpc<string>("eth_call", [{ to: pool, data: "0x0dfe1681" }, "latest"]),
    rpc<string>("eth_call", [{ to: pool, data: "0xd21220a7" }, "latest"]),
  ]);
  if (!t0 || !t1) return null;
  const a0 = "0x" + t0.slice(-40).toLowerCase(), a1 = "0x" + t1.slice(-40).toLowerCase();
  const USDC = "0x3600000000000000000000000000000000000000";
  const usdcAdalah0 = a0 === USDC, usdcAdalah1 = a1 === USDC;
  if (!usdcAdalah0 && !usdcAdalah1) return null;
  const alamatUsdc = usdcAdalah0 ? a0 : a1;
  const dec = await rpc<string>("eth_call", [{ to: alamatUsdc, data: "0x313ce567" }, "latest"]);
  const meta: MetaPool = { usdcAdalah0, decUsdc: dec ? Number(BigInt(dec)) : 6 };
  kvSetJson(KV_META(pool), meta);
  return meta;
}

// DB produksi dipegang bot (proses lain). Tanpa busy_timeout, satu tabrakan tulis = SQLITE_BUSY dan proses
// pengawal mati; dengan timeout, penulisan cache menunggu giliran. Kegagalan tulis TIDAK PERNAH mematikan tick.
let dbSiap = false;
function db(): ReturnType<typeof getDb> {
  const d = getDb();
  if (!dbSiap) { try { d.pragma("busy_timeout = 8000"); } catch { /* biarkan */ } dbSiap = true; }
  return d;
}

/** Timestamp blok NYATA (header), dengan cache tabel kawal_blok. */
export async function tsBlok(blok: number): Promise<number | null> {
  try {
    const r = db().prepare("SELECT ts FROM kawal_blok WHERE blok = ?").get(blok) as { ts: number } | undefined;
    if (r) return r.ts;
  } catch { /* cache tidak terbaca → ambil dari RPC */ }
  const h = await rpc<{ timestamp?: string }>("eth_getBlockByNumber", ["0x" + blok.toString(16), false]);
  if (!h?.timestamp) return null;
  const ts = Number(BigInt(h.timestamp));
  try { db().prepare("INSERT OR REPLACE INTO kawal_blok (blok, ts) VALUES (?, ?)").run(blok, ts); }
  catch (err) { logger.debug({ err: String(err) }, "kawal: cache blok gagal ditulis (DB sibuk)"); }
  return ts;
}

/**
 * Blok PERTAMA dengan timestamp ≥ `tsTargetMs` (batas bin UTC). Dicari dari header nyata, bukan interpolasi
 * global; karena batas bin selalu kelipatan 5/15 menit, hasilnya di-cache dan dipakai ulang selamanya.
 */
export async function blokUntukWaktu(tsTargetMs: number, blokKini: number, tsKiniDetik: number): Promise<number | null> {
  const target = Math.floor(tsTargetMs / 1000);
  if (target >= tsKiniDetik) return blokKini;
  let b = Math.max(1, blokKini - Math.round((tsKiniDetik - target) / DETIK_PER_BLOK));
  for (let i = 0; i < 6; i++) {
    const ts = await tsBlok(b);
    if (ts === null) return null;
    const beda = target - ts;
    if (Math.abs(beda) <= 1) break;
    const langkah = Math.round(beda / DETIK_PER_BLOK);
    const baru = Math.min(blokKini, Math.max(1, b + (langkah === 0 ? (beda > 0 ? 1 : -1) : langkah)));
    if (baru === b) break;
    b = baru;
  }
  // rapikan ±3 blok agar benar-benar blok pertama dengan ts ≥ target
  for (let i = 0; i < 4; i++) {
    const ts = await tsBlok(b);
    const sebelum = b > 1 ? await tsBlok(b - 1) : null;
    if (ts === null) return null;
    if (ts >= target && (sebelum === null || sebelum < target)) return b;
    b = ts < target ? b + 1 : b - 1;
    if (b < 1) return 1;
  }
  return b;
}

export interface HasilPindai { blokKini: number; tsKini: number; ok: Rentang[]; gagal: Rentang[]; nBaru: number }

/** Ambil event Swap v3 pool pada rentang blok, simpan ke cache, catat rentang sukses/gagal (ledger coverage). */
export async function pindaiSwap(pool: string, dari: number, sampai: number, blokKini: number, tsKini: number): Promise<HasilPindai> {
  const hasil: HasilPindai = { blokKini, tsKini, ok: [], gagal: [], nBaru: 0 };
  const meta = await metaPool(pool);
  if (!meta) { hasil.gagal.push([dari, sampai]); return hasil; }
  const ins = db().prepare("INSERT OR IGNORE INTO kawal_swap (pool_id, blok, log_index, tx, usd, beli, wallet, pengirim) VALUES (?,?,?,?,?,?,?,?)");
  const P = pool.toLowerCase();
  // hanya rentang yang BELUM tercakup yang dipindai (hemat CPU & RPC pada server 1 core)
  const cover = gabungRentang(kvGetJson<Rentang[]>(KV_COVER(pool), []));
  for (let b = dari; b <= sampai; b += CHUNK) {
    const akhir = Math.min(b + CHUNK - 1, sampai);
    if (cakupanBlok(cover, b, akhir) >= 1 && akhir < blokKini - 5) { hasil.ok.push([b, akhir]); continue; }
    const ambil = () => rpc<LogMentah[]>("eth_getLogs", [{ address: pool, topics: [TOPIC_SWAP_V3], fromBlock: "0x" + b.toString(16), toBlock: "0x" + akhir.toString(16) }]);
    let logs = await ambil();
    if (logs === null) { await new Promise((r) => setTimeout(r, 700)); logs = await ambil(); }
    if (logs === null) { hasil.gagal.push([b, akhir]); continue; }
    const baris = logs.map((l) => bacaSwapV3(l, meta.usdcAdalah0, meta.decUsdc)).filter((x): x is SwapBaris => x !== null);
    try {
      const tulis = db().transaction((rows: SwapBaris[]) => {
        for (const r of rows) ins.run(P, r.blok, r.logIndex, r.tx, r.usd, r.beli ? 1 : 0, r.wallet, r.pengirim);
      });
      tulis(baris);
      hasil.nBaru += baris.length;
    } catch (err) {
      // DB sibuk → rentang ini TIDAK dicatat sebagai tercakup (jujur: lubang coverage, bukan bin kosong)
      logger.warn({ err: String(err) }, "kawal: gagal menulis cache swap (DB sibuk)");
      hasil.gagal.push([b, akhir]);
      continue;
    }
    hasil.ok.push([b, akhir]);
    await new Promise((r) => setTimeout(r, 120));
  }
  kvSetJson(KV_COVER(pool), gabungRentang([...cover, ...hasil.ok]));
  return hasil;
}

/** Wallet dengan lalu lintas swap sangat tinggi = router/agregator → identitas tak tervalidasi. */
export function walletRouter(pool: string, minSwap = 60): Set<string> {
  const c = kvGetJson<{ pada: number; daftar: string[] } | null>(KV_ROUTER(pool), null);
  if (c && Date.now() - c.pada < 30 * 60_000) return new Set(c.daftar);
  try {
    const rows = db().prepare(
      "SELECT wallet, COUNT(*) n FROM kawal_swap WHERE pool_id = ? GROUP BY wallet HAVING n >= ? ORDER BY n DESC LIMIT 50",
    ).all(pool.toLowerCase(), minSwap) as Array<{ wallet: string; n: number }>;
    const daftar = rows.map((r) => r.wallet);
    kvSetJson(KV_ROUTER(pool), { pada: Date.now(), daftar });
    return new Set(daftar);
  } catch { return new Set(); }
}

function barisBlok(pool: string, dari: number, sampai: number): SwapBaris[] {
  try {
    return (db().prepare(
      "SELECT blok, log_index, tx, usd, beli, wallet, pengirim FROM kawal_swap WHERE pool_id = ? AND blok >= ? AND blok < ? ORDER BY blok, log_index",
    ).all(pool.toLowerCase(), dari, sampai) as Array<{ blok: number; log_index: number; tx: string; usd: number; beli: number; wallet: string; pengirim: string }>)
      .map((r) => ({ blok: r.blok, logIndex: r.log_index, tx: r.tx, usd: r.usd, beli: r.beli === 1, wallet: r.wallet, pengirim: r.pengirim }));
  } catch { return []; }
}

export interface SetBin { bin15: BinArus[]; bin5: BinArus[]; berjalan: BinArus | null; jam: BinArus[]; cakupan: number; blokKini: number; tsKini: number }

/**
 * Bangun bin UTC TETAP dari cache swap. Batas bin dikunci ke nomor blok nyata; bucket berjalan dipisah.
 * Tidak memindai RPC sendiri — pemanggil melakukan `pindaiSwap` lebih dulu.
 */
export async function susunBin(pool: string, blokKini: number, tsKiniDetik: number, kini: number, o: OpsiKawal): Promise<SetBin | null> {
  const cover = gabungRentang(kvGetJson<Rentang[]>(KV_COVER(pool), []));
  const router = walletRouter(pool);
  const batasBlok = async (ts: number) => blokUntukWaktu(ts, blokKini, tsKiniDetik);

  const buat = async (lebarMenit: number, jumlah: number, ambangJualBesar: number): Promise<BinArus[]> => {
    const out: BinArus[] = [];
    for (const { mulai, akhir } of batasBin(kini, lebarMenit, jumlah)) {
      const [b1, b2] = [await batasBlok(mulai), await batasBlok(akhir)];
      if (b1 === null || b2 === null) { out.push(kosongBin(mulai, akhir)); continue; }
      const cak = cakupanBlok(cover, b1, Math.max(b1, b2 - 1));
      out.push(agregatBin(barisBlok(pool, b1, b2), mulai, akhir, b1, b2, router, ambangJualBesar, cak));
    }
    return out;
  };

  // dua lintasan: pertama tanpa ambang (untuk baseline P90), lalu ulang dengan ambang P90 baseline
  const kasar15 = await buat(15, o.baselineBin + 2, 0);
  const base = hitungBaseline(kasar15, o);
  const bin15 = base.ok ? await buat(15, o.baselineBin + 2, base.p90Jual) : kasar15;
  const bin5 = await buat(5, 6, base.ok ? base.p90Jual : 0);
  const jam = await buat(60, 10, base.ok ? base.p90Jual : 0);

  // bucket berjalan (belum tertutup) — DILAPORKAN TERPISAH
  const mulaiJalan = Math.floor(kini / 900_000) * 900_000;
  const bj = await batasBlok(mulaiJalan);
  const berjalan = bj === null ? null
    : agregatBin(barisBlok(pool, bj, blokKini + 1), mulaiJalan, kini, bj, blokKini + 1, router, base.ok ? base.p90Jual : 0, cakupanBlok(cover, bj, blokKini), true);

  const awal = bin15[0]?.blokMulai ?? 0, ujung = bin15[bin15.length - 1]?.blokAkhir ?? 0;
  const cakupan = awal && ujung ? cakupanBlok(cover, awal, ujung - 1) : 0;
  return { bin15, bin5, berjalan, jam, cakupan, blokKini, tsKini: tsKiniDetik };
}

/** Union identitas tervalidasi pada rentang blok (BUKAN penjumlahan antar bin). */
export function unikJendela(pool: string, dari: number, sampai: number, router: Set<string>): { pembeli: number; penjual: number } {
  return unionIdentitas(barisBlok(pool, dari, sampai), router);
}

// =========================================================================================================
// 7. HARGA, STRUKTUR, HOLDER
// =========================================================================================================
/** Harga pool dari slot0 pada BLOK tertentu (bacaan SL wajib dari blok berbeda). */
export async function hargaPoolBlok(p: PosisiKawal): Promise<{ harga: number; blok: number } | null> {
  const meta = await metaPool(p.pool);
  const blokHex = await rpc<string>("eth_blockNumber", []);
  if (!meta || !blokHex) return null;
  const blok = Number(BigInt(blokHex));
  const slot0 = await rpc<string>("eth_call", [{ to: p.pool, data: "0x3850c7bd" }, blokHex]);
  if (!slot0 || slot0.length < 66) return null;
  const sqrt = Number(BigInt("0x" + slot0.slice(2, 66)));
  const rasio = (sqrt / 2 ** 96) ** 2; // token1 mentah per token0 mentah
  const decToken = 18; // ARGUS & token arc umumnya 18; USDC dari meta
  const harga = meta.usdcAdalah0 ? (1 / rasio) * 10 ** (decToken - meta.decUsdc) : rasio * 10 ** (decToken - meta.decUsdc);
  return Number.isFinite(harga) && harga > 0 ? { harga, blok } : null;
}

export function emberJendela(pool: string, menit: number, kini = Date.now()): Array<{ ember: number; vol: number; nBeli: number; nJual: number; tutup: number | null; maks: number | null; min: number | null }> {
  try {
    const rows = getDb().prepare(
      "SELECT ember, vol_usd, n_beli, n_jual, harga_tutup, harga_maks, harga_min FROM arc_pool_5m WHERE pool_id = ? AND ember >= ? ORDER BY ember",
    ).all(pool.toLowerCase(), kini - menit * 60_000) as Array<{ ember: number; vol_usd: number; n_beli: number; n_jual: number; harga_tutup: number | null; harga_maks: number | null; harga_min: number | null }>;
    return rows.map((r) => ({ ember: r.ember, vol: r.vol_usd, nBeli: r.n_beli, nJual: r.n_jual, tutup: r.harga_tutup, maks: r.harga_maks, min: r.harga_min }));
  } catch { return []; }
}

/** Struktur harga 15 menit (high/low/close) dari ember radar 5 menit — hanya jendela UTC yang sudah lengkap. */
export function struktur15m(pool: string, kini = Date.now(), jumlah = 4): Bin15Harga[] {
  const rows = emberJendela(pool, (jumlah + 1) * 15, kini);
  if (rows.length === 0) return [];
  const peta = new Map<number, Bin15Harga & { n: number }>();
  for (const r of rows) {
    if (r.tutup === null || !(r.tutup > 0)) continue;
    const kunci = Math.floor(r.ember / 900_000) * 900_000;
    const b = peta.get(kunci) ?? { mulai: kunci, high: 0, low: Number.POSITIVE_INFINITY, close: r.tutup, n: 0 };
    b.high = Math.max(b.high, r.maks ?? r.tutup);
    b.low = Math.min(b.low, r.min && r.min > 0 ? r.min : r.tutup);
    b.close = r.tutup;
    b.n += 1;
    peta.set(kunci, b);
  }
  const batasLengkap = Math.floor(kini / 900_000) * 900_000;
  return [...peta.values()].filter((b) => b.mulai < batasLengkap && b.n >= 2 && Number.isFinite(b.low))
    .sort((a, b) => a.mulai - b.mulai).slice(-jumlah).map(({ mulai, high, low, close }) => ({ mulai, high, low, close }));
}

export function holderToken(chain: string, ca: string): number | null {
  const t = getTokenByAddress(chain, ca);
  return t && t.holder_count && t.holder_count > 0 ? t.holder_count : null;
}

export interface ZonaResistTerdeteksi {
  lo: number; hi: number; skor: number; komponen: string[]; nBar: number; jamData: number;
  /** zone_created_at — bukti PERTAMA penyusun zona sah dibaca (18 Sep 2026, Astra: timestamp ketersediaan). */
  tsDibuat: number | null;
  /** confirmed_at — saat zona memenuhi syarat valid; null = belum pernah valid. */
  tsKonfirmasi: number | null;
  /** constituent_timestamps — ts tiap bukti penyusun saat sah dibaca. */
  tsBukti: number[];
  /** quote_at — ts bar TERAKHIR yang dipakai (bukan waktu pemanggilan). */
  quotePada: number | null;
}

/** Verifikasi resistance dari bar radar 5 menit dengan `support.ts` DIBALIK. null = bar belum cukup. */
export function resistanceDariRadar(pool: string, kini = Date.now(), hari = 3): ZonaResistTerdeteksi | null {
  const rows = emberJendela(pool, hari * 24 * 60, kini);
  const bar = rows.filter((r) => r.tutup !== null && r.tutup > 0).map((r) => ({ ts: r.ember, harga: r.tutup!, vol: r.vol }));
  if (bar.length < 20) return null;
  const h = deteksiResistance(bar, [], kini);
  const z = resistanceTerdekat(h) ?? h.zona.filter((x) => h.harga !== null && x.hi > h.harga).sort((a, b) => b.skor - a.skor)[0];
  if (!z) return null;
  return {
    lo: z.lo, hi: z.hi, skor: z.skor, komponen: z.komponen, nBar: bar.length,
    jamData: (bar[bar.length - 1]!.ts - bar[0]!.ts) / 3_600_000,
    tsDibuat: z.tsDibuat, tsKonfirmasi: z.tsKonfirmasi, tsBukti: z.tsBukti.slice(0, 24), quotePada: h.tsQuote,
  };
}

/**
 * TP1/TP2 DIBEKUKAN sebelum dipakai (kv): zona resistance dari bar radar, dan HARUS di atas harga saat
 * dibekukan — zona yang sudah dilewati harga bukan target jual. Jatuh ke zona $20 jt pemilik bila tidak ada.
 */
export interface TpBeku {
  tp1: number; tp2: number; sumber: string;
  /** TIMESTAMP KETERSEDIAAN zona yang dipakai (Astra 18 Sep): zona yang baru terlihat SESUDAH reversal tidak
   *  boleh dibaca seolah sudah tersedia sebelumnya. null = zona radar tidak dipakai. */
  zonaDibuatPada?: number | null;
  zonaKonfirmasiPada?: number | null;
  zonaBuktiTs?: number[];
  quotePada?: number | null;
  /** saat TP ini DIBEKUKAN (trigger_at pembekuan). */
  bekuPada?: number;
}

export function zonaTp(p: PosisiKawal, o: OpsiKawal, harga: number | null = null, kini = Date.now()): TpBeku {
  const beku = kvGetJson<TpBeku | null>(KV_TP(p.ca), null);
  if (beku) return beku;
  const z = resistanceDariRadar(p.pool, kini);
  const diAtas = z && harga !== null ? z.lo > harga * 1.005 : !!z;
  const pakaiRadar = !!(z && z.lo > 0 && diAtas);
  const nilai: TpBeku = pakaiRadar && z
    ? {
      tp1: z.lo, tp2: Math.max(z.hi, o.resistLo),
      sumber: `zona resistance radar (skor ${z.skor}, ${z.jamData.toFixed(1)} jam bar, konfirmasi ${z.tsKonfirmasi !== null ? new Date(z.tsKonfirmasi).toISOString().slice(11, 16) + "Z" : "belum pernah valid"})`,
      zonaDibuatPada: z.tsDibuat, zonaKonfirmasiPada: z.tsKonfirmasi, zonaBuktiTs: z.tsBukti, quotePada: z.quotePada, bekuPada: kini,
    }
    : {
      tp1: o.resistLo, tp2: o.resistHi,
      sumber: z ? `zona $20 jt pemilik (zona radar $${z.lo.toPrecision(4)} sudah dilewati harga)` : "zona $20 jt pemilik (radar belum cukup)",
      zonaDibuatPada: null, zonaKonfirmasiPada: null, zonaBuktiTs: [], quotePada: z?.quotePada ?? null, bekuPada: kini,
    };
  if (harga !== null) kvSetJson(KV_TP(p.ca), nilai); // dibekukan hanya saat harga diketahui
  return nilai;
}

// =========================================================================================================
// 8. TICK & KARTU
// =========================================================================================================
// POSISI YANG SUDAH DITUTUP PEMILIK (18 Sep 2026, sesudah exit $ARGUS).
// Skema zod config MEMBUANG kunci yang tidak dikenal, jadi `status:"ditutup"` di config saja TIDAK akan terlihat
// oleh kode. Penjaganya adalah kunci kv ini — dipasang `scripts/tutup-kawal-manual.cjs` — supaya job `kawal-manual`
// yang hidup pada deploy berikutnya tidak membuka kembali pengawasan (dan cermin paper) untuk posisi yang mati.
export const KV_TUTUP = (ca: string) => `kawal_manual_tutup_${ca.toLowerCase()}`;
export const sudahDitutup = (ca: string): boolean => Boolean(kvGet(KV_TUTUP(ca)));

export function daftarPosisi(): PosisiKawal[] {
  const c = getConfig().kawalManual;
  if (!c?.aktif) return [];
  return c.posisi
    .filter((p) => !sudahDitutup(p.ca))
    .map((p) => ({ ...p, posisiId: p.posisiId ?? (Number(kvGet(KV_POS(p.ca)) ?? 0) || null) }));
}

const JEJAK = "Cermin $40 = SIMULASI (bukan ukuran nyata pemilik). Kartu ≠ stop/TP terpasang — eksekusi tetap di tangan pemilik.";

export interface KonteksTick { set: SetBin; base: Baseline; decay: boolean | null; fase: HasilFase; unik: { pembeli: number; penjual: number } }

/** Pemindaian + penyusunan bin (dipakai tick & kartu). null = RPC/meta gagal total. */
export async function segarkanArus(p: PosisiKawal, o: OpsiKawal, kini: number, harga: number, menitJendela = 150): Promise<KonteksTick | null> {
  const blokHex = await rpc<string>("eth_blockNumber", []);
  if (!blokHex) return null;
  const blokKini = Number(BigInt(blokHex));
  const tsKini = await tsBlok(blokKini);
  if (tsKini === null) return null;
  const dari = await blokUntukWaktu(kini - menitJendela * 60_000, blokKini, tsKini);
  if (dari === null) return null;
  await pindaiSwap(p.pool, dari, blokKini, blokKini, tsKini);
  const set = await susunBin(p.pool, blokKini, tsKini, kini, o);
  if (!set) return null;
  const base = hitungBaseline(set.bin15, o);
  const decay = sellDecay(set.bin15, base, o);
  const t15 = set.bin15[set.bin15.length - 1];
  const unik = t15 ? unikJendela(p.pool, t15.blokMulai, t15.blokAkhir, walletRouter(p.pool)) : { pembeli: 0, penjual: 0 };
  const fase = faseAbsorpsi(set.bin15, struktur15m(p.pool, kini), base, decay, harga, p.zonaLo, p.zonaHi, o);
  return { set, base, decay, fase, unik };
}

export async function kawalManualTick(kini: number | AbortSignal = Date.now()): Promise<void> {
  if (typeof kini !== "number") kini = Date.now(); // jobAman meneruskan AbortSignal sebagai argumen pertama (27 Sep 2026)
  for (const p of daftarPosisi()) {
    try {
      const o = opsiBaku(p.zonaLo);
      const stLama = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null);
      if (stLama?.keluar) continue;
      const hb = await hargaPoolBlok(p);
      if (!hb) { logger.warn(`kawal-manual ${p.symbol ?? p.ca}: harga pool tidak terbaca`); continue; }
      const st = stLama ?? statusAwal(p.hargaMasuk > 0 ? p.hargaMasuk : hb.harga, kini);
      if (p.hargaMasuk > 0 && st.hargaMasuk !== p.hargaMasuk) {
        st.hargaMasuk = p.hargaMasuk;
        st.puncakHarga = Math.max(st.puncakHarga, p.hargaMasuk);
      }
      const cfg = getConfig().kawalManual;
      const scanLalu = Number(kvGet(`kawal_manual_scan_${p.ca.toLowerCase()}`) ?? 0);
      let ktx: KonteksTick | null = null;
      if (kini - scanLalu >= cfg.scanMenit * 60_000) {
        ktx = await segarkanArus(p, o, kini, hb.harga);
        if (ktx) kvSet(`kawal_manual_scan_${p.ca.toLowerCase()}`, String(kini));
      }
      const struktur = struktur15m(p.pool, kini);
      let exitBin: PemicuExit[] = [], resist: SaranResist | null = null;
      let jualPeringatan: BacaanKawal["jualPeringatan"] = null;
      let beliBin: BacaanKawal["beliBin"] = null;
      let cakupanOk = false;
      if (ktx) {
        cakupanOk = ktx.set.cakupan >= 0.99;
        exitBin = evaluasiExitBin(ktx.set.bin5, ktx.set.bin15, struktur, ktx.base, o);
        resist = saranResistance(ktx.set.bin5, ktx.set.bin15, struktur, o.resistHi, ktx.base);
        const t15 = ktx.set.bin15[ktx.set.bin15.length - 1];
        if (t15 && t15.status === "ok" && t15.jualUsd >= o.jualPeringatanUsd) {
          const th = struktur[struktur.length - 1], sh = struktur[struktur.length - 2];
          const respons = th && sh
            ? (th.low >= sh.low ? "Respons harga: low TIDAK turun (jual terserap)." : "Respons harga: low ikut turun (belum terserap).")
            : "Respons harga: tak terukur.";
          jualPeringatan = { usd: t15.jualUsd, wallet: t15.jualWallet[0] ? potong(t15.jualWallet[0][0]) : null, respons };
        }
        const t5 = ktx.set.bin5[ktx.set.bin5.length - 1];
        if (t5 && t5.status === "ok") beliBin = { bin: t5.mulai, beli: t5.beliUsd, harga: hb.harga };
      }
      const th = struktur[struktur.length - 1], sh = struktur[struktur.length - 2];
      const ratchet = th && sh ? { low: th.low, naik: th.low > sh.low } : null;
      const { st: baru, kartu } = evaluasiKawal(st, {
        kini, harga: hb.harga, blokHarga: hb.blok, beliBin, holder: holderToken(p.chain, p.ca),
        jualPeringatan, exitBin, resist, ratchet, tp: zonaTp(p, o, hb.harga, kini), cakupanOk,
      }, o);
      kvSetJson(KV_ST(p.ca), baru);
      for (const k of kartu) {
        const teks = teksKartu(p, k, hb.harga, baru, ktx);
        notifySinyal(teks); notifyArc(teks);
        logger.info(`kawal-manual: kartu ${k.jenis} $${p.symbol ?? p.ca} @ ${hb.harga}`);
      }
    } catch (err) {
      logger.warn({ err: String(err) }, `kawal-manual ${p.symbol ?? p.ca}: tick gagal`);
    }
  }
}

export function teksKartu(p: PosisiKawal, k: KartuKawal, harga: number, st: StatusKawal, ktx: KonteksTick | null): string {
  const pnl = pct(harga, st.hargaMasuk);
  const cak = ktx ? `${(ktx.set.cakupan * 100).toFixed(1)}%` : "tak terukur";
  return [
    `${k.judul} $${p.symbol ?? "?"} (posisi MANUAL pemilik${p.posisiId ? ` · cermin #${p.posisiId}` : ""})`,
    `Harga ${harga.toPrecision(4)} · masuk ${st.hargaMasuk.toPrecision(4)} · PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}%`,
    `Puncak sejak masuk ${st.puncakHarga.toPrecision(4)} · zona ${p.zonaLo}–${p.zonaHi}${st.ratchetStop ? ` · ratchet stop ${st.ratchetStop.toPrecision(4)}` : ""}`,
    `Alasan: ${k.alasan}`,
    ktx ? `Fase: ${ktx.fase.fase} — ${ktx.fase.detail}` : "Fase: UNKNOWN (arus tidak terbaca)",
    `Coverage bin: ${cak}${ktx && ktx.set.cakupan < 0.99 ? " → sebagian bin UNKNOWN" : ""}`,
    JEJAK,
    `CA:\n\`${p.ca}\``,
  ].join("\n");
}

const barisBin = (label: string, bins: BinArus[]): string[] => [
  `${label} netto: ${bins.map((b) => (b.status === "unknown" ? "?" : tandaUang(b.netto))).join(" | ")}`,
  `${label} beli/jual: ${bins.map((b) => (b.status === "unknown" ? "?" : `${uang(b.beliUsd)}/${uang(b.jualUsd)}`)).join(" | ")}`,
  `${label} pembeli·penjual (jual besar): ${bins.map((b) => (b.status === "unknown" ? "?" : `${b.pembeli}·${b.penjual}(${b.jualBesar})`)).join(" | ")}`,
];

/** Kartu ARUS: bin UTC tetap 15 mnt (keputusan) + 5 mnt (rincian) + 1 jam (konteks), dengan coverage & fase. */
export async function kartuArus(p: PosisiKawal, kini = Date.now()): Promise<string | null> {
  const o = opsiBaku(p.zonaLo);
  const hb = await hargaPoolBlok(p);
  if (!hb) return null;
  const st = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null) ?? statusAwal(p.hargaMasuk > 0 ? p.hargaMasuk : hb.harga, kini);
  const ktx = await segarkanArus(p, o, kini, hb.harga, 10 * 60);
  const pnl = pct(hb.harga, st.hargaMasuk);
  const kepala = `📊 ARUS $${p.symbol ?? "?"} · harga ${hb.harga.toPrecision(4)} (blok ${hb.blok}) · PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}% dari masuk ${st.hargaMasuk.toPrecision(4)}`;
  if (!ktx) return [kepala, "Arus: UNKNOWN — RPC arc tidak menjawab. Tidak ada vonis arus; keputusan hanya dari harga/struktur.", JEJAK, `CA:\n\`${p.ca}\``].join("\n");
  const s = ktx.set;
  const j = s.jam.slice(-6);
  const fase = faseAbsorpsi(s.bin15, struktur15m(p.pool, kini), ktx.base, ktx.decay, hb.harga, p.zonaLo, p.zonaHi, o);
  return [
    kepala,
    `Cutoff bin terakhir ${new Date(s.bin15[s.bin15.length - 1]?.akhir ?? kini).toISOString().slice(11, 16)} UTC · coverage ${(s.cakupan * 100).toFixed(1)}% · sumber: event Swap v3 (kaki USDC)`,
    ...barisBin("15 mnt", s.bin15.slice(-4)),
    ...barisBin("5 mnt", s.bin5),
    `1 jam netto (konteks, ${j.length} jam): ${j.map((b) => (b.status === "unknown" ? "?" : tandaUang(b.netto))).join(" | ")}`,
    s.berjalan ? `Bucket berjalan (belum tertutup, coverage ${(s.berjalan.cakupan * 100).toFixed(0)}%): netto ${tandaUang(s.berjalan.netto)}, ${s.berjalan.nSwap} swap` : "Bucket berjalan: tak terukur",
    `Baseline sell/bin: ${ktx.base.ok ? `median ${uang(ktx.base.median)} (${ktx.base.alasan}), jual besar = ≥P90 ${uang(ktx.base.p90Jual)}` : `UNKNOWN — ${ktx.base.alasan}`} · SELL_DECAY: ${ktx.decay === null ? "UNKNOWN" : ktx.decay ? "YA (2 bin ≤ 50% median)" : "belum"}`,
    `Identitas union bin terakhir: ${ktx.unik.pembeli} pembeli vs ${ktx.unik.penjual} penjual (router disaring)`,
    `Fase: ${fase.fase} — ${fase.detail}${fase.konfirmasiTerlambat ? " · pemicu 3-bin-positif TERPENUHI = konfirmasi terlambat (bukan satu-satunya entry sah)" : ""}`,
    `Zona ${p.zonaLo}–${p.zonaHi}: harga ${hb.harga >= p.zonaLo && hb.harga <= p.zonaHi ? "DI DALAM zona" : hb.harga > p.zonaHi ? `di ATAS zona (+${pct(hb.harga, p.zonaHi).toFixed(1)}%)` : `di BAWAH zona (${pct(hb.harga, p.zonaLo).toFixed(1)}%)`} · SL kartu $${o.slHarga.toPrecision(4)}`,
    JEJAK,
    `CA:\n\`${p.ca}\``,
  ].join("\n");
}

/** Baris verifikasi resistance dari data sendiri (support.ts dibalik). */
export function barisResist(p: PosisiKawal, kini = Date.now()): string {
  const z = resistanceDariRadar(p.pool, kini);
  if (!z) return "Verifikasi resistance dari bar radar: TAK TERUKUR (bar 5 mnt pool belum cukup).";
  return `Verifikasi resistance (support.ts dibalik, ${z.nBar} bar 5 mnt ≈ ${z.jamData.toFixed(1)} jam): $${z.lo.toPrecision(4)}–$${z.hi.toPrecision(4)} skor ${z.skor} (${z.komponen.join(", ") || "—"}).`;
}

/** Kartu pembuka "🛡 KAWAL … aktif". */
export function kartuStatusAktif(p: PosisiKawal, harga: number | null, kini = Date.now()): string {
  const o = opsiBaku(p.zonaLo);
  const st = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null);
  const masuk = p.hargaMasuk > 0 ? p.hargaMasuk : (st?.hargaMasuk ?? harga ?? 0);
  const pnl = harga && masuk > 0 ? pct(harga, masuk) : null;
  const tp = zonaTp(p, o, harga, kini);
  return [
    `🛡 KAWAL $${p.symbol ?? "?"} aktif${p.posisiId ? ` · cermin #${p.posisiId}` : ""}`,
    `Harga ${harga === null ? "?" : harga.toPrecision(4)} · masuk ${masuk ? masuk.toPrecision(4) : "?"}${pnl === null ? "" : ` · PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}%`} · zona ${p.zonaLo}–${p.zonaHi}`,
    `Sumber arus: event Swap v3 (kaki USDC), bin UTC tetap terkunci ke blok; bin 15 mnt = keputusan, 5 mnt = rincian, 1 jam = konteks. Coverage kurang → UNKNOWN, bukan vonis.`,
    `EXIT: (a) 2 bin 15 mnt netto negatif · (b) wallet jual ≥ P90 baseline menumpuk saat netto negatif · (c) rasio pembeli:penjual union < ${o.rasioMin}× · (d) lower high + tutup < low sebelumnya → JUAL SEMUA · (e) SL dua bacaan BLOK BERBEDA < $${o.slHarga.toPrecision(4)} → JUAL SEMUA (stop tidak dilebarkan).`,
    `Tambahan: 🟡/🟠 volume BELI 5 mnt kering 2 bin < ${o.volTurunPct}% puncak sesudah +${o.naikMinPct}% · ⚠ jual ≥ $${(o.jualPeringatanUsd / 1000).toFixed(0)}k/bin = PERINGATAN (bukan exit otomatis) · 🎯 TP1 $${tp.tp1.toPrecision(4)} / TP2 $${tp.tp2.toPrecision(4)} dari ${tp.sumber}, sisa runner pakai ratchet stop higher-low.`,
    `🎯 Zona resistance $20 jt: kartu saat harga $${o.resistLo}–$${o.resistHi}, ulang ≤ ${o.jedaResistMenit} mnt; sesudah tersentuh, harga < masuk +${o.lantaiImpasPct}% → 🔴 lantai impas.`,
    barisResist(p, kini),
    `Fase dilaporkan: ABSORPTION_CANDIDATE → BASE_DIP → RECLAIM (3 bin positif + di atas zona = konfirmasi TERLAMBAT).`,
    `Pemantauan ${getConfig().kawalManual.intervalDetik} dtk (harga pool per blok), arus bin tiap ${getConfig().kawalManual.scanMenit} mnt.`,
    JEJAK,
    `CA:\n\`${p.ca}\``,
  ].join("\n");
}

/** Job arus: kirim kartu arus untuk tiap posisi yang masih dikawal. */
export async function kawalArusTick(kini: number | AbortSignal = Date.now()): Promise<void> {
  if (typeof kini !== "number") kini = Date.now(); // jobAman meneruskan AbortSignal sebagai argumen pertama (27 Sep 2026)
  for (const p of daftarPosisi()) {
    try {
      const st = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null);
      if (st?.keluar) continue;
      const teks = await kartuArus(p, kini);
      if (teks) notifySinyal(teks);
    } catch (err) {
      logger.warn({ err: String(err) }, `kawal-manual arus ${p.symbol ?? p.ca} gagal`);
    }
  }
}
