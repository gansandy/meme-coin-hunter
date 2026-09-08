// Riset: pembelian KECIL (< $500) trader terpantau di awal token — apakah diikuti pump? Bandingkan dengan
// pembelian BESAR. Sumber: fomo_wallet_tx (beli terverifikasi on-chain) + candle 1 mnt GMGN. Hanya membaca.
//   cd /opt/memehunter && npx tsx src2/alat/riset-beli-kecil.ts [chain=robinhood] [horizonJam=6]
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
async function kline(address: string, dari: number, sampai: number): Promise<Candle[]> {
  const u = `https://openapi.gmgn.ai/v1/market/token_kline?chain=${CH[chain]}&address=${address}&resolution=1m&from=${dari}&to=${sampai}&timestamp=${Math.floor(Date.now() / 1000)}&client_id=${crypto.randomUUID()}`;
  for (let coba = 0; coba < 3; coba++) {
    try {
      const j = (await (await fetch(u, { headers: { "X-APIKEY": key } })).json()) as { code?: number; data?: { list?: Array<Record<string, unknown>> } | Array<Record<string, unknown>> };
      const list = Array.isArray(j.data) ? j.data : j.data?.list ?? [];
      return list.map((c) => ({ t: Number(c.time), o: Number(c.open), h: Number(c.high), l: Number(c.low), c: Number(c.close) })).filter((c) => c.c > 0).sort((a, b) => a.t - b.t);
    } catch { await tidur(1500); }
  }
  return [];
}
async function candlesHorizon(address: string, mulai: number): Promise<Candle[]> {
  const out: Candle[] = [];
  const akhir = mulai + horizonJam * 3600_000;
  for (let a = mulai - 10 * 60_000; a < akhir; a += 240 * 60_000) {
    const p = await kline(address, a, Math.min(a + 240 * 60_000, akhir));
    for (const c of p) if (!out.some((x) => x.t === c.t)) out.push(c);
    await tidur(350);
  }
  return out.sort((a, b) => a.t - b.t);
}

interface Beli { ts: number; wallet: string; handle: string; usd: number; harga: number | null }
interface Event {
  token: string; symbol: string | null; ts: number; handle: string; usd: number; kelas: "kecil" | "besar";
  sentuhanPertama: boolean; // beli pertama oleh wallet terpantau mana pun pada token ini
  nBeliKecilSebelum: number; // trader lain yang sudah beli kecil dalam 60 mnt sebelum event ini
  tambahBesar: boolean; // handle sama menambah ≥ $500 dalam 60 mnt sesudahnya
  konfluensi15: number; // handle berbeda yang beli dalam 15 mnt sesudah event
  p0: number; maks1h: number; maks3h: number; maksH: number; menit2x: number | null; menit3x: number | null; menit5x: number | null; menit10x: number | null;
  mae: number; // penurunan terdalam (close) sebelum puncak, sebagai kelipatan p0
  akhirH: number; // harga close di akhir horizon / p0
  sim: Record<string, number>; // PnL per $1 modal
}

interface Aturan { nama: string; tp: Array<{ naik: number; porsi: number }>; sl: number | null; trailing: number | null; trailingSetelahTp: number; tsMenit: number }
const ATURAN: Aturan[] = [
  { nama: "TP500 SL50 ts6h", tp: [{ naik: 500, porsi: 1 }], sl: 50, trailing: null, trailingSetelahTp: 99, tsMenit: horizonJam * 60 },
  { nama: "TP500 tanpaSL ts6h", tp: [{ naik: 500, porsi: 1 }], sl: null, trailing: null, trailingSetelahTp: 99, tsMenit: horizonJam * 60 },
  { nama: "TP200 SL50 ts6h", tp: [{ naik: 200, porsi: 1 }], sl: 50, trailing: null, trailingSetelahTp: 99, tsMenit: horizonJam * 60 },
  { nama: "2x jual50 lalu trailing50 SL50", tp: [{ naik: 100, porsi: 0.5 }], sl: 50, trailing: 50, trailingSetelahTp: 1, tsMenit: horizonJam * 60 },
  { nama: "F4 (43/130 trailing35 SL35 ts4h)", tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 2, tsMenit: 240 },
];
function simulasi(entry: number, candles: Candle[], mulai: number, a: Aturan): number {
  let qty = 1 / entry; let kas = 0; let tpIdx = 0; let puncak = entry; let trailingAktif = false;
  const slHarga = a.sl !== null ? entry * (1 - a.sl / 100) : null;
  const batas = mulai + a.tsMenit * 60_000;
  let terakhir = entry;
  for (const c of candles) {
    if (c.t <= mulai) continue;
    if (c.t > batas) break;
    terakhir = c.c;
    if (slHarga !== null && !trailingAktif && c.c <= slHarga) { kas += qty * Math.min(slHarga, c.c); return kas - 1; }
    while (tpIdx < a.tp.length && c.c >= entry * (1 + a.tp[tpIdx]!.naik / 100)) {
      const target = entry * (1 + a.tp[tpIdx]!.naik / 100) * 0.98;
      kas += qty * a.tp[tpIdx]!.porsi * target; qty *= 1 - a.tp[tpIdx]!.porsi; tpIdx++;
      if (a.trailing !== null && tpIdx >= a.trailingSetelahTp) trailingAktif = true;
    }
    if (c.c > puncak) puncak = c.c;
    if (trailingAktif && a.trailing !== null) {
      const trail = Math.max(puncak * (1 - a.trailing / 100), entry * 1.05);
      if (c.c <= trail) { kas += qty * trail; return kas - 1; }
    }
    if (qty <= 1e-12) return kas - 1;
  }
  kas += qty * terakhir;
  return kas - 1;
}

(async () => {
  const sejak = Date.now() - 7 * 86400e3;
  const batasBaru = Date.now() - horizonJam * 3600_000;
  const rows = db.prepare(`SELECT f.ts, f.wallet, f.handle, f.usd, f.harga_efektif AS harga, f.token_address AS token, t.symbol
      FROM fomo_wallet_tx f LEFT JOIN tokens t ON t.chain = f.chain AND lower(t.address) = lower(f.token_address)
      WHERE f.chain = ? AND f.verifikasi = 'beli' AND f.usd > 0 AND f.ts > ? ORDER BY f.ts`).all(chain, sejak) as Array<Beli & { token: string; symbol: string | null }>;
  const perToken = new Map<string, Array<Beli & { token: string; symbol: string | null }>>();
  for (const r of rows) { const k = r.token.toLowerCase(); (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(r); }
  // Event = beli PERTAMA tiap handle pada tiap token (ukuran = jumlah beli handle itu dalam 2 mnt pertama, karena
  // satu order sering terpecah beberapa tx)
  const events: Event[] = [];
  let tokenDiproses = 0; const tokenTotal = [...perToken.keys()].filter((k) => perToken.get(k)![0]!.ts <= batasBaru).length;
  console.log(`token: ${perToken.size} (dengan horizon penuh ${horizonJam} jam: ${tokenTotal}), beli: ${rows.length}`);
  for (const [token, list] of perToken) {
    const pertama = list[0]!;
    if (pertama.ts > batasBaru) continue;
    const perHandle = new Map<string, Array<Beli & { symbol: string | null }>>();
    for (const b of list) (perHandle.get(b.handle) ?? perHandle.set(b.handle, []).get(b.handle)!).push(b);
    const candles = await candlesHorizon(token, pertama.ts);
    tokenDiproses++;
    if (tokenDiproses % 25 === 0) console.log(`  … ${tokenDiproses}/${tokenTotal} token`);
    if (candles.length < 5) continue;
    for (const [handle, bs] of perHandle) {
      const e0 = bs[0]!;
      if (e0.ts > batasBaru) continue;
      const usd = bs.filter((b) => b.ts - e0.ts <= 2 * 60_000).reduce((s, b) => s + b.usd, 0);
      const cIdx = candles.findIndex((c) => c.t + 60_000 > e0.ts);
      if (cIdx < 0) continue;
      const c0 = candles[cIdx]!;
      const p0 = c0.c > 0 ? c0.c : (e0.harga ?? 0);
      if (!(p0 > 0)) continue;
      const maju = candles.slice(cIdx + 1).filter((c) => c.t <= e0.ts + horizonJam * 3600_000);
      if (maju.length < 3) continue;
      const maksSampai = (jam: number) => Math.max(p0, ...maju.filter((c) => c.t <= e0.ts + jam * 3600_000).map((c) => c.h)) / p0;
      const menitKe = (x: number) => { const c = maju.find((c) => c.h >= p0 * x); return c ? Math.round((c.t - e0.ts) / 60_000) : null; };
      const iPuncak = maju.reduce((bi, c, i) => (c.h > maju[bi]!.h ? i : bi), 0);
      const mae = Math.min(p0, ...maju.slice(0, iPuncak + 1).map((c) => c.c)) / p0;
      const entry = p0 * 1.03;
      const sim: Record<string, number> = {};
      for (const a of ATURAN) sim[a.nama] = simulasi(entry, candles, e0.ts, a);
      const lain = list.filter((b) => b.handle !== handle);
      events.push({
        token, symbol: e0.symbol, ts: e0.ts, handle, usd, kelas: usd < 500 ? "kecil" : "besar",
        sentuhanPertama: e0.ts === pertama.ts,
        nBeliKecilSebelum: new Set(lain.filter((b) => b.ts < e0.ts && e0.ts - b.ts <= 60 * 60_000 && b.usd < 500).map((b) => b.handle)).size,
        tambahBesar: bs.some((b) => b.ts > e0.ts + 2 * 60_000 && b.ts - e0.ts <= 60 * 60_000 && b.usd >= 500),
        konfluensi15: new Set(lain.filter((b) => b.ts > e0.ts && b.ts - e0.ts <= 15 * 60_000).map((b) => b.handle)).size,
        p0, maks1h: maksSampai(1), maks3h: maksSampai(3), maksH: maksSampai(horizonJam),
        menit2x: menitKe(2), menit3x: menitKe(3), menit5x: menitKe(5), menit10x: menitKe(10),
        mae, akhirH: maju[maju.length - 1]!.c / p0, sim,
      });
    }
  }
  fs.writeFileSync(`data/riset-beli-kecil-${chain}.json`, JSON.stringify({ dibuat: Date.now(), chain, horizonJam, events }, null, 1));
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
  const pct = (xs: boolean[]) => xs.length ? `${Math.round((xs.filter(Boolean).length / xs.length) * 100)}%` : "-";
  const ringkas = (nama: string, es: Event[]) => {
    if (es.length === 0) return;
    const baris = [`${nama.padEnd(44)} n=${String(es.length).padStart(4)} | ≥2x ${pct(es.map((e) => e.maksH >= 2)).padStart(4)} ≥3x ${pct(es.map((e) => e.maksH >= 3)).padStart(4)} ≥5x ${pct(es.map((e) => e.maksH >= 5)).padStart(4)} ≥10x ${pct(es.map((e) => e.maksH >= 10)).padStart(4)} | maks med ${med(es.map((e) => e.maksH)).toFixed(2)}x | akhir med ${med(es.map((e) => e.akhirH)).toFixed(2)}x | MAE med ${med(es.map((e) => e.mae)).toFixed(2)}x`];
    for (const a of ATURAN) { const v = es.map((e) => e.sim[a.nama] ?? 0); baris.push(`    ${a.nama.padEnd(34)} PnL/$1 rata ${(v.reduce((s, x) => s + x, 0) / v.length).toFixed(3).padStart(7)} | menang ${pct(v.map((x) => x > 0))}`); }
    console.log(baris.join("\n"));
  };
  console.log(`\n=== ${chain}, horizon ${horizonJam} jam, event = beli pertama tiap trader per token (harga = close candle menit beli, entry +3%) ===`);
  ringkas("SEMUA", events);
  ringkas("KECIL (< $500)", events.filter((e) => e.kelas === "kecil"));
  ringkas("BESAR (≥ $500)", events.filter((e) => e.kelas === "besar"));
  ringkas("KECIL & sentuhan pertama", events.filter((e) => e.kelas === "kecil" && e.sentuhanPertama));
  ringkas("BESAR & sentuhan pertama", events.filter((e) => e.kelas === "besar" && e.sentuhanPertama));
  ringkas("KECIL lalu ditambah >=$500 (60 mnt)", events.filter((e) => e.kelas === "kecil" && e.tambahBesar));
  ringkas("KECIL tanpa tambahan", events.filter((e) => e.kelas === "kecil" && !e.tambahBesar));
  ringkas("KECIL + konfluensi >=1 trader lain 15 mnt", events.filter((e) => e.kelas === "kecil" && e.konfluensi15 >= 1));
  ringkas("KECIL, sudah ada >=1 beli kecil lain sebelumnya", events.filter((e) => e.kelas === "kecil" && e.nBeliKecilSebelum >= 1));
  ringkas("KECIL < $100", events.filter((e) => e.usd < 100));
  ringkas("KECIL $100-500", events.filter((e) => e.usd >= 100 && e.usd < 500));
  console.log("\n=== per trader (beli KECIL, n >= 8) ===");
  const handles = [...new Set(events.map((e) => e.handle))];
  for (const h of handles) { const es = events.filter((e) => e.handle === h && e.kelas === "kecil"); if (es.length >= 8) ringkas(`${h} kecil`, es); }
  console.log("\n=== per trader (beli BESAR, n >= 8) ===");
  for (const h of handles) { const es = events.filter((e) => e.handle === h && e.kelas === "besar"); if (es.length >= 8) ringkas(`${h} besar`, es); }
  console.log("\nwaktu ke 2x (median menit, event yang mencapai):", med(events.filter((e) => e.menit2x !== null).map((e) => e.menit2x!)), "| ke 5x:", med(events.filter((e) => e.menit5x !== null).map((e) => e.menit5x!)));
  process.exit(0);
})();
