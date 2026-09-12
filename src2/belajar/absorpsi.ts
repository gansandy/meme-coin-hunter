// ABSORPSI SESUDAH DISTRIBUSI (user 12 Sep 2026, $ALLINU/RugDalio: "pada waktu di bawah itu harga tidak turun padahal banyak yang
// jual di bawah — itu bagus, yang model begini kalau ada wajib kamu beritahu"). PDF Mage: price response = Δharga / net flow;
// net sell besar tapi harga turun sedikit = absorption → kandidat gelombang berikutnya, apalagi bila KOL mulai masuk lagi.
//
// Deteksi memakai token_snapshots (kini per menit untuk token ber-alert KOL 24 jam, lihat pengamatan.refreshPanasTick) supaya
// berlaku di SEMUA chain termasuk Solana (yang belum punya mikro per menit). Syarat (config absorpsi.*):
//   1. sudah turun: harga kini ≤ (1 − turunMinPct) × puncak 24 jam
//   2. tekanan jual nyata: sells1h ≥ minJual1j dan sells1h ≥ rasioJualBeli × buys1h
//   3. harga bertahan: rentang jendelaMenit ≤ rentangMaksPct dan harga akhir ≥ (1 − turunJendelaMaksPct) × harga awal jendela
//   4. holder tidak turun, likuiditas tidak anjlok (≥ 80 % dari 2 jam lalu)
//   5. penguat (bila ada mikro 1 mnt, RH/BSC): net jual ≥ 2 % likuiditas tapi harga turun < 5 % → "absorpsi terukur"
// Hasil: kartu ke chat sinyal + Telegram (dedup jedaJam/token), catatSinyal sumber "absorpsi" (hasil 1/6/24 jam otomatis),
// masuk watchlist runner tier 1, dan jadi kandidat agen saran.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { lantaiMoonbagPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import type { TradePlan } from "../dagang/strategi.js";
import { kualitasWalletToken } from "./walletKonfirmasi.js";
import { catatSinyal } from "./sinyal.js";
import { pantauTokenManual } from "./cekToken.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const usdK = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

export interface HasilAbsorpsi {
  tokenId: number; ok: boolean; alasan: string[];
  drawdownPct: number | null; rentangPct: number | null; perubahanPct: number | null; sells1h: number | null; buys1h: number | null;
  holder0: number | null; holder1: number | null; liqPct: number | null; mikro: { netJualPctLiq: number; turunPct: number } | null;
}

/** Nilai satu token (murni dari DB). */
export function nilaiAbsorpsi(tokenId: number, now = Date.now()): HasilAbsorpsi {
  const cfg = getConfig().absorpsi;
  const db = getDb();
  const out: HasilAbsorpsi = { tokenId, ok: false, alasan: [], drawdownPct: null, rentangPct: null, perubahanPct: null, sells1h: null, buys1h: null, holder0: null, holder1: null, liqPct: null, mikro: null };
  const snap = db.prepare("SELECT ts, price_usd p, holder_count h, buys1h b, sells1h s, liquidity_usd l, vol1h_usd v FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, now - 24 * 3600e3, now) as Array<{ ts: number; p: number; h: number | null; b: number | null; s: number | null; l: number | null; v: number | null }>;
  if (snap.length < 6) { out.alasan.push("snapshot < 6"); return out; }
  const akhir = snap[snap.length - 1]!;
  if (now - akhir.ts > 20 * 60e3) { out.alasan.push("snapshot terakhir > 20 mnt"); return out; }
  const puncak = Math.max(...snap.map((s) => s.p));
  out.drawdownPct = Math.round((1 - akhir.p / puncak) * 100);
  const jendela = snap.filter((s) => s.ts >= now - cfg.jendelaMenit * 60e3);
  if (jendela.length < 4) { out.alasan.push(`titik jendela ${jendela.length} < 4`); return out; }
  const hi = Math.max(...jendela.map((s) => s.p)), lo = Math.min(...jendela.map((s) => s.p));
  out.rentangPct = Math.round((hi / lo - 1) * 100);
  out.perubahanPct = Math.round((akhir.p / jendela[0]!.p - 1) * 100);
  out.sells1h = akhir.s; out.buys1h = akhir.b;
  const duaJam = snap.filter((s) => s.ts >= now - 2 * 3600e3);
  out.holder0 = duaJam.find((s) => s.h)?.h ?? null; out.holder1 = akhir.h ?? null;
  const liq0 = duaJam.find((s) => s.l)?.l ?? null; out.liqPct = liq0 && akhir.l ? Math.round((akhir.l / liq0) * 100) : null;
  // mikro (RH/BSC): net jual vs likuiditas vs perubahan harga 60 mnt
  const mk = db.prepare("SELECT harga, liq_usd, beli_usd, jual_usd FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? AND harga > 0 ORDER BY ts").all(tokenId, now - 60 * 60e3, now) as Array<{ harga: number; liq_usd: number | null; beli_usd: number | null; jual_usd: number | null }>;
  if (mk.length >= 15) {
    const beli = mk.reduce((a, r) => a + (r.beli_usd ?? 0), 0), jual = mk.reduce((a, r) => a + (r.jual_usd ?? 0), 0);
    const liq = mk[mk.length - 1]!.liq_usd ?? akhir.l ?? 0;
    if (liq > 0) out.mikro = { netJualPctLiq: Math.round(((jual - beli) / liq) * 1000) / 10, turunPct: Math.round((1 - mk[mk.length - 1]!.harga / mk[0]!.harga) * 100) };
  }
  // syarat
  if (out.drawdownPct < cfg.turunMinPct) out.alasan.push(`baru turun ${out.drawdownPct}% dari puncak (min ${cfg.turunMinPct}%)`);
  if (out.drawdownPct > cfg.turunMaksPct) out.alasan.push(`turun ${out.drawdownPct}% dari puncak — bangkai, bukan absorpsi`);
  if ((akhir.v ?? 0) < cfg.volMin1jUsd) out.alasan.push(`volume 1 jam ${Math.round(akhir.v ?? 0)} < ${cfg.volMin1jUsd}`);
  if ((akhir.l ?? 0) < cfg.liqMinUsd) out.alasan.push(`likuiditas ${Math.round(akhir.l ?? 0)} < ${cfg.liqMinUsd}`);
  if (cfg.butuhKolBeliJam > 0) {
    const t = getTokenById(tokenId);
    const kol = t ? db.prepare("SELECT 1 FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ? LIMIT 1").get(t.address, now - cfg.butuhKolBeliJam * 3600e3) : null;
    if (!kol) out.alasan.push(`belum ada KOL beli dalam ${cfg.butuhKolBeliJam} jam`);
  }
  const s1 = akhir.s ?? 0, b1 = akhir.b ?? 0;
  if (s1 < cfg.minJual1j || s1 < cfg.rasioJualBeli * b1) out.alasan.push(`tekanan jual belum nyata (jual1j ${s1}, beli1j ${b1})`);
  if (out.rentangPct > cfg.rentangMaksPct) out.alasan.push(`harga tidak tertahan (rentang ${out.rentangPct}% > ${cfg.rentangMaksPct}%)`);
  if (out.perubahanPct < -cfg.turunJendelaMaksPct) out.alasan.push(`harga masih turun ${out.perubahanPct}% dalam jendela`);
  if (out.holder0 !== null && out.holder1 !== null && out.holder1 < out.holder0 * 0.98) out.alasan.push(`holder turun ${out.holder0}→${out.holder1}`);
  if (out.liqPct !== null && out.liqPct < 80) out.alasan.push(`likuiditas tinggal ${out.liqPct}% dari 2 jam lalu`);
  if (out.mikro && out.mikro.netJualPctLiq >= 2 && out.mikro.turunPct >= 5) out.alasan.push(`mikro: net jual ${out.mikro.netJualPctLiq}% liq, harga turun ${out.mikro.turunPct}% (tidak diserap)`);
  out.ok = out.alasan.length === 0;
  return out;
}

export const KODE_AB = "AB";
export interface BuktiAkumulasi { n: number; daftar: string[]; holder: string | null; kolMenambah: string | null; walletMenambah: string | null; arusBalik: string | null }
/** Akumulasi terkonfirmasi? Bukti dari DB: holder naik, KOL menambah, wallet dikenal menambah (walletQ), arus berbalik. */
export function buktiAkumulasi(t: TokenRow, h: HasilAbsorpsi, now = Date.now()): BuktiAkumulasi {
  const cfg = getConfig().absorpsi.ab;
  const db = getDb();
  const out: BuktiAkumulasi = { n: 0, daftar: [], holder: null, kolMenambah: null, walletMenambah: null, arusBalik: null };
  if (h.holder0 !== null && h.holder1 !== null && h.holder0 > 0 && h.holder1 >= h.holder0 * (1 + cfg.holderNaikPct / 100)) { out.holder = `holder ${h.holder0}→${h.holder1} (+${Math.round((h.holder1 / h.holder0 - 1) * 100)}%)`; out.daftar.push(out.holder); }
  const kol = db.prepare("SELECT handle, count(*) n, max(pada) terakhir FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ? GROUP BY handle HAVING n >= 2 AND terakhir > ? ORDER BY terakhir DESC LIMIT 3").all(t.address, now - 24 * 3600e3, now - 3 * 3600e3) as Array<{ handle: string; n: number }>;
  if (kol.length) { out.kolMenambah = kol.map((k) => `${k.handle} ${k.n}×`).join(", "); out.daftar.push(`KOL menambah: ${out.kolMenambah}`); }
  try { const wq = kualitasWalletToken(t.id, now); const rep = wq.repeatBuyers.filter((r) => r.menambah); if (rep.length) { out.walletMenambah = `${rep.length} wallet dikenal menambah${wq.skor !== null ? ` (walletQ ${wq.skor})` : ""}`; out.daftar.push(out.walletMenambah); } } catch { /* stub */ }
  if ((h.buys1h ?? 0) >= (h.sells1h ?? 0) && (h.buys1h ?? 0) > 0) { out.arusBalik = `arus berbalik: beli1j ${h.buys1h} ≥ jual1j ${h.sells1h}`; out.daftar.push(out.arusBalik); }
  out.n = out.daftar.length;
  return out;
}

/** Buka posisi paper AB. Kunci per token kunciJam, maks maksPosisi terbuka. h boleh null (pemicu alert tanpa penilaian absorpsi). */
export async function bukaPosisiAB(t: TokenRow, h: HasilAbsorpsi | null, b: BuktiAkumulasi, now: number, hargaTrader?: number): Promise<number | null> {
  const cfg = getConfig().absorpsi.ab;
  if (!cfg.aktif || !cfg.chains.includes(t.chain)) return null;
  const kunci = `uji_${KODE_AB}_${t.id}`;
  if (now - Number(kvGet(kunci) ?? 0) < cfg.kunciJam * 3600e3) return null;
  const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_AB).length;
  if (buka >= cfg.maksPosisi) { logger.info(`AB lewat $${t.symbol ?? "?"}: slot penuh (${buka}/${cfg.maksPosisi})`); return null; }
  if (!(t.price_usd && t.price_usd > 0)) return null;
  kvSet(kunci, String(now));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${KODE_AB}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: cfg.slPct, slStrukturalPrice: null,
    tps: tpsStandar(t.chain),
    trailingPct: trailingStandarPct(), expiresAtMs: now + 3600e3, hargaSaatRencana: t.price_usd,
    catatan: [`Varian AB: ${h ? `absorpsi (−${h.drawdownPct}% dari puncak 24j, jual1j ${h.sells1h} vs beli1j ${h.buys1h}, rentang ${h.rentangPct}%) + ` : ""}akumulasi (${b.daftar.join("; ")}). SL −${cfg.slPct}% (dasar jebol), TP baku, time stop ${cfg.timeStopMenit} mnt.`],
  };
  const pos = await bukaPosisiUji(t, plan, KODE_AB, undefined, hargaTrader);
  if (!pos) return null;
  kvSet(`varian_posisi_${pos.id}`, KODE_AB);
  kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_AB, timeStopMenit: cfg.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() });
  kvSetJson(`ab_bukti_${pos.id}`, { absorpsi: h, akumulasi: b, pada: now });
  return pos.id;
}

/** Job 5 mnt: periksa token ber-alert KOL 24 jam (+ posisi terbuka), kirim kartu bila absorpsi terpenuhi. */
export async function absorpsiTick(): Promise<void> {
  const cfg = getConfig().absorpsi;
  if (!cfg.aktif) return;
  const db = getDb();
  const now = Date.now();
  const kandidat = db.prepare(`SELECT DISTINCT t.id FROM tokens t JOIN kol_alert a ON lower(a.ca) = lower(t.address) AND (a.chain IS NULL OR a.chain = t.chain)
    WHERE a.pada > ? AND a.arah = 'beli' AND t.status <> 'RUGGED' AND t.mcap_usd IS NOT NULL AND t.mcap_usd BETWEEN ? AND ?`).all(now - 24 * 3600e3, cfg.mcapMinUsd, cfg.mcapMaksUsd) as Array<{ id: number }>;
  let nOk = 0, nDinilai = 0;
  for (const { id } of kandidat.slice(0, 400)) {
    const h = nilaiAbsorpsi(id, now);
    if (h.alasan[0]?.startsWith("snapshot")) continue;
    nDinilai++;
    if (!h.ok) continue;
    nOk++;
    const kunci = `absorpsi_kirim_${id}`;
    if (now - Number(kvGet(kunci) ?? 0) < cfg.jedaJam * 3600e3) continue;
    kvSet(kunci, String(now));
    const t = getTokenById(id); if (!t) continue;
    const kol = db.prepare("SELECT handle, arah, size_usd, pada FROM kol_alert WHERE lower(ca) = lower(?) AND pada > ? ORDER BY pada DESC LIMIT 6").all(t.address, now - 3 * 3600e3) as Array<{ handle: string; arah: string; size_usd: number | null; pada: number }>;
    const kolTeks = kol.length ? kol.map((k) => `${k.handle} ${k.arah} ${usdK(k.size_usd)}`).join(", ") : "belum ada 3 jam terakhir";
    // AKUMULASI TERKONFIRMASI → varian AB membuka posisi paper (user 12 Sep 2026)
    const bukti = buktiAkumulasi(t, h, now);
    const minBukti = getConfig().absorpsi.ab.minBukti;
    let posAb: number | null = null;
    if (bukti.n >= minBukti && getConfig().absorpsi.ab.dariAbsorpsi) { try { posAb = await bukaPosisiAB(t, h, bukti, now); } catch (err) { logger.warn({ err: String(err) }, "AB gagal membuka"); } }
    const teksAkum = bukti.n ? `Akumulasi: ${bukti.daftar.join("; ")}${posAb ? `\n🎯 Varian AB membuka posisi paper #${posAb} (absorpsi + akumulasi terkonfirmasi)` : bukti.n < minBukti ? ` — bukti ${bukti.n}/${minBukti}, belum masuk` : ""}` : "Akumulasi belum terkonfirmasi — pantau: tunggu KOL/holder menambah di harga ini";
    try { catatSinyal({ tokenId: id, sumber: "absorpsi", kekuatan: h.drawdownPct, detail: `dd ${h.drawdownPct}% jual1j ${h.sells1h} beli1j ${h.buys1h} rentang ${h.rentangPct}%` }); } catch { /* opsional */ }
    try { await pantauTokenManual(t.address, t.chain, "absorpsi"); } catch { /* chain di luar watchlist */ }
    const teks = `🧲 ABSORPSI $${t.symbol ?? "?"} (${t.chain}) — harga tertahan padahal banyak yang jual.\n` +
      `MC ${usdK(t.mcap_usd)} (−${h.drawdownPct}% dari puncak 24 jam) · 1 jam: jual ${h.sells1h} vs beli ${h.buys1h} · harga ${h.perubahanPct! >= 0 ? "+" : ""}${h.perubahanPct}% dalam ${cfg.jendelaMenit} mnt (rentang ${h.rentangPct}%)` +
      `${h.holder0 !== null && h.holder1 !== null ? ` · holder ${h.holder0}→${h.holder1}` : ""}${h.liqPct !== null ? ` · liq ${h.liqPct}% dari 2 jam lalu` : ""}` +
      `${h.mikro ? `\nMikro: net jual ${h.mikro.netJualPctLiq}% likuiditas, harga hanya turun ${h.mikro.turunPct}% → diserap` : ""}\n` +
      `KOL 3 jam terakhir: ${kolTeks}\n${teksAkum}\n\`${t.address}\`\nhttps://gmgn.ai/${gmgnPath(t.chain)}/token/${t.address}`;
    notify(teks); notifySinyal(teks);
  }
  if (nDinilai) logger.info(`absorpsi: ${nDinilai} token dinilai, ${nOk} memenuhi`);
}

/**
 * AB v3 — pemicu ALERT BELI KOL (user 12 Sep 2026: "salah satunya harus ada KOL… jika KOL makin banyak bisa jadi runner").
 * Backtest 14 hari (686 alert dengan snapshot ≤30 mnt): alert + holder naik ≥3 %/2 jam → 57 % ≥1,8× (mcap ≤ $1 jt), win 55 %,
 * exit 1,25/$; semua alert 36 %. Dip dan absorpsi mikro dicatat sebagai keterangan (bukan syarat). Dipanggil fire-and-forget.
 */
export async function abDariAlert(t: TokenRow, handle: string, inti: boolean, hargaTrader?: number): Promise<number | null> {
  const cfg = getConfig().absorpsi.ab;
  if (!cfg.aktif || !cfg.chains.includes(t.chain)) return null;
  if (cfg.hanyaInti && !inti) return null;
  if ((t.mcap_usd ?? 0) > cfg.mcapMaksUsd) return null;
  const now = Date.now();
  const db = getDb();
  const snap = db.prepare("SELECT ts, holder_count h, price_usd p, buys1h b, sells1h s FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(t.id, now - 2 * 3600e3, now) as Array<{ ts: number; h: number | null; p: number | null; b: number | null; s: number | null }>;
  const dgHolder = snap.filter((x) => x.h);
  if (dgHolder.length < 2) return null;                                   // belum ada dua titik holder dalam 2 jam
  const h0 = dgHolder[0]!.h!, h1 = dgHolder[dgHolder.length - 1]!.h!;
  const holderNaik = h0 > 0 && h1 >= h0 * (1 + cfg.holderNaikPct / 100);
  const bukti: BuktiAkumulasi = { n: 0, daftar: [], holder: null, kolMenambah: null, walletMenambah: null, arusBalik: null };
  if (!holderNaik) return null;
  bukti.holder = `holder ${h0}→${h1} (+${Math.round((h1 / h0 - 1) * 100)}% dalam 2 jam)`; bukti.daftar.push(bukti.holder);
  bukti.kolMenambah = `alert beli @${handle}${inti ? " (inti)" : ""}`; bukti.daftar.push(bukti.kolMenambah);
  const nKol6 = (db.prepare("SELECT count(DISTINCT lower(handle)) n FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ?").get(t.address, now - 6 * 3600e3) as { n: number }).n;
  if (nKol6 >= 2) bukti.daftar.push(`${nKol6} KOL unik beli dalam 6 jam`);
  let h: HasilAbsorpsi | null = null;
  try { h = nilaiAbsorpsi(t.id, now); if (h.drawdownPct !== null && h.drawdownPct >= 30) bukti.daftar.push(`dip −${h.drawdownPct}% dari puncak 24 jam`); if (h.mikro && h.mikro.netJualPctLiq >= 2 && h.mikro.turunPct < 5) bukti.daftar.push(`absorpsi mikro: net jual ${h.mikro.netJualPctLiq}% liq, harga turun ${h.mikro.turunPct}%`); } catch { h = null; }
  bukti.n = bukti.daftar.length;
  const posId = await bukaPosisiAB(t, null, bukti, now, hargaTrader);
  if (posId) notify(`🧲 AB masuk $${t.symbol ?? "?"} (${t.chain}) #${posId}: ${bukti.daftar.join("; ")}. MC ${usdK(t.mcap_usd)}. SL −${cfg.slPct}%, TP baku, time stop ${cfg.timeStopMenit} mnt.`);
  return posId;
}
