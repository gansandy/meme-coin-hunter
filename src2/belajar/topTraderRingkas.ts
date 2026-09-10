// RINGKASAN TOP TRADER GMGN UNTUK TOKEN WATCHLIST (10 Sep 2026 malam, kasus $Elon Robinhood).
// Jalur runner-watch sengaja tidak memanggil GMGN (hemat API), sehingga saat token naik ke KANDIDAT/ENTRY tidak ada data
// top trader → aturan SCAM transfer-in (user) dan tag holder tidak bisa dinilai. Di sini: SATU panggilan token_top_traders
// per token per 6 jam, hanya saat transisi naik ke KANDIDAT/ENTRY, hasilnya digabung ke tokens.gmgn_json (kunci yang sama
// dengan fakta.ts) sehingga hard filter runner, gerbang distribusi, saringan F4, dan Cek CA membacanya tanpa panggilan lagi.
import { getConfig } from "../config.js";
import { kvGet, kvSet } from "../db/database.js";
import { setTokenGmgn, type TokenRow } from "../db/repos.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { fetchTopTraders } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
import { alasanScamTransferIn, ringkasTransferIn, type RingkasTxIn } from "../keputusan/scamTransferIn.js";
import { logger } from "../util/logger.js";

export const JEDA_SEGAR_MS = 6 * 3600e3;

export interface HasilSegarTopTrader { dipanggil: boolean; ringkas: RingkasTxIn | null; scam: string | null }

/** Segarkan ringkasan top trader ke gmgn_json bila belum ada / sudah > 6 jam. Aman dipanggil sering (kv rw_tt_<id>). */
export async function segarkanTopTraderKeGmgnJson(token: TokenRow, now = Date.now()): Promise<HasilSegarTopTrader> {
  const kosong: HasilSegarTopTrader = { dipanggil: false, ringkas: null, scam: null };
  if (!getConfig().sumberData.gmgnApiKey) return kosong;
  const kunci = `rw_tt_${token.id}`;
  if (now - Number(kvGet(kunci) ?? 0) < JEDA_SEGAR_MS) return kosong;
  kvSet(kunci, String(now)); // ditulis dulu agar kegagalan API tidak memicu panggilan beruntun
  let tt;
  try { tt = await fetchTopTraders(token.chain as Chain, token.address); } catch (err) { logger.warn({ err: String(err) }, `top trader gagal untuk $${token.symbol ?? "?"}`); return { ...kosong, dipanggil: true }; }
  if (!tt.dataAda) return { ...kosong, dipanggil: true };
  const kolSet = new Set<string>(); const handleKe = new Map<string, string>();
  try { for (const w of walletFomoTerpercaya(token.chain, 1)) { const a = w.wallet.toLowerCase(); kolSet.add(a); handleKe.set(a, w.handle); } } catch { /* tabel belum ada */ }
  const ringkas = ringkasTransferIn(tt.traders.filter((t) => t.address).map((t) => ({ address: t.address, didebu: t.didebu, buyTx: t.buyTx, tags: t.tags, kol: kolSet.has(t.address.toLowerCase()), handle: handleKe.get(t.address.toLowerCase()) ?? null })));
  let lama: Record<string, unknown> = {};
  try { lama = (JSON.parse(token.gmgn_json ?? "{}") as Record<string, unknown>) ?? {}; } catch { lama = {}; }
  setTokenGmgn(token.id, JSON.stringify({
    ...lama,
    traderProfitCount: tt.jumlahProfit, traderHoldCount: tt.jumlahMasihHold, traderTotal: tt.traders.length, traderDidebuCount: tt.jumlahDidebu,
    traderKolCount: ringkas.nKol, traderKolDidebuCount: ringkas.nKolDidebu, traderKolBeliCount: ringkas.nKolBeli, traderKolDidebuWallets: ringkas.kolDidebu,
    traderSegarPada: now, traderSegarOleh: "runner-watch",
  }));
  return { dipanggil: true, ringkas, scam: alasanScamTransferIn(ringkas) };
}
