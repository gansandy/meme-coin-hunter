import { getDb, kvGet, kvSet } from "../db/database.js";
import { getSnapshots, getTokenById } from "../db/repos.js";
import { logger } from "../util/logger.js";

// ============================================================================
// BUKU SINYAL + FASE TOKEN + "SUDAH TERLAMBAT?" (kerangka user 4 Sep 2026):
//   1. WHAT'S CHANGING RIGHT NOW?  → tiap sinyal dari sumber mana pun dicatat di tabel `sinyal`
//   2. IS THE CHANGE HIGH-QUALITY? → gerbang (tidak di sini)
//   3. IS IT TOO LATE ALREADY?     → terlambat(): harga sudah ≥ 2,5× harga saat sinyal PERTAMA,
//                                    atau sinyal pertama lebih dari 6 jam lalu
// Fase per token: tenang → tidak_biasa (sinyal pertama) → akselerasi (≥2 sumber berbeda dalam
// 2 jam, atau runner ≥ 70) → terkonfirmasi (lolos gerbang → proposal) → dieksekusi (posisi).
// Pelabelan hasil (tiap jam): hasil 1/6/24 jam & puncak/dasar 6 jam dari snapshot → papan mutu
// per sumber ("sumber mana yang benar-benar mendahului kenaikan?").
// ============================================================================

export type Fase = "tenang" | "tidak_biasa" | "akselerasi" | "terkonfirmasi" | "dieksekusi";

export interface FaseToken {
  fase: Fase;
  sejak: number;
  pertama: { pada: number; harga: number | null; mcap: number | null; sumber: string };
  sumber: Array<{ s: string; pada: number }>;
}

const URUTAN: Fase[] = ["tenang", "tidak_biasa", "akselerasi", "terkonfirmasi", "dieksekusi"];

export function bacaFase(tokenId: number): FaseToken | null {
  const v = kvGet(`fase_${tokenId}`);
  if (!v) return null;
  try { return JSON.parse(v) as FaseToken; } catch { return null; }
}

function naikkan(f: FaseToken, ke: Fase): void {
  if (URUTAN.indexOf(ke) > URUTAN.indexOf(f.fase)) { f.fase = ke; f.sejak = Date.now(); }
}

export function terlambat(tokenId: number): { ya: boolean; alasan: string | null; kaliSejakPertama: number | null; menitSejakPertama: number | null } {
  const f = bacaFase(tokenId);
  const t = getTokenById(tokenId);
  if (!f || !t) return { ya: false, alasan: null, kaliSejakPertama: null, menitSejakPertama: null };
  const menit = (Date.now() - f.pertama.pada) / 60e3;
  const kali = f.pertama.harga && t.price_usd ? t.price_usd / f.pertama.harga : null;
  if (kali !== null && kali >= 2.5) return { ya: true, alasan: `harga sudah ${kali.toFixed(1)}× sejak sinyal pertama (${f.pertama.sumber}, ${Math.round(menit)} mnt lalu)`, kaliSejakPertama: kali, menitSejakPertama: menit };
  if (menit > 6 * 60) return { ya: true, alasan: `sinyal pertama sudah ${(menit / 60).toFixed(1)} jam lalu (${f.pertama.sumber}) — gelombangnya mungkin lewat`, kaliSejakPertama: kali, menitSejakPertama: menit };
  // CROWDING (poin 4 tesis RH): FOMO sudah ramai — ≥4 trader copyfomo terpantau sudah membeli
  // dalam 2 jam dan harga ≥1,5× sejak sinyal pertama → nilai sebagai entry turun
  const ramai = (getDb().prepare("SELECT COUNT(DISTINCT handle) AS n FROM kol_alert WHERE ca = ? AND arah = 'beli' AND pada > ?").get(t.address.toLowerCase(), Date.now() - 2 * 3600e3) as { n: number }).n;
  if (ramai >= 4 && kali !== null && kali >= 1.5) return { ya: true, alasan: `crowded: ${ramai} trader copyfomo sudah beli dalam 2 jam dan harga ${kali.toFixed(1)}× sejak sinyal pertama`, kaliSejakPertama: kali, menitSejakPertama: menit };
  return { ya: false, alasan: null, kaliSejakPertama: kali, menitSejakPertama: menit };
}

export function catatSinyal(p: { tokenId: number; sumber: string; kekuatan?: number | null; detail?: string | null; faseKe?: Fase }): void {
  try {
    const t = getTokenById(p.tokenId);
    if (!t) return;
    const now = Date.now();
    // fase
    let f = bacaFase(p.tokenId);
    const sumberDasar = p.sumber.split(":")[0]!;
    if (!f || now - f.pertama.pada > 24 * 3600e3) {
      f = { fase: "tidak_biasa", sejak: now, pertama: { pada: now, harga: t.price_usd, mcap: t.mcap_usd, sumber: p.sumber }, sumber: [] };
    }
    f.sumber = f.sumber.filter((s) => now - s.pada <= 2 * 3600e3);
    f.sumber.push({ s: sumberDasar, pada: now });
    const berbeda = new Set(f.sumber.map((s) => s.s)).size;
    if (berbeda >= 2 || (sumberDasar === "runner" && (p.kekuatan ?? 0) >= 70)) naikkan(f, "akselerasi");
    if (p.faseKe) naikkan(f, p.faseKe);
    kvSet(`fase_${p.tokenId}`, JSON.stringify(f));
    const late = terlambat(p.tokenId);
    getDb()
      .prepare(
        `INSERT INTO sinyal (pada, token_id, sumber, kekuatan, detail, harga, mcap_usd, liq_usd, umur_menit, fase, terlambat)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(now, p.tokenId, p.sumber, p.kekuatan ?? null, (p.detail ?? "").slice(0, 400), t.price_usd, t.mcap_usd, t.liquidity_usd,
        t.pair_created_at ? (now - t.pair_created_at) / 60e3 : null, f.fase, late.ya ? 1 : 0);
  } catch (err) {
    logger.warn({ err: String(err) }, "catatSinyal gagal");
  }
}

// Label hasil sesudah sinyal dari snapshot. Dipanggil tiap jam; baris dilabel bertahap
// (1 jam dulu, lalu 6, lalu 24) dan ditutup setelah 24 jam.
export function labelSinyalTick(): void {
  const db = getDb();
  const now = Date.now();
  const rows = db
    .prepare("SELECT id, token_id, pada, harga FROM sinyal WHERE dilabel_pada IS NULL AND pada <= ? AND harga > 0 ORDER BY pada LIMIT 800")
    .all(now - 3600e3) as Array<{ id: number; token_id: number; pada: number; harga: number }>;
  const up = db.prepare("UPDATE sinyal SET hasil_1j = ?, hasil_6j = ?, hasil_24j = ?, maks_6j = ?, min_6j = ?, dilabel_pada = ? WHERE id = ?");
  let n = 0, selesai = 0;
  const cache = new Map<number, ReturnType<typeof getSnapshots>>();
  for (const r of rows) {
    let snaps = cache.get(r.token_id);
    if (!snaps) { snaps = getSnapshots(r.token_id, r.pada); cache.set(r.token_id, snaps); }
    const sesudah = snaps.filter((s) => s.ts > r.pada && (s.price_usd ?? 0) > 0);
    if (sesudah.length === 0) continue;
    const pada = (jam: number) => {
      const target = r.pada + jam * 3600e3;
      if (now < target) return null;
      const dekat = sesudah.filter((s) => s.ts <= target + 20 * 60e3).pop();
      return dekat ? (dekat.price_usd ?? 0) / r.harga : null;
    };
    const enamJam = sesudah.filter((s) => s.ts <= r.pada + 6 * 3600e3);
    const maks6 = enamJam.length ? Math.max(...enamJam.map((s) => (s.price_usd ?? 0) / r.harga)) : null;
    const min6 = enamJam.length ? Math.min(...enamJam.map((s) => (s.price_usd ?? 0) / r.harga)) : null;
    const h24 = pada(24);
    const tutup = h24 !== null || now - r.pada > 30 * 3600e3;
    up.run(pada(1), pada(6), h24, maks6, min6, tutup ? now : null, r.id);
    n++; if (tutup) selesai++;
  }
  if (n > 0) logger.info(`Label sinyal: ${n} baris diperbarui, ${selesai} selesai (24 jam)`);
}

export interface BarisPapan { sumber: string; n: number; dilabel: number; tp30Pct: number | null; x2Pct: number | null; sl35Pct: number | null; median6j: number | null; terlambatPct: number | null }

// Papan mutu per sumber: dari sinyal yang sudah punya data 6 jam
export function papanSinyal(hari = 7): BarisPapan[] {
  const rows = getDb()
    .prepare(
      `SELECT sumber, COUNT(*) AS n, SUM(maks_6j IS NOT NULL) AS dilabel,
              AVG(CASE WHEN maks_6j IS NOT NULL THEN (maks_6j >= 1.3) END) AS tp30,
              AVG(CASE WHEN maks_6j IS NOT NULL THEN (maks_6j >= 2) END) AS x2,
              AVG(CASE WHEN min_6j IS NOT NULL THEN (min_6j <= 0.65) END) AS sl35,
              AVG(terlambat) AS terlambat
       FROM sinyal WHERE pada > ? GROUP BY sumber ORDER BY n DESC`,
    )
    .all(Date.now() - hari * 864e5) as Array<{ sumber: string; n: number; dilabel: number; tp30: number | null; x2: number | null; sl35: number | null; terlambat: number | null }>;
  const med = (sumber: string): number | null => {
    const v = (getDb().prepare("SELECT hasil_6j v FROM sinyal WHERE sumber = ? AND hasil_6j IS NOT NULL AND pada > ? ORDER BY hasil_6j").all(sumber, Date.now() - hari * 864e5) as Array<{ v: number }>).map((x) => x.v);
    return v.length ? v[Math.floor(v.length / 2)]! : null;
  };
  const pct = (x: number | null) => (x === null ? null : Math.round(x * 100));
  return rows.map((r) => ({ sumber: r.sumber, n: r.n, dilabel: r.dilabel, tp30Pct: pct(r.tp30), x2Pct: pct(r.x2), sl35Pct: pct(r.sl35), median6j: med(r.sumber), terlambatPct: pct(r.terlambat) }));
}
