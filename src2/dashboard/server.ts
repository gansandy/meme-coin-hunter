import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson } from "../db/database.js";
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
import { listWalletFomo, statistikKeunggulan, statistikVerifikasi, strikePengikut, walletFomoTerpercaya, type BuktiWallet } from "../db/fomoWallet.js";
import { modeSekarang } from "../mesin/penilaian.js";
import { getSummary } from "../dagang/portofolio.js";
import { activateProposal } from "../dagang/posisi.js";
import { jalankanPipa } from "../keputusan/pipa.js";
import { papanSinyal } from "../belajar/sinyal.js";
import { logger } from "../util/logger.js";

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
     FROM fomo_wallet_tx ORDER BY ts DESC LIMIT 60`,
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
  app.get("/api/v2/agen", async () => {
    const rows = getDb().prepare("SELECT key, value FROM kv WHERE key LIKE 'agen_pembaca_%' ORDER BY key DESC LIMIT 100").all() as Array<{ key: string; value: string }>;
    const catatan = rows.map((r) => {
      let nilai: unknown = r.value;
      try { nilai = JSON.parse(r.value); } catch { /* teks polos */ }
      return { kunci: r.key.slice("agen_pembaca_".length), nilai };
    });
    return { siap: catatan.length > 0, jumlah: catatan.length, catatan };
  });

  // Config untuk tampilan — RAHASIA DIBUANG. Walau dashboard di balik login/127.0.0.1,
  // kunci API tidak boleh ikut terkirim ke browser.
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
    tutup("dewanAi", "nvidiaApiKey"); // blok dewanAi dipertahankan untuk modul lain — kuncinya tetap disembunyikan
    tutup("narasiSosial", "xApiKey");
    tutup("sumberData", "gmgnApiKey");
    tutup("gmgnTrade", "apiKey");
    tutup("sumberData", "birdeyeApiKey");
    tutup("sumberData", "cryptoPanicApiKey");
    if (c.fomoWallet) { c.fomoWallet.rpc = "(disembunyikan)"; c.fomoWallet.wss = "(disembunyikan)"; } // URL RPC bisa memuat kunci (Alchemy/Helius)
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
