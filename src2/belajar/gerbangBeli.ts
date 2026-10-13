// 🚪 GERBANG BELI (13 Okt 2026, boss: "jalankan no 1" — satu pintu cek sebelum pembelian trader jadi kartu). Dulu cek tersebar per modul
// (Top Tier: saldo Solana & honeypot; Konfluensi: honeypot; Conviction: tidak ada) sehingga kasus Judge (transaksi spam), LUCIA/UNS
// (honeypot) dan trader rugi per chain harus ditambal satu-satu. Semua jalur kartu beli (Top Tier, Konfluensi Top Trader, Conviction)
// kini memanggil gerbangBeli():
//   1. trader diblokir di chain itu (uji.handleBlokirChain — rugi GMGN > $30K, picadura hanya BSC)       → TOLAK
//   2. Solana, sumber bukan alert copyfomo, saldo token SEMUA wallet trader = 0 (transaksi spam / bukan beli) → TOLAK
//   3. Robinhood: honeypot on-chain (≥ 3 beli, ≤ 1 alamat pernah jual)                                      → LOLOS bertanda 🚫, alarm HP diam
// Hasil di-cache 2 mnt per (chain, CA, handle). Gagal baca RPC = tidak menolak (data hilang ≠ bukti).
import { diblokirDiChain } from "./blokirChain.js";
import { cekHoneypotEvm, sisipHoneypot, type HasilHoneypot } from "./honeypotRh.js";

export interface CekBeli { chain: string; ca: string; handle?: string | null; wallets?: string[]; sumber?: string | null }
export interface HasilGerbang { lolos: boolean; alasan: string | null; honeypot: HasilHoneypot | null }
export interface DepsGerbang {
  saldoSolana?: (wallet: string, mint: string) => Promise<bigint | null>;
  honeypot?: (chain: string, ca: string) => Promise<HasilHoneypot | null>;
  diblokir?: (handle: string, chain: string) => boolean;
}

const cache = new Map<string, { pada: number; hasil: HasilGerbang }>();
const SUMBER_ALERT = new Set(["copyfomo", "alert", "kol_alert"]);

export async function gerbangBeli(c: CekBeli, now = Date.now(), deps: DepsGerbang = {}): Promise<HasilGerbang> {
  const kunci = `${c.chain}|${c.ca}|${(c.handle ?? "").toLowerCase()}|${c.sumber ?? ""}`;
  const lama = cache.get(kunci);
  if (lama && now - lama.pada < 120_000) return lama.hasil;
  const simpan = (h: HasilGerbang): HasilGerbang => { cache.set(kunci, { pada: now, hasil: h }); if (cache.size > 2000) cache.delete(cache.keys().next().value!); return h; };

  if (c.handle && (deps.diblokir ?? diblokirDiChain)(c.handle, c.chain)) return simpan({ lolos: false, alasan: "trader rugi di chain ini", honeypot: null });

  if (c.chain === "solana" && c.wallets?.length && !SUMBER_ALERT.has(c.sumber ?? "")) {
    const saldo = deps.saldoSolana ?? (await import("../dagang/solanaRpc.js")).saldoTokenSolana;
    const s = await Promise.all(c.wallets.map((w) => saldo(w, c.ca).catch(() => null)));
    if (s.every((x) => x === 0n)) return simpan({ lolos: false, alasan: "bukan beli on-chain", honeypot: null });
  }

  const hp = await (deps.honeypot ?? ((ch, ca) => cekHoneypotEvm(ch, ca, now)))(c.chain, c.ca).catch(() => null);
  return simpan({ lolos: true, alasan: null, honeypot: hp?.honeypot ? hp : null });
}

/** Teks kartu + baris 🚫 HONEYPOT? (bila ada) sesudah judul. */
export const tandaiKartu = (teks: string, g: HasilGerbang): string => sisipHoneypot(teks, g.honeypot);

export function _resetGerbangUntukUji(): void { cache.clear(); }
