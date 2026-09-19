// UJI KODE STATUS ALASAN (P-B) — "tidak terukur" dipecah jadi kode; NO_PATTERN ≠ LOLOS ≠ GAGAL; label tidak menaikkan skor.
// MURNI + SQLite in-memory, tanpa jaringan.   npx tsx src2/alat/uji-pipa-kode-status.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { KODE_STATUS, adalahKodeStatus, ringkasKode } from "../pipa/kodeStatus.js";
import { barisKodeStatus, kartuCekStandar, kirimKartuPipa, type TopikPipa } from "../pipa/kartu.js";
import { barisKodeRd, kartuRunnerDetection, nilaiRunnerDetection, rdTick, type KirimKartu } from "../pipa/runnerDetection.js";
import { gerbangBintang5, hitungSkorEntry, ringkasBintang5, SYARAT_B5, VERSI_RD, type CekRingkas } from "../pipa/skorMasuk.js";
import { hasil, takTerukur, berkode, type HasilMikro } from "../pipa/mikro/tipe.js";
import { cekEfisiensiTurun } from "../pipa/mikro/efisiensiTurun.js";
import { cekReclaim } from "../pipa/mikro/reclaim.js";
import { cekAbsorpsi } from "../pipa/mikro/absorpsi.js";
import { cekMemoriWallet } from "../pipa/mikro/memoriWallet.js";
import { vonisT0 } from "../pipa/corong.js";
import type { AlatKumpul, DataMikro } from "../pipa/mikro/kumpul.js";
import { dataBagus, KINI } from "./pipa-mikro-sintetis.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };

console.log("\n1. Kosakata kode");
{
  harap(KODE_STATUS.length === 10 && ["FETCH_FAILED", "WARMING_UP", "PARTIAL_COVERAGE", "STALE", "UNRESOLVED_CA", "UNSUPPORTED", "NOT_APPLICABLE", "NO_PATTERN", "FILTERED", "EXPIRED"].every(adalahKodeStatus), "sepuluh kode dari surat PM terdaftar");
  harap(!adalahKodeStatus("tidak terukur") && !adalahKodeStatus(null), "string lain bukan kode");
  harap(ringkasKode(["NO_PATTERN", "FETCH_FAILED", null, "FETCH_FAILED"]) === "FETCH_FAILED×2 · NO_PATTERN×1" && ringkasKode([]) === null, "ringkasKode: hitung + urutan stabil; kosong → null");
}

console.log("\n2. Tiap cek mikro membawa kode yang BENAR");
{
  const b = dataBagus("bsc", "0x" + "1".repeat(40));
  const kosong = cekAbsorpsi({ asOf: KINI, bin: [], seri: b.seri, pembeli: b.pembeli });
  harap(kosong.vonis === "UNKNOWN" && kosong.status === "FETCH_FAILED" && kosong.nilai === null, "absorpsi tanpa bin arus → UNKNOWN [FETCH_FAILED], nilai null (bukan 0)");
  const muda = cekReclaim({ asOf: KINI, lilin: b.lilin.slice(0, 3), bin: b.bin15 });
  harap(muda.vonis === "UNKNOWN" && muda.status === "WARMING_UP", "reclaim dengan 3 lilin → WARMING_UP (histori belum cukup)");
  harap(cekMemoriWallet({ asOf: KINI, pembeli: null }).status === "UNSUPPORTED", "memori wallet tanpa daftar pembeli → UNSUPPORTED");
  const solana = nilaiRunnerDetection(dataBagus("solana", "So1anaUjiKodeStatus1111111111111111111111111"));
  harap(solana.mikro.migrasiLikuiditas.status === "NOT_APPLICABLE" && solana.mikro.migrasiLikuiditas.nilai === null, "cek #7 di Solana → NOT_APPLICABLE (bukan UNKNOWN biasa)");
  const bagus = nilaiRunnerDetection(b);
  harap(Object.values(bagus.mikro).every((m) => m.vonis === "UNKNOWN" || m.status === undefined || m.status === "NO_PATTERN"), "cek bervonis tegas tidak membawa kode data-hilang");
  harap(Object.values(bagus.mikro).filter((m) => m.vonis === "UNKNOWN").every((m) => adalahKodeStatus(m.status)), "SEMUA cek UNKNOWN berkode (tidak ada 'tidak terukur' polos)");
  const semuaKosong: DataMikro = { ...b, bin5: [], bin15: [], lilin: [], seri: [], pembeli: null, pemegangLama: null, potretKini: null, potretLalu: null };
  const hk = nilaiRunnerDetection(semuaKosong);
  harap(Object.values(hk.mikro).every((m) => m.vonis === "UNKNOWN" && adalahKodeStatus(m.status)) && Object.values(hk.pelengkap).every((p) => p.nilai === null && adalahKodeStatus(p.status)), "data kosong total: 8 cek + 4 pelengkap semuanya UNKNOWN berkode");
}

console.log("\n3. NO_PATTERN: bukan LOLOS, bukan GAGAL; 'tanpa tekanan jual' bukan bukti absorpsi");
{
  // Periode net BELI saja → tidak ada tekanan jual untuk diserap
  const per = [1, 2, 3].map((i) => ({ t0: KINI - (4 - i) * 900_000, t1: KINI - (3 - i) * 900_000, hargaAwal: 1, hargaAkhir: 1.04, beliUsd: 9000, jualUsd: 500, depthAwal: 50_000, depthAkhir: 52_000 }));
  const e = cekEfisiensiTurun({ asOf: KINI, periode: per });
  harap(e.vonis === "UNKNOWN" && e.status === "NO_PATTERN" && e.nilai === null && e.label === "TANPA_TEKANAN_JUAL", `efisiensi turun tanpa periode net jual → ${e.vonis} ‹${e.status}› nilai ${e.nilai} (tidak menyumbang skor)`);
  let lempar = false; try { hasil("absorpsi", KINI, { status: "NO_PATTERN", nilai: 90, vonis: "LOLOS", label: "X", bukti: "x", cakupan: 1, mentah: {} }); } catch { lempar = true; }
  harap(lempar, "pabrik hasil() MENOLAK NO_PATTERN bervonis LOLOS");
  const L = (k: string): HasilMikro => hasil(k as never, KINI, { nilai: 85, vonis: "LOLOS", label: "OK", bukti: "ok", cakupan: 1, mentah: {} });
  const np = (k: string): HasilMikro => berkode("NO_PATTERN", takTerukur(k as never, KINI, "pola tidak terbentuk"));
  const ff = (k: string): HasilMikro => berkode("FETCH_FAILED", takTerukur(k as never, KINI, "gagal ambil"));
  const dasar = hitungSkorEntry("bsc", { absorpsi: 85, efisiensiTurun: 85, reclaim: 85, reakumulasi: 85, memoriWallet: 85, rotasiWallet: 80, migrasiLikuiditas: 80, likuiditasDasar: 80, trenHolder: 80, volumeTanpaHarga: 80, memoriPasar: 80 });
  const cekA: CekRingkas = { absorpsi: L("absorpsi"), reclaim: L("reclaim"), efisiensiTurun: np("efisiensiTurun"), reakumulasi: np("reakumulasi"), memoriWallet: L("memoriWallet") };
  const cekB: CekRingkas = { ...cekA, efisiensiTurun: ff("efisiensiTurun"), reakumulasi: ff("reakumulasi") };
  const rA = ringkasBintang5(cekA);
  harap(rA.lolos.length === 3 && rA.gagal.length === 0 && rA.unknown.length === 2 && rA.tanpaPola.length === 2, "2 cek NO_PATTERN: 3 LOLOS · 0 GAGAL · 2 ❔ — NO_PATTERN tidak masuk LOLOS maupun GAGAL");
  const gA = gerbangBintang5(dasar, cekA); const gB = gerbangBintang5(dasar, cekB);
  harap(gA.aksi === gB.aksi && gA.skor === gB.skor, `label NO_PATTERN vs FETCH_FAILED → aksi SAMA (${gA.aksi}) & skor SAMA: ganti label tidak menaikkan apa pun`);
  harap(["VALID_ENTRY", "HIGH_CONVICTION"].every((x) => gA.aksi !== x) && SYARAT_B5.validUnknownMaks === 1, "2 ❔ (walau NO_PATTERN) tetap GAGAL syarat ≤ 1 ❔ — RD-2 tidak dilonggarkan");
  const nakal: CekRingkas = { ...cekA, efisiensiTurun: { vonis: "LOLOS", label: "X", status: "NO_PATTERN" } };
  harap(ringkasBintang5(nakal).lolos.length === 3 && ringkasBintang5(nakal).unknown.includes("efisiensiTurun"), "pengaman: NO_PATTERN yang keliru bervonis LOLOS dihitung ❔, bukan LOLOS");
  harap(/pola tak terbentuk: 2/.test(rA.teks) && VERSI_RD === "PIPA-RD-2", "teks ★5 menyebut jumlah pola tak terbentuk; versi RD tidak berubah (aturan sama)");
}

console.log("\n4. Kartu + pipa_nilai");
{
  const b = dataBagus("bsc", "0x" + "2".repeat(40)); b.bin5 = []; b.bin15 = [];
  const h = nilaiRunnerDetection(b);
  const teks = kartuRunnerDetection({ symbol: "UJI", chain: "bsc", ca: b.ca }, h, { arah: null, delta: null, deret: [], catatan: null } as never, null);
  harap(/Kode alasan: .*FETCH_FAILED×\d+ \(#1/.test(teks) && /‹FETCH_FAILED›/.test(teks), "kartu RD: baris 'Kode alasan' ringkas + kode di tiap cek ❔");
  harap(barisKodeRd(nilaiRunnerDetection(dataBagus("bsc", b.ca))).every((x) => !/FETCH_FAILED/.test(x)), "data lengkap → tidak ada FETCH_FAILED di ringkasan");
  harap(barisKodeStatus([{ nama: "a" }, { nama: "b", status: null }]) === null, "tanpa kode → tidak ada baris tambahan");
  const v = vonisT0(null, null, "solana");
  harap(v.periksa.filter((p) => p.vonis === "UNKNOWN").every((p) => p.kode === "FETCH_FAILED") && v.vonis === "UNKNOWN", "T0 tanpa data: tiap baris ❔ berkode FETCH_FAILED; vonis tetap UNKNOWN");
  const kartuT0 = kartuCekStandar({ symbol: "U", chain: "solana", ca: "X", vonis: v.vonis, alasan: v.alasan, mc: null, liq: null, umurJam: null, jalur: null, scan: null, periksa: v.periksa, opsionalHilang: v.opsionalHilang });
  harap(/\[FETCH_FAILED\]/.test(kartuT0), "kartu cek standar menampilkan kode");

  const db = new Database(":memory:"); jalankanMigrasiKe(db);
  const terkirim: Array<{ topik: TopikPipa; teks: string }> = [];
  const kirim: KirimKartu = (d, topik, chain, ca, t, now) => kirimKartuPipa(d, topik, chain, ca, t, now, { tanpaDedup: true, kirim: (tp, x) => { terkirim.push({ topik: tp, teks: x }); } });
  const alatMati: AlatKumpul = { lilin: async () => { throw new Error("jaringan"); }, semuaPair: async () => { throw new Error("jaringan"); } };
  const ca = "0x" + "3".repeat(40);
  const id = Number(db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, symbol, status, n_sumber, vonis_t3, pada_t3, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, 'bsc', ?, ?, 'KS', 'T4_ANTRE', 3, 'LOLOS', ?, ?, ?, 'PIPA-1')").run(`bsc|${ca}|1`, ca, ca, KINI - 6e5, KINI - 6e5, KINI - 6e5).lastInsertRowid);
  await rdTick(KINI, undefined, db, alatMati, kirim, async (_d, t, asOf) => { const d = dataBagus("bsc", t.ca); d.asOf = asOf; d.bin5 = []; d.bin15 = []; return d; });
  const nilai = JSON.parse((db.prepare("SELECT nilai_json j FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T4'").get(id) as { j: string }).j) as { mikro: Record<string, { vonis: string; status: string | null }> };
  harap(nilai.mikro["absorpsi"]!.status === "FETCH_FAILED" && Object.values(nilai.mikro).filter((m) => m.vonis === "UNKNOWN").every((m) => adalahKodeStatus(m.status)), "pipa_nilai T4 menyimpan status tiap cek");
}

console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
process.exit(gagal === 0 ? 0 : 1);
