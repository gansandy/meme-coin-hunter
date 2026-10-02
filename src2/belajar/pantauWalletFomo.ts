import { getConfig } from "../config.js";
import { lantaiMoonbagPct, slStandarPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import { catatRpc, hematUrut } from "../util/kreditRpc.js";
import { dompetDasarBerulangCache } from "./bukuPraPump.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { listOpenPositions, upsertToken, type TokenRow } from "../db/repos.js";
import { bukaPosisiFF } from "./firstSignal.js";
import { hargaRagu, selesaikanHargaRagu } from "../dagang/penjagaHarga.js";
import { catatTxFomo, nilaiKandidatTertunda, PREFIKS_KANDIDAT, setPosisiTxFomo, settlementDipercaya, walletFomoKandidat, walletFomoTerpercaya } from "../db/fomoWallet.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { hargaNativeUsd } from "../dagang/gmgnTrade.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PEMANTAU CHAIN WALLET TRADER FOMO (varian FW). Log Transfer ERC-20 ke wallet terkonfirmasi dibaca
// lewat eth_getLogs RPC publik (tiap intervalDetik) dan, bila ada, langganan WebSocket (BSC:
// publicnode). TRANSFER MASUK BUKAN BERARTI BELI (user 5 Sep 2026 15:30: "kalau dikirimi orang
// token scam terus kita ikutan beli, hancur"). Bedah 23 deteksi pertama: 20 airdrop massal
// (Multicall3, 100+ penerima) & alokasi peluncuran (token dicetak pabrik ke kontrak), 0 pembelian.
// Maka tiap transfer diverifikasi dari STRUK TRANSAKSI (verifikasiBeli): ada event Swap, token ke
// wallet berasal dari pool/router swap, penerima ≤ maksPenerima, dan DIBAYAR WALLET ITU SENDIRI
// (tx.from = wallet, atau UserOperation 4337 dengan sender = wallet, atau token quote keluar dari
// wallet). Contoh beli asli FartmanSacks $ROBINVAULT: tx.from = wallet, value 4 ETH → router
// 0x65050a9b → Uniswap V4 PoolManager 0x8366a39c → token ke wallet. Ukuran beli = ETH/quote yang
// dibayar (bukan harga DexScreener × jumlah, yang bisa dipalsukan token scam).
// ============================================================================

const RPC_BAWAAN: Record<string, string[]> = {
  robinhood: ["https://rpc.mainnet.chain.robinhood.com"], // publik, dibatasi (429 bila burst); tanpa WebSocket
  // BSC: dataseed/publicnode menolak eth_getLogs tanpa filter address ("limit exceeded"). Uji 5 Sep 16:20
  // (150 blok, filter topik): 48.club 36 ms, nodereal publik 18 ms, bloXroute 174 ms, drpc 346 ms — semua OK
  bsc: ["https://rpc-bsc.48.club", "https://bsc-mainnet.nodereal.io/v1/64a9df0874fb4a93b9d0a3849de012d3", "https://bsc.rpc.blxrbdn.com", "https://bsc.drpc.org"],
  base: ["https://mainnet.base.org"],
  arc: ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"], // mainnet publik sejak 16 Sep 2026
};
const WSS_BAWAAN: Record<string, string> = { bsc: "wss://bsc-rpc.publicnode.com" }; // uji 5 Sep: 40 event/120 ms
export const TOPIK_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TOPIK_SWAP: Record<string, string> = {
  V2: "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822", // Uniswap/Pancake V2 Swap
  V3: "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67", // V3 Swap
  V4: "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f", // V4 PoolManager Swap
};
const TOPIK_USEROP = "0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f"; // ERC-4337 UserOperationEvent
const NOL = "0x0000000000000000000000000000000000000000";
// Token quote tepercaya per chain (alamat kontrak asli: event Transfer-nya tidak bisa dipalsukan token scam)
const QUOTE: Record<string, Record<string, "native" | "stable">> = {
  robinhood: {
    "0x0bd7d308f8e1639fab988df18a8011f41eacad73": "native", // WETH
    "0x5fc5360d0400a0fd4f2af552add042d716f1d168": "stable", // USDG
  },
  bsc: {
    "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": "native", // WBNB
    "0x55d398326f99059ff775485246999027b3197955": "stable", // USDT
    "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": "stable", // USDC
    "0xe9e7cea3dedca5984780bafc599bd69add087d56": "stable", // BUSD
    "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d": "stable", // USD1
  },
  base: {
    "0x4200000000000000000000000000000000000006": "native",
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "stable",
  },
};

export interface LogRantai { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string }

function rpcUrls(chain: string, hanyaPublik = false): string[] {
  // Alchemy (config) dulu, RPC publik sebagai cadangan (6 Sep 2026: kuota bulanan Alchemy habis → "Too Many
  // Requests" terus-menerus karena daftar hanya berisi Alchemy; rpc() sudah lanjut ke URL berikutnya bila error)
  // Pemantau wallet: RPC PUBLIK dulu, RPC berkunci (Alchemy) hanya cadangan — jatah berkunci disisakan untuk
  // penjaga harga & eksekutor live (user 6 Sep 2026: "pakai alchemy saja untuk livenya"). Publik Robinhood terukur
  // 36–56 ms, 20 panggilan paralel lolos; 429 hanya saat burst besar.
  // 10 Sep 2026: hanyaPublik=true (pengumpul mikro) → RPC_BAWAAN saja, tidak pernah jatuh ke RPC berkunci.
  if (hanyaPublik) return [...(RPC_BAWAAN[chain] ?? [])];
  return hematUrut([...new Set([...(RPC_BAWAAN[chain] ?? []), ...(getConfig().fomoWallet.rpc[chain] ?? [])])]); // QuickNode paling akhir (27 Sep)
}

const logPublikGagal = new Map<string, number>(); // chain → ts log terakhir (jangan banjir log)
/**
 * JSON-RPC berurutan ke daftar URL chain; lanjut ke URL berikutnya bila error. opsi.hanyaPublik (10 Sep 2026):
 * hanya RPC publik bawaan — dipakai pengumpul mikro agar jatah RPC berkunci tetap utuh untuk penjaga harga & live.
 * Pemanggil lama (tanpa opsi) tidak berubah.
 */
export async function rpc(chain: string, method: string, params: unknown[], opsi: { hanyaPublik?: boolean } = {}): Promise<unknown> {
  let terakhir: unknown = null;
  const urls = rpcUrls(chain, opsi.hanyaPublik === true);
  if (urls.length === 0) throw new Error(`rpc ${chain}: tidak ada URL${opsi.hanyaPublik ? " publik" : ""}`);
  for (const url of urls) {
    try {
      catatRpc(url, "http");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = (await res.json()) as { result?: unknown; error?: { message?: string } };
      if (j.error) { terakhir = new Error(j.error.message ?? "rpc error"); continue; }
      return j.result;
    } catch (err) {
      terakhir = err;
    }
  }
  if (opsi.hanyaPublik && Date.now() - (logPublikGagal.get(chain) ?? 0) > 30_000) {
    logPublikGagal.set(chain, Date.now());
    logger.warn(`rpc ${chain}: semua ${urls.length} RPC publik gagal untuk ${method} (${String(terakhir).slice(0, 120)}) — tidak jatuh ke RPC berkunci`);
  }
  throw terakhir ?? new Error("rpc gagal");
}

export const hex = (n: number) => "0x" + n.toString(16);
export const pad = (addr: string) => "0x" + "0".repeat(24) + addr.toLowerCase().replace(/^0x/, "");
const dari = (l: LogRantai) => "0x" + String(l.topics[1] ?? "").slice(26).toLowerCase();
const ke = (l: LogRantai) => "0x" + String(l.topics[2] ?? "").slice(26).toLowerCase();
const jumlah = (l: LogRantai): bigint => { try { return BigInt(l.data); } catch { return 0n; } };
const keAngka = (v: bigint, dec: number) => Number(v / 10n ** BigInt(Math.max(0, dec - 6))) / 10 ** Math.min(6, dec);

const cacheDesimal = new Map<string, number>();
export async function desimalToken(chain: string, token: string): Promise<number> {
  const k = `${chain}:${token.toLowerCase()}`;
  const c = cacheDesimal.get(k);
  if (c !== undefined) return c;
  try {
    const r = await rpc(chain, "eth_call", [{ to: token, data: "0x313ce567" }, "latest"]);
    const n = parseInt(String(r), 16);
    const d = Number.isFinite(n) && n >= 0 && n <= 36 ? n : 18;
    cacheDesimal.set(k, d);
    return d;
  } catch {
    return 18;
  }
}

export async function tsBlok(chain: string, n: number): Promise<number> {
  const b = (await rpc(chain, "eth_getBlockByNumber", [hex(n), false])) as { timestamp?: string } | null;
  return b?.timestamp ? parseInt(b.timestamp, 16) * 1000 : 0;
}

/** Nomor blok terakhir yang waktunya ≤ ts (pencarian biner; ±3 blok). */
export async function blokPada(chain: string, ts: number): Promise<number | null> {
  const latest = parseInt(String(await rpc(chain, "eth_blockNumber", [])), 16);
  if (!Number.isFinite(latest)) return null;
  const tsL = await tsBlok(chain, latest);
  if (!tsL || ts >= tsL) return latest;
  const tsL2 = await tsBlok(chain, Math.max(1, latest - 2000));
  const laju = 2000 / Math.max(1, (tsL - tsL2) / 1000); // blok per detik
  let lo = Math.max(1, Math.floor(latest - ((tsL - ts) / 1000) * laju * 2) - 5000);
  let hi = latest;
  for (let i = 0; i < 40 && hi - lo > 3; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const t = await tsBlok(chain, mid);
    if (!t) return null;
    if (t < ts) lo = mid; else hi = mid;
    await new Promise((r) => setTimeout(r, 300)); // pelan: RPC publik Robinhood menolak burst (429) dan pemantau memakai RPC yang sama
  }
  return lo;
}

export interface HasilVerifikasi {
  ok: boolean;
  alasan: string;
  qty: number;
  usd: number | null; // yang benar-benar dibayar (ETH/BNB/quote), null bila tak terbaca
  hargaEfektif: number | null;
  langsung: boolean;
  payer: string;
  blok: number;
}

/**
 * Verifikasi dari struk transaksi bahwa `wallet` benar-benar MEMBELI `token` di tx `hash`:
 * ada event Swap (V2/V3/V4), token masuk bersih ke wallet dari pool/router swap, bukan bagi-bagi
 * massal, dan dibayar wallet itu sendiri (tx.from = wallet / UserOp 4337 sender = wallet / token
 * quote keluar dari wallet). Ukuran = ETH value + token quote yang keluar dari wallet.
 */
export async function verifikasiBeli(chain: string, wallet: string, token: string, hash: string, dec: number): Promise<HasilVerifikasi> {
  const W = wallet.toLowerCase();
  const T = token.toLowerCase();
  const tx = (await rpc(chain, "eth_getTransactionByHash", [hash])) as { from?: string; to?: string; value?: string } | null;
  const rc = (await rpc(chain, "eth_getTransactionReceipt", [hash])) as { status?: string; logs?: LogRantai[]; blockNumber?: string } | null;
  const payer = String(tx?.from ?? "").toLowerCase();
  const tujuan = String(tx?.to ?? "").toLowerCase();
  const blok = rc?.blockNumber ? parseInt(rc.blockNumber, 16) : 0;
  const langsung = payer === W;
  const gagal = (alasan: string, qty = 0): HasilVerifikasi => ({ ok: false, alasan, qty, usd: null, hargaEfektif: null, langsung, payer, blok });
  if (!tx || !rc || !rc.logs) return gagal("tx/struk tidak ditemukan");
  if (rc.status !== "0x1") return gagal("tx gagal (revert)");
  const logs = rc.logs;
  const alamatSwap = new Set<string>();
  const pengirimSwap = new Set<string>();
  for (const l of logs) {
    const t0 = l.topics[0];
    if (t0 === TOPIK_SWAP.V2 || t0 === TOPIK_SWAP.V3 || t0 === TOPIK_SWAP.V4) {
      alamatSwap.add(l.address.toLowerCase());
      const s = l.topics[t0 === TOPIK_SWAP.V4 ? 2 : 1];
      if (s) pengirimSwap.add("0x" + s.slice(26).toLowerCase());
    }
  }
  const tfToken = logs.filter((l) => l.address.toLowerCase() === T && l.topics[0] === TOPIK_TRANSFER && l.topics.length === 3);
  let net = 0n;
  for (const l of tfToken) {
    if (ke(l) === W) net += jumlah(l);
    if (dari(l) === W) net -= jumlah(l);
  }
  const qty = net > 0n ? keAngka(net, dec) : 0;
  if (net <= 0n) return gagal("tidak ada token masuk bersih ke wallet");
  if (alamatSwap.size === 0) return gagal("tidak ada event Swap (transfer/airdrop/alokasi peluncuran)", qty);
  // Rantai kepemilikan: token harus sampai ke wallet lewat rangkaian transfer yang BERAWAL dari pool
  // swap dalam tx ini (pool → router → kontrak settlement → wallet juga sah). Token dari pabrik/minter/
  // airdrop tidak punya asal pool → ditolak. (FartmanSacks $SHROOM 5 Sep 08:24Z: beli lewat aplikasi
  // Robinhood, token PoolManager → router → settlement 0xb92fe925 → wallet.)
  const pemegang = new Set<string>([...alamatSwap, ...pengirimSwap]);
  for (const l of tfToken) if (pemegang.has(dari(l)) && jumlah(l) > 0n) pemegang.add(ke(l));
  const penerima = new Set(tfToken.map(ke).filter((a) => !pemegang.has(a) && a !== tujuan && a !== payer && a !== NOL || a === W));
  if (penerima.size > getConfig().fomoWallet.maksPenerima) return gagal(`token dibagikan ke ${penerima.size} penerima (airdrop massal)`, qty);
  if (!pemegang.has(W)) return gagal("token ke wallet bukan dari rantai pool/router swap (pabrik/airdrop)", qty);
  const userOp = logs.some((l) => l.topics[0] === TOPIK_USEROP && l.topics[2] !== undefined && "0x" + l.topics[2].slice(26).toLowerCase() === W);
  const quote = QUOTE[chain] ?? {};
  const native = await hargaNativeUsd(chain as Chain);
  let usdQuote = 0; // quote yang keluar dari wallet sendiri
  let adaQuoteDariW = false;
  let usdKePool = 0; // quote bersih yang masuk ke pool/dibakar (WETH→ETH untuk V4) dikurangi yang keluar dari pool: ukuran order untuk jalur settlement
  for (const l of logs) {
    const q = quote[l.address.toLowerCase()];
    if (!q || l.topics[0] !== TOPIK_TRANSFER || l.topics.length !== 3) continue;
    const amt = keAngka(jumlah(l), await desimalToken(chain, l.address));
    const nilai = q === "native" ? amt * (native ?? 0) : amt;
    if (dari(l) === W) { adaQuoteDariW = true; usdQuote += nilai; }
    if (alamatSwap.has(ke(l)) || ke(l) === NOL) usdKePool += nilai;
    if (alamatSwap.has(dari(l))) usdKePool -= nilai;
  }
  const settlementTepercaya = tujuan !== "" && settlementDipercaya(chain, tujuan);
  if (!langsung && !userOp && !adaQuoteDariW && !settlementTepercaya) return gagal(`dibayar pihak lain (${payer.slice(0, 10)}… → ${tujuan}), bukan wallet ini`, qty);
  const nilaiNative = (langsung || userOp) && tx.value ? Number(BigInt(tx.value)) / 1e18 : 0;
  const usd = langsung || userOp || adaQuoteDariW ? nilaiNative * (native ?? 0) + usdQuote : Math.max(0, usdKePool);
  return {
    ok: true,
    alasan: langsung ? "swap langsung dari wallet" : userOp ? "swap lewat smart account (4337)" : adaQuoteDariW ? "swap dibayar token quote wallet" : "swap lewat settlement tepercaya (aplikasi Robinhood/Fomo)",
    qty,
    usd: usd > 0 ? usd : null,
    hargaEfektif: usd > 0 && qty > 0 ? usd / qty : null,
    langsung,
    payer,
    blok,
  };
}

// ---------------------------------------------------------------------------
// Pemantauan: polling eth_getLogs + langganan WebSocket (bila ada)
// ---------------------------------------------------------------------------
const walletsPerChain = new Map<string, Map<string, string>>(); // chain → (wallet → handle)

interface WsLike {
  readyState: number;
  send(d: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
}
interface PesanWs { params?: { result?: LogRantai } }
const wsPerChain = new Map<string, { sock: WsLike; kunci: string; aktif: number }>();

function pastikanWs(chain: string, wallets: Map<string, string>): void {
  const url = getConfig().fomoWallet.wss[chain] ?? WSS_BAWAAN[chain];
  const Ctor = (globalThis as unknown as { WebSocket?: new (u: string) => WsLike }).WebSocket;
  if (!url || !Ctor || wallets.size === 0) return;
  const kunci = [...wallets.keys()].sort().join(",");
  const ada = wsPerChain.get(chain);
  if (ada && ada.kunci === kunci && ada.sock.readyState <= 1) return; // hidup selama soket terbuka (tanpa newHeads tidak ada detak)
  if (ada) { try { ada.sock.close(); } catch { /* abaikan */ } wsPerChain.delete(chain); }
  let sock: WsLike;
  try { sock = new Ctor(url); } catch { return; }
  const entri = { sock, kunci, aktif: Date.now() };
  wsPerChain.set(chain, entri);
  sock.onopen = () => {
    // Hanya langganan "logs" wallet pantauan (6 Sep 2026: newHeads di Robinhood = 10 blok/dtk ≈ 860 ribu notifikasi
    // per hari yang ikut memakan kuota Alchemy; kuota bulanan habis dalam 2 hari)
    sock.send(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_subscribe", params: ["logs", { topics: [TOPIK_TRANSFER, null, [...wallets.keys()].map(pad)] }] }));
    logger.info(`FW: WebSocket ${chain} tersambung (${wallets.size} wallet)`);
  };
  sock.onmessage = (m) => {
    entri.aktif = Date.now();
    catatRpc(url, "ws");
    let j: PesanWs | null = null;
    try { j = JSON.parse(String(m.data)) as PesanWs; } catch { return; }
    const r = j?.params?.result;
    if (r && Array.isArray(r.topics) && r.transactionHash) {
      void prosesLog(chain, r, walletsPerChain.get(chain) ?? wallets, "ws").catch((err) => logger.debug({ err: String(err) }, "FW ws prosesLog gagal"));
    }
  };
  sock.onerror = () => { wsPerChain.delete(chain); };
  sock.onclose = () => { wsPerChain.delete(chain); };
}

// Scheduler umum berdetak tiap 5 dtk (scheduler.ts) → tick 3 dtk jadi 5 dtk (ukur 5 Sep 16:40:
// kursor tertinggal 4–48 blok = 0,4–4,8 dtk). Pemantau FW memakai putaran sendiri: tick berikutnya
// dijadwalkan intervalDetik setelah tick sebelumnya SELESAI (tidak tumpang tindih).
let putaranAktif = false;
// Polling saat WebSocket hidup = cadangan saja tiap POLL_CADANGAN_MS (kursor tetap menutup semua blok yang terlewat);
// tanpa WS: tiap intervalDetik (2 dtk). Hemat kuota RPC berkunci: 2 panggilan/2 dtk → 2 panggilan/30 dtk.
const POLL_CADANGAN_MS = 30_000;
const pollTerakhir = new Map<string, number>();
function wsHidup(chain: string): boolean { const w = wsPerChain.get(chain); return !!w && w.sock.readyState === 1; }
export function mulaiPantauWalletFomo(): void {
  if (putaranAktif) return;
  putaranAktif = true;
  const putar = async (): Promise<void> => {
    const mulai = Date.now();
    try {
      await pantauWalletFomoTick();
    } catch (err) {
      logger.debug({ err: String(err) }, "pantauWalletFomo putaran gagal");
    }
    const jeda = Math.max(500, getConfig().fomoWallet.intervalDetik * 1000 - (Date.now() - mulai));
    setTimeout(() => { void putar(); }, jeda);
  };
  void putar();
}

// Penilaian strike kandidat (DB saja, tanpa RPC) cukup tiap 30 dtk
let nilaiKandidatTerakhir = 0;
export async function pantauWalletFomoTick(): Promise<void> {
  const cfg = getConfig().fomoWallet;
  if (!cfg.aktif) return;
  if (cfg.kandidat.aktif && Date.now() - nilaiKandidatTerakhir >= 30_000) {
    nilaiKandidatTerakhir = Date.now();
    try { nilaiKandidatTertunda(); } catch (err) { logger.debug({ err: String(err) }, "FW kandidat: penilaian strike gagal"); }
  }
  for (const chain of cfg.chains as string[]) {
    const wallets = new Map<string, string>();
    // KANDIDAT (tepat 1 bukti kuat) ikut peta pantau dengan handle "KANDIDAT:<handle>" — mode pantau-saja (bukaFW
    // tidak membuka posisi). Dipasang dulu supaya wallet yang dipercaya/insider/afeng menimpanya; wallet yang jadi
    // kandidat dua handle sekaligus memakai handle pertama (urutan prioritas walletFomoKandidat).
    if (cfg.kandidat.aktif) for (const w of walletFomoKandidat(chain)) if (!wallets.has(w.wallet.toLowerCase())) wallets.set(w.wallet.toLowerCase(), PREFIKS_KANDIDAT + w.handle);
    // 27 Sep 2026 (boss): pembeli-dasar berulang (≥ 2 runner, belajar/bukuPraPump.ts) — pantau-saja lewat prefiks KANDIDAT
    if (chain !== "solana") for (const d of dompetDasarBerulangCache(chain)) if (!wallets.has(d.wallet.toLowerCase())) wallets.set(d.wallet.toLowerCase(), `${PREFIKS_KANDIDAT}DASAR${d.nRunner}-${d.wallet.slice(0, 6)}`);
    // 2 Okt (boss, bangun BSC): wallet pilihan terverifikasi (config dompetPilihan + kv dompet_pilihan) — pantau-saja,
    // beli tercatat di fomo_wallet_tx → kartu ⭐ PILIHAN lewat dompet-sinyal (bukuPraPump.ts)
    { const dp = getConfig().dompetPilihan; const tb = kvGetJson<Array<{ chain?: string; wallet?: string; label?: string }>>("dompet_pilihan", []);
      if (dp.aktif) for (const w of [...dp.wallets, ...(Array.isArray(tb) ? tb : [])]) if (w?.chain === chain && w.wallet) wallets.set(w.wallet.toLowerCase(), `${PREFIKS_KANDIDAT}PILIHAN-${w.label ?? w.wallet.slice(0, 6)}`); }
    for (const w of walletFomoTerpercaya(chain, cfg.minHits)) wallets.set(w.wallet.toLowerCase(), w.handle);
    for (const w of getConfig().uji.walletInsider[chain] ?? []) wallets.set(w.toLowerCase(), "INSIDER"); // varian I
    // Varian A: wallet "afeng" — ikut satu eth_getLogs yang sama, jadi TIDAK menambah panggilan RPC per siklus.
    { const af = getConfig().uji.afeng; if (af.aktif && af.chain === chain && af.wallet) wallets.set(af.wallet.toLowerCase(), "AFENG"); }
    walletsPerChain.set(chain, wallets);
    if (wallets.size === 0) continue;
    try { pastikanWs(chain, wallets); } catch (err) { logger.debug({ err: String(err) }, "FW ws gagal"); }
    const tundaSampai = Number(kvGet(`fw_rpc_tunda_${chain}`) ?? 0);
    if (Date.now() < tundaSampai) continue; // RPC baru saja menolak → jeda sebentar
    const hidup = wsHidup(chain);
    if (hidup && Date.now() - (pollTerakhir.get(chain) ?? 0) < POLL_CADANGAN_MS) continue;
    try {
      await pollingChain(chain, wallets, hidup);
      pollTerakhir.set(chain, Date.now());
    } catch (err) {
      // 429 RPC publik Robinhood biasanya sesaat (pencocokan wallet memakai RPC yang sama) — jeda 3 dtk
      // saja; jeda 30 dtk sebelumnya membuat kursor tertinggal 30 dtk (ukur 5 Sep 16:47)
      kvSet(`fw_rpc_tunda_${chain}`, String(Date.now() + 3_000));
      const kunciLog = `fw_rpc_log_${chain}`;
      if (Date.now() - Number(kvGet(kunciLog) ?? 0) > 5 * 60_000) {
        kvSet(kunciLog, String(Date.now()));
        logger.warn({ err: String(err).slice(0, 200), chain }, "pantauWalletFomo: RPC gagal (jeda 3 dtk)");
      }
    }
  }
}

async function pollingChain(chain: string, wallets: Map<string, string>, cadangan = false): Promise<void> {
  const cfg = getConfig().fomoWallet;
  // Mode cadangan (WS hidup, tiap 30 dtk): satu panggilan menutup sampai 2.000 blok (Robinhood 0,1 dtk/blok = 200 dtk)
  const maksBlok = cadangan ? 2000 : cfg.maksBlokPerTick;
  const latest = parseInt(String(await rpc(chain, "eth_blockNumber", [])), 16);
  if (!Number.isFinite(latest)) return;
  const kunci = `fw_blok_${chain}`;
  let dariBlok = Number(kvGet(kunci) ?? 0);
  if (!dariBlok || latest - dariBlok > maksBlok * 4 || dariBlok > latest) dariBlok = Math.max(1, latest - 2);
  const sampai = Math.min(latest, dariBlok + maksBlok - 1);
  const logs = await rpc(chain, "eth_getLogs", [{ fromBlock: hex(dariBlok), toBlock: hex(sampai), topics: [TOPIK_TRANSFER, null, [...wallets.keys()].map(pad)] }]);
  kvSet(kunci, String(sampai + 1));
  if (!Array.isArray(logs)) return;
  for (const l of logs as LogRantai[]) await prosesLog(chain, l, wallets, "poll");
}

/** Satu log Transfer ke wallet pantauan → verifikasi struk → (bila beli sungguhan) posisi FW. */
async function prosesLog(chain: string, l: LogRantai, wallets: Map<string, string>, sumber: "poll" | "ws"): Promise<void> {
  const token = String(l.address).toLowerCase();
  if (QUOTE[chain]?.[token]) return; // WETH/stable masuk = hasil jual, bukan beli
  const wallet = ke(l);
  if (!wallets.has(wallet)) return;
  const hash = l.transactionHash;
  const kunciTx = `fw_tx_${hash}_${token}`;
  if (kvGet(kunciTx) !== null) return; // sudah diproses (WS dan polling bisa melihat log yang sama)
  kvSet(kunciTx, String(Date.now()));
  const deteksi = Date.now();
  const handle = wallets.get(wallet) ?? null;
  const dec = await desimalToken(chain, token);
  let v: HasilVerifikasi;
  try {
    v = await verifikasiBeli(chain, wallet, token, hash, dec);
  } catch (err) {
    logger.warn({ err: String(err).slice(0, 160) }, `FW: verifikasi tx ${hash.slice(0, 10)} gagal`);
    return;
  }
  const blok = v.blok || parseInt(l.blockNumber, 16);
  catatTxFomo({ chain, wallet, handle, tokenAddress: token, txHash: hash, block: blok, ts: deteksi, usd: v.usd, payer: v.payer, verifikasi: v.ok ? "beli" : v.alasan, hargaEfektif: v.hargaEfektif });
  if (!v.ok) {
    kvSet("fw_tolak_n", String(Number(kvGet("fw_tolak_n") ?? 0) + 1));
    logger.info(`FW tolak ${handle ?? wallet.slice(0, 8)} ${token.slice(0, 10)} (${chain}, ${sumber}): ${v.alasan}`);
    return;
  }
  await bukaFW(chain, wallet, handle, token, v, hash, blok, deteksi, sumber);
}

function tokenByAddress(chain: string, address: string): TokenRow | undefined {
  return getDb().prepare("SELECT * FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, address) as TokenRow | undefined;
}

async function bukaFW(chain: string, wallet: string, handle: string | null, token: string, v: HasilVerifikasi, hash: string, blok: number, deteksi: number, sumber: string): Promise<void> {
  const cfg = getConfig().fomoWallet;
  const uji = getConfig().uji;
  if (handle?.startsWith(PREFIKS_KANDIDAT)) {
    // KANDIDAT = pantau saja: tx-nya sudah dicatat prosesLog (catatTxFomo, handle "KANDIDAT:<handle>", verifikasi "beli").
    // Tidak buka posisi, tidak notify. Alert copyfomo handle itu ≤ jendelaMenit → cocokkanAlertKandidat (alertFomo);
    // tanpa alert → strike lewat nilaiKandidatTertunda.
    logger.info(`FW kandidat ${handle.slice(PREFIKS_KANDIDAT.length)} ${wallet.slice(0, 10)}… beli ${token.slice(0, 10)}… $${v.usd === null ? "?" : Math.round(v.usd)} (${chain}, ${sumber}, tx ${hash.slice(0, 10)}…) — pantau saja, menunggu alert copyfomo ≤ ${cfg.kandidat.jendelaMenit} mnt`);
    return;
  }
  let row = tokenByAddress(chain, token);
  try {
    const fresh = await fetchPairsForTokens(chain as Chain, [token]);
    if (fresh[0]) row = upsertToken({ ...fresh[0], source: row?.source ?? "fomo-wallet" });
  } catch (err) {
    logger.debug({ err: String(err) }, "FW: DexScreener gagal");
  }
  const nama = row?.symbol ? `$${row.symbol}` : token.slice(0, 10) + "…";
  const siapa = handle ?? wallet.slice(0, 8);
  const terpilih = !!handle && cfg.fwTerpilih.handles.some((h) => h.toLowerCase() === handle.toLowerCase()); // FW terpilih → kode FWT
  // Penjaga harga: harga DexScreener token ini sedang ditahan → selesaikan lewat GMGN dulu; masih ragu → lewati
  if (row && hargaRagu(row.id)) {
    const h = await selesaikanHargaRagu(row.id);
    if (h === "ditolak" || h === "tunda") {
      notify(`⚪ FW lewat ${nama} (${chain}, ${siapa} beli $${Math.round(v.usd ?? 0)}): harga DexScreener sedang diragukan (${h === "ditolak" ? "ditolak candle GMGN" : "belum terkonfirmasi"}) — posisi tidak dibuka.`);
      return;
    }
    row = tokenByAddress(chain, token);
  }
  // Ukuran: yang benar-benar dibayar. Bila tak terbaca (mis. smart account bayar internal), perkiraan
  // harga DexScreener × jumlah — ditandai, dan tidak dipakai untuk memperkirakan harga masuk.
  const perkiraan = v.usd === null;
  const usd = v.usd ?? (row?.price_usd ? v.qty * row.price_usd : 0);
  const minBeli = handle === "AFENG" ? uji.afeng.minBeliUsd : handle === "INSIDER" ? uji.minBeliInsiderUsd : terpilih ? cfg.fwTerpilih.minBeliUsd : cfg.minBeliUsd;
  if (usd < minBeli) {
    logger.info(`FW lewat ${nama}: beli ${siapa} hanya ${Math.round(usd)}${perkiraan ? " (perkiraan)" : ""} < ${minBeli}`);
    return;
  }
  if (!row || !row.price_usd) {
    notify(`👛 FW: ${siapa} beli ${nama} (${chain}) $${Math.round(usd)} terverifikasi di chain, tapi DexScreener belum punya harganya — dilewati.`);
    return;
  }
  const umurMenit = row.pair_created_at ? (deteksi - row.pair_created_at) / 60_000 : Infinity;
  const liq = row.liquidity_usd ?? 0;
  const turnover = liq > 0 ? (row.vol24h_usd ?? 0) / liq : 0;
  const tolak =
    umurMenit > cfg.umurMaksJam * 60 ? `umur ${(umurMenit / 60).toFixed(0)} jam > ${cfg.umurMaksJam}` :
    (row.mcap_usd ?? 0) > cfg.mcapMaksUsd ? `MCAP $${Math.round((row.mcap_usd ?? 0) / 1e6)} jt > batas` :
    liq < cfg.liqMinUsd ? `likuiditas $${Math.round(liq)} < $${cfg.liqMinUsd}` :
    turnover >= 40 ? `turnover ${turnover.toFixed(0)}×` : "";
  if (tolak) {
    notify(`⚪ FW lewat ${nama} (${chain}, ${siapa} beli $${Math.round(usd)}): ${tolak}.`);
    return;
  }
  // Harga masuk realistis: setelah beli trader, harga pool sudah naik. Pool produk-konstan:
  // spot sesudah = harga efektif trader × (1 + ΔX/X), X = cadangan quote sebelum beli ≈ liq/2 − ΔX.
  // Studi 20 kasus 5 Sep: candle 1 mnt saat beli trader median +45%, +1 mnt tinggi +109%.
  // Hanya bila harga efektif trader masih sebanding dengan harga pasar (0,5–3×): $SAYSLOP 5 Sep 08:49Z
  // harga efektif 0,00178 vs DexScreener 5e-24 (decimals/feed tidak konsisten) → posisi masuk di harga
  // khayalan lalu "rug" −100% dalam 44 dtk. Di luar rentang itu pakai harga DexScreener saja dan tandai.
  let hargaMasuk = row.price_usd;
  let catatanHarga = "";
  if (v.hargaEfektif && !perkiraan) {
    const rasio = v.hargaEfektif / row.price_usd;
    if (rasio >= 0.5 && rasio <= 3) {
      const x = Math.max(usd / 4, liq / 2 - usd);
      hargaMasuk = Math.max(hargaMasuk, v.hargaEfektif * (1 + usd / x));
    } else if (rasio < 0.1 || rasio > 10) {
      // Umpan harga pasar tidak bisa dipercaya untuk token ini (SAYSLOP: 3e20×) — pemantauan posisi
      // memakai umpan yang sama, jadi jangan buka sama sekali
      notify(`⚪ FW lewat ${nama} (${chain}, ${siapa} beli $${Math.round(usd)}): harga DexScreener ${row.price_usd.toPrecision(3)} tidak konsisten dengan harga beli trader ${v.hargaEfektif.toPrecision(3)} — umpan harga rusak, posisi tidak dibuka.`);
      return;
    } else {
      catatanHarga = ` harga efektif trader ${v.hargaEfektif.toPrecision(3)} vs pasar ${row.price_usd.toPrecision(3)} (${rasio.toExponential(1)}×) tidak sebanding — pakai harga pasar.`;
      logger.warn(`FW ${nama}: harga efektif ${v.hargaEfektif} vs DexScreener ${row.price_usd} tidak sebanding (${rasio.toExponential(2)}×)`);
    }
  }
  // Varian FF (sinyal pertama yang datang): jalur chain — hanya trader inti (daftar yang sama dengan F4)
  const traderInti = kvGetJson<string[]>("trader_inti", []);
  // Tidak ditunggu (fire-and-forget) supaya waktu masuk FW tidak bergeser
  // AFENG hanya boleh membuka varian A (user 10 Sep 2026) — jangan bocor ke FF.
  if (handle && handle !== "AFENG" && (traderInti.length === 0 || traderInti.includes(handle.toLowerCase()))) {
    void bukaPosisiFF(row, "FW", handle, hargaMasuk).catch((err) => logger.warn({ err: String(err) }, "FF via FW gagal"));
  }
  const kode = handle === "AFENG" ? "A" : handle === "INSIDER" ? "I" : terpilih ? "FWT" : "FW"; // A: pengikut afeng; I: wallet insider; FWT: wallet KOL terpilih
  if (kode === "FW" && !getConfig().fomoWallet.bukaPosisiFw) return; // 12 Sep 2026: varian FW dimatikan (tape tetap direkam)
  if (kode === "FWT" && cfg.fwTerpilih.hanyaBeliPertama) {
    // hanya BELI PERTAMA handle ini di token ini (copyfomo juga menyaring begitu; tambahan/tx kecil susulan bukan sinyal masuk)
    const lebihAwal = getDb().prepare("SELECT 1 FROM fomo_wallet_tx WHERE lower(handle) = lower(?) AND lower(token_address) = lower(?) AND verifikasi = 'beli' AND ts BETWEEN ? AND ? LIMIT 1").get(handle, token, deteksi - 14 * 86400e3, deteksi - 10 * 60e3);
    if (lebihAwal) { logger.info(`FWT lewat ${nama}: ${siapa} sudah pernah beli token ini — bukan beli pertama`); return; }
  }
  const kunci = `uji_${kode}_${row.id}`;
  if (kvGet(kunci) !== null) return;
  const bukaFw = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === kode).length;
  const af = uji.afeng;
  const batasSlot = kode === "A" ? af.maksPosisi : kode === "FWT" ? cfg.fwTerpilih.maksPosisi : uji.maksPerVarian;
  if (bukaFw >= batasSlot) { notify(`⚪ ${kode} lewat ${nama}: slot ${kode} penuh (${bukaFw}).`); return; }
  if (kode === "A") { // batas harian supaya wallet yang sangat aktif tidak membanjiri
    const hari = new Date(deteksi + 7 * 3600e3).toISOString().slice(0, 10);
    const n = Number(kvGet(`afeng_hari_${hari}`) ?? "0");
    if (n >= af.maksPerHari) { notify(`⚪ A lewat ${nama}: sudah ${n} posisi A hari ini (batas ${af.maksPerHari}).`); return; }
    kvSet(`afeng_hari_${hari}`, String(n + 1));
  }
  kvSet(kunci, String(deteksi));
  const modal = kode === "A" ? af.modalUsd : Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const inti = `${siapa} beli $${Math.round(usd)}${perkiraan ? " (perkiraan)" : ""} ${nama} di chain ${chain} (${v.alasan}), blok ${blok}, tx ${hash.slice(0, 10)}…`;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${kode}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: kode === "A" ? af.slPct : slStandarPct(), slStrukturalPrice: null,
    tps: kode === "A" ? af.tp.map((t) => ({ naikPct: t.naikPct, jualPorsi: t.jualPorsi })) : tpsStandar(chain),
    trailingPct: kode === "A" ? af.trailingMoonPct : trailingStandarPct(), expiresAtMs: deteksi + 3600e3, hargaSaatRencana: hargaMasuk,
    catatan: [`Uji varian ${kode} (${kode === "I" ? "wallet insider" : kode === "FWT" ? "wallet KOL terpilih on-chain" : "wallet trader Fomo di chain"}): ${inti}. Harga masuk ${hargaMasuk > row.price_usd ? "dinaikkan ke perkiraan harga pool sesudah beli trader" : "DexScreener"}.${catatanHarga} TP +43%/40%, +130%/30%, sisa trailing 35%; SL -35%.`],
  };
  const pos = await bukaPosisiUji(row, plan, kode, hargaMasuk);
  if (!pos) return;
  kvSet(`uji_posisi_${pos.id}`, kode === "A"
    ? JSON.stringify({ kode, timeStopMenit: af.timeStopMenit, minNaikPct: 10, trailingSetelahTp: af.tp.length })
    : JSON.stringify({ kode, timeStopMenit: chain === "bsc" ? 720 : 240, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
  setPosisiTxFomo(hash, pos.id);
  const naik = hargaMasuk > row.price_usd ? ` (DexScreener $${row.price_usd.toPrecision(4)}; dinaikkan ${((hargaMasuk / row.price_usd - 1) * 100).toFixed(0)}% = perkiraan harga sesudah beli trader)` : "";
  notify(`🎯 Sinyal ${kode} (${siapa} beli $${Math.round(usd)}, ${v.alasan}, ${chain}, via ${sumber}) ${nama}: posisi paper #${pos.id} $${modal} @ $${hargaMasuk.toPrecision(4)}${naik}.\nTP +43% jual 40%, +130% jual 30%, sisa trailing 35%; SL -35%. Deteksi→posisi ${((Date.now() - deteksi) / 1000).toFixed(1)} dtk.`);
}


// VERIFIKASI ULANG (23 Sep 2026). Temuan: 17–23 Sep ±65 % transfer masuk wallet Robinhood tercatat "tx/struk tidak ditemukan" —
// struk diminta beberapa detik setelah log terlihat (RPC belum mengindeks) dan tidak pernah dicoba lagi, padahal struknya ADA
// (diuji ulang: status 0x1 di Alchemy & RPC publik). Beli sungguhan ikut hilang dari data per address. Job ini mengulang
// verifikasi baris itu (terbaru dulu, ≤ 7 hari), hanya MEMPERBARUI baris — tidak membuka posisi, tidak mengirim kartu.
// Masih tak ditemukan setelah 24 jam → ditandai final agar tidak diulang terus.
const ALASAN_TAK_ADA = "tx/struk tidak ditemukan";
export async function verifikasiUlangTick(maks = 40): Promise<{ dicoba: number; beli: number; bukan: number; final: number }> {
  const db = getDb();
  const kini = Date.now();
  const rows = db.prepare(
    "SELECT id, chain, wallet, token_address, tx_hash, ts FROM fomo_wallet_tx WHERE verifikasi = ? AND ts >= ? ORDER BY ts DESC LIMIT ?",
  ).all(ALASAN_TAK_ADA, kini - 7 * 86400e3, maks) as Array<{ id: number; chain: string; wallet: string; token_address: string; tx_hash: string; ts: number }>;
  const hasil = { dicoba: 0, beli: 0, bukan: 0, final: 0 };
  const perbarui = db.prepare("UPDATE fomo_wallet_tx SET verifikasi = ?, usd = ?, payer = ?, harga_efektif = ?, block = COALESCE(?, block) WHERE id = ?");
  for (const r of rows) {
    hasil.dicoba++;
    let v: HasilVerifikasi;
    try {
      const dec = await desimalToken(r.chain, r.token_address);
      v = await verifikasiBeli(r.chain, r.wallet, r.token_address, r.tx_hash, dec);
    } catch (err) {
      logger.debug({ err: String(err).slice(0, 120) }, `FW ulang: ${r.tx_hash.slice(0, 10)} gagal`);
      continue;
    }
    if (!v.ok && v.alasan === ALASAN_TAK_ADA) {
      if (kini - r.ts > 24 * 3600e3) { db.prepare("UPDATE fomo_wallet_tx SET verifikasi = ? WHERE id = ?").run(ALASAN_TAK_ADA + " (final)", r.id); hasil.final++; }
      continue;
    }
    perbarui.run(v.ok ? "beli" : v.alasan, v.usd, v.payer, v.hargaEfektif, v.blok || null, r.id);
    if (v.ok) hasil.beli++; else hasil.bukan++;
    await new Promise((res) => setTimeout(res, 250));
  }
  if (hasil.dicoba) logger.info(`FW verifikasi ulang: ${hasil.dicoba} dicoba · ${hasil.beli} ternyata BELI · ${hasil.bukan} bukan beli · ${hasil.final} final`);
  return hasil;
}
