import type Database from "better-sqlite3";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { puncakSetelah } from "./walletMemori.js";

// ============================================================================================================
// VALIDASI TRADER INTI (rencana cari-runner §6, 10 Sep 2026). DB saja; F4 & trader_inti TIDAK diubah — hanya memberi tahu.
// Tiap jam (job "trader-validasi"): per handle di kol_alert 30 hari terakhir, BELI PERTAMA per (handle, ca) → puncak harga
// 24 jam setelahnya (puncakSetelah: token_snapshots ∪ mikro_token ∪ rh_tape ∪ kol_alert ∪ kol_fomo_events) → lari = puncak /
// harga alert. hit_tp1 = lari ≥ 1,43× (TP1 F4 +43 %), hit_runner = lari ≥ 3×. Jendela 7 hari dibandingkan baseline 30 hari →
// tabel trader_validasi (satu baris per handle, huruf kecil). Peringatan notify() maks 1×/hari/handle (kv tv_peringatan_<handle>)
// bila handle ∈ kv trader_inti, n_dinilai 7 hari ≥ 5, dan hit_tp1 7h < 0,5 × baseline 30h ATAU < 0,25.
// Fungsi nilaiValidasi() MURNI (dipakai alat/uji-validasi-trader.ts dengan data sintetis).
// ============================================================================================================

export interface ParamValidasi { tp1Kali: number; runnerKali: number; jendelaJam: number; jendelaHari: number; baselineHari: number; minDinilai: number; rasioTurun: number; hitMinimum: number }
export const PARAM_VALIDASI_DEFAULT: ParamValidasi = { tp1Kali: 1.43, runnerKali: 3, jendelaJam: 24, jendelaHari: 7, baselineHari: 30, minDinilai: 5, rasioTurun: 0.5, hitMinimum: 0.25 };

export interface BeliPertama { handle: string; chain: string | null; ca: string; pada: number; harga: number | null; lari: number | null }
export interface HasilValidasi {
  handle: string; jendelaHari: number;
  nBeli: number; nDinilai: number; nTp1: number; nRunner: number;
  hitTp1: number | null; hitRunner: number | null; lariMedian: number | null;
  nDinilai30: number; baseline30HitTp1: number | null;
  peringatan: boolean; alasan: string | null;
}

function median(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * KELAS TRADER (2 Okt 2026, boss: "2 trader hebat atau 2 trader bodoh sama2 beli ya bukan conviction"). FUNGSI MURNI.
 * 30 hari, beli pertama per token dinilai di harga alert: A = ≥ 30 % jadi runner (≥ 3× dalam 24 j) dengan ≥ 10 token dinilai;
 * B = ≥ 20 % dengan ≥ 8. Sisanya tanpa kelas. Hitung ulang harian (job trader-kelas) → trader memburuk turun sendiri.
 */
export const AMBANG_KELAS = { aRunner: 0.30, aMinN: 10, bRunner: 0.20, bMinN: 8 };
export interface KelasTrader { kelas: "A" | "B"; hitRunner: number; hitTp1: number | null; n: number }
export function kelaskanTrader(hasil30: HasilValidasi[], a = AMBANG_KELAS): Record<string, KelasTrader> {
  const out: Record<string, KelasTrader> = {};
  for (const h of hasil30) {
    const r = h.hitRunner ?? 0;
    const kelas = r >= a.aRunner && h.nDinilai >= a.aMinN ? "A" : r >= a.bRunner && h.nDinilai >= a.bMinN ? "B" : null;
    if (kelas) out[h.handle.toLowerCase()] = { kelas, hitRunner: +r.toFixed(3), hitTp1: h.hitTp1 === null ? null : +h.hitTp1.toFixed(3), n: h.nDinilai };
  }
  return out;
}
/** Job `trader-kelas` (tiap 6 jam): kv trader_kelas. */
export function hitungKelasTrader(db: Database.Database = getDb(), now = Date.now()): Record<string, KelasTrader> {
  const p: ParamValidasi = { ...PARAM_VALIDASI_DEFAULT, jendelaHari: 30, baselineHari: 30 };
  const kelas = kelaskanTrader(nilaiValidasi(kumpulkanBeliPertama(db, now, p), now, new Set(), p));
  kvSetJson("trader_kelas", kelas);
  const nA = Object.values(kelas).filter((k) => k.kelas === "A").length;
  logger.info({ a: nA, b: Object.keys(kelas).length - nA }, "trader-kelas: kelas A/B 30 hari diperbarui");
  return kelas;
}

/** Murni: beli pertama (sudah berisi lari) → hasil per handle. inti = handle huruf kecil yang berhak diperingatkan. */
export function nilaiValidasi(beli: BeliPertama[], now: number, inti: Set<string>, p: ParamValidasi = PARAM_VALIDASI_DEFAULT): HasilValidasi[] {
  const per = new Map<string, BeliPertama[]>();
  for (const b of beli) { const h = b.handle.toLowerCase(); const arr = per.get(h) ?? []; arr.push(b); per.set(h, arr); }
  const sejak7 = now - p.jendelaHari * 86_400_000, sejak30 = now - p.baselineHari * 86_400_000;
  const out: HasilValidasi[] = [];
  for (const [handle, rows] of per) {
    const r30 = rows.filter((b) => b.pada >= sejak30);
    const r7 = r30.filter((b) => b.pada >= sejak7);
    const d30 = r30.filter((b) => b.lari !== null), d7 = r7.filter((b) => b.lari !== null);
    const nTp1 = d7.filter((b) => b.lari! >= p.tp1Kali).length, nRunner = d7.filter((b) => b.lari! >= p.runnerKali).length;
    const hitTp1 = d7.length ? nTp1 / d7.length : null;
    const base = d30.length ? d30.filter((b) => b.lari! >= p.tp1Kali).length / d30.length : null;
    let peringatan = false, alasan: string | null = null;
    if (inti.has(handle) && d7.length >= p.minDinilai && hitTp1 !== null) {
      if (hitTp1 < p.hitMinimum) { peringatan = true; alasan = `hit TP1 7 hari ${(hitTp1 * 100).toFixed(0)}% < ${(p.hitMinimum * 100).toFixed(0)}%`; }
      else if (base !== null && base > 0 && hitTp1 < p.rasioTurun * base) { peringatan = true; alasan = `hit TP1 7 hari ${(hitTp1 * 100).toFixed(0)}% < ${(p.rasioTurun * 100).toFixed(0)}% × baseline 30 hari ${(base * 100).toFixed(0)}%`; }
    }
    out.push({ handle, jendelaHari: p.jendelaHari, nBeli: r7.length, nDinilai: d7.length, nTp1, nRunner, hitTp1, hitRunner: d7.length ? nRunner / d7.length : null, lariMedian: median(d7.map((b) => b.lari!)), nDinilai30: d30.length, baseline30HitTp1: base, peringatan, alasan });
  }
  return out.sort((a, b) => (b.hitTp1 ?? -1) - (a.hitTp1 ?? -1));
}

/** Beli pertama per (handle, ca) dari kol_alert ≤ baselineHari, dengan lari 24 jam bila jendelanya sudah genap. */
export function kumpulkanBeliPertama(db: Database.Database, now: number, p: ParamValidasi = PARAM_VALIDASI_DEFAULT): BeliPertama[] {
  const sejak = now - p.baselineHari * 86_400_000;
  const rows = db.prepare(
    `SELECT a.handle, a.chain, a.ca, a.pada, a.harga FROM kol_alert a
     WHERE a.arah = 'beli' AND a.ca IS NOT NULL AND a.pada >= ?
       AND NOT EXISTS (SELECT 1 FROM kol_alert b WHERE lower(b.handle) = lower(a.handle) AND lower(b.ca) = lower(a.ca) AND b.arah = 'beli' AND (b.pada < a.pada OR (b.pada = a.pada AND b.id < a.id)))
     ORDER BY a.pada`,
  ).all(sejak) as Array<{ handle: string; chain: string | null; ca: string; pada: number; harga: number | null }>;
  const tokenId = new Map<string, number | null>();
  const cari = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const cachePuncak = new Map<string, number | null>();
  const jendelaMs = p.jendelaJam * 3_600_000;
  return rows.map((r) => {
    let lari: number | null = null;
    if (r.harga && r.harga > 0 && now >= r.pada + jendelaMs && r.chain) {
      const kt = `${r.chain}|${r.ca.toLowerCase()}`;
      if (!tokenId.has(kt)) tokenId.set(kt, (cari.get(r.chain, r.ca) as { id: number } | undefined)?.id ?? null);
      const kp = `${kt}|${Math.floor(r.pada / 60_000)}`;
      if (!cachePuncak.has(kp)) cachePuncak.set(kp, puncakSetelah(db, r.chain, r.ca, tokenId.get(kt) ?? null, r.pada, p.jendelaJam).puncak);
      const puncak = cachePuncak.get(kp) ?? null;
      lari = puncak !== null ? puncak / r.harga : null;
    }
    return { handle: r.handle, chain: r.chain, ca: r.ca, pada: r.pada, harga: r.harga, lari };
  });
}

export function simpanValidasi(db: Database.Database, hasil: HasilValidasi[], now: number): void {
  const st = db.prepare(
    `INSERT INTO trader_validasi (handle, jendela_hari, n_beli, n_dinilai, n_tp1, n_runner, hit_tp1, hit_runner, lari_median, baseline30_hit_tp1, peringatan, diperbarui)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(handle) DO UPDATE SET jendela_hari = excluded.jendela_hari, n_beli = excluded.n_beli, n_dinilai = excluded.n_dinilai, n_tp1 = excluded.n_tp1, n_runner = excluded.n_runner,
       hit_tp1 = excluded.hit_tp1, hit_runner = excluded.hit_runner, lari_median = excluded.lari_median, baseline30_hit_tp1 = excluded.baseline30_hit_tp1, peringatan = excluded.peringatan, diperbarui = excluded.diperbarui`,
  );
  const tx = db.transaction(() => { for (const h of hasil) st.run(h.handle, h.jendelaHari, h.nBeli, h.nDinilai, h.nTp1, h.nRunner, h.hitTp1, h.hitRunner, h.lariMedian, h.baseline30HitTp1, h.peringatan ? 1 : 0, now); });
  tx();
}

/** Jalankan validasi pada DB tertentu (tanpa notify) — dipakai tick & alat. */
export function jalankanValidasi(db: Database.Database, now = Date.now(), inti?: Set<string>, p: ParamValidasi = PARAM_VALIDASI_DEFAULT): HasilValidasi[] {
  const intiSet = inti ?? new Set(((db.prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string } | undefined)?.value ? (JSON.parse((db.prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string }).value) as string[]) : []).map((h) => h.toLowerCase()));
  const hasil = nilaiValidasi(kumpulkanBeliPertama(db, now, p), now, intiSet, p);
  simpanValidasi(db, hasil, now);
  return hasil;
}

export interface TraderValidasiRow { handle: string; jendela_hari: number; n_beli: number; n_dinilai: number; n_tp1: number; n_runner: number; hit_tp1: number | null; hit_runner: number | null; lari_median: number | null; baseline30_hit_tp1: number | null; peringatan: number; diperbarui: number }

/** Baris "hit 7h/30h" per handle (huruf kecil) untuk /trader. */
export function ringkasHitTrader(handles: string[], db: Database.Database = getDb()): Map<string, string> {
  const out = new Map<string, string>();
  if (!handles.length) return out;
  try {
    const unik = [...new Set(handles.map((h) => h.toLowerCase()))];
    const rows = db.prepare(`SELECT * FROM trader_validasi WHERE handle IN (${unik.map(() => "?").join(",")})`).all(...unik) as TraderValidasiRow[];
    for (const r of rows) {
      const h7 = r.hit_tp1 === null ? "?" : `${(r.hit_tp1 * 100).toFixed(0)}%`;
      const h30 = r.baseline30_hit_tp1 === null ? "?" : `${(r.baseline30_hit_tp1 * 100).toFixed(0)}%`;
      out.set(r.handle, `hit TP1 7h ${r.n_tp1}/${r.n_dinilai} (${h7}) vs 30h ${h30}${r.n_runner ? `, runner ${r.n_runner}` : ""}${r.peringatan ? " ⚠" : ""}`);
    }
  } catch { /* tabel belum ada */ }
  return out;
}

/** Job bot (index.ts "trader-validasi", tiap walletMemori.validasiTraderJam jam). */
export async function validasiTraderTick(): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const hasil = jalankanValidasi(db, now, inti);
  let nPeringatan = 0;
  for (const h of hasil) {
    if (!h.peringatan) continue;
    const key = `tv_peringatan_${h.handle}`;
    const terakhir = Number((db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? 0);
    if (now - terakhir < 86_400_000) continue;
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(now));
    nPeringatan++;
    notify(`⚠️ Validasi trader inti: ${h.handle} — ${h.alasan} (7 hari: ${h.nTp1}/${h.nDinilai} TP1, ${h.nRunner} runner, lari median ${h.lariMedian?.toFixed(2) ?? "?"}×; 30 hari: ${h.nDinilai30} dinilai). trader_inti TIDAK diubah otomatis — periksa /trader.`);
  }
  logger.info({ handle: hasil.length, peringatan: hasil.filter((h) => h.peringatan).length, dikirim: nPeringatan }, "trader-validasi selesai");
}
