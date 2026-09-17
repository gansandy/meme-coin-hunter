// ============================================================================
// UJI BUNDLE-SKOR-1 — bundle sebagai SKOR + LABEL, bukan gerbang keras (18 Sep 2026).
//
// Yang dibuktikan di sini adalah KONTRAK aturannya, bukan pengulangan rumus:
//   1. bundle tinggi SENDIRIAN → LOLOS dengan label + penalti (kasus ALLINU: token stonkfun bundled 43 %
//      yang dulu ditolak 68 kali — sekarang kartunya keluar).
//   2. bundle tinggi + bukti distribusi NYATA (dev/insider besar, LP ditarik, trader kabur, …) → TOLAK.
//   3. bundle tinggi + peluncur HITAM → TOLAK.
//   4. launchpad yang mem-bundle secara struktural → penalti DIPOTONG (tanpa hukum ganda).
//   5. bundle tidak diketahui → tanpa label, tanpa penalti, tanpa tolak (UNKNOWN bukan buruk).
//   6. skor & vonis tercatat di `observasi_ledger` varian BG (bundle_pct / alasan_tolak / vonis_lama) dan
//      rapor shadow memisahkan "dulu TOLAK → kini LOLOS" dari "tetap TOLAK".
//   7. Nilai beku BUNDLE-SKOR-1 tidak bergeser diam-diam & pengakuan bias ALLINU tercatat.
//
//   npx tsx src2/alat/uji-bundle-skor.ts
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { AMBANG_BUNDLE, labelBundle, nilaiBundle, type BuktiDistribusiNyata } from "../keputusan/bundleSkor.js";
import { aturanAktif, hashAturan } from "../keputusan/aturanVersi.js";
import { catatObservasi, raporBundleShadow, HORIZON_BEKU } from "../belajar/observasiLedger.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean, info = ""): void => {
  if (ok) { lulus++; console.log("  ✓", nama); } else { gagal++; console.log("  ✗", nama, info); }
};
const TANPA_BUKTI: Partial<BuktiDistribusiNyata> = {};

// ══════════════════════════════════════════════════════════════════════════════
console.log("── 1. Bundle tinggi SENDIRIAN: lolos dengan label (kasus ALLINU) ──");
{
  // ALLINU: bundlerRate GMGN 0,4313 → 43,1 %, launchpad stonkfun, tanpa bukti distribusi nyata.
  const v = nilaiBundle({ bundlePct: 43.1, struktural: true, launchpad: "stonkfun", peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("bundle 43 % tanpa bukti pendukung → TIDAK ditolak", v.tolak === null, String(v.tolak));
  cek("label kartu = 'Bundle 40–68 %'", v.label !== null && v.label.startsWith("Bundle 40–68 %"), String(v.label));
  cek("label menyebut launchpad struktural", v.label !== null && v.label.includes("stonkfun"), String(v.label));
  cek("bendera BUNDLE_TINGGI tetap dipasang (label, bukan penolakan)", v.benderaTinggi);
  cek("penalti skor > 0 (bundle tetap menurunkan skor)", v.penalti > 0, `penalti ${v.penalti}`);
  cek("vonis LAMA tercatat 'tolak' — inilah yang dibandingkan di shadow", v.vonisLama === "tolak", v.vonisLama);

  const nonLp = nilaiBundle({ bundlePct: 43.1, struktural: false, launchpad: null, peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("non-launchpad dihukum LEBIH BERAT dari launchpad bundled (jangan hukum ganda)",
    nonLp.penalti > v.penalti, `${nonLp.penalti} vs ${v.penalti}`);
  cek("non-launchpad bundle tinggi sendirian JUGA tidak ditolak", nonLp.tolak === null, String(nonLp.tolak));
}

console.log("── 2. Bundle tinggi + bukti distribusi NYATA → TOLAK ──");
{
  const dev = nilaiBundle({ bundlePct: 43.1, struktural: true, launchpad: "stonkfun", peluncurHitam: false, bukti: { devInsiderBesar: true } });
  cek("bundle 43 % + dev/insider besar → TOLAK", dev.tolak !== null, String(dev.tolak));
  cek("alasan tolak menyebut bukti pendukungnya", dev.tolak !== null && dev.tolak.includes("dev/insider"), String(dev.tolak));
  cek("bukti pendukung terdaftar", dev.pendukung.length === 1, dev.pendukung.join(","));

  const semuaBukti: Array<keyof BuktiDistribusiNyata> = [
    "honeypot", "lpDitarik", "ratWalletTinggi", "top10Terkonsentrasi", "farmingAtauDidebu",
    "scamTransferIn", "semuaNyangkut", "traderKabur", "rugRatioTinggi",
  ];
  for (const k of semuaBukti) {
    const r = nilaiBundle({ bundlePct: 50, struktural: false, launchpad: null, peluncurHitam: false, bukti: { [k]: true } });
    cek(`bundle 50 % + ${k} → TOLAK`, r.tolak !== null, String(r.tolak));
  }
  const dua = nilaiBundle({ bundlePct: 50, struktural: false, launchpad: null, peluncurHitam: false, bukti: { lpDitarik: true, traderKabur: true } });
  cek("dua bukti sekaligus tetap satu penolakan yang menyebut keduanya",
    dua.tolak !== null && dua.pendukung.length === 2, String(dua.tolak));

  // Bukti distribusi nyata TANPA bundle tinggi bukan urusan modul ini (gerbang lain yang menilai).
  const rendah = nilaiBundle({ bundlePct: 5, struktural: false, launchpad: null, peluncurHitam: false, bukti: { lpDitarik: true, honeypot: true } });
  cek("bundle 5 % + bukti distribusi → modul bundle TIDAK menolak (bukan wewenangnya)",
    rendah.tolak === null && rendah.penalti === 0, String(rendah.tolak));
}

console.log("── 3. Peluncur HITAM → TOLAK ──");
{
  const h = nilaiBundle({
    bundlePct: 41, struktural: true, launchpad: "stonkfun", peluncurHitam: true,
    peluncurAlasan: "rug-rate 80 % atas 5 pool", bukti: TANPA_BUKTI,
  });
  cek("bundle tinggi + peluncur hitam → TOLAK walau tanpa bukti distribusi lain", h.tolak !== null, String(h.tolak));
  cek("alasan menyebut peluncur hitam", h.tolak !== null && h.tolak.includes("HITAM"), String(h.tolak));
  const hRendah = nilaiBundle({ bundlePct: 5, struktural: false, launchpad: null, peluncurHitam: true, bukti: TANPA_BUKTI });
  cek("peluncur hitam pada bundle rendah bukan urusan modul ini (gerbang peluncur sendiri yang menolak)", hRendah.tolak === null);
}

console.log("── 4. Pita & penalti ──");
{
  const sedang = nilaiBundle({ bundlePct: 25, struktural: false, launchpad: null, peluncurHitam: false, bukti: { lpDitarik: true } });
  cek("pita 20–40 % berperilaku seperti dulu: bendera + penalti lunak, TIDAK menolak",
    sedang.tolak === null && sedang.penalti === AMBANG_BUNDLE.penaltiSedang && sedang.benderaTinggi, JSON.stringify(sedang));
  const bawah = nilaiBundle({ bundlePct: 12, struktural: false, launchpad: null, peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("bundle < 20 % → tanpa label, tanpa penalti, tanpa bendera",
    bawah.label === null && bawah.penalti === 0 && !bawah.benderaTinggi);

  const tinggi = nilaiBundle({ bundlePct: 50, struktural: false, launchpad: null, peluncurHitam: false, bukti: TANPA_BUKTI });
  const ekstrem = nilaiBundle({ bundlePct: 80, struktural: false, launchpad: null, peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("pita ekstrem dihukum LEBIH BERAT (retro: rug 42,9 %) tetapi TETAP bukan gerbang",
    ekstrem.penalti > tinggi.penalti && ekstrem.tolak === null, `${ekstrem.penalti} vs ${tinggi.penalti}`);
  cek("label pita ekstrem berbeda dari pita 40–68 %",
    ekstrem.label !== tinggi.label && (ekstrem.label ?? "").includes("≥"), `${ekstrem.label} / ${tinggi.label}`);
  const ekstremLp = nilaiBundle({ bundlePct: 80, struktural: true, launchpad: "pump", peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("launchpad pada pita ekstrem TETAP berat (dipotong separuh, bukan dihapus)",
    ekstremLp.penalti > AMBANG_BUNDLE.penaltiStruktural && ekstremLp.penalti < ekstrem.penalti, `penalti ${ekstremLp.penalti}`);

  cek("labelBundle stabil untuk ambang persis",
    labelBundle(AMBANG_BUNDLE.ambangPct, false, null) === `Bundle ${AMBANG_BUNDLE.ambangPct}–${AMBANG_BUNDLE.ambangEkstremPct} %`,
    labelBundle(AMBANG_BUNDLE.ambangPct, false, null));
}

console.log("── 5. Bundle TIDAK DIKETAHUI bukan berarti buruk ──");
{
  const n = nilaiBundle({ bundlePct: null, struktural: true, launchpad: "stonkfun", peluncurHitam: true, bukti: { honeypot: true } });
  cek("bundlePct null → tanpa label/penalti/tolak walau ada bukti & peluncur hitam",
    n.label === null && n.penalti === 0 && n.tolak === null && n.vonisLama === "lolos", JSON.stringify(n));
  const nan = nilaiBundle({ bundlePct: Number.NaN, struktural: false, launchpad: null, peluncurHitam: false, bukti: TANPA_BUKTI });
  cek("NaN diperlakukan sebagai tidak diketahui", nan.label === null && nan.penalti === 0);
}

console.log("── 6. Nilai beku BUNDLE-SKOR-1 & pengakuan bias ──");
{
  const a = aturanAktif("BUNDLE");
  cek("BUNDLE-SKOR-1 terdaftar & aktif di aturanVersi", a !== null && a.versi === "BUNDLE-SKOR-1", String(a?.versi));
  cek("nilai beku SAMA PERSIS dengan AMBANG_BUNDLE di kode (tanpa drift diam-diam)",
    a !== null && hashAturan(a.nilai) === hashAturan({ ...AMBANG_BUNDLE }), a ? JSON.stringify(a.nilai) : "-");
  cek("ALLINU diakui sebagai kasus desain yang SUDAH dilihat (bukan validasi out-of-sample)",
    a !== null && a.kasusDesainDilihat.includes("ALLINU"), a?.kasusDesainDilihat.join("/"));
  cek("universe menyebut jalur kartu/paper dan mengecualikan live",
    a !== null && /KARTU\/paper/i.test(a.universe) && /LIVE/i.test(a.universe), a?.universe.slice(0, 90));
  cek("rationale menyebut ketiga bukti (ALLINU, ablasi riset J, retro)",
    a !== null && /ALLINU/.test(a.rationale) && /2,11/.test(a.rationale) && /retro/i.test(a.rationale));
}

console.log("── 7. Shadow ledger: skor & vonis tercatat, 'dulu TOLAK → kini LOLOS' terhitung ──");
{
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
  const db = new Database(":memory:");
  const jalankanMigrasi = (file: string): void => {
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const potong = sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0);
    // Potongan yang isinya HANYA komentar bukan pernyataan SQL (dan bot tidak boleh gagal start karenanya).
    for (const s of potong.filter((x) => x.split("\n").some((b) => b.trim() && !b.trim().startsWith("--")))) db.prepare(s).run();
  };
  jalankanMigrasi("074_ts.sql");
  jalankanMigrasi("080_observasi_ledger.sql");
  jalankanMigrasi("082_observasi_bundle.sql");

  const T0 = Date.UTC(2026, 8, 18, 6, 0, 0);
  const tulis = (i: number, o: { bundle: number; ditolak: boolean; vonisLama: "tolak" | "lolos"; struktural: boolean }): number | null =>
    catatObservasi({
      varian: "BG", aturan: "BUNDLE", nilaiAmbang: { ...AMBANG_BUNDLE }, pada: T0,
      chain: "solana", ca: `CA${i}`, tokenId: i, symbol: `T${i}`,
      status: o.ditolak ? "ditolak" : "lulus", missingRequired: [], hilang: [],
      alasan: `Bundle ${o.bundle} %`, observedScore: null, observedMax: null, coverage: null,
      entryHarga: 1, entrySumber: "token.price_usd", quotePada: T0, pemicuPada: T0, alertDilihatPada: null,
      horizonJam: HORIZON_BEKU.BG, invalidasiHarga: null, tp1Harga: null, tp2Harga: null,
      kartuDikirim: !o.ditolak, posisiDibuka: false,
      bundlePct: o.bundle,
      alasanTolak: o.ditolak ? "@distribusi: Bundle 40–68 % DAN distribusi nyata: LP ditarik" : null,
      vonisLama: o.vonisLama, bundleStruktural: o.struktural,
    }, db);

  const id = tulis(1, { bundle: 43, ditolak: false, vonisLama: "tolak", struktural: true });
  cek("baris BG tertulis", id !== null, String(id));
  const row = db.prepare("SELECT * FROM observasi_ledger WHERE id = ?").get(id) as Record<string, unknown>;
  cek("bundle_pct tersimpan apa adanya", row.bundle_pct === 43, String(row.bundle_pct));
  cek("vonis_lama tersimpan (dasar hitungan shadow)", row.vonis_lama === "tolak", String(row.vonis_lama));
  cek("bundle_struktural tersimpan", row.bundle_struktural === 1, String(row.bundle_struktural));
  cek("alasan_tolak NULL untuk kandidat yang lolos", row.alasan_tolak === null, String(row.alasan_tolak));
  cek("versi aturan tercatat pada baris", String(row.versi_aturan) === "BUNDLE-SKOR-1", String(row.versi_aturan));
  cek("horizon beku BG = 48 jam", row.horizon_jam === 48, String(row.horizon_jam));

  tulis(2, { bundle: 55, ditolak: false, vonisLama: "tolak", struktural: true });
  const idTolak = tulis(3, { bundle: 72, ditolak: true, vonisLama: "tolak", struktural: false });
  const rowTolak = db.prepare("SELECT alasan_tolak FROM observasi_ledger WHERE id = ?").get(idTolak) as { alasan_tolak: string | null };
  cek("alasan_tolak terisi untuk yang tetap ditolak", (rowTolak.alasan_tolak ?? "").includes("distribusi nyata"), String(rowTolak.alasan_tolak));
  tulis(4, { bundle: 10, ditolak: false, vonisLama: "lolos", struktural: false });

  // Hasil ke depan (normalnya diisi job pematangan) — disetel di sini HANYA untuk menguji pemisahan kelompok.
  db.prepare("UPDATE observasi_ledger SET maturity = 'selesai', net_usd = 4.0, mfe_pct = 380, mae_pct = -20 WHERE token_id = 1").run();
  db.prepare("UPDATE observasi_ledger SET maturity = 'selesai', net_usd = -3.0, mfe_pct = 12, mae_pct = -95 WHERE token_id = 3").run();

  const r = raporBundleShadow(db, T0 + 60_000, 14);
  cek("rapor shadow ada", r.ada && r.baris.length >= 2, JSON.stringify(r.baris.map((b) => b.kelompok)));
  const kini = r.baris.find((b) => b.kelompok === "dulu TOLAK → KINI LOLOS");
  const tetap = r.baris.find((b) => b.kelompok === "dulu TOLAK → tetap TOLAK");
  cek("kelompok 'dulu TOLAK → KINI LOLOS' berisi 2 kartu baru", kini?.n === 2, JSON.stringify(kini));
  cek("kelompok itu punya 1 kandidat ≥2× (MFE ≥ 100 %) dan 0 rug", kini?.naik2x === 1 && kini?.rug === 0, JSON.stringify(kini));
  cek("kelompok 'tetap TOLAK' terpisah dan rug-nya terhitung", tetap?.n === 1 && tetap?.rug === 1, JSON.stringify(tetap));
  cek("net dipisah per kelompok", kini?.netUsd === 4 && tetap?.netUsd === -3, `${kini?.netUsd} / ${tetap?.netUsd}`);
  cek("bundle median per kelompok dilaporkan", (kini?.bundleMedian ?? 0) >= 43, String(kini?.bundleMedian));
  cek("kandidat bundle rendah tidak masuk kelompok 'dulu TOLAK'",
    r.baris.find((b) => b.kelompok === "dulu lolos → tetap lolos")?.n === 1,
    JSON.stringify(r.baris.map((b) => [b.kelompok, b.n])));
  db.close();
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
