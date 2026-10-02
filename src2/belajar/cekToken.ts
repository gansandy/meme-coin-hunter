// /cek <CA> [chain] — laporan kelayakan satu token untuk user (7 Sep 2026): pasar, keamanan, holder, siapa yang pegang
// (trader inti F4 / copyfomo / smart money), untung atau floating, rata-rata beli, alert copyfomo, narasi, dan
// verdict saringan F4. Hanya membaca API yang sudah dipakai bot (DexScreener, GMGN) + DB. Tidak membuka posisi.
//
// 10 Sep 2026 (rencana cari-runner §8): dipecah menjadi tiga lapis supaya dashboard "Cek CA" dan Telegram memakai
// data yang sama —
//   ambilSumberCek()   : semua panggilan luar (DexScreener 1× per chain tebakan, GMGN 3×) + bacaan DB → SumberCek
//   susunObjekCek()    : murni (tanpa jaringan) SumberCek → ObjekCek (JSON untuk /api/v2/cek)
//   formatTeksCek()    : ObjekCek → teks Telegram = teks LAMA persis + baris "Volume: …" (label VOLUME-1) + 3 baris
//                        baru (👛 Wallet, 💭 Thesis, 🏃 Runner) + tautan dashboard #cek=<chain>:<ca>
//   laporanCekToken()  : pembungkus lama (/cek) — tidak berubah bagi pemanggil.
// Lapisan wallet (kualitasWalletToken), thesis (thesisToken) dan runner (skorMasukToken) hanya DB.
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSet } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { fetchTokenInfo, fetchSecurityOpen, fetchTopTradersMentah, type GmgnTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain, SecurityReport } from "../collectors/types.js";
import { kualitasWalletToken, type KualitasWalletToken } from "./walletKonfirmasi.js";
import { thesisToken, type ThesisToken } from "./thesisKol.js";
import { alasanScamTransferIn, ringkasTransferIn } from "../keputusan/scamTransferIn.js";
import { skorMasukToken } from "./runnerWatch.js";
import { ringkasKomponenMasuk } from "../runner/skorMasuk.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";

export interface DsPair {
  chainId?: string; priceUsd?: string; fdv?: number; marketCap?: number; pairCreatedAt?: number; pairAddress?: string;
  liquidity?: { usd?: number }; volume?: { h24?: number; h1?: number; m5?: number };
  txns?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  priceChange?: { h1?: number; h24?: number }; baseToken?: { symbol?: string; name?: string };
}
const usd = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "?" : n >= 1000 ? `$${Math.round(n).toLocaleString("en")}` : `$${n.toFixed(2)}`);
const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : `${(x * 100).toFixed(0)}%`);
const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const CHAIN_SAH: Chain[] = ["robinhood", "bsc", "base", "solana", "arc"];
export const chainSah = (c: string | undefined | null): c is Chain => !!c && (CHAIN_SAH as string[]).includes(c);
/** Alamat dashboard untuk tautan dari Telegram (server produksi). */
export const URL_DASHBOARD = "http://162.243.55.229:8787";
export const tautanDashboardCek = (chain: string, ca: string) => `${URL_DASHBOARD}/#cek=${chain}:${ca}`;

export async function pairDexScreener(chain: Chain, ca: string): Promise<DsPair | null> {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`, { signal: AbortSignal.timeout(6000) });
    const arr = (await r.json()) as DsPair[];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return arr.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? null;
  } catch { return null; }
}

/** Tebak chain dari bentuk alamat + keberadaan pair di DexScreener. */
export async function tebakChain(ca: string, petunjuk?: string): Promise<{ chain: Chain; pair: DsPair | null } | null> {
  const kandidat: Chain[] = petunjuk ? [petunjuk as Chain] : /^0x[0-9a-fA-F]{40}$/.test(ca) ? ["robinhood", "bsc", "base"] : ["solana"];
  for (const chain of kandidat) {
    const pair = await pairDexScreener(chain, ca);
    if (pair) return { chain, pair };
  }
  return petunjuk ? { chain: petunjuk as Chain, pair: null } : null;
}

// ---------------------------------------------------------------------------------------------
// 1. Sumber: semua yang dibaca dari luar + DB, dibekukan agar susunObjekCek murni dan bisa diuji
// ---------------------------------------------------------------------------------------------
export interface SumberCek {
  ca: string; chain: Chain; pada: number;
  pair: DsPair | null; info: GmgnTokenInfo | null; sec: SecurityReport | null; top: Array<Record<string, unknown>>;
  inti: Set<string>; handleFomo: Set<string>; walletKe: Map<string, string>; walletKandidat: Map<string, string>;
  alerts: Array<{ pada: number; handle: string; arah: string; size_usd: number; harga: number | null }>;
  tok: { id: number; narrative_tags: string | null; last_score: number | null; symbol: string | null } | null;
  batas: { alertFomoMcapMaksUsd: number; alertFomoUmurMaksJam: number; top10MaksPct: number; maksKelipatanDariTrader: number };
  watch: { tier: number; masuk_pada: number; keluar_pada: number | null; state_pra: string; skor_terakhir: number | null; sumber_json: string | null } | null;
  wallet: KualitasWalletToken | null;
  thesis: ThesisToken;
  runner: ReturnType<typeof skorMasukToken>;
}

/** Bacaan DB saja (tanpa jaringan) untuk satu CA di satu chain. */
export function sumberDbCek(chain: Chain, ca: string, pada = Date.now()): Omit<SumberCek, "pair" | "info" | "sec" | "top" | "pada" | "ca" | "chain"> {
  const db = getDb();
  const cfg = getConfig();
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const handleFomo = new Set((db.prepare("SELECT DISTINCT lower(handle) AS h FROM kol_alert").all() as Array<{ h: string }>).map((x) => x.h));
  // Hanya wallet TERVERIFIKASI (alamat profil Fomo / ≥2 bukti kuat) yang disebut trader dan dihitung; wallet tebakan
  // ditampilkan sebagai "kandidat … (belum pasti)" tanpa dihitung (8 Sep 2026, StockCat: 0x24e9… "Binkieee" ternyata bukan).
  const walletKe = new Map<string, string>();
  for (const w of walletFomoTerpercaya(chain, cfg.fomoWallet.minHits)) walletKe.set(w.wallet.toLowerCase(), w.handle);
  const walletKandidat = new Map<string, string>();
  for (const w of db.prepare("SELECT lower(wallet) AS w, handle FROM fomo_wallet WHERE chain = ?").all(chain) as Array<{ w: string; handle: string }>) if (!walletKe.has(w.w)) walletKandidat.set(w.w, w.handle);
  const alerts = db.prepare("SELECT pada, handle, arah, size_usd, harga FROM kol_alert WHERE lower(ca) = lower(?) ORDER BY pada DESC LIMIT 12").all(ca) as SumberCek["alerts"];
  const tok = (db.prepare("SELECT id, narrative_tags, last_score, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as SumberCek["tok"] | undefined) ?? null;
  const adaWatch = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mikro_watch'").get();
  const watch = tok && adaWatch ? ((db.prepare("SELECT tier, masuk_pada, keluar_pada, state_pra, skor_terakhir, sumber_json FROM mikro_watch WHERE token_id = ?").get(tok.id) as SumberCek["watch"]) ?? null) : null;
  let wallet: KualitasWalletToken | null = null;
  if (tok) { try { wallet = kualitasWalletToken(tok.id, pada); } catch { wallet = null; } }
  let thesis: ThesisToken;
  try { thesis = thesisToken(ca, chain); } catch { thesis = { ca, chain, jumlahCaller: 0, perCaller: [], konfluensi: { copyfomo: 0, alpha: 0, china: 0, rhTape: 0, total: 0, jendelaJam: 24 }, conviction: [], ringkasan: "thesis tidak terbaca" }; }
  let runner: SumberCek["runner"] = null;
  if (tok) { try { runner = skorMasukToken(tok.id, pada); } catch { runner = null; } }
  return {
    inti, handleFomo, walletKe, walletKandidat, alerts, tok,
    batas: { alertFomoMcapMaksUsd: cfg.uji.alertFomoMcapMaksUsd, alertFomoUmurMaksJam: cfg.uji.alertFomoUmurMaksJam, top10MaksPct: cfg.gmgnTrade.top10MaksPct, maksKelipatanDariTrader: cfg.gmgnTrade.maksKelipatanDariTrader },
    watch, wallet, thesis, runner,
  };
}

/** Semua panggilan luar: DexScreener (tebak chain) + GMGN 3× (info, keamanan, top trader) — sama persis dengan /cek lama. */
export async function ambilSumberCek(caInput: string, chainOpt?: string): Promise<SumberCek | null> {
  if (!caInput || !caInput.trim()) return null; // CA tidak diberikan (bukan token tanpa data — argumen wajib hilang)
  const ca = caInput.trim();
  const petunjuk = chainOpt && chainOpt !== "auto" ? chainOpt : undefined;
  const tebak = await tebakChain(ca, petunjuk);
  if (!tebak) return null;
  const { chain, pair } = tebak;
  const [info, sec, top] = await Promise.all([
    fetchTokenInfo(chain, ca, 0).catch(() => null),
    fetchSecurityOpen(chain, ca).catch(() => null),
    fetchTopTradersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
  ]);
  const pada = Date.now();
  return { ca, chain, pada, pair, info, sec, top, ...sumberDbCek(chain, ca, pada) };
}

// ---------------------------------------------------------------------------------------------
// 2. Objek hasil (bentuk untuk /api/v2/cek dan tab Cek CA)
// ---------------------------------------------------------------------------------------------
export type HasilSaring = "LOLOS" | "TOLAK" | "TIDAK_TAHU";
export interface TraderCek {
  addr: string; label: string; jenis: "inti" | "fomo" | "kandidat" | "smart"; handle: string | null; twitter: string | null; nama: string | null; tags: string[];
  beliUsd: number; avg: number | null; kiniPct: number | null; pegang: boolean; usdPegang: number | null; floatingPct: number; realisasi: number;
}
export interface HolderTopCek { addr: string; handle: string | null; twitter: string | null; nama: string | null; tags: string[]; usd: number | null; beliUsd: number | null; floatingPct: number | null; realisasi: number | null; buruk: string[] }
export interface ObjekCek {
  ca: string; chain: Chain; simbol: string; nama: string | null; pada: number; tokenId: number | null;
  pasar: { harga: number | null; mc: number | null; liq: number | null; umurMenit: number | null; pairCreatedAt: number | null; vol24: number | null; vol1: number | null; turnover: number | null; volPerHolder: number | null; beli1: number | null; jual1: number | null; hargaH1Pct: number | null; hargaH24Pct: number | null; sumberHarga: "dexscreener" | "gmgn" | null };
  keamanan: { adaData: boolean; honeypot: boolean | null; pajakBeliPct: number | null; pajakJualPct: number | null; mintable: boolean | null; openSource: boolean | null; lpLockedPct: number | null; lpLockedOrBurned: boolean | null; freezeAuthority: boolean | null; mintAuthority: boolean | null; creatorPct: number | null; lockedRatio: number | null };
  distribusi: { holderCount: number | null; top10Pct: number | null; bundlePct: number | null; sniperPct: number | null; devPct: number | null; freshPct: number | null; ratWalletPct: number | null; botDegenPct: number | null; smartMoney: number | null; kol: number | null; launchpad: string | null; launchpadProgress: number | null; holdersTop: HolderTopCek[]; txIn?: { total: number; nDidebu: number; pctDidebu: number; nKol: number; nKolDidebu: number; nKolBeli: number; kolDidebu: string[]; scam: string | null } };
  trader: { nOrang: number; nPegang: number; nSudahJual: number; realisasi: number; pctUntung: number; medianFloatingPct: number | null; nSiapKabur: number; nFomo: number; nInti: number; nSmart: number; daftar: TraderCek[]; baris: string[] };
  alert: { n: number; nBeliInti: number; hargaTraderPertama: number | null; daftar: Array<{ pada: number; handle: string; inti: boolean; arah: string; sizeUsd: number; harga: number | null; kiniPct: number | null }>; teks: string };
  saringanF4: { gagal: number; lolos: boolean; cek: Array<{ nama: string; hasil: HasilSaring; nilai: string; teks: string }> };
  narasi: { tags: string | null; skorBot: number | null };
  wallet: KualitasWalletToken | null;
  thesis: ThesisToken;
  runner: { ada: true; skor: number; skorHalus: number; state: string | null; lintasan: string; menitData: number; komponen: Array<{ nama: string; poin: number | null; maks: number; bobot: number; detail: string }>; ringkasKomponen: string; hardFilter: { lolos: boolean; alasan: string[] }; tanda: Record<string, boolean | number | null>; catatan: string[]; runnerScore: { skor: number; state: string | null; dataCukup: boolean } | null; harga: number | null; liq: number | null; net5: number; net15: number } | { ada: false; alasan: string; menitData: number };
  pantau: { dipantau: boolean; sejak: number | null; keluarPada: number | null; tier: number | null; state: string | null; skorTerakhir: number | null; menitData: number };
  tautan: { dashboard: string; gmgn: string };
  verdict: { f4: string; runner: string };
}

const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;

/** Murni: susun objek dari sumber. Teks Telegram lama dibangun dari objek ini (formatTeksCek). */
export function susunObjekCek(s: SumberCek): ObjekCek {
  const { ca, chain, pair, info, sec, top, inti, handleFomo, walletKe, walletKandidat, alerts, tok, batas: u } = s;
  const simbol = pair?.baseToken?.symbol ?? "?";
  const harga = num(pair?.priceUsd) ?? (info?.price ?? null);
  const liq = pair?.liquidity?.usd ?? info?.liquidity ?? null;
  const mc = pair?.marketCap ?? pair?.fdv ?? info?.mcap ?? null;
  const umurMenit = pair?.pairCreatedAt ? Math.round((s.pada - pair.pairCreatedAt) / 60000) : null;
  const vol24 = pair?.volume?.h24 ?? null, vol1 = pair?.volume?.h1 ?? null;
  const turnover = liq && vol24 ? vol24 / liq : null;
  const beli1 = pair?.txns?.h1?.buys ?? null, jual1 = pair?.txns?.h1?.sells ?? null;

  // Siapa yang pegang: top trader GMGN (tanpa pool/kontrak), dicocokkan ke trader copyfomo lewat username Twitter
  const orang = top.filter((tr) => Number(tr.addr_type ?? 0) !== 2 && !String(tr.exchange ?? "").trim());
  const pegang = orang.filter((tr) => (num(tr.amount_cur) ?? 0) > 0 && (num(tr.usd_value) ?? 0) > 1);
  const unrealPct = pegang.map((tr) => (num(tr.unrealized_pnl) ?? 0) * 100).sort((x, y) => x - y);
  const medianUnreal = unrealPct.length ? unrealPct[Math.floor(unrealPct.length / 2)]! : null;
  const nUntungFloating = pegang.filter((tr) => (num(tr.unrealized_profit) ?? 0) > 0).length;
  const nSiapKabur = pegang.filter((tr) => (num(tr.unrealized_pnl) ?? 0) >= 1).length; // floating ≥ +100%
  const nSudahJual = orang.filter((tr) => (num(tr.sell_volume_cur) ?? 0) > 0).length;
  const realisasi = orang.reduce((sum, tr) => sum + (num(tr.realized_profit) ?? 0), 0);
  const baris: string[] = [];
  const daftar: TraderCek[] = [];
  const holdersTop: HolderTopCek[] = [];
  let nFomo = 0, nInti = 0, nSmart = 0;
  const tagsDari = (tr: Record<string, unknown>) => ([] as unknown[]).concat((tr.tags as unknown[]) ?? [], (tr.maker_token_tags as unknown[]) ?? [], (tr.wallet_tag_v2 as unknown[]) ?? []).map(String);
  // SCAM TRANSFER-IN (user 10 Sep 2026): top holder dikirimi token (buy_tx 0) dan KOL/fomo tidak membeli → pasti scam
  const txIn = ringkasTransferIn(orang.map((tr) => { const addr = String(tr.address ?? "").toLowerCase(); const buyTx = num(tr.buy_tx_count_cur); const h = walletKe.get(addr) ?? null; return { address: addr, buyTx, didebu: (buyTx ?? 0) === 0 && ((num(tr.transfer_in_count) ?? 0) > 0 || (num(tr.amount_cur) ?? 0) > 0), tags: tagsDari(tr), kol: !!h, handle: h }; }));
  const scamTxIn = alasanScamTransferIn(txIn);
  for (const tr of orang) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "").toLowerCase();
    const nama = String(tr.name ?? "");
    const handle = walletKe.get(addr) ?? (tw && (handleFomo.has(tw) || inti.has(tw)) ? tw : nama && (handleFomo.has(nama.toLowerCase()) || inti.has(nama.toLowerCase())) ? nama : null);
    const kandidat = handle ? null : walletKandidat.get(addr) ?? null;
    const tags = tagsDari(tr);
    const smart = tags.some((x) => /smart|kol|renowned|top_followed/i.test(x));
    if (handle) { nFomo++; if (inti.has(handle.toLowerCase())) nInti++; }
    if (smart) nSmart++;
    if ((handle || smart || kandidat) && baris.length < 10) {
      const avg = num(tr.avg_cost), unreal = (num(tr.unrealized_pnl) ?? 0) * 100, real = num(tr.realized_profit) ?? 0, beliUsd = num(tr.buy_volume_cur) ?? 0;
      const masihPegang = (num(tr.amount_cur) ?? 0) > 0;
      const sisa = masihPegang ? `pegang ${usd(num(tr.usd_value))}` : "sudah keluar";
      const label = handle ? (inti.has(handle.toLowerCase()) ? "INTI " : "fomo ") + handle : kandidat ? `kandidat ${kandidat}? (belum pasti)` : (tw ? "@" + tw : nama || "smart") + " [" + tags.filter((x) => /smart|kol|renowned/i.test(x)).slice(0, 2).join("/") + "]";
      baris.push(`• ${label}: beli ${usd(beliUsd)} avg ${avg ? avg.toPrecision(3) : "?"}${avg && harga ? ` (kini ${((harga / avg - 1) * 100).toFixed(0)}%)` : ""} | ${sisa}, floating ${unreal.toFixed(0)}% | realisasi ${usd(real)}`);
      daftar.push({ addr, label, jenis: handle ? (inti.has(handle.toLowerCase()) ? "inti" : "fomo") : kandidat ? "kandidat" : "smart", handle: handle ?? kandidat, twitter: tw || null, nama: nama || null, tags: tags.slice(0, 6), beliUsd, avg, kiniPct: avg && harga ? (harga / avg - 1) * 100 : null, pegang: masihPegang, usdPegang: masihPegang ? num(tr.usd_value) : null, floatingPct: unreal, realisasi: real });
    }
  }
  // Top-20 pemegang saat ini (dari top trader yang masih pegang, urut nilai USD) + tag buruk untuk .bendera di dashboard
  for (const tr of [...pegang].sort((a, b) => (num(b.usd_value) ?? 0) - (num(a.usd_value) ?? 0)).slice(0, 20)) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tags = tagsDari(tr);
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "");
    const buruk = tags.filter((x) => /sniper|bundl|dev|creator|fresh|rat|bot|phishing|suspect|scam|transfer_in|photon|bluechip_owner_wrong/i.test(x)).map((x) => x.toLowerCase());
    holdersTop.push({ addr, handle: walletKe.get(addr) ?? walletKandidat.get(addr) ?? null, twitter: tw || null, nama: String(tr.name ?? "") || null, tags: tags.slice(0, 8), usd: num(tr.usd_value), beliUsd: num(tr.buy_volume_cur), floatingPct: num(tr.unrealized_pnl) !== null ? (num(tr.unrealized_pnl) ?? 0) * 100 : null, realisasi: num(tr.realized_profit), buruk: [...new Set(buruk)] });
  }

  // Alert copyfomo untuk token ini
  const beliInti = alerts.filter((a) => a.arah === "beli" && inti.has(a.handle.toLowerCase()));
  const hargaTraderPertama = [...alerts].reverse().find((a) => a.arah === "beli" && a.harga)?.harga ?? null;
  const teksAlert = alerts.length === 0 ? "tidak ada alert copyfomo" : alerts.slice(0, 6).map((a) => `${new Date(a.pada + 7 * 3600e3).toISOString().slice(5, 16)} ${a.handle}${inti.has(a.handle.toLowerCase()) ? "*" : ""} ${a.arah} ${usd(a.size_usd)}${a.harga ? ` @${a.harga}` : ""}${a.arah === "beli" && a.harga && harga ? ` → kini ${((harga / a.harga - 1) * 100).toFixed(0)}%` : ""}`).join("\n");

  // Verdict saringan F4 (yang bisa dinilai tanpa alert baru)
  const cek: ObjekCek["saringanF4"]["cek"] = [];
  const ok = (b: boolean | null, nama: string, nilai: string) => cek.push({ nama, hasil: b === null ? "TIDAK_TAHU" : b ? "LOLOS" : "TOLAK", nilai, teks: `${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${nilai}` });
  ok(mc !== null ? mc <= u.alertFomoMcapMaksUsd : null, "MCAP ≤ $3 jt", usd(mc));
  ok(umurMenit !== null ? umurMenit <= u.alertFomoUmurMaksJam * 60 : null, "umur ≤ 48 jam", umurMenit !== null ? `${(umurMenit / 60).toFixed(1)} jam` : "?");
  ok(liq !== null ? liq >= 10_000 : null, "likuiditas ≥ $10k", usd(liq));
  ok(turnover !== null ? turnover < 40 : null, "perputaran < 40×", turnover !== null ? `${turnover.toFixed(0)}×` : "?");
  ok(sec ? !sec.isHoneypot && (sec.sellTaxPct ?? 0) <= 10 && !sec.isMintable : null, "keamanan", sec ? `honeypot(GMGN) ${sec.isHoneypot === null ? "?" : sec.isHoneypot}, pajak jual ${sec.sellTaxPct ?? "?"}%, mintable ${sec.isMintable ?? "?"}` : "tidak ada data");
  const top10: number | null = info?.top10Pct ?? (sec?.top10HolderPct !== undefined && sec?.top10HolderPct !== null ? sec.top10HolderPct / 100 : null);
  ok(top10 !== null ? top10 * 100 <= u.top10MaksPct : null, `top-10 ≤ ${u.top10MaksPct}%`, pct(top10));
  if (chain === "bsc") ok(info ? !!info.launchpad : null, "lahir dari launchpad", info?.launchpad || "bukan");
  ok(txIn.total >= 5 ? !scamTxIn : null, "holder beli sungguhan (bukan transfer-in)", txIn.total >= 5 ? `${txIn.pctDidebu}% didebu, KOL beli ${txIn.nKolBeli}/${txIn.nKol}` : "?");
  ok(hargaTraderPertama && harga ? harga < hargaTraderPertama * u.maksKelipatanDariTrader : null, `harga < ${u.maksKelipatanDariTrader}× harga beli trader`, hargaTraderPertama && harga ? `${(harga / hargaTraderPertama).toFixed(2)}×` : "tidak ada alert");
  const gagal = cek.filter((c) => c.hasil === "TOLAK").length;

  // Runner (Entry Score pra-entry) — hanya bila ada data mikro ≥ 5 menit
  const r = s.runner;
  const menitData = r?.menitData ?? 0;
  const runner: ObjekCek["runner"] = r && menitData >= 5
    ? {
      ada: true, skor: r.hasil.skor, skorHalus: r.aksel.skorHalus, state: r.state, lintasan: r.lintasan, menitData,
      komponen: Object.entries(r.hasil.komponen).map(([nama, k]) => ({ nama, poin: k.adaData ? Math.round(k.nilai * 10) / 10 : null, maks: k.maks, bobot: (r.hasil.bobot as unknown as Record<string, number>)[nama] ?? k.maks, detail: k.catatan })),
      ringkasKomponen: ringkasKomponenMasuk(r.hasil), hardFilter: r.hasil.hardFilter, tanda: { ...r.hasil.tanda }, catatan: r.hasil.catatan,
      runnerScore: r.runner.dataCukup ? { skor: r.runner.skor, state: r.runner.state, dataCukup: true } : null,
      harga: r.metrik.harga, liq: r.metrik.liqKini, net5: r.metrik.j5.netFlow, net15: r.metrik.j15.netFlow,
    }
    : { ada: false, alasan: tok ? (s.watch && s.watch.keluar_pada === null ? `belum ada data mikro — dipantau sejak ${new Date(s.watch.masuk_pada).toISOString().slice(11, 16)} UTC, tunggu ≥5 menit` : "belum ada data mikro — pantau 15 menit") : "token belum ada di DB — pantau 15 menit", menitData };
  const w = s.watch;
  const pantau: ObjekCek["pantau"] = { dipantau: !!w && w.keluar_pada === null, sejak: w?.masuk_pada ?? null, keluarPada: w?.keluar_pada ?? null, tier: w?.tier ?? null, state: w?.state_pra ?? null, skorTerakhir: w?.skor_terakhir ?? null, menitData };
  const verdictR = runner.ada ? `Entry Score ${Math.round(runner.skorHalus)} ${runner.state ?? "-"} (${runner.lintasan || "-"})${runner.hardFilter.lolos ? "" : " · HARD FILTER: " + runner.hardFilter.alasan.join("; ")}` : runner.alasan;

  return {
    ca, chain, simbol, nama: pair?.baseToken?.name ?? tok?.symbol ?? null, pada: s.pada, tokenId: tok?.id ?? null,
    pasar: { harga, mc, liq, umurMenit, pairCreatedAt: pair?.pairCreatedAt ?? null, vol24, vol1, turnover, volPerHolder: info?.holderCount && vol24 ? vol24 / info.holderCount : null, beli1, jual1, hargaH1Pct: pair?.priceChange?.h1 ?? null, hargaH24Pct: pair?.priceChange?.h24 ?? null, sumberHarga: num(pair?.priceUsd) !== null ? "dexscreener" : info?.price != null ? "gmgn" : null },
    keamanan: { adaData: !!sec, honeypot: sec?.isHoneypot ?? null, pajakBeliPct: sec?.buyTaxPct ?? null, pajakJualPct: sec?.sellTaxPct ?? null, mintable: sec?.isMintable ?? null, openSource: sec?.isOpenSource ?? null, lpLockedPct: sec?.lpLockedPct ?? null, lpLockedOrBurned: sec?.lpLockedOrBurned ?? null, freezeAuthority: sec?.freezeAuthority ?? null, mintAuthority: sec?.mintAuthority ?? null, creatorPct: sec?.creatorPct ?? null, lockedRatio: info?.lockedRatio ?? null },
    distribusi: { holderCount: info?.holderCount ?? null, top10Pct: top10, bundlePct: info?.bundleRatio ?? null, sniperPct: info?.sniperRatio ?? null, devPct: info?.devHoldRatio ?? null, freshPct: info?.freshWalletRate ?? null, ratWalletPct: info?.ratWalletRatio ?? null, botDegenPct: info?.botDegenRate ?? null, smartMoney: info?.smartMoneyCount ?? null, kol: info?.kolCount ?? null, launchpad: info?.launchpad ?? null, launchpadProgress: info?.launchpadProgress ?? null, holdersTop, txIn: { ...txIn, scam: scamTxIn } },
    trader: { nOrang: orang.length, nPegang: pegang.length, nSudahJual, realisasi, pctUntung: pegang.length ? Math.round((100 * nUntungFloating) / pegang.length) : 0, medianFloatingPct: medianUnreal, nSiapKabur, nFomo, nInti, nSmart, daftar, baris },
    alert: { n: alerts.length, nBeliInti: beliInti.length, hargaTraderPertama, daftar: alerts.map((a) => ({ pada: a.pada, handle: a.handle, inti: inti.has(a.handle.toLowerCase()), arah: a.arah, sizeUsd: a.size_usd, harga: a.harga, kiniPct: a.arah === "beli" && a.harga && harga ? (harga / a.harga - 1) * 100 : null })), teks: teksAlert },
    saringanF4: { gagal, lolos: gagal === 0, cek },
    narasi: { tags: tok?.narrative_tags ?? null, skorBot: tok?.last_score ?? null },
    wallet: s.wallet,
    thesis: s.thesis,
    runner,
    pantau,
    tautan: { dashboard: tautanDashboardCek(chain, ca), gmgn: `https://gmgn.ai/${gmgnPath(chain)}/token/${ca}` },
    verdict: { f4: gagal === 0 ? "LOLOS semua" : `${gagal} gagal`, runner: verdictR },
  };
}

// ---------------------------------------------------------------------------------------------
// 3. Teks Telegram: bagian LAMA persis (diuji kesetaraannya di uji-dashboard.ts) + 3 baris baru + tautan
// ---------------------------------------------------------------------------------------------
export function teksWalletRingkas(w: KualitasWalletToken | null): string {
  if (!w) return "token belum ada di DB";
  const tier = (t: string) => w.walletDikenal.filter((x) => x.tier === t).length;
  const inti = w.walletDikenal.filter((x) => x.tier === "A" || x.tier === "B").slice(0, 3).map((x) => x.handle ?? x.wallet.slice(0, 6) + "…").join(", ");
  // 18 Sep 2026: reputasi (rekam jejak) dan dukungan aktif (retensi terukur) dicetak TERPISAH — nama besar yang
  // sudah keluar tidak boleh terbaca sebagai konfirmasi posisi.
  const dukungan = w.dukunganAktif.adaData ? `${Math.round(w.dukunganAktif.nilai)}/40` : "tak terukur";
  return `skor ${w.skor === null ? "–" : Math.round(w.skor)}${w.dataCukup ? "" : " (data belum cukup)"}${w.analisisSekarang ? " [analisis sekarang]" : ""} · dikenal A${tier("A")}/B${tier("B")}/C${tier("C")}/X${tier("X")}${inti ? ` (${inti})` : ""} · reputasi ${Math.round(w.reputasi.nilai)}/40 vs dukungan aktif ${dukungan} · repeat ${w.repeatBuyers.length} · early ${w.earlyWallets.length}${w.rotasi ? ` · rotasi keluar ${w.rotasi.keluar} masuk ${w.rotasi.masuk} (${w.rotasi.masukBerkualitas} berkualitas, harga ${w.rotasi.hargaTerkonfirmasi === null ? "?" : w.rotasi.hargaTerkonfirmasi ? "bertahan" : "turun"})` : ""}${w.catatan[0] ? ` · ${w.catatan[0]}` : ""}`;
}
export function teksThesisRingkas(t: ThesisToken): string {
  if (t.jumlahCaller === 0) return "tidak ada caller/thesis tercatat";
  const conv = t.conviction.slice(0, 3).map((c) => `${c.handle} ke-${c.keN}`).join(", ");
  return `${t.jumlahCaller} caller · konfluensi ${t.konfluensi.total} sumber/${t.konfluensi.jendelaJam}j${conv ? ` · CONVICTION ${conv}` : ""} · ${t.ringkasan.replace(/\s+/g, " ").slice(0, 160)}`;
}
export function teksRunnerRingkas(r: ObjekCek["runner"]): string {
  if (!r.ada) return r.alasan;
  return `Entry Score ${Math.round(r.skorHalus)} ${r.state ?? "-"} (${r.lintasan || "-"}) · ${r.menitData} mnt data · ${r.ringkasKomponen}${r.hardFilter.lolos ? "" : ` · HARD FILTER: ${r.hardFilter.alasan.join("; ")}`}${r.runnerScore ? ` · Runner Score ${Math.round(r.runnerScore.skor)} ${r.runnerScore.state}` : ""}`;
}

/** Teks LAMA persis (tanpa baris baru) — dipisah agar uji kesetaraan bisa membandingkan awalan. */
export function formatTeksCekLama(o: ObjekCek): string {
  const p = o.pasar; const d = o.distribusi; const t = o.trader;
  return [
    `🔎 ${o.simbol} (${o.chain}) ${o.ca.slice(0, 8)}…`,
    `Harga ${p.harga ? p.harga.toPrecision(4) : "?"} | MC ${usd(p.mc)} | liq ${usd(p.liq)} | umur ${p.umurMenit !== null ? (p.umurMenit / 60).toFixed(1) + " jam" : "?"}`,
    `Volume 24j ${usd(p.vol24)} (perputaran ${p.turnover !== null ? p.turnover.toFixed(0) + "×" : "?"}, per holder ${p.volPerHolder !== null ? usd(p.volPerHolder) : "?"}) | 1 jam ${usd(p.vol1)} | tx 1 jam beli ${p.beli1 ?? "?"} / jual ${p.jual1 ?? "?"} | harga 1j ${p.hargaH1Pct ?? "?"}% 24j ${p.hargaH24Pct ?? "?"}%`,
    `Holder ${d.holderCount ?? "?"} | top-10 ${pct(d.top10Pct)} | bundle ${pct(d.bundlePct)} | sniper ${pct(d.sniperPct)} | dev ${pct(d.devPct)} | smart money ${d.smartMoney ?? "?"} | KOL ${d.kol ?? "?"}${d.launchpad ? ` | launchpad ${d.launchpad} ${d.launchpadProgress !== null && d.launchpadProgress !== undefined ? Math.round(d.launchpadProgress * 100) + "%" : ""}` : ""}`,
    `Narasi: ${o.narasi.tags || "-"} | skor bot ${o.narasi.skorBot ?? "-"}`,
    ``,
    `👥 Top ${t.nOrang} trader GMGN: ${t.nPegang} masih pegang, ${t.nSudahJual} sudah jual (total realisasi ${usd(t.realisasi)})`,
    `   Yang masih pegang: ${t.pctUntung}% sedang untung, floating median ${t.medianFloatingPct === null ? "?" : t.medianFloatingPct.toFixed(0) + "%"}, ${t.nSiapKabur} wallet floating ≥ +100% (rawan ambil untung)`,
    `   Trader copyfomo di dalamnya: ${t.nFomo} (${t.nInti} trader inti F4) | bertag smart/KOL: ${t.nSmart}`,
    ...(t.baris.length ? t.baris : ["• tidak ada trader copyfomo/smart di top trader"]),
    ``,
    `📨 Alert copyfomo (${o.alert.nBeliInti} beli trader inti*):`,
    o.alert.teks,
    ``,
    `🧪 Saringan F4: ${o.verdict.f4}`,
    ...o.saringanF4.cek.map((c) => c.teks),
    ``,
    `Catatan: PnL trader dari GMGN bisa menggelembung oleh kiriman token; "masih pegang" = jual < 90% dari beli. Ini alat bantu, bukan sinyal beli.`,
  ].join("\n");
}

/**
 * Teks /cek: lama + baris baru + tautan dashboard. `barisVol` = LABEL kualitas volume (VOLUME-1),
 * `blokScan` = LABEL kartu Rick/TokenScan dari grup scan (belajar/scanGrup.ts). Keduanya DIUKUR, bukan gerbang.
 */
export function formatTeksCek(o: ObjekCek, barisVol?: string | null, blokScan?: string | null): string {
  return ([
    formatTeksCekLama(o),
    ``,
    // Diukur, BUKAN gerbang. Baris `Volume 24j` di atas adalah UKURAN; baris ini adalah MUTUnya.
    barisVol ?? "Volume: ❔ tape swap per transaksi hanya ada untuk Robinhood & Arc",
    `👛 Wallet: ${teksWalletRingkas(o.wallet)}`,
    `💭 Thesis: ${teksThesisRingkas(o.thesis)}`,
    `🏃 Runner: ${teksRunnerRingkas(o.runner)}`,
    blokScan ?? null,
    o.tautan.dashboard,
  ] as Array<string | null>).filter((b): b is string => b !== null).join("\n");
}

/** Objek lengkap untuk dashboard/Telegram; null bila pair tidak ditemukan di chain mana pun. */
export async function kumpulkanCekToken(caInput: string, chainOpt?: string): Promise<ObjekCek | null> {
  const s = await ambilSumberCek(caInput, chainOpt);
  return s ? susunObjekCek(s) : null;
}

export async function laporanCekToken(caInput: string, chainOpt?: string): Promise<string> {
  if (!caInput || !caInput.trim()) return "Pakai: /cek <alamat kontrak> [robinhood|bsc|base|solana]";
  const ca = caInput.trim();
  const o = await kumpulkanCekToken(ca, chainOpt);
  if (!o) return `Tidak menemukan pair untuk ${ca} di Robinhood/BSC/Base/Solana. Tambahkan chain: /cek <CA> bsc`;
  let barisVol: string | null = null;
  try { barisVol = barisVolumeToken(getDb(), o.chain, o.ca); } catch { barisVol = null; }
  // Blok "Scan (Rick/TokenScan)": permintaan pemilik lewat /cek punya PRIORITAS TERTINGGI di antrean grup scan.
  // LABEL, bukan gerbang — hasilnya tidak pernah mengubah vonis /cek, hanya menambah baris.
  let blokScan: string | null = null;
  try {
    const { blokScanCek, mintaScan } = await import("./scanGrup.js");
    const h = await mintaScan(o.ca, o.chain, "cek");
    if (h) blokScan = blokScanCek(h);
  } catch { blokScan = null; }
  // 2 Okt 2026 (boss): wallet bagus (roster terverifikasi) yang ada di dalam token → conviction & tanda exit
  let blokRoster: string | null = null;
  try { const { blokDompetDiToken } = await import("./dompetDiToken.js"); blokRoster = await blokDompetDiToken(o.chain, o.ca); } catch { blokRoster = null; }
  return [formatTeksCek(o, barisVol, blokScan), blokRoster].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------------------------------------
// 4. Pantau manual (tombol "📡 Pantau 15 menit" di dashboard & /pantau di Telegram): masukkan token ke mikro_watch
//    tier 1 supaya kolektor mikro (agen watchlist/runner-watch) mulai merekam per menit. Token yang belum ada di
//    tabel tokens dibuat lewat DexScreener (sumber yang sama dengan /cek). Tidak membuka posisi.
// ---------------------------------------------------------------------------------------------
export interface HasilPantau { ok: boolean; alasan: string; chain: Chain | null; tokenId: number | null; baru: boolean; sejak: number | null; sudahDipantau: boolean }
export async function pantauTokenManual(caInput: string, chainOpt?: string, sumber = "dashboard"): Promise<HasilPantau> {
  if (!caInput || !caInput.trim()) return { ok: false, alasan: "CA tidak diberikan", chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  const ca = caInput.trim();
  const petunjuk = chainOpt && chainOpt !== "auto" ? chainOpt : undefined;
  if (petunjuk && !chainSah(petunjuk)) return { ok: false, alasan: `chain tidak dikenal: ${petunjuk}`, chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mikro_watch'").get()) return { ok: false, alasan: "tabel mikro_watch belum ada (migrasi 043)", chain: null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
  // Token sudah ada di DB? (tanpa jaringan)
  let token: TokenRow | undefined;
  let chain: Chain | null = null;
  for (const c of petunjuk ? [petunjuk as Chain] : CHAIN_SAH) {
    const t = getTokenByAddress(c, ca);
    if (t) { token = t; chain = c; break; }
  }
  let baru = false;
  if (!token) {
    const tebak = await tebakChain(ca, petunjuk);
    if (!tebak || !tebak.pair) return { ok: false, alasan: `pair tidak ditemukan di DexScreener${petunjuk ? ` (${petunjuk})` : ""}`, chain: tebak?.chain ?? null, tokenId: null, baru: false, sejak: null, sudahDipantau: false };
    chain = tebak.chain;
    const p = tebak.pair;
    token = upsertToken({
      chain, address: ca, pairAddress: p.pairAddress ?? null, symbol: p.baseToken?.symbol ?? null, name: p.baseToken?.name ?? null, pairCreatedAt: p.pairCreatedAt ?? null,
      priceUsd: num(p.priceUsd), mcapUsd: p.marketCap ?? p.fdv ?? null, liquidityUsd: p.liquidity?.usd ?? null, vol24hUsd: p.volume?.h24 ?? null, vol1hUsd: p.volume?.h1 ?? null,
      buys1h: p.txns?.h1?.buys ?? null, sells1h: p.txns?.h1?.sells ?? null, buys24h: p.txns?.h24?.buys ?? null, sells24h: p.txns?.h24?.sells ?? null, source: `pantau:${sumber}`,
    });
    baru = true;
  }
  const now = Date.now();
  const ada = db.prepare("SELECT masuk_pada, keluar_pada, tier FROM mikro_watch WHERE token_id = ?").get(token.id) as { masuk_pada: number; keluar_pada: number | null; tier: number } | undefined;
  if (ada && ada.keluar_pada === null) {
    // sudah aktif: naikkan ke tier 1 bila lebih rendah prioritasnya, jangan reset masuk_pada
    if (ada.tier > 1) db.prepare("UPDATE mikro_watch SET tier = 1, prioritas = MAX(prioritas, 100), diperbarui_pada = ? WHERE token_id = ?").run(now, token.id);
    kvSet(`runner_${token.id}`, JSON.stringify({ pada: now, skor: 60, tier: 1 }));
    return { ok: true, alasan: `sudah dipantau sejak ${new Date(ada.masuk_pada).toISOString()}`, chain: chain!, tokenId: token.id, baru, sejak: ada.masuk_pada, sudahDipantau: true };
  }
  const sumberJson = JSON.stringify({ sumber: [sumber], alasan: ["pantau manual"], liqMasuk: token.liquidity_usd ?? null, vol1h: token.vol1h_usd ?? null, smart: null });
  db.prepare(
    `INSERT INTO mikro_watch (token_id, chain, tier, sumber_json, prioritas, masuk_pada, diperbarui_pada, keluar_pada, alasan_keluar, state_pra, skor_terakhir)
     VALUES (?, ?, 1, ?, 100, ?, ?, NULL, NULL, 'WATCH', NULL)
     ON CONFLICT(token_id) DO UPDATE SET chain = excluded.chain, tier = 1, sumber_json = excluded.sumber_json, prioritas = 100,
       masuk_pada = excluded.masuk_pada, diperbarui_pada = excluded.diperbarui_pada, keluar_pada = NULL, alasan_keluar = NULL, state_pra = 'WATCH', skor_terakhir = NULL`,
  ).run(token.id, token.chain, sumberJson, now, now);
  // refresh-panas: kolektor mikro membaca kv runner_<id> untuk mengambil snapshot lebih rapat
  kvSet(`runner_${token.id}`, JSON.stringify({ pada: now, skor: 60, tier: 1 }));
  return { ok: true, alasan: baru ? "token dibuat dari DexScreener & masuk pantauan tier 1" : "masuk pantauan tier 1", chain: chain!, tokenId: token.id, baru, sejak: now, sudahDipantau: false };
}
