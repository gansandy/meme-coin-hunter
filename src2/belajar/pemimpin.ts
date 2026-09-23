// WALLET PEMIMPIN (24 Sep 2026, pemilik sebagai PM-brief: "wallet yang beli dulu sebelum wallet besar beli … cek tiap jam").
// Dari tape degentape (±1.300 wallet trader terlacak): per (wallet, token) beli PERTAMA → berapa wallet terlacak lain
// menyusul dalam 24 j dan setinggi apa MC naik (puncak = MC transaksi tape sesudahnya, proksi tanpa API).
// Pemimpin = sering masuk 3 besar, ≥ 30 % disusul ≥ 5 wallet, dan ≥ 2× lebih sering dari rata-rata (≥ 1,5× base).
// Riset awal (21–24 Sep, pecah-waktu): pemimpin paruh-A di paruh-B ≥2× 31 % vs base 25 %, median puncak 1,51× vs 1,23×.
// Dihitung ulang TIAP JAM (kv pemimpin_daftar); dipakai paper "ikut pemimpin" (ujiKertas) dan ringkasan per jam.
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";

export interface BarisTape { ts: number; chain: string; token: string; w: string; h: string | null; s: string; u: number | null; m: number | null }
export interface Pemimpin { w: string; h: string | null; chain: string; n: number; nLead: number; pctDiikuti: number; pct2x: number; medPuncak: number; medMc: number }

const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };

/** FUNGSI MURNI: tape → observasi per (wallet, token) beli pertama. */
export function observasi(rows: BarisTape[], nowMs: number) {
  const H = 3_600_000;
  const perToken = new Map<string, BarisTape[]>();
  for (const x of rows) { if (!x.token || !x.w) continue; const k = `${x.chain}|${x.token}`; (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(x); }
  const out: Array<{ w: string; h: string | null; chain: string; t: number; mc: number; peringkat: number; pengikut: number; puncakX: number }> = [];
  for (const arr of perToken.values()) {
    arr.sort((a, b) => a.ts - b.ts);
    const pertama = new Map<string, BarisTape>();
    for (const x of arr) if (x.s === "buy" && !pertama.has(x.w)) pertama.set(x.w, x);
    const urut = [...pertama.values()];
    for (let i = 0; i < urut.length; i++) {
      const b = urut[i]!; if (!b.m || nowMs - b.ts < 6 * H) continue; // butuh ≥ 6 j data sesudah masuk
      const batas = b.ts + 24 * H;
      const pengikut = urut.filter((o) => o.ts > b.ts && o.ts <= batas).length;
      let maks = b.m; for (const x of arr) if (x.ts > b.ts && x.ts <= batas && x.m) maks = Math.max(maks, x.m);
      out.push({ w: b.w, h: b.h, chain: b.chain, t: b.ts, mc: b.m, peringkat: i + 1, pengikut, puncakX: maks / b.m });
    }
  }
  return out;
}

/** FUNGSI MURNI: observasi → daftar pemimpin + base rate. */
export function pilihPemimpin(obs: ReturnType<typeof observasi>, b = { minLead: 5, minDiikuti: 0.3, kaliBase: 1.5 }): { pemimpin: Pemimpin[]; base2x: number; baseMed: number } {
  const base2x = obs.length ? obs.filter((o) => o.puncakX >= 2).length / obs.length : 0;
  const perW = new Map<string, typeof obs>();
  for (const o of obs) (perW.get(o.w) ?? perW.set(o.w, []).get(o.w)!).push(o);
  const hasil: Pemimpin[] = [];
  for (const [w, os] of perW) {
    const lead = os.filter((o) => o.peringkat <= 3);
    if (lead.length < b.minLead) continue;
    const pctDiikuti = lead.filter((o) => o.pengikut >= 5).length / lead.length;
    const pct2x = os.filter((o) => o.puncakX >= 2).length / os.length;
    if (pctDiikuti < b.minDiikuti || pct2x < base2x * b.kaliBase) continue;
    hasil.push({ w, h: os[0]!.h, chain: os[0]!.chain, n: os.length, nLead: lead.length, pctDiikuti, pct2x, medPuncak: med(os.map((o) => o.puncakX)), medMc: med(os.map((o) => o.mc)) });
  }
  hasil.sort((a, c) => c.pctDiikuti * c.pct2x - a.pctDiikuti * a.pct2x);
  return { pemimpin: hasil.slice(0, 40), base2x, baseMed: med(obs.map((o) => o.puncakX)) };
}

export function pemimpinTick(nowMs = Date.now()): { n: number; masuk: string[]; keluar: string[] } {
  const cfg = getConfig().pemimpin;
  const rows = getDb().prepare(
    "SELECT ts, chain, token, wallet_chain w, handle h, side s, usd u, mcap m FROM dt_tape WHERE kind = 'swap' AND ts >= ? ORDER BY ts",
  ).all(nowMs - cfg.jendelaHari * 86_400_000) as BarisTape[];
  const { pemimpin, base2x, baseMed } = pilihPemimpin(observasi(rows, nowMs));
  const lama = new Set(kvGetJson<Pemimpin[]>("pemimpin_daftar", []).map((p) => p.w));
  const baru = new Set(pemimpin.map((p) => p.w));
  const nama = (p: { w: string; h: string | null }) => p.h ?? p.w.slice(0, 6);
  const masuk = pemimpin.filter((p) => !lama.has(p.w)).map(nama);
  const keluar = kvGetJson<Pemimpin[]>("pemimpin_daftar", []).filter((p) => !baru.has(p.w)).map(nama);
  kvSetJson("pemimpin_daftar", pemimpin);
  kvSetJson("pemimpin_meta", { pada: nowMs, base2x, baseMed, nObs: rows.length, masuk, keluar });
  logger.info({ n: pemimpin.length, masuk: masuk.length, keluar: keluar.length }, "pemimpin dihitung ulang");
  return { n: pemimpin.length, masuk, keluar };
}

export function bacaPemimpin(): Pemimpin[] { return kvGetJson<Pemimpin[]>("pemimpin_daftar", []); }

/** Ringkasan per jam (chat utama bot): pemimpin teratas, perubahan, dan hasil paper "ikut pemimpin". */
export function ringkasJam(nowMs = Date.now()): string {
  const p = bacaPemimpin();
  const meta = kvGetJson<{ base2x: number; baseMed: number; masuk: string[]; keluar: string[] } | null>("pemimpin_meta", null);
  const nama = (x: Pemimpin) => x.h ?? x.w.slice(0, 6);
  const baris = [`🧭 PEMIMPIN (tiap jam) — ${p.length} wallet · base ≥2× ${meta ? (meta.base2x * 100).toFixed(0) : "?"}%`];
  for (const x of p.slice(0, 10)) baris.push(`• ${nama(x)} [${x.chain}] lead ${x.nLead} · disusul≥5 ${(x.pctDiikuti * 100).toFixed(0)}% · ≥2× ${(x.pct2x * 100).toFixed(0)}% · med ${x.medPuncak.toFixed(2)}× · MC ${Math.round(x.medMc / 1000)}k`);
  if (meta?.masuk.length) baris.push(`➕ masuk: ${meta.masuk.slice(0, 10).join(", ")}`);
  if (meta?.keluar.length) baris.push(`➖ keluar: ${meta.keluar.slice(0, 10).join(", ")}`);
  try {
    const r = getDb().prepare("SELECT COUNT(*) n, SUM(hasil_x IS NOT NULL) d, AVG(hasil_x) a, AVG(d_hasil_x) ad, SUM(kena_tp_modal) tp FROM uji_kertas WHERE grup = 'pemimpin'").get() as { n: number; d: number | null; a: number | null; ad: number | null; tp: number | null };
    const modal = getConfig().ujiKertas.modalUsd;
    baris.push(`📒 paper ikut pemimpin: ${r.n} posisi (${r.d ?? 0} dinilai) · A ${r.a !== null ? ((r.a - 1) * 100).toFixed(0) + "%" : "?"} · D ${r.ad !== null ? ((r.ad - 1) * 100).toFixed(0) + "%" : "?"} · kena 2× ${r.tp ?? 0} · $${modal}/posisi — detail /ujikertas`);
  } catch { /* tabel belum ada */ }
  void nowMs;
  return baris.join("\n");
}
