// ============================================================================
// VARIAN SC — SCALPING BERPUTAR DI SEMESTA 30 (17 Sep 2026).
//
// User (pemilik): "$40 bisa jadi $100 sehari karena berkali-kali putaran buy-sell, scalping."
// Modul ini menguji klaim itu secara jujur, PAPER SAJA, dan HANYA di token Semesta 30 (belajar/semesta30.ts) —
// bukan di semesta luas.
//
// ⚠️ VONIS BACKTEST (riset P, docs/riset/hasil-p.md, 15 hari, proksi semesta sempit): ATURAN INI RUGI.
//   • 0 dari 27 kombinasi exit (TP 15/20/30 × SL 8/10/15 × ts 30/45/90) punya total > 0 — pada fee nyata MAUPUN
//     pada skenario fee 3 %/putaran, pada modal $8 maupun $40. Terbaik (TP+30 SL−8 ts30) −$284,67 (n 80, menang 21 %).
//   • Kolom "tanpa fee" JUGA negatif di seluruh 27 kombinasi (terbaik −$59) → yang rugi bukan biayanya, melainkan
//     aturan masuknya: membeli tarikan 10–20 % pada token yang baru saja dipompa KOL adalah ekspektasi negatif.
//   • Kontrol acak: SC TIDAK bisa dibedakan dari beli acak di semesta yang sama (selisih +0,01…−0,04 $/posisi,
//     SC menang di 12–14 dari 27 exit).
//   • "$40 → $100 sehari" butuh 6 kemenangan beruntun (fee nyata); peluangnya dengan win rate terukur 0,0093 %.
//     Harapan nyata −$3,56/posisi → $40 menjadi ±$23,5 setelah sehari.
// Karena itu: modul tetap dipasang dan tetap berjalan PAPER (uji maju memberi bukti kedua yang independen dari
// backtest), tetapi kartu TIDAK dikirim ke penerima sinyal kecuali sc.kirimSinyal dinyalakan — user menradingkan
// kartu penerima sinyal secara manual, dan mengirimkan aturan yang terbukti rugi ke sana akan merugikan dia.
// Live tidak pernah dinyalakan untuk SC (tidak ada di pt.varianGerbang).
//
// MASUK (semua syarat, hanya dari data ≤ saat itu):
//   • token anggota Semesta 30 (peringkat ≤ maksToken; 10 besar lebih diutamakan pada urutan pemeriksaan),
//   • umur pool ≤ sc.umurMaksJam yang diwarisi semesta (48 jam),
//   • harga turun sc.tarikPctMin–tarikPctMaks % dari PUNCAK 60 menit terakhir (tarikan, bukan puncak),
//   • PANTULAN, bukan pisau jatuh: 3 bacaan snapshot berurutan terakhir tidak membuat low baru,
//   • volume 5 menit terakhir ≥ rata-rata per-5-menit 30 menit terakhir (mikro_token bila ada, cadangan vol1h).
// KELUAR: TP +sc.tpPct % jual 100 %, SL −sc.slPct % (diisi di harga terburuk oleh mesin posisi),
//   time stop sc.timeStopMenit menit TANPA syarat untung (scalp yang tidak jalan = modal yang dikunci percuma).
// PAGU: maks sc.maksMasukUlang masuk per token per hari, maks sc.maksPosisiChain posisi terbuka per chain.
// MODAL: posisi kembar untuk tiap nilai di sc.modalUsd (SC40 = induk yang menyegarkan harga, SC8 = kembar di
//   harga masuk yang sama) — supaya pengaruh biaya tetap per transaksi terlihat pada modal kecil vs besar.
//
// Kartu masuk & keluar selalu dikirim ke chat utama (jejak uji); ke penerima sinyal HANYA bila sc.kirimSinyal = true.
// SC TIDAK dimasukkan ke pt.varianGerbang — live tetap OFF untuk varian ini.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { jakartaDateKey } from "../util/time.js";
import { semestaTerkini, uang } from "./semesta30.js";

export const KODE_SC = "SC";
export const kodeModal = (modal: number): string => `${KODE_SC}${Math.round(modal)}`;
const KV_MASUK_HARI = "sc_masuk_";     // + tokenId + "_" + tanggal → berapa kali masuk hari ini
const KV_LAPOR_KELUAR = "sc_keluar_";  // + posId → sudah dilaporkan
const SNAP_BASI_MENIT = 5;             // scalping butuh data segar; snapshot lebih tua = tidak layak
const JENDELA_PUNCAK_MENIT = 60;
const MIN_TITIK_60 = 6;                // jalur 60 menit minimal sekian bacaan
const JENDELA_VOL_PENDEK_MENIT = 5;
const JENDELA_VOL_PANJANG_MENIT = 30;
const SEMESTA_MAKS_UMUR_MS = 45 * 60e3; // kv semesta lebih tua dari ini = dianggap tidak berlaku

export interface OpsiSc {
  tarikPctMin: number; tarikPctMaks: number; tpPct: number; slPct: number; timeStopMenit: number;
  maksMasukUlang: number; maksPosisiChain: number; modalUsd: number[]; umurMaksJam: number;
}
export function opsiScDariConfig(): OpsiSc {
  const c = getConfig().sc;
  return {
    tarikPctMin: c.tarikPctMin, tarikPctMaks: c.tarikPctMaks, tpPct: c.tpPct, slPct: c.slPct,
    timeStopMenit: c.timeStopMenit, maksMasukUlang: c.maksMasukUlang, maksPosisiChain: c.maksPosisiChain,
    modalUsd: c.modalUsd, umurMaksJam: getConfig().semesta30.umurMaksJam,
  };
}

export interface FaktaSc {
  tokenId: number; chain: string; symbol: string; address: string; peringkat: number;
  harga: number; puncak60: number; tarikPct: number; umurJam: number;
  naikDariLoPct: number; volPendek: number; volPanjangPer5: number; sumberVol: string;
  snapUmurMenit: number; nTitik: number;
}
export interface HasilPeriksaSc { ok: boolean; alasan: string | null; fakta: FaktaSc | null }

interface Snap { ts: number; p: number; v1: number | null }

/**
 * Volume 5 menit terakhir vs rata-rata per-5-menit 30 menit terakhir.
 * Sumber utama `mikro_token` (ember per menit dengan beli_usd/jual_usd, dikumpulkan job mikro-posisi);
 * cadangan `token_snapshots.vol1h_usd` — itu volume BERGULIR 1 jam, jadi yang dibandingkan adalah
 * "vol1h sekarang ≥ vol1h 30 menit lalu" (volume belum mengering). Cadangan ini SENGAJA ditandai di kartu
 * supaya tidak ada yang mengira itu volume 5 menit sungguhan.
 */
export function volumeMendukung(db: Database.Database, tokenId: number, t: number, s: Snap[]): { ok: boolean; pendek: number; panjangPer5: number; sumber: string } {
  try {
    const q = db.prepare(
      "SELECT COALESCE(SUM(beli_usd), 0) + COALESCE(SUM(jual_usd), 0) v, COUNT(*) n FROM mikro_token WHERE token_id = ? AND ts > ? AND ts <= ?",
    );
    const pendek = q.get(tokenId, t - JENDELA_VOL_PENDEK_MENIT * 60e3, t) as { v: number; n: number };
    const panjang = q.get(tokenId, t - JENDELA_VOL_PANJANG_MENIT * 60e3, t) as { v: number; n: number };
    if (panjang.n >= 5 && pendek.n >= 1) {
      const per5 = panjang.v / (JENDELA_VOL_PANJANG_MENIT / JENDELA_VOL_PENDEK_MENIT);
      return { ok: pendek.v >= per5 && pendek.v > 0, pendek: pendek.v, panjangPer5: per5, sumber: "mikro_token" };
    }
  } catch { /* tabel mikro_token belum ada */ }
  const kini = s[s.length - 1];
  const lalu = [...s].reverse().find((x) => x.ts <= t - JENDELA_VOL_PANJANG_MENIT * 60e3);
  if (kini?.v1 != null && lalu?.v1 != null && lalu.v1 > 0) {
    return { ok: kini.v1 >= lalu.v1, pendek: kini.v1, panjangPer5: lalu.v1, sumber: "vol1h (proksi)" };
  }
  return { ok: false, pendek: 0, panjangPer5: 0, sumber: "tak diketahui" };
}

/**
 * Keputusan masuk SC untuk SATU token, hanya dari data ≤ `kini` (tanpa look-ahead), tanpa jaringan dan tanpa
 * membuka posisi — bisa diuji dengan DB in-memory (src2/alat/uji-sc.ts).
 */
export function periksaSc(
  db: Database.Database,
  tok: { id: number; chain: string; symbol: string | null; address: string; pca: number | null; peringkat: number },
  kini: number,
  opsi: OpsiSc,
): HasilPeriksaSc {
  const kosong = { fakta: null };
  const s = db.prepare(
    `SELECT ts, price_usd p, vol1h_usd v1 FROM token_snapshots
      WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0 ORDER BY ts`,
  ).all(tok.id, kini - JENDELA_PUNCAK_MENIT * 60e3, kini) as Snap[];
  if (s.length < MIN_TITIK_60) return { ok: false, alasan: `jalur ${JENDELA_PUNCAK_MENIT} mnt terlalu tipis (${s.length} titik)`, ...kosong };
  const akhir = s[s.length - 1]!;
  const snapUmurMenit = (kini - akhir.ts) / 60e3;
  if (snapUmurMenit > SNAP_BASI_MENIT) return { ok: false, alasan: `snapshot ${snapUmurMenit.toFixed(0)} mnt lalu (basi)`, ...kosong };
  if (!(tok.pca && tok.pca > 0)) return { ok: false, alasan: "umur pool tidak diketahui", ...kosong };
  const umurJam = (akhir.ts - tok.pca) / 3600e3;
  if (umurJam > opsi.umurMaksJam) return { ok: false, alasan: `umur ${umurJam.toFixed(0)} j > ${opsi.umurMaksJam} j`, ...kosong };

  const p = akhir.p;
  const puncak60 = Math.max(...s.map((x) => x.p));
  const tarikPct = (1 - p / puncak60) * 100;
  if (tarikPct < opsi.tarikPctMin) return { ok: false, alasan: `tarikan hanya ${tarikPct.toFixed(1)} % dari puncak 60 mnt (butuh ≥ ${opsi.tarikPctMin} %)`, ...kosong };
  if (tarikPct > opsi.tarikPctMaks) return { ok: false, alasan: `tarikan ${tarikPct.toFixed(1)} % > ${opsi.tarikPctMaks} % (bukan tarikan, sudah jatuh)`, ...kosong };

  // PANTULAN: 3 bacaan terakhir tidak boleh membuat low baru dibanding semua bacaan sebelumnya
  for (let i = s.length - 3; i < s.length; i++) {
    const sebelum = Math.min(...s.slice(0, i).map((x) => x.p));
    if (s[i]!.p <= sebelum) {
      return { ok: false, alasan: `masih membuat low baru pada bacaan ke-${i + 1} dari ${s.length} (pisau jatuh, bukan pantulan)`, ...kosong };
    }
  }
  const loJendela = Math.min(...s.slice(0, s.length - 3).map((x) => x.p));
  const naikDariLoPct = (p / loJendela - 1) * 100;

  const vol = volumeMendukung(db, tok.id, akhir.ts, s);
  if (!vol.ok) {
    return {
      ok: false,
      alasan: vol.sumber === "tak diketahui"
        ? "volume 5 mnt tidak diketahui (mikro_token & vol1h kosong)"
        : `volume 5 mnt $${Math.round(vol.pendek)} < rata 30 mnt $${Math.round(vol.panjangPer5)} (${vol.sumber})`,
      ...kosong,
    };
  }
  return {
    ok: true, alasan: null,
    fakta: {
      tokenId: tok.id, chain: tok.chain, symbol: tok.symbol ?? String(tok.id), address: tok.address, peringkat: tok.peringkat,
      harga: p, puncak60, tarikPct, umurJam, naikDariLoPct,
      volPendek: vol.pendek, volPanjangPer5: vol.panjangPer5, sumberVol: vol.sumber,
      snapUmurMenit, nTitik: s.length,
    },
  };
}

/** Berapa kali token ini sudah dimasuki SC hari ini (kunci kv per tanggal WIB). */
export function masukHariIni(db: Database.Database, tokenId: number, tanggal: string): number {
  const v = (db.prepare("SELECT value FROM kv WHERE key = ?").get(`${KV_MASUK_HARI}${tokenId}_${tanggal}`) as { value: string } | undefined)?.value;
  return Number(v ?? 0);
}
export function catatMasuk(db: Database.Database, tokenId: number, tanggal: string): number {
  const n = masukHariIni(db, tokenId, tanggal) + 1;
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(`${KV_MASUK_HARI}${tokenId}_${tanggal}`, String(n));
  return n;
}

const pctTeks = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)} %`;

/** Peringatan yang WAJIB ikut di tiap kartu SC: backtest sudah memvonis aturan ini rugi (riset P). */
export const PERINGATAN =
  "⚠️ UJI PAPER, BUKAN PERINTAH BELI. Backtest riset P (15 hari): 0/27 kombinasi exit untung — bahkan tanpa fee sekalipun — " +
  "dan hasilnya tidak bisa dibedakan dari beli acak. SC berjalan hanya untuk mengumpulkan bukti maju.";

/** Kartu SC boleh masuk jalur penerima sinyal? Baku TIDAK — lihat vonis riset P di kepala file. */
const bolehKeSinyal = (): boolean => getConfig().sc.kirimSinyal;
function kirim(teks: string): void {
  notify(teks);
  if (bolehKeSinyal()) notifySinyal(teks);
}

export function kartuScMasuk(f: FaktaSc, o: OpsiSc, posisi: string, masukKe: number): string {
  return (
    `⚡ SCALP MASUK $${f.symbol} (${f.chain}) — semesta #${f.peringkat}, masuk ke-${masukKe}/${o.maksMasukUlang} hari ini\n` +
    `Harga ${f.harga.toPrecision(4)} = −${f.tarikPct.toFixed(1)} % dari puncak 60 mnt (${f.puncak60.toPrecision(4)}), ` +
    `sudah ${pctTeks(f.naikDariLoPct)} dari dasar jendela; 3 bacaan terakhir tidak membuat low baru.\n` +
    `Volume ${f.sumberVol}: 5 mnt $${Math.round(f.volPendek).toLocaleString("en-US")} ≥ rata 30 mnt $${Math.round(f.volPanjangPer5).toLocaleString("en-US")} · umur ${f.umurJam.toFixed(1)} j\n` +
    `Rencana: TP +${o.tpPct} % jual 100 %, SL −${o.slPct} %, time stop ${o.timeStopMenit} mnt (keluar apa pun untungnya).\n` +
    `${posisi}\n` +
    `${PERINGATAN}\n` +
    `CA:\n\`${f.address}\``
  );
}

export function kartuScKeluar(o: {
  symbol: string; chain: string; address: string; kode: string; modal: number;
  pnl: number; alasan: string; menitTahan: number; masuk: number | null; keluar: number | null;
}): string {
  const pct = o.masuk && o.keluar ? ((o.keluar - o.masuk) / o.masuk) * 100 : null;
  return (
    `${o.pnl >= 0 ? "🟢" : "🔴"} SCALP KELUAR $${o.symbol} (${o.chain}) — ${o.kode} $${o.modal}\n` +
    `${o.alasan} sesudah ${Math.round(o.menitTahan)} mnt${pct !== null ? ` (${pctTeks(pct)})` : ""} · PnL paper ${o.pnl >= 0 ? "+" : "−"}$${Math.abs(o.pnl).toFixed(2)}\n` +
    `CA:\n\`${o.address}\``
  );
}

/** Kandidat SC: anggota semesta terkini yang punya token_id & chain yang diuji, 10 besar lebih dulu. */
export function kandidatSc(
  db: Database.Database, chains: string[], kini: number, terkini?: ReturnType<typeof semestaTerkini>,
): Array<{ id: number; chain: string; symbol: string | null; address: string; pca: number | null; peringkat: number }> {
  const t = terkini ?? semestaTerkini();
  if (!t.pada || kini - t.pada > SEMESTA_MAKS_UMUR_MS) return [];
  const q = db.prepare("SELECT id, chain, symbol, address, pair_created_at pca FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const out: Array<{ id: number; chain: string; symbol: string | null; address: string; pca: number | null; peringkat: number }> = [];
  for (const d of [...t.daftar].sort((a, b) => a.peringkat - b.peringkat)) {
    if (!chains.includes(d.chain)) continue;
    const tok = q.get(d.chain, d.ca.toLowerCase()) as { id: number; chain: string; symbol: string | null; address: string; pca: number | null } | undefined;
    if (tok) out.push({ ...tok, peringkat: d.peringkat });
  }
  return out;
}

/** Kartu keluar untuk posisi SC induk yang baru tutup (dipanggil tiap tick; dedup lewat kv). */
async function laporKeluar(db: Database.Database, kodeInduk: string, kini: number): Promise<void> {
  const rows = db.prepare(
    `SELECT p.id, p.closed_at, p.opened_at, p.close_reason, p.realized_pnl_usd pnl, p.invested_usd inv, p.avg_entry_price masuk,
            t.symbol, t.chain, t.address
       FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
      WHERE k.value = ? AND p.status != 'OPEN' AND p.closed_at > ?`,
  ).all(kodeInduk, kini - 6 * 3600e3) as Array<{
    id: number; closed_at: number; opened_at: number; close_reason: string | null; pnl: number; inv: number;
    masuk: number | null; symbol: string | null; chain: string; address: string;
  }>;
  for (const r of rows) {
    if (kvGet(KV_LAPOR_KELUAR + r.id) !== null) continue;
    kvSet(KV_LAPOR_KELUAR + r.id, String(kini));
    const harga = getTokenById(
      (db.prepare("SELECT token_id id FROM positions WHERE id = ?").get(r.id) as { id: number }).id,
    )?.price_usd ?? null;
    const teks = kartuScKeluar({
      symbol: r.symbol ?? "?", chain: r.chain, address: r.address, kode: kodeInduk, modal: Math.round(r.inv),
      pnl: r.pnl ?? 0, alasan: (r.close_reason ?? "tutup").slice(0, 80),
      menitTahan: ((r.closed_at ?? kini) - r.opened_at) / 60e3, masuk: r.masuk, keluar: harga,
    });
    kirim(teks);
  }
}

let jalan = false;
/** Job `sc` (baku 60 dtk): pindai semesta, buka posisi paper kembar, kirim kartu masuk & keluar. */
export async function scTick(): Promise<void> {
  const cfg = getConfig();
  const c = cfg.sc;
  if (!c.aktif || jalan) return;
  jalan = true;
  try {
    const db = getDb();
    const kini = Date.now();
    const opsi = opsiScDariConfig();
    const modalInduk = Math.max(...opsi.modalUsd);
    const kodeInduk = kodeModal(modalInduk);
    await laporKeluar(db, kodeInduk, kini);

    const tanggal = jakartaDateKey();
    const kandidat = kandidatSc(db, c.chains, kini);
    if (!kandidat.length) { logger.debug("SC: semesta kosong / basi"); return; }
    const kodeSemua = opsi.modalUsd.map(kodeModal);
    const terbuka = listOpenPositions().filter((p) => kodeSemua.includes(kvGet(`varian_posisi_${p.id}`) ?? ""));
    const perChain = new Map<string, number>();
    for (const p of terbuka) {
      const ch = getTokenById(p.token_id)?.chain ?? "?";
      if (kvGet(`varian_posisi_${p.id}`) === kodeInduk) perChain.set(ch, (perChain.get(ch) ?? 0) + 1);
    }
    const tokenTerbuka = new Set(terbuka.map((p) => p.token_id));

    let diperiksa = 0, lolos = 0;
    for (const tok of kandidat) {
      if (tokenTerbuka.has(tok.id)) continue;                                   // satu posisi per token pada satu saat
      if ((perChain.get(tok.chain) ?? 0) >= opsi.maksPosisiChain) continue;      // pagu posisi per chain
      const sudah = masukHariIni(db, tok.id, tanggal);
      if (sudah >= opsi.maksMasukUlang) continue;                               // pagu masuk ulang per hari
      diperiksa++;
      const hasil = periksaSc(db, tok, kini, opsi);
      if (!hasil.ok || !hasil.fakta) {
        if (hasil.alasan) logger.debug(`SC lewat $${tok.symbol ?? tok.id} (${tok.chain}): ${hasil.alasan}`);
        continue;
      }
      lolos++;
      const f = hasil.fakta;
      const token = getTokenById(tok.id);
      if (!token || !((token.price_usd ?? 0) > 0)) {
        logger.info(`SC $${f.symbol}: harga token tidak tersedia — posisi tidak dibuka`);
        continue;
      }
      const masukKe = catatMasuk(db, tok.id, tanggal);
      const buatPlan = (modal: number, harga: number): TradePlan => ({
        capitalUsd: modal,
        rungs: [{ label: "UJI_SC", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
        slPct: opsi.slPct, slStrukturalPrice: null,
        tps: [{ naikPct: opsi.tpPct, jualPorsi: 1 }],
        trailingPct: null, expiresAtMs: kini + 30 * 60e3, hargaSaatRencana: harga,
        catatan: [
          `Varian SC (scalping berputar, ${tok.chain}): semesta #${f.peringkat}, tarikan −${f.tarikPct.toFixed(1)} % dari puncak 60 mnt, ` +
          `pantulan 3 bacaan, volume ${f.sumberVol} 5 mnt $${Math.round(f.volPendek)} ≥ rata 30 mnt $${Math.round(f.volPanjangPer5)}, umur ${f.umurJam.toFixed(1)} j. ` +
          `TP +${opsi.tpPct} % jual 100 %, SL −${opsi.slPct} %, time stop ${opsi.timeStopMenit} mnt tanpa syarat untung. Paper saja, live OFF.`,
        ],
      });
      const posInduk = await bukaPosisiUji(token, buatPlan(modalInduk, token.price_usd ?? f.harga), kodeInduk);
      if (!posInduk) {
        logger.info(`SC $${f.symbol}: posisi induk tidak dibuka (harga tidak segar/ditolak penjaga)`);
        continue;
      }
      kvSet(`uji_posisi_${posInduk.id}`, JSON.stringify({ kode: KODE_SC, timeStopMenit: opsi.timeStopMenit, minNaikPct: 9999, trailingSetelahTp: 99, lantaiProfitPct: 0 }));
      const hargaMasuk = kvGetJson<{ masuk?: number } | null>(`harga_sinyal_${posInduk.id}`, null)?.masuk ?? posInduk.avg_entry_price ?? token.price_usd ?? 0;
      const dibuka = [`Posisi paper ${kodeInduk} #${posInduk.id} $${modalInduk} dibuka.`];
      for (const modal of opsi.modalUsd) {
        if (modal === modalInduk || !(hargaMasuk > 0)) continue;
        const kembar = await bukaPosisiUji(token, buatPlan(modal, hargaMasuk), kodeModal(modal), undefined, undefined, hargaMasuk);
        if (kembar) {
          kvSet(`uji_posisi_${kembar.id}`, JSON.stringify({ kode: KODE_SC, timeStopMenit: opsi.timeStopMenit, minNaikPct: 9999, trailingSetelahTp: 99, lantaiProfitPct: 0 }));
          dibuka.push(`Kembar ${kodeModal(modal)} #${kembar.id} $${modal} di harga masuk yang sama.`);
        }
      }
      perChain.set(tok.chain, (perChain.get(tok.chain) ?? 0) + 1);
      tokenTerbuka.add(tok.id);
      kirim(kartuScMasuk(f, opsi, dibuka.join(" "), masukKe));
      logger.info(`SC: posisi #${posInduk.id} $${f.symbol} ${tok.chain} (semesta #${f.peringkat}, tarikan ${f.tarikPct.toFixed(1)} %)`);
    }
    logger.debug(`SC: ${kandidat.length} anggota semesta, ${diperiksa} diperiksa, ${lolos} masuk`);
  } catch (err) {
    logger.warn({ err: String(err) }, "scalping (SC) gagal");
  } finally {
    jalan = false;
  }
}

/** Ringkasan SC untuk laporan PM: posisi tutup per kode modal (PnL paper apa adanya). */
export function ringkasScPaper(jam = 24, db: Database.Database = getDb()): Array<{ kode: string; n: number; menang: number; paper: number }> {
  const out: Array<{ kode: string; n: number; menang: number; paper: number }> = [];
  for (const modal of getConfig().sc.modalUsd) {
    const kode = kodeModal(modal);
    try {
      const r = db.prepare(
        `SELECT COUNT(*) n, SUM(CASE WHEN p.realized_pnl_usd > 0 THEN 1 ELSE 0 END) menang, COALESCE(SUM(p.realized_pnl_usd), 0) paper
           FROM positions p JOIN kv k ON k.key = 'varian_posisi_' || p.id
          WHERE k.value = ? AND p.status != 'OPEN' AND p.closed_at > ? AND p.invested_usd > 0`,
      ).get(kode, Date.now() - jam * 3600e3) as { n: number; menang: number | null; paper: number };
      if (r.n > 0) out.push({ kode, n: r.n, menang: r.menang ?? 0, paper: r.paper });
    } catch { /* tabel belum ada */ }
  }
  return out;
}

/** Teks satu baris untuk kartu/laporan: berapa modal & berapa hasilnya. Dipakai uji & laporan PM. */
export const barisScPaper = (r: { kode: string; n: number; menang: number; paper: number }): string =>
  `${r.kode}: ${r.n} tutup, menang ${r.menang}, paper ${r.paper >= 0 ? "+" : "−"}$${Math.abs(r.paper).toFixed(2)}`;

export { uang };
