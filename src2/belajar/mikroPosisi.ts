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
// harga token saat tick (harga pool on-chain / GMGN), jadi pasangan kuota apa pun (WBNB, DOGE, USD1) tidak masalah.
// Token dipantau selama ada posisi paper terbuka + lanjutMenitSetelahTutup sesudah tutup (untuk melihat "apa yang
// terjadi sesudah kita keluar").
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { rpc, TOPIK_TRANSFER } from "./pantauWalletFomo.js";
import { hargaIndependen } from "../dagang/penjagaHarga.js";
import { logger } from "../util/logger.js";

const POOL_MANAGER_V4: Record<string, string> = {
  robinhood: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
  bsc: "0x28e2ea090877bf75740558f6bfb36a5ffee9e9df",
  base: "0x498581ff718922c3f8e6a244956af099b2652b2b",
};
const BLOK_PER_MENIT: Record<string, number> = { robinhood: 600, bsc: 80, base: 30 };
const NOL = "0x0000000000000000000000000000000000000000";

interface Transfer { tx: string; idx: number; from: string; to: string; jumlah: bigint }
interface LogRpc { topics?: string[]; data?: string; transactionHash?: string; logIndex?: string }
export interface RingkasMikro {
  tokenId: number; ts: number; blokDari: number; blokSampai: number;
  harga: number | null; sumberHarga: string;
  beliUsd: number; jualUsd: number; nBeli: number; nJual: number;
  pembeliUnik: number; pembeliBaru: number; pembeliUlang: number; penjualUnik: number;
  beliMaksUsd: number; jualMaksUsd: number; nTransfer: number; vault: string | null;
  pembeli: Map<string, number>; penjual: Map<string, number>;
}

const hex = (n: number) => "0x" + n.toString(16);
const alamatDariTopik = (t: string) => "0x" + t.slice(-40).toLowerCase();

async function blokKini(chain: string): Promise<number> {
  const r = await rpc(chain, "eth_blockNumber", []);
  const n = parseInt(String(r), 16);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`eth_blockNumber ${chain} tidak valid: ${String(r)}`);
  return n;
}

async function desimalToken(token: TokenRow): Promise<number> {
  const k = `mikro_desimal_${token.id}`;
  const c = kvGet(k);
  if (c !== null) return Number(c);
  let dec = 18;
  try {
    const r = await rpc(token.chain, "eth_call", [{ to: token.address, data: "0x313ce567" }, "latest"]);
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

/**
 * Kumpulkan satu jendela untuk satu token. tulis=false (uji CLI): baca `menit` terakhir tanpa menyentuh DB/penunjuk blok.
 * tulis=true: lanjut dari penunjuk blok kv mikro_blok_<token>; celah > 5 menit dilewati (tidak mengejar backlog).
 */
export async function kumpulkanMikroToken(token: TokenRow, tulis: boolean, menit = 1): Promise<RingkasMikro | null> {
  const cfg = getConfig().mikro;
  const chain = token.chain;
  const perMenit = BLOK_PER_MENIT[chain] ?? 100;
  const kini = await blokKini(chain);
  const kunciBlok = `mikro_blok_${token.id}`;
  let dari = tulis ? Number(kvGet(kunciBlok) ?? 0) + 1 : kini - perMenit * menit + 1;
  if (dari <= 1 || kini - dari > 5 * perMenit) dari = kini - perMenit * menit + 1;
  if (dari > kini) return null;
  const sampai = Math.min(kini, dari + cfg.maksBlokPerPanggilan - 1);

  const mentah = await rpc(chain, "eth_getLogs", [{ fromBlock: hex(dari), toBlock: hex(sampai), address: token.address, topics: [TOPIK_TRANSFER] }]);
  if (!Array.isArray(mentah)) throw new Error(`eth_getLogs ${chain} bukan array`);
  const transfers: Transfer[] = [];
  for (const l of mentah as LogRpc[]) {
    if (!l.topics || l.topics.length < 3 || !l.transactionHash) continue;
    const from = alamatDariTopik(l.topics[1]!), to = alamatDariTopik(l.topics[2]!);
    if (from === to) continue;
    let jumlah = 0n;
    try { jumlah = l.data && l.data !== "0x" ? BigInt(l.data) : 0n; } catch { continue; }
    transfers.push({ tx: l.transactionHash, idx: parseInt(l.logIndex ?? "0", 16) || 0, from, to, jumlah });
  }

  // vault: dari kv, pair_address, atau hub; bila pair tidak menghasilkan klasifikasi padahal transfer ramai → pakai hub
  const kunciVault = `mikro_vault_${token.id}`;
  let vault: string | null = kvGet(kunciVault) ?? tebakVault(token, transfers);
  let kelas = vault ? klasifikasi(transfers, vault) : { beli: [], jual: [] };
  if (transfers.length >= 5 && kelas.beli.length + kelas.jual.length === 0) {
    const hub = hubTransfer(transfers);
    if (hub && hub !== vault) { vault = hub; kelas = klasifikasi(transfers, vault); }
  }
  if (vault && tulis) kvSet(kunciVault, vault);

  const dec = await desimalToken(token);
  let sumberHarga = "DB"; let harga: number | null = token.price_usd ?? null;
  try { const h = await hargaIndependen(token); if (h && h.harga > 0) { harga = h.harga; sumberHarga = h.nama; } } catch { /* DB */ }
  const keUsd = (j: bigint) => (harga && harga > 0 ? (Number(j) / 10 ** dec) * harga : 0);

  const pembeli = new Map<string, number>(), penjual = new Map<string, number>();
  let beliUsd = 0, jualUsd = 0, beliMaks = 0, jualMaks = 0;
  for (const b of kelas.beli) { const u = keUsd(b.jumlah); beliUsd += u; beliMaks = Math.max(beliMaks, u); pembeli.set(b.trader, (pembeli.get(b.trader) ?? 0) + u); }
  for (const j of kelas.jual) { const u = keUsd(j.jumlah); jualUsd += u; jualMaks = Math.max(jualMaks, u); penjual.set(j.trader, (penjual.get(j.trader) ?? 0) + u); }

  const db = getDb();
  const sudahBeli = db.prepare("SELECT n_beli FROM mikro_wallet WHERE token_id = ? AND wallet = ?");
  let pembeliUlang = 0;
  for (const w of pembeli.keys()) { const r = sudahBeli.get(token.id, w) as { n_beli: number } | undefined; if (r && r.n_beli > 0) pembeliUlang++; }
  const ts = Date.now();
  const ringkas: RingkasMikro = {
    tokenId: token.id, ts, blokDari: dari, blokSampai: sampai, harga, sumberHarga,
    beliUsd, jualUsd, nBeli: kelas.beli.length, nJual: kelas.jual.length,
    pembeliUnik: pembeli.size, pembeliBaru: pembeli.size - pembeliUlang, pembeliUlang, penjualUnik: penjual.size,
    beliMaksUsd: beliMaks, jualMaksUsd: jualMaks, nTransfer: transfers.length, vault, pembeli, penjual,
  };
  if (!tulis) return ringkas;

  const upsert = db.prepare(
    `INSERT INTO mikro_wallet (token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(token_id, wallet) DO UPDATE SET n_beli = n_beli + excluded.n_beli, usd_beli = usd_beli + excluded.usd_beli,
     n_jual = n_jual + excluded.n_jual, usd_jual = usd_jual + excluded.usd_jual, last_ts = excluded.last_ts`,
  );
  const simpan = db.transaction(() => {
    const nBeliPer = new Map<string, number>(), nJualPer = new Map<string, number>();
    for (const b of kelas.beli) nBeliPer.set(b.trader, (nBeliPer.get(b.trader) ?? 0) + 1);
    for (const j of kelas.jual) nJualPer.set(j.trader, (nJualPer.get(j.trader) ?? 0) + 1);
    for (const w of new Set([...pembeli.keys(), ...penjual.keys()])) upsert.run(token.id, w, nBeliPer.get(w) ?? 0, pembeli.get(w) ?? 0, nJualPer.get(w) ?? 0, penjual.get(w) ?? 0, ts, ts);
    db.prepare(
      `INSERT INTO mikro_token (token_id, ts, blok_dari, blok_sampai, harga, sumber_harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual,
       pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd, n_transfer, vault)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(token.id, ts, dari, sampai, harga, sumberHarga, token.liquidity_usd ?? null, token.holder_count ?? null, beliUsd, jualUsd,
      ringkas.nBeli, ringkas.nJual, ringkas.pembeliUnik, ringkas.pembeliBaru, ringkas.pembeliUlang, ringkas.penjualUnik, beliMaks, jualMaks, transfers.length, vault);
    kvSet(kunciBlok, String(sampai));
  });
  simpan();
  return ringkas;
}

let sibuk = false;
let tick = 0;
/** Dipanggil scheduler tiap 60 dtk. Token = posisi paper terbuka + yang baru tutup ≤ lanjutMenitSetelahTutup. */
export async function mikroTick(): Promise<void> {
  const cfg = getConfig().mikro;
  if (!cfg.aktif || sibuk) return;
  sibuk = true;
  const t0 = Date.now();
  try {
    const ids = new Map<number, "buka" | "lanjut">();
    for (const p of listOpenPositions()) ids.set(p.token_id, "buka");
    const batas = Date.now() - cfg.lanjutMenitSetelahTutup * 60_000;
    for (const r of getDb().prepare("SELECT DISTINCT token_id FROM positions WHERE status != 'OPEN' AND closed_at > ?").all(batas) as Array<{ token_id: number }>) {
      if (!ids.has(r.token_id)) ids.set(r.token_id, "lanjut");
    }
    const daftar = [...ids.entries()]
      .sort((a, b) => (a[1] === "buka" ? 0 : 1) - (b[1] === "buka" ? 0 : 1))
      .map(([id]) => getTokenById(id))
      .filter((t): t is TokenRow => !!t && cfg.chains.includes(t.chain) && /^0x[0-9a-fA-F]{40}$/.test(t.address))
      .slice(0, cfg.maksToken);
    let ok = 0, gagal = 0, transfer = 0;
    for (let i = 0; i < daftar.length; i += 3) {
      const hasil = await Promise.all(daftar.slice(i, i + 3).map((t) =>
        kumpulkanMikroToken(t, true).catch((err) => { logger.warn({ err: String(err).slice(0, 160) }, `mikro $${t.symbol ?? "?"} (${t.chain}) gagal`); return null; }),
      ));
      for (const h of hasil) { if (h) { ok++; transfer += h.nTransfer; } else gagal++; }
    }
    tick++;
    if (tick % 10 === 1) logger.info(`mikro: ${ok} token dikumpulkan, ${gagal} gagal, ${transfer} transfer, ${Date.now() - t0} ms`);
  } finally {
    sibuk = false;
  }
}
