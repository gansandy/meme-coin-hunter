import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig, saveConfig, ConfigSchema } from "../config.js";
import { getSummary } from "../paper/portfolio.js";
import { getProgressionState, currentStakeUsd } from "../engine/staking.js";
import {
  listRecentTokens,
  listOpenPositions,
  listClosedPositions,
  listRecentProposals,
  listActiveNarratives,
  getTokenById,
  listTrades,
  upsertNarrative,
} from "../db/repos.js";
import { isPaused } from "../engine/pipeline.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function startDashboard(): Promise<void> {
  const app = Fastify({ logger: false });

  await app.register(fastifyStatic, {
    root: path.join(__dirname, "public"),
    prefix: "/",
  });

  app.get("/api/ringkasan", async () => {
    const cfg = getConfig();
    const { hitungUkuranPosisi, maxPosisiTerbukaEfektif } = await import("../engine/staking.js");
    const { estimasiBiayaPulangPergi } = await import("../engine/biaya.js");
    const sizing = hitungUkuranPosisi();
    // Contoh biaya pada ukuran posisi saat ini, pool likuiditas menengah
    const contohBiaya = estimasiBiayaPulangPergi(sizing.usd, 30000, 1, 2);
    return {
      dompet: getSummary(),
      progresi: { ...getProgressionState(), bidBerikutnya: currentStakeUsd() },
      mode: cfg.umum,
      screeningJeda: isPaused(),
      sizing: {
        ...sizing,
        modalKerjaUsd: cfg.sizing.modalKerjaUsd,
        maxPosisiTerbuka: maxPosisiTerbukaEfektif(),
        // Konsekuensi jujur dari risiko yang dipilih
        kalahBeruntunUntukMinus50: Math.ceil(50 / cfg.sizing.risikoPerTradePct),
      },
      biayaContoh: contohBiaya,
    };
  });

  app.get("/api/tokens", async () => {
    const cfg = getConfig();
    // Semua token muda ber-harga akan dinilai (⏳); hanya ini yang tidak:
    const alasanSkip = (t: { pair_created_at: number | null; price_usd: number | null }): string | null => {
      const umurJam = t.pair_created_at ? (Date.now() - t.pair_created_at) / 3_600_000 : null;
      if (umurJam !== null && umurJam > cfg.screener.umurMaksJam) return "di luar jendela buruan (terlalu tua)";
      if (!t.price_usd || t.price_usd <= 0) return "belum ada data harga";
      return null;
    };
    return listRecentTokens(120)
      .filter((t) => t.reject_reason !== "Duplikat alamat (huruf besar/kecil)")
      .map((t) => ({
      alasanSkip: t.last_score === null ? alasanSkip(t) : null,
      id: t.id,
      chain: t.chain,
      symbol: t.symbol,
      address: t.address,
      priceUsd: t.price_usd,
      mcapUsd: t.mcap_usd,
      liquidityUsd: t.liquidity_usd,
      vol1hUsd: t.vol1h_usd,
      holderCount: t.holder_count,
      status: t.status,
      rejectReason: t.reject_reason,
      pairCreatedAt: t.pair_created_at,
      source: t.source,
      lastScore: t.last_score,
    }));
  });

  app.get("/api/posisi", async () => {
    const { getProposal, listPendingOrders } = await import("../db/repos.js");
    const info = (p: { proposal_id: number | null }) => {
      const prop = p.proposal_id ? getProposal(p.proposal_id) : undefined;
      if (!prop) return { tes: false, skor: null, checklist: [], dewan: [], teknikal: null, biaya: null };
      let checklist: Array<{ label: string; ok: boolean | null; detail: string }> = [];
      try {
        checklist = JSON.parse(prop.checklist_json);
      } catch {}
      let plan: { biaya?: unknown; catatan?: string[] } = {};
      try {
        plan = JSON.parse(prop.plan_json);
      } catch {}
      return {
        tes: prop.thesis?.startsWith("TES MANUAL") ?? false,
        skor: prop.score,
        // Pisahkan vote Dewan AI dan analisa teknikal agar bisa ditampilkan di posisi
        dewan: checklist.filter((c) => c.label.startsWith("🤖")),
        teknikal: checklist.filter((c) =>
          /[Ss]truktur|[Ff]loor|[Ll]ikuiditas|[Vv]olume|[Hh]older|[Tt]ekanan/.test(c.label),
        ),
        checklist,
        biaya: (plan.biaya as Record<string, unknown> | undefined) ?? null,
        catatanRencana: plan.catatan ?? [],
      };
    };
    const open = listOpenPositions().map((p) => {
      const t = getTokenById(p.token_id);
      const harga = t?.price_usd ?? null;
      const pending = listPendingOrders(p.id).map((o) => ({
        label: o.rung_label,
        targetPrice: o.target_price,
        usd: o.usd_amount,
        diskonPct:
          o.target_price && harga ? Math.round(((harga - o.target_price) / harga) * 1000) / 10 : null,
        sisaJam: o.expires_at ? Math.round(((o.expires_at - Date.now()) / 3_600_000) * 10) / 10 : null,
      }));
      return {
        ...p,
        ...info(p),
        symbol: t?.symbol,
        chain: t?.chain,
        address: t?.address,
        priceNow: harga,
        pending,
        menungguEntry: p.tokens_qty <= 0 && pending.length > 0,
      };
    });
    const closed = listClosedPositions(50).map((p) => {
      const t = getTokenById(p.token_id);
      return { ...p, ...info(p), symbol: t?.symbol, chain: t?.chain, address: t?.address };
    });
    return { open, closed };
  });

  app.get("/api/posisi/:id/trades", async (req) => {
    const id = Number((req.params as { id: string }).id);
    return listTrades(id);
  });

  // Batalkan posisi yang belum terisi (order limit tidak pernah tersentuh)
  app.post("/api/posisi/:id/batal", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { getPosition, closePosition } = await import("../db/repos.js");
    const { cancelPendingForPosition } = await import("../paper/positionManager.js");
    const p = getPosition(id);
    if (!p || p.status !== "OPEN") {
      reply.code(400);
      return { ok: false, error: "Posisi tidak terbuka" };
    }
    if (p.tokens_qty > 0) {
      reply.code(400);
      return { ok: false, error: "Posisi sudah terisi — pakai tombol Jual, bukan Batalkan" };
    }
    cancelPendingForPosition(id);
    closePosition(id, "CLOSED", "Dibatalkan manual sebelum terisi");
    return { ok: true };
  });

  // Jual manual dari dashboard (paper)
  app.post("/api/posisi/:id/jual", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = (req.body ?? {}) as { porsi?: number };
    const porsi = Math.min(1, Math.max(0.01, body.porsi ?? 1));
    const { manualSell } = await import("../paper/positionManager.js");
    const ok = manualSell(id, porsi);
    if (!ok) reply.code(400);
    return { ok };
  });

  app.get("/api/proposals", async () => {
    const basiMenit = getConfig().screener.umurSinyalBasiMenit;
    return listRecentProposals(30).map((p) => {
      const t = getTokenById(p.token_id);
      const umurMenit = Math.round((Date.now() - p.created_at) / 60000);
      return {
        id: p.id,
        symbol: t?.symbol,
        chain: t?.chain,
        address: t?.address,
        score: p.score,
        status: p.status,
        createdAt: p.created_at,
        umurMenit,
        // Penilaian memecoin cepat usang — tandai agar user tidak memutuskan dari data basi
        basi: umurMenit > basiMenit / 2,
        sangatBasi: umurMenit > basiMenit,
        checklist: JSON.parse(p.checklist_json),
        thesis: p.thesis,
      };
    });
  });

  // Setuju/Tolak proposal dari dashboard (untuk yang belum pasang Telegram)
  app.post("/api/proposals/:id/keputusan", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = (req.body ?? {}) as { setuju?: boolean };
    const { getProposal, setProposalStatus } = await import("../db/repos.js");
    const { activateProposal } = await import("../paper/positionManager.js");
    const prop = getProposal(id);
    if (!prop) {
      reply.code(404);
      return { ok: false, error: "Proposal tidak ditemukan" };
    }
    if (prop.status !== "PENDING") {
      return { ok: false, error: `Proposal sudah ${prop.status} (anti klik dobel)` };
    }
    if (body.setuju) {
      setProposalStatus(id, "APPROVED");
      const pos = activateProposal(getProposal(id)!);
      return pos
        ? { ok: true, pesan: `Posisi #${pos.id} dibuka — lihat tab Posisi` }
        : { ok: false, error: "Disetujui tapi posisi tidak terbuka (cek batas posisi terbuka)" };
    }
    setProposalStatus(id, "REJECTED");
    return { ok: true, pesan: "Proposal ditolak" };
  });

  // Periksa sebuah contract address sesuai permintaan (cek manual / riset KOL)
  // ---------- GURU: belajar dari call influencer yang terbukti profit ----------
  app.get("/api/guru", async () => {
    const { listGuru } = await import("../db/repos.js");
    const { polaGuru } = await import("../engine/guru.js");
    return {
      daftar: listGuru().map((g) => ({
        ...g,
        laporan: g.laporan_json ? JSON.parse(g.laporan_json) : null,
        laporan_json: undefined,
      })),
      pola: polaGuru(),
    };
  });

  // Terima tempelan banyak CA sekaligus (satu per baris) — user biasanya menyalin
  // daftar dari catatan atau chat, bukan satu-satu.
  app.post("/api/guru", async (req, reply) => {
    const body = req.body as { teks?: string; caller?: string; chain?: string };
    const teks = (body.teks ?? "").trim();
    if (!teks) {
      reply.code(400);
      return { ok: false, error: "Isi minimal satu contract address" };
    }
    const { tambahGuru } = await import("../db/repos.js");
    const cfg2 = getConfig();
    let ditambah = 0;
    const gagal: string[] = [];
    for (const baris of teks.split(/[\s,;]+/)) {
      const a = baris.trim();
      if (a.length < 26) continue;
      // Tebak chain dari bentuk alamat kalau user tidak memilih
      const chain =
        body.chain ??
        (a.startsWith("0x")
          ? ((["bsc", "base", "robinhood"] as string[]).find(
              (c) => (cfg2.chains as Record<string, boolean>)[c],
            ) ?? "bsc")
          : "solana");
      if (a.startsWith("0x") ? a.length !== 42 : a.length < 32 || a.length > 44) {
        gagal.push(a.slice(0, 12) + "…");
        continue;
      }
      tambahGuru({ chain, address: a, caller: body.caller || null });
      ditambah++;
    }
    return { ok: true, ditambah, gagal };
  });

  // Analisa antrean. Sengaja dipanggil manual supaya tidak berebut rate limit
  // dengan screening yang sedang jalan.
  app.post("/api/guru/analisa", async () => {
    const { listGuruMenunggu } = await import("../db/repos.js");
    const { analisaGuruAntre } = await import("../engine/guru.js");
    const { setPaused, isPaused } = await import("../engine/pipeline.js");
    const antre = listGuruMenunggu();
    if (antre.length === 0) return { ok: true, selesai: 0, pesan: "Tidak ada yang menunggu dianalisa." };
    // Screening dan analisa guru memakai kuota GMGN yang SAMA. Kalau jalan
    // bersamaan, GMGN memutus koneksi (RATE_LIMIT_BANNED) dan analisa guru pulang
    // dengan tangan kosong — semua sinyal shiller/whale tampil null seolah tidak ada.
    const jedaSebelumnya = isPaused();
    if (!jedaSebelumnya) setPaused(true);
    try {
      const selesai = await analisaGuruAntre(antre);
      return { ok: true, selesai, dariTotal: antre.length };
    } finally {
      if (!jedaSebelumnya) setPaused(false);
    }
  });

  app.delete("/api/guru/:id", async (req) => {
    const { hapusGuru } = await import("../db/repos.js");
    return { ok: hapusGuru(Number((req.params as { id: string }).id)) };
  });

  app.post("/api/periksa", async (req, reply) => {
    const body = req.body as { chain?: string; address?: string; catatan?: string };
    if (!body.address || body.address.trim().length < 20) {
      reply.code(400);
      return { ok: false, error: "Contract address wajib diisi" };
    }
    const { periksaToken } = await import("../engine/periksaToken.js");
    const alamat = body.address.trim();
    // Kalau chain tidak disebut, coba tebak dari bentuk alamat lalu semua chain aktif
    const cfg2 = getConfig();
    const kandidat = body.chain
      ? [body.chain]
      : alamat.startsWith("0x")
        ? (["bsc", "base", "robinhood"] as string[]).filter((c) => (cfg2.chains as Record<string, boolean>)[c])
        : ["solana"];
    for (const c of kandidat) {
      const hasil = await periksaToken(c as never, alamat);
      if (hasil.ditemukan) return { ok: true, hasil, catatan: body.catatan ?? null };
    }
    return { ok: false, error: `Token tidak ditemukan di chain: ${kandidat.join(", ")}` };
  });

  // Segarkan penilaian sebuah proposal yang sudah basi
  app.post("/api/proposals/:id/segarkan", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { getProposal, getTokenById } = await import("../db/repos.js");
    const prop = getProposal(id);
    if (!prop) {
      reply.code(404);
      return { ok: false, error: "Proposal tidak ditemukan" };
    }
    const t = getTokenById(prop.token_id);
    if (!t) {
      reply.code(404);
      return { ok: false, error: "Token tidak ditemukan" };
    }
    const { periksaToken } = await import("../engine/periksaToken.js");
    const hasil = await periksaToken(t.chain as never, t.address);
    return { ok: true, hasil, skorLama: prop.score, umurMenit: Math.round((Date.now() - prop.created_at) / 60000) };
  });

  app.get("/api/narasi", async () => {
    const { computeCategoryHeat } = await import("../engine/narrative.js");
    const { countTokensWithKeyword } = await import("../db/repos.js");
    return {
      kategori: computeCategoryHeat(), // panas meta cat/dog/ai/… dari pasar sekarang
      // jumlahToken = berapa coin memakai tema ini. Inilah yang membuat sebuah kata
      // pantas disebut "narasi": ada yang meniru. Angka % hanya pemicunya.
      kataKunci: listActiveNarratives()
        .filter((n) => !n.keyword.startsWith("kategori:"))
        .map((n) => ({ ...n, jumlahToken: countTokensWithKeyword(n.keyword) })),
    };
  });

  // --- Backtest dari dashboard ---
  let backtestJalan = false;
  app.post("/api/backtest", async (req, reply) => {
    if (backtestJalan) {
      reply.code(409);
      return { ok: false, error: "Backtest masih berjalan" };
    }
    backtestJalan = true;
    void (async () => {
      try {
        const { runBacktest } = await import("../engine/backtest.js");
        const report = await runBacktest(10);
        kvSetJson("backtest_terakhir", report);
      } catch (err) {
        logger.warn({ err: String(err) }, "backtest via dashboard gagal");
        kvSetJson("backtest_terakhir", { error: String(err), dibuatPada: Date.now() });
      } finally {
        backtestJalan = false;
      }
    })();
    return { ok: true };
  });
  app.get("/api/backtest", async () => ({
    berjalan: backtestJalan,
    laporan: kvGetJson<unknown>("backtest_terakhir", null),
  }));

  // --- Tes ambil posisi (paper) dari dashboard: pakai token skor tertinggi saat ini ---
  app.post("/api/test-posisi", async (_req, reply) => {
    try {
      const { fetchOhlcv } = await import("../collectors/geckoterminal.js");
      const { analyze } = await import("../engine/ta.js");
      const { buildPlan } = await import("../engine/strategy.js");
      const { currentStakeUsd } = await import("../engine/staking.js");
      const { insertProposal } = await import("../db/repos.js");
      const { activateProposal } = await import("../paper/positionManager.js");

      const kandidat = listRecentTokens(200)
        .filter((t) => t.pair_address && t.price_usd && (t.liquidity_usd ?? 0) > 10_000)
        .sort((a, b) => (b.last_score ?? 0) - (a.last_score ?? 0) || (b.vol1h_usd ?? 0) - (a.vol1h_usd ?? 0))[0];
      if (!kandidat) {
        reply.code(404);
        return { ok: false, error: "Belum ada token dengan data harga — tunggu discovery jalan dulu." };
      }
      const candles = await fetchOhlcv(kandidat.chain as never, kandidat.pair_address!, "minute", 15, 200);
      const ta = analyze(candles, kandidat.price_usd);
      const plan = buildPlan(kandidat.price_usd!, ta, currentStakeUsd());
      const proposal = insertProposal({
        tokenId: kandidat.id,
        score: kandidat.last_score ?? 0,
        checklist: [],
        riskFlags: [],
        thesis: "TES MANUAL dari dashboard — bukan sinyal asli",
        plan,
        status: "APPROVED",
      });
      const pos = activateProposal(proposal);
      return pos
        ? { ok: true, posisi: pos.id, token: kandidat.symbol, pesan: "Posisi paper dibuka — lihat tab Posisi. SL/TP/ladder dipantau otomatis." }
        : { ok: false, error: "Posisi tidak terbuka (cek batas posisi terbuka / sudah ada posisi token ini)." };
    } catch (err) {
      reply.code(500);
      return { ok: false, error: String(err) };
    }
  });

  app.post("/api/narasi", async (req) => {
    const body = req.body as { keyword?: string };
    if (body.keyword && body.keyword.trim().length >= 2) {
      upsertNarrative(body.keyword.trim(), {
        heat: 3,
        ttlMs: getConfig().narasi.umurHari * 24 * 3_600_000,
        source: "manual",
        manual: true,
      });
      return { ok: true };
    }
    return { ok: false };
  });

  app.delete("/api/narasi/:keyword", async (req) => {
    const kw = decodeURIComponent((req.params as { keyword: string }).keyword);
    const { deleteNarrative } = await import("../db/repos.js");
    return { ok: deleteNarrative(kw) };
  });

  app.get("/api/stats", async () => {
    const closed = listClosedPositions(500);
    const wins = closed.filter((p) => p.realized_pnl_usd > 0);
    const losses = closed.filter((p) => p.realized_pnl_usd <= 0);
    const grossWin = wins.reduce((s, p) => s + p.realized_pnl_usd, 0);
    const grossLoss = Math.abs(losses.reduce((s, p) => s + p.realized_pnl_usd, 0));
    return {
      totalPosisi: closed.length,
      menang: wins.length,
      kalah: losses.length,
      winRate: closed.length > 0 ? (wins.length / closed.length) * 100 : null,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
      totalPnl: grossWin - grossLoss,
      jumlahRug: closed.filter((p) => p.status === "RUG").length,
    };
  });

  app.get("/api/persona", async () => {
    const { PERSONAS } = await import("../engine/persona.js");
    return {
      aktif: getConfig().strategi.persona,
      daftar: Object.values(PERSONAS).map((p) => ({
        id: p.id,
        nama: p.nama,
        penjelasan: p.penjelasan,
        syarat: p.syarat,
      })),
    };
  });

  app.post("/api/persona", async (req, reply) => {
    const body = req.body as { id?: string };
    const { PERSONAS } = await import("../engine/persona.js");
    if (!body.id || !(body.id in PERSONAS)) {
      reply.code(400);
      return { ok: false, error: "Persona tidak dikenal" };
    }
    const cfg = getConfig();
    cfg.strategi.persona = body.id as typeof cfg.strategi.persona;
    saveConfig(cfg);
    return { ok: true, nama: PERSONAS[body.id as keyof typeof PERSONAS].nama };
  });

  // ---- Wallet pantauan (whale/KOL) ----
  app.get("/api/wallet-watch", async () => {
    const { listWalletWatch, suggestWalletsFromReputation } = await import("../db/repos.js");
    return {
      daftar: listWalletWatch(false).map((w) => ({
        ...w,
        stats: w.stats_json ? JSON.parse(w.stats_json) : null,
      })),
      saran: suggestWalletsFromReputation(8),
    };
  });

  app.post("/api/wallet-watch", async (req, reply) => {
    const body = req.body as { chain?: string; address?: string; label?: string; lewatiPeriksa?: boolean };
    if (!body.chain || !body.address || body.address.trim().length < 20) {
      reply.code(400);
      return { ok: false, error: "Chain dan alamat wallet wajib diisi" };
    }
    const alamat = body.address.trim();

    // WAJIB DIPERIKSA sebelum masuk daftar pantau.
    // Pelajaran: bot sempat menyarankan wallet penampung debu airdrop (0 transaksi,
    // 0 saldo, 1.130 token, di-rename 927×) karena rekam jejak lokal hanya melihat
    // "hadir di daftar holder", bukan bukti wallet itu benar-benar membeli.
    if (!body.lewatiPeriksa) {
      const { fetchWalletStats } = await import("../collectors/gmgnOpen.js");
      const { saringWallet } = await import("../engine/walletScout.js");
      const stats = await fetchWalletStats(body.chain as never, alamat);
      if (!stats) {
        reply.code(400);
        return { ok: false, error: "Data GMGN tidak tersedia untuk wallet ini — tidak bisa diverifikasi. Coba lagi nanti." };
      }
      const saring = saringWallet(stats, null);
      if (!saring.lolos) {
        reply.code(400);
        return {
          ok: false,
          error: `DITOLAK: ${saring.alasan}`,
          stats: { beli: stats.buys30d, jual: stats.sells30d, modal: stats.boughtCostUsd, profitCair: stats.realizedProfitUsd },
        };
      }
    }

    const { addWalletWatch } = await import("../db/repos.js");
    const row = addWalletWatch(body.chain, alamat, body.label?.trim() || null);
    return row ? { ok: true, id: row.id } : { ok: false, error: "Wallet sudah ada di daftar" };
  });

  // Buang saran wallet (masuk daftar hitam agar tidak disarankan lagi)
  app.post("/api/wallet-buang", async (req) => {
    const body = req.body as { chain?: string; address?: string };
    if (!body.chain || !body.address) return { ok: false };
    const { tandaiWalletDitolak } = await import("../db/repos.js");
    tandaiWalletDitolak(body.chain, body.address);
    return { ok: true };
  });

  app.delete("/api/wallet-watch/:id", async (req) => {
    const { removeWalletWatch } = await import("../db/repos.js");
    return { ok: removeWalletWatch(Number((req.params as { id: string }).id)) };
  });

  // Cek statistik wallet via GMGN: winrate, PnL 30 hari, frekuensi tx (deteksi bot)
  app.post("/api/wallet-watch/:id/periksa", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { listWalletWatch, setWalletWatchStats } = await import("../db/repos.js");
    const w = listWalletWatch(false).find((x) => x.id === id);
    if (!w) {
      reply.code(404);
      return { ok: false, error: "Wallet tidak ditemukan" };
    }
    const { fetchWalletStats } = await import("../collectors/gmgnOpen.js");
    const stats = await fetchWalletStats(w.chain as never, w.address);
    if (!stats) return { ok: false, error: "Data GMGN tidak tersedia untuk wallet ini (coba lagi nanti)" };

    const { klasifikasiGaya, saringWallet } = await import("../engine/walletScout.js");
    const gaya = klasifikasiGaya(stats);
    const saring = saringWallet(stats, null);
    setWalletWatchStats(id, JSON.stringify({ ...stats, raw: undefined, saring }), saring.lolos ? gaya : "TOLAK");
    return { ok: true, gaya: saring.lolos ? gaya : "TOLAK", saring, stats: { ...stats, raw: undefined } };
  });

  app.post("/api/wallet-watch/:id/aktifkan", async (req) => {
    const { activateWalletWatch } = await import("../db/repos.js");
    return { ok: activateWalletWatch(Number((req.params as { id: string }).id)) };
  });

  // Jalankan riset wallet sekarang (bedah top trader dari pemenang 24 jam terakhir)
  app.post("/api/wallet-scout", async () => {
    const { runWalletScout } = await import("../engine/walletScout.js");
    const hasil = await runWalletScout(3);
    return { ok: true, ...hasil };
  });

  // Status Dewan AI: apakah aktif, model apa saja, dan mana yang hidup
  app.get("/api/dewan-ai", async () => {
    const c = getConfig().dewanAi;
    const { statusDewan } = await import("../engine/dewanAi.js");
    return {
      aktif: c.aktif,
      adaKey: !!c.nvidiaApiKey,
      minSetuju: c.minSetuju,
      lolosSaatDewanMati: c.lolosSaatDewanMati,
      model: c.model,
      ...statusDewan(),
    };
  });

  // Uji Dewan AI: kirim dossier contoh ke semua model, lapor mana yang hidup.
  // PENTING: tokennya KARANGAN. Yang diuji cuma "apakah model menjawab", bukan
  // apakah ada koin yang layak dibeli.
  const SUBJEK_UJI = "TOKEN CONTOH $TES (dikarang — bukan koin asli)";
  const CONTOH_DATA_UJI = "MCAP $50.000 · likuiditas $15.000 · 500 holder · skor sistem 70/100";
  app.post("/api/dewan-ai/tes", async () => {
    const { runDewanAi } = await import("../engine/dewanAi.js");
    const cfg2 = getConfig();
    if (!cfg2.dewanAi.nvidiaApiKey) return { ok: false, error: "nvidiaApiKey belum diisi di Setelan" };
    const dummy = [
      "Kamu adalah analis memecoin. Ini tes koneksi.",
      "TOKEN: $TES di chain solana. MCAP: $50000 | Likuiditas: $15000 | Holder: 500 | Skor sistem: 70/100",
      "Jawab HANYA JSON: {\"keputusan\":\"SETUJU\" atau \"TOLAK\",\"keyakinan\":0-100,\"alasan\":\"singkat\"}",
    ].join("\n");
    const aktifSebelum = cfg2.dewanAi.aktif;
    cfg2.dewanAi.aktif = true; // paksa aktif hanya untuk tes ini
    const hasil = await runDewanAi(dummy, { tes: true, subjek: SUBJEK_UJI });
    cfg2.dewanAi.aktif = aktifSebelum;
    // `contohData` dikirim balik supaya dashboard bisa menunjukkan ANGKA APA yang
    // dinilai model — tanpa itu, "SETUJU 65%" tidak ada artinya bagi pembaca.
    return { ok: true, hasil, contohData: CONTOH_DATA_UJI };
  });

  app.get("/api/config", async () => getConfig());

  app.post("/api/config", async (req, reply) => {
    try {
      const next = ConfigSchema.parse(req.body);
      saveConfig(next);
      return { ok: true };
    } catch (err) {
      reply.code(400);
      return { ok: false, error: String(err) };
    }
  });

  const port = getConfig().dashboard.port;
  try {
    await app.listen({ port, host: "127.0.0.1" });
    logger.info(`Dashboard: http://127.0.0.1:${port}`);
  } catch (err) {
    logger.warn({ err: String(err) }, `Dashboard gagal start di port ${port} (mungkin sudah jalan)`);
  }
}
