// STATUS PEMBELI ON-CHAIN (11 Okt 2026, boss: "ini kamu salah lho.. buyer sudah keluar"). Kartu SWITCHED: jotagezin ★ beli 05.30.49,
// jual SEMUA 05.52.19 di chain — copyfomo TIDAK mengirim alert jual, jadi status kartu (hanya dari alert) tetap "masih pegang".
// Job `status-onchain` (60 dtk): untuk tiap (token Solana, handle) yang membeli dalam 24 jam dan BELUM tercatat keluar, cek saldo
// token di wallet Solana TERVERIFIKASI handle itu (fomo_wallet: fomoscan / kartu copyfomo / gmgn_x / onchain). Semua wallet saldo 0
// sesudah beli → kv `keluar_onchain` [`${ca}|${handle}`] = waktu cek. statusPembeli.ts membaca kv ini: handle itu = KELUAR.
// Hemat RPC: maks 40 pasangan per tick, tiap pasangan dicek ulang tiap ≥ 2 mnt; pasangan > 24 jam dibuang.
import type Database from "better-sqlite3";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";

const JAM = 3_600_000;
const BUKTI_SAH = /"verifikasi":"(fomoscan|copyfomo_kartu|gmgn_x|onchain)"/;
export const KV_KELUAR = "keluar_onchain";

/** Peta `${ca}|${handle huruf kecil}` → ms terdeteksi keluar (dibaca statusPembeli). */
export function bacaKeluarOnchain(): Record<string, number> { return kvGetJson<Record<string, number>>(KV_KELUAR, {}); }

/** Wallet Solana terverifikasi per handle (huruf kecil). */
export function walletSahSolana(db: Database.Database): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of db.prepare("SELECT handle, wallet, bukti FROM fomo_wallet WHERE chain = 'solana'").all() as Array<{ handle: string; wallet: string; bukti: string | null }>) {
    if (!BUKTI_SAH.test(r.bukti ?? "")) continue;
    const h = r.handle.toLowerCase(), a = out.get(h) ?? [];
    if (!a.includes(r.wallet)) a.push(r.wallet);
    out.set(h, a);
  }
  return out;
}

export async function statusOnchainTick(now = Date.now(), db: Database.Database = getDb(), saldo?: (w: string, mint: string) => Promise<bigint | null>): Promise<{ dicek: number; keluar: number }> {
  const ambil = saldo ?? (await import("../dagang/solanaRpc.js")).saldoTokenSolana;
  const keluar = bacaKeluarOnchain();
  for (const [k, t] of Object.entries(keluar)) if (now - t > 48 * JAM) delete keluar[k];
  const cekTerakhir = kvGetJson<Record<string, number>>("keluar_onchain_cek", {});
  for (const [k, t] of Object.entries(cekTerakhir)) if (now - t > 26 * JAM) delete cekTerakhir[k];
  const wallets = walletSahSolana(db);
  const pasangan = db.prepare("SELECT ca, handle, MAX(pada) pada FROM kol_alert WHERE chain = 'solana' AND arah IN ('beli','buy') AND pada > ? GROUP BY ca, lower(handle) ORDER BY MAX(pada) DESC")
    .all(now - 24 * JAM) as Array<{ ca: string; handle: string; pada: number }>;
  let dicek = 0, nKeluar = 0;
  for (const p of pasangan) {
    if (dicek >= 40) break;
    const h = p.handle.toLowerCase(), kunci = `${p.ca}|${h}`;
    const ws = wallets.get(h);
    if (!ws?.length || keluar[kunci] || now - (cekTerakhir[kunci] ?? 0) < 2 * 60_000 || now - p.pada < 30_000) continue;
    dicek++; cekTerakhir[kunci] = now;
    let total = 0n, tahu = true;
    for (const w of ws) { const s = await ambil(w, p.ca); if (s === null) { tahu = false; break; } total += s; }
    if (tahu && total === 0n) { keluar[kunci] = now; nKeluar++; }
  }
  kvSetJson(KV_KELUAR, keluar);
  kvSetJson("keluar_onchain_cek", cekTerakhir);
  if (nKeluar) logger.info({ dicek, keluar: nKeluar }, "status on-chain: pembeli keluar terdeteksi");
  return { dicek, keluar: nKeluar };
}
