// AMBIL SWAP MENTAH ARC (Riset N, 17 Sep 2026) — resolusi ember 5 menit tidak cukup untuk menjawab
// "apakah menjadi pembeli pertama menghasilkan untung", jadi swap per-transaksi dibaca langsung dari rantai.
//
// Yang diambil untuk jendela blok terakhir:
//   • event Initialize V4 (topic 0xdd466e…) → hooks, fee statis, tickSpacing dan sqrtPriceX96 SAAT LAHIR
//     (harga dasar sebelum satu swap pun terjadi — tidak ada di arc_pool);
//   • event Swap V4 (topic 0x40e9ce…) → amount0/1, sqrtPriceX96, liquidity, tick, fee per swap, urut blok + logIndex;
//   • tx.from beberapa swap pertama pool tersibuk (eth_getTransactionByHash, dibatch 30/HTTP) → pembeli unik.
//
// Semua HANYA BACA dari rantai; hasil ditulis ke DB scratchpad (bukan hunter.db). Waktu dihitung dari NOMOR BLOK
// (Arc ±0,5 dtk/blok, diperiksa dengan jangkar eth_getBlockByNumber) supaya tidak bergantung pada perkiraan radar.
//   npx tsx src2/alat/ambil-arc-swap.ts --db <path> [--jam 6] [--ikut 60] [--maksReq 2500] [--maksTx 1400]
import Database from "better-sqlite3";

const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };

const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const T_INIT_V4 = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";
// ModifyLiquidity V4 — topic dipastikan langsung di rantai Arc 17 Sep 2026 (satu-satunya topic PoolManager selain
// Initialize/Swap yang muncul pada pool baru; data 4 word = tickLower, tickUpper, liquidityDelta, salt).
// Dipakai untuk tahu KAPAN likuiditas benar-benar masuk: tanpa ini, skenario "beli di harga lahir" bisa
// mengandaikan membeli ke pool yang saat itu masih kosong.
const T_MODLIQ_V4 = "0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec";
const BLOK_PER_JAM = 7200; // 0,5 dtk/blok
const JEDA_MS = 420;       // jeda serial minimum antar permintaan (batas laju rpc.mainnet.arc.io)

const DB_PATH = argS("db", "");
const JAM = argN("jam", 6);
const IKUT_MENIT = argN("ikut", 60);
const MAKS_REQ = argN("maksReq", 2500);
const MAKS_TX = argN("maksTx", 1400);
if (!DB_PATH) { console.error("wajib --db <path db scratchpad>"); process.exit(1); }

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nReq = 0, terakhir = 0;

async function rpc<T>(method: string, params: unknown[], percobaan = 0): Promise<T> {
  if (nReq >= MAKS_REQ) throw new Error(`jatah permintaan habis (${MAKS_REQ})`);
  const jeda = JEDA_MS - (Date.now() - terakhir);
  if (jeda > 0) await tidur(jeda);
  terakhir = Date.now(); nReq++;
  let j: { result?: T; error?: { message?: string } };
  try {
    const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30_000) });
    j = (await r.json()) as typeof j;
  } catch (err) {
    if (percobaan < 4) { await tidur(1200 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw err;
  }
  if (j.error) {
    const pesan = j.error.message ?? "rpc error";
    if (/rate limit|internal error|timeout|busy|try again/i.test(pesan) && percobaan < 5) { await tidur(1800 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw new Error(pesan);
  }
  return j.result as T;
}

interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string; logIndex: string }
const wordKe = (data: string, i: number) => data.replace(/^0x/, "").slice(i * 64, (i + 1) * 64);
const uint = (w: string) => (w ? BigInt("0x" + w) : 0n);
// ABI meng-SIGN-EXTEND int128/int24 ke 32 byte penuh, jadi tandanya harus dibaca pada bit 255 (bukan 127/23);
// memakai ambang 2^127 membuat setiap angka negatif terbaca sebagai ~1,16e71 (bug 17 Sep, ketahuan saat semua
// swap terlihat "jual" dengan nilai $1,16e71).
const int256 = (w: string) => { const b = uint(w); return b >= 1n << 255n ? b - (1n << 256n) : b; };
const int24 = (w: string) => Number(int256(w));
const alamatDari = (w: string | undefined) => (w ? ("0x" + w.slice(-40)).toLowerCase() : "");
const USDC_NATIVE = "0x0000000000000000000000000000000000000000";
const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const adalahUsdc = (a: string) => a === USDC_NATIVE || a === USDC_ERC20;
const desimalUsdc = (a: string) => (a === USDC_NATIVE ? 18 : 6); // USDC native Arc 18 desimal, ERC-20 0x3600 6 desimal

/** eth_getLogs dengan potongan yang menyesuaikan diri: diperbesar bila hasil sedikit, diperkecil bila kena batas 2000. */
async function sapuLogs(topic: string, alamat: string | undefined, b0: number, b1: number, pakai: (l: LogRpc[]) => void): Promise<void> {
  let ukuran = 300, blok = b0;
  while (blok <= b1) {
    const akhir = Math.min(blok + ukuran - 1, b1);
    let hasil: LogRpc[];
    try {
      hasil = await rpc<LogRpc[]>("eth_getLogs", [{ ...(alamat ? { address: alamat } : {}), topics: [topic], fromBlock: "0x" + blok.toString(16), toBlock: "0x" + akhir.toString(16) }]);
    } catch (e) {
      if (/jatah permintaan/.test(String(e))) throw e;
      if (/max results|range too large|more than|limit|too many/i.test(String(e)) && ukuran > 1) { ukuran = Math.max(1, Math.floor(ukuran / 3)); continue; }
      throw e;
    }
    pakai(hasil);
    const n = hasil.length;
    if (n > 1900) ukuran = Math.max(1, Math.floor(ukuran / 2));
    else if (n < 600) ukuran = Math.min(5000, Math.floor(ukuran * 1.7) + 1);
    else ukuran = Math.max(1, Math.min(5000, Math.floor((ukuran * 1500) / Math.max(n, 1))));
    blok = akhir + 1;
  }
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS arc_init_riset (pool_id TEXT PRIMARY KEY, blok INTEGER NOT NULL, c0 TEXT, c1 TEXT,
     fee INTEGER, tick_spacing INTEGER, hooks TEXT, sqrt0 TEXT, tick0 INTEGER)`,
  `CREATE TABLE IF NOT EXISTS arc_swap_riset (pool_id TEXT NOT NULL, blok INTEGER NOT NULL, li INTEGER NOT NULL,
     a0 TEXT, a1 TEXT, sqrt TEXT, liq TEXT, tick INTEGER, fee INTEGER, tx TEXT, usd REAL, beli INTEGER,
     PRIMARY KEY (pool_id, blok, li))`,
  `CREATE INDEX IF NOT EXISTS idx_sw ON arc_swap_riset(pool_id, blok, li)`,
  // tick_bawah/tick_atas WAJIB disimpan: di Arc banyak pool diluncurkan dengan likuiditas SATU SISI (rentang
  // dimulai persis di harga lahir → pool tidak memegang USDC sama sekali). Tanpa rentangnya, L×√P membuat pool
  // kosong terlihat seakan berisi ribuan dolar dan simulasi jual jadi khayalan.
  `CREATE TABLE IF NOT EXISTS arc_lik_riset (pool_id TEXT PRIMARY KEY, blok_tambah INTEGER NOT NULL,
     tick_bawah INTEGER, tick_atas INTEGER, delta TEXT)`,
  `CREATE TABLE IF NOT EXISTS arc_tx_riset (tx TEXT PRIMARY KEY, dari TEXT)`,
  `CREATE TABLE IF NOT EXISTS arc_blok_jangkar (blok INTEGER PRIMARY KEY, ts INTEGER)`,
];

async function main(): Promise<void> {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.prepare("SELECT 1 FROM arc_pool LIMIT 1").get(); // pastikan ini DB ekspor yang benar
  for (const s of DDL) db.prepare(s).run();

  const top = Number(await rpc<string>("eth_blockNumber", []));
  const b0 = top - Math.round(JAM * BLOK_PER_JAM);
  const ikutBlok = Math.round((IKUT_MENIT / 60) * BLOK_PER_JAM);
  const lahirMaks = top - ikutBlok; // hanya pool yang sempat diikuti penuh
  console.log(`blok puncak ${top}; jendela ${b0}..${top} (${JAM} jam); pool lahir ${b0}..${lahirMaks} diikuti ${IKUT_MENIT} mnt`);

  const simpanJangkar = db.prepare("INSERT OR REPLACE INTO arc_blok_jangkar (blok, ts) VALUES (?, ?)");
  for (const b of [b0, Math.floor((b0 + top) / 2), top]) {
    const blk = await rpc<{ timestamp: string } | null>("eth_getBlockByNumber", ["0x" + b.toString(16), false]);
    if (blk) { simpanJangkar.run(b, Number(blk.timestamp) * 1000); console.log(`  jangkar blok ${b} = ${new Date(Number(blk.timestamp) * 1000).toISOString()}`); }
  }

  // -------- 1) Initialize V4 dalam jendela --------
  const insInit = db.prepare("INSERT OR REPLACE INTO arc_init_riset (pool_id, blok, c0, c1, fee, tick_spacing, hooks, sqrt0, tick0) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let nInit = 0;
  const tulisInit = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const id = (l.topics[1] ?? "").toLowerCase();
      if (!id) continue;
      insInit.run(id, Number(l.blockNumber), alamatDari(l.topics[2]), alamatDari(l.topics[3]),
        Number(uint(wordKe(l.data, 0))), int24(wordKe(l.data, 1)), alamatDari(wordKe(l.data, 2)),
        uint(wordKe(l.data, 3)).toString(), int24(wordKe(l.data, 4)));
      nInit++;
    }
  });
  await sapuLogs(T_INIT_V4, PM, b0, top, (l) => tulisInit(l));
  console.log(`Initialize V4 tercatat: ${nInit} (permintaan sejauh ini ${nReq})`);

  // Pool yang diteliti: lahir dalam jendela dan berpasangan USDC. Sisi USDC dibaca LANGSUNG dari event Initialize
  // (currency0/currency1), bukan dari arc_pool — ekspor radar selalu tertinggal beberapa menit dari rantai.
  interface P { sisi: number; dec: number; lahir: number }
  const peta = new Map<string, P>();
  const rowsPool = db.prepare("SELECT pool_id id, blok lahir, c0, c1 FROM arc_init_riset WHERE blok <= ?")
    .all(lahirMaks) as Array<{ id: string; lahir: number; c0: string; c1: string }>;
  for (const r of rowsPool) {
    const u0 = adalahUsdc(r.c0), u1 = adalahUsdc(r.c1);
    if (u0 === u1) continue; // bukan pasangan USDC (atau USDC/USDC) → dilewati
    peta.set(r.id, { sisi: u0 ? 0 : 1, dec: desimalUsdc(u0 ? r.c0 : r.c1), lahir: r.lahir });
  }
  console.log(`pool USDC lahir di jendela & diikuti penuh: ${peta.size} dari ${rowsPool.length} Initialize`);

  // -------- 1b) ModifyLiquidity V4: blok PERTAMA likuiditas positif masuk ke tiap pool --------
  // Disimpan penambahan TERBESAR per pool (posisi peluncuran), beserta blok paling awal.
  const insLik = db.prepare(
    `INSERT INTO arc_lik_riset (pool_id, blok_tambah, tick_bawah, tick_atas, delta) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(pool_id) DO UPDATE SET
       blok_tambah = MIN(arc_lik_riset.blok_tambah, excluded.blok_tambah),
       tick_bawah = CASE WHEN CAST(excluded.delta AS REAL) > CAST(arc_lik_riset.delta AS REAL) THEN excluded.tick_bawah ELSE arc_lik_riset.tick_bawah END,
       tick_atas  = CASE WHEN CAST(excluded.delta AS REAL) > CAST(arc_lik_riset.delta AS REAL) THEN excluded.tick_atas  ELSE arc_lik_riset.tick_atas  END,
       delta      = CASE WHEN CAST(excluded.delta AS REAL) > CAST(arc_lik_riset.delta AS REAL) THEN excluded.delta      ELSE arc_lik_riset.delta      END`);
  let nLik = 0;
  const tulisLik = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      const id = (l.topics[1] ?? "").toLowerCase();
      if (!id || !peta.has(id)) continue;
      const delta = int256(wordKe(l.data, 2));
      if (delta <= 0n) continue; // hanya penambahan likuiditas
      insLik.run(id, Number(l.blockNumber), int24(wordKe(l.data, 0)), int24(wordKe(l.data, 1)), delta.toString());
      nLik++;
    }
  });
  await sapuLogs(T_MODLIQ_V4, PM, b0, top, (l) => tulisLik(l));
  console.log(`ModifyLiquidity (penambahan) tercatat: ${nLik} untuk ${(db.prepare("SELECT COUNT(*) n FROM arc_lik_riset").get() as { n: number }).n} pool; permintaan ${nReq}`);

  // -------- 2) Swap V4: hanya pool yang diteliti, hanya sampai lahir + ikut --------
  const insSwap = db.prepare("INSERT OR IGNORE INTO arc_swap_riset (pool_id, blok, li, a0, a1, sqrt, liq, tick, fee, tx, usd, beli) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let nSwap = 0, nLog = 0;
  const tulisSwap = db.transaction((rows: LogRpc[]) => {
    for (const l of rows) {
      nLog++;
      const p = peta.get((l.topics[1] ?? "").toLowerCase());
      if (!p) continue;
      const blok = Number(l.blockNumber);
      if (blok < p.lahir || blok > p.lahir + ikutBlok) continue;
      const a0 = int256(wordKe(l.data, 0)), a1 = int256(wordKe(l.data, 1));
      const usdcAmt = p.sisi === 0 ? a0 : a1;
      const usd = Math.abs(Number(usdcAmt)) / 10 ** p.dec;
      const beli = usdcAmt === 0n ? null : usdcAmt < 0n ? 1 : 0; // V4: delta sisi pemanggil; USDC negatif = bayar USDC = BELI
      insSwap.run((l.topics[1] ?? "").toLowerCase(), blok, Number(l.logIndex), a0.toString(), a1.toString(),
        uint(wordKe(l.data, 2)).toString(), uint(wordKe(l.data, 3)).toString(), int24(wordKe(l.data, 4)),
        Number(uint(wordKe(l.data, 5))), l.transactionHash, usd, beli);
      nSwap++;
    }
  });
  await sapuLogs(T_SWAP_V4, PM, b0, top, (l) => tulisSwap(l));
  console.log(`Swap V4 dibaca ${nLog} log, disimpan ${nSwap} untuk pool yang diteliti; permintaan ${nReq}`);

  // -------- 3) tx.from swap-swap pertama → pembeli unik --------
  // Urutan kandidat SENGAJA acak-semu (potongan id pool), bukan "pool tersibuk": memilih yang tersibuk membuat
  // statistik "pembeli unik" dan "ada wallet papan" bias ke pool yang memang sudah ramai, jadi seolah-olah
  // banyak pembeli awal = pasti runner. Pool dicatat di arc_tx_sampel supaya analisis tahu sampel mana yang sah.
  db.prepare("CREATE TABLE IF NOT EXISTS arc_tx_sampel (pool_id TEXT PRIMARY KEY, cara TEXT)").run();
  const kandidat = db.prepare(
    `SELECT s.pool_id, COUNT(*) n FROM arc_swap_riset s JOIN arc_init_riset i ON i.pool_id = s.pool_id
      WHERE s.blok <= i.blok + ? GROUP BY s.pool_id HAVING n >= 5 ORDER BY substr(s.pool_id, 12, 10)`,
  ).all(Math.round(BLOK_PER_JAM / 12)) as Array<{ pool_id: string; n: number }>;
  const insSampel = db.prepare("INSERT OR REPLACE INTO arc_tx_sampel (pool_id, cara) VALUES (?, 'acak')");
  const perPool = 7;
  const target: string[] = [];
  const ambilTx = db.prepare("SELECT DISTINCT tx FROM arc_swap_riset WHERE pool_id = ? ORDER BY blok, li LIMIT ?");
  for (const k of kandidat) {
    if (target.length + perPool > MAKS_TX) break;
    for (const t of ambilTx.all(k.pool_id, perPool) as Array<{ tx: string }>) target.push(t.tx);
    insSampel.run(k.pool_id);
  }
  const punya = db.prepare("SELECT 1 FROM arc_tx_riset WHERE tx = ?");
  const belum = [...new Set(target)].filter((t) => !punya.get(t));
  console.log(`tx pembeli yang diambil: ${belum.length} (dari ${kandidat.length} pool kandidat)`);
  // Batas laju rpc.mainnet.arc.io menghitung TIAP ITEM dalam batch JSON-RPC: batch 30 selalu ditolak -32005,
  // batch 10 dengan jeda ≥ 700 ms lolos. Item yang ditolak diulang sekali dengan jeda lebih panjang.
  const insTx = db.prepare("INSERT OR REPLACE INTO arc_tx_riset (tx, dari) VALUES (?, ?)");
  const ambilBatch = async (potong: string[]): Promise<string[]> => {
    if (nReq >= MAKS_REQ) return potong;
    const jeda = 700 - (Date.now() - terakhir);
    if (jeda > 0) await tidur(jeda);
    terakhir = Date.now(); nReq++;
    try {
      const body = potong.map((t, k) => ({ jsonrpc: "2.0", id: k, method: "eth_getTransactionByHash", params: [t] }));
      const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      const j = (await r.json()) as Array<{ id: number; result?: { from?: string }; error?: unknown }>;
      const gagal: string[] = [];
      const tulis = db.transaction(() => {
        for (const x of Array.isArray(j) ? j : [j]) {
          const t = potong[x.id];
          if (!t) continue;
          if (x.result?.from) insTx.run(t, String(x.result.from).toLowerCase()); else gagal.push(t);
        }
      });
      tulis();
      return gagal;
    } catch (err) { console.log("batch tx gagal", String(err).slice(0, 100)); return potong; }
  };
  let sisaTx: string[] = [];
  for (let i = 0; i < belum.length; i += 10) sisaTx.push(...(await ambilBatch(belum.slice(i, i + 10))));
  if (sisaTx.length) {
    console.log(`  ${sisaTx.length} tx ditolak batas laju → diulang lebih pelan`);
    const ulang: string[] = [];
    for (let i = 0; i < sisaTx.length; i += 5) { await tidur(700); ulang.push(...(await ambilBatch(sisaTx.slice(i, i + 5)))); }
    sisaTx = ulang;
    if (sisaTx.length) console.log(`  ${sisaTx.length} tx tetap gagal (diabaikan)`);
  }

  const ring = db.prepare("SELECT COUNT(*) n, COUNT(DISTINCT pool_id) np FROM arc_swap_riset").get() as { n: number; np: number };
  const nTx = (db.prepare("SELECT COUNT(*) n FROM arc_tx_riset").get() as { n: number }).n;
  console.log(`selesai: ${ring.n} swap di ${ring.np} pool, ${nInit} Initialize, ${nTx} tx pembeli; total permintaan RPC ${nReq}`);
  db.close();
}

main().catch((e) => { console.error("gagal:", e); process.exit(1); });
