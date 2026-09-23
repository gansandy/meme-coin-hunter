// PAPER conv_d70 (24 Sep 2026, riset PM + dibekukan sebelum data prospektif; docs/riset/D70-paper-beku.md).
// Hipotesis: token Solana yang dibeli KOL ke-2 BERBEDA ≤ 24 jam sesudah KOL pertama (konfluensi copyfomo) sering
// dipompa lalu jatuh dalam; membeli SETELAH koreksi dalam (tutup lilin 15 mnt ≤ 30 % puncak sesudah sinyal) lalu jual di
// 1,5× unggul dibanding beli saat sinyal. Backtest konservatif (masuk/keluar di CLOSE lilin, bukan sumbu): copyfomo n148
// +31 %/posisi, on-chain KOL ≥$200k n140 +25 % (biaya Jupiter) — HIPOTESIS, banyak kombinasi diuji → hanya prospektif dinilai.
// Tidak mengirim kartu, tidak menyentuh posisi/live. Aturan beku: jangan ubah angka di bawah selama periode uji.
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { fetchKlineOpenRentang } from "../collectors/gmgnOpen.js";
import { hitungRekening, nilaiBersih } from "./ujiKertas.js";
import { biayaTetapPerTxUsd, feeTotalPct } from "../dagang/biaya.js";
import { logger } from "../util/logger.js";

export const ATURAN_D70 = { ddPct: 70, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168, jendelaKolJam: 24, mcMaksUsd: 50_000_000 } as const;
// Arm kedua (dibekukan ±04:22, sebelum data prospektif): patokan = HARGA SINYAL (close lilin pertama ≥ sinyal+120 dtk), masuk saat
// close ≤ 50 % patokan, jual close ≥ 1,5×. Backtest: copyfomo SOL n136 +31 %, on-chain ≥$200k n137 +23 %, Robinhood n167 +8 %.
export const ATURAN_S50 = { levelX: 0.5, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168 } as const;
// Arm kontrol k15 (Astra): masuk LANGSUNG pada sinyal konfluensi yang sama (close lilin pertama ≥ sinyal+120 dtk), TP/horizon/biaya sama.
export const ARM_DIP = ["d70", "s50", "k15"] as const;
export type ArmDip = (typeof ARM_DIP)[number];
const LILIN_DTK = 900;
const JAM_1M_DTK = 3600; // jam pertama sesudah sinyal memakai lilin 1 mnt (sama dengan backtest)

export interface LilinD { ts: number; open: number; high: number; low: number; close: number }
export interface KeadaanD { puncak: number | null; masukTs: number | null; hargaMasuk: number | null; keluarTs: number | null; hargaKeluar: number | null; alasan: string | null; terakhir: number | null }

/**
 * FUNGSI MURNI (bertahap): proses lilin 15 mnt yang SUDAH TUTUP (urut waktu, detik) sejak titik terakhir.
 * t0 = waktu sinyal (detik). Lilin sebelum t0+120 dtk diabaikan. Puncak hanya dari lilin SEBELUM lilin pemicu.
 * Masuk: close ≤ puncak × (1 − dd) → harga close × slipMasuk. Keluar: close ≥ masuk × tp → close × slipKeluar.
 * Batas: lilin ber-ts > t0 + umurJam → keluar di close lilin terakhir sebelumnya ("hari7"); belum masuk → kedaluwarsa.
 */
export function langkahD70(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_D70): KeadaanD & { selesai: boolean } {
  return langkahDip("d70", st, lilin, t0, a.ddPct / 100, a.tpX, a);
}
/** FUNGSI MURNI S50: sama dengan D70 tetapi patokan = close lilin pertama ≥ t0+120 dtk (disimpan di `puncak`), masuk close ≤ 0,5 × patokan. */
export function langkahS50(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_S50): KeadaanD & { selesai: boolean } {
  return langkahDip("s50", st, lilin, t0, 1 - a.levelX, a.tpX, a);
}
/** FUNGSI MURNI K15 (kontrol): masuk di close lilin pertama ≥ t0+120 dtk, keluar sama (close ≥ 1,5× / hari 7). */
export function langkahK15(st: KeadaanD, lilin: LilinD[], t0: number, a = ATURAN_S50): KeadaanD & { selesai: boolean } {
  return langkahDip("k15", st, lilin, t0, 0, a.tpX, a);
}
function langkahDip(arm: ArmDip, st: KeadaanD, lilin: LilinD[], t0: number, turun: number, tpX: number,
  a: { slipMasuk: number; slipKeluar: number; mulaiDetik: number; umurJam: number }): KeadaanD & { selesai: boolean } {
  const s = { ...st };
  const akhir = t0 + a.umurJam * 3600;
  for (const c of lilin) {
    if (s.keluarTs !== null) break;
    if (c.ts < t0 + a.mulaiDetik) continue;
    if (c.ts > akhir) {
      if (s.hargaMasuk !== null) { s.keluarTs = c.ts; s.hargaKeluar = s.terakhir ?? c.open; s.alasan = "hari7"; }
      return { ...s, selesai: true };
    }
    if (s.hargaMasuk === null && arm === "k15") { s.puncak = c.close; s.hargaMasuk = c.close * a.slipMasuk; s.masukTs = c.ts; s.terakhir = c.close; continue; }
    if (s.hargaMasuk === null) {
      if (s.puncak !== null && s.puncak > 0 && c.close <= s.puncak * (1 - turun)) { s.hargaMasuk = c.close * a.slipMasuk; s.masukTs = c.ts; s.terakhir = c.close; continue; }
      if (arm === "d70") s.puncak = Math.max(s.puncak ?? 0, c.high);
      else if (s.puncak === null) s.puncak = c.close; // s50: patokan tetap = close lilin pertama
      continue;
    }
    s.terakhir = c.close;
    if (c.close >= s.hargaMasuk * tpX) { s.keluarTs = c.ts; s.hargaKeluar = c.close * a.slipKeluar; s.alasan = "tp"; }
  }
  return { ...s, selesai: s.keluarTs !== null };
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

type BarisD = { id: number; arm: ArmDip; ca: string; chain: string; pada: number; status: string; puncak: number | null; dinilai_sampai: number | null; masuk_ts: number | null; harga_masuk: number | null; keluar_ts: number | null; harga_keluar: number | null; alasan_keluar: string | null; harga_terakhir: number | null };

function rekeningD(arm: ArmDip) {
  const cfg = getConfig().ujiKertas;
  const rek = { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 };
  const rows = getDb().prepare("SELECT status, harga_masuk, harga_keluar, harga_terakhir, chain FROM dip_kertas WHERE arm = ? AND status IN ('aktif','tutup')").all(arm) as Array<{ status: string; harga_masuk: number; harga_keluar: number | null; harga_terakhir: number | null; chain: string }>;
  const baris = rows.map((r) => ({ status: r.status, chain: r.chain, hasil_x: r.status === "tutup" ? (r.harga_keluar ?? 0) / r.harga_masuk : r.harga_terakhir ? r.harga_terakhir / r.harga_masuk : null }));
  return hitungRekening(baris, rek, cfg.modalUsd, (x, ch) => nilaiBersih(x, cfg.modalUsd, feeTotalPct({ chain: ch }), biayaTetapPerTxUsd(ch)));
}

// ── v2 (24 Sep 04:28, arahan Astra): identitas aset dari metadata Jupiter + fill dari QUOTE pertama sesudah keputusan ──
const JUP = "https://lite-api.jup.ag";
const SOL = "So11111111111111111111111111111111111111112";
const TAG_BUKAN_MEME = ["xstocks", "stocks", "rwa", "stablecoin"];
interface MetaToken { decimals: number | null; tags: string[] }
async function metaJupiter(mint: string): Promise<MetaToken | null> {
  try {
    const j = (await (await fetch(`${JUP}/tokens/v2/search?query=${mint}`, { signal: AbortSignal.timeout(8000) })).json()) as Array<{ id?: string; decimals?: number; tags?: string[] }>;
    const t = j.find((x) => x.id === mint);
    return t ? { decimals: typeof t.decimals === "number" ? t.decimals : null, tags: t.tags ?? [] } : null;
  } catch { return null; }
}
async function quoteJup(input: string, output: string, amount: string): Promise<string | null> {
  const r = await fetch(`${JUP}/swap/v1/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=300`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const q = (await r.json()) as { outAmount?: string };
  return q.outAmount && Number(q.outAmount) > 0 ? q.outAmount : null;
}
async function hargaSolUsd(): Promise<number | null> {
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
  if (db.prepare("SELECT 1 FROM dip_kertas WHERE chain = 'solana' AND ca = ? LIMIT 1").get(ca)) return false;
  const meta = await metaJupiter(ca);
  const tagBukan = (meta?.tags ?? []).find((t) => TAG_BUKAN_MEME.includes(t.toLowerCase()));
  const kecuali = tagBukan ? `dikecualikan: tag ${tagBukan}` : mc !== null && mc > ATURAN_D70.mcMaksUsd ? `dikecualikan: MC sinyal > $50 jt` : null;
  let baru = false;
  for (const arm of ARM_DIP) {
    const r = db.prepare("INSERT OR IGNORE INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status, alasan_status) VALUES (?, ?, 'solana', ?, ?, ?, ?, ?)")
      .run(arm, ca, pada, handle.slice(0, 60), mc, kecuali ? "dikecualikan" : "pantau", kecuali);
    baru = baru || r.changes > 0;
  }
  return baru;
}

/** Tiap 5 mnt: baca lilin 15 mnt yang sudah tutup untuk baris pantau/aktif (≤ maks per tick). */
export async function dipKertasTick(nowMs = Date.now(), maks = 12): Promise<number> {
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);
  const modal = getConfig().ujiKertas.modalUsd;
  const rows = db.prepare(`SELECT * FROM dip_kertas WHERE status IN ('pantau','aktif')
      AND (dinilai_sampai IS NULL OR dinilai_sampai + CASE WHEN dinilai_sampai < pada / 1000 + ? THEN 120 ELSE ? END <= ?) ORDER BY COALESCE(dinilai_sampai, 0) LIMIT ?`)
    .all(JAM_1M_DTK, 2 * LILIN_DTK, nowS, maks) as Array<BarisD & { q_token_raw: string | null; q_gagal: string | null }>;
  let n = 0;
  for (const r of rows) {
    const t0 = Math.floor(r.pada / 1000);
    // SAMA DENGAN BACKTEST: lilin 1 mnt untuk [sinyal − 60 dtk, sinyal + 1 jam], lilin 15 mnt sesudahnya; hanya lilin yang sudah tutup.
    const dariS = r.dinilai_sampai !== null ? r.dinilai_sampai + 1 : t0 - 60;
    let tutup: LilinD[] = [];
    try {
      if (dariS < t0 + JAM_1M_DTK) {
        const a = await fetchKlineOpenRentang("solana", r.ca, "1m", dariS * 1000, Math.min(nowMs, (t0 + JAM_1M_DTK) * 1000), 0);
        tutup = a.filter((c) => c.ts >= dariS && c.ts < t0 + JAM_1M_DTK && c.ts + 60 <= nowS);
      }
      if (nowS > t0 + JAM_1M_DTK) {
        const mulai15 = Math.max(dariS, t0 + JAM_1M_DTK + 1);
        const b = await fetchKlineOpenRentang("solana", r.ca, "15m", mulai15 * 1000, nowMs, 0);
        tutup = tutup.concat(b.filter((c) => c.ts >= mulai15 && c.ts + LILIN_DTK <= nowS));
      }
    } catch (err) { logger.warn({ err: String(err) }, "dip kertas: lilin gagal"); continue; }
    const st0: KeadaanD = { puncak: r.puncak, masukTs: r.masuk_ts, hargaMasuk: r.harga_masuk, keluarTs: r.keluar_ts, hargaKeluar: r.harga_keluar, alasan: r.alasan_keluar, terakhir: r.harga_terakhir };
    const st = r.arm === "s50" ? langkahS50(st0, tutup, t0) : r.arm === "k15" ? langkahK15(st0, tutup, t0) : langkahD70(st0, tutup, t0);
    const sampai = tutup.length ? tutup[tutup.length - 1]!.ts : r.dinilai_sampai;
    const batasLewat = t0 + ATURAN_D70.umurJam * 3600 + 2 * LILIN_DTK < nowS;
    let status = r.status;
    let qMasuk: { harga: number | null; raw: string | null; gagal: string | null } | null = null;
    let qKeluar: { harga: number | null; gagal: string | null } | null = null;
    if (r.status === "pantau" && st.hargaMasuk !== null) {
      const rek = rekeningD(r.arm);
      if (!rek.bolehBuka) status = "tidak_terisi";
      else { status = "aktif"; qMasuk = await quoteMasuk(r.ca, modal); }
    }
    if (status === "aktif" && st.keluarTs === null && batasLewat) { st.keluarTs = nowS; st.hargaKeluar = st.terakhir; st.alasan = "hari7"; } // tanpa lilin sesudah hari 7
    if (status === "aktif" && st.keluarTs !== null) {
      status = "tutup";
      const raw = qMasuk?.raw ?? r.q_token_raw;
      qKeluar = raw ? await quoteKeluar(r.ca, raw) : { harga: null, gagal: "jual: tanpa quote beli" };
    }
    if (status === "pantau" && st.hargaMasuk === null && (st.selesai || batasLewat)) status = "kedaluwarsa";
    const gagal = [r.q_gagal, qMasuk?.gagal, qKeluar?.gagal].filter(Boolean).join("; ") || null;
    db.prepare(`UPDATE dip_kertas SET puncak = ?, dinilai_sampai = ?, masuk_ts = ?, harga_masuk = ?, keluar_ts = ?, harga_keluar = ?, alasan_keluar = ?, harga_terakhir = ?, status = ?,
        q_harga_masuk = COALESCE(q_harga_masuk, ?), q_token_raw = COALESCE(q_token_raw, ?), q_harga_keluar = COALESCE(q_harga_keluar, ?), q_gagal = ? WHERE id = ?`)
      .run(st.puncak, sampai, status === "tidak_terisi" ? null : st.masukTs, status === "tidak_terisi" ? null : st.hargaMasuk, st.keluarTs, st.hargaKeluar, st.alasan, st.terakhir, status,
        qMasuk?.harga ?? null, qMasuk?.raw ?? null, qKeluar?.harga ?? null, gagal, r.id);
    n++;
    await new Promise((res) => setTimeout(res, 800));
  }
  return n;
}

/** Ringkasan untuk /ujikertas. */
export function ringkasDipKertas(): string {
  const db = getDb();
  const judul: Record<ArmDip, string> = { d70: "tunggu tutup ≤30 % PUNCAK", s50: "tunggu tutup ≤50 % HARGA SINYAL", k15: "KONTROL: masuk langsung" };
  return ARM_DIP.map((arm) => {
    const c = db.prepare("SELECT status, COUNT(*) n FROM dip_kertas WHERE arm = ? GROUP BY status").all(arm) as Array<{ status: string; n: number }>;
    const rek = rekeningD(arm);
    const tutup = db.prepare("SELECT harga_masuk m, harga_keluar k FROM dip_kertas WHERE arm = ? AND status = 'tutup'").all(arm) as Array<{ m: number; k: number }>;
    const menang = tutup.filter((r) => r.k > r.m).length;
    const q = db.prepare("SELECT q_harga_masuk m, q_harga_keluar k, q_gagal g FROM dip_kertas WHERE arm = ? AND status = 'tutup'").all(arm) as Array<{ m: number | null; k: number | null; g: string | null }>;
    const qOk = q.filter((r) => r.m && r.k);
    const qRata = qOk.length ? qOk.reduce((x, r) => x + (r.k! / r.m! - 1), 0) / qOk.length : null;
    return [
      `<b>conv_${arm}</b> (KOL ke-2 ≤24 j → ${judul[arm]} → jual tutup ≥1,5× · 7 hari · tanpa SL) — ${c.map((x) => `${x.status} ${x.n}`).join(" · ") || "belum ada sinyal"}`,
      `💼 rekening $50 (slot 10, batas rugi $25, biaya GMGN bersih): ekuitas $${rek.ekuitas.toFixed(2)} · kas $${rek.kas.toFixed(2)} · tutup ${tutup.length} (menang ${menang})`,
      `🧾 quote Jupiter (tutup): ${qOk.length}/${q.length} terbukti bisa dieksekusi${qRata === null ? "" : ` · rata-rata ${(qRata * 100).toFixed(1)}%`} · tanpa quote jual ${q.filter((r) => (r.g ?? "").includes("jual")).length}`,
    ].join("\n");
  }).join("\n\n");
}
