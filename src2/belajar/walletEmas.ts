// WALLET EMAS + VARIAN WE (Profit v1 A6, PM 15 Sep 2026) — "ikuti wallet yang terus menghasilkan uang", versi data sendiri.
//   • hitungStatWallet (MURNI): PnL terealisasi per wallet dari transaksi tape. Robinhood (rh_tape) punya jumlah token → biaya rata-rata
//     per token; Solana (wb_tape) hanya USD → token dihitung bila transaksi terakhirnya jual (jual − beli).
//   • walletEmasTick (6 jam): wallet dengan ≥ minTutup token terjual, menang ≥ 50 %, PnL tanpa token terbaik > 0 → topN per chain → tabel
//     wallet_emas + kv wallet_emas_<chain>.
//   • weTick (60 dtk): beli PERTAMA wallet emas ≥ minBeliUsd di tape (≤ 10 mnt lalu) → posisi PAPER varian WE dengan exit v2 chain itu,
//     setelah saringan MC, likuiditas, dan skor rug. Tidak pernah live (bukan varianChain); naik live hanya lewat keputusan PM.
import type Database from "better-sqlite3";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { lantaiMoonbagPct } from "../dagang/rencanaTp.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import type { TradePlan } from "../dagang/strategi.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenByAddress, listOpenPositions, upsertToken } from "../db/repos.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { nilaiSkorRugToken } from "./skorRugToken.js";

export interface TxTape { wallet: string; handle: string | null; token: string; ts: number; side: "buy" | "sell"; usd: number; amount: number | null }
export interface StatWallet {
  wallet: string; handle: string | null;
  nToken: number; nJual: number; menang: number;
  realized: number; tanpaTerbaik: number;
  holdMedMenit: number | null; beliMedUsd: number | null;
}

const median = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)] ?? null; };

/** PnL terealisasi per wallet. pakaiJumlah = true bila amount tersedia (Robinhood). Token yang dibeli sebelum jendela (jual tanpa beli) diabaikan. */
export function hitungStatWallet(tx: TxTape[], pakaiJumlah: boolean): StatWallet[] {
  const per = new Map<string, Map<string, { bu: number; ba: number; su: number; sa: number; beliPertama: number; beliPertamaUsd: number; jualTerakhir: number; sisiTerakhir: string; handle: string | null }>>();
  for (const t of [...tx].sort((a, b) => a.ts - b.ts)) {
    let mt = per.get(t.wallet);
    if (!mt) { mt = new Map(); per.set(t.wallet, mt); }
    let o = mt.get(t.token);
    if (!o) {
      if (t.side !== "buy") continue; // jual tanpa beli di jendela: biaya tidak diketahui
      o = { bu: 0, ba: 0, su: 0, sa: 0, beliPertama: t.ts, beliPertamaUsd: t.usd, jualTerakhir: 0, sisiTerakhir: "buy", handle: t.handle };
      mt.set(t.token, o);
    }
    if (t.side === "buy") { o.bu += t.usd; o.ba += t.amount ?? 0; }
    else { o.su += t.usd; o.sa += t.amount ?? 0; o.jualTerakhir = t.ts; }
    o.sisiTerakhir = t.side;
    if (t.handle && !o.handle) o.handle = t.handle;
  }
  const hasil: StatWallet[] = [];
  for (const [wallet, mt] of per) {
    const realisasi: number[] = [], hold: number[] = [], beli: number[] = [];
    let handle: string | null = null;
    for (const o of mt.values()) {
      beli.push(o.beliPertamaUsd);
      handle = handle ?? o.handle;
      if (o.su <= 0) continue;
      let r: number | null = null;
      if (pakaiJumlah) {
        if (o.ba > 0 && o.sa > 0) { const q = Math.min(o.sa, o.ba); r = o.su * (q / o.sa) - (q / o.ba) * o.bu; }
      } else if (o.sisiTerakhir === "sell" && o.bu > 0) {
        r = o.su - o.bu;
      }
      if (r === null) continue;
      realisasi.push(r);
      if (o.jualTerakhir > o.beliPertama) hold.push((o.jualTerakhir - o.beliPertama) / 60e3);
    }
    const total = realisasi.reduce((a, b) => a + b, 0);
    hasil.push({
      wallet, handle, nToken: mt.size, nJual: realisasi.length, menang: realisasi.filter((x) => x > 0).length,
      realized: total, tanpaTerbaik: realisasi.length ? total - Math.max(...realisasi) : 0,
      holdMedMenit: median(hold), beliMedUsd: median(beli),
    });
  }
  return hasil;
}

function muatTape(db: Database.Database, chain: string, sejak: number): TxTape[] {
  if (chain === "robinhood") {
    return (db.prepare("SELECT wallet, handle, token, ts_ms, side, usd, amount FROM rh_tape WHERE chain = 'robinhood' AND ts_ms > ? AND wallet IS NOT NULL AND token IS NOT NULL AND usd > 0").all(sejak) as Array<{ wallet: string; handle: string | null; token: string; ts_ms: number; side: string; usd: number; amount: number | null }>)
      .map((r) => ({ wallet: r.wallet.toLowerCase(), handle: r.handle, token: r.token.toLowerCase(), ts: r.ts_ms, side: r.side.toLowerCase() === "sell" ? "sell" : "buy", usd: r.usd, amount: r.amount }));
  }
  return (db.prepare("SELECT wallet, handle, token_address, ts_ms, side, usd FROM wb_tape WHERE chain = ? AND ts_ms > ? AND wallet IS NOT NULL AND token_address IS NOT NULL AND usd > 0").all(chain, sejak) as Array<{ wallet: string; handle: string | null; token_address: string; ts_ms: number; side: string; usd: number }>)
    .map((r) => ({ wallet: r.wallet, handle: r.handle, token: r.token_address, ts: r.ts_ms, side: r.side.toUpperCase() === "SELL" ? "sell" : "buy", usd: r.usd, amount: null }));
}

export function hitungWalletEmas(chain: string, db: Database.Database = getDb(), now = Date.now()): StatWallet[] {
  const c = getConfig().walletEmas;
  const stat = hitungStatWallet(muatTape(db, chain, now - c.hari * 86400e3), chain === "robinhood");
  return stat
    .filter((s) => s.nJual >= c.minTutup && s.menang / s.nJual >= 0.5 && s.tanpaTerbaik > 0 && s.nToken <= 400)
    .sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)
    .slice(0, c.topN);
}

let jalanEmas = false;
export async function walletEmasTick(): Promise<void> {
  if (jalanEmas) return;
  jalanEmas = true;
  try {
    const db = getDb();
    const c = getConfig().walletEmas;
    for (const chain of c.chains) {
      const t0 = Date.now();
      const top = hitungWalletEmas(chain, db);
      const ins = db.prepare(`INSERT INTO wallet_emas (chain, wallet, handle, pada, peringkat, n_token, n_jual, menang, realized, tanpa_terbaik, hold_med_menit, beli_med_usd)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      db.transaction(() => {
        db.prepare("DELETE FROM wallet_emas WHERE chain = ?").run(chain);
        top.forEach((s, i) => ins.run(chain, s.wallet, s.handle, Date.now(), i + 1, s.nToken, s.nJual, s.menang, s.realized, s.tanpaTerbaik, s.holdMedMenit, s.beliMedUsd));
      })();
      kvSet(`wallet_emas_${chain}`, JSON.stringify({ pada: Date.now(), wallets: top.map((s) => s.wallet) }));
      logger.info(`wallet emas ${chain}: ${top.length} wallet (${Date.now() - t0} ms) — ${top.slice(0, 5).map((s) => `${s.handle ?? s.wallet.slice(0, 6)} $${Math.round(s.tanpaTerbaik)}`).join(", ")}`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "wallet emas gagal");
  } finally {
    jalanEmas = false;
  }
}

function exitChain(chain: string): { slPct: number; tps: Array<{ naikPct: number; jualPorsi: number }>; trailingPct: number; trailingSetelahTp: number; timeStopMenit: number; teks: string } {
  const u = getConfig().uji;
  if (chain === "solana") {
    const e = u.f4sExit;
    const tps = [{ naikPct: e.tp1Pct, jualPorsi: e.tp1Porsi }, ...(e.tp2Pct ? [{ naikPct: e.tp2Pct, jualPorsi: e.tp2Porsi }] : [])];
    return { slPct: e.slPct, tps, trailingPct: e.trailingPct, trailingSetelahTp: e.trailingSetelahTp, timeStopMenit: e.timeStopMenit, teks: `SL −${e.slPct}%, TP1 +${e.tp1Pct}%${e.tp2Pct ? `, TP2 +${e.tp2Pct}%` : ""}, trailing ${e.trailingPct}%` };
  }
  const f = u.f4r;
  const trailing = f.trailingSetelahTp1Pct ?? 40;
  return { slPct: f.lantaiKerasPct, tps: [{ naikPct: f.tp1Pct, jualPorsi: f.tp1Porsi }], trailingPct: trailing, trailingSetelahTp: 1, timeStopMenit: f.timeStopMenit, teks: `SL −${f.lantaiKerasPct}%, TP1 +${f.tp1Pct}% jual ${Math.round(f.tp1Porsi * 100)}%, trailing ${trailing}% sesudah TP1` };
}

let jalanWe = false;
export async function weTick(): Promise<void> {
  if (jalanWe) return;
  jalanWe = true;
  try {
    const db = getDb();
    const c = getConfig().walletEmas;
    const now = Date.now();
    for (const chain of c.chains) {
      const tabel = chain === "robinhood" ? "rh_tape" : "wb_tape";
      const kunciKursor = `we_kursor_${chain}`;
      let kursor = Number(kvGet(kunciKursor) ?? 0);
      if (!kursor) { kursor = (db.prepare(`SELECT MAX(id) AS m FROM ${tabel}`).get() as { m: number | null }).m ?? 0; kvSet(kunciKursor, String(kursor)); continue; }
      let emas: Set<string>;
      try { emas = new Set((JSON.parse(kvGet(`wallet_emas_${chain}`) ?? "{}") as { wallets?: string[] }).wallets ?? []); } catch { emas = new Set(); }
      const baris = (chain === "robinhood"
        ? db.prepare("SELECT id, lower(wallet) AS wallet, handle, lower(token) AS token, ts_ms, side, usd, price FROM rh_tape WHERE id > ? AND chain = 'robinhood' ORDER BY id LIMIT 500").all(kursor)
        : db.prepare("SELECT id, wallet, handle, token_address AS token, ts_ms, side, usd, NULL AS price FROM wb_tape WHERE id > ? AND chain = ? ORDER BY id LIMIT 500").all(kursor, chain)) as Array<{ id: number; wallet: string | null; handle: string | null; token: string | null; ts_ms: number; side: string; usd: number | null; price: number | null }>;
      for (const r of baris) {
        kursor = r.id;
        if (!r.wallet || !r.token || !emas.has(r.wallet) || r.side.toLowerCase() !== "buy" || (r.usd ?? 0) < c.minBeliUsd || now - r.ts_ms > 10 * 60e3) continue;
        await bukaWe(db, chain, r);
      }
      kvSet(kunciKursor, String(kursor));
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "WE tick gagal");
  } finally {
    jalanWe = false;
  }
}

async function bukaWe(db: Database.Database, chain: string, r: { wallet: string | null; handle: string | null; token: string | null; ts_ms: number; usd: number | null; price: number | null }): Promise<void> {
  const c = getConfig().walletEmas;
  const wallet = r.wallet!, token = r.token!;
  const siapa = r.handle ?? `${wallet.slice(0, 6)}…`;
  const tabel = chain === "robinhood" ? "rh_tape" : "wb_tape";
  const kolomToken = chain === "robinhood" ? "lower(token)" : "token_address";
  const kolomWallet = chain === "robinhood" ? "lower(wallet)" : "wallet";
  const lebihAwal = db.prepare(`SELECT 1 FROM ${tabel} WHERE ${kolomWallet} = ? AND ${kolomToken} = ? AND lower(side) = 'buy' AND ts_ms BETWEEN ? AND ? LIMIT 1`).get(wallet, token, r.ts_ms - 14 * 86400e3, r.ts_ms - 60e3);
  if (lebihAwal) return; // hanya beli pertama
  const kunci = `uji_WE_${chain}_${token}`;
  if (kvGet(kunci) !== null) return;
  const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === "WE").length;
  if (buka >= c.maksPosisi) { logger.info(`WE lewat ${token.slice(0, 8)} (${chain}, ${siapa}): slot WE penuh ${buka}`); return; }
  let row = getTokenByAddress(chain, token);
  try { const fresh = await fetchPairsForTokens(chain as Chain, [token]); if (fresh[0]) row = upsertToken({ ...fresh[0], source: row?.source ?? "wallet-emas" }); } catch { /* pakai DB */ }
  if (!row || !row.price_usd) return;
  const nama = `$${row.symbol ?? token.slice(0, 8)}`;
  const liqMin = c.liqMinChainUsd[chain] ?? 0;
  const skor = nilaiSkorRugToken(row, {}, "cek", false, db);
  const tolak = (row.mcap_usd ?? 0) > c.mcapMaksUsd ? `MC $${Math.round((row.mcap_usd ?? 0) / 1000)}k > $${Math.round(c.mcapMaksUsd / 1000)}k`
    : (row.liquidity_usd ?? 0) < liqMin ? `likuiditas $${Math.round(row.liquidity_usd ?? 0)} < $${liqMin}`
      : skor.skor > c.skorRugMaks ? `skor rug ${skor.skor} (${skor.ringkas.slice(0, 80)})` : "";
  kvSet(kunci, String(Date.now()));
  if (tolak) { logger.info(`WE lewat ${nama} (${chain}, ${siapa} beli $${Math.round(r.usd ?? 0)}): ${tolak}`); return; }
  const ex = exitChain(chain);
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_WE", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: ex.slPct, slStrukturalPrice: null, tps: ex.tps, trailingPct: ex.trailingPct,
    expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: row.price_usd,
    catatan: [`Varian WE (wallet emas): ${siapa} beli pertama $${Math.round(r.usd ?? 0)} ${nama} di ${chain}. Exit ${ex.teks}; time stop ${ex.timeStopMenit} mnt. Skor rug ${skor.skor}.`],
  };
  const pos = await bukaPosisiUji(row, plan, "WE", undefined, r.price ?? undefined);
  if (!pos) return;
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: "WE", timeStopMenit: ex.timeStopMenit, minNaikPct: 10, trailingSetelahTp: ex.trailingSetelahTp, lantaiProfitPct: lantaiMoonbagPct() }));
  kvSet(`we_sumber_${pos.id}`, JSON.stringify({ wallet, handle: r.handle, usd: r.usd, chain }));
  notify(`🥇 WE (paper) ${nama} ${chain}: wallet emas ${siapa} beli pertama $${Math.round(r.usd ?? 0)} → posisi #${pos.id} $${modal}. MC $${Math.round((row.mcap_usd ?? 0) / 1000)}k, liq $${Math.round((row.liquidity_usd ?? 0) / 1000)}k, skor rug ${skor.skor}. ${ex.teks}.`);
}

/** Teks /walletemas. */
export function ringkasWalletEmas(): string {
  const db = getDb();
  const c = getConfig().walletEmas;
  const baris: string[] = [`🥇 Wallet emas (${c.hari} hari, ≥ ${c.minTutup} token terjual, menang ≥ 50 %, PnL tanpa terbaik > 0)`];
  for (const chain of c.chains) {
    const rows = db.prepare("SELECT * FROM wallet_emas WHERE chain = ? ORDER BY peringkat LIMIT 12").all(chain) as Array<{ wallet: string; handle: string | null; n_jual: number; menang: number; realized: number; tanpa_terbaik: number; hold_med_menit: number | null; beli_med_usd: number | null }>;
    baris.push(`\n${chain.toUpperCase()} (${rows.length}):`);
    for (const r of rows) baris.push(`  ${r.handle ?? r.wallet.slice(0, 8)} · ${r.menang}/${r.n_jual} menang · PnL $${Math.round(r.realized)} (tanpa terbaik $${Math.round(r.tanpa_terbaik)}) · pegang ${r.hold_med_menit === null ? "-" : Math.round(r.hold_med_menit) + " mnt"} · beli $${Math.round(r.beli_med_usd ?? 0)}`);
  }
  const we = db.prepare(`SELECT p.id, p.realized_pnl_usd, p.invested_usd FROM positions p WHERE p.status != 'OPEN' AND p.opened_at > ? AND p.invested_usd > 0`).all(Date.now() - 7 * 86400e3) as Array<{ id: number; realized_pnl_usd: number; invested_usd: number }>;
  const weTutup = we.filter((p) => kvGet(`varian_posisi_${p.id}`) === "WE");
  const pnl8 = weTutup.reduce((a, p) => a + (p.realized_pnl_usd / p.invested_usd) * 8, 0);
  baris.push(`\n📄 Paper WE 7 hari: ${weTutup.length} tutup, menang ${weTutup.filter((p) => p.realized_pnl_usd > 0).length}, per $8 ${pnl8 >= 0 ? "+" : "−"}$${Math.abs(pnl8).toFixed(2)}`);
  return baris.join("\n").slice(0, 3900);
}
