// EVALUASI PRASPESIFIKASI paper dip_kertas (ditulis 24 Sep 2026, SEBELUM data prospektif; arahan Astra).
//   conv_s50 (PRIMER) / d70 (eksploratif) / k15 (KONTROL) — docs/riset/D70-paper-beku.md §VERSI 4, dinilai 18 Okt 2026
//   runner r80 (PRIMER) / r70 (sekunder) / rk (KONTROL)  — docs/riset/runner-dip-24sep.md §PRAREGISTRASI
// Jalankan di akhir periode atau kapan saja untuk laporan sementara (label "SEMENTARA").
//   npx tsx src2/alat/evaluasi-dip-kertas.ts [--sejak <ms>] [--sampai <ms>]
// Endpoint PRIMER: PnL bersih rekening arm primer + drawdown, dan selisih primer − kontrol per PELUANG yang sama. Biaya endpoint = model
// PRAREGISTRASI (quote Jupiter −1,25 %/leg − $0,002/tx, kontrakPaper.bersihPraReg); baris SENSITIVITAS memakai kontrakPaper.bersihPaper
// (biaya GMGN konservatif = model yang dipakai rekening untuk izin buka, sesuai D70 §rekening). Default periode = awal penerimaan data
// praregistrasi (conv v4 24 Sep 04:57, runner 08:40 WIB); data v2/v3 tidak dicampur. KONTRAK v2 (Astra 24 Sep 08:40): arm yang tidak
// berposisi pada peluang itu = idle 0; arm yang berposisi tetapi nilainya tidak diketahui = UNKNOWN, dipisah dari pembanding (bukan 0,
// bukan mark lilin). Semua status dilaporkan. Ketidakpastian: bootstrap blok per HARI sinyal.
import Database from "better-sqlite3";
import path from "node:path";
import { bersihPaper, bersihPraReg } from "../belajar/kontrakPaper.js";

/** Satuan: pada ms; masuk_ts, keluar_ts (keputusan keluar), dinilai_sampai dalam DETIK (sesuai mesin dip_kertas). */
export type Baris = { arm: string; ca: string; chain: string | null; pada: number; status: string; harga_masuk: number | null; harga_keluar: number | null; harga_terakhir: number | null;
  mc_sinyal: number | null; q_gagal: string | null; masuk_ts: number | null; keluar_ts: number | null; dinilai_sampai: number | null; alasan_status: string | null };

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : null; };
const BERPOSISI = ["aktif", "tutup", "belum_selesai"];

export type Model = "praReg" | "konservatif";
const BERSIH: Record<Model, (x: number, chain: string) => number> = { praReg: (x) => bersihPraReg(x), konservatif: (x, ch) => bersihPaper(x, ch) };
/** Basi = sama dengan rekeningD: keluar sudah diputuskan tanpa quote jual, tanpa mark, atau mark > 6 jam. */
export const basiDip = (b: Baris, nowS: number): boolean => b.keluar_ts !== null || b.harga_terakhir === null || b.dinilai_sampai === null || nowS - b.dinilai_sampai > 6 * 3600;

/** Hasil bersih per 1 modal (kontrak v2). "idle" = tidak berposisi (pantau/kedaluwarsa/tidak_terisi/dikecualikan); "unknown" = berposisi
 *  tetapi nilainya tidak diketahui: keluar sudah diputuskan tanpa quote jual (termasuk belum_selesai) atau tanpa mark — BUKAN mark lilin
 *  (tinjauan 24 Sep: lilin 1,6× + quote jual gagal tidak boleh dihitung sebagai TP). `stres`: posisi basi dinilai 0 (rugi penuh, bukan penjualan). */
export function hasilBaris(b: Baris, stres: boolean, model: Model = "praReg", nowS = Math.floor(Date.now() / 1000)): number | "idle" | "unknown" {
  if (!b.harga_masuk || !BERPOSISI.includes(b.status)) return "idle";
  let x: number | null;
  if (b.status === "tutup" && b.harga_keluar !== null) x = b.harga_keluar / b.harga_masuk;
  else if (stres && basiDip(b, nowS)) x = 0;
  else if (b.keluar_ts !== null || b.status === "belum_selesai" || !b.harga_terakhir) x = null;
  else x = b.harga_terakhir / b.harga_masuk;
  if (x === null) return "unknown";
  return BERSIH[model](x, b.chain ?? "solana") - 1;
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

/** Kurva ekuitas ($). `stres` = SEMUA posisi: tutup pada waktu keluar, basi/belum terselesaikan dinilai 0 pada waktu keputusan keluar
 *  (atau masuk), terbuka segar pada mark di akhir. Tanpa `stres` = hanya posisi tutup (terealisasi). PnL akhir & drawdown maksimum. */
export function kurvaEkuitas(rows: Baris[], modal: number, model: Model = "praReg", stres = false, nowS = Math.floor(Date.now() / 1000)): { pnl: number; ddMaks: number; n: number } {
  const ev: Array<{ t: number; v: number }> = [];
  for (const r of rows) {
    if (!r.harga_masuk || !BERPOSISI.includes(r.status)) continue;
    const tutup = r.status === "tutup" && r.harga_keluar !== null;
    if (!tutup && !stres) continue;
    const h = hasilBaris(r, true, model, nowS);
    if (typeof h !== "number") continue;
    const t = tutup || basiDip(r, nowS) ? (r.keluar_ts ?? r.masuk_ts ?? 0) : Number.MAX_SAFE_INTEGER;
    ev.push({ t, v: h * modal });
  }
  ev.sort((a, b) => a.t - b.t);
  let eq = 0, puncak = 0, dd = 0;
  for (const e of ev) { eq += e.v; puncak = Math.max(puncak, eq); dd = Math.max(dd, puncak - eq); }
  return { pnl: eq, ddMaks: dd, n: ev.length };
}

/** Selisih per PELUANG (CA) primer − kontrol. idle = 0; UNKNOWN di salah satu arm → peluang dipisah. */
export function selisihPeluang(rows: Baris[], primer: string, kontrol: string, nowS = Math.floor(Date.now() / 1000)): { perHari: Map<string, number[]>; nSah: number; nUnknown: number } {
  const perCa = new Map<string, { hari: string; p: number | "idle" | "unknown"; k: number | "idle" | "unknown" }>();
  for (const r of rows) {
    if (r.arm !== primer && r.arm !== kontrol) continue;
    const e = perCa.get(r.ca) ?? { hari: new Date(r.pada + 7 * 3600_000).toISOString().slice(0, 10), p: "idle" as const, k: "idle" as const };
    e[r.arm === primer ? "p" : "k"] = hasilBaris(r, false, "praReg", nowS);
    perCa.set(r.ca, e);
  }
  const perHari = new Map<string, number[]>();
  let nSah = 0, nUnknown = 0;
  for (const v of perCa.values()) {
    if (v.p === "unknown" || v.k === "unknown") { nUnknown++; continue; }
    nSah++;
    (perHari.get(v.hari) ?? perHari.set(v.hari, []).get(v.hari)!).push((v.p === "idle" ? 0 : v.p) - (v.k === "idle" ? 0 : v.k));
  }
  return { perHari, nSah, nUnknown };
}

function main(): void {
  const db = new Database(path.join(process.cwd(), "data", "hunter.db"), { readonly: true });
  const sampai = arg("--sampai") ?? Date.now();
  const semua = db.prepare(`SELECT arm, ca, chain, pada, status, harga_masuk, harga_keluar, harga_terakhir, mc_sinyal, q_gagal, masuk_ts, keluar_ts, dinilai_sampai, alasan_status
    FROM dip_kertas WHERE status <> 'batal_bug' AND pada <= ?`).all(sampai) as Baris[];
  const MODAL = 5;
  const nowS = Math.floor(Date.now() / 1000);
  // awal penerimaan data praregistrasi (default); --sejak menimpa untuk laporan eksploratif
  const kelompok = [
    { nama: "conv (D70-paper-beku §VERSI 4)", mulai: Date.parse("2026-09-24T04:57:00+07:00"), akhir: "2026-10-18T00:00:00+07:00", arm: [["s50", "PRIMER"], ["d70", "eksploratif"], ["k15", "KONTROL"]], primer: "s50", kontrol: "k15" },
    { nama: "runner (runner-dip-24sep §PRAREGISTRASI)", mulai: Date.parse("2026-09-24T08:40:00+07:00"), akhir: null, arm: [["r80", "PRIMER"], ["r70", "sekunder"], ["rk", "KONTROL"]], primer: "r80", kontrol: "rk" },
  ];
  const rata = (x: number[]) => (x.length ? (x.reduce((p, q) => p + q, 0) / x.length) * 100 : NaN);
  for (const g of kelompok) {
    const sejak = arg("--sejak") ?? g.mulai;
    const rows = semua.filter((r) => r.pada >= sejak);
    const selesai = g.akhir ? Date.now() > Date.parse(g.akhir) : false;
    console.log(`\n=== EVALUASI ${g.nama} · ${selesai ? "AKHIR" : "SEMENTARA (tidak boleh dipakai untuk keputusan)"} · sinyal sejak ${new Date(sejak + 7 * 3_600_000).toISOString().slice(0, 16)} WIB ===`);
    for (const [arm, peran] of g.arm) {
      const a = rows.filter((r) => r.arm === arm);
      const st: Record<string, number> = {}; for (const r of a) st[r.status] = (st[r.status] ?? 0) + 1;
      const hs = a.map((r) => hasilBaris(r, false, "praReg", nowS));
      const v = hs.filter((x): x is number => typeof x === "number");
      const vs = a.map((r) => hasilBaris(r, true, "praReg", nowS)).filter((x): x is number => typeof x === "number");
      const urut = [...v].sort((p, q) => p - q);
      const k = kurvaEkuitas(a, MODAL);
      const ks = kurvaEkuitas(a, MODAL, "praReg", true, nowS);
      const kk = kurvaEkuitas(a, MODAL, "konservatif", true, nowS);
      console.log(`[${arm} · ${peran}] status ${JSON.stringify(st)}`);
      console.log(`  per posisi: n ${v.length} (+${hs.filter((x) => x === "unknown").length} UNKNOWN) · rata ${rata(v).toFixed(1)} % · median ${urut.length ? (urut[urut.length >> 1]! * 100).toFixed(1) : "-"} % · tanpa terbaik ${rata(urut.slice(0, -1)).toFixed(1)} % · stres ${rata(vs).toFixed(1)} %`);
      console.log(`  ekuitas (biaya Jupiter praregistrasi): terealisasi ${k.n} tutup PnL $${k.pnl.toFixed(2)} dd $${k.ddMaks.toFixed(2)} · STRES semua posisi (belum terselesaikan = 0) PnL $${ks.pnl.toFixed(2)} dd $${ks.ddMaks.toFixed(2)}`);
      console.log(`  sensitivitas biaya GMGN konservatif (model izin-buka rekening), stres: PnL $${kk.pnl.toFixed(2)} dd $${kk.ddMaks.toFixed(2)} · rugi terburuk ${urut.length ? (urut[0]! * 100).toFixed(0) : "-"} % · quote jual gagal & belum tutup ${a.filter((r) => r.status !== "tutup" && (r.q_gagal ?? "").includes("jual")).length}`);
      for (const [nm, f] of [["MC ≥ $200k", (r: Baris) => (r.mc_sinyal ?? 0) >= 2e5], ["MC < $200k", (r: Baris) => (r.mc_sinyal ?? 0) < 2e5]] as const) {
        const w = a.filter(f).map((r) => hasilBaris(r, false, "praReg", nowS)).filter((x): x is number => typeof x === "number");
        if (w.length) console.log(`  subgroup ${nm}: n ${w.length} · rata ${rata(w).toFixed(1)} %`);
      }
    }
    const s = selisihPeluang(rows, g.primer, g.kontrol, nowS);
    const bs = bootstrapBlok([...s.perHari.values()]);
    console.log(`SELISIH PER PELUANG ${g.primer} − ${g.kontrol}: n ${s.nSah} peluang / ${s.perHari.size} hari (UNKNOWN dipisah: ${s.nUnknown}) · rata ${(bs.rata * 100).toFixed(1)} poin · interval bootstrap blok 90 % [${(bs.p5 * 100).toFixed(1)}; ${(bs.p95 * 100).toFixed(1)}]`);
  }
  console.log("\nInterval memuat 0 → 'belum konklusif'. Rekening per arm (kas/slot/stres) ada di /ujikertas.");
}

if (process.argv[1]?.includes("evaluasi-dip-kertas")) main();
