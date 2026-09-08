import { getConfig } from "../config.js";
import { getProposal, type ProposalRow, type TokenRow } from "../db/repos.js";
import { kvSet } from "../db/database.js";
import type { JejakKeputusan } from "../keputusan/jenis.js";
import type { TradePlan } from "../dagang/strategi.js";
import { buildDossier, ringkasRencana, runDewanAi, type HasilDewan } from "./dewanAi.js";
import { kumpulkanNarasi, teksNarasi, type BahanNarasi } from "./narasiSosial.js";
import { logger } from "../util/logger.js";

// ============================================================================
// DEWAN AI BELAKANGAN (keputusan user 3 Sep 2026 sore)
//
// Ukuran 4 hari: 0 veto dari 17 sidang lajur normal, posisi yang disetujui vs
// ditolak Dewan sama-sama ~37% menang, median tunggu 72 dtk. Dewan tidak lagi
// menahan proposal: proposal dikirim dulu, Dewan bersidang sesudahnya dengan
// bahan narasi (website, profil, X), dan hasilnya dikirim sebagai CATATAN yang
// membalas pesan proposal. Satu sidang sekaligus supaya NIM tidak dibanjiri.
// ============================================================================

export interface CatatanDewan {
  pada: number;
  durasiMs: number;
  setuju: number;
  total: number;
  narasi: HasilDewan["narasi"];
  votes: HasilDewan["votes"];
  sumberNarasi: string[];
}

type Pengirim = (text: string, replyTo?: number | null) => Promise<number | null>;
let kirim: Pengirim | null = null;
export function pasangPengirimDewan(fn: Pengirim): void { kirim = fn; }

interface Tugas { proposal: ProposalRow; token: TokenRow; jejak: JejakKeputusan; plan: TradePlan }
const antrean: Tugas[] = [];
let sibuk = false;

export function jadwalkanDewanLatar(t: Tugas): void {
  antrean.push(t);
  void proses();
}

async function proses(): Promise<void> {
  if (sibuk) return;
  sibuk = true;
  try {
    while (antrean.length > 0) {
      const t = antrean.shift()!;
      try { await sidang(t); } catch (err) { logger.warn({ err: String(err) }, `Dewan latar gagal untuk proposal #${t.proposal.id}`); }
    }
  } finally { sibuk = false; }
}

const LABEL_NARASI: Record<string, string> = {
  ASLI: "✅ ASLI", IKUT_IKUTAN: "🟡 IKUT-IKUTAN", TIDAK_JELAS: "⚪ TIDAK JELAS", BERBAU_SCAM: "🚩 BERBAU SCAM",
};

async function sidang(t: Tugas): Promise<void> {
  const t0 = Date.now();
  const bahan = await kumpulkanNarasi(t.token);
  const narasi = teksNarasi(bahan);
  const umurMenit = t.token.pair_created_at ? (Date.now() - t.token.pair_created_at) / 60_000 : null;
  const dossier = buildDossier({
    token: t.token,
    skor: t.jejak.skor ?? 0,
    checklist: t.jejak.checklist,
    bendera: t.jejak.bendera,
    lajur: t.jejak.lajur,
    umurMenit,
    gerbang: t.jejak.gerbang.map((g) => ({ nama: g.nama, hasil: g.hasil, alasan: g.alasan })),
    rencana: ringkasRencana(t.plan),
    narasi,
  });
  const hasil = await runDewanAi(dossier, {
    subjek: `$${t.token.symbol ?? "?"} (${t.token.chain}) — proposal #${t.proposal.id}${t.jejak.lajur === "EARLY" ? " ⚡early" : ""} [latar]`,
  });
  if (!hasil) return;
  const catatan: CatatanDewan = {
    pada: Date.now(), durasiMs: Date.now() - t0, setuju: hasil.setuju, total: hasil.total,
    narasi: hasil.narasi, votes: hasil.votes, sumberNarasi: bahan.sumber,
  };
  kvSet(`dewan_proposal_${t.proposal.id}`, JSON.stringify(catatan));
  const p = getProposal(t.proposal.id);
  if (kirim) await kirim(pesanDewan(t.token, t.proposal.id, hasil, bahan, p?.status ?? t.proposal.status), p?.telegram_msg_id ?? null);
}

function pesanDewan(token: TokenRow, proposalId: number, h: HasilDewan, b: BahanNarasi, status: string): string {
  const nar = h.narasi;
  const baris: string[] = [`🧠 Dewan AI — $${token.symbol ?? "?"} (proposal #${proposalId}) · catatan, tidak memveto`];
  if (h.dewanMati) baris.push("Semua model AI error — tidak ada penilaian.");
  else {
    baris.push(`Suara: ${h.setuju}/${h.total} setuju`);
    if (nar) baris.push(`Narasi: ${LABEL_NARASI[nar.kelas] ?? nar.kelas}${nar.meta ? ` · meta: ${nar.meta}` : ""}\n${nar.alasan}`);
    else baris.push("Narasi: (model tidak memberi penilaian narasi)");
    for (const v of h.votes) {
      if (v.keputusan === "ERROR") continue;
      baris.push(`• ${v.model.split("/")[1] ?? v.model}: ${v.keputusan}${v.keyakinan !== null ? ` (${v.keyakinan}%)` : ""} — ${v.alasan}`);
    }
  }
  const tanpaX = getConfig().narasiSosial.xApiKey ? "" : "; X belum dipasang";
  baris.push(`Bahan: ${b.sumber.length ? b.sumber.join(", ") : `tidak ada data sosial (tanpa profil DexScreener/website${tanpaX})`}`);
  if (nar?.kelas === "BERBAU_SCAM" && (status === "APPROVED" || status === "AUTO")) {
    baris.push("⚠️ Posisi sudah terbuka — ini hanya catatan. Pertimbangkan keluar manual bila alasannya masuk akal.");
  }
  return baris.join("\n");
}
