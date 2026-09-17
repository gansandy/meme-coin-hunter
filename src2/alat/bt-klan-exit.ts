// KELUARGA KX (17 Sep 2026) — "EXIT DICOCOKKAN DENGAN LAMA PEGANG WALLET".
//
// Pra-registrasi: docs/riset/RANCANGAN-KLAN.md §TAMBAHAN (komit bf99cf9, ditulis SEBELUM hasil dilihat).
// Keputusan direktur: usulan (c) hasil-klan.md §7 disetujui.
//
// Dari mana pertanyaan ini datang: riset KE menguji "tiru wallet ini" dengan exit SERAGAM (TP+50 jual 50 %,
// trailing 30, time-stop keras 60 mnt) dan 0 dari 13 handle lolos. Tetapi lama pegang mereka sangat berbeda
// (xfilesboy 6,9 mnt vs rowdy 18,5 jam), jadi exit 60 menit yang sama untuk semua hampir pasti alat yang salah.
// H3: bila exit dicocokkan dengan horizon wallet yang ditiru, sebagian jadi layak ditiru.
//
// ATURAN KEJUJURAN
//   • `lib-bt.ts` riset S dipakai APA ADANYA (TTL masuk 120 dtk, gap > 180 dtk → unresolved + netStres,
//     ledger no-fill penuh); `evaluasi` TIDAK diubah.
//   • X1/X0.5/X1.5 dinyatakan sebagai Exit dengan `tp1` mustahil (1e9) → satu-satunya jalan keluar SL atau
//     batas waktu KERAS. Konsekuensinya tetangga ke-3 `tetanggaDari()` jadi tp1=100 = strategi LAIN;
//     sudah ditulis di pra-registrasi §T.3, dilaporkan apa adanya.
//   • XJ memakai ts per-sinyal (jual pertama dia − entry); sinyal tanpa event jual DIBUANG dan dihitung.
//   • Kebocoran yang disadari: T berasal dari jendela yang sama → versi PECAH-WAKTU (T dari paruh 1,
//     diterapkan ke sinyal paruh 2) WAJIB dilaporkan bersama versi penuh (§T.6).
//
// Jalankan: BT_DB=…/hunter.db npx tsx src2/alat/bt-klan-exit.ts --out docs/riset/hasil-klan-exit
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, loadJalur, pilihMasuk, simulasiLengkap, f1,
  FEE_DEFAULT, type Evaluasi, type Exit, type Fee, type Snap, type Trade,
} from "./lib-bt.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const OUT = argS("out", "docs/riset/hasil-klan-exit");
const JEDA = argN("jeda", 45) * 1000;
const N_SEED = argN("seed", 200);
const HARI = argN("hari", 14);
const SL = argN("sl", 25);

const db = bukaDb();
const norm = (h: unknown): string => String(h ?? "").replace(/^@/, "").trim().toLowerCase();
const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const r2 = (n: number): number => Math.round(n * 100) / 100;

// ═══════════════ 1. HANDLE YANG DIKUNCI DI PRA-REGISTRASI (§T.1) ═══════════════
// Daftar ini TIDAK boleh bertambah/berkurang sesudah hasil terlihat.
const HANDLE = ["thenightowl888", "xfilesboy", "pedrigavifrenki", "rowdy", "ineedtowin", "traderpow", "ndf_sonar_trade"];

// ═══════════════ 2. EVENT (sama persis dengan bt-klan.ts) ═══════════════
interface Ev { handle: string; chain: string; ca: string; tipe: "buy" | "sell"; usd: number; harga: number | null; ts: number; symbol: string | null }
const ev: Ev[] = [];
for (const r of db.prepare("SELECT handle, type, chain, token_address, ticker, usd_value, price_usd, occurred_at FROM kol_fomo_events WHERE type IN ('buy','sell')").all() as Array<Record<string, unknown>>) {
  const h = norm(r.handle), ca = String(r.token_address ?? "").toLowerCase();
  if (!h || !ca) continue;
  ev.push({ handle: h, chain: String(r.chain ?? "solana"), ca, tipe: r.type === "sell" ? "sell" : "buy", usd: Number(r.usd_value ?? 0), harga: r.price_usd === null ? null : Number(r.price_usd), ts: Number(r.occurred_at ?? 0), symbol: r.ticker ? String(r.ticker) : null });
}
for (const r of db.prepare("SELECT handle, chain, ca, json_mentah, pada FROM sumber_china WHERE jenis = 'event'").all() as Array<Record<string, unknown>>) {
  const h = norm(r.handle), ca = String(r.ca ?? "").toLowerCase();
  if (!h || !ca) continue;
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(String(r.json_mentah ?? "{}")) as Record<string, unknown>; } catch { continue; }
  const tipe = String(j.sisi ?? j.side ?? j.type ?? "").toLowerCase();
  if (tipe !== "buy" && tipe !== "sell") continue;
  ev.push({ handle: h, chain: String(r.chain ?? ""), ca, tipe, usd: Number(j.usd ?? j.usdValue ?? 0), harga: j.priceUsd === undefined ? null : Number(j.priceUsd), ts: Number(r.pada ?? 0), symbol: j.symbol ? String(j.symbol) : null });
}
ev.sort((a, b) => a.ts - b.ts);
const KINI = ev.length ? ev[ev.length - 1]!.ts : Date.now();
const SEJAK = KINI - HARI * 86400e3;
const TENGAH = SEJAK + (KINI - SEJAK) / 2;

// ═══════════════ 3. TOKEN ═══════════════
interface Tok { id: number; chain: string; ca: string; symbol: string | null }
const tokBy = new Map<string, Tok>(), tokByCa = new Map<string, Tok>();
for (const t of db.prepare("SELECT id, chain, lower(address) ca, symbol FROM tokens").all() as Array<Record<string, unknown>>) {
  const o: Tok = { id: Number(t.id), chain: String(t.chain), ca: String(t.ca), symbol: t.symbol ? String(t.symbol) : null };
  tokBy.set(`${o.chain}|${o.ca}`, o);
  if (!tokByCa.has(o.ca)) tokByCa.set(o.ca, o);
}
const cariTok = (chain: string, ca: string): Tok | null => tokBy.get(`${chain}|${ca}`) ?? tokByCa.get(ca) ?? null;

// ═══════════════ 4. BIAYA PER TIER (disalin dari bt-dipliq.ts) ═══════════════
// PENGAKUAN PRA-REGISTRASI §T.4: kurva quote ini HANYA ada untuk Solana, sedangkan ketujuh handle
// dominan Robinhood → hampir semua sinyal memakai FEE_DEFAULT.robinhood. Porsi yang benar-benar
// mendapat harga per tier DIHITUNG dan dilaporkan.
type Tier = "<50k" | "50-150k" | "150-500k" | ">=500k" | "?";
const tierDari = (liq: number | null): Tier =>
  liq === null || !Number.isFinite(liq) ? "?" : liq < 50_000 ? "<50k" : liq < 150_000 ? "50-150k" : liq < 500_000 ? "150-500k" : ">=500k";
const RUGI_PUTARAN: Record<Tier, { m38: number; m8: number }> = {
  "<50k": { m38: 5.30, m8: 4.76 }, "50-150k": { m38: 2.16, m8: 2.06 },
  "150-500k": { m38: 1.07, m8: 1.05 }, ">=500k": { m38: 0.53, m8: 0.60 }, "?": { m38: 5.30, m8: 4.76 },
};
const TETAP_SOL = 0.207;
function feeTier(chain: string, tier: Tier, modal: number): Fee {
  if (chain !== "solana") return FEE_DEFAULT[chain] ?? FEE_DEFAULT.solana!;
  const r = RUGI_PUTARAN[tier], pct = (modal >= 20 ? r.m38 : r.m8) / 100 / 2;
  return { pct, tetap: TETAP_SOL, slip: 0 };
}

// ═══════════════ 5. PEMICU: beli PERTAMA handle per token ═══════════════
interface Pemicu { chain: string; tokenId: number; waktu: number; ca: string; symbol: string | null; tJualMnt: number | null; tier: Tier }

const liqCache = new Map<number, number | null>();
function liqPada(tokenId: number, ts: number): number | null {
  const k = tokenId;
  if (!liqCache.has(k)) {
    const r = db.prepare("SELECT liquidity_usd l FROM token_snapshots WHERE token_id=? AND ts<=? AND liquidity_usd>0 ORDER BY ts DESC LIMIT 1").get(tokenId, ts) as { l: number } | undefined;
    liqCache.set(k, r?.l ?? null);
  }
  return liqCache.get(k) ?? null;
}

function pemicuUntuk(h: string): Pemicu[] {
  const lihat = new Set<string>();
  const out: Pemicu[] = [];
  for (const e of ev) {
    if (e.tipe !== "buy" || e.handle !== h || e.ts <= SEJAK) continue;
    const k = `${e.chain}|${e.ca}`;
    if (lihat.has(k)) continue;
    lihat.add(k);
    const tok = cariTok(e.chain, e.ca); if (!tok) continue;
    // jual PERTAMA dia atas token ini SESUDAH beli itu (untuk exit XJ)
    const jual = ev.find((x) => x.handle === h && x.tipe === "sell" && x.ca === e.ca && x.ts > e.ts);
    out.push({
      chain: e.chain, tokenId: tok.id, waktu: e.ts, ca: e.ca, symbol: tok.symbol ?? e.symbol,
      tJualMnt: jual ? (jual.ts - e.ts) / 60e3 : null, tier: tierDari(liqPada(tok.id, e.ts)),
    });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Median lama pegang (beli pertama → jual terakhir) handle ini; `sampai` membatasi jendela (uji pecah-waktu). */
function medianPegang(h: string, dari: number, sampai: number): number {
  const per = new Map<string, { b: number[]; s: number[] }>();
  for (const e of ev) {
    if (e.handle !== h || e.ts <= dari || e.ts > sampai) continue;
    const k = `${e.chain}|${e.ca}`;
    if (!per.has(k)) per.set(k, { b: [], s: [] });
    per.get(k)![e.tipe === "buy" ? "b" : "s"].push(e.ts);
  }
  const v: number[] = [];
  for (const x of per.values()) if (x.b.length && x.s.length) v.push((Math.max(...x.s) - Math.min(...x.b)) / 60e3);
  return med(v);
}

// ═══════════════ 6. MESIN UJI ═══════════════
/** Exit "jual 100 % pada `mnt`": tp1 dibuat mustahil supaya hanya SL / batas waktu KERAS yang bisa keluar. */
const exitWaktu = (mnt: number): Exit => ({ sl: SL, tp1: 1e9, porsi: 1, trail: 100, ts: Math.max(1, mnt), timeStopMode: "keras" });

interface Siap { p: Pemicu; s: Snap[]; i0: number; tsMnt: number }

function siapkan(pemicu: Pemicu[], tsUntuk: (p: Pemicu) => number | null): { siap: Siap[]; konteks: { nSinyal: number; nTanpaQuote: number; nDataHilang: number }; nTanpaJual: number } {
  const konteks = { nSinyal: 0, nTanpaQuote: 0, nDataHilang: 0 };
  const siap: Siap[] = [];
  let nTanpaJual = 0;
  for (const p of pemicu) {
    const tsMnt = tsUntuk(p);
    if (tsMnt === null) { nTanpaJual++; continue; }   // XJ: tanpa event jual → DIBUANG, dihitung
    konteks.nSinyal++;
    const jendela = Math.max(6 * 3600e3, tsMnt * 60e3 * 2 + 3600e3);
    const s = loadJalur(p.tokenId, p.waktu - 60e3, p.waktu + jendela);
    const m = pilihMasuk(s, p.waktu + JEDA);
    if (m.status === "tanpa_quote") { konteks.nTanpaQuote++; continue; }
    if (m.status === "data_hilang") { konteks.nDataHilang++; continue; }
    siap.push({ p, s, i0: m.i, tsMnt });
  }
  return { siap, konteks, nTanpaJual };
}

function jalankan(siap: Siap[], modal: number, pola: Exit): Trade[] {
  return siap.map((z) => simulasiLengkap(z.s, z.i0, { ...pola, ts: Math.max(1, z.tsMnt) }, modal, feeTier(z.p.chain, z.p.tier, modal))).sort((a, b) => a.pada - b.pada);
}

function kontrolAcak(siap: Siap[], modal: number, pola: Exit, seed: number, nyata: number): { rata: number; menangDari: number } {
  let rng = (seed >>> 0) || 1;
  const rnd = (): number => { rng ^= rng << 13; rng >>>= 0; rng ^= rng >> 17; rng ^= rng << 5; rng >>>= 0; return rng / 4294967296; };
  // Jalur LEBAR dimuat SEKALI per sinyal (menutup seluruh [pemicu, pemicu+6 j] + horizon exit), lalu dipakai
  // ulang oleh ke-200 seed. Versi lama memuat ulang per seed dengan batas yang selalu berbeda → kunci cache
  // `loadJalur` tidak pernah kena dan handle berhorizon ~24 jam praktis tidak selesai. Hasil identik: time
  // stop KERAS menghentikan simulasi sebelum ujung jalur, jadi melebarkan jendela tidak mengubah exit.
  const lebar = siap.map((z) => ({
    z, jalur: loadJalur(z.p.tokenId, z.p.waktu - 60e3, z.p.waktu + 6 * 3600e3 + Math.max(6 * 3600e3, z.tsMnt * 60e3 * 2 + 3600e3)),
    fee: feeTier(z.p.chain, z.p.tier, modal),
  }));
  const totals: number[] = [];
  for (let k = 0; k < N_SEED; k++) {
    let tot = 0;
    for (const { z, jalur, fee } of lebar) {
      const w = z.p.waktu + rnd() * 6 * 3600e3;
      const m = pilihMasuk(jalur, w + JEDA);
      if (m.i < 0) continue;
      tot += simulasiLengkap(jalur, m.i, { ...pola, ts: Math.max(1, z.tsMnt) }, modal, fee).net;
    }
    totals.push(tot);
  }
  return { rata: r2(totals.reduce((a, b) => a + b, 0) / Math.max(1, totals.length)), menangDari: totals.filter((v) => v < nyata).length };
}

const konsentrasi = (t: Trade[]): number => {
  const u = t.filter((x) => x.net > 0).map((x) => x.net), tot = u.reduce((a, b) => a + b, 0);
  return tot > 0 ? r2((100 * Math.max(...u)) / tot) : 0;
};

interface Sel {
  handle: string; exit: string; modal: number; tsMnt: number | null;
  n: number; nSinyal: number; nTanpaQuote: number; nTanpaJual: number; tokenUnik: number;
  menangPct: number; total: number; tanpaTerbaik: number; paruh1: number; paruh2: number;
  tetangga: number[]; totalStres: number; konsentrasiPct: number; hariTerbesarPct: number;
  acak: number; menangDariSeed: number; lolos: boolean; lolosStres: boolean; kenapa: string;
  pctTierSolana: number;
}

function uji(handle: string, kodeExit: string, tsUntuk: (p: Pemicu) => number | null, tsWakil: number | null, pemicu: Pemicu[], modal: number): Sel | null {
  const { siap, konteks, nTanpaJual } = siapkan(pemicu, tsUntuk);
  if (siap.length === 0) return null;
  const pola = exitWaktu(tsWakil ?? 60);
  const trades = jalankan(siap, modal, pola);
  const ulang = (x: Exit): Trade[] => jalankan(siap, modal, x);
  const e: Evaluasi = evaluasi(trades, ulang, pola, TENGAH, 30, konteks);
  const ka = kontrolAcak(siap, modal, pola, 17 + handle.length * 7 + kodeExit.length, e.total);
  const nSol = siap.filter((z) => z.p.chain === "solana").length;
  return {
    handle, exit: kodeExit, modal, tsMnt: tsWakil === null ? null : r2(tsWakil),
    n: e.n, nSinyal: e.nSinyal, nTanpaQuote: e.nTanpaQuote, nTanpaJual, tokenUnik: new Set(siap.map((z) => z.p.tokenId)).size,
    menangPct: r2(e.menang * 100), total: r2(e.total), tanpaTerbaik: r2(e.tanpaTerbaik),
    paruh1: r2(e.paruh1.tanpaTerbaik), paruh2: r2(e.paruh2.tanpaTerbaik), tetangga: e.tetangga.map(r2),
    totalStres: r2(e.totalStres), konsentrasiPct: konsentrasi(trades), hariTerbesarPct: r2(e.hariTerbesarPct),
    acak: ka.rata, menangDariSeed: ka.menangDari, lolos: e.lolos, lolosStres: e.lolosStres, kenapa: e.kenapa,
    pctTierSolana: r2((100 * nSol) / siap.length),
  };
}

// ═══════════════ 7. JALAN ═══════════════
console.log(`KX — exit dicocokkan lama pegang | rentang ${new Date(SEJAK).toISOString().slice(0, 10)} → ${new Date(KINI).toISOString().slice(0, 10)} | SL −${SL}%`);
const sel: Sel[] = [];
const ringkasT: Array<{ handle: string; T: number; Tparuh1: number; nPemicu: number; nTanpaJual: number }> = [];

for (const h of HANDLE) {
  const T = medianPegang(h, SEJAK, KINI);
  const T1 = medianPegang(h, SEJAK, TENGAH);
  const pem = pemicuUntuk(h);
  ringkasT.push({ handle: h, T: r2(T), Tparuh1: r2(T1), nPemicu: pem.length, nTanpaJual: pem.filter((p) => p.tJualMnt === null).length });
  if (!Number.isFinite(T) || pem.length === 0) { console.log(`— ${h}: T tidak terdefinisi / tanpa pemicu`); continue; }
  for (const modal of [38, 8]) {
    for (const [kode, fakt] of [["X1", 1], ["X0.5", 0.5], ["X1.5", 1.5]] as Array<[string, number]>) {
      const s = uji(h, kode, () => T * fakt, T * fakt, pem, modal);
      if (s) sel.push(s);
    }
    const sj = uji(h, "XJ", (p) => p.tJualMnt, T, pem, modal);   // ts per-sinyal; tsWakil hanya untuk pola tetangga
    if (sj) sel.push(sj);
  }
}

console.log("\n-- T per handle --");
console.log("handle | T (mnt) | T paruh-1 (mnt) | pemicu | tanpa event jual");
for (const r of ringkasT) console.log(`${r.handle.padEnd(18)} | ${String(r.T).padStart(9)} | ${String(r.Tparuh1).padStart(9)} | ${String(r.nPemicu).padStart(6)} | ${r.nTanpaJual}`);

console.log("\n-- SEL KX --");
console.log("handle | exit | $ | ts mnt | n/sinyal | token | menang% | total | tanpaTerbaik | paruh1/2 | konsentr | stres | acak (kalah dari N seed) | vonis");
for (const s of sel.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)) {
  console.log(`${s.lolos ? "✅" : "—"} ${s.handle.padEnd(17)} | ${s.exit.padEnd(5)} | ${String(s.modal).padStart(2)} | ${String(s.tsMnt).padStart(8)} | ${String(s.n).padStart(3)}/${String(s.nSinyal).padStart(3)} | ${String(s.tokenUnik).padStart(3)} | ${String(s.menangPct).padStart(5)} | ${f1(s.total).padStart(9)} | ${f1(s.tanpaTerbaik).padStart(9)} | ${f1(s.paruh1)}/${f1(s.paruh2)} | ${String(s.konsentrasiPct).padStart(5)}% | ${f1(s.totalStres).padStart(9)} | ${f1(s.acak).padStart(8)} (${s.menangDariSeed}/${N_SEED}) | ${s.lolos ? "LOLOS" : s.kenapa}`);
}

// ── uji PECAH-WAKTU (§T.6): T dari paruh 1, diterapkan HANYA pada sinyal paruh 2 ──
console.log("\n-- PECAH-WAKTU: T dari paruh 1, diterapkan pada sinyal paruh 2 saja (penawar kebocoran) --");
const pecah: Array<Record<string, unknown>> = [];
for (const h of HANDLE) {
  const T1 = medianPegang(h, SEJAK, TENGAH);
  if (!Number.isFinite(T1)) continue;
  const pem = pemicuUntuk(h).filter((p) => p.waktu >= TENGAH);
  if (pem.length === 0) continue;
  const { siap, konteks } = siapkan(pem, () => T1);
  if (siap.length === 0) continue;
  const pola = exitWaktu(T1);
  const trades = jalankan(siap, 38, pola);
  const tot = trades.reduce((a, b) => a + b.net, 0);
  const ka = kontrolAcak(siap, 38, pola, 991 + h.length, tot);
  pecah.push({ handle: h, Tparuh1: r2(T1), n: trades.length, nSinyal: konteks.nSinyal, total: r2(tot), acak: ka.rata, menangDariSeed: ka.menangDari, konsentrasiPct: konsentrasi(trades) });
  console.log(`${h.padEnd(18)} | T1 ${String(r2(T1)).padStart(9)} mnt | n ${String(trades.length).padStart(3)}/${String(konteks.nSinyal).padStart(3)} | total ${f1(tot).padStart(9)} | acak ${f1(ka.rata).padStart(8)} (kalah dari ${ka.menangDari}/${N_SEED})`);
}

const lolosPenuh = sel.filter((s) => s.lolos && s.lolosStres && s.total > s.acak);
console.log(`\nSEL LOLOS PENUH (evaluasi + stres + kontrol acak): ${lolosPenuh.length} dari ${sel.length}${lolosPenuh.length ? " → " + lolosPenuh.map((s) => `${s.handle}/${s.exit}/$${s.modal}`).join(", ") : ""}`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify({
  dibuat: new Date().toISOString(), praRegistrasi: "docs/riset/RANCANGAN-KLAN.md §TAMBAHAN (bf99cf9)",
  rentang: { dari: new Date(SEJAK).toISOString(), sampai: new Date(KINI).toISOString(), tengah: new Date(TENGAH).toISOString() },
  slPct: SL, nSeed: N_SEED, handle: HANDLE, T: ringkasT, sel, pecahWaktu: pecah,
  lolosPenuh: lolosPenuh.map((s) => `${s.handle}/${s.exit}/$${s.modal}`),
}, null, 2));
console.log(`Ditulis: ${OUT}.json`);
