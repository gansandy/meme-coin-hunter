import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { listOpenPositions, type TokenRow } from "../db/repos.js";
import { categoriesFor } from "../belajar/narasi.js";
import { hitungUkuranPosisi } from "./sizing.js";
import type { TradePlan } from "./strategi.js";
import { bukaPosisiUji } from "./posisi.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// UJI VARIAN LANGSUNG (arahan user 3 Sep 2026 malam: "coba semua cara agar trading
// menghasilkan keuntungan dan di-test"). Varian di sini TIDAK lewat gerbang penuh — mereka
// membuka posisi paper langsung pada token yang memenuhi syarat sederhana, supaya tiap
// hipotesis punya data sendiri. Semua paper, semua bertanda kode varian.
//
//   K  meta kucing/anjing      — apakah meta klasik memberi edge? exit = aturan B
//   W  bandarmology            — ≥2 wallet dikenal (pantauan Fomo/riset/GMGN-tag) masuk token
//                                yang sama dalam 60 menit; TP 40/50, 100/30, 300/semua
// BEKU (arahan user 4 Sep 2026 01:30): definisi F, W, K TIDAK BOLEH DIUBAH tanpa persetujuan user.
// DIBUANG 4 Sep 2026 18:00 (arahan user: "tidak efektif"): E, X, Y, Z, W3 (dan di modul lain G,
// H, R, Q, V, N, F2, F3, A/B/C) — datanya diarsipkan di data/arsip/varian-dibuang-*.json.gz.
// Catatan tag GMGN: "gmgn"/"fomo"/"photon" = aplikasi yang dipakai wallet, BUKAN mutu wallet.
// Pemisah dari trading utama: kv uji_<kode>_<token> (sekali per token per varian),
// kv uji_posisi_<pos> (time stop), varian_posisi_<pos> (lencana dashboard).
// Chain: uji.chains (user 4 Sep 17:45: tes hanya BSC); varian pemandu live ikut gmgnTrade.chains.
// ============================================================================

interface Ekstra {
  smart: number;
  kol: number;
  kategori: string[];
  konvergen: { n: number; wallets: string } | undefined;
  umurMenit: number;
}

interface Varian {
  kode: string;
  nama: string;
  aktif: () => boolean;
  syarat: (t: TokenRow, x: Ekstra) => string | null; // alasan cocok, null = tidak cocok
  slPct: number;
  tps: Array<{ naikPct: number; jualPorsi: number }>;
  timeStopMenit: number;
  minNaikPct: number;
  porsiModal: number;
}

const VARIAN: Varian[] = [
  {
    kode: "K",
    nama: "meta kucing/anjing",
    aktif: () => getConfig().uji.kucingAnjing,
    syarat: (t, x) => {
      const meta = x.kategori.filter((k) => k === "kategori:cat" || k === "kategori:dog");
      if (meta.length === 0) return null;
      if (x.umurMenit < 10 || x.umurMenit > 12 * 60) return null;
      if ((t.liquidity_usd ?? 0) < 5_000) return null;
      const mcap = t.mcap_usd ?? 0;
      if (mcap < 8_000 || mcap > 500_000) return null;
      if (t.holder_count !== null && t.holder_count > 0 && t.holder_count < 30) return null;
      return `${meta.map((m) => m.replace("kategori:", "")).join("+")}, umur ${Math.round(x.umurMenit)} mnt, MCAP $${Math.round(mcap).toLocaleString("en")}`;
    },
    slPct: 35, tps: [{ naikPct: 30, jualPorsi: 1 }], timeStopMenit: 240, minNaikPct: 10, porsiModal: 1,
  },
  {
    kode: "W",
    nama: "bandarmology: ≥2 wallet dikenal masuk dalam 60 menit",
    aktif: () => getConfig().uji.konvergensiWallet,
    syarat: (t, x) => {
      if (!x.konvergen || x.konvergen.n < 2) return null;
      if (x.umurMenit > 24 * 60) return null;
      if ((t.liquidity_usd ?? 0) < 3_000) return null;
      if ((t.mcap_usd ?? 0) < 5_000) return null;
      return `${x.konvergen.n} wallet dikenal (${x.konvergen.wallets}) masuk dalam 60 mnt, MCAP $${Math.round(t.mcap_usd ?? 0).toLocaleString("en")}`;
    },
    slPct: 30, tps: [{ naikPct: 40, jualPorsi: 0.5 }, { naikPct: 100, jualPorsi: 0.3 }, { naikPct: 300, jualPorsi: 1 }], timeStopMenit: 720, minNaikPct: 10, porsiModal: 1,
  },
];

export const KODE_UJI = VARIAN.map((v) => v.kode);

function konvergensiWallet(sejakMs: number): Map<number, { n: number; wallets: string }> {
  const rows = getDb()
    .prepare(
      `SELECT token_id, COUNT(DISTINCT wallet) AS n, GROUP_CONCAT(DISTINCT substr(wallet, 1, 6)) AS w
       FROM wallet_play
       WHERE first_seen > ?
         AND (lower(wallet) IN (SELECT lower(address) FROM wallet_watch WHERE aktif = 1
                                 AND label NOT LIKE 'runner:%' AND label NOT LIKE 'pemenang:%')
              OR tags LIKE '%smart%' OR tags LIKE '%renowned%' OR tags LIKE '%kol%')
         AND (tags IS NULL OR (tags NOT LIKE '%bot%' AND tags NOT LIKE '%sniper%'
                              -- 5 Sep 2026 02:50 (user: "wallet bundle ga boleh ikut"): bundler & wash_trader
                              -- dibuang. fresh_wallet TETAP DIPAKAI (arahan user 5 Sep 03:05). 107 dari 414 wallet kotor;
                              -- di BSC 56% sinyal W digerakkan bundler (75→33 token), di Robinhood hanya 12%.
                              AND tags NOT LIKE '%bundler%' AND tags NOT LIKE '%wash%'))
         -- LINTAS CHAIN (5 Sep 2026 03:00): alamat EVM sama dipakai di BSC/Robinhood/Base. 252 alamat
         -- kotor di satu chain masih lolos di chain lain (41 masih memicu W dalam 24 jam). Sekali sebuah
         -- ALAMAT bertag bundler/wash di chain mana pun, alamat itu dibuang di semua chain.
         AND lower(wallet) NOT IN (SELECT DISTINCT lower(wallet) FROM wallet_play
                                    WHERE tags LIKE '%bundler%' OR tags LIKE '%wash%')
       GROUP BY token_id`,
    )
    .all(sejakMs) as Array<{ token_id: number; n: number; w: string }>;
  return new Map(rows.map((r) => [r.token_id, { n: r.n, wallets: r.w }]));
}

function angka(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export async function ujiVarianTick(): Promise<void> {
  const cfg = getConfig();
  if (!cfg.uji.aktif) return;
  const aktif = VARIAN.filter((v) => v.aktif());
  if (aktif.length === 0) return;

  const open = listOpenPositions();
  const bukaPer: Record<string, number> = {};
  for (const p of open) { const v = kvGet(`varian_posisi_${p.id}`) ?? ""; if (KODE_UJI.includes(v)) bukaPer[v] = (bukaPer[v] ?? 0) + 1; }
  const bukaUji = Object.values(bukaPer).reduce((a, b) => a + b, 0);
  let sisaSlot = cfg.uji.maksPosisiUji - bukaUji;
  if (sisaSlot <= 0) return;

  const kandidat = getDb()
    .prepare(
      `SELECT * FROM tokens
       WHERE price_usd > 0 AND pair_created_at > ? AND (liquidity_usd IS NULL OR liquidity_usd >= 1000)
       ORDER BY last_updated_at DESC LIMIT 800`,
    )
    .all(Date.now() - 24 * 3600e3) as TokenRow[]; // W ≤ 24 jam, K ≤ 12 jam
  const konvergen = konvergensiWallet(Date.now() - 60 * 60e3);
  const ukuran = hitungUkuranPosisi().usd;
  const dibuka: string[] = [];
  const perVarian: Record<string, number> = {};

  // Bahan per token dihitung sekali; varian diproses menurut prioritas (W lebih selektif → dulu)
  const ekstra = new Map<number, Ekstra>();
  for (const t of kandidat) {
    let g: Record<string, unknown> = {};
    try { g = t.gmgn_json ? (JSON.parse(t.gmgn_json) as Record<string, unknown>) : {}; } catch { g = {}; }
    ekstra.set(t.id, {
      smart: angka(g.smartDegenCount),
      kol: Math.max(angka(g.kolCount), angka(g.renownedCount)),
      kategori: categoriesFor(t),
      konvergen: konvergen.get(t.id),
      umurMenit: t.pair_created_at ? (Date.now() - t.pair_created_at) / 60e3 : Infinity,
    });
  }
  const PRIORITAS: Record<string, number> = { W: 1, K: 4 };
  const urut = [...aktif].sort((a, b) => (PRIORITAS[a.kode] ?? 9) - (PRIORITAS[b.kode] ?? 9));
  for (const v of urut) {
    for (const t of kandidat) {
      if (sisaSlot <= 0) break;
      const x = ekstra.get(t.id)!;
      if ((perVarian[v.kode] ?? 0) >= cfg.uji.maksBukaPerTick) break;
      // Satu varian tidak boleh memonopoli slot uji
      if ((bukaPer[v.kode] ?? 0) + (perVarian[v.kode] ?? 0) >= cfg.uji.maksPerVarian) break;
      // Chain: varian pemandu live mengikuti gmgnTrade.chains; varian uji mengikuti uji.chains
      const chainUji = cfg.gmgnTrade.varian.includes(v.kode) ? cfg.gmgnTrade.chains : cfg.uji.chains;
      if (!chainUji.includes(t.chain as never)) continue;
      const kunci = `uji_${v.kode}_${t.id}`;
      if (kvGet(kunci) !== null) continue;
      const alasan = v.syarat(t, x);
      if (!alasan) continue;
      kvSet(kunci, String(Date.now()));
      const modal = Math.round(ukuran * v.porsiModal * 100) / 100;
      const plan: TradePlan = {
        capitalUsd: modal,
        rungs: [{ label: `UJI_${v.kode}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
        slPct: v.slPct,
        slStrukturalPrice: null,
        tps: v.tps.map((tp) => ({ ...tp })),
        trailingPct: null,
        expiresAtMs: Date.now() + 3600e3,
        hargaSaatRencana: t.price_usd ?? 0,
        catatan: [`Uji varian ${v.kode} (${v.nama}): ${alasan}. SL -${v.slPct}%, TP ${v.tps.map((tp) => `+${tp.naikPct}% jual ${Math.round(tp.jualPorsi * 100)}%`).join(", ")}, time stop ${v.timeStopMenit} mnt.`],
      };
      const pos = await bukaPosisiUji(t, plan, v.kode);
      if (!pos) continue;
      kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: v.kode, timeStopMenit: v.timeStopMenit, minNaikPct: v.minNaikPct }));
      sisaSlot--;
      perVarian[v.kode] = (perVarian[v.kode] ?? 0) + 1;
      dibuka.push(`${v.kode} $${t.symbol ?? "?"}`);
      const pemandu = cfg.gmgnTrade.varian.includes(v.kode);
      notify(
        `${pemandu ? "🎯 Sinyal" : "🧪 Uji"} ${v.kode} (${v.nama}) $${t.symbol ?? "?"} (${t.chain}): posisi paper #${pos.id} $${modal}${pemandu ? " sebagai pemandu live" : ""}.\n${alasan}\nSL -${v.slPct}%, TP ${v.tps.map((tp) => `+${tp.naikPct}%/${Math.round(tp.jualPorsi * 100)}%`).join(", ")}, time stop ${v.timeStopMenit} mnt.`,
      );
    }
  }
  if (dibuka.length > 0) logger.info(`Uji varian: dibuka ${dibuka.join(", ")} (slot uji tersisa ${sisaSlot})`);
}
