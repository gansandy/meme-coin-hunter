// UJI PIPA — ARUS-2 / PIPA-RD-3 (20 Sep 2026): "harus terukur" dengan data yang BENAR. SQLite in-memory, respons TIRUAN, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-arus2.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { ConfigSchema } from "../config.js";
import { EFEKTIF, RemPerMenit, arusPenuh, bacaTrade, binDariTrade, cakupanJendela, jatuhTempoSegar, jendelaEfektif, liputan, liputanSemua, simpanTrade, uraiTradeGecko } from "../pipa/arusPenuh.js";
import { OPSI_ARUS_BAKU, STATUS_ARUS_AKTIF, akumulasiArusTick, jarakKeEntry, tokenArusAktif } from "../pipa/arusAkumulasi.js";
import { WETH_RH, arusRhOnchain, barisRhBerUsd, blokTerliput, ethUsdDariPool, gabungRentangBlok } from "../pipa/arusRh.js";
import { batasBinUtc } from "../keputusan/arusBin.js";
import { aturanAktif, ATURAN_BEKU } from "../keputusan/aturanVersi.js";
import { _kosongkanCacheKumpul, agregatVolume, kumpulMikro, type AlatKumpul } from "../pipa/mikro/kumpul.js";
import { cekVolumeAgregat } from "../pipa/mikro/volumeTanpaHarga.js";
import { KODE_KURANG, nilaiRunnerDetection, tandaiArusAgregat } from "../pipa/runnerDetection.js";
import { BOBOT_BAKU, VERSI_RD, WAJIB, hitungSkorEntry } from "../pipa/skorMasuk.js";
import type { DataMikro } from "../pipa/mikro/kumpul.js";
import { dataBagus, KINI, pool as poolTiruan, titik } from "./pipa-mikro-sintetis.js";

let gagal = 0, n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000, DETIK = 1000;
const CA = "TokenRamaiSo1anaAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; const SOL = "So11111111111111111111111111111111111111112";
const iso = (ms: number): string => new Date(ms).toISOString().replace(".000", "");
const tr = (ts: number, beli: boolean, usd: number, wallet: string, tx: string): unknown => ({ id: `solana_${tx}`, type: "trade", attributes: { block_timestamp: iso(ts), tx_hash: tx, tx_from_address: wallet, kind: beli ? "buy" : "sell", from_token_address: beli ? SOL : CA, to_token_address: beli ? CA : SOL, volume_in_usd: String(usd) } });
/** Pasar tiruan: satu trade tiap `jedaMs` sejak `mulai`; Gecko mengembalikan 300 TERAKHIR ≤ now. tx deterministik → panggilan bertumpuk = duplikat. */
const pasar = (mulai: number, jedaMs: number) => (now: number): { data: unknown[] } => {
  const nTotal = Math.floor((now - mulai) / jedaMs); const out: unknown[] = [];
  for (let i = Math.max(0, nTotal - 300); i < nTotal; i++) out.push(tr(mulai + i * jedaMs, i % 3 !== 0, 20 + (i % 7), `W${i % 45}`, `tx${mulai}_${i}`));
  return { data: out.reverse() };
};
const db = new Database(":memory:"); jalankanMigrasiKe(db);
const remLonggar = (): RemPerMenit => new RemPerMenit(999);

console.log("\n1. Token RAMAI: 300 trade = 4 menit → bin baku tak terliput; jendela efektif hanya bila ≥ 5 mnt & ≥ 100 trade");
{
  const POOL = "PoolRamai1111111111111111111111111111111111"; const gecko = pasar(KINI - 3 * 3600e3, 800);       // 75 trade/mnt → 300 trade = 4 menit
  const t1 = KINI - 10 * MENIT;
  simpanTrade(db, "solana", POOL, uraiTradeGecko(gecko(t1), CA), t1, 300, 0);
  const l1 = liputan(db, "solana", POOL)!;
  harap(Math.round((l1.sampai - l1.dari) / MENIT) === 4, "panggilan #1: 300 trade hanya meliput 4 menit");
  const b5 = batasBinUtc(t1, 300_000, 12).tertutup;
  harap(cakupanJendela(b5, liputanSemua(db, "solana", POOL)).binTerliput === 0, "bin baku 5 m: 0/12 terliput (UNKNOWN, bukan nol)");
  const e1 = jendelaEfektif(bacaTrade(db, "solana", POOL, t1 - 2 * 3600e3, t1), l1, t1);
  harap(e1.efektif === null && /minimum 5 mnt/.test(e1.alasan ?? "") && e1.siapDalamMenit === 1, `4 menit < 5 → TIDAK dipakai: WARMING_UP, perkiraan siap ≈ ${e1.siapDalamMenit} mnt`);
  harap(jatuhTempoSegar(db, "solana", POOL, { segarMenit: 4, minDetik: 60 }).pada - t1 === 2 * MENIT, "jadwal adaptif: jatuh tempo = ½ × rentang 300 trade (2 menit), bukan 4–5 menit");
  // panggilan #2 dua menit kemudian → menyambung, 150 duplikat
  const t2 = t1 + 2 * MENIT;
  const s2 = simpanTrade(db, "solana", POOL, uraiTradeGecko(gecko(t2), CA), t2, 300, 0);
  harap(!s2.putus && s2.baru === 150 && s2.duplikat === 150, `panggilan #2 menyambung: ${s2.baru} baru, ${s2.duplikat} duplikat tx dibuang`);
  const l2 = liputan(db, "solana", POOL)!;
  const rows = bacaTrade(db, "solana", POOL, t2 - 2 * 3600e3, t2);
  const e2 = jendelaEfektif(rows, l2, t2);
  harap(!!e2.efektif && e2.efektif.bin.length === 6 && e2.efektif.panjangBinMs === 60_000 && e2.efektif.nTrade === 450, `6 menit terliput → ${e2.efektif?.label}`);
  const jumlahBin = e2.efektif!.bin.reduce((a, b) => a + (b.beliUsd ?? 0) + (b.jualUsd ?? 0), 0);
  const jumlahTrade = rows.filter((r) => r.ts >= e2.efektif!.dari && r.ts < e2.efektif!.sampai).reduce((a, r) => a + (r.usd ?? 0), 0);
  harap(Math.abs(jumlahBin - jumlahTrade) < 1e-6 && e2.efektif!.bin.every((b) => b.pembeli.length > 0), "bin efektif = jumlah TRANSAKSI LENGKAP di dalam rentang terliput (bukan agregat yang dipecah), wallet ikut");
  harap(e2.efektif!.dari >= l2.dari && e2.efektif!.sampai <= l2.sampai, "jendela efektif tidak pernah keluar dari rentang terliput");
  harap(jendelaEfektif(rows, l2, t2 + 7 * MENIT).efektif === null, `panggilan terakhir > ${EFEKTIF.basiMaksMenit} mnt lalu → ujung jendela tak terliput → tidak dipakai`);
  const sedikit = rows.slice(-60);
  harap(jendelaEfektif(sedikit, { dari: t2 - 6 * MENIT, sampai: t2 }, t2).efektif === null, "≥ 5 menit tetapi < 100 trade → tidak dipakai");
}

console.log("\n2. CELAH = CELAH: PUTUS mengarsipkan rentang lama, bin di celah tetap UNKNOWN");
{
  const POOL = "PoolCelah22222222222222222222222222222222222"; const gecko = pasar(KINI - 6 * 3600e3, 3000);       // 20 trade/mnt → 300 trade = 15 menit
  const tA = KINI - 100 * MENIT;
  for (let k = 0; k <= 5; k++) simpanTrade(db, "solana", POOL, uraiTradeGecko(gecko(tA + k * 7 * MENIT), CA), tA + k * 7 * MENIT, 300, 0);   // bersambung 15 + 35 = 50 menit
  const sebelum = liputan(db, "solana", POOL)!;
  const tB = KINI;                                                                                           // 65 menit tanpa panggilan → PUTUS
  const sB = simpanTrade(db, "solana", POOL, uraiTradeGecko(gecko(tB), CA), tB, 300, 0);
  const semua = liputanSemua(db, "solana", POOL);
  harap(sB.putus && semua.length === 2 && semua[0]!.dari === sebelum.dari && semua[0]!.sampai === sebelum.sampai, "PUTUS: rentang lama (50 mnt) DIARSIPKAN, tidak dibuang");
  const b15 = batasBinUtc(tB, 900_000, 8).tertutup;
  const bin = binDariTrade(bacaTrade(db, "solana", POOL, b15[0]!.mulai, tB), b15, semua);
  const terukur = bin.map((b) => b.beliUsd !== null);
  const diCelah = b15.map((b) => b.akhir > semua[0]!.sampai && b.mulai < semua[1]!.dari);
  harap(terukur.some(Boolean) && bin.every((b, i) => !(diCelah[i] && terukur[i])), `bin 15 m terukur ${terukur.filter(Boolean).length}/8 — semua bin yang menyentuh celah = null`);
  harap(binDariTrade(bacaTrade(db, "solana", POOL, b15[0]!.mulai, tB), b15, liputan(db, "solana", POOL)).filter((b) => b.beliUsd !== null).length < terukur.filter(Boolean).length, "tanpa arsip (perilaku lama) bin lama yang sah ikut hilang — arsip MENAMBAH yang terukur tanpa mengisi celah");
  harap(cakupanJendela(b15, semua, 1).penuh === false, "cakupan jendela tetap TIDAK penuh (jujur)");
}

console.log("\n3. Token SEPI: < 300 trade = seluruh 24 jam terliput → bin baku langsung terukur, jendela efektif tidak diperlukan");
{
  const POOL = "PoolSepi333333333333333333333333333333333333";
  const data = Array.from({ length: 40 }, (_, i) => tr(KINI - 115 * MENIT + i * 170 * DETIK, i % 2 === 0, 50, `S${i % 9}`, `sepi${i}`));
  const r = await arusPenuh(db, { chain: "solana", ca: CA, pool: POOL }, KINI, { ambil: async () => ({ data }), rem: remLonggar() });
  harap(!!r && r.cakupan15.penuh && r.cakupan5.penuh && r.bin15.every((b) => b.beliUsd !== null), "token sepi: 8/8 bin 15 m & 12/12 bin 5 m terukur pada panggilan PERTAMA (bin kosong = nol sah)");
  harap(jatuhTempoSegar(db, "solana", POOL, { segarMenit: 4, minDetik: 60 }).pada - KINI === 4 * MENIT, "token sepi: jadwal segar = segarMenit (4), tidak memboroskan panggilan");
}

console.log("\n4. AKUMULATOR sejak LOLOS T1: 3 tick, dedup tx, anggaran per tick, prioritas, ≤ maksToken");
{
  const mkToken = (i: number, status: string, o: { mc?: number; entry?: number; chain?: string } = {}): number => {
    const ca = `TokAkum${String(i).padStart(3, "0")}So1anaAAAAAAAAAAAAAAAAAAAAAAAAA`; const chain = o.chain ?? "solana";
    const tokId = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, pair_address, mcap_usd, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(chain, ca, `A${i}`, `PoolAkum${i}`, o.mc ?? null, KINI, KINI).lastInsertRowid);
    const id = Number(db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, token_id, symbol, status, n_sumber, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'PIPA-1')").run(`${chain}|${ca}|${i}`, chain, ca, ca, tokId, `A${i}`, status, KINI, KINI).lastInsertRowid);
    if (o.entry) db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'T3', ?, ?, 'LOLOS', 'plan', ?, 'PIPA-1')").run(id, KINI, KINI, JSON.stringify({ skenario: [{ ambil: true, entry: o.entry }] }));
    return id;
  };
  const idT2 = mkToken(1, "T2_ANTRE"); const idJauh = mkToken(2, "T4_ANTRE", { mc: 200_000, entry: 100_000 }); const idDekat = mkToken(3, "PLAN", { mc: 103_000, entry: 100_000 });
  mkToken(4, "T1_ANTRE"); mkToken(5, "TOLAK"); mkToken(6, "EXPIRED"); mkToken(7, "T3_ANTRE", { chain: "robinhood" });
  const a = tokenArusAktif(db, KINI, OPSI_ARUS_BAKU);
  harap(a.token.length === 3 && a.token[0]!.id === idDekat && a.token[1]!.id === idJauh && a.token[2]!.id === idT2, "aktif = lolos T1 s.d. SIAP saja (T1_ANTRE/TOLAK/EXPIRED/robinhood tidak); urut: terdekat ke entry plan → plan lain → T2");
  harap(jarakKeEntry(103_000, [100_000, 50_000]) !== null && Math.abs(jarakKeEntry(103_000, [100_000, 50_000])! - 0.03) < 1e-9 && jarakKeEntry(null, [1]) === null, "jarak ke entry = skenario TERDEKAT; MC tak terbaca → null");
  harap(STATUS_ARUS_AKTIF["T2_ANTRE"] === 2 && STATUS_ARUS_AKTIF["T1_ANTRE"] === undefined, "token BELUM lolos T1 tidak pernah ditarik");
  const geckoPer = new Map<string, (now: number) => { data: unknown[] }>(); let nPanggil = 0; const urutan: string[] = [];
  const ambil = (now: number) => async (_c: string, p: string): Promise<unknown> => { nPanggil++; urutan.push(p); if (!geckoPer.has(p)) geckoPer.set(p, pasar(KINI - 3 * 3600e3, 800)); const g = geckoPer.get(p)!(now) as { data: Array<{ attributes: { to_token_address: string; from_token_address: string } }> }; const ca = (db.prepare("SELECT address FROM tokens WHERE pair_address = ?").get(p) as { address: string }).address; for (const d of g.data) { if (d.attributes.to_token_address === CA) d.attributes.to_token_address = ca; else d.attributes.from_token_address = ca; } return g; };
  const opsi = { ...OPSI_ARUS_BAKU, maksPanggilanPerTick: 2 };
  const r1 = await akumulasiArusTick(KINI, db, opsi, { ambil: ambil(KINI), rem: remLonggar() });
  harap(r1.dipanggil === 2 && r1.jatuhTempo === 3 && urutan[0] === "PoolAkum3" && urutan[1] === "PoolAkum2", `tick 1: anggaran 2 panggilan/tick dihormati (${r1.dipanggil}/${r1.jatuhTempo} jatuh tempo), prioritas terdekat-ke-plan dulu`);
  const r2 = await akumulasiArusTick(KINI + MENIT, db, opsi, { ambil: ambil(KINI + MENIT), rem: remLonggar() });
  harap(r2.dipanggil === 1 && urutan[2] === "PoolAkum1", "tick 2 (+1 mnt): token ramai belum jatuh tempo (½ × 4 mnt) → hanya token yang tertunda yang ditarik");
  const r3 = await akumulasiArusTick(KINI + 2 * MENIT, db, opsi, { ambil: ambil(KINI + 2 * MENIT), rem: remLonggar() });
  const l3 = liputan(db, "solana", "PoolAkum3")!;
  const nBaris = (db.prepare("SELECT COUNT(*) n, COUNT(DISTINCT id_sumber) u FROM pipa_trade WHERE pool = 'PoolAkum3'").get() as { n: number; u: number });
  harap(r3.dipanggil === 2 && r3.putus === 0 && nBaris.n === 450 && nBaris.u === 450 && Math.round((l3.sampai - l3.dari) / MENIT) === 6 && l3.putus === 0, `tick 3 (+2 mnt): menyambung, 150 tx duplikat dibuang (${nBaris.n} baris unik), jendela TUMBUH 4 → 6 menit tanpa PUTUS`);
  const remKetat = new RemPerMenit(1);
  const r4 = await akumulasiArusTick(KINI + 10 * MENIT, db, opsi, { ambil: ambil(KINI + 10 * MENIT), rem: remKetat });
  harap(r4.dipanggil === 1 && r4.remPenuh, "rem modul penuh → berhenti (tidak menunggu, tidak menembus jatah Gecko bersama)");
  for (let i = 10; i < 30; i++) mkToken(i, "T3_ANTRE");
  harap(tokenArusAktif(db, KINI, OPSI_ARUS_BAKU).token.length === 12, "≤ 12 token aktif walau kandidat 23");
  void nPanggil;
}

console.log("\n5. Runner Detection: bin baku kurang → jendela efektif BERLABEL; terlalu pendek → WARMING_UP; hasil baku terukur tidak diganti");
{
  const bagus = dataBagus("solana", CA);
  const hBaku = nilaiRunnerDetection(bagus);
  // token ramai: bin baku SEMUA null (tak terliput), tetapi 7 bin efektif 60 dtk memuat pola absorpsi yang sama
  const t0 = KINI - 7 * MENIT;
  const binEf = bagus.bin5.slice(-7).map((b, i) => ({ ...b, mulai: t0 + i * MENIT, akhir: t0 + (i + 1) * MENIT }));
  const seriEf = [...bagus.seri.filter((s) => s.ts < t0), titik(t0, 100, 414_000, 1150), ...[97, 92, 95, 91, 96, 94, 99].map((h, i) => titik(t0 + (i + 1) * MENIT, h, 414_000 + (i + 1) * 100, 1150))];
  const kosong = (b: typeof bagus.bin5): typeof bagus.bin5 => b.map((x) => ({ ...x, beliUsd: null, jualUsd: null, pembeli: [], penjual: [], nBeli: 0, nJual: 0 }));
  const cak = { dari: t0, sampai: KINI, menit: 7, binDiminta: 8, binTerliput: 0, penuh: false, putus: 0 };
  const ramai: DataMikro = { ...bagus, seri: seriEf, bin5: kosong(bagus.bin5), bin15: kosong(bagus.bin15), sumberArus: "geckoterminal trades (uji)", cakupanArus: cak, cakupanArus5: { ...cak, binDiminta: 12 },
    efektif: { efektif: { dari: t0, sampai: KINI, menit: 7, nTrade: 525, panjangBinMs: 60_000, bin: binEf, label: "jendela efektif 7 mnt = 7 bin × 60 dtk, 525 trade lengkap" }, alasan: null, siapDalamMenit: 0 } };
  const hR = nilaiRunnerDetection(ramai);
  harap(hR.mikro.absorpsi.nilai !== null && /^\[jendela efektif 7 mnt/.test(hR.mikro.absorpsi.bukti) && (hR.mikro.absorpsi.mentah["jendelaEfektif"] as { nTrade: number }).nTrade === 525, `#1 absorpsi terukur dari jendela efektif: ${hR.mikro.absorpsi.bukti.slice(0, 90)}…`);
  harap(hR.mikro.absorpsi.cakupan <= 0.2 + 1e-9, `cakupan cek jujur = porsi jendela baku yang terliput (${hR.mikro.absorpsi.cakupan} = 7/35 mnt)`);
  harap(hR.mikro.reakumulasi.mentah["jendelaEfektif"] === undefined, `#4 reakumulasi TIDAK memakai jendela < ${EFEKTIF.minMenitReakumulasi} mnt (klaim 2 jam tidak dinilai dari 7 menit)`);
  const hTanpa = nilaiRunnerDetection({ ...ramai, efektif: { efektif: null, alasan: "jendela terliput baru 3.0 mnt / 210 trade (minimum 5 mnt & 100 trade)", siapDalamMenit: 2 } });
  harap(hTanpa.mikro.absorpsi.nilai === null && hTanpa.mikro.absorpsi.status === "WARMING_UP" && /perkiraan siap ≈ 2 mnt/.test(hTanpa.mikro.absorpsi.bukti) && hTanpa.mikro.efisiensiTurun.status === "WARMING_UP", "jendela < ambang → WARMING_UP + perkiraan siap; nilai TETAP null");
  harap(hTanpa.skor.aksi === "UNKNOWN" && hTanpa.skor.wajibHilang.includes("buySellFlow"), "WARMING_UP ≠ lolos: buySellFlow tetap wajibHilang → aksi UNKNOWN (RD-2 tidak dilonggarkan)");
  const hUtuh = nilaiRunnerDetection({ ...bagus, cakupanArus: cak, cakupanArus5: cak, efektif: ramai.efektif });
  harap(hUtuh.mikro.absorpsi.bukti === hBaku.mikro.absorpsi.bukti && hUtuh.skor.skor === hBaku.skor.skor, "cek baku yang TERUKUR tidak pernah diganti jendela efektif (tidak 'memilih jawaban')");
  harap(KODE_KURANG.has("PARTIAL_COVERAGE") && !KODE_KURANG.has("NO_PATTERN"), "NO_PATTERN (pola tidak ada) tidak pernah dihitung ulang dengan jendela lain");
  harap(JSON.stringify(WAJIB) === JSON.stringify({ solana: ["buySellFlow", "liquidity", "structure"], bsc: ["buySellFlow", "liquidityRegime", "structure"], robinhood: ["volumeTvlEfficiency", "liquidityMigration", "structure"] }) && BOBOT_BAKU.solana.buySellFlow === 20, "komponen WAJIB & bobot = RD-2 (tidak dilonggarkan)");
}

console.log("\n6. AGREGAT: hanya #8 (cabang tanpa wallet); tidak pernah mengisi cek wallet; tidak memenuhi komponen arus WAJIB");
{
  const JAM = 3600e3;
  const tokId = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('solana', 'TokAgregat', 'AG', ?, ?)").run(KINI, KINI).lastInsertRowid);
  const snap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count, vol1h_usd, buys1h, sells1h) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  snap.run(tokId, KINI - JAM - 2 * MENIT, 1.0, 1e6, 80_000, 0, 1000, 40_000, 200, 180); snap.run(tokId, KINI - MENIT, 1.2, 1.2e6, 82_000, 0, 1100, 90_000, 500, 300);
  const ag = agregatVolume(db, tokId, KINI);
  harap(!!ag && ag.volAwalUsd === 40_000 && ag.volAkhirUsd === 90_000 && ag.tsAkhir <= KINI && ag.tsAwal <= KINI - JAM, "agregat = dua total 1 jam TIDAK tumpang tindih, dibaca as-of (tidak pernah titik sesudah asOf)");
  harap(agregatVolume(db, tokId, KINI - 30 * MENIT) === null, "titik agregat > 10 mnt basi → null (tidak ditebak)");
  const seri = [titik(KINI - 2 * JAM, 0.95, 80_000), titik(KINI - JAM, 1.0, 80_000), titik(KINI - MENIT, 1.2, 82_000)];
  const v = cekVolumeAgregat({ asOf: KINI, agregat: ag, seri: seri.map((s) => ({ ...s, ts: s.ts })) });
  harap(v.label === "EKSPANSI_SEHAT" && v.cakupan === 0.5 && v.mentah["sumber"] === "agregat" && /AGREGAT/.test(v.bukti), `agregat: volume 2,3× & harga +20 % → ${v.label}, cakupan PARSIAL ${v.cakupan}, berlabel`);
  const vDatar = cekVolumeAgregat({ asOf: KINI, agregat: { ...ag!, volAkhirUsd: 41_000 }, seri });
  const vSerap = cekVolumeAgregat({ asOf: KINI, agregat: ag, seri: [titik(KINI - 2 * JAM, 1, 80_000), titik(KINI - JAM, 1.0, 80_000), titik(KINI - MENIT, 1.01, 82_000)] });
  harap(vDatar.label === "VOLUME_DATAR" && vSerap.nilai === null && vSerap.vonis === "UNKNOWN" && /smart wallet/.test(vSerap.bukti), "volume naik TANPA respons harga → SERAP vs DISTRIBUSI butuh wallet → ❔ (agregat TIDAK mengisinya)");
  // RD: arus trade tidak ada sama sekali, hanya agregat
  const bagus = dataBagus("solana", CA);
  const kosong = (b: typeof bagus.bin5): typeof bagus.bin5 => b.map((x) => ({ ...x, beliUsd: null, jualUsd: null, pembeli: [], penjual: [], nBeli: 0, nJual: 0 }));
  const hanyaAgregat: DataMikro = { ...bagus, seri: [...bagus.seri.filter((s) => s.ts < KINI - 2 * JAM - MENIT), ...seri], bin5: kosong(bagus.bin5), bin15: kosong(bagus.bin15), pembeli: null, pemegangLama: null, tier: null, agregat: ag };
  const h = nilaiRunnerDetection(hanyaAgregat);
  harap(h.mikro.volumeTanpaHarga.mentah["sumber"] === "agregat" && h.mikro.volumeTanpaHarga.nilai === 75, "#8 volumeTanpaHarga terisi dari agregat");
  harap(h.mikro.rotasiWallet.nilai === null && h.mikro.memoriWallet.nilai === null && h.mikro.absorpsi.nilai === null && h.mikro.efisiensiTurun.nilai === null, "#6 rotasiWallet, #5 memoriWallet, #1 absorpsi, #3 efisiensiTurun TETAP ❔ — agregat tidak punya wallet maupun net flow USD");
  harap(h.skor.aksi === "UNKNOWN" && h.skor.wajibHilang.includes("buySellFlow"), "Solana: buySellFlow wajib tetap hilang → UNKNOWN (agregat tidak membuka aksi)");
  const sRh = hitungSkorEntry("robinhood", { volumeTanpaHarga: 75, migrasiLikuiditas: 70, likuiditasDasar: 70, reclaim: 80, reakumulasi: 60, memoriWallet: 60, rotasiWallet: 60, konsentrasiRute: 50 });
  const tanda = tandaiArusAgregat(sRh, new Set(["volumeTanpaHarga"]));
  harap(sRh.aksi !== "UNKNOWN" && tanda.aksi === "UNKNOWN" && tanda.wajibHilang.includes("volumeTvlEfficiency") && tanda.skor === sRh.skor, "Robinhood: volumeTvlEfficiency yang HANYA dari agregat → dianggap tidak memenuhi wajib (skor dicatat, tidak menjadi aksi)");
  harap(tandaiArusAgregat(hitungSkorEntry("robinhood", { volumeTanpaHarga: 75, absorpsi: 60, migrasiLikuiditas: 70, reclaim: 80 }), new Set(["volumeTanpaHarga"])).wajibHilang.includes("volumeTvlEfficiency") === false, "…tetapi bila ada sumber per-transaksi (absorpsi) di komponen yang sama → sah");
}

console.log("\n7. ROBINHOOD: rh_swap sumber utama — USD swap WETH dikonversi, cakupan per BLOK (kursor melompat = celah)");
{
  harap(ethUsdDariPool([poolTiruan("0xp", 50_000, { hargaUsd: 0.0025, hargaNatif: 0.000001 })]) === 2500 && ethUsdDariPool([poolTiruan("0xp", 1, { quote: "USDG", hargaUsd: 1, hargaNatif: 1 })]) === null && ethUsdDariPool([poolTiruan("0xp", 1, { hargaUsd: 5, hargaNatif: 1 })]) === null, "ETH/USD = priceUsd ÷ priceNative pair WETH; pair non-WETH / kurs tak waras → null");
  const k = barisRhBerUsd([{ ts: 1, arah: 1, usd: null, wallet: "0xa", tx: "t", log_index: 0, quote: WETH_RH, jq: String(2e17) }, { ts: 2, arah: 0, usd: 77, wallet: "0xb", tx: "u", log_index: 0, quote: "0xusdg", jq: "77000000" }, { ts: 3, arah: 1, usd: null, wallet: "0xc", tx: "v", log_index: 0, quote: "0xlain", jq: "5" }], 2500);
  harap(k.baris[0]!.usd === 500 && k.baris[1]!.usd === 77 && k.baris[2]!.usd === null && k.nKonversi === 1 && k.nTanpaUsd === 1, "0,2 WETH × 2500 = $500; usd kolektor (USDG) dipakai apa adanya; quote tak dikenal tetap null");
  harap(barisRhBerUsd([{ ts: 1, arah: 1, usd: null, wallet: "0xa", tx: "t", log_index: 0, quote: WETH_RH, jq: "1" }], null).baris[0]!.usd === null, "tanpa kurs → USD tetap null (tidak dikarang)");
  const g = gabungRentangBlok([{ awal: 100, akhir: 199 }, { awal: 200, akhir: 299 }, { awal: 1000, akhir: 1100 }]);
  harap(g.length === 2 && blokTerliput(g, 120, 280, 0) && !blokTerliput(g, 250, 1050, 0), "rentang blok tick digabung; bin yang menjembatani blok terlewat = TIDAK terliput");
  // DB: token WETH, kolektor melompat di tengah
  const CA_RH = "0xaaaa00000000000000000000000000000000beef"; const kol = db.prepare("PRAGMA table_info(rh_swap)").all() as Array<{ name: string; notnull: number; dflt_value: unknown; pk: number }>;
  const b15 = batasBinUtc(KINI, 900_000, 8).tertutup; const BLOK0 = 5_000_000; const blokPada = (ts: number): number => BLOK0 + Math.round((ts - b15[0]!.mulai) / 100);
  const kolom = ["blok", "log_index", "tx", "pada", "pool_id", "token", "quote", "arah", "wallet", "jumlah_token", "jumlah_quote", "usd", ...kol.filter((c) => c.notnull && c.dflt_value === null && !c.pk && !["tx", "pada", "pool_id"].includes(c.name)).map((c) => c.name)].filter((c, i, a) => a.indexOf(c) === i && kol.some((x) => x.name === c));
  const ins = db.prepare(`INSERT INTO rh_swap (${kolom.join(",")}) VALUES (${kolom.map(() => "?").join(",")})`);
  let i = 0;
  for (let ts = b15[0]!.mulai + 20 * DETIK; ts < KINI; ts += 40 * DETIK) { const nilai: Record<string, unknown> = { blok: blokPada(ts), log_index: 0, tx: `0xrh${i}`, pada: ts, pool_id: "0xpool", token: CA_RH, quote: WETH_RH, arah: i % 3 === 0 ? 0 : 1, wallet: `0xw${i % 20}`, jumlah_token: "1000", jumlah_quote: String(1e17), usd: null, diterima: ts + 300 }; ins.run(...kolom.map((c) => (c in nilai ? nilai[c] : 0))); i++; }
  const tick = db.prepare("INSERT INTO rh_swap_tick (pada, blok_awal, blok_akhir, n_log, n_swap, n_wallet, n_req, ms, tertinggal, gagal) VALUES (?, ?, ?, 0, 0, 0, 1, 1, 0, ?)");
  const lubangDari = b15[3]!.mulai + 2 * MENIT, lubangSampai = b15[3]!.mulai + 9 * MENIT;                     // kursor MELOMPAT 7 menit di dalam bin ke-4
  for (let ts = b15[0]!.mulai - MENIT; ts < KINI + MENIT; ts += 30 * DETIK) { if (ts >= lubangDari && ts < lubangSampai) continue; tick.run(ts + 31 * DETIK, blokPada(ts), blokPada(ts + 30 * DETIK) - 1, null); }
  tick.run(lubangSampai + 1, blokPada(lubangDari), blokPada(lubangSampai) - 1, "lompat kursor: blok DILEWATI");
  const tanpaKurs = arusRhOnchain(db, CA_RH, KINI, null)!;
  harap(tanpaKurs.bin15.every((b) => b.beliUsd === null) && tanpaKurs.bin15.some((b) => b.nBeli > 0), "PENYEBAB produksi: quote WETH → usd NULL → semua bin ber-trade = null (volumeTvlEfficiency ❔) selama kurs tidak ada");
  const r = arusRhOnchain(db, CA_RH, KINI, { kurs: 2500, pada: KINI - MENIT })!;
  const ukur = r.bin15.map((b) => b.beliUsd !== null);
  harap(ukur.filter(Boolean).length === 7 && ukur[3] === false && r.bin15Terliput === 7, `dengan kurs: 7/8 bin 15 m terukur; bin yang memuat lompatan kursor = ❔ walau ADA trade di dalamnya (celah = celah)`);
  harap(Math.abs((r.bin15[0]!.beliUsd ?? 0) + (r.bin15[0]!.jualUsd ?? 0) - (r.bin15[0]!.nBeli + r.bin15[0]!.nJual) * 250) < 1e-6 && r.bin15[0]!.pembeli.length > 0, "USD bin = Σ (0,1 WETH × 2500) per swap; wallet on-chain ikut (rotasi/absorpsi wallet terukur)");
  // ujung-ke-ujung lewat kumpulMikro: kurs dari potret pool #7 yang SAMA (tanpa panggilan tambahan), Gecko tidak dipanggil untuk robinhood
  _kosongkanCacheKumpul(); let nGecko = 0;
  const alat: AlatKumpul = { lilin: async () => ({ lilin: [], pasokan: null, liq: null, alasan: "uji" }), tradePool: async () => { nGecko++; return { data: [] }; },
    semuaPair: async () => [poolTiruan("0xpool", 90_000, { baseToken: CA_RH, hargaUsd: 0.005, hargaNatif: 0.000002 })] };
  const dRh = await kumpulMikro(db, { chain: "robinhood", ca: CA_RH, tokenId: null }, KINI, alat, { maksPanggilan: 15 });
  harap(/^rh_swap/.test(dRh.sumberArus ?? "") && nGecko === 0 && dRh.arusParsial === false && dRh.arusBerwallet && dRh.bin15.filter((b) => b.beliUsd !== null).length === 7 && dRh.catatan.some((c) => c.includes("ETH/USD 2500")) && dRh.nPanggilan <= 4, `kumpulMikro robinhood: sumber = ${dRh.sumberArus} · Gecko 0 panggilan · ${dRh.nPanggilan} panggilan total`);
  harap(/1× kursor MELOMPAT/.test(r.catatan[0]!) && /ETH\/USD 2500/.test(r.catatan[1]!), "catatan memuat cakupan per blok, lompatan kursor, dan kurs konversi");
}

console.log("\n8. Versi & config");
{
  const rd3 = aturanAktif("PIPA-RD"); const rd2 = ATURAN_BEKU.find((a) => a.versi === "PIPA-RD-2");
  harap(VERSI_RD === "PIPA-RD-3" && rd3?.versi === "PIPA-RD-3" && rd2?.aktif === false && rd3.nilai.efektifMinMenit === EFEKTIF.minMenit && rd3.nilai.efektifMinTrade === EFEKTIF.minTrade && rd3.nilai.b5ValidLolosMin === rd2.nilai.b5ValidLolosMin && rd3.nilai.cakupanMinPct === 60, "PIPA-RD-3 aktif & terdaftar (ambang efektif dibekukan); RD-2 beku; syarat ★5 & cakupan sama");
  harap(rd3!.dibekukanPada <= Date.now(), "waktu beku RD-3 bukan masa depan");
  const P = ConfigSchema.shape.pipa;
  const lama = P.safeParse(undefined);
  const cfgLama = P.safeParse({ aktif: true, chains: ["solana"], rd: { aktif: true, bobot: BOBOT_BAKU } });
  harap(lama.success && lama.data.arus.maksToken === 12 && lama.data.arus.maksPanggilanPerTick === 4 && lama.data.arus.snapshotPanas === true, "config tanpa `pipa` → default arus lengkap");
  harap(cfgLama.success && cfgLama.data.arus.aktif === true && cfgLama.data.arus.chains.join() === "solana,bsc,base", "config server LAMA (pipa tanpa kunci `arus`) tetap sah → default Zod");
}

console.log(gagal ? `\n${gagal} UJI GAGAL dari ${n}` : `\nLULUS — ${n}/${n} assert`);
process.exit(gagal ? 1 : 0);
