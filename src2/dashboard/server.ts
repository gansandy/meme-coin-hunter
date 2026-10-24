import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import {
  getTokenByAddress,
  getTokenById,
  listClosedPositions,
  listOpenPositions,
  listRecentProposals,
  setProposalStatus,
  getProposal,
} from "../db/repos.js";
import {
  daftarKeputusanLajur,
  daftarKeputusanTerbaru,
  daftarKeputusanToken,
  kesehatanTerbaru,
  ringkasanCorong,
  type KeputusanRow,
} from "../db/keputusanRepo.js";
import { listWalletFomo, parseBukti, statistikKeunggulan, statistikVerifikasi, strikePengikut, walletFomoTerpercaya, type BuktiWallet } from "../db/fomoWallet.js";
import { modeSekarang } from "../mesin/penilaian.js";
import { getSummary } from "../dagang/portofolio.js";
import { activateProposal } from "../dagang/posisi.js";
import { jalankanPipa } from "../keputusan/pipa.js";
import { papanSinyal } from "../belajar/sinyal.js";
import { chainSah, formatTeksCekV2, kumpulkanCekTokenRinci, pantauTokenManual, pecahTeksTelegram, statusKolektorMikro, type ObjekCek } from "../belajar/cekToken.js";
import { AKSI_KARTU, SARING_KARTU, daftarKartu, type SaringKartu } from "../belajar/kartuLog.js";
import { statusPembeliCa, type StatusPembeli } from "../belajar/statusPembeli.js";
import { dengarSiaran } from "../util/siaran.js";
import { bacaSosialCache, cekSosialToken } from "../belajar/sosialToken.js";
import { beliTerakhirWallet, daftarWalletBagus, kumpulkanWalletGabungAsync, petaTraderId, pnl30Wallet, type WalletGabung } from "../belajar/walletBagus.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";
import { kunciCa } from "../pipa/identitas.js";
import { ringkasJob } from "../scheduler.js";
import { notifySinyal } from "../events.js";
import { kualitasWalletToken } from "../belajar/walletKonfirmasi.js";
import { thesisToken } from "../belajar/thesisKol.js";
import { narasiTerbaruUntukCa, ringkasanAlpha } from "../belajar/narasiAlpha.js";
import { jalankanSaranAlpha, saranTerakhir } from "../belajar/saranAlpha.js";
import { skorMasukToken } from "../belajar/runnerWatch.js";
import { ringkasKomponenMasuk } from "../runner/skorMasuk.js";
import { logger } from "../util/logger.js";
import { grafikToken, rentangSah, validasiToken, RENTANG } from "./grafik.js";
import { daftarPantauan, daftarPantauanCache, hapusPantauan, tambahPantauan } from "./pantauan.js";
import { AWALAN_LUAR, pasangApiLuar } from "./apiLuar.js";
import { pencariLogo } from "../belajar/logoToken.js";

// ============================================================================
// DASHBOARD v2 — hanya yang dipakai bot v2 (dibersihkan 10 Sep 2026).
//
// Dibuang: tab "Bayangan vs Lama" (/api/v2/banding — membandingkan keputusan v2
// dengan status yang ditetapkan sistem v1; sistem v1 sudah tidak ada) dan semua
// jejak Dewan AI (suara model di checklist, catatan kv dewan_proposal_<id>).
// Ditambah: posisi LIVE, hasil per varian, wallet FW (terpercaya/kandidat/blokir),
// mikrostruktur, dan tempat untuk "agen pembaca" (/api/v2/agen).
// ============================================================================

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mulaiPada = Date.now();

function ringkasKeputusan(k: KeputusanRow) {
  const t = getTokenById(k.token_id);
  const jejak = JSON.parse(k.jejak_json) as {
    gerbang: unknown[]; bendera: string[]; jalur: string; lajur?: string;
  };
  return {
    id: k.id,
    tokenId: k.token_id,
    pada: k.pada,
    mode: k.mode,
    hasil: k.hasil,
    gerbangPenahan: k.gerbang_penahan,
    skor: k.skor,
    persona: k.persona,
    jalur: jejak.jalur,
    lajur: jejak.lajur ?? "NORMAL",
    bendera: jejak.bendera,
    gerbang: jejak.gerbang,
    fakta: k.fakta_json ? JSON.parse(k.fakta_json) : null,
    cobaLagiPada: k.coba_lagi_pada,
    token: t ? { symbol: t.symbol, name: t.name, chain: t.chain, address: t.address, status: t.status, rejectReason: t.reject_reason, lastScore: t.last_score, mcap: t.mcap_usd, likuiditas: t.liquidity_usd, vol1h: t.vol1h_usd, pairCreatedAt: t.pair_created_at } : null,
  };
}

// Perbandingan waktu-tetap agar panjang/isi password tidak bocor lewat waktu respons
function samaAman(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------- hasil per varian (paper) ----------
interface BarisVarian { varian: string; chain: string; n: number; menang: number; pnl: number; modal: number }
function hasilVarian(sejak: number): { ditutup: BarisVarian[]; terbuka: Array<{ varian: string; chain: string; n: number }> } {
  const db = getDb();
  // Posisi tanpa kv varian_posisi_<id> = posisi proposal biasa (pipa) → "proposal".
  const ditutup = db.prepare(
    `SELECT COALESCE(kv.value, 'proposal') AS varian, t.chain, COUNT(*) AS n,
            SUM(CASE WHEN p.realized_pnl_usd > 0 THEN 1 ELSE 0 END) AS menang,
            COALESCE(SUM(p.realized_pnl_usd), 0) AS pnl, COALESCE(SUM(p.invested_usd), 0) AS modal
     FROM positions p
     LEFT JOIN kv ON kv.key = 'varian_posisi_' || p.id
     JOIN tokens t ON t.id = p.token_id
     WHERE p.status != 'OPEN' AND p.status != 'CANCELLED' AND p.opened_at >= ? AND (p.invested_usd > 0 OR p.status = 'RUG')
     GROUP BY varian, t.chain ORDER BY varian, t.chain`,
  ).all(sejak) as BarisVarian[];
  const terbuka = db.prepare(
    `SELECT COALESCE(kv.value, 'proposal') AS varian, t.chain, COUNT(*) AS n
     FROM positions p LEFT JOIN kv ON kv.key = 'varian_posisi_' || p.id JOIN tokens t ON t.id = p.token_id
     WHERE p.status = 'OPEN' GROUP BY varian, t.chain`,
  ).all() as Array<{ varian: string; chain: string; n: number }>;
  return { ditutup, terbuka };
}

// ---------- wallet FW: terpercaya / kandidat / blokir ----------
/** PENANDA SCAM (pemilik 23 Sep 2026: "usulmu benar"): token yang MASUK ke wallet trader terpantau tanpa event Swap = dikirim,
 *  bukan dibeli (trik membuat KOL tampak memegang token). Dikelompokkan per token: berapa wallet KOL berbeda dikirimi, siapa saja,
 *  dan apakah ada KOL yang kemudian BENAR-BENAR membeli token yang sama (pembeda kiriman alokasi sah vs dusting). Solana + Robinhood. */
function tokenDikirimTanpaBeli(jam: number) {
  const sejak = Date.now() - jam * 3600e3;
  const rows = getDb().prepare(
    `SELECT chain, token_address, COUNT(DISTINCT wallet) n_wallet, COUNT(*) n_kirim, GROUP_CONCAT(DISTINCT handle) handle, MIN(ts) pertama, MAX(ts) terakhir,
            (SELECT COUNT(DISTINCT b.wallet) FROM fomo_wallet_tx b WHERE b.chain = k.chain AND b.token_address = k.token_address AND b.verifikasi = 'beli') n_beli
       FROM fomo_wallet_tx k
      WHERE ts >= ? AND verifikasi LIKE 'tidak ada event Swap%' AND chain IN ('solana', 'robinhood')
      GROUP BY chain, token_address ORDER BY n_wallet DESC, terakhir DESC LIMIT 60`,
  ).all(sejak) as Array<{ chain: string; token_address: string; n_wallet: number; n_kirim: number; handle: string | null; pertama: number; terakhir: number; n_beli: number }>;
  return rows.map((r) => ({ ...r, symbol: getTokenByAddress(r.chain, r.token_address)?.symbol ?? null }));
}

function ringkasWalletFomo() {
  const cfg = getConfig();
  const handleBlokir = new Set(cfg.uji.handleBlokir.map((h) => h.toLowerCase()));
  const walletBlokir = new Set(cfg.fomoWallet.walletBlokir.map((w) => w.toLowerCase()));
  const traderInti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const terpercayaSet = new Set<number>();
  for (const chain of new Set(listWalletFomo().map((r) => r.chain))) {
    for (const r of walletFomoTerpercaya(chain, cfg.fomoWallet.minHits)) terpercayaSet.add(r.id);
  }
  const semua = listWalletFomo().map((r) => {
    let bukti: BuktiWallet[] = [];
    try { bukti = JSON.parse(r.bukti ?? "[]") as BuktiWallet[]; } catch { bukti = []; }
    const strike = strikePengikut(r.chain, r.wallet);
    const diblokir = walletBlokir.has(r.wallet.toLowerCase()) || handleBlokir.has(r.handle.toLowerCase());
    const status = diblokir ? "blokir" : strike >= 2 ? "pengikut" : terpercayaSet.has(r.id) ? "terpercaya" : "kandidat";
    return {
      id: r.id, handle: r.handle, chain: r.chain, wallet: r.wallet, hits: r.hits,
      firstSeen: r.first_seen, lastSeen: r.last_seen, status, strikePengikut: strike,
      traderInti: traderInti.has(r.handle.toLowerCase()),
      verifikasi: [...new Set(bukti.map((b) => b.verifikasi ?? "cocok-ukuran"))],
      buktiTerakhir: bukti.slice(-3).map((b) => ({ simbol: b.simbol, token: b.token, alertPada: b.alertPada, txPada: b.txPada, ukuranAlert: b.ukuranAlert, ukuranTx: b.ukuranTx, verifikasi: b.verifikasi ?? null })),
    };
  });
  // Simbol dicari per baris lewat getTokenByAddress (indeks UNIQUE(chain,address)); JOIN dengan
  // lower(t.address) memindai seluruh tabel tokens (>1 juta baris) — 78 dtk di DB produksi.
  const txTerbaru = (getDb().prepare(
    `SELECT id, chain, wallet, handle, token_address, tx_hash, ts, usd, alert_pada, posisi_id, verifikasi, harga_efektif
     FROM fomo_wallet_tx WHERE verifikasi = 'beli' AND chain IN ('solana', 'robinhood') ORDER BY ts DESC LIMIT 60`,
  ).all() as Array<Record<string, unknown> & { chain: string; token_address: string }>).map((x) => ({
    ...x, symbol: getTokenByAddress(x.chain, x.token_address)?.symbol ?? null,
  }));
  return {
    ringkas: {
      total: semua.length,
      terpercaya: semua.filter((w) => w.status === "terpercaya").length,
      kandidat: semua.filter((w) => w.status === "kandidat").length,
      pengikut: semua.filter((w) => w.status === "pengikut").length,
      blokir: semua.filter((w) => w.status === "blokir").length,
    },
    handleBlokir: [...handleBlokir],
    walletBlokir: [...walletBlokir],
    traderInti: [...traderInti],
    wallet: semua,
    txTerbaru,
    tokenDikirim: tokenDikirimTanpaBeli(72),
    verifikasi24j: statistikVerifikasi(24),
    keunggulan24j: statistikKeunggulan(24),
    tolakOnchain: Number(kvGet("fw_tolak_n") ?? 0),
  };
}

// ---------- mikrostruktur ----------
function ringkasMikro(jam: number) {
  const db = getDb();
  const sejak = Date.now() - jam * 3_600_000;
  const satuJam = Date.now() - 3_600_000;
  const daftar = db.prepare(
    `SELECT m.token_id AS tokenId, t.symbol, t.chain, t.address, COUNT(*) AS nMenit, MIN(m.ts) AS sejak, MAX(m.ts) AS terakhir,
            SUM(CASE WHEN m.ts >= ? THEN COALESCE(m.beli_usd, 0) ELSE 0 END) AS beli1j,
            SUM(CASE WHEN m.ts >= ? THEN COALESCE(m.jual_usd, 0) ELSE 0 END) AS jual1j,
            SUM(CASE WHEN m.ts >= ? THEN COALESCE(m.pembeli_baru, 0) ELSE 0 END) AS pembeliBaru1j,
            SUM(CASE WHEN m.ts >= ? THEN COALESCE(m.n_transfer, 0) ELSE 0 END) AS transfer1j,
            EXISTS(SELECT 1 FROM positions p WHERE p.token_id = m.token_id AND p.status = 'OPEN') AS posisiTerbuka
     FROM mikro_token m JOIN tokens t ON t.id = m.token_id
     WHERE m.ts >= ? GROUP BY m.token_id ORDER BY terakhir DESC LIMIT 80`,
  ).all(satuJam, satuJam, satuJam, satuJam, sejak) as Array<Record<string, unknown> & { tokenId: number }>;
  const terakhirStmt = db.prepare("SELECT ts, harga, sumber_harga, liq_usd, holders, pembeli_unik, penjual_unik, vault FROM mikro_token WHERE token_id = ? ORDER BY ts DESC LIMIT 1");
  return {
    jam,
    totalBaris: (db.prepare("SELECT COUNT(*) AS n FROM mikro_token WHERE ts >= ?").get(sejak) as { n: number }).n,
    token: daftar.map((d) => ({ ...d, terakhirBaris: terakhirStmt.get(d.tokenId) ?? null })),
  };
}

// ---------- Cek CA & Watchlist Runner (10 Sep 2026, rencana cari-runner §8) ----------
const adaTabel = (nama: string) => !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
const bacaJson = (s: string | null): unknown => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const sumberDariJson = (s: string | null): string[] => {
  const j = bacaJson(s);
  if (Array.isArray(j)) return j.map((x) => (typeof x === "string" ? x : String((x as { s?: string; sumber?: string }).s ?? (x as { sumber?: string }).sumber ?? "?")));
  if (j && typeof j === "object" && Array.isArray((j as { sumber?: unknown }).sumber)) return ((j as { sumber: unknown[] }).sumber).map(String);
  return [];
};
const CACHE_CEK_MS = 60_000;
/** Objek cek dari cache kv: tiap status sumber ditandai dariCache (data diambil saat objek dibuat, bukan sekarang). */
const tandaiDariCache = (cek: ObjekCek): ObjekCek => ({ ...cek, sumber: (cek.sumber ?? []).map((x) => ({ ...x, dariCache: true })) });
/** Rute /cek/…/sosial: objek cek tersimpan ≤ 10 mnt cukup untuk membaca tautan sosial (spek 3 Okt). */
const CACHE_CEK_SOSIAL_MS = 10 * 60_000;

/** Daftar watchlist runner: mikro_watch aktif + runner_kandidat terbaru per token + lintasan 10 titik runner_state_token. */
function daftarKandidatRunner() {
  const db = getDb();
  const kosong = { pada: Date.now(), ringkas: { total: 0, perState: {} as Record<string, number>, perChain: {} as Record<string, number>, perTier: {} as Record<string, number> }, token: [] as unknown[], kandidatTerbaru: [] as unknown[] };
  if (!adaTabel("mikro_watch")) return kosong;
  const rows = db.prepare(
    `SELECT w.token_id AS tokenId, w.chain, w.tier, w.sumber_json, w.prioritas, w.masuk_pada AS masukPada, w.diperbarui_pada AS diperbaruiPada, w.state_pra AS state, w.skor_terakhir AS skor,
            t.symbol, t.address, t.price_usd AS harga, t.mcap_usd AS mcap, t.liquidity_usd AS liq, t.holder_count AS holder, t.status,
            (SELECT COUNT(*) FROM mikro_token m WHERE m.token_id = w.token_id AND m.ts >= ?) AS menitData,
            (SELECT MAX(ts) FROM mikro_token m WHERE m.token_id = w.token_id) AS mikroTerakhir,
            EXISTS(SELECT 1 FROM positions p WHERE p.token_id = w.token_id AND p.status = 'OPEN') AS posisiTerbuka
     FROM mikro_watch w JOIN tokens t ON t.id = w.token_id
     WHERE w.keluar_pada IS NULL ORDER BY w.skor_terakhir DESC, w.prioritas DESC LIMIT 300`,
  ).all(Date.now() - 15 * 60_000) as Array<Record<string, unknown> & { tokenId: number; chain: string; tier: number; state: string; sumber_json: string | null }>;
  const qLintasan = adaTabel("runner_state_token") ? db.prepare("SELECT ts, skor_masuk AS skor, state_pra AS state FROM runner_state_token WHERE token_id = ? ORDER BY ts DESC LIMIT 10") : null;
  const qKandidat = adaTabel("runner_kandidat") ? db.prepare("SELECT id, dinilai_pada AS pada, state_dari AS dari, state_ke AS ke, skor, akselerasi, status, alasan_json, position_id AS positionId FROM runner_kandidat WHERE token_id = ? ORDER BY dinilai_pada DESC LIMIT 1") : null;
  const perState: Record<string, number> = {}; const perChain: Record<string, number> = {}; const perTier: Record<string, number> = {};
  const token = rows.map((r) => {
    perState[r.state] = (perState[r.state] ?? 0) + 1; perChain[r.chain] = (perChain[r.chain] ?? 0) + 1; perTier[String(r.tier)] = (perTier[String(r.tier)] ?? 0) + 1;
    const lintasan = qLintasan ? (qLintasan.all(r.tokenId) as Array<{ ts: number; skor: number | null; state: string | null }>).reverse() : [];
    const k = qKandidat ? (qKandidat.get(r.tokenId) as Record<string, unknown> | undefined) ?? null : null;
    const { sumber_json, ...sisa } = r;
    return { ...sisa, sumber: sumberDariJson(sumber_json), sumberJson: bacaJson(sumber_json), lintasan, kandidatTerakhir: k ? { ...k, alasan: bacaJson(k.alasan_json as string | null), alasan_json: undefined } : null };
  });
  const kandidatTerbaru = qKandidat ? db.prepare("SELECT id, token_id AS tokenId, chain, symbol, dinilai_pada AS pada, state_dari AS dari, state_ke AS ke, skor, akselerasi, status, tier, position_id AS positionId FROM runner_kandidat ORDER BY dinilai_pada DESC LIMIT 40").all() : [];
  return { pada: Date.now(), ringkas: { total: token.length, perState, perChain, perTier }, token, kandidatTerbaru };
}

function detailKandidatRunner(tokenId: number) {
  const db = getDb();
  const token = getTokenById(tokenId);
  if (!token) return null;
  let skor: ReturnType<typeof skorMasukToken> = null;
  try { skor = skorMasukToken(tokenId); } catch (err) { logger.warn({ err: String(err), tokenId }, "dashboard: skorMasukToken gagal"); }
  let wallet: ReturnType<typeof kualitasWalletToken> | null = null;
  try { wallet = kualitasWalletToken(tokenId); } catch { wallet = null; }
  let thesis: ReturnType<typeof thesisToken> | null = null;
  try { thesis = thesisToken(token.address, token.chain); } catch { thesis = null; }
  const deret = adaTabel("runner_state_token") ? (db.prepare("SELECT ts, harga, skor_masuk, skor_runner, state_pra, akselerasi_d5, akselerasi_d15, net5_usd, net15_usd, d15_pct, liq_tren_pct, swing_low, higher_low, reclaim, breakdown, menit_data FROM runner_state_token WHERE token_id = ? ORDER BY ts DESC LIMIT 60").all(tokenId) as Array<Record<string, unknown>>).reverse() : [];
  const kandidat = adaTabel("runner_kandidat") ? (db.prepare("SELECT id, dinilai_pada AS pada, state_dari AS dari, state_ke AS ke, skor, skor_15m_lalu AS skor15mLalu, akselerasi, harga, mcap, liq, holder, alasan_json, tier, status, position_id AS positionId FROM runner_kandidat WHERE token_id = ? ORDER BY dinilai_pada DESC LIMIT 20").all(tokenId) as Array<Record<string, unknown>>).map((k) => ({ ...k, alasan: bacaJson(k.alasan_json as string | null), alasan_json: undefined })) : [];
  const mikro = (db.prepare("SELECT ts, harga, sumber_harga, liq_usd, holders, beli_usd, jual_usd, pembeli_unik, penjual_unik, pembeli_baru, n_transfer FROM mikro_token WHERE token_id = ? ORDER BY ts DESC LIMIT 60").all(tokenId) as Array<Record<string, unknown>>).reverse();
  return {
    pada: Date.now(),
    token: { id: token.id, symbol: token.symbol, name: token.name, chain: token.chain, address: token.address, status: token.status, harga: token.price_usd, mcap: token.mcap_usd, liq: token.liquidity_usd, holder: token.holder_count, pairCreatedAt: token.pair_created_at },
    watch: skor?.watch ?? null,
    runner: skor ? {
      ada: skor.menitData >= 5, skor: skor.hasil.skor, skorHalus: skor.aksel.skorHalus, state: skor.state, lintasan: skor.lintasan, menitData: skor.menitData, aksel: skor.aksel, keadaan: skor.keadaan,
      komponen: Object.entries(skor.hasil.komponen).map(([nama, k]) => ({ nama, poin: k.adaData ? Math.round(k.nilai * 10) / 10 : null, maks: k.maks, bobot: (skor!.hasil.bobot as unknown as Record<string, number>)[nama] ?? k.maks, detail: k.catatan })),
      ringkasKomponen: ringkasKomponenMasuk(skor.hasil), hardFilter: skor.hasil.hardFilter, tanda: skor.hasil.tanda, catatan: skor.hasil.catatan, baselineDipakai: skor.hasil.baselineDipakai,
      runnerScore: skor.runner.dataCukup ? { skor: skor.runner.skor, state: skor.runner.state } : null,
      metrik: { harga: skor.metrik.harga, liq: skor.metrik.liqKini, trenLiq15Pct: skor.metrik.trenLiq15Pct, holders: skor.metrik.holdersKini, dHolders15: skor.metrik.dHolders15, net5: skor.metrik.j5.netFlow, net15: skor.metrik.j15.netFlow, volPctLiq15: skor.metrik.j15.volPctLiq, absorpsi15: skor.metrik.j15.rasioAbsorpsi, d15Pct: skor.metrik.j15.dHargaPct, struktur: { swingLow: skor.metrik.struktur.swingLowTerakhir?.harga ?? null, higherLow: skor.metrik.struktur.higherLow, reclaim: skor.metrik.struktur.reclaim, breakdown: skor.metrik.struktur.breakdown } },
      konteks: { umurMenit: skor.konteks.umurMenit, mcap: skor.konteks.mcap, keamanan: skor.konteks.keamanan, smart: { kini: skor.konteks.smart.kini, lalu1j: skor.konteks.smart.lalu1j, kolKini: skor.konteks.smart.kolKini, kolLalu1j: skor.konteks.smart.kolLalu1j }, ath: skor.konteks.ath, memori: skor.konteks.memori, walletQ: skor.konteks.walletQ },
    } : { ada: false, alasan: "gagal menghitung skor", menitData: 0 },
    wallet, thesis, deret, kandidat, mikro,
  };
}

function daftarProfilWallet(q: { chain?: string; tier?: string; limit?: string }) {
  const db = getDb();
  const limit = Math.min(300, Math.max(1, Number(q.limit ?? 30) || 30));
  if (!adaTabel("wallet_profil")) return { pada: Date.now(), ringkas: { total: 0, perTier: {} as Record<string, number> }, wallet: [] as unknown[] };
  const syarat: string[] = []; const nilai: unknown[] = [];
  if (q.chain) { syarat.push("chain = ?"); nilai.push(q.chain); }
  if (q.tier) { syarat.push("tier = ?"); nilai.push(q.tier.toUpperCase()); }
  const where = syarat.length ? "WHERE " + syarat.join(" AND ") : "";
  const wallet = (db.prepare(`SELECT * FROM wallet_profil ${where} ORDER BY COALESCE(skor_edge, -1) DESC, n_runner DESC LIMIT ?`).all(...nilai, limit) as Array<Record<string, unknown>>).map((w) => ({ ...w, sumber: sumberDariJson(w.sumber_json as string | null) }));
  const perTier: Record<string, number> = {};
  for (const r of db.prepare(`SELECT COALESCE(tier, '?') AS tier, COUNT(*) AS n FROM wallet_profil ${q.chain ? "WHERE chain = ?" : ""} GROUP BY tier`).all(...(q.chain ? [q.chain] : [])) as Array<{ tier: string; n: number }>) perTier[r.tier] = r.n;
  const total = Object.values(perTier).reduce((a, b) => a + b, 0);
  return { pada: Date.now(), ringkas: { total, perTier }, wallet };
}

function detailProfilWallet(chain: string, wallet: string) {
  const db = getDb();
  if (!adaTabel("wallet_profil")) return { pada: Date.now(), profil: null, token: [] as unknown[] };
  const w = chain === "solana" ? wallet : wallet.toLowerCase();
  const profil = (db.prepare("SELECT * FROM wallet_profil WHERE chain = ? AND (wallet = ? OR lower(wallet) = lower(?))").get(chain, w, w) as Record<string, unknown> | undefined) ?? null;
  const token = adaTabel("wallet_token") ? (db.prepare("SELECT wt.*, t.symbol FROM wallet_token wt LEFT JOIN tokens t ON t.id = wt.token_id WHERE wt.chain = ? AND (wt.wallet = ? OR lower(wt.wallet) = lower(?)) ORDER BY wt.masuk_ts DESC LIMIT 100").all(chain, w, w) as Array<Record<string, unknown>>) : [];
  return { pada: Date.now(), profil: profil ? { ...profil, sumber: sumberDariJson(profil.sumber_json as string | null) } : null, token };
}

/** Config aman untuk browser (daftar izin, 3 Okt 2026). Bidang baru WAJIB ditambah di sini secara eksplisit — jangan menyalin blok utuh. */
export function configAman(cfg = getConfig()) {
  const jobTerdaftar = ringkasJob().map((j) => j.nama);
  return {
    pada: Date.now(),
    hanyaData: { aktif: !!cfg.hanyaData.aktif, nJobIzin: cfg.hanyaData.jobIzin.length, nVarianIzin: cfg.hanyaData.varianIzin.length, nJobTerdaftar: jobTerdaftar.length },
    chainAktif: Object.entries(cfg.chains).filter(([, v]) => v === true).map(([k]) => k),
    gmgnTrade: { aktif: !!cfg.gmgnTrade.aktif, chains: [...cfg.gmgnTrade.chains], varianChain: JSON.parse(JSON.stringify(cfg.gmgnTrade.varianChain)) as Record<string, string[]> },
    laporan: { jamLaporanHarian: cfg.telegram.jamLaporanHarian },
    umum: { modeTrading: cfg.umum.modeTrading, modeEksekusi: cfg.umum.modeEksekusi },
  };
}

/** Bangun aplikasi Fastify (tanpa listen) — dipakai startDashboard dan uji lewat app.inject(). */
export async function buatApp() {
  const app = Fastify({ logger: false });
  const dash = getConfig().dashboard;
  // Login sederhana (HTTP Basic) — keputusan user 3 Sep 2026: dashboard dibuka di IP
  // server. Tanpa login, siapa pun bisa menekan Setuju/Tolak proposal. Browser
  // menanyakan username/password sekali lalu mengingatnya untuk sesi itu.
  if (dash.kataSandi) {
    app.addHook("onRequest", async (req, reply) => {
      if (req.url.startsWith(AWALAN_LUAR)) return; // API luar: gerbangnya kunci API (apiLuar.ts), bukan login dashboard
      const h = req.headers.authorization ?? "";
      let ok = false;
      if (h.startsWith("Basic ")) {
        const [u, ...p] = Buffer.from(h.slice(6), "base64").toString("utf8").split(":");
        // 10 Okt 2026 (boss "ga bisa login" dari HP): username tidak peka huruf besar/kecil; spasi di ujung (keyboard HP/isi otomatis) diabaikan
        ok = samaAman((u ?? "").trim().toLowerCase(), (dash.pengguna ?? "").trim().toLowerCase()) && samaAman(p.join(":").trim(), dash.kataSandi!.trim());
      }
      if (!ok) {
        reply.header("WWW-Authenticate", 'Basic realm="Meme Coin Hunter", charset="UTF-8"');
        reply.code(401).send("Perlu login.");
      }
    });
  }
  // 5 Okt 2026 (Astra, review FE berat): request API ≥ 1,5 dtk dicatat (url tanpa query, ms) — bukti terukur, bukan tebakan
  app.addHook("onResponse", async (req, reply) => {
    const ms = Math.round(reply.elapsedTime);
    if (ms >= 1500 && req.url.startsWith("/api/") && !req.url.startsWith("/api/v2/aliran")) logger.warn({ ms, kode: reply.statusCode }, `API lambat ${ms} ms: ${req.method} ${req.url.split("?")[0]}`);
  });
  // API LUAR v1 (5 Okt 2026): /api/luar/v1/* hanya baca, kunci API — untuk aplikasi lain milik boss (docs/API-LUAR.md)
  pasangApiLuar(app);
  await app.register(fastifyStatic, { root: path.join(__dirname, "public"), prefix: "/" });

  // Versi UI = mtime index.html; klien memuat ulang otomatis bila berubah (10 Sep 2026: user tidak melihat tombol baru karena tab lama).
  // 5 Okt 2026 (boss: "datanya tidak boleh harus refresh terus"): dibaca ulang ≤ tiap 5 dtk — dulu hanya saat bot mulai, sehingga
  // pemasangan index.html TANPA restart tidak pernah sampai ke halaman yang terbuka (boss harus Ctrl+F5).
  let versiUi = 0, versiDibaca = 0;
  const versiUiKini = (): number => {
    const n = Date.now();
    if (n - versiDibaca > 5_000) { versiDibaca = n; try { versiUi = Math.round(fs.statSync(path.join(__dirname, "public", "index.html")).mtimeMs); } catch { /* abaikan */ } }
    return versiUi;
  };
  app.get("/api/v2/ringkasan", async () => {
    const cfg = getConfig();
    const corong = ringkasanCorong(6);
    const siklus = kesehatanTerbaru("siklus", 1)[0] ?? null;
    // 3 Okt 2026: DETAK JOB untuk lampu header — siklus penilaian MATI di MODE HANYA DATA (lampu lama selalu merah & menyesatkan).
    // terakhirPada = tick job terbaru (now − umur terkecil); nGagalBeruntun = jumlah job yang sedang gagal beruntun (≥ 1).
    const jobs = ringkasJob();
    const umur = jobs.map((j) => j.umurDetik).filter((x) => x >= 0);
    const detak = { terakhirPada: umur.length ? Date.now() - Math.min(...umur) * 1000 : null, nJob: jobs.length, nGagalBeruntun: jobs.filter((j) => j.gagalBeruntun > 0).length };
    return {
      // 3 Okt 2026: lencana kepala "Hanya data" (dulu "AKTIF" dari modeSekarang — menyesatkan saat MODE HANYA DATA) + daftar job yang
      // benar-benar terdaftar, supaya tabel kosong bisa dibedakan: tidak ada kejadian vs job tidak berjalan.
      hanyaData: { aktif: !!cfg.hanyaData.aktif, nJobIzin: cfg.hanyaData.jobIzin.length },
      jobTerdaftar: jobs.map((j) => j.nama),
      mode: modeSekarang(),
      uptimeDetik: Math.round((Date.now() - mulaiPada) / 1000),
      persona: cfg.strategi.persona,
      modeTrading: cfg.umum.modeTrading,
      modeEksekusi: cfg.umum.modeEksekusi,
      skorMinimum: cfg.screener.skorMinimum,
      corong,
      siklusTerakhir: siklus,
      portofolio: getSummary(),
      posisiTerbuka: listOpenPositions().length,
      versiUi: versiUiKini(),
      detak,
    };
  });

  app.get("/api/v2/keputusan", async (req) => {
    const q = req.query as { hasil?: string; limit?: string; lajur?: string };
    const limit = Math.min(300, Number(q.limit ?? 120));
    const rows =
      q.lajur === "EARLY" || q.lajur === "NORMAL"
        ? daftarKeputusanLajur(q.lajur, limit, q.hasil as never)
        : daftarKeputusanTerbaru(limit, q.hasil as never);
    return rows.map(ringkasKeputusan);
  });

  app.get("/api/v2/keputusan/token/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    return daftarKeputusanToken(id, 20).map(ringkasKeputusan);
  });

  app.get("/api/v2/kesehatan", async () => ({
    corong6Jam: ringkasanCorong(6),
    corong24Jam: ringkasanCorong(24),
    siklus: kesehatanTerbaru("siklus", 40),
  }));

  // Proposal pipa v2 (masih dibuat mesin/penilaian.ts & disetujui lewat Telegram/dashboard)
  app.get("/api/v2/proposals", async () => listRecentProposals(40).map((p) => ({ ...p, token: getTokenById(p.token_id) ?? null })));
  app.post("/api/v2/proposals/:id/keputusan", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = req.body as { setuju?: boolean };
    const p = getProposal(id);
    if (!p) { reply.code(404); return { ok: false }; }
    if (body.setuju) {
      setProposalStatus(id, "APPROVED");
      const pos = activateProposal(getProposal(id)!);
      return { ok: !!pos, positionId: pos?.id ?? null };
    }
    setProposalStatus(id, "REJECTED");
    return { ok: true };
  });

  // `varian`: kode uji varian (kv varian_posisi_<id>). `riwayat_sejak`: garis nol —
  // posisi yang dibuka sebelum reset paper (kv) tidak ditampilkan (arahan user 3 Sep:
  // "mulai dari 0 saja, jangan dari minus"); datanya tetap ada di DB.
  app.get("/api/v2/posisi", async () => {
    const sejak = Number(kvGet("riwayat_sejak") ?? 0);
    return {
      riwayatSejak: sejak || null,
      terbuka: listOpenPositions().map((p) => ({ ...p, token: getTokenById(p.token_id) ?? null, varian: kvGet(`varian_posisi_${p.id}`) })),
      ditutup: listClosedPositions(100)
        .filter((p) => p.opened_at >= sejak)
        .map((p) => ({ ...p, token: getTokenById(p.token_id) ?? null, varian: kvGet(`varian_posisi_${p.id}`) })),
    };
  });

  // Hasil per varian paper (semua posisi sejak garis nol, bukan hanya 100 terakhir), per chain
  app.get("/api/v2/varian", async () => {
    const sejak = Number(kvGet("riwayat_sejak") ?? 0);
    const cfg = getConfig();
    return {
      riwayatSejak: sejak || null,
      ...hasilVarian(sejak),
      live: { varianChain: cfg.gmgnTrade.varianChain, varianTunggu: cfg.gmgnTrade.varianTunggu },
    };
  });

  // Periksa satu token lewat pipa v2 sekarang juga (jalur penuh, tanpa mengubah status)
  app.post("/api/v2/periksa/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const h = await jalankanPipa(id, "PENUH", "BAYANGAN");
    if (!h) return { ok: false };
    return { ok: true, jejak: h.jejak, plan: h.plan };
  });

  // Buku sinyal (market memory): papan mutu per sumber & sinyal terbaru
  app.get("/api/v2/sinyal/papan", async (req) => {
    const hari = Number((req.query as { hari?: string }).hari ?? 7);
    return papanSinyal(Number.isFinite(hari) && hari > 0 ? hari : 7);
  });
  app.get("/api/v2/sinyal/terbaru", async () =>
    (getDb()
      .prepare("SELECT s.*, t.symbol, t.chain, t.address FROM sinyal s JOIN tokens t ON t.id = s.token_id ORDER BY s.pada DESC LIMIT 150")
      .all() as Array<Record<string, unknown>>),
  );
  // Dagang LIVE (GMGN): posisi & order live, PnL hari ini/total — terpisah dari paper
  app.get("/api/v2/live", async () => {
    const { ringkasanLiveUntukApi } = await import("../dagang/eksekutorLive.js");
    return ringkasanLiveUntukApi();
  });

  // Wallet FW (varian FW/F4 live): fomo_wallet dipilah terpercaya / kandidat / pengikut / blokir,
  // transaksi chain terbaru, statistik verifikasi struk & keunggulan waktu vs alert copyfomo
  app.get("/api/v2/wallet", async () => ringkasWalletFomo());

  // Mikrostruktur per token per menit (belajar/mikroPosisi.ts) — bahan Runner Engine / F4R
  app.get("/api/v2/mikro", async (req) => {
    const jam = Number((req.query as { jam?: string }).jam ?? 6);
    return ringkasMikro(Number.isFinite(jam) && jam > 0 ? Math.min(jam, 168) : 6);
  });
  app.get("/api/v2/mikro/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const db = getDb();
    return {
      token: getTokenById(id) ?? null,
      menit: (db.prepare("SELECT * FROM mikro_token WHERE token_id = ? ORDER BY ts DESC LIMIT 240").all(id) as Array<Record<string, unknown>>).reverse(),
      walletTeratas: db.prepare("SELECT wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts FROM mikro_wallet WHERE token_id = ? ORDER BY usd_beli DESC LIMIT 25").all(id),
    };
  });

  // KOL Fomo (belajar/kolFomo.ts, job kol-fomo-*): wallet yang banyak diikuti + pembelian terbaru mereka
  app.get("/api/v2/kol", async (req) => {
    const q = req.query as { limit?: string };
    const limit = Math.min(300, Number(q.limit ?? 120));
    const kol = getDb()
      .prepare(
        `SELECT k.*, (SELECT MAX(occurred_at) FROM kol_fomo_events e WHERE e.trader_id = k.trader_id AND e.type = 'buy') beli_terakhir,
                (SELECT COUNT(*) FROM kol_fomo_events e WHERE e.trader_id = k.trader_id AND e.type = 'buy' AND e.occurred_at >= ?) beli_24j
         FROM kol_fomo k WHERE k.aktif = 1 ORDER BY k.followers DESC LIMIT ?`,
      )
      .all(Date.now() - 86_400_000, limit);
    const sinkron = kvGet("kol_fomo_sinkron_terakhir");
    const tape = kvGet("kol_fomo_tape_terakhir");
    return { kol, sinkronTerakhir: sinkron ? Number(sinkron) : null, tapeTerakhir: tape ? Number(tape) : null, tapeEventTerakhir: kvGet("kol_fomo_tape_occurred") };
  });
  app.get("/api/v2/kol/beli", async (req) => {
    const q = req.query as { limit?: string; minFollowers?: string };
    const limit = Math.min(500, Number(q.limit ?? 150));
    const minF = Number(q.minFollowers ?? 0);
    return getDb()
      .prepare(
        `SELECT e.id, e.occurred_at, e.type, e.chain, e.token_address, e.ticker, e.usd_value, e.mcap_usd, e.is_first_buy, e.handle,
                k.followers, k.pnl_7d_usd, t.id token_id, t.symbol, t.price_usd, t.mcap_usd mcap_kini, t.status
         FROM kol_fomo_events e LEFT JOIN kol_fomo k ON k.trader_id = e.trader_id
         LEFT JOIN tokens t ON t.chain = e.chain AND t.address = e.token_address
         WHERE e.type = 'buy' AND COALESCE(k.followers, 0) >= ? ORDER BY e.occurred_at DESC LIMIT ?`,
      )
      .all(minF, limit);
  });

  // TEMPAT "AGEN PEMBACA" (10 Sep 2026): modul yang sedang dibangun agen lain (memakai
  // config.dewanAi.nvidiaApiKey & model) menaruh keluarannya di kv `agen_pembaca_*`
  // (JSON) — endpoint ini hanya membacanya; tanpa panggilan LLM dari dashboard.
  // TAB ALPHA (10 Sep 2026 malam): narasi grup alpha, konfluensi, kesehatan tiap chat, caller stat — dari tabel nyata.
  // 24 Okt 2026 (boss: "taruh di web … group sendiri"): 🛡 papan token dijaga dompet penjaga (job penjaga-pindai 15 mnt) + beli penjaga terakhir
  app.get("/api/v2/penjaga-dijaga", async () => {
    const { daftarDompetPenjaga } = await import("../belajar/penjagaDompet.js");
    const papan = kvGetJson<{ pada: number; dompetDicek: number; token: unknown[] } | null>("penjaga_token_dijaga", null);
    const d = daftarDompetPenjaga();
    const tier: Record<string, number> = {};
    for (const x of d) tier[x.tier] = (tier[x.tier] ?? 0) + 1;
    const beli = kvGetJson<unknown[]>("penjaga_dompet_beli", []).slice(-40).reverse();
    return { pada: Date.now(), papanPada: papan?.pada ?? null, dompetDicek: papan?.dompetDicek ?? 0, dompet: d.length, tier, token: (papan?.token ?? []).slice(0, 80), beli };
  });
  // 23 Okt: hasil disimpan 60 dtk — tiap buka/refresh tab Alpha dulu menghitung ulang (berat, event loop satu core)
  const cacheAlpha = new Map<number, { pada: number; isi: unknown }>();
  app.get("/api/v2/alpha", async (req) => {
    const j = Number((req.query as { jam?: string }).jam ?? 24);
    const jam = Number.isFinite(j) && j > 0 ? j : 24;
    const c = cacheAlpha.get(jam);
    if (c && Date.now() - c.pada < 60_000) return c.isi;
    const isi = ringkasanAlpha(jam);
    cacheAlpha.set(jam, { pada: Date.now(), isi });
    return isi;
  });
  app.get("/api/v2/saran", async () => ({ pada: Date.now(), saran: saranTerakhir(), riwayat: adaTabel("saran_alpha") ? getDb().prepare("SELECT pada, chain, ca, simbol, aksi, keyakinan, alasan FROM saran_alpha ORDER BY pada DESC LIMIT 60").all() : [] }));
  // Jalankan agen saran sekarang (tombol dashboard): satu panggilan model; kartu Telegram hanya bila ada saran baru.
  app.post("/api/v2/saran/jalankan", async () => { try { const h = await jalankanSaranAlpha({}); return { pada: Date.now(), ok: !h.gagal, hasil: h }; } catch (err) { return { pada: Date.now(), ok: false, alasan: String(err).slice(0, 200) }; } });
  app.get("/api/v2/agen", async () => {
    const rows = getDb().prepare("SELECT key, value FROM kv WHERE key LIKE 'agen_pembaca_%' ORDER BY key DESC LIMIT 100").all() as Array<{ key: string; value: string }>;
    const catatan = rows.map((r) => {
      let nilai: unknown = r.value;
      try { nilai = JSON.parse(r.value); } catch { /* teks polos */ }
      return { kunci: r.key.slice("agen_pembaca_".length), nilai };
    });
    return { siap: catatan.length > 0, jumlah: catatan.length, catatan };
  });

  // Config untuk tampilan — DAFTAR IZIN bidang aman (3 Okt 2026, peninjau Astra: daftar tutup lama membocorkan kata sandi dashboard,
  // kunci xCari, wallet, dan kunci baru apa pun yang belum ada di daftar). Hanya bidang di bawah yang dikirim; tidak ada kunci/sandi/
  // token/URL RPC/alamat wallet. index.html tidak memakai rute ini (diperiksa 3 Okt) — dipakai uji & pemeriksaan manual.
  app.get("/api/v2/config", async () => configAman());

  // ===================== Cek CA & Watchlist Runner (rencana §8) =====================
  // GET /api/v2/cek/:chain/:ca — objek yang sama dengan /cek Telegram; GMGN 3×/klik, cache kv 60 dtk per CA
  // HALAMAN UTAMA (10 Sep 2026, permintaan user): yang paling berguna di depan — alert terbaru, call berpotensi
  // (runner-watch, conviction/konfluensi, thesis KOL), early yang sudah dinilai & bisa entry. Kesehatan pindah ke belakang.
  app.get("/api/v2/utama", async () => {
    const db = getDb();
    const now = Date.now();
    const j2 = now - 2 * 3_600_000, j6 = now - 6 * 3_600_000, j24 = now - 86_400_000;
    const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
    const alert = (db.prepare(
      `SELECT a.id, a.pada, a.handle, a.arah, a.symbol, a.chain, a.ca, a.size_usd, a.mcap_usd, a.kelipatan, a.umur_menit,
              t.id token_id, t.mcap_usd mcap_kini, t.liquidity_usd liq_kini, t.status,
              (SELECT COUNT(DISTINCT b.handle) FROM kol_alert b WHERE b.ca = a.ca AND b.arah = 'beli' AND b.pada >= ?) n_handle_2j,
              (SELECT COUNT(*) FROM kol_alert b WHERE b.ca = a.ca AND b.arah = 'beli' AND b.pada >= ?) n_beli_2j
       FROM kol_alert a LEFT JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
       WHERE a.pada >= ? AND a.ca IS NOT NULL ORDER BY a.pada DESC LIMIT 80`,
    ).all(j2, j2, j2) as Array<Record<string, unknown> & { handle: string; arah: string }>).map((a) => ({ ...a, inti: inti.has(a.handle.toLowerCase()) }));
    const sinyal = adaTabel("sinyal")
      ? (db.prepare(
          `SELECT s.id, s.pada, s.sumber, s.kekuatan, s.detail, s.mcap_usd, s.hasil_1j, s.hasil_6j, s.hasil_24j, t.id token_id, t.symbol, t.chain, t.address, t.mcap_usd mcap_kini
           FROM sinyal s JOIN tokens t ON t.id = s.token_id
           WHERE s.pada >= ? AND (s.sumber LIKE 'runner-watch:%' OR s.sumber IN ('conviction', 'alpha-konfluensi', 'fomo-konfluensi'))
           ORDER BY s.pada DESC LIMIT 40`,
        ).all(j24) as Array<Record<string, unknown>>)
      : [];
    const thesis = adaTabel("thesis_kol")
      ? (db.prepare(
          `SELECT th.id, th.pada, th.handle, th.symbol, th.chain, th.ca, th.mcap_usd, th.jenis, th.ke_n, substr(th.teks, 1, 220) teks, t.id token_id, t.mcap_usd mcap_kini
           FROM thesis_kol th LEFT JOIN tokens t ON t.chain = th.chain AND lower(t.address) = lower(th.ca)
           WHERE th.pada >= ? ORDER BY th.pada DESC LIMIT 20`,
        ).all(j6) as Array<Record<string, unknown> & { handle: string }>).map((x) => ({ ...x, inti: inti.has(x.handle.toLowerCase()) }))
      : [];
    const runner = daftarKandidatRunner() as { ringkas: unknown; token: Array<{ state: string; skor: number | null; diperbaruiPada?: number | null; mikroTerakhir?: number | null }>; kandidatTerbaru: Array<{ pada: number }> };
    // 3 Okt 2026 (temuan peninjau): runner-watch & kolektor mikro MATI di MODE HANYA DATA → baris mikro_watch beku sejak 23 Sep dulu tetap
    // tampil sebagai "Call berpotensi". Hanya token yang dinilai/direkam ≤ 3 jam terakhir yang boleh tampil.
    const segarRunner = now - 3 * 3_600_000;
    const runnerSegar = runner.token.filter((x) => Math.max(Number(x.diperbaruiPada ?? 0), Number(x.mikroTerakhir ?? 0)) >= segarRunner);
    const urutState: Record<string, number> = { ENTRY: 0, KANDIDAT: 1, SETUP: 2, WATCH: 3 };
    // Info inti PDF (permintaan user 10 Sep malam): absorpsi/net buy, rezim likuiditas, struktur (swing low/HL/reclaim),
    // komponen Entry Score, wallet confirmation (tier A/B, repeat, early), thesis/conviction — diambil dari
    // runner_state_token terakhir + kualitasWalletToken (cache 60 dtk) + thesisToken; hanya untuk ≤12 token teratas.
    const rstTerakhir = adaTabel("runner_state_token")
      ? db.prepare(`SELECT ts, skor_runner, akselerasi_d15, komponen_json, net5_usd, net15_usd, d15_pct, liq_tren_pct, swing_low, higher_low, reclaim, breakdown, harga
                    FROM runner_state_token WHERE token_id = ? ORDER BY ts DESC LIMIT 1`)
      : null;
    const teratas = runnerSegar
      .filter((x) => x.state !== "WATCH" || (x.skor ?? 0) >= 50)
      .sort((a, b) => (urutState[a.state] ?? 9) - (urutState[b.state] ?? 9) || (b.skor ?? 0) - (a.skor ?? 0))
      .slice(0, 12)
      .map((x) => {
        const t = x as typeof x & { tokenId: number; address: string; chain: string };
        let inti: Record<string, unknown> = {};
        try {
          const r = rstTerakhir?.get(t.tokenId) as { ts: number; skor_runner: number | null; akselerasi_d15: number | null; komponen_json: string | null; net5_usd: number | null; net15_usd: number | null; d15_pct: number | null; liq_tren_pct: number | null; swing_low: number | null; higher_low: number | null; reclaim: number | null; breakdown: number | null; harga: number | null } | undefined;
          if (r) {
            let komponen: Record<string, { n: number; maks: number; ada: boolean; ket?: string }> = {};
            try { komponen = (JSON.parse(r.komponen_json ?? "{}") as { komponen?: typeof komponen }).komponen ?? {}; } catch { /* abaikan */ }
            inti = { ts: r.ts, skorRunner: r.skor_runner, d15: r.akselerasi_d15, net5: r.net5_usd, net15: r.net15_usd, d15Pct: r.d15_pct, liqTren15: r.liq_tren_pct, swingLow: r.swing_low, higherLow: r.higher_low, reclaim: !!r.reclaim, breakdown: !!r.breakdown, harga: r.harga, komponen };
          }
        } catch { /* tabel/kolom belum ada */ }
        let wallet: Record<string, unknown> | null = null;
        try {
          const w = kualitasWalletToken(t.tokenId);
          wallet = { skor: w.skor, dataCukup: w.dataCukup, nA: w.walletDikenal.filter((d) => d.tier === "A").length, nB: w.walletDikenal.filter((d) => d.tier === "B").length, nX: w.walletDikenal.filter((d) => d.tier === "X").length, repeat: w.repeatBuyers.length, early: w.earlyWallets.length, catatan: w.catatan };
        } catch { /* stub / tabel belum ada */ }
        let thesis: Record<string, unknown> | null = null;
        try {
          const th = thesisToken(t.address, t.chain);
          thesis = { nCaller: th.jumlahCaller, konfluensi: th.konfluensi.total, conviction: th.conviction.filter((c) => c.belumJual).map((c) => c.handle + " ke-" + c.keN), caller: th.perCaller.slice(0, 4).map((c) => c.handle + (c.nJual > 0 ? " (jual)" : " ke-" + c.keN)) };
        } catch { /* tabel belum ada */ }
        let narasi: unknown[] = [];
        try { narasi = narasiTerbaruUntukCa(t.address, 24, undefined, 2); } catch { /* tabel belum ada */ }
        return { ...x, inti, wallet, thesis, narasi };
      });
    const early = daftarKeputusanLajur("EARLY", 60).map(ringkasKeputusan).filter((k) => k.pada >= j24);
    const logoU = pencariLogo(); // 5 Okt 2026: logo token di tabel Alert KOL / Thesis / Konfluensi
    return {
      pada: now,
      saran: saranTerakhir(),
      alert: { jam: 2, n: alert.length, nInti: alert.filter((a) => a.inti && a.arah === "beli").length, daftar: alert.map((a) => { const x = a as Record<string, unknown>; return { ...a, logo: logoU(x.chain as string | null, x.ca as string | null) }; }) },
      sinyal: sinyal.map((s) => ({ ...s, logo: logoU(s.chain as string | null, s.address as string | null) })),
      thesis: thesis.map((t) => { const x = t as Record<string, unknown>; return { ...t, logo: logoU(x.chain as string | null, x.ca as string | null) }; }),
      runner: { ringkas: runner.ringkas, teratas, transisi: runner.kandidatTerbaru.filter((k) => k.pada >= j24).slice(0, 15), nBeku: runner.token.length - runnerSegar.length, kolektor: statusKolektorMikro() },
      early: { lolos: early.filter((k) => k.hasil === "LOLOS"), lainnya: early.filter((k) => k.hasil !== "LOLOS").slice(0, 25) },
    };
  });

  app.get("/api/v2/cek/:chain/:ca", async (req, reply) => {
    const { chain, ca } = req.params as { chain: string; ca: string };
    const caBersih = ca.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(caBersih)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "alamat tidak valid", cek: null }; }
    if (chain !== "auto" && !chainSah(chain)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `chain tidak dikenal: ${chain}`, cek: null }; }
    const kunci = `cek_${chain}_${chain === "solana" ? caBersih : caBersih.toLowerCase()}`;
    const segar = (req.query as { segar?: string }).segar === "1";
    const cache = kvGetJson<{ pada: number; cek: ObjekCek } | null>(kunci, null);
    if (cache && !segar && Date.now() - cache.pada < CACHE_CEK_MS) return { pada: cache.pada, ok: true, dariCache: true, umurDetik: Math.round((Date.now() - cache.pada) / 1000), cek: tandaiDariCache(cache.cek) };
    const h = await kumpulkanCekTokenRinci(caBersih, chain === "auto" ? undefined : chain);
    // 3 Okt 2026: chain manual tanpa pair & tanpa data GMGN → 404 "tidak ditemukan di chain ini" (dulu 200 objek kosong); sumber gagal → 502
    if (!h.cek) { reply.code(h.kode ?? 404); return { pada: Date.now(), ok: false, alasan: h.alasan ?? `pair tidak ditemukan untuk ${caBersih}${chain === "auto" ? " di Robinhood/BSC/Base/Solana" : ` di ${chain}`}`, cek: null }; }
    const cek = h.cek;
    kvSetJson(kunci, { pada: cek.pada, cek });
    return { pada: cek.pada, ok: true, dariCache: false, umurDetik: 0, cek };
  });
  // GET /api/v2/cek/:chain/:ca/sosial (3 Okt 2026) — "𝕏 & PROYEK: apakah jalan?" dimuat terpisah supaya Cek CA tidak menunggu
  // fxtwitter/website (≤ 8 dtk). Objek cek dari cache kv cek_ (≤ 10 mnt) atau dikumpulkan ulang; hasil sosial di-cache kv 30 mnt.
  app.get("/api/v2/cek/:chain/:ca/sosial", async (req, reply) => {
    const { chain, ca } = req.params as { chain: string; ca: string };
    const caBersih = ca.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(caBersih)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "alamat tidak valid", sosial: null }; }
    if (chain !== "auto" && !chainSah(chain)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `chain tidak dikenal: ${chain}`, sosial: null }; }
    const kunci = `cek_${chain}_${chain === "solana" ? caBersih : caBersih.toLowerCase()}`;
    const cache = kvGetJson<{ pada: number; cek: ObjekCek } | null>(kunci, null);
    let cek: ObjekCek | null = cache && Date.now() - cache.pada < CACHE_CEK_SOSIAL_MS ? cache.cek : null;
    if (!cek) {
      const h = await kumpulkanCekTokenRinci(caBersih, chain === "auto" ? undefined : chain);
      if (!h.cek) { reply.code(h.kode ?? 404); return { pada: Date.now(), ok: false, alasan: h.alasan ?? `pair tidak ditemukan untuk ${caBersih}${chain === "auto" ? " di Robinhood/BSC/Base/Solana" : ` di ${chain}`}`, sosial: null }; }
      cek = h.cek;
      kvSetJson(kunci, { pada: cek.pada, cek });
    }
    const tersimpan = bacaSosialCache(cek.chain, cek.ca);
    const sosial = tersimpan ?? await cekSosialToken(cek);
    return { pada: Date.now(), ok: true, dariCache: !!tersimpan, sosial };
  });
  // POST /api/v2/pantau/:chain/:ca — masukkan token ke mikro_watch tier 1 (tombol "📡 Pantau 15 menit"); tidak membuka posisi
  // Kirim hasil Cek CA ke penerima sinyal (Telegram) — permintaan user 10 Sep malam: "agar aku bisa buka melalui hp".
  // Memakai cache cek 60 dtk bila ada; teks = /cek V2 (3 Okt 2026: FILTER → ⭐ WALLET BAGUS → 𝕏 & PROYEK bila sudah tersimpan →
  // Caller → Volume → Scan tersimpan) + tautan, dikirim per potongan ≤ 3900 huruf. Rem 1 kirim / 30 dtk per CA. Tanpa panggilan jaringan baru.
  app.post("/api/v2/cek/:chain/:ca/kirim", async (req, reply) => {
    const { chain, ca } = req.params as { chain: string; ca: string };
    const caBersih = ca.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(caBersih) || (chain !== "auto" && !chainSah(chain))) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "alamat/chain tidak valid" }; }
    const kunciRem = `cek_kirim_${chain}_${caBersih.toLowerCase()}`;
    const terakhir = Number(kvGet(kunciRem) ?? 0);
    if (Date.now() - terakhir < 30_000) { reply.code(429); return { pada: Date.now(), ok: false, alasan: "baru saja dikirim — tunggu 30 detik" }; }
    const kunci = `cek_${chain}_${chain === "solana" ? caBersih : caBersih.toLowerCase()}`;
    const cache = kvGetJson<{ pada: number; cek: ObjekCek } | null>(kunci, null);
    const h = cache && Date.now() - cache.pada < CACHE_CEK_MS ? { cek: cache.cek, kode: null, alasan: null } : await kumpulkanCekTokenRinci(caBersih, chain === "auto" ? undefined : chain);
    const cek = h.cek;
    if (!cek) { reply.code(h.kode ?? 404); return { pada: Date.now(), ok: false, alasan: h.alasan ?? "pair tidak ditemukan" }; }
    const catatan = String((req.body as { catatan?: unknown } | null)?.catatan ?? "").trim().slice(0, 200);
    let barisVol: string | null = null;
    try { barisVol = barisVolumeToken(getDb(), cek.chain, cek.ca); } catch { barisVol = null; }
    let barisScan: string | null = null;
    try { const m = await import("../belajar/scanGrup.js"); barisScan = m.barisScanRingkas(m.scanSegar(cek.ca)); } catch { barisScan = null; }
    const teks = `📨 Cek CA dari dashboard${catatan ? ` — ${catatan}` : ""}\n\n${formatTeksCekV2(cek, { barisVol, sosial: bacaSosialCache(cek.chain, cek.ca), barisScan })}\n🔗 GMGN: ${cek.tautan.gmgn}\n📋 CA: ${cek.ca}`;
    // satu kiriman = satu baris kartu_log: hanya bagian pertama dicatat (bagian lanjutan tanpaLog)
    pecahTeksTelegram(teks).forEach((bagian, i) => notifySinyal(bagian, i === 0 ? { jenis: "cek", aksi: "info", chain: cek.chain, ca: cek.ca, simbol: cek.simbol, mc: cek.pasar.mc, sumberUrl: cek.tautan.gmgn } : { tanpaLog: true }));
    kvSet(kunciRem, String(Date.now()));
    logger.info(`Cek CA dikirim ke penerima sinyal: $${cek.simbol} ${cek.chain} ${cek.ca}`);
    return { pada: Date.now(), ok: true, simbol: cek.simbol, chain: cek.chain, ca: cek.ca, panjang: teks.length };
  });

  app.post("/api/v2/pantau/:chain/:ca", async (req, reply) => {
    const { chain, ca } = req.params as { chain: string; ca: string };
    if (!/^[A-Za-z0-9]{20,64}$/.test(ca.trim())) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "alamat tidak valid" }; }
    const h = await pantauTokenManual(ca, chain === "auto" ? undefined : chain, "dashboard");
    if (!h.ok) reply.code(h.alasan.startsWith("chain tidak dikenal") ? 400 : 404);
    return { pada: Date.now(), ...h };
  });
  // 🧭 FUNDAMENTAL (4 Okt 2026, belajar/fundamental.ts): GET = hasil tersimpan (tanpa jaringan); POST = analisis baru (±10–30 dtk; satu
  // analisis sekaligus, rem 1 per CA per 60 dtk). Kartu dikirim sebagai TEKS POLOS (tag HTML dibuang) — UI tidak memakai innerHTML.
  const polosKartu = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");
  let fundamentalSibuk = false;
  app.get("/api/v2/fundamental", async (req, reply) => {
    const q = req.query as { chain?: unknown; ca?: unknown };
    const v = validasiToken(q.chain, q.ca);
    if (!v.ok) { reply.code(400); return { pada: Date.now(), ok: false, alasan: v.alasan }; }
    const chain = String(q.chain), ca = String(q.ca).trim();
    const { hasilTersimpan, susunKartuFundamental } = await import("../belajar/fundamental.js");
    const lama = hasilTersimpan(chain, ca);
    if (!lama) return { pada: Date.now(), ok: true, ada: false };
    return { pada: Date.now(), ok: true, ada: true, dianalisis: lama.pada, teks: polosKartu(susunKartuFundamental(lama, Date.now())) };
  });
  app.post("/api/v2/fundamental", async (req, reply) => {
    const b = (req.body ?? {}) as { chain?: unknown; ca?: unknown; baru?: unknown };
    const v = validasiToken(b.chain, b.ca);
    if (!v.ok) { reply.code(400); return { pada: Date.now(), ok: false, alasan: v.alasan }; }
    const chain = String(b.chain), ca = String(b.ca).trim();
    const kunciRem = `fundamental_rem_${chain}_${ca.toLowerCase()}`;
    if (Date.now() - Number(kvGet(kunciRem) ?? 0) < 60_000) { reply.code(429); return { pada: Date.now(), ok: false, alasan: "token ini baru dianalisis — tunggu 1 menit" }; }
    if (fundamentalSibuk) { reply.code(429); return { pada: Date.now(), ok: false, alasan: "analisis lain sedang berjalan — coba lagi sebentar" }; }
    fundamentalSibuk = true;
    kvSet(kunciRem, String(Date.now()));
    try {
      const { analisaFundamental, susunKartuFundamental } = await import("../belajar/fundamental.js");
      const h = await analisaFundamental(ca, chain, { paksa: b.baru === true });
      return { pada: Date.now(), ok: true, ada: true, dianalisis: h.pada, teks: polosKartu(susunKartuFundamental(h, Date.now())) };
    } catch (err) {
      reply.code(500); return { pada: Date.now(), ok: false, alasan: String(err).slice(0, 160) };
    } finally { fundamentalSibuk = false; }
  });
  // GRAFIK HARGA/MC + AKSI WALLET (4 Okt 2026, dashboard/grafik.ts): GET /api/v2/grafik?chain=&ca=&rentang=1h|6h|24h|7d (bawaan 6h).
  // DB saja (kueri berindeks); cadangan GeckoTerminal hanya bila titik DB < 3 (≤ 1 permintaan, cache 90 dtk). Nilai tak diketahui = null.
  app.get("/api/v2/grafik", async (req, reply) => {
    const q = req.query as { chain?: unknown; ca?: unknown; rentang?: unknown };
    const v = validasiToken(q.chain, q.ca);
    if (!v.ok) { reply.code(400); return { pada: Date.now(), ok: false, alasan: v.alasan }; }
    const rentang = q.rentang === undefined || q.rentang === "" ? "6h" : q.rentang;
    if (!rentangSah(rentang)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `rentang tidak dikenal (${Object.keys(RENTANG).join("|")})` }; }
    try { return await grafikToken({ chain: v.chain, ca: v.ca, caMentah: v.caMentah, rentang }); }
    catch (err) { logger.warn({ err: String(err) }, "dashboard: grafik gagal"); reply.code(500); return { pada: Date.now(), ok: false, alasan: "grafik gagal disusun di server" }; }
  });
  // PANTAUAN MILIK BOSS (4 Okt 2026, tabel pantauan migrasi 169, dashboard/pantauan.ts) — BUKAN mikro_watch (/api/v2/pantau = Mikro 15 menit).
  // GET [?chain=&ca= satu token] (daftar penuh di-cache 15 dtk, dikosongkan oleh POST/DELETE) · POST {chain, ca, catatan?} (201 baru / 200 sudah ada / 409 penuh 100) · DELETE ?chain=&ca= (404 bila tidak ada)
  app.get("/api/v2/pantauan", async (req, reply) => {
    const q = req.query as { chain?: unknown; ca?: unknown };
    if (q.chain !== undefined || q.ca !== undefined) {
      const v = validasiToken(q.chain, q.ca);
      if (!v.ok) { reply.code(400); return { pada: Date.now(), ok: false, alasan: v.alasan }; }
      return daftarPantauan(getDb(), { chain: v.chain, ca: v.ca });
    }
    return daftarPantauanCache(getDb());
  });
  app.post("/api/v2/pantauan", async (req, reply) => {
    const h = tambahPantauan(getDb(), req.body);
    reply.code(h.kode);
    if (h.kode === 201) logger.info(`Pantauan ditambah dari dashboard: ${String((req.body as { chain?: unknown }).chain)} ${String((req.body as { ca?: unknown }).ca).slice(0, 64)}`);
    return h.isi;
  });
  app.delete("/api/v2/pantauan", async (req, reply) => {
    const q = req.query as { chain?: unknown; ca?: unknown };
    const h = hapusPantauan(getDb(), q.chain, q.ca);
    reply.code(h.kode);
    return h.isi;
  });
  // ALIRAN SEKETIKA (5 Okt 2026, boss: "jika ada yang baru ya masuk aja"): Server-Sent Events — kartu/alert baru (util/siaran.ts)
  // didorong ke halaman yang terbuka; detak tiap 25 dtk (Cloudflare memutus koneksi diam ±100 dtk); maks 20 sambungan; login Basic
  // tetap berlaku (hook onRequest). Browser menyambung ulang sendiri (retry 5 dtk); polling 30 dtk di halaman = cadangan.
  const klienAliran = new Set<import("node:http").ServerResponse>();
  const kirimAliran = (baris: string) => { for (const r of klienAliran) { try { r.write(baris); } catch { klienAliran.delete(r); } } };
  const lepasSiaran = dengarSiaran((p) => kirimAliran(`event: ${p.jenis}\ndata: ${JSON.stringify(p)}\n\n`));
  const detakAliran = setInterval(() => kirimAliran(": detak\n\n"), 25_000);
  detakAliran.unref();
  app.addHook("onClose", async () => { lepasSiaran(); clearInterval(detakAliran); for (const r of klienAliran) { try { r.end(); } catch { /* sudah tutup */ } } klienAliran.clear(); });
  app.get("/api/v2/aliran", (req, reply) => {
    reply.hijack();
    const r = reply.raw;
    r.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    if (klienAliran.size >= 20) { r.end("retry: 30000\n\n"); return; }
    r.write("retry: 5000\n: tersambung\n\n");
    klienAliran.add(r);
    req.raw.on("close", () => { klienAliran.delete(r); });
  });
  // LOG KARTU TELEGRAM (3 Okt 2026, tabel kartu_log migrasi 167): GET /api/v2/kartu?jenis=&chain=&ca=&aksi=&saring=early|top|keluar&jam=24&limit=100
  app.get("/api/v2/kartu", async (req, reply) => {
    const q = req.query as { jenis?: string; chain?: string; ca?: string; aksi?: string; jam?: string; limit?: string; saring?: string };
    if (q.saring && !(SARING_KARTU as readonly string[]).includes(q.saring)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `saring tidak dikenal: ${q.saring} (${SARING_KARTU.join("|")})` }; }
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `chain tidak dikenal: ${q.chain}` }; }
    if (q.ca && !/^[A-Za-z0-9]{20,64}$/.test(q.ca.trim())) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "alamat tidak valid" }; }
    if (q.aksi && !(AKSI_KARTU as string[]).includes(q.aksi)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `aksi tidak dikenal: ${q.aksi} (${AKSI_KARTU.join("|")})` }; }
    if (q.jenis && !/^[a-z0-9_]{1,40}$/.test(q.jenis)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "jenis tidak valid" }; }
    if (!adaTabel("kartu_log")) return { pada: Date.now(), ok: true, jam: 24, n: 0, kartu: [], perJenis: {}, perAksi: {}, terekamSejak: null, catatan: "tabel kartu_log belum ada (migrasi 167)" };
    const hasil = daftarKartu({ jenis: q.jenis || undefined, chain: q.chain || undefined, ca: q.ca || undefined, aksi: q.aksi || undefined, jam: q.jam ? Number(q.jam) : undefined, limit: q.limit ? Number(q.limit) : undefined, saring: (q.saring || undefined) as SaringKartu | undefined });
    // 5 Okt 2026 (boss): status pembeli KOL terkini per token (keluar semua / jual sebagian / pegang) tampil di baris tanpa diklik
    let status = new Map<string, StatusPembeli>();
    try { status = statusPembeliCa(getDb(), hasil.kartu); } catch { /* tabel kol_alert belum ada (DB uji) */ }
    const logo = pencariLogo(); // 5 Okt 2026: logo token (DexScreener CDN) di baris Sinyal terbaru
    return { ok: true, ...hasil, kartu: hasil.kartu.map((k) => ({ ...k, pembeli: k.chain && k.ca ? status.get(`${k.chain}|${k.ca}`) ?? null : null, logo: logo(k.chain, k.ca) })) };
  });

  // STATUS KARTU HIDUP (9 Okt 2026, boss: "setiap ada update harus diupdate di card itu juga … jangan sampai saya lihat kartu ketinggalan"):
  // GET /api/v2/kartu/status?k=chain|ca,chain|ca… → status pembeli KOL TERKINI per token (sama dengan field `pembeli` di /kartu), dipanggil
  // halaman tiap 10 dtk + seketika saat ada alert beli/jual (SSE), lalu kartu yang sudah tampil diperbarui DI TEMPAT. Maks 150 token; DB saja.
  app.get("/api/v2/kartu/status", async (req, reply) => {
    const q = req.query as { k?: string | string[] };
    const mentah = ([] as string[]).concat(q.k ?? []).flatMap((s) => String(s).split(",")).slice(0, 150);
    const daftar: Array<{ chain: string; ca: string }> = [];
    for (const m of mentah) {
      const [chain, ca] = m.split("|");
      if (chain && ca && chainSah(chain) && /^[A-Za-z0-9]{20,64}$/.test(ca)) daftar.push({ chain, ca });
    }
    if (!mentah.length) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "k kosong (format: chain|ca,chain|ca)" }; }
    let st = new Map<string, StatusPembeli>();
    try { st = statusPembeliCa(getDb(), daftar); } catch { /* tabel kol_alert belum ada (DB uji) */ }
    const status: Record<string, StatusPembeli | null> = {};
    for (const { chain, ca } of daftar) status[`${chain}|${ca}`] = st.get(`${chain}|${ca}`) ?? null;
    // 13 Okt 2026 (boss: "marketcap sudah hancur kok masih ditulis segitu"): MC TERKINI per token (DexScreener saja, cache 60 dtk,
    // bukan GMGN) supaya kartu menampilkan "→ kini $X (−Y %)" di samping MC saat kartu dikirim
    const mc: Record<string, number | null> = {};
    try {
      const { fetchPairsForTokens } = await import("../collectors/dexscreener.js");
      const perChain = new Map<string, string[]>();
      for (const { chain, ca } of daftar) (perChain.get(chain) ?? perChain.set(chain, []).get(chain)!).push(ca);
      await Promise.all([...perChain].map(async ([chain, cas]) => {
        for (let i = 0; i < cas.length; i += 30) {
          const r = await fetchPairsForTokens(chain as never, cas.slice(i, i + 30), 60_000).catch(() => []);
          for (const t of r) { const k = cas.find((c) => c.toLowerCase() === t.address.toLowerCase()); if (k && t.mcapUsd) mc[`${chain}|${k}`] = t.mcapUsd; }
        }
      }));
    } catch { /* DexScreener gagal → kartu tanpa MC kini */ }
    return { pada: Date.now(), ok: true, status, mc };
  });

  // 🏢 KANTOR PIXEL (13 Okt 2026, boss: "kantor digital untuk agent2 profit machine" — opsi 2): tiap agen = job bot + jenis kartunya.
  // Hanya baca: statistik job (scheduler.ringkasJob) + kartu_log 24 jam + deteksi watcher cepat. Tanpa panggilan jaringan.
  app.get("/api/v2/kantor", async () => {
    const { ringkasJob } = await import("../scheduler.js");
    const job = new Map(ringkasJob().map((j) => [j.nama, j]));
    const db = getDb(), now = Date.now(), sejak = now - 86_400_000;
    const AGEN: Array<{ id: string; nama: string; ikon: string; tugas: string; job: string | null; jenis: string[] }> = [
      { id: "toptier", nama: "Top Tier", ikon: "🏆", tugas: "melapor tiap trader inti beli", job: "top-tier", jenis: ["top_tier", "top_tier_update"] },
      { id: "konf", nama: "Konfluensi", ikon: "🤝", tugas: "mencatat ≥ 2 top trader di 1 CA", job: "konfluensi-top", jenis: ["konfluensi_top"] },
      { id: "conv", nama: "Conviction", ikon: "🎯", tugas: "beli berkeyakinan + saringan", job: "conviction", jenis: ["conviction", "conviction_update"] },
      { id: "early", nama: "Early", ikon: "🌱", tugas: "token baru yang dibeli wallet bagus", job: "early", jenis: ["early"] },
      { id: "narasi", nama: "Narasi", ikon: "🌋", tugas: "narasi meledak + riset X", job: "narasi-meledak", jenis: ["narasi", "riset_x", "x_money"] },
      { id: "phoenix", nama: "Phoenix", ikon: "🐦‍🔥", tugas: "token mati bangkit (sambelikanlabs)", job: "phoenix", jenis: ["phoenix"] },
      { id: "fund", nama: "Analis", ikon: "🧭", tugas: "analisis fundamental", job: "fundamental", jenis: ["fundamental"] },
      { id: "satpam", nama: "Satpam Keluar", ikon: "👮", tugas: "cek on-chain trader sudah jual", job: "status-onchain", jenis: [] },
      { id: "akuntan", nama: "Akuntan", ikon: "📈", tugas: "harga sinyal → puncak → kini", job: "performa-sinyal", jenis: [] },
      { id: "watcher", nama: "Watcher Sol", ikon: "⚡", tugas: "intip wallet trader 1–2 dtk (QuickNode)", job: null, jenis: [] },
    ];
    const adaKartu = adaTabel("kartu_log"), adaCepat = adaTabel("cepat_deteksi");
    const agen = AGEN.map((g) => {
      const j = g.job ? job.get(g.job) : undefined;
      let n24 = 0, terakhir: { pada: number; judul: string | null } | null = null;
      if (g.jenis.length && adaKartu) {
        const ph = g.jenis.map(() => "?").join(",");
        n24 = (db.prepare(`SELECT COUNT(*) n FROM kartu_log WHERE jenis IN (${ph}) AND pada > ?`).get(...g.jenis, sejak) as { n: number }).n;
        terakhir = (db.prepare(`SELECT pada, judul FROM kartu_log WHERE jenis IN (${ph}) ORDER BY pada DESC LIMIT 1`).get(...g.jenis) as typeof terakhir) ?? null;
      }
      if (g.id === "watcher" && adaCepat) {
        n24 = (db.prepare("SELECT COUNT(*) n FROM cepat_deteksi WHERE waktu_deteksi > ?").get(sejak) as { n: number }).n;
        const r = db.prepare("SELECT waktu_deteksi pada, handle, symbol, usd FROM cepat_deteksi ORDER BY id DESC LIMIT 1").get() as { pada: number; handle: string; symbol: string | null; usd: number | null } | undefined;
        if (r) terakhir = { pada: r.pada, judul: `${r.handle} beli ${r.symbol ? "$" + r.symbol : "token"}${r.usd ? " $" + Math.round(r.usd) : ""}` };
      }
      const macet = !!j && (j.hang > 0 || j.gagalBeruntun >= 3 || (j.umurDetik >= 0 && j.umurDetik > j.intervalDetik * 5 + 60));
      const mati = !!g.job && !j;
      const kerja = !!terakhir && now - terakhir.pada < 3 * 60_000;
      return { ...g, keadaan: mati ? "libur" : macet ? "macet" : kerja ? "kerja" : "siaga", n24, terakhir,
        job: j ? { umurDetik: j.umurDetik, intervalDetik: j.intervalDetik, gagalBeruntun: j.gagalBeruntun, pesanGagal: j.pesanGagal } : null };
    });
    return { pada: now, ok: true, agen };
  });

  // 📈 PERFORMA SINYAL (5 Okt 2026): harga sinyal → puncak → kini, TOP 10, tonggak — panel Ringkasan (bentuk = API luar /performa)
  app.get("/api/v2/performa", async (req, reply) => {
    const q = req.query as { periode?: string; chain?: string; jenis?: string };
    const periode = q.periode ?? "24j";
    if (periode !== "hari" && periode !== "24j" && periode !== "7h") { reply.code(400); return { pada: Date.now(), ok: false, alasan: "periode = hari|24j|7h" }; }
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `chain tidak dikenal: ${q.chain}` }; }
    if (!adaTabel("sinyal_performa")) return { pada: Date.now(), ok: true, periode, ringkas: null, top: [], tonggak: [], semua: [] };
    const { bacaPerforma } = await import("../belajar/performaSinyal.js");
    const h = bacaPerforma({ periode, chain: q.chain || undefined, jenis: q.jenis && /^[a-z_]{2,30}$/.test(q.jenis) ? q.jenis : undefined });
    const logo = pencariLogo(), dgnLogo = <T extends { chain: string; ca: string }>(x: T) => ({ ...x, logo: logo(x.chain, x.ca) });
    return { ok: true, ...h, top: h.top.map(dgnLogo), tonggak: h.tonggak.map(dgnLogo), semua: h.semua.map(dgnLogo) };
  });

  // 🤝 KONFLUENSI TOP TRADER (5 Okt 2026): daftar yang sama dengan pesan ter-pin di topik — tab "Top Trader" Sinyal terbaru
  app.get("/api/v2/konfluensi-top", async () => {
    if (!adaTabel("kol_alert")) return { pada: Date.now(), ok: true, daftar: [], topTrader: [], jam: 24, minTrader: 2 };
    const { hitungKonfluensiTop } = await import("../belajar/konfluensiTop.js");
    const h = hitungKonfluensiTop(), logo = pencariLogo();
    return { pada: Date.now(), ok: true, ...h, daftar: h.daftar.map((k) => ({ ...k, logo: logo(k.chain, k.ca) })) };
  });

  // Watchlist runner (mikro_watch aktif) + ringkasan per state/chain/tier
  app.get("/api/v2/runner/kandidat", async () => daftarKandidatRunner());
  app.get("/api/v2/runner/kandidat/:tokenId", async (req, reply) => {
    const id = Number((req.params as { tokenId: string }).tokenId);
    const d = Number.isInteger(id) ? detailKandidatRunner(id) : null;
    if (!d) { reply.code(404); return { pada: Date.now(), ok: false, alasan: "token tidak ada" }; }
    return { ok: true, ...d };
  });
  // WALLET GABUNGAN (3 Okt 2026, boss: "kol ini sama aja fungsinya dengan wallet ... intinya wallet") — satu roster wallet bagus
  // (belajar/walletBagus.ts: pilihan ∪ roster Fomo ∪ wallet KOL dipercaya) + KOL/thesis + PnL 30h + beli terakhir. Cache memori 5 mnt.
  // Tiap wallet membawa `penilaian` (nilaiDompetChain.penilaianDompet, NILAI-POSISI-1 PER CHAIN wallet itu: vonis, bagus, kedaluwarsa, dicekPada,
  // label, angka, alasan, gagalTerakhir); ringkas.perVonis/punyaVonis/kedaluwarsa untuk chip filter kualitas di tab Wallet.
  app.get("/api/v2/wallet/gabung", async (req, reply) => {
    const q = req.query as { filter?: string; chain?: string };
    const filter = q.filter ?? "bagus", chain = q.chain ?? "semua";
    if (filter !== "bagus" && filter !== "kol" && filter !== "semua") { reply.code(400); return { pada: Date.now(), ok: false, alasan: `filter tidak dikenal: ${filter} (bagus|kol|semua)` }; }
    if (chain !== "semua" && !chainSah(chain)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: `chain tidak dikenal: ${chain} (semua|solana|bsc|robinhood|base)` }; }
    const r = await kumpulkanWalletGabungAsync({ filter, chain, bolehBasi: true });
    const logo = pencariLogo(); // objek roster di-cache bersama → salinan baris, bukan mutasi
    return { ...r, beli24j: r.beli24j.map((b) => ({ ...b, logo: logo(b.chain, b.ca) })) };
  });
  app.get("/api/v2/wallet/gabung/:chain/:wallet", async (req, reply) => {
    const { chain, wallet } = req.params as { chain: string; wallet: string };
    const w = wallet.trim();
    if (!chainSah(chain) || !/^[A-Za-z0-9]{20,64}$/.test(w)) { reply.code(400); return { pada: Date.now(), ok: false, alasan: "chain/alamat tidak valid" }; }
    const db = getDb();
    const a = daftarWalletBagus(chain, db).get(`${chain}|${kunciCa(chain, w)}`);
    if (!a) { reply.code(404); return { pada: Date.now(), ok: false, alasan: "wallet tidak ada di roster wallet bagus/KOL" }; }
    const now = Date.now();
    const beli = beliTerakhirWallet(a, { sejakMs: now - 30 * 86_400_000, maks: 30, traderId: petaTraderId(db) }, db);
    const beli7 = beli.filter((b) => b.ts >= now - 7 * 86_400_000);
    const isi: WalletGabung = { ...a, pnl30: pnl30Wallet(db, chain, a.wallet), beliTerakhir: beli7.slice(0, 3), terakhirAktif: beli7[0]?.ts ?? null };
    const varian = [...new Set([a.wallet, kunciCa(chain, a.wallet)])];
    const bukti = (db.prepare(`SELECT bukti FROM fomo_wallet WHERE chain = ? AND wallet IN (${varian.map(() => "?").join(", ")})`).all(chain, ...varian) as Array<{ bukti: string | null }>)
      .flatMap((r) => parseBukti(r.bukti)).map((b) => ({ simbol: b.simbol ?? null, token: b.token, alertPada: b.alertPada, txPada: b.txPada, verifikasi: b.verifikasi ?? null }))
      .sort((x, y) => (y.alertPada ?? 0) - (x.alertPada ?? 0));
    return { pada: now, ok: true, wallet: isi, beli, bukti };
  });
  // Wallet Memory (tabel wallet_profil / wallet_token, migrasi 046) — aman bila tabel masih kosong
  app.get("/api/v2/wallet/profil", async (req) => daftarProfilWallet(req.query as { chain?: string; tier?: string; limit?: string }));
  app.get("/api/v2/wallet/profil/:chain/:wallet", async (req) => { const p = req.params as { chain: string; wallet: string }; return detailProfilWallet(p.chain, p.wallet); });
  // Thesis KOL lintas sumber (DB saja)
  app.get("/api/v2/thesis/:ca", async (req) => {
    const ca = (req.params as { ca: string }).ca.trim();
    const chain = (req.query as { chain?: string }).chain;
    return { pada: Date.now(), thesis: thesisToken(ca, chain && chain !== "auto" ? chain : undefined) };
  });
  // Validasi trader inti 7 hari (trader_validasi) — hanya memberi tahu, trader_inti tidak diubah
  app.get("/api/v2/trader/validasi", async () => {
    const inti = kvGetJson<string[]>("trader_inti", []);
    const rows = adaTabel("trader_validasi") ? (getDb().prepare("SELECT * FROM trader_validasi ORDER BY peringatan DESC, COALESCE(hit_tp1, -1) DESC").all() as Array<Record<string, unknown> & { handle: string; peringatan: number }>) : [];
    const intiSet = new Set(inti.map((h) => h.toLowerCase()));
    return { pada: Date.now(), traderInti: inti, ringkas: { total: rows.length, peringatan: rows.filter((r) => r.peringatan).length, inti: rows.filter((r) => intiSet.has(r.handle.toLowerCase())).length }, validasi: rows.map((r) => ({ ...r, inti: intiSet.has(r.handle.toLowerCase()) })) };
  });

  return app;
}

export async function startDashboard(port: number): Promise<void> {
  const app = await buatApp();
  const dash = getConfig().dashboard;
  // Terbuka di IP server hanya bila ada password; tanpa password kembali ke 127.0.0.1.
  let host = dash.host;
  if (host !== "127.0.0.1" && host !== "localhost" && !dash.kataSandi) {
    logger.warn(`dashboard.host=${host} tanpa dashboard.kataSandi — ditolak, dashboard tetap di 127.0.0.1`);
    host = "127.0.0.1";
  }
  await app.listen({ port, host });
  logger.info(`Dashboard v2: http://${host === "0.0.0.0" ? "<IP server>" : host}:${port}${dash.kataSandi ? " (dengan login)" : ""}`);
}
