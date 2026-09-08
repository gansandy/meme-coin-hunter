import { getConfig } from "../config.js";
import {
  countProposalsSince,
  hasActiveProposalForToken,
  insertProposal,
  setTokenScore,
  setTokenStatus,
  type ProposalRow,
  type TokenRow,
} from "../db/repos.js";
import { catatKesehatan, simpanKeputusan, type CorongSiklus } from "../db/keputusanRepo.js";
import { ambilKandidat } from "../keputusan/kandidat.js";
import { jalankanPipa, type HasilPipa } from "../keputusan/pipa.js";
import type { Hasil, NamaGerbang } from "../keputusan/jenis.js";
import type { ScoreResult } from "../keputusan/skor.js";
import type { TradePlan } from "../dagang/strategi.js";
import { logger } from "../util/logger.js";
import { kvSet } from "../db/database.js";
import { jadwalkanDewanLatar } from "../belajar/dewanLatar.js";
import { bacaCallSmartMoney } from "../belajar/callSmartMoney.js";
import { catatSinyal } from "../belajar/sinyal.js";

// ============================================================================
// TICK PENILAIAN
//
// Mengambil kandidat → menjalankan pipa → menyimpan jejak → (AKTIF) menerapkan
// status token & membuat proposal. Di mode BAYANGAN tidak ada satu pun tulisan ke
// status/proposal — hanya jejak keputusan, untuk dibandingkan dengan sistem lama.
// Tiap siklus menulis corongnya ke tabel kesehatan.
// ============================================================================

export type Mode = "BAYANGAN" | "AKTIF";

// Bawaan AKTIF: v2 adalah sistem produksi (start.bat / systemd memanggil `npm start`
// tanpa env). BAYANGAN hanya bila diminta eksplisit — untuk membandingkan versi baru
// dengan yang sedang berjalan.
export function modeSekarang(): Mode {
  return (process.env.HUNTER_MODE ?? "AKTIF").toUpperCase() === "BAYANGAN" ? "BAYANGAN" : "AKTIF";
}

export interface NewProposalEvent {
  proposal: ProposalRow;
  token: TokenRow;
  plan: TradePlan;
  scoreResult: ScoreResult;
}
type ProposalHandler = (ev: NewProposalEvent) => void | Promise<void>;
const proposalHandlers: ProposalHandler[] = [];
export function onNewProposal(fn: ProposalHandler): void {
  proposalHandlers.push(fn);
}

let scanningPaused = false;
export function setPaused(p: boolean): void {
  scanningPaused = p;
}
export function isPaused(): boolean {
  return scanningPaused;
}

let siklusKe = 0;

function alasanUntukStatus(h: HasilPipa): string {
  const j = h.jejak;
  const penahan = j.gerbang.find((g) => g.nama === j.gerbangPenahan);
  const skor = j.skor === null ? "" : `Skor ${j.skor}/100 — `;
  if (j.hasil === "LOLOS") return `${skor}lolos semua gerbang`;
  return `${skor}${j.hasil} @${j.gerbangPenahan}: ${penahan?.alasan ?? "-"}`;
}

async function terapkanAktif(h: HasilPipa): Promise<boolean> {
  const cfg = getConfig();
  const t = h.fakta.token;
  const j = h.jejak;
  if (j.skor !== null) setTokenScore(t.id, j.skor);

  if (j.hasil === "TOLAK") {
    setTokenStatus(t.id, "REJECTED", alasanUntukStatus(h));
    return false;
  }
  if (j.hasil !== "LOLOS" || !h.plan || !h.skor) {
    setTokenStatus(t.id, "WATCHING", alasanUntukStatus(h));
    return false;
  }
  if (hasActiveProposalForToken(t.id)) return false;
  if (countProposalsSince(Date.now() - 3_600_000) >= cfg.screener.maxProposalPerJam) {
    setTokenStatus(t.id, "WATCHING", `${alasanUntukStatus(h)} — batas ${cfg.screener.maxProposalPerJam} proposal/jam tercapai`);
    return false;
  }

  const dist = j.gerbang.find((g) => g.nama === "distribusi");
  const dewan = j.gerbang.find((g) => g.nama === "dewanAi");
  const aliran = j.gerbang.find((g) => g.nama === "aliran");
  const perhatian = j.gerbang.find((g) => g.nama === "perhatian");
  const struktur = j.gerbang.find((g) => g.nama === "struktur");
  const ri = j.gerbang.find((g) => g.nama === "risikoImbalan");
  // TESIS EKSPLISIT (kerangka trenching user: sebelum entry harus tahu — kenapa beli,
  // di mana TP, apa yang membatalkan, berapa risiko). "BUY karena thesis, bukan caller."
  const early = j.lajur === "EARLY";
  const mengapa = [
    perhatian && !/Tidak ada konfirmasi/.test(perhatian.alasan) ? perhatian.alasan : "",
    aliran ? aliran.alasan : "",
    struktur && !/Tanpa data chart/.test(struktur.alasan) ? struktur.alasan : "",
    dist ? dist.alasan : "",
  ].filter(Boolean).join(" · ");
  const pembatal = [
    "likuiditas turun >50% dari puncak sejak masuk",
    "volume 1 jam tinggal <20% dari saat masuk (≥30 mnt)",
    "holder beku tapi volume naik (distribusi)",
    `harga −${ri?.bukti.slPct ?? cfg.strategi.stopLossPct}% dari rata-rata / support jebol`,
    early ? `time stop ${cfg.earlyCall.timeStopMenit} mnt bila belum +${cfg.earlyCall.timeStopMinNaikPct}%` : "",
  ].filter(Boolean).join("; ");
  const thesis = [
    `Skor ${j.skor}/100 (dasar ${j.faktaRingkas.dasarSkorPct as number}% bobot).`,
    dewan && dewan.bukti.total != null ? `Dewan AI: ${dewan.bukti.setuju}/${dewan.bukti.total} setuju.` : "",
    h.fakta.narasi.cocok.length > 0 ? `Narasi: ${h.fakta.narasi.cocok.join(", ")}.` : "",
    dist ? `Holder: ${dist.alasan}.` : "",
    j.bendera.length > 0 ? `Bendera: ${j.bendera.join(", ")}.` : "",
    `MENGAPA: ${mengapa || "lolos semua gerbang tanpa konfirmasi tambahan"}.`,
    `PEMBATAL: ${pembatal}.`,
    ri?.bukti.porsiBukti != null && (ri.bukti.porsiBukti as number) < 1 ? `UKURAN: ${Math.round((ri.bukti.porsiBukti as number) * 100)}% dari normal karena bukti belum penuh (skor ${j.skor}).` : "",
  ].filter(Boolean).join(" ");

  const mode = cfg.umum.modeEksekusi;
  // Mode AUTO "beli di support" (arahan user 3 Sep 2026, tidur sambil bot jalan):
  // hanya proposal yang SEMUA rung-nya order limit di support yang dieksekusi otomatis.
  // Proposal dengan rung market (beli saat terdeteksi — biasanya early tanpa chart)
  // tetap menunggu persetujuan manual. Matikan lewat autoAped.hanyaSupport=false.
  const semuaLimit = h.plan.rungs.length > 0 && h.plan.rungs.every((r) => r.targetPrice !== null);
  const callHood = bacaCallSmartMoney(t.id);
  const otomatis = mode === "AUTO" && (!cfg.autoAped.hanyaSupport || semuaLimit);
  const proposal = insertProposal({
    tokenId: t.id,
    score: j.skor ?? 0,
    checklist: j.checklist,
    riskFlags: j.bendera,
    thesis:
      (early ? "⚡ EARLY CALL (risiko tinggi). " : "") +
      (callHood?.sumber === "hood" ? `📡 Sinyal HOOD ${String(callHood.jenis ?? "")}${callHood.sinyalKe ? ` #${callHood.sinyalKe}` : ""}. ` : "") +
      (mode === "AUTO" && !otomatis ? "⏸ Tidak otomatis: rencana memakai beli market, bukan support. " : "") +
      thesis,
    plan: h.plan,
    status: otomatis ? "AUTO" : "PENDING",
  });
  // Buku sinyal: proposal = token lolos semua gerbang → fase "terkonfirmasi"
  catatSinyal({ tokenId: t.id, sumber: "proposal", kekuatan: j.skor ?? null, detail: `${early ? "early " : ""}skor ${j.skor} ${mode}${otomatis ? " otomatis" : ""}`, faseKe: "terkonfirmasi" });
  // Penanda lajur early — dibaca time stop di dagang/posisi.ts lewat proposal_id
  if (early) kvSet(`early_proposal_${proposal.id}`, "1");
  setTokenStatus(t.id, "PROPOSED");
  logger.info(`PROPOSAL #${proposal.id}${early ? " ⚡EARLY" : ""}: ${t.symbol ?? t.address} skor ${j.skor} (${mode})`);
  for (const fn of proposalHandlers) {
    await Promise.resolve(fn({ proposal, token: t, plan: h.plan, scoreResult: h.skor })).catch((err) =>
      logger.warn({ err: String(err) }, "proposalHandler gagal"),
    );
  }
  // Dewan AI belakangan: bersidang SESUDAH proposal terkirim, dengan bahan narasi
  if (cfg.dewanAi.aktif && !cfg.dewanAi.diJalurKeputusan) {
    jadwalkanDewanLatar({ proposal, token: t, jejak: j, plan: h.plan });
  }
  return true;
}

export async function decisionTick(): Promise<void> {
  if (scanningPaused) return;
  const mode = modeSekarang();
  const mulai = Date.now();
  siklusKe++;
  const kand = await ambilKandidat(10, 40);
  const corong: CorongSiklus = {
    pada: mulai, durasiMs: 0, kandidat: kand.penuh.length + kand.hemat.length,
    penuh: kand.penuh.length, hemat: kand.hemat.length,
    perHasil: { LOLOS: 0, TAHAN: 0, TOLAK: 0, TIDAK_TAHU: 0 },
    perGerbang: {}, tidakTahuKarena: {}, proposal: 0,
  };
  if (corong.kandidat === 0) {
    corong.durasiMs = Date.now() - mulai;
    catatKesehatan("siklus", corong);
    return;
  }

  const catat = async (h: HasilPipa | null) => {
    if (!h) return;
    simpanKeputusan(h.jejak);
    corong.perHasil[h.jejak.hasil]++;
    if (h.jejak.gerbangPenahan) {
      const g = h.jejak.gerbangPenahan as NamaGerbang;
      corong.perGerbang[g] = (corong.perGerbang[g] ?? 0) + 1;
    }
    if (h.jejak.hasil === "TIDAK_TAHU") {
      const penahan = h.jejak.gerbang.find((g) => g.nama === h.jejak.gerbangPenahan);
      for (const f of penahan?.faktaHilang ?? []) corong.tidakTahuKarena[f] = (corong.tidakTahuKarena[f] ?? 0) + 1;
    }
    if (mode === "AKTIF") {
      const jadi = await terapkanAktif(h);
      if (jadi) corong.proposal++;
    }
  };

  // LAJUR EARLY DULU. Token early bernilai di menit-menit awal, dan dijalankan di
  // akhir siklus ia selalu menabrak jendela ban GMGN yang baru dipicu lajur normal
  // (8 evaluasi early → 7 ditunda, 1 tercatat). Early mendapat jatah GMGN yang
  // masih segar; lajur normal menyusul.
  corong.early = kand.early.length;
  corong.earlyLolos = 0;
  for (const t of kand.early) {
    const h = await jalankanPipa(t.id, "PENUH", mode, "EARLY").catch((err) => {
      logger.warn({ err: String(err), token: t.symbol ?? t.address }, "pipa early gagal");
      return null;
    });
    if (h?.jejak.hasil === "LOLOS") corong.earlyLolos++;
    await catat(h);
  }

  // Jalur PENUH: paralel terbatas (host berbeda punya antrean sendiri; 4 cukup
  // agar GMGN tidak dibanjiri). Jalur HEMAT: tanpa API, berurutan dan cepat.
  // BAYANGAN menumpang pengayaan sistem lama, jadi cukup 2 paralel (candle saja);
  // AKTIF memegang semua sumber sendiri — 4 (host berbeda punya antrean sendiri).
  // 3 paralel di AKTIF: 4 menumpuk 16 permintaan GMGN sekaligus dan memicu ban
  // (32× RATE_LIMIT_BANNED dalam 2 menit) — yang kena ban pulang null → TIDAK_TAHU.
  const PARALEL = mode === "BAYANGAN" ? 2 : 3;
  for (let i = 0; i < kand.penuh.length; i += PARALEL) {
    const batch = kand.penuh.slice(i, i + PARALEL);
    const hasil = await Promise.all(
      batch.map((t) =>
        jalankanPipa(t.id, "PENUH", mode).catch((err) => {
          logger.warn({ err: String(err), token: t.symbol ?? t.address }, "pipa gagal");
          return null;
        }),
      ),
    );
    for (const h of hasil) await catat(h);
  }
  for (const t of kand.hemat) {
    await catat(await jalankanPipa(t.id, "HEMAT", mode).catch(() => null));
  }

  corong.durasiMs = Date.now() - mulai;
  catatKesehatan("siklus", corong);
  const ph = corong.perHasil;
  logger.info(
    `Penilaian #${siklusKe} [${mode}]: ${corong.kandidat} token (${corong.penuh} penuh, ${corong.hemat} hemat) dalam ${(corong.durasiMs / 1000).toFixed(1)}s — ` +
      `LOLOS ${ph.LOLOS}, TAHAN ${ph.TAHAN}, TOLAK ${ph.TOLAK}, TIDAK_TAHU ${ph.TIDAK_TAHU}` +
      (mode === "AKTIF" ? `, proposal ${corong.proposal}` : "") +
      (kand.ulang ? `, ulang ${kand.ulang}` : "") +
      (kand.early.length ? `, early ${corong.earlyLolos}/${kand.early.length}` : ""),
  );
}
