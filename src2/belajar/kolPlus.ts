// VARIAN KOLplus (user 11 Sep 2026 malam): ikut KOL yang TIDAK banyak aped tapi AKUMULATIF — kita masuk di BELI PERTAMA-nya,
// lalu keluar bertahap SAAT DIA MENAMBAH (tambahannya yang mendorong harga), sisa moonbag trailing; keluar penuh bila dia menjual.
// Riset: src2/alat/kol-akumulatif.cjs (quanterty: tambah di 3× harga beli pertama, ikut 3,88/$1; bluntz_capital sampel kecil).
//
// Sumber event (semua sudah ada di bot, tanpa API baru):
//   • dm_pantau chat @fomoleaderboardfeed (channel Telegram, user join 11 Sep): "$CME buy solo6666 (@solo666) / Bought: $4,000 /
//     Position: $123,010 / Swaps: 21 / Market cap: $9.9M / Robinhood: 0x…" → paling cepat, dan Position/Swaps memberi tahu
//     BELI PERTAMA vs TAMBAH tanpa menebak.
//   • kol_alert (copyfomo, Telegram) dan kol_fomo_events (tape fomo.family, is_first_buy) — cadangan bila channel diam.
// Paper saja (kode varian "KP"); tidak pernah dicerminkan live. Config: kolplus.*
import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenByAddress, getTokenById, listOpenPositions, upsertToken, type PositionRow, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchSecurityOpen } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
import { bukaPosisiUji, cancelPendingForPosition, finishPosition } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { hargaIndependen } from "../dagang/penjagaHarga.js";
import { trailingStandarPct } from "../dagang/rencanaTp.js";
import type { TradePlan } from "../dagang/strategi.js";
import { segarkanTopTraderKeGmgnJson } from "./topTraderRingkas.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const KODE_KOLPLUS = "KP";

export interface EventKol {
  handle: string;          // huruf kecil, tanpa @
  chain: string;
  ca: string;              // huruf kecil
  tipe: "buy" | "sell";
  usd: number;
  mcap: number | null;
  harga: number | null;
  /** ukuran posisi KOL sesudah transaksi (hanya dari channel leaderboard) */
  posisiUsd: number | null;
  swaps: number | null;
  /** true = beli pertama, false = tambah, null = tidak diketahui (dicek dari DB) */
  pertama: boolean | null;
  ts: number;
  sumber: string;
  symbol: string | null;
}

interface CatatanPosisi { handle: string; ca: string; chain: string; nTambah: number; masuk: number; symbol: string | null }

const norm = (h: string | null | undefined) => String(h ?? "").replace(/^@/, "").trim().toLowerCase();
const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usdFmt = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

// ---------- parser channel leaderboard ----------
const PETA_CHAIN: Record<string, string> = { robinhood: "robinhood", bsc: "bsc", solana: "solana", base: "base", ethereum: "ethereum", eth: "ethereum" };
function angkaUsd(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.match(/\$?\s*([\d,]+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const k = (m[2] ?? "").toUpperCase();
  return n * (k === "K" ? 1e3 : k === "M" ? 1e6 : k === "B" ? 1e9 : 1);
}
/** "$CME buy solo6666 (@solo666)\n\nBought: $4,000.00\nPosition: $123,010.85\n…\nMarket cap: $9.9M\nRobinhood: 0x…" → EventKol | null */
export function urutkanPesanLeaderboard(teks: string, ts: number): EventKol | null {
  const baris = teks.split("\n").map((b) => b.trim());
  const kepala = (baris[0] ?? "").match(/^\$(\S+)\s+(buy|sell|thesis)\s+.*?\(@([A-Za-z0-9_]+)\)/i);
  if (!kepala) return null;
  const tipe = kepala[2]!.toLowerCase();
  if (tipe !== "buy" && tipe !== "sell") return null;
  const ambil = (label: RegExp) => baris.find((b) => label.test(b))?.replace(label, "").trim();
  const usd = angkaUsd(ambil(/^(Bought|Sold)\s*:/i));
  const posisiUsd = angkaUsd(ambil(/^Position\s*:/i));
  const swapsTeks = ambil(/^Swaps\s*:/i);
  const swaps = swapsTeks ? Number(swapsTeks.replace(/[^\d]/g, "")) : null;
  const mcap = angkaUsd(ambil(/^Market cap\s*:/i));
  const hargaTeks = ambil(/^Average cost\s*:/i);
  const harga = hargaTeks ? Number(hargaTeks.replace(/[$,]/g, "")) : null;
  let chain: string | null = null, ca: string | null = null;
  for (const b of baris) {
    const m = b.match(/^([A-Za-z]+)\s*:\s*(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (m && PETA_CHAIN[m[1]!.toLowerCase()]) { chain = PETA_CHAIN[m[1]!.toLowerCase()]!; ca = m[2]!; break; }
  }
  if (!chain || !ca) return null;
  // Beli pertama: swap pertama, atau posisi sesudah beli ≈ jumlah yang baru dibeli (sisa tak berarti)
  let pertama: boolean | null = null;
  if (tipe === "buy") {
    if (swaps !== null && Number.isFinite(swaps)) pertama = swaps <= 1;
    else if (posisiUsd !== null && usd !== null) pertama = posisiUsd <= usd * 1.15;
  }
  return { handle: norm(kepala[3]), chain, ca: ca.toLowerCase(), tipe, usd: usd ?? 0, mcap, harga: harga && harga > 0 ? harga : null, posisiUsd, swaps: swaps !== null && Number.isFinite(swaps) ? swaps : null, pertama, ts, sumber: "leaderboard", symbol: kepala[1] ?? null };
}

// ---------- kumpulkan event baru dari tiga sumber (kursor kv) ----------
function kursor(nama: string, awal: () => number): number {
  const v = kvGet(`kolplus_kursor_${nama}`);
  if (v !== null) return Number(v);
  const a = awal(); kvSet(`kolplus_kursor_${nama}`, String(a)); return a; // mulai dari SEKARANG: riwayat lama tidak diputar ulang
}
export function ambilEventBaru(): EventKol[] {
  const db = getDb();
  const cfg = getConfig().kolplus;
  const hasil: EventKol[] = [];
  // 1) channel leaderboard (dm_pantau)
  {
    const k = kursor("dm", () => (db.prepare("SELECT max(id) m FROM dm_pantau").get() as { m: number | null }).m ?? 0);
    const rows = db.prepare("SELECT id, pada, teks FROM dm_pantau WHERE id > ? AND chat_id = ? ORDER BY id LIMIT 300").all(k, cfg.chatLeaderboardId) as Array<{ id: number; pada: number; teks: string | null }>;
    let maks = k;
    for (const r of rows) { maks = Math.max(maks, r.id); const e = r.teks ? urutkanPesanLeaderboard(r.teks, r.pada) : null; if (e) hasil.push(e); }
    // kursor dm harus maju lewat SEMUA pesan baru (bukan hanya chat leaderboard) agar tidak memindai ulang
    const semua = (db.prepare("SELECT max(id) m FROM dm_pantau").get() as { m: number | null }).m ?? 0;
    kvSet("kolplus_kursor_dm", String(Math.max(maks, semua)));
  }
  // 2) copyfomo (kol_alert). Teks alert memuat "since their first buy" hanya bila BUKAN beli pertama.
  {
    const k = kursor("alert", () => (db.prepare("SELECT max(id) m FROM kol_alert").get() as { m: number | null }).m ?? 0);
    const rows = db.prepare("SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, harga, mcap_usd, teks FROM kol_alert WHERE id > ? ORDER BY id LIMIT 300").all(k) as Array<{ id: number; pada: number; handle: string; arah: string; chain: string; ca: string; symbol: string | null; size_usd: number | null; harga: number | null; mcap_usd: number | null; teks: string | null }>;
    let maks = k;
    for (const r of rows) {
      maks = Math.max(maks, r.id);
      const tipe = r.arah === "beli" ? "buy" : r.arah === "jual" ? "sell" : null;
      if (!tipe || !r.ca) continue;
      hasil.push({ handle: norm(r.handle), chain: r.chain, ca: r.ca.toLowerCase(), tipe, usd: r.size_usd ?? 0, mcap: r.mcap_usd, harga: r.harga && r.harga > 0 ? r.harga : null, posisiUsd: null, swaps: null,
        pertama: tipe === "buy" ? !/since their first buy/i.test(r.teks ?? "") : null, ts: r.pada, sumber: "copyfomo", symbol: r.symbol });
    }
    if (maks > k) kvSet("kolplus_kursor_alert", String(maks));
  }
  // 3) tape fomo.family (kol_fomo_events, rowid)
  {
    const k = kursor("fomo", () => (db.prepare("SELECT max(rowid) m FROM kol_fomo_events").get() as { m: number | null }).m ?? 0);
    const rows = db.prepare("SELECT rowid AS rid, handle, type, chain, token_address, ticker, usd_value, mcap_usd, price_usd, is_first_buy, occurred_at FROM kol_fomo_events WHERE rowid > ? ORDER BY rowid LIMIT 500").all(k) as Array<{ rid: number; handle: string | null; type: string; chain: string; token_address: string; ticker: string | null; usd_value: number | null; mcap_usd: number | null; price_usd: number | null; is_first_buy: number | null; occurred_at: number }>;
    let maks = k;
    for (const r of rows) {
      maks = Math.max(maks, r.rid);
      if ((r.type !== "buy" && r.type !== "sell") || !r.handle || !r.token_address) continue;
      hasil.push({ handle: norm(r.handle), chain: r.chain, ca: r.token_address.toLowerCase(), tipe: r.type, usd: r.usd_value ?? 0, mcap: r.mcap_usd, harga: r.price_usd && r.price_usd > 0 ? r.price_usd : null, posisiUsd: null, swaps: null,
        pertama: r.type === "buy" ? (r.is_first_buy === 1 ? true : r.is_first_buy === 0 ? false : null) : null, ts: r.occurred_at, sumber: "fomo", symbol: r.ticker });
    }
    if (maks > k) kvSet("kolplus_kursor_fomo", String(maks));
  }
  return hasil.sort((a, b) => a.ts - b.ts);
}

/** Beli pertama menurut DB: tidak ada beli lebih awal (≥10 mnt sebelumnya, 14 hari) oleh handle ini di CA ini. */
function beliPertamaMenurutDb(e: EventKol): boolean {
  const db = getDb();
  const batas = e.ts - 10 * 60e3, sejak = e.ts - 14 * 86400e3;
  const a = db.prepare("SELECT 1 FROM kol_alert WHERE lower(handle) = ? AND lower(ca) = ? AND arah = 'beli' AND pada BETWEEN ? AND ? LIMIT 1").get(e.handle, e.ca, sejak, batas);
  if (a) return false;
  const f = db.prepare("SELECT 1 FROM kol_fomo_events WHERE lower(handle) = ? AND lower(token_address) = ? AND type = 'buy' AND occurred_at BETWEEN ? AND ? LIMIT 1").get(e.handle, e.ca, sejak, batas);
  return !f;
}

function daftarHandle(): Set<string> {
  const set = new Set(getConfig().kolplus.handles.map(norm).filter(Boolean));
  for (const h of kvGetJson<string[]>("kolplus_handles_tambahan", [])) set.add(norm(h));
  return set;
}
function posisiKp(): Array<{ pos: PositionRow; cat: CatatanPosisi }> {
  const out: Array<{ pos: PositionRow; cat: CatatanPosisi }> = [];
  for (const p of listOpenPositions()) {
    if (kvGet(`varian_posisi_${p.id}`) !== KODE_KOLPLUS) continue;
    const cat = kvGetJson<CatatanPosisi | null>(`kolplus_pos_${p.id}`, null);
    if (cat) out.push({ pos: p, cat });
  }
  return out;
}
async function hargaKini(token: TokenRow): Promise<number | null> {
  try { const h = (await hargaIndependen(token))?.harga; if (h && h > 0) return h; } catch { /* pakai DB */ }
  return token.price_usd && token.price_usd > 0 ? token.price_usd : null;
}

// ---------- tick utama ----------
export async function kolPlusTick(): Promise<void> {
  const cfg = getConfig().kolplus;
  if (!cfg.aktif) return;
  const events = ambilEventBaru();
  if (events.length === 0) return;
  const handles = daftarHandle();
  const now = Date.now();
  for (const e of events) {
    if (!handles.has(e.handle)) continue;
    if (now - e.ts > cfg.maksUmurEventMenit * 60e3) { logger.info(`KOLplus: event ${e.tipe} @${e.handle} $${e.symbol ?? e.ca.slice(0, 8)} basi (${Math.round((now - e.ts) / 60e3)} mnt, ${e.sumber}) — dilewati`); continue; }
    // dedup lintas sumber (leaderboard + copyfomo + tape melaporkan transaksi yang sama)
    const kunciDedup = `kolplus_ev_${e.handle}_${e.ca}_${e.tipe}`;
    const lalu = Number(kvGet(kunciDedup) ?? 0);
    if (Math.abs(e.ts - lalu) < 3 * 60e3) continue;
    kvSet(kunciDedup, String(e.ts));
    try {
      const buka = Number(kvGet(`kolplus_buka_${e.handle}_${e.ca}`) ?? 0);
      const pos = buka ? getPosition(buka) : undefined;
      if (pos && pos.status !== "OPEN") kvDel(`kolplus_buka_${e.handle}_${e.ca}`);
      const aktif = pos && pos.status === "OPEN" ? pos : null;
      if (e.tipe === "sell") { if (aktif) await ikutKeluar(aktif, e); continue; }
      if (aktif) { await prosesTambah(aktif, e); continue; }
      const pertama = e.pertama ?? beliPertamaMenurutDb(e);
      if (!pertama) { logger.info(`KOLplus: @${e.handle} menambah $${e.symbol ?? e.ca.slice(0, 8)} tapi kita tidak punya posisi — dilewati`); continue; }
      await masukPosisi(e);
    } catch (err) {
      logger.warn({ err: String(err) }, `KOLplus: event @${e.handle} ${e.tipe} ${e.ca.slice(0, 10)} gagal diproses`);
    }
  }
}

async function masukPosisi(e: EventKol): Promise<void> {
  const cfg = getConfig().kolplus;
  const u = getConfig().uji;
  const label = `$${e.symbol ?? e.ca.slice(0, 8)} (${e.chain}, ikut @${e.handle}, ${e.sumber})`;
  const lewat = (alasan: string) => { const t = `⚪ KOLplus lewat ${label}: ${alasan}.`; logger.info(t); notify(t); };
  if (!cfg.chains.includes(e.chain)) { logger.info(`KOLplus: ${label} chain di luar daftar — dilewati`); return; }
  if (e.usd < cfg.minBeliUsd) { lewat(`beli pertama hanya ${usdFmt(e.usd)} < ${usdFmt(cfg.minBeliUsd)}`); return; }
  // Token: dari DB, atau ambil pasangan DexScreener sekali
  let token = getTokenByAddress(e.chain, e.ca);
  if (!token) {
    try { const pairs = await fetchPairsForTokens(e.chain as Chain, [e.ca]); if (pairs[0]) token = upsertToken({ ...pairs[0], source: "kolplus" }); } catch { /* lanjut */ }
  }
  if (!token) token = upsertToken({ chain: e.chain as Chain, address: e.ca, symbol: e.symbol ?? undefined, mcapUsd: e.mcap ?? undefined, source: "kolplus" });
  if (!token || !(token.price_usd && token.price_usd > 0)) { lewat("harga token belum ada di DB/DexScreener"); return; }
  const mcap = e.mcap ?? token.mcap_usd ?? null;
  if (mcap && mcap > cfg.mcapMaksUsd) { lewat(`mcap ${usdFmt(mcap)} > batas ${usdFmt(cfg.mcapMaksUsd)}`); return; }
  // Kunci per token & batas jumlah
  const kunci = `uji_${KODE_KOLPLUS}_${token.id}`;
  const kunciLalu = Number(kvGet(kunci) ?? 0);
  if (kunciLalu && Date.now() - kunciLalu < 6 * 3600e3) { logger.info(`KOLplus: ${label} sudah pernah dibuka/dicoba < 6 jam — dilewati`); return; }
  const terbuka = posisiKp();
  if (terbuka.length >= cfg.maksPosisi) { lewat(`sudah ${terbuka.length} posisi KOLplus terbuka (maks ${cfg.maksPosisi})`); return; }
  const hari = new Date().toISOString().slice(0, 10);
  const nHari = Number(kvGet(`kolplus_hari_${hari}`) ?? 0);
  if (nHari >= cfg.maksPerHari) { lewat(`jatah harian ${cfg.maksPerHari} posisi habis`); return; }
  kvSet(kunci, String(Date.now()));
  // Gerbang keamanan: honeypot/pajak (GMGN) dan scam transfer-in (top trader GMGN, 1×/6 jam)
  try {
    const sec = await fetchSecurityOpen(e.chain as Chain, e.ca);
    const pajak = Math.max(sec?.buyTaxPct ?? 0, sec?.sellTaxPct ?? 0);
    if (sec && (sec.isHoneypot === true || pajak > u.pajakMaksPct)) { lewat(sec.isHoneypot ? "honeypot" : `pajak ${pajak}% > ${u.pajakMaksPct}%`); return; }
  } catch { /* GMGN diam → lanjut */ }
  try {
    const seg = await segarkanTopTraderKeGmgnJson(token);
    if (seg.scam) { lewat(`scam transfer-in: ${seg.scam}`); return; }
  } catch { /* lanjut */ }
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_KP", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: cfg.slPct, slStrukturalPrice: null,
    tps: [],
    trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd,
    catatan: [`Varian KOLplus: ikut beli pertama @${e.handle} (${e.sumber}) ${usdFmt(e.usd)} di MC ${usdFmt(mcap)}. Jual ${Math.round(cfg.porsiTambah1 * 100)}% sisa saat dia menambah #1, ${Math.round(cfg.porsiTambah2 * 100)}% sisa saat #2, sisa trailing ${trailingStandarPct()}% lantai impas; SL −${cfg.slPct}%; keluar bila dia menjual; time stop ${cfg.timeStopMenit} mnt.`],
  };
  const pos = await bukaPosisiUji(token, plan, KODE_KOLPLUS, undefined, e.harga ?? undefined);
  if (!pos) { logger.info(`KOLplus: ${label} bukaPosisiUji tidak membuka posisi`); return; }
  kvSet(`varian_posisi_${pos.id}`, KODE_KOLPLUS);
  // trailingSetelahTp 99 = trailing BELUM aktif sampai jual bertahap pertama (dinyalakan di prosesTambah)
  kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_KOLPLUS, timeStopMenit: cfg.timeStopMenit, minNaikPct: cfg.minNaikPct, trailingSetelahTp: 99, lantaiProfitPct: 0 });
  const catatan: CatatanPosisi = { handle: e.handle, ca: e.ca, chain: e.chain, nTambah: 0, masuk: Date.now(), symbol: token.symbol ?? e.symbol };
  kvSetJson(`kolplus_pos_${pos.id}`, catatan);
  kvSet(`kolplus_buka_${e.handle}_${e.ca}`, String(pos.id));
  kvSet(`kolplus_hari_${hari}`, String(nHari + 1));
  const teks = `🧲 KOLplus ikut @${e.handle} BELI PERTAMA $${token.symbol ?? e.symbol ?? "?"} (${e.chain}) ${usdFmt(e.usd)} di MC ${usdFmt(mcap)} — posisi paper #${pos.id} $${modal}.\n` +
    `Rencana: jual ${Math.round(cfg.porsiTambah1 * 100)}% saat dia menambah #1, ${Math.round(cfg.porsiTambah2 * 100)}% sisa saat #2, sisa trailing ${trailingStandarPct()}% (lantai impas); SL −${cfg.slPct}%; keluar bila dia menjual.`;
  notify(teks);
  notifySinyal(`${teks}\n\`${e.ca}\`\nhttps://gmgn.ai/${gmgnPath(e.chain)}/token/${REF_GMGN}_${e.ca}`);
}

async function prosesTambah(pos: PositionRow, e: EventKol): Promise<void> {
  const cfg = getConfig().kolplus;
  const cat = kvGetJson<CatatanPosisi | null>(`kolplus_pos_${pos.id}`, null);
  if (!cat) return;
  const token = getTokenById(pos.token_id);
  if (!token) return;
  cat.nTambah += 1;
  kvSetJson(`kolplus_pos_${pos.id}`, cat);
  const harga = await hargaKini(token);
  const sym = token.symbol ?? cat.symbol ?? "?";
  if (!harga || !pos.avg_entry_price) { notify(`🧲 KOLplus: @${e.handle} menambah #${cat.nTambah} $${sym} (${usdFmt(e.usd)}) tapi harga tidak terbaca — belum dijual.`); return; }
  const naikPct = ((harga - pos.avg_entry_price) / pos.avg_entry_price) * 100;
  const porsi = cat.nTambah === 1 ? cfg.porsiTambah1 : cat.nTambah === 2 ? cfg.porsiTambah2 : 0;
  const info = `@${e.handle} menambah #${cat.nTambah} $${sym} ${usdFmt(e.usd)}${e.posisiUsd ? ` (posisi dia ${usdFmt(e.posisiUsd)})` : ""} — harga ${naikPct >= 0 ? "+" : ""}${naikPct.toFixed(0)}% dari masuk kita`;
  if (porsi <= 0) { notify(`🧲 KOLplus: ${info}. Sisa moonbag dibiarkan trailing.`); return; }
  if (naikPct < cfg.minUntungTambahPct) { notify(`🧲 KOLplus: ${info} (< +${cfg.minUntungTambahPct}%) — jual bertahap DITUNDA, posisi ditahan.`); return; }
  const fill = executeSell(pos, null, harga, porsi, `KOLPLUS: ${info}`);
  if (!fill) { notify(`⚠️ KOLplus: ${info} — jual ${Math.round(porsi * 100)}% gagal dieksekusi.`); return; }
  // Sesudah jual bertahap pertama: trailing (lantai impas) menjaga sisa
  const uji = kvGetJson<Record<string, unknown>>(`uji_posisi_${pos.id}`, {});
  kvSetJson(`uji_posisi_${pos.id}`, { ...uji, trailingSetelahTp: 0, lantaiProfitPct: 0 });
  const setelah = getPosition(pos.id);
  if (setelah && setelah.tokens_qty * harga < 0.5) { cancelPendingForPosition(pos.id); finishPosition(pos.id, "CLOSED", `KOLplus: habis terjual saat @${e.handle} menambah`); }
  notify(`💰 KOLplus jual ${Math.round(porsi * 100)}% sisa $${sym} di ${naikPct >= 0 ? "+" : ""}${naikPct.toFixed(0)}% — ${info}.${setelah ? ` Sisa ${(setelah.tokens_qty * harga).toFixed(2)} USD ikut trailing ${trailingStandarPct()}% (lantai impas).` : ""}`);
}

async function ikutKeluar(pos: PositionRow, e: EventKol): Promise<void> {
  const cfg = getConfig().kolplus;
  if (!cfg.ikutKeluarSaatDiaJual) return;
  const token = getTokenById(pos.token_id);
  if (!token) return;
  const harga = await hargaKini(token);
  const sym = token.symbol ?? "?";
  if (!harga) { notify(`⚠️ KOLplus: @${e.handle} MENJUAL $${sym} (${usdFmt(e.usd)}) tapi harga tidak terbaca — coba lagi tick berikut.`); kvDel(`kolplus_ev_${e.handle}_${e.ca}_sell`); return; }
  const naikPct = pos.avg_entry_price ? ((harga - pos.avg_entry_price) / pos.avg_entry_price) * 100 : 0;
  executeSell(pos, null, harga, 1, `KOLPLUS: @${e.handle} menjual ${usdFmt(e.usd)} — ikut keluar`);
  cancelPendingForPosition(pos.id);
  finishPosition(pos.id, "CLOSED", `KOLplus: @${e.handle} menjual — ikut keluar penuh`);
  kvDel(`kolplus_buka_${e.handle}_${e.ca}`);
  notify(`🚪 KOLplus keluar penuh $${sym} di ${naikPct >= 0 ? "+" : ""}${naikPct.toFixed(0)}%: @${e.handle} menjual ${usdFmt(e.usd)}${e.posisiUsd !== null ? ` (sisa posisi dia ${usdFmt(e.posisiUsd)})` : ""}.`);
}

/** Ringkasan untuk Telegram/dashboard. */
export function ringkasKolPlus(): string {
  const cfg = getConfig().kolplus;
  const baris = [`🧲 KOLplus ${cfg.aktif ? "aktif" : "mati"} — handle: ${[...daftarHandle()].map((h) => "@" + h).join(", ") || "-"} | chain ${cfg.chains.join("/")} | mcap ≤ ${usdFmt(cfg.mcapMaksUsd)} | SL −${cfg.slPct}%`];
  for (const { pos, cat } of posisiKp()) baris.push(`• #${pos.id} $${cat.symbol ?? "?"} ${cat.chain} ikut @${cat.handle}, tambah ${cat.nTambah}×, masuk ${new Date(cat.masuk).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })}`);
  return baris.join("\n");
}
