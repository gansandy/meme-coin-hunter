// EVALUASI PRASPESIFIKASI paper dip_kertas (ditulis 24 Sep 2026, SEBELUM data prospektif; arahan Astra).
//   conv_s50 (PRIMER) / d70 (eksploratif) / k15 (KONTROL) — docs/riset/D70-paper-beku.md §VERSI 4, dinilai 18 Okt 2026
//   runner r80 (PRIMER) / r70 (sekunder) / rk (KONTROL)  — docs/riset/runner-dip-24sep.md §PRAREGISTRASI
// Jalankan di akhir periode atau kapan saja untuk laporan sementara (label "SEMENTARA").
//   npx tsx src2/alat/evaluasi-dip-kertas.ts [--sejak <ms>] [--sampai <ms>]
//   Tanpa --sampai = mode COHORT-TERKINI (keadaan DB sekarang, intake dibatasi batas penerimaan praregistrasi).
//   Dengan --sampai = mode AS-OF: hanya informasi bercap waktu ≤ cutoff (status/exit/mark dibekukan, lihat barisAsOf).
// Endpoint PRIMER: PnL bersih rekening arm primer + drawdown, dan selisih primer − kontrol per PELUANG yang sama. Biaya endpoint = model
// PRAREGISTRASI (quote Jupiter −1,25 %/leg − $0,002/tx, kontrakPaper.bersihPraReg); baris SENSITIVITAS memakai kontrakPaper.bersihPaper
// (biaya GMGN konservatif = model yang dipakai rekening untuk izin buka, sesuai D70 §rekening). Default periode = awal penerimaan data
// praregistrasi (conv v4 24 Sep 04:57, runner 08:40 WIB); data v2/v3 tidak dicampur. KONTRAK v2 (Astra 24 Sep 08:40): arm yang tidak
// berposisi pada peluang itu = idle 0; arm yang berposisi tetapi nilainya tidak diketahui = UNKNOWN, dipisah dari pembanding (bukan 0,
// bukan mark lilin). Semua status dilaporkan. Ketidakpastian: bootstrap blok per HARI sinyal.
// PERBAIKAN P1 (tinjauan Astra 20260924-144504, dipasang 4 Okt 2026): mark basi = STALE (bukan angka), drawdown diurutkan per waktu
// dengan peristiwa serentak digabung & tanpa mark masa depan, cutoff --sampai membekukan hasil as-of, tiap hasil mencantumkan
// eligible/idle/no-fill/unknown/stale.
import Database from "better-sqlite3";
import path from "node:path";
import { bersihPaper, bersihPraReg } from "../belajar/kontrakPaper.js";

/** Satuan: pada ms; masuk_ts, keluar_ts (keputusan keluar), dinilai_sampai dalam DETIK (sesuai mesin dip_kertas); q_*_pada & dicatat_pada ms. */
export type Baris = { arm: string; ca: string; chain: string | null; pada: number; status: string; harga_masuk: number | null; harga_keluar: number | null; harga_terakhir: number | null;
  mc_sinyal: number | null; q_gagal: string | null; masuk_ts: number | null; keluar_ts: number | null; dinilai_sampai: number | null; alasan_status: string | null;
  /** ms saat quote beli diterima (= waktu isi), ms saat quote jual diterima (= waktu realisasi), ms saat baris sinyal dicatat */
  q_masuk_pada?: number | null; q_keluar_pada?: number | null; dicatat_pada?: number | null };

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : null; };
const BERPOSISI = ["aktif", "tutup", "belum_selesai"];
/** Batas kesegaran mark (detik), sama dengan rekeningD: mark lebih tua = STALE, bukan angka terukur. */
export const BATAS_MARK_SEGAR_DTK = 6 * 3600;
/** Lilin terpanjang mesin dip_kertas (15 mnt): close lilin ber-ts dinilai_sampai baru diketahui ts + 900 dtk. */
const LILIN_MAKS_DTK = 900;

export type Model = "praReg" | "konservatif";
const BERSIH: Record<Model, (x: number, chain: string) => number> = { praReg: (x) => bersihPraReg(x), konservatif: (x, ch) => bersihPaper(x, ch) };
/** Basi = sama dengan rekeningD: keluar sudah diputuskan tanpa quote jual, tanpa mark, atau mark > 6 jam. */
export const basiDip = (b: Baris, nowS: number): boolean => b.keluar_ts !== null || b.harga_terakhir === null || b.dinilai_sampai === null || nowS - b.dinilai_sampai > BATAS_MARK_SEGAR_DTK;

/** Hasil per baris (kontrak v2 + perbaikan P1 tinjauan Astra 24 Sep 14:45):
 *  "idle" = tidak berposisi karena pilihan/aturan (pantau/kedaluwarsa/dikecualikan); "no_fill" = sinyal terpicu tetapi tidak terisi
 *  (tidak_terisi: quote beli gagal / rekening menolak) — keduanya bernilai 0 di pembanding tetapi DIHITUNG terpisah;
 *  "unknown" = berposisi tetapi nilainya tidak diketahui: keluar sudah diputuskan tanpa quote jual (termasuk belum_selesai) atau tanpa mark
 *  (BUKAN mark lilin — tinjauan 24 Sep: lilin 1,6× + quote jual gagal tidak boleh dihitung sebagai TP);
 *  "stale" = posisi terbuka dengan mark lebih tua dari BATAS_MARK_SEGAR_DTK — BUKAN hasil numerik (dulu ikut dirata-rata sebagai mark).
 *  `stres`: posisi basi (stale/unknown) dinilai 0 (rugi penuh, bukan penjualan). */
export type Hasil = number | "idle" | "no_fill" | "unknown" | "stale";
export function hasilBaris(b: Baris, stres: boolean, model: Model = "praReg", nowS = Math.floor(Date.now() / 1000)): Hasil {
  if (!b.harga_masuk || !BERPOSISI.includes(b.status)) return b.status === "tidak_terisi" ? "no_fill" : "idle";
  let x: number | null;
  if (b.status === "tutup" && b.harga_keluar !== null) x = b.harga_keluar / b.harga_masuk;
  else if (stres && basiDip(b, nowS)) x = 0;
  else if (b.keluar_ts !== null || b.status === "belum_selesai" || !b.harga_terakhir || b.dinilai_sampai === null) x = null;
  else if (nowS - b.dinilai_sampai > BATAS_MARK_SEGAR_DTK) return "stale";
  else x = b.harga_terakhir / b.harga_masuk;
  if (x === null) return "unknown";
  return BERSIH[model](x, b.chain ?? "solana") - 1;
}

export type Hitung = { eligible: number; idle: number; noFill: number; unknown: number; stale: number };
/** Cakupan per arm: eligible = hasil numerik (terealisasi atau mark segar); sisanya per kategori. */
export function hitungCakupan(rows: Baris[], nowS = Math.floor(Date.now() / 1000)): Hitung {
  const h: Hitung = { eligible: 0, idle: 0, noFill: 0, unknown: 0, stale: 0 };
  for (const r of rows) {
    const x = hasilBaris(r, false, "praReg", nowS);
    if (typeof x === "number") h.eligible++; else if (x === "idle") h.idle++; else if (x === "no_fill") h.noFill++; else if (x === "unknown") h.unknown++; else h.stale++;
  }
  return h;
}
export const teksCakupan = (h: Hitung): string => `eligible ${h.eligible} · idle ${h.idle} · no-fill ${h.noFill} · unknown ${h.unknown} · stale ${h.stale}`;

/** Keadaan baris AS-OF cutoff (ms) — hanya informasi bercap waktu ≤ cutoff (P1 tinjauan: laporan cutoff dulu memakai status/exit/mark
 *  terkini). Sinyal sesudah cutoff → null. Masuk sesudah cutoff → belum berposisi (pantau). Exit yang quote jualnya diterima sesudah
 *  cutoff → BELUM terealisasi (aktif; keputusan keluar ≤ cutoff dipertahankan → UNKNOWN). Mark hanya dipakai bila lilinnya tutup ≤ cutoff;
 *  tanpa snapshot mark historis, mark yang diperbarui sesudah cutoff dibuang (→ UNKNOWN), bukan dipinjam dari masa depan. */
export function barisAsOf(b: Baris, cutoffMs: number): Baris | null {
  const cS = Math.floor(cutoffMs / 1000);
  if (b.pada > cutoffMs) return null;
  if (b.dicatat_pada != null && b.dicatat_pada > cutoffMs) return null;
  const berposisi = BERPOSISI.includes(b.status) && !!b.harga_masuk;
  if (!berposisi) {
    // keputusan tidak berposisi baru diambil saat lilin terakhir diproses; sebelum itu sinyal masih dipantau
    if ((b.status === "tidak_terisi" || b.status === "kedaluwarsa") && (b.dinilai_sampai === null || b.dinilai_sampai + LILIN_MAKS_DTK > cS)) return { ...b, status: "pantau" };
    return { ...b };
  }
  const masukMs = b.q_masuk_pada ?? (b.masuk_ts !== null ? b.masuk_ts * 1000 : null);
  if (masukMs === null || masukMs > cutoffMs) {
    return { ...b, status: "pantau", harga_masuk: null, masuk_ts: null, keluar_ts: null, harga_keluar: null, harga_terakhir: null, dinilai_sampai: null, q_masuk_pada: null, q_keluar_pada: null };
  }
  const keluarMs = b.keluar_ts !== null ? b.keluar_ts * 1000 : null;
  const isiKeluarMs = b.q_keluar_pada ?? keluarMs;
  if (b.status === "tutup" && b.harga_keluar !== null && isiKeluarMs !== null && isiKeluarMs <= cutoffMs) return { ...b };
  const r: Baris = { ...b, status: "aktif", harga_keluar: null, q_keluar_pada: null };
  if (keluarMs === null || keluarMs > cutoffMs) r.keluar_ts = null;
  if (r.dinilai_sampai === null || r.dinilai_sampai + LILIN_MAKS_DTK > cS) { r.harga_terakhir = null; r.dinilai_sampai = null; }
  return r;
}

/** Bootstrap blok harian: rata-rata selisih per peluang, 2000 ulangan, benih tetap. */
export function bootstrapBlok(blok: number[][], ulang = 2000, benih = 7): { rata: number; p5: number; p95: number } {
  let s = benih; const acak = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const semua = blok.flat(); const hasil: number[] = [];
  for (let i = 0; i < ulang; i++) { const ambil: number[] = []; for (let j = 0; j < blok.length; j++) ambil.push(...blok[Math.floor(acak() * blok.length)]!); hasil.push(rata(ambil)); }
  hasil.sort((a, b) => a - b);
  return { rata: rata(semua), p5: hasil[Math.floor(ulang * 0.05)] ?? 0, p95: hasil[Math.floor(ulang * 0.95)] ?? 0 };
}

/** Waktu realisasi (detik): saat quote jual diterima (q_keluar_pada), bukan waktu keputusan keluar bila quote baru pulih belakangan. */
const waktuRealisasi = (r: Baris): number => (r.q_keluar_pada != null ? Math.floor(r.q_keluar_pada / 1000) : r.keluar_ts ?? r.masuk_ts ?? 0);

/** Kurva ekuitas ($), diurutkan EKSPLISIT per waktu; peristiwa serentak digabung dulu (hasil tidak bergantung urutan baris).
 *  Drawdown hanya dari peristiwa yang nilainya diketahui PADA waktunya: realisasi (waktu quote jual) dan — bila `stres` — write-off 0
 *  pada waktu keputusan keluar tanpa quote (belum terselesaikan). Posisi masih terbuka (mark segar, atau stale = 0 di stres) TIDAK
 *  digambar ke masa lalu (itu informasi masa depan, tidak ada snapshot mark historis): hanya masuk ke `pnl` akhir sebagai endpoint
 *  (`pnlTerbuka`, `nTerbuka`) dan tidak ikut `ddMaks`. Jadi `ddMaks` = drawdown terealisasi(+write-off), BUKAN dd akun mark-to-market. */
export function kurvaEkuitas(rows: Baris[], modal: number, model: Model = "praReg", stres = false, nowS = Math.floor(Date.now() / 1000)):
  { pnl: number; ddMaks: number; n: number; pnlTerbuka: number; nTerbuka: number } {
  const perT = new Map<number, number>();
  let n = 0, pnlTerbuka = 0, nTerbuka = 0;
  for (const r of rows) {
    if (!r.harga_masuk || !BERPOSISI.includes(r.status)) continue;
    const tutup = r.status === "tutup" && r.harga_keluar !== null;
    if (!tutup && !stres) continue;
    const h = hasilBaris(r, true, model, nowS);
    if (typeof h !== "number") continue;
    if (tutup || r.keluar_ts !== null) {
      const t = tutup ? waktuRealisasi(r) : r.keluar_ts!;
      perT.set(t, (perT.get(t) ?? 0) + h * modal);
      n++;
    } else { pnlTerbuka += h * modal; nTerbuka++; }
  }
  let eq = 0, puncak = 0, dd = 0;
  for (const t of [...perT.keys()].sort((a, b) => a - b)) { eq += perT.get(t)!; puncak = Math.max(puncak, eq); dd = Math.max(dd, puncak - eq); }
  return { pnl: eq + pnlTerbuka, ddMaks: dd, n: n + nTerbuka, pnlTerbuka, nTerbuka };
}

/** Selisih per PELUANG (CA) primer − kontrol. idle/no-fill = 0; UNKNOWN atau STALE di salah satu arm → peluang dipisah (tidak dirata).
 *  `hitung`: eligible = peluang yang masuk pembanding; idle/noFill = di antaranya, peluang dengan salah satu arm idle/no-fill;
 *  unknown/stale = peluang yang dipisah. */
export function selisihPeluang(rows: Baris[], primer: string, kontrol: string, nowS = Math.floor(Date.now() / 1000)):
  { perHari: Map<string, number[]>; nSah: number; nUnknown: number; nStale: number; hitung: Hitung } {
  const perCa = new Map<string, { hari: string; p: Hasil; k: Hasil }>();
  for (const r of rows) {
    if (r.arm !== primer && r.arm !== kontrol) continue;
    const e = perCa.get(r.ca) ?? { hari: new Date(r.pada + 7 * 3600_000).toISOString().slice(0, 10), p: "idle" as Hasil, k: "idle" as Hasil };
    e[r.arm === primer ? "p" : "k"] = hasilBaris(r, false, "praReg", nowS);
    perCa.set(r.ca, e);
  }
  const perHari = new Map<string, number[]>();
  const hitung: Hitung = { eligible: 0, idle: 0, noFill: 0, unknown: 0, stale: 0 };
  const nol = (x: Hasil) => (typeof x === "number" ? x : 0);
  for (const v of perCa.values()) {
    if (v.p === "unknown" || v.k === "unknown") { hitung.unknown++; continue; }
    if (v.p === "stale" || v.k === "stale") { hitung.stale++; continue; }
    hitung.eligible++;
    if (v.p === "idle" || v.k === "idle") hitung.idle++;
    if (v.p === "no_fill" || v.k === "no_fill") hitung.noFill++;
    (perHari.get(v.hari) ?? perHari.set(v.hari, []).get(v.hari)!).push(nol(v.p) - nol(v.k));
  }
  return { perHari, nSah: hitung.eligible, nUnknown: hitung.unknown, nStale: hitung.stale, hitung };
}

/** Label laporan: AKHIR hanya bila waktu as-of ≥ batas pematangan (intake + 7 hari) DAN tidak ada baris cohort yang masih
 *  pantau/aktif/unknown/stale — bukan sekadar tanggal saat skrip dijalankan (P1 tinjauan). */
export function labelLaporan(rows: Baris[], asOfMs: number, matangMs: number, nowS: number): "AKHIR" | "SEMENTARA" {
  if (asOfMs < matangMs) return "SEMENTARA";
  const belum = rows.some((r) => {
    if (r.status === "pantau" || r.status === "aktif") return true;
    const h = hasilBaris(r, false, "praReg", nowS);
    return h === "unknown" || h === "stale";
  });
  return belum ? "SEMENTARA" : "AKHIR";
}

function main(): void {
  const db = new Database(path.join(process.cwd(), "data", "hunter.db"), { readonly: true });
  const sampai = arg("--sampai");
  const asOfMs = sampai ?? Date.now();
  const mentah = db.prepare(`SELECT arm, ca, chain, pada, status, harga_masuk, harga_keluar, harga_terakhir, mc_sinyal, q_gagal, masuk_ts, keluar_ts, dinilai_sampai, alasan_status,
      q_masuk_pada, q_keluar_pada, dicatat_pada
    FROM dip_kertas WHERE status <> 'batal_bug' AND pada <= ?`).all(asOfMs) as Baris[];
  // mode AS-OF: bekukan keadaan per baris pada cutoff; mode cohort-terkini: keadaan DB sekarang
  const semua = sampai !== null ? mentah.map((r) => barisAsOf(r, sampai)).filter((r): r is Baris => r !== null) : mentah;
  const MODAL = 5;
  const nowS = Math.floor(asOfMs / 1000);
  const wib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
  // awal penerimaan data praregistrasi (default); --sejak menimpa untuk laporan eksploratif. Batas intake EKSPLISIT dari praregistrasi:
  // conv = 72 j penerimaan + 14 hari prospektif → 11 Okt, pematangan 7 hari → 18 Okt (D70-paper-beku §jadwal);
  // runner = 14 hari sinyal + 7 hari pematangan (runner-dip-24sep §Jadwal).
  const HARI = 86_400_000;
  const kelompok = [
    { nama: "conv (D70-paper-beku §VERSI 4)", mulai: Date.parse("2026-09-24T04:57:00+07:00"), intakeAkhir: Date.parse("2026-10-11T04:57:00+07:00"), arm: [["s50", "PRIMER"], ["d70", "eksploratif"], ["k15", "KONTROL"]], primer: "s50", kontrol: "k15" },
    { nama: "runner (runner-dip-24sep §PRAREGISTRASI)", mulai: Date.parse("2026-09-24T08:40:00+07:00"), intakeAkhir: Date.parse("2026-10-08T08:40:00+07:00"), arm: [["r80", "PRIMER"], ["r70", "sekunder"], ["rk", "KONTROL"]], primer: "r80", kontrol: "rk" },
  ];
  const rata = (x: number[]) => (x.length ? (x.reduce((p, q) => p + q, 0) / x.length) * 100 : NaN);
  console.log(`MODE ${sampai !== null ? `AS-OF ${wib(sampai)} WIB (status/exit/mark dibekukan pada cutoff)` : `COHORT-TERKINI (keadaan DB ${wib(asOfMs)} WIB)`}`);
  for (const g of kelompok) {
    const sejak = arg("--sejak") ?? g.mulai;
    const rows = semua.filter((r) => r.pada >= sejak && r.pada <= g.intakeAkhir);
    const label = labelLaporan(rows, asOfMs, g.intakeAkhir + 7 * HARI, nowS);
    console.log(`\n=== EVALUASI ${g.nama} · ${label === "AKHIR" ? "AKHIR" : "SEMENTARA (tidak boleh dipakai untuk keputusan)"} · sinyal ${wib(sejak)} – ${wib(g.intakeAkhir)} WIB (intake beku), matang ${wib(g.intakeAkhir + 7 * HARI)} WIB ===`);
    for (const [arm, peran] of g.arm) {
      const a = rows.filter((r) => r.arm === arm);
      const st: Record<string, number> = {}; for (const r of a) st[r.status] = (st[r.status] ?? 0) + 1;
      const hs = a.map((r) => hasilBaris(r, false, "praReg", nowS));
      const v = hs.filter((x): x is number => typeof x === "number");
      const vs = a.map((r) => hasilBaris(r, true, "praReg", nowS)).filter((x): x is number => typeof x === "number");
      const urut = [...v].sort((p, q) => p - q);
      const k = kurvaEkuitas(a, MODAL, "praReg", false, nowS);
      const ks = kurvaEkuitas(a, MODAL, "praReg", true, nowS);
      const kk = kurvaEkuitas(a, MODAL, "konservatif", true, nowS);
      console.log(`[${arm} · ${peran}] status ${JSON.stringify(st)}`);
      console.log(`  cakupan: ${teksCakupan(hitungCakupan(a, nowS))} (stale = mark > ${BATAS_MARK_SEGAR_DTK / 3600} j, tidak dirata)`);
      console.log(`  per posisi (eligible saja): n ${v.length} · rata ${rata(v).toFixed(1)} % · median ${urut.length ? (urut[urut.length >> 1]! * 100).toFixed(1) : "-"} % · tanpa terbaik ${rata(urut.slice(0, -1)).toFixed(1)} % · stres (unknown/stale = 0) ${rata(vs).toFixed(1)} %`);
      console.log(`  ekuitas (biaya Jupiter praregistrasi): terealisasi ${k.n} tutup PnL $${k.pnl.toFixed(2)} dd terealisasi $${k.ddMaks.toFixed(2)} · STRES endpoint PnL $${ks.pnl.toFixed(2)} (terbuka ${ks.nTerbuka} di endpoint $${ks.pnlTerbuka.toFixed(2)}) dd terealisasi+write-off $${ks.ddMaks.toFixed(2)} — dd mark-to-market TIDAK terukur (tanpa snapshot mark historis)`);
      console.log(`  sensitivitas biaya GMGN konservatif (model izin-buka rekening), stres: PnL $${kk.pnl.toFixed(2)} dd terealisasi+write-off $${kk.ddMaks.toFixed(2)} · rugi terburuk ${urut.length ? (urut[0]! * 100).toFixed(0) : "-"} % · quote jual gagal & belum tutup ${a.filter((r) => r.status !== "tutup" && (r.q_gagal ?? "").includes("jual")).length}`);
      for (const [nm, f] of [["MC ≥ $200k", (r: Baris) => (r.mc_sinyal ?? 0) >= 2e5], ["MC < $200k", (r: Baris) => (r.mc_sinyal ?? 0) < 2e5]] as const) {
        const sub = a.filter(f);
        const w = sub.map((r) => hasilBaris(r, false, "praReg", nowS)).filter((x): x is number => typeof x === "number");
        if (sub.length) console.log(`  subgroup ${nm}: n ${w.length} · rata ${rata(w).toFixed(1)} % · ${teksCakupan(hitungCakupan(sub, nowS))}`);
      }
    }
    const s = selisihPeluang(rows, g.primer, g.kontrol, nowS);
    const bs = bootstrapBlok([...s.perHari.values()]);
    console.log(`SELISIH PER PELUANG ${g.primer} − ${g.kontrol}: n ${s.nSah} peluang / ${s.perHari.size} hari · peluang ${teksCakupan(s.hitung)} (unknown/stale dipisah) · rata ${(bs.rata * 100).toFixed(1)} poin · interval bootstrap blok 90 % [${(bs.p5 * 100).toFixed(1)}; ${(bs.p95 * 100).toFixed(1)}]`);
  }
  console.log("\nInterval memuat 0 → 'belum konklusif'. Rekening per arm (kas/slot/stres) ada di /ujikertas.");
}

if (process.argv[1]?.includes("evaluasi-dip-kertas")) main();
