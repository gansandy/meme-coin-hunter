// UJI PIPA-DEEP-2 — cakupan parsial top10Lahir / bundlerDana, BUY_NOW = "RISIKO RENDAH — bukan sinyal entry". MURNI + cache in-memory.
//   npx tsx src2/alat/uji-pipa-deep2.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { barisKartuDeep, deepUntukToken, labelRekomendasi, nilaiDeep, putusanDeepT1, PENDUKUNG_HIDDEN_SUPPLY, VERSI_DEEP, type DevDeep, type HolderDeep, type KlienDeep, type MasukanDeep } from "../pipa/deepAnalysis.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const NOW = Math.floor(Date.UTC(2026, 8, 19, 12) / 1000); const JAM = 3600; const HARI = 86_400;
const TOKEN_LAHIR = NOW - 10 * JAM; const tua = NOW - 200 * HARI; const FRESH = TOKEN_LAHIR + JAM;
const h = (i: number, x: Partial<HolderDeep> = {}): HolderDeep => ({ alamat: `W${i}`, pctSupply: 1.5, pool: false, saldoSol: 50, lahirDetik: tua, funder: `F${i}`, buyTx: 3, sellTx: 0, jualPctPosisi: 0, terjualPctSupply: 0, transferIn: false, sumberTransfer: null, transferInDetik: null, programPemilik: "11111111111111111111111111111111", ...x });
const dev: DevDeep = { alamat: "DEV", lahirDetik: NOW - 120 * HARI, funder: "FD", nPenerimaFunder: null, nTokenDibuat: 2 };
const M = (ubah: (i: number) => Partial<HolderDeep> = () => ({}), x: Partial<MasukanDeep> = {}): MasukanDeep => ({ mcUsd: 90_000, liqUsd: 27_000, nowDetik: NOW, tokenLahirDetik: TOKEN_LAHIR, poolBukaDetik: TOKEN_LAHIR + 600, holders: Array.from({ length: 20 }, (_, i) => h(i, ubah(i))), feeDevSol: 9, dev, escrowTerukur: true, ...x });
const k = (r: ReturnType<typeof nilaiDeep>, kunci: string) => r.komponen.find((c) => c.kunci === kunci)!;

console.log(`\n1. top10Lahir batas bawah/atas (${VERSI_DEEP})`);
{
  harap(VERSI_DEEP === "PIPA-DEEP-2" && aturanAktif("PIPA-DEEP")?.versi === "PIPA-DEEP-2", "versi naik & aktif");
  // PROBE PM: 1 dari 10 terukur & tidak fresh, 9 hilang
  const probe = nilaiDeep(M((i) => (i >= 1 && i < 10 ? { lahirDetik: null, funder: null } : {})));
  const t = k(probe, "top10Lahir");
  harap(t.vonis === "UNKNOWN" && /terukur 1\/10 diminta/.test(t.bukti) && t.mentah["takTerukur"] === 9, `probe PM 1/10 terukur → ${t.vonis} (DEEP-1: LOLOS) — "${t.bukti.slice(0, 90)}"`);
  harap(probe.rekomendasi !== "BUY_NOW", "probe PM: tidak pernah BUY_NOW");
  const lima = nilaiDeep(M((i) => (i >= 5 && i < 10 ? { lahirDetik: null } : {})));
  harap(k(lima, "top10Lahir").vonis === "LOLOS" && /fresh terbukti 0 · bukan fresh 5 · tak terukur 5/.test(k(lima, "top10Lahir").bukti), "0 fresh + 5 tak terukur < 6 → LOLOS, pembilang/penyebut tampil");
  const enam = nilaiDeep(M((i) => (i >= 4 && i < 10 ? { lahirDetik: null } : {})));
  harap(k(enam, "top10Lahir").vonis === "UNKNOWN", "0 fresh + 6 tak terukur (batas atas 6 ≥ 6) → UNKNOWN");
  const gab = nilaiDeep(M((i) => (i < 3 ? { lahirDetik: FRESH } : i < 6 ? { lahirDetik: null } : {})));
  harap(k(gab, "top10Lahir").vonis === "UNKNOWN" && k(gab, "top10Lahir").nilai === 3 && gab.rincianSkor.some((x) => /3 top-10 lahir/.test(x)), "3 fresh terbukti + 3 tak terukur → UNKNOWN; batas bawah 3 tetap menyumbang poin risiko");
  const g = nilaiDeep(M((i) => (i < 6 ? { lahirDetik: FRESH } : { lahirDetik: null })));
  harap(k(g, "top10Lahir").vonis === "GAGAL" && g.rekomendasi === "AVOID", "6 fresh TERBUKTI → GAGAL walau 4 lainnya tak terukur");
  const ba = nilaiDeep(M((i) => (i < 7 ? { lahirDetik: NOW - JAM, lahirBatasAtas: true } : {})));
  harap(k(ba, "top10Lahir").vonis === "UNKNOWN" && k(ba, "top10Lahir").mentah["freshTerbukti"] === 0, "umur BATAS ATAS di dalam jendela fresh = tak terukur (bukan fresh, bukan bukan-fresh)");
  const baTua = nilaiDeep(M((i) => (i < 7 ? { lahirDetik: tua, lahirBatasAtas: true } : {})));
  harap(k(baTua, "top10Lahir").vonis === "LOLOS", "batas atas yang sudah LEBIH TUA dari jendela = pasti bukan fresh → LOLOS");
  harap(probe.cakupanPct < lima.cakupanPct && nilaiDeep(M()).cakupanPct === 100, `komponen parsial tidak dihitung cakupan (${probe.cakupanPct} % vs ${lima.cakupanPct} %)`);
}

console.log("\n2. bundlerDana: funder hilang ≠ funder berbeda");
{
  const hilang = nilaiDeep(M((i) => (i < 3 ? { lahirDetik: FRESH, funder: null } : {})));
  const b = k(hilang, "bundlerDana");
  harap(b.vonis === "UNKNOWN" && /funder hilang ≠ funder berbeda/.test(b.bukti) && /tidak TERDETEKSI pada data tersedia/.test(b.bukti), `3 fresh tanpa funder → ${b.vonis} (DEEP-1: LOLOS 'funder berbeda-beda')`);
  harap(hilang.rekomendasi === "MONITOR" && /BUKAN "tidak ada"/.test(hilang.alasanRekomendasi), "→ MONITOR 'tidak terdeteksi pada data tersedia — BUKAN tidak ada'");
  const beda = nilaiDeep(M((i) => (i < 3 ? { lahirDetik: FRESH } : {})));
  harap(k(beda, "bundlerDana").vonis === "LOLOS" && /TERBACA semua & berbeda/.test(k(beda, "bundlerDana").bukti), "3 fresh, funder terbaca semua & berbeda → LOLOS");
  const sama = nilaiDeep(M((i) => (i < 4 ? { lahirDetik: FRESH, funder: i < 2 ? "BUNDLER" : null } : {})));
  harap(k(sama, "bundlerDana").vonis === "WARN" && k(sama, "bundlerDana").nilai === 2, "2 fresh satu funder TERBUKTI → WARN walau funder lain hilang");
  const satu = nilaiDeep(M((i) => (i === 0 ? { lahirDetik: FRESH, funder: null } : {})));
  harap(k(satu, "bundlerDana").vonis === "LOLOS" && /mustahil/.test(k(satu, "bundlerDana").bukti), "hanya 1 calon (1 fresh tanpa funder) → pasangan mustahil → LOLOS");
  const campur = nilaiDeep(M((i) => (i === 0 ? { lahirDetik: FRESH } : i === 1 ? { lahirDetik: null } : {})));
  harap(k(campur, "bundlerDana").vonis === "UNKNOWN" && k(campur, "top10Lahir").vonis === "LOLOS", "1 fresh ber-funder + 1 umur tak terukur → bundler UNKNOWN (bisa sepasang) walau top10Lahir LOLOS");
}

console.log("\n3. BUY_NOW = RISIKO RENDAH — bukan sinyal entry; hanya bila pendukung terukur penuh");
{
  const bersih = nilaiDeep(M());
  harap(bersih.rekomendasi === "BUY_NOW" && /RISIKO RENDAH — bukan sinyal entry/.test(bersih.alasanRekomendasi) && !/tanpa hidden supply/.test(bersih.alasanRekomendasi), "struktur bersih & terukur penuh → enum BUY_NOW, alasan 'RISIKO RENDAH — bukan sinyal entry'");
  const kartu = barisKartuDeep(bersih).join("\n");
  harap(/📋 RISIKO RENDAH — bukan sinyal entry/.test(kartu) && !/BUY_NOW/.test(kartu) && !/BUY_NOW/.test(putusanDeepT1(bersih).tanda), "kartu & tanda T3D tidak pernah mencetak 'BUY_NOW'");
  harap(labelRekomendasi("BUY_NOW") === "RISIKO RENDAH — bukan sinyal entry" && labelRekomendasi("AVOID") === "AVOID" && labelRekomendasi(null) === null, "labelRekomendasi");
  // KASUS PM: BUY_NOW padahal escrow UNKNOWN (cakupan 8/9 = 89 % ≥ 50 %)
  const escrowHilang = nilaiDeep(M(() => ({ programPemilik: undefined }), { escrowTerukur: false }));
  harap(k(escrowHilang, "escrow").vonis === "UNKNOWN" && escrowHilang.cakupanPct >= 50 && escrowHilang.rekomendasi === "MONITOR" && /escrow/.test(escrowHilang.alasanRekomendasi), `escrow tak terukur, cakupan ${escrowHilang.cakupanPct} % → MONITOR (DEEP-1: BUY_NOW)`);
  const tiParsial = nilaiDeep(M((i) => (i >= 5 && i < 15 ? { transferIn: null } : {})));
  harap(k(tiParsial, "transferIn").vonis === "LOLOS" && k(tiParsial, "transferIn").mentah["terukur"] === 5 && k(tiParsial, "transferIn").mentah["diminta"] === 15 && tiParsial.rekomendasi === "MONITOR", "transfer-in terukur 5/15 → komponen tetap LOLOS pada datanya, tetapi BUKAN BUY_NOW");
  const escParsial = nilaiDeep(M((i) => (i >= 3 ? { programPemilik: undefined } : {})));
  harap(escParsial.rekomendasi === "MONITOR" && /escrow/.test(escParsial.alasanRekomendasi), "escrow diperiksa 3/15 → bukan BUY_NOW");
  const freshKurang = nilaiDeep(M((i) => (i >= 9 ? { lahirDetik: null } : {})));
  harap(k(freshKurang, "fresh48").vonis === "UNKNOWN" && freshKurang.rekomendasi !== "BUY_NOW", "fresh48 tak terukur → bukan BUY_NOW");
  harap(PENDUKUNG_HIDDEN_SUPPLY.length === 5, "lima cek pendukung klaim hidden-supply");
  const semua = [M(), M((i) => (i < 3 ? { lahirDetik: FRESH, funder: null } : {})), M((i) => (i >= 1 && i < 10 ? { lahirDetik: null } : {})), M(() => ({ programPemilik: undefined }), { escrowTerukur: false })].map(nilaiDeep);
  harap(semua.filter((r) => r.rekomendasi === "BUY_NOW").every((r) => PENDUKUNG_HIDDEN_SUPPLY.every((kc) => k(r, kc).vonis !== "UNKNOWN")), "invarian: setiap BUY_NOW ⇒ kelima pendukung bervonis terukur");
}

console.log("\n4. Cache versi lama dinilai ulang (tanpa jaringan)");
{
  const db = new Database(":memory:"); jalankanMigrasiKe(db);
  const now = NOW * 1000; const ca = "CacheLamaDeep1111111111111111111111111111111";
  const masukan = M(() => ({ programPemilik: undefined }), { escrowTerukur: false });
  db.prepare("INSERT INTO pipa_deep (chain, ca, ca_kunci, pada, mc_usd, skor_insider, rekomendasi, cakupan_pct, n_gagal, n_panggilan, durasi_ms, hasil_json, masukan_json, catatan_json, versi_aturan) VALUES ('solana', ?, ?, ?, 90000, 0, 'BUY_NOW', 88.9, 0, 3, 100, ?, ?, '[]', 'PIPA-DEEP-1')")
    .run(ca, ca, now - 60_000, JSON.stringify({ versi: "PIPA-DEEP-1", rekomendasi: "BUY_NOW", risikoInsider: 0, komponen: [], cakupanPct: 88.9 }), JSON.stringify(masukan));
  let panggil = 0;
  const klien: KlienDeep = { tokenInfoMentah: async () => { panggil++; return null; }, holdersMentah: async () => { panggil++; return null; }, programPemilik: async () => { panggil++; return []; }, lahirWallet: async () => { panggil++; return { lahirDetik: null, batasAtas: false }; } };
  const r = await deepUntukToken(db, "solana", ca, now, undefined, klien);
  harap(r.dariCache && panggil === 0 && r.hasil?.versi === "PIPA-DEEP-2" && r.hasil.rekomendasi === "MONITOR", `cache DEEP-1 'BUY_NOW' → dinilai ulang ${r.hasil?.versi}: ${r.hasil?.rekomendasi}, 0 panggilan jaringan`);
}

console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
process.exit(gagal === 0 ? 0 : 1);
