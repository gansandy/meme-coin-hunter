// UJI UNIT RUNNER WATCH — MURNI, TANPA JARINGAN, TANPA DB berkas (10 Sep 2026, rencana cari-runner §5; bagian 1d memakai
// SQLite in-memory dengan skema migrasi untuk sumber watchlist thesis/narasi/early — tetap tanpa config, tanpa RPC).
//   npx tsx src2/alat/uji-runner-watch.ts                 → uji sintetis skorMasuk / hard filter / akselerasi / transisi
//   npx tsx src2/alat/uji-runner-watch.ts --json rw-dump.json  → tambah uji data: token F yang terbukti runner (≥3× dalam 6 jam)
//        vs yang mati (tidak pernah ≥1,2× dan sempat ≤ 0,5×) HARUS terpisah pada skor maks pra-lari (gagal → exit 1).
// Keluar dengan kode 1 bila ada uji gagal.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { hitungMetrik, OPSI_METRIK_DEFAULT, type BarisMikro, type DeretToken } from "../runner/metrik.js";
import { BONUS_SUMBER, PARAM_BAWAAN, susunWatchlistLengkap } from "../runner/watchlist.js";
import { aliranBerurut, BOBOT_EARLY, bobotChain, BONUS_TEKANAN, hardFilterMasuk, hitungSkorMasuk, jalurMasuk, KONTEKS_KOSONG, persentilDari, rangeHarga, type BaselineChain, type KonteksMasuk } from "../runner/skorMasuk.js";
import { susunEarly } from "../runner/konteksMasuk.js";
import { distribusiTidakTerserap, hitungAkselerasi, keadaanAwal, lintasanTeks, PARAM_TRANSISI_DEFAULT, tambahRiwayat, TIMING_MATI, transisiState, type Akselerasi, type KeadaanPra, type TitikSkor } from "../runner/akselerasi.js";
import { bacaDump, replayToken, siapkanToken, type HasilToken } from "./backtest-runner-watch.js";
import { BATAS_STATE_DEFAULT } from "../runner/skor.js";

let gagal = 0, lulus = 0;
function uji(nama: string, ok: boolean, ket = ""): void {
  if (ok) { lulus++; console.log(`  ok   ${nama}${ket ? " — " + ket : ""}`); } else { gagal++; console.log(`  GAGAL ${nama}${ket ? " — " + ket : ""}`); }
}

const T0 = Date.UTC(2026, 8, 10, 0, 0, 0);
/** Deret sintetis: harga[i] per menit, aliran per menit (beli, jual USD), liq tetap. */
function deret(harga: number[], beli: number[], jual: number[], liq = 50_000, pembeliUnik = 4, penjualUnik = 2): DeretToken {
  const mikro: BarisMikro[] = harga.map((h, i) => ({ ts: T0 + i * 60_000, harga: h, liq, holders: 200 + i, beliUsd: beli[i] ?? 0, jualUsd: jual[i] ?? 0, nBeli: 5, nJual: 3, pembeliUnik, pembeliBaru: Math.round(pembeliUnik * 0.6), pembeliUlang: pembeliUnik - Math.round(pembeliUnik * 0.6), penjualUnik, beliMaks: (beli[i] ?? 0) * 0.3, jualMaks: (jual[i] ?? 0) * 0.5 }));
  return { mikro, snap: [], holder: [] };
}
function konteksDari(d: DeretToken, ts: number, ubah: Partial<KonteksMasuk> = {}): KonteksMasuk {
  const k = KONTEKS_KOSONG(ts, "robinhood");
  k.umurMenit = 120; k.mcap = 300_000;
  k.keamanan = { adaData: true, honeypot: false, pajakBeliPct: 1, pajakJualPct: 1, top10Pct: 20, bundlerPct: 5, devPct: 2, sniperPct: 10, freshPct: 20, lpLockedPct: 95 };
  k.aliran = aliranBerurut(d, ts); k.range30Pct = rangeHarga(d, ts, 30);
  k.liq24 = { maks24j: 50_000, liqMasukWatch: 50_000 };
  k.memori = { adaData: true, adaProfil: false, pembeliTierA: 0, pembeliTierB: 0, pembeliTierX: 0, callerHitRateMaks: null, nCaller: 0, tokenPernahLari: false, nLari: 0 };
  return { ...k, ...ubah };
}

console.log("1) Entry Score sintetis");
{
  // ABSORPSI: net sell besar (~8% liq per 5 mnt) tetapi harga hanya turun 2% → flow tinggi
  const n = 40;
  const hargaA = Array.from({ length: n }, (_, i) => 100 * (1 - 0.02 * (i / n)));
  const jualA = Array.from({ length: n }, () => 800), beliA = Array.from({ length: n }, () => 100);
  const dA = deret(hargaA, beliA, jualA);
  const tsA = T0 + (n - 1) * 60_000;
  const mA = hitungMetrik(dA, tsA, OPSI_METRIK_DEFAULT);
  const hA = hitungSkorMasuk(mA, konteksDari(dA, tsA), "robinhood");
  // DUMP: net sell sama tetapi harga jatuh 2× mekanis (−40% dalam 15 mnt)
  const hargaB = Array.from({ length: n }, (_, i) => 100 * (1 - 0.6 * (i / n)));
  const dB = deret(hargaB, beliA, jualA);
  const hB = hitungSkorMasuk(hitungMetrik(dB, tsA, OPSI_METRIK_DEFAULT), konteksDari(dB, tsA), "robinhood");
  uji("absorpsi > dump pada komponen flow", hA.komponen.flow.nilai > hB.komponen.flow.nilai + 3, `flow ${hA.komponen.flow.nilai.toFixed(1)} vs ${hB.komponen.flow.nilai.toFixed(1)} (rasio absorpsi 15m ${mA.j15.rasioAbsorpsi?.toFixed(2)} vs ${hitungMetrik(dB, tsA, OPSI_METRIK_DEFAULT).j15.rasioAbsorpsi?.toFixed(2)})`);
  uji("absorpsi skor total > dump (komponen lain sama)", hA.skor > hB.skor + 5, `skor ${hA.skor} vs ${hB.skor}`);
  uji("komponen tanpa data keluar dari penyebut", !hA.komponen.walletQ.adaData && hA.maksTersedia === 100 - bobotChain("robinhood").walletQ, `maksTersedia ${hA.maksTersedia}`);
  uji("hard filter lolos pada konteks sehat", hA.hardFilter.lolos, hA.hardFilter.alasan.join("; "));
  uji("dataCukup dengan 15 baris mikro", hA.dataCukup);
  // NET BUY NAIK 3 jendela + harga flat → flow & tanda.netBuyNaik
  const beliC = Array.from({ length: n }, (_, i) => (i < n - 15 ? 100 : i < n - 10 ? 200 : i < n - 5 ? 400 : 800));
  const hargaC = Array.from({ length: n }, () => 100);
  const dC = deret(hargaC, beliC, Array.from({ length: n }, () => 100));
  const hC = hitungSkorMasuk(hitungMetrik(dC, tsA, OPSI_METRIK_DEFAULT), konteksDari(dC, tsA), "robinhood");
  uji("net buy naik 3 jendela terdeteksi", hC.tanda.netBuyNaik, `net5×3 ${hC.komponen.flow.catatan}`);
  uji("harga flat terdeteksi (|Δ15| ≤ 5, range 30m ≤ 12)", hC.tanda.flat);
  // BREAKDOWN → struktur 0
  const hargaD = [...Array.from({ length: 10 }, () => 100), ...Array.from({ length: 10 }, (_, i) => 100 - 2 * i), ...Array.from({ length: 10 }, (_, i) => 80 + 1.5 * i), ...Array.from({ length: 10 }, (_, i) => 95 - 3 * i)];
  const dD = deret(hargaD, Array(40).fill(100), Array(40).fill(150));
  const mD = hitungMetrik(dD, T0 + 39 * 60_000, OPSI_METRIK_DEFAULT);
  const hD = hitungSkorMasuk(mD, konteksDari(dD, T0 + 39 * 60_000), "robinhood");
  uji("breakdown → komponen struktur 0", mD.struktur.breakdown && hD.komponen.struktur.nilai === 0, `breakdown ${mD.struktur.breakdown}, swing low ${mD.struktur.swingLowTerakhir?.harga}`);
  // HARD FILTER
  const kH = konteksDari(dA, tsA); kH.keamanan = { ...kH.keamanan, honeypot: true, top10Pct: 60, bundlerPct: 45 };
  const hf = hardFilterMasuk(mA, kH, "robinhood");
  uji("hard filter menolak honeypot/top10/bundler", !hf.lolos && hf.alasan.length === 3, hf.alasan.join("; "));
  const kU = konteksDari(dA, tsA); kU.umurMenit = 20;
  uji("hard filter menolak umur < 30 mnt", !hardFilterMasuk(mA, kU, "robinhood").lolos);
  const dLiq = deret(hargaA, beliA, jualA, 3_000);
  uji("hard filter menolak liq < lantai chain", !hardFilterMasuk(hitungMetrik(dLiq, tsA, OPSI_METRIK_DEFAULT), konteksDari(dLiq, tsA), "robinhood").lolos);
  // bobot per chain
  uji("bobot BSC liq 25 / holder 20", bobotChain("bsc").liq === 25 && bobotChain("bsc").holder === 20 && Object.values(bobotChain("bsc")).reduce((a, b) => a + b, 0) === 100);
  uji("bobot Solana & Robinhood berjumlah 100", Object.values(bobotChain("solana")).reduce((a, b) => a + b, 0) === 100 && Object.values(bobotChain("robinhood")).reduce((a, b) => a + b, 0) === 100);
  const pb = { p10: 1, p25: 2, p50: 5, p75: 10, p90: 20, n: 5000 };
  uji("persentil baseline interpolasi", Math.round(persentilDari(pb, 5)) === 50 && Math.round(persentilDari(pb, 7.5)) === 63 && persentilDari(pb, 100) === 100 && persentilDari(pb, 0) <= 10);

  console.log("1b) Jalur EARLY (token 5–30 mnt dengan pembeli berkualitas)");
  const kE = konteksDari(dA, tsA); kE.umurMenit = 20;
  uji("umur 20 mnt tanpa bukti → jalur NORMAL & hard filter menolak", jalurMasuk(kE) === "NORMAL" && !hardFilterMasuk(mA, kE, "robinhood").lolos);
  kE.early = susunEarly([{ ts: tsA - 10 * 60_000, jenis: "rh_tape", siapa: "Binkieee" }], tsA);
  uji("umur 20 mnt + 1 handle rh_tape → jalur EARLY & hard filter lolos", jalurMasuk(kE) === "EARLY" && hardFilterMasuk(mA, kE, "robinhood").lolos, kE.early.alasan.join(", "));
  const hE = hitungSkorMasuk(mA, kE, "robinhood");
  uji("EARLY memakai bobot Solana PDF di robinhood (liq 15/flow 20/walletQ 20)", hE.jalur === "EARLY" && hE.bobot.liq === BOBOT_EARLY.liq && hE.bobot.flow === 20 && hE.bobot.walletQ === 20, `bobot ${JSON.stringify(hE.bobot)}`);
  const kE2 = { ...kE, keamanan: { ...kE.keamanan, bundlerPct: 30, sniperPct: 22, top10Pct: 45 } };
  const hfE = hardFilterMasuk(mA, kE2, "robinhood");
  uji("EARLY hard filter lebih ketat: bundler 30 / sniper 22 / top10 45 ditolak (NORMAL lolos)", !hfE.lolos && hfE.alasan.length === 3 && hardFilterMasuk(mA, { ...kE2, umurMenit: 120 }, "robinhood").lolos, hfE.alasan.join("; "));
  const kE3 = { ...kE, umurMenit: 4 };
  uji("umur 4 mnt ditolak walau ada bukti", !hardFilterMasuk(mA, kE3, "robinhood").lolos && jalurMasuk(kE3) === "NORMAL");
  const kE4 = konteksDari(dA, tsA); kE4.umurMenit = 12; kE4.early = susunEarly([{ ts: tsA - 60_000, jenis: "thesis", siapa: null }], tsA);
  uji("CA di thesis ≤ 2 jam cukup untuk EARLY", jalurMasuk(kE4) === "EARLY" && kE4.early.diThesis);
  const kE5 = konteksDari(dA, tsA); kE5.umurMenit = 12; kE5.early = susunEarly([{ ts: tsA - 3 * 3600e3, jenis: "thesis", siapa: null }], tsA);
  uji("thesis 3 jam lalu tidak dihitung", jalurMasuk(kE5) === "NORMAL");
  const eProf = susunEarly([{ ts: tsA - 5 * 60_000, jenis: "profil:A", siapa: "0xabc" }, { ts: tsA - 5 * 60_000, jenis: "profil:A", siapa: "0xABC" }, { ts: tsA - 40 * 60_000, jenis: "fomo:resmi", siapa: "picadura" }], tsA);
  uji("susunEarly: wallet sama dihitung sekali, profil vs inti terpisah, pembeli berkualitas naik (ada ≤ 15 mnt)", eProf.pembeliTierAB === 1 && eProf.traderInti === 1 && eProf.pembeliBerkualitasNaik === true);
  uji("susunEarly tanpa bukti → pembeliBerkualitasNaik null", susunEarly([], tsA).pembeliBerkualitasNaik === null);

  console.log("1c) Hidden pressure sebagai komponen (behavioral change not yet priced)");
  // baseline sintetis: vol 15m token ini (≈ 27 % liq) harus P ≥ 60, respons harga (≈ 0) P ≤ 40
  const bl: BaselineChain = { semua: { volPctLiq15: { p10: 1, p25: 3, p50: 8, p75: 15, p90: 25, n: 5000 }, responHarga15: { p10: -2, p25: -0.5, p50: 0.5, p75: 2, p90: 5, n: 5000 }, netFlowPctLiq15: { p10: -2, p25: -0.5, p50: 0.2, p75: 1, p90: 3, n: 5000 } } };
  const kT0 = konteksDari(dC, tsA); // net buy naik, harga flat (deret C)
  const hT0 = hitungSkorMasuk(hitungMetrik(dC, tsA, OPSI_METRIK_DEFAULT), kT0, "robinhood", undefined, bl);
  uji("vol tinggi & harga diam TANPA konfirmasi perilaku → komponen tekanan tidak aktif (tanpa data, tidak menghukum)", !hT0.komponen.tekanan.adaData && hT0.komponen.tekanan.nilai === 0, hT0.komponen.tekanan.catatan);
  const kT1 = konteksDari(dC, tsA); kT1.early = { ...kT1.early, pembeliBerkualitasNaik: true }; // konfirmasi yang tidak menyentuh komponen lain
  const hT1 = hitungSkorMasuk(hitungMetrik(dC, tsA, OPSI_METRIK_DEFAULT), kT1, "robinhood", undefined, bl);
  uji("+ pembeli berkualitas naik → tekanan aktif, nilai 5/10 (1 konfirmasi), penyebut dasar tidak berubah", hT1.komponen.tekanan.adaData && hT1.komponen.tekanan.nilai === 0.5 * BONUS_TEKANAN && hT1.maksTersedia === hT0.maksTersedia && hT1.tanda.hiddenPressure, hT1.komponen.tekanan.catatan);
  uji("skor = skor dasar + 5 poin (bonus sesudah normalisasi, ≤ 100)", Math.abs(hT1.skor - Math.min(100, hT0.skor + 5)) < 0.15 && hT1.skor <= 100, `skor ${hT0.skor} → ${hT1.skor}`);
  const kT2 = konteksDari(dC, tsA); kT2.smart = { kini: 7, lalu1j: 4, kolKini: 2, kolLalu1j: 2, hist: [] }; kT2.walletQ = { skor: 60, dataCukup: true, nRunnerHit: 1, catatan: "" }; kT2.early = { ...kT2.early, walletQLalu: 40 };
  const hT2 = hitungSkorMasuk(hitungMetrik(dC, tsA, OPSI_METRIK_DEFAULT), kT2, "robinhood", undefined, bl);
  uji("+ walletQ naik (2 konfirmasi) → tekanan penuh 10/10", hT2.komponen.tekanan.nilai === BONUS_TEKANAN, hT2.komponen.tekanan.catatan);
  const kT3 = konteksDari(dC, tsA); kT3.smart = { kini: 7, lalu1j: 4, kolKini: null, kolLalu1j: null, hist: [] }; kT3.memori = { ...kT3.memori, adaData: false };
  const hT3 = hitungSkorMasuk(hitungMetrik(dC, tsA, OPSI_METRIK_DEFAULT), kT3, "robinhood", undefined, bl);
  uji("memory kosong → maks tekanan = 10 + bobot.memory (mengisi lubang memory)", hT3.komponen.tekanan.maks === BONUS_TEKANAN + bobotChain("robinhood").memory, `maks ${hT3.komponen.tekanan.maks}`);
  const kT4 = konteksDari(dA, tsA); kT4.smart = { kini: 7, lalu1j: 4, kolKini: null, kolLalu1j: null, hist: [] }; // deret A: net SELL besar, harga turun → respons/flow bukan "diam"
  const hT4 = hitungSkorMasuk(hitungMetrik(dB, tsA, OPSI_METRIK_DEFAULT), { ...kT4, aliran: aliranBerurut(dB, tsA), range30Pct: rangeHarga(dB, tsA, 30) }, "robinhood", undefined, bl);
  uji("harga jatuh (dump) walau smart naik → bukan hidden pressure", !hT4.komponen.tekanan.adaData, hT4.komponen.tekanan.catatan);
  uji("komponen tekanan ada di komponen_json (kunci 'tekanan')", "tekanan" in hT1.komponen);
}

console.log("1d) Watchlist: sumber thesis/alpha/narasi & EARLY (SQLite in-memory, skema migrasi)");
{
  const db = new Database(":memory:");
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of fs.readFileSync(path.join(dir, f), "utf8").split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean)) db.prepare(stmt).run();
  }
  db.pragma("foreign_keys = OFF");
  const now = T0 + 6 * 3600e3;
  const tok = db.prepare("INSERT INTO tokens (id, chain, address, symbol, status, pair_created_at, first_seen_at, last_updated_at, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd) VALUES (?, 'robinhood', ?, ?, 'NEW', ?, ?, ?, 0.001, 200000, 30000, 150, 20000)");
  const caA = "0x" + "a".repeat(40), caB = "0x" + "b".repeat(40), caC = "0x" + "c".repeat(40), caD = "0x" + "d".repeat(40);
  tok.run(1, caA, "ALPHA", now - 3 * 3600e3, now - 3 * 3600e3, now); // token dewasa dengan alert beli biasa
  tok.run(2, caB, "THESIS", now - 3 * 3600e3, now - 3 * 3600e3, now); // token dewasa dengan thesis diperbarui
  tok.run(3, caC, "EARLYX", now - 12 * 60_000, now - 12 * 60_000, now); // umur 12 mnt + handle rh_tape beli
  tok.run(4, caD, "MUDA", now - 12 * 60_000, now - 12 * 60_000, now); // umur 12 mnt tanpa bukti → tidak masuk
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, 'ether_monk', 'beli', 'robinhood', ?)").run(now - 30 * 60_000, caA);
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, 'ether_monk', 'beli', 'robinhood', ?)").run(now - 30 * 60_000, caB);
  db.prepare("INSERT INTO thesis_kol (pada, sumber, handle, ca, symbol, chain, jenis, ke_n) VALUES (?, 'copyfomo', 'Binkieee', ?, 'THESIS', 'robinhood', 'diperbarui', 2)").run(now - 20 * 60_000, caB);
  db.prepare("INSERT INTO narasi_pesan (dm_id, pada, chat, ca_json, chain, tema, jenis, caller, status, diproses_pada) VALUES (1, ?, 'alpha', ?, 'robinhood', 'AI Agents', 'call', 'kolX', 'ok', ?)").run(now - 10 * 60_000, JSON.stringify([caB]), now);
  db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, handle, wallet, token, chain, is_stock, diterima_pada) VALUES ('x1', ?, 'buy', 'picadura', '0x1', ?, 'robinhood', 0, ?)").run(now - 5 * 60_000, caC, now);
  const p = { ...PARAM_BAWAAN, chains: ["robinhood"], chainsMikro: ["robinhood"], lantaiLiq: { robinhood: 5000 } };
  const h = susunWatchlistLengkap(db, p, now);
  const cari = (id: number) => h.masuk.find((m) => m.tokenId === id);
  const a = cari(1), b = cari(2), c = cari(3), d = cari(4);
  uji("alert beli biasa → tier 1 tanpa bonus", !!a && a.tier === 1 && a.bonus === 0 && a.sumber.includes("kol_alert"), a ? a.sumber.join("+") : "tidak masuk");
  uji("thesis diperbarui → sumber 'thesis' + 'narasi:ai-agents', bonus 16 (80÷5), prioritas > alert biasa", !!b && b.sumber.includes("thesis") && b.sumber.includes("narasi:ai-agents") && b.bonus === 16 && !!a && b.prioritas > a.prioritas, b ? `${b.sumber.join("+")} bonus ${b.bonus} prio ${b.prioritas.toFixed(1)} vs ${a?.prioritas.toFixed(1)}` : "tidak masuk");
  uji("umur 12 mnt + handle rh_tape → tier 1 sumber 'early' (bonus 8)", !!c && c.tier === 1 && c.sumber.includes("early") && c.bonus === BONUS_SUMBER.early, c ? c.alasan.join("; ") : "tidak masuk");
  uji("umur 12 mnt tanpa bukti → tidak masuk watchlist", !d);
  db.close();
}

console.log("2) Akselerasi (PDF: 42 → 47 → 51 → 58 → 64 → 72 → 81)");
{
  const p = { akselD15: 12, akselNaikBerturut: 4, batasSetup: 55, halusMenit: 3 };
  const deretPdf = [42, 47, 51, 58, 64, 72, 81];
  let riwayat: TitikSkor[] = [];
  let a: Akselerasi | null = null;
  // satu titik tiap 2,5 menit → 15 menit
  deretPdf.forEach((s, i) => { riwayat = tambahRiwayat(riwayat, { ts: T0 + i * 150_000, skor: s }); a = hitungAkselerasi(riwayat, T0 + i * 150_000, p); });
  const ak = a as unknown as Akselerasi;
  uji("d15 ≥ 12 & naik berturut ≥ 4 → rezim berubah", ak.rezimBerubah, `d15 ${ak.d15}, naik ${ak.naikBerturut}, halus ${ak.skorHalus}, lintasan ${lintasanTeks(ak)}`);
  let rw: TitikSkor[] = []; let b: Akselerasi | null = null;
  for (let i = 0; i < 16; i++) { rw = tambahRiwayat(rw, { ts: T0 + i * 60_000, skor: 60 + (i % 2) }); b = hitungAkselerasi(rw, T0 + i * 60_000, p); }
  const bk = b as unknown as Akselerasi;
  uji("skor datar → tidak ada rezim berubah", !bk.rezimBerubah && Math.abs(bk.d15 ?? 99) < 3, `d15 ${bk.d15}, naik ${bk.naikBerturut}`);
  uji("riwayat dibatasi 30 titik & menit sama mengganti", (() => { let r: TitikSkor[] = []; for (let i = 0; i < 50; i++) r = tambahRiwayat(r, { ts: T0 + i * 60_000, skor: i }); r = tambahRiwayat(r, { ts: T0 + 49 * 60_000 + 10_000, skor: 99 }); return r.length === 30 && r[r.length - 1]!.skor === 99; })());
}

console.log("3) Transisi state (dengan timing ENTRY 10 Sep sore: dasar stabil, anti-kejar dasar 1,25×, rezim wajib)");
{
  const p = PARAM_TRANSISI_DEFAULT;
  const n = 30;
  const hargaA = Array.from({ length: n }, () => 100);
  const dA = deret(hargaA, Array(n).fill(300), Array(n).fill(100));
  const tsA = T0 + (n - 1) * 60_000;
  const mA = hitungMetrik(dA, tsA, OPSI_METRIK_DEFAULT);
  const hasilOk = hitungSkorMasuk(mA, konteksDari(dA, tsA), "robinhood");
  const aksel = (d15: number, naik: number, skor: number): Akselerasi => ({ skorHalus: skor, d5: d15 / 3, d15, naikBerturut: naik, rezimBerubah: d15 >= 12 && naik >= 4 && skor >= 55, lintasan: [skor - d15, skor - d15 / 2, skor - 2, skor], nTitik: 16 });
  const masukan = (ts: number, skor: number, d15: number, harga: number, naik = 5, hargaMedian15: number | null = null) => ({ ts, skor, aksel: aksel(d15, naik, skor), hasil: hasilOk, harga, tier: 1, konfirmasiTier2: 0, liqKini: 50_000, liqMasukWatch: 50_000, hargaMedian15 });
  let k: KeadaanPra = keadaanAwal(T0);
  let t = transisiState(k, masukan(T0, 50, 2, 100), p);
  uji("WATCH tetap pada skor 50", t.ke === "WATCH" && t.arah === null);
  // 12 menit di WATCH dengan harga datar (|Δ15| = 0 pada hasilOk) → menitKompresi terakumulasi
  for (let i = 1; i <= 12; i++) t = transisiState(t.keadaan, masukan(T0 + i * 60_000, 50, 2, 100), p);
  uji("menit kompresi terakumulasi di WATCH saat |Δ15| ≤ 8 %", (t.keadaan.menitKompresi ?? 0) >= 12, `kompresi ${t.keadaan.menitKompresi}`);
  const tsS = T0 + 13 * 60_000;
  t = transisiState(t.keadaan, masukan(tsS, 60, 6, 100, 5, 96), p);
  uji("WATCH → SETUP pada skor ≥ 55, hargaSetup & hargaDasar (median 15 mnt) dicatat", t.ke === "SETUP" && t.arah === "naik" && t.keadaan.hargaSetup === 100 && t.keadaan.hargaDasar === 96, t.alasan.join("; "));
  t = transisiState(t.keadaan, masukan(tsS + 60_000, 70, 3, 105), p);
  uji("SETUP → KANDIDAT ditahan bila d15 < 5", t.ke === "SETUP", t.alasan.join("; "));
  t = transisiState(t.keadaan, masukan(tsS + 120_000, 70, 8, 105), p);
  uji("SETUP → KANDIDAT pada skor ≥ 65 & d15 ≥ 5", t.ke === "KANDIDAT" && t.arah === "naik", t.alasan.join("; "));
  const kand = t.keadaan;
  // (c) rezim wajib
  const tR = transisiState(kand, masukan(tsS + 180_000, 78, 8, 110, 2), p);
  uji("(c) skor 78 tanpa rezim berubah → ENTRY menunggu (bukan lewat)", tR.ke === "KANDIDAT" && tR.entryDitahan === null && tR.alasan.some((a) => a.includes("rezim")), tR.alasan.join("; "));
  // (b) anti-kejar dari dasar: 1,3× dasar 96 = 124,8 walau ≤ 1,5× SETUP
  const tB = transisiState(kand, masukan(tsS + 180_000, 78, 14, 125, 5), p);
  uji("(b) harga 1,30× dasar (> 1,25×) → ENTRY lewat anti-kejar dasar", tB.ke === "KANDIDAT" && tB.entryDitahan?.jenis === "lewat" && (tB.entryDitahan?.alasan ?? "").includes("dasar"), tB.entryDitahan?.alasan ?? "");
  const t2 = transisiState(kand, masukan(tsS + 180_000, 78, 14, 200, 5), p);
  uji("anti-kejar: harga 2× → ENTRY lewat", t2.ke === "KANDIDAT" && t2.entryDitahan?.jenis === "lewat", t2.entryDitahan?.alasan ?? "");
  const hasilHf = { ...hasilOk, hardFilter: { lolos: false, alasan: ["honeypot"] } };
  const t3 = transisiState(kand, { ...masukan(tsS + 180_000, 78, 14, 110, 5), hasil: hasilHf }, p);
  uji("hard filter gagal saat syarat ENTRY → tolak", t3.ke === "KANDIDAT" && t3.entryDitahan?.jenis === "tolak");
  t = transisiState(kand, masukan(tsS + 180_000, 78, 14, 110, 5), p);
  uji("KANDIDAT → ENTRY: skor ≥ 75 + rezim + kompresi ≥ 10 mnt + harga ≤ 1,25× dasar", t.ke === "ENTRY" && t.arah === "naik", t.alasan.join("; "));
  const tAksel = transisiState(kand, masukan(tsS + 240_000, 68, 14, 110, 5), p);
  uji("KANDIDAT → ENTRY jalur akselerasi (≥65 + rezim + flat/HL/reclaim)", tAksel.ke === "ENTRY", `flat ${hasilOk.tanda.flat}, ${tAksel.alasan.join("; ")}`);
  // (a) tanpa dasar stabil: KANDIDAT langsung (kompresi 0, tanpa reclaim/HL) → lewat
  const kandCepat: KeadaanPra = { ...kand, menitKompresi: 0, strukturPada: null };
  const tA = transisiState(kandCepat, masukan(tsS + 180_000, 78, 14, 110, 5), p);
  uji("(a) lonjakan tanpa kompresi & tanpa reclaim/HL → ENTRY lewat 'tanpa dasar stabil'", tA.ke === "KANDIDAT" && tA.entryDitahan?.jenis === "lewat" && (tA.entryDitahan?.alasan ?? "").includes("dasar stabil"), tA.entryDitahan?.alasan ?? "");
  const tA2 = transisiState({ ...kandCepat, strukturPada: tsS + 180_000 - 20 * 60_000 }, masukan(tsS + 180_000, 78, 14, 110, 5), p);
  uji("(a) reclaim/HL 20 mnt lalu menggantikan kompresi → ENTRY", tA2.ke === "ENTRY", tA2.alasan.join("; "));
  const tA3 = transisiState({ ...kandCepat, strukturPada: tsS + 180_000 - 40 * 60_000 }, masukan(tsS + 180_000, 78, 14, 110, 5), p);
  uji("(a) reclaim/HL 40 mnt lalu sudah basi → lewat", tA3.entryDitahan?.jenis === "lewat");
  const hasilHL = { ...hasilOk, tanda: { ...hasilOk.tanda, higherLow: true } };
  const tHL = transisiState(kandCepat, { ...masukan(tsS + 180_000, 78, 14, 110, 5), hasil: hasilHL }, p);
  uji("(a) higher-low pada tick ini dicatat strukturPada → ENTRY", tHL.ke === "ENTRY" && tHL.keadaan.strukturPada === tsS + 180_000);
  // timing mati = perilaku lama
  const pLama = { ...p, timing: { ...TIMING_MATI } };
  const tLama = transisiState(kandCepat, masukan(tsS + 180_000, 78, 8, 140, 2), pLama);
  uji("TIMING_MATI: skor ≥ 75 tanpa rezim/kompresi, harga 1,4× SETUP → ENTRY (perilaku lama)", tLama.ke === "ENTRY");
  // EARLY: ambang +5
  const hasilEarly = { ...hasilOk, jalur: "EARLY" as const };
  const tE1 = transisiState({ ...kand, state: "SETUP" }, { ...masukan(tsS + 180_000, 67, 8, 105, 5), hasil: hasilEarly }, p);
  uji("EARLY: skor 67 tidak cukup untuk KANDIDAT (ambang 65+5)", tE1.ke === "SETUP");
  const tE2 = transisiState({ ...kand, state: "SETUP" }, { ...masukan(tsS + 180_000, 71, 8, 105, 5), hasil: hasilEarly }, p);
  uji("EARLY: skor 71 → KANDIDAT", tE2.ke === "KANDIDAT");
  const tE3 = transisiState(kand, { ...masukan(tsS + 180_000, 69, 14, 110, 5), hasil: hasilEarly }, p);
  uji("EARLY: skor 69 < entryAksel 65+5 → belum ENTRY (NORMAL sudah ENTRY)", tE3.ke === "KANDIDAT" && tE3.entryDitahan === null && transisiState(kand, masukan(tsS + 180_000, 69, 14, 110, 5), p).ke === "ENTRY");
  const tE4 = transisiState(kand, { ...masukan(tsS + 180_000, 81, 14, 110, 5), hasil: hasilEarly }, p);
  uji("EARLY: skor 81 → ENTRY", tE4.ke === "ENTRY", tE4.alasan.join("; "));
  // keadaan kv lama tanpa kolom timing tetap terbaca
  const kvLama = { state: "KANDIDAT", sejak: tsS, masukPada: T0, hargaSetup: 100, setupPernah: true, bawah45Sejak: null, bawah55Sejak: null, tertinggi: "KANDIDAT" } as KeadaanPra;
  const tKv = transisiState(kvLama, masukan(tsS + 180_000, 78, 14, 110, 5), p);
  uji("keadaan kv lama (tanpa kolom timing) → kolom default terisi, tidak melempar", typeof tKv.keadaan.menitKompresi === "number" && tKv.ke === "KANDIDAT");
  // histeresis turun: skor 50 selama 10 mnt → SETUP; skor 40 selama 15 mnt → WATCH
  let kk = t.keadaan; let tsX = tsS + 300_000;
  for (let i = 0; i <= 10; i++) { tsX += 60_000; kk = transisiState(kk, masukan(tsX, 50, -5, 120), p).keadaan; }
  uji("ENTRY → SETUP setelah skor < 55 selama 10 mnt", kk.state === "SETUP", `state ${kk.state}`);
  for (let i = 0; i <= 15; i++) { tsX += 60_000; kk = transisiState(kk, masukan(tsX, 40, -5, 120), p).keadaan; }
  uji("SETUP → WATCH setelah skor < 45 selama 15 mnt", kk.state === "WATCH");
  const breakdown = { ...hasilOk, tanda: { ...hasilOk.tanda, breakdown: true } };
  const tb = transisiState(kand, { ...masukan(tsS + 300_000, 70, 5, 120), hasil: breakdown }, p);
  uji("KANDIDAT → SETUP seketika saat breakdown", tb.ke === "SETUP" && tb.arah === "turun");
  const td = transisiState(keadaanAwal(T0), masukan(T0 + 25 * 3600e3, 50, 0, 100), p);
  uji("DROP setelah 24 jam tanpa SETUP", td.ke === "DROP" && td.arah === "drop");
  const tl = transisiState({ ...kand, state: "SETUP" }, { ...masukan(tsS + 300_000, 60, 0, 100), liqKini: 20_000 }, p);
  uji("DROP saat liq < 50% liq saat masuk watch", tl.ke === "DROP");
  const tier2 = transisiState({ ...kand, state: "SETUP" }, { ...masukan(tsS + 300_000, 70, 8, 105), tier: 2, konfirmasiTier2: 2 }, p);
  uji("tier 2 butuh ≥3 konfirmasi untuk KANDIDAT", tier2.ke === "SETUP");
  void k;
}

const jsonPath = (() => { const i = process.argv.indexOf("--json"); return i > 0 ? process.argv[i + 1] ?? null : null; })();
if (jsonPath) {
  console.log("4) Data server: token F terbukti runner vs mati harus terpisah pada skor maks pra-lari");
  const dump = bacaDump(jsonPath).filter((t) => t.mikro.length >= 15);
  const siap = dump.map((t) => siapkanToken(t, OPSI_METRIK_DEFAULT)).filter((t) => t.menit.length >= 15);
  const cfg = { param: PARAM_TRANSISI_DEFAULT, akselD15: 12, akselNaikBerturut: 4, halusMenit: 3, bobot: null, baseline: () => null, modal: 20, opsiMetrik: OPSI_METRIK_DEFAULT, cfgSim: { lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, bufferSwingPct: 3, skorTahan: 65, keluarDistribusiHanyaSaatRugi: true, tp1Pct: 43, tp1Porsi: 0.4, timeStopMenit: 240, minNaikPct: 10, minMenitState: 4, kedalamanSwingPct: 8, minMenitData: 5, halusMenit: 3, batas: { ...BATAS_STATE_DEFAULT }, lihatMundurMenit: 20 } };
  // (a) skor maks PRA-LARI: untuk runner, hanya menit sebelum menit pertama yang label 6j-nya >= 3x (harga belum lari).
  //     CATATAN DATA: cakupan mikro dimulai saat posisi F dibuka, dan lari sering dimulai di menit-menit itu juga -> jendela
  //     pra-lari kebanyakan kosong (dilaporkan, tidak di-assert bila < 10 runner punya >= 5 menit pra-lari).
  // (b) skor maks dalam 30 MENIT PERTAMA cakupan (sama untuk kedua kelompok, tanpa melihat masa depan cakupan) — di-assert.
  const potong = (t: (typeof siap)[number], batasTs: number) => { const nn = t.menit.filter((m) => m.ts <= batasTs).length; return { ...t, menit: t.menit.slice(0, nn), maks6j: t.maks6j.slice(0, nn), min6j: t.min6j.slice(0, nn) }; };
  const skorPra = (t: (typeof siap)[number]): { skor: number; nMenit: number } => {
    let batas = Infinity;
    for (let i = 0; i < t.menit.length; i++) if ((t.maks6j[i] ?? 0) >= 3) { batas = t.menit[i]!.ts - 60_000; break; }
    const sub = potong(t, batas);
    return { skor: sub.menit.length >= 5 ? replayToken(sub, cfg).skorMaks : 0, nMenit: sub.menit.length };
  };
  const skor30 = (t: (typeof siap)[number]): number => replayToken(potong(t, t.menit[0]!.ts + 30 * 60_000), cfg).skorMaks;
  const runnerPra: number[] = [], matiPra: number[] = [], runner30: number[] = [], mati30: number[] = [];
  let runnerPraCukup = 0;
  const hasil: HasilToken[] = siap.map((t) => replayToken(t, cfg));
  siap.forEach((t, i) => {
    const h = hasil[i]!;
    if (h.adaRunner) { const p = skorPra(t); if (p.nMenit >= 5) { runnerPraCukup++; runnerPra.push(p.skor); } runner30.push(skor30(t)); }
    else if (h.adaRunner === false && t.maks6j.every((v) => v === null || v < 1.2) && t.min6j.some((v) => v !== null && v <= 0.5)) { matiPra.push(h.skorMaks); mati30.push(skor30(t)); }
  });
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : NaN; };
  const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  const auc = (r: number[], m: number[]) => { let w = 0, n = 0; for (const a of r) for (const b of m) { n++; if (a > b) w++; else if (a === b) w += 0.5; } return n ? w / n : NaN; };
  console.log(`  (a) pra-lari: runner dengan >=5 menit pra-lari ${runnerPraCukup}/${runner30.length} — skor maks rata ${rata(runnerPra).toFixed(1)} median ${med(runnerPra).toFixed(0)} vs mati (n=${matiPra.length}, seluruh cakupan) rata ${rata(matiPra).toFixed(1)} median ${med(matiPra).toFixed(0)}; AUC ${auc(runnerPra, matiPra).toFixed(2)}${runnerPraCukup < 10 ? " (terlalu sedikit — informasi saja; cakupan mikro mulai saat lari)" : ""}`);
  if (runnerPraCukup >= 10) uji("(a) runner vs mati terpisah pada skor pra-lari (AUC > 0,55)", rata(runnerPra) > rata(matiPra) && auc(runnerPra, matiPra) > 0.55);
  console.log(`  (b) 30 menit pertama cakupan: runner (n=${runner30.length}) skor maks rata ${rata(runner30).toFixed(1)} median ${med(runner30).toFixed(0)} vs mati (n=${mati30.length}) rata ${rata(mati30).toFixed(1)} median ${med(mati30).toFixed(0)}; AUC ${auc(runner30, mati30).toFixed(2)}`);
  uji("(b) runner vs mati terpisah pada 30 menit pertama (rata runner > mati, AUC > 0,55)", runner30.length >= 5 && mati30.length >= 5 && rata(runner30) > rata(mati30) && auc(runner30, mati30) > 0.55, `selisih rata ${(rata(runner30) - rata(mati30)).toFixed(1)}`);
}


// ===== distribusi tidak terserap (user 10 Sep 2026 malam, kasus $HEY vs $AI)
{
  // $HEY 16:13 nyata: net15 -$927 pada liq $31.147 (-3,0% liq), harga -10,7%, rasio 1,99x mekanis -> turun
  const hey = distribusiTidakTerserap({ net15: -927, d15Pct: -10.7, rasioAbsorpsi15: 1.99 }, 31_147);
  uji("distribusi: $HEY (net jual 3% liq, harga -10,7%, 2,0x mekanis) -> turun", !!hey && hey.includes("tidak terserap"), String(hey));
  // $AI nyata: net15 -$72.370 pada liq $5,2 jt (-1,4% liq) TAPI harga hanya -1,0% (rasio 0,36) -> TIDAK turun (diserap)
  uji("distribusi: $AI (net jual 1,4% liq tapi harga -1,0%, 0,36x mekanis) -> tidak turun", distribusiTidakTerserap({ net15: -72_370, d15Pct: -1.0, rasioAbsorpsi15: 0.36 }, 5_246_625) === null);
  uji("distribusi: net buy -> tidak turun", distribusiTidakTerserap({ net15: 5_000, d15Pct: -8, rasioAbsorpsi15: 3 }, 30_000) === null);
  uji("distribusi: jual kecil (0,5% liq) -> tidak turun", distribusiTidakTerserap({ net15: -150, d15Pct: -9, rasioAbsorpsi15: 2 }, 30_000) === null);
  uji("distribusi: harga turun tipis (-1%) -> tidak turun", distribusiTidakTerserap({ net15: -2_000, d15Pct: -1, rasioAbsorpsi15: 2 }, 30_000) === null);
  uji("distribusi: data absorpsi tidak ada -> tidak turun", distribusiTidakTerserap({ net15: -2_000, d15Pct: -9, rasioAbsorpsi15: null }, 30_000) === null);
  uji("distribusi: mati lewat param -> tidak turun", distribusiTidakTerserap({ net15: -2_000, d15Pct: -9, rasioAbsorpsi15: 2 }, 30_000, { aktif: false, netSellPctLiqMin: 1, d15TurunPct: 3, rasioMin: 1 }) === null);
}
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
