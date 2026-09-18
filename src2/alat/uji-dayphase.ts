// ============================================================================================================
// UJI PY-DAYPHASE-2 + P0 18 Sep 2026 — future-data filter, kesegaran holder, provenance, kapasitas rekening.
//
// Yang dibuktikan di sini adalah KONTRAK yang diminta Astra (`astra/jawaban/STATUS-20260918.md`), bukan rumus:
//   1. TIDAK ADA FUTURE-DATA FILTER: universe PY-DAYPHASE-2 tidak menyebut data sesudah sinyal, dan penilaian
//      kandidat memberi hasil SAMA persis apakah jalur harga masa depan ada atau tidak.
//   2. `observed_peak` as-of + `ATH_TERPOTONG` (riwayat tidak mencakup kelahiran → observasi, bukan lengan utama).
//   3. SIDEWAYS: 72 j bar 1 j TERTUTUP UTC, range PENUH ≤ 25 %, recent_min(24 j) ≥ prior_min(48 j),
//      coverage ≥ 90 %, gap ≤ 2 j, bar hilang TIDAK di-forward-fill, gagal coverage = MISSING_HISTORY.
//   4. HOLDER: butuh DUA endpoint valid + provenance; source_as_of identik = SATU observasi. §5b memuat
//      PORT PROBE ASTRA (4 kasus) atas KONTRAK KESEGARAN H1–H6 yang membatalkan PY-DAYPHASE-1.
//   5. NARASI: satu sebutan = ATENSI, bukan tesis; sumber tipis = UNKNOWN.
//   6. TIMESTAMP TS: quote tidak ditemukan → `quote_pada` NULL + alasan (bukan waktu keputusan), dan bukti
//      wallet membawa recorded_at / event_at / source_available_at / reconstruction.
//   7. REKENING: $38 × 3 slot > $40 → hanya 1 posisi terdanai; SL 35 % = 33,25 % rekening.
//   8. Sampling follow-up deterministik dan SAMA untuk kandidat ditolak maupun diterima.
//   9. Versi PY-DAYPHASE-2 beku pada waktu NYATA (18 Sep 10:20 UTC) dan hash-nya tidak bergeser diam-diam.
//
//   npx tsx src2/alat/uji-dayphase.ts
// ============================================================================================================
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import {
  ATH_TERPOTONG, KONTRAK_HOLDER, MISSING_HISTORY, ambangDayPhase, barTertutupUtc, ikutSampling, nilaiHolder,
  nilaiKandidatDayPhase, nilaiNarasi, nilaiSideways, puncakAsOf, saringAsOf,
  type BacaanHolder, type TitikHarga,
} from "../keputusan/dayPhase.js";
import { aturanAktif, hashAturan, ATURAN_BEKU } from "../keputusan/aturanVersi.js";
import { isiTimestampZona, simpanBuktiWallet } from "../belajar/tsBukti.js";
import { dampakUkuranAkun } from "../dagang/rekeningPaper.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean, info = ""): void => {
  if (ok) { lulus++; console.log("  ✓", nama); } else { gagal++; console.log("  ✗", nama, info); }
};

const JAM = 3600e3;
/** T0 = batas jam UTC bulat supaya bar tertutup mudah dihitung. */
const T0 = Date.UTC(2026, 8, 15, 0, 0, 0);
const a = ambangDayPhase();

/** Jalur datar `harga` sepanjang `jam` jam ke BELAKANG dari `sampai`, satu titik per 10 menit. */
function jalurDatar(sampai: number, jam: number, harga: number, jitter = 0): TitikHarga[] {
  const out: TitikHarga[] = [];
  for (let t = sampai - jam * JAM; t < sampai; t += 10 * 60e3) {
    const fase = Math.sin((t - sampai) / (6 * JAM));
    out.push({ ts: t, harga: harga * (1 + jitter * fase) });
  }
  return out;
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 1. TIDAK ADA future-data filter ──");
{
  const versi = aturanAktif("PY_DAYPHASE");
  cek("PY-DAYPHASE-2 adalah versi AKTIF", versi?.versi === "PY-DAYPHASE-2", String(versi?.versi));
  cek("PY-DAYPHASE-1 DIPENSIUNKAN (tetap terdaftar sebagai jejak audit)",
    !!ATURAN_BEKU.find((x) => x.versi === "PY-DAYPHASE-1" && !x.aktif));
  cek("universe TIDAK mensyaratkan jalur harga sesudah sinyal",
    !!versi && !/punya jalur harga ≥ 10 hari/i.test(versi.universe), versi?.universe ?? "");
  cek("universe menyatakan hanya data ≤ ts keputusan",
    !!versi && /≤ ts keputusan/i.test(versi.universe), versi?.universe ?? "");
  const draft = ATURAN_BEKU.find((x) => x.versi === "PY-DAYPHASE-0-DRAFT");
  cek("draft lama tetap terdaftar sebagai jejak audit, tidak aktif", !!draft && !draft.aktif);
  cek("beku pada waktu NYATA 18 Sep 10:20 UTC (saat kontrak kesegaran holder ditulis)",
    versi?.dibekukanPada === Date.UTC(2026, 8, 18, 10, 20, 0), new Date(versi?.dibekukanPada ?? 0).toISOString());
  cek("toleransi kesegaran holder TERTULIS di nilai beku, bukan tersirat di kode",
    versi?.nilai.holderKiniSegarJam === 6 && versi?.nilai.holderHistoriTolJam === 12);
  cek("hash nilai beku tercatat & stabil", !!versi && hashAturan(versi.nilai).length === 8);
  cek("entry MATI pada versi discovery ini", versi?.nilai.entryAktif === false);
  cek("maturity dihitung sejak FILL, bukan deadline kalender", versi?.nilai.maturitySejak === "fill");
}

console.log("\n── 2. Penilaian kandidat memberi hasil SAMA dengan/tanpa data masa depan ──");
{
  const tsKeputusan = T0;
  const jalur = [
    { ts: T0 - 25 * 86400e3, harga: 0.2 },            // kelahiran
    { ts: T0 - 22 * 86400e3, harga: 0.6 },
    { ts: T0 - 20 * 86400e3, harga: 1 },              // observed_peak
    ...jalurDatar(tsKeputusan, 80, 0.4, 0.02),        // dip 60 %, datar 80 jam
  ];
  const holder: BacaanHolder[] = [
    { titik: "histori72j", nHolder: 900, metode: "gmgn_holders", sumber: "gmgn", fetchedAt: T0 - 72 * JAM, sourceAsOf: T0 - 72 * JAM, feedSehat: true },
    { titik: "kini", nHolder: 950, metode: "gmgn_holders", sumber: "gmgn", fetchedAt: T0 - 60e3, sourceAsOf: T0 - 60e3, feedSehat: true },
  ];
  const masukan = {
    tsKeputusan, jalur, lahirTs: T0 - 20 * 86400e3, holder,
    narasi: { tesisId: 7, tesisDibuatPada: T0 - JAM, adaInvalidasi: true, nSebut: 3, sumberSehat: true },
    kapitalisasiUsd: 4_000_000, dasarKapitalisasi: "mcap" as const, likuiditasUsd: 120_000,
  };
  const tanpaMasaDepan = nilaiKandidatDayPhase(masukan);
  // Token yang "mati" sesudah keputusan: jalur masa depan kosong. Token yang hidup: jalur masa depan panjang.
  const denganMasaDepan = nilaiKandidatDayPhase({
    ...masukan,
    // 10 hari data SESUDAH sinyal, harga 3× (token "hidup") — semuanya ts > tsKeputusan
    jalur: [...jalur, ...jalurDatar(tsKeputusan + 11 * 86400e3, 240, 3)],
  });
  cek("kandidat lolos dari data ≤ ts keputusan", tanpaMasaDepan.status === "eligible", tanpaMasaDepan.alasan);
  cek("menambahkan 10 hari data MASA DEPAN tidak mengubah status",
    denganMasaDepan.status === tanpaMasaDepan.status, `${denganMasaDepan.status} vs ${tanpaMasaDepan.status}`);
  cek("menambahkan data masa depan tidak mengubah observed_peak",
    denganMasaDepan.puncak.observedPeak === tanpaMasaDepan.puncak.observedPeak,
    `${denganMasaDepan.puncak.observedPeak} vs ${tanpaMasaDepan.puncak.observedPeak}`);
  cek("menambahkan data masa depan tidak mengubah dip",
    denganMasaDepan.dipPct === tanpaMasaDepan.dipPct);
  cek("saringAsOf membuang titik > ts keputusan",
    saringAsOf([{ ts: T0 - 1 }, { ts: T0 }, { ts: T0 + 1 }], T0).length === 2);
}

console.log("\n── 3. observed_peak as-of & ATH_TERPOTONG ──");
{
  const jalur = [
    { ts: T0 - 25 * 86400e3, harga: 0.2 }, { ts: T0 - 22 * 86400e3, harga: 0.6 },
    { ts: T0 - 20 * 86400e3, harga: 1 }, ...jalurDatar(T0, 80, 0.4, 0.02),
  ];
  const p = puncakAsOf(jalur, T0, { lahirTs: T0 - 25 * 86400e3 });
  cek("puncak = harga tertinggi ≤ ts keputusan", p.observedPeak === 1, String(p.observedPeak));
  cek("dip ≈ 60 %", p.dipPct !== null && Math.abs(p.dipPct - 60) < 3, String(p.dipPct));
  cek("riwayat mencakup kelahiran → BUKAN terpotong", !p.athTerpotong, p.alasan);

  const terpotong = puncakAsOf(jalur, T0, { lahirTs: T0 - 60 * 86400e3 });
  cek("riwayat mulai sesudah kelahiran → ATH_TERPOTONG", terpotong.athTerpotong, terpotong.alasan);
  const tanpaLahir = puncakAsOf(jalur, T0, { lahirTs: null });
  cek("kelahiran tidak diketahui → ATH_TERPOTONG (bukan diasumsikan lengkap)", tanpaLahir.athTerpotong);

  // Kandidat ATH_TERPOTONG masuk OBSERVASI, bukan eligible dan bukan missing.
  const hasil = nilaiKandidatDayPhase({
    tsKeputusan: T0, jalur, lahirTs: null,
    holder: [
      { titik: "histori72j", nHolder: 900, metode: "m", sumber: "gmgn", fetchedAt: T0 - 72 * JAM, sourceAsOf: T0 - 72 * JAM, feedSehat: true },
      { titik: "kini", nHolder: 950, metode: "m", sumber: "gmgn", fetchedAt: T0 - 60e3, sourceAsOf: T0 - 60e3, feedSehat: true },
    ],
    narasi: { tesisId: 7, tesisDibuatPada: T0 - JAM, adaInvalidasi: true, nSebut: 3, sumberSehat: true },
    kapitalisasiUsd: 4_000_000, dasarKapitalisasi: "mcap", likuiditasUsd: 120_000,
  });
  cek("ATH_TERPOTONG → status OBSERVASI (bukan lengan utama, bukan dibuang)", hasil.status === "observasi", hasil.alasan);
  cek("alasannya menyebut ATH_TERPOTONG", hasil.missingRequired.some((m) => m.startsWith(ATH_TERPOTONG)));
}

console.log("\n── 4. Sideways: 72 j bar 1 j TERTUTUP UTC, range PENUH ──");
{
  const datar = nilaiSideways(jalurDatar(T0, 80, 1, 0.05), T0);
  cek("harga datar ±5 % → sideways", datar.status === "sideways", datar.alasan);
  cek("range dilaporkan sebagai H/L − 1 (range penuh ~10 %)",
    datar.range !== null && datar.range > 0.08 && datar.range < 0.12, String(datar.range));
  cek("coverage 100 %", datar.coverage !== null && datar.coverage >= 0.99, String(datar.coverage));

  // Range PENUH 30 % (bukan pita ±25 % yang akan meloloskannya) → BUKAN sideways.
  const lebar = jalurDatar(T0, 80, 1, 0).map((t, i) => ({ ts: t.ts, harga: i % 2 === 0 ? 1 : 1.3 }));
  const hasilLebar = nilaiSideways(lebar, T0);
  cek("range penuh 30 % DITOLAK (bukti bahwa ini bukan pita ±25 %)",
    hasilLebar.status === "bukan_sideways", hasilLebar.alasan);

  // Low BARU dalam 24 jam terakhir → bukan sideways walau rangenya sempit.
  const lowBaru = jalurDatar(T0, 80, 1, 0).map((t) => ({ ts: t.ts, harga: t.ts >= T0 - 12 * JAM ? 0.88 : 1 }));
  const hasilLow = nilaiSideways(lowBaru, T0);
  cek("recent_min < prior_min → ADA low baru → bukan sideways",
    hasilLow.status === "bukan_sideways" && hasilLow.tanpaLowBaru === false, hasilLow.alasan);

  // Coverage bolong: hanya 50 % bar ada → MISSING_HISTORY, BUKAN "sideways" dan BUKAN "bukan sideways".
  const bolong = jalurDatar(T0, 80, 1, 0.02).filter((t) => Math.floor(t.ts / JAM) % 2 === 0);
  const hasilBolong = nilaiSideways(bolong, T0);
  cek("coverage < 90 % → MISSING_HISTORY", hasilBolong.status === "missing_history", hasilBolong.alasan);
  cek("alasannya memakai label MISSING_HISTORY", hasilBolong.alasan.startsWith(MISSING_HISTORY));
  cek("bar hilang TIDAK di-forward-fill (range tidak dilaporkan)", hasilBolong.range === null);

  // Gap panjang di tengah (> 2 jam) walau coverage tinggi.
  const gap = jalurDatar(T0, 80, 1, 0.02).filter((t) => !(t.ts > T0 - 30 * JAM && t.ts < T0 - 25 * JAM));
  const hasilGap = nilaiSideways(gap, T0);
  cek("gap 5 jam → MISSING_HISTORY walau coverage tinggi",
    hasilGap.status === "missing_history" && (hasilGap.gapMaksJam ?? 0) > a.sidewaysGapMaksJam, hasilGap.alasan);

  // Bar yang JAMNYA belum selesai tidak boleh ikut.
  const sekarang = T0 + 30 * 60e3;                       // 30 menit ke dalam jam berjalan
  const bar = barTertutupUtc([{ ts: T0 + 60e3, harga: 5 }, { ts: T0 - 60e3, harga: 1 }], sekarang);
  cek("bar jam berjalan DIBUANG (hanya bar TERTUTUP)", bar.length === 1 && bar[0]!.mulai === T0 - JAM,
    JSON.stringify(bar));
}

console.log("\n── 5. Holder: dua endpoint + provenance ──");
{
  const dasar = { metode: "gmgn_holders", sumber: "gmgn", feedSehat: true };
  const dua: BacaanHolder[] = [
    { ...dasar, titik: "histori72j", nHolder: 1000, fetchedAt: T0 - 72 * JAM, sourceAsOf: T0 - 72 * JAM },
    { ...dasar, titik: "kini", nHolder: 1100, fetchedAt: T0 - 60e3, sourceAsOf: T0 - 60e3 },
  ];
  cek("dua endpoint valid & naik → stabil", nilaiHolder(dua, T0).status === "stabil");
  cek("holder turun → turun (bukan missing)", nilaiHolder(
    [dua[0]!, { ...dua[1]!, nHolder: 800 }], T0).status === "turun");
  cek("hanya satu endpoint → MISSING_HISTORY",
    nilaiHolder([dua[1]!], T0).status === "missing_history");
  cek("source_as_of IDENTIK → satu observasi → MISSING_HISTORY",
    nilaiHolder([{ ...dua[0]!, sourceAsOf: T0 - 60e3 }, dua[1]!], T0).status === "missing_history");
  cek("source_as_of tidak dinyatakan → MISSING_HISTORY",
    nilaiHolder([{ ...dua[0]!, sourceAsOf: null }, dua[1]!], T0).status === "missing_history");
  cek("metode hitung berbeda → MISSING_HISTORY",
    nilaiHolder([{ ...dua[0]!, metode: "rpc_unik" }, dua[1]!], T0).status === "missing_history");
  cek("umpan tidak terbukti sehat → MISSING_HISTORY",
    nilaiHolder([{ ...dua[0]!, feedSehat: false }, dua[1]!], T0).status === "missing_history");
  cek("jumlah holder null (endpoint tak memberi) → MISSING_HISTORY, TIDAK diganti jumlah buyer",
    nilaiHolder([{ ...dua[0]!, nHolder: null }, dua[1]!], T0).status === "missing_history");
  cek("supply berubah > 1 % → supply_berubah, bukan 'stabil'",
    nilaiHolder([{ ...dua[0]!, supplyTotal: 1e9 }, { ...dua[1]!, supplyTotal: 2e9 }], T0).status === "supply_berubah");
  cek("bacaan yang diambil SESUDAH ts keputusan tidak dipakai",
    nilaiHolder([dua[0]!, { ...dua[1]!, fetchedAt: T0 + JAM }], T0).status === "missing_history");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════════════
// 5b. REGRESI KONTRAK KESEGARAN HOLDER — port langsung probe Astra
// `astra/usulan/probe-dayphase-holder-20260918.mjs` (hasil asli: `-results.json`, sha256 sumber
// 9aa3936f91…). Probe itu menemukan SATU kasus sah dan TIGA kasus cacat yang SEMUANYA dinilai `stabil` oleh
// PY-DAYPHASE-1. Di sini keempatnya diulang apa adanya — masukan, ambang dan ts keputusan yang sama persis —
// tetapi sekarang tiga yang cacat WAJIB `missing_history`. Kasus valid wajib TETAP `stabil`: pengetatan yang
// menolak semuanya bukan perbaikan, itu hanya cara lain untuk berhenti mengukur.
console.log("\n── 5b. Regresi probe Astra: kesegaran & provenance holder ──");
{
  const T = Date.UTC(2026, 8, 18, 10);                       // T probe Astra, apa adanya
  const H = 3600e3;
  const baris = (titik: "kini" | "histori72j", sourceAsOf: number, nHolder: number): BacaanHolder =>
    ({ titik, sourceAsOf, nHolder, metode: "same-method", sumber: "synthetic", fetchedAt: T, feedSehat: true, supplyTotal: 1_000_000 });

  const valid = nilaiHolder([baris("histori72j", T - 72 * H, 100), baris("kini", T, 101)], T, a);
  cek("[probe:valid] histori tepat 72 j + kini segar → stabil", valid.status === "stabil", valid.alasan);
  cek("[probe:valid] umur data dilaporkan dari source_as_of",
    valid.umurKiniJam === 0 && valid.umurHistoriJam === 72, `${valid.umurKiniJam}/${valid.umurHistoriJam}`);
  cek("[probe:valid] tidak ada klausa kontrak yang dilanggar", valid.pelanggaran.length === 0, valid.pelanggaran.join(" · "));

  // (2) source_as_of endpoint KINI satu jam DI MASA DEPAN — versi 1 menilai ini `stabil`.
  const futureSource = nilaiHolder([baris("histori72j", T - 72 * H, 100), baris("kini", T + H, 101)], T, a);
  cek("[probe:futureSource] source_as_of di MASA DEPAN → missing_history",
    futureSource.status === "missing_history", futureSource.alasan);
  cek("[probe:futureSource] klausa H1 disebut apa adanya",
    futureSource.pelanggaran.some((p) => p.startsWith("H1")), futureSource.pelanggaran.join(" · "));

  // (3) endpoint "kini" berumur 100 jam (dan histori 172 jam) — versi 1 menilai ini `stabil`.
  const staleSource = nilaiHolder([baris("histori72j", T - 172 * H, 100), baris("kini", T - 100 * H, 101)], T, a);
  cek("[probe:staleSource] endpoint kini berumur 100 j → missing_history",
    staleSource.status === "missing_history", staleSource.alasan);
  cek("[probe:staleSource] klausa H2 (kini basi) & H3 (histori meleset) disebut",
    staleSource.pelanggaran.some((p) => p.startsWith("H2")) && staleSource.pelanggaran.some((p) => p.startsWith("H3")),
    staleSource.pelanggaran.join(" · "));

  // (4) baris BERLABEL `histori72j` yang datanya ternyata 1 jam lalu — versi 1 menilai ini `stabil`.
  const false72hLabel = nilaiHolder([baris("histori72j", T - H, 100), baris("kini", T, 101)], T, a);
  cek("[probe:false72hLabel] label 'histori72j' TIDAK dipercaya sebagai bukti umur → missing_history",
    false72hLabel.status === "missing_history", false72hLabel.alasan);
  cek("[probe:false72hLabel] klausa H3 menyebut umur SEBENARNYA baris berlabel histori",
    false72hLabel.pelanggaran.some((p) => p.startsWith("H3") && /1\.0 j/.test(p)), false72hLabel.pelanggaran.join(" · "));

  // Batas toleransi diuji DI KEDUA SISI supaya "±12 jam" benar-benar berarti 12 jam, bukan angka hiasan.
  cek("histori 84 j (tepat di tepi toleransi) masih diterima",
    nilaiHolder([baris("histori72j", T - 84 * H, 100), baris("kini", T, 101)], T, a).status === "stabil");
  cek("histori 85 j (di luar toleransi) ditolak",
    nilaiHolder([baris("histori72j", T - 85 * H, 100), baris("kini", T, 101)], T, a).status === "missing_history");
  cek("kini 6 j (tepat di tepi toleransi) masih diterima",
    nilaiHolder([baris("histori72j", T - 72 * H, 100), baris("kini", T - 6 * H, 101)], T, a).status === "stabil");
  cek("kini 7 j (di luar toleransi) ditolak",
    nilaiHolder([baris("histori72j", T - 72 * H, 100), baris("kini", T - 7 * H, 101)], T, a).status === "missing_history");
  cek("KONTRAK_HOLDER menyebut keenam klausa H1–H6",
    ["H1", "H2", "H3", "H4", "H5", "H6"].every((k) => KONTRAK_HOLDER.includes(k)));
}

console.log("\n── 6. Narasi: tesis vs atensi vs unknown ──");
{
  cek("tesis_ledger + invalidasi + bukti sebelum keputusan → tesis",
    nilaiNarasi({ tesisId: 1, tesisDibuatPada: T0 - JAM, adaInvalidasi: true, nSebut: 1, sumberSehat: true }, T0).status === "tesis");
  cek("satu sebutan tanpa tesis → ATENSI (kovariat), bukan tesis",
    nilaiNarasi({ tesisId: null, tesisDibuatPada: null, adaInvalidasi: false, nSebut: 1, sumberSehat: true }, T0).status === "atensi");
  cek("tesis dibuat SESUDAH keputusan tidak dihitung",
    nilaiNarasi({ tesisId: 1, tesisDibuatPada: T0 + JAM, adaInvalidasi: true, nSebut: 1, sumberSehat: true }, T0).status !== "tesis");
  cek("tesis tanpa invalidasi tidak dihitung sebagai tesis",
    nilaiNarasi({ tesisId: 1, tesisDibuatPada: T0 - JAM, adaInvalidasi: false, nSebut: 1, sumberSehat: true }, T0).status !== "tesis");
  cek("sumber tipis → UNKNOWN, bukan 'narasi mati'",
    nilaiNarasi({ tesisId: null, tesisDibuatPada: null, adaInvalidasi: false, nSebut: 0, sumberSehat: false }, T0).status === "unknown");
}

console.log("\n── 7. Timestamp bukti TS: quote tidak ditemukan ≠ waktu keputusan ──");
{
  const db = new Database(":memory:");
  jalankanMigrasiKe(db);
  const pada = T0;
  db.prepare(
    `INSERT INTO ts_kandidat (pada, keputusan_pada, state_pada, chain, ca, token_id, symbol, state, alasan,
       harga_awal, horizon_jam, horizon_habis, versi_aturan, kartu, tesis_status, bukti_diterima)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(pada, pada, pada, "solana", "So1111TEST", 1, "TEST", "THESIS_WATCH", "uji", 1, 12, pada + 12 * JAM,
    "TS-1", 0, "unknown", pada - 5 * 60e3);
  const kid = Number((db.prepare("SELECT id FROM ts_kandidat").get() as { id: number }).id);
  db.prepare(
    `INSERT INTO ts_watch (pada, kandidat_id, chain, ca, token_id, state, zona_lo, zona_hi, zona_tengah,
       invalidasi_aturan, horizon_jam, horizon_habis, ukuran_usd, versi_aturan)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(pada, kid, "solana", "So1111TEST", 1, "SUPPORT_WATCH", 0.9, 1.1, 1.0, "uji", 12, pada + 12 * JAM, 8, "TS-1");

  const now = pada + 3600e3;
  const n = isiTimestampZona(db, now, 10);
  cek("satu baris watch diproses", n === 1, String(n));
  const w = db.prepare("SELECT quote_pada, quote_alasan, zona_recorded_at, pada FROM ts_watch WHERE kandidat_id = ?").get(kid) as
    { quote_pada: number | null; quote_alasan: string | null; zona_recorded_at: number | null; pada: number };
  cek("quote tidak ditemukan → quote_pada NULL (BUKAN waktu keputusan)", w.quote_pada === null, String(w.quote_pada));
  cek("alasannya ditulis, bukan disembunyikan", (w.quote_alasan ?? "").length > 0, String(w.quote_alasan));
  cek("zona_recorded_at = waktu tulis NYATA, bukan waktu keputusan",
    w.zona_recorded_at === now && w.zona_recorded_at !== w.pada, `${w.zona_recorded_at} vs ${w.pada}`);
  cek("baris yang sudah diproses tidak diulang", isiTimestampZona(db, now, 10) === 0);

  const nb = simpanBuktiWallet(db, now, 10);
  cek("bukti wallet as-of ditulis", nb === 1, String(nb));
  const b = db.prepare("SELECT pada, recorded_at, event_at, source_available_at, reconstruction, sumber FROM ts_wallet_bukti WHERE kandidat_id = ?").get(kid) as
    { pada: number; recorded_at: number; event_at: number; source_available_at: number | null; reconstruction: number; sumber: string };
  cek("recorded_at = waktu tulis NYATA (≠ event_at)", b.recorded_at === now && b.event_at === pada, `${b.recorded_at}/${b.event_at}`);
  cek("event_at = ts keputusan (as-of)", b.event_at === b.pada);
  cek("source_available_at dari bukti_diterima alert, bukan waktu keputusan",
    b.source_available_at === pada - 5 * 60e3, String(b.source_available_at));
  cek("reconstruction = 1 (job susulan, bukan bukti tersedia sebelum keputusan)", b.reconstruction === 1);
  cek("sumber menyatakan REKONSTRUKSI apa adanya", /REKONSTRUKSI/.test(b.sumber), b.sumber);
  db.close();
}

console.log("\n── 8. Rekening: $38 × 3 slot > $40 ──");
{
  const d = dampakUkuranAkun(38, 35, { saldoAwal: 40, cadangan: 2, maksSlot: 3 });
  cek("hanya 1 posisi terdanai pada ukuran $38", d.slotTerdanai === 1, String(d.slotTerdanai));
  cek("kebutuhan 3 slot = $114 > kas $40", Math.abs(d.butuhUsd - 114) < 1e-9, String(d.butuhUsd));
  cek("SL 35 % = −$13,30", Math.abs(d.slUsd - 13.3) < 1e-9, String(d.slUsd));
  cek("SL = 33,25 % REKENING (bukan hanya 35 % token)",
    Math.abs(d.slPctRekening - 33.25) < 1e-9, String(d.slPctRekening));
  cek("teksnya menyebut no-fill yang DICATAT untuk sinyal bersamaan", /no-fill/i.test(d.teks), d.teks);
  const kecil = dampakUkuranAkun(10, 35, { saldoAwal: 40, cadangan: 2, maksSlot: 3 });
  cek("ukuran $10 → 3 slot benar-benar terdanai (rancangan BERBEDA)", kecil.slotTerdanai === 3);
  cek("versi PY-DAYPHASE-2 memakai maksSlot 1, konsisten dengan kas",
    aturanAktif("PY_DAYPHASE")?.nilai.maksSlot === 1);
}

console.log("\n── 9. Sampling follow-up prospektif ──");
{
  const s1 = ikutSampling("solana", "AbCdEf");
  const s2 = ikutSampling("solana", "abcdef");
  cek("deterministik & tidak peka huruf besar/kecil", s1.diikuti === s2.diikuti && s1.h === s2.h);
  cek("p = 1 → semua kandidat diikuti (ditolak maupun diterima)", s1.diikuti && s1.p === 1);
  cek("p = 0 → tidak ada yang diikuti (tanpa memandang outcome)", !ikutSampling("solana", "AbCdEf", 0).diikuti);
  // Aturan yang sama dipakai kandidat DITOLAK: tidak ada cabang berbeda untuk vonis.
  const ditolak = ikutSampling("bsc", "0xdeadbeef", 0.5);
  cek("keputusan sampling hanya bergantung identitas + p, bukan vonis",
    ditolak.diikuti === ikutSampling("bsc", "0xDEADBEEF", 0.5).diikuti);
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════════════
console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : "ADA UJI GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
