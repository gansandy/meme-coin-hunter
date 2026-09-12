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
import { getDb, kvGet, kvSet } from "../db/database.js";
import { isHostBanned } from "../util/http.js";
import { logger } from "../util/logger.js";
import { isPaused } from "./penilaian.js";

// PENGAMATAN: menyegarkan token yang sedang dipantau (snapshot untuk tren,
// deteksi rug), dan SAPUAN RUG untuk token yang sudah tidak dipantau — di situlah
// sebagian besar rug terjadi tanpa pernah tercatat. Hanya di mode AKTIF.

function tandaiRug(id: number, alasan: string): void {
  setTokenStatus(id, "RUGGED", alasan);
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
  for (const r of db.prepare("SELECT key, value FROM kv WHERE key LIKE 'runner_%' AND key NOT LIKE 'runner_alert_%' AND key NOT LIKE 'runner_terbukti_%'").all() as Array<{ key: string; value: string }>) {
    try { const j = JSON.parse(r.value) as { pada: number; skor: number }; const id = Number(r.key.slice(7)); if (Number.isFinite(id) && j.pada >= sejak && j.skor >= 40) runner.push({ id, skor: j.skor }); } catch { /* abaikan */ }
  }
  for (const r of runner.sort((a, b) => b.skor - a.skor)) ids.add(r.id);
  // 12 Sep 2026 (user, $ALLINU): token ber-alert KOL 24 jam tetap dipotret per menit SESUDAH posisi tutup — fase distribusi/absorpsi
  // sesudah lari terjadi justru di situ (sebelumnya ALLINU kosong 16 jam). Urut alert terbaru.
  try {
    for (const r of db.prepare("SELECT t.id FROM tokens t JOIN kol_alert a ON lower(a.ca) = lower(t.address) AND (a.chain IS NULL OR a.chain = t.chain) WHERE a.pada > ? AND t.status <> 'RUGGED' GROUP BY t.id ORDER BY MAX(a.pada) DESC LIMIT 200").all(Date.now() - 24 * 3600e3) as Array<{ id: number }>) ids.add(r.id);
  } catch { /* tabel belum ada */ }
  for (const r of db.prepare("SELECT key FROM kv WHERE key LIKE 'call_smart_%'").all() as Array<{ key: string }>) ids.add(Number(r.key.slice(11)));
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
