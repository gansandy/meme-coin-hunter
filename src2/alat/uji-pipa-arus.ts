// UJI PIPA — ARUS PENUH GeckoTerminal (PIPA-RS-1). SQLite in-memory, respons TIRUAN, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-arus.ts            (tambah --nyata untuk SATU panggilan Gecko sungguhan dari laptop)
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { periksaPayloadGecko, arusPenuh, bacaTrade, binDariTrade, cakupanJendela, liputan, pangkasTrade, RemPerMenit, simpanTrade, uraiTradeGecko, ambilTradeGecko } from "../pipa/arusPenuh.js";
import { batasBinUtc } from "../keputusan/arusBin.js";
import { kumpulMikro, _kosongkanCacheKumpul, type AlatKumpul } from "../pipa/mikro/kumpul.js";
import { bobotRdSah, nilaiRunnerDetection, tandaiArusParsial } from "../pipa/runnerDetection.js";
import { BOBOT_BAKU, hitungSkorEntry } from "../pipa/skorMasuk.js";
import { dataBagus, KINI } from "./pipa-mikro-sintetis.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000;
const CA = "TokenKitaSo1anaAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"; const SOL = "So11111111111111111111111111111111111111112"; const POOL = "PoolUtama1111111111111111111111111111111111";
const iso = (ms: number): string => new Date(ms).toISOString().replace(".000", "");
let seq = 0;
const tr = (ts: number, beli: boolean, usd: number, wallet: string, o: { tx?: string; id?: string } = {}): unknown => {
  const tx = o.tx ?? `tx${++seq}`;
  return { id: o.id ?? `solana_1_${tx}_${seq}_${ts}`, type: "trade", attributes: { block_timestamp: iso(ts), tx_hash: tx, tx_from_address: wallet, kind: beli ? "sell" : "buy" /* SENGAJA terbalik: token kita = quote pool */, from_token_address: beli ? SOL : CA, to_token_address: beli ? CA : SOL, volume_in_usd: String(usd) } };
};
const db = new Database(":memory:"); jalankanMigrasiKe(db);

console.log("\n1. Parser: arah dari ALAMAT token (bukan `kind`), nominal, wallet, baris cacat");
{
  const p = uraiTradeGecko({ data: [tr(KINI - 5 * MENIT, true, 120.5, "Wa"), tr(KINI - 4 * MENIT, false, 80, "Wb"), { id: "x", attributes: { tx_hash: "t", kind: "buy" } }, { id: "y", attributes: { block_timestamp: iso(KINI), tx_hash: "t2", from_token_address: "Lain", to_token_address: "Lain2", volume_in_usd: "5" } }] }, CA);
  harap(p.length === 3 && p[0]!.arah === 1 && p[1]!.arah === 0 && p[0]!.usd === 120.5 && p[0]!.wallet === "Wa", "beli = to_token adalah CA walau `kind` bilang sell (token kita quote pool); baris tanpa waktu dibuang");
  harap(p[2]!.arah === null, "trade yang tidak menyentuh CA → arah null (tidak ditebak)");
  harap(uraiTradeGecko(null, CA).length === 0 && uraiTradeGecko({ data: "x" }, CA).length === 0, "respons rusak → [] (tidak melempar)");
  const evm = uraiTradeGecko({ data: [{ id: "e", attributes: { block_timestamp: iso(KINI), tx_hash: "0x1", to_token_address: "0xABCDEF0000000000000000000000000000000001", from_token_address: "0xbb", volume_in_usd: "1" } }] }, "0xabcdef0000000000000000000000000000000001");
  harap(evm[0]!.arah === 1, "EVM: perbandingan alamat tidak peka huruf");
}

console.log("\n2. Dedup + akumulasi antar-evaluasi + cakupan jendela");
{
  // panggilan #1: 300 trade hanya meliput 6 menit terakhir (token ramai)
  const t1 = KINI - 60 * MENIT;
  const a = Array.from({ length: 300 }, (_, i) => tr(t1 - 6 * MENIT + i * 1200, i % 3 !== 0, 10, `W${i % 40}`));
  const s1 = simpanTrade(db, "solana", POOL, uraiTradeGecko({ data: a }, CA), t1);
  harap(s1.baru === 300 && !s1.putus && Math.round((s1.liputSampai - s1.liputDari) / MENIT) === 6, "panggilan #1: 300 baru, liputan HANYA 6 menit (bukan 2 jam)");
  const b15 = batasBinUtc(t1, 900_000, 8).tertutup;
  const c1 = cakupanJendela(b15, liputan(db, "solana", POOL));
  harap(c1.binTerliput === 0 && !c1.penuh, `jendela 8×15 m BELUM terliput (${c1.binTerliput}/8) → bin = UNKNOWN, bukan nol`);
  const bin1 = binDariTrade(bacaTrade(db, "solana", POOL, b15[0]!.mulai, t1), b15, liputan(db, "solana", POOL));
  harap(bin1.every((x) => x.beliUsd === null && x.jualUsd === null), "semua bin di luar liputan = null (MISSING ≠ NOL)");
  // panggilan #2 lima menit kemudian: 300 trade, 100 di antaranya tumpang tindih → dedup, liputan MENYAMBUNG
  const t2 = t1 + 5 * MENIT;
  const b = [...a.slice(200), ...Array.from({ length: 200 }, (_, i) => tr(t1 + i * 1400, i % 2 === 0, 20, `V${i % 25}`))];
  const s2 = simpanTrade(db, "solana", POOL, uraiTradeGecko({ data: b }, CA), t2);
  harap(s2.baru === 200 && s2.duplikat === 100 && !s2.putus && s2.liputDari === s1.liputDari, "panggilan #2: 100 duplikat dibuang, liputan menyambung (dari tetap, sampai maju)");
  // panggilan #3 jauh kemudian dan tidak menyambung → PUTUS, liputan mulai ulang
  const t3 = t2 + 40 * MENIT;
  const c = Array.from({ length: 300 }, (_, i) => tr(t3 - 3 * MENIT + i * 600, true, 5, `U${i}`));
  const s3 = simpanTrade(db, "solana", POOL, uraiTradeGecko({ data: c }, CA), t3);
  harap(s3.putus && s3.liputDari > t2, "panggilan #3 tidak menyambung → PUTUS: rentang terliput dimulai ulang (celah tidak dianggap nol)");
  // pool sepi: < 300 baris = seluruh 24 jam terliput → bin kosong = NOL sah
  const P2 = "PoolSepi22222222222222222222222222222222222";
  simpanTrade(db, "solana", P2, uraiTradeGecko({ data: [tr(KINI - 20 * MENIT, true, 50, "Wx"), tr(KINI - 50 * MENIT, false, 30, "Wy")] }, CA), KINI);
  const bb = batasBinUtc(KINI, 900_000, 8).tertutup;
  const bin2 = binDariTrade(bacaTrade(db, "solana", P2, bb[0]!.mulai, KINI), bb, liputan(db, "solana", P2));
  harap(cakupanJendela(bb, liputan(db, "solana", P2)).penuh && bin2.every((x) => x.beliUsd !== null) && bin2.filter((x) => x.beliUsd === 0 && x.jualUsd === 0).length === 6, "pool sepi (< 300 baris): 8/8 bin terliput, 6 bin kosong = 0 (terbukti diliput)");
  harap(bin2.some((x) => x.pembeli.includes("Wx")) && bin2.some((x) => x.penjual.includes("Wy")), "daftar pembeli/penjual per bin dari tx_from_address");
  const n0 = (db.prepare("SELECT COUNT(*) n FROM pipa_trade").get() as { n: number }).n;
  db.prepare("INSERT INTO pipa_trade (chain, pool, id_sumber, ts, diambil) VALUES ('solana', ?, 'tua', ?, ?)").run(P2, KINI - 49 * 3600e3, KINI);
  harap(pangkasTrade(db, KINI) === 1 && (db.prepare("SELECT COUNT(*) n FROM pipa_trade").get() as { n: number }).n === n0, "retensi 48 jam: baris tua dipangkas, sisanya utuh");
}

console.log("\n2b. Koreksi PM: payload gagal/kosong ≠ liputan 24 jam ≠ arus nol; dua trade satu tx; alamat hilang; migrasi pool");
{
  const PK = "PoolKosong7777777777777777777777777777777777"; let n = 0;
  for (const resp of [{ data: [] }, { data: "rusak" }, null, { errors: [{ status: "404" }] }, { data: [{ id: "z", attributes: { tx_hash: "t" } }] }]) {
    const r = await arusPenuh(db, { chain: "solana", ca: CA, pool: PK }, KINI, { ambil: async () => { n++; return resp; }, rem: new RemPerMenit(99) });
    if (r !== null || liputan(db, "solana", PK) !== null) n = -99;
  }
  harap(n === 5, "payload kosong / bukan daftar / null / 404 / semua baris tak terurai → DITOLAK: tanpa liputan, tanpa bin nol (hasil null)");
  const salah = periksaPayloadGecko({ data: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, attributes: { block_timestamp: iso(KINI - i * MENIT), tx_hash: `s${i}`, from_token_address: "TokenLain", to_token_address: SOL, volume_in_usd: "9" } })) }, CA);
  harap(!salah.sah && /migrasi/.test(salah.alasan ?? ""), `pool yang tidak memuat CA (pool lama sesudah migrasi) → ${salah.alasan}`);
  const PT = "PoolTerbuang8888888888888888888888888888888";
  simpanTrade(db, "solana", PT, uraiTradeGecko({ data: [tr(KINI - 10 * MENIT, true, 50, "Wq")] }, CA), KINI, 2, 1);
  harap(Math.round((KINI - liputan(db, "solana", PT)!.dari) / MENIT) === 10, "ada baris terbuang → TIDAK mengklaim 24 jam; liputan hanya sejak trade tertua yang terbaca (10 mnt)");
  const dua = uraiTradeGecko({ data: [tr(KINI - 3 * MENIT, true, 10, "Wd", { tx: "txSAMA", id: "g_a" }), tr(KINI - 3 * MENIT, false, 7, "Wd", { tx: "txSAMA", id: "g_b" }), { id: "g_c", attributes: { block_timestamp: iso(KINI - 2 * MENIT), tx_hash: "txTanpaAlamat", from_token_address: SOL, to_token_address: CA, volume_in_usd: "3" } }] }, CA);
  const PD = "PoolDuaTx99999999999999999999999999999999999"; const sd = simpanTrade(db, "solana", PD, dua, KINI);
  const bd = binDariTrade(bacaTrade(db, "solana", PD, KINI - 15 * MENIT, KINI), batasBinUtc(KINI, 900_000, 1).tertutup, liputan(db, "solana", PD));
  harap(sd.baru === 3 && dua[0]!.idx === 0 && dua[1]!.idx === 1 && bd[0]!.nBeli === 2 && bd[0]!.nJual === 1 && bd[0]!.beliUsd === 13, "DUA trade dalam SATU tx keduanya tersimpan (idx 0/1), tidak saling menimpa");
  harap(dua[2]!.wallet === null && bd[0]!.nTanpaWallet === 1 && bd[0]!.pembeli.length === 1, "tx_from_address hilang → wallet null → nTanpaWallet (tidak dikarang jadi pembeli baru)");
  harap(bacaTrade(db, "solana", PD, 0, KINI + 1).length === 3 && bacaTrade(db, "solana", POOL, 0, KINI + 1).every((r) => r.tx !== "txSAMA"), "migrasi pool: tiap pool punya trade & liputan SENDIRI — tidak tercampur");
}

console.log("\n3. Rem dihormati");
{
  const rem = new RemPerMenit(3); let n = 0; const t = Date.now();
  const hasil = [0, 1, 2, 3, 4].map(() => rem.ambil(t));
  harap(hasil.filter(Boolean).length === 3 && !hasil[3] && rem.ambil(t + 61_000), "rem 3/mnt: panggilan ke-4 & ke-5 DITOLAK; jendela berikutnya boleh lagi");
  const rem1 = new RemPerMenit(1); const P3 = "PoolRem3333333333333333333333333333333333333";
  const ambil = async (): Promise<unknown> => { n++; return { data: [tr(KINI - 10 * MENIT, true, 40, "Wr")] }; };
  const r1 = await arusPenuh(db, { chain: "solana", ca: CA, pool: P3 }, KINI, { ambil, rem: rem1 });
  const r2 = await arusPenuh(db, { chain: "solana", ca: CA, pool: "PoolLain444444444444444444444444444444444444" }, KINI, { ambil, rem: rem1 });
  harap(n === 1 && !!r1 && r1.memanggil && r2 === null, "rem penuh → pool kedua TIDAK dipanggil (null, bukan menunggu/menerobos)");
  const r3 = await arusPenuh(db, { chain: "solana", ca: CA, pool: P3 }, KINI + MENIT, { ambil, rem: new RemPerMenit(9) });
  harap(n === 1 && !!r3 && !r3.memanggil, "data < 4 menit → TIDAK memanggil ulang (hemat kuota)");
  harap((await arusPenuh(db, { chain: "robinhood", ca: "0x1", pool: "0x2" }, KINI, { ambil })) === null && (await arusPenuh(db, { chain: "solana", ca: CA, pool: null }, KINI, { ambil })) === null && n === 1, "chain tak didukung Gecko / pool tak diketahui → null tanpa panggilan");
  const r4 = await arusPenuh(db, { chain: "solana", ca: CA, pool: "PoolGagal55555555555555555555555555555555555" }, KINI, { ambil: async () => { throw new Error("429"); }, rem: new RemPerMenit(9) });
  harap(r4 === null, "Gecko gagal (429) → null + tidak melempar");
}

console.log("\n4. kumpulMikro: urutan sumber on-chain → Gecko → tape parsial; parsial TIDAK memenuhi wajib");
{
  _kosongkanCacheKumpul();
  const tokId = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, pair_address, first_seen_at, last_updated_at) VALUES ('solana', ?, 'KITA', ?, ?, ?)").run(CA, "PoolKumpul666666666666666666666666666666666", KINI, KINI).lastInsertRowid);
  let nGecko = 0;
  const data = Array.from({ length: 120 }, (_, i) => tr(KINI - 118 * MENIT + i * MENIT, i % 2 === 0, 100 + i, `K${i % 30}`));
  const alat: AlatKumpul = { lilin: async () => ({ lilin: [], pasokan: null, liq: null, alasan: "uji" }), semuaPair: async () => null, tradePool: async () => { nGecko++; return { data }; },
    likuiditasPool: async () => [{ pair: "PoolKumpul666666666666666666666666666666666", dex: "raydium", baseToken: CA, quote: "SOL", liqUsd: 42_000, vol1jUsd: 1, jual1j: 1, dibuatPada: null }] };
  const d = await kumpulMikro(db, { chain: "solana", ca: CA, tokenId: tokId }, KINI, alat, { maksPanggilan: 15 });
  harap(nGecko === 1 && /geckoterminal/.test(d.sumberArus ?? "") && d.arusParsial === false && d.arusBerwallet, `Solana tanpa on-chain → sumber = ${d.sumberArus}`);
  harap(d.bin15.filter((x) => x.beliUsd !== null).length === 8 && d.cakupanArus?.penuh === true, "8/8 bin 15 m terukur dari arus penuh");
  harap(d.seri.some((s) => s.liq === 42_000) && d.catatan.some((c) => /reserve pool utama/.test(c)), "likuiditas wajib: token_snapshots kosong → reserve pool utama DexScreener masuk seri");
  harap(d.nPanggilan <= 15 && (d.pembeli?.length ?? 0) >= 30, `anggaran dihormati (${d.nPanggilan} panggilan) · pembeli dari arus: ${d.pembeli?.length}`);
  // tape parsial (wb_tape) tanpa Gecko → arusParsial
  _kosongkanCacheKumpul();
  const CA2 = "TokenTapeSo1anaBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'wb_tape'").get()) {
    const kol = (db.prepare("PRAGMA table_info(wb_tape)").all() as Array<{ name: string; notnull: number; dflt_value: unknown; pk: number }>);
    const wajib = kol.filter((k) => k.notnull && k.dflt_value === null && !k.pk).map((k) => k.name);
    const nilai: Record<string, unknown> = { ts_ms: KINI - 20 * MENIT, side: "BUY", usd: 500, wallet: "Wtape", token_address: CA2, id_sumber: "sig:1", chain: "solana", sumber: "uji", symbol: "T", handle: "h", dicatat: KINI, dilihat: KINI };
    const pakai = [...new Set([...wajib, "ts_ms", "side", "usd", "wallet", "token_address", "id_sumber"])].filter((k) => kol.some((x) => x.name === k));
    db.prepare(`INSERT INTO wb_tape (${pakai.join(",")}) VALUES (${pakai.map(() => "?").join(",")})`).run(...pakai.map((k) => nilai[k] ?? 0));
    const d2 = await kumpulMikro(db, { chain: "solana", ca: CA2, tokenId: null }, KINI, { ...alat, tradePool: async () => { throw new Error("mati"); } }, { maksPanggilan: 15 });
    harap(d2.arusParsial === true && /PARSIAL/.test(d2.sumberArus ?? ""), `Gecko gagal → jatuh ke tape: ${d2.sumberArus}`);
    const h = nilaiRunnerDetection(d2);
    harap(h.skor.aksi === "UNKNOWN" && h.skor.wajibHilang.includes("buySellFlow"), "arus PARSIAL → buySellFlow dianggap TIDAK memenuhi wajib → aksi UNKNOWN");
  } else harap(false, "tabel wb_tape tidak ada di migrasi");
  const bagus = dataBagus("bsc", "0xaaaa000000000000000000000000000000000009");
  const hB = nilaiRunnerDetection(bagus); const hP = nilaiRunnerDetection({ ...bagus, arusParsial: true });
  harap(hB.skor.aksi !== "UNKNOWN" && hP.skor.aksi === "UNKNOWN" && hP.skor.skor === hB.skor.skor, `data sama: penuh → ${hB.skor.aksi}; parsial → UNKNOWN (skor ${hP.skor.skor} tetap dicatat, tidak menjadi aksi)`);
  harap(tandaiArusParsial(hitungSkorEntry("robinhood", {}), true).wajibHilang.includes("volumeTvlEfficiency"), "Robinhood/Arc: komponen arus wajib = volumeTvlEfficiency");
}

console.log("\n5. Pengaman bobot: config ≠ bobot beku PIPA-RD-1 → selisih dilaporkan + bobot BEKU dipakai");
{
  harap(bobotRdSah(BOBOT_BAKU).selisih.length === 0, "config = beku → tanpa selisih");
  const ubah = JSON.parse(JSON.stringify(BOBOT_BAKU)) as Record<string, Record<string, number>>; ubah["solana"]!["buySellFlow"] = 35; delete ubah["bsc"]!["memory"];
  const r = bobotRdSah(ubah);
  harap(r.selisih.length === 2 && r.bobot === BOBOT_BAKU && /solana\.buySellFlow: config 35 ≠ beku 20/.test(r.selisih.join("|")), `selisih: ${r.selisih.join(" · ")}`);
}

if (process.argv.includes("--nyata")) {
  console.log("\n6. SATU panggilan Gecko NYATA (laptop)");
  const pool = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2"; const t0 = Date.now();
  const resp = await ambilTradeGecko("solana", pool); const ms = Date.now() - t0;
  const p = uraiTradeGecko(resp, SOL); const now = Date.now();
  const s = simpanTrade(db, "solana", pool, p, now);
  const b5 = batasBinUtc(now, 300_000, 12).tertutup; const bin = binDariTrade(bacaTrade(db, "solana", pool, b5[0]!.mulai, now), b5, liputan(db, "solana", pool));
  const beli = p.filter((x) => x.arah === 1), jual = p.filter((x) => x.arah === 0);
  console.log(`  pool SOL/USDC ${pool}: ${p.length} trade · ${ms} ms · rentang ${Math.round((Math.max(...p.map((x) => x.ts)) - Math.min(...p.map((x) => x.ts))) / 1000)} dtk · beli ${beli.length} ($${beli.reduce((a, x) => a + (x.usd ?? 0), 0).toFixed(0)}) · jual ${jual.length} ($${jual.reduce((a, x) => a + (x.usd ?? 0), 0).toFixed(0)}) · wallet unik ${new Set(p.map((x) => x.wallet)).size} · tanpa USD ${p.filter((x) => x.usd === null).length}`);
  console.log(`  simpan: baru ${s.baru} · liputan ${Math.round((s.liputSampai - s.liputDari) / 1000)} dtk · bin 5 m terliput ${bin.filter((x) => x.beliUsd !== null).length}/12 (300 trade pool ramai = beberapa menit → akumulasi antar-evaluasi)`);
  harap(p.length > 0 && p.every((x) => x.arah !== null) && s.baru === p.length, "respons nyata terurai: semua trade berarah, tersimpan tanpa duplikat");
}

console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
