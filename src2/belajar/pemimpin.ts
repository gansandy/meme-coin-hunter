// WALLET PEMIMPIN (24 Sep 2026, pemilik sebagai PM-brief: "wallet yang beli dulu sebelum wallet besar beli … cek tiap jam").
// Dari tape degentape (±1.300 wallet trader terlacak): per (wallet, token) beli PERTAMA → berapa wallet terlacak lain
// menyusul dalam 24 j dan setinggi apa MC naik (puncak = MC transaksi tape sesudahnya, proksi tanpa API).
// Pemimpin = sering masuk 3 besar, ≥ 30 % disusul ≥ 5 wallet, dan ≥ 2× lebih sering dari rata-rata (≥ 1,5× base).
// Riset awal (21–24 Sep, pecah-waktu): pemimpin paruh-A di paruh-B ≥2× 31 % vs base 25 %, median puncak 1,51× vs 1,23×.
// Dihitung ulang TIAP JAM (kv pemimpin_daftar); dipakai paper "ikut pemimpin" (ujiKertas) dan ringkasan per jam.
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { buatNapas } from "../util/napas.js";

export interface BarisTape { ts: number; chain: string; token: string; w: string; h: string | null; s: string; u: number | null; m: number | null }
export interface Pemimpin { w: string; h: string | null; chain: string; n: number; nLead: number; pctDiikuti: number; pct2x: number; medPuncak: number; medMc: number }

const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };

export type Observasi = { w: string; h: string | null; chain: string; t: number; mc: number; peringkat: number; pengikut: number; puncakX: number };

function kelompokPerToken(rows: BarisTape[]): Map<string, BarisTape[]> {
  const perToken = new Map<string, BarisTape[]>();
  for (const x of rows) { if (!x.token || !x.w) continue; const k = `${x.chain}|${x.token}`; (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(x); }
  return perToken;
}

/**
 * Observasi SATU token (isi `arr` diurutkan di tempat). 4 Okt 2026 (lag event loop): dulu tiap beli-pertama memindai ulang
 * semua pembeli & semua baris token (O(pembeli × baris) — ±11 dtk sinkron untuk 846 rb baris di server). Karena `arr`
 * dan `urut` urut menurut ts dan jendela (b.ts, b.ts + 24 j] hanya maju, hasil yang SAMA dihitung dengan dua penunjuk
 * (jumlah pengikut) + antrean monoton (MC maksimum jendela) — O(baris). Kesetaraan dengan rumus lama diuji acak di
 * src2/alat/uji-lag-event-loop.ts (observasiAcuan).
 */
function observasiToken(arr: BarisTape[], nowMs: number, out: Observasi[]): void {
  const H = 3_600_000;
  arr.sort((a, b) => a.ts - b.ts);
  const pertama = new Map<string, BarisTape>();
  for (const x of arr) if (x.s === "buy" && !pertama.has(x.w)) pertama.set(x.w, x);
  const urut = [...pertama.values()];
  // penunjuk: uLo/uHi = indeks pertama urut dengan ts > b.ts / ts > batas; aLo/aHi sama untuk arr; dq = indeks arr ber-MC
  // (truthy) di [aLo, aHi) dengan MC menurun dari depan.
  let uLo = 0, uHi = 0, aLo = 0, aHi = 0;
  const dq: number[] = [];
  let dqDepan = 0;
  for (let i = 0; i < urut.length; i++) {
    const b = urut[i]!; if (!b.m || nowMs - b.ts < 6 * H) continue; // butuh ≥ 6 j data sesudah masuk
    const batas = b.ts + 24 * H;
    while (uLo < urut.length && urut[uLo]!.ts <= b.ts) uLo++;
    if (uHi < uLo) uHi = uLo;
    while (uHi < urut.length && urut[uHi]!.ts <= batas) uHi++;
    const pengikut = uHi - uLo;
    while (aHi < arr.length && arr[aHi]!.ts <= batas) {
      const m = arr[aHi]!.m;
      if (m) { while (dq.length > dqDepan && (arr[dq[dq.length - 1]!]!.m as number) <= m) dq.pop(); dq.push(aHi); }
      aHi++;
    }
    while (aLo < arr.length && arr[aLo]!.ts <= b.ts) aLo++;
    while (dqDepan < dq.length && dq[dqDepan]! < aLo) dqDepan++;
    let maks = b.m;
    if (dqDepan < dq.length) maks = Math.max(maks, arr[dq[dqDepan]!]!.m as number);
    out.push({ w: b.w, h: b.h, chain: b.chain, t: b.ts, mc: b.m, peringkat: i + 1, pengikut, puncakX: maks / b.m });
  }
}

/** FUNGSI MURNI: tape → observasi per (wallet, token) beli pertama. */
export function observasi(rows: BarisTape[], nowMs: number): Observasi[] {
  const out: Observasi[] = [];
  for (const arr of kelompokPerToken(rows).values()) observasiToken(arr, nowMs, out);
  return out;
}

/** Sama persis dengan observasi(), tetapi menyerahkan event loop saat mengelompokkan dan di sela token (dipakai job). */
export async function observasiBertahap(rows: BarisTape[], nowMs: number, napas: () => Promise<void>): Promise<Observasi[]> {
  const perToken = new Map<string, BarisTape[]>();
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i]!;
    if (x.token && x.w) { const k = `${x.chain}|${x.token}`; (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(x); }
    if ((i & 4095) === 4095) await napas();
  }
  const out: Observasi[] = [];
  for (const arr of perToken.values()) { observasiToken(arr, nowMs, out); await napas(); }
  return out;
}

/** FUNGSI MURNI: observasi → daftar pemimpin + base rate. */
export function pilihPemimpin(obs: Observasi[], b = { minLead: 5, minDiikuti: 0.3, kaliBase: 1.5 }): { pemimpin: Pemimpin[]; base2x: number; baseMed: number } {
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

/**
 * Baca tape jendela pemimpin per potongan 30 mnt (4 Okt 2026, lag event loop): satu SELECT 846 rb baris dulu menghentikan
 * event loop 19–24 dtk (lonjakan 42–53 dtk sesudah tiap restart, karena job ini runImmediately). Diukur dingin di server:
 * ±72 µs/baris, potongan 2 j terberat 851 ms → 30 mnt ≈ 200 ms. Urutan baris SAMA dengan
 * `ORDER BY ts` lama lewat idx_dt_tape_ts: (ts, rowid) — `id` adalah rowid. Potongan terakhir tanpa batas atas (ts ≥ a),
 * persis seperti `ts >= ?` lama.
 */
export async function bacaTapeBertahap(sejak: number, nowMs: number, napas: () => Promise<void>, langkahMs = 30 * 60_000): Promise<BarisTape[]> {
  const db = getDb();
  const kolom = "SELECT ts, chain, token, wallet_chain w, handle h, side s, usd u, mcap m FROM dt_tape";
  const potong = db.prepare(`${kolom} WHERE kind = 'swap' AND ts >= ? AND ts < ? ORDER BY ts, id`);
  const ekor = db.prepare(`${kolom} WHERE kind = 'swap' AND ts >= ? ORDER BY ts, id`);
  const out: BarisTape[] = [];
  let a = sejak;
  for (; a + langkahMs <= nowMs; a += langkahMs) {
    for (const r of potong.all(a, a + langkahMs) as BarisTape[]) out.push(r);
    await napas();
  }
  for (const r of ekor.all(a) as BarisTape[]) out.push(r);
  return out;
}

export async function pemimpinTick(nowMs = Date.now()): Promise<{ n: number; masuk: string[]; keluar: string[] }> {
  const cfg = getConfig().pemimpin;
  const napas = buatNapas();
  const rows = await bacaTapeBertahap(nowMs - cfg.jendelaHari * 86_400_000, nowMs, napas);
  const { pemimpin, base2x, baseMed } = pilihPemimpin(await observasiBertahap(rows, nowMs, napas));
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
