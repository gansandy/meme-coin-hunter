// ============================================================================
// UJI VARIAN BP ("Badi Plan") — parser call & rencana grup MEMEBADI + mesin antre. 18 Sep 2026.
//   npx tsx src2/alat/uji-badi-plan.ts
//
// Fixture = POTONGAN PENDEK pesan NYATA dari riwayat grup (tarikan sekali lewat sesi pemilik). Yang
// dikutip hanya kalimat rencana/instruksi yang perlu diuji — bukan salinan panjang — dan pengirim selalu
// memakai identitas tersamar yang sama dengan yang tersimpan di DB (`anggota#…`), bukan nama anggota.
//
// Yang dijaga:
//   • angka Indonesia & Inggris dalam satu pesan ("$24,5K" = 24.500; "959.619M" = 959,619 juta);
//   • zona entri dibaca sebagai RENTANG, satuan diwarisi dari angka kedua ("$28-30K");
//   • "agak dalam" = zona JENIS SUPPORT terendah, bukan huruf skenario (huruf mereka tidak konsisten);
//   • satu pesan dua token (ZEREBLAST + UNIPCS) menghasilkan DUA rencana, bukan satu;
//   • tidak yakin = null + alasan, tidak pernah rencana setengah jadi;
//   • pembatalan bersyarat ("kalau gak bisa reclaim 260k, SKIP") BUKAN pembatalan;
//   • mesin antre: sentuh zona → isi · gap tembus bawah → TIDAK isi · SL sebelum isi → BATAL ·
//     kedaluwarsa · rencana pengganti · pembatalan pemilik;
//   • saklar live mati = varian BP TIDAK ada di jalur cermin live; hidup = tepat $20 untuk BP saja.
// ============================================================================
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { ATURAN_BEKU } from "../keputusan/aturanVersi.js";
import { impulsTerakhir, konfluensiFib, levelFibonacci } from "../keputusan/support.js";
import {
  bacaCallGradeA, bacaInstruksiPemilik, bacaLevel, bacaSl, bacaTp, bacaZona, deteksiPembatalanBadi,
  gabungInstruksi, jenisSkenario, lengkapiPorsi, parsePlanBadi, parsePlanBadiSemua, uraiRingkasanHarian,
} from "../belajar/badiPlan.js";
import { pilihZona } from "../belajar/mesinBp.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); }
  else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};

const PEMILIK = ["anggota#ba34f5", "mrbadidoyo"];
const CA_LCAT = "AxUwe3ex83MCKvsvhXwW2adw5L4dENwHyy5t5MX7crUV";
const CA_ZERE = "4hMvdY7KbsCzHnRE7Js6kNFyTdkqKMeTv9GPYD5ppump";
const CA_UNI = "Ffbq7n4yHbGABdRTdNsuBKVSz4f2mV7HoVG4UwRGgYvn";

// ---------------------------------------------------------------------------
console.log("\n1. ANGKA — desimal Indonesia & Inggris bercampur");
{
  ok('"24,5" K = 24.500', bacaLevel("24,5", "K") === 24_500, String(bacaLevel("24,5", "K")));
  ok('"1.53" M = 1.530.000', bacaLevel("1.53", "M") === 1_530_000, String(bacaLevel("1.53", "M")));
  ok('"959.619" M = 959,619 juta (bukan 959.619 juta)', bacaLevel("959.619", "M") === 959_619_000, String(bacaLevel("959.619", "M")));
  ok('"969,27" M = 969,27 juta', bacaLevel("969,27", "M") === 969_270_000, String(bacaLevel("969,27", "M")));
  ok('"0.00130" tanpa satuan = 0,0013', bacaLevel("0.00130", "") === 0.0013, String(bacaLevel("0.00130", "")));
  ok('"1.234.567" = 1234567 (pemisah ribuan)', bacaLevel("1.234.567", "") === 1_234_567, String(bacaLevel("1.234.567", "")));
  ok('"1,530" tanpa satuan = 1530 (3 angka = ribuan)', bacaLevel("1,530", "") === 1530, String(bacaLevel("1,530", "")));
}

// ---------------------------------------------------------------------------
console.log("\n2. ZONA, SL & TP dari kalimat rencana nyata");
{
  const z = bacaZona("Entri: MC $28-30K saat pullback, SYARAT candle 15m close tetap di atas $27K");
  ok("zona $28-30K = 28.000–30.000 (satuan diwarisi)", z?.bawah === 28_000 && z.atas === 30_000, JSON.stringify(z));
  ok("bukan zona tunggal", z?.tunggal === false);
  const t = bacaZona("Entri: candle 15m CLOSE di atas MC $37,2K + volume naik");
  ok("level tunggal $37,2K ditandai tunggal", t?.bawah === 37_200 && t.tunggal === true, JSON.stringify(t));
  ok("SL: 'close 15m di bawah MC $24,5K' = 24.500 (bukan 15 dari candle)", bacaSl("Stop: close 15m di bawah MC $24,5K") === 24_500, String(bacaSl("Stop: close 15m di bawah MC $24,5K")));
  ok("SL judul + angka baris berikut (DOG)", bacaSl("🛑 Invalidasi / SL rencana\nMC $158K. Kehilangan level ini membatalkan setup") === 158_000);
  ok("SL tanpa $ (SL-0.00130)", bacaSl("SL-0.00130 target-0.0018-0.0022") === 0.0013, String(bacaSl("SL-0.00130 target-0.0018-0.0022")));
  const tp = bacaTp("TP1 $37K → TP2 $50K → TP3 $66-73K");
  ok("TP3 rentang '$66-73K' pakai ujung bawah 66.000 (bukan 66)", JSON.stringify(tp) === JSON.stringify([37_000, 50_000, 66_000]), JSON.stringify(tp));
  const tp2 = bacaTp("TP1 $204K (2R dari contoh entry $168K/SL $150K) • TP2 $219.8K");
  ok("angka di kurung penjelas tidak tertukar jadi TP", JSON.stringify(tp2) === JSON.stringify([204_000, 219_800]), JSON.stringify(tp2));
}

// ---------------------------------------------------------------------------
console.log("\n3. JENIS SKENARIO — huruf mereka TIDAK konsisten, jadi jenis dibaca dari kata");
{
  ok("'BELI DI SUPPORT' = support", jenisSkenario("BELI DI SUPPORT (lebih aman):", "") === "support");
  ok("'BELI SAAT BREAKOUT' = breakout", jenisSkenario("BELI SAAT BREAKOUT:", "") === "breakout");
  ok("'Pullback ke support' = support", jenisSkenario("Pullback ke support (belum terpicu)", "") === "support");
  ok("'Reclaim resistance terdekat' = breakout", jenisSkenario("Reclaim resistance terdekat", "") === "breakout");
  ok("'Setup flush' = support", jenisSkenario("", "Setup flush: entry $280-320K jika S2 hold") === "support");
}

// ---------------------------------------------------------------------------
console.log("\n4. KARTU TRADING PLAN $LCAT — zona terdalam menang atas huruf A/B");
{
  // Potongan nyata [TOKEN HOT DI X/3250, 17 Sep] — dipangkas ke bagian yang diuji.
  const lcat = `📈 TRADING PLAN — $LCAT ${CA_LCAT}
Basis: MC (harga × supply 969,27M RPC-terverifikasi).

SKENARIO A — BELI DI SUPPORT (lebih aman):
• Entri: MC $28–30K saat pullback, SYARAT candle 15m close tetap di atas $27K
• Stop: close 15m di bawah MC $24,5K (support jebol)
• TP1 $37K → TP2 $50K → TP3 $66–73K

SKENARIO B — BELI SAAT BREAKOUT:
• Entri: candle 15m CLOSE di atas MC $37,2K + volume naik (jangan beli sebelum close)
• Stop: close balik di bawah MC $33K
• TP1 $50K → TP2 $66–73K`;
  const p = parsePlanBadi(lcat, "TOKEN HOT DI X", "badidogbot");
  ok("rencana terbaca", !!p);
  ok("ticker LCAT", p?.ticker === "LCAT", String(p?.ticker));
  ok("basis MC", p?.basis === "mc", String(p?.basis));
  ok("supply 969,27 juta", p?.supply === 969_270_000, String(p?.supply));
  ok("dua skenario", p?.skenario.length === 2, String(p?.skenario.length));
  ok("DALAM = skenario A (support $28-30K), BUKAN huruf B", p?.dalam?.kode === "A" && p.dalam.mcBawah === 28_000, JSON.stringify([p?.dalam?.kode, p?.dalam?.mcBawah]));
  ok("DANGKAL = skenario B (breakout $37,2K)", p?.dangkal?.kode === "B" && p.dangkal.mcBawah === 37_200, JSON.stringify([p?.dangkal?.kode, p?.dangkal?.mcBawah]));
  ok("jenis A = support", p?.dalam?.jenis === "support", String(p?.dalam?.jenis));
  ok("TP/SL dari rencana (bukan bawaan grup)", p?.sumberTpSl === "plan", String(p?.sumberTpSl));
  ok("syarat konfirmasi A = candle close di atas $27K", p?.dalam?.konfirmasiCloseDiAtas === 27_000, String(p?.dalam?.konfirmasiCloseDiAtas));
  ok("stop A berbasis CLOSE candle", p?.dalam?.slBerbasisClose === true);
  ok("SL A = $24,5K", p?.dalam?.sl?.mc === 24_500, String(p?.dalam?.sl?.mc));
}

// ---------------------------------------------------------------------------
console.log("\n5. SATU PESAN DUA TOKEN (ZEREBLAST + UNIPCS) = dua rencana");
{
  const dua = `🎯 X-SHILL RADAR — TRADING PLAN BERSYARAT
Semua level = MARKET CAP, bukan harga. BUKAN sinyal beli sekarang.

🟡 ZEREBLAST — TUNGGU PANTULAN / RECLAIM
CA: ${CA_ZERE}
MC $304K • circulating supply 959.619M token.

A. Pullback ke support (belum terpicu)
Area entri kondisional $198K–$205K; jangan mengejar di atas zona.
SL indikatif $182K.
TP1 $294K • TP2 $378K • TP3 $492K.

B. Reclaim resistance terdekat (belum terpicu)
Area entri $378K–$390K; SL indikatif $350K.
TP1 $492K • TP2 $531.5K • TP3 $753.1K.

🟡 UNIPCS — JANGAN TANGKAP PENURUNAN TANPA KONFIRMASI
CA: ${CA_UNI}
MC $97.7K • circulating supply 988.199M token.

A. Pantulan support bawah (belum terpicu)
Tunggu retest $67K–$74K, candle 15m close >$75K. Area entri $75K–$78K; SL indikatif $63K.
TP1 $108.9K • TP2 $136.2K • TP3 $162.8K.

B. Pemulihan momentum (belum terpicu)
Area entri $163K–$168K; SL indikatif $150K.
TP1 $204K • TP2 $219.8K.`;
  const h = parsePlanBadiSemua(dua, "TOKEN HOT DI X", "badidogbot");
  ok("dua rencana terpisah", h.plan.length === 2, String(h.plan.length));
  ok("rencana 1 = CA ZEREBLAST", h.plan[0]?.ca === CA_ZERE, String(h.plan[0]?.ca));
  ok("rencana 2 = CA UNIPCS", h.plan[1]?.ca === CA_UNI, String(h.plan[1]?.ca));
  ok("ZEREBLAST supply 959,619 juta", h.plan[0]?.supply === 959_619_000, String(h.plan[0]?.supply));
  ok("ZEREBLAST dalam = A $198-205K", h.plan[0]?.dalam?.mcBawah === 198_000, String(h.plan[0]?.dalam?.mcBawah));
  ok("UNIPCS dalam = A $75-78K", h.plan[1]?.dalam?.mcBawah === 75_000, String(h.plan[1]?.dalam?.mcBawah));
  ok("UNIPCS dangkal = B $163-168K", h.plan[1]?.dangkal?.mcBawah === 163_000, String(h.plan[1]?.dangkal?.mcBawah));
}

// ---------------------------------------------------------------------------
console.log("\n6. TIDAK YAKIN = null + alasan (unknown BUKAN lolos)");
{
  const h = parsePlanBadiSemua("Trading plan bersyarat disampaikan terpisah. Tidak ada order dieksekusi.", "TOKEN HOT DI X", "badidogbot");
  ok("tanpa zona → 0 rencana", h.plan.length === 0, String(h.plan.length));
  ok("alasan diisi", !!h.alasan, String(h.alasan));
  ok("pesan obrolan biasa → null", parsePlanBadi("Mantap bangg 🤑") === null);
}

// ---------------------------------------------------------------------------
console.log("\n7. CALL GRADE A & INSTRUKSI PEMILIK");
{
  const opsi = { kanal: "CA grade A", pengirim: "anggota#ba34f5", pemilikGrup: PEMILIK, kanalCall: ["CA grade A"] };
  ok("CA telanjang dari pemilik = call", bacaCallGradeA(CA_LCAT, opsi).ca[0] === CA_LCAT);
  ok("/pnl <CA> BUKAN call", bacaCallGradeA(`/pnl ${CA_LCAT}`, opsi).ca.length === 0);
  ok("CA dari bot di BADI ALPHA BUKAN call", bacaCallGradeA(CA_LCAT, { ...opsi, kanal: "BADI ALPHA", pengirim: "badidogbot" }).ca.length === 0);

  ok("'Entry Area 28k-30k' → zona", JSON.stringify(bacaInstruksiPemilik("Entry Area 28k-30k").zona) === JSON.stringify({ bawah: 28_000, atas: 30_000, tunggal: false }));
  ok("'area entri SATS adalah 80k-90k' → zona", bacaInstruksiPemilik("Area entri SATS adalah 80k-90k (kotak ungu), kalau harga turun di bawah itu jangan entri.").zona?.bawah === 80_000);
  ok("'Ikut rencana B masuk di 38k' → masukDi 38.000 + huruf B", (() => { const i = bacaInstruksiPemilik("Ikut rencana B masuk di 38k"); return i.masukDi === 38_000 && i.rencanaHuruf === "B"; })());
  ok("'50 / 80% dari ath' → dip [50,80]", JSON.stringify(bacaInstruksiPemilik("50 / 80% dari ath").dipDariAthPct) === "[50,80]");
  ok("'Gas,,, high risk' → gas", bacaInstruksiPemilik("Gas,,, high risk").gas === true);
  ok("'Pantau ini' → pantau, bukan gas", (() => { const i = bacaInstruksiPemilik("Pantau ini"); return i.pantau && !i.gas; })());
  const gab = gabungInstruksi([bacaInstruksiPemilik("Cari dip"), bacaInstruksiPemilik("50 / 80% dari ath"), bacaInstruksiPemilik("Entry Area 28k-30k")]);
  ok("gabungan beberapa kalimat: zona + dip", gab.zona?.bawah === 28_000 && JSON.stringify(gab.dipDariAthPct) === "[50,80]");
}

// ---------------------------------------------------------------------------
console.log("\n8. PEMBATALAN — tegas vs bersyarat");
{
  ok("'CMDT skip.' dari pemilik = BATAL", deteksiPembatalanBadi("CMDT skip.", { pengirim: "anggota#ba34f5", pemilikGrup: PEMILIK }).batal === true);
  const bersyarat = deteksiPembatalanBadi("ZEREBLAST kalau dia bisa reclaim 260k dan bertahan di atas itu, baru layak untuk entri. Kalau gak bisa, SKIP aja", { pengirim: "anggota#ba34f5", pemilikGrup: PEMILIK });
  ok("kalimat BERSYARAT bukan pembatalan", bersyarat.batal === false, String(bersyarat.alasan));
  ok("'VERDICT: SKIP' dari bot bukan pembatalan", deteksiPembatalanBadi("VERDICT: SKIP", { pengirim: "badidogbot", pemilikGrup: PEMILIK }).batal === false);
}

// ---------------------------------------------------------------------------
console.log("\n9. RINGKASAN HARIAN — 🔴 mereka BUKAN berarti rugi");
{
  const r = uraiRingkasanHarian("Tgl 17 september 2026\n🟢 Huhcat 4X\n🟢 Xp 24X\n🟢 Gb 2,5X\n🟢 S  5X\n🔴 Corey");
  ok("tanggal 2026-09-17", r.tanggal === "2026-09-17", String(r.tanggal));
  ok("5 baris", r.baris.length === 5, String(r.baris.length));
  ok("Gb 2,5X terbaca 2.5", r.baris[2]?.kali === 2.5, String(r.baris[2]?.kali));
  ok("Corey merah tanpa kelipatan", r.baris[4]?.hasil === "merah" && r.baris[4]?.kali === null);
  const k = uraiRingkasanHarian("Tgl 4 september 2026\n🟡 Usselestroll CL harga entry\n🟢 Selfie 2X");
  ok("🟡 + catatan 'CL harga entry'", k.baris[0]?.hasil === "kuning" && (k.baris[0]?.catatan ?? "").startsWith("CL"), JSON.stringify(k.baris[0]));
}

// ---------------------------------------------------------------------------
console.log("\n10. PORSI JUAL — rencana mereka tidak pernah menulisnya");
{
  const t3 = lengkapiPorsi([{ mc: 1, harga: null, porsiJual: null }, { mc: 2, harga: null, porsiJual: null }, { mc: 3, harga: null, porsiJual: null }]);
  const sisa = t3.reduce((s, x) => s * (1 - (x.porsiJual ?? 0)), 1);
  ok("3 TP → moonbag tersisa 25 %", Math.abs(sisa - 0.25) < 0.01, sisa.toFixed(3));
  const t1 = lengkapiPorsi([{ mc: 1, harga: null, porsiJual: null }]);
  ok("1 TP → jual 75 %", Math.abs((t1[0]!.porsiJual ?? 0) - 0.75) < 0.001, String(t1[0]?.porsiJual));
}

// ---------------------------------------------------------------------------
console.log("\n11. PILIH ZONA — urutan kewenangan & BPg (Gas tanpa zona) paper saja");
{
  const kosong = bacaInstruksiPemilik("Pantau ini");
  const lcat = parsePlanBadi(`TRADING PLAN — $LCAT ${CA_LCAT}\nsupply 969,27M\nSKENARIO A — BELI DI SUPPORT:\n• Entri: MC $28–30K\n• Stop: close 15m di bawah MC $24,5K\n• TP1 $37K → TP2 $50K\nSKENARIO B — BELI SAAT BREAKOUT:\n• Entri: candle 15m CLOSE di atas MC $37,2K\n• Stop: close balik di bawah MC $33K\n• TP1 $50K`, "TOKEN HOT DI X", "badidogbot");
  const z1 = pilihZona(kosong, lcat);
  ok("kartu → BP zona dalam + BPa zona dangkal", z1.length === 2 && z1[0]!.varian === "BP" && z1[1]!.varian === "BPa", JSON.stringify(z1.map((x) => [x.varian, x.bawah])));
  ok("BP ambil $28-30K", z1[0]!.bawah === 28_000, String(z1[0]?.bawah));

  const z2 = pilihZona(bacaInstruksiPemilik("Entry Area 28k-30k"), null);
  ok("instruksi pemilik menang tanpa kartu", z2.length === 1 && z2[0]!.bawah === 28_000 && z2[0]!.varian === "BP");
  ok("tanpa TP/SL → sumberTpSl bawaan_grup", z2[0]!.sumberTpSl === "bawaan_grup", z2[0]!.sumberTpSl);

  const z3 = pilihZona(bacaInstruksiPemilik("Gas,,, high risk"), null);
  ok("'Gas' tanpa zona → varian BPg", z3.length === 1 && z3[0]!.varian === "BPg", JSON.stringify(z3.map((x) => x.varian)));
  ok("BPg BUKAN BP (tidak pernah live)", z3[0]!.varian !== "BP");
}

// ---------------------------------------------------------------------------
console.log("\n12. MESIN ANTRE — keputusan harga (murni, tanpa jaringan)");
{
  // Cermin logika `periksaSatu`: urutan pemeriksaan SL → gap bawah → di atas zona → di dalam zona.
  type Aksi = "batal_sl" | "gap_bawah" | "belum" | "isi";
  const putusan = (harga: number, bawah: number, atas: number, sl: number | null): Aksi =>
    sl !== null && harga < sl ? "batal_sl" : harga < bawah ? "gap_bawah" : harga > atas ? "belum" : "isi";

  const [B, A, SL] = [0.0000289, 0.000031, 0.0000253]; // LCAT $28-30K / SL $24,5K pada supply 969,27 jt
  ok("harga di dalam zona → ISI", putusan(0.0000300, B, A, SL) === "isi");
  ok("harga di atas zona → belum (tidak dikejar)", putusan(0.0000400, B, A, SL) === "belum");
  ok("gap menembus bawah zona tanpa isi → TIDAK isi, tetap antre", putusan(0.0000270, B, A, SL) === "gap_bawah");
  ok("harga kembali ke zona sesudah gap → ISI", putusan(0.0000295, B, A, SL) === "isi");
  ok("menembus SL rencana sebelum terisi → BATAL", putusan(0.0000240, B, A, SL) === "batal_sl");
  ok("SL diperiksa LEBIH DULU daripada gap", putusan(0.0000200, B, A, SL) === "batal_sl");
}

// ---------------------------------------------------------------------------
console.log("\n13. TABEL badi_plan — migrasi 093 & siklus status");
{
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  const kolom = (d.prepare("PRAGMA table_info(badi_plan)").all() as Array<{ name: string }>).map((r) => r.name);
  ok("tabel badi_plan ada", kolom.length > 0);
  for (const k of ["status", "varian", "zona_bawah", "harga_bawah", "sl_harga", "tp_json", "sumber_tp_sl", "jenis_skenario", "konfirmasi_close", "versi_aturan", "latensi_ms"]) {
    ok(`kolom ${k}`, kolom.includes(k));
  }
  ok("tabel peristiwa ada", (d.prepare("PRAGMA table_info(badi_plan_peristiwa)").all() as unknown[]).length > 0);

  const sisip = (msgId: number, varian: string, status: string): number => Number(d.prepare(
    `INSERT INTO badi_plan (pada_pesan, pada_terima, pada_antre, msg_id, sumber, ca, chain, varian, basis,
       zona_bawah, zona_atas, harga_bawah, harga_atas, tp_json, sumber_tp_sl, status, versi_aturan, versi_parser)
     VALUES (?, ?, ?, ?, 'call_grade_a', ?, 'solana', ?, 'mc', 28000, 30000, 0.0000289, 0.000031, '[]', 'plan', ?, 'BP-1', 'BP-parser-1')`,
  ).run(1, 1, 1, msgId, CA_LCAT, varian, status).lastInsertRowid);
  const id1 = sisip(3253, "BP", "ANTRE");
  ok("baris pertama masuk", id1 > 0);
  const ulang = d.prepare(
    `INSERT OR IGNORE INTO badi_plan (pada_pesan, pada_terima, pada_antre, msg_id, sumber, ca, chain, varian, basis,
       zona_bawah, zona_atas, harga_bawah, harga_atas, tp_json, sumber_tp_sl, status, versi_aturan, versi_parser)
     VALUES (1, 1, 1, 3253, 'call_grade_a', ?, 'solana', 'BP', 'mc', 28000, 30000, 0.0000289, 0.000031, '[]', 'plan', 'ANTRE', 'BP-1', 'BP-parser-1')`,
  ).run(CA_LCAT);
  ok("pesan yang sama tidak menggandakan rencana (idempoten)", ulang.changes === 0);
  sisip(3253, "BPa", "ANTRE");
  ok("varian berbeda pada pesan yang sama BOLEH", (d.prepare("SELECT COUNT(*) n FROM badi_plan WHERE msg_id = 3253").get() as { n: number }).n === 2);

  // rencana pengganti untuk token yang sama
  const id2 = sisip(3296, "BP", "ANTRE");
  d.prepare("UPDATE badi_plan SET status = 'BATAL', alasan = ? WHERE ca = ? AND varian = 'BP' AND status = 'ANTRE' AND id <> ?").run(`digantikan #${id2}`, CA_LCAT, id2);
  const antre = d.prepare("SELECT COUNT(*) n FROM badi_plan WHERE ca = ? AND varian = 'BP' AND status = 'ANTRE'").get(CA_LCAT) as { n: number };
  ok("rencana baru menggantikan yang lama → sisa satu ANTRE", antre.n === 1, String(antre.n));
  ok("yang lama jadi BATAL dengan alasan", (d.prepare("SELECT alasan FROM badi_plan WHERE id = ?").get(id1) as { alasan: string }).alasan.startsWith("digantikan"));
  d.close();
}

// ---------------------------------------------------------------------------
console.log("\n14. SAKLAR LIVE — mati = tidak ada jalur live untuk BP");
{
  // Gerbang live sesungguhnya ada di eksekutorLive: `varianLiveUntuk(chain).includes(varian)` +
  // `modalVarianUsd[varian]`. Di sini ditiru persis dengan bentuk config yang dipasang/dicabut
  // `scripts/pasang-badi-plan.cjs`, tanpa menyentuh jaringan atau wallet.
  const varianLiveUntuk = (g: { varian: string[]; varianChain: Record<string, string[]> }, chain: string): string[] => g.varianChain[chain] ?? g.varian;
  const modalUntuk = (g: { modalVarianUsd: Record<string, number>; modalChainUsd: Record<string, number>; modalPerPosisiUsd: number }, chain: string, varian: string): number =>
    g.modalVarianUsd[varian] ?? g.modalChainUsd[chain] ?? g.modalPerPosisiUsd;

  const mati = { varian: ["PT"], varianChain: { solana: ["PT"] }, modalVarianUsd: { PT: 40 }, modalChainUsd: {}, modalPerPosisiUsd: 10 };
  ok("saklar MATI: BP tidak di jalur live", !varianLiveUntuk(mati, "solana").includes("BP"));
  ok("saklar MATI: BPa & BPg juga tidak", !varianLiveUntuk(mati, "solana").includes("BPa") && !varianLiveUntuk(mati, "solana").includes("BPg"));
  ok("saklar MATI: varian live lain (PT) tidak berubah", varianLiveUntuk(mati, "solana").includes("PT") && modalUntuk(mati, "solana", "PT") === 40);

  const hidup = { varian: ["PT"], varianChain: { solana: ["PT", "BP"] }, modalVarianUsd: { PT: 40, BP: 20 }, modalChainUsd: {}, modalPerPosisiUsd: 10 };
  ok("saklar HIDUP: BP di jalur live", varianLiveUntuk(hidup, "solana").includes("BP"));
  ok("saklar HIDUP: modal BP tepat $20", modalUntuk(hidup, "solana", "BP") === 20, String(modalUntuk(hidup, "solana", "BP")));
  ok("saklar HIDUP: BPa & BPg TETAP paper", !varianLiveUntuk(hidup, "solana").includes("BPa") && !varianLiveUntuk(hidup, "solana").includes("BPg"));
  ok("saklar HIDUP: PT tidak ikut berubah", modalUntuk(hidup, "solana", "PT") === 40);
  ok("saklar HIDUP: hanya SATU varian BP yang bisa memicu beli", varianLiveUntuk(hidup, "solana").filter((v) => v.startsWith("BP")).length === 1);
}

// ---------------------------------------------------------------------------
console.log("\n15. FIBONACCI — label saja (tidak pernah mengubah keputusan)");
{
  const f = levelFibonacci(100, 200);
  ok("4 level", f.length === 4, String(f.length));
  ok("0,618 dari 100→200 = 138,2", Math.abs(f[2]!.harga - 138.2) < 0.001, String(f[2]?.harga));
  ok("0,618 LEBIH RENDAH daripada 0,382", f[2]!.harga < f[0]!.harga);
  ok("impuls tidak sah → []", levelFibonacci(200, 100).length === 0);
  const bar = [{ ts: 1, harga: 100 }, { ts: 2, harga: 80 }, { ts: 3, harga: 160 }, { ts: 4, harga: 120 }];
  const imp = impulsTerakhir(bar, 4);
  ok("impuls terakhir 80 → 160", imp?.low === 80 && imp.high === 160, JSON.stringify(imp));
  ok("bar sesudah `pada` tidak ikut (tanpa look-ahead)", impulsTerakhir(bar, 2)?.high !== 160);
  ok("zona berimpit fib 0,618 → label", !!konfluensiFib(138, 139, f, 3), String(konfluensiFib(138, 139, f, 3)));
  ok("zona jauh dari fib → null", konfluensiFib(300, 310, f, 3) === null);
}

// ---------------------------------------------------------------------------
console.log("\n16. ATURAN BEKU BP_PLAN terdaftar");
{
  const a = ATURAN_BEKU.find((x) => x.nama === "BP_PLAN" && x.aktif);
  ok("BP_PLAN aktif ada", !!a);
  ok("versi BP-1", a?.versi === "BP-1", String(a?.versi));
  ok("modal $20 tercatat", a?.nilai.modalUsd === 20, String(a?.nilai.modalUsd));
  ok("bukan sekadar rancangan (dipakai kode)", a?.rancangan !== true);
  ok("kasus desain yang sudah dilihat diakui", (a?.kasusDesainDilihat ?? []).includes("LCAT"));
}

console.log(`\n${gagal === 0 ? "✅" : "❌"} ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
