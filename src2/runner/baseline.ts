// BASELINE PERSENTIL PER CHAIN × BUCKET MCAP (10 Sep 2026, rencana cari-runner §2; PDF Mage: "relative percentile,
// bukan angka absolut — current volume vs same-mcap tokens last 30 days").
// hitungBaseline()/sampelDariDeret() MURNI (dipakai backtest dengan baseline ROLLING: hanya sampel ≤ ts).
// runnerBaselineTick() DB saja (job harian): mikro_token 30 hari → tabel runner_baseline. Sebelum n ≥ MIN_N_BASELINE
// (2.000 token-menit) skorMasuk memakai ambang tetap (dicatat di catatan skor).
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { metrikJendela, muatDeretToken, type DeretToken } from "./metrik.js";
import { bucketMcap, METRIK_BASELINE, MIN_N_BASELINE, type BaselineChain, type MetrikBaseline, type PersentilBaseline } from "./skorMasuk.js";

export interface SampelBaseline { chain: string; bucket: string; ts: number; nilai: Partial<Record<MetrikBaseline, number>> }

/** Sampel tiap `langkahMenit` dari deret satu token (mcapPada = mcap terdekat untuk bucket; null → bucket "semua" saja). */
export function sampelDariDeret(chain: string, deret: DeretToken, mcapPada: (ts: number) => number | null, langkahMenit = 5, dariTs = -Infinity, sampaiTs = Infinity): SampelBaseline[] {
  const out: SampelBaseline[] = [];
  let terakhir = -Infinity;
  for (const m of deret.mikro) {
    if (m.ts < dariTs || m.ts > sampaiTs || m.ts - terakhir < langkahMenit * 60_000) continue;
    terakhir = m.ts;
    const j = metrikJendela(deret, m.ts, 15);
    if (j.nBaris < 5) continue;
    const nilai: Partial<Record<MetrikBaseline, number>> = {};
    if (j.volPctLiq !== null) nilai.volPctLiq15 = j.volPctLiq;
    if (j.netFlowPctLiq !== null) nilai.netFlowPctLiq15 = j.netFlowPctLiq;
    if (j.responHarga !== null) nilai.responHarga15 = j.responHarga;
    nilai.pembeliUnik15 = j.pembeliUnik;
    if (j.liqRata !== null) nilai.liq = j.liqRata;
    out.push({ chain, bucket: bucketMcap(mcapPada(m.ts)), ts: m.ts, nilai });
  }
  return out;
}

function persentil(urut: number[], p: number): number {
  if (urut.length === 0) return 0;
  const i = (urut.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return urut[lo]! + (urut[hi]! - urut[lo]!) * (i - lo);
}

/** chain → bucket ("<100k" | "100k-1jt" | ">1jt" | "semua") → metrik → persentil. Bucket "semua" memuat seluruh sampel chain. */
export function hitungBaseline(sampel: SampelBaseline[], sampaiTs = Infinity): Record<string, BaselineChain> {
  const kumpul = new Map<string, number[]>(); // chain|bucket|metrik → nilai
  for (const s of sampel) {
    if (s.ts > sampaiTs) continue;
    for (const mtr of METRIK_BASELINE) {
      const v = s.nilai[mtr];
      if (v === undefined) continue;
      for (const b of [s.bucket, "semua"]) {
        if (b === "semua" && s.bucket === "semua") continue;
        const kunci = `${s.chain}|${b}|${mtr}`;
        const arr = kumpul.get(kunci) ?? []; arr.push(v); kumpul.set(kunci, arr);
      }
      if (s.bucket === "semua") { const kunci = `${s.chain}|semua|${mtr}`; const arr = kumpul.get(kunci) ?? []; arr.push(v); kumpul.set(kunci, arr); }
    }
  }
  const out: Record<string, BaselineChain> = {};
  for (const [kunci, arr] of kumpul) {
    const [chain, bucket, mtr] = kunci.split("|") as [string, string, MetrikBaseline];
    arr.sort((a, b) => a - b);
    const p: PersentilBaseline = { p10: persentil(arr, 0.1), p25: persentil(arr, 0.25), p50: persentil(arr, 0.5), p75: persentil(arr, 0.75), p90: persentil(arr, 0.9), n: arr.length };
    ((out[chain] ??= {})[bucket] ??= {})[mtr] = p;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// SISI DB
// ---------------------------------------------------------------------------------------------
const cache = new Map<string, { pada: number; b: BaselineChain | null }>();

/** Baseline satu chain dari tabel runner_baseline (cache 10 menit). null bila belum ada baris. */
export function muatBaseline(chain: string): BaselineChain | null {
  const c = cache.get(chain);
  if (c && Date.now() - c.pada < 10 * 60_000) return c.b;
  let b: BaselineChain | null = null;
  try {
    const rows = getDb().prepare("SELECT bucket, metrik, p10, p25, p50, p75, p90, n FROM runner_baseline WHERE chain = ?").all(chain) as Array<{ bucket: string; metrik: MetrikBaseline; p10: number; p25: number; p50: number; p75: number; p90: number; n: number }>;
    if (rows.length) { b = {}; for (const r of rows) (b[r.bucket] ??= {})[r.metrik] = { p10: r.p10, p25: r.p25, p50: r.p50, p75: r.p75, p90: r.p90, n: r.n }; }
  } catch (err) { logger.debug({ err: String(err) }, "runner_baseline belum ada"); }
  cache.set(chain, { pada: Date.now(), b });
  return b;
}

/** Job harian "runner-baseline": mikro_token 30 hari per chain → runner_baseline. DB saja. */
export async function runnerBaselineTick(): Promise<{ chain: string; n: number }[]> {
  const cfg = getConfig();
  const chains = [...new Set([...cfg.runnerWatch.chains, ...cfg.mikro.chains])];
  const db = getDb();
  const now = Date.now();
  const sejak = now - 30 * 864e5;
  const hasil: { chain: string; n: number }[] = [];
  const qMcap = db.prepare("SELECT ts, mcap_usd FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND mcap_usd > 0 AND mcap_usd < 1e9 ORDER BY ts");
  for (const chain of chains) {
    const ids = (db.prepare("SELECT DISTINCT m.token_id AS id FROM mikro_token m JOIN tokens t ON t.id = m.token_id WHERE t.chain = ? AND m.ts > ?").all(chain, sejak) as Array<{ id: number }>).map((r) => r.id);
    const sampel: SampelBaseline[] = [];
    for (const id of ids) {
      const deret = muatDeretToken(id, sejak, now);
      const mcaps = qMcap.all(id, sejak - 3600e3, now) as Array<{ ts: number; mcap_usd: number }>;
      const mcapPada = (ts: number): number | null => { let best: { ts: number; mcap_usd: number } | null = null; for (const r of mcaps) if (Math.abs(r.ts - ts) <= 2 * 3600e3 && (!best || Math.abs(r.ts - ts) < Math.abs(best.ts - ts))) best = r; return best ? best.mcap_usd : null; };
      sampel.push(...sampelDariDeret(chain, deret, mcapPada));
    }
    const b = hitungBaseline(sampel)[chain] ?? {};
    const up = db.prepare("INSERT OR REPLACE INTO runner_baseline (chain, bucket, metrik, p10, p25, p50, p75, p90, n, dihitung_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const tx = db.transaction(() => {
      for (const [bucket, per] of Object.entries(b)) for (const [mtr, p] of Object.entries(per)) if (p) up.run(chain, bucket, mtr, p.p10, p.p25, p.p50, p.p75, p.p90, p.n, now);
    });
    tx();
    cache.delete(chain);
    const n = b.semua?.volPctLiq15?.n ?? 0;
    hasil.push({ chain, n });
    logger.info(`runner-baseline ${chain}: ${ids.length} token, ${sampel.length} sampel (n semua ${n}${n < MIN_N_BASELINE ? ` < ${MIN_N_BASELINE} → skor masih memakai ambang tetap` : ""})`);
  }
  return hasil;
}
