import { loadConfig, getConfig } from "./config.js";
import { getDb } from "./db/database.js";
import { logger } from "./util/logger.js";
import { registerJob, startScheduler } from "./scheduler.js";
import { discoveryTick, decisionTick, newsTick, refreshWatchedTick, sweepRugTick } from "./engine/pipeline.js";
import { monitorTick } from "./paper/positionManager.js";
import { initPortfolio } from "./paper/portfolio.js";
import { startBot, announceStartup, sendMessage, buatLaporan } from "./telegram/bot.js";
import { startDashboard } from "./dashboard/server.js";
import { expireOldPendingProposals } from "./db/repos.js";
import { jakartaHour, jakartaDateKey } from "./util/time.js";
import { kvGet, kvSet } from "./db/database.js";

async function main(): Promise<void> {
  logger.info("🐾 Meme Coin Hunter dimulai…");
  const cfg = loadConfig();
  getDb();
  initPortfolio();
  backfillSkorLama();
  dedupeEvmAddresses();
  resetSalahTolak();
  bersihkanNarasiBerita();
  potongNamaSpam();
  buangKandidatLama();
  resetReputasiWallet();

  const botOk = await startBot();
  await startDashboard();

  // --- Jadwal kerja ---
  registerJob("discovery", () => getConfig().screener.intervalMenit * 60_000, discoveryTick);
  // Penilaian jalan LEBIH SERING dari discovery: antrean kandidat harus cepat habis
  // supaya token baru tidak keburu basi (penting untuk ape).
  registerJob("decision", () => getConfig().screener.intervalPenilaianDetik * 1000, decisionTick);
  registerJob("posisi", () => 45_000, monitorTick);
  registerJob("berita", () => 10 * 60_000, newsTick);
  registerJob("refresh-watch", () => 15 * 60_000, refreshWatchedTick);
  // Sapuan rug menengok token yang sudah tidak dipantau lagi (termasuk yang
  // DITOLAK) — di situlah sebagian besar rug terjadi tanpa pernah kita catat.
  // Dijalankan segera saat start: tahap A murni baca DB (tanpa API), dan saat ini
  // ada tumpukan besar token yang sudah terbukti rug tapi masih berstatus WATCHING.
  registerJob("sapuan-rug", () => 20 * 60_000, sweepRugTick, { runImmediately: true });
  registerJob("wallet-scout", () => 60 * 60_000, async () => {
    const { runWalletScout } = await import("./engine/walletScout.js");
    await runWalletScout(3);
  });
  // Sinyal memecoin cepat basi — penilaian berumur >45 menit sudah tidak
  // mencerminkan keadaan pasar. Dicek tiap 5 menit, bukan 30.
  registerJob("bersih-bersih", () => 5 * 60_000, async () => {
    const expired = expireOldPendingProposals(
      getConfig().screener.umurSinyalBasiMenit * 60_000,
    );
    for (const p of expired) {
      await sendMessage(`⌛ Proposal #${p.id} kedaluwarsa tanpa keputusan — dilewati.`);
    }
  });
  registerJob("laporan-harian", () => 60_000, async () => {
    const jam = getConfig().telegram.jamLaporanHarian;
    const today = jakartaDateKey();
    if (jakartaHour() === jam && kvGet("laporan_terakhir") !== today) {
      kvSet("laporan_terakhir", today);
      await sendMessage(buatLaporan());
    }
  });

  startScheduler();
  logger.info(
    `Siap. Mode ${cfg.umum.modeTrading}/${cfg.umum.modeEksekusi}, dashboard http://127.0.0.1:${cfg.dashboard.port}` +
      (botOk ? ", Telegram aktif." : ", Telegram BELUM dikonfigurasi (npm run setup)."),
  );
  if (botOk) announceStartup();

  // Jalankan discovery pertama segera
  await discoveryTick();
  await decisionTick();
}

// Sekali jalan: salin skor yang tersimpan di teks keterangan lama ("Skor 45 ...")
// ke kolom last_score yang baru, supaya kolom Skor di dashboard tidak kosong.
function backfillSkorLama(): void {
  if (kvGet("backfill_score_v1") !== null) return;
  const db = getDb();
  const rows = db
    .prepare("SELECT id, reject_reason FROM tokens WHERE last_score IS NULL AND reject_reason LIKE 'Skor %'")
    .all() as Array<{ id: number; reject_reason: string }>;
  let n = 0;
  for (const r of rows) {
    const m = r.reject_reason.match(/Skor (\d+)/);
    if (m) {
      db.prepare("UPDATE tokens SET last_score = ?, last_scored_at = ? WHERE id = ?").run(Number(m[1]), Date.now(), r.id);
      n++;
    }
  }
  kvSet("backfill_score_v1", "1");
  if (n > 0) logger.info(`Backfill skor lama: ${n} token.`);
}

// Sekali jalan: gabungkan token EVM yang tercatat dobel karena beda huruf besar/kecil alamat.
function dedupeEvmAddresses(): void {
  if (kvGet("dedupe_evm_v1") !== null) return;
  const db = getDb();
  const rows = db
    .prepare("SELECT id, chain, address, last_updated_at FROM tokens WHERE chain != 'solana'")
    .all() as Array<{ id: number; chain: string; address: string; last_updated_at: number }>;
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.chain}:${r.address.toLowerCase()}`;
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }
  let merged = 0;
  for (const arr of groups.values()) {
    if (arr.length < 2) {
      // pastikan yang tunggal pun tersimpan lowercase
      const r = arr[0]!;
      if (r.address !== r.address.toLowerCase()) {
        db.prepare("UPDATE tokens SET address = ? WHERE id = ?").run(r.address.toLowerCase(), r.id);
      }
      continue;
    }
    // Keeper: utamakan baris yang alamatnya SUDAH lowercase (hindari bentrok UNIQUE saat rename)
    arr.sort((a, b) => {
      const al = a.address === a.address.toLowerCase() ? 1 : 0;
      const bl = b.address === b.address.toLowerCase() ? 1 : 0;
      if (al !== bl) return bl - al;
      return b.last_updated_at - a.last_updated_at;
    });
    const keeper = arr[0]!;
    for (const dup of arr.slice(1)) {
      db.prepare("UPDATE tokens SET status = 'IGNORED', reject_reason = 'Duplikat alamat (huruf besar/kecil)' WHERE id = ?").run(dup.id);
      merged++;
    }
    if (keeper.address !== keeper.address.toLowerCase()) {
      db.prepare("UPDATE tokens SET address = ? WHERE id = ?").run(keeper.address.toLowerCase(), keeper.id);
    }
  }
  kvSet("dedupe_evm_v1", "1");
  if (merged > 0) logger.info(`Dedupe alamat EVM: ${merged} duplikat digabung.`);
}

// Sekali jalan: token yang ditolak karena bug pembacaan LP launchpad (Pump.fun/Flap
// selalu lock_percent=0 padahal LP di-burn protokol) dikembalikan untuk dinilai ulang.
function resetSalahTolak(): void {
  if (kvGet("reset_lp_bug_v2") !== null) return;
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE tokens SET status='NEW', reject_reason=NULL
       WHERE status='REJECTED' AND (
         reject_reason LIKE '%Likuiditas tidak terkunci%'
         OR reject_reason LIKE '%Holder cuma 0%'
         OR reject_reason LIKE '%pegang 100%'
         OR (reject_reason LIKE '%mint authority%' AND chain != 'solana')
       )`,
    )
    .run();
  kvSet("reset_lp_bug_v2", "1");
  if (res.changes > 0) logger.info(`Perbaikan aturan LP/holder: ${res.changes} token dikembalikan untuk dinilai ulang.`);
}

// Sekali jalan: hapus narasi sampah dari berita (vote/disinflation/tokenization dll).
// Narasi sekarang HANYA lahir dari coin yang benar-benar terbang.
function bersihkanNarasiBerita(): void {
  if (kvGet("clean_news_narratives_v1") !== null) return;
  const db = getDb();
  const res = db
    .prepare("DELETE FROM narratives WHERE manual = 0 AND (source = 'berita' OR source IS NULL OR source LIKE 'rss%' OR source LIKE 'winner:%')")
    .run();
  kvSet("clean_news_narratives_v1", "1");
  if (res.changes > 0) logger.info(`Narasi dibersihkan: ${res.changes} kata kunci dari berita dihapus.`);
}

// Sekali jalan: potong nama token spam (keyword stuffing ratusan ticker) yang
// sudah telanjur tersimpan — perusak tampilan & pengotor perhitungan meta.
function potongNamaSpam(): void {
  if (kvGet("trim_spam_names_v1") !== null) return;
  const db = getDb();
  const rows = db
    .prepare("SELECT id, symbol, name FROM tokens WHERE LENGTH(symbol) > 24 OR LENGTH(name) > 64")
    .all() as Array<{ id: number; symbol: string | null; name: string | null }>;
  const potong = (v: string | null, maks: number) =>
    v && v.length > maks ? v.slice(0, maks) + "…" : v;
  const upd = db.prepare("UPDATE tokens SET symbol = ?, name = ? WHERE id = ?");
  const tx = db.transaction(() => {
    for (const r of rows) upd.run(potong(r.symbol, 24), potong(r.name, 64), r.id);
  });
  tx();
  kvSet("trim_spam_names_v1", "1");
  if (rows.length > 0) logger.info(`Nama token spam dipotong: ${rows.length} token.`);
}

// Sekali jalan: buang kandidat wallet yang lolos karena bug saringan lama
// (winrate kosong dianggap 100, profit "unrealized" dikira bukti keahlian).
// Wallet yang benar akan ditemukan lagi oleh scout dengan saringan baru.
function buangKandidatLama(): void {
  if (kvGet("purge_bad_wallets_v1") !== null) return;
  const db = getDb();
  const res = db.prepare("DELETE FROM wallet_watch WHERE aktif = 0 AND label LIKE 'riset:%'").run();
  kvSet("purge_bad_wallets_v1", "1");
  if (res.changes > 0) {
    logger.info(`Kandidat wallet lama dibuang: ${res.changes} (saringan anti-scammer baru dipasang).`);
  }
}

// Sekali jalan: HAPUS TOTAL reputasi wallet yang tercemar.
// Sistem lama memberi kredit "menang" kepada siapa pun yang hadir di daftar holder
// token yang naik — termasuk wallet penampung debu airdrop (0 transaksi, 0 saldo,
// ribuan token dikirim masuk). Aturan baru hanya memberi kredit ke wallet yang
// TERBUKTI MEMBELI, jadi data lama harus dibuang total dan dibangun ulang.
function resetReputasiWallet(): void {
  if (kvGet("reset_wallet_rep_v2") !== null) return;
  const db = getDb();
  const w = db.prepare("DELETE FROM wallet_stats").run();
  const h = db.prepare("DELETE FROM holder_snapshots").run();
  // Hapus penanda "winner" agar token dinilai ulang dengan aturan ketat
  const k = db.prepare("DELETE FROM kv WHERE key LIKE 'winner_%' OR key LIKE 'wcredit_%'").run();
  // Buang kandidat wallet yang belum diaktifkan (hasil sistem lama)
  const c = db.prepare("DELETE FROM wallet_watch WHERE aktif = 0").run();
  kvSet("reset_wallet_rep_v2", "1");
  logger.info(
    `Reputasi wallet DIRESET: ${w.changes} stat, ${h.changes} snapshot holder, ${k.changes} penanda, ${c.changes} kandidat dibuang. ` +
      `Sistem baru hanya memberi kredit ke wallet yang terbukti MEMBELI.`,
  );
}

process.on("unhandledRejection", (err) => logger.error({ err: String(err) }, "unhandledRejection"));
process.on("uncaughtException", (err) => {
  logger.error({ err: String(err) }, "uncaughtException — keluar, start.bat akan me-restart");
  process.exit(1);
});

main().catch((err) => {
  logger.error({ err: String(err) }, "Gagal start");
  process.exit(1);
});
