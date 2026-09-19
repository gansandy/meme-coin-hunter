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
// KOREKSI P1 (19 Sep 2026, review PM Astra — lihat docs/riset/manifest-ambang-badi.md):
//   · identitas token = `kunciCa(chain, ca)` (EVM huruf kecil, Solana apa adanya);
//   · klaim ber-ID: `klaim()` mengembalikan `klaim_id` unik, `selesaikanTahap` HANYA menerima hasil bila klaim_id masih
//     sama (A klaim → kedaluwarsa → B klaim → A selesai = DITOLAK); kartu HANYA dikirim sesudah hasil diterima;
//   · galat SQL dicatat ke `pipa_galat` — "kueri gagal" ≠ "tidak ada token";
//   · gerbang cepat = PIPA-GATE-1 (`gerbangCepat.ts`), BD-2 tidak disentuh; OUTSIDE_STANDARD_SCOPE ≠ REJECT;
//   · T3 LOLOS = status `PLAN` (BUKAN siap entry). Urutan pemilik: STANDARD CHECK → DEEP ANALYSIS → RUNNER DETECTION
//     (T4, BELUM ADA) → READY ENTRY → RUNNER STATE. Begitu evaluator T4 ada: `T4_TERPASANG = true` → T3 LOLOS → `T4_ANTRE`;
//   · WAJIB vs OPSIONAL per chain: `kebijakan.ts`.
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
import { randomUUID } from "node:crypto";
import { VERSI_PIPA, yieldLoop } from "./alphaMasuk.js";
import { kunciLonggar } from "./identitas.js";
import { adalahLuarLingkup, ALASAN_DI_BAWAH, bacaGerbangCepatPipa, VERSI_GERBANG_PIPA, type BuktiLangsungGerbang, type BuktiOtoritasRpc, type HasilGerbangPipa, type LingkupBadi, type OtoritasT0 } from "./gerbangCepat.js";
import { barisOpsionalHilang, peran, VERSI_KEBIJAKAN } from "./kebijakan.js";
import { barisKartuDeep, putusanDeepT1, type DeepTercatat } from "./deepAnalysis.js";
import { kartuCekStandar, kartuForensik, kartuPlan, kirimKartuPipa, type TerpenuhiPlan, type TopikPipa, type VonisPipa } from "./kartu.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

import type { KodeStatus } from "./kodeStatus.js";
import { bacaOtoritasMint, jalurDariValuasi, LABEL_VALUASI, putuskanUlang, valuasiBerjenjang, type JenisUnknown, type OtoritasMint, type Valuasi } from "./cekStandar.js";

export type Tahap = "T0" | "T1" | "T2" | "T3" | "T3D";
/** PIPA-2 (19 Sep 2026, perintah pemilik): deep analysis (mahal, berkuota) pindah dari T1 ke tahap T3D — SESUDAH T3 LOLOS, SEBELUM T4. */
export const VERSI_URUTAN = "PIPA-2";
export type JalurPipa = "NEW_PAIR" | "STRUKTUR" | "DAY_PHASE";
export type GerbangCepat = GerbangBd | HasilGerbangPipa;
export interface KartuTertunda { topik: TopikPipa; teks: string; /** kartu KEDUA di topik yang sama (T3D sesudah T1 di `forensik`) — lewati dedup 6 jam; aman karena tahap berklaim. */ tanpaDedup?: boolean }
export interface HasilTahap {
  /** Terisi bila UNKNOWN berasal dari data yang GAGAL DIAMBIL / cakupan wajib kosong (bukan vonis) → boleh antre ulang. */
  jenisUnknown?: JenisUnknown;
  vonis: VonisPipa; alasan: string; nilai: Record<string, unknown>; asOf: number;
  /** Status tujuan yang MENGALAHKAN `statusSesudah` (OUTSIDE_STANDARD_SCOPE: < $40k berhenti / > $500k → T2_ANTRE). */
  statusPaksa?: string;
  /** Kartu susulan (T3D: kartu 📐 PLAN yang DITAHAN sejak T3) — dikirim sesudah `kartu`, juga hanya bila hasil diterima. */
  kartuLain?: KartuTertunda[];
  /** Kartu yang BARU dikirim bila `selesaikanTahap` menerima hasil ini (klaim_id cocok). */
  kartu?: KartuTertunda | null;
  /** T3D: kuota deep habis → token DIKEMBALIKAN ke `T3D_ANTRE` (menunggu; bukan dilewati, bukan ditolak). */
  tunggu?: boolean;
}

/** Evaluator RUNNER DETECTION (T4) = `runnerDetection.ts` (PIPA-RD-1, 19 Sep 2026) → T3 LOLOS masuk `T4_ANTRE`. Baris lama berstatus `PLAN` ikut diambil evaluator. */
export const T4_TERPASANG = true;
export const STATUS_PLAN = "PLAN";
export const STATUS_T4_ANTRE = "T4_ANTRE";
export const STATUS_T3D_ANTRE = "T3D_ANTRE";
/** MC < $40k: berhenti di gerbang TANPA kartu (jalur new pair ditunda pemilik, 19 Sep). Baris lama `NEW_PAIR_BELUM_ADA` = alias baca (migrasi 105 menyalinnya). */
export const STATUS_LUAR_LINGKUP = "OUTSIDE_STANDARD_SCOPE";
/** @deprecated nama lama — hanya alias BACA. */
export const STATUS_NEW_PAIR_BELUM_ADA = "NEW_PAIR_BELUM_ADA";
export const STATUS_EXPIRED = "EXPIRED";
export const STATUS_CHAIN_DITUNDA = "CHAIN_DITUNDA";

/** Catat galat SQL/adaptor. Tidak pernah melempar. */
export function catatGalat(db: Database.Database, tempat: string, err: unknown, chain: string | null = null, ca: string | null = null, now = Date.now()): void {
  const pesan = String(err instanceof Error ? err.message : err).slice(0, 300);
  logger.warn(`PIPA galat [${tempat}]${ca ? ` ${ca}` : ""}: ${pesan}`);
  try {
    // galat yang SAMA berulang tiap tick cukup dicatat sekali per 10 menit (tabel tidak membengkak)
    const ada = db.prepare("SELECT 1 FROM pipa_galat WHERE pada >= ? AND tempat = ? AND pesan = ? LIMIT 1").get(now - 600_000, tempat, pesan);
    if (!ada) db.prepare("INSERT INTO pipa_galat (pada, tempat, chain, ca, pesan) VALUES (?, ?, ?, ?, ?)").run(now, tempat, chain, ca, pesan);
  } catch { /* tabel belum ada (migrasi 100) — log saja */ }
}
/** Jalankan kueri; galat DICATAT dan dikembalikan TERPISAH dari hasil kosong ("kueri gagal" ≠ "tidak ada token"). */
export function coba<T>(db: Database.Database, tempat: string, fn: () => T, chain: string | null = null, ca: string | null = null): { ok: true; nilai: T } | { ok: false; galat: string } {
  try { return { ok: true, nilai: fn() }; } catch (err) { catatGalat(db, tempat, err, chain, ca); return { ok: false, galat: String(err instanceof Error ? err.message : err).slice(0, 200) }; }
}

export interface BarisPipa {
  id: number; chain: string; ca: string; ca_kunci: string; token_id: number | null; symbol: string | null;
  status: string; jalur: string | null; umur_jam: number | null; n_sumber: number;
  percobaan?: number | null; dibuat_pada?: number | null;
}

/** Semua ketergantungan luar (jaringan/modul berat) lewat sini supaya corong bisa diuji tanpa jaringan. */
export interface AlatPipa {
  scan(ca: string, chain: string): Promise<HasilScan | null>;
  cek(ca: string, chain: string): Promise<ObjekCek | null>;
  /** Cek + sumber mentahnya (pair DexScreener & info GMGN) supaya JENIS valuasi bisa ditentukan. Opsional (alat tiruan lama). */
  cekPenuh?(ca: string, chain: string): Promise<{ cek: ObjekCek | null; ds: { marketCap: number | null; fdv: number | null } | null; gmgnMcap: number | null }>;
  /** Solana: otoritas mint via RPC (1 panggilan). Opsional. */
  otoritasMint?(ca: string): Promise<OtoritasMint>;
  /** EVM: total supply on-chain (untuk PROKSI harga × total supply). Opsional. */
  pasokanTotal?(chain: string, ca: string): Promise<number | null>;
  /** Minta scan grup DI LATAR untuk token yang sudah LOLOS T0; hasil ditempel ke `pipa_nilai` tahap SCAN bila datang. Tidak ditunggu. */
  scanLatar?(db: Database.Database, pipaTokenId: number, ca: string, chain: string): void;
  gerbangCepat(db: Database.Database, tokenId: number | null, ca: string, now: number, chain?: string, t0?: OtoritasT0 | null, bukti?: BuktiLangsungGerbang | null): { gerbang: GerbangCepat | null; pasokan: number | null; liq: number | null; mcap: number | null; sumberOtoritas?: string };
  distribusi(tokenId: number, chain: string): Promise<{ hasil: "LOLOS" | "TOLAK" | "TIDAK_TAHU"; alasan: string; bukti: Record<string, unknown> } | null>;
  narasiTema(db: Database.Database, now: number): Array<{ keluarga: string; momentum: number; nAlert24j: number; ca: Set<string> }>;
  lilin(chain: string, ca: string, pasokan: number | null, liq: number | null): Promise<{ lilin: LilinMc[]; pasokan: number | null; liq: number | null; alasan: string | null }>;
  tulis(lilin: LilinMc[], now: number, liq: number | null): Rencana;
  kartu(db: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number, opsi?: { tanpaDedup?: boolean }): boolean;
  /** DEEP ANALYSIS (PIPA-DEEP-1) — opsional supaya alat tiruan lama tetap sah; tanpa ini deep dicatat "tidak dijalankan". */
  deep?(db: Database.Database, chain: string, ca: string, now: number, signal?: AbortSignal): Promise<DeepTercatat>;
}

/** Alat produksi. Modul berat dimuat malas (sekali per tick) supaya uji tidak menyeret jaringan/GramJS. */
export async function alatBaku(): Promise<AlatPipa> {
  const pr = await import("../belajar/penulisRencana.js");
  const mt = await import("../belajar/metaTema.js");
  return {
    // SCAN TIDAK MEMBLOKIR T0 (19 Sep): sebelumnya T0 menunggu antre scan ≤ 20 dtk + balasan ≤ 25 dtk PER TOKEN (4 token/tick →
    // tick 60 dtk molor jadi ±3 menit; kuota 150/hari & rem 20 dtk membuat antre→T0 median 25 menit). Kini T0 hanya membaca scan
    // yang SUDAH ada (`scanSegar`, DB saja); permintaan baru dikirim di latar untuk token yang LOLOS T0 (`scanLatar`).
    scan: async (ca, chain) => { const m = await import("../belajar/scanGrup.js"); return getConfig().pipa.scanTidakMemblokir ? m.scanSegar(ca) : m.mintaScan(ca, chain, "latar", { batasAntreMs: getConfig().pipa.scanBatasAntreMs }); },
    cek: async (ca, chain) => { const m = await import("../belajar/cekToken.js"); const s = await m.ambilSumberCek(ca, chain); return s ? m.susunObjekCek(s) : null; },
    cekPenuh: async (ca, chain) => {
      const m = await import("../belajar/cekToken.js"); const s = await m.ambilSumberCek(ca, chain);
      return { cek: s ? m.susunObjekCek(s) : null, ds: s?.pair ? { marketCap: s.pair.marketCap ?? null, fdv: s.pair.fdv ?? null } : null, gmgnMcap: s?.info?.mcap ?? null };
    },
    otoritasMint: (ca) => bacaOtoritasMint(ca),
    pasokanTotal: async (chain, ca) => {
      const m = await import("../belajar/pantauWalletFomo.js");
      const [sup, des] = await Promise.all([m.rpc(chain, "eth_call", [{ to: ca, data: "0x18160ddd" }, "latest"], { hanyaPublik: true }), m.rpc(chain, "eth_call", [{ to: ca, data: "0x313ce567" }, "latest"], { hanyaPublik: true })]);
      if (typeof sup !== "string" || typeof des !== "string" || sup.length < 3 || des.length < 3) return null;
      const d = Number(BigInt(des)); const n = Number(BigInt(sup)) / 10 ** d;
      return Number.isFinite(n) && n > 0 && d <= 36 ? n : null;
    },
    scanLatar: (db, pipaTokenId, ca, chain) => {
      void (async () => {
        const m = await import("../belajar/scanGrup.js"); const t0 = Date.now();
        const h = await m.mintaScan(ca, chain, "latar", { batasAntreMs: 15 * 60_000 });
        if (!h || h.gagal) return;
        aman(() => db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'SCAN', ?, ?, 'CATAT', ?, ?, ?)")
          .run(pipaTokenId, Date.now(), h.dibalas ?? Date.now(), `scan grup ditempel belakangan (${h.bot ?? "?"}; tunggu ${Math.round((Date.now() - t0) / 1000)} dtk) — enrichment, bukan bukti wajib`, JSON.stringify({ bot: h.bot, dariCache: h.dariCache, latensiMs: h.latensiMs, tungguMs: Date.now() - t0, data: h.data }), VERSI_PIPA), null);
      })().catch(() => undefined);
    },
    // PIPA-GATE-1: snapshot as-of + gerbangPipa (membungkus gerbangBd BD-2 apa adanya — BD-2 tidak diubah).
    gerbangCepat: (db, tokenId, _ca, now, chain = "solana", t0 = null, bukti = null) => bacaGerbangCepatPipa(db, tokenId, chain, now, t0, bukti),
    distribusi: async (tokenId, chain) => {
      const [f, k, g] = await Promise.all([import("../fakta/fakta.js"), import("../keputusan/konteks.js"), import("../keputusan/gerbang/distribusi.js")]);
      const fakta = await f.rakitFakta(tokenId, "HEMAT", { pakaiDbJikaSegar: true });
      if (!fakta) return null;
      const h = g.gerbangDistribusi(fakta, k.buatKonteks(chain, "BAYANGAN"));
      return { hasil: h.hasil as "LOLOS" | "TOLAK" | "TIDAK_TAHU", alasan: h.alasan, bukti: h.bukti };
    },
    narasiTema: (db, now) => aman(() => mt.hitungMetaTema(db, now), []).map((m) => ({ keluarga: m.keluarga, momentum: m.momentum, nAlert24j: m.nAlert24j, ca: new Set(m.token.map((t) => kunciLonggar(t.ca))) })),   // metaTema sudah me-lowercase CA → hanya kunci LONGGAR
    // PR-2: T3 memakai mundur resolusi 15 m → 5 m → 1 m untuk pool muda (resolusi disimpulkan penulis dari jarak lilin).
    lilin: (chain, ca, pasokan, liq) => pr.ambilLilinMc(chain, ca, getConfig().penulisRencana.lilinJumlah, pasokan, liq, pr.mundurDariConfig()),
    tulis: (lilin, now, liq) => { const p = getConfig().penulisRencana; return pr.tulisRencana(lilin, now, { minBar: p.minBar, minBar5m: p.minBar5m, minBar1m: p.minBar1m, rrMin: p.rrMin, zonaLebarPct: p.zonaLebarPct, tolFibPct: p.tolFibPct, likuiditasUsd: liq }); },
    kartu: (db, topik, chain, ca, teks, now, opsi) => kirimKartuPipa(db, topik, chain, ca, teks, now, opsi ?? {}),
    deep: async (db, chain, ca, now, signal) => { const m = await import("./deepAnalysis.js"); return m.deepUntukToken(db, chain, ca, now, signal); },
  };
}

// ═══════════════════════════ 1. Klaim atomik & pencatatan ═══════════════════════════

/**
 * Klaim satu baris: `<T>_ANTRE` → `<T>_JALAN`. Mengembalikan `klaim_id` UNIK HANYA bila proses ini yang menang; null
 * bila kalah. `klaim_id` wajib diserahkan kembali ke `selesaikanTahap` — status `_JALAN` saja TIDAK cukup (klaim bisa
 * sudah kedaluwarsa dan diambil pemanggil lain).
 */
export function klaim(db: Database.Database, id: number, dari: string, ke: string, now: number): string | null {
  const klaimId = randomUUID();
  const h = coba(db, `klaim:${dari}`, () => db.prepare("UPDATE pipa_token SET status = ?, klaim_pada = ?, klaim_id = ?, diperbarui_pada = ? WHERE id = ? AND status = ?").run(ke, now, klaimId, now, id, dari));
  return h.ok && h.nilai.changes === 1 ? klaimId : null;
}

/** Lepas klaim basi (proses mati di tengah tahap) supaya token tidak macet selamanya. */
export function lepasKlaimBasi(db: Database.Database, now: number, menit: number): number {
  let n = 0;
  for (const t of ["T0", "T1", "T2", "T3", "T3D"]) {
    const h = aman(() => db.prepare("UPDATE pipa_token SET status = ?, klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ? WHERE status = ? AND klaim_pada < ?").run(`${t}_ANTRE`, now, `${t}_JALAN`, now - menit * 60_000), null);
    n += h?.changes ?? 0;
  }
  return n;
}

const BERIKUT: Record<Tahap, string> = { T0: "T1_ANTRE", T1: "T2_ANTRE", T2: "T3_ANTRE", T3: STATUS_T3D_ANTRE, T3D: STATUS_PLAN };

/**
 * Status sesudah sebuah tahap. SATU-SATUNYA tempat vonis diterjemahkan ke perpindahan:
 *   T0/T1: hanya LOLOS yang maju; UNKNOWN berhenti sebagai UNKNOWN (≠ lolos), TOLAK berhenti sebagai TOLAK.
 *   T2   : narasi bukan gerbang keras di Fase 1 → LOLOS & UNKNOWN sama-sama maju, vonis tetap tercatat apa adanya.
 *   T3   : LOLOS = `PLAN` (rencana struktur ADA, BELUM dievaluasi Runner Detection — BUKAN siap entry); bila evaluator
 *          T4 terpasang → `T4_ANTRE`. Selain itu TANPA_RENCANA. (Baris lama berstatus `SIAP` = PIPA-1 sebelum koreksi.)
 *   PIPA-2: T3 LOLOS → `T3D_ANTRE` (deep analysis); T3D: TOLAK berhenti, LOLOS & UNKNOWN (deep tak terukur, bertanda ❔) → T4_ANTRE/PLAN.
 */
export function statusSesudah(tahap: Tahap, vonis: VonisPipa, t4Terpasang: boolean = T4_TERPASANG): string {
  if (tahap === "T3") return vonis === "LOLOS" ? STATUS_T3D_ANTRE : "TANPA_RENCANA";
  if (tahap === "T3D") return vonis === "TOLAK" ? "TOLAK" : t4Terpasang ? STATUS_T4_ANTRE : STATUS_PLAN;
  if (vonis === "LOLOS") return BERIKUT[tahap];
  if (tahap === "T2" && vonis === "UNKNOWN") return BERIKUT[tahap];
  return vonis;   // "TOLAK" | "UNKNOWN"
}

/**
 * Tulis `pipa_nilai` + pindahkan status dalam SATU transaksi, dengan syarat status masih `<T>_JALAN` DAN `klaim_id`
 * masih milik pemanggil ini. false = hasil DITOLAK (klaim kedaluwarsa/diambil pihak lain, atau galat SQL — galat
 * dicatat ke `pipa_galat`). Pemanggil TIDAK BOLEH mengirim kartu bila false.
 */
export function selesaikanTahap(db: Database.Database, id: number, tahap: Tahap, h: HasilTahap, now: number, klaimId: string, tambahan: { jalur?: string | null; umurJam?: number | null } = {}): boolean {
  const ke = h.statusPaksa ?? statusSesudah(tahap, h.vonis);
  const berhenti = ke === "TOLAK" || ke === "UNKNOWN" || ke === "TANPA_RENCANA" || adalahLuarLingkup(ke) || ke === STATUS_EXPIRED;
  const kolom = tahap.toLowerCase();
  const setKolom = tahap === "T3D" ? "" : `vonis_${kolom} = ?, pada_${kolom} = ?, `;   // T3D: tanpa kolom sendiri (tanpa migrasi) — jejaknya di pipa_nilai tahap 'T3D'
  const r = coba(db, `selesai:${tahap}`, () => db.transaction(() => {
    const u = db.prepare(
      `UPDATE pipa_token SET status = ?, ${setKolom}alasan = ?, tahap_berhenti = ?, klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ?,
              jalur = COALESCE(?, jalur), umur_jam = COALESCE(?, umur_jam)
        WHERE id = ? AND status = ? AND klaim_id = ?`).run(ke, ...(tahap === "T3D" ? [] : [h.vonis, now]), h.alasan.slice(0, 400), berhenti ? tahap : null, now, tambahan.jalur ?? null, tambahan.umurJam ?? null, id, `${tahap}_JALAN`, klaimId);
    if (u.changes !== 1) return false;
    db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, tahap, now, h.asOf, h.vonis, h.alasan.slice(0, 400), JSON.stringify(h.nilai), tahap === "T3D" ? VERSI_URUTAN : VERSI_PIPA);
    return true;
  })());
  return r.ok ? r.nilai : false;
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

export interface PeriksaT0 { nama: string; vonis: VonisPipa; detail: string; peran?: "WAJIB" | "OPSIONAL" | "TAK_BERLAKU"; /** kode status alasan (hanya baris UNKNOWN) — label, tidak memengaruhi vonis */ kode?: KodeStatus }

/**
 * MURNI. T0 menurut tabel `kebijakan.ts`: satu komponen terukur BURUK = TOLAK; komponen WAJIB (pasar, data keamanan)
 * tidak terukur = UNKNOWN (berhenti); komponen OPSIONAL tidak terukur = tetap maju tetapi dikembalikan di
 * `opsionalHilang` supaya ❔ TERLIHAT di kartu. Perilaku = PIPA-1 (tidak ada saringan baru), kini tertulis.
 */
export interface EkstraT0 { valuasi?: Valuasi | null; otoritas?: OtoritasMint | null }
export function vonisT0(cek: ObjekCek | null, scan: DataScan | null, chain = "solana", ekstra: EkstraT0 = {}): { vonis: VonisPipa; alasan: string; periksa: PeriksaT0[]; opsionalHilang: string[]; jenisUnknown: JenisUnknown | null } {
  const ot = ekstra.otoritas?.ok ? ekstra.otoritas : null;
  const periksa: PeriksaT0[] = [];
  const k = cek?.keamanan ?? null;
  const tambah = (nama: string, vonis: VonisPipa, detail: string, kode?: KodeStatus): void => {
    const pr = peran("T0", nama, chain);
    if (pr === "TAK_BERLAKU") return;
    periksa.push({ nama, vonis, detail, peran: pr, ...(vonis === "UNKNOWN" ? { kode: kode ?? "FETCH_FAILED" } : {}) });
  };
  const tiga = (nama: string, buruk: boolean | null, ya: string, tidak: string): void => tambah(nama, buruk === null ? "UNKNOWN" : buruk ? "TOLAK" : "LOLOS", buruk === null ? "tidak terukur" : buruk ? ya : tidak);
  const gab = (...v: Array<boolean | null | undefined>): boolean | null => (v.some((x) => x === true) ? true : v.some((x) => x === false) ? false : null);
  // SELLABILITY: hanya bukti yang MENGUKUR kemampuan jual (data honeypot GMGN/GoPlus). Otoritas RPC ≠ uji jual → tidak pernah mengisi baris ini.
  const hp = k?.honeypot ?? null;
  tambah("honeypot", hp === null ? "UNKNOWN" : hp ? "TOLAK" : "LOLOS", hp === null ? "sellability tidak terukur — belum ada bukti uji jual (otoritas/extension RPC BUKAN uji jual)" : hp ? "HONEYPOT (data keamanan)" : "bukan honeypot menurut data keamanan (uji jual pihak ketiga)");
  const mf = gab(k?.mintAuthority, k?.freezeAuthority, scan?.mintAktif, scan?.freezeAktif, ot?.authorityMint, ot?.authorityFreeze);
  tambah("mint/freeze", mf === null ? "UNKNOWN" : mf ? "TOLAK" : "LOLOS", mf === null ? "tidak terukur" : mf ? `mint/freeze authority AKTIF${ot ? ` (RPC: mint ${ot.authorityMint ? "AKTIF" : "dicabut"}, freeze ${ot.authorityFreeze ? "AKTIF" : "dicabut"})` : ""} — bendera risiko`
    : `tidak ada authority aktif${ot ? " (RPC akun mint)" : ""} — pemeriksaan OTORITAS, bukan bukti bisa-jual`);
  if (chain === "solana" && ekstra.otoritas) {
    const o = ekstra.otoritas;
    if (!o.ok || o.extensions === null) tambah("extensions", "UNKNOWN", `tidak terbaca (${o.galat ?? "extensions tak ter-parse"})`);
    else if (o.extBerbahaya.length) tambah("extensions", "TOLAK", `Token-2022 extension berbahaya: ${o.extBerbahaya.join(", ")} (setara freeze authority: bisa membekukan/menarik/memblokir transfer)`);
    else if (o.extTakDikenal.length) tambah("extensions", "UNKNOWN", `extension TIDAK dikenali modul ini: ${o.extTakDikenal.join(", ")} — tidak ditebak aman`, "UNSUPPORTED");
    else tambah("extensions", "LOLOS", o.program === "spl-token" ? "SPL klasik — tanpa extension" : `Token-2022: ${o.extensions.length ? o.extensions.join(", ") : "tanpa extension"}${o.extBendera.length ? ` · ⚠️ bendera: ${o.extBendera.join(", ")}` : ""}`);
  }
  const pajakList = [k?.pajakBeliPct, k?.pajakJualPct, scan?.pajakBeliPct, scan?.pajakJualPct, ot?.pajakPct].filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  const pajak = pajakList.length ? Math.max(...pajakList) : null;
  tambah("pajak", pajak === null ? "UNKNOWN" : pajak >= 10 ? "TOLAK" : "LOLOS", pajak === null ? "tidak terukur" : `${pajak.toFixed(1)} %`);
  const scam = cek?.distribusi.txIn?.scam ?? null;
  tambah("scam transfer-in", scam ? "TOLAK" : cek?.distribusi.txIn ? "LOLOS" : "UNKNOWN", scam ?? (cek?.distribusi.txIn ? "tidak terdeteksi" : "tidak terukur"));
  const p = cek?.pasar ?? null;
  const val = ekstra.valuasi ?? null;
  const adaMc = (p?.mc ?? null) !== null || val !== null;
  const pasarOk = !!p && p.harga !== null && adaMc && p.liq !== null;
  const hilangPasar = [p?.harga == null ? "harga" : null, !adaMc ? "valuasi" : null, p?.liq == null ? "likuiditas" : null].filter(Boolean).join(", ");
  tambah("pasar", pasarOk ? "LOLOS" : "UNKNOWN", pasarOk ? `harga, likuiditas, valuasi terukur${val ? ` — ${LABEL_VALUASI[val.jenis]} (${val.sumber})` : ""}` : `tidak terukur: ${hilangPasar || "cek gagal"}`);
  const adaKeamanan = !!k?.adaData || !!ot;
  tambah("data keamanan", adaKeamanan ? "LOLOS" : "UNKNOWN", k?.adaData ? "ada" : ot ? "laporan keamanan pihak ketiga kosong → dipenuhi sumber LANGSUNG: akun mint via RPC (otoritas, extension, pajak)" : "tidak ada laporan keamanan");
  tambah("scan grup", scan ? "LOLOS" : "UNKNOWN", scan ? "ada balasan bot pemindai" : "belum ada (scan TIDAK memblokir T0 — diminta di latar sesudah LOLOS, ditempel belakangan; enrichment, bukan bukti wajib)");

  const opsionalHilang = periksa.filter((x) => x.peran === "OPSIONAL" && x.vonis === "UNKNOWN").map((x) => x.nama);
  const tolak = periksa.filter((x) => x.vonis === "TOLAK");
  if (tolak.length) return { vonis: "TOLAK", alasan: tolak.map((x) => `${x.nama}: ${x.detail}`).join("; "), periksa, opsionalHilang, jenisUnknown: null };
  const wajibHilang = periksa.filter((x) => x.peran === "WAJIB" && x.vonis === "UNKNOWN").map((x) => x.nama);
  if (!cek) return { vonis: "UNKNOWN", alasan: "GALAT PENGAMBILAN: cek gagal (semua sumber kosong — rate limit/timeout?)", periksa, opsionalHilang, jenisUnknown: "GALAT_AMBIL" };
  if (wajibHilang.length) return { vonis: "UNKNOWN", alasan: `CAKUPAN: komponen WAJIB tidak terukur: ${wajibHilang.join(", ")}`, periksa, opsionalHilang, jenisUnknown: "CAKUPAN" };
  return { vonis: "LOLOS", alasan: `tidak ada vektor keras; komponen wajib (pasar, data keamanan) terukur${opsionalHilang.length ? ` · opsional ❔: ${opsionalHilang.join(", ")}` : ""}`, periksa, opsionalHilang, jenisUnknown: null };
}

export interface MasukanT1 {
  gerbang: GerbangCepat | null;
  rug: HasilSkorRug | null;
  bundle: VonisBundle | null;
  distribusi: { hasil: "LOLOS" | "TOLAK" | "TIDAK_TAHU"; alasan: string } | null;
  scam: string | null;
  /** true = gmgn_json tersedia sehingga "tidak ada scam" adalah hasil ukur, bukan ketiadaan data. */
  scamTerukur: boolean;
}

/**
 * MURNI. T1 menurut `kebijakan.ts`: satu penolak = TOLAK; gerbang cepat = satu-satunya komponen WAJIB (tak terukur →
 * UNKNOWN berhenti); rug/bundle/distribusi/scam OPSIONAL — hilang → tetap maju, nama-namanya di `opsionalHilang`
 * (❔ di kartu). `luar` terisi bila gerbang menyatakan OUTSIDE_STANDARD_SCOPE (alias lama OUTSIDE_BADI_SCOPE; bukan REJECT): pemanggil menentukan tujuan.
 */
export function vonisT1(m: MasukanT1): { vonis: VonisPipa; alasan: string; opsionalHilang: string[]; luar: LingkupBadi | null } {
  const opsionalHilang: string[] = [];
  if (m.rug === null) opsionalHilang.push("skor rug");
  if (m.bundle === null || m.bundle.bundlePct === null) opsionalHilang.push("bundle");
  if (m.distribusi === null || m.distribusi.hasil === "TIDAK_TAHU") opsionalHilang.push("distribusi holder");
  if (!m.scam && !m.scamTerukur) opsionalHilang.push("scam transfer-in");
  const tolak: string[] = [];
  if (m.gerbang?.vonis === "REJECT") tolak.push(`gerbang cepat: ${m.gerbang.alasan}`);
  if (m.rug?.keras) tolak.push(`skor rug KERAS (${m.rug.ringkas})`);
  if (m.bundle?.tolak) tolak.push(m.bundle.tolak);
  if (m.distribusi?.hasil === "TOLAK") tolak.push(`distribusi: ${m.distribusi.alasan}`);
  if (m.scam) tolak.push(`scam transfer-in: ${m.scam}`);
  if (tolak.length) return { vonis: "TOLAK", alasan: tolak.join("; "), opsionalHilang, luar: null };
  const ekor = opsionalHilang.length ? ` · opsional ❔: ${opsionalHilang.join(", ")}` : "";
  if (m.gerbang && adalahLuarLingkup(m.gerbang.vonis)) return { vonis: "UNKNOWN", alasan: `${m.gerbang.alasan}${ekor}`, opsionalHilang, luar: "lingkup" in m.gerbang ? m.gerbang.lingkup : null };
  if (m.gerbang?.vonis === "LOLOS") return { vonis: "LOLOS", alasan: `gerbang cepat LOLOS (${m.gerbang.skorKepatuhanPct.toFixed(0)} % ✅); tanpa penolak${ekor}`, opsionalHilang, luar: null };
  return { vonis: "UNKNOWN", alasan: m.gerbang ? `gerbang cepat UNKNOWN — ${m.gerbang.alasan}` : "gerbang cepat (WAJIB) tidak terukur (tanpa snapshot as-of)", opsionalHilang, luar: null };
}

const pct = (v: number | null | undefined): string => (typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(1)} %` : "❔");

async function jalankanT0(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number): Promise<{ h: HasilTahap; umurJam: number | null; jalur: JalurPipa | null }> {
  const tMulai = Date.now();
  const scan = await a.scan(b.ca, b.chain).catch(() => null);
  const tScan = Date.now() - tMulai;
  const penuh = a.cekPenuh ? await a.cekPenuh(b.ca, b.chain).catch(() => null) : null;
  const cek = a.cekPenuh ? penuh?.cek ?? null : await a.cek(b.ca, b.chain).catch(() => null);
  const data = scan && !scan.gagal ? scan.data : null;
  const k = cek?.keamanan ?? null;
  // Otoritas mint Solana via RPC — HANYA bila sumber pihak ketiga kosong di salah satu butir (1 panggilan, sumber langsung).
  let otoritas: OtoritasMint | null = null;
  const perluOtoritas = b.chain === "solana" && !!a.otoritasMint && (!k?.adaData || (k.mintAuthority ?? data?.mintAktif ?? null) === null || (k.freezeAuthority ?? data?.freezeAktif ?? null) === null || (k.pajakJualPct ?? data?.pajakJualPct ?? null) === null || (cek?.pasar.mc ?? null) === null);
  if (perluOtoritas) otoritas = await a.otoritasMint!(b.ca).catch(() => null);
  // Valuasi berjenjang + JENIS. Alat lama tanpa `cekPenuh` → nilai `pasar.mc` apa adanya (jenis tidak dinyatakan pemanggil).
  let pasokanTotal = otoritas?.pasokanTotal ?? null; let sumberPasokan: string | null = pasokanTotal !== null ? "RPC akun mint Solana (total supply)" : null;
  const adaDs = (penuh?.ds?.marketCap ?? penuh?.ds?.fdv ?? penuh?.gmgnMcap ?? null) !== null;
  if (a.cekPenuh && !adaDs && pasokanTotal === null && b.chain !== "solana" && a.pasokanTotal && (cek?.pasar.harga ?? null) !== null) { pasokanTotal = await a.pasokanTotal(b.chain, b.ca).catch(() => null); if (pasokanTotal !== null) sumberPasokan = `totalSupply() on-chain ${b.chain}`; }
  const asOfCek = cek?.pada ?? now;
  const valuasi: Valuasi | null = a.cekPenuh
    ? valuasiBerjenjang({ dsMarketCap: penuh?.ds?.marketCap ?? null, dsFdv: penuh?.ds?.fdv ?? null, gmgnMcap: penuh?.gmgnMcap ?? null, harga: cek?.pasar.harga ?? null, pasokanTotal, sumberPasokan, asOf: asOfCek })
    : (cek?.pasar.mc ?? data?.mcapUsd ?? null) !== null ? { nilai: (cek?.pasar.mc ?? data?.mcapUsd)!, jenis: "mc_sirkulasi", sumber: "cek.pasar.mc (jenis tidak dinyatakan pemanggil lama)", asOf: asOfCek } : null;
  const v = vonisT0(cek, data, b.chain, { valuasi, otoritas });
  const umurMenit = cek?.pasar.umurMenit ?? data?.umurMenit ?? null;
  const umurJam = umurMenit === null ? null : umurMenit / 60;
  const cfg = getConfig().pipa;
  const jv = jalurDariValuasi(valuasi, umurJam, jalurDari, { batasBawahUsd: cfg.newPairMcUsd, batasAtasUsd: 500_000, margin: cfg.valuasiProksiMargin });
  const jalur = jv.jalur;
  let barisScan: string | null = null;
  if (scan && !scan.gagal) { const m = await import("../belajar/scanGrup.js"); barisScan = aman(() => m.barisScanRingkas(scan), null); }
  const periksa = valuasi && valuasi.jenis !== "mc_sirkulasi" ? [...v.periksa, { nama: "valuasi", vonis: (jv.proksiDekatBatas ? "UNKNOWN" : "LOLOS") as VonisPipa, detail: jv.label, peran: "OPSIONAL" as const }] : v.periksa;
  const teks = kartuCekStandar({
    symbol: cek?.simbol ?? b.symbol, chain: b.chain, ca: b.ca, vonis: v.vonis, alasan: v.alasan, mc: valuasi?.nilai ?? cek?.pasar.mc ?? null, liq: cek?.pasar.liq ?? null,
    umurJam, jalur, scan: barisScan, periksa, opsionalHilang: v.opsionalHilang,
  });
  // MC PASTI < $40k (MC beredar, atau FDV/proksi = batas atas MC, di bawah batas): JANGAN lolos ke tahap mana pun & TANPA kartu.
  // TOLAK tetap TOLAK (bukti buruk terukur) tetapi juga tanpa kartu. Proksi DEKAT batas → jalur null → bukan cabang ini (tetap UNKNOWN berlabel).
  if (jalur === "NEW_PAIR") {
    const tolak = v.vonis === "TOLAK";
    const alasan = tolak ? v.alasan : `${ALASAN_DI_BAWAH} — ${jv.label}`;
    return { umurJam, jalur, h: { vonis: tolak ? "TOLAK" : "UNKNOWN", statusPaksa: tolak ? undefined : STATUS_LUAR_LINGKUP, alasan, asOf: asOfCek, kartu: undefined, nilai: {
      luarLingkup: "DI_BAWAH", periksa, valuasi: valuasi ? { nilai: valuasi.nilai, jenis_valuasi: valuasi.jenis, sumber: valuasi.sumber, as_of: valuasi.asOf } : null, jalurValuasi: jv, vonisCek: v.vonis, alasanCek: v.alasan, umurJam, jalur } } };
  }
  const ukur = aman(() => db.prepare("SELECT pertama_terlihat p FROM pipa_alpha WHERE chain = ? AND ca_kunci = ? ORDER BY diperbarui_pada DESC LIMIT 1").get(b.chain, b.ca_kunci) as { p: number } | undefined, undefined);
  return {
    umurJam, jalur,
    h: { vonis: v.vonis, alasan: v.alasan, asOf: asOfCek, jenisUnknown: v.jenisUnknown ?? undefined, kartu: { topik: "cekStandar", teks }, nilai: {
      periksa, opsionalHilang: v.opsionalHilang, jenisUnknown: v.jenisUnknown, versiCek: "PIPA-CEK-1", versiKebijakan: VERSI_KEBIJAKAN, pasar: cek?.pasar ?? null, keamanan: cek?.keamanan ?? null,
      valuasi: valuasi ? { nilai: valuasi.nilai, jenis_valuasi: valuasi.jenis, sumber: valuasi.sumber, as_of: valuasi.asOf } : null, jalurValuasi: jv,
      otoritas: otoritas ? { sumber: otoritas.sumber, ok: otoritas.ok, galat: otoritas.galat, program: otoritas.program, authority_mint: otoritas.authorityMint, authority_freeze: otoritas.authorityFreeze, extensions: otoritas.extensions, ext_berbahaya: otoritas.extBerbahaya, ext_bendera: otoritas.extBendera, ext_tak_dikenal: otoritas.extTakDikenal, pajak_pct: otoritas.pajakPct, sellability: "UNKNOWN (RPC otoritas tidak mengukur kemampuan jual)" } : null,
      distribusi: cek ? { holderCount: cek.distribusi.holderCount, top10Pct: cek.distribusi.top10Pct, bundlePct: cek.distribusi.bundlePct, sniperPct: cek.distribusi.sniperPct, devPct: cek.distribusi.devPct, freshPct: cek.distribusi.freshPct, launchpad: cek.distribusi.launchpad, txIn: cek.distribusi.txIn ?? null } : null,
      saringanF4: cek?.saringanF4 ?? null,
      scan: scan ? { bot: scan.bot, dariCache: scan.dariCache, gagal: scan.gagal, alasan: scan.alasan, latensiMs: scan.latensiMs, data: scan.data } : null,
      // waktu DIPISAH (koreksi PM 4): usia event sumber · tunggu antre · scan · total T0
      waktu: { usiaSumberMs: ukur ? now - ukur.p : null, tungguAntreMs: b.dibuat_pada ? now - b.dibuat_pada : null, scanMs: tScan, t0Ms: Date.now() - tMulai, percobaan: (b.percobaan ?? 0) + 1 },
      umurJam, jalur,
    } },
  };
}

const tigaNilai = (x: unknown): boolean | null => (x === true ? true : x === false ? false : null);

/** MURNI. `pipa_nilai` T0 `otoritas` (snake_case) → bukti gerbang. Bentuk tak dikenal → null (tidak pernah "bersih"). */
export function otoritasDariNilaiT0(o: Record<string, unknown> | null | undefined): BuktiOtoritasRpc | null {
  if (!o || typeof o !== "object" || typeof o["ok"] !== "boolean") return null;
  const daftar = (x: unknown): string[] => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
  return {
    ok: o["ok"], galat: typeof o["galat"] === "string" ? o["galat"] : null, program: typeof o["program"] === "string" ? o["program"] : null,
    authorityMint: tigaNilai(o["authority_mint"]), authorityFreeze: tigaNilai(o["authority_freeze"]),
    extensions: Array.isArray(o["extensions"]) ? daftar(o["extensions"]) : null,
    extBerbahaya: daftar(o["ext_berbahaya"]), extBendera: daftar(o["ext_bendera"]), extTakDikenal: daftar(o["ext_tak_dikenal"]),
    pajakPct: typeof o["pajak_pct"] === "number" && Number.isFinite(o["pajak_pct"]) ? (o["pajak_pct"] as number) : null,
  };
}

async function jalankanT1(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number, signal?: AbortSignal): Promise<HasilTahap> {
  const galatSql: string[] = [];
  // Authority dari hasil cek T0 token INI (cadangan bila security_json tidak memuatnya) — eksplisit, bukan turunan skorRug.
  const t0q = coba(db, "T1:pipa_nilai_T0", () => db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T0' ORDER BY id DESC LIMIT 1").get(b.id) as { nilai_json: string } | undefined, b.chain, b.ca);
  if (!t0q.ok) galatSql.push(`pipa_nilai T0: ${t0q.galat}`);
  const nT0 = aman(() => JSON.parse((t0q.ok ? t0q.nilai?.nilai_json : null) ?? "null") as { keamanan?: { mintAuthority?: unknown; freezeAuthority?: unknown; honeypot?: unknown } | null; otoritas?: Record<string, unknown> | null } | null, null);
  const kT0 = nT0?.keamanan ?? null;
  const t0: OtoritasT0 | null = kT0 ? { mintAuthority: tigaNilai(kT0.mintAuthority), freezeAuthority: tigaNilai(kT0.freezeAuthority) } : null;
  const tq = b.token_id === null ? null : coba(db, "T1:tokens", () => db.prepare("SELECT security_json, gmgn_json, liquidity_usd, mcap_usd, vol24h_usd FROM tokens WHERE id = ?").get(b.token_id) as
    { security_json: string | null; gmgn_json: string | null; liquidity_usd: number | null; mcap_usd: number | null; vol24h_usd: number | null } | undefined, b.chain, b.ca);
  if (tq && !tq.ok) galatSql.push(`tokens: ${tq.galat}`);
  const tok = tq && tq.ok ? tq.nilai : undefined;
  const sec = aman(() => JSON.parse(tok?.security_json ?? "null") as Partial<SecurityReport> | null, null);
  const gmgn = aman(() => JSON.parse(tok?.gmgn_json ?? "null") as Record<string, unknown> | null, null);
  const scam = tok ? aman(() => alasanScamDariGmgnJsonStr(tok.gmgn_json), null) : null;
  const rug = tok && (sec || gmgn) ? aman(() => hitungSkorRug({ chain: b.chain, security: sec, gmgn, liquidityUsd: tok.liquidity_usd, mcapUsd: tok.mcap_usd, vol24hUsd: tok.vol24h_usd, scam }), null) : null;

  // PIPA-GATE-2 (d): BUKTI LANGSUNG → gerbang cepat. Akun mint Solana: hasil RPC T0 token INI; bila T0 tidak membacanya (sumber
  // pihak ketiga waktu itu lengkap) atau gagal → SATU panggilan RPC segar di sini. Chain EVM tidak pernah memanggilnya.
  let otoritasRpc: BuktiOtoritasRpc | null = b.chain === "solana" ? otoritasDariNilaiT0(nT0?.otoritas ?? null) : null;
  let sumberRpc: string | null = otoritasRpc ? "T0" : null;
  if (b.chain === "solana" && !otoritasRpc?.ok && a.otoritasMint) {
    const segar = await a.otoritasMint(b.ca).catch(() => null);
    if (segar) { otoritasRpc = segar; sumberRpc = "T1 (segar)"; }
  }
  const bukti: BuktiLangsungGerbang = { otoritasRpc, rugSegar: rug ? { skor: rug.skor, keras: rug.keras, komponen: rug.komponen } : null, honeypot: tigaNilai(sec?.isHoneypot) ?? tigaNilai(kT0?.honeypot) };
  const gq = coba(db, "T1:gerbangCepat", () => a.gerbangCepat(db, b.token_id, b.ca, now, b.chain, t0, bukti), b.chain, b.ca);
  if (!gq.ok) galatSql.push(`gerbang cepat: ${gq.galat}`);
  const g = gq.ok ? gq.nilai : { gerbang: null, pasokan: null, liq: null, mcap: null };

  // deep-5 dari PROKSI kartu scan terakhir (label "proksi kartu") — dicatat, TIDAK menolak. On-chain = Fase 3.
  const sq = adaTabel(db, "scan_bot") ? coba(db, "T1:scan_bot", () => db.prepare("SELECT json_terurai FROM scan_bot WHERE ca = ? AND json_terurai IS NOT NULL ORDER BY diminta_pada DESC LIMIT 1").get(b.ca) as { json_terurai: string } | undefined, b.chain, b.ca) : null;
  if (sq && !sq.ok) galatSql.push(`scan_bot: ${sq.galat}`);
  const ds = aman(() => JSON.parse((sq && sq.ok ? sq.nilai?.json_terurai : null) ?? "null") as DataScan | null, null);
  const deep5 = { label: "proksi kartu", freshPct: ds?.freshPct ?? null, insiderPct: ds?.insiderPct ?? null, devRiwayat: ds?.devRiwayat ?? null, top10Pct: ds?.top10Pct ?? null, bundlePct: ds?.bundlePct ?? null };

  const bundle = aman(() => nilaiBundle({ bundlePct: ds?.bundlePct ?? null, struktural: false, launchpad: null, peluncurHitam: false, bukti: { honeypot: sec?.isHoneypot === true, scamTransferIn: scam !== null } }), null);
  let dist: Awaited<ReturnType<AlatPipa["distribusi"]>> = null;
  if (getConfig().pipa.pakaiGerbangDistribusi && b.token_id !== null) dist = await a.distribusi(b.token_id, b.chain).catch(() => null);

  const v1 = vonisT1({ gerbang: g.gerbang, rug, bundle, distribusi: dist, scam, scamTerukur: !!gmgn });
  let v: { vonis: VonisPipa; alasan: string } = { vonis: v1.vonis, alasan: v1.alasan };
  // Galat SQL pada komponen WAJIB ≠ "tidak ada data": dinyatakan terang di alasan.
  if (v.vonis === "UNKNOWN" && !gq.ok) v = { vonis: "UNKNOWN", alasan: `GALAT SQL gerbang cepat (bukan ketiadaan data): ${gq.galat}` };

  // OUTSIDE_STANDARD_SCOPE (bukan REJECT): < $40k → BERHENTI tanpa kartu (jalur new pair ditunda pemilik);
  // > $500k → maju ke T2/T3, semua ambang Badi ❔ nilai mentah.
  let statusPaksa: string | undefined;
  if (v1.luar === "DI_BAWAH") { statusPaksa = STATUS_LUAR_LINGKUP; v = { vonis: "UNKNOWN", alasan: `${ALASAN_DI_BAWAH} — ${v1.alasan}` }; }
  else if (v1.luar === "DI_ATAS") { statusPaksa = "T2_ANTRE"; v = { vonis: "UNKNOWN", alasan: `${v1.alasan} — maju ke narasi/struktur TANPA vonis ambang standar` }; }

  // PIPA-2: T1 TIDAK memanggil deep analysis (mahal, berkuota) — deep dijalankan di T3D, hanya untuk token yang lolos narasi & punya plan.
  const deepMenyusul = v.vonis === "LOLOS" || statusPaksa === "T2_ANTRE";
  const ikon = (ok: boolean | null, warn = false): "✅" | "⚠️" | "❌" | "❔" => (ok === null ? "❔" : ok ? (warn ? "⚠️" : "✅") : "❌");
  const opsi = barisOpsionalHilang(v1.opsionalHilang);
  const teks = kartuForensik({
    symbol: b.symbol, chain: b.chain, ca: b.ca, vonis: v.vonis, alasan: v.alasan, gerbang: g.gerbang,
    judulStatus: statusPaksa === STATUS_LUAR_LINGKUP ? "OUTSIDE_STANDARD_SCOPE → berhenti (MC < $40k)" : statusPaksa ? "OUTSIDE_STANDARD_SCOPE → maju, ambang standar ❔" : undefined,
    tambahan: [
      { nama: "skor rug", ikon: rug === null ? "❔" : rug.keras ? "❌" : rug.skor >= 50 ? "⚠️" : "✅", detail: rug === null ? "tidak terukur" : `${rug.skor} — ${rug.ringkas}` },
      { nama: "bundle (proksi kartu)", ikon: bundle === null || bundle.bundlePct === null ? "❔" : bundle.tolak ? "❌" : bundle.benderaTinggi ? "⚠️" : "✅", detail: bundle?.bundlePct === null || !bundle ? "tidak terukur" : bundle.tolak ?? bundle.label ?? `${bundle.bundlePct.toFixed(0)} %` },
      { nama: "distribusi holder", ikon: dist === null ? "❔" : dist.hasil === "TIDAK_TAHU" ? "❔" : ikon(dist.hasil === "LOLOS"), detail: dist?.alasan ?? "tidak terukur" },
      { nama: "scam transfer-in", ikon: scam ? "❌" : gmgn ? "✅" : "❔", detail: scam ?? (gmgn ? "tidak terdeteksi" : "tidak terukur") },
    ],
    catatan: [...(opsi ? [opsi] : []), ...(galatSql.length ? [`🛑 GALAT SQL (bukan "tidak ada data"): ${galatSql.join("; ")}`] : [])],
    deep: deepMenyusul ? ["🔬 Deep analysis on-chain menyusul bila token lolos narasi & punya plan"] : undefined,
    deep5: ds ? [{ nama: "fresh", nilai: pct(ds.freshPct) }, { nama: "insider", nilai: pct(ds.insiderPct) }, { nama: "top10", nilai: pct(ds.top10Pct) }, { nama: "bundle", nilai: pct(ds.bundlePct) }, { nama: "dev", nilai: ds.devRiwayat ?? "❔" }] : [],
  });
  // MC < $40k (OUTSIDE_STANDARD_SCOPE): jalur new pair DITUNDA pemilik (19 Sep) → berhenti TANPA kartu. UNKNOWN karena gerbang tak terukur = boleh antre ulang.
  const jenisUnknown: JenisUnknown | undefined = v.vonis === "UNKNOWN" && !statusPaksa ? (!gq.ok ? "GALAT_AMBIL" : g.gerbang === null ? "CAKUPAN" : undefined) : undefined;
  return { vonis: v.vonis, alasan: v.alasan, asOf: now, statusPaksa, jenisUnknown, kartu: statusPaksa === STATUS_LUAR_LINGKUP ? undefined : { topik: "forensik", teks }, nilai: {
    gerbang: g.gerbang, versiGerbang: VERSI_GERBANG_PIPA, versiKebijakan: VERSI_KEBIJAKAN, lingkupStandar: v1.luar ?? (g.gerbang && "lingkup" in g.gerbang ? g.gerbang.lingkup : null), lingkupBadi: v1.luar ?? (g.gerbang && "lingkup" in g.gerbang ? g.gerbang.lingkup : null), sumberOtoritas: g.sumberOtoritas ?? null,
    buktiLangsung: { otoritasRpc, sumberRpc, rugSegarDipakai: !!rug && !!g.gerbang && "baris" in g.gerbang && g.gerbang.baris.some((x) => x.nama === "rugcheck" && /SEGAR/.test(x.detail)), sellability: bukti.honeypot === null ? "UNKNOWN" : bukti.honeypot ? "HONEYPOT" : "bukan honeypot (uji pihak ketiga)" },
    opsionalHilang: v1.opsionalHilang, galatSql, mcap: g.mcap, liq: g.liq, pasokan: g.pasokan, rug, bundle, distribusi: dist, scam, scamTerukur: !!gmgn, deep5,
    deep: null, deepTahap: "T3D" } };
}

export type KelasNarasi = "TESIS_BERSUMBER" | "PERHATIAN_SAJA" | "KOSONG";

/**
 * T2 — DUA hal yang DIPISAH (review PM butir 4):
 *   PERHATIAN PASAR = jumlah alert/call/tema. BUKAN bukti narasi. Repost sumber yang sama lintas kanal dihitung SATU:
 *     kol_call → unik per (handle, tweet_id) [tweet_id '0' → (handle, teks)]; badi_call → seluruh kanal MEMEBADI = 1 sumber.
 *   TESIS BERSUMBER = baris `tesis_ledger` dengan jenis ≠ tanpa-tesis DAN n_sumber_independen ≥ 1.
 * Vonis: LOLOS hanya bila TESIS BERSUMBER; perhatian saja / kosong → UNKNOWN (tetap maju — narasi bukan gerbang keras
 * di Fase 1 — tetapi kartu PLAN menulis terang apa yang terpenuhi). Galat SQL dicatat, tidak disamakan dengan nol.
 */
function jalankanT2(db: Database.Database, b: BarisPipa, tema: ReturnType<AlatPipa["narasiTema"]>, now: number): HasilTahap {
  const dari = now - 24 * 3600e3;
  const galatSql: string[] = [];
  const q = <T>(tempat: string, fn: () => T): T | null => { const r = coba(db, `T2:${tempat}`, fn, b.chain, b.ca); if (r.ok) return r.nilai; galatSql.push(`${tempat}: ${r.galat}`); return null; };
  const satu = (tempat: string, sql: string, ...arg: unknown[]): number | null => q(tempat, () => (db.prepare(sql).get(...(arg as never[])) as { n: number } | undefined)?.n ?? 0);
  const nAlert = adaTabel(db, "kol_alert") ? satu("kol_alert", "SELECT COUNT(*) n FROM kol_alert WHERE ca = ? AND pada >= ? AND pada <= ? AND arah = 'beli'", b.ca, dari, now) : null;
  const nHandle = adaTabel(db, "kol_alert") ? satu("kol_alert_handle", "SELECT COUNT(DISTINCT handle) n FROM kol_alert WHERE ca = ? AND pada >= ? AND pada <= ? AND arah = 'beli'", b.ca, dari, now) : null;
  const call = adaTabel(db, "kol_call") ? q("kol_call", () => db.prepare("SELECT handle, tweet_id, teks FROM kol_call WHERE waktu >= ? AND waktu <= ? AND chain = ? AND ca = ? LIMIT 500").all(dari, now, b.chain, b.ca) as Array<{ handle: string; tweet_id: string; teks: string }>) : null;
  const nCall = call === null ? null : call.length;
  const nCallUnik = call === null ? null : new Set(call.map((c) => `${c.handle}|${c.tweet_id && c.tweet_id !== "0" ? c.tweet_id : c.teks}`)).size;
  const nPenulisCall = call === null ? null : new Set(call.map((c) => c.handle)).size;
  const badi = adaTabel(db, "badi_call") ? q("badi_call", () => (db.prepare("SELECT ca, kanal FROM badi_call WHERE pada >= ? AND pada <= ? AND ca IS NOT NULL").all(dari, now) as Array<{ ca: string; kanal: string | null }>).filter((r) => r.ca === b.ca)) : null;
  const nBadiBaris = badi === null ? null : badi.length;
  const nBadiKanal = badi === null ? null : new Set(badi.map((r) => r.kanal ?? "?")).size;
  const tesis = adaTabel(db, "tesis_ledger") ? q("tesis_ledger", () => db.prepare("SELECT tesis, jenis, kepercayaan, n_sumber_independen n, pada FROM tesis_ledger WHERE chain = ? AND ca = ? AND pada <= ? ORDER BY pada DESC LIMIT 1").get(b.chain, b.ca, now) as
    { tesis: string; jenis: string; kepercayaan: string; n: number; pada: number } | undefined) ?? null : null;
  const t = tema.find((m) => m.ca.has(kunciLonggar(b.ca))) ?? null;

  const sumberPerhatian = (nHandle ?? 0) + (nPenulisCall ?? 0) + ((nBadiBaris ?? 0) > 0 ? 1 : 0);
  const perhatian: string[] = [];
  if ((nAlert ?? 0) > 0) perhatian.push(`${nAlert} alert beli / ${nHandle ?? "❔"} handle`);
  if ((nCall ?? 0) > 0) perhatian.push(`${nCallUnik} posting KOL unik (${nCall} baris, ${nPenulisCall} penulis)`);
  if ((nBadiBaris ?? 0) > 0) perhatian.push(`MEMEBADI ${nBadiBaris} baris di ${nBadiKanal} kanal = 1 sumber`);
  if (t) perhatian.push(`tema nama "${t.keluarga}" (momentum ${t.momentum.toFixed(1)}×${b.ca.startsWith("0x") ? "" : ", cocok LONGGAR"})`);
  const tesisBersumber = !!tesis && tesis.jenis !== "tanpa-tesis" && (tesis.n ?? 0) >= 1;
  const kelas: KelasNarasi = tesisBersumber ? "TESIS_BERSUMBER" : perhatian.length ? "PERHATIAN_SAJA" : "KOSONG";
  const alasan = [
    `PERHATIAN PASAR (bukan bukti narasi): ${perhatian.length ? perhatian.join(" · ") : "tidak ada"}`,
    `TESIS BERSUMBER: ${tesisBersumber ? `${tesis!.jenis}/${tesis!.kepercayaan} · ${tesis!.n} sumber independen` : tesis ? `tidak (${tesis.jenis}, ${tesis.n ?? 0} sumber independen)` : "tidak ada"}`,
    ...(galatSql.length ? [`GALAT SQL (bukan nol): ${galatSql.join("; ")}`] : []),
  ].join(" | ");
  return {
    vonis: tesisBersumber ? "LOLOS" : "UNKNOWN", asOf: now, alasan,
    nilai: {
      kelas, versiKebijakan: VERSI_KEBIJAKAN, galatSql,
      perhatian: { nAlert24j: nAlert, nHandle24j: nHandle, nCall24j: nCall, nCallUnik24j: nCallUnik, nPenulisCall24j: nPenulisCall, nBadiBaris24j: nBadiBaris, nBadiKanal24j: nBadiKanal, sumberPerhatianIndependen: sumberPerhatian, meta: t ? { keluarga: t.keluarga, momentum: t.momentum, nAlert24j: t.nAlert24j, cocok: b.ca.startsWith("0x") ? "tepat" : "longgar" } : null },
      tesis: tesis ? { ...tesis, bersumber: tesisBersumber } : null,
      // kunci lama (PIPA-1) dipertahankan untuk pembaca lama:
      nAlert24j: nAlert, nHandle24j: nHandle, nCall24j: nCall,
    },
  };
}

/** Apa yang SUDAH terpenuhi saat kartu PLAN terbit — dibaca dari `pipa_nilai` token ini (ALPHA + T2). */
function terpenuhiPlan(db: Database.Database, b: BarisPipa): TerpenuhiPlan {
  const baris = coba(db, "T3:pipa_nilai", () => db.prepare("SELECT tahap, alasan, nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap IN ('ALPHA', 'T2') ORDER BY id").all(b.id) as Array<{ tahap: string; alasan: string | null; nilai_json: string }>, b.chain, b.ca);
  const rows = baris.ok ? baris.nilai : [];
  const t2 = [...rows].reverse().find((r) => r.tahap === "T2");
  const al = rows.find((r) => r.tahap === "ALPHA");
  const n2 = aman(() => JSON.parse(t2?.nilai_json ?? "null") as { kelas?: KelasNarasi } | null, null);
  const na = aman(() => JSON.parse(al?.nilai_json ?? "null") as { kuat?: string | null; sumber?: Array<{ sumber: string; keluarga: string }> } | null, null);
  const walletMutu = !!na && ((na.kuat ?? "").startsWith("daftar hijau") || (na.sumber ?? []).some((s) => s.sumber === "wallet"));
  const adaBeli = !!na && (na.sumber ?? []).some((s) => s.keluarga === "A");
  return {
    narasi: n2?.kelas ?? null, narasiTeks: t2?.alasan ?? "❔ T2 tidak tercatat",
    wallet: !na ? null : walletMutu ? "BERMUTU" : adaBeli ? "ADA_BELI_MUTU_BELUM_DINILAI" : "TIDAK_ADA",
    walletTeks: !na ? "❔ jejak alpha tidak tercatat" : walletMutu ? (na.kuat ?? "wallet terpantau") : adaBeli ? "ada beli keluarga A, mutu wallet BELUM dinilai" : "tidak ada beli nyata di jejak alpha",
  };
}

async function jalankanT3(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number): Promise<HasilTahap> {
  const g = aman(() => a.gerbangCepat(db, b.token_id, b.ca, now, b.chain, null), { gerbang: null, pasokan: null, liq: null, mcap: null });
  const d = await a.lilin(b.chain, b.ca, g.pasokan, g.liq);
  if (d.alasan !== null) return { vonis: "UNKNOWN", alasan: d.alasan, asOf: now, nilai: { nLilin: 0, pasokan: d.pasokan, liq: d.liq } };
  const r = a.tulis(d.lilin, now, d.liq);
  const ambil = r.ada && r.skenario.some((s) => s.ambil);
  // PIPA-2: kartu 📐 PLAN DITAHAN (disimpan di nilai T3) dan baru terbit SESUDAH T3D diterima — token yang di-TOLAK deep tidak pernah berkartu PLAN.
  const kartu: KartuTertunda | null = null; let terpenuhi: TerpenuhiPlan | null = null; let kartuPlanTeks: string | null = null;
  if (ambil) {
    terpenuhi = terpenuhiPlan(db, b);
    kartuPlanTeks = kartuPlan({ symbol: b.symbol, chain: b.chain, ca: b.ca, terpenuhi, r });
  }
  return {
    vonis: ambil ? "LOLOS" : r.ada ? "TOLAK" : "UNKNOWN", asOf: r.asOf, kartu,
    alasan: ambil ? `PLAN struktur ${r.skenario.filter((s) => s.ambil).map((s) => s.kode).join("/")} — BELUM dievaluasi Runner Detection` : r.ada ? "semua skenario SKIP (R:R / target tidak terdefinisi)" : r.alasan,
    nilai: { ada: r.ada, terpenuhi, kartuPlanTeks, runnerDetection: "BELUM_ADA", mcKini: r.mcKini, ath: r.ath, invalidasi: r.invalidasi, impuls: r.impuls, fib: r.fib, level: r.level, resistance: r.resistance, skenario: r.skenario, nLilin: r.nLilin, resolusi: r.resolusi ?? "15m", strukturHabis: r.strukturHabis ?? false, versiRencana: r.versiAturan, pasokan: d.pasokan, liq: d.liq },
  };
}

/**
 * T3D — DEEP ANALYSIS (PIPA-2): hanya token yang SUDAH lolos T3 (punya plan). Aturan putusan = `putusanDeepT1` apa adanya:
 * komponen GAGAL / AVOID = TOLAK; WARN tidak menolak; tak terukur / cakupan < 50 % → maju bertanda "deep: ❔ …".
 * Kuota habis → `tunggu` (kembali ke T3D_ANTRE) sampai `tungguKuotaMenit` sejak T3, lalu maju bertanda "deep: ❔ kuota".
 * Chain non-Solana langsung lewat tanpa memanggil deep.
 */
async function jalankanT3D(db: Database.Database, b: BarisPipa, a: AlatPipa, now: number, signal?: AbortSignal): Promise<HasilTahap> {
  const c = getConfig().pipa.deep;
  const planTeks = aman(() => (JSON.parse((db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T3' AND vonis = 'LOLOS' ORDER BY id DESC LIMIT 1").get(b.id) as { nilai_json: string } | undefined)?.nilai_json ?? "null") as { kartuPlanTeks?: string | null } | null)?.kartuPlanTeks ?? null, null);
  const kartuLain: KartuTertunda[] = planTeks ? [{ topik: "siapEntry", teks: planTeks }] : [];
  if (b.chain !== "solana") return { vonis: "LOLOS", alasan: "deep: tidak tersedia untuk chain ini", asOf: now, kartuLain, nilai: { deep: null, tanda: "deep: tidak tersedia untuk chain ini", versiUrutan: VERSI_URUTAN } };
  let deep: DeepTercatat | null = null;
  if (c.aktif) deep = a.deep ? await a.deep(db, b.chain, b.ca, now, signal).catch((err): DeepTercatat => ({ hasil: null, dariCache: false, sebabKosong: `galat: ${String(err).slice(0, 100)}`, nPanggilan: 0, durasiMs: 0, catatan: [] })) : null;
  const sebab = !c.aktif ? "nonaktif (pipa.deep.aktif)" : deep?.sebabKosong ?? "tidak dijalankan";
  const kuotaHabis = !!deep && deep.hasil === null && /^kuota/.test(deep.sebabKosong ?? "");
  let menunggu: number | null = null;
  if (kuotaHabis) {
    const sejak = aman(() => (db.prepare("SELECT COALESCE(pada_t3, diperbarui_pada) p FROM pipa_token WHERE id = ?").get(b.id) as { p: number | null } | undefined)?.p ?? null, null) ?? now;
    menunggu = Math.max(0, now - sejak);
    if (menunggu < c.tungguKuotaMenit * 60_000) return { vonis: "UNKNOWN", tunggu: true, alasan: `deep: menunggu kuota (${deep!.sebabKosong}) — ${Math.round(menunggu / 60_000)}/${c.tungguKuotaMenit} mnt`, asOf: now, nilai: {} };
  }
  const p = kuotaHabis ? { tolak: null, tanda: `deep: ❔ kuota (menunggu ${Math.round((menunggu ?? 0) / 60_000)} mnt; ${deep!.sebabKosong})` } : putusanDeepT1(deep?.hasil ?? null, sebab);
  const terukur = !!deep?.hasil && !p.tolak && !p.tanda.startsWith("deep: ❔");
  const vonis: VonisPipa = p.tolak ? "TOLAK" : terukur ? "LOLOS" : "UNKNOWN";
  const alasan = p.tolak ?? `${p.tanda}${vonis === "UNKNOWN" ? " — tak terukur ≠ lolos; tetap maju ke Runner Detection bertanda" : ""}`;
  const teks = [
    `🔬 DEEP ANALYSIS ${vonis === "TOLAK" ? "❌ TOLAK" : vonis === "LOLOS" ? "✅ LOLOS" : "❔ TAK TERUKUR"} — $${b.symbol ?? "?"} (${b.chain})\n\`${b.ca}\``,
    "Dijalankan SESUDAH token lolos narasi & punya plan (T3D) — sebelum Runner Detection.",
    ...(deep?.hasil ? barisKartuDeep(deep.hasil) : [`🔬 DEEP ANALYSIS — ${p.tanda}`]),
    `Putusan: ${alasan}`,
  ].join("\n");
  return { vonis, alasan, asOf: now, kartu: { topik: "forensik", teks, tanpaDedup: true }, kartuLain: p.tolak ? [] : kartuLain.map((k) => ({ ...k, teks: `${k.teks}\n🔬 ${p.tanda}` })), nilai: {
    tanda: p.tanda, kuotaHabis, menungguMs: menunggu, versiUrutan: VERSI_URUTAN,
    deep: deep ? { dariCache: deep.dariCache, sebabKosong: deep.sebabKosong, nPanggilan: deep.nPanggilan, durasiMs: deep.durasiMs, catatan: deep.catatan, hasil: deep.hasil } : null } };
}

// ═══════════════════════════ 3. Tick ═══════════════════════════

export interface RingkasTickPipa { t0: number; t1: number; t2: number; t3: number; t3d?: number; menungguDeep?: number; siap: number; plan: number; tolak: number; unknown: number; dilepas: number; ditolakKlaim: number; kartu: number; diulang?: number; expired?: number; galat: string[] }

let jalan = false;

/** Proses ≤ `maksBatch` token per tahap. Urutan T3→T0 supaya token yang sudah jauh selesai dulu (corong mengalir). */
/** `opsi.retry` (default false supaya pemanggil/uji lama tidak berubah): job produksi `pipaTick` menyalakannya. */
export async function corongTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatPipa, opsi: { retry?: boolean } = {}): Promise<RingkasTickPipa | null> {
  if (!adaTabel(db, "pipa_token")) return null;
  const cfg = getConfig().pipa;
  const ring: RingkasTickPipa = { t0: 0, t1: 0, t2: 0, t3: 0, siap: 0, plan: 0, tolak: 0, unknown: 0, dilepas: lepasKlaimBasi(db, now, cfg.klaimBasiMenit), ditolakKlaim: 0, kartu: 0, galat: [] };
  const a = alat ?? await alatBaku();
  const adaKolom = !!aman(() => db.prepare("SELECT 1 FROM pragma_table_info('pipa_token') WHERE name = 'coba_lagi_pada'").get(), undefined);
  const adaRetry = adaKolom && opsi.retry === true;
  let tema: ReturnType<AlatPipa["narasiTema"]> | null = null;
  for (const tahap of ["T3D", "T3", "T2", "T1", "T0"] as Tahap[]) {
    if (signal?.aborted) break;
    const aq = coba(db, `corong:antre:${tahap}`, () => db.prepare(
      `SELECT id, chain, ca, ca_kunci, token_id, symbol, status, jalur, umur_jam, n_sumber${adaKolom ? ", percobaan, dibuat_pada" : ""} FROM pipa_token WHERE status = ?${adaKolom ? " AND (coba_lagi_pada IS NULL OR coba_lagi_pada <= ?)" : ""} ORDER BY n_sumber DESC, dibuat_pada LIMIT ?`,
    ).all(...(adaKolom ? [`${tahap}_ANTRE`, now, cfg.maksBatch] : [`${tahap}_ANTRE`, cfg.maksBatch])) as BarisPipa[]);
    if (!aq.ok) { ring.galat.push(`antre ${tahap}: ${aq.galat}`); continue; }     // GALAT ≠ antrean kosong
    for (const b of aq.nilai) {
      if (signal?.aborted) break;
      const klaimId = klaim(db, b.id, `${tahap}_ANTRE`, `${tahap}_JALAN`, now);
      if (klaimId === null) continue;   // proses lain sudah mengambilnya
      if (adaRetry && (b.percobaan ?? 0) > 0 && b.dibuat_pada && now - b.dibuat_pada > cfg.retry.kedaluwarsaMenit * 60_000) {
        // antre ulang yang baru terlayani SESUDAH kedaluwarsa → jangan menilai sinyal lama; simpan EXPIRED
        if (selesaikanTahap(db, b.id, tahap, { vonis: "UNKNOWN", statusPaksa: STATUS_EXPIRED, alasan: `kandidat kedaluwarsa saat dilayani ulang (umur ${Math.round((now - b.dibuat_pada) / 60_000)} mnt > ${cfg.retry.kedaluwarsaMenit} mnt)`, asOf: now, nilai: { expired: true, percobaan: b.percobaan } }, now, klaimId)) ring.expired = (ring.expired ?? 0) + 1;
        continue;
      }
      let h: HasilTahap; let tambahan: { jalur?: string | null; umurJam?: number | null } = {};
      try {
        if (tahap === "T0") { const x = await jalankanT0(db, b, a, now); h = x.h; tambahan = { jalur: x.jalur, umurJam: x.umurJam }; ring.t0++; }
        else if (tahap === "T1") { h = await jalankanT1(db, b, a, now, signal); ring.t1++; }
        else if (tahap === "T2") { tema ??= a.narasiTema(db, now); h = jalankanT2(db, b, tema, now); ring.t2++; }
        else if (tahap === "T3D") { h = await jalankanT3D(db, b, a, now, signal); ring.t3d = (ring.t3d ?? 0) + 1; }
        else { h = await jalankanT3(db, b, a, now); ring.t3++; }
      } catch (err) {
        // Tahap gagal = TIDAK TERUKUR, bukan lolos.
        catatGalat(db, `tahap:${tahap}`, err, b.chain, b.ca);
        h = { vonis: "UNKNOWN", alasan: `tahap ${tahap} gagal: ${String(err).slice(0, 160)}`, asOf: now, nilai: { galat: String(err).slice(0, 300) } };
      }
      // T3D menunggu kuota deep: klaim dilepas, token kembali ke antrean (urutan layanan tetap n_sumber DESC lalu tertua). Tanpa kartu/pipa_nilai.
      if (tahap === "T3D" && h.tunggu) {
        aman(() => db.prepare("UPDATE pipa_token SET status = ?, alasan = ?, klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ? WHERE id = ? AND status = ? AND klaim_id = ?").run(STATUS_T3D_ANTRE, h.alasan.slice(0, 400), now, b.id, "T3D_JALAN", klaimId), null);
        ring.menungguDeep = (ring.menungguDeep ?? 0) + 1;
        await yieldLoop(); continue;
      }
      // RETRY (T0/T1): UNKNOWN karena data gagal diambil / cakupan wajib kosong ≠ vonis final. Antre ulang TANPA kartu; layanan
      // berikutnya mengambil data SEGAR (harga/struktur/arus saat itu, bukan kutipan awal). Basi → EXPIRED (disimpan).
      if (adaRetry && (tahap === "T0" || tahap === "T1") && h.vonis === "UNKNOWN" && !h.statusPaksa && h.jenisUnknown) {
        const ku = putuskanUlang({ percobaan: (b.percobaan ?? 0) + 1, dibuatPada: b.dibuat_pada ?? now, now, jedaMenit: cfg.retry.jedaMenit, kedaluwarsaMenit: cfg.retry.kedaluwarsaMenit });
        if (ku.aksi === "ULANG") {
          const ok = coba(db, `ulang:${tahap}`, () => db.transaction(() => {
            const u = db.prepare("UPDATE pipa_token SET status = ?, percobaan = percobaan + 1, coba_lagi_pada = ?, alasan = ?, klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ? WHERE id = ? AND status = ? AND klaim_id = ?")
              .run(`${tahap}_ANTRE`, ku.cobaLagiPada, `${h.alasan} · ${ku.alasan}`.slice(0, 400), now, b.id, `${tahap}_JALAN`, klaimId);
            if (u.changes !== 1) return false;
            db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, ?, ?, ?, 'ULANG', ?, ?, ?)")
              .run(b.id, tahap, now, h.asOf, `${h.jenisUnknown}: ${h.alasan} · ${ku.alasan}`.slice(0, 400), JSON.stringify({ ...(h.nilai as Record<string, unknown>), percobaan: (b.percobaan ?? 0) + 1, cobaLagiPada: ku.cobaLagiPada }), VERSI_PIPA);
            return true;
          })(), b.chain, b.ca);
          if (ok.ok && ok.nilai) ring.diulang = (ring.diulang ?? 0) + 1; else ring.ditolakKlaim++;
          await yieldLoop(); continue;
        }
        h = ku.aksi === "EXPIRED" ? { ...h, statusPaksa: STATUS_EXPIRED, alasan: `${h.alasan} · ${ku.alasan}`, kartu: undefined } : { ...h, alasan: `${h.alasan} · ${ku.alasan}` };
        if (ku.aksi === "EXPIRED") ring.expired = (ring.expired ?? 0) + 1;
      }
      if (selesaikanTahap(db, b.id, tahap, h, Date.now(), klaimId, tambahan)) {
        const ke = h.statusPaksa ?? statusSesudah(tahap, h.vonis);
        // maju ke tahap berikutnya → hitungan percobaan milik tahap ITU dimulai dari nol
        if (adaKolom && /_ANTRE$/.test(ke)) aman(() => db.prepare("UPDATE pipa_token SET percobaan = 0, coba_lagi_pada = NULL WHERE id = ?").run(b.id), null);
        if (ke === STATUS_PLAN || ke === STATUS_T4_ANTRE) { ring.plan++; ring.siap++; } else if (ke === "TOLAK") ring.tolak++; else if (ke === "UNKNOWN" || ke === "TANPA_RENCANA" || adalahLuarLingkup(ke)) ring.unknown++;
        // Kartu HANYA sesudah hasil DITERIMA (klaim_id cocok). Hasil pemanggil lama yang klaimnya kedaluwarsa tidak berkartu.
        if (h.kartu && aman(() => a.kartu(db, h.kartu!.topik, b.chain, b.ca, h.kartu!.teks, now, h.kartu!.tanpaDedup ? { tanpaDedup: true } : undefined), false)) ring.kartu++;
        for (const k of h.kartuLain ?? []) if (aman(() => a.kartu(db, k.topik, b.chain, b.ca, k.teks, now, k.tanpaDedup ? { tanpaDedup: true } : undefined), false)) ring.kartu++;
        // prioritas kuota scan = token yang SUDAH LOLOS T0 (bukan semua alpha); tidak ditunggu
        if (tahap === "T0" && h.vonis === "LOLOS" && getConfig().pipa.scanTidakMemblokir) aman(() => a.scanLatar?.(db, b.id, b.ca, b.chain), undefined);
      } else {
        ring.ditolakKlaim++;
        logger.debug(`PIPA ${tahap} ${b.ca}: hasil DITOLAK (klaim kedaluwarsa/diambil pihak lain atau galat) — tanpa kartu`);
      }
      await yieldLoop();
    }
  }
  return ring;
}

/**
 * Pemilik 19 Sep: corong hanya `pipa.chains` (solana + robinhood). Baris chain lain yang MASIH mengantre (termasuk PLAN/T4)
 * dipindah ke CHAIN_DITUNDA — disimpan, tidak diproses, tanpa kartu. Entry manual & posisi yang sudah terisi tidak disentuh.
 */
export function tundaChainLain(db: Database.Database, now: number, chains: string[] = getConfig().pipa.chains): number {
  if (!chains.length) return 0;
  return aman(() => db.prepare(`UPDATE pipa_token SET status = '${STATUS_CHAIN_DITUNDA}', alasan = 'chain ditunda pemilik (corong: ' || ? || ') — disimpan, tidak diproses', klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ?
    WHERE asal = 'alpha' AND status IN ('T0_ANTRE', 'T1_ANTRE', 'T2_ANTRE', 'T3_ANTRE', 'T3D_ANTRE', 'PLAN', 'T4_ANTRE') AND chain NOT IN (${chains.map(() => "?").join(",")})`).run(chains.join(", "), now, ...chains).changes, 0);
}

/** Job `pipa` (60 dtk) — didaftarkan lewat `jobAman` di index.ts. */
export async function pipaTick(signal?: AbortSignal): Promise<void> {
  if (!getConfig().pipa.aktif || jalan) return;
  jalan = true;
  try {
    const m = await import("./alphaMasuk.js");
    await m.alphaMasukTick(Date.now(), signal);
    if (signal?.aborted) return;
    const nTunda = tundaChainLain(getDb(), Date.now());
    if (nTunda) logger.debug(`PIPA: ${nTunda} baris chain di luar corong → CHAIN_DITUNDA`);
    const r = await corongTick(Date.now(), signal, getDb(), undefined, { retry: true });
    if (r && (r.t0 || r.t1 || r.t2 || r.t3 || r.t3d || r.dilepas || r.galat.length)) logger.debug(`PIPA corong: T0 ${r.t0} · T1 ${r.t1} · T2 ${r.t2} · T3 ${r.t3} · T3D ${r.t3d ?? 0} (tunggu kuota ${r.menungguDeep ?? 0}) · plan ${r.plan} · tolak ${r.tolak} · unknown ${r.unknown} · klaim dilepas ${r.dilepas} · hasil ditolak ${r.ditolakKlaim} · galat ${r.galat.length}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "pipaTick gagal");
  } finally {
    jalan = false;
  }
}
