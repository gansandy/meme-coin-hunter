import { rakitFakta, type TokenFakta } from "../fakta/fakta.js";
import { buatKonteks, type Konteks } from "./konteks.js";
import {
  jadwalCobaLagi,
  type Bendera,
  type ChecklistItem,
  type Hasil,
  type HasilGerbang,
  type JejakKeputusan,
  type Lajur,
  type NamaGerbang,
} from "./jenis.js";
import { hitungSkor, type ScoreResult } from "./skor.js";
import { gerbangSyaratPasar } from "./gerbang/syaratPasar.js";
import { gerbangEksekusi } from "./gerbang/eksekusi.js";
import { gerbangKeamanan } from "./gerbang/keamanan.js";
import { gerbangDistribusi } from "./gerbang/distribusi.js";
import { gerbangAliran } from "./gerbang/aliran.js";
import { gerbangStruktur } from "./gerbang/struktur.js";
import { gerbangPerhatian } from "./gerbang/perhatian.js";
import { gerbangPersona } from "./gerbang/persona.js";
import { gerbangRisikoImbalan } from "./gerbang/risikoImbalan.js";
import type { TradePlan } from "../dagang/strategi.js";
import { buildDossier, ringkasRencana, runDewanAi } from "../belajar/dewanAi.js";
import { kegagalanBerturut } from "../db/keputusanRepo.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PIPA KEPUTUSAN — satu-satunya tempat "ambil / tidak" diputuskan.
//
// Semua gerbang DIJALANKAN (murah, tanpa API — API hanya di perakit fakta),
// supaya jejaknya lengkap walau sudah tertahan di gerbang awal: user bisa lihat
// "gagal di syarat pasar, dan kalaupun lolos, distribusinya juga buruk".
// Kecuali Dewan AI: hanya bila semua gerbang lain LOLOS (memakai API).
//
// Hasil akhir: TOLAK di mana pun → TOLAK (penahan = TOLAK pertama). Selain itu
// gerbang pertama dalam urutan yang bukan LOLOS menentukan (TIDAK_TAHU / TAHAN).
// ============================================================================

export interface HasilPipa {
  jejak: JejakKeputusan;
  fakta: TokenFakta;
  skor: ScoreResult | null;
  plan: TradePlan | null;
}

const URUT: NamaGerbang[] = ["syaratPasar", "eksekusi", "keamanan", "distribusi", "aliran", "struktur", "perhatian", "persona", "risikoImbalan", "dewanAi"];

function tentukanHasil(gerbang: HasilGerbang[]): { hasil: Hasil; penahan: NamaGerbang | null } {
  const urut = [...gerbang].sort((a, b) => URUT.indexOf(a.nama) - URUT.indexOf(b.nama));
  const tolakPertama = urut.find((g) => g.hasil === "TOLAK");
  if (tolakPertama) return { hasil: "TOLAK", penahan: tolakPertama.nama };
  const bukanLolos = urut.find((g) => g.hasil !== "LOLOS");
  if (!bukanLolos) return { hasil: "LOLOS", penahan: null };
  return { hasil: bukanLolos.hasil, penahan: bukanLolos.nama };
}

function ukur<T extends HasilGerbang>(fn: () => T): T {
  const t0 = Date.now();
  const r = fn();
  r.durasiMs = Date.now() - t0;
  return r;
}

export async function jalankanPipa(
  tokenId: number,
  jalur: "PENUH" | "HEMAT",
  mode: "BAYANGAN" | "AKTIF",
  lajur: Lajur = "NORMAL",
): Promise<HasilPipa | null> {
  const f = await rakitFakta(tokenId, jalur, { pakaiDbJikaSegar: mode === "BAYANGAN" });
  if (!f) return null;
  const k: Konteks = buatKonteks(f.token.chain, mode, kegagalanBerturut(tokenId), lajur);

  const gerbang: HasilGerbang[] = [];
  gerbang.push(ukur(() => gerbangSyaratPasar(f, k)));
  gerbang.push(ukur(() => gerbangEksekusi(f, k)));
  gerbang.push(ukur(() => gerbangKeamanan(f, k)));
  gerbang.push(ukur(() => gerbangDistribusi(f, k)));
  gerbang.push(ukur(() => gerbangAliran(f, k)));
  gerbang.push(ukur(() => gerbangStruktur(f, k)));
  gerbang.push(ukur(() => gerbangPerhatian(f, k)));
  gerbang.push(ukur(() => gerbangPersona(f, k)));

  // Bendera gabungan dari semua gerbang → skor
  const benderaSemua: Bendera[] = [...new Set(gerbang.flatMap((g) => g.bendera))];
  const skor = hitungSkor(f, k, benderaSemua);
  const ri = ukur(() => gerbangRisikoImbalan(f, k, skor, benderaSemua));
  gerbang.push(ri);
  let plan: TradePlan | null = ri.plan;

  const checklist: ChecklistItem[] = [...skor.checklist];

  // Dewan AI — hanya bila semua gerbang lain LOLOS (memakai API)
  const sementara = tentukanHasil(gerbang);
  if (sementara.hasil === "LOLOS" && plan && !k.cfg.dewanAi.diJalurKeputusan) {
    // Dewan AI belakangan (3 Sep 2026 sore): proposal dikirim dulu, Dewan bersidang
    // sesudahnya sebagai pembaca narasi (mesin/penilaian.ts → belajar/dewanLatar.ts).
    gerbang.push({ nama: "dewanAi", hasil: "LOLOS", alasan: k.cfg.dewanAi.aktif ? "Dewan AI bersidang belakangan sebagai pembaca narasi — tidak menunda, tidak memveto" : "Dewan AI nonaktif", bukti: { latar: true }, bendera: [], faktaHilang: [], durasiMs: 0 });
  } else if (sementara.hasil === "LOLOS" && plan) {
    const t0 = Date.now();
    const dewan = await runDewanAi(
      buildDossier({
        token: f.token,
        skor: skor.score,
        dasarSkorPct: skor.bobotTerpakaiPct,
        checklist,
        bendera: benderaSemua,
        lajur: k.lajur,
        umurMenit: f.umurMenit ?? null,
        gerbang: gerbang.map((g) => ({ nama: g.nama, hasil: g.hasil, alasan: g.alasan })),
        rencana: ringkasRencana(plan),
      }),
      { subjek: `$${f.token.symbol ?? "?"} (${f.token.chain}) — skor ${skor.score}/100${k.lajur === "EARLY" ? " ⚡early" : ""}` },
    );
    if (dewan) {
      for (const v of dewan.votes) {
        checklist.push({
          label: `🤖 ${v.model.split("/")[1] ?? v.model}`,
          ok: v.keputusan === "SETUJU" ? true : v.keputusan === "TOLAK" ? false : null,
          detail: `${v.keputusan}${v.keyakinan !== null ? ` (${v.keyakinan}%)` : ""} — ${v.alasan}`,
        });
      }
      const bukti = { setuju: dewan.setuju, total: dewan.total, butuh: k.cfg.dewanAi.minSetuju, dewanMati: dewan.dewanMati, modelError: dewan.votes.length - dewan.total };
      // Lajur EARLY tanpa veto (keputusan user 3 Sep 2026): suara tetap dicatat,
      // bendera DEWAN_TIDAK_SETUJU dipasang bila dewan menolak — untuk diukur.
      const hanyaCatatan = k.lajur === "EARLY" && !k.cfg.dewanAi.vetoLajurEarly;
      if (hanyaCatatan) {
        const setuju = !dewan.dewanMati && !dewan.kurangSuara && dewan.lolos;
        gerbang.push({
          nama: "dewanAi",
          hasil: "LOLOS",
          alasan: `Dewan AI ${dewan.setuju}/${dewan.total} setuju — hanya catatan di lajur early, tidak memveto${setuju ? "" : " (dewan tidak setuju / tidak cukup suara)"}`,
          bukti: { ...bukti, hanyaCatatan: true },
          bendera: setuju ? [] : ["DEWAN_TIDAK_SETUJU"],
          faktaHilang: [],
          durasiMs: Date.now() - t0,
        });
      } else if (dewan.dewanMati) {
        gerbang.push({ nama: "dewanAi", hasil: k.cfg.dewanAi.lolosSaatDewanMati ? "LOLOS" : "TIDAK_TAHU", alasan: "Semua model AI error — " + (k.cfg.dewanAi.lolosSaatDewanMati ? "diloloskan sesuai setelan" : "sinyal ditahan, dicoba lagi"), bukti, bendera: [], faktaHilang: ["jawaban Dewan AI"], durasiMs: Date.now() - t0 });
      } else if (dewan.kurangSuara) {
        gerbang.push({ nama: "dewanAi", hasil: "TIDAK_TAHU", alasan: `Hanya ${dewan.total} dari ${dewan.votes.length} model menjawab — satu suara bukan keputusan dewan, dicoba lagi`, bukti, bendera: [], faktaHilang: ["jawaban Dewan AI"], durasiMs: Date.now() - t0 });
      } else if (!dewan.lolos) {
        gerbang.push({ nama: "dewanAi", hasil: "TAHAN", alasan: `Dewan AI hanya ${dewan.setuju}/${dewan.total} setuju (butuh ${k.cfg.dewanAi.minSetuju})`, bukti, bendera: [], faktaHilang: [], durasiMs: Date.now() - t0 });
      } else {
        gerbang.push({ nama: "dewanAi", hasil: "LOLOS", alasan: `Dewan AI ${dewan.setuju}/${dewan.total} setuju`, bukti, bendera: [], faktaHilang: [], durasiMs: Date.now() - t0 });
      }
    } else {
      gerbang.push({ nama: "dewanAi", hasil: "LOLOS", alasan: "Dewan AI nonaktif", bukti: {}, bendera: [], faktaHilang: [], durasiMs: 0 });
    }
  }

  const akhir = tentukanHasil(gerbang);
  if (akhir.hasil !== "LOLOS") plan = null;

  let cobaLagiPada: number | null = null;
  if (akhir.hasil === "TIDAK_TAHU") cobaLagiPada = jadwalCobaLagi(k.gagalBerturut);
  else if (akhir.hasil === "TAHAN") cobaLagiPada = Date.now() + 5 * 60_000;

  // Ringkasan gerbang ke checklist (untuk Telegram/dossier lama yang membaca checklist)
  for (const g of gerbang) {
    if (g.nama === "dewanAi") continue;
    checklist.unshift({ label: `🚪 ${g.nama}`, ok: g.hasil === "LOLOS" ? true : g.hasil === "TIDAK_TAHU" ? null : false, detail: g.alasan });
  }

  const jejak: JejakKeputusan = {
    tokenId: f.token.id,
    pada: Date.now(),
    mode,
    hasil: akhir.hasil,
    gerbangPenahan: akhir.penahan,
    skor: skor.score,
    persona: k.persona.id,
    gerbang,
    checklist,
    bendera: benderaSemua,
    cobaLagiPada,
    jalur,
    lajur,
    faktaRingkas: {
      simbol: f.token.symbol, chain: f.token.chain, harga: f.token.price_usd, mcap: f.token.mcap_usd,
      likuiditas: f.token.liquidity_usd, vol1h: f.token.vol1h_usd, vol24h: f.token.vol24h_usd,
      holder: f.holders.holderCount ?? f.token.holder_count, umurMenit: f.umurMenit === null ? null : Math.round(f.umurMenit),
      asalKeamanan: f.asalKeamanan, asalCandle: f.asalCandle, hilang: f.hilang, durasiFaktaMs: f.durasiMs,
      dasarSkorPct: skor.bobotTerpakaiPct, komponen: skor.komponen,
    },
  };
  logger.debug(`Pipa $${f.token.symbol ?? "?"}: ${akhir.hasil}${akhir.penahan ? " @" + akhir.penahan : ""} skor ${skor.score} (${jalur})`);
  return { jejak, fakta: f, skor, plan };
}
