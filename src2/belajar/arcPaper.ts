// POSISI PAPER ARC DARI SINYAL ON-CHAIN (Tahap B, 16 Sep 2026).
//
// Sampai kini paper Arc hanya varian F4A (alert copyfomo chain arc lolos saringan F4) → 1 posisi dalam sehari, padahal
// syarat live Arc butuh ≥ 15 posisi paper tutup. Radar (arcRadar.ts) dan pemindai wallet (arcTrader.ts) sudah melihat
// runner & pembelian trader terpantau setiap menit; di sini keduanya dijadikan posisi paper supaya rekam jejaknya terukur:
//   RA = radar RUNNER (harga naik dengan volume nyata, pool muda, belum parabolik)
//   AW = wallet terpantau (trader Robinhood/Solana yang kita kenal) membeli token Arc ≥ ambang
// Exit sama dengan F4A (uji.arcF4a: SL 30, TP1 43 jual 50, sisa trailing 40, time stop 60). Paper saja — live Arc tetap
// menunggu kartu "ARC SIAP LIVE" (arcSiap.ts) yang kini menghitung F4A + RA + AW.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenByAddress, listOpenPositions, upsertToken } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notifyArc } from "../events.js";
import { logger } from "../util/logger.js";
import { barisPeluncur, nilaiPeluncurPool, tolakPeluncurHitam } from "./arcPeluncur.js";

export interface SinyalPaperArc {
  kode: "RA" | "AW";
  address: string;
  symbol: string | null;
  nama: string | null;
  harga: number | null;      // harga USD dari radar (sqrtPrice pool utama)
  mc: number | null;
  poolUtama: string | null;  // poolId V4 / alamat pool V3 → pair_address (pantau cepat on-chain)
  umurJam: number | null;
  vol60: number;
  alasan: string;            // teks untuk kartu
}

/** Fee LP pool Arc dalam persen per swap (arc_pool.fee_ppm), null bila belum terbaca. */
export function feePoolPct(poolId: string | null | undefined): number | null {
  if (!poolId) return null;
  try {
    const r = getDb().prepare("SELECT fee_ppm FROM arc_pool WHERE id = ?").get(poolId.toLowerCase()) as { fee_ppm: number | null } | undefined;
    return r && r.fee_ppm !== null ? r.fee_ppm / 10_000 : null;
  } catch { return null; }
}

const usdTeks = (n: number | null | undefined) => (n === null || n === undefined ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}jt` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);

/** Buka posisi paper Arc bila belum ada untuk token & kode ini dan jatah varian belum penuh. */
export async function bukaPaperArc(s: SinyalPaperArc): Promise<number | null> {
  const u = getConfig().uji;
  const ax = u.arcF4a;
  if (!u.aktif || !getConfig().arcPaper.aktif) return null;
  if (!s.harga || s.harga <= 0) return null;
  const kunci = `uji_${s.kode}_${s.address.toLowerCase()}`;
  if (kvGet(kunci) !== null) return null;
  // GERBANG PELUNCUR (post-mortem NALA 17 Sep 2026): posisi paper RA/AW tidak dibuka untuk pool dari launchpad yang
  // riwayatnya rug. RA #4600 (NALA) ditutup +$1,40 hanya karena TP1 kebetulan kena sebelum likuiditas ditarik.
  const hitam = tolakPeluncurHitam(s.poolUtama ?? s.address);
  if (hitam) { logger.info(`arc-paper: ${s.kode} $${s.symbol ?? "?"} DITOLAK GERBANG PELUNCUR — ${hitam.alasan}`); return null; }
  const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === s.kode).length;
  if (buka >= getConfig().arcPaper.maksPosisiPerVarian) { logger.info(`arc-paper: ${s.kode} penuh (${buka}), $${s.symbol ?? "?"} dilewati`); return null; }
  // FEE POOL (17 Sep 2026, arahan user "test termasuk fee-nya"): pool Arc bisa memungut 5–92 % per swap. Di atas ambang,
  // kenaikan +43 % TP1 pun tidak menutup biaya pulang-pergi → tidak dibuka.
  const fee = feePoolPct(s.poolUtama);
  if (fee !== null && fee > getConfig().arcPaper.feeMaksPct) { logger.info(`arc-paper: ${s.kode} $${s.symbol ?? "?"} dilewati, fee pool ${fee.toFixed(2)}% > ${getConfig().arcPaper.feeMaksPct}%`); return null; }
  if (fee === null && getConfig().arcPaper.wajibFeeDiketahui) { logger.info(`arc-paper: ${s.kode} $${s.symbol ?? "?"} dilewati, fee pool belum diketahui`); return null; }
  // Pastikan token ada di tabel tokens dengan harga radar (bukan Gecko yang sering 429) supaya pemantau posisi punya harga
  upsertToken({ chain: "arc", address: s.address, symbol: s.symbol, name: s.nama, priceUsd: s.harga, mcapUsd: s.mc, pairAddress: s.poolUtama, vol24hUsd: s.vol60, source: `arc-${s.kode.toLowerCase()}` });
  const token = getTokenByAddress("arc", s.address);
  if (!token) return null;
  kvSet(kunci, String(Date.now()));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${s.kode}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: ax.slPct, slStrukturalPrice: null,
    tps: [{ naikPct: ax.tp1Pct, jualPorsi: ax.tp1Porsi }],
    trailingPct: ax.trailingPct, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: s.harga,
    catatan: [`Varian ${s.kode} (Arc, paper): ${s.alasan}. SL −${ax.slPct}%, TP1 +${ax.tp1Pct}% jual ${Math.round(ax.tp1Porsi * 100)}%, sisa trailing ${ax.trailingPct}%; time stop ${ax.timeStopMenit} mnt.`],
  };
  // hargaTetap = harga radar: posisi dibuka di harga pool on-chain saat sinyal, tanpa panggilan Gecko
  const pos = await bukaPosisiUji({ ...token, price_usd: s.harga }, plan, s.kode, undefined, undefined, s.harga);
  if (!pos) return null;
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: s.kode, timeStopMenit: ax.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: 0 }));
  notifyArc(
    `🧪 ${s.kode === "RA" ? "PAPER RADAR" : "PAPER WALLET"} $${s.symbol ?? "?"}: posisi paper #${pos.id} $${modal} di harga ${s.harga.toPrecision(4)}\n` +
      `${s.alasan}\nMC ${usdTeks(s.mc)} · vol 1 jam ${usdTeks(s.vol60)} · umur ${s.umurJam === null ? "?" : s.umurJam < 1 ? Math.round(s.umurJam * 60) + " mnt" : s.umurJam.toFixed(1) + " jam"}\n` +
      `${barisPeluncur(nilaiPeluncurPool(s.poolUtama ?? s.address))}\n` +
      `Exit: SL −${ax.slPct}%, TP1 +${ax.tp1Pct}% jual ${Math.round(ax.tp1Porsi * 100)}%, sisa trailing ${ax.trailingPct}%, time stop ${ax.timeStopMenit} mnt. Paper saja.\n` +
      `CA:\n\`${s.address}\``,
  );
  logger.info(`arc-paper: ${s.kode} $${s.symbol ?? "?"} posisi #${pos.id} $${modal} @ ${s.harga}`);
  return pos.id;
}
