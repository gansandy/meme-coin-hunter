import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { deretHarga, hitungMetrik, muatDeretToken, type MetrikRunner } from "../runner/metrik.js";
import { hitungSkor, opsiMetrikDariConfig, type HasilSkor } from "../runner/skor.js";
import { hitungSkorMasuk, konfirmasiTier2, ringkasKomponenMasuk, type HasilSkorMasuk, type KonteksMasuk } from "../runner/skorMasuk.js";
import { muatKonteksMasuk } from "../runner/konteksMasuk.js";
import { muatBaseline } from "../runner/baseline.js";
import { hitungAkselerasi, keadaanAwal, lintasanTeks, median, PARAM_TRANSISI_DEFAULT, tambahRiwayat, TIMING_DEFAULT, transisiState, type Akselerasi, type KeadaanPra, type ParamTiming, type ParamTransisi, type StatePra, type TitikSkor } from "../runner/akselerasi.js";
import { catatSinyal } from "./sinyal.js";
import { thesisToken } from "./thesisKol.js";
import { segarkanTopTraderKeGmgnJson } from "./topTraderRingkas.js";
import { barisNarasiAlpha } from "./narasiAlpha.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// ============================================================================
// RUNNER WATCH — STATE MACHINE PRA-ENTRY (10 Sep 2026, rencana cari-runner §3; PDF Mage bab PRE-ENTRY & "cari
// perubahan regime"). Job "runner-watch" 60 dtk. DB SAJA, tanpa RPC/HTTP (kecuali bukaPosisiUji saat runnerWatch.aktif).
//
// Untuk tiap token di mikro_watch (diisi agen watchlist; di sini hanya DIBACA lewat SQL, ditulis kolom state_pra &
// skor_terakhir):  muatDeretToken 60 mnt → hitungMetrik → hitungSkorMasuk (Entry Score) + hitungSkor (Runner Score lama,
// disimpan berdampingan) → akselerasi (kv rw_riwayat_<id>) → transisiState WATCH→SETUP→KANDIDAT→ENTRY (histeresis,
// anti-kejar, DROP; kv rw_state_<id>) → tulis runner_state_token (hanya menitData ≥ 5), mikro_watch, runner_kandidat
// (baris per transisi naik & per keputusan ENTRY termasuk lewat/tolak) → kartu notifySinyal (state di runnerWatch.kartuState,
// throttle kv rw_kartu_<id>_<STATE> kartuThrottleJam) + catatSinyal("runner-watch:<STATE>") → varian R (paper) hanya bila
// runnerWatch.aktif: kunci kv uji_R_<token>, backoff kv rw_tunda_<token> 2 jam, exit = prosesExitF4R (posisi.ts kode "R").
// Mode: runnerWatch.pindai (default true: skor + kartu, tanpa posisi) · runnerWatch.aktif (buka posisi R; default false).
// R tidak membuka posisi Solana (belum ada kolektor mikro Solana). Tier 2 (pullback) butuh ≥3 dari 4 konfirmasi §4.
// 10 Sep 2026 sore: timing ENTRY (akselerasi.ts — dasar stabil, anti-kejar dari median 15 mnt pra-SETUP, rezim wajib), jalur
// EARLY (skorMasuk.ts — ambang +5), komponen tekanan. Parameter timing dibaca dari config bila ada kunci runnerWatch.timing /
// runnerWatch.earlyTambahAmbang (belum ditambahkan ke config.ts — agen lain memegangnya); tanpa kunci → default kode.
// ============================================================================

export const KODE_VARIAN_R = "R";

interface BarisWatch {
  token_id: number; chain: string; tier: number; sumber_json: string | null; prioritas: number; masuk_pada: number; state_pra: string; skor_terakhir: number | null;
}
interface KeadaanKv extends KeadaanPra { liqMasukWatch: number | null }

export interface HasilTokenWatch {
  token: TokenRow; tier: number; metrik: MetrikRunner; konteks: KonteksMasuk; hasil: HasilSkorMasuk; runner: HasilSkor; aksel: Akselerasi;
  keadaan: KeadaanPra; dari: StatePra; ke: StatePra; arah: "naik" | "turun" | "drop" | null; alasan: string[]; konfirmasiTier2: ReturnType<typeof konfirmasiTier2>;
}

export function paramTransisiDariConfig(): ParamTransisi {
  const r = getConfig().runnerWatch as ReturnType<typeof getConfig>["runnerWatch"] & { timing?: Partial<ParamTiming>; earlyTambahAmbang?: number; distribusi?: Partial<ParamTransisi["distribusi"]> };
  // kunci config yang DISARANKAN (belum ada di config.ts): runnerWatch.timing.{kompresiMenitMin,kompresiD15MaksPct,strukturJendelaMenit,antiKejarDasarKali,rezimWajib}, runnerWatch.earlyTambahAmbang
  const timing: ParamTiming = { ...TIMING_DEFAULT, ...(r.timing ?? {}) };
  return { batas: { ...r.batas }, antiKejarKali: r.antiKejarKali, turunWatchMenit: 15, turunSetupMenit: 10, dropTanpaSetupJam: 24, dropLiqPct: 50, tier2MinKonfirmasi: 3, timing, earlyTambahAmbang: r.earlyTambahAmbang ?? PARAM_TRANSISI_DEFAULT.earlyTambahAmbang, distribusi: { ...PARAM_TRANSISI_DEFAULT.distribusi, ...(r.distribusi ?? {}) } };
}

/** Hitung metrik/skor/akselerasi satu token (tanpa transisi, tanpa tulis DB kecuali ring gmgn_hist bila tulisHist). Dipakai job & dashboard. */
export function nilaiTokenWatch(token: TokenRow, tsKini: number, opsi: { liqMasukWatch?: number | null; tulisHist?: boolean; simpanRiwayat?: boolean } = {}): { metrik: MetrikRunner; konteks: KonteksMasuk; hasil: HasilSkorMasuk; runner: HasilSkor; aksel: Akselerasi; riwayat: TitikSkor[]; hargaMedian15: number | null } {
  const cfg = getConfig();
  const r = cfg.runnerWatch; const f = cfg.uji.f4r;
  const deret = muatDeretToken(token.id, tsKini - 60 * 60_000, tsKini);
  const metrik = hitungMetrik(deret, tsKini, opsiMetrikDariConfig());
  const hargaMedian15 = median(deretHarga(deret, tsKini, tsKini - 15 * 60_000).map((h) => h.harga)); // dasar anti-kejar (timing ENTRY)
  const konteks = muatKonteksMasuk(token, deret, metrik, tsKini, { liqMasukWatch: opsi.liqMasukWatch ?? null, tulisHist: opsi.tulisHist ?? false });
  const hasil = hitungSkorMasuk(metrik, konteks, token.chain, undefined, muatBaseline(token.chain));
  // Runner Score lama berdampingan: smart "masuk" = titik tertua ring gmgn_hist
  const tertua = konteks.smart.hist[0];
  const runner = hitungSkor(metrik, { hargaMasuk: null, smartKini: konteks.smart.kini, smartMasuk: tertua?.smart ?? konteks.smart.kini, kolKini: konteks.smart.kolKini, kolMasuk: tertua?.kol ?? konteks.smart.kolKini }, f.batasState, f.minMenitData);
  const kunci = `rw_riwayat_${token.id}`;
  const riwayat = tambahRiwayat(kvGetJson<TitikSkor[]>(kunci, []), { ts: tsKini, skor: hasil.skor });
  if (opsi.simpanRiwayat) kvSetJson(kunci, riwayat);
  const aksel = hitungAkselerasi(riwayat, tsKini, { akselD15: r.akselD15, akselNaikBerturut: r.akselNaikBerturut, batasSetup: r.batas.setup, halusMenit: f.halusMenit });
  return { metrik, konteks, hasil, runner, aksel, riwayat, hargaMedian15 };
}

/** Pembungkus untuk dashboard/Telegram: skor + state + lintasan satu token (DB saja, tidak mengubah state/riwayat). */
export function skorMasukToken(tokenId: number, tsKini = Date.now()): { token: TokenRow; hasil: HasilSkorMasuk; runner: HasilSkor; aksel: Akselerasi; metrik: MetrikRunner; konteks: KonteksMasuk; state: StatePra | null; keadaan: KeadaanPra | null; lintasan: string; menitData: number; watch: BarisWatch | null } | null {
  const token = getTokenById(tokenId);
  if (!token) return null;
  const watch = (getDb().prepare("SELECT token_id, chain, tier, sumber_json, prioritas, masuk_pada, state_pra, skor_terakhir FROM mikro_watch WHERE token_id = ?").get(tokenId) as BarisWatch | undefined) ?? null;
  const keadaan = kvGetJson<KeadaanKv | null>(`rw_state_${tokenId}`, null);
  const n = nilaiTokenWatch(token, tsKini, { liqMasukWatch: keadaan?.liqMasukWatch ?? null });
  return { token, ...n, state: keadaan?.state ?? (watch ? (watch.state_pra as StatePra) : null), keadaan, lintasan: lintasanTeks(n.aksel), menitData: n.metrik.menitData, watch };
}

function catatStateToken(h: HasilTokenWatch, ts: number): void {
  const m = h.metrik; const s = h.hasil;
  getDb().prepare(
    `INSERT INTO runner_state_token (token_id, chain, ts, harga, skor_masuk, skor_runner, state_pra, akselerasi_d5, akselerasi_d15, komponen_json, net5_usd, net15_usd, d15_pct, liq_tren_pct, swing_low, higher_low, reclaim, breakdown, menit_data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(h.token.id, h.token.chain, ts, m.harga, h.aksel.skorHalus, h.runner.dataCukup ? h.runner.skor : null, h.keadaan.state, h.aksel.d5, h.aksel.d15,
    JSON.stringify({ skorSaat: s.skor, komponen: Object.fromEntries(Object.entries(s.komponen).map(([k, v]) => [k, { n: Math.round(v.nilai * 10) / 10, maks: v.maks, ada: v.adaData, ket: v.catatan }])), hardFilter: s.hardFilter, tanda: s.tanda, baseline: s.baselineDipakai, runnerState: h.runner.state, tier2: h.konfirmasiTier2, catatan: s.catatan }),
    m.j5.netFlow, m.j15.netFlow, m.j15.dHargaPct, m.trenLiq15Pct, m.struktur.swingLowTerakhir?.harga ?? null, m.struktur.higherLowTerakhir, m.struktur.reclaim ? 1 : 0, m.struktur.breakdown ? 1 : 0, m.menitData);
}

function catatKandidat(h: HasilTokenWatch, ts: number, stateKe: StatePra, status: string, alasan: unknown, sumberJson: string | null): number {
  const t = h.token; const m = h.metrik;
  const info = getDb().prepare(
    `INSERT INTO runner_kandidat (token_id, chain, symbol, dinilai_pada, state_dari, state_ke, skor, skor_15m_lalu, akselerasi, harga, mcap, liq, holder, komponen_json, alasan_json, tier, sumber_json, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(t.id, t.chain, t.symbol, ts, h.dari, stateKe, h.aksel.skorHalus, h.aksel.lintasan[0], h.aksel.d15, m.harga, t.mcap_usd, m.liqKini ?? t.liquidity_usd, m.holdersKini ?? t.holder_count,
    JSON.stringify(Object.fromEntries(Object.entries(h.hasil.komponen).map(([k, v]) => [k, { n: Math.round(v.nilai * 10) / 10, maks: v.maks, ada: v.adaData }]))),
    JSON.stringify(alasan), h.tier, sumberJson, status);
  return Number(info.lastInsertRowid);
}

const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(0)}`;

/** Isi kartu sinyal (rencana §3). */
export function susunKartu(h: HasilTokenWatch, sumberJson: string | null): string {
  const t = h.token; const m = h.metrik; const k = h.konteks; const s = h.hasil; const st = m.struktur;
  let sumber = "";
  try { const j = JSON.parse(sumberJson ?? "null"); sumber = Array.isArray(j) ? j.map((x) => (typeof x === "string" ? x : (x as { s?: string; sumber?: string }).s ?? (x as { sumber?: string }).sumber ?? "?")).slice(0, 4).join(", ") : typeof j === "object" && j ? Object.keys(j).slice(0, 4).join(", ") : ""; } catch { /* abaikan */ }
  const thesis = (() => { try { return thesisToken(t.address, t.chain); } catch { return null; } })();
  const ikon = h.keadaan.state === "ENTRY" ? "🚀" : h.keadaan.state === "KANDIDAT" ? "🎯" : "👀";
  const baris = [
    `${ikon} Runner watch ${h.keadaan.state} — $${t.symbol ?? "?"} (${t.chain.toUpperCase()}) tier ${h.tier}${s.jalur === "EARLY" ? " · EARLY" : ""}${sumber ? ` · ${sumber}` : ""}`,
    `CA: ${t.address}`,
    `Skor 15m: ${lintasanTeks(h.aksel)} (d15 ${h.aksel.d15 === null ? "?" : (h.aksel.d15 >= 0 ? "+" : "") + h.aksel.d15}, naik ${h.aksel.naikBerturut}×${h.aksel.rezimBerubah ? ", REZIM BERUBAH" : ""}) · Runner Score ${h.runner.dataCukup ? `${h.runner.skor.toFixed(0)} ${h.runner.state}` : "–"}`,
    ringkasKomponenMasuk(s),
    `Harga ${m.harga?.toPrecision(4) ?? "?"} · MCAP $${Math.round(t.mcap_usd ?? 0).toLocaleString("en")} · Liq $${Math.round(m.liqKini ?? t.liquidity_usd ?? 0).toLocaleString("en")} (15m ${m.trenLiq15Pct === null ? "?" : (m.trenLiq15Pct >= 0 ? "+" : "") + m.trenLiq15Pct.toFixed(0) + "%"}) · holder ${m.holdersKini ?? t.holder_count ?? "?"}`,
    `Net 5m ${usd(m.j5.netFlow)} · 15m ${usd(m.j15.netFlow)} · absorpsi ${m.j15.rasioAbsorpsi === null ? "– (tanpa net sell)" : m.j15.rasioAbsorpsi.toFixed(2) + "× mekanis"} · vol 15m ${m.j15.volPctLiq === null ? "?" : m.j15.volPctLiq.toFixed(0) + "% liq"}${s.komponen.tekanan.adaData && s.komponen.tekanan.nilai > 0 ? ` · ${s.komponen.tekanan.catatan}` : s.tanda.hiddenPressure ? " · HIDDEN PRESSURE" : ""}`,
    `Struktur: ${st.swingLowTerakhir ? `swing low ${st.swingLowTerakhir.harga.toPrecision(3)}` : "belum ada swing low"}${st.higherLow ? " · HL" : ""}${st.reclaim ? " · RECLAIM" : ""}${st.breakdown ? " · BREAKDOWN" : ""}${s.tanda.flat ? " · flat" : ""} · drawdown ATH ${k.ath.drawdownAthPct === null ? "?" : "−" + k.ath.drawdownAthPct.toFixed(0) + "%"} (6j ${k.ath.drawdown6jPct === null ? "?" : "−" + k.ath.drawdown6jPct.toFixed(0) + "%"}) · dasar ${h.keadaan.hargaDasar?.toPrecision(3) ?? "?"} (kompresi ${Math.round(h.keadaan.menitKompresi ?? 0)} mnt)`,
    `Smart ${k.smart.lalu1j ?? "?"}→${k.smart.kini ?? "?"} · KOL ${k.smart.kolLalu1j ?? "?"}→${k.smart.kolKini ?? "?"} · walletQ ${k.walletQ.skor === null ? "–" : k.walletQ.skor.toFixed(0)} · sinyal 2j ${k.sinyal2j.nSumber} sumber${k.sinyal2j.nCallerBeli ? `, ${k.sinyal2j.nCallerBeli} caller beli` : ""}`,
    `Keamanan: top-10 ${k.keamanan.top10Pct?.toFixed(0) ?? "?"}% · bundler ${k.keamanan.bundlerPct?.toFixed(0) ?? "?"}% · dev ${k.keamanan.devPct?.toFixed(1) ?? "?"}% · pajak ${k.keamanan.pajakJualPct ?? "?"}%${s.hardFilter.lolos ? "" : ` · HARD FILTER: ${s.hardFilter.alasan.join("; ")}`}`,
  ];
  if (h.tier === 2) baris.push(`Konfirmasi pullback ${h.konfirmasiTier2.n}/4: ${h.konfirmasiTier2.lolos.join(", ") || "-"}`);
  if (s.jalur === "EARLY") baris.push(`EARLY (umur ${k.umurMenit?.toFixed(0) ?? "?"} mnt): ${k.early.alasan.join(", ")} — ambang +5, bobot Solana PDF, bundler ≤25/sniper ≤20/top10 ≤40`);
  if (thesis && thesis.jumlahCaller > 0) baris.push(`Thesis: ${thesis.ringkasan.slice(0, 200)}`);
  { const na = (() => { try { return barisNarasiAlpha(t.address, 24); } catch { return null; } })(); if (na) baris.push(na); } // apa kata grup alpha 24 jam
  baris.push(`Alasan: ${h.alasan.slice(0, 4).join("; ")}`);
  baris.push(`https://gmgn.ai/${gmgnPath(t.chain)}/token/${REF_GMGN}_${t.address}`);
  return baris.join("\n");
}

function posisiRTerbuka(): number {
  return listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_VARIAN_R).length;
}

/** Entry paper varian R (hanya bila runnerWatch.aktif). Exit = state machine F4R (posisi.ts kode "R"). */
async function masukVarianR(h: HasilTokenWatch, barisId: number): Promise<{ masuk: boolean; alasan: string }> {
  const cfg = getConfig();
  const r = cfg.runnerWatch; const f = cfg.uji.f4r;
  if (!r.aktif) return { masuk: false, alasan: "runnerWatch.aktif = false (mode pindai)" };
  if (!cfg.uji.aktif) return { masuk: false, alasan: "uji.aktif = false" };
  const token = getTokenById(h.token.id);
  if (!token || (token.price_usd ?? 0) <= 0) return { masuk: false, alasan: "harga token kosong" };
  if (token.chain === "solana") return { masuk: false, alasan: "R tidak membuka posisi Solana (belum ada kolektor mikro Solana)" };
  const maks = Math.min(r.maksPosisi, cfg.uji.maksPerVarian);
  const terbuka = posisiRTerbuka();
  if (terbuka >= maks) return { masuk: false, alasan: `${terbuka} posisi R terbuka (maks ${maks})` };
  const kunci = `uji_${KODE_VARIAN_R}_${token.id}`;
  if (kvGet(kunci) !== null) return { masuk: false, alasan: "token ini sudah pernah dicoba R (kunci uji_R)" };
  const tunda = Number(kvGet(`rw_tunda_${token.id}`) ?? 0);
  if (tunda > Date.now()) return { masuk: false, alasan: `backoff sampai ${new Date(tunda).toISOString()}` };
  kvSet(kunci, String(Date.now()));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const swingLow = h.metrik.struktur.swingLowTerakhir?.harga ?? null;
  const slStruktural = swingLow !== null ? swingLow * (1 - f.bufferSwingPct / 100) : null;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_R", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: f.lantaiKerasPct,
    slStrukturalPrice: slStruktural,
    tps: [{ naikPct: f.tp1Pct, jualPorsi: f.tp1Porsi }],
    trailingPct: null,
    expiresAtMs: Date.now() + 3600e3,
    hargaSaatRencana: token.price_usd ?? 0,
    catatan: [`Uji varian R (runner pra-entry): skor ${h.aksel.skorHalus.toFixed(0)} (${lintasanTeks(h.aksel)}), ${h.alasan.slice(0, 2).join("; ")}. SL lantai −${f.lantaiKerasPct}%${slStruktural !== null ? ` / struktural ${slStruktural.toPrecision(4)}` : ""}, TP1 +${f.tp1Pct}% jual ${Math.round(f.tp1Porsi * 100)}%, sisa mengikuti state runner (exit F4R), time stop ${f.timeStopMenit} mnt.`],
  };
  const pos = await bukaPosisiUji(token, plan, KODE_VARIAN_R);
  if (!pos) {
    kvDel(kunci);
    kvSet(`rw_tunda_${token.id}`, String(Date.now() + 2 * 3600e3));
    return { masuk: false, alasan: "bukaPosisiUji menolak (harga tidak segar / pajak / penjaga) — backoff 2 jam" };
  }
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_VARIAN_R, timeStopMenit: f.timeStopMenit, minNaikPct: f.minNaikPct, trailingSetelahTp: 99 }));
  getDb().prepare("UPDATE runner_kandidat SET status = 'masuk', position_id = ? WHERE id = ?").run(pos.id, barisId);
  const hargaMasuk = pos.avg_entry_price ?? token.price_usd ?? 0;
  notify(`🚀 Varian R (paper) $${token.symbol ?? "?"} (${token.chain}) #${pos.id} $${modal} @ ${hargaMasuk.toPrecision(4)} — Entry Score ${h.aksel.skorHalus.toFixed(0)} (${lintasanTeks(h.aksel)}). SL −${f.lantaiKerasPct}%${slStruktural !== null ? ` / swing low ${slStruktural.toPrecision(4)}` : ""}, TP1 +${f.tp1Pct}%/${Math.round(f.tp1Porsi * 100)}%, sisa ikut state runner.`);
  return { masuk: true, alasan: `posisi #${pos.id}` };
}

export interface RingkasTickRW { dinilai: number; tanpaData: number; naik: number; turun: number; drop: number; kartu: number; entry: number; masuk: number; teratas: Array<{ symbol: string | null; chain: string; skor: number; state: StatePra }> }

let sibuk = false;
/** Job "runner-watch" (60 dtk). */
export async function runnerWatchTick(): Promise<RingkasTickRW> {
  const cfg = getConfig();
  const r = cfg.runnerWatch;
  const ringkas: RingkasTickRW = { dinilai: 0, tanpaData: 0, naik: 0, turun: 0, drop: 0, kartu: 0, entry: 0, masuk: 0, teratas: [] };
  if ((!r.pindai && !r.aktif) || sibuk) return ringkas;
  sibuk = true;
  try {
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mikro_watch'").get()) return ringkas;
    if (r.chains.length === 0) return ringkas;
    const tanda = r.chains.map(() => "?").join(",");
    const rows = db.prepare(`SELECT token_id, chain, tier, sumber_json, prioritas, masuk_pada, state_pra, skor_terakhir FROM mikro_watch WHERE keluar_pada IS NULL AND chain IN (${tanda}) ORDER BY prioritas DESC`).all(...r.chains) as BarisWatch[];
    const p = paramTransisiDariConfig();
    const now = Date.now();
    const upWatch = db.prepare("UPDATE mikro_watch SET state_pra = ?, skor_terakhir = ?, diperbarui_pada = ? WHERE token_id = ?");
    const upDrop = db.prepare("UPDATE mikro_watch SET state_pra = 'DROP', skor_terakhir = ?, diperbarui_pada = ?, keluar_pada = ?, alasan_keluar = ? WHERE token_id = ? AND keluar_pada IS NULL");
    const skorSemua: Array<{ symbol: string | null; chain: string; skor: number; state: StatePra }> = [];
    for (const w of rows) {
      const token = getTokenById(w.token_id);
      if (!token) continue;
      try {
        const kunciState = `rw_state_${token.id}`;
        let keadaan = kvGetJson<KeadaanKv | null>(kunciState, null);
        // liq saat masuk watch diambil dari pembacaan MIKRO pertama (bukan tokens.liquidity_usd yang bisa basi/glitch umpan),
        // supaya aturan DROP "liq < 50% saat masuk" tidak menendang token pada tick pertama
        if (!keadaan) keadaan = { ...keadaanAwal(w.masuk_pada, (w.state_pra as StatePra) || "WATCH"), liqMasukWatch: null };
        const n = nilaiTokenWatch(token, now, { liqMasukWatch: keadaan.liqMasukWatch, tulisHist: true, simpanRiwayat: true });
        if (keadaan.liqMasukWatch === null && n.metrik.liqKini !== null) keadaan.liqMasukWatch = n.metrik.liqKini;
        ringkas.dinilai++;
        if (n.metrik.menitData === 0 && n.metrik.harga === null) { ringkas.tanpaData++; }
        // SCAM TRANSFER-IN (user 10 Sep 2026): begitu gmgn_json memuat ringkasan top trader yang memenuhi aturan, token langsung
        // DROP dari watchlist (bukan sekadar gagal ENTRY) dan dikunci 7 hari — supaya tidak tampil lagi di "Call berpotensi".
        const scamHf = n.hasil.hardFilter.alasan.find((a) => a.startsWith("SCAM transfer-in"));
        if (scamHf) {
          ringkas.drop++;
          upDrop.run(n.aksel.skorHalus, now, now, scamHf.slice(0, 200), token.id);
          kvDel(kunciState); kvDel(`rw_riwayat_${token.id}`); kvDel(`rw_wq_${token.id}`);
          kvSet(`watch_kunci_${token.id}`, String(now + 7 * 86_400_000));
          logger.warn(`runner-watch DROP $${token.symbol ?? "?"} (${token.chain}): ${scamHf}`);
          continue;
        }
        const kt2 = konfirmasiTier2(n.metrik, n.konteks, n.hasil);
        const tr = transisiState(keadaan, { ts: now, skor: n.aksel.skorHalus, aksel: n.aksel, hasil: n.hasil, harga: n.metrik.harga, tier: w.tier, konfirmasiTier2: kt2.n, liqKini: n.metrik.liqKini, liqMasukWatch: keadaan.liqMasukWatch, hargaMedian15: n.hargaMedian15 }, p);
        const h: HasilTokenWatch = { token, tier: w.tier, metrik: n.metrik, konteks: n.konteks, hasil: n.hasil, runner: n.runner, aksel: n.aksel, keadaan: tr.keadaan, dari: tr.dari, ke: tr.ke, arah: tr.arah, alasan: tr.alasan, konfirmasiTier2: kt2 };
        kvSetJson(kunciState, { ...tr.keadaan, liqMasukWatch: keadaan.liqMasukWatch });
        if (n.metrik.menitData >= 5) catatStateToken(h, now);
        skorSemua.push({ symbol: token.symbol, chain: token.chain, skor: n.aksel.skorHalus, state: tr.keadaan.state });
        if (tr.arah === "drop") {
          ringkas.drop++;
          upDrop.run(n.aksel.skorHalus, now, now, tr.alasan.join("; ").slice(0, 200), token.id);
          kvDel(kunciState); kvDel(`rw_riwayat_${token.id}`); kvDel(`rw_wq_${token.id}`);
          logger.info(`runner-watch DROP $${token.symbol ?? "?"} (${token.chain}): ${tr.alasan.join("; ")}`);
          continue;
        }
        upWatch.run(tr.keadaan.state, n.aksel.skorHalus, now, token.id);
        if (tr.arah === "turun") { ringkas.turun++; logger.info(`runner-watch $${token.symbol ?? "?"} ${tr.dari} → ${tr.ke} (skor ${n.aksel.skorHalus.toFixed(0)}): ${tr.alasan.join("; ")}`); }
        // keputusan ENTRY yang ditahan (anti-kejar / hard filter) → baris lewat/tolak, maks 1×/15 mnt per token
        if (tr.entryDitahan) {
          const kunciLewat = `rw_lewat_${token.id}`;
          if (now - Number(kvGet(kunciLewat) ?? 0) >= 15 * 60_000) {
            kvSet(kunciLewat, String(now));
            catatKandidat(h, now, "ENTRY", tr.entryDitahan.jenis, { alasan: tr.entryDitahan.alasan, syarat: tr.alasan, hardFilter: n.hasil.hardFilter.alasan }, w.sumber_json);
            logger.info(`runner-watch $${token.symbol ?? "?"} ENTRY ${tr.entryDitahan.jenis}: ${tr.entryDitahan.alasan}`);
          }
        }
        if (tr.arah !== "naik") continue;
        ringkas.naik++;
        // SCAM TRANSFER-IN (user 10 Sep 2026, kasus $Elon): saat naik ke KANDIDAT/ENTRY tarik top trader GMGN sekali (≤1×/6 jam)
        // → gmgn_json; bila mayoritas didebu & KOL hanya dikirimi → tidak ada kartu, tidak ada posisi R, hard filter tick berikutnya menjatuhkannya.
        let scamTxIn: string | null = null;
        if (tr.ke === "KANDIDAT" || tr.ke === "ENTRY") {
          try { const s = await segarkanTopTraderKeGmgnJson(token, now); scamTxIn = s.scam; } catch (err) { logger.warn({ err: String(err) }, "segarkan top trader gagal"); }
          if (scamTxIn) {
            catatKandidat(h, now, tr.ke, "tolak", { alasan: [scamTxIn], syarat: tr.alasan, hardFilter: n.hasil.hardFilter.alasan }, w.sumber_json);
            logger.warn(`runner-watch $${token.symbol ?? "?"} (${token.chain}) ${tr.dari} → ${tr.ke} DITOLAK: ${scamTxIn}`);
            notify(`🚫 runner-watch $${token.symbol ?? "?"} (${token.chain}) ${tr.ke} ditolak — ${scamTxIn}\nCA: ${token.address}`);
            continue;
          }
        }
        const barisId = catatKandidat(h, now, tr.ke, "kandidat", { alasan: tr.alasan, hardFilter: n.hasil.hardFilter.alasan, tier2: kt2, catatan: n.hasil.catatan }, w.sumber_json);
        logger.info(`runner-watch $${token.symbol ?? "?"} (${token.chain}) ${tr.dari} → ${tr.ke} skor ${n.aksel.skorHalus.toFixed(0)} (${lintasanTeks(n.aksel)}): ${tr.alasan.slice(0, 3).join("; ")}`);
        catatSinyal({ tokenId: token.id, sumber: `runner-watch:${tr.ke}`, kekuatan: n.aksel.skorHalus, detail: `${lintasanTeks(n.aksel)} · ${ringkasKomponenMasuk(n.hasil)} · ${tr.alasan.slice(0, 2).join("; ")}` });
        if (r.kartuState.includes(tr.ke)) {
          const kunciKartu = `rw_kartu_${token.id}_${tr.ke}`;
          if (now - Number(kvGet(kunciKartu) ?? 0) >= r.kartuThrottleJam * 3600e3) {
            kvSet(kunciKartu, String(now));
            notifySinyal(susunKartu(h, w.sumber_json));
            ringkas.kartu++;
          }
        }
        if (tr.ke === "ENTRY") {
          ringkas.entry++;
          let keputusan: { masuk: boolean; alasan: string };
          try { keputusan = await masukVarianR(h, barisId); } catch (err) { keputusan = { masuk: false, alasan: `gagal membuka: ${String(err)}` }; }
          if (keputusan.masuk) ringkas.masuk++;
          else db.prepare("UPDATE runner_kandidat SET status = 'lewat', alasan_json = ? WHERE id = ?").run(JSON.stringify({ alasan: tr.alasan, lewat: keputusan.alasan }), barisId);
          logger.info(`runner-watch ENTRY $${token.symbol ?? "?"}: ${keputusan.masuk ? "MASUK " : "lewat — "}${keputusan.alasan}`);
        }
      } catch (err) {
        logger.warn({ err: String(err), tokenId: w.token_id }, "runner-watch gagal menilai token");
      }
    }
    skorSemua.sort((a, b) => b.skor - a.skor);
    ringkas.teratas = skorSemua.slice(0, 5);
    if (ringkas.dinilai > 0) {
      logger.info(`runner-watch: ${ringkas.dinilai} token dinilai (${ringkas.tanpaData} tanpa data), naik ${ringkas.naik}, turun ${ringkas.turun}, drop ${ringkas.drop}, kartu ${ringkas.kartu}, entry ${ringkas.entry}, masuk R ${ringkas.masuk}; teratas: ${ringkas.teratas.map((t) => `$${t.symbol ?? "?"} ${t.skor.toFixed(0)} ${t.state}`).join(", ")}`);
    }
    return ringkas;
  } finally {
    sibuk = false;
  }
}
