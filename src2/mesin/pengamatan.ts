import { getConfig } from "../config.js";
import {
  getMaxSnapshotLiquidity,
  getTokenById,
  insertSnapshot,
  listRugTerbuktiDariData,
  listRuggedBelumDikredit,
  listTokenUntukSapuanRug,
  listTokensByStatus,
  setTokenStatus,
  upsertToken,
} from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { creditEarlyHoldersForToken } from "../belajar/walletrep.js";
import { getDb, kvGet, kvSet, rentangAwalan } from "../db/database.js";
import { tokenBerAlertKol } from "../db/tokenAlert.js";
import { isHostBanned } from "../util/http.js";
import { logger } from "../util/logger.js";
import { isPaused } from "./penilaian.js";
import { daftarTokenTindakLanjut } from "../belajar/observasiLedger.js";

// PENGAMATAN: menyegarkan token yang sedang dipantau (snapshot untuk tren,
// deteksi rug), dan SAPUAN RUG untuk token yang sudah tidak dipantau — di situlah
// sebagian besar rug terjadi tanpa pernah tercatat. Hanya di mode AKTIF.

function tandaiRug(id: number, alasan: string): void {
  setTokenStatus(id, "RUGGED", alasan);
}

// ATENSI BERTAHAN (17 Sep 2026, docs/riset/rekon-paper.md): rekonsiliasi menemukan 52 token yang
// snapshot-nya BASI > 6 jam padahal atensinya belum padam — jalur harga yang putus membuat posisi tidak
// bisa dinilai ulang (sebab (f) = +$2.522 dari selisih $10.686) dan membuat kapitulasi.ts (varian MK) menilai
// dasar dari data lama. Token dengan ≥ 3 handle alert BELI yang tersebar ≥ 2 HARI tetap dipotret sampai
// 7 HARI sejak alert terakhir — bukan hanya 24 jam seperti daftar panas biasa.
// Hemat kuota: paling banyak ATENSI_MAKS token, dan tiap token paling cepat tiap 2 menit (tick sendiri 60 dtk).
const ATENSI_MAKS = 60;
const ATENSI_JEDA_MS = 120_000;
const ATENSI_HANDLE_MIN = 3;
const ATENSI_RENTANG_MS = 2 * 24 * 3600e3;
const ATENSI_UMUR_MS = 7 * 24 * 3600e3;
const atensiTerakhir = new Map<number, number>();

/** Token ber-atensi bertahan (≥ 3 handle alert beli, tersebar ≥ 2 hari, alert terakhir ≤ 7 hari). */
export function daftarTokenAtensi(kini = Date.now(), maks = ATENSI_MAKS, dbUji?: { prepare: (sql: string) => { all: (...p: unknown[]) => unknown[] } }): number[] {
  try {
    // Dihitung dari sisi ALERT dulu lalu dipetakan ke tokens per CA lewat indeks (chain, lower(address)). 25 Sep 2026: join
    // `lower(t.address) = a.ca` tanpa chain memindai SELURUH tokens (11 dtk per tick di server) — kini `chain IN (…)` berindeks.
    const d = dbUji ?? getDb();
    const alert = d.prepare(
      `SELECT lower(ca) ca, MAX(pada) terakhir
         FROM kol_alert WHERE pada > ? AND (arah IS NULL OR arah = 'beli')
        GROUP BY lower(ca)
       HAVING COUNT(DISTINCT handle) >= ? AND MAX(pada) - MIN(pada) >= ?
        ORDER BY terakhir DESC`,
    ).all(kini - ATENSI_UMUR_MS, ATENSI_HANDLE_MIN, ATENSI_RENTANG_MS) as Array<{ ca: string }>;
    const CH = ["solana", "bsc", "base", "robinhood", "arc"];
    const cari = d.prepare(`SELECT id FROM tokens WHERE chain IN (${CH.map(() => "?").join(",")}) AND lower(address) = ? AND status <> 'RUGGED'`);
    const hasil: number[] = [];
    for (const a of alert) {
      for (const r of cari.all(...CH, a.ca) as Array<{ id: number }>) if (!hasil.includes(r.id)) hasil.push(r.id);
      if (hasil.length >= maks) break;
    }
    return hasil.slice(0, Math.floor(maks));
  } catch {
    return []; // tabel kol_alert belum ada
  }
}

// TOKEN PANAS: snapshot tiap menit (user 4 Sep 2026: kepadatan data ala HOOD) untuk token
// yang sedang runner (kv runner_<id> ≥ 40 dalam 30 mnt), dipegang posisi terbuka, atau ada di
// antrean call. Panggilan batch DexScreener per chain — 10 Sep 2026 (watchlist mikro, rencana §1.5):
// kv runner_<id> kini ditulis job runner-watchlist untuk semua anggota watchlist, jadi daftar per chain
// tidak lagi DIPOTONG 30 tetapi dipecah CHUNK 30 alamat per panggilan (fetchPairsForTokens); batas total
// cfg.runnerWatch.maksSnapshotPanas. Urutan: posisi terbuka → runner_ (skor tertinggi dulu) → call.
export async function refreshPanasTick(): Promise<void> {
  if (isPaused()) return;
  const db = getDb();
  const sejak = Date.now() - 30 * 60e3;
  const ids = new Set<number>();
  for (const p of db.prepare("SELECT token_id FROM positions WHERE status = 'OPEN'").all() as Array<{ token_id: number }>) ids.add(p.token_id);
  const runner: Array<{ id: number; skor: number }> = [];
  // Rentang kunci (bukan LIKE) — memakai PK kv; LIKE memindai seluruh kv (2,1–2,6 dtk tiap menit di server). Lihat rentangAwalan.
  for (const r of db.prepare("SELECT key, value FROM kv WHERE key >= ? AND key < ? AND key NOT LIKE 'runner_alert_%' AND key NOT LIKE 'runner_terbukti_%'").all(...rentangAwalan("runner_")) as Array<{ key: string; value: string }>) {
    try { const j = JSON.parse(r.value) as { pada: number; skor: number }; const id = Number(r.key.slice(7)); if (Number.isFinite(id) && j.pada >= sejak && j.skor >= 40) runner.push({ id, skor: j.skor }); } catch { /* abaikan */ }
  }
  for (const r of runner.sort((a, b) => b.skor - a.skor)) ids.add(r.id);
  // KANDIDAT NADIR (25 Sep 2026): token yang sudah puncak ≥ 3× harga alert pertama tetapi BELUM dipicu. Pemicu nadir
  // (sentuh 10–30 % puncak) terjadi berhari-hari sesudah alert — tanpa ini snapshot berhenti 24 jam sesudah alert KOL
  // dan 71/80 kandidat buta harga (basi 21–340 jam), sehingga paper nadir_* tidak pernah terpicu. ≤ 100 token, 14 hari (= UMUR_MAKS nadir).
  try {
    for (const r of db.prepare(`SELECT t.id FROM nadir_status n JOIN tokens t ON t.chain = n.chain AND lower(t.address) = lower(n.ca)
      WHERE n.dipicu_pada IS NULL AND n.puncak >= 3 * n.harga_a AND n.pertama_alert_pada > ? ORDER BY n.puncak_pada DESC LIMIT 100`).all(Date.now() - 14 * 86_400_000) as Array<{ id: number }>) ids.add(r.id);
  } catch { /* tabel nadir belum ada */ }
  // TANGGA KOL AKTIF (25 Sep 2026): watchlist Jewawut (tangga_kol) menunggu harga menyentuh level support — PAIR menyentuh
  // level 5M (24 Sep 19:30, low 4,92M) lalu memantul +24 % dalam 90 mnt, tetapi TIDAK tercatat terisi karena token tanpa
  // snapshot (pengecek hanya melihat harga saat cek). Token tangga yang belum selesai ikut dipotret per menit.
  try {
    for (const r of db.prepare(`SELECT t.id FROM tangga_kol k JOIN tokens t ON t.chain = k.chain AND lower(t.address) = lower(k.ca)
      WHERE k.status IN ('menunggu', 'sebagian') AND k.berlaku_sampai > ? LIMIT 50`).all(Date.now()) as Array<{ id: number }>) ids.add(r.id);
  } catch { /* tabel tangga_kol belum ada */ }
  // BDY (26 Sep 2026): pilihan Badidoyo yang masih dipegang paper/live ikut dipotret per menit (token_snapshots untuk evaluasi & penjaga
  // harga). Baris tokens dibuat oleh bacaan batch job bdy.
  try {
    for (const r of db.prepare(`SELECT t.id FROM bdy_posisi b JOIN tokens t ON t.chain = 'solana' AND t.address = b.ca
      WHERE b.status IN ('MENUNGGU', 'TERBUKA', 'TP') ORDER BY b.id DESC LIMIT 100`).all() as Array<{ id: number }>) ids.add(r.id);
  } catch { /* tabel bdy_posisi belum ada */ }
  // Atensi bertahan (7 hari) — ditambahkan SEBELUM daftar 24 jam agar tidak terpotong maksSnapshotPanas.
  {
    const kini = Date.now();
    let nAtensi = 0;
    for (const id of daftarTokenAtensi(kini)) {
      if (kini - (atensiTerakhir.get(id) ?? 0) < ATENSI_JEDA_MS) continue;
      atensiTerakhir.set(id, kini);
      ids.add(id);
      nAtensi++;
    }
    if (atensiTerakhir.size > 5_000) atensiTerakhir.clear();
    if (nAtensi > 0) logger.debug(`Atensi bertahan: ${nAtensi} token disegarkan (≥ ${ATENSI_HANDLE_MIN} handle, tersebar ≥ 2 hari, ≤ 7 hari)`);
  }
  // ARUS-2 (20 Sep 2026): token PIPA AKTIF (lolos T1 → T2/T3/T3D/PLAN/T4/SIAP ≤ 24 j) ikut dipotret per menit — cek mikro #1/#3/#4/#8 butuh deret
  // harga + likuiditas as-of; tanpa ini token pipa yang alert KOL-nya > 24 jam / terpotong batas 320 hanya punya lilin 15 m & likuiditas sejak T4.
  // Kolektor yang SAMA (batch DexScreener 30 alamat/panggilan) — ≤ 12 token → paling banyak +1 panggilan per chain per menit, biasanya +0.
  try {
    const ca = getConfig().pipa;
    if (ca.aktif && ca.arus.snapshotPanas) for (const r of db.prepare("SELECT token_id id FROM pipa_token WHERE token_id IS NOT NULL AND (status IN ('PLAN', 'T4_ANTRE', 'T4_JALAN', 'T3D_ANTRE', 'T3D_JALAN', 'T3_ANTRE', 'T3_JALAN', 'T2_ANTRE', 'T2_JALAN') OR (status = 'SIAP' AND diperbarui_pada > ?)) ORDER BY diperbarui_pada DESC LIMIT ?").all(Date.now() - ca.arus.siapJam * 3600e3, ca.arus.maksToken) as Array<{ id: number }>) ids.add(r.id);
  } catch { /* tabel pipa belum ada */ }
  // 12 Sep 2026 (user, $ALLINU): token ber-alert KOL 24 jam tetap dipotret per menit SESUDAH posisi tutup — fase distribusi/absorpsi
  // sesudah lari terjadi justru di situ (sebelumnya ALLINU kosong 16 jam). Urut alert terbaru.
  try {
    for (const id of tokenBerAlertKol(db, Date.now() - 24 * 3600e3).slice(0, 200)) ids.add(id);
  } catch { /* tabel belum ada */ }
  for (const r of db.prepare("SELECT key FROM kv WHERE key >= ? AND key < ?").all(...rentangAwalan("call_smart_")) as Array<{ key: string }>) ids.add(Number(r.key.slice(11)));
  // FOLLOW-UP PROSPEKTIF (18 Sep 2026, perintah Astra). Kandidat shadow ledger yang horizonnya BELUM lewat
  // tetap dipotret — TERMASUK yang DITOLAK. Tanpa ini kolektor berhenti memantau token yang ditolak dan
  // penyebutnya hancur: pada retro bundle 15 hari, 1.686 dari 1.891 token 'ditolak karena bundle' tidak punya
  // satu pun harga acuan, sehingga perbandingannya menguntungkan kelompok yang ditolak. Dibatasi 60 token per
  // tick; keputusan "diikuti" sudah dibekukan per kandidat (sampling deterministik hash-ID) SEJAK keputusan.
  try { for (const id of daftarTokenTindakLanjut(db, Date.now(), 60)) ids.add(id); } catch { /* tabel belum ada */ }
  const byChain = new Map<Chain, string[]>();
  for (const id of [...ids].slice(0, getConfig().runnerWatch.maksSnapshotPanas)) {
    const t = getTokenById(id);
    if (!t || t.status === "RUGGED") continue;
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
  }
  let n = 0;
  for (const [chain, addrs] of byChain) {
    const fresh = await fetchPairsForTokens(chain, addrs); // chunk 30 alamat per panggilan di dalamnya
    for (const f of fresh) {
      const row = upsertToken(f);
      insertSnapshot(row.id, {
        priceUsd: row.price_usd, mcapUsd: row.mcap_usd, liquidityUsd: row.liquidity_usd,
        vol24hUsd: row.vol24h_usd, holderCount: row.holder_count,
        vol1hUsd: row.vol1h_usd, buys1h: row.buys1h, sells1h: row.sells1h,
      });
      n++;
    }
  }
  if (n > 0) logger.debug(`Snapshot token panas: ${n} token`);
}

export async function refreshWatchedTick(): Promise<void> {
  if (isPaused()) return;
  const cfg = getConfig();
  const watched = [...listTokensByStatus("WATCHING", 30), ...listTokensByStatus("PROPOSED", 20)];
  const byChain = new Map<Chain, string[]>();
  for (const t of watched) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
  }
  for (const [chain, addrs] of byChain) {
    const fresh = await fetchPairsForTokens(chain, addrs);
    for (const f of fresh) {
      const row = upsertToken(f);
      insertSnapshot(row.id, {
        priceUsd: row.price_usd, mcapUsd: row.mcap_usd, liquidityUsd: row.liquidity_usd,
        vol24hUsd: row.vol24h_usd, holderCount: row.holder_count,
        vol1hUsd: row.vol1h_usd, buys1h: row.buys1h, sells1h: row.sells1h,
      });
      const maxLiq = getMaxSnapshotLiquidity(row.id);
      if (row.status !== "RUGGED" && maxLiq !== null && maxLiq >= cfg.screener.likuiditasMinUsd && (row.liquidity_usd ?? 0) < maxLiq * 0.2) {
        tandaiRug(row.id, "Likuiditas ditarik >80% dari puncak");
      }
    }
  }
}

export async function sweepRugTick(): Promise<void> {
  if (isPaused()) return;
  const cfg = getConfig();

  // A — gratis: rug yang sudah terbukti dari data tersimpan
  let dariData = 0;
  const lantai = Math.max(2_000, cfg.screener.likuiditasMinUsd * 0.25);
  for (const t of listRugTerbuktiDariData(cfg.screener.likuiditasMinUsd, lantai)) {
    tandaiRug(t.id, "Likuiditas ditarik >80% dari puncak (sapuan)");
    dariData++;
  }

  // B — cek ulang lewat DexScreener (batch 30), yang paling lama tidak ditengok dulu
  const kandidat = listTokenUntukSapuanRug(cfg.screener.likuiditasMinUsd, Date.now() - 24 * 3_600_000, 120);
  const byChain = new Map<Chain, string[]>();
  for (const t of kandidat) {
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
  }
  let ditemukan = 0;
  for (const [chain, addrs] of byChain) {
    for (let i = 0; i < addrs.length; i += 30) {
      for (const f of await fetchPairsForTokens(chain, addrs.slice(i, i + 30))) {
        const row = upsertToken(f);
        const maxLiq = getMaxSnapshotLiquidity(row.id);
        if (row.status !== "RUGGED" && maxLiq !== null && maxLiq >= cfg.screener.likuiditasMinUsd && (row.liquidity_usd ?? 0) < maxLiq * 0.2) {
          tandaiRug(row.id, "Likuiditas ditarik >80% dari puncak (sapuan)");
          ditemukan++;
        }
      }
    }
  }

  // C — kredit rekam jejak wallet, berurutan, 8 per tick (bukan banjir 500 sekaligus).
  // Kalau GMGN sedang mem-ban (sering tepat saat start, berbenturan dengan penemuan),
  // lewati tick ini: mencoba sekarang hanya membakar jatah 3 percobaan per token.
  if (isHostBanned("openapi.gmgn.ai")) {
    if (dariData + ditemukan > 0) logger.info(`Sapuan rug: ${dariData} dari data, ${ditemukan} dari API (${kandidat.length} dicek); kredit ditunda (GMGN mem-ban).`);
    return;
  }
  const antre = listRuggedBelumDikredit(8);
  let dikredit = 0;
  for (const t of antre) {
    const kunci = `wcredit_coba_${t.id}`;
    const coba = Number(kvGet(kunci) ?? "0") + 1;
    kvSet(kunci, String(coba));
    try {
      await creditEarlyHoldersForToken(t.id, "rug");
    } catch (err) {
      logger.warn({ err: String(err) }, `Kredit rug #${t.id} gagal`);
    }
    if (kvGet(`wcredit_${t.id}_rug`) !== null) dikredit++;
    else if (coba >= 3) kvSet(`wcredit_gagal_${t.id}`, "1");
  }
  if (dariData + ditemukan + antre.length > 0) {
    logger.info(`Sapuan rug: ${dariData} dari data, ${ditemukan} dari API (${kandidat.length} dicek); kredit ${dikredit}/${antre.length}.`);
  }
}
