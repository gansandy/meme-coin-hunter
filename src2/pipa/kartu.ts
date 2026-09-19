// PIPA FASE 1 — kartu & topik Telegram. Kuota ≤ N kartu/jam PER TOPIK, dedup per token 6 jam (klaim atomik lewat
// UNIQUE `pipa_kartu.kunci`), CA selalu dalam backtick. Bila grup/topik belum dipasang → chat utama + awalan topik.
import type Database from "better-sqlite3";
import { getConfig, saveConfig, type Config } from "../config.js";
import { notifyPipa } from "../events.js";
import type { HasilGerbang as GerbangBd } from "../belajar/bd.js";
import type { Rencana } from "../belajar/penulisRencana.js";

// ENAM topik (keputusan pemilik 19 Sep), urut: alpha → standardCheck → deepAnalysis → runnerDetection (8 cek mikro + skor
// SEBELUM entry, Fase 2) → readyEntry → runnerState (pemantauan SESUDAH entry).
export type TopikPipa = "alpha" | "cekStandar" | "forensik" | "deteksiRunner" | "siapEntry" | "pascaEntry";
export const TOPIK_PIPA: TopikPipa[] = ["alpha", "cekStandar", "forensik", "deteksiRunner", "siapEntry", "pascaEntry"];
export const NAMA_TOPIK: Record<TopikPipa, string> = {
  alpha: "🛰 ALPHA", cekStandar: "✅ CEK STANDAR", forensik: "🔬 DEEP ANALYSIS", deteksiRunner: "🏃 RUNNER DETECTION", siapEntry: "📐 READY ENTRY", pascaEntry: "🧭 RUNNER STATE",
};
export const topikSah = (s: string | null | undefined): s is TopikPipa => !!s && (TOPIK_PIPA as string[]).includes(s);

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };

// ═══════════════════════════ 1. Tujuan & pengiriman ═══════════════════════════

/** Ke mana kartu topik ini dikirim. null = grup/topik belum dipasang → chat utama. */
export function tujuanTopik(tg: Config["telegram"], topik: TopikPipa): { chatId: number; threadId: number } | null {
  const g = tg.grupPipa;
  if (!g || !g.chatId) return null;
  const t = g.topik[topik];
  return t ? { chatId: g.chatId, threadId: t } : null;
}

export interface PengirimTopik {
  ke(chat: number, teks: string, threadId: number): Promise<number | null>;
  utama(teks: string): Promise<number | null>;
}

/** Kirim ke topik; bila belum dipasang ATAU kiriman gagal → chat utama dengan awalan nama topik. Tidak ada pesan hilang. */
export async function kirimKeTopik(topik: TopikPipa, pesan: string, p: PengirimTopik, tg: Config["telegram"] = getConfig().telegram): Promise<"topik" | "utama" | "gagal"> {
  const t = tujuanTopik(tg, topik);
  if (t) { if ((await p.ke(t.chatId, pesan, t.threadId)) !== null) return "topik"; }
  return (await p.utama(`${NAMA_TOPIK[topik]}\n${pesan}`)) !== null ? "utama" : "gagal";
}

/**
 * `/pasang <topik>` yang diketik pemilik DI DALAM topik. Murni terhadap Telegram: menerima chat id + thread id dari
 * pesan, menyimpan lewat `saveConfig`. Thread id kosong (diketik di luar topik / grup tanpa forum) DITOLAK.
 */
export function pasangTopik(teks: string, chatId: number, threadId: number | null | undefined, simpan: (c: Config) => unknown = saveConfig): { ok: boolean; pesan: string; topik: TopikPipa | null } {
  const nama = (teks.trim().split(/\s+/)[1] ?? "").trim();
  // Nama tampilan pilihan pemilik (19 Sep): Deep Analysis (dulu forensik) & Runner State (dulu pasca-entry). Kunci
  // internal TIDAK diganti supaya config/tabel lama tetap sah; /pasang menerima nama baru maupun lama.
  const ALIAS: Record<string, TopikPipa> = {
    deepanalysis: "forensik", deep: "forensik", deepanalisis: "forensik",
    runnerdetection: "deteksiRunner", detection: "deteksiRunner", deteksirunner: "deteksiRunner",
    runnerstate: "pascaEntry", runner: "pascaEntry",
    standardcheck: "cekStandar", standard: "cekStandar", readyentry: "siapEntry", ready: "siapEntry",
  };
  const kunci = nama.toLowerCase().replace(/[^a-z]/g, "");
  const cocok = TOPIK_PIPA.find((t) => t.toLowerCase() === kunci) ?? ALIAS[kunci];
  if (!cocok) return { ok: false, topik: null, pesan: "Pakai: /pasang <alpha|standardCheck|deepAnalysis|runnerDetection|readyEntry|runnerState> — diketik DI DALAM topik yang dituju." };
  if (!threadId || !Number.isFinite(threadId)) return { ok: false, topik: cocok, pesan: "Perintah ini harus diketik DI DALAM sebuah topik (grup ber-forum). Pesan ini tidak membawa message_thread_id." };
  const c = getConfig();
  const g = c.telegram.grupPipa;
  if (g.chatId && g.chatId !== chatId) {
    // pindah grup: topik lama tidak berlaku di grup baru
    g.topik = { alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0 };
  }
  g.chatId = chatId;
  g.topik[cocok] = threadId;
  simpan(c);
  const sisa = TOPIK_PIPA.filter((t) => !g.topik[t]);
  return { ok: true, topik: cocok, pesan: `✅ Topik ini terpasang sebagai ${NAMA_TOPIK[cocok]} (chat ${chatId}, thread ${threadId}).` + (sisa.length ? `\nBelum dipasang: ${sisa.join(", ")}.` : "\nSemua topik pipa sudah terpasang.") };
}

// ═══════════════════════════ 2. Kuota & dedup ═══════════════════════════

export interface OpsiKartu { tanpaDedup?: boolean; kirim?: (topik: TopikPipa, teks: string) => void }

/**
 * Klaim slot kartu lalu kirim. false = kuota jam ini habis ATAU token ini sudah berkartu di topik ini dalam ember
 * dedup. Klaim = INSERT OR IGNORE pada kunci unik → dua proses tidak bisa mengirim kartu yang sama.
 */
export function kirimKartuPipa(db: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number, opsi: OpsiKartu = {}): boolean {
  const cfg = getConfig().pipa;
  const n = aman(() => (db.prepare("SELECT COUNT(*) n FROM pipa_kartu WHERE topik = ? AND pada >= ?").get(topik, now - 3600e3) as { n: number }).n, 0);
  if (n >= cfg.maksKartuPerJam) return false;
  const caKunci = ca.toLowerCase();
  const ember = Math.floor(now / (cfg.dedupJam * 3600e3));
  const kunci = opsi.tanpaDedup ? `${topik}|${chain}|${caKunci}|t${now}` : `${topik}|${chain}|${caKunci}|${ember}`;
  if (!opsi.tanpaDedup) {
    // dedup BERGULIR (bukan hanya batas ember): kartu token ini di topik ini dalam 6 jam terakhir
    const ada = aman(() => db.prepare("SELECT 1 FROM pipa_kartu WHERE topik = ? AND chain = ? AND ca_kunci = ? AND pada >= ? LIMIT 1").get(topik, chain, caKunci, now - cfg.dedupJam * 3600e3), undefined);
    if (ada) return false;
  }
  const tujuan = tujuanTopik(getConfig().telegram, topik) ? "topik" : "utama";
  const h = aman(() => db.prepare("INSERT OR IGNORE INTO pipa_kartu (kunci, topik, chain, ca_kunci, pada, tujuan) VALUES (?, ?, ?, ?, ?, ?)").run(kunci, topik, chain, caKunci, now, tujuan), null);
  if (!h || h.changes !== 1) return false;
  (opsi.kirim ?? notifyPipa)(topik, teks);
  return true;
}

// ═══════════════════════════ 3. Isi kartu ═══════════════════════════

const uang = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "❔";
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)} jt`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)} rb`;
  return `$${n.toFixed(0)}`;
};
const jamWib = (ms: number): string => new Date(ms + 7 * 3600e3).toISOString().slice(11, 16) + " WIB";
const kepala = (judul: string, symbol: string | null, chain: string, ca: string): string => `${judul} — $${symbol ?? "?"} (${chain})\n\`${ca}\``;
const NAMA_KELUARGA: Record<string, string> = { A: "beli nyata", B: "atensi KOL", C: "pasar", D: "grup" };

export function kartuAlpha(r: { symbol: string | null; chain: string; ca: string; sumber: Array<{ sumber: string; keluarga: string; n: number; pertama: number; handle: string[]; usdMaks: number | null }>; keluarga: string[]; kuat: string | null; alasanLayak: string; pertama: number }): string {
  const baris = r.sumber.slice(0, 8).map((s) =>
    `• [${s.keluarga}] ${s.sumber} ×${s.n} · ${jamWib(s.pertama)}${s.handle.length ? ` · ${s.handle.slice(0, 4).join(", ")}` : ""}${s.usdMaks !== null ? ` · maks ${uang(s.usdMaks)}` : ""}`);
  return [
    kepala("🛰 ALPHA", r.symbol, r.chain, r.ca),
    `Keluarga: ${r.keluarga.map((k) => `${k} ${NAMA_KELUARGA[k] ?? ""}`.trim()).join(" · ")}`,
    `Masuk karena: ${r.alasanLayak}`,
    `Pertama terlihat ${jamWib(r.pertama)}`,
    ...baris,
    "Lanjut ke cek standar (T0). Kartu ini BUKAN ajakan beli.",
  ].join("\n");
}

export type VonisPipa = "LOLOS" | "TOLAK" | "UNKNOWN";
const IKON: Record<VonisPipa, string> = { LOLOS: "✅", TOLAK: "❌", UNKNOWN: "❔" };

export function kartuCekStandar(f: { symbol: string | null; chain: string; ca: string; vonis: VonisPipa; alasan: string; mc: number | null; liq: number | null; umurJam: number | null; jalur: string | null; scan: string | null; periksa: Array<{ nama: string; vonis: VonisPipa; detail: string }> }): string {
  return [
    kepala(`${IKON[f.vonis]} CEK STANDAR ${f.vonis}`, f.symbol, f.chain, f.ca),
    `MC ${uang(f.mc)} · liq ${uang(f.liq)} · umur ${f.umurJam === null ? "❔" : f.umurJam < 48 ? `${f.umurJam.toFixed(1)} jam` : `${(f.umurJam / 24).toFixed(1)} hari`} · jalur ${f.jalur ?? "❔"}`,
    ...f.periksa.map((p) => `${IKON[p.vonis]} ${p.nama}: ${p.detail}`),
    ...(f.scan ? [`🤖 ${f.scan}`] : ["🤖 scan grup: tidak ada balasan (bukan berarti aman)"]),
    `Putusan: ${f.alasan}`,
    ...(f.vonis === "UNKNOWN" ? ["❔ UNKNOWN ≠ lolos — token BERHENTI di sini sampai datanya terukur."] : []),
  ].join("\n");
}

export function kartuForensik(f: { symbol: string | null; chain: string; ca: string; vonis: VonisPipa; alasan: string; gerbang: GerbangBd | null; tambahan: Array<{ nama: string; ikon: "✅" | "⚠️" | "❌" | "❔"; detail: string }>; deep5: Array<{ nama: string; nilai: string }>; deep?: string[] }): string {
  const ik = (v: string): string => (v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");
  return [
    kepala(`🔬 FORENSIK ${IKON[f.vonis]} ${f.vonis}`, f.symbol, f.chain, f.ca),
    ...(f.gerbang ? [`Gerbang cepat (${f.gerbang.skorKepatuhanPct.toFixed(0)} % ✅):`, ...f.gerbang.baris.map((b) => `${ik(b.vonis)} ${b.nama}: ${b.detail}`)] : ["❔ gerbang cepat: tidak ada snapshot as-of — tidak terukur"]),
    ...f.tambahan.map((t) => `${t.ikon} ${t.nama}: ${t.detail}`),
    ...(f.deep5.length ? [`Deep-5 (PROKSI KARTU scan, bukan on-chain): ${f.deep5.map((d) => `${d.nama} ${d.nilai}`).join(" · ")}`] : ["Deep-5 (proksi kartu): tidak ada kartu scan — ❔"]),
    ...(f.deep ?? []),
    `Putusan: ${f.alasan}`,
  ].join("\n");
}

export function kartuSiapEntry(f: { symbol: string | null; chain: string; ca: string; narasi: string; r: Pick<Rencana, "skenario" | "mcKini" | "invalidasi" | "catatanUkuran"> }): string {
  const sk = f.r.skenario.map((s) => s.ambil
    ? `${s.kode}${s.major ? " ⭐MAJOR" : ""} ${s.nama}: zona ${uang(s.zonaLo)}–${uang(s.zonaHi)} · SL ${uang(s.sl)} · TP ${s.tp.slice(0, 3).map(uang).join("/")} · R:R ${s.rr === null ? "❔" : s.rr.toFixed(1)}`
    : `${s.kode} SKIP — ${s.alasanSkip ?? "-"}`);
  return [
    kepala("📐 SIAP ENTRY (rencana, satuan MARKET CAP)", f.symbol, f.chain, f.ca),
    `MC kini ${uang(f.r.mcKini)} · invalidasi ${uang(f.r.invalidasi)}`,
    ...sk,
    `Narasi: ${f.narasi}`,
    f.r.catatanUkuran,
    "Entry manual: /entry <CA> [harga] · bot TIDAK membuka posisi dari kartu ini.",
  ].join("\n");
}
