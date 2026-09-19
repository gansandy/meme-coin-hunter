// UJI PIPA DEEP ANALYSIS (PIPA-DEEP-1) — SQLite in-memory, TANPA jaringan & TANPA menulis config.json.
// Jalankan: npx tsx src2/alat/uji-pipa-deep.ts
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";
import type { HasilGerbang } from "../belajar/bd.js";
import { readFileSync } from "node:fs";
import { teksPipa } from "../pipa/perintah.js";
import { corongTick, klaim, lepasKlaimBasi, selesaikanTahap, statusSesudah, type AlatPipa } from "../pipa/corong.js";
import {
  AMBANG_DEEP, VERSI_DEEP, barisKartuDeep, deepUntukToken, holderDariGmgn, kumpulkanDeep, nilaiDeep, putusanDeepT1,
  type DevDeep, type HolderDeep, type KlienDeep, type MasukanDeep,
} from "../pipa/deepAnalysis.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };

const NOW = 1_789_800_000;            // detik
const JAM = 3600; const HARI = 86_400;
const TOKEN_LAHIR = NOW - 10 * JAM;
const tua = NOW - 200 * HARI;

const h = (i: number, x: Partial<HolderDeep> = {}): HolderDeep => ({
  alamat: `W${String(i).padStart(3, "0")}`, pctSupply: 1.5, pool: false, saldoSol: 50, lahirDetik: tua, funder: `F${i}`, buyTx: 3, sellTx: 0,
  jualPctPosisi: 0, terjualPctSupply: 0, transferIn: false, sumberTransfer: null, transferInDetik: null, programPemilik: "11111111111111111111111111111111", ...x,
});
const pool = (): HolderDeep => h(999, { alamat: "POOL", pool: true, pctSupply: 40, lahirDetik: null, funder: null, saldoSol: null, jualPctPosisi: null, transferIn: null });
const devBersih: DevDeep = { alamat: "DEV", lahirDetik: NOW - 120 * HARI, funder: "FD", nPenerimaFunder: null, nTokenDibuat: 2 };
const dasar = (holders: HolderDeep[] | null, x: Partial<MasukanDeep> = {}): MasukanDeep => ({
  mcUsd: 90_000, liqUsd: 27_000, nowDetik: NOW, tokenLahirDetik: TOKEN_LAHIR, poolBukaDetik: TOKEN_LAHIR + 600, holders, feeDevSol: 9, dev: devBersih, escrowTerukur: true, ...x,
});
const dua0 = (ubah: (i: number) => Partial<HolderDeep> = () => ({})): HolderDeep[] => [pool(), ...Array.from({ length: 20 }, (_, i) => h(i, ubah(i)))];
const k = (r: ReturnType<typeof nilaiDeep>, kunci: string) => r.komponen.find((c) => c.kunci === kunci)!;

// ═══════════════════════════ 1. Komponen di ambang & tepi ═══════════════════════════
console.log("\n1. Komponen di ambang & tepi (murni)");
{
  // fresh 48 j: 10/20 = 50 % LOLOS; 11/20 = 55 % GAGAL; 51 % persis lewat sampel 100 tidak mungkin → uji batas ">" dengan 50 vs 55
  const f = (n: number) => nilaiDeep(dasar(dua0((i) => (i >= 20 - n ? { lahirDetik: NOW - 5 * JAM } : {})), { tokenLahirDetik: NOW - 400 * HARI }));
  harap(k(f(10), "fresh48").nilai === 50 && k(f(10), "fresh48").vonis === "LOLOS", "fresh 50 % (10/20) → LOLOS (gagal hanya bila > 50 %)");
  harap(k(f(11), "fresh48").nilai === 55 && k(f(11), "fresh48").vonis === "GAGAL", "fresh 55 % (11/20) → GAGAL");
  // 50 % vs 51 %: sampel terukur berbeda-beda — pakai 100 holder tidak berlaku (sampel 20), jadi uji rumus langsung pada 19 terukur: 10/19 = 52,6 %
  const s19 = dua0((i) => (i === 0 ? { lahirDetik: null } : i >= 10 ? { lahirDetik: NOW - JAM } : {}));
  const r19 = nilaiDeep(dasar(s19, { tokenLahirDetik: NOW - 400 * HARI }));
  harap(k(r19, "fresh48").vonis === "GAGAL" && Math.abs((k(r19, "fresh48").nilai ?? 0) - 52.63) < 0.1, "fresh 10/19 terukur = 52,6 % → GAGAL (penyebut = wallet TERUKUR, bukan 20)");
  const s9 = dua0((i) => (i >= 9 ? { lahirDetik: null } : {}));
  harap(k(nilaiDeep(dasar(s9)), "fresh48").nilai === null && k(nilaiDeep(dasar(s9)), "fresh48").vonis === "UNKNOWN", "fresh: hanya 9 wallet terukur (< 10) → null/UNKNOWN, bukan 0 %");

  // top-10 lahir setelah token: 5 LOLOS, 6 GAGAL
  const t = (n: number) => nilaiDeep(dasar(dua0((i) => (i < n ? { lahirDetik: TOKEN_LAHIR - 5 * JAM } : {}))));
  harap(k(t(5), "top10Lahir").nilai === 5 && k(t(5), "top10Lahir").vonis === "LOLOS", "top-10 lahir setelah token 5/10 → LOLOS");
  harap(k(t(6), "top10Lahir").nilai === 6 && k(t(6), "top10Lahir").vonis === "GAGAL", "top-10 lahir setelah token 6/10 → GAGAL");
  harap(k(nilaiDeep(dasar(dua0((i) => (i < 6 ? { lahirDetik: TOKEN_LAHIR - 7 * JAM } : {})))), "top10Lahir").nilai === 0, "wallet lahir 7 j SEBELUM token (di luar jendela 6 j) tidak dihitung");
  harap(k(nilaiDeep(dasar(dua0(), { tokenLahirDetik: null })), "top10Lahir").nilai === null, "waktu lahir token tak diketahui → null");
  harap(k(nilaiDeep(dasar(dua0((i) => (i < 8 ? { lahirDetik: NOW - JAM, lahirBatasAtas: true } : {})))), "top10Lahir").nilai === 0, "umur BATAS ATAS (≥ 1000 signature) tidak pernah dihitung fresh");

  // pendanaan bundler
  const b = nilaiDeep(dasar(dua0((i) => (i < 4 ? { lahirDetik: TOKEN_LAHIR + JAM, funder: i < 3 ? "BUNDLER" : "LAIN" } : {}))));
  harap(k(b, "bundlerDana").nilai === 3 && k(b, "bundlerDana").vonis === "WARN" && k(b, "bundlerDana").mentah.funder === "BUNDLER", "3 wallet fresh top-10 satu funder → WARN + funder tercatat");
  harap(k(t(5), "bundlerDana").vonis === "LOLOS" && k(t(5), "bundlerDana").nilai === 0, "wallet fresh dengan funder berbeda → LOLOS (0)");

  // saldo < 2 SOL: WARN saja
  const s = nilaiDeep(dasar(dua0((i) => (i < 8 ? { saldoSol: 1.2 } : {}))));
  harap(k(s, "saldoSol").nilai === 8 && k(s, "saldoSol").vonis === "WARN" && s.nGagal === 0 && putusanDeepT1(s).tolak === null, "saldo < 2 SOL 8/10 → WARN, BUKAN penolak");
  harap(k(nilaiDeep(dasar(dua0((i) => (i === 0 ? { saldoSol: 2 } : {})))), "saldoSol").nilai === 0, "saldo tepat 2 SOL tidak dihitung < 2");

  // exit
  const e = nilaiDeep(dasar(dua0((i) => (i === 0 ? { jualPctPosisi: 50, sellTx: 2, terjualPctSupply: 1.5 } : i === 1 ? { jualPctPosisi: 49.9, sellTx: 1, terjualPctSupply: 0.7 } : {}))));
  harap(k(e, "exit").nilai === 1 && k(e, "exit").vonis === "LOLOS" && k(e, "exit").mentah.nNever === 8 && Math.abs((k(e, "exit").mentah.totalTerjualPctSupply as number) - 2.2) < 1e-9, "exit: 50 % dihitung, 49,9 % tidak; 8/10 belum pernah jual; total terjual 2,2 % supply");
  harap(k(nilaiDeep(dasar(dua0((i) => (i < 2 ? { jualPctPosisi: 80, sellTx: 3 } : {})))), "exit").vonis === "WARN", "exit 2/10 → WARN (bukan penolak; ambang gagal mereka tak diketahui)");

  // fee dev: contoh mereka MC $90,8k → patokan 9,1 SOL; 4,1 SOL = 45 % WARN
  const fee = (sol: number | null, mc = 90_800) => k(nilaiDeep(dasar(dua0(), { mcUsd: mc, feeDevSol: sol })), "feeDev");
  harap(fee(4.1).vonis === "WARN" && Math.round(fee(4.1).nilai ?? 0) === 45 && /patokan 9\.1 SOL/.test(fee(4.1).bukti), `fee 4,1 SOL @ MC $90,8k = 45 % WARN (${fee(4.1).bukti})`);
  harap(fee(7, 100_000).vonis === "LOLOS" && fee(6.99, 100_000).vonis === "WARN", "fee 70 % LOLOS · 69,9 % WARN");
  harap(fee(4, 100_000).vonis === "WARN" && fee(3.99, 100_000).vonis === "GAGAL", "fee 40 % WARN · 39,9 % GAGAL");
  harap(fee(15.4, 78_500).vonis === "LOLOS" && Math.round(fee(15.4, 78_500).nilai ?? 0) === 196, "PVP: 15,40 SOL vs 7,85 SOL = 196 % LOLOS");
  harap(fee(null).nilai === null && fee(null).vonis === "UNKNOWN", "fee tak tersedia → null/UNKNOWN (bukan 0 %)");

  // transfer-in 9 vs 10 dari 15
  const ti = (n: number) => nilaiDeep(dasar(dua0((i) => (i < n ? { transferIn: true, buyTx: 0, sumberTransfer: `S${i}` } : {}))));
  harap(k(ti(9), "transferIn").nilai === 9 && k(ti(9), "transferIn").vonis === "LOLOS", "transfer-in 9/15 → LOLOS");
  harap(k(ti(10), "transferIn").nilai === 10 && k(ti(10), "transferIn").vonis === "WARN" && /hidden supply/.test(k(ti(10), "transferIn").bukti), "transfer-in 10/15 → bendera insider/hidden supply");
  harap(ti(10).risikoInsider === 30 && ti(9).risikoInsider === 15 && ti(6).risikoInsider === 0, "skor: transfer-in ≥ 10 = +30, 7–9 = +15, < 7 = 0");
  harap(ti(10).rekomendasi === "MONITOR", "bendera transfer-in tanpa sumber berulang → MONITOR");
  const wb = (pct: number) => nilaiDeep(dasar(dua0((i) => (i < 3 ? { transferIn: true, buyTx: 0, sumberTransfer: "SATU", pctSupply: pct } : {}))));
  harap(wb(5).rekomendasi === "WAIT_BUNDLE_REDUCE" && k(wb(5), "transferIn").vonis === "WARN" && wb(5).risikoInsider === 20, "sumber berulang 15,0 % supply → WAIT_BUNDLE_REDUCE (+20)");
  harap(wb(4.9).rekomendasi === "BUY_NOW" && wb(4.9).risikoInsider === 10, "sumber berulang 14,7 % supply → tidak WAIT_BUNDLE_REDUCE (+10)");

  // dev 99 vs 100
  const d = (n: number | null) => nilaiDeep(dasar(dua0(), { dev: { ...devBersih, nTokenDibuat: n } }));
  harap(k(d(99), "dev").vonis === "WARN" && d(99).rekomendasi !== "AVOID" && k(d(99), "dev").nilai === 99, "dev 99 token → WARN, nilai mentah dicatat, bukan AVOID");
  harap(k(d(100), "dev").vonis === "GAGAL" && d(100).rekomendasi === "AVOID", "dev 100 token → GAGAL + AVOID (SPAM_FACTORY)");
  harap(k(d(19), "dev").vonis === "LOLOS" && k(d(20), "dev").vonis === "WARN", "dev 19 LOLOS · 20 WARN");
  harap(k(d(null), "dev").nilai === null && k(d(null), "dev").vonis === "UNKNOWN", "jumlah token dev tak tersedia → null/UNKNOWN");
}

// ═══════════════════════════ 2. Semesta MC, data hilang, skor & rekomendasi ═══════════════════════════
console.log("\n2. MC > $500k, data hilang, skor & enum rekomendasi");
{
  const buruk = dua0((i) => (i < 8 ? { lahirDetik: TOKEN_LAHIR + JAM } : {}));
  const dalam = nilaiDeep(dasar(buruk, { mcUsd: 500_000, feeDevSol: 50 }));
  const luar = nilaiDeep(dasar(buruk, { mcUsd: 500_001, feeDevSol: 50, dev: { ...devBersih, nTokenDibuat: 5000 } }));
  harap(dalam.dalamSemesta && k(dalam, "top10Lahir").vonis === "GAGAL" && dalam.label === "ambang MEMEBADI (≤ $500k)", "MC = $500.000 → ambang MEMEBADI berlaku (GAGAL)");
  harap(!luar.dalamSemesta && luar.komponen.every((c) => c.vonis === "UNKNOWN") && k(luar, "top10Lahir").nilai === 8 && k(luar, "dev").nilai === 5000, "MC $500.001 → SEMUA vonis UNKNOWN, nilai mentah tetap ada");
  harap(luar.rekomendasi === "MONITOR" && luar.label === "nilai mentah (> $500k)" && putusanDeepT1(luar).tolak === null && /❔/.test(putusanDeepT1(luar).tanda), "MC > $500k → MONITOR, T1 tidak menolak, tanda ❔");
  const tanpaMc = nilaiDeep(dasar(buruk, { mcUsd: null }));
  harap(tanpaMc.komponen.every((c) => c.vonis === "UNKNOWN") && k(tanpaMc, "feeDev").nilai === null, "MC tak terukur → vonis UNKNOWN, fee null");

  const kosong = nilaiDeep(dasar(null, { feeDevSol: null, dev: null, escrowTerukur: false }));
  harap(kosong.komponen.length === 9 && kosong.komponen.every((c) => c.nilai === null && c.vonis === "UNKNOWN") && kosong.cakupanPct === 0, "tanpa data: 9 komponen null/UNKNOWN (bukan 0), cakupan 0 %");
  harap(kosong.rekomendasi === "MONITOR" && putusanDeepT1(kosong).tolak === null && putusanDeepT1(kosong).tanda === "deep: ❔ cakupan 0 %", "cakupan < 50 % → T1 tetap maju bertanda 'deep: ❔ cakupan 0 %'");
  const separuh = nilaiDeep(dasar(null, { feeDevSol: 20 }));   // hanya fee + dev terukur = 2/9
  harap(separuh.cakupanPct === 22.2 && separuh.rekomendasi === "MONITOR", `cakupan 2/9 = 22,2 % → MONITOR (${separuh.cakupanPct})`);
  harap(putusanDeepT1(null, "kuota 6 token/jam habis").tanda === "deep: ❔ kuota 6 token/jam habis" && putusanDeepT1(null).tolak === null, "deep tidak dijalankan → tanda ❔ + sebab, tidak menolak");

  const bersih = nilaiDeep(dasar(dua0()));
  harap(bersih.rekomendasi === "BUY_NOW" && bersih.risikoInsider === 0 && bersih.cakupanPct === 100 && bersih.nGagal === 0, "struktur bersih → BUY_NOW, skor 0, cakupan 100 %");
  harap(nilaiDeep(dasar(dua0(), { liqUsd: 19_999 })).rekomendasi === "WAIT_LIQUIDITY" && nilaiDeep(dasar(dua0(), { liqUsd: 20_000 })).rekomendasi === "BUY_NOW", "likuiditas $19.999 → WAIT_LIQUIDITY; $20.000 → BUY_NOW (soft $20k, BUKAN $2M)");
  harap(nilaiDeep(dasar(dua0(), { liqUsd: 1_500_000 })).rekomendasi === "BUY_NOW", "likuiditas $1,5M tidak kena WAIT_LIQUIDITY (ambang $2M mereka tidak dipakai)");
  const gagalFee = nilaiDeep(dasar(dua0(), { feeDevSol: 1 }));
  harap(gagalFee.rekomendasi === "AVOID" && /fee dev/.test(putusanDeepT1(gagalFee).tolak ?? ""), "satu komponen GAGAL (fee 11 %) → AVOID + T1 TOLAK");
  const maks = nilaiDeep(dasar(dua0((i) => (i < 12 ? { transferIn: true, buyTx: 0, sumberTransfer: "SATU", pctSupply: 3, lahirDetik: TOKEN_LAHIR + JAM, funder: "B", programPemilik: i === 0 ? "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m" : "11111111111111111111111111111111", transferInDetik: TOKEN_LAHIR + 60 } : {})), { dev: { ...devBersih, nTokenDibuat: 400, lahirDetik: TOKEN_LAHIR - JAM } }));
  harap(maks.risikoInsider === 100 && maks.rekomendasi === "AVOID", `skor dipotong ke 100 (${maks.risikoInsider}; ${maks.rincianSkor.join(", ")})`);
  const enumSah = new Set(["BUY_NOW", "WAIT_UNLOCK", "WAIT_BUNDLE_REDUCE", "WAIT_LIQUIDITY", "MONITOR", "AVOID"]);
  harap([bersih, maks, kosong, luar, gagalFee].every((r) => enumSah.has(r.rekomendasi)), "rekomendasi selalu salah satu dari 6 enum MEMEBADI");
}

// ═══════════════════════════ 3. Kasus nyata MEMEBADI ═══════════════════════════
console.log("\n3. Tiruan kasus nyata (pesan bot 341 PVP, 1618 PAD, 3248 Moth/LCAT)");
{
  // PVP (msg 341): fresh 5 %, 0/10 lahir setelah token, 1/10 < 2 SOL (avg 61, maks 277), 0/10 exit, 8/10 never sold, 3,36 % supply, fee 15,40 SOL @ $78,5k
  const saldo = [277, 120, 80, 50, 30, 20, 15, 10, 6.5, 1.5];
  const pvp = nilaiDeep(dasar(dua0((i) => ({
    ...(i === 19 ? { lahirDetik: NOW - 20 * JAM } : {}), ...(i < 10 ? { saldoSol: saldo[i]! } : {}),
    ...(i === 3 ? { jualPctPosisi: 30, sellTx: 2, terjualPctSupply: 2 } : i === 7 ? { jualPctPosisi: 20, sellTx: 1, terjualPctSupply: 1.36 } : {}),
  })), { mcUsd: 78_500, liqUsd: 21_249, feeDevSol: 15.4, tokenLahirDetik: NOW - 480, poolBukaDetik: NOW - 400 }));
  harap(k(pvp, "fresh48").nilai === 5 && k(pvp, "fresh48").vonis === "LOLOS", "PVP fresh 5,0 % dari 20 sampel → LOLOS");
  harap(k(pvp, "top10Lahir").nilai === 0 && k(pvp, "bundlerDana").vonis === "LOLOS" && /bersih/.test(k(pvp, "bundlerDana").bukti), "PVP 0/10 lahir setelah token; bundler funding bersih");
  harap(k(pvp, "saldoSol").nilai === 1 && k(pvp, "saldoSol").vonis === "WARN" && Math.round(k(pvp, "saldoSol").mentah.avg as number) === 61 && k(pvp, "saldoSol").mentah.maks === 277, "PVP 1/10 saldo < 2 SOL → WARN; avg 61 SOL, maks 277 SOL");
  harap(k(pvp, "exit").nilai === 0 && k(pvp, "exit").mentah.nNever === 8 && Math.abs((k(pvp, "exit").mentah.totalTerjualPctSupply as number) - 3.36) < 1e-9, "PVP 0/10 exit; 8/10 never sold; 3,36 % supply");
  harap(pvp.nGagal === 0 && pvp.komponen.every((c) => c.vonis === "LOLOS" || c.vonis === "WARN") && pvp.rekomendasi === "BUY_NOW" && putusanDeepT1(pvp).tolak === null, `PVP: semua LOLOS/WARN, tidak ditolak (${pvp.rekomendasi})`);

  // PAD (msg 1618): TOP3 = escrow Streamflow 2,44 % supply, diisi 4m24s SEBELUM pool dibuka, 0 beli DEX; dev wallet 22,8 j saat launch
  const lahirPad = NOW - 3 * HARI;
  const pad = nilaiDeep(dasar(dua0((i) => (i === 2 ? { pctSupply: 2.44, transferIn: true, buyTx: 0, sumberTransfer: "HPjJ1AwVbvGy", transferInDetik: lahirPad + 360, programPemilik: "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m" } : {})),
    { tokenLahirDetik: lahirPad, poolBukaDetik: lahirPad + 360 + 264, dev: { alamat: "HPjJ1AwVbvGy", lahirDetik: lahirPad - 22.8 * JAM, funder: "FX", nPenerimaFunder: 2, nTokenDibuat: 1 } }));
  harap(k(pad, "escrow").nilai === 1 && k(pad, "escrow").vonis === "WARN" && k(pad, "escrow").mentah.praOpen === true && /Streamflow/.test(k(pad, "escrow").bukti) && /SEBELUM pool dibuka/.test(k(pad, "escrow").bukti), "PAD: escrow Streamflow pra-open → bendera");
  harap(pad.rekomendasi === "WAIT_UNLOCK" && pad.risikoInsider === 30, `PAD → WAIT_UNLOCK, skor 15 escrow + 10 pra-open + 5 dev muda = ${pad.risikoInsider}`);
  harap(k(nilaiDeep(dasar(dua0(), { escrowTerukur: false })), "escrow").nilai === null, "escrow tak terukur (RPC gagal) → null, bukan 0");

  // Moth (msg 3248): dev 10.304 token → SPAM_FACTORY/AVOID walau struktur bersih; LCAT: 51 token, liq $14k → WAIT_LIQUIDITY
  const moth = nilaiDeep(dasar(dua0(), { mcUsd: 54_300, liqUsd: 20_600, dev: { alamat: "FFdB", lahirDetik: NOW - 142 * HARI, funder: "X", nPenerimaFunder: 2, nTokenDibuat: 10_304 } }));
  harap(moth.rekomendasi === "AVOID" && k(moth, "dev").vonis === "GAGAL" && /SPAM_FACTORY/.test(k(moth, "dev").bukti) && moth.risikoInsider === 5 && !!putusanDeepT1(moth).tolak, "Moth: dev 10.304 token → AVOID (skor insider tetap 5 — struktur bersih)");
  const lcat = nilaiDeep(dasar(dua0(), { mcUsd: 32_100, liqUsd: 14_000, dev: { alamat: "L", lahirDetik: NOW - 113 * HARI, funder: "Y", nPenerimaFunder: 3, nTokenDibuat: 51 } }));
  harap(lcat.rekomendasi === "WAIT_LIQUIDITY" && k(lcat, "dev").vonis === "WARN" && k(lcat, "dev").nilai === 51, "LCAT: 51 token (WARN, mentah dicatat), liq $14k → WAIT_LIQUIDITY");

  const kartu = barisKartuDeep(pad);
  harap(kartu.length === 12 && /ambang MEMEBADI \(≤ \$500k\)/.test(kartu[0]!) && /Risiko insider 30\/100 — TINGGI = BURUK/.test(kartu[10]!) && /WAIT_UNLOCK/.test(kartu[11]!), "kartu: judul berlabel ambang + 9 baris komponen + skor + rekomendasi");
}

// ═══════════════════════════ 4. Pengumpul: pemetaan GMGN, anggaran, abort ═══════════════════════════
console.log("\n4. Pengumpul berbatas anggaran (klien tiruan)");
const infoTiruan = (x: Record<string, unknown> = {}): Record<string, unknown> => ({
  total_supply: "1000000000", circulating_supply: "1000000000", liquidity: "30000", total_fee: "12.5", creation_timestamp: TOKEN_LAHIR, open_timestamp: TOKEN_LAHIR + 300,
  price: { price: "0.0001" }, pool: { pool_address: "POOLADDR" }, dev: { creator_address: "DEVX", fund_from: "FUNDX", fund_from_ts: NOW - 90 * HARI }, stat: { creator_created_count: 3 }, ...x,
});
const holderMentah = (i: number, x: Record<string, unknown> = {}): Record<string, unknown> => ({
  address: `H${i}`, addr_type: 0, exchange: "", amount_percentage: 0.02, native_balance: "5000000000", buy_tx_count_cur: 4, sell_tx_count_cur: 1, sell_amount_percentage: 0.25, sell_amount_cur: 5_000_000,
  transfer_in: false, history_transfer_in_amount: 0, native_transfer: { from_address: `FN${i}`, timestamp: tua }, token_transfer_in: { address: "", timestamp: 0 }, tags: [], maker_token_tags: ["top_holder"], ...x,
});
const klienTiruan = (x: { holders?: Array<Record<string, unknown>>; info?: Record<string, unknown> | null; gagalRpc?: boolean } = {}) => {
  const hit = { info: 0, holders: 0, program: 0, lahir: 0 };
  const kl: KlienDeep = {
    tokenInfoMentah: async () => { hit.info++; return x.info === undefined ? infoTiruan() : x.info; },
    holdersMentah: async () => { hit.holders++; return x.holders ?? [holderMentah(0, { address: "POOLADDR", addr_type: 2, exchange: "pump_amm", amount_percentage: 0.4 }), ...Array.from({ length: 20 }, (_, i) => holderMentah(i + 1))]; },
    programPemilik: async (a) => { hit.program++; if (x.gagalRpc) throw new Error("429 Too Many Requests"); return a.map(() => "11111111111111111111111111111111"); },
    lahirWallet: async () => { hit.lahir++; if (x.gagalRpc) throw new Error("timeout"); return { lahirDetik: tua, batasAtas: false }; },
  };
  return { kl, hit, total: () => hit.info + hit.holders + hit.program + hit.lahir };
};
const opsi = { maksPanggilan: 25, batasMs: 45_000, jedaGmgnMs: 0, maksCadanganUmur: 6, tidur: async () => undefined, jam: () => NOW * 1000 };
{
  const hd = holderDariGmgn(holderMentah(1, { transfer_in: true, buy_tx_count_cur: 0, token_transfer_in: { address: "SRC", timestamp: 123 }, native_balance: "1500000000" }), 1e9, new Set());
  harap(hd.transferIn === true && hd.sumberTransfer === "SRC" && hd.transferInDetik === 123 && hd.saldoSol === 1.5 && hd.pctSupply === 2 && hd.jualPctPosisi === 25 && hd.terjualPctSupply === 0.5 && hd.funder === "FN1", "pemetaan holder GMGN: transfer-in, sumber, saldo SOL, % supply, jual %, funder");
  const hk = holderDariGmgn({ address: "X" }, null, new Set());
  harap(hk.saldoSol === null && hk.lahirDetik === null && hk.transferIn === null && hk.jualPctPosisi === null && hk.pctSupply === null, "field hilang → null (bukan 0)");
  harap(holderDariGmgn(holderMentah(1, { buy_tx_count_cur: 0, history_transfer_in_amount: 99 }), 1e9, new Set()).transferIn === true, "0 beli DEX + ada transfer masuk → transfer-in walau bendera GMGN false");

  const t = klienTiruan(); const r = await kumpulkanDeep("CA", t.kl, opsi);
  harap(t.total() === 3 && r.nPanggilan === 3 && t.hit.lahir === 0, `jalur normal = 3 panggilan (info + holders + getMultipleAccounts), tanpa cadangan (${r.nPanggilan})`);
  harap(r.masukan.mcUsd === 100_000 && r.masukan.feeDevSol === 12.5 && r.masukan.dev?.nTokenDibuat === 3 && r.masukan.holders?.[0]?.pool === true && r.masukan.escrowTerukur, "masukan: MC = harga × pasokan, fee, dev, pool ditandai, escrow terukur");
  const n = nilaiDeep(r.masukan);
  harap(n.cakupanPct === 100 && n.rekomendasi === "BUY_NOW" && Math.round(k(n, "feeDev").nilai ?? 0) === 125, `hasil dari tiruan: cakupan 100 %, BUY_NOW, fee 125 % (${n.rekomendasi})`);

  // semua wallet tanpa native_transfer → cadangan RPC dibatasi 6; anggaran 25 tidak pernah dilampaui
  const tanpaUmur = [holderMentah(0, { address: "POOLADDR", addr_type: 2 }), ...Array.from({ length: 40 }, (_, i) => holderMentah(i + 1, { native_transfer: null }))];
  const t2 = klienTiruan({ holders: tanpaUmur }); const r2 = await kumpulkanDeep("CA", t2.kl, opsi);
  harap(t2.hit.lahir === 6 && r2.nPanggilan === 9 && r2.catatan.some((c) => /batas tercapai/.test(c)), `cadangan umur wallet berhenti di 6 (total ${r2.nPanggilan} panggilan)`);
  const t3 = klienTiruan({ holders: tanpaUmur }); const r3 = await kumpulkanDeep("CA", t3.kl, { ...opsi, maksCadanganUmur: 99, maksPanggilan: 10 });
  harap(t3.total() === 10 && r3.nPanggilan === 10 && r3.catatan.some((c) => /anggaran panggilan habis/.test(c)), `anggaran keras: tepat ${t3.total()} panggilan pada batas 10 walau cadangan diminta 99`);
  const t4 = klienTiruan({ holders: tanpaUmur }); const r4 = await kumpulkanDeep("CA", t4.kl, { ...opsi, maksPanggilan: 2 });
  harap(t4.total() === 2 && !r4.masukan.escrowTerukur && k(nilaiDeep(r4.masukan), "escrow").nilai === null, "anggaran 2 panggilan → RPC tidak dipanggil, escrow null");

  // RPC 429/timeout → komponen null + dicatat, TIDAK mengulang
  const t5 = klienTiruan({ gagalRpc: true }); const r5 = await kumpulkanDeep("CA", t5.kl, opsi);
  harap(t5.hit.program === 1 && !r5.masukan.escrowTerukur && r5.catatan.some((c) => /429/.test(c)) && k(nilaiDeep(r5.masukan), "escrow").vonis === "UNKNOWN", "RPC 429 → escrow UNKNOWN, dicatat, dipanggil tepat 1× (tanpa retry)");
  // GMGN kosong
  const t6 = klienTiruan({ info: null, holders: [] }); const r6 = await kumpulkanDeep("CA", t6.kl, opsi);
  harap(r6.masukan.holders === null && r6.masukan.mcUsd === null && nilaiDeep(r6.masukan).cakupanPct === 0, "GMGN kosong → holders null, MC null, cakupan 0 %");

  // anggaran waktu
  let jamPalsu = NOW * 1000; const t7 = klienTiruan();
  const r7 = await kumpulkanDeep("CA", { ...t7.kl, tokenInfoMentah: async (c) => { jamPalsu += 46_000; return t7.kl.tokenInfoMentah(c); } }, { ...opsi, jam: () => jamPalsu });
  harap(t7.total() === 1 && r7.catatan.some((c) => /anggaran waktu habis/.test(c)), "anggaran 45 dtk habis sesudah panggilan pertama → panggilan berikutnya dilewati");

  // AbortSignal
  const ac = new AbortController(); ac.abort(); const t8 = klienTiruan();
  const r8 = await kumpulkanDeep("CA", t8.kl, { ...opsi, signal: ac.signal });
  harap(t8.total() === 0 && r8.dibatalkan && r8.nPanggilan === 0, "AbortSignal sudah aktif → 0 panggilan jaringan");
  const ac2 = new AbortController(); const t9 = klienTiruan();
  const r9 = await kumpulkanDeep("CA", { ...t9.kl, tokenInfoMentah: async (c) => { ac2.abort(); return t9.kl.tokenInfoMentah(c); } }, { ...opsi, signal: ac2.signal });
  harap(t9.total() === 1 && r9.dibatalkan, "abort di tengah → berhenti sesudah panggilan yang sedang berjalan");
}

// ═══════════════════════════ 5. Cache, kuota, sambungan corong T1 ═══════════════════════════
console.log("\n5. Cache 30 menit, kuota per jam, sambungan T1");
{
  const db = new Database(":memory:"); jalankanMigrasiKe(db);
  const c = getConfig().pipa.deep; const kini = NOW * 1000;
  const t = klienTiruan();
  const a = await deepUntukToken(db, "solana", "CaSatu", kini, undefined, t.kl, opsi);
  const b = await deepUntukToken(db, "solana", "CaSatu", kini + 29 * 60_000, undefined, t.kl, opsi);
  harap(!a.dariCache && a.nPanggilan === 3 && b.dariCache && b.nPanggilan === 0 && t.total() === 3 && b.hasil?.rekomendasi === a.hasil?.rekomendasi, "panggilan kedua < 30 menit → dari cache, 0 panggilan jaringan");
  const c2 = await deepUntukToken(db, "solana", "CaSatu", kini + (c.cacheMenit + 1) * 60_000, undefined, t.kl, opsi);
  harap(!c2.dariCache && t.total() === 6, "sesudah cache kedaluwarsa → dihitung ulang");
  harap((await deepUntukToken(db, "bsc", "0xabc", kini, undefined, t.kl, opsi)).sebabKosong === "hanya Solana" && t.total() === 6, "chain bukan Solana → tidak dijalankan, 0 panggilan");
  const baris = db.prepare("SELECT versi_aturan v, n_panggilan n, cakupan_pct c, masukan_json m FROM pipa_deep ORDER BY id LIMIT 1").get() as { v: string; n: number; c: number; m: string };
  harap(baris.v === VERSI_DEEP && baris.n === 3 && baris.c === 100 && (JSON.parse(baris.m) as MasukanDeep).holders!.length === 20, "pipa_deep: versi, jumlah panggilan, cakupan, masukan mentah tersimpan");

  const db2 = new Database(":memory:"); jalankanMigrasiKe(db2); const tq = klienTiruan();
  for (let i = 0; i < c.maksTokenPerJam; i++) await deepUntukToken(db2, "solana", `Tok${i}`, kini + i, undefined, tq.kl, opsi);
  const lebih = await deepUntukToken(db2, "solana", "TokLebih", kini + 100, undefined, tq.kl, opsi);
  harap(lebih.hasil === null && /kuota/.test(lebih.sebabKosong ?? "") && tq.total() === 3 * c.maksTokenPerJam, `token ke-${c.maksTokenPerJam + 1} dalam sejam → kuota habis, 0 panggilan`);
  harap((await deepUntukToken(db2, "solana", "Tok0", kini + 200, undefined, tq.kl, opsi)).dariCache, "kuota habis tidak menghalangi jawaban dari cache");
  harap((await deepUntukToken(db2, "solana", "TokLebih", kini + 3601e3, undefined, tq.kl, opsi)).hasil !== null, "sejam kemudian kuota pulih");

  // ── PIPA-2: deep TIDAK di T1; tahap T3D sesudah T3 LOLOS, sebelum T4_ANTRE ──
  const gerbang = { vonis: "LOLOS", alasan: "", skorKepatuhanPct: 88, baris: [] } as unknown as HasilGerbang;
  const kartuTeks: string[] = [];
  const alat = (deep: AlatPipa["deep"]): AlatPipa => ({
    scan: async () => null, cek: async () => null, gerbangCepat: () => ({ gerbang, pasokan: 1e9, liq: 30_000, mcap: 100_000 }), distribusi: async () => null, narasiTema: () => [],
    lilin: async () => ({ lilin: [], pasokan: null, liq: null, alasan: "uji: tanpa lilin" }), tulis: () => { throw new Error("tak dipakai"); },
    kartu: (_d, topik, _c, ca, teks) => { kartuTeks.push(teks); kartuTopik.push(`${topik}|${ca}`); return true; }, deep,
  });
  const kartuTopik: string[] = [];
  const db3 = new Database(":memory:"); jalankanMigrasiKe(db3);
  const masuk = (ca: string, chain = "solana", status = "T3D_ANTRE", nSumber = 1, dibuat = kini, padaT3: number | null = kini): number => Number(db3.prepare(
    "INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, status, n_sumber, dibuat_pada, diperbarui_pada, pada_t3, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PIPA-1')").run(`${chain}|${ca}`, chain, ca, ca.toLowerCase(), status, nSumber, dibuat, kini, padaT3).lastInsertRowid);
  const lihat = (id: number, tahap = "T3D") => db3.prepare("SELECT t.status, t.alasan, t.tahap_berhenti, n.nilai_json, n.vonis, n.versi_aturan FROM pipa_token t LEFT JOIN pipa_nilai n ON n.pipa_token_id = t.id AND n.tahap = ? WHERE t.id = ?").get(tahap, id) as { status: string; alasan: string; tahap_berhenti: string | null; nilai_json: string | null; vonis: string | null; versi_aturan: string | null };
  const hasilTetap = (m: MasukanDeep): AlatPipa["deep"] => async () => ({ hasil: nilaiDeep(m), dariCache: false, sebabKosong: null, nPanggilan: 3, durasiMs: 10, catatan: [] });

  // T1 tidak pernah memanggil deep
  let nT1 = 0; const hitung: AlatPipa["deep"] = async () => { nT1++; throw new Error("deep tidak boleh dipanggil di sini"); };
  const idT1 = masuk("TokT1", "solana", "T1_ANTRE"); await corongTick(kini, undefined, db3, alat(hitung));
  const T1 = lihat(idT1, "T1");
  harap(nT1 === 0 && T1.status === "T2_ANTRE" && !/deep/.test(T1.alasan) && (JSON.parse(T1.nilai_json!) as { deep: unknown; deepTahap: string }).deep === null, "T1 LOLOS (Solana) → T2_ANTRE TANPA memanggil deep; pipa_nilai T1 deep = null");
  harap(kartuTeks.some((x) => /🔬 FORENSIK/.test(x) && /Deep analysis on-chain menyusul bila token lolos narasi & punya plan/.test(x)), "kartu T1 forensik memuat baris 'deep menyusul'");
  // token TANPA_RENCANA tidak pernah memakai kuota deep (T2 → T3 tanpa lilin → TANPA_RENCANA)
  for (let i = 1; i <= 4; i++) await corongTick(kini + i, undefined, db3, alat(hitung));
  harap(nT1 === 0 && lihat(idT1).status === "TANPA_RENCANA" && lihat(idT1).nilai_json === null, "token TANPA_RENCANA: deep 0 panggilan, tidak ada baris T3D");

  kartuTeks.length = 0;
  const idA = masuk("TokBersih"); await corongTick(kini, undefined, db3, alat(hasilTetap(dasar(dua0((i) => (i < 3 ? { saldoSol: 1 } : {}))))));
  const A = lihat(idA); const nA = JSON.parse(A.nilai_json!) as { deep: { hasil: { komponen: unknown[]; risikoInsider: number } } };
  harap(A.status === "T4_ANTRE" && A.vonis === "LOLOS" && A.versi_aturan === "PIPA-2" && /deep: ⚠️ RISIKO RENDAH — bukan sinyal entry/.test(A.alasan) && !/BUY_NOW/.test(A.alasan) && nA.deep.hasil.komponen.length === 9, `T3D deep bersih + WARN → T4_ANTRE, WARN tidak menolak; 9 komponen mentah di pipa_nilai 'T3D' (${A.alasan.slice(-60)})`);
  harap(kartuTeks.length === 1 && /🔬 DEEP ANALYSIS ✅ LOLOS/.test(kartuTeks[0]!) && /🔬 DEEP ANALYSIS — ambang MEMEBADI/.test(kartuTeks[0]!) && /Risiko insider .*TINGGI = BURUK/.test(kartuTeks[0]!) && /📋 RISIKO RENDAH — bukan sinyal entry/.test(kartuTeks[0]!) && !/BUY_NOW/.test(kartuTeks[0]!), "kartu 🔬 DEEP ANALYSIS lengkap (komponen + risikoInsider + rekomendasi) dikirim di T3D");

  const idB = masuk("TokPabrik"); await corongTick(kini + 1, undefined, db3, alat(hasilTetap(dasar(dua0(), { dev: { ...devBersih, nTokenDibuat: 10_304 } }))));
  harap(lihat(idB).status === "TOLAK" && lihat(idB).tahap_berhenti === "T3D" && /deep GAGAL/.test(lihat(idB).alasan), "deep GAGAL (dev pabrik) → TOLAK @T3D, tidak pernah sampai T4");
  const idC = masuk("TokSkor"); await corongTick(kini + 2, undefined, db3, alat(async () => ({ hasil: { ...nilaiDeep(dasar(dua0())), rekomendasi: "AVOID", alasanRekomendasi: "skor insider 75/100" }, dariCache: false, sebabKosong: null, nPanggilan: 3, durasiMs: 1, catatan: [] })));
  harap(lihat(idC).status === "TOLAK" && /deep AVOID/.test(lihat(idC).alasan), "rekomendasi AVOID tanpa komponen GAGAL → TOLAK @T3D");
  const idD = masuk("TokRpcMati"); await corongTick(kini + 3, undefined, db3, alat(hasilTetap(dasar(null, { feeDevSol: null, dev: null, escrowTerukur: false }))));
  const D = lihat(idD);
  harap(D.status === "T4_ANTRE" && D.vonis === "UNKNOWN" && /deep: ❔ cakupan 0 %/.test(D.alasan) && /deep: ❔ cakupan 0 %/.test(D.nilai_json!), "deep tak terukur → vonis UNKNOWN (≠ lolos) tetapi TETAP maju ke T4 bertanda 'deep: ❔ cakupan 0 %'");
  const idE = masuk("TokGalat"); await corongTick(kini + 4, undefined, db3, alat(async () => { throw new Error("RPC meledak"); }));
  harap(lihat(idE).status === "T4_ANTRE" && /deep: ❔ galat/.test(lihat(idE).alasan), "deep melempar galat → corong TIDAK berhenti, maju bertanda ❔");
  let dipanggil = 0; const nKartu = kartuTeks.length; const idF = masuk("0xRhToken", "robinhood"); await corongTick(kini + 5, undefined, db3, alat(async () => { dipanggil++; throw new Error("x"); }));
  harap(dipanggil === 0 && lihat(idF).status === "T4_ANTRE" && /deep: tidak tersedia untuk chain ini/.test(lihat(idF).alasan) && kartuTeks.length === nKartu, "chain non-Solana: lewat T3D tanpa memanggil deep, bercatatan, tanpa kartu");
  const idG = masuk("TokLuar"); await corongTick(kini + 6, undefined, db3, alat(hasilTetap(dasar(dua0((i) => (i < 9 ? { lahirDetik: TOKEN_LAHIR + JAM } : {})), { mcUsd: 2_000_000 }))));
  harap(lihat(idG).status === "T4_ANTRE" && /nilai mentah \(> \$500k\)/.test(lihat(idG).alasan), "MC $2M dengan nilai mentah buruk → TIDAK ditolak, label 'nilai mentah (> $500k)'");

  // kartu 📐 PLAN ditahan sejak T3 → terbit HANYA sesudah T3D diterima (LOLOS / tak-terukur-maju); TOLAK deep = tidak pernah berkartu PLAN
  const tanamPlan = (id: number): void => { db3.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'T3', ?, ?, 'LOLOS', 'uji', ?, 'PIPA-1')").run(id, kini, kini, JSON.stringify({ kartuPlanTeks: "📐 PLAN uji" })); };
  const idP1 = masuk("PlanTolak"); tanamPlan(idP1); await corongTick(kini + 9, undefined, db3, alat(hasilTetap(dasar(dua0(), { dev: { ...devBersih, nTokenDibuat: 10_304 } }))));
  const idP2 = masuk("PlanLolos"); tanamPlan(idP2); await corongTick(kini + 10, undefined, db3, alat(hasilTetap(dasar(dua0()))));
  const idP3 = masuk("PlanTakTerukur"); tanamPlan(idP3); await corongTick(kini + 11, undefined, db3, alat(async () => { throw new Error("rpc"); }));
  const idP4 = masuk("0xPlanRh", "robinhood"); tanamPlan(idP4); await corongTick(kini + 12, undefined, db3, alat(hitung));
  harap(lihat(idP1).status === "TOLAK" && !kartuTopik.includes("siapEntry|PlanTolak") && kartuTopik.includes("forensik|PlanTolak"), "deep TOLAK → TIDAK PERNAH berkartu 📐 PLAN (hanya kartu deep)");
  harap(lihat(idP2).status === "T4_ANTRE" && lihat(idP4).status === "T4_ANTRE" && kartuTopik.includes("siapEntry|PlanLolos") && kartuTopik.includes("siapEntry|PlanTakTerukur") && kartuTopik.includes("siapEntry|0xPlanRh"), "kartu 📐 PLAN terbit sesudah T3D diterima: LOLOS · tak-terukur-maju · chain non-Solana");
  harap(lihat(idP3).status === "T4_ANTRE" && kartuTeks.some((x) => /^📐 PLAN uji\n🔬 deep: ❔ galat/.test(x)), "kartu PLAN membawa tanda deep (❔ bila tak terukur)");

  // MC < $40k di gerbang T1 (nama baru & alias lama) → berhenti TANPA kartu, status OUTSIDE_STANDARD_SCOPE
  for (const [ca, nama] of [["TokKecil", "OUTSIDE_STANDARD_SCOPE"], ["TokKecilLama", "OUTSIDE_BADI_SCOPE"]] as const) {
    const gK = { vonis: nama, lingkup: "DI_BAWAH", alasan: "MC $39,999 < $40,000", skorKepatuhanPct: 0, baris: [] } as unknown as HasilGerbang;
    const idK2 = masuk(ca, "solana", "T1_ANTRE"); const nSblm = kartuTopik.length;
    await corongTick(kini + 13, undefined, db3, { ...alat(hitung), gerbangCepat: () => ({ gerbang: gK, pasokan: 1e9, liq: 9_000, mcap: 39_999 }) });
    const K2 = lihat(idK2, "T1");
    harap(K2.status === "OUTSIDE_STANDARD_SCOPE" && K2.tahap_berhenti === "T1" && /MC < \$40k \(jalur new pair ditunda pemilik\)/.test(K2.alasan) && kartuTopik.length === nSblm, `gerbang ${nama} DI_BAWAH → status OUTSIDE_STANDARD_SCOPE @T1, tanpa kartu, tidak maju`);
  }
  // migrasi 105 idempoten: baris lama NEW_PAIR_BELUM_ADA → OUTSIDE_STANDARD_SCOPE
  const idL = masuk("TokLama", "solana", "NEW_PAIR_BELUM_ADA");
  const sql105 = readFileSync(new URL("../db/migrations/105_pipa_luar_lingkup_standar.sql", import.meta.url), "utf8").trim();
  const n105a = db3.prepare(sql105).run().changes; const n105b = db3.prepare(sql105).run().changes;
  harap(n105a === 1 && n105b === 0 && lihat(idL).status === "OUTSIDE_STANDARD_SCOPE" && /lingkup standar/.test(teksPipa(db3, kini)) && !/NEW_PAIR_BELUM_ADA|BADI_SCOPE/.test(teksPipa(db3, kini)), "migrasi 105 (2× = idempoten) menyalin status lama; /pipa tidak lagi menampilkan nama lama");

  // kuota habis → MENUNGGU di T3D_ANTRE; sesudah 30 menit maju bertanda
  const tunggu = getConfig().pipa.deep.tungguKuotaMenit;
  const habis: AlatPipa["deep"] = async () => ({ hasil: null, dariCache: false, sebabKosong: "kuota 15 token/jam habis", nPanggilan: 0, durasiMs: 0, catatan: [] });
  const nK0 = kartuTeks.length; const idH = masuk("TokTunggu");
  const r1 = await corongTick(kini + 60_000, undefined, db3, alat(habis));
  harap(tunggu === 30 && lihat(idH).status === "T3D_ANTRE" && lihat(idH).nilai_json === null && /menunggu kuota/.test(lihat(idH).alasan) && r1!.menungguDeep === 1 && kartuTeks.length === nK0, "kuota habis → token MENUNGGU di T3D_ANTRE (bukan dilewati/ditolak), tanpa kartu & tanpa baris nilai");
  await corongTick(kini + 29 * 60_000, undefined, db3, alat(habis));
  harap(lihat(idH).status === "T3D_ANTRE", "menit ke-29: masih menunggu");
  await corongTick(kini + 31 * 60_000, undefined, db3, alat(habis));
  harap(lihat(idH).status === "T4_ANTRE" && lihat(idH).vonis === "UNKNOWN" && /deep: ❔ kuota/.test(lihat(idH).alasan) && /"kuotaHabis":true/.test(lihat(idH).nilai_json!), "sesudah 30 menit → maju ke T4_ANTRE bertanda 'deep: ❔ kuota' (tercatat)");
  const idI = masuk("TokPulih"); await corongTick(kini + 60_000, undefined, db3, alat(habis));
  await corongTick(kini + 5 * 60_000, undefined, db3, alat(hasilTetap(dasar(dua0()))));
  harap(lihat(idI).status === "T4_ANTRE" && lihat(idI).vonis === "LOLOS", "kuota pulih saat menunggu → deep dijalankan, LOLOS → T4_ANTRE");

  // urutan layanan: n_sumber terbanyak dulu, lalu yang tertua
  const urut: string[] = [];
  masuk("U1", "solana", "T3D_ANTRE", 1, kini - 5000); masuk("U3", "solana", "T3D_ANTRE", 3, kini); masuk("U2tua", "solana", "T3D_ANTRE", 2, kini - 9000); masuk("U2muda", "solana", "T3D_ANTRE", 2, kini - 1000);
  await corongTick(kini + 7, undefined, db3, alat(async (_d, _c, ca) => { urut.push(ca); return { hasil: nilaiDeep(dasar(dua0())), dariCache: false, sebabKosong: null, nPanggilan: 3, durasiMs: 1, catatan: [] }; }));
  harap(urut.join(",") === "U3,U2tua,U2muda,U1", `urutan layanan T3D: n_sumber DESC lalu tertua (${urut.join(",")})`);

  // klaim A/B pada T3D
  const idK = masuk("TokKlaim");
  const kA = klaim(db3, idK, "T3D_ANTRE", "T3D_JALAN", kini);
  harap(kA !== null && klaim(db3, idK, "T3D_ANTRE", "T3D_JALAN", kini) === null, "klaim T3D: A menang, klaim kedua kalah");
  harap(lepasKlaimBasi(db3, kini + 3600e3, 10) === 1, "klaim T3D basi dilepas kembali ke T3D_ANTRE");
  const kB = klaim(db3, idK, "T3D_ANTRE", "T3D_JALAN", kini + 3600e3);
  const hK = { vonis: "LOLOS" as const, alasan: "uji", asOf: kini, nilai: {} };
  harap(kB !== null && !selesaikanTahap(db3, idK, "T3D", hK, kini + 3600e3, kA!) && selesaikanTahap(db3, idK, "T3D", hK, kini + 3600e3, kB!) && lihat(idK).status === "T4_ANTRE", "hasil A (klaim kedaluwarsa) DITOLAK; hasil B diterima → T4_ANTRE");
  let nSerentak = 0; masuk("TokSerentak");
  const dS: AlatPipa["deep"] = async () => { nSerentak++; await new Promise((r) => setTimeout(r, 5)); return { hasil: nilaiDeep(dasar(dua0())), dariCache: false, sebabKosong: null, nPanggilan: 3, durasiMs: 1, catatan: [] }; };
  await Promise.all([corongTick(kini + 8, undefined, db3, alat(dS)), corongTick(kini + 8, undefined, db3, alat(dS))]);
  harap(nSerentak === 1, `dua tick serentak: deep dipanggil tepat 1× untuk 1 token (${nSerentak})`);
  harap(statusSesudah("T3", "LOLOS") === "T3D_ANTRE" && statusSesudah("T3D", "LOLOS") === "T4_ANTRE" && statusSesudah("T3D", "UNKNOWN") === "T4_ANTRE" && statusSesudah("T3D", "TOLAK") === "TOLAK" && statusSesudah("T3D", "LOLOS", false) === "PLAN", "perpindahan: T3 LOLOS → T3D_ANTRE; T3D LOLOS/UNKNOWN → T4_ANTRE; T3D TOLAK berhenti");
}

// ═══════════════════════════ 6. Versi aturan beku ═══════════════════════════
console.log("\n6. Versi aturan");
{
  const a = aturanAktif("PIPA-DEEP"); const c = getConfig().pipa.deep;
  harap(!!a && a.versi === VERSI_DEEP && a.dibekukanPada <= Date.now(), "PIPA-DEEP-2 terdaftar & frozen_at tidak di masa depan");
  const n = a!.nilai as Record<string, number>;
  harap(Object.entries(AMBANG_DEEP).every(([kk, v]) => n[kk] === v), "setiap ambang AMBANG_DEEP = nilai beku");
  const u = aturanAktif("PIPA-URUTAN"); const nu = (u?.nilai ?? {}) as Record<string, number | string | boolean>;
  harap(!!u && u.versi === "PIPA-2" && u.dibekukanPada <= Date.now() && nu.t1MemanggilDeep === false && nu.deepDiTahap === "T3D", "PIPA-2 (urutan: deep di T3D) terdaftar & frozen_at tidak di masa depan");
  harap(nu.maksTokenPerJam === c.maksTokenPerJam && c.maksTokenPerJam === 15 && nu.tungguKuotaMenit === c.tungguKuotaMenit, "kuota deep 15 token/jam & batas tunggu 30 mnt = nilai beku PIPA-2 (PIPA-DEEP-1 tetap mencatat 6 — baris lama terbaca)");
  harap(n.maksPanggilanPerToken === c.maksPanggilanPerToken && n.cacheMenit === c.cacheMenit && c.maksPanggilanPerToken <= 25 && c.batasDetik <= 45, "config pipa.deep = nilai beku; ≤ 25 panggilan, ≤ 45 dtk");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
