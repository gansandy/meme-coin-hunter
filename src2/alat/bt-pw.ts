// KELUARGA PW (17 Sep 2026) — "PEMENANG": rekayasa balik wallet paling untung.
//
// Perintah pemilik: "cek masing-masing wallet pemenang terbanyak. pelajari cara dia entry dan keluar, mengapa dia
// entry di sana dan keluar di mana". Jadi ini BUKAN riset copy-trade (ikut mentah sudah terbukti rugi — hasil-u.md
// U-1: Solana top-20 −$298/131 kesempatan, RH top-20 −$917/641). Yang dicari: ATURAN masuk/keluar di balik trade
// mereka, lalu diuji apakah aturan itu masih untung dengan LATENSI kita (45–165 dtk Solana) dan BIAYA kita.
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/…/scratchpad/bt-data.db npx tsx src2/alat/bt-pw.ts
//   opsi: --topN 30 --minTokenUntung 3 --botTxJam 25 --out docs/riset/hasil-pw --uji 1 --seed 200
//
// ATURAN KEJUJURAN
//   • Harga trade Solana (wb_tape hanya punya USD + amountNative SOL) = snapshot token TERDEKAT dalam ±90 dtk
//     (kadens snapshot p50 = 60 dtk; pelajaran hasil-q). Baris tanpa token/snapshot DIBUANG dan dihitung sebagai
//     lubang cakupan — bukan diam-diam. Robinhood memakai `price`/`amount` asli per trade, jadi eksak.
//   • PnL terealisasi = FIFO atas beli YANG TERAMATI saja. Jual tanpa beli teramati (posisi dibuka sebelum tape
//     mulai) TIDAK dihitung untung. Sisa posisi terbuka tidak dihitung untung (unrealized diabaikan).
//   • Fitur sebuah trade hanya dari data ≤ waktu trade KECUALI fitur yang memang bersifat hasil (fraksi puncak,
//     lama pegang) — fitur hasil dipakai untuk MENJELASKAN wallet, tidak pernah jadi pemicu aturan.
//   • Aturan turunan diuji lewat lib-bt (TTL, unresolved, ledger sinyal penuh) + kontrol acak-sesudah 200 seed
//     paired. Penyebut = SELURUH pemicu, termasuk no-fill.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, loadJalur, pilihMasuk, simulasiLengkap, f1, namaExit,
  FEE_DEFAULT, type Evaluasi, type Exit, type Snap, type Trade,
} from "./lib-bt.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const TOP_N = argN("topN", 30);
const MIN_TOKEN_UNTUNG = argN("minTokenUntung", 3);
const BOT_TX_JAM = argN("botTxJam", 25);
const TOL_HARGA_MS = argN("tolHargaDetik", 90) * 1000;
const OUT = argS("out", "docs/riset/hasil-pw");
const PAKAI_UJI = argN("uji", 1) === 1;
const N_SEED = argN("seed", 200);
const MODAL = argN("modal", 40);
const JEDA = argN("jeda", 45) * 1000;

const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const pct = (v: number[], p: number): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]!; };
const r1 = (n: number): number => Math.round(n * 10) / 10;

// ═══════════════════════════════ 1. TAPE → LEDGER PER (WALLET, TOKEN) ═══════════════════════════════

interface Tok { id: number; chain: string; ca: string; symbol: string | null; lahir: number | null }
interface Tx { ts: number; side: "B" | "S"; usd: number; harga: number; qty: number }
interface Posisi { wallet: string; handle: string | null; chain: string; tok: Tok; tx: Tx[] }

const tokRows = db.prepare("SELECT id, chain, lower(address) ca, symbol, pair_created_at lahir, first_seen_at fs FROM tokens WHERE chain IN ('solana','robinhood')")
  .all() as Array<{ id: number; chain: string; ca: string; symbol: string | null; lahir: number | null; fs: number | null }>;
const tokBy = new Map<string, Tok>();
for (const t of tokRows) tokBy.set(`${t.chain}|${t.ca}`, { id: t.id, chain: t.chain, ca: t.ca, symbol: t.symbol, lahir: t.lahir ?? t.fs });

const snapCache = new Map<number, Snap[]>();
function snapsPenuh(tokenId: number): Snap[] {
  let s = snapCache.get(tokenId);
  if (!s) { s = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id=? AND price_usd>0 ORDER BY ts").all(tokenId) as Snap[]; snapCache.set(tokenId, s); }
  return s;
}
/** Indeks snapshot terakhir dengan ts ≤ t (−1 bila tidak ada). */
function iSebelum(s: Snap[], t: number): number {
  let lo = 0, hi = s.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
/** Snapshot TERDEKAT dalam toleransi (dua arah) — dipakai hanya untuk harga trade Solana. */
function snapTerdekat(s: Snap[], t: number, tol: number): Snap | null {
  if (!s.length) return null;
  const i = iSebelum(s, t);
  let best: Snap | null = null, bd = Infinity;
  for (const k of [i, i + 1]) { if (k < 0 || k >= s.length) continue; const d = Math.abs(s[k]!.ts - t); if (d < bd) { bd = d; best = s[k]!; } }
  return bd <= tol ? best : null;
}

interface TapeBaris { ts: number; wallet: string; side: "B" | "S"; usd: number }
const tapeToken = new Map<number, TapeBaris[]>();   // aliran seluruh wallet per token (untuk "kerumunan")

const posisi = new Map<string, Posisi>();
const cakupan = { solanaTotal: 0, solanaPakai: 0, solanaTanpaToken: 0, solanaTanpaHarga: 0, rhTotal: 0, rhPakai: 0 };

function tambah(wallet: string, handle: string | null, tok: Tok, tx: Tx): void {
  const k = `${wallet}|${tok.id}`;
  let p = posisi.get(k);
  if (!p) { p = { wallet, handle, chain: tok.chain, tok, tx: [] }; posisi.set(k, p); }
  p.tx.push(tx);
  let tt = tapeToken.get(tok.id); if (!tt) { tt = []; tapeToken.set(tok.id, tt); }
  tt.push({ ts: tx.ts, wallet, side: tx.side, usd: tx.usd });
}

for (const r of db.prepare("SELECT ts_ms ts, wallet, handle, side, usd, lower(token_address) ca FROM wb_tape WHERE usd>0 AND chain='solana' ORDER BY ts_ms")
  .all() as Array<{ ts: number; wallet: string; handle: string | null; side: string; usd: number; ca: string }>) {
  cakupan.solanaTotal++;
  const tok = tokBy.get(`solana|${r.ca}`); if (!tok) { cakupan.solanaTanpaToken++; continue; }
  const sn = snapTerdekat(snapsPenuh(tok.id), r.ts, TOL_HARGA_MS); if (!sn) { cakupan.solanaTanpaHarga++; continue; }
  cakupan.solanaPakai++;
  tambah(r.wallet, r.handle, tok, { ts: r.ts, side: r.side === "BUY" ? "B" : "S", usd: r.usd, harga: sn.p, qty: r.usd / sn.p });
}
for (const r of db.prepare("SELECT ts_ms ts, wallet, handle, side, usd, amount, price, lower(token) ca, symbol FROM rh_tape WHERE usd>0 AND price>0 AND amount>0 ORDER BY ts_ms")
  .all() as Array<{ ts: number; wallet: string; handle: string | null; side: string; usd: number; amount: number; price: number; ca: string; symbol: string | null }>) {
  cakupan.rhTotal++;
  const tok = tokBy.get(`robinhood|${r.ca}`) ?? { id: -1, chain: "robinhood", ca: r.ca, symbol: r.symbol, lahir: null };
  cakupan.rhPakai++;
  tambah(r.wallet, r.handle, tok, { ts: r.ts, side: r.side === "buy" ? "B" : "S", usd: r.usd, harga: r.price, qty: r.amount });
}
for (const v of tapeToken.values()) v.sort((a, b) => a.ts - b.ts);

// ═══════════════════════════════ 2. EPISODE (POSISI BULAT) + PnL FIFO ═══════════════════════════════

interface Episode {
  wallet: string; handle: string | null; chain: string; tokenId: number; ca: string; symbol: string | null;
  beli: Tx[]; jual: Tx[]; tsMasuk: number; tsKeluar: number | null;
  biayaMasuk: number; qtyBeli: number; qtyJual: number; hasilJual: number; realized: number; tuntas: boolean;
}
/** Pecah aliran tx satu (wallet,token) jadi episode: dari beli pertama saat FLAT sampai posisi kembali ≈0. */
function episodeDari(p: Posisi): Episode[] {
  const out: Episode[] = []; let cur: Episode | null = null; let qty = 0; let lot: Array<{ q: number; h: number }> = [];
  for (const t of p.tx) {
    if (t.side === "B") {
      if (!cur) { cur = { wallet: p.wallet, handle: p.handle, chain: p.chain, tokenId: p.tok.id, ca: p.tok.ca, symbol: p.tok.symbol, beli: [], jual: [], tsMasuk: t.ts, tsKeluar: null, biayaMasuk: 0, qtyBeli: 0, qtyJual: 0, hasilJual: 0, realized: 0, tuntas: false }; lot = []; }
      cur.beli.push(t); cur.biayaMasuk += t.usd; cur.qtyBeli += t.qty; qty += t.qty; lot.push({ q: t.qty, h: t.harga });
    } else {
      if (!cur) continue;                                  // jual tanpa beli teramati → tidak dihitung
      let q = t.qty;
      while (q > 1e-12 && lot.length) { const l = lot[0]!; const take = Math.min(q, l.q); cur.realized += take * (t.harga - l.h); l.q -= take; q -= take; qty -= take; if (l.q <= 1e-12) lot.shift(); }
      cur.jual.push(t); cur.qtyJual += t.qty - q; cur.hasilJual += (t.qty - q) * t.harga; cur.tsKeluar = t.ts;
      if (qty <= cur.qtyBeli * 0.02) { cur.tuntas = true; out.push(cur); cur = null; qty = 0; lot = []; }
    }
  }
  if (cur && cur.jual.length) out.push(cur);               // episode belum tuntas (masih pegang sisa)
  return out;
}

interface Wallet {
  wallet: string; handle: string | null; chain: string; realized: number; tokenUntung: number; tokenRugi: number;
  tokenN: number; txN: number; beliUsd: number; jualUsd: number; maksTxJam: number; hariAktif: number;
  eps: Episode[]; medianBeliUsd: number;
}
const wallets = new Map<string, Wallet>();
for (const p of posisi.values()) {
  const eps = episodeDari(p);
  const kunci = `${p.chain}|${p.wallet}`;
  let w = wallets.get(kunci);
  if (!w) { w = { wallet: p.wallet, handle: p.handle, chain: p.chain, realized: 0, tokenUntung: 0, tokenRugi: 0, tokenN: 0, txN: 0, beliUsd: 0, jualUsd: 0, maksTxJam: 0, hariAktif: 0, eps: [], medianBeliUsd: 0 }; wallets.set(kunci, w); }
  const rTok = eps.reduce((a, e) => a + e.realized, 0);
  const adaJual = eps.some((e) => e.jual.length > 0);
  w.tokenN++; w.txN += p.tx.length; w.realized += rTok; w.eps.push(...eps);
  for (const t of p.tx) { if (t.side === "B") w.beliUsd += t.usd; else w.jualUsd += t.usd; }
  if (adaJual) { if (rTok > 0) w.tokenUntung++; else w.tokenRugi++; }
}
for (const w of wallets.values()) {
  const ts = w.eps.flatMap((e) => [...e.beli, ...e.jual]).map((t) => t.ts).sort((a, b) => a - b);
  let mx = 0, j = 0; for (let i = 0; i < ts.length; i++) { while (ts[i]! - ts[j]! > 3600e3) j++; mx = Math.max(mx, i - j + 1); }
  w.maksTxJam = mx;
  w.hariAktif = new Set(ts.map((t) => Math.floor(t / 86400e3))).size;
  w.medianBeliUsd = med(w.eps.flatMap((e) => e.beli.map((b) => b.usd)));
}

const pemenang = (chain: string): Wallet[] => [...wallets.values()]
  .filter((w) => w.chain === chain && w.realized > 0 && w.tokenUntung >= MIN_TOKEN_UNTUNG && w.maksTxJam <= BOT_TX_JAM)
  .sort((a, b) => b.realized - a.realized).slice(0, TOP_N);

// ═══════════════════════════════ 3. ATENSI (ALERT KOL / POST ALPHA) ═══════════════════════════════
const alertPer = new Map<string, number[]>();
for (const a of db.prepare("SELECT lower(ca) ca, chain, pada FROM kol_alert WHERE arah='beli' ORDER BY pada").all() as Array<{ ca: string; chain: string; pada: number }>) {
  const k = `${a.chain}|${a.ca}`; let v = alertPer.get(k); if (!v) { v = []; alertPer.set(k, v); } v.push(a.pada);
}
for (const p of db.prepare("SELECT lower(ca) ca, chain, pada FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chain: string; pada: number }>) {
  const k = `${p.chain}|${p.ca}`; let v = alertPer.get(k); if (!v) { v = []; alertPer.set(k, v); } v.push(p.pada);
}
for (const v of alertPer.values()) v.sort((a, b) => a - b);
/** Menit ke alert TERDEKAT SEBELUM t (null bila tak ada), dan jumlah alert dalam 60 mnt sebelum t. */
function atensiSebelum(chain: string, ca: string, t: number): { menitSejakAlert: number | null; nAlert60: number } {
  const v = alertPer.get(`${chain}|${ca}`); if (!v) return { menitSejakAlert: null, nAlert60: 0 };
  let last: number | null = null, n = 0;
  for (const x of v) { if (x > t) break; last = x; if (t - x <= 3600e3) n++; }
  return { menitSejakAlert: last === null ? null : (t - last) / 60e3, nAlert60: n };
}
/** Menit ke alert pertama SESUDAH t (null bila tak ada) — hanya untuk MENJELASKAN, tidak boleh jadi pemicu. */
function atensiSesudah(chain: string, ca: string, t: number): number | null {
  const v = alertPer.get(`${chain}|${ca}`); if (!v) return null;
  const x = v.find((z) => z > t); return x === undefined ? null : (x - t) / 60e3;
}

// ═══════════════════════════════ 4. FITUR MASUK & KELUAR PER EPISODE ═══════════════════════════════

interface FiturMasuk {
  umurDetik: number | null; posisi1j: number | null; posisi6j: number | null; ddAth6j: number | null;
  holderTren30m: number | null; volTren30m: number | null; nBeliTangga: number; ukuranVsBiasa: number;
  netTape5m: number | null; menitSejakAlert: number | null; nAlert60: number; menitKeAlertBerikut: number | null;
  liqUsd: number | null; mcapUsd: number | null;
}
interface FiturKeluar {
  pegangMenit: number | null; irisan: number; fraksiPuncak: number | null; turunDariPuncakPct: number | null;
  volTurunPct: number | null; holderTurun: boolean | null; kerumunanBeli5m: number | null; keJualSesudahAlert: boolean | null;
  multiple: number | null;
}
interface EpisodeKaya extends Episode { fm: FiturMasuk; fk: FiturKeluar; puncak6j: number | null }

function tapeNet(tokenId: number, dari: number, sampai: number, kecuali: string): { beli: number; jual: number } {
  const v = tapeToken.get(tokenId); if (!v) return { beli: 0, jual: 0 };
  let b = 0, j = 0;
  for (const x of v) { if (x.ts < dari) continue; if (x.ts > sampai) break; if (x.wallet === kecuali) continue; if (x.side === "B") b += x.usd; else j += x.usd; }
  return { beli: b, jual: j };
}
function tapeVol(tokenId: number, dari: number, sampai: number): number {
  const v = tapeToken.get(tokenId); if (!v) return 0;
  let s = 0; for (const x of v) { if (x.ts < dari) continue; if (x.ts > sampai) break; s += x.usd; } return s;
}

function perkaya(e: Episode, w: Wallet): EpisodeKaya {
  const s = e.tokenId > 0 ? snapsPenuh(e.tokenId) : [];
  const t0 = e.tsMasuk;
  const iMasuk = iSebelum(s, t0);
  const hargaMasuk = e.beli[0]!.harga;
  const tok = tokBy.get(`${e.chain}|${e.ca}`);
  const potong = (a: number, b: number): Snap[] => { const out: Snap[] = []; for (const x of s) { if (x.ts < a) continue; if (x.ts > b) break; out.push(x); } return out; };
  const s1 = potong(t0 - 3600e3, t0), s6 = potong(t0 - 6 * 3600e3, t0), s30 = potong(t0 - 30 * 60e3, t0);
  const rng = (arr: Snap[]): { lo: number; hi: number } | null => arr.length ? { lo: Math.min(...arr.map((x) => x.p)), hi: Math.max(...arr.map((x) => x.p)) } : null;
  const r1h = rng(s1), r6h = rng(s6);
  const holdA = s30.find((x) => x.hold !== null)?.hold ?? null, holdB = [...s30].reverse().find((x) => x.hold !== null)?.hold ?? null;
  const volSblm = tapeVol(e.tokenId, t0 - 30 * 60e3, t0 - 15 * 60e3), volSsdh = tapeVol(e.tokenId, t0 - 15 * 60e3, t0);
  const net5 = tapeNet(e.tokenId, t0 - 5 * 60e3, t0, e.wallet);
  const at = atensiSebelum(e.chain, e.ca, t0);
  const fm: FiturMasuk = {
    umurDetik: tok?.lahir ? Math.round((t0 - tok.lahir) / 1000) : null,
    posisi1j: r1h && r1h.hi > r1h.lo ? (hargaMasuk - r1h.lo) / (r1h.hi - r1h.lo) : null,
    posisi6j: r6h && r6h.hi > r6h.lo ? (hargaMasuk - r6h.lo) / (r6h.hi - r6h.lo) : null,
    ddAth6j: r6h && r6h.hi > 0 ? (hargaMasuk / r6h.hi - 1) * 100 : null,
    holderTren30m: holdA !== null && holdB !== null && holdA > 0 ? (holdB / holdA - 1) * 100 : null,
    volTren30m: volSblm > 0 ? (volSsdh / volSblm - 1) * 100 : null,
    nBeliTangga: e.beli.length,
    ukuranVsBiasa: w.medianBeliUsd > 0 ? e.beli[0]!.usd / w.medianBeliUsd : NaN,
    netTape5m: net5.beli + net5.jual > 0 ? (net5.beli - net5.jual) / (net5.beli + net5.jual) : null,
    menitSejakAlert: at.menitSejakAlert, nAlert60: at.nAlert60, menitKeAlertBerikut: atensiSesudah(e.chain, e.ca, t0),
    liqUsd: iMasuk >= 0 ? s[iMasuk]!.liq : null, mcapUsd: iMasuk >= 0 ? s[iMasuk]!.mcap : null,
  };
  const jual1 = e.jual[0] ?? null;
  const puncakArr = potong(t0, t0 + 6 * 3600e3).map((x) => x.p);
  const puncak6j = puncakArr.length ? Math.max(...puncakArr) : null;
  const hargaJualRata = e.qtyJual > 0 ? e.hasilJual / e.qtyJual : null;
  let volTurunPct: number | null = null, holderTurun: boolean | null = null, kerumunan: number | null = null, sesudahAlert: boolean | null = null, turunPuncak: number | null = null;
  if (jual1) {
    const vA = tapeVol(e.tokenId, jual1.ts - 10 * 60e3, jual1.ts - 5 * 60e3), vB = tapeVol(e.tokenId, jual1.ts - 5 * 60e3, jual1.ts);
    volTurunPct = vA > 0 ? (1 - vB / vA) * 100 : null;
    const sJ = potong(jual1.ts - 30 * 60e3, jual1.ts);
    const hA = sJ.find((x) => x.hold !== null)?.hold ?? null, hB = [...sJ].reverse().find((x) => x.hold !== null)?.hold ?? null;
    holderTurun = hA !== null && hB !== null ? hB < hA : null;
    const k5 = tapeNet(e.tokenId, jual1.ts, jual1.ts + 5 * 60e3, e.wallet);
    kerumunan = k5.beli + k5.jual > 0 ? (k5.beli - k5.jual) / (k5.beli + k5.jual) : null;
    const aS = atensiSebelum(e.chain, e.ca, jual1.ts);
    sesudahAlert = aS.menitSejakAlert !== null && aS.menitSejakAlert <= 60;
    const pPuncak = potong(t0, jual1.ts).map((x) => x.p);
    if (pPuncak.length) { const mx = Math.max(...pPuncak); turunPuncak = mx > 0 ? (jual1.harga / mx - 1) * 100 : null; }
  }
  const fk: FiturKeluar = {
    pegangMenit: e.tsKeluar ? (e.tsKeluar - t0) / 60e3 : null,
    irisan: e.jual.length,
    fraksiPuncak: hargaJualRata !== null && puncak6j && puncak6j > 0 ? hargaJualRata / puncak6j : null,
    turunDariPuncakPct: turunPuncak, volTurunPct, holderTurun, kerumunanBeli5m: kerumunan, keJualSesudahAlert: sesudahAlert,
    multiple: hargaJualRata !== null && hargaMasuk > 0 ? hargaJualRata / hargaMasuk : null,
  };
  return { ...e, fm, fk, puncak6j };
}

// ═══════════════════════════════ 5. ARKETIPE (dua sumbu: gaya MASUK × gaya KELUAR) ═══════════════════════════════
// Satu label tunggal terbukti terlalu kasar (versi pertama menaruh 9 wallet & 38 % PnL di "campuran"), jadi
// masuk dan keluar dinilai terpisah — memang dua keputusan yang berbeda.
type GayaMasuk = "sniper-lahir" | "breakout-puncak" | "pullback-ringan" | "dip-dalam" | "tak-jelas";
type GayaKeluar = "kilat" | "hari-sama" | "pegang-lama" | "tak-jelas";
function gayaMasuk(basis: EpisodeKaya[]): GayaMasuk {
  const umur = med(basis.map((e) => e.fm.umurDetik).filter((v): v is number => v !== null));
  const dd = med(basis.map((e) => e.fm.ddAth6j).filter((v): v is number => v !== null));
  const pos1 = med(basis.map((e) => e.fm.posisi1j).filter((v): v is number => v !== null));
  if (Number.isFinite(umur) && umur < 300) return "sniper-lahir";
  if (Number.isFinite(pos1) && pos1 >= 0.8) return "breakout-puncak";
  if (Number.isFinite(dd) && dd <= -25) return "dip-dalam";
  if (Number.isFinite(dd)) return "pullback-ringan";
  return "tak-jelas";
}
function gayaKeluar(basis: EpisodeKaya[]): GayaKeluar {
  const pegang = med(basis.map((e) => e.fk.pegangMenit).filter((v): v is number => v !== null));
  if (!Number.isFinite(pegang)) return "tak-jelas";
  if (pegang < 15) return "kilat";
  if (pegang > 360) return "pegang-lama";
  return "hari-sama";
}

// ═══════════════════════════════ 6. JALAN: PROFIL PEMENANG ═══════════════════════════════
interface ProfilWallet {
  chain: string; wallet: string; handle: string | null; realized: number; tokenUntung: number; tokenRugi: number;
  txN: number; maksTxJam: number; hariAktif: number; gayaMasuk: GayaMasuk; gayaKeluar: GayaKeluar; nEpisode: number; nEpisodeUntung: number;
  pnlTrade1Pct: number;
  medianUmurMasukDetik: number; medianDdAth6j: number; medianPosisi1j: number; medianPosisi6j: number;
  medianTangga: number; medianAlertSebelumMnt: number | null; pctAdaAlert60: number; medianNetTape5m: number;
  medianPegangMenit: number; medianIrisan: number; medianFraksiPuncak: number; medianMultiple: number;
  medianTurunDariPuncak: number; pctJualKeKerumunan: number; medianUkuranBeli: number;
  contoh: Array<{ symbol: string | null; ca: string; realized: number; cerita: string }>;
}

function cerita(e: EpisodeKaya): string {
  const p: string[] = [];
  const u = e.fm.umurDetik;
  p.push(u === null ? "masuk (umur token tak diketahui)" : u < 120 ? `masuk ${u} dtk setelah pool lahir` : u < 3600 ? `masuk ${Math.round(u / 60)} mnt setelah lahir` : `masuk saat token berumur ${(u / 3600).toFixed(1)} jam`);
  if (e.fm.ddAth6j !== null) p.push(e.fm.ddAth6j < -5 ? `di ${e.fm.ddAth6j.toFixed(0)} % dari puncak 6 j` : `di/ dekat puncak 6 j (${e.fm.ddAth6j.toFixed(0)} %)`);
  if (e.fm.posisi1j !== null) p.push(`posisi ${(e.fm.posisi1j * 100).toFixed(0)} % rentang 1 j`);
  if (e.fm.nAlert60 > 0) p.push(`${e.fm.nAlert60} alert KOL dalam 60 mnt sebelumnya${e.fm.menitSejakAlert !== null ? ` (terakhir ${e.fm.menitSejakAlert.toFixed(0)} mnt lalu)` : ""}`);
  else if (e.fm.menitKeAlertBerikut !== null && e.fm.menitKeAlertBerikut < 120) p.push(`SEBELUM alert KOL (alert baru ${e.fm.menitKeAlertBerikut.toFixed(0)} mnt kemudian)`);
  else p.push("tanpa alert KOL di sekitarnya");
  if (e.fm.netTape5m !== null) p.push(e.fm.netTape5m < -0.2 ? `saat tape trader lain justru NET JUAL (${(e.fm.netTape5m * 100).toFixed(0)} %)` : e.fm.netTape5m > 0.2 ? `ikut arus beli tape (+${(e.fm.netTape5m * 100).toFixed(0)} %)` : "tape seimbang");
  p.push(`$${e.biayaMasuk.toFixed(0)} dalam ${e.beli.length} beli`);
  const q: string[] = [];
  if (e.fk.pegangMenit !== null) q.push(`keluar setelah ${e.fk.pegangMenit < 60 ? `${e.fk.pegangMenit.toFixed(0)} mnt` : `${(e.fk.pegangMenit / 60).toFixed(1)} jam`} dalam ${e.fk.irisan} irisan`);
  if (e.fk.turunDariPuncakPct !== null) q.push(`jual pertama ${e.fk.turunDariPuncakPct.toFixed(0)} % dari puncak berjalan`);
  if (e.fk.volTurunPct !== null && e.fk.volTurunPct > 20) q.push(`volume tape 5 mnt turun ${e.fk.volTurunPct.toFixed(0)} %`);
  if (e.fk.kerumunanBeli5m !== null && e.fk.kerumunanBeli5m > 0.3) q.push("dijual ke kerumunan yang masih beli");
  if (e.fk.fraksiPuncak !== null) q.push(`menangkap ${(e.fk.fraksiPuncak * 100).toFixed(0)} % puncak 6 j`);
  if (e.fk.multiple !== null) q.push(`${e.fk.multiple.toFixed(2)}× harga masuk`);
  return `${p.join(", ")}; ${q.join(", ")}; net $${e.realized.toFixed(0)}`;
}

function profil(w: Wallet): ProfilWallet {
  const eps = w.eps.map((e) => perkaya(e, w));
  const untung = eps.filter((e) => e.realized > 0);
  const basis = untung.length >= 3 ? untung : eps;
  const mm = (f: (e: EpisodeKaya) => number | null | undefined): number => med(basis.map(f).filter((v): v is number => typeof v === "number" && Number.isFinite(v)));
  const contoh = [...untung].sort((a, b) => b.realized - a.realized).slice(0, 3).map((e) => ({ symbol: e.symbol, ca: e.ca, realized: r1(e.realized), cerita: cerita(e) }));
  const terbesar = untung.length ? Math.max(...untung.map((e) => e.realized)) : 0;
  return {
    chain: w.chain, wallet: w.wallet, handle: w.handle, realized: r1(w.realized), tokenUntung: w.tokenUntung, tokenRugi: w.tokenRugi,
    txN: w.txN, maksTxJam: w.maksTxJam, hariAktif: w.hariAktif, gayaMasuk: gayaMasuk(basis), gayaKeluar: gayaKeluar(basis), nEpisode: eps.length, nEpisodeUntung: untung.length,
    pnlTrade1Pct: w.realized > 0 ? r1((terbesar / w.realized) * 100) : 0,
    medianUmurMasukDetik: r1(mm((e) => e.fm.umurDetik)), medianDdAth6j: r1(mm((e) => e.fm.ddAth6j)), medianPosisi1j: r1(mm((e) => e.fm.posisi1j)),
    medianPosisi6j: r1(mm((e) => e.fm.posisi6j)), medianTangga: r1(mm((e) => e.fm.nBeliTangga)),
    medianAlertSebelumMnt: (() => { const v = mm((e) => e.fm.menitSejakAlert); return Number.isFinite(v) ? r1(v) : null; })(),
    pctAdaAlert60: r1((basis.filter((e) => e.fm.nAlert60 > 0).length / Math.max(1, basis.length)) * 100),
    medianNetTape5m: r1(mm((e) => e.fm.netTape5m)), medianPegangMenit: r1(mm((e) => e.fk.pegangMenit)), medianIrisan: r1(mm((e) => e.fk.irisan)),
    medianFraksiPuncak: r1(mm((e) => e.fk.fraksiPuncak)), medianMultiple: r1(mm((e) => e.fk.multiple)), medianTurunDariPuncak: r1(mm((e) => e.fk.turunDariPuncakPct)),
    pctJualKeKerumunan: r1((basis.filter((e) => (e.fk.kerumunanBeli5m ?? -1) > 0.3).length / Math.max(1, basis.length)) * 100),
    medianUkuranBeli: r1(mm((e) => e.beli[0]?.usd)),
    contoh,
  };
}

const menangSol = pemenang("solana"), menangRh = pemenang("robinhood");
const profilSol = menangSol.map(profil);
const profilRh = menangRh.map(profil);

// ── Agregat fitur: episode PEMENANG-untung vs PEMENANG-rugi vs POPULASI non-bot lain.
// Ini bukti "mengapa dia masuk di sana": fitur yang membedakan harus beda antar kelompok, bukan cuma beda dari nol.
interface Agregat {
  n: number; umurMenit: number; ddAth6j: number; posisi1j: number; posisi6j: number; tangga: number;
  pctAlert60: number; menitSejakAlert: number; netTape5m: number; pctMasukSaatLainJual: number;
  pegangMenit: number; irisan: number; fraksiPuncak: number; multiple: number; turunDariPuncak: number;
  pctJualKeKerumunan: number; pctVolTurun30: number; ukuranBeliUsd: number;
}
function agregat(eps: EpisodeKaya[]): Agregat {
  const mm = (f: (e: EpisodeKaya) => number | null | undefined): number => r1(med(eps.map(f).filter((v): v is number => typeof v === "number" && Number.isFinite(v))));
  const share = (f: (e: EpisodeKaya) => boolean): number => r1((eps.filter(f).length / Math.max(1, eps.length)) * 100);
  return {
    n: eps.length, umurMenit: r1(mm((e) => e.fm.umurDetik) / 60), ddAth6j: mm((e) => e.fm.ddAth6j), posisi1j: mm((e) => e.fm.posisi1j),
    posisi6j: mm((e) => e.fm.posisi6j), tangga: mm((e) => e.fm.nBeliTangga), pctAlert60: share((e) => e.fm.nAlert60 > 0),
    menitSejakAlert: mm((e) => e.fm.menitSejakAlert), netTape5m: mm((e) => e.fm.netTape5m), pctMasukSaatLainJual: share((e) => (e.fm.netTape5m ?? 1) < -0.2),
    pegangMenit: mm((e) => e.fk.pegangMenit), irisan: mm((e) => e.fk.irisan), fraksiPuncak: mm((e) => e.fk.fraksiPuncak),
    multiple: mm((e) => e.fk.multiple), turunDariPuncak: mm((e) => e.fk.turunDariPuncakPct),
    pctJualKeKerumunan: share((e) => (e.fk.kerumunanBeli5m ?? -1) > 0.3), pctVolTurun30: share((e) => (e.fk.volTurunPct ?? -1) > 30),
    ukuranBeliUsd: mm((e) => e.beli[0]?.usd),
  };
}
const setMenang = new Set([...menangSol, ...menangRh].map((w) => `${w.chain}|${w.wallet}`));
const epsMenang = [...menangSol, ...menangRh].flatMap((w) => w.eps.map((e) => perkaya(e, w)));
const populasi: EpisodeKaya[] = [];
{
  const lain = [...wallets.values()].filter((w) => !setMenang.has(`${w.chain}|${w.wallet}`) && w.maksTxJam <= BOT_TX_JAM && w.eps.length > 0);
  const semua = lain.flatMap((w) => w.eps.map((e) => ({ e, w })));
  const langkah = Math.max(1, Math.floor(semua.length / 4000));
  for (let i = 0; i < semua.length; i += langkah) { const x = semua[i]!; populasi.push(perkaya(x.e, x.w)); }
}
const agg = {
  pemenangUntung: agregat(epsMenang.filter((e) => e.realized > 0)),
  pemenangRugi: agregat(epsMenang.filter((e) => e.realized <= 0 && e.jual.length > 0)),
  populasiNonBot: agregat(populasi.filter((e) => e.jual.length > 0)),
  populasiUntung: agregat(populasi.filter((e) => e.realized > 0)),
};

// ═══════════════════════════════ 7. ARC (agregat wallet, cakupan tipis) ═══════════════════════════════
interface ArcRing { nWallet: number; nUntung: number; pnlUntung: number; pnlRugi: number; medianTokenN: number; medianTxN: number; top: Array<{ wallet: string; net: number; tokenN: number; txN: number }> }
function arcRingkas(): ArcRing | null {
  try {
    const rows = db.prepare("SELECT wallet, beli_usd b, jual_usd j, net_usd net, token_n tn, tx_n xn FROM arc_trader").all() as Array<{ wallet: string; b: number; j: number; net: number; tn: number; xn: number }>;
    if (!rows.length) return null;
    const untung = rows.filter((r) => r.net > 0 && r.j > 0);
    return {
      nWallet: rows.length, nUntung: untung.length,
      pnlUntung: r1(untung.reduce((a, r) => a + r.net, 0)), pnlRugi: r1(rows.filter((r) => r.net <= 0).reduce((a, r) => a + r.net, 0)),
      medianTokenN: med(rows.map((r) => r.tn)), medianTxN: med(rows.map((r) => r.xn)),
      top: untung.sort((a, b) => b.net - a.net).slice(0, 10).map((r) => ({ wallet: r.wallet, net: r1(r.net), tokenN: r.tn, txN: r.xn })),
    };
  } catch { return null; }
}
const arc = arcRingkas();

// ═══════════════════════════════ 8. ATURAN TURUNAN + UJI ═══════════════════════════════
// Pemicu diturunkan dari arketipe yang LATENSI-nya masuk akal (bukan sniper blok-lahir). Seluruh pemicu hanya
// memakai informasi ≤ waktu pemicu. Dipindai di atas SNAPSHOT (kadens ~60 dtk) supaya bisa dijalankan live.
interface Titik { chain: string; tokenId: number; waktu: number; label: string }

const tokenChain = new Map<number, string>();
for (const t of tokRows) tokenChain.set(t.id, t.chain);

/** Token yang punya alert KOL (semesta yang memang kita pantau live). */
const tokenBerAlert = new Set<number>();
for (const a of db.prepare("SELECT DISTINCT lower(ca) ca, chain FROM kol_alert WHERE arah='beli'").all() as Array<{ ca: string; chain: string }>) {
  const t = tokBy.get(`${a.chain}|${a.ca}`); if (t) tokenBerAlert.add(t.id);
}

/**
 * Aturan DIP: sesudah alert KOL, tunggu harga turun ≥ `ddMin` % dari puncak SEJAK ALERT, umur token ≥ `umurMinMnt`.
 * Opsi `holderNaik`: hanya masuk bila holder 30 mnt terakhir tidak turun (proksi "dip tanpa kabur"), sesuai
 * pengamatan pemenang dip-dalam. Satu pemicu per alert (dip pertama saja).
 */
function titikDip(ddMin: number, umurMinMnt: number, opsi?: { holderNaik?: boolean; tapeNetMin?: number; jendelaJam?: number }): Titik[] {
  const jendelaJam = opsi?.jendelaJam ?? 6;
  const out: Titik[] = [];
  for (const a of db.prepare("SELECT lower(ca) ca, chain, pada FROM kol_alert WHERE arah='beli' AND chain IN ('solana','robinhood') ORDER BY pada").all() as Array<{ ca: string; chain: string; pada: number }>) {
    const tok = tokBy.get(`${a.chain}|${a.ca}`); if (!tok) continue;
    if (tok.lahir && a.pada - tok.lahir < umurMinMnt * 60e3) continue;
    const s = snapsPenuh(tok.id);
    let puncak = 0;
    for (let i = 0; i < s.length; i++) {
      const x = s[i]!;
      if (x.ts < a.pada) continue;
      if (x.ts > a.pada + jendelaJam * 3600e3) break;
      if (x.p > puncak) puncak = x.p;
      if (puncak <= 0 || (x.p / puncak - 1) * 100 > -ddMin) continue;
      if (opsi?.holderNaik) {
        let hA: number | null = null;
        for (let k = i; k >= 0 && s[k]!.ts >= x.ts - 30 * 60e3; k--) if (s[k]!.hold !== null) hA = s[k]!.hold;
        if (hA === null || x.hold === null || x.hold < hA) break;
      }
      if (opsi?.tapeNetMin !== undefined) {
        const v = tapeToken.get(tok.id); let b = 0, j = 0;
        if (v) for (const z of v) { if (z.ts < x.ts - 5 * 60e3) continue; if (z.ts > x.ts) break; if (z.side === "B") b += z.usd; else j += z.usd; }
        if (b + j <= 0 || (b - j) / (b + j) < opsi.tapeNetMin) break;
      }
      out.push({ chain: a.chain, tokenId: tok.id, waktu: x.ts, label: `dip${ddMin}|${tok.symbol ?? tok.ca.slice(0, 6)}` }); break;
    }
  }
  return out;
}

/**
 * Aturan BO (momentum breakout): harga menembus tertinggi 60 menit terakhir DAN tape 5 mnt net-beli ≥ `netMin`.
 * Dipindai pada token yang punya alert KOL; satu pemicu per token per 60 menit.
 */
function titikBreakout(netMin: number, jam = 1): Titik[] {
  const out: Titik[] = [];
  for (const tokenId of tokenBerAlert) {
    const chain = tokenChain.get(tokenId); if (!chain) continue;
    const s = snapsPenuh(tokenId); if (s.length < 20) continue;
    let terakhir = 0;
    for (let i = 0; i < s.length; i++) {
      const x = s[i]!;
      if (x.ts - terakhir < 60 * 60e3) continue;
      let hi = 0, ada = false;
      for (let k = i - 1; k >= 0 && s[k]!.ts >= x.ts - jam * 3600e3; k--) { hi = Math.max(hi, s[k]!.p); ada = true; }
      if (!ada || hi <= 0 || x.p <= hi) continue;
      const v = tapeToken.get(tokenId);
      if (!v) continue;
      let b = 0, j = 0;
      for (const z of v) { if (z.ts < x.ts - 5 * 60e3) continue; if (z.ts > x.ts) break; if (z.side === "B") b += z.usd; else j += z.usd; }
      if (b + j <= 0 || (b - j) / (b + j) < netMin) continue;
      out.push({ chain, tokenId, waktu: x.ts, label: `bo|${tokenId}` }); terakhir = x.ts;
    }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Semesta pembanding: masuk langsung pada tiap alert KOL beli (keluarga copy-alert yang sudah dipakai bot). */
function titikAlertPolos(): Titik[] {
  const out: Titik[] = [];
  for (const a of db.prepare("SELECT lower(ca) ca, chain, pada FROM kol_alert WHERE arah='beli' AND chain IN ('solana','robinhood') ORDER BY pada").all() as Array<{ ca: string; chain: string; pada: number }>) {
    const tok = tokBy.get(`${a.chain}|${a.ca}`); if (!tok) continue;
    out.push({ chain: a.chain, tokenId: tok.id, waktu: a.pada, label: `alert|${tok.symbol ?? tok.ca.slice(0, 6)}` });
  }
  return out;
}

interface Siap { t: Titik; s: Snap[]; i0: number }
interface HasilUji { nama: string; nPemicu: number; nMasuk: number; modal: number; exit: string; ev: Evaluasi; kontrol: { rerata: number; median: number; p5: number; p95: number; seedMenang: number; nSeed: number } }

// Grid exit memakai pelajaran EXIT pemenang: jual BERTAHAP (porsi 0.5, median irisan pemenang = 2) dan trailing
// ≈ 30 % (pemenang memotong jual pertamanya ~−33 % dari puncak berjalan saat trade jadi rugi).
const GRID_PW: Exit[] = [];
for (const sl of [30, 50]) for (const tp1 of [60, 100]) for (const trail of [30, 51]) for (const ts of [60, 240]) GRID_PW.push({ sl, tp1, porsi: 0.5, trail, ts });

function siapkan(titik: Titik[], jendelaJam: number): { siap: Siap[]; konteks: { nSinyal: number; nTanpaQuote: number; nDataHilang: number } } {
  const konteks = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const siap: Siap[] = [];
  for (const t of titik) {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendelaJam * 3600e3);
    const m = pilihMasuk(s, t.waktu + JEDA);
    if (m.status === "tanpa_quote") konteks.nTanpaQuote++;
    else if (m.status === "data_hilang") konteks.nDataHilang++;
    else siap.push({ t, s, i0: m.i });
  }
  return { siap, konteks };
}

function ujiAturan(nama: string, titik: Titik[], jendelaJam = 6, modal = MODAL): HasilUji | null {
  if (!titik.length) return null;
  const { siap, konteks } = siapkan(titik, jendelaJam);
  if (siap.length < 10) return null;
  const tengah = med(titik.map((t) => t.waktu));
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, x, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  const hasil = GRID_PW.map((x) => ({ x, trades: jalankan(x) })).map((h) => ({ x: h.x, ev: evaluasi(h.trades, jalankan, h.x, tengah, 30, konteks) }));
  hasil.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
  const b0 = hasil[0]!;
  // kontrol acak-sesudah: masuk acak 0–60 mnt sesudah pemicu, exit yang sama, paired per pemicu
  const totals: number[] = [];
  for (let seed = 1; seed <= N_SEED; seed++) {
    let rng = (seed * 2654435761) >>> 0;
    const rnd = (): number => { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
    let tot = 0;
    for (const k of siap) {
      const m = pilihMasuk(k.s, k.t.waktu + JEDA + rnd() * (60 * 60e3 - JEDA));
      if (m.i < 0) continue;
      tot += simulasiLengkap(k.s, m.i, b0.x, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!).net;
    }
    totals.push(tot);
  }
  const u = [...totals].sort((a, b) => a - b);
  return {
    nama, nPemicu: titik.length, nMasuk: siap.length, modal, exit: namaExit(b0.x), ev: b0.ev,
    kontrol: { rerata: r1(totals.reduce((a, b) => a + b, 0) / N_SEED), median: r1(u[Math.floor(u.length / 2)] ?? 0), p5: r1(u[Math.floor(u.length * 0.05)] ?? 0), p95: r1(u[Math.floor(u.length * 0.95)] ?? 0), seedMenang: totals.filter((v) => v >= b0.ev.total).length, nSeed: N_SEED },
  };
}

// Perbandingan EXIT pada titik masuk yang SAMA — menguji pelajaran keluar pemenang (jual bertahap 2 irisan,
// potong ~−30 % dari puncak berjalan) terhadap exit satu-irisan.
const EXIT_BANDING: Array<{ nama: string; x: Exit }> = [
  { nama: "1 irisan: TP100 jual 100 %", x: { sl: 50, tp1: 100, porsi: 1, trail: 51, ts: 240 } },
  { nama: "1 irisan: TP60 jual 100 %", x: { sl: 30, tp1: 60, porsi: 1, trail: 30, ts: 240 } },
  { nama: "2 irisan: TP100/50 + trail 51", x: { sl: 50, tp1: 100, porsi: 0.5, trail: 51, ts: 240 } },
  { nama: "2 irisan: TP60/50 + trail 30", x: { sl: 30, tp1: 60, porsi: 0.5, trail: 30, ts: 240 } },
  { nama: "2 irisan: TP60/50 + trail 30 (time stop keras 60 mnt)", x: { sl: 30, tp1: 60, porsi: 0.5, trail: 30, ts: 60, timeStopMode: "keras" } },
];
interface HasilBanding { titikNama: string; nPemicu: number; nMasuk: number; exit: string; n: number; total: number; tanpaTerbaik: number; totalStres: number; menangPct: number }
function bandingExit(titikNama: string, titik: Titik[], jendelaJam = 6): HasilBanding[] {
  const { siap, konteks } = siapkan(titik, jendelaJam);
  if (siap.length < 10) return [];
  const tengah = med(titik.map((t) => t.waktu));
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, x, MODAL, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  return EXIT_BANDING.map((e) => {
    const ev = evaluasi(jalankan(e.x), jalankan, e.x, tengah, 30, konteks);
    return { titikNama, nPemicu: titik.length, nMasuk: siap.length, exit: e.nama, n: ev.n, total: r1(ev.total), tanpaTerbaik: r1(ev.tanpaTerbaik), totalStres: r1(ev.totalStres), menangPct: r1(ev.menang * 100) };
  });
}

const uji: HasilUji[] = [];
const banding: HasilBanding[] = [];
if (PAKAI_UJI) {
  for (const dd of [20, 30, 40, 50, 60, 70]) { const h = ujiAturan(`DIP-${dd}% sesudah alert`, titikDip(dd, 30)); if (h) uji.push(h); }
  for (const dd of [40, 50, 60]) { const h = ujiAturan(`DIP-${dd}% + holder tidak turun`, titikDip(dd, 30, { holderNaik: true })); if (h) uji.push(h); }
  for (const dd of [40, 50, 60]) { const h = ujiAturan(`DIP-${dd}% + tape net-beli ≥ 0,2`, titikDip(dd, 30, { tapeNetMin: 0.2 })); if (h) uji.push(h); }
  for (const nm of [0.2, 0.4]) { const h = ujiAturan(`BO high-1j + tape net ≥${nm}`, titikBreakout(nm)); if (h) uji.push(h); }
  // Ukuran posisi: biaya tetap per tx ($0,21 Solana) mengecil relatif saat modal naik; pct + slippage tidak.
  for (const m of [100, 300]) { const h = ujiAturan(`DIP-60% modal $${m}`, titikDip(60, 30), 6, m); if (h) uji.push(h); }
  banding.push(...bandingExit("alert KOL polos (jeda 45 dtk)", titikAlertPolos()));
  banding.push(...bandingExit("DIP-50 % sesudah alert", titikDip(50, 30)));
}

// ═══════════════════════════════ 9. KELUARAN ═══════════════════════════════
const out = {
  dibuat: new Date().toISOString(), kini: KINI, topN: TOP_N, minTokenUntung: MIN_TOKEN_UNTUNG, botTxJam: BOT_TX_JAM,
  cakupan, nWalletSolana: [...wallets.values()].filter((w) => w.chain === "solana").length, nWalletRh: [...wallets.values()].filter((w) => w.chain === "robinhood").length,
  pemenangSolana: profilSol, pemenangRobinhood: profilRh, arc, agregatFitur: agg,
  arketipeShare: (() => {
    const sh = (k: "gayaMasuk" | "gayaKeluar"): Record<string, { n: number; pnl: number; sharePct: number; chain: Record<string, number> }> => {
      const a: Record<string, { n: number; pnl: number; sharePct: number; chain: Record<string, number> }> = {};
      const tot = [...profilSol, ...profilRh].reduce((s, p) => s + p.realized, 0);
      for (const p of [...profilSol, ...profilRh]) { const g = p[k]; const x = a[g] ?? (a[g] = { n: 0, pnl: 0, sharePct: 0, chain: {} }); x.n++; x.pnl = r1(x.pnl + p.realized); x.chain[p.chain] = (x.chain[p.chain] ?? 0) + 1; }
      for (const v of Object.values(a)) v.sharePct = r1((v.pnl / tot) * 100);
      return a;
    };
    return { masuk: sh("gayaMasuk"), keluar: sh("gayaKeluar") };
  })(),
  bandingExit: banding,
  uji: uji.map((h) => ({
    nama: h.nama, nPemicu: h.nPemicu, nMasuk: h.nMasuk, modal: h.modal, exit: h.exit,
    n: h.ev.n, menangPct: r1(h.ev.menang * 100), total: r1(h.ev.total), tanpaTerbaik: r1(h.ev.tanpaTerbaik), totalStres: r1(h.ev.totalStres),
    tanpaFee: r1(h.ev.tanpaFee), lolos: h.ev.lolos, kenapa: h.ev.kenapa, unresolved: h.ev.nUnresolved, tanpaQuote: h.ev.nTanpaQuote, kontrol: h.kontrol,
  })),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(out, null, 2));

console.log(`\n═══ CAKUPAN ═══\nSolana tape ${cakupan.solanaTotal} baris → pakai ${cakupan.solanaPakai} (${(cakupan.solanaPakai / cakupan.solanaTotal * 100).toFixed(0)} %); tanpa token ${cakupan.solanaTanpaToken}, tanpa harga ±${TOL_HARGA_MS / 1000} dtk ${cakupan.solanaTanpaHarga}\nRobinhood tape ${cakupan.rhTotal} baris → pakai ${cakupan.rhPakai} (harga asli per trade)`);
for (const [nama, list] of [["SOLANA", profilSol], ["ROBINHOOD", profilRh]] as Array<[string, ProfilWallet[]]>) {
  console.log(`\n═══ PEMENANG ${nama} (top ${list.length}) ═══`);
  console.log("handle | net$ | tok+/- | masuk | keluar | umurMasuk | ddAth6j | pos1j | tangga | alert60% | pegang | irisan | fraksiPuncak | 1trade%");
  for (const p of list) {
    console.log(`${(p.handle ?? p.wallet.slice(0, 8)).padEnd(20)} | ${p.realized.toFixed(0).padStart(7)} | ${p.tokenUntung}/${p.tokenRugi} | ${p.gayaMasuk.padEnd(16)} | ${p.gayaKeluar.padEnd(11)} | ${Number.isFinite(p.medianUmurMasukDetik) ? `${(p.medianUmurMasukDetik / 60).toFixed(0)}m` : "?"} | ${Number.isFinite(p.medianDdAth6j) ? `${p.medianDdAth6j.toFixed(0)}%` : "?"} | ${Number.isFinite(p.medianPosisi1j) ? p.medianPosisi1j.toFixed(2) : "?"} | ${p.medianTangga} | ${p.pctAdaAlert60.toFixed(0)}% | ${Number.isFinite(p.medianPegangMenit) ? `${p.medianPegangMenit.toFixed(0)}m` : "?"} | ${p.medianIrisan} | ${Number.isFinite(p.medianFraksiPuncak) ? p.medianFraksiPuncak.toFixed(2) : "?"} | ${p.pnlTrade1Pct.toFixed(0)}%`);
  }
}
console.log(`\n═══ ARKETIPE (share PnL) ═══`);
for (const sumbu of ["masuk", "keluar"] as const) {
  console.log(` -- gaya ${sumbu} --`);
  for (const [k, v] of Object.entries(out.arketipeShare[sumbu]).sort((a, b) => b[1].pnl - a[1].pnl)) console.log(`  ${k.padEnd(18)} n=${v.n} PnL $${v.pnl.toFixed(0)} (${v.sharePct.toFixed(0)} %) ${JSON.stringify(v.chain)}`);
}
console.log(`\n═══ AGREGAT FITUR (median) ═══`);
{
  const kol = Object.keys(agg) as Array<keyof typeof agg>;
  const baris = Object.keys(agg.pemenangUntung) as Array<keyof Agregat>;
  console.log(`fitur`.padEnd(24) + kol.map((k) => k.padStart(18)).join(""));
  for (const b of baris) console.log(String(b).padEnd(24) + kol.map((k) => String(agg[k][b]).padStart(18)).join(""));
}
if (uji.length) {
  console.log(`\n═══ UJI ATURAN TURUNAN (modal $${MODAL}, jeda ${JEDA / 1000} dtk, fee nyata, kontrol acak-sesudah ${N_SEED} seed) ═══`);
  for (const h of uji) console.log(`${h.ev.lolos ? "✅" : "—"} ${h.nama.padEnd(30)} | $${h.modal} | ${h.exit} | n ${h.ev.n}/${h.nPemicu} menang ${(h.ev.menang * 100).toFixed(0)}% total ${f1(h.ev.total)} tanpaTerbaik ${f1(h.ev.tanpaTerbaik)} stres ${f1(h.ev.totalStres)} tanpaFee ${f1(h.ev.tanpaFee)} | kontrol med ${f1(h.kontrol.median)} (p5 ${f1(h.kontrol.p5)}…p95 ${f1(h.kontrol.p95)}; rata ${f1(h.kontrol.rerata)}) seed≥sinyal ${h.kontrol.seedMenang}/${h.kontrol.nSeed} | ${h.ev.kenapa}`);
}
if (banding.length) {
  console.log(`
═══ PERBANDINGAN EXIT PADA TITIK MASUK YANG SAMA (modal $${MODAL}) ═══`);
  let judul = "";
  for (const b of banding) {
    if (b.titikNama !== judul) { judul = b.titikNama; console.log(` -- ${judul} (masuk ${b.nMasuk}/${b.nPemicu} pemicu) --`); }
    console.log(`  ${b.exit.padEnd(52)} n ${String(b.n).padStart(5)} menang ${b.menangPct.toFixed(0).padStart(3)}% total ${f1(b.total).padStart(9)} tanpaTerbaik ${f1(b.tanpaTerbaik).padStart(9)} stres ${f1(b.totalStres).padStart(10)}`);
  }
}
console.log(`\ntertulis: ${OUT}.json`);
