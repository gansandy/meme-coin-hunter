// PEMANTAU NAMA TOKEN BARU DI ARC (user 16 Sep 2026: "kalau ada token baru di ARC bernama aka / akafun /
// aka.fun beri tahu aku SECEPAT MUNGKIN").
//
// Sumber tercepat = rantai itu sendiri, bukan GeckoTerminal (yang tertinggal menit-an dan sering 429):
// setiap pool baru memancarkan event Initialize dari PoolManager V4 Arc. Topic0-nya diverifikasi langsung
// di rantai 16 Sep 2026 (0xdd466e…6438 = Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)),
// topics[2]/topics[3] = currency0/currency1. Token yang belum pernah dilihat dibaca simbol & namanya lewat
// eth_call BATCH (RPC Arc menerima array JSON-RPC: 12 token = 1 permintaan HTTP), lalu dicocokkan dengan
// daftar kata yang diminta user. Kecocokan → kartu ke grup ARC seketika.
//
// Arc melahirkan ±1 pool baru per detik pada hari peluncuran, jadi semua token disimpan ke tabel tokens
// supaya tidak dibaca ulang tiap tick.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { upsertToken } from "../db/repos.js";
import { notifyArc } from "../events.js";
import { logger } from "../util/logger.js";

const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const TOPIC_INITIALIZE = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";
const SEL_SYMBOL = "0x95d89b41";
const SEL_NAME = "0x06fdde03";
const KV_BLOK = "arc_nama_blok";
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface LogRpc { topics: string[]; data: string; transactionHash: string; blockNumber: string }
interface JawabanRpc { id: number; result?: string; error?: { message?: string } }

async function rpcSatu<T>(method: string, params: unknown[], percobaan = 0): Promise<T> {
  const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(25_000) });
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) {
    const pesan = j.error.message ?? "rpc error";
    if (/rate limit|internal error|timeout/i.test(pesan) && percobaan < 4) { await tidur(1500 * (percobaan + 1)); return rpcSatu<T>(method, params, percobaan + 1); }
    throw new Error(pesan);
  }
  return j.result as T;
}

/** eth_call banyak token dalam SATU permintaan HTTP (array JSON-RPC). */
async function rpcBatch(panggilan: Array<{ to: string; data: string }>): Promise<Array<string | null>> {
  if (panggilan.length === 0) return [];
  const body = panggilan.map((p, i) => ({ jsonrpc: "2.0", id: i, method: "eth_call", params: [{ to: p.to, data: p.data }, "latest"] }));
  try {
    const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
    const j = (await r.json()) as JawabanRpc[] | JawabanRpc;
    const arr = Array.isArray(j) ? j : [j];
    const out: Array<string | null> = new Array(panggilan.length).fill(null);
    for (const x of arr) if (typeof x.id === "number" && x.result) out[x.id] = x.result;
    return out;
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-nama: batch eth_call gagal");
    return new Array(panggilan.length).fill(null);
  }
}

/** ABI string (offset, panjang, isi) — token lama memakai bytes32, ditangani sebagai cadangan. */
export function bacaStringAbi(hex: string | null): string | null {
  if (!hex || hex === "0x") return null;
  const b = hex.replace(/^0x/, "");
  try {
    if (b.length >= 128) {
      const panjang = parseInt(b.slice(64, 128), 16);
      if (Number.isFinite(panjang) && panjang > 0 && panjang <= 256) {
        const teks = Buffer.from(b.slice(128, 128 + panjang * 2), "hex").toString("utf8").replace(/\0/g, "").trim();
        if (teks) return teks;
      }
    }
    const teks = Buffer.from(b, "hex").toString("utf8").replace(/\0/g, "").trim();
    return teks || null;
  } catch { return null; }
}

const normal = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Cocok bila simbol/nama sama persis dengan kata pantauan, atau memuatnya sebagai kata utuh. */
export function cocokNamaArc(symbol: string | null, name: string | null, kata: string[]): string | null {
  const s = normal(symbol), n = normal(name);
  const kataNama = (name ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const kataSym = (symbol ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const kRaw of kata) {
    const k = normal(kRaw);
    if (!k) continue;
    if (s === k || n === k) return kRaw;
    if (kataNama.includes(k) || kataSym.includes(k)) return kRaw;
    if (k.length >= 5 && (s.includes(k) || n.includes(k))) return kRaw;
  }
  return null;
}

/** Job arc-nama: pool baru di rantai → token belum dikenal → simbol/nama → cocokkan daftar kata user. */
export async function arcNamaTick(): Promise<void> {
  const c = getConfig().arcNama;
  if (!c.aktif || c.kata.length === 0) return;
  const t0 = Date.now();
  const top = Number(await rpcSatu<string>("eth_blockNumber", []));
  const kursorLama = Number(kvGet(KV_BLOK) ?? 0);
  const dari = Math.max(kursorLama > 0 ? kursorLama + 1 : top - c.blokMaksMundur, top - c.blokMaksMundur);
  if (dari > top) return;

  // Event Initialize: rentang dipotong 2000 hasil oleh RPC → potong per 400 blok (±3 menit rantai)
  const kandidat = new Map<string, string>(); // alamat token → poolId
  for (let a = dari; a <= top; a += 400) {
    const b = Math.min(a + 399, top);
    let logs: LogRpc[] = [];
    try {
      logs = await rpcSatu<LogRpc[]>("eth_getLogs", [{ address: PM, topics: [TOPIC_INITIALIZE], fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16) }]);
    } catch (err) { logger.warn({ err: String(err), a, b }, "arc-nama: getLogs gagal"); continue; }
    for (const l of logs) {
      const poolId = l.topics[1] ?? "";
      for (const t of [l.topics[2], l.topics[3]]) {
        if (!t) continue;
        const addr = ("0x" + t.slice(-40)).toLowerCase();
        if (addr === USDC_ERC20 || /^0x0{40}$/.test(addr)) continue;
        if (!kandidat.has(addr)) kandidat.set(addr, poolId);
      }
    }
    await tidur(250);
  }
  kvSet(KV_BLOK, String(top));
  if (kandidat.size === 0) { logger.info(`arc-nama: tidak ada pool baru (${top - dari + 1} blok)`); return; }

  // Buang yang sudah pernah dibaca (tabel tokens)
  const db = getDb();
  const adaQ = db.prepare("SELECT 1 FROM tokens WHERE chain = 'arc' AND lower(address) = ? LIMIT 1");
  const baru = [...kandidat.keys()].filter((a) => adaQ.get(a) === undefined).slice(0, c.maksTokenPerTick);
  if (baru.length === 0) { logger.info(`arc-nama: ${kandidat.size} token pool baru, semuanya sudah dikenal`); return; }

  let cocokN = 0;
  for (let i = 0; i < baru.length; i += 12) {
    const potong = baru.slice(i, i + 12);
    const panggilan = potong.flatMap((t) => [{ to: t, data: SEL_SYMBOL }, { to: t, data: SEL_NAME }]);
    const hasil = await rpcBatch(panggilan);
    for (let k = 0; k < potong.length; k++) {
      const alamat = potong[k]!;
      const symbol = bacaStringAbi(hasil[k * 2] ?? null);
      const nama = bacaStringAbi(hasil[k * 2 + 1] ?? null);
      try { upsertToken({ chain: "arc", address: alamat, symbol, name: nama, source: "arc-nama" }); } catch { /* lanjut */ }
      const kena = cocokNamaArc(symbol, nama, c.kata);
      if (!kena) continue;
      const kunci = `arc_nama_kirim_${alamat}`;
      if (kvGet(kunci)) continue;
      kvSet(kunci, String(Date.now()));
      cocokN++;
      // Berapa banyak token bernama sama yang sudah kita lihat di Arc — 16 Sep 2026 ada belasan "AKA" tiruan
      let kembar = 0;
      try {
        kembar = (db.prepare("SELECT COUNT(*) n FROM tokens WHERE chain = 'arc' AND lower(symbol) = lower(?)").get(symbol ?? "") as { n: number }).n;
      } catch { kembar = 0; }
      notifyArc(
        `🚨 ARC TOKEN BARU COCOK "${kena}"\n` +
          `$${symbol ?? "?"}${nama && nama !== symbol ? ` — ${nama}` : ""}\n` +
          `Pool baru saja dibuat di Uniswap V4 Arc. Belum ada harga/likuiditas terukur.\n` +
          (kembar > 1 ? `⚠️ Ini token ke-${kembar} bernama "${symbol}" yang kami lihat di Arc — banyak tiruan, cocokkan CA dengan akun resmi proyek sebelum beli.\n` : "") +
          `CA:\n\`${alamat}\``,
      );
      logger.info(`arc-nama: COCOK ${kena} → ${symbol ?? "?"} ${alamat}`);
    }
    await tidur(200);
  }
  logger.info(`arc-nama: ${kandidat.size} token dari pool baru, ${baru.length} dibaca namanya, ${cocokN} cocok, ${Math.round((Date.now() - t0) / 1000)} dtk`);
}
