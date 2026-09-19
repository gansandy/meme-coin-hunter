// UJI KOREKSI P1 PIPA (19 Sep 2026; review & audit PM Astra) — murni + SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-koreksi.ts
// 1 identitas CA + rekonsiliasi · 3 label PLAN/T4 · 4 WAJIB vs OPSIONAL · 5 manifest (fee unit, cakupan 2/20, arah
// risikoInsider, peran WARN-only) · 6 gerbang PIPA-GATE-1 (renounced, churn dari matriks, batas 39.999/40.000/500.000/500.001).
// (Klaim A/B, galat SQL, repost lintas kanal, adapter nyata → uji-pipa-adapter.ts.)
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { gerbangBd, paramBd } from "../belajar/bd.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import { ringkasAlpha, type KonteksAturan } from "../pipa/alphaMasuk.js";
import type { JejakAlpha } from "../pipa/semestaAlpha.js";
import { kunciCa, kunciToken } from "../pipa/identitas.js";
import { rekonsiliasiCa } from "../pipa/rekonsiliasiCa.js";
import { statusSesudah, vonisT0, vonisT1, STATUS_PLAN, STATUS_T4_ANTRE, T4_TERPASANG } from "../pipa/corong.js";
import { kartuCekStandar, kartuPlan, NAMA_TOPIK } from "../pipa/kartu.js";
import { KEBIJAKAN_KOMPONEN, peran } from "../pipa/kebijakan.js";
import { MANIFEST_AMBANG, ambang, cakupanSampel, pitaFeeDev } from "../pipa/manifestAmbang.js";
import { gerbangChurn, gerbangPipa, gerbangRenounced, lingkupBadi, VERSI_GERBANG_PIPA, type MasukanGerbangPipa } from "../pipa/gerbangCepat.js";
import { barisKartuDeep, nilaiDeep, type HolderDeep, type MasukanDeep } from "../pipa/deepAnalysis.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const KINI = 1_789_000_000_000;

// ═══════════════════════════ 1. Identitas CA ═══════════════════════════
console.log("\n1. Identitas (chain, CA): Solana peka huruf, EVM tidak");
const SOL_A = "AbCdEfGhJkLmNpQrStUvWxYz123456789AbCdEfGhJk1";
const SOL_B = SOL_A.toLowerCase();   // alamat LAIN yang hanya berbeda besar/kecil huruf
const EVM_1 = "0xAbCdEf0000000000000000000000000000000001";
{
  harap(kunciCa("solana", SOL_A) === SOL_A && kunciCa("solana", SOL_A) !== kunciCa("solana", SOL_B), "kunciCa Solana mempertahankan huruf: dua alamat beda huruf = dua kunci");
  harap(kunciCa("bsc", EVM_1) === EVM_1.toLowerCase() && kunciCa("bsc", EVM_1) === kunciCa("bsc", EVM_1.toUpperCase().replace("0X", "0x")), "kunciCa EVM: variasi case → satu kunci huruf kecil");
  harap(kunciCa(null, `  ${SOL_A} `) === SOL_A && kunciToken("solana", SOL_A) === `solana|${SOL_A}`, "trim saja; kunci lintas chain memuat chain");
  const K: KonteksAturan = { minKeluarga: 2, hijauMinUsd: 450, konfluensiMinCaller: 3, hijau: new Set(), rosterValid: new Set(), handleKuat: new Set(), kanalGradeA: [] };
  const j = (ca: string, sumber: JejakAlpha["sumber"], keluarga: JejakAlpha["keluarga"]): JejakAlpha => ({ ca, sumber, keluarga, pada: KINI, handle: null, usd: null, symbol: null, tanda: null });
  const rs = ringkasAlpha([j(SOL_A, "dex_trending", "C"), j(SOL_B, "kol_alert", "A")], K, "solana");
  harap(rs.length === 2 && rs.every((r) => r.nKeluarga === 1 && !r.layak), "ringkasAlpha: dua alamat Solana beda huruf TIDAK bergabung (masing-masing 1 keluarga, tidak layak)");
  const re = ringkasAlpha([j(EVM_1, "dex_trending", "C"), j(EVM_1.toLowerCase(), "kol_alert", "A")], K, "bsc");
  harap(re.length === 1 && re[0]!.nKeluarga === 2 && re[0]!.layak && re[0]!.caKunci === EVM_1.toLowerCase(), "ringkasAlpha: variasi case EVM BERGABUNG (2 keluarga → layak)");
}
console.log("\n1b. Rekonsiliasi ca_kunci lama (huruf kecil) — dry-run, terapkan, ambigu, idempoten");
{
  const d = new Database(":memory:"); jalankanMigrasiKe(d);
  const tok = d.prepare("INSERT INTO tokens (chain, address, first_seen_at, last_updated_at) VALUES ('solana', ?, 1, 1)");
  const S1 = "So1MixedCaseAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1"; const S2 = "So2HanyaDiPipaBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2";
  const S3a = "So3AmbiguCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3"; const S3b = "so3AMBIGUCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3";
  tok.run(S1); tok.run(S3a); tok.run(S3b);
  const pt = d.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, status, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, ?, ?, ?, 'T0_ANTRE', 1, 1, 'PIPA-1')");
  pt.run(`solana|${S1.toLowerCase()}|100`, "solana", S1, S1.toLowerCase());
  pt.run(`solana|${S2.toLowerCase()}|100`, "solana", S2, S2.toLowerCase());
  pt.run(`solana|${S3a.toLowerCase()}|100`, "solana", S3a.toLowerCase(), S3a.toLowerCase());     // ejaan asli hilang → hanya tokens → 2 kandidat
  pt.run(`bsc|${EVM_1.toLowerCase()}|100`, "bsc", EVM_1.toLowerCase(), EVM_1.toLowerCase());
  pt.run("solana|hilangtakadadimanapunxxxxxxxxxxxxxxxxxxxxxx|100", "solana", "hilangtakadadimanapunxxxxxxxxxxxxxxxxxxxxxx", "hilangtakadadimanapunxxxxxxxxxxxxxxxxxxxxxx");
  d.prepare("INSERT INTO pipa_kartu (kunci, topik, chain, ca_kunci, pada, tujuan) VALUES (?, 'alpha', 'solana', ?, 1, 'utama')").run(`alpha|solana|${S1.toLowerCase()}|7`, S1.toLowerCase());
  const kering = await rekonsiliasiCa(d, { batch: 2 });
  const sebelum = d.prepare("SELECT COUNT(*) n FROM pipa_token WHERE ca_kunci_status IS NOT NULL OR ca_kunci <> lower(ca_kunci)").get() as { n: number };
  harap(!kering.terapkan && kering.nDiperiksa === 6 && sebelum.n === 0, `dry-run memeriksa 6 baris dan TIDAK mengubah apa pun (${JSON.stringify(kering.perStatus)})`);
  const h = await rekonsiliasiCa(d, { terapkan: true, batch: 2 });
  const r = (ca: string) => d.prepare("SELECT kunci, ca_kunci, ca_kunci_status s FROM pipa_token WHERE lower(ca) = ?").get(ca.toLowerCase()) as { kunci: string; ca_kunci: string; s: string };
  harap(r(S1).ca_kunci === S1 && r(S1).s === "dipulihkan" && r(S1).kunci === `solana|${S1}|100`, "Solana ada di tokens → huruf dipulihkan + kolom kunci ikut + status 'dipulihkan'");
  harap(r(S2).ca_kunci === S2 && r(S2).s === "dipulihkan_tanpa_tokens", "Solana hanya di kolom ca pipa → 'dipulihkan_tanpa_tokens'");
  harap(r(S3a).ca_kunci === S3a.toLowerCase() && r(S3a).s === "ambigu", "dua ejaan di tokens → 'ambigu', baris TIDAK diubah");
  harap(r(EVM_1).s === "asli" && r(EVM_1).ca_kunci === EVM_1.toLowerCase(), "EVM: huruf kecil memang benar → 'asli'");
  harap(r("hilangtakadadimanapunxxxxxxxxxxxxxxxxxxxxxx").s === "tak_ditemukan", "tidak ada di mana pun → 'tak_ditemukan', tidak diubah");
  const kk = d.prepare("SELECT kunci, ca_kunci, ca_kunci_status s FROM pipa_kartu").get() as { kunci: string; ca_kunci: string; s: string };
  harap(kk.ca_kunci === S1 && kk.kunci === `alpha|solana|${S1}|7` && kk.s === "dipulihkan", "pipa_kartu (tanpa kolom ca) dipulihkan lewat tokens");
  harap(h.nTokensDipindai === 3 && (await rekonsiliasiCa(d, { terapkan: true })).nDiperiksa === 0, "tokens dipindai dalam batch kecil; putaran kedua = 0 baris (idempoten)");
}

// ═══════════════════════════ 3. Label PLAN / T4 ═══════════════════════════
console.log("\n3. T3 = PLAN (bukan SIAP ENTRY); T4_ANTRE disediakan");
{
  harap(statusSesudah("T3", "LOLOS") === "T3D_ANTRE" && statusSesudah("T3D", "LOLOS", false) === STATUS_PLAN && STATUS_PLAN === "PLAN", "PIPA-2: T3 LOLOS → T3D_ANTRE (deep); T3D lolos → PLAN selama evaluator Runner Detection belum ada (t4Terpasang = false)");
  harap(T4_TERPASANG && statusSesudah("T3D", "LOLOS") === STATUS_T4_ANTRE && statusSesudah("T3D", "TOLAK") === "TOLAK", "PIPA-RD-1 + PIPA-2: evaluator T4 TERPASANG → T3D lolos = T4_ANTRE (tetap BUKAN SIAP); deep TOLAK berhenti sebelum T4");
  harap(statusSesudah("T3D", "UNKNOWN", true) === STATUS_T4_ANTRE && STATUS_T4_ANTRE === "T4_ANTRE", "deep tak terukur (UNKNOWN bertanda) tetap masuk T4_ANTRE (Runner Detection) — urutan pemilik benar");
  harap(statusSesudah("T3", "TOLAK") === "TANPA_RENCANA" && statusSesudah("T2", "UNKNOWN") === "T3_ANTRE" && statusSesudah("T1", "UNKNOWN") === "UNKNOWN", "perpindahan lain tidak berubah");
  const r = { mcKini: 100_000, invalidasi: 50_000, catatanUkuran: "ukuran kecil", skenario: [{ kode: "A", nama: "retest", ambil: true, alasanSkip: null, zonaLo: 80_000, zonaHi: 90_000, entry: 85_000, sl: 70_000, tp: [150_000], rr: 3, konfirmasi: "", dasar: "", major: false }] };
  const k1 = kartuPlan({ symbol: "X", chain: "solana", ca: SOL_A, r: r as never, terpenuhi: { narasi: "PERHATIAN_SAJA", narasiTeks: "3 alert", wallet: "ADA_BELI_MUTU_BELUM_DINILAI", walletTeks: "ada beli keluarga A, mutu wallet BELUM dinilai" } });
  harap(/^📐 PLAN — BELUM DIEVALUASI RUNNER DETECTION/.test(k1) && /Terpenuhi: STRUKTUR SAJA/.test(k1) && /HANYA perhatian pasar/.test(k1) && /BUKAN READY ENTRY/.test(k1) && !/SIAP ENTRY/.test(k1), "kartu: judul PLAN + 'STRUKTUR SAJA' + perhatian ≠ narasi");
  const k2 = kartuPlan({ symbol: "X", chain: "solana", ca: SOL_A, r: r as never, terpenuhi: { narasi: "TESIS_BERSUMBER", narasiTeks: "tesis", wallet: "BERMUTU", walletTeks: "daftar hijau frank" } });
  harap(/Terpenuhi: struktur \+ narasi \+ wallet/.test(k2) && k2.includes(`\`${SOL_A}\``), "kartu: struktur + narasi + wallet; CA dalam backtick dengan huruf asli");
  harap(NAMA_TOPIK.deteksiRunner === "🏃 RUNNER DETECTION" && NAMA_TOPIK.siapEntry === "📐 READY ENTRY", "topik Runner Detection ada di antara Deep Analysis dan Ready Entry");
}

// ═══════════════════════════ 4. WAJIB vs OPSIONAL ═══════════════════════════
console.log("\n4. Kebijakan WAJIB vs OPSIONAL (satu tabel)");
{
  const cek = (x: { adaData?: boolean; mc?: number | null; honeypot?: boolean | null } = {}): ObjekCek => ({
    ca: SOL_A, chain: "solana", simbol: "X", nama: null, pada: KINI, tokenId: null,
    pasar: { harga: 0.001, mc: "mc" in x ? x.mc : 100_000, liq: 30_000, umurMenit: 600 },
    keamanan: { adaData: x.adaData ?? true, honeypot: "honeypot" in x ? x.honeypot : null, pajakBeliPct: null, pajakJualPct: null, freezeAuthority: null, mintAuthority: null },
    distribusi: { holderCount: null, top10Pct: null, bundlePct: null, sniperPct: null, devPct: null, freshPct: null, launchpad: null },
  } as unknown as ObjekCek);
  harap(peran("T0", "pasar", "solana") === "WAJIB" && peran("T0", "honeypot", "bsc") === "OPSIONAL" && peran("T0", "mint/freeze", "bsc") === "TAK_BERLAKU" && peran("T1", "gerbang cepat", "robinhood") === "WAJIB", "tabel: pasar & gerbang cepat WAJIB; honeypot OPSIONAL; mint/freeze TAK_BERLAKU di EVM");
  const lolos = vonisT0(cek(), null, "solana");
  harap(lolos.vonis === "LOLOS" && ["honeypot", "mint/freeze", "pajak", "scam transfer-in", "scan grup"].every((n) => lolos.opsionalHilang.includes(n)), `opsional hilang → TETAP LOLOS, tetapi tercatat (${lolos.opsionalHilang.join(", ")})`);
  const kartu = kartuCekStandar({ symbol: "X", chain: "solana", ca: SOL_A, vonis: lolos.vonis, alasan: lolos.alasan, mc: 1, liq: 1, umurJam: 1, jalur: null, scan: null, periksa: lolos.periksa, opsionalHilang: lolos.opsionalHilang });
  harap(/❔ opsional TIDAK terukur.*honeypot/.test(kartu) && /pasar \[wajib\]/.test(kartu), "kartu T0 MENAMPILKAN ❔ opsional yang hilang + menandai [wajib]");
  harap(vonisT0(cek({ adaData: false }), null, "solana").vonis === "UNKNOWN" && vonisT0(cek({ mc: null }), null, "solana").vonis === "UNKNOWN", "WAJIB hilang (data keamanan / pasar) → UNKNOWN berhenti");
  harap(vonisT0(cek({ honeypot: true }), null, "solana").vonis === "TOLAK", "opsional terukur BURUK tetap TOLAK");
  harap(!vonisT0(cek(), null, "bsc").periksa.some((p) => p.nama === "mint/freeze"), "EVM: baris mint/freeze tidak dihitung (TAK_BERLAKU)");
  const g = { vonis: "LOLOS" as const, baris: [], alasan: "", nGagal: 0, nUnknown: 0, skorKepatuhanPct: 80, ringkas: "" };
  const t1 = vonisT1({ gerbang: g, rug: null, bundle: null, distribusi: { hasil: "TIDAK_TAHU", alasan: "-" }, scam: null, scamTerukur: false });
  harap(t1.vonis === "LOLOS" && t1.opsionalHilang.length === 4 && /opsional ❔: skor rug, bundle, distribusi holder, scam transfer-in/.test(t1.alasan), "T1: gerbang LOLOS + rug/bundle/distribusi/scam hilang → LOLOS tetapi ❔ tertulis di alasan (kebijakan eksplisit)");
  harap(vonisT1({ gerbang: null, rug: null, bundle: null, distribusi: null, scam: null, scamTerukur: false }).vonis === "UNKNOWN", "T1: gerbang cepat (WAJIB) hilang → UNKNOWN");
  harap(Object.keys(KEBIJAKAN_KOMPONEN.T2).join() === "perhatian pasar,tesis bersumber", "T2 memisahkan 'perhatian pasar' dari 'tesis bersumber'");
}

// ═══════════════════════════ 5. Manifest ambang ═══════════════════════════
console.log("\n5. Manifest ambang MEMEBADI");
{
  harap(MANIFEST_AMBANG.every((a) => a.kunci && a.sumber && a.unit && a.penyebut && a.pembanding && a.peran && a.semesta && a.unknown && a.status), `semua ${MANIFEST_AMBANG.length} ambang punya sumber/unit/penyebut/pembanding/peran/semesta/aturan-unknown`);
  harap(ambang("top10")!.peran === "WARN_ONLY" && ambang("saldo_sol")!.peran === "WARN_ONLY" && ambang("transfer_in")!.peran === "BENDERA" && ambang("churn_swaps_holder")!.status === "KONFLIK", "top-10 > 30 % & saldo < 2 SOL = WARN-only; transfer-in ≥ 10/15 = BENDERA; churn swaps/holder = KONFLIK");
  const f = pitaFeeDev(14.4, 92_000);
  harap(f.patokanSol !== null && Math.abs(f.patokanSol - 9.2) < 1e-9 && f.pita === "PASS" && Math.round(f.pct!) === 157, "fee dev: patokan = MC_USD ÷ 10.000 = 9,2 SOL (msg 255: 14,4 SOL = 156 % PASS)");
  harap(pitaFeeDev(3.13, 78_500).pita === "FAIL" && pitaFeeDev(3.14, 78_500).pita === "WARN" && pitaFeeDev(5.49, 78_500).pita === "WARN" && pitaFeeDev(5.495, 78_500).pita === "PASS", "pita: < 40 % FAIL · 40–<70 % WARN · ≥ 70 % PASS (tepi 39,9/40,0/69,9/70,0)");
  harap(pitaFeeDev(null, 78_500).pita === "UNKNOWN" && pitaFeeDev(3, null).pita === "UNKNOWN" && pitaFeeDev(3, 0).pita === "UNKNOWN", "fee/MC null atau MC 0 → UNKNOWN (bukan 0 %)");
  harap(/BUKAN global trading fee/.test(ambang("fee_dev")!.catatan) && /TIDAK BOLEH dilabeli fee dev/.test(ambang("fee_dev")!.catatan), "manifest melarang melabeli estimasi volume×tarif sebagai fee dev");
  const c = cakupanSampel(2, 20, 10);
  harap(c.teks === "2/20" && !c.cukup, "cakupan sampel 2 dari 20 → '2/20' + tidak cukup");
  const NOW = Math.floor(KINI / 1000); const tua = NOW - 200 * 86400;
  const hd = (i: number, lahir: number | null): HolderDeep => ({ alamat: `W${i}`, pctSupply: 1, pool: false, saldoSol: 5, lahirDetik: lahir, funder: null, buyTx: 1, sellTx: 0, jualPctPosisi: 0, terjualPctSupply: 0, transferIn: false, sumberTransfer: null, transferInDetik: null });
  const m: MasukanDeep = { mcUsd: 90_000, liqUsd: 27_000, nowDetik: NOW, tokenLahirDetik: NOW - 3600, poolBukaDetik: NOW - 3000, holders: Array.from({ length: 20 }, (_, i) => hd(i, i < 2 ? tua : null)), feeDevSol: 9, dev: null, escrowTerukur: false };
  const d = nilaiDeep(m); const fr = d.komponen.find((k) => k.kunci === "fresh48")!;
  harap(fr.vonis === "UNKNOWN" && fr.nilai === null && /2 dari 20/.test(fr.bukti), `fresh: terukur 2 dari 20 → UNKNOWN + '2 dari 20' (18 sisanya TIDAK dianggap aman) — "${fr.bukti.slice(0, 70)}"`);
  const batasAtas = nilaiDeep({ ...m, holders: Array.from({ length: 20 }, (_, i) => ({ ...hd(i, NOW - 3600), lahirBatasAtas: true })) }).komponen.find((k) => k.kunci === "fresh48")!;
  harap(batasAtas.vonis === "UNKNOWN", "first-tx dari riwayat TERBATAS (batas atas) di dalam 48 j ≠ tanggal lahir → tidak dihitung fresh → UNKNOWN");
  harap("risikoInsider" in d && !("skorInsider" in d) && barisKartuDeep(d).some((b) => /Risiko insider \d+\/100 — TINGGI = BURUK \(arah terbalik dari skor sumber msg 575\)/.test(b)), "skor kita bernama risikoInsider; kartu menulis arah (tinggi = buruk, kebalikan msg 575)");
  const ti = nilaiDeep({ ...m, holders: Array.from({ length: 20 }, (_, i) => ({ ...hd(i, tua), transferIn: i < 10, sumberTransfer: null })) });
  harap(ti.rekomendasi !== "AVOID" && ti.komponen.find((k) => k.kunci === "transferIn")!.vonis === "WARN", `transfer-in 10/15 = BENDERA (WARN, ${ti.rekomendasi}) — bukan otomatis AVOID`);
}

// ═══════════════════════════ 6. Gerbang PIPA-GATE-1 ═══════════════════════════
console.log(`\n6. Gerbang cepat ${VERSI_GERBANG_PIPA} (BD-2 tidak diubah)`);
{
  const p = paramBd();
  const rug = { skor: 10, keras: false, komponen: [] };
  const M = (x: Partial<MasukanGerbangPipa> = {}): MasukanGerbangPipa => ({ chain: "solana", mcapUsd: 78_500, liqUsd: 21_249, vol24Usd: 78_500 * 3.7, holder: 1266, swapPerJam: null, top10Pct: 19.4, rug, mintAuthority: false, freezeAuthority: false, ...x });
  // (a) renounced
  harap(gerbangRenounced("solana", null, false).vonis === "unknown" && gerbangRenounced("solana", false, null).vonis === "unknown", "(a) mint null + freeze false → UNKNOWN (BUKAN 'keduanya dilepas')");
  harap(gerbangRenounced("solana", false, false).vonis === "lolos" && gerbangRenounced("solana", true, false).vonis === "gagal" && gerbangRenounced("solana", null, true).vonis === "gagal" && gerbangRenounced("solana", null, null).vonis === "unknown", "(a) keduanya false → LOLOS; satu aktif → GAGAL; keduanya null → UNKNOWN");
  harap(gerbangPipa(M({ mintAuthority: null }), p).vonis === "UNKNOWN" && gerbangBd({ ...M({ mintAuthority: null }) }, p).baris.find((b) => b.nama === "renounced")!.vonis === "lolos", "(a) probe PM: PIPA-GATE-1 = UNKNOWN, sedangkan BD-2 (beku, tidak diubah) masih 'lolos'");
  harap(!gerbangRenounced("bsc", null, null).wajib, "(a) EVM: renounced tidak berlaku → tidak memblokir");
  // (b) churn — matriks kartu nyata
  const pvp = M({ swapPerJam: 8303 });                                   // msg 341: 8303 swap / 1266 holder = 6,56; vol/MC 3,7×
  const gp = gerbangPipa(pvp, p);
  harap(gp.baris.find((b) => b.nama === "churn_bot")!.vonis === "warn" && gp.vonis === "LOLOS" && gerbangBd(pvp, p).vonis === "REJECT", "(b) msg 341 (6,56 swap/holder, vol/MC 3,7×): PIPA-GATE-1 = WARN → LOLOS; BD-2 tetap REJECT (perilaku beku terdokumentasi)");
  harap(gerbangChurn({ swapPerJam: null, holder: 500, vol24Usd: 35.7 * 100_000, mcapUsd: 100_000 }, p).vonis === "gagal", "(b) msg 1464: vol/MC 35,7× saja → GAGAL");
  harap(gerbangChurn({ swapPerJam: 8.1 * 100, holder: 100, vol24Usd: 11.5 * 100_000, mcapUsd: 100_000 }, p).vonis === "gagal", "(b) msg 20: 8,1 swap/holder + vol/MC 11,5× → GAGAL (64/64 kartu)");
  harap(gerbangChurn({ swapPerJam: 7.4 * 893, holder: 893, vol24Usd: 3.0 * 116_200, mcapUsd: 116_200 }, p).vonis === "warn", "(b) msg 354: 7,4 swap/holder + vol/MC 3,0× → WARN (sama dengan kartu mereka)");
  harap(gerbangChurn({ swapPerJam: 7, holder: 1, vol24Usd: null, mcapUsd: null }, p).vonis === "warn" && gerbangChurn({ swapPerJam: 100, holder: 100, vol24Usd: 2e5, mcapUsd: 1e5 }, p).vonis === "lolos" && gerbangChurn({ swapPerJam: null, holder: null, vol24Usd: null, mcapUsd: null }, p).vonis === "unknown", "(b) sh > 5 tanpa vol/MC → WARN; keduanya sehat → LOLOS; tak terukur → UNKNOWN");
  harap(gerbangChurn({ swapPerJam: null, holder: null, vol24Usd: 10 * 1e5, mcapUsd: 1e5 }, p).vonis === "lolos" && gerbangChurn({ swapPerJam: null, holder: null, vol24Usd: 10.1 * 1e5, mcapUsd: 1e5 }, p).vonis === "gagal", "(b) tepi vol/MC: 10,0× lolos · 10,1× gagal (min FAIL teramati 10,1×)");
  // (c) lingkup
  const L = (mc: number) => gerbangPipa(M({ mcapUsd: mc, liqUsd: mc * 0.3, vol24Usd: mc }), p);
  harap(lingkupBadi(39_999, p) === "DI_BAWAH" && lingkupBadi(40_000, p) === "DALAM" && lingkupBadi(500_000, p) === "DALAM" && lingkupBadi(500_001, p) === "DI_ATAS" && lingkupBadi(null, p) === "TAK_TERUKUR", "(c) batas: 39.999 DI_BAWAH · 40.000 DALAM · 500.000 DALAM · 500.001 DI_ATAS · null TAK_TERUKUR");
  harap(L(39_999).vonis === "OUTSIDE_STANDARD_SCOPE" && L(500_001).vonis === "OUTSIDE_STANDARD_SCOPE" && /MC < \$40k \(jalur new pair ditunda pemilik\)/.test(L(39_999).alasan) && /di luar lingkup standar \(> \$500k\): ambang standar tidak berlaku, nilai mentah/.test(L(500_001).alasan) && L(40_000).vonis === "LOLOS" && L(500_000).vonis === "LOLOS", "(c) 39.999 / 500.001 = OUTSIDE_STANDARD_SCOPE (bukan REJECT); tepat di batas = dinilai normal");
  harap(gerbangBd(M({ mcapUsd: 500_001, liqUsd: 150_000, vol24Usd: 500_001 }), p).vonis === "REJECT", "(c) BD-2 (beku) tetap REJECT di 500.001 — tidak diubah");
  const atas = L(2_000_000);
  harap(atas.baris.every((b) => b.vonis === "unknown" && !b.wajib) && atas.baris.some((b) => /^mentah: /.test(b.detail)) && atas.nGagal === 0, "(c) > $500k: SEMUA baris ❔ 'mentah', tidak ada yang lolos/gagal atas nama ambang Badi");
  const jelek = gerbangPipa(M({ mcapUsd: 2_000_000, liqUsd: 1_000, vol24Usd: 2_000_000 * 50, mintAuthority: true }), p);
  harap(jelek.vonis === "OUTSIDE_STANDARD_SCOPE" && jelek.baris.some((b) => /di dalam semesta = gagal/.test(b.detail)), "(c) nilai buruk di luar semesta tetap TERLIHAT ('di dalam semesta = gagal') tetapi tidak memvonis");
  const v = vonisT1({ gerbang: L(39_999), rug: null, bundle: null, distribusi: null, scam: null, scamTerukur: false });
  harap(v.vonis === "UNKNOWN" && v.luar === "DI_BAWAH" && vonisT1({ gerbang: L(500_001), rug: null, bundle: null, distribusi: null, scam: "didebu", scamTerukur: true }).vonis === "TOLAK", "(c) vonisT1: OUTSIDE → UNKNOWN + luar; penolak KITA (scam) tetap menolak di luar semesta");
  harap(gerbangPipa(M({ mcapUsd: null }), p).vonis === "UNKNOWN", "(c) MC null → UNKNOWN (bukan OUTSIDE)");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
