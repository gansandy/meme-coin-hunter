// GERBANG UNTUNG NYATA DOMPET (2 Okt 2026, boss: "kacau berarti semua penilaianmu ini … makanya ngaco ga bisa profit").
// dompet_skor menilai "membeli token yang lalu naik" — itu bukan untung. Cek GMGN 30 hari pada 2 Okt: dari 10 dompet ALPHA teratas
// hanya CNudZY… yang untung besar (+64 % modal); corleonefnf −35 %, spidercrypto0x −$73 rb, midtermdevv −$130 rb.
// Aturan: dompet ALPHA/INSIDER/pembeli-dasar dipakai sinyal & jalur cepat HANYA bila untung terealisasi 30 hari > 0 DAN ≥ 15 %
// modal. Belum dicek = TIDAK dipercaya (bukan lolos). Dicek ulang tiap 7 hari oleh job `dompet-pnl`.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { logger } from "../util/logger.js";

export const GERBANG_PNL = {
  rasioMin: 0.15,          // untung terealisasi 30 hari ÷ modal 30 hari
  segarMs: 7 * 86_400_000, // cek ulang tiap 7 hari
  gagalUlangMs: 86_400_000, // GMGN kosong → coba lagi besok
  perTick: 8,              // dompet per tick (job tiap 5 mnt → ±96/jam)
  jedaMs: 1_500,
  // 2 Okt: jual 30 hari > 2,5× modal 30 hari = untung API menggelembung (jual token lama / transfer masuk tanpa modal) → tidak dipercaya
  jualMaksKaliModal: 2.5,
};

export interface BarisPnl { pnl30_usd: number | null; modal_usd: number | null; rasio: number | null; jual_usd?: number | null }

/** FUNGSI MURNI: baris dompet_pnl → lolos gerbang? Tanpa baris / tanpa angka = TIDAK lolos. */
export function nilaiLolos(r: BarisPnl | undefined | null, rasioMin = GERBANG_PNL.rasioMin): boolean {
  if (!r || r.pnl30_usd === null || r.pnl30_usd <= 0) return false;
  if (r.jual_usd == null || !r.modal_usd || r.jual_usd > r.modal_usd * GERBANG_PNL.jualMaksKaliModal) return false;
  const rasio = r.rasio ?? (r.modal_usd && r.modal_usd > 0 ? r.pnl30_usd / r.modal_usd : null);
  return rasio !== null && rasio >= rasioMin;
}

/** Dompet lolos gerbang untung nyata? (lookup PK) */
export function lolosPnl(chain: string, wallet: string, db: Database.Database = getDb()): boolean {
  try {
    const r = db.prepare("SELECT pnl30_usd, modal_usd, rasio, jual_usd FROM dompet_pnl WHERE chain = ? AND wallet = ?").get(chain, wallet) as BarisPnl | undefined;
    return nilaiLolos(r);
  } catch { return false; }
}

/** Kandidat yang perlu dicek: ALPHA/INSIDER + pembeli-dasar berulang, belum dicek atau basi.
 *  `tambahan` (3 Okt 2026, B9 data saja): anggota roster wallet bagus (walletBagus.ts) supaya kolom "PnL 30h" di Cek CA / tab Wallet
 *  terisi. Diletakkan SESUDAH ALPHA/INSIDER; laju job tetap (perTick per 5 mnt), ±300 wallet selesai ±3 jam. */
export function antreCekPnl(nowMs: number, db: Database.Database = getDb(), tambahan: Array<{ chain: string; wallet: string }> = []): Array<{ chain: string; wallet: string }> {
  const want = new Map<string, { chain: string; wallet: string }>();
  for (const r of db.prepare("SELECT chain, wallet FROM dompet_skor WHERE kelas IN ('INSIDER','ALPHA') ORDER BY (kelas = 'INSIDER') DESC, skor DESC").all() as Array<{ chain: string; wallet: string }>)
    want.set(`${r.chain}|${r.wallet}`, r);
  for (const r of db.prepare(`SELECT chain, wallet FROM pump_pembeli WHERE peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya,0) = 0 AND buy_usd > 0
      GROUP BY chain, wallet HAVING count(DISTINCT ca) >= 2`).all() as Array<{ chain: string; wallet: string }>)
    want.set(`${r.chain}|${r.wallet}`, r);
  for (const r of tambahan) if (!want.has(`${r.chain}|${r.wallet}`)) want.set(`${r.chain}|${r.wallet}`, r);
  const cek = db.prepare("SELECT dicek_pada, gagal, jual_usd FROM dompet_pnl WHERE chain = ? AND wallet = ?");
  const out: Array<{ chain: string; wallet: string; t: number }> = [];
  for (const w of want.values()) {
    const c = cek.get(w.chain, w.wallet) as { dicek_pada: number; gagal: string | null; jual_usd: number | null } | undefined;
    const umur = c && (c.gagal || c.jual_usd !== null) ? nowMs - c.dicek_pada : Infinity; // baris lama tanpa jual_usd = cek ulang
    if (umur >= (c?.gagal ? GERBANG_PNL.gagalUlangMs : GERBANG_PNL.segarMs)) out.push({ ...w, t: c?.dicek_pada ?? 0 });
  }
  return out.sort((a, b) => a.t - b.t); // belum pernah dicek dulu
}

/** Job `dompet-pnl` (tiap 5 mnt): ambil wallet_stats 30 hari GMGN untuk ≤ perTick dompet. */
export async function dompetPnlTick(signal?: AbortSignal): Promise<{ dicek: number; lolos: number; antre: number }> {
  const db = getDb();
  const nowMs = Date.now();
  // 3 Okt 2026 (B9): roster wallet bagus ikut diantrekan (impor dinamis — walletBagus.ts mengimpor nilaiLolos dari berkas ini)
  let tambahan: Array<{ chain: string; wallet: string }> = [];
  try {
    const { daftarWalletBagus } = await import("./walletBagus.js");
    const { kunciCa } = await import("../pipa/identitas.js");
    tambahan = [...daftarWalletBagus(undefined, db).values()].map((a) => ({ chain: a.chain, wallet: kunciCa(a.chain, a.wallet) }));
  } catch (err) { logger.debug(`dompet-pnl: roster wallet bagus tak terbaca — ${String(err).slice(0, 80)}`); }
  const antre = antreCekPnl(nowMs, db, tambahan);
  const { fetchWalletStats } = await import("../collectors/gmgnOpen.js");
  const up = db.prepare(`INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(chain, wallet) DO UPDATE SET pnl30_usd = excluded.pnl30_usd, modal_usd = excluded.modal_usd, rasio = excluded.rasio,
      winrate = excluded.winrate, gagal = excluded.gagal, dicek_pada = excluded.dicek_pada, jual_usd = excluded.jual_usd`);
  let dicek = 0, lolos = 0;
  for (const w of antre.slice(0, GERBANG_PNL.perTick)) {
    if (signal?.aborted) break;
    try {
      const s = await fetchWalletStats(w.chain as Chain, w.wallet);
      if (!s || s.realizedProfitUsd === null) up.run(w.chain, w.wallet, null, null, null, null, "kosong", Date.now(), null);
      else {
        up.run(w.chain, w.wallet, s.realizedProfitUsd, s.boughtCostUsd, s.realizedPnlRatio, s.winratePct, null, Date.now(), s.soldIncomeUsd);
        if (nilaiLolos({ pnl30_usd: s.realizedProfitUsd, modal_usd: s.boughtCostUsd, rasio: s.realizedPnlRatio, jual_usd: s.soldIncomeUsd })) lolos++;
      }
      dicek++;
    } catch (err) { logger.debug(`dompet-pnl: ${w.chain} ${w.wallet} gagal — ${String(err).slice(0, 80)}`); }
    await new Promise((r) => setTimeout(r, GERBANG_PNL.jedaMs));
  }
  if (dicek) logger.info({ dicek, lolos, antre: antre.length - dicek }, "dompet-pnl: untung nyata 30 hari GMGN");
  return { dicek, lolos, antre: antre.length - dicek };
}
