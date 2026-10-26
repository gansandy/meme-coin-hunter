import { loadConfig, getConfig } from "./config.js";
import { getDb, kvGet, kvSet } from "./db/database.js";
import { logger } from "./util/logger.js";
import { registerJob, startScheduler, setIzinJob, daftarJobDitolak } from "./scheduler.js";
import { decisionTick, modeSekarang } from "./mesin/penilaian.js";
import { discoveryTick, newsTick } from "./mesin/penemuan.js";
import { refreshWatchedTick, refreshPanasTick, sweepRugTick } from "./mesin/pengamatan.js";
import { monitorTick, pantauCepatTick } from "./dagang/posisi.js";
import { liveCepat, liveTick } from "./dagang/eksekutorLive.js";
import { initPortfolio } from "./dagang/portofolio.js";
import { startBot, announceStartup, sendMessage, buatLaporan, kirimPenting } from "./telegram/bot.js";
import { startDashboard } from "./dashboard/server.js";
import { expireOldPendingProposals } from "./db/repos.js";
import { jakartaHour, jakartaDateKey } from "./util/time.js";

// ============================================================================
// Meme Coin Hunter v2 — bootstrap.
//
// HUNTER_MODE=BAYANGAN (default): menilai token yang sama dengan sistem lama,
//   mencatat jejak keputusannya sendiri, TIDAK menyentuh status/proposal/posisi,
//   TIDAK menjalankan penemuan/pengamatan/Telegram (sistem lama masih memegangnya;
//   dua proses tidak boleh long-polling satu bot Telegram). Dashboard di port+1.
// HUNTER_MODE=AKTIF: memegang semuanya; sistem lama dimatikan.
// ============================================================================
async function main(): Promise<void> {
  const mode = modeSekarang();
  logger.info(`🐾 Meme Coin Hunter v2 dimulai — mode ${mode}`);
  const cfg = loadConfig();
  getDb(); // menerapkan migrasi 007 (keputusan, kesehatan)
  initPortfolio();

  // MODE HANYA DATA — harus dipasang SEBELUM job pertama didaftarkan.
  if (cfg.hanyaData.aktif) { setIzinJob(cfg.hanyaData.jobIzin); logger.info(`MODE HANYA DATA: hanya ${cfg.hanyaData.jobIzin.length} job diizinkan; varian posisi diizinkan: ${cfg.hanyaData.varianIzin.join(",") || "(tidak ada)"}`); }

  const port = Number(process.env.HUNTER_PORT ?? (mode === "AKTIF" ? cfg.dashboard.port : cfg.dashboard.port + 1));
  await startDashboard(port);

  // `berat: true` (18 Sep 2026): satu siklus penilaian pernah memakan 494 dtk di server 1 core. Job berat
  // dijalankan SATU PER SATU oleh scheduler, jadi ia tidak lagi berebut core dengan analitik lain sementara
  // kolektor real-time (rh-swap 2 dtk) menunggu gilirannya.
  registerJob("penilaian", () => getConfig().screener.intervalPenilaianDetik * 1000, decisionTick, { runImmediately: true, berat: true });

  if (mode === "AKTIF") {
    const botOk = await startBot();
    registerJob("penemuan", () => getConfig().screener.intervalMenit * 60_000, discoveryTick, { runImmediately: true });
    registerJob("posisi", () => getConfig().strategi.intervalPantauDetik * 1000, monitorTick);
    registerJob("pantau-cepat", () => getConfig().strategi.pantauCepat.intervalDetik * 1000, async () => { if (getConfig().strategi.pantauCepat.aktif) await pantauCepatTick(); });
    // Dagang LIVE (GMGN): rekonsiliasi order yang statusnya belum pasti, jual susulan bila
    // paper sudah tutup tapi live masih ada sisa, lapor jeda berakhir.
    registerJob("live", () => 60_000, liveTick);
    registerJob("live-cepat", () => 15_000, liveCepat); // deteksi TP1 lewat saldo token → stop GMGN segera
    // LIVE CV (24 Sep 2026): exit cadangan bot + horizon 7 hari + rem posisi CV kartu conviction. Tanpa posisi CV terbuka = hanya kueri DB.
    registerJob("live-cv", () => 30_000, async () => { const { cvTick } = await import("./dagang/liveCv.js"); await cvTick(); });
    // LIVE TJ (25 Sep 2026): tangga KOL Jewawut live — beli level paper yang baru terisi + exit 3× rata-rata tertimbang (tanpa SL).
    // Saklar tanggaLive.aktif BAKU MATI; di MODE HANYA DATA job ini hanya terdaftar bila "live-tj" ada di hanyaData.jobIzin.
    registerJob("live-tj", () => 60_000, async () => { const { tjTick } = await import("./dagang/liveTj.js"); await tjTick(); });
    // BDY (26 Sep 2026): ikuti pilihan Badidoyo (MEMEBADI) — paper selalu (bdy.aktif), live di balik saklar pemilik (bdy.liveAktif, /bdy on).
    // Di MODE HANYA DATA job ini hanya terdaftar bila "bdy" ada di hanyaData.jobIzin (config SERVER).
    registerJob("bdy", () => 20_000, async () => { const { bdyTick } = await import("./dagang/bdy.js"); await bdyTick(); });
    // 📣 CALL BADI (5 Okt 2026): pilihan & komentar Badidoyo (grade A / First Call / 👍 / topik CA member) → kartu topik early. Hanya data.
    registerJob("call-badi", () => 30_000, async () => { const { callBadiTick } = await import("./belajar/callBadi.js"); await callBadiTick(); });
    // 🐦‍🔥 PHOENIX (5 Okt 2026): CA grup @sambelikanlabs (token mati bangkit) → kartu topik phoenix. Hanya data.
    registerJob("phoenix", () => 30_000, async () => { const { phoenixTick } = await import("./belajar/phoenix.js"); await phoenixTick(); });
    // 🤝 KONFLUENSI TOP TRADER (5 Okt 2026): ≥ 2 top trader beli CA yang sama → kartu + daftar ter-pin di topik konfluensiTop. Hanya data.
    // 📈 PERFORMA SINYAL (5 Okt 2026): harga sinyal → puncak → kini per kartu sinyal, tonggak & TOP 10 (dashboard + API luar). Hanya data.
    registerJob("performa-sinyal", () => 30_000, async () => { const { performaSinyalTick } = await import("./belajar/performaSinyal.js"); await performaSinyalTick(); });
    // 🖼 LOGO TOKEN (5 Okt 2026): link gambar token dari DexScreener (tanpa GMGN) untuk API luar. Hanya data.
    registerJob("logo-token", () => 60_000, async () => { const { logoTokenTick } = await import("./belajar/logoToken.js"); await logoTokenTick(); });
    // 🧪 TEST TRADER INTI (7 Okt 2026): calon trader inti dipantau seperti trader inti + pendukung. Hanya data.
    registerJob("trader-uji", () => 60_000, async () => { const { traderUjiTick } = await import("./belajar/traderUji.js"); traderUjiTick(); });
    // 🧪² TEST TRADER INTI 2 (8 Okt 2026): trader Fomo > 18rb follower, mesin sama dengan trader-uji. Hanya data.
    registerJob("trader-uji2", () => 60_000, async () => { const { traderUjiTick } = await import("./belajar/traderUji.js"); traderUjiTick(Date.now(), undefined, 2); });
    // STATUS ON-CHAIN (11 Okt 2026, boss: kartu bilang "masih pegang" padahal trader sudah jual tanpa alert copyfomo): saldo wallet terverifikasi.
    registerJob("status-onchain", () => 60_000, async () => { const { statusOnchainTick } = await import("./belajar/statusOnchain.js"); await statusOnchainTick(); });
    registerJob("konfluensi-top", () => 60_000, async () => {
      const { konfluensiTopTick } = await import("./belajar/konfluensiTop.js");
      const b = await import("./telegram/bot.js");
      await konfluensiTopTick({ kirimPin: b.kirimDanPin, edit: b.editPesanHtml });
    });
    registerJob("berita", () => 10 * 60_000, newsTick);
    registerJob("refresh-watch", () => 15 * 60_000, refreshWatchedTick);
    // Token panas (runner ≥40, posisi terbuka, antrean call): snapshot tiap menit
    registerJob("refresh-panas", () => 60_000, refreshPanasTick);
    // `berat: true` (18 Sep 2026): sweepRugTick menjalankan dua agregat penuh atas token_snapshots
    // (GROUP BY token_id atas jutaan baris) — kerja SINKRON puluhan detik yang mematikan event loop.
    // Indeks penutup di migrasi 091 memangkasnya; serialisasi di sini menjaga agar sisanya tidak
    // bertabrakan dengan analitik berat lain.
    registerJob("sapuan-rug", () => 20 * 60_000, sweepRugTick, { runImmediately: true, berat: true });
    // Channel Telegram publik (config.telegram.channelPublik) dipantau lewat web —
    // CA yang muncul di sana jadi call smart money. Tanpa login akun.
    registerJob("pantau-channel", () => 2 * 60_000, async () => {
      if (getConfig().telegram.channelPublik.length === 0) return;
      const { pantauChannelTick } = await import("./belajar/pantauChannel.js");
      await pantauChannelTick();
    });
    // KOL Fomo: leaderboard (wallet yang banyak diikuti) tiap jam, tape beli/jual tiap 3 menit
    registerJob("kol-fomo-leaderboard", () => getConfig().kolFomo.intervalLeaderboardMenit * 60_000, async () => {
      if (!getConfig().kolFomo.aktif) return;
      const { sinkronKolFomo } = await import("./belajar/kolFomo.js");
      await sinkronKolFomo();
    }, { runImmediately: true });
    registerJob("kol-fomo-tape", () => getConfig().kolFomo.intervalTapeMenit * 60_000, async () => {
      if (!getConfig().kolFomo.aktif) return;
      const { tapeFomoTick } = await import("./belajar/kolFomo.js");
      await tapeFomoTick();
    });
    // Feed sinyal resmi GMGN (smart money beli / call platform) → antrean call smart money
    registerJob("sinyal-gmgn", () => getConfig().sinyalGmgn.intervalMenit * 60_000, async () => {
      if (!getConfig().sinyalGmgn.aktif) return;
      const { sinyalGmgnTick } = await import("./belajar/sinyalGmgn.js");
      await sinyalGmgnTick();
    }, { runImmediately: true });
    // BUKU CALL PER CALLER (23 Sep 2026, MODE HANYA DATA): urai dm_pantau/kol_alert → buku_call (ringan, tanpa
    // jaringan), lalu nilai hasilnya via GMGN (dibatasi jumlah & jeda per tick — lihat config.bukuCall).
    registerJob("buku-call", () => 60_000, async () => {
      if (!getConfig().bukuCall.aktif) return;
      const { bukuCallTick } = await import("./belajar/bukuCall.js");
      await bukuCallTick();
    }, { runImmediately: true });
    registerJob("buku-call-hasil", () => 5 * 60_000, async () => {
      if (!getConfig().bukuCall.aktif) return;
      const { bukuCallHasilTick } = await import("./belajar/bukuCall.js");
      await bukuCallHasilTick();
    });
    // KAWANAN DOMPET BAGUS (24 Sep 2026): sinyal tiap 60 dtk, simulasi gaya masuk tiap 5 mnt (paper).
    registerJob("kawanan-dompet", () => 60_000, async () => { if (!getConfig().kawananDompet.aktif) return; const m = await import("./belajar/kawananDompet.js"); m.kawananTick(); });
    registerJob("kawanan-dompet-nilai", () => 5 * 60_000, async () => { if (!getConfig().kawananDompet.aktif) return; const m = await import("./belajar/kawananDompet.js"); await m.kawananNilaiTick(); });
    // WALLET PEMIMPIN (24 Sep 2026): hitung ulang tiap jam + ringkasan per jam ke chat utama (bukan GanCrypto).
    registerJob("pemimpin", () => 60 * 60_000, async () => {
      if (!getConfig().pemimpin.aktif) return;
      const m = await import("./belajar/pemimpin.js");
      await m.pemimpinTick();
      if (getConfig().pemimpin.laporanJam) { const { notify } = await import("./events.js"); notify(m.ringkasJam()); }
    }, { runImmediately: true });
    // PEMBACA WHATSAPP (23 Sep 2026): hanya bila wa.aktif & sesi login ada. Gagal tidak boleh mengganggu bot.
    void import("./wa/klienWa.js").then((m) => m.mulaiPembacaWa()).catch((err) => logger.warn({ err: String(err) }, "WhatsApp: gagal mulai"));
    // UJI KERTAS GRUP EARLY (23 Sep 2026): catat CA grup uji (10 dtk) + nilai bertahap (5 mnt). Tidak mengirim kartu.
    registerJob("uji-kertas", () => 10_000, async () => {
      if (!getConfig().ujiKertas.aktif) return;
      const { ujiKertasTick } = await import("./belajar/ujiKertas.js");
      await ujiKertasTick();
      const { risetRiwayatTick } = await import("./telegram/sesiPengguna.js"); // riset sekali jalan via kv (24 Sep)
      void risetRiwayatTick();
    });
    registerJob("uji-kertas-nilai", () => 5 * 60_000, async () => {
      if (!getConfig().ujiKertas.aktif) return;
      const { ujiKertasNilaiTick } = await import("./belajar/ujiKertas.js");
      await ujiKertasNilaiTick();
    });
    // PAPER conv_d70 (24 Sep 2026): lilin 15 mnt tertutup untuk sinyal konfluensi → masuk saat koreksi 70 %, jual 1,5×.
    registerJob("dip-kertas", () => 60_000, async () => {
      if (!getConfig().ujiKertas.aktif) return;
      const { dipKertasTick, catatSinyalRunnerTick } = await import("./belajar/dipKonfluensi.js");
      if (getConfig().ujiKertas.runner) await catatSinyalRunnerTick(); // RUNNER-DIP (24 Sep): sinyal call pertama MC $1–20 jt
      await dipKertasTick();
    });
    // PAPER NOID (24 Sep 2026): n_p50 menunggu −50 % ≤ 1 jam + cek quote jual posisi aktif (TP 2×/3×) tiap 30 dtk.
    registerJob("noid-kertas", () => 30_000, async () => {
      if (!getConfig().ujiKertas.aktif || !getConfig().ujiKertas.noid.aktif) return;
      const { noidKertasTick } = await import("./belajar/noidKertas.js");
      await noidKertasTick();
    });
    // NADIR (25 Sep 2026, docs/riset/skrip/nadir-bt/HASIL-NADIR.md v2 + PRAREG-NADIR.md, uji maju): pump >=3x
    // sesudah alert KOL pertama lalu kapitulasi 10–30% dari puncak -> catat ke uji kertas grup nadir_* (paper,
    // TANPA kartu/eksekusi). Tiap 60 dtk, <=400 token/tick.
    registerJob("nadir", () => 60_000, async () => {
      if (!getConfig().ujiKertas.aktif) return;
      const { nadirTick } = await import("./belajar/nadir.js");
      await nadirTick();
    });
    // ARUS DOMPET (25 Sep 2026): pantau arus dompet per posisi terbuka (siapa jual/beli, % tas, kelas wallet) dari top
    // holder GMGN. Tick 15 dtk; jadwal per posisi mengikuti pasar (PANAS 40 dtk maks 2 / HANGAT 60 dtk / DINGIN 3 mnt),
    // anggaran ≤ 10 panggilan GMGN/menit, gate di dalam: ada posisi terbuka. Pantauan saja — tidak mengubah exit.
    registerJob("arus-dompet", () => 15_000, async () => {
      const { arusTick } = await import("./belajar/arusDompet.js");
      await arusTick();
    });
    // BUKU BESAR PRA-PUMP + PENILAIAN DOMPET BELAJAR (25 Sep 2026, belajar/bukuPraPump.ts): runner ≥ 5×/24 jam dari token_snapshots,
    // pembeli pra-pump (top trader GMGN ≤ 10 panggilan/tick), penyebut dari tape tanpa biaya, skor Beta berpeluruhan → kelas
    // INSIDER/ALPHA/KOL/PAUS/BAHAYA + riwayat, kejujuran KOL. Tiap 30 mnt, berat. Paper/pantauan — tidak menyentuh live.
    registerJob("pra-pump", () => 30 * 60_000, async () => {
      const { praPumpTick } = await import("./belajar/bukuPraPump.js");
      await praPumpTick();
    }, { berat: true });
    // SINYAL DOMPET ALPHA: ≥ 2 wallet INSIDER/ALPHA tak terkait beli token sama ≤ 60 mnt → kartu (maks 6/jam) + paper grup dompet_alpha.
    registerJob("dompet-sinyal", () => 60_000, async () => {
      const { dompetSinyalTick } = await import("./belajar/bukuPraPump.js");
      await dompetSinyalTick();
    });
    // KELAS TRADER A/B (2 Okt 2026, boss): hit runner 30 hari per handle → kv trader_kelas; conviction hanya kelas A.
    registerJob("trader-kelas", () => 6 * 3_600_000, async () => {
      const { hitungKelasTrader } = await import("./belajar/validasiTrader.js");
      hitungKelasTrader();
    }, { berat: true });
    // GERBANG UNTUNG NYATA (2 Okt 2026): wallet_stats 30 hari GMGN untuk ALPHA/INSIDER/pembeli-dasar; tanpa lolos = tak dipakai sinyal.
    registerJob("dompet-pnl", () => 5 * 60_000, async (signal?: AbortSignal) => {
      const { dompetPnlTick } = await import("./belajar/dompetPnl.js");
      await dompetPnlTick(signal);
    });
    // ARUS DOMPET tahap 2 — STREAM PER TRANSAKSI (25 Sep 2026, cepat/streamPosisi.ts): websocket Helius logsSubscribe
    // untuk ≤ 3 posisi PANAS Solana, event pump.fun/PumpSwap didekode dari log (tanpa getTransaction), state per detik.
    // Tick 15 dtk hanya memilih target; flag arusDompet.stream (default false) — mati → soket ditutup, snapshot mengambil alih.
    registerJob("arus-stream", () => 15_000, async () => {
      const m = await import("./cepat/streamPosisi.js");
      if (!getConfig().arusDompet.stream) { m.hentikanStreamPosisi(); return; }
      await m.streamPosisiTick();
    });
    // RISET NEW PAIR (24 Sep 2026): radar kandidat tiap 5 mnt + paper (isi putusan Claude, exit bertahap) tiap 60 dtk.
    registerJob("riset-np", () => 300_000, async () => {
      if (!getConfig().risetNp.aktif) return;
      const { radarNpTick } = await import("./belajar/risetNp.js");
      await radarNpTick();
    });
    registerJob("riset-np-kertas", () => 60_000, async () => {
      if (!getConfig().risetNp.aktif) return;
      const { kertasNpTick } = await import("./belajar/risetNp.js");
      await kertasNpTick();
    });
    // TANGGA KOL (24 Sep 2026): PAPER — hanya ukur watchlist buy-ladder MC (mis. Lord Jewawut) tiap 300 dtk.
    // DOMPET SWING PEMENANG (25 Sep 2026): beli/jual dompet pemenang tipe swing S/R di rh_swap → swing_sinyal + kartu info.
    registerJob("swing-pemenang", () => 60_000, async () => {
      const { swingPemenangTick } = await import("./belajar/swingPemenang.js");
      await swingPemenangTick();
    });
    registerJob("tangga-kol", () => 300_000, async () => {
      const { tanggaKolTick } = await import("./belajar/tanggaKol.js");
      await tanggaKolTick();
    });
    // DETEKTOR KATALIS (24 Sep 2026): ledakan token simbol/URL X sama (mis. "K2 economy" Elon) → kartu forensik,
    // TANPA eksekusi; reuse cache rank risetNp tiap 60 dtk.
    registerJob("katalis", () => 60_000, async () => {
      if (!getConfig().risetNp.aktif) return;
      const { katalisTick } = await import("./belajar/katalis.js");
      await katalisTick();
    });
    // TOPIK ⚡ EARLY (23 Sep 2026): alpha pertama pada token ≤ 60 mnt → cek Ponyin paralel → kartu (tiap 10 dtk).
    registerJob("early", () => 10_000, async () => {
      if (!getConfig().early.aktif) return;
      const { earlyTick } = await import("./belajar/early.js");
      await earlyTick();
    });
    // ⚡ EARLY cek 4 (26 Sep 2026): daftar pantau ≤ 10 token, lilin 1 m tiap 60 dtk → kartu ENTRY bila 4 cek lolos (belajar/earlyEntry.ts).
    registerJob("early-entry", () => 60_000, async () => {
      if (!getConfig().early.aktif) return;
      const { earlyEntryTick } = await import("./belajar/earlyEntry.js");
      await earlyEntryTick();
    });
    // TOPIK 🏆 TOP TIER TRADER (23 Sep 2026): beli pertama trader inti/KOL bagus → kartu (tiap 10 dtk, saringan paralel).
    registerJob("top-tier", () => 10_000, async () => {
      if (!getConfig().topTier.aktif) return;
      const { topTierTick } = await import("./belajar/topTier.js");
      await topTierTick();
    });
    // AGEN FUNDAMENTAL (4 Okt 2026, belajar/fundamental.ts): antrean dari kartu 🏆 → satu token per tick → kartu 🧭 ke topik topTier.
    registerJob("fundamental", () => 60_000, async () => {
      if (!getConfig().fundamental.aktif) return;
      const { fundamentalTick } = await import("./belajar/fundamental.js");
      await fundamentalTick();
    }, { batasMs: 5 * 60_000 });
    // RAPOR KOL (23 Sep 2026): label bagus/sampah/cepat jual per KOL untuk kartu Conviction — tiap jam.
    registerJob("kol-rapor", () => 60 * 60_000, async () => {
      if (!getConfig().conviction.aktif) return;
      const { raporKolTick } = await import("./belajar/kolRapor.js");
      await raporKolTick();
    }, { runImmediately: true });
    // SINYAL CONVICTION (23 Sep 2026): alert KOL copyfomo → pemicu averaging/konfluensi/KOL bagus → saringan → kartu
    // topik 💎 CONVICTION. Tiap 10 dtk + saringan paralel → kartu tiba ±5–15 dtk sesudah alert.
    registerJob("conviction", () => 10_000, async () => {
      if (!getConfig().conviction.aktif) return;
      const { convictionTick, convictionUpdateTick } = await import("./belajar/conviction.js");
      await convictionTick();
      await convictionUpdateTick();
    });
    // BUKU CALL WALLET & LABEL TOKEN (23 Sep 2026, pemilik sesudah Space Ponyin): new pair vs lanjutan, fee:MC, cek holder
    // new pair (Coinbase/saldo seragam/≤2 %), wallet samping caller (pra-call), Super Smart Wallet (pra-pump). Hanya merekam.
    registerJob("buku-call-wallet", () => 5 * 60_000, async () => {
      if (!getConfig().bukuCall.aktif || !getConfig().bukuCall.wallet.aktif) return;
      const { bukuCallWalletTick } = await import("./belajar/bukuCallWallet.js");
      await bukuCallWalletTick();
    });
    // PEREKAM DEGENTAPE (23 Sep 2026, MODE HANYA DATA): polling REST degentape.com/api/tape (config.degentape) →
    // tabel dt_tape (migrasi 112). Diurai ke buku_call oleh bukuCallTick sendiri (kursor terpisah).
    registerJob("degentape", () => getConfig().degentape.pollDetik * 1000, async () => {
      if (!getConfig().degentape.aktif) return;
      const { degentapeTick } = await import("./collectors/degentape.js");
      await degentapeTick();
    }, { runImmediately: true });
    // Buku sinyal: label hasil 1/6/24 jam tiap jam (market memory)
    registerJob("label-sinyal", () => 60 * 60_000, async () => {
      const { labelSinyalTick } = await import("./belajar/sinyal.js");
      labelSinyalTick();
    }, { runImmediately: true });
    // Uji varian langsung (K/E/W/X): pindai token muda tiap 90 dtk, buka posisi paper bertanda
    registerJob("uji-varian", () => 90_000, async () => {
      if (!getConfig().uji.aktif) return;
      const { ujiVarianTick } = await import("./dagang/ujiVarian.js");
      await ujiVarianTick();
    });
    // Wallet bagus non-bot per chain (user 4 Sep 2026 malam): feed GMGN smartmoney/KOL + top trader
    // token pemenang → saring statistik 30 hari & kluster samaran → wallet_watch "smart-<chain>"
    registerJob("wallet-smart", () => getConfig().walletSmart.intervalMenit * 60_000, async () => {
      if (!getConfig().walletSmart.aktif) return;
      const { walletSmartTick } = await import("./belajar/walletSmart.js");
      await walletSmartTick();
    }, { runImmediately: true });
    // Varian FW (user 5 Sep 2026): penemu wallet trader copyfomo (alert ↔ transaksi) tiap 5 mnt,
    // pemantau chain wallet terkonfirmasi tiap 5 dtk (RPC publik, tanpa jatah GMGN)
    registerJob("fw-verifikasi-ulang", () => 60_000, async () => {
      if (!getConfig().fomoWallet.aktif) return;
      const { verifikasiUlangTick } = await import("./belajar/pantauWalletFomo.js");
      await verifikasiUlangTick(40);
    });
    registerJob("fomo-wallet-temu", () => getConfig().fomoWallet.intervalTemuMenit * 60_000, async () => {
      if (!getConfig().fomoWallet.aktif) return;
      const { temukanWalletFomoTick } = await import("./belajar/walletFomoTrader.js");
      await temukanWalletFomoTick();
    }, { runImmediately: true });
    // Pemantau chain FW berputar sendiri (tick 2 dtk) — scheduler umum berdetak tiap 5 dtk, terlalu lambat
    if (getConfig().fomoWallet.aktif) {
      const { mulaiPantauWalletFomo } = await import("./belajar/pantauWalletFomo.js");
      mulaiPantauWalletFomo();
    }
    // Pengumpul mikrostruktur per token per menit (PASIF, RPC publik) — bahan Runner Engine / F4R
    registerJob("mikro-posisi", () => 60_000, async () => {
      if (!getConfig().mikro.aktif) return;
      const { mikroTick } = await import("./belajar/mikroPosisi.js");
      await mikroTick();
    }, { runImmediately: true });
    // Runner Engine (10 Sep 2026): skor & state per menit untuk posisi F4R terbuka (+ uji.f4r.catatVarian) → runner_state,
    // Telegram sinyal hanya saat state berubah. DB saja (mikro_token/token_snapshots/holder_snapshots), tanpa RPC.
    registerJob("runner-state", () => 60_000, async () => {
      const f = getConfig().uji.f4r;
      if (!f.aktif && f.catatVarian.length === 0) return;
      const { runnerStateTick } = await import("./runner/skor.js");
      await runnerStateTick();
    });
    // Varian T — pemicu tweet (10 Sep 2026): jendela token baru (mode b) + penilaian pemimpin N menit sesudah tweet.
    // Pesan channel repost masuk lewat sesiPengguna.ts → prosesPesanTweet; job ini hanya lanjutan. Tidur bila tweet.chats kosong.
    registerJob("tweet-pemicu", () => 30_000, async () => {
      if (getConfig().tweet.chats.length === 0) return;
      const { tweetTick } = await import("./belajar/tweetPemicu.js");
      await tweetTick();
    });
    // Pembaca grup alpha & narasi Telegram (10 Sep 2026): pesan dm_pantau chat alpha → model NVIDIA ringan →
    // narasi_pesan + rekam jejak caller (caller_ca/caller_stat). Hanya bila pembacaAlpha.aktif; tanpa keputusan dagang.
    registerJob("pembaca-alpha", () => getConfig().pembacaAlpha.intervalMenit * 60_000, async () => {
      if (!getConfig().pembacaAlpha.aktif) return;
      const { pembacaAlphaTick } = await import("./belajar/pembacaAlpha.js");
      await pembacaAlphaTick();
    });
    // Kolektor PASIF sumber China (10 Sep 2026, docs/SUMBER-CHINA.md): leaderboard + feed fomo.family via 985monitor,
    // trader beralamat via rhtrenches → tabel sumber_china. Mati default; tidak memicu posisi.
    registerJob("sumber-china", () => getConfig().sumberChina.intervalMenit * 60_000, async () => {
      if (!getConfig().sumberChina.aktif) return;
      const { sumberChinaTick } = await import("./collectors/monitor985.js");
      await sumberChinaTick();
    });
    // Kolektor PASIF rhtrenches.com (10 Sep 2026): tape trader fomo.family Robinhood via WS → rh_tape/rh_trader.
    // Tick tiap pollDetik: menjaga satu WS, polling hanya bila WS mati, sinkron trader tiap simpanTraderJam. Mati default.
    registerJob("rhtrenches", () => getConfig().rhtrenches.pollDetik * 1000, async () => {
      if (!getConfig().rhtrenches.aktif) return;
      const { rhtrenchesTick } = await import("./collectors/rhtrenches.js");
      await rhtrenchesTick();
    }, { runImmediately: true });
    // Kolektor PASIF whobought.xyz (10 Sep 2026, docs/WHOBOUGHT.md): tape swap trader fomo.family/pump.fun per chain
    // → tabel wb_tape. Mati default (whobought.aktif=false); tidak memicu posisi, tidak notify, tidak menulis fomo_wallet.
    registerJob("whobought", () => getConfig().whobought.pollDetik * 1000, async () => {
      if (!getConfig().whobought.aktif) return;
      const { whoboughtTick } = await import("./collectors/whobought.js");
      await whoboughtTick();
    });
    // VARIAN M "McLaren entry" (10 Sep 2026, belajar/mclaren.ts): pemindai DB saja (tokens + token_snapshots) untuk
    // second-wave entry di zona dasar pra-lari → mclaren_kandidat; posisi PAPER kode "M" hanya bila mclaren.aktif.
    // Mati default (aktif=false, pindai=false).
    registerJob("mclaren", () => getConfig().mclaren.intervalMenit * 60_000, async () => {
      const m = getConfig().mclaren;
      if (!m.aktif && !m.pindai) return;
      const { mclarenTick } = await import("./belajar/mclaren.js");
      await mclarenTick();
    });
    // (job "observasi-ledger" didaftarkan SATU KALI saja, di blok Runner State Machine di bawah. 18 Sep 2026:
    // dua agen sempat mendaftarkannya masing-masing di sini dan di bawah — registerJob() hanya push() ke array
    // tanpa dedup nama, jadi observasiTick() berjalan DUA KALI tiap 5 menit dan menggandakan beban 1 core.)
    // ---- Runner State Machine PRE-ENTRY & lapisan wallet/thesis (10 Sep 2026, rencana cari-runner) ----
    // Modul dibuat bertahap; impor dinamis dijaga agar bot tetap hidup bila modul belum ada.
    // `signal` datang dari watchdog scheduler (18 Sep 2026): diteruskan apa adanya ke tick, sehingga kolektor
    // yang memakainya (rhSwap) benar-benar membatalkan fetch-nya saat tick dinyatakan menggantung. Tick yang
    // belum memakai signal cukup mengabaikan argumennya — tidak ada yang berubah bagi mereka.
    const jobAman = (modul: string, fn: string, gate: () => boolean) => async (signal: AbortSignal) => {
      if (!gate()) return;
      try {
        const m = (await import(modul)) as Record<string, (signal?: AbortSignal) => Promise<void>>;
        await m[fn]!(signal);
      } catch (err) {
        if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) throw err;
      }
    };
    registerJob("runner-watchlist", () => 5 * 60_000, jobAman("./runner/watchlist.js", "susunWatchlistTick", () => getConfig().runnerWatch.pindai || getConfig().runnerWatch.aktif));
    registerJob("runner-watch", () => 60_000, jobAman("./belajar/runnerWatch.js", "runnerWatchTick", () => getConfig().runnerWatch.pindai || getConfig().runnerWatch.aktif));
    registerJob("second-wave", () => 60_000, jobAman("./belajar/secondWave.js", "secondWaveTick", () => getConfig().sw.pindai || getConfig().sw.aktif));
    registerJob("runner-baseline", () => 24 * 3_600_000, jobAman("./runner/baseline.js", "runnerBaselineTick", () => getConfig().runnerWatch.pindai || getConfig().runnerWatch.aktif), { berat: true });
    registerJob("mikro-bersih", () => 24 * 3_600_000, jobAman("./runner/watchlist.js", "mikroBersihTick", () => getConfig().mikro.aktif), { berat: true });
    registerJob("wallet-memori", () => getConfig().walletMemori.intervalMenit * 60_000, jobAman("./belajar/walletMemori.js", "walletMemoriTick", () => getConfig().walletMemori.aktif), { berat: true });
    registerJob("trader-validasi", () => getConfig().walletMemori.validasiTraderJam * 3_600_000, jobAman("./belajar/validasiTrader.js", "validasiTraderTick", () => getConfig().walletMemori.aktif), { berat: true });
    // DOMPET PEMENANG PEGANG LAMA (26 Sep 2026, belajar/pemenangLama.ts): HANYA DATA — top trader GMGN token yang puncaknya
    // ≥ 5× harga call/alert pertama kita → dompet_pemenang_token; /pemenang. Tanpa posisi, tanpa kartu.
    registerJob("pemenang-lama", () => 30 * 60_000, jobAman("./belajar/pemenangLama.js", "pemenangLamaTick", () => getConfig().pemenangLama.aktif), { berat: false });
    // NARASI MELEDAK (26 Sep 2026, belajar/narasiMeledak.ts): klaster katalis besar → pemimpin LINTAS CHAIN (bukan tiruan) → kartu
    // topik conviction + narasi_kartu (paper $10 dinilai lilin) + antrean riset X; juga mengirim kartu susulan 𝕏 RISET X (xRiset.ts)
    // yang hasilnya masuk lewat CLI alat/x-riset.ts. HANYA KARTU & DATA. Saklar narasiMeledak.aktif dicek di dalam tick.
    registerJob("narasi-meledak", () => 60_000, jobAman("./belajar/narasiMeledak.js", "narasiMeledakTick", () => true));
    // NILAI DOMPET PER CHAIN (3 Okt 2026, belajar/nilaiDompetChain.ts, metode NILAI-POSISI-1): ≤ 1 wallet per tick (paling basi dulu),
    // GMGN wallet_holdings SATU daftar jendela 40 hari (urut last_active, berhenti di batas 40 hari) dengan jeda nilaiDompet.jedaMs per panggilan →
    // tabel dompet_nilai_chain = SATU sumber kualitas wallet per chain (kartu Telegram, /cek, tab Wallet). Tick kebanyakan MENUNGGU jeda
    // (bukan CPU) → bukan `berat`; batas 30 mnt supaya wallet besar (≤ 60 halaman holdings; anggaran panggilan diturunkan dari batas ini) tidak dibatalkan watchdog lalu diulang.
    registerJob("nilai-dompet-chain", () => 120_000, jobAman("./belajar/nilaiDompetChain.js", "nilaiDompetChainTick", () => getConfig().nilaiDompet.aktif), { batasMs: 50 * 60_000 }); // = nilaiDompetChain.BATAS_TICK_MS (anggaran panggilan per wallet diturunkan dari angka ini)
    // USEPAID / X MONEY (28 Sep 2026, belajar/usepaidPantau.ts): usepaid.app/explore tiap 5 mnt → usepaid_token + kartu momentum
    // (topik conviction) + antre riset X. HANYA DATA & KARTU.
    registerJob("usepaid", () => 5 * 60_000, jobAman("./belajar/usepaidPantau.js", "usepaidTick", () => true));
    registerJob("thesis-kol", () => 60_000, jobAman("./belajar/thesisKol.js", "thesisKolTick", () => getConfig().thesisKol.aktif));
    registerJob("absorpsi", () => getConfig().absorpsi.intervalMenit * 60_000, jobAman("./belajar/absorpsi.js", "absorpsiTick", () => getConfig().absorpsi.aktif));
    registerJob("wallet-hebat", () => 30 * 60_000, jobAman("./belajar/walletHebat.js", "walletHebatTick", () => getConfig().walletHebat.aktif), { berat: true });
    // PROFIT v1 (PM 15 Sep 2026): skor rug token baru + label 24 jam; daftar hijau trader per chain untuk gerbang live v2
    registerJob("skor-rug", () => 5 * 60_000, jobAman("./belajar/skorRugToken.js", "skorRugTick", () => getConfig().skorRug.aktif), { berat: true });
    registerJob("daftar-hijau", () => 6 * 3_600_000, jobAman("./belajar/daftarHijau.js", "daftarHijauTick", () => getConfig().gmgnTrade.gerbangV2.aktif), { runImmediately: true, berat: true });
    registerJob("laporan-pm", () => 60_000, jobAman("./belajar/laporanPm.js", "laporanPmTick", () => getConfig().laporanPm.aktif), { berat: true });
    registerJob("arc-siap", () => 30 * 60_000, jobAman("./belajar/arcSiap.js", "arcSiapTick", () => getConfig().arcSiap.aktif), { runImmediately: true });
    // Arc: pemindai trader on-chain (60 mnt) & denyut pasar + token baru ramai (15 mnt) → grup ARC
    registerJob("arc-trader", () => 60 * 60_000, jobAman("./belajar/arcTrader.js", "arcTraderTick", () => getConfig().arcTrader.aktif), { runImmediately: true });
    // PAPAN BUKTI ROTASI MODAL (4 Okt 2026, belajar/papanRotasi.ts): DefiLlama gratis BSC/Solana/Base + cohort BSC beku (DexScreener) →
    // papan_rotasi_* + laporan /rotasi. HANYA DATA RISET, bukan sinyal beli. ±16 permintaan berurutan per run; tick melewati run bila
    // laporan terakhir < 5 jam (restart tidak memicu ulang). Di MODE HANYA DATA wajib ada "papan-rotasi" di hanyaData.jobIzin config SERVER.
    registerJob("papan-rotasi", () => 6 * 60 * 60_000, jobAman("./belajar/papanRotasi.js", "papanRotasiTick", () => getConfig().papanRotasi.aktif), { runImmediately: true });
    // VARIAN MK — kapitulasi/"McLaren entry" (17 Sep 2026, riset docs/riset/hasil-g.md): pemindai DB tiap 5 mnt untuk
    // token ber-atensi bertahan yang jatuh ≥ 40 % dari tinggi 6 jam lalu mulai memantul → kartu ke penerima sinyal
    // (trading manual user) + posisi PAPER kode "MK". Live hanya lewat gerbang otomatis pt.varianGerbang.
    registerJob("kapitulasi", () => 5 * 60_000, jobAman("./belajar/kapitulasi.js", "kapitulasiTick", () => getConfig().mk.aktif));
    // KAWAL POSISI MANUAL (17 Sep 2026): pemilik entry sendiri, kita hanya mengawasi & mengirim kartu keluar.
    // Sampai bot di-restart, pengawalan berjalan sebagai proses terpisah (src2/alat/kawal-argus.ts) — job ini
    // mengambil alih begitu bot hidup lagi dengan config kawalManual.aktif = true.
    registerJob("kawal-manual", () => getConfig().kawalManual.intervalDetik * 1000, jobAman("./belajar/kawalManual.js", "kawalManualTick", () => getConfig().kawalManual.aktif));
    registerJob("kawal-manual-arus", () => getConfig().kawalManual.arusMenit * 60_000, jobAman("./belajar/kawalManual.js", "kawalArusTick", () => getConfig().kawalManual.aktif));
    // VARIAN MP — "manual pemilik" (17 Sep 2026, riset docs/riset/hasil-mp.md): narasi (≥ 2 sumber atensi independen)
    // → holder naik → zona support valid → masuk; keluar bila "sudah naik & volume berkurang" atau "holder berkurang".
    // Backtest TIDAK LOLOS (n 59, −$299,6, kalah dari masuk-acak) — tetap dipasang sebagai PAPER + kartu 🧭 MP karena
    // ini cara pemilik dan dia mengikutinya manual. Sengaja TIDAK ada di pt.varianGerbang → tidak pernah naik ke live.
    registerJob("mp", () => getConfig().mp.intervalDetik * 1000, jobAman("./belajar/mp.js", "mpTick", () => getConfig().mp.aktif));
    // VARIAN DL — DIPLIQ shadow prospektif (17 Sep 2026, Astra §B): sel BEKU docs/riset/hasil-dipliq.md §6
    // (Solana · DIP ≥ 40 % sejak alert KOL · tier likuiditas $150–500k · konfirmasi 2 bacaan · TTL 120 dtk ·
    // exit E3). Merekam SETIAP sinyal + quote roundtrip NYATA pada ukuran aktual; posisi PAPER $38 & $8 TANPA
    // kartu. Sengaja TIDAK ada di pt.varianGerbang → tidak pernah naik live. Anggaran berhenti: 24 Sep 2026.
    registerJob("dipliq", () => 30_000, jobAman("./belajar/dipliq.js", "dipliqTick", () => getConfig().dipliq.aktif));
    // VARIAN TS — TESIS → SUPPORT → ABSORPSI (17 Sep 2026; docs/riset/RANCANGAN-TS.md):
    // THESIS_WATCH → SUPPORT_WATCH → ABSORPTION_CANDIDATE → BASE_DIP_ENTRY | RECLAIM_ENTRY →
    // ABSORPTION/REACCUMULATION/EXPANSION/DISTRIBUTION → STRUCTURAL_EXIT; UNKNOWN_DATA di tiap tahap dan
    // TIDAK PERNAH dibaca sebagai absorpsi. Zona, invalidasi, horizon & ukuran DISIMPAN SEBELUM ENTRY
    // (zona berubah = baris baru). Lengan A/B/C + kontrol U/TS0 dievaluasi TERPISAH, dua kebijakan exit
    // (dasar & struktural) pada entry yang SAMA. Paper $8 (+ kembar $38), TANPA averaging.
    // TS TIDAK ada di pt.varianGerbang → tidak pernah naik live otomatis.
    registerJob("ts", () => getConfig().ts.intervalDetik * 1000, jobAman("./belajar/ts.js", "tsTick", () => getConfig().ts.aktif));
    // VARIAN BD (18 Sep 2026) — ALUR MEMEBADI dikodekan APA ADANYA dengan angka mereka: 8 gerbang fast →
    // dip 50–80 % dari ATH TERAMATI as-of + volume 1 j hidup → support DUA TAHAP (sentuh → JANGAN beli →
    // pantul +3 % = valid / jebol −3 % = batal). Gerbang WAJIB yang UNKNOWN tidak pernah dibaca sebagai lolos.
    // Job bounded + yield antar batch (server 1 core). BD TIDAK ada di pt.varianGerbang → paper saja.
    registerJob("bd", () => getConfig().bd.intervalDetik * 1000, jobAman("./belajar/bd.js", "bdTick", () => getConfig().bd.aktif));
    // PENULIS RENCANA (PR-1, 19 Sep 2026) — bot meniru cara grup MEMEBADI SENDIRI: token dari sumber alpha kita
    // (kol_alert, dex_trending, semesta30, x_sebut, tesis_ledger, badi_pesan) → forensik gerbang cepat BD →
    // rencana level (retest breakout / pangkal impuls / simpul volume) + konfluensi fib 0,5/0,618/0,786 dalam
    // satuan MARKET CAP → skenario A/B/C dengan R:R → kartu 📐. Bounded: ≤ 12 token & ≤ 4 pelacakan per tick,
    // jeda 1,5 dtk antar panggilan GMGN. TIDAK PERNAH membuka posisi (bukan varian dagang).
    registerJob("penulis-rencana", () => getConfig().penulisRencana.intervalDetik * 1000,
      jobAman("./belajar/penulisRencana.js", "penulisRencanaTick", () => getConfig().penulisRencana.aktif));
    // PIPA TERPADU Fase 1 (19 Sep 2026): ALPHA → T0 → T1 → T2 → T3, batch ≤ 4 token/tahap, tanpa posisi.
    registerJob("pipa", () => 60_000, jobAman("./pipa/corong.js", "pipaTick", () => getConfig().pipa.aktif));
    // BANDING MEMEBADI vs pipa (PIPA-BANDING-2): ≤ 2 CA/tick, ≤ 10/jam, deep ≤ 4/jam (kuota terpisah); alat belajar, di luar corong.
    registerJob("pipa-banding", () => 60_000, jobAman("./pipa/bandingBadi.js", "pipaBandingTick", () => getConfig().pipa.aktif && getConfig().pipa.banding.aktif));
    // RUNNER DETECTION (T4) + paper PA (PIPA-RD-2; RD-1 beku): ≤ 8 token, evaluasi ulang tiap 5 menit; tanpa jalur live.
    // INTAKE-1 MEMEBADI: antrean resolusi CA yang gagal (retry terbatas 1/5/15/45 mnt, tahan restart). Hanya menulis badi_call — tanpa posisi/kartu/BP.
    registerJob("badi-resolusi", () => 60_000, jobAman("./belajar/sumberBadi.js", "badiResolusiTick", () => getConfig().badi.aktif));
    // ARUS-2 (20 Sep 2026): akumulasi trade pool Gecko sejak LOLOS T1 (≤ 12 token, ≤ 4 panggilan/tick, di bawah rem 8 req/mnt) — hanya ketersediaan data.
    registerJob("pipa-arus", () => 60_000, jobAman("./pipa/arusAkumulasi.js", "pipaArusTick", () => getConfig().pipa.aktif && getConfig().pipa.arus.aktif));
    registerJob("pipa-rd", () => 60_000, jobAman("./pipa/runnerDetection.js", "pipaRdTick", () => getConfig().pipa.aktif && getConfig().pipa.rd.aktif));
    // RUNNER STATE pasca-entry (PIPA-RS-1): PA paper diterapkan; BP live & entry manual = kartu saran saja (tanpa order).
    registerJob("pipa-rs", () => 60_000, jobAman("./pipa/runnerState.js", "pipaRsTick", () => getConfig().pipa.aktif && getConfig().pipa.rs.aktif));
    // VARIAN BP (18 Sep 2026) — MENGIKUTI CALL GRUP MEMEBADI apa adanya atas perintah pemilik ($20/posisi,
    // Solana, TP/SL dari rencana mereka, zona support TERDALAM). Rencana didaftarkan real-time lewat hook di
    // sumberBadi; job ini hanya MEMANTAU rencana berstatus ANTRE (satu panggilan DexScreener per tick untuk
    // semua tokennya). BP adalah SATU-SATUNYA varian di sini yang boleh naik live, dan hanya bila pemilik
    // sendiri menjalankan `scripts/pasang-badi-plan.cjs --live=ya`; BPa & BPg paper selamanya.
    registerJob("bp", () => getConfig().badiPlan.intervalDetik * 1000, jobAman("./belajar/mesinBp.js", "bpTick", () => getConfig().badiPlan.aktif));
    // REKENING PAPER $40 PER KEBIJAKAN (18 Sep 2026, Astra P2): nilai tanda posisi terbuka, perbarui kurva
    // ekuitas/drawdown, lalu TULIS BATCH satu transaksi. Semua saldo & slot dihitung di memori saat keputusan;
    // job ini hanya menyimpan — tanpa jaringan, beberapa query per menit (jauh di bawah 1 % CPU batch pagi).
    registerJob("rekening-paper", () => getConfig().rekeningPaper.tulisDetik * 1000, jobAman("./dagang/rekeningPaper.js", "rekeningPaperTick", () => getConfig().rekeningPaper.aktif));
    // SHADOW LEDGER OBSERVASI (18 Sep 2026, Astra §3): setiap kandidat SW/AB/MP/TS yang memenuhi definisi beku
    // dicatat — termasuk yang TIDAK dikirim sebagai kartu — lalu dimatangkan pada horizon beku (SHADOW-EXIT-1).
    // Job ini hanya MENILAI ledger (dan menulis metadata pembekuan ambang); pencatatan barisnya dilakukan
    // varian masing-masing. Tidak pernah membuka posisi dan tidak memakai kas rekening live/paper mana pun.
    registerJob("observasi-ledger", () => 5 * 60_000, jobAman("./belajar/observasiLedger.js", "observasiTick",
      () => getConfig().sw.pindai || getConfig().sw.aktif || getConfig().absorpsi.aktif || getConfig().mp.aktif || getConfig().ts.aktif), { runImmediately: true, berat: true });
    // TS: timestamp ketersediaan zona (zone_created_at/confirmed_at/constituent/trigger/alert_seen/quote_at) dan
    // snapshot BUKTI WALLET AS-OF untuk SEMUA kandidat, ditulis SEBELUM hasil diketahui (Astra STATUS §2).
    registerJob("ts-bukti", () => 5 * 60_000, jobAman("./belajar/tsBukti.js", "tsBuktiTick", () => getConfig().ts.aktif));
    // DAY PHASE DISCOVERY (18 Sep 2026, PY-DAYPHASE-2, jawaban Astra STATUS-20260918-2 §"Dua sambungan"):
    // pemanggil PRODUKSI `nilaiKandidatDayPhase` + penulis `dayphase_kandidat`. Read-only terhadap uang —
    // tidak ada gerbang, kartu, kas, maupun posisi; batch kecil dengan yield antar batch, concurrency 1.
    registerJob("dayphase-discovery", () => getConfig().dayphase.intervalMenit * 60_000,
      jobAman("./belajar/dayphaseDiscovery.js", "dayphaseDiscoveryTick", () => getConfig().dayphase.aktif), { berat: true });
    // PANTAU DB (18 Sep 2026, Astra §"Operasi database"): ukuran WAL NYATA, wal_checkpoint(PASSIVE) busy/log/
    // checkpointed, disk free dan kesegaran penulis rh_swap/arc_swap → peringatan Telegram sebelum disk penuh.
    // `journal_size_limit` BUKAN hard cap WAL aktif ketika reader menahan checkpoint, jadi ini harus diukur.
    registerJob("pantau-db", () => getConfig().pantauDb.intervalDetik * 1000,
      jobAman("./belajar/pantauDb.js", "pantauDbTick", () => getConfig().pantauDb.aktif), { batasMs: 15_000 });
    // KERJA RUTIN TANPA CLAUDE (28 Sep 2026, perintah laptop P3, belajar/laporanDirektur.ts) — DB saja + keadaan memori proses:
    // laporan-direktur tiap 30 mnt, kartu HANYA bila ada isi berarti (klaster/narasi, paper np_katalis/np_bayang, conviction baru,
    // X MONEY, galat GMGN di-ban/401/403, lag event loop); evaluator-harian sekali sesudah 07:30 WIB (semua grup uji_kertas aktif +
    // narasi_kartu + bdy_posisi @ $10 → tabel evaluasi_harian, hanya USULAN). Di MODE HANYA DATA keduanya harus ada di jobIzin SERVER.
    registerJob("laporan-direktur", () => 30 * 60_000, jobAman("./belajar/laporanDirektur.js", "laporanDirekturTick", () => true), { batasMs: 60_000 });
    registerJob("evaluator-harian", () => 5 * 60_000, jobAman("./belajar/laporanDirektur.js", "evaluatorHarianTick", () => true), { berat: true, batasMs: 120_000 });
    registerJob("edge-trader", () => getConfig().pt.intervalJam * 3_600_000, jobAman("./belajar/edgeTrader.js", "edgeTraderTick", () => getConfig().pt.aktif), { runImmediately: true, berat: true });
    registerJob("pt-siap", () => 30 * 60_000, jobAman("./belajar/edgeTrader.js", "ptSiapTick", () => getConfig().pt.aktif && getConfig().pt.siapLive.aktif));
    registerJob("arc-radar", () => getConfig().arcRadar.intervalDetik * 1000, jobAman("./belajar/arcRadar.js", "arcRadarTick", () => getConfig().arcRadar.aktif), { runImmediately: true });
    registerJob("arc-nama", () => getConfig().arcNama.intervalDetik * 1000, jobAman("./belajar/arcNama.js", "arcNamaTick", () => getConfig().arcNama.aktif), { runImmediately: true });
    registerJob("arc-inti", () => getConfig().arcInti.intervalMenit * 60_000, jobAman("./belajar/arcTrader.js", "arcIntiTick", () => getConfig().arcInti.aktif), { berat: true });
    registerJob("arc-pasar", () => 15 * 60_000, jobAman("./belajar/arcTrader.js", "arcPasarTick", () => getConfig().arcPasar.aktif), { runImmediately: true, berat: true });
    // ARC MIKRO (17 Sep 2026, user: "signal chain arc di bawah 8k, masih baru, tidak rug, ada wallet kelas A/B,
    // usia < 40 mnt — kirim ke signal"): kartu ke penerima sinyal + grup ARC. Kartu saja, tidak membuka posisi.
    registerJob("arc-mikro", () => getConfig().arcMikro.intervalDetik * 1000, jobAman("./belajar/arcMikro.js", "arcMikroTick", () => getConfig().arcMikro.aktif));
    // Kolektor swap/likuiditas Arc (Riset N butuh ≥ 72 jam data) + varian paper AS yang dipicu dari data itu
    registerJob("arc-swap", () => getConfig().arcSwap.intervalDetik * 1000, jobAman("./belajar/arcSwap.js", "arcSwapTick", () => getConfig().arcSwap.aktif), { batasMs: 75_000 });
    // KOLEKTOR SWAP SELURUH-CHAIN ROBINHOOD (riset ST/STAMPEDE): tiap event Swap V4 + Transfer PoolManager,
    // bukan hanya 120 wallet rh_tape. Pengumpul murni (tidak ada kartu/posisi). 2 req/tick pada intervalDetik
    // default 2 dtk = 1 req/dtk; RPC publik menghukum burst, JANGAN dijalankan paralel dengan tick lain.
    registerJob("rh-swap", () => getConfig().rhSwap.intervalDetik * 1000, jobAman("./collectors/rhSwap.js", "jalankanRhSwap", () => getConfig().rhSwap.aktif), { batasMs: 20_000 });
    // KAWANAN7 (jalur utama Astra §A): tiga lengan aliran wallet (BUY / ROT-node / ROT-edge) + lengan teknikal
    // BUY+SUP dari `rh_swap`. Shadow 7 hari, posisi PAPER varian KW* saja — KW* TIDAK ada di pt.varianGerbang,
    // jadi tidak pernah bisa naik live otomatis. Murni SQL lokal (tanpa RPC tambahan).
    registerJob("kawanan", () => getConfig().kawanan.intervalDetik * 1000, jobAman("./belajar/kawanan.js", "kawananTick", () => getConfig().kawanan.aktif));
    // PENGENALAN PELUNCUR ARC (audit-arc-30): ringkas arc_pool_liq + arc_swap per position manager + bytecode
    // token → arc_peluncur. Murni SQL lokal, tanpa RPC, tanpa kartu; dibaca lewat /arc peluncur.
    registerJob("arc-peluncur", () => getConfig().arcPeluncur.intervalMenit * 60_000, jobAman("./belajar/arcPeluncur.js", "arcPeluncurTick", () => getConfig().arcPeluncur.aktif), { berat: true });
    // SEMESTA "TRENDING BERSIH" (17 Sep 2026, riset J): rekam halaman depan DexScreener + trending Gecko tiap 15 mnt
    // ke tabel `dex_trending` — pengumpul murni, tidak membuka posisi dan tidak mengirim kartu.
    registerJob("dex-trending", () => getConfig().dexTrending.intervalMenit * 60_000, jobAman("./belajar/dexTrending.js", "dexTrendingTick", () => getConfig().dexTrending.aktif), { runImmediately: true });
    // SEBUTAN X (17 Sep 2026, user: "coba cari 3rd party X yang free"): timeline handle KOL lewat RSS Nitter
    // (gratis, tanpa kunci) → tabel `x_sebut`. Pengumpul murni; BAKU MATI sampai direktur menyalakan.
    // FITUR WALLET (Riset Q, 17 Sep 2026): rekam fitur tiap beli tape + skor Dumb/Smart per wallet (walk-forward)
    // ke `wallet_trade_fitur`/`wallet_skor`. Pengumpul murni: tidak membuka posisi, tidak mengirim kartu.
    registerJob("wallet-fitur", () => getConfig().walletFitur.intervalMenit * 60_000, jobAman("./belajar/walletFitur.js", "walletFiturTick", () => getConfig().walletFitur.aktif), { berat: true });
    registerJob("x-sebut", () => getConfig().xSebut.intervalMenit * 60_000, jobAman("./belajar/xSebut.js", "xSebutTick", () => getConfig().xSebut.aktif));
    // CALL KOL (17 Sep 2026): timeline `kolCall.handle` (lordjewawut dkk) → tabel kol_call + kartu 📣 JEWAWUT
    // berlabel SUMBER TUNGGAL. Tidak membuka posisi; rekam jejak & gap: docs/riset/rekam-jejak-jewawut.md.
    registerJob("kol-call", () => getConfig().kolCall.intervalMenit * 60_000, jobAman("./belajar/kolCall.js", "kolCallTick", () => getConfig().kolCall.aktif), { berat: true });
    // 14 Okt 2026: kartu 🧪 KANDIDAT COPY TRADE dari hasil pipeline browser laptop (alat/ct-kandidat.ts masuk)
    registerJob("ct-kandidat", () => 10 * 60_000, jobAman("./belajar/ctKandidat.js", "ctKandidatTick", () => true));
    // 14 Okt 2026: 🛡 penjaga harga (snapshot holder lewat arus-dompet; job ini hanya hitung status/riwayat/kartu)
    registerJob("penjaga", () => 5 * 60_000, jobAman("./belajar/penjaga.js", "penjagaTick", () => true));
    // 24 Okt 2026: 🛡 dompet penjaga lintas token (riset 51 token cryptoiz) — WebSocket Helius, kartu ALARM KERUMUNAN / TIER A
    registerJob("penjaga-dompet", () => 60_000, jobAman("./cepat/pantauPenjaga.js", "pantauPenjagaDompetTick", () => true), { runImmediately: true });
    registerJob("alarm-wallet-rh", () => getConfig().alarmWalletRh.intervalDetik * 1000, jobAman("./cepat/alarmWalletRh.js", "alarmWalletRhTick", () => getConfig().alarmWalletRh.aktif), { batasMs: 30_000 });
    registerJob("penjaga-pindai", () => 15 * 60_000, jobAman("./cepat/pantauPenjaga.js", "pindaiTokenDijagaTick", () => true), { runImmediately: true });
    // ROSTER KOL (17 Sep 2026): susun ulang kol_roster dari x_sebut + kol_alert + fomo_wallet + sumber_china.
    // Murni baca-DB (tanpa jaringan), jadi aman dijalankan di server 1 core; fomoscan hanya dipakai alat manual.
    registerJob("kol-roster", () => getConfig().kolRoster.intervalJam * 3_600_000, jobAman("./belajar/kolRoster.js", "kolRosterTick", () => getConfig().kolRoster.aktif), { berat: true });
    // TAPE TRENCHES (17 Sep 2026, docs/riset/trenches-arc-bsc.md): circletrenches.com (Arc) & bsctrenches.com (BSC),
    // kembar rhtrenches — WS wss://<host>/ws + polling cadangan /api/tape → arc_tape / bsc_tape. Satu WS per chain.
    // Pasif: tidak membuka posisi, tidak menulis fomo_wallet; hanya kartu 👑 ELIT GLOBAL (maks 1/token/jam).
    registerJob("trenches-arc", () => getConfig().trenches.pollDetik * 1000, jobAman("./collectors/trenchesTape.js", "trenchesArcTick", () => getConfig().trenches.aktif && getConfig().trenches.arc.aktif), { runImmediately: true });
    registerJob("trenches-bsc", () => getConfig().trenches.pollDetik * 1000, jobAman("./collectors/trenchesTape.js", "trenchesBscTick", () => getConfig().trenches.aktif && getConfig().trenches.bsc.aktif), { runImmediately: true });
    // SEMESTA 30 (17 Sep 2026, user: "proyek bagus paling 30 sehari, bukan beberapa ribu — semestamu ngawur"):
    // ≤30 token yang benar-benar diperhatikan pasar dari sumber yang sudah ada → tabel semesta30 + kv semesta30_terkini,
    // kartu 10 besar & kartu harian ke penerima sinyal, rapor ukur (/semesta hasil). Tidak membuka posisi.
    registerJob("semesta30", () => getConfig().semesta30.intervalMenit * 60_000, jobAman("./belajar/semesta30.js", "semesta30Tick", () => getConfig().semesta30.aktif), { runImmediately: true, berat: true });
    // LEDGER TESIS (17 Sep 2026, contoh pemilik $MI di Arc + usul partner Astra): tiap 10 mnt token dengan sebutan
    // baru (x_sebut / grup alpha / alert KOL) & umur ≤ 7 hari dirangkum menjadi tesis bertimestamp dari BUKTI saja
    // (tabel tesis_ledger). Kartu 📜 TESIS BARU hanya bila kepercayaan ≥ sedang, ≥2 sumber independen, mcap ≤ $1 jt.
    // Job label harian mengisi puncak 6/24/72 jam → uji tesis pemilik (dinilai 24 Sep 2026). Tidak membuka posisi.
    // PAPAN FEE CLAWRENA (17 Sep 2026): pengumpul murni halaman publik clawpump.tech/analytics → tabel clawrena_fee
    // (fee kotor, buyback SOL, volume 24 jam per proyek). Dipakai Ledger Tesis sebagai bukti "pendapatan nyata".
    registerJob("clawrena", () => getConfig().clawrena.intervalMenit * 60_000, jobAman("./belajar/clawrenaFee.js", "clawrenaTick", () => getConfig().clawrena.aktif), { runImmediately: true });
    registerJob("tesis-ledger", () => getConfig().tesisLedger.intervalMenit * 60_000, jobAman("./belajar/tesisLedger.js", "tesisLedgerTick", () => getConfig().tesisLedger.aktif));
    registerJob("label-tesis", () => 60 * 60_000, async () => {
      const { labelTesisTick } = await import("./belajar/tesisLedger.js");
      labelTesisTick();
    }, { runImmediately: true });
    // VARIAN SC — scalping berputar, PAPER saja, HANYA di token Semesta 30 (user: "$40 jadi $100 sehari, berkali-kali putaran").
    registerJob("sc", () => 60_000, jobAman("./belajar/scalping.js", "scTick", () => getConfig().sc.aktif));
    // JALUR CEPAT (Riset M, 17 Sep 2026): WebSocket Helius per wallet KOL Solana → tabel `cepat_deteksi`.
    // PENGUKUR BAYANGAN — tidak membuka posisi, tidak mengirim kartu. Tick 60 dtk hanya menjaga soket &
    // menjalankan pencocokan alert; deteksi sendiri datang dari soket, bukan dari tick.
    registerJob("cepat-wallet", () => 60_000, jobAman("./cepat/pantauWalletCepat.js", "pantauCepatWalletTick", () => getConfig().cepat.aktif), { runImmediately: true });
    registerJob("wallet-emas", () => 6 * 3_600_000, jobAman("./belajar/walletEmas.js", "walletEmasTick", () => getConfig().walletEmas.aktif), { runImmediately: true, berat: true });
    registerJob("we-tape", () => 60_000, jobAman("./belajar/walletEmas.js", "weTick", () => getConfig().walletEmas.aktif && getConfig().walletEmas.bukaPaper));
    registerJob("leakme", () => getConfig().leakMe.intervalDetik * 1000, jobAman("./belajar/leakMe.js", "leakMeTick", () => getConfig().leakMe.aktif));
    registerJob("meta-tema", () => getConfig().metaTema.intervalMenit * 60_000, jobAman("./belajar/metaTema.js", "metaTemaTick", () => getConfig().metaTema.aktif));
    registerJob("kolplus", () => getConfig().kolplus.intervalDetik * 1000, jobAman("./belajar/kolPlus.js", "kolPlusTick", () => getConfig().kolplus.aktif));
    registerJob("klan-elit", () => getConfig().klanElit.intervalDetik * 1000, jobAman("./belajar/klanElit.js", "klanElitTick", () => getConfig().klanElit.aktif));
    // WALLET PROFIT (varian WP, 17 Sep 2026): papan harian per chain 06:00 WIB + shadow ikut kohort BEKU D−1.
    // Papan dihitung SEKALI sehari (job dicek tiap menit, sama seperti laporan-harian); tick shadow tiap menit.
    // Paper saja — WP/WPJ/WPK tidak ada di pt.varianGerbang. Pra-registrasi: docs/riset/RANCANGAN-WALLET-PROFIT.md.
    registerJob("wallet-profit-papan", () => 60_000, jobAman("./belajar/walletProfit.js", "walletProfitPapanTick", () => getConfig().walletProfit.aktif), { berat: true });
    registerJob("wallet-profit", () => getConfig().walletProfit.intervalDetik * 1000, jobAman("./belajar/walletProfit.js", "walletProfitTick", () => getConfig().walletProfit.aktif));
    registerJob("saran-alpha", () => getConfig().saranAlpha.intervalMenit * 60_000, jobAman("./belajar/saranAlpha.js", "saranAlphaTick", () => getConfig().saranAlpha.aktif && getConfig().pembacaAlpha.aktif));
    registerJob("hood-forensik", () => getConfig().hoodIntel.intervalForensikMenit * 60_000, async () => {
      if (!getConfig().hoodIntel.aktif) return;
      const { sinkronForensikHood } = await import("./belajar/hoodIntel.js");
      await sinkronForensikHood();
    }, { runImmediately: true });
    registerJob("wallet-scout", () => 60 * 60_000, async () => {
      const { runWalletScout } = await import("./belajar/walletScout.js");
      await runWalletScout(3);
    });
    registerJob("bersih-bersih", () => 5 * 60_000, async () => {
      const expired = expireOldPendingProposals(getConfig().screener.umurSinyalBasiMenit * 60_000);
      for (const p of expired) await sendMessage(`⌛ Proposal #${p.id} kedaluwarsa tanpa keputusan — dilewati.`);
    });
    registerJob("laporan-harian", () => 60_000, async () => {
      const jam = getConfig().telegram.jamLaporanHarian;
      const today = jakartaDateKey();
      if (jakartaHour() === jam && kvGet("laporan_terakhir") !== today) {
        kvSet("laporan_terakhir", today);
        await kirimPenting(() => sendMessage(buatLaporan())); // laporan profit harian = PENTING (lolos chat ringkas)
      }
    });
    if (botOk) announceStartup();
    // Pembaca DM lewat sesi akun user (copyfomo dll) — hanya bila telegram.sesiPengguna diisi
    if (cfg.telegram.sesiPengguna) {
      const { mulaiSesiPengguna } = await import("./telegram/sesiPengguna.js");
      mulaiSesiPengguna().catch((err) => logger.warn({ err: String(err) }, "sesi pengguna gagal"));
    }
  }

  startScheduler();
  if (cfg.hanyaData.aktif) logger.info(`MODE HANYA DATA: ${daftarJobDitolak().length} job TIDAK didaftarkan: ${daftarJobDitolak().join(", ")}`);
  logger.info(
    `Siap [${mode}]. ${cfg.umum.modeTrading}/${cfg.umum.modeEksekusi}, persona ${cfg.strategi.persona}, dashboard http://${cfg.dashboard.host === "0.0.0.0" ? "<IP server>" : "127.0.0.1"}:${port}${cfg.dashboard.kataSandi ? " (login)" : ""}` +
      (mode === "BAYANGAN" ? " — hanya mencatat keputusan, tidak mengubah apa pun." : ""),
  );
}

process.on("unhandledRejection", (err) => logger.error({ err: String(err) }, "unhandledRejection"));
process.on("uncaughtException", (err) => {
  logger.error({ err: String(err) }, "uncaughtException — keluar");
  process.exit(1);
});
main().catch((err) => {
  logger.error({ err: String(err) }, "Gagal start");
  process.exit(1);
});
