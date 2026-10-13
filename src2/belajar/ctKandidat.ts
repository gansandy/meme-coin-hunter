// KANDIDAT COPY TRADE (14 Okt 2026, boss: "buat job harian cari wallet CT seperti ini").
// Pola uji (studi wallet 9LXWa7V3AE15VfBupcx5gDts2ix3Y9NzbcKZKjkkq6hV, 14 Okt): penyalin $5 masuk 3 dtk sesudah wallet, harga =
// max(lilin, harga wallet) + slip 2 %, fee 1 %/tx + gas $0,01, lilin 1 dtk GMGN; pengaturan dinilai di 3 periode × 5 hari. Lolos =
// untung di SEMUA periode & tetap positif tanpa 2 token terbaik. Data lilin hanya ada di GMGN web ber-login → pipeline jalan di browser
// laptop (tugas terjadwal ct-pencari, scripts/ct-pencari/pipeline.js), hasil masuk lewat alat/ct-kandidat.ts. Job ini hanya kirim kartu.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";

export const CT_TOPIK = "conviction";
const JEDA_NILAI_ULANG_MS = 7 * 86_400_000;

export interface HasilCt {
  wallet: string; chain?: string; sumber?: string; handle?: string | null; lolos: boolean; skor?: number | null;
  pengaturan?: string | null; ringkas?: unknown; alasan?: string | null;
}

/** Calon dinilai: dompet Solana kelas ALPHA (skor_bawah tertinggi) + yang lolos sebelumnya (nilai ulang mingguan), belum dinilai ≤ 7 hari. */
export function calonCt(db: Database.Database = getDb(), n = 8, nowMs = Date.now()): Array<{ wallet: string; sumber: string; handle: string | null }> {
  const sudah = new Set((db.prepare("SELECT wallet FROM ct_kandidat WHERE dinilai_pada > ?").all(nowMs - JEDA_NILAI_ULANG_MS) as Array<{ wallet: string }>).map((r) => r.wallet));
  const out: Array<{ wallet: string; sumber: string; handle: string | null }> = [];
  const ulang = db.prepare("SELECT wallet, sumber, handle FROM ct_kandidat WHERE lolos = 1 AND dinilai_pada <= ? ORDER BY skor DESC").all(nowMs - JEDA_NILAI_ULANG_MS) as Array<{ wallet: string; sumber: string | null; handle: string | null }>;
  for (const r of ulang) if (out.length < n) out.push({ wallet: r.wallet, sumber: r.sumber ?? "ulang", handle: r.handle });
  // 14 Okt (boss: "cari wallet biasa … bukan pengikut banyak di fomo/gmgn … bukan primadona"): HANYA dompet tanpa identitas trader
  // (handle kosong di dompet_skor & tidak pernah muncul ber-handle di tape Fomo/degentape); GMGN (twitter/kol/follower) disaring di pipeline.
  const alpha = db.prepare(`SELECT s.wallet, s.handle, s.kelas FROM dompet_skor s WHERE s.chain = 'solana' AND s.kelas IN ('ALPHA','PENAHAN')
    AND COALESCE(s.n_bahaya,0) = 0 AND s.hit_n >= 3 AND (s.handle IS NULL OR s.handle = '') AND COALESCE(s.flags,'') NOT LIKE '%KOL%'
    AND NOT EXISTS (SELECT 1 FROM dt_tape d WHERE d.wallet_chain = s.wallet AND d.handle IS NOT NULL AND d.handle <> '')
    ORDER BY (s.kelas = 'ALPHA') DESC, s.skor_bawah DESC LIMIT 400`).all() as Array<{ wallet: string; handle: string | null; kelas: string }>;
  for (const r of alpha) {
    if (out.length >= n) break;
    if (sudah.has(r.wallet) || out.some((o) => o.wallet === r.wallet)) continue;
    out.push({ wallet: r.wallet, sumber: `dompet_skor:${r.kelas}`, handle: r.handle });
  }
  return out;
}

export function tulisHasilCt(db: Database.Database, data: HasilCt[], nowMs = Date.now()): { diterima: number; ditolak: number } {
  const ins = db.prepare(`INSERT INTO ct_kandidat (wallet, chain, sumber, handle, dinilai_pada, lolos, skor, pengaturan, ringkas_json, alasan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(wallet) DO UPDATE SET sumber = COALESCE(excluded.sumber, sumber), handle = COALESCE(excluded.handle, handle),
    dinilai_pada = excluded.dinilai_pada, skor = excluded.skor, pengaturan = excluded.pengaturan, ringkas_json = excluded.ringkas_json, alasan = excluded.alasan,
    kartu_terkirim_pada = CASE WHEN excluded.lolos = 1 AND lolos = 0 THEN NULL ELSE kartu_terkirim_pada END, lolos = excluded.lolos`);
  let diterima = 0, ditolak = 0;
  for (const h of data) {
    if (!h || typeof h.wallet !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$|^0x[0-9a-fA-F]{40}$/.test(h.wallet)) { ditolak++; continue; }
    ins.run(h.wallet, h.chain ?? "solana", h.sumber ?? null, h.handle ?? null, nowMs, h.lolos ? 1 : 0, h.skor ?? null, h.pengaturan ?? null,
      h.ringkas === undefined ? null : JSON.stringify(h.ringkas), h.alasan ?? null);
    diterima++;
  }
  return { diterima, ditolak };
}

interface Periode { label?: string; n: number; tot: number; tanpa2: number }
interface Ringkas { periode?: Periode[]; posPerHari?: number; dompetPct?: number; mcMedian?: number; pegangMenit?: number }
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (x: number): string => `${x >= 0 ? "+" : "−"}$${Math.abs(Math.round(x))}`;

/** FUNGSI MURNI: kartu 🧪 KANDIDAT CT. Alamat ditulis LENGKAP (boss 14 Okt: jangan disingkat). */
export function susunKartuCt(r: { wallet: string; handle: string | null; sumber: string | null; skor: number | null; pengaturan: string | null; ringkas_json: string | null }): string {
  let g: Ringkas = {};
  try { g = r.ringkas_json ? (JSON.parse(r.ringkas_json) as Ringkas) : {}; } catch { /* kosong */ }
  const per = (g.periode ?? []).map((p, i) => `• ${esc(p.label ?? `P${i + 1}`)}: n ${p.n} · ${usd(p.tot)} · tanpa 2 terbaik ${usd(p.tanpa2)}`);
  const perHari = g.posPerHari && g.periode?.length ? g.periode.reduce((s, p) => s + p.tot / Math.max(1, p.n), 0) / g.periode.length * g.posPerHari : null;
  return [
    `🧪 <b>KANDIDAT COPY TRADE</b>${r.handle ? ` · ${esc(r.handle)}` : ""}`,
    `<code>${r.wallet}</code>`,
    `https://gmgn.ai/sol/address/${r.wallet}`,
    `Pengaturan terbaik: <b>${esc(r.pengaturan ?? "?")}</b>`,
    `Backtest $5/posisi, masuk 3 dtk sesudah wallet, biaya & slip dihitung:`,
    ...per,
    `${g.posPerHari ? `±${g.posPerHari.toFixed(0)} posisi/hari` : ""}${perHari !== null ? ` · perkiraan ${usd(perHari)}/hari di $5` : ""}${g.dompetPct !== undefined ? ` · wallet sendiri ${g.dompetPct >= 0 ? "+" : ""}${g.dompetPct.toFixed(0)} %` : ""}`,
    `${g.mcMedian ? `MC median saat beli $${Math.round(g.mcMedian / 1000)}K` : ""}${g.pegangMenit !== undefined ? ` · pegang median ${g.pegangMenit} mnt` : ""}${r.sumber ? ` · sumber ${esc(r.sumber)}` : ""}`,
    `<i>Backtest, bukan jaminan. Mulai kecil, cocokkan hasil nyata.</i>`,
  ].filter(Boolean).join("\n");
}

/** Job ct-kandidat (10 mnt): kirim kartu untuk kandidat lolos yang belum dikirim (maks 3 per tick). */
export async function ctKandidatTick(_signal?: AbortSignal): Promise<{ kartu: number }> {
  const db = getDb();
  const rows = db.prepare("SELECT wallet, handle, sumber, skor, pengaturan, ringkas_json FROM ct_kandidat WHERE lolos = 1 AND kartu_terkirim_pada IS NULL ORDER BY skor DESC LIMIT 3").all() as
    Array<{ wallet: string; handle: string | null; sumber: string | null; skor: number | null; pengaturan: string | null; ringkas_json: string | null }>;
  const tandai = db.prepare("UPDATE ct_kandidat SET kartu_terkirim_pada = ? WHERE wallet = ?");
  for (const r of rows) { notifyPipa(CT_TOPIK, susunKartuCt(r)); tandai.run(Date.now(), r.wallet); }
  if (rows.length) logger.info(`ct-kandidat: ${rows.length} kartu terkirim`);
  return { kartu: rows.length };
}
