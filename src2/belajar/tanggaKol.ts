// TANGGA KOL (24 Sep 2026, MODE HANYA DATA): PAPER pengukur metode Lord Jewawut — watchlist token dengan 3 level market
// cap dan bobot DCA 10%/20%/70% (mis. $MUSEBOOK 15M-11M-6M di Robinhood): isi tiap level HANYA bila MC turun sampai
// level itu, tahan dengan conviction ("slow cook"). HANYA MENGUKUR: tidak ada order beli/jual nyata maupun paper di
// sini — hanya mencatat kapan tiap level "kena" dan bagaimana MC bergerak sesudahnya (puncak/dasar) relatif rata-rata
// isi tertimbang. Lihat migrasi 133_tangga_kol.sql & alat/tangga-kol.ts.
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";

export type StatusTangga = "menunggu" | "sebagian" | "penuh" | "kedaluwarsa";
export interface LevelIsi { pada: number; mc: number }

/** Keadaan murni satu baris tangga_kol (terlepas dari bentuk baris DB). */
export interface StateTangga {
  levelMc: number[]; // 3 angka MENURUN
  porsi: number[]; // sejajar dengan levelMc, jumlah biasanya 1
  terisi: Array<LevelIsi | null>;
  berlakuSampai: number; // ms
  mcAwal: number | null;
  mcTerakhir: number | null;
  puncakMcSesudahIsi: number | null;
  dasarMcSesudahIsi: number | null;
  status: StatusTangga;
}

/** FUNGSI MURNI: satu langkah waktu. Isi SEKALIGUS setiap level yang belum terisi dan levelnya >= mcNow (gap-down
 *  turun langsung melewati beberapa level mengisi semuanya dalam satu langkah). Sesudah level pertama terisi, puncak
 *  & dasar MC dilacak tiap langkah. Sudah 'kedaluwarsa' ATAU 'sebagian' yang sudah lewat berlaku_sampai = BEKU: tidak
 *  diproses lagi (dikembalikan apa adanya) — cocok dengan tanggaKolTick yang berhenti memuat baris semacam itu.
 */
export function langkahTangga(state: StateTangga, mcNow: number, nowMs: number): StateTangga {
  const sudahAdaIsiAwal = state.terisi.some((t) => t !== null);
  const beku = state.status === "kedaluwarsa" || (sudahAdaIsiAwal && nowMs >= state.berlakuSampai);
  if (beku) return state;

  const mcAwal = state.mcAwal ?? mcNow;
  const terisi = state.terisi.map((t, i) => (t === null && mcNow <= state.levelMc[i]! ? { pada: nowMs, mc: mcNow } : t));
  const jumlahTerisi = terisi.filter((t) => t !== null).length;
  const sudahAdaIsi = jumlahTerisi > 0;

  let puncak = state.puncakMcSesudahIsi;
  let dasar = state.dasarMcSesudahIsi;
  if (sudahAdaIsi) {
    puncak = puncak === null ? mcNow : Math.max(puncak, mcNow);
    dasar = dasar === null ? mcNow : Math.min(dasar, mcNow);
  }

  let status: StatusTangga;
  if (jumlahTerisi === terisi.length) status = "penuh";
  else if (jumlahTerisi > 0) status = "sebagian";
  else status = nowMs >= state.berlakuSampai ? "kedaluwarsa" : "menunggu";

  return { ...state, mcAwal, mcTerakhir: mcNow, terisi, puncakMcSesudahIsi: puncak, dasarMcSesudahIsi: dasar, status };
}

export interface NilaiTangga {
  porsiTerisi: number; // jumlah porsi level yang sudah terisi (0..jumlah porsi)
  mcRataTertimbang: number | null; // rata-rata MC isi, tertimbang porsi USD: Σporsi / Σ(porsi/mc)
  xSekarang: number | null; // mcTerakhir / mcRata
  xPuncak: number | null; // puncak sesudah isi / mcRata
  xDasar: number | null; // dasar sesudah isi / mcRata
}

/** FUNGSI MURNI: nilai tangga saat ini. mcRataTertimbang benar secara harmonik — rata-rata harga masuk tertimbang
 *  USD yang dialokasikan (bukan rata-rata MC polos), sesuai cara DCA nyata menghitung harga rata-rata portofolio. */
export function nilaiTangga(state: StateTangga): NilaiTangga {
  let sumPorsi = 0;
  let sumPorsiPerMc = 0;
  state.terisi.forEach((t, i) => {
    if (!t) return;
    const p = state.porsi[i] ?? 0;
    sumPorsi += p;
    sumPorsiPerMc += p / t.mc;
  });
  const mcRata = sumPorsi > 0 && sumPorsiPerMc > 0 ? sumPorsi / sumPorsiPerMc : null;
  return {
    porsiTerisi: sumPorsi,
    mcRataTertimbang: mcRata,
    xSekarang: mcRata !== null && state.mcTerakhir !== null ? state.mcTerakhir / mcRata : null,
    xPuncak: mcRata !== null && state.puncakMcSesudahIsi !== null ? state.puncakMcSesudahIsi / mcRata : null,
    xDasar: mcRata !== null && state.dasarMcSesudahIsi !== null ? state.dasarMcSesudahIsi / mcRata : null,
  };
}

/** Baris mentah tabel tangga_kol (better-sqlite3, kolom JSON masih string). */
export interface BarisTanggaKol {
  id: number; sumber: string; chain: string; ca: string; simbol: string | null; dibuat_pada: number; berlaku_sampai: number;
  level_mc: string; porsi: string; modal_usd: number; terisi: string; mc_awal: number | null; mc_terakhir: number | null;
  puncak_mc_sesudah_isi: number | null; dasar_mc_sesudah_isi: number | null; dicek_pada: number | null; galat: string | null;
  status: string; catatan: string | null;
}

/** Baris DB → StateTangga murni (dipakai tick & CLI supaya penguraian JSON satu tempat saja). */
export function bacaStateTangga(r: BarisTanggaKol): StateTangga {
  return {
    levelMc: JSON.parse(r.level_mc) as number[],
    porsi: JSON.parse(r.porsi) as number[],
    terisi: JSON.parse(r.terisi) as Array<LevelIsi | null>,
    berlakuSampai: r.berlaku_sampai,
    mcAwal: r.mc_awal,
    mcTerakhir: r.mc_terakhir,
    puncakMcSesudahIsi: r.puncak_mc_sesudah_isi,
    dasarMcSesudahIsi: r.dasar_mc_sesudah_isi,
    status: r.status as StatusTangga,
  };
}

export interface DepsTangga {
  /** MC sekarang (USD) untuk (chain, ca), atau null bila tidak tersedia. */
  mc: (chain: Chain, ca: string) => Promise<number | null>;
  now: () => number;
}

const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

/** MC default: GMGN OpenAPI token info TIDAK selalu mengirim market_cap langsung — harga × circulating_supply (pola
 *  yang sama dipakai belajar/ujiKertas.ts, conviction.ts, bukuCallWallet.ts); info.mcap dipakai dulu bila memang ada. */
async function mcGmgn(chain: Chain, ca: string): Promise<number | null> {
  const info = await fetchTokenInfo(chain, ca, 60_000);
  if (!info) return null;
  const raw = (info.raw ?? {}) as Record<string, unknown>;
  return info.mcap ?? (info.price && num(raw.circulating_supply) ? info.price * num(raw.circulating_supply)! : null);
}

export const DEPS_TANGGA_ASLI: DepsTangga = { mc: mcGmgn, now: () => Date.now() };

/** Tambah satu baris tangga (paper; jalur live TJ membeli level yang terisi bila saklarnya hidup). false = sudah ada / galat. */
export function tambahTanggaKol(o: { sumber: string; chain: string; ca: string; simbol: string | null; levelMc: number[]; porsi: number[]; mcAwal: number | null; berlakuHari: number; catatan: string | null; nowMs?: number }): boolean {
  if (!validasiLevelMc(o.levelMc).ok || !validasiPorsi(o.porsi).ok) return false;
  const now = o.nowMs ?? Date.now();
  try {
    const db = getDb();
    if (db.prepare("SELECT 1 FROM tangga_kol WHERE sumber = ? AND chain = ? AND lower(ca) = lower(?) AND status IN ('menunggu','sebagian') LIMIT 1").get(o.sumber, o.chain, o.ca)) return false;
    return db.prepare(
      `INSERT OR IGNORE INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, mc_terakhir, status, catatan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu', ?)`,
    ).run(o.sumber, o.chain, o.ca, o.simbol, now, now + o.berlakuHari * 86_400_000, JSON.stringify(o.levelMc), JSON.stringify(o.porsi), JSON.stringify(o.levelMc.map(() => null)), o.mcAwal, o.mcAwal, o.catatan).changes > 0;
  } catch (err) { logger.warn({ err: String(err) }, "tangga kol: tambah gagal"); return false; }
}

/** FUNGSI MURNI (dipakai CLI alat/tangga-kol.ts & uji): 3 level MC harus angka positif dan MENURUN (level1 > level2 > level3). */
export function validasiLevelMc(arr: number[]): { ok: boolean; alasan?: string } {
  if (arr.length !== 3 || arr.some((x) => !Number.isFinite(x) || x <= 0)) return { ok: false, alasan: "harus 3 angka positif dipisah koma" };
  if (!(arr[0]! > arr[1]! && arr[1]! > arr[2]!)) return { ok: false, alasan: `harus MENURUN (level1 > level2 > level3), dapat: ${arr.join(",")}` };
  return { ok: true };
}

/** FUNGSI MURNI: 3 bobot porsi harus angka positif (biasanya berjumlah 1, tidak dipaksakan). */
export function validasiPorsi(arr: number[]): { ok: boolean; alasan?: string } {
  if (arr.length !== 3 || arr.some((x) => !Number.isFinite(x) || x <= 0)) return { ok: false, alasan: "harus 3 angka positif dipisah koma" };
  return { ok: true };
}

/** Job tangga-kol (300 dtk): muat baris aktif (menunggu/sebagian, belum lewat berlaku_sampai), ambil MC sekarang,
 *  langkah state, simpan. Maks 20 baris/tick (hemat kuota GMGN); galat satu baris tidak menggagalkan baris lain. */
export async function tanggaKolTick(deps: DepsTangga = DEPS_TANGGA_ASLI, maks = 20): Promise<number> {
  const db = getDb();
  const now = deps.now();
  const rows = db.prepare(
    "SELECT * FROM tangga_kol WHERE status IN ('menunggu','sebagian') AND berlaku_sampai > ? ORDER BY COALESCE(dicek_pada, 0) LIMIT ?",
  ).all(now, maks) as BarisTanggaKol[];
  let n = 0;
  for (const r of rows) {
    n++;
    let mc: number | null = null;
    let galat: string | null = null;
    try {
      mc = await deps.mc(r.chain as Chain, r.ca);
      if (mc === null) galat = "MC tidak tersedia";
    } catch (err) {
      galat = String(err).slice(0, 160);
    }
    const nowTick = deps.now();
    // SNAPSHOT DI ANTARA CEK (25 Sep 2026): PAIR menyentuh level 5M (low 4,92M) lalu memantul dalam < 90 mnt dan tidak
    // tercatat karena cek 5 mnt hanya melihat MC saat itu. Sekarang token tangga aktif dipotret per menit (refresh-panas);
    // setiap snapshot sejak cek terakhir dilangkahkan berurutan sebelum MC sekarang, jadi sentuhan singkat ikut terisi.
    let snaps: Array<{ ts: number; m: number }> = [];
    try {
      const tok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(r.chain, r.ca) as { id: number } | undefined;
      if (tok) snaps = db.prepare("SELECT ts, mcap_usd m FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND mcap_usd > 0 ORDER BY ts LIMIT 2000")
        .all(tok.id, r.dicek_pada ?? r.dibuat_pada, nowTick) as Array<{ ts: number; m: number }>;
    } catch { /* tanpa snapshot: perilaku lama */ }
    if (mc === null && !snaps.length) {
      db.prepare("UPDATE tangga_kol SET dicek_pada = ?, galat = ? WHERE id = ?").run(nowTick, galat, r.id);
      if (galat) logger.debug(`tangga kol: ${r.simbol ?? r.ca.slice(0, 8)} — ${galat}`);
      continue;
    }
    let baru = bacaStateTangga(r);
    for (const sp of snaps) baru = langkahTangga(baru, sp.m, sp.ts);
    if (mc !== null) baru = langkahTangga(baru, mc, nowTick);
    db.prepare(
      `UPDATE tangga_kol SET terisi = ?, mc_awal = ?, mc_terakhir = ?, puncak_mc_sesudah_isi = ?, dasar_mc_sesudah_isi = ?,
       status = ?, dicek_pada = ?, galat = NULL WHERE id = ?`,
    ).run(JSON.stringify(baru.terisi), baru.mcAwal, baru.mcTerakhir, baru.puncakMcSesudahIsi, baru.dasarMcSesudahIsi, baru.status, nowTick, r.id);
  }
  return n;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmtMc = (v: number | null): string => (v === null ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const fmtX = (v: number | null): string => (v === null ? "-" : `${v.toFixed(2)}×`);

/** Ringkasan /ujikertas: satu baris per watchlist — level, level terisi, mcRata, xSekarang, xPuncak, status. */
export function ringkasTanggaKol(): string {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tangga_kol ORDER BY dibuat_pada DESC").all() as BarisTanggaKol[];
  if (!rows.length) return "\n<b>Tangga KOL</b> (buy ladder, hanya ukur): belum ada watchlist.";
  const baris = [`\n<b>Tangga KOL</b> (buy ladder DCA, ${rows.length} watchlist, hanya ukur — tanpa eksekusi)`];
  for (const r of rows) {
    const st = bacaStateTangga(r);
    const nv = nilaiTangga(st);
    const levels = st.levelMc.map((l, i) => `${fmtMc(l)}${st.terisi[i] ? "✓" : ""}`).join("→");
    baris.push(
      `${esc(r.simbol ?? r.ca.slice(0, 8))} (${r.chain}): ${levels} · terisi ${(nv.porsiTerisi * 100).toFixed(0)}% · mcRata ${fmtMc(nv.mcRataTertimbang)} · x sekarang ${fmtX(nv.xSekarang)} · x puncak ${fmtX(nv.xPuncak)} · x dasar ${fmtX(nv.xDasar)} · ${r.status}${r.galat ? ` (galat: ${esc(r.galat)})` : ""}`,
    );
  }
  return baris.join("\n");
}
