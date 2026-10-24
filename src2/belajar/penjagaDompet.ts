// 🛡 DOMPET PENJAGA LINTAS TOKEN (24 Okt 2026, boss: "token2 runner yang dia kasi … bisa ketauan wallet2 apa yang jadi penjaga").
// DEFINISI cryptoiz (tweet $DOPE 14 Okt): wallet "menjaga" bila harga turun ≥ 40 % SESUDAH ia beli dan ia masih memegang ≥ 80 %
// tokennya; bukan whale terbesar, bukan dev; tier S/A/C. (Versi pagi 24 Okt keliru: "beli saat ≤ 50 % ATH" = pembeli dip.)
// Riset: 53 CA yang disebut @cryptoiz_IDN (docs/riset/penjaga-cryptoiz-tweets.md) → holder + trader teratas GMGN → 266 wallet di ≥ 4
// token → token_trades per wallet + lilin 1 jam: jaga = harga sempat ≤ 0,6 × harga beli pertamanya & jual ≤ 20 % sampai titik itu.
// Tier: S = jaga ≥ 8 token, A = 4–7, C = 2–3 (jaga/turun ≥ 0,5–0,6). Cek silang: $fone 10 dompet kita (cryptoiz: 12), $DOPE 11 (21).
// nJaga = token dijaga, nTahan = token yang pernah turun ≥ 40 % sesudah ia beli. Override tanpa deploy: kv `penjaga_dompet`
// ([{w,tier}], tier "X" = buang). Data riset, BUKAN saran beli.
import { kvGetJson } from "../db/database.js";

export type TierPenjaga = "S" | "A" | "B" | "C" | "T"; // B & T dari versi pagi 24 Okt — tidak dipakai lagi
export interface DompetPenjaga { w: string; tier: TierPenjaga; nJaga?: number; nTahan?: number; usdJaga?: number }

export const DOMPET_PENJAGA_AWAL: DompetPenjaga[] = [
  { w: "Em8J3gBWapfVBGVhVipwQnLrqCvnWBnLajw6XFsFECPF", tier: "S", nJaga: 25, nTahan: 25, usdJaga: 169281 },
  { w: "7JCe3GHwkEr3feHgtLXnmuJ1yB3A7coSeyynxTBgdG8k", tier: "S", nJaga: 23, nTahan: 23, usdJaga: 168116 },
  { w: "7iVCXQn4u6tiTEfNVqbWSEsRdEi69E9oYsSMiepuECwi", tier: "S", nJaga: 21, nTahan: 21, usdJaga: 127259 },
  { w: "AxtZoNYhAxvpv416hW7yzpTdcJeY45t8JyGUYMJXL9G", tier: "S", nJaga: 8, nTahan: 12, usdJaga: 156912 },
  { w: "4GELppbfrevo3eQ8nAywmN2irRrCeGTSmQ19vwzyTS8P", tier: "S", nJaga: 8, nTahan: 11, usdJaga: 441371 },
  { w: "rgdedn4AL4aGPgDjFCJtDGnTyykBrip7sdjzRipvQxQ", tier: "A", nJaga: 7, nTahan: 9, usdJaga: 124415 },
  { w: "APUnpSv4HDpNPfed4dPqAnz75REWYbM5vTHaTnApLe1P", tier: "A", nJaga: 7, nTahan: 8, usdJaga: 2032 },
  { w: "32mRYcNZJfG8gFrn9gvqusUtaWekXVAVQpkc97j5M9iT", tier: "A", nJaga: 6, nTahan: 7, usdJaga: 9905 },
  { w: "2snHHreXbpJ7UwZxPe37gnUNf7Wx7wv6UKDSR2JckKuS", tier: "A", nJaga: 6, nTahan: 6, usdJaga: 125243 },
  { w: "AH39BneW9UeWxQysUcwogQrYFdPvJuRVZ5w4ccq9SKfL", tier: "A", nJaga: 6, nTahan: 6, usdJaga: 89355 },
  { w: "2h7Ns9w2grSeQ9mE9WggJZvxMKKLNADJrKTSLucrbmzB", tier: "A", nJaga: 6, nTahan: 6, usdJaga: 21699 },
  { w: "DAqCpTpQN1JNCDYLXWir28q1J2eXSufiNNADsSnUQTBZ", tier: "A", nJaga: 5, nTahan: 5, usdJaga: 35129 },
  { w: "3P3Tr5HErnSSqmNrjGXBaACxQj3NmKfi3Efbu5FuuY7i", tier: "A", nJaga: 4, nTahan: 5, usdJaga: 20335 },
  { w: "Aoa8zSwKiqjDcbV21GPtGa96i2PZcJ2NraKCTajDnaJg", tier: "A", nJaga: 4, nTahan: 5, usdJaga: 218 },
  { w: "8QcfLoVEgrjGA7iHAKxRbryoRRCQwDaUyZDjVwW2UkXz", tier: "A", nJaga: 4, nTahan: 5, usdJaga: 19023 },
  { w: "FVj2rfko4tFAGjVv44w34jXPZ1PA3wYGBhpDuTQWxbbv", tier: "A", nJaga: 4, nTahan: 4, usdJaga: 47837 },
  { w: "GAsnqm4XkNkPVgrAofNQ65jWf8f3tKCLHhE9ZqSy2AP1", tier: "A", nJaga: 4, nTahan: 6, usdJaga: 265538 },
  { w: "DMqibTACAF4piJjA92Kuim7pxzuNGFizmuZ5KTtttnx8", tier: "A", nJaga: 4, nTahan: 4, usdJaga: 12635 },
  { w: "FgCteMk5NCERqR4u2RWjfZ9SPA5kpw2yGnsPYMUQ8zyA", tier: "A", nJaga: 4, nTahan: 6, usdJaga: 111140 },
  { w: "AVHR6Zedgq5qGPaAZYf9dfS4hHXed17NSh3t5ShNPkzA", tier: "A", nJaga: 4, nTahan: 5, usdJaga: 36347 },
  { w: "4RS3Hfjr6KCRNuBdhFt3iBQHKXDgEunLMK8dqCvLdq2Z", tier: "A", nJaga: 4, nTahan: 4, usdJaga: 32459 },
  { w: "3nLh14fRyZr1EBpp7jJqwBqKt8uLBFZ1rTmVTfLvnkfj", tier: "C", nJaga: 5, nTahan: 9, usdJaga: 77069 },
  { w: "FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT", tier: "C", nJaga: 5, nTahan: 9, usdJaga: 177292 },
  { w: "3pCdgi5jbuTLs3CG43uqX58yLxzbBmFHZjjQnX3JT2KX", tier: "C", nJaga: 4, nTahan: 8, usdJaga: 58159 },
  { w: "ECTVTo9SStxuMUwcuk4CM5LdAamNfRjzDtPdcg7PeJhY", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 10539 },
  { w: "GijFWw4oNyh9ko3FaZforNsi3jk6wDovARpkKahPD4o5", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 22349 },
  { w: "215nhcAHjQQGgwpQSJQ7zR26etbjjtVdW74NLzwEgQjP", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 70853 },
  { w: "AyosUDBqYQRRSgVABpi7wc9EjBzy3uzGPXMjXGR89yMF", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 32485 },
  { w: "GsVfkZAoTLCCHtWN54kjaWw9dDXyTLY1MzJeEck9KpCo", tier: "C", nJaga: 3, nTahan: 3, usdJaga: 47098 },
  { w: "4gDkLnZ39WiKVikJG5dGpf9cqk6BsUiY7dEVbV3AAeuu", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 88276 },
  { w: "5RZPhPW9qGEd3hRGibgYaF5Yk2jBzXR1VZMKSP71C3Lb", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 259758 },
  { w: "3xEgQCqNhJGHqavQzEFpmet8Vtc6o1L43snhRFeVLE1w", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 51044 },
  { w: "3LzAWMe6RPx1AVDoUJ47JUhBN3EswyVBrf1jhfPciwCi", tier: "C", nJaga: 3, nTahan: 3, usdJaga: 509 },
  { w: "2EGcqkFurLAtATX5it9CkMdrU1vocwTEjGuLEq5syGiU", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 189809 },
  { w: "5hAgYC8TJCcEZV7LTXAzkTrm7YL29YXyQQJPCNrG84zM", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 75657 },
  { w: "FZ8ofuKKQbZ6QKRGYb75hD2Un56MKJzF6zErpcLn3Cma", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 125528 },
  { w: "F5MYbjEATQFD6rxwdS2zXzEHBGuUhSGvJkUhLFAcr4hv", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 101038 },
  { w: "HWYpE693cw8AWxHSynrHhUsKDbfzubAFYWpTcMZdNWKR", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 71674 },
  { w: "Be24Gbf5KisDk1LcWWZsBn8dvB816By7YzYF5zWZnRR6", tier: "C", nJaga: 3, nTahan: 3, usdJaga: 123282 },
  { w: "7Dv2LpxmhA1j7c3z4e989eXLL5tuC2cVXoURsWqdUjYW", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 7637 },
  { w: "BCrTEXmWutwPz8qv6w1S5gDbaLnSLpXKM5kSGVWyyfxu", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 8890 },
  { w: "HZXdwRRw27kfpYtTqc7bMfrRgK3LSUaiKDFtqoEihik8", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 7382 },
  { w: "yMBRVpuVm7bgASPEvEhVtKTbz4g4UhNFEDz8kBmHAv1", tier: "C", nJaga: 3, nTahan: 5, usdJaga: 7570 },
  { w: "87rRdssFiTJKY4MGARa4G5vQ31hmR7MxSmhzeaJ5AAxJ", tier: "C", nJaga: 3, nTahan: 3, usdJaga: 27831 },
  { w: "ArQFoS5vQqZ3CJHgeXEk9H2GPr5kXGzyyL2YuVM64euu", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 18035 },
  { w: "CHUPgnMpDtLumrhgHHxgkkHk34pki5HsVpQQAojY4Y2u", tier: "C", nJaga: 3, nTahan: 3, usdJaga: 45611 },
  { w: "w9qaNgUnSb6i9CTNxHUbsKz6Nv7H4YZCXgbszrYr2P3", tier: "C", nJaga: 3, nTahan: 4, usdJaga: 3375 },
  { w: "8k1sAmVUjzaZkxqexeYkCPphjcQobYugQeGmCyvKtHNG", tier: "C", nJaga: 2, nTahan: 2, usdJaga: 26254 },
  { w: "DUtc1iJDXEabmCKFK8ig5QptVBPcLQp1TpRKx4cHkugW", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 32588 },
  { w: "EC2f5DnHzuNRit1ExqghSifDbp1wgrzktsRRZCtU92MJ", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 125070 },
  { w: "82waJRyAcxDDJJnDGbd24pLwr9Z1BbwdGANaUkGu832G", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 33480 },
  { w: "8QSTHem1T2BnP4keX1cM34U8LRQnr89CVeAysJtepUVc", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 26236 },
  { w: "CPLD9gcawJcjiMKD8ozvRf7j5XmPmC2xgdrx86Wrzjwa", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 159617 },
  { w: "Gou8UYcwvxC1SV87iuedUAiY7gj99qyhfEJxGpAo3cX9", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 28972 },
  { w: "AEtL29wgARtujVynpgoDtUMLvM7NmZ6WALcjD2NjU8Dk", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 262069 },
  { w: "2KaJNevCXM9uQ7WmkucpewXmoLpyN8jCARFpQHbwX8uU", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 15857 },
  { w: "BfQm8e2pTESBk2mmfRx2eQCYAz57j2fvQmbH2UVcUUEk", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 135771 },
  { w: "GVXndNAyARszNNYd1BYnscyYae6d7farHXw1yUDgu7ga", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 4613 },
  { w: "DvjYApEncBDYSQoN2AMjPTM1rM5xo6WkWp5yZqwPSXxN", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 64045 },
  { w: "DdM1tyCdoEyoxYYmGMjdf5rRPcpmj3UzZTpE7ScuTf7d", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 206353 },
  { w: "DxM1hfY8FQ8dNGrucuJzhJcF8KRbjk8WBwrgKvQ9spPv", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 16588 },
  { w: "Fvkc2thk1YcAASdR2gi8uf9n67JW9Dqqr9iRd99MDhoB", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 150142 },
  { w: "BvovJeBAzTLJYb4kFbpHduc5A6j36XjtENi7V4ccnpfr", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 88807 },
  { w: "Cqu5uKfKh6mSfqasYKGDYghGc7J54FAp9WCus9QnQSsR", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 111225 },
  { w: "EtJ99fc12VsMrPgrMQF2EDxuM6j61RY54b5ySiouBBES", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 45518 },
  { w: "9shTdYV122kjZh4kxBgRj5mwBD9qK5Mzxz3zHhKJ5HKe", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 104249 },
  { w: "CqcDMhNHU4a4RfoWkmyycuzdsb7kyiCyiJ3wJy1QHwHy", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 17365 },
  { w: "BvApEL9H3nnn2mezyUQQsSxvnwwBpkVFF3Yh61MZSruZ", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 66564 },
  { w: "FGK2FbJr9NZYs5ToFe8SZF5QQQPFhSN3KJZ1PepqGi9B", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 29075 },
  { w: "GFEiwBRnFPcHj7XgV6izo8Qpx6KoqEp9LKHSqy4L8mRs", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 12667 },
  { w: "7Di42mhPAkuWpWV9Wpu1C5GNMYVftzYcJiw9eArmxgH3", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 12169 },
  { w: "4ceopHPgw9wATNvAMnDdekQoLtRxs4ELvq4FAdMA8UQq", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 31503 },
  { w: "55KggoKVUt9QP9AWdQEDKKW7dWqHWrYSKLzTpxyCepSa", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 48786 },
  { w: "FUc8rjmpihegH9amRBtVR1YT2qB2fJZrr6S7hf3oqFDG", tier: "C", nJaga: 2, nTahan: 3, usdJaga: 15110 },
  { w: "HDU5YsHQ7eHdoRdhUbKjvjSpgfZt57rWiDZBEpWmz1s7", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 45861 },
  { w: "5aSxybnZWyzGJHmJPcYWtQNwMUDN8ukHuGyyPEKixqTW", tier: "C", nJaga: 2, nTahan: 4, usdJaga: 5716 },
];

/** Daftar aktif: kv `penjaga_dompet` menimpa/menambah daftar awal (tier "X" = buang). */
export function daftarDompetPenjaga(): DompetPenjaga[] {
  const m = new Map(DOMPET_PENJAGA_AWAL.map((d) => [d.w, d]));
  try {
    for (const d of kvGetJson<Array<{ w: string; tier: string }>>("penjaga_dompet", [])) {
      if (!d?.w) continue;
      if (d.tier === "X") m.delete(d.w);
      else if (["S", "A", "B", "C", "T"].includes(d.tier)) m.set(d.w, { ...(m.get(d.w) ?? {}), w: d.w, tier: d.tier as TierPenjaga });
    }
  } catch { /* kv rusak → daftar awal */ }
  return [...m.values()];
}

// ───────────── PINDAI TOKEN YANG DIJAGA (24 Okt 2026): isi dompet semua penjaga → token yang dipegang banyak penjaga sekaligus.
export interface PeganganPenjaga { w: string; tier: TierPenjaga; mint: string; jumlah: number }
export interface TokenDijaga { mint: string; nPenjaga: number; tier: Record<TierPenjaga, number>; wallets: Array<{ w: string; tier: TierPenjaga; usd: number | null }>; usd: number | null; simbol: string | null; mcap: number | null; liq: number | null }
// 24 Okt (scan pertama 485 token: saham-x SPCXx/NVDAx & token rute OPENAI/SPCX dipegang receh): ≥ $100/dompet, MC ≤ $20 jt, liq ≥ 90 % MC = saham-x/rute → buang
export const ATURAN_PINDAI = { minPenjaga: 2, minUsdPerDompet: 100, kartuMinPenjaga: 3, kartuMinUsd: 1000, mcapMin: 10_000, mcapMaks: 20_000_000, liqMaksRasio: 0.9, jedaKartuMs: 12 * 3_600_000 };
const MINT_ABAIKAN = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

/** FUNGSI MURNI: kelompokkan pegangan per mint; hanya penjaga A/B/C dihitung (T ikut tercantum), pegangan < $100 dibuang bila harga diketahui. */
export function kelompokkanDijaga(pegang: PeganganPenjaga[], harga: Map<string, { harga: number | null; simbol: string | null; mcap: number | null; liq: number | null }>): TokenDijaga[] {
  const per = new Map<string, PeganganPenjaga[]>();
  for (const p of pegang) { if (p.jumlah <= 0 || MINT_ABAIKAN.has(p.mint)) continue; (per.get(p.mint) ?? per.set(p.mint, []).get(p.mint)!).push(p); }
  const out: TokenDijaga[] = [];
  for (const [mint, L] of per) {
    const h = harga.get(mint);
    const wallets = L.map((p) => ({ w: p.w, tier: p.tier, usd: h?.harga ? p.jumlah * h.harga : null }))
      .filter((x) => x.usd === null || x.usd >= ATURAN_PINDAI.minUsdPerDompet);
    const tier: Record<TierPenjaga, number> = { S: 0, A: 0, B: 0, C: 0, T: 0 };
    for (const x of wallets) tier[x.tier]++;
    const nPenjaga = tier.S + tier.A + tier.B + tier.C;
    if (nPenjaga < ATURAN_PINDAI.minPenjaga) continue;
    if (h?.mcap && (h.mcap < ATURAN_PINDAI.mcapMin || h.mcap > ATURAN_PINDAI.mcapMaks)) continue;
    if (h?.mcap && h.liq && h.liq >= ATURAN_PINDAI.liqMaksRasio * h.mcap) continue;
    const usd = wallets.some((x) => x.usd !== null) ? wallets.reduce((s, x) => s + (x.usd ?? 0), 0) : null;
    out.push({ mint, nPenjaga, tier, wallets: wallets.sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0)), usd, simbol: h?.simbol ?? null, mcap: h?.mcap ?? null, liq: h?.liq ?? null });
  }
  return out.sort((a, b) => b.tier.A - a.tier.A || b.nPenjaga - a.nPenjaga || (b.usd ?? 0) - (a.usd ?? 0));
}

export interface BeliPenjaga { w: string; tier: TierPenjaga; mint: string; usd: number | null; ts: number; sig: string }
export interface AlarmPenjaga { mint: string; jenis: "KERUMUNAN" | "TIER_A"; beli: BeliPenjaga[] }

export const ATURAN_ALARM = { jendelaMs: 10 * 60_000, minDompet: 2, minUsdTierA: 200, minUsdCatat: 50, jedaUlangMs: 2 * 3_600_000 };

/**
 * FUNGSI MURNI: dari beli penjaga terbaru, tentukan alarm baru.
 *  • KERUMUNAN = ≥ 2 dompet penjaga BERBEDA (tier S/A/C) beli mint yang sama dalam 10 mnt (versi kita dari "ALARM KERUMUNAN" cryptoiz);
 *  • TIER_A = satu dompet tier S/A beli ≥ $200.
 * Trader dip (T) tidak memicu sendiri, tetapi ikut tercantum bila beli di jendela yang sama. Satu mint tidak diulang < 2 jam.
 */
export function putuskanAlarm(beli: BeliPenjaga[], now: number, terakhir: Map<string, number>): AlarmPenjaga[] {
  const out: AlarmPenjaga[] = [];
  const baru = beli.filter((b) => now - b.ts <= ATURAN_ALARM.jendelaMs && (b.usd === null || b.usd >= ATURAN_ALARM.minUsdCatat));
  const perMint = new Map<string, BeliPenjaga[]>();
  for (const b of baru) (perMint.get(b.mint) ?? perMint.set(b.mint, []).get(b.mint)!).push(b);
  for (const [mint, L] of perMint) {
    const t = terakhir.get(mint);
    if (t !== undefined && now - t < ATURAN_ALARM.jedaUlangMs) continue;
    const penjaga = new Set(L.filter((b) => b.tier !== "T").map((b) => b.w));
    const tierA = L.some((b) => (b.tier === "A" || b.tier === "S") && (b.usd ?? 0) >= ATURAN_ALARM.minUsdTierA);
    if (penjaga.size >= ATURAN_ALARM.minDompet) out.push({ mint, jenis: "KERUMUNAN", beli: L });
    else if (tierA) out.push({ mint, jenis: "TIER_A", beli: L });
  }
  return out;
}
