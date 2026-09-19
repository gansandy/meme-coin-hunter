// BANDING MEMEBADI vs PIPA (`PIPA-BANDING-1`, 19 Sep 2026).
//
// Perintah pemilik: "juice lee di kita lolos, di badi ga diloloskan… setiap dia ada CA baru coba test di tempat kita,
// tanggapannya bagaimana cek standard dan deep diagnostic.. bandingkan dan pelajari."
//
// ALAT BELAJAR, BUKAN JALUR DAGANG. Modul ini:
//   • TIDAK memasukkan token ke corong (tidak menulis `pipa_token` / `pipa_nilai` / `pipa_alpha`, tidak membuat antre paper),
//   • TIDAK memakai kuota kartu corong (`pipa_kartu`) — kartu ⚖️ dihitung sendiri dari `badi_banding.kartu_pada`,
//   • memakai kuota deep TERPISAH (`pipa.banding.maksDeepPerJam`, `pipa_deep.asal = 'banding'`); cache deep dipakai bersama,
//   • tidak menyentuh mesinBp / eksekutor / jalur live.
// Alur: hook pesan (antre di `badi_banding`, status ANTRE) → tick (klaim ber-id → cek kita T0+T1+deep dengan fungsi murni
// corong → pembanding → simpan → kartu) → label hasil 1 j / 6 j / 24 j → `/banding`.
//
// CATATAN JUJUR: T1 banding menyusun masukan gerbang dari CEK SEGAR (DexScreener/GMGN saat itu), bukan dari
// `token_snapshots` as-of seperti corong — token MEMEBADI sering belum ada di DB kita. Aturan gerbangnya SAMA (`gerbangPipa`).
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { ekstrakCa } from "../util/ca.js";
import { paramBd, rugAsOf } from "../belajar/bd.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import type { DataScan, HasilScan } from "../belajar/scanGrup.js";
import { nilaiBundle } from "../keputusan/bundleSkor.js";
import { hitungSkorRug } from "../keputusan/skorRug.js";
import type { SecurityReport } from "../collectors/types.js";
import { vonisT0, vonisT1 } from "./corong.js";
import { valuasiBerjenjang, type OtoritasMint, type Valuasi } from "./cekStandar.js";
import { gerbangPipa, adalahLuarLingkup, type HasilGerbangPipa } from "./gerbangCepat.js";
import { kunciToken } from "./identitas.js";
import { labelRekomendasi, putusanDeepT1, type DeepTercatat, type HasilDeep } from "./deepAnalysis.js";

// PIPA-BANDING-2 (19 Sep 2026 malam; kritik PM Astra "perbandingan-badi" + probe astra/usulan/banding-probe.mjs):
//   • hasil 24 j: cakupan harga kurang (satu quote, < minTitik, celah panjang, jendela tak terliput sampai akhir) → UNKNOWN /
//     CENSORED, BUKAN DATAR; lilin yang memuat TP dan SL sekaligus → AMBIGUOUS dengan batas optimis/konservatif, bukan fakta.
//   • EMPAT label keputusan: BUY · AMATI (plan bersyarat) · REJECT · UNKNOWN. AMATI ≠ HINDARI. "LOLOS screening" kita = AMATI
//     (lolos saringan ≠ beli sekarang); modul ini tidak pernah menghasilkan BUY untuk sisi kita.
//   • evaluasi BUKAN as-of keluar dari tabel rekap; harga dasar susulan hanya dari titik ≤ waktu pesan.
//   • tampilan "siapa benar" DIHAPUS → hasil deskriptif + cakupan + jumlah TOKEN UNIK (bukan banyaknya evaluasi).
export const VERSI_BANDING = "PIPA-BANDING-2";
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const jamWib = (ms: number): string => new Date(ms + 7 * 3600e3).toISOString().slice(11, 16) + " WIB";
const tglWib = (ms: number): string => { const d = new Date(ms + 7 * 3600e3).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`; };
/** Pembungkus pencocokan pola (satu pintu). */
const cocok = (re: RegExp, t: string): RegExpMatchArray | null => t.match(re);

// ═══════════════════════════ 1. SISI MEREKA — parser murni ═══════════════════════════

export type PeranMereka = "PEMILIK_GRUP" | "BADIDOG" | "TEMON" | "ANGGOTA";
export type VonisMereka = "LAYAK" | "AMATI" | "HINDARI" | "TANPA_VONIS";
export type KategoriAlasan = "LIKUIDITAS" | "HOLDER_KOSONG" | "KONSENTRASI" | "UMUR_PAIR" | "POOL_ANEH" | "QUOTE_TOKEN" | "MOMENTUM" | "SYARAT_PANTAU"
  | "DEV_PABRIK" | "BUNDLER" | "TANPA_KOL" | "METADATA" | "VOLUME" | "OTORITAS" | "FEE_DEV" | "LAIN";
export interface AlasanMereka { teks: string; kategori: KategoriAlasan }
export interface SisiMereka {
  pengirim: string | null; peran: PeranMereka; kanal: string | null; pada: number; msgId: number | null;
  vonis: VonisMereka; vonisTeks: string | null; ticker: string | null;
  angka: { mc: number | null; liq: number | null; holder: number | null; top10Pct: number | null; umurJam: number | null; freshPct: number | null; bundler: number | null; feeDevPct: number | null; skor: number | null; renounced: boolean | null; pajakPct: number | null };
  ambang: { liqMinUsd: number | null; top10MaksPct: number | null; umurMinJam: number | null };
  alasan: AlasanMereka[];
  /** butir yang MEREKA sendiri nyatakan kosong/tak terverifikasi ("Holder 0", "topHolders null", "tidak bisa verifikasi"). */
  dataKosong: string[];
}

/** "35,5k" → 35500 · "200,612" → 200612 · "7.200" → 7200 · "143.0K" → 143000 · "1,1M" → 1.1e6 · "389 ribu" → 389000 */
export function angkaMereka(mentah: string, skala: string | null | undefined): number | null {
  let s = mentah.trim().replace(/\s/g, "").replace(/[.,]+$/, "");
  if (!s) return null;
  const k = (skala ?? "").toLowerCase();
  if (k) s = s.replace(",", ".");
  else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(",", ".");
  const n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return null;
  const kali = k === "k" || k === "rb" || k === "ribu" ? 1e3 : k === "m" || k === "jt" || k === "juta" ? 1e6 : k === "b" ? 1e9 : 1;
  return n * kali;
}
const SKALA = "(k|m|b|rb|ribu|jt|juta)?(?![a-z])";
const ambil = (t: string, re: RegExp): number | null => { const m = cocok(re, t); return m ? angkaMereka(m[1]!, m[2]) : null; };

export function peranMereka(pengirim: string | null, pemilikGrup: string[], peta: Record<string, string>): PeranMereka {
  const p = (pengirim ?? "").toLowerCase();
  if (!p) return "ANGGOTA";
  if (pemilikGrup.some((x) => x.toLowerCase() === p)) return "PEMILIK_GRUP";
  const r = Object.entries(peta).find(([k]) => k.toLowerCase() === p)?.[1];
  if (r === "TEMON" || r === "BADIDOG" || r === "PEMILIK_GRUP") return r;
  if (/^badidog|^tokenscan/.test(p)) return "BADIDOG";
  return "ANGGOTA";
}

// Pola vonis KUAT — yang PALING AWAL muncul menang ("HINDARI / PANTAU DULU" → HINDARI; "LAYAK BELI … deep: WATCH" → LAYAK).
const POLA_VONIS: Array<{ re: RegExp; v: VonisMereka }> = [
  { re: /tidak\s+layak|jangan\s+(?:entry|entri|masuk|beli)|hindari|\bavoid\b|\bskip\b|spam_factory|weak_structure|pola\s+rug|\bREJECT\b|bukan\s+(?:setup\s+)?entry/i, v: "HINDARI" },
  { re: /layak\s+(?:beli|entri|entry)|\bgas\b|buy_now|✅\s*LOLOS/i, v: "LAYAK" },
  { re: /amati|hati-hati|pantau|pantul|\btunggu\b|\bwait(?:ing)?\b|wait_[a-z_]+|\bmonitor\b|\bwatch\b|risk_flags|jangan\s+kejar/i, v: "AMATI" },
];
function klasifikasiVonis(t: string): { v: VonisMereka; teks: string } | null {
  let terbaik: { v: VonisMereka; i: number; teks: string } | null = null;
  for (const p of POLA_VONIS) { const m = cocok(p.re, t); if (m && (terbaik === null || (m.index ?? 0) < terbaik.i)) terbaik = { v: p.v, i: m.index ?? 0, teks: m[0] }; }
  return terbaik ? { v: terbaik.v, teks: terbaik.teks } : null;
}

const KATEGORI: Array<{ k: KategoriAlasan; re: RegExp }> = [
  { k: "HOLDER_KOSONG", re: /holder\s*:?\s*0\b(?![.,]\d)|topholders|tidak\s+bisa\s+verifikasi|tidak\s+transparan|distribusi\s+holder\s+(?:belum|tidak)/i },
  { k: "SYARAT_PANTAU", re: /≥|>=|konsolidasi|breakout|retest|reclaim|syarat|baru\s+layak/i },
  { k: "POOL_ANEH", re: /pool\s+(?:kedua|aneh|sol\s+likuiditas)|pctreserve|meteora|manipulasi\s+cadangan|pool\b.*\$\s?\d{1,3}(?:[.,]\d+)?\b(?!\s*[km])/i },
  { k: "QUOTE_TOKEN", re: /quote\s+token/i },
  { k: "LIKUIDITAS", re: /likuiditas|liquidity|\bliq\b/i },
  { k: "UMUR_PAIR", re: /\bumur\b|berusia|\busia\b|token\s+baru/i },
  { k: "DEV_PABRIK", re: /token\s+dibuat|\bdev\b.*\btoken\b|pabrik|spam_factory/i },
  { k: "BUNDLER", re: /bundl|sniper|zero-cost/i },
  { k: "KONSENTRASI", re: /top[-\s]?10|top1\b|konsentrasi|single\s+holder/i },
  { k: "TANPA_KOL", re: /sinyal\s+kol|smart\s*money|smart_degen/i },
  { k: "METADATA", re: /metadata/i },
  { k: "OTORITAS", re: /mint|freeze|renounce/i },
  { k: "FEE_DEV", re: /fee\s+dev|total\s+fees/i },
  { k: "MOMENTUM", re: /momentum|melambat|volatil|koreksi|turun\s+\d|jatuh|naik\s+\d|parabol|pullback|-\d+\s*%/i },
  { k: "VOLUME", re: /volume|\bvol\b/i },
];
export const kategoriAlasan = (t: string): KategoriAlasan => KATEGORI.find((x) => x.re.test(t))?.k ?? "LAIN";

const RE_KOSONG: Array<{ re: RegExp; label: string }> = [
  { re: /holders?\s*:?\s*0\b(?![.,]\d)/i, label: "Holder 0" },
  { re: /topholders?\s*(?:null|kosong)/i, label: "topHolders kosong/null" },
  { re: /\bnull\b/i, label: "null" },
  { re: /tidak\s+bisa\s+verifikasi/i, label: "tidak bisa verifikasi" },
  { re: /holder\s+tidak\s+transparan|—\s*tidak\s+transparan/i, label: "holder tidak transparan" },
  { re: /data\s+pasar\s+tidak\s+terbaca|belum\s+memiliki\s+data\s+pasar|tidak\s+ada\s+likuiditas\s+terdeteksi/i, label: "data pasar tidak terbaca" },
  { re: /data\s+holder[^.\n]{0,40}(?:belum|tidak)\s+tersedia|holder\s+data\s+unavailable/i, label: "data holder tidak tersedia" },
  { re: /audit\s+belum\s+penuh|error\s+rpc/i, label: "audit belum penuh (error RPC)" },
];

/** Potongan teks yang membahas CA ini (pesan multi-CA seperti X-SHILL RADAR dipecah per blok kosong). */
export function segmenUntukCa(teks: string, ca: string | null): string {
  if (!ca) return teks;
  const semua = ekstrakCa(teks);
  if (semua.length <= 1) return teks;
  const blok = teks.split(/\n\s*\n/);
  return blok.find((b) => b.includes(ca)) ?? teks;
}

export interface OpsiUrai { pengirim: string | null; kanal: string | null; pada: number; msgId?: number | null; ca?: string | null; pemilikGrup?: string[]; peran?: Record<string, string> }
/** MURNI. Teks pesan MEMEBADI → sisi mereka. */
export function uraiSisiMereka(teksPenuh: string, o: OpsiUrai): SisiMereka {
  const t = segmenUntukCa(teksPenuh, o.ca ?? null);
  const barisVonis = cocok(/(?:verdict|vonis|kesimpulan|bottom\s+line)[^:\n]{0,16}:\s*([^\n]+)/i, t)?.[1] ?? null;
  const kepala = t.split("\n").slice(0, 3).join("\n");
  // urutan kewenangan: baris "Verdict:" → tiga baris kepala → seluruh segmen
  const kv = (barisVonis ? klasifikasiVonis(barisVonis) : null) ?? klasifikasiVonis(kepala) ?? klasifikasiVonis(t);
  let vonis: VonisMereka = kv?.v ?? "TANPA_VONIS";
  // bersyarat ("kalau reclaim … baru layak; kalau gak bisa SKIP") = belum vonis final → AMATI
  if (vonis !== "TANPA_VONIS" && /\b(?:kalau|jika|bila)\b/i.test(t) && POLA_VONIS[0]!.re.test(t) && /layak|\bgas\b/i.test(t)) vonis = "AMATI";
  const tick = cocok(/\$([A-Za-z][A-Za-z0-9_]{1,14})\b/, t)?.[1] ?? cocok(/(?:ALPHA|FORENSIK|K-LINE|Token:)\s*[—:-]?\s*\$?([A-Za-z][A-Za-z0-9_]{1,14})\b/, t)?.[1] ?? cocok(/^\s*([A-Za-z][A-Za-z0-9_]{1,14})\s*(?:\(|—|-{1,2}\s|:)/, t)?.[1] ?? null;

  const umurM = cocok(/(?:umur|berusia|usia)[^\d\n≥>]{0,14}~?\s*(\d+(?:[.,]\d+)?)\s*(menit|mnt|jam|j|hari|hr|m|h|d)\b/i, t);
  const umurJam = umurM ? (() => { const n = Number.parseFloat(umurM[1]!.replace(",", ".")); const u = umurM[2]!.toLowerCase(); return u === "menit" || u === "mnt" || u === "m" ? n / 60 : u === "hari" || u === "hr" || u === "d" ? n * 24 : n; })() : null;
  const persen = (re: RegExp): number | null => { const m = cocok(re, t); return m ? Number.parseFloat(m[1]!.replace(",", ".")) : null; };
  const renounced = /mint\/freeze\s*(?:nonaktif|renounced)|✅\s*mint\/freeze/i.test(t) ? true : /mint\s*(?:authority)?\s*(?:masih\s+)?aktif/i.test(t) ? false : null;
  const angka = {
    mc: ambil(t, new RegExp(`\\b(?:mc|mcap|market\\s?cap)\\b[^\\d$\\n]{0,14}\\$?\\s*(\\d[\\d.,]*)\\s*${SKALA}`, "i")),
    liq: ambil(t, new RegExp(`\\b(?:likuiditas|liquidity|liq)\\b[^\\d$\\n≥>]{0,24}\\$\\s*(\\d[\\d.,]*)\\s*${SKALA}`, "i")),
    holder: ambil(t, /holders?\s*[:=]?\s*(\d[\d.,]*)()/i) ?? ambil(t, /(\d[\d.,]*)()\s+holder\b/i),
    top10Pct: persen(/top[-\s]?10[^\d\n%<≤]{0,20}(\d+(?:[.,]\d+)?)\s*%/i),
    umurJam,
    freshPct: persen(/fresh(?:48h)?\s*[=:]?\s*(\d+(?:[.,]\d+)?)\s*%/i),
    bundler: ambil(t, /bundler\s*(?:traders)?\s*[:=]?\s*(\d+)()/i),
    feeDevPct: persen(/fee\s+dev[^=\n]*=\s*(\d+(?:[.,]\d+)?)\s*%/i),
    skor: persen(/skor\s*(\d+(?:[.,]\d+)?)\s*(?:\/\s*100|%)/i) ?? persen(/insider\s*(\d+)\s*\/\s*100/i),
    renounced,
    pajakPct: persen(/\btax\s*(\d+(?:[.,]\d+)?)\s*%/i),
  };
  const ambang = {
    liqMinUsd: ambil(t, new RegExp(`(?:di\\s*bawah|below|di\\s*atas|ambang(?:\\s+aman)?|threshold)\\s*(?:ambang\\s+aman\\s*)?\\$\\s*(\\d[\\d.,]*)\\s*${SKALA}`, "i"))
      ?? ambil(t, new RegExp(`\\$\\s*(\\d[\\d.,]*)\\s*${SKALA}\\s*(?:threshold|aman)`, "i")),
    top10MaksPct: persen(/top[-\s]?10\s*(?:<|≤|di\s*bawah)\s*(\d+(?:[.,]\d+)?)\s*%/i),
    umurMinJam: (() => { const m = cocok(/(?:usia|umur)\s*(?:≥|>=|minimal|min\.?)\s*(\d+)\s*(jam|hari)/i, t); return m ? Number(m[1]) * (m[2]!.toLowerCase() === "hari" ? 24 : 1) : null; })(),
  };
  // ALASAN: butir "- …" / "▪️" / baris ber-⚠️🚨❌ + kalimat sesudah "Verdict:" (dipecah koma)
  const alasanTeks: string[] = [];
  for (const b of t.split("\n")) {
    const s = b.trim();
    if (/^(?:[-•]|▪️|⚠️|🚨|❌)/u.test(s) && s.length > 6) alasanTeks.push(s.replace(/^(?:[-•]|▪️)\s*/u, ""));
  }
  if (barisVonis) { const ekor = barisVonis.split(/[.·]/).slice(1).join(".").trim(); for (const p of ekor.split(/,|;/)) if (p.trim().length > 4) alasanTeks.push(p.trim()); }
  if (alasanTeks.length === 0) for (const k of t.split(/(?<=[.!?])\s+/)) if (k.length > 12 && k.length < 220 && kategoriAlasan(k) !== "LAIN") alasanTeks.push(k.trim());
  const alasan = alasanTeks.slice(0, 14).map((x) => ({ teks: x.slice(0, 200), kategori: kategoriAlasan(x) }));
  const dataKosong = RE_KOSONG.filter((x) => x.re.test(t)).map((x) => x.label);
  if (angka.holder === 0 && !dataKosong.includes("Holder 0")) dataKosong.push("Holder 0");
  return { pengirim: o.pengirim, peran: peranMereka(o.pengirim, o.pemilikGrup ?? [], o.peran ?? {}), kanal: o.kanal, pada: o.pada, msgId: o.msgId ?? null,
    vonis, vonisTeks: barisVonis?.slice(0, 120) ?? kv?.teks ?? null, ticker: tick, angka, ambang, alasan, dataKosong };
}

// ═══════════════════════════ 2. SISI KITA — cek standar + gerbang + deep (tanpa corong) ═══════════════════════════

export type VonisKita = "LOLOS" | "TOLAK" | "UNKNOWN";
export interface SisiKita {
  asOf: number; bukanAsOf: boolean; ticker: string | null; harga: number | null;
  t0: { vonis: VonisKita; alasan: string }; t1: { vonis: VonisKita; alasan: string; ringkasGerbang: string | null; luarLingkup: boolean };
  deep: { dijalankan: boolean; dariCache: boolean; sebabKosong: string | null; rekomendasi: string | null; risikoInsider: number | null; cakupanPct: number | null; tolak: string | null; tanda: string };
  vonis: VonisKita; penolak: string[];
  angka: { mc: number | null; jenisMc: string | null; liq: number | null; holder: number | null; top10Pct: number | null; umurJam: number | null; pairDibuat: number | null; freshPct: number | null; bundlePct: number | null; mintAktif: boolean | null; freezeAktif: boolean | null; pajakPct: number | null; sumberHarga: string | null };
  ambang: { liqHardUsd: number; liqSoftUsd: number; top10WarnPct: number; mcMinUsd: number; mcMaksUsd: number };
  cekAda: boolean;
}

export interface AlatBanding {
  /** `sec` + `segar` (info GMGN segar) = bahan skor rug SEGAR untuk token yang belum punya `skor_rug` as-of di DB kita. */
  cekPenuh(ca: string, chain: string): Promise<{ cek: ObjekCek | null; ds: { marketCap: number | null; fdv: number | null } | null; gmgnMcap: number | null;
    sec?: Partial<SecurityReport> | null; segar?: { top10Pct?: number | null; bundleRatio?: number | null; devHoldRatio?: number | null; liquidity?: number | null; mcap?: number | null } | null } | null>;
  otoritasMint?(ca: string): Promise<OtoritasMint | null>;
  scan?(ca: string, chain: string): Promise<HasilScan | null>;
  deep?(db: Database.Database, chain: string, ca: string, now: number, signal?: AbortSignal): Promise<DeepTercatat>;
  /** lilin cadangan untuk label hasil: ts dalam MILIDETIK. */
  lilin?(chain: string, ca: string): Promise<Array<{ ts: number; high: number; low: number }>>;
  kartu(teks: string): void;
}

export async function alatBandingBaku(): Promise<AlatBanding> {
  const c = await (await import("./corong.js")).alatBaku();
  return {
    cekPenuh: async (ca, chain) => {
      const m = await import("../belajar/cekToken.js"); const s = await m.ambilSumberCek(ca, chain as never);
      return { cek: s ? m.susunObjekCek(s) : null, ds: s?.pair ? { marketCap: s.pair.marketCap ?? null, fdv: s.pair.fdv ?? null } : null, gmgnMcap: s?.info?.mcap ?? null, sec: s?.sec ?? null,
        segar: s?.info ? { top10Pct: s.info.top10Pct, bundleRatio: s.info.bundleRatio, devHoldRatio: s.info.devHoldRatio, liquidity: s.info.liquidity, mcap: s.info.mcap } : null };
    },
    otoritasMint: (ca) => c.otoritasMint!(ca),
    scan: (ca, chain) => c.scan(ca, chain),   // scanTidakMemblokir: hanya membaca scan yang SUDAH ada (DB) — banding tidak meminta scan baru
    deep: async (db, chain, ca, now, signal) => (await import("./deepAnalysis.js")).deepUntukToken(db, chain, ca, now, signal, undefined, {}, { asal: "banding", maksPerJam: getConfig().pipa.banding.maksDeepPerJam }),
    lilin: async (chain, ca) => { const g = await import("../collectors/gmgnOpen.js"); const l = await g.fetchKlineOpen(chain as never, ca, "15m", 120).catch(() => []); return l.map((x) => ({ ts: x.ts * 1000, high: x.high, low: x.low })); },
    kartu: (teks) => { void import("../events.js").then((e) => e.notifyPipa("forensik", teks)).catch(() => undefined); },
  };
}

const tiga = (...v: Array<boolean | null | undefined>): boolean | null => (v.some((x) => x === true) ? true : v.some((x) => x === false) ? false : null);

/** Cek KITA untuk satu CA. Hanya MEMBACA DB (rug as-of, scan tersimpan) + menulis cache `pipa_deep` (lewat deepUntukToken). */
export async function cekKita(db: Database.Database, chain: string, ca: string, now: number, a: AlatBanding, o: { bukanAsOf?: boolean; tanpaDeep?: boolean; signal?: AbortSignal } = {}): Promise<SisiKita> {
  const penuh = await a.cekPenuh(ca, chain).catch(() => null);
  const cek = penuh?.cek ?? null;
  const scan = a.scan ? await a.scan(ca, chain).catch(() => null) : null;
  const data: DataScan | null = scan && !scan.gagal ? scan.data : null;
  const k = cek?.keamanan ?? null;
  let otoritas: OtoritasMint | null = null;
  if (chain === "solana" && a.otoritasMint && (!k?.adaData || (k.mintAuthority ?? null) === null || (k.freezeAuthority ?? null) === null || (k.pajakJualPct ?? null) === null || (cek?.pasar.mc ?? null) === null)) otoritas = await a.otoritasMint(ca).catch(() => null);
  const asOf = cek?.pada ?? now;
  const valuasi: Valuasi | null = valuasiBerjenjang({ dsMarketCap: penuh?.ds?.marketCap ?? null, dsFdv: penuh?.ds?.fdv ?? null, gmgnMcap: penuh?.gmgnMcap ?? null, harga: cek?.pasar.harga ?? null, pasokanTotal: otoritas?.pasokanTotal ?? null, sumberPasokan: otoritas?.pasokanTotal ? "RPC akun mint" : null, asOf });
  const v0 = vonisT0(cek, data, chain, { valuasi, otoritas });

  const ot = otoritas?.ok ? otoritas : null;
  const mint = tiga(k?.mintAuthority, data?.mintAktif, ot?.authorityMint); const freeze = tiga(k?.freezeAuthority, data?.freezeAktif, ot?.authorityFreeze);
  const mc = valuasi?.nilai ?? cek?.pasar.mc ?? null;
  const tokenId = cek?.tokenId ?? null;
  const scam = cek?.distribusi.txIn?.scam ?? null;
  // Skor rug: as-of DB (sama dengan corong) → bila token belum kita pantau: dihitung SEGAR dari laporan keamanan + info GMGN cek ini.
  const gmgnDb = tokenId !== null ? aman(() => JSON.parse((db.prepare("SELECT gmgn_json g FROM tokens WHERE id = ?").get(tokenId) as { g: string | null } | undefined)?.g ?? "null") as Record<string, unknown> | null, null) : null;
  const rug = (tokenId !== null ? rugAsOf(db, tokenId, now) : null)
    ?? (cek && (penuh?.sec || penuh?.segar || gmgnDb) ? aman(() => hitungSkorRug({ chain, security: penuh?.sec ?? null, gmgn: gmgnDb, liquidityUsd: cek.pasar.liq, mcapUsd: mc, vol24hUsd: cek.pasar.vol24, scam, segar: penuh?.segar ?? null }), null) : null);
  let gerbang: HasilGerbangPipa | null = null;
  if (cek && cek.pasar.harga !== null) {
    gerbang = aman(() => gerbangPipa({ chain, mcapUsd: mc, liqUsd: cek.pasar.liq, vol24Usd: cek.pasar.vol24, holder: cek.distribusi.holderCount, swapPerJam: null, top10Pct: cek.distribusi.top10Pct,
      rug, mintAuthority: mint, freezeAuthority: freeze }, paramBd()), null);
  }
  const bundle = aman(() => nilaiBundle({ bundlePct: cek?.distribusi.bundlePct ?? data?.bundlePct ?? null, struktural: false, launchpad: null, peluncurHitam: false, bukti: { honeypot: k?.honeypot === true, scamTransferIn: scam !== null } }), null);
  const v1 = vonisT1({ gerbang, rug: rug ? { ...rug, ringkas: "ringkas" in rug && typeof rug.ringkas === "string" ? rug.ringkas : rug.komponen.map((x) => x.ciri).join(", ") } : null, bundle, distribusi: null, scam, scamTerukur: !!cek?.distribusi.txIn });
  const luar = !!gerbang && adalahLuarLingkup(gerbang.vonis);

  let deepT: DeepTercatat | null = null;
  if (!o.tanpaDeep && a.deep && chain === "solana" && v0.vonis !== "TOLAK" && cek) deepT = await a.deep(db, chain, ca, now, o.signal).catch(() => null);
  const hd: HasilDeep | null = deepT?.hasil ?? null;
  const pd = putusanDeepT1(hd, deepT?.sebabKosong ?? "tidak dijalankan");

  const penolak: string[] = [];
  if (v0.vonis === "TOLAK") penolak.push(`T0: ${v0.alasan}`);
  if (v1.vonis === "TOLAK") penolak.push(`T1: ${v1.alasan}`);
  if (pd.tolak) penolak.push(pd.tolak);
  const vonis: VonisKita = penolak.length ? "TOLAK" : v0.vonis === "LOLOS" && v1.vonis === "LOLOS" ? "LOLOS" : "UNKNOWN";
  const freshDeep = hd?.komponen.find((x) => /fresh/i.test(x.kunci))?.nilai ?? null;
  const p = paramBd();
  return {
    asOf, bukanAsOf: !!o.bukanAsOf, ticker: cek?.simbol && cek.simbol !== "?" ? cek.simbol : null, harga: cek?.pasar.harga ?? null,
    t0: { vonis: v0.vonis, alasan: v0.alasan }, t1: { vonis: v1.vonis, alasan: v1.alasan, ringkasGerbang: gerbang?.ringkas ?? null, luarLingkup: luar },
    deep: { dijalankan: !!deepT && !!hd, dariCache: !!deepT?.dariCache, sebabKosong: hd ? null : deepT?.sebabKosong ?? "tidak dijalankan", rekomendasi: hd?.rekomendasi ?? null, risikoInsider: hd?.risikoInsider ?? null, cakupanPct: hd?.cakupanPct ?? null, tolak: pd.tolak, tanda: pd.tanda },
    vonis, penolak,
    angka: { mc, jenisMc: valuasi?.jenis ?? null, liq: cek?.pasar.liq ?? null, holder: cek?.distribusi.holderCount ?? null, top10Pct: cek?.distribusi.top10Pct ?? null, umurJam: cek?.pasar.umurMenit != null ? cek.pasar.umurMenit / 60 : null, pairDibuat: cek?.pasar.pairCreatedAt ?? null,
      freshPct: cek?.distribusi.freshPct ?? freshDeep, bundlePct: cek?.distribusi.bundlePct ?? null, mintAktif: mint, freezeAktif: freeze, pajakPct: k?.pajakJualPct ?? ot?.pajakPct ?? null, sumberHarga: cek?.pasar.sumberHarga ?? null },
    ambang: { liqHardUsd: p.liqHardUsd, liqSoftUsd: p.liqSoftUsd, top10WarnPct: p.top10WarnPct, mcMinUsd: p.mcapMinUsd, mcMaksUsd: p.mcapMaksUsd },
    cekAda: !!cek,
  };
}

// ═══════════════════════════ 3. PEMBANDING — murni ═══════════════════════════

export type JenisBeda = "DATA_MEREKA_KOSONG" | "DATA_KITA_KOSONG" | "AMBANG_BEDA" | "FAKTA_BEDA" | "CEK_MEREKA_TAK_KITA_PUNYA" | "CEK_KITA_TAK_MEREKA_PUNYA" | "SEPAKAT" | "MEREKA_TANPA_VONIS";
export interface Beda { jenis: JenisBeda; detail: string }
export interface BarisField { nama: string; mereka: string; kita: string; beda: boolean }
export interface HasilBanding { utama: JenisBeda; detailUtama: string; semua: Beda[]; field: BarisField[]; vonisBeda: boolean | null; cekMerekaTakKitaPunya: KategoriAlasan[] }

export const TOLERANSI = { relPct: 25, top10Poin: 5, umurRasio: 2, umurJamMin: 2 } as const;
/** Cek yang MEREKA sebut dan pipa KITA tidak punya padanannya (T0/T1/deep). */
const TAK_KITA_PUNYA: KategoriAlasan[] = ["POOL_ANEH", "QUOTE_TOKEN", "MOMENTUM", "SYARAT_PANTAU", "UMUR_PAIR", "TANPA_KOL", "METADATA", "VOLUME"];
const URUTAN: JenisBeda[] = ["DATA_MEREKA_KOSONG", "DATA_KITA_KOSONG", "FAKTA_BEDA", "AMBANG_BEDA", "CEK_MEREKA_TAK_KITA_PUNYA", "CEK_KITA_TAK_MEREKA_PUNYA"];

const usd = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
const pc = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${n.toFixed(1)} %`);
const jm = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n < 1 ? `${Math.round(n * 60)} mnt` : n < 72 ? `${n.toFixed(1)} j` : `${(n / 24).toFixed(1)} hr`);
const rel = (a: number, b: number): number => (Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-9)) * 100;

export type LabelKeputusan = "BUY" | "AMATI" | "REJECT" | "UNKNOWN";
/** MURNI. Sisi mereka → empat label. AMATI (tunggu entry di support / plan bersyarat) TIDAK digabung dengan HINDARI. */
export const labelMereka = (v: VonisMereka): LabelKeputusan => (v === "LAYAK" ? "BUY" : v === "AMATI" ? "AMATI" : v === "HINDARI" ? "REJECT" : "UNKNOWN");
/** MURNI. Sisi kita: LOLOS = lolos SARINGAN (T0+T1+deep) → AMATI/plan bersyarat, BUKAN BUY (entry butuh Runner Detection + plan + trigger). */
export const labelKita = (v: VonisKita): LabelKeputusan => (v === "LOLOS" ? "AMATI" : v === "TOLAK" ? "REJECT" : "UNKNOWN");
/**
 * Apakah dua keputusan BERTENTANGAN: satu pihak REJECT, pihak lain tidak (BUY/AMATI). BUY vs AMATI = sama-sama tidak menolak
 * (beda tingkat, bukan pertentangan). null = salah satu UNKNOWN / tanpa vonis.
 */
export function vonisBerbeda(m: VonisMereka, k: VonisKita): boolean | null {
  const a = labelMereka(m), b = labelKita(k);
  if (a === "UNKNOWN" || b === "UNKNOWN") return null;
  return (a === "REJECT") !== (b === "REJECT");
}

export function bandingkan(m: SisiMereka, k: SisiKita): HasilBanding {
  const semua: Beda[] = [];
  const siapa = `${m.peran} ${jamWib(m.pada)}`; const kita = `kita as-of ${jamWib(k.asOf)}${k.bukanAsOf ? " (BUKAN as-of pesan)" : ""}`;
  // ── data kosong
  const kitaPunyaHolder = k.angka.holder !== null || k.angka.top10Pct !== null;
  if (m.dataKosong.length && kitaPunyaHolder) semua.push({ jenis: "DATA_MEREKA_KOSONG", detail: `mereka: ${m.dataKosong.join(", ")} — ${kita}: holder ${k.angka.holder ?? "—"}, top-10 ${pc(k.angka.top10Pct)}` });
  else if (m.dataKosong.length && k.cekAda) semua.push({ jenis: "DATA_MEREKA_KOSONG", detail: `mereka: ${m.dataKosong.join(", ")} (data holder kita juga kosong)` });
  if (!k.cekAda) semua.push({ jenis: "DATA_KITA_KOSONG", detail: "cek kita gagal — semua sumber kosong (DexScreener/GMGN)" });
  else {
    const hilang = [m.angka.holder !== null && m.angka.holder > 0 && k.angka.holder === null ? "holder" : null, m.angka.top10Pct !== null && k.angka.top10Pct === null ? "top-10" : null, m.angka.liq !== null && k.angka.liq === null ? "likuiditas" : null].filter((x): x is string => !!x);
    if (hilang.length) semua.push({ jenis: "DATA_KITA_KOSONG", detail: `mereka mengukur ${hilang.join(", ")}; kita tidak` });
    else if (k.vonis === "UNKNOWN" && !k.t1.luarLingkup && /tidak terukur|CAKUPAN|GALAT/i.test(`${k.t0.alasan} ${k.t1.alasan}`)) semua.push({ jenis: "DATA_KITA_KOSONG", detail: `vonis kita UNKNOWN karena cakupan: ${(k.t0.vonis === "UNKNOWN" ? k.t0.alasan : k.t1.alasan).slice(0, 140)}` });
  }
  // ── fakta beda (angka yang sama-sama terukur)
  const fakta: string[] = [];
  const cekRel = (nama: string, a: number | null, b: number | null): boolean => { if (a === null || b === null || !(a > 0) || !(b > 0)) return false; const beda = rel(a, b) > TOLERANSI.relPct; if (beda) fakta.push(`${nama} ${usd(a)} vs ${usd(b)}`); return beda; };
  const bMc = cekRel("MC", m.angka.mc, k.angka.mc); const bLiq = cekRel("liq", m.angka.liq, k.angka.liq);
  const bHolder = m.angka.holder !== null && m.angka.holder > 0 && k.angka.holder !== null && rel(m.angka.holder, k.angka.holder) > TOLERANSI.relPct;
  if (bHolder) fakta.push(`holder ${m.angka.holder} vs ${k.angka.holder}`);
  const bTop = m.angka.top10Pct !== null && k.angka.top10Pct !== null && Math.abs(m.angka.top10Pct - k.angka.top10Pct) > TOLERANSI.top10Poin;
  if (bTop) fakta.push(`top-10 ${pc(m.angka.top10Pct)} vs ${pc(k.angka.top10Pct)}`);
  const bUmur = m.angka.umurJam !== null && k.angka.umurJam !== null && Math.abs(m.angka.umurJam - k.angka.umurJam) > TOLERANSI.umurJamMin && Math.max(m.angka.umurJam, k.angka.umurJam) / Math.max(Math.min(m.angka.umurJam, k.angka.umurJam), 0.01) > TOLERANSI.umurRasio;
  if (bUmur) fakta.push(`umur pool ${jm(m.angka.umurJam)} vs ${jm(k.angka.umurJam)}${k.angka.pairDibuat ? ` (pairCreatedAt ${tglWib(k.angka.pairDibuat)} WIB)` : ""}`);
  if (fakta.length) semua.push({ jenis: "FAKTA_BEDA", detail: `${fakta.join(" · ")} — mereka: ${siapa}; ${kita}, sumber ${k.angka.sumberHarga ?? "?"}` });
  // ── ambang beda
  const amb: string[] = [];
  if (m.ambang.liqMinUsd !== null && m.ambang.liqMinUsd !== k.ambang.liqSoftUsd) amb.push(`likuiditas: ambang mereka ${usd(m.ambang.liqMinUsd)} vs kita keras ${usd(k.ambang.liqHardUsd)} / lunak ${usd(k.ambang.liqSoftUsd)} (nilai ${usd(k.angka.liq ?? m.angka.liq)})`);
  if (m.ambang.top10MaksPct !== null && m.ambang.top10MaksPct !== k.ambang.top10WarnPct) amb.push(`top-10: ambang mereka < ${m.ambang.top10MaksPct} % vs kita WARN > ${k.ambang.top10WarnPct} %`);
  if (amb.length) semua.push({ jenis: "AMBANG_BEDA", detail: amb.join(" · ") });
  // ── cek yang hanya dimiliki satu pihak
  const katMereka = [...new Set(m.alasan.map((x) => x.kategori).filter((x) => TAK_KITA_PUNYA.includes(x)))];
  if (m.ambang.umurMinJam !== null && !katMereka.includes("SYARAT_PANTAU")) katMereka.push("SYARAT_PANTAU");
  if (katMereka.length) semua.push({ jenis: "CEK_MEREKA_TAK_KITA_PUNYA", detail: katMereka.map((kat) => `${kat}: ${(m.alasan.find((x) => x.kategori === kat)?.teks ?? `usia ≥ ${m.ambang.umurMinJam} jam`).slice(0, 90)}`).join(" · ") });
  const teksMereka = m.alasan.map((x) => x.teks).join(" ").toLowerCase();
  const hanyaKita = k.penolak.filter((p) => !(/churn|vol24\/mc/i.test(p) && /churn|volume/.test(teksMereka)) && !(/rug/i.test(p) && /rugcheck/.test(teksMereka)) && !(/bundle/i.test(p) && /bundl/.test(teksMereka)) && !(/likuiditas|liq/i.test(p) && /likuiditas|liq/.test(teksMereka)) && !(/top10|top-10/i.test(p) && /top[-\s]?10/.test(teksMereka)));
  if (hanyaKita.length && m.vonis !== "HINDARI") semua.push({ jenis: "CEK_KITA_TAK_MEREKA_PUNYA", detail: hanyaKita.map((x) => x.slice(0, 120)).join(" · ") });
  if (k.deep.dijalankan && m.peran !== "BADIDOG" && !semua.some((x) => x.jenis === "CEK_KITA_TAK_MEREKA_PUNYA")) semua.push({ jenis: "CEK_KITA_TAK_MEREKA_PUNYA", detail: `deep on-chain kita (${labelRekomendasi(k.deep.rekomendasi)}, risiko insider ${k.deep.risikoInsider}/100) — pesan mereka tanpa forensik holder` });

  const vb = vonisBerbeda(m.vonis, k.vonis);
  let utama: Beda;
  if (m.vonis === "TANPA_VONIS") utama = { jenis: "MEREKA_TANPA_VONIS", detail: "pesan mereka tidak memuat vonis — hanya angka yang disandingkan" };
  else if (vb === false) utama = { jenis: "SEPAKAT", detail: `keduanya ${k.vonis === "LOLOS" ? "tidak menolak" : "menolak"} (mereka ${m.vonis} → ${labelMereka(m.vonis)}, kita ${k.vonis} → ${labelKita(k.vonis)}${labelMereka(m.vonis) !== labelKita(k.vonis) ? "; beda TINGKAT, bukan pertentangan" : ""})` };
  else utama = URUTAN.map((j) => semua.find((x) => x.jenis === j)).find((x): x is Beda => !!x) ?? { jenis: "AMBANG_BEDA", detail: "vonis berbeda tanpa beda data/fakta yang terdeteksi — beda ada di aturan kelulusan (ambang) masing-masing" };

  const f = (nama: string, a: string, b: string, beda = false): BarisField => ({ nama, mereka: a, kita: b, beda });
  const field: BarisField[] = [
    f("MC", usd(m.angka.mc), `${usd(k.angka.mc)}${k.angka.jenisMc && k.angka.jenisMc !== "mc_sirkulasi" ? " (FDV)" : ""}`, bMc), f("liq", usd(m.angka.liq), usd(k.angka.liq), bLiq),
    f("holder", m.angka.holder === null ? "—" : m.angka.holder === 0 ? "0 (KOSONG)" : String(m.angka.holder), k.angka.holder === null ? "—" : String(k.angka.holder), bHolder || (m.angka.holder === 0 && (k.angka.holder ?? 0) > 0)),
    f("top-10", pc(m.angka.top10Pct), pc(k.angka.top10Pct), bTop), f("umur pool", jm(m.angka.umurJam), jm(k.angka.umurJam), bUmur),
    f("fresh", pc(m.angka.freshPct), pc(k.angka.freshPct)), f("bundle", m.angka.bundler === null ? "—" : `${m.angka.bundler} bundler`, pc(k.angka.bundlePct)),
    f("mint/freeze", m.angka.renounced === null ? "—" : m.angka.renounced ? "nonaktif" : "AKTIF", k.angka.mintAktif === null && k.angka.freezeAktif === null ? "—" : k.angka.mintAktif || k.angka.freezeAktif ? "AKTIF" : "nonaktif"),
    f("pajak", pc(m.angka.pajakPct), pc(k.angka.pajakPct)),
  ];
  return { utama: utama.jenis, detailUtama: utama.detail, semua, field, vonisBeda: vb, cekMerekaTakKitaPunya: katMereka };
}

// ═══════════════════════════ 4. HASIL — label 1 j / 6 j / 24 j & definisi "benar" ═══════════════════════════

export interface Titik { ts: number; hi: number; lo: number }
/** UNKNOWN = cakupan tak cukup untuk label apa pun · CENSORED = jendela terpotong/bercelah sebelum ada kejadian pasti · AMBIGUOUS = TP & SL dalam satu lilin. */
export type Hasil24 = "NAIK_1_5X" | "TURUN_50" | "DATAR" | "TENGAH" | "UNKNOWN" | "CENSORED" | "AMBIGUOUS";
export const HASIL24_PASTI: readonly Hasil24[] = ["NAIK_1_5X", "TURUN_50", "DATAR", "TENGAH"];
/** TITIK AWAL (dibekukan PIPA-BANDING-2): ≥ 6 titik, celah antar-titik (termasuk awal & akhir jendela) ≤ 180 menit. */
export const OPSI_HASIL24 = { minTitik: 6, celahMaksMenit: 180, tp: 1.5, sl: 0.5, datarMaks: 1.2, jam: 24 } as const;
export interface CakupanHasil24 { nTitik: number; celahMaksMenit: number | null; terliputJam: number; porsiTerliput: number; maks: number | null; min: number | null }
export interface RincianHasil24 { label: Hasil24; cakupan: CakupanHasil24; batas: { optimis: Hasil24; konservatif: Hasil24 } | null; alasan: string }

/** MURNI. Kelipatan maks & min dari `dasar` dalam (pada, pada + jam]. null = tidak ada titik harga. */
export function labelKali(titik: Titik[], dasar: number | null, pada: number, jam: number): { maks: number; min: number } | null {
  if (dasar === null || !(dasar > 0)) return null;
  const t = titik.filter((x) => x.ts > pada && x.ts <= pada + jam * 3600e3 && x.hi > 0 && x.lo > 0);
  if (!t.length) return null;
  return { maks: Math.max(...t.map((x) => x.hi)) / dasar, min: Math.min(...t.map((x) => x.lo)) / dasar };
}
/**
 * MURNI. HASIL DESKRIPTIF 24 j dari harga dasar — BUKAN vonis siapa benar.
 *   NAIK_1_5X = ≥ 1,5× teramati lebih dulu · TURUN_50 = ≤ 0,5× lebih dulu · DATAR = maks < 1,2× · TENGAH = 1,2–1,5×.
 * Kejadian pasti (TP/SL) hanya FAKTUAL bila TIDAK didahului celah > celahMaks (di dalam celah, kejadian sebaliknya bisa terjadi
 * lebih dulu) → kalau didahului celah: CENSORED. Lilin pertama yang memuat TP DAN SL → AMBIGUOUS + batas (urutan tak diketahui).
 * Tanpa kejadian pasti: < minTitik → UNKNOWN; ada celah panjang / jendela tidak terliput sampai akhir → CENSORED; selain itu DATAR/TENGAH.
 */
export function rincianHasil24(titik: Titik[], dasar: number | null, pada: number, o: { minTitik: number; celahMaksMenit: number; tp: number; sl: number; datarMaks: number; jam: number } = OPSI_HASIL24): RincianHasil24 | null {
  if (dasar === null || !(dasar > 0)) return null;
  const akhir = pada + o.jam * 3600e3; const celahMs = o.celahMaksMenit * 60_000;
  const t = titik.filter((x) => x.ts > pada && x.ts <= akhir && x.hi > 0 && x.lo > 0).sort((a, b) => a.ts - b.ts);
  if (!t.length) return null;
  let maks = 0; let min = Infinity; let lalu = pada; let celahMaks = 0; let adaCelah = false;
  const cak = (sampai: number): CakupanHasil24 => ({ nTitik: t.length, celahMaksMenit: Math.round(celahMaks / 60_000), terliputJam: Math.round(((sampai - pada) / 3600e3) * 10) / 10, porsiTerliput: Math.round(((sampai - pada) / (akhir - pada)) * 100) / 100, maks: maks > 0 ? maks : null, min: Number.isFinite(min) ? min : null });
  for (const x of t) {
    const celah = x.ts - lalu; celahMaks = Math.max(celahMaks, celah); if (celah > celahMs) adaCelah = true; lalu = x.ts;
    maks = Math.max(maks, x.hi / dasar); min = Math.min(min, x.lo / dasar);
    const kenaSl = x.lo / dasar <= o.sl; const kenaTp = x.hi / dasar >= o.tp;
    if (!kenaSl && !kenaTp) continue;
    const c = cak(x.ts);
    if (adaCelah) return { label: "CENSORED", cakupan: c, batas: { optimis: "NAIK_1_5X", konservatif: "TURUN_50" }, alasan: `${kenaTp && kenaSl ? "TP & SL" : kenaTp ? "TP" : "SL"} teramati SESUDAH celah data ${c.celahMaksMenit} mnt (> ${o.celahMaksMenit}) — kejadian sebaliknya bisa terjadi di dalam celah; urutan tidak diketahui` };
    if (kenaSl && kenaTp) return { label: "AMBIGUOUS", cakupan: c, batas: { optimis: "NAIK_1_5X", konservatif: "TURUN_50" }, alasan: "satu lilin memuat ≥ 1,5× DAN ≤ 0,5× — urutan di dalam lilin tidak diketahui; batas konservatif BUKAN fakta" };
    return { label: kenaTp ? "NAIK_1_5X" : "TURUN_50", cakupan: c, batas: null, alasan: kenaTp ? "≥ 1,5× teramati lebih dulu, tanpa celah panjang sebelumnya" : "≤ 0,5× teramati lebih dulu, tanpa celah panjang sebelumnya" };
  }
  const ekor = akhir - lalu; celahMaks = Math.max(celahMaks, ekor);
  const c = cak(lalu);
  const kalauLengkap: Hasil24 = maks < o.datarMaks ? "DATAR" : "TENGAH";
  if (t.length < o.minTitik) return { label: "UNKNOWN", cakupan: c, batas: null, alasan: `hanya ${t.length} titik harga (< ${o.minTitik}) dalam 24 j — hasil TIDAK DIKETAHUI (bukan ${kalauLengkap})` };
  if (adaCelah || ekor > celahMs) return { label: "CENSORED", cakupan: c, batas: null, alasan: `cakupan terpotong: celah terpanjang ${Math.round(celahMaks / 60_000)} mnt (> ${o.celahMaksMenit}), terliput sampai jam ke-${c.terliputJam} — yang teramati ${kalauLengkap.toLowerCase()} (maks ${maks.toFixed(2)}×), sisanya tidak diketahui` };
  return { label: kalauLengkap, cakupan: c, batas: null, alasan: `maks ${maks.toFixed(2)}× · min ${min.toFixed(2)}× pada ${t.length} titik, celah terpanjang ${Math.round(celahMaks / 60_000)} mnt` };
}
export const hasil24 = (titik: Titik[], dasar: number | null, pada: number): Hasil24 | null => rincianHasil24(titik, dasar, pada)?.label ?? null;

// ═══════════════════════════ 5. ANTRE (hook) ═══════════════════════════

export interface PesanBanding { pesanId?: number | null; padaPesan: number; msgId: number; kanal: string | null; pengirim: string | null; teks: string; jenis?: string | null }
const RE_SOL_CA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function chainUntukCa(db: Database.Database, ca: string): string | null {
  if (RE_SOL_CA.test(ca)) return "solana";
  if (!/^0x[0-9a-fA-F]{40}$/.test(ca)) return null;
  const r = aman(() => db.prepare("SELECT chain FROM tokens WHERE address = ? OR address = ? LIMIT 1").get(ca, ca.toLowerCase()) as { chain: string } | undefined, undefined);
  return r?.chain ?? null;
}
const opsiUrai = (p: PesanBanding, ca: string | null): OpsiUrai => ({ pengirim: p.pengirim, kanal: p.kanal, pada: p.padaPesan, msgId: p.msgId, ca, pemilikGrup: getConfig().badiPlan.pemilikGrup, peran: getConfig().pipa.banding.peran });

function simpanSisiMereka(db: Database.Database, id: number, m: SisiMereka): void {
  const lama = aman(() => JSON.parse((db.prepare("SELECT detail_json d FROM badi_banding WHERE id = ?").get(id) as { d: string | null } | undefined)?.d ?? "{}") as Record<string, unknown>, {});
  const riwayat = Array.isArray(lama["merekaRiwayat"]) ? (lama["merekaRiwayat"] as unknown[]) : [];
  if (lama["mereka"]) riwayat.push(lama["mereka"]);
  db.prepare("UPDATE badi_banding SET pengirim_mereka = ?, peran_mereka = ?, vonis_norm_mereka = ?, data_mereka_kosong = ?, mcap_mereka = COALESCE(?, mcap_mereka), gerbang_mereka = ?, ticker = COALESCE(ticker, ?), detail_json = ? WHERE id = ?")
    .run(m.pengirim, m.peran, m.vonis, m.dataKosong.length ? 1 : 0, m.angka.mc, m.alasan.map((x) => x.kategori).join("; ").slice(0, 300), m.ticker, JSON.stringify({ ...lama, mereka: m, merekaRiwayat: riwayat.slice(-4) }), id);
}

/** Bandingkan ulang baris yang SUDAH punya sisi kita (vonis mereka datang belakangan). Kartu dikirim oleh tick. */
function bandingUlang(db: Database.Database, id: number): void {
  const r = db.prepare("SELECT detail_json d FROM badi_banding WHERE id = ?").get(id) as { d: string | null } | undefined;
  const d = aman(() => JSON.parse(r?.d ?? "{}") as { mereka?: SisiMereka; kita?: SisiKita }, {});
  if (!d.mereka || !d.kita) return;
  const b = bandingkan(d.mereka, d.kita);
  db.prepare("UPDATE badi_banding SET beda_utama = ?, vonis_beda = ?, detail_json = ? WHERE id = ?").run(b.utama, b.vonisBeda === null ? null : b.vonisBeda ? 1 : 0, JSON.stringify({ ...d, banding: b }), id);
}

/**
 * HOOK — dipanggil `sumberBadi.prosesPesanBadi` untuk tiap pesan BARU. Sinkron & murah (parser + ≤ 3 kueri berindeks); tidak ada
 * jaringan di sini. Mengembalikan jumlah baris antre baru. Dedup per CA `dedupJam`; vonis yang datang belakangan untuk CA yang
 * sama (atau balasan bot TANPA CA yang menyebut ticker-nya) DITEMPEL ke baris yang ada, bukan membuat banding baru.
 */
export function hookPesanBanding(p: PesanBanding, db: Database.Database = getDb(), now = Date.now(), o: { backfill?: boolean } = {}): number {
  const cfg = getConfig().pipa; const b = cfg.banding;
  if (!cfg.aktif || !b.aktif) return 0;
  if (p.jenis === "klaim-hasil" || p.jenis === "ringkasan") return 0;   // kartu pamer & rekap = retrospektif, bukan vonis atas CA baru
  const kanal = p.kanal ?? "";
  const peran = peranMereka(p.pengirim, getConfig().badiPlan.pemilikGrup, b.peran);
  const kanalSah = b.kanal.includes(kanal) || (b.kanalBotSaja.includes(kanal) && peran !== "ANGGOTA");
  if (!kanalSah) return 0;
  const daftarCa = ekstrakCa(p.teks);
  if (daftarCa.length === 0) {
    // balasan bot/pemilik tanpa CA → tempel ke banding terbaru di kanal yang sama (ticker cocok; atau satu-satunya kandidat ≤ 10 mnt)
    if (peran === "ANGGOTA") return 0;
    const m = uraiSisiMereka(p.teks, opsiUrai(p, null));
    if (m.vonis === "TANPA_VONIS") return 0;
    const kandidat = aman(() => db.prepare("SELECT id, ticker, pada, vonis_norm_mereka v FROM badi_banding WHERE kanal = ? AND pada >= ? AND pada <= ? ORDER BY pada DESC LIMIT 8").all(kanal, p.padaPesan - 30 * 60_000, p.padaPesan) as Array<{ id: number; ticker: string | null; pada: number; v: string | null }>, []);
    const kepala = p.teks.slice(0, 160).toLowerCase();
    const kena = kandidat.find((x) => x.ticker && new RegExp(`(^|[^a-z0-9])\\$?${x.ticker.toLowerCase().replace(/[^a-z0-9_]/g, "")}([^a-z0-9]|$)`).test(kepala))
      ?? (() => { const dekat = kandidat.filter((x) => x.pada >= p.padaPesan - 10 * 60_000 && (x.v ?? "TANPA_VONIS") === "TANPA_VONIS"); return dekat.length === 1 ? dekat[0] : undefined; })();
    if (!kena) return 0;
    aman(() => { simpanSisiMereka(db, kena.id, m); bandingUlang(db, kena.id); }, undefined);
    return 0;
  }
  let n = 0;
  for (const ca of daftarCa.slice(0, 6)) {
    const chain = chainUntukCa(db, ca);
    if (!chain || !cfg.chains.includes(chain)) continue;
    const m = uraiSisiMereka(p.teks, opsiUrai(p, ca));
    const ada = aman(() => db.prepare("SELECT id, vonis_norm_mereka v FROM badi_banding WHERE ca = ? AND pada >= ? AND status <> 'KEDALUWARSA' ORDER BY pada DESC LIMIT 1").get(ca, p.padaPesan - b.dedupJam * 3600e3) as { id: number; v: string | null } | undefined, undefined);
    if (ada) {
      // dedup 6 jam: vonis BARU dari bot/pemilik menggantikan "tanpa vonis"/vonis anggota; selain itu diabaikan
      if (m.vonis !== "TANPA_VONIS" && ((ada.v ?? "TANPA_VONIS") === "TANPA_VONIS" || peran !== "ANGGOTA")) aman(() => { simpanSisiMereka(db, ada.id, m); bandingUlang(db, ada.id); }, undefined);
      continue;
    }
    const tok = aman(() => db.prepare("SELECT id, first_seen_at f FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { id: number; f: number | null } | undefined, undefined);
    const duluan = !tok?.f ? "tak-terlihat" : tok.f < p.padaPesan - 60_000 ? "kita" : tok.f > p.padaPesan + 60_000 ? "mereka" : "seri";
    const jenisKanal = /grade a/i.test(kanal) ? "grade-a" : /alpha/i.test(kanal) ? "alpha" : /member/i.test(kanal) ? "ca-member" : /hot di x/i.test(kanal) ? "x-shill" : "tak-jelas";
    const h = aman(() => db.prepare(
      `INSERT OR IGNORE INTO badi_banding (pesan_id, pada, kanal, ticker, ca, chain, token_id, verdict_mereka, gerbang_mereka, mcap_mereka, pertama_lihat, sumber_pertama, duluan, selisih_menit,
         dibuat, status, msg_id, pengirim_mereka, peran_mereka, vonis_norm_mereka, data_mereka_kosong, bukan_asof, detail_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ANTRE', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(p.pesanId ?? p.msgId, p.padaPesan, kanal, m.ticker, ca, chain, tok?.id ?? null, jenisKanal, m.alasan.map((x) => x.kategori).join("; ").slice(0, 300), m.angka.mc, tok?.f ?? null, tok?.f ? "tokens" : null, duluan,
      tok?.f ? (p.padaPesan - tok.f) / 60_000 : null, now, p.msgId, m.pengirim, m.peran, m.vonis, m.dataKosong.length ? 1 : 0, o.backfill ? 1 : 0, JSON.stringify({ versi: VERSI_BANDING, mereka: m })), null);
    if (h?.changes === 1) n++;
  }
  return n;
}

// ═══════════════════════════ 6. TICK — klaim, cek kita, banding, kartu, label hasil ═══════════════════════════

interface BarisAntre { id: number; ca: string; chain: string; pada: number; ticker: string | null; kanal: string | null; bukan_asof: number; detail_json: string | null }

export function klaimBanding(db: Database.Database, id: number, now: number): string | null {
  const klaimId = randomUUID();
  const h = aman(() => db.prepare("UPDATE badi_banding SET status = 'JALAN', klaim_id = ?, klaim_pada = ? WHERE id = ? AND status = 'ANTRE'").run(klaimId, now, id), null);
  return h?.changes === 1 ? klaimId : null;
}

/** Tulis hasil HANYA bila klaim_id masih milik pemanggil (klaim basi yang sudah diambil proses lain → false, tidak menimpa). */
export function selesaikanBanding(db: Database.Database, id: number, klaimId: string, now: number, k: SisiKita, b: HasilBanding, m: SisiMereka, deepBaru: boolean): boolean {
  const lama = aman(() => JSON.parse((db.prepare("SELECT detail_json d FROM badi_banding WHERE id = ?").get(id) as { d: string | null } | undefined)?.d ?? "{}") as Record<string, unknown>, {});
  const h = db.prepare(
    `UPDATE badi_banding SET status = 'SELESAI', klaim_id = NULL, diproses_pada = ?, ticker = COALESCE(ticker, ?), verdict_kita = ?, vonis_norm_kita = ?, gerbang_kita = ?, mcap_kita = ?, likuiditas = ?,
       vonis_t0 = ?, vonis_t1 = ?, vonis_deep = ?, as_of_kita = ?, harga_asof = ?, deep_baru = ?, beda_utama = ?, vonis_beda = ?, detail_json = ? WHERE id = ? AND status = 'JALAN' AND klaim_id = ?`,
  ).run(now, k.ticker, k.vonis === "LOLOS" ? "lolos" : k.vonis === "TOLAK" ? "tolak" : "tak-cukup-data", k.vonis, (k.penolak.join("; ") || k.t1.ringkasGerbang || "").slice(0, 400), k.angka.mc, k.angka.liq,
    k.t0.vonis, k.t1.luarLingkup ? "OUTSIDE_STANDARD_SCOPE" : k.t1.vonis, k.deep.rekomendasi ?? (k.deep.sebabKosong ? `❔ ${k.deep.sebabKosong}`.slice(0, 80) : null), k.asOf, k.bukanAsOf ? null : k.harga, deepBaru ? 1 : 0,
    b.utama, b.vonisBeda === null ? null : b.vonisBeda ? 1 : 0, JSON.stringify({ ...lama, versi: VERSI_BANDING, mereka: m, kita: k, banding: b }), id, klaimId);
  return h.changes === 1;
}

const IK: Record<string, string> = { LOLOS: "✅", TOLAK: "❌", UNKNOWN: "❔", LAYAK: "🟢", AMATI: "🟡", HINDARI: "🔴", TANPA_VONIS: "❔" };
/** MURNI. Kartu ⚖️ BANDING. */
export function kartuBanding(ca: string, chain: string, m: SisiMereka, k: SisiKita, b: HasilBanding): string {
  const tk = k.ticker ?? m.ticker ?? "?";
  const alasan = m.alasan.slice(0, 5).map((x) => x.teks.slice(0, 80)).join("; ");
  const lain = b.semua.filter((x) => x.jenis !== b.utama).slice(0, 4);
  return [
    `⚖️ BANDING — $${tk} (${chain})`, `\`${ca}\``,
    `MEREKA ${IK[m.vonis]} ${m.vonis} [${labelMereka(m.vonis)}] — ${m.peran}${m.kanal ? ` · ${m.kanal}` : ""} · ${jamWib(m.pada)}${m.vonisTeks ? ` · "${m.vonisTeks.slice(0, 70)}"` : ""}`,
    ...(alasan ? [`  alasan: ${alasan}`] : []), ...(m.dataKosong.length ? [`  ⚠️ data mereka KOSONG: ${m.dataKosong.join(", ")}`] : []),
    `KITA ${IK[k.vonis]} ${k.vonis} [${labelKita(k.vonis)}${k.vonis === "LOLOS" ? " = lolos SARINGAN, plan bersyarat — bukan beli" : ""}] — as-of ${jamWib(k.asOf)}${k.bukanAsOf ? " (BUKAN as-of pesan)" : ""}`,
    `  T0 cek standar ${IK[k.t0.vonis]} · T1 gerbang ${k.t1.luarLingkup ? "❔ di luar lingkup standar" : IK[k.t1.vonis]}${k.t1.ringkasGerbang ? ` (${k.t1.ringkasGerbang})` : ""}`,
    `  ${k.deep.tanda}${k.deep.dariCache ? " (cache)" : ""}`, ...(k.penolak.length ? [`  penolak: ${k.penolak.join("; ").slice(0, 300)}`] : []),
    "field · mereka → kita", ...b.field.filter((x) => x.mereka !== "—" || x.kita !== "—").map((x) => `${x.beda ? "≠" : "·"} ${x.nama}: ${x.mereka} → ${x.kita}`),
    `BEDA UTAMA: ${b.utama} — ${b.detailUtama.slice(0, 320)}`, ...lain.map((x) => `  + ${x.jenis}: ${x.detail.slice(0, 200)}`),
    "Hasil 1 j / 6 j / 24 j (deskriptif + cakupan) menyusul di /banding. Alat belajar — bukan sinyal, tidak masuk corong.",
  ].join("\n").slice(0, 3800);
}

export interface RingkasTickBanding { kedaluwarsa: number; diproses: number; kartu: number; diukur: number; ditolakKlaim: number; galat: string[] }

export async function bandingTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatBanding, o: { tanpaKartu?: boolean; maks?: number; tanpaUkur?: boolean } = {}): Promise<RingkasTickBanding> {
  const cfg = getConfig().pipa.banding;
  const r: RingkasTickBanding = { kedaluwarsa: 0, diproses: 0, kartu: 0, diukur: 0, ditolakKlaim: 0, galat: [] };
  // klaim basi → kembali antre; antre terlalu tua (bukan susulan) → KEDALUWARSA (hasil cek bukan lagi as-of pesan mereka)
  aman(() => db.prepare("UPDATE badi_banding SET status = 'ANTRE', klaim_id = NULL, klaim_pada = NULL WHERE status = 'JALAN' AND klaim_pada < ?").run(now - cfg.klaimBasiMenit * 60_000), null);
  r.kedaluwarsa = aman(() => db.prepare("UPDATE badi_banding SET status = 'KEDALUWARSA' WHERE status = 'ANTRE' AND bukan_asof = 0 AND pada < ?").run(now - cfg.antreKedaluwarsaMenit * 60_000).changes, 0);
  const sejam = aman(() => (db.prepare("SELECT COUNT(*) n FROM badi_banding WHERE diproses_pada >= ?").get(now - 3600e3) as { n: number }).n, 0);
  const jatah = Math.max(0, Math.min(o.maks ?? cfg.maksPerTick, cfg.maksPerJam - sejam));
  const antre = jatah === 0 ? [] : aman(() => db.prepare("SELECT id, ca, chain, pada, ticker, kanal, bukan_asof, detail_json FROM badi_banding WHERE status = 'ANTRE' ORDER BY pada DESC LIMIT ?").all(jatah) as BarisAntre[], []);
  let a: AlatBanding | null = alat ?? null;
  const muat = async (): Promise<AlatBanding> => (a ??= await alatBandingBaku());
  for (const row of antre) {
    if (signal?.aborted) break;
    const klaimId = klaimBanding(db, row.id, now);
    if (!klaimId) { r.ditolakKlaim++; continue; }
    try {
      const k = await cekKita(db, row.chain, row.ca, now, await muat(), { bukanAsOf: row.bukan_asof === 1, signal });
      // sisi mereka dibaca ULANG sesudah cek (vonis bisa ditempel selagi cek berjalan)
      const d = aman(() => JSON.parse((db.prepare("SELECT detail_json d FROM badi_banding WHERE id = ?").get(row.id) as { d: string | null }).d ?? "{}") as { mereka?: SisiMereka }, {});
      if (!d.mereka) throw new Error("detail_json tanpa sisi mereka");
      const b = bandingkan(d.mereka, k);
      if (selesaikanBanding(db, row.id, klaimId, now, k, b, d.mereka, k.deep.dijalankan && !k.deep.dariCache)) r.diproses++; else r.ditolakKlaim++;
    } catch (err) {
      r.galat.push(String(err instanceof Error ? err.message : err).slice(0, 120));
      aman(() => db.prepare("UPDATE badi_banding SET status = 'GAGAL', klaim_id = NULL, diproses_pada = ?, beda_utama = ? WHERE id = ? AND klaim_id = ?").run(now, `GALAT: ${String(err).slice(0, 150)}`, row.id, klaimId), null);
    }
  }
  if (!o.tanpaKartu) r.kartu = await kirimKartuTertunda(db, now, muat);
  if (!o.tanpaUkur) r.diukur = await ukurHasil(db, now, muat);
  return r;
}

/** Kartu hanya untuk baris waktu-nyata yang SUDAH punya vonis mereka + sisi kita. ≤ `maksKartuPerJam`, satu kartu per baris. */
async function kirimKartuTertunda(db: Database.Database, now: number, muat: () => Promise<AlatBanding>): Promise<number> {
  const cfg = getConfig().pipa.banding;
  const terkirim = aman(() => (db.prepare("SELECT COUNT(*) n FROM badi_banding WHERE kartu_pada >= ?").get(now - 3600e3) as { n: number }).n, 0);
  let sisa = cfg.maksKartuPerJam - terkirim; let n = 0;
  if (sisa <= 0) return 0;
  const baris = aman(() => db.prepare("SELECT id, ca, chain, detail_json FROM badi_banding WHERE status = 'SELESAI' AND kartu_pada IS NULL AND bukan_asof = 0 AND vonis_norm_mereka <> 'TANPA_VONIS' AND pada >= ? ORDER BY pada LIMIT ?").all(now - 2 * 3600e3, sisa) as Array<{ id: number; ca: string; chain: string; detail_json: string | null }>, []);
  for (const x of baris) {
    const d = aman(() => JSON.parse(x.detail_json ?? "{}") as { mereka?: SisiMereka; kita?: SisiKita; banding?: HasilBanding }, {});
    if (!d.mereka || !d.kita || !d.banding) continue;
    // klaim kartu atomik: hanya satu proses yang berhasil mengisi kartu_pada
    const h = aman(() => db.prepare("UPDATE badi_banding SET kartu_pada = ?, dikirim = 1 WHERE id = ? AND kartu_pada IS NULL").run(now, x.id), null);
    if (h?.changes !== 1) continue;
    (await muat()).kartu(kartuBanding(x.ca, x.chain, d.mereka, d.kita, d.banding));
    n++; sisa--;
    if (sisa <= 0) break;
  }
  return n;
}

function titikSnapshot(db: Database.Database, tokenId: number | null, dari: number, sampai: number): Titik[] {
  if (tokenId === null) return [];
  return aman(() => (db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0 ORDER BY ts").all(tokenId, dari, sampai) as Array<{ ts: number; p: number }>).map((x) => ({ ts: x.ts, hi: x.p, lo: x.p })), []);
}

/** Label 1 j → 6 j → 24 j (tahap naik satu per satu). Snapshot DB dulu; lilin GMGN 15 m HANYA di tahap 24 j bila snapshot < 6 titik (≤ 2 panggilan/tick). */
export async function ukurHasil(db: Database.Database, now: number, muat: () => Promise<AlatBanding>): Promise<number> {
  const baris = aman(() => db.prepare(
    "SELECT id, ca, chain, token_id, pada, harga_asof, ukur_tahap, vonis_norm_mereka vm, vonis_norm_kita vk FROM badi_banding WHERE status = 'SELESAI' AND ukur_tahap < 24 AND pada >= ? AND ((ukur_tahap = 0 AND pada <= ?) OR (ukur_tahap = 1 AND pada <= ?) OR (ukur_tahap = 6 AND pada <= ?)) ORDER BY pada LIMIT 12",
  ).all(now - 72 * 3600e3, now - 3600e3, now - 6 * 3600e3, now - 24 * 3600e3) as Array<{ id: number; ca: string; chain: string; token_id: number | null; pada: number; harga_asof: number | null; ukur_tahap: number; vm: string | null; vk: string | null }>, []);
  let n = 0; let panggilan = 0;
  for (const x of baris) {
    const tahap = x.ukur_tahap === 0 ? 1 : x.ukur_tahap === 1 ? 6 : 24;
    const tokenId = x.token_id ?? aman(() => (db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(x.chain, x.ca) as { id: number } | undefined)?.id ?? null, null);
    let titik = titikSnapshot(db, tokenId, x.pada - 15 * 60_000, x.pada + 24 * 3600e3);
    if (tahap === 24 && titik.filter((t) => t.ts > x.pada).length < 6 && panggilan < 2) {
      const al = await muat().catch(() => null);
      if (al?.lilin) { panggilan++; const l = await al.lilin(x.chain, x.ca).catch(() => []); if (l.length) titik = l.map((c) => ({ ts: c.ts, hi: c.high, lo: c.low })); }
    }
    // dasar: harga as-of cek kita (waktu-nyata); susulan → titik harga terdekat ± 15 mnt dari pesan; tidak ada = null (label kosong)
    // PIPA-BANDING-2: HANYA titik ≤ waktu pesan (harga SESUDAH sinyal tidak boleh jadi dasar keputusan "pada waktu pesan")
    const dekat = titik.filter((t) => t.ts >= x.pada - 15 * 60_000 && t.ts <= x.pada).sort((p, q) => q.ts - p.ts)[0];
    const dasar = x.harga_asof ?? (dekat ? (dekat.hi + dekat.lo) / 2 : null);
    const k1 = labelKali(titik, dasar, x.pada, 1), k6 = labelKali(titik, dasar, x.pada, 6), k24 = labelKali(titik, dasar, x.pada, 24);
    const r24 = tahap === 24 ? rincianHasil24(titik, dasar, x.pada) : null;
    const h24 = r24?.label ?? null;
    const benar = null;   // PIPA-BANDING-2: "siapa benar" DIHAPUS — kolom lama dibiarkan NULL
    aman(() => db.prepare(
      "UPDATE badi_banding SET ukur_tahap = ?, diukur_pada = ?, maks_kali_1j = COALESCE(?, maks_kali_1j), min_kali_1j = COALESCE(?, min_kali_1j), maks_kali_6j = COALESCE(?, maks_kali_6j), min_kali_6j = COALESCE(?, min_kali_6j), maks_kali_24j = ?, min_kali_24j = ?, hasil_24j = ?, benar_24j = ? WHERE id = ?",
    ).run(tahap, now, k1?.maks ?? null, k1?.min ?? null, tahap >= 6 ? k6?.maks ?? null : null, tahap >= 6 ? k6?.min ?? null : null, tahap === 24 ? k24?.maks ?? null : null, tahap === 24 ? k24?.min ?? null : null, h24, benar, x.id), null);
    if (tahap === 24) aman(() => db.prepare("UPDATE badi_banding SET cakupan_24j_json = ?, versi_hasil = ? WHERE id = ?").run(r24 ? JSON.stringify({ ...r24.cakupan, batas: r24.batas, alasan: r24.alasan }) : null, VERSI_BANDING, x.id), null);
    n++;
  }
  return n;
}

export async function pipaBandingTick(signal?: AbortSignal): Promise<void> {
  const r = await bandingTick(Date.now(), signal);
  if (r.diproses || r.kartu || r.galat.length) logger.info({ ...r }, "PIPA banding MEMEBADI");
}

// ═══════════════════════════ 7. /banding ═══════════════════════════

const kali = (n: number | null): string => (n === null ? "—" : `${n.toFixed(2)}×`);
const IK_LABEL: Record<LabelKeputusan, string> = { BUY: "🟢", AMATI: "🟡", REJECT: "🔴", UNKNOWN: "❔" };
const URUT_HASIL: Hasil24[] = ["NAIK_1_5X", "TURUN_50", "TENGAH", "DATAR", "AMBIGUOUS", "CENSORED", "UNKNOWN"];

export interface BarisRekapBanding { mereka: LabelKeputusan; kita: LabelKeputusan; nToken: number; nEvaluasi: number; hasil: Partial<Record<Hasil24 | "BELUM_MATANG" | "ATURAN_LAMA", number>>; nPasti: number }
/**
 * MURNI. Rekap DESKRIPTIF per pasangan label (mereka × kita). Satuan = TOKEN UNIK (chain+CA, evaluasi as-of PERTAMA); evaluasi
 * berulang hanya menambah `nEvaluasi`. Baris BUKAN as-of harus sudah dibuang pemanggil. Hasil dari aturan lama (tanpa
 * `versi_hasil` PIPA-BANDING-2) dihitung `ATURAN_LAMA` — tidak dicampur (DATAR lama bisa berasal dari satu quote).
 */
export function rekapBanding(baris: ReadonlyArray<{ kunci: string; pada: number; vm: string | null; vk: string | null; hasil: string | null; versiHasil: string | null; tahap: number }>): BarisRekapBanding[] {
  const pertama = new Map<string, (typeof baris)[number]>(); const nEval = new Map<string, number>();
  for (const b of [...baris].sort((p, q) => p.pada - q.pada)) { if (!pertama.has(b.kunci)) pertama.set(b.kunci, b); nEval.set(b.kunci, (nEval.get(b.kunci) ?? 0) + 1); }
  const peta = new Map<string, BarisRekapBanding>();
  for (const [kunci, b] of pertama) {
    const m = labelMereka((b.vm ?? "TANPA_VONIS") as VonisMereka), k = labelKita((b.vk ?? "UNKNOWN") as VonisKita);
    const r = peta.get(`${m}|${k}`) ?? { mereka: m, kita: k, nToken: 0, nEvaluasi: 0, hasil: {}, nPasti: 0 };
    r.nToken++; r.nEvaluasi += nEval.get(kunci) ?? 1;
    const h: Hasil24 | "BELUM_MATANG" | "ATURAN_LAMA" = b.tahap < 24 || b.hasil === null ? (b.tahap >= 24 ? "UNKNOWN" : "BELUM_MATANG") : b.versiHasil !== VERSI_BANDING ? "ATURAN_LAMA" : (b.hasil as Hasil24);
    r.hasil[h] = (r.hasil[h] ?? 0) + 1; if ((HASIL24_PASTI as readonly string[]).includes(h)) r.nPasti++;
    peta.set(`${m}|${k}`, r);
  }
  return [...peta.values()].sort((p, q) => q.nToken - p.nToken);
}

export function teksBanding(db: Database.Database = getDb(), now = Date.now()): string {
  type B = { pada: number; ticker: string | null; ca: string; chain: string | null; peran_mereka: string | null; vm: string | null; vk: string | null; beda_utama: string | null; vonis_beda: number | null; bukan_asof: number; a1: number | null; i1: number | null; a6: number | null; i6: number | null; a24: number | null; i24: number | null; hasil_24j: string | null; ukur_tahap: number; cakupan: string | null; versi_hasil: string | null; detail_json: string | null };
  const kolomBaru = aman(() => (db.prepare("SELECT 1 FROM pragma_table_info('badi_banding') WHERE name = 'versi_hasil'").get() ? "cakupan_24j_json cakupan, versi_hasil" : "NULL cakupan, NULL versi_hasil"), "NULL cakupan, NULL versi_hasil");
  const semua = aman(() => db.prepare(
    `SELECT pada, ticker, ca, chain, peran_mereka, vonis_norm_mereka vm, vonis_norm_kita vk, beda_utama, vonis_beda, bukan_asof, maks_kali_1j a1, min_kali_1j i1, maks_kali_6j a6, min_kali_6j i6, maks_kali_24j a24, min_kali_24j i24, hasil_24j, ukur_tahap, ${kolomBaru}, detail_json FROM badi_banding WHERE status = 'SELESAI' AND vonis_norm_kita IS NOT NULL ORDER BY pada DESC LIMIT 400`,
  ).all() as B[], []);
  if (!semua.length) return "⚖️ BANDING MEMEBADI vs pipa — belum ada banding selesai.";
  const lab = (x: B): string => `mereka ${IK[x.vm ?? ""] ?? ""}${x.vm ?? "?"}→${labelMereka((x.vm ?? "TANPA_VONIS") as VonisMereka)} (${x.peran_mereka ?? "?"}) vs kita ${IK[x.vk ?? ""] ?? ""}${x.vk}→${labelKita((x.vk ?? "UNKNOWN") as VonisKita)}`;
  const out: string[] = [`⚖️ BANDING MEMEBADI vs pipa (${VERSI_BANDING}) — ${jamWib(now)}`, "10 terakhir (hasil = DESKRIPTIF, bukan vonis siapa benar):"];
  for (const x of semua.slice(0, 10)) {
    const c = aman(() => JSON.parse(x.cakupan ?? "null") as { nTitik?: number; celahMaksMenit?: number | null; terliputJam?: number; batas?: { optimis: string; konservatif: string } | null } | null, null);
    const hasil = !x.hasil_24j ? "" : x.versi_hasil !== VERSI_BANDING ? ` → ${x.hasil_24j} (aturan lama, tanpa cek cakupan)` : ` → ${x.hasil_24j}${c?.batas ? ` [optimis ${c.batas.optimis} · konservatif ${c.batas.konservatif}]` : ""}${c ? ` · cakupan ${c.nTitik ?? "?"} titik, celah maks ${c.celahMaksMenit ?? "?"} mnt, terliput ${c.terliputJam ?? "?"} j` : ""}`;
    out.push(`${tglWib(x.pada)} $${x.ticker ?? "?"} — ${lab(x)}${x.bukan_asof ? " [bukan as-of pesan — di luar rekap]" : ""}`);
    out.push(`   ${x.beda_utama ?? "?"} · 1j ${kali(x.a1)}/${kali(x.i1)} · 6j ${kali(x.a6)}/${kali(x.i6)} · 24j ${kali(x.a24)}/${kali(x.i24)}${hasil}`);
    out.push(`   \`${x.ca}\``);
  }
  const nyata = semua.filter((x) => x.bukan_asof === 0);
  const kunci = (x: B): string => kunciToken(x.chain ?? "?", x.ca);
  const unik = new Set(nyata.map(kunci));
  const berVonis = nyata.filter((x) => x.vonis_beda !== null); const beda = berVonis.filter((x) => x.vonis_beda === 1);
  out.push("", `REKAP (as-of saja): ${unik.size} TOKEN UNIK dari ${nyata.length} evaluasi; ${semua.length - nyata.length} evaluasi bukan as-of DIKELUARKAN.`);
  out.push(`• kedua pihak berkeputusan: ${berVonis.length} evaluasi → bertentangan (satu REJECT, lain tidak) ${beda.length} · tidak bertentangan ${berVonis.length - beda.length}`);
  out.push("• label mereka × kita → token unik [hasil 24 j deskriptif] (cakupan = porsi token ber-hasil PASTI):");
  for (const r of rekapBanding(nyata.map((x) => ({ kunci: kunci(x), pada: x.pada, vm: x.vm, vk: x.vk, hasil: x.hasil_24j, versiHasil: x.versi_hasil, tahap: x.ukur_tahap })))) {
    const rinci = [...URUT_HASIL, "ATURAN_LAMA" as const, "BELUM_MATANG" as const].filter((h) => r.hasil[h]).map((h) => `${h} ${r.hasil[h]}`).join(" · ");
    out.push(`   ${IK_LABEL[r.mereka]}${r.mereka} × ${IK_LABEL[r.kita]}${r.kita}: ${r.nToken} token (${r.nEvaluasi} evaluasi) [${rinci || "—"}] cakupan ${r.nToken ? Math.round((100 * r.nPasti) / r.nToken) : 0} %${r.nPasti < 10 ? " — n kecil, belum bisa disimpulkan" : ""}`);
  }
  const perBeda = new Map<string, number>(); for (const x of beda) perBeda.set(x.beda_utama ?? "?", (perBeda.get(x.beda_utama ?? "?") ?? 0) + 1);
  if (perBeda.size) out.push(`• beda utama saat keputusan bertentangan: ${[...perBeda].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  const cekM = new Map<string, number>();
  for (const x of semua) for (const kat of aman(() => (JSON.parse(x.detail_json ?? "{}") as { banding?: HasilBanding }).banding?.cekMerekaTakKitaPunya ?? [], [] as string[])) cekM.set(kat, (cekM.get(kat) ?? 0) + 1);
  if (cekM.size) out.push(`• cek mereka yang TIDAK kita punya (semua baris, n = ${semua.length}): ${[...cekM].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  out.push("", `Hasil 24 j = DESKRIPSI harga dari harga as-of (bukan fill/fee/latensi, bukan uji plan): NAIK_1_5X / TURUN_50 = kejadian yang teramati lebih dulu; AMBIGUOUS = TP & SL dalam satu lilin (batas optimis/konservatif); CENSORED = celah > ${OPSI_HASIL24.celahMaksMenit} mnt / jendela terpotong; UNKNOWN = < ${OPSI_HASIL24.minTitik} titik harga. Label: BUY · AMATI (plan bersyarat; LOLOS saringan kita = AMATI) · REJECT · UNKNOWN. Tidak ada tabel "siapa benar" sampai label keputusan sebanding & cakupan memenuhi.`);
  return out.join("\n");
}
