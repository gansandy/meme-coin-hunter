// PIPA FASE 2 — PAPER PA (PIPA-RD-1): `SIAP` → antre LIMIT TIRUAN $20 di entry skenario terpilih rencana T3.
//
// TIDAK PERNAH LIVE: seluruh siklus (ANTRE → MENGISI → TERISI → TP/SL/WAKTU) hidup di tabel `pipa_antre`; berkas ini TIDAK
// memanggil `bukaPosisiUji`, eksekutor, maupun GMGN, jadi tidak ada jalur cermin live. Penjaga tambahan: bila `PA` muncul
// di `gmgnTrade.varian` / `varianChain` / `modalVarianUsd`, SELURUH tick ditolak (galat dicatat) — salah konfigurasi tidak
// boleh diam-diam menjadi order.
//
// Pola klaim seperti `mesinBp.ts` terbaru: ANTRE → MENGISI lewat `UPDATE … WHERE status='ANTRE'` + `klaim_id`; tulisan
// sesudah klaim dijaga `status='MENGISI' AND klaim_id=?` (pemanggil lama yang selesai belakangan ditolak). REKONSILIASI baris
// MENGISI basi: pengisian di sini TIDAK punya efek samping di luar baris itu sendiri, maka `mc_isi` terisi = TERISI, kosong
// = kembali ANTRE (berbeda dari BP yang membuka posisi di tabel lain — di sana kembali ke ANTRE berbahaya).
// SATU antre/posisi hidup per token dijaga indeks unik parsial `uq_pipa_antre_hidup`.
//
// Harga isi: limit yang menunggu lalu disentuh harga turun = terisi DI ENTRY; limit yang saat dipasang sudah di atas
// pasar (mc_antre ≤ entry) = terisi di MC pasar. Exit SEMENTARA = TP1 / SL rencana (Runner State = pekerjaan berikutnya):
// SL diperiksa LEBIH DULU (konservatif), SL tertembus gap = keluar di MC pasar (lebih buruk), TP = di harga TP.
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { catatGalat } from "./corong.js";
import { kirimKartuPipa } from "./kartu.js";
import type { KirimKartu } from "./runnerDetection.js";

export const KODE_PA = "PA";
const MENGISI_BASI_MENIT = 3;
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const uang = (n: number): string => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);

export interface BarisAntre {
  id: number; pipa_token_id: number; chain: string; ca: string; ca_kunci: string; symbol: string | null; varian: string; status: string; skenario: string;
  zona_lo: number; zona_hi: number; entry_mc: number; sl_mc: number; tp_mc: number; modal_usd: number; skor: number | null; mc_antre: number | null;
  klaim_id: string | null; pada_antre: number; pada_klaim: number | null; pada_isi: number | null; mc_isi: number | null;
}

/** MURNI: apakah PA bocor ke konfigurasi live? (dipakai tick + uji) */
export function paBocorKeLive(g: { varian?: string[]; varianChain?: Record<string, string[]>; modalVarianUsd?: Record<string, number> }): boolean {
  return (g.varian ?? []).includes(KODE_PA) || Object.values(g.varianChain ?? {}).some((v) => v.includes(KODE_PA)) || Object.keys(g.modalVarianUsd ?? {}).includes(KODE_PA);
}

/** MURNI: keputusan satu baris terhadap satu MC. */
export type KeputusanPa = { jenis: "DIAM" } | { jenis: "ISI"; mcIsi: number } | { jenis: "TUTUP"; status: "TP" | "SL" | "WAKTU"; mcTutup: number } | { jenis: "KEDALUWARSA" };
export function putuskanPa(b: Pick<BarisAntre, "status" | "entry_mc" | "sl_mc" | "tp_mc" | "mc_antre" | "pada_antre" | "pada_isi">, mc: number | null, now: number, o: { antreKedaluwarsaJam: number; tahanMaksJam: number }): KeputusanPa {
  if (b.status === "ANTRE") {
    if (now - b.pada_antre > o.antreKedaluwarsaJam * 3600e3) return { jenis: "KEDALUWARSA" };
    if (mc === null || !(mc > 0)) return { jenis: "DIAM" };                                    // MC tak terukur ≠ tersentuh
    if (mc <= b.entry_mc) return { jenis: "ISI", mcIsi: b.mc_antre !== null && b.mc_antre <= b.entry_mc ? mc : b.entry_mc };
    return { jenis: "DIAM" };
  }
  if (b.status === "TERISI") {
    if (mc !== null && mc > 0) {
      if (mc <= b.sl_mc) return { jenis: "TUTUP", status: "SL", mcTutup: Math.min(mc, b.sl_mc) };
      if (mc >= b.tp_mc) return { jenis: "TUTUP", status: "TP", mcTutup: b.tp_mc };
    }
    if (b.pada_isi !== null && now - b.pada_isi > o.tahanMaksJam * 3600e3 && mc !== null && mc > 0) return { jenis: "TUTUP", status: "WAKTU", mcTutup: mc };
  }
  return { jenis: "DIAM" };
}
export const pnlBersihPct = (mcIsi: number, mcTutup: number, biayaPct: number): number => (mcTutup / mcIsi - 1) * 100 - biayaPct;

export interface AlatPa { mcKini(chain: string, ca: string[]): Promise<Map<string, number>> }
export async function alatPaBaku(): Promise<AlatPa> {
  const ds = await import("../collectors/dexscreener.js");
  return {
    mcKini: async (chain, ca) => {
      const out = new Map<string, number>();
      const d = await ds.fetchPairsForTokens(chain as never, ca, 20_000).catch(() => []);
      for (const t of d) if (typeof t.mcapUsd === "number" && t.mcapUsd > 0) out.set(chain === "solana" ? t.address : t.address.toLowerCase(), t.mcapUsd);
      return out;
    },
  };
}

export function pulihkanMengisiBasiPa(db: Database.Database, now: number): number {
  const basi = aman(() => db.prepare("SELECT id, mc_isi FROM pipa_antre WHERE status = 'MENGISI' AND ? - COALESCE(pada_klaim, pada_antre) > ?").all(now, MENGISI_BASI_MENIT * 60_000) as Array<{ id: number; mc_isi: number | null }>, []);
  let n = 0;
  for (const r of basi) {
    const ke = r.mc_isi !== null ? "TERISI" : "ANTRE";
    n += aman(() => db.prepare("UPDATE pipa_antre SET status = ?, klaim_id = NULL, alasan = ? WHERE id = ? AND status = 'MENGISI'").run(ke, `rekonsiliasi: MENGISI basi > ${MENGISI_BASI_MENIT} mnt → ${ke}`, r.id).changes, 0);
  }
  return n;
}

export interface RingkasTickPa { diperiksa: number; terisi: number; tp: number; sl: number; waktu: number; kedaluwarsa: number; dipulihkan: number; ditolakLive: boolean }
let jalan = false;
const kirimBaku: KirimKartu = (db, topik, chain, ca, teks, now) => kirimKartuPipa(db, topik, chain, ca, teks, now, { tanpaDedup: true });

export async function paTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatPa, kirim: KirimKartu = kirimBaku, gmgn: Parameters<typeof paBocorKeLive>[0] = getConfig().gmgnTrade, rsMengelola = false): Promise<RingkasTickPa | null> {
  if (!adaTabel(db, "pipa_antre") || jalan) return null;
  const ring: RingkasTickPa = { diperiksa: 0, terisi: 0, tp: 0, sl: 0, waktu: 0, kedaluwarsa: 0, dipulihkan: 0, ditolakLive: false };
  if (paBocorKeLive(gmgn)) { ring.ditolakLive = true; catatGalat(db, "pa:live", new Error("varian PA ditemukan di konfigurasi gmgnTrade — PA paper SAJA; tick PA dihentikan"), null, null, now); return ring; }
  jalan = true;
  try {
    const o = getConfig().pipa.pa;
    ring.dipulihkan = pulihkanMengisiBasiPa(db, now);
    // `rsMengelola` (PIPA-RS-1): posisi TERISI diserahkan ke Runner State — exit sementara TP1/SL penuh TIDAK dijalankan di sini.
    const hidup = aman(() => db.prepare(`SELECT * FROM pipa_antre WHERE status IN (${rsMengelola ? "'ANTRE'" : "'ANTRE', 'TERISI'"}) ORDER BY pada_antre LIMIT 40`).all() as BarisAntre[], []);
    if (!hidup.length) return ring;
    const a = alat ?? await alatPaBaku();
    const perChain = new Map<string, BarisAntre[]>();
    for (const b of hidup) perChain.set(b.chain, [...(perChain.get(b.chain) ?? []), b]);
    for (const [chain, baris] of perChain) {
      if (signal?.aborted) break;
      const mc = await a.mcKini(chain, [...new Set(baris.map((b) => b.ca))]).catch(() => new Map<string, number>());
      for (const b of baris) {
        ring.diperiksa++;
        const m = mc.get(chain === "solana" ? b.ca : b.ca.toLowerCase()) ?? null;
        const k = putuskanPa(b, m, now, o);
        if (k.jenis === "KEDALUWARSA") { ring.kedaluwarsa += aman(() => db.prepare("UPDATE pipa_antre SET status = 'KEDALUWARSA', pada_tutup = ?, alasan = ? WHERE id = ? AND status = 'ANTRE'").run(now, `zona tidak tersentuh ${o.antreKedaluwarsaJam} jam`, b.id).changes, 0); continue; }
        if (k.jenis === "ISI") {
          const klaimId = randomUUID();
          if (aman(() => db.prepare("UPDATE pipa_antre SET status = 'MENGISI', klaim_id = ?, pada_klaim = ? WHERE id = ? AND status = 'ANTRE'").run(klaimId, now, b.id).changes, 0) !== 1) continue;   // kalah klaim
          const u = aman(() => db.prepare("UPDATE pipa_antre SET status = 'TERISI', mc_isi = ?, pada_isi = ?, klaim_id = NULL WHERE id = ? AND status = 'MENGISI' AND klaim_id = ?").run(k.mcIsi, now, b.id, klaimId).changes, 0);
          if (u !== 1) continue;
          ring.terisi++;
          aman(() => kirim(db, "pascaEntry", b.chain, b.ca, [`🧾 <b>PA TERISI (paper)</b> — $${esc(b.symbol ?? "?")} (${b.chain}) skenario ${b.skenario}`, `<code>${esc(b.ca)}</code>`, `Isi ${uang(k.mcIsi)} MC · modal $${b.modal_usd} · SL ${uang(b.sl_mc)} · TP ${uang(b.tp_mc)} · skor RD ${b.skor ?? "❔"}`, "Paper saja — tidak ada order live."].join("\n"), now), false);
          continue;
        }
        if (k.jenis === "TUTUP" && b.mc_isi !== null) {
          const mcIsi = b.mc_isi;
          const pnl = pnlBersihPct(mcIsi, k.mcTutup, o.biayaPct);
          const u = aman(() => db.prepare("UPDATE pipa_antre SET status = ?, mc_tutup = ?, pada_tutup = ?, pnl_pct = ?, pnl_usd = ? WHERE id = ? AND status = 'TERISI'").run(k.status, k.mcTutup, now, pnl, (pnl / 100) * b.modal_usd, b.id).changes, 0);
          if (u !== 1) continue;
          if (k.status === "TP") ring.tp++; else if (k.status === "SL") ring.sl++; else ring.waktu++;
          aman(() => kirim(db, "pascaEntry", b.chain, b.ca, [`🧾 <b>PA ${k.status} (paper)</b> — $${esc(b.symbol ?? "?")} (${b.chain})`, `<code>${esc(b.ca)}</code>`, `${uang(mcIsi)} → ${uang(k.mcTutup)} MC · ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)} % bersih biaya ${o.biayaPct} % ($${((pnl / 100) * b.modal_usd).toFixed(2)})`].join("\n"), now), false);
        }
      }
    }
    if (ring.terisi || ring.tp || ring.sl || ring.waktu || ring.kedaluwarsa || ring.dipulihkan) logger.debug(`PIPA PA: terisi ${ring.terisi} · TP ${ring.tp} · SL ${ring.sl} · waktu ${ring.waktu} · kedaluwarsa ${ring.kedaluwarsa} · dipulihkan ${ring.dipulihkan}`);
    return ring;
  } finally { jalan = false; }
}
