// HEMAT KREDIT QUICKNODE (27 Sep 2026, boss: "ini bayar.. jadi jangan langsung dihabiskan.. dihemat saja seperlunya"; paket flat
// 80 jt kredit/bulan, sudah terpakai 6,1 jt saat dipasang). Dua alat:
//   hematUrut(urls) — RPC berbayar (host *.quiknode.pro) SELALU paling akhir untuk bacaan HTTP: gratis dulu, QuickNode hanya cadangan.
//   catatRpc(url, jenis) — hitung panggilan HTTP & notifikasi WebSocket ke QuickNode per chain; ringkasan ke log tiap jam dan total
//   harian di kv `quicknode_<YYYY-MM-DD WIB>` (dibaca evaluator harian). Perkiraan kredit = panggilan × KREDIT_PER (tarif umum 20).
import { kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "./logger.js";

export const KREDIT_PER = 20;
export const quicknode = (url: string): boolean => /\.quiknode\.pro\b/i.test(url);
/** FUNGSI MURNI: chain dari host QuickNode ("…​.bsc.quiknode.pro", "…​.robinhood-mainnet.quiknode.pro") → "bsc" / "robinhood". */
export function chainQuicknode(url: string): string {
  const m = url.match(/\.([a-z0-9]+?)(?:-mainnet)?\.quiknode\.pro/i);
  return m ? m[1]!.toLowerCase() : "lain";
}
/** FUNGSI MURNI: urutan hemat — URL gratis dulu (urutan asli dipertahankan), QuickNode paling akhir. */
export function hematUrut(urls: string[]): string[] { return [...urls.filter((u) => !quicknode(u)), ...urls.filter(quicknode)]; }

const jam = new Map<string, { http: number; ws: number }>();
let mulaiJam = Date.now();
const tglWib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

export function catatRpc(url: string, jenis: "http" | "ws", n = 1): void {
  if (!quicknode(url)) return;
  const c = chainQuicknode(url);
  const e = jam.get(c) ?? { http: 0, ws: 0 };
  e[jenis] += n;
  jam.set(c, e);
  if (Date.now() - mulaiJam >= 3_600_000) tutupJam();
}

function tutupJam(): void {
  const now = Date.now();
  const menit = Math.max(1, Math.round((now - mulaiJam) / 60_000));
  const k = `quicknode_${tglWib(now)}`;
  const hari = kvGetJson<Record<string, { http: number; ws: number }>>(k, {});
  let total = 0;
  const bagian: string[] = [];
  for (const [c, e] of jam) {
    const h = hari[c] ?? { http: 0, ws: 0 };
    h.http += e.http; h.ws += e.ws; hari[c] = h;
    total += e.http + e.ws;
    bagian.push(`${c} http ${e.http} ws ${e.ws}`);
  }
  kvSetJson(k, hari);
  if (bagian.length) logger.info(`QuickNode ${menit} mnt: ${bagian.join(" · ")} ≈ ${(total * KREDIT_PER).toLocaleString("en-US")} kredit (≈ ${Math.round((total * KREDIT_PER * 30 * 24 * 60) / menit / 1e6)} jt/bulan bila laju sama)`);
  jam.clear();
  mulaiJam = now;
}
