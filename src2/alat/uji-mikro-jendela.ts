// Uji MURNI mesin jendela pengumpul mikro (belajar/mikroPosisi.ts) — TANPA RPC, TANPA DB, tanpa memuat config.
// 10 Sep 2026, tinjauan adversarial A1–A4:
//   npx tsx src2/alat/uji-mikro-jendela.ts
// Cakupan: pembagian jendela (A3), klasifikasi error sementara vs batas (A2), ulang-tanpa-belah & belah pada batas
// (ambilLogMulti dengan RPC stub), hutang diulang & dibuang setelah 3× (A1b), penunjuk tidak maju bila T0 gagal (A1c),
// jendela utuh-atau-tidak terhadap pagu (A1a), ts tidak mundur & tanda "kejar" (A4), langkah chunk (A2 kv 2× berturut & pulih).
import assert from "node:assert/strict";
import {
  ambilLogMulti, bagiJendela, hitungBaru, jalankanJendela, klasifikasiError, langkahChunk, tsMonoton, TICK_PULIH_CHUNK,
  type BarisJendela, type DepsJendela, type FnRpc, type HasilAmbil, type InfoJendela, type KeadaanChain, type Transfer,
} from "../belajar/mikroPosisi.js";

let lulus = 0, gagal = 0;
function uji(nama: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve().then(fn).then(() => { lulus++; console.log(`  OK   ${nama}`); }, (err) => { gagal++; console.log(`  GAGAL ${nama}: ${String(err?.message ?? err)}`); });
}

const A = (i: number) => "0x" + i.toString(16).padStart(40, "0");
const TOPIK = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const logPalsu = (alamat: string, n: number) => Array.from({ length: n }, (_, i) => ({ address: alamat, topics: [TOPIK, pad(A(900)), pad(A(901 + i))], data: "0x64", transactionHash: "0x" + (i + 1).toString(16).padStart(64, "0"), logIndex: "0x0" }));

/** Stub pengambil log: aturan per alamat → "ok" | "gagal"; catat panggilan. */
function pengambil(aturan: (alamat: string[], dari: number, sampai: number, panggilanKe: number) => Set<string>): { ambil: DepsJendela["ambil"]; panggilan: Array<{ alamat: string[]; dari: number; sampai: number }> } {
  const panggilan: Array<{ alamat: string[]; dari: number; sampai: number }> = [];
  return {
    panggilan,
    ambil: async (alamat, dari, sampai): Promise<HasilAmbil> => {
      panggilan.push({ alamat: [...alamat], dari, sampai });
      const gagal = aturan(alamat, dari, sampai, panggilan.length);
      const peta = new Map<string, Transfer[]>();
      for (const a of alamat) if (!gagal.has(a)) peta.set(a, [{ tx: "0x1", idx: 0, from: A(900), to: A(901), jumlah: 1n }]);
      return { peta, gagal };
    },
  };
}
interface Simpanan { baris: BarisJendela[]; info: InfoJendela | null; keadaan: KeadaanChain }
function depsUji(p: { ambil: DepsJendela["ambil"]; pagu?: number; chunk?: number; now?: number; rpc?: { n: number } }): { deps: DepsJendela; simpanan: Simpanan[]; log: string[]; rpc: { n: number } } {
  const simpanan: Simpanan[] = [], log: string[] = [];
  const rpc = p.rpc ?? { n: 0 };
  const chunk = p.chunk ?? 10;
  const deps: DepsJendela = {
    pagu: p.pagu ?? 60,
    rpcKini: () => rpc.n,
    perluRpc: (n) => Math.ceil(n / chunk),
    now: () => p.now ?? 1_800_000_000_000,
    log: (m) => log.push(m),
    ambil: async (al, a, b) => { rpc.n += Math.ceil(al.length / chunk); return p.ambil(al, a, b); },
    simpan: (baris, info, keadaan) => simpanan.push({ baris: [...baris], info, keadaan: { penunjuk: keadaan.penunjuk, hutang: keadaan.hutang.map((h) => ({ ...h, alamat: [...h.alamat] })), tsTerakhir: keadaan.tsTerakhir } }),
  };
  return { deps, simpanan, log, rpc };
}
const keadaanAwal = (penunjuk: number, hutang: KeadaanChain["hutang"] = [], tsTerakhir = 0): KeadaanChain => ({ penunjuk, hutang, tsTerakhir });

(async () => {
  console.log("A3 pembagian jendela");
  await uji("610 blok Robinhood (600/mnt) → 1 jendela, sisa 0", () => {
    const h = bagiJendela(1001, 1610, 600);
    assert.deepEqual(h, { jendela: [{ a: 1001, b: 1610 }], sisa: 0 });
  });
  await uji("1500 blok → 2 jendela penuh (600+600) + sisa 300 dibawa (tidak ditulis)", () => {
    const h = bagiJendela(1, 1500, 600);
    assert.deepEqual(h.jendela, [{ a: 1, b: 600 }, { a: 601, b: 1200 }]);
    assert.equal(h.sisa, 300);
  });
  await uji("900 blok (= 1,5×) → 1 jendela; 901 → 600 + 301 (sisa > ½ jadi jendela sendiri)", () => {
    assert.deepEqual(bagiJendela(1, 900, 600).jendela, [{ a: 1, b: 900 }]);
    const h = bagiJendela(1, 901, 600);
    assert.deepEqual(h.jendela, [{ a: 1, b: 600 }, { a: 601, b: 901 }]);
    assert.equal(h.sisa, 0);
  });
  await uji("200 blok (< ½ perMenit) → 0 jendela, semua dibawa; 1200 → 600+600 tanpa sisa", () => {
    assert.deepEqual(bagiJendela(1, 200, 600), { jendela: [], sisa: 200 });
    assert.deepEqual(bagiJendela(1, 1200, 600), { jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], sisa: 0 });
  });
  await uji("BSC 80/mnt: 130 blok → 80 + 50; 110 blok → 1 jendela; kini < dari → kosong", () => {
    assert.deepEqual(bagiJendela(1, 130, 80).jendela, [{ a: 1, b: 80 }, { a: 81, b: 130 }]);
    assert.deepEqual(bagiJendela(1, 110, 80).jendela, [{ a: 1, b: 110 }]);
    assert.deepEqual(bagiJendela(10, 9, 80), { jendela: [], sisa: 0 });
  });
  await uji("maksBlok membatasi lebar satu panggilan (700 blok, maks 500 → 500 + 200)", () => {
    assert.deepEqual(bagiJendela(1, 700, 600, 500).jendela, [{ a: 1, b: 500 }, { a: 501, b: 700 }]);
  });

  console.log("A2 klasifikasi error");
  await uji("sementara: 429 / rate limit / too many requests / capacity exceeded / quota / timeout / abort / ECONNRESET", () => {
    for (const m of ["HTTP 429", "rate limit reached", "Rate-Limit", "Too Many Requests", "capacity limit exceeded", "daily quota exhausted", "TimeoutError: The operation was aborted due to timeout", "AbortError", "fetch failed ECONNRESET"]) assert.equal(klasifikasiError(m), "sementara", m);
  });
  await uji("batas hasil: limit exceeded / too many results / response size / block range / log limit / more than 10000 results", () => {
    for (const m of ["query returned more than 10000 results", "limit exceeded", "too many results", "response size exceeded", "block range too wide", "log limit reached"]) assert.equal(klasifikasiError(m), "batas", m);
  });
  await uji("lain: invalid params / execution reverted / bukan array", () => {
    for (const m of ["invalid params", "execution reverted", "eth_getLogs bukan array", "Error: rpc gagal"]) assert.equal(klasifikasiError(m), "lain", m);
  });

  console.log("A2 ambilLogMulti dengan RPC stub (tanpa jeda)");
  const alamat5 = [A(1), A(2), A(3), A(4), A(5)];
  await uji("error sementara: ulang sampai 2× tanpa membelah, lalu berhasil (chunk tetap 5, 3 panggilan)", async () => {
    let n = 0;
    const via: FnRpc = async () => { n++; if (n < 3) throw new Error("429 Too Many Requests"); return logPalsu(A(1), 2); };
    const hitung = hitungBaru();
    const r = await ambilLogMulti("bsc", alamat5, 1, 80, hitung, { chunk: 5, tulisKv: false, via, jedaMs: 0, jedaUlangMs: 0 });
    assert.equal(n, 3); assert.equal(r.chunk, 5); assert.equal(r.tolak, 0); assert.equal(r.gagal.size, 0);
    assert.equal(r.peta.get(A(1))?.length, 2); assert.equal(hitung.getLogs, 3);
  });
  await uji("error sementara terus-menerus: 3 percobaan lalu chunk masuk gagal (tidak dibelah)", async () => {
    let n = 0;
    const via: FnRpc = async () => { n++; throw new Error("rate limit"); };
    const r = await ambilLogMulti("bsc", alamat5, 1, 80, hitung(), { chunk: 5, tulisKv: false, via, jedaMs: 0, jedaUlangMs: 0 });
    assert.equal(n, 3); assert.equal(r.gagal.size, 5); assert.equal(r.chunk, 5); assert.equal(r.tolak, 0);
  });
  await uji("batas hasil: 5 alamat ditolak → belah 2 → 2 ditolak → belah 1 → semua berhasil; tolak 2, chunk 1", async () => {
    const ukuran: number[] = [];
    const via: FnRpc = async (_c, _m, params) => {
      const p = params[0] as { address: string | string[] };
      const n = Array.isArray(p.address) ? p.address.length : 1;
      ukuran.push(n);
      if (n > 1) throw new Error("query returned more than 10000 results");
      return logPalsu(p.address as string, 1);
    };
    const r = await ambilLogMulti("bsc", alamat5, 1, 80, hitung(), { chunk: 5, tulisKv: false, via, jedaMs: 0, jedaUlangMs: 0 });
    assert.deepEqual(ukuran, [5, 2, 1, 1, 1, 1, 1]);
    assert.equal(r.tolak, 2); assert.equal(r.chunk, 1); assert.equal(r.gagal.size, 0); assert.equal(r.peta.size, 5);
  });
  await uji("error lain (invalid params): chunk langsung gagal tanpa ulang/belah; chunk berikutnya tetap dicoba", async () => {
    let n = 0;
    const via: FnRpc = async () => { n++; if (n === 1) throw new Error("invalid params"); return []; };
    const r = await ambilLogMulti("bsc", alamat5, 1, 80, hitung(), { chunk: 3, tulisKv: false, via, jedaMs: 0, jedaUlangMs: 0 });
    assert.equal(n, 2); assert.deepEqual([...r.gagal].sort(), [A(1), A(2), A(3)]); assert.equal(r.chunk, 3);
  });
  await uji("pagu tercapai di tengah: sisa alamat masuk gagal tanpa panggilan tambahan", async () => {
    let n = 0;
    const via: FnRpc = async () => { n++; return []; };
    const h = hitung(); h.rpc = 59;
    const r = await ambilLogMulti("bsc", alamat5, 1, 80, h, { chunk: 2, tulisKv: false, via, jedaMs: 0, pagu: 60 });
    assert.equal(n, 1); assert.equal(r.gagal.size, 3);
  });

  console.log("A1 jalankanJendela: jendela utuh-atau-tidak, hutang, penunjuk");
  const alamat = [A(1), A(2), A(3)]; // A(1) = T0
  const T0 = new Set([A(1)]);
  await uji("normal: 2 jendela ditulis, penunjuk maju ke akhir, jendela pertama 'kejar', tanpa hutang", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(panggilan.length, 2);
    assert.equal(r.keadaan.penunjuk, 1200); assert.equal(r.keadaan.hutang.length, 0);
    assert.equal(simpanan.length, 2); assert.equal(simpanan[0]!.info!.kejar, true); assert.equal(simpanan[1]!.info!.kejar, false);
    assert.equal(simpanan[0]!.baris.length, 3); assert.equal(r.laporan.jendela, 2); assert.equal(r.laporan.terhenti, null);
  });
  await uji("A1a pagu: perluRpc jendela ke-2 melampaui pagu → jendela ke-2 tidak disentuh (tidak ada panggilan parsial)", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps, simpanan } = depsUji({ ambil, pagu: 1, chunk: 3 }); // tiap jendela = 1 RPC
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(panggilan.length, 1); assert.equal(r.keadaan.penunjuk, 600); assert.equal(simpanan.length, 1);
    assert.equal(r.laporan.terhenti, "pagu"); assert.equal(r.laporan.jendela, 1);
  });
  await uji("A1a pagu: bahkan jendela pertama tidak dimulai bila sisa pagu < perluRpc", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps, simpanan } = depsUji({ ambil, pagu: 60, chunk: 1, rpc: { n: 58 } }); // perlu 3 RPC, sisa 2
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }], kini: 600, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(panggilan.length, 0); assert.equal(simpanan.length, 0); assert.equal(r.keadaan.penunjuk, 0); assert.equal(r.laporan.terhenti, "pagu");
  });
  await uji("A1c T0 gagal: jendela TIDAK ditulis sama sekali, penunjuk tetap, jendela berikutnya tidak diproses, tanpa hutang", async () => {
    const { ambil, panggilan } = pengambil(() => new Set([A(1)]));
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(panggilan.length, 1); assert.equal(simpanan.length, 0);
    assert.equal(r.keadaan.penunjuk, 0); assert.equal(r.keadaan.hutang.length, 0);
    assert.equal(r.laporan.tidakMaju, 1); assert.match(r.laporan.terhenti ?? "", /T0 gagal/);
  });
  await uji("A1c T0 gagal di jendela ke-2: jendela ke-1 ditulis & penunjuk = 600, jendela ke-2 tidak", async () => {
    const { ambil } = pengambil((_al, dari) => (dari === 601 ? new Set([A(1)]) : new Set()));
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(simpanan.length, 1); assert.equal(r.keadaan.penunjuk, 600); assert.equal(simpanan[0]!.keadaan.penunjuk, 600);
  });
  await uji("A1b non-T0 gagal: jendela ditulis untuk yang berhasil, penunjuk maju, hutang {alamat gagal, dari, sampai, coba 0} disimpan atomik", async () => {
    const { ambil } = pengambil(() => new Set([A(3)]));
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }], kini: 600, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(r.keadaan.penunjuk, 600);
    assert.deepEqual(r.keadaan.hutang, [{ alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }]);
    assert.equal(simpanan.length, 1); assert.deepEqual(simpanan[0]!.baris.map((b) => b.alamat), [A(1), A(2)]);
    assert.deepEqual(simpanan[0]!.keadaan.hutang, r.keadaan.hutang); assert.equal(r.laporan.hutangBaru, 1);
  });
  await uji("A1b hutang diulang di awal tick berikut: berhasil → baris 'kejar' ditulis untuk jendela hutang, hutang kosong", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(600, [{ alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }]), deps });
    assert.deepEqual(panggilan[0], { alamat: [A(3)], dari: 1, sampai: 600 });
    assert.equal(simpanan[0]!.info!.kejar, true); assert.deepEqual(simpanan[0]!.info!.dari, 1); assert.deepEqual(simpanan[0]!.baris.map((b) => b.alamat), [A(3)]);
    assert.equal(r.keadaan.hutang.length, 0); assert.equal(r.keadaan.penunjuk, 1200); assert.equal(r.laporan.hutangBeres, 1);
  });
  await uji("A1b hutang gagal lagi: coba naik 0→1→2, pada percobaan ke-3 dibuang & dilog", async () => {
    let k = keadaanAwal(600, [{ alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }]);
    let logTerakhir: string[] = [];
    for (let tickKe = 1; tickKe <= 3; tickKe++) {
      const { ambil } = pengambil((al, dari) => (dari === 1 ? new Set(al) : new Set()));
      const { deps, log } = depsUji({ ambil });
      const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 601 + 600 * (tickKe - 1), b: 1200 + 600 * (tickKe - 1) }], kini: 1200 + 600 * (tickKe - 1), perMenit: 600, blokTertua: -1e9, keadaan: k, deps });
      k = r.keadaan; logTerakhir = log;
      if (tickKe < 3) { assert.equal(k.hutang.length, 1, `tick ${tickKe}`); assert.equal(k.hutang[0]!.coba, tickKe); assert.equal(r.laporan.hutangDibuang, 0); }
      else { assert.equal(k.hutang.length, 0); assert.equal(r.laporan.hutangDibuang, 1); }
    }
    assert.ok(logTerakhir.some((m) => /gagal 3×.*dibuang/.test(m)), logTerakhir.join(" | "));
  });
  await uji("A1b hutang: alamat yang keluar daftar atau jendela lebih tua dari batas kejar dibuang tanpa RPC", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [], kini: 5000, perMenit: 600, blokTertua: 3000, keadaan: keadaanAwal(4999, [{ alamat: [A(9)], dari: 4000, sampai: 4600, coba: 1 }, { alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }]), deps });
    assert.equal(panggilan.length, 0); assert.equal(r.keadaan.hutang.length, 0); assert.equal(r.laporan.hutangDibuang, 2);
    assert.equal(simpanan.length, 1); assert.equal(simpanan[0]!.info, null); assert.equal(simpanan[0]!.keadaan.hutang.length, 0);
  });
  await uji("A1b hutang ditunda (bukan dibuang) bila pagu tidak cukup untuk hutang + semua jendela tick ini; jendela hidup tetap jalan", async () => {
    const { ambil, panggilan } = pengambil(() => new Set());
    const { deps } = depsUji({ ambil, pagu: 2, chunk: 3 }); // 1 jendela = 1 RPC; hutang 1 RPC + jendela 2 RPC > 2
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 601, b: 1200 }, { a: 1201, b: 1800 }], kini: 1800, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(600, [{ alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }]), deps });
    assert.equal(panggilan.length, 2); assert.equal(panggilan[0]!.dari, 601);
    assert.equal(r.laporan.hutangDitunda, 1); assert.equal(r.keadaan.hutang.length, 1); assert.equal(r.keadaan.hutang[0]!.coba, 0); assert.equal(r.keadaan.penunjuk, 1800);
  });
  await uji("semua alamat gagal (RPC mati): berhenti, tidak ditulis, penunjuk tetap", async () => {
    const { ambil } = pengambil((al) => new Set(al));
    const { deps, simpanan } = depsUji({ ambil });
    const r = await jalankanJendela({ alamat, alamatT0: new Set(), jendela: [{ a: 1, b: 600 }], kini: 600, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0), deps });
    assert.equal(simpanan.length, 0); assert.equal(r.keadaan.penunjuk, 0); assert.match(r.laporan.terhenti ?? "", /semua alamat gagal/);
  });

  console.log("A4 ts tidak mundur");
  await uji("tsMonoton: taksiran > terakhir dipakai; ≤ terakhir → terakhir + 1 dtk", () => {
    assert.equal(tsMonoton(1000, 500), 1000);
    assert.equal(tsMonoton(500, 500), 1500);
    assert.equal(tsMonoton(100, 500), 1500);
  });
  await uji("jendela kejar (blok jauh di belakang) setelah tsTerakhir maju: ts digeser +1 dtk, tidak mundur, kejar=true", async () => {
    const { ambil } = pengambil(() => new Set());
    const now = 1_800_000_000_000;
    const { deps, simpanan } = depsUji({ ambil, now });
    // hutang lama (blok 1–600, taksiran ~ now − 2 mnt) diulang setelah tsTerakhir = now − 10 dtk
    const tsTerakhir = now - 10_000;
    const r = await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1201, b: 1800 }], kini: 1800, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(1200, [{ alamat: [A(3)], dari: 1, sampai: 600, coba: 0 }], tsTerakhir), deps });
    assert.equal(simpanan[0]!.info!.ts, tsTerakhir + 1000); assert.equal(simpanan[0]!.info!.kejar, true);
    assert.equal(simpanan[1]!.info!.ts, now); assert.equal(simpanan[1]!.info!.kejar, false);
    assert.ok(simpanan[1]!.info!.ts > simpanan[0]!.info!.ts); assert.equal(r.keadaan.tsTerakhir, now);
  });
  await uji("ts dua jendela berurutan dalam satu tick naik monoton (taksiran per blok)", async () => {
    const { ambil } = pengambil(() => new Set());
    const now = 1_800_000_000_000;
    const { deps, simpanan } = depsUji({ ambil, now });
    await jalankanJendela({ alamat, alamatT0: T0, jendela: [{ a: 1, b: 600 }, { a: 601, b: 1200 }], kini: 1200, perMenit: 600, blokTertua: -1e9, keadaan: keadaanAwal(0, [], now - 120_000), deps });
    assert.equal(simpanan[0]!.info!.ts, now - 60_000); assert.equal(simpanan[1]!.info!.ts, now);
  });

  console.log("A2 langkahChunk (kv hanya bila 2× berturut; pulih tiap 60 tick)");
  await uji("penolakan sekali → tidak tulis kv; kedua kali berturut → tulis chunk kecil; tick bersih mereset", () => {
    const k = { tolak: 0, bebas: 0 };
    assert.equal(langkahChunk(k, 1, 12, 25), null);
    assert.equal(langkahChunk(k, 1, 12, 25), 12);
    assert.equal(langkahChunk(k, 0, 12, 25), null); assert.equal(k.tolak, 0); assert.equal(k.bebas, 1);
    assert.equal(langkahChunk(k, 1, 12, 25), null); // hitungan mulai lagi dari 1
  });
  await uji("dua penolakan dalam satu tick (25→12→6) → langsung tulis", () => {
    assert.equal(langkahChunk({ tolak: 0, bebas: 0 }, 2, 6, 25), 6);
  });
  await uji(`pemulihan: ${TICK_PULIH_CHUNK} tick tanpa penolakan → chunk ×2 dibatasi cfg; sudah = cfg → tidak ada`, () => {
    const k = { tolak: 0, bebas: 0 };
    for (let i = 1; i < TICK_PULIH_CHUNK; i++) assert.equal(langkahChunk(k, 0, 6, 25), null, `tick ${i}`);
    assert.equal(langkahChunk(k, 0, 6, 25), 12); assert.equal(k.bebas, 0);
    for (let i = 1; i < TICK_PULIH_CHUNK; i++) langkahChunk(k, 0, 12, 25);
    assert.equal(langkahChunk(k, 0, 12, 25), 24);
    for (let i = 1; i <= TICK_PULIH_CHUNK; i++) { const r = langkahChunk(k, 0, 24, 25); if (i === TICK_PULIH_CHUNK) assert.equal(r, 25); }
    for (let i = 1; i <= TICK_PULIH_CHUNK; i++) assert.equal(langkahChunk(k, 0, 25, 25), null);
  });

  console.log(`\n${lulus} lulus, ${gagal} gagal`);
  process.exit(gagal ? 1 : 0);
})().catch((err) => { console.error("GAGAL:", String(err)); process.exit(1); });

function hitung() { return hitungBaru(); }
