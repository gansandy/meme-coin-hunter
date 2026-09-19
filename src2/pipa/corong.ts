// PIPA FASE 1 — CORONG (PIPA-1, 19 Sep 2026): T0 cek ringan → T1 forensik → T2 narasi → T3 struktur.
//
// HANYA LEM: setiap tahap MEMANGGIL fungsi yang sudah ada (scanGrup, cekToken, bd.gerbangBd, skorRug, bundleSkor,
// gerbang/distribusi, scamTransferIn, metaTema, tesis_ledger, penulisRencana.tulisRencana). Modul-modul itu tidak
// diubah. Tidak ada posisi, tidak ada order, tidak ada jalur live.
//
// OPERASI (server 1 core, better-sqlite3 sinkron): job 60 dtk, ≤ `maksBatch` (≤ 4) token per tahap per tick,
// `setImmediate` antar token, AbortSignal dihormati, SETIAP perpindahan tahap lewat klaim atomik
// `UPDATE … WHERE id = ? AND status = ?` (changes = 1 atau lepas tangan), tanpa `lower(kolom)`.
//
// ATURAN DATA: UNKNOWN ≠ LOLOS (token berhenti di T0/T1); data hilang = null, tidak pernah 0; SEMUA nilai komponen
// mentah as-of keputusan ditulis ke `pipa_nilai`.
//
// TODO (Fase 1b — BUKAN bagian fase ini): field `jalur` sudah diisi (NEW_PAIR = MC < $40k [keputusan pemilik 19 Sep,
// bukan umur] / STRUKTUR / DAY_PHASE), tetapi
// SEMUA jalur masih melewati T1–T3 yang sama. Jalur NEW_PAIR harus dialihkan ke `pipa/newPair.ts` (PY-FEEHIDUP,
// PY-SCALP4, PY-DEXPAID) dan TIDAK melewati T3; DAY_PHASE ke `keputusan/dayPhase.ts`. Cek mikro T4 = Fase 2.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import type { SecurityReport } from "../collectors/types.js";
import type { DataScan, HasilScan } from "../belajar/scanGrup.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import type { HasilGerbang as GerbangBd } from "../belajar/bd.js";
import type { LilinMc, Rencana } from "../belajar/penulisRencana.js";
import { hitungSkorRug, type HasilSkorRug } from "../keputusan/skorRug.js";
import { nilaiBundle, type VonisBundle } from "../keputusan/bundleSkor.js";
import { alasanScamDariGmgnJsonStr } from "../keputusan/scamTransferIn.js";
import { VERSI_PIPA, yieldLoop } from "./alphaMasuk.js";
import { barisKartuDeep, putusanDeepT1, type DeepTercatat } from "./deepAnalysis.js";
import { kartuCekStandar, kartuForensik, kartuSiapEntry, kirimKartuPipa, type TopikPipa, type VonisPipa } from "./kartu.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

export type Tahap = "T0" | "T1" | "T2" | "T3";
export type JalurPipa = "NEW_PAIR" | "STRUKTUR" | "DAY_PHASE";
export interface HasilTahap { vonis: VonisPipa; alasan: string; nilai: Record<string, unknown>; asOf: number }

export interface BarisPipa {
  id: number; chain: string; ca: string; ca_kunci: string; token_id: number | null; symbol: string | null;
  status: string; jalur: string | null; umur_jam: number | null; n_sumber: number;
}

/** Semua ketergantungan luar (jaringan/modul berat) lewat sini supaya corong bisa diuji tanpa jaringan. */
export interface AlatPipa {
  scan(ca: string, chain: string): Promise<HasilScan | null>;
  cek(ca: string, chain: string): Promise<ObjekCek | null>;
  gerbangCepat(db: Database.Database, tokenId: number | null, ca: string, now: number): { gerbang: GerbangBd | null; pasokan: number | null; liq: number | null; mcap: number | null };
  distribusi(tokenId: number, chain: string): Promise<{ hasil: "LOLOS" | "TOLAK" | "TIDAK_TAHU"; alasan: string; bukti: Record<string, unknown> } | null>;
  narasiTema(db: Database.Database, now: number): Array<{ keluarga: string; momentum: number; nAlert24j: number; ca: Set<string> }>;
  lilin(chain: string, ca: string, pasokan: number | null, liq: number | null): Promise<{ lilin: LilinMc[]; pasokan: number | null; liq: number | null; alasan: string | null }>;
  tulis(lilin: LilinMc[], now: number, liq: number | null): Rencana;
  kartu(db: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number): boolean;
  /** DEEP ANALYSIS (PIPA-DEEP-1) — opsional supaya alat tiruan lama tetap sah; tanpa ini deep dicatat "tidak dijalankan". */
  deep?(db: Database.Database, chain: string, ca: string, now: number, signal?: AbortSignal): Promise<DeepTercatat>;
}

/** Alat produksi. Modul berat dimuat malas (sekali per tick) supaya uji tidak menyeret jaringan/GramJS. */
export async function alatBaku(): Promise<AlatPipa> {
  const pr = await import("../belajar/penulisRencana.js");
  const mt = await import("../belajar/metaTema.js");
  return {
    scan: async (ca, chain) => { const m = await import("../belajar/scanGrup.js"); return m.mintaScan(ca, chain, "latar", { batasAntreMs: getConfig().pipa.scanBatasAntreMs }); },
    cek: async (ca, chain) => { const m = await import("../belajar/cekToken.js"); const s = await m.ambilSumberCek(ca, chain); return s ? m.susunObjekCek(s) : null; },
    // forensikRencana = pembaca snapshot as-of + gerbangBd apa adanya (modul PR-1/BD tidak diubah, hanya dipanggil).
    gerbangCepat: (db, tokenId, ca, now) => { const f = pr.forensikRencana(db, tokenId, ca, now); return { gerbang: f.gerbang, pasokan: f.pasokan, liq: f.liq, mcap: f.mcap }; },
    distribusi: async (tokenId, chain) => {
      const [f, k, g] = await Promise.all([import("../fakta/fakta.js"), import("../keputusan/konteks.js"), import("../keputusan/gerbang/distribusi.js")]);
      const fakta = await f.rakitFakta(tokenId, "HEMAT", { pakaiDbJikaSegar: true });
      if (!fakta) return null;
      const h = g.gerbangDistribusi(fakta, k.buatKonteks(chain, "BAYANGAN"));
      return { hasil: h.hasil as "LOLOS" | "TOLAK" | "TIDAK_TAHU", alasan: h.alasan, bukti: h.bukti };
    },
    narasiTema: (db, now) => aman(() => mt.hitungMetaTema(db, now), []).map((m) => ({ keluarga: m.keluarga, momentum: m.momentum, nAlert24j: m.nAlert24j, ca: new Set(m.token.map((t) => t.ca.toLowerCase())) })),
    lilin: (chain, ca, pasokan, liq) => pr.ambilLilinMc(chain, ca, getConfig().penulisRencana.lilinJumlah, pasokan, liq),
    tulis: (lilin, now, liq) => { const p = getConfig().penulisRencana; return pr.tulisRencana(lilin, now, { minBar: p.minBar, rrMin: p.rrMin, zonaLebarPct: p.zonaLebarPct, tolFibPct: p.tolFibPct, likuiditasUsd: liq }); },
    kartu: (db, topik, chain, ca, teks, now) => kirimKartuPipa(db, topik, chain, ca, teks, now),
    deep: async (db, chain, ca, now, signal) => { const m = await import("./deepAnalysis.js"); return m.deepUntukToken(db, chain, ca, now, signal); },
  };
}

// ═══════════════════════════ 1. Klaim atomik & pencatatan ═══════════════════════════

/** Klaim satu baris: `<T>_ANTRE` → `<T>_JALAN`. true HANYA bila proses ini yang memenangkannya. */
export function klaim(db: Database.Database, id: number, dari: string, ke: string, now: number): boolean {
  const h = aman(() => db.prepare("UPDATE pipa_token SET status = ?, klaim_pada = ?, diperbarui_pada = ? WHERE id = ? AND status = ?").run(ke, now, now, id, dari), null);
  return !!h && h.changes === 1;
}

/** Lepas klaim basi (proses mati di tengah tahap) supaya token tidak macet selamanya. */
export function lepasKlaimBasi(db: Database.Database, now: number, menit: number): number {
  let n = 0;
  for (const t of ["T0", "T1", "T2", "T3"]) {
    const h = aman(() => db.prepare("UPDATE pipa_token SET status = ?, klaim_pada = NULL, diperbarui_pada = ? WHERE status = ? AND klaim_pada < ?").run(`${t}_ANTRE`, now, `${t}_JALAN`, now - menit * 60_000), null);
    n += h?.changes ?? 0;
  }
  return n;
}

const BERIKUT: Record<Tahap, string> = { T0: "T1_ANTRE", T1: "T2_ANTRE", T2: "T3_ANTRE", T3: "SIAP" };

/**
 * Status sesudah sebuah tahap. SATU-SATUNYA tempat vonis diterjemahkan ke perpindahan:
 *   T0/T1: hanya LOLOS yang maju; UNKNOWN berhenti sebagai UNKNOWN (≠ lolos), TOLAK berhenti sebagai TOLAK.
 *   T2   : narasi bukan gerbang keras di Fase 1 → LOLOS & UNKNOWN sama-sama maju, vonis tetap tercatat apa adanya.
 *   T3   : LOLOS = SIAP; selain itu TANPA_RENCANA.
 */
export function statusSesudah(tahap: Tahap, vonis: VonisPipa): string {
  if (tahap === "T3") return vonis === "LOLOS" ? "SIAP" : "TANPA_RENCANA";
  if (vonis === "LOLOS") return BERIKUT[tahap];
  if (tahap === "T2" && vonis === "UNKNOWN") return BERIKUT[tahap];
  return vonis;   // "TOLAK" | "UNKNOWN"
}

/** Tulis `pipa_nilai` + pindahkan status dalam SATU transaksi, dengan syarat status masih `<T>_JALAN` (atomik). */
export function selesaikanTahap(db: Database.Database, id: number, tahap: Tahap, h: HasilTahap, now: number, tambahan: { jalur?: string | null; umurJam?: number | null } = {}): boolean {
  const ke = statusSesudah(tahap, h.vonis);
  const berhenti = ke === "TOLAK" || ke === "UNKNOWN" || ke === "TANPA_RENCANA";
  const kolom = tahap.toLowerCase();
  return aman(() => db.transaction(() => {
    const u = db.prepare(
      `UPDATE pipa_token SET status = ?, vonis_${kolom} = ?, pada_${kolom} = ?, alasan = ?, tahap_berhenti = ?, klaim_pada = NULL, diperbarui_pada = ?,
              jalur = COALESCE(?, jalur), umur_jam = COALESCE(?, umur_jam)
        WHERE id = ? AND status = ?`).run(ke, h.vonis, now, h.alasan.slice(0, 400), berhenti ? tahap : null, now, tambahan.jalur ?? null, tambahan.umurJam ?? null, id, `${tahap}_JALAN`);
    if (u.changes !== 1) return false;
    db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, tahap, now, h.asOf, h.vonis, h.alasan.slice(0, 400), JSON.stringify(h.nilai), VERSI_PIPA);
    return true;
  })(), false);
}

// ═══════════════════════════ 2. Tahap (fungsi vonis MURNI + pembungkus) ═══════════════════════════

/**
 * Pemilih field `jalur`. KEPUTUSAN PEMILIK 19 Sep 2026: jalur NEW_PAIR (jurus Ponyin) = token dengan MARKET CAP < $40.000
 * — BUKAN berdasarkan umur. $40k–$500k = semesta ambang MEMEBADI (deep analysis memakai ambang mereka persis);
 * > $500k = deep melaporkan nilai mentah ❔. MC tak terukur → jalur null (tidak ditebak dari umur).
 * Logika new pair sendiri tetap TODO (Fase 1b); ini hanya FIELD.
 */
export function jalurDari(umurJam: number | null, mcUsd: number | null = null): JalurPipa | null {
  if (mcUsd === null || !Number.isFinite(mcUsd)) return null;
  const c = getConfig().pipa;
  if (mcUsd < c.newPairMcUsd) return "NEW_PAIR";
  if (umurJam !== null && Number.isFinite(umurJam) && umurJam >= c.dayPhaseHari * 24) return "DAY_PHASE";
  return "STRUKTUR";
}

export interface PeriksaT0 { nama: string; vonis: VonisPipa; detail: string }

/** MURNI. T0: TOLAK bila ada vektor keras; LOLOS hanya bila pasar + keamanan TERUKUR; selain itu UNKNOWN. */
export function vonisT0(cek: ObjekCek | null, scan: DataScan | null): { vonis: VonisPipa; alasan: string; periksa: PeriksaT0[] } {
  const periksa: PeriksaT0[] = [];
  const k = cek?.keamanan ?? null;
  const tiga = (nama: string, buruk: boolean | null, ya: string, tidak: string): void => {
    periksa.push({ nama, vonis: buruk === null ? "UNKNOWN" : buruk ? "TOLAK" : "LOLOS", detail: buruk === null ? "tidak terukur" : buruk ? ya : tidak });
  };
  const gab = (...v: Array<boolean | null | undefined>): boolean | null => (v.some((x) => x === true) ? true : v.some((x) => x === false) ? false : null);
  tiga("honeypot", k?.honeypot ?? null, "HONEYPOT", "bukan honeypot");
  tiga("mint/freeze", gab(k?.mintAuthority, k?.freezeAuthority, scan?.mintAktif, scan?.freezeAktif), "mint/freeze authority AKTIF", "dicabut");
  const pajakList = [k?.pajakBeliPct, k?.pajakJualPct, scan?.pajakBeliPct, scan?.pajakJualPct].filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  const pajak = pajakList.length ? Math.max(...pajakList) : null;
  periksa.push({ nama: "pajak", vonis: pajak === null ? "UNKNOWN" : pajak >= 10 ? "TOLAK" : "LOLOS", detail: pajak === null ? "tidak terukur" : `${pajak.toFixed(1)} %` });
  const scam = cek?.distribusi.txIn?.scam ?? null;
  periksa.push({ nama: "scam transfer-in", vonis: scam ? "TOLAK" : cek?.distribusi.txIn ? "LOLOS" : "UNKNOWN", detail: scam ?? (cek?.distribusi.txIn ? "tidak terdeteksi" : "tidak terukur") });
  const p = cek?.pasar ?? null;
  const pasarOk = !!p && p.harga !== null && p.mc !== null && p.liq !== null;
  periksa.push({ nama: "pasar", vonis: pasarOk ? "LOLOS" : "UNKNOWN", detail: pasarOk ? "harga, mcap, likuiditas terukur" : "harga/mcap/likuiditas tidak lengkap" });
  periksa.push({ nama: "data keamanan", vonis: k?.adaData ? "LOLOS" : "UNKNOWN", detail: k?.adaData ? "ada" : "tidak ada laporan keamanan" });

  const tolak = periksa.filter((x) => x.vonis === "TOLAK");
  if (tolak.length) return { vonis: "TOLAK", alasan: tolak.map((x) => `${x.nama}: ${x.detail}`).join("; "), periksa };
  if (pasarOk && k?.adaData) return { vonis: "LOLOS", alasan: "tidak ada vektor keras; pasar & keamanan terukur", periksa };
  return { vonis: "UNKNOWN", alasan: `tidak terukur: ${periksa.filter((x) => (x.nama === "pasar" || x.nama === "data keamanan") && x.vonis === "UNKNOWN").map((x) => x.nama).join(", ") || "cek gagal"}`, periksa };
}

export interface MasukanT1 {
  gerbang: GerbangBd | null;
  rug: HasilSkorRug | null;
  bundle: VonisBundle | null;
  distribusi: { hasil: "LOLOS" | "TOLAK" | "TIDAK_TAHU"; alasan: string } | null;
  scam: string | null;
  /** true = gmgn_json tersedia sehingga "tidak ada scam" adalah hasil ukur, bukan ketiadaan data. */
  scamTerukur: boolean;
}

/** MURNI. T1: satu penolak = TOLAK; LOLOS hanya bila gerbang cepat LOLOS dan tak ada penolak; selain itu UNKNOWN. */
export function vonisT1(m: MasukanT1): { vonis: VonisPipa; alasan: string } {
  const tolak: string[] = [];
  if (m.gerbang?.vonis === "REJECT") tolak.push(`gerbang cepat: ${m.gerbang.alasan}`);
  if (m.rug?.keras) tolak.push(`skor rug KERAS (${m.rug.ringkas})`);
  if (m.bundle?.tolak) tolak.push(m.bundle.tolak);
  if (m.distribusi?.hasil === "TOLAK") tolak.push(`distribusi: ${m.distribusi.alasan}`);
  if (m.scam) tolak.push(`scam transfer-in: ${m.scam}`);
  if (tolak.length) return { vonis: "TOLAK", alasan: tolak.join("; ") };
  if (m.gerbang?.vonis === "LOLOS") return { vonis: "LOLOS", alasan: `gerbang cepat LOLOS (${m.gerbang.skorKepatuhanPct.toFixed(0)} % ✅); tanpa penolak` };
  return { vonis: "UNKNOWN", alasan: m.gerbang ? `gerbang cepat UNKNOWN — ${m.gerbang.alasan}` : "gerbang cepat tidak terukur (tanpa snapshot as-of)" };
}

const pct = (v: number | null | undefined): string => (typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(1)} %` : "❔");

async function jalankanT0(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number): Promise<{ h: HasilTahap; umurJam: number | null; jalur: JalurPipa | null }> {
  const scan = await a.scan(b.ca, b.chain).catch(() => null);
  const cek = await a.cek(b.ca, b.chain).catch(() => null);
  const data = scan && !scan.gagal ? scan.data : null;
  const v = vonisT0(cek, data);
  const umurMenit = cek?.pasar.umurMenit ?? data?.umurMenit ?? null;
  const umurJam = umurMenit === null ? null : umurMenit / 60;
  const jalur = jalurDari(umurJam, cek?.pasar.mc ?? data?.mcapUsd ?? null);
  let barisScan: string | null = null;
  if (scan && !scan.gagal) { const m = await import("../belajar/scanGrup.js"); barisScan = aman(() => m.barisScanRingkas(scan), null); }
  a.kartu(db, "cekStandar", b.chain, b.ca, kartuCekStandar({
    symbol: cek?.simbol ?? b.symbol, chain: b.chain, ca: b.ca, vonis: v.vonis, alasan: v.alasan, mc: cek?.pasar.mc ?? null, liq: cek?.pasar.liq ?? null,
    umurJam, jalur, scan: barisScan, periksa: v.periksa,
  }), now);
  return {
    umurJam, jalur,
    h: { vonis: v.vonis, alasan: v.alasan, asOf: cek?.pada ?? now, nilai: {
      periksa: v.periksa, pasar: cek?.pasar ?? null, keamanan: cek?.keamanan ?? null,
      distribusi: cek ? { holderCount: cek.distribusi.holderCount, top10Pct: cek.distribusi.top10Pct, bundlePct: cek.distribusi.bundlePct, sniperPct: cek.distribusi.sniperPct, devPct: cek.distribusi.devPct, freshPct: cek.distribusi.freshPct, launchpad: cek.distribusi.launchpad, txIn: cek.distribusi.txIn ?? null } : null,
      saringanF4: cek?.saringanF4 ?? null,
      scan: scan ? { bot: scan.bot, dariCache: scan.dariCache, gagal: scan.gagal, alasan: scan.alasan, latensiMs: scan.latensiMs, data: scan.data } : null,
      umurJam, jalur,
    } },
  };
}

async function jalankanT1(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number, signal?: AbortSignal): Promise<HasilTahap> {
  const g = aman(() => a.gerbangCepat(db, b.token_id, b.ca, now), { gerbang: null, pasokan: null, liq: null, mcap: null });
  const tok = b.token_id === null ? undefined : aman(() => db.prepare("SELECT security_json, gmgn_json, liquidity_usd, mcap_usd, vol24h_usd FROM tokens WHERE id = ?").get(b.token_id) as
    { security_json: string | null; gmgn_json: string | null; liquidity_usd: number | null; mcap_usd: number | null; vol24h_usd: number | null } | undefined, undefined);
  const sec = aman(() => JSON.parse(tok?.security_json ?? "null") as Partial<SecurityReport> | null, null);
  const gmgn = aman(() => JSON.parse(tok?.gmgn_json ?? "null") as Record<string, unknown> | null, null);
  const scam = tok ? aman(() => alasanScamDariGmgnJsonStr(tok.gmgn_json), null) : null;
  const rug = tok && (sec || gmgn) ? aman(() => hitungSkorRug({ chain: b.chain, security: sec, gmgn, liquidityUsd: tok.liquidity_usd, mcapUsd: tok.mcap_usd, vol24hUsd: tok.vol24h_usd, scam }), null) : null;

  // deep-5 dari PROKSI kartu scan terakhir (label "proksi kartu") — dicatat, TIDAK menolak. On-chain = Fase 3.
  const scanRow = adaTabel(db, "scan_bot") ? aman(() => db.prepare("SELECT json_terurai FROM scan_bot WHERE ca = ? AND json_terurai IS NOT NULL ORDER BY diminta_pada DESC LIMIT 1").get(b.ca) as { json_terurai: string } | undefined, undefined) : undefined;
  const ds = aman(() => JSON.parse(scanRow?.json_terurai ?? "null") as DataScan | null, null);
  const deep5 = { label: "proksi kartu", freshPct: ds?.freshPct ?? null, insiderPct: ds?.insiderPct ?? null, devRiwayat: ds?.devRiwayat ?? null, top10Pct: ds?.top10Pct ?? null, bundlePct: ds?.bundlePct ?? null };

  const bundle = aman(() => nilaiBundle({ bundlePct: ds?.bundlePct ?? null, struktural: false, launchpad: null, peluncurHitam: false, bukti: { honeypot: sec?.isHoneypot === true, scamTransferIn: scam !== null } }), null);
  let dist: Awaited<ReturnType<AlatPipa["distribusi"]>> = null;
  if (getConfig().pipa.pakaiGerbangDistribusi && b.token_id !== null) dist = await a.distribusi(b.token_id, b.chain).catch(() => null);

  let v = vonisT1({ gerbang: g.gerbang, rug, bundle, distribusi: dist, scam, scamTerukur: !!gmgn });

  // DEEP ANALYSIS (PIPA-DEEP-1): HANYA sesudah gerbang cepat LOLOS. GAGAL/AVOID = TOLAK; WARN tidak menolak;
  // tak terukur (RPC/kuota/cakupan < 50 %) → T1 tetap maju, kartu & pipa_nilai menandai "deep: ❔ …".
  let deep: DeepTercatat | null = null; let deepTanda: string | null = null;
  if (v.vonis === "LOLOS" && b.chain === "solana" && getConfig().pipa.deep.aktif) {
    deep = a.deep ? await a.deep(db, b.chain, b.ca, now, signal).catch((err): DeepTercatat => ({ hasil: null, dariCache: false, sebabKosong: `galat: ${String(err).slice(0, 100)}`, nPanggilan: 0, durasiMs: 0, catatan: [] })) : null;
    const p = putusanDeepT1(deep?.hasil ?? null, deep?.sebabKosong ?? "tidak dijalankan");
    deepTanda = p.tanda;
    v = p.tolak ? { vonis: "TOLAK", alasan: p.tolak } : { vonis: v.vonis, alasan: `${v.alasan} · ${p.tanda}` };
  }
  const ikon = (ok: boolean | null, warn = false): "✅" | "⚠️" | "❌" | "❔" => (ok === null ? "❔" : ok ? (warn ? "⚠️" : "✅") : "❌");
  a.kartu(db, "forensik", b.chain, b.ca, kartuForensik({
    symbol: b.symbol, chain: b.chain, ca: b.ca, vonis: v.vonis, alasan: v.alasan, gerbang: g.gerbang,
    tambahan: [
      { nama: "skor rug", ikon: rug === null ? "❔" : rug.keras ? "❌" : rug.skor >= 50 ? "⚠️" : "✅", detail: rug === null ? "tidak terukur" : `${rug.skor} — ${rug.ringkas}` },
      { nama: "bundle (proksi kartu)", ikon: bundle === null || bundle.bundlePct === null ? "❔" : bundle.tolak ? "❌" : bundle.benderaTinggi ? "⚠️" : "✅", detail: bundle?.bundlePct === null || !bundle ? "tidak terukur" : bundle.tolak ?? bundle.label ?? `${bundle.bundlePct.toFixed(0)} %` },
      { nama: "distribusi holder", ikon: dist === null ? "❔" : dist.hasil === "TIDAK_TAHU" ? "❔" : ikon(dist.hasil === "LOLOS"), detail: dist?.alasan ?? "tidak terukur" },
      { nama: "scam transfer-in", ikon: scam ? "❌" : gmgn ? "✅" : "❔", detail: scam ?? (gmgn ? "tidak terdeteksi" : "tidak terukur") },
    ],
    deep: deep?.hasil ? barisKartuDeep(deep.hasil) : deepTanda ? [`🔬 DEEP ANALYSIS — ${deepTanda}`] : undefined,
    deep5: ds ? [{ nama: "fresh", nilai: pct(ds.freshPct) }, { nama: "insider", nilai: pct(ds.insiderPct) }, { nama: "top10", nilai: pct(ds.top10Pct) }, { nama: "bundle", nilai: pct(ds.bundlePct) }, { nama: "dev", nilai: ds.devRiwayat ?? "❔" }] : [],
  }), now);
  return { vonis: v.vonis, alasan: v.alasan, asOf: now, nilai: { gerbang: g.gerbang, mcap: g.mcap, liq: g.liq, pasokan: g.pasokan, rug, bundle, distribusi: dist, scam, scamTerukur: !!gmgn, deep5,
    deep: deep ? { tanda: deepTanda, dariCache: deep.dariCache, sebabKosong: deep.sebabKosong, nPanggilan: deep.nPanggilan, durasiMs: deep.durasiMs, catatan: deep.catatan, hasil: deep.hasil } : deepTanda ? { tanda: deepTanda, hasil: null } : null } };
}

function jalankanT2(db: Database.Database, b: BarisPipa, tema: ReturnType<AlatPipa["narasiTema"]>, now: number): HasilTahap {
  const dari = now - 24 * 3600e3;
  const hit = (sql: string, ...arg: unknown[]): number | null => (aman(() => db.prepare(sql).get(...(arg as never[])) as { n: number } | undefined, undefined)?.n ?? null);
  const nAlert = adaTabel(db, "kol_alert") ? hit("SELECT COUNT(*) n FROM kol_alert WHERE ca = ? AND pada >= ? AND pada <= ? AND arah = 'beli'", b.ca, dari, now) : null;
  const nHandle = adaTabel(db, "kol_alert") ? hit("SELECT COUNT(DISTINCT handle) n FROM kol_alert WHERE ca = ? AND pada >= ? AND pada <= ? AND arah = 'beli'", b.ca, dari, now) : null;
  const nCall = adaTabel(db, "kol_call") ? hit("SELECT COUNT(*) n FROM kol_call WHERE chain = ? AND ca = ? AND waktu >= ? AND waktu <= ?", b.chain, b.ca, dari, now) : null;
  const tesis = adaTabel(db, "tesis_ledger") ? aman(() => db.prepare("SELECT tesis, jenis, kepercayaan, n_sumber_independen n, pada FROM tesis_ledger WHERE chain = ? AND ca = ? AND pada <= ? ORDER BY pada DESC LIMIT 1").get(b.chain, b.ca, now) as
    { tesis: string; jenis: string; kepercayaan: string; n: number; pada: number } | undefined, undefined) ?? null : null;
  const t = tema.find((m) => m.ca.has(b.ca_kunci)) ?? null;
  const bukti: string[] = [];
  if (t) bukti.push(`meta ${t.keluarga} (momentum ${t.momentum.toFixed(1)}×)`);
  if (tesis && tesis.jenis !== "tanpa-tesis") bukti.push(`tesis ${tesis.jenis}/${tesis.kepercayaan}`);
  if ((nAlert ?? 0) > 0) bukti.push(`${nAlert} alert beli / ${nHandle ?? "❔"} handle 24 j`);
  if ((nCall ?? 0) > 0) bukti.push(`${nCall} call KOL 24 j`);
  const vonis: VonisPipa = bukti.length ? "LOLOS" : "UNKNOWN";
  return {
    vonis, asOf: now, alasan: bukti.length ? bukti.join(" · ") : "tidak ada bukti narasi terukur (dicatat UNKNOWN; narasi bukan gerbang keras di Fase 1)",
    nilai: { meta: t ? { keluarga: t.keluarga, momentum: t.momentum, nAlert24j: t.nAlert24j } : null, tesis, nAlert24j: nAlert, nHandle24j: nHandle, nCall24j: nCall },
  };
}

async function jalankanT3(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number): Promise<HasilTahap> {
  const g = aman(() => a.gerbangCepat(db, b.token_id, b.ca, now), { gerbang: null, pasokan: null, liq: null, mcap: null });
  const d = await a.lilin(b.chain, b.ca, g.pasokan, g.liq);
  if (d.alasan !== null) return { vonis: "UNKNOWN", alasan: d.alasan, asOf: now, nilai: { nLilin: 0, pasokan: d.pasokan, liq: d.liq } };
  const r = a.tulis(d.lilin, now, d.liq);
  const ambil = r.ada && r.skenario.some((s) => s.ambil);
  if (ambil) {
    const n2 = aman(() => db.prepare("SELECT alasan FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T2' ORDER BY id DESC LIMIT 1").get(b.id) as { alasan: string | null } | undefined, undefined);
    a.kartu(db, "siapEntry", b.chain, b.ca, kartuSiapEntry({ symbol: b.symbol, chain: b.chain, ca: b.ca, narasi: n2?.alasan ?? "❔", r }), now);
  }
  return {
    vonis: ambil ? "LOLOS" : r.ada ? "TOLAK" : "UNKNOWN", asOf: r.asOf,
    alasan: ambil ? `rencana ${r.skenario.filter((s) => s.ambil).map((s) => s.kode).join("/")}` : r.ada ? "semua skenario SKIP (R:R / target tidak terdefinisi)" : r.alasan,
    nilai: { ada: r.ada, mcKini: r.mcKini, ath: r.ath, invalidasi: r.invalidasi, impuls: r.impuls, fib: r.fib, level: r.level, resistance: r.resistance, skenario: r.skenario, nLilin: r.nLilin, versiRencana: r.versiAturan, pasokan: d.pasokan, liq: d.liq },
  };
}

// ═══════════════════════════ 3. Tick ═══════════════════════════

export interface RingkasTickPipa { t0: number; t1: number; t2: number; t3: number; siap: number; tolak: number; unknown: number; dilepas: number }

let jalan = false;

/** Proses ≤ `maksBatch` token per tahap. Urutan T3→T0 supaya token yang sudah jauh selesai dulu (corong mengalir). */
export async function corongTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatPipa): Promise<RingkasTickPipa | null> {
  if (!adaTabel(db, "pipa_token")) return null;
  const cfg = getConfig().pipa;
  const ring: RingkasTickPipa = { t0: 0, t1: 0, t2: 0, t3: 0, siap: 0, tolak: 0, unknown: 0, dilepas: lepasKlaimBasi(db, now, cfg.klaimBasiMenit) };
  const a = alat ?? await alatBaku();
  let tema: ReturnType<AlatPipa["narasiTema"]> | null = null;
  for (const tahap of ["T3", "T2", "T1", "T0"] as Tahap[]) {
    if (signal?.aborted) break;
    const antre = aman(() => db.prepare(
      "SELECT id, chain, ca, ca_kunci, token_id, symbol, status, jalur, umur_jam, n_sumber FROM pipa_token WHERE status = ? ORDER BY n_sumber DESC, dibuat_pada LIMIT ?",
    ).all(`${tahap}_ANTRE`, cfg.maksBatch) as BarisPipa[], []);
    for (const b of antre) {
      if (signal?.aborted) break;
      if (!klaim(db, b.id, `${tahap}_ANTRE`, `${tahap}_JALAN`, now)) continue;   // proses lain sudah mengambilnya
      let h: HasilTahap; let tambahan: { jalur?: string | null; umurJam?: number | null } = {};
      try {
        if (tahap === "T0") { const x = await jalankanT0(db, b, a, now); h = x.h; tambahan = { jalur: x.jalur, umurJam: x.umurJam }; ring.t0++; }
        else if (tahap === "T1") { h = await jalankanT1(db, b, a, now, signal); ring.t1++; }
        else if (tahap === "T2") { tema ??= a.narasiTema(db, now); h = jalankanT2(db, b, tema, now); ring.t2++; }
        else { h = await jalankanT3(db, b, a, now); ring.t3++; }
      } catch (err) {
        // Tahap gagal = TIDAK TERUKUR, bukan lolos.
        h = { vonis: "UNKNOWN", alasan: `tahap ${tahap} gagal: ${String(err).slice(0, 160)}`, asOf: now, nilai: { galat: String(err).slice(0, 300) } };
      }
      if (selesaikanTahap(db, b.id, tahap, h, Date.now(), tambahan)) {
        const ke = statusSesudah(tahap, h.vonis);
        if (ke === "SIAP") ring.siap++; else if (ke === "TOLAK") ring.tolak++; else if (ke === "UNKNOWN" || ke === "TANPA_RENCANA") ring.unknown++;
      }
      await yieldLoop();
    }
  }
  return ring;
}

/** Job `pipa` (60 dtk) — didaftarkan lewat `jobAman` di index.ts. */
export async function pipaTick(signal?: AbortSignal): Promise<void> {
  if (!getConfig().pipa.aktif || jalan) return;
  jalan = true;
  try {
    const m = await import("./alphaMasuk.js");
    await m.alphaMasukTick(Date.now(), signal);
    if (signal?.aborted) return;
    const r = await corongTick(Date.now(), signal);
    if (r && (r.t0 || r.t1 || r.t2 || r.t3 || r.dilepas)) logger.debug(`PIPA corong: T0 ${r.t0} · T1 ${r.t1} · T2 ${r.t2} · T3 ${r.t3} · siap ${r.siap} · tolak ${r.tolak} · unknown ${r.unknown} · klaim dilepas ${r.dilepas}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "pipaTick gagal");
  } finally {
    jalan = false;
  }
}
