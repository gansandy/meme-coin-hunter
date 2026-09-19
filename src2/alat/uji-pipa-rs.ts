// UJI PIPA — RUNNER STATE pasca-entry (PIPA-RS-1). SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-rs.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { kirimKartuPipa, type TopikPipa } from "../pipa/kartu.js";
import type { AlatKumpul, DataMikro } from "../pipa/mikro/kumpul.js";
import type { KirimKartu } from "../pipa/runnerDetection.js";
import { paTick, type AlatPa } from "../pipa/paperPa.js";
import { entryManual, keluarManual, teksRd, teksRs } from "../pipa/perintah.js";
import { akselerasiSkor } from "../pipa/skorMasuk.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";
import { BOBOT_RS, cekRunnerState, evaluasiUlangTp, hitungRunnerScoreRs, klasifikasiState, perluKartuRs, pitaDari, putuskanRs, rsTick, saranDari, terapkanAksiPa, tslStruktural, URUTAN_CEK_RS, VERSI_RS, type BarisPos, type KomponenRs, type MasukanCekRs } from "../pipa/runnerState.js";
import { bin, dataBagus, hebat, KINI, M15, pembeli, titik } from "./pipa-mikro-sintetis.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000;
const ENTRY = KINI - 3 * 3600e3;
const T = (i: number): number => KINI - (4 - i) * M15;   // batas bin: T(0) = −60 m … T(4) = KINI

// ─────────── skenario: VOLUME SAMA (lalu 4k+4k, kini 6k beli + 10k jual), kondisi lain berbeda ───────────
const binSama = (baruKini: string[], baruLalu: string[], penjualKini: string[] = []): ReturnType<typeof bin>[] => [
  bin(T(0), M15, 2000, 2000, baruLalu.slice(0, Math.ceil(baruLalu.length / 2)), ["s1"]), bin(T(1), M15, 2000, 2000, baruLalu.slice(Math.ceil(baruLalu.length / 2)), ["s2"]),
  bin(T(2), M15, 3000, 5000, baruKini.slice(0, Math.ceil(baruKini.length / 2)), ["s3", ...penjualKini]), bin(T(3), M15, 3000, 5000, baruKini.slice(Math.ceil(baruKini.length / 2)), ["s4"]),
];
const seriDari = (h: [number, number, number], liq: [number, number]): ReturnType<typeof titik>[] => [titik(T(0), h[0], liq[0]), titik(T(1), (h[0] + h[1]) / 2, liq[0]), titik(T(2), h[1], liq[0]), titik(T(3), (h[1] + h[2]) / 2, liq[1]), titik(T(4), h[2], liq[1])];
const dasar = (x: Partial<MasukanCekRs>): MasukanCekRs => ({ asOf: KINI, entryTs: ENTRY, bin15: [], seri: [], titik: [], pembeli: [hebat("A1", { masukTs: ENTRY - MENIT }), hebat("A2", { masukTs: ENTRY - MENIT })], arusBerwallet: true, walletEntry: ["A1", "A2"], walletKeluar: [], lalu: { retensi: 1, nBaruBermutu: 0 }, migrasiBelumVerif: false, ...x });
const ABS = dasar({ bin15: binSama(["n1", "n2", "n3", "n4", "n5", "n6"], ["m1", "m2"]), seri: seriDari([100, 94, 92.12], [50_000, 50_500]) });
const DIST = dasar({ bin15: binSama(["n1"], ["m1", "m2", "m3", "m4", "m5"], ["A1"]), seri: seriDari([100, 98, 88.2], [50_000, 42_000]), walletKeluar: ["A1"] });

console.log("\n1. Enam cek berurutan + tiga state dari LIMA KONDISI (bukan dari pita skor)");
{
  harap(URUTAN_CEK_RS.join(">") === "sellPressure>priceResponse>liquidity>smartWallets>newBuyers>structure", "urutan pemilik: sell pressure → price impact → liquidity → smart wallets → new buyers → structure");
  const a = cekRunnerState(ABS), d = cekRunnerState(DIST);
  harap(a.cek.sellPressure.mentah["jualKini"] === d.cek.sellPressure.mentah["jualKini"] && a.cek.sellPressure.arah === "↑↑" && d.cek.sellPressure.arah === "↑↑", "VOLUME & tekanan jual IDENTIK di kedua skenario (jual 30 m $10k vs $4k = ↑↑)");
  const sa = klasifikasiState(a), sd = klasifikasiState(d);
  harap(sa.state === "ABSORPTION" && a.cek.priceResponse.arah === "↓" && a.cek.liquidity.arah === "→" && a.cek.smartWallets.arah === "→" && naikB(a.cek.newBuyers.arah), `volume sama → ABSORPTION (respons jual ↓, liq →, wallet →, pembeli baru ↑): ${sa.alasan}`);
  harap(sd.state === "DISTRIBUTION" && naikB(d.cek.priceResponse.arah) && d.cek.liquidity.arah === "↓" && d.cek.smartWallets.arah === "↓" && d.cek.newBuyers.arah === "↓", `volume sama → DISTRIBUTION (respons jual ↑, liq ↓, wallet ↓, pembeli baru ↓): ${sd.alasan}`);
  harap(saranDari(sd.state, "EXPANSION", false) === "KELUAR" && saranDari(sa.state, "DEAD", false) === "TAHAN", "state ≠ pita: DISTRIBUTION → KELUAR walau pita tinggi; ABSORPTION → TAHAN walau pita rendah");
  // EXPANSION
  const naikTitik = jalur([100, 130, 118, 160, 143, 170], ENTRY);
  const EXP = dasar({ bin15: [bin(T(0), M15, 2000, 1500, ["m1"], ["s1"]), bin(T(1), M15, 2000, 1500, ["m2"], ["s2"]), bin(T(2), M15, 6000, 1500, ["n1", "n2", "n3"], ["s3"]), bin(T(3), M15, 6000, 1500, ["n4", "n5"], ["s4"])],
    seri: seriDari([100, 102, 114.24], [50_000, 54_000]), titik: naikTitik.map((p) => ({ ts: p.ts + (KINI - naikTitik[naikTitik.length - 1]!.ts), harga: p.harga })),
    pembeli: [hebat("A1", { masukTs: ENTRY - MENIT }), hebat("A2", { masukTs: ENTRY - MENIT }), hebat("Q9", { masukTs: KINI - 20 * MENIT })] });
  const e = cekRunnerState(EXP); const se = klasifikasiState(e);
  harap(se.state === "EXPANSION" && e.beli === "↑↑" && naikB(e.volume) && e.cek.liquidity.arah === "↑" && naikB(e.responsBeli) && e.cek.smartWallets.arah === "↑" && e.cek.structure.arah === "↑", `EXPANSION: beli ↑↑, vol ↑↑, liq ↑, respons beli ↑, wallet berkualitas ↑, struktur ↑ (${se.alasan})`);
  // demand memburuk TIDAK tertutup volume besar
  const EXP2 = { ...EXP, bin15: [bin(T(0), M15, 2000, 1500, ["m1", "m2", "m3"], []), bin(T(1), M15, 2000, 1500, ["m4", "m5"], []), bin(T(2), M15, 60_000, 1500, ["m1"], []), bin(T(3), M15, 60_000, 1500, ["n1"], [])] };
  const s2 = klasifikasiState(cekRunnerState(EXP2));
  harap(s2.state === "MIXED", `beli 30× lebih besar TETAPI pembeli baru ↓ → ${s2.state} (volume besar tidak menutupi demand memburuk)`);
  const s3 = klasifikasiState(cekRunnerState({ ...EXP, walletKeluar: ["A1"], lalu: { retensi: 1, nBaruBermutu: 1 } }));
  harap(s3.state === "MIXED", "smart wallet keluar di tengah ekspansi → MIXED, bukan RUNNER");
  // UNKNOWN & migrasi
  const su = klasifikasiState(cekRunnerState(dasar({ seri: seriDari([100, 99, 98], [50_000, 50_000]), walletEntry: null, pembeli: null })));
  harap(su.state === "UNKNOWN", `arus kosong → ${su.state} (bukan HOLD, bukan EXIT)`);
  const mg = cekRunnerState({ ...DIST, migrasiBelumVerif: true });
  harap(mg.cek.liquidity.arah === null && /bukan rug, bukan aman/.test(mg.cek.liquidity.bukti), "likuiditas turun + KEMUNGKINAN MIGRASI belum terverifikasi → kondisi likuiditas tak terukur (≠ rug ≠ aman)");
}
function naikB(a: string | null): boolean { return a === "↑" || a === "↑↑"; }
function jalur(w: number[], t0: number, langkah = 10): Array<{ ts: number; harga: number }> {
  const out: Array<{ ts: number; harga: number }> = [{ ts: t0, harga: w[0]! }]; let t = t0;
  for (let i = 1; i < w.length; i++) for (let s = 1; s <= langkah; s++) { t += MENIT; out.push({ ts: t, harga: w[i - 1]! + ((w[i]! - w[i - 1]!) * s) / langkah }); }
  return out;
}

console.log("\n2. Smart Wallet Persistence = RETENSI wallet yang SAMA (bukan jumlah wallet pintar)");
{
  const sama = cekRunnerState(dasar({ walletEntry: ["A1", "A2", "A3"], pembeli: [hebat("A1", { masukTs: ENTRY - 1 }), hebat("A2", { masukTs: ENTRY - 1 }), hebat("A3", { masukTs: ENTRY - 1 })] }));
  const ganti = cekRunnerState(dasar({ walletEntry: ["A1", "A2", "A3"], walletKeluar: ["A1", "A2"], pembeli: [hebat("A3", { masukTs: ENTRY - 1 }), hebat("B1", { masukTs: KINI - 30 * MENIT }), hebat("B2", { masukTs: KINI - 20 * MENIT })] }));
  harap(sama.cek.smartWallets.nilai === 100 && sama.cek.smartWallets.arah === "→", "3 wallet berkualitas yang SAMA masih pegang → retensi 100, arah →");
  harap(Math.round(ganti.cek.smartWallets.nilai!) === 33 && ganti.cek.smartWallets.arah === "↓" && ganti.nBaruBermutu === 2, "jumlah wallet pintar TETAP 3 (2 keluar, 2 baru masuk) → retensi 33, arah ↓ (pergantian ≠ retensi)");
  const transfer = cekRunnerState(dasar({ walletEntry: ["A1"], pembeli: [hebat("A1", { masukTs: ENTRY - 1 }), hebat("TF", { masukTs: KINI - 10 * MENIT, viaTransfer: true, nBeli: 0 })] }));
  harap(transfer.nBaruBermutu === 0, "penerima TRANSFER (bukan beli) tidak dihitung wallet berkualitas baru");
}

console.log("\n3. Runner Score 30/20/15/15/10/10 — komponen hilang TIDAK menaikkan skor; wajib hilang → UNKNOWN");
{
  harap(Object.values(BOBOT_RS).join("/") === "30/20/15/15/10/10" && Object.values(BOBOT_RS).reduce((a, b) => a + b, 0) === 100, "bobot 30/20/15/15/10/10");
  const penuh: Record<KomponenRs, number> = { absorption: 80, structure: 85, liquidityRegime: 70, smartWalletPersistence: 20, newBuyerQuality: 30, volumeEfficiency: 60 };
  const s = hitungRunnerScoreRs(penuh);
  let pernahNaik = false;
  for (const k of Object.keys(penuh) as KomponenRs[]) { const r = hitungRunnerScoreRs({ ...penuh, [k]: null }); if ((r.skor ?? 0) > s.skor!) pernahNaik = true; if (r.cakupanPct >= 100) pernahNaik = true; }
  harap(!pernahNaik && s.skor === 63.5 && s.pita === "RECOVERY", `skor penuh ${s.skor} (${s.pita}); membuang komponen mana pun (termasuk yang nilainya rendah) TIDAK pernah menaikkan skor, cakupan turun`);
  const tanpaWallet = hitungRunnerScoreRs({ ...penuh, smartWalletPersistence: null, newBuyerQuality: null });
  harap(tanpaWallet.skor! < s.skor! && tanpaWallet.skorTerukur! > s.skor! && tanpaWallet.cakupanPct === 75, `data wallet hilang: skor ${tanpaWallet.skor} < ${s.skor} (renormalisasi lama akan memberi ${tanpaWallet.skorTerukur} — hanya dicatat untuk audit)`);
  const w = hitungRunnerScoreRs({ ...penuh, absorption: null });
  harap(w.pita === "UNKNOWN" && w.wajibHilang.includes("absorption") && w.pitaMentah !== "UNKNOWN", "komponen WAJIB (absorption) hilang → pita UNKNOWN, pita mentah tetap dicatat");
  harap(hitungRunnerScoreRs({}).skor === null, "tanpa komponen → skor null (bukan 0)");
  harap([39.9, 40, 54.9, 55, 64.9, 65, 74.9, 75, 84.9, 85].map(pitaDari).join(",") === "DEAD,DISTRIBUTION RISK,DISTRIBUTION RISK,RECOVERY,RECOVERY,REACCUMULATION,REACCUMULATION,EXPANSION,EXPANSION,RUNNER", "pita tanpa overlap 0–40 · 40–55 · 55–65 · 65–75 · 75–85 · 85+");
}

console.log("\n4. Akselerasi: hanya antar-snapshot berhimpunan komponen SAMA");
{
  const h = "absorption+liquidityRegime+structure";
  const a = akselerasiSkor([{ ts: 1, skor: 42, himpunan: h, cakupanPct: 65 }, { ts: 2, skor: 47, himpunan: h, cakupanPct: 65 }, { ts: 3, skor: 51, himpunan: h, cakupanPct: 65 }]);
  harap(a.arah === "↑" && a.naikBerturut === 2 && a.deret.join("→") === "42→47→51", "42 → 47 → 51 (himpunan sama) = ↑, dua kenaikan berturut");
  const b = akselerasiSkor([{ ts: 1, skor: 42, himpunan: h, cakupanPct: 65 }, { ts: 2, skor: 60, himpunan: `${h}+smartWalletPersistence`, cakupanPct: 80 }]);
  harap(b.arah === null && b.delta === null, "skor naik karena DATA BARU tersedia (himpunan berubah) → arah ❔, bukan percepatan pasar");
}

console.log("\n5. TSL struktural: dua jalur pemilik, tanpa look-ahead, tidak pernah melonggar");
{
  const BUF = 2.5; const e = { ts: ENTRY, harga: 100 };
  const dasarJ = jalur([100, 130, 118, 160, 143, 195, 177, 205], ENTRY);
  const tAkhir = dasarJ[dasarJ.length - 1]!.ts;
  const r = tslStruktural(dasarJ, e, 90, tAkhir, BUF);
  harap(r.nHl === 3 && r.hlTerakhir === 177 && r.stop! >= 170 && r.stop! <= 175, `entry 100 → HL 118 → 143 → 177, harga 205: stop ${r.stop!.toFixed(1)} (≈ 170–175)`);
  // jalur 1: 205 → 185 → 178 → 172 = KELUAR
  const j1 = [...dasarJ, ...jalur([205, 185, 178, 172], tAkhir, 5).slice(1)];
  let keluarDi: number | null = null; let stop: number | null = 90;
  for (const p of j1.filter((x) => x.ts > tAkhir)) { stop = tslStruktural(j1, e, stop, p.ts, BUF).stop; const k = putuskanRs({ entryMc: 100, entryTs: ENTRY, qtySisaPct: 60, stopMc: stop, aksiSudah: ["TP1", "TP2"] }, p.harga, "MIXED", p.ts, { tahanMaksJam: 72 }); if (k.some((x) => x.aksi === "KELUAR")) { keluarDi = p.harga; break; } }
  harap(keluarDi !== null && keluarDi <= 172.6 && keluarDi >= 172, `205 → 185 → 178 → 172: KELUAR di ${keluarDi} (178 masih hidup)`);
  // jalur 2: 205 → 190 → 183 → 191 → 220 = masih hidup, stop naik
  const j2 = [...dasarJ, ...jalur([205, 190, 183, 191, 220], tAkhir, 5).slice(1)];
  let hidup = true; stop = 90; const deretStop: number[] = [];
  for (const p of j2.filter((x) => x.ts > tAkhir)) { stop = tslStruktural(j2, e, stop, p.ts, BUF).stop; deretStop.push(stop!); if (putuskanRs({ entryMc: 100, entryTs: ENTRY, qtySisaPct: 60, stopMc: stop, aksiSudah: ["TP1", "TP2"] }, p.harga, "MIXED", p.ts, { tahanMaksJam: 72 }).length) hidup = false; }
  harap(hidup && Math.abs(stop! - 183 * 0.975) < 0.01 && deretStop.every((x, i) => i === 0 || x >= deretStop[i - 1]!), `205 → 190 → 183 → 191 → 220: MASIH HIDUP; stop naik ke ${stop!.toFixed(1)} (HL baru 183), deret stop tidak pernah turun`);
  // tanpa look-ahead: tepat SESUDAH lembah 177 (belum terkonfirmasi) stop masih dari HL 143, walau data masa depan ikut dikirim
  const tLembah = dasarJ.find((p) => p.harga === 177)!.ts;
  const a1 = tslStruktural(dasarJ.filter((p) => p.ts <= tLembah + MENIT), e, 90, tLembah + MENIT, BUF), a2 = tslStruktural(j2, e, 90, tLembah + MENIT, BUF);
  harap(a1.hlTerakhir === 143 && a2.hlTerakhir === 143 && a1.stop === a2.stop, `as-of 1 menit sesudah lembah 177: HL terkonfirmasi masih 143 (stop ${a1.stop!.toFixed(1)}); mengirim lilin MASA DEPAN tidak mengubah hasil`);
  const a3 = tslStruktural(dasarJ, e, 90, tLembah + 2 * MENIT, BUF);
  harap(a3.hlTerakhir === 177, "2 titik konfirmasi sesudah lembah → HL 177 sah");
  // tidak melonggar: swing low berikutnya lebih rendah (150 lalu HL 160) → stop tetap 172,6
  const j3 = [...dasarJ, ...jalur([205, 150, 175, 160, 190], tAkhir, 6).slice(1)];
  const r3 = tslStruktural(j3, e, r.stop, j3[j3.length - 1]!.ts, BUF);
  harap(r3.stop === r.stop && r3.hlTerakhir === 160, `HL baru 160 lebih RENDAH dari HL lama 177 → stop TETAP ${r3.stop!.toFixed(1)} (tidak dilonggarkan)`);
  harap(tslStruktural([], e, 90, tAkhir, BUF).stop === 90 && tslStruktural([], e, null, tAkhir, BUF).stop === null, "aktif SEJAK ENTRY: sebelum ada HL, stop = stop awal rencana; tanpa stop awal = null (tidak dikarang)");
}

console.log("\n6. TP parsial = persen kuantitas AWAL → sisa 60 % (bukan 64 %)");
{
  const p = { entryMc: 100, entryTs: ENTRY, qtySisaPct: 100, stopMc: 90, aksiSudah: [] as string[] };
  const a = putuskanRs(p, 155, "MIXED", KINI, { tahanMaksJam: 72 });
  harap(a.length === 1 && a[0]!.aksi === "TP1" && a[0]!.qtyPct === 20 && a[0]!.mc === 150, "+50 % → jual 20 % kuantitas awal di harga TP");
  const b = putuskanRs({ ...p, qtySisaPct: 80, aksiSudah: ["TP1"] }, 210, "EXPANSION", KINI, { tahanMaksJam: 72 });
  harap(b.length === 1 && b[0]!.aksi === "TP2" && b[0]!.qtyPct === 20 && 80 - b[0]!.qtyPct === 60, "+100 % → jual 20 % kuantitas AWAL lagi → sisa 60 % (20 % dari sisa akan memberi 64 %)");
  const c = putuskanRs(p, 230, "MIXED", KINI, { tahanMaksJam: 72 });
  harap(c.map((x) => x.aksi).join(",") === "TP1,TP2" && 100 - c.reduce((s, x) => s + x.qtyPct, 0) === 60, "gap melewati kedua TP dalam satu tick → TP1 + TP2, sisa 60 %");
  const d = putuskanRs({ ...p, qtySisaPct: 60, aksiSudah: ["TP1", "TP2"] }, 180, "DISTRIBUTION", KINI, { tahanMaksJam: 72 });
  harap(d.length === 1 && d[0]!.aksi === "KELUAR" && d[0]!.qtyPct === 60, "pasca-TP state DISTRIBUTION → keluar SISA 60 %");
  harap(putuskanRs({ ...p, qtySisaPct: 60, aksiSudah: ["TP1", "TP2"] }, 180, "EXPANSION", KINI, { tahanMaksJam: 72 }).length === 0, "pasca-TP state EXPANSION (RUNNER) → sisa mengikuti TSL, tidak dijual");
  harap(putuskanRs(p, null, "DISTRIBUTION", KINI, { tahanMaksJam: 72 }).length === 0, "MC tak terukur → diam (tidak menjual atas data kosong)");
  const ev = evaluasiUlangTp(cekRunnerState(DIST), "DISTRIBUTION");
  harap(!ev.runner && ev.butir.length === 4, `evaluasi ulang wajib 4 butir: ${ev.butir.join(" · ")}`);
}

// ─────────── DB ───────────
const db = new Database(":memory:"); jalankanMigrasiKe(db);
const terkirim: Array<{ topik: TopikPipa; teks: string }> = [];
const kirim: KirimKartu = (d, topik, chain, ca, teks, now) => kirimKartuPipa(d, topik, chain, ca, teks, now, { tanpaDedup: true, kirim: (t, x) => { terkirim.push({ topik: t, teks: x }); } });
const alatMati: AlatKumpul = { lilin: async () => { throw new Error("jaringan tidak boleh dipanggil"); }, semuaPair: async () => { throw new Error("jaringan tidak boleh dipanggil"); } };
const harga = new Map<string, number>();
const alatHarga: AlatPa = { mcKini: async (_c, ca) => new Map(ca.filter((x) => harga.has(x.toLowerCase())).map((x) => [x.toLowerCase(), harga.get(x.toLowerCase())!])) };
const kumpulBagus = async (_d: unknown, t: { chain: string; ca: string }, asOf: number): Promise<DataMikro> => { await new Promise((r) => setImmediate(r)); const d = dataBagus(t.chain, t.ca); d.asOf = asOf; return d; };
const kumpulDist = async (_d: unknown, t: { chain: string; ca: string }, asOf: number): Promise<DataMikro> => {
  const d = dataBagus(t.chain, t.ca); d.asOf = asOf; d.bin15 = [...DIST.bin15]; d.seri = [...DIST.seri];
  d.pembeli = [hebat("A1", { masukTs: KINI - 5 * 3600e3 }), hebat("A2", { masukTs: KINI - 5 * 3600e3 }), ...["m1", "m2", "m3", "m4", "m5"].map((w) => pembeli(w, { masukTs: T(0) + 1 }))]; return d;
};
function tambahPa(ca: string, mcIsi: number, sl: number): { antreId: number; tokenId: number } {
  const tokenId = Number(db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, symbol, status, n_sumber, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, 'bsc', ?, ?, 'UJI', 'SIAP', 3, ?, ?, 'PIPA-1')").run(`bsc|${ca}|1`, ca, ca, KINI, KINI).lastInsertRowid);
  const antreId = Number(db.prepare(`INSERT INTO pipa_antre (pipa_token_id, chain, ca, ca_kunci, symbol, varian, status, skenario, zona_lo, zona_hi, entry_mc, sl_mc, tp_mc, modal_usd, pada_antre, pada_isi, mc_isi, versi_aturan)
    VALUES (?, 'bsc', ?, ?, 'UJI', 'PA', 'TERISI', 'A', ?, ?, ?, ?, ?, 20, ?, ?, ?, 'PIPA-RD-1')`).run(tokenId, ca, ca, mcIsi * 0.95, mcIsi * 1.05, mcIsi, sl, mcIsi * 1.3, KINI - 4 * 3600e3, KINI - 3 * 3600e3, mcIsi).lastInsertRowid);
  return { antreId, tokenId };
}
const posDari = (jenis: string, ref: number): BarisPos => db.prepare("SELECT * FROM pipa_rs_pos WHERE jenis = ? AND ref_id = ?").get(jenis, ref) as BarisPos;
const nAksi = (posId: number, aksi?: string): number => (db.prepare(`SELECT COUNT(*) n FROM pipa_rs_aksi WHERE pos_id = ?${aksi ? " AND aksi = ?" : ""}`).get(...(aksi ? [posId, aksi] : [posId])) as { n: number }).n;

console.log("\n7. Paper PA: aturan RS MENGGANTIKAN exit sementara; klaim per aksi idempoten");
const PA1 = "0xaaaa00000000000000000000000000000000rs01";
{
  const { antreId } = tambahPa(PA1, 100_000, 85_000);
  harga.set(PA1, 131_000);   // di atas TP1 rencana lama (130k): exit sementara lama akan MENUTUP PENUH di sini
  const pa = await paTick(KINI, undefined, db, alatHarga, kirim, {}, true);
  harap(pa!.tp === 0 && (db.prepare("SELECT status FROM pipa_antre WHERE id = ?").get(antreId) as { status: string }).status === "TERISI", "paTick(rsMengelola) TIDAK menutup posisi TERISI di TP1 rencana lama");
  const r1 = await rsTick(KINI, undefined, db, alatMati, alatHarga, kirim, kumpulBagus);
  const p1 = posDari("PA", antreId);
  harap(r1!.subjek === 1 && r1!.dievaluasi === 1 && p1.qty_sisa_pct === 100 && p1.stop_mc === 85_000 && nAksi(p1.id) === 0, `+31 %: belum TP (butuh +50 %); stop aktif SEJAK ENTRY = SL rencana ${p1.stop_mc}; state ${p1.state_terakhir}`);
  harap(terkirim.some((k) => k.topik === "pascaEntry" && /RUNNER STATE/.test(k.teks) && /1\. SELL PRESSURE[\s\S]*2\. PRICE IMPACT[\s\S]*3\. LIQUIDITY[\s\S]*4\. SMART WALLETS[\s\S]*5\. NEW BUYERS[\s\S]*6\. STRUCTURE/.test(k.teks) && /LADS v2/.test(k.teks)), "kartu 🧭 RUNNER STATE di topik pascaEntry: 6 cek berurutan + LADS v2");
  harga.set(PA1, 160_000);
  const r2 = await rsTick(KINI + MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus);
  const p2 = posDari("PA", antreId);
  harap(r2!.aksiPa === 1 && p2.qty_sisa_pct === 80 && nAksi(p2.id, "TP1") === 1 && r2!.dievaluasi === 1, "+60 %: TP1 jual 20 % kuantitas awal → sisa 80 %; evaluasi ulang WAJIB dijalankan di tick yang sama (walau belum 5 menit)");
  harap(terkirim.some((k) => /PAPER TP1/.test(k.teks) && /Evaluasi ulang pasca-TP/.test(k.teks)), "kartu TP memuat evaluasi ulang (demand · likuiditas · wallet berkualitas · support struktural)");
  // dua tick BERSAMAAN saat +110 % → tepat SATU TP2
  harga.set(PA1, 210_000);
  const [x, y] = await Promise.all([rsTick(KINI + 2 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus), rsTick(KINI + 2 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus)]);
  const p3 = posDari("PA", antreId);
  harap(x!.aksiPa + y!.aksiPa === 1 && nAksi(p3.id, "TP2") === 1 && p3.qty_sisa_pct === 60, `dua tick bersamaan = SATU jual TP2 (aksi diterima ${x!.aksiPa}+${y!.aksiPa}); sisa ${p3.qty_sisa_pct} % (bukan 64 %)`);
  harap(!terapkanAksiPa(db, p3, { aksi: "TP2", qtyPct: 20, mc: 200_000, alasan: "ulang" }, KINI + 3 * MENIT, 2).diterima && posDari("PA", antreId).qty_sisa_pct === 60, "klaim TP2 diulang (mis. sesudah crash) → DITOLAK, kuantitas tidak berubah");
  // stop tersentuh → KELUAR sisa 60 %, pipa_antre ditutup sekali
  harga.set(PA1, 84_000);
  const [k1, k2] = await Promise.all([rsTick(KINI + 4 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus), rsTick(KINI + 4 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus)]);
  const p4 = posDari("PA", antreId); const an = db.prepare("SELECT status, pnl_usd, pnl_pct, mc_tutup FROM pipa_antre WHERE id = ?").get(antreId) as { status: string; pnl_usd: number; pnl_pct: number; mc_tutup: number };
  // PnL: 20 %×(+50 %−2 %) + 20 %×(+100 %−2 %) + 60 %×(−16 %−2 %) = 9,6 + 19,6 − 10,8 = 18,4 % → $3,68 dari modal $20
  harap(k1!.aksiPa + k2!.aksiPa === 1 && p4.status === "SELESAI" && p4.qty_sisa_pct === 0 && an.status === "RS_KELUAR" && Math.abs(an.pnl_usd - 3.68) < 0.01 && Math.abs(an.pnl_pct - 18.4) < 0.05, `stop tersentuh → KELUAR sisa 60 % SEKALI; PnL bersih biaya $${an.pnl_usd.toFixed(2)} (${an.pnl_pct.toFixed(1)} %) = 20 %×48 + 20 %×98 + 60 %×−18`);
  const r5 = await rsTick(KINI + 5 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus);
  harap(r5!.subjek === 0 && nAksi(p4.id) === 3, "posisi selesai tidak dipantau lagi; total aksi = TP1 + TP2 + KELUAR");
}

console.log("\n8. LIVE BP & entry manual: HANYA kartu saran — tidak ada order, tidak ada perubahan posisi");
{
  const BPCA = "0xbbbb00000000000000000000000000000000rs02"; const MANCA = "0x" + "c".repeat(40);
  db.prepare("INSERT INTO live_positions (position_id, chain, token_address, symbol, varian, opened_at, status, usd_in) VALUES (NULL, 'bsc', ?, 'BPX', 'BP', ?, 'OPEN', 40)").run(BPCA, KINI - 2 * 3600e3);
  db.prepare("INSERT INTO live_positions (position_id, chain, token_address, symbol, varian, opened_at, status, usd_in) VALUES (NULL, 'bsc', '0xdddd', 'LAIN', 'PT', ?, 'OPEN', 40)").run(KINI);
  const em = entryManual(`${MANCA} 0.0012 bsc`, db, KINI - 3600e3, { kartu: () => true });
  harap(em.ok, "entry manual dicatat lewat /entry");
  const potret = (): string => JSON.stringify([db.prepare("SELECT * FROM live_positions ORDER BY id").all(), db.prepare("SELECT COUNT(*) n FROM positions").get(), db.prepare("SELECT COUNT(*) n FROM live_trades").get(), db.prepare("SELECT COUNT(*) n FROM orders").get(), db.prepare("SELECT COUNT(*) n FROM badi_plan").get(), db.prepare("SELECT id, keluar_pada FROM keputusan_manual").all()]);
  const sebelum = potret(); const nKartu0 = terkirim.length;
  harga.set(BPCA, 90_000); harga.set(MANCA, 90_000);
  const r = await rsTick(KINI + 10 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulDist);
  const bp = db.prepare("SELECT * FROM pipa_rs_pos WHERE jenis = 'BP'").all() as BarisPos[]; const man = db.prepare("SELECT * FROM pipa_rs_pos WHERE jenis = 'MANUAL'").all() as BarisPos[];
  harap(r!.subjek === 2 && bp.length === 1 && man.length === 1 && bp[0]!.symbol === "BPX", "subjek: live_positions varian BP OPEN (varian lain diabaikan) + entry manual");
  harap(bp[0]!.state_terakhir === "DISTRIBUTION" && man[0]!.state_terakhir === "DISTRIBUTION" && r!.aksiPa === 0 && nAksi(bp[0]!.id) === 0 && nAksi(man[0]!.id) === 0, "state DISTRIBUTION pada BP & manual → NOL aksi (tidak ada jual)");
  harap(potret() === sebelum, "live_positions / positions / live_trades / orders / badi_plan / keputusan_manual TIDAK berubah satu bita pun");
  const kartu = terkirim.slice(nKartu0);
  harap(kartu.length === 2 && kartu.every((k) => /SARAN SAJA/.test(k.teks) && /Saran: KELUAR/.test(k.teks) && /tidak ada order/.test(k.teks)) && kartu.some((k) => /exit BP tidak diubah/.test(k.teks)), "dua kartu saran: state, skor, level TSL, 'Saran: KELUAR' — eksplisit tanpa order");
  harap(!terapkanAksiPa(db, bp[0]!, { aksi: "KELUAR", qtyPct: 100, mc: 1, alasan: "paksa" }, KINI, 2).diterima && !terapkanAksiPa(db, { ...man[0]!, entry_mc: 100 }, { aksi: "TP1", qtyPct: 20, mc: 150, alasan: "paksa" }, KINI, 2).diterima, "pengaman terakhir: terapkanAksiPa MENOLAK jenis BP & MANUAL walau dipanggil paksa");
  harap(man[0]!.entry_mc !== null && /PERKIRAAN|tersirat/.test(man[0]!.entry_label ?? ""), `MC entry manual ditaksir & DIBERI LABEL: ${man[0]!.entry_label}`);
  // kartu tidak diulang bila tidak ada perubahan
  const r2 = await rsTick(KINI + 15 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulDist);
  harap(r2!.dievaluasi === 2 && terkirim.length === nKartu0 + 2, "evaluasi berikutnya tanpa perubahan state/skor/TSL → TIDAK kirim ulang kartu");
  harap(perluKartuRs({ kartu_pada: 1, kartu_state: "MIXED", kartu_skor: 60, kartu_stop: 100 }, { state: "MIXED", skor: 67, stop: 100 }, false, 8) === false && perluKartuRs({ kartu_pada: 1, kartu_state: "MIXED", kartu_skor: 60, kartu_stop: 100 }, { state: "MIXED", skor: 68, stop: 100 }, false, 8) && perluKartuRs({ kartu_pada: 1, kartu_state: "MIXED", kartu_skor: 60, kartu_stop: 100 }, { state: "MIXED", skor: 60, stop: 110 }, false, 8) && perluKartuRs({ kartu_pada: 1, kartu_state: "MIXED", kartu_skor: 60, kartu_stop: 100 }, { state: "ABSORPTION", skor: 60, stop: 100 }, false, 8), "kartu: state berubah · skor ≥ 8 · TSL naik · TP/keluar (skor +7 saja = diam)");
  // /keluar menghentikan pemantauan
  harap(keluarManual(`${MANCA} 0.001`, db, KINI + 16 * MENIT, { kartu: () => true }).ok, "/keluar dicatat");
  const r3 = await rsTick(KINI + 17 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulDist);
  harap(r3!.subjek === 1 && (db.prepare("SELECT status FROM pipa_rs_pos WHERE jenis = 'MANUAL'").get() as { status: string }).status === "SELESAI", "/keluar → pemantauan manual BERHENTI");
  // batas 6 posisi
  for (let i = 0; i < 8; i++) tambahPa(`0xeeee0000000000000000000000000000000000${i.toString().padStart(2, "0")}`, 100_000, 85_000);
  const r4 = await rsTick(KINI + 30 * MENIT, undefined, db, alatMati, alatHarga, kirim, kumpulBagus);
  harap(r4!.subjek === 6 && r4!.ditundaBatas === 3, `≤ 6 posisi per tick (BP lebih dulu); ${r4!.ditundaBatas} menunggu`);
  harap((db.prepare("SELECT COUNT(*) n FROM pipa_kartu WHERE topik = 'pascaEntry' AND pada >= ?").get(KINI + 30 * MENIT - 3600e3) as { n: number }).n <= 6, "kartu pascaEntry ≤ 6/jam");
}

console.log("\n9. Deret as-of, pipa_nilai, perintah, versi beku");
{
  const n = (db.prepare("SELECT COUNT(*) n FROM pipa_rs").get() as { n: number }).n; const nn = (db.prepare("SELECT COUNT(*) n FROM pipa_nilai WHERE tahap = 'RS'").get() as { n: number }).n;
  harap(n >= 6 && nn >= 4 && (db.prepare("SELECT COUNT(*) n FROM pipa_rs WHERE versi_aturan <> ?").get(VERSI_RS) as { n: number }).n === 0, `pipa_rs ${n} baris as-of (${VERSI_RS}); nilai mentah di pipa_nilai tahap RS: ${nn}`);
  const rs = teksRs(db), rd = teksRd(db);
  harap(/RUNNER STATE/.test(rs) && /LIVE BP \(saran saja\)/.test(rs) && /RUNNER DETECTION/.test(rd) && /Antrean paper PA/.test(rd) && /RS_KELUAR/.test(rd), "/rs & /rd menghasilkan teks (posisi dipantau + state; 5 evaluasi + antrean PA)");
  const a = aturanAktif("PIPA-RS");
  harap(!!a && a.versi === VERSI_RS && a.dibekukanPada <= Date.now() && a.nilai["tslBufferPct"] === 2.5 && a.nilai["tp1QtyAwalPct"] === 20 && a.nilai["bpLive"] === false, `${VERSI_RS} terdaftar aktif di aturanVersi, frozen_at waktu nyata (${new Date(a!.dibekukanPada).toISOString()})`);
}

console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
