// BACKTEST MASUK TEKNIKAL (17 Sep 2026, arahan direktur: "tidak harus ikut beli mereka — tunggu di support, breakout,
// analisa trading"). Perhatian KOL (alert pertama) hanya jadi PENANDA token; masuknya menunggu struktur harga:
//   PULLBACK : sesudah puncak awal H (dalam W menit sesudah alert), harga turun ≥ r % dari H lalu memantul ≥ b % dari
//              titik terendah → masuk; SL struktural di bawah terendah pullback (× (1 − sSl)) atau SL tetap.
//   BREAKOUT : harga tidak membuat puncak baru ≥ K menit (konsolidasi), lalu menembus H × (1 + t %) → masuk; SL tetap.
//   HL       : dua lembah berurutan yang naik (higher low) sesudah puncak awal → masuk di lembah kedua + b %.
// Saringan struktur opsional: likuiditas naik sejak alert, holder naik ≥ 20 %. Fee = pool + pelaksana per sisi + biaya tetap/tx.
//   npx tsx src2/alat/backtest-teknikal.ts [--hari 14] [--modal 8] [--chain solana,robinhood] [--pctSol 2.25] [--tetapSol 0.207]
import { getDb, kvGetJson } from "../db/database.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const HARI = arg("hari", 14), MODAL = arg("modal", 8), SLIP = arg("slip", 1.5) / 100, MIN_N = arg("minN", 25);
const CHAINS = argS("chain", "solana,robinhood").split(",");
const FEE: Record<string, { pct: number; tetap: number }> = {
  solana: { pct: arg("pctSol", 2.25) / 100, tetap: arg("tetapSol", 0.207) },
  robinhood: { pct: arg("pctRh", 2) / 100, tetap: arg("tetapRh", 0.27) },
  bsc: { pct: 0.02, tetap: 0.033 },
};
const db = getDb();
const sejak = Date.now() - HARI * 86400e3;
const tengah = sejak + (HARI / 2) * 86400e3;
const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));
interface Snap { ts: number; p: number; liq: number | null; hold: number | null }
interface Tok { tokenId: number; chain: string; pada: number; handle: string; mcap: number | null; umur: number | null }
const tokens = db.prepare(`SELECT t.id tokenId, t.chain, a.pada, a.handle, a.mcap_usd mcap, a.umur_menit umur FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
  WHERE a.arah = 'beli' AND a.pada > ? AND a.chain IN (${CHAINS.map(() => "?").join(",")}) AND a.id IN (SELECT MIN(id) FROM kol_alert WHERE arah = 'beli' AND pada > ? GROUP BY chain, lower(ca))`).all(sejak, ...CHAINS, sejak) as Tok[];
const snapQ = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
const jalur = new Map<number, Snap[]>();
for (const t of tokens) jalur.set(t.tokenId, snapQ.all(t.tokenId, t.pada - 60e3, t.pada + 12 * 3600e3) as Snap[]);
console.log(`token ber-alert pertama ${tokens.length} (${CHAINS.join("/")}, ${HARI} hari), modal $${MODAL}, fee sol ${(FEE.solana!.pct * 100).toFixed(2)}%+$${FEE.solana!.tetap}, rh ${(FEE.robinhood!.pct * 100).toFixed(2)}%+$${FEE.robinhood!.tetap}`);

interface Exit { nama: string; sl: number | null; tp1: number; trail: number; ts: number }
const EXITS: Exit[] = [];
for (const sl of [25, 40, null]) for (const tp1 of [50, 100, 200]) for (const trail of [25, 40]) for (const ts of [60, 180]) EXITS.push({ nama: `SL${sl ?? "struktur"} TP${tp1}/50 tr${trail} ts${ts}`, sl, tp1, trail, ts });

interface Titik { t: Tok; s: Snap[]; i0: number; slStruktur: number }
interface Masuk { nama: string; cari: (t: Tok, s: Snap[]) => Titik | null }
const MASUK: Masuk[] = [];
const puncakAwal = (s: Snap[], pada: number, W: number) => { let iH = -1; for (let i = 0; i < s.length; i++) { if (s[i]!.ts < pada) continue; if (s[i]!.ts > pada + W * 60e3) break; if (iH < 0 || s[i]!.p > s[iH]!.p) iH = i; } return iH; };
for (const W of [30, 90]) for (const r of [20, 35, 50]) for (const b of [8, 15]) MASUK.push({
  nama: `PULLBACK W${W} turun≥${r}% pantul≥${b}%`,
  cari: (t, s) => {
    const iH = puncakAwal(s, t.pada, W); if (iH < 0) return null; const H = s[iH]!.p;
    let iL = -1;
    for (let i = iH + 1; i < s.length; i++) {
      if (s[i]!.ts - t.pada > 6 * 3600e3) return null;
      if (iL < 0 || s[i]!.p < s[iL]!.p) { if (s[i]!.p <= H * (1 - r / 100)) iL = i; else if (iL >= 0) {} }
      if (iL >= 0 && s[i]!.p >= s[iL]!.p * (1 + b / 100) && s.length - i > 5) return { t, s, i0: i, slStruktur: s[iL]!.p * 0.97 };
    }
    return null;
  },
});
for (const K of [20, 45]) for (const tembus of [3, 10]) MASUK.push({
  nama: `BREAKOUT konsolidasi≥${K}m tembus+${tembus}%`,
  cari: (t, s) => {
    const iH = puncakAwal(s, t.pada, 30); if (iH < 0) return null; const H = s[iH]!.p;
    let tsPuncak = s[iH]!.ts, terendah = H;
    for (let i = iH + 1; i < s.length; i++) {
      if (s[i]!.ts - t.pada > 6 * 3600e3) return null;
      terendah = Math.min(terendah, s[i]!.p);
      if (s[i]!.p >= H * (1 + tembus / 100)) { if (s[i]!.ts - tsPuncak >= K * 60e3 && terendah >= H * 0.5 && s.length - i > 5) return { t, s, i0: i, slStruktur: terendah * 0.97 }; return null; }
    }
    return null;
  },
});
for (const b of [5, 12]) MASUK.push({
  nama: `HIGHER-LOW pantul≥${b}%`,
  cari: (t, s) => {
    const iH = puncakAwal(s, t.pada, 60); if (iH < 0) return null;
    const lembah: number[] = [];
    for (let i = iH + 1; i < s.length - 1; i++) {
      if (s[i]!.ts - t.pada > 6 * 3600e3) return null;
      const naik = s[i + 1]!.p >= s[i]!.p * (1 + b / 100);
      const turunSebelum = i >= 2 && s[i]!.p < s[i - 1]!.p && s[i]!.p < s[i - 2]!.p;
      if (turunSebelum && naik) { lembah.push(i); if (lembah.length >= 2 && s[lembah[lembah.length - 1]!]!.p > s[lembah[lembah.length - 2]!]!.p && s.length - i > 6) return { t, s, i0: i + 1, slStruktur: s[i]!.p * 0.97 }; }
    }
    return null;
  },
});

function sim(k: Titik, x: Exit, pakaiFee: boolean): number {
  const f = FEE[k.t.chain]!; const pct = pakaiFee ? f.pct : 0, tetap = pakaiFee ? f.tetap : 0, slip = pakaiFee ? SLIP : 0;
  const s = k.s; const hargaMasuk = s[k.i0]!.p * (1 + slip);
  let sisa = (MODAL - MODAL * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const slAwal = x.sl === null ? Math.min(k.slStruktur, hargaMasuk * 0.9) : hargaMasuk * (1 - x.sl / 100);
  const mulai = s[k.i0]!.ts;
  for (let i = k.i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return kas - MODAL; }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (p <= slH) { jual(Math.min(p, slH), 1); return kas - MODAL; }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), 0.5); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return kas - MODAL; }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return kas - MODAL;
}

type Saring = { nama: string; ok: (k: Titik) => boolean };
const SARING: Saring[] = [
  { nama: "", ok: () => true },
  { nama: " +inti", ok: (k) => inti.has(k.t.handle.toLowerCase()) },
  { nama: " +holder naik≥20%", ok: (k) => { const a = k.s.find((x) => x.ts >= k.t.pada); return !!a && !!a.hold && !!k.s[k.i0]!.hold && k.s[k.i0]!.hold! >= a.hold * 1.2; } },
  { nama: " +liq naik", ok: (k) => { const a = k.s.find((x) => x.ts >= k.t.pada); return !!a && !!a.liq && !!k.s[k.i0]!.liq && k.s[k.i0]!.liq! > a.liq; } },
  { nama: " +MC<500k", ok: (k) => (k.t.mcap ?? 1e12) < 5e5 },
];
interface Baris { chain: string; masuk: string; exit: string; n: number; menang: number; total: number; tt: number; tanpaFee: number; p1: number; p2: number }
const out: Baris[] = [];
for (const ch of CHAINS) for (const m of MASUK) {
  const titik: Titik[] = [];
  for (const t of tokens) { if (t.chain !== ch) continue; const s = jalur.get(t.tokenId)!; if (s.length < 15) continue; const k = m.cari(t, s); if (k) titik.push(k); }
  for (const sr of SARING) {
    const sub = titik.filter(sr.ok); if (sub.length < MIN_N) continue;
    for (const x of EXITS) {
      const r = sub.map((k) => ({ net: sim(k, x, true), net0: sim(k, x, false), pada: k.t.pada }));
      const total = r.reduce((a, b) => a + b.net, 0);
      out.push({ chain: ch, masuk: m.nama + sr.nama, exit: x.nama, n: r.length, menang: r.filter((v) => v.net > 0).length / r.length, total, tt: total - Math.max(...r.map((v) => v.net)), tanpaFee: r.reduce((a, b) => a + b.net0, 0), p1: r.filter((v) => v.pada < tengah).reduce((a, b) => a + b.net, 0), p2: r.filter((v) => v.pada >= tengah).reduce((a, b) => a + b.net, 0) });
    }
  }
}
const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
for (const ch of CHAINS) {
  const m = out.filter((b) => b.chain === ch).sort((a, b) => b.tt - a.tt);
  console.log(`\n=== ${ch.toUpperCase()} — ${m.length} kombinasi, rugi (tanpa terbaik<0): ${m.filter((b) => b.tt < 0).length} ===`);
  console.log("   n  menang  total$   tanpaTerbaik  tanpaFee$  paruh1$  paruh2$  masuk | exit");
  for (const b of m.slice(0, 15)) console.log(`${String(b.n).padStart(4)} ${(b.menang * 100).toFixed(0).padStart(5)}%  ${f(b.total).padStart(7)}  ${f(b.tt).padStart(12)}  ${f(b.tanpaFee).padStart(9)}  ${f(b.p1).padStart(7)}  ${f(b.p2).padStart(7)}  ${b.masuk} | ${b.exit}`);
  const konsisten = m.filter((b) => b.p1 > 0 && b.p2 > 0 && b.tt > 0);
  console.log(`konsisten (kedua paruh > 0 & tanpa terbaik > 0): ${konsisten.length}`);
  for (const b of konsisten.slice(0, 8)) console.log(`   ✔ ${String(b.n).padStart(4)} ${(b.menang * 100).toFixed(0)}% total ${f(b.total)} tt ${f(b.tt)} p1 ${f(b.p1)} p2 ${f(b.p2)}  ${b.masuk} | ${b.exit}`);
}
