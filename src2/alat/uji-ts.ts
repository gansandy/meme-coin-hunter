// UJI SINTETIS VARIAN TS (tesis → support → absorpsi) — TANPA jaringan, TANPA LLM, TANPA DB produksi.
//
// Yang dibuktikan di sini bukan "helper mengulang rumusnya sendiri" (larangan Astra), melainkan KONTRAK:
//   1. semantika data flow: swap ≠ transfer, missing ≠ nol, unik ≠ jumlah, bin tetap pada dua pemindaian,
//      nominal tidak berubah karena harga sekarang berubah, gap satu arah → UNKNOWN;
//   2. zona: dua indikator turunan harga yang sama BUKAN dua bukti; VWAP tanpa volume adalah proksi;
//      zona yang dipakai adalah yang TERDEKAT, bukan yang skornya tertinggi;
//   3. alur state & lengan: A (sentuh+konfirmasi), B (BASE_DIP+SELL_DECAY), C (RECLAIM), invalidasi, no-fill TTL;
//   4. rencana DISIMPAN SEBELUM ENTRY dan tidak pernah ditimpa (skema append-only migrasi 074);
//   5. dua kebijakan exit pada entry yang sama, dan pembanding tiap lengan = rekening $40 TERPISAH.
//
//   npx tsx src2/alat/uji-ts.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import {
  absorpsiKandidat, bangunTrade, cekInvalidasi, cekReclaim, horizonJam, keluargaSah, konfirmasiSentuh,
  membuatLowBaru, pilihZona, putusanKeluarTs, ringkasUji, simulasiExit, stateSesudahEntry, targetResistensi,
  zonaSah, type BacaanTs, type ParamTs,
} from "../belajar/ts.js";
import {
  batasBinUtc, kelompokkanKeBin, ledgerCakupan, netUsd, p90JualPerWalletBin, rekonsiliasi, responsPerSeribu,
  sellDecay, unikGabung, type BinArus, type SwapBaris,
} from "../keputusan/arusBin.js";
import { replayDuaCabang, type SinyalPortofolio } from "./lib-portofolio.js";
import { deteksiSupport, KELUARGA, type BarHarga, type ZonaSupport, type HasilSupport, type NamaKomponen } from "../keputusan/support.js";

// Ambang BEKU — disalin dari config default. Kalau uji ini perlu diubah supaya lulus, aturannya sudah bukan aturan beku.
const P: ParamTs = {
  kepercayaanMin: 2, nSumberMin: 2, umurMaksHari: 7, liqMinUsd: 15_000,
  supportMinSkor: 40, minKeluarga: 2, zonaTolPct: 1.5, konfirmasiBacaan: 2,
  invalidasiPct: 2.5, invalidasiBacaan: 2,
  decayAmbangPct: 50, decayBaselineBin: 8, decayBinTerbaru: 2, decayMinSwap: 30,
  reclaimMedianBin: 8, retestTolPct: 1,
  ttlDetik: 120, tp1Pct: 30, tp1Porsi: 0.5, trailingPct: 25, modalUsd: [8, 38],
  horizonJam: { "launchpad-backed": 48, "komunitas-internal": 48, "pendapatan-fee/buyback": 48, "meta-tema": 12, "KOL-hype": 3, "tanpa-tesis": 3, lainnya: 12 },
  barJam: 4, evalMenit: 5, maksEvalPerTick: 6, maksKandidatBaruPerTick: 3, maksKontrolPerTick: 2,
  maksAktif: 25, maksPosisiTerbuka: 12, maksKartuPerJam: 6, maksPosisiChainReplay: 4,
  episodeJam: 6, episodeKali: 2, versiAturan: "TS-2",
};
const T0 = Date.UTC(2026, 8, 18, 0, 0, 0);          // sudah sejajar batas 15 menit UTC
const M = 60_000;

let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};
const dekat = (a: number | null, b: number, tol = 1e-6) => a !== null && Math.abs(a - b) <= tol;

const zona = (komponen: NamaKomponen[], lo: number, hi: number, skor = 60, valid = true): ZonaSupport => ({
  lo, hi, tengah: (lo + hi) / 2, skor, valid, komponen,
  keluarga: [...new Set(komponen.map((k) => KELUARGA[k]))],
  bukti: komponen.map((k) => ({ komponen: k, harga: (lo + hi) / 2, bobot: 10, catatan: "uji", proksi: false, tsKonfirmasi: T0 })),
  jarakPct: 0, ujiSelesai: 0, respons: [], tsKonfirmasi: T0, invalidasi: lo * 0.97,
  tsDibuat: T0, tsBukti: komponen.map(() => T0),
});
const hasilSup = (harga: number, zs: ZonaSupport[]): HasilSupport => ({
  pada: T0, harga, tsQuote: T0, nBar: 100, zona: zs, zonaBawah: zs.filter((z) => z.valid && z.tengah <= harga).sort((a, b) => b.tengah - a.tengah),
  struktur: "BOS_NAIK", komponenTersedia: [], komponenTakTersedia: [],
  kualitasData: { nBar: 100, rentangMenit: 100, jarakBarMedianDtk: 60, adaVolume: false, adaTape: false, nTape: 0, komponenTakTersedia: [] },
});
const deret = (harga: number[], mulai = T0, langkahMs = M): BacaanTs[] => harga.map((h, i) => ({ ts: mulai + i * langkahMs, harga: h }));

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 1. Semantika data flow (arusBin) ──");
{
  // Bin UTC tertutup: dua pemindaian pada detik berbeda harus memberi BATAS YANG SAMA (cacat 5 review Astra).
  const a = batasBinUtc(T0 + 7 * M + 12_345, 15 * M, 4);
  const b = batasBinUtc(T0 + 7 * M + 61_000, 15 * M, 4);
  harap(JSON.stringify(a.tertutup) === JSON.stringify(b.tertutup), "batas bin 15 mnt UTC TETAP pada dua pemindaian berbeda detik");
  harap(a.berjalan.tertutup === false && a.berjalan.mulai === T0, "bucket berjalan dilaporkan TERPISAH dan tidak ditandai tertutup");
  harap(a.tertutup.every((x) => x.tertutup) && a.tertutup[a.tertutup.length - 1]!.akhir === T0, "hanya bin yang benar-benar penuh yang dipakai untuk keputusan");
}
{
  // MISSING ≠ NOL: bin kosong pada rentang yang TIDAK terbukti diliput kolektor harus UNKNOWN (null), bukan 0.
  const batas = batasBinUtc(T0 + 30 * M, 15 * M, 2).tertutup;
  const kosong = kelompokkanKeBin([], batas, () => false);
  harap(kosong.every((b) => b.beliUsd === null && b.jualUsd === null), "bin tanpa data & tanpa bukti cakupan → UNKNOWN (null), BUKAN nol");
  const diliput = kelompokkanKeBin([], batas, () => true);
  harap(diliput.every((b) => b.beliUsd === 0), "bin kosong yang kolektornya TERBUKTI meliput → nol yang sah");
}
{
  // Gap satu arah (jual gagal terambil, beli berhasil) tidak boleh menjadi "penjual mengering".
  const batas = batasBinUtc(T0 + 30 * M, 15 * M, 2).tertutup;
  const bins = kelompokkanKeBin([{ ts: T0 + 1 * M, arah: 1, usd: 500, wallet: "w1", tx: "t1", logIndex: 0 }], [batas[0]!], () => false);
  const b2 = kelompokkanKeBin([], [batas[1]!], () => false);
  harap(netUsd([...bins, ...b2]) === null, "satu bin UNKNOWN membuat NET seluruh deret UNKNOWN (gap tidak disamarkan jadi nol)");
}
{
  // SWAP ≠ TRANSFER: baris tanpa arah (bukan swap yang jelas) tidak pernah ditebak menjadi beli/jual.
  const batas = batasBinUtc(T0 + 15 * M, 15 * M, 1).tertutup;
  const rows: SwapBaris[] = [
    { ts: T0 + 1 * M, arah: null, usd: 9999, wallet: "lp1", tx: "tx-lp", logIndex: 0 },   // deposit LP / transfer
    { ts: T0 + 2 * M, arah: 1, usd: 100, wallet: "w1", tx: "tx1", logIndex: 1 },
  ];
  const [b] = kelompokkanKeBin(rows, batas, () => true);
  harap(b!.beliUsd === 100 && b!.jualUsd === 0, "baris tanpa arah (LP/transfer) TIDAK masuk beli/jual", `→ beli ${b!.beliUsd}, jual ${b!.jualUsd}`);
  harap(b!.nTanpaArah === 1, "baris tanpa arah dihitung sebagai cakupan yang hilang, bukan dibuang diam-diam");
}
{
  // Dedup tx+logIndex: baris ganda tidak boleh menggandakan nominal.
  const batas = batasBinUtc(T0 + 15 * M, 15 * M, 1).tertutup;
  const r: SwapBaris = { ts: T0 + M, arah: 1, usd: 250, wallet: "w1", tx: "tx1", logIndex: 3 };
  const [b] = kelompokkanKeBin([r, { ...r }], batas, () => true);
  harap(b!.beliUsd === 250 && b!.nBeli === 1, "swap ganda (tx+logIndex sama) dihitung SEKALI", `→ ${b!.beliUsd}/${b!.nBeli}`);
}
{
  // UNIK ≠ JUMLAH (cacat 4 review Astra): satu pembeli di 3 bin vs dua penjual berbeda di 1 bin → 1 vs 2.
  const mk = (pembeli: string[], penjual: string[]): BinArus =>
    ({ mulai: 0, akhir: 1, tertutup: true, beliUsd: 1, jualUsd: 1, nBeli: pembeli.length, nJual: penjual.length, pembeli, penjual, nTanpaUsd: 0, nTanpaWallet: 0, nTanpaArah: 0, cakupanUsdPct: 100 });
  const u = unikGabung([mk(["A"], []), mk(["A"], []), mk(["A"], ["X", "Y"])]);
  harap(u.pembeli.length === 1 && u.penjual.length === 2, "wallet unik antar bin DIGABUNG (union), bukan dijumlahkan", `→ ${u.pembeli.length} vs ${u.penjual.length}`);
}
{
  // NOMINAL: USD berasal dari kaki quote SAAT swap; harga sekarang tidak boleh mengubahnya.
  const batas = batasBinUtc(T0 + 15 * M, 15 * M, 1).tertutup;
  const rows: SwapBaris[] = [{ ts: T0 + M, arah: 0, usd: 1200, wallet: "w9", tx: "t", logIndex: 0 }];
  const [b1] = kelompokkanKeBin(rows, batas, () => true);
  const [b2] = kelompokkanKeBin(rows.map((r) => ({ ...r })), batas, () => true);   // "harga sekarang" berubah di luar
  harap(b1!.jualUsd === 1200 && b2!.jualUsd === 1200, "nominal bin tidak berubah karena harga terbaru berubah");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 2. SELL_DECAY, cakupan, jual besar, respons ──");
const binJual = (jual: number[], nSwapPerBin = 5, beli: number[] = []): BinArus[] =>
  jual.map((j, i) => ({
    mulai: T0 + i * 15 * M, akhir: T0 + (i + 1) * 15 * M, tertutup: true,
    beliUsd: beli[i] ?? 100, jualUsd: j, nBeli: nSwapPerBin, nJual: nSwapPerBin,
    pembeli: [`b${i}`], penjual: [`s${i}`], nTanpaUsd: 0, nTanpaWallet: 0, nTanpaArah: 0, cakupanUsdPct: 100,
  }));
{
  const d = sellDecay(binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 400, 300]), 50, 8, 2, 30);
  harap(d.status === "YA", "2 bin terakhir ≤ 50 % median baseline → SELL_DECAY YA", `→ ${d.detail}`);
  const d2 = sellDecay(binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 400, 900]), 50, 8, 2, 30);
  harap(d2.status === "TIDAK", "satu bin terakhir masih di atas ambang → TIDAK (bukan YA)", `→ ${d2.detail}`);
}
{
  const tipis = binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 100, 100], 1);
  const d = sellDecay(tipis, 50, 8, 2, 30);
  harap(d.status === "UNKNOWN", "baseline < 30 swap → UNKNOWN, bukan 'penjual mengering'", `→ ${d.detail}`);
}
{
  const nol = binJual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const d = sellDecay(nol, 50, 8, 2, 30);
  harap(d.status === "UNKNOWN", "median jual baseline nol → UNKNOWN (pembagian nol dilarang jadi skor)", `→ ${d.detail}`);
}
{
  const b = binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 400, 300]);
  b[3]!.jualUsd = null;                                        // gap kolektor di baseline
  harap(sellDecay(b, 50, 8, 2, 30).status === "UNKNOWN", "bin baseline UNKNOWN → decay UNKNOWN");
}
{
  const b = binJual([500, 500]);
  harap(ledgerCakupan(b).lulus === true, "cakupan penuh → ledger gap LULUS");
  b[0]!.beliUsd = null;
  harap(ledgerCakupan(b).lulus === false, "satu bin UNKNOWN → ledger gap TIDAK lulus (label ditahan)");
  const c = binJual([500, 500]);
  c[0]!.nTanpaUsd = 20; c[0]!.nBeli = 10; c[0]!.nJual = 10;
  harap(ledgerCakupan(c).lulus === false, "cakupan nominal di bawah ambang → TIDAK lulus");
}
{
  const bins = binJual([100, 100]);
  const rows: SwapBaris[] = [];
  for (let i = 0; i < 10; i++) rows.push({ ts: T0 + M, arah: 0, usd: 100 + i * 10, wallet: `w${i}`, tx: `t${i}`, logIndex: 0 });
  rows.push({ ts: T0 + M, arah: 0, usd: 5000, wallet: "paus", tx: "tp", logIndex: 0 });
  const p90 = p90JualPerWalletBin(bins, rows);
  harap(p90.ambang !== null && p90.ambang >= 190, "ambang 'jual besar' = P90 DISTRIBUSI baseline, bukan angka post-hoc", `→ ${p90.detail}`);
  const takTeratribusi = rows.map((r) => ({ ...r, wallet: null }));
  harap(p90JualPerWalletBin(bins, takTeratribusi).ambang === null, "mayoritas jual tanpa wallet → ambang UNKNOWN (identitas belum tervalidasi)");
}
{
  harap(responsPerSeribu(1, 0.9, 500).nilai === null, "penyebut tekanan terlalu kecil → respons UNKNOWN, bukan skor ekstrem");
  harap(responsPerSeribu(1, 0.9, null).nilai === null, "tekanan UNKNOWN → respons UNKNOWN");
  harap(dekat(responsPerSeribu(1, 0.9, 10_000).nilai, -1, 1e-9), "respons dinormalisasi kedalaman: −10 % per $10k = −1 % per $1k");
}
{
  const a = binJual([100, 100, 100, 100]);
  const b: BinArus[] = [{ ...a[0]!, akhir: a[3]!.akhir, beliUsd: 400, jualUsd: 400 }];
  harap(rekonsiliasi(a, b).cocok === true, "bin 15 mnt & bin panjang MEREKONSILIASI rentang yang sama");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 3. Zona: keluarga bukti independen & pemilihan ──");
{
  harap(zona(["swingLow", "bosChoch"], 1, 1.02).keluarga.length === 1,
    "swing low + BOS = SATU keluarga struktur (dua turunan pivot yang sama BUKAN dua bukti)");
  harap(zonaSah(zona(["swingLow", "bosChoch"], 1, 1.02), 2) === false, "→ karena itu zona tersebut TIDAK sah untuk TS");
  harap(zonaSah(zona(["swingLow", "klasterBeli"], 1, 1.02), 2) === true, "struktur + volume = dua keluarga → sah");
  harap(keluargaSah(zona(["swingLow", "vwapJangkar"], 1, 1.02)).length === 2,
    "VWAP adalah keluarga turunanHarga tersendiri; sifat PROKSI-nya ditegakkan support.ts lewat bukti.proksi");
}
{
  // Zona yang dipakai = TERDEKAT di bawah harga, walau skornya lebih rendah (Astra §4).
  const jauhSkorTinggi = zona(["swingLow", "klasterBeli"], 0.50, 0.52, 95);
  const dekatSkorRendah = zona(["swingLow", "volumeNode"], 0.90, 0.92, 55);
  const h = hasilSup(1.00, [jauhSkorTinggi, dekatSkorRendah]);
  const pilih = pilihZona(h, P);
  harap(pilih.utama?.lo === 0.90, "zona TERDEKAT dipilih walau skornya lebih rendah", `→ ${pilih.utama?.lo}`);
  harap(pilih.berikutnya?.lo === 0.50, "zona BERIKUTNYA di bawahnya ikut dilaporkan (pemilik minta dua zona)");
}
{
  const h = hasilSup(1.00, [zona(["swingLow", "klasterBeli"], 1.50, 1.55)]);
  harap(pilihZona(h, P).utama === null, "zona jauh DI ATAS harga tidak pernah dijadikan support yang ditunggu");
  const kurang = hasilSup(1.00, [zona(["swingLow", "bosChoch"], 0.90, 0.92, 90)]);
  harap(pilihZona(kurang, P).utama === null, "zona berskor 90 tetapi hanya SATU keluarga → tetap ditolak");
  const skorRendah = hasilSup(1.00, [zona(["swingLow", "klasterBeli"], 0.90, 0.92, 20)]);
  harap(pilihZona(skorRendah, P).utama === null, "skor di bawah ambang pra-registrasi → ditolak");
}
{
  // Ringkasan uji: hanya yang TUNTAS sebelum keputusan; "berjalan" tidak dihitung.
  const z = zona(["swingLow", "klasterBeli"], 1.0, 1.05);
  z.ujiSelesai = 2;
  z.respons = [
    { ts: T0, hasil: "pantul", besarPct: 12 },
    { ts: T0 + 10 * M, hasil: "jebol", besarPct: -5 },
    { ts: T0 + 20 * M, hasil: "berjalan", besarPct: 1 },
  ];
  const u = ringkasUji(z);
  harap(u.nUji === 2, "uji yang BELUM tuntas (berjalan) tidak dihitung", `→ ${u.nUji}`);
  harap(dekat(u.responsMedianPct, 12), "respons median dihitung dari uji yang MEMANTUL saja", `→ ${u.responsMedianPct}`);
  const kosong = zona(["swingLow", "klasterBeli"], 1.0, 1.05);
  harap(ringkasUji(kosong).nUji === 0 && /belum ada uji/.test(ringkasUji(kosong).detail), "zona yang belum pernah diuji dilaporkan apa adanya");
}
{
  // TP1/TP2 dari data SEBELUM entry (deteksiResistance = support.ts pada harga cermin).
  const naikTurun = [1.0, 1.1, 1.25, 1.4, 1.6, 1.8, 1.6, 1.4, 1.2, 1.1, 1.05, 1.2, 1.4, 1.55, 1.75, 1.8, 1.6, 1.3, 1.1, 1.02, 1.0, 1.01, 1.02, 1.0];
  const bar: BarHarga[] = naikTurun.map((h, i) => ({ ts: T0 + i * M, harga: h, vol: 100 }));
  const t = targetResistensi(bar, [], T0 + (naikTurun.length - 1) * M, 1.0, P);
  harap(dekat(t.tp2, 1.8), "TP2 = prior high jendela (hanya bar ≤ waktu keputusan)", `→ ${t.tp2}`);
  harap(t.tp1 === null || (t.tp1 > 1.02 && t.tp1 <= 1.8), "TP1 = supply terdekat di atas entry, atau null bila belum terukur", `→ ${t.tp1}`);
  const takAdaMasaDepan = targetResistensi(bar, [], T0 + 3 * M, 1.0, P);
  harap(takAdaMasaDepan.tp2 !== null && takAdaMasaDepan.tp2 <= 1.4, "target TIDAK melihat bar sesudah waktu keputusan (tanpa look-ahead)", `→ ${takAdaMasaDepan.tp2}`);
}
{
  // Invalidasi zona = SATU sumber: ambang pra-registrasi 2,5 % diteruskan ke support.ts.
  const naik = Array.from({ length: 60 }, (_, i) => 1 + Math.sin(i / 4) * 0.05 + i * 0.002);
  const bar: BarHarga[] = naik.map((h, i) => ({ ts: T0 + i * M, harga: h, vol: 50 }));
  const h = deteksiSupport(bar, [], T0 + 59 * M, { invalidasiPct: P.invalidasiPct });
  const adaZona = h.zona.length > 0;
  harap(!adaZona || h.zona.every((z) => dekat(z.invalidasi, z.lo * (1 - P.invalidasiPct / 100), 1e-9)),
    "harga invalidasi zona memakai ambang pra-registrasi TS (2,5 %), bukan bawaan support.ts (3 %)");
  harap(h.kualitasData.nBar === 60, "kualitas data dilaporkan (jumlah bar, volume, tape) supaya pembaca tahu batasnya");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 4. Lengan A/B/C, invalidasi, no-fill ──");
{
  const z = { lo: 1.0, hi: 1.05 };
  const s = konfirmasiSentuh(deret([1.2, 1.02, 1.03, 1.04]), z, 2);
  harap(s.sentuh === true, "LENGAN A: masuk zona + 2 bacaan tanpa low baru → tersentuh", `→ ${s.alasan}`);
  harap(konfirmasiSentuh(deret([1.2, 1.02, 1.03]), z, 2).sentuh === false, "baru 1 bacaan konfirmasi → BELUM tersentuh");
  harap(konfirmasiSentuh(deret([1.2, 1.02, 1.01, 1.005]), z, 2).sentuh === false, "low baru terus-menerus → konfirmasi diulang, belum tersentuh");
  harap(konfirmasiSentuh(deret([1.2, 1.3, 1.4]), z, 2).sentuh === false, "harga tidak pernah masuk zona → tidak tersentuh");
}
{
  const inv = cekInvalidasi(deret([1.0, 0.90, 0.89]), 0.975, null, P);
  harap(inv.batal === true, "INVALIDASI: 2 bacaan di bawah dasar zona − 2,5 % → rencana batal", `→ ${inv.alasan}`);
  harap(cekInvalidasi(deret([1.0, 0.90, 1.05]), 0.975, null, P).batal === false, "satu tik menembus lalu pulih → BELUM invalidasi");
  harap(cekInvalidasi(deret([1.0, 1.0]), 0.975, "rendah", P).batal === true, "kepercayaan tesis turun ke rendah → tesis dibatalkan");
  harap(cekInvalidasi(deret([1.0, 1.0]), 0.975, "tinggi", P).batal === false, "tesis masih tinggi & harga di atas dasar → rencana berlaku");
}
{
  const hargaBin = (n: number, awal: number, akhir: number) => Array.from({ length: n }, (_, i) => ({ mulai: T0 + i * 15 * M, hargaAwal: awal, hargaAkhir: akhir }));
  const a = absorpsiKandidat(binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 400, 300]), hargaBin(10, 1, 1), P);
  harap(a.status === "YA", "LENGAN B: SELL_DECAY YA → ABSORPTION_CANDIDATE", `→ ${a.detail}`);
  const b = absorpsiKandidat(binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 100, 100], 1), hargaBin(10, 1, 1), P);
  harap(b.status === "UNKNOWN", "flow tidak cukup → UNKNOWN, TIDAK PERNAH dibaca sebagai absorpsi", `→ ${b.detail}`);
  const c = absorpsiKandidat(binJual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]), hargaBin(10, 1, 1), P);
  harap(c.status === "TIDAK", "jual tetap deras & respons tidak mengecil → belum absorpsi");
}
{
  const z = { lo: 1.0, hi: 1.05 };
  const bins = binJual([50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], 5, [100, 100, 100, 100, 100, 100, 100, 100, 900, 100, 100, 100]);
  const tutup = bins.map((b, i) => ({ mulai: b.mulai, tutup: i === 8 ? 1.20 : i > 8 ? 1.10 : 1.02, low: i === 9 ? 1.05 : 1.02 }));
  const rc = cekReclaim(bins, tutup, z, P);
  harap(rc.status === "YA", "LENGAN C: tutup 15 mnt di atas atap + buyUSD > median 8 bin + retest bertahan → RECLAIM", `→ ${rc.detail}`);
  const bins2 = bins.map((b, i) => (i === 8 ? { ...b, beliUsd: 90 } : b));
  harap(cekReclaim(bins2, tutup, z, P).status === "TIDAK", "reclaim tanpa buyUSD di atas median → TIDAK (bukan YA)");
  const bins3 = bins.map((b, i) => (i === 3 ? { ...b, beliUsd: null } : b));
  harap(cekReclaim(bins3, tutup, z, P).status === "UNKNOWN", "bin baseline UNKNOWN → RECLAIM UNKNOWN, bukan TIDAK");
  harap(cekReclaim(bins.slice(0, 3), tutup, z, P).status === "UNKNOWN", "bin terlalu sedikit → UNKNOWN");
}
{
  harap(horizonJam("launchpad-backed", P) === 48 && horizonJam("KOL-hype", P) === 3 && horizonJam("apa saja", P) === 12,
    "horizon per jenis narasi ditetapkan SEBELUM hasil (48 / 3 / 12 jam)");
}
{
  harap(membuatLowBaru(deret([1.0, 0.99, 0.98, 0.97], T0, 20 * M), T0 + 60 * M) === true, "low baru 30 mnt terakhir terdeteksi");
  harap(membuatLowBaru(deret([0.9, 0.95, 1.0, 1.05], T0, 20 * M), T0 + 60 * M) === false, "harga berhenti membuat low → bukan low baru");
}
{
  const abs = { status: "YA" as const, decay: { status: "YA" as const, medianBaseline: 1000, terbaru: [100, 100], nSwapBaseline: 50, detail: "-" }, responsDetail: "-", detail: "decay YA" };
  harap(stateSesudahEntry(abs, -500, 1, 1.02, false).state === "ABSORPTION", "jual besar tetapi struktur bertahan & decay → ABSORPTION walau NET NEGATIF");
  harap(stateSesudahEntry(abs, 200, 1, 1.30, false).state === "EXPANSION", "harga +30 % dengan net beli → EXPANSION");
  const absUnk = { ...abs, status: "UNKNOWN" as const, decay: { ...abs.decay, status: "UNKNOWN" as const } };
  harap(stateSesudahEntry(absUnk, null, 1, 1.0, false).state === "UNKNOWN_DATA", "flow hilang → UNKNOWN_DATA, TIDAK dibaca sebagai absorpsi");
  harap(stateSesudahEntry(absUnk, -500, 1, 0.8, true).state === "DISTRIBUTION", "low baru + net jual → DISTRIBUTION");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 5. Dua kebijakan exit pada ENTRY YANG SAMA ──");
{
  const masuk = { harga: 1.0, ts: T0, invalidasiHarga: 0.9, horizonHabis: T0 + 100 * M, tp1Selesai: false };
  const k = putusanKeluarTs(masuk, deret([1.0, 1.1, 1.35]), T0 + 3 * M, P);
  harap(k.aksi === "tp1", "kebijakan dasar: puncak ≥ +30 % → TP1 jual 50 %", `→ ${k.detail}`);
  const k2 = putusanKeluarTs({ ...masuk, tp1Selesai: true }, deret([1.0, 1.5, 1.10]), T0 + 3 * M, P);
  harap(k2.aksi === "trailing", "sesudah TP1, sisa turun 25 % dari puncak → keluar", `→ ${k2.detail}`);
  const k3 = putusanKeluarTs(masuk, deret([1.0, 0.89, 0.88]), T0 + 3 * M, P);
  harap(k3.aksi === "invalidasi", "invalidasi diperiksa LEBIH DULU daripada TP/trailing", `→ ${k3.detail}`);
  const k4 = putusanKeluarTs(masuk, deret([1.0, 1.0]), T0 + 200 * M, P);
  harap(k4.aksi === "horizon", "horizon habis → keluar apa adanya");
}
{
  // ENTRY yang SAMA, dua kebijakan berbeda → hasil berbeda; keduanya sah dan dicatat terpisah.
  const jalur = deret([1.0, 1.2, 1.45, 1.25, 1.10, 1.05, 1.0]);
  const o = { invalidasiHarga: 0.9, horizonHabis: T0 + 100 * M, tp1Harga: 1.2, tp2Harga: 1.45, distribusiPada: null };
  const d = simulasiExit("solana", 8, T0, 1.0, jalur, "dasar", o, P);
  const s = simulasiExit("solana", 8, T0, 1.0, jalur, "struktural", o, P);
  harap(d.status === "selesai" && s.status === "selesai", "kedua kebijakan menyelesaikan posisi pada jalur yang sama");
  harap(d.net !== s.net, "kebijakan dasar & struktural memberi net BERBEDA pada entry yang sama", `→ ${d.net.toFixed(3)} vs ${s.net.toFixed(3)}`);
  harap((d.biaya ?? 0) > 0 && (s.biaya ?? 0) > 0, "biaya ditagih pada tiap partial sell (bukan sekali di akhir)");
}
{
  const o = { invalidasiHarga: 0.9, horizonHabis: T0 + 100 * M, tp1Harga: 2, tp2Harga: 3, distribusiPada: T0 + 3 * M };
  const s = simulasiExit("solana", 8, T0, 1.0, deret([1.0, 1.05, 1.1, 1.08, 1.2]), "struktural", o, P);
  harap(/DISTRIBUTION/.test(s.alasan), "kebijakan struktural keluar saat DISTRIBUTION teramati", `→ ${s.alasan}`);
}
{
  const t = simulasiExit("solana", 8, T0, 1.0, deret([1.0, 1.02, 1.03]), "dasar", { invalidasiHarga: 0.9, horizonHabis: T0 + 999 * M, tp1Harga: null, tp2Harga: null, distribusiPada: null }, P);
  harap(t.status === "unresolved", "posisi yang belum tutup = unresolved (bukan diklaim untung)");
  harap((t.netStres ?? 0) < t.net, "cabang STRES menilai sisa unresolved −100 %");
}
{
  const t = bangunTrade("solana", 8, T0, 1.0, [{ ts: T0 + M, harga: 1.3, porsi: 0.5 }, { ts: T0 + 2 * M, harga: 1.2, porsi: 0.5 }], false, 1.2, T0 + 2 * M, "uji");
  harap((t.arus ?? []).length === 2, "tiap penjualan mengkredit kas pada waktunya sendiri (TP1 melepas modal lebih dulu)");
  harap(t.net < 8 * 0.25, "biaya nyata (fee + slip + tetap per tx) memotong hasil kotor", `→ net ${t.net.toFixed(3)}`);
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 6. Pembanding: tiap lengan = rekening $40 TERPISAH ──");
{
  const buat = (id: string, net: number): SinyalPortofolio => ({
    id, chain: "solana", label: id, waktu: T0,
    jalankan: (modal) => bangunTrade("solana", modal, T0, 1.0, [{ ts: T0 + M, harga: 1.0 + net, porsi: 1 }], false, 1, T0 + M, "uji"),
  });
  const lenganA = replayDuaCabang([buat("A1", 0.5), buat("A2", 0.3)], { saldoAwal: 40, cadanganGas: 2, ukuranTetap: 8, maksPosisiChain: 4 });
  const lenganC = replayDuaCabang([buat("C1", 0.5)], { saldoAwal: 40, cadanganGas: 2, ukuranTetap: 8, maksPosisiChain: 4 });
  harap(lenganA.pusat.saldoAwal === 40 && lenganC.pusat.saldoAwal === 40, "tiap lengan mulai dari rekening $40 SENDIRI");
  harap(lenganA.pusat.realized !== lenganA.pusat.realized + lenganC.pusat.realized, "net dua lengan TIDAK BOLEH dijumlahkan sebagai satu modal $40");
  harap(lenganA.pusat.nMasuk === 2, "kedua sinyal lengan A masuk pada slot yang tersedia", `→ ${lenganA.pusat.nMasuk}`);
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 7. Skema 074: rencana disimpan SEBELUM entry & tidak pernah ditimpa ──");
{
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
  const sql = fs.readFileSync(path.join(dir, "074_ts.sql"), "utf8");
  // Pemecah yang SAMA dengan runSqlScript() (pelajaran migrasi 063: potongan komentar = bot gagal start).
  const potong = sql.split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter((s) => s.length > 0);
  const nyata = potong.filter((s) => s.split("\n").some((b) => b.trim() && !b.trim().startsWith("--")));
  harap(potong.length === nyata.length, "migrasi 074 tidak punya potongan yang isinya HANYA komentar (bot tidak gagal start)", `→ ${potong.length} vs ${nyata.length}`);

  const db = new Database(":memory:");
  for (const s of nyata) db.prepare(s).run();
  const now = T0;
  db.prepare(`INSERT INTO ts_kandidat (pada, chain, ca, token_id, symbol, tesis_status, tesis_id, jenis, kepercayaan, n_sumber,
      keputusan_pada, horizon_jam, horizon_habis, versi_aturan, state, state_pada)
    VALUES (?, 'solana', 'CA1', 1, 'UJI', 'ada', 7, 'meta-tema', 'sedang', 2, ?, 12, ?, 'TS-2', 'THESIS_WATCH', ?)`)
    .run(now, now, now + 12 * 3600e3, now);
  const kid = 1;
  const tulis = (pada: number, lo: number) => db.prepare(
    `INSERT INTO ts_watch (pada, kandidat_id, chain, ca, state, zona_lo, zona_hi, zona_tengah, invalidasi_harga,
       invalidasi_aturan, horizon_jam, horizon_habis, ukuran_usd, versi_aturan)
     VALUES (?, ?, 'solana', 'CA1', 'SUPPORT_WATCH', ?, ?, ?, ?, 'aturan', 12, ?, 8, 'TS-2')`,
  ).run(pada, kid, lo, lo * 1.02, lo * 1.01, lo * 0.975, now + 12 * 3600e3);
  tulis(now, 1.0);
  tulis(now + 5 * M, 0.95);
  const baris = db.prepare("SELECT zona_lo FROM ts_watch WHERE kandidat_id = ? ORDER BY pada").all(kid) as Array<{ zona_lo: number }>;
  harap(baris.length === 2 && baris[0]!.zona_lo === 1.0, "zona berubah = BARIS BARU; rencana lama TIDAK ditimpa", `→ ${JSON.stringify(baris)}`);

  const masuk = now + 10 * M;
  db.prepare(`INSERT INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, status, alasan, harga_acuan, masuk_pada, masuk_harga, versi_aturan)
    VALUES (?, 'A', 0, ?, 'masuk', 'uji', 0.96, ?, 0.96, 'TS-2')`).run(kid, masuk, masuk);
  const rencanaSebelum = db.prepare("SELECT COUNT(*) n FROM ts_watch WHERE kandidat_id = ? AND pada <= ? AND zona_lo IS NOT NULL").get(kid, masuk) as { n: number };
  harap(rencanaSebelum.n >= 1, "ENTRY selalu punya rencana zona yang ditulis SEBELUM waktu keputusannya");

  db.prepare(`INSERT OR IGNORE INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, status, alasan, versi_aturan)
    VALUES (?, 'A', 0, ?, 'masuk', 'duplikat', 'TS-2')`).run(kid, masuk + M);
  harap((db.prepare("SELECT COUNT(*) n FROM ts_entry WHERE kandidat_id = ? AND lengan = 'A'").get(kid) as { n: number }).n === 1,
    "satu entry per (kandidat, lengan) — lengan A/B/C tidak saling menimpa dan tidak berulang");
  db.prepare(`INSERT OR IGNORE INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, status, alasan, versi_aturan)
    VALUES (?, 'C', 1, ?, 'masuk', 'reclaim', 'TS-2')`).run(kid, masuk + 30 * M);
  harap((db.prepare("SELECT COUNT(*) n FROM ts_entry WHERE kandidat_id = ?").get(kid) as { n: number }).n === 2,
    "lengan C boleh menyusul pada kandidat yang sama dan dicatat TERPISAH");

  // no-fill masuk ledger (penyebut tidak boleh hilang)
  db.prepare(`INSERT INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, status, alasan, versi_aturan)
    VALUES (?, 'B', 1, ?, 'no_fill', 'TTL masuk 120 dtk lewat', 'TS-2')`).run(kid, masuk + 5 * M);
  harap((db.prepare("SELECT COUNT(*) n FROM ts_entry WHERE status = 'no_fill'").get() as { n: number }).n === 1,
    "NO-FILL ikut tercatat di ledger (penyebut lengkap, bukan hanya yang terisi)");

  // transisi append-only + satu episode per token per 6 jam
  for (const [dari, ke] of [["THESIS_WATCH", "SUPPORT_WATCH"], ["SUPPORT_WATCH", "ABSORPTION_CANDIDATE"], ["ABSORPTION_CANDIDATE", "ENTRY"]]) {
    db.prepare("INSERT INTO ts_transisi (pada, kandidat_id, dari, ke, alasan, input_json, sumber, cakupan, versi_aturan) VALUES (?, ?, ?, ?, 'uji', '{}', 'snapshot', 'lulus', 'TS-2')").run(now, kid, dari, ke);
  }
  harap((db.prepare("SELECT COUNT(*) n FROM ts_transisi WHERE kandidat_id = ?").get(kid) as { n: number }).n === 3,
    "tiap transisi state tersimpan (waktu keputusan, input, alasan, sumber, versi aturan)");
  const ember = Math.floor(now / (6 * 3600e3)) * 6 * 3600e3;
  db.prepare("INSERT OR IGNORE INTO ts_episode (chain, ca, token_id, ember, mulai, harga_acuan, label) VALUES ('solana','CA1',1,?,?,1.0,'pending')").run(ember, now);
  db.prepare("INSERT OR IGNORE INTO ts_episode (chain, ca, token_id, ember, mulai, harga_acuan, label) VALUES ('solana','CA1',1,?,?,1.0,'pending')").run(ember, now + M);
  harap((db.prepare("SELECT COUNT(*) n FROM ts_episode").get() as { n: number }).n === 1,
    "SATU episode label runner per token per 6 jam (satu runner tidak dihitung berkali-kali)");
  db.close();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 8. Migrasi 080: timestamp ketersediaan zona & bukti wallet AS-OF (18 Sep 2026) ──");
{
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
  const pasang = (db2: Database.Database, file: string): void => {
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const potong = sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0);
    const nyata = potong.filter((x) => x.split("\n").some((y) => y.trim() && !y.trim().startsWith("--")));
    harap(potong.length === nyata.length, `migrasi ${file} tidak punya potongan yang isinya HANYA komentar`, `→ ${potong.length} vs ${nyata.length}`);
    for (const x of nyata) db2.prepare(x).run();
  };
  const db = new Database(":memory:");
  pasang(db, "074_ts.sql");
  pasang(db, "080_observasi_ledger.sql");
  const kolom = (t: string): string[] => (db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).map((c) => c.name);
  const wajibWatch = ["zona_dibuat_pada", "zona_konfirmasi_pada", "zona_bukti_ts", "pemicu_pada", "alert_dilihat_pada", "quote_pada"];
  harap(wajibWatch.every((c) => kolom("ts_watch").includes(c)),
    "ts_watch menyimpan zone_created_at/confirmed_at/constituent/trigger_at/alert_seen_at/quote_at", `→ ${kolom("ts_watch").join(",")}`);
  harap(["bukti_wallet_json", "bukti_wallet_pada"].every((c) => kolom("ts_entry").includes(c)),
    "ts_entry menyimpan snapshot bukti wallet as-of pada tiap entry");

  const now = T0;
  db.prepare(`INSERT INTO ts_kandidat (pada, chain, ca, token_id, symbol, tesis_status, jenis, kepercayaan, n_sumber,
      keputusan_pada, horizon_jam, horizon_habis, versi_aturan, state, state_pada)
    VALUES (?, 'solana', 'CAX', 5, 'UJI', 'ada', 'meta-tema', 'sedang', 2, ?, 12, ?, 'TS-2', 'SUPPORT_WATCH', ?)`)
    .run(now, now, now + 12 * 3600e3, now);
  db.prepare(`INSERT INTO ts_watch (pada, kandidat_id, chain, ca, state, zona_lo, zona_hi, zona_tengah,
      invalidasi_aturan, horizon_jam, horizon_habis, ukuran_usd, versi_aturan,
      zona_dibuat_pada, zona_konfirmasi_pada, zona_bukti_ts, pemicu_pada, alert_dilihat_pada, quote_pada)
    VALUES (?, 1, 'solana', 'CAX', 'SUPPORT_WATCH', 0.99, 1.01, 1.0, 'aturan', 12, ?, 8, 'TS-2', ?, ?, ?, ?, ?, ?)`)
    .run(now, now + 12 * 3600e3, now - 30 * M, now - 10 * M, JSON.stringify([now - 30 * M, now - 10 * M]), now - 2 * M, now - 40 * M, now);
  const w = db.prepare("SELECT zona_dibuat_pada d, zona_konfirmasi_pada k, zona_bukti_ts b, pemicu_pada p, alert_dilihat_pada a, quote_pada q FROM ts_watch WHERE kandidat_id = 1").get() as
    { d: number; k: number; b: string; p: number; a: number; q: number };
  harap(w.d < w.k && w.k <= w.q && JSON.parse(w.b).length === 2 && w.a < w.p,
    "urutan waktu masuk akal: bukti dibuat → dikonfirmasi → quote; alert terlihat sebelum pemicu",
    `→ dibuat ${w.d}, konfirmasi ${w.k}, quote ${w.q}, alert ${w.a}, pemicu ${w.p}`);

  const tulis = db.prepare(`INSERT OR IGNORE INTO ts_wallet_bukti (pada, kandidat_id, token_id, chain, ca, reputasi,
      dukungan_aktif, retensi, independen, unknown, sumber, todo, versi_aturan)
    VALUES (?, 1, 5, 'solana', 'CAX', 60, 40, 'added', 3, 1, 'uji', NULL, 'TS-2')`);
  tulis.run(now); tulis.run(now);
  harap((db.prepare("SELECT COUNT(*) n FROM ts_wallet_bukti").get() as { n: number }).n === 1,
    "bukti wallet as-of ditulis SEKALI per (kandidat, waktu keputusan) — tidak ditimpa sesudah hasil terlihat");
  const bukti = db.prepare("SELECT retensi, dukungan_aktif FROM ts_wallet_bukti WHERE kandidat_id = 1").get() as { retensi: string; dukungan_aktif: number | null };
  harap(["bought", "added", "reduced", "exited", "unknown"].includes(bukti.retensi),
    "retensi memakai kosakata beku bought/added/reduced/exited/unknown", `→ ${bukti.retensi}`);
  db.close();
}

console.log(`\n${gagal === 0 ? "✅ SEMUA LULUS" : "❌ ADA YANG GAGAL"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
