// BACKTEST RUNNER WATCH (pra-entry) — DB SAJA / DUMP JSON, TANPA RPC (10 Sep 2026, rencana cari-runner §5).
// Memutar ulang MENIT DEMI MENIT tiap token bermikro dengan fungsi PERSIS yang dipakai bot:
//   runner/metrik.ts → runner/konteksMasuk.ts (susunKonteks murni) → runner/skorMasuk.ts → runner/akselerasi.ts (transisi)
//   → entry sintetis di menit ENTRY → exit runner/simulasiExit.ts (mode F4R, sama dengan backtest-f4r).
// Baseline persentil ROLLING: tiap hari memakai sampel mikro yang ts-nya < awal hari itu (tanpa look-ahead).
//
//   npx tsx src2/alat/backtest-runner-watch.ts --json rw-dump.json [--modal 20] [--chain robinhood] [--set entry=70 --set kandidat=60 --set akselD15=8]
//        [--ablation] [--walk] [--blokHari 2] [--detail <tokenId>] [--tanpaBaseline]
// Dump = keluaran skrip readonly di server (lihat komentar rw_dump di laporan): {tokens:[{id, chain, symbol, address, pair_created_at,
//   first_seen_at, status, kini, gmgn, sec, holders, mikro:[[ts,harga,liq,holders,beli,jual,nBeli,nJual,pUnik,pBaru,pUlang,penjUnik,beliMaks,jualMaks]],
//   snap:[[ts,price,mcap,liq,holder,vol1h,buys1h,sells1h]], holder:[[ts,address]], kol:[[pada,handle,arah,usd]], sinyal:[[pada,sumber,kekuatan]],
//   caller:[[caller,pertama_pada,lari,hitRate,nDinilai]], posisi:[[id,varian,opened_at,closed_at,avgEntry,pnl,capital,closeReason]]}]}
//
// LABEL: runner6j = max harga (t, t+6j] / harga(t) ≥ 3 (mikro ∪ snapshot); x2_6j ≥ 2; min6j = min/harga(t). null bila tak ada data sesudahnya.
// METRIK WAJIB (caveat PDF): PnL, max drawdown urut waktu, tanpa 3 terbaik, false-positive ENTRY, precision/recall vs runner6j,
// per chain / tier (taksiran) / komponen (ablation), walk-forward blok k → k+1 (grid ≤ 24 kombinasi).
//
// BIAS SAMPEL (dinyatakan tegas): semua token bermikro di DB adalah token yang SUDAH DIPILIH sinyal F (posisi dibuka) —
// bukan populasi acak. Recall di sini = recall di antara token yang sudah lolos saringan F, bukan recall pasar. gmgn/security/
// holders_json adalah keadaan SAAT DUMP (bukan historis) → komponen holder/keamanan sedikit look-ahead. gmgn_hist (smart lalu)
// dan lapisan wallet belum ada di histori → komponen walletQ & smart-kembali tanpa data (bobot dikeluarkan).
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { deretHarga, hitungMetrik, OPSI_METRIK_DEFAULT, type BarisHolder, type BarisMikro, type BarisSnap, type DeretToken, type MetrikRunner, type OpsiMetrik } from "../runner/metrik.js";
import { BATAS_STATE_DEFAULT } from "../runner/skor.js";
import { bobotChain, hitungSkorMasuk, konfirmasiTier2, type BaselineChain, type BobotMasuk, type HasilSkorMasuk, type KonteksMasuk, type NamaKomponenMasuk } from "../runner/skorMasuk.js";
import { susunKonteks, type BahanKonteks } from "../runner/konteksMasuk.js";
import { hitungBaseline, sampelDariDeret, type SampelBaseline } from "../runner/baseline.js";
import { hitungAkselerasi, keadaanAwal, lintasanTeks, PARAM_TRANSISI_DEFAULT, tambahRiwayat, transisiState, URUTAN_PRA, type Akselerasi, type KeadaanPra, type ParamTransisi, type StatePra, type TitikSkor } from "../runner/akselerasi.js";
import { beliPaper, maxDrawdown, simulasi, type KonfigSimulasi, type PosisiData } from "../runner/simulasiExit.js";

// ---------------------------------------------------------------------------------------------
// Dump → struktur
// ---------------------------------------------------------------------------------------------
export interface TokenDump {
  id: number; chain: string; symbol: string | null; address: string; pair_created_at: number | null; first_seen_at: number; status: string | null;
  kini: { price: number | null; mcap: number | null; liq: number | null; holder: number | null };
  gmgn: Record<string, unknown> | null; sec: Record<string, unknown> | null; holders: Array<{ address: string; pct: number | null; tags: string[] }> | null;
  mikro: Array<Array<number | null>>; snap: Array<Array<number | null>>; holder: Array<[number, string]>;
  kol: Array<[number, string | null, string, number | null]>; sinyal: Array<[number, string, number | null]>;
  caller: Array<[string, number, number | null, number | null, number | null]>;
  posisi: Array<[number, string, number, number | null, number | null, number, number, string | null]>;
}
export interface TokenSiap {
  d: TokenDump; deret: DeretToken; snapMcap: Array<{ ts: number; mcap: number }>; titikHarga: Array<{ ts: number; harga: number }>;
  menit: MenitSiap[]; // per baris mikro (unik per menit)
  maks6j: Array<number | null>; min6j: Array<number | null>; // per menit: max/min harga 6 jam ke depan ÷ harga kini
}
export interface MenitSiap { ts: number; harga: number | null; metrik: MetrikRunner; konteks: KonteksMasuk; tier: number }

const n = (v: number | null | undefined): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export function bacaDump(path: string): TokenDump[] {
  return (JSON.parse(fs.readFileSync(path, "utf8")) as { tokens: TokenDump[] }).tokens;
}
function deretDari(t: TokenDump): DeretToken {
  const mikro: BarisMikro[] = t.mikro.map((r) => ({ ts: r[0]!, harga: r[1] ?? null, liq: r[2] ?? null, holders: r[3] ?? null, beliUsd: n(r[4]), jualUsd: n(r[5]), nBeli: n(r[6]), nJual: n(r[7]), pembeliUnik: n(r[8]), pembeliBaru: n(r[9]), pembeliUlang: n(r[10]), penjualUnik: n(r[11]), beliMaks: n(r[12]), jualMaks: n(r[13]) }));
  const snap: BarisSnap[] = t.snap.map((r) => ({ ts: r[0]!, harga: r[1] ?? null, liq: r[3] ?? null, holders: r[4] ?? null, vol1h: r[5] ?? null, buys1h: r[6] ?? null, sells1h: r[7] ?? null }));
  const holder: BarisHolder[] = t.holder.map((h) => ({ ts: h[0], address: h[1], usd: null }));
  return { mikro, snap, holder };
}
function irisan<T extends { ts: number }>(arr: T[], dari: number, sampai: number): T[] {
  // arr urut ts; cari batas dengan pencarian biner
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m]!.ts < dari) lo = m + 1; else hi = m; }
  const awal = lo; hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m]!.ts <= sampai) lo = m + 1; else hi = m; }
  return arr.slice(awal, lo);
}

/** Tier taksiran pada saat ts: 0 = ada posisi F* terbuka/baru tutup ≤60 mnt; 1 = sinyal/kol 2 jam; 4 = lainnya. (Tier 2 pullback tidak ditiru.) */
function tierPada(t: TokenDump, ts: number): number {
  for (const p of t.posisi) if (p[2] <= ts && (p[3] === null || ts <= p[3] + 60 * 60_000)) return 0;
  if (t.kol.some((k) => k[0] <= ts && k[0] > ts - 2 * 3600e3) || t.sinyal.some((s) => s[0] <= ts && s[0] > ts - 2 * 3600e3 && !s[1].startsWith("runner-watch"))) return 1;
  return 4;
}

/** Siapkan cache per menit satu token (metrik + konteks murni) — tidak bergantung ambang, dihitung sekali. */
export function siapkanToken(t: TokenDump, opsiMetrik: OpsiMetrik): TokenSiap {
  const deret = deretDari(t);
  const snapMcap = t.snap.filter((r) => (r[2] ?? 0) > 0 && (r[2] ?? 0) < 1e9).map((r) => ({ ts: r[0]!, mcap: r[2]! }));
  const mcapPada = (ts: number): number | null => { let best: { ts: number; mcap: number } | null = null; for (const r of snapMcap) if (Math.abs(r.ts - ts) <= 2 * 3600e3 && (!best || Math.abs(r.ts - ts) < Math.abs(best.ts - ts))) best = r; return best ? best.mcap : null; };
  const lahir = t.pair_created_at ?? t.first_seen_at;
  const titik = deretHarga(deret);
  // label 6 jam ke depan per titik harga: jendela maju dengan dua pointer (O(n·w), cukup untuk ≤ 1e5 titik)
  const maksMaju = new Array<number | null>(titik.length).fill(null), minMaju = new Array<number | null>(titik.length).fill(null);
  {
    let kanan = 0;
    let maks = -Infinity, min = Infinity; const buf: Array<{ ts: number; harga: number }> = [];
    for (let i = 0; i < titik.length; i++) {
      const batas = titik[i]!.ts + 6 * 3600e3;
      while (kanan < titik.length && titik[kanan]!.ts <= batas) { if (kanan > i) buf.push(titik[kanan]!); kanan++; }
      while (buf.length && buf[0]!.ts <= titik[i]!.ts) buf.shift();
      if (buf.length === 0) { maksMaju[i] = null; minMaju[i] = null; continue; }
      maks = -Infinity; min = Infinity;
      for (const b of buf) { if (b.harga > maks) maks = b.harga; if (b.harga < min) min = b.harga; }
      maksMaju[i] = maks / titik[i]!.harga; minMaju[i] = min / titik[i]!.harga;
    }
  }
  const idxTitikPada = new Map<number, number>();
  titik.forEach((p, i) => idxTitikPada.set(Math.floor(p.ts / 60_000), i));
  const menit: MenitSiap[] = []; const maks6j: Array<number | null> = [], min6j: Array<number | null> = [];
  let menitTerakhir = -1;
  for (const m of deret.mikro) {
    const key = Math.floor(m.ts / 60_000);
    if (key === menitTerakhir) continue;
    menitTerakhir = key;
    const ts = m.ts;
    const jendela: DeretToken = { mikro: irisan(deret.mikro, ts - 60 * 60_000, ts), snap: irisan(deret.snap, ts - 60 * 60_000, ts), holder: irisan(deret.holder, ts - 60 * 60_000, ts) };
    const metrik = hitungMetrik(jendela, ts, opsiMetrik);
    const bahan: BahanKonteks = {
      chain: t.chain, umurMenit: lahir ? (ts - lahir) / 60_000 : null, mcap: mcapPada(ts), status: t.status === "RUGGED" ? "RUGGED" : null,
      gmgn: t.gmgn, sec: t.sec, hist: [],
      sinyal2j: t.sinyal.filter((s) => s[0] <= ts && s[0] > ts - 2 * 3600e3).map((s) => ({ pada: s[0], sumber: s[1] })),
      kol2j: t.kol.filter((k) => k[0] <= ts && k[0] > ts - 2 * 3600e3).map((k) => ({ pada: k[0], handle: k[1], arah: k[2] })),
      walletQ: null, profil: null,
      caller: t.caller.filter((c) => c[1] <= ts).map((c) => ({ lari: c[2], hitRate: c[3] })),
      snapPanjang: irisan(deret.snap, ts - 24 * 3600e3, ts),
      liqMasukWatch: null,
    };
    const konteks = susunKonteks(bahan, jendela, metrik, ts);
    menit.push({ ts, harga: metrik.harga, metrik, konteks, tier: tierPada(t, ts) });
    const i = idxTitikPada.get(key);
    maks6j.push(i === undefined ? null : maksMaju[i]!); min6j.push(i === undefined ? null : minMaju[i]!);
  }
  return { d: t, deret, snapMcap, titikHarga: titik, menit, maks6j, min6j };
}

// ---------------------------------------------------------------------------------------------
// Replay dengan satu konfigurasi
// ---------------------------------------------------------------------------------------------
export interface KonfigReplay { param: ParamTransisi; akselD15: number; akselNaikBerturut: number; halusMenit: number; bobot: (chain: string) => BobotMasuk; baseline: (chain: string, ts: number) => BaselineChain | null; modal: number; cfgSim: KonfigSimulasi; opsiMetrik: OpsiMetrik }
export interface HasilToken {
  id: number; chain: string; symbol: string | null; nMenit: number; tertinggi: StatePra; skorMaks: number; adaRunner: boolean | null; adaX2: boolean | null;
  entry: { ts: number; harga: number; tier: number; runner6j: boolean | null; x2: boolean | null; min6j: number | null; pnl: number | null; glitch: boolean; alasan: string; menit: number; lintasan: string; skor: number } | null;
  lewat: number; tolak: number; setupPada: number | null; kandidatPada: number | null; lini: string[];
}

export function replayToken(t: TokenSiap, c: KonfigReplay, detail = false): HasilToken {
  const chain = t.d.chain; const bobot = c.bobot(chain);
  let keadaan: KeadaanPra = keadaanAwal(t.menit[0]?.ts ?? 0);
  let riwayat: TitikSkor[] = [];
  let liqMasukWatch: number | null = t.menit[0]?.metrik.liqKini ?? null;
  const out: HasilToken = { id: t.d.id, chain, symbol: t.d.symbol, nMenit: t.menit.length, tertinggi: "WATCH", skorMaks: 0, adaRunner: null, adaX2: null, entry: null, lewat: 0, tolak: 0, setupPada: null, kandidatPada: null, lini: [] };
  let adaLabel = false, adaRunner = false, adaX2 = false;
  let lewatTerakhir = -Infinity;
  for (let i = 0; i < t.menit.length; i++) {
    const m = t.menit[i]!;
    const r6 = t.maks6j[i]!;
    if (r6 !== null) { adaLabel = true; if (r6 >= 3) adaRunner = true; if (r6 >= 2) adaX2 = true; }
    if (liqMasukWatch === null && m.metrik.liqKini !== null) liqMasukWatch = m.metrik.liqKini;
    const hasil = hitungSkorMasuk(m.metrik, m.konteks, chain, bobot, c.baseline(chain, m.ts));
    riwayat = tambahRiwayat(riwayat, { ts: m.ts, skor: hasil.skor });
    const aksel: Akselerasi = hitungAkselerasi(riwayat, m.ts, { akselD15: c.akselD15, akselNaikBerturut: c.akselNaikBerturut, batasSetup: c.param.batas.setup, halusMenit: c.halusMenit });
    if (hasil.dataCukup) out.skorMaks = Math.max(out.skorMaks, aksel.skorHalus);
    const kt2 = konfirmasiTier2(m.metrik, m.konteks, hasil);
    const tr = transisiState(keadaan, { ts: m.ts, skor: aksel.skorHalus, aksel, hasil, harga: m.harga, tier: m.tier, konfirmasiTier2: kt2.n, liqKini: m.metrik.liqKini, liqMasukWatch }, c.param);
    keadaan = tr.keadaan;
    if (URUTAN_PRA.indexOf(keadaan.state) > URUTAN_PRA.indexOf(out.tertinggi)) out.tertinggi = keadaan.state;
    if (detail) out.lini.push(`${new Date(m.ts).toISOString().slice(11, 16)} ${m.harga?.toPrecision(4) ?? "?"} skor ${hasil.skor.toFixed(0).padStart(3)} halus ${aksel.skorHalus.toFixed(0).padStart(3)} d15 ${String(aksel.d15 ?? "?").padStart(5)} naik ${aksel.naikBerturut} ${keadaan.state.padEnd(8)} ${tr.arah ?? ""} ${hasil.komponen.liq.adaData ? "L" + Math.round(hasil.komponen.liq.nilai) : "L-"} ${hasil.komponen.flow.adaData ? "F" + Math.round(hasil.komponen.flow.nilai) : "F-"} ${hasil.komponen.holder.adaData ? "H" + Math.round(hasil.komponen.holder.nilai) : "H-"} ${hasil.komponen.vol.adaData ? "V" + Math.round(hasil.komponen.vol.nilai) : "V-"} ${hasil.komponen.struktur.adaData ? "S" + Math.round(hasil.komponen.struktur.nilai) : "S-"} ${hasil.komponen.memory.adaData ? "M" + Math.round(hasil.komponen.memory.nilai) : "M-"} ${hasil.hardFilter.lolos ? "" : "HF:" + hasil.hardFilter.alasan[0]} ${tr.alasan.slice(0, 2).join("; ")}`);
    if (tr.entryDitahan && m.ts - lewatTerakhir >= 15 * 60_000) { lewatTerakhir = m.ts; if (tr.entryDitahan.jenis === "lewat") out.lewat++; else out.tolak++; }
    if (tr.arah === "naik" && tr.ke === "SETUP" && out.setupPada === null) out.setupPada = m.ts;
    if (tr.arah === "naik" && tr.ke === "KANDIDAT" && out.kandidatPada === null) out.kandidatPada = m.ts;
    if (tr.arah === "naik" && tr.ke === "ENTRY" && out.entry === null && m.harga !== null) {
      const liq = m.metrik.liqKini;
      const beli = beliPaper(c.modal, m.harga, liq);
      const posisi: PosisiData = {
        id: t.d.id, token_id: t.d.id, chain, symbol: t.d.symbol, opened_at: m.ts, closed_at: null, capital_usd: c.modal, avg_entry_price: beli.fill, realized_pnl_usd: 0, close_reason: null, isi_pertama: m.ts,
        trades: [{ ts: m.ts, side: "BUY", price: beli.fill, qty: beli.qty, usd: c.modal, fee_usd: 0, reason: null }], mikro: [], snap: [], holder: [],
      };
      const deretSim: DeretToken = { mikro: irisan(t.deret.mikro, m.ts - c.cfgSim.lihatMundurMenit * 60_000, Infinity), snap: irisan(t.deret.snap, m.ts - c.cfgSim.lihatMundurMenit * 60_000, Infinity), holder: irisan(t.deret.holder, m.ts - 60 * 60_000, Infinity) };
      const sim = simulasi(posisi, deretSim, "F4R", c.cfgSim, c.opsiMetrik);
      out.entry = { ts: m.ts, harga: m.harga, tier: m.tier, runner6j: r6 === null ? null : r6 >= 3, x2: r6 === null ? null : r6 >= 2, min6j: t.min6j[i]!, pnl: sim ? sim.pnl : null, glitch: !!sim && sim.pnl > 20 * c.modal, alasan: sim ? sim.alasan + (sim.terbuka ? "" : `@${sim.menit}m`) : "tanpa deret sesudah entry", menit: sim?.menit ?? 0, lintasan: lintasanTeks(aksel), skor: aksel.skorHalus };
    }
    if (keadaan.state === "DROP") break;
  }
  out.adaRunner = adaLabel ? adaRunner : null; out.adaX2 = adaLabel ? adaX2 : null;
  return out;
}

export interface Rekap { glitch: number; n: number; nLabel: number; positif: number; entri: number; tp: number; fp: number; entriTanpaLabel: number; precision: number | null; recall: number | null; pnl: number; menang: number; maxDD: number; tanpaTop3: number; pnlMedian: number | null; lewat: number; tolak: number; setup: number; kandidat: number }
export function rekap(hasil: HasilToken[]): Rekap {
  const berlabel = hasil.filter((h) => h.adaRunner !== null);
  const positif = berlabel.filter((h) => h.adaRunner).length;
  const entri = hasil.filter((h) => h.entry);
  const urut = [...entri].sort((a, b) => a.entry!.ts - b.entry!.ts);
  // PnL > 20× modal = harga glitch umpan (mis. satu titik snapshot 1000×) → dikeluarkan dari total, dihitung terpisah
  const glitch = entri.filter((h) => h.entry!.glitch).length;
  const pnls = urut.filter((h) => !h.entry!.glitch).map((h) => h.entry!.pnl ?? 0);
  const tp = entri.filter((h) => h.entry!.runner6j === true).length;
  const fp = entri.filter((h) => h.entry!.runner6j === false).length;
  const tot = pnls.reduce((s, v) => s + v, 0);
  const sorted = [...pnls].sort((a, b) => a - b);
  return {
    glitch, n: hasil.length, nLabel: berlabel.length, positif, entri: entri.length, tp, fp, entriTanpaLabel: entri.length - tp - fp,
    precision: tp + fp > 0 ? tp / (tp + fp) : null, recall: positif > 0 ? tp / positif : null,
    pnl: tot, menang: pnls.filter((v) => v > 0).length, maxDD: maxDrawdown(pnls), tanpaTop3: [...pnls].sort((a, b) => b - a).slice(3).reduce((s, v) => s + v, 0),
    pnlMedian: sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null,
    lewat: hasil.reduce((s, h) => s + h.lewat, 0), tolak: hasil.reduce((s, h) => s + h.tolak, 0),
    setup: hasil.filter((h) => URUTAN_PRA.indexOf(h.tertinggi) >= 1).length, kandidat: hasil.filter((h) => URUTAN_PRA.indexOf(h.tertinggi) >= 2).length,
  };
}
const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
const pct = (v: number | null) => (v === null ? "  -  " : `${(v * 100).toFixed(0).padStart(3)}%`);
export function barisRekap(nama: string, r: Rekap): string {
  return `${nama.padEnd(26)} tok ${String(r.n).padStart(3)} lbl ${String(r.nLabel).padStart(3)} runner ${String(r.positif).padStart(3)} | SETUP ${String(r.setup).padStart(3)} KAND ${String(r.kandidat).padStart(3)} ENTRY ${String(r.entri).padStart(3)} (TP ${r.tp} FP ${r.fp} ? ${r.entriTanpaLabel}) prec ${pct(r.precision)} rec ${pct(r.recall)} | PnL ${usd(r.pnl).padStart(9)} menang ${r.menang}/${r.entri} maxDD ${usd(r.maxDD).padStart(8)} tanpaTop3 ${usd(r.tanpaTop3).padStart(9)} med ${r.pnlMedian === null ? "-" : usd(r.pnlMedian)} | lewat ${r.lewat} tolak ${r.tolak}${r.glitch ? ` GLITCH ${r.glitch}` : ""}`;
}

// ---------------------------------------------------------------------------------------------
// Program utama
// ---------------------------------------------------------------------------------------------
function utama(): void {
  const arg = process.argv.slice(2);
  const ambil = (k: string): string | null => { const i = arg.indexOf(k); return i >= 0 && i + 1 < arg.length ? arg[i + 1]! : null; };
  const jsonPath = ambil("--json");
  if (!jsonPath) throw new Error("beri --json <rw-dump.json>");
  const modal = Number(ambil("--modal") ?? 20);
  const chainPilih = ambil("--chain");
  const detailId = Number(ambil("--detail") ?? 0);
  const ablation = arg.includes("--ablation");
  const walk = arg.includes("--walk");
  const tanpaBaseline = arg.includes("--tanpaBaseline");
  const blokHariArg = ambil("--blokHari");
  const param: ParamTransisi = { ...PARAM_TRANSISI_DEFAULT, batas: { ...PARAM_TRANSISI_DEFAULT.batas } };
  let akselD15 = 12, akselNaikBerturut = 4;
  for (let i = 0; i < arg.length; i++) {
    if (arg[i] !== "--set") continue;
    const [k, v] = (arg[i + 1] ?? "").split("="); if (!k || v === undefined) continue;
    if (k in param.batas) (param.batas as unknown as Record<string, number>)[k] = Number(v);
    else if (k === "akselD15") akselD15 = Number(v); else if (k === "akselNaikBerturut") akselNaikBerturut = Number(v);
    else if (k === "antiKejarKali") param.antiKejarKali = Number(v);
  }
  const opsiMetrik: OpsiMetrik = { ...OPSI_METRIK_DEFAULT };
  const cfgSim: KonfigSimulasi = { lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, bufferSwingPct: 3, skorTahan: 65, keluarDistribusiHanyaSaatRugi: true, tp1Pct: 43, tp1Porsi: 0.4, timeStopMenit: 240, minNaikPct: 10, minMenitState: 4, kedalamanSwingPct: 8, minMenitData: 5, halusMenit: 3, batas: { ...BATAS_STATE_DEFAULT }, lihatMundurMenit: 20 };

  const t0 = Date.now();
  const dump = bacaDump(jsonPath).filter((t) => t.mikro.length >= 5 && (!chainPilih || t.chain === chainPilih));
  const siap = dump.map((t) => siapkanToken(t, opsiMetrik)).filter((t) => t.menit.length >= 5);
  const tsMin = Math.min(...siap.map((t) => t.menit[0]!.ts)), tsMaks = Math.max(...siap.map((t) => t.menit[t.menit.length - 1]!.ts));
  const totalMenit = siap.reduce((s, t) => s + t.menit.length, 0);
  console.log(`Backtest runner-watch — ${siap.length} token (${[...new Set(siap.map((t) => t.d.chain))].join("/")}), ${totalMenit} menit mikro, ${new Date(tsMin).toISOString().slice(0, 16)} … ${new Date(tsMaks).toISOString().slice(0, 16)} UTC; siap ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);
  console.log(`Ambang: ${JSON.stringify(param.batas)}, akselD15 ${akselD15}, naikBerturut ${akselNaikBerturut}, antiKejar ${param.antiKejarKali}×, modal $${modal}, exit = F4R (${JSON.stringify({ lantai: cfgSim.lantaiKerasPct, tp1: cfgSim.tp1Pct, timeStop: cfgSim.timeStopMenit })})`);

  // baseline rolling per hari (sampel ts < awal hari)
  const sampel: SampelBaseline[] = [];
  for (const t of siap) { const mcapPada = (ts: number): number | null => { let best: { ts: number; mcap: number } | null = null; for (const r of t.snapMcap) if (Math.abs(r.ts - ts) <= 2 * 3600e3 && (!best || Math.abs(r.ts - ts) < Math.abs(best.ts - ts))) best = r; return best ? best.mcap : null; }; sampel.push(...sampelDariDeret(t.d.chain, t.deret, mcapPada)); }
  const cacheBaseline = new Map<number, Record<string, BaselineChain>>();
  const baseline = (chain: string, ts: number): BaselineChain | null => {
    if (tanpaBaseline) return null;
    const hari = Math.floor(ts / 864e5);
    let b = cacheBaseline.get(hari);
    if (!b) { b = hitungBaseline(sampel, hari * 864e5); cacheBaseline.set(hari, b); }
    return b[chain] ?? null;
  };
  const nBaselineAkhir = hitungBaseline(sampel)[siap[0]?.d.chain ?? "robinhood"]?.semua?.volPctLiq15?.n ?? 0;
  console.log(`Baseline rolling: ${sampel.length} sampel (5 mnt) total; n akhir ${nBaselineAkhir} → persentil ${nBaselineAkhir >= 2000 ? "DIPAKAI (hari-hari akhir)" : "belum dipakai (< 2000, ambang tetap)"}`);

  const cfg: KonfigReplay = { param, akselD15, akselNaikBerturut, halusMenit: 3, bobot: bobotChain, baseline, modal, cfgSim, opsiMetrik };
  const hasil = siap.map((t) => replayToken(t, cfg, t.d.id === detailId));
  if (detailId) { const h = hasil.find((x) => x.id === detailId); if (h) { console.log(`--- Lini masa #${h.id} $${h.symbol ?? "?"}`); console.log(h.lini.join("\n")); } }

  console.log("");
  console.log(barisRekap("SEMUA", rekap(hasil)));
  for (const chain of [...new Set(hasil.map((h) => h.chain))]) console.log(barisRekap(`  chain ${chain}`, rekap(hasil.filter((h) => h.chain === chain))));
  for (const tier of [0, 1, 4]) { const sub = hasil.filter((h) => h.entry && h.entry.tier === tier); if (sub.length) console.log(barisRekap(`  tier taksiran ${tier} (entri)`, rekap(sub))); }
  console.log("");
  console.log("Entri (urut waktu):");
  for (const h of [...hasil].filter((h) => h.entry).sort((a, b) => a.entry!.ts - b.entry!.ts)) {
    const e = h.entry!;
    console.log(`  ${new Date(e.ts).toISOString().slice(5, 16)} $${String(h.symbol ?? "?").padEnd(10).slice(0, 10)} ${h.chain.slice(0, 3)} T${e.tier} skor ${e.skor.toFixed(0)} (${e.lintasan}) @ ${e.harga.toPrecision(4)} | runner6j ${e.runner6j === null ? "?" : e.runner6j ? "YA" : "tidak"} x2 ${e.x2 === null ? "?" : e.x2 ? "ya" : "-"} min6j ${e.min6j === null ? "?" : (e.min6j * 100 - 100).toFixed(0) + "%"} | PnL ${e.pnl === null ? "?" : usd(e.pnl)}${e.glitch ? " (GLITCH, dikeluarkan)" : ""} ${e.alasan}`);
  }
  // runner yang terlewat (positif tanpa ENTRY)
  const terlewat = hasil.filter((h) => h.adaRunner && !h.entry);
  console.log(`\nRunner6j tanpa ENTRY: ${terlewat.length} — state tertinggi: ${["WATCH", "SETUP", "KANDIDAT"].map((s) => `${s} ${terlewat.filter((h) => h.tertinggi === s).length}`).join(", ")}; contoh: ${terlewat.slice(0, 8).map((h) => `$${h.symbol ?? "?"} (${h.tertinggi}, skor maks ${h.skorMaks.toFixed(0)}, ${h.nMenit} mnt)`).join(", ")}`);
  const tanpaRunner = hasil.filter((h) => h.adaRunner === false);
  console.log(`Bukan runner (${tanpaRunner.length}): skor maks median ${median(tanpaRunner.map((h) => h.skorMaks)).toFixed(0)} vs runner (${hasil.filter((h) => h.adaRunner).length}): ${median(hasil.filter((h) => h.adaRunner).map((h) => h.skorMaks)).toFixed(0)}`);

  if (ablation) {
    console.log("\nABLATION (bobot satu komponen = 0, ambang sama):");
    console.log(barisRekap("  penuh", rekap(hasil)));
    for (const nama of ["liq", "flow", "walletQ", "holder", "vol", "struktur", "memory"] as NamaKomponenMasuk[]) {
      const bobot = (chain: string): BobotMasuk => ({ ...bobotChain(chain), [nama]: 0 });
      const hs = siap.map((t) => replayToken(t, { ...cfg, bobot }));
      console.log(barisRekap(`  tanpa ${nama}`, rekap(hs)));
    }
    console.log(barisRekap("  tanpa baseline", rekap(siap.map((t) => replayToken(t, { ...cfg, baseline: () => null })))));
  }

  if (walk) {
    const hariData = (tsMaks - tsMin) / 864e5;
    const blokHari = blokHariArg ? Number(blokHariArg) : hariData >= 14 ? 7 : 2;
    const blokDari = (ts: number) => Math.floor((ts - tsMin) / (blokHari * 864e5));
    const nBlok = blokDari(tsMaks) + 1;
    const grid: Array<{ entry: number; kandidat: number; akselD15: number }> = [];
    for (const entry of [65, 70, 75, 80]) for (const kandidat of [55, 60, 65]) for (const d of [8, 12]) grid.push({ entry, kandidat, akselD15: d });
    console.log(`\nWALK-FORWARD: blok ${blokHari} hari × ${nBlok} (data ${hariData.toFixed(1)} hari${hariData < 14 ? " — kurang dari 2 pekan, blok diperpendek" : ""}), grid ${grid.length} kombinasi (entry × kandidat × akselD15); pilih terbaik blok k menurut PnL tanpa 3 terbaik, uji di blok k+1`);
    const perBlok = (b: number) => siap.filter((t) => blokDari(t.menit[0]!.ts) === b);
    const jalankan = (toks: TokenSiap[], g: { entry: number; kandidat: number; akselD15: number }) => rekap(toks.map((t) => replayToken(t, { ...cfg, akselD15: g.akselD15, param: { ...param, batas: { ...param.batas, entry: g.entry, kandidat: g.kandidat, entryAksel: Math.max(param.batas.entryAksel, g.kandidat) } } })));
    let oos = 0, oosTanpaTop3 = 0, oosEntri = 0, oosTp = 0, oosFp = 0;
    for (let b = 0; b + 1 < nBlok; b++) {
      const latih = perBlok(b), uji = perBlok(b + 1);
      if (latih.length < 5 || uji.length < 5) { console.log(`  blok ${b}→${b + 1}: token latih ${latih.length}, uji ${uji.length} — terlalu sedikit, dilewati`); continue; }
      let terbaik: { g: (typeof grid)[number]; r: Rekap } | null = null;
      for (const g of grid) { const r = jalankan(latih, g); if (!terbaik || r.tanpaTop3 > terbaik.r.tanpaTop3 || (r.tanpaTop3 === terbaik.r.tanpaTop3 && (r.precision ?? 0) > (terbaik.r.precision ?? 0))) terbaik = { g, r }; }
      const rUji = jalankan(uji, terbaik!.g);
      const rDefault = jalankan(uji, { entry: param.batas.entry, kandidat: param.batas.kandidat, akselD15 });
      console.log(`  blok ${b} (latih ${latih.length} tok) → terbaik entry ${terbaik!.g.entry}/kandidat ${terbaik!.g.kandidat}/d15 ${terbaik!.g.akselD15}: ${usd(terbaik!.r.pnl)} tanpaTop3 ${usd(terbaik!.r.tanpaTop3)} prec ${pct(terbaik!.r.precision)} (${terbaik!.r.entri} entri)`);
      console.log(`    → blok ${b + 1} (uji ${uji.length} tok): ${usd(rUji.pnl)} tanpaTop3 ${usd(rUji.tanpaTop3)} prec ${pct(rUji.precision)} rec ${pct(rUji.recall)} (${rUji.entri} entri, maxDD ${usd(rUji.maxDD)}) | ambang bawaan di blok yang sama: ${usd(rDefault.pnl)} prec ${pct(rDefault.precision)} (${rDefault.entri} entri)`);
      oos += rUji.pnl; oosTanpaTop3 += rUji.tanpaTop3; oosEntri += rUji.entri; oosTp += rUji.tp; oosFp += rUji.fp;
    }
    console.log(`  OUT-OF-SAMPLE gabungan: PnL ${usd(oos)}, tanpa 3 terbaik/blok ${usd(oosTanpaTop3)}, ${oosEntri} entri, precision ${oosTp + oosFp ? Math.round((oosTp / (oosTp + oosFp)) * 100) + "%" : "-"}`);
  }

  console.log("\nCATATAN BIAS: semua token di dump sudah DIPILIH sinyal F (bermikro karena pernah ada posisi) — recall di atas adalah recall di antara token yang lolos saringan F, bukan pasar. Keamanan/holders_json = keadaan saat dump (sedikit look-ahead). walletQ/smart-lalu tanpa data histori (bobot dikeluarkan). Exit = F4R (SL −50%, TP1 +43%/40%, sisa ikut state). Deploy tetap pindai-saja ≥ 7 hari sebelum menyimpulkan.");
}
function median(a: number[]): number { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) utama();
