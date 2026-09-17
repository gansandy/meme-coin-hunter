// REKONSILIASI POSISI PAPER (17 Sep 2026) — "kenapa paper +$3.558 padahal riset bilang ikut alert RUGI?"
//
// Tabel `positions` mencatat +$3.558 atas 3.586 posisi pada jendela yang sama ketika riset independen
// (docs/riset/SINTESIS.md, hasil-a…h, pustaka src2/alat/lib-bt.ts dengan fee nyata) menyimpulkan bahwa mengikuti
// alert KOL RUGI setelah biaya. Selisihnya bukan karena strateginya beda — melainkan karena PENGISIANNYA beda:
//
//   • harga masuk paper = harga token yang tersimpan saat alert diproses (DexScreener/pool, bisa basi beberapa
//     menit) — riset selalu memakai snapshot PERTAMA ≥ waktu sinyal + 45 dtk, jadi paper sering membeli di harga
//     sebelum gerakan yang memicu alert;
//   • TP paper terisi di LEVEL (lantai target × 0,98) begitu candle/​dua tik menyentuhnya, walau harga di snapshot
//     berikutnya jauh di bawah level itu — riset hanya mengisi TP bila ada snapshot yang benar-benar ≥ level;
//   • SL/trailing paper terisi di min(level, harga, last look) tetapi pemicunya candle penutupan, jadi penembusan
//     dalam sering tidak terbaca; riset mengisi SL di harga TERBURUK yang terlihat;
//   • model fee paper (slippage dasar 1 %) lebih murah dari model riset (slippage 1,5 % + fee per chain).
//
// Modul ini menilai ULANG posisi paper yang sudah tutup memakai aturan lib-bt, TANPA mengubah tabel apa pun:
// entri = snapshot pertama ≥ opened_at + jeda, rencana exit = rencana posisi itu sendiri (sl_pct, tp_json,
// trailing_pct), jendela = sampai closed_at, fee = FEE_DEFAULT lib-bt per chain, SL diisi di min(level, harga).
// Posisi yang tidak bisa diverifikasi (tanpa jalur snapshot, atau sudah ditandai "DIBATALKAN (data)") dihitung
// min(paper, 0): untungnya tidak diakui, ruginya tetap dihitung.
//
// Gerbang paper → live (edgeTrader.ptSiapTick) memakai angka KONSERVATIF ini; paper asli tetap ditampilkan di
// kartu sebagai pembanding.
//
// PERBAIKAN 17 Sep 2026 (riset S, review Astra §2): versi lama menjual posisi di harga SEBELUM data putus, padahal
// gap baru terlihat pada snapshot sesudahnya — pengetahuan masa depan, dan nama "konservatif" tidak otomatis berarti
// bebas bias. Kebijakan sekarang sama dengan `lib-bt.ts`: posisi ditandai `unresolved`, sisa dilepas di quote PERTAMA
// SESUDAH gap (`kons`), dan `konsStres` mencatat skenario sisa −100 %. Ambang gap tetap 15 menit seperti semula
// (`GAP_REKON_DETIK`) supaya yang berubah hanya ARAH penilaian, bukan ambangnya. PERLU DEPLOY ke server.
import type Database from "better-sqlite3";
import { FEE_DEFAULT, type Fee } from "../alat/lib-bt.js";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";

export interface Snap { ts: number; p: number }
export interface TpRekon { naikPct: number; jualPorsi: number }
export interface RencanaRekon { slPct: number | null; tp: TpRekon[]; trailPct: number | null }

export interface HasilRekon {
  id: number;
  chain: string;
  varian: string | null;
  ok: boolean;           // true = benar-benar dinilai ulang dari snapshot
  alasan: string;        // kenapa tidak ok, atau alasan keluar hasil simulasi
  paper: number;         // realized_pnl_usd apa adanya
  kons: number;          // PnL konservatif (aturan lib-bt)
  konsEntriPaper: number; // PnL konservatif TAPI memakai harga masuk paper (untuk memisahkan sebab)
  invested: number;
  hargaPaper: number | null;
  hargaSnap: number | null;
  nSnap: number;
  unresolved: boolean;   // data putus saat posisi terbuka → dilepas di quote pertama sesudah gap
  konsStres: number;     // skenario stres: sisa saat gap dinilai −100 %
  eksposur: number;      // nilai USD sisa posisi pada quote terakhir sebelum gap
}

/** Ambang "data putus" rekonsiliasi paper (detik). 15 menit, seperti versi pertama modul ini. */
export const GAP_REKON_DETIK = 15 * 60;

interface BarisPos {
  id: number; token_id: number; opened_at: number; closed_at: number | null; status: string;
  close_reason: string | null; invested_usd: number; realized_pnl_usd: number; avg_entry_price: number | null;
  sl_pct: number | null; trailing_pct: number | null; tp_json: string | null; chain: string | null;
}

const JAM_MAKS_DEFAULT = 72; // batas jendela penilaian ulang supaya pembacaan snapshot tidak meledak

/**
 * Simulasi satu posisi dengan aturan lib-bt, digeneralkan ke tangga TP posisi paper.
 * SL diisi di min(level, harga snapshot) — harga TERBURUK; TP hanya terisi bila ada snapshot ≥ level;
 * trailing baru aktif setelah TP pertama (sama seperti lib-bt); sisa dijual di snapshot terakhir jendela.
 */
export function simulasiKonservatif(
  s: Snap[], i0: number, r: RencanaRekon, modal: number, fee: Fee, hargaMasukPaksa?: number, gapMaksDetik = GAP_REKON_DETIK,
): { net: number; alasan: string; hargaMasuk: number; unresolved: boolean; netStres: number; eksposur: number } {
  const hargaMasuk = hargaMasukPaksa && hargaMasukPaksa > 0 ? hargaMasukPaksa : s[i0]!.p * (1 + fee.slip);
  let sisa = (modal - modal * fee.pct - fee.tetap) / hargaMasuk;
  let kas = 0, puncak = hargaMasuk, tpSelesai = 0;
  const jual = (h: number, porsi: number): void => {
    const q = sisa * porsi;
    if (q <= 0) return;
    kas += q * h * (1 - fee.slip) * (1 - fee.pct) - fee.tetap;
    sisa -= q;
  };
  const slAwal = r.slPct === null ? null : hargaMasuk * (1 - r.slPct / 100);
  const selesai = (alasan: string) => ({ net: kas - modal, alasan, hargaMasuk, unresolved: false, netStres: kas - modal, eksposur: 0 });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > gapMaksDetik * 1000) {
      // CACAT 1 (review Astra §2, sama seperti lib-bt): JANGAN menjual mundur di harga sebelum gap — gap baru terlihat
      // di snapshot sesudahnya. Kebijakan tetap: posisi `unresolved`, sisa dilepas di quote PERTAMA sesudah gap;
      // `netStres` mencatat versi sisa −100 %, `eksposur` = nilai sisa pada quote terakhir sebelum gap.
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1);
      return { net: kas - modal, alasan: "unresolved (gap data)", hargaMasuk, unresolved: true, netStres: kasSebelum - modal, eksposur };
    }
    const slH = r.trailPct !== null && tpSelesai > 0
      ? Math.max(hargaMasuk, puncak * (1 - r.trailPct / 100))
      : slAwal;
    if (slH !== null && p <= slH) { jual(Math.min(p, slH), 1); return selesai(tpSelesai > 0 ? "trailing" : "SL"); }
    while (tpSelesai < r.tp.length) {
      const tp = r.tp[tpSelesai]!;
      const target = hargaMasuk * (1 + tp.naikPct / 100);
      if (p < target) break;
      jual(Math.min(p, target), tp.jualPorsi); // p ≥ target → terisi PERSIS di level, tidak lebih baik
      tpSelesai++;
    }
    if (sisa <= 0) return selesai("TP habis");
    if (p > puncak) puncak = p;
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return selesai("akhir jendela");
}

/** Rencana exit sebuah posisi paper dari kolomnya sendiri (sl_pct, tp_json, trailing_pct). */
export function rencanaDariPosisi(row: { sl_pct: number | null; tp_json: string | null; trailing_pct: number | null }): RencanaRekon {
  let tp: TpRekon[] = [];
  if (row.tp_json) {
    try {
      const raw = JSON.parse(row.tp_json) as Array<{ naikPct?: number; jualPorsi?: number }>;
      tp = raw
        .filter((t) => typeof t.naikPct === "number" && typeof t.jualPorsi === "number" && t.naikPct > 0 && t.jualPorsi > 0)
        .map((t) => ({ naikPct: t.naikPct!, jualPorsi: Math.min(1, t.jualPorsi!) }));
    } catch { tp = []; }
  }
  return { slPct: row.sl_pct, tp, trailPct: row.trailing_pct };
}

const cache = new Map<number, HasilRekon>();
/** Buang cache (dipakai uji; posisi yang sudah tutup tidak pernah berubah lagi di produksi). */
export function bersihkanCacheRekon(): void { cache.clear(); }

export interface OpsiRekon {
  db?: Database.Database;
  jedaDetik?: number;
  jamMaks?: number;
  fee?: Fee;           // ganti model biaya (dipakai skrip diagnosa untuk memisahkan sebab "fee")
  tanpaCache?: boolean;
}

/**
 * Nilai ulang SATU posisi paper yang sudah tutup dengan aturan lib-bt. Tidak menulis apa pun.
 * Posisi tak terverifikasi (tanpa jalur snapshot / "DIBATALKAN (data)") → kons = min(paper, 0).
 */
export function pnlKonservatifPosisi(posId: number, opsi?: OpsiRekon): HasilRekon {
  const pakaiCache = !opsi?.tanpaCache && !opsi?.db && !opsi?.fee;
  if (pakaiCache) { const c = cache.get(posId); if (c) return c; }
  const db = opsi?.db ?? getDb();
  const row = db.prepare(
    `SELECT p.id, p.token_id, p.opened_at, p.closed_at, p.status, p.close_reason, p.invested_usd, p.realized_pnl_usd,
            p.avg_entry_price, p.sl_pct, p.trailing_pct, p.tp_json, t.chain
       FROM positions p LEFT JOIN tokens t ON t.id = p.token_id WHERE p.id = ?`,
  ).get(posId) as BarisPos | undefined;
  const varian = (db.prepare("SELECT value FROM kv WHERE key = ?").get(`varian_posisi_${posId}`) as { value: string } | undefined)?.value ?? null;
  const dasar = (h: Partial<HasilRekon>): HasilRekon => ({
    id: posId, chain: row?.chain ?? "?", varian, ok: false, alasan: "?", paper: row?.realized_pnl_usd ?? 0, kons: 0,
    konsEntriPaper: 0, invested: row?.invested_usd ?? 0, hargaPaper: row?.avg_entry_price ?? null, hargaSnap: null, nSnap: 0,
    unresolved: false, konsStres: 0, eksposur: 0, ...h,
  });
  const simpan = (h: HasilRekon): HasilRekon => {
    if (pakaiCache && row && row.status !== "OPEN") { if (cache.size > 20_000) cache.clear(); cache.set(posId, h); }
    return h;
  };

  if (!row) return dasar({ alasan: "posisi tidak ada" });
  const paper = row.realized_pnl_usd ?? 0;
  if (row.status === "OPEN") return dasar({ alasan: "masih terbuka", kons: 0, konsEntriPaper: 0 });
  if (!(row.invested_usd > 0)) return simpan(dasar({ ok: true, alasan: "tidak pernah terisi", kons: 0, konsEntriPaper: 0 }));
  const takVerif = (alasan: string) => simpan(dasar({ alasan, kons: Math.min(paper, 0), konsEntriPaper: Math.min(paper, 0), konsStres: Math.min(paper, 0) }));
  if ((row.close_reason ?? "").startsWith("DIBATALKAN")) return takVerif("dibatalkan (data)");
  if (!row.chain) return takVerif("token tidak dikenal");

  const jeda = (opsi?.jedaDetik ?? getConfig().pt.jedaDetik) * 1000;
  const jamMaks = opsi?.jamMaks ?? JAM_MAKS_DEFAULT;
  const akhir = Math.min(row.closed_at ?? row.opened_at + jamMaks * 3600e3, row.opened_at + jamMaks * 3600e3);
  const s = db.prepare(
    "SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
  ).all(row.token_id, row.opened_at - 60e3, akhir + 60e3) as Snap[];
  const i0 = s.findIndex((x) => x.ts >= row.opened_at + jeda);
  // CACAT 2 (Astra §2): jangan menuntut jalur BERTAHAN sekian snapshot sesudah entry — itu seleksi jalur yang selamat.
  if (i0 < 0) return takVerif(`tanpa jalur snapshot (${s.length} titik)`);

  const fee = opsi?.fee ?? FEE_DEFAULT[row.chain] ?? FEE_DEFAULT.solana!;
  const rencana = rencanaDariPosisi(row);
  const h = simulasiKonservatif(s, i0, rencana, row.invested_usd, fee);
  const hPaper = row.avg_entry_price && row.avg_entry_price > 0
    ? simulasiKonservatif(s, i0, rencana, row.invested_usd, fee, row.avg_entry_price).net
    : h.net;
  return simpan(dasar({
    ok: true, alasan: h.alasan, kons: h.net, konsEntriPaper: hPaper,
    hargaSnap: h.hargaMasuk, nSnap: s.length - i0,
    unresolved: h.unresolved, konsStres: h.netStres, eksposur: h.eksposur,
  }));
}

/**
 * Model biaya "skenario putaran" (17 Sep 2026, varian SC): total `pctPutaran` % untuk SATU putaran penuh
 * beli+jual, tanpa slippage dan tanpa biaya tetap. Dipakai untuk menjawab pertanyaan user "kalau fee-nya
 * 3 % saja, apakah scalping berputar jadi untung?" — jadi hasilnya bisa dibandingkan langsung dengan fee nyata
 * (yang untuk modal $8 didominasi biaya TETAP per transaksi, bukan persentase).
 */
export const feeSkenario = (pctPutaran: number): Fee => ({ pct: pctPutaran / 200, tetap: 0, slip: 0 });

export interface StatBiaya { n: number; menang: number; kons: number; paper: number; takVerif: number; inv: number }
/**
 * Posisi paper TERTUTUP sebuah varian dalam `jam` terakhir, dinilai ulang konservatif DUA KALI:
 * dengan fee nyata per chain (FEE_DEFAULT) dan dengan skenario fee putaran `pctPutaran` %.
 */
export function statVarianDuaBiaya(
  varian: string, jam: number, pctPutaran: number, db: Database.Database = getDb(), kini = Date.now(),
): { nyata: StatBiaya; skenario: StatBiaya } {
  const kosong = (): StatBiaya => ({ n: 0, menang: 0, kons: 0, paper: 0, takVerif: 0, inv: 0 });
  const nyata = kosong(), skenario = kosong();
  let rows: Array<{ id: number; pnl: number; inv: number }> = [];
  try {
    rows = db.prepare(
      `SELECT p.id, p.realized_pnl_usd pnl, p.invested_usd inv FROM positions p
         JOIN kv k ON k.key = 'varian_posisi_' || p.id
        WHERE k.value = ? AND p.status != 'OPEN' AND p.invested_usd > 0 AND p.closed_at > ?`,
    ).all(varian, kini - jam * 3600e3) as never;
  } catch { return { nyata, skenario }; }
  const fee = feeSkenario(pctPutaran);
  for (const r of rows) {
    const a = pnlKonservatifPosisi(r.id, { db });
    const b = pnlKonservatifPosisi(r.id, { db, fee });
    for (const [st, h] of [[nyata, a], [skenario, b]] as const) {
      st.n++; st.kons += h.kons; st.paper += r.pnl; st.inv += r.inv;
      if (h.kons > 0) st.menang++;
      if (!h.ok) st.takVerif++;
    }
  }
  return { nyata, skenario };
}

export interface StatKonservatif { n: number; menang: number; pnl: number; inv: number; paper: number; takVerif: number }

/**
 * Statistik posisi paper TERTUTUP sebuah varian di sebuah chain, dinilai ulang konservatif.
 * `pnl`/`menang` memakai angka konservatif (dipakai gerbang live); `paper` = jumlah realized_pnl_usd asli.
 */
export function statPaperKonservatif(chain: string, varian: string, batas?: number, opsi?: OpsiRekon): StatKonservatif {
  const db = opsi?.db ?? getDb();
  const rows = db.prepare(
    `SELECT p.id, p.realized_pnl_usd pnl, p.invested_usd inv FROM positions p
       JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
      WHERE k.value = ? AND t.chain = ? AND p.status != 'OPEN' AND p.invested_usd > 0
      ORDER BY p.closed_at DESC${batas ? ` LIMIT ${Math.floor(batas)}` : ""}`,
  ).all(varian, chain) as Array<{ id: number; pnl: number; inv: number }>;
  const out: StatKonservatif = { n: rows.length, menang: 0, pnl: 0, inv: 0, paper: 0, takVerif: 0 };
  for (const r of rows) {
    const h = pnlKonservatifPosisi(r.id, opsi);
    if (h.kons > 0) out.menang++;
    out.pnl += h.kons;
    out.inv += r.inv;
    out.paper += r.pnl;
    if (!h.ok) out.takVerif++;
  }
  return out;
}
