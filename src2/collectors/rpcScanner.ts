import { getConfig } from "../config.js";
import { kvGet, kvSet } from "../db/database.js";
import { logger } from "../util/logger.js";
import type { Chain, DiscoveredToken } from "./types.js";

// PEMINDAI RPC — membaca event pool baru LANGSUNG dari blockchain.
// Kelebihan dibanding API pihak ketiga (GMGN/GeckoTerminal):
//   • Tanpa rate limit ketat (RPC publik jauh lebih longgar)
//   • Menangkap SETIAP token baru, bukan sampel 30 teratas
//   • Terdeteksi begitu blok masuk, bukan menunggu indexer
// Dipakai untuk Robinhood Chain yang tidak diindeks GeckoTerminal.

const RPC_URL: Partial<Record<Chain, string>> = {
  robinhood: "https://rpc.mainnet.chain.robinhood.com",
};

// topic0 event pembuatan pool
const TOPIC_V3_POOL_CREATED = "0x783cca1c0412dd0d695e784568c96da2e9c22ff989357a2e8b1d9b2b4e6b7118";
const TOPIC_V2_PAIR_CREATED = "0x0d3648bd0f6ba80134a33ba9275ac585d9d315f0ad8355cddefde31afa28d0e9";

// Token kuotasi yang sudah dikenal — token BARU adalah sisi lain dari pasangan ini
const QUOTE_TOKENS = new Set(
  [
    "0x4200000000000000000000000000000000000006", // WETH kanonik L2
  ].map((a) => a.toLowerCase()),
);

interface RpcLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
}

let gagalBeruntun = 0;
let nonaktifSampai = 0;

async function rpc<T>(chain: Chain, method: string, params: unknown[]): Promise<T | null> {
  const url = RPC_URL[chain];
  if (!url || Date.now() < nonaktifSampai) return null;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { result?: T; error?: { message?: string } };
    if (j.error) throw new Error(j.error.message ?? "rpc error");
    gagalBeruntun = 0;
    return j.result ?? null;
  } catch (err) {
    gagalBeruntun++;
    if (gagalBeruntun >= 5) {
      nonaktifSampai = Date.now() + 15 * 60_000;
      gagalBeruntun = 0;
      logger.warn(`RPC ${chain} tidak bisa diakses — nonaktif 15 menit (butuh VPN AS untuk Robinhood Chain).`);
    } else {
      logger.debug({ err: String(err), chain, method }, "RPC gagal");
    }
    return null;
  }
}

// Alamat token dari topic (32 byte → 20 byte terakhir)
function alamatDariTopic(topic: string): string {
  return ("0x" + topic.slice(-40)).toLowerCase();
}

/** Baca pool baru dari blockchain sejak blok terakhir yang sudah dipindai. */
export async function scanNewPoolsRpc(chain: Chain): Promise<DiscoveredToken[]> {
  if (!RPC_URL[chain]) return [];

  const tinggiHex = await rpc<string>(chain, "eth_blockNumber", []);
  if (!tinggiHex) return [];
  const tinggi = parseInt(tinggiHex, 16);

  const kunci = `rpc_blok_terakhir_${chain}`;
  const tersimpan = Number(kvGet(kunci) ?? 0);
  // Pertama kali: mundur 5.000 blok. Selanjutnya: lanjut dari terakhir (maks 20.000
  // blok per putaran agar respons RPC tidak kebesaran).
  const dari = tersimpan > 0 ? Math.max(tersimpan + 1, tinggi - 20_000) : Math.max(0, tinggi - 5_000);
  if (dari > tinggi) return [];

  const hasil: DiscoveredToken[] = [];
  const terlihat = new Set<string>();

  for (const topic of [TOPIC_V3_POOL_CREATED, TOPIC_V2_PAIR_CREATED]) {
    const logs = await rpc<RpcLog[]>(chain, "eth_getLogs", [
      { fromBlock: "0x" + dari.toString(16), toBlock: "0x" + tinggi.toString(16), topics: [topic] },
    ]);
    if (!logs) continue;

    for (const log of logs) {
      // topics[1] & topics[2] = token0 & token1
      const t0 = log.topics[1] ? alamatDariTopic(log.topics[1]) : null;
      const t1 = log.topics[2] ? alamatDariTopic(log.topics[2]) : null;
      if (!t0 || !t1) continue;
      // Token BARU = sisi yang bukan token kuotasi
      const baru = QUOTE_TOKENS.has(t0) ? t1 : QUOTE_TOKENS.has(t1) ? t0 : t0;
      if (terlihat.has(baru)) continue;
      terlihat.add(baru);
      hasil.push({ chain, address: baru, source: "rpc:pool-baru" });
    }
  }

  kvSet(kunci, String(tinggi));
  if (hasil.length > 0) {
    logger.info(`RPC ${chain}: ${hasil.length} token baru dari blok ${dari}–${tinggi}`);
  }
  return hasil;
}

/** Ambil metadata token (nama, simbol, desimal) langsung dari kontrak. */
export async function fetchTokenMetaRpc(
  chain: Chain,
  address: string,
): Promise<{ symbol?: string; name?: string; decimals?: number } | null> {
  if (!RPC_URL[chain]) return null;
  // selector: symbol()=0x95d89b41, name()=0x06fdde03, decimals()=0x313ce567
  const panggil = async (data: string): Promise<string | null> =>
    rpc<string>(chain, "eth_call", [{ to: address, data }, "latest"]);

  const [symHex, nameHex, decHex] = await Promise.all([
    panggil("0x95d89b41"),
    panggil("0x06fdde03"),
    panggil("0x313ce567"),
  ]);

  const decodeString = (hex: string | null): string | undefined => {
    if (!hex || hex.length < 130) return undefined;
    try {
      const panjang = parseInt(hex.slice(66, 130), 16);
      if (!panjang || panjang > 200) return undefined;
      const isi = hex.slice(130, 130 + panjang * 2);
      const teks = Buffer.from(isi, "hex").toString("utf8").replace(/\u0000/g, "").trim();
      return teks || undefined;
    } catch {
      return undefined;
    }
  };

  const meta = {
    symbol: decodeString(symHex),
    name: decodeString(nameHex),
    decimals: decHex ? parseInt(decHex, 16) : undefined,
  };
  return meta.symbol || meta.name ? meta : null;
}

export function rpcTersedia(chain: Chain): boolean {
  return !!RPC_URL[chain] && Date.now() >= nonaktifSampai;
}
