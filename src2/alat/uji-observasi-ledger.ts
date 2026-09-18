// UJI SINTETIS — SHADOW LEDGER OBSERVASI, METADATA PEMBEKUAN, DEPTH AS-OF, BUKTI WALLET AS-OF (18 Sep 2026).
//
// Tanpa jaringan, tanpa DB produksi (SQLite :memory: + migrasi 074/080 dibaca dari berkas). Yang dibuktikan di
// sini adalah KONTRAK, bukan pengulangan rumus:
//   1. Metadata pembekuan ambang lengkap (rationale/versi/waktu/universe/kasus desain ARGUS/OPTIMUS/MUSEBOOK),
//      idempoten, dan ambang yang bergeser diam-diam mendapat label `+drift`.
//   2. Depth AS-OF: kedalaman awal MASING-MASING periode, bukan depth terkini untuk keduanya; LP berubah besar
//      → TAK_SEBANDING; tanpa depth → UNKNOWN (bukan nol).
//   3. Shadow ledger: satu baris per kandidat (kartu hanya menandai, tidak menentukan), no_fill/unpriced tidak
//      pernah menghasilkan return, horizon yang belum lewat tetap `pending` (censoring), biaya diam terukur.
//   4. Bukti wallet as-of: retensi dominan konservatif, dan bukti yang baru ada SESUDAH keputusan tidak dipakai.
//
//   npx tsx src2/alat/uji-observasi-ledger.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import {
  ATURAN_BEKU, aturanAktif, catatAturanVersi, hashAturan, KASUS_DESAIN_DILIHAT, sesudahPembekuan, versiEfektif,
} from "../keputusan/aturanVersi.js";
import {
  bandingkanDepthAsOf, depthAsOf, periodeDenganDepth, responsPeriode, type PeriodeDepth, type TitikDepth,
} from "../keputusan/depthAsOf.js";
import {
  catatObservasi, coverageTindakLanjut, daftarTokenTindakLanjut, emberObservasi, jalankanExitShadow,
  matangkanObservasi, metrikAntrean, putuskanFill, raporObservasi,
  CADENCE_TINDAK_LANJUT_MENIT, HORIZON_BEKU, UKURAN_SHADOW_USD,
} from "../belajar/observasiLedger.js";
import { retensiDominan, studiKohortTs, zonaPadan } from "../belajar/tsBukti.js";
import { AMBANG_ENTRY_SW } from "../belajar/secondWave.js";
import { NILAI_AMBANG_ABSORPSI } from "../belajar/absorpsi.js";
import { KELUARGA, type NamaKomponen, type ZonaSupport } from "../keputusan/support.js";

const T0 = Date.UTC(2026, 8, 18, 0, 0, 0);
const M = 60_000, J = 3_600_000;
let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};
const dekat = (a: number | null, b: number, tol = 1e-6): boolean => a !== null && Math.abs(a - b) <= tol;

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 1. Metadata pembekuan ambang (Astra §1) ──");
{
  const aktif = ATURAN_BEKU.filter((a) => a.aktif);
  harap(aktif.length >= 4, `≥ 4 aturan aktif terdaftar`, `→ ${aktif.length}`);
  harap(aktif.every((a) => a.rationale.length > 40 && a.universe.length > 10 && a.kasusDesainDilihat.length > 0),
    "tiap aturan aktif punya rationale, universe, dan daftar kasus desain yang SUDAH dilihat");
  harap(aktif.every((a) => KASUS_DESAIN_DILIHAT.every((k) => a.kasusDesainDilihat.includes(k))),
    "ARGUS/OPTIMUS/MUSEBOOK diakui sebagai kasus desain yang sudah dilihat (bukan uji out-of-sample)");
  harap(aktif.every((a) => a.dibekukanPada > Date.UTC(2026, 8, 1) && a.dibekukanPada <= Date.now()),
    "waktu pembekuan masuk akal (sesudah 1 Sep 2026, tidak di masa depan)");

  // Registry TIDAK boleh menyimpang dari ambang yang benar-benar dipakai kode.
  const sw = aturanAktif("SW_ENTRY")!;
  harap(hashAturan(sw.nilai) === hashAturan({ ...AMBANG_ENTRY_SW }),
    "nilai beku SW-ENTRY-1 sama persis dengan AMBANG_ENTRY_SW di kode");
  const ab = aturanAktif("ABSORPSI")!;
  harap(hashAturan(ab.nilai) === hashAturan(NILAI_AMBANG_ABSORPSI),
    "nilai beku ABSORPSI-2 sama persis dengan AMBANG_ABSORPSI di kode", `→ ${JSON.stringify(ab.nilai)}`);

  harap(versiEfektif("SW_ENTRY") === "SW-ENTRY-1", "tanpa nilai kini, label versi = versi beku");
  harap(versiEfektif("SW_ENTRY", { ...AMBANG_ENTRY_SW }) === "SW-ENTRY-1", "nilai identik → tidak ada drift");
  harap(versiEfektif("SW_ENTRY", { ...AMBANG_ENTRY_SW, jualTurunMinPct: 20 }).startsWith("SW-ENTRY-1+drift:"),
    "ambang digeser diam-diam → label keputusan menjadi `+drift`, tidak menumpang versi beku");

  harap(!sesudahPembekuan("SW_ENTRY", sw.dibekukanPada - J) && sesudahPembekuan("SW_ENTRY", sw.dibekukanPada + J),
    "hasil SEBELUM pembekuan bukan evaluasi (hanya eksplorasi desain)");

  harap(ATURAN_BEKU.some((a) => a.nama === "ABSORPSI" && !a.aktif),
    "versi lama ABSORPSI-1 tetap terdaftar — hasil sebelum/sesudah tidak boleh disambung sebagai satu eksperimen");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 2. Depth AS-OF (Astra §4) ──");
{
  const deret: TitikDepth[] = [
    { ts: T0 - 60 * M, depthUsd: 100_000 },
    { ts: T0 - 30 * M, depthUsd: 85_000 },
    { ts: T0, depthUsd: 40_000 },
    { ts: T0 + 30 * M, depthUsd: 20_000 },
  ];
  harap(depthAsOf(deret, T0 - 45 * M) === 100_000, "depth as-of memakai titik TERAKHIR ≤ waktu, bukan yang sesudahnya");
  harap(depthAsOf(deret, T0 - 90 * M) === null, "sebelum titik pertama → UNKNOWN, bukan menebak dari masa depan");
  harap(depthAsOf(deret, T0) === 40_000, "tepat pada titik = nilai titik itu");

  const buat = (t0: number, t1: number, h0: number, h1: number, jual: number, beli: number): PeriodeDepth =>
    periodeDenganDepth(deret, { t0, t1, hargaAwal: h0, hargaAkhir: h1, jualUsd: jual, beliUsd: beli });

  // Depth turun 15 % antarperiode: masih SEBANDING, tetapi rasio berbeda dari cara lama (depth terkini untuk keduanya).
  const stabil: TitikDepth[] = [{ ts: T0 - 60 * M, depthUsd: 100_000 }, { ts: T0 - 30 * M, depthUsd: 85_000 }];
  const per = (t0: number, t1: number, h0: number, h1: number): PeriodeDepth =>
    periodeDenganDepth(stabil, { t0, t1, hargaAwal: h0, hargaAkhir: h1, jualUsd: 5_000, beliUsd: 1_000 });
  const sblm = per(T0 - 60 * M, T0 - 30 * M, 1.0, 0.95);
  const kini = per(T0 - 30 * M, T0, 0.95, 0.9025);
  const b = bandingkanDepthAsOf(kini, sblm);
  harap(b.status === "SEBANDING", "LP berubah 15 % → masih sebanding", `→ ${b.status} ${b.detail}`);
  harap(dekat(b.rasio, 0.85, 1e-3), "rasio memakai depth AWAL tiap periode (0,85), bukan depth terkini untuk keduanya (1,00)", `→ ${b.rasio}`);

  // LP berubah 50 % di tengah → TAK SEBANDING (rasio tetap dilaporkan, tidak boleh menjadi gerbang).
  const sblm2 = buat(T0 - 60 * M, T0 - 30 * M, 1.0, 0.95, 5_000, 1_000);
  const kini2 = buat(T0 - 30 * M, T0, 0.95, 0.9025, 5_000, 1_000);
  const b2 = bandingkanDepthAsOf(kini2, sblm2);
  harap(b2.status === "TAK_SEBANDING", "LP berubah > 25 % → dua periode ditandai TIDAK SEBANDING", `→ ${b2.status}`);
  harap(b2.rasio !== null && b2.lpUbahPct !== null && b2.lpUbahPct > 25,
    "rasio tetap DILAPORKAN, tetapi perubahan LP yang besar ikut dilaporkan dan status menahan vonis", `→ rasio ${b2.rasio}, LP ${b2.lpUbahPct}`);

  // Tanpa depth → UNKNOWN, bukan nol.
  const tanpa = periodeDenganDepth([], { t0: T0 - 30 * M, t1: T0, hargaAwal: 1, hargaAkhir: 0.9, jualUsd: 9_000, beliUsd: 0 });
  const r = responsPeriode(tanpa);
  harap(r.perPctDepth === null && r.unknown.some((u) => u.includes("depth")), "tanpa depth metrik UNKNOWN (bukan 0)", `→ ${r.unknown.join("; ")}`);
  harap(bandingkanDepthAsOf(tanpa, sblm).status === "UNKNOWN", "satu periode UNKNOWN → seluruh perbandingan UNKNOWN");

  // Tekanan searah terlalu kecil → penyebut tidak stabil.
  const kecil = periodeDenganDepth(stabil, { t0: T0 - 30 * M, t1: T0, hargaAwal: 1, hargaAkhir: 0.9, jualUsd: 100, beliUsd: 0 });
  harap(responsPeriode(kecil).perPctDepth === null, "tekanan jual di bawah ambang → respons tidak dihitung (penyebut tidak stabil)");

  // Beli bersamaan ikut dilaporkan (klaim kausal tidak boleh diambil dari tekanan jual saja).
  harap(b.kini.netUsd !== null && b.detail.includes("beli bersamaan"), "beli bersamaan dilaporkan bersama tekanan jual");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 3. Aturan fill & mesin exit shadow ──");
{
  harap(putuskanFill({ entryHarga: null, quotePada: T0, pemicuPada: T0 }).fill === "unpriced",
    "tanpa harga acuan → unpriced (return TIDAK TERUKUR, bukan transaksi gratis)");
  harap(putuskanFill({ entryHarga: 1, quotePada: T0 - 5 * M, pemicuPada: T0 }).fill === "no_fill",
    "harga acuan jauh lebih TUA dari pemicu → no_fill (quote basi)");
  harap(putuskanFill({ entryHarga: 1, quotePada: T0 + 5 * M, pemicuPada: T0 }).fill === "no_fill",
    "quote datang jauh SESUDAH pemicu → no_fill (TTL lewat)");
  const f = putuskanFill({ entryHarga: 1, quotePada: T0 + 30_000, pemicuPada: T0 });
  harap(f.fill === "fill" && f.latensiMs === 30_000, "quote dalam TTL → fill, latensi tercatat apa adanya");

  const deret = (h: number[], mulai = T0): Array<{ ts: number; harga: number }> => h.map((x, i) => ({ ts: mulai + i * M, harga: x }));

  // TP1 +30 % lalu trailing 25 % dari puncak.
  const a = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 1.1, 1.35, 1.5, 1.4, 1.1]), { invalidasiHarga: 0.8, horizonHabis: T0 + 10 * J, lengkap: false });
  harap(a.selesai && a.keluarAlasan.includes("trailing"), "TP1 lalu trailing 25 % dari puncak menutup posisi", `→ ${a.keluarAlasan}`);
  harap(a.netUsd !== null && a.netUsd > 0, "kaki TP1 + trailing memberi net positif pada kasus ini", `→ ${a.netUsd}`);
  harap(dekat(a.mfePct, 50, 1e-6) && dekat(a.maePct, 0, 1e-6), "MFE/MAE diagnostik dihitung dari harga masuk", `→ ${a.mfePct}/${a.maePct}`);

  // Biaya benar-benar ditagih: net selalu lebih kecil daripada hasil tanpa biaya.
  const kotor = 8 * (1.5 / 1.0) - 8;
  harap(a.netUsd !== null && a.netUsd < kotor, "fee + slip + biaya tetap mengurangi net (bukan hitungan kotor)");

  // Invalidasi butuh DUA bacaan berturut.
  const sekali = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 0.7, 1.0, 1.05]), { invalidasiHarga: 0.8, horizonHabis: T0 + 10 * J, lengkap: false });
  harap(!sekali.keluarAlasan.includes("invalidasi"), "satu bacaan di bawah invalidasi TIDAK menutup posisi", `→ ${sekali.keluarAlasan}`);
  const dua = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 0.7, 0.68, 1.2]), { invalidasiHarga: 0.8, horizonHabis: T0 + 10 * J, lengkap: false });
  harap(dua.keluarAlasan.includes("invalidasi") && dua.netUsd !== null && dua.netUsd < 0, "dua bacaan berturut di bawah invalidasi → keluar rugi");

  // Horizon belum lewat & tidak ada pemicu → PENDING (censoring), bukan kalah.
  const jalan = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 1.02, 1.05]), { invalidasiHarga: 0.8, horizonHabis: T0 + 10 * J, lengkap: false });
  harap(!jalan.selesai && jalan.keluarPada === null, "horizon belum lewat → belum selesai (pending), bukan hasil final", `→ ${jalan.keluarAlasan}`);
  const habis = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 1.02, 1.05]), { invalidasiHarga: 0.8, horizonHabis: T0 + 1 * M, lengkap: true });
  harap(habis.selesai && habis.keluarAlasan.includes("horizon"), "horizon lewat → ditutup pada aturan horizon beku");

  // Invalidasi baku dipakai ketika varian tidak punya invalidasi struktural.
  const baku = jalankanExitShadow("solana", 8, 1.0, deret([1.0, 0.7, 0.68]), { invalidasiHarga: null, horizonHabis: T0 + 10 * J, lengkap: true });
  harap(baku.keluarAlasan.includes("invalidasi"), "tanpa invalidasi struktural, entry − 25 % tetap menjadi batas (aturan beku)");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 4. Shadow ledger: satu baris per kandidat, kartu hanya menandai ──");
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const jalankanMigrasi = (db: Database.Database, file: string): void => {
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  const potong = sql.split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter((s) => s.length > 0);
  const nyata = potong.filter((s) => s.split("\n").some((b) => b.trim() && !b.trim().startsWith("--")));
  harap(potong.length === nyata.length, `migrasi ${file} tidak punya potongan yang isinya HANYA komentar (bot tidak gagal start)`,
    `→ ${potong.length} vs ${nyata.length}`);
  for (const s of nyata) db.prepare(s).run();
};

const db = new Database(":memory:");
jalankanMigrasi(db, "074_ts.sql");
jalankanMigrasi(db, "080_observasi_ledger.sql");
db.prepare("CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL)").run();

{
  const dasar = {
    aturan: "SW_ENTRY" as const, chain: "solana", tokenId: 1, symbol: "UJI", status: "observasi" as const,
    missingRequired: [] as string[], hilang: [] as never[], alasan: "uji",
    observedScore: 8, observedMax: 12, coverage: 0.9,
    entrySumber: "uji", quotePada: T0, pemicuPada: T0, alertDilihatPada: T0 - M,
    horizonJam: HORIZON_BEKU.SW, invalidasiHarga: 0.8, tp1Harga: 1.5, tp2Harga: 2, posisiDibuka: false,
  };
  const id1 = catatObservasi({ ...dasar, varian: "SW", pada: T0, ca: "CA1", entryHarga: 1.0, kartuDikirim: false }, db);
  const id2 = catatObservasi({ ...dasar, varian: "SW", pada: T0 + 5 * M, ca: "CA1", entryHarga: 1.0, kartuDikirim: true }, db);
  harap(id1 !== null && id1 === id2, "kandidat yang sama dalam satu ember = SATU baris (tidak membanjiri ledger)", `→ ${id1} vs ${id2}`);
  const row = db.prepare("SELECT kartu_dikirim, versi_aturan, fill, exit_aturan, no_fill_aturan, ukuran_usd, horizon_habis FROM observasi_ledger WHERE id = ?").get(id1!) as
    { kartu_dikirim: number; versi_aturan: string; fill: string; exit_aturan: string; no_fill_aturan: string; ukuran_usd: number; horizon_habis: number };
  harap(row.kartu_dikirim === 1, "kartu yang akhirnya dikirim MENANDAI baris yang sudah ada (kartu = subset ledger)");
  harap(row.versi_aturan === "SW-ENTRY-1", "tiap keputusan mencatat versi aturan beku", `→ ${row.versi_aturan}`);
  harap(row.fill === "fill" && row.ukuran_usd === UKURAN_SHADOW_USD && row.exit_aturan.includes("SHADOW-EXIT-1") && row.no_fill_aturan.length > 20,
    "entry reference, ukuran hipotetis, exit/horizon dan aturan no-fill ditulis SEBELUM hasil");
  harap(row.horizon_habis === T0 + HORIZON_BEKU.SW * J, "horizon beku dihitung dari waktu keputusan, bukan dari hasil");
  harap(emberObservasi(T0) !== emberObservasi(T0 + 7 * J), "ember dedup berpindah sesudah jendelanya lewat (kandidat lama tidak menutup yang baru)");

  // Token mati / tanpa harga → unpriced dan TIDAK PERNAH diberi net.
  catatObservasi({ ...dasar, varian: "MP", aturan: "MP", pada: T0, ca: "CA2", tokenId: 2, entryHarga: null, kartuDikirim: false }, db);
  // Kandidat yang TIDAK dikirim tetapi kemudian naik → "biaya diam".
  catatObservasi({ ...dasar, varian: "SW", pada: T0, ca: "CA3", tokenId: 3, entryHarga: 1.0, kartuDikirim: false }, db);
  // Kandidat yang horizonnya belum lewat → pending.
  catatObservasi({ ...dasar, varian: "AB", aturan: "ABSORPSI", pada: T0 + 20 * J, ca: "CA4", tokenId: 4, entryHarga: 1.0, quotePada: T0 + 20 * J, pemicuPada: T0 + 20 * J, kartuDikirim: false }, db);

  const isi = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)");
  for (let i = 0; i <= 30; i++) isi.run(1, T0 + i * M, 1.0 + i * 0.02);        // CA1 naik → TP1 kena
  for (let i = 0; i <= 30; i++) isi.run(3, T0 + i * M, 1.0 + i * 0.03);        // CA3 naik lebih kencang
  for (let i = 0; i <= 5; i++) isi.run(4, T0 + 20 * J + i * M, 1.0);           // CA4 masih berjalan

  const now = T0 + 30 * J;
  const m = matangkanObservasi(db, now);
  harap(m.dinilai === 4, "seluruh baris pending dinilai", `→ ${m.dinilai}`);
  const ca2 = db.prepare("SELECT maturity, net_usd FROM observasi_ledger WHERE ca = 'CA2'").get() as { maturity: string; net_usd: number | null };
  harap(ca2.maturity === "tak_terukur" && ca2.net_usd === null, "unpriced → tak_terukur dan TIDAK pernah diberi net", `→ ${JSON.stringify(ca2)}`);
  const ca1 = db.prepare("SELECT maturity, net_usd, mfe_pct FROM observasi_ledger WHERE ca = 'CA1'").get() as { maturity: string; net_usd: number | null; mfe_pct: number | null };
  harap(ca1.maturity === "selesai" && ca1.net_usd !== null, "baris fill dengan jalur harga → matang pada horizon beku", `→ ${JSON.stringify(ca1)}`);
  const ca4 = db.prepare("SELECT maturity, net_usd, mfe_pct FROM observasi_ledger WHERE ca = 'CA4'").get() as { maturity: string; net_usd: number | null; mfe_pct: number | null };
  harap(ca4.maturity === "pending" && ca4.net_usd === null && ca4.mfe_pct !== null,
    "horizon belum lewat → tetap pending (censoring), hanya MAE/MFE diagnostik yang disimpan", `→ ${JSON.stringify(ca4)}`);

  const r = raporObservasi(db, now, 30);
  harap(r.total.total === 4 && r.total.kandidatUnik === 4, "rapor memisahkan total baris dan kandidat unik", `→ ${r.total.total}/${r.total.kandidatUnik}`);
  harap(r.total.unpriced === 1 && r.total.fill === 3, "fill / no_fill / unpriced dipisah di rapor");
  harap(r.total.pending === 1 && r.total.takTerukur === 1 && r.total.selesai === 2, "maturity dilaporkan apa adanya");
  harap(r.total.diamNaik >= 1 && r.total.diamNetUsd > 0, "BIAYA DIAM terukur: kandidat yang tidak dikirim tetapi net positif", `→ ${r.total.diamNaik} / ${r.total.diamNetUsd}`);
  harap(r.hilang.harga === 1, "kehilangan harga dihitung dari kandidat yang memang tidak punya harga acuan", `→ ${r.hilang.harga}`);
  harap(r.baris.some((b) => b.varian === "SW") && r.baris.some((b) => b.varian === "MP"), "rapor dipecah per varian");

  // Baris TIDAK PERNAH dihapus, termasuk token mati.
  harap((db.prepare("SELECT COUNT(*) n FROM observasi_ledger").get() as { n: number }).n === 4,
    "token mati / missing tetap tinggal di ledger (tidak dihapus)");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 5. Metadata pembekuan ditulis ke aturan_versi (idempoten) ──");
{
  const n1 = catatAturanVersi(db, T0);
  const n2 = catatAturanVersi(db, T0 + M);
  const total = (db.prepare("SELECT COUNT(*) n FROM aturan_versi").get() as { n: number }).n;
  harap(n1 === ATURAN_BEKU.length && n2 === 0, "semua aturan tercatat sekali; panggilan kedua tidak menambah baris", `→ ${n1}/${n2}`);
  harap(total === ATURAN_BEKU.length, "satu baris per (nama, versi)", `→ ${total}`);
  const baris = db.prepare("SELECT rationale, universe, kasus_desain_dilihat, dibekukan_pada FROM aturan_versi WHERE nama = 'ABSORPSI' AND versi = 'ABSORPSI-2'").get() as
    { rationale: string; universe: string; kasus_desain_dilihat: string; dibekukan_pada: number };
  harap(baris.rationale.length > 40 && baris.universe.length > 10 && JSON.parse(baris.kasus_desain_dilihat).includes("ARGUS") && baris.dibekukan_pada > 0,
    "baris aturan memuat rationale, universe, kasus desain dan waktu pembekuan");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 6. Bukti wallet AS-OF & studi pendamping TS ──");
{
  harap(retensiDominan({ menambah: 2, keluar: 2 }) === "exited",
    "seri antara 'menambah' dan 'keluar' dimenangkan tanda NEGATIF (tie-break konservatif)");
  harap(retensiDominan({ menambah: 3, keluar: 1 }) === "added", "mayoritas menambah → added");
  harap(retensiDominan({ beliTeramati: 4 }) === "bought", "beli teramati tanpa bukti saldo = 'bought', BUKAN 'masih pegang'");
  harap(retensiDominan(undefined) === "unknown" && retensiDominan({}) === "unknown", "tanpa bukti apa pun → unknown (bukan 0 yang menghukum)");

  const zona = (tengah: number): ZonaSupport => {
    const komponen: NamaKomponen[] = ["swingLow", "volumeNode"];
    return {
      lo: tengah * 0.99, hi: tengah * 1.01, tengah, skor: 60, valid: true, komponen,
      keluarga: [...new Set(komponen.map((k) => KELUARGA[k]))],
      bukti: [], jarakPct: 0, ujiSelesai: 0, respons: [], tsKonfirmasi: T0, invalidasi: tengah * 0.95,
      tsDibuat: T0 - M, tsBukti: [T0 - M, T0],
    };
  };
  harap(zonaPadan([zona(1.0), zona(2.0)], 1.02)?.tengah === 1.0, "zona tersimpan dipadankan dengan zona hasil hitung ulang (≤ 5 %)");
  harap(zonaPadan([zona(2.0)], 1.0) === null, "zona yang jauh berbeda TIDAK dipadankan (lebih baik UNKNOWN daripada salah padan)");

  // Studi pendamping: bukti yang baru ada SESUDAH keputusan tidak boleh dipakai.
  const dasar = {
    varian: "TS" as const, aturan: "TS" as const, chain: "solana", symbol: "T", missingRequired: [] as string[],
    hilang: [] as never[], alasan: "uji", status: "observasi" as const, observedScore: null, observedMax: null, coverage: null,
    entrySumber: "uji", horizonJam: HORIZON_BEKU.TS, invalidasiHarga: 0.8, tp1Harga: null, tp2Harga: null,
    kartuDikirim: false, posisiDibuka: false, alertDilihatPada: null,
  };
  catatObservasi({ ...dasar, pada: T0, ca: "TSA", tokenId: 11, entryHarga: 1, quotePada: T0, pemicuPada: T0 }, db);
  catatObservasi({ ...dasar, pada: T0, ca: "TSB", tokenId: 12, entryHarga: 1, quotePada: T0, pemicuPada: T0 }, db);
  catatObservasi({ ...dasar, pada: T0, ca: "TSC", tokenId: 13, entryHarga: 1, quotePada: T0, pemicuPada: T0 }, db);
  const tulisBukti = db.prepare(
    `INSERT INTO ts_wallet_bukti (pada, kandidat_id, token_id, chain, ca, reputasi, dukungan_aktif, retensi, independen, unknown, sumber, versi_aturan)
     VALUES (?, ?, ?, 'solana', ?, ?, ?, ?, ?, ?, 'uji', 'TS-2')`,
  );
  tulisBukti.run(T0 - 5 * M, 101, 11, "TSA", 70, 55, "added", 4, 0);       // ada konfirmasi cohort, as-of sebelum keputusan
  tulisBukti.run(T0 - 5 * M, 102, 12, "TSB", 70, 40, "exited", 3, 0);      // cohort sudah keluar
  tulisBukti.run(T0 + 60 * M, 103, 13, "TSC", 90, 90, "added", 9, 0);      // bukti BARU ADA SESUDAH keputusan
  const s = studiKohortTs(db, T0 + 30 * J, 30);
  harap(s.ada && s.dengan.n === 1 && s.tanpa.n === 1 && s.takDiketahui.n === 1,
    "kandidat dibelah: ada konfirmasi cohort / tanpa / UNKNOWN", `→ ${s.dengan.n}/${s.tanpa.n}/${s.takDiketahui.n}`);
  harap(s.takDiketahui.n === 1, "bukti wallet yang baru muncul SESUDAH keputusan tidak dipakai (as-of ditegakkan)");
  harap(s.dengan.fill + s.tanpa.fill + s.takDiketahui.fill === 3, "lengan analitik memakai kandidat & entry yang SAMA (bukan lengan aktif baru)");
  harap(s.versi.startsWith("TS-KOHORT-"), "studi pendamping punya versi sendiri (aturan eksekusi berubah = versi baru)");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// 6. ANTREAN ADIL TINDAK LANJUT (Astra `astra/jawaban/STATUS-20260918-2.md` §"Yang terlewat").
//
// Cacat yang diuji: `ORDER BY horizon_habis LIMIT 60` memilih 60 token yang SAMA setiap tick, sehingga token
// ke-61 dan seterusnya tidak pernah dipotret sekali pun sampai horizonnya habis. "P = 1" hanya berarti semua
// MASUK ANTREAN — bukan semua DIOBSERVASI. Di sini 200 token pending dijalankan beberapa tick dan SETIAP
// token wajib mendapat giliran dalam budget cadence.
console.log("── 6. Antrean adil tindak lanjut (> 60 token, beberapa tick) ──");
{
  const dbA = new Database(":memory:");
  jalankanMigrasi(dbA, "074_ts.sql");
  jalankanMigrasi(dbA, "080_observasi_ledger.sql");
  dbA.prepare("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)").run();
  dbA.prepare("ALTER TABLE observasi_ledger ADD COLUMN sampling_p REAL").run();
  dbA.prepare("ALTER TABLE observasi_ledger ADD COLUMN sampling_diikuti INTEGER NOT NULL DEFAULT 1").run();
  // DDL antrean diambil dari BERKAS MIGRASI 089 yang sesungguhnya (statement lain di berkas itu menyentuh
  // tabel yang tidak ada di DB uji ini) — jadi yang diuji benar-benar skema produksi, bukan salinan.
  {
    const sql = fs.readFileSync(path.join(dir, "092_guard_papan_antrean.sql"), "utf8");
    const potong = sql.split(/;\s*(?:\r?\n|$)/).map((s) => s.trim())
      .filter((s) => s.length > 0 && s.includes("tindak_lanjut_antre") && /^(CREATE|create)/m.test(s.split("\n").find((b) => b.trim() && !b.trim().startsWith("--")) ?? ""));
    harap(potong.length === 3, "DDL antrean (1 tabel + 2 indeks) terbaca dari migrasi 092", `→ ${potong.length}`);
    for (const s of potong) dbA.prepare(s).run();
  }

  const N_TOKEN = 200, BUDGET = 60, TICK = 60_000;
  const isi = dbA.prepare(
    `INSERT INTO observasi_ledger (kunci, pada, varian, chain, ca, token_id, versi_aturan, status, alasan,
       ukuran_usd, exit_aturan, horizon_jam, horizon_habis, fee_pct, fee_tetap, no_fill_aturan, fill, maturity)
     VALUES (?, ?, 'BG', 'solana', ?, ?, 'UJI-1', 'ditolak', 'uji antrean', 8, 'x', 6, ?, 0.01, 0.1, 'x', 'fill', 'pending')`,
  );
  for (let i = 1; i <= N_TOKEN; i++) isi.run(`k${i}`, T0, `CA${i}`, i, T0 + 6 * J);

  // Tick berjalan tiap 60 dtk dengan budget 60 token — 200 token butuh 4 tick untuk satu putaran penuh.
  const dilayani = new Map<number, number[]>();
  const tickKe: number[][] = [];
  for (let t = 0; t < 4; t++) {
    const now = T0 + t * TICK;
    const batch = daftarTokenTindakLanjut(dbA, now, BUDGET);
    tickKe.push(batch);
    for (const id of batch) dilayani.set(id, [...(dilayani.get(id) ?? []), now]);
  }
  harap(tickKe.slice(0, 3).every((b) => b.length === BUDGET), "tiap tick memakai budget penuh selama antrean masih panjang",
    `→ ${tickKe.map((b) => b.length).join("/")}`);
  harap(tickKe[3]!.length === N_TOKEN - 3 * BUDGET, "tick terakhir hanya melayani SISA antrean, tidak mengulang yang sudah dapat giliran",
    `→ ${tickKe[3]!.length}`);
  harap(dilayani.size === N_TOKEN, "SEMUA 200 token mendapat giliran dalam 4 tick (tidak ada yang terlantar)",
    `→ ${dilayani.size}`);
  harap([...dilayani.values()].every((v) => v.length === 1), "tidak ada token yang dilayani dua kali sebelum cadence-nya habis");
  // Inti cacat lama: dengan `ORDER BY horizon_habis LIMIT 60` batch kedua akan SAMA PERSIS dengan batch pertama.
  harap(tickKe[1]!.every((id) => !tickKe[0]!.includes(id)), "batch kedua TIDAK mengulang batch pertama (cursor adil, bukan LIMIT statis)");

  // Sesudah cadence lewat, token pertama kembali jatuh tempo — antrean berputar, bukan berhenti.
  const putaranDua = daftarTokenTindakLanjut(dbA, T0 + (CADENCE_TINDAK_LANJUT_MENIT + 1) * 60_000, BUDGET);
  harap(putaranDua.length === BUDGET && putaranDua.every((id) => tickKe[0]!.includes(id)),
    "sesudah cadence lewat, putaran berikutnya dimulai dari token yang paling lama tidak dilayani",
    `→ ${putaranDua.length}`);

  const m = metrikAntrean(dbA);
  harap(m.dilayani === N_TOKEN + BUDGET, "served dicatat apa adanya", `→ ${m.dilayani}`);
  harap(m.diminta >= m.dilayani, "requested ≥ served (yang tidak kebagian budget tetap tercatat sebagai permintaan)",
    `→ ${m.diminta} vs ${m.dilayani}`);
  harap(m.telat === 0, "tidak ada yang telat ketika kapasitas mencukupi", `→ ${m.telat}`);

  // COVERAGE ≠ sampling_diikuti = 1. Semua baris di sini punya sampling_diikuti = 1, tetapi dengan budget yang
  // terlalu kecil sebagian token habis horizonnya TANPA pernah dipotret — itulah yang harus terbaca.
  const dbB = new Database(":memory:");
  jalankanMigrasi(dbB, "074_ts.sql");
  jalankanMigrasi(dbB, "080_observasi_ledger.sql");
  dbB.prepare("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)").run();
  dbB.prepare("ALTER TABLE observasi_ledger ADD COLUMN sampling_diikuti INTEGER NOT NULL DEFAULT 1").run();
  for (const s of fs.readFileSync(path.join(dir, "092_guard_papan_antrean.sql"), "utf8")
    .split(/;\s*(?:\r?\n|$)/).map((x) => x.trim())
    .filter((x) => x.includes("tindak_lanjut_antre") && /^(CREATE|create)/m.test(x.split("\n").find((b) => b.trim() && !b.trim().startsWith("--")) ?? ""))) dbB.prepare(s).run();
  const isiB = dbB.prepare(
    `INSERT INTO observasi_ledger (kunci, pada, varian, chain, ca, token_id, versi_aturan, status, alasan,
       ukuran_usd, exit_aturan, horizon_jam, horizon_habis, fee_pct, fee_tetap, no_fill_aturan, fill, maturity)
     VALUES (?, ?, 'BG', 'solana', ?, ?, 'UJI-1', 'ditolak', 'uji coverage', 8, 'x', 1, ?, 0.01, 0.1, 'x', 'fill', 'pending')`,
  );
  for (let i = 1; i <= 50; i++) isiB.run(`b${i}`, T0, `CB${i}`, i, T0 + 30 * M);
  daftarTokenTindakLanjut(dbB, T0, 5);                     // budget 5 dari 50 token
  daftarTokenTindakLanjut(dbB, T0 + TICK, 5);
  daftarTokenTindakLanjut(dbB, T0 + 31 * M, 5);            // horizon sudah lewat → sisanya dihitung GAGAL
  const mB = metrikAntrean(dbB);
  harap(mB.gagal === 40 && mB.selesai === 10,
    "token yang horizonnya habis TANPA pernah dipotret dihitung `gagal`, bukan dianggap ter-cover",
    `→ gagal ${mB.gagal}, selesai ${mB.selesai}`);
  const cov = coverageTindakLanjut(mB);
  harap(cov !== null && Math.abs(cov - 0.2) < 1e-9,
    "coverage = pangsa token yang BENAR-BENAR dilayani (0,2), BUKAN sampling_diikuti = 1 (yang tetap 100 %)",
    `→ ${cov}`);
  harap((dbB.prepare("SELECT COUNT(*) n FROM observasi_ledger WHERE sampling_diikuti = 1").get() as { n: number }).n === 50,
    "seluruh 50 baris tetap sampling_diikuti = 1 — itu sebabnya angka itu tidak boleh dilaporkan sebagai coverage");
}

console.log(`\n${gagal === 0 ? "✅ SEMUA LULUS" : "❌ ADA YANG GAGAL"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
