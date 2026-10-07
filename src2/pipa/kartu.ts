// PIPA FASE 1 — kartu & topik Telegram. Kuota ≤ N kartu/jam PER TOPIK, dedup per token 6 jam (klaim atomik lewat
// UNIQUE `pipa_kartu.kunci`), CA selalu dalam backtick. Bila grup/topik belum dipasang → chat utama + awalan topik.
import { KODE_STATUS, type KodeStatus } from "./kodeStatus.js";
import type Database from "better-sqlite3";
import { getConfig, saveConfig, type Config } from "../config.js";
import { notifyPipa } from "../events.js";
import type { HasilGerbang as GerbangBd } from "../belajar/bd.js";
import type { Rencana } from "../belajar/penulisRencana.js";
import { kunciCa } from "./identitas.js";
import { barisOpsionalHilang } from "./kebijakan.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// ENAM topik (keputusan pemilik 19 Sep), urut: alpha → standardCheck → deepAnalysis → runnerDetection (8 cek mikro + skor
// SEBELUM entry, Fase 2) → readyEntry → runnerState (pemantauan SESUDAH entry).
// + CONVICTION (23 Sep 2026, pemilik): kartu sinyal conviction KOL (lihat belajar/conviction.ts).
// + RISET (27 Sep 2026, boss: "jewawut dan trader2 pilihanku masuk ke topik riset (Med n Big MC)") — kartu call KOL X (belajar/kolCall.ts).
// + PHOENIX (5 Okt 2026, boss): token mati bangkit dari grup @sambelikanlabs (belajar/phoenix.ts); thread 0 = kirim ke chat utama.
export type TopikPipa = "alpha" | "cekStandar" | "forensik" | "deteksiRunner" | "siapEntry" | "pascaEntry" | "conviction" | "topTier" | "early" | "riset" | "phoenix" | "konfluensiTop" | "ujiInti" | "ujiInti2";
export const TOPIK_PIPA: TopikPipa[] = ["alpha", "cekStandar", "forensik", "deteksiRunner", "siapEntry", "pascaEntry", "conviction", "topTier", "early", "riset", "phoenix", "konfluensiTop", "ujiInti", "ujiInti2"];
export const NAMA_TOPIK: Record<TopikPipa, string> = {
  alpha: "🛰 ALPHA", cekStandar: "✅ CEK STANDAR", forensik: "🔬 DEEP ANALYSIS", deteksiRunner: "🏃 RUNNER DETECTION", siapEntry: "📐 READY ENTRY", pascaEntry: "🧭 RUNNER STATE", conviction: "💎 CONVICTION", topTier: "🏆 TOP TIER TRADER", early: "⚡ EARLY", riset: "🔎 RISET (Med & Big MC)", phoenix: "🐦‍🔥 PHOENIX", konfluensiTop: "🤝 KONFLUENSI TOP TRADER", ujiInti: "🧪 TEST TRADER INTI", ujiInti2: "🧪² TEST TRADER INTI 2",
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
    toptier: "topTier", toptiertrader: "topTier", top: "topTier",
    standardcheck: "cekStandar", standard: "cekStandar", readyentry: "siapEntry", ready: "siapEntry",
    testtraderinti: "ujiInti", testinti: "ujiInti", ujiinti: "ujiInti", traderuji: "ujiInti",
    testtraderintidua: "ujiInti2", testintidua: "ujiInti2", ujiintidua: "ujiInti2", traderujidua: "ujiInti2",
    konfluensitoptrader: "konfluensiTop", konfluensitop: "konfluensiTop", toptrader: "konfluensiTop", topkonfluensi: "konfluensiTop",
    risetmednbigmc: "riset", risetmedbigmc: "riset", medbigmc: "riset", mednbigmc: "riset", medbig: "riset",
  };
  const kunci = nama.toLowerCase().replace(/2$/, "dua").replace(/[^a-z]/g, ""); // "testinti2" → testintidua (angka dibuang setelah ini)
  const cocok = TOPIK_PIPA.find((t) => t.toLowerCase() === kunci) ?? ALIAS[kunci];
  if (!cocok) return { ok: false, topik: null, pesan: "Pakai: /pasang <alpha|standardCheck|deepAnalysis|runnerDetection|readyEntry|runnerState|conviction|topTier|early|riset|phoenix|konfluensiTop|ujiInti|testinti2> — diketik DI DALAM topik yang dituju." };
  if (!threadId || !Number.isFinite(threadId)) return { ok: false, topik: cocok, pesan: "Perintah ini harus diketik DI DALAM sebuah topik (grup ber-forum). Pesan ini tidak membawa message_thread_id." };
  const c = getConfig();
  const g = c.telegram.grupPipa;
  if (g.chatId && g.chatId !== chatId) {
    // pindah grup: topik lama tidak berlaku di grup baru
    g.topik = { alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0, conviction: 0, topTier: 0, early: 0, riset: 0, phoenix: 0, konfluensiTop: 0, ujiInti: 0, ujiInti2: 0 };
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
  const caKunci = kunciCa(chain, ca);   // EVM huruf kecil; Solana APA ADANYA (dua alamat beda huruf = dua token)
  const ember = Math.floor(now / (cfg.dedupJam * 3600e3));
  const kunci = opsi.tanpaDedup ? `${topik}|${chain}|${caKunci}|t${now}` : `${topik}|${chain}|${caKunci}|${ember}`;
  if (!opsi.tanpaDedup) {
    // dedup BERGULIR (bukan hanya batas ember): kartu token ini di topik ini dalam 6 jam terakhir
    const ada = aman(() => db.prepare("SELECT 1 FROM pipa_kartu WHERE topik = ? AND chain = ? AND ca_kunci = ? AND pada >= ? LIMIT 1").get(topik, chain, caKunci, now - cfg.dedupJam * 3600e3), undefined);
    if (ada) return false;
  }
  const tujuan = tujuanTopik(getConfig().telegram, topik) ? "topik" : "utama";
  const h = aman(() => db.prepare("INSERT OR IGNORE INTO pipa_kartu (kunci, topik, chain, ca_kunci, pada, tujuan, ca_kunci_status) VALUES (?, ?, ?, ?, ?, ?, 'asli')").run(kunci, topik, chain, caKunci, now, tujuan), null)
    // DB yang belum bermigrasi 100 (tanpa kolom ca_kunci_status) → tulis bentuk lama
    ?? aman(() => db.prepare("INSERT OR IGNORE INTO pipa_kartu (kunci, topik, chain, ca_kunci, pada, tujuan) VALUES (?, ?, ?, ?, ?, ?)").run(kunci, topik, chain, caKunci, now, tujuan), null);
  if (!h || h.changes !== 1) return false;
  (opsi.kirim ?? notifyPipa)(topik, denganTautan(chain, ca, teks));
  return true;
}

/** Baris tautan di kaki SEMUA kartu pipa (pemilik 20 Sep 2026: "gada link ke gmgn"). URL polos → otomatis bisa diklik di
 *  Telegram baik kartu HTML maupun Markdown ringan; tidak ditambahkan dua kali. */
const JALUR_GMGN: Record<string, string> = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
const JALUR_DEX: Record<string, string> = { solana: "solana", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
export function denganTautan(chain: string, ca: string, teks: string): string {
  if (teks.includes("gmgn.ai/")) return teks;
  const g = JALUR_GMGN[chain], d = JALUR_DEX[chain];
  const baris = [g ? `GMGN: https://gmgn.ai/${g}/token/${REF_GMGN}_${ca}` : null, d ? `Dex: https://dexscreener.com/${d}/${ca}` : null].filter(Boolean);
  return baris.length ? [teks, ...baris].join("\n") : teks;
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

export function kartuCekStandar(f: { symbol: string | null; chain: string; ca: string; vonis: VonisPipa; alasan: string; mc: number | null; liq: number | null; umurJam: number | null; jalur: string | null; scan: string | null; periksa: Array<{ kode?: string; nama: string; vonis: VonisPipa; detail: string; peran?: string }>; opsionalHilang?: string[] }): string {
  const opsi = barisOpsionalHilang(f.opsionalHilang ?? []);
  return [
    kepala(`${IKON[f.vonis]} CEK STANDAR ${f.vonis}`, f.symbol, f.chain, f.ca),
    `MC ${uang(f.mc)} · liq ${uang(f.liq)} · umur ${f.umurJam === null ? "❔" : f.umurJam < 48 ? `${f.umurJam.toFixed(1)} jam` : `${(f.umurJam / 24).toFixed(1)} hari`} · jalur ${f.jalur ?? "❔"}`,
    ...f.periksa.map((p) => `${IKON[p.vonis]} ${p.nama}${p.peran === "WAJIB" ? " [wajib]" : ""}: ${p.detail}${p.kode && p.vonis === "UNKNOWN" ? ` [${p.kode}]` : ""}`),
    ...(opsi ? [opsi] : []),
    ...(f.scan ? [`🤖 ${f.scan}`] : ["🤖 scan grup: tidak ada balasan (bukan berarti aman)"]),
    `Putusan: ${f.alasan}`,
    ...(f.vonis === "UNKNOWN" ? ["❔ UNKNOWN ≠ lolos — komponen WAJIB tidak terukur: token BERHENTI di sini sampai datanya terukur."] : []),
  ].join("\n");
}

/** Ringkasan KODE STATUS untuk kartu: satu baris "❔ alasan: FETCH_FAILED×2 (cekA, cekB) · NO_PATTERN×1 (cekC)". null = tidak ada. */
export function barisKodeStatus(butir: ReadonlyArray<{ nama: string; status?: KodeStatus | null }>): string | null {
  const ada = butir.filter((b): b is { nama: string; status: KodeStatus } => !!b.status);
  if (!ada.length) return null;
  return `Kode alasan: ${KODE_STATUS.filter((k) => ada.some((b) => b.status === k)).map((k) => { const n = ada.filter((b) => b.status === k); return `${k}×${n.length} (${n.map((b) => b.nama).join(", ")})`; }).join(" · ")}`;
}

export function kartuForensik(f: { symbol: string | null; chain: string; ca: string; vonis: VonisPipa; alasan: string; gerbang: (Omit<GerbangBd, "vonis"> & { vonis: string; versi?: string }) | null; judulStatus?: string; catatan?: string[]; tambahan: Array<{ nama: string; ikon: "✅" | "⚠️" | "❌" | "❔"; detail: string }>; deep5: Array<{ nama: string; nilai: string }>; deep?: string[] }): string {
  const ik = (v: string): string => (v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");
  return [
    kepala(`🔬 FORENSIK ${f.judulStatus ? `❔ ${f.judulStatus}` : `${IKON[f.vonis]} ${f.vonis}`}`, f.symbol, f.chain, f.ca),
    ...(f.gerbang ? [`Gerbang cepat ${f.gerbang.versi ?? "BD-2"} (${f.gerbang.skorKepatuhanPct.toFixed(0)} % ✅) — ⚠️ = WARN-only, tidak menolak:`, ...f.gerbang.baris.map((b) => { const kode = (b as { kode?: string }).kode; return `${kode === "NOT_APPLICABLE" ? "➖" : ik(b.vonis)} ${b.nama}: ${b.detail}${kode && b.vonis === "unknown" ? ` [${kode}]` : ""}`; })] : ["❔ gerbang cepat: tidak ada snapshot as-of — tidak terukur"]),
    ...f.tambahan.map((t) => `${t.ikon} ${t.nama}: ${t.detail}`),
    ...(f.catatan ?? []),
    ...(f.deep5.length ? [`Deep-5 (PROKSI KARTU scan, bukan on-chain): ${f.deep5.map((d) => `${d.nama} ${d.nilai}`).join(" · ")}`] : ["Deep-5 (proksi kartu): tidak ada kartu scan — ❔"]),
    ...(f.deep ?? []),
    `Putusan: ${f.alasan}`,
  ].join("\n");
}

export interface TerpenuhiPlan {
  narasi: "TESIS_BERSUMBER" | "PERHATIAN_SAJA" | "KOSONG" | null; narasiTeks: string;
  wallet: "BERMUTU" | "ADA_BELI_MUTU_BELUM_DINILAI" | "TIDAK_ADA" | null; walletTeks: string;
}

/**
 * Kartu T3 selama evaluator RUNNER DETECTION belum ada: PLAN, BUKAN "siap entry". Menyebut terang apa yang terpenuhi
 * (struktur saja / + narasi / + wallet). Urutan pemilik: STANDARD CHECK → DEEP ANALYSIS → RUNNER DETECTION → READY
 * ENTRY → RUNNER STATE.
 */
export function kartuPlan(f: { symbol: string | null; chain: string; ca: string; terpenuhi: TerpenuhiPlan; r: Pick<Rencana, "skenario" | "mcKini" | "invalidasi" | "catatanUkuran"> }): string {
  const sk = f.r.skenario.map((s) => s.ambil
    ? `${s.kode}${s.major ? " ⭐MAJOR" : ""} ${s.nama}: zona ${uang(s.zonaLo)}–${uang(s.zonaHi)} · SL ${uang(s.sl)} · TP ${s.tp.slice(0, 3).map(uang).join("/")} · R:R ${s.rr === null ? "❔" : s.rr.toFixed(1)}`
    : `${s.kode} SKIP — ${s.alasanSkip ?? "-"}`);
  const t = f.terpenuhi;
  const narasiOk = t.narasi === "TESIS_BERSUMBER"; const walletOk = t.wallet === "BERMUTU";
  const ringkas = narasiOk && walletOk ? "struktur + narasi + wallet" : narasiOk ? "struktur + narasi (wallet ❔)" : walletOk ? "struktur + wallet (narasi ❔)" : "STRUKTUR SAJA";
  return [
    kepala("📐 PLAN — BELUM DIEVALUASI RUNNER DETECTION", f.symbol, f.chain, f.ca),
    `Terpenuhi: ${ringkas}`,
    "✅ struktur: rencana zona/SL/TP tertulis (satuan MARKET CAP)",
    `${narasiOk ? "✅" : "❔"} narasi: ${t.narasi === "TESIS_BERSUMBER" ? "tesis bersumber" : t.narasi === "PERHATIAN_SAJA" ? "HANYA perhatian pasar (alert/call) — bukan tesis bersumber" : t.narasi === "KOSONG" ? "tidak ada" : "tidak tercatat"}`,
    `${walletOk ? "✅" : "❔"} wallet: ${t.walletTeks}`,
    "⏳ RUNNER DETECTION (8 cek mikro + skor entry): BELUM ADA — kartu ini BUKAN READY ENTRY.",
    `MC kini ${uang(f.r.mcKini)} · invalidasi ${uang(f.r.invalidasi)}`,
    ...sk,
    `Narasi rinci: ${t.narasiTeks.slice(0, 300)}`,
    f.r.catatanUkuran,
    "Entry manual: /entry <CA> [harga] · bot TIDAK membuka posisi dari kartu ini.",
  ].join("\n");
}

/** @deprecated PIPA-1 sebelum koreksi 19 Sep — corong memakai `kartuPlan`. Dipertahankan agar pemanggil lama tidak patah. */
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
