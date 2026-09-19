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
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { insertPosition, type PositionRow, type TokenRow } from "../db/repos.js";
import { ATURAN_BEKU } from "../keputusan/aturanVersi.js";
import { impulsTerakhir, konfluensiFib, levelFibonacci } from "../keputusan/support.js";
import {
  bacaCallGradeA, bacaInstruksiPemilik, bacaLevel, bacaSl, bacaTp, bacaZona, deteksiPembatalanBadi,
  gabungInstruksi, jenisSkenario, lengkapiPorsi, parsePlanBadi, parsePlanBadiSemua, uraiRingkasanHarian,
  bacaTigaZona, porsiAwalKeSisa,
} from "../belajar/badiPlan.js";
import {
  isiRencana, pakaiBukaPosisiUntukUji, pilihZona, pulihkanMengisiBasi, rekonsiliasiSetelahKlaim, type BarisPlan,
  perbaruiPorsiAntre, porsiDariRencana, porsiDariSkenario, rencanaBp, susunTpBaris, teksTpKartu, type TpBaris,
} from "../belajar/mesinBp.js";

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
  ok("versi BP-2 aktif", a?.versi === "BP-2", String(a?.versi));
  const bp1 = ATURAN_BEKU.find((x) => x.nama === "BP_PLAN" && x.versi === "BP-1");
  ok("BP-1 tetap terdaftar & beku (tidak aktif, nilainya utuh)", !!bp1 && !bp1.aktif && bp1.nilai.tpPorsiBawaan === 0.75 && bp1.dibekukanPada === Date.UTC(2026, 8, 18, 11, 30));
  ok("rationale BP-2 menyebut perintah pemilik & perubahan perilaku LIVE", (a?.rationale ?? "").includes("ikuti cara bot dia") && (a?.rationale ?? "").includes("PERUBAHAN PERILAKU LIVE"));
  ok("waktu pembekuan BP-2 nyata (tidak di masa depan)", (a?.dibekukanPada ?? Infinity) <= Date.now());
  ok("modal $20 tercatat", a?.nilai.modalUsd === 20, String(a?.nilai.modalUsd));
  ok("bukan sekadar rancangan (dipakai kode)", a?.rancangan !== true);
  ok("kasus desain yang sudah dilihat diakui", (a?.kasusDesainDilihat ?? []).includes("LCAT"));
}

// ---------------------------------------------------------------------------
console.log("\n17. FIXTURE DOG (PM-02 19 Sep 2026) — judul TANPA 'Skenario', SL berbasis close 1h/5m/15m, syarat apa adanya");
{
  // Header "TRADING PLAN" (gerbang RE_ADA_PLAN) + baris PERSIS seperti diberikan PM — caption asli tidak
  // tersedia di tmp-claude/, jadi header kartu ditambahkan supaya fixture menembus gerbang yang sama dengan
  // caption nyata (pola sama seperti fixture LCAT/ZEREBLAST di atas: judul "TRADING PLAN — $TICKER" lebih dulu).
  const CA_DOG = "9xQFtfCkwLmxvpZ8VZ5TPHDdSaGkbNc1JJi5T9RaZBxa";
  const dog = `📈 TRADING PLAN — $DOG ${CA_DOG}
A — Buy the base reclaim (priority utama — PALING defensible)
Entry: MC $130–145K (S1, double-bottom zone)
SL: 1h close < $115K …
TP1 $190K (+38%) · TP2 $240K (+76%) · TP3 $321K (ATH, +131%)
******************
Skenario B — Dip-buy hibernation (deep discount)
Entry: MC $105–115K (S2, hibernation range lows) — hanya kalau candle reversal + vol spike
SL: 1h close < $95K → risk ±10%
TP1 $140K · TP2 $190K · TP3 $240K`;
  const p = parsePlanBadi(dog, "TOKEN HOT DI X", "badidogbot");
  ok("rencana terbaca", !!p, String(p));
  ok("DUA skenario (judul 'A — ...' TANPA kata Skenario tetap terbaca)", p?.skenario.length === 2, String(p?.skenario.length));
  ok("skenario pertama kode A, zona $130-145K", p?.skenario[0]?.kode === "A" && p.skenario[0].mcBawah === 130_000, JSON.stringify([p?.skenario[0]?.kode, p?.skenario[0]?.mcBawah]));
  ok("skenario kedua kode B, zona $105-115K", p?.skenario[1]?.kode === "B" && p.skenario[1].mcBawah === 105_000, JSON.stringify([p?.skenario[1]?.kode, p?.skenario[1]?.mcBawah]));
  ok("B = TERDALAM (dip/deep discount, mcBawah 105K < A 130K)", p?.dalam?.kode === "B" && p.dalam.mcBawah === 105_000, JSON.stringify([p?.dalam?.kode, p?.dalam?.mcBawah]));
  ok("A = zona dangkal (pembanding BPa)", p?.dangkal?.kode === "A" && p.dangkal.mcBawah === 130_000, JSON.stringify([p?.dangkal?.kode, p?.dangkal?.mcBawah]));
  ok("jenis B = support (dip-buy / deep discount)", p?.dalam?.jenis === "support", String(p?.dalam?.jenis));
  ok("jenis A = breakout (base reclaim)", p?.dangkal?.jenis === "breakout", String(p?.dangkal?.jenis));

  ok("SL A 'SL: 1h close < $115K' → slBerbasisClose true", p?.dangkal?.slBerbasisClose === true);
  ok("SL A timeframe '1h'", p?.dangkal?.slCloseTf === "1h", String(p?.dangkal?.slCloseTf));
  ok("SL A level 115K", p?.dangkal?.sl?.mc === 115_000, String(p?.dangkal?.sl?.mc));
  ok("SL B 'SL: 1h close < $95K' → slBerbasisClose true, tf '1h'", p?.dalam?.slBerbasisClose === true && p.dalam.slCloseTf === "1h", JSON.stringify([p?.dalam?.slBerbasisClose, p?.dalam?.slCloseTf]));
  ok("SL B level 95K", p?.dalam?.sl?.mc === 95_000, String(p?.dalam?.sl?.mc));

  ok("TP A: 190K/240K/321K (kurung persen tidak ikut tertangkap)", JSON.stringify(p?.dangkal?.tp.map((t) => t.mc)) === JSON.stringify([190_000, 240_000, 321_000]), JSON.stringify(p?.dangkal?.tp.map((t) => t.mc)));
  ok("TP B: 140K/190K/240K", JSON.stringify(p?.dalam?.tp.map((t) => t.mc)) === JSON.stringify([140_000, 190_000, 240_000]), JSON.stringify(p?.dalam?.tp.map((t) => t.mc)));

  ok("syarat B 'candle reversal + vol spike' masuk apa adanya", (p?.dalam?.syarat ?? "").startsWith("candle reversal + vol spike"), String(p?.dalam?.syarat));

  // Bentuk lain "close" berbasis TF yang juga nyata dipakai grup: "5m close < $640K" (XP) dan urutan
  // Indonesia "close 15m di bawah" (LCAT, sudah diuji di bagian 4) — keduanya harus tetap dibaca TF-nya.
  const xp = parsePlanBadi(
    `Trading plan $XP\nA. Beli di support\nArea entri $600-620K\nSL: 5m close < $580K\nTP1 $700K`,
    "TOKEN HOT DI X", "badidogbot",
  );
  ok("'5m close < $580K' → slBerbasisClose true, tf '5m'", xp?.dalam?.slBerbasisClose === true && xp.dalam.slCloseTf === "5m", JSON.stringify([xp?.dalam?.slBerbasisClose, xp?.dalam?.slCloseTf]));

  // syarat "5m candle vol > $15K + price stabil 2 candle" (varian kalimat lain, bukan dari DOG) — dicatat
  // apa adanya, tidak dijadikan gerbang tambahan mesin.
  const volSyarat = parsePlanBadi(
    `Trading plan $VOLX\nA. Beli di support\nArea entri $50-55K\nSL: close 15m di bawah $45K\n5m candle vol > $15K + price stabil 2 candle sebelum entri\nTP1 $70K`,
    "TOKEN HOT DI X", "badidogbot",
  );
  ok("syarat '5m candle vol > $15K + price stabil 2 candle' masuk apa adanya", (volSyarat?.dalam?.syarat ?? "").startsWith("candle vol > $15K"), String(volSyarat?.dalam?.syarat));
}

// ---------------------------------------------------------------------------
console.log("\n18. PARSER: caption DIEDIT & pembatalan tetap terbaca (fungsi murni — hasil hanya bergantung teks apa adanya)");
{
  const asli = `Trading plan $EDIT\nA. Beli di support\nArea entri $80-90K\nSL: close 15m di bawah $70K\nTP1 $110K`;
  const diedit = `Trading plan $EDIT (REVISI)\nA. Beli di support\nArea entri $75-85K\nSL: close 15m di bawah $65K\nTP1 $105K`;
  const pAsli = parsePlanBadi(asli, "TOKEN HOT DI X", "badidogbot");
  const pEdit = parsePlanBadi(diedit, "TOKEN HOT DI X", "badidogbot");
  ok("caption asli terbaca $80-90K", pAsli?.dalam?.mcBawah === 80_000, String(pAsli?.dalam?.mcBawah));
  ok("caption SESUDAH diedit terbaca ANGKA BARU $75-85K (bukan angka lama)", pEdit?.dalam?.mcBawah === 75_000, String(pEdit?.dalam?.mcBawah));
  ok("SL ikut berubah ke angka revisi $65K", pEdit?.dalam?.sl?.mc === 65_000, String(pEdit?.dalam?.sl?.mc));

  const opsi = { pengirim: "anggota#ba34f5", pemilikGrup: PEMILIK };
  ok("'Skip' dari pemilik tetap terbaca sebagai pembatalan", deteksiPembatalanBadi("EDIT skip semua, salah baca chart", opsi).batal === true);
  ok("'batal' dari pemilik tetap terbaca sebagai pembatalan", deteksiPembatalanBadi("EDIT batal, salah token", opsi).batal === true);
  ok("pembatalan bersyarat pada caption yang diedit TETAP bukan pembatalan", deteksiPembatalanBadi("EDIT kalau gak reclaim 120k, batal aja", opsi).batal === false);
}

// ---------------------------------------------------------------------------
console.log("\n19. isiRencana — INJEKSI KEGAGALAN (PM-01b/PM-02): !pos BUKAN bukti 'belum terjadi apa-apa'");
{
  const dbUji = new Database(":memory:");
  jalankanMigrasiKe(dbUji);
  _pakaiDbUntukUji(dbUji); // SQLite in-memory terisolasi — TIDAK PERNAH menyentuh data/hunter.db

  const now = Date.now();
  const buatToken = (addr: string, symbol: string): number => Number(dbUji.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd, buys1h, sells1h, holder_count, source, status)
     VALUES ('solana', ?, ?, ?, ?, ?, ?, ?, 0.00003, 30000, 50000, 100000, 20000, 50, 30, 300, 'uji', 'WATCH')`,
  ).run(addr, addr + "-pair", symbol, symbol, now, now, now - 3600_000).lastInsertRowid);

  const buatRencana = (tokenId: number, ca: string, varian = "BP"): BarisPlan => {
    const id = Number(dbUji.prepare(
      `INSERT INTO badi_plan (pada_pesan, pada_terima, pada_antre, msg_id, sumber, ca, chain, token_id, ticker, varian, basis,
         zona_bawah, zona_atas, harga_bawah, harga_atas, sl_level, sl_harga, tp_json, sumber_tp_sl, status, versi_aturan, versi_parser)
       VALUES (?, ?, ?, ?, 'call_grade_a', ?, 'solana', ?, 'UJI19', ?, 'mc', 28000, 30000, 0.000028, 0.00003, 24500, 0.0000245, '[]', 'plan', 'ANTRE', 'BP-1', 'BP-parser-1')`,
    ).run(now, now, now, Math.floor(Math.random() * 1e9), ca, tokenId, varian).lastInsertRowid);
    return dbUji.prepare("SELECT * FROM badi_plan WHERE id = ?").get(id) as BarisPlan;
  };
  const statusDb = (id: number): { status: string; position_id: number | null } =>
    dbUji.prepare("SELECT status, position_id FROM badi_plan WHERE id = ?").get(id) as { status: string; position_id: number | null };
  const posisiUntukToken = (tokenId: number): number =>
    (dbUji.prepare("SELECT COUNT(*) n FROM positions WHERE token_id = ?").get(tokenId) as { n: number }).n;
  const tokenStub = (id: number, symbol: string): TokenRow => ({ id, symbol, chain: "solana", address: `addr-${id}` } as unknown as TokenRow);

  console.log("  19a. reject BERSIH sebelum efek (bukaPosisiUji mengembalikan null, TIDAK melempar) → kembali ANTRE");
  {
    const tokenId = buatToken("CA19A", "UJI19A");
    const b = buatRencana(tokenId, "CA19A");
    let panggilan = 0;
    pakaiBukaPosisiUntukUji(async () => { panggilan++; return null; });
    await isiRencana(b, tokenStub(tokenId, "UJI19A"), 0.000029, 29000);
    const s = statusDb(b.id);
    ok("19a status kembali ANTRE", s.status === "ANTRE", JSON.stringify(s));
    ok("19a position_id tetap null", s.position_id === null, JSON.stringify(s));
    ok("19a bukaPosisiUji dipanggil TEPAT SEKALI", panggilan === 1, String(panggilan));
    ok("19a TIDAK ADA posisi tercipta untuk token ini", posisiUntukToken(tokenId) === 0, String(posisiUntukToken(tokenId)));
  }

  console.log("  19b. efek SUKSES (posisi tercipta) lalu MELEMPAR → TIDAK diantre ulang, tertaut ke posisi, TIDAK dibeli dua kali");
  {
    const tokenId = buatToken("CA19B", "UJI19B");
    const b = buatRencana(tokenId, "CA19B");
    let panggilan = 0;
    pakaiBukaPosisiUntukUji(async (token) => {
      panggilan++;
      // Efek NYATA ditulis ke DB SEBELUM melempar — persis pola bukaPosisi() asli (insertPosition + tag
      // varian_posisi_<id> segera di awal), lalu langkah SESUDAHNYA (mis. kvSetJson jejak fidelitas) gagal.
      // Inilah bentuk konkret insiden DOG: `!pos` di isiRencana tidak boleh dibaca "belum terjadi apa-apa".
      const pos = insertPosition({ tokenId: token.id, proposalId: null, capitalUsd: 20, slPct: 50, tpJson: "[]", trailingPct: null, progressionStep: 0 });
      dbUji.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(`varian_posisi_${pos.id}`, "BP");
      dbUji.prepare("UPDATE positions SET avg_entry_price = 1.0, tokens_qty = 10, invested_usd = 20 WHERE id = ?").run(pos.id);
      throw new Error("uji: melempar sesudah efek (mis. kvSetJson jejak fidelitas gagal)");
    });
    await isiRencana(b, tokenStub(tokenId, "UJI19B"), 0.000029, 29000);
    const s = statusDb(b.id);
    ok("19b status TERISI (bukan ANTRE)", s.status === "TERISI", JSON.stringify(s));
    ok("19b position_id tertaut ke posisi yang terbentuk", s.position_id !== null, JSON.stringify(s));
    ok("19b bukaPosisiUji dipanggil TEPAT SEKALI", panggilan === 1, String(panggilan));
    ok("19b HANYA SATU posisi untuk token ini (tidak diantre ulang → tidak dibeli dua kali)", posisiUntukToken(tokenId) === 1, String(posisiUntukToken(tokenId)));
  }
  pakaiBukaPosisiUntukUji(null); // baris 19c/19d tidak lewat isiRencana lagi, tapi bersihkan seperti kebiasaan uji lain

  console.log("  19c. baris MENGISI YATIM (proses lama berhenti sebelum menutup status) → direkonsiliasi saat tick berikutnya, BUKAN otomatis ANTRE");
  {
    // (i) posisi SUDAH terbentuk sebelum "crash" (dibuka SESUDAH klaim) → ditemukan & ditautkan.
    const tokenId = buatToken("CA19C1", "UJI19C1");
    const b = buatRencana(tokenId, "CA19C1");
    const posLama = insertPosition({ tokenId, proposalId: null, capitalUsd: 20, slPct: 50, tpJson: "[]", trailingPct: null, progressionStep: 0 });
    dbUji.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(`varian_posisi_${posLama.id}`, "BP");
    const tsKlaim = now - 4 * 60_000; // 4 menit lalu — lewat ambang basi (3 menit)
    dbUji.prepare("UPDATE badi_plan SET status = 'MENGISI', pada_klaim = ? WHERE id = ?").run(tsKlaim, b.id);
    dbUji.prepare("UPDATE positions SET opened_at = ? WHERE id = ?").run(tsKlaim + 500, posLama.id);
    pulihkanMengisiBasi(now);
    const s1 = statusDb(b.id);
    ok("19c(i) direkonsiliasi → TERISI", s1.status === "TERISI", JSON.stringify(s1));
    ok("19c(i) ditautkan ke posisi yang SUDAH ADA (bukan posisi baru)", s1.position_id === posLama.id, JSON.stringify(s1));
    ok("19c(i) TIDAK ada posisi kedua tercipta", posisiUntukToken(tokenId) === 1, String(posisiUntukToken(tokenId)));

    // (ii) TIDAK ada posisi ditemukan — status tak bisa dipastikan → PERLU_CEK, TIDAK diantre ulang otomatis.
    const tokenId2 = buatToken("CA19C2", "UJI19C2");
    const b2 = buatRencana(tokenId2, "CA19C2");
    dbUji.prepare("UPDATE badi_plan SET status = 'MENGISI', pada_klaim = ? WHERE id = ?").run(now - 4 * 60_000, b2.id);
    pulihkanMengisiBasi(now);
    const s2 = statusDb(b2.id);
    ok("19c(ii) tanpa posisi cocok → PERLU_CEK (BUKAN ANTRE — tidak diantre ulang buta)", s2.status === "PERLU_CEK", JSON.stringify(s2));

    // (iii) baris MENGISI yang MASIH BARU (belum lewat ambang basi) TIDAK disentuh — proses lama mungkin
    // masih sungguhan berjalan, bukan yatim.
    const tokenId3 = buatToken("CA19C3", "UJI19C3");
    const b3 = buatRencana(tokenId3, "CA19C3");
    dbUji.prepare("UPDATE badi_plan SET status = 'MENGISI', pada_klaim = ? WHERE id = ?").run(now - 30_000, b3.id);
    pulihkanMengisiBasi(now);
    const s3 = statusDb(b3.id);
    ok("19c(iii) MENGISI yang masih baru (30 dtk) TIDAK disentuh (belum basi)", s3.status === "MENGISI", JSON.stringify(s3));
  }

  console.log("  19d. pemanggil LAMA yang selesai BELAKANGAN (sesudah pemanggil/rekonsiliasi lain memutuskan) TIDAK menimpa");
  {
    const tokenId = buatToken("CA19D", "UJI19D");
    const b = buatRencana(tokenId, "CA19D");
    const posBenar = insertPosition({ tokenId, proposalId: null, capitalUsd: 20, slPct: 50, tpJson: "[]", trailingPct: null, progressionStep: 0 });
    dbUji.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(`varian_posisi_${posBenar.id}`, "BP");
    const tsKlaim = now - 10 * 60_000;
    dbUji.prepare("UPDATE badi_plan SET status = 'MENGISI', pada_klaim = ? WHERE id = ?").run(tsKlaim, b.id);
    // pemanggil "baru" (mis. pulihkanMengisiBasi tick berikutnya) memutuskan lebih dulu → tertaut TERISI.
    rekonsiliasiSetelahKlaim(b, tsKlaim, "uji: pemanggil baru");
    const sBaru = statusDb(b.id);
    ok("19d pemanggil baru menautkan TERISI", sBaru.status === "TERISI" && sBaru.position_id === posBenar.id, JSON.stringify(sBaru));
    // pemanggil "lama" (tick yang menggantung lebih dulu tapi baru SEKARANG selesai, memakai snapshot lama
    // yang sama) mencoba lagi — tulisannya harus GAGAL (dijaga `WHERE status = 'MENGISI'`, sudah bukan MENGISI).
    rekonsiliasiSetelahKlaim(b, tsKlaim, "uji: pemanggil lama (usang, menyusul belakangan)");
    const sLama = statusDb(b.id);
    ok("19d pemanggil lama TIDAK menimpa (status & position_id tetap sama seperti keputusan pemanggil baru)",
      sLama.status === sBaru.status && sLama.position_id === sBaru.position_id, JSON.stringify(sLama));
    ok("19d TIDAK ada posisi kedua tercipta dari pemanggil lama", posisiUntukToken(tokenId) === 1, String(posisiUntukToken(tokenId)));
  }

  // -------------------------------------------------------------------------
  console.log("\n20. BP-2 — FORMAT TIGA ZONA bot MEMEBADI ($COINCAT 19 Sep): porsi TP mengikuti rencana mereka");
  {
    const CA_CC = "98XfXyhDpit1UbVnZ8WK3wQzcn4TsdxG6Ymx1UVUMgDR";
    const TABEL = [
      "TRADING PLAN - $COINCAT", `CA: ${CA_CC}`,
      "Entry Zones (Market Cap basis)",
      "| Zone | MC Range | Price Est. | Rationale |",
      "| Aggressive | $140K-$155K | $0.000140-$0.000155 | Near VWAP + 50% retrace dari ATH, higher low support |",
      "| Standard | $125K-$140K | $0.000125-$0.000140 | Sweet spot - 0.618 fib retrace, volume cluster |",
      "| Conservative | **$110K |",
      "| Conservative | $110K-$125K | $0.000110-$0.000125 | 0.786 fib, ATL second base + trendline support |",
      "Invalidation / Stop Loss",
      "| Hard SL | $95K | ~$0.000095 | Break VWAP + lower low (structure broken) |",
      "| Soft SL | $105K | ~$0.000105 | Break trendline naik, volume spike sell |",
      "Take Profit Targets",
      "| TP1 | $200K | ~$0.000200 | 1.5:1 | Sell 30% - retest ATH zone |",
      "| TP2 | $280K | ~$0.000280 | 2.5:1 | Sell 30% - 1.38x ATH, extension fib 1.618 |",
      "| TP3 | $400K | ~$0.000400 | 4:1 | Sell 25% |",
      "| Runner | $500K+ | ~$0.000500+ | 6:1+ | 15% - trail SL ke breakeven after TP2 |",
      "Position Sizing & Risk", "- Max allocation: 2-3% portfolio",
    ].join("\n");
    const tz = bacaTigaZona(TABEL);
    ok("tiga zona terbaca (Aggressive/Standard/Conservative)", tz?.zona.map((z) => z.nama).join() === "aggressive,standard,conservative", JSON.stringify(tz?.zona));
    ok("rentang MC, bukan kolom Price Est.", tz?.zona[0]?.bawah === 140_000 && tz.zona[0].atas === 155_000 && tz.zona[2]?.bawah === 110_000 && tz.zona[2].atas === 125_000, JSON.stringify(tz?.zona));
    ok("baris terpotong '| Conservative | **$110K |' tidak merusak zona", tz?.zona.filter((z) => z.nama === "conservative").length === 1);
    ok("rationale ikut dicatat", (tz?.zona[1]?.rationale ?? "").includes("0.618 fib"), String(tz?.zona[1]?.rationale));
    ok("Hard SL $95K · Soft SL $105K", tz?.hardSl === 95_000 && tz.softSl === 105_000, `${tz?.hardSl}/${tz?.softSl}`);
    ok("TP $200K/$280K/$400K dengan porsi 30/30/25", JSON.stringify(tz?.tp) === JSON.stringify([{ n: 1, level: 200_000, porsiAwal: 0.3 }, { n: 2, level: 280_000, porsiAwal: 0.3 }, { n: 3, level: 400_000, porsiAwal: 0.25 }]), JSON.stringify(tz?.tp));
    ok("Runner 15 % · breakeven sesudah TP2", tz?.runnerPorsi === 0.15 && tz.runnerBeSetelahTp === 2, `${tz?.runnerPorsi}/${tz?.runnerBeSetelahTp}`);

    const p = parsePlanBadi(TABEL, "General", "badidogbot");
    ok("rencana terbaca, CA & ticker benar", p?.ca === CA_CC && p.ticker === "COINCAT", `${p?.ca} ${p?.ticker}`);
    ok("zona TERDALAM = Conservative $110–125K, jenis support", p?.dalam?.kode === "conservative" && p.dalam.jenis === "support" && p.dalam.mcBawah === 110_000 && p.dalam.mcAtas === 125_000, JSON.stringify(p?.dalam));
    ok("pembanding BPa = Aggressive", p?.dangkal?.kode === "aggressive", String(p?.dangkal?.kode));
    ok("SL = HARD SL $95K; Soft SL hanya label", p?.dalam?.sl?.mc === 95_000 && p.dalam.softSl === 105_000, JSON.stringify(p?.dalam?.sl));
    ok("TP/SL bersumber 'plan', basis mc, parser BP-parser-2", p?.sumberTpSl === "plan" && p.basis === "mc" && p.versiParser === "BP-parser-2");
    const pr = porsiDariSkenario(p?.dalam);
    ok("porsi rencana terbawa ke skenario", JSON.stringify(pr?.porsiAwal) === "[0.3,0.3,0.25]" && pr?.runnerBeSetelahTp === 2 && pr.softSl === 105_000, JSON.stringify(pr));

    const BEBAS = "Entry zones $KUCING\nAggressive: $140K-$155K near VWAP\nStandard: $125K - $140K 0.618 fib\nConservative: 110-125K 0.786 fib\nHard SL: $95K\nSoft SL $105K\nTP1 $200K sell 30%\nTP2 $280K jual 30%\nTP3 $400K sell 25%\nRunner 15%, SL ke BE setelah TP2";
    const tb = bacaTigaZona(BEBAS);
    ok("format teks bebas (tanpa '|') terbaca sama", tb?.zona.length === 3 && tb.zona[2]?.bawah === 110_000 && tb.hardSl === 95_000 && tb.tp.map((t) => t.porsiAwal).join() === "0.3,0.3,0.25" && tb.runnerBeSetelahTp === 2, JSON.stringify(tb));
    const tanpaPorsi = bacaTigaZona(BEBAS.replace(/ (sell|jual) \d+%/g, ""));
    ok("rencana tiga zona TANPA 'Sell n%' → porsi null (tidak dikarang)", tanpaPorsi?.tp.every((t) => t.porsiAwal === null) === true);
    const sebagian = bacaTigaZona(BEBAS.replace("TP3 $400K sell 25%", "TP3 $400K"));
    ok("porsi hanya di sebagian TP → dianggap tidak ditulis", sebagian?.tp.every((t) => t.porsiAwal === null) === true);
    ok("rencana format LAMA bukan format tiga zona", bacaTigaZona("SKENARIO A - beli di support\nEntri: MC $28-30K\nStop: $24,5K\nTP1 $34K TP2 $40K") === null);

    // porsi = persen kuantitas AWAL
    const dariSisa = porsiAwalKeSisa([0.3, 0.3, 0.25]);
    ok("30/30/25 dari awal → dari-sisa 0,30 / 0,4286 / 0,625", JSON.stringify(dariSisa) === "[0.3,0.4286,0.625]", JSON.stringify(dariSisa));
    let qty = 100; const jual: number[] = [];
    for (const d of dariSisa) { const j = qty * d; jual.push(Math.round(j * 10) / 10); qty -= j; }
    ok("simulasi 100 token: terjual 30 + 30 + 25 = 85, sisa 15 (BUKAN persen dari sisa)", jual.join() === "30,30,25" && Math.abs(qty - 15) < 0.05, `${jual.join()} sisa ${qty.toFixed(2)}`);

    const zona = pilihZona(bacaInstruksiPemilik(""), p!);
    const zBp = zona.find((z) => z.varian === "BP")!;
    ok("pilihZona: BP = Conservative, porsi rencana ikut", zBp.bawah === 110_000 && JSON.stringify(zBp.porsi?.porsiAwal) === "[0.3,0.3,0.25]" && zBp.slLevel === 95_000, JSON.stringify(zBp));
    const supply = 1e9;
    const tpBaru = susunTpBaris(zBp.tp, (lvl) => lvl / supply, zBp.porsi ?? null);
    ok("tp_json: porsiJual dari-sisa + porsiAwal + meta di elemen pertama", tpBaru.map((t) => t.porsiJual).join() === "0.3,0.4286,0.625" && tpBaru[0]!.runnerBeSetelahTp === 2 && tpBaru[0]!.softSlLevel === 105_000 && porsiDariRencana(tpBaru), JSON.stringify(tpBaru));
    ok("kartu menulis porsi rencana + runner + BE", teksTpKartu(tpBaru, (n) => `$${n}`).includes("jual 30%") && teksTpKartu(tpBaru, (n) => `$${n}`).includes("runner 15%") && teksTpKartu(tpBaru, (n) => `$${n}`).includes("breakeven sesudah TP2"));

    const tokenId = buatToken(CA_CC, "COINCAT");
    const barisDengan = (tp: TpBaris[], status = "ANTRE"): BarisPlan => {
      const id = Number(dbUji.prepare(
        `INSERT INTO badi_plan (pada_pesan, pada_terima, pada_antre, msg_id, sumber, ca, chain, token_id, ticker, varian, basis, supply,
           zona_bawah, zona_atas, harga_bawah, harga_atas, sl_level, sl_harga, tp_json, sumber_tp_sl, status, versi_aturan, versi_parser)
         VALUES (?, ?, ?, ?, 'call_grade_a', ?, 'solana', ?, 'COINCAT', 'BP', 'mc', 1e9, 110000, 125000, 0.00011, 0.000125, 95000, 0.000095, ?, 'plan', ?, 'BP-2', 'BP-parser-2')`,
      ).run(now, now, now, Math.floor(Math.random() * 1e9), CA_CC, tokenId, JSON.stringify(tp), status).lastInsertRowid);
      return dbUji.prepare("SELECT * FROM badi_plan WHERE id = ?").get(id) as BarisPlan;
    };
    const bBaru = barisDengan(tpBaru);
    const rb = rencanaBp(bBaru, 0.00012, 20, now);
    ok("rencanaBp: jualPorsi PERSIS konversi 30/30/25 dari kuantitas awal", rb.tps.map((t) => t.jualPorsi).join() === "0.3,0.4286,0.625", JSON.stringify(rb.tps));
    ok("rencanaBp: SL = Hard SL rencana", rb.slStrukturalPrice === 0.000095 && Math.abs(rb.slPct - (1 - 0.000095 / 0.00012) * 100) < 1e-6, String(rb.slPct));
    ok("catatan rencana menyebut porsi DARI RENCANA + BE sesudah TP2", rb.catatan.join(" ").includes("Porsi DARI RENCANA") && rb.catatan.join(" ").includes("breakeven sesudah TP2"));

    // rencana LAMA tanpa porsi → perilaku lama
    const lama = parsePlanBadi(`TRADING PLAN - $LCAT\nCA: ${CA_LCAT}\nSKENARIO A - BELI DI SUPPORT\nEntri: MC $28-30K\nStop: MC $24,5K\nTP1 $34K TP2 $40K TP3 $50K`, "TOKEN HOT DI X", "badidogbot");
    ok("rencana lama: tidak ada porsi rencana", porsiDariSkenario(lama?.dalam) === null && lama?.dalam?.mcBawah === 28_000);
    const zLama = pilihZona(bacaInstruksiPemilik(""), lama!).find((z) => z.varian === "BP")!;
    const tpLama = susunTpBaris(zLama.tp, (lvl) => lvl / supply, zLama.porsi ?? null);
    const acuan = lengkapiPorsi(zLama.tp.map(() => ({ mc: null, harga: null, porsiJual: null }))).map((t) => t.porsiJual);
    ok("rencana lama: porsi = lengkapiPorsi (75 % dibagi rata, moonbag 25 %) — perilaku BP-1 utuh", JSON.stringify(tpLama.map((t) => t.porsiJual)) === JSON.stringify(acuan) && !porsiDariRencana(tpLama) && tpLama.every((t) => t.porsiAwal === undefined), JSON.stringify(tpLama));
    ok("rencana lama: kartu menulis 'porsi bawaan'", teksTpKartu(tpLama, (n) => `$${n}`).includes("porsi bawaan"));
    ok("rencana lama: catatan rencanaBp menulis 'Porsi bawaan'", rencanaBp(barisDengan(tpLama), 0.00012, 20, now).catatan.join(" ").includes("Porsi bawaan"));

    // isiRencana: BE sesudah TP2 → kv uji_posisi (trailing + lantai impas sesudah TP2, tanpa time-stop)
    const bukaTiruan = async (token: TokenRow): Promise<PositionRow> => {
      const pos = insertPosition({ tokenId: token.id, proposalId: null, capitalUsd: 20, slPct: 20, tpJson: "[]", trailingPct: 40, progressionStep: 0 });
      dbUji.prepare("UPDATE positions SET avg_entry_price = 0.00012, tokens_qty = 10, invested_usd = 20 WHERE id = ?").run(pos.id);
      return dbUji.prepare("SELECT * FROM positions WHERE id = ?").get(pos.id) as PositionRow;
    };
    pakaiBukaPosisiUntukUji(bukaTiruan as never);
    await isiRencana(bBaru, tokenStub(tokenId, "COINCAT"), 0.00012, 120_000);
    const sBaru = statusDb(bBaru.id);
    const kvBaru = dbUji.prepare("SELECT value FROM kv WHERE key = ?").get(`uji_posisi_${sBaru.position_id}`) as { value: string } | undefined;
    const u = kvBaru ? JSON.parse(kvBaru.value) as { trailingSetelahTp: number; lantaiProfitPct: number; timeStopMenit: number; minNaikPct: number } : null;
    ok("TERISI + uji_posisi: trailingSetelahTp 2, lantai impas 0 %, time-stop mati", sBaru.status === "TERISI" && u?.trailingSetelahTp === 2 && u.lantaiProfitPct === 0 && u.timeStopMenit >= 1e9 && u.minNaikPct <= -1e9, JSON.stringify(u));
    const bLama = barisDengan(tpLama);
    await isiRencana(bLama, tokenStub(tokenId, "COINCAT"), 0.00012, 120_000);
    const sLama2 = statusDb(bLama.id);
    ok("rencana lama TERISI TANPA uji_posisi (perilaku BP-1: tidak diisi)", sLama2.status === "TERISI" && dbUji.prepare("SELECT 1 FROM kv WHERE key = ?").get(`uji_posisi_${sLama2.position_id}`) === undefined);
    pakaiBukaPosisiUntukUji(null);

    // alat bp-perbarui-porsi: hanya ANTRE
    const bAntre = barisDengan(tpLama);
    const kering = perbaruiPorsiAntre(bAntre.id, [30, 30, 25], 2, true);
    ok("--kering tidak mengubah baris", kering.ok && (dbUji.prepare("SELECT tp_json FROM badi_plan WHERE id = ?").get(bAntre.id) as { tp_json: string }).tp_json === JSON.stringify(tpLama), kering.pesan);
    const h = perbaruiPorsiAntre(bAntre.id, [30, 30, 25], 2);
    const tpSesudah = JSON.parse((dbUji.prepare("SELECT tp_json FROM badi_plan WHERE id = ?").get(bAntre.id) as { tp_json: string }).tp_json) as TpBaris[];
    ok("baris ANTRE diperbarui: 30/30/25 dari awal, BE sesudah TP2, level & harga TP utuh", h.ok && tpSesudah.map((t) => t.porsiJual).join() === "0.3,0.4286,0.625" && tpSesudah[0]!.runnerBeSetelahTp === 2 && tpSesudah.map((t) => t.level).join() === tpLama.map((t) => t.level).join() && tpSesudah.map((t) => t.harga).join() === tpLama.map((t) => t.harga).join(), h.pesan);
    ok("status tetap ANTRE, SL tidak disentuh", statusDb(bAntre.id).status === "ANTRE" && (dbUji.prepare("SELECT sl_level FROM badi_plan WHERE id = ?").get(bAntre.id) as { sl_level: number }).sl_level === 95_000);
    const hTerisi = perbaruiPorsiAntre(bLama.id, [30, 30, 25], 2);
    ok("baris TERISI DITOLAK (posisi terbuka tidak disentuh)", !hTerisi.ok && hTerisi.pesan.includes("TERISI") && (dbUji.prepare("SELECT tp_json FROM badi_plan WHERE id = ?").get(bLama.id) as { tp_json: string }).tp_json === JSON.stringify(tpLama), hTerisi.pesan);
    ok("jumlah porsi ≠ jumlah TP → ditolak", !perbaruiPorsiAntre(bAntre.id, [50, 50], null).ok);
    ok("total porsi > 100 % → ditolak", !perbaruiPorsiAntre(bAntre.id, [50, 40, 30], null).ok);
    ok("id tidak ada → ditolak", !perbaruiPorsiAntre(999_999, [30, 30, 25], 2).ok);
  }

  _pakaiDbUntukUji(null); // lepaskan DB uji — jangan bocor ke pemanggil lain di proses yang sama
}

console.log(`\n${gagal === 0 ? "✅" : "❌"} ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
