// RAPOR KOL OTOMATIS (23 Sep 2026, pemilik: "pas dikirim ke group ada keterangan kol2-nya itu sampah, kol bagus, atau
// kol yang suka cepat jual"). Dihitung tiap jam dari buku_call (beli/jual copyfomo, fomoleaderboardfeed, degentape) dan
// buku_call_hasil. Disimpan di kv `kol_rapor` (kunci = handle huruf kecil) dan dibaca kartu Conviction / Top Tier.
//
// Perbaikan sesudah review Astra (usulan/20260923-review-rapor-kol.md):
//  - episode per (KOL, CHAIN, token): beli pertama = baris paling awal menurut (pada, id) — bukan MIN(pada) & MIN(id) terpisah;
//  - jual pertama = jual PERTAMA SESUDAH beli pertama; yang belum jual tetap dihitung (observasi belum selesai), bukan hilang;
//  - ≥2× dan median memakai definisi yang SAMA: kelipatan puncak 24 j dari harga masuk PENGIKUT (call + 2 mnt).
// Catatan jujur: ini POTENSI puncak, bukan PnL pengikut. Label = ringkasan kasar; teks kartu selalu memuat n.
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";

export interface StatKol { n: number; nDinilai: number; pct2x: number | null; medPengikut: number | null; medPegangMnt: number | null; pctCepat: number | null; nJualTerukur: number; nBelumJual: number }
export interface RaporKol extends StatKol { label: "bagus" | "sampah" | "cepatJual" | "netral" | "kurang"; teks: string; dihitung: number }

export const BATAS_RAPOR = { minN: 5, bagusPct2x: 40, bagusMed: 1.5, sampahPct2x: 15, sampahMed: 1.1, cepatMenit: 15, cepatPct: 50, minJual: 4 };

const median = (x: number[]): number | null => { if (!x.length) return null; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/** FUNGSI MURNI: statistik → label. */
export function labelKol(s: StatKol, b = BATAS_RAPOR): Pick<RaporKol, "label" | "teks"> {
  const cepat = s.nJualTerukur >= b.minJual && s.pctCepat !== null && s.pctCepat >= b.cepatPct;
  const angka = `potensi ≥2× ${s.pct2x !== null ? `${s.pct2x.toFixed(0)}%` : "?"}, n=${s.nDinilai}`;
  if (cepat) return { label: "cepatJual", teks: `⚡ cepat jual (${s.pctCepat!.toFixed(0)}% token dijual ≤${b.cepatMenit} mnt; ${angka})` };
  if (s.nDinilai < b.minN) return { label: "kurang", teks: `data kurang (n=${s.nDinilai})` };
  if ((s.pct2x ?? 0) >= b.bagusPct2x && (s.medPengikut ?? 0) >= b.bagusMed) return { label: "bagus", teks: `⭐ bagus (${angka}, median ${s.medPengikut!.toFixed(2)}×)` };
  if ((s.pct2x ?? 100) <= b.sampahPct2x || (s.medPengikut ?? 9) < b.sampahMed) return { label: "sampah", teks: `🗑 sampah (${angka}, median ${s.medPengikut?.toFixed(2) ?? "?"}×)` };
  return { label: "netral", teks: `netral (${angka})` };
}

export interface BarisAksi { id: number; k: string; chain: string; ca: string; aksi: "buy" | "sell"; pada: number }

/** FUNGSI MURNI: baris beli/jual (boleh tidak urut, backfill terlambat) → episode per (KOL, chain, token). */
export function susunEpisode(rows: BarisAksi[]): Map<string, { k: string; idBeli: number; beli1: number; jual1: number | null }> {
  const urut = [...rows].sort((a, b) => a.pada - b.pada || a.id - b.id);
  const ep = new Map<string, { k: string; idBeli: number; beli1: number; jual1: number | null }>();
  for (const r of urut) {
    const kunci = `${r.k}|${r.chain}|${r.ca}`;
    const e = ep.get(kunci);
    if (r.aksi === "buy") { if (!e) ep.set(kunci, { k: r.k, idBeli: r.id, beli1: r.pada, jual1: null }); }
    else if (e && e.jual1 === null && r.pada >= e.beli1) e.jual1 = r.pada; // jual sebelum beli pertama diabaikan
  }
  return ep;
}

export function hitungRaporKol(nowMs = Date.now(), hari = 14): Record<string, RaporKol> {
  const db = getDb();
  const rows = db.prepare(
    `SELECT id, lower(caller) k, chain, ca, aksi, pada FROM buku_call
     WHERE pada >= ? AND aksi IN ('buy','sell') AND chain IS NOT NULL AND sumber IN ('copyfomo','fomoleaderboardfeed','degentape')`,
  ).all(nowMs - hari * 86_400_000) as BarisAksi[];
  const ep = susunEpisode(rows);
  const hasil = db.prepare("SELECT kelipatan_pengikut_24j kp FROM buku_call_hasil WHERE call_id = ?");
  const C = BATAS_RAPOR.cepatMenit * 60_000;
  const per = new Map<string, { n: number; kp: number[]; pegang: number[]; cepat: number; umurCukup: number; belum: number }>();
  for (const e of ep.values()) {
    const p = per.get(e.k) ?? { n: 0, kp: [], pegang: [], cepat: 0, umurCukup: 0, belum: 0 };
    p.n++;
    if (e.jual1 !== null) p.pegang.push((e.jual1 - e.beli1) / 60_000); else p.belum++;
    if (nowMs - e.beli1 >= C) { p.umurCukup++; if (e.jual1 !== null && e.jual1 - e.beli1 <= C) p.cepat++; }
    if (e.beli1 <= nowMs - 24 * 3_600_000) { const h = hasil.get(e.idBeli) as { kp: number | null } | undefined; if (h && h.kp !== null) p.kp.push(h.kp); }
    per.set(e.k, p);
  }
  const out: Record<string, RaporKol> = {};
  for (const [k, p] of per) {
    const st: StatKol = {
      n: p.n, nDinilai: p.kp.length,
      pct2x: p.kp.length ? (p.kp.filter((x) => x >= 2).length / p.kp.length) * 100 : null,
      medPengikut: median(p.kp), medPegangMnt: median(p.pegang),
      // penyebut = semua episode yang umurnya ≥ 15 mnt (yang belum jual ikut dihitung sebagai "tidak cepat jual")
      pctCepat: p.umurCukup ? (p.cepat / p.umurCukup) * 100 : null,
      nJualTerukur: p.pegang.length, nBelumJual: p.belum,
    };
    out[k] = { ...st, ...labelKol(st), dihitung: nowMs };
  }
  return out;
}

export function raporKolTick(nowMs = Date.now()): number {
  const r = hitungRaporKol(nowMs);
  kvSetJson("kol_rapor", r);
  const hitung: Record<string, number> = {};
  for (const x of Object.values(r)) hitung[x.label] = (hitung[x.label] ?? 0) + 1;
  logger.info(hitung, "rapor KOL");
  return Object.keys(r).length;
}

/** Baca rapor tersimpan (dipakai kartu). */
export function bacaRaporKol(): Record<string, RaporKol> { return kvGetJson<Record<string, RaporKol>>("kol_rapor", {}); }
