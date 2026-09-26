import { getConfig } from "../config.js";
import { kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { catatRpc, hematUrut } from "../util/kreditRpc.js";
import { getTokenById, setTokenPrice, type HargaRagu, type TokenRow } from "../db/repos.js";
import { fetchKlineOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
import { hargaNativeUsd } from "./gmgnTrade.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata / laporan profit → tetap masuk chat utama mode ringkas
import { logger } from "../util/logger.js";
import { KECCAK_OK, hexDari, hexKe, keccak256 } from "../util/keccak.js";

// ============================================================================
// PENJAGA HARGA — penyelesai "harga ragu" (user 5 Sep 2026 19:10: umpan DexScreener rusak tidak boleh
// memicu jual saat live; 20:05: "kalau memang naik 3× harus langsung, jangan nunggu 2 menit — cari
// kebenarannya"). Lapisan DB (repos.saringLonjakanHarga) menahan harga DexScreener yang melonjak > 3×
// tanpa dukungan likuiditas. Di sini kebenarannya dicari DALAM TICK YANG SAMA, berurutan sampai ada yang
// menjawab (masing-masing ≈ 0,2–0,5 dtk):
//   1. harga transaksi terakhir GMGN (/v1/token/info, TANPA cache)
//   2. candle 1 mnt GMGN tanpa cache — hanya candle yang tumpang tindih periode ragu
//   3. harga pool LANGSUNG DARI CHAIN lewat RPC (Uniswap/Pancake V2 getReserves, V3 slot0) — kebenaran
//      terakhir bila GMGN tidak menjawab (pool V4 Robinhood belum didukung: pool id bukan kontrak)
// Sumber ≈ harga baru → dipakai sekarang juga; ≈ harga lama → DexScreener ditolak (lengket, dicek ulang
// tiap 3 mnt, TIDAK pernah diterima sendiri untuk token berposisi); beda keduanya → pakai harga sumber.
// Tidak ada sumber → tunda (harga lama tetap dipakai; posisi tidak dijual dari angka yang belum pasti).
// ============================================================================

export type HasilRagu = "tidak-ragu" | "diterima" | "ditolak" | "gmgn" | "tunda";

export function hargaRagu(id: number): HargaRagu | null {
  return kvGetJson<HargaRagu | null>(`harga_ragu_${id}`, null);
}

const dekat = (a: number, b: number) => a > 0 && b > 0 && Math.abs(Math.log(a / b)) < Math.log(2);

// --- harga pool langsung dari chain -------------------------------------------------------------
const RPC_BAWAAN: Record<string, string[]> = {
  robinhood: ["https://rpc.mainnet.chain.robinhood.com"],
  bsc: ["https://rpc-bsc.48.club", "https://bsc.drpc.org"],
  base: ["https://mainnet.base.org"],
  // Arc mainnet 16 Sep 2026: keduanya menjawab chain id 5042 & gas 20 gwei (diuji 16 Sep pagi)
  arc: ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"],
};
const QUOTE: Record<string, Record<string, "native" | "stable">> = {
  robinhood: { "0x0bd7d308f8e1639fab988df18a8011f41eacad73": "native", "0x5fc5360d0400a0fd4f2af552add042d716f1d168": "stable" },
  bsc: {
    "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": "native", "0x55d398326f99059ff775485246999027b3197955": "stable",
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": "stable", "0xe9e7cea3dedca5984780bafc599bd69add087d56": "stable", "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d": "stable",
  },
  base: { "0x4200000000000000000000000000000000000006": "native", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "stable" },
  // Arc: USDC ERC-20 (6 desimal) dan native 0x0 (18 desimal) = USDC; usdQuote native → hargaNativeUsd(arc) = 1
  arc: { "0x3600000000000000000000000000000000000000": "stable", "0x0000000000000000000000000000000000000000": "native" },
};

/** eth_call: null = kontrak menolak (revert / bukan fungsi ini); MELEMPAR bila semua RPC gagal secara
 *  transport (timeout, 429) — agar pemanggil tidak menyimpan nilai bawaan yang salah ke cache. */
async function ethCall(chain: string, to: string, data: string): Promise<string | null> {
  // Alchemy (config) dulu, lalu RPC publik sebagai cadangan bila Alchemy terganggu (6 Sep 2026: sebelumnya
  // tanpa cadangan — pool "tidak menjawab" padahal RPC publik hidup)
  // 27 Sep 2026: QuickNode (berbayar) paling akhir — gratis dulu (util/kreditRpc.ts)
  const urls = hematUrut([...new Set([...(getConfig().fomoWallet.rpc[chain] ?? []), ...(RPC_BAWAAN[chain] ?? [])])]);
  let terakhir: unknown = null;
  for (const url of urls) {
    try {
      catatRpc(url, "http");
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
        signal: AbortSignal.timeout(4000),
      });
      const j = (await res.json()) as { result?: string; error?: { message?: string } };
      if (j.error) {
        if (/revert|execution|invalid opcode|out of gas/i.test(j.error.message ?? "")) return null; // kontrak menolak
        terakhir = new Error(j.error.message ?? "rpc error"); // batas/gangguan RPC → coba URL berikutnya
        continue;
      }
      if (typeof j.result !== "string" || j.result === "0x") return null;
      return j.result;
    } catch (err) {
      terakhir = err;
    }
  }
  throw terakhir ?? new Error("rpc gagal");
}
const alamatDari = (word: string) => "0x" + word.slice(-40).toLowerCase();
const cachePool = new Map<string, { t0: string; t1: string; d0: number; d1: number }>();

// Uniswap V4: pool = id bytes32 di kontrak tunggal PoolManager; slot0 dibaca lewat extsload pada slot
// keccak256(poolId ‖ uint256(6)) (StateLibrary.POOLS_SLOT = 6); sqrtPriceX96 = 160 bit terendah.
const POOL_MANAGER_V4: Record<string, string> = {
  robinhood: "0x8366a39cc670b4001a1121b8f6a443a643e40951", // emitter event Swap V4 di semua struk beli Robinhood
  bsc: "0x28e2ea090877bf75740558f6bfb36a5ffee9e9df",
  base: "0x498581ff718922c3f8e6a244956af099b2652b2b",
  arc: "0x8366a39cc670b4001a1121b8f6a443a643e40951", // UniswapX playbook Arc (sama dengan Robinhood)
};
const cacheDesimal = new Map<string, number>();
async function desimal(chain: string, alamat: string): Promise<number> {
  if (alamat === "0x0000000000000000000000000000000000000000") return 18;
  const k = `${chain}:${alamat}`;
  const c = cacheDesimal.get(k);
  if (c !== undefined) return c;
  const r = await ethCall(chain, alamat, "0x313ce567"); // melempar bila RPC gagal → tidak di-cache
  if (!r) throw new Error(`decimals() ${alamat.slice(0, 10)} tidak terbaca`);
  const d = parseInt(r, 16);
  if (!Number.isFinite(d) || d > 36) throw new Error(`decimals() ${alamat.slice(0, 10)} janggal: ${r.slice(0, 20)}`);
  cacheDesimal.set(k, d);
  return d;
}

// Quote token pool V4 di-cache kv mikro_quote_<chain>_<token> 24 jam (10 Sep 2026, watchlist mikro: puluhan token
// per menit tidak boleh masing-masing memukul DexScreener; quote sebuah pool tidak pernah berubah).
const CACHE_QUOTE_MS = 24 * 3600e3;
async function quoteDexScreener(chain: string, token: string, pairId: string): Promise<string | null> {
  const kunci = `mikro_quote_${chain}_${token.toLowerCase()}`;
  const c = kvGetJson<{ quote?: string; pair?: string; pada?: number } | null>(kunci, null);
  if (c && c.quote && c.pair === pairId.toLowerCase() && Date.now() - Number(c.pada ?? 0) < CACHE_QUOTE_MS) return c.quote;
  if (chain === "arc") {
    // Radar Arc (arcRadar.ts) sudah memetakan pool → sisi & bentuk USDC di tabel arc_pool: tanpa panggilan jaringan
    try {
      const { getDb } = await import("../db/database.js");
      const r = getDb().prepare("SELECT usdc_dec, token FROM arc_pool WHERE id = ? AND token IS NOT NULL").get(pairId.toLowerCase()) as { usdc_dec: number | null; token: string } | undefined;
      if (r && r.usdc_dec !== null && r.token.toLowerCase() === token.toLowerCase()) {
        const quote = r.usdc_dec === 18 ? "0x0000000000000000000000000000000000000000" : "0x3600000000000000000000000000000000000000";
        kvSetJson(kunci, { quote, pair: pairId.toLowerCase(), pada: Date.now() });
        return quote;
      }
    } catch { /* tabel belum ada / DB sibuk → jatuh ke Gecko */ }
    // DexScreener belum mengindeks Arc → quote token pool dari GeckoTerminal (sisi yang bukan token kita)
    try {
      const res = await fetch(`https://api.geckoterminal.com/api/v2/networks/arc/pools/${pairId}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
      const j = (await res.json()) as { data?: { relationships?: { base_token?: { data?: { id?: string } }; quote_token?: { data?: { id?: string } } } } };
      const b = j.data?.relationships?.base_token?.data?.id?.replace(/^arc_/, "").toLowerCase();
      const q = j.data?.relationships?.quote_token?.data?.id?.replace(/^arc_/, "").toLowerCase();
      const quote = b === token.toLowerCase() ? q : b;
      if (quote) kvSetJson(kunci, { quote, pair: pairId.toLowerCase(), pada: Date.now() });
      return quote ?? null;
    } catch {
      return null;
    }
  }
  try {
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${token}`, { signal: AbortSignal.timeout(4000) });
    const pairs = (await res.json()) as Array<{ pairAddress?: string; quoteToken?: { address?: string } }>;
    const p = pairs.find((x) => String(x.pairAddress).toLowerCase() === pairId.toLowerCase()) ?? pairs[0];
    const quote = p?.quoteToken?.address ? p.quoteToken.address.toLowerCase() : null;
    if (quote) kvSetJson(kunci, { quote, pair: pairId.toLowerCase(), pada: Date.now() });
    return quote;
  } catch {
    return null;
  }
}

/** Harga USD token quote: stable = 1; ETH/BNB asli/wrapped = harga native; lainnya (mis. saham tokenized DJT/SPCX
 *  yang jadi quote di Robinhood) = harga terakhir GMGN, cadangan DexScreener. */
async function usdQuote(chain: string, quote: string): Promise<number | null> {
  const jenis = quote === "0x0000000000000000000000000000000000000000" ? "native" : (QUOTE[chain] ?? {})[quote];
  if (jenis === "stable") return 1;
  if (jenis === "native") return (await hargaNativeUsd(chain as Chain)) ?? null;
  try {
    const info = await fetchTokenInfo(chain as Chain, quote, 60_000);
    if (info?.price && info.price > 0) return info.price;
  } catch { /* cadangan */ }
  try {
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${quote}`, { signal: AbortSignal.timeout(4000) });
    const pairs = (await res.json()) as Array<{ priceUsd?: string }>;
    const p = Number(pairs[0]?.priceUsd);
    return p > 0 ? p : null;
  } catch {
    return null;
  }
}

async function hargaPoolV4(chain: string, poolId: string, token: string): Promise<number | null> {
  const pm = POOL_MANAGER_V4[chain];
  if (!pm || !KECCAK_OK) return null;
  const T = token.toLowerCase();
  const quote = await quoteDexScreener(chain, token, poolId);
  if (!quote) return null;
  // currency0 = alamat lebih kecil (ETH asli 0x0 selalu currency0)
  const tokenAdalah0 = BigInt(T) < BigInt(quote);
  const slotBytes = keccak256(hexKe(poolId.replace(/^0x/, "").padStart(64, "0") + "6".padStart(64, "0")));
  const word = await ethCall(chain, pm, "0x1e2eaeaf" + hexDari(slotBytes).slice(2)); // extsload(bytes32)
  if (!word || word.length < 66) return null;
  const sqrt = Number(BigInt("0x" + word.slice(2, 66)) & ((1n << 160n) - 1n));
  if (!(sqrt > 0)) return null;
  const p = (sqrt / 2 ** 96) ** 2; // currency1 mentah per currency0 mentah
  const [dT, dQ] = await Promise.all([desimal(chain, T), desimal(chain, quote)]);
  // p = raw currency1 per raw currency0. Token = currency0: harga = p·10^(dT−dQ); token = currency1:
  // harga = (1/p)·10^(dT−dQ) — keduanya eksponen dT−dQ ($pons 5 Sep: USDG 6 desimal, tanda terbalik → 1e-24×)
  const hargaDalamQuote = (tokenAdalah0 ? p : 1 / p) * 10 ** (dT - dQ);
  if (!Number.isFinite(hargaDalamQuote) || hargaDalamQuote <= 0) return null;
  const uq = await usdQuote(chain, quote);
  return uq && uq > 0 ? hargaDalamQuote * uq : null;
}

/** Harga token dalam USD langsung dari pool (V2 getReserves / V3 slot0 / V4 extsload). null bila tidak didukung/gagal. */
export async function hargaPoolOnChain(chain: string, pair: string, token: string): Promise<number | null> {
  if (/^0x[0-9a-fA-F]{64}$/.test(pair)) return hargaPoolV4(chain, pair, token);
  if (!/^0x[0-9a-fA-F]{40}$/.test(pair)) return null;
  const T = token.toLowerCase();
  let meta = cachePool.get(pair);
  if (!meta) {
    const [r0, r1] = await Promise.all([ethCall(chain, pair, "0x0dfe1681"), ethCall(chain, pair, "0xd21220a7")]);
    if (!r0 || !r1 || r0.length < 66 || r1.length < 66) return null;
    const t0 = alamatDari(r0.slice(2, 66)), t1 = alamatDari(r1.slice(2, 66));
    const [d0, d1] = await Promise.all([desimal(chain, t0), desimal(chain, t1)]); // melempar bila gagal → tidak di-cache
    meta = { t0, t1, d0, d1 };
    cachePool.set(pair, meta);
  }
  const tokenAdalah0 = meta.t0 === T;
  const lawan = tokenAdalah0 ? meta.t1 : meta.t0;
  if (!tokenAdalah0 && meta.t1 !== T) return null; // bukan pool token ini
  let hargaDalamQuote: number | null = null;
  const slot0 = await ethCall(chain, pair, "0x3850c7bd"); // Uniswap V3 slot0()
  if (slot0 && slot0.length >= 66) {
    const sqrt = Number(BigInt("0x" + slot0.slice(2, 66)));
    const p = (sqrt / 2 ** 96) ** 2; // token1 mentah per token0 mentah
    hargaDalamQuote = tokenAdalah0 ? p * 10 ** (meta.d0 - meta.d1) : (1 / p) * 10 ** (meta.d1 - meta.d0);
  } else {
    const res = await ethCall(chain, pair, "0x0902f1ac"); // V2 getReserves()
    if (!res || res.length < 130) return null;
    const r0 = Number(BigInt("0x" + res.slice(2, 66))) / 10 ** meta.d0;
    const r1 = Number(BigInt("0x" + res.slice(66, 130))) / 10 ** meta.d1;
    if (r0 <= 0 || r1 <= 0) return null;
    hargaDalamQuote = tokenAdalah0 ? r1 / r0 : r0 / r1;
  }
  if (!hargaDalamQuote || !Number.isFinite(hargaDalamQuote)) return null;
  const uq = await usdQuote(chain, lawan);
  return uq && uq > 0 ? hargaDalamQuote * uq : null;
}

// --- sumber independen ----------------------------------------------------------------------
async function sumberHarga(token: TokenRow, sejak: number): Promise<Array<{ nama: string; harga: number }>> {
  const hasil: Array<{ nama: string; harga: number }> = [];
  // urutan kepercayaan: pool on-chain (kebenaran mutlak) → harga transaksi terakhir GMGN → candle GMGN
  if (token.pair_address) {
    try {
      const h = await hargaPoolOnChain(token.chain, token.pair_address, token.address);
      if (h) hasil.push({ nama: "pool on-chain", harga: h });
    } catch { /* lanjut */ }
  }
  try {
    const info = await fetchTokenInfo(token.chain as Chain, token.address, 0);
    if (info?.price && info.price > 0) hasil.push({ nama: "harga terakhir GMGN", harga: info.price });
  } catch { /* lanjut */ }
  try {
    const candles = await fetchKlineOpen(token.chain as Chain, token.address, "1m", 3, 0);
    const relevan = candles.filter((c) => c.close > 0 && c.ts * 1000 >= sejak - 60_000);
    const c = relevan[relevan.length - 1];
    if (c) hasil.push({ nama: "candle GMGN", harga: c.close });
  } catch { /* lanjut */ }
  return hasil;
}

const cacheIndependen = new Map<number, { pada: number; hasil: { nama: string; harga: number } | null }>();
const jauh = (a: number, b: number, kali: number) => a > 0 && b > 0 && Math.abs(Math.log(a / b)) >= Math.log(kali);
/** Satu harga independen tercepat (cache 5 dtk per token). null = tidak ada sumber yang menjawab.
 *  Pool on-chain yang berbeda > 10× dari harga DB DAN dari harga GMGN dianggap salah baca (decimals/pair) → dibuang. */
export async function hargaIndependen(token: TokenRow): Promise<{ nama: string; harga: number } | null> {
  const c = cacheIndependen.get(token.id);
  if (c && Date.now() - c.pada < 5000) return c.hasil;
  let hasil: { nama: string; harga: number } | null = null;
  const db = token.price_usd ?? 0;
  if (token.pair_address) {
    try { const h = await hargaPoolOnChain(token.chain, token.pair_address, token.address); if (h) hasil = { nama: "pool on-chain", harga: h }; } catch { /* lanjut */ }
  }
  if (hasil && db > 0 && jauh(hasil.harga, db, 10)) {
    // Pool bertentangan jauh dengan DB ($pons 5 Sep: pembacaan V4 6,7e-29 vs 6,7e-5). Pencilan seperti ini
    // hanya boleh dipakai bila GMGN membenarkannya (≤ 10× dari pool); GMGN ≈ DB atau GMGN tak menjawab →
    // pool dibuang (jangan pernah menulis harga pencilan yang tak terverifikasi ke DB).
    let g: number | null = null;
    try {
      const info = await fetchTokenInfo(token.chain as Chain, token.address, 0);
      g = info?.price && info.price > 0 ? info.price : null;
    } catch { /* g null */ }
    if (g && !jauh(g, hasil.harga, 10)) {
      // GMGN setuju dengan pool → DB yang salah; pool dipakai
    } else {
      logger.warn(`Penjaga harga $${token.symbol ?? "?"}: pool on-chain ${hasil.harga} bertentangan dengan DB ${db}${g ? ` & GMGN ${g}` : " (GMGN tak menjawab)"} — pool diabaikan`);
      hasil = g ? { nama: "harga terakhir GMGN", harga: g } : null;
      if (!hasil) { cacheIndependen.set(token.id, { pada: Date.now(), hasil: null }); return null; }
    }
  }
  if (!hasil) {
    try { const info = await fetchTokenInfo(token.chain as Chain, token.address, 0); if (info?.price && info.price > 0) hasil = { nama: "harga terakhir GMGN", harga: info.price }; } catch { /* lanjut */ }
  }
  if (!hasil) {
    try {
      const candles = await fetchKlineOpen(token.chain as Chain, token.address, "1m", 2, 0);
      const c = candles.filter((x) => x.close > 0 && Date.now() - x.ts * 1000 < 3 * 60_000).pop();
      if (c) hasil = { nama: "candle GMGN", harga: c.close };
    } catch { /* lanjut */ }
  }
  cacheIndependen.set(token.id, { pada: Date.now(), hasil });
  return hasil;
}

// --- LAST LOOK: pemeriksaan terakhir sebelum jual/beli yang dipicu harga -------------------------
// Tinjauan silang 5 Sep 20:40: semua lubang lapisan pemasukan (restart > 10 mnt, baris token baru,
// penerimaan sendiri, setTokenPrice cadangan) tertutup oleh SATU pemeriksaan di titik konsumsi: sesaat
// sebelum eksekusi, harga pemicu dibandingkan dengan harga independen; bertentangan > 2× → eksekusi
// dibatalkan tick ini, harga independen dipakai, DexScreener ditandai ragu.
export async function lastLook(
  token: TokenRow,
  hargaPemicu: number,
  alasan: string,
  syarat?: (nyata: number) => boolean, // syarat pemicu harus juga terpenuhi oleh harga independen (mis. SL: nyata ≤ SL)
  tandaiRagu = true, // false untuk harga MASUK: pembuka posisi memakai harga pool sendiri, DexScreener tak perlu "diragukan"
): Promise<{ ok: boolean; nyata?: number; nama?: string }> {
  const src = await hargaIndependen(token);
  if (!src) { logger.debug(`Last look $${token.symbol ?? "?"} (${alasan}): tidak ada sumber independen — lanjut`); return { ok: true }; }
  if (dekat(src.harga, hargaPemicu)) {
    if (syarat && !syarat(src.harga)) {
      logger.info(`Last look $${token.symbol ?? "?"}: ${alasan} ditunda — harga nyata ${src.nama} ${src.harga.toPrecision(4)} belum memenuhi syarat pemicu (DexScreener ${hargaPemicu.toPrecision(4)})`);
      return { ok: false, nyata: src.harga, nama: src.nama };
    }
    return { ok: true, nyata: src.harga, nama: src.nama };
  }
  // Hanya harga pool on-chain yang cukup pasti untuk MENIMPA harga DB; GMGN/candle bisa tertinggal
  if (src.nama === "pool on-chain") setTokenPrice(token.id, src.harga, Date.now());
  if (!tandaiRagu) {
    // Jalur MASUK (6 Sep 2026 02:20, $FSD): F membuka di harga pool, tapi tanda "ragu" yang ditinggalkan di sini
    // membuat F4/FF untuk token yang sama ditolak 3 menit ("harga sedang diragukan") tanpa log — F4 live tak
    // pernah masuk. Pembuka posisi memakai harga pool sendiri; cukup kembalikan hasilnya.
    logger.info(`Last look $${token.symbol ?? "?"}: ${alasan} — DexScreener ${hargaPemicu.toPrecision(4)} vs ${src.nama} ${src.harga.toPrecision(4)}, pakai ${src.nama}`);
    return { ok: false, nyata: src.harga, nama: src.nama };
  }
  const ragu = hargaRagu(token.id);
  kvSetJson(`harga_ragu_${token.id}`, {
    harga: hargaPemicu, sisi: hargaPemicu > src.harga ? "naik" : "turun", n: (ragu?.n ?? 0) + 1, sejak: ragu?.sejak ?? Date.now(),
    ditolakOleh: src.nama, ditolakSampai: Date.now() + 3 * 60_000,
  } satisfies HargaRagu);
  const kunciNotif = `lastlook_notif_${token.id}`;
  if (Date.now() - Number(kvGet(kunciNotif) ?? 0) > 30 * 60_000) {
    kvSet(kunciNotif, String(Date.now()));
    notify(`🛡 Last look $${token.symbol ?? "?"} (${token.chain}): ${alasan} DIBATALKAN — harga pemicu ${hargaPemicu.toPrecision(3)} vs ${src.nama} ${src.harga.toPrecision(3)} (${(hargaPemicu / src.harga).toExponential(1)}×). Harga independen dipakai, umpan DexScreener ditandai ragu.`);
  }
  logger.warn(`Last look $${token.symbol ?? "?"}: ${alasan} dibatalkan, pemicu ${hargaPemicu} vs ${src.nama} ${src.harga}`);
  return { ok: false, nyata: src.harga, nama: src.nama };
}

// --- penyelesaian harga ragu ---------------------------------------------------------------------
export async function selesaikanHargaRagu(id: number): Promise<HasilRagu> {
  const ragu = hargaRagu(id);
  if (!ragu) return "tidak-ragu";
  if (ragu.ditolakSampai && ragu.ditolakSampai > Date.now()) return "ditolak";
  const token = getTokenById(id);
  if (!token) return "tunda";
  const sym = token.symbol ?? "?";
  const lama = token.price_usd ?? 0;
  const sumber = await sumberHarga(token, ragu.sejak);
  if (!hargaRagu(id)) return "tidak-ragu"; // sudah dihapus jalur lain selama menunggu (balapan batas waktu)
  if (sumber.length === 0) return "tunda";
  // 1) ada sumber yang membenarkan harga baru → pakai SEKARANG
  const setuju = sumber.find((s) => dekat(s.harga, ragu.harga));
  if (setuju) {
    setTokenPrice(id, ragu.harga, Date.now());
    kvDel(`harga_ragu_${id}`);
    logger.info(`Penjaga harga $${sym}: lonjakan ke ${ragu.harga.toPrecision(4)} dibenarkan ${setuju.nama} (${setuju.harga.toPrecision(4)}) — dipakai`);
    return "diterima";
  }
  const tolakSampai = Date.now() + 3 * 60_000;
  const terpercaya = sumber.find((s) => s.nama === "pool on-chain") ?? sumber[0]!;
  // 2) sumber membenarkan harga LAMA → DexScreener rusak, tolak; harga sumber tetap dipakai bila bergeser > 15%
  //    (posisi tidak boleh beku di harga lama saat token benar-benar turun/naik pelan)
  const bantah = sumber.find((s) => lama > 0 && dekat(s.harga, lama));
  if (bantah) {
    if (Math.abs(Math.log(terpercaya.harga / lama)) > Math.log(1.15)) setTokenPrice(id, terpercaya.harga, Date.now());
    kvSetJson(`harga_ragu_${id}`, { ...ragu, ditolakOleh: bantah.nama, ditolakSampai: tolakSampai });
    const kunciNotif = `harga_ragu_notif_${id}`;
    if (Date.now() - Number(kvGet(kunciNotif) ?? 0) > 30 * 60_000) {
      kvSet(kunciNotif, String(Date.now()));
      notify(`⚠️ Penjaga harga $${sym} (${token.chain}): DexScreener melaporkan ${ragu.harga.toPrecision(3)} (${(ragu.harga / lama).toExponential(1)}× dari ${lama.toPrecision(3)}), ${bantah.nama} tetap ${bantah.harga.toPrecision(3)} — umpan DexScreener diabaikan. Tidak ada jual otomatis dari angka ini.`);
    }
    logger.warn(`Penjaga harga $${sym}: DexScreener ${ragu.harga} ditolak, ${bantah.nama} ${bantah.harga} ≈ harga lama ${lama}`);
    return "ditolak";
  }
  // 3) sumber beda dari keduanya → pakai sumber (pool on-chain paling dipercaya), DexScreener tetap dicurigai
  setTokenPrice(id, terpercaya.harga, Date.now());
  kvSetJson(`harga_ragu_${id}`, { ...ragu, ditolakOleh: terpercaya.nama, ditolakSampai: tolakSampai });
  logger.warn(`Penjaga harga $${sym}: DexScreener ${ragu.harga} vs lama ${lama} vs ${terpercaya.nama} ${terpercaya.harga} — pakai ${terpercaya.nama}`);
  return "gmgn";
}

/** Selesaikan semua token ragu dalam daftar, dengan batas waktu total agar pantauan posisi tidak tertahan. */
export async function selesaikanSemuaRagu(ids: Iterable<number>, batasMs = 8000): Promise<void> {
  const daftar = [...ids].filter((id) => {
    const r = hargaRagu(id);
    return r !== null && !(r.ditolakSampai && r.ditolakSampai > Date.now());
  });
  if (daftar.length === 0) return;
  await Promise.race([
    Promise.allSettled(daftar.map((id) => selesaikanHargaRagu(id))),
    new Promise<void>((r) => setTimeout(r, batasMs)),
  ]);
}
