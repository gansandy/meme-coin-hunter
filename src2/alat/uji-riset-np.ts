// FIXTURE riset new pair (24 Sep 2026): gerbang, tangga exit, radar & sampel mekanis, putusan ENTRY/LIMIT/KELUAR, np_bayang,
// rug (rute mati), tick tumpang tindih, validasi putusan — DB in-memory, quote palsu (tanpa jaringan).
//   npx tsx src2/alat/uji-riset-np.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { getConfig } from "../config.js";
import { nilaiGerbangNp, langkahKeluarNp, radarNpTick, kertasNpTick, terapkanPutusanNp, daftarKandidatNp, pnlPosisiNp, sampelMek, ruteMati, type BarisRank } from "../belajar/risetNp.js";
import type { DepsNoid } from "../belajar/noidKertas.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = 1_790_000_000_000, TS = T / 1000;
const cfg = getConfig();
cfg.risetNp.aktif = true; cfg.risetNp.armMek = true; cfg.risetNp.maksMekPerJam = 6; cfg.risetNp.maksQuotePerTick = 15; cfg.risetNp.maksLimitAktif = 2;
const G = cfg.risetNp.gerbang;
const tok = (o: Partial<BarisRank> = {}): BarisRank => ({ address: "CA1", symbol: "TES", creation_timestamp: TS - 3600, price: 0.0001, market_cap: 100_000, volume: 120_000,
  holder_count: 400, top_10_holder_rate: 0.2, bundler_rate: 0.1, rug_ratio: 0.05, renowned_count: 3, smart_degen_count: 20, twitter_username: "tes", website: "https://tes.xyz",
  is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, history_highest_market_cap: 150_000, ...o });
/** Quote palsu dengan jam bisa digeser; jual null → pesan gagal bisa diatur (default "tanpa rute" = rug). */
function deps(beli: () => number | null, jual: () => number | null, gagalJual = "jual: tanpa rute"): DepsNoid & { jam: { t: number } } {
  const jam = { t: T };
  return {
    jam,
    beli: async () => { const h = beli(); return h ? { harga: h, raw: "1000", gagal: null } : { harga: null, raw: null, gagal: "beli: HTTP 429" }; },
    jual: async () => { const h = jual(); return h ? { harga: h, gagal: null } : { harga: null, gagal: gagalJual }; },
    tidur: async () => {}, now: () => jam.t,
  };
}
const pos = (d: Database.Database, arm: string, ca = "CA1") => d.prepare("SELECT * FROM riset_np_kertas WHERE arm = ? AND ca = ? ORDER BY id DESC").get(arm, ca) as Record<string, number | string | null>;
const ca = (i: number) => `CA${i}`;
const caSampel = Array.from({ length: 400 }, (_, i) => ca(i)).filter(sampelMek);

console.log("== gerbang ==");
uji("token sehat lolos", nilaiGerbangNp(tok(), G, TS).lolos);
uji("top10 40% ditolak", !nilaiGerbangNp(tok({ top_10_holder_rate: 0.4 }), G, TS).lolos);
uji("vol/MC 0,3 ditolak (bundle)", !nilaiGerbangNp(tok({ volume: 30_000 }), G, TS).lolos);
uji("MC 30% dari puncak ditolak (pisau jatuh)", !nilaiGerbangNp(tok({ history_highest_market_cap: 400_000 }), G, TS).lolos);
uji("mint aktif ditolak", !nilaiGerbangNp(tok({ renounced_mint: 0 }), G, TS).lolos);
uji("tanpa X & website ditolak", !nilaiGerbangNp(tok({ twitter_username: undefined, website: undefined }), G, TS).lolos);
uji("umur 7 jam ditolak", !nilaiGerbangNp(tok({ creation_timestamp: TS - 7 * 3600 }), G, TS).lolos);
uji("ruteMati: HTTP 400/tanpa rute ya, 429 tidak", ruteMati("jual: Error: HTTP 400") && ruteMati("jual: tanpa rute") && !ruteMati("jual: Error: HTTP 429"));

console.log("== tangga exit (PDF) ==");
const s0 = { tahap: 0, sisa: 1, realisasi: 0, puncak_x: 1, n_jual: 0 };
uji("x 0,6 → stop −40% semua", langkahKeluarNp(s0, 0.6, 1)?.alasan === "stop −40%" && langkahKeluarNp(s0, 0.6, 1)?.jual === 1);
uji("x 2,1 → TP 2× jual 50%", langkahKeluarNp(s0, 2.1, 1)?.jual === 0.5);
uji("tahap 1 x 4,2 → TP 4× jual 25%", langkahKeluarNp({ ...s0, tahap: 1, sisa: 0.5, puncak_x: 4 }, 4.2, 2)?.jual === 0.25);
uji("tahap 2 turun ke 60% puncak → trailing jual sisa", langkahKeluarNp({ ...s0, tahap: 2, sisa: 0.25, puncak_x: 10 }, 5.9, 3)?.selesai === true);
uji("tahap 0 x 0,7 → tahan", langkahKeluarNp(s0, 0.7, 1) === null);
uji("48 jam → jual sisa", langkahKeluarNp(s0, 1.2, 48)?.alasan === "maks 48 jam");

console.log("== radar + sampel mekanis ==");
{
  const d = baru();
  const daftar = Array.from({ length: 60 }, (_, i) => tok({ address: ca(i) }));
  const nSampel = daftar.filter((t) => sampelMek(t.address)).length;
  const r = await radarNpTick(T, deps(() => 1, () => 1), [...daftar, tok({ address: "BURUK", top_10_holder_rate: 0.6 })]);
  uji("61 baru, 60 lolos, 1 dilewati", r.baru === 61 && r.lolos === 60, r);
  uji(`np_mek = min(sampel ${nSampel}, maks 6/jam)`, r.mek === Math.min(nSampel, 6), r);
  const nasib = d.prepare("SELECT mek, count(*) n FROM riset_np GROUP BY mek").all() as Array<{ mek: string | null; n: number }>;
  uji("nasib mekanis tercatat (masuk/batas/luar_sampel/NULL)", nasib.some((x) => x.mek === "luar_sampel") && nasib.some((x) => x.mek === "masuk") && nasib.some((x) => x.mek === null), nasib);
  const r2 = await radarNpTick(T + 300_000, deps(() => 1, () => 1), daftar);
  uji("token yang sama tidak dicatat ulang", r2.baru === 0, r2);
  const k = daftarKandidatNp(5, T + 1000);
  uji("daftar: 5 kandidat lolos gerbang, ditandai sudah ditampilkan", k.kandidat.length === 5 && (d.prepare("SELECT count(*) n FROM riset_np WHERE n_didaftar = 1").get() as { n: number }).n === 5);
}

console.log("== ENTRY → np_riset + np_bayang, exit bertahap, PnL ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: "CAE" }), tok({ address: "CAH" })]);
  const t = terapkanPutusanNp([{ ca: "CAE", putusan: "ENTRY", thesis: "dev punya rekam jejak", invalidasi: "akun X dihapus" }, { ca: "CAH", putusan: "HINDARI", thesis: "bundle" }, { ca: "TIDAKADA", putusan: "ENTRY" }], T + 1000);
  uji("putusan diterapkan 2, ditolak 1 (CA tak dikenal)", t.ok === 2 && t.tolak.length === 1, t);
  let jual = 1;
  const dp = deps(() => 1, () => jual); dp.jam.t = T + 2000;
  await kertasNpTick(T + 2000, dp);
  uji("np_riset aktif @1 untuk ENTRY", pos(d, "np_riset", "CAE")?.status === "aktif" && pos(d, "np_riset", "CAE")?.harga_masuk === 1, pos(d, "np_riset", "CAE"));
  uji("np_bayang dibuka untuk ENTRY dan HINDARI (putusan_awal tercatat)", pos(d, "np_bayang", "CAE")?.putusan_awal === "ENTRY" && pos(d, "np_bayang", "CAH")?.putusan_awal === "HINDARI", [pos(d, "np_bayang", "CAE"), pos(d, "np_bayang", "CAH")]);
  uji("HINDARI tidak membuka np_riset", !pos(d, "np_riset", "CAH"));
  jual = 2.2; dp.jam.t = T + 60_000; await kertasNpTick(T + 60_000, dp);
  uji("x 2,2 → jual 50%, tahap 1, sisa 0,5", pos(d, "np_riset", "CAE")?.tahap === 1 && pos(d, "np_riset", "CAE")?.sisa === 0.5, pos(d, "np_riset", "CAE"));
  jual = 5; dp.jam.t = T + 120_000; await kertasNpTick(T + 120_000, dp);
  uji("x 5 → jual 25%, tahap 2, sisa 0,25", pos(d, "np_riset", "CAE")?.tahap === 2 && Math.abs(Number(pos(d, "np_riset", "CAE")?.sisa) - 0.25) < 1e-9, pos(d, "np_riset", "CAE"));
  jual = 2.9; dp.jam.t = T + 180_000; await kertasNpTick(T + 180_000, dp);
  const p = pos(d, "np_riset", "CAE");
  uji("x 2,9 ≤ 60% puncak 5 → trailing, tutup", p?.status === "tutup" && p?.sisa === 0, p);
  const pnl = pnlPosisiNp(p as never, 5)!;
  uji("PnL = (0,5×2,2 + 0,25×5 + 0,25×2,9)×5 − 5 − 4×$0,004", Math.abs(pnl - ((0.5 * 2.2 + 0.25 * 5 + 0.25 * 2.9) * 5 - 5 - 0.016)) < 1e-6, pnl);
}

console.log("== rug: rute jual mati ≥ 30 mnt ditutup di 0; 429 tidak menutup ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: caSampel[0]! })]);
  const c = caSampel[0]!;
  uji("np_mek terbuka", pos(d, "np_mek", c)?.status === "aktif", pos(d, "np_mek", c));
  const dp = deps(() => 1, () => 1.3); dp.jam.t = T + 60_000; await kertasNpTick(dp.jam.t, dp); // quote sukses 1,3
  const d429 = deps(() => 1, () => null, "jual: Error: HTTP 429"); d429.jam.t = T + 5 * 3_600_000; await kertasNpTick(d429.jam.t, d429);
  uji("429 lama → tetap aktif, gagal_sejak NULL", pos(d, "np_mek", c)?.status === "aktif" && pos(d, "np_mek", c)?.gagal_sejak === null, pos(d, "np_mek", c));
  const drug = deps(() => 1, () => null, "jual: Error: HTTP 400"); drug.jam.t = T + 6 * 3_600_000; await kertasNpTick(drug.jam.t, drug);
  uji("rute mati pertama → aktif, gagal_sejak terisi, PnL dinilai 0 (−$5)", pos(d, "np_mek", c)?.status === "aktif" && pos(d, "np_mek", c)?.gagal_sejak === drug.jam.t && Math.abs(pnlPosisiNp(pos(d, "np_mek", c) as never, 5)! + 5.008) < 1e-6, pos(d, "np_mek", c));
  drug.jam.t += 31 * 60_000; await kertasNpTick(drug.jam.t, drug);
  const p = pos(d, "np_mek", c);
  uji("≥ 30 mnt rute mati → tutup, sisa 0, alasan rug", p?.status === "tutup" && p?.sisa === 0 && String(p?.alasan).includes("rug"), p);
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: caSampel[1]! })]);
  const dq = deps(() => 1, () => null, "jual: Error: HTTP 503"); dq.jam.t = T + 49 * 3_600_000; await kertasNpTick(dq.jam.t, dq);
  uji("48 jam lewat walau quote gagal (bukan rug) → tutup di 0", pos(d2, "np_mek", caSampel[1]!)?.status === "tutup" && String(pos(d2, "np_mek", caSampel[1]!)?.alasan).includes("48 jam"), pos(d2, "np_mek", caSampel[1]!));
}

console.log("== tick tumpang tindih tidak menjual dua kali ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: caSampel[2]! })]);
  const c = caSampel[2]!;
  let lepas!: () => void;
  const tahan = new Promise<void>((r) => { lepas = r; });
  const lambat: DepsNoid = { beli: async () => ({ harga: 1, raw: "1000", gagal: null }), jual: async () => { await tahan; return { harga: 2.5, gagal: null }; }, tidur: async () => {}, now: () => T + 60_000 };
  const a = kertasNpTick(T + 60_000, lambat);
  const b = await kertasNpTick(T + 60_000, lambat); // bendera modul → tick kedua tidak jalan
  lepas(); await a;
  const p = pos(d, "np_mek", c);
  uji("tick kedua ditolak; TP 2× hanya sekali (tahap 1, sisa 0,5, realisasi 1,25)", b === 0 && p?.tahap === 1 && p?.sisa === 0.5 && Math.abs(Number(p?.realisasi) - 1.25) < 1e-9, { b, p });
}

console.log("== ENTRY quote gagal dicoba ulang; kedaluwarsa tercatat ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: "CAQ" })]);
  terapkanPutusanNp([{ ca: "CAQ", putusan: "ENTRY" }], T);
  const gagalBeli = deps(() => null, () => 1); gagalBeli.jam.t = T + 60_000; await kertasNpTick(gagalBeli.jam.t, gagalBeli);
  uji("quote beli gagal → belum ada baris np_riset (dicoba lagi)", !pos(d, "np_riset", "CAQ"), pos(d, "np_riset", "CAQ"));
  const ok = deps(() => 1, () => 1); ok.jam.t = T + 120_000; await kertasNpTick(ok.jam.t, ok);
  uji("tick berikut quote sukses → np_riset aktif", pos(d, "np_riset", "CAQ")?.status === "aktif", pos(d, "np_riset", "CAQ"));
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: "CAR" })]);
  terapkanPutusanNp([{ ca: "CAR", putusan: "ENTRY" }], T);
  const g2 = deps(() => null, () => 1); g2.jam.t = T + 61 * 60_000; await kertasNpTick(g2.jam.t, g2);
  uji("lewat 60 mnt tanpa quote → tidak_terisi 'ENTRY kedaluwarsa'", pos(d2, "np_riset", "CAR")?.status === "tidak_terisi" && String(pos(d2, "np_riset", "CAR")?.alasan).includes("kedaluwarsa"), pos(d2, "np_riset", "CAR"));
}

console.log("== LIMIT & KELUAR & validasi ==");
{
  const d = baru();
  await radarNpTick(T, deps(() => 1, () => 1), [tok({ address: "CAL", price: 0.0001, market_cap: 100_000 }), tok({ address: "CAG", top_10_holder_rate: 0.9 })]);
  terapkanPutusanNp([{ ca: "CAL", putusan: "LIMIT", limitMc: 60_000, berlakuJam: 12 }], T + 1000);
  const d8 = deps(() => 0.00008, () => 0.00008); d8.jam.t = T + 2000; await kertasNpTick(d8.jam.t, d8); // MC 80K > 60K
  uji("LIMIT belum tercapai → belum berposisi", !pos(d, "np_riset", "CAL"), pos(d, "np_riset", "CAL"));
  const d59 = deps(() => 0.000059, () => 0.000059); d59.jam.t = T + 60_000; await kertasNpTick(d59.jam.t, d59);
  uji("LIMIT tercapai → aktif, harga masuk = quote pemicu", pos(d, "np_riset", "CAL")?.status === "aktif" && pos(d, "np_riset", "CAL")?.harga_masuk === 0.000059, pos(d, "np_riset", "CAL"));
  terapkanPutusanNp([{ ca: "CAL", putusan: "KELUAR", thesis: "dev menjual" }], T + 90_000);
  const dk = deps(() => null, () => null, "jual: Error: HTTP 503"); dk.jam.t = T + 120_000; await kertasNpTick(dk.jam.t, dk);
  uji("KELUAR walau quote gagal → tutup", pos(d, "np_riset", "CAL")?.status === "tutup" && String(pos(d, "np_riset", "CAL")?.alasan).includes("KELUAR"), pos(d, "np_riset", "CAL"));
  const v = terapkanPutusanNp([{ ca: "CAG", putusan: "ENTRY" }, { ca: "CAL", putusan: "LIMIT" }, { ca: 5, putusan: "ENTRY" }, { ca: "CAL", putusan: "BELI" }], T + 130_000);
  uji("tolak: ENTRY gagal gerbang, LIMIT tanpa limitMc, item cacat, putusan asing", v.ok === 0 && v.tolak.length === 4, v);
  const d2 = baru();
  await radarNpTick(T, deps(() => 1, () => 1), ["X1", "X2", "X3", "X4"].map((a) => tok({ address: a })));
  const lim = terapkanPutusanNp(["X1", "X2", "X3"].map((a) => ({ ca: a, putusan: "LIMIT" as const, limitMc: 50_000, berlakuJam: 99 })), T);
  uji("maks LIMIT aktif 2 → yang ke-3 ditolak; berlakuJam dijepit 24", lim.ok === 2 && lim.tolak.length === 1 && (d2.prepare("SELECT limit_sampai FROM riset_np WHERE ca = 'X1'").get() as { limit_sampai: number }).limit_sampai === T + 24 * 3_600_000, lim);
  const dx = deps(() => 1, () => 1); dx.jam.t = T + 25 * 3_600_000; await kertasNpTick(dx.jam.t, dx);
  uji("LIMIT kedaluwarsa → tidak_terisi", pos(d2, "np_riset", "X1")?.status === "tidak_terisi", pos(d2, "np_riset", "X1"));
  uji("riwayat putusan tersimpan per batch (2 + 2 baris riset_np_putusan)", (d2.prepare("SELECT count(*) n FROM riset_np_putusan").get() as { n: number }).n === 2 && (d.prepare("SELECT count(*) n FROM riset_np_putusan").get() as { n: number }).n === 2);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
