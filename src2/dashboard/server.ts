import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig } from "../config.js";
import { getDb, kvGet } from "../db/database.js";
import {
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
import { modeSekarang } from "../mesin/penilaian.js";
import { getSummary } from "../dagang/portofolio.js";
import { activateProposal } from "../dagang/posisi.js";
import { jalankanPipa } from "../keputusan/pipa.js";
import { papanSinyal } from "../belajar/sinyal.js";
import { logger } from "../util/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mulaiPada = Date.now();

function ringkasKeputusan(k: KeputusanRow) {
  const t = getTokenById(k.token_id);
  const jejak = JSON.parse(k.jejak_json) as {
    gerbang: unknown[]; bendera: string[]; jalur: string; lajur?: string;
    checklist?: Array<{ label: string; ok: boolean | null; detail: string }>;
  };
  // Suara tiap model Dewan AI (tersimpan sebagai item checklist 🤖) — tanpa ini
  // user hanya melihat "0/3 setuju" tanpa tahu model menolak karena apa.
  const dewan = (jejak.checklist ?? [])
    .filter((c) => c.label.startsWith("🤖"))
    .map((c) => ({ model: c.label.slice(2).trim(), ok: c.ok, detail: c.detail }));
  return {
    dewan,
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

export async function startDashboard(port: number): Promise<void> {
  const app = Fastify({ logger: false });
  const dash = getConfig().dashboard;
  // Login sederhana (HTTP Basic) — keputusan user 3 Sep 2026: dashboard dibuka di IP
  // server. Tanpa login, siapa pun bisa menekan Setuju/Tolak proposal. Browser
  // menanyakan username/password sekali lalu mengingatnya untuk sesi itu.
  if (dash.kataSandi) {
    app.addHook("onRequest", async (req, reply) => {
      const h = req.headers.authorization ?? "";
      let ok = false;
      if (h.startsWith("Basic ")) {
        const [u, ...p] = Buffer.from(h.slice(6), "base64").toString("utf8").split(":");
        ok = samaAman(u ?? "", dash.pengguna ?? "") && samaAman(p.join(":"), dash.kataSandi!);
      }
      if (!ok) {
        reply.header("WWW-Authenticate", 'Basic realm="Meme Coin Hunter", charset="UTF-8"');
        reply.code(401).send("Perlu login.");
      }
    });
  }
  await app.register(fastifyStatic, { root: path.join(__dirname, "public"), prefix: "/" });

  app.get("/api/v2/ringkasan", async () => {
    const cfg = getConfig();
    const corong = ringkasanCorong(6);
    const siklus = kesehatanTerbaru("siklus", 1)[0] ?? null;
    return {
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

  // Perbandingan BAYANGAN vs sistem lama: keputusan v2 terakhir per token vs status
  // token yang ditetapkan sistem lama. Ini alat untuk memutuskan kapan menukar.
  app.get("/api/v2/banding", async (req) => {
    const jam = Number((req.query as { jam?: string }).jam ?? 6);
    const rows = getDb()
      .prepare(
        `SELECT k.*, t.status lama_status, t.reject_reason lama_alasan, t.symbol, t.chain, t.address, t.last_score lama_skor
         FROM keputusan k
         JOIN (SELECT token_id, MAX(pada) pada FROM keputusan WHERE pada >= ? GROUP BY token_id) m
           ON m.token_id = k.token_id AND m.pada = k.pada
         JOIN tokens t ON t.id = k.token_id
         WHERE k.jejak_json LIKE '%"jalur":"PENUH"%'`,
      )
      .all(Date.now() - jam * 3_600_000) as Array<KeputusanRow & { lama_status: string; lama_alasan: string | null; symbol: string | null; chain: string; address: string; lama_skor: number | null }>;
    const matriks: Record<string, Record<string, number>> = {};
    const beda: Array<Record<string, unknown>> = [];
    for (const r of rows) {
      const lama = r.lama_status;
      matriks[r.hasil] ??= {};
      matriks[r.hasil]![lama] = (matriks[r.hasil]![lama] ?? 0) + 1;
      const v2Ambil = r.hasil === "LOLOS";
      const lamaAmbil = lama === "PROPOSED";
      if (v2Ambil !== lamaAmbil) {
        beda.push({
          tokenId: r.token_id, symbol: r.symbol, chain: r.chain, address: r.address,
          v2: r.hasil, v2Penahan: r.gerbang_penahan, v2Skor: r.skor,
          lama: lama, lamaAlasan: r.lama_alasan, lamaSkor: r.lama_skor, pada: r.pada,
        });
      }
    }
    return { jam, total: rows.length, matriks, beda: beda.slice(0, 100) };
  });

  app.get("/api/v2/kesehatan", async () => ({
    corong6Jam: ringkasanCorong(6),
    corong24Jam: ringkasanCorong(24),
    siklus: kesehatanTerbaru("siklus", 40),
  }));

  app.get("/api/v2/proposals", async () => listRecentProposals(40).map((p) => {
    let dewan: unknown = null;
    try { dewan = JSON.parse(kvGet(`dewan_proposal_${p.id}`) ?? "null"); } catch { dewan = null; }
    return { ...p, token: getTokenById(p.token_id) ?? null, dewan };
  }));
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

  // `varian`: A/B/C uji early (kv varian_posisi_<id>). `riwayat_sejak`: garis nol —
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

  // Periksa satu token lewat pipa v2 sekarang juga (jalur penuh, tanpa mengubah status)
  app.post("/api/v2/periksa/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const h = await jalankanPipa(id, "PENUH", "BAYANGAN");
    if (!h) return { ok: false };
    return { ok: true, jejak: h.jejak, plan: h.plan };
  });

  // KOL Fomo: daftar wallet yang banyak diikuti + pembelian terbaru mereka
  // Buku sinyal (market memory): papan mutu per sumber & sinyal terbaru
  app.get("/api/v2/sinyal/papan", async (req) => {
    const hari = Number((req.query as { hari?: string }).hari ?? 7);
    return papanSinyal(Number.isFinite(hari) && hari > 0 ? hari : 7);
  });
  // Dagang LIVE (GMGN): posisi & order live, PnL hari ini/total — terpisah dari paper
  app.get("/api/v2/live", async () => {
    const { ringkasanLiveUntukApi } = await import("../dagang/eksekutorLive.js");
    return ringkasanLiveUntukApi();
  });
  app.get("/api/v2/sinyal/terbaru", async () =>
    (getDb()
      .prepare("SELECT s.*, t.symbol, t.chain, t.address FROM sinyal s JOIN tokens t ON t.id = s.token_id ORDER BY s.pada DESC LIMIT 150")
      .all() as Array<Record<string, unknown>>),
  );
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

  // Config untuk tampilan — RAHASIA DIBUANG. Dashboard tidak punya login; walau hanya
  // mendengarkan di 127.0.0.1, kunci API tidak boleh ikut terkirim ke browser.
  app.get("/api/v2/config", async () => {
    const c = JSON.parse(JSON.stringify(getConfig())) as Record<string, Record<string, unknown>>;
    const tutup = (bagian: string, kunci: string) => {
      if (c[bagian] && c[bagian]![kunci]) c[bagian]![kunci] = "(disembunyikan)";
    };
    tutup("telegram", "botToken");
    tutup("telegram", "apiHash");
    tutup("telegram", "apiId");
    tutup("telegram", "sesiPengguna");
    tutup("kolFomo", "apiKey");
    tutup("dewanAi", "nvidiaApiKey");
    tutup("narasiSosial", "xApiKey");
    tutup("sumberData", "gmgnApiKey");
    tutup("gmgnTrade", "apiKey");
    tutup("sumberData", "birdeyeApiKey");
    tutup("sumberData", "cryptoPanicApiKey");
    return c;
  });

  // Terbuka di IP server hanya bila ada password; tanpa password kembali ke 127.0.0.1.
  let host = dash.host;
  if (host !== "127.0.0.1" && host !== "localhost" && !dash.kataSandi) {
    logger.warn(`dashboard.host=${host} tanpa dashboard.kataSandi — ditolak, dashboard tetap di 127.0.0.1`);
    host = "127.0.0.1";
  }
  await app.listen({ port, host });
  logger.info(`Dashboard v2: http://${host === "0.0.0.0" ? "<IP server>" : host}:${port}${dash.kataSandi ? " (dengan login)" : ""}`);
}
