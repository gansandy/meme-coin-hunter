// Riset lanjutan: TP cepat (jual semua di +20…+150%) untuk "ikut beli trader terpantau" — grid TP × SL × time stop.
// Perbaikan dari riset-beli-kecil (audit 6 Sep): candle diambil per jendela event (horizon penuh untuk trader
// bukan-pertama), token tanpa candle dihitung & disajikan sebagai −100% (baris "pesimis"), trailing tidak dipakai,
// TP diuji pada CLOSE (konservatif) dan pada HIGH (batas atas), SL terisi min(SL, close). Cache candle di data/cache-candle.
//   cd /opt/memehunter && npx tsx src2/alat/riset-tp-grid.ts [chain=robinhood] [horizonJam=6]
import crypto from "node:crypto";
import fs from "node:fs";
import { loadConfig, getConfig } from "../config.js";
import { getDb } from "../db/database.js";

loadConfig();
const db = getDb();
const chain = process.argv[2] ?? "robinhood";
const horizonJam = Number(process.argv[3] ?? 6);
const key = getConfig().sumberData.gmgnApiKey ?? "";
const CH: Record<string, string> = { robinhood: "robinhood", bsc: "bsc", base: "base", solana: "sol" };
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
interface Candle { t: number; o: number; h: number; l: number; c: number }
const DIR = "data/cache-candle";
fs.mkdirSync(DIR, { recursive: true });

async function kline(address: string, dari: number, sampai: number): Promise<Candle[]> {
  const u = `https://openapi.gmgn.ai/v1/market/token_kline?chain=${CH[chain]}&address=${address}&resolution=1m&from=${dari}&to=${sampai}&timestamp=${Math.floor(Date.now() / 1000)}&client_id=${crypto.randomUUID()}`;
  for (let coba = 0; coba < 3; coba++) {
    try {
      const j = (await (await fetch(u, { headers: { "X-APIKEY": key } })).json()) as { data?: { list?: Array<Record<string, unknown>> } | Array<Record<string, unknown>> };
      const list = Array.isArray(j.data) ? j.data : j.data?.list ?? [];
      return list.map((c) => ({ t: Number(c.time), o: Number(c.open), h: Number(c.high), l: Number(c.low), c: Number(c.close) })).filter((c) => c.c > 0).sort((a, b) => a.t - b.t);
    } catch { await tidur(1500); }
  }
  return [];
}
/** Candle token dari `dari` sampai `sampai` (cache per token; jendela yang belum ada diambil per potongan 240 mnt). */
async function candlesToken(address: string, dari: number, sampai: number): Promise<Candle[]> {
  const f = `${DIR}/${chain}-${address.toLowerCase()}.json`;
  let cache: { dari: number; sampai: number; candles: Candle[] } | null = null;
  try { cache = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* belum ada */ }
  if (cache && cache.dari <= dari && cache.sampai >= sampai) return cache.candles.filter((c) => c.t >= dari && c.t <= sampai);
  const out: Candle[] = cache?.candles ?? [];
  const mulai = cache ? Math.min(dari, cache.dari) : dari;
  const akhir = cache ? Math.max(sampai, cache.sampai) : sampai;
  for (let a = mulai; a < akhir; a += 240 * 60_000) {
    const b = Math.min(a + 240 * 60_000, akhir);
    if (cache && a >= cache.dari && b <= cache.sampai) continue;
    const p = await kline(address, a, b);
    for (const c of p) if (!out.some((x) => x.t === c.t)) out.push(c);
    await tidur(300);
  }
  out.sort((a, b) => a.t - b.t);
  fs.writeFileSync(f, JSON.stringify({ dari: mulai, sampai: akhir, candles: out }));
  return out.filter((c) => c.t >= dari && c.t <= sampai);
}

interface Beli { ts: number; handle: string; usd: number; token: string; symbol: string | null }
interface Event { token: string; symbol: string | null; ts: number; handle: string; usd: number; kelas: "kecil" | "besar"; jenis: "pertama-per-trader" | "pembeli-ke-2"; p0: number; maju: Candle[] }

interface Aturan { tpPct: number; slPct: number | null; tsMenit: number }
function simulasi(entry: number, maju: Candle[], mulai: number, a: Aturan, tpPadaHigh: boolean): { pnl: number; kena: boolean } {
  const target = entry * (1 + a.tpPct / 100);
  const slHarga = a.slPct !== null ? entry * (1 - a.slPct / 100) : null;
  const batas = mulai + a.tsMenit * 60_000;
  let terakhir = entry;
  for (const c of maju) {
    if (c.t > batas) break;
    terakhir = c.c;
    // urutan dalam satu candle: SL dulu (konservatif) bila close menembus SL
    if (slHarga !== null && c.c <= slHarga) return { pnl: Math.min(slHarga, c.c) / entry - 1, kena: false };
    if ((tpPadaHigh ? c.h : c.c) >= target) return { pnl: (target * 0.98) / entry - 1, kena: true };
  }
  return { pnl: terakhir / entry - 1, kena: false };
}

(async () => {
  const sejak = Date.now() - 7 * 86400e3;
  const batasBaru = Date.now() - horizonJam * 3600_000;
  const rows = db.prepare(`SELECT f.ts, f.handle, f.usd, f.token_address AS token, t.symbol
      FROM fomo_wallet_tx f LEFT JOIN tokens t ON t.chain = f.chain AND lower(t.address) = lower(f.token_address)
      WHERE f.chain = ? AND f.verifikasi = 'beli' AND f.usd > 0 AND f.ts > ? ORDER BY f.ts`).all(chain, sejak) as Beli[];
  const perToken = new Map<string, Beli[]>();
  for (const r of rows) { const k = r.token.toLowerCase(); (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(r); }
  const events: Event[] = [];
  let tokenTanpaCandle = 0, eventTanpaCandle = 0, tokenDiproses = 0;
  const tokenTotal = [...perToken.values()].filter((l) => l[0]!.ts <= batasBaru).length;
  console.log(`token ${perToken.size} (beli pertama ≥ ${horizonJam} jam lalu: ${tokenTotal}), beli ${rows.length}`);
  for (const [token, list] of perToken) {
    const pertama = list[0]!;
    if (pertama.ts > batasBaru) continue;
    tokenDiproses++;
    if (tokenDiproses % 50 === 0) console.log(`  … ${tokenDiproses}/${tokenTotal}`);
    // event per trader (beli pertama masing-masing) — hanya yang punya horizon penuh
    const perHandle = new Map<string, Beli[]>();
    for (const b of list) (perHandle.get(b.handle) ?? perHandle.set(b.handle, []).get(b.handle)!).push(b);
    const kandidat: Array<{ e0: Beli; usd: number; jenis: Event["jenis"] }> = [];
    for (const [, bs] of perHandle) {
      const e0 = bs[0]!;
      if (e0.ts > batasBaru) continue;
      kandidat.push({ e0, usd: bs.filter((b) => b.ts - e0.ts <= 2 * 60_000).reduce((s, b) => s + b.usd, 0), jenis: "pertama-per-trader" });
    }
    // pembeli ke-2: trader berbeda yang masuk ≤ 15 mnt setelah beli pertama token (entry di candle pembeli ke-2)
    const kedua = list.find((b) => b.handle !== pertama.handle && b.ts > pertama.ts && b.ts - pertama.ts <= 15 * 60_000);
    if (kedua && kedua.ts <= batasBaru) kandidat.push({ e0: kedua, usd: list.filter((b) => b.handle === pertama.handle && b.ts - pertama.ts <= 2 * 60_000).reduce((s, b) => s + b.usd, 0), jenis: "pembeli-ke-2" });
    if (kandidat.length === 0) continue;
    const dari = Math.min(...kandidat.map((k) => k.e0.ts)) - 10 * 60_000;
    const sampai = Math.max(...kandidat.map((k) => k.e0.ts)) + horizonJam * 3600_000;
    const candles = await candlesToken(token, dari, sampai);
    if (candles.length < 5) { tokenTanpaCandle++; eventTanpaCandle += kandidat.length; continue; }
    for (const k of kandidat) {
      const cIdx = candles.findIndex((c) => c.t + 60_000 > k.e0.ts);
      if (cIdx < 0) { eventTanpaCandle++; continue; }
      const c0 = candles[cIdx]!;
      if (c0.t > k.e0.ts + 5 * 60_000) { eventTanpaCandle++; continue; } // candle pertama jauh sesudah beli = tidak ada perdagangan
      const p0 = c0.c;
      const maju = candles.slice(cIdx + 1).filter((c) => c.t <= k.e0.ts + horizonJam * 3600_000);
      if (maju.length < 3) { eventTanpaCandle++; continue; }
      events.push({ token, symbol: k.e0.symbol, ts: k.e0.ts, handle: k.e0.handle, usd: k.usd, kelas: k.usd < 500 ? "kecil" : "besar", jenis: k.jenis, p0, maju });
    }
  }
  console.log(`event ${events.length} | token tanpa candle ${tokenTanpaCandle} (event ${eventTanpaCandle}) — dianggap −100% pada baris "pesimis"`);

  const TP = [20, 30, 40, 50, 75, 100, 150];
  const SL: Array<number | null> = [30, 50, null];
  const TS = [60, horizonJam * 60];
  const inti = new Set(((db.prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string } | undefined)?.value ? JSON.parse((db.prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string }).value) as string[] : []).map((h) => h.toLowerCase()));
  const intiKecil250 = events.filter((e) => e.jenis === "pertama-per-trader" && inti.has(e.handle.toLowerCase()) && e.usd < 250);
  console.log(`trader inti: ${inti.size}; event inti < $250 dengan candle: ${intiKecil250.length} (${new Set(intiKecil250.map((e) => e.token)).size} token) — event inti < $250 tanpa candle GMGN saat beli TIDAK ikut (tokennya terlalu baru untuk GMGN)`);
  const subsets: Array<[string, Event[]]> = [
    ["TRADER INTI F4, beli KECIL < $250", intiKecil250],
    ["TRADER INTI F4, beli BESAR >= $500 (ukuran F4)", events.filter((e) => e.jenis === "pertama-per-trader" && inti.has(e.handle.toLowerCase()) && e.usd >= 500)],
    ...[...new Set(intiKecil250.map((e) => e.handle))].filter((h) => intiKecil250.filter((e) => e.handle === h).length >= 6).map((h): [string, Event[]] => [`INTI < $250 — ${h}`, intiKecil250.filter((e) => e.handle === h)]),
    ["KECIL (<$500), beli pertama per trader", events.filter((e) => e.jenis === "pertama-per-trader" && e.kelas === "kecil")],
    ["KECIL tanpa NotARandomUser", events.filter((e) => e.jenis === "pertama-per-trader" && e.kelas === "kecil" && e.handle !== "NotARandomUser")],
    ["BESAR (≥$500), beli pertama per trader", events.filter((e) => e.jenis === "pertama-per-trader" && e.kelas === "besar")],
    ["PEMBELI KE-2 (trader lain ≤15 mnt), entry di candle ke-2", events.filter((e) => e.jenis === "pembeli-ke-2")],
  ];
  const rata = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  const bootstrapCI = (es: Event[], f: (e: Event) => number): [number, number] => {
    const perTok = new Map<string, number[]>();
    for (const e of es) (perTok.get(e.token) ?? perTok.set(e.token, []).get(e.token)!).push(f(e));
    const toks = [...perTok.values()];
    const hasil: number[] = [];
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 400; i++) {
      const s: number[] = [];
      for (let j = 0; j < toks.length; j++) s.push(...toks[Math.floor(rnd() * toks.length)]!);
      hasil.push(rata(s));
    }
    hasil.sort((a, b) => a - b);
    return [hasil[Math.floor(hasil.length * 0.025)]!, hasil[Math.floor(hasil.length * 0.975)]!];
  };
  for (const [nama, es] of subsets) {
    if (es.length === 0) continue;
    const nTok = new Set(es.map((e) => e.token)).size;
    console.log(`\n=== ${nama}: n=${es.length} event, ${nTok} token ===`);
    for (const ts of TS) {
      console.log(`--- time stop ${ts} mnt | PnL per $1 (TP pada CLOSE) [menang%] {kena TP%} ; dalam kurung siku kedua: TP pada HIGH`);
      console.log("TP\\SL     " + SL.map((sl) => (sl === null ? "tanpa SL" : `SL${sl}`).padStart(30)).join(""));
      for (const tp of TP) {
        let baris = `+${tp}%`.padEnd(10);
        for (const sl of SL) {
          const a: Aturan = { tpPct: tp, slPct: sl, tsMenit: ts };
          const r = es.map((e) => simulasi(e.p0 * 1.03, e.maju, e.ts, a, false));
          const rh = es.map((e) => simulasi(e.p0 * 1.03, e.maju, e.ts, a, true));
          const sel = `${rata(r.map((x) => x.pnl)).toFixed(3)} [${Math.round((100 * r.filter((x) => x.pnl > 0).length) / r.length)}%] {${Math.round((100 * r.filter((x) => x.kena).length) / r.length)}%} / ${rata(rh.map((x) => x.pnl)).toFixed(3)}`;
          baris += sel.padStart(30);
        }
        console.log(baris);
      }
    }
    // sel terbaik (close, ts penuh) + CI bootstrap per token + versi pesimis
    let best: { tp: number; sl: number | null; pnl: number } | null = null;
    for (const tp of TP) for (const sl of SL) { const a: Aturan = { tpPct: tp, slPct: sl, tsMenit: horizonJam * 60 }; const p = rata(es.map((e) => simulasi(e.p0 * 1.03, e.maju, e.ts, a, false).pnl)); if (!best || p > best.pnl) best = { tp, sl, pnl: p }; }
    if (best) {
      const a: Aturan = { tpPct: best.tp, slPct: best.sl, tsMenit: horizonJam * 60 };
      const ci = bootstrapCI(es, (e) => simulasi(e.p0 * 1.03, e.maju, e.ts, a, false).pnl);
      const nHilang = Math.round((eventTanpaCandle * es.length) / Math.max(1, events.length));
      const pesimis = (best.pnl * es.length - nHilang) / (es.length + nHilang);
      console.log(`sel terbaik (close, ts ${horizonJam} jam): TP+${best.tp}% ${best.sl === null ? "tanpa SL" : "SL" + best.sl} → ${best.pnl.toFixed(3)}/$1, CI95 per token [${ci[0].toFixed(3)}, ${ci[1].toFixed(3)}], pesimis (+${nHilang} event −100%) ${pesimis.toFixed(3)}`);
    }
  }
  process.exit(0);
})();
