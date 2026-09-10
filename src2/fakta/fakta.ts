import type { Candle, Chain, HolderReport, SecurityReport } from "../collectors/types.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv, geckoMendukung } from "../collectors/geckoterminal.js";
import { fetchKlineOpen, type ResolusiKline } from "../collectors/gmgnOpen.js";
import { fetchSecurity } from "../collectors/goplus.js";
import { fetchTopHolders } from "../collectors/gmgn.js";
import { fetchTopHoldersBirdeye } from "../collectors/birdeye.js";
import {
  fetchSecurityOpen,
  fetchTokenInfo,
  fetchTopHoldersOpen,
  fetchTopTraders,
  type GmgnTokenInfo,
  type TopTradersReport,
} from "../collectors/gmgnOpen.js";
import { getConfig } from "../config.js";
import {
  getSnapshots,
  getTokenById,
  getWalletStatsFor,
  holderRetention,
  listWalletWatch,
  saveHolderSnapshot,
  upsertWalletPlay,
  setTokenGmgn,
  setTokenHolders,
  setTokenSecurity,
  upsertToken,
  type TokenRow,
  type WalletStatsRow,
  type WalletWatchRow,
} from "../db/repos.js";
import { analyze, type TaResult } from "../keputusan/ta.js";
import { narrativeBoostFor, type NarrativeBoost } from "../belajar/narasi.js";
import { bacaForensikHood, keamananHoodToken } from "../belajar/hoodIntel.js";
import { logger } from "../util/logger.js";
import { isHostBanned } from "../util/http.js";
import { pct } from "../keputusan/konteks.js";
import { ringkasTransferIn } from "../keputusan/scamTransferIn.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";

// ============================================================================
// PERAKIT FAKTA
//
// Satu token → satu objek TokenFakta. Setiap blok data membawa ASAL dan WAKTU,
// dan yang tidak tersedia bernilai null + tercatat di `hilang`. Gerbang membaca
// objek ini saja — tidak ada gerbang yang memanggil API sendiri.
//
// Jalur HEMAT: tanpa panggilan API, murni data yang sudah ada di DB. Dipakai
// untuk token yang belum memenuhi syarat pasar (tidak mungkin jadi sinyal),
// supaya tetap dinilai tanpa membakar kuota. Jalur PENUH: semua sumber ditarik
// BERSAMAAN (host berbeda = antrean rate-limit terpisah).
// ============================================================================

export interface Asal {
  sumber: string;
  pada: number;
}

export type Snapshot = ReturnType<typeof getSnapshots>[number];

export interface TokenFakta {
  token: TokenRow;
  jalur: "PENUH" | "HEMAT";
  umurMenit: number | null;

  keamanan: SecurityReport | null;
  asalKeamanan: Asal | null;

  gmgn: GmgnTokenInfo | null; // token_info resmi (jalur penuh + API key)
  gmgnJson: Record<string, unknown>; // gabungan tersimpan (feed web + OpenAPI)

  holders: HolderReport;
  trader: TopTradersReport | null;

  candles: Candle[];
  ta: TaResult;
  asalCandle: Asal | null;

  snapshots: Snapshot[]; // 12 jam terakhir
  reputasi: Map<string, WalletStatsRow>; // wallet holder/trader yang kita kenal
  walletPantau: WalletWatchRow[]; // wallet yang user ikuti, di chain ini
  retensi6Jam: number | null;
  narasi: NarrativeBoost;

  hilang: string[]; // fakta yang TIDAK tersedia — bahan keputusan TIDAK_TAHU
  durasiMs: number;
}

function keamananKosong(token: TokenRow): SecurityReport {
  return {
    chain: token.chain as Chain,
    address: token.address,
    isHoneypot: null, buyTaxPct: null, sellTaxPct: null, isMintable: null,
    isOpenSource: null, canTakeBackOwnership: null, lpLockedOrBurned: null,
    lpLockedPct: null, top10HolderPct: null, holderCount: token.holder_count,
    creatorPct: null, freezeAuthority: null, mintAuthority: null, dataLengkap: false,
  };
}

function bacaJson(s: string | null): Record<string, unknown> {
  if (!s) return {};
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Laporan keamanan dari feed GMGN (new-pairs) — jalur cepat untuk token launchpad.
function keamananDariGmgnJson(token: TokenRow, g: Record<string, unknown>): SecurityReport | null {
  if (g.isHoneypot === undefined || g.isHoneypot === null) return null;
  const solana = token.chain === "solana";
  const lock = pct(g.lockPercent) ?? 0;
  const burn = pct(g.burnRatio) ?? 0;
  const renMint = g.renouncedMint;
  const renFreeze = g.renouncedFreeze;
  return {
    chain: token.chain as Chain,
    address: token.address,
    isHoneypot: g.isHoneypot === 1 || g.isHoneypot === true,
    buyTaxPct: pct(g.buyTax),
    sellTaxPct: pct(g.sellTax),
    isMintable: solana ? (renMint === 1 ? false : renMint === 0 ? true : null) : null,
    isOpenSource: null,
    canTakeBackOwnership: null,
    lpLockedOrBurned: lock + burn > 50,
    lpLockedPct: lock + burn,
    top10HolderPct: pct(g.top10HolderRate),
    holderCount: token.holder_count,
    creatorPct: pct(g.devTeamHoldRate),
    freezeAuthority: solana ? (renFreeze === 1 ? false : renFreeze === 0 ? true : null) : null,
    mintAuthority: solana ? (renMint === 1 ? false : renMint === 0 ? true : null) : null,
    dataLengkap: true,
  };
}

// TIMEFRAME ADAPTIF (arahan user): chart yang masih baru diperkecil timeframe-nya.
// Token 30 menit hanya punya 2 candle 15m → "buta"; dengan candle 1m ada 30.
//   < 2 jam  → 1 menit   |   < 8 jam → 5 menit   |   selebihnya → 15 menit
export function pilihTimeframe(umurMenit: number | null): { agg: 1 | 5 | 15; label: string } {
  if (umurMenit !== null && umurMenit < 120) return { agg: 1, label: "1m" };
  if (umurMenit !== null && umurMenit < 480) return { agg: 5, label: "5m" };
  return { agg: 15, label: "15m" };
}

// Candle: GeckoTerminal untuk chain yang didukungnya (satu percobaan ulang — sering
// 429; jeda 5 detik biasanya cukup), lalu GMGN OpenAPI kline untuk sisanya
// (Robinhood) atau bila Gecko kosong. Tanpa candle bot "buta" secara teknikal —
// sampai 3 Sep 2026 hampir semua kandidat early (Robinhood) dinilai BUTA_TEKNIKAL
// hanya karena GeckoTerminal tidak mengenal chain-nya, padahal GMGN punya candle menitan.
const RESOLUSI: Record<1 | 5 | 15, ResolusiKline> = { 1: "1m", 5: "5m", 15: "15m" };
async function candleDenganUlang(
  chain: Chain,
  pair: string,
  tokenAddress: string,
  umurMenit: number | null,
): Promise<{ candles: Candle[]; sumber: string | null }> {
  const tf = pilihTimeframe(umurMenit);
  if (geckoMendukung(chain)) {
    let c = await fetchOhlcv(chain, pair, "minute", tf.agg, 120);
    if (c.length === 0) {
      await new Promise((r) => setTimeout(r, 5_000));
      c = await fetchOhlcv(chain, pair, "minute", tf.agg, 120);
    }
    if (c.length > 0) return { candles: c, sumber: `geckoterminal:${tf.label}` };
  }
  if (getConfig().sumberData.gmgnApiKey) {
    const c = await fetchKlineOpen(chain, tokenAddress, RESOLUSI[tf.agg], 120, tf.agg === 1 ? 45_000 : 300_000);
    if (c.length > 0) return { candles: c, sumber: `gmgn:kline:${tf.label}` };
  }
  return { candles: [], sumber: null };
}

export interface OpsiFakta {
  // Mode BAYANGAN: kalau sistem lama baru saja mengayakan token ini (< 30 menit),
  // pakai hasilnya dari DB alih-alih menarik ulang. Dua proses yang berebut satu
  // kuota GMGN membuat v2 kelaparan data — dan perbandingan "fakta sama, keputusan
  // beda" hanya adil kalau faktanya memang sama. Candle tetap ditarik (tidak disimpan).
  pakaiDbJikaSegar?: boolean;
}

export async function rakitFakta(tokenId: number, jalur: "PENUH" | "HEMAT", opsi: OpsiFakta = {}): Promise<TokenFakta | null> {
  const mulai = Date.now();
  const cfg = getConfig();
  let token = getTokenById(tokenId);
  if (!token) return null;
  const chain = token.chain as Chain;
  const hilang: string[] = [];
  const gmgnJsonAwal = bacaJson(token.gmgn_json);
  const keamananFeed = keamananDariGmgnJson(token, gmgnJsonAwal);
  const segar = !!token.last_scored_at && Date.now() - token.last_scored_at < 30 * 60_000 && !!(token.security_json || token.gmgn_json);
  const pakaiDb = jalur === "PENUH" && !!opsi.pakaiDbJikaSegar && segar;

  let keamanan: SecurityReport | null = null;
  let asalKeamanan: Asal | null = null;
  let gmgn: GmgnTokenInfo | null = null;
  let holders: HolderReport = { holders: [], holderCount: token.holder_count, sumber: "tidak-ada", dataLengkap: false };
  let trader: TopTradersReport | null = null;
  let candles: Candle[] = [];
  let asalCandle: Asal | null = null;

  if (jalur === "HEMAT" || pakaiDb) {
    // Hanya data yang sudah ada di DB (jalur hemat, atau bayangan yang menumpang
    // pengayaan sistem lama yang masih segar).
    const secLama = token.security_json ? (bacaJson(token.security_json) as unknown as SecurityReport) : null;
    keamanan = secLama ? { ...secLama, chain } : keamananFeed;
    asalKeamanan = keamanan ? { sumber: secLama ? "db:security_json" : "db:gmgn_json", pada: token.last_scored_at ?? token.last_updated_at } : null;
    if (!keamanan) hilang.push("keamanan");
    const holdersLama = token.holders_json ? (bacaJson(token.holders_json) as unknown) : null;
    if (Array.isArray(holdersLama) && holdersLama.length > 0) {
      holders = { holders: holdersLama as HolderReport["holders"], holderCount: token.holder_count, sumber: "gmgn", dataLengkap: true };
    } else hilang.push("holders");
    // trader: ringkasannya (profit/hold/didebu) sudah ada di gmgn_json, daftar mentahnya tidak
    hilang.push("trader");
    if (pakaiDb && token.pair_address) {
      const umurAwal = token.pair_created_at ? (Date.now() - token.pair_created_at) / 60_000 : null;
      const hasilCandle = await candleDenganUlang(chain, token.pair_address, token.address, umurAwal);
      candles = hasilCandle.candles;
      if (candles.length === 0) hilang.push("candles");
      else asalCandle = { sumber: hasilCandle.sumber ?? "?", pada: Date.now() };
    } else hilang.push("candles");
  } else {
    const punyaOpenApi = !!cfg.sumberData.gmgnApiKey;
    // GMGN sedang mem-ban kita (jendela 25–30 dtk): semua panggilan ke sana akan
    // dilewati pemutus arus, dan token ini akan dinilai TANPA smart money, bundle,
    // top trader, maupun keamanan GMGN — keputusan buta yang menghabiskan giliran.
    // Lebih baik TUNDA: kembalikan null, token diambil lagi siklus berikutnya.
    if (punyaOpenApi && isHostBanned("openapi.gmgn.ai")) {
      logger.debug(`Fakta $${token.symbol ?? "?"} ditunda — GMGN sedang mem-ban, tunggu jendela lewat`);
      return null;
    }
    const [tokenInfo, secOpen, holdersOpen, topTraders, secGoplus, holdersFeed, holdersBirdeye, candleHasil] =
      await Promise.all([
        punyaOpenApi ? fetchTokenInfo(chain, token.address) : Promise.resolve(null),
        punyaOpenApi && !keamananFeed ? fetchSecurityOpen(chain, token.address) : Promise.resolve(null),
        punyaOpenApi ? fetchTopHoldersOpen(chain, token.address) : Promise.resolve(null),
        punyaOpenApi ? fetchTopTraders(chain, token.address) : Promise.resolve(null),
        // GoPlus WAJIB untuk EVM (dialah yang menganalisa kontrak: mintable, honeypot)
        // GoPlus hanya mengenal BNB & Base (dan Solana lewat jalur lain). Robinhood Chain
        // TIDAK didukung — memanggilnya sia-sia; audit RH hanya bisa dari GMGN.
        chain === "robinhood" ? Promise.resolve(null) : chain !== "solana" || (!keamananFeed && !punyaOpenApi) ? fetchSecurity(chain, token.address) : Promise.resolve(null),
        cfg.sumberData.gmgnData && !punyaOpenApi ? fetchTopHolders(chain, token.address) : Promise.resolve(null),
        fetchTopHoldersBirdeye(chain, token.address, token.price_usd),
        token.pair_address
          ? candleDenganUlang(chain, token.pair_address, token.address, token.pair_created_at ? (Date.now() - token.pair_created_at) / 60_000 : null)
          : Promise.resolve({ candles: [] as Candle[], sumber: null as string | null }),
      ]);

    gmgn = tokenInfo;
    // SCAM TRANSFER-IN (user 10 Sep 2026): ringkasan KOL didebu vs beli disimpan ke gmgn_json agar gerbang distribusi,
    // hard filter runner, dan saringan F4 bisa membacanya tanpa memanggil GMGN lagi. KOL = tag GMGN atau wallet fomo terverifikasi.
    const txIn = topTraders?.dataAda
      ? (() => {
          const kolSet = new Set<string>(); const handleKe = new Map<string, string>();
          try { for (const w of walletFomoTerpercaya(chain, 1)) { const a = w.wallet.toLowerCase(); kolSet.add(a); handleKe.set(a, w.handle); } } catch { /* tabel belum ada */ }
          return ringkasTransferIn(topTraders.traders.filter((t) => t.address).map((t) => ({ address: t.address, didebu: t.didebu, buyTx: t.buyTx, tags: t.tags, kol: kolSet.has(t.address.toLowerCase()), handle: handleKe.get(t.address.toLowerCase()) ?? null })));
        })()
      : null;
    if (!gmgn) hilang.push("gmgn.token_info");

    // Gabungkan keamanan: sumber utama diisi dari sumber lain untuk field yang null.
    const dasar = secOpen ?? keamananFeed ?? secGoplus;
    if (dasar) {
      keamanan = {
        ...dasar,
        isHoneypot: dasar.isHoneypot ?? secGoplus?.isHoneypot ?? null,
        isMintable: dasar.isMintable ?? secGoplus?.isMintable ?? null,
        buyTaxPct: dasar.buyTaxPct ?? secGoplus?.buyTaxPct ?? null,
        sellTaxPct: dasar.sellTaxPct ?? secGoplus?.sellTaxPct ?? null,
        canTakeBackOwnership: dasar.canTakeBackOwnership ?? secGoplus?.canTakeBackOwnership ?? null,
        isOpenSource: dasar.isOpenSource ?? secGoplus?.isOpenSource ?? null,
        lpLockedOrBurned: dasar.lpLockedOrBurned ?? secGoplus?.lpLockedOrBurned ?? null,
        top10HolderPct: dasar.top10HolderPct ?? secGoplus?.top10HolderPct ?? gmgn?.top10Pct ?? null,
        holderCount: dasar.holderCount ?? secGoplus?.holderCount ?? gmgn?.holderCount ?? null,
        dataLengkap: dasar.dataLengkap || (secGoplus?.dataLengkap ?? false),
      };
      asalKeamanan = {
        sumber: secOpen ? "gmgn:openapi" : keamananFeed ? "gmgn:feed" : "goplus",
        pada: Date.now(),
      };
      setTokenSecurity(token.id, JSON.stringify({ ...keamanan, raw: undefined }));
    } else if (chain === "robinhood") {
      // Robinhood tanpa GoPlus (3 Sep 2026 malam): (1) audit AVE lewat HOOD /api/token —
      // honeypot (sumber GMGN), mint, open-source, LP, pajak, top-10; (2) forensik HOOD
      // (hanya token launchpad). Sumbernya ditandai; dataLengkap hanya bila honeypot & mint terjawab.
      const dariHood = await keamananHoodToken(token.address);
      const fh = dariHood ? null : bacaForensikHood(token.address);
      if (dariHood) {
        keamanan = { ...keamananKosong(token), ...dariHood.laporan };
        asalKeamanan = { sumber: "hood:ave", pada: dariHood.pada };
      } else if (fh) {
        const pctDari = (v: number | null) => (v === null ? null : v <= 1 ? v * 100 : v);
        keamanan = {
          ...keamananKosong(token),
          isHoneypot: fh.honeypot,
          isOpenSource: fh.openSource,
          canTakeBackOwnership: fh.renounced === null ? null : !fh.renounced,
          buyTaxPct: pctDari(fh.buyTax),
          sellTaxPct: pctDari(fh.sellTax),
          top10HolderPct: pctDari(fh.top10),
          dataLengkap: fh.honeypot !== null,
        };
        asalKeamanan = { sumber: "hood:forensics", pada: fh.pada };
      } else {
        hilang.push("keamanan");
      }
    } else {
      hilang.push("keamanan");
    }

    // Simpan data kaya OpenAPI ke gmgn_json — NAMA FIELD SESUAI RESPONS NYATA GMGN
    if (gmgn || topTraders?.dataAda) {
      const gabung: Record<string, unknown> = {
        ...gmgnJsonAwal,
        ...(gmgn
          ? {
              kolCount: gmgn.kolCount,
              smartDegenCount: gmgn.smartMoneyCount ?? gmgnJsonAwal.smartDegenCount,
              renownedCount: gmgn.kolCount ?? gmgnJsonAwal.renownedCount,
              bundlerRate: gmgn.bundleRatio,
              ratTraderRate: gmgn.ratWalletRatio,
              sniperRate: gmgn.sniperRatio,
              devTeamHoldRate: gmgn.devHoldRatio ?? gmgnJsonAwal.devTeamHoldRate,
              top10HolderRate: gmgn.top10Pct ?? gmgnJsonAwal.top10HolderRate,
              lockPercent: gmgn.lockedRatio ?? gmgnJsonAwal.lockPercent,
              launchpad: gmgn.launchpad ?? gmgnJsonAwal.launchpad,
              athPrice: gmgn.athPrice ?? gmgnJsonAwal.athPrice,
              totalFeeUsd: gmgn.totalFeeUsd,
              whaleWallets: gmgn.whaleWallets,
              smartWallets: gmgn.smartWallets,
              freshWalletRate: gmgn.freshWalletRate,
              botDegenRate: gmgn.botDegenRate,
              entrapmentPct: gmgn.entrapmentPct,
              degenCallCount: gmgn.degenCallCount,
              dexPaidPromo: (gmgn.dexPaidAd ?? 0) > 0 || (gmgn.dexPaidBoost ?? 0) > 0 || (gmgn.dexTrendingBar ?? 0) > 0,
              twitterCreateTokenCount: gmgn.twitterCreateTokenCount,
              twitterDelPostCount: gmgn.twitterDelPostCount,
              creatorCreatedCount: gmgn.creatorCreatedCount,
              initialLiquidityUsd: gmgn.initialLiquidityUsd,
            }
          : {}),
        ...(topTraders?.dataAda
          ? {
              traderProfitCount: topTraders.jumlahProfit,
              traderHoldCount: topTraders.jumlahMasihHold,
              traderTotal: topTraders.traders.length,
              traderDidebuCount: topTraders.jumlahDidebu,
              traderKolCount: txIn?.nKol ?? 0,
              traderKolDidebuCount: txIn?.nKolDidebu ?? 0,
              traderKolBeliCount: txIn?.nKolBeli ?? 0,
              traderKolDidebuWallets: txIn?.kolDidebu ?? [],
            }
          : {}),
      };
      setTokenGmgn(token.id, JSON.stringify(gabung));
      if (gmgn?.holderCount) upsertToken({ chain: token.chain, address: token.address, holderCount: gmgn.holderCount });
    }
    trader = topTraders?.dataAda ? topTraders : null;
    if (!trader) hilang.push("trader");
    // Buku besar wallet per token ("kulitin wallet"): tiap top trader dicatat —
    // masuk di MC berapa (proksi: MCAP saat pertama terlihat), untung berapa, masih
    // pegang, tag perilaku. Bahan: solo smart wallet vs kelompok, profil cara main.
    if (trader) {
      try {
        upsertWalletPlay(
          trader.traders
            .filter((t) => t.address)
            .map((t) => ({
              chain: token!.chain, wallet: t.address, tokenId: token!.id, mcapUsd: token!.mcap_usd, avgCost: t.avgCost, // 10 Sep 2026: dulu null (bug wallet memory §6)
              profitUsd: t.profit, realizedUsd: t.realizedProfit, usdValue: t.usdValue, buyTx: t.buyTx, sellTx: t.sellTx,
              masihHold: t.masihHold, didebu: t.didebu, tags: t.tags, mencurigakan: t.mencurigakan, pegangSejak: t.pegangSejak,
            })),
        );
      } catch (err) {
        logger.debug({ err: String(err) }, "wallet_play gagal disimpan");
      }
    }

    // Holder: OpenAPI resmi → feed → Birdeye; jumlah holder dilengkapi dari keamanan
    holders = holdersOpen?.dataLengkap ? holdersOpen : holdersFeed?.dataLengkap ? holdersFeed : holdersBirdeye;
    if (holders.holderCount === null && keamanan?.holderCount != null) holders.holderCount = keamanan.holderCount;
    if (!holders.dataLengkap || holders.holders.length === 0) hilang.push("holders");
    else {
      setTokenHolders(token.id, JSON.stringify(holders.holders.slice(0, 20)), holders.holderCount);
      saveHolderSnapshot(token.id, token.chain, holders.holders);
    }

    candles = candleHasil.candles;
    if (candles.length === 0) hilang.push("candles");
    else asalCandle = { sumber: candleHasil.sumber ?? "?", pada: Date.now() };
  }

  // Baca ulang baris token (enrichment di atas mungkin mengubahnya)
  token = getTokenById(tokenId) ?? token;
  const gmgnJson = bacaJson(token.gmgn_json);

  const snapshots = getSnapshots(token.id, Date.now() - 12 * 3_600_000);
  const alamatDikenal = [
    ...holders.holders.map((h) => h.address),
    ...(trader?.traders.map((t) => t.address) ?? []),
  ].filter(Boolean);
  const reputasi = alamatDikenal.length > 0 ? getWalletStatsFor(token.chain, alamatDikenal) : new Map<string, WalletStatsRow>();
  const walletPantau = listWalletWatch().filter((w) => w.chain === token!.chain);
  const retensi6Jam = holderRetention(token.id, 6);
  const ta = analyze(candles, token.price_usd);
  const narasi = narrativeBoostFor(token);
  const umurMenit = token.pair_created_at ? (Date.now() - token.pair_created_at) / 60_000 : null;
  if (umurMenit === null) hilang.push("umur");
  if (!token.price_usd) hilang.push("harga");
  if (token.vol1h_usd === null) hilang.push("vol1h");
  if (token.holder_count === null && holders.holderCount === null) hilang.push("holderCount");

  const f: TokenFakta = {
    token, jalur, umurMenit, keamanan, asalKeamanan, gmgn, gmgnJson, holders, trader,
    candles, ta, asalCandle, snapshots, reputasi, walletPantau, retensi6Jam, narasi,
    hilang: [...new Set(hilang)], durasiMs: Date.now() - mulai,
  };
  if (jalur === "PENUH") {
    logger.debug(
      `Fakta $${token.symbol ?? "?"}: ${f.durasiMs}ms, hilang: ${f.hilang.length ? f.hilang.join(",") : "-"}`,
    );
  }
  return f;
}

// Lengkapi vol1h yang hilang untuk sekumpulan token (feed GMGN tidak membawanya).
// DexScreener: 30 alamat per panggilan. Yang belum punya pair (bonding curve)
// ditaksir dari vol24h HANYA di memori — tidak disimpan.
export async function lengkapiVolume1Jam(tokens: TokenRow[]): Promise<{ dariDex: number; ditaksir: number }> {
  const perlu = tokens.filter((t) => (t.vol1h_usd === null || t.vol1h_usd === 0) && (t.vol24h_usd ?? 0) >= 3_000);
  let dariDex = 0;
  let ditaksir = 0;
  if (perlu.length === 0) return { dariDex, ditaksir };
  const byChain = new Map<Chain, TokenRow[]>();
  for (const t of perlu.slice(0, 90)) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t);
    byChain.set(t.chain as Chain, arr);
  }
  for (const [chain, arr] of byChain) {
    const fresh = await fetchPairsForTokens(chain, arr.map((t) => t.address));
    const dapat = new Set<string>();
    for (const fr of fresh) {
      const row = upsertToken(fr);
      dapat.add(row.address.toLowerCase());
      const t = arr.find((x) => x.address.toLowerCase() === row.address.toLowerCase());
      if (!t) continue;
      Object.assign(t, {
        vol1h_usd: row.vol1h_usd, vol24h_usd: row.vol24h_usd, liquidity_usd: row.liquidity_usd,
        mcap_usd: row.mcap_usd, price_usd: row.price_usd, buys1h: row.buys1h, sells1h: row.sells1h,
        pair_address: row.pair_address ?? t.pair_address,
      });
      if ((row.vol1h_usd ?? 0) > 0) dariDex++;
    }
    for (const t of arr) {
      if (dapat.has(t.address.toLowerCase()) || (t.vol1h_usd ?? 0) > 0 || !t.pair_created_at) continue;
      const umurJam = (Date.now() - t.pair_created_at) / 3_600_000;
      if (umurJam <= 0 || umurJam > 3) continue;
      t.vol1h_usd = Math.round((t.vol24h_usd ?? 0) * Math.min(1, 1 / umurJam));
      ditaksir++;
    }
  }
  return { dariDex, ditaksir };
}
