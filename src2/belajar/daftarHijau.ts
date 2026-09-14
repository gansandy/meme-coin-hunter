// DAFTAR HIJAU TRADER PER CHAIN (Profit v1 A3, PM 15 Sep 2026) — hanya trader di sini yang boleh memicu beli LIVE (gerbang v2).
// Hijau bila salah satu terbukti dalam jendela hijauJendelaHari:
//   (a) kualitas alert: ≥ hijauMinAlert token ternilai dan ≥ hijauMinHit18 naik ≥ 1,8× dari harga alert dalam 24 jam; atau
//   (b) hasil exit kita: ≥ hijauMinPaper posisi paper varian live chain itu (F4S Solana, F4R Robinhood) dengan PnL tanpa posisi
//       terbaik > 0 dan menang ≥ 50 %.
// Tidak pernah hijau bila ≥ hijauMinPaper posisi paper dengan PnL tanpa terbaik < 0 (terbukti rugi dengan exit kita).
// Handle di uji.handleBlokir / handleBlokirChain tidak pernah hijau. Hitungan disimpan kv daftar_hijau_<chain> (job 6 jam);
// config gerbangV2.daftarHijauAwal dipakai bila hitungan belum ada/basi (> 36 jam) atau berisi < 3 handle; Tambah/Buang = override manusia.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { logger } from "../util/logger.js";

export interface BarisHijau {
  handle: string; chain: string;
  nAlert: number; nNilai: number; hit18: number | null;
  nPaper: number; menangPaper: number; pnlPaper: number; pnlTanpaTerbaik: number | null;
  hijau: boolean; alasan: string;
  /** terbukti rugi dengan exit kita (≥ hijauMinPaper posisi paper, PnL tanpa terbaik < 0) — dilarang memicu live di mode merah */
  merah: boolean;
}

const VARIAN_PAPER: Record<string, string[]> = { solana: ["F4S", "F4Sb"], robinhood: ["F4R"], bsc: ["F4R", "F4", "F5"] };
const kecil = (s: string) => s.trim().toLowerCase();

export function hitungDaftarHijau(chain: string, db: Database.Database = getDb(), now = Date.now()): BarisHijau[] {
  const cfg = getConfig();
  const gv = cfg.gmgnTrade.gerbangV2;
  const dari = now - gv.hijauJendelaHari * 86400e3;
  const alerts = db.prepare("SELECT handle, ca, pada, harga FROM kol_alert WHERE chain = ? AND arah = 'beli' AND pada > ? AND ca IS NOT NULL ORDER BY pada").all(chain, dari) as Array<{ handle: string; ca: string; pada: number; harga: number | null }>;
  const tokQ = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?");
  const snapQ = db.prepare("SELECT price_usd AS p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0");
  const peta = new Map<string, { nAlert: number; nNilai: number; hit: number; nPaper: number; menang: number; pnl: number; terbaik: number }>();
  const ambil = (h: string) => { let o = peta.get(h); if (!o) { o = { nAlert: 0, nNilai: 0, hit: 0, nPaper: 0, menang: 0, pnl: 0, terbaik: -Infinity }; peta.set(h, o); } return o; };
  const alertPerCa = new Map<string, Array<{ pada: number; handle: string }>>();
  const sudah = new Set<string>();
  const tokCache = new Map<string, number | null>();
  for (const a of alerts) {
    const h = kecil(a.handle);
    const ca = chain === "solana" ? a.ca : a.ca.toLowerCase();
    let daftar = alertPerCa.get(ca.toLowerCase()); if (!daftar) { daftar = []; alertPerCa.set(ca.toLowerCase(), daftar); }
    daftar.push({ pada: a.pada, handle: h });
    const k = `${h}|${ca}`;
    if (sudah.has(k)) continue;
    sudah.add(k);
    const o = ambil(h);
    o.nAlert++;
    if (!a.harga || a.harga <= 0 || a.pada > now - 24 * 3600e3) continue;
    let tid = tokCache.get(ca);
    if (tid === undefined) { tid = (tokQ.get(chain, ca) as { id: number } | undefined)?.id ?? null; tokCache.set(ca, tid); }
    if (tid === null) continue;
    const ps = (snapQ.all(tid, a.pada, a.pada + 24 * 3600e3) as Array<{ p: number }>).map((r) => r.p).sort((x, y) => y - x);
    if (ps.length < 3) continue;
    const puncak = ps[0]! / ps[1]! > 3 ? ps[1]! : ps[0]!; // lonjakan satu bacaan = glitch
    o.nNilai++;
    if (puncak / a.harga >= 1.8) o.hit++;
  }
  const varian = new Set(VARIAN_PAPER[chain] ?? ["F4"]);
  const posisi = db.prepare(`SELECT p.id, p.opened_at, p.realized_pnl_usd, t.address FROM positions p JOIN tokens t ON t.id = p.token_id
    WHERE t.chain = ? AND p.status != 'OPEN' AND p.opened_at > ?`).all(chain, dari) as Array<{ id: number; opened_at: number; realized_pnl_usd: number; address: string }>;
  const varQ = db.prepare("SELECT value FROM kv WHERE key = ?");
  for (const p of posisi) {
    const v = (varQ.get(`varian_posisi_${p.id}`) as { value: string } | undefined)?.value;
    if (!v || !varian.has(v)) continue;
    const kandidat = (alertPerCa.get(p.address.toLowerCase()) ?? []).filter((x) => x.pada <= p.opened_at + 10_000 && x.pada >= p.opened_at - 15 * 60e3);
    const pemicu = kandidat[kandidat.length - 1];
    if (!pemicu) continue;
    const o = ambil(pemicu.handle);
    o.nPaper++;
    o.pnl += p.realized_pnl_usd;
    if (p.realized_pnl_usd > 0) o.menang++;
    o.terbaik = Math.max(o.terbaik, p.realized_pnl_usd);
  }
  const blokir = new Set([...cfg.uji.handleBlokir, ...(cfg.uji.handleBlokirChain[chain] ?? [])].map(kecil));
  const hasil: BarisHijau[] = [];
  for (const [h, o] of peta) {
    const hit18 = o.nNilai ? o.hit / o.nNilai : null;
    const tanpaTerbaik = o.nPaper ? o.pnl - o.terbaik : null;
    const lewatAlert = o.nNilai >= gv.hijauMinAlert && (hit18 ?? 0) >= gv.hijauMinHit18;
    const lewatPaper = o.nPaper >= gv.hijauMinPaper && (tanpaTerbaik ?? 0) > 0 && o.menang / o.nPaper >= 0.5;
    // Terbukti rugi dengan exit kita (≥ hijauMinPaper posisi, PnL tanpa terbaik < 0) → tidak hijau walau hit alert bagus
    // (15 Sep 2026: frankdegods Robinhood hit 57 % dari 107 tapi paper F4R 21 posisi −$55, tanpa terbaik −$70).
    const rugiTerbukti = o.nPaper >= gv.hijauMinPaper && (tanpaTerbaik ?? 0) < 0;
    const hijau = !blokir.has(h) && !rugiTerbukti && (lewatAlert || lewatPaper);
    const alasan = blokir.has(h) ? "diblokir" : [
      ...(rugiTerbukti ? ["RUGI dengan exit kita"] : []),
      `hit ≥1,8× ${hit18 === null ? "-" : Math.round(hit18 * 100) + "%"} dari ${o.nNilai}`,
      `paper ${o.nPaper} posisi $${o.pnl.toFixed(2)}${tanpaTerbaik === null ? "" : ` (tanpa terbaik $${tanpaTerbaik.toFixed(2)})`}`,
    ].join(" · ");
    hasil.push({ handle: h, chain, nAlert: o.nAlert, nNilai: o.nNilai, hit18, nPaper: o.nPaper, menangPaper: o.menang, pnlPaper: o.pnl, pnlTanpaTerbaik: tanpaTerbaik, hijau, alasan, merah: rugiTerbukti });
  }
  return hasil.sort((a, b) => Number(b.hijau) - Number(a.hijau) || (b.pnlTanpaTerbaik ?? -1e9) - (a.pnlTanpaTerbaik ?? -1e9) || (b.hit18 ?? 0) - (a.hit18 ?? 0));
}

let sedangJalan = false;
export async function daftarHijauTick(): Promise<void> {
  if (sedangJalan) return;
  sedangJalan = true;
  try {
    const gv = getConfig().gmgnTrade.gerbangV2;
    for (const chain of gv.chains) {
      const t0 = Date.now();
      const baris = hitungDaftarHijau(chain);
      const handles = baris.filter((b) => b.hijau).map((b) => b.handle);
      const merah = baris.filter((b) => b.merah).map((b) => b.handle);
      kvSet(`daftar_hijau_${chain}`, JSON.stringify({ pada: Date.now(), handles, merah, baris: [...baris.slice(0, 50), ...baris.filter((b) => b.merah && !baris.slice(0, 50).includes(b))] }));
      logger.info(`daftar hijau ${chain}: ${handles.length} hijau, ${merah.length} merah dari ${baris.length} (${Date.now() - t0} ms): hijau ${handles.slice(0, 12).join(", ")} | merah ${merah.join(", ")}`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "daftar hijau gagal");
  } finally {
    sedangJalan = false;
  }
}

/**
 * Handle hijau (boleh memicu live di mode hijau) dan merah (tidak boleh memicu live di mode apa pun) untuk chain ini, huruf kecil.
 * Merah = terbukti rugi dengan exit kita (hitungan segar ≤ 36 jam) ∪ daftarHijauBuang ∪ blokir global/per chain.
 */
export function daftarHijauEfektif(chain: string): { handles: Set<string>; merah: Set<string>; sumber: string } {
  const cfg = getConfig();
  const gv = cfg.gmgnTrade.gerbangV2;
  let dasar: string[] = gv.daftarHijauAwal[chain] ?? [];
  let merahHitung: string[] = [];
  let sumber = "awal (config)";
  try {
    const v = JSON.parse(kvGet(`daftar_hijau_${chain}`) ?? "null") as { pada: number; handles: string[]; merah?: string[] } | null;
    if (v && Array.isArray(v.handles) && Date.now() - v.pada < 36 * 3600e3) {
      if (v.handles.length >= 3) { dasar = v.handles; sumber = "hitungan data"; }
      else { dasar = [...new Set([...dasar, ...v.handles])]; sumber = "hitungan data (< 3) + awal"; }
      merahHitung = Array.isArray(v.merah) ? v.merah : [];
    }
  } catch { /* pakai awal */ }
  const buang = [...(gv.daftarHijauBuang[chain] ?? []), ...cfg.uji.handleBlokir, ...(cfg.uji.handleBlokirChain[chain] ?? [])].map(kecil);
  const merah = new Set([...merahHitung.map(kecil), ...buang]);
  for (const h of gv.daftarHijauTambah[chain] ?? []) merah.delete(kecil(h)); // tambah manusia mengalahkan merah hitungan
  const s = new Set(dasar.map(kecil));
  for (const h of gv.daftarHijauTambah[chain] ?? []) s.add(kecil(h));
  for (const h of merah) s.delete(h);
  return { handles: s, merah, sumber };
}

/** Teks untuk /hijau. */
export function ringkasDaftarHijau(): string {
  const gv = getConfig().gmgnTrade.gerbangV2;
  const baris: string[] = [`🟢 Daftar hijau gerbang live v2 (${gv.aktif ? "AKTIF" : "mati"})`];
  for (const chain of gv.chains) {
    const ef = daftarHijauEfektif(chain);
    const mode = gv.modeDaftarChain[chain] ?? "hijau";
    baris.push(`\n${chain.toUpperCase()} — mode ${mode === "merah" ? "MERAH (semua trader boleh kecuali merah)" : "HIJAU (hanya trader hijau)"}, sumber ${ef.sumber}`);
    baris.push(`  🔴 merah (${ef.merah.size}): ${[...ef.merah].join(", ") || "-"}`);
    baris.push(`  🟢 hijau (${ef.handles.size}): ${[...ef.handles].join(", ") || "-"}`);
    try {
      const v = JSON.parse(kvGet(`daftar_hijau_${chain}`) ?? "null") as { pada: number; baris: BarisHijau[] } | null;
      if (v) for (const b of v.baris.filter((x) => x.hijau || x.nPaper >= 3).slice(0, 12)) baris.push(`  ${b.hijau ? "✅" : "▫️"} ${b.handle}: ${b.alasan}`);
    } catch { /* abaikan */ }
  }
  return baris.join("\n");
}
