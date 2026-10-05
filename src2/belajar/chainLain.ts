// KARTU ⛓ CHAIN LAIN (5 Okt 2026, boss memilih opsi A sesudah $CLAUS terlewat): alert copyfomo dari chain yang BELUM didukung bot
// (mis. "⛓ chain ethereum" → chain null) dulu disimpan lalu diam — kartu Conviction/Top Tier/Konfluensi semuanya butuh chain kita.
// Contoh: $CLAUS (Ethereum) dibeli frankdegods $5k @MC $1,28 jt (06:16) & rodotfun $6,4k @MC $1,75 jt (06:20), 2,5 jam kemudian
// MC $2,47 jt — tanpa satu kartu pun; 24 jam itu 22 alert/10 token terbuang begitu. Kartu ini: ≥ 2 KOL terpantau beli CA yang sama
// dalam 2 jam ATAU pembelinya trader inti → data DexScreener saja (tanpa saringan holder/GMGN/rug — ditulis jelas). Hanya data.
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { REF_GMGN } from "../util/gmgnTautan.js";

/** FUNGSI MURNI: nama chain di teks alert copyfomo ("⛓  chain  ethereum") → huruf kecil, atau null. */
export function chainDariTeksAlert(teks: string): string | null {
  const m = String(teks ?? "").match(/⛓\s*chain\s+([A-Za-z0-9 ._-]{2,30})/i);
  return m ? m[1]!.trim().toLowerCase().replace(/\s+/g, " ") : null;
}
/** chain id DexScreener & slug GMGN untuk nama chain alert (yang dikenal; lainnya apa adanya / tanpa GMGN) */
const DS: Record<string, string> = { ethereum: "ethereum", eth: "ethereum", "bnb chain": "bsc", bnb: "bsc", polygon: "polygon", arbitrum: "arbitrum", avalanche: "avalanche", sui: "sui", tron: "tron", ton: "ton", monad: "monad", hyperevm: "hyperevm", abstract: "abstract", sonic: "sonic", unichain: "unichain" };
const GMGN: Record<string, string> = { ethereum: "eth", eth: "eth", tron: "tron", ton: "ton", monad: "monad" };

export interface PembeliChainLain { handle: string; usd: number | null; mc: number | null; pertama: number; inti: boolean }
export interface PasarChainLain { sym: string | null; mc: number | null; likuiditas: number | null; vol1j: number | null; vol24: number | null; lahir: number | null }
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usdK = (x: number | null | undefined): string => x === null || x === undefined || !Number.isFinite(x) || x <= 0 ? "?" : x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;

/** FUNGSI MURNI: layak kartu? ≥ 2 handle berbeda atau ada trader inti. */
export const layakKartuChainLain = (p: PembeliChainLain[]): boolean => p.length >= 2 || p.some((x) => x.inti);

/** FUNGSI MURNI: teks kartu (HTML Telegram). */
export function susunKartuChainLain(o: { ca: string; chain: string; symAlert: string; pembeli: PembeliChainLain[]; pasar: PasarChainLain | null; now: number }): string {
  const ds = DS[o.chain] ?? o.chain.replace(/\s+/g, ""), gm = GMGN[o.chain];
  const umur = o.pasar?.lahir ? (o.now - o.pasar.lahir) / 3_600_000 : null;
  return [
    `⛓ <b>CHAIN LAIN · $${esc(String(o.pasar?.sym ?? o.symAlert).toUpperCase())}</b> · ${esc(o.chain.toUpperCase())} — chain belum didukung penuh bot`,
    `👥 ${o.pembeli.length} KOL terpantau beli dalam 2 jam: ${o.pembeli.map((p) => `${esc(p.handle)}${p.inti ? " ★" : ""} ${usdK(p.usd)} @MC ${usdK(p.mc)}`).join(" · ")}`,
    o.pasar ? `MC kini ${usdK(o.pasar.mc)} · likuiditas ${usdK(o.pasar.likuiditas)} · vol 1 j ${usdK(o.pasar.vol1j)} · vol 24 j ${usdK(o.pasar.vol24)}${umur !== null ? ` · umur ${umur < 48 ? umur.toFixed(1).replace(".", ",") + " jam" : Math.round(umur / 24) + " hari"}` : ""} (DexScreener)` : "❔ data pasar DexScreener tidak ditemukan",
    "⚠️ tanpa saringan holder / GMGN / rug bot — cek manual sebelum apa pun",
    `<code>${o.ca}</code>`,
    gm ? `GMGN: https://gmgn.ai/${gm}/token/${REF_GMGN}_${o.ca}` : null,
    `DexScreener: https://dexscreener.com/${ds}/${o.ca}`,
    "<i>DATA, bukan saran beli.</i>",
  ].filter((x): x is string => x !== null).join("\n");
}

async function pasarDexScreener(chain: string, ca: string): Promise<PasarChainLain | null> {
  const ds = DS[chain] ?? chain.replace(/\s+/g, "");
  try {
    const arr = await getJson<Array<{ baseToken?: { symbol?: string; address?: string }; marketCap?: number; fdv?: number; liquidity?: { usd?: number }; volume?: { h1?: number; h24?: number }; pairCreatedAt?: number }>>(
      `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(ds)}/${ca}`, { retries: 0, timeoutMs: 10_000 });
    const p = [...(arr ?? [])].filter((x) => String(x.baseToken?.address ?? "").toLowerCase() === ca.toLowerCase()).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    return p ? { sym: p.baseToken?.symbol ?? null, mc: p.marketCap ?? p.fdv ?? null, likuiditas: p.liquidity?.usd ?? null, vol1j: p.volume?.h1 ?? null, vol24: p.volume?.h24 ?? null, lahir: p.pairCreatedAt ?? null } : null;
  } catch (err) { logger.debug({ err: String(err), chain, ca }, "chain lain: DexScreener gagal"); return null; }
}

/** Dipanggil alertFomo untuk alert BELI yang chain-nya tidak dikenal. true = kartu terkirim. */
export async function kartuChainLain(a: { ca: string; symbol: string; handle: string }, teks: string, now = Date.now()): Promise<boolean> {
  const chain = chainDariTeksAlert(teks);
  if (!chain || !a.ca) return false;
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const rows = getDb().prepare(`SELECT handle, MIN(pada) pertama, SUM(size_usd) usd, MIN(mcap_usd) mc FROM kol_alert
    WHERE ca = ? AND arah IN ('beli','buy') AND pada > ? GROUP BY lower(handle) ORDER BY pertama`).all(a.ca, now - 2 * 3_600_000) as Array<{ handle: string; pertama: number; usd: number | null; mc: number | null }>;
  const pembeli: PembeliChainLain[] = rows.map((r) => ({ handle: r.handle, usd: r.usd, mc: r.mc, pertama: r.pertama, inti: inti.has(r.handle.toLowerCase()) }));
  if (!layakKartuChainLain(pembeli)) return false;
  const kunci = `chain_lain_${a.ca.toLowerCase()}`;
  const [t, n] = (kvGet(kunci) ?? "0|0").split("|").map(Number);
  if (now - (t ?? 0) < 2 * 3_600_000 && pembeli.length <= (n ?? 0)) return false; // sudah dikirim; kirim ulang hanya bila KOL bertambah
  kvSet(kunci, `${now}|${pembeli.length}`);
  notifyPipa("conviction", susunKartuChainLain({ ca: a.ca, chain, symAlert: a.symbol, pembeli, pasar: await pasarDexScreener(chain, a.ca), now }));
  logger.info({ chain, ca: a.ca, kol: pembeli.length }, "chain lain: kartu terkirim");
  return true;
}
