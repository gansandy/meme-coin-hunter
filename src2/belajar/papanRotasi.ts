// PAPAN BUKTI ROTASI MODAL — BSC vs Solana vs Base (4 Okt 2026).
// Permintaan peninjau Astra (astra/usulan/20261004-bsc-prioritas-setelah-fundamental.md): dugaan "uang sedang berputar ke BSC"
// masih HIPOTESIS. Papan ini mengumpulkan BUKTI BERTANGGAL, bukan sinyal beli dan bukan ranking profit. Tidak menyentuh live.
//
// Aturan yang dipegang (dari peninjau):
//   * setiap nilai menyimpan sumber + URL + definisi provider + waktu titik data (ts_sumber) + waktu pengambilan;
//   * data yang tidak ada = null / UNKNOWN, TIDAK PERNAH 0;
//   * inflows ≠ net inflows; volume DEX ≠ modal baru; perubahan TVL bisa efek harga aset (dibandingkan dengan harga native);
//   * cohort token BSC DIBEKUKAN pada run pertama → token yang mati/hilang tetap di sampel (tanpa survivorship bias).
//
// Sumber (gratis, tanpa kunci, berurutan, ≤ 1 permintaan per detik ke tiap host):
//   DefiLlama TVL chain   https://api.llama.fi/v2/historicalChainTvl/{Chain}            [{date (detik), tvl}] harian; titik terakhir = hari berjalan
//   DefiLlama stablecoin  https://stablecoins.llama.fi/stablecoincharts/{Chain}          [{date (string detik), totalCirculatingUSD:{peggedUSD,…}}]
//   DefiLlama DEX         https://api.llama.fi/overview/dexs/{chain}?…                   totalDataChart [[detik, usd]] harian; hari terakhir BELUM lengkap
//   DefiLlama harga coin  https://coins.llama.fi/percentage/{coins}?period=24h|7d       {coins:{id: persen}} — pembanding efek harga TVL
//   DexScreener token     https://api.dexscreener.com/tokens/v1/bsc/{ca,…}               ≤ 30 CA per panggilan, jeda ≥ 1,2 dtk
//   Bridge masuk/keluar: bridges.llama.fi membalas 402 "Upgrade to the paid API plan" (diperiksa 4 Okt 2026) → TIDAK TERSEDIA, tidak diambil.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { cocokKeluarga } from "./metaTema.js";

const HARI = 86_400_000;
const JAM = 3_600_000;

export type ChainPapan = "bsc" | "solana" | "base";
export interface InfoChain { kode: ChainPapan; label: string; llama: string; dex: string; native: string; nativeNama: string }
export const CHAIN_PAPAN: InfoChain[] = [
  { kode: "bsc", label: "BSC", llama: "BSC", dex: "bsc", native: "coingecko:binancecoin", nativeNama: "BNB" },
  { kode: "solana", label: "Solana", llama: "Solana", dex: "solana", native: "coingecko:solana", nativeNama: "SOL" },
  { kode: "base", label: "Base", llama: "Base", dex: "base", native: "coingecko:ethereum", nativeNama: "ETH" },
];

export const DEFINISI = {
  tvl: "DefiLlama historicalChainTvl: TVL protokol DeFi di chain (USD, tanpa liquid staking/double count bawaan provider); titik harian 00:00 UTC, titik terakhir = nilai hari berjalan. Perubahan bisa efek harga aset, bukan modal baru.",
  stablecoin: "DefiLlama stablecoincharts: totalCirculatingUSD.peggedUSD = suplai stablecoin ber-peg USD yang beredar di chain (USD). Bisa berbeda dari angka di halaman chain DefiLlama (cakupan/peg lain).",
  dex24: "DefiLlama overview/dexs: volume DEX hari UTC lengkap terakhir vs hari sebelumnya (hari berjalan dibuang). Volume ≠ modal baru.",
  dex7: "DefiLlama overview/dexs: jumlah volume DEX 7 hari UTC lengkap terakhir vs 7 hari sebelumnya. Volume ≠ modal baru.",
  pangsa: "Pangsa volume DEX chain ini dari total BSC+Solana+Base (persen). perubahan_pct = selisih POIN persen vs periode sebelumnya. Null bila salah satu chain tak ada data.",
  harga: "DefiLlama coins/percentage: perubahan harga koin native (persen) — pembanding apakah perubahan TVL hanya efek harga.",
  bridge: "Bridge masuk/keluar/net — tidak tersedia: bridges.llama.fi butuh paket API berbayar (402).",
} as const;

// ===================================================================== MATEMATIKA MURNI (diuji di alat/uji-papan-rotasi.ts)

export interface Titik { ts: number; nilai: number }
export interface Perubahan { nilai: number | null; banding: number | null; pct: number | null; ts: number | null; tsBanding: number | null; alasan: string | null }

const angka = (x: unknown): number | null => {
  const n = typeof x === "string" ? Number(x) : typeof x === "number" ? x : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Persen perubahan; null bila salah satu tidak ada atau pembanding ≤ 0 (tak bermakna). */
export function persen(kini: number | null | undefined, banding: number | null | undefined): number | null {
  if (kini == null || banding == null || !Number.isFinite(kini) || !Number.isFinite(banding) || banding <= 0) return null;
  return ((kini - banding) / banding) * 100;
}

/** Seri terurut naik, tanpa titik non-angka; ts ganda → titik terakhir menang. */
export function rapikanSeri(seri: Titik[]): Titik[] {
  const peta = new Map<number, number>();
  for (const t of seri) if (Number.isFinite(t.ts) && Number.isFinite(t.nilai)) peta.set(t.ts, t.nilai);
  return [...peta.entries()].sort((a, b) => a[0] - b[0]).map(([ts, nilai]) => ({ ts, nilai }));
}

/** Titik terakhir dengan ts ≤ t (seri terurut naik). */
export function titikPadaAtauSebelum(seri: Titik[], t: number): Titik | null {
  let hasil: Titik | null = null;
  for (const p of seri) { if (p.ts <= t) hasil = p; else break; }
  return hasil;
}

/**
 * Perubahan nilai TITIK (TVL, suplai stablecoin): titik terakhir vs titik pada/sebelum (terakhir − jendela).
 * Pembanding yang lebih tua dari toleransi dianggap tidak ada (seri bolong) → null, bukan 0.
 */
export function perubahanTitik(seriMentah: Titik[], jendelaMs: number, toleransiMs = 36 * JAM): Perubahan {
  const seri = rapikanSeri(seriMentah);
  const kini = seri[seri.length - 1];
  if (!kini) return { nilai: null, banding: null, pct: null, ts: null, tsBanding: null, alasan: "seri kosong" };
  const target = kini.ts - jendelaMs;
  const b = titikPadaAtauSebelum(seri, target);
  if (!b || target - b.ts > toleransiMs) return { nilai: kini.nilai, banding: null, pct: null, ts: kini.ts, tsBanding: null, alasan: "tidak ada titik pembanding" };
  return { nilai: kini.nilai, banding: b.nilai, pct: persen(kini.nilai, b.nilai), ts: kini.ts, tsBanding: b.ts, alasan: null };
}

/** Ember harian yang SUDAH lengkap (awal hari + 24 jam ≤ waktu ambil). Hari berjalan dibuang. */
export function hariLengkap(seri: Titik[], diambilPada: number): Titik[] {
  return rapikanSeri(seri).filter((t) => t.ts + HARI <= diambilPada);
}

/**
 * Jumlah N hari lengkap terakhir vs N hari sebelumnya (volume DEX). Kedua periode harus punya TEPAT N ember harian;
 * hari yang hilang → null + alasan (tidak diisi 0). ts = akhir periode kini, tsBanding = akhir periode pembanding.
 */
export function perubahanJumlah(seri: Titik[], hari: number, diambilPada: number): Perubahan {
  const lengkap = hariLengkap(seri, diambilPada);
  const akhir = lengkap[lengkap.length - 1];
  if (!akhir) return { nilai: null, banding: null, pct: null, ts: null, tsBanding: null, alasan: "tidak ada hari lengkap" };
  const batasKini = akhir.ts - hari * HARI, batasBanding = akhir.ts - 2 * hari * HARI;
  const kini = lengkap.filter((t) => t.ts > batasKini && t.ts <= akhir.ts);
  const banding = lengkap.filter((t) => t.ts > batasBanding && t.ts <= batasKini);
  const jml = (xs: Titik[]) => xs.reduce((s, t) => s + t.nilai, 0);
  const tsKini = akhir.ts + HARI, tsBanding = batasKini + HARI;
  if (kini.length !== hari) return { nilai: null, banding: null, pct: null, ts: tsKini, tsBanding: null, alasan: `periode kini hanya ${kini.length}/${hari} hari` };
  if (banding.length !== hari) return { nilai: jml(kini), banding: null, pct: null, ts: tsKini, tsBanding: null, alasan: `periode pembanding hanya ${banding.length}/${hari} hari` };
  return { nilai: jml(kini), banding: jml(banding), pct: persen(jml(kini), jml(banding)), ts: tsKini, tsBanding, alasan: null };
}

/** Pangsa (persen) tiap kunci dari total. Bila SATU saja null/negatif atau total ≤ 0 → semua null (penyebut tak lengkap). */
export function hitungPangsa(nilai: Record<string, number | null>): Record<string, number | null> {
  const kunci = Object.keys(nilai);
  const ada = kunci.every((k) => nilai[k] != null && Number.isFinite(nilai[k]!) && nilai[k]! >= 0);
  const total = ada ? kunci.reduce((s, k) => s + nilai[k]!, 0) : 0;
  const hasil: Record<string, number | null> = {};
  for (const k of kunci) hasil[k] = ada && total > 0 ? (nilai[k]! / total) * 100 : null;
  return hasil;
}

export function median(xs: Array<number | null | undefined>): number | null {
  const a = xs.filter((x): x is number => x != null && Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

// ===================================================================== PENGURAI RESPON PROVIDER (murni)

export function uraiTvl(json: unknown): Titik[] {
  if (!Array.isArray(json)) return [];
  return rapikanSeri(json.map((r: { date?: unknown; tvl?: unknown }) => ({ ts: (angka(r?.date) ?? NaN) * 1000, nilai: angka(r?.tvl) ?? NaN })));
}

export function uraiStablecoin(json: unknown): Titik[] {
  if (!Array.isArray(json)) return [];
  return rapikanSeri(json.map((r: { date?: unknown; totalCirculatingUSD?: { peggedUSD?: unknown } }) => ({ ts: (angka(r?.date) ?? NaN) * 1000, nilai: angka(r?.totalCirculatingUSD?.peggedUSD) ?? NaN })));
}

export function uraiDex(json: unknown): Titik[] {
  const chart = (json as { totalDataChart?: unknown })?.totalDataChart;
  if (!Array.isArray(chart)) return [];
  return rapikanSeri(chart.map((r: unknown) => Array.isArray(r) ? { ts: (angka(r[0]) ?? NaN) * 1000, nilai: angka(r[1]) ?? NaN } : { ts: NaN, nilai: NaN }));
}

export interface PairDex { ca: string; symbol: string | null; nama: string | null; pair: string | null; dex: string | null; pairDibuat: number | null; likuiditas: number | null; vol24h: number | null; harga: number | null; ubah24h: number | null }

/** Respon tokens/v1 (array pair) → pair berlikuiditas terbesar per CA base (huruf kecil). Field yang tak ada = null. */
export function uraiDexScreener(json: unknown): Map<string, PairDex> {
  const hasil = new Map<string, PairDex>();
  if (!Array.isArray(json)) return hasil;
  for (const p of json as Array<Record<string, any>>) {
    const ca = String(p?.baseToken?.address ?? "").toLowerCase();
    if (!ca) continue;
    const kandidat: PairDex = {
      ca, symbol: p?.baseToken?.symbol ?? null, nama: p?.baseToken?.name ?? null,
      pair: p?.pairAddress ?? null, dex: p?.dexId ?? null, pairDibuat: angka(p?.pairCreatedAt),
      likuiditas: angka(p?.liquidity?.usd), vol24h: angka(p?.volume?.h24), harga: angka(p?.priceUsd), ubah24h: angka(p?.priceChange?.h24),
    };
    const lama = hasil.get(ca);
    if (!lama || (kandidat.likuiditas ?? -1) > (lama.likuiditas ?? -1)) hasil.set(ca, kandidat);
  }
  return hasil;
}

// ===================================================================== COHORT BEKU

const CHAIN_ALIAS: Record<string, string[]> = { bsc: ["bsc", "bnb"], solana: ["solana", "sol"], base: ["base"] };
const CA_EVM = /^0x[0-9a-f]{40}$/;

export interface HasilBeku { baru: boolean; n: number; kandidat: number; dibekukanPada: number | null }

/**
 * Bekukan cohort chain SEKALI: token yang dipantau bot dalam `hari` terakhir (kol_alert beli, buku_call non-wallet, tokens).
 * Sudah ada baris untuk chain → tidak menambah apa pun (sampel tetap, termasuk token yang kemudian mati).
 * Kandidat 0 → TIDAK dibekukan (coba lagi run berikutnya) supaya cohort kosong tidak terkunci selamanya.
 * Urutan bila dipotong `maks`: bukti atensi terbanyak (alert/call) dulu, lalu first_seen tertua. Kriteria disimpan di kv.
 */
export function bekukanKohort(db: Database.Database, chain: ChainPapan, now: number, hari: number, maks: number): HasilBeku {
  const ada = db.prepare("SELECT COUNT(*) n, MIN(dibekukan_pada) p FROM papan_rotasi_kohort WHERE chain = ?").get(chain) as { n: number; p: number | null };
  if (ada.n > 0) return { baru: false, n: ada.n, kandidat: ada.n, dibekukanPada: ada.p };
  const sejak = now - hari * HARI;
  const alias = CHAIN_ALIAS[chain] ?? [chain];
  const tanda = alias.map(() => "?").join(",");
  const norm = (ca: string) => (chain === "solana" ? ca.trim() : ca.trim().toLowerCase());
  type Cal = { symbol: string | null; first: number; alasan: Map<string, Set<string>> };
  const peta = new Map<string, Cal>();
  const tambah = (caMentah: unknown, symbol: unknown, pada: unknown, sumber: string, siapa: unknown) => {
    const ca = norm(String(caMentah ?? ""));
    if (!ca || (chain !== "solana" && !CA_EVM.test(ca))) return;
    const t = angka(pada) ?? now;
    const c = peta.get(ca) ?? { symbol: null, first: t, alasan: new Map() };
    if (!c.symbol && symbol) c.symbol = String(symbol).slice(0, 40);
    c.first = Math.min(c.first, t);
    const s = c.alasan.get(sumber) ?? new Set<string>();
    if (siapa) for (const x of String(siapa).split(",")) if (x) s.add(x);
    c.alasan.set(sumber, s);
    peta.set(ca, c);
  };
  const aman = <T>(fn: () => T[]): T[] => { try { return fn(); } catch (err) { logger.debug({ err: String(err) }, "papan-rotasi: sumber cohort gagal dibaca"); return []; } };
  for (const r of aman(() => db.prepare(`SELECT ca, MAX(symbol) symbol, MIN(pada) pada, GROUP_CONCAT(DISTINCT handle) siapa FROM kol_alert
      WHERE pada >= ? AND arah = 'beli' AND ca IS NOT NULL AND lower(chain) IN (${tanda}) GROUP BY ca`).all(sejak, ...alias) as Array<Record<string, unknown>>))
    tambah(r.ca, r.symbol, r.pada, "kol_alert", r.siapa);
  // buku_call jenis 'wallet' (degentape, ratusan ribu baris) sengaja tidak dipakai: itu transaksi wallet, bukan call/atensi.
  for (const r of aman(() => db.prepare(`SELECT ca, MIN(pada) pada, GROUP_CONCAT(DISTINCT caller) siapa FROM buku_call
      WHERE jenis_caller IN ('manusia','kol_teks','bot') AND pada >= ? AND lower(chain) IN (${tanda}) GROUP BY ca`).all(sejak, ...alias) as Array<Record<string, unknown>>))
    tambah(r.ca, null, r.pada, "buku_call", r.siapa);
  for (const r of aman(() => db.prepare(`SELECT address ca, symbol, first_seen_at pada FROM tokens WHERE chain IN (${tanda}) AND first_seen_at >= ?`).all(...alias, sejak) as Array<Record<string, unknown>>))
    tambah(r.ca, r.symbol, r.pada, "tokens", null);
  if (peta.size === 0) return { baru: false, n: 0, kandidat: 0, dibekukanPada: null };

  const atensi = (c: Cal) => (c.alasan.get("kol_alert")?.size ?? 0) + (c.alasan.get("buku_call")?.size ?? 0) + (c.alasan.has("kol_alert") || c.alasan.has("buku_call") ? 1 : 0);
  const urut = [...peta.entries()].sort((a, b) => atensi(b[1]) - atensi(a[1]) || a[1].first - b[1].first || (a[0] < b[0] ? -1 : 1));
  const pilih = urut.slice(0, Math.max(1, maks));
  const ins = db.prepare("INSERT OR IGNORE INTO papan_rotasi_kohort (chain, ca, symbol, first_seen, reason, dibekukan_pada) VALUES (?,?,?,?,?,?)");
  db.transaction(() => {
    for (const [ca, c] of pilih) {
      const alasan = [...c.alasan.entries()].map(([s, siapa]) => siapa.size ? `${s}(${siapa.size}: ${[...siapa].slice(0, 4).join(",")})` : s).join("; ").slice(0, 300);
      ins.run(chain, ca, c.symbol, c.first, alasan, now);
    }
    db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(`papan_rotasi_kohort_meta_${chain}`, JSON.stringify({
      dibekukanPada: now, jendelaHari: hari, sejak, kandidat: peta.size, diambil: pilih.length, maks,
      kriteria: "kol_alert arah=beli ∪ buku_call jenis∈{manusia,kol_teks,bot} ∪ tokens.first_seen_at; urut atensi lalu first_seen",
    }));
  })();
  return { baru: true, n: pilih.length, kandidat: peta.size, dibekukanPada: now };
}

// ===================================================================== PENGAMBILAN

export type AmbilJson = (url: string) => Promise<unknown>;
const ambilBawaan: AmbilJson = (url) => getJson(url, { timeoutMs: 30_000, retries: 1, headers: { "user-agent": "Mozilla/5.0 memecoinhunter-papan-rotasi" } });
const tidur = (ms: number, signal?: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true }); });

export interface BarisPapan {
  chain: string; metrik: string; jendela: string;
  nilai: number | null; banding: number | null; pct: number | null; ts: number | null; tsBanding: number | null;
  diambilPada: number | null; sumber: string; url: string | null; definisi: string; status: "ok" | "tidak_tersedia" | "gagal"; alasan: string | null;
}

const dariPerubahan = (chain: string, metrik: string, jendela: string, p: Perubahan, diambilPada: number, url: string, definisi: string): BarisPapan => ({
  chain, metrik, jendela, nilai: p.nilai, banding: p.banding, pct: p.pct, ts: p.ts, tsBanding: p.tsBanding, diambilPada,
  sumber: "DefiLlama", url, definisi, status: p.nilai == null ? "gagal" : "ok", alasan: p.alasan,
});
const barisGagal = (chain: string, metrik: string, jendela: string, url: string, definisi: string, alasan: string, status: BarisPapan["status"] = "gagal"): BarisPapan => ({
  chain, metrik, jendela, nilai: null, banding: null, pct: null, ts: null, tsBanding: null, diambilPada: Date.now(), sumber: "DefiLlama", url, definisi, status, alasan,
});

/** Ambil metrik chain (berurutan, jeda antar-permintaan). Gagal satu metrik → baris status 'gagal' + alasan, metrik lain jalan terus. */
export async function ambilMetrikChain(ambil: AmbilJson = ambilBawaan, jedaMs = 1_200, signal?: AbortSignal): Promise<BarisPapan[]> {
  const baris: BarisPapan[] = [];
  const dex7: Record<string, Perubahan> = {}, dex24: Record<string, Perubahan> = {};
  for (const c of CHAIN_PAPAN) {
    if (signal?.aborted) break;
    const uTvl = `https://api.llama.fi/v2/historicalChainTvl/${c.llama}`;
    try {
      const seri = uraiTvl(await ambil(uTvl)); const t = Date.now();
      if (!seri.length) throw new Error("respon tanpa titik TVL");
      baris.push(dariPerubahan(c.kode, "tvl", "24j", perubahanTitik(seri, HARI), t, uTvl, DEFINISI.tvl));
      baris.push(dariPerubahan(c.kode, "tvl", "7h", perubahanTitik(seri, 7 * HARI), t, uTvl, DEFINISI.tvl));
    } catch (err) { for (const j of ["24j", "7h"]) baris.push(barisGagal(c.kode, "tvl", j, uTvl, DEFINISI.tvl, String(err).slice(0, 200))); }
    await tidur(jedaMs, signal);
    const uSt = `https://stablecoins.llama.fi/stablecoincharts/${c.llama}`;
    try {
      const seri = uraiStablecoin(await ambil(uSt)); const t = Date.now();
      if (!seri.length) throw new Error("respon tanpa titik stablecoin");
      baris.push(dariPerubahan(c.kode, "stablecoin", "24j", perubahanTitik(seri, HARI), t, uSt, DEFINISI.stablecoin));
      baris.push(dariPerubahan(c.kode, "stablecoin", "7h", perubahanTitik(seri, 7 * HARI), t, uSt, DEFINISI.stablecoin));
    } catch (err) { for (const j of ["24j", "7h"]) baris.push(barisGagal(c.kode, "stablecoin", j, uSt, DEFINISI.stablecoin, String(err).slice(0, 200))); }
    await tidur(jedaMs, signal);
    const uDex = `https://api.llama.fi/overview/dexs/${c.dex}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true`;
    try {
      const seri = uraiDex(await ambil(uDex)); const t = Date.now();
      if (!seri.length) throw new Error("respon tanpa totalDataChart");
      dex24[c.kode] = perubahanJumlah(seri, 1, t); dex7[c.kode] = perubahanJumlah(seri, 7, t);
      baris.push(dariPerubahan(c.kode, "dex_volume", "24j", dex24[c.kode]!, t, uDex, DEFINISI.dex24));
      baris.push(dariPerubahan(c.kode, "dex_volume", "7h", dex7[c.kode]!, t, uDex, DEFINISI.dex7));
    } catch (err) {
      dex24[c.kode] = dex7[c.kode] = { nilai: null, banding: null, pct: null, ts: null, tsBanding: null, alasan: "gagal" };
      for (const j of ["24j", "7h"]) baris.push(barisGagal(c.kode, "dex_volume", j, uDex, DEFINISI.dex7, String(err).slice(0, 200)));
    }
    await tidur(jedaMs, signal);
    baris.push(barisGagal(c.kode, "bridge_net", "24j", "https://bridges.llama.fi/bridgevolume/{chain}", DEFINISI.bridge, "tidak tersedia (butuh API berbayar)", "tidak_tersedia"));
  }
  // pangsa volume DEX di antara 3 chain (periode kini & pembanding), perubahan dalam POIN persen
  for (const [jendela, peta] of [["24j", dex24], ["7h", dex7]] as const) {
    const kini = hitungPangsa(Object.fromEntries(CHAIN_PAPAN.map((c) => [c.kode, peta[c.kode]?.nilai ?? null])));
    const lalu = hitungPangsa(Object.fromEntries(CHAIN_PAPAN.map((c) => [c.kode, peta[c.kode]?.banding ?? null])));
    for (const c of CHAIN_PAPAN) {
      const n = kini[c.kode] ?? null, b = lalu[c.kode] ?? null;
      baris.push({
        chain: c.kode, metrik: "dex_pangsa", jendela, nilai: n, banding: b, pct: n != null && b != null ? n - b : null,
        ts: peta[c.kode]?.ts ?? null, tsBanding: peta[c.kode]?.tsBanding ?? null, diambilPada: Date.now(), sumber: "DefiLlama (dihitung)", url: null,
        definisi: DEFINISI.pangsa, status: n == null ? "gagal" : "ok", alasan: n == null ? "salah satu chain tanpa volume" : null,
      });
    }
  }
  // harga native (pembanding efek harga TVL)
  for (const [jendela, periode] of [["24j", "24h"], ["7h", "7d"]] as const) {
    if (signal?.aborted) break;
    const u = `https://coins.llama.fi/percentage/${CHAIN_PAPAN.map((c) => c.native).join(",")}?period=${periode}`;
    try {
      const j = (await ambil(u)) as { coins?: Record<string, unknown> }; const t = Date.now();
      for (const c of CHAIN_PAPAN) {
        const pct = angka(j?.coins?.[c.native]);
        baris.push({ chain: c.kode, metrik: "harga_native", jendela, nilai: null, banding: null, pct, ts: t, tsBanding: t - (periode === "24h" ? HARI : 7 * HARI), diambilPada: t, sumber: "DefiLlama coins", url: u, definisi: `${DEFINISI.harga} Koin: ${c.nativeNama}.`, status: pct == null ? "gagal" : "ok", alasan: pct == null ? "koin tidak ada di respon" : null });
      }
    } catch (err) { for (const c of CHAIN_PAPAN) baris.push(barisGagal(c.kode, "harga_native", jendela, u, DEFINISI.harga, String(err).slice(0, 200))); }
    await tidur(jedaMs, signal);
  }
  return baris;
}

export interface BarisKohort { chain: string; ca: string; symbol: string | null; reason: string | null; ditemukan: 0 | 1 | null; p: PairDex | null; umurJam: number | null; tema: string | null; diambilPada: number }

/** Amati seluruh cohort beku via DexScreener, 30 CA per panggilan, jeda ≥ jedaMs. Gagal panggilan → ditemukan null (BUKAN mati). */
export async function amatiKohort(db: Database.Database, chain: ChainPapan, ambil: AmbilJson = ambilBawaan, jedaMs = 1_200, signal?: AbortSignal): Promise<BarisKohort[]> {
  const kohort = db.prepare("SELECT ca, symbol, reason FROM papan_rotasi_kohort WHERE chain = ? ORDER BY ca").all(chain) as Array<{ ca: string; symbol: string | null; reason: string | null }>;
  const hasil: BarisKohort[] = [];
  for (let i = 0; i < kohort.length; i += 30) {
    const potong = kohort.slice(i, i + 30);
    let peta: Map<string, PairDex> | null = null;
    if (!signal?.aborted) {
      if (i > 0) await tidur(Math.max(1_200, jedaMs), signal);
      try { peta = uraiDexScreener(await ambil(`https://api.dexscreener.com/tokens/v1/${chain}/${potong.map((k) => k.ca).join(",")}`)); }
      catch (err) { logger.debug({ err: String(err) }, "papan-rotasi: DexScreener gagal"); }
    }
    const t = Date.now();
    for (const k of potong) {
      const p = peta?.get(k.ca.toLowerCase()) ?? null;
      hasil.push({
        chain, ca: k.ca, symbol: k.symbol ?? p?.symbol ?? null, reason: k.reason, ditemukan: peta == null ? null : p ? 1 : 0, p,
        umurJam: p?.pairDibuat != null ? (t - p.pairDibuat) / JAM : null,
        tema: cocokKeluarga(p?.symbol ?? k.symbol, p?.nama ?? null), diambilPada: t,
      });
    }
  }
  return hasil;
}

// ===================================================================== LAPORAN

const fmtAngka = (x: number, d: number) => x.toFixed(d).replace(".", ",");
export function fmtUsd(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "UNKNOWN";
  const a = Math.abs(x);
  if (a >= 1e9) return `$${fmtAngka(x / 1e9, 2)} mlr`;
  if (a >= 1e6) return `$${fmtAngka(x / 1e6, 1)} jt`;
  if (a >= 1e3) return `$${fmtAngka(x / 1e3, 1)} rb`;
  return `$${fmtAngka(x, 0)}`;
}
export function fmtPct(x: number | null | undefined, satuan = "%"): string {
  if (x == null || !Number.isFinite(x)) return "UNKNOWN";
  const tanda = Math.abs(x) < 0.05 ? "±" : x > 0 ? "+" : "−";
  return `${tanda}${fmtAngka(Math.abs(x), 1)}${satuan === "%" ? " %" : " " + satuan}`;
}
const fmtTs = (ms: number | null | undefined) => ms == null ? "?" : new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const fmtTgl = (ms: number | null | undefined) => ms == null ? "?" : new Date(ms).toISOString().slice(5, 16).replace("T", " ");

export interface Penilaian { mendukung: string[]; menyangkal: string[]; netral: string[]; celah: string[] }

/** Bukti untuk/terhadap hipotesis "modal berputar ke BSC". Null → masuk celah data, tidak dinilai. */
export function nilaiHipotesisBsc(baris: BarisPapan[], kohort: BarisKohort[]): Penilaian {
  const cari = (chain: string, metrik: string, jendela: string) => baris.find((b) => b.chain === chain && b.metrik === metrik && b.jendela === jendela);
  const out: Penilaian = { mendukung: [], menyangkal: [], netral: [], celah: [] };
  const st = cari("bsc", "stablecoin", "7h")?.pct ?? null;
  if (st == null) out.celah.push("perubahan suplai stablecoin BSC 7h");
  else if (st > 1) out.mendukung.push(`suplai stablecoin BSC 7h ${fmtPct(st)} (modal stabil bertambah)`);
  else if (st <= 0) out.menyangkal.push(`suplai stablecoin BSC 7h ${fmtPct(st)} — tidak ada bukti modal stabil baru`);
  else out.netral.push(`suplai stablecoin BSC 7h ${fmtPct(st)} — hampir datar`);
  const stLain = ["solana", "base"].map((c) => cari(c, "stablecoin", "7h")?.pct ?? null);
  if (st != null && stLain.every((x) => x != null)) {
    if (stLain.every((x) => st > x! + 0.5)) out.mendukung.push(`stablecoin BSC tumbuh lebih cepat dari Solana (${fmtPct(stLain[0])}) dan Base (${fmtPct(stLain[1])})`);
    else if (stLain.some((x) => x! > st + 0.5)) out.menyangkal.push(`stablecoin BSC tumbuh lebih lambat dari chain lain (Solana ${fmtPct(stLain[0])}, Base ${fmtPct(stLain[1])})`);
  }
  const pg = cari("bsc", "dex_pangsa", "7h");
  if (pg?.pct == null) out.celah.push("perubahan pangsa volume DEX 7h");
  else if (pg.pct > 0.5) out.mendukung.push(`pangsa volume DEX BSC (di antara 3 chain) 7h naik ${fmtPct(pg.pct, "poin")} ke ${fmtAngka(pg.nilai!, 1)} % (aktivitas, bukan modal baru)`);
  else if (pg.pct < -0.5) out.menyangkal.push(`pangsa volume DEX BSC (di antara 3 chain) 7h turun ${fmtPct(pg.pct, "poin")} ke ${fmtAngka(pg.nilai!, 1)} %`);
  else out.netral.push(`pangsa volume DEX BSC (di antara 3 chain) 7h stabil (${fmtPct(pg.pct, "poin")})`);
  const tvl = cari("bsc", "tvl", "7h")?.pct ?? null, bnb = cari("bsc", "harga_native", "7h")?.pct ?? null;
  if (tvl == null || bnb == null) out.celah.push("TVL BSC 7h vs harga BNB 7h (efek harga tak bisa dipisah)");
  else if (tvl > bnb + 2) out.mendukung.push(`TVL BSC 7h ${fmtPct(tvl)} melebihi harga BNB ${fmtPct(bnb)} (sebagian bukan efek harga — komposisi aset belum diurai)`);
  else if (tvl < 0 && tvl < bnb - 2) out.menyangkal.push(`TVL BSC 7h ${fmtPct(tvl)} turun lebih dalam dari harga BNB ${fmtPct(bnb)}`);
  else out.netral.push(`TVL BSC 7h ${fmtPct(tvl)} vs harga BNB ${fmtPct(bnb)}: selisih ≤ 2 poin — perubahan TVL tidak bisa dibedakan dari efek harga`);
  const ada = kohort.filter((k) => k.ditemukan === 1 && k.p?.ubah24h != null);
  if (kohort.length === 0) out.celah.push("cohort token BSC belum ada (belum dibekukan)");
  else if (ada.length < 5) out.celah.push(`cohort: hanya ${ada.length} token dengan perubahan harga 24j`);
  else {
    const naik = ada.filter((k) => k.p!.ubah24h! > 0).length / ada.length;
    const teks = `keluasan cohort BSC: ${Math.round(naik * 100)} % token (${ada.length} ber-pair) naik 24j`;
    if (naik >= 0.6) out.mendukung.push(teks + " (kenaikan meluas)"); else if (naik <= 0.4) out.menyangkal.push(teks + " (kenaikan sempit)"); else out.netral.push(teks);
  }
  return out;
}

export interface Shortlist { ca: string; chain: string; symbol: string | null; alasan: string; bukti: string[]; bantahan: string[]; belumAda: string[] }

/** Shortlist RISET (bukan sinyal beli): token cohort dengan pasar yang masih hidup, urut volume 24j. */
export function susunShortlist(kohort: BarisKohort[], minLikuiditas: number, minVol: number, maks: number): Shortlist[] {
  return kohort
    .filter((k) => k.ditemukan === 1 && (k.p?.likuiditas ?? 0) >= minLikuiditas && (k.p?.vol24h ?? 0) >= minVol)
    .sort((a, b) => (b.p!.vol24h ?? 0) - (a.p!.vol24h ?? 0))
    .slice(0, maks)
    .map((k) => {
      const p = k.p!, bukti: string[] = [], bantahan: string[] = [];
      bukti.push(`likuiditas ${fmtUsd(p.likuiditas)}, volume 24j ${fmtUsd(p.vol24h)} (DexScreener ${fmtTgl(k.diambilPada)} UTC)`);
      if (p.ubah24h != null) (p.ubah24h > 0 ? bukti : bantahan).push(`harga 24j ${fmtPct(p.ubah24h)}`);
      const rasio = p.likuiditas && p.vol24h ? p.vol24h / p.likuiditas : null;
      if (rasio != null && rasio > 20) bantahan.push(`volume/likuiditas ${fmtAngka(rasio, 0)}× — bisa wash/rotasi bot, bukan beli organik`);
      if (k.umurJam != null && k.umurJam < 24) bantahan.push(`pool baru ${fmtAngka(k.umurJam, 0)} jam`);
      if (k.tema) bukti.push(`tema nama: ${k.tema}`);
      return {
        ca: k.ca, chain: k.chain, symbol: k.symbol, alasan: `masuk cohort: ${k.reason ?? "?"}`, bukti, bantahan,
        belumAda: ["pajak/batas jual (UNKNOWN)", "holder & wallet unik (UNKNOWN)", "retensi wallet (UNKNOWN)", "slippage nyata (UNKNOWN)", ...(k.umurJam == null ? ["umur pool"] : [])],
      };
    });
}

export function susunLaporan(runPada: number, baris: BarisPapan[], kohort: BarisKohort[], meta: { kohortBaru: boolean; kohortN: number; dibekukanPada: number | null }, sl: Shortlist[], kohortLalu: Map<string, number | null> | null): string {
  const L: string[] = [];
  const cari = (chain: string, metrik: string, jendela: string) => baris.find((b) => b.chain === chain && b.metrik === metrik && b.jendela === jendela);
  L.push("🧭 PAPAN BUKTI ROTASI MODAL — BSC vs Solana vs Base");
  L.push(`Data riset, BUKAN sinyal beli. Run ${fmtTs(runPada)}. Sumber: DefiLlama (gratis) + DexScreener.`);
  L.push("");
  for (const c of CHAIN_PAPAN) {
    L.push(`▪️ ${c.label}`);
    const tv24 = cari(c.kode, "tvl", "24j"), tv7 = cari(c.kode, "tvl", "7h");
    L.push(`  TVL ${fmtUsd(tv24?.nilai)} (titik ${fmtTgl(tv24?.ts)}) · 24j ${fmtPct(tv24?.pct)} · 7h ${fmtPct(tv7?.pct)} — perubahan nilai USD, belum disesuaikan harga, bukan inflow`);
    const s24 = cari(c.kode, "stablecoin", "24j"), s7 = cari(c.kode, "stablecoin", "7h");
    L.push(`  Stok stablecoin USD ${fmtUsd(s24?.nilai)} (titik ${fmtTgl(s24?.ts)}) · 24j ${fmtPct(s24?.pct)} · 7h ${fmtPct(s7?.pct)}`);
    const d24 = cari(c.kode, "dex_volume", "24j"), d7 = cari(c.kode, "dex_volume", "7h");
    L.push(`  Vol DEX hari UTC lengkap ${fmtUsd(d24?.nilai)} vs ${fmtUsd(d24?.banding)} (${fmtPct(d24?.pct)}) · 7h ${fmtUsd(d7?.nilai)} vs ${fmtUsd(d7?.banding)} (${fmtPct(d7?.pct)}), s.d. ${fmtTgl(d7?.ts)}`);
    const p7 = cari(c.kode, "dex_pangsa", "7h");
    L.push(`  Pangsa vol DEX 7h di antara 3 chain (bukan pangsa global) ${p7?.nilai == null ? "UNKNOWN" : fmtAngka(p7.nilai, 1) + " %"} (${fmtPct(p7?.pct, "poin")})`);
    L.push(`  Harga ${c.nativeNama} 24j ${fmtPct(cari(c.kode, "harga_native", "24j")?.pct)} · 7h ${fmtPct(cari(c.kode, "harga_native", "7h")?.pct)} (pembanding efek harga TVL)`);
    L.push("  Bridge masuk/keluar/net: UNKNOWN — tidak tersedia (butuh API berbayar)");
  }
  const n = nilaiHipotesisBsc(baris, kohort);
  L.push("");
  L.push("✅ Mendukung \"modal berputar ke BSC\":");
  for (const x of n.mendukung.length ? n.mendukung : ["(tidak ada)"]) L.push(`  • ${x}`);
  L.push("❌ Menyangkal / belum mendukung:");
  for (const x of n.menyangkal.length ? n.menyangkal : ["(tidak ada)"]) L.push(`  • ${x}`);
  if (n.netral.length) { L.push("➖ Netral:"); for (const x of n.netral) L.push(`  • ${x}`); }
  L.push("Catatan: volume ≠ modal baru, inflows ≠ net inflows, TVL bisa naik karena harga.");
  L.push("");
  L.push("🕳 Celah data:");
  const gagal = baris.filter((b) => b.status === "gagal").map((b) => `${b.chain}/${b.metrik}/${b.jendela}: ${b.alasan ?? "gagal"}`);
  for (const x of [
    "bridge masuk/keluar/net semua chain — bridges.llama.fi butuh paket berbayar",
    "label \"inflows\" halaman DefiLlama tidak ada di API gratis (dan bukan net inflows)",
    "TVL tidak diurai per aset → efek harga hanya dibandingkan kasar dengan koin native",
    "angka stablecoin = peggedUSD API; bisa beda dari halaman web (cakupan berbeda)",
    "cohort: pajak token, batas jual, holder/wallet unik, retensi, slippage belum diukur (UNKNOWN)",
    ...n.celah, ...gagal.slice(0, 6),
  ]) L.push(`  • ${x}`);
  L.push("");
  const ditemukan = kohort.filter((k) => k.ditemukan === 1), hilang = kohort.filter((k) => k.ditemukan === 0), gagalK = kohort.filter((k) => k.ditemukan == null);
  L.push(`🧊 Cohort BSC beku (${meta.kohortN} token, dibekukan ${fmtTs(meta.dibekukanPada)}${meta.kohortBaru ? " — BARU dibekukan run ini" : ""})`);
  if (!kohort.length) L.push("  belum ada token BSC yang dipantau 7 hari terakhir → cohort belum dibekukan");
  else {
    L.push(`  ber-pair ${ditemukan.length} · tanpa pair (mati/hilang) ${hilang.length} · gagal ambil ${gagalK.length}`);
    L.push(`  median likuiditas ${fmtUsd(median(ditemukan.map((k) => k.p?.likuiditas)))} · median vol 24j ${fmtUsd(median(ditemukan.map((k) => k.p?.vol24h)))} · total vol 24j ${fmtUsd(ditemukan.length ? ditemukan.reduce((s, k) => s + (k.p?.vol24h ?? 0), 0) : null)}`);
    if (kohortLalu) {
      const sama = ditemukan.filter((k) => kohortLalu.get(k.ca) != null);
      const kini = sama.reduce((s, k) => s + (k.p?.vol24h ?? 0), 0), lalu = sama.reduce((s, k) => s + (kohortLalu.get(k.ca) ?? 0), 0);
      L.push(`  vol 24j token yang sama vs run lalu: ${fmtUsd(sama.length ? kini : null)} vs ${fmtUsd(sama.length ? lalu : null)} (${fmtPct(persen(sama.length ? kini : null, sama.length ? lalu : null))}, ${sama.length} token)`);
    }
    const tema = new Map<string, number>();
    for (const k of kohort) tema.set(k.tema ?? "lain/tak terklasifikasi", (tema.get(k.tema ?? "lain/tak terklasifikasi") ?? 0) + 1);
    L.push(`  tema nama (metaTema, kasar — bukan fungsi produk): ${[...tema.entries()].sort((a, b) => b[1] - a[1]).map(([t, x]) => `${t} ${x}`).join(", ")}`);
  }
  L.push("");
  L.push("🔎 Shortlist RISET — bukan sinyal beli, bukan ranking profit:");
  if (!sl.length) L.push("  (kosong — tidak ada token cohort yang lolos batas likuiditas/volume minimum)");
  sl.forEach((s, i) => {
    L.push(`${i + 1}. ${s.symbol ?? "?"} · ${s.chain} · ${s.ca}`);
    L.push(`   alasan: ${s.alasan}`);
    L.push(`   bukti: ${s.bukti.join("; ")}`);
    if (s.bantahan.length) L.push(`   bantahan: ${s.bantahan.join("; ")}`);
    L.push(`   belum ada: ${s.belumAda.join(", ")}`);
  });
  return L.join("\n");
}

// ===================================================================== SIMPAN & TICK

export function simpanRun(db: Database.Database, runPada: number, baris: BarisPapan[], kohort: BarisKohort[], teks: string): void {
  const insB = db.prepare(`INSERT INTO papan_rotasi_snapshot (run_pada, chain, metrik, jendela, nilai, banding, perubahan_pct, ts_sumber, ts_banding, diambil_pada, sumber, url, definisi, status, alasan)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insK = db.prepare(`INSERT INTO papan_rotasi_kohort_snap (run_pada, chain, ca, ditemukan, pair, dex, pair_dibuat, umur_pool_jam, likuiditas_usd, vol24h_usd, harga_usd, perubahan_24j_pct, tema, diambil_pada, sumber)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => {
    for (const b of baris) insB.run(runPada, b.chain, b.metrik, b.jendela, b.nilai, b.banding, b.pct, b.ts, b.tsBanding, b.diambilPada, b.sumber, b.url, b.definisi, b.status, b.alasan);
    for (const k of kohort) insK.run(runPada, k.chain, k.ca, k.ditemukan, k.p?.pair ?? null, k.p?.dex ?? null, k.p?.pairDibuat ?? null, k.umurJam, k.p?.likuiditas ?? null, k.p?.vol24h ?? null, k.p?.harga ?? null, k.p?.ubah24h ?? null, k.tema, k.diambilPada, "DexScreener tokens/v1");
    db.prepare("INSERT OR REPLACE INTO papan_rotasi_laporan (run_pada, teks) VALUES (?, ?)").run(runPada, teks);
  })();
}

/** Volume 24j per CA pada run sebelumnya (pembanding cohort yang sama). */
function kohortRunLalu(db: Database.Database, chain: string, runPada: number): Map<string, number | null> | null {
  const r = db.prepare("SELECT MAX(run_pada) r FROM papan_rotasi_kohort_snap WHERE chain = ? AND run_pada < ?").get(chain, runPada) as { r: number | null };
  if (r.r == null) return null;
  const rows = db.prepare("SELECT ca, vol24h_usd v FROM papan_rotasi_kohort_snap WHERE chain = ? AND run_pada = ? AND ditemukan = 1").all(chain, r.r) as Array<{ ca: string; v: number | null }>;
  return new Map(rows.map((x) => [x.ca, x.v]));
}

export interface OpsiRun { db?: Database.Database; ambil?: AmbilJson; now?: number; jedaMs?: number; signal?: AbortSignal }

/** Satu run penuh: metrik chain → bekukan/amati cohort BSC → laporan → simpan. Mengembalikan teks laporan. */
export async function jalankanPapanRotasi(o: OpsiRun = {}): Promise<string> {
  const db = o.db ?? getDb(), cfg = getConfig().papanRotasi, runPada = o.now ?? Date.now(), jeda = o.jedaMs ?? cfg.jedaMs;
  const baris = await ambilMetrikChain(o.ambil, jeda, o.signal);
  const beku = bekukanKohort(db, "bsc", runPada, cfg.kohortHari, cfg.kohortMaks);
  const kohort = beku.n > 0 ? await amatiKohort(db, "bsc", o.ambil, Math.max(1_200, jeda), o.signal) : [];
  const sl = susunShortlist(kohort, cfg.minLikuiditasUsd, cfg.minVol24hUsd, cfg.shortlistMaks);
  const teks = susunLaporan(runPada, baris, kohort, { kohortBaru: beku.baru, kohortN: beku.n, dibekukanPada: beku.dibekukanPada }, sl, kohortRunLalu(db, "bsc", runPada));
  simpanRun(db, runPada, baris, kohort, teks);
  return teks;
}

export function laporanTerakhir(db: Database.Database = getDb()): { runPada: number; teks: string } | null {
  const r = db.prepare("SELECT run_pada, teks FROM papan_rotasi_laporan ORDER BY run_pada DESC LIMIT 1").get() as { run_pada: number; teks: string } | undefined;
  return r ? { runPada: r.run_pada, teks: r.teks } : null;
}

/** Tick job "papan-rotasi" (6 jam). Argumen 1 = AbortSignal dari scheduler (BUKAN nowMs). Restart bot tidak memicu run ulang < 5 jam. */
export async function papanRotasiTick(signal?: AbortSignal): Promise<void> {
  if (!getConfig().papanRotasi.aktif) return;
  if (signal instanceof AbortSignal && signal.aborted) return;
  const lalu = laporanTerakhir();
  if (lalu && Date.now() - lalu.runPada < 5 * JAM) return;
  const t0 = Date.now();
  await jalankanPapanRotasi({ signal: signal instanceof AbortSignal ? signal : undefined });
  logger.info({ ms: Date.now() - t0 }, "papan-rotasi: run selesai");
}
