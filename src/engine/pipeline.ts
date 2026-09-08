import { getConfig, screenerFor } from "../config.js";
import {
  countProposalsSince,
  getMaxSnapshotLiquidity,
  getTokenByAddress,
  getTokenById,
  hasActiveProposalForToken,
  insertProposal,
  insertSnapshot,
  listRugTerbuktiDariData,
  listKandidatPrefilter,
  listRuggedBelumDikredit,
  listTokenUntukSapuanRug,
  listTokensByStatus,
  listWalletWatch,
  saveHolderSnapshot,
  setTokenGmgn,
  setTokenHolders,
  setTokenNarrativeTags,
  setTokenScore,
  setTokenSecurity,
  setTokenStatus,
  upsertToken,
  type ProposalRow,
  type TokenRow,
} from "../db/repos.js";
import { fetchBoostedTokens, fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchDexPools, fetchNewPools, fetchTrendingPools, fetchOhlcv } from "../collectors/geckoterminal.js";
import { fetchSecurity } from "../collectors/goplus.js";
import { fetchTopHolders } from "../collectors/gmgn.js";
import { fetchTopHoldersBirdeye } from "../collectors/birdeye.js";
import { fetchGmgnNewPairs } from "../collectors/gmgnRank.js";
import { fetchTokenMetaRpc, rpcTersedia, scanNewPoolsRpc } from "../collectors/rpcScanner.js";
import {
  fetchSecurityOpen,
  fetchTokenInfo,
  fetchTopHoldersOpen,
  fetchTopTraders,
  fetchTrenches,
} from "../collectors/gmgnOpen.js";
import { fetchNewsSignals } from "../collectors/news.js";
import type { Chain, SecurityReport } from "../collectors/types.js";
import { evaluateRisk } from "./risk.js";
import { evaluateHolders } from "./holders.js";
import { analyze } from "./ta.js";
import {
  cleanupNarratives,
  detectWinnerFromSnapshots,
  narrativeBoostFor,
  recordNewsNarratives,
  recordWinner,
  refreshCategoryNarratives,
  tokenKeywords,
} from "./narrative.js";
import { scoreToken, type ScoreResult } from "./scorer.js";
import { buildPlan, type StrategiConfig, type TradePlan } from "./strategy.js";
import { hitungUkuranPosisi } from "./staking.js";
import { getPersona } from "./persona.js";
import { buildDossier, runDewanAi } from "./dewanAi.js";
import { creditEarlyHoldersForToken } from "./walletrep.js";
import { kvGet, kvSet } from "../db/database.js";
import { logger } from "../util/logger.js";

// Pipeline utama: discovery → snapshot → enrichment → risk → skor → rencana → proposal.

export interface NewProposalEvent {
  proposal: ProposalRow;
  token: TokenRow;
  plan: TradePlan;
  scoreResult: ScoreResult;
}

type ProposalHandler = (ev: NewProposalEvent) => void | Promise<void>;
const proposalHandlers: ProposalHandler[] = [];
export function onNewProposal(fn: ProposalHandler): void {
  proposalHandlers.push(fn);
}

let scanningPaused = false;
let pageBaruToggle = 1;
export function setPaused(p: boolean): void {
  scanningPaused = p;
}
export function isPaused(): boolean {
  return scanningPaused;
}

export async function discoveryTick(): Promise<void> {
  if (scanningPaused) return;
  const cfg = getConfig();
  const chains = (Object.entries(cfg.chains) as Array<[Chain, boolean]>)
    .filter(([, on]) => on)
    .map(([c]) => c);
  if (chains.length === 0) return;

  // Halaman pool baru digilir 1 ↔ 2 tiap siklus supaya jangkauan lebih luas tanpa boros API
  pageBaruToggle = pageBaruToggle === 1 ? 2 : 1;
  const found = [
    // Launchpad BSC dulu (four.meme, pump.fun-nya BNB) — dipanggil PERTAMA supaya
    // dapat jatah API segar, karena inilah sumber utama meme BNB baru
    ...(chains.includes("bsc") ? await fetchDexPools("bsc", "four-meme") : []),
    ...(await fetchBoostedTokens(chains)),
    ...(await Promise.all(chains.map((c) => fetchNewPools(c, pageBaruToggle)))).flat(),
    // Trending kebanyakan token tua (langsung IGNORED) — cukup tiap 2 siklus.
    // GeckoTerminal adalah sumber rate-limit terbesar, jadi dihemat di sini.
    ...(pageBaruToggle === 1
      ? (await Promise.all(chains.map((c) => fetchTrendingPools(c)))).flat()
      : []),
  ];

  let baru = 0;
  const ingest = (t: (typeof found)[number]): void => {
    const existing = getTokenByAddress(t.chain, t.address);
    const row = upsertToken(t);
    if (!existing) baru++;
    // Snapshot untuk tren holder/harga/floor — hanya token yang masih relevan
    if (["NEW", "WATCHING", "PROPOSED"].includes(row.status)) {
      insertSnapshot(row.id, {
        priceUsd: row.price_usd,
        mcapUsd: row.mcap_usd,
        liquidityUsd: row.liquidity_usd,
        vol24hUsd: row.vol24h_usd,
        holderCount: row.holder_count,
      });
    }
    // Deteksi pemenang untuk narasi + kredit rekam jejak wallet (sekali per token)
    if (kvGet(`winner_${row.id}`) === null) {
      const naikPct = detectWinnerFromSnapshots(row);
      if (naikPct !== null) {
        recordWinner(row, naikPct);
        void creditEarlyHoldersForToken(row.id, "win");
        kvSet(`winner_${row.id}`, "1");
      }
    }
  };
  for (const t of found) ingest(t);

  // Pemindai RPC: baca pool baru LANGSUNG dari blockchain (Robinhood Chain).
  // Tanpa rate limit & menangkap setiap token, bukan sampel.
  let dariRpc = 0;
  for (const chain of chains) {
    if (!rpcTersedia(chain)) continue;
    for (const t of await scanNewPoolsRpc(chain)) {
      // Lengkapi nama/simbol dari kontrak (RPC murah, tidak ada limit ketat)
      const meta = await fetchTokenMetaRpc(chain, t.address);
      ingest({ ...t, symbol: meta?.symbol, name: meta?.name });
      dariRpc++;
    }
  }

  // Feed GMGN (sumber Flap/four.meme) — token + data ekstra (smart money, rug ratio, dll)
  let dariGmgn = 0;
  for (const chain of chains) {
    // Trenches resmi (OpenAPI) lebih andal; feed web dipakai sebagai pelengkap
    for (const t of await fetchTrenches(chain)) {
      ingest(t);
      dariGmgn++;
    }
    const pairs = await fetchGmgnNewPairs(chain);
    for (const p of pairs) {
      ingest(p.token);
      const row = getTokenByAddress(p.token.chain, p.token.address);
      if (row) setTokenGmgn(row.id, JSON.stringify(p.extras));
      dariGmgn++;
    }
  }
  logger.info(
    `Discovery: ${found.length} token terpantau (+${dariGmgn} GMGN, +${dariRpc} RPC), ${baru} baru.`,
  );

  // Hitung ulang panas kategori (cat/dog/ai/…) dari kondisi pasar sekarang
  refreshCategoryNarratives();
}

export async function newsTick(): Promise<void> {
  if (scanningPaused) return;
  const signals = await fetchNewsSignals();
  recordNewsNarratives(signals);
  cleanupNarratives();
  if (signals.length > 0) logger.debug(`Berita: ${signals.length} judul diproses.`);
}

// Candle 15m untuk penilaian. GeckoTerminal sering membalas 429; tanpa candle bot
// "masuk buta" dan ambang naik +10 — WORLD (skor 71, vol1h $79rb) tertahan karena ini.
// Satu percobaan ulang setelah jeda biasanya cukup, karena limiter sudah mundur.
async function ohlcvDenganUlang(chain: Chain, pairAddress: string): Promise<Awaited<ReturnType<typeof fetchOhlcv>>> {
  let c = await fetchOhlcv(chain, pairAddress, "minute", 15, 120);
  if (c.length === 0) {
    await new Promise((r) => setTimeout(r, 5_000));
    c = await fetchOhlcv(chain, pairAddress, "minute", 15, 120);
  }
  return c;
}

// --- LENGKAPI VOLUME 1 JAM YANG HILANG ---
// Feed GMGN (Pump.fun, pons, flap, …) tidak membawa vol1h. Tanpa ini token-token
// itu TIDAK PERNAH lolos prefilter (butuh vol1h ≥ $5k), tidak pernah dinilai penuh,
// dan menumpuk di WATCHING dengan alasan "Volume 1 jam $0" — 473 token dalam 12 jam
// terakhir, padahal vol24h-nya jelas hidup. Sumber utama sinyal kita (pump.fun)
// praktis tersisih secara struktural. Di sini vol1h dilengkapi dari DexScreener
// (30 alamat per panggilan, host berbeda dari GMGN); yang belum punya pair di sana
// (masih di bonding curve) ditaksir dari vol24h — HANYA di memori untuk tick ini,
// tidak disimpan, supaya angka taksiran tidak mencemari DB.
async function lengkapiVolume1Jam(tokens: TokenRow[]): Promise<void> {
  const perlu = tokens.filter(
    (t) => (t.vol1h_usd === null || t.vol1h_usd === 0) && (t.vol24h_usd ?? 0) >= 3_000,
  );
  if (perlu.length === 0) return;
  const byChain = new Map<Chain, TokenRow[]>();
  for (const t of perlu.slice(0, 90)) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t);
    byChain.set(t.chain as Chain, arr);
  }
  let dariDex = 0;
  let ditaksir = 0;
  for (const [chain, arr] of byChain) {
    const fresh = await fetchPairsForTokens(chain, arr.map((t) => t.address));
    const dapat = new Set<string>();
    for (const fr of fresh) {
      const row = upsertToken(fr);
      dapat.add(row.address.toLowerCase());
      const t = arr.find((x) => x.address.toLowerCase() === row.address.toLowerCase());
      if (!t) continue;
      Object.assign(t, {
        vol1h_usd: row.vol1h_usd,
        vol24h_usd: row.vol24h_usd,
        liquidity_usd: row.liquidity_usd,
        mcap_usd: row.mcap_usd,
        price_usd: row.price_usd,
        buys1h: row.buys1h,
        sells1h: row.sells1h,
        pair_address: row.pair_address ?? t.pair_address,
      });
      if ((row.vol1h_usd ?? 0) > 0) dariDex++;
    }
    for (const t of arr) {
      if (dapat.has(t.address.toLowerCase()) || (t.vol1h_usd ?? 0) > 0 || !t.pair_created_at) continue;
      const umurJam = (Date.now() - t.pair_created_at) / 3_600_000;
      if (umurJam <= 0 || umurJam > 3) continue;
      // Token berumur <1 jam: seluruh vol24h-nya terjadi dalam 1 jam terakhir.
      // Lebih tua: dibagi rata per jam — taksiran KONSERVATIF, bukan pengganti data.
      t.vol1h_usd = Math.round((t.vol24h_usd ?? 0) * Math.min(1, 1 / umurJam));
      ditaksir++;
    }
  }
  if (dariDex + ditaksir > 0) {
    logger.debug(`vol1h dilengkapi: ${dariDex} dari DexScreener, ${ditaksir} ditaksir dari vol24h.`);
  }
}

// Syarat penuh sinyal — memakai setelan EFEKTIF per chain (global ditimpa perChain).
function prefilter(t: TokenRow): boolean {
  const s = screenerFor(t.chain);
  const liq = t.liquidity_usd ?? 0;
  const vol1h = t.vol1h_usd ?? 0;
  const vol24h = t.vol24h_usd ?? 0;
  const mcap = t.mcap_usd ?? 0;
  if (liq < s.likuiditasMinUsd) return false;
  if (vol1h < s.volume1JamMinUsd) return false;
  if (s.volume24JamMinUsd > 0 && vol24h < s.volume24JamMinUsd) return false;
  // mcap < $10k = data rusak/tidak wajar (contoh nyata: token dengan mcap $1)
  if (mcap > s.mcapMaksUsd || mcap < 10_000) return false;
  if (t.pair_created_at) {
    const age = Date.now() - t.pair_created_at;
    if (age < s.umurMinMenit * 60_000) return false;
    if (age > s.umurMaksJam * 3_600_000) return false;
  }
  return true;
}

// Syarat minimal untuk DINILAI (permintaan user: mcap/volume di luar syarat tetap dinilai).
// Hanya umur di luar jendela & data harga kosong yang tidak dinilai.
function bisaDinilai(t: TokenRow): boolean {
  const cfg = getConfig();
  if (!t.price_usd || t.price_usd <= 0) return false;
  if (t.pair_created_at) {
    const age = Date.now() - t.pair_created_at;
    if (age > cfg.screener.umurMaksJam * 3_600_000) return false;
  }
  return true;
}

export async function decisionTick(): Promise<void> {
  if (scanningPaused) return;
  const cfg = getConfig();

  // Batasi jumlah proposal per jam
  if (countProposalsSince(Date.now() - 3_600_000) >= cfg.screener.maxProposalPerJam) return;

  // Kandidat: semua token muda ber-harga DINILAI (permintaan user), tapi yang
  // memenuhi syarat penuh sinyal diprioritaskan di antrean.
  // Prioritas antrean: (1) memenuhi syarat sinyal, (2) TOKEN PALING SEGAR — untuk
  // ape, token umur < 2 jam harus didahulukan, (3) volume terbesar.
  const segar = (t: TokenRow): number =>
    t.pair_created_at && Date.now() - t.pair_created_at < 2 * 3_600_000 ? 1 : 0;
  const urutkan = (a: TokenRow, b: TokenRow): number => {
    const pa = prefilter(a) ? 1 : 0;
    const pb = prefilter(b) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const sa = segar(a);
    const sb = segar(b);
    if (sa !== sb) return sb - sa;
    return (b.vol1h_usd ?? 0) - (a.vol1h_usd ?? 0);
  };
  const news = listTokensByStatus("NEW", 200).filter(bisaDinilai).sort(urutkan);
  const watching = listTokensByStatus("WATCHING", 80)
    .filter(bisaDinilai)
    .sort((a, b) => {
      const pa = prefilter(a) ? 1 : 0;
      const pb = prefilter(b) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return a.last_updated_at - b.last_updated_at;
    });

  // Bersih-bersih: hanya UMUR yang membuat token berhenti dinilai (di luar jendela buruan),
  // plus token loyo yang sudah dinilai rendah & tak berkembang 24 jam.
  for (const t of [...listTokensByStatus("NEW", 500), ...listTokensByStatus("WATCHING", 300)]) {
    const umurJam = t.pair_created_at ? (Date.now() - t.pair_created_at) / 3_600_000 : null;
    if (umurJam !== null && umurJam > cfg.screener.umurMaksJam) {
      setTokenStatus(t.id, "IGNORED", `Di luar jendela buruan: umur ${Math.round(umurJam / 24)} hari (maks ${Math.round(cfg.screener.umurMaksJam / 24)} hari)`);
      continue;
    }
    if (
      t.last_score !== null &&
      t.last_score < 40 &&
      (t.liquidity_usd ?? 0) < cfg.screener.likuiditasMinUsd &&
      Date.now() - t.first_seen_at > 24 * 3_600_000
    ) {
      setTokenStatus(t.id, "IGNORED", `Skor ${t.last_score} & 24 jam tidak berkembang`);
    }
  }

  // Prioritas: kandidat SUNGGUHAN (lolos syarat pasar) diproses penuh lebih dulu.
  // Token jalur-hemat diproses borongan karena tidak memakai API sama sekali.
  await lengkapiVolume1Jam([...news, ...watching]);
  const semua = [...news, ...watching];
  // KANDIDAT LANGSUNG DARI SQL (lihat listKandidatPrefilter): sampel "terakhir
  // disentuh" membuat 726 token yang lolos syarat pasar hampir tak pernah dinilai.
  // Ambang likuiditas dipakai yang paling longgar lintas chain; prefilter() per-chain
  // tetap menyaring ulang di bawah.
  const liqMinSemuaChain = Math.min(
    cfg.screener.likuiditasMinUsd,
    ...Object.values(cfg.screener.perChain).map((p) => p.likuiditasMinUsd ?? Infinity),
  );
  const dariSql = listKandidatPrefilter({
    liqMinUsd: liqMinSemuaChain,
    vol1hMinUsd: cfg.screener.volume1JamMinUsd,
    mcapMaksUsd: cfg.screener.mcapMaksUsd,
    umurMinMenit: cfg.screener.umurMinMenit,
    umurMaksJam: cfg.screener.umurMaksJam,
    limit: 60,
  }).filter(bisaDinilai);
  const sudahAda = new Set(semua.map((t) => t.id));
  const gabungan = [...semua, ...dariSql.filter((t) => !sudahAda.has(t.id))];
  // Dahulukan yang belum pernah dinilai, lalu yang paling lama tidak dinilai —
  // supaya 10 slot penuh per siklus tidak dihabiskan token yang sama berulang-ulang.
  const layak = gabungan
    .filter((t) => prefilter(t))
    .sort((a, b) => (a.last_scored_at ?? 0) - (b.last_scored_at ?? 0));
  const hemat = semua.filter((t) => !prefilter(t));
  const kandidat = [...layak.slice(0, 10), ...hemat.slice(0, 40)];
  if (kandidat.length === 0) return;

  // Nilai 3 token BERBARENGAN — untuk ape, kecepatan penilaian menentukan.
  const mulai = Date.now();
  const PARALEL = 6;
  let selesai = 0;
  for (let i = 0; i < kandidat.length; i += PARALEL) {
    if (countProposalsSince(Date.now() - 3_600_000) >= cfg.screener.maxProposalPerJam) break;
    const batch = kandidat.slice(i, i + PARALEL);
    await Promise.all(
      batch.map((t) =>
        evaluateCandidate(t.id)
          .then(() => {
            selesai++;
          })
          .catch((err) =>
            logger.warn({ err: String(err), token: t.symbol ?? t.address }, "evaluateCandidate gagal"),
          ),
      ),
    );
  }
  const detik = (Date.now() - mulai) / 1000;
  logger.info(
    `Penilaian: ${selesai} token dalam ${detik.toFixed(1)}s ` +
      `(${layak.length > 0 ? Math.min(layak.length, 10) : 0} penuh + ${Math.min(hemat.length, 40)} hemat, antrean layak: ${layak.length})`,
  );
}

// Bangun laporan keamanan dari data GMGN (feed new-pairs) supaya tidak perlu
// menunggu GoPlus yang lambat. Ini jalur cepat untuk token dari launchpad.
function securityFromGmgn(token: TokenRow): SecurityReport | null {
  if (!token.gmgn_json) return null;
  let g: Record<string, number | boolean | null>;
  try {
    g = JSON.parse(token.gmgn_json);
  } catch {
    return null;
  }
  if (g.isHoneypot === undefined || g.isHoneypot === null) return null;
  // renounced_mint/freeze hanya bermakna di Solana (lihat catatan di gmgnOpen.ts)
  const solana = token.chain === "solana";
  const pct = (v: unknown): number | null => {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return n <= 1 ? n * 100 : n;
  };
  const lock = pct(g.lockPercent) ?? 0;
  const burn = pct(g.burnRatio) ?? 0;
  return {
    chain: token.chain as Chain,
    address: token.address,
    isHoneypot: g.isHoneypot === 1,
    buyTaxPct: pct(g.buyTax),
    sellTaxPct: pct(g.sellTax),
    isMintable: solana ? (g.renouncedMint === 1 ? false : g.renouncedMint === 0 ? true : null) : null,
    isOpenSource: null,
    canTakeBackOwnership: null,
    lpLockedOrBurned: lock + burn > 50,
    lpLockedPct: lock + burn,
    top10HolderPct: pct(g.top10HolderRate),
    holderCount: token.holder_count,
    creatorPct: pct(g.devTeamHoldRate),
    freezeAuthority: solana ? (g.renouncedFreeze === 1 ? false : g.renouncedFreeze === 0 ? true : null) : null,
    mintAuthority: solana ? (g.renouncedMint === 1 ? false : g.renouncedMint === 0 ? true : null) : null,
    dataLengkap: true,
  };
}

async function evaluateCandidate(tokenId: number): Promise<void> {
  const mulai = Date.now();
  const cfg = getConfig();
  const token = getTokenById(tokenId);
  if (!token) return;
  if (hasActiveProposalForToken(tokenId)) return;

  // --- Enrichment: SEMUA panggilan API jalan BERBARENGAN (host berbeda = antrean
  //     rate-limit terpisah), bukan berurutan. Ini pemangkas waktu terbesar. ---
  const gmgnSec = securityFromGmgn(token);

  // JALUR HEMAT: token yang TIDAK MUNGKIN jadi sinyal (likuiditas/volume/MCAP di
  // luar syarat) tetap DINILAI — tapi TANPA panggilan API mahal. Skornya dihitung
  // dari data yang sudah ada di DB. Ini menghemat ~97% kuota API, karena dari 5.500
  // token antre hanya ~140 yang benar-benar bisa jadi sinyal.
  if (!prefilter(token)) {
    const secLama: SecurityReport = token.security_json
      ? { ...(JSON.parse(token.security_json) as SecurityReport), chain: token.chain as Chain }
      : {
          chain: token.chain as Chain, address: token.address,
          isHoneypot: null, buyTaxPct: null, sellTaxPct: null, isMintable: null,
          isOpenSource: null, canTakeBackOwnership: null, lpLockedOrBurned: null,
          lpLockedPct: null, top10HolderPct: null, holderCount: token.holder_count,
          creatorPct: null, freezeAuthority: null, mintAuthority: null, dataLengkap: false,
        };
    const riskH = evaluateRisk(token, secLama);
    const hqH = evaluateHolders(token, {
      holders: token.holders_json ? (JSON.parse(token.holders_json) as never) : [],
      holderCount: token.holder_count,
      sumber: "tidak-ada",
      dataLengkap: false,
    });
    const taH = analyze([], token.price_usd);
    const hasilH = scoreToken(token, secLama, riskH, hqH, taH, narrativeBoostFor(token));
    setTokenScore(token.id, hasilH.score);
    setTokenStatus(
      token.id,
      riskH.hardReject || hqH.hardReject ? "REJECTED" : "WATCHING",
      riskH.hardReject
        ? (riskH.rejectReason ?? "Risiko")
        : `Skor ${hasilH.score}/100 (penilaian hemat) — ${riskH.alasanTidakLayak ?? "belum memenuhi syarat pasar"}`,
    );
    return;
  }

  const punyaOpenApi = !!cfg.sumberData.gmgnApiKey;

  const [tokenInfo, secOpen, holdersOpen, topTraders, secGoplus, holdersGmgn, holdersBirdeye, candles] =
    await Promise.all([
      // --- GMGN OpenAPI resmi (sumber utama kalau API key terisi) ---
      punyaOpenApi ? fetchTokenInfo(token.chain as Chain, token.address) : Promise.resolve(null),
      punyaOpenApi && !gmgnSec ? fetchSecurityOpen(token.chain as Chain, token.address) : Promise.resolve(null),
      punyaOpenApi ? fetchTopHoldersOpen(token.chain as Chain, token.address) : Promise.resolve(null),
      punyaOpenApi ? fetchTopTraders(token.chain as Chain, token.address) : Promise.resolve(null),
      // --- GoPlus: WAJIB untuk EVM (BNB/Base) karena dialah yang menganalisa
      //     kontrak sungguhan (is_mintable, honeypot). Solana cukup dari GMGN. ---
      token.chain !== "solana" || (!gmgnSec && !punyaOpenApi)
        ? fetchSecurity(token.chain as Chain, token.address)
        : Promise.resolve(null),
      cfg.sumberData.gmgnData && !punyaOpenApi
        ? fetchTopHolders(token.chain as Chain, token.address)
        : Promise.resolve({ holders: [], holderCount: null, sumber: "tidak-ada" as const, dataLengkap: false }),
      fetchTopHoldersBirdeye(token.chain as Chain, token.address, token.price_usd),
      token.pair_address
        ? ohlcvDenganUlang(token.chain as Chain, token.pair_address)
        : Promise.resolve([]),
    ]);

  // Gabungkan sumber keamanan: GMGN (holder/LP/launchpad) + GoPlus (analisa kontrak EVM).
  // Nilai yang tidak diketahui (null) di sumber utama diisi dari sumber lain.
  const dasar = secOpen ?? gmgnSec ?? secGoplus;
  const sec: SecurityReport = dasar
    ? {
        ...dasar,
        // GoPlus adalah otoritas untuk analisa kontrak EVM
        isHoneypot: dasar.isHoneypot ?? secGoplus?.isHoneypot ?? null,
        isMintable: dasar.isMintable ?? secGoplus?.isMintable ?? null,
        buyTaxPct: dasar.buyTaxPct ?? secGoplus?.buyTaxPct ?? null,
        sellTaxPct: dasar.sellTaxPct ?? secGoplus?.sellTaxPct ?? null,
        canTakeBackOwnership: dasar.canTakeBackOwnership ?? secGoplus?.canTakeBackOwnership ?? null,
        isOpenSource: dasar.isOpenSource ?? secGoplus?.isOpenSource ?? null,
        lpLockedOrBurned: dasar.lpLockedOrBurned ?? secGoplus?.lpLockedOrBurned ?? null,
        top10HolderPct: dasar.top10HolderPct ?? secGoplus?.top10HolderPct ?? null,
        holderCount: dasar.holderCount ?? secGoplus?.holderCount ?? null,
        dataLengkap: dasar.dataLengkap || (secGoplus?.dataLengkap ?? false),
      }
    : {
        chain: token.chain as Chain,
        address: token.address,
        isHoneypot: null, buyTaxPct: null, sellTaxPct: null, isMintable: null,
        isOpenSource: null, canTakeBackOwnership: null, lpLockedOrBurned: null,
        lpLockedPct: null, top10HolderPct: null, holderCount: null, creatorPct: null,
        freezeAuthority: null, mintAuthority: null, dataLengkap: false,
      };
  setTokenSecurity(token.id, JSON.stringify({ ...sec, raw: undefined }));

  // Data kaya OpenAPI (KOL, dev holding, bundle, rat wallet) + rekam jejak trader
  // disimpan ke gmgn_json supaya dipakai mesin risiko & holder.
  if (tokenInfo || topTraders?.dataAda) {
    const lama = token.gmgn_json ? (JSON.parse(token.gmgn_json) as Record<string, unknown>) : {};
    setTokenGmgn(
      token.id,
      JSON.stringify({
        ...lama,
        ...(tokenInfo
          ? {
              kolCount: tokenInfo.kolCount,
              smartDegenCount: tokenInfo.smartMoneyCount ?? lama.smartDegenCount,
              renownedCount: tokenInfo.kolCount ?? lama.renownedCount,
              bundlerRate: tokenInfo.bundleRatio,
              ratTraderRate: tokenInfo.ratWalletRatio,
              sniperRate: tokenInfo.sniperRatio,
              devTeamHoldRate: tokenInfo.devHoldRatio ?? lama.devTeamHoldRate,
              top10HolderRate: tokenInfo.top10Pct ?? lama.top10HolderRate,
              lockPercent: tokenInfo.lockedRatio ?? lama.lockPercent,
              launchpad: tokenInfo.launchpad ?? lama.launchpad,
              athPrice: tokenInfo.athPrice,
            }
          : {}),
        ...(topTraders?.dataAda
          ? {
              traderProfitCount: topTraders.jumlahProfit,
              traderHoldCount: topTraders.jumlahMasihHold,
              traderTaggedCount: topTraders.jumlahBertag,
              traderTotal: topTraders.traders.length,
              // Pemegang yang TIDAK PERNAH MEMBELI (token dikirim ke dia).
              // Riset: ini satu-satunya pembeda yang biner & tidak bisa dipalsukan —
              // jauh lebih andal daripada ambang nominal posisi.
              traderDidebuCount: topTraders.jumlahDidebu,
            }
          : {}),
      }),
    );
  }
  if (tokenInfo?.holderCount) {
    upsertToken({ chain: token.chain, address: token.address, holderCount: tokenInfo.holderCount });
  }

  // Urutan sumber holder: OpenAPI resmi → feed GMGN → Birdeye
  let holdersReport =
    holdersOpen?.dataLengkap ? holdersOpen : holdersGmgn.dataLengkap ? holdersGmgn : holdersBirdeye;
  // fallback jumlah holder dari GoPlus
  if (holdersReport.holderCount === null && sec.holderCount !== null) {
    holdersReport.holderCount = sec.holderCount;
  }
  setTokenHolders(token.id, JSON.stringify(holdersReport.holders.slice(0, 20)), holdersReport.holderCount);
  // Rekam jejak wallet: simpan siapa saja top holder token ini dari waktu ke waktu
  if (holdersReport.holders.length > 0) {
    saveHolderSnapshot(token.id, token.chain, holdersReport.holders);
  }

  const fresh = getTokenById(tokenId)!;

  // --- Syarat khusus chain: fee pool minimal & wajib lolos audit kontrak ---
  const sc = screenerFor(fresh.chain);
  if (sc.feePoolMinUsd > 0) {
    let fee = tokenInfo?.totalFeeUsd ?? null;
    let feeTaksiran = false;
    if (fee === null) {
      // GMGN sering tidak memberi total_fee (rate limit / belum diindeks). Akibatnya
      // 124 token Robinhood tertahan "data belum tersedia" — termasuk NAV (vol24h
      // $3,1jt) dan QI ($1,1jt), yang jelas bukan token sepi. Tujuan syarat ini adalah
      // "aktivitas nyata", jadi ditaksir dari volume: pool Robinhood memakai fee
      // 0,3–1% → dipakai 0,5%. Angka diberi label taksiran supaya tidak menyamar.
      const vol = fresh.vol24h_usd ?? 0;
      if (vol > 0) {
        fee = vol * 0.005;
        feeTaksiran = true;
      }
    }
    if (fee === null) {
      setTokenStatus(token.id, "WATCHING", `Data fee pool & volume belum tersedia (syarat: min ${sc.feePoolMinUsd})`);
      return;
    }
    if (fee < sc.feePoolMinUsd) {
      setTokenStatus(
        token.id,
        "WATCHING",
        `Fee pool ${feeTaksiran ? "≈" : ""}${Math.round(fee)}${feeTaksiran ? " (taksiran dari volume)" : ""} < minimum ${sc.feePoolMinUsd} — aktivitas belum cukup nyata`,
      );
      return;
    }
  }
  if (sc.wajibAuditLolos && !sec.dataLengkap) {
    setTokenStatus(token.id, "WATCHING", "Audit kontrak tidak lengkap — wajib lolos audit di chain ini");
    return;
  }

  // --- Risk (hard reject) ---
  const risk = evaluateRisk(fresh, sec);
  if (risk.hardReject) {
    setTokenStatus(token.id, "REJECTED", risk.rejectReason ?? "Risiko");
    logger.info(`Tolak ${fresh.symbol ?? fresh.address}: ${risk.rejectReason}`);
    return;
  }

  // --- Kualitas holder ---
  const hq = evaluateHolders(fresh, holdersReport);
  if (hq.hardReject) {
    setTokenStatus(token.id, "REJECTED", hq.rejectReason ?? "Holder jelek");
    logger.info(`Tolak ${fresh.symbol ?? fresh.address}: ${hq.rejectReason}`);
    return;
  }

  // --- TA: candle 15 menit sudah diambil paralel di atas ---
  const ta = analyze(candles, fresh.price_usd);
  if (ta.grafikTangga) {
    setTokenStatus(token.id, "REJECTED", "Grafik tangga — pola jebakan (pembeli tunggal banyak wallet)");
    logger.info(`Tolak ${fresh.symbol ?? fresh.address}: grafik tangga (jebakan)`);
    return;
  }
  if (ta.volumeSisir) {
    setTokenStatus(
      token.id,
      "REJECTED",
      "Volume seperti sisir (tinggi batang seragam) — volume mesin, bukan minat orang",
    );
    logger.info(`Tolak ${fresh.symbol ?? fresh.address}: volume sisir (wash trading)`);
    return;
  }
  if (ta.structure === "BEARISH") {
    setTokenStatus(token.id, "WATCHING", "Struktur bearish — jangan lawan struktur");
    return;
  }

  // --- Skor + narasi ---
  const narasi = narrativeBoostFor(fresh);
  setTokenNarrativeTags(fresh.id, tokenKeywords(fresh));
  const hasil = scoreToken(fresh, sec, risk, hq, ta, narasi);

  // --- Wallet pantauan ikut pegang? (whale/KOL yang Anda ikuti) ---
  const pantauan = listWalletWatch().filter((w) => w.chain === fresh.chain);
  let walletPantauanCocok: typeof pantauan = [];
  let adaFlipper = false;
  if (pantauan.length > 0) {
    const pemegang = new Set<string>([
      ...(topTraders?.traders.filter((t) => t.masihHold).map((t) => t.address) ?? []),
      ...holdersReport.holders.map((h) => h.address),
    ]);
    walletPantauanCocok = pantauan.filter((w) => pemegang.has(w.address));
    if (walletPantauanCocok.length > 0) {
      hasil.score = Math.min(100, hasil.score + 12);
      adaFlipper = walletPantauanCocok.some((w) => w.gaya === "FLIPPER");
      hasil.checklist.push({
        label: "⭐ Wallet pantauan ikut pegang",
        ok: true,
        detail: walletPantauanCocok.map((w) => w.label ?? w.address.slice(0, 6)).join(", ") +
          (adaFlipper ? " (ada FLIPPER — TP cepat)" : ""),
      });
    }
  }
  setTokenScore(fresh.id, hasil.score);

  // Tanpa data candle (mis. Robinhood Chain belum diindeks GeckoTerminal) kita
  // masuk BUTA secara teknikal — tidak ada support, tidak ada struktur, anti-kejar
  // pun tidak bisa bekerja. Pelajaran MACRODUCK: butuh bukti lain yang lebih kuat.
  const butaTeknikal = ta.structure === "TIDAK_CUKUP_DATA" && ta.supports.length === 0;
  const ambangEfektif = butaTeknikal ? sc.skorMinimum + cfg.screener.penaltiTanpaCandle : sc.skorMinimum;
  if (butaTeknikal && hasil.score >= sc.skorMinimum && hasil.score < ambangEfektif) {
    setTokenStatus(
      token.id,
      "WATCHING",
      `Skor ${hasil.score}/100 — tanpa data chart, ambang dinaikkan ke ${ambangEfektif} (masuk buta secara teknikal)`,
    );
    return;
  }
  if (hasil.score < sc.skorMinimum) {
    setTokenStatus(
      token.id,
      "WATCHING",
      `Skor ${hasil.score}/100 — belum layak beli (minimum ${sc.skorMinimum}), terus dipantau`,
    );
    return;
  }

  // --- Gerbang PERSONA: syarat wajib sesuai gaya berburu yang dipilih ---
  const persona = getPersona(cfg.strategi.persona);
  const gmgnData = fresh.gmgn_json ? (JSON.parse(fresh.gmgn_json) as Record<string, number | null>) : {};
  const s = persona.syarat;
  const tolakPersona = (alasan: string): void => {
    setTokenStatus(token.id, "WATCHING", `Skor ${hasil.score}/100 — ${alasan} (syarat persona ${persona.nama})`);
  };
  if (s.minSmartMoney !== undefined && (gmgnData.smartDegenCount ?? 0) < s.minSmartMoney) {
    tolakPersona(`smart money ${gmgnData.smartDegenCount ?? 0} < ${s.minSmartMoney}`);
    return;
  }
  if (s.minKol !== undefined && (gmgnData.kolCount ?? gmgnData.renownedCount ?? 0) < s.minKol) {
    tolakPersona(`KOL ${gmgnData.kolCount ?? 0} < ${s.minKol}`);
    return;
  }
  if (s.wajibNarasiCocok && narasi.cocok.length === 0) {
    tolakPersona("tidak cocok narasi/meta panas");
    return;
  }
  if (s.wajibStrukturBullish && ta.structure !== "BULLISH") {
    tolakPersona(`struktur ${ta.structure}, bukan BULLISH`);
    return;
  }
  if (s.minHolder !== undefined && (fresh.holder_count ?? 0) < s.minHolder) {
    tolakPersona(`holder ${fresh.holder_count ?? 0} < ${s.minHolder}`);
    return;
  }
  if (s.maksUmurJam !== undefined && fresh.pair_created_at) {
    const umurJam = (Date.now() - fresh.pair_created_at) / 3_600_000;
    if (umurJam > s.maksUmurJam) {
      tolakPersona(`umur ${umurJam.toFixed(1)} jam > ${s.maksUmurJam} jam`);
      return;
    }
  }

  // Skor lolos TAPI syarat pasar belum terpenuhi → dinilai & dipantau, bukan sinyal
  if (!risk.layakSinyal) {
    setTokenStatus(
      token.id,
      "WATCHING",
      `Skor ${hasil.score}/100 ✓ tapi ${risk.alasanTidakLayak ?? "syarat pasar belum terpenuhi"} — dipantau sampai memenuhi syarat`,
    );
    return;
  }

  // --- Rencana ladder ---
  const price = ta.lastPrice ?? fresh.price_usd;
  if (!price || price <= 0) return;
  // --- Ukuran posisi dari RISIKO (prinsip O5), bukan angka tetap ---
  const sizing = hitungUkuranPosisi();
  if (!sizing.layak) {
    setTokenStatus(token.id, "WATCHING", sizing.alasan);
    return;
  }
  const modal = sizing.usd;
  // Persona ikut menentukan gaya entry (agresif/sabar), SL, dan TP
  const override: Partial<StrategiConfig> = { ...persona.strategi };
  // Aturan user: bundler lumayan tinggi → jual SEMUA di TP, jangan sisakan moonbag
  // (token begitu biasanya rug sendiri ke depannya)
  const bundlerModerat = risk.flags.includes("BUNDLE_TINGGI") && !risk.hardReject;
  if (bundlerModerat && cfg.strategi.jualHabisJikaBundler) {
    override.takeProfit = [{ naikPct: 100, jualPorsi: 1 }];
    override.trailingStopPct = null;
  }
  // Ikut wallet FLIPPER (beli→shill→jual): TP cepat sebelum dia buang
  if (adaFlipper) {
    override.takeProfit = [{ naikPct: cfg.walletPantau.tpIkutFlipperPct, jualPorsi: 1 }];
    override.trailingStopPct = null;
    override.antiKejarNaikPct = 25;
  }
  const plan = buildPlan(price, ta, modal, override, fresh.liquidity_usd);

  // --- GERBANG BIAYA (prinsip O2): tolak kalau ongkos pulang-pergi tidak masuk akal ---
  if (plan.biaya && !plan.biaya.layak) {
    setTokenStatus(token.id, "WATCHING", plan.biaya.alasanTidakLayak ?? "Biaya eksekusi terlalu besar");
    logger.info(`Tolak ${fresh.symbol ?? fresh.address}: ${plan.biaya.alasanTidakLayak}`);
    return;
  }
  if (bundlerModerat && cfg.strategi.jualHabisJikaBundler) {
    plan.catatan.push("⚠️ Bundler lumayan tinggi → TP jual SEMUA di +100%, tanpa moonbag (rawan rug ke depan).");
  }
  if (adaFlipper) {
    plan.catatan.push(`⚡ Ikut wallet FLIPPER → TP cepat +${cfg.walletPantau.tpIkutFlipperPct}% jual semua (jangan keduluan dia).`);
  }

  // Anti-kejar penuh: tidak ada satu pun order yang bisa dipasang (harga terlalu
  // tinggi dari base & belum ada support valid) → tunggu koreksi, bukan ape.
  if (plan.rungs.length === 0) {
    setTokenStatus(
      token.id,
      "WATCHING",
      `Skor ${hasil.score}/100 ✓ tapi harga sudah lari ${ta.kenaikanDariBasePct?.toFixed(0) ?? "?"}% dari base — menunggu koreksi ke support (anti-kejar)`,
    );
    return;
  }

  // --- DEWAN AI: beberapa model menilai independen; minimal N setuju baru lolos ---
  const dewan = await runDewanAi(buildDossier(fresh, hasil.score, hasil.checklist, risk.flags, plan), {
    subjek: `$${fresh.symbol ?? "?"} (${fresh.chain}) — skor ${hasil.score}/100`,
  });
  if (dewan) {
    for (const v of dewan.votes) {
      hasil.checklist.push({
        label: `🤖 ${v.model.split("/")[1] ?? v.model}`,
        ok: v.keputusan === "SETUJU" ? true : v.keputusan === "TOLAK" ? false : null,
        detail: `${v.keputusan}${v.keyakinan !== null ? ` (${v.keyakinan}%)` : ""} — ${v.alasan}`,
      });
    }
    if (!dewan.lolos) {
      setTokenStatus(
        token.id,
        "WATCHING",
        dewan.dewanMati
          ? `Skor ${hasil.score}/100 ✓ tapi Dewan AI MATI (semua model error) — sinyal ditahan demi keamanan`
          : `Skor ${hasil.score}/100 ✓ tapi Dewan AI hanya ${dewan.setuju}/${dewan.total} setuju (butuh ${cfg.dewanAi.minSetuju})`,
      );
      return;
    }
  }

  const thesisParts = [
    `Skor ${hasil.score}/100.`,
    dewan ? `Dewan AI: ${dewan.setuju}/${dewan.total} setuju.` : "",
    narasi.cocok.length > 0 ? `Narasi: ${narasi.cocok.join(", ")}.` : "",
    hq.ringkasan ? `Holder: ${hq.ringkasan}.` : "",
    risk.flags.length > 0 ? `Flag: ${risk.flags.join(", ")}.` : "",
  ].filter(Boolean);

  const mode = cfg.umum.modeEksekusi;
  const proposal = insertProposal({
    tokenId: fresh.id,
    score: hasil.score,
    checklist: hasil.checklist,
    riskFlags: risk.flags,
    thesis: thesisParts.join(" "),
    plan,
    status: mode === "AUTO" ? "AUTO" : "PENDING",
  });
  setTokenStatus(token.id, "PROPOSED");
  logger.info(
    `PROPOSAL #${proposal.id}: ${fresh.symbol ?? fresh.address} skor ${hasil.score} (${mode}) — dinilai dalam ${((Date.now() - mulai) / 1000).toFixed(1)}s`,
  );

  for (const fn of proposalHandlers) {
    await Promise.resolve(fn({ proposal, token: fresh, plan, scoreResult: hasil })).catch((err) =>
      logger.warn({ err: String(err) }, "proposalHandler gagal"),
    );
  }
}

// SAPUAN RUG. `refreshWatchedTick` hanya memantau token WATCHING/PROPOSED, jadi
// token yang sudah kita TOLAK tidak pernah ditengok lagi — padahal rug justru
// biasanya datang sesudah itu. Kasus PEPEFART: snapshot terakhir kita MC $216rb
// (terlihat sehat), beberapa menit kemudian ambruk ke $2rb, dan bot tidak pernah
// tahu. Akibatnya rekam jejak wallet tidak pernah dihukum untuk rug tersebut.
export async function sweepRugTick(): Promise<void> {
  if (scanningPaused) return;
  const cfg = getConfig();

  // TAHAP A — gratis: rug yang sudah terbukti dari data tersimpan (tanpa API).
  let dariData = 0;
  const lantaiRugUsd = Math.max(2_000, cfg.screener.likuiditasMinUsd * 0.25);
  for (const t of listRugTerbuktiDariData(cfg.screener.likuiditasMinUsd, lantaiRugUsd)) {
    setTokenStatus(t.id, "RUGGED", "Likuiditas ditarik >80% dari puncak (sapuan)");
    dariData++;
  }
  if (dariData > 0) logger.info(`Sapuan rug (dari data tersimpan): ${dariData} token ditandai RUGGED.`);

  // TAHAP B — cek ulang lewat API (DexScreener, batch 30), dahulukan yang paling
  // lama tidak ditengok. Host berbeda dari GMGN → tidak menambah tekanan di sana.
  const kandidat = listTokenUntukSapuanRug(cfg.screener.likuiditasMinUsd, Date.now() - 24 * 3_600_000, 120);
  const byChain = new Map<Chain, string[]>();
  for (const t of kandidat) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
  }
  let ditemukan = 0;
  for (const [chain, addrs] of byChain) {
    for (let i = 0; i < addrs.length; i += 30) {
      const fresh = await fetchPairsForTokens(chain, addrs.slice(i, i + 30));
      for (const fr of fresh) {
        const row = upsertToken(fr);
        const maxLiq = getMaxSnapshotLiquidity(row.id);
        if (
          row.status !== "RUGGED" &&
          maxLiq !== null &&
          maxLiq >= cfg.screener.likuiditasMinUsd &&
          (row.liquidity_usd ?? 0) < maxLiq * 0.2
        ) {
          setTokenStatus(row.id, "RUGGED", "Likuiditas ditarik >80% dari puncak (sapuan)");
          ditemukan++;
        }
      }
    }
  }
  if (ditemukan > 0) logger.info(`Sapuan rug: ${ditemukan} token baru ditandai RUGGED dari ${kandidat.length} diperiksa.`);

  // TAHAP C — kredit rekam jejak wallet, BERURUTAN dan DIBATASI 8 per tick.
  // Dulu: `void creditEarlyHoldersForToken(...)` untuk ~500 token sekaligus → banjir
  // permintaan GMGN, rate limit tersumbat belasan menit, dan yang gagal tak pernah
  // diulang. Sekarang antrean kecil yang terus berjalan tiap tick sampai habis.
  const antre = listRuggedBelumDikredit(8);
  let dikredit = 0;
  for (const t of antre) {
    const kunciCoba = `wcredit_coba_${t.id}`;
    const coba = Number(kvGet(kunciCoba) ?? "0") + 1;
    kvSet(kunciCoba, String(coba));
    try {
      await creditEarlyHoldersForToken(t.id, "rug");
    } catch (err) {
      logger.warn({ err: String(err) }, `Kredit rug #${t.id} gagal`);
    }
    if (kvGet(`wcredit_${t.id}_rug`) !== null) dikredit++;
    else if (coba >= 3) kvSet(`wcredit_gagal_${t.id}`, "1"); // pool mati — jangan antre selamanya
  }
  if (antre.length > 0) logger.info(`Kredit rug: ${dikredit}/${antre.length} diproses (antrean 8 per tick).`);
}

// Refresh data pasar untuk token WATCHING/PROPOSED agar snapshot & tren tetap hidup.
export async function refreshWatchedTick(): Promise<void> {
  if (scanningPaused) return;
  const watched = [...listTokensByStatus("WATCHING", 30), ...listTokensByStatus("PROPOSED", 20)];
  const byChain = new Map<Chain, string[]>();
  for (const t of watched) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
  }
  for (const [chain, addrs] of byChain) {
    const fresh = await fetchPairsForTokens(chain, addrs);
    for (const f of fresh) {
      const row = upsertToken(f);
      insertSnapshot(row.id, {
        priceUsd: row.price_usd,
        mcapUsd: row.mcap_usd,
        liquidityUsd: row.liquidity_usd,
        vol24hUsd: row.vol24h_usd,
        holderCount: row.holder_count,
      });
      // Deteksi rug pada token yang dipantau: likuiditas anjlok >80% dari puncak
      const maxLiq = getMaxSnapshotLiquidity(row.id);
      if (
        row.status !== "RUGGED" &&
        maxLiq !== null &&
        maxLiq >= getConfig().screener.likuiditasMinUsd &&
        (row.liquidity_usd ?? 0) < maxLiq * 0.2
      ) {
        setTokenStatus(row.id, "RUGGED", "Likuiditas ditarik >80% dari puncak");
        void creditEarlyHoldersForToken(row.id, "rug");
      }
    }
  }
}
