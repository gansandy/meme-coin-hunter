// 📳 ALARM BELI WALLET RH (26 Okt 2026, boss: "buatkan aku alert ke ntfy khusus untuk wallet2 ini jika mereka
// melakukan buy di rh"). Job `alarm-wallet-rh`: tiap tick SATU eth_getLogs Transfer dengan `to` = wallet pantauan
// sejak kursor. rh_swap tidak dipakai: ia hanya melihat swap Uniswap V4 (PoolManager), sedangkan beli di kurva
// launchpad (Pons V2 belum bonding — gaya beli wallet ini) tidak lewat PoolManager.
// Beli = token masuk ke wallet DALAM tx yang dikirim wallet itu sendiri (tx.from = wallet) dan token itu bukan
// quote (WETH/USDG). Airdrop/kiriman orang lain (tx.from ≠ wallet) diabaikan. Hanya notifikasi, bukan trading.
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { tautanGmgnToken } from "../util/gmgnTautan.js";
import { hargaNativeAtauCadangan } from "../dagang/eksekutorLive.js";

const RPC = "https://rpc.mainnet.chain.robinhood.com";
const T_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const QUOTE = new Set(["0x0bd7d308f8e1639fab988df18a8011f41eacad73", "0x5fc5360d0400a0fd4f2af552add042d716f1d168"]);
const KV_KURSOR = "alarm_wallet_rh_kursor";
/** 10 blok/dtk; tertinggal lebih dari ±10 mnt tidak dikejar (alarm basi tak berguna). */
const BLOK_MAKS = 6000;

interface Log { address: string; topics: string[]; transactionHash: string; blockNumber: string }

async function rpc<T>(method: string, params: unknown[], sig?: AbortSignal): Promise<T> {
  const batas = AbortSignal.timeout(15_000);
  const r = await fetch(RPC, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: sig ? AbortSignal.any([batas, sig]) : batas,
  });
  if (r.status === 429) throw new Error("429 rate limit");
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) throw new Error(j.error.message ?? "rpc error");
  return j.result as T;
}

const pad = (a: string): string => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const dariTopic = (t: string): string => "0x" + t.slice(-40).toLowerCase();

/** FUNGSI MURNI: log Transfer + pengirim tx → daftar beli {wallet, token, tx} (unik per wallet+token+tx). */
export function saringBeli(logs: Log[], pengirimTx: Record<string, string>, wallet: Set<string>): { wallet: string; token: string; tx: string }[] {
  const hasil = new Map<string, { wallet: string; token: string; tx: string }>();
  for (const l of logs) {
    const ke = dariTopic(l.topics[2] ?? ""), token = l.address.toLowerCase();
    if (!wallet.has(ke) || QUOTE.has(token)) continue;
    if ((pengirimTx[l.transactionHash] ?? "") !== ke) continue; // airdrop / kiriman orang lain
    hasil.set(`${ke}|${token}|${l.transactionHash}`, { wallet: ke, token, tx: l.transactionHash });
  }
  return [...hasil.values()];
}

const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73", USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";

/** FUNGSI MURNI: USD yang dibayar wallet di tx = ETH tx.value + WETH/USDG yang keluar dari wallet (log receipt). null = tak terbaca. */
export function usdDibayar(valueHex: string, logs: Log[], wallet: string, ethUsd: number | null): number | null {
  let eth = Number(BigInt(valueHex || "0x0")) / 1e18, usdg = 0;
  for (const l of logs) {
    if (l.topics[0] !== T_TRANSFER || dariTopic(l.topics[1] ?? "") !== wallet) continue;
    const n = Number(BigInt((l as Log & { data?: string }).data || "0x0"));
    if (l.address.toLowerCase() === WETH) eth += n / 1e18;
    else if (l.address.toLowerCase() === USDG) usdg += n / 1e6;
  }
  if (eth > 0 && !ethUsd) return usdg > 0 ? usdg : null;
  const usd = eth * (ethUsd ?? 0) + usdg;
  return usd > 0 ? usd : null;
}

async function simbol(token: string, sig?: AbortSignal): Promise<string> {
  try {
    const hex = await rpc<string>("eth_call", [{ to: token, data: "0x95d89b41" }, "latest"], sig);
    const h = hex.replace(/^0x/, "");
    const len = parseInt(h.slice(64, 128), 16);
    return Buffer.from(h.slice(128, 128 + len * 2), "hex").toString("utf8").replace(/[^\x20-\x7e]/g, "") || "?";
  } catch { return "?"; }
}

const terkirim = new Set<string>();
let cekUjung = 0;

export async function alarmWalletRhTick(sig?: AbortSignal): Promise<void> {
  const c = getConfig().alarmWalletRh, hp = getConfig().alarmHp;
  if (!c.aktif || !hp.topik || !c.wallet.length) return;
  const db = getDb();
  const kv = (k: string): string | null => (db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null;
  // 27 Okt boss ("telat beberapa detik"): SATU permintaan per tick — getLogs sampai "latest"; ujung chain diambil dari
  // kursor kolektor rh-swap (kv rh_swap_blok, segar tiap 2 dtk) supaya tidak perlu eth_blockNumber. Rentang yang tumpang
  // tindih antar-tick dicegah dobel lewat `terkirim`.
  const ujungRhSwap = Number(kv("rh_swap_blok") ?? 0);
  let top = ujungRhSwap;
  if (!top || Date.now() - cekUjung > 30_000) { top = Math.max(top, parseInt(await rpc<string>("eth_blockNumber", [], sig), 16)); cekUjung = Date.now(); }
  let dari = Number(kv(KV_KURSOR) ?? top);
  if (top - dari > BLOK_MAKS) dari = top - BLOK_MAKS;
  const label = new Map(c.wallet.map((w) => [w.alamat.toLowerCase(), w.label]));
  const logs = await rpc<Log[]>("eth_getLogs", [{
    topics: [T_TRANSFER, null, [...label.keys()].map(pad)],
    fromBlock: "0x" + dari.toString(16), toBlock: "latest",
  }], sig);
  const pengirim: Record<string, string> = {}, nilaiTx: Record<string, string> = {};
  for (const tx of new Set(logs.filter((l) => !QUOTE.has(l.address.toLowerCase())).map((l) => l.transactionHash))) {
    const t = await rpc<{ from: string; value: string } | null>("eth_getTransactionByHash", [tx], sig);
    if (t) { pengirim[tx] = t.from.toLowerCase(); nilaiTx[tx] = t.value; }
  }
  for (const b of saringBeli(logs, pengirim, new Set(label.keys()))) {
    if (terkirim.has(b.tx + b.token)) continue;
    terkirim.add(b.tx + b.token);
    if (terkirim.size > 500) terkirim.delete(terkirim.values().next().value as string);
    // 26 Okt boss: hanya beli ≥ minUsd ($5). Nilai tak terbaca (mis. tukar token→token) tetap dikirim, ditandai "?".
    const rc = await rpc<{ logs: Log[] } | null>("eth_getTransactionReceipt", [b.tx], sig);
    const usd = usdDibayar(nilaiTx[b.tx] ?? "0x0", rc?.logs ?? [], b.wallet, await hargaNativeAtauCadangan("robinhood"));
    if (usd !== null && usd < c.minUsd) continue;
    const sym = await simbol(b.token, sig);
    const nama = label.get(b.wallet) ?? b.wallet;
    const url = tautanGmgnToken("robinhood", b.token); // 26 Okt boss: tautan GMGN langsung (referral, terlihat di teks)
    await fetch(hp.server, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        topic: hp.topik, priority: c.prioritas, tags: ["green_circle"],
        title: `RH BUY · ${nama} · ${sym} · ${usd === null ? "$?" : "$" + Math.round(usd)}`.slice(0, 200),
        message: `${nama} beli ${sym}\n${url}\nCA: ${b.token}\nWallet: ${b.wallet}`,
        click: url, actions: [{ action: "view", label: "Buka di GMGN", url, clear: true }],
      }),
    }).then((r) => { if (!r.ok) logger.warn(`alarm wallet RH: ntfy ${r.status}`); })
      .catch((err) => logger.warn({ err: String(err) }, "alarm wallet RH: ntfy gagal"));
    logger.info(`alarm wallet RH: ${nama} beli ${sym} ${b.token}`);
  }
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KV_KURSOR, String(Math.max(dari, Math.max(top, ...logs.map((l) => parseInt(l.blockNumber, 16))) - 20)));
}
