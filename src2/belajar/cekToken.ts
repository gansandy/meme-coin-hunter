// /cek <CA> [chain] — laporan kelayakan satu token untuk user (7 Sep 2026): pasar, keamanan, holder, siapa yang pegang
// (trader inti F4 / copyfomo / smart money), untung atau floating, rata-rata beli, alert copyfomo, narasi, dan
// verdict saringan F4. Hanya membaca API yang sudah dipakai bot (DexScreener, GMGN) + DB. Tidak membuka posisi.
import { getConfig } from "../config.js";
import { getDb, kvGetJson } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { fetchTokenInfo, fetchSecurityOpen, fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";

interface DsPair {
  chainId?: string; priceUsd?: string; fdv?: number; marketCap?: number; pairCreatedAt?: number;
  liquidity?: { usd?: number }; volume?: { h24?: number; h1?: number; m5?: number };
  txns?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  priceChange?: { h1?: number; h24?: number }; baseToken?: { symbol?: string; name?: string };
}
const usd = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "?" : n >= 1000 ? `$${Math.round(n).toLocaleString("en")}` : `$${n.toFixed(2)}`);
const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : `${(x * 100).toFixed(0)}%`);
const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };

async function pairDexScreener(chain: Chain, ca: string): Promise<DsPair | null> {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`, { signal: AbortSignal.timeout(6000) });
    const arr = (await r.json()) as DsPair[];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return arr.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? null;
  } catch { return null; }
}

/** Tebak chain dari bentuk alamat + keberadaan pair di DexScreener. */
async function tebakChain(ca: string, petunjuk?: string): Promise<{ chain: Chain; pair: DsPair | null } | null> {
  const kandidat: Chain[] = petunjuk ? [petunjuk as Chain] : /^0x[0-9a-fA-F]{40}$/.test(ca) ? ["robinhood", "bsc", "base"] : ["solana"];
  for (const chain of kandidat) {
    const pair = await pairDexScreener(chain, ca);
    if (pair) return { chain, pair };
  }
  return petunjuk ? { chain: petunjuk as Chain, pair: null } : null;
}

export async function laporanCekToken(caInput: string, chainOpt?: string): Promise<string> {
  const ca = caInput.trim();
  const tebak = await tebakChain(ca, chainOpt);
  if (!tebak) return `Tidak menemukan pair untuk ${ca} di Robinhood/BSC/Base/Solana. Tambahkan chain: /cek <CA> bsc`;
  const { chain, pair } = tebak;
  const db = getDb();
  const t = getConfig().gmgnTrade;
  const u = getConfig().uji;
  const [info, sec, top] = await Promise.all([
    fetchTokenInfo(chain, ca, 0).catch(() => null),
    fetchSecurityOpen(chain, ca).catch(() => null),
    fetchTopTradersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
  ]);
  const simbol = pair?.baseToken?.symbol ?? "?";
  const harga = num(pair?.priceUsd) ?? (info?.price ?? null);
  const liq = pair?.liquidity?.usd ?? info?.liquidity ?? null;
  const mc = pair?.marketCap ?? pair?.fdv ?? info?.mcap ?? null;
  const umurMenit = pair?.pairCreatedAt ? Math.round((Date.now() - pair.pairCreatedAt) / 60000) : null;
  const vol24 = pair?.volume?.h24 ?? null, vol1 = pair?.volume?.h1 ?? null;
  const turnover = liq && vol24 ? vol24 / liq : null;
  const beli1 = pair?.txns?.h1?.buys ?? null, jual1 = pair?.txns?.h1?.sells ?? null;

  // Siapa yang pegang: top trader GMGN (tanpa pool/kontrak), dicocokkan ke trader copyfomo lewat username Twitter
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const handleFomo = new Set((db.prepare("SELECT DISTINCT lower(handle) AS h FROM kol_alert").all() as Array<{ h: string }>).map((x) => x.h));
  // Hanya wallet TERVERIFIKASI (alamat profil Fomo / ≥2 bukti kuat) yang disebut trader dan dihitung; wallet tebakan
  // ditampilkan sebagai "kandidat … (belum pasti)" tanpa dihitung (8 Sep 2026, StockCat: 0x24e9… "Binkieee" ternyata bukan).
  const walletKe = new Map<string, string>();
  for (const w of walletFomoTerpercaya(chain, getConfig().fomoWallet.minHits)) walletKe.set(w.wallet.toLowerCase(), w.handle);
  const walletKandidat = new Map<string, string>();
  for (const w of db.prepare("SELECT lower(wallet) AS w, handle FROM fomo_wallet WHERE chain = ?").all(chain) as Array<{ w: string; handle: string }>) if (!walletKe.has(w.w)) walletKandidat.set(w.w, w.handle);
  const orang = top.filter((tr) => Number(tr.addr_type ?? 0) !== 2 && !String(tr.exchange ?? "").trim());
  const pegang = orang.filter((tr) => (num(tr.amount_cur) ?? 0) > 0 && (num(tr.usd_value) ?? 0) > 1);
  const unrealPct = pegang.map((tr) => (num(tr.unrealized_pnl) ?? 0) * 100).sort((x, y) => x - y);
  const medianUnreal = unrealPct.length ? unrealPct[Math.floor(unrealPct.length / 2)]! : null;
  const nUntungFloating = pegang.filter((tr) => (num(tr.unrealized_profit) ?? 0) > 0).length;
  const nSiapKabur = pegang.filter((tr) => (num(tr.unrealized_pnl) ?? 0) >= 1).length; // floating ≥ +100%
  const nSudahJual = orang.filter((tr) => (num(tr.sell_volume_cur) ?? 0) > 0).length;
  const realisasi = orang.reduce((sum, tr) => sum + (num(tr.realized_profit) ?? 0), 0);
  const baris: string[] = [];
  let nFomo = 0, nInti = 0, nSmart = 0;
  for (const tr of orang) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "").toLowerCase();
    const nama = String(tr.name ?? "");
    const handle = walletKe.get(addr) ?? (tw && (handleFomo.has(tw) || inti.has(tw)) ? tw : nama && (handleFomo.has(nama.toLowerCase()) || inti.has(nama.toLowerCase())) ? nama : null);
    const kandidat = handle ? null : walletKandidat.get(addr) ?? null;
    const tags = ([] as unknown[]).concat((tr.tags as unknown[]) ?? [], (tr.maker_token_tags as unknown[]) ?? [], (tr.wallet_tag_v2 as unknown[]) ?? []).map(String);
    const smart = tags.some((x) => /smart|kol|renowned|top_followed/i.test(x));
    if (handle) { nFomo++; if (inti.has(handle.toLowerCase())) nInti++; }
    if (smart) nSmart++;
    if ((handle || smart || kandidat) && baris.length < 10) {
      const avg = num(tr.avg_cost), unreal = (num(tr.unrealized_pnl) ?? 0) * 100, real = num(tr.realized_profit) ?? 0, beliUsd = num(tr.buy_volume_cur) ?? 0;
      const sisa = (num(tr.amount_cur) ?? 0) > 0 ? `pegang ${usd(num(tr.usd_value))}` : "sudah keluar";
      const label = handle ? (inti.has(handle.toLowerCase()) ? "INTI " : "fomo ") + handle : kandidat ? `kandidat ${kandidat}? (belum pasti)` : (tw ? "@" + tw : nama || "smart") + " [" + tags.filter((x) => /smart|kol|renowned/i.test(x)).slice(0, 2).join("/") + "]";
      baris.push(`• ${label}: beli ${usd(beliUsd)} avg ${avg ? avg.toPrecision(3) : "?"}${avg && harga ? ` (kini ${((harga / avg - 1) * 100).toFixed(0)}%)` : ""} | ${sisa}, floating ${unreal.toFixed(0)}% | realisasi ${usd(real)}`);
    }
  }
  const ringkasHolder = [
    `👥 Top ${orang.length} trader GMGN: ${pegang.length} masih pegang, ${nSudahJual} sudah jual (total realisasi ${usd(realisasi)})`,
    `   Yang masih pegang: ${pegang.length ? Math.round((100 * nUntungFloating) / pegang.length) : 0}% sedang untung, floating median ${medianUnreal === null ? "?" : medianUnreal.toFixed(0) + "%"}, ${nSiapKabur} wallet floating ≥ +100% (rawan ambil untung)`,
    `   Trader copyfomo di dalamnya: ${nFomo} (${nInti} trader inti F4) | bertag smart/KOL: ${nSmart}`,
  ];

  // Alert copyfomo untuk token ini
  const alerts = db.prepare("SELECT pada, handle, arah, size_usd, harga FROM kol_alert WHERE lower(ca) = lower(?) ORDER BY pada DESC LIMIT 12").all(ca) as Array<{ pada: number; handle: string; arah: string; size_usd: number; harga: number | null }>;
  const beliInti = alerts.filter((a) => a.arah === "beli" && inti.has(a.handle.toLowerCase()));
  const hargaTraderPertama = [...alerts].reverse().find((a) => a.arah === "beli" && a.harga)?.harga ?? null;
  const teksAlert = alerts.length === 0 ? "tidak ada alert copyfomo" : alerts.slice(0, 6).map((a) => `${new Date(a.pada + 7 * 3600e3).toISOString().slice(5, 16)} ${a.handle}${inti.has(a.handle.toLowerCase()) ? "*" : ""} ${a.arah} ${usd(a.size_usd)}${a.harga ? ` @${a.harga}` : ""}${a.arah === "beli" && a.harga && harga ? ` → kini ${((harga / a.harga - 1) * 100).toFixed(0)}%` : ""}`).join("\n");

  const tok = db.prepare("SELECT narrative_tags, last_score, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { narrative_tags: string | null; last_score: number | null; symbol: string | null } | undefined;

  // Verdict saringan F4 (yang bisa dinilai tanpa alert baru)
  const cek: string[] = [];
  const ok = (b: boolean | null, nama: string, nilai: string) => cek.push(`${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${nilai}`);
  ok(mc !== null ? mc <= u.alertFomoMcapMaksUsd : null, "MCAP ≤ $3 jt", usd(mc));
  ok(umurMenit !== null ? umurMenit <= u.alertFomoUmurMaksJam * 60 : null, "umur ≤ 48 jam", umurMenit !== null ? `${(umurMenit / 60).toFixed(1)} jam` : "?");
  ok(liq !== null ? liq >= 10_000 : null, "likuiditas ≥ $10k", usd(liq));
  ok(turnover !== null ? turnover < 40 : null, "perputaran < 40×", turnover !== null ? `${turnover.toFixed(0)}×` : "?");
  ok(sec ? !sec.isHoneypot && (sec.sellTaxPct ?? 0) <= 10 && !sec.isMintable : null, "keamanan", sec ? `honeypot(GMGN) ${sec.isHoneypot === null ? "?" : sec.isHoneypot}, pajak jual ${sec.sellTaxPct ?? "?"}%, mintable ${sec.isMintable ?? "?"}` : "tidak ada data");
  const top10: number | null = info?.top10Pct ?? (sec?.top10HolderPct !== undefined && sec?.top10HolderPct !== null ? sec.top10HolderPct / 100 : null);
  ok(top10 !== null ? top10 * 100 <= t.top10MaksPct : null, `top-10 ≤ ${t.top10MaksPct}%`, pct(top10));
  if (chain === "bsc") ok(info ? !!info.launchpad : null, "lahir dari launchpad", info?.launchpad || "bukan");
  ok(hargaTraderPertama && harga ? harga < hargaTraderPertama * t.maksKelipatanDariTrader : null, `harga < ${t.maksKelipatanDariTrader}× harga beli trader`, hargaTraderPertama && harga ? `${(harga / hargaTraderPertama).toFixed(2)}×` : "tidak ada alert");
  const gagal = cek.filter((c) => c.startsWith("❌")).length;

  return [
    `🔎 ${simbol} (${chain}) ${ca.slice(0, 8)}…`,
    `Harga ${harga ? harga.toPrecision(4) : "?"} | MC ${usd(mc)} | liq ${usd(liq)} | umur ${umurMenit !== null ? (umurMenit / 60).toFixed(1) + " jam" : "?"}`,
    `Volume 24j ${usd(vol24)} (perputaran ${turnover !== null ? turnover.toFixed(0) + "×" : "?"}, per holder ${info?.holderCount && vol24 ? usd(vol24 / info.holderCount) : "?"}) | 1 jam ${usd(vol1)} | tx 1 jam beli ${beli1 ?? "?"} / jual ${jual1 ?? "?"} | harga 1j ${pair?.priceChange?.h1 ?? "?"}% 24j ${pair?.priceChange?.h24 ?? "?"}%`,
    `Holder ${info?.holderCount ?? "?"} | top-10 ${pct(top10)} | bundle ${pct(info?.bundleRatio)} | sniper ${pct(info?.sniperRatio)} | dev ${pct(info?.devHoldRatio)} | smart money ${info?.smartMoneyCount ?? "?"} | KOL ${info?.kolCount ?? "?"}${info?.launchpad ? ` | launchpad ${info.launchpad} ${info.launchpadProgress !== null && info.launchpadProgress !== undefined ? Math.round(info.launchpadProgress * 100) + "%" : ""}` : ""}`,
    `Narasi: ${tok?.narrative_tags || "-"} | skor bot ${tok?.last_score ?? "-"}`,
    ``,
    ...ringkasHolder,
    ...(baris.length ? baris : ["• tidak ada trader copyfomo/smart di top trader"]),
    ``,
    `📨 Alert copyfomo (${beliInti.length} beli trader inti*):`,
    teksAlert,
    ``,
    `🧪 Saringan F4: ${gagal === 0 ? "LOLOS semua" : `${gagal} gagal`}`,
    ...cek,
    ``,
    `Catatan: PnL trader dari GMGN bisa menggelembung oleh kiriman token; "masih pegang" = jual < 90% dari beli. Ini alat bantu, bukan sinyal beli.`,
  ].join("\n");
}
