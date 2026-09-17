// PENGAWAL POSISI MANUAL SEBAGAI PROSES TERPISAH (17 Sep 2026 malam).
//
// Pemilik baru saja entry MANUAL $ARGUS (chain arc) dan minta dikawal malam ini juga — sementara bot produksi
// (systemd memecoinhunter) TIDAK BOLEH di-restart. Job "kawal-manual" sudah terdaftar di src2/index.ts, tetapi baru
// hidup setelah restart berikutnya; sampai saat itu skrip ini menjalankan tick yang SAMA di proses sendiri.
//
// Sifat proses ini:
//   • hanya-baca terhadap rantai: satu pembacaan harga pool per tick 30 dtk + pemindaian transfer tiap 5 mnt;
//   • menulis ke DB hanya untuk posisi paper cermin (varian MANUAL) dan kv status pengawalan;
//   • TIDAK PERNAH mengeksekusi trade — semua keluaran berupa kartu Telegram untuk pemilik;
//   • memakai token bot dari config/config.json (tidak pernah dicetak).
//
// Cara menjalankan & menghentikan ada di docs/riset/cek-argus.md (bagian pengawalan).
import fs from "node:fs";
import { getConfig } from "../config.js";
import { kvGet, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress, upsertToken } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { onNotify, onNotifyArc, onNotifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import {
  daftarPosisi, hargaPoolBlok, kartuArus, kartuStatusAktif, kawalManualTick, KV_POS, opsiBaku, zonaTp, type PosisiKawal,
} from "../belajar/kawalManual.js";

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- pengirim Telegram sendiri (proses ini tidak memuat mesin bot) ----------------------------------------
async function kirim(chatId: number, teks: string): Promise<void> {
  const t = getConfig().telegram;
  if (!chatId || !t.botToken) return;
  try {
    const r = await fetch(`https://api.telegram.org/bot${t.botToken}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: teks, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await r.json()) as { ok: boolean; description?: string };
    if (!j.ok) logger.warn(`kawal-argus: telegram gagal ${j.description ?? r.status}`);
  } catch (err) {
    logger.warn({ err: String(err) }, "kawal-argus: telegram gagal");
  }
}

const keSinyal = (teks: string): Promise<void> => {
  const t = getConfig().telegram;
  return kirim(t.chatIdSinyal ?? t.chatId, teks);
};

function pasangSaluran(): void {
  const t = getConfig().telegram;
  onNotifySinyal((p) => kirim(t.chatIdSinyal ?? t.chatId, p));
  onNotifyArc((p) => kirim(t.chatIdArc ?? t.chatId, p));
  onNotify((p) => kirim(t.chatId, p));
}

// --- posisi paper cermin (varian MANUAL) -----------------------------------------------------------------
async function pastikanCermin(p: PosisiKawal, harga: number): Promise<number | null> {
  const ada = Number(kvGet(KV_POS(p.ca)) ?? 0);
  if (ada) return ada;
  upsertToken({ chain: p.chain, address: p.ca, symbol: p.symbol ?? null, name: p.symbol ?? null, priceUsd: harga, pairAddress: p.pool, source: "kawal-manual" });
  const token = getTokenByAddress(p.chain, p.ca);
  if (!token) return null;
  const o = opsiBaku(p.zonaLo);
  const modal = 40; // SIMULASI — bukan ukuran nyata pemilik (review Astra 17 Sep)
  const slPct = Math.max(1, Math.round(((harga - o.slHarga) / harga) * 1000) / 10);
  const tp = zonaTp(p, o, harga);
  const tp1Pct = Math.max(1, Math.round(((tp.tp1 - harga) / harga) * 1000) / 10);
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "MANUAL", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct, slStrukturalPrice: o.slHarga,
    tps: [{ naikPct: tp1Pct, jualPorsi: o.tp1Porsi }],
    trailingPct: o.trailingPct, expiresAtMs: Date.now() + 7 * 24 * 3_600_000, hargaSaatRencana: harga,
    catatan: [`Cermin SIMULASI posisi MANUAL pemilik. SL kartu $${o.slHarga} (dua bacaan blok berbeda), TP1 $${tp.tp1.toPrecision(4)} (${tp.sumber}) jual ${Math.round(o.tp1Porsi * 100)}%.`],
  };
  const pos = await bukaPosisiUji({ ...token, price_usd: harga }, plan, "MANUAL", undefined, undefined, harga);
  if (!pos) return null;
  kvSet(KV_POS(p.ca), String(pos.id));
  kvSetJson(`manual_posisi_${pos.id}`, { pemilik: true, ca: p.ca, zona: { lo: p.zonaLo, hi: p.zonaHi } });
  // time stop dimatikan (1e9 menit): posisi ini mengikuti pemilik, bukan jam. Trailing baru aktif setelah TP1.
  kvSetJson(`uji_posisi_${pos.id}`, { kode: "MANUAL", timeStopMenit: 1e9, minNaikPct: 0, trailingSetelahTp: 1, lantaiProfitPct: 0 });
  kvSet(`varian_posisi_${pos.id}`, "MANUAL");
  logger.info(`kawal-argus: posisi cermin MANUAL #${pos.id} $${modal} @ ${harga}`);
  return pos.id;
}

process.on("unhandledRejection", (err) => logger.warn({ err: String(err) }, "kawal-argus: promise ditolak (proses tetap jalan)"));
process.on("uncaughtException", (err) => logger.warn({ err: String(err) }, "kawal-argus: pengecualian tertangkap (proses tetap jalan)"));

async function main(): Promise<void> {
  const cfg = getConfig().kawalManual;
  const posisi = daftarPosisi();
  if (!cfg.aktif || posisi.length === 0) { console.log("kawalManual tidak aktif / tidak ada posisi di config — berhenti."); return; }
  pasangSaluran();
  // PID file: cara berhenti yang aman (pgrep -f bisa ikut mencocokkan perintah shell pemanggilnya sendiri)
  try { fs.writeFileSync("kawal-argus.pid", String(process.pid)); } catch { /* tidak wajib */ }
  const mulai = Date.now();

  // 1) posisi cermin dibuka di harga pool saat ini (atau hargaMasuk dari config) + kartu pembuka
  try {
  for (const p of posisi) {
    const hb = await hargaPoolBlok(p);
    if (!hb) { console.log(`harga pool ${p.symbol ?? p.ca} tidak terbaca — cermin ditunda ke tick berikutnya`); continue; }
    const harga = hb.harga;
    const id = await pastikanCermin(p, p.hargaMasuk > 0 ? p.hargaMasuk : harga);
    console.log(`${p.symbol ?? p.ca}: harga ${harga}, cermin #${id ?? "-"}`);
  }
  await kawalManualTick();
  // kartu pembuka: aturan yang sedang berjalan, lalu kartu arus bin pertama
  for (const p of daftarPosisi()) {
    await keSinyal(kartuStatusAktif(p, (await hargaPoolBlok(p))?.harga ?? null));
    const teks = await kartuArus(p, Date.now());
    if (teks) await keSinyal(teks);
  }
  } catch (err) {
    // apa pun yang gagal saat pembukaan TIDAK boleh mematikan pengawal — lingkaran utama tetap jalan
    logger.warn({ err: String(err) }, "kawal-argus: pembukaan gagal sebagian, lanjut ke lingkaran utama");
  }

  let arusTerakhir = Date.now();
  console.log(`kawal-argus jalan (pid ${process.pid}) · ${posisi.length} posisi · tick ${cfg.intervalDetik} dtk`);

  // 2) lingkaran utama — tick pengawalan; kartu arus 30 mnt selama 6 jam pertama, sesudahnya 2 jam
  for (;;) {
    await tidur(cfg.intervalDetik * 1000);
    try {
      await kawalManualTick();
    } catch (err) {
      logger.warn({ err: String(err) }, "kawal-argus: tick gagal");
    }
    const kini = Date.now();
    const jarakArus = (kini - mulai < cfg.arusJamCepat * 3_600_000 ? cfg.arusMenit : cfg.arusMenitLambat) * 60_000;
    if (kini - arusTerakhir >= jarakArus) {
      arusTerakhir = kini;
      for (const p of daftarPosisi()) {
        try {
          const teks = await kartuArus(p, kini);
          if (teks) await keSinyal(teks);
        } catch (err) {
          logger.warn({ err: String(err) }, "kawal-argus: kartu arus gagal");
        }
      }
    }
  }
}

void main();
