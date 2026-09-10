// PENGUMPUL MIKROSTRUKTUR per token per menit — PASIF: hanya menulis tabel mikro_token / mikro_wallet, tidak pernah
// menyentuh keputusan beli/jual. Bahan Runner Engine / F4R (docs/RENCANA-RUNNER-ENGINE.md, PDF Mage "Runner
// Detection"): yang diukur bukan berapa persen harga turun, tetapi apa yang terjadi selama turun — siapa menyerap
// jualan, berapa net flow, pembeli baru vs pembeli ulang, likuiditas bertahan atau tidak.
//
// Sumber: event Transfer token (topik ERC-20 standar) lewat RPC PUBLIK dulu (rpc() pantauWalletFomo), bukan Alchemy.
//   beli = Transfer dari VAULT ke trader · jual = Transfer dari trader ke VAULT
//   vault = pair V2/V3 (alamat 40 hex), PoolManager V4 (pair_address 66 hex = poolId), atau kontrak launchpad
//   (four.meme/flap sebelum lulus) yang dikenali sebagai lawan transaksi terbanyak.
// Trader dilacak melewati router/agregator dalam tx yang sama (vault → router → pengguna). Nilai USD = jumlah token ×
// harga token saat tick (harga pool on-chain / GMGN / DB), jadi pasangan kuota apa pun (WBNB, DOGE, USD1) tidak masalah.
//
// 10 Sep 2026 (rencana cari-runner §1.3–§1.4) — WATCHLIST & MULTI-ALAMAT:
//   Token = T0 (posisi paper terbuka + lanjutMenitSetelahTutup sesudah tutup; perilaku lama) ∪ daftarWatch(chain)
//   (runner/watchlist.ts, urut tier lalu prioritas), dibatasi cfg.mikro.maksToken. Per chain per tick:
//   1 eth_blockNumber (cache 10 dtk) + eth_getLogs MULTI-ALAMAT (address = array chunk cfg.mikro.alamatPerGetLogs[chain],
//   adaptif membelah dua bila RPC menjawab "limit/too many/exceed", tersimpan kv mikro_chunk_<chain>) + eth_call harga
//   hanya untuk T0 & token ber-state_pra ≥ SETUP. Penunjuk blok per chain kv mikro_blok_chain_<chain> (migrasi otomatis
//   dari kv mikro_blok_<token> lama). Kejar celah ≤ cfg.mikro.maksKejarMenit dalam jendela 1 menit; panggilan
//   BERURUTAN berjeda 150–200 ms (bukan Promise.all — Robinhood 429 saat burst); pagu keras cfg.mikro.maksRpcPerMenit[chain].
//   Harga token watchlist: pool on-chain (V4 quote di-cache kv, penjagaHarga) bila state tinggi; selain itu tokens.price_usd
//   bila segar ≤ 2 mnt (dijamin refresh-panas), kalau tidak harga=null (baris tetap ditulis, sumber_harga "tanpa").
//   TIDAK PERNAH fetchTokenInfo/fetchKlineOpen untuk watchlist (hargaIndependen hanya untuk T0, seperti semula).
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { rpc, TOPIK_TRANSFER } from "./pantauWalletFomo.js";
import { hargaIndependen, hargaPoolOnChain } from "../dagang/penjagaHarga.js";
import { daftarWatch, STATE_TINGGI } from "../runner/watchlist.js";
import { logger } from "../util/logger.js";

const POOL_MANAGER_V4: Record<string, string> = {
  robinhood: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
  bsc: "0x28e2ea090877bf75740558f6bfb36a5ffee9e9df",
  base: "0x498581ff718922c3f8e6a244956af099b2652b2b",
};
export const BLOK_PER_MENIT: Record<string, number> = { robinhood: 600, bsc: 80, base: 30 };
const NOL = "0x0000000000000000000000000000000000000000";
const JEDA_RPC_MS = 170; // 150–200 ms antar panggilan RPC (aturan anti-burst)
const CACHE_BLOK_MS = 10_000;
const HARGA_DB_SEGAR_MS = 2 * 60_000;
const RE_BATAS_LOG = /limit|too many|exceed|too large|response size|more than|10000|block range/i;

export interface Transfer { tx: string; idx: number; from: string; to: string; jumlah: bigint }
interface LogRpc { address?: string; topics?: string[]; data?: string; transactionHash?: string; logIndex?: string }
export interface RingkasMikro {
  tokenId: number; ts: number; blokDari: number; blokSampai: number;
  harga: number | null; sumberHarga: string;
  beliUsd: number; jualUsd: number; nBeli: number; nJual: number;
  pembeliUnik: number; pembeliBaru: number; pembeliUlang: number; penjualUnik: number;
  beliMaksUsd: number; jualMaksUsd: number; nTransfer: number; vault: string | null;
  pembeli: Map<string, number>; penjual: Map<string, number>;
}
/** Penghitung RPC per chain per tick (dilaporkan di log; hargaCall = taksiran eth_call di penjagaHarga, 1 per harga). */
export interface HitungRpc { blok: number; getLogs: number; hargaCall: number; lain: number; rpc: number }
export const hitungBaru = (): HitungRpc => ({ blok: 0, getLogs: 0, hargaCall: 0, lain: 0, rpc: 0 });

const hex = (n: number) => "0x" + n.toString(16);
const alamatDariTopik = (t: string) => "0x" + t.slice(-40).toLowerCase();
export const jeda = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let rpcTerakhir = 0;
/** rpc() berjeda ≥ JEDA_RPC_MS dari panggilan sebelumnya (modul ini saja) + hitung. */
async function panggil(chain: string, method: string, params: unknown[], hitung: HitungRpc, jenis: keyof HitungRpc): Promise<unknown> {
  const tunggu = JEDA_RPC_MS - (Date.now() - rpcTerakhir);
  if (tunggu > 0) await jeda(tunggu);
  rpcTerakhir = Date.now();
  hitung[jenis]++;
  hitung.rpc++;
  return rpc(chain, method, params);
}

const cacheBlok = new Map<string, { pada: number; blok: number }>();
/** eth_blockNumber per chain, cache 10 dtk (dulu 1× per token). */
export async function blokKini(chain: string, hitung: HitungRpc = hitungBaru()): Promise<number> {
  const c = cacheBlok.get(chain);
  if (c && Date.now() - c.pada < CACHE_BLOK_MS) return c.blok;
  const r = await panggil(chain, "eth_blockNumber", [], hitung, "blok");
  const n = parseInt(String(r), 16);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`eth_blockNumber ${chain} tidak valid: ${String(r)}`);
  cacheBlok.set(chain, { pada: Date.now(), blok: n });
  return n;
}

export async function desimalToken(token: TokenRow, hitung: HitungRpc = hitungBaru()): Promise<number> {
  const k = `mikro_desimal_${token.id}`;
  const c = kvGet(k);
  if (c !== null) return Number(c);
  let dec = 18;
  try {
    const r = await panggil(token.chain, "eth_call", [{ to: token.address, data: "0x313ce567" }, "latest"], hitung, "lain");
    const d = typeof r === "string" && r.length >= 3 ? parseInt(r, 16) : NaN;
    if (Number.isFinite(d) && d >= 0 && d <= 36) dec = d;
  } catch { /* 18 */ }
  kvSet(k, String(dec));
  return dec;
}

/** Alamat yang memegang token di sisi pasar. Dari pair_address bila jelas; kalau tidak, lawan transaksi terbanyak. */
function tebakVault(token: TokenRow, transfers: Transfer[]): string | null {
  const pair = (token.pair_address ?? "").toLowerCase();
  if (/^0x[0-9a-f]{64}$/.test(pair)) return POOL_MANAGER_V4[token.chain] ?? null;
  if (/^0x[0-9a-f]{40}$/.test(pair)) return pair;
  return hubTransfer(transfers);
}
function hubTransfer(transfers: Transfer[]): string | null {
  if (transfers.length < 5) return null;
  const hit = new Map<string, number>();
  for (const t of transfers) for (const a of [t.from, t.to]) if (a !== NOL) hit.set(a, (hit.get(a) ?? 0) + 1);
  const urut = [...hit.entries()].sort((a, b) => b[1] - a[1]);
  const best = urut[0];
  return best && best[1] >= transfers.length * 0.25 ? best[0] : null;
}

/** Kelompokkan per tx: beli = keluar dari vault (ikuti sampai penerima akhir), jual = masuk ke vault (telusuri asal). */
function klasifikasi(transfers: Transfer[], vault: string): { beli: Array<{ trader: string; jumlah: bigint }>; jual: Array<{ trader: string; jumlah: bigint }> } {
  const perTx = new Map<string, Transfer[]>();
  for (const t of transfers) { const a = perTx.get(t.tx) ?? []; a.push(t); perTx.set(t.tx, a); }
  const beli: Array<{ trader: string; jumlah: bigint }> = [];
  const jual: Array<{ trader: string; jumlah: bigint }> = [];
  for (const ts of perTx.values()) {
    ts.sort((a, b) => a.idx - b.idx);
    const keluar = ts.filter((t) => t.from === vault && t.to !== vault);
    const masuk = ts.filter((t) => t.to === vault && t.from !== vault);
    if (keluar.length) {
      let trader = keluar[keluar.length - 1]!.to;
      for (let i = 0; i < 4; i++) { const lanjut = ts.find((t) => t.from === trader && t.to !== vault && t.to !== NOL); if (!lanjut) break; trader = lanjut.to; }
      beli.push({ trader, jumlah: keluar.reduce((s, t) => s + t.jumlah, 0n) });
    }
    if (masuk.length) {
      let trader = masuk[0]!.from;
      for (let i = 0; i < 4; i++) { const asal = ts.find((t) => t.to === trader && t.from !== vault && t.from !== NOL); if (!asal) break; trader = asal.from; }
      jual.push({ trader, jumlah: masuk.reduce((s, t) => s + t.jumlah, 0n) });
    }
  }
  return { beli, jual };
}

/** Log mentah eth_getLogs → Transfer per alamat token (lower). Log tanpa address (RPC aneh) masuk kunci "?". */
export function pisahLog(mentah: unknown): Map<string, Transfer[]> {
  const peta = new Map<string, Transfer[]>();
  if (!Array.isArray(mentah)) throw new Error("eth_getLogs bukan array");
  for (const l of mentah as LogRpc[]) {
    if (!l.topics || l.topics.length < 3 || !l.transactionHash) continue;
    const from = alamatDariTopik(l.topics[1]!), to = alamatDariTopik(l.topics[2]!);
    if (from === to) continue;
    let jumlah = 0n;
    try { jumlah = l.data && l.data !== "0x" ? BigInt(l.data) : 0n; } catch { continue; }
    const alamat = (l.address ?? "?").toLowerCase();
    const arr = peta.get(alamat) ?? [];
    arr.push({ tx: l.transactionHash, idx: parseInt(l.logIndex ?? "0", 16) || 0, from, to, jumlah });
    peta.set(alamat, arr);
  }
  return peta;
}

/**
 * eth_getLogs MULTI-ALAMAT untuk satu rentang blok: alamat dipecah per chunk (kv mikro_chunk_<chain> atau
 * cfg.mikro.alamatPerGetLogs[chain]); bila RPC menolak karena batas hasil → chunk dibelah dua (disimpan ke kv) dan
 * diulang. Chunk yang gagal karena sebab lain dicatat di `gagal` (token itu tidak mendapat baris jendela ini).
 * Panggilan berurutan, berjeda. Berhenti bila hitung.rpc mencapai `pagu` (sisa alamat masuk `gagal`).
 */
export async function ambilLogMulti(chain: string, alamat: string[], dari: number, sampai: number, hitung: HitungRpc, opsi: { pagu?: number; chunk?: number; tulisKv?: boolean } = {}): Promise<{ peta: Map<string, Transfer[]>; gagal: Set<string>; chunk: number }> {
  const cfg = getConfig().mikro;
  const kunciChunk = `mikro_chunk_${chain}`;
  let chunk = opsi.chunk ?? Math.max(1, Number(kvGet(kunciChunk) ?? cfg.alamatPerGetLogs[chain] ?? 10));
  const peta = new Map<string, Transfer[]>();
  const gagal = new Set<string>();
  const antre = [...new Set(alamat.map((a) => a.toLowerCase()))];
  const pagu = opsi.pagu ?? Infinity;
  while (antre.length) {
    if (hitung.rpc >= pagu) { for (const a of antre) gagal.add(a); break; }
    const bagian = antre.splice(0, chunk);
    try {
      const mentah = await panggil(chain, "eth_getLogs", [{ fromBlock: hex(dari), toBlock: hex(sampai), address: bagian.length === 1 ? bagian[0] : bagian, topics: [TOPIK_TRANSFER] }], hitung, "getLogs");
      for (const [a, tr] of pisahLog(mentah)) peta.set(a, [...(peta.get(a) ?? []), ...tr]);
    } catch (err) {
      const pesan = String(err).slice(0, 200);
      if (RE_BATAS_LOG.test(pesan) && bagian.length > 1) {
        chunk = Math.max(1, Math.floor(bagian.length / 2));
        if (opsi.tulisKv !== false) kvSet(kunciChunk, String(chunk));
        logger.warn(`mikro: getLogs ${chain} ${bagian.length} alamat ditolak (${pesan.slice(0, 80)}) → chunk ${chunk}`);
        antre.unshift(...bagian); // ulang dengan chunk lebih kecil
        continue;
      }
      logger.warn({ err: pesan }, `mikro: getLogs ${chain} blok ${dari}–${sampai} (${bagian.length} alamat) gagal`);
      for (const a of bagian) gagal.add(a);
    }
  }
  return { peta, gagal, chunk };
}

/**
 * Ringkas satu jendela untuk satu token dari transfer yang sudah dipisah (MURNI kecuali kv vault & DB saat tulis=true).
 * Harga sudah ditentukan pemanggil (kebijakan harga per tier ada di mikroTick).
 */
export function ringkasJendela(token: TokenRow, transfers: Transfer[], p: { dari: number; sampai: number; ts: number; harga: number | null; sumberHarga: string; dec: number; tulis: boolean }): RingkasMikro {
  // vault: dari kv, pair_address, atau hub; bila pair tidak menghasilkan klasifikasi padahal transfer ramai → pakai hub
  const kunciVault = `mikro_vault_${token.id}`;
  let vault: string | null = kvGet(kunciVault) ?? tebakVault(token, transfers);
  let kelas = vault ? klasifikasi(transfers, vault) : { beli: [], jual: [] };
  if (transfers.length >= 5 && kelas.beli.length + kelas.jual.length === 0) {
    const hub = hubTransfer(transfers);
    if (hub && hub !== vault) { vault = hub; kelas = klasifikasi(transfers, vault); }
  }
  if (vault && p.tulis) kvSet(kunciVault, vault);

  const { harga, sumberHarga, dec, ts } = p;
  const keUsd = (j: bigint) => (harga && harga > 0 ? (Number(j) / 10 ** dec) * harga : 0);
  const pembeli = new Map<string, number>(), penjual = new Map<string, number>();
  let beliUsd = 0, jualUsd = 0, beliMaks = 0, jualMaks = 0;
  for (const b of kelas.beli) { const u = keUsd(b.jumlah); beliUsd += u; beliMaks = Math.max(beliMaks, u); pembeli.set(b.trader, (pembeli.get(b.trader) ?? 0) + u); }
  for (const j of kelas.jual) { const u = keUsd(j.jumlah); jualUsd += u; jualMaks = Math.max(jualMaks, u); penjual.set(j.trader, (penjual.get(j.trader) ?? 0) + u); }

  const db = getDb();
  const sudahBeli = db.prepare("SELECT n_beli FROM mikro_wallet WHERE token_id = ? AND wallet = ?");
  let pembeliUlang = 0;
  for (const w of pembeli.keys()) { const r = sudahBeli.get(token.id, w) as { n_beli: number } | undefined; if (r && r.n_beli > 0) pembeliUlang++; }
  const ringkas: RingkasMikro = {
    tokenId: token.id, ts, blokDari: p.dari, blokSampai: p.sampai, harga, sumberHarga,
    beliUsd, jualUsd, nBeli: kelas.beli.length, nJual: kelas.jual.length,
    pembeliUnik: pembeli.size, pembeliBaru: pembeli.size - pembeliUlang, pembeliUlang, penjualUnik: penjual.size,
    beliMaksUsd: beliMaks, jualMaksUsd: jualMaks, nTransfer: transfers.length, vault, pembeli, penjual,
  };
  if (!p.tulis) return ringkas;

  const upsert = db.prepare(
    `INSERT INTO mikro_wallet (token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(token_id, wallet) DO UPDATE SET n_beli = n_beli + excluded.n_beli, usd_beli = usd_beli + excluded.usd_beli,
     n_jual = n_jual + excluded.n_jual, usd_jual = usd_jual + excluded.usd_jual, last_ts = excluded.last_ts`,
  );
  const nBeliPer = new Map<string, number>(), nJualPer = new Map<string, number>();
  for (const b of kelas.beli) nBeliPer.set(b.trader, (nBeliPer.get(b.trader) ?? 0) + 1);
  for (const j of kelas.jual) nJualPer.set(j.trader, (nJualPer.get(j.trader) ?? 0) + 1);
  for (const w of new Set([...pembeli.keys(), ...penjual.keys()])) upsert.run(token.id, w, nBeliPer.get(w) ?? 0, pembeli.get(w) ?? 0, nJualPer.get(w) ?? 0, penjual.get(w) ?? 0, ts, ts);
  db.prepare(
    `INSERT INTO mikro_token (token_id, ts, blok_dari, blok_sampai, harga, sumber_harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual,
     pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd, n_transfer, vault)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(token.id, ts, p.dari, p.sampai, harga, sumberHarga, token.liquidity_usd ?? null, token.holder_count ?? null, beliUsd, jualUsd,
    ringkas.nBeli, ringkas.nJual, ringkas.pembeliUnik, ringkas.pembeliBaru, ringkas.pembeliUlang, ringkas.penjualUnik, beliMaks, jualMaks, transfers.length, vault);
  return ringkas;
}

/**
 * Jalur SATU TOKEN (alat uji & kompatibilitas): tulis=false membaca `menit` terakhir tanpa menyentuh penunjuk blok;
 * tulis=true lanjut dari penunjuk kv mikro_blok_<token> (celah > 5 menit dilewati). Harga: hargaIndependen (boleh GMGN).
 */
export async function kumpulkanMikroToken(token: TokenRow, tulis: boolean, menit = 1, hitung: HitungRpc = hitungBaru()): Promise<RingkasMikro | null> {
  const cfg = getConfig().mikro;
  const chain = token.chain;
  const perMenit = BLOK_PER_MENIT[chain] ?? 100;
  const kini = await blokKini(chain, hitung);
  const kunciBlok = `mikro_blok_${token.id}`;
  let dari = tulis ? Number(kvGet(kunciBlok) ?? 0) + 1 : kini - perMenit * menit + 1;
  if (dari <= 1 || kini - dari > 5 * perMenit) dari = kini - perMenit * menit + 1;
  if (dari > kini) return null;
  const sampai = Math.min(kini, dari + cfg.maksBlokPerPanggilan - 1);
  const { peta, gagal } = await ambilLogMulti(chain, [token.address], dari, sampai, hitung, { chunk: 1, tulisKv: false });
  if (gagal.size) throw new Error(`eth_getLogs ${chain} gagal untuk ${token.address.slice(0, 10)}`);
  const transfers = peta.get(token.address.toLowerCase()) ?? [];
  const dec = await desimalToken(token, hitung);
  let sumberHarga = "DB"; let harga: number | null = token.price_usd ?? null;
  try { const h = await hargaIndependen(token); hitung.hargaCall++; hitung.rpc++; if (h && h.harga > 0) { harga = h.harga; sumberHarga = h.nama; } } catch { /* DB */ }
  const ringkas = ringkasJendela(token, transfers, { dari, sampai, ts: Date.now(), harga, sumberHarga, dec, tulis });
  if (tulis) kvSet(kunciBlok, String(sampai));
  return ringkas;
}

// ---------------------------------------------------------------------------------------------------------------
// Tick per chain: daftar token (T0 ∪ watchlist) → harga per kebijakan → jendela 1 menit multi-alamat → tulis
// ---------------------------------------------------------------------------------------------------------------
interface AnggotaTick { token: TokenRow; tier: number; state: string }

/** T0 (posisi) dulu, lalu watchlist urut tier/prioritas; dibatasi cfg.mikro.maksToken; hanya alamat EVM di chain ini. */
function susunDaftar(chain: string): { daftar: AnggotaTick[]; nT0: number } {
  const cfg = getConfig().mikro;
  const ids = new Map<number, AnggotaTick>();
  const ambil = (id: number, tier: number, state: string) => {
    if (ids.has(id)) return;
    const t = getTokenById(id);
    if (t && t.chain === chain && /^0x[0-9a-fA-F]{40}$/.test(t.address)) ids.set(id, { token: t, tier, state });
  };
  for (const p of listOpenPositions()) ambil(p.token_id, 0, "POSISI");
  const batas = Date.now() - cfg.lanjutMenitSetelahTutup * 60_000;
  for (const r of getDb().prepare("SELECT DISTINCT token_id FROM positions WHERE status != 'OPEN' AND closed_at > ?").all(batas) as Array<{ token_id: number }>) ambil(r.token_id, 0, "POSISI");
  const nT0 = ids.size;
  for (const w of daftarWatch(chain)) { if (ids.size >= cfg.maksToken) break; ambil(w.tokenId, Math.max(1, w.tier), w.state_pra); }
  return { daftar: [...ids.values()].slice(0, cfg.maksToken), nT0 };
}

/** Penunjuk blok per chain; bila belum ada, migrasi dari kv mikro_blok_<token> (nilai terbesar di antara daftar). */
function penunjukBlok(chain: string, daftar: AnggotaTick[], kini: number, perMenit: number): number {
  const kunci = `mikro_blok_chain_${chain}`;
  const v = Number(kvGet(kunci) ?? 0);
  if (v > 0) return v;
  let maks = 0;
  for (const d of daftar) maks = Math.max(maks, Number(kvGet(`mikro_blok_${d.token.id}`) ?? 0));
  const awal = maks > 0 ? maks : kini - perMenit;
  logger.info(`mikro: penunjuk blok ${chain} dimulai di ${awal}${maks > 0 ? " (migrasi dari mikro_blok_<token>)" : ""}`);
  return awal;
}

/** Kebijakan harga per anggota (sekali per tick): T0 → hargaIndependen; state tinggi → pool on-chain; lainnya DB segar / tanpa. */
async function hargaAnggota(d: AnggotaTick, hitung: HitungRpc, pagu: number): Promise<{ harga: number | null; sumber: string }> {
  const t = d.token;
  const dbSegar = Date.now() - t.last_updated_at <= HARGA_DB_SEGAR_MS && (t.price_usd ?? 0) > 0;
  if (d.tier === 0) {
    try {
      hitung.hargaCall++; hitung.rpc++;
      await jeda(JEDA_RPC_MS);
      const h = await hargaIndependen(t);
      if (h && h.harga > 0) return { harga: h.harga, sumber: h.nama };
    } catch { /* DB */ }
    return { harga: t.price_usd ?? null, sumber: "DB" };
  }
  if (STATE_TINGGI.has(d.state) && t.pair_address && hitung.rpc < pagu) {
    try {
      hitung.hargaCall++; hitung.rpc++;
      await jeda(JEDA_RPC_MS);
      const h = await hargaPoolOnChain(t.chain, t.pair_address, t.address);
      if (h && h > 0) return { harga: h, sumber: "pool on-chain" };
    } catch { /* DB */ }
  }
  return dbSegar ? { harga: t.price_usd, sumber: "DB" } : { harga: null, sumber: "tanpa" };
}

async function tickChain(chain: string): Promise<void> {
  const cfg = getConfig().mikro;
  const t0 = Date.now();
  const hitung = hitungBaru();
  const pagu = cfg.maksRpcPerMenit[chain] ?? 60;
  const perMenit = BLOK_PER_MENIT[chain] ?? 100;
  const { daftar, nT0 } = susunDaftar(chain);
  if (daftar.length === 0) return;
  const kini = await blokKini(chain, hitung);
  const kunciBlok = `mikro_blok_chain_${chain}`;
  let dari = penunjukBlok(chain, daftar, kini, perMenit) + 1;
  const maksKejar = cfg.maksKejarMenit * perMenit;
  if (kini - dari + 1 > maksKejar) {
    logger.warn(`mikro: ${chain} tertinggal ${Math.round((kini - dari + 1) / perMenit)} mnt > maksKejarMenit ${cfg.maksKejarMenit} — celah blok ${dari}–${kini - maksKejar} dilewati`);
    dari = kini - maksKejar + 1;
  }
  if (dari > kini) { logger.debug(`mikro: ${chain} belum ada blok baru (${kini})`); return; }

  // harga & desimal sekali per tick (berurutan)
  const harga = new Map<number, { harga: number | null; sumber: string }>();
  const dec = new Map<number, number>();
  for (const d of daftar) {
    harga.set(d.token.id, await hargaAnggota(d, hitung, pagu));
    dec.set(d.token.id, await desimalToken(d.token, hitung));
  }

  const alamat = daftar.map((d) => d.token.address.toLowerCase());
  const db = getDb();
  let jendela = 0, baris = 0, transfer = 0, gagalTotal = 0, terhenti = false;
  const blokAwal = dari;
  let blokAkhir = dari - 1;
  for (let a = dari; a <= kini; a += perMenit) {
    if (hitung.rpc >= pagu) { terhenti = true; break; }
    const b = Math.min(kini, a + perMenit - 1, a + cfg.maksBlokPerPanggilan - 1);
    const { peta, gagal } = await ambilLogMulti(chain, alamat, a, b, hitung, { pagu });
    if (gagal.size === alamat.length) { terhenti = true; break; } // semua gagal (pagu/RPC mati) → jangan majukan penunjuk
    const ts = Date.now() - ((kini - b) * 60_000) / perMenit; // taksiran waktu blok `b`
    db.transaction(() => {
      for (const d of daftar) {
        const al = d.token.address.toLowerCase();
        if (gagal.has(al)) { gagalTotal++; continue; }
        const tr = peta.get(al) ?? [];
        const h = harga.get(d.token.id)!;
        ringkasJendela(d.token, tr, { dari: a, sampai: b, ts, harga: h.harga, sumberHarga: h.sumber, dec: dec.get(d.token.id) ?? 18, tulis: true });
        baris++; transfer += tr.length;
      }
      kvSet(kunciBlok, String(b));
    })();
    blokAkhir = b;
    jendela++;
  }
  const ms = Date.now() - t0;
  const pesan = `mikro: chain ${chain} — ${daftar.length} token (T0 ${nT0}, watch ${daftar.length - nT0}), ${hitung.getLogs} getLogs, ${hitung.hargaCall} eth_call harga, ${hitung.rpc} RPC, ${ms} ms` +
    ` | ${jendela} jendela blok ${blokAwal}–${blokAkhir}${kini > blokAkhir ? ` (tertinggal ${Math.ceil((kini - blokAkhir) / perMenit)} mnt)` : ""}, ${baris} baris, ${transfer} transfer${gagalTotal ? `, ${gagalTotal} gagal` : ""}${terhenti ? ", BERHENTI (pagu/RPC)" : ""}`;
  if (hitung.rpc > pagu) logger.warn(`${pesan} — RPC ${hitung.rpc} > pagu ${pagu}`);
  else if (terhenti || gagalTotal > 0 || tick % 5 === 1) logger.info(pesan);
  else logger.debug(pesan);
}

let sibuk = false;
let tick = 0;
/** Dipanggil scheduler tiap 60 dtk. Chain diproses BERURUTAN (bukan paralel) — anti-burst RPC publik. */
export async function mikroTick(): Promise<void> {
  const cfg = getConfig().mikro;
  if (!cfg.aktif || sibuk) return;
  sibuk = true;
  tick++;
  try {
    for (const chain of cfg.chains) {
      if (!BLOK_PER_MENIT[chain]) continue; // hanya chain EVM yang dikenal
      try {
        await tickChain(chain);
      } catch (err) {
        logger.warn({ err: String(err).slice(0, 200) }, `mikro: chain ${chain} gagal`);
      }
    }
  } finally {
    sibuk = false;
  }
}
