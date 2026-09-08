import type { Chain } from "../collectors/types.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { fetchTokenInfo, fetchTopTraders } from "../collectors/gmgnOpen.js";
import {
  catatGuruWallet,
  getGuru,
  getWalletStatsFor,
  listGuru,
  simpanLaporanGuru,
  walletBerulangGuru,
  type GuruRow,
} from "../db/repos.js";
import { logger } from "../util/logger.js";

// ============================================================================
// BELAJAR DARI GURU
//
// Bahan belajar bot BUKAN 22.000 token acak (mayoritas sampah — belajar dari
// sampah menghasilkan aturan sampah), melainkan contract yang di-call influencer
// dan TERBUKTI profit. Sedikit tapi murni.
//
// Pertanyaan yang dijawab modul ini: token itu tampak seperti APA
// SEBELUM dia terbang? Bukan seperti apa sekarang — sekarang sudah telat.
// ============================================================================

export interface SidikJariGuru {
  chain: string;
  address: string;
  symbol: string | null;
  name: string | null;

  // --- rekonstruksi perjalanan harga ---
  hargaAwal: number | null; // harga di candle paling awal yang kita punya
  hargaPuncak: number | null;
  hargaSekarang: number | null;
  perkalianNyata: number | null; // puncak ÷ awal, dari data candle
  jamKePuncak: number | null; // berapa jam dari awal sampai puncak

  // --- TITIK LEPAS LANDAS: saat harga mulai benar-benar bergerak ---
  // Inilah momen yang ingin kita tiru. Ciri-ciri DI SINI yang harus dipelajari.
  lepasLandas: {
    ts: number | null;
    harga: number | null;
    mcapUsd: number | null; // diperkirakan dari suplai sekarang
    umurJam: number | null; // umur token saat lepas landas
    volumeSebelumnya: number | null; // volume rata-rata 6 candle sebelum bergerak
    perkalianSetelahnya: number | null; // dari titik ini ke puncak
  } | null;

  // --- struktur peluncuran (sifat yang melekat sejak lahir) ---
  bundlePct: number | null;
  sniperPct: number | null;
  ratWalletPct: number | null;
  devHoldPct: number | null;
  top10Pct: number | null;
  launchpad: string | null;
  kolCount: number | null; // berapa KOL terdeteksi GMGN — relevan karena ini call influencer
  smartMoneyCount: number | null;
  likuiditasAwalUsd: number | null; // modal pool saat lahir — konteks "masih kecil"
  mcapMigrasi: number | null;
  devSudahBikin: number | null;

  // === EMPAT PERTANYAAN saat MCAP masih kecil ===
  // 1. Ada tanda shiller? 2. Ada tanda whale? 3. Holder naik asli atau scammer?
  // 4. Wallet bagus ikut masuk?
  tanda: {
    shiller: {
      degenCall: number | null; // di-call di grup degen
      walletTerkenal: number | null; // KOL/renowned ikut beli
      iklanBerbayar: boolean; // beli iklan/boost/trending di DexScreener
      akunXBikinToken: number | null; // akun X-nya sudah melahirkan berapa token
      akunXHapusPost: number | null; // jejak menghapus post token lama = rug sebelumnya
      gantiNama: boolean; // akun X ganti nama (daur ulang akun)
    };
    whale: {
      whaleWallet: number | null;
      smartWallet: number | null;
      pembeliBesarUsd: number | null; // pembelian terbesar dari top trader
    };
    holderAsli: {
      walletBaruPct: number | null; // fresh wallet — ciri farming
      botPct: number | null; // porsi bot
      jebakanPct: number | null; // entrapment trader
      ratWallet: number | null;
      didebu: number; // dikirimi token, bukan beli
      pembeliSungguhan: number; // benar-benar beli
    };
    walletBagus: {
      jumlahDikenal: number; // wallet yang sudah punya reputasi baik di DB kita
      contoh: string[];
    };
  };

  // --- siapa yang untung ---
  jumlahTraderDilihat: number;
  jumlahProfit: number;
  jumlahMasihHold: number;
  jumlahBertag: number;
  jumlahDidebu: number;

  dianalisaPada: number;
}

/** Cari titik di mana harga mulai bergerak naik secara berarti. */
function cariLepasLandas(
  candles: Array<{ ts: number; open: number; high: number; low: number; close: number; volume: number }>,
): { indeks: number; harga: number } | null {
  if (candles.length < 8) return null;
  // Dasar = harga terendah dari 20% candle pertama (fase tenang sebelum bergerak)
  const awal = candles.slice(0, Math.max(4, Math.floor(candles.length * 0.2)));
  const dasar = Math.min(...awal.map((c) => c.low).filter((v) => v > 0));
  if (!Number.isFinite(dasar) || dasar <= 0) return null;
  // Lepas landas = candle PERTAMA yang menutup >= 2x dasar. Yang kita mau adalah
  // candle SEBELUMNYA — itulah kondisi terakhir yang masih bisa dibeli murah.
  for (let i = 1; i < candles.length; i++) {
    if (candles[i]!.close >= dasar * 2) {
      const sebelum = candles[i - 1]!;
      return { indeks: i - 1, harga: sebelum.close };
    }
  }
  return null;
}

export async function analisaGuru(id: number): Promise<SidikJariGuru | null> {
  const g = getGuru(id);
  if (!g) return null;
  const chain = g.chain as Chain;

  try {
    // 1. Data dasar + pair address (dibutuhkan untuk candle)
    const pairs = await fetchPairsForTokens(chain, [g.address]);
    let info = await fetchTokenInfo(chain, g.address);
    if (!info) {
      await new Promise((r) => setTimeout(r, 6000));
      info = await fetchTokenInfo(chain, g.address);
    }
    const pair = pairs[0];
    const pairAddress = pair?.pairAddress ?? null;
    const hargaSekarang = pair?.priceUsd ?? info?.price ?? null;
    const mcapSekarang = pair?.mcapUsd ?? info?.mcap ?? null;
    const symbol = pair?.symbol ?? (info?.raw.symbol as string | undefined) ?? null;
    const lahirMs = pair?.pairCreatedAt ?? info?.openTimestampMs ?? null;

    if (!pairAddress) {
      simpanLaporanGuru(id, "GAGAL", null, "Pair tidak ditemukan — tidak bisa ambil riwayat harga.");
      return null;
    }

    // 2. Riwayat harga sejauh mungkin ke belakang (candle 1 jam, maksimum 1000)
    let candles = await fetchOhlcv(chain, pairAddress, "hour", 1, 1000);
    // Token yang terbang dalam hitungan menit butuh resolusi lebih halus
    if (candles.length < 24) candles = await fetchOhlcv(chain, pairAddress, "minute", 15, 1000);
    if (candles.length < 6) {
      simpanLaporanGuru(id, "GAGAL", null, "Riwayat harga terlalu pendek untuk dianalisa.");
      return null;
    }

    const hargaAwal = candles[0]!.open || candles[0]!.close;
    const puncakCandle = candles.reduce((a, b) => (b.high > a.high ? b : a));
    const hargaPuncak = puncakCandle.high;
    const perkalianNyata = hargaAwal > 0 ? hargaPuncak / hargaAwal : null;
    const jamKePuncak = (puncakCandle.ts - candles[0]!.ts) / 3600;

    // suplai dianggap tetap → mcap masa lalu = harga masa lalu × suplai sekarang
    const suplai = hargaSekarang && mcapSekarang ? mcapSekarang / hargaSekarang : null;

    const ll = cariLepasLandas(candles);
    let lepasLandas: SidikJariGuru["lepasLandas"] = null;
    if (ll) {
      const c = candles[ll.indeks]!;
      const sebelumnya = candles.slice(Math.max(0, ll.indeks - 6), ll.indeks);
      const volRata = sebelumnya.length
        ? sebelumnya.reduce((s, x) => s + x.volume, 0) / sebelumnya.length
        : null;
      lepasLandas = {
        ts: c.ts * 1000,
        harga: ll.harga,
        mcapUsd: suplai ? ll.harga * suplai : null,
        // Candle pertama bisa sedikit mendahului pair_created_at yang dilaporkan
        // (indexer beda beberapa menit) → umur negatif kecil dibulatkan ke 0.
        umurJam: lahirMs ? Math.max(0, (c.ts * 1000 - lahirMs) / 3_600_000) : null,
        volumeSebelumnya: volRata,
        perkalianSetelahnya: ll.harga > 0 ? hargaPuncak / ll.harga : null,
      };
    }

    // 3. Siapa yang beli & untung.
    // GMGN sering memutus koneksi sesaat; sekali gagal berarti SEMUA tanda
    // shiller/whale/holder pulang null dan token terlihat "bersih" padahal kita
    // cuma tidak punya datanya. Jadi dicoba ulang, bukan diterima apa adanya.
    let tt = await fetchTopTraders(chain, g.address);
    if (!tt.dataAda) {
      await new Promise((r) => setTimeout(r, 6000));
      tt = await fetchTopTraders(chain, g.address);
    }
    let urutan = 0;
    for (const t of tt.traders) {
      // hanya PEMBELI SUNGGUHAN — wallet yang cuma dikirimi token tidak mengajari apa pun
      if (t.didebu || !((t.buyTx ?? 0) > 0) || !t.address) continue;
      urutan++;
      catatGuruWallet({
        chain: g.chain,
        address: t.address,
        guruTokenId: id,
        beliUsd: t.usdValue,
        profitUsd: t.realizedProfit ?? t.profit,
        masihHold: t.masihHold,
        urutan,
      });
    }

    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    // GMGN mengirim rasio 0–1 untuk sebagian field dan persen untuk sebagian lain.
    // Tanpa penyeragaman, "top-10 17%" tampil sebagai "0.17%" — terbaca sangat aman
    // padahal tidak. Ambang 1.0 aman di sini: rasio kepemilikan tidak pernah >100%.
    // Number(null) === 0, jadi tanpa penjagaan ini field yang HILANG akan tampil
    // sebagai "0%" — terbaca aman padahal kita sebenarnya tidak tahu apa-apa.
    const pct = (v: unknown): number | null => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || n < 0) return null;
      return n <= 1 ? n * 100 : n;
    };

    // Wallet bagus yang ikut masuk: cocokkan pembeli dengan reputasi yang sudah
    // kita kumpulkan sendiri. Hanya PEMBELI SUNGGUHAN yang dihitung.
    const pembeliAsli = tt.traders.filter((t) => !t.didebu && (t.buyTx ?? 0) > 0 && t.address);
    const statWallet = getWalletStatsFor(
      g.chain,
      pembeliAsli.map((t) => t.address),
    );
    const dikenalBagus = [...statWallet.values()].filter(
      (w) => (w.wins ?? 0) > (w.rugs ?? 0) && (w.wins ?? 0) > 0,
    );

    const sidik: SidikJariGuru = {
      chain: g.chain,
      address: g.address,
      symbol,
      name: (pair?.name ?? (raw.name as string | undefined)) ?? null,
      hargaAwal,
      hargaPuncak,
      hargaSekarang,
      perkalianNyata,
      jamKePuncak,
      lepasLandas,
      // Pakai field yang SUDAH diurai kolektor — menggali `raw` sendiri membuat
      // nilainya null diam-diam kalau GMGN mengubah nama field.
      bundlePct: pct(info?.bundleRatio),
      sniperPct: pct(info?.sniperRatio),
      ratWalletPct: pct(info?.ratWalletRatio),
      devHoldPct: pct(info?.devHoldRatio ?? raw.creator_percentage),
      top10Pct: pct(info?.top10Pct),
      launchpad: info?.launchpad ?? (raw.launchpad as string | undefined) ?? null,
      kolCount: info?.kolCount ?? null,
      smartMoneyCount: info?.smartMoneyCount ?? null,
      likuiditasAwalUsd: info?.initialLiquidityUsd ?? null,
      mcapMigrasi: info?.migrationMcap ?? null,
      devSudahBikin: info?.creatorCreatedCount ?? null,
      tanda: {
        shiller: {
          degenCall: info?.degenCallCount ?? null,
          walletTerkenal: info?.renownedWallets ?? null,
          iklanBerbayar:
            (info?.dexPaidAd ?? 0) > 0 || (info?.dexPaidBoost ?? 0) > 0 || (info?.dexTrendingBar ?? 0) > 0,
          akunXBikinToken: info?.twitterCreateTokenCount ?? null,
          akunXHapusPost: info?.twitterDelPostCount ?? null,
          gantiNama: Array.isArray(raw.twitter_name_change_history)
            ? (raw.twitter_name_change_history as unknown[]).length > 0
            : Array.isArray((raw.dev as Record<string, unknown> | undefined)?.twitter_name_change_history)
              ? ((raw.dev as Record<string, unknown>).twitter_name_change_history as unknown[]).length > 0
              : false,
        },
        whale: {
          whaleWallet: info?.whaleWallets ?? null,
          smartWallet: info?.smartWallets ?? null,
          pembeliBesarUsd: pembeliAsli.length
            ? Math.max(...pembeliAsli.map((t) => t.usdValue ?? 0))
            : null,
        },
        holderAsli: {
          walletBaruPct: pct(info?.freshWalletRate),
          botPct: pct(info?.botDegenRate),
          jebakanPct: pct(info?.entrapmentPct),
          ratWallet: info?.ratWallets ?? null,
          didebu: tt.jumlahDidebu,
          pembeliSungguhan: pembeliAsli.length,
        },
        walletBagus: {
          jumlahDikenal: dikenalBagus.length,
          contoh: dikenalBagus.slice(0, 5).map((w) => w.address),
        },
      },
      jumlahTraderDilihat: tt.traders.length,
      jumlahProfit: tt.jumlahProfit,
      jumlahMasihHold: tt.jumlahMasihHold,
      jumlahBertag: tt.jumlahBertag,
      jumlahDidebu: tt.jumlahDidebu,
      dianalisaPada: Date.now(),
    };

    simpanLaporanGuru(id, "SELESAI", sidik);
    logger.info(
      `Guru dianalisa: $${symbol ?? "?"} — perkalian nyata ${perkalianNyata?.toFixed(1) ?? "?"}x, lepas landas di MCAP $${Math.round(lepasLandas?.mcapUsd ?? 0).toLocaleString("id-ID")}`,
    );
    return sidik;
  } catch (err) {
    simpanLaporanGuru(id, "GAGAL", null, String(err).slice(0, 200));
    logger.warn({ err: String(err) }, `Analisa guru #${id} gagal`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// POLA BERSAMA: apa yang SAMA di antara semua pemenang ini?
// ---------------------------------------------------------------------------

function tengah(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  return v[Math.floor(v.length / 2)]!;
}

export interface PolaGuru {
  jumlahDianalisa: number;
  mcapLepasLandas: { median: number | null; min: number | null; maks: number | null };
  umurJamLepasLandas: { median: number | null; min: number | null; maks: number | null };
  perkalianSetelahLepasLandas: { median: number | null; maks: number | null };
  bundlePctMedian: number | null;
  sniperPctMedian: number | null;
  top10PctMedian: number | null;
  kolMedian: number | null;
  launchpad: Record<string, number>;
  walletBerulang: Array<{ chain: string; address: string; jumlahToken: number; totalProfitUsd: number; simbol: string }>;
}

export function polaGuru(): PolaGuru {
  const rows = listGuru().filter((r) => r.status === "SELESAI" && r.laporan_json);
  const sidik = rows
    .map((r) => {
      try {
        return JSON.parse(r.laporan_json!) as SidikJariGuru;
      } catch {
        return null;
      }
    })
    .filter((s): s is SidikJariGuru => s !== null);

  const mcaps = sidik.map((s) => s.lepasLandas?.mcapUsd).filter((v): v is number => typeof v === "number" && v > 0);
  const umur = sidik.map((s) => s.lepasLandas?.umurJam).filter((v): v is number => typeof v === "number" && v >= 0);
  const kali = sidik
    .map((s) => s.lepasLandas?.perkalianSetelahnya)
    .filter((v): v is number => typeof v === "number" && v > 0);

  const launchpad: Record<string, number> = {};
  for (const s of sidik) {
    const k = s.launchpad ?? "(tidak diketahui)";
    launchpad[k] = (launchpad[k] ?? 0) + 1;
  }

  return {
    jumlahDianalisa: sidik.length,
    mcapLepasLandas: {
      median: tengah(mcaps),
      min: mcaps.length ? Math.min(...mcaps) : null,
      maks: mcaps.length ? Math.max(...mcaps) : null,
    },
    umurJamLepasLandas: {
      median: tengah(umur),
      min: umur.length ? Math.min(...umur) : null,
      maks: umur.length ? Math.max(...umur) : null,
    },
    perkalianSetelahLepasLandas: { median: tengah(kali), maks: kali.length ? Math.max(...kali) : null },
    bundlePctMedian: tengah(sidik.map((s) => s.bundlePct ?? NaN)),
    sniperPctMedian: tengah(sidik.map((s) => s.sniperPct ?? NaN)),
    top10PctMedian: tengah(sidik.map((s) => s.top10Pct ?? NaN)),
    kolMedian: tengah(sidik.map((s) => s.kolCount ?? NaN)),
    launchpad,
    walletBerulang: walletBerulangGuru(2),
  };
}

// ---------------------------------------------------------------------------
// KEMIRIPAN DENGAN GURU: "profil aliran token ini menyerupai fase awal runner X
// sebelum crowd masuk" — bukan "token ini bakal naik". Dibandingkan terhadap
// SIDIK JARI LEPAS LANDAS tiap guru (MCAP & umur saat mulai terbang, smart money,
// KOL, bundle). Komponen yang datanya kosong di salah satu sisi dilewati dan
// bobotnya dinormalkan ulang; butuh minimal 2 komponen.
// ---------------------------------------------------------------------------
export interface KemiripanGuru {
  symbol: string;
  skor: number; // 0–100
  rincian: string;
  perkalianGuru: number | null;
}

export function kemiripanGuru(input: {
  mcapUsd: number | null;
  umurJam: number | null;
  smartMoney: number | null;
  kol: number | null;
  bundlePct: number | null;
}): KemiripanGuru | null {
  const rows = listGuru().filter((r) => r.status === "SELESAI" && r.laporan_json);
  let terbaik: KemiripanGuru | null = null;
  for (const r of rows) {
    let s: SidikJariGuru;
    try {
      s = JSON.parse(r.laporan_json!) as SidikJariGuru;
    } catch {
      continue;
    }
    const komponen: Array<{ nama: string; bobot: number; sim: number }> = [];
    const gMcap = s.lepasLandas?.mcapUsd ?? null;
    if (input.mcapUsd && gMcap && input.mcapUsd > 0 && gMcap > 0) {
      const jarak = Math.abs(Math.log10(input.mcapUsd) - Math.log10(gMcap)); // 1 = beda 10×
      komponen.push({ nama: "mcap", bobot: 0.3, sim: Math.max(0, 1 - jarak) });
    }
    const gUmur = s.lepasLandas?.umurJam ?? null;
    if (input.umurJam !== null && gUmur !== null) {
      komponen.push({ nama: "umur", bobot: 0.15, sim: Math.max(0, 1 - Math.abs(input.umurJam - gUmur) / Math.max(gUmur, 2)) });
    }
    if (input.smartMoney !== null && s.smartMoneyCount !== null) {
      komponen.push({ nama: "smart money", bobot: 0.25, sim: Math.min(1, input.smartMoney / Math.max(s.smartMoneyCount, 1)) });
    }
    if (input.kol !== null && s.kolCount !== null) {
      komponen.push({ nama: "KOL", bobot: 0.1, sim: Math.min(1, input.kol / Math.max(s.kolCount, 1)) });
    }
    if (input.bundlePct !== null && s.bundlePct !== null) {
      komponen.push({ nama: "bundle", bobot: 0.1, sim: 1 - Math.min(1, Math.abs(input.bundlePct - s.bundlePct) / 30) });
    }
    if (komponen.length < 2) continue;
    const totalBobot = komponen.reduce((a, k) => a + k.bobot, 0);
    const sim = komponen.reduce((a, k) => a + k.sim * k.bobot, 0) / totalBobot;
    const skor = Math.round(sim * 100);
    if (!terbaik || skor > terbaik.skor) {
      terbaik = {
        symbol: s.symbol ?? r.symbol ?? "?",
        skor,
        rincian: komponen.map((k) => `${k.nama} ${Math.round(k.sim * 100)}%`).join(", "),
        perkalianGuru: s.lepasLandas?.perkalianSetelahnya ?? s.perkalianNyata,
      };
    }
  }
  return terbaik;
}

/** Analisa semua guru yang masih antre, satu per satu (hemat rate limit). */
export async function analisaGuruAntre(daftar: GuruRow[]): Promise<number> {
  let selesai = 0;
  for (const g of daftar) {
    const hasil = await analisaGuru(g.id);
    if (hasil) selesai++;
    await new Promise((r) => setTimeout(r, 1500)); // jangan hajar GMGN
  }
  return selesai;
}
