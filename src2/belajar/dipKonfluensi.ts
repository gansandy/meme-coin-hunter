// PAPER conv_d70 (24 Sep 2026, riset PM + dibekukan sebelum data prospektif; docs/riset/D70-paper-beku.md).
// Hipotesis: token Solana yang dibeli KOL ke-2 BERBEDA ≤ 24 jam sesudah KOL pertama (konfluensi copyfomo) sering
// dipompa lalu jatuh dalam; membeli SETELAH koreksi dalam (tutup lilin 15 mnt ≤ 30 % puncak sesudah sinyal) lalu jual di
// 1,5× unggul dibanding beli saat sinyal. Backtest konservatif (masuk/keluar di CLOSE lilin, bukan sumbu): copyfomo n148
// +31 %/posisi, on-chain KOL ≥$200k n140 +25 % (biaya Jupiter) — HIPOTESIS, banyak kombinasi diuji → hanya prospektif dinilai.
// Tidak mengirim kartu, tidak menyentuh posisi/live. Aturan beku: jangan ubah angka di bawah selama periode uji.
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import { fetchKlineOpenRentang, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { hitungRekening, type KeadaanRekening } from "./ujiKertas.js";
import { bersihPaper } from "./kontrakPaper.js";
import { logger } from "../util/logger.js";
import { notify } from "../events.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const ATURAN_D70 = { ddPct: 70, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168, jendelaKolJam: 24, mcMaksUsd: 50_000_000 } as const;
// Arm kedua (dibekukan ±04:22, sebelum data prospektif): patokan = HARGA SINYAL (close lilin pertama ≥ sinyal+120 dtk), masuk saat
// close ≤ 50 % patokan, jual close ≥ 1,5×. Backtest: copyfomo SOL n136 +31 %, on-chain ≥$200k n137 +23 %, Robinhood n167 +8 %.
export const ATURAN_S50 = { levelX: 0.5, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168 } as const;
// Arm kontrol k15 (Astra): masuk LANGSUNG pada sinyal konfluensi yang sama (close lilin pertama ≥ sinyal+120 dtk), TP/horizon/biaya sama.
export const ARM_DIP = ["d70", "s50", "k15"] as const;
// RUNNER-DIP (24 Sep 2026 ±09:00, riset docs/riset/runner-dip-24sep.md, dibekukan sebelum data prospektif): sinyal = call PERTAMA
// sebuah token Solana (umur ≤ 30 hari) di MC $1–20 jt dari buku_call. r70/r80 = tunggu tutup ≤ 30 % / 20 % PUNCAK sejak sinyal, jual
// tutup ≥ 1,5×, 7 hari, tanpa SL; rk = KONTROL masuk langsung. Backtest 3–17 Sep (lilin 15 mnt, biaya Jupiter): r70 +21 % (n104),
// r80 +26 % (n93, menang 74 %), rk −2 %. KOREKSI 09:00: pembanding as-of (call pertama $200K–$1 jt) sama baiknya → syarat ≥ $1 jt bukan kunci.
export const ARM_RUNNER = ["r70", "r80", "rk"] as const;
export const ATURAN_RUNNER = { mcMin: 1_000_000, mcMaks: 20_000_000, umurTokenMaksHari: 30, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168 } as const;
export type ArmDip = (typeof ARM_DIP)[number] | (typeof ARM_RUNNER)[number];
const PUNCAK_BERJALAN: ReadonlySet<string> = new Set(["d70", "r70", "r80"]);
const MASUK_LANGSUNG: ReadonlySet<string> = new Set(["k15", "rk"]);
const LILIN_DTK = 900;
const JAM_1M_DTK = 3600; // jam pertama sesudah sinyal memakai lilin 1 mnt (sama dengan backtest)

export interface LilinD { ts: number; open: number; high: number; low: number; close: number }
/** hargaMasuk/hargaKeluar = harga NYATA dipakai keputusan (quote bila ada); pemicuMasuk/pemicuKeluar = close lilin pemicu ×slip (setara backtest). */
export interface KeadaanD { puncak: number | null; masukTs: number | null; hargaMasuk: number | null; keluarTs: number | null; hargaKeluar: number | null; alasan: string | null; terakhir: number | null; pemicuMasuk?: number | null; pemicuKeluar?: number | null }
export type PeristiwaD = "masuk" | "keluar" | "kedaluwarsa" | null;
export type HasilLangkah = KeadaanD & { selesai: boolean; peristiwa: PeristiwaD; sampai: number | null };

/**
 * FUNGSI MURNI v3 (24 Sep 04:52; v2 menilai masuk & keluar dari lilin yang sudah lewat dalam satu batch sebelum quote → salah):
 * proses lilin TERTUTUP (urut waktu, detik) dan BERHENTI pada peristiwa pertama (masuk / keluar / kedaluwarsa), supaya pemanggil
 * mengambil quote NYATA saat itu. `sampai` = ts lilin terakhir yang dikonsumsi. t0 = sinyal (detik); lilin < t0+120 dtk diabaikan.
 * Masuk: d70 close ≤ puncak(lilin sebelumnya)×0,3 · s50 close ≤ 0,5×close lilin pertama · k15 lilin pertama. Pemicu = close×1,02.
 * Posisi: hanya lilin ber-ts > masukTs (waktu isi nyata) yang dinilai; keluar bila close ≥ hargaMasuk×1,5 (pemicu = close×0,98).
 * Lilin > t0+umurJam: posisi → keluar "hari7" di close terakhir; belum masuk → kedaluwarsa.
 */
function langkahDip(arm: ArmDip, st: KeadaanD, lilin: LilinD[], t0: number, turun: number, tpX: number,
  a: { slipMasuk: number; slipKeluar: number; mulaiDetik: number; umurJam: number }): HasilLangkah {
  const s: KeadaanD = { ...st };
  const akhir = t0 + a.umurJam * 3600;
  let sampai: number | null = null;
  const hasil = (peristiwa: PeristiwaD): HasilLangkah => ({ ...s, selesai: s.keluarTs !== null || peristiwa === "kedaluwarsa", peristiwa, sampai });
  if (s.keluarTs !== null) return hasil(null);
  for (const c of lilin) {
    if (c.ts > akhir) {
      if (s.hargaMasuk !== null) { s.keluarTs = c.ts; s.pemicuKeluar = s.terakhir ?? c.open; s.hargaKeluar = s.pemicuKeluar; s.alasan = "hari7"; return hasil("keluar"); }
      return hasil("kedaluwarsa");
    }
    sampai = c.ts;
    if (c.ts < t0 + a.mulaiDetik) continue;
    if (s.hargaMasuk === null) {
      const picu = MASUK_LANGSUNG.has(arm) ? s.puncak === null : s.puncak !== null && s.puncak > 0 && c.close <= s.puncak * (1 - turun);
      if (picu) {
        if (MASUK_LANGSUNG.has(arm)) s.puncak = c.close;
        s.pemicuMasuk = c.close * a.slipMasuk; s.hargaMasuk = s.pemicuMasuk; s.masukTs = c.ts; s.terakhir = c.close;
        return hasil("masuk");
      }
      if (PUNCAK_BERJALAN.has(arm)) s.puncak = Math.max(s.puncak ?? 0, c.high);
      else if (s.puncak === null) s.puncak = c.close; // s50: patokan = close lilin pertama
      continue;
    }
    if (s.masukTs !== null && c.ts <= s.masukTs) continue; // sebelum isi nyata
    s.terakhir = c.close;
    if (c.close >= s.hargaMasuk * tpX) { s.keluarTs = c.ts; s.pemicuKeluar = c.close * a.slipKeluar; s.hargaKeluar = s.pemicuKeluar; s.alasan = "tp"; return hasil("keluar"); }
  }
  return hasil(null);
}
export function langkahD70(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_D70): HasilLangkah { return langkahDip("d70", st, lilin, t0, a.ddPct / 100, a.tpX, a); }
export function langkahS50(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_S50): HasilLangkah { return langkahDip("s50", st, lilin, t0, 1 - a.levelX, a.tpX, a); }
export function langkahK15(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_S50): HasilLangkah { return langkahDip("k15", st, lilin, t0, 0, a.tpX, a); }
export function langkahRunner(arm: (typeof ARM_RUNNER)[number], st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_RUNNER): HasilLangkah {
  return langkahDip(arm, st, lilin, t0, arm === "r70" ? 0.7 : arm === "r80" ? 0.8 : 0, a.tpX, a);
}

/** Sumber sinyal RUNNER-DIP (dipanggil job dip-kertas): call Solana BARU di buku_call dengan MC teks $1–20 jt yang merupakan call ≥ $1 jt
 *  PERTAMA untuk token itu → baris pantau untuk r70/r80/rk. Token > 30 hari (umur dari GMGN) atau aset non-meme (tag Jupiter) dicatat
 *  'dikecualikan' (tetap di penyebut). Kursor kv runner_kursor; pertama kali mulai dari call terbaru (tanpa isi mundur). */
export interface DepsRunner { umurTokenDtk: (ca: string) => Promise<number | null>; tagJupiter: (ca: string) => Promise<string[] | null> }
const DEPS_RUNNER_ASLI: DepsRunner = {
  umurTokenDtk: async (ca) => { const i = await fetchTokenInfo("solana", ca).catch(() => null); const c = Number(i?.raw?.creation_timestamp ?? 0); return c > 0 ? c : null; },
  tagJupiter: async (ca) => (await metaJupiter(ca))?.tags ?? null,
};
export async function catatSinyalRunnerTick(nowMs = Date.now(), deps: DepsRunner = DEPS_RUNNER_ASLI, maks = 20): Promise<number> {
  const db = getDb();
  const a = ATURAN_RUNNER;
  const kursor = Number(kvGet("runner_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("runner_kursor", String((db.prepare("SELECT MAX(id) m FROM buku_call").get() as { m: number | null }).m ?? 0)); return 0; }
  const baru = db.prepare(`SELECT id, ca, pada, mc_teks, caller FROM buku_call WHERE id > ? AND chain = 'solana' AND mc_jenis = 'mcap' AND mc_teks BETWEEN ? AND ?
    ORDER BY id LIMIT ?`).all(kursor, a.mcMin, a.mcMaks, maks) as Array<{ id: number; ca: string; pada: number; mc_teks: number; caller: string | null }>;
  const akhir = (db.prepare("SELECT MAX(id) m FROM buku_call").get() as { m: number | null }).m ?? kursor;
  const sebelumnya = db.prepare("SELECT 1 FROM buku_call WHERE ca = ? AND chain = 'solana' AND mc_jenis = 'mcap' AND mc_teks >= ? AND id < ? LIMIT 1");
  const ada = db.prepare("SELECT 1 FROM dip_kertas WHERE arm = 'r70' AND chain = 'solana' AND ca = ? LIMIT 1");
  let n = 0;
  for (const c of baru) {
    if (!c.ca || c.ca.startsWith("0x") || ada.get(c.ca) || sebelumnya.get(c.ca, a.mcMin, c.id)) continue;
    const [dibuat, tags] = await Promise.all([deps.umurTokenDtk(c.ca), deps.tagJupiter(c.ca)]);
    const tagBukan = (tags ?? []).find((t) => TAG_BUKAN_MEME.includes(t.toLowerCase()));
    const kecuali = tagBukan ? `dikecualikan: tag ${tagBukan}` : dibuat === null ? "dikecualikan: umur token tidak diketahui"
      : c.pada / 1000 - dibuat > a.umurTokenMaksHari * 86_400 ? `dikecualikan: umur token ${((c.pada / 1000 - dibuat) / 86_400).toFixed(0)} hari` : null;
    for (const arm of ARM_RUNNER) {
      db.prepare(`INSERT OR IGNORE INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status, alasan_status, tag_jupiter, tag_pada, dicatat_pada)
        VALUES (?, ?, 'solana', ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(arm, c.ca, c.pada, String(c.caller ?? "").slice(0, 60), c.mc_teks, kecuali ? "dikecualikan" : "pantau", kecuali, tags ? JSON.stringify(tags) : null, nowMs, nowMs);
    }
    n++;
  }
  kvSet("runner_kursor", String(baru.length === maks ? baru[baru.length - 1]!.id : akhir));
  if (n) logger.info(`runner-dip: ${n} sinyal call ≥ $1 jt baru`);
  return n;
}

/** Pemicu konfluensi (sama dengan backtest D): `baru` adalah beli pertama handle ini dan handle BERBEDA ke-2 untuk token itu,
 *  ≤ 24 jam sesudah beli pertama handle pertama. `alerts` = beli token ini dalam jendela (urut apa saja). */
export function pemicuD(alerts: Array<{ id: number; pada: number; handle: string }>, baru: { id: number; pada: number; handle: string }, jendelaJam = ATURAN_D70.jendelaKolJam): boolean {
  const pertama = new Map<string, number>();
  for (const x of [...alerts.filter((x) => x.pada <= baru.pada)].sort((p, q) => p.pada - q.pada || p.id - q.id)) {
    const h = x.handle.toLowerCase();
    if (!pertama.has(h)) pertama.set(h, x.pada);
  }
  const urut = [...pertama.entries()].sort((p, q) => p[1] - q[1]);
  const hb = baru.handle.toLowerCase();
  return urut.length >= 2 && urut[1]![0] === hb && urut[1]![1] === baru.pada && baru.pada - urut[0]![1] <= jendelaJam * 3_600_000;
}

type BarisD = { id: number; arm: ArmDip; ca: string; chain: string; pada: number; mc_sinyal: number | null; status: string; puncak: number | null; dinilai_sampai: number | null; masuk_ts: number | null; harga_masuk: number | null; keluar_ts: number | null; harga_keluar: number | null; alasan_keluar: string | null; harga_terakhir: number | null };

/** Rekening per arm. `biasa`: posisi terbuka/belum terselesaikan dinilai close terakhir. `stres`: posisi tanpa harga segar (> 6 jam
 *  tanpa lilin, atau keluar sudah diputuskan tetapi belum ada quote jual) dinilai 0 = skenario rugi penuh, BUKAN penjualan.
 *  Buka posisi baru memakai `stres` (Astra: stale mark tidak boleh mengizinkan entry tambahan). */
function rekeningD(arm: ArmDip, nowS = Math.floor(Date.now() / 1000)): KeadaanRekening & { stres: KeadaanRekening } {
  const cfg = getConfig().ujiKertas;
  // arm runner lebih sering bersinyal (±8 token/hari) → slot lebih banyak supaya uji tidak tertahan kapasitas; batas rugi tetap setengah modal
  const rek = (ARM_RUNNER as readonly string[]).includes(arm) ? { modalAwalUsd: 100, maksSlot: 20, batasRugiUsd: 50 } : { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 };
  const rows = getDb().prepare("SELECT status, harga_masuk, harga_keluar, harga_terakhir, chain, dinilai_sampai, keluar_ts FROM dip_kertas WHERE arm = ? AND status IN ('aktif','tutup','belum_selesai')").all(arm) as Array<{ status: string; harga_masuk: number; harga_keluar: number | null; harga_terakhir: number | null; chain: string; dinilai_sampai: number | null; keluar_ts: number | null }>;
  const bersih = (x: number, ch: string | null) => bersihPaper(x, ch ?? "solana"); // kontrak v2: fungsi yang sama dengan evaluator
  const nilai = (stres: boolean) => rows.map((r) => {
    if (r.status === "tutup") return { status: "tutup", chain: r.chain, hasil_x: (r.harga_keluar ?? 0) / r.harga_masuk };
    // aktif / belum_selesai (termasuk keluar diputuskan tanpa quote jual) = BELUM TERSELESAIKAN: tetap memakai modal & slot
    const basi = r.keluar_ts !== null || r.harga_terakhir === null || r.dinilai_sampai === null || nowS - r.dinilai_sampai > 6 * 3600;
    return { status: "aktif", chain: r.chain, hasil_x: stres && basi ? 0 : r.harga_terakhir ? r.harga_terakhir / r.harga_masuk : null };
  });
  const biasa = hitungRekening(nilai(false), rek, cfg.modalUsd, bersih);
  const stres = hitungRekening(nilai(true), rek, cfg.modalUsd, bersih);
  return { ...biasa, bolehBuka: stres.bolehBuka, alasan: stres.alasan, stres };
}

// ── v2 (24 Sep 04:28, arahan Astra): identitas aset dari metadata Jupiter + fill dari QUOTE pertama sesudah keputusan ──
const JUP = "https://lite-api.jup.ag";
const SOL = "So11111111111111111111111111111111111111112";
export const SOL_MINT = SOL;
const TAG_BUKAN_MEME = ["xstocks", "stocks", "rwa", "stablecoin"];
interface MetaToken { decimals: number | null; tags: string[] }
export async function metaJupiter(mint: string): Promise<MetaToken | null> {
  try {
    const j = (await (await fetch(`${JUP}/tokens/v2/search?query=${mint}`, { signal: AbortSignal.timeout(8000) })).json()) as Array<{ id?: string; decimals?: number; tags?: string[] }>;
    const t = j.find((x) => x.id === mint);
    return t ? { decimals: typeof t.decimals === "number" ? t.decimals : null, tags: t.tags ?? [] } : null;
  } catch { return null; }
}
export async function quoteJup(input: string, output: string, amount: string): Promise<string | null> {
  const r = await fetch(`${JUP}/swap/v1/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=300`, { signal: AbortSignal.timeout(8000) });
  // kode galat Jupiter ikut di pesan (Astra 24 Sep): "tidak ada rute" harus bisa dibedakan dari 400 permintaan salah / 429 / 5xx
  if (!r.ok) {
    const badan = await r.text().catch(() => "");
    let kode = "";
    try { const j = JSON.parse(badan) as { errorCode?: string; error?: string }; kode = j.errorCode ?? j.error ?? ""; } catch { kode = badan.slice(0, 60); }
    throw new Error(`HTTP ${r.status}${kode ? ` ${String(kode).slice(0, 60)}` : ""}`);
  }
  const q = (await r.json()) as { outAmount?: string };
  return q.outAmount && Number(q.outAmount) > 0 ? q.outAmount : null;
}
export async function hargaSolUsd(): Promise<number | null> {
  try { const o = await quoteJup(SOL, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "1000000000"); return o ? Number(o) / 1e6 : null; } catch { return null; }
}
/** Quote beli $modal → {USD/token, token mentah}; null + alasan bila rute tidak ada. */
export async function quoteMasuk(ca: string, modalUsd: number): Promise<{ harga: number | null; raw: string | null; gagal: string | null }> {
  const [sol, meta] = await Promise.all([hargaSolUsd(), metaJupiter(ca)]);
  if (!sol || meta?.decimals == null) return { harga: null, raw: null, gagal: "beli: harga SOL/desimal tidak ada" };
  try {
    const raw = await quoteJup(SOL, ca, String(Math.round((modalUsd / sol) * 1e9)));
    if (!raw) return { harga: null, raw: null, gagal: "beli: tanpa rute" };
    return { harga: modalUsd / (Number(raw) / 10 ** meta.decimals), raw, gagal: null };
  } catch (err) { return { harga: null, raw: null, gagal: `beli: ${String(err).slice(0, 60)}` }; }
}
/** Quote jual token mentah → USD/token; null = tidak bisa dieksekusi (rug/LP ditarik) — BUKAN diasumsikan close terakhir. */
export async function quoteKeluar(ca: string, raw: string): Promise<{ harga: number | null; gagal: string | null }> {
  const [sol, meta] = await Promise.all([hargaSolUsd(), metaJupiter(ca)]);
  if (!sol || meta?.decimals == null) return { harga: null, gagal: "jual: harga SOL/desimal tidak ada" };
  try {
    const lam = await quoteJup(ca, SOL, raw);
    if (!lam) return { harga: null, gagal: "jual: tanpa rute" };
    return { harga: ((Number(lam) / 1e9) * sol) / (Number(raw) / 10 ** meta.decimals), gagal: null };
  } catch (err) { return { harga: null, gagal: `jual: ${String(err).slice(0, 60)}` }; }
}

/** Catat sinyal baru (dipanggil conviction.ts) untuk semua arm. Aset non-meme (tag Jupiter) dicatat 'dikecualikan'. */
export async function catatSinyalD(ca: string, handle: string, pada: number, mc: number | null): Promise<boolean> {
  const db = getDb();
  // hanya arm konfluensi (baris runner r70/r80/rk untuk token yang sama TIDAK boleh menelan sinyal conv — tinjauan 24 Sep)
  if (db.prepare("SELECT 1 FROM dip_kertas WHERE chain = 'solana' AND ca = ? AND arm IN ('d70','s50','k15') LIMIT 1").get(ca)) return false;
  const meta = await metaJupiter(ca);
  const tagPada = Date.now();
  const tagBukan = (meta?.tags ?? []).find((t) => TAG_BUKAN_MEME.includes(t.toLowerCase()));
  const kecuali = tagBukan ? `dikecualikan: tag ${tagBukan}` : mc !== null && mc > ATURAN_D70.mcMaksUsd ? `dikecualikan: MC sinyal > $50 jt` : null;
  let baru = false;
  for (const arm of ARM_DIP) {
    const r = db.prepare(`INSERT OR IGNORE INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status, alasan_status, tag_jupiter, tag_pada, dicatat_pada)
      VALUES (?, ?, 'solana', ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(arm, ca, pada, handle.slice(0, 60), mc, kecuali ? "dikecualikan" : "pantau", kecuali, meta ? JSON.stringify(meta.tags) : null, tagPada, Date.now());
    baru = baru || r.changes > 0;
  }
  return baru;
}

/** Tiap 60 dtk: lilin TERTUTUP sejak titik terakhir (1 mnt di jam pertama, lalu 15 mnt); berhenti pada peristiwa → quote NYATA saat itu. */
export interface DepsDip {
  lilin: (ca: string, res: "1m" | "15m", fromMs: number, toMs: number) => Promise<LilinD[]>;
  qMasuk: (ca: string, modalUsd: number) => Promise<{ harga: number | null; raw: string | null; gagal: string | null }>;
  qKeluar: (ca: string, raw: string) => Promise<{ harga: number | null; gagal: string | null }>;
}
const DEPS_ASLI: DepsDip = { lilin: (ca, res, a, b) => fetchKlineOpenRentang("solana", ca, res, a, b, 0), qMasuk: (ca, m) => quoteMasuk(ca, m), qKeluar: (ca, raw) => quoteKeluar(ca, raw) };
export async function dipKertasTick(nowMs = Date.now(), maks = 12, deps: DepsDip = DEPS_ASLI): Promise<number> {
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);
  const modal = getConfig().ujiKertas.modalUsd;
  const rows = db.prepare(`SELECT * FROM dip_kertas WHERE status IN ('pantau','aktif')
      AND (dinilai_sampai IS NULL OR keluar_ts IS NOT NULL OR dinilai_sampai + CASE WHEN dinilai_sampai < pada / 1000 + ? THEN 120 ELSE ? END <= ?)
      ORDER BY COALESCE(dinilai_sampai, 0) LIMIT ?`)
    .all(JAM_1M_DTK, 2 * LILIN_DTK, nowS, maks) as Array<BarisD & { q_token_raw: string | null; q_gagal: string | null; harga_pemicu_masuk: number | null; harga_pemicu_keluar: number | null }>;
  let n = 0;
  for (const r of rows) {
    n++;
    const t0 = Math.floor(r.pada / 1000);
    // (a) keluar sudah diputuskan tetapi quote jual gagal sebelumnya → coba lagi; > 1 jam gagal = tidak terbukti cair (nilai 0, dilaporkan)
    if (r.status === "aktif" && r.keluar_ts !== null) {
      const qk = r.q_token_raw ? await deps.qKeluar(r.ca, r.q_token_raw) : { harga: null, gagal: "jual: tanpa quote beli" };
      if (qk.harga !== null) db.prepare("UPDATE dip_kertas SET status = 'tutup', harga_keluar = ?, q_harga_keluar = ?, q_keluar_pada = ? WHERE id = ?").run(qk.harga, qk.harga, nowMs, r.id);
      // Tanpa quote jual: posisi BELUM TERSELESAIKAN (v5, Astra) — bukan tutup, harga_keluar tetap NULL; nilai 0 hanya di valuasi STRES.
      // Dicoba ulang tiap tick; sesudah 7 hari sejak keputusan keluar → status 'belum_selesai' (final, dilaporkan terpisah, tetap di penyebut).
      else if (nowS - r.keluar_ts > 7 * 86_400) db.prepare("UPDATE dip_kertas SET status = 'belum_selesai', q_gagal = ? WHERE id = ?").run([r.q_gagal, `${qk.gagal} (belum terselesaikan 7 hari)`].filter(Boolean).join("; "), r.id);
      continue;
    }
    const dariS = r.dinilai_sampai !== null ? r.dinilai_sampai + 1 : t0 - 60;
    let tutup: LilinD[] = [];
    try {
      if (dariS < t0 + JAM_1M_DTK) {
        const a = await deps.lilin(r.ca, "1m", dariS * 1000, Math.min(nowMs, (t0 + JAM_1M_DTK) * 1000));
        tutup = a.filter((c) => c.ts >= dariS && c.ts < t0 + JAM_1M_DTK && c.ts + 60 <= nowS);
      }
      if (nowS > t0 + JAM_1M_DTK) {
        const mulai15 = Math.max(dariS, t0 + JAM_1M_DTK + 1);
        const b = await deps.lilin(r.ca, "15m", mulai15 * 1000, nowMs);
        tutup = tutup.concat(b.filter((c) => c.ts >= mulai15 && c.ts + LILIN_DTK <= nowS));
      }
    } catch (err) { logger.warn({ err: String(err) }, "dip kertas: lilin gagal"); continue; }
    const terakhirTutup = tutup.length ? tutup[tutup.length - 1]!.ts : r.dinilai_sampai;
    const st0: KeadaanD = { puncak: r.puncak, masukTs: r.masuk_ts, hargaMasuk: r.harga_masuk, keluarTs: null, hargaKeluar: null, alasan: null, terakhir: r.harga_terakhir,
      pemicuMasuk: r.harga_pemicu_masuk };
    const st = r.arm === "s50" ? langkahS50(st0, tutup, t0) : r.arm === "k15" ? langkahK15(st0, tutup, t0) : r.arm === "d70" ? langkahD70(st0, tutup, t0)
      : langkahRunner(r.arm, st0, tutup, t0);
    const batasLewat = t0 + ATURAN_D70.umurJam * 3600 + 2 * LILIN_DTK < nowS;
    const upd = (kolom: Record<string, unknown>): void => {
      const k = Object.keys(kolom);
      db.prepare(`UPDATE dip_kertas SET ${k.map((x) => `${x} = ?`).join(", ")} WHERE id = ?`).run(...k.map((x) => kolom[x] as never), r.id);
    };
    if (st.peristiwa === "masuk") {
      // INFO TRADING MANUAL (saklar ujiKertas.notifS50, izin pemilik): level S50 tercapai → pesan ke chat bot utama (bukan grup)
      if (r.arm === "s50" && getConfig().ujiKertas.notifS50) {
        const mcKini = r.mc_sinyal && st.puncak && st.terakhir ? (r.mc_sinyal * st.terakhir) / st.puncak : null;
        const k = (v: number | null) => (v === null ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}k`);
        notify(`🎯 Level S50 tercapai (uji kertas, BELUM terbukti)
MC ≈ ${k(mcKini)} (≤ 50% harga saat konfluensi, MC sinyal ${k(r.mc_sinyal)})
Target jual ≈ MC ${k(mcKini ? mcKini * 1.5 : null)} (1,5×) · maks 7 hari sejak sinyal · tanpa SL
${r.ca}
https://gmgn.ai/sol/token/${REF_GMGN}_${r.ca}`);
      }
      const rek = rekeningD(r.arm, nowS);
      if (!rek.bolehBuka) { upd({ status: "tidak_terisi", alasan_status: rek.alasan, puncak: st.puncak, dinilai_sampai: terakhirTutup }); continue; }
      // isi NYATA = quote sekarang; lilin sesudah pemicu dalam batch ini dilewati (belum berposisi saat itu)
      const q = await deps.qMasuk(r.ca, modal);
      if (q.harga === null) { upd({ status: "tidak_terisi", alasan_status: `quote beli gagal: ${q.gagal}`, puncak: st.puncak, dinilai_sampai: terakhirTutup, harga_pemicu_masuk: st.pemicuMasuk }); continue; }
      upd({ status: "aktif", puncak: st.puncak, dinilai_sampai: terakhirTutup, masuk_ts: nowS, lilin_masuk_ts: st.masukTs, q_masuk_pada: nowMs, harga_pemicu_masuk: st.pemicuMasuk, harga_masuk: q.harga ?? st.pemicuMasuk,
        q_harga_masuk: q.harga, q_token_raw: q.raw, q_gagal: q.gagal, harga_terakhir: st.terakhir });
      continue;
    }
    if (st.peristiwa === "keluar" || (r.status === "aktif" && batasLewat)) {
      const pemicu = st.peristiwa === "keluar" ? st.pemicuKeluar ?? null : r.harga_terakhir;
      const alasan = st.peristiwa === "keluar" ? st.alasan : "hari7";
      const qk = r.q_token_raw ? await deps.qKeluar(r.ca, r.q_token_raw) : { harga: null, gagal: "jual: tanpa quote beli" };
      upd({ keluar_ts: nowS, lilin_keluar_ts: st.peristiwa === "keluar" ? st.keluarTs : null, harga_pemicu_keluar: pemicu, alasan_keluar: alasan, dinilai_sampai: st.sampai ?? terakhirTutup, harga_terakhir: st.terakhir,
        ...(qk.harga !== null ? { status: "tutup", harga_keluar: qk.harga, q_harga_keluar: qk.harga, q_keluar_pada: nowMs } : { q_gagal: [r.q_gagal, qk.gagal].filter(Boolean).join("; ") }) });
      continue;
    }
    if (st.peristiwa === "kedaluwarsa" || (r.status === "pantau" && batasLewat)) { upd({ status: "kedaluwarsa", puncak: st.puncak, dinilai_sampai: terakhirTutup }); continue; }
    upd({ puncak: st.puncak, dinilai_sampai: st.sampai ?? r.dinilai_sampai, harga_terakhir: st.terakhir });
    await new Promise((res) => setTimeout(res, 300));
  }
  return n;
}

/** Ringkasan untuk /ujikertas. */
export function ringkasDipKertas(): string {
  const db = getDb();
  const judul: Record<ArmDip, string> = { d70: "tunggu tutup ≤30 % PUNCAK", s50: "tunggu tutup ≤50 % HARGA SINYAL", k15: "KONTROL: masuk langsung",
    r70: "tunggu tutup ≤30 % PUNCAK", r80: "tunggu tutup ≤20 % PUNCAK", rk: "KONTROL: masuk langsung" };
  return [...ARM_DIP, ...ARM_RUNNER].map((arm) => {
    const runner = (ARM_RUNNER as readonly string[]).includes(arm);
    const c = db.prepare("SELECT status, COUNT(*) n FROM dip_kertas WHERE arm = ? GROUP BY status").all(arm) as Array<{ status: string; n: number }>;
    const rek = rekeningD(arm);
    const tutup = db.prepare("SELECT harga_masuk m, harga_keluar k FROM dip_kertas WHERE arm = ? AND status = 'tutup'").all(arm) as Array<{ m: number; k: number }>;
    const menang = tutup.filter((r) => r.k > r.m).length;
    const q = db.prepare("SELECT q_harga_masuk m, q_harga_keluar k, q_gagal g FROM dip_kertas WHERE arm = ? AND status = 'tutup'").all(arm) as Array<{ m: number | null; k: number | null; g: string | null }>;
    const qOk = q.filter((r) => r.m && r.k);
    const belum = (db.prepare("SELECT COUNT(*) n FROM dip_kertas WHERE arm = ? AND (status = 'belum_selesai' OR (status = 'aktif' AND keluar_ts IS NOT NULL))").get(arm) as { n: number }).n;
    const qRata = qOk.length ? qOk.reduce((x, r) => x + (r.k! / r.m! - 1), 0) / qOk.length : null;
    return [
      runner ? `<b>runner_${arm}</b> (call pertama MC $1–20 jt, token ≤ 30 hari → ${judul[arm]} → jual tutup ≥1,5× · 7 hari · tanpa SL) — ${c.map((x) => `${x.status} ${x.n}`).join(" · ") || "belum ada sinyal"}`
        : `<b>conv_${arm}</b> (KOL ke-2 ≤24 j → ${judul[arm]} → jual tutup ≥1,5× · 7 hari · tanpa SL) — ${c.map((x) => `${x.status} ${x.n}`).join(" · ") || "belum ada sinyal"}`,
      `💼 rekening $${runner ? 100 : 50} (slot ${runner ? 20 : 10}, batas rugi $${runner ? 50 : 25}, biaya GMGN bersih): ekuitas $${rek.ekuitas.toFixed(2)} (stres $${rek.stres.ekuitas.toFixed(2)}) · kas $${rek.kas.toFixed(2)} · tutup ${tutup.length} (menang ${menang})`,
      `🧾 quote Jupiter (tutup): ${qOk.length}/${q.length} dengan quote masuk & keluar tersedia (quote ≠ bukti transaksi)${qRata === null ? "" : ` · rata-rata ${(qRata * 100).toFixed(1)}%`} · belum terselesaikan (tanpa quote jual) ${belum}`,
    ].join("\n");
  }).join("\n\n");
}
