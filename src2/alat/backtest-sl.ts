// Backtest: posisi F4/F yang sudah ditutup — simulasi ulang di candle 1 mnt GMGN dengan aturan exit F4,
// DENGAN SL −35% vs TANPA SL (time stop 240 mnt) vs TANPA SL 720 mnt. Hanya membaca DB + API kline (bobot 2/posisi).
//   cd /opt/memehunter && npx tsx src2/alat/backtest-sl.ts [jam=48] [varian=F4]
// Catatan bias: harga masuk paper sebelum 6 Sep 00:40 memakai DexScreener saat alert (bisa jauh di bawah
// harga pool nyata) → semua varian sama-sama optimis; yang dibandingkan adalah SELISIH antar aturan.
import crypto from "node:crypto";
import { loadConfig, getConfig } from "../config.js";
import { getDb } from "../db/database.js";

loadConfig();
const db = getDb();
const jam = Number(process.argv[2] ?? 48);
const varian = process.argv[3] ?? "F4";
const key = getConfig().sumberData.gmgnApiKey ?? "";
const CH: Record<string, string> = { robinhood: "robinhood", bsc: "bsc", base: "base", solana: "sol" };
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Candle { t: number; o: number; h: number; l: number; c: number }
async function kline(chain: string, address: string, dari: number, sampai: number): Promise<Candle[]> {
  const u = `https://openapi.gmgn.ai/v1/market/token_kline?chain=${CH[chain]}&address=${address}&resolution=1m&from=${dari}&to=${sampai}&timestamp=${Math.floor(Date.now() / 1000)}&client_id=${crypto.randomUUID()}`;
  const j = (await (await fetch(u, { headers: { "X-APIKEY": key } })).json()) as { data?: { list?: Array<Record<string, unknown>> } | Array<Record<string, unknown>> };
  const list = Array.isArray(j.data) ? j.data : j.data?.list ?? [];
  return list.map((c) => ({ t: Number(c.time), o: Number(c.open), h: Number(c.high), l: Number(c.low), c: Number(c.close) })).filter((c) => c.c > 0).sort((a, b) => a.t - b.t);
}

interface Aturan { sl: number | null; timeStopMenit: number; nama: string }
function simulasi(entry: number, modal: number, candles: Candle[], mulai: number, a: Aturan): { pnl: number; alasan: string; menit: number } {
  let qty = modal / entry;
  let kas = 0;
  const tps = [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }];
  let tpIdx = 0;
  let puncak = entry;
  let trailingAktif = false;
  const slHarga = a.sl !== null ? entry * (1 - a.sl / 100) : null;
  const trailingPct = 35;
  const batas = mulai + a.timeStopMenit * 60_000;
  for (const c of candles) {
    if (c.t < mulai) continue;
    if (c.t > batas) break;
    // SL (harga penutupan, seperti bot)
    if (slHarga !== null && !trailingAktif && c.c <= slHarga) { kas += qty * Math.min(slHarga, c.c); return { pnl: kas - modal, alasan: "SL", menit: Math.round((c.t - mulai) / 60000) }; }
    // TP bertahap
    while (tpIdx < tps.length && c.c >= entry * (1 + tps[tpIdx]!.naik / 100)) {
      const target = entry * (1 + tps[tpIdx]!.naik / 100) * 0.98;
      kas += qty * tps[tpIdx]!.porsi * target;
      qty *= 1 - tps[tpIdx]!.porsi;
      tpIdx++;
      if (tpIdx === tps.length) trailingAktif = true;
    }
    if (c.c > puncak) puncak = c.c;
    if (trailingAktif) {
      const trail = Math.max(puncak * (1 - trailingPct / 100), entry * 1.12);
      if (c.c <= trail) { kas += qty * trail; return { pnl: kas - modal, alasan: "trailing", menit: Math.round((c.t - mulai) / 60000) }; }
    }
    if (qty <= 1e-12) return { pnl: kas - modal, alasan: "TP selesai", menit: Math.round((c.t - mulai) / 60000) };
  }
  const terakhir = [...candles].reverse().find((c) => c.t <= batas && c.t >= mulai);
  if (!terakhir) return { pnl: 0, alasan: "tanpa candle", menit: 0 };
  kas += qty * terakhir.c;
  return { pnl: kas - modal, alasan: "time stop", menit: a.timeStopMenit };
}

(async () => {
  const rows = db
    .prepare(`SELECT p.id, p.opened_at, p.avg_entry_price, p.capital_usd, p.realized_pnl_usd, p.close_reason, t.symbol, t.chain, t.address
              FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
              WHERE k.value = ? AND p.status IN ('CLOSED','RUG') AND p.opened_at > ? AND p.avg_entry_price > 0 ORDER BY p.opened_at`)
    .all(varian, Date.now() - jam * 3600e3) as Array<{ id: number; opened_at: number; avg_entry_price: number; capital_usd: number; realized_pnl_usd: number; close_reason: string | null; symbol: string; chain: string; address: string }>;
  const aturan: Aturan[] = [
    { sl: 35, timeStopMenit: 240, nama: "SL35+ts240" },
    { sl: null, timeStopMenit: 240, nama: "tanpaSL+ts240" },
    { sl: null, timeStopMenit: 720, nama: "tanpaSL+ts720" },
    { sl: 50, timeStopMenit: 240, nama: "SL50+ts240" },
  ];
  const total: Record<string, { pnl: number; menang: number; n: number; rugiBesar: number }> = {};
  for (const a of aturan) total[a.nama] = { pnl: 0, menang: 0, n: 0, rugiBesar: 0 };
  let nyata = 0;
  const baris: string[] = [];
  for (const r of rows) {
    try {
      // GMGN membatasi jumlah candle per permintaan (hanya yang terbaru) → ambil per potongan 240 menit
      const candles: Candle[] = [];
      for (let mulaiP = r.opened_at - 60_000; mulaiP < r.opened_at + 721 * 60_000; mulaiP += 240 * 60_000) {
        const potongan = await kline(r.chain, r.address, mulaiP, Math.min(mulaiP + 240 * 60_000, r.opened_at + 721 * 60_000));
        for (const c of potongan) if (!candles.some((x) => x.t === c.t)) candles.push(c);
        await tidur(350);
      }
      candles.sort((a, b) => a.t - b.t);
      if (candles.length < 3) { baris.push(`? #${r.id} $${r.symbol}: candle tidak ada`); await tidur(400); continue; }
      nyata += r.realized_pnl_usd ?? 0;
      const hasil = aturan.map((a) => simulasi(r.avg_entry_price, r.capital_usd, candles, r.opened_at, a));
      hasil.forEach((h, i) => { const t = total[aturan[i]!.nama]!; t.pnl += h.pnl; t.n++; if (h.pnl > 0) t.menang++; if (h.pnl < -0.5 * r.capital_usd) t.rugiBesar++; });
      baris.push(`#${r.id} $${String(r.symbol).padEnd(10)} ${r.chain.slice(0, 3)} nyata ${(r.realized_pnl_usd ?? 0).toFixed(1).padStart(6)} (${String(r.close_reason ?? "").slice(0, 14).padEnd(14)}) | ` + hasil.map((h, i) => `${aturan[i]!.nama} ${h.pnl.toFixed(1).padStart(6)} ${h.alasan}@${h.menit}m`).join(" | "));
    } catch (e) { baris.push(`? #${r.id} $${r.symbol}: ${String(e).slice(0, 60)}`); }
    await tidur(400);
  }
  console.log(`Backtest ${varian}, ${jam} jam, ${rows.length} posisi tertutup (modal $${rows[0]?.capital_usd ?? "?"}/posisi). Tanpa biaya, isi di harga penutupan candle.`);
  console.log(baris.join("\n"));
  console.log(`\nPnL NYATA (bot): ${nyata >= 0 ? "+" : ""}$${nyata.toFixed(0)}`);
  for (const a of aturan) { const t = total[a.nama]!; console.log(`${a.nama.padEnd(14)} n ${t.n}  menang ${t.menang} (${t.n ? Math.round((t.menang / t.n) * 100) : 0}%)  rugi > 50% ${t.rugiBesar}  PnL ${t.pnl >= 0 ? "+" : ""}$${t.pnl.toFixed(0)}`); }
  process.exit(0);
})();
