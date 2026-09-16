// ============================================================================
// VARIAN AP — POST PERTAMA GRUP ALPHA (17 Sep 2026, riset docs/riset/hasil-b.md keluarga B).
//
// Bukti: dari semua bentuk konfluensi alert copyfomo yang diuji 14 hari dengan fee nyata, TIDAK SATU PUN untung
// (kendali "alert pertama" SOL+RH tanpa posisi terbaik −1875.9; k2/10m −566.0; laju 3/jam −915.7). Yang untung hanya
// ATENSI grup alpha: masuk pada POST PERTAMA sebuah token di grup fomomulti (chain Solana), token yang SUDAH ada di
// tabel tokens sebelum post (buang bias "ditemukan karena pump"). Modal $40, jeda masuk 45 dtk, exit SL25 TP150 jual
// 50 % trailing 30 time stop 60: n 116, menang 32,8 %, total +1046.3, tanpa posisi terbaik +866.8, kedua paruh positif
// (+688.2/+49.8, n 59/57), 4/4 exit tetangga positif, hari terbesar 29 %, DD −178.6.
//
// UMUR EDGE ±2 MENIT: dengan exit yang sama, tanpa-terbaik jatuh +1110.6 (45 dtk) → +539.8 (3 mnt, paruh 2 negatif) →
// −226.6 (10 mnt). Karena itu jalur ini dipasang di sesiPengguna.ts LANGSUNG pada pesan Telegram (regex CA, tanpa
// menunggu tick pembacaAlpha yang 5 mnt + panggilan LLM); posisi hanya dibuka bila latensi ≤ ap.maksLatensiDetik.
//
// Tidak ada saringan F4/gerbang: sebaran uji = sebaran live. Live hanya ikut lewat gerbang otomatis edgeTrader.ptSiapTick.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getTokenById, listOpenPositions } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export const KODE_AP = "AP";
const KV_AP = "ap_sudah_"; // + ca huruf kecil → waktu CA itu pertama kali terlihat di chat alpha
const RE_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

/** Alamat Solana (base58) di dalam teks pesan. EVM sengaja dibuang: edge ini hanya terbukti di Solana. */
export function caSolanaDariTeks(teks: string): string[] {
  const out = new Set<string>();
  for (const m of teks.match(RE_SOL) ?? []) {
    if (/^[0-9]+$/.test(m) || /^[a-zA-Z]+$/.test(m)) continue; // kata/angka panjang, bukan alamat
    if (m.startsWith("0x")) continue;
    out.add(m);
  }
  return [...out];
}

function kvBaca(db: Database.Database, key: string): string | null {
  return (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
}
function kvTulis(db: Database.Database, key: string, value: string): void {
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export interface HasilPeriksaAp {
  ok: boolean;
  alasan: string | null;
  tokenId: number | null;
  chain: string | null;
  symbol: string | null;
}

/**
 * Keputusan masuk AP untuk SATU CA — tanpa jaringan, tanpa membuka posisi (bisa diuji dengan DB in-memory).
 * Syarat: (1) CA belum pernah terlihat di chat alpha (kv ap_sudah_<ca>) DAN belum punya baris caller_post lebih
 * awal (post pertama), (2) token sudah ada di tabel tokens pada salah satu `chains` dengan first_seen_at < waktu post.
 * CA yang lolos syarat (1) SELALU ditandai di kv — post ke-2 dst. untuk token yang sama tidak boleh masuk lagi,
 * walaupun posisi pertama batal (token belum dikenal, kuota penuh, harga tidak segar).
 */
export function periksaAp(db: Database.Database, ca: string, pada: number, opsi: { chains: string[] }): HasilPeriksaAp {
  const kosong = { tokenId: null, chain: null, symbol: null };
  const kunci = KV_AP + ca.toLowerCase();
  if (kvBaca(db, kunci) !== null) return { ok: false, alasan: "CA sudah pernah diposting/terlihat di grup alpha", ...kosong };
  const postLama = db.prepare("SELECT 1 FROM caller_post WHERE lower(ca) = lower(?) AND pada < ? LIMIT 1").get(ca, pada);
  if (postLama) {
    kvTulis(db, kunci, String(pada));
    return { ok: false, alasan: "sudah ada caller_post lebih awal untuk CA ini (bukan post pertama)", ...kosong };
  }
  kvTulis(db, kunci, String(pada));
  if (opsi.chains.length === 0) return { ok: false, alasan: "ap.chains kosong", ...kosong };
  const tok = db.prepare(
    `SELECT id, chain, symbol, first_seen_at FROM tokens WHERE lower(address) = lower(?) AND chain IN (${opsi.chains.map(() => "?").join(",")}) ORDER BY first_seen_at ASC LIMIT 1`,
  ).get(ca, ...opsi.chains) as { id: number; chain: string; symbol: string | null; first_seen_at: number } | undefined;
  if (!tok) return { ok: false, alasan: `token belum ada di tabel tokens (${opsi.chains.join("/")})`, ...kosong };
  if (!(tok.first_seen_at < pada)) return { ok: false, alasan: "token baru ditemukan bot pada/ sesudah post (bias ditemukan karena pump)", tokenId: tok.id, chain: tok.chain, symbol: tok.symbol };
  return { ok: true, alasan: null, tokenId: tok.id, chain: tok.chain, symbol: tok.symbol };
}

export interface PesanAlphaAp { pada: number; chat: string; msgId: number; teks: string }

/**
 * Jalur CEPAT dari sesiPengguna.ts: pesan grup alpha → CA Solana → posisi paper AP.
 * Tidak memanggil LLM dan tidak menunggu job; satu-satunya panggilan jaringan ada di bukaPosisiUji (penyegaran harga).
 */
export async function prosesPostAlphaAp(p: PesanAlphaAp): Promise<void> {
  const cfg = getConfig();
  const c = cfg.ap;
  if (!c.aktif) return;
  const db = getDb();
  for (const ca of caSolanaDariTeks(p.teks)) {
    const hasil = periksaAp(db, ca, p.pada, { chains: c.chains });
    if (!hasil.ok || hasil.tokenId === null) {
      if (hasil.alasan) logger.debug(`AP lewat ${ca.slice(0, 8)}… (@${p.chat}): ${hasil.alasan}`);
      continue;
    }
    const token = getTokenById(hasil.tokenId);
    if (!token) continue;
    const latensiDtk = Math.round((Date.now() - p.pada) / 1000);
    if (latensiDtk > c.maksLatensiDetik) {
      // Edge post grup alpha habis dalam hitungan menit (hasil-b: 45 dtk +1110.6 → 3 mnt +539.8 → 10 mnt −226.6)
      notify(`⚪ AP lewat $${token.symbol ?? "?"} (@${p.chat}): telat ${latensiDtk} dtk sesudah post (batas ${c.maksLatensiDetik} dtk) — edge post grup alpha habis dalam beberapa menit.`);
      continue;
    }
    const terbuka = listOpenPositions().filter((x) => {
      const v = db.prepare("SELECT value FROM kv WHERE key = ?").get(`varian_posisi_${x.id}`) as { value: string } | undefined;
      return v?.value === KODE_AP && getTokenById(x.token_id)?.chain === token.chain;
    }).length;
    if (terbuka >= c.maksPosisiChain) {
      notify(`⚪ AP lewat $${token.symbol ?? "?"} (@${p.chat}, ${token.chain}): sudah ${terbuka} posisi AP terbuka di chain ini (batas ${c.maksPosisiChain}).`);
      continue;
    }
    if (!((token.price_usd ?? 0) > 0)) continue;
    const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
    const x = c.exit;
    const plan: TradePlan = {
      capitalUsd: modal,
      rungs: [{ label: "UJI_AP", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
      slPct: x.sl, slStrukturalPrice: null,
      tps: [{ naikPct: x.tp1, jualPorsi: x.porsi }],
      trailingPct: x.trail, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
      catatan: [`Varian AP (post pertama grup alpha @${p.chat}, ${token.chain}): SL −${x.sl}%, TP1 +${x.tp1}% jual ${Math.round(x.porsi * 100)}%, sisa trailing ${x.trail}% dari puncak; time stop ${x.ts} mnt bila < +10%.`],
    };
    const pos = await bukaPosisiUji(token, plan, KODE_AP);
    if (!pos) continue;
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_AP, timeStopMenit: x.ts, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: 0 }));
    const live = cfg.gmgnTrade.chains.includes(token.chain as never) && (cfg.gmgnTrade.varianChain[token.chain] ?? cfg.gmgnTrade.varian).includes(KODE_AP);
    const teks = `🅰️ AP (post pertama grup alpha @${p.chat}, ${token.chain}) $${token.symbol ?? "?"}: posisi paper #${pos.id} $${modal}${live ? " — LIVE mengikuti" : ""}.\n` +
      `Masuk ${latensiDtk} dtk sesudah post (batas ${c.maksLatensiDetik} dtk) · token sudah dilacak bot sebelum post.\n` +
      `Exit: SL −${x.sl}%, TP1 +${x.tp1}% jual ${Math.round(x.porsi * 100)}%, sisa trailing ${x.trail}%, time stop ${x.ts} mnt bila < +10%.\nCA:\n\`${token.address}\``;
    notify(teks); notifySinyal(teks);
    logger.info(`AP: posisi #${pos.id} $${token.symbol ?? "?"} ${token.chain} dari @${p.chat} (latensi ${latensiDtk} dtk)`);
  }
}
