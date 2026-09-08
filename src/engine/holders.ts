import { getConfig } from "../config.js";
import type { HolderReport } from "../collectors/types.js";
import { getWalletStatsFor, holderRetention, type TokenRow } from "../db/repos.js";

// Analisa kualitas holder — dari metode screening user di Fomo:
// 1. Top holder nominal kecil-kecil = tidak ada conviction → jelek
// 2. Banyak wallet nominal hampir identik = airdrop/bot farming → tolak
// 3. Bagus: holder cukup banyak, top holder pegang nominal berarti & masih hold
// 4. Semua top holder entry jauh di bawah harga sekarang = risiko dump ke kita
// 5. Rekam jejak wallet (dibangun bot sendiri dari waktu ke waktu): wallet yang
//    sering hadir di token pemenang = "jago"; sering di token rug = bahaya
// 6. Retensi: top holder 6 jam lalu masih pegang sekarang = "hold lama" (bagwork)

export type HolderFlag =
  | "HOLDER_SEDIKIT"
  | "TOP_HOLDER_RECEH"
  | "HOLDER_FARMING"
  | "EARLY_HOLDER_DUMP_RISK"
  | "ADA_WALLET_JAGO"
  | "ADA_KOL"
  | "TRADER_CONVICTION"
  | "TRADER_KABUR"
  | "SEMUA_NYANGKUT"
  | "HOLDER_DIDEBU_BANYAK"
  | "ADA_WALLET_SERING_RUG"
  | "HOLDER_TAHAN_LAMA"
  | "HOLDER_CEPAT_KABUR"
  | "DATA_HOLDER_TERBATAS";

export interface HolderQuality {
  skor: number; // 0..100
  flags: HolderFlag[];
  hardReject: boolean;
  rejectReason: string | null;
  ringkasan: string;
}

export function evaluateHolders(token: TokenRow, report: HolderReport): HolderQuality {
  const cfg = getConfig();
  const flags: HolderFlag[] = [];
  let skor = 50;
  let hardReject = false;
  let rejectReason: string | null = null;

  // holderCount 0 hampir selalu berarti "data belum tersedia", bukan benar-benar
  // nol pemegang — jangan tolak token karena data yang belum masuk.
  const hcRaw = report.holderCount ?? token.holder_count ?? null;
  const holderCount = hcRaw === 0 ? null : hcRaw;

  if (holderCount !== null) {
    if (holderCount < cfg.risiko.minHolder) {
      flags.push("HOLDER_SEDIKIT");
      hardReject = true;
      rejectReason = `Holder cuma ${holderCount} (< ${cfg.risiko.minHolder})`;
      skor -= 30;
    } else if (holderCount >= 200) {
      skor += 15;
    } else if (holderCount >= 80) {
      skor += 8;
    }
  }

  if (!report.dataLengkap || report.holders.length === 0) {
    flags.push("DATA_HOLDER_TERBATAS");
    skor -= 5; // data hilang = sedikit lebih berisiko, bukan otomatis gagal
    return {
      skor: clamp(skor),
      flags,
      hardReject,
      rejectReason,
      ringkasan: "Data holder terbatas — hanya jumlah holder yang bisa dicek.",
    };
  }

  const withUsd = report.holders.filter((h) => h.usdValue !== null);

  // --- (1) Nominal top holder ---
  const top10 = withUsd.slice(0, 10);
  if (top10.length >= 3) {
    const median = medianOf(top10.map((h) => h.usdValue!));
    if (median < cfg.risiko.minNominalTopHolderUsd) {
      flags.push("TOP_HOLDER_RECEH");
      hardReject = true;
      rejectReason = `Top holder pegang nominal kecil (median ~$${Math.round(median)}) — tidak ada conviction`;
      skor -= 25;
    } else if (median >= 1000) {
      skor += 15;
    } else if (median >= 400) {
      skor += 8;
    }
  }

  // --- (2) Wallet farming: nominal hampir identik ---
  if (cfg.risiko.deteksiWalletFarming && withUsd.length >= 8) {
    const values = withUsd.map((h) => Math.round(h.usdValue! * 100));
    const freq = new Map<number, number>();
    for (const v of values) freq.set(v, (freq.get(v) ?? 0) + 1);
    const maxSame = Math.max(...freq.values());
    if (maxSame >= Math.max(5, Math.floor(values.length * 0.4))) {
      flags.push("HOLDER_FARMING");
      hardReject = true;
      rejectReason = `${maxSame} wallet pegang nominal persis sama — indikasi airdrop/bot farming`;
      skor -= 30;
    }
  }

  // --- (4) Risiko dump dari early holder ---
  const withEntry = report.holders.filter(
    (h) => h.avgEntryMcapUsd !== null && h.avgEntryMcapUsd !== undefined && h.avgEntryMcapUsd > 0,
  );
  const mcap = token.mcap_usd ?? null;
  if (withEntry.length >= 3 && mcap) {
    // entry MCAP jauh di bawah MCAP sekarang untuk mayoritas top holder → profit besar → rawan dump
    const farBelow = withEntry.filter((h) => mcap / h.avgEntryMcapUsd! >= 5).length;
    const ratio = farBelow / withEntry.length;
    if (ratio >= 0.7) {
      flags.push("EARLY_HOLDER_DUMP_RISK");
      skor -= 15;
    } else if (ratio <= 0.3) {
      // mayoritas entry tidak jauh dari harga sekarang → sehat
      skor += 10;
    }
  }

  // Holder yang masih hold dan profit ("bagwork") — profit wajar & belum jual
  const inProfit = report.holders.filter(
    (h) => h.unrealizedProfitPct !== null && h.unrealizedProfitPct !== undefined && h.unrealizedProfitPct > 0,
  );
  if (report.holders.length > 0 && inProfit.length / report.holders.length >= 0.5) {
    skor += 5;
  }

  // --- (5) Rekam jejak wallet dari database bot sendiri ---
  let jagoCount = 0;
  let rugWalletCount = 0;
  const addrs = report.holders.map((h) => h.address).filter(Boolean);
  if (addrs.length > 0) {
    const stats = getWalletStatsFor(token.chain, addrs);
    for (const s of stats.values()) {
      if (s.wins >= 2 && s.wins > s.rugs) jagoCount++;
      if (s.rugs >= 2 && s.rugs > s.wins) rugWalletCount++;
    }
    if (jagoCount >= 2) {
      flags.push("ADA_WALLET_JAGO");
      skor += 12;
    } else if (jagoCount === 1) {
      skor += 5;
    }
    if (rugWalletCount >= 2) {
      flags.push("ADA_WALLET_SERING_RUG");
      skor -= 15;
    }
  }
  // Tag smart money dari GMGN (kalau kebetulan tersedia)
  if (report.holders.some((h) => h.tag && /smart|kol|whale/i.test(h.tag))) {
    skor += 5;
  }

  // Data agregat GMGN (dari feed new-pairs): smart money & KOL yang masuk.
  // Permintaan user: "banyak KOL masuk juga indicator" → KOL jadi indikator penuh.
  let gmgnSmart = 0;
  let gmgnKol = 0;
  let traderHoldPct: number | null = null;
  let traderProfitPct: number | null = null;
  if (token.gmgn_json) {
    try {
      const g = JSON.parse(token.gmgn_json) as { smartDegenCount?: number | null; renownedCount?: number | null; bluechipOwnerPct?: number | null };
      gmgnSmart = g.smartDegenCount ?? 0;
      gmgnKol = g.renownedCount ?? 0;
      if (gmgnSmart >= 10) {
        skor += 14;
        if (!flags.includes("ADA_WALLET_JAGO")) flags.push("ADA_WALLET_JAGO");
      } else if (gmgnSmart >= 3) {
        skor += 8;
      }
      if (gmgnKol >= 5) {
        skor += 12;
        flags.push("ADA_KOL");
      } else if (gmgnKol >= 2) {
        skor += 7;
        flags.push("ADA_KOL");
      }
      if ((g.bluechipOwnerPct ?? 0) >= 0.05) skor += 4; // holder yang juga pegang bluechip

      // Rekam jejak top trader dari GMGN OpenAPI ("cek holder 1-1, PnL-nya gimana"):
      // trader yang UNTUNG dan MASIH HOLD = conviction nyata, bukan flipper.
      const g2 = g as unknown as {
        traderProfitCount?: number; traderHoldCount?: number; traderTaggedCount?: number;
        traderTotal?: number; traderDidebuCount?: number;
      };

      // --- PEMEGANG "DIDEBU": punya token tapi TIDAK PERNAH MEMBELI ---
      // Riset (Blockworks 2025, kasus ARTIC/WUKONG): operator menyebar token
      // sebanyak 0,000000001 ke ribuan wallet untuk menggelembungkan jumlah holder;
      // ARTIC kemudian rug. Biayanya murah — sewa akun token ~$0,20 dan bisa
      // diklaim balik, jadi 5.000 "holder" palsu cuma menahan ~$1.000 sementara.
      // Pembeda yang dipakai BUKAN nominal posisi (tidak ada dasar penelitiannya
      // dan akan meleset dari wallet bundel yang posisinya besar), melainkan
      // ADA/TIDAKNYA transaksi beli — biner dan tidak bisa dipalsukan.
      if ((g2.traderTotal ?? 0) >= 10) {
        const rasioDidebu = (g2.traderDidebuCount ?? 0) / g2.traderTotal!;
        if (rasioDidebu >= 0.5) {
          skor -= 20;
          flags.push("HOLDER_DIDEBU_BANYAK");
        } else if (rasioDidebu >= 0.25) {
          skor -= 10;
          flags.push("HOLDER_DIDEBU_BANYAK");
        }
      }
      if ((g2.traderTotal ?? 0) >= 5) {
        const total = g2.traderTotal!;
        const rasioHold = (g2.traderHoldCount ?? 0) / total;
        const rasioProfit = (g2.traderProfitCount ?? 0) / total;
        traderHoldPct = Math.round(rasioHold * 100);
        traderProfitPct = Math.round(rasioProfit * 100);
        if (rasioHold >= 0.6 && rasioProfit >= 0.5) {
          skor += 10; // trader untung & tetap hold = sinyal kuat
          flags.push("TRADER_CONVICTION");
        } else if (rasioHold < 0.3) {
          skor -= 8; // trader untung lalu kabur semua = giliran kita jadi bag holder
          flags.push("TRADER_KABUR");
        }
        // SEMUA NYANGKUT: hampir semua top trader masih memegang, tapi hampir tidak
        // ada yang untung. Mereka bukan "yakin" — mereka TERJEBAK di bawah harga beli.
        // Kasus PEPEFART: 30/30 hold, cuma 1 profit; MCAP $589rb → $2rb dalam hitungan
        // detik. Diukur ulang terhadap keadaan token SEKARANG (bukan snapshot basi):
        // 31 kasus RUG 29,0% vs 135 pembanding 15,6% — hampir dua kali lipat; turun
        // dari puncak median -78,4% vs -48,7%. Ini penanda RUG, bukan sekadar lemah.
        if (rasioHold >= 0.7 && rasioProfit <= 0.15) {
          skor -= 25;
          flags.push("SEMUA_NYANGKUT");
        }
        // CATATAN: traderTaggedCount TIDAK dipakai lagi. GMGN mengisi `tag` dengan
        // peringkat ("TOP1", "TOP2", …) untuk SEMUA trader, jadi angkanya selalu
        // penuh dan bonus ini menyala pada token apa pun — termasuk PEPEFART (30/30).
      }
    } catch {}
  }

  // --- (6) Retensi holder: "hold lama atau cepat kabur" ---
  const retensi = holderRetention(token.id, 6);
  if (retensi !== null) {
    if (retensi >= 0.7) {
      flags.push("HOLDER_TAHAN_LAMA");
      skor += 8;
    } else if (retensi < 0.3) {
      flags.push("HOLDER_CEPAT_KABUR");
      skor -= 8;
    }
  }

  const ringkasan = buatRingkasan(report, holderCount, flags, {
    jagoCount, rugWalletCount, retensi, gmgnSmart, gmgnKol, traderHoldPct, traderProfitPct,
  });
  return { skor: clamp(skor), flags, hardReject, rejectReason, ringkasan };
}

function buatRingkasan(
  report: HolderReport,
  holderCount: number | null,
  flags: HolderFlag[],
  rep?: {
    jagoCount: number; rugWalletCount: number; retensi: number | null;
    gmgnSmart?: number; gmgnKol?: number; traderHoldPct?: number | null; traderProfitPct?: number | null;
  },
): string {
  const parts: string[] = [];
  if (holderCount !== null) parts.push(`${holderCount} holder`);
  const top10 = report.holders.slice(0, 10).filter((h) => h.usdValue !== null);
  if (top10.length > 0) {
    const median = medianOf(top10.map((h) => h.usdValue!));
    parts.push(`median top-10 ~$${Math.round(median).toLocaleString("en")}`);
  }
  if (rep && (rep.gmgnSmart ?? 0) > 0) parts.push(`🧠 ${rep.gmgnSmart} smart money (GMGN)`);
  if (rep && (rep.gmgnKol ?? 0) > 0) parts.push(`👑 ${rep.gmgnKol} KOL`);
  if (flags.includes("HOLDER_DIDEBU_BANYAK")) parts.push("🚩 banyak pemegang tidak pernah membeli (didebu)");
  if (rep && rep.traderHoldPct != null) {
    parts.push(`top trader: ${rep.traderHoldPct}% masih hold, ${rep.traderProfitPct ?? 0}% profit`);
  }
  if (rep && rep.jagoCount > 0) parts.push(`⭐ ${rep.jagoCount} wallet jago`);
  if (rep && rep.rugWalletCount > 0) parts.push(`☠️ ${rep.rugWalletCount} wallet sering rug`);
  if (rep && rep.retensi !== null) parts.push(`hold 6 jam: ${Math.round(rep.retensi * 100)}%`);
  if (flags.includes("EARLY_HOLDER_DUMP_RISK")) parts.push("⚠️ early holder profit besar");
  if (flags.includes("HOLDER_FARMING")) parts.push("🚫 indikasi farming");
  if (flags.includes("DATA_HOLDER_TERBATAS")) parts.push("(data terbatas)");
  return parts.join(", ");
}

function medianOf(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}
