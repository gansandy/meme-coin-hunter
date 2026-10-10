// STATUS PEMBELI per token untuk panel "Sinyal terbaru" (5 Okt 2026, boss: "kalau wallet yang di-track sudah keluar harusnya di baris
// itu ter-update … jadi ga perlu di klik lagi"). Sumber = alert copyfomo yang SUDAH tersimpan (kol_alert: beli + jual dengan porsi
// "bag sold N %"), dihitung sama seperti kartu 🔔 UPDATE (conviction.sisaBagKol). Tanpa panggilan jaringan; diukur di server:
// 150 CA = 22 ms. Wallet on-chain (bukan alert KOL) belum dihitung → token tanpa pembeli KOL = null (tidak diketahui, bukan "pegang").
import type Database from "better-sqlite3";
import { infoJualAlert, sisaBagKol } from "./conviction.js";

export interface StatusPembeli {
  /** pembeli KOL berbeda yang tercatat membeli token ini */
  n: number;
  /** sudah jual habis (sisa bag ≤ 2 %) */
  habis: number;
  /** sudah jual sebagian, atau jual dengan porsi tidak diketahui */
  sebagian: number;
  /** belum pernah jual */
  pegang: number;
  terakhirJualPada: number | null;
}

/** Status pembeli KOL per (chain, CA) untuk daftar kartu; kunci `${chain}|${ca}`. EVM dicocokkan tanpa beda huruf (indeks lower(ca)). */
export function statusPembeliCa(db: Database.Database, daftar: Array<{ chain: string | null; ca: string | null }>): Map<string, StatusPembeli> {
  const out = new Map<string, StatusPembeli>();
  let keluarOnchain: Record<string, number> = {};
  try { const r = db.prepare("SELECT value FROM kv WHERE key = 'keluar_onchain'").get() as { value: string } | undefined; if (r) keluarOnchain = JSON.parse(r.value); } catch { /* tabel kv opsional */ }
  const beliSol = db.prepare("SELECT DISTINCT handle FROM kol_alert WHERE ca = ? AND chain = ? AND arah IN ('beli','buy')");
  const jualSol = db.prepare("SELECT handle, pada, teks FROM kol_alert WHERE ca = ? AND chain = ? AND arah IN ('jual','sell')");
  const beliEvm = db.prepare("SELECT DISTINCT handle FROM kol_alert WHERE lower(ca) = ? AND chain = ? AND arah IN ('beli','buy')");
  const jualEvm = db.prepare("SELECT handle, pada, teks FROM kol_alert WHERE lower(ca) = ? AND chain = ? AND arah IN ('jual','sell')");
  for (const { chain, ca } of daftar) {
    if (!chain || !ca) continue;
    const kunci = `${chain}|${ca}`;
    if (out.has(kunci)) continue;
    const evm = chain !== "solana";
    const c = evm ? ca.toLowerCase() : ca;
    const pembeli = new Set((( evm ? beliEvm : beliSol).all(c, chain) as Array<{ handle: string }>).map((r) => r.handle.toLowerCase()));
    if (!pembeli.size) continue;
    const jual = (evm ? jualEvm : jualSol).all(c, chain) as Array<{ handle: string; pada: number; teks: string | null }>;
    const sisa = sisaBagKol(jual.map((r) => ({ handle: r.handle, pada: r.pada, porsi: infoJualAlert(r.teks).porsi })));
    let habis = 0, sebagian = 0, pegang = 0;
    for (const h of pembeli) {
      // 11 Okt 2026: saldo on-chain wallet terverifikasi = 0 (job status-onchain) → KELUAR walau copyfomo tak mengirim alert jual
      if (keluarOnchain[`${ca}|${h}`]) { habis++; continue; }
      if (!sisa.has(h)) pegang++;
      else { const s = sisa.get(h)!; if (s !== null && s <= 0.02) habis++; else sebagian++; }
    }
    out.set(kunci, { n: pembeli.size, habis, sebagian, pegang, terakhirJualPada: jual.length ? Math.max(...jual.map((r) => r.pada)) : null });
  }
  return out;
}
