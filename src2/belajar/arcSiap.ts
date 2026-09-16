// ARC SIAP LIVE (rencana Arc 15 Sep 2026). Tiap 30 mnt: (1) uji quote GMGN $1 USDC → token Arc paling likuid (baca saja, bukan swap),
// (2) statistik paper F4A tutup. Bila keduanya lolos → kartu "ARC SIAP LIVE" (maks 1×/12 jam). Tidak pernah menyalakan live sendiri:
// jalur eksekusi Arc (USDC native 18 desimal vs ERC-20 6 desimal, saldo, rekonsiliasi) harus diuji dulu dengan satu beli kecil.
import { getConfig } from "../config.js";
import { permintaanTandaTangan } from "../dagang/gmgnTrade.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { notifyArc } from "../events.js";
import { logger } from "../util/logger.js";

export const USDC_ARC_ERC20 = "0x3600000000000000000000000000000000000000";

export interface StatusArc { pada: number; quote: { ok: boolean; pesan: string; input: string | null }; paper: { n: number; menang: number; pnl8: number }; siap: boolean }

/** Statistik paper F4A (inti) tutup, PnL dinormalkan ke posisi $8. */
export function statPaperArc(): { n: number; menang: number; pnl8: number } {
  const rows = getDb().prepare(`SELECT p.id, p.realized_pnl_usd, p.invested_usd FROM positions p JOIN tokens t ON t.id = p.token_id
    WHERE t.chain = 'arc' AND p.status != 'OPEN' AND p.invested_usd > 0`).all() as Array<{ id: number; realized_pnl_usd: number; invested_usd: number }>;
  // Semua varian paper Arc yang memakai exit v2 RH: F4A (alert copyfomo), RA (radar runner), AW (wallet terpantau beli) — 16 Sep 2026
  const arc = rows.filter((r) => ["F4A", "RA", "AW"].includes(kvGet(`varian_posisi_${r.id}`) ?? ""));
  return { n: arc.length, menang: arc.filter((r) => r.realized_pnl_usd > 0).length, pnl8: arc.reduce((s, r) => s + (r.realized_pnl_usd / r.invested_usd) * 8, 0) };
}

async function ujiQuoteArc(): Promise<{ ok: boolean; pesan: string; input: string | null }> {
  const w = getConfig().gmgnTrade.walletEvm;
  if (!w) return { ok: false, pesan: "walletEvm kosong", input: null };
  // Token Arc terlikuid di DB; sebelum ada alert Arc pakai CRCL (volume 24 jam tertinggi di GeckoTerminal Arc, 15 Sep 2026)
  const t = (getDb().prepare("SELECT address FROM tokens WHERE chain = 'arc' AND price_usd > 0 ORDER BY liquidity_usd DESC LIMIT 1").get() as { address: string } | undefined)
    ?? { address: "0x2ba0f44bdfc17fba30eda9cdbecb908ca45b043b" };
  // Dua bentuk USDC: ERC-20 6 desimal lebih dulu (disarankan playbook Uniswap), lalu native 0x0 18 desimal
  for (const [input, jumlah] of [[USDC_ARC_ERC20, "1000000"], ["0x0000000000000000000000000000000000000000", "1000000000000000000"]] as const) {
    const r = await permintaanTandaTangan("GET", "/v1/trade/quote", { chain: "arc", from_address: w, input_token: input, output_token: t.address, input_amount: jumlah, slippage: 20 }, null);
    if (r.ok) return { ok: true, pesan: "quote OK", input };
    await new Promise((s) => setTimeout(s, 1500));
    if (input === "0x0000000000000000000000000000000000000000") return { ok: false, pesan: `HTTP ${r.http} ${String(r.raw ?? r.msg).replace(/\s+/g, " ").slice(0, 120)}`, input: null };
  }
  return { ok: false, pesan: "tidak ada jawaban", input: null };
}

let jalan = false;
export async function arcSiapTick(): Promise<void> {
  const c = getConfig().arcSiap;
  if (!c.aktif || jalan) return;
  jalan = true;
  try {
    const quote = await ujiQuoteArc();
    const paper = statPaperArc();
    const siap = quote.ok && paper.n >= c.minTutup && paper.pnl8 > 0 && paper.menang / Math.max(1, paper.n) >= c.minMenang;
    const status: StatusArc = { pada: Date.now(), quote, paper, siap };
    kvSetJson("arc_status", status);
    logger.info(`arc-siap: quote ${quote.ok ? "OK" : "gagal (" + quote.pesan + ")"}, paper F4A ${paper.n} tutup, menang ${paper.menang}, per $8 ${paper.pnl8.toFixed(2)} → ${siap ? "SIAP" : "belum"}`);
    if (siap && Date.now() - Number(kvGet("arc_siap_notif") ?? 0) > 12 * 3600e3) {
      kvSet("arc_siap_notif", String(Date.now()));
      notifyArc(`🟦 ARC SIAP LIVE: quote GMGN Arc berhasil (input ${quote.input === USDC_ARC_ERC20 ? "USDC ERC-20" : "USDC native"}), paper F4A ${paper.n} posisi tutup, menang ${paper.menang}, per $8 +$${paper.pnl8.toFixed(2)}. Langkah berikut: uji satu beli kecil lalu nyalakan live Arc.`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-siap gagal");
  } finally {
    jalan = false;
  }
}
