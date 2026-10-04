// VARIAN KE — "KLAN ELIT" (perintah pemilik 17 Sep 2026): di fomo.family ada CLAN (alliance). Kalau BEBERAPA anggota
// klan yang sama membeli token yang sama dalam jendela pendek, itu keputusan kolektif — bukan satu orang aped.
// Modul ini mendeteksi KONFLUENSI KLAN(k, W) dan mengirim kartu; posisi hanya PAPER (kode "KE").
//
// Riset: src2/alat/bt-klan.ts → docs/riset/hasil-klan.md (pra-registrasi docs/riset/RANCANGAN-KLAN.md).
// PENTING: bila sel (k, W) belum lolos uji, kartu WAJIB membawa tanda "belum lolos uji" — jangan sampai kartu
// terlihat seperti rekomendasi yang sudah terbukti. Saklar `klanElit.lolosUji` mengatur tanda itu.
//
// Sumber event (semua sudah ada di bot, tanpa API baru):
//   • sumber_china jenis='event' (985monitor/WindVane: robinhood + bsc) — payload {sisi, usd, symbol, marketCap, priceUsd, pairCreatedAt}
//   • kol_fomo_events (tape fomo.family: solana) — payload_json.currentSizeUsd = sisa posisi
//   • sumber_china jenis='alliance' → nama klan + anggota (+ config.klanElit.handleTambahan dari pemilik)
//
// Paper saja; TIDAK dimasukkan `pt.varianGerbang`, jadi tidak pernah memicu live.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenByAddress, getTokenById, listOpenPositions, upsertToken, type PositionRow, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { bukaPosisiUji, cancelPendingForPosition, finishPosition } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { hargaIndependen } from "../dagang/penjagaHarga.js";
import { trailingStandarPct } from "../dagang/rencanaTp.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const KODE_KE = "KE";

const norm = (h: unknown): string => String(h ?? "").replace(/^@/, "").trim().toLowerCase();
const gmgnPath = (chain: string): string => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usdFmt = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);
const wib = (ts: number): string => new Date(ts).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

export interface EventKlan {
  handle: string; chain: string; ca: string; tipe: "buy" | "sell"; usd: number;
  mcap: number | null; harga: number | null; ts: number; symbol: string | null;
  sisaUsd: number | null; tutup: boolean | null; lahir: number | null; sumber: string;
}

interface CatatanKe { ca: string; chain: string; symbol: string | null; anggota: string[]; k: number; masuk: number; klan: string }

// ───────────────────────────── daftar anggota ─────────────────────────────

/** Anggota klan target (dari sumber_china jenis='alliance') + handle tambahan pemilik + kv. */
export function daftarAnggota(): { klan: string; anggota: Set<string>; tambahan: Set<string> } {
  const cfg = getConfig().klanElit;
  const db = getDb();
  const anggota = new Set<string>();
  let klan = cfg.namaKlan;
  try {
    // sumber = '985monitor' (4 Okt 2026, lag event loop): jenis 'alliance' HANYA ditulis collectors/monitor985.ts (277 baris,
    // semuanya 985monitor). Tanpa sumber, jenis saja tidak bisa memakai idx_sumber_china_jenis (sumber, jenis, pada) →
    // pindai ±1 jt baris (0,8–1,4 dtk event loop berhenti, berulang tiap menit). Dengan sumber: pencarian indeks, 7 ms.
    const rows = db.prepare("SELECT handle, json_mentah FROM sumber_china WHERE sumber = '985monitor' AND jenis = 'alliance'").all() as Array<{ handle: string; json_mentah: string }>;
    const perKlan = new Map<string, { pnl: number; anggota: Set<string> }>();
    for (const r of rows) {
      let j: Record<string, unknown> = {};
      try { j = JSON.parse(r.json_mentah || "{}") as Record<string, unknown>; } catch { continue; }
      const nama = String(j.aliansi ?? ""); const h = norm(r.handle);
      if (!nama || !h) continue;
      if (!perKlan.has(nama)) perKlan.set(nama, { pnl: Number(j.aliansiPnl ?? 0), anggota: new Set() });
      perKlan.get(nama)!.anggota.add(h);
    }
    // nama klan kosong / tidak ada di data → pakai klan ber-PnL tertinggi (dan catat namanya)
    if (!klan || !perKlan.has(klan)) klan = [...perKlan.entries()].sort((a, b) => b[1].pnl - a[1].pnl)[0]?.[0] ?? "";
    for (const h of perKlan.get(klan)?.anggota ?? []) anggota.add(h);
  } catch (err) { logger.warn({ err: String(err) }, "KlanElit: gagal membaca sumber_china alliance"); }
  const tambahan = new Set<string>([...cfg.handleTambahan.map(norm), ...kvGetJson<string[]>("klanelit_handles_tambahan", []).map(norm)].filter(Boolean));
  return { klan, anggota, tambahan };
}

// ───────────────────────────── baca event ─────────────────────────────

/** Event beli/jual `menitKebelakang` menit terakhir dari kedua sumber, urut waktu. */
export function ambilEventKlan(menitKebelakang: number): EventKlan[] {
  const db = getDb();
  const sejak = Date.now() - menitKebelakang * 60e3;
  const out: EventKlan[] = [];
  try {
    for (const r of db.prepare("SELECT handle, type, chain, token_address, ticker, usd_value, mcap_usd, price_usd, occurred_at, payload_json FROM kol_fomo_events WHERE type IN ('buy','sell') AND occurred_at > ?").all(sejak) as Array<Record<string, unknown>>) {
      const h = norm(r.handle), ca = String(r.token_address ?? "").toLowerCase();
      if (!h || !ca) continue;
      let sisa: number | null = null;
      try { const p = JSON.parse(String(r.payload_json ?? "{}")) as Record<string, unknown>; if (typeof p.currentSizeUsd === "number") sisa = p.currentSizeUsd; } catch { /* abaikan */ }
      out.push({ handle: h, chain: String(r.chain ?? "solana"), ca, tipe: r.type === "sell" ? "sell" : "buy", usd: Number(r.usd_value ?? 0), mcap: r.mcap_usd === null ? null : Number(r.mcap_usd), harga: r.price_usd === null ? null : Number(r.price_usd), ts: Number(r.occurred_at ?? 0), symbol: r.ticker ? String(r.ticker) : null, sisaUsd: sisa, tutup: null, lahir: null, sumber: "fomo_tape" });
    }
  } catch { /* tabel bisa belum ada di DB uji */ }
  try {
    for (const r of db.prepare("SELECT handle, chain, ca, json_mentah, pada FROM sumber_china WHERE jenis = 'event' AND pada > ?").all(sejak) as Array<Record<string, unknown>>) {
      const h = norm(r.handle), ca = String(r.ca ?? "").toLowerCase();
      if (!h || !ca) continue;
      let j: Record<string, unknown> = {};
      try { j = JSON.parse(String(r.json_mentah ?? "{}")) as Record<string, unknown>; } catch { continue; }
      const tipe = String(j.sisi ?? j.side ?? j.type ?? "").toLowerCase();
      if (tipe !== "buy" && tipe !== "sell") continue;
      const wp = (j.windPos ?? null) as { closed?: boolean } | null;
      out.push({ handle: h, chain: String(r.chain ?? ""), ca, tipe, usd: Number(j.usd ?? j.usdValue ?? 0), mcap: j.marketCap === undefined ? null : Number(j.marketCap), harga: j.priceUsd === undefined ? null : Number(j.priceUsd), ts: Number(r.pada ?? 0), symbol: j.symbol ? String(j.symbol) : null, sisaUsd: typeof j.currentSizeUsd === "number" ? j.currentSizeUsd : null, tutup: wp && typeof wp.closed === "boolean" ? wp.closed : null, lahir: j.pairCreatedAt === undefined ? null : Number(j.pairCreatedAt), sumber: "985monitor" });
    }
  } catch { /* abaikan */ }
  return out.sort((a, b) => a.ts - b.ts);
}

// ───────────────────────────── deteksi konfluensi ─────────────────────────────

export interface Konfluensi {
  chain: string; ca: string; symbol: string | null; k: number;
  urutan: Array<{ handle: string; ts: number; mcap: number | null; usd: number }>;
  tPicu: number; lahir: number | null; umurJam: number | null; mcap: number | null; harga: number | null;
}

/**
 * KONFLUENSI KLAN(k, W): ≥ k handle BERBEDA (anggota klan + handle tambahan) membeli token yang sama dalam
 * jendela W menit. Beli berulang oleh handle yang sama dihitung SATU. Satu pemicu per token.
 * Murni fungsi atas `events` → bisa diuji tanpa DB.
 */
export function deteksiKonfluensi(events: EventKlan[], pantau: Set<string>, k: number, wMenit: number, umurMaksJam: number, now = Date.now()): Konfluensi[] {
  const perTok = new Map<string, EventKlan[]>();
  const lihat = new Set<string>();
  for (const e of events) {
    if (e.tipe !== "buy" || !pantau.has(e.handle)) continue;
    const kt = `${e.chain}|${e.ca}`, kh = `${kt}|${e.handle}`;
    if (lihat.has(kh)) continue;            // beli pertama tiap handle saja
    lihat.add(kh);
    if (!perTok.has(kt)) perTok.set(kt, []);
    perTok.get(kt)!.push(e);
  }
  const out: Konfluensi[] = [];
  const W = wMenit * 60e3;
  for (const [kt, daftar] of perTok) {
    if (daftar.length < k) continue;
    daftar.sort((a, b) => a.ts - b.ts);
    for (let i = k - 1; i < daftar.length; i++) {
      const t = daftar[i]!.ts;
      const jendela = daftar.slice(0, i + 1).filter((d) => d.ts >= t - W);
      if (jendela.length < k) continue;
      const [chain, ca] = kt.split("|") as [string, string];
      const lahir = daftar.find((d) => d.lahir)?.lahir ?? null;
      const umurJam = lahir ? (t - lahir) / 3600e3 : null;
      if (umurJam !== null && (umurJam > umurMaksJam || umurJam < 0)) break;
      const akhir = jendela[jendela.length - 1]!;
      out.push({ chain, ca, symbol: daftar.find((d) => d.symbol)?.symbol ?? null, k: jendela.length, urutan: jendela.slice(-k).map((u) => ({ handle: u.handle, ts: u.ts, mcap: u.mcap, usd: u.usd })), tPicu: t, lahir, umurJam: umurJam === null ? (lahir ? (now - lahir) / 3600e3 : null) : umurJam, mcap: akhir.mcap, harga: akhir.harga });
      break;
    }
  }
  return out.sort((a, b) => a.tPicu - b.tPicu);
}

// ───────────────────────────── side wallet ─────────────────────────────

/** Side wallet kandidat hasil riset (bt-klan.ts) disimpan di kv agar bot tidak menghitung ulang tiap tick. */
export interface SideWalletKv { side: string; utama: string; handle: string; nToken: number }
export const bacaSideWallet = (): SideWalletKv[] => kvGetJson<SideWalletKv[]>("klanelit_side_wallet", []);
export const tulisSideWallet = (v: SideWalletKv[]): void => kvSetJson("klanelit_side_wallet", v);

/** Jual besar oleh side wallet pada token yang sedang kita pegang → pendahulu distribusi (hipotesis H2). */
function sideWalletJual(ca: string, sejak: number): Array<{ side: string; handle: string; usd: number; ts: number }> {
  const daftar = bacaSideWallet();
  if (daftar.length === 0) return [];
  const peta = new Map(daftar.map((d) => [d.side.toLowerCase(), d]));
  const db = getDb();
  const out: Array<{ side: string; handle: string; usd: number; ts: number }> = [];
  const tambah = (wallet: string, usd: number, ts: number): void => {
    const d = peta.get(String(wallet).toLowerCase());
    if (d) out.push({ side: d.side, handle: d.handle, usd, ts });
  };
  try { for (const r of db.prepare("SELECT wallet, usd, ts_ms FROM rh_tape WHERE lower(token) = ? AND lower(side) LIKE 's%' AND ts_ms > ?").all(ca.toLowerCase(), sejak) as Array<Record<string, unknown>>) tambah(String(r.wallet ?? ""), Number(r.usd ?? 0), Number(r.ts_ms)); } catch { /* abaikan */ }
  try { for (const r of db.prepare("SELECT wallet, usd, ts_ms FROM wb_tape WHERE lower(token_address) = ? AND lower(side) LIKE 's%' AND ts_ms > ?").all(ca.toLowerCase(), sejak) as Array<Record<string, unknown>>) tambah(String(r.wallet ?? ""), Number(r.usd ?? 0), Number(r.ts_ms)); } catch { /* abaikan */ }
  return out;
}

// ───────────────────────────── posisi ─────────────────────────────

function posisiKe(): Array<{ pos: PositionRow; cat: CatatanKe }> {
  const out: Array<{ pos: PositionRow; cat: CatatanKe }> = [];
  for (const p of listOpenPositions()) {
    if (kvGet(`varian_posisi_${p.id}`) !== KODE_KE) continue;
    const cat = kvGetJson<CatatanKe | null>(`klanelit_pos_${p.id}`, null);
    if (cat) out.push({ pos: p, cat });
  }
  return out;
}
async function hargaKini(token: TokenRow): Promise<number | null> {
  try { const h = (await hargaIndependen(token))?.harga; if (h && h > 0) return h; } catch { /* pakai DB */ }
  return token.price_usd && token.price_usd > 0 ? token.price_usd : null;
}

// ───────────────────────────── tick ─────────────────────────────

export async function klanElitTick(): Promise<void> {
  const cfg = getConfig().klanElit;
  if (!cfg.aktif) return;
  const { klan, anggota, tambahan } = daftarAnggota();
  const pantau = new Set<string>([...anggota, ...tambahan]);
  if (pantau.size === 0) { logger.info("KlanElit: daftar anggota kosong — tidak ada yang dipantau"); return; }
  const events = ambilEventKlan(Math.max(cfg.jendelaMenit * 2, cfg.maksUmurEventMenit));
  const now = Date.now();

  // 1. KELUAR: anggota atau side wallet menjual token yang sedang kita pegang
  for (const { pos, cat } of posisiKe()) {
    const jualAnggota = events.filter((e) => e.tipe === "sell" && e.ca === cat.ca && pantau.has(e.handle) && e.ts > cat.masuk);
    const jualSide = sideWalletJual(cat.ca, Math.max(cat.masuk, now - cfg.maksUmurEventMenit * 60e3)).filter((s) => s.usd >= cfg.minJualSideUsd);
    if (jualAnggota.length === 0 && jualSide.length === 0) continue;
    const kunciKeluar = `klanelit_keluar_${pos.id}`;
    if (Number(kvGet(kunciKeluar) ?? 0) > now - 10 * 60e3) continue;
    kvSet(kunciKeluar, String(now));
    await kartuKeluar(pos, cat, jualAnggota, jualSide);
  }

  // 2. MASUK: konfluensi baru
  const konf = deteksiKonfluensi(events, pantau, cfg.k, cfg.jendelaMenit, cfg.umurMaksJam, now);
  for (const c of konf) {
    if (now - c.tPicu > cfg.maksUmurEventMenit * 60e3) continue;
    const kunci = `klanelit_picu_${c.chain}_${c.ca}`;
    if (Number(kvGet(kunci) ?? 0) > now - cfg.jedaUlangJam * 3600e3) continue;
    kvSet(kunci, String(now));
    try { await prosesKonfluensi(c, klan, anggota.size + tambahan.size); }
    catch (err) { logger.warn({ err: String(err) }, `KlanElit: konfluensi ${c.ca.slice(0, 10)} gagal diproses`); }
  }
}

function barisUrutan(c: Konfluensi): string {
  return c.urutan.map((u, i) => `  ${i + 1}. @${u.handle} ${wib(u.ts)} ${usdFmt(u.usd)} @ MC ${usdFmt(u.mcap)}${i > 0 ? ` (+${Math.round((u.ts - c.urutan[0]!.ts) / 1000)} dtk)` : ""}`).join("\n");
}

async function prosesKonfluensi(c: Konfluensi, klan: string, nAnggota: number): Promise<void> {
  const cfg = getConfig().klanElit;
  if (cfg.chains.length && !cfg.chains.includes(c.chain)) return;
  const pctAnggota = nAnggota ? Math.round((100 * c.urutan.length) / nAnggota) : 0;
  const tanda = cfg.lolosUji ? "" : "\n⚠️ Sinyal ini BELUM lolos uji backtest (lihat docs/riset/hasil-klan.md) — pantau, jangan dianggap rekomendasi.";
  const side = bacaSideWallet().filter((s) => c.urutan.some((u) => u.handle === s.handle));
  const kepala = `👑 KLAN ELIT — ${c.urutan.length} anggota ${klan} beli $${c.symbol ?? c.ca.slice(0, 8)} (${c.chain}) dalam ${cfg.jendelaMenit} mnt`;
  const badan = `${barisUrutan(c)}\n` +
    `Anggota ikut: ${c.urutan.length}/${nAnggota} (${pctAnggota}%) | umur token ${c.umurJam === null ? "?" : c.umurJam.toFixed(1)} j | MC saat anggota ke-${c.urutan.length}: ${usdFmt(c.mcap)}` +
    (side.length ? `\nSide wallet terpantau: ${side.map((s) => `${s.side.slice(0, 10)}…(@${s.handle})`).join(", ")}` : "");

  // Token: dari DB, atau ambil pasangan DexScreener sekali
  let token = getTokenByAddress(c.chain, c.ca);
  if (!token) {
    try { const pairs = await fetchPairsForTokens(c.chain as Chain, [c.ca]); if (pairs[0]) token = upsertToken({ ...pairs[0], source: "klanelit" }); } catch { /* lanjut */ }
  }
  if (!token) token = upsertToken({ chain: c.chain as Chain, address: c.ca, symbol: c.symbol ?? undefined, mcapUsd: c.mcap ?? undefined, source: "klanelit" });

  const posisiLain = posisiKe();
  const mcap = c.mcap ?? token?.mcap_usd ?? null;
  const alasanLewat = !token || !(token.price_usd && token.price_usd > 0) ? "harga token belum ada di DB/DexScreener"
    : mcap && mcap > cfg.mcapMaksUsd ? `mcap ${usdFmt(mcap)} > batas ${usdFmt(cfg.mcapMaksUsd)}`
    : posisiLain.length >= cfg.maksPosisi ? `sudah ${posisiLain.length} posisi KE terbuka (maks ${cfg.maksPosisi})`
    : null;

  const ekor = `\n\`${c.ca}\`\nhttps://gmgn.ai/${gmgnPath(c.chain)}/token/${REF_GMGN}_${c.ca}${tanda}`;
  if (alasanLewat) { const t = `${kepala}\n${badan}\n⚪ Paper DILEWATI: ${alasanLewat}.${ekor}`; logger.info(t); notify(t); notifySinyal(t); return; }

  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_KE", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: cfg.slPct, slStrukturalPrice: null, tps: [],
    // `alasanLewat` di atas sudah menjamin token ada dan price_usd > 0 (TS tidak bisa menyempitkan lewat variabel itu).
    trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token!.price_usd!,
    catatan: [`Varian KE (klan ${klan}): konfluensi ${c.urutan.length} anggota dalam ${cfg.jendelaMenit} mnt — ${c.urutan.map((u) => "@" + u.handle).join(", ")}. TP1 +${cfg.tp1Pct}% jual ${Math.round(cfg.porsiTp1 * 100)}%, sisa trailing ${trailingStandarPct()}% lantai impas; SL −${cfg.slPct}%; time stop ${cfg.timeStopMenit} mnt; keluar bila anggota/side wallet menjual.`],
  };
  const pos = await bukaPosisiUji(token!, plan, KODE_KE, undefined, c.harga ?? undefined);
  if (!pos) { const t = `${kepala}\n${badan}\n⚪ bukaPosisiUji tidak membuka posisi.${ekor}`; logger.info(t); notify(t); notifySinyal(t); return; }
  kvSet(`varian_posisi_${pos.id}`, KODE_KE);
  kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_KE, timeStopMenit: cfg.timeStopMenit, minNaikPct: cfg.minNaikPct, trailingSetelahTp: 0, lantaiProfitPct: 0 });
  const cat: CatatanKe = { ca: c.ca, chain: c.chain, symbol: token!.symbol ?? c.symbol, anggota: c.urutan.map((u) => u.handle), k: c.urutan.length, masuk: Date.now(), klan };
  kvSetJson(`klanelit_pos_${pos.id}`, cat);
  const teks = `${kepala}\n${badan}\n📝 Posisi PAPER #${pos.id} $${modal} — TP1 +${cfg.tp1Pct}% jual ${Math.round(cfg.porsiTp1 * 100)}%, sisa trailing ${trailingStandarPct()}%; SL −${cfg.slPct}%; keluar bila anggota/side wallet menjual.${ekor}`;
  notify(teks); notifySinyal(teks);
}

async function kartuKeluar(pos: PositionRow, cat: CatatanKe, jualAnggota: EventKlan[], jualSide: Array<{ side: string; handle: string; usd: number; ts: number }>): Promise<void> {
  const cfg = getConfig().klanElit;
  const token = getTokenById(pos.token_id);
  const harga = token ? await hargaKini(token) : null;
  const naikPct = harga && pos.avg_entry_price ? ((harga - pos.avg_entry_price) / pos.avg_entry_price) * 100 : null;
  const sym = cat.symbol ?? token?.symbol ?? "?";
  const rincian = [
    ...jualAnggota.map((e) => `  • @${e.handle} JUAL ${usdFmt(e.usd)}${e.sisaUsd !== null ? ` (sisa posisi dia ${usdFmt(e.sisaUsd)})` : ""} ${wib(e.ts)}`),
    ...jualSide.map((s) => `  • SIDE WALLET ${s.side.slice(0, 12)}… (terkait @${s.handle}) JUAL ${usdFmt(s.usd)} ${wib(s.ts)} — wallet utama belum terlihat menjual`),
  ].join("\n");
  const kepala = `👑 KLAN KELUAR — $${sym} (${cat.chain}): ${jualAnggota.length ? `${jualAnggota.length} anggota` : ""}${jualAnggota.length && jualSide.length ? " + " : ""}${jualSide.length ? `${jualSide.length} side wallet` : ""} menjual`;
  const ekor = `\n\`${cat.ca}\`\nhttps://gmgn.ai/${gmgnPath(cat.chain)}/token/${REF_GMGN}_${cat.ca}`;
  if (!cfg.ikutKeluar || !harga) {
    const t = `${kepala}\n${rincian}\n${harga ? `Harga sekarang ${naikPct === null ? "?" : (naikPct >= 0 ? "+" : "") + naikPct.toFixed(0)}% dari masuk kita — posisi paper #${pos.id} DITAHAN (ikutKeluar mati).` : "Harga tidak terbaca — posisi ditahan, dicoba lagi tick berikut."}${ekor}`;
    notify(t); notifySinyal(t); return;
  }
  executeSell(pos, null, harga, 1, `KLANELIT: ${jualAnggota.map((e) => "@" + e.handle).join(", ") || "side wallet"} menjual — ikut keluar`);
  cancelPendingForPosition(pos.id);
  finishPosition(pos.id, "CLOSED", "KlanElit: anggota/side wallet menjual — ikut keluar penuh");
  const t = `${kepala}\n${rincian}\n🚪 Posisi paper #${pos.id} ditutup di ${naikPct === null ? "?" : (naikPct >= 0 ? "+" : "") + naikPct.toFixed(0)}%.${ekor}`;
  notify(t); notifySinyal(t);
}

// ───────────────────────────── ringkasan /klan ─────────────────────────────

export function ringkasKlanElit(): string {
  const cfg = getConfig().klanElit;
  const { klan, anggota, tambahan } = daftarAnggota();
  const pantau = new Set<string>([...anggota, ...tambahan]);
  const baris: string[] = [
    `👑 KLAN ELIT ${cfg.aktif ? "aktif" : "mati"} — klan "${klan || "?"}" (${anggota.size} anggota) + ${tambahan.size} handle tambahan pemilik`,
    `Pemicu: ${cfg.k} anggota berbeda / ${cfg.jendelaMenit} mnt, umur token ≤ ${cfg.umurMaksJam} j, mcap ≤ ${usdFmt(cfg.mcapMaksUsd)}, chain ${cfg.chains.join("/") || "semua"}`,
    cfg.lolosUji ? "Status uji: sel ini LOLOS backtest (hasil-klan.md)" : "⚠️ Status uji: BELUM ada sel yang lolos — kartu hanya untuk dipantau",
  ];
  const ev = ambilEventKlan(24 * 60);
  const konf = deteksiKonfluensi(ev, pantau, cfg.k, cfg.jendelaMenit, cfg.umurMaksJam);
  baris.push(`\nKonfluensi 24 jam terakhir: ${konf.length}`);
  for (const c of konf.slice(-8).reverse()) baris.push(`• $${c.symbol ?? c.ca.slice(0, 8)} ${c.chain} — ${c.urutan.length} anggota ${wib(c.tPicu)} @ MC ${usdFmt(c.mcap)} (${c.urutan.map((u) => "@" + u.handle).join(", ")})`);
  // posisi sekarang: token yang masih dipegang ≥2 anggota
  const pegang = new Map<string, { sym: string | null; chain: string; ca: string; handles: Set<string>; mcap: number | null }>();
  for (const e of ev) {
    if (!pantau.has(e.handle)) continue;
    const k = `${e.chain}|${e.ca}`;
    if (!pegang.has(k)) pegang.set(k, { sym: e.symbol, chain: e.chain, ca: e.ca, handles: new Set(), mcap: e.mcap });
    const g = pegang.get(k)!;
    if (e.tipe === "buy") g.handles.add(e.handle);
    else if (e.tutup === true || (e.sisaUsd !== null && e.sisaUsd <= 50)) g.handles.delete(e.handle);
    if (e.mcap) g.mcap = e.mcap;
  }
  const masih = [...pegang.values()].filter((g) => g.handles.size >= 2).sort((a, b) => b.handles.size - a.handles.size);
  baris.push(`\nMasih dipegang ≥2 anggota (24 j): ${masih.length}`);
  for (const g of masih.slice(0, 10)) baris.push(`• $${g.sym ?? g.ca.slice(0, 8)} ${g.chain} — ${g.handles.size} anggota (${[...g.handles].slice(0, 5).join(", ")}) MC ${usdFmt(g.mcap)}\n  ${g.ca}`);
  for (const { pos, cat } of posisiKe()) baris.push(`📝 paper #${pos.id} $${cat.symbol ?? "?"} ${cat.chain} — ${cat.k} anggota (${cat.anggota.join(", ")}), masuk ${wib(cat.masuk)}`);
  const side = bacaSideWallet();
  if (side.length) baris.push(`\nSide wallet terdeteksi: ${side.length} — ${side.slice(0, 5).map((s) => `${s.side.slice(0, 10)}…(@${s.handle}, ${s.nToken} token)`).join(", ")}`);
  return baris.join("\n");
}
