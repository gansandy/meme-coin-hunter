// WATCHLIST MIKRO PRA-ENTRY (10 Sep 2026, rencana cari-runner §1 & §4) — daftar token TANPA posisi yang layak
// dikumpulkan mikrostrukturnya per menit oleh belajar/mikroPosisi.ts (getLogs multi-alamat) dan disnapshot per
// menit oleh mesin/pengamatan.ts refreshPanasTick (kv runner_<id>). Seluruh penyusunan DB SAJA: tanpa RPC, tanpa HTTP.
//
// Tier (semakin kecil semakin kuat):
//   T0 posisi terbuka (+ lanjutMenitSetelahTutup sesudah tutup) — selalu masuk, tidak dihitung kuota
//   T1 sinyal ≤ 2 jam: kol_alert arah beli, kol_fomo_events buy, rh_tape/wb_tape ≥ 2 handle berbeda, caller_ca,
//      kv call_smart_<id>, tabel sinyal (bukan sumber runner-watch sendiri), kv mikro_watch_<chain>_<ca> (dashboard)
//   T2 runner lama pullback (§4): ATH ≥ rasioAthMin × mcap kini, mcap kini ≥ 5 % ATH, ATH ≥ 2 jam lalu, umur pool
//      umurMinJam–umurMaksHari, liq kini ≥ liqBertahanPct % maks 48 jam, holder ≥ holderBertahanPct % puncak, vol1h > 0
//   T3 pemicu snapshot 45 mnt (cermin hitungPemicu keputusan/kandidat.ts — fungsi itu tidak diekspor & menulis kv,
//      jadi ditiru di sini TANPA menulis kv): volume/likuiditas/holder naik, smart money bertambah
//   T4 prasaring umum: liq ≥ lantai chain, vol1h > 0, umur 30 mnt–14 hari, baris token segar ≤ 30 mnt, bukan RUGGED,
//      pajak ≤ 2 % (security_json / gmgn_json bila ada)
//   T1 TAMBAHAN 10 Sep 2026 sore (permintaan user): (i) THESIS & GRUP ALPHA lewat belajar/thesisKol.sumberThesisTerbaru
//      (conviction / thesis baru-diperbarui / konfluensi alpha / narasi berulang) dengan BONUS prioritas = skor sumber ÷ 5
//      (conviction +20 … narasi +10) → di atas alert beli biasa; sumber "conviction" | "thesis" | "alpha" | "narasi";
//      (ii) narasi_pesan jenis call/thesis ≤ 2 jam yang punya CA → sumber "narasi:<tema>" (+6);
//      (iii) EARLY: token umur 5–30 mnt dengan ≥ 1 pembeli berkualitas (wallet_profil A/B, fomo_wallet resmi, rh_tape handle,
//      fomo_wallet_tx, kol_alert trader inti) atau CA di sumber thesis → sumber "early" (+8). Skor/hard filter jalur EARLY
//      ada di runner/skorMasuk.ts; watchlist hanya memasukkan token itu ke tier 1 (prasaring umum T4 tetap umur ≥ 30 mnt).
// prioritas = bobot tier + ln(1 + vol1h) + bonus sumber berbeda + bonus smartDegenCount + bonus thesis/early (+3 bila sudah anggota: anti-churn).
// Kuota runnerWatch.maksPerChain per chain di runnerWatch.chains: T0 selalu; T1–T2 diisi dulu (≥ 40 % kuota bila ada),
// sisanya T3–T4. Keluar: RUGGED, liq < 50 % liq saat masuk, 24 jam tanpa state_pra ≥ SETUP (state ditulis
// belajar/runnerWatch.ts, di sini hanya dibaca), atau terdesak kuota; kunci masuk ulang 6 jam (kv watch_kunci_<id>).
// Fungsi susunWatchlist*/prasaringPullback MURNI terhadap `db` yang diberikan → alat/uji-watchlist.ts memakainya
// persis sama terhadap dump DB server (readonly) tanpa memuat config.
import type Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { DATA_DIR, getConfig, screenerFor } from "../config.js";
import { getDb, kvDel, kvSet } from "../db/database.js";
import { pct } from "../keputusan/konteks.js";
import { logger } from "../util/logger.js";
import { sumberThesisTerbaru } from "../belajar/thesisKol.js";
import { HARD_FILTER, HARD_FILTER_EARLY } from "./skorMasuk.js";

export type Tier = 0 | 1 | 2 | 3 | 4;
export const STATE_TINGGI = new Set(["SETUP", "KANDIDAT", "ENTRY"]);
/** Pembacaan mcap ≥ ini dianggap glitch umpan (kebiasaan repos.ts / mclaren.ts). */
const MCAP_GLITCH = 1e9;
const BOBOT_TIER: Record<Tier, number> = { 0: 1000, 1: 60, 2: 50, 3: 30, 4: 0 };
/** Bonus skor kv runner_<id> per tier (refreshPanasTick menuntut skor ≥ 40). */
const BONUS_TIER: Record<Tier, number> = { 0: 20, 1: 15, 2: 12, 3: 8, 4: 5 };
const KUNCI_ULANG_MS = 6 * 3600e3;
const EVM = /^0x[0-9a-fA-F]{40}$/;

export interface ParamWatchlist {
  chains: string[]; // runnerWatch.chains — T1–T4 dikumpulkan di sini
  chainsMikro: string[]; // mikro.chains — T0 (posisi) ikut ditulis ke mikro_watch untuk chain ini
  maksPerChain: number;
  lanjutMenitSetelahTutup: number;
  lantaiLiq: Record<string, number>; // per chain (screener likuiditasMinUsd efektif)
  pullback: { rasioAthMin: number; umurMinJam: number; umurMaksHari: number; liqBertahanPct: number; holderBertahanPct: number };
  pajakMaksPct: number;
  umurMinMenit: number;
  umurMaksHari: number;
  jendelaSinyalJam: number;
  segarMenit: number;
}
export const PARAM_BAWAAN: ParamWatchlist = {
  chains: ["robinhood"], chainsMikro: ["robinhood", "bsc"], maksPerChain: 60, lanjutMenitSetelahTutup: 60,
  lantaiLiq: {}, pullback: { rasioAthMin: 3, umurMinJam: 6, umurMaksHari: 30, liqBertahanPct: 50, holderBertahanPct: 70 },
  pajakMaksPct: 2, umurMinMenit: 30, umurMaksHari: 14, jendelaSinyalJam: 2, segarMenit: 30,
};
export function paramDariConfig(): ParamWatchlist {
  const cfg = getConfig();
  const lantaiLiq: Record<string, number> = {};
  for (const c of new Set([...cfg.runnerWatch.chains, ...cfg.mikro.chains])) lantaiLiq[c] = screenerFor(c).likuiditasMinUsd;
  return {
    ...PARAM_BAWAAN,
    chains: cfg.runnerWatch.chains, chainsMikro: cfg.mikro.chains, maksPerChain: cfg.runnerWatch.maksPerChain,
    lanjutMenitSetelahTutup: cfg.mikro.lanjutMenitSetelahTutup, lantaiLiq, pullback: cfg.runnerWatch.pullback,
  };
}

export interface EntriWatch {
  tokenId: number; chain: string; symbol: string | null; address: string;
  tier: Tier; sumber: string[]; alasan: string[]; prioritas: number;
  vol1h: number | null; liq: number | null; liqMasuk: number | null; smart: number | null; anggota: boolean;
  /** Bonus prioritas sumber thesis/alpha/narasi/early (maks antar sumber). */
  bonus: number;
}
/** Bonus prioritas per sumber thesis (skor sumberThesisTerbaru ÷ 5), narasi tunggal, early. */
export const BONUS_SUMBER = { narasiTunggal: 6, early: 8, pembagiThesis: 5 };
export interface KeluarWatch { tokenId: number; chain: string; symbol: string | null; alasan: string; tier: number }
export interface HasilSusun { masuk: EntriWatch[]; keluar: KeluarWatch[]; kandidat: number }

interface TokenW {
  id: number; chain: string; address: string; symbol: string | null; status: string; pair_address: string | null;
  pair_created_at: number | null; first_seen_at: number; last_updated_at: number; price_usd: number | null; mcap_usd: number | null;
  liquidity_usd: number | null; holder_count: number | null; vol1h_usd: number | null; security_json: string | null; gmgn_json: string | null;
}
const KOLOM_TOKEN = "id, chain, address, symbol, status, pair_address, pair_created_at, first_seen_at, last_updated_at, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd, security_json, gmgn_json";

const cacheTabel = new WeakMap<Database.Database, Map<string, boolean>>();
function adaTabel(db: Database.Database, nama: string): boolean {
  let m = cacheTabel.get(db);
  if (!m) { m = new Map(); cacheTabel.set(db, m); }
  let v = m.get(nama);
  if (v === undefined) {
    v = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
    m.set(nama, v);
  }
  return v;
}
function bacaJson(s: string | null): Record<string, unknown> {
  if (!s) return {};
  try { return JSON.parse(s) as Record<string, unknown>; } catch { return {}; }
}
function kvBaca(db: Database.Database, key: string): string | null {
  const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? null;
}
const umurMs = (t: TokenW, now: number) => now - (t.pair_created_at ?? t.first_seen_at);
export function smartDari(gmgnJson: string | null): number | null {
  const g = bacaJson(gmgnJson);
  return typeof g.smartDegenCount === "number" ? g.smartDegenCount : null;
}
/** Pajak beli/jual maksimum (%) dari security_json (sudah persen) atau gmgn_json (rasio/persen); null = tidak ada data. */
export function pajakDari(t: { security_json: string | null; gmgn_json: string | null }): number | null {
  const s = bacaJson(t.security_json);
  const g = bacaJson(t.gmgn_json);
  const nilai = [pct(s.buyTaxPct), pct(s.sellTaxPct), pct(g.buyTax), pct(g.sellTax)].filter((x): x is number => x !== null);
  return nilai.length ? Math.max(...nilai) : null;
}
export function athDari(t: { gmgn_json: string | null }, athSnapshot: number | null): number | null {
  const g = bacaJson(t.gmgn_json);
  const v = Number((g.historyHighestMcap ?? g.history_highest_market_cap) ?? NaN);
  const gm = Number.isFinite(v) && v > 0 && v < MCAP_GLITCH ? v : null;
  const sn = athSnapshot !== null && athSnapshot > 0 && athSnapshot < MCAP_GLITCH ? athSnapshot : null;
  if (gm === null && sn === null) return null;
  return Math.max(gm ?? 0, sn ?? 0);
}

// ---------------------------------------------------------------------------------------------------------------
// T1 — sinyal ≤ jendelaSinyalJam
// ---------------------------------------------------------------------------------------------------------------
interface Sinyal { sumber: Set<string>; alasan: string[]; bonus: number }
function tambahSinyal(peta: Map<string, Sinyal>, kunci: string, sumber: string, alasan: string, bonus = 0): void {
  const s = peta.get(kunci) ?? { sumber: new Set<string>(), alasan: [], bonus: 0 };
  s.sumber.add(sumber);
  if (s.alasan.length < 6) s.alasan.push(alasan);
  s.bonus = Math.max(s.bonus, bonus);
  peta.set(kunci, s);
}
/** Kunci peta sinyal dari CA sumber thesis: EVM → lower; lainnya apa adanya. */
function kunciCa(ca: string): string { return EVM.test(ca) ? ca.toLowerCase() : ca; }
function bacaJsonArray(s: string | null): string[] {
  try { const v = JSON.parse(s ?? "null"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
/** Sinyal per chain: kunci = alamat lower (dari CA) ATAU "id:<tokenId>" (sumber yang menyimpan token_id). */
function kumpulSinyal(db: Database.Database, chain: string, p: ParamWatchlist, now: number): Map<string, Sinyal> {
  const peta = new Map<string, Sinyal>();
  const sejak = now - p.jendelaSinyalJam * 3600e3;
  const aman = (nama: string, fn: () => void) => { try { fn(); } catch (err) { logger.debug({ err: String(err).slice(0, 120) }, `watchlist: sumber ${nama} dilewati`); } };
  if (adaTabel(db, "kol_alert")) aman("kol_alert", () => {
    for (const r of db.prepare("SELECT lower(ca) ca, COUNT(DISTINCT handle) n, GROUP_CONCAT(DISTINCT handle) h FROM kol_alert WHERE chain = ? AND arah = 'beli' AND pada >= ? AND ca IS NOT NULL GROUP BY lower(ca)").all(chain, sejak) as Array<{ ca: string; n: number; h: string }>) {
      tambahSinyal(peta, r.ca, "kol_alert", `KOL beli ${r.n} (${r.h.split(",").slice(0, 3).join(",")})`);
    }
  });
  if (adaTabel(db, "kol_fomo_events")) aman("kol_fomo_events", () => {
    for (const r of db.prepare("SELECT lower(token_address) ca, COUNT(DISTINCT trader_id) n FROM kol_fomo_events WHERE chain = ? AND type = 'buy' AND occurred_at >= ? GROUP BY lower(token_address)").all(chain, sejak) as Array<{ ca: string; n: number }>) {
      tambahSinyal(peta, r.ca, "kol_fomo", `fomo buy ${r.n} trader`);
    }
  });
  if (adaTabel(db, "rh_tape")) aman("rh_tape", () => {
    // is_stock: saham tokenized Robinhood ($NVDA/$SPY) bukan meme — dilewati
    for (const r of db.prepare("SELECT lower(token) ca, COUNT(DISTINCT handle) n FROM rh_tape WHERE chain = ? AND side = 'buy' AND ts_ms >= ? AND token IS NOT NULL AND COALESCE(is_stock, 0) = 0 GROUP BY lower(token) HAVING COUNT(DISTINCT handle) >= 2").all(chain, sejak) as Array<{ ca: string; n: number }>) {
      tambahSinyal(peta, r.ca, "rh_tape", `rh_tape ${r.n} handle beli`);
    }
  });
  if (adaTabel(db, "wb_tape")) aman("wb_tape", () => {
    for (const r of db.prepare("SELECT lower(token_address) ca, COUNT(DISTINCT handle) n FROM wb_tape WHERE chain = ? AND side = 'BUY' AND ts_ms >= ? AND token_address IS NOT NULL GROUP BY lower(token_address) HAVING COUNT(DISTINCT handle) >= 2").all(chain, sejak) as Array<{ ca: string; n: number }>) {
      tambahSinyal(peta, r.ca, "wb_tape", `wb_tape ${r.n} handle beli`);
    }
  });
  if (adaTabel(db, "caller_ca")) aman("caller_ca", () => {
    for (const r of db.prepare("SELECT lower(ca) ca, COUNT(DISTINCT caller) n, GROUP_CONCAT(DISTINCT caller) c FROM caller_ca WHERE chain = ? AND pertama_pada >= ? GROUP BY lower(ca)").all(chain, sejak) as Array<{ ca: string; n: number; c: string }>) {
      tambahSinyal(peta, r.ca, "caller_ca", `caller ${r.c.split(",").slice(0, 3).join(",")}`);
    }
  });
  aman("call_smart", () => {
    for (const r of db.prepare("SELECT key, value FROM kv WHERE key LIKE 'call_smart_%'").all() as Array<{ key: string; value: string }>) {
      const id = Number(r.key.slice("call_smart_".length));
      if (!Number.isFinite(id)) continue;
      const j = bacaJson(r.value);
      if (Number(j.pada) >= sejak) tambahSinyal(peta, `id:${id}`, "call_smart", `call ${String(j.sumber ?? j.jenis ?? j.oleh ?? "smart").slice(0, 24)}`);
    }
  });
  if (adaTabel(db, "sinyal")) aman("sinyal", () => {
    for (const r of db.prepare("SELECT token_id, sumber, COUNT(*) n FROM sinyal WHERE pada >= ? AND sumber NOT LIKE 'runner-watch%' AND sumber NOT LIKE 'uji:%' GROUP BY token_id, sumber").all(sejak) as Array<{ token_id: number; sumber: string; n: number }>) {
      tambahSinyal(peta, `id:${r.token_id}`, "sinyal", `sinyal ${r.sumber}${r.n > 1 ? ` ×${r.n}` : ""}`);
    }
  });
  // THESIS & GRUP ALPHA (10 Sep 2026 sore): conviction / thesis baru-diperbarui / konfluensi alpha / narasi berulang.
  // sumberThesisTerbaru membaca sinyal+thesis_kol+caller_post+narasi_pesan; bila salah satu tabel belum ada (server lama) → dilewati.
  if (adaTabel(db, "thesis_kol") && adaTabel(db, "caller_post") && adaTabel(db, "narasi_pesan")) aman("thesis", () => {
    for (const s of sumberThesisTerbaru(p.jendelaSinyalJam, db, now)) {
      if (s.chain && s.chain !== chain) continue;
      const sumber = s.sumber.includes("conviction") ? "conviction" : s.sumber.some((x) => x.startsWith("thesis")) ? "thesis" : s.sumber.includes("alpha-konfluensi") ? "alpha" : "narasi";
      tambahSinyal(peta, kunciCa(s.ca), sumber, s.alasan.slice(0, 100), Math.round(s.skor / BONUS_SUMBER.pembagiThesis));
    }
  });
  // narasi_pesan jenis call/thesis ≤ jendela yang punya CA → "narasi:<tema>" (juga bila thesis_kol belum ada)
  if (adaTabel(db, "narasi_pesan")) aman("narasi", () => {
    for (const r of db.prepare("SELECT ca_json, chain, tema, jenis, caller FROM narasi_pesan WHERE pada >= ? AND ca_json IS NOT NULL AND jenis IN ('call','thesis') AND status = 'ok'").all(sejak) as Array<{ ca_json: string; chain: string | null; tema: string | null; jenis: string; caller: string | null }>) {
      if (r.chain && r.chain !== chain) continue;
      const tema = (r.tema ?? "").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 24);
      for (const ca of bacaJsonArray(r.ca_json)) tambahSinyal(peta, kunciCa(ca), tema ? `narasi:${tema}` : "narasi", `${r.jenis}${r.caller ? " " + r.caller : ""}${r.tema ? " (" + r.tema + ")" : ""}`, BONUS_SUMBER.narasiTunggal);
    }
  });
  aman("dashboard", () => {
    // kv mikro_watch_<chain>_<ca> — tombol "Pantau" dashboard (rute POST menyusul; kv = cadangan sebelum rute ada), berlaku 24 jam
    const awalan = `mikro_watch_${chain}_`;
    for (const r of db.prepare("SELECT key, value FROM kv WHERE key LIKE ?").all(awalan + "%") as Array<{ key: string; value: string }>) {
      const ca = r.key.slice(awalan.length).toLowerCase();
      const j = bacaJson(r.value);
      const pada = Number(j.pada ?? r.value);
      if (Number.isFinite(pada) && pada > 0 && now - pada > 24 * 3600e3) continue;
      tambahSinyal(peta, ca, "dashboard", "pantau (dashboard)");
    }
  });
  return peta;
}

// ---------------------------------------------------------------------------------------------------------------
// T1 EARLY — token umur 5–30 mnt dengan pembeli berkualitas (10 Sep 2026 sore). Murni terhadap db; tanpa config.
// ---------------------------------------------------------------------------------------------------------------
export interface HasilEarly { t: TokenW; bukti: string[] }
export function prasaringEarly(db: Database.Database, chain: string, p: ParamWatchlist, now: number, sinyal: Map<string, Sinyal>): HasilEarly[] {
  const lantai = p.lantaiLiq[chain] ?? 0;
  const rows = db.prepare(
    `SELECT ${KOLOM_TOKEN} FROM tokens t WHERE t.chain = ? AND t.status != 'RUGGED' AND t.last_updated_at >= ? AND t.liquidity_usd >= ?
       AND COALESCE(t.pair_created_at, t.first_seen_at) BETWEEN ? AND ?`,
  ).all(chain, now - p.segarMenit * 60e3, lantai / 2, now - HARD_FILTER.umurMinMenit * 60e3, now - HARD_FILTER_EARLY.umurMinMenit * 60e3) as TokenW[];
  if (rows.length === 0) return [];
  const aman = <T,>(fn: () => T, bawaan: T): T => { try { return fn(); } catch { return bawaan; } };
  // wallet fomo resmi (bukti fomoscan/rhtrenches) per chain — tanpa saringan config (watchlist murni); cukup sebagai bukti pembeli
  const fomoResmi = new Map<string, string>();
  if (adaTabel(db, "fomo_wallet")) aman(() => {
    for (const r of db.prepare("SELECT handle, wallet, bukti FROM fomo_wallet WHERE chain = ?").all(chain) as Array<{ handle: string; wallet: string; bukti: string | null }>) {
      if (/"verifikasi":"(fomoscan|rhtrenches)"/.test(r.bukti ?? "")) fomoResmi.set(r.wallet.toLowerCase(), r.handle);
    }
  }, undefined);
  const inti = new Set(bacaJsonArray(kvBaca(db, "trader_inti")).map((h) => h.toLowerCase()));
  const qProfil = adaTabel(db, "wallet_profil") ? db.prepare("SELECT tier FROM wallet_profil WHERE chain = ? AND lower(wallet) = ? AND tier IN ('A','B')") : null;
  const qMw = adaTabel(db, "mikro_wallet") ? db.prepare("SELECT wallet FROM mikro_wallet WHERE token_id = ? AND n_beli > 0") : null;
  const qRh = adaTabel(db, "rh_tape") ? db.prepare("SELECT COUNT(DISTINCT handle) n FROM rh_tape WHERE lower(token) = ? AND side = 'buy' AND COALESCE(is_stock, 0) = 0 AND handle IS NOT NULL") : null;
  const qFtx = adaTabel(db, "fomo_wallet_tx") ? db.prepare("SELECT COUNT(DISTINCT wallet) n FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = ?") : null;
  const qKol = adaTabel(db, "kol_alert") && inti.size ? db.prepare("SELECT DISTINCT handle FROM kol_alert WHERE ca = ? AND arah = 'beli' AND handle IS NOT NULL") : null;
  const out: HasilEarly[] = [];
  for (const t of rows) {
    if (!EVM.test(t.address)) continue;
    const ca = t.address.toLowerCase();
    const bukti: string[] = [];
    if (qMw) aman(() => {
      let ab = 0, fomo = 0;
      for (const r of qMw.all(t.id) as Array<{ wallet: string }>) {
        const w = r.wallet.toLowerCase();
        if (qProfil && qProfil.get(chain, w)) ab++;
        if (fomoResmi.has(w)) fomo++;
      }
      if (ab) bukti.push(`${ab} pembeli profil A/B`);
      if (fomo) bukti.push(`${fomo} wallet fomo resmi`);
    }, undefined);
    if (qRh) aman(() => { const n = (qRh.get(ca) as { n: number }).n; if (n) bukti.push(`${n} handle rh_tape beli`); }, undefined);
    if (qFtx) aman(() => { const n = (qFtx.get(chain, ca) as { n: number }).n; if (n) bukti.push(`${n} wallet fomo tx`); }, undefined);
    if (qKol) aman(() => { const h = (qKol.all(ca) as Array<{ handle: string }>).filter((r) => inti.has(r.handle.toLowerCase())); if (h.length) bukti.push(`trader inti ${h.slice(0, 2).map((r) => r.handle).join(",")}`); }, undefined);
    const s = sinyal.get(ca);
    if (s && [...s.sumber].some((x) => x === "conviction" || x === "thesis" || x === "alpha" || x.startsWith("narasi"))) bukti.push("CA di thesis/alpha");
    if (bukti.length) out.push({ t, bukti });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// T2 — runner lama pullback (§4)
// ---------------------------------------------------------------------------------------------------------------
export interface HasilPullback { t: TokenW; ath: number; rasio: number; liqMaks48: number | null; holderPuncak: number | null; alasan: string }
export function prasaringPullback(db: Database.Database, chain: string, p: ParamWatchlist, now: number): HasilPullback[] {
  const pb = p.pullback;
  const lantai = p.lantaiLiq[chain] ?? 0;
  const rows = db.prepare(
    `SELECT ${KOLOM_TOKEN},
       (SELECT MAX(mcap_usd) FROM token_snapshots s WHERE s.token_id = t.id AND s.mcap_usd < ${MCAP_GLITCH}) AS ath_snap,
       (SELECT MAX(mcap_usd) FROM token_snapshots s WHERE s.token_id = t.id AND s.mcap_usd < ${MCAP_GLITCH} AND s.ts >= ?) AS mcap_maks_2j,
       (SELECT MAX(liquidity_usd) FROM token_snapshots s WHERE s.token_id = t.id AND s.ts >= ?) AS liq_maks48,
       (SELECT MAX(holder_count) FROM token_snapshots s WHERE s.token_id = t.id) AS holder_puncak
     FROM tokens t
     WHERE t.chain = ? AND t.status != 'RUGGED' AND t.last_updated_at >= ? AND t.vol1h_usd > 0 AND t.mcap_usd > 0
       AND t.liquidity_usd >= ? AND COALESCE(t.pair_created_at, t.first_seen_at) BETWEEN ? AND ?`,
  ).all(now - 2 * 3600e3, now - 48 * 3600e3, chain, now - p.segarMenit * 60e3, lantai, now - pb.umurMaksHari * 86400e3, now - pb.umurMinJam * 3600e3) as Array<TokenW & { ath_snap: number | null; mcap_maks_2j: number | null; liq_maks48: number | null; holder_puncak: number | null }>;
  const out: HasilPullback[] = [];
  for (const r of rows) {
    if (!EVM.test(r.address)) continue;
    const ath = athDari(r, r.ath_snap);
    const mcap = r.mcap_usd ?? 0;
    if (ath === null || mcap <= 0) continue;
    const rasio = ath / mcap;
    if (rasio < pb.rasioAthMin) continue; // belum turun cukup
    if (mcap < 0.05 * ath) continue; // sudah mati (< 5 % ATH)
    if ((r.mcap_maks_2j ?? 0) >= ath * 0.8) continue; // ATH masih "baru" (≤ 2 jam) → bukan pullback lama
    if (r.liq_maks48 !== null && r.liq_maks48 > 0 && (r.liquidity_usd ?? 0) < (pb.liqBertahanPct / 100) * r.liq_maks48) continue; // liq tidak bertahan
    if (r.holder_puncak !== null && r.holder_puncak > 0 && (r.holder_count ?? 0) < (pb.holderBertahanPct / 100) * r.holder_puncak) continue; // holder kabur
    const pajak = pajakDari(r);
    if (pajak !== null && pajak > p.pajakMaksPct) continue;
    out.push({
      t: r, ath, rasio, liqMaks48: r.liq_maks48, holderPuncak: r.holder_puncak,
      alasan: `pullback ATH ${(ath / 1e3).toFixed(0)}k → ${(mcap / 1e3).toFixed(0)}k (${rasio.toFixed(1)}×), liq ${r.liq_maks48 ? Math.round(100 * (r.liquidity_usd ?? 0) / r.liq_maks48) : "?"}% maks48j, holder ${r.holder_puncak ? Math.round(100 * (r.holder_count ?? 0) / r.holder_puncak) : "?"}% puncak`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// T3 — pemicu snapshot 45 mnt (cermin hitungPemicu, tanpa menulis kv)
// ---------------------------------------------------------------------------------------------------------------
export function pemicuSnapshot(db: Database.Database, t: TokenW, now: number): { skor: number; alasan: string[] } {
  const alasan: string[] = [];
  let skor = 0;
  const s = db.prepare("SELECT ts, vol24h_usd, liquidity_usd, holder_count FROM token_snapshots WHERE token_id = ? AND ts >= ? ORDER BY ts").all(t.id, now - 45 * 60_000) as Array<{ ts: number; vol24h_usd: number | null; liquidity_usd: number | null; holder_count: number | null }>;
  if (s.length >= 2) {
    const a = s[0]!, z = s[s.length - 1]!;
    if ((a.vol24h_usd ?? 0) > 0 && z.vol24h_usd !== null) {
      const naik = (z.vol24h_usd / a.vol24h_usd! - 1) * 100, tambah = z.vol24h_usd - a.vol24h_usd!;
      if (naik >= 60 && tambah >= 10_000) { skor += 2; alasan.push(`volume +${Math.round(naik)}%`); }
      else if (naik >= 25 && tambah >= 5_000) { skor += 1; alasan.push(`volume +${Math.round(naik)}%`); }
    }
    if ((a.liquidity_usd ?? 0) > 0 && z.liquidity_usd !== null) {
      const naik = (z.liquidity_usd / a.liquidity_usd! - 1) * 100;
      if (naik >= 15) { skor += 1; alasan.push(`likuiditas +${Math.round(naik)}%`); }
    }
    if ((a.holder_count ?? 0) >= 30 && z.holder_count !== null) {
      const naik = (z.holder_count / a.holder_count! - 1) * 100;
      if (naik >= 10) { skor += 1; alasan.push(`holder +${Math.round(naik)}%`); }
    }
  }
  const smart = smartDari(t.gmgn_json);
  if (smart !== null) {
    const prev = kvBaca(db, `smart_prev_${t.id}`); // ditulis hitungPemicu; di sini hanya dibaca
    if (prev !== null && smart > Number(prev)) { skor += 2; alasan.push(`smart money ${prev}→${smart}`); }
  }
  return { skor, alasan };
}

// ---------------------------------------------------------------------------------------------------------------
// Penyusunan
// ---------------------------------------------------------------------------------------------------------------
interface AnggotaAktif { token_id: number; chain: string; tier: number; masuk_pada: number; state_pra: string | null; sumber_json: string | null }
function anggotaAktif(db: Database.Database): Map<number, AnggotaAktif> {
  const m = new Map<number, AnggotaAktif>();
  if (!adaTabel(db, "mikro_watch")) return m;
  for (const r of db.prepare("SELECT token_id, chain, tier, masuk_pada, state_pra, sumber_json FROM mikro_watch WHERE keluar_pada IS NULL").all() as AnggotaAktif[]) m.set(r.token_id, r);
  return m;
}
function terkunci(db: Database.Database, id: number, now: number): boolean {
  const v = kvBaca(db, `watch_kunci_${id}`);
  return v !== null && Number(v) > now;
}
export function prioritasEntri(tier: Tier, vol1h: number | null, nSumber: number, smart: number | null, anggota: boolean, bonus = 0): number {
  return BOBOT_TIER[tier] + Math.log(1 + Math.max(0, vol1h ?? 0)) + 5 * Math.max(0, nSumber - 1) + Math.min(10, Math.max(0, smart ?? 0)) + (anggota ? 3 : 0) + Math.max(0, bonus);
}

/** Susun watchlist (murni terhadap db): anggota yang dipilih + anggota aktif yang harus keluar. */
export function susunWatchlistLengkap(db: Database.Database, p: ParamWatchlist, now: number): HasilSusun {
  const aktif = anggotaAktif(db);
  const qToken = db.prepare(`SELECT ${KOLOM_TOKEN} FROM tokens t WHERE id = ?`);
  const qTokenCa = db.prepare(`SELECT ${KOLOM_TOKEN} FROM tokens t WHERE chain = ? AND lower(address) = ?`);
  const masuk: EntriWatch[] = [];
  const keluar: KeluarWatch[] = [];
  let kandidat = 0;

  // T0 — posisi (semua chain mikro; tak kena kuota)
  const t0 = new Map<number, "buka" | "lanjut">();
  for (const r of db.prepare("SELECT DISTINCT token_id FROM positions WHERE status = 'OPEN'").all() as Array<{ token_id: number }>) t0.set(r.token_id, "buka");
  for (const r of db.prepare("SELECT DISTINCT token_id FROM positions WHERE status != 'OPEN' AND closed_at > ?").all(now - p.lanjutMenitSetelahTutup * 60e3) as Array<{ token_id: number }>) if (!t0.has(r.token_id)) t0.set(r.token_id, "lanjut");
  const chainsSemua = new Set([...p.chainsMikro, ...p.chains]);
  for (const [id, jenis] of t0) {
    const t = qToken.get(id) as TokenW | undefined;
    if (!t || !chainsSemua.has(t.chain) || !EVM.test(t.address)) continue;
    const a = aktif.get(id);
    const liqMasuk = a ? (Number(bacaJson(a.sumber_json).liqMasuk) || t.liquidity_usd) : t.liquidity_usd;
    masuk.push({ tokenId: t.id, chain: t.chain, symbol: t.symbol, address: t.address, tier: 0, sumber: ["posisi"], alasan: [jenis === "buka" ? "posisi terbuka" : "baru tutup"], prioritas: prioritasEntri(0, t.vol1h_usd, 1, smartDari(t.gmgn_json), !!a), vol1h: t.vol1h_usd, liq: t.liquidity_usd, liqMasuk: liqMasuk ?? null, smart: smartDari(t.gmgn_json), anggota: !!a, bonus: 0 });
  }
  const sudah = new Set(masuk.map((m) => m.tokenId));

  for (const chain of p.chains) {
    const lantai = p.lantaiLiq[chain] ?? 0;
    const calon = new Map<number, EntriWatch>();
    const tawarkan = (t: TokenW, tier: Tier, sumber: string[], alasan: string[], bonus = 0) => {
      if (sudah.has(t.id) || t.chain !== chain || !EVM.test(t.address) || t.status === "RUGGED") return;
      if (!aktif.has(t.id) && terkunci(db, t.id, now)) return;
      const ada = calon.get(t.id);
      if (ada) {
        for (const s of sumber) if (!ada.sumber.includes(s)) ada.sumber.push(s);
        for (const a of alasan) if (ada.alasan.length < 8 && !ada.alasan.includes(a)) ada.alasan.push(a);
        if (tier < ada.tier) ada.tier = tier;
        ada.bonus = Math.max(ada.bonus, bonus);
        return;
      }
      const a = aktif.get(t.id);
      const liqMasuk = a ? (Number(bacaJson(a.sumber_json).liqMasuk) || t.liquidity_usd) : t.liquidity_usd;
      calon.set(t.id, { tokenId: t.id, chain, symbol: t.symbol, address: t.address, tier, sumber: [...sumber], alasan: [...alasan], prioritas: 0, vol1h: t.vol1h_usd, liq: t.liquidity_usd, liqMasuk: liqMasuk ?? null, smart: smartDari(t.gmgn_json), anggota: !!a, bonus });
    };

    // T1 — sinyal (liq ≥ ½ lantai: bukti kuat, tapi bukan token mati; baris token ≤ 24 jam). Sumber thesis/alpha/narasi
    // membawa bonus prioritas (di atas alert beli biasa); token muda 5–30 mnt ikut lolos di sini (umur tidak disaring di T1).
    const sinyal = kumpulSinyal(db, chain, p, now);
    for (const [kunci, s] of sinyal) {
      const t = (kunci.startsWith("id:") ? qToken.get(Number(kunci.slice(3))) : qTokenCa.get(chain, kunci)) as TokenW | undefined;
      if (!t || t.chain !== chain) continue;
      if ((t.liquidity_usd ?? 0) < lantai / 2 || now - t.last_updated_at > 24 * 3600e3) continue;
      tawarkan(t, 1, [...s.sumber], s.alasan, s.bonus);
    }
    // T1 EARLY — umur 5–30 mnt + pembeli berkualitas / CA di thesis
    for (const e of prasaringEarly(db, chain, p, now, sinyal)) tawarkan(e.t, 1, ["early"], [`EARLY umur ${Math.round(umurMs(e.t, now) / 60e3)} mnt: ${e.bukti.join(", ")}`], BONUS_SUMBER.early);
    // T2 — pullback
    for (const h of prasaringPullback(db, chain, p, now)) tawarkan(h.t, 2, ["pullback"], [h.alasan]);
    // T3/T4 — kolam prasaring umum (+ anggota aktif chain ini yang masih lolos dasar: anti-churn)
    const kolam = db.prepare(
      `SELECT ${KOLOM_TOKEN} FROM tokens t WHERE t.chain = ? AND t.status != 'RUGGED' AND t.last_updated_at >= ? AND t.liquidity_usd >= ? AND t.vol1h_usd > 0
         AND COALESCE(t.pair_created_at, t.first_seen_at) BETWEEN ? AND ?`,
    ).all(chain, now - p.segarMenit * 60e3, lantai, now - p.umurMaksHari * 86400e3, now - p.umurMinMenit * 60e3) as TokenW[];
    for (const a of aktif.values()) {
      if (a.chain !== chain || sudah.has(a.token_id) || calon.has(a.token_id) || kolam.some((k) => k.id === a.token_id)) continue;
      const t = qToken.get(a.token_id) as TokenW | undefined;
      if (t && t.status !== "RUGGED" && (t.liquidity_usd ?? 0) >= lantai && (t.vol1h_usd ?? 0) > 0 && now - t.last_updated_at <= p.segarMenit * 60e3) kolam.push(t);
    }
    for (const t of kolam) {
      const pajak = pajakDari(t);
      if (pajak !== null && pajak > p.pajakMaksPct) continue;
      const pm = pemicuSnapshot(db, t, now);
      if (pm.skor >= 1) tawarkan(t, 3, ["pemicu"], pm.alasan);
      else tawarkan(t, 4, ["prasaring"], [`liq ${Math.round((t.liquidity_usd ?? 0) / 1e3)}k vol1h ${Math.round((t.vol1h_usd ?? 0) / 1e3)}k`]);
    }
    kandidat += calon.size;

    // Keluar: anggota aktif chain ini yang gugur (RUGGED / liq < 50 % masuk / 24 jam tanpa SETUP)
    for (const a of aktif.values()) {
      if (a.chain !== chain || sudah.has(a.token_id)) continue;
      const t = qToken.get(a.token_id) as TokenW | undefined;
      let alasan: string | null = null;
      if (!t) alasan = "token hilang";
      else if (t.status === "RUGGED") alasan = "RUGGED";
      else {
        const liqMasuk = Number(bacaJson(a.sumber_json).liqMasuk) || 0;
        if (liqMasuk > 0 && (t.liquidity_usd ?? 0) < 0.5 * liqMasuk) alasan = `liq ${Math.round((t.liquidity_usd ?? 0) / 1e3)}k < 50% saat masuk ${Math.round(liqMasuk / 1e3)}k`;
        else if (a.tier > 0 && now - a.masuk_pada > 24 * 3600e3 && !STATE_TINGGI.has(a.state_pra ?? "")) alasan = "24 jam tanpa SETUP";
      }
      if (alasan) { keluar.push({ tokenId: a.token_id, chain, symbol: t?.symbol ?? null, alasan, tier: a.tier }); calon.delete(a.token_id); }
    }

    // Kuota: T1–T2 dulu (prioritas), lalu T3–T4
    for (const c of calon.values()) c.prioritas = prioritasEntri(c.tier, c.vol1h, c.sumber.length, c.smart, c.anggota, c.bonus);
    const nT0 = masuk.filter((m) => m.chain === chain).length;
    const sisa = Math.max(0, p.maksPerChain - nT0);
    const urut = (arr: EntriWatch[]) => arr.sort((a, b) => a.tier - b.tier || b.prioritas - a.prioritas);
    const kuat = urut([...calon.values()].filter((c) => c.tier <= 2)).slice(0, sisa);
    const lemah = urut([...calon.values()].filter((c) => c.tier >= 3)).slice(0, Math.max(0, sisa - kuat.length));
    const terpilih = new Set([...kuat, ...lemah].map((c) => c.tokenId));
    for (const c of [...kuat, ...lemah]) { masuk.push(c); sudah.add(c.tokenId); }
    for (const a of aktif.values()) {
      if (a.chain !== chain || sudah.has(a.token_id) || keluar.some((k) => k.tokenId === a.token_id) || terpilih.has(a.token_id)) continue;
      const alasan = calon.has(a.token_id) ? "terdesak kuota" : "tidak lagi lolos prasaring";
      keluar.push({ tokenId: a.token_id, chain, symbol: (qToken.get(a.token_id) as TokenW | undefined)?.symbol ?? null, alasan, tier: a.tier });
    }
  }
  // Anggota aktif di chain yang tidak lagi dipantau (config berubah) atau T0 yang posisinya sudah lewat lanjut → keluar
  for (const a of aktif.values()) {
    if (sudah.has(a.token_id) || keluar.some((k) => k.tokenId === a.token_id)) continue;
    if (!p.chains.includes(a.chain)) keluar.push({ tokenId: a.token_id, chain: a.chain, symbol: null, alasan: a.tier === 0 ? "posisi selesai" : "chain tidak dipantau", tier: a.tier });
  }
  return { masuk, keluar, kandidat };
}
export function susunWatchlist(db: Database.Database, p: ParamWatchlist, now: number): EntriWatch[] {
  return susunWatchlistLengkap(db, p, now).masuk;
}

/** Daftar anggota aktif per chain untuk pengumpul mikro (urut tier lalu prioritas). state_pra ditulis belajar/runnerWatch.ts. */
export function daftarWatch(chain: string): Array<{ tokenId: number; tier: number; state_pra: string; prioritas: number }> {
  try {
    const db = getDb();
    if (!adaTabel(db, "mikro_watch")) return [];
    return (db.prepare("SELECT token_id AS tokenId, tier, COALESCE(state_pra, 'WATCH') AS state_pra, prioritas FROM mikro_watch WHERE chain = ? AND keluar_pada IS NULL ORDER BY tier ASC, prioritas DESC").all(chain) as Array<{ tokenId: number; tier: number; state_pra: string; prioritas: number }>);
  } catch (err) {
    logger.warn({ err: String(err).slice(0, 160) }, "daftarWatch gagal");
    return [];
  }
}

let sibuk = false;
/** Job "runner-watchlist" (5 mnt): susun → tulis mikro_watch + kv runner_<id> (refresh-panas) + kunci masuk ulang. */
export async function susunWatchlistTick(): Promise<void> {
  const cfg = getConfig();
  if (!(cfg.runnerWatch.pindai || cfg.runnerWatch.aktif) || sibuk) return;
  sibuk = true;
  const t0 = Date.now();
  try {
    const db = getDb();
    if (!adaTabel(db, "mikro_watch")) { logger.warn("watchlist: tabel mikro_watch belum ada (migrasi 043)"); return; }
    const now = Date.now();
    const { masuk, keluar, kandidat } = susunWatchlistLengkap(db, paramDariConfig(), now);
    const upsert = db.prepare(
      `INSERT INTO mikro_watch (token_id, chain, tier, sumber_json, prioritas, masuk_pada, diperbarui_pada, keluar_pada, alasan_keluar, state_pra, skor_terakhir)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'WATCH', NULL)
       ON CONFLICT(token_id) DO UPDATE SET chain = excluded.chain, tier = excluded.tier, sumber_json = excluded.sumber_json, prioritas = excluded.prioritas,
         diperbarui_pada = excluded.diperbarui_pada,
         masuk_pada = CASE WHEN mikro_watch.keluar_pada IS NULL THEN mikro_watch.masuk_pada ELSE excluded.masuk_pada END,
         state_pra = CASE WHEN mikro_watch.keluar_pada IS NULL THEN mikro_watch.state_pra ELSE 'WATCH' END,
         skor_terakhir = CASE WHEN mikro_watch.keluar_pada IS NULL THEN mikro_watch.skor_terakhir ELSE NULL END,
         keluar_pada = NULL, alasan_keluar = NULL`,
    );
    const tutup = db.prepare("UPDATE mikro_watch SET keluar_pada = ?, alasan_keluar = ?, diperbarui_pada = ? WHERE token_id = ? AND keluar_pada IS NULL");
    let baru = 0;
    db.transaction(() => {
      for (const k of keluar) {
        tutup.run(now, k.alasan, now, k.tokenId);
        kvDel(`runner_${k.tokenId}`);
        if (k.tier > 0) kvSet(`watch_kunci_${k.tokenId}`, String(now + KUNCI_ULANG_MS));
      }
      for (const m of masuk) {
        if (!m.anggota) baru++;
        upsert.run(m.tokenId, m.chain, m.tier, JSON.stringify({ sumber: m.sumber, alasan: m.alasan, liqMasuk: m.liqMasuk, vol1h: m.vol1h, smart: m.smart, bonus: m.bonus || undefined }), m.prioritas, now, now);
        kvSet(`runner_${m.tokenId}`, JSON.stringify({ pada: now, skor: 40 + BONUS_TIER[m.tier], tier: m.tier }));
      }
    })();
    const perChain = new Map<string, number[]>();
    for (const m of masuk) { const a = perChain.get(m.chain) ?? [0, 0, 0, 0, 0]; a[m.tier]!++; perChain.set(m.chain, a); }
    const ringkas = [...perChain].map(([c, a]) => `${c} ${a.reduce((s, x) => s + x, 0)} (T0 ${a[0]}, T1 ${a[1]}, T2 ${a[2]}, T3 ${a[3]}, T4 ${a[4]})`).join("; ");
    logger.info(`watchlist: ${ringkas || "kosong"}; kandidat ${kandidat}, masuk baru ${baru}, keluar ${keluar.length}${keluar.length ? ` (${keluar.slice(0, 5).map((k) => `$${k.symbol ?? k.tokenId}: ${k.alasan}`).join("; ")})` : ""}, ${Date.now() - t0} ms`);
  } finally {
    sibuk = false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Retensi harian (job "mikro-bersih"): arsip gzip dulu (alat/dump-runner.cjs), baru hapus dengan predikat yang sama.
// ---------------------------------------------------------------------------------------------------------------
interface RencanaHapus { tabel: string; where: string; params: unknown[]; keterangan: string }
interface ModulDump {
  rencanaHapus(db: Database.Database, opsi: { retensiWatchHari: number; retensiKandidatHari: number; now: number }): RencanaHapus[];
  arsipkan(db: Database.Database, rencana: RencanaHapus[], dir: string, now: number): { path: string | null; total: number; perTabel: Record<string, number> };
}
export async function mikroBersihTick(): Promise<void> {
  const cfg = getConfig();
  if (!cfg.mikro.aktif) return;
  const db = getDb();
  const now = Date.now();
  const require = createRequire(import.meta.url);
  const modul = require(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "alat", "dump-runner.cjs")) as ModulDump;
  const rencana = modul.rencanaHapus(db, { retensiWatchHari: cfg.runnerWatch.retensiWatchHari, retensiKandidatHari: cfg.runnerWatch.retensiKandidatHari, now });
  const dir = path.join(DATA_DIR, "arsip");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const arsip = modul.arsipkan(db, rencana, dir, now);
  if (arsip.total === 0) { logger.info("mikro-bersih: tidak ada baris kedaluwarsa"); return; }
  const hasil: string[] = [];
  db.transaction(() => {
    for (const r of rencana) {
      const n = (arsip.perTabel[r.keterangan] ?? 0);
      if (n === 0) continue;
      const info = db.prepare(`DELETE FROM ${r.tabel} WHERE ${r.where}`).run(...(r.params as never[]));
      hasil.push(`${r.keterangan} ${info.changes}`);
    }
  })();
  kvSet("mikro_bersih_terakhir", String(now));
  logger.info(`mikro-bersih: dihapus ${hasil.join(", ")}; arsip ${arsip.path ?? "-"}`);
}
