// MESIN EDGE TRADER (17 Sep 2026, arahan direktur: "goal PROFIT, test termasuk fee-nya").
//
// Empat backtest 14 hari dengan fee nyata (alert copyfomo 72 irisan × 96 exit; Arc momentum; gelombang kedua; masuk
// teknikal pullback/breakout/higher-low) hanya menyisakan SATU hal yang konsisten: beberapa trader tertentu, di chain
// tertentu, dengan exit tertentu, untung di KEDUA paruh waktu, di exit tetangga, dan tanpa posisi terbaiknya
// (16 Sep: hanya rugdalio di Solana; F4S/F4R rugi di kedua paruh). Ikut alert secara umum = rugi setelah fee.
//
// Modul ini menghitung ulang uji itu tiap beberapa jam untuk SEMUA trader (kol_alert × token_snapshots), menyimpan
// daftar yang lolos ke kv edge_trader_<chain> beserta exit-nya, dan varian PT (alertFomo.ts) hanya membuka posisi
// untuk trader yang lolos. Live mengikuti PT. Trader yang uji ulangnya negatif otomatis keluar dari daftar.
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { biayaTetapPerTxUsd } from "../dagang/biaya.js";
import { notify, notifySinyal } from "../events.js";
import { statPaperKonservatif } from "./rekonPaper.js";
import { logger } from "../util/logger.js";

export interface ExitEdge { sl: number; tp1: number; porsi: number; trail: number; ts: number }
export interface HasilEdge {
  handle: string; chain: string; n: number; menang: number; total: number; tanpaTerbaik: number;
  paruh1: { n: number; total: number; tanpaTerbaik: number }; paruh2: { n: number; total: number; tanpaTerbaik: number };
  tetangga: number[]; exit: ExitEdge; lolos: boolean; alasan: string;
}
export interface StatusEdge { pada: number; chain: string; hari: number; modal: number; lolos: Array<{ handle: string; exit: ExitEdge }>; papan: HasilEdge[] }

interface Alert { id: number; pada: number; handle: string; tokenId: number }
interface Snap { ts: number; p: number }
const namaExit = (x: ExitEdge) => `SL${x.sl} TP${x.tp1}/${Math.round(x.porsi * 100)} tr${x.trail} ts${x.ts}`;

/** Grid exit yang diuji per trader (kecil supaya tidak terlalu banyak perbandingan). */
const GRID: ExitEdge[] = [];
for (const sl of [35, 50]) for (const tp1 of [60, 100, 150]) for (const trail of [30, 45]) for (const ts of [60, 240]) GRID.push({ sl, tp1, porsi: 0.5, trail, ts });
const tetanggaDari = (x: ExitEdge): ExitEdge[] => [
  { ...x, ts: x.ts === 60 ? 240 : 60 }, { ...x, sl: x.sl === 50 ? 35 : 50 }, { ...x, tp1: x.tp1 === 150 ? 100 : 150 }, { ...x, trail: x.trail === 45 ? 30 : 45 },
];

function simulasi(s: Snap[], i0: number, x: ExitEdge, modal: number, pct: number, tetap: number, slip: number): number {
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = s[i0]!.ts;
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return kas - modal; }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - x.sl / 100);
    if (p <= slH) { jual(Math.min(p, slH), 1); return kas - modal; }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return kas - modal; }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return kas - modal;
}

/** Uji semua trader satu chain. Hanya baca DB; berat (ribuan simulasi) → dipanggil job, bukan per alert. */
export function hitungEdgeTrader(chain: string, opsi?: { hari?: number; modal?: number; jedaDetik?: number; minN?: number }): HasilEdge[] {
  const c = getConfig();
  const hari = opsi?.hari ?? c.pt.hari, modal = opsi?.modal ?? c.pt.modalUji, jeda = (opsi?.jedaDetik ?? c.pt.jedaDetik) * 1000, minN = opsi?.minN ?? c.pt.minN;
  const pct = (c.paper.feeDexPct + c.paper.feeGmgnPct) / 100, tetap = biayaTetapPerTxUsd(chain), slip = c.paper.slippageDasarPct / 100;
  const db = getDb();
  const sejak = Date.now() - hari * 86400e3, tengah = sejak + (hari / 2) * 86400e3;
  const alerts = db.prepare(`SELECT a.id, a.pada, a.handle, t.id tokenId FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.pada > ? AND a.chain = ? ORDER BY a.pada`).all(sejak, chain) as Alert[];
  const snapQ = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
  const perHandle = new Map<string, Array<{ pada: number; s: Snap[]; i0: number }>>();
  for (const a of alerts) {
    const s = snapQ.all(a.tokenId, a.pada - 60e3, a.pada + 6 * 3600e3) as Snap[];
    const i0 = s.findIndex((p) => p.ts >= a.pada + jeda);
    if (i0 < 0 || s.length - i0 < 3) continue;
    const h = a.handle.toLowerCase();
    perHandle.set(h, [...(perHandle.get(h) ?? []), { pada: a.pada, s, i0 }]);
  }
  const out: HasilEdge[] = [];
  for (const [handle, daftar] of perHandle) {
    if (daftar.length < minN) continue;
    const nilai = (x: ExitEdge, sub = daftar) => { const r = sub.map((d) => simulasi(d.s, d.i0, x, modal, pct, tetap, slip)); const tot = r.reduce((a, b) => a + b, 0); return { n: r.length, total: tot, tanpaTerbaik: r.length ? tot - Math.max(...r) : 0, menang: r.filter((v) => v > 0).length }; };
    let terbaik: { x: ExitEdge; v: ReturnType<typeof nilai> } | null = null;
    for (const x of GRID.filter((g) => g.sl <= c.pt.slMaksPct)) { const v = nilai(x); if (!terbaik || v.tanpaTerbaik > terbaik.v.tanpaTerbaik) terbaik = { x, v }; }
    if (!terbaik) continue;
    const p1 = nilai(terbaik.x, daftar.filter((d) => d.pada < tengah)), p2 = nilai(terbaik.x, daftar.filter((d) => d.pada >= tengah));
    const tet = tetanggaDari(terbaik.x).map((x) => nilai(x).total);
    const tetOk = tet.filter((v) => v > 0).length;
    const alasan: string[] = [];
    if (terbaik.v.tanpaTerbaik <= 0) alasan.push("tanpa terbaik ≤ 0");
    if (p1.n < 8 || p2.n < 8) alasan.push("paruh terlalu kecil");
    if (p1.tanpaTerbaik <= 0) alasan.push("paruh 1 ≤ 0");
    if (p2.tanpaTerbaik <= 0) alasan.push("paruh 2 ≤ 0");
    if (tetOk < 3) alasan.push(`exit tetangga hanya ${tetOk}/4 positif`);
    out.push({ handle, chain, n: terbaik.v.n, menang: terbaik.v.menang / terbaik.v.n, total: terbaik.v.total, tanpaTerbaik: terbaik.v.tanpaTerbaik, paruh1: p1, paruh2: p2, tetangga: tet, exit: terbaik.x, lolos: alasan.length === 0, alasan: alasan.join(", ") || "LOLOS" });
  }
  return out.sort((a, b) => Number(b.lolos) - Number(a.lolos) || b.tanpaTerbaik - a.tanpaTerbaik);
}

export function statusEdge(chain: string): StatusEdge | null {
  return kvGetJson<StatusEdge | null>(`edge_trader_${chain}`, null);
}

/** Handle yang lolos untuk chain ini (huruf kecil → exit). Dibaca alertFomo tiap alert; murah (kv). */
export function traderLolos(chain: string): Map<string, ExitEdge> {
  const st = statusEdge(chain);
  const m = new Map<string, ExitEdge>();
  if (!st) return m;
  for (const l of st.lolos) m.set(l.handle.toLowerCase(), l.exit);
  return m;
}

const usd = (n: number) => (n >= 0 ? "+" : "") + "$" + n.toFixed(1);
export function teksPapanEdge(chain: string): string {
  const st = statusEdge(chain);
  if (!st) return `${chain}: belum dihitung`;
  const baris = st.papan.slice(0, 12).map((h) => `${h.lolos ? "✅" : "—"} ${h.handle}: n ${h.n}, menang ${(h.menang * 100).toFixed(0)}%, total ${usd(h.total)}, tanpa terbaik ${usd(h.tanpaTerbaik)}, paruh ${usd(h.paruh1.tanpaTerbaik)}/${usd(h.paruh2.tanpaTerbaik)}, exit ${namaExit(h.exit)}${h.lolos ? "" : ` (${h.alasan})`}`);
  return `📐 EDGE TRADER ${chain.toUpperCase()} — ${st.hari} hari, modal uji $${st.modal}, fee nyata, pecah-waktu\n` +
    `Lolos: ${st.lolos.length ? st.lolos.map((l) => `${l.handle} [${namaExit(l.exit)}]`).join(", ") : "TIDAK ADA — PT tidak membuka posisi"}\n` + baris.join("\n");
}

// ---------------------------------------------------------------------------------------------------------
// GERBANG PAPER → LIVE OTOMATIS (17 Sep 2026, user: "coba di paper, kalau yakin baru live… ambil posisi kamu yang atur").
// Tiap 30 mnt, untuk SETIAP varian di pt.varianGerbang (PT = per-trader terbukti, AP = post pertama grup alpha):
// statistik posisi paper varian itu yang sudah tutup per chain. LIVE dinyalakan (varianChain[chain] += varian) bila
//   posisi tutup ≥ minTutup, PnL bersih > 0, menang ≥ minMenang, dan — khusus PT — mesin edge masih meloloskan ≥ 1 trader.
// LIVE dimatikan bila 10 posisi paper terakhir bersih negatif (PT juga bila daftar lolos kosong). Semua lewat saveConfig + kartu.
//
// 17 Sep 2026 (rekonsiliasi paper, docs/riset/rekon-paper.md): `positions` TERLALU MANIS — 1.934 posisi tertutup
// mencatat +$6.977 padahal penilaian ulang dengan aturan lib-bt memberi −$3.709 (selisih $10.686: harga masuk paper
// basi $4.406, posisi tak terverifikasi $2.522, TP terisi di level $1.953, alasan tutup lain $949, SL/trailing $762,
// fee $94). Karena itu SYARAT NYALA/MATI memakai PnL KONSERVATIF (rekonPaper.statPaperKonservatif); angka paper asli
// tetap dicetak di kartu sebagai pembanding.
// ---------------------------------------------------------------------------------------------------------
export function statPaperVarian(chain: string, varian: string, batas?: number): { n: number; menang: number; pnl: number; inv: number } {
  const rows = getDb().prepare(
    `SELECT p.realized_pnl_usd pnl, p.invested_usd inv FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
      WHERE k.value = ? AND t.chain = ? AND p.status != 'OPEN' AND p.invested_usd > 0 ORDER BY p.closed_at DESC${batas ? ` LIMIT ${Math.floor(batas)}` : ""}`,
  ).all(varian, chain) as Array<{ pnl: number; inv: number }>;
  return { n: rows.length, menang: rows.filter((r) => r.pnl > 0).length, pnl: rows.reduce((s, r) => s + r.pnl, 0), inv: rows.reduce((s, r) => s + r.inv, 0) };
}
/** Statistik PT yang dipakai GERBANG LIVE: sudah dinilai ulang konservatif (aturan lib-bt), bukan angka paper mentah. */
export const statPaperPt = (chain: string, batas?: number) => statPaperKonservatif(chain, "PT", batas);
/** Statistik PT apa adanya dari tabel positions (hanya untuk pelaporan/pembanding). */
export const statPaperPtMentah = (chain: string, batas?: number) => statPaperVarian(chain, "PT", batas);

/** Chain yang diuji gerbang untuk sebuah varian: PT ikut pt.chains, AP ikut ap.chains, MK ikut mk.chains. */
function chainGerbang(varian: string): string[] {
  const cfg = getConfig();
  if (varian === "AP") return cfg.ap.aktif ? cfg.ap.chains : [];
  if (varian === "MK") return cfg.mk.aktif ? cfg.mk.chains : [];
  return cfg.pt.chains;
}

export async function ptSiapTick(): Promise<void> {
  const cfg = getConfig();
  const c = cfg.pt.siapLive;
  if (!cfg.pt.aktif || !c.aktif) return;
  const { saveConfig } = await import("../config.js");
  for (const kode of cfg.pt.varianGerbang) {
    const butuhTrader = kode === "PT"; // AP tidak bergantung pada daftar trader mesin edge
    for (const chain of chainGerbang(kode)) {
      // config dibaca ulang tiap putaran: saveConfig di putaran sebelumnya sudah mengubah varianChain
      const kini = getConfig();
      const liveChain = kini.gmgnTrade.chains.includes(chain as never);
      const varian = kini.gmgnTrade.varianChain[chain] ?? [];
      const liveNyala = varian.includes(kode);
      // SYARAT memakai PnL KONSERVATIF (penilaian ulang aturan lib-bt); angka paper mentah hanya dilaporkan.
      const st = statPaperKonservatif(chain, kode);
      const akhir = statPaperKonservatif(chain, kode, 10);
      const mentah = statPaperVarian(chain, kode);
      const lolos = statusEdge(chain)?.lolos.length ?? 0;
      const syarat = st.n >= c.minTutup && st.pnl > 0 && st.menang / Math.max(1, st.n) >= c.minMenang && (!butuhTrader || lolos > 0);
      const d = (v: number) => (v >= 0 ? "+" : "") + "$" + v.toFixed(2);
      const ringkas = `paper ${kode} ${chain}: ${st.n} tutup, menang ${st.menang}, PnL konservatif ${d(st.pnl)} (ROI ${st.inv ? ((st.pnl / st.inv) * 100).toFixed(0) : 0}%)` +
        `, 10 terakhir ${d(akhir.pnl)}, tak terverifikasi ${st.takVerif}/${st.n} · paper mentah ${d(mentah.pnl)} (menang ${mentah.menang})${butuhTrader ? `, trader lolos ${lolos}` : ""}`;
      if (!liveNyala && liveChain && syarat) {
        const baru = { ...kini.gmgnTrade.varianChain, [chain]: [...varian, kode] };
        saveConfig({ ...kini, gmgnTrade: { ...kini.gmgnTrade, varianChain: baru } });
        const pesan = `🟢 ${kode} LIVE DINYALAKAN di ${chain.toUpperCase()} — ${ringkas}. Ukuran ${kini.gmgnTrade.modalPctSaldo[kode] ?? "?"}% saldo (min $${kini.gmgnTrade.modalMinUsd}, maks $${kini.gmgnTrade.modalVarianUsd[kode] ?? "?"}), 1 posisi, rem harian $${kini.gmgnTrade.maksRugiHarianChainUsd[chain] ?? "?"}.`;
        notify(pesan); notifySinyal(pesan); logger.info(pesan);
      } else if (liveNyala && (akhir.n >= 10 && akhir.pnl < 0 || (butuhTrader && lolos === 0))) {
        const baru = { ...kini.gmgnTrade.varianChain, [chain]: varian.filter((v) => v !== kode) };
        saveConfig({ ...kini, gmgnTrade: { ...kini.gmgnTrade, varianChain: baru } });
        const pesan = `🔴 ${kode} LIVE DIMATIKAN di ${chain.toUpperCase()} — ${butuhTrader && lolos === 0 ? "tidak ada trader yang lolos uji" : "10 posisi paper terakhir negatif pada penilaian konservatif"}. ${ringkas}. Kembali paper sampai syarat terpenuhi lagi.`;
        notify(pesan); notifySinyal(pesan); logger.info(pesan);
      } else {
        logger.info(`pt-siap ${kode} ${chain}: live ${liveNyala ? "NYALA" : "mati"} · ${ringkas} · syarat ${syarat ? "TERPENUHI" : "belum"}`);
      }
    }
  }
}

let jalan = false;
/** Job edge-trader: hitung ulang per chain, simpan, beri tahu bila daftar lolos berubah. */
export async function edgeTraderTick(): Promise<void> {
  const c = getConfig().pt;
  if (!c.aktif || jalan) return;
  jalan = true;
  try {
    for (const chain of c.chains) {
      const t0 = Date.now();
      const papan = hitungEdgeTrader(chain);
      const lolos = papan.filter((h) => h.lolos).map((h) => ({ handle: h.handle, exit: h.exit }));
      const lama = statusEdge(chain);
      const st: StatusEdge = { pada: Date.now(), chain, hari: c.hari, modal: c.modalUji, lolos, papan: papan.slice(0, 20) };
      kvSetJson(`edge_trader_${chain}`, st);
      logger.info(`edge-trader ${chain}: ${papan.length} trader diuji, lolos ${lolos.length} (${lolos.map((l) => l.handle).join(", ") || "-"}), ${Math.round((Date.now() - t0) / 1000)} dtk`);
      const setLama = new Set((lama?.lolos ?? []).map((l) => l.handle)), setBaru = new Set(lolos.map((l) => l.handle));
      const masuk = lolos.filter((l) => !setLama.has(l.handle)).map((l) => l.handle), keluar = [...setLama].filter((h) => !setBaru.has(h));
      if (masuk.length || keluar.length || !lama) {
        const pesan = `📐 EDGE TRADER ${chain.toUpperCase()} diperbarui — lolos: ${lolos.map((l) => `${l.handle} [${namaExit(l.exit)}]`).join(", ") || "tidak ada"}` +
          (masuk.length ? `\n➕ masuk: ${masuk.join(", ")}` : "") + (keluar.length ? `\n➖ keluar: ${keluar.join(", ")}` : "") +
          `\nVarian PT hanya membuka posisi untuk trader di daftar ini; live mengikuti PT.`;
        notify(pesan); notifySinyal(pesan);
      }
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "edge-trader gagal");
  } finally {
    jalan = false;
  }
}
