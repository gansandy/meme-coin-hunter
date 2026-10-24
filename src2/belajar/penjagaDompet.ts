// 🛡 DOMPET PENJAGA LINTAS TOKEN (24 Okt 2026, boss: "token2 runner yang dia kasi … bisa ketauan wallet2 apa yang jadi penjaga").
// Riset (docs/riset/penjaga-cryptoiz-tweets.md): 51 CA Solana yang disebut @cryptoiz_IDN "dijaga Price Guardian" → holder & trader
// teratas GMGN tiap token disilangkan → 81 wallet muncul di ≥ 4 token → per wallet dicek transaksinya di token itu:
//   jaga  = beli saat harga ≤ 50 % ATH (lilin 1 jam sebelum beli)   — definisi penjaga cryptoiz;
//   tahan = sisa token ≥ 50 % dari yang dibeli.
// Tier: A = jaga & tahan di ≥ 4 token (atau ≥ 3 dengan ≥ $20K), B = 2–3 token, C = sama tapi dana kecil (< $1K),
// T = trader dip (beli di −50 % di ≥ 4 token tapi TIDAK menahan — "trader cepat" cryptoiz, sinyal pendamping saja).
// Daftar awal di bawah; tambahan/ubah tanpa deploy lewat kv `penjaga_dompet` ([{w,tier}]). Data riset, BUKAN saran beli.
import { kvGetJson } from "../db/database.js";

export type TierPenjaga = "A" | "B" | "C" | "T";
export interface DompetPenjaga { w: string; tier: TierPenjaga; nJaga?: number; nTahan?: number; usdJaga?: number }

export const DOMPET_PENJAGA_AWAL: DompetPenjaga[] = [
  { w: "APUnpSv4HDpNPfed4dPqAnz75REWYbM5vTHaTnApLe1P", tier: "A", nJaga: 11, nTahan: 11, usdJaga: 2032 },
  { w: "rgdedn4AL4aGPgDjFCJtDGnTyykBrip7sdjzRipvQxQ", tier: "A", nJaga: 8, nTahan: 6, usdJaga: 117113 },
  { w: "2snHHreXbpJ7UwZxPe37gnUNf7Wx7wv6UKDSR2JckKuS", tier: "A", nJaga: 6, nTahan: 6, usdJaga: 6909 },
  { w: "3nLh14fRyZr1EBpp7jJqwBqKt8uLBFZ1rTmVTfLvnkfj", tier: "A", nJaga: 7, nTahan: 4, usdJaga: 51017 },
  { w: "32mRYcNZJfG8gFrn9gvqusUtaWekXVAVQpkc97j5M9iT", tier: "A", nJaga: 5, nTahan: 4, usdJaga: 6315 },
  { w: "7JCe3GHwkEr3feHgtLXnmuJ1yB3A7coSeyynxTBgdG8k", tier: "A", nJaga: 4, nTahan: 4, usdJaga: 23038 },
  { w: "w9qaNgUnSb6i9CTNxHUbsKz6Nv7H4YZCXgbszrYr2P3", tier: "A", nJaga: 4, nTahan: 4, usdJaga: 2310 },
  { w: "GgbCFRHHAPv5i1fqt1D1buf8FPNA31oKrkZvXDyZymsT", tier: "A", nJaga: 5, nTahan: 3, usdJaga: 22871 },
  { w: "CPLD9gcawJcjiMKD8ozvRf7j5XmPmC2xgdrx86Wrzjwa", tier: "A", nJaga: 4, nTahan: 3, usdJaga: 134255 },
  { w: "FVj2rfko4tFAGjVv44w34jXPZ1PA3wYGBhpDuTQWxbbv", tier: "A", nJaga: 3, nTahan: 3, usdJaga: 40167 },
  { w: "7Dv2LpxmhA1j7c3z4e989eXLL5tuC2cVXoURsWqdUjYW", tier: "B", nJaga: 5, nTahan: 3, usdJaga: 3476 },
  { w: "yMBRVpuVm7bgASPEvEhVtKTbz4g4UhNFEDz8kBmHAv1", tier: "B", nJaga: 5, nTahan: 3, usdJaga: 3341 },
  { w: "HZXdwRRw27kfpYtTqc7bMfrRgK3LSUaiKDFtqoEihik8", tier: "B", nJaga: 5, nTahan: 3, usdJaga: 3251 },
  { w: "Be24Gbf5KisDk1LcWWZsBn8dvB816By7YzYF5zWZnRR6", tier: "B", nJaga: 4, nTahan: 3, usdJaga: 8404 },
  { w: "AJofLRzr9Hj6P86u2pQuxhLM12ZaMupRtxMDmyAJ18KN", tier: "B", nJaga: 5, nTahan: 2, usdJaga: 14038 },
  { w: "Gou8UYcwvxC1SV87iuedUAiY7gj99qyhfEJxGpAo3cX9", tier: "B", nJaga: 4, nTahan: 2, usdJaga: 19299 },
  { w: "HaHToYj1EDQf2FzwV9g34wWumk1nsgv55Mu2ou7FFX9Q", tier: "B", nJaga: 4, nTahan: 2, usdJaga: 18267 },
  { w: "5aSxybnZWyzGJHmJPcYWtQNwMUDN8ukHuGyyPEKixqTW", tier: "B", nJaga: 4, nTahan: 2, usdJaga: 1871 },
  { w: "DdM1tyCdoEyoxYYmGMjdf5rRPcpmj3UzZTpE7ScuTf7d", tier: "B", nJaga: 2, nTahan: 2, usdJaga: 114217 },
  { w: "83b2LMf12aLec92kur3duRA8VvUkLaXUtML31aCcZNCM", tier: "B", nJaga: 2, nTahan: 2, usdJaga: 57562 },
  { w: "2h7Ns9w2grSeQ9mE9WggJZvxMKKLNADJrKTSLucrbmzB", tier: "B", nJaga: 2, nTahan: 2, usdJaga: 8977 },
  { w: "Aoa8zSwKiqjDcbV21GPtGa96i2PZcJ2NraKCTajDnaJg", tier: "C", nJaga: 5, nTahan: 4, usdJaga: 206 },
  { w: "3LzAWMe6RPx1AVDoUJ47JUhBN3EswyVBrf1jhfPciwCi", tier: "C", nJaga: 4, nTahan: 4, usdJaga: 455 },
  { w: "HeaPzXgCqcqwooBUEksNBBMJPM76qPZj2GPRn4Up4E21", tier: "C", nJaga: 3, nTahan: 2, usdJaga: 403 },
  { w: "5FpyhcCGzLcgnY36MeEjb2ujdVnf8c77CQRQePmWjwzE", tier: "T", nJaga: 5, nTahan: 1, usdJaga: 2400 },
  { w: "2ce9tZ9h6oeuMpgNbGejRTCP7J7xGPkoRY3rLPvHPb9b", tier: "T", nJaga: 4, nTahan: 1, usdJaga: 34894 },
  { w: "Ep9ubSKVc3YpbmVXnJnAJPs6MNgoWpdCAFzPmqhAAtZ5", tier: "T", nJaga: 4, nTahan: 1, usdJaga: 32144 },
  { w: "8U8TRHDY1yFZ4qLtuVRKVxQEij43eMfUgMvxBeK3U99F", tier: "T", nJaga: 4, nTahan: 1, usdJaga: 14801 },
  { w: "9nXDunV8eNvYSVys7JSBkm2hz9Q79Q3EYeko19srVeMC", tier: "T", nJaga: 4, nTahan: 1, usdJaga: 4364 },
  { w: "5aLY85pyxiuX3fd4RgM3Yc1e3MAL6b7UgaZz6MS3JUfG", tier: "T", nJaga: 13, nTahan: 0, usdJaga: 56766 },
  { w: "7BNaxx6KdUYrjACNQZ9He26NBFoFxujQMAfNLnArLGH5", tier: "T", nJaga: 11, nTahan: 0, usdJaga: 54201 },
  { w: "4BQ6ATUt26GFdiYQfht23iwfKyYD9D7XbL5ATqNGk3xK", tier: "T", nJaga: 9, nTahan: 0, usdJaga: 26633 },
  { w: "2tgUbS9UMoQD6GkDZBiqKYCURnGrSb6ocYwRABrSJUvY", tier: "T", nJaga: 9, nTahan: 0, usdJaga: 5588 },
  { w: "8zkgFGVZrDLieViwqiXFCydSX6WL5hsxmUu55yBdsNsZ", tier: "T", nJaga: 7, nTahan: 0, usdJaga: 23169 },
  { w: "13VK7ZrRrx1uZ4Frm2TjacNsbipun21qqifE8wibPVys", tier: "T", nJaga: 7, nTahan: 0, usdJaga: 20875 },
  { w: "HUg1XNBfdJbFDLEaMBmc2VWf6SCrBkFe11E83ktXXz3f", tier: "T", nJaga: 6, nTahan: 0, usdJaga: 28705 },
  { w: "5YRgrP3mjGzrzirYYN5HAQH19cTYREYwGxW6XRJQUzij", tier: "T", nJaga: 5, nTahan: 0, usdJaga: 7453 },
  { w: "EYvwg12vXcUN7pF1fASQZZgQ9RbVUMLjKqqCfi961ptw", tier: "T", nJaga: 5, nTahan: 0, usdJaga: 2902 },
  { w: "Df7DsBZPhHKK6qxG7DQ1jNQ7J5HbJw1eZLhG4M1DWhLH", tier: "T", nJaga: 4, nTahan: 0, usdJaga: 127011 },
  { w: "Ar2Y6o1QmrRAskjii1cRfijeKugHH13ycxW5cd7rro1x", tier: "T", nJaga: 4, nTahan: 0, usdJaga: 9010 },
  { w: "6YRrTsawrWmurMRkAHFREgVz1XyEAbp9QE6SNDNAGzE1", tier: "T", nJaga: 4, nTahan: 0, usdJaga: 8426 },
];

/** Daftar aktif: kv `penjaga_dompet` menimpa/menambah daftar awal (tier "X" = buang). */
export function daftarDompetPenjaga(): DompetPenjaga[] {
  const m = new Map(DOMPET_PENJAGA_AWAL.map((d) => [d.w, d]));
  try {
    for (const d of kvGetJson<Array<{ w: string; tier: string }>>("penjaga_dompet", [])) {
      if (!d?.w) continue;
      if (d.tier === "X") m.delete(d.w);
      else if (["A", "B", "C", "T"].includes(d.tier)) m.set(d.w, { ...(m.get(d.w) ?? {}), w: d.w, tier: d.tier as TierPenjaga });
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
    const tier: Record<TierPenjaga, number> = { A: 0, B: 0, C: 0, T: 0 };
    for (const x of wallets) tier[x.tier]++;
    const nPenjaga = tier.A + tier.B + tier.C;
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
 *  • KERUMUNAN = ≥ 2 dompet penjaga BERBEDA (tier A/B/C) beli mint yang sama dalam 10 mnt (versi kita dari "ALARM KERUMUNAN" cryptoiz);
 *  • TIER_A = satu dompet tier A beli ≥ $200.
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
    const tierA = L.some((b) => b.tier === "A" && (b.usd ?? 0) >= ATURAN_ALARM.minUsdTierA);
    if (penjaga.size >= ATURAN_ALARM.minDompet) out.push({ mint, jenis: "KERUMUNAN", beli: L });
    else if (tierA) out.push({ mint, jenis: "TIER_A", beli: L });
  }
  return out;
}
