// 📈 PERFORMA SINYAL (5 Okt 2026, boss: "di web bisa ga kamu beri seperti ini … ada apinya … untuk showing performance scan bot ini" —
// acuan "AWS GMGN Signals": 🚀 5X · $TEXCAT · Called $30,637 · Peak $189,986 (6.20x) · Now · Elapsed 5m, dan 🏆 TOP 10 harian
// "214 signals today … 10 still above entry").
//
// Satu SINYAL = kartu sinyal pertama bot untuk (chain, CA) dalam 24 jam (kartu_log, jenis di config performaSinyal.jenis). Job
// `performa-sinyal` (30 dtk):
//   1. daftar  — kartu baru → baris sinyal_performa (kartu lanjutan CA yang sama ≤ 24 jam hanya menambah jenis_semua).
//   2. kutip   — DexScreener /tokens/v1 (30 CA/permintaan, pair likuiditas terbesar): sinyal ≤ 6 jam tiap 30 dtk, 6–24 jam tiap 5 mnt.
//                Harga call = kutipan pertama ≤ 3 mnt sesudah kartu. PUNCAK = min(bacaan sebelumnya, bacaan kini) — harus bertahan DUA
//                bacaan berturut (umpan DexScreener pernah 19× terlalu tinggi sekali baca; pelajaran live ROI). Kelipatan dari HARGA
//                (bukan MC) supaya suplai/FDV tidak mencampur.
//   3. isi balik — sinyal yang terlambat terdaftar (deploy pertama: 24 jam ke belakang) memakai lilin GMGN 5m (≤ 8 jam) / 15m:
//                harga call = penutupan lilin yang memuat waktu kartu, puncak = penutupan TERTINGGI sesudahnya (bukan sumbu atas).
//   4. tonggak — 2×/3×/5×/10×/20×/50×/100× dari puncak terkonfirmasi → sinyal_tonggak + siaran SSE (+ kartu Telegram bila topikTonggak diisi).
//   5. selesai — 24 jam sesudah sinyal: puncak & "kini" dibekukan (kini = harga di jam ke-24).
// Puncak ≠ untung yang bisa direalisasikan; angka ini performa SINYAL, bukan hasil dagang. Hanya data.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import type { Candle, Chain } from "../collectors/types.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchKlineOpenRentang } from "../collectors/gmgnOpen.js";
import { notifyPipa } from "../events.js";
import { REF_GMGN, slugGmgn } from "../util/gmgnTautan.js";
import { siarkan } from "../util/siaran.js";
import { isHostBanned } from "../util/http.js";
import { logger } from "../util/logger.js";

export const TONGGAK = [2, 3, 5, 10, 20, 50, 100] as const;
export const CHAIN_PERFORMA = ["solana", "bsc", "base", "robinhood"] as const;
const MNT = 60_000, JAM = 3_600_000, WIB = 7 * JAM;
const normCa = (chain: string, ca: string): string => (chain === "solana" ? ca : ca.toLowerCase());

export interface BarisPerforma {
  id: number; chain: string; ca: string; simbol: string | null; jenis: string; jenis_semua: string | null; kartu_id: number | null; pada: number;
  harga_call: number | null; mc_call: number | null; call_dari: string | null; harga_puncak: number | null; mc_puncak: number | null; puncak_pada: number | null;
  harga_kini: number | null; mc_kini: number | null; kini_pada: number | null; bacaan_terakhir: number | null; x_puncak: number | null; x_kini: number | null;
  tonggak: number; status: string; selesai_pada: number | null;
}

// ───────────────────────────── fungsi murni ─────────────────────────────
/** Tonggak tertinggi yang ≤ x (0 bila < 2×). */
export const tonggakDari = (x: number | null | undefined): number => { let t = 0; for (const m of TONGGAK) if ((x ?? 0) >= m) t = m; return t; };
/** 00.00 WIB hari ini (ms). */
export const awalHariWib = (now: number): number => Math.floor((now + WIB) / 86_400_000) * 86_400_000 - WIB;

/** Satu kutipan harga → kolom baru. Puncak naik hanya bila min(bacaan sebelumnya, kini) melewatinya (dua bacaan berturut). */
export function langkahHarga(r: Pick<BarisPerforma, "harga_call" | "harga_puncak" | "mc_puncak" | "puncak_pada" | "bacaan_terakhir" | "tonggak">, harga: number, mc: number | null, now: number) {
  const call = r.harga_call!;
  let hargaPuncak = r.harga_puncak ?? call, mcPuncak = r.mc_puncak, puncakPada = r.puncak_pada ?? now;
  const konf = r.bacaan_terakhir != null ? Math.min(r.bacaan_terakhir, harga) : null;
  if (konf !== null && konf > hargaPuncak) { hargaPuncak = konf; mcPuncak = mc !== null ? mc * (konf / harga) : mcPuncak; puncakPada = now; }
  const xPuncak = hargaPuncak / call, xKini = harga / call;
  const t = tonggakDari(xPuncak);
  return { harga_puncak: hargaPuncak, mc_puncak: mcPuncak, puncak_pada: puncakPada, harga_kini: harga, mc_kini: mc, kini_pada: now, bacaan_terakhir: harga,
    x_puncak: xPuncak, x_kini: xKini, tonggak: Math.max(r.tonggak, t), tonggakBaru: t > r.tonggak ? t : null };
}

/** Isi balik dari lilin (ts detik): harga call = penutupan lilin yang memuat waktu sinyal (atau lilin pertama sesudahnya), puncak =
 *  penutupan tertinggi sesudahnya, waktu tiap tonggak = lilin pertama yang menutup di atasnya. null bila tidak ada lilin. */
export function hitungIsiBalik(pada: number, lilin: Candle[], resolusiMenit: number) {
  const urut = [...lilin].filter((c) => c.close > 0).sort((a, b) => a.ts - b.ts);
  if (!urut.length) return null;
  let i0 = -1;
  for (let i = 0; i < urut.length; i++) if (urut[i]!.ts * 1000 <= pada) i0 = i;
  if (i0 === -1) i0 = 0;
  const call = urut[i0]!.close;
  let puncak = call, puncakPada = urut[i0]!.ts * 1000 + resolusiMenit * MNT;
  const waktuTonggak: Array<{ kelipatan: number; pada: number }> = [];
  for (let i = i0 + 1; i < urut.length; i++) {
    const c = urut[i]!, akhir = c.ts * 1000 + resolusiMenit * MNT;
    if (c.close > puncak) { puncak = c.close; puncakPada = akhir; }
    for (const m of TONGGAK) if (c.close / call >= m && !waktuTonggak.some((w) => w.kelipatan === m)) waktuTonggak.push({ kelipatan: m, pada: akhir });
  }
  return { hargaCall: call, hargaPuncak: puncak, puncakPada, hargaAkhir: urut[urut.length - 1]!.close, waktuTonggak };
}

export interface ItemPerforma {
  id: number; chain: string; ca: string; simbol: string | null; jenis: string; jenisSemua: string[]; waktu: number; waktuIso: string;
  mcCall: number | null; mcPuncak: number | null; mcKini: number | null; xPuncak: number | null; xKini: number | null;
  puncakPada: number | null; menitKePuncak: number | null; kiniPada: number | null; status: string; callDari: string | null; tonggak: number;
  tautan: { gmgn: string; dexscreener: string };
}
export function bentukItem(r: BarisPerforma): ItemPerforma {
  let semua: string[] = [r.jenis];
  try { const j = JSON.parse(r.jenis_semua ?? "[]") as unknown; if (Array.isArray(j) && j.length) semua = j.map(String); } catch { /* json rusak */ }
  return {
    id: r.id, chain: r.chain, ca: r.ca, simbol: r.simbol, jenis: r.jenis, jenisSemua: semua, waktu: r.pada, waktuIso: new Date(r.pada).toISOString(),
    mcCall: r.mc_call, mcPuncak: r.mc_puncak, mcKini: r.mc_kini, xPuncak: r.x_puncak, xKini: r.x_kini, puncakPada: r.puncak_pada,
    menitKePuncak: r.puncak_pada ? Math.max(0, Math.round((r.puncak_pada - r.pada) / MNT)) : null, kiniPada: r.kini_pada, status: r.status, callDari: r.call_dari, tonggak: r.tonggak,
    tautan: { gmgn: `https://gmgn.ai/${slugGmgn(r.chain)}/token/${REF_GMGN}_${r.ca}`, dexscreener: `https://dexscreener.com/${r.chain}/${r.ca}` },
  };
}
const median = (a: number[]): number | null => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
/** Ringkasan + TOP N (urut kelipatan puncak). Hanya sinyal terukur (punya harga call) yang masuk hitungan kelipatan. */
export function ringkasPerforma(rows: BarisPerforma[], topN = 10) {
  const terukur = rows.filter((r) => r.harga_call && r.x_puncak != null);
  const xs = terukur.map((r) => r.x_puncak!);
  const ringkas = {
    nSinyal: rows.length, nTerukur: terukur.length,
    n2x: xs.filter((x) => x >= 2).length, n3x: xs.filter((x) => x >= 3).length, n5x: xs.filter((x) => x >= 5).length, n10x: xs.filter((x) => x >= 10).length,
    nDiAtasHargaSinyal: terukur.filter((r) => (r.x_kini ?? 0) > 1).length,
    pct2x: terukur.length ? (xs.filter((x) => x >= 2).length / terukur.length) * 100 : null,
    medianXPuncak: median(xs), xPuncakTertinggi: xs.length ? Math.max(...xs) : null,
  };
  const top = [...terukur].sort((a, b) => b.x_puncak! - a.x_puncak! || b.pada - a.pada).slice(0, topN).map(bentukItem);
  return { ringkas, top };
}

// ───────────────────────────── kartu Telegram (opsional) ─────────────────────────────
const usd = (x: number | null): string => (x == null || !Number.isFinite(x) ? "?" : "$" + Math.round(x).toLocaleString("en-US"));
const lama = (ms: number): string => { const m = Math.max(0, Math.round(ms / MNT)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${Math.floor(m / 1440)}d`; };
export function susunKartuTonggak(it: ItemPerforma, kelipatan: number, now: number): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return [
    `🚀 <b>${kelipatan}X · $${esc(String(it.simbol ?? "?"))}</b> · ${esc(it.jenis)} · ${it.chain.toUpperCase()}`,
    `<pre>Sinyal  ${usd(it.mcCall)}\nPuncak  ${usd(it.mcPuncak)}  (${(it.xPuncak ?? 0).toFixed(2)}x)\nKini    ${usd(it.mcKini)}  (${(it.xKini ?? 0).toFixed(2)}x)\nWaktu   ${lama(now - it.waktu)}</pre>`,
    `<code>${it.ca}</code>`, it.tautan.gmgn, "<i>Performa sinyal bot — DATA, bukan saran beli.</i>",
  ].join("\n");
}

// ───────────────────────────── job ─────────────────────────────
const KURSOR = "performa_sinyal_kursor";
const JEDA_ISI = "performa_isi_jeda_sampai";
type Kutipan = { harga: number; mc: number | null; simbol: string | null };
async function kutipDs(chain: string, cas: string[]): Promise<Map<string, Kutipan>> {
  const out = new Map<string, Kutipan>();
  if (!cas.length) return out;
  const pairs = await fetchPairsForTokens(chain as Chain, cas, 10_000);
  for (const p of pairs) if (p.priceUsd && p.priceUsd > 0) out.set(normCa(chain, p.address), { harga: p.priceUsd, mc: p.mcapUsd && p.mcapUsd > 0 ? p.mcapUsd : null, simbol: p.symbol ?? null });
  return out;
}

type BarisKartu = { id: number; pada: number; jenis: string; chain: string; ca: string; simbol: string | null };
/** Kartu → sinyal: kartu lanjutan CA yang sama dalam (pada − 24 j, pada] hanya menambah jenis_semua. */
function daftarkanKartu(db: Database.Database, kartu: BarisKartu[], now: number): number {
  const cari = db.prepare("SELECT id, jenis_semua FROM sinyal_performa WHERE chain = ? AND ca = ? AND pada > ? AND pada <= ? ORDER BY pada DESC LIMIT 1");
  const tambah = db.prepare("INSERT OR IGNORE INTO sinyal_performa (chain, ca, simbol, jenis, jenis_semua, kartu_id, pada, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const ubahJenis = db.prepare("UPDATE sinyal_performa SET jenis_semua = ?, simbol = COALESCE(simbol, ?) WHERE id = ?");
  let n = 0;
  for (const k of kartu) {
    if (!(CHAIN_PERFORMA as readonly string[]).includes(k.chain)) continue;
    const ca = normCa(k.chain, k.ca);
    const ada = cari.get(k.chain, ca, k.pada - 24 * JAM, k.pada) as { id: number; jenis_semua: string | null } | undefined;
    if (ada) {
      let s: string[] = [];
      try { s = JSON.parse(ada.jenis_semua ?? "[]") as string[]; } catch { /* rusak */ }
      if (!s.includes(k.jenis)) ubahJenis.run(JSON.stringify([...s, k.jenis]), k.simbol, ada.id);
      continue;
    }
    n += tambah.run(k.chain, ca, k.simbol, k.jenis, JSON.stringify([k.jenis]), k.id, k.pada, now - k.pada <= 3 * MNT ? "baru" : "isi_balik").changes;
  }
  return n;
}
/** 1b. SEKALI: kartu yang lebih tua dari sinyal pertama yang terdaftar (s.d. isiBalikHari ke belakang; log kartu mulai 3 Okt 2026) → isi_balik. */
export function daftarkanSinyalLama(db: Database.Database, now: number): number {
  if (kvGet("performa_isi_lama") === "selesai") return 0;
  const cfg = getConfig().performaSinyal;
  const awal = (db.prepare("SELECT MIN(pada) m FROM sinyal_performa").get() as { m: number | null }).m ?? now;
  const kursor = Number(kvGet("performa_isi_lama") ?? 0);
  const kartu = db.prepare(`SELECT id, pada, jenis, chain, ca, simbol FROM kartu_log WHERE id > ? AND pada > ? AND pada < ? AND ca IS NOT NULL AND chain IS NOT NULL
    AND jenis IN (${cfg.jenis.map(() => "?").join(",")}) ORDER BY id LIMIT 500`).all(kursor, now - cfg.isiBalikHari * 24 * JAM, awal, ...cfg.jenis) as BarisKartu[];
  let n = 0;
  db.transaction(() => {
    n = daftarkanKartu(db, kartu, now);
    kvSet("performa_isi_lama", kartu.length >= 500 ? String(kartu[kartu.length - 1]!.id) : "selesai");
  })();
  return n;
}

/** 1. Kartu baru → sinyal. Jalan pertama: 24 jam ke belakang (status isi_balik). */
export function daftarkanSinyal(db: Database.Database, now: number): number {
  const cfg = getConfig().performaSinyal;
  const kursor = Number(kvGet(KURSOR) ?? 0);
  const jenis = cfg.jenis;
  const kartu = db.prepare(`SELECT id, pada, jenis, chain, ca, simbol FROM kartu_log WHERE id > ? AND pada > ? AND ca IS NOT NULL AND chain IS NOT NULL
    AND jenis IN (${jenis.map(() => "?").join(",")}) ORDER BY id LIMIT 500`).all(kursor, now - 24 * JAM, ...jenis) as BarisKartu[];
  const akhir = (db.prepare("SELECT MAX(id) m FROM kartu_log").get() as { m: number | null }).m ?? kursor;
  let n = 0;
  db.transaction(() => {
    n = daftarkanKartu(db, kartu, now);
    // batch penuh → kursor di kartu terakhir yang dibaca (sisanya tick berikut); selain itu lompat ke kartu terbaru (jenis lain tidak perlu dibaca)
    kvSet(KURSOR, String(Math.max(kursor, kartu.length >= 500 ? kartu[kartu.length - 1]!.id : akhir)));
  })();
  return n;
}

function catatTonggak(db: Database.Database, r: BarisPerforma, kelipatan: number, pada: number, xPuncak: number, siar: boolean): void {
  const ins = db.prepare("INSERT OR IGNORE INTO sinyal_tonggak (performa_id, pada, kelipatan, x_puncak) VALUES (?, ?, ?, ?)").run(r.id, pada, kelipatan, xPuncak);
  if (!siar || !ins.changes) return;
  siarkan({ jenis: "tonggak", id: Number(ins.lastInsertRowid), pada, chain: r.chain, ca: r.ca, kelipatan });
  const topik = getConfig().performaSinyal.topikTonggak;
  if (topik && kelipatan >= getConfig().performaSinyal.tonggakMinKartu) {
    const baru = db.prepare("SELECT * FROM sinyal_performa WHERE id = ?").get(r.id) as BarisPerforma;
    notifyPipa(topik, susunKartuTonggak(bentukItem(baru), kelipatan, pada));
  }
}

/** 2. Kutip harga sinyal yang jatuh tempo. */
export async function kutipSinyal(db: Database.Database, now: number, kutip = kutipDs): Promise<number> {
  const rows = db.prepare("SELECT * FROM sinyal_performa WHERE status IN ('baru', 'aktif') AND pada > ? ORDER BY pada DESC").all(now - 24 * JAM) as BarisPerforma[];
  const tempo = rows.filter((r) => r.status === "baru" || !r.kini_pada || now - r.kini_pada >= (now - r.pada < 6 * JAM ? 25_000 : 5 * MNT));
  const perChain = new Map<string, BarisPerforma[]>();
  for (const r of tempo) (perChain.get(r.chain) ?? perChain.set(r.chain, []).get(r.chain)!).push(r);
  const ubah = db.prepare(`UPDATE sinyal_performa SET simbol = COALESCE(simbol, @simbol), harga_call = @harga_call, mc_call = @mc_call, call_dari = @call_dari,
    harga_puncak = @harga_puncak, mc_puncak = @mc_puncak, puncak_pada = @puncak_pada, harga_kini = @harga_kini, mc_kini = @mc_kini, kini_pada = @kini_pada,
    bacaan_terakhir = @bacaan_terakhir, x_puncak = @x_puncak, x_kini = @x_kini, tonggak = @tonggak, status = @status WHERE id = @id`);
  const ubahStatus = db.prepare("UPDATE sinyal_performa SET status = ? WHERE id = ?");
  let n = 0;
  for (const [chain, daftar] of perChain) {
    let q: Map<string, Kutipan>;
    try { q = await kutip(chain, [...new Set(daftar.map((r) => r.ca))]); } catch (err) { logger.debug({ err: String(err), chain }, "performa: kutipan gagal"); continue; }
    for (const r of daftar) {
      const k = q.get(r.ca);
      if (!k) {
        if (r.status === "baru" && now - r.pada > 30 * MNT) ubahStatus.run("tanpa_data", r.id);
        continue;
      }
      if (r.status === "baru") {
        if (now - r.pada > 3 * MNT) { ubahStatus.run("isi_balik", r.id); continue; } // terlambat dikutip → harga call dari lilin
        ubah.run({ id: r.id, simbol: k.simbol, harga_call: k.harga, mc_call: k.mc, call_dari: "live", harga_puncak: k.harga, mc_puncak: k.mc, puncak_pada: now,
          harga_kini: k.harga, mc_kini: k.mc, kini_pada: now, bacaan_terakhir: k.harga, x_puncak: 1, x_kini: 1, tonggak: 0, status: "aktif" });
        n++; continue;
      }
      const s = langkahHarga(r, k.harga, k.mc, now);
      ubah.run({ id: r.id, simbol: k.simbol, harga_call: r.harga_call, mc_call: r.mc_call, call_dari: r.call_dari, harga_puncak: s.harga_puncak, mc_puncak: s.mc_puncak,
        puncak_pada: s.puncak_pada, harga_kini: s.harga_kini, mc_kini: s.mc_kini, kini_pada: s.kini_pada, bacaan_terakhir: s.bacaan_terakhir, x_puncak: s.x_puncak,
        x_kini: s.x_kini, tonggak: s.tonggak, status: "aktif" });
      if (s.tonggakBaru) catatTonggak(db, r, s.tonggakBaru, now, s.x_puncak, true);
      n++;
    }
  }
  return n;
}

/** 3. Isi balik dari lilin GMGN (maks `maks` per tick; terbaru dulu). Sinyal > 24 jam: hanya jendela 24 jam sesudah sinyal (kini = jam ke-24)
 *  lalu langsung "selesai". MC = harga × suplai dari kutipan DexScreener kini (satu permintaan per chain per tick). */
export async function isiBalikSinyal(db: Database.Database, now: number, maks: number,
  ambilLilin: (chain: string, ca: string, res: "5m" | "15m", dari: number, ke: number) => Promise<Candle[]> = (c, a, res, d, k) => fetchKlineOpenRentang(c as Chain, a, res, d, k, 10 * MNT),
  kutip = kutipDs): Promise<number> {
  const hari = getConfig().performaSinyal.isiBalikHari;
  const rows = db.prepare("SELECT * FROM sinyal_performa WHERE status = 'isi_balik' AND pada > ? ORDER BY pada DESC LIMIT ?").all(now - hari * 24 * JAM, maks) as BarisPerforma[];
  const ubah = db.prepare(`UPDATE sinyal_performa SET simbol = COALESCE(simbol, ?), harga_call = ?, mc_call = ?, call_dari = ?, harga_puncak = ?, mc_puncak = ?, puncak_pada = ?,
    harga_kini = ?, mc_kini = ?, kini_pada = ?, bacaan_terakhir = ?, x_puncak = ?, x_kini = ?, tonggak = ?, status = ?, selesai_pada = ? WHERE id = ?`);
  const kutipan = new Map<string, Kutipan>();
  for (const chain of new Set(rows.map((r) => r.chain))) {
    try { for (const [ca, k] of await kutip(chain, [...new Set(rows.filter((r) => r.chain === chain).map((r) => r.ca))])) kutipan.set(chain + "|" + ca, k); } catch { /* kutipan opsional */ }
  }
  let n = 0;
  for (const r of rows) {
    // 5 Okt 2026: isi balik 6/tick memicu RATE_LIMIT_BANNED GMGN (dipakai banyak job lain) dan jawaban kosong saat diblokir dulu
    // dicatat "tanpa_data". Kini: berhenti begitu host diblokir, jeda 5 mnt, baris tetap di antrean.
    if (isHostBanned("openapi.gmgn.ai")) { kvSet(JEDA_ISI, String(now + 5 * MNT)); break; }
    const lewat = now - r.pada > 24 * JAM, ujung = lewat ? r.pada + 24 * JAM : now;
    const res = !lewat && now - r.pada <= 8 * JAM ? "5m" : "15m", resMenit = res === "5m" ? 5 : 15;
    let lilin: Candle[] = [];
    try { lilin = await ambilLilin(r.chain, r.ca, res, r.pada - resMenit * MNT, ujung); } catch (err) { logger.debug({ err: String(err), ca: r.ca }, "performa: lilin gagal"); }
    const h = hitungIsiBalik(r.pada, lilin.filter((c) => c.ts * 1000 <= ujung), resMenit);
    if (!h && isHostBanned("openapi.gmgn.ai")) { kvSet(JEDA_ISI, String(now + 5 * MNT)); break; } // kosong karena diblokir, bukan tanpa data
    if (!h) { db.prepare("UPDATE sinyal_performa SET status = 'tanpa_data' WHERE id = ?").run(r.id); continue; }
    const k = kutipan.get(r.chain + "|" + r.ca);
    const hargaKini = lewat ? h.hargaAkhir : k?.harga ?? h.hargaAkhir;
    const suplai = k?.mc && k.harga ? k.mc / k.harga : null; // MC = harga × suplai beredar (dari kutipan kini)
    const mc = (p: number) => (suplai ? p * suplai : null);
    const xPuncak = h.hargaPuncak / h.hargaCall, t = tonggakDari(xPuncak);
    ubah.run(k?.simbol ?? null, h.hargaCall, mc(h.hargaCall), "lilin" + res, h.hargaPuncak, mc(h.hargaPuncak), h.puncakPada, hargaKini, mc(hargaKini), lewat ? ujung : now, hargaKini,
      xPuncak, hargaKini / h.hargaCall, t, lewat ? "selesai" : "aktif", lewat ? now : null, r.id);
    // tonggak lama dicatat dengan waktunya sendiri, TANPA siaran/kartu (bukan peristiwa baru)
    const tertinggi = h.waktuTonggak.filter((w) => w.kelipatan <= t).sort((a, b) => b.kelipatan - a.kelipatan)[0];
    if (tertinggi) catatTonggak(db, r, tertinggi.kelipatan, tertinggi.pada, xPuncak, false);
    n++;
  }
  return n;
}

/** Job `performa-sinyal`. */
export async function performaSinyalTick(now = Date.now()): Promise<void> {
  const cfg = getConfig().performaSinyal;
  if (!cfg.aktif) return;
  const db = getDb();
  // 5 Okt 2026: versi pertama menutup baris isi_balik > 24 jam TANPA harga → kembalikan ke antrean isi balik (kueri murah, berindeks status)
  db.prepare("UPDATE sinyal_performa SET status = 'isi_balik', selesai_pada = NULL WHERE status = 'selesai' AND harga_call IS NULL").run();
  const nDaftar = daftarkanSinyal(db, now) + daftarkanSinyalLama(db, now);
  const nKutip = await kutipSinyal(db, now);
  // sekali: baris yang tertandai tanpa_data saat GMGN memblokir (versi 5 Okt pagi) dikembalikan ke antrean isi balik
  if (kvGet("performa_pulih_blokir") !== "1") {
    db.prepare("UPDATE sinyal_performa SET status = 'isi_balik' WHERE status = 'tanpa_data' AND harga_call IS NULL").run();
    kvSet("performa_pulih_blokir", "1");
  }
  const nBalik = Number(kvGet(JEDA_ISI) ?? 0) > now ? 0 : await isiBalikSinyal(db, now, cfg.isiBalikPerTick);
  const nSelesai = db.prepare("UPDATE sinyal_performa SET status = 'selesai', selesai_pada = ? WHERE status = 'aktif' AND pada <= ?").run(now, now - 24 * JAM).changes
    + db.prepare("UPDATE sinyal_performa SET status = 'tanpa_data' WHERE status = 'baru' AND pada <= ?").run(now - 24 * JAM).changes;
  if (nDaftar || nBalik || nSelesai) logger.debug({ nDaftar, nKutip, nBalik, nSelesai }, "performa sinyal");
}

// ───────────────────────────── baca (dashboard & API) ─────────────────────────────
export type PeriodePerforma = "hari" | "24j" | "7h";
export function sejakPeriode(p: PeriodePerforma, now: number): number { return p === "hari" ? awalHariWib(now) : now - (p === "24j" ? 24 : 7 * 24) * JAM; }
export function bacaPerforma(o: { periode: PeriodePerforma; chain?: string; jenis?: string; limit?: number }, db: Database.Database = getDb(), now = Date.now()) {
  const sejak = sejakPeriode(o.periode, now);
  const syarat = ["pada >= ?", "status <> 'tanpa_data'"], nilai: unknown[] = [sejak];
  if (o.chain) { syarat.push("chain = ?"); nilai.push(o.chain); }
  if (o.jenis) { syarat.push("instr(jenis_semua, ?) > 0"); nilai.push(`"${o.jenis}"`); }
  const rows = db.prepare(`SELECT * FROM sinyal_performa WHERE ${syarat.join(" AND ")} ORDER BY pada DESC`).all(...nilai) as BarisPerforma[];
  const { ringkas, top } = ringkasPerforma(rows, 10);
  const tonggak = db.prepare(`SELECT t.id tid, t.pada tpada, t.kelipatan, p.* FROM sinyal_tonggak t JOIN sinyal_performa p ON p.id = t.performa_id
    WHERE t.pada >= ?${o.chain ? " AND p.chain = ?" : ""}${o.jenis ? " AND instr(p.jenis_semua, ?) > 0" : ""} ORDER BY t.pada DESC LIMIT 30`)
    .all(...[sejak, ...(o.chain ? [o.chain] : []), ...(o.jenis ? [`"${o.jenis}"`] : [])]) as Array<BarisPerforma & { tid: number; tpada: number; kelipatan: number }>;
  return {
    pada: now, periode: o.periode, sejak, ringkas, top,
    tonggak: tonggak.map((t) => ({ idTonggak: t.tid, waktuTonggak: t.tpada, kelipatan: t.kelipatan, ...bentukItem(t) })),
    semua: rows.slice(0, Math.max(0, Math.min(500, o.limit ?? 0))).map(bentukItem),
    nIsiBalik: rows.filter((r) => r.status === "isi_balik").length,
  };
}
/** Satu tonggak (SSE). */
export function bacaTonggak(id: number, db: Database.Database = getDb()) {
  const t = db.prepare("SELECT t.id tid, t.pada tpada, t.kelipatan, p.* FROM sinyal_tonggak t JOIN sinyal_performa p ON p.id = t.performa_id WHERE t.id = ?").get(id) as (BarisPerforma & { tid: number; tpada: number; kelipatan: number }) | undefined;
  return t ? { idTonggak: t.tid, waktuTonggak: t.tpada, kelipatan: t.kelipatan, ...bentukItem(t) } : null;
}
