import { getConfig } from "../config.js";
import { fetchSecurityOpen } from "../collectors/gmgnOpen.js";
import type { SecurityReport } from "../collectors/types.js";
import {
  closePosition,
  getOrder,
  getPosition,
  getProposal,
  getTokenById,
  insertOrder,
  insertPosition,
  listOpenPositions,
  listPendingOrders,
  setOrderStatus,
  updatePositionHighestPrice,
  updatePositionSl,
  updatePositionTp,
  upsertToken,
  setTokenPrice,
  type PositionRow,
  type ProposalRow,
} from "../db/repos.js";
import type { TradePlan, PlanTp } from "./strategi.js";
import { executeBuy, executeSell } from "./eksekutor.js";
import { onPositionClosed, currentStakeUsd } from "./sizing.js";
import { rekeningTutup } from "./rekeningPaper.js";
import { creditEarlyHoldersForToken } from "../belajar/walletrep.js";
import { lockToVault } from "./portofolio.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { fetchTopTraders } from "../collectors/gmgnOpen.js";
import { listWalletWatch, getPuncakLikuiditasTahanGlitch } from "../db/repos.js";
import { fetchKlineOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { screenerFor } from "../config.js";
import { catatSinyal } from "../belajar/sinyal.js";
import { deteksiDistribusi } from "../keputusan/gerbang/aliran.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { isPaused } from "../mesin/penilaian.js";
import { hargaIndependen, hargaPoolOnChain, hargaRagu, lastLook, selesaikanHargaRagu, selesaikanSemuaRagu } from "./penjagaHarga.js";
import type { Candle, Chain } from "../collectors/types.js";
import { notify, notifyChain, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";
import { bacaRunnerKini, nilaiRunnerPosisi } from "../runner/skor.js";
import { putuskanExitF4R, type RunnerUntukExit } from "../runner/exitF4R.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// Manajer posisi: aktivasi proposal → posisi + order; loop pemantauan harga →
// fill limit/SL/TP dari harga live + backfill candle 1 menit; deteksi rug jujur.

export function activateProposal(proposal: ProposalRow): PositionRow | null {
  const plan = JSON.parse(proposal.plan_json) as TradePlan;
  const token = getTokenById(proposal.token_id);
  if (!token) return null;
  const cfg = getConfig();
  const open = listOpenPositions();
  if (open.some((p) => p.token_id === token.id)) return null; // sudah ada posisi token ini
  if (open.length + 1 > cfg.strategi.maxPosisiTerbuka) {
    notify(`⚠️ Proposal ${token.symbol ?? token.address} tidak diaktifkan: posisi terbuka sudah ${open.length}/${cfg.strategi.maxPosisiTerbuka}.`);
    return null;
  }
  // Cabang uji G (sinyal GMGN), H (HOOD), dan A/B/C (lajur early) DIBUANG 4 Sep 2026 (arahan user:
  // "tidak efektif"; datanya diarsipkan di data/arsip). Proposal dibuka apa adanya.
  return bukaPosisi(proposal, plan, token, null);
}

// ============================================================================
// FIDELITAS PAPER (17 Sep 2026, docs/riset/rekon-paper.md). Rekonsiliasi 1.934 posisi tertutup:
// paper +$6.977 vs konservatif −$3.709 — selisih $10.686. Tiga penyumbang terbesar ditutup di sini:
//   (a) +$4.406 (41 %) harga masuk BASI → hargaSegarUntukMasuk() dipanggil sebelum membuka; harga masuk
//       = max(harga segar, harga DB). Slippage TIDAK ditambahkan di sini — eksekutor paper (executeBuy)
//       sudah mengalikan (1 + slippageDasarPct + price impact), jadi tidak digandakan.
//   (b) +$1.953 (18 %) TP terisi di level → fillTpPaper(): hanya bila ada bacaan yang BENAR-BENAR ≥ level,
//       dan isi tidak pernah lebih baik dari level (dulu max(level × 0,98, tik) bisa mengisi di puncak tik,
//       atau mengisi walau harga sudah jatuh di bawah level).
//   (c) +$762 (7 %) SL/trailing → fillSlPaper(): min(level, bacaan TERBURUK sejak pengisian terakhir),
//       sehingga penembusan dalam di antara dua tik terbaca seperti pada riset.
// Semua ini hanya mengubah ANGKA PAPER: cermin live (eksekutorLive.cerminJualPaper) menjual di pasar dan
// tidak memakai harga fill paper; pemicu (naikKonfirmasi/turunKonfirmasi/last look) tidak diperlonggar
// maupun diperketat, jadi waktu eksekusi live tidak berubah.
// ============================================================================

/** Sumber harga segar untuk harga masuk paper. GMGN sengaja TIDAK dipakai di sini (jatah kuota). */
export interface DepsHargaSegar {
  pool: (chain: string, pair: string, token: string) => Promise<number | null>;
  dex: (chain: Chain, addrs: string[], ttlMs: number) => Promise<Array<{ priceUsd?: number }>>;
}
export interface HargaSegar { harga: number | null; sumber: string; jedaMs: number }

/**
 * Harga SEGAR sesaat sebelum membuka posisi paper (pola last look): pool on-chain untuk EVM & Arc,
 * DexScreener TANPA cache untuk Solana (dan EVM yang poolnya tidak terbaca). Anggaran waktu total
 * `batasMs` (bawaan 4 dtk); habis / tidak ada sumber → { harga: null } dan pemanggil membuka dengan
 * harga DB sambil menandai `tanpaSegar`. Bacaan yang menyimpang > 3× dari harga DB dibuang (pool tipis /
 * pair salah) — penjaga yang sama dengan pantau cepat.
 */
export async function hargaSegarUntukMasuk(
  token: { chain: string; address: string; pair_address: string | null; price_usd: number | null },
  deps?: Partial<DepsHargaSegar>,
  batasMs = 4000,
): Promise<HargaSegar> {
  const t0 = Date.now();
  const sisaMs = () => batasMs - (Date.now() - t0);
  const batas = async <T>(p: Promise<T>): Promise<T | null> => {
    const ms = sisaMs();
    if (ms <= 250) return null;
    return Promise.race([
      p.catch(() => null),
      new Promise<null>((r) => {
        const t = setTimeout(() => r(null), ms);
        (t as unknown as { unref?: () => void }).unref?.();
      }),
    ]);
  };
  const db = token.price_usd ?? 0;
  const waras = (h: number | null | undefined): number | null =>
    typeof h === "number" && Number.isFinite(h) && h > 0 && (db <= 0 || (h / db <= 3 && db / h <= 3)) ? h : null;
  const pool = deps?.pool ?? hargaPoolOnChain;
  const dex = deps?.dex ?? fetchPairsForTokens;
  if (/^0x/i.test(token.address) && token.pair_address) {
    const h = waras(await batas(pool(token.chain, token.pair_address, token.address)));
    if (h !== null) return { harga: h, sumber: "pool on-chain", jedaMs: Date.now() - t0 };
  }
  const pairs = await batas(dex(token.chain as Chain, [token.address], 0));
  const h = waras(pairs?.[0]?.priceUsd);
  if (h !== null) return { harga: h, sumber: "dexscreener segar", jedaMs: Date.now() - t0 };
  return { harga: null, sumber: "tanpa-segar", jedaMs: Date.now() - t0 };
}

/** Harga masuk paper = yang LEBIH MAHAL antara bacaan segar dan harga DB (paper tak boleh beli di harga basi yang murah). */
export function hargaMasukPaper(hargaDb: number, segar: number | null): number {
  return segar !== null && segar > hargaDb ? segar : hargaDb;
}

/**
 * Fill TP paper. `pantauTertinggi` = bacaan tertinggi yang mengonfirmasi (tik/close candle), `pantauKini` =
 * bacaan terburuk saat eksekusi. null = tidak ada bacaan yang benar-benar ≥ level → JANGAN isi (menebak).
 * Hasil tidak pernah lebih baik dari level; slippage jual ditambahkan eksekutor paper.
 */
export function fillTpPaper(level: number, pantauTertinggi: number, pantauKini: number): number | null {
  if (!(level > 0) || !(pantauTertinggi >= level)) return null;
  return pantauKini > 0 ? Math.min(level, pantauKini) : level;
}

/** Fill SL/trailing paper: level, atau bacaan TERBURUK sejak pengisian terakhir bila menembus lebih dalam. */
export function fillSlPaper(level: number, pantauTerburuk: number): number {
  return pantauTerburuk > 0 ? Math.min(level, pantauTerburuk) : level;
}

// Uji varian langsung (dagang/ujiVarian.ts dkk): posisi paper tanpa proposal, bertanda kode.
// HARGA WAJIB SEGAR: bug 4 Sep 03:15 — 15 posisi uji (terutama F) terisi pada harga baris
// token yang basi berjam-jam (BAWSAQ masuk 400× di bawah harga nyata, BEAVER 27×) → PnL
// semu $1.449. Sekarang harga ditarik ulang dari DexScreener saat membuka; tanpa harga
// ≤3 menit, posisi TIDAK dibuka.
export async function bukaPosisiUji(token: NonNullable<ReturnType<typeof getTokenById>>, plan: TradePlan, kode: string, hargaMasukMin?: number, hargaTrader?: number, hargaTetap?: number): Promise<PositionRow | null> {
  // POSISI KEMBAR (F4R, 10 Sep 2026): harga masuk DIPAKSA sama dengan posisi F4 yang baru saja terbuka detik
  // sebelumnya — penyegaran harga, penjaga lonjakan, pajak, dan last look sudah dilalui F4 untuk token & momen yang
  // sama, jadi tidak diulang (tanpa panggilan jaringan). Cabang ini hanya dipakai bila hargaTetap diisi.
  if (hargaTetap !== undefined && hargaTetap > 0) {
    const rencana: TradePlan = { ...plan, hargaSaatRencana: hargaTetap };
    const posBaru = bukaPosisi(null, rencana, { ...token, price_usd: hargaTetap }, kode);
    if (posBaru) {
      kvSetJson(`harga_sinyal_${posBaru.id}`, { sinyal: hargaTetap, dex: token.price_usd ?? hargaTetap, trader: hargaTrader ?? null, masuk: hargaTetap, sumber: "kembar" });
      // Jejak fidelitas: harga sudah disegarkan posisi induk (F4/Arc) detik sebelumnya — bukan `tanpaSegar`.
      kvSetJson(`paper_masuk_${posBaru.id}`, { hargaDb: token.price_usd ?? hargaTetap, hargaSegar: hargaTetap, sumber: "kembar", jedaMs: 0, tanpaSegar: false, masuk: hargaTetap });
    }
    return posBaru;
  }
  let segar = token;
  if (Date.now() - (token.last_updated_at ?? 0) > 60_000) {
    try {
      const fresh = await fetchPairsForTokens(token.chain as Chain, [token.address]);
      if (fresh[0]) segar = upsertToken({ ...fresh[0], source: undefined });
    } catch (err) {
      logger.warn({ err: String(err) }, `bukaPosisiUji ${kode} $${token.symbol ?? "?"}: gagal menyegarkan harga`);
    }
  }
  // DexScreener tidak mengenal pair-nya (W3 $UPTOOMUCH 4 Sep 14:20: dibuka dengan harga 14:19 lalu
  // beku 95 menit) → coba close candle 1 menit GMGN; tanpa sumber harga hidup, JANGAN buka.
  if (Date.now() - (segar.last_updated_at ?? 0) > 60_000) {
    try {
      const candles = await fetchKlineOpen(token.chain as Chain, token.address, "1m", 3, 0);
      const terakhir = candles[candles.length - 1];
      if (terakhir && terakhir.close > 0 && Date.now() - terakhir.ts * 1000 < 3 * 60_000) {
        setTokenPrice(token.id, terakhir.close, Math.min(Date.now(), terakhir.ts * 1000 + 60_000));
        segar = getTokenById(token.id) ?? segar;
        logger.info(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: harga dari candle GMGN (DexScreener tidak punya pair)`);
      }
    } catch (err) {
      logger.debug({ err: String(err) }, "harga cadangan GMGN gagal");
    }
  }
  // PENJAGA HARGA: bila harga DexScreener token ini sedang ditahan (melonjak > 3×, belum dikonfirmasi),
  // selesaikan dulu lewat candle GMGN; masih ragu → jangan buka (harga lama bukan harga nyata)
  if (hargaRagu(token.id)) {
    const h = await selesaikanHargaRagu(token.id);
    if (h === "ditolak" || h === "tunda") {
      // Ragu hanya menyangkut umpan DexScreener; bila pool on-chain menjawab, masuk di harga pool ($FSD 6 Sep)
      const src = await hargaIndependen(token);
      if (src && src.nama === "pool on-chain" && src.harga > 0) {
        logger.info(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: DexScreener diragukan (${h}), masuk pakai pool on-chain ${src.harga.toPrecision(4)}`);
        segar = { ...(getTokenById(token.id) ?? segar), price_usd: src.harga, last_updated_at: Date.now() };
      } else {
        logger.warn(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: harga diragukan (${h}) dan pool tidak menjawab — tidak dibuka`);
        notify(`⚪ ${kode} lewat $${token.symbol ?? "?"}: harga sedang diragukan (DexScreener melonjak > 3×, ${h === "ditolak" ? "ditolak sumber independen" : "belum bisa dikonfirmasi"}) — posisi tidak dibuka.`);
        kvDel(`uji_${kode}_${token.id}`);
        return null;
      }
    } else segar = getTokenById(token.id) ?? segar;
  }
  if (!segar.price_usd || segar.price_usd <= 0 || Date.now() - (segar.last_updated_at ?? 0) > 3 * 60_000) {
    logger.warn(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: harga tidak segar (${Math.round((Date.now() - (segar.last_updated_at ?? 0)) / 60_000)} mnt) — posisi tidak dibuka`);
    notify(`⚪ ${kode} lewat $${token.symbol ?? "?"}: tidak ada sumber harga hidup (DexScreener tidak punya pair, candle GMGN kosong) — posisi tidak dibuka.`);
    return null;
  }
  // PAJAK & HONEYPOT (user 7 Sep 2026, $HEYI pajak beli/jual 92% lolos FW karena data keamanan kosong): cek data
  // keamanan; bila kosong, ambil dari GMGN sekarang. Pajak > uji.pajakMaksPct atau honeypot → tidak dibuka.
  {
    let sec: Partial<SecurityReport> | null = null;
    try { sec = segar.security_json ? (JSON.parse(segar.security_json) as Partial<SecurityReport>) : null; } catch { sec = null; }
    if (!sec || (sec.buyTaxPct === null && sec.sellTaxPct === null)) { try { sec = await fetchSecurityOpen(segar.chain as never, segar.address); } catch { sec = null; } }
    const pajak = Math.max(sec?.buyTaxPct ?? 0, sec?.sellTaxPct ?? 0);
    const maks = getConfig().uji.pajakMaksPct;
    if (sec && (sec.isHoneypot === true || pajak > maks)) {
      kvDel(`uji_${kode}_${token.id}`);
      if (kvGet(`pajak_tolak_${token.id}`) === null) { kvSet(`pajak_tolak_${token.id}`, String(Date.now())); notify(`⚪ ${kode} lewat ${token.symbol ?? "?"}: ${sec.isHoneypot === true ? "honeypot" : `pajak beli ${sec.buyTaxPct ?? "?"}% / jual ${sec.sellTaxPct ?? "?"}% > ${maks}%`} — posisi tidak dibuka.`); }
      return null;
    }
  }
  // LAST LOOK HARGA MASUK (tinjauan silang 5 Sep 20:40): baris token baru / harga yang diterima sendiri
  // tidak pernah lewat penjaga lonjakan — sebelum mengisi (dan pemandu live membeli sungguhan), harga
  // masuk wajib dibenarkan sumber independen. Ditolak → kunci uji token ini dilepas agar tick berikutnya
  // boleh mencoba lagi dengan harga yang sudah dikoreksi.
  const hargaSinyal = segar.price_usd; // harga DexScreener saat sinyal (dipakai anti-kejar live)
  // TERLAMBAT (7 Sep 2026): F4/F4S/F5 paper ikut aturan live — harga saat sinyal ≥ 2,5× harga beli trader → tidak dibuka
  if (hargaTrader && hargaTrader > 0 && /^F4|^F5/.test(kode) && hargaSinyal >= hargaTrader * getConfig().gmgnTrade.maksKelipatanDariTrader) {
    kvDel(`uji_${kode}_${token.id}`);
    notify(`⚪ ${kode} lewat ${token.symbol ?? "?"}: harga sudah ${(hargaSinyal / hargaTrader).toFixed(1)}× harga beli trader — terlambat, posisi tidak dibuka.`);
    return null;
  }
  const llMasuk = await lastLook(segar, segar.price_usd, `MASUK ${kode}`, undefined, false);
  if (llMasuk.nyata && llMasuk.nama === "pool on-chain") {
    // HARGA MASUK = HARGA POOL SAAT INI (6 Sep 2026 00:30, $Ponsan: DexScreener 0,000424 vs pool 0,000829 —
    // live terisi di 0,000829, paper mencatat 0,000424 lalu "menang" +$15 sementara live rugi 37%).
    // Pool on-chain = kebenaran; DexScreener tertinggal saat token sedang terbang. Berlaku semua varian
    // agar paper jujur dan level TP/SL sama dengan kenyataan.
    if (Math.abs(Math.log(llMasuk.nyata / segar.price_usd)) > Math.log(1.1)) {
      logger.info(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: harga masuk pakai pool on-chain ${llMasuk.nyata.toPrecision(4)} (DexScreener ${segar.price_usd.toPrecision(4)}, ${((llMasuk.nyata / segar.price_usd - 1) * 100).toFixed(0)}%)`);
    }
    segar = { ...segar, price_usd: llMasuk.nyata };
  } else if (!llMasuk.ok) {
    kvDel(`uji_${kode}_${token.id}`);
    notify(`⚪ ${kode} lewat $${token.symbol ?? "?"}: harga DexScreener ${segar.price_usd.toPrecision(3)} bertentangan dengan ${llMasuk.nama} ${llMasuk.nyata?.toPrecision(3)} — posisi tidak dibuka.`);
    return null;
  }
  // HARGA MASUK SEGAR (17 Sep 2026, rekon-paper.md sebab (a) = +$4.406 / 41 % dari selisih $10.686):
  // baris token bisa basi puluhan detik, dan entri jujur (snapshot +45 dtk) median 1,085× lebih mahal —
  // 57 % posisi ≥ 5 %, 37 % ≥ 20 %. Sebelum membuka, ambil harga SEGAR (pool on-chain untuk EVM/Arc,
  // DexScreener tanpa cache untuk Solana; GMGN tidak dipakai — jatah kuota) dan pakai yang LEBIH MAHAL.
  // Last look di atas sudah membaca pool untuk EVM → bacaan itu dipakai ulang supaya tidak ada eth_call ganda.
  // Tanpa harga segar dalam 4 dtk: posisi tetap dibuka dengan harga DB, tetapi ditandai `tanpaSegar`.
  const hargaDb: number = segar.price_usd ?? 0;
  if (hargaDb <= 0) return null;
  const hSegar: HargaSegar = llMasuk.nyata && llMasuk.nama === "pool on-chain"
    ? { harga: llMasuk.nyata, sumber: "pool on-chain (last look)", jedaMs: 0 }
    : await hargaSegarUntukMasuk(segar);
  if (hSegar.harga === null) {
    logger.warn(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: tanpa harga segar dalam ${hSegar.jedaMs} ms — dibuka dengan harga DB ${hargaDb.toPrecision(4)} (ditandai tanpaSegar)`);
  } else if (hSegar.harga > hargaDb * 1.05) {
    logger.info(`bukaPosisiUji ${kode} $${token.symbol ?? "?"}: harga masuk disegarkan ${hargaDb.toPrecision(4)} → ${hSegar.harga.toPrecision(4)} (+${((hSegar.harga / hargaDb - 1) * 100).toFixed(0)} %, ${hSegar.sumber}, ${hSegar.jedaMs} ms)`);
  }
  // FW: harga pool sesudah beli trader lebih tinggi dari harga DexScreener yang mungkin masih
  // sebelum beli itu — isi paper memakai yang lebih tinggi (salinan objek; baris token tidak diubah)
  const hargaDasar: number = hargaMasukPaper(hargaDb, hSegar.harga);
  if (hargaDasar <= 0) return null;
  const hargaIsi = hargaMasukMin && hargaMasukMin > hargaDasar ? hargaMasukMin : hargaDasar;
  const rencana: TradePlan = { ...plan, hargaSaatRencana: hargaIsi };
  const posBaru = bukaPosisi(null, rencana, { ...segar, price_usd: hargaIsi }, kode);
  // ACUAN ANTI-KEJAR (6 Sep 2026, $WARCAT/$DUST): DexScreener saat sinyal sering masih harga SEBELUM beli
  // trader (tertinggal 30–80%), sehingga live "terbang +78%" padahal hanya +24% dari harga beli trader
  // (copyfomo). Acuan = yang lebih tinggi antara DexScreener dan harga beli trader (bila masuk akal,
  // 0,2–5× DexScreener); tidak pernah lebih ketat dari sebelumnya.
  const traderOk = hargaTrader !== undefined && hargaTrader > 0 && hargaTrader >= hargaSinyal / 5 && hargaTrader <= hargaSinyal * 5 ? hargaTrader : null;
  if (posBaru) {
    kvSetJson(`harga_sinyal_${posBaru.id}`, { sinyal: Math.max(hargaSinyal, traderOk ?? 0), dex: hargaSinyal, trader: traderOk, masuk: hargaIsi, sumber: llMasuk.nama ?? "DexScreener" });
    // Jejak fidelitas harga masuk (dibaca rekonPaper/diagnosa): apa yang tersimpan vs apa yang dibaca segar.
    kvSetJson(`paper_masuk_${posBaru.id}`, { hargaDb, hargaSegar: hSegar.harga, sumber: hSegar.sumber, jedaMs: hSegar.jedaMs, tanpaSegar: hSegar.harga === null, masuk: hargaIsi });
  }
  return posBaru;
}

function bukaPosisi(
  proposal: ProposalRow | null,
  plan: TradePlan,
  token: NonNullable<ReturnType<typeof getTokenById>>,
  varian: string | null,
): PositionRow | null {
  // MODE HANYA DATA (23 Sep 2026): satu-satunya titik penulisan posisi paper (dan pemicu cermin live) — tolak semua varian di luar izin.
  const hd = getConfig().hanyaData;
  if (hd.aktif && !(varian && hd.varianIzin.includes(varian))) { logger.debug(`MODE HANYA DATA: posisi ${varian ?? "proposal"} ${token.symbol ?? "?"} tidak dibuka`); return null; }
  const pos = insertPosition({
    tokenId: token.id,
    proposalId: proposal?.id ?? null,
    capitalUsd: plan.capitalUsd,
    slPct: plan.slPct,
    tpJson: JSON.stringify(plan.tps.map((tp) => ({ ...tp, done: false }))),
    trailingPct: plan.trailingPct,
    progressionStep: 0,
  });
  if (varian) kvSet(`varian_posisi_${pos.id}`, varian);
  // Buku sinyal: setiap posisi (proposal maupun uji) = fase "dieksekusi"
  catatSinyal({ tokenId: token.id, sumber: varian ? `uji:${varian}` : "posisi", kekuatan: plan.capitalUsd, detail: plan.catatan[plan.catatan.length - 1] ?? "", faseKe: "dieksekusi" });

  for (const rung of plan.rungs) {
    if (rung.tipe === "market") {
      const price = token.price_usd ?? plan.hargaSaatRencana;
      const order = insertOrder({
        positionId: pos.id,
        kind: "MARKET",
        rungLabel: rung.label,
        side: "BUY",
        targetPrice: null,
        usdAmount: rung.usdAmount,
        sellFraction: null,
        expiresAt: null,
      });
      const fill = executeBuy(getPosition(pos.id)!, order, price, rung.usdAmount, rung.label);
      setOrderStatus(order.id, fill ? "FILLED" : "CANCELLED");
      // Beli market: TP/SL hanya boleh dipicu candle SETELAH momen ini (lihat processPosition)
      if (fill) catatIsi(pos.id);
    } else {
      insertOrder({
        positionId: pos.id,
        kind: "LIMIT_SUPPORT",
        rungLabel: rung.label,
        side: "BUY",
        targetPrice: rung.targetPrice,
        usdAmount: rung.usdAmount,
        sellFraction: null,
        expiresAt: plan.expiresAtMs,
      });
    }
  }

  // Terapkan SL struktural bila lebih ketat masuk akal (pakai yang LEBIH TINGGI antara SL% dan struktural agar keluar lebih cepat saat jebol)
  const withFills = getPosition(pos.id)!;
  if (plan.slStrukturalPrice !== null && withFills.avg_entry_price) {
    const slPctPrice = withFills.avg_entry_price * (1 - plan.slPct / 100);
    updatePositionSl(pos.id, Math.max(plan.slStrukturalPrice, slPctPrice));
  }

  logger.info(`Posisi #${pos.id} dibuka untuk ${token.symbol ?? token.address} (modal $${plan.capitalUsd})${varian ? ` varian ${varian}` : ""}`);

  // KARTU SINYAL ke chat kedua (user 4 Sep 2026 23:40: ambil posisi manual dulu) untuk varian terpilih
  if (varian && getConfig().telegram.varianSinyal.includes(varian)) {
    const terisi = getPosition(pos.id)!;
    const hargaMasuk = terisi.avg_entry_price ?? token.price_usd ?? plan.hargaSaatRencana;
    const umur = token.pair_created_at ? Math.round((Date.now() - token.pair_created_at) / 60_000) : null;
    const gmgnPath = ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[token.chain] ?? token.chain;
    notifySinyal(
      `🎯 SINYAL ${varian} — $${token.symbol ?? "?"} (${token.chain.toUpperCase()})\n` +
        `CHAIN: ${token.chain.toUpperCase()}\nCA: ${token.address}\n` +
        `Harga: ${hargaMasuk.toPrecision(4)} | MCAP $${Math.round(token.mcap_usd ?? 0).toLocaleString("en")} | Liq $${Math.round(token.liquidity_usd ?? 0).toLocaleString("en")}` +
        (umur !== null ? ` | umur ${umur < 120 ? umur + " mnt" : (umur / 60).toFixed(1) + " jam"}` : "") +
        (token.holder_count ? ` | holder ${token.holder_count}` : "") +
        `\nRencana: TP ${plan.tps.map((tp) => `+${tp.naikPct}% jual ${Math.round(tp.jualPorsi * 100)}%`).join(", ")}; SL -${plan.slPct}%` +
        (plan.trailingPct ? `; sisa trailing ${plan.trailingPct}%` : "") +
        `\nAlasan: ${(plan.catatan[plan.catatan.length - 1] ?? "").slice(0, 260)}` +
        `\nhttps://gmgn.ai/${gmgnPath}/token/${REF_GMGN}_${token.address}\n#${pos.id}`,
    );
  }

  // Catat wallet pantauan yang sedang pegang token ini + jumlah barangnya —
  // dipakai penjaga posisi: kalau mereka buang, kita harus tahu SEBELUM terlambat.
  void (async () => {
    try {
      const watch = listWalletWatch().filter((w) => w.chain === token.chain);
      if (watch.length === 0) return;
      const tt = await fetchTopTraders(token.chain as Chain, token.address);
      if (!tt.dataAda) return;
      const dipegang = tt.traders
        .filter((t) => watch.some((w) => w.address === t.address) && t.masihHold)
        .map((t) => ({ address: t.address, usd: t.usdValue ?? 0 }));
      if (dipegang.length > 0) {
        kvSetJson(`poswatch_${pos.id}`, dipegang);
        logger.info(`Posisi #${pos.id}: ${dipegang.length} wallet pantauan ikut pegang — dijaga.`);
      }
    } catch {}
  })();

  return getPosition(pos.id)!;
}

// Penjaga: cek apakah wallet pantauan yang ikut pegang sudah mulai buang barang.
async function checkWalletExit(positionId: number): Promise<void> {
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN" || pos.tokens_qty <= 0) return;
  const dipegang = kvGetJson<Array<{ address: string; usd: number }>>(`poswatch_${positionId}`, []);
  if (dipegang.length === 0) return;
  if (kvGet(`poswatch_alerted_${positionId}`) !== null) return;

  const token = getTokenById(pos.token_id);
  if (!token) return;
  const tt = await fetchTopTraders(token.chain as Chain, token.address);
  if (!tt.dataAda) return;

  const byAddr = new Map(tt.traders.map((t) => [t.address, t]));
  const sudahJual = dipegang.filter((d) => {
    const now = byAddr.get(d.address);
    if (!now) return true; // hilang dari daftar = sudah keluar
    return !now.masihHold || (now.usdValue ?? 0) < d.usd * 0.5; // buang >50%
  });

  if (sudahJual.length === 0) return;
  kvSet(`poswatch_alerted_${positionId}`, "1");
  const cfg = getConfig();
  const nama = token.symbol ?? "?";
  if (cfg.walletPantau.autoJualIkutWallet) {
    executeSell(pos, null, token.price_usd ?? 0, 1, "IKUT_WALLET");
    cancelPendingForPosition(positionId);
    finishPosition(positionId, "CLOSED", "Wallet pantauan jual — ikut keluar");
    notify(`🚨 $${nama}: ${sudahJual.length} wallet pantauan BUANG barang → posisi DIJUAL otomatis (jangan keduluan dia).`);
  } else {
    notify(
      `🚨 $${nama}: ${sudahJual.length} wallet pantauan mulai BUANG barangnya!\n` +
        `Pertimbangkan jual sekarang — jangan sampai keduluan. (Auto-jual bisa diaktifkan: walletPantau.autoJualIkutWallet)`,
    );
  }
}

// ---- Loop pemantauan (dipanggil scheduler tiap ~45 detik) ----
// PENJAGA OVERLAP (PM-01b, 19 Sep 2026): watchdog scheduler (scheduler.ts) melepas `running` job "posisi"
// pada timeout lalu meng-abort tick lama — tapi tick lama tetap hidup di latar bila await-nya belum settle,
// sehingga tick BARU bisa mulai sementara tick LAMA masih menulis DB untuk posisi yang sama. `posisi` sudah
// dilepas watchdog 3× di produksi. Sama seperti `pantauCepatJalan` di bawah: flag modul mencegah DUA
// monitorTick berjalan bersamaan. Ini TIDAK mencegah tabrakan dengan job "pantau-cepat" (proses posisi yang
// sama lewat processPosition) — itu dijaga di lapisan bawah, lihat finishPosition().
let monitorTickJalan = false;
let monitorTickMulai = 0;
// Katup pengaman (tinjauan Fable 19 Sep): tick yang TIDAK PERNAH settle tidak boleh mematikan pemantauan SL/TP
// selamanya. Setelah 5 menit flag dianggap basi dan tick baru diizinkan; penutupan ganda tetap dicegah finishPosition().
const MONITOR_TICK_BASI_MS = 5 * 60_000;
/**
 * UJI SAJA (PM-01b, 19 Sep 2026): bila diisi, `monitorTickInti` menunggu promise ini SEBELUM menyentuh DB/
 * jaringan — dipakai `uji-scheduler-overlap.ts` untuk membuat monitorTick() ASLI "menggantung" dengan waktu
 * yang SEPENUHNYA terkontrol test (bukan mirror/tiruan pola), tanpa panggilan jaringan sungguhan. `null`
 * (bawaan) = tidak ada penundaan — perilaku produksi tidak berubah sama sekali. Jangan dipanggil dari bot.
 */
let tundaMonitorTickUntukUji: (() => Promise<void>) | null = null;
export function pakaiTundaMonitorTickUntukUji(fn: (() => Promise<void>) | null): void { tundaMonitorTickUntukUji = fn; }
export async function monitorTick(signal?: AbortSignal): Promise<void> {
  if (monitorTickJalan && Date.now() - monitorTickMulai >= MONITOR_TICK_BASI_MS) {
    logger.warn("monitorTick: tick lama menggantung > 5 menit — flag dianggap basi, tick baru dijalankan.");
    monitorTickJalan = false;
  }
  if (monitorTickJalan) {
    logger.warn("monitorTick: tick sebelumnya masih berjalan (kemungkinan dilepas watchdog) — tick ini dilewati.");
    return;
  }
  monitorTickJalan = true;
  const mulaiKu = (monitorTickMulai = Date.now());
  try {
    await monitorTickInti(signal);
  } finally {
    // Hanya tick pemilik flag yang boleh melepasnya (tick basi yang selesai belakangan tidak mengganggu tick baru).
    if (monitorTickMulai === mulaiKu) monitorTickJalan = false;
  }
}

async function monitorTickInti(signal?: AbortSignal): Promise<void> {
  if (tundaMonitorTickUntukUji) await tundaMonitorTickUntukUji();
  const open = listOpenPositions();
  const pending = listPendingOrders();
  if (open.length === 0 && pending.length === 0) return;

  // 1) Refresh harga token terkait (batch per chain via DexScreener)
  const tokenIds = new Set<number>([...open.map((p) => p.token_id), ...pending.map((o) => getPosition(o.position_id)?.token_id ?? -1)]);
  tokenIds.delete(-1);
  const byChain = new Map<Chain, string[]>();
  const idByAddr = new Map<string, number>();
  for (const id of tokenIds) {
    const t = getTokenById(id);
    if (!t) continue;
    const arr = byChain.get(t.chain as Chain) ?? [];
    arr.push(t.address);
    byChain.set(t.chain as Chain, arr);
    idByAddr.set(`${t.chain}:${t.address}`, id);
  }
  for (const [chain, addrs] of byChain) {
    const fresh = await fetchPairsForTokens(chain, addrs, 0); // tanpa cache: tiap tick pembacaan baru
    for (const f of fresh) {
      upsertToken({ ...f, source: undefined });
    }
  }
  // 1b) PENJAGA HARGA: lonjakan > 3× yang ditahan lapisan DB (repos.saringLonjakanHarga) diselesaikan
  //     lewat candle GMGN (dagang/penjagaHarga.ts), maksimal 8 dtk per tick agar pantauan tidak tertahan.
  await selesaikanSemuaRagu(tokenIds, 8000);

  // 2) Proses tiap posisi terbuka — hanya DB + harga yang baru disegarkan, tanpa panggilan
  //    jaringan per posisi (candle & penjaga wallet dikerjakan loop latar di bawah).
  const mulaiProses = Date.now();
  for (const p of open) {
    // Watchdog sudah men-abort tick ini (batas wall-clock lewat) — jangan mulai posisi BARU, tick
    // berikutnya (baru) yang akan menanganinya. Posisi yang sedang diproses saat abort tetap
    // diselesaikan dengan aman lewat penjaga di finishPosition()/executeSell() (baca ulang DB).
    if (signal?.aborted) {
      logger.warn(`monitorTick: dihentikan oleh watchdog di tengah ${open.length} posisi (aborted).`);
      break;
    }
    try {
      await processPosition(p.id);
    } catch (err) {
      logger.warn({ err: String(err), positionId: p.id }, "processPosition gagal");
    }
  }
  const lamaProses = Date.now() - mulaiProses;
  if (lamaProses > 10_000) logger.warn(`Pantauan posisi lambat: ${open.length} posisi dalam ${(lamaProses / 1000).toFixed(1)} dtk`);
  void latarCandle();
  if (signal?.aborted) return;

  // 3) POSISI ZOMBIE: terbuka tapi tidak pernah terisi & tidak ada order menunggu.
  //    Contoh nyata: posisi KURO menganggur 35 jam dengan qty 0 karena semua rung
  //    limit-nya kedaluwarsa tanpa tersentuh. Tutup otomatis agar slot posisi bebas.
  for (const p of listOpenPositions()) {
    if (p.tokens_qty > 0) continue;
    const adaPending = listPendingOrders(p.id).length > 0;
    if (adaPending) continue;
    const t = getTokenById(p.token_id);
    closePosition(p.id, "CLOSED", "Tidak pernah terisi — semua order kedaluwarsa");
    notify(
      `⌛ Posisi $${t?.symbol ?? "?"} ditutup: harga tidak pernah turun ke level order. ` +
        `Modal $${p.capital_usd} tidak pernah keluar — slot posisi dibebaskan.`,
    );
  }

  // 4) Ladder kedaluwarsa
  const now = Date.now();
  for (const o of listPendingOrders()) {
    if (o.expires_at !== null && o.expires_at < now) {
      setOrderStatus(o.id, "EXPIRED");
      const pos = getPosition(o.position_id);
      const t = pos ? getTokenById(pos.token_id) : undefined;
      notify(`⌛ Rung ${o.rung_label} untuk ${t?.symbol ?? "?"} kedaluwarsa (tidak tersentuh) — modal tetap aman di kas.`);
    }
  }
}

// LOOP LATAR CANDLE + PENJAGA WALLET: berjalan terus selama masih ada posisi yang candle-nya
// lebih tua dari intervalCandleDetik, satu posisi per giliran (yang paling lama tidak disegarkan
// lebih dulu), mengikuti pacing bucket GeckoTerminal/GMGN. Tidak pernah ditunggu oleh
// monitorTick, sehingga penilaian harga tiap posisi tetap tiap intervalPantauDetik.
let candleLatarJalan = false;
async function latarCandle(): Promise<void> {
  if (candleLatarJalan) return;
  candleLatarJalan = true;
  try {
    for (let putaran = 0; putaran < 500; putaran++) {
      const cfg = getConfig();
      const now = Date.now();
      const perlu = listOpenPositions()
        .map((p) => ({ p, pada: Number(kvGet(`candle_pada_${p.id}`) ?? 0) }))
        .filter((x) => now - x.pada >= cfg.strategi.intervalCandleDetik * 1000)
        .sort((a, b) => a.pada - b.pada);
      if (perlu.length === 0) break;
      const { p } = perlu[0]!;
      kvSet(`candle_pada_${p.id}`, String(Date.now()));
      const token = getTokenById(p.token_id);
      if (!token) continue;
      try {
        {
          // Token tanpa pair DexScreener (UPTOOMUCH 0x96e7…) tetap punya candle di GMGN (per alamat token).
          // GeckoTerminal (gratis, ±15/menit) sering 429 saat posisi banyak (17:30, 56× dalam 30 mnt)
          // → kegagalannya tidak boleh menggugurkan cadangan GMGN (Plus, bobot kline 2).
          let candles: Candle[] = [];
          if (token.pair_address) {
            try {
              candles = await fetchOhlcv(token.chain as Chain, token.pair_address, "minute", 1, 5, token.address);
            } catch {
              candles = [];
            }
          }
          // GeckoTerminal tidak punya Robinhood → candle 1m dari GMGN OpenAPI
          if (candles.length === 0) candles = await fetchKlineOpen(token.chain as Chain, token.address, "1m", 5, 20_000);
          // PENJAGA CANDLE (7 Sep 2026 22:40 WIB): 27 posisi dalam 4 hari (BSC 15, Solana 6) menyimpan candle harga
          // BNB/SOL dari pool terbalik GeckoTerminal → closeHighSince ~$722/$259 "mengonfirmasi" semua TP sekaligus
          // (boxcat #1837: TP1+TP2 di tick yang sama, lalu trailing dari puncak palsu menjual sisa di harga pasar).
          // Candle yang close-nya > 10× atau < 1/10 harga DB dibuang bersama cache lamanya; posisi lalu dinilai
          // dari harga kini saja sampai candle waras datang.
          {
            const acuan = token.price_usd ?? 0;
            const tutup = candles.length > 0 ? candles[candles.length - 1]!.close : 0;
            if (candles.length > 0 && acuan > 0 && (tutup > acuan * 10 || tutup < acuan / 10)) {
              logger.warn(`Candle ${token.symbol ?? "?"} (${token.chain}) dibuang: close ${tutup} vs harga DB ${acuan} — pool terbalik / feed salah`);
              kvSetJson(`candle_cache_${p.id}`, { pada: Date.now(), candles: [] });
              candles = [];
            }
          }
          if (candles.length > 0) {
            kvSetJson(`candle_cache_${p.id}`, { pada: Date.now(), candles });
            // HARGA CADANGAN (4 Sep 2026 15:58, W3 $UPTOOMUCH: DexScreener tidak mengenal pair-nya →
            // price_usd beku 95 menit di −1% padahal candle GMGN menunjukkan −70%; SL tidak pernah
            // terpicu). Bila harga token lebih tua dari 90 dtk, pakai close candle terakhir.
            const terakhir = candles[candles.length - 1]!;
            if (Date.now() - (token.last_updated_at ?? 0) > 90_000 && terakhir.close > 0) {
              setTokenPrice(token.id, terakhir.close, Math.min(Date.now(), terakhir.ts * 1000 + 60_000));
              const kunciLapor = `harga_cadangan_lapor_${p.id}`;
              if (kvGet(kunciLapor) === null) {
                kvSet(kunciLapor, "1");
                logger.warn(`Posisi #${p.id} $${token.symbol ?? "?"}: harga DexScreener basi — memakai close candle GMGN sebagai harga`);
              }
            }
          } else if (Date.now() - (token.last_updated_at ?? 0) > 90_000) {
            // Tidak ada candle (tidak ada transaksi ≥1 jam, atau token mati) → token info GMGN:
            // harga + likuiditas + holder, agar deteksi rug/thesis melihat kenyataan
            // (UPTOOMUCH 4 Sep: liq $9.594 → $262, harga −80%, kline kosong).
            const info = await fetchTokenInfo(token.chain as Chain, token.address);
            if (info?.price && info.price > 0) {
              setTokenPrice(token.id, info.price, Date.now(), info.liquidity, info.holderCount);
              logger.warn(`Posisi #${p.id} $${token.symbol ?? "?"}: tanpa candle & pair — harga/likuiditas dari token info GMGN (liq $${Math.round(info.liquidity ?? 0)})`);
            }
          }
        }
        await checkWalletExit(p.id); // hasil top-traders di-cache 5 menit, hemat API
      } catch (err) {
        logger.debug({ err: String(err), positionId: p.id }, "latarCandle gagal");
      }
    }
  } finally {
    candleLatarJalan = false;
  }
}

// Catat momen pengisian: `isi_terakhir` untuk filter candle TP/SL, `isi_pertama` sebagai
// titik nol semua aturan tesis (puncak likuiditas, volume mati, holder beku, time stop).
// Tesis dibentuk saat MASUK — order support yang terisi 48 menit setelah proposal
// (QUBY) tidak boleh dinilai dengan riwayat sebelum terisi.
function catatIsi(posId: number): void {
  const now = String(Date.now());
  kvSet(`isi_terakhir_${posId}`, now);
  if (kvGet(`isi_pertama_${posId}`) === null) kvSet(`isi_pertama_${posId}`, now);
}
export function waktuMasukPosisi(pos: { id: number; opened_at: number }): number {
  const isi = Number(kvGet(`isi_pertama_${pos.id}`) ?? 0);
  return isi > 0 ? isi : pos.opened_at;
}

/**
 * PANTAU CEPAT (12 Sep 2026): posisi yang harga DB-nya sudah dalam pantauCepat.dekatPct dari level TP berikutnya atau SL
 * dibaca langsung dari pool on-chain (EVM) lalu dinilai dengan processPosition — tanpa menunggu tick DexScreener 20 dtk.
 * Konfirmasi dua tick tetap berlaku (tick_sebelum ditulis tiap penilaian), jadi spike 10–15 dtk kini tertangkap; glitch
 * satu bacaan tetap tertahan. Pool yang menyimpang >3× dari harga DB diabaikan (penjaga glitch pool tipis).
 */
let pantauCepatJalan = false;
export interface DepsPantauCepat {
  bacaPool: (chain: string, pair: string, token: string) => Promise<number | null>;
  proses: (positionId: number) => Promise<void>;
}
/** Hasil satu tick — dipakai uji-pantau-cepat.ts; produksi mengabaikannya. */
export interface HasilPantauCepat { dibaca: number[]; dilewati: Array<{ id: number; sebab: string }>; rpc: number }
export async function pantauCepatTick(deps?: Partial<DepsPantauCepat>): Promise<HasilPantauCepat> {
  const hasil: HasilPantauCepat = { dibaca: [], dilewati: [], rpc: 0 };
  if (pantauCepatJalan || isPaused()) return hasil;
  pantauCepatJalan = true;
  const bacaPool = deps?.bacaPool ?? hargaPoolOnChain;
  const proses = deps?.proses ?? processPosition;
  try {
    const cfg = getConfig().strategi.pantauCepat;
    let n = 0;
    // posisi yang dicerminkan live (live_positions OPEN) diproses lebih dulu — kalau kuota tick habis, yang paper yang menunggu
    const liveIds = new Set((getDb().prepare("SELECT position_id FROM live_positions WHERE status = 'OPEN' AND position_id IS NOT NULL").all() as Array<{ position_id: number }>).map((r) => r.position_id));
    const urut = listOpenPositions().sort((a, b) => Number(liveIds.has(b.id)) - Number(liveIds.has(a.id)));
    const poolPerToken = new Map<number, number | null>();      // beberapa posisi (varian) pada token yang sama → satu eth_call
    for (const pos of urut) {
      if (n >= cfg.maksPosisiPerTick) { hasil.dilewati.push({ id: pos.id, sebab: "kuota tick" }); continue; }
      if (!pos.avg_entry_price || pos.tokens_qty <= 0) { hasil.dilewati.push({ id: pos.id, sebab: "belum terisi" }); continue; }
      const token = getTokenById(pos.token_id);
      if (!token || !token.price_usd || !token.pair_address || !/^0x/i.test(token.address)) { hasil.dilewati.push({ id: pos.id, sebab: "bukan EVM / tanpa pair / tanpa harga" }); continue; }
      let tps: Array<{ naikPct: number; done?: boolean }> = [];
      try { tps = pos.tp_json ? (JSON.parse(pos.tp_json) as Array<{ naikPct: number; done?: boolean }>) : []; } catch { tps = []; }
      const tp = tps.find((t) => !t.done);
      const levelTp = tp ? pos.avg_entry_price * (1 + tp.naikPct / 100) : null;
      const p = token.price_usd;
      const dekatTp = levelTp !== null && p >= levelTp * (1 - cfg.dekatPct / 100);
      const dekatSl = pos.sl_price !== null && pos.sl_price > 0 && p <= pos.sl_price * (1 + cfg.dekatPct / 100);
      if (cfg.hanyaDekat && !dekatTp && !dekatSl) { hasil.dilewati.push({ id: pos.id, sebab: "jauh dari TP/SL" }); continue; }
      n++;
      let pool: number | null;
      if (poolPerToken.has(token.id)) pool = poolPerToken.get(token.id)!;
      else {
        hasil.rpc++;
        try { pool = await bacaPool(token.chain, token.pair_address, token.address); } catch { pool = null; }
        // penjaga glitch: pool menyimpang >3× dari harga DB → bacaan diabaikan (pool tipis / pair salah)
        if (!pool || pool <= 0 || pool / p > 3 || p / pool > 3) pool = null;
        poolPerToken.set(token.id, pool);
        if (pool !== null) setTokenPrice(token.id, pool);
      }
      if (pool === null) { hasil.dilewati.push({ id: pos.id, sebab: "pool gagal/glitch" }); continue; }
      kvSet(`pantau_cepat_${pos.id}`, String(Date.now()));
      hasil.dibaca.push(pos.id);
      await proses(pos.id);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "pantau cepat gagal");
  } finally { pantauCepatJalan = false; }
  return hasil;
}

// PENJAGA PER-POSISI (P-F, 19 Sep 2026 — disingkap uji-p0-eksekusi.ts (a2)). executeSell() membaca ulang qty dari DB, jadi jual
// PENUH tidak pernah ganda; TETAPI jual PARSIAL (TP1/TP2 = porsi × qty TERSISA) oleh dua processPosition yang berselang-seling
// pada posisi yang sama (job "posisi" + job "pantau-cepat" punya flag TERPISAH, dan keduanya menunggu `await lastLook` SESUDAH
// membaca tp.done) menjual porsi itu DUA KALI (50 % + 50 % sisa = 75 %) — dan tiap fill paper dicerminkan ke LIVE. Penjaga ini
// membuat satu posisi hanya diproses SATU jalur pada satu waktu; jalur kedua dilewati (jalur pertama sudah memegang harga segar).
// Katup basi sama dengan monitorTick: proses yang tak pernah settle tidak boleh mematikan SL/TP posisi itu selamanya.
const posisiDiproses = new Map<number, number>();
export async function denganKunciPosisi<T>(positionId: number, fn: () => Promise<T>): Promise<T | undefined> {
  const mulai = posisiDiproses.get(positionId);
  if (mulai !== undefined && Date.now() - mulai < MONITOR_TICK_BASI_MS) return undefined;
  const mulaiKu = Date.now();
  posisiDiproses.set(positionId, mulaiKu);
  try { return await fn(); } finally { if (posisiDiproses.get(positionId) === mulaiKu) posisiDiproses.delete(positionId); }
}
async function processPosition(positionId: number): Promise<void> {
  await denganKunciPosisi(positionId, () => processPositionInti(positionId));
}

async function processPositionInti(positionId: number): Promise<void> {
  const cfg = getConfig();
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN") return;
  const token = getTokenById(pos.token_id);
  if (!token) return;
  const price = token.price_usd;
  if (!price || price <= 0) return;

  // --- Deteksi RUG: pakai ambang YANG SAMA dengan deteksi level token, yaitu
  //     likuiditas anjlok >80% DARI PUNCAKNYA SENDIRI. Sebelumnya di sini dipakai
  //     ambang global (likuiditasMinUsd × 0,2) sehingga token yang sudah ditandai
  //     RUGGED tetap dipegang posisinya — persis yang terjadi pada MACRODUCK. ---
  const liq = token.liquidity_usd ?? null;
  // PUNCAK SEJAK MASUK, bukan puncak sepanjang hidup token. Dua posisi yang user
  // setujui (PLATY 2 Sep 23:20, BEAVER 3 Sep 01:56) ditutup 22–40 detik setelah
  // dibuka karena "likuiditas turun 55% dari puncak" — puncaknya terjadi SEBELUM
  // entry (spike $31k → $14k saat masuk, dan gerbang sudah menilai kondisi itu).
  // Tesis dibentuk pada kondisi saat masuk; yang diukur adalah pemburukan sesudahnya.
  const waktuMasuk = waktuMasukPosisi(pos);
  const kunciLiq = `liq_masuk_${pos.id}`;
  let liqMasuk = Number(kvGet(kunciLiq) ?? "0");
  // Likuiditas "saat masuk" dicatat saat posisi sudah TERISI, bukan saat order dipasang
  if (liqMasuk <= 0 && liq !== null && liq > 0 && pos.tokens_qty > 0) {
    liqMasuk = liq;
    kvSet(kunciLiq, String(liq));
  }
  // Puncak likuiditas yang TAHAN GLITCH: nilai tertinggi KEDUA dari snapshot (satu pembacaan tinggi
  // palsu tidak jadi puncak), dan tidak lebih dari 5× likuiditas saat masuk (tinjauan silang 5 Sep).
  const puncakSejakMasuk = pos.tokens_qty > 0 ? getPuncakLikuiditasTahanGlitch(token.id, waktuMasuk) : null;
  let puncakLiq = Math.max(liqMasuk, puncakSejakMasuk ?? 0) > 0 ? Math.max(liqMasuk, puncakSejakMasuk ?? 0) : null;
  if (puncakLiq !== null && liqMasuk > 0) puncakLiq = Math.min(puncakLiq, liqMasuk * 5);
  const rugByLiqDrop = liq !== null && puncakLiq !== null && puncakLiq > 0 && liq < puncakLiq * 0.2;
  const rugByLiqAbsolut = liq !== null && liq < screenerFor(token.chain).likuiditasMinUsd * 0.2;
  const rugByStatus = token.status === "RUGGED";
  // KONFIRMASI DUA TICK (4 Sep 2026 23:20): 4 posisi W di BSC "terjual" 5–15× dalam hitungan detik
  // oleh SATU tick harga glitch pool tipis (218, Stonks, bMEME, 扶桑) yang tidak ada di candle maupun
  // snapshot — PnL paper +$551 khayalan. Tick mentah hanya boleh memicu TP/SL/rug-harga bila tick
  // SEBELUMNYA (≤ 90 dtk) juga memenuhi, atau candle penutupan mengonfirmasi. Biaya: gerakan nyata
  // dieksekusi satu tick (20 dtk) lebih lambat.
  const tickSebelum = kvGetJson<{ price: number; liq?: number; ts: number }>(`tick_sebelum_${pos.id}`, { price: 0, ts: 0 });
  kvSetJson(`tick_sebelum_${pos.id}`, { price, liq: liq ?? 0, ts: Date.now() });
  const tickKonfirmasi = tickSebelum.price > 0 && Date.now() - tickSebelum.ts <= 90_000 ? tickSebelum.price : null;
  // DUA TICK JUGA UNTUK LIKUIDITAS (tinjauan silang 5 Sep 20:40): satu pembacaan likuiditas DexScreener
  // yang salah (daftar pair tidak lengkap, ganti pair terbaik ke pool kecil, migrasi launchpad → AMM)
  // tidak boleh langsung menjual — tick sebelumnya juga harus menunjukkan likuiditas runtuh (< 0,3× puncak).
  const liqKonfirmasi = Date.now() - tickSebelum.ts <= 90_000 && tickSebelum.liq !== undefined && tickSebelum.liq > 0 ? tickSebelum.liq : null;
  const rugByLiqDropKonf = rugByLiqDrop && liqKonfirmasi !== null && puncakLiq !== null && liqKonfirmasi < puncakLiq * 0.3;
  const rugByLiqAbsolutKonf = rugByLiqAbsolut && liqKonfirmasi !== null && liqKonfirmasi < screenerFor(token.chain).likuiditasMinUsd * 0.3;
  // Status RUGGED ditulis dari SATU pembacaan (refreshWatched/sweepRug) dan lengket → hanya dipercaya
  // bila dua tick pantauan sendiri juga menunjukkan likuiditas runtuh
  const rugByStatusKonf = rugByStatus && liq !== null && puncakLiq !== null && liq < puncakLiq * 0.3 && liqKonfirmasi !== null && liqKonfirmasi < puncakLiq * 0.3;
  // KONSISTENSI LIKUIDITAS (5 Sep 2026 19:10, $SAYSLOP): harga −90% lewat penjualan nyata pasti
  // menguras sisi quote pool (likuiditas USD ikut anjlok, ≈ akar rasio harga). Harga "hancur" sementara
  // likuiditas utuh = umpan harga rusak, bukan rug → jangan jual.
  const liqKonsistenRug = liq === null || liqMasuk <= 0 || liq < liqMasuk * 0.6;
  const rugByPrice = pos.avg_entry_price !== null && price < pos.avg_entry_price * 0.1 && tickKonfirmasi !== null && tickKonfirmasi < pos.avg_entry_price * 0.1 && liqKonsistenRug;
  const rugLikuiditas = rugByLiqDropKonf || rugByLiqAbsolutKonf || rugByStatusKonf;
  // Harga eksekusi paper saat rug likuiditas: bila DexScreener sedang ditahan (ragu, sisi turun, belum
  // dibantah sumber independen) dan likuiditas ternyata memang runtuh, harga yang ditahan itulah
  // kenyataannya — jangan mencatat kerugian rug di harga lama (mengecilkan rugi pembanding F/W/K).
  const raguToken = hargaRagu(token.id);
  const hargaEksekusi = rugLikuiditas && raguToken && raguToken.sisi === "turun" && !raguToken.ditolakOleh ? Math.min(price, raguToken.harga) : price;
  if ((rugLikuiditas || rugByPrice) && pos.tokens_qty > 0) {
    // LAST LOOK: rug karena harga saja (likuiditas belum runtuh) wajib dibenarkan sumber independen
    if (!rugLikuiditas) {
      const masukRug = pos.avg_entry_price ?? 0;
      const ll = await lastLook(token, price, "RUG harga", (nyata) => masukRug > 0 && nyata < masukRug * 0.2);
      if (!ll.ok) return;
    }
    executeSell(pos, null, hargaEksekusi, 1, "RUG");
    cancelPendingForPosition(pos.id);
    const alasan = !rugLikuiditas
      ? "Harga hancur -90% (rug)"
      : rugByLiqDropKonf
        ? `Likuiditas anjlok ${Math.round((1 - liq! / puncakLiq!) * 100)}% dari puncak (rug)`
        : "Likuiditas ditarik (rug)";
    finishPosition(pos.id, "RUG", alasan);
    return;
  }

  // --- THESIS STOP: alasan masuk sudah rusak → keluar tanpa menunggu stop-loss.
  //     (Prinsip O6 user; dipicu oleh kasus MACRODUCK yang rug 80 menit setelah entry) ---
  if (pos.tokens_qty > 0) {
    const alasanRusak: string[] = [];

    // 1) Fase distribusi: holder berhenti bertambah tapi volume melonjak
    const dist = deteksiDistribusi(token.id, waktuMasuk);
    if (dist.terdeteksi) alasanRusak.push(dist.alasan!);

    // 2) Turnover ekstrem: volume 24 jam berkali-kali lipat likuiditas. Ambang
    //    disamakan dengan gerbang aliran (TOLAK di 40×) — dulu 25×, padahal gerbang
    //    meloloskan sampai 40×, jadi posisi bisa dibuka lalu langsung ditutup.
    //    TURNOVER DIUKUR TERHADAP SAAT MASUK (4 Sep 2026 15:02, F4 $CRCL live: dibeli 15:01:42,
    //    thesis stop "turnover 41×" 15:02:29 — turnover sudah 41× SAAT masuk, jadi bukan
    //    pemburukan; uang sungguhan keluar-masuk dalam 47 detik hanya untuk membayar gas).
    //    Tesis dibentuk saat masuk; yang diukur adalah pemburukan sesudahnya (prinsip yang sama
    //    dengan puncak likuiditas). Stop bila ≥ 40× DAN ≥ 1,5× turnover saat masuk.
    const turnover = liq && liq > 0 ? (token.vol24h_usd ?? 0) / liq : 0;
    const kunciTurn = `turnover_masuk_${pos.id}`;
    let turnMasuk = Number(kvGet(kunciTurn) ?? "-1");
    if (turnMasuk < 0 && liq && liq > 0) {
      turnMasuk = turnover;
      kvSet(kunciTurn, String(turnover));
    }
    // Alasan yang bergantung pada likuiditas hanya sah bila tick sebelumnya juga menunjukkannya
    // (dua tick — satu pembacaan likuiditas DexScreener yang salah tidak boleh menutup posisi live).
    const liqStabil = liq !== null && liq > 0 && liqKonfirmasi !== null && Math.abs(Math.log(liq / liqKonfirmasi)) < Math.log(2);
    if (turnover >= 40 && (turnMasuk < 0 || turnover >= turnMasuk * 1.5) && liqStabil) {
      alasanRusak.push(`Turnover ${turnover.toFixed(0)}× likuiditas (saat masuk ${turnMasuk >= 0 ? turnMasuk.toFixed(0) + "×" : "?"}) — pola sebelum LP ditarik`);
    }

    // 3) Likuiditas menyusut tajam dari puncak SEJAK MASUK (belum sampai ambang rug penuh) — dua tick
    if (liq !== null && puncakLiq !== null && puncakLiq > 0 && liq < puncakLiq * 0.5 && liqKonfirmasi !== null && liqKonfirmasi < puncakLiq * 0.6) {
      alasanRusak.push(`Likuiditas turun ${Math.round((1 - liq / puncakLiq) * 100)}% dari puncak sejak masuk`);
    }

    // 4) VOLUME MATI — "kalau tidak ada volume harus kabur" (aturan user).
    //    Volume 1 jam saat masuk disimpan sekali; bila sekarang tinggal <20%-nya
    //    setelah posisi berumur ≥30 menit, minat sudah pergi: keluar sebelum harga
    //    menyusul. Ini bukan stop harga — ini stop TESIS.
    const kunciVol = `vol1h_masuk_${pos.id}`;
    const volMasuk = Number(kvGet(kunciVol) ?? "0");
    if (volMasuk <= 0 && (token.vol1h_usd ?? 0) > 0) kvSet(kunciVol, String(token.vol1h_usd));
    // Umur posisi dihitung sejak TERISI (bukan sejak order dipasang)
    const umurPosisiMenit = (Date.now() - waktuMasuk) / 60_000;
    if (volMasuk > 0 && umurPosisiMenit >= 30 && token.vol1h_usd !== null && token.vol1h_usd < volMasuk * 0.2) {
      alasanRusak.push(
        `Volume mati: 1 jam ${Math.round(token.vol1h_usd).toLocaleString("en")} tinggal ${Math.round((token.vol1h_usd / volMasuk) * 100)}% dari saat masuk (${Math.round(volMasuk).toLocaleString("en")})`,
      );
    }

    // 5) TIME STOP lajur EARLY: early adalah taruhan pada "running" cepat bersama
    //    wallet pintar. Kalau setelah N menit belum naik X%, tesisnya tidak terbukti
    //    — keluar, jangan jadi bagholder token 1 jam.
    if (pos.proposal_id && kvGet(`early_proposal_${pos.proposal_id}`) !== null) {
      const e = getConfig().earlyCall;
      const naikPct = pos.avg_entry_price ? ((price - pos.avg_entry_price) / pos.avg_entry_price) * 100 : 0;
      if (umurPosisiMenit >= e.timeStopMenit && naikPct < e.timeStopMinNaikPct) {
        alasanRusak.push(`Time stop early call: ${Math.round(umurPosisiMenit)} menit, baru ${naikPct.toFixed(1)}% (< ${e.timeStopMinNaikPct}%)`);
      }
    }

    // 7) TIME STOP uji varian langsung (K/E/W/G) — parameter per varian di kv uji_posisi_<pos>
    const ujiRaw = kvGet(`uji_posisi_${pos.id}`);
    if (ujiRaw) {
      try {
        const u = JSON.parse(ujiRaw) as { kode: string; timeStopMenit: number; minNaikPct: number; harapan?: boolean; harapanMenit?: number };
        const naikPct = pos.avg_entry_price ? ((price - pos.avg_entry_price) / pos.avg_entry_price) * 100 : 0;
        // F4R: time stop diputuskan cabangnya sendiri (runner/exitF4R.ts) — ditangguhkan saat state RUNNER
        if (u.kode !== "F4R" && u.kode !== "R" && umurPosisiMenit >= u.timeStopMenit && naikPct < u.minNaikPct) {
          alasanRusak.push(`Time stop uji ${u.kode}: ${Math.round(umurPosisiMenit)} menit, baru ${naikPct.toFixed(1)}% (< ${u.minNaikPct}%)`);
        }
        // "Did expected behavior happen?" (kerangka user 4 Sep 2026 05:00): kalau saya benar,
        // setelah masuk holder harus bertambah dan pembeli > penjual. Setelah harapanMenit,
        // bila holder tidak naik ≥2%, harga ≤ masuk, dan jual > beli 1 jam → momentum gagal, keluar.
        if (u.harapan) {
          const kunciH = `holder_masuk_${pos.id}`;
          const h0 = Number(kvGet(kunciH) ?? 0);
          if (!h0 && token.holder_count) kvSet(kunciH, String(token.holder_count));
          else if (h0 && umurPosisiMenit >= (u.harapanMenit ?? 60) && token.holder_count !== null) {
            const b = token.buys1h ?? 0, s = token.sells1h ?? 0;
            if (token.holder_count < h0 * 1.02 && naikPct <= 0 && s > b) {
              alasanRusak.push(`Perilaku yang diharapkan tidak terjadi (uji ${u.kode}): ${Math.round(umurPosisiMenit)} mnt, holder ${h0}→${token.holder_count}, beli/jual 1j ${b}/${s}, harga ${naikPct.toFixed(1)}%`);
            }
          }
        }
      } catch { /* abaikan */ }
    }

    // PERPUTARAN BOT (uji.perputaranBot) — BERLAKU UNTUK SEMUA POSISI (user 9 Sep 2026: "aturan perputaran bot
    // ini kan berlaku untuk semua, masa per varian"). Aliran transaksi jauh melampaui jumlah holder → begitu
    // untung ≥ ambang, jual semua. varian kosong = semua varian; terisi = hanya varian itu.
    {
      const pb = getConfig().uji.perputaranBot;
      let kodePos = "inti";
      try { if (ujiRaw) kodePos = (JSON.parse(ujiRaw) as { kode?: string }).kode ?? "inti"; } catch { /* abaikan */ }
      const naikPct = pos.avg_entry_price ? ((price - pos.avg_entry_price) / pos.avg_entry_price) * 100 : 0;
      // VARIAN A: afeng menjual → kita ikut keluar (permintaan user 10 Sep 2026). Dibaca dari mikro_wallet,
      // yang sudah dikumpulkan untuk token yang kita pegang — jadi TANPA panggilan RPC tambahan sama sekali.
      // Berlaku juga untuk sisa moonbag: thesis stop menjual 100%.
      if (kodePos === "A") {
        const af = getConfig().uji.afeng;
        if (af.ikutKeluarSaatDiaJual) {
          const r = getDb().prepare("SELECT n_jual, usd_jual FROM mikro_wallet WHERE token_id = ? AND lower(wallet) = lower(?)").get(token.id, af.wallet) as { n_jual: number | null; usd_jual: number | null } | undefined;
          const kunciJ = `afeng_jual_awal_${pos.id}`;
          const awal = kvGet(kunciJ);
          if (awal === null) kvSet(kunciJ, String(r?.n_jual ?? 0));
          else if ((r?.n_jual ?? 0) > Number(awal)) {
            alasanRusak.push(`afeng MENJUAL di token ini (${r?.n_jual ?? 0} transaksi jual, $${Math.round(r?.usd_jual ?? 0)}) — varian A ikut keluar penuh termasuk moonbag`);
          }
        }
      }
      if (pb.aktif && (pb.varian.length === 0 || pb.varian.includes(kodePos)) && naikPct >= pb.jualDiUntungPct) {
        // Transaksi PENDATANG BARU bukan perputaran (TOPBLAST 9 Sep 00:39: 582 dari 1.164 tx/mnt adalah pembeli baru) —
        // perputaran = tx dikurangi pembeli baru. Holder dari sumber luar bisa BASI (TOPBLAST: 237 sejak 00:26 padahal
        // GMGN 2.740) → holder ditaksir on-chain: holder awal pantauan + pembeli baru kumulatif, ambil yang terbesar.
        const m = getDb().prepare("SELECT avg(n_beli + n_jual - coalesce(pembeli_baru, 0)) AS tx, avg(beli_usd + jual_usd) AS vol, avg(holders) AS h, avg(liq_usd) AS liq, count(*) AS n FROM (SELECT * FROM mikro_token WHERE token_id = ? ORDER BY ts DESC LIMIT ?)").get(token.id, pb.menit) as { tx: number | null; vol: number | null; h: number | null; liq: number | null; n: number };
        const semua = getDb().prepare("SELECT min(holders) AS h0, sum(coalesce(pembeli_baru, 0)) AS baru FROM mikro_token WHERE token_id = ?").get(token.id) as { h0: number | null; baru: number | null };
        const holderEst = Math.max(m.h ?? 0, (semua.h0 ?? 0) + (semua.baru ?? 0));
        if (m.n >= 2 && holderEst > 50) {
          const txPer100 = (Math.max(0, m.tx ?? 0) / holderEst) * 100;
          const volLiq = m.liq && m.liq > 0 ? ((m.vol ?? 0) / m.liq) * 100 : 0;
          if (txPer100 >= pb.txPer100Holder || volLiq >= pb.volLiqPct) {
            // Syarat ketiga: transaksi harus TERPUSAT di sedikit wallet (bot), bukan tersebar di kerumunan.
            const k = getDb().prepare("SELECT (SELECT sum(n_beli + n_jual) FROM (SELECT n_beli, n_jual FROM mikro_wallet WHERE token_id = ? ORDER BY n_beli + n_jual DESC LIMIT 50)) AS top, sum(n_beli + n_jual) AS total, count(*) AS wallet FROM mikro_wallet WHERE token_id = ?").get(token.id, token.id) as { top: number | null; total: number | null; wallet: number };
            const top50Pct = k.total && k.total > 0 ? ((k.top ?? 0) / k.total) * 100 : 0;
            // Ukuran konsentrasi hanya sahih bila wallet tercatat jauh lebih banyak dari 50 — kalau tidak,
            // "50 tersibuk" = SEMUA wallet dan nilainya otomatis 100% (BUDDY 9 Sep 02:50: baru 21 wallet
            // tercatat, dijual di +35%, harga lanjut ke +135%). Di bawah ambang → tidak cukup bukti, tahan.
            if (k.wallet < pb.minWalletKonsentrasi) {
              if (kvGet(`perputaran_dini_${pos.id}`) === null) {
                kvSet(`perputaran_dini_${pos.id}`, String(Date.now()));
                logger.info(`Perputaran tinggi $${token.symbol ?? "?"} tapi baru ${k.wallet} wallet tercatat (< ${pb.minWalletKonsentrasi}) — bukti belum cukup, posisi dipertahankan`);
              }
            } else if (top50Pct >= pb.konsentrasiTop50Pct) {
              alasanRusak.push(`Perputaran bot (${kodePos}): ${txPer100.toFixed(0)} tx ulang per 100 holder/mnt (holder taksiran on-chain ${Math.round(holderEst)}, wajar ±5), volume ${volLiq.toFixed(0)}% likuiditas/mnt (wajar ±5%), 50 wallet tersibuk ${top50Pct.toFixed(0)}% transaksi (kerumunan nyata ±20%) — untung ${naikPct.toFixed(0)}% diamankan, jual semua`);
            } else if (kvGet(`perputaran_sebar_${pos.id}`) === null) {
              kvSet(`perputaran_sebar_${pos.id}`, String(Date.now()));
              logger.info(`Perputaran tinggi $${token.symbol ?? "?"} tapi tersebar (50 wallet tersibuk ${top50Pct.toFixed(0)}% < ${pb.konsentrasiTop50Pct}%) — kerumunan nyata, posisi dipertahankan`);
            }
          }
        }
      }
    }

    // MOONBAG F4R TANPA SL (user 14 Sep 2026): sesudah TP2 sisa TIDAK dijual thesis stop (distribusi, turnover, likuiditas
    // menyusut, volume mati, perputaran bot). Rug likuiditas/harga di atas tetap berlaku.
    if (alasanRusak.length > 0 && kvGet(`f4r_tp2_${pos.id}`) !== null && getConfig().uji.f4r.moonbagTanpaSlSetelahTp2) {
      const kunciM = `f4r_moonbag_thesis_${pos.id}`;
      if (kvGet(kunciM) === null) {
        kvSet(kunciM, String(Date.now()));
        logger.info(`F4R moonbag $${token.symbol ?? "?"} #${pos.id}: thesis stop diabaikan (tanpa SL sesudah TP2) — ${alasanRusak[0]}`);
      }
      alasanRusak.length = 0;
    }
    if (alasanRusak.length > 0) {
      // LAST LOOK: umpan harga yang jadi dasar keputusan harus waras menurut sumber independen
      const ll = await lastLook(token, price, "THESIS_STOP");
      if (!ll.ok) return;
      executeSell(pos, null, price, 1, "THESIS_STOP");
      cancelPendingForPosition(pos.id);
      finishPosition(pos.id, "CLOSED", `Thesis stop: ${alasanRusak[0]}`);
      notifyChain(token.chain, 
        `🛑 $${token.symbol ?? "?"}: ALASAN MASUK RUSAK — posisi ditutup sebelum stop-loss.\n` +
          alasanRusak.map((a) => `• ${a}`).join("\n"),
      );
      return;
    }
  }

  // --- Candle 1 menit untuk deteksi sentuhan limit/SL di antara polling ---
  // TEMUAN 4 Sep 2026 14:40: dengan 24–50 posisi terbuka, menarik candle DI DALAM loop ini
  // (GeckoTerminal ≥4 dtk/panggilan, GMGN ≥3 dtk) membuat satu putaran pantauan memakan
  // 6–10 menit — TP terlaksana 3–73 menit setelah harga menyentuh target (MEME: +30% jadi
  // +1.660%; SL pun terlambat). Kini candle ditarik oleh loop latar `latarCandle` (round-robin,
  // ≥intervalCandleDetik per posisi) dan disimpan di kv `candle_cache_<pos>`; loop ini hanya
  // membaca cache sehingga harga tiap posisi benar-benar dinilai tiap intervalPantauDetik.
  let lowSince: number | null = null;
  let highSince: number | null = null;
  let closeLowSince: number | null = null;
  let closeHighSince: number | null = null;
  {
    const cache = kvGetJson<{ pada: number; candles: Candle[] }>(`candle_cache_${pos.id}`, { pada: 0, candles: [] });
    // Hanya candle yang DIBUKA SETELAH pengisian terakhir yang boleh memicu TP/SL.
    // Bug simulasi 3 Sep 05:34 ($MU uji B): rung support terisi dan TP +30% terpicu
    // pada tick yang sama oleh high candle SEBELUM pengisian — keuntungan semu yang
    // memihak varian TP cepat. Sebelum ada candle baru, hanya harga kini yang dipakai.
    const isiTerakhir = Number(kvGet(`isi_terakhir_${pos.id}`) ?? 0);
    const relevan = cache.candles.filter((c) => c.ts * 1000 >= isiTerakhir);
    if (relevan.length > 0) {
      lowSince = Math.min(...relevan.map((c) => c.low));
      highSince = Math.max(...relevan.map((c) => c.high));
      closeLowSince = Math.min(...relevan.map((c) => c.close));
      closeHighSince = Math.max(...relevan.map((c) => c.close));
    }
  }
  // Wick (low/high) hanya untuk mengisi order limit di support — order limit memang
  // terisi oleh sentuhan. SL & TP memakai harga PENUTUPAN candle atau harga kini:
  // temuan 3 Sep malam (grafik "SL kena, lalu apa?"): PKG kena SL di menit 2 lalu 1,40×
  // di menit 3, PSYOPCAT & MU serupa — satu transaksi kecil mencetak wick 35% di bawah
  // harga pada pool tipis dan menutup posisi. TP pada wick juga terlalu murah hati.
  const effLow = lowSince !== null ? Math.min(lowSince, price) : price;
  const effLowTutup = closeLowSince !== null ? Math.min(closeLowSince, price) : price;
  // Puncak untuk trailing hanya dari candle penutupan atau harga yang dikonfirmasi dua tick — satu tick
  // glitch 1,6–3× (lolos penjaga 3×) tidak boleh menaikkan SL trailing lalu menjual moonbag (tinjauan 5 Sep)
  const tickTinggi = tickKonfirmasi !== null ? Math.min(price, tickKonfirmasi) : null;
  const effHigh = Math.max(closeHighSince ?? 0, tickTinggi ?? 0) > 0 ? Math.max(closeHighSince ?? 0, tickTinggi ?? 0) : price;
  // Pemicu TP/SL: candle penutupan, ATAU tick kini + tick sebelumnya sama-sama memenuhi (lihat atas)
  const naikKonfirmasi = (target: number) => (closeHighSince !== null && closeHighSince >= target) || (price >= target && tickKonfirmasi !== null && tickKonfirmasi >= target);
  const turunKonfirmasi = (batas: number) => (closeLowSince !== null && closeLowSince <= batas) || (price <= batas && tickKonfirmasi !== null && tickKonfirmasi <= batas);
  void highSince;

  // --- Isi limit support yang tersentuh ---
  let barusanTerisi = false;
  for (const o of listPendingOrders(pos.id)) {
    if (o.kind === "LIMIT_SUPPORT" && o.target_price !== null && effLow <= o.target_price) {
      const fill = executeBuy(getPosition(pos.id)!, o, o.target_price, o.usd_amount ?? 0, o.rung_label ?? "SUPPORT");
      setOrderStatus(o.id, fill ? "FILLED" : "CANCELLED");
      if (fill) {
        barusanTerisi = true;
        catatIsi(pos.id);
        const updated = getPosition(pos.id)!;
        notifyChain(token.chain, 
          `🟢 Rung ${o.rung_label} TERISI untuk $${token.symbol ?? "?"} @ ${fill.price.toPrecision(4)}\n` +
            `Rata-rata entry baru: ${updated.avg_entry_price?.toPrecision(4)} | SL baru: ${updated.sl_price?.toPrecision(4) ?? "-"}`,
        );
      }
    }
  }

  // Baru saja terisi: jangan menilai TP/SL/trailing di tick yang sama — harga "kini"
  // maupun candle yang ada berasal dari sebelum pengisian. Dinilai di tick berikutnya.
  if (barusanTerisi) return;

  // --- VARIAN F4R (Runner Engine, 10 Sep 2026): cabang exit KHUSUS. TP1/SL struktural/TSL/time stop diputuskan
  //     state machine mikrostruktur (src2/runner/exitF4R.ts); jalur trailing/SL/TP umum di bawah tidak dipakai F4R.
  //     Rug & thesis stop umum di atas tetap berlaku. Varian lain tidak tersentuh.
  if (["F4R", "R"].includes(kvGet(`varian_posisi_${pos.id}`) ?? "")) { // R (pra-entry) memakai exit state machine yang sama
    await prosesExitF4R(pos.id, token, price, tickKonfirmasi, effHigh, effLowTutup, (Date.now() - waktuMasuk) / 60_000, naikKonfirmasi, turunKonfirmasi);
    return;
  }

  // --- Update highest & trailing ---
  const cur = getPosition(pos.id)!;
  if (cur.highest_price === null || effHigh > cur.highest_price) {
    updatePositionHighestPrice(cur.id, effHigh);
  }
  // --- TRAILING PENGUNCI PROFIT ---
  // Aturan: trailing baru aktif setelah untung >= trailingAktifSetelahPct, dan SL
  // tidak boleh turun di bawah "lantai profit" (harga masuk + kunciProfitMinPct).
  // Hasilnya: begitu posisi pernah untung cukup, harga turun pun kita TETAP PROFIT.
  const highest = Math.max(cur.highest_price ?? 0, effHigh);
  // Trailing bisa diminta baru aktif SETELAH N TP pertama terlaksana (F4: moonbag trailing —
  // sebelum +43% posisi tidak boleh dijual duluan oleh trailing). Disimpan di kv uji_posisi_<pos>.
  const ujiPos = kvGetJson<{ trailingSetelahTp?: number; lantaiProfitPct?: number }>(`uji_posisi_${pos.id}`, {});
  const trailingSetelahTp = Number(ujiPos.trailingSetelahTp ?? 0);
  // Lantai profit moonbag: per varian bila disetel (11 Sep 2026: varian ber-tangga baku = impas), selain itu global.
  const lantaiPct = typeof ujiPos.lantaiProfitPct === "number" ? ujiPos.lantaiProfitPct : cfg.strategi.kunciProfitMinPct;
  const tpSelesai = cur.tp_json ? (JSON.parse(cur.tp_json) as Array<{ done: boolean }>).filter((t) => t.done).length : 0;
  if (cur.trailing_pct !== null && cur.avg_entry_price !== null && tpSelesai >= trailingSetelahTp) {
    const untungPuncakPct = ((highest - cur.avg_entry_price) / cur.avg_entry_price) * 100;
    if (untungPuncakPct >= cfg.strategi.trailingAktifSetelahPct) {
      const lantaiProfit = cur.avg_entry_price * (1 + lantaiPct / 100);
      const trailSl = Math.max(highest * (1 - cur.trailing_pct / 100), lantaiProfit);
      if (cur.sl_price === null || trailSl > cur.sl_price) {
        const pertamaKali = (cur.sl_price ?? 0) < lantaiProfit;
        updatePositionSl(cur.id, trailSl);
        if (pertamaKali) {
          notifyChain(token.chain, 
            `🔒 $${token.symbol ?? "?"}: profit TERKUNCI. Puncak +${untungPuncakPct.toFixed(0)}%, ` +
              `stop dinaikkan ke ${trailSl.toPrecision(4)} (minimal +${lantaiPct}% dari harga masuk). ` +
              `Turun pun posisi ini tetap untung.`,
          );
        }
      }
    }
  }

  // --- Stop loss ---
  const after = getPosition(pos.id)!;
  if (after.sl_price !== null && turunKonfirmasi(after.sl_price) && after.tokens_qty > 0) {
    // LAST LOOK (5 Sep 2026): harga pemicu harus nyata menurut sumber independen (pool on-chain/GMGN)
    const slHarga = after.sl_price;
    const ll = await lastLook(token, price, "SL", (nyata) => nyata <= slHarga * 1.05);
    if (!ll.ok) return;
    // FILL SL REALISTIS (17 Sep 2026, rekon-paper.md sebab (c) = +$762): pemicunya candle penutupan, jadi
    // penembusan DALAM di antara dua tik dulu tidak terbaca dan paper mencatat "SL rapi di level". Kini isi
    // di bacaan TERBURUK sejak pengisian terakhir (close candle / tik / sumber independen), seperti riset.
    // Slippage jual ditambahkan eksekutor paper — tidak digandakan di sini.
    executeSell(after, null, fillSlPaper(slHarga, Math.min(effLowTutup, ll.nyata ?? effLowTutup)), 1, "SL");
    cancelPendingForPosition(after.id);
    finishPosition(after.id, "CLOSED", "Stop-loss");
    return;
  }

  // --- Take profit bertingkat ---
  if (after.avg_entry_price !== null && after.tokens_qty > 0 && after.tp_json) {
    const tps = JSON.parse(after.tp_json) as Array<PlanTp & { done: boolean }>;
    let changed = false;
    for (const tp of tps) {
      if (tp.done) continue;
      const target = after.avg_entry_price * (1 + tp.naikPct / 100);
      if (naikKonfirmasi(target)) {
        // FILL TP REALISTIS (17 Sep 2026, rekon-paper.md sebab (b) = +$1.953): dulu isi di
        // max(level × 0,98, tik) — bisa LEBIH BAIK dari level (puncak tik) dan tetap terisi walau harga
        // sudah jatuh di bawah level. Kini: harus ada bacaan yang benar-benar ≥ level, isi PERSIS di level
        // (atau di bacaan kini bila sudah lebih rendah), tidak pernah lebih baik. Slippage jual ditambahkan
        // eksekutor paper. Pemicu (naikKonfirmasi + last look) tidak diubah → waktu cermin live sama.
        const pantauTertinggi = Math.max(price, tickKonfirmasi ?? 0, closeHighSince ?? 0);
        const pantauKini = Math.min(price, tickKonfirmasi ?? price);
        // LAST LOOK: TP hanya bila harga jual nyata menurut sumber independen (pump palsu = tidak jual)
        const ll = await lastLook(token, target, `TP+${tp.naikPct}%`, (nyata) => nyata >= target * 0.95);
        if (!ll.ok) break;
        const hargaJual = fillTpPaper(target, pantauTertinggi, Math.min(pantauKini, ll.nyata ?? pantauKini));
        if (hargaJual === null) break; // tidak ada bacaan ≥ level → tidak menebak
        const fill = executeSell(getPosition(after.id)!, null, hargaJual, tp.jualPorsi, `TP+${tp.naikPct}%`);
        tp.done = true;
        changed = true;
        if (fill) {
          notifyChain(token.chain, 
            `🎯 TP +${tp.naikPct}% tercapai untuk $${token.symbol ?? "?"} — jual ${(tp.jualPorsi * 100).toFixed(0)}% → $${fill.usd.toFixed(2)}`,
          );
          const varianTp = kvGet(`varian_posisi_${after.id}`);
          if (varianTp && cfg.telegram.varianSinyal.includes(varianTp)) {
            notifySinyal(`🎯 TP ${varianTp} — $${token.symbol ?? "?"} #${after.id}: +${tp.naikPct}% tercapai @ ${fill.price.toPrecision(4)}, jual ${(tp.jualPorsi * 100).toFixed(0)}%.`);
          }
          // TP parsial (moonbag): sisa tidak boleh berubah jadi rugi — SL naik ke lantai
          // profit (harga masuk + kunciProfitMinPct). Untuk varian A uji early, sisa 30%
          // lalu berjalan sampai 4× atau tersentuh lantai ini.
          if (tp.jualPorsi < 1) {
            const p2 = getPosition(after.id)!;
            if (p2.avg_entry_price !== null && p2.tokens_qty > 0) {
              const lantai = p2.avg_entry_price * (1 + cfg.strategi.kunciProfitMinPct / 100);
              if (p2.sl_price === null || p2.sl_price < lantai) {
                updatePositionSl(p2.id, lantai);
                notifyChain(token.chain, `🔒 $${token.symbol ?? "?"}: sisa posisi (moonbag) dijaga — SL dinaikkan ke ${lantai.toPrecision(4)} (BEP +${cfg.strategi.kunciProfitMinPct}%).`);
              }
            }
          }
        }
      }
    }
    if (changed) updatePositionTp(after.id, JSON.stringify(tps));

    const fin = getPosition(after.id)!;
    const semuaTpSelesai = (JSON.parse(fin.tp_json ?? "[]") as Array<{ done: boolean }>).every((t) => t.done);
    const nilaiSisa = fin.tokens_qty * price;
    if ((semuaTpSelesai && nilaiSisa < 1) || (fin.tokens_qty > 0 && nilaiSisa < 0.5)) {
      if (fin.tokens_qty > 0) {
        // LAST LOOK: "sisa tak bernilai" hanya bila harganya nyata (harga palsu 1e-24 membuat sisa tampak nol)
        const qtySisa = fin.tokens_qty;
        const ll = await lastLook(token, price, "SISA", (nyata) => nyata * qtySisa < 1);
        if (!ll.ok) return;
        executeSell(fin, null, price, 1, "SISA");
      }
      cancelPendingForPosition(fin.id);
      finishPosition(fin.id, "CLOSED", "Take-profit selesai");
    }
  }
}

// ---------------------------------------------------------------------------------------------
// EXIT F4R (Runner Engine, docs/RENCANA-RUNNER-ENGINE.md A4). Keputusan = runner/exitF4R.ts (murni, dipakai juga
// backtest); di sini hanya: ambil state (cache job runner-state ≤ 90 dtk, atau hitung dari DB), last look, eksekusi.
// ---------------------------------------------------------------------------------------------
async function prosesExitF4R(
  posId: number,
  token: NonNullable<ReturnType<typeof getTokenById>>,
  price: number,
  tickKonfirmasi: number | null,
  effHigh: number,
  effLowTutup: number,
  umurMenit: number,
  naikKonfirmasi: (target: number) => boolean,
  turunKonfirmasi: (batas: number) => boolean,
): Promise<void> {
  const f = getConfig().uji.f4r;
  const pos = getPosition(posId);
  if (!pos || pos.status !== "OPEN" || pos.avg_entry_price === null || pos.tokens_qty <= 0) return;
  if (pos.highest_price === null || effHigh > pos.highest_price) updatePositionHighestPrice(pos.id, effHigh);

  let runner: RunnerUntukExit | null = null;
  const cache = bacaRunnerKini(pos.id);
  if (cache && Date.now() - cache.ts <= 90_000) {
    runner = { state: cache.state, skor: cache.skor, dataCukup: cache.dataCukup, struktur: { swingLowTerakhir: cache.swingLow !== null ? { ts: 0, harga: cache.swingLow, idx: -1 } : null, higherLowTerakhir: cache.higherLow, higherLow: cache.higherLow !== null ? true : null, breakdown: cache.breakdown, reclaim: cache.reclaim } };
  } else {
    try {
      const h = nilaiRunnerPosisi(pos, token, waktuMasukPosisi(pos));
      runner = { state: h.skor.state, skor: h.skor.skor, dataCukup: h.skor.dataCukup, struktur: h.metrik.struktur };
    } catch (err) {
      logger.warn({ err: String(err), positionId: pos.id }, "F4R: penilaian runner gagal — hanya lantai keras yang berlaku");
    }
  }
  const tps = pos.tp_json ? (JSON.parse(pos.tp_json) as Array<PlanTp & { done: boolean }>) : [];
  const tp1Selesai = tps.length > 0 ? tps.some((t) => t.done) : false;
  // TP2 + moonbag tanpa SL (user 14 Sep 2026) — hanya chain di uji.f4r.tp2Chains (bawaan Robinhood)
  const tp2Aktif = f.tp2Pct !== null && f.tp2Chains.includes(token.chain);
  const tp2Selesai = kvGet(`f4r_tp2_${pos.id}`) !== null;
  const moonbagTanpaSl = tp2Aktif && f.moonbagTanpaSlSetelahTp2;
  const k = putuskanExitF4R(
    { entry: pos.avg_entry_price, harga: price, umurMenit, tp1Selesai, tp2Selesai, slKini: pos.sl_price, runner, naikKonfirmasi, turunKonfirmasi, puncak: Math.max(pos.highest_price ?? 0, effHigh) },
    { lantaiKerasPct: f.lantaiKerasPct, lantaiTanpaDataPct: f.lantaiTanpaDataPct, lantaiSetelahTp1Pct: f.lantaiSetelahTp1Pct, lantaiSetelahTp1TanpaDataPct: f.lantaiSetelahTp1TanpaDataPct, bufferSwingPct: f.bufferSwingPct, skorTahan: f.skorTahan, keluarDistribusiHanyaSaatRugi: f.keluarDistribusiHanyaSaatRugi, tp1Pct: f.tp1Pct, tp1Porsi: f.tp1Porsi, timeStopMenit: f.timeStopMenit, minNaikPct: f.minNaikPct, minMenitState: f.minMenitState, tp2Pct: tp2Aktif ? f.tp2Pct : null, tp2Porsi: f.tp2Porsi, moonbagTanpaSl, trailingSetelahTp1Pct: f.trailingSetelahTp1Pct },
  );
  if (k.slBaru !== null && (pos.sl_price === null || Math.abs(k.slBaru - pos.sl_price) > pos.sl_price * 1e-9)) updatePositionSl(pos.id, k.slBaru);
  if (k.catatan) {
    const kunciC = `f4r_catatan_${pos.id}`;
    if (kvGet(kunciC) !== k.catatan) {
      kvSet(kunciC, k.catatan);
      logger.info(`F4R $${token.symbol ?? "?"} #${pos.id}: ${k.catatan}`);
      notifyChain(token.chain, `🧭 F4R $${token.symbol ?? "?"} #${pos.id}: ${k.catatan}`);
    }
  }
  if (k.aksi !== "jual") return;

  const nama = token.symbol ?? "?";
  if (k.label.startsWith("TP2+") && f.tp2Pct) {
    const target = pos.avg_entry_price * (1 + f.tp2Pct / 100);
    const pantauKini = Math.min(price, tickKonfirmasi ?? price);
    const ll = await lastLook(token, target, k.label, (nyata) => nyata >= target * 0.95);
    if (!ll.ok) return;
    // Fill TP realistis (rekon-paper.md (b)) — sama dengan jalur umum
    const hargaJual = fillTpPaper(target, Math.max(price, tickKonfirmasi ?? 0, effHigh), Math.min(pantauKini, ll.nyata ?? pantauKini));
    if (hargaJual === null) return;
    const fill = executeSell(getPosition(pos.id)!, null, hargaJual, k.porsi, k.label);
    if (!fill) return;
    kvSet(`f4r_tp2_${pos.id}`, String(Date.now()));
    if (moonbagTanpaSl) updatePositionSl(pos.id, null);
    notifyChain(token.chain, `🎯 F4R $${nama} #${pos.id}: ${k.alasan} → $${fill.usd.toFixed(2)}.${moonbagTanpaSl ? " Moonbag dipegang TANPA SL: tidak ada lantai, TSL, state, time stop, atau thesis stop — hanya rug likuiditas & jual manual." : ""}`);
    const sisa = getPosition(pos.id)!;
    if (sisa.tokens_qty * price < 0.5) { cancelPendingForPosition(pos.id); finishPosition(pos.id, "CLOSED", "F4R: TP2 selesai, sisa tak bernilai"); }
    return;
  }
  if (k.label.startsWith("TP+")) {
    const target = pos.avg_entry_price * (1 + f.tp1Pct / 100);
    const pantauKini = Math.min(price, tickKonfirmasi ?? price);
    const ll = await lastLook(token, target, `TP+${f.tp1Pct}%`, (nyata) => nyata >= target * 0.95);
    if (!ll.ok) return;
    const hargaJual = fillTpPaper(target, Math.max(price, tickKonfirmasi ?? 0, effHigh), Math.min(pantauKini, ll.nyata ?? pantauKini));
    if (hargaJual === null) return;
    const fill = executeSell(getPosition(pos.id)!, null, hargaJual, k.porsi, k.label);
    for (const t of tps) if (!t.done && t.naikPct <= f.tp1Pct + 1e-9) t.done = true;
    updatePositionTp(pos.id, JSON.stringify(tps));
    if (fill) notifyChain(token.chain, `🎯 F4R $${nama} #${pos.id}: ${k.alasan} → $${fill.usd.toFixed(2)}. Sisa ${Math.round((1 - k.porsi) * 100)}% dipegang menurut state runner (lantai ${f.lantaiSetelahTp1Pct}% dari masuk; TSL struktural saat RUNNER/EXPANSION).`);
    const sisa = getPosition(pos.id)!;
    if (sisa.tokens_qty * price < 0.5) { cancelPendingForPosition(pos.id); finishPosition(pos.id, "CLOSED", "F4R: TP1 selesai, sisa tak bernilai"); }
    return;
  }
  // SL / TSL / state / time stop: harga pemicu harus nyata menurut sumber independen
  const level = k.slBaru;
  const ll = await lastLook(token, price, k.label, level !== null && /^(SL_|TSL_)/.test(k.label) ? (nyata) => nyata <= level * 1.05 : undefined);
  if (!ll.ok) return;
  // SL/TSL: isi di bacaan TERBURUK sejak pengisian terakhir (rekon-paper.md (c)); keluar lain = harga pasar kini
  const hargaJual = /^(SL_|TSL_)/.test(k.label) && level !== null ? fillSlPaper(level, Math.min(effLowTutup, ll.nyata ?? effLowTutup)) : price;
  executeSell(getPosition(pos.id)!, null, hargaJual, 1, k.label);
  cancelPendingForPosition(pos.id);
  finishPosition(pos.id, "CLOSED", `F4R: ${k.alasan}`);
}

export function cancelPendingForPosition(positionId: number): void {
  for (const o of listPendingOrders(positionId)) {
    setOrderStatus(o.id, "CANCELLED");
  }
}

export function finishPosition(positionId: number, status: "CLOSED" | "RUG", reason: string): void {
  const pos = getPosition(positionId);
  if (!pos) return;
  // PENJAGA OVERLAP (PM-01b, 19 Sep 2026): sumbernya bisa lebih dari satu jalur bersamaan — tick "posisi"
  // yang dilepas watchdog tapi masih hidup di latar, ATAU job "posisi" & "pantau-cepat" (keduanya memanggil
  // processPosition untuk id yang sama) berjalan berdekatan. executeSell() sendiri sudah aman (baca ulang
  // qty dari DB sebelum menjual, jadi tidak pernah menjual dua kali), tapi TANPA penjaga ini finishPosition
  // bisa terpanggil dua kali untuk posisi yang SAMA: notifikasi Telegram dobel, dan yang lebih serius,
  // onPositionClosed() di bawah menambah step progresi modal / mengunci brankas SEKALI LAGI dari PnL yang
  // sama. Baca status TERBARU (bukan yang dibawa caller) — posisi yang sudah CLOSED/RUG/CANCELLED berarti
  // sudah diselesaikan jalur lain, jangan ulangi.
  if (pos.status !== "OPEN") return;
  closePosition(positionId, status, reason);
  // REKENING PAPER $40 (18 Sep 2026): kunci realized & bebaskan slot kebijakan. No-op untuk posisi yang tidak
  // terdaftar pada satu kebijakan pun (lookup Map, tanpa query).
  try { rekeningTutup(positionId, reason); } catch (err) { logger.warn({ err: String(err) }, "rekeningTutup gagal"); }
  // Rekam jejak wallet: early holder token yang me-rug kita diberi catatan buruk
  if (status === "RUG") void creditEarlyHoldersForToken(pos.token_id, "rug");
  const done = getPosition(positionId)!;
  const token = getTokenById(done.token_id);
  const pnl = done.realized_pnl_usd;

  const prog = onPositionClosed(pnl);
  if (prog.vaultLockUsd > 0) lockToVault(prog.vaultLockUsd);

  const emoji = status === "RUG" ? "💀" : pnl >= 0 ? "✅" : "🔻";
  notifyChain(token?.chain, 
    `${emoji} Posisi $${token?.symbol ?? "?"} DITUTUP (${reason}) — PnL: ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}\n` +
      `${prog.keterangan ? prog.keterangan + "\n" : ""}Dibuka ${formatJakarta(done.opened_at)}, modal $${done.capital_usd}.`,
  );
  const varianTutup = kvGet(`varian_posisi_${positionId}`);
  if (varianTutup && getConfig().telegram.varianSinyal.includes(varianTutup)) {
    notifySinyal(`${emoji} KELUAR ${varianTutup} — $${token?.symbol ?? "?"} (${token?.chain.toUpperCase() ?? "?"}) #${positionId}: ${reason}. Paper ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}.`);
  }
}

// Jual manual (tombol Telegram)
export function manualSell(positionId: number, fraction: number): boolean {
  const pos = getPosition(positionId);
  if (!pos || pos.status !== "OPEN" || pos.tokens_qty <= 0) return false;
  const token = getTokenById(pos.token_id);
  const price = token?.price_usd;
  if (!price) return false;
  executeSell(pos, null, price, fraction, "MANUAL");
  const after = getPosition(positionId)!;
  if (after.tokens_qty * price < 0.5) {
    cancelPendingForPosition(positionId);
    finishPosition(positionId, "CLOSED", "Jual manual");
  }
  return true;
}

// Tutup semua posisi UJI paper yang variannya tidak ada di `kecuali` (user 4 Sep 2026 14:45:
// "tes-nya saja matikan dulu" — posisi lama tes yang sudah dimatikan masih terbuka dan memakan
// jatah candle GMGN). Posisi proposal utama (tanpa varian) dibiarkan. Hanya paper; cermin live
// tetap berjalan bila posisi itu punya posisi live (tidak ada untuk varian yang dimatikan).
export function tutupSemuaUji(kecuali: Set<string>): string {
  let n = 0;
  let pnl = 0;
  const baris: string[] = [];
  for (const p of listOpenPositions()) {
    const v = kvGet(`varian_posisi_${p.id}`);
    if (!v || kecuali.has(v)) continue;
    const t = getTokenById(p.token_id);
    cancelPendingForPosition(p.id);
    if (p.tokens_qty > 0 && t?.price_usd) {
      executeSell(p, null, t.price_usd, 1, "UJI_DIHENTIKAN");
      finishPosition(p.id, "CLOSED", "Uji dihentikan (tes dimatikan)");
    } else {
      closePosition(p.id, "CLOSED", "Uji dihentikan (tes dimatikan)");
    }
    const after = getPosition(p.id)!;
    n++;
    pnl += after.realized_pnl_usd;
    baris.push(`${v} $${t?.symbol ?? "?"} ${after.realized_pnl_usd >= 0 ? "+" : ""}${after.realized_pnl_usd.toFixed(2)}`);
  }
  const sisa = listOpenPositions().map((p) => kvGet(`varian_posisi_${p.id}`) ?? "proposal");
  return `Ditutup ${n} posisi uji paper (PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}).\n${baris.join(", ")}\nMasih terbuka: ${sisa.length ? sisa.join(", ") : "-"}`;
}

// Stop darurat: batalkan semua order pending; opsional jual semua posisi.
export function emergencyStop(jualSemua: boolean): string {
  let cancelled = 0;
  for (const o of listPendingOrders()) {
    setOrderStatus(o.id, "CANCELLED");
    cancelled++;
  }
  let sold = 0;
  if (jualSemua) {
    for (const p of listOpenPositions()) {
      const t = getTokenById(p.token_id);
      if (t?.price_usd && p.tokens_qty > 0) {
        executeSell(p, null, t.price_usd, 1, "DARURAT");
        finishPosition(p.id, "CLOSED", "Stop darurat");
        sold++;
      }
    }
  }
  return `Stop darurat: ${cancelled} order dibatalkan${jualSemua ? `, ${sold} posisi dijual` : ""}.`;
}
