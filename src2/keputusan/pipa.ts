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
import { kegagalanBerturut } from "../db/keputusanRepo.js";
import { catatObservasi, HORIZON_BEKU } from "../belajar/observasiLedger.js";
import { AMBANG_BUNDLE } from "./bundleSkor.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PIPA KEPUTUSAN — satu-satunya tempat "ambil / tidak" diputuskan.
//
// Semua gerbang DIJALANKAN (murah, tanpa API — API hanya di perakit fakta),
// supaya jejaknya lengkap walau sudah tertahan di gerbang awal: user bisa lihat
// "gagal di syarat pasar, dan kalaupun lolos, distribusinya juga buruk".
// Tidak ada panggilan LLM di pipa. Gerbang "dewanAi" (beberapa model AI lewat NVIDIA NIM)
// DIBUANG 10 Sep 2026: 0 suara nyata dari 57.985 keputusan 3 hari — sejak 3 Sep ia selalu
// LOLOS otomatis ("bersidang belakangan") sehingga hasil gerbang lain tidak pernah berubah.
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

const URUT: NamaGerbang[] = ["syaratPasar", "eksekusi", "keamanan", "distribusi", "aliran", "struktur", "perhatian", "persona", "risikoImbalan"];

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

/**
 * SHADOW GERBANG BUNDLE (BUNDLE-SKOR-1, 18 Sep 2026). Setiap keputusan yang menyentuh bundle — LOLOS maupun
 * TOLAK, dikirim sebagai kartu maupun tidak — dicatat ke `observasi_ledger` varian BG dengan `bundle_pct`,
 * `alasan_tolak` dan `vonis_lama` (vonis aturan LAMA `bundle > 40 % → TOLAK`). Dari situ bisa dihitung berapa
 * kartu yang dulu ditolak kini lolos dan bagaimana hasilnya ke depan (2× / rug) dibanding yang tetap ditolak.
 * Tidak pernah melempar: shadow tidak boleh menjatuhkan pipa keputusan.
 */
function catatShadowBundle(f: TokenFakta, gerbang: HasilGerbang[], akhir: { hasil: Hasil; penahan: NamaGerbang | null }): void {
  try {
    const dist = gerbang.find((g) => g.nama === "distribusi");
    const bundlePct = dist?.bukti.bundlePct;
    if (typeof bundlePct !== "number") return;                     // bundle tidak diketahui → tidak ada yang dibandingkan
    const penahan = akhir.penahan ? gerbang.find((g) => g.nama === akhir.penahan) : undefined;
    const pada = Date.now();
    catatObservasi({
      varian: "BG",
      aturan: "BUNDLE",
      nilaiAmbang: { ...AMBANG_BUNDLE },
      pada,
      chain: f.token.chain,
      ca: f.token.address,
      tokenId: f.token.id,
      symbol: f.token.symbol,
      status: akhir.hasil === "TOLAK" ? "ditolak" : akhir.hasil === "LOLOS" ? "lulus" : "observasi",
      missingRequired: dist?.faktaHilang ?? [],
      hilang: f.token.price_usd && f.token.price_usd > 0 ? [] : ["harga"],
      alasan: dist?.alasan ?? "",
      observedScore: null, observedMax: null, coverage: null,
      entryHarga: f.token.price_usd ?? null,
      entrySumber: "token.price_usd",
      quotePada: pada, pemicuPada: pada, alertDilihatPada: null,
      horizonJam: HORIZON_BEKU.BG,
      invalidasiHarga: null, tp1Harga: null, tp2Harga: null,
      kartuDikirim: akhir.hasil === "LOLOS",
      posisiDibuka: false,
      bundlePct,
      alasanTolak: akhir.hasil === "TOLAK" ? `@${akhir.penahan}: ${penahan?.alasan ?? "-"}` : null,
      vonisLama: (dist?.bukti.bundleVonisLama as "tolak" | "lolos" | undefined) ?? null,
      bundleStruktural: dist?.bukti.bundleStruktural === true,
    });
  } catch (err) {
    logger.debug({ err: String(err) }, "shadow bundle gagal dicatat (diabaikan)");
  }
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

  const akhir = tentukanHasil(gerbang);
  if (akhir.hasil !== "LOLOS") plan = null;

  let cobaLagiPada: number | null = null;
  if (akhir.hasil === "TIDAK_TAHU") cobaLagiPada = jadwalCobaLagi(k.gagalBerturut);
  else if (akhir.hasil === "TAHAN") cobaLagiPada = Date.now() + 5 * 60_000;

  // Ringkasan gerbang ke checklist (untuk Telegram yang membaca checklist)
  for (const g of gerbang) {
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
  catatShadowBundle(f, gerbang, akhir);
  logger.debug(`Pipa $${f.token.symbol ?? "?"}: ${akhir.hasil}${akhir.penahan ? " @" + akhir.penahan : ""} skor ${skor.score} (${jalur})`);
  return { jejak, fakta: f, skor, plan };
}
