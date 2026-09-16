// KELUARGA H — "data wallet itu penting" (17 Sep 2026)
// Pertanyaan: apakah wallet/handle yang untungnya TERUKUR pada token runner (>= 3x dari harga atensi pertama)
// di paruh 1 tetap menguntungkan bila kita ikuti belinya di paruh 2? Termasuk pola akumulasi (menambah saat koreksi).
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-h.ts                 (ringkas)
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-h.ts --json out.json (+ tabel wallet ke JSON)
//
// Sumber: wb_tape (Solana, whobought), rh_tape (Robinhood, rhtrenches), kol_alert (relay copyfomo).
// Semua pemilihan kohor HANYA memakai data paruh 1; pengujian HANYA di paruh 2 (walk-forward sebenarnya).
import { bukaDb, ujiKeluarga, ringkasEv, FEE_DEFAULT, type TitikMasuk } from "./lib-bt.js";
import fs from "node:fs";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const MODAL = Number(arg("modal", "40")), JEDA = Number(arg("jeda", "45000"));
const MIN_LIQ = 3000, JEND_RUNNER = 24 * 3600e3, KALI_RUNNER = 3;
const db = bukaDb();
const KINI = Number(arg("kini", String((db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m)));
const iso = (t: number) => new Date(t).toISOString().slice(0, 16);
const HARI = 14, DARI = KINI - HARI * 86400e3;

// ───────────────────────── 1. token & jalur harga
interface Tok { id: number; chain: string; address: string; symbol: string | null }
const toks = db.prepare("SELECT id, chain, address, symbol FROM tokens").all() as Tok[];
const byKey = new Map<string, Tok>();
for (const t of toks) byKey.set(`${t.chain}|${t.address.toLowerCase()}`, t);

interface Snap { ts: number; p: number; liq: number | null }
const qSnap = db.prepare("SELECT ts, price_usd p, liquidity_usd liq FROM token_snapshots WHERE token_id=? AND ts BETWEEN ? AND ? AND price_usd>0 ORDER BY ts");

// ───────────────────────── 2. kejadian beli/jual per aktor (sumber: wb / rh / kol)
interface Kej { aktor: string; jenis: "wb" | "rh" | "kol"; chain: string; key: string; ts: number; beli: boolean; usd: number }
const kej: Kej[] = [];
for (const x of db.prepare("SELECT ts_ms ts, handle, wallet, side, usd, lower(token_address) ca FROM wb_tape").all() as any[])
  kej.push({ aktor: `wb:${x.handle || x.wallet}`, jenis: "wb", chain: "solana", key: `solana|${x.ca}`, ts: x.ts, beli: x.side === "BUY", usd: x.usd ?? 0 });
for (const x of db.prepare("SELECT ts_ms ts, handle, wallet, side, usd, lower(token) ca FROM rh_tape WHERE COALESCE(is_stock,0)=0").all() as any[])
  kej.push({ aktor: `rh:${x.handle || x.wallet}`, jenis: "rh", chain: "robinhood", key: `robinhood|${x.ca}`, ts: x.ts, beli: x.side === "buy", usd: x.usd ?? 0 });
for (const x of db.prepare("SELECT pada ts, handle, arah, size_usd usd, chain, lower(ca) ca FROM kol_alert WHERE pada>?").all(DARI) as any[])
  if (x.chain) kej.push({ aktor: `kol:${x.handle}`, jenis: "kol", chain: x.chain, key: `${x.chain}|${x.ca}`, ts: x.ts, beli: x.arah === "beli", usd: x.usd ?? 0 });
kej.sort((a, b) => a.ts - b.ts);

// atensi pertama per token = beli/alert paling awal yang kita lihat
const atensi = new Map<string, number>();
for (const e of kej) if (e.beli) { const c = atensi.get(e.key); if (c === undefined || e.ts < c) atensi.set(e.key, e.ts); }
for (const r of db.prepare("SELECT chain, lower(ca) ca, MIN(pada) pada FROM caller_post WHERE pada>? AND chain IS NOT NULL GROUP BY chain,lower(ca)").all(DARI) as any[]) {
  const k = `${r.chain}|${r.ca}`, c = atensi.get(k); if (c === undefined || r.pada < c) atensi.set(k, r.pada);
}

// ───────────────────────── 3. runner: >= 3x dari harga atensi pertama dalam 24 jam (likuiditas awal >= $3k)
interface Runner { key: string; tok: Tok; t0: number; p0: number; x: number; jalur: Snap[] }
const runner = new Map<string, Runner>();
const jalurCache = new Map<string, Snap[]>();
for (const [key, t0] of atensi) {
  if (t0 < DARI || t0 > KINI) continue;
  const tok = byKey.get(key); if (!tok) continue;
  const s = qSnap.all(tok.id, t0 - 5 * 60e3, t0 + 72 * 3600e3) as Snap[];
  if (s.length < 8) continue;
  jalurCache.set(key, s);
  const i0 = s.findIndex((v) => v.ts >= t0 - 90e3); if (i0 < 0) continue;
  if (!((s[i0]!.liq ?? 0) >= MIN_LIQ)) continue;
  const p0 = s[i0]!.p;
  let maxP = 0;
  for (let i = i0; i < s.length && s[i]!.ts <= t0 + JEND_RUNNER; i++) if (s[i]!.p > maxP) maxP = s[i]!.p;
  if (maxP / p0 >= KALI_RUNNER) runner.set(key, { key, tok, t0, p0, x: maxP / p0, jalur: s });
}

function hargaPada(key: string, ts: number): number | null {
  const j = jalurCache.get(key); if (!j || j.length === 0) return null;
  let lo = 0, hi = j.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (j[m]!.ts < ts) lo = m + 1; else hi = m; }
  const a = j[Math.max(0, lo - 1)]!, b = j[lo]!;
  const pick = Math.abs(a.ts - ts) <= Math.abs(b.ts - ts) ? a : b;
  return Math.abs(pick.ts - ts) > 10 * 60e3 ? null : pick.p;
}

// ───────────────────────── 4. buku besar aktor × token runner dalam satu jendela waktu
export interface BarisAktor {
  aktor: string; jenis: string; nTokRunner: number; nMenang: number; real: number; beliUsd: number; roi: number;
  masukMedMenit: number; hargaRelMed: number; nTambah: number; nDip: number; nBertahap: number; tokens: string[];
}
function bukuBesar(dari: number, sampai: number): Map<string, BarisAktor> {
  const g = new Map<string, Kej[]>();
  for (const e of kej) {
    if (e.ts < dari || e.ts > sampai) continue;
    const r = runner.get(e.key); if (!r) continue;
    if (e.ts < r.t0 - 3600e3 || e.ts > r.t0 + JEND_RUNNER + 12 * 3600e3) continue;
    const k = `${e.aktor}||${e.key}`; const a = g.get(k); if (a) a.push(e); else g.set(k, [e]);
  }
  const out = new Map<string, BarisAktor>();
  const masukAll = new Map<string, number[]>(), relAll = new Map<string, number[]>();
  for (const [k, list] of g) {
    const [aktor, key] = k.split("||") as [string, string];
    const r = runner.get(key)!;
    const ev = list.map((e) => ({ ...e, h: hargaPada(key, e.ts) })).filter((e) => e.h !== null) as Array<Kej & { h: number }>;
    const belis = ev.filter((e) => e.beli); if (belis.length === 0) continue;
    let qty = 0, cost = 0, real = 0, beliUsd = 0, nJual = 0;
    for (const e of ev) {
      if (e.beli) { if (e.usd > 0) { qty += e.usd / e.h; cost += e.usd; beliUsd += e.usd; } }
      else if (qty > 0) { const q = Math.min(e.usd > 0 ? e.usd / e.h : qty, qty); const avg = cost / qty; real += q * (e.h - avg); cost -= q * avg; qty -= q; nJual++; }
    }
    const p1 = belis[0]!;
    let a = out.get(aktor);
    if (!a) { a = { aktor, jenis: aktor.split(":")[0]!, nTokRunner: 0, nMenang: 0, real: 0, beliUsd: 0, roi: 0, masukMedMenit: 0, hargaRelMed: 0, nTambah: 0, nDip: 0, nBertahap: 0, tokens: [] }; out.set(aktor, a); masukAll.set(aktor, []); relAll.set(aktor, []); }
    a.nTokRunner++; a.real += real; a.beliUsd += beliUsd;
    if (real > 0) a.nMenang++;
    if (belis.length >= 2) a.nTambah++;
    if (belis.slice(1).some((b) => b.h < p1.h * 0.85)) a.nDip++;
    if (nJual >= 2) a.nBertahap++;
    a.tokens.push(`${r.tok.symbol ?? "?"}(${r.x.toFixed(0)}x,${real >= 0 ? "+" : ""}${real.toFixed(0)})`);
    masukAll.get(aktor)!.push((p1.ts - r.t0) / 60e3);
    relAll.get(aktor)!.push(p1.h / r.p0);
  }
  const med = (v: number[]) => { const s = [...v].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
  for (const [aktor, a] of out) { a.masukMedMenit = med(masukAll.get(aktor)!); a.hargaRelMed = med(relAll.get(aktor)!); a.roi = a.beliUsd > 0 ? a.real / a.beliUsd : 0; }
  return out;
}

// ───────────────────────── 5. walk-forward: pilih di paruh 1, ikuti di paruh 2
const tokId = (key: string) => byKey.get(key)?.id;
interface Kohor { nama: string; anggota: Set<string> }
function titikDari(anggota: Set<string>, dari: number, sampai: number, mode: "semua" | "pertama" | "koreksi"): TitikMasuk[] {
  const pakai = kej.filter((e) => e.beli && e.ts >= dari && e.ts <= sampai && anggota.has(e.aktor) && tokId(e.key) !== undefined);
  const out: TitikMasuk[] = [];
  const sudah = new Set<string>();           // dedup token (satu posisi per token)
  const beliKe = new Map<string, Kej>();     // beli pertama aktor×token (untuk mode koreksi)
  for (const e of pakai) {
    const ak = `${e.aktor}||${e.key}`;
    if (mode === "koreksi") {
      const p = beliKe.get(ak);
      if (!p) { beliKe.set(ak, e); continue; }
      const h0 = hargaPada(e.key, p.ts), h1 = hargaPada(e.key, e.ts);
      if (h0 === null || h1 === null || !(h1 < h0 * 0.85)) continue;   // hanya penambahan saat koreksi >= 15 %
    }
    if (mode !== "semua") { if (sudah.has(e.key)) continue; sudah.add(e.key); }
    out.push({ chain: e.chain, tokenId: tokId(e.key)!, waktu: e.ts, label: e.key });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

interface Hasil { kohor: string; sumber: string; mode: string; nAnggota: number; nTitik: number; exit: string; ev: any; biaya: any }
const hasil: Hasil[] = [];
/** Pembongkaran biaya: berapa % modal edge KOTOR per posisi vs berapa % dimakan fee+slippage. */
function biayaDari(ev: any, modal: number) {
  const n = ev.n || 1;
  const kotorPerTrade = ev.tanpaFee / n, bersihPerTrade = ev.total / n, biayaPerTrade = (ev.tanpaFee - ev.total) / n;
  return { kotorPct: (kotorPerTrade / modal) * 100, bersihPct: (bersihPerTrade / modal) * 100, biayaPct: (biayaPerTrade / modal) * 100, kotorPerTrade, biayaPerTrade };
}
function uji(nama: string, sumber: string, anggota: Set<string>, mulai2: number, mode: "semua" | "pertama" | "koreksi", minN = 30) {
  const titik = titikDari(anggota, mulai2, KINI, mode);
  if (titik.length < 8) { console.log(`—  ${nama} [${mode}] titik ${titik.length} → terlalu sedikit`); return; }
  const hari2 = (KINI - mulai2) / 86400e3;                       // tengah = titik tengah paruh 2
  const r = ujiKeluarga(titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: hari2, minN })[0]!;
  const b = biayaDari(r.ev, MODAL);
  console.log(ringkasEv(`${nama} [${mode} n_anggota ${anggota.size}]`, r));
  console.log(`      biaya: edge KOTOR ${b.kotorPct.toFixed(2)} %/posisi vs ongkos ${b.biayaPct.toFixed(2)} %/posisi → bersih ${b.bersihPct.toFixed(2)} % | alasan keluar ${JSON.stringify(r.ev.alasan)}`);
  hasil.push({ kohor: nama, sumber, mode, nAnggota: anggota.size, nTitik: titik.length, exit: `SL${r.exit.sl} TP${r.exit.tp1}/${Math.round(r.exit.porsi * 100)} tr${r.exit.trail} ts${r.exit.ts}`, ev: r.ev, biaya: b });
}

// jendela nyata per sumber (padat), bukan 14 hari untuk semuanya
const SUMBER: Array<{ j: string; mulai: number; label: string }> = [
  { j: "kol", mulai: (db.prepare("SELECT MIN(pada) m FROM kol_alert").get() as any).m, label: "kol_alert (relay copyfomo)" },
  { j: "rh", mulai: (db.prepare("SELECT MIN(ts_ms) m FROM rh_tape").get() as any).m, label: "rh_tape (rhtrenches)" },
  { j: "wb", mulai: Date.parse("2026-09-14T00:00:00Z"), label: "wb_tape (whobought, padat sejak 14 Sep)" },
];

console.log(`KINI ${iso(KINI)} | token runner (>=${KALI_RUNNER}x/24j, liq0>=$${MIN_LIQ}): ${runner.size} | kejadian ${kej.length}`);
const tabelPenuh = bukuBesar(DARI, KINI);

for (const s of SUMBER) {
  const tengah = (s.mulai + KINI) / 2;
  console.log(`\n══════ ${s.label} | ${iso(s.mulai)} → ${iso(KINI)} (${((KINI - s.mulai) / 86400e3).toFixed(1)} hari), belah ${iso(tengah)}`);
  const p1 = bukuBesar(s.mulai, tengah);
  const kandidat = [...p1.values()].filter((a) => a.jenis === s.j);
  const menang = new Set(kandidat.filter((a) => a.nTokRunner >= 2 && a.real > 0).map((a) => a.aktor));
  const akum = new Set(kandidat.filter((a) => a.nTokRunner >= 2 && a.real > 0 && a.nDip >= 1).map((a) => a.aktor));
  const rugi = new Set(kandidat.filter((a) => a.nTokRunner >= 2 && a.real < 0).map((a) => a.aktor));
  const semua = new Set(kandidat.map((a) => a.aktor));
  console.log(`paruh 1: aktor ${kandidat.length} | pemenang>=2 token ${menang.size} | akumulator pemenang ${akum.size} | pecundang ${rugi.size}`);
  for (const [nama, set] of [["H-akum (akumulator pemenang P1)", akum], ["H-menang (pemenang P1)", menang], ["H-rugi (kontrol negatif)", rugi], ["H-semua (kontrol)", semua]] as Array<[string, Set<string>]>) {
    for (const mode of ["pertama", "semua"] as const) uji(`${nama} ${s.j}`, s.j, set, tengah, mode);
  }
  uji(`H-koreksi (akumulator P1, masuk saat DIA menambah di koreksi) ${s.j}`, s.j, akum, tengah, "koreksi", 8);
  // saringan lebih ketat: >=3 token runner, ROI > 50 %, dan masuk DEKAT harga atensi (hargaRelMed <= 1,3) di paruh 1
  const ketat = new Set(kandidat.filter((a) => a.nTokRunner >= 3 && a.roi > 0.5 && a.hargaRelMed <= 1.3).map((a) => a.aktor));
  console.log(`  (ketat: >=3 runner & ROI>50 % & hargaRelMed<=1,3 → ${ketat.size} aktor)`);
  if (ketat.size) for (const mode of ["pertama", "semua"] as const) uji(`H-ketat ${s.j}`, s.j, ketat, tengah, mode, 8);
}

// ───────────────────────── 5c. CONVICTION — replikasi aturan `nilaiConviction` (src2/belajar/thesisKol.ts)
// "beli ke-N tanpa jual, harga belum lari" = inti pipeline thesis → conviction yang SUDAH ada di bot tapi
// belum pernah diuji sebagai aturan MASUK. thesis_kol tidak ada di ekspor, jadi syarat "thesis segar" dilewati.
console.log("\n══════ CONVICTION (aturan nilaiConviction tanpa syarat thesis; kol_alert 13 hari)");
{
  const alerts = db.prepare("SELECT id, pada, handle, arah, chain, lower(ca) ca, harga, mcap_usd mcap FROM kol_alert WHERE pada>? ORDER BY id").all(DARI) as any[];
  const riwayat = new Map<string, { nBeli: number; nJual: number; hargaP: number | null; mcapP: number | null }>();
  const conv: Array<{ chain: string; ca: string; pada: number; keN: number; rasio: number | null }> = [];
  for (const a of alerts) {
    if (!a.chain || !a.ca) continue;
    const k = `${a.handle.toLowerCase()}|${a.ca}`;
    let r = riwayat.get(k);
    if (a.arah === "jual") { if (r) r.nJual++; continue; }
    if (!r) { r = { nBeli: 0, nJual: 0, hargaP: a.harga, mcapP: a.mcap }; riwayat.set(k, r); }
    r.nBeli++;
    const keN = r.nBeli;
    const rasio = a.harga && r.hargaP ? a.harga / r.hargaP : a.mcap && r.mcapP ? a.mcap / r.mcapP : null;
    if (keN >= 2 && r.nJual === 0) conv.push({ chain: a.chain, ca: a.ca, pada: a.pada, keN, rasio });
  }
  console.log(`titik "beli ke-N (>=2) tanpa jual": ${conv.length}`);
  const varian: Array<[string, (c: typeof conv[number]) => boolean]> = [
    ["C1 keN>=2, rasio<=1,3 (aturan bot)", (c) => c.rasio !== null && c.rasio <= 1.3],
    ["C2 keN>=3, rasio<=1,3", (c) => c.keN >= 3 && c.rasio !== null && c.rasio <= 1.3],
    ["C3 keN>=2, rasio<=0,85 (MENAMBAH DI KOREKSI)", (c) => c.rasio !== null && c.rasio <= 0.85],
    ["C4 keN>=3, rasio<=0,85 (akumulasi dalam di koreksi)", (c) => c.keN >= 3 && c.rasio !== null && c.rasio <= 0.85],
    ["C5 keN>=2 tanpa syarat harga (kontrol)", () => true],
    ["C6 keN>=2, rasio>2 (KEJAR — kontrol negatif)", (c) => c.rasio !== null && c.rasio > 2],
  ];
  for (const [nama, f] of varian) {
    for (const ch of [["solana"], ["robinhood"], ["solana", "robinhood", "bsc", "base"]]) {
      const titik = conv.filter((c) => f(c) && ch.includes(c.chain) && tokId(`${c.chain}|${c.ca}`) !== undefined)
        .map((c) => ({ chain: c.chain, tokenId: tokId(`${c.chain}|${c.ca}`)!, waktu: c.pada } as TitikMasuk));
      if (titik.length < 20) continue;
      const r = ujiKeluarga(titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI })[0]!;
      const b = biayaDari(r.ev, MODAL);
      console.log(ringkasEv(`${nama} [${ch.length > 2 ? "semua" : ch[0]}]`, r));
      console.log(`      biaya: KOTOR ${b.kotorPct.toFixed(2)} % vs ongkos ${b.biayaPct.toFixed(2)} % → bersih ${b.bersihPct.toFixed(2)} %`);
      hasil.push({ kohor: nama, sumber: ch.join("+"), mode: "conviction", nAnggota: 0, nTitik: titik.length, exit: `SL${r.exit.sl} TP${r.exit.tp1}/${Math.round(r.exit.porsi * 100)} tr${r.exit.trail} ts${r.exit.ts}`, ev: r.ev, biaya: b });
    }
  }
}

// ───────────────────────── 5b. LANTAI ONGKOS: berapa % edge kotor yang WAJIB ada agar bersih > 0
console.log("\n══════ LANTAI ONGKOS per chain (modal $" + MODAL + ")");
for (const [c, f] of Object.entries(FEE_DEFAULT)) {
  const lantai = (2 * (f.pct + f.slip)) * 100 + (2 * f.tetap / MODAL) * 100;
  console.log(`  ${c.padEnd(10)} pct ${(f.pct * 100).toFixed(2)} % + slip ${(f.slip * 100).toFixed(2)} % (x2) + tetap $${f.tetap} (x2) → posisi harus untung KOTOR > ${lantai.toFixed(2)} % hanya untuk impas`);
}

// ───────────────────────── 6. tabel wallet (seluruh 14 hari; deskriptif, bukan bukti)
// hit-rate runner = berapa % token yang DIA beli (yang punya jalur harga) ternyata jadi runner — bandingkan dengan acuan populasi
const punyaJalur = new Set<string>();
for (const r of db.prepare("SELECT t.chain, lower(t.address) a FROM tokens t WHERE EXISTS(SELECT 1 FROM token_snapshots s WHERE s.token_id=t.id AND s.ts>? LIMIT 1)").all(KINI - 15 * 86400e3) as any[]) punyaJalur.add(`${r.chain}|${r.a}`);
const dibeli = new Map<string, Set<string>>();
for (const e of kej) { if (!e.beli || !punyaJalur.has(e.key)) continue; let s = dibeli.get(e.aktor); if (!s) { s = new Set(); dibeli.set(e.aktor, s); } s.add(e.key); }
const acuan: Record<string, { tok: number; run: number }> = {};
for (const [a, s] of dibeli) { const j = a.split(":")[0]!; acuan[j] ??= { tok: 0, run: 0 }; acuan[j]!.tok += s.size; for (const k of s) if (runner.has(k)) acuan[j]!.run++; }
console.log("\nACUAN hit-rate runner populasi:", Object.entries(acuan).map(([j, v]) => `${j} ${(v.run / v.tok * 100).toFixed(1)} % (${v.run}/${v.tok})`).join(" | "));
const tabel = [...tabelPenuh.values()].filter((a) => a.nTokRunner >= 2).map((a) => {
  const s = dibeli.get(a.aktor); let hit = 0; if (s) for (const k of s) if (runner.has(k)) hit++;
  const ac = acuan[a.jenis]; return { ...a, nTokDibeli: s?.size ?? 0, hitRunner: s && s.size ? hit / s.size : 0, acuanHit: ac ? ac.run / ac.tok : 0 };
}).sort((a, b) => b.real - a.real);
console.log(`\n══════ TABEL WALLET (>=2 token runner, 14 hari, DESKRIPTIF): ${tabel.length} aktor`);
console.log("aktor".padEnd(28) + "nTok menang    real$   beli$  ROI%  masukMed hargaRel tambah dip bertahap");
for (const a of tabel.slice(0, 30)) console.log(
  a.aktor.slice(0, 27).padEnd(28), String(a.nTokRunner).padStart(4), String(a.nMenang).padStart(6),
  a.real.toFixed(0).padStart(8), a.beliUsd.toFixed(0).padStart(7), (a.roi * 100).toFixed(0).padStart(5),
  a.masukMedMenit.toFixed(1).padStart(9), a.hargaRelMed.toFixed(2).padStart(8), String(a.nTambah).padStart(6), String(a.nDip).padStart(4), String(a.nBertahap).padStart(8));

const out = arg("json");
if (out) {
  fs.writeFileSync(out, JSON.stringify({
    kini: KINI, hari: HARI, definisiRunner: { kali: KALI_RUNNER, jendelaJam: 24, minLiq0: MIN_LIQ }, nRunner: runner.size,
    acuanHitRunner: acuan, wallet: tabel.map((a) => ({ ...a, tokens: a.tokens.slice(0, 6) })), walkForward: hasil,
  }, null, 1));
  console.log(`\ntersimpan ${out}`);
}
