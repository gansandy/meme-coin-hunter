// Uji LAG EVENT LOOP (4 Okt 2026): npx tsx src2/alat/uji-lag-event-loop.ts
// DB in-memory + migrasi asli (jalankanMigrasiKe), tanpa jaringan, tanpa DB produksi.
//
// Latar: server 1 core, better-sqlite3 sinkron. Log produksi "Lag event loop 10–26 dtk" tiap 5 mnt dan 42–53 dtk sesudah
// restart berasal dari kueri yang memindai tabel besar dan dari loop besar tanpa jeda. Uji ini mengunci perbaikannya:
//   1. kueri yang dulu PINDAI PENUH kini memakai indeks — dibuktikan lewat EXPLAIN QUERY PLAN atas SQL yang BENAR-BENAR
//      dijalankan modul (prepare direkam), bukan salinan teks;
//   2. setiap penulisan ulang memberi HASIL SAMA dengan kueri/algoritma lama (acuan disimpan di berkas ini);
//   3. pembaca bertahap (pemimpin, rapor KOL, pemenang lama) membaca baris yang sama persis dengan SELECT tunggal lama.
import Database from "better-sqlite3";
import { loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, rentangAwalan } from "../db/database.js";
import { SQL_TOKEN_TANPA_CHAIN, ambilPesanBaru, nilaiCallerTick } from "../belajar/pembacaAlpha.js";
import { beliDariSumber } from "../belajar/bukuPraPump.js";
import { SQL_CALL_PRA_PUMP } from "../belajar/bukuCallWallet.js";
import { SQL_TOP_TIER_BARU } from "../belajar/topTier.js";
import { kandidatPenilaian } from "../belajar/bukuCall.js";
import { daftarAnggota } from "../belajar/klanElit.js";
import { bacaTapeBertahap, observasi, observasiBertahap, type BarisTape } from "../belajar/pemimpin.js";
import { hitungRaporKol } from "../belajar/kolRapor.js";
import { pilihTokenPemenang, pilihTokenPemenangBertahap } from "../belajar/pemenangLama.js";
import { kunciCa } from "../pipa/identitas.js";
import { buatNapas } from "../util/napas.js";

loadConfig();
let gagal = 0, lulus = 0;
const cek = (n: string, ok: boolean, info?: unknown): void => { if (ok) lulus++; else gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok || info === undefined ? "" : ` — ${JSON.stringify(info).slice(0, 400)}`}`); };
const sama = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);

const rencana = (sql: string): string => {
  const n = sql.split("?").length - 1;
  return (d.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...Array<number>(n).fill(1)) as Array<{ detail: string }>).map((r) => r.detail).join(" | ");
};
/** Rekam semua SQL yang di-prepare selama fn berjalan (sinkron/asinkron). */
async function rekam<T>(fn: () => T | Promise<T>): Promise<{ hasil: T; sql: string[] }> {
  const asli = d.prepare;
  const sql: string[] = [];
  (d as unknown as { prepare: (s: string) => unknown }).prepare = (s: string) => { sql.push(s); return asli.call(d, s); };
  try { return { hasil: await fn(), sql }; } finally { (d as unknown as { prepare: unknown }).prepare = asli; }
}

const H = 3_600_000, NOW = Date.now();
let benihK = 11;
const acakK = (): number => { benihK = (benihK * 1_103_515_245 + 12_345) % 2_147_483_648; return benihK / 2_147_483_648; };

async function main(): Promise<void> {
  // ------------------------------------------------------------------ 1. tokens tanpa chain (pembaca alpha)
  console.log("\n== 1. tokens tanpa petunjuk chain: indeks (chain, lower(address)), hasil sama ==");
  const insTok = d.prepare("INSERT INTO tokens (chain, address, symbol, name, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?, ?)");
  insTok.run("solana", "AbcPumpXyz111", "ABC", "ABC", NOW - 9 * H, NOW);
  insTok.run("bsc", "0xAAAAaaaa000000000000000000000000000000aa", "DUA", "DUA", NOW - 9 * H, NOW);
  insTok.run("base", "0xaaaaaaaa000000000000000000000000000000aa", "DUA", "DUA", NOW - 9 * H, NOW);
  insTok.run("robinhood", "0xaaaaaaaa000000000000000000000000000000AA", "DUA", "DUA", NOW - 9 * H, NOW);
  insTok.run("arc", "0xbbbb000000000000000000000000000000000001", "ARC", "ARC", NOW - 9 * H, NOW);
  const lama = d.prepare("SELECT id, chain FROM tokens WHERE lower(address) = lower(?) ORDER BY id ASC LIMIT 2");
  const baru = d.prepare(SQL_TOKEN_TANPA_CHAIN);
  for (const a of ["abcpumpxyz111", "AbcPumpXyz111", "0XAAAAAAAA000000000000000000000000000000AA", "0xbbbb000000000000000000000000000000000001", "tidakada"]) {
    cek(`hasil sama dengan kueri lama untuk ${a.slice(0, 12)}…`, sama(baru.all(a), lama.all(a)), { baru: baru.all(a), lama: lama.all(a) });
  }
  const pTok = rencana(SQL_TOKEN_TANPA_CHAIN);
  cek("rencana: idx_tokens_chain_lower_address, bukan SCAN tokens", /idx_tokens_chain_lower_address/.test(pTok) && !/SCAN tokens\b/.test(pTok), pTok);
  // jalur nyata: caller_ca tanpa chain → nilaiCallerTick → cariTokenId tanpa chain
  d.prepare("INSERT INTO caller_ca (caller, ca, chain, pertama_pada, status) VALUES (?, ?, NULL, ?, 'belum ada')").run("uji", "ABCPUMPXYZ111", NOW - 2 * H);
  const r1 = await rekam(() => nilaiCallerTick(d));
  const st1 = d.prepare("SELECT status, token_id FROM caller_ca WHERE caller = 'uji'").get() as { status: string; token_id: number | null };
  cek("nilaiCallerTick menemukan token tanpa chain (status bukan 'belum ada' lagi)", st1.status !== "belum ada" && st1.token_id !== null, st1);
  const sqlTok = r1.sql.filter((s) => /FROM tokens/.test(s));
  cek("semua SQL tokens yang dijalankan nilaiCallerTick memakai indeks", sqlTok.length > 0 && sqlTok.every((s) => !/SCAN tokens\b/.test(rencana(s))), sqlTok.map(rencana));

  // ------------------------------------------------------------------ 2. kursor pembaca alpha untuk chat sepi
  console.log("\n== 2. kursor chat SEPI maju tanpa pesan (tidak mengulang MAX(id) … LIKE tiap tick) ==");
  const insDm = d.prepare("INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)");
  insDm.run(NOW - 30 * H, "sepi/sepi", "-9", 1, "pesan lama sekali", "[]");
  for (let i = 0; i < 5; i++) insDm.run(NOW - H + i, "ramai/ramai", "-8", 10 + i, `ramai ${i}`, "[]");
  const maxId = (): number => (d.prepare("SELECT MAX(id) m FROM dm_pantau").get() as { m: number }).m;
  const kursor = (c: string): string | undefined => (d.prepare("SELECT value FROM kv WHERE key = ?").get(`pembaca_alpha_kursor_${c}`) as { value: string } | undefined)?.value;
  cek("chat sepi: tidak ada pesan baru", ambilPesanBaru(d, "sepi", 40, 6).length === 0);
  cek("…tetapi kursor kini tersimpan = MAX(id) dm_pantau", kursor("sepi") === String(maxId()), { kursor: kursor("sepi"), maks: maxId() });
  const r2 = await rekam(() => ambilPesanBaru(d, "sepi", 40, 6));
  cek("tick berikutnya TIDAK menjalankan MAX(id) … dari LIKE lagi", r2.hasil.length === 0 && !r2.sql.some((s) => /MAX\(id\), 0\) AS id FROM dm_pantau WHERE dari LIKE/.test(s)), r2.sql);
  insDm.run(NOW, "sepi/sepi", "-9", 2, "   ", "[]");
  cek("baris berteks kosong tetap dibuang, kursor maju melewatinya", ambilPesanBaru(d, "sepi", 40, 6).length === 0 && kursor("sepi") === String(maxId()));
  insDm.run(NOW, "sepi/sepi", "-9", 3, "call baru $ABC", "[]");
  const baruSepi = ambilPesanBaru(d, "sepi", 40, 6);
  cek("pesan baru sesudah kursor maju TIDAK hilang", baruSepi.length === 1 && baruSepi[0]!.teks === "call baru $ABC", baruSepi);
  cek("chat ramai tanpa kursor tetap membaca pesan dalam jendela mundur", ambilPesanBaru(d, "ramai", 40, 6).length === 5);

  // ------------------------------------------------------------------ 3. wb_tape per wallet (pra-pump)
  console.log("\n== 3. wb_tape per wallet: idx_wb_tape_wallet, bukan pindai tape satu chain ==");
  const insWb = d.prepare("INSERT INTO wb_tape (id_sumber, ts_ms, chain, sumber, wallet, side, token_address, diterima_pada) VALUES (?, ?, ?, 'uji', ?, ?, ?, ?)");
  let idw = 0;
  for (let i = 0; i < 40; i++) insWb.run(`w${idw++}`, NOW - i * 60_000, "bsc", i % 3 === 0 ? "0xdompet" : `0xlain${i}`, i % 4 === 0 ? "SELL" : "BUY", `0xtok${i % 5}`, NOW);
  const r3 = await rekam(() => beliDariSumber(d, "bsc", "0xdompet", null, NOW - 24 * H));
  const sqlWb = r3.sql.filter((s) => /FROM wb_tape/.test(s));
  cek("SQL wb_tape beliDariSumber memakai idx_wb_tape_wallet", sqlWb.length === 1 && /idx_wb_tape_wallet\b/.test(rencana(sqlWb[0]!)) && !/idx_wb_tape_token/.test(rencana(sqlWb[0]!)), sqlWb.map(rencana));
  const acuanWb = d.prepare("SELECT token_address ca, MIN(ts_ms) t FROM wb_tape NOT INDEXED WHERE chain = 'bsc' AND wallet = '0xdompet' AND ts_ms >= ? AND side = 'BUY' AND token_address IS NOT NULL GROUP BY token_address").all(NOW - 24 * H) as Array<{ ca: string; t: number }>;
  const dariWb = r3.hasil.filter((b) => b.sumber === "wb_tape").map((b) => ({ ca: b.ca, t: b.t })).sort((a, b) => a.ca.localeCompare(b.ca));
  cek("hasil wb_tape sama dengan pemindaian penuh", sama(dariWb, acuanWb.map((r) => ({ ca: r.ca, t: r.t })).sort((a, b) => a.ca.localeCompare(b.ca))), { dariWb, acuanWb });

  // ------------------------------------------------------------------ 4. indeks & rentang kunci
  console.log("\n== 4. riset_np (migrasi 172), kv rentang, sumber_china, top tier ==");
  const pRiset = rencana("SELECT count(*) n FROM riset_np WHERE mek = 'masuk' AND pertama_pada > ?"); // = risetNp.ts mekJamIni
  cek("riset_np mek='masuk' memakai idx_riset_np_mek_pertama (parsial)", /idx_riset_np_mek_pertama/.test(pRiset), pRiset);
  const insRn = d.prepare("INSERT INTO riset_np (ca, pertama_pada, gerbang_lolos, status, mek) VALUES (?, ?, 1, 'baru', ?)");
  insRn.run("rn1", NOW - 10 * 60_000, "masuk"); insRn.run("rn2", NOW - 2 * H, "masuk"); insRn.run("rn3", NOW - 5 * 60_000, null); insRn.run("rn4", NOW - 60_000, "rekening");
  cek("hitungan riset_np tetap benar lewat indeks parsial", (d.prepare("SELECT count(*) n FROM riset_np WHERE mek = 'masuk' AND pertama_pada > ?").get(NOW - H) as { n: number }).n === 1);

  cek("rentangAwalan('runner_') = ['runner_', 'runner`']", sama(rentangAwalan("runner_"), ["runner_", "runner`"]));
  const insKv = d.prepare("INSERT INTO kv (key, value) VALUES (?, ?)");
  for (const k of ["runner_1", "runner_22", "runner_alert_3", "runner_terbukti_4", "runnes_9", "runne", "call_smart_7", "call_smart_8", "call_smarter", "a_runner_1"]) insKv.run(k, "{}");
  const qRunner = "SELECT key FROM kv WHERE key >= ? AND key < ? AND key NOT LIKE 'runner_alert_%' AND key NOT LIKE 'runner_terbukti_%'"; // = pengamatan.ts refreshPanasTick
  const viaRentang = (d.prepare(qRunner).all(...rentangAwalan("runner_")) as Array<{ key: string }>).map((r) => r.key);
  const viaLike = (d.prepare("SELECT key FROM kv WHERE key LIKE 'runner_%' AND key NOT LIKE 'runner_alert_%' AND key NOT LIKE 'runner_terbukti_%' ORDER BY key").all() as Array<{ key: string }>).map((r) => r.key);
  cek("kv runner_: rentang = LIKE untuk kunci berawalan harfiah", sama(viaRentang, viaLike), { viaRentang, viaLike });
  const callSmart = (d.prepare("SELECT key FROM kv WHERE key >= ? AND key < ?").all(...rentangAwalan("call_smart_")) as Array<{ key: string }>).map((r) => r.key);
  cek("kv call_smart_: rentang tepat (call_smarter tidak ikut)", sama(callSmart, ["call_smart_7", "call_smart_8"]), callSmart);
  const pKv = rencana(qRunner);
  cek("kv rentang = SEARCH memakai primary key, bukan SCAN kv", /SEARCH kv/.test(pKv) && !/SCAN kv/.test(pKv), pKv);

  const insSc = d.prepare("INSERT INTO sumber_china (sumber, jenis, chain, handle, kunci, json_mentah, pada, dicatat) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)");
  insSc.run("985monitor", "alliance", "anggota1", "k1", JSON.stringify({ aliansi: "Klan Uji", aliansiPnl: 9 }), NOW, NOW);
  insSc.run("985monitor", "alliance", "anggota2", "k2", JSON.stringify({ aliansi: "Klan Uji", aliansiPnl: 9 }), NOW, NOW);
  insSc.run("985monitor", "leaderboard", "bukan", "k3", JSON.stringify({ aliansi: "Klan Uji" }), NOW, NOW);
  const r4 = await rekam(() => daftarAnggota());
  const sqlSc = r4.sql.filter((s) => /FROM sumber_china/.test(s));
  cek("daftarAnggota: SQL sumber_china memakai idx_sumber_china_jenis", sqlSc.length === 1 && /idx_sumber_china_jenis/.test(rencana(sqlSc[0]!)) && !/SCAN sumber_china/.test(rencana(sqlSc[0]!)), sqlSc.map(rencana));
  cek("daftarAnggota tetap membaca anggota aliansi", r4.hasil.anggota.has("anggota1") && r4.hasil.anggota.has("anggota2") && !r4.hasil.anggota.has("bukan"), [...r4.hasil.anggota]);

  const pTop = rencana(SQL_TOP_TIER_BARU);
  cek("top tier: kursor id memakai rowid, bukan idx_buku_call_sumber", /INTEGER PRIMARY KEY/.test(pTop) && !/idx_buku_call_sumber/.test(pTop), pTop);

  // ------------------------------------------------------------------ 5. buku-call-wallet pra-pump (CTE)
  console.log("\n== 5. kandidat pra-pump: CTE termaterialisasi = NOT EXISTS lama ==");
  const insBc = d.prepare("INSERT INTO buku_call (sumber, msg_id, caller, jenis_caller, aksi, chain, ca, pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const insH = d.prepare("INSERT INTO buku_call_hasil (call_id, dinilai_pada, cakupan, harga_call, puncak_24j, puncak_72j, puncak_7h, ts_mulai_pump) VALUES (?, ?, 'lengkap', ?, ?, ?, ?, ?)");
  const insCek = d.prepare("INSERT INTO buku_call_wallet_cek (call_id, peran, dicek_pada, n_trader, n_cocok) VALUES (?, ?, ?, 0, 0)");
  let msg = 1000;
  const idCall: number[] = [];
  for (let i = 0; i < 60; i++) {
    const chain = i % 2 ? "solana" : "robinhood";
    const ca = chain === "robinhood" ? `0xca${i % 17}` : `CaSol${i % 13}`;
    const id = Number(insBc.run(i % 5 ? "degentape" : "copyfomo", msg++, `kol${i % 7}`, "kol_teks", i % 9 ? "buy" : "sell", chain, ca, NOW - (60 - i) * 4 * H).lastInsertRowid);
    idCall.push(id);
    insH.run(id, NOW, 1 + (i % 3), 1 + (i % 11), 2 + (i % 4), i % 6 ? 6 : null, i % 3 ? NOW - (60 - i) * 4 * H + H : null);
  }
  for (const k of [0, 5, 9, 14, 33]) insCek.run(idCall[k]!, "pra_pump", NOW);
  insCek.run(idCall[2]!, "pra_call", NOW);
  const SQL_PUMP_LAMA = `SELECT bc.id, bc.caller, bc.chain, bc.ca, h.ts_mulai_pump pump, MIN(bc.pada) p0 FROM buku_call_hasil h CROSS JOIN buku_call bc ON bc.id = h.call_id
     WHERE h.ts_mulai_pump IS NOT NULL AND bc.chain IS NOT NULL AND h.ts_mulai_pump <= ?
       AND NOT EXISTS (SELECT 1 FROM buku_call_wallet_cek c JOIN buku_call b2 ON b2.id = c.call_id
                       WHERE c.peran = 'pra_pump' AND b2.chain = bc.chain AND b2.ca = bc.ca)
     GROUP BY bc.chain, bc.ca ORDER BY pump DESC LIMIT 30`;
  const pumpBaru = d.prepare(SQL_CALL_PRA_PUMP).all(NOW - 30 * 60_000), pumpLama = d.prepare(SQL_PUMP_LAMA).all(NOW - 30 * 60_000);
  cek("hasil SQL_CALL_PRA_PUMP identik dengan kueri lama", pumpBaru.length > 0 && sama(pumpBaru, pumpLama), { baru: pumpBaru.length, lama: pumpLama.length });
  const pPump = rencana(SQL_CALL_PRA_PUMP);
  cek("rencana: CTE dimaterialisasi sekali, tidak menelusuri buku_call per CA di subkueri", /MATERIALIZE sudah/.test(pPump) && !/idx_buku_call_ca \(ca=\?\)/.test(pPump), pPump);

  // ------------------------------------------------------------------ 6. pemenang lama per hari
  console.log("\n== 6. pemenang lama: GROUP BY per potongan hari = GROUP BY tunggal lama ==");
  const cfgP = { kelipatanMin: 2, hariMundur: 14 };
  const sejakP = NOW - cfgP.hariMundur * 86_400_000;
  const SQL_PEMENANG_LAMA = `SELECT bc.chain, bc.ca, MIN(bc.pada) pada, h.harga_call,
            MAX(COALESCE(h.puncak_24j, 0), COALESCE(h.puncak_72j, 0), COALESCE(h.puncak_7h, 0)) k
     FROM buku_call bc JOIN buku_call_hasil h ON h.call_id = bc.id
     WHERE bc.pada >= ? AND bc.chain IN ('solana','robinhood') AND bc.aksi <> 'sell' AND h.harga_call > 0
     GROUP BY bc.chain, bc.ca`;
  // CA robinhood beda huruf besar/kecil (kunciCa menyatukannya: yang PERTAMA menurut urutan GROUP BY menang)
  const idA = Number(insBc.run("copyfomo", msg++, "kolx", "kol_teks", "buy", "robinhood", "0xCA3", NOW - 3 * 86_400_000).lastInsertRowid);
  insH.run(idA, NOW, 1, 9, 9, 9, null);
  const acuanP: unknown[] = [];
  const dilihat = new Set<string>();
  for (const r of d.prepare(SQL_PEMENANG_LAMA).all(sejakP) as Array<{ chain: string; ca: string; pada: number; harga_call: number; k: number }>) {
    const ca = kunciCa(r.chain, r.ca), key = `${r.chain}|${ca}`;
    if (dilihat.has(key)) continue;
    dilihat.add(key);
    if (r.k >= cfgP.kelipatanMin) acuanP.push({ chain: r.chain, ca, kelipatan: r.k, pertamaPada: r.pada, hargaAcuan: r.harga_call, sumber: "buku_call" });
  }
  const pSync = pilihTokenPemenang(NOW, cfgP);
  const pAsync = await pilihTokenPemenangBertahap(NOW, cfgP, buatNapas(0));
  cek("pilihTokenPemenang (per hari) = GROUP BY tunggal lama", acuanP.length > 3 && sama(pSync, acuanP), { n: pSync.length, acuan: acuanP.length });
  cek("versi bertahap (napas di sela hari) = versi sinkron", sama(pAsync, pSync));

  // ------------------------------------------------------------------ 7. rapor KOL per potongan 6 jam
  console.log("\n== 7. rapor KOL: baris dibaca per potongan = SELECT 14 hari lama ==");
  for (let i = 0; i < 80; i++) insBc.run(["copyfomo", "fomoleaderboardfeed", "degentape", "ggxyz"][i % 4]!, msg++, `Kol${i % 6}`, "kol_teks", i % 3 ? "buy" : "sell", i % 7 ? "solana" : null, `CaR${i % 9}`, NOW - i * 5 * H + (i % 2 ? 6 * H : 0));
  insBc.run("copyfomo", msg++, "KolMasaDepan", "kol_teks", "buy", "solana", "CaF", NOW + 2 * H); // pada > now: dulu ikut (tanpa batas atas)
  const sqlRapor = "SELECT id, lower(caller) k, chain, ca, aksi, pada FROM buku_call";
  const dibaca: Array<{ id: number }> = [];
  const asliPrep = d.prepare;
  (d as unknown as { prepare: (s: string) => unknown }).prepare = (s: string) => {
    const st = asliPrep.call(d, s) as unknown as { all: (...a: unknown[]) => unknown[] };
    if (!s.startsWith(sqlRapor)) return st;
    const all = st.all.bind(st);
    return Object.assign(st, { all: (...a: unknown[]) => { const r = all(...a) as Array<{ id: number }>; dibaca.push(...r); return r; } });
  };
  let rapor: Awaited<ReturnType<typeof hitungRaporKol>>;
  try { rapor = await hitungRaporKol(NOW, 14, buatNapas(0)); } finally { (d as unknown as { prepare: unknown }).prepare = asliPrep; }
  const acuanR = (d.prepare(`${sqlRapor}
     WHERE pada >= ? AND aksi IN ('buy','sell') AND chain IS NOT NULL AND sumber IN ('copyfomo','fomoleaderboardfeed','degentape')`).all(NOW - 14 * 86_400_000) as Array<{ id: number }>).map((r) => r.id).sort((a, b) => a - b);
  const idDibaca = dibaca.map((r) => r.id).sort((a, b) => a - b);
  cek("himpunan baris yang dibaca identik (tanpa ganda, termasuk batas potongan & pada > now)", acuanR.length > 20 && sama(idDibaca, acuanR), { dibaca: idDibaca.length, acuan: acuanR.length });
  cek("rapor terisi per KOL (huruf kecil)", Object.keys(rapor).length > 0 && Object.keys(rapor).every((k) => k === k.toLowerCase()), Object.keys(rapor));

  // ------------------------------------------------------------------ 7b. kandidat penilaian buku-call-hasil per potongan 12 jam
  console.log("\n== 7b. kandidat buku-call-hasil: potongan 12 j menurun = kueri 10 hari lama (urutan & LIMIT 500) ==");
  {
    const insK = d.prepare("INSERT INTO buku_call (sumber, msg_id, caller, jenis_caller, aksi, chain, ca, pada, pertama_di_chat) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const insHk = d.prepare("INSERT INTO buku_call_hasil (call_id, dinilai_pada, cakupan) VALUES (?, ?, ?)");
    for (let i = 0; i < 2000; i++) {
      const pada = NOW - Math.floor(acakK() * 11 * 24) * H - (i % 2 ? 0 : 30 * 60_000); // ±11 hari, banyak pada KEMBAR
      const id = Number(insK.run("uji7b", 50_000 + i, `c${i % 37}`, ["kol_teks", "manusia", "bot", "wallet"][i % 4]!, i % 5 ? "buy" : "call", i % 13 ? "solana" : null, `K${i % 211}`, pada, i % 3 === 0 ? 1 : 0).lastInsertRowid);
      if (i % 4 === 1) insHk.run(id, pada + (i % 8) * H, i % 8 === 1 ? "lengkap" : "sebagian");
    }
    const SQL_KAND_LAMA = (lewat: (j: number) => string) => `SELECT bc.id, bc.chain, bc.ca, bc.pada FROM buku_call bc
       LEFT JOIN buku_call_hasil h ON h.call_id = bc.id
       WHERE (bc.pertama_di_chat = 1
              OR (bc.aksi = 'buy' AND NOT EXISTS (SELECT 1 FROM buku_call b0 WHERE b0.ca = bc.ca AND b0.caller = bc.caller AND b0.aksi = 'buy' AND b0.pada < bc.pada)))
         AND bc.pada >= @batasBawah AND bc.pada <= @batasNilai AND bc.chain IS NOT NULL
         AND bc.jenis_caller IN ('kol_teks', 'manusia', 'bot')
         AND (h.call_id IS NULL OR (h.cakupan != 'lengkap' AND (${lewat(6)} OR ${lewat(24)} OR ${lewat(72)} OR ${lewat(168)})))
       ORDER BY (bc.jenis_caller != 'wallet') DESC, (bc.pada >= @batasPerbarui) DESC, bc.pada DESC LIMIT 500`;
    const lw = (jam: number) => `(h.dinilai_pada - bc.pada < ${jam * H} AND @now - bc.pada >= ${jam * H})`;
    const opt = { nilaiSetelahJam: 1, perbaruiSetelahJam: 72 };
    const lamaK = d.prepare(SQL_KAND_LAMA(lw)).all({ now: NOW, batasNilai: NOW - H, batasPerbarui: NOW - 72 * H, batasBawah: NOW - 10 * 86_400_000 }) as Array<{ id: number; pada: number }>;
    const baruK = await kandidatPenilaian(d, NOW, opt, buatNapas(0));
    // pada kembar: urutan di antara baris ber-pada sama tidak ditentukan oleh ORDER BY lama → banding (pada, himpunan id per pada)
    const kelompok = (xs: Array<{ id: number; pada: number }>) => xs.map((x) => `${x.pada}:${x.id}`).sort();
    cek("kandidat: 500 baris, urutan pada menurun identik, himpunan identik", lamaK.length === 500 && baruK.length === 500
      && sama(lamaK.map((x) => x.pada), baruK.map((x) => x.pada)) && sama(kelompok(lamaK), kelompok(baruK)), { lama: lamaK.length, baru: baruK.length });
    const sedikit = await kandidatPenilaian(d, NOW, { nilaiSetelahJam: 230, perbaruiSetelahJam: 72 }, buatNapas(0));
    const sedikitLama = d.prepare(SQL_KAND_LAMA(lw)).all({ now: NOW, batasNilai: NOW - 230 * H, batasPerbarui: NOW - 72 * H, batasBawah: NOW - 10 * 86_400_000 }) as Array<{ id: number; pada: number }>;
    cek("kandidat (< 500, potongan terakhir di batas bawah 10 hari) identik", sama(kelompok(sedikit), kelompok(sedikitLama)) && sama(sedikit.map((x) => x.pada), sedikitLama.map((x) => x.pada)), { baru: sedikit.length, lama: sedikitLama.length });
  }

  // ------------------------------------------------------------------ 8. pemimpin: observasi O(n) = rumus lama, tape bertahap = SELECT lama
  console.log("\n== 8. pemimpin: observasi baru = rumus lama (acak), tape bertahap = SELECT tunggal ==");
  function observasiAcuan(rows: BarisTape[], nowMs: number) { // salinan PERSIS observasi() sebelum 4 Okt 2026
    const perToken = new Map<string, BarisTape[]>();
    for (const x of rows) { if (!x.token || !x.w) continue; const k = `${x.chain}|${x.token}`; (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(x); }
    const out: Array<{ w: string; h: string | null; chain: string; t: number; mc: number; peringkat: number; pengikut: number; puncakX: number }> = [];
    for (const arr of perToken.values()) {
      arr.sort((a, b) => a.ts - b.ts);
      const pertama = new Map<string, BarisTape>();
      for (const x of arr) if (x.s === "buy" && !pertama.has(x.w)) pertama.set(x.w, x);
      const urut = [...pertama.values()];
      for (let i = 0; i < urut.length; i++) {
        const b = urut[i]!; if (!b.m || nowMs - b.ts < 6 * H) continue;
        const batas = b.ts + 24 * H;
        const pengikut = urut.filter((o) => o.ts > b.ts && o.ts <= batas).length;
        let maks = b.m; for (const x of arr) if (x.ts > b.ts && x.ts <= batas && x.m) maks = Math.max(maks, x.m);
        out.push({ w: b.w, h: b.h, chain: b.chain, t: b.ts, mc: b.m, peringkat: i + 1, pengikut, puncakX: maks / b.m });
      }
    }
    return out;
  }
  let benih = 7;
  const acak = (): number => { benih = (benih * 1_103_515_245 + 12_345) % 2_147_483_648; return benih / 2_147_483_648; };
  let semuaSama = true, nObs = 0;
  for (let putaran = 0; putaran < 30; putaran++) {
    const rows: BarisTape[] = [];
    const n = 50 + Math.floor(acak() * 600);
    for (let i = 0; i < n; i++) {
      // ts kasar (kelipatan 30 mnt) supaya banyak ts KEMBAR dan baris tepat di batas 24 j
      const ts = NOW - Math.floor(acak() * 5 * 48) * 30 * 60_000;
      const m = acak() < 0.15 ? null : acak() < 0.05 ? 0 : Math.round(acak() * 1e6);
      rows.push({ ts, chain: acak() < 0.5 ? "solana" : "bsc", token: `T${Math.floor(acak() * 6)}`, w: `W${Math.floor(acak() * 40)}`, h: acak() < 0.5 ? null : "h", s: acak() < 0.7 ? "buy" : "sell", u: 1, m });
    }
    const a = observasiAcuan(rows.map((r) => ({ ...r })), NOW), b = observasi(rows.map((r) => ({ ...r })), NOW);
    const c = await observasiBertahap(rows.map((r) => ({ ...r })), NOW, buatNapas(0));
    nObs += a.length;
    if (!sama(a, b) || !sama(b, c)) { semuaSama = false; cek(`observasi putaran ${putaran}`, false, { a: a.slice(0, 3), b: b.slice(0, 3), c: c.slice(0, 3) }); break; }
  }
  cek("observasi() O(n) & observasiBertahap() identik dengan rumus lama di 30 data acak (ts kembar, MC null/0, batas 24 j & 6 j)", semuaSama && nObs > 500, { nObs });

  const insDt = d.prepare("INSERT INTO dt_tape (id, chain, ts, kind, token, wallet_chain, handle, side, usd, mcap, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const jendela = NOW - 5 * 86_400_000;
  let idDt = 500_000;
  for (let i = 0; i < 400; i++) {
    const ts = jendela - 3 * H + Math.floor(acak() * 130) * H;   // termasuk sebelum jendela, tepat di batas potongan, dan masa depan
    insDt.run(idDt - (i % 2 ? 0 : 1_000 + i * 2), acak() < 0.5 ? "solana" : "bsc", ts, acak() < 0.9 ? "swap" : "airdrop", `T${i % 7}`, `W${i % 11}`, null, i % 3 ? "buy" : "sell", 1, 1000 + i, NOW);
    idDt++;
  }
  const tapeLama = d.prepare("SELECT ts, chain, token, wallet_chain w, handle h, side s, usd u, mcap m FROM dt_tape WHERE kind = 'swap' AND ts >= ? ORDER BY ts").all(jendela);
  const tapeBaru = await bacaTapeBertahap(jendela, NOW, buatNapas(0), H);
  cek("bacaTapeBertahap = SELECT tunggal lama (isi DAN urutan, termasuk ts kembar & ts > now)", tapeLama.length > 100 && sama(tapeBaru, tapeLama), { baru: tapeBaru.length, lama: tapeLama.length });

  console.log(`\n${gagal === 0 ? "✅" : "❌"} lulus ${lulus}, gagal ${gagal}`);
  process.exit(gagal === 0 ? 0 : 1);
}

void main().catch((err) => { console.error(err); process.exit(1); });
