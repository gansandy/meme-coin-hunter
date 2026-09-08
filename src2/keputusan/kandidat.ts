import { getConfig, screenerFor } from "../config.js";
import { getSnapshots, getTokenById, listKandidatPrefilter, listTokensByStatus, type TokenRow } from "../db/repos.js";
import { kvGet, kvSet } from "../db/database.js";
import { listTokenMuda, tokenBelumWaktunya, tokenSiapDinilaiUlang } from "../db/keputusanRepo.js";
import { lengkapiVolume1Jam } from "../fakta/fakta.js";
import { daftarCallSmartMoney, daftarCallSmartMoneyDetail } from "../belajar/callSmartMoney.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PENGAMBIL KANDIDAT — "jangan polling semua token, nilai yang BERGERAK".
//
// Urutan prioritas:
//   0. CALL SMART MONEY (alert Fomo/copyfomo yang diteruskan user)
//   1. token yang jadwal coba-lagi-nya sudah lewat (TAHAN/TIDAK_TAHU)
//   2. token yang lolos syarat pasar di SQL — diurutkan oleh PEMICU:
//      lonjakan volume, likuiditas naik ≥15%, holder naik, smart money bertambah
//      (dari rumus RH-FOMO: `volume_zscore > 3 or smart_wallet_entry or
//      liquidity_delta > .15 → run_deep_scan`). Yang tanpa pemicu: belum pernah
//      dinilai dulu, lalu yang paling lama.
//   3. token NEW/WATCHING lain untuk jalur HEMAT (tanpa API)
// ============================================================================

export interface Kandidat {
  penuh: TokenRow[];
  hemat: TokenRow[];
  early: TokenRow[]; // lajur EARLY: sangat muda + wallet pintar sudah masuk
  ulang: number;
  call: number;
  pemicuTeratas: string[];
  vol1hDilengkapi: { dariDex: number; ditaksir: number };
}

// LAJUR EARLY: token ≤ umurMaksMenit dengan bukti wallet pintar — smart money ≥ N,
// KOL ≥ M, atau call yang diteruskan user. "Kalau KOL bagus dan banyak masuk,
// bisa jadi early call — token risiko tinggi" (arahan user).
function kandidatEarly(maks: number, sudah: Set<number>, tunda: Set<number>): TokenRow[] {
  const e = getConfig().earlyCall;
  if (!e.aktif) return [];
  const call = new Set(daftarCallSmartMoney());
  // Saat diukur ada 28 token muda yang memenuhi syarat sekaligus — hanya 4 dinilai
  // per siklus, jadi yang paling banyak wallet pintarnya dulu (call = prioritas mutlak).
  const layak: Array<{ t: TokenRow; kekuatan: number }> = [];
  // Lantai likuiditas SQL diturunkan ke lantai jalur C (token < $10k masih di kurva
  // launchpad, likuiditas ~$6k) — gerbang syarat pasar yang memutuskan per token.
  const uC = getConfig().ujiEarly;
  const liqLantai = uC.aktif ? Math.min(e.likuiditasMinUsd, uC.likuiditasMinC) : e.likuiditasMinUsd;
  for (const t of listTokenMuda(e.umurMaksMenit, liqLantai, 200)) {
    if (sudah.has(t.id) || tunda.has(t.id)) continue;
    // Sudah lari (MCAP > batas early) → jangan habiskan jatah GMGN; gerbang syarat
    // pasar juga menahannya, tapi saringan di sini gratis.
    if ((t.mcap_usd ?? 0) > e.mcapMaksUsd) continue;
    // Terlalu muda (jendela sniper/rug) → tunggu; dinilai lagi siklus berikutnya
    if ((Date.now() - (t.pair_created_at ?? 0)) / 60_000 < e.umurMinMenit) continue;
    let smart: number | null = null;
    let kol: number | null = null;
    let sisaDump = false;
    try {
      const g = t.gmgn_json ? (JSON.parse(t.gmgn_json) as { smartDegenCount?: number | null; kolCount?: number | null; renownedCount?: number | null; historyHighestMcap?: number | null }) : {};
      smart = typeof g.smartDegenCount === "number" ? g.smartDegenCount : null;
      kol = typeof g.kolCount === "number" ? g.kolCount : typeof g.renownedCount === "number" ? g.renownedCount : null;
      // Sisa dump (MCAP < 50% puncak) tidak usah menghabiskan jatah GMGN — gerbang
      // syarat pasar menahannya juga, tapi saringan di sini gratis.
      if (typeof g.historyHighestMcap === "number" && g.historyHighestMcap > 0 && (t.mcap_usd ?? 0) > 0) {
        sisaDump = (t.mcap_usd ?? 0) / g.historyHighestMcap < e.minRasioDariPuncak;
      }
    } catch {}
    if (sisaDump) continue;
    const adaCall = call.has(t.id);
    // Syarat varian C uji early: MCAP < $10k dan smart money ≥ 3 (lebih longgar dari ≥ 5)
    const syaratC = uC.aktif && uC.apedUnderMcapUsd > 0 && (t.mcap_usd ?? 0) > 0 && (t.mcap_usd ?? 0) < uC.apedUnderMcapUsd && (smart ?? 0) >= uC.minSmartMoneyC;
    if ((smart ?? 0) >= e.minSmartMoney || (kol ?? 0) >= e.minKol || adaCall || syaratC) {
      layak.push({ t, kekuatan: (adaCall ? 1000 : 0) + (smart ?? 0) + 2 * (kol ?? 0) });
    }
  }
  layak.sort((a, b) => b.kekuatan - a.kekuatan);
  return layak.slice(0, maks).map((x) => x.t);
}

interface Pemicu {
  skor: number;
  alasan: string[];
}

// Percepatan dari snapshot 45 menit terakhir + selisih smart money sejak terakhir dilihat.
function hitungPemicu(t: TokenRow): Pemicu {
  const alasan: string[] = [];
  let skor = 0;
  const s = getSnapshots(t.id, Date.now() - 45 * 60_000);
  if (s.length >= 2) {
    const a = s[0]!;
    const z = s[s.length - 1]!;
    if ((a.vol24h_usd ?? 0) > 0 && z.vol24h_usd !== null) {
      const naik = (z.vol24h_usd / a.vol24h_usd! - 1) * 100;
      const tambah = z.vol24h_usd - a.vol24h_usd!;
      if (naik >= 60 && tambah >= 10_000) { skor += 2; alasan.push(`volume +${Math.round(naik)}%`); }
      else if (naik >= 25 && tambah >= 5_000) { skor += 1; alasan.push(`volume +${Math.round(naik)}%`); }
    }
    if ((a.liquidity_usd ?? 0) > 0 && z.liquidity_usd !== null) {
      const naik = (z.liquidity_usd / a.liquidity_usd! - 1) * 100;
      if (naik >= 15) { skor += 1; alasan.push(`likuiditas +${Math.round(naik)}%`); }
    }
    if ((a.holder_count ?? 0) >= 30 && z.holder_count !== null) {
      const naik = (z.holder_count / a.holder_count! - 1) * 100;
      if (naik >= 10) { skor += 1; alasan.push(`holder +${Math.round(naik)}%`); }
    }
  }
  // smart money bertambah sejak terakhir kali kita lihat (data feed GMGN)
  try {
    const g = t.gmgn_json ? (JSON.parse(t.gmgn_json) as { smartDegenCount?: number | null }) : {};
    const smart = typeof g.smartDegenCount === "number" ? g.smartDegenCount : null;
    if (smart !== null) {
      const kunci = `smart_prev_${t.id}`;
      const prev = kvGet(kunci);
      if (prev !== null && smart > Number(prev)) { skor += 2; alasan.push(`smart money ${prev}→${smart}`); }
      if (prev === null || Number(prev) !== smart) kvSet(kunci, String(smart));
    }
  } catch {}
  return { skor, alasan };
}

export async function ambilKandidat(maksPenuh = 10, maksHemat = 40): Promise<Kandidat> {
  const cfg = getConfig();
  const liqMinSemuaChain = Math.min(
    cfg.screener.likuiditasMinUsd,
    ...Object.values(cfg.screener.perChain).map((p) => p.likuiditasMinUsd ?? Infinity),
  );
  const hidup = (t: TokenRow | undefined): t is TokenRow => !!t && t.price_usd !== null && t.price_usd > 0;

  const tunda = tokenBelumWaktunya();

  // 0. Call smart money — ANTREAN BERPUTAR. Bug 3 Sep 2026 malam: 10 call tertua dinilai
  //    ulang tiap siklus (QuantBabes/CTO 5× dalam 20 menit, sudah TOLAK pun diulang)
  //    sementara 100+ call lain (GMGN, HOOD) tidak pernah dapat giliran. Aturan:
  //    - yang sudah dijadwalkan ulang (TAHAN/TIDAK_TAHU → coba lagi nanti) dilewati,
  //    - yang sudah DITOLAK/RUG setelah call-nya dilewati (call tidak membatalkan tolak),
  //    - yang belum pernah dinilai sejak call-nya didahulukan, lalu yang paling lama.
  const dariCall = daftarCallSmartMoneyDetail()
    .map((c) => ({ c, t: getTokenById(c.id) }))
    .filter((x): x is { c: { id: number; pada: number; sumber: string | null }; t: TokenRow } => hidup(x.t))
    .filter(({ t }) => !tunda.has(t.id))
    .filter(({ c, t }) => !((t.status === "REJECTED" || t.status === "RUGGED") && (t.last_scored_at ?? 0) > c.pada))
    .sort((a, b) => {
      const sa = (a.t.last_scored_at ?? 0) > a.c.pada ? 1 : 0;
      const sb = (b.t.last_scored_at ?? 0) > b.c.pada ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return (a.t.last_scored_at ?? 0) - (b.t.last_scored_at ?? 0);
    })
    .map((x) => x.t);

  // 1. Jadwal coba-lagi
  const ulang = tokenSiapDinilaiUlang(maksPenuh * 2).map((id) => getTokenById(id)).filter(hidup);

  // 2. Lolos syarat pasar di SQL, disaring per chain, diurutkan oleh pemicu
  const lolosPerChain = (t: TokenRow): boolean => {
    const s = screenerFor(t.chain);
    return (t.liquidity_usd ?? 0) >= s.likuiditasMinUsd && (t.vol1h_usd ?? 0) >= s.volume1JamMinUsd && (t.mcap_usd ?? 0) <= s.mcapMaksUsd;
  };
  const dariSqlMentah = listKandidatPrefilter({
    liqMinUsd: liqMinSemuaChain,
    vol1hMinUsd: cfg.screener.volume1JamMinUsd,
    mcapMaksUsd: cfg.screener.mcapMaksUsd,
    umurMinMenit: cfg.screener.umurMinMenit,
    umurMaksJam: cfg.screener.umurMaksJam,
    limit: maksPenuh * 10,
  }).filter((t) => lolosPerChain(t) && !tunda.has(t.id));
  const berpemicu = dariSqlMentah.map((t) => ({ t, p: hitungPemicu(t) }));
  berpemicu.sort((x, y) => {
    if (y.p.skor !== x.p.skor) return y.p.skor - x.p.skor;
    const nx = x.t.last_scored_at === null ? 0 : 1;
    const ny = y.t.last_scored_at === null ? 0 : 1;
    if (nx !== ny) return nx - ny;
    return (x.t.last_scored_at ?? 0) - (y.t.last_scored_at ?? 0);
  });
  const dariSql = berpemicu.map((x) => x.t);
  const pemicuTeratas = berpemicu
    .filter((x) => x.p.skor > 0)
    .slice(0, 5)
    .map((x) => `$${x.t.symbol ?? "?"}: ${x.p.alasan.join(", ")}`);

  // 3. Sampel NEW/WATCHING untuk jalur hemat + pelengkap vol1h
  const sampel = [...listTokensByStatus("NEW", 150), ...listTokensByStatus("WATCHING", 60)].filter(hidup);
  const vol1hDilengkapi = await lengkapiVolume1Jam(sampel);

  const terlihat = new Set<number>();
  const penuh: TokenRow[] = [];
  const push = (t: TokenRow) => {
    if (terlihat.has(t.id)) return;
    terlihat.add(t.id);
    penuh.push(t);
  };
  for (const t of dariCall) push(t);
  for (const t of ulang) push(t);
  for (const t of dariSql) push(t);
  for (const t of sampel) {
    if (!tunda.has(t.id) && lolosPerChain(t) && (t.mcap_usd ?? 0) >= 10_000) push(t);
  }
  const hemat = sampel.filter((t) => !terlihat.has(t.id) && !tunda.has(t.id)).slice(0, maksHemat);
  const penuhAkhir = penuh.slice(0, maksPenuh);
  const early = kandidatEarly(4, new Set(penuhAkhir.map((t) => t.id)), tunda);
  // Kandidat early datang dari feed GMGN yang tidak membawa vol1h — lengkapi juga,
  // supaya tidak tertahan "vol1h hilang" ($CUM, 2 menit, 25 smart money).
  if (early.length > 0) await lengkapiVolume1Jam(early);

  if (pemicuTeratas.length > 0) logger.info(`Pemicu: ${pemicuTeratas.join(" | ")}`);
  if (early.length > 0) logger.info(`Early call: ${early.map((t) => `$${t.symbol ?? "?"} (${Math.round((Date.now() - (t.pair_created_at ?? Date.now())) / 60_000)} mnt)`).join(", ")}`);
  logger.debug(`Kandidat: ${penuh.length} penuh (call ${dariCall.length}, ulang ${ulang.length}, sql ${dariSql.length}), ${hemat.length} hemat, ${early.length} early; vol1h +${vol1hDilengkapi.dariDex} dex/+${vol1hDilengkapi.ditaksir} taksir`);
  return { penuh: penuhAkhir, hemat, early, ulang: ulang.length, call: dariCall.length, pemicuTeratas, vol1hDilengkapi };
}
