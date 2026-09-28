// KERJA RUTIN TANPA CLAUDE (28 Sep 2026, perintah laptop P3). Dua job, keduanya DB saja (plus keadaan di memori proses bot:
// kejadian GMGN & lag event loop) — tanpa panggilan jaringan, tanpa menyentuh live/posisi/config.
//
// `laporan-direktur` (tiap 30 mnt): kartu Telegram HANYA bila ada isi berarti sejak laporan terakhir —
//   klaster katalis & kartu narasi terkirim, paper np_katalis / np_bayang dibuka/ditutup, kartu conviction baru, kartu
//   X MONEY (usepaid_token), galat GMGN (di-ban rate limit / HTTP 401 / 403 — dicatat di util/http.ts, BUKAN grep log:
//   "SQL LAMBAT 401 ms" bukan 401), lag event loop (p95 ≥ 1 dtk jendela 15 mnt, atau maks baru ≥ 5 dtk).
//   Tanpa isi → hanya log.
// `evaluator-harian` (sekali sesudah 07:30 WIB): semua grup uji_kertas AKTIF + narasi_kartu + bdy_posisi dinilai $10/posisi,
//   realisasi + terbuka, dengan & tanpa pemenang terbesar, jendela "semua" dan "7 hari" → tabel evaluasi_harian + satu kartu.
//   Hanya MENGUSULKAN (USUL_MATIKAN / PANTAU / LANJUT / SAMPEL_KURANG) — tidak ada saklar yang diubah.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { statLoop, type StatLoop } from "../scheduler.js";
import { kejadianGmgnAntara, type KejadianGmgn } from "../util/kejadianGmgn.js";
import { logger } from "../util/logger.js";

const MENIT = 60_000, JAM = 60 * MENIT, HARI = 24 * JAM;
export const MODAL = 10;
export const MIN_SAMPEL_USUL = 20;
const LAG_P95_MS = 1_000, LAG_MAKS_MS = 5_000;
const MAKS_BARIS_BAGIAN = 5;
const EVALUATOR_JAM = 7, EVALUATOR_MENIT = 30;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pendek = (w: string) => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);
const wib = (ms: number) => new Date(ms + 7 * JAM);
const jamWib = (ms: number) => wib(ms).toISOString().slice(11, 16);
const hariWib = (ms: number) => wib(ms).toISOString().slice(0, 10);
export function usd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "?";
  const a = Math.abs(v), t = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return `${v < 0 ? "−" : ""}$${a >= 1e6 ? `${t(a / 1e6, 2)} jt` : a >= 1e3 ? `${t(a / 1e3, 1)}K` : a >= 100 ? Math.round(a) : t(a, 2)}`;
}
const ada = (db: Database.Database, tabel: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabel);

// =====================================================================================================================
// LAPORAN DIREKTUR (30 mnt)
// =====================================================================================================================
export interface IsiDirektur {
  dari: number; sampai: number;
  klaster: Array<{ kunci: string; nToken: number; tokoh: string | null; pemimpinCa: string | null; pemimpinMc: number | null }>;
  narasi: Array<{ narasi: string; jenis: string; simbol: string | null; mc: number | null; posisi: boolean }>;
  npBuka: Array<{ arm: string; ca: string; simbol: string | null }>;
  npTutup: Array<{ arm: string; ca: string; simbol: string | null; hasilUsd: number; modalUsd: number | null; alasan: string | null }>;
  conviction: Array<{ chain: string | null; ca: string; simbol: string | null; pemicu: string | null; mc: number | null }>;
  xMoney: Array<{ ticker: string | null; handle: string | null; mc: number | null; fee: number | null; mint: string }>;
  gmgn: { ban: number; e401: number; e403: number; banSampai: number | null; jalur: string[] };
  lag: { p95: number; maks: number; maksBaru: boolean } | null;
}

function simbolDari(db: Database.Database, chain: string | null, ca: string): string | null {
  const r = (chain
    ? db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ?").get(chain, ca)
    : db.prepare("SELECT symbol FROM tokens WHERE address = ? LIMIT 1").get(ca)) as { symbol: string | null } | undefined;
  return r?.symbol ?? null;
}

/** Kumpulkan isi (pada ∈ (dari, sampai]). `gmgn`/`loop` disuntik supaya bisa diuji. */
export function kumpulIsiDirektur(db: Database.Database, dari: number, sampai: number, o: { gmgn: KejadianGmgn[]; loop: StatLoop; maksLoopLalu: number }): IsiDirektur {
  const isi: IsiDirektur = { dari, sampai, klaster: [], narasi: [], npBuka: [], npTutup: [], conviction: [], xMoney: [], gmgn: { ban: 0, e401: 0, e403: 0, banSampai: null, jalur: [] }, lag: null };
  if (ada(db, "katalis_kartu_log")) {
    isi.klaster = (db.prepare(`SELECT k.kunci, k.n_token n, k.tokoh, k.pemimpin_ca ca, k.pemimpin_mc mc FROM katalis_kartu_log l JOIN katalis_klaster k ON k.id = l.klaster_id
      WHERE l.pada > ? AND l.pada <= ? GROUP BY k.id ORDER BY MAX(l.pada)`).all(dari, sampai) as Array<{ kunci: string; n: number; tokoh: string | null; ca: string | null; mc: number | null }>)
      .map((r) => ({ kunci: r.kunci, nToken: r.n, tokoh: r.tokoh, pemimpinCa: r.ca, pemimpinMc: r.mc }));
  }
  if (ada(db, "narasi_kartu")) {
    isi.narasi = (db.prepare("SELECT narasi, jenis, simbol, mc_kartu mc, posisi FROM narasi_kartu WHERE pada > ? AND pada <= ? AND terkirim = 1 ORDER BY pada").all(dari, sampai) as
      Array<{ narasi: string; jenis: string; simbol: string | null; mc: number | null; posisi: number }>).map((r) => ({ ...r, posisi: !!r.posisi }));
  }
  if (ada(db, "riset_np_kertas")) {
    isi.npBuka = (db.prepare("SELECT arm, ca FROM riset_np_kertas WHERE arm IN ('np_katalis','np_bayang') AND masuk_pada > ? AND masuk_pada <= ? ORDER BY masuk_pada").all(dari, sampai) as Array<{ arm: string; ca: string }>)
      .map((r) => ({ ...r, simbol: simbolNp(db, r.ca) }));
    isi.npTutup = (db.prepare(`SELECT arm, ca, hasil_usd h, modal_usd m, COALESCE(alasan_keluar, alasan) a FROM riset_np_kertas
      WHERE arm IN ('np_katalis','np_bayang') AND status = 'tutup' AND keluar_pada > ? AND keluar_pada <= ? ORDER BY keluar_pada`).all(dari, sampai) as Array<{ arm: string; ca: string; h: number; m: number | null; a: string | null }>)
      .map((r) => ({ arm: r.arm, ca: r.ca, simbol: simbolNp(db, r.ca), hasilUsd: r.h, modalUsd: r.m, alasan: r.a }));
  }
  if (ada(db, "buku_call")) {
    isi.conviction = (db.prepare("SELECT chain, ca, caller, mc_teks mc FROM buku_call WHERE sumber = 'conviction' AND pada > ? AND pada <= ? ORDER BY pada").all(dari, sampai) as
      Array<{ chain: string | null; ca: string; caller: string | null; mc: number | null }>).map((r) => ({ chain: r.chain, ca: r.ca, simbol: simbolDari(db, r.chain, r.ca), pemicu: r.caller?.replace(/^conviction-/, "") ?? null, mc: r.mc }));
  }
  if (ada(db, "usepaid_token")) {
    isi.xMoney = (db.prepare("SELECT mint, ticker, handle, mc_terakhir mc, sent_terakhir fee FROM usepaid_token WHERE kartu_pada > ? AND kartu_pada <= ? ORDER BY kartu_pada").all(dari, sampai) as
      Array<{ mint: string; ticker: string | null; handle: string | null; mc: number | null; fee: number | null }>);
  }
  for (const k of o.gmgn) {
    if (k.jenis === "ban") { isi.gmgn.ban++; isi.gmgn.banSampai = Math.max(isi.gmgn.banSampai ?? 0, k.sampai ?? 0) || null; }
    else if (k.jenis === "401") isi.gmgn.e401++;
    else isi.gmgn.e403++;
    if (k.jalur && !isi.gmgn.jalur.includes(k.jalur)) isi.gmgn.jalur.push(k.jalur);
  }
  const maksBaru = o.loop.maks > o.maksLoopLalu && o.loop.maks >= LAG_MAKS_MS;
  if (o.loop.p95 >= LAG_P95_MS || maksBaru) isi.lag = { p95: o.loop.p95, maks: o.loop.maks, maksBaru };
  return isi;
}
const simbolNp = (db: Database.Database, ca: string): string | null =>
  (ada(db, "riset_np") ? (db.prepare("SELECT symbol FROM riset_np WHERE ca = ?").get(ca) as { symbol: string | null } | undefined)?.symbol : null) ?? simbolDari(db, "solana", ca);

/** FUNGSI MURNI: teks kartu, atau null bila TIDAK ada isi berarti. */
export function susunLaporanDirektur(isi: IsiDirektur): string | null {
  const g = isi.gmgn;
  const adaIsi = isi.klaster.length || isi.narasi.length || isi.npBuka.length || isi.npTutup.length || isi.conviction.length || isi.xMoney.length || g.ban || g.e401 || g.e403 || isi.lag;
  if (!adaIsi) return null;
  const bagian = <T>(judul: string, xs: T[], f: (x: T) => string): string[] =>
    xs.length ? [`<b>${judul}</b> (${xs.length})`, ...xs.slice(0, MAKS_BARIS_BAGIAN).map((x) => `• ${f(x)}`), ...(xs.length > MAKS_BARIS_BAGIAN ? [`… +${xs.length - MAKS_BARIS_BAGIAN} lagi`] : [])] : [];
  const sym = (s: string | null, ca: string) => (s ? `$${esc(s)}` : `<code>${pendek(ca)}</code>`);
  const baris = [
    `🧭 <b>LAPORAN DIREKTUR</b> · ${jamWib(isi.dari)}–${jamWib(isi.sampai)} WIB`,
    ...bagian("Klaster katalis", isi.klaster, (k) => `${esc(k.kunci)} · ${k.nToken} token${k.tokoh ? ` · tokoh @${esc(k.tokoh)}` : ""}${k.pemimpinCa ? ` · pemimpin <code>${pendek(k.pemimpinCa)}</code>` : ""}${k.pemimpinMc ? ` MC ${usd(k.pemimpinMc)}` : ""}`),
    ...bagian("Kartu narasi", isi.narasi, (n) => `${esc(n.narasi)} · ${esc(n.jenis)}${n.simbol ? ` · $${esc(n.simbol)}` : ""}${n.mc ? ` MC ${usd(n.mc)}` : ""}${n.posisi ? " · buka paper" : ""}`),
    ...bagian("Paper NP dibuka", isi.npBuka, (p) => `${p.arm} ${sym(p.simbol, p.ca)}`),
    ...bagian("Paper NP ditutup", isi.npTutup, (p) => `${p.arm} ${sym(p.simbol, p.ca)} · hasil ${usd(p.hasilUsd)}${p.modalUsd ? ` dari modal ${usd(p.modalUsd)} (${p.hasilUsd >= p.modalUsd ? "+" : ""}${usd(p.hasilUsd - p.modalUsd)})` : ""}${p.alasan ? ` · ${esc(p.alasan.slice(0, 60))}` : ""}`),
    ...bagian("Conviction baru", isi.conviction, (c) => `${sym(c.simbol, c.ca)}${c.chain ? ` · ${c.chain}` : ""}${c.mc ? ` · MC ${usd(c.mc)}` : ""}${c.pemicu ? ` · ${esc(c.pemicu)}` : ""}`),
    ...bagian("X MONEY (usepaid)", isi.xMoney, (x) => `${x.ticker ? `$${esc(x.ticker)}` : `<code>${pendek(x.mint)}</code>`}${x.handle ? ` · @${esc(x.handle)}` : ""}${x.mc ? ` · MC ${usd(x.mc)}` : ""}${x.fee ? ` · fee terkirim ${usd(x.fee)}` : ""}`),
  ];
  if (g.ban || g.e401 || g.e403) {
    baris.push(`<b>⚠️ GMGN</b>: ${[g.ban ? `di-ban rate limit ${g.ban}×${g.banSampai ? ` (sampai ${jamWib(g.banSampai)} WIB)` : ""}` : "", g.e401 ? `HTTP 401 ${g.e401}×` : "", g.e403 ? `HTTP 403 ${g.e403}×` : ""].filter(Boolean).join(" · ")}` +
      (g.jalur.length ? ` · jalur ${g.jalur.slice(0, 4).map(esc).join(", ")}` : ""));
  }
  if (isi.lag) baris.push(`<b>⚠️ Event loop</b>: lag p95 ${isi.lag.p95} ms (15 mnt)${isi.lag.maksBaru ? ` · maks baru ${(isi.lag.maks / 1000).toFixed(1).replace(".", ",")} dtk` : ""}`);
  return baris.join("\n");
}

/** Job `laporan-direktur` (30 mnt). */
export async function laporanDirekturTick(_signal?: AbortSignal, nowMs = Date.now(), kirim?: (teks: string) => Promise<unknown>): Promise<string | null> {
  const db = getDb();
  const dari = Math.max(kvGetJson<number>("laporan_direktur_sampai", nowMs - 30 * MENIT), nowMs - 6 * JAM); // restart panjang: maks 6 jam ke belakang
  const loop = statLoop();
  const maksLoopLalu = kvGetJson<number>("laporan_direktur_maks_loop", 0);
  const isi = kumpulIsiDirektur(db, dari, nowMs, { gmgn: kejadianGmgnAntara(dari, nowMs), loop, maksLoopLalu });
  const teks = susunLaporanDirektur(isi);
  kvSetJson("laporan_direktur_sampai", nowMs);
  kvSetJson("laporan_direktur_maks_loop", Math.max(maksLoopLalu, loop.maks));
  if (!teks) { logger.info(`laporan-direktur: tanpa isi berarti ${jamWib(dari)}–${jamWib(nowMs)} WIB — tidak dikirim`); return null; }
  await (kirim ?? kirimTelegram)(teks);
  return teks;
}

async function kirimTelegram(teks: string): Promise<void> {
  const { kirimPenting, sendMessage } = await import("../telegram/bot.js");
  await kirimPenting(() => sendMessage(teks));
}

// =====================================================================================================================
// EVALUATOR HARIAN (07:30 WIB)
// =====================================================================================================================
export interface PosisiNilai { ref: string; realisasi: number; terbuka: number }
export type Usul = "LANJUT" | "PANTAU" | "USUL_MATIKAN" | "SAMPEL_KURANG";
export interface HasilKelompok {
  sumber: string; grup: string; jendela: "semua" | "7h";
  n: number; nBelum: number; modal: number; realisasi: number; terbuka: number; nilai: number;
  terbesar: { ref: string; nilai: number } | null; nilaiTanpaTerbesar: number; modalTanpaTerbesar: number;
  usul: Usul; alasan: string;
}

/** FUNGSI MURNI: jumlahkan satu kelompok ($MODAL per posisi) + usulan. */
export function nilaiKelompok(o: { sumber: string; grup: string; jendela: "semua" | "7h"; pos: PosisiNilai[]; nBelum: number; minSampel?: number }): HasilKelompok {
  const minSampel = o.minSampel ?? MIN_SAMPEL_USUL;
  const n = o.pos.length, modal = n * MODAL;
  const realisasi = o.pos.reduce((a, p) => a + p.realisasi, 0), terbuka = o.pos.reduce((a, p) => a + p.terbuka, 0), nilai = realisasi + terbuka;
  const tb = o.pos.reduce<PosisiNilai | null>((m, p) => (!m || p.realisasi + p.terbuka > m.realisasi + m.terbuka ? p : m), null);
  const terbesar = tb ? { ref: tb.ref, nilai: tb.realisasi + tb.terbuka } : null;
  const nilaiTanpaTerbesar = terbesar ? nilai - terbesar.nilai : 0, modalTanpaTerbesar = terbesar ? modal - MODAL : 0;
  const pct = (x: number, m: number) => (m > 0 ? `${x >= m ? "+" : ""}${(((x - m) / m) * 100).toFixed(0)} %` : "—");
  let usul: Usul, alasan: string;
  if (n < minSampel) { usul = "SAMPEL_KURANG"; alasan = `${n} posisi ternilai < ${minSampel}`; }
  else if (nilai < modal) { usul = "USUL_MATIKAN"; alasan = `rugi ${pct(nilai, modal)} BAHKAN dengan pemenang terbesar`; }
  else if (nilaiTanpaTerbesar < modalTanpaTerbesar) { usul = "PANTAU"; alasan = `untung ${pct(nilai, modal)} hanya karena satu pemenang (${terbesar!.ref}); tanpa itu ${pct(nilaiTanpaTerbesar, modalTanpaTerbesar)}`; }
  else { usul = "LANJUT"; alasan = `${pct(nilai, modal)}; tanpa pemenang terbesar ${pct(nilaiTanpaTerbesar, modalTanpaTerbesar)}`; }
  return { sumber: o.sumber, grup: o.grup, jendela: o.jendela, n, nBelum: o.nBelum, modal, realisasi, terbuka, nilai, terbesar, nilaiTanpaTerbesar, modalTanpaTerbesar, usul, alasan };
}

/** FUNGSI MURNI: satu baris uji_kertas → nilai $MODAL (null = belum ada nilai). Pembagian realisasi/terbuka:
 *  selesai → semua realisasi; varian dasar (tanpa tangga): moonbag kena → realisasi penuh, TP modal saja → 50 % di tpX
 *  terealisasi; tangga → grossX terjual terealisasi (tangga_json); masukTangga → terbuka sampai selesai. */
export function nilaiBarisUji(r: { ca: string; hasil_x: number | null; selesai: number; kena_tp_modal: number; kena_moonbag: number; tp_modal_x: number; tangga_json: string | null; masuk_tangga_json: string | null }): PosisiNilai | null {
  if (r.hasil_x === null || !Number.isFinite(r.hasil_x)) return null;
  const total = MODAL * r.hasil_x;
  if (r.selesai) return { ref: r.ca, realisasi: total, terbuka: 0 };
  if (r.masuk_tangga_json) return { ref: r.ca, realisasi: 0, terbuka: total };
  if (r.tangga_json) {
    let gross = 0;
    try { gross = Number((JSON.parse(r.tangga_json) as { grossX?: number }).grossX ?? 0) || 0; } catch { /* state korup: anggap belum ada jual */ }
    const real = Math.min(total, MODAL * gross);
    return { ref: r.ca, realisasi: real, terbuka: total - real };
  }
  if (r.kena_moonbag) return { ref: r.ca, realisasi: total, terbuka: 0 };
  if (r.kena_tp_modal) { const real = MODAL * 0.5 * r.tp_modal_x; return { ref: r.ca, realisasi: real, terbuka: total - real }; }
  return { ref: r.ca, realisasi: 0, terbuka: total };
}

/** FUNGSI MURNI: narasi_kartu (posisi paper $10; paper_usd = nilai akhir realisasi + sisa). 'tp' = 50 % terjual di 2×. */
export function nilaiNarasi(r: { simbol: string | null; ca: string | null; paper_usd: number | null; paper_status: string | null; final: number }): PosisiNilai | null {
  if (r.paper_usd === null || !Number.isFinite(r.paper_usd)) return null;
  const ref = r.simbol ? `$${r.simbol}` : r.ca ?? "?";
  if (r.final || r.paper_status === "tutup") return { ref, realisasi: r.paper_usd, terbuka: 0 };
  if (r.paper_status === "tp") { const real = MODAL * 0.5 * 2; return { ref, realisasi: real, terbuka: r.paper_usd - real }; }
  return { ref, realisasi: 0, terbuka: r.paper_usd };
}

/** FUNGSI MURNI: bdy_posisi dinormalkan ke $10 (skala 10 / usd_masuk). */
export function nilaiBdy(r: { sym: string | null; ca: string; status: string; usd_masuk: number; tok_beli: number; sisa: number; realisasi_usd: number; harga_terakhir: number | null }): PosisiNilai | null {
  if (!(r.usd_masuk > 0) || r.status === "MENUNGGU") return null;
  const s = MODAL / r.usd_masuk;
  const ref = r.sym ? `$${r.sym}` : r.ca;
  if (r.status === "TUTUP" || r.sisa <= 0) return { ref, realisasi: s * r.realisasi_usd, terbuka: 0 };
  if (r.harga_terakhir === null) return null;
  return { ref, realisasi: s * r.realisasi_usd, terbuka: s * r.sisa * r.tok_beli * r.harga_terakhir };
}

export function hitungEvaluasi(db: Database.Database, nowMs: number): HasilKelompok[] {
  const out: HasilKelompok[] = [];
  const batas7 = nowMs - 7 * HARI;
  const dorong = (sumber: string, grup: string, rows: Array<{ pada: number; v: PosisiNilai | null }>) => {
    for (const jendela of ["semua", "7h"] as const) {
      const xs = jendela === "semua" ? rows : rows.filter((r) => r.pada >= batas7);
      if (!xs.length) continue;
      out.push(nilaiKelompok({ sumber, grup, jendela, pos: xs.flatMap((r) => (r.v ? [r.v] : [])), nBelum: xs.filter((r) => !r.v).length }));
    }
  };
  const grupAktif = getConfig().ujiKertas.grup.filter((g) => g.aktif).map((g) => g.nama);
  const q = db.prepare(`SELECT ca, pada, hasil_x, selesai, kena_tp_modal, kena_moonbag, tp_modal_x, tangga_json, masuk_tangga_json FROM uji_kertas
    WHERE grup = ? AND COALESCE(status, 'aktif') NOT IN ('tidak_terisi', 'unknown')`);
  for (const g of grupAktif) {
    const rows = q.all(g) as Array<Parameters<typeof nilaiBarisUji>[0] & { pada: number }>;
    dorong("uji_kertas", g, rows.map((r) => ({ pada: r.pada, v: nilaiBarisUji(r) })));
  }
  if (ada(db, "narasi_kartu")) {
    const rows = db.prepare("SELECT simbol, ca, pada, paper_usd, paper_status, final FROM narasi_kartu WHERE posisi = 1").all() as Array<Parameters<typeof nilaiNarasi>[0] & { pada: number }>;
    dorong("narasi_kartu", "-", rows.map((r) => ({ pada: r.pada, v: nilaiNarasi(r) })));
  }
  if (ada(db, "bdy_posisi")) {
    const rows = db.prepare("SELECT sym, ca, pada, status, usd_masuk, tok_beli, sisa, realisasi_usd, harga_terakhir FROM bdy_posisi WHERE status != 'MENUNGGU'").all() as Array<Parameters<typeof nilaiBdy>[0] & { pada: number }>;
    dorong("bdy_posisi", "-", rows.map((r) => ({ pada: r.pada, v: nilaiBdy(r) })));
  }
  return out;
}

export function simpanEvaluasi(db: Database.Database, tanggal: string, hs: HasilKelompok[], nowMs: number): void {
  const ins = db.prepare(`INSERT OR REPLACE INTO evaluasi_harian (tanggal, sumber, grup, jendela, n, n_belum, modal, realisasi, terbuka, nilai, terbesar_ref, terbesar_nilai,
    nilai_tanpa_terbesar, modal_tanpa_terbesar, usul, alasan, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  db.transaction(() => {
    for (const h of hs) ins.run(tanggal, h.sumber, h.grup, h.jendela, h.n, h.nBelum, h.modal, h.realisasi, h.terbuka, h.nilai, h.terbesar?.ref ?? null, h.terbesar?.nilai ?? null,
      h.nilaiTanpaTerbesar, h.modalTanpaTerbesar, h.usul, h.alasan, nowMs);
  })();
}

const IKON: Record<Usul, string> = { USUL_MATIKAN: "🔴", PANTAU: "🟡", LANJUT: "🟢", SAMPEL_KURANG: "⚪" };
/** FUNGSI MURNI: kartu evaluator (jendela "semua"; kolom 7 hari ringkas). Usulan saja — tidak ada yang dimatikan. */
export function susunEvaluasi(tanggal: string, hs: HasilKelompok[]): string {
  const semua = hs.filter((h) => h.jendela === "semua");
  const tujuh = new Map(hs.filter((h) => h.jendela === "7h").map((h) => [`${h.sumber}|${h.grup}`, h]));
  const urut: Usul[] = ["USUL_MATIKAN", "PANTAU", "LANJUT", "SAMPEL_KURANG"];
  const pct = (x: number, m: number) => (m > 0 ? `${x >= m ? "+" : ""}${(((x - m) / m) * 100).toFixed(0)} %` : "—");
  const baris = [`📊 <b>EVALUATOR HARIAN</b> · ${tanggal} · $${MODAL}/posisi, realisasi + terbuka`, `<i>USULAN saja — tidak ada saklar yang diubah; keputusan di boss</i>`];
  for (const u of urut) {
    const xs = semua.filter((h) => h.usul === u).sort((a, b) => a.nilai - a.modal - (b.nilai - b.modal));
    if (!xs.length) continue;
    baris.push("", `${IKON[u]} <b>${u.replace("_", " ")}</b> (${xs.length})`);
    for (const h of xs) {
      const t = tujuh.get(`${h.sumber}|${h.grup}`);
      const nama = h.sumber === "uji_kertas" ? h.grup : h.sumber;
      baris.push(`• <b>${esc(nama)}</b> n ${h.n}${h.nBelum ? ` (+${h.nBelum} belum)` : ""} · modal ${usd(h.modal)} → ${usd(h.realisasi)} real + ${usd(h.terbuka)} buka = ${usd(h.nilai)} (${pct(h.nilai, h.modal)})` +
        (h.terbesar && h.n > 1 ? ` · tanpa terbesar ${pct(h.nilaiTanpaTerbesar, h.modalTanpaTerbesar)}` : "") + (t ? ` · 7h: n ${t.n} ${pct(t.nilai, t.modal)}` : ""));
      if (u === "USUL_MATIKAN" || u === "PANTAU") baris.push(`   ↳ ${esc(h.alasan)}`);
    }
  }
  return baris.join("\n");
}

/** Job `evaluator-harian`: tick sering (5 mnt), bekerja sekali per hari sesudah 07:30 WIB. */
export async function evaluatorHarianTick(_signal?: AbortSignal, nowMs = Date.now(), kirim?: (teks: string) => Promise<unknown>): Promise<string | null> {
  const w = wib(nowMs);
  if (w.getUTCHours() * 60 + w.getUTCMinutes() < EVALUATOR_JAM * 60 + EVALUATOR_MENIT) return null;
  const tanggal = hariWib(nowMs);
  if (kvGetJson<string>("evaluator_harian_hari", "") === tanggal) return null;
  kvSetJson("evaluator_harian_hari", tanggal); // tandai dulu: gagal di tengah tidak diulang tiap tick
  const db = getDb();
  const hs = hitungEvaluasi(db, nowMs);
  simpanEvaluasi(db, tanggal, hs, nowMs);
  const teks = susunEvaluasi(tanggal, hs);
  await (kirim ?? kirimTelegram)(teks);
  logger.info({ kelompok: hs.length, usulMatikan: hs.filter((h) => h.jendela === "semua" && h.usul === "USUL_MATIKAN").length }, "evaluator-harian");
  return teks;
}
