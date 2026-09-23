// RAPOR KOL OTOMATIS (23 Sep 2026, pemilik: "pas dikirim ke group ada keterangan kol2-nya itu sampah, kol bagus, atau
// kol yang suka cepat jual"). Dihitung tiap jam dari buku_call (beli/jual copyfomo, fomoleaderboardfeed, degentape) dan
// buku_call_hasil (puncak sesudah beli pertama KOL per token, harga masuk PENGIKUT = +2 mnt). Disimpan di kv `kol_rapor`
// (kunci = handle huruf kecil) dan dibaca kartu Conviction.
// Catatan jujur (Astra WALLET-23S): kelipatan pengikut = POTENSI puncak, bukan PnL. Label = ringkasan kasar untuk dibaca
// cepat, bukan penilaian final; n kecil → "data kurang".
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";

export interface StatKol { n: number; nDinilai: number; pct2x: number | null; medPengikut: number | null; medPegangMnt: number | null; pctCepat: number | null; nJualTerukur: number }
export interface RaporKol extends StatKol { label: "bagus" | "sampah" | "cepatJual" | "netral" | "kurang"; teks: string; dihitung: number }

export const BATAS_RAPOR = { minN: 5, bagusPct2x: 40, bagusMed: 1.5, sampahPct2x: 15, sampahMed: 1.1, cepatMenit: 15, cepatPct: 50, minJual: 4 };

const median = (x: number[]): number | null => { if (!x.length) return null; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/** FUNGSI MURNI: statistik → label. Urutan: cepat jual (perilaku) diperiksa lebih dulu karena itu yang paling merugikan pengikut. */
export function labelKol(s: StatKol, b = BATAS_RAPOR): Pick<RaporKol, "label" | "teks"> {
  const cepat = s.nJualTerukur >= b.minJual && ((s.medPegangMnt !== null && s.medPegangMnt <= b.cepatMenit) || (s.pctCepat !== null && s.pctCepat >= b.cepatPct));
  const angka = `${s.pct2x !== null ? `≥2× ${s.pct2x.toFixed(0)}%` : "≥2× ?"}, n=${s.nDinilai}`;
  if (cepat) return { label: "cepatJual", teks: `⚡ cepat jual (median pegang ${s.medPegangMnt?.toFixed(0) ?? "?"} mnt; ${angka})` };
  if (s.nDinilai < b.minN) return { label: "kurang", teks: `data kurang (n=${s.nDinilai})` };
  if ((s.pct2x ?? 0) >= b.bagusPct2x && (s.medPengikut ?? 0) >= b.bagusMed) return { label: "bagus", teks: `⭐ bagus (${angka}, median ${s.medPengikut!.toFixed(2)}×)` };
  if ((s.pct2x ?? 100) <= b.sampahPct2x || (s.medPengikut ?? 9) < b.sampahMed) return { label: "sampah", teks: `🗑 sampah (${angka}, median ${s.medPengikut?.toFixed(2) ?? "?"}×)` };
  return { label: "netral", teks: `netral (${angka})` };
}

export function hitungRaporKol(nowMs = Date.now(), hari = 14): Record<string, RaporKol> {
  const db = getDb();
  const dari = nowMs - hari * 86_400_000;
  // Beli pertama & jual pertama per (KOL, token) — semua sumber KOL (bukan grup/bot).
  const rows = db.prepare(
    `SELECT lower(caller) k, ca,
            MIN(CASE WHEN aksi = 'buy' THEN pada END) beli1,
            MIN(CASE WHEN aksi = 'sell' THEN pada END) jual1,
            MIN(CASE WHEN aksi = 'buy' THEN id END) idBeli
     FROM buku_call WHERE pada >= ? AND aksi IN ('buy','sell') AND sumber IN ('copyfomo','fomoleaderboardfeed','degentape')
     GROUP BY lower(caller), ca`,
  ).all(dari) as Array<{ k: string; ca: string; beli1: number | null; jual1: number | null; idBeli: number | null }>;
  const hasil = db.prepare("SELECT kelipatan_pengikut_24j kp, sentuh_2x_24j s2 FROM buku_call_hasil WHERE call_id = ?");
  const per = new Map<string, { n: number; kp: number[]; s2: number[]; pegang: number[] }>();
  for (const r of rows) {
    if (!r.beli1) continue;
    const p = per.get(r.k) ?? { n: 0, kp: [], s2: [], pegang: [] };
    p.n++;
    if (r.jual1 && r.jual1 >= r.beli1) p.pegang.push((r.jual1 - r.beli1) / 60_000);
    if (r.idBeli && r.beli1 <= nowMs - 24 * 3_600_000) {
      const h = hasil.get(r.idBeli) as { kp: number | null; s2: number | null } | undefined;
      if (h && h.kp !== null) { p.kp.push(h.kp); p.s2.push(h.s2 ?? 0); }
    }
    per.set(r.k, p);
  }
  const out: Record<string, RaporKol> = {};
  for (const [k, p] of per) {
    const st: StatKol = {
      n: p.n, nDinilai: p.kp.length,
      pct2x: p.s2.length ? (p.s2.filter((x) => x === 1).length / p.s2.length) * 100 : null,
      medPengikut: median(p.kp), medPegangMnt: median(p.pegang),
      pctCepat: p.pegang.length ? (p.pegang.filter((m) => m <= BATAS_RAPOR.cepatMenit).length / p.pegang.length) * 100 : null,
      nJualTerukur: p.pegang.length,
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
