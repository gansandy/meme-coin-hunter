// KARTU INTEL (25 Sep 2026) — "keunggulan informasi manusia", versi data: apa yang biasa dicek trader hebat
// secara manual sebelum/sesudah masuk (PDF spyzer & Shinra: docs/riset/pdf/PEMAHAMAN-PDF-SPYZER.md §2 gerbang
// bundel/manipulasi, §4 menemukan trade & "siapa di dalam", §13 prosedur keputusan Claude langkah 3-5).
//
// Dua lapis, sama pola dengan belajar/katalis.ts & pipa/deepAnalysis.ts:
//   (a) nilaiIntel — FUNGSI MURNI, tanpa jaringan/DB. Menerima fakta yang SUDAH diekstrak/dinormalkan (IntelInput)
//       → daftar bendera {kode, level, teks, angka}. Dipakai riset & (kelak) kartu Telegram.
//   (b) kumpulkanIntel — pengumpul: GMGN OpenAPI (fetchTokenInfo, fetchSecurityOpen, fetchTopHoldersMentah — 3
//       panggilan jaringan, ≤ 6 sesuai batas tugas) + DB lokal (tokens, katalis_token/klaster, kol_alert,
//       buku_call, thesis_kol — tanpa biaya jaringan).
//
// ATURAN DATA (sama dengan pipa/deepAnalysis.ts): data hilang = UNKNOWN (❔), BUKAN hijau. UNKNOWN tidak pernah
// dianggap aman dan tidak masuk skor merah/kuning/hijau.
//
// INI HANYA KARTU INFORMASI — bukan gerbang, bukan keputusan beli, dan TIDAK menyentuh posisi/eksekusi.
import type { Chain } from "../collectors/types.js";
import { jakartaHour } from "../util/time.js";

// ═══════════════════════════ (a) TIPE & AMBANG ═══════════════════════════

export type IntelLevel = "merah" | "kuning" | "hijau" | "unknown";
const URUT_LEVEL: Record<IntelLevel, number> = { merah: 0, kuning: 1, hijau: 2, unknown: 3 };
export const IKON_LEVEL: Record<IntelLevel, string> = { merah: "🔴", kuning: "🟡", hijau: "🟢", unknown: "❔" };

export interface IntelBendera {
  kode: string;
  level: IntelLevel;
  teks: string;
  angka: number | null;
}

export interface IntelRingkas {
  merah: number;
  kuning: number;
  hijau: number;
  unknown: number;
  teks: string; // "🔴3 🟡2 🟢6 ❔4"
}

export interface IntelHasil {
  bendera: IntelBendera[]; // sudah diurut merah → kuning → hijau → unknown
  ringkas: IntelRingkas;
}

/** Fakta SUDAH diekstrak/dinormalkan (persen 0-100, detik/jam sudah dihitung) — nilaiIntel tidak membaca mentah GMGN. */
export interface IntelInput {
  keamanan: {
    honeypot: boolean | null;
    mintAktif: boolean | null; // solana: renounced_mint === 0
    freezeAktif: boolean | null; // solana: renounced_freeze_account === 0
    pajakBeliPct: number | null;
    pajakJualPct: number | null;
  };
  holder: {
    top1NonLpPct: number | null; // holder non-LP terbesar (bukan agregat top-10)
    top10Pct: number | null;
  };
  pasar: {
    umurJam: number | null;
    mcapUsd: number | null;
    vol24hUsd: number | null;
    vol1hUsd: number | null;
    feeSol: number | null; // total fee dibayar (SOL) — GMGN total_fee
  };
  akunX: {
    renameCount: number | null; // twitter_rename_count
    tweetDihapusCount: number | null; // twitter_del_post_token_count
    tokenDibuatAkun: number | null; // twitter_create_token_count
  };
  dev: {
    tokenDibuatCount: number | null; // creator_created_count / creator_open_count
    statusCreator: string | null; // creator_token_status (info, apa adanya)
    funder: string | null; // fund_from
    funderJedaDetik: number | null; // |lahir_token - fund_from_ts| detik
  };
  tiruan: {
    nTokenKlaster24j: number | null; // katalis_klaster.n_token untuk klaster token ini
    apakahPemimpin: boolean | null; // pemimpin_ca klaster === token ini
    poolAnomali: boolean | null; // belajar/katalis.ts poolAnomali() atas holder token ini
  };
  kol: {
    handleUnikBeli: number | null; // handle unik yang BELI (kol_alert + buku_call)
    adaJual: boolean | null; // ada handle yang JUAL token ini
    koordinasiCepat: boolean | null; // >= 3 handle beli dalam 2 mnt sejak lahir token
    thesisTerakhir: string | null; // thesis_kol terbaru, dipotong
  };
  waktu: {
    chain: Chain;
    jamWib: number | null; // jam kartu dibuat (bukan jam lahir token)
  };
}

/** Ambang — sumber PDF/instruksi tugas ditulis di tiap komentar. */
export const AMBANG_INTEL = {
  pajakMerahPct: 10, // instruksi tugas: "pajak > 10% → MERAH"
  holderKuningPct: 3.5, // PDF §2 tabel: "Top holder non-LP ≤ 3,5% suplai per dompet"
  holderMerahPct: 10, // instruksi tugas
  top10MerahPct: 50, // instruksi tugas: "top10 > 50% merah"
  umurMudaJam: 6, // PDF §2: "token muda"
  volMcMerahRasio: 0.8, // PDF §2: "VOL < 80% MC = hampir pasti bundel"
  volMcHijauRasio: 1, // PDF §2: "VOL ≥ MC hijau"
  feeSolPerMcUnit: 0.5, // PDF §2 & §13: "MC $15K harus > 0,5 SOL fee dibayar"
  feeMcUnitUsd: 15_000,
  renameKuning: 1,
  renameMerah: 2, // instruksi tugas: "rename ≥ 2 → kuning/merah"
  xPabrikMerah: 3, // instruksi tugas: twitter_create_token_count ≥ 3
  devPabrikMerah: 50, // instruksi tugas: creator_open_count ≥ 50
  devFunderJedaKuningDetik: 3_600, // instruksi tugas: "< 1 jam → kuning"
  jamMalamMulai: 18, // instruksi tugas & MEMORY jamWib: Solana malam 18–04 hijau
  jamMalamSampai: 4,
} as const;

// ═══════════════════════════ (a) PENILAI MURNI ═══════════════════════════

function b(kode: string, level: IntelLevel, teks: string, angka: number | null = null): IntelBendera {
  return { kode, level, teks, angka };
}

/** FUNGSI MURNI — tanpa jaringan/DB. Data null pada satu cek → bendera 'unknown' untuk cek itu saja (tidak pernah dianggap hijau). */
export function nilaiIntel(d: IntelInput): IntelHasil {
  const A = AMBANG_INTEL;
  const out: IntelBendera[] = [];

  // ---- Keamanan (PDF §2 gerbang) ----
  out.push(
    d.keamanan.honeypot === null
      ? b("honeypot", "unknown", "honeypot: tidak terukur")
      : d.keamanan.honeypot
        ? b("honeypot", "merah", "TERDETEKSI honeypot")
        : b("honeypot", "hijau", "bukan honeypot"),
  );
  {
    const mint = d.keamanan.mintAktif, freeze = d.keamanan.freezeAktif;
    if (mint === null && freeze === null) out.push(b("mintFreeze", "unknown", "mint/freeze authority: tidak terukur"));
    else if (mint === true || freeze === true) out.push(b("mintFreeze", "merah", `authority aktif (mint=${mint ?? "?"}, freeze=${freeze ?? "?"})`));
    else out.push(b("mintFreeze", "hijau", "mint & freeze authority sudah dilepas"));
  }
  {
    const beli = d.keamanan.pajakBeliPct, jual = d.keamanan.pajakJualPct;
    if (beli === null && jual === null) out.push(b("pajak", "unknown", "pajak beli/jual: tidak terukur"));
    else {
      const maks = Math.max(beli ?? 0, jual ?? 0);
      out.push(maks > A.pajakMerahPct ? b("pajak", "merah", `pajak ${maks.toFixed(1)}% > ${A.pajakMerahPct}%`, maks) : b("pajak", "hijau", `pajak ${maks.toFixed(1)}%`, maks));
    }
  }

  // ---- Top holder (PDF §2) ----
  {
    const p = d.holder.top1NonLpPct;
    if (p === null) out.push(b("holderTop1", "unknown", "top holder non-LP terbesar: tidak terukur"));
    else if (p > A.holderMerahPct) out.push(b("holderTop1", "merah", `holder non-LP terbesar ${p.toFixed(1)}% > ${A.holderMerahPct}%`, p));
    else if (p > A.holderKuningPct) out.push(b("holderTop1", "kuning", `holder non-LP terbesar ${p.toFixed(1)}% > ${A.holderKuningPct}%`, p));
    else out.push(b("holderTop1", "hijau", `holder non-LP terbesar ${p.toFixed(1)}%`, p));
  }
  {
    const p = d.holder.top10Pct;
    if (p === null) out.push(b("holderTop10", "unknown", "top-10 holder: tidak terukur"));
    else out.push(p > A.top10MerahPct ? b("holderTop10", "merah", `top-10 ${p.toFixed(1)}% > ${A.top10MerahPct}%`, p) : b("holderTop10", "hijau", `top-10 ${p.toFixed(1)}%`, p));
  }

  // ---- Umur muda + volume vs MC (PDF §2: bundel bila VOL < 80% MC saat masih muda; VOL ≥ MC = hijau) ----
  {
    const { umurJam, mcapUsd } = d.pasar;
    const vol = d.pasar.vol24hUsd ?? d.pasar.vol1hUsd;
    if (umurJam === null || mcapUsd === null || mcapUsd <= 0 || vol === null) {
      out.push(b("umurVolume", "unknown", "umur/volume vs MC: tidak terukur"));
    } else if (umurJam >= A.umurMudaJam) {
      out.push(b("umurVolume", "hijau", `umur ${umurJam.toFixed(1)} j ≥ ${A.umurMudaJam} j — gerbang vol/MC tidak berlaku`));
    } else {
      const rasio = vol / mcapUsd;
      if (rasio < A.volMcMerahRasio) out.push(b("umurVolume", "merah", `muda (${umurJam.toFixed(1)} j) & vol/MC ${(rasio * 100).toFixed(0)}% < ${A.volMcMerahRasio * 100}% (bundel?)`, rasio));
      else if (rasio >= A.volMcHijauRasio) out.push(b("umurVolume", "hijau", `muda (${umurJam.toFixed(1)} j) & vol/MC ${(rasio * 100).toFixed(0)}% ≥ MC`, rasio));
      else out.push(b("umurVolume", "kuning", `muda (${umurJam.toFixed(1)} j) & vol/MC ${(rasio * 100).toFixed(0)}% (di antara ambang)`, rasio));
    }
  }

  // ---- Fee vs MC (PDF §2 & §13: MC $15K harus > 0,5 SOL fee) ----
  {
    const { feeSol, mcapUsd } = d.pasar;
    if (feeSol === null || mcapUsd === null || mcapUsd <= 0) out.push(b("feeMc", "unknown", "fee vs MC: tidak terukur"));
    else {
      const wajib = (mcapUsd / A.feeMcUnitUsd) * A.feeSolPerMcUnit;
      out.push(
        feeSol < wajib
          ? b("feeMc", "merah", `fee ${feeSol.toFixed(2)} SOL < ${wajib.toFixed(2)} SOL wajib (MC $${Math.round(mcapUsd).toLocaleString("id-ID")})`, feeSol)
          : b("feeMc", "hijau", `fee ${feeSol.toFixed(2)} SOL ≥ ${wajib.toFixed(2)} SOL wajib`, feeSol),
      );
    }
  }

  // ---- Akun X token (instruksi tugas) ----
  {
    const r = d.akunX.renameCount;
    if (r === null) out.push(b("xRename", "unknown", "rename akun X: tidak terukur"));
    else if (r >= A.renameMerah) out.push(b("xRename", "merah", `akun di-rename ${r}x (bekas/daur ulang)`, r));
    else if (r >= A.renameKuning) out.push(b("xRename", "kuning", `akun di-rename ${r}x`, r));
    else out.push(b("xRename", "hijau", "akun tidak pernah di-rename"));
  }
  {
    const t = d.akunX.tweetDihapusCount;
    if (t === null) out.push(b("xHapus", "unknown", "tweet dihapus: tidak terukur"));
    else out.push(t > 0 ? b("xHapus", "kuning", `${t} tweet token dihapus`, t) : b("xHapus", "hijau", "tidak ada tweet token dihapus"));
  }
  {
    const c = d.akunX.tokenDibuatAkun;
    if (c === null) out.push(b("xPabrik", "unknown", "token dibuat oleh akun X ini: tidak terukur"));
    else out.push(c >= A.xPabrikMerah ? b("xPabrik", "merah", `akun X sudah bikin ${c} token (pabrik narasi)`, c) : b("xPabrik", "hijau", `akun X bikin ${c} token`, c));
  }

  // ---- Dev (instruksi tugas) ----
  {
    const n = d.dev.tokenDibuatCount;
    if (n === null) out.push(b("devPabrik", "unknown", "token dibuat dev: tidak terukur"));
    else out.push(n >= A.devPabrikMerah ? b("devPabrik", "merah", `dev sudah bikin ${n} token (pabrik)`, n) : b("devPabrik", "hijau", `dev bikin ${n} token`, n));
  }
  out.push(
    d.dev.statusCreator === null
      ? b("devStatus", "unknown", "status dev (creator_token_status): tidak terukur")
      : b("devStatus", "hijau", `status dev: ${d.dev.statusCreator}`),
  );
  {
    const jeda = d.dev.funderJedaDetik;
    if (jeda === null || d.dev.funder === null) out.push(b("devFunder", "unknown", "sumber dana dev → lahir token: tidak terukur"));
    else if (jeda < A.devFunderJedaKuningDetik) out.push(b("devFunder", "kuning", `dana dev (${d.dev.funder.slice(0, 10)}…) → lahir token hanya ${(jeda / 60).toFixed(0)} mnt`, jeda));
    else out.push(b("devFunder", "hijau", `dana dev → lahir token ${(jeda / 3600).toFixed(1)} j`, jeda));
  }

  // ---- Tiruan (instruksi tugas: katalis_token/katalis_klaster) ----
  {
    const n = d.tiruan.nTokenKlaster24j, pemimpin = d.tiruan.apakahPemimpin;
    if (n === null || pemimpin === null) out.push(b("tiruanPemimpin", "unknown", "klaster tiruan (simbol/nama sama 24j): tidak terukur"));
    else if (n <= 1) out.push(b("tiruanPemimpin", "hijau", "tidak ada tiruan simbol/nama sama dalam 24 j"));
    else out.push(pemimpin ? b("tiruanPemimpin", "hijau", `pemimpin klaster (${n} token simbol sama)`, n) : b("tiruanPemimpin", "kuning", `BUKAN pemimpin klaster (${n} token simbol sama)`, n));
  }
  out.push(
    d.tiruan.poolAnomali === null
      ? b("tiruanPoolAnomali", "unknown", "pool anomali (holder pemimpin klaster): tidak terukur")
      : d.tiruan.poolAnomali
        ? b("tiruanPoolAnomali", "merah", "pool anomali (holder sangat sedikit, bukan launchpad likuid)")
        : b("tiruanPoolAnomali", "hijau", "bukan pool anomali"),
  );

  // ---- Siapa di dalam: KOL (PDF §4/§13: poster yang jual = merah; bundel KOL = koordinasi) ----
  {
    const n = d.kol.handleUnikBeli;
    if (n === null) out.push(b("kolJual", "unknown", "KOL yang beli token ini: tidak terukur"));
    else if (n === 0) out.push(b("kolJual", "hijau", "belum ada KOL terpantau beli token ini"));
    else if (d.kol.adaJual === null) out.push(b("kolJual", "unknown", `${n} KOL beli, status jual tidak terukur`, n));
    else out.push(d.kol.adaJual ? b("kolJual", "merah", `${n} KOL beli — SUDAH ADA yang jual`, n) : b("kolJual", "hijau", `${n} KOL beli, belum ada yang jual`, n));

    if (n !== null && n >= 3) {
      out.push(
        d.kol.koordinasiCepat === null
          ? b("kolKoordinasi", "unknown", "koordinasi waktu beli KOL: tidak terukur")
          : d.kol.koordinasiCepat
            ? b("kolKoordinasi", "kuning", "≥ 3 KOL beli dalam 2 mnt sejak lahir (koordinasi)")
            : b("kolKoordinasi", "hijau", "beli KOL tersebar, tidak terkoordinasi"),
      );
    }
  }
  out.push(
    d.kol.thesisTerakhir === null
      ? b("kolThesis", "unknown", "thesis KOL terakhir: tidak ada/tidak terukur")
      : b("kolThesis", "hijau", `thesis terakhir: "${d.kol.thesisTerakhir.slice(0, 100)}"`),
  );

  // ---- Jam WIB kartu & chain (instruksi tugas & MEMORY: Solana malam 18–04 hijau, siang kuning) ----
  {
    const jam = d.waktu.jamWib;
    if (d.waktu.chain !== "solana") out.push(b("jamWib", "unknown", `ambang jam malam/siang hanya diuji untuk Solana (chain=${d.waktu.chain})`));
    else if (jam === null) out.push(b("jamWib", "unknown", "jam WIB kartu: tidak terukur"));
    else {
      const malam = jam >= A.jamMalamMulai || jam < A.jamMalamSampai;
      out.push(malam ? b("jamWib", "hijau", `${jam} WIB — malam Solana (backtest lebih baik)`, jam) : b("jamWib", "kuning", `${jam} WIB — siang Solana`, jam));
    }
  }

  out.sort((x, y) => URUT_LEVEL[x.level] - URUT_LEVEL[y.level]);
  const merah = out.filter((x) => x.level === "merah").length;
  const kuning = out.filter((x) => x.level === "kuning").length;
  const hijau = out.filter((x) => x.level === "hijau").length;
  const unknown = out.filter((x) => x.level === "unknown").length;
  return {
    bendera: out,
    ringkas: { merah, kuning, hijau, unknown, teks: `${IKON_LEVEL.merah}${merah} ${IKON_LEVEL.kuning}${kuning} ${IKON_LEVEL.hijau}${hijau} ${IKON_LEVEL.unknown}${unknown}` },
  };
}

/** Kartu teks ringkas ≤ 25 baris: header, tiap bendera MERAH/KUNING satu baris, HIJAU/UNKNOWN dirangkum. BUKAN keputusan beli. */
export function formatKartuIntel(hasil: IntelHasil, ctx: { chain: Chain; ca: string }): string {
  const baris: string[] = [];
  baris.push(`KARTU INTEL ${ctx.chain}:${ctx.ca} — skor ${hasil.ringkas.teks}`);
  for (const f of hasil.bendera.filter((x) => x.level === "merah" || x.level === "kuning")) {
    baris.push(`${IKON_LEVEL[f.level]} ${f.kode}: ${f.teks}`);
  }
  const hijau = hasil.bendera.filter((x) => x.level === "hijau");
  if (hijau.length) baris.push(`${IKON_LEVEL.hijau} aman (${hijau.length}): ${hijau.map((x) => x.kode).join(", ")}`);
  const unk = hasil.bendera.filter((x) => x.level === "unknown");
  if (unk.length) baris.push(`${IKON_LEVEL.unknown} tidak terukur (${unk.length}): ${unk.map((x) => x.kode).join(", ")}`);
  baris.push("BUKAN keputusan beli — verifikasi manual (Bubblemaps/Solscan/X) sebelum entry.");
  return baris.join("\n");
}

// ═══════════════════════════ (b) PENGUMPUL (jaringan ≤ 3 panggilan + DB lokal) ═══════════════════════════

export interface DepsIntel {
  tokenLokal: (chain: Chain, ca: string) => { mcapUsd: number | null; vol24hUsd: number | null; vol1hUsd: number | null; pairCreatedAtMs: number | null } | null;
  tokenInfo: (chain: Chain, ca: string) => Promise<{ raw: Record<string, unknown>; mcapUsd: number | null; top10Pct: number | null; feeSol: number | null; openTimestampMs: number | null; twitterCreateTokenCount: number | null; twitterDelPostCount: number | null } | null>;
  security: (chain: Chain, ca: string) => Promise<{ isHoneypot: boolean | null; buyTaxPct: number | null; sellTaxPct: number | null; mintAuthority: boolean | null; freezeAuthority: boolean | null; top10HolderPct: number | null } | null>;
  holdersMentah: (chain: Chain, ca: string) => Promise<Array<Record<string, unknown>>>;
  klasterToken: (chain: Chain, ca: string) => { klasterId: number | null; holderCount: number | null } | null;
  klasterInfo: (klasterId: number) => { nToken: number | null; pemimpinCa: string | null } | null;
  kolBeliJual: (chain: Chain, ca: string, sejakMs: number) => Array<{ handle: string; arah: "beli" | "jual"; padaMs: number }>;
  thesisTerakhir: (ca: string) => string | null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function teks(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Kumpulkan IntelInput untuk satu token — pemanggil DepsIntel.tokenInfo dkk boleh gagal (null), diisi UNKNOWN oleh nilaiIntel. */
export async function kumpulkanIntel(chain: Chain, ca: string, deps: DepsIntel, nowMs = Date.now()): Promise<IntelInput> {
  const lokal = deps.tokenLokal(chain, ca);
  const [info, sec, holdersMentah] = await Promise.all([deps.tokenInfo(chain, ca), deps.security(chain, ca), deps.holdersMentah(chain, ca)]);

  const raw = info?.raw ?? {};
  const dev = (raw.dev ?? {}) as Record<string, unknown>;
  const stat = (raw.stat ?? {}) as Record<string, unknown>;

  const tokenLahirMs = info?.openTimestampMs ?? lokal?.pairCreatedAtMs ?? null;

  // Holder non-LP terbesar: tag "pool" bila addr_type != 0 / punya exchange (sama logika pipa/deepAnalysis.ts holderDariGmgn).
  let top1NonLpPct: number | null = null;
  for (const h of holdersMentah) {
    const pool = (num(h.addr_type) ?? 0) !== 0 || !!teks(h.exchange);
    if (pool) continue;
    const pctRaw = num(h.amount_percentage);
    if (pctRaw === null) continue;
    const pct = pctRaw * 100;
    if (top1NonLpPct === null || pct > top1NonLpPct) top1NonLpPct = pct;
  }
  if (holdersMentah.length === 0) top1NonLpPct = null;

  const mcapUsd = info?.mcapUsd ?? lokal?.mcapUsd ?? null;

  // Tiruan: klaster katalis (kunciKatalis simbol/nama) dari cache katalis_token/katalis_klaster.
  const kt = deps.klasterToken(chain, ca);
  let nTokenKlaster24j: number | null = null;
  let apakahPemimpin: boolean | null = null;
  let poolAnomaliFlag: boolean | null = null;
  if (kt) {
    if (kt.klasterId !== null) {
      const kl = deps.klasterInfo(kt.klasterId);
      if (kl) {
        nTokenKlaster24j = kl.nToken;
        apakahPemimpin = kl.pemimpinCa !== null ? kl.pemimpinCa === ca : null;
      }
    } else {
      nTokenKlaster24j = 1; // tercatat tapi belum masuk klaster (< minToken) → tidak ada tiruan
    }
    poolAnomaliFlag = kt.holderCount === null ? null : kt.holderCount < 20; // sama ambang belajar/katalis.ts HOLDER_ANOMALI_PEMIMPIN
  }

  // Siapa di dalam: KOL beli/jual dalam 24 jam terakhir (kol_alert + buku_call, digabung deps.kolBeliJual).
  const sejak = nowMs - 24 * 3_600_000;
  const kolRows = deps.kolBeliJual(chain, ca, sejak);
  const beliHandle = new Set(kolRows.filter((r) => r.arah === "beli").map((r) => r.handle));
  const adaJual = kolRows.length === 0 ? null : kolRows.some((r) => r.arah === "jual");
  let koordinasiCepat: boolean | null = null;
  if (beliHandle.size >= 3 && tokenLahirMs !== null) {
    const cepat = new Set(
      kolRows.filter((r) => r.arah === "beli" && Math.abs(r.padaMs - tokenLahirMs) <= 2 * 60_000).map((r) => r.handle),
    );
    koordinasiCepat = cepat.size >= 3;
  } else if (beliHandle.size >= 3) {
    koordinasiCepat = null; // lahir token tak diketahui → tak bisa hitung jendela 2 mnt
  }

  const funderTsDetik = num(dev.fund_from_ts);
  const funder = teks(dev.fund_from);
  const funderJedaDetik = funderTsDetik !== null && tokenLahirMs !== null ? Math.abs(tokenLahirMs / 1000 - funderTsDetik) : null;

  return {
    keamanan: {
      honeypot: sec?.isHoneypot ?? null,
      mintAktif: sec?.mintAuthority ?? null,
      freezeAktif: sec?.freezeAuthority ?? null,
      pajakBeliPct: sec?.buyTaxPct ?? null,
      pajakJualPct: sec?.sellTaxPct ?? null,
    },
    holder: {
      top1NonLpPct,
      top10Pct: sec?.top10HolderPct ?? (info?.top10Pct !== null && info?.top10Pct !== undefined ? info.top10Pct * 100 : null),
    },
    pasar: {
      umurJam: tokenLahirMs !== null ? (nowMs - tokenLahirMs) / 3_600_000 : null,
      mcapUsd,
      vol24hUsd: lokal?.vol24hUsd ?? null,
      vol1hUsd: lokal?.vol1hUsd ?? null,
      feeSol: info?.feeSol ?? null,
    },
    akunX: {
      renameCount: num(dev.twitter_rename_count),
      tweetDihapusCount: info?.twitterDelPostCount ?? num(dev.twitter_del_post_token_count),
      tokenDibuatAkun: info?.twitterCreateTokenCount ?? num(dev.twitter_create_token_count),
    },
    dev: {
      tokenDibuatCount: num(stat.creator_created_count) ?? num(dev.creator_open_count),
      statusCreator: teks(dev.creator_token_status),
      funder,
      funderJedaDetik,
    },
    tiruan: { nTokenKlaster24j, apakahPemimpin, poolAnomali: poolAnomaliFlag },
    kol: {
      handleUnikBeli: kolRows.length === 0 ? 0 : beliHandle.size,
      adaJual,
      koordinasiCepat,
      thesisTerakhir: deps.thesisTerakhir(ca),
    },
    waktu: { chain, jamWib: jakartaHour(new Date(nowMs)) },
  };
}

/** Deps produksi: GMGN OpenAPI + DB lokal. Dimuat malas supaya nilaiIntel/formatKartuIntel tetap dipakai tanpa DB (uji). */
export async function depsIntelBaku(): Promise<DepsIntel> {
  const g = await import("../collectors/gmgnOpen.js");
  const { getDb } = await import("../db/database.js");
  const { getTokenByAddress } = await import("../db/repos.js");
  const { kunciCa } = await import("../pipa/identitas.js");

  return {
    tokenLokal: (chain, ca) => {
      const t = getTokenByAddress(chain, ca);
      if (!t) return null;
      return { mcapUsd: t.mcap_usd, vol24hUsd: t.vol24h_usd, vol1hUsd: t.vol1h_usd, pairCreatedAtMs: t.pair_created_at };
    },
    tokenInfo: async (chain, ca) => {
      const info = await g.fetchTokenInfo(chain, ca, 60_000);
      if (!info) return null;
      return {
        raw: info.raw,
        mcapUsd: info.mcap,
        top10Pct: info.top10Pct,
        feeSol: info.totalFeeUsd, // NAMA MENYESATKAN di GmgnTokenInfo: total_fee GMGN dalam SOL (lihat pipa/deepAnalysis.ts komentar sumber data)
        openTimestampMs: info.openTimestampMs,
        twitterCreateTokenCount: info.twitterCreateTokenCount,
        twitterDelPostCount: info.twitterDelPostCount,
      };
    },
    security: async (chain, ca) => {
      const sec = await g.fetchSecurityOpen(chain, ca);
      if (!sec) return null;
      return { isHoneypot: sec.isHoneypot, buyTaxPct: sec.buyTaxPct, sellTaxPct: sec.sellTaxPct, mintAuthority: sec.mintAuthority, freezeAuthority: sec.freezeAuthority, top10HolderPct: sec.top10HolderPct };
    },
    holdersMentah: async (chain, ca) => g.fetchTopHoldersMentah(chain, ca, 50),
    klasterToken: (chain, ca) => {
      const kunci = kunciCa(chain, ca);
      const row = getDb().prepare("SELECT klaster_id, holder_terakhir FROM katalis_token WHERE ca = ? AND chain = ?").get(kunci, chain) as { klaster_id: number | null; holder_terakhir: number | null } | undefined;
      return row ? { klasterId: row.klaster_id, holderCount: row.holder_terakhir } : null;
    },
    klasterInfo: (klasterId) => {
      const row = getDb().prepare("SELECT n_token, pemimpin_ca FROM katalis_klaster WHERE id = ?").get(klasterId) as { n_token: number | null; pemimpin_ca: string | null } | undefined;
      return row ? { nToken: row.n_token, pemimpinCa: row.pemimpin_ca } : null;
    },
    kolBeliJual: (chain, ca, sejakMs) => {
      const kunci = kunciCa(chain, ca);
      const db = getDb();
      const dariAlert = db.prepare("SELECT handle, arah, pada FROM kol_alert WHERE ca = ? AND pada >= ?").all(kunci, sejakMs) as Array<{ handle: string; arah: string; pada: number }>;
      const dariBuku = db.prepare("SELECT caller handle, aksi, pada FROM buku_call WHERE ca = ? AND pada >= ? AND aksi IN ('call','buy','sell')").all(kunci, sejakMs) as Array<{ handle: string; aksi: string; pada: number }>;
      const out: Array<{ handle: string; arah: "beli" | "jual"; padaMs: number }> = [];
      for (const r of dariAlert) if (r.arah === "beli" || r.arah === "jual") out.push({ handle: r.handle.toLowerCase(), arah: r.arah, padaMs: r.pada });
      for (const r of dariBuku) out.push({ handle: r.handle.toLowerCase(), arah: r.aksi === "sell" ? "jual" : "beli", padaMs: r.pada });
      return out;
    },
    thesisTerakhir: (ca) => {
      const kunci = kunciCa("", ca);
      const row = getDb().prepare("SELECT teks FROM thesis_kol WHERE ca = ? ORDER BY pada DESC LIMIT 1").get(kunci) as { teks: string | null } | undefined;
      return row?.teks ?? null;
    },
  };
}
