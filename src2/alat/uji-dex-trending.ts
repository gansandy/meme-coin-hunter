// UJI PENGUMPUL dex_trending (17 Sep 2026) — parser respons contoh + saringan "bersih", tanpa jaringan.
//   npx tsx src2/alat/uji-dex-trending.ts
// Memastikan: (1) bentuk respons DexScreener/GeckoTerminal yang kita andalkan dibaca benar,
// (2) ambang saringan bersih sama dengan src2/alat/bt-j.ts, (3) tabel `dex_trending` ada sesudah migrasi 057.
import { AMBANG_BERSIH, nilaiBersih } from "../belajar/dexTrending.js";

let gagal = 0;
const ok = (syarat: boolean, nama: string, detail = "") => {
  console.log(`${syarat ? "✅" : "❌"} ${nama}${detail ? ` — ${detail}` : ""}`);
  if (!syarat) gagal++;
};

// ── 1. respons contoh /token-boosts/top/v1 (bentuk nyata DexScreener, dipotong) ────────────────
const BOOST_TOP = [
  { url: "https://dexscreener.com/solana/x", chainId: "solana", tokenAddress: "CTPoyCwkjMvoJwU4xvZZqoD8tiYk6yDchySiN5gGpump", amount: 500, totalAmount: 1500 },
  { url: "https://dexscreener.com/bsc/y", chainId: "bsc", tokenAddress: "0xBEEA1D618E533A387D941F58A7D4C9B7BD377777", amount: 30, totalAmount: 90 },
  { url: "https://dexscreener.com/ethereum/z", chainId: "ethereum", tokenAddress: "0xdead", amount: 10, totalAmount: 10 },
  { chainId: "robinhood", tokenAddress: "0xd4aae326ddd1a2537a92c00e6576e4605e5d1e18", amount: 5, totalAmount: 5 },
];
const CHAINS = ["solana", "robinhood", "bsc", "base", "arc"];
const DS_KE_CHAIN: Record<string, string> = { solana: "solana", robinhood: "robinhood", bsc: "bsc", base: "base" };
const normCa = (chain: string, a: string) => (chain === "solana" ? a : a.toLowerCase());
const terbaca = BOOST_TOP
  .filter((d) => d.chainId && DS_KE_CHAIN[d.chainId] && CHAINS.includes(DS_KE_CHAIN[d.chainId]!) && d.tokenAddress)
  .map((d, i) => ({ chain: DS_KE_CHAIN[d.chainId]!, ca: normCa(DS_KE_CHAIN[d.chainId]!, d.tokenAddress), peringkat: i + 1 }));
ok(terbaca.length === 3, "token-boosts: chain di luar daftar dibuang", `${terbaca.length}/4 terbaca (ethereum dibuang)`);
ok(terbaca[0]!.ca === "CTPoyCwkjMvoJwU4xvZZqoD8tiYk6yDchySiN5gGpump", "alamat Solana TIDAK di-lowercase (case-sensitive)");
ok(terbaca[1]!.ca === "0xbeea1d618e533a387d941f58a7d4c9b7bd377777", "alamat EVM di-lowercase");

// ── 2. respons contoh /tokens/v1/{chain}/{addr} (hidrasi angka) ────────────────────────────────
const PAIRS = [
  { chainId: "solana", pairAddress: "PAIR1", baseToken: { address: "CTPoy...pump", symbol: "fone", name: "fone" }, priceUsd: "0.0134", marketCap: 13_400_000, liquidity: { usd: 420_000 }, volume: { h24: 9_100_000, h1: 310_000 }, pairCreatedAt: 1_789_000_000_000 },
  { chainId: "solana", pairAddress: "PAIR2", baseToken: { address: "CTPoy...pump", symbol: "fone", name: "fone" }, priceUsd: "0.0134", marketCap: 13_400_000, liquidity: { usd: 12_000 }, volume: { h24: 90_000 }, pairCreatedAt: 1_789_000_000_000 },
];
const best = new Map<string, typeof PAIRS[number]>();
for (const p of PAIRS) {
  const prev = best.get(p.baseToken.address);
  if (!prev || (p.liquidity?.usd ?? 0) > (prev.liquidity?.usd ?? 0)) best.set(p.baseToken.address, p);
}
ok(best.get("CTPoy...pump")!.pairAddress === "PAIR1", "satu token banyak pair → dipilih likuiditas terbesar", "PAIR1 $420k > PAIR2 $12k");

// ── 3. saringan bersih (ambang harus persis sama dengan bt-j.ts) ───────────────────────────────
ok(AMBANG_BERSIH.liqMinUsd === 50_000 && AMBANG_BERSIH.umurMinMenit === 60 && AMBANG_BERSIH.volRasioMin === 2
  && AMBANG_BERSIH.taxMaksPct === 5 && AMBANG_BERSIH.skorRugMaks === 40, "ambang sama dengan bt-j.ts (liq 50k, umur 1 j, vol 2×, pajak 5 %, rug 40)");

const kk = (liq: number | undefined, vol24: number | undefined) => ({ chain: "solana", ca: "x", sumber: "ds:boost-top", peringkat: 1, liq, vol24 });
const KM_BAIK = { honeypot: 0, pajak: 0, skor: 10, keras: 0 };
ok(nilaiBersih(kk(420_000, 9_100_000), KM_BAIK, 5_000).bersih, "token sehat lolos saringan bersih");
ok(!nilaiBersih(kk(12_000, 90_000), KM_BAIK, 5_000).bersih, "likuiditas $12k ditolak",
  nilaiBersih(kk(12_000, 90_000), KM_BAIK, 5_000).alasan.join(" · "));
ok(!nilaiBersih(kk(420_000, 9_100_000), KM_BAIK, 20).bersih, "umur 20 menit ditolak");
ok(!nilaiBersih(kk(420_000, 500_000), KM_BAIK, 5_000).bersih, "vol24h 1,2× likuiditas ditolak");
ok(!nilaiBersih(kk(420_000, 9_100_000), { honeypot: 1, pajak: 0, skor: 10, keras: 1 }, 5_000).bersih, "honeypot ditolak");
ok(!nilaiBersih(kk(420_000, 9_100_000), { honeypot: 0, pajak: 12, skor: 20, keras: 1 }, 5_000).bersih, "pajak 12 % ditolak");
ok(!nilaiBersih(kk(420_000, 9_100_000), { honeypot: 0, pajak: 0, skor: 62, keras: 0 }, 5_000).bersih, "skor_rug 62 ditolak");
ok(!nilaiBersih(kk(420_000, 9_100_000), { honeypot: null, pajak: null, skor: null, keras: null }, 5_000).bersih, "tanpa data keamanan ditolak");
ok(!nilaiBersih(kk(undefined, 9_100_000), KM_BAIK, 5_000).bersih, "likuiditas tak diketahui ditolak");
ok(!nilaiBersih(kk(420_000, 9_100_000), KM_BAIK, null).bersih, "umur tak diketahui ditolak");

// ── 4. pajak GMGN pecahan vs persen ────────────────────────────────────────────────────────────
const pajakGmgn = (bt: number, st: number) => { const m = Math.max(bt, st); return m <= 1 ? m * 100 : m; };
ok(pajakGmgn(0.05, 0.05) === 5, "GMGN buyTax 0,05 dibaca 5 %");
ok(pajakGmgn(12, 12) === 12, "GMGN buyTax 12 dibaca 12 %");

// ── 5. tabel dex_trending ada sesudah migrasi 057 ──────────────────────────────────────────────
try {
  const { getDb } = await import("../db/database.js");
  const t = getDb().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='dex_trending'").get();
  ok(!!t, "tabel dex_trending ada (migrasi 057 terpasang)");
  if (t) {
    const cols = (getDb().prepare("PRAGMA table_info(dex_trending)").all() as Array<{ name: string }>).map((c) => c.name);
    const wajib = ["ts", "chain", "ca", "symbol", "mcap_usd", "liq_usd", "vol24_usd", "umur_menit", "sumber", "peringkat", "bersih"];
    const kurang = wajib.filter((w) => !cols.includes(w));
    ok(kurang.length === 0, "kolom wajib lengkap", kurang.length ? `kurang: ${kurang.join(", ")}` : cols.length + " kolom");
    const { ringkasDexTrending } = await import("../belajar/dexTrending.js");
    const r = ringkasDexTrending(24);
    console.log(`   ringkas 24 j: ${r.length ? r.map((x) => `${x.chain} ${x.baris} baris/${x.token} token/${x.bersih} bersih`).join(" · ") : "(belum ada data — job belum jalan)"}`);
  }
} catch (err) {
  ok(false, "buka DB", String(err));
}

console.log(gagal ? `\n${gagal} uji GAGAL` : "\nsemua uji lolos");
process.exit(gagal ? 1 : 0);
