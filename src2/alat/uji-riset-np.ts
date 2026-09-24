// FIXTURE riset new pair — KONTRAK PAPER v2 (24 Sep 2026, tinjauan Astra 08:40): gerbang + cakupan UNKNOWN, tangga exit, radar & sampel
// mekanis, putusan wajib thesis/invalidasi/sumber, np_bayang, jual parsial di-quote jumlah TEPAT (dampak harga tidak linear), quote gagal
// TIDAK menutup posisi (sementara/rute mati/48 j/KELUAR = belum terselesaikan), pulih sesudah gagal, > 7 hari → belum_selesai,
// rekening $50/10 slot (posisi ke-11 ditolak), pembanding per peluang termasuk HINDARI, penolakan radar tidak dihapus.
// DB in-memory, quote palsu (tanpa jaringan).   npx tsx src2/alat/uji-riset-np.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { getConfig } from "../config.js";
import { nilaiGerbangNp, langkahKeluarNp, radarNpTick, kertasNpTick, terapkanPutusanNp, daftarKandidatNp, pnlPosisiNp, sampelMek, rawPorsi, rekeningNp,
  ringkasRisetNp, nilaiPosisiNp, nTxPosisi, BATAS_BELUM_SELESAI_MS, type BarisRank } from "../belajar/risetNp.js";
import fs from "node:fs";
import { klasifikasiGagal, bersihPaper } from "../belajar/kontrakPaper.js";
import type { DepsNoid } from "../belajar/noidKertas.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = 1_790_000_000_000, TS = T / 1000, M = 5;
const cfg = getConfig();
cfg.ujiKertas.modalUsd = M;
cfg.risetNp.aktif = true; cfg.risetNp.armMek = true; cfg.risetNp.maksMekPerJam = 6; cfg.risetNp.maksQuotePerTick = 30; cfg.risetNp.maksLimitAktif = 2;
const G = cfg.risetNp.gerbang;
const tok = (o: Partial<BarisRank> = {}): BarisRank => ({ address: "CA1", symbol: "TES", creation_timestamp: TS - 3600, price: 0.0001, market_cap: 100_000, volume: 120_000,
  holder_count: 400, top_10_holder_rate: 0.2, bundler_rate: 0.1, rug_ratio: 0.05, renowned_count: 3, smart_degen_count: 20, twitter_username: "tes", website: "https://tes.xyz",
  is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, history_highest_market_cap: 150_000, ...o });
const ENTRY = (ca: string) => ({ ca, putusan: "ENTRY" as const, thesis: "dev baru, situs & X resmi saling menautkan", invalidasi: "akun X dihapus", sumber: ["https://x.com/tes"] });
type Harga = number | null | ((raw: string) => number | null);
/** Quote palsu, jam bisa digeser. jual: angka tetap, null (gagal dengan pesan `gagalJual`), atau fungsi dari raw (dampak harga). */
function deps(beli: () => number | null, jual: Harga, gagalJual = "jual: Error: HTTP 400 COULD_NOT_FIND_ANY_ROUTE"): DepsNoid & { jam: { t: number }; jumlah: string[]; set: (h: Harga) => void } {
  const jam = { t: T };
  const jumlah: string[] = [];
  let j = jual;
  return {
    jam, jumlah, set: (h) => { j = h; },
    beli: async () => { const h = beli(); return h ? { harga: h, raw: "1000", gagal: null } : { harga: null, raw: null, gagal: "beli: Error: HTTP 429" }; },
    jual: async (_ca, raw) => { jumlah.push(raw); const h = typeof j === "function" ? j(raw) : j; return h ? { harga: h, gagal: null } : { harga: null, gagal: gagalJual }; },
    tidur: async () => {}, now: () => jam.t,
  };
}
const pos = (d: Database.Database, arm: string, ca = "CA1") => d.prepare("SELECT * FROM riset_np_kertas WHERE arm = ? AND ca = ? ORDER BY id DESC").get(arm, ca) as Record<string, number | string | null>;
const ca = (i: number) => `CA${i}`;
const caSampel = Array.from({ length: 400 }, (_, i) => ca(i)).filter(sampelMek);
const dekat = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const tick = async (dp: ReturnType<typeof deps>, t: number) => { dp.jam.t = t; return kertasNpTick(t, dp); };

console.log("== gerbang & cakupan ==");
uji("token sehat lolos, cakupan 1", nilaiGerbangNp(tok(), G, TS).lolos && nilaiGerbangNp(tok(), G, TS).cakupan === 1);
uji("top10 40% ditolak", !nilaiGerbangNp(tok({ top_10_holder_rate: 0.4 }), G, TS).lolos);
uji("vol/MC 0,3 ditolak", !nilaiGerbangNp(tok({ volume: 30_000 }), G, TS).lolos);
uji("MC 30% dari puncak ditolak", !nilaiGerbangNp(tok({ history_highest_market_cap: 400_000 }), G, TS).lolos);
uji("mint aktif ditolak", !nilaiGerbangNp(tok({ renounced_mint: 0 }), G, TS).lolos);
uji("tanpa X & website ditolak", !nilaiGerbangNp(tok({ twitter_username: undefined, website: undefined }), G, TS).lolos);
uji("umur 7 jam ditolak", !nilaiGerbangNp(tok({ creation_timestamp: TS - 7 * 3600 }), G, TS).lolos);
uji("timestamp masa depan ditolak (umur invalid)", nilaiGerbangNp(tok({ creation_timestamp: TS + 3600 }), G, TS).alasan.some((a) => a.includes("invalid")));
{
  const g = nilaiGerbangNp(tok({ is_honeypot: undefined, renounced_mint: undefined, top_10_holder_rate: undefined }), G, TS);
  uji("probe Astra: data keamanan kosong → lolos tapi cakupan < 1 & kolom UNKNOWN terdaftar", g.lolos && g.cakupan < 1 && ["is_honeypot", "renounced_mint", "top_10_holder_rate"].every((k) => g.hilang.includes(k)), g);
}
uji("klasifikasi gagal: rute mati / sementara / permintaan / harga", klasifikasiGagal("jual: Error: HTTP 400 COULD_NOT_FIND_ANY_ROUTE") === "rute_mati" && klasifikasiGagal("jual: tanpa rute") === "rute_mati"
  && klasifikasiGagal("jual: Error: HTTP 429") === "sementara" && klasifikasiGagal("jual: TypeError: fetch failed") === "sementara" && klasifikasiGagal("jual: Error: HTTP 400") === "permintaan"
  && klasifikasiGagal("jual: harga SOL/desimal tidak ada") === "harga" && klasifikasiGagal(null) === null);
uji("tinjauan: 'Could not find any route' (tanpa errorCode) & ROUTE_PLAN… = rute mati; 429 + catatan '7 hari' tetap sementara",
  klasifikasiGagal("jual: Error: HTTP 400 Could not find any route") === "rute_mati" && klasifikasiGagal("jual: Error: HTTP 400 ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT") === "rute_mati"
  && klasifikasiGagal("jual: Error: HTTP 429 (belum terselesaikan 7 hari)") === "sementara" && klasifikasiGagal("jual: Error: HTTP 429; jual: tanpa rute jual") === "sementara");
uji("rawPorsi: 50 % lalu 25 % dari raw AWAL, dijepit ke sisa", rawPorsi("1000", 0.5, "1000") === "500" && rawPorsi("1000", 0.25, "500") === "250" && rawPorsi("1001", 0.5, "300") === "300");

console.log("== tangga exit (PDF) ==");
const s0 = { tahap: 0, sisa: 1, realisasi: 0, puncak_x: 1, n_jual: 0 };
uji("x 0,6 → stop −40% semua", langkahKeluarNp(s0, 0.6, 1)?.alasan === "stop −40%" && langkahKeluarNp(s0, 0.6, 1)?.jual === 1);
uji("x 2,1 → TP 2× jual 50%", langkahKeluarNp(s0, 2.1, 1)?.jual === 0.5);
uji("tahap 1 x 4,2 → TP 4× jual 25%", langkahKeluarNp({ ...s0, tahap: 1, sisa: 0.5, puncak_x: 4 }, 4.2, 2)?.jual === 0.25);
uji("tahap 2 turun ke 60% puncak → trailing jual sisa", langkahKeluarNp({ ...s0, tahap: 2, sisa: 0.25, puncak_x: 10 }, 5.9, 3)?.selesai === true);
uji("tahap 0 x 0,7 → tahan", langkahKeluarNp(s0, 0.7, 1) === null);
uji("48 jam → keputusan jual sisa", langkahKeluarNp(s0, 1.2, 48)?.alasan === "horizon 48 jam");

console.log("== radar + sampel mekanis + penolakan disimpan ==");
{
  const d = baru();
  const daftar = Array.from({ length: 60 }, (_, i) => tok({ address: ca(i) }));
  const nSampel = daftar.filter((t) => sampelMek(t.address)).length;
  const r = await radarNpTick(T, deps(() => 1, 1), [...daftar, tok({ address: "BURUK", top_10_holder_rate: 0.6, renounced_mint: 0 })]);
  uji("61 baru, 60 lolos, 1 dilewati", r.baru === 61 && r.lolos === 60, r);
  uji(`np_mek = min(sampel ${nSampel}, maks 6/jam)`, r.mek === Math.min(nSampel, 6), r);
  const nasib = d.prepare("SELECT mek, count(*) n FROM riset_np GROUP BY mek").all() as Array<{ mek: string | null; n: number }>;
  uji("nasib mekanis tercatat (masuk/batas/luar_sampel/NULL)", nasib.some((x) => x.mek === "luar_sampel") && nasib.some((x) => x.mek === "masuk") && nasib.some((x) => x.mek === null), nasib);
  const r2 = await radarNpTick(T + 300_000, deps(() => 1, 1), daftar);
  uji("token yang sama tidak dicatat ulang", r2.baru === 0, r2);
  const k = daftarKandidatNp(5, T + 1000);
  uji("daftar: 5 kandidat, ditandai sudah ditampilkan, cakupan ikut", k.kandidat.length === 5 && k.kandidat[0]!.gerbang_cakupan === 1 && (d.prepare("SELECT count(*) n FROM riset_np WHERE n_didaftar = 1").get() as { n: number }).n === 5);
  await radarNpTick(T + 15 * 86_400_000, deps(() => 1, 1), []);
  const buruk = d.prepare("SELECT status, mentah_json FROM riset_np WHERE ca = 'BURUK'").get() as { status: string; mentah_json: string | null } | undefined;
  uji("penolakan > 14 hari TIDAK dihapus (mentah_json saja dikosongkan)", buruk?.status === "dilewati" && buruk.mentah_json === null, buruk);
  const d2 = baru();
  const kurang = caSampel[5]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: kurang, is_honeypot: undefined })]);
  const rk = d2.prepare("SELECT mek, gerbang_lolos, gerbang_cakupan, gerbang_hilang, gerbang_alasan FROM riset_np WHERE ca = ?").get(kurang) as Record<string, unknown>;
  uji("sampel mekanis dengan data keamanan UNKNOWN → tidak dibuka ('cakupan_kurang')", rk.mek === "cakupan_kurang" && rk.gerbang_hilang === "is_honeypot" && !pos(d2, "np_mek", kurang), rk);
}

console.log("== ENTRY → np_riset + np_bayang, jual parsial jumlah tepat, PnL kontrak v2 ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "CAE" }), tok({ address: "CAH" })]);
  const t = terapkanPutusanNp([ENTRY("CAE"), { ca: "CAH", putusan: "HINDARI", thesis: "bundle" }, ENTRY("TIDAKADA")], T + 1000);
  uji("putusan diterapkan 2, ditolak 1 (CA tak dikenal)", t.ok === 2 && t.tolak.length === 1, t);
  const dp = deps(() => 1, 1);
  await tick(dp, T + 2000);
  uji("np_riset aktif @1, raw_awal = raw_sisa = 1000", pos(d, "np_riset", "CAE")?.status === "aktif" && pos(d, "np_riset", "CAE")?.raw_awal === "1000" && pos(d, "np_riset", "CAE")?.raw_sisa === "1000", pos(d, "np_riset", "CAE"));
  uji("np_bayang dibuka untuk ENTRY dan HINDARI", pos(d, "np_bayang", "CAE")?.putusan_awal === "ENTRY" && pos(d, "np_bayang", "CAH")?.putusan_awal === "HINDARI");
  uji("HINDARI tidak membuka np_riset", !pos(d, "np_riset", "CAH"));
  dp.jumlah.length = 0; dp.set(2.2); await tick(dp, T + 60_000);
  const p1 = pos(d, "np_riset", "CAE");
  uji("x 2,2 → quote parsial raw 500 (bukan 1000), sisa 0,5, raw_sisa 500", p1.tahap === 1 && p1.sisa === 0.5 && p1.raw_sisa === "500" && dp.jumlah.includes("500"), { p1, jumlah: dp.jumlah });
  dp.set(5); await tick(dp, T + 120_000);
  uji("x 5 → jual raw 250, tahap 2, raw_sisa 250", pos(d, "np_riset", "CAE").tahap === 2 && pos(d, "np_riset", "CAE").raw_sisa === "250", pos(d, "np_riset", "CAE"));
  dp.set(2.9); await tick(dp, T + 180_000);
  const p = pos(d, "np_riset", "CAE");
  uji("x 2,9 ≤ 60% puncak 5 → trailing, tutup, raw_sisa 0", p.status === "tutup" && p.sisa === 0 && p.raw_sisa === "0", p);
  const kotor = (0.5 * 2.2 + 0.25 * 5 + 0.25 * 2.9) * M;
  uji("hasil_usd = Σ harga jual × jumlah tepat", dekat(Number(p.hasil_usd), kotor), p.hasil_usd);
  const pnl = pnlPosisiNp(p as never, T + 180_000)!;
  uji("tinjauan: PnL bersih memakai biaya tetap per TRANSAKSI nyata (1 beli + 3 jual = 4 tx), bukan 2", nTxPosisi(p as never) === 4
    && dekat(pnl.biasa, M * bersihPaper(kotor / M, "solana", 4) - M) && pnl.biasa < M * bersihPaper(kotor / M) - M && pnl.biasa === pnl.stres && !pnl.terbuka, pnl);
  cfg.ujiKertas.modalUsd = 10;
  uji("tinjauan: modal dicatat per baris — mengubah config tidak menskala ulang posisi lama", dekat(pnlPosisiNp(p as never, T + 180_000)!.biasa, pnl.biasa), pnlPosisiNp(p as never, T + 180_000));
  cfg.ujiKertas.modalUsd = M;
}

console.log("== jual parsial: dampak harga TIDAK linear (probe Astra) ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "CAN" })]);
  terapkanPutusanNp([ENTRY("CAN")], T);
  const dp = deps(() => 1, 1);
  await tick(dp, T + 1000);
  dp.jumlah.length = 0;
  dp.set((raw) => (raw === "1000" ? 2.1 : 2.4)); // jual semua 1000 → 2,1/token; jual 500 → 2,4/token (dampak lebih kecil)
  await tick(dp, T + 60_000);
  const p = pos(d, "np_riset", "CAN");
  // np_riset & np_bayang (putusan pertama ENTRY) sama-sama berposisi → masing-masing quote 1000 (keputusan) lalu 500 (fill)
  uji("keputusan dari quote seluruh sisa (2,1 ≥ 2), fill dari quote 500 raw @2,4", dp.jumlah.join(",") === "1000,500,1000,500" && dekat(Number(p.hasil_usd), 2.4 * M * 0.5) && dekat(Number(p.realisasi), 0.5 * 2.4), { jumlah: dp.jumlah, p });
  const dg = deps(() => 1, (raw) => (raw === "250" ? null : 4.5), "jual: Error: HTTP 429");
  await tick(dg, T + 120_000);
  const p2 = pos(d, "np_riset", "CAN");
  uji("quote parsial gagal → tahap tetap 1, raw_sisa tetap 500, gagal tercatat 'sementara', mark diperbarui", p2.tahap === 1 && p2.raw_sisa === "500" && p2.jenis_gagal === "sementara" && p2.harga_terakhir === 4.5, p2);
}

console.log("== quote gagal ≠ jual di nol: sementara, rute mati, pulih ==");
{
  const d = baru();
  const c = caSampel[0]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: c })]);
  uji("np_mek terbuka", pos(d, "np_mek", c)?.status === "aktif", pos(d, "np_mek", c));
  const dp = deps(() => 1, 1.3); await tick(dp, T + 60_000);
  const d429 = deps(() => 1, null, "jual: Error: HTTP 429"); await tick(d429, T + 5 * 3_600_000);
  let p = pos(d, "np_mek", c);
  uji("429 → tetap aktif, gagal_sejak terisi, jenis 'sementara', realisasi 0", p.status === "aktif" && p.gagal_sejak === T + 5 * 3_600_000 && p.jenis_gagal === "sementara" && p.realisasi === 0 && p.n_jual === 0, p);
  const drute = deps(() => 1, null); await tick(drute, T + 6 * 3_600_000);
  drute.jam.t += 31 * 60_000; await tick(drute, drute.jam.t);
  p = pos(d, "np_mek", c);
  uji("rute mati ≥ 30 mnt → TETAP aktif (bukan tutup nol), jenis 'rute_mati', gagal_sejak dari kegagalan pertama", p.status === "aktif" && p.jenis_gagal === "rute_mati" && p.gagal_sejak === T + 5 * 3_600_000 && p.sisa === 1, p);
  const v = pnlPosisiNp(p as never, drute.jam.t)!;
  uji("valuasi: biasa = mark sukses terakhir 1,3; stres = 0; basi", v.basi && dekat(v.biasa, M * bersihPaper(1.3) - M) && dekat(v.stres, M * bersihPaper(0) - M), v);
  const pulih = deps(() => 1, 1.4); await tick(pulih, T + 8 * 3_600_000);
  p = pos(d, "np_mek", c);
  uji("probe Astra: pulih sesudah gagal → gagal dibersihkan, mark 1,4, posisi utuh", p.status === "aktif" && p.gagal_sejak === null && p.jenis_gagal === null && p.harga_terakhir === 1.4 && p.sisa === 1, p);
}

console.log("== horizon 48 jam & KELUAR saat quote gagal → keputusan tercatat, menunggu fill; > 7 hari → belum_selesai ==");
{
  const d = baru();
  const c = caSampel[1]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: c })]);
  const dq = deps(() => 1, null, "jual: Error: HTTP 503");
  await tick(dq, T + 49 * 3_600_000);
  let p = pos(d, "np_mek", c);
  uji("probe Astra: 48 jam + quote gagal → TIDAK tutup; keluar_diputuskan & alasan horizon", p.status === "aktif" && p.keluar_diputuskan === T + 49 * 3_600_000 && String(p.alasan_keluar).includes("48 jam") && p.n_jual === 0, p);
  const ok = deps(() => 1, 0.9); await tick(ok, T + 50 * 3_600_000);
  p = pos(d, "np_mek", c);
  uji("quote kembali → dijual SEMUA di quote itu (0,9), tutup, alasan horizon", p.status === "tutup" && dekat(Number(p.hasil_usd), 0.9 * M) && String(p.alasan).includes("48 jam") && p.n_jual === 1, p);
  const d2 = baru();
  const c2 = caSampel[2]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: c2 })]);
  const mati = deps(() => 1, null);
  await tick(mati, T + 49 * 3_600_000);
  await tick(mati, T + 49 * 3_600_000 + BATAS_BELUM_SELESAI_MS + 60_000);
  p = pos(d2, "np_mek", c2);
  uji("> 7 hari sejak keputusan tanpa quote → belum_selesai (akhir observasi; realisasi 0, n_jual 0)", p.status === "belum_selesai" && p.realisasi === 0 && p.n_jual === 0 && p.hasil_usd === 0, p);
  const rek = rekeningNp("np_mek", T + 60 * 86_400_000);
  uji("belum_selesai tetap menahan modal & slot di rekening", rek.aktif === 1 && dekat(rek.kas, 50 - M), rek);
}

console.log("== tick tumpang tindih tidak menjual dua kali ==");
{
  const d = baru();
  const c = caSampel[3]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: c })]);
  let lepas!: () => void;
  const tahan = new Promise<void>((r) => { lepas = r; });
  const lambat: DepsNoid = { beli: async () => ({ harga: 1, raw: "1000", gagal: null }), jual: async () => { await tahan; return { harga: 2.5, gagal: null }; }, tidur: async () => {}, now: () => T + 60_000 };
  const a = kertasNpTick(T + 60_000, lambat);
  const b = await kertasNpTick(T + 60_000, lambat);
  lepas(); await a;
  const p = pos(d, "np_mek", c);
  uji("tick kedua ditolak; TP 2× hanya sekali (tahap 1, sisa 0,5, raw_sisa 500)", b === 0 && p.tahap === 1 && p.sisa === 0.5 && p.raw_sisa === "500", { b, p });
}

console.log("== ENTRY quote gagal dicoba ulang; kedaluwarsa tercatat ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "CAQ" })]);
  terapkanPutusanNp([ENTRY("CAQ")], T);
  await tick(deps(() => null, 1), T + 60_000);
  uji("quote beli gagal → belum ada baris np_riset (dicoba lagi)", !pos(d, "np_riset", "CAQ"), pos(d, "np_riset", "CAQ"));
  await tick(deps(() => 1, 1), T + 120_000);
  uji("tick berikut quote sukses → np_riset aktif", pos(d, "np_riset", "CAQ")?.status === "aktif", pos(d, "np_riset", "CAQ"));
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "CAR" })]);
  terapkanPutusanNp([ENTRY("CAR")], T);
  await tick(deps(() => null, 1), T + 61 * 60_000);
  uji("lewat 60 mnt tanpa quote → tidak_terisi 'ENTRY kedaluwarsa'", pos(d2, "np_riset", "CAR")?.status === "tidak_terisi" && String(pos(d2, "np_riset", "CAR")?.alasan).includes("kedaluwarsa"), pos(d2, "np_riset", "CAR"));
}

console.log("== LIMIT & KELUAR & validasi putusan ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "CAL", price: 0.0001, market_cap: 100_000 }), tok({ address: "CAG", top_10_holder_rate: 0.9, renounced_freeze_account: 0 })]);
  terapkanPutusanNp([{ ...ENTRY("CAL"), putusan: "LIMIT", limitMc: 60_000, berlakuJam: 12 }], T + 1000);
  await tick(deps(() => 0.00008, 0.00008), T + 2000);
  uji("LIMIT belum tercapai → belum berposisi", !pos(d, "np_riset", "CAL"), pos(d, "np_riset", "CAL"));
  await tick(deps(() => 0.000059, 0.000059), T + 60_000);
  uji("LIMIT tercapai → aktif, harga masuk = quote pemicu", pos(d, "np_riset", "CAL")?.status === "aktif" && pos(d, "np_riset", "CAL")?.harga_masuk === 0.000059, pos(d, "np_riset", "CAL"));
  terapkanPutusanNp([{ ca: "CAL", putusan: "KELUAR", thesis: "dev menjual" }], T + 90_000);
  await tick(deps(() => null, null, "jual: Error: HTTP 503"), T + 120_000);
  let p = pos(d, "np_riset", "CAL");
  uji("KELUAR + quote gagal → keputusan tercatat, posisi TETAP terbuka", p.status === "aktif" && p.keluar_diputuskan === T + 120_000 && String(p.alasan_keluar).includes("KELUAR"), p);
  await tick(deps(() => 1, 0.00005), T + 120_000 + 5 * 60_000); // gagal dicoba ulang ≥ 5 mnt kemudian
  p = pos(d, "np_riset", "CAL");
  uji("quote kembali → tutup dengan alasan KELUAR di quote itu", p.status === "tutup" && String(p.alasan).includes("KELUAR") && dekat(Number(p.hasil_usd), 0.00005 * (M / 0.000059)), p);
  const v = terapkanPutusanNp([ENTRY("CAG"), { ...ENTRY("CAL"), putusan: "LIMIT" }, { ca: 5, putusan: "ENTRY" }, { ca: "CAL", putusan: "BELI" },
    { ca: "CAL", putusan: "ENTRY" }, { ...ENTRY("CAL"), invalidasi: " " }, { ...ENTRY("CAL"), sumber: [] }], T + 130_000);
  uji("tolak: gagal gerbang, LIMIT tanpa limitMc, item cacat, putusan asing, ENTRY tanpa thesis/invalidasi/sumber (3)", v.ok === 0 && v.tolak.length === 7 && v.tolak.filter((x) => x.includes("wajib thesis")).length === 3, v);
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, 1), ["X1", "X2", "X3", "X4"].map((a) => tok({ address: a })));
  const lim = terapkanPutusanNp(["X1", "X2", "X3"].map((a) => ({ ...ENTRY(a), putusan: "LIMIT" as const, limitMc: 50_000, berlakuJam: 99 })), T);
  uji("maks LIMIT aktif 2 → yang ke-3 ditolak; berlakuJam dijepit 24", lim.ok === 2 && lim.tolak.length === 1 && (d2.prepare("SELECT limit_sampai FROM riset_np WHERE ca = 'X1'").get() as { limit_sampai: number }).limit_sampai === T + 24 * 3_600_000, lim);
  await tick(deps(() => 1, 1), T + 25 * 3_600_000);
  uji("LIMIT kedaluwarsa → tidak_terisi", pos(d2, "np_riset", "X1")?.status === "tidak_terisi", pos(d2, "np_riset", "X1"));
}

console.log("== rekening $50 / 10 slot: posisi ke-11 ditolak (probe Astra: kas habis) ==");
{
  const d = baru();
  const cas = Array.from({ length: 11 }, (_, i) => `K${i}`);
  await radarNpTick(T, deps(() => 1, 1), cas.map((a) => tok({ address: a })));
  const t = terapkanPutusanNp(cas.map(ENTRY), T);
  await tick(deps(() => 1, 1), T + 1000);
  const st = d.prepare("SELECT status, count(*) n FROM riset_np_kertas WHERE arm = 'np_riset' GROUP BY status").all() as Array<{ status: string; n: number }>;
  const tolak = d.prepare("SELECT alasan FROM riset_np_kertas WHERE arm = 'np_riset' AND status = 'tidak_terisi'").get() as { alasan: string } | undefined;
  uji("11 ENTRY → 10 aktif + 1 tidak_terisi 'rekening: slot penuh'", t.ok === 11 && st.find((x) => x.status === "aktif")?.n === 10 && st.find((x) => x.status === "tidak_terisi")?.n === 1 && String(tolak?.alasan).startsWith("rekening"), { st, tolak });
  const rek = rekeningNp("np_riset", T + 1000);
  uji("kas $0, 10 slot terpakai, bolehBuka false", dekat(rek.kas, 0) && rek.aktif === 10 && !rek.bolehBuka, rek);
  const nBayang = (d.prepare("SELECT count(*) n FROM riset_np_kertas WHERE arm = 'np_bayang' AND status = 'aktif'").get() as { n: number }).n;
  uji("keputusan PM 24 Sep: np_bayang (pembanding) TIDAK diblok rekening → 11 aktif; rekeningnya tetap dilaporkan (kas negatif)", nBayang === 11 && rekeningNp("np_bayang", T + 1000).kas < 0, nBayang);
}

console.log("== pembanding per peluang termasuk HINDARI (probe Astra) ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "PA" }), tok({ address: "PB" })]);
  terapkanPutusanNp([ENTRY("PA"), { ca: "PB", putusan: "HINDARI", thesis: "dev serial" }], T);
  await tick(deps(() => 1, 1), T + 1000);
  await tick(deps(() => 1, 0.5), T + 60_000); // semua kena stop −40 %
  const bayangPb = pos(d, "np_bayang", "PB");
  uji("np_bayang HINDARI juga ditutup (stop)", bayangPb.status === "tutup", bayangPb);
  const teks = ringkasRisetNp(T + 60_000);
  const rugi = M * bersihPaper(0.5) - M;
  uji("pembanding: 2 peluang, n 2; selisih rata = (0 − 0 + 0 − rugi)/2; seleksi n 1 vs n 1", teks.includes("(n 2;") && teks.includes(`rata $${((0 - rugi) / 2).toFixed(2)}`) && teks.includes("(n 1) vs HINDARI/PANTAU") && teks.includes("(n 1)"), teks);
}

console.log("== tinjauan: anggaran quote — posisi tidak boleh membuat ENTRY kedaluwarsa tanpa di-quote ==");
{
  const d = baru();
  cfg.risetNp.maksQuotePerTick = 3;
  const cs = caSampel.slice(10, 13);
  await radarNpTick(T, deps(() => 1, 1), cs.map((a) => tok({ address: a })));
  uji("3 posisi np_mek terbuka (= seluruh anggaran 3)", (d.prepare("SELECT count(*) n FROM riset_np_kertas WHERE arm = 'np_mek' AND status = 'aktif'").get() as { n: number }).n === 3);
  await radarNpTick(T + 1000, deps(() => 1, 1), [tok({ address: "CAX" })]);
  terapkanPutusanNp([ENTRY("CAX")], T + 2000);
  await tick(deps(() => 1, 1), T + 3000);
  uji("ENTRY di-quote & terisi walau posisi memakan anggaran (jatah entry ≥ 1)", pos(d, "np_riset", "CAX")?.status === "aktif", pos(d, "np_riset", "CAX"));
  cfg.risetNp.maksQuotePerTick = 30;
}

console.log("== tinjauan: satu kali 429 tidak membuat mark basi / tidak memblokir entry lewat batas rugi ==");
{
  const d = baru();
  const c = caSampel[14]!;
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: c })]);
  await tick(deps(() => 1, 1), T + 60_000);
  const sebelum = rekeningNp("np_mek", T + 120_000).stres.ekuitas;
  await tick(deps(() => 1, null, "jual: Error: HTTP 429"), T + 120_000);
  const p = pos(d, "np_mek", c);
  uji("quote sukses 1 mnt lalu + 429 sekarang → belum basi, ekuitas stres tidak anjlok", nilaiPosisiNp(p as never, T + 120_000)!.basi === false
    && dekat(rekeningNp("np_mek", T + 120_000).stres.ekuitas, sebelum), { p, sebelum, sesudah: rekeningNp("np_mek", T + 120_000).stres.ekuitas });
  uji("sesudah 30 mnt tanpa quote sukses → basi", nilaiPosisiNp(p as never, T + 60_000 + 31 * 60_000)!.basi === true);
  await tick(deps(() => 1, null, "jual: Error: HTTP 429"), T + 180_000);
  uji("posisi yang gagal quote baru dicoba ulang ≥ 5 mnt kemudian (terakhir_pada tetap)", pos(d, "np_mek", c).terakhir_pada === T + 120_000, pos(d, "np_mek", c));
}

console.log("== tinjauan: pembanding menjumlah masuk ulang; tak terisi karena mesin = UNKNOWN ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "RE" })]);
  terapkanPutusanNp([ENTRY("RE")], T);
  await tick(deps(() => 1, 1), T + 1000);
  await tick(deps(() => 1, 0.5), T + 60_000);            // riset & bayang kena stop
  terapkanPutusanNp([ENTRY("RE")], T + 2 * 3_600_000);    // masuk ulang (hanya np_riset; bayang = putusan pertama saja)
  await tick(deps(() => 1, 1), T + 2 * 3_600_000 + 1000);
  await tick(deps(() => 1, 0.5), T + 2 * 3_600_000 + 60_000);
  const nRiset = (d.prepare("SELECT count(*) n FROM riset_np_kertas WHERE arm = 'np_riset' AND ca = 'RE' AND status = 'tutup'").get() as { n: number }).n;
  const rugi = M * bersihPaper(0.5) - M;
  const teks = ringkasRisetNp(T + 3 * 3_600_000);
  uji("2 posisi np_riset dijumlah: selisih = 2 × rugi − 1 × rugi = rugi", nRiset === 2 && teks.includes(`rata $${rugi.toFixed(2)} (n 1;`), teks.split("\n").slice(-1));
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, 1), [tok({ address: "MX" })]);
  terapkanPutusanNp([ENTRY("MX")], T);
  let panggil = 0;
  await tick(deps(() => (++panggil === 1 ? null : 1), 1), T + 1000);   // quote beli np_riset gagal, np_bayang sukses
  await tick(deps(() => 1, 3), T + 61 * 60_000);                       // lewat 60 mnt: np_riset kedaluwarsa (mesin), bayang TP
  const t2 = ringkasRisetNp(T + 62 * 60_000);
  uji("np_riset tak terisi karena quote gagal → peluang UNKNOWN, bukan 'riset rugi'", pos(d2, "np_riset", "MX")?.status === "tidak_terisi" && t2.includes("(n 0; UNKNOWN 1;"), t2.split("\n").slice(-1));
}

console.log("== tinjauan: migrasi 131 membuka lagi penutupan paksa di nol dari kode lama ==");
{
  const d = baru();
  const ins = d.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, harga_masuk, q_token_raw, sisa, realisasi, tahap, n_jual, alasan, keluar_pada) VALUES (?,?,1,?,1,?,?,?,?,?,?,?)");
  ins.run("np_mek", "RUG", "tutup", "1001", 0, 1.1, 1, 2, "tanpa rute jual ≥ 30 mnt (rug)", 777);
  ins.run("np_bayang", "OK", "tutup", "1000", 0, 0.55, 0, 1, "stop −40%", 888);
  ins.run("np_bayang", "AKT", "aktif", "39908616994", 1, 0, 0, 0, null, null);
  const sql = fs.readFileSync("src2/db/migrations/131_kontrak_paper.sql", "utf8");
  // bagian isi-ulang saja (kolom sudah ada di DB uji); komentar dibuang, lalu tiap pernyataan dijalankan
  const bagian = sql.slice(sql.indexOf("-- Baris lama")).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  for (const st of bagian.split(";").map((x) => x.trim()).filter(Boolean)) d.prepare(st).run();
  const r = (c: string) => d.prepare("SELECT status, sisa, raw_sisa, n_jual, hasil_usd, keluar_diputuskan, alasan_keluar, modal_usd FROM riset_np_kertas WHERE ca = ?").get(c) as Record<string, unknown>;
  uji("tutup paksa (rug) → aktif, keluar_diputuskan = keluar_pada, sisa 0,5, raw_sisa 500, n_jual 1, hasil 5,5", r("RUG").status === "aktif" && r("RUG").keluar_diputuskan === 777
    && r("RUG").sisa === 0.5 && r("RUG").raw_sisa === "500" && r("RUG").n_jual === 1 && dekat(Number(r("RUG").hasil_usd), 5.5), r("RUG"));
  uji("stop −40 % dengan quote nyata tetap tutup (raw_sisa 0, hasil 2,75); aktif: raw_sisa = raw, modal 5", r("OK").status === "tutup" && r("OK").raw_sisa === "0" && dekat(Number(r("OK").hasil_usd), 2.75)
    && r("AKT").raw_sisa === "39908616994" && r("AKT").modal_usd === 5, [r("OK"), r("AKT")]);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
