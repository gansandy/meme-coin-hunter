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
import { quoteRoundtrip } from "./dipliq.js";
import { biayaTetapPerTxUsd, feeTotalPct } from "../dagang/biaya.js";
import { logger } from "../util/logger.js";

export const ATURAN_D70 = { ddPct: 70, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168, jendelaKolJam: 24, mcMaksUsd: 50_000_000 } as const;
// Arm kedua (dibekukan ±04:30, sebelum data prospektif): patokan = HARGA SINYAL (close lilin pertama ≥ sinyal+120 dtk), masuk saat
// close ≤ 50 % patokan, jual close ≥ 1,5×. Backtest: copyfomo SOL n136 +31 %, on-chain ≥$200k n137 +23 %, Robinhood n167 +8 %.
export const ATURAN_S50 = { levelX: 0.5, tpX: 1.5, slipMasuk: 1.02, slipKeluar: 0.98, mulaiDetik: 120, umurJam: 168 } as const;
export const ARM_DIP = ["d70", "s50"] as const;
export type ArmDip = (typeof ARM_DIP)[number];
const LILIN_DTK = 900;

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

/** Catat sinyal baru (dipanggil conviction.ts). true = baris baru. */
export function catatSinyalD(ca: string, handle: string, pada: number, mc: number | null): boolean {
  if (ca.startsWith("Xs") || (mc !== null && mc > ATURAN_D70.mcMaksUsd)) return false; // saham tertokenisasi / aset besar
  let baru = false;
  for (const arm of ARM_DIP) {
    const r = getDb().prepare("INSERT OR IGNORE INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status) VALUES (?, ?, 'solana', ?, ?, ?, 'pantau')").run(arm, ca, pada, handle.slice(0, 60), mc);
    baru = baru || r.changes > 0;
  }
  return baru;
}

/** Tiap 5 mnt: baca lilin 15 mnt yang sudah tutup untuk baris pantau/aktif (≤ maks per tick). */
export async function dipKertasTick(nowMs = Date.now(), maks = 12): Promise<number> {
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);
  const rows = db.prepare(`SELECT * FROM dip_kertas WHERE status IN ('pantau','aktif') AND (dinilai_sampai IS NULL OR dinilai_sampai + ? <= ?) ORDER BY COALESCE(dinilai_sampai, 0) LIMIT ?`)
    .all(2 * LILIN_DTK, nowS, maks) as BarisD[];
  let n = 0;
  for (const r of rows) {
    const t0 = Math.floor(r.pada / 1000);
    const dari = r.dinilai_sampai !== null ? (r.dinilai_sampai + 1) * 1000 : r.pada;
    let lil: LilinD[];
    try { lil = await fetchKlineOpenRentang("solana", r.ca, "15m", dari, nowMs, 0); } catch (err) { logger.warn({ err: String(err) }, "dip kertas: lilin gagal"); continue; }
    const tutup = lil.filter((c) => c.ts + LILIN_DTK <= nowS); // hanya lilin yang sudah tutup
    const st0: KeadaanD = { puncak: r.puncak, masukTs: r.masuk_ts, hargaMasuk: r.harga_masuk, keluarTs: r.keluar_ts, hargaKeluar: r.harga_keluar, alasan: r.alasan_keluar, terakhir: r.harga_terakhir };
    const st = r.arm === "s50" ? langkahS50(st0, tutup, t0) : langkahD70(st0, tutup, t0);
    const sampai = tutup.length ? tutup[tutup.length - 1]!.ts : r.dinilai_sampai;
    let status = r.status;
    let q: number | null = null;
    if (r.status === "pantau" && st.hargaMasuk !== null) {
      const rek = rekeningD(r.arm);
      if (!rek.bolehBuka) status = "tidak_terisi";
      else {
        status = "aktif";
        try { q = (await quoteRoundtrip(r.ca, getConfig().ujiKertas.modalUsd)).roundtripPct; } catch { q = null; }
      }
    }
    if (status === "aktif" && st.keluarTs !== null) status = "tutup";
    if (status === "pantau" && st.selesai && st.hargaMasuk === null) status = "kedaluwarsa";
    if (status === "pantau" && t0 + ATURAN_D70.umurJam * 3600 + 2 * LILIN_DTK < nowS && st.hargaMasuk === null) status = "kedaluwarsa"; // token mati tanpa lilin
    if (status === "aktif" && t0 + ATURAN_D70.umurJam * 3600 + 2 * LILIN_DTK < nowS && st.keluarTs === null) { // tidak ada lilin sesudah hari 7
      st.keluarTs = nowS; st.hargaKeluar = st.terakhir; st.alasan = "hari7"; status = "tutup";
    }
    db.prepare(`UPDATE dip_kertas SET puncak = ?, dinilai_sampai = ?, masuk_ts = ?, harga_masuk = ?, keluar_ts = ?, harga_keluar = ?, alasan_keluar = ?, harga_terakhir = ?, status = ?, q_roundtrip_pct = COALESCE(q_roundtrip_pct, ?) WHERE id = ?`)
      .run(st.puncak, sampai, status === "tidak_terisi" ? null : st.masukTs, status === "tidak_terisi" ? null : st.hargaMasuk, st.keluarTs, st.hargaKeluar, st.alasan, st.terakhir, status, q, r.id);
    n++;
    await new Promise((res) => setTimeout(res, 800));
  }
  return n;
}

/** Ringkasan untuk /ujikertas. */
export function ringkasDipKertas(): string {
  const db = getDb();
  const judul: Record<ArmDip, string> = { d70: "tunggu tutup ≤30 % PUNCAK", s50: "tunggu tutup ≤50 % HARGA SINYAL" };
  return ARM_DIP.map((arm) => {
    const c = db.prepare("SELECT status, COUNT(*) n FROM dip_kertas WHERE arm = ? GROUP BY status").all(arm) as Array<{ status: string; n: number }>;
    const rek = rekeningD(arm);
    const tutup = db.prepare("SELECT harga_masuk m, harga_keluar k FROM dip_kertas WHERE arm = ? AND status = 'tutup'").all(arm) as Array<{ m: number; k: number }>;
    const menang = tutup.filter((r) => r.k > r.m).length;
    return [
      `<b>conv_${arm}</b> (KOL ke-2 ≤24 j → ${judul[arm]} → jual tutup ≥1,5× · 7 hari · tanpa SL) — ${c.map((x) => `${x.status} ${x.n}`).join(" · ") || "belum ada sinyal"}`,
      `💼 rekening $50 (slot 10, batas rugi $25, biaya GMGN bersih): ekuitas $${rek.ekuitas.toFixed(2)} · kas $${rek.kas.toFixed(2)} · tutup ${tutup.length} (menang ${menang})`,
    ].join("\n");
  }).join("\n\n");
}
