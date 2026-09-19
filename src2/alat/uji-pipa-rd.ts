// UJI PIPA FASE 2 — tahap T4 RUNNER DETECTION + paper PA (PIPA-RD-2; RD-1 beku). SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-rd.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { getConfig } from "../config.js";
import { klaim } from "../pipa/corong.js";
import { kirimKartuPipa, type TopikPipa } from "../pipa/kartu.js";
import { kumpulMikro, _kosongkanCacheKumpul, type AlatKumpul, type DataMikro } from "../pipa/mikro/kumpul.js";
import { perluKartuRd, pilihSkenario, rdTick, type KirimKartu } from "../pipa/runnerDetection.js";
import { paBocorKeLive, paTick, pnlBersihPct, putuskanPa, type AlatPa } from "../pipa/paperPa.js";
import type { Skenario } from "../belajar/penulisRencana.js";
import { dataBagus, KINI, lilinDenganSupport } from "./pipa-mikro-sintetis.js";
import { VERSI_RD } from "../pipa/skorMasuk.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000;

const db = new Database(":memory:"); jalankanMigrasiKe(db);
const terkirim: Array<{ topik: TopikPipa; teks: string }> = [];
const kirim: KirimKartu = (d, topik, chain, ca, teks, now) => kirimKartuPipa(d, topik, chain, ca, teks, now, { tanpaDedup: true, kirim: (t, x) => { terkirim.push({ topik: t, teks: x }); } });
const alatMati: AlatKumpul = { lilin: async () => { throw new Error("jaringan tidak boleh dipanggil"); }, semuaPair: async () => { throw new Error("jaringan tidak boleh dipanggil"); } };
const sk = (kode: "A" | "B" | "C", x: Partial<Skenario>): Skenario => ({ kode, nama: `skenario ${kode}`, ambil: true, alasanSkip: null, zonaLo: 100, zonaHi: 110, entry: 105, sl: 90, tp: [160, 200], rr: 3.6, konfirmasi: "tutup 15 m di atas zona", dasar: "retest", major: false, ...x });
function tambahToken(ca: string, o: { status?: string; padaT3?: number; nSumber?: number; skenario?: Skenario[] } = {}): number {
  const padaT3 = o.padaT3 ?? KINI - 20 * MENIT;
  const id = Number(db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, symbol, status, n_sumber, vonis_t3, pada_t3, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, 'bsc', ?, ?, ?, ?, ?, 'LOLOS', ?, ?, ?, 'PIPA-1')")
    .run(`bsc|${ca}|1`, ca, ca, ca.slice(2, 6).toUpperCase(), o.status ?? "T4_ANTRE", o.nSumber ?? 3, padaT3, padaT3, padaT3).lastInsertRowid);
  db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'T3', ?, ?, 'LOLOS', 'plan', ?, 'PIPA-1')")
    .run(id, padaT3, padaT3, JSON.stringify({ skenario: o.skenario ?? [sk("A", {}), sk("B", { ambil: false, rr: 9 }), sk("C", { entry: 80, sl: 70, rr: 2 })] }));
  return id;
}
const status = (id: number): string => (db.prepare("SELECT status FROM pipa_token WHERE id = ?").get(id) as { status: string }).status;
const nRd = (id: number): number => (db.prepare("SELECT COUNT(*) n FROM pipa_rd WHERE pipa_token_id = ?").get(id) as { n: number }).n;
const buruk = (asOf: number, ca: string): DataMikro => { const d = dataBagus("bsc", ca); d.asOf = asOf; d.bin5 = []; d.bin15 = []; return d; };
const bagus = (asOf: number, ca: string): DataMikro => { const d = dataBagus("bsc", ca); d.asOf = asOf; return d; };

console.log("\n1. Token tidak 'sekali lewat': evaluasi ulang tiap 5 menit, deret skor tersimpan");
const T1 = "0xaaaa000000000000000000000000000000000001";
const id1 = tambahToken(T1);
{
  const r1 = await rdTick(KINI - 10 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => buruk(asOf, t.ca));
  harap(r1!.dievaluasi === 1 && r1!.unknown === 1 && status(id1) === "T4_ANTRE" && nRd(id1) === 1, "evaluasi #1 (arus hilang) → UNKNOWN, token KEMBALI ke T4_ANTRE (bukan berhenti, bukan lolos)");
  harap(terkirim.length === 1 && terkirim[0]!.topik === "deteksiRunner" && /RUNNER DETECTION/.test(terkirim[0]!.teks) && /UNKNOWN/.test(terkirim[0]!.teks) && terkirim[0]!.teks.includes(`<code>${T1}</code>`), "kartu 🏃 pertama terbit di topik deteksiRunner (CA dalam <code>)");
  const urut = [...terkirim[0]!.teks.matchAll(/#(\d) /g)].map((m) => Number(m[1]));
  harap(urut.join("") === "12345678" && (terkirim[0]!.teks.match(/[✅⚠️❌❔] ★/gu) ?? []).length >= 8, "8 cek tampil urut bintang (★5 #1–#5 lalu ★4 #6–#8) dengan ikon vonis");
  const r2 = await rdTick(KINI - 9 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => buruk(asOf, t.ca));
  harap(r2!.dievaluasi === 0 && nRd(id1) === 1, "1 menit kemudian: BELUM waktunya (interval 5 menit)");
  const r3 = await rdTick(KINI - 5 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => buruk(asOf, t.ca));
  harap(r3!.dievaluasi === 1 && nRd(id1) === 2 && terkirim.length === 1, "5 menit kemudian: dievaluasi ulang; aksi & skor sama → TIDAK kirim ulang kartu");
}

console.log("\n2. Aksi ≥ VALID ENTRY → SIAP + 📐 READY ENTRY + antre PA");
{
  const r = await rdTick(KINI, undefined, db, alatMati, kirim, async (_d, t, asOf) => bagus(asOf, t.ca));
  const rd = db.prepare("SELECT skor, aksi, vonis, cakupan_pct, himpunan, arah, kartu FROM pipa_rd WHERE pipa_token_id = ? ORDER BY pada DESC LIMIT 1").get(id1) as { skor: number; aksi: string; vonis: string; cakupan_pct: number; himpunan: string; arah: string | null; kartu: number };
  harap(r!.siap === 1 && status(id1) === "SIAP" && rd.skor >= 75 && (rd.aksi === "VALID_ENTRY" || rd.aksi === "HIGH_CONVICTION") && rd.cakupan_pct >= 60, `skor ${rd.skor} ${rd.aksi} cakupan ${rd.cakupan_pct} % → status SIAP`);
  harap(rd.arah === null && nRd(id1) === 3, "himpunan komponen berubah (arus baru terukur) → arah skor TIDAK dibandingkan dengan snapshot lama");
  const kartu = terkirim.filter((k) => k.topik === "siapEntry");
  harap(kartu.length === 1 && /READY ENTRY/.test(kartu[0]!.teks) && /skenario A/.test(kartu[0]!.teks) && /PAPER PA/.test(kartu[0]!.teks) && /BUKAN probabilitas/.test(kartu[0]!.teks), "kartu 📐 READY ENTRY: plan T3 (skenario A) + skor + komponen + catatan paper");
  harap(terkirim.filter((k) => k.topik === "deteksiRunner").length === 2 && rd.kartu === 1, "aksi berubah UNKNOWN → VALID → kartu 🏃 dikirim ulang");
  const a = db.prepare("SELECT status, varian, skenario, entry_mc, sl_mc, tp_mc, modal_usd, mc_antre FROM pipa_antre WHERE pipa_token_id = ?").all(id1) as Array<Record<string, unknown>>;
  harap(a.length === 1 && a[0]!.status === "ANTRE" && a[0]!.varian === "PA" && a[0]!.skenario === "A" && a[0]!.entry_mc === 105 && a[0]!.sl_mc === 90 && a[0]!.tp_mc === 160 && a[0]!.modal_usd === 20 && a[0]!.mc_antre === 112, "antre limit tiruan PA $20 di entry skenario terpilih (R:R tertinggi yang `ambil`; skenario SKIP diabaikan)");
  const n4 = db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T4' ORDER BY id DESC LIMIT 1").get(id1) as { nilai_json: string };
  const j = JSON.parse(n4.nilai_json) as { mikro: Record<string, { mentah: unknown }>; skor: { komponen: unknown[] }; normalisasi: string };
  harap(Object.keys(j.mikro).length === 8 && Object.values(j.mikro).every((m) => typeof m.mentah === "object") && /absolut/.test(j.normalisasi) && j.skor.komponen.length === 7, "pipa_nilai T4 menyimpan nilai MENTAH 8 cek + komponen (absolut, titik awal walk-forward)");
  const r5 = await rdTick(KINI + 6 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => bagus(asOf, t.ca));
  harap(r5!.dievaluasi === 0 && nRd(id1) === 3, "token SIAP tidak dievaluasi lagi oleh T4 (pasca-entry = pekerjaan berikutnya)");
  harap(pilihSkenario([sk("A", { sl: 120 }), sk("C", { entry: 80, sl: 70, rr: 2 })], 112)!.kode === "C" && pilihSkenario([sk("A", { sl: 120 })], 112) === null, "skenario yang SL-nya sudah tertembus MC kini tidak dipilih");
}

console.log("\n3. Klaim A/B: A klaim → kedaluwarsa → B klaim & selesai → hasil A DITOLAK (tanpa kartu, tanpa baris)");
{
  const T2 = "0xbbbb000000000000000000000000000000000002"; const id2 = tambahToken(T2, { padaT3: KINI - 5 * MENIT });
  const sebelum = terkirim.length; let bSelesai = false;
  const rA = await rdTick(KINI, undefined, db, alatMati, kirim, async (_d, t, asOf) => {
    // selagi A "bekerja": klaimnya kedaluwarsa, lalu pemanggil B mengambil & menyelesaikan token yang sama
    db.prepare("UPDATE pipa_token SET klaim_pada = ? WHERE id = ?").run(KINI - 60 * MENIT, id2);
    const rB = await rdTick(KINI + 1000, undefined, db, alatMati, kirim, async (_d2, t2, asOf2) => buruk(asOf2, t2.ca));
    bSelesai = rB!.dilepas === 1 && rB!.dievaluasi === 1;
    return bagus(asOf, t.ca);
  });
  harap(bSelesai && rA!.ditolakKlaim === 1 && rA!.dievaluasi === 0 && rA!.siap === 0, "B melepas klaim basi, mengklaim, selesai; hasil A (VALID) DITOLAK karena klaim_id bukan miliknya lagi");
  harap(nRd(id2) === 1 && status(id2) === "T4_ANTRE" && (db.prepare("SELECT COUNT(*) n FROM pipa_antre WHERE pipa_token_id = ?").get(id2) as { n: number }).n === 0, "hanya hasil B yang tercatat; status tetap milik B; TIDAK ada antre PA dari hasil A");
  harap(terkirim.length - sebelum === 1 && !terkirim.slice(sebelum).some((k) => k.topik === "siapEntry"), "kartu hanya dari hasil yang DITERIMA (B); hasil A tidak mengirim READY ENTRY");
  harap(klaim(db, id2, "T4_ANTRE", "T4_JALAN", KINI) !== null && klaim(db, id2, "T4_ANTRE", "T4_JALAN", KINI) === null, "klaim atomik: pemanggil kedua kalah");
  db.prepare("UPDATE pipa_token SET status = 'T4_HABIS' WHERE id = ?").run(id2);
}

console.log("\n4. Batas: ≤ 8 token, ≤ 6 kartu/jam, jendela 6 jam, aturan kirim ulang");
{
  const lama = tambahToken("0xcccc000000000000000000000000000000000003", { padaT3: KINI - 7 * 3600e3 });
  const ids = Array.from({ length: 10 }, (_, i) => tambahToken(`0xdddd0000000000000000000000000000000000${10 + i}`, { status: i % 2 ? "PLAN" : "T4_ANTRE", padaT3: KINI + 60 * MENIT - (20 - i) * MENIT }));
  const sebelum = terkirim.filter((k) => k.topik === "deteksiRunner").length;
  const dbKartuSebelum = (db.prepare("SELECT COUNT(*) n FROM pipa_kartu WHERE topik = 'deteksiRunner' AND pada >= ?").get(KINI + 61 * MENIT - 3600e3) as { n: number }).n;
  const r = await rdTick(KINI + 61 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => buruk(asOf, t.ca));
  harap(status(lama) === "T4_HABIS" && r!.habis >= 1, "token > 6 jam sejak PLAN → T4_HABIS (tanpa evaluasi)");
  harap(r!.dievaluasi === 8 && ids.filter((i) => nRd(i) === 1).length === 8, "≤ 8 token dipantau sekaligus (status PLAN lama & T4_ANTRE sama-sama diambil)");
  harap(terkirim.filter((k) => k.topik === "deteksiRunner").length - sebelum === 6 - dbKartuSebelum, `kuota topik 🏃 ≤ 6 kartu/jam ditegakkan (${6 - dbKartuSebelum} dari 8 terkirim)`);
  harap(perluKartuRd({ skor: 60, aksi: "WATCH" }, null, 8) && perluKartuRd({ skor: 66, aksi: "SMALL_PROBE" }, { skor: 64, aksi: "WATCH" }, 8) && !perluKartuRd({ skor: 62.9, aksi: "WATCH" }, { skor: 55, aksi: "WATCH" }, 8) && perluKartuRd({ skor: 63, aksi: "WATCH" }, { skor: 55, aksi: "WATCH" }, 8), "kirim ulang hanya bila aksi berubah ATAU skor bergeser ≥ 8 poin");
  harap(!perluKartuRd({ skor: 40, aksi: "REJECT" }, { skor: 41, aksi: "UNKNOWN" }, 8), "bolak-balik UNKNOWN ↔ REJECT tidak memicu kartu");
}

console.log("\n5. Paper PA: limit tiruan, klaim + rekonsiliasi, satu posisi per token, TIDAK PERNAH live");
{
  const mc = (v: number | null): AlatPa => ({ mcKini: async () => new Map(v === null ? [] : [[T1, v]]) });
  const baris = (): Record<string, number | string | null> => db.prepare("SELECT * FROM pipa_antre WHERE pipa_token_id = ?").get(id1) as Record<string, number | string | null>;
  harap(paBocorKeLive(getConfig().gmgnTrade) === false, "config nyata: PA TIDAK ada di gmgnTrade.varian / varianChain / modalVarianUsd");
  const bocor = await paTick(KINI + MENIT, undefined, db, mc(100), kirim, { varian: ["PT"], varianChain: { solana: ["PT", "PA"] } });
  harap(bocor!.ditolakLive && baris().status === "ANTRE" && (db.prepare("SELECT COUNT(*) n FROM pipa_galat WHERE tempat = 'pa:live'").get() as { n: number }).n === 1, "PA bocor ke konfigurasi live → SELURUH tick ditolak + galat dicatat (tidak ada isi)");
  await paTick(KINI + 2 * MENIT, undefined, db, mc(null), kirim, {});
  await paTick(KINI + 3 * MENIT, undefined, db, mc(112), kirim, {});
  harap(baris().status === "ANTRE", "MC tak terukur / di atas entry → tetap ANTRE (tak terukur ≠ tersentuh)");
  // klaim A/B di tingkat baris: pemanggil lain sudah MENGISI → tick ini tidak mengisi; basi > 3 mnt tanpa mc_isi → kembali ANTRE
  db.prepare("UPDATE pipa_antre SET status = 'MENGISI', klaim_id = 'pemanggil-lain', pada_klaim = ? WHERE pipa_token_id = ?").run(KINI + 3 * MENIT, id1);
  const r0 = await paTick(KINI + 4 * MENIT, undefined, db, mc(104), kirim, {});
  harap(r0!.terisi === 0 && baris().status === "MENGISI", "baris sedang diklaim pihak lain → tick ini lepas tangan");
  const r1 = await paTick(KINI + 8 * MENIT, undefined, db, mc(112), kirim, {});
  harap(r1!.dipulihkan === 1 && baris().status === "ANTRE", "MENGISI basi tanpa mc_isi → rekonsiliasi kembali ANTRE (pengisian PA tak punya efek samping di luar barisnya)");
  const r2 = await paTick(KINI + 9 * MENIT, undefined, db, mc(104), kirim, {});
  harap(r2!.terisi === 1 && baris().status === "TERISI" && baris().mc_isi === 105 && baris().klaim_id === null, "MC menyentuh entry → TERISI di harga LIMIT 105 (bukan 104: limit menunggu terisi di entry)");
  const dobel = db.prepare("INSERT OR IGNORE INTO pipa_antre (pipa_token_id, chain, ca, ca_kunci, varian, status, skenario, zona_lo, zona_hi, entry_mc, sl_mc, tp_mc, modal_usd, pada_antre, versi_aturan) VALUES (?, 'bsc', ?, ?, 'PA', 'ANTRE', 'C', 1, 2, 80, 70, 120, 20, ?, 'PIPA-RD-1')").run(id1, T1, T1, KINI);
  harap(dobel.changes === 0, "SATU posisi/antre hidup per token (indeks unik parsial menolak yang kedua)");
  const r3 = await paTick(KINI + 30 * MENIT, undefined, db, mc(161), kirim, {});
  const b = baris();
  harap(r3!.tp === 1 && b.status === "TP" && b.mc_tutup === 160 && Math.abs((b.pnl_pct as number) - pnlBersihPct(105, 160, 2)) < 1e-9 && Math.abs((b.pnl_usd as number) - ((160 / 105 - 1) * 100 - 2) / 100 * 20) < 1e-9, `TP1 rencana → tutup di 160, PnL bersih biaya 2 % = ${(b.pnl_pct as number).toFixed(1)} %`);
  const o = { antreKedaluwarsaJam: 24, tahanMaksJam: 72 };
  const isi = { status: "TERISI", entry_mc: 105, sl_mc: 90, tp_mc: 160, mc_antre: 112, pada_antre: KINI, pada_isi: KINI };
  harap(sama(putuskanPa(isi, 80, KINI + MENIT, o), { jenis: "TUTUP", status: "SL", mcTutup: 80 }) && sama(putuskanPa({ ...isi, status: "ANTRE", mc_antre: 100 }, 98, KINI + MENIT, o), { jenis: "ISI", mcIsi: 98 }), "SL tertembus gap → keluar di MC pasar (lebih buruk); limit yang sudah marketable saat dipasang → terisi di MC pasar");
  harap(putuskanPa({ ...isi, status: "ANTRE" }, 200, KINI + 25 * 3600e3, o).jenis === "KEDALUWARSA" && sama(putuskanPa(isi, 120, KINI + 73 * 3600e3, o), { jenis: "TUTUP", status: "WAKTU", mcTutup: 120 }), "antre 24 jam → KEDALUWARSA; tahan 72 jam → WAKTU");
  harap((db.prepare("SELECT COUNT(*) n FROM positions").get() as { n: number }).n === 0, "tabel positions TIDAK tersentuh — PA tidak punya jalur cermin live");
  harap(terkirim.filter((k) => k.topik === "pascaEntry" && /paper/.test(k.teks)).length === 2, "kartu PA TERISI & PA TP berlabel (paper)");
}
function sama(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }

console.log("\n6. Pengumpul: anggaran panggilan, AbortSignal, sumber hilang = null + alasan");
{
  let nLilin = 0, nPair = 0;
  const alat: AlatKumpul = { lilin: async () => { nLilin++; return { lilin: dataBagus().lilin, pasokan: 1e9, liq: 1000, alasan: null }; }, semuaPair: async () => { nPair++; return dataBagus().potretKini!.pool; } };
  _kosongkanCacheKumpul();
  const d = await kumpulMikro(db, { chain: "bsc", ca: "0xToken", tokenId: null }, KINI, alat, { maksPanggilan: 15 });
  harap(d.nPanggilan === 4 && d.nPanggilan <= 15 && nLilin === 1 && nPair === 1, `≤ 15 panggilan jaringan/token/evaluasi (terpakai ${d.nPanggilan}: lilin ≤ 3 + pool 1)`);
  harap(d.sumberArus === null && d.bin15.length === 0 && d.catatan.some((c) => /tidak punya umpan arus/.test(c)) && d.pembeli === null, "arus & wallet tidak ada → null + alasan tercatat (bukan nol, bukan lolos)");
  harap((db.prepare("SELECT COUNT(*) n FROM pipa_pool WHERE ca_kunci = '0xToken'").get() as { n: number }).n === 1, "potret SEMUA pool disimpan (pembanding cek #7 berikutnya)");
  const d2 = await kumpulMikro(db, { chain: "bsc", ca: "0xToken", tokenId: null }, KINI + 1000, alat, { maksPanggilan: 15 });
  harap(nLilin === 1 && nPair === 1 && d2.nPanggilan === 0, "cache: evaluasi beruntun tidak memanggil jaringan lagi");
  _kosongkanCacheKumpul();
  const d3 = await kumpulMikro(db, { chain: "bsc", ca: "0xToken2", tokenId: null }, KINI, alat, { maksPanggilan: 2 });
  harap(d3.nPanggilan === 1 && nLilin === 1 && d3.lilin.length === 0 && d3.catatan.some((c) => /anggaran panggilan habis/.test(c)), "anggaran 2 < 3 → lilin DILEWATI + alasan; pool (1) masih boleh");
  const batal = new AbortController(); batal.abort(); _kosongkanCacheKumpul();
  const d4 = await kumpulMikro(db, { chain: "bsc", ca: "0xToken3", tokenId: null }, KINI, alat, { maksPanggilan: 15, signal: batal.signal });
  harap(d4.nPanggilan === 0 && nLilin === 1 && nPair === 2, "AbortSignal: tidak ada panggilan jaringan baru");
  const sol = await kumpulMikro(db, { chain: "solana", ca: "SoLMint", tokenId: null }, KINI, alat, { maksPanggilan: 15 });
  harap(sol.potretKini === null && nPair === 2 && sol.catatan.some((c) => /#7: tidak berlaku/.test(c)), "Solana: cek #7 tidak memanggil DexScreener (tidak berlaku)");
  // BSC: bsc_tape → bin berwallet + klaster pendanaan
  const ins = db.prepare("INSERT INTO bsc_tape (id_sumber, ts_ms, tx, side, usd, wallet, token, chain, funding, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, ?, 'bsc', ?, ?)");
  ins.run("bsc:1", KINI - 20 * MENIT, "0xt1", "buy", 700, "0xw1", "0xtokentape", "0xfunder", KINI); ins.run("bsc:2", KINI - 18 * MENIT, "0xt2", "sell", 300, "0xw2", "0xtokentape", null, KINI);
  _kosongkanCacheKumpul();
  const tape = await kumpulMikro(db, { chain: "bsc", ca: "0xTokenTape", tokenId: null }, KINI, alat, { maksPanggilan: 15 });
  harap(/bsc_tape/.test(tape.sumberArus ?? "") && tape.arusBerwallet && tape.pembeli!.find((p) => p.wallet === "0xw1")!.klasterDana === "0xfunder" && tape.bin15.some((b) => b.beliUsd === 700), "BSC: arus dari bsc_tape (berwallet, PARSIAL) + klaster pendanaan dari kolom funding");
  const rencana = db.prepare("EXPLAIN QUERY PLAN SELECT ts_ms FROM bsc_tape WHERE token = ? AND ts_ms >= ? AND ts_ms < ? ORDER BY ts_ms").all("x", 1, 2) as Array<{ detail: string }>;
  harap(rencana.some((r) => /idx_bsc_tape_token_ts/.test(r.detail)), "kueri arus bsc_tape memakai indeks (token, ts_ms) — tanpa pemindaian tabel");
}


console.log("\n7. PIPA-RD-2 ujung-ke-ujung: veto BREAKDOWN, invalidasi T3, versi tidak dicampur, antre RD-1 dibiarkan");
{
  db.prepare("DELETE FROM pipa_kartu").run();                        // kuota kartu/jam bagian 4 tidak relevan di sini
  db.prepare("UPDATE pipa_token SET status = 'T4_HABIS' WHERE status IN ('PLAN', 'T4_ANTRE')").run();   // sisa bagian 4 tidak ikut berebut 8 slot
  const W = KINI + 3 * 3600e3;                                       // waktu tick; DATA sintetis tetap as-of KINI
  // (a) data BAGUS tetapi struktur JEBOL: lilin terakhir tutup jauh di bawah support dan tidak direbut
  const TJ = "0xeeee000000000000000000000000000000000007"; const idJ = tambahToken(TJ, { padaT3: W - 10 * MENIT });
  const jebol = (ca: string): DataMikro => { const d = bagus(KINI, ca); d.lilin = lilinDenganSupport([[124, 125, 70, 72, 9000], [72, 74, 68, 70, 5000], [70, 72, 66, 69, 4000], [69, 71, 65, 68, 4000], [68, 70, 64, 67, 4000], [67, 69, 63, 66, 4000]]); return d; };
  const sebelum = terkirim.length;
  const r = await rdTick(W, undefined, db, alatMati, kirim, async (_d, t, asOf) => (t.ca === TJ ? jebol(t.ca) : buruk(asOf, t.ca)));
  const rd = db.prepare("SELECT skor, aksi, aksi_mentah, versi_aturan FROM pipa_rd WHERE pipa_token_id = ? ORDER BY pada DESC LIMIT 1").get(idJ) as { skor: number; aksi: string; aksi_mentah: string; versi_aturan: string };
  const n4 = JSON.parse((db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T4' ORDER BY id DESC LIMIT 1").get(idJ) as { nilai_json: string }).nilai_json) as { skor: { veto: Array<{ kode: string }>; bintang5: { teks: string }; alasan: string }; mikro: { reclaim: { vonis: string; label: string } } };
  console.log(`     jebol: skor ${rd.skor} mentah ${rd.aksi_mentah} → ${rd.aksi} · reclaim ${n4.mikro.reclaim.label} · ★5 ${n4.skor.bintang5.teks}`);
  harap(n4.mikro.reclaim.vonis === "GAGAL" && ["WATCH", "REJECT"].includes(rd.aksi) && n4.skor.veto.some((v) => v.kode === "BREAKDOWN") && status(idJ) === "T4_ANTRE" && r!.siap === 0, `struktur JEBOL → ${rd.aksi} (≤ WATCH) dengan VETO BREAKDOWN; token TIDAK menjadi SIAP`);
  harap((db.prepare("SELECT COUNT(*) n FROM pipa_antre WHERE pipa_token_id = ?").get(idJ) as { n: number }).n === 0 && !terkirim.slice(sebelum).some((k) => k.topik === "siapEntry"), "tanpa READY ENTRY, tanpa antre PA");
  const kartuJ = terkirim.slice(sebelum).find((k) => k.topik === "deteksiRunner" && k.teks.includes(TJ));
  harap(!!kartuJ && /🚫 VETO BREAKDOWN/.test(kartuJ.teks) && /★5: /.test(kartuJ.teks) && /Alasan aksi:/.test(kartuJ.teks) && rd.versi_aturan === VERSI_RD && VERSI_RD === "PIPA-RD-3", "kartu 🏃 memuat veto + hitungan ★5 + alasan; baris bertanda PIPA-RD-2");
  harap(/VETO BREAKDOWN/.test((db.prepare("SELECT alasan FROM pipa_token WHERE id = ?").get(idJ) as { alasan: string }).alasan), "alasan token mencatat veto");
  db.prepare("UPDATE pipa_token SET status = 'T4_HABIS' WHERE id = ?").run(idJ);

  // (b) MC as-of (112) sudah di bawah SL semua skenario T3 → REJECT walau data bagus
  const TI = "0xeeee000000000000000000000000000000000008"; const idI = tambahToken(TI, { padaT3: W - 10 * MENIT, skenario: [sk("A", { entry: 150, sl: 120, tp: [200] })] });
  await rdTick(W + MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => (t.ca === TI ? bagus(KINI, t.ca) : buruk(asOf, t.ca)));
  harap((db.prepare("SELECT aksi FROM pipa_rd WHERE pipa_token_id = ? ORDER BY pada DESC LIMIT 1").get(idI) as { aksi: string }).aksi === "REJECT" && status(idI) === "T4_ANTRE", "MC as-of di bawah invalidasi (SL) rencana T3 → REJECT, bukan SIAP");
  db.prepare("UPDATE pipa_token SET status = 'T4_HABIS' WHERE id = ?").run(idI);

  // (c) deret akselerasi tidak mencampur versi: baris RD-1 lama (skor 40, himpunan & cakupan sama) diabaikan
  const TV = "0xeeee000000000000000000000000000000000009"; const idV = tambahToken(TV, { padaT3: W - 30 * MENIT });
  const hBagus = (await import("../pipa/runnerDetection.js")).nilaiRunnerDetection(bagus(KINI, TV));
  db.prepare("INSERT INTO pipa_rd (pipa_token_id, pada, as_of, skor, aksi, aksi_mentah, vonis, cakupan_pct, himpunan, kartu, versi_aturan) VALUES (?, ?, ?, 40, 'REJECT', 'REJECT', 'TERUKUR', ?, ?, 1, 'PIPA-RD-1')").run(idV, W - 10 * MENIT, W - 10 * MENIT, hBagus.skor.cakupanPct, hBagus.skor.himpunan);
  const nKartu = terkirim.filter((k) => k.topik === "deteksiRunner").length;
  await rdTick(W + 2 * MENIT, undefined, db, alatMati, kirim, async (_d, t, asOf) => (t.ca === TV ? bagus(KINI, t.ca) : buruk(asOf, t.ca)));
  const rv = db.prepare("SELECT arah, delta, versi_aturan FROM pipa_rd WHERE pipa_token_id = ? ORDER BY pada DESC LIMIT 1").get(idV) as { arah: string | null; delta: number | null; versi_aturan: string };
  harap(rv.versi_aturan === "PIPA-RD-3" && rv.arah === null && rv.delta === null && nRd(idV) === 2, "baris RD-1 tetap TERBACA (masih di tabel) tetapi TIDAK masuk deret akselerasi RD-2 (arah ❔, bukan +37)");
  harap(terkirim.filter((k) => k.topik === "deteksiRunner").length === nKartu + 1, "kartu pertama RD-2 tetap terbit walau RD-1 pernah mengirim kartu");
  // (d) antre/posisi PA dari RD-1 dibiarkan; antre baru bertanda RD-2
  const aV = db.prepare("SELECT versi_aturan, status FROM pipa_antre WHERE pipa_token_id = ?").get(idV) as { versi_aturan: string; status: string } | undefined;
  harap(status(idV) === "SIAP" && aV?.versi_aturan === "PIPA-RD-3" && aV.status === "ANTRE", "READY ENTRY RD-2 (≥ 3 ★5 LOLOS, 0 GAGAL) → antre PA bertanda PIPA-RD-2");
  const lamaPa = db.prepare("SELECT status, versi_aturan FROM pipa_antre WHERE pipa_token_id = ?").get(id1) as { status: string; versi_aturan: string };
  harap(lamaPa.status === "TP" && lamaPa.versi_aturan !== "" && (db.prepare("SELECT COUNT(*) n FROM pipa_antre").get() as { n: number }).n === 2, "baris PA lama tidak disentuh evaluasi RD-2");
}

console.log(gagal ? `\n${gagal} UJI GAGAL` : "\nSEMUA UJI LULUS");
process.exit(gagal ? 1 : 0);
