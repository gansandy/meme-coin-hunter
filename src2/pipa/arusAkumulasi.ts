// PIPA ARUS-2 — AKUMULATOR ARUS sejak LOLOS T1 (20 Sep 2026). Perintah pemilik: "kenapa banyak yang tidak terukur? harus terukur".
//
// MASALAH: arus pool (GeckoTerminal, 300 trade terakhir) baru ditarik saat token dievaluasi T4, tiap 5 menit. Token ramai: 300 trade
// = 2–6 menit < jarak antar-panggilan → tiap panggilan PUTUS, jendela tidak pernah tumbuh, bin 5 m/15 m tidak pernah terliput →
// komponen wajib `buySellFlow` selamanya ❔. Token baru masuk T4: histori nol (WARMING_UP) padahal token sudah di corong 10–40 menit.
// PERBAIKAN (ketersediaan data, BUKAN rumus): job 60 dtk ini menarik trade pool tiap token pipa AKTIF (lolos T1 → T2/T3/T3D/PLAN/T4/
// SIAP) dengan jadwal ADAPTIF — jatuh tempo = ½ rentang waktu 300 trade terakhir (dijepit `segarMinDetik`..`segarMenit`), supaya panggilan
// berikutnya MENYAMBUNG. Dedup tx di `pipa_trade` (kunci unik), cakupan jujur di `pipa_trade_liput` (+ arsip `pipa_trade_segmen`).
// BEBAN (server 1 core; Gecko dipakai bersama, token-bucket host ≈ 15 req/mnt): ≤ `maksToken` (12) token aktif, ≤ `maksPanggilanPerTick`
// (4) panggilan per tick, DAN tetap di bawah rem modul `remGecko` (8 req/mnt, dipakai bersama evaluasi T4/RS). Rem penuh = lewati, bukan
// menunggu. PRIORITAS: token ber-rencana (PLAN/T4/SIAP) yang MC-nya paling dekat ke entry skenario T3 → T3D/T3 → T2; lalu yang paling telat.
// Token SANGAT ramai (300 trade < 2 menit) tidak bisa dibuat bersambung dengan anggaran ini — tetap PUTUS dan tercatat jujur.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { JARINGAN_GECKO, jatuhTempoSegar, poolUtama, remGecko, segarkanArus, type AmbilTrade, type RemPerMenit } from "./arusPenuh.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

/** Status "aktif" = sudah LOLOS T1 dan belum selesai/EXPIRED. Kelas prioritas: 0 ber-rencana · 1 menuju rencana · 2 baru lolos T1. */
export const STATUS_ARUS_AKTIF: Record<string, 0 | 1 | 2> = {
  PLAN: 0, T4_ANTRE: 0, T4_JALAN: 0, SIAP: 0,
  T3D_ANTRE: 1, T3D_JALAN: 1, T3_ANTRE: 1, T3_JALAN: 1,
  T2_ANTRE: 2, T2_JALAN: 2,
};

export interface OpsiArusAkumulasi { chains: string[]; maksToken: number; maksPanggilanPerTick: number; segarMenit: number; segarMinDetik: number; siapJam: number }
export const OPSI_ARUS_BAKU: OpsiArusAkumulasi = { chains: ["solana", "bsc", "base"], maksToken: 12, maksPanggilanPerTick: 4, segarMenit: 4, segarMinDetik: 60, siapJam: 24 };

export interface TokenArusAktif { id: number; chain: string; ca: string; tokenId: number; status: string; kelas: 0 | 1 | 2; jarakEntry: number | null; pool: string | null }
export interface RingkasArus { kandidat: number; aktif: number; jatuhTempo: number; dipanggil: number; baru: number; putus: number; ditolak: number; tanpaPool: number; remPenuh: boolean }

/** Jarak relatif MC kini ke entry skenario T3 terdekat yang diambil (0 = tepat di entry). null = tidak ada rencana / MC tidak terbaca. */
export function jarakKeEntry(mc: number | null, entries: ReadonlyArray<number>): number | null {
  const e = entries.filter((x) => Number.isFinite(x) && x > 0);
  if (mc === null || !(mc > 0) || !e.length) return null;
  return Math.min(...e.map((x) => Math.abs(mc / x - 1)));
}

/** Token pipa aktif, URUT PRIORITAS, dipotong `maksToken`. Hanya DB (indeks status pipa_token), tanpa jaringan. */
export function tokenArusAktif(db: Database.Database, now: number, o: OpsiArusAkumulasi): { kandidat: number; token: TokenArusAktif[] } {
  const chains = o.chains.filter((c) => !!JARINGAN_GECKO[c]);
  const st = Object.keys(STATUS_ARUS_AKTIF);
  if (!chains.length || !adaTabel(db, "pipa_token")) return { kandidat: 0, token: [] };
  const rows = aman(() => db.prepare(
    `SELECT id, chain, ca, token_id, status, diperbarui_pada FROM pipa_token WHERE status IN (${st.map(() => "?").join(",")}) AND chain IN (${chains.map(() => "?").join(",")}) AND token_id IS NOT NULL ORDER BY diperbarui_pada DESC LIMIT 80`,
  ).all(...st, ...chains) as Array<{ id: number; chain: string; ca: string; token_id: number; status: string; diperbarui_pada: number }>, []);
  const out: TokenArusAktif[] = [];
  for (const r of rows) {
    if (r.status === "SIAP" && now - r.diperbarui_pada > o.siapJam * 3600e3) continue;      // SIAP lama = sudah selesai (posisi PA dipantau RS sendiri)
    const kelas = STATUS_ARUS_AKTIF[r.status]!;
    let jarak: number | null = null;
    if (kelas === 0) {
      const n3 = aman(() => JSON.parse((db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T3' ORDER BY id DESC LIMIT 1").get(r.id) as { nilai_json: string } | undefined)?.nilai_json ?? "null") as { skenario?: Array<{ ambil?: boolean; entry?: number }> } | null, null);
      const mc = aman(() => (db.prepare("SELECT mcap_usd m FROM tokens WHERE id = ?").get(r.token_id) as { m: number | null } | undefined)?.m ?? null, null);
      jarak = jarakKeEntry(mc, (n3?.skenario ?? []).filter((s) => s.ambil && typeof s.entry === "number").map((s) => s.entry!));
    }
    out.push({ id: r.id, chain: r.chain, ca: r.ca, tokenId: r.token_id, status: r.status, kelas, jarakEntry: jarak, pool: poolUtama(db, r.token_id) });
  }
  out.sort((a, b) => a.kelas - b.kelas || (a.jarakEntry ?? 9) - (b.jarakEntry ?? 9) || b.id - a.id);
  return { kandidat: out.length, token: out.slice(0, o.maksToken) };
}

/** Satu tick akumulasi. Murni terhadap jam (`now` disuntik) kecuali rem (jam dinding) — uji menyuntik `rem` sendiri. */
export async function akumulasiArusTick(now: number, db: Database.Database, o: OpsiArusAkumulasi = OPSI_ARUS_BAKU, alat: { ambil?: AmbilTrade; rem?: RemPerMenit; signal?: AbortSignal } = {}): Promise<RingkasArus> {
  const ring: RingkasArus = { kandidat: 0, aktif: 0, jatuhTempo: 0, dipanggil: 0, baru: 0, putus: 0, ditolak: 0, tanpaPool: 0, remPenuh: false };
  if (!adaTabel(db, "pipa_trade")) return ring;
  const { kandidat, token } = tokenArusAktif(db, now, o);
  ring.kandidat = kandidat; ring.aktif = token.length;
  const rem = alat.rem ?? remGecko;
  const poolSudah = new Set<string>();
  // jatuh tempo dulu dihitung untuk SEMUA token aktif; urutan prioritas dipertahankan (sort stabil), yang belum pernah ditarik = paling telat
  const antre = token.map((t) => {
    if (!t.pool) { ring.tanpaPool++; return null; }
    const k = `${t.chain}|${t.pool}`; if (poolSudah.has(k)) return null; poolSudah.add(k);
    const j = jatuhTempoSegar(db, t.chain, t.pool, { segarMenit: o.segarMenit, minDetik: o.segarMinDetik });
    return now >= j.pada ? { t, pool: t.pool } : null;
  }).filter((x): x is { t: TokenArusAktif; pool: string } => x !== null);
  ring.jatuhTempo = antre.length;
  for (const a of antre) {
    if (alat.signal?.aborted || ring.dipanggil >= o.maksPanggilanPerTick) break;
    const s = await segarkanArus(db, { chain: a.t.chain, ca: a.t.ca, pool: a.pool }, now, { ambil: alat.ambil, rem });
    if (!s.memanggil) { ring.remPenuh = true; break; }               // rem modul penuh → berhenti, tick berikutnya mencoba lagi
    ring.dipanggil++; ring.baru += s.baru; if (s.putus) ring.putus++; if (!s.sah) ring.ditolak++;
    await new Promise<void>((r) => setImmediate(r));
  }
  return ring;
}

let jalan = false;
/** Job `pipa-arus` (60 dtk). */
export async function pipaArusTick(signal?: AbortSignal): Promise<void> {
  const c = getConfig().pipa;
  if (!c.aktif || !c.arus.aktif || jalan) return;
  jalan = true;
  try {
    const r = await akumulasiArusTick(Date.now(), getDb(), c.arus, { signal });
    if (r.dipanggil || r.putus) logger.debug(`PIPA ARUS: aktif ${r.aktif}/${r.kandidat} · jatuh tempo ${r.jatuhTempo} · dipanggil ${r.dipanggil} (+${r.baru} trade) · putus ${r.putus} · ditolak ${r.ditolak} · tanpa pool ${r.tanpaPool}${r.remPenuh ? " · rem penuh" : ""}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "pipaArusTick gagal");
  } finally { jalan = false; }
}
