// 🚫 CEK HONEYPOT ON-CHAIN (12 Okt 2026, boss: "ini scam top 10 holder 100% honeypot … apa ga bisa dicek ini beneran beli di on chain").
// LUCIA: 688 beli, hanya 2 alamat pernah menjual ke pool (kontrak token & dev); UNS: 6 beli, 1 penjual. Pembelian trader Fomo ASLI
// (USDC keluar lewat relayer Fomo), tetapi token tak bisa dijual. Cek: log Transfer token ±100 rb blok terakhir lewat node kita (bukan
// GMGN): beli = token keluar dari PoolManager V4, jual = token masuk ke PoolManager; penjual unik selain kontrak token ≤ 1 sementara
// beli ≥ 3 → HONEYPOT. Hasil di-cache 3 mnt per CA. Gagal baca = null (tidak dianggap aman, tidak dianggap honeypot).
import { getConfig } from "../config.js";

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const POOL_V4 = "0x8366a39c";
const cache = new Map<string, { pada: number; hasil: HasilHoneypot | null }>();
export interface HasilHoneypot { beli: number; jual: number; penjualLuar: number; honeypot: boolean }

/** FUNGSI MURNI: log Transfer → hitungan beli/jual & vonis. */
export function nilaiHoneypot(ca: string, logs: Array<{ topics: string[] }>): HasilHoneypot {
  const alamat = (t: string): string => "0x" + t.slice(26).toLowerCase();
  let beli = 0, jual = 0; const penjual = new Set<string>();
  for (const l of logs) {
    if (l.topics[0] !== TRANSFER || l.topics.length < 3) continue;
    const dari = alamat(l.topics[1]!), ke = alamat(l.topics[2]!);
    if (dari.startsWith(POOL_V4)) beli++;
    if (ke.startsWith(POOL_V4)) { jual++; if (dari !== ca.toLowerCase()) penjual.add(dari); }
  }
  return { beli, jual, penjualLuar: penjual.size, honeypot: beli >= 3 && penjual.size <= 1 };
}

export async function cekHoneypotEvm(chain: string, ca: string, now = Date.now()): Promise<HasilHoneypot | null> {
  if (chain !== "robinhood" || !/^0x[0-9a-fA-F]{40}$/.test(ca)) return null;
  const k = ca.toLowerCase(), c = cache.get(k);
  if (c && now - c.pada < 180_000) return c.hasil;
  const url = getConfig().fomoWallet.rpc.robinhood?.[0];
  if (!url) return null;
  const q = async (method: string, params: unknown[]): Promise<{ result?: unknown; error?: unknown }> =>
    (await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8_000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as { result?: unknown; error?: unknown };
  let hasil: HasilHoneypot | null = null;
  try {
    const b = parseInt(String((await q("eth_blockNumber", [])).result), 16);
    const logs: Array<{ topics: string[] }> = [];
    for (let s = b - 100_000; s < b; s += 10_000) {
      const r = await q("eth_getLogs", [{ address: ca, topics: [TRANSFER], fromBlock: "0x" + s.toString(16), toBlock: "0x" + Math.min(b, s + 9_999).toString(16) }]);
      if (r.error || !Array.isArray(r.result)) throw new Error("getLogs gagal");
      logs.push(...(r.result as Array<{ topics: string[] }>));
    }
    hasil = nilaiHoneypot(ca, logs);
  } catch { hasil = null; }
  cache.set(k, { pada: now, hasil });
  return hasil;
}

export const barisHoneypot = (h: HasilHoneypot): string =>
  `🚫 <b>HONEYPOT?</b> on-chain: ${h.beli} beli, hanya ${h.penjualLuar} alamat pernah bisa jual — JANGAN BELI`;

/** Sisipkan baris honeypot SESUDAH judul kartu (judul tetap baris pertama → jenis kartu_log tidak berubah). */
export const sisipHoneypot = (teks: string, h: HasilHoneypot | null): string => {
  if (!h?.honeypot) return teks;
  const i = teks.indexOf("\n");
  return i < 0 ? `${teks}\n${barisHoneypot(h)}` : `${teks.slice(0, i)}\n${barisHoneypot(h)}${teks.slice(i)}`;
};
