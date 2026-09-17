// ============================================================================
// VARIAN MP — "MANUAL PEMILIK" (17 Sep 2026). Kalimat pemilik dikodekan APA ADANYA:
//
//   "cek narasi. cek holder, cari support buy, sell jika sudah naik dan volume berkurang, holder berkurang semua exit."
//
// Urutan PDF-nya: Attention → Catalyst → Flow → Structure → Entry.
//   NARASI   (Attention) — token masuk pengamatan hanya bila ada ≥ 2 sumber atensi INDEPENDEN dalam 6 jam:
//                          handle KOL berbeda (`kol_alert`), caller grup alpha (`caller_post`), handle tape
//                          (`rh_tape`/`wb_tape`), penyebutan X (`x_sebut`). BUKAN satu alert KOL seperti varian lain.
//   HOLDER   (Catalyst)  — holder naik ≥ mp.holderNaikPct % dalam 30 menit dan tidak sedang turun.
//   SUPPORT  (Structure) — harga menyentuh ZONA SUPPORT VALID `keputusan/support.ts` (≥ 2 komponen independen:
//                          swing low, resistensi jadi support, konsolidasi, volume node, VWAP, klaster beli,
//                          pantulan ulang, BOS/CHOCH). BUKAN "turun sekian % dari ATH".
//   EXIT                 — (a) sudah naik ≥ 20 % DAN volume 5 mnt turun 2 interval berturut < 60 % puncak → jual semua;
//                          (b) holder turun ≥ 2 % dari puncak → jual semua; (c) SL di bawah zona support (maks −25 %);
//                          (d) hard exit 6 jam.
//
// VONIS BACKTEST — **TIDAK LOLOS** (docs/riset/hasil-mp.md; pra-registrasi docs/riset/RANCANGAN-MP.md ditulis sebelum
// hasil dilihat). 15 hari, fee nyata, $38/posisi: n 59 (59 token unik), menang 17 %, total −$299,6, kedua paruh negatif,
// 0/4 exit tetangga positif; tanpa fee pun −$127,5; MP hanya mengalahkan 21/200 seed masuk-acak pada token & sinyal
// atensi yang SAMA (jadi aturan masuknya lebih buruk daripada acak). Diagnostik: bukan salah letak stop (SL datar −25 %
// memberi −$306,6). Yang membayar justru bagian EXIT pemilik: 9 posisi keluar "naik + volume kering" (+$109,7) lawan
// 50 posisi keluar SL (−$409,3); exit "holder turun" tidak pernah memicu.
//
// Tetap dipasang sebagai PAPER + KARTU SINYAL karena ini cara pemilik dan dia ingin mengikutinya manual. MP sengaja
// TIDAK ada di `pt.varianGerbang` → tidak pernah naik ke live otomatis. Kartu MP pertama memuat vonis di atas.
//
// Bila `holder_count` tidak tersedia untuk sebuah chain/token, syarat holder DILEWATI dan kartu menulis
// "holder: tidak diketahui" dengan tanda ⚠️ — tidak pernah diam-diam dianggap lolos.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions } from "../db/repos.js";
import { bukaPosisiUji, manualSell } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify, notifySinyal } from "../events.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup, type ZonaSupport } from "../keputusan/support.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";
import { logger } from "../util/logger.js";

export const KODE_MP = "MP";
const KV_MP = "mp_sudah_";              // + tokenId → waktu kartu MP terakhir
const KV_MP_MASUK = "mp_masuk_";        // + posisiId → {harga, ts, zonaLo}
const BAR_JAM = 4;                      // jalur harga yang diberikan ke deteksiSupport
const VOL_JENDELA_MS = 5 * 60e3;
const SNAP_BASI_MENIT = 10;             // snapshot terakhir lebih tua dari ini = tidak dipakai
const TOLERANSI_MS = 5 * 60e3;
const LOW_TOL = 0.995;                  // konfirmasi "tidak membuat low baru", toleransi 0,5 %

// ═══════════════════════════ 1. NARASI — atensi ≥ 2 sumber independen ═══════════════════════════
export interface TokAtensi { id: number; chain: string; symbol: string | null; address: string; pca: number | null; sumber: string[] }

/**
 * Token dengan ≥ `minSumber` sumber atensi INDEPENDEN dalam `jendelaMs` terakhir, untuk satu chain.
 * Satu sumber = satu identitas berbeda ("kol:<handle>", "alpha:<caller>", "tape:<handle>", "x:<handle>").
 * Query murni DB (tanpa jaringan) sehingga bisa diuji dengan DB in-memory.
 */
export function kandidatNarasi(db: Database.Database, chain: string, kini: number, jendelaMs: number, minSumber: number): TokAtensi[] {
  const dari = kini - jendelaMs;
  const peta = new Map<string, Set<string>>();
  const tambah = (ca: string | null, sumber: string | null): void => {
    if (!ca || !sumber) return;
    const k = ca.toLowerCase();
    const s = peta.get(k);
    if (s) s.add(sumber); else peta.set(k, new Set([sumber]));
  };
  const aman = <T>(sql: string, ...p: unknown[]): T[] => {
    try { return db.prepare(sql).all(...(p as never[])) as T[]; } catch { return []; }   // tabel bisa belum ada
  };
  type R = { ca: string | null; sumber: string | null };
  for (const r of aman<R>("SELECT DISTINCT lower(ca) ca, 'kol:' || lower(handle) sumber FROM kol_alert WHERE arah = 'beli' AND chain = ? AND pada >= ? AND pada <= ?", chain, dari, kini)) tambah(r.ca, r.sumber);
  for (const r of aman<R>("SELECT DISTINCT lower(ca) ca, 'alpha:' || lower(caller) sumber FROM caller_post WHERE chain = ? AND pada >= ? AND pada <= ?", chain, dari, kini)) tambah(r.ca, r.sumber);
  if (chain === "robinhood") {
    for (const r of aman<R>("SELECT DISTINCT lower(token) ca, 'tape:' || lower(handle) sumber FROM rh_tape WHERE lower(side) = 'buy' AND ts_ms >= ? AND ts_ms <= ?", dari, kini)) tambah(r.ca, r.sumber);
  } else {
    for (const r of aman<R>("SELECT DISTINCT lower(token_address) ca, 'tape:' || lower(handle) sumber FROM wb_tape WHERE lower(side) = 'buy' AND chain = ? AND ts_ms >= ? AND ts_ms <= ?", chain, dari, kini)) tambah(r.ca, r.sumber);
  }
  // x_sebut: CA disimpan sebagai JSON array di kolom ca_json
  for (const r of aman<{ handle: string; ca_json: string }>("SELECT handle, ca_json FROM x_sebut WHERE waktu >= ? AND waktu <= ?", dari, kini)) {
    let daftar: unknown;
    try { daftar = JSON.parse(r.ca_json); } catch { continue; }
    if (!Array.isArray(daftar)) continue;
    for (const ca of daftar) if (typeof ca === "string") tambah(ca, `x:${r.handle.toLowerCase()}`);
  }

  const qTok = db.prepare("SELECT id, chain, symbol, address, pair_created_at pca FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const out: TokAtensi[] = [];
  for (const [ca, sumber] of peta) {
    if (sumber.size < minSumber) continue;
    const t = qTok.get(chain, ca) as { id: number; chain: string; symbol: string | null; address: string; pca: number | null } | undefined;
    if (t) out.push({ ...t, sumber: [...sumber] });
  }
  return out;
}

// ═══════════════════════════ 2–3. HOLDER + SUPPORT ═══════════════════════════
export interface FaktaMp {
  tokenId: number; chain: string; symbol: string; address: string;
  harga: number; umurJam: number; liq: number; mcUsd: number;
  sumber: string[];
  holder: number | null; holder30: number | null; holderPct: number | null; holderDiketahui: boolean;
  zonaLo: number; zonaHi: number; zonaSkor: number; zonaKomponen: string[]; zonaBukti: string[];
  snapUmurMenit: number;
}
/**
 * Jejak tahap pemeriksaan — dipakai shadow ledger (18 Sep 2026, Astra §3) untuk membedakan "bukan kandidat"
 * (gugur di universe) dari "KANDIDAT yang memenuhi definisi beku tetapi pemicunya belum ada" (gugur di
 * struktur/support). Hanya tahap `struktur`/`support`/`lolos` yang dicatat sebagai kandidat observasi.
 */
export type TahapMp = "universe" | "holder" | "struktur" | "support" | "lolos";
export interface DiagMp {
  tahap: TahapMp; nSnap: number;
  harga: number | null;
  /** quote_at — ts snapshot TERAKHIR yang dipakai, bukan `kini`. */
  quotePada: number | null;
  zonaLo: number | null; zonaHi: number | null; zonaSkor: number | null;
  holderDiketahui: boolean;
}
export interface HasilPeriksaMp { ok: boolean; alasan: string | null; fakta: FaktaMp | null; diag: DiagMp }
export interface OpsiMp {
  umurMaksJam: number; liqMinUsd: number; holderNaikPct: number; holderJendelaMenit: number;
  supportMinSkor: number; supportTolPct: number;
}

interface SnapRow { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null; vol24: number | null }

const bacaJalur = (db: Database.Database, tokenId: number, dari: number, sampai: number): SnapRow[] =>
  db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts")
    .all(tokenId, dari, sampai) as SnapRow[];

/** Volume per jendela 5 menit dari selisih `vol24h_usd` (eksak untuk token < 24 jam; proksi untuk yang lebih tua). */
export function vol5mDari(s: Array<{ ts: number; vol24: number | null }>): Array<number | null> {
  const out: Array<number | null> = new Array(s.length).fill(null);
  for (let i = 0; i < s.length; i++) {
    const v = s[i]!.vol24;
    if (v === null || v === undefined) continue;
    let j = -1;
    for (let k = i; k >= 0; k--) if (s[k]!.ts <= s[i]!.ts - VOL_JENDELA_MS) { j = k; break; }
    if (j < 0) continue;
    const v0 = s[j]!.vol24;
    if (v0 === null || v0 === undefined) continue;
    out[i] = Math.max(0, v - v0);
  }
  return out;
}

const low5 = (s: SnapRow[], i: number): number => {
  let m = s[i]!.p;
  for (let j = i; j >= 0 && s[i]!.ts - s[j]!.ts <= VOL_JENDELA_MS; j--) m = Math.min(m, s[j]!.p);
  return m;
};

/** Keputusan masuk MP untuk SATU token, hanya dari data ≤ `kini`. Tanpa jaringan & tanpa membuka posisi. */
export function periksaMp(db: Database.Database, tok: TokAtensi, kini: number, opsi: OpsiMp): HasilPeriksaMp {
  const diag: DiagMp = { tahap: "universe", nSnap: 0, harga: null, quotePada: null, zonaLo: null, zonaHi: null, zonaSkor: null, holderDiketahui: false };
  const kosong = { fakta: null, diag };
  const s = bacaJalur(db, tok.id, kini - BAR_JAM * 3600e3, kini);
  diag.nSnap = s.length;
  if (s.length < 16) return { ok: false, alasan: `jalur harga terlalu tipis (${s.length} titik, butuh ≥ 16)`, ...kosong };
  const i = s.length - 1;
  const snapUmurMenit = (kini - s[i]!.ts) / 60e3;
  if (snapUmurMenit > SNAP_BASI_MENIT) return { ok: false, alasan: `snapshot terakhir ${Math.round(snapUmurMenit)} mnt lalu (basi)`, ...kosong };
  const t = s[i]!.ts, harga = s[i]!.p;
  diag.harga = harga; diag.quotePada = t;
  if (!(tok.pca && tok.pca > 0)) return { ok: false, alasan: "umur pool tidak diketahui (pair_created_at kosong)", ...kosong };
  const umurJam = (t - tok.pca) / 3600e3;
  if (umurJam > opsi.umurMaksJam) return { ok: false, alasan: `umur ${umurJam.toFixed(1)} j > ${opsi.umurMaksJam} j`, ...kosong };
  const liq = s[i]!.liq ?? 0;
  if (!(liq >= opsi.liqMinUsd)) return { ok: false, alasan: `likuiditas $${Math.round(liq).toLocaleString("en-US")} < $${opsi.liqMinUsd.toLocaleString("en-US")}`, ...kosong };

  // ── HOLDER ──
  diag.tahap = "holder";
  const hold = s[i]!.hold ?? null;
  const cari = (mundur: number): number | null => {
    const target = t - mundur;
    let best: SnapRow | null = null;
    for (const r of s) if (r.ts <= target + TOLERANSI_MS && Math.abs(r.ts - target) <= TOLERANSI_MS) best = r;
    return best?.hold ?? null;
  };
  const h30 = cari(opsi.holderJendelaMenit * 60e3), h10 = cari(10 * 60e3);
  const holderDiketahui = hold !== null && hold > 0 && h30 !== null && h30 > 0;
  diag.holderDiketahui = holderDiketahui;
  let holderPct: number | null = null;
  if (holderDiketahui) {
    holderPct = (hold! / h30! - 1) * 100;
    if (holderPct < opsi.holderNaikPct) return { ok: false, alasan: `holder +${holderPct.toFixed(1)} % dalam ${opsi.holderJendelaMenit} mnt (butuh ≥ ${opsi.holderNaikPct} %)`, ...kosong };
    if (h10 !== null && hold! < h10) return { ok: false, alasan: `holder sedang turun (${h10} → ${hold}) dalam 10 mnt`, ...kosong };
  }
  // holder tidak diketahui → syarat DILEWATI (ditandai di kartu), tidak dianggap lolos diam-diam.

  // ── SUPPORT ──
  diag.tahap = "struktur";
  if (i < 2) return { ok: false, alasan: "bar terlalu sedikit untuk konfirmasi low", ...kosong };
  if (!(low5(s, i) >= low5(s, i - 1) * LOW_TOL && low5(s, i - 1) >= low5(s, i - 2) * LOW_TOL)) {
    return { ok: false, alasan: "masih membuat low baru (2 bacaan berurutan belum berhenti turun)", ...kosong };
  }
  diag.tahap = "support";
  const vol = vol5mDari(s);
  const bar: BarHarga[] = s.map((r, k) => ({ ts: r.ts, harga: r.p, vol: vol[k] }));
  const tape = bacaTape(db, tok.chain, tok.address, t - BAR_JAM * 3600e3, t);
  const sup = deteksiSupport(bar, tape, t);
  const zona: ZonaSupport | null = zonaAktif(sup, opsi.supportMinSkor, opsi.supportTolPct);
  if (zona) { diag.zonaLo = zona.lo; diag.zonaHi = zona.hi; diag.zonaSkor = zona.skor; diag.tahap = "lolos"; }
  if (!zona) return { ok: false, alasan: `tidak ada zona support VALID (≥ 2 komponen) di harga sekarang; ${sup.zona.length} zona terdeteksi, struktur ${sup.struktur}`, ...kosong };

  return {
    ok: true, alasan: null, diag,
    fakta: {
      tokenId: tok.id, chain: tok.chain, symbol: tok.symbol ?? String(tok.id), address: tok.address,
      harga, umurJam, liq, mcUsd: s[i]!.mcap ?? 0, sumber: tok.sumber,
      holder: hold, holder30: h30, holderPct, holderDiketahui,
      zonaLo: zona.lo, zonaHi: zona.hi, zonaSkor: zona.skor, zonaKomponen: zona.komponen,
      zonaBukti: zona.bukti.slice(0, 4).map((b) => `${b.komponen}: ${b.catatan}`),
      snapUmurMenit,
    },
  };
}

function bacaTape(db: Database.Database, chain: string, address: string, dari: number, sampai: number): TxTapeSup[] {
  try {
    return chain === "robinhood"
      ? db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM rh_tape WHERE lower(token) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[]
      : db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[];
  } catch { return []; }
}

// ═══════════════════════════ 4. EXIT — volume & holder ═══════════════════════════
export interface BacaanExit { ts: number; harga: number; holder: number | null; vol5m: number | null }
export interface MasukMp { harga: number; ts: number; zonaLo: number }
export interface OpsiExitMp { naikMinPct: number; volTurunPct: number; volBerturut: number; holderTurunPct: number; slPct: number; hardExitMenit: number }
export interface PutusanExit { jual: boolean; alasan: string; detail: string }

/**
 * Aturan keluar pemilik atas deret bacaan SEJAK MASUK (urut waktu, termasuk bacaan terbaru di akhir).
 * Murni: tanpa DB & tanpa jaringan (diuji `src2/alat/uji-mp.ts`).
 * Urutan pemeriksaan = urutan yang dipakai backtest: SL struktur → holder turun → naik + volume kering → hard exit.
 */
export function putusanKeluarMp(masuk: MasukMp, deret: BacaanExit[], o: OpsiExitMp): PutusanExit {
  if (deret.length === 0) return { jual: false, alasan: "", detail: "belum ada bacaan" };
  const kini = deret[deret.length - 1]!;
  const slH = masuk.zonaLo > 0 ? Math.max(masuk.zonaLo * 0.98, masuk.harga * (1 - o.slPct / 100)) : masuk.harga * (1 - o.slPct / 100);
  if (kini.harga <= slH) {
    return { jual: true, alasan: "SL struktur", detail: `harga ${kini.harga.toPrecision(4)} ≤ batas ${slH.toPrecision(4)} (di bawah zona support ${masuk.zonaLo.toPrecision(4)}, maks −${o.slPct} %)` };
  }
  let puncakHolder = 0, puncakVol = 0, berturut = 0;
  for (const d of deret) {
    if (d.holder !== null && d.holder > puncakHolder) puncakHolder = d.holder;
    if (d.vol5m !== null) {
      if (d.vol5m > puncakVol) puncakVol = d.vol5m;
      if (puncakVol > 0 && d.vol5m < puncakVol * (o.volTurunPct / 100)) berturut++; else berturut = 0;
    }
  }
  if (puncakHolder > 0 && kini.holder !== null && kini.holder > 0 && kini.holder <= puncakHolder * (1 - o.holderTurunPct / 100)) {
    return { jual: true, alasan: "holder berkurang", detail: `holder ${kini.holder} ≤ ${(100 - o.holderTurunPct).toFixed(0)} % puncak ${puncakHolder} sejak masuk` };
  }
  const naikPct = (kini.harga / masuk.harga - 1) * 100;
  if (naikPct >= o.naikMinPct && berturut >= o.volBerturut) {
    return { jual: true, alasan: "naik + volume kering", detail: `+${naikPct.toFixed(0)} % dan volume 5 mnt turun ${berturut} interval berturut < ${o.volTurunPct} % puncak ($${Math.round(puncakVol).toLocaleString("en-US")})` };
  }
  if (kini.ts - masuk.ts >= o.hardExitMenit * 60e3) {
    return { jual: true, alasan: "hard exit", detail: `${Math.round((kini.ts - masuk.ts) / 60e3)} mnt sejak masuk (batas ${o.hardExitMenit} mnt)` };
  }
  return { jual: false, alasan: "", detail: `+${naikPct.toFixed(0)} % · volume turun ${berturut}/${o.volBerturut} interval · holder ${kini.holder ?? "?"}` };
}

// ═══════════════════════════ kartu ═══════════════════════════
const uang = (n: number): string => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);
export const VONIS_MP =
  "⚠️ Vonis backtest MP: **TIDAK LOLOS** (docs/riset/hasil-mp.md). 15 hari fee nyata, $38/posisi: n 59, menang 17 %, " +
  "total −$299,6, kedua paruh negatif, dan MP kalah dari 179/200 seed masuk-acak. Yang membayar hanya bagian EXIT " +
  "(naik + volume kering +$109,7 atas 9 posisi) — bagian MASUK-nya rugi (SL −$409,3 atas 50 posisi). Paper saja.";

export function kartuMpMasuk(f: FaktaMp, posisi: string, exitTeks: string, sertakanVonis: boolean): string {
  const holderTeks = f.holderDiketahui
    ? `holder ${f.holder30} → ${f.holder} (**+${f.holderPct!.toFixed(1)} %**/30 mnt)`
    : "holder: **tidak diketahui** ⚠️ syarat holder DILEWATI untuk token ini";
  return (
    `🧭 MP MASUK $${f.symbol} (${f.chain}) — cara pemilik: narasi → holder → support buy\n` +
    `Narasi: **${f.sumber.length} sumber independen** dalam 6 jam (${f.sumber.slice(0, 5).join(", ")}${f.sumber.length > 5 ? ", …" : ""})\n` +
    `${holderTeks}\n` +
    `Support: harga ${f.harga.toPrecision(4)} di zona **${f.zonaLo.toPrecision(4)}–${f.zonaHi.toPrecision(4)}** (skor ${f.zonaSkor}, komponen ${f.zonaKomponen.join("+")})\n` +
    `  bukti: ${f.zonaBukti.join(" · ")}\n` +
    `MC ${uang(f.mcUsd)} · liq ${uang(f.liq)} · umur ${f.umurJam < 48 ? `${f.umurJam.toFixed(1)} jam` : `${(f.umurJam / 24).toFixed(1)} hari`}\n` +
    `${posisi}\n${exitTeks}\n` +
    (sertakanVonis ? `${VONIS_MP}\n` : "") +
    `CA:\n\`${f.address}\``
  );
}

export function kartuMpKeluar(symbol: string, chain: string, address: string, putusan: PutusanExit, pnlPct: number, posisiId: number): string {
  return (
    `🧭 MP KELUAR $${symbol} (${chain}) — **${putusan.alasan}**\n` +
    `${putusan.detail}\n` +
    `Posisi paper #${posisiId} ditutup pada ${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(1)} % (sebelum ongkos paper).\n` +
    `CA:\n\`${address}\``
  );
}

// ═══════════════════════════ shadow ledger ═══════════════════════════

/**
 * Catat kandidat MP ke `observasi_ledger` (Astra §3). Yang dicatat hanya token yang sudah melewati NARASI +
 * HOLDER dan sampai ke tahap struktur/support — itulah "kandidat yang memenuhi definisi beku". Token yang gugur
 * di universe (umur/likuiditas/snapshot) bukan kandidat. Baris ditulis WALAU kartunya tidak dikirim.
 */
export function rekamObservasiMp(tok: TokAtensi, h: HasilPeriksaMp, kini: number, kartu: boolean, posisi: boolean, exitSlPct: number): void {
  const d = h.diag;
  if (d.tahap !== "struktur" && d.tahap !== "support" && d.tahap !== "lolos") return;
  const hilang: Array<"harga" | "holder"> = [];
  if (!(d.harga !== null && d.harga > 0)) hilang.push("harga");
  if (!d.holderDiketahui) hilang.push("holder");
  const wajibUnknown = d.holderDiketahui ? [] : ["holder (syarat DILEWATI, bukan lulus)"];
  catatObservasi({
    varian: "MP", aturan: "MP", pada: kini,
    chain: tok.chain, ca: tok.address, tokenId: tok.id, symbol: tok.symbol,
    status: h.ok ? "lulus" : d.tahap === "lolos" ? "observasi" : "ditolak",
    missingRequired: wajibUnknown, hilang, alasan: h.alasan ?? "seluruh syarat MP terpenuhi",
    observedScore: d.zonaSkor, observedMax: d.zonaSkor === null ? null : 100, coverage: null,
    entryHarga: d.harga, entrySumber: "token_snapshots (harga terakhir)",
    quotePada: d.quotePada, pemicuPada: kini, alertDilihatPada: null,
    horizonJam: HORIZON_BEKU.MP,
    invalidasiHarga: d.zonaLo !== null ? d.zonaLo * 0.98 : (d.harga !== null ? d.harga * (1 - exitSlPct / 100) : null),
    tp1Harga: null, tp2Harga: null, kartuDikirim: kartu, posisiDibuka: posisi,
    catatan: `narasi ${tok.sumber.length} sumber independen · tahap ${d.tahap}`,
  });
}

// ═══════════════════════════ job ═══════════════════════════
const opsiDariConfig = (): OpsiMp => {
  const m = getConfig().mp;
  return {
    umurMaksJam: m.umurMaksJam, liqMinUsd: m.liqMinUsd, holderNaikPct: m.holderNaikPct,
    holderJendelaMenit: m.holderJendelaMenit, supportMinSkor: m.supportMinSkor, supportTolPct: m.supportTolPct,
  };
};

const posisiMp = (): ReturnType<typeof listOpenPositions> => listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_MP);

/** Pantau posisi MP terbuka dengan aturan keluar pemilik; jual lewat `manualSell` dan kirim kartu 🧭 MP KELUAR. */
function pantauExitMp(db: Database.Database, kini: number): void {
  const e = getConfig().mp.exit;
  for (const pos of posisiMp()) {
    const token = getTokenById(pos.token_id);
    if (!token) continue;
    let masuk: MasukMp | null = null;
    try { masuk = JSON.parse(kvGet(KV_MP_MASUK + pos.id) ?? "null") as MasukMp | null; } catch { masuk = null; }
    if (!masuk || !(masuk.harga > 0)) continue;
    const s = bacaJalur(db, pos.token_id, masuk.ts, kini);
    if (s.length === 0) continue;
    const vol = vol5mDari(s);
    const deret: BacaanExit[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, holder: r.hold, vol5m: vol[i] ?? null }));
    const putusan = putusanKeluarMp(masuk, deret, e);
    if (!putusan.jual) continue;
    const pnlPct = (deret[deret.length - 1]!.harga / masuk.harga - 1) * 100;
    if (manualSell(pos.id, 1)) {
      const teks = kartuMpKeluar(token.symbol ?? String(pos.token_id), token.chain, token.address, putusan, pnlPct, pos.id);
      notify(teks); notifySinyal(teks);
      logger.info(`MP: posisi #${pos.id} $${token.symbol ?? ""} ditutup — ${putusan.alasan} (${pnlPct.toFixed(1)} %)`);
    }
  }
}

let jalan = false;
/**
 * Job 60 detik: (1) pantau exit posisi MP terbuka dengan aturan pemilik, (2) pindai token ber-narasi dan buka posisi
 * paper MP + kartu 🧭 MP MASUK ke penerima sinyal. Semua keputusan dari DB lokal; satu-satunya jaringan ada di
 * `bukaPosisiUji` (penyegaran harga masuk).
 */
export async function mpTick(): Promise<void> {
  const cfg = getConfig();
  const m = cfg.mp;
  if (!m.aktif || jalan) return;
  jalan = true;
  try {
    const db = getDb();
    const kini = Date.now();
    pantauExitMp(db, kini);

    const opsi = opsiDariConfig();
    const dedupMs = m.dedupJam * 3600e3;
    const e = m.exit;
    const exitTeks =
      `Exit (aturan pemilik): jual SEMUA bila (a) sudah +${e.naikMinPct} % DAN volume 5 mnt turun ${e.volBerturut} interval berturut < ${e.volTurunPct} % puncak, ` +
      `(b) holder turun ≥ ${e.holderTurunPct} % dari puncak, (c) harga di bawah zona support (SL maks −${e.slPct} %), (d) hard exit ${e.hardExitMenit / 60} jam.`;
    for (const chain of m.chains) {
      const kandidat = kandidatNarasi(db, chain, kini, m.atensiJendelaJam * 3600e3, m.minSumber);
      let diperiksa = 0, lolos = 0;
      for (const tok of kandidat) {
        const key = KV_MP + tok.id;
        const lama = Number(kvGet(key) ?? 0);
        if (lama > 0 && kini - lama < dedupMs) continue;
        diperiksa++;
        const hasil = periksaMp(db, tok, kini, opsi);
        // SHADOW LEDGER lebih dulu: kandidat yang sampai tahap struktur/support dicatat walau tidak jadi kartu.
        rekamObservasiMp(tok, hasil, kini, false, false, e.slPct);
        if (!hasil.ok || !hasil.fakta) {
          if (hasil.alasan) logger.debug(`MP lewat $${tok.symbol ?? tok.id} (${chain}): ${hasil.alasan}`);
          continue;
        }
        lolos++;
        kvSet(key, String(kini));               // ditandai walau posisi batal: kartunya sudah dikirim
        const f = hasil.fakta;
        const token = getTokenById(tok.id);
        const terbuka = posisiMp().filter((p) => getTokenById(p.token_id)?.chain === chain).length;
        let barisPosisi: string;
        if (!token || !((token.price_usd ?? 0) > 0)) {
          barisPosisi = "Posisi paper MP TIDAK dibuka: harga token tidak tersedia — kartu ini sinyal manual saja.";
        } else if (terbuka >= m.maksPosisiChain) {
          barisPosisi = `Posisi paper MP TIDAK dibuka: sudah ${terbuka} posisi MP terbuka di ${chain} (batas ${m.maksPosisiChain}) — kartu ini sinyal manual saja.`;
        } else {
          const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
          const slPct = Math.min(e.slPct, cfg.pt.slMaksPct);
          const plan: TradePlan = {
            capitalUsd: modal,
            rungs: [{ label: "UJI_MP", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
            slPct, slStrukturalPrice: f.zonaLo * 0.98,
            tps: [], trailingPct: 0, expiresAtMs: kini + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
            catatan: [
              `Varian MP (manual pemilik, ${chain}): narasi ${f.sumber.length} sumber, ` +
              `holder ${f.holderDiketahui ? `+${f.holderPct!.toFixed(1)} %/30 mnt` : "tidak diketahui (syarat dilewati)"}, ` +
              `zona support ${f.zonaLo.toPrecision(4)}–${f.zonaHi.toPrecision(4)} skor ${f.zonaSkor} (${f.zonaKomponen.join("+")}). ${exitTeks} ` +
              `Backtest TIDAK LOLOS (docs/riset/hasil-mp.md) — paper saja, bukan perintah beli.`,
            ],
          };
          const pos = await bukaPosisiUji(token, plan, KODE_MP);
          barisPosisi = pos
            ? `Posisi paper MP #${pos.id} $${modal} dibuka (uji berjalan, bukan perintah beli).`
            : "Posisi paper MP gagal dibuka (harga tidak segar/ditolak penjaga) — kartu ini sinyal manual saja.";
          if (pos) {
            // Exit MP dijalankan `pantauExitMp` (volume & holder). Baris uji_posisi = JARING PENGAMAN: hard exit (d)
            // harus berlaku "apa pun keadaannya", dan pemantau posisi menutup saat `naikPct < minNaikPct` — jadi
            // minNaikPct sengaja diisi sangat besar supaya batas 6 jam tetap menutup posisi walau snapshot berhenti
            // datang (bukan time stop bersyarat seperti varian lain yang memakai 10).
            kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_MP, timeStopMenit: e.hardExitMenit, minNaikPct: 1e9, trailingSetelahTp: 0, lantaiProfitPct: 0 }));
            kvSet(KV_MP_MASUK + pos.id, JSON.stringify({ harga: (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : f.harga, ts: kini, zonaLo: f.zonaLo } satisfies MasukMp));
            logger.info(`MP: posisi #${pos.id} $${f.symbol} ${chain} (narasi ${f.sumber.length} sumber, zona ${f.zonaSkor})`);
          }
        }
        const pertama = kvGet("mp_kartu_pertama") === null;
        if (pertama) kvSet("mp_kartu_pertama", String(kini));
        const teks = kartuMpMasuk(f, barisPosisi, exitTeks, pertama);
        notify(teks); notifySinyal(teks);
        rekamObservasiMp(tok, hasil, kini, true, barisPosisi.includes("#"), e.slPct);
      }
      logger.debug(`MP ${chain}: ${kandidat.length} token ber-narasi (≥ ${m.minSumber} sumber), ${diperiksa} diperiksa, ${lolos} lolos`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "mpTick gagal");
  } finally {
    jalan = false;
  }
}
