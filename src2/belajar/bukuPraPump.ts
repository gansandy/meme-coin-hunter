// BUKU BESAR PRA-PUMP + PENILAIAN DOMPET YANG TERUS BELAJAR (25 Sep 2026, pemilik: "kemampuan manusia harus diriset dengan
// data wallet — insider, wallet yang beli berulang sebelum pump besar, KOL fomo wallet, dll.; penilaian wallet harus
// diupdate seiring waktu dengan penemuan baru"). Praregistrasi: docs/riset/skrip/dompet-alpha/PRAREG-DOMPET-ALPHA.md.
//
// Job `pra-pump` (tiap 30 mnt, berat):
//   1) RUNNER — token Solana/BSC/Robinhood yang dalam 24 jam naik ≥ 5× dari harga dasar (token_snapshots, tanpa API).
//      MENIT PUMP MULAI = awal jendela ≤ 15 mnt tempat harga pertama kali naik ≥ 50 % sesudah dasar (buku PELAJARAN: label
//      boleh melihat sesudahnya; JANGAN dipakai sebagai fitur real-time) → pump_runner.
//   2) PEMBELI — top trader GMGN tiap runner baru (≤ 8 runner/tick, 1 panggilan/runner) → pump_pembeli dengan peran
//      AWAL/PRA_PUMP/DINI/SAAT_PUMP/TELAT; dev, pool & akun non-trader (nama/tag vault/authority/launchpad/exchange) dibuang;
//      sniper/bundler murni dibuang KECUALI menjual cepat ke pump (dicatat bahaya=1). Pemegang buy $0 (transfer) tercatat
//      tetapi BUKAN bukti AWAL/PRA_PUMP untuk ALPHA/INSIDER (v2).
//   2b) PEMBELI TAPE (28 Sep, P2) — beli runner yang sudah terekam gratis (dt_tape, wb_tape, rh_tape, rh_swap, bsc_tape, cepat_deteksi)
//      → pump_pembeli (INSERT OR IGNORE, tag tape:<sumber>), sekali per runner, tanpa API.
//   3) PERCOBAAN (penyebut, anti-survivorship) — wallet kandidat (AWAL/PRA_PUMP di ≥ 2 runner): token LAIN yang dibeli dari
//      sumber tanpa biaya (rh_tape, dt_tape, wb_tape, cepat_deteksi, kol_alert via handle, buku_call_wallet, wallet_play)
//      → dompet_percobaan HIT/MISS (HIT = naik ≥ 5× dalam 24 jam sesudah beli, dari token_snapshots).
//   4) SKOR — Beta(α0+hit, β0+miss) berpeluruhan (half-life 14 hari) → kelas INSIDER/ALPHA/KOL/PAUS/PENAHAN/SCALPER/BAHAYA
//      → dompet_skor + dompet_skor_riwayat (baris baru hanya bila kelas berubah / skor bergeser ≥ 0,05, dengan alasan).
//   5) KEJUJURAN KOL — beli sebelum posting = normal; JUAL ≤ 60 mnt sesudah posting sementara pengikut beli = merah.
// Job `dompet-sinyal` (tiap 60 dtk): beli real-time wallet INSIDER/ALPHA (cepat_deteksi, rh_tape, dt_tape, wb_tape) →
//   "≥ 2 wallet tak terkait (satu klaster dana = satu) membeli token yang sama dalam 60 mnt" → kartu (maks 6/jam) + paper
//   uji kertas grup `dompet_alpha`. PAPER / pantauan — tidak menyentuh live/eksekusi. Kartu 🧬 memuat MC saat beli & USD per
//   wallet + total/rata-rata; susulan, wallet pilihan boss ⭐, paper bayangan & ringkasan harian: belajar/laporanInsider.ts.
// ANGGARAN GMGN (ban 24 Sep malam): ≤ 10 panggilan per tick 30 mnt (≈ 0,3/mnt ≪ 3/mnt), hormati ban host / rank ditahan /
// order live berjalan; kosong 3× beruntun → berhenti tick itu. Aktivitas wallet GMGN hanya ≤ 20 wallet/hari lewat dep
// opsional (OpenAPI tidak punya endpoint wallet_activity — tanpa dep, langkah itu dilewati).
import type Database from "better-sqlite3";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { logger } from "../util/logger.js";
import { bagusDompetChain, penilaianDompet, type PenilaianDompet } from "./nilaiDompetChain.js";
import { peringatanBahayaKartu } from "./dompetBahaya.js";
import { getConfig } from "../config.js";

const MENIT = 60_000, JAM = 60 * MENIT, HARI = 24 * JAM;

// ---------------------------------------------------------------------------------------------------------------------
// SAKLAR & AMBANG (v1 — dibekukan di PRAREG-DOMPET-ALPHA.md; ubah = versi baru)
// ---------------------------------------------------------------------------------------------------------------------
export const PRA_PUMP_AKTIF = true;          // job pra-pump (buku besar + skor)
export const SINYAL_DOMPET_AKTIF = true;     // job dompet-sinyal (kartu + paper dompet_alpha)
export const CEPAT_TAMBAH_DOMPET = true;     // wallet INSIDER/ALPHA Solana ikut didengar jalur cepat (pantauWalletCepat)

// v2 (25 Sep malam, perbaikan cacat dari docs/riset/metode-trader/lacak-dompet-25sep.md): akun non-trader (vault/authority,
// pegang tanpa beli) tidak jadi bukti AWAL/PRA_PUMP; AWAL berbatas bawah; funder hub bukan klaster + klaster perilaku;
// pPop tidak dari wallet_play.
export const AMBANG_PRA_PUMP = {
  versi: "v2",
  // 28 Sep (koreksi boss): fokus BNB (BSC) + Solana — didahulukan di langkah pembeli (lihat PRIORITAS_CHAIN); Arc tidak diperluas.
  chains: ["solana", "bsc", "robinhood"] as string[],
  // runner
  runnerX: 5, jendelaRunnerMs: 24 * JAM,
  pumpNaikX: 1.5, pumpJendelaMs: 15 * MENIT,
  konfirmasiX: 4, konfirmasiN: 2,           // ≥ 2 snapshot ≥ 4× dasar (satu lonjakan umpan rusak bukan runner)
  minSnapshot: 3,
  // titik harga sampah (cek salinan DB 2 Sep: puncak 3,7 juta× dengan likuiditas $0) dibuang dari deret
  minLiqUsd: 1_000, minMcUsd: 2_000, maksPuncakX: 10_000,
  maksTokenPerTick: 8_000, yieldTiap: 100,
  // peran pembeli (menit)
  awalMenit: 10, praMinMenit: 2, praMaksMenit: 60, pra15Menit: 15,
  // AWAL berbatas bawah (riset 25 Sep: 192/355 AWAL masuk sebelum pool lahir, 293 > 60 mnt sebelum pump): masuk ≥ lahir − 5 mnt
  // DAN ≥ pump − 60 mnt; selain itu DINI (atau PRA_PUMP bila di jendela 2–60 mnt).
  awalSebelumLahirMenit: 5, awalMaksSebelumPumpMenit: 60,
  // anggaran API
  maksRunnerPerTick: 8, maksPanggilanPerTick: 10, maksAktivitasPerHari: 20, tungguSesudahPumpMs: 30 * MENIT,
  batasTrader: 100, kosongBeruntunMaks: 3, maksCobaPembeli: 3,
  // pembeli dari TAPE GRATIS (28 Sep, P2): tanpa API; runner per tick dicicil (rh_swap ±55 ms/runner di server 1 core)
  tapeRunnerPerTick: 40, tapeSebelumPumpMs: 24 * JAM,
  // penyebut
  lookbackPercobaanMs: 30 * HARI, segarkanPercobaanMs: 6 * JAM, maksKandidatPerTick: 40, maksPercobaanPerWallet: 150,
  hitX: 5, hargaSebelumMaksMs: 30 * MENIT, hargaSesudahMaksMs: 10 * MENIT,
  // skor
  // pPop: hanya percobaan dari sumber tape/on-chain (lihat pPopulasi); sampel < 200 → konstanta pPopBawaan 0,10.
  halfLifeHari: 14, priorKekuatan: 6, pPopBawaan: 0.1, pPopMin: 0.02, pPopMaks: 0.3, pPopMinSampel: 200,
  pPopSumber: ["rh_tape", "dt_tape", "wb_tape", "cepat"] as string[],
  jendelaFiturMs: 30 * HARI,
  insiderMinRunner: 3, insiderSkorMin: 0.35, insiderKaliPop: 3, insiderMinNeff: 2.5,
  alphaMinRunner: 2, alphaKaliPop: 1.5,
  bahayaMinDump: 2, dumpSoldPct: 80, dumpMenit: 15, bundlerSoldPct: 50,
  pausUsd: 5_000, penahanMenit: 360, scalperMenit: 30,
  riwayatDeltaSkor: 0.05,
  // sinyal
  sinyalJendelaMs: 60 * MENIT, sinyalMinWallet: 2, maksKartuPerJam: 6, maksPaperPerJam: 12,
  // klaster: funder yang mendanai ≥ 5 dompet berbeda di pump_pembeli (per chain) = hub bursa/platform → bukan klaster.
  // Klaster perilaku: 2 dompet beli token sama ≤ 60 dtk dengan ukuran selisih ≤ 20 % = satu operator.
  funderHubMinDompet: 5, operatorJedaMs: 60_000, operatorSelisihUsd: 0.2,
  // kejujuran KOL
  jujurJendelaMs: 60 * MENIT, jujurPengikutMin: 1, maksPostingPerTick: 400,
  // jalur cepat
  cepatSlotDompet: 30, // 27 Sep: 15 → 30 (INSIDER/ALPHA + pembeli-dasar berulang)
};
const A = AMBANG_PRA_PUMP;
/** Urutan kerja runner (28 Sep, koreksi boss "fokus BNB"): BSC & Solana didahulukan sebelum puncak_x. Klausa ORDER BY. */
const PRIORITAS_CHAIN = "(chain IN ('bsc','solana')) DESC, (chain = 'bsc') DESC";

export type Peran = "AWAL" | "PRA_PUMP" | "DINI" | "SAAT_PUMP" | "TELAT";
export type KelasDompet = "BAHAYA" | "INSIDER" | "ALPHA" | "KOL" | "PAUS" | "PENAHAN" | "SCALPER" | "BIASA";
export type HasilPercobaan = "HIT" | "MISS" | "TUNGGU" | "TAK_TERNILAI";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
/** Identitas wallet/CA: EVM huruf kecil, Solana apa adanya (sama dengan tokens.address & wallet_profil_snapshot). */
export const normAlamat = (chain: string, a: string): string => (chain === "solana" || !/^0x[0-9a-fA-F]+$/.test(a) ? a : a.toLowerCase());
const median = (x: number[]): number | null => {
  if (!x.length) return null;
  const s = [...x].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const jeda = () => new Promise<void>((r) => setImmediate(r));
const pendek = (w: string) => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

// ---------------------------------------------------------------------------------------------------------------------
// FUNGSI MURNI
// ---------------------------------------------------------------------------------------------------------------------
export interface TitikHarga { ts: number; harga: number; mc?: number | null; liq?: number | null }
/** Titik sah: harga > 0, dan (bila diketahui) likuiditas ≥ $1K & MC ≥ $2K — snapshot pool kosong/rusak bukan harga. */
export const titikSah = (p: TitikHarga, a = A): boolean => Number.isFinite(p.harga) && p.harga > 0 &&
  !(p.liq !== null && p.liq !== undefined && p.liq < a.minLiqUsd) && !(p.mc !== null && p.mc !== undefined && p.mc < a.minMcUsd);
export interface HasilRunner {
  tDasar: number; hargaDasar: number; mcDasar: number | null;
  tPumpMulai: number; hargaPumpMulai: number; pumpPresisi: "tepat" | "kasar";
  puncakX: number; tPuncak: number; hargaPuncak: number;
}

/**
 * FUNGSI MURNI: deret harga (≤ 24 jam) → runner atau null. Dasar = minimum berjalan sebelum puncak (rasio puncak/dasar
 * terbesar). Syarat: rasio ≥ 5× DAN ≥ 2 snapshot sesudah dasar ≥ 4× dasar (satu lonjakan umpan rusak bukan runner).
 * MENIT PUMP MULAI: snapshot j pertama sesudah dasar dengan harga ≥ 1,5 × minimum jendela 15 mnt sebelumnya → awal pump =
 * ts snapshot minimum jendela itu ("tepat"). Bila snapshot terlalu jarang (tak ada jendela ≤ 15 mnt), pakai snapshot
 * terakhir sebelum harga pertama menyentuh 1,5× dasar ("kasar").
 */
export function deteksiRunner(deret: TitikHarga[], a = A): HasilRunner | null {
  const d = deret.filter((p) => titikSah(p, a)).sort((x, y) => x.ts - y.ts);
  if (d.length < a.minSnapshot) return null;
  let iMin = 0, bestX = 0, bestMin = 0, bestPuncak = 0;
  for (let i = 0; i < d.length; i++) {
    const r = d[i]!.harga / d[iMin]!.harga;
    if (r > bestX) { bestX = r; bestMin = iMin; bestPuncak = i; }
    if (d[i]!.harga < d[iMin]!.harga) iMin = i;
  }
  if (bestX < a.runnerX || bestX > a.maksPuncakX || bestPuncak <= bestMin) return null;
  const dasar = d[bestMin]!;
  let konfirmasi = 0;
  for (let i = bestMin + 1; i < d.length; i++) if (d[i]!.harga / dasar.harga >= a.konfirmasiX) konfirmasi++;
  if (konfirmasi < a.konfirmasiN) return null;

  let tPump: number | null = null, hargaPump = dasar.harga, presisi: "tepat" | "kasar" = "tepat";
  for (let j = bestMin + 1; j <= bestPuncak && tPump === null; j++) {
    let kMin = -1;
    for (let k = j - 1; k >= bestMin && d[j]!.ts - d[k]!.ts <= a.pumpJendelaMs; k--) if (kMin < 0 || d[k]!.harga < d[kMin]!.harga) kMin = k;
    if (kMin >= 0 && d[j]!.harga >= a.pumpNaikX * d[kMin]!.harga) { tPump = d[kMin]!.ts; hargaPump = d[kMin]!.harga; }
  }
  if (tPump === null) {
    presisi = "kasar";
    for (let j = bestMin + 1; j <= bestPuncak; j++) {
      if (d[j]!.harga >= a.pumpNaikX * dasar.harga) { tPump = d[j - 1]!.ts; hargaPump = d[j - 1]!.harga; break; }
    }
  }
  if (tPump === null) return null;
  const p = d[bestPuncak]!;
  return { tDasar: dasar.ts, hargaDasar: dasar.harga, mcDasar: dasar.mc ?? null, tPumpMulai: tPump, hargaPumpMulai: hargaPump, pumpPresisi: presisi, puncakX: bestX, tPuncak: p.ts, hargaPuncak: p.harga };
}

export interface WaktuRunner { tLahir: number | null; tPumpMulai: number; tPuncak: number }

/** FUNGSI MURNI: peran pembeli dari waktu masuk. Urutan: TELAT (sesudah puncak) → SAAT_PUMP (> −2 mnt) → AWAL (lahir − 5 mnt
 *  … lahir + 10 mnt DAN ≤ 60 mnt sebelum pump) → PRA_PUMP (2–60 mnt sebelum pump) → DINI (> 60 mnt sebelum).
 *  v2: AWAL berbatas bawah — pemegang sejak sebelum pool lahir / berhari-hari sebelum pump bukan "awal" (DINI). */
export function peranPembeli(tMasuk: number | null, r: WaktuRunner, a = A): Peran | null {
  if (tMasuk === null || !Number.isFinite(tMasuk)) return null;
  if (tMasuk > r.tPuncak) return "TELAT";
  const rel = (tMasuk - r.tPumpMulai) / MENIT;
  if (rel > -a.praMinMenit) return "SAAT_PUMP";
  if (r.tLahir !== null && tMasuk - r.tLahir <= a.awalMenit * MENIT && tMasuk >= r.tLahir - a.awalSebelumLahirMenit * MENIT &&
    rel >= -a.awalMaksSebelumPumpMenit) return "AWAL";
  if (rel >= -a.praMaksMenit) return "PRA_PUMP";
  return "DINI";
}

export interface PembeliPraPump {
  wallet: string; tMasuk: number | null; tKeluar: number | null; menitRelatif: number | null; peran: Peran;
  mcMasuk: number | null; buyUsd: number | null; sellUsd: number | null; soldPct: number | null; profitUsd: number | null;
  tags: string[]; funder: string | null; bahaya: boolean; alasanBahaya: string | null;
}
export type HasilPembeli = { ok: true; p: PembeliPraPump } | { ok: false; alasan: "tanpa_alamat" | "pool" | "non_trader" | "dev" | "sniper_bundler_murni" | "tanpa_waktu" };

const PRA: Peran[] = ["AWAL", "PRA_PUMP", "DINI"];
const detikKeMs = (v: unknown): number | null => { const n = num(v); return n && n > 0 ? n * 1000 : null; };
function tagsDari(t: Record<string, unknown>): string[] {
  const s = new Set<string>();
  for (const k of ["tags", "maker_token_tags", "wallet_tag_v2"]) {
    const v = t[k];
    if (Array.isArray(v)) { for (const x of v) if (typeof x === "string" && x) s.add(x.toLowerCase()); }
    else if (typeof v === "string" && v.trim()) s.add(v.trim().toLowerCase());
  }
  return [...s];
}

/** Kata pada nama/tag GMGN yang menandai akun program/platform, bukan trader (riset 25 Sep: "Raydium Vault Authority"
 *  GpMZ…xFbL top holder 7 runner dengan buy $0, lolos saringan addr_type ≠ 0). Dicocokkan per kata utuh. */
const KATA_NON_TRADER = new Set(["vault", "authority", "pool", "pools", "launchpad", "exchange", "cex", "amm", "bonding", "liquidity", "treasury", "escrow", "custody", "program"]);
/** FUNGSI MURNI: nama/tag berbau akun vault/authority/pool/launchpad/exchange? */
export function namaNonTrader(teks: Array<string | null | undefined>): boolean {
  for (const t of teks) {
    if (!t) continue;
    for (const k of t.toLowerCase().split(/[^a-z0-9]+/)) if (k && KATA_NON_TRADER.has(k)) return true;
  }
  return false;
}
/** FUNGSI MURNI: baris pump_pembeli boleh jadi bukti AWAL/PRA_PUMP untuk ALPHA/INSIDER? Harus ada BELI nyata (buy_usd > 0;
 *  0/null = pegang lewat transfer/vault/alokasi — boleh tetap tercatat, tidak dihitung) dan tag bukan akun non-trader. */
export const buktiBeliSah = (buyUsd: number | null | undefined, tags?: string | null): boolean =>
  buyUsd !== null && buyUsd !== undefined && Number.isFinite(buyUsd) && buyUsd > 0 && !namaNonTrader([tags ?? null]);

/** FUNGSI MURNI: satu baris top trader GMGN mentah → pembeli pra-pump (atau alasan dibuang). */
export function nilaiPembeli(t: Record<string, unknown>, chain: string, r: WaktuRunner, supply: number | null, creator: string | null, a = A): HasilPembeli {
  const alamatMentah = typeof t.address === "string" && t.address ? t.address : typeof t.account_address === "string" ? t.account_address : "";
  if (!alamatMentah) return { ok: false, alasan: "tanpa_alamat" };
  if ((num(t.addr_type) ?? 0) !== 0 || (typeof t.exchange === "string" && t.exchange.trim())) return { ok: false, alasan: "pool" };
  const wallet = normAlamat(chain, alamatMentah);
  const tags = tagsDari(t);
  const nama = ["name", "wallet_name", "maker_name"].map((k) => (typeof t[k] === "string" ? (t[k] as string) : null));
  if (namaNonTrader([...nama, ...tags])) return { ok: false, alasan: "non_trader" };
  const cr = creator ? normAlamat(chain, creator) : null;
  if ((cr && wallet === cr) || tags.some((x) => x === "dev" || x === "creator" || x === "dev_team")) return { ok: false, alasan: "dev" };
  const tMasuk = detikKeMs(t.start_holding_at);
  const peran = peranPembeli(tMasuk, r, a);
  if (!peran) return { ok: false, alasan: "tanpa_waktu" };
  const tKeluar = detikKeMs(t.end_holding_at);
  const buyUsd = num(t.history_bought_cost) ?? num(t.buy_volume_cur);
  const sellUsd = num(t.history_sold_income) ?? num(t.sell_volume_cur);
  const sap = num(t.sell_amount_percentage);
  const sisa = num(t.amount_cur) ?? num(t.balance);
  const soldPct = sap !== null ? Math.min(100, Math.max(0, sap <= 1 ? sap * 100 : sap))
    : sisa === 0 && (num(t.sell_tx_count_cur) ?? 0) > 0 ? 100 : null;
  const nt = (t.native_transfer ?? null) as { from_address?: unknown } | null;
  const funder = nt && typeof nt.from_address === "string" && nt.from_address ? normAlamat(chain, nt.from_address) : null;
  const pra = PRA.includes(peran);
  const dump = pra && soldPct !== null && soldPct >= a.dumpSoldPct && tKeluar !== null && tKeluar - r.tPumpMulai <= a.dumpMenit * MENIT;
  const bundler = tags.some((x) => x.includes("bundl"));
  const sniper = tags.some((x) => x.includes("sniper"));
  const bundlerJual = bundler && soldPct !== null && soldPct >= a.bundlerSoldPct;
  const devLinked = !!(cr && funder && funder === cr);
  if ((bundler || sniper) && !dump && !bundlerJual && !devLinked) return { ok: false, alasan: "sniper_bundler_murni" };
  const alasan: string[] = [];
  if (dump) alasan.push(`jual ${Math.round(soldPct!)}% ke pump ≤ ${a.dumpMenit} mnt`);
  if (bundlerJual) alasan.push("bundler jual");
  if (devLinked) alasan.push("dev-linked (didanai creator)");
  const avg = num(t.avg_cost) ?? num(t.avg_bought_price);
  return {
    ok: true,
    p: {
      wallet, tMasuk, tKeluar, menitRelatif: tMasuk !== null ? (tMasuk - r.tPumpMulai) / MENIT : null, peran,
      mcMasuk: avg !== null && supply !== null && supply > 0 ? avg * supply : null,
      buyUsd, sellUsd, soldPct, profitUsd: num(t.profit) ?? num(t.realized_profit), tags, funder,
      bahaya: alasan.length > 0, alasanBahaya: alasan.length ? alasan.join("; ") : null,
    },
  };
}

export interface HasilBeta { alpha: number; beta: number; mean: number; sd: number; bawah: number; nEff: number; hitN: number; trialN: number }

/** FUNGSI MURNI: Beta(α0 + Σw·hit, β0 + Σw·miss), w = 0,5^(umur_hari / half-life) — bukti lama melemah, penilaian
 *  mengikuti penemuan baru. bawah = mean − 1,28·sd (≈ persentil 10). */
export function skorBeta(bukti: Array<{ ts: number; hit: boolean }>, nowMs: number, prior: { a0: number; b0: number }, halfLifeHari = A.halfLifeHari): HasilBeta {
  let h = 0, m = 0, hitN = 0;
  for (const b of bukti) {
    const w = Math.pow(0.5, Math.max(0, nowMs - b.ts) / HARI / halfLifeHari);
    if (b.hit) { h += w; hitN++; } else m += w;
  }
  const alpha = prior.a0 + h, beta = prior.b0 + m, s = alpha + beta;
  const mean = alpha / s, sd = Math.sqrt((alpha * beta) / (s * s * (s + 1)));
  return { alpha, beta, mean, sd, bawah: mean - 1.28 * sd, nEff: h + m, hitN, trialN: bukti.length };
}
export const priorDariPop = (pPop: number, k = A.priorKekuatan) => ({ a0: k * pPop, b0: k * (1 - pPop) });

export interface FiturDompet {
  beta: HasilBeta; nPra15: number; nAwalPra: number; nBahaya: number; devLinked: boolean;
  buyUsdMedian: number | null; holdMedianMenit: number | null; handle: string | null;
}
export interface KelasHasil { kelas: KelasDompet; flags: KelasDompet[]; alasan: string }

/**
 * FUNGSI MURNI: fitur → kelas. Prioritas kelas utama: BAHAYA > INSIDER > ALPHA > KOL > PAUS > PENAHAN > SCALPER > BIASA.
 * - BAHAYA: dev-linked, atau jual cepat ke pump/bundler jual ≥ 2 runner.
 * - INSIDER: masuk ≤ 15 mnt sebelum pump di ≥ 3 runner DAN presisi tinggi: skor ≥ max(0,35; 3 × populasi) & bukti
 *   berbobot ≥ 2,5 (penyebut: wallet yang sering beli token mati skornya rendah → bukan INSIDER).
 * - ALPHA: AWAL/PRA_PUMP di ≥ 2 runner DAN skor ≥ 1,5 × populasi DAN batas bawah > populasi.
 * - KOL: wallet terpetakan ke handle; PAUS: median beli ≥ $5K; PENAHAN/SCALPER: median pegang ≥ 360 / < 30 mnt.
 */
export function tentukanKelas(f: FiturDompet, pPop: number, a = A): KelasHasil {
  const flags: KelasDompet[] = [];
  const alasan: string[] = [];
  const b = f.beta;
  const presisi = `skor ${b.mean.toFixed(2)} (hit ${b.hitN}/${b.trialN}, pop ${pPop.toFixed(2)})`;
  if (f.devLinked || f.nBahaya >= a.bahayaMinDump) {
    flags.push("BAHAYA");
    alasan.push(f.devLinked ? "dev-linked" : `jual cepat ke pump/bundler ${f.nBahaya} runner`);
  }
  const insider = f.nPra15 >= a.insiderMinRunner && b.mean >= Math.max(a.insiderSkorMin, a.insiderKaliPop * pPop) && b.nEff >= a.insiderMinNeff;
  const alpha = !insider && f.nAwalPra >= a.alphaMinRunner && b.mean >= a.alphaKaliPop * pPop && b.bawah > pPop;
  if (insider) { flags.push("INSIDER"); alasan.push(`masuk ≤ ${a.pra15Menit} mnt pra-pump ${f.nPra15} runner, ${presisi}`); }
  if (alpha) { flags.push("ALPHA"); alasan.push(`AWAL/PRA_PUMP ${f.nAwalPra} runner, ${presisi}`); }
  if (!insider && !alpha && f.nAwalPra > 0) alasan.push(`pra-pump ${f.nAwalPra} runner tapi ${presisi} belum cukup`);
  if (f.handle) { flags.push("KOL"); alasan.push(`KOL @${f.handle}`); }
  if (f.buyUsdMedian !== null && f.buyUsdMedian >= a.pausUsd) { flags.push("PAUS"); alasan.push(`median beli $${Math.round(f.buyUsdMedian)}`); }
  if (f.holdMedianMenit !== null && f.holdMedianMenit >= a.penahanMenit) flags.push("PENAHAN");
  if (f.holdMedianMenit !== null && f.holdMedianMenit < a.scalperMenit) flags.push("SCALPER");
  const urut: KelasDompet[] = ["BAHAYA", "INSIDER", "ALPHA", "KOL", "PAUS", "PENAHAN", "SCALPER"];
  const kelas = urut.find((k) => flags.includes(k)) ?? "BIASA";
  return { kelas, flags, alasan: alasan.join("; ") || presisi };
}

/** Peringkat untuk arah naik/turun riwayat. */
export const PERINGKAT_KELAS: Record<KelasDompet, number> = { BAHAYA: 0, BIASA: 1, SCALPER: 2, PENAHAN: 2, PAUS: 3, KOL: 3, ALPHA: 4, INSIDER: 5 };
export function arahKelas(lama: KelasDompet | null, baru: KelasDompet): "baru" | "naik" | "turun" | "tetap" {
  if (!lama) return "baru";
  const d = PERINGKAT_KELAS[baru] - PERINGKAT_KELAS[lama];
  return d > 0 ? "naik" : d < 0 ? "turun" : "tetap";
}

/**
 * FUNGSI MURNI: label satu percobaan (penyebut). Runner diketahui & beli sebelum pump mulai (≤ 24 jam sebelumnya) → HIT.
 * Selain itu dari deret harga: harga beli = snapshot terakhir ≤ tBeli (≤ 30 mnt) atau pertama ≤ 10 mnt sesudahnya; HIT bila
 * puncak (tBeli, tBeli + 24 jam] ≥ 5× dan terkonfirmasi ≥ 2 snapshot ≥ 4×; belum 24 jam → TUNGGU; tanpa harga beli atau
 * tanpa satu pun snapshot sesudah beli → TAK_TERNILAI; selebihnya MISS.
 */
export function labelPercobaan(tBeli: number, deret: TitikHarga[], nowMs: number, runner: { tPumpMulai: number; puncakX: number } | null, a = A): { hasil: HasilPercobaan; puncakX: number | null } {
  if (runner && tBeli < runner.tPumpMulai - a.praMinMenit * MENIT && tBeli >= runner.tPumpMulai - a.jendelaRunnerMs) return { hasil: "HIT", puncakX: runner.puncakX };
  const d = deret.filter((p) => titikSah(p, a)).sort((x, y) => x.ts - y.ts);
  const sebelum = d.filter((p) => p.ts <= tBeli && tBeli - p.ts <= a.hargaSebelumMaksMs).pop();
  const h0 = sebelum ?? d.find((p) => p.ts > tBeli && p.ts - tBeli <= a.hargaSesudahMaksMs);
  const selesai = nowMs >= tBeli + a.jendelaRunnerMs;
  if (!h0) return { hasil: selesai ? "TAK_TERNILAI" : "TUNGGU", puncakX: null };
  const sesudah = d.filter((p) => p.ts > h0.ts && p.ts <= tBeli + a.jendelaRunnerMs);
  const px = sesudah.length ? Math.max(...sesudah.map((p) => p.harga)) / h0.harga : null;
  const konf = sesudah.filter((p) => p.harga / h0.harga >= a.konfirmasiX).length;
  if (px !== null && px >= a.hitX && konf >= a.konfirmasiN) return { hasil: "HIT", puncakX: px };
  if (!selesai) return { hasil: "TUNGGU", puncakX: px };
  if (!sesudah.length) return { hasil: "TAK_TERNILAI", puncakX: null };
  return { hasil: "MISS", puncakX: px };
}

export interface OpsiKlaster {
  /** Funder hub (bursa/platform, mendanai ≥ 5 dompet): tidak menggabungkan — dompetnya dianggap funder tak diketahui. */
  hub?: Set<string>;
  /** Pasangan dompet yang sudah diketahui satu operator (mis. klaster perilaku). */
  pasangan?: Array<[string, string]>;
}

/** FUNGSI MURNI: jumlah wallet TAK TERKAIT — wallet dengan funder sama, atau wallet yang mendanai wallet lain, satu klaster.
 *  v2: funder hub tidak dipakai (dua trader yang sama-sama tarik dana dari Binance bukan satu klaster); `pasangan` digabung. */
export function hitungTakTerkait(wallets: string[], funder: Map<string, string | null>, opsi: OpsiKlaster = {}): number {
  const induk = new Map<string, string>();
  const cari = (x: string): string => { let r = x; while (induk.get(r) !== r) r = induk.get(r)!; induk.set(x, r); return r; };
  const gabung = (x: string, y: string) => { const a = cari(x), b = cari(y); if (a !== b) induk.set(a, b); };
  const unik = [...new Set(wallets)];
  for (const w of unik) induk.set(w, w);
  for (const w of unik) {
    const f = funder.get(w) ?? null;
    if (!f || opsi.hub?.has(f)) continue;
    if (!induk.has(f)) induk.set(f, f);
    gabung(w, f);
  }
  for (const [x, y] of opsi.pasangan ?? []) if (induk.has(x) && induk.has(y)) gabung(x, y);
  return new Set(unik.map(cari)).size;
}

export interface BeliAlpha { wallet: string; ts: number; kelas: string | null; usd?: number | null }

/** FUNGSI MURNI: klaster PERILAKU — dua dompet yang membeli token yang sama ≤ 60 dtk bersamaan dengan ukuran berselisih
 *  ≤ 20 % (|a − b| / maks(a, b)) = satu operator (riset 25 Sep: 3grS/NNf9 $431/$429 menit sama, beda funder hub). Ukuran
 *  tak diketahui (usd null/0) → tidak digabung. */
export function pasanganOperator(beli: BeliAlpha[], a = A): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (let i = 0; i < beli.length; i++) {
    for (let j = i + 1; j < beli.length; j++) {
      const x = beli[i]!, y = beli[j]!;
      if (x.wallet === y.wallet || Math.abs(x.ts - y.ts) > a.operatorJedaMs) continue;
      const ux = x.usd ?? 0, uy = y.usd ?? 0;
      if (!(ux > 0 && uy > 0)) continue;
      if (Math.abs(ux - uy) / Math.max(ux, uy) <= a.operatorSelisihUsd) out.push([x.wallet, y.wallet]);
    }
  }
  return out;
}

/** FUNGSI MURNI: beli INSIDER/ALPHA dalam 60 mnt terakhir → lolos bila ≥ 2 wallet tak terkait (klaster dana tanpa hub +
 *  klaster perilaku). */
export function evaluasiSinyal(beli: BeliAlpha[], funder: Map<string, string | null>, nowMs: number, a = A, hub?: Set<string>): { nWallet: number; nKlaster: number; lolos: boolean; dalam: BeliAlpha[] } {
  const dalam = beli.filter((b) => b.ts <= nowMs && nowMs - b.ts <= a.sinyalJendelaMs);
  const ws = [...new Set(dalam.map((b) => b.wallet))];
  const nKlaster = hitungTakTerkait(ws, funder, { hub, pasangan: pasanganOperator(dalam, a) });
  return { nWallet: ws.length, nKlaster, lolos: nKlaster >= a.sinyalMinWallet, dalam };
}

/** Funder hub per chain: mendanai ≥ 5 dompet berbeda di pump_pembeli (idx_pump_pembeli_funder). */
export function funderHub(db: Database.Database, chain: string, a = A): Set<string> {
  return new Set((db.prepare("SELECT funder FROM pump_pembeli WHERE chain = ? AND funder IS NOT NULL GROUP BY funder HAVING COUNT(DISTINCT wallet) >= ?")
    .all(chain, a.funderHubMinDompet) as Array<{ funder: string }>).map((r) => r.funder));
}

/** FUNGSI MURNI: satu posting KOL. Merah = wallet terpetakan JUAL ≤ 60 mnt sesudah posting SEMENTARA pengikut beli (≥ 1). */
export function nilaiKejujuran(o: { tPosting: number; jual: number[]; pengikutN: number }, a = A): { merah: boolean; tJual: number | null; menitJual: number | null } {
  const j = o.jual.filter((t) => t > o.tPosting && t - o.tPosting <= a.jujurJendelaMs).sort((x, y) => x - y)[0] ?? null;
  return { merah: j !== null && o.pengikutN >= a.jujurPengikutMin, tJual: j, menitJual: j !== null ? (j - o.tPosting) / MENIT : null };
}

/** Anggaran panggilan API per tick (uji: batas ditaati). */
export class AnggaranApi {
  dipakai = 0;
  constructor(public readonly maks: number) {}
  ambil(): boolean { if (this.dipakai >= this.maks) return false; this.dipakai++; return true; }
  get sisa(): number { return Math.max(0, this.maks - this.dipakai); }
}

export const bolehPerJam = (log: number[], nowMs: number, maks: number): boolean => log.filter((t) => nowMs - t < JAM).length < maks;

// ---------------------------------------------------------------------------------------------------------------------
// DB — bantuan
// ---------------------------------------------------------------------------------------------------------------------
function tokenId(db: Database.Database, chain: string, ca: string): number | null {
  const r = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(chain, normAlamat(chain, ca)) as { id: number } | undefined;
  return r?.id ?? null;
}
function deretHarga(db: Database.Database, id: number, dari: number, sampai: number): TitikHarga[] {
  return (db.prepare("SELECT ts, price_usd h, mcap_usd mc, liquidity_usd liq FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd > 0 ORDER BY ts")
    .all(id, dari, sampai) as Array<{ ts: number; h: number; mc: number | null; liq: number | null }>).map((r) => ({ ts: r.ts, harga: r.h, mc: r.mc, liq: r.liq }));
}
const msDari = (v: number | null | undefined): number | null => (v && v > 0 ? (v < 1e12 ? v * 1000 : v) : null);

/** Harga & MC sekitar waktu `ts` (snapshot sah terakhir ≤ ts dalam 30 mnt, atau pertama ≤ 10 mnt sesudahnya); null = tak ada. */
export function hargaPada(db: Database.Database, chain: string, ca: string, ts: number): { harga: number; mc: number | null } | null {
  const id = tokenId(db, chain, ca);
  if (id === null) return null;
  const d = deretHarga(db, id, ts - A.hargaSebelumMaksMs, ts + A.hargaSesudahMaksMs).filter((p) => titikSah(p));
  const p = d.filter((x) => x.ts <= ts).pop() ?? d.find((x) => x.ts > ts);
  return p ? { harga: p.harga, mc: p.mc ?? null } : null;
}

/** Harga kini (snapshot TERAKHIR apa adanya — pool mati tidak disaring agar rug tidak tampak hidup) + puncak sah sejak `sejak`. */
export function hargaKini(db: Database.Database, chain: string, ca: string, sejak: number): { kini: number; liq: number | null; tKini: number; puncak: number | null } | null {
  const id = tokenId(db, chain, ca);
  if (id === null) return null;
  const k = db.prepare("SELECT ts, price_usd h, liquidity_usd liq FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1").get(id) as { ts: number; h: number; liq: number | null } | undefined;
  if (!k || k.ts < sejak) return null;
  const pk = db.prepare(`SELECT MAX(price_usd) m FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd > 0
    AND (liquidity_usd IS NULL OR liquidity_usd >= ?) AND (mcap_usd IS NULL OR mcap_usd >= ?)`).get(id, sejak, A.minLiqUsd, A.minMcUsd) as { m: number | null };
  return { kini: k.h, liq: k.liq, tKini: k.ts, puncak: pk.m };
}

function creatorDari(gmgnJson: string | null): string | null {
  if (!gmgnJson) return null;
  try {
    const j = JSON.parse(gmgnJson) as Record<string, unknown>;
    const dev = (j.dev ?? (j.raw as Record<string, unknown> | undefined)?.dev ?? null) as Record<string, unknown> | null;
    const c = dev?.creator_address ?? j.creator_address ?? j.creator;
    return typeof c === "string" && c ? c : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------------------------------------------------
// 1) RUNNER
// ---------------------------------------------------------------------------------------------------------------------
export async function deteksiRunnerTick(nowMs: number, db: Database.Database = getDb()): Promise<{ dipindai: number; runnerBaru: number; diperbarui: number }> {
  const hasil = { dipindai: 0, runnerBaru: 0, diperbarui: 0 };
  const dari = nowMs - A.jendelaRunnerMs;
  const ph = A.chains.map(() => "?").join(",");
  const tokens = db.prepare(`SELECT id, chain, address, symbol, pair_created_at pc, gmgn_json gj FROM tokens WHERE last_updated_at >= ? AND +chain IN (${ph}) ORDER BY last_updated_at DESC LIMIT ?`) // "+chain": paksa idx_tokens_last_updated_at
    .all(dari, ...A.chains, A.maksTokenPerTick) as Array<{ id: number; chain: string; address: string; symbol: string | null; pc: number | null; gj: string | null }>;
  const pra = db.prepare("SELECT MIN(price_usd) mn, MAX(price_usd) mx, COUNT(*) n FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd > 0");
  const ada = db.prepare("SELECT puncak_x FROM pump_runner WHERE chain = ? AND ca = ?");
  const ins = db.prepare(`INSERT INTO pump_runner (chain, ca, symbol, t_lahir, t_dasar, harga_dasar, t_pump_mulai, harga_pump_mulai, pump_presisi, puncak_x, t_puncak, mc_dasar, supply, ditemukan_pada, diperbarui_pada, creator)
    VALUES (@chain, @ca, @symbol, @t_lahir, @t_dasar, @harga_dasar, @t_pump_mulai, @harga_pump_mulai, @pump_presisi, @puncak_x, @t_puncak, @mc_dasar, @supply, @now, @now, @creator)
    ON CONFLICT(chain, ca) DO UPDATE SET
      t_puncak = CASE WHEN excluded.puncak_x > puncak_x THEN excluded.t_puncak ELSE t_puncak END,
      puncak_x = MAX(puncak_x, excluded.puncak_x),
      supply = COALESCE(excluded.supply, supply), creator = COALESCE(creator, excluded.creator), diperbarui_pada = excluded.diperbarui_pada`);
  for (let i = 0; i < tokens.length; i++) {
    if (i > 0 && i % A.yieldTiap === 0) await jeda();
    const t = tokens[i]!;
    hasil.dipindai++;
    const s = pra.get(t.id, dari) as { mn: number | null; mx: number | null; n: number };
    if (!s.mn || !s.mx || s.n < A.minSnapshot || s.mx / s.mn < A.runnerX) continue;
    const deret = deretHarga(db, t.id, dari, nowMs);
    const r = deteksiRunner(deret);
    if (!r) continue;
    const ca = normAlamat(t.chain, t.address);
    const lama = ada.get(t.chain, ca) as { puncak_x: number } | undefined;
    const akhir = [...deret].reverse().find((p) => p.mc && p.mc > 0 && titikSah(p));
    ins.run({
      chain: t.chain, ca, symbol: t.symbol, t_lahir: msDari(t.pc), t_dasar: r.tDasar, harga_dasar: r.hargaDasar, t_pump_mulai: r.tPumpMulai,
      harga_pump_mulai: r.hargaPumpMulai, pump_presisi: r.pumpPresisi, puncak_x: r.puncakX, t_puncak: r.tPuncak, mc_dasar: r.mcDasar,
      supply: akhir ? akhir.mc! / akhir.harga : null, now: nowMs, creator: creatorDari(t.gj),
    });
    if (lama) hasil.diperbarui++; else hasil.runnerBaru++;
  }
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// 2) PEMBELI (GMGN top trader)
// ---------------------------------------------------------------------------------------------------------------------
export interface DepsPraPump {
  ambilTopTraders: (chain: Chain, ca: string, limit: number) => Promise<Array<Record<string, unknown>>>;
  bolehPanggil: () => boolean;           // kunci ada, host tidak di-ban, rank GMGN tidak ditahan, tidak ada order live berjalan
  /** OPSIONAL: aktivitas beli wallet (≤ 20 wallet/hari). OpenAPI GMGN belum punya endpoint ini → biasanya tidak diisi. */
  ambilAktivitasWallet?: (chain: Chain, wallet: string) => Promise<Array<{ ca: string; ts: number }>>;
}

export async function pembeliTick(nowMs: number, deps: DepsPraPump, anggaran: AnggaranApi, db: Database.Database = getDb()): Promise<{ runner: number; pembeli: number; dibuang: number; panggilan: number }> {
  const hasil = { runner: 0, pembeli: 0, dibuang: 0, panggilan: 0 };
  const rows = db.prepare(`SELECT chain, ca, t_lahir, t_pump_mulai, t_puncak, supply, creator, n_pembeli FROM pump_runner
    WHERE pembeli_dicek_pada IS NULL AND t_pump_mulai <= ? ORDER BY ${PRIORITAS_CHAIN}, puncak_x DESC LIMIT ?`)
    .all(nowMs - A.tungguSesudahPumpMs, A.maksRunnerPerTick) as Array<{ chain: string; ca: string; t_lahir: number | null; t_pump_mulai: number; t_puncak: number; supply: number | null; creator: string | null; n_pembeli: number | null }>;
  const ins = db.prepare(`INSERT OR REPLACE INTO pump_pembeli (chain, ca, wallet, t_masuk, t_keluar, menit_relatif_pump, peran, mc_masuk, buy_usd, sell_usd, sold_pct, profit_usd, tags, funder, bahaya, alasan_bahaya, dicatat_pada)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const tandai = db.prepare("UPDATE pump_runner SET pembeli_dicek_pada = ?, n_pembeli = ? WHERE chain = ? AND ca = ?");
  const gagal = db.prepare("UPDATE pump_runner SET n_pembeli = ?, pembeli_dicek_pada = ? WHERE chain = ? AND ca = ?");
  let kosong = 0;
  for (const r of rows) {
    if (!deps.bolehPanggil() || !anggaran.ambil()) break;
    hasil.panggilan++;
    let mentah: Array<Record<string, unknown>> = [];
    try { mentah = await deps.ambilTopTraders(r.chain as Chain, r.ca, A.batasTrader); } catch (err) { logger.debug({ err: String(err), ca: r.ca }, "pra-pump: top trader gagal"); }
    if (!mentah.length) {
      const coba = Math.min(0, r.n_pembeli ?? 0) - 1; // n_pembeli negatif = hitungan percobaan gagal
      gagal.run(coba, coba <= -A.maksCobaPembeli ? nowMs : null, r.chain, r.ca);
      if (++kosong >= A.kosongBeruntunMaks) { logger.warn(`pra-pump: top trader GMGN kosong ${kosong}× beruntun — berhenti tick ini`); break; }
      continue;
    }
    kosong = 0;
    const w: WaktuRunner = { tLahir: r.t_lahir, tPumpMulai: r.t_pump_mulai, tPuncak: r.t_puncak };
    let n = 0;
    db.transaction(() => {
      for (const t of mentah) {
        const h = nilaiPembeli(t, r.chain, w, r.supply, r.creator);
        if (!h.ok) { hasil.dibuang++; continue; }
        const p = h.p;
        ins.run(r.chain, r.ca, p.wallet, p.tMasuk, p.tKeluar, p.menitRelatif, p.peran, p.mcMasuk, p.buyUsd, p.sellUsd, p.soldPct, p.profitUsd, p.tags.join(",") || null, p.funder, p.bahaya ? 1 : 0, p.alasanBahaya, nowMs);
        n++;
      }
      tandai.run(nowMs, n, r.chain, r.ca);
    })();
    hasil.runner++; hasil.pembeli += n;
    await jeda();
  }
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// 2b) PEMBELI dari TAPE GRATIS (28 Sep 2026, perintah P2 "perbanyak pemeriksaan … pakai sumber gratis/tape")
// ---------------------------------------------------------------------------------------------------------------------
// Top trader GMGN hanya 100 wallet per runner dan condong ke yang untung besar; wallet yang kita lacak (KOL degentape,
// whobought, rhtrenches, jalur cepat) dan SEMUA swap Robinhood (rh_swap) sudah terekam saat terjadi. Ukur 28 Sep di server
// (107 runner): +329 pembeli AWAL/PRA_PUMP baru; wallet ≥ 2 runner 29 → 83, wallet ≤ 15 mnt pra-pump di ≥ 3 runner 0 → 4.
// Baris tape masuk pump_pembeli dengan INSERT OR IGNORE (baris GMGN yang lebih kaya — funder, sold %, profit — tidak ditimpa),
// tag `tape:<sumber>`. Ambang kelas TIDAK berubah; buy_usd kosong (rh_swap ber-quote WETH) tercatat tapi bukan bukti.
export interface BeliTape { wallet: string; t: number; usd: number | null; mc: number | null; sumber: string }

/** Beli token `ca` di jendela [dari, sampai] dari semua tape (satu baris per wallet: beli pertama, USD dijumlah). */
export function beliTapeRunner(db: Database.Database, chain: string, ca: string, dari: number, sampai: number): BeliTape[] {
  const out: BeliTape[] = [];
  const dorong = (rows: Array<{ w: string | null; t: number | null; u: number | null; mc?: number | null }>, sumber: string) => {
    for (const r of rows) if (r.w && r.t) out.push({ wallet: normAlamat(chain, r.w), t: r.t, usd: r.u && r.u > 0 ? r.u : null, mc: r.mc && r.mc > 0 ? r.mc : null, sumber });
  };
  const caN = normAlamat(chain, ca);
  // idx_dt_tape_token_ts (token = kunciCa: EVM huruf kecil)
  dorong(db.prepare(`SELECT wallet_chain w, MIN(ts) t, SUM(usd) u, MIN(mcap) mc FROM dt_tape WHERE token = ? AND ts BETWEEN ? AND ? AND chain = ?
    AND side = 'buy' AND kind = 'swap' GROUP BY wallet_chain`).all(caN, dari, sampai, chain) as Array<{ w: string; t: number; u: number | null; mc: number | null }>, "dt_tape");
  // idx_wb_tape_token (chain, token_address, ts_ms); EVM bisa ber-checksum → idx_wb_tape_lower_token_address
  dorong((chain === "solana"
    ? db.prepare(`SELECT wallet w, MIN(ts_ms) t, SUM(usd) u FROM wb_tape WHERE chain = ? AND token_address = ? AND ts_ms BETWEEN ? AND ? AND side = 'BUY' GROUP BY wallet`).all(chain, ca, dari, sampai)
    : db.prepare(`SELECT wallet w, MIN(ts_ms) t, SUM(usd) u FROM wb_tape WHERE lower(token_address) = ? AND ts_ms BETWEEN ? AND ? AND chain = ? AND side = 'BUY' GROUP BY lower(wallet)`).all(caN, dari, sampai, chain)
  ) as Array<{ w: string; t: number; u: number | null }>, "wb_tape");
  if (chain === "robinhood") {
    // idx_rht_lower_token_ts / idx_rh_swap_token_pada (token rh_swap tersimpan huruf kecil)
    dorong(db.prepare(`SELECT lower(wallet) w, MIN(ts_ms) t, SUM(usd) u, MIN(mcap) mc FROM rh_tape WHERE lower(token) = ? AND ts_ms BETWEEN ? AND ? AND side = 'buy'
      GROUP BY lower(wallet)`).all(caN, dari, sampai) as Array<{ w: string; t: number; u: number | null; mc: number | null }>, "rh_tape");
    dorong(db.prepare(`SELECT lower(wallet) w, MIN(pada) t, SUM(usd) u FROM rh_swap WHERE token = ? AND pada BETWEEN ? AND ? AND arah = 1 AND wallet IS NOT NULL
      GROUP BY lower(wallet)`).all(caN, dari, sampai) as Array<{ w: string; t: number; u: number | null }>, "rh_swap");
  }
  // bsc_tape (bsctrenches, kolektor trenches-bsc): token bisa ber-checksum → lower(token); tabel kecil (1.739 baris, beku sejak
  // 19 Sep karena kolektor mati) — bila kolektor dinyalakan lagi dan tabel membesar, tambah indeks lower(token).
  if (chain === "bsc") dorong(db.prepare(`SELECT lower(wallet) w, MIN(ts_ms) t, SUM(usd) u, MIN(mcap) mc FROM bsc_tape WHERE lower(token) = ? AND ts_ms BETWEEN ? AND ? AND side = 'buy'
    GROUP BY lower(wallet)`).all(caN, dari, sampai) as Array<{ w: string; t: number; u: number | null; mc: number | null }>, "bsc_tape");
  // cepat_deteksi kecil (ribuan baris) — tanpa indeks token pun murah
  if (chain === "solana") dorong(db.prepare(`SELECT wallet w, MIN(COALESCE(waktu_blok, waktu_deteksi)) t, SUM(usd) u FROM cepat_deteksi WHERE token = ?
    AND COALESCE(waktu_blok, waktu_deteksi) BETWEEN ? AND ? GROUP BY wallet`).all(ca, dari, sampai) as Array<{ w: string; t: number; u: number | null }>, "cepat");
  // satu baris per wallet: beli paling awal; USD = jumlah sumber yang berbeda tidak dijumlah (sumber tumpang tindih) → ambil maks
  const per = new Map<string, BeliTape>();
  for (const b of out) {
    const x = per.get(b.wallet);
    if (!x) { per.set(b.wallet, { ...b }); continue; }
    if (b.t < x.t) { x.t = b.t; x.sumber = b.sumber; x.mc = b.mc ?? x.mc; }
    if ((b.usd ?? 0) > (x.usd ?? 0)) x.usd = b.usd;
  }
  return [...per.values()];
}

/** Langkah 2b: pembeli pra-pump dari tape untuk runner yang belum dicek tape (tanpa API). */
export async function pembeliTapeTick(nowMs: number, db: Database.Database = getDb()): Promise<{ runner: number; pembeli: number; praPump: number }> {
  const hasil = { runner: 0, pembeli: 0, praPump: 0 };
  const rows = db.prepare(`SELECT chain, ca, t_lahir, t_pump_mulai, t_puncak, supply, creator FROM pump_runner
    WHERE tape_dicek_pada IS NULL AND t_pump_mulai <= ? ORDER BY ${PRIORITAS_CHAIN}, t_pump_mulai DESC LIMIT ?`)
    .all(nowMs - A.tungguSesudahPumpMs, A.tapeRunnerPerTick) as Array<{ chain: string; ca: string; t_lahir: number | null; t_pump_mulai: number; t_puncak: number; supply: number | null; creator: string | null }>;
  const ins = db.prepare(`INSERT OR IGNORE INTO pump_pembeli (chain, ca, wallet, t_masuk, t_keluar, menit_relatif_pump, peran, mc_masuk, buy_usd, sell_usd, sold_pct, profit_usd, tags, funder, bahaya, alasan_bahaya, dicatat_pada)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, NULL, ?, NULL, 0, NULL, ?)`);
  const tandai = db.prepare("UPDATE pump_runner SET tape_dicek_pada = ? WHERE chain = ? AND ca = ?");
  for (const r of rows) {
    const w: WaktuRunner = { tLahir: r.t_lahir, tPumpMulai: r.t_pump_mulai, tPuncak: r.t_puncak };
    const beli = beliTapeRunner(db, r.chain, r.ca, r.t_pump_mulai - A.tapeSebelumPumpMs, r.t_puncak);
    const cr = r.creator ? normAlamat(r.chain, r.creator) : null;
    db.transaction(() => {
      for (const b of beli) {
        if (cr && b.wallet === cr) continue; // dev
        const peran = peranPembeli(b.t, w);
        if (!peran) continue;
        if (ins.run(r.chain, r.ca, b.wallet, b.t, (b.t - r.t_pump_mulai) / MENIT, peran, b.mc, b.usd, `tape:${b.sumber}`, nowMs).changes > 0) {
          hasil.pembeli++;
          if (peran === "AWAL" || peran === "PRA_PUMP") hasil.praPump++;
        }
      }
      tandai.run(nowMs, r.chain, r.ca);
    })();
    hasil.runner++;
    await jeda();
  }
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// 3) PERCOBAAN (penyebut)
// ---------------------------------------------------------------------------------------------------------------------
export interface BeliTerlihat { chain: string; ca: string; t: number; sumber: string }

/** Beli token oleh satu wallet dari sumber TANPA BIAYA (semua query berindeks: lihat komentar per sumber). */
export function beliDariSumber(db: Database.Database, chain: string, wallet: string, handle: string | null, sejak: number): BeliTerlihat[] {
  const out: BeliTerlihat[] = [];
  const dorong = (rows: Array<{ ca: string | null; t: number | null; chain?: string | null }>, sumber: string) => {
    for (const r of rows) if (r.ca && r.t) { const ch = r.chain ?? chain; if (ch === chain) out.push({ chain, ca: normAlamat(chain, r.ca), t: r.t, sumber }); }
  };
  // rh_tape: idx_rh_tape_lower_wallet (lower(wallet), ts_ms)
  if (chain === "robinhood") dorong(db.prepare("SELECT lower(token) ca, MIN(ts_ms) t FROM rh_tape WHERE lower(wallet) = ? AND ts_ms >= ? AND side = 'buy' GROUP BY lower(token)").all(wallet.toLowerCase(), sejak) as Array<{ ca: string; t: number }>, "rh_tape");
  // dt_tape: idx_dt_tape_wallet_ts (wallet_chain, ts)
  dorong(db.prepare("SELECT token ca, MIN(ts) t, chain FROM dt_tape WHERE wallet_chain = ? AND ts >= ? AND side = 'buy' AND kind = 'swap' GROUP BY chain, token").all(wallet, sejak) as Array<{ ca: string; t: number; chain: string }>, "dt_tape");
  // wb_tape: idx_wb_tape_wallet (chain, wallet) — DIPAKSA (4 Okt 2026). Tanpa statistik ANALYZE, perencana memilih
  // idx_wb_tape_token (chain, token_address>NULL) karena sekaligus memenuhi GROUP BY → memindai SELURUH tape satu chain
  // (10–20 dtk event loop berhenti per wallet di job pra-pump; diukur 18 dtk vs 41 ms dengan indeks wallet).
  dorong(db.prepare("SELECT token_address ca, MIN(ts_ms) t FROM wb_tape INDEXED BY idx_wb_tape_wallet WHERE chain = ? AND wallet = ? AND +ts_ms >= ? AND side = 'BUY' AND token_address IS NOT NULL GROUP BY token_address").all(chain, wallet, sejak) as Array<{ ca: string; t: number }>, "wb_tape");
  // cepat_deteksi: idx_cepat_deteksi_wallet (migrasi 145)
  if (chain === "solana") dorong(db.prepare("SELECT token ca, MIN(COALESCE(waktu_blok, waktu_deteksi)) t FROM cepat_deteksi WHERE wallet = ? AND COALESCE(waktu_blok, waktu_deteksi) >= ? GROUP BY token").all(wallet, sejak) as Array<{ ca: string; t: number }>, "cepat");
  // kol_alert via handle: idx_kol_alert_handle
  if (handle) dorong(db.prepare("SELECT ca, MIN(pada) t, chain FROM kol_alert WHERE handle = ? AND arah = 'beli' AND pada >= ? AND ca IS NOT NULL GROUP BY chain, ca").all(handle, sejak) as Array<{ ca: string; t: number; chain: string | null }>, "kol_alert");
  // buku_call_wallet: idx_bcw_wallet (wallet, peran)
  dorong(db.prepare("SELECT ca, MIN(mulai_pegang) t, chain FROM buku_call_wallet WHERE wallet = ? AND mulai_pegang >= ? GROUP BY chain, ca").all(wallet, sejak) as Array<{ ca: string; t: number; chain: string }>, "buku_call_wallet");
  // wallet_play (top trader token yang pernah dicek): idx_wallet_play_wallet (chain, wallet, last_seen)
  dorong((db.prepare(`SELECT t.address ca, MIN(COALESCE(wp.pegang_sejak * 1000, wp.first_seen)) t FROM wallet_play wp JOIN tokens t ON t.id = wp.token_id
    WHERE wp.chain = ? AND wp.wallet = ? AND wp.last_seen >= ? GROUP BY wp.token_id`).all(chain, wallet, sejak) as Array<{ ca: string; t: number }>), "wallet_play");
  // beli pertama per token
  const per = new Map<string, BeliTerlihat>();
  for (const b of out) { const x = per.get(b.ca); if (!x || b.t < x.t) per.set(b.ca, b); }
  return [...per.values()];
}

function handleWallet(db: Database.Database, chain: string, wallet: string): string | null {
  const f = db.prepare("SELECT handle FROM fomo_wallet WHERE chain = ? AND wallet = ? ORDER BY hits DESC LIMIT 1").get(chain, wallet) as { handle: string } | undefined;
  if (f?.handle) return f.handle;
  const d = db.prepare("SELECT handle FROM dt_tape WHERE wallet_chain = ? AND handle IS NOT NULL LIMIT 1").get(wallet) as { handle: string } | undefined;
  if (d?.handle) return d.handle;
  if (chain === "robinhood") {
    const r = db.prepare("SELECT handle FROM rh_tape WHERE lower(wallet) = ? AND handle IS NOT NULL LIMIT 1").get(wallet.toLowerCase()) as { handle: string } | undefined;
    if (r?.handle) return r.handle;
  }
  // "+handle": cegah SQLite memilih idx_wb_tape_handle (pindai semua baris Solana, 1,4 dtk/panggilan, 25 Sep) → pakai idx_wb_tape_wallet
  const w = db.prepare("SELECT handle FROM wb_tape WHERE chain = ? AND wallet = ? AND +handle IS NOT NULL LIMIT 1").get(chain, wallet) as { handle: string } | undefined;
  return w?.handle ?? null;
}

/** Nilai ulang percobaan TUNGGU satu wallet (token_snapshots + pump_runner; tanpa API). */
function nilaiPercobaanWallet(db: Database.Database, chain: string, wallet: string, nowMs: number): number {
  // 27 Sep 2026: yang SUDAH MATANG (≥ 24 j) dulu, terlama duluan — dulu terbaru duluan sehingga dompet yang terus membeli selalu
  // memenuhi jatah dengan percobaan belum matang dan 3.604 percobaan lama tidak pernah dinilai (skor dompet belajar lambat).
  const rows = db.prepare("SELECT ca, t_beli FROM dompet_percobaan WHERE chain = ? AND wallet = ? AND hasil = 'TUNGGU' ORDER BY CASE WHEN t_beli <= ? THEN 0 ELSE 1 END, t_beli ASC LIMIT ?")
    .all(chain, wallet, nowMs - A.jendelaRunnerMs, A.maksPercobaanPerWallet) as Array<{ ca: string; t_beli: number }>;
  const runner = db.prepare("SELECT t_pump_mulai, puncak_x FROM pump_runner WHERE chain = ? AND ca = ?");
  const upd = db.prepare("UPDATE dompet_percobaan SET hasil = ?, puncak_x = ?, dinilai_pada = ? WHERE chain = ? AND wallet = ? AND ca = ?");
  let n = 0;
  for (const r of rows) {
    const rn = runner.get(chain, r.ca) as { t_pump_mulai: number; puncak_x: number } | undefined;
    const id = tokenId(db, chain, r.ca);
    const deret = id === null ? [] : deretHarga(db, id, r.t_beli - A.hargaSebelumMaksMs, r.t_beli + A.jendelaRunnerMs);
    const l = labelPercobaan(r.t_beli, deret, nowMs, rn ? { tPumpMulai: rn.t_pump_mulai, puncakX: rn.puncak_x } : null);
    upd.run(l.hasil, l.puncakX, nowMs, chain, wallet, r.ca);
    n++;
  }
  return n;
}

/** Kandidat penyebut: wallet dengan AWAL/PRA_PUMP SAH di ≥ 2 runner — jendela pump − 60 … pump − 2 mnt (baris AWAL lama
 *  tanpa batas bawah tersaring oleh menit_relatif_pump), beli nyata (buy_usd > 0), bukan akun non-trader. */
function kandidatPenyebut(db: Database.Database): Array<{ chain: string; wallet: string; n: number }> {
  const rows = db.prepare(`SELECT chain, wallet, buy_usd, tags FROM pump_pembeli WHERE peran IN ('AWAL','PRA_PUMP') AND menit_relatif_pump >= ? AND buy_usd > 0`)
    .all(-A.praMaksMenit) as Array<{ chain: string; wallet: string; buy_usd: number | null; tags: string | null }>;
  const hit = new Map<string, { chain: string; wallet: string; n: number }>();
  for (const r of rows) {
    if (!buktiBeliSah(r.buy_usd, r.tags)) continue;
    const k = `${r.chain}|${r.wallet}`;
    const x = hit.get(k) ?? { chain: r.chain, wallet: r.wallet, n: 0 };
    x.n++; hit.set(k, x);
  }
  return [...hit.values()].filter((x) => x.n >= A.alphaMinRunner).sort((a, b) => b.n - a.n);
}

export async function percobaanTick(nowMs: number, deps: DepsPraPump | null, db: Database.Database = getDb()): Promise<{ kandidat: number; disegarkan: number; percobaanBaru: number; dinilai: number; aktivitas: number }> {
  const hasil = { kandidat: 0, disegarkan: 0, percobaanBaru: 0, dinilai: 0, aktivitas: 0 };
  const kand = kandidatPenyebut(db);
  hasil.kandidat = kand.length;
  const segar = kvGetJson<Record<string, number>>("pra_pump_penyebut_segar", {});
  for (const k of Object.keys(segar)) if (nowMs - segar[k]! > 7 * HARI) delete segar[k];
  const jatuh = kand.filter((k) => nowMs - (segar[`${k.chain}|${k.wallet}`] ?? 0) >= A.segarkanPercobaanMs).slice(0, A.maksKandidatPerTick);
  const insRunner = db.prepare(`INSERT INTO dompet_percobaan (chain, wallet, ca, t_beli, sumber, hasil, puncak_x, dinilai_pada) VALUES (?, ?, ?, ?, 'runner', 'HIT', ?, ?)
    ON CONFLICT(chain, wallet, ca) DO UPDATE SET hasil = 'HIT', sumber = 'runner', puncak_x = excluded.puncak_x, t_beli = MIN(t_beli, excluded.t_beli), dinilai_pada = excluded.dinilai_pada`);
  const insLain = db.prepare("INSERT OR IGNORE INTO dompet_percobaan (chain, wallet, ca, t_beli, sumber, hasil, puncak_x, dinilai_pada) VALUES (?, ?, ?, ?, ?, 'TUNGGU', NULL, ?)");
  // aktivitas GMGN (opsional, ≤ 20 wallet/hari, kandidat teratas = urutan n DESC)
  const hariIni = new Date(nowMs + 7 * JAM).toISOString().slice(0, 10);
  const akt = kvGetJson<{ hari: string; n: number }>("pra_pump_aktivitas_hari", { hari: hariIni, n: 0 });
  if (akt.hari !== hariIni) { akt.hari = hariIni; akt.n = 0; }
  for (let i = 0; i < jatuh.length; i++) {
    const k = jatuh[i]!;
    const handle = handleWallet(db, k.chain, k.wallet);
    // HIT runner hanya dari beli nyata (buy_usd > 0): pegang lewat transfer/vault bukan bukti
    const runnerRows = (db.prepare(`SELECT pp.ca, pp.t_masuk, pp.buy_usd, pp.tags, r.puncak_x FROM pump_pembeli pp JOIN pump_runner r ON r.chain = pp.chain AND r.ca = pp.ca
      WHERE pp.chain = ? AND pp.wallet = ? AND pp.peran IN ('AWAL','PRA_PUMP','DINI')`).all(k.chain, k.wallet) as Array<{ ca: string; t_masuk: number | null; buy_usd: number | null; tags: string | null; puncak_x: number }>)
      .filter((r) => buktiBeliSah(r.buy_usd, r.tags));
    const beli = beliDariSumber(db, k.chain, k.wallet, handle, nowMs - A.lookbackPercobaanMs);
    let tambahan: BeliTerlihat[] = [];
    if (deps?.ambilAktivitasWallet && akt.n < A.maksAktivitasPerHari && deps.bolehPanggil()) {
      akt.n++; hasil.aktivitas++;
      try { tambahan = (await deps.ambilAktivitasWallet(k.chain as Chain, k.wallet)).map((x) => ({ chain: k.chain, ca: normAlamat(k.chain, x.ca), t: x.ts, sumber: "gmgn_aktivitas" })); }
      catch (err) { logger.debug({ err: String(err) }, "pra-pump: aktivitas wallet gagal"); }
    }
    db.transaction(() => {
      for (const r of runnerRows) insRunner.run(k.chain, k.wallet, r.ca, r.t_masuk ?? nowMs, r.puncak_x, nowMs);
      for (const b of [...beli, ...tambahan]) hasil.percobaanBaru += insLain.run(k.chain, k.wallet, b.ca, b.t, b.sumber, nowMs).changes;
    })();
    hasil.dinilai += nilaiPercobaanWallet(db, k.chain, k.wallet, nowMs);
    segar[`${k.chain}|${k.wallet}`] = nowMs;
    hasil.disegarkan++;
    // tiap wallet (bukan tiap 5): satu wallet aktif = kueri dt_tape per wallet 1,5–2 dtk dingin (4 Okt 2026, lag event loop)
    await jeda();
  }
  kvSetJson("pra_pump_penyebut_segar", segar);
  kvSetJson("pra_pump_aktivitas_hari", akt);
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// 4) SKOR & KELAS
// ---------------------------------------------------------------------------------------------------------------------
/**
 * Laju HIT acuan populasi. v2 (riset 25 Sep): TIDAK dari wallet_play/gmgn_aktivitas — baris itu berasal dari daftar top
 * trader/holder GMGN yang condong ke token yang sudah naik (pPop tercatat 0,20; Sol 31 %, RH 15 %), jadi acuan kelas ALPHA
 * ikut menggelembung. Hanya percobaan dari sumber tape/on-chain yang merekam beli saat terjadi (rh_tape, dt_tape, wb_tape,
 * cepat) yang dipakai. Bila sampel tape < 200 (hari ini: Solana tak punya sumber tak bias, mikro_wallet RH/BSC berhenti
 * 22 Sep), pakai konstanta pPopBawaan 0,10 — dekat laju ≥ 5× tak bias dari data mikro (RH 8,1 %, tape KOL Sol 8,5 %; BSC
 * 18,6 %). Dijepit 0,02–0,30.
 */
export function pPopulasi(db: Database.Database = getDb(), a = A): number {
  const ph = a.pPopSumber.map(() => "?").join(",");
  const r = db.prepare(`SELECT SUM(hasil = 'HIT') h, COUNT(*) n FROM dompet_percobaan WHERE hasil IN ('HIT','MISS') AND sumber IN (${ph})`).get(...a.pPopSumber) as { h: number | null; n: number };
  const p = r.n >= a.pPopMinSampel ? (r.h ?? 0) / r.n : a.pPopBawaan;
  return Math.min(a.pPopMaks, Math.max(a.pPopMin, p));
}

export interface BarisSkor {
  chain: string; wallet: string; kelas: KelasDompet; flags: KelasDompet[]; skor: number; skorBawah: number; alpha: number; beta: number;
  hitN: number; trialN: number; nEff: number; nPra15: number; nAwalPra: number; nBahaya: number; buyUsdMedian: number | null;
  holdMedianMenit: number | null; handle: string | null; funder: string | null; alasan: string;
}

/** Fitur & skor satu wallet dari DB (pump_pembeli, dompet_percobaan, wallet_profil_snapshot, peta handle). */
export function hitungSkorWallet(db: Database.Database, chain: string, wallet: string, pPop: number, nowMs: number): BarisSkor {
  const pr = db.prepare(`SELECT pp.peran, pp.menit_relatif_pump rel, pp.buy_usd, pp.t_masuk, pp.t_keluar, pp.bahaya, pp.alasan_bahaya, pp.funder, pp.tags,
    r.t_pump_mulai, r.t_lahir, r.t_puncak
    FROM pump_pembeli pp JOIN pump_runner r ON r.chain = pp.chain AND r.ca = pp.ca WHERE pp.chain = ? AND pp.wallet = ?`).all(chain, wallet) as Array<{
    peran: Peran; rel: number | null; buy_usd: number | null; t_masuk: number | null; t_keluar: number | null; bahaya: number; alasan_bahaya: string | null;
    funder: string | null; tags: string | null; t_pump_mulai: number; t_lahir: number | null; t_puncak: number }>;
  // Bukti AWAL/PRA_PUMP (ALPHA/INSIDER): peran dihitung ULANG dengan aturan kini (baris lama tercatat dengan AWAL tanpa batas
  // bawah), hanya beli nyata (buy_usd > 0) dan bukan akun non-trader. Baris lain tetap dipakai untuk hold/PAUS/BAHAYA.
  const peranKini = (x: (typeof pr)[number]): Peran | null => (x.t_masuk !== null ? peranPembeli(x.t_masuk, { tLahir: x.t_lahir, tPumpMulai: x.t_pump_mulai, tPuncak: x.t_puncak }) : x.peran);
  const baru = pr.filter((x) => nowMs - x.t_pump_mulai <= A.jendelaFiturMs && buktiBeliSah(x.buy_usd, x.tags))
    .map((x) => ({ ...x, peran: peranKini(x) }));
  const nPra15 = baru.filter((x) => (x.peran === "PRA_PUMP" || x.peran === "AWAL") && x.rel !== null && x.rel >= -A.pra15Menit && x.rel <= -A.praMinMenit).length;
  const nAwalPra = baru.filter((x) => x.peran === "PRA_PUMP" || x.peran === "AWAL").length;
  const nBahaya = pr.filter((x) => x.bahaya).length;
  const devLinked = pr.some((x) => x.bahaya && (x.alasan_bahaya ?? "").includes("dev-linked"));
  const bukti = (db.prepare("SELECT t_beli, hasil FROM dompet_percobaan WHERE chain = ? AND wallet = ? AND hasil IN ('HIT','MISS')").all(chain, wallet) as Array<{ t_beli: number; hasil: string }>)
    .map((b) => ({ ts: b.t_beli, hit: b.hasil === "HIT" }));
  const beta = skorBeta(bukti, nowMs, priorDariPop(pPop));
  const wps = db.prepare("SELECT hold_median_menit h FROM wallet_profil_snapshot WHERE chain = ? AND wallet = ? ORDER BY as_of DESC LIMIT 1").get(chain, wallet) as { h: number | null } | undefined;
  const holds = pr.filter((x) => x.t_masuk).map((x) => ((x.t_keluar ?? nowMs) - x.t_masuk!) / MENIT);
  const holdMedianMenit = wps?.h ?? (holds.length >= 2 ? median(holds) : null);
  const handle = handleWallet(db, chain, wallet);
  const fc = new Map<string, number>();
  for (const x of pr) if (x.funder) fc.set(x.funder, (fc.get(x.funder) ?? 0) + 1);
  const funder = [...fc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const buyUsdMedian = median(pr.map((x) => x.buy_usd).filter((v): v is number => v !== null && v > 0));
  const k = tentukanKelas({ beta, nPra15, nAwalPra, nBahaya, devLinked, buyUsdMedian, holdMedianMenit, handle }, pPop);
  return {
    chain, wallet, kelas: k.kelas, flags: k.flags, skor: beta.mean, skorBawah: beta.bawah, alpha: beta.alpha, beta: beta.beta,
    hitN: beta.hitN, trialN: beta.trialN, nEff: beta.nEff, nPra15, nAwalPra, nBahaya, buyUsdMedian, holdMedianMenit, handle, funder, alasan: k.alasan,
  };
}

/** Simpan skor + riwayat (baris riwayat hanya bila kelas berubah / skor bergeser ≥ 0,05 / baru). Kembalikan arah. */
export function simpanSkor(db: Database.Database, s: BarisSkor, nowMs: number): "baru" | "naik" | "turun" | "tetap" | null {
  const lama = db.prepare("SELECT kelas, skor FROM dompet_skor WHERE chain = ? AND wallet = ?").get(s.chain, s.wallet) as { kelas: KelasDompet; skor: number | null } | undefined;
  db.prepare(`INSERT OR REPLACE INTO dompet_skor (chain, wallet, kelas, flags, skor, skor_bawah, alpha, beta, hit_n, trial_n, n_eff, n_pra15, n_awal_pra, n_bahaya, buy_usd_median, hold_median_menit, handle, funder, alasan, as_of)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(s.chain, s.wallet, s.kelas, s.flags.join(",") || null, s.skor, s.skorBawah, s.alpha, s.beta, s.hitN, s.trialN, s.nEff, s.nPra15, s.nAwalPra, s.nBahaya, s.buyUsdMedian, s.holdMedianMenit, s.handle, s.funder, s.alasan, nowMs);
  const arah = arahKelas(lama?.kelas ?? null, s.kelas);
  const geser = lama ? Math.abs((lama.skor ?? 0) - s.skor) >= A.riwayatDeltaSkor : true;
  if (arah === "tetap" && lama?.kelas === s.kelas && !geser) return null;
  const teks = arah === "baru" ? `dinilai pertama: ${s.kelas} karena ${s.alasan}`
    : lama!.kelas !== s.kelas ? `${arah === "naik" ? "dinaikkan" : arah === "turun" ? "diturunkan" : "dipindah"} ${lama!.kelas} → ${s.kelas} karena ${s.alasan}`
      : `skor ${(lama!.skor ?? 0).toFixed(2)} → ${s.skor.toFixed(2)} (${s.alasan})`;
  db.prepare("INSERT OR REPLACE INTO dompet_skor_riwayat (chain, wallet, as_of, kelas, kelas_lama, skor, hit_n, trial_n, arah, alasan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(s.chain, s.wallet, nowMs, s.kelas, lama?.kelas ?? null, s.skor, s.hitN, s.trialN, lama && lama.kelas === s.kelas ? "tetap" : arah, teks.slice(0, 500));
  return lama && lama.kelas === s.kelas ? "tetap" : arah;
}

export async function skorTick(nowMs: number, db: Database.Database = getDb()): Promise<{ dinilai: number; naik: number; turun: number; baru: number; pPop: number }> {
  const hasil = { dinilai: 0, naik: 0, turun: 0, baru: 0, pPop: pPopulasi(db) };
  const kand = db.prepare(`SELECT chain, wallet FROM pump_pembeli GROUP BY chain, wallet HAVING COUNT(*) >= 2 OR SUM(bahaya) > 0`).all() as Array<{ chain: string; wallet: string }>;
  for (let i = 0; i < kand.length; i++) {
    if (i > 0 && i % 50 === 0) await jeda();
    const k = kand[i]!;
    const s = hitungSkorWallet(db, k.chain, k.wallet, hasil.pPop, nowMs);
    const arah = simpanSkor(db, s, nowMs);
    hasil.dinilai++;
    if (arah === "naik") hasil.naik++; else if (arah === "turun") hasil.turun++; else if (arah === "baru") hasil.baru++;
  }
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// 5) KEJUJURAN KOL
// ---------------------------------------------------------------------------------------------------------------------
function walletHandle(db: Database.Database, handle: string, chain: string): string[] {
  const w = new Set<string>();
  for (const r of db.prepare("SELECT wallet FROM fomo_wallet WHERE handle = ? AND chain = ?").all(handle, chain) as Array<{ wallet: string }>) w.add(normAlamat(chain, r.wallet));
  // 5 Okt 2026: 300 baris terbaru lewat indeks (handle, ts DESC), bukan DISTINCT atas semua baris handle (SQL LAMBAT di log server)
  const dariTape = new Set<string>();
  for (const r of db.prepare("SELECT wallet_chain w FROM dt_tape WHERE handle = ? AND chain = ? AND wallet_chain IS NOT NULL ORDER BY ts DESC LIMIT 300").all(handle, chain) as Array<{ w: string }>) { if (dariTape.size >= 5) break; dariTape.add(normAlamat(chain, r.w)); }
  for (const x of dariTape) w.add(x);
  return [...w];
}

/** Jual wallet terpetakan & pengikut yang membeli dalam jendela posting (sumber berindeks). */
function jualDanPengikut(db: Database.Database, handle: string, chain: string, ca: string, wallets: string[], tPost: number): { jual: number[]; beliSebelum: number | null; pengikut: number } {
  const akhir = tPost + A.jujurJendelaMs;
  const caN = normAlamat(chain, ca);
  const jual: number[] = [];
  let beliMin: number | null = null;
  const minBeli = (t: number | null | undefined) => { if (t && (beliMin === null || t < beliMin)) beliMin = t; };
  for (const r of db.prepare("SELECT pada FROM kol_alert WHERE handle = ? AND arah = 'jual' AND ca = ? AND pada > ? AND pada <= ?").all(handle, ca, tPost, akhir) as Array<{ pada: number }>) jual.push(r.pada);
  const set = new Set(wallets);
  for (const w of wallets) {
    for (const r of db.prepare("SELECT ts, side FROM dt_tape WHERE wallet_chain = ? AND token = ? AND ts <= ? AND kind = 'swap'").all(w, caN, akhir) as Array<{ ts: number; side: string }>) {
      if (r.side === "sell" && r.ts > tPost) jual.push(r.ts); else if (r.side === "buy") minBeli(r.ts);
    }
    if (chain === "robinhood") for (const r of db.prepare("SELECT ts_ms ts, side FROM rh_tape WHERE lower(wallet) = ? AND lower(token) = ? AND ts_ms <= ?").all(w.toLowerCase(), caN.toLowerCase(), akhir) as Array<{ ts: number; side: string }>) {
      if (r.side === "sell" && r.ts > tPost) jual.push(r.ts); else if (r.side === "buy") minBeli(r.ts);
    }
    for (const r of db.prepare("SELECT ts_ms ts, side FROM wb_tape WHERE chain = ? AND wallet = ? AND token_address = ? AND ts_ms <= ?").all(chain, w, caN, akhir) as Array<{ ts: number; side: string }>) {
      if (r.side === "SELL" && r.ts > tPost) jual.push(r.ts); else if (r.side === "BUY") minBeli(r.ts);
    }
  }
  const pengikut = new Set<string>();
  for (const r of db.prepare("SELECT wallet_chain w FROM dt_tape WHERE token = ? AND ts > ? AND ts <= ? AND side = 'buy' AND kind = 'swap'").all(caN, tPost, akhir) as Array<{ w: string | null }>) if (r.w && !set.has(normAlamat(chain, r.w))) pengikut.add(normAlamat(chain, r.w));
  if (chain === "robinhood") for (const r of db.prepare("SELECT wallet w FROM rh_tape WHERE lower(token) = ? AND ts_ms > ? AND ts_ms <= ? AND side = 'buy'").all(caN.toLowerCase(), tPost, akhir) as Array<{ w: string | null }>) if (r.w && !set.has(normAlamat(chain, r.w))) pengikut.add(normAlamat(chain, r.w));
  for (const r of db.prepare("SELECT wallet w FROM wb_tape WHERE chain = ? AND token_address = ? AND ts_ms > ? AND ts_ms <= ? AND side = 'BUY'").all(chain, caN, tPost, akhir) as Array<{ w: string | null }>) if (r.w && !set.has(normAlamat(chain, r.w))) pengikut.add(normAlamat(chain, r.w));
  for (const r of db.prepare("SELECT handle h FROM kol_alert WHERE ca = ? AND arah = 'beli' AND pada > ? AND pada <= ? AND handle != ?").all(ca, tPost, akhir, handle) as Array<{ h: string }>) pengikut.add(`@${r.h}`);
  return { jual, beliSebelum: beliMin, pengikut: pengikut.size };
}

/** Skor kejujuran handle: Beta(1 + jujur, 1 + merah) berpeluruhan → rata porsi posting jujur. */
export function skorKejujuran(posting: Array<{ ts: number; merah: boolean }>, nowMs: number): HasilBeta {
  return skorBeta(posting.map((p) => ({ ts: p.ts, hit: !p.merah })), nowMs, { a0: 1, b0: 1 });
}

export async function kejujuranTick(nowMs: number, db: Database.Database = getDb()): Promise<{ posting: number; merah: number; handle: number }> {
  const hasil = { posting: 0, merah: 0, handle: 0 };
  const batas = nowMs - A.jujurJendelaMs;
  let kursor = kvGetJson<number | null>("pra_pump_kursor_kejujuran", null);
  if (kursor === null) {
    // mulai 3 hari ke belakang (sekali) — kol_alert kecil, berindeks pada
    kursor = ((db.prepare("SELECT MIN(id) m FROM kol_alert WHERE pada >= ?").get(nowMs - 3 * HARI) as { m: number | null }).m ?? 1) - 1;
  }
  const rows = db.prepare("SELECT id, pada, handle, chain, ca FROM kol_alert WHERE id > ? AND arah = 'beli' AND ca IS NOT NULL ORDER BY id LIMIT ?")
    .all(kursor, A.maksPostingPerTick) as Array<{ id: number; pada: number; handle: string; chain: string | null; ca: string }>;
  const sudah = db.prepare("SELECT 1 FROM kol_kejujuran WHERE handle = ? AND chain = ? AND ca = ?");
  const ins = db.prepare(`INSERT OR IGNORE INTO kol_kejujuran (handle, chain, ca, t_posting, sumber_posting, t_beli_pertama, t_jual_pertama, menit_jual, pengikut_beli_n, merah, dicatat_pada)
    VALUES (?, ?, ?, ?, 'kol_alert', ?, ?, ?, ?, ?, ?)`);
  const disentuh = new Set<string>();
  const cacheWallet = new Map<string, string[]>();
  let kursorBaru = kursor;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.pada > batas) break; // jendela 60 mnt belum selesai — lanjut tick berikutnya
    kursorBaru = r.id;
    const chain = r.chain ?? (r.ca.startsWith("0x") ? null : "solana");
    if (!chain) continue;
    const ca = normAlamat(chain, r.ca);
    if (sudah.get(r.handle, chain, ca)) continue;
    const kunci = `${r.handle}|${chain}`;
    if (!cacheWallet.has(kunci)) cacheWallet.set(kunci, walletHandle(db, r.handle, chain));
    const ws = cacheWallet.get(kunci)!;
    if (!ws.length) continue;
    const jp = jualDanPengikut(db, r.handle, chain, r.ca, ws, r.pada);
    const n = nilaiKejujuran({ tPosting: r.pada, jual: jp.jual, pengikutN: jp.pengikut });
    ins.run(r.handle, chain, ca, r.pada, jp.beliSebelum, n.tJual, n.menitJual, jp.pengikut, n.merah ? 1 : 0, nowMs);
    hasil.posting++; if (n.merah) hasil.merah++;
    disentuh.add(r.handle);
    if (i % 50 === 49) await jeda();
  }
  kvSetJson("pra_pump_kursor_kejujuran", kursorBaru);
  for (const h of disentuh) {
    const p = (db.prepare("SELECT t_posting ts, merah FROM kol_kejujuran WHERE handle = ?").all(h) as Array<{ ts: number; merah: number }>).map((x) => ({ ts: x.ts, merah: !!x.merah }));
    const s = skorKejujuran(p, nowMs);
    const lama = db.prepare("SELECT skor FROM kol_kejujuran_riwayat WHERE handle = ? ORDER BY as_of DESC LIMIT 1").get(h) as { skor: number } | undefined;
    if (lama && Math.abs(lama.skor - s.mean) < A.riwayatDeltaSkor) continue;
    const nMerah = p.filter((x) => x.merah).length;
    db.prepare("INSERT OR REPLACE INTO kol_kejujuran_riwayat (handle, as_of, n, n_merah, skor, alasan) VALUES (?, ?, ?, ?, ?, ?)")
      .run(h, nowMs, p.length, nMerah, s.mean, `${nMerah}/${p.length} posting merah (jual ≤ 60 mnt sesudah posting saat pengikut beli)${lama ? `; skor ${lama.skor.toFixed(2)} → ${s.mean.toFixed(2)}` : ""}`);
    hasil.handle++;
  }
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// JOB pra-pump
// ---------------------------------------------------------------------------------------------------------------------
async function depsAsli(): Promise<DepsPraPump> {
  const [{ fetchTopTradersMentah, kunciOpenApi, rankDitahan }, { isHostBanned }, { dataGmgnDitahan }] = await Promise.all([
    import("../collectors/gmgnOpen.js"), import("../util/http.js"), import("../util/jalurLive.js"),
  ]);
  return {
    ambilTopTraders: (chain, ca, limit) => fetchTopTradersMentah(chain, ca, limit),
    bolehPanggil: () => !!kunciOpenApi() && !isHostBanned("openapi.gmgn.ai") && !rankDitahan() && !dataGmgnDitahan(),
  };
}

export interface HasilPraPump {
  runner: Awaited<ReturnType<typeof deteksiRunnerTick>>; pembeli: Awaited<ReturnType<typeof pembeliTick>>; tape: Awaited<ReturnType<typeof pembeliTapeTick>>;
  percobaan: Awaited<ReturnType<typeof percobaanTick>>; skor: Awaited<ReturnType<typeof skorTick>>; kejujuran: Awaited<ReturnType<typeof kejujuranTick>>;
}

/** Job `pra-pump` (tiap 30 mnt, berat). Tiap langkah terisolasi (gagal satu tidak menghentikan yang lain). */
export async function praPumpTick(nowMs = Date.now(), deps?: DepsPraPump): Promise<HasilPraPump | null> {
  if (!PRA_PUMP_AKTIF) return null;
  const db = getDb();
  const d = deps ?? (await depsAsli());
  const anggaran = new AnggaranApi(A.maksPanggilanPerTick);
  const aman = async <T>(nama: string, f: () => Promise<T>, kosong: T): Promise<T> => {
    try { return await f(); } catch (err) { logger.warn({ err: String(err) }, `pra-pump: langkah ${nama} gagal`); return kosong; }
  };
  const runner = await aman("runner", () => deteksiRunnerTick(nowMs, db), { dipindai: 0, runnerBaru: 0, diperbarui: 0 });
  const pembeli = await aman("pembeli", () => pembeliTick(nowMs, d, anggaran, db), { runner: 0, pembeli: 0, dibuang: 0, panggilan: 0 });
  const tape = await aman("tape", () => pembeliTapeTick(nowMs, db), { runner: 0, pembeli: 0, praPump: 0 });
  const percobaan = await aman("percobaan", () => percobaanTick(nowMs, d, db), { kandidat: 0, disegarkan: 0, percobaanBaru: 0, dinilai: 0, aktivitas: 0 });
  const skor = await aman("skor", () => skorTick(nowMs, db), { dinilai: 0, naik: 0, turun: 0, baru: 0, pPop: A.pPopBawaan });
  const kejujuran = await aman("kejujuran", () => kejujuranTick(nowMs, db), { posting: 0, merah: 0, handle: 0 });
  logger.info({ runnerBaru: runner.runnerBaru, pembeli: pembeli.pembeli, panggilan: pembeli.panggilan, tapePembeli: tape.pembeli, tapePra: tape.praPump, penyebut: percobaan.percobaanBaru, skor: skor.dinilai, naik: skor.naik, turun: skor.turun, merah: kejujuran.merah }, "pra-pump");
  return { runner, pembeli, tape, percobaan, skor, kejujuran };
}

// ---------------------------------------------------------------------------------------------------------------------
// KELUARAN untuk modul lain
// ---------------------------------------------------------------------------------------------------------------------
/**
 * GERBANG KUALITAS DOMPET PRA-PUMP (3 Okt 2026, temuan peninjau P1 — satu sumber kualitas): kelas INSIDER/ALPHA dan pembeli-dasar
 * berulang = STATISTIK "beli sebelum pump", bukan bukti untung. Dulu digerbang dompet_pnl (PnL 30 hari GMGN wallet_stats: bisa
 * menggelembung, ikut menghitung jual token hasil transfer, tidak per chain). Kini: vonis NILAI-POSISI-1 UNTUNG yang belum kedaluwarsa
 * DI CHAIN ITU (nilaiDompetChain.penilaianDompet). Belum dinilai = TIDAK lolos (wallet ini diantrekan job nilai-dompet-chain).
 */
export function penilaianPraPump(chain: string, wallet: string, db?: Database.Database): PenilaianDompet {
  return penilaianDompet(chain, normAlamat(chain, wallet), db);
}
/** = penilaianPraPump(...).bagus tanpa membaca kontrak (dipanggil per wallet INSIDER/ALPHA tiap menit). */
export const lolosKualitas = (chain: string, wallet: string, db?: Database.Database): boolean => bagusDompetChain(chain, normAlamat(chain, wallet), db);

export interface InfoKelasDompet { kelas: KelasDompet; flags: KelasDompet[]; skor: number | null; hitN: number | null; trialN: number | null; funder: string | null; handle: string | null;
  /** 3 Okt 2026: vonis NILAI-POSISI-1 dompet ini di chain ini (label kartu 🧬/⭐) */
  penilaian?: PenilaianDompet }

/** Kelas dompet terkini (PK lookup) — null bila belum pernah dinilai. Dipakai arusDompet.ts. */
export function kelasDompet(chain: string, wallet: string, db: Database.Database = getDb()): InfoKelasDompet | null {
  const r = db.prepare("SELECT kelas, flags, skor, hit_n, trial_n, funder, handle FROM dompet_skor WHERE chain = ? AND wallet = ?").get(chain, normAlamat(chain, wallet)) as
    { kelas: KelasDompet; flags: string | null; skor: number | null; hit_n: number | null; trial_n: number | null; funder: string | null; handle: string | null } | undefined;
  if (!r) return null;
  // 3 Okt 2026 (satu sumber kualitas): ALPHA/INSIDER hanya bila vonis NILAI-POSISI-1 UNTUNG segar di chain ini (dulu dompet_pnl 30 hari)
  const penilaian = penilaianPraPump(chain, wallet, db);
  if ((r.kelas === "ALPHA" || r.kelas === "INSIDER") && !penilaian.bagus) r.kelas = "BIASA";
  return { kelas: r.kelas, flags: (r.flags ? r.flags.split(",") : []) as KelasDompet[], skor: r.skor, hitN: r.hit_n, trialN: r.trial_n, funder: r.funder, handle: r.handle, penilaian };
}
/** Skor (rata posterior berpeluruhan) atau null. */
export function skorDompet(chain: string, wallet: string, db: Database.Database = getDb()): number | null {
  return kelasDompet(chain, wallet, db)?.skor ?? null;
}
/** Skor kejujuran handle terkini (riwayat terakhir) atau null. */
export function kejujuranKol(handle: string, db: Database.Database = getDb()): { skor: number; n: number; nMerah: number; asOf: number } | null {
  const r = db.prepare("SELECT skor, n, n_merah, as_of FROM kol_kejujuran_riwayat WHERE handle = ? ORDER BY as_of DESC LIMIT 1").get(handle) as { skor: number; n: number; n_merah: number; as_of: number } | undefined;
  return r ? { skor: r.skor, n: r.n, nMerah: r.n_merah, asOf: r.as_of } : null;
}

/**
 * DOMPET PEMBELI-DASAR BERULANG (27 Sep 2026, boss: "wallet2 yang biasa beli di bawah itu sebelum pump dan untung besar … di track
 * dan ditaruh di conviction"). Dompet berperan AWAL/PRA_PUMP (beli sebelum pump) di ≥ minRunner runner BERBEDA, bukan bahaya,
 * dan BUKAN penyemprot (trial_n ≥ maksPercobaan di dompet_skor = membeli hampir semua token, mis. 0x267444… 429 percobaan).
 */
export function dompetDasarBerulang(chain: string, o: { minRunner?: number; maksPercobaan?: number } = {}, db: Database.Database = getDb()): Array<{ wallet: string; nRunner: number; profit: number; kelas: string | null; handle: string | null }> {
  try {
    // bukti SAH seperti kandidatPenyebut (v2): beli nyata (buy_usd > 0), bukan akun non-trader (vault/authority), jendela pra-pump berbatas
    const rows = db.prepare(`SELECT wallet, ca, buy_usd, tags, profit_usd FROM pump_pembeli WHERE chain = ? AND peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya, 0) = 0
      AND menit_relatif_pump >= ? AND buy_usd > 0`).all(chain, -A.praMaksMenit) as Array<{ wallet: string; ca: string; buy_usd: number | null; tags: string | null; profit_usd: number | null }>;
    const per = new Map<string, { runner: Set<string>; profit: number }>();
    for (const r of rows) {
      if (!buktiBeliSah(r.buy_usd, r.tags)) continue;
      const x = per.get(r.wallet) ?? { runner: new Set<string>(), profit: 0 };
      x.runner.add(r.ca); x.profit += r.profit_usd ?? 0; per.set(r.wallet, x);
    }
    const skor = db.prepare("SELECT kelas, handle, trial_n FROM dompet_skor WHERE chain = ? AND wallet = ?");
    const out: Array<{ wallet: string; nRunner: number; profit: number; kelas: string | null; handle: string | null }> = [];
    for (const [wallet, x] of per) {
      if (x.runner.size < (o.minRunner ?? 2)) continue;
      const s = skor.get(chain, wallet) as { kelas: string | null; handle: string | null; trial_n: number | null } | undefined;
      if (s?.kelas === "BAHAYA" || (s?.trial_n ?? 0) >= (o.maksPercobaan ?? 100)) continue; // bahaya / penyemprot
      if (!lolosKualitas(chain, wallet, db)) continue; // 3 Okt: vonis NILAI-POSISI-1 UNTUNG di chain ini wajib (dulu dompet_pnl)
      out.push({ wallet, nRunner: x.runner.size, profit: x.profit, kelas: s?.kelas ?? null, handle: s?.handle ?? null });
    }
    return out.sort((a, b) => b.nRunner - a.nRunner || b.profit - a.profit);
  } catch { return []; }
}

/** 2 Okt 2026 (profil CPU): dompetDasarBerulang memindai pump_pembeli + cek kualitas per wallet; dipanggil pemantau FW tiap 2 dtk.
 *  Versi ber-cache 5 mnt per chain untuk pemanggil berfrekuensi tinggi (DB produksi saja). */
const cacheDasar = new Map<string, { t: number; v: ReturnType<typeof dompetDasarBerulang> }>();
export function dompetDasarBerulangCache(chain: string): ReturnType<typeof dompetDasarBerulang> {
  const c = cacheDasar.get(chain);
  if (c && Date.now() - c.t < 5 * 60_000) return c.v;
  const v = dompetDasarBerulang(chain);
  cacheDasar.set(chain, { t: Date.now(), v });
  return v;
}

/** Wallet INSIDER/ALPHA Solana teratas untuk jalur cepat (pantauWalletCepat), maks `maks`. */
export function walletCepatDompet(maks = A.cepatSlotDompet, db: Database.Database = getDb()): Array<{ wallet: string; handle: string }> {
  if (!CEPAT_TAMBAH_DOMPET || maks <= 0) return [];
  try {
    // 2 Okt (boss): wallet pilihan Solana (config dompetPilihan + kv dompet_pilihan) didengar lebih dulu
    const cfgP = getConfig().dompetPilihan;
    const tambahan = kvGetJson<Array<{ chain?: string; wallet?: string; label?: string }>>("dompet_pilihan", []);
    const out: Array<{ wallet: string; handle: string }> = [];
    if (cfgP.aktif) for (const w of [...cfgP.wallets, ...(Array.isArray(tambahan) ? tambahan : [])]) {
      if (w?.chain === "solana" && w.wallet && out.length < maks && !out.some((x) => x.wallet === w.wallet)) out.push({ wallet: w.wallet, handle: `pilihan:${w.label ?? w.wallet.slice(0, 6)}` });
    }
    for (const r of db.prepare("SELECT wallet, kelas FROM dompet_skor WHERE kelas IN ('INSIDER','ALPHA') AND chain = 'solana' ORDER BY (kelas = 'INSIDER') DESC, skor DESC LIMIT ?").all(maks * 4) as Array<{ wallet: string; kelas: string }>) {
      if (out.length >= maks) break;
      if (!out.some((x) => x.wallet === r.wallet) && lolosKualitas("solana", r.wallet, db)) out.push({ wallet: r.wallet, handle: `dompet:${r.kelas}` });
    }
    // 27 Sep: slot sisa → pembeli-dasar berulang (≥ 2 runner) yang belum ada
    const ada = new Set(out.map((x) => x.wallet));
    for (const d of (db === getDb() ? dompetDasarBerulangCache("solana") : dompetDasarBerulang("solana", {}, db))) { if (out.length >= maks) break; if (!ada.has(d.wallet)) out.push({ wallet: d.wallet, handle: `dompet:DASAR${d.nRunner}` }); }
    return out;
  } catch { return []; }
}

// ---------------------------------------------------------------------------------------------------------------------
// JOB dompet-sinyal
// ---------------------------------------------------------------------------------------------------------------------
export interface DepsSinyal {
  kirimKartu: (teks: string) => void;
  catatPaper: (chain: Chain, ca: string, pada: number, nowMs: number) => Promise<boolean>;
  /** 3 Okt 2026: kartu ⭐ wallet pilihan/roster → topik dompetPilihan.topik (bawaan 🏆 TOP TIER). Tanpa ini jatuh ke kirimKartu. */
  kirimTopTier?: (teks: string) => void;
  /** 3 Okt 2026: saringan pertama conviction (GMGN) untuk kartu ⭐. Tanpa ini kartu ⭐ tanpa saringan (uji offline). */
  saringPilihan?: (chain: string, ca: string, nowMs: number) => Promise<import("./conviction.js").HasilSaringan>;
}
async function depsSinyalAsli(): Promise<DepsSinyal> {
  const [{ notifyPipa }, { getConfig }] = await Promise.all([import("../events.js"), import("../config.js")]);
  return {
    // 28 Sep 2026: dulu "pascaEntry" (topik Runner State belum dipasang → kartu jatuh ke chat utama bot) — boss membaca topik conviction.
    kirimKartu: (teks) => notifyPipa("conviction", teks),
    // config dibaca DI DALAM lambda: deps di-cache seumur proses, topik bisa diubah lewat config server tanpa restart modul
    kirimTopTier: (teks) => notifyPipa(getConfig().dompetPilihan.topik, teks),
    saringPilihan: async (chain, ca, nowMs) => (await import("./conviction.js")).saring(chain, ca, nowMs),
    catatPaper: async (chain, ca, pada, nowMs) => {
      const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.nama === "dompet_alpha");
      if (!g || !getConfig().ujiKertas.aktif) return false;
      const { catatCaUji } = await import("./ujiKertas.js");
      return catatCaUji(g, ca, chain, "dompet_alpha", pada, nowMs);
    },
  };
}

interface BarisTape { id: number; wallet: string | null; ca: string | null; ts: number | null; usd: number | null; chain: string | null; side?: string | null; kind?: string | null; mc?: number | null }
// `jual` (28 Sep, P2c): susulan MENJUAL. cepat_deteksi hanya merekam beli → jual Solana hanya terlihat lewat dt_tape/wb_tape.
const SUMBER_TAPE: Array<{ nama: string; kv: string; sql: string; beli: (r: BarisTape) => boolean; jual: (r: BarisTape) => boolean }> = [
  { nama: "cepat", kv: "dompet_sinyal_kursor_cepat", sql: "SELECT id, wallet, token ca, COALESCE(waktu_blok, waktu_deteksi) ts, usd, chain FROM cepat_deteksi WHERE id > ? ORDER BY id LIMIT 2000", beli: () => true, jual: () => false },
  { nama: "rh_tape", kv: "dompet_sinyal_kursor_rh", sql: "SELECT id, wallet, token ca, ts_ms ts, usd, chain, side, mcap mc FROM rh_tape WHERE id > ? ORDER BY id LIMIT 2000", beli: (r) => r.side === "buy", jual: (r) => r.side === "sell" },
  { nama: "dt_tape", kv: "dompet_sinyal_kursor_dt", sql: "SELECT id, wallet_chain wallet, token ca, ts, usd, chain, side, kind, mcap mc FROM dt_tape WHERE id > ? ORDER BY id LIMIT 2000", beli: (r) => r.side === "buy" && r.kind === "swap", jual: (r) => r.side === "sell" && r.kind === "swap" },
  { nama: "wb_tape", kv: "dompet_sinyal_kursor_wb", sql: "SELECT id, wallet, token_address ca, ts_ms ts, usd, chain, side FROM wb_tape WHERE id > ? ORDER BY id LIMIT 2000", beli: (r) => r.side === "BUY", jual: (r) => r.side === "SELL" },
  // 28 Sep (fokus BNB): tape BSC — aktif begitu kolektor trenches-bsc hidup lagi
  // 2 Okt (boss, bangun BSC): beli terverifikasi pemantau FW (QuickNode BSC/RH) — termasuk wallet pilihan boss (pantau-saja)
  { nama: "fomo_wallet_tx", kv: "dompet_sinyal_kursor_fw", sql: "SELECT id, wallet, token_address ca, ts, usd, chain, CASE WHEN verifikasi = 'beli' THEN 'buy' END side FROM fomo_wallet_tx WHERE id > ? ORDER BY id LIMIT 2000", beli: (r) => r.side === "buy", jual: () => false },
  { nama: "bsc_tape", kv: "dompet_sinyal_kursor_bsc", sql: "SELECT id, wallet, token ca, ts_ms ts, usd, chain, side, mcap mc FROM bsc_tape WHERE id > ? ORDER BY id LIMIT 2000", beli: (r) => r.side === "buy", jual: (r) => r.side === "sell" },
];
/** Token berkartu 🧬 yang masih disusul (P2c): susulan hanya ≤ 72 jam sesudah kartu. */
export const SUSUL_JENDELA_MS = 72 * JAM;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** $ ringkas: $950 · $12,3K · $1,25 jt. */
export function usdRingkas(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "?";
  const a = Math.abs(v), t = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return `${v < 0 ? "−" : ""}$${a >= 1e6 ? `${t(a / 1e6, 2)} jt` : a >= 1e3 ? `${t(a / 1e3, 1)}K` : Math.round(a)}`;
}
/** Harga token kecil: 4 angka bermakna (0,00001234). */
export const hargaRingkas = (h: number | null | undefined): string => (h && h > 0 ? `$${Number(h.toPrecision(4)).toString().replace(".", ",")}` : "?");

/** Rata-rata tertimbang USD (Σusd / Σ(usd/x)) — harga/MC masuk rata-rata sekelompok beli. null bila tak ada pasangan usd & x. */
export function rataTertimbangUsd(xs: Array<{ usd: number | null; x: number | null }>): number | null {
  let u = 0, q = 0;
  for (const r of xs) if (r.usd && r.usd > 0 && r.x && r.x > 0) { u += r.usd; q += r.usd / r.x; }
  return q > 0 ? u / q : null;
}

/** Teks kartu 🧬 DOMPET ALPHA. P2b (28 Sep): per wallet MC saat beli + USD; total USD semua wallet, MC & harga masuk rata-rata. */
export function susunKartuSinyal(o: { sym: string; chain: string; ca: string; nWallet: number; nKlaster: number; beli: BeliAlpha[]; info: Map<string, InfoKelasDompet | null>; nowMs: number;
  harga?: Map<string, { harga: number; mc: number | null } | null>;
  /** 3 Okt 2026: baris "⛔ WALLET RUGGER (daftar boss) ada di token ini — …" (dompetBahaya, jejak DB) — tepat sesudah judul */
  peringatanBahaya?: string | null }): string {
  const baris = [
    `🧬 <b>DOMPET ALPHA $${esc(o.sym)}</b> · ${o.chain}`,
    ...(o.peringatanBahaya ? [o.peringatanBahaya] : []),
    `<i>PAPER / pantauan, bukan saran</i> (ambang ${A.versi})`,
    `${o.nKlaster} wallet bagus tak terkait (${o.nWallet} wallet; untung beli sendiri di ${o.chain}, kelas INSIDER/ALPHA = statistik pra-pump) membeli dalam ${A.sinyalJendelaMs / MENIT} mnt:`,
  ];
  // satu baris per wallet: beli pertama, USD dijumlah
  const per = new Map<string, { wallet: string; ts: number; kelas: string | null; usd: number }>();
  for (const b of o.beli) {
    const x = per.get(b.wallet) ?? { wallet: b.wallet, ts: b.ts, kelas: b.kelas, usd: 0 };
    x.ts = Math.min(x.ts, b.ts); x.usd += b.usd ?? 0; per.set(b.wallet, x);
  }
  const semua: Array<{ usd: number | null; harga: number | null; mc: number | null }> = [];
  for (const b of [...per.values()].sort((x, y) => x.ts - y.ts).slice(0, 8)) {
    const i = o.info.get(b.wallet) ?? null;
    const h = o.harga?.get(b.wallet) ?? null;
    semua.push({ usd: b.usd || null, harga: h?.harga ?? null, mc: h?.mc ?? null });
    const kual = i?.penilaian?.label ?? `❔ belum dinilai di ${o.chain}`;
    baris.push(`• <b>${i?.kelas ?? b.kelas ?? "?"}</b> <code>${pendek(b.wallet)}</code>${b.usd ? ` ${usdRingkas(b.usd)}` : ""}${h?.mc ? ` @MC ${usdRingkas(h.mc)}` : ""} · ${Math.round((o.nowMs - b.ts) / MENIT)} mnt lalu` +
      (i?.handle ? ` · @${esc(i.handle)}` : "") + `\n   kualitas ${esc(o.chain)}: ${esc(kual)}` +
      (i?.skor !== null && i?.skor !== undefined ? ` · statistik pra-pump: skor ${i.skor.toFixed(2)} (hit ${i.hitN ?? 0}/${i.trialN ?? 0}, bukan bukti untung)` : ""));
  }
  const total = [...per.values()].reduce((a, b) => a + b.usd, 0);
  const mcRata = rataTertimbangUsd(semua.map((x) => ({ usd: x.usd, x: x.mc })));
  const hRata = rataTertimbangUsd(semua.map((x) => ({ usd: x.usd, x: x.harga })));
  if (total > 0) baris.push(`Σ ${usdRingkas(total)} dari ${per.size} wallet${mcRata ? ` · MC masuk rata-rata ${usdRingkas(mcRata)}` : ""}${hRata ? ` · harga rata-rata ${hargaRingkas(hRata)}` : ""}`);
  baris.push(`<code>${o.ca}</code>`);
  return baris.join("\n");
}

let depsSinyalCache: DepsSinyal | null = null;
export function _resetSinyalUntukUji(): void { depsSinyalCache = null; }

/** Job `dompet-sinyal` (tiap 60 dtk): tape baru → beli INSIDER/ALPHA → sinyal ≥ 2 wallet tak terkait / 60 mnt. */
export async function dompetSinyalTick(nowMs = Date.now(), deps?: DepsSinyal): Promise<{ beliAlpha: number; sinyal: number; kartu: number; paper: number; susulan?: number; pilihan?: number; bayangan?: number; harian?: number }> {
  const hasil: { beliAlpha: number; sinyal: number; kartu: number; paper: number; susulan?: number; pilihan?: number; bayangan?: number; harian?: number } = { beliAlpha: 0, sinyal: 0, kartu: 0, paper: 0 };
  if (!SINYAL_DOMPET_AKTIF) return hasil;
  const db = getDb();
  const alpha = new Map<string, string>();
  // 3 Okt 2026: INSIDER/ALPHA hanya bila vonis NILAI-POSISI-1 UNTUNG segar di chain itu (lookup PK dompet_nilai_chain per wallet)
  for (const r of db.prepare("SELECT chain, wallet, kelas FROM dompet_skor WHERE kelas IN ('INSIDER','ALPHA')").all() as Array<{ chain: string; wallet: string; kelas: string }>) if (lolosKualitas(r.chain, r.wallet, db)) alpha.set(`${r.chain}|${r.wallet}`, r.kelas);
  // P2c/P2e (28 Sep): wallet pilihan boss + token berkartu yang masih disusul
  const li = await import("./laporanInsider.js");
  const pilihan = li.dompetPilihan(db);
  const berkartu = new Map<string, number>();
  for (const r of db.prepare("SELECT chain, ca, ts FROM dompet_sinyal WHERE kartu = 1 AND ts >= ?").all(nowMs - SUSUL_JENDELA_MS) as Array<{ chain: string; ca: string; ts: number }>) berkartu.set(`${r.chain}|${r.ca}`, r.ts);
  const disentuh = new Set<string>();
  const ins = db.prepare("INSERT OR IGNORE INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const insSusul = db.prepare("INSERT OR IGNORE INTO dompet_susul (chain, ca, wallet, ts, arah, usd, sumber, kelas, mc, dikirim, dicatat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)");
  for (const s of SUMBER_TAPE) {
    const kursor = kvGetJson<number | null>(s.kv, null);
    if (kursor === null) {
      const m = (db.prepare(`SELECT MAX(id) m FROM ${s.nama === "cepat" ? "cepat_deteksi" : s.nama}`).get() as { m: number | null }).m ?? 0;
      kvSetJson(s.kv, m);
      continue;
    }
    const rows = db.prepare(s.sql).all(kursor) as BarisTape[];
    if (!rows.length) continue;
    kvSetJson(s.kv, rows[rows.length - 1]!.id);
    if (!alpha.size && !pilihan.size) continue;
    db.transaction(() => {
      for (const r of rows) {
        if (!r.wallet || !r.ca || !r.ts) continue;
        const beli = s.beli(r), jual = s.jual(r);
        if (!beli && !jual) continue;
        const chain = r.chain ?? "solana";
        const w = normAlamat(chain, r.wallet), ca = normAlamat(chain, r.ca);
        const kelasAlpha = alpha.get(`${chain}|${w}`);
        const kelas = kelasAlpha ?? (pilihan.has(`${chain}|${w}`) ? "PILIHAN" : undefined);
        if (!kelas || nowMs - r.ts > A.sinyalJendelaMs) continue;
        // beli wallet pilihan yang bukan INSIDER/ALPHA ikut tercatat (kelas PILIHAN) — evaluasi sinyal tetap menyaring kelas kini
        if (beli && ins.run(chain, ca, w, r.ts, s.nama, kelas, r.usd).changes > 0 && kelasAlpha) { hasil.beliAlpha++; disentuh.add(`${chain}|${ca}`); }
        const tKartu = berkartu.get(`${chain}|${ca}`);
        if (tKartu !== undefined && r.ts > tKartu) insSusul.run(chain, ca, w, r.ts, beli ? "BELI" : "JUAL", r.usd, s.nama, kelas, r.mc && r.mc > 0 ? r.mc : null, nowMs);
      }
    })();
  }
  const dapatDeps = async () => deps ?? (depsSinyalCache ??= await depsSinyalAsli());
  const sudah = db.prepare("SELECT 1 FROM dompet_sinyal WHERE chain = ? AND ca = ?");
  for (const kunci of disentuh) {
    const d = await dapatDeps();
    const [chain, ca] = kunci.split("|") as [string, string];
    if (sudah.get(chain, ca)) continue;
    const semua = (db.prepare("SELECT wallet, ts, kelas, usd FROM dompet_beli_alpha WHERE chain = ? AND ca = ? AND ts >= ?").all(chain, ca, nowMs - A.sinyalJendelaMs) as Array<{ wallet: string; ts: number; kelas: string | null; usd: number | null }>);
    const info = new Map<string, InfoKelasDompet | null>(semua.map((b) => [b.wallet, kelasDompet(chain, b.wallet, db)]));
    // hanya dompet yang KINI masih INSIDER/ALPHA (kelas bisa turun sesudah beli tercatat, mis. akun vault dikeluarkan v2)
    const beli = semua.filter((b) => { const k = info.get(b.wallet)?.kelas; return k === "INSIDER" || k === "ALPHA"; });
    const funder = new Map<string, string | null>([...info.entries()].map(([w, i]) => [w, i?.funder ?? null]));
    const ev = evaluasiSinyal(beli, funder, nowMs, A, funderHub(db, chain));
    if (!ev.lolos) continue;
    hasil.sinyal++;
    const logK = kvGetJson<number[]>("dompet_sinyal_kartu_log", []).filter((t) => nowMs - t < JAM);
    const logP = kvGetJson<number[]>("dompet_sinyal_paper_log", []).filter((t) => nowMs - t < JAM);
    let kartu = 0, paper = 0;
    if (bolehPerJam(logK, nowMs, A.maksKartuPerJam)) {
      const sym = (db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { symbol: string | null } | undefined)?.symbol || ca.slice(0, 6);
      const harga = new Map<string, { harga: number; mc: number | null } | null>();
      for (const b of [...ev.dalam].sort((x, y) => x.ts - y.ts)) if (!harga.has(b.wallet)) harga.set(b.wallet, hargaPada(db, chain, ca, b.ts));
      d.kirimKartu(susunKartuSinyal({ sym, chain, ca, nWallet: ev.nWallet, nKlaster: ev.nKlaster, beli: ev.dalam, info, nowMs, harga,
        peringatanBahaya: peringatanBahayaKartu(db, chain, ca, {}) })); // jalur ini tanpa top trader GMGN: jejak DB (beli terekam bot, degentape)
      kvSetJson("dompet_sinyal_kartu_log", [...logK, nowMs]);
      kartu = 1; hasil.kartu++;
    }
    db.prepare("INSERT OR IGNORE INTO dompet_sinyal (chain, ca, ts, n_wallet, n_klaster, wallets_json, kartu, paper) VALUES (?, ?, ?, ?, ?, ?, ?, 0)")
      .run(chain, ca, nowMs, ev.nWallet, ev.nKlaster, JSON.stringify(ev.dalam.map((b) => ({ w: b.wallet, ts: b.ts, k: b.kelas }))), kartu);
    if (bolehPerJam(logP, nowMs, A.maksPaperPerJam)) {
      kvSetJson("dompet_sinyal_paper_log", [...logP, nowMs]);
      try { if (await d.catatPaper(chain as Chain, ca, nowMs, nowMs)) { paper = 1; hasil.paper++; } }
      catch (err) { logger.warn({ err: String(err), ca }, "dompet-sinyal: catat paper gagal"); }
      if (paper) db.prepare("UPDATE dompet_sinyal SET paper = 1 WHERE chain = ? AND ca = ?").run(chain, ca);
    }
  }
  // P2c/P2e: susulan, wallet pilihan, ringkasan harian — gagal di sini tidak boleh menghentikan sinyal
  try {
    const kirim = (teks: string) => { void dapatDeps().then((d) => d.kirimKartu(teks)); };
    const kirimTT = (teks: string) => { void dapatDeps().then((d) => (d.kirimTopTier ?? d.kirimKartu)(teks)); };
    const saringP = deps ? deps.saringPilihan : (chain: string, ca: string, t: number) => dapatDeps().then((d) => d.saringPilihan!(chain, ca, t));
    const lap = await li.laporanInsiderTick(nowMs, db, deps ? deps.kirimKartu : kirim, deps ? (deps.kirimTopTier ?? deps.kirimKartu) : kirimTT, { saring: saringP });
    Object.assign(hasil, lap);
  } catch (err) { logger.warn({ err: String(err) }, "dompet-sinyal: laporan insider gagal"); }
  const pangkas = kvGetJson<number>("dompet_beli_alpha_pangkas", 0);
  if (nowMs - pangkas >= JAM) { kvSetJson("dompet_beli_alpha_pangkas", nowMs); db.prepare("DELETE FROM dompet_beli_alpha WHERE ts < ?").run(nowMs - 7 * HARI); }
  if (hasil.sinyal) logger.info(hasil, "dompet-sinyal");
  return hasil;
}

// ---------------------------------------------------------------------------------------------------------------------
// RINGKASAN (/ujikertas, laporan harian, CLI)
// ---------------------------------------------------------------------------------------------------------------------
function hitungRingkas(db: Database.Database, nowMs: number) {
  const sejak = nowMs - HARI;
  const runner = (db.prepare("SELECT COUNT(*) n FROM pump_runner WHERE ditemukan_pada >= ?").get(sejak) as { n: number }).n;
  const arah = db.prepare("SELECT arah, COUNT(*) n FROM dompet_skor_riwayat WHERE as_of >= ? GROUP BY arah").all(sejak) as Array<{ arah: string; n: number }>;
  const per = (a: string) => arah.find((x) => x.arah === a)?.n ?? 0;
  const kelas = db.prepare("SELECT kelas, COUNT(*) n FROM dompet_skor GROUP BY kelas").all() as Array<{ kelas: string; n: number }>;
  const nk = (k: string) => kelas.find((x) => x.kelas === k)?.n ?? 0;
  const sinyal = (db.prepare("SELECT COUNT(*) n, SUM(paper) p FROM dompet_sinyal WHERE ts >= ?").get(sejak) as { n: number; p: number | null });
  const merah = (db.prepare("SELECT COUNT(*) n, SUM(merah) m FROM kol_kejujuran WHERE t_posting >= ?").get(sejak) as { n: number; m: number | null });
  return { runner, naik: per("naik"), turun: per("turun"), baru: per("baru"), insider: nk("INSIDER"), alpha: nk("ALPHA"), bahaya: nk("BAHAYA"), sinyal: sinyal.n, paper: sinyal.p ?? 0, posting: merah.n, merah: merah.m ?? 0 };
}

/**
 * KANDIDAT HAMPIR LOLOS (28 Sep 2026, P2a): berapa wallet yang syarat RUNNER-nya sudah terpenuhi tetapi presisinya (skor)
 * belum, dan laju HIT mentah (hit / (hit + miss) dompet_percobaan) kandidat dibanding ALPHA — supaya pelonggaran ambang, bila
 * kelak diusulkan, berdasar data. Ambang TIDAK diubah di sini.
 *   hampir ALPHA  : bukan INSIDER/ALPHA/BAHAYA, AWAL/PRA_PUMP di ≥ alphaMinRunner runner.
 *   hampir INSIDER: bukan INSIDER/BAHAYA, masuk ≤ 15 mnt pra-pump di ≥ insiderMinRunner − 1 runner.
 */
export interface LaporanKandidat {
  insider: number; alpha: number; hampirAlpha: number; hampirInsider: number;
  /** 28 Sep (koreksi boss): ALPHA/INSIDER & runner per chain — BSC & Solana didahulukan. */
  perChain: Array<{ chain: string; alpha: number; insider: number; runner: number; pembeli: number }>;
  hitAlpha: { hit: number; n: number }; hitHampirAlpha: { hit: number; n: number }; hitHampirInsider: { hit: number; n: number };
}
export function laporanKandidat(db: Database.Database = getDb(), a = A): LaporanKandidat {
  const hitDari = (where: string, ...arg: unknown[]) => {
    const r = db.prepare(`SELECT SUM(p.hasil = 'HIT') h, COUNT(*) n FROM dompet_percobaan p JOIN dompet_skor s ON s.chain = p.chain AND s.wallet = p.wallet
      WHERE p.hasil IN ('HIT','MISS') AND ${where}`).get(...arg) as { h: number | null; n: number };
    return { hit: r.h ?? 0, n: r.n };
  };
  const n = (where: string, ...arg: unknown[]) => (db.prepare(`SELECT COUNT(*) n FROM dompet_skor s WHERE ${where}`).get(...arg) as { n: number }).n;
  const wA = "s.kelas NOT IN ('INSIDER','ALPHA','BAHAYA') AND s.n_awal_pra >= ?";
  const wI = "s.kelas NOT IN ('INSIDER','BAHAYA') AND s.n_pra15 >= ?";
  const perChain = a.chains.map((chain) => ({
    chain, alpha: n("s.kelas = 'ALPHA' AND s.chain = ?", chain), insider: n("s.kelas = 'INSIDER' AND s.chain = ?", chain),
    runner: (db.prepare("SELECT COUNT(*) n FROM pump_runner WHERE chain = ?").get(chain) as { n: number }).n,
    pembeli: (db.prepare("SELECT COUNT(*) n FROM pump_pembeli WHERE chain = ?").get(chain) as { n: number }).n,
  })).sort((x, y) => (y.chain === "bsc" ? 1 : 0) - (x.chain === "bsc" ? 1 : 0));
  return {
    perChain,
    insider: n("s.kelas = 'INSIDER'"), alpha: n("s.kelas = 'ALPHA'"),
    hampirAlpha: n(wA, a.alphaMinRunner), hampirInsider: n(wI, a.insiderMinRunner - 1),
    hitAlpha: hitDari("s.kelas = 'ALPHA'"), hitHampirAlpha: hitDari(wA, a.alphaMinRunner), hitHampirInsider: hitDari(wI, a.insiderMinRunner - 1),
  };
}
const persen = (x: { hit: number; n: number }) => (x.n ? `${((100 * x.hit) / x.n).toFixed(0)} % (${x.hit}/${x.n})` : "— (0)");
/** Satu baris kandidat (teks polos). */
export function barisKandidat(k: LaporanKandidat): string {
  return `Kandidat: hampir ALPHA ${k.hampirAlpha} (hit ${persen(k.hitHampirAlpha)}) · hampir INSIDER ${k.hampirInsider} (hit ${persen(k.hitHampirInsider)}) · ALPHA ${k.alpha} (hit ${persen(k.hitAlpha)}) · INSIDER ${k.insider}` +
    `\nPer chain: ${k.perChain.map((c) => `${c.chain.toUpperCase()} ALPHA ${c.alpha} / INSIDER ${c.insider} (runner ${c.runner}, pembeli ${c.pembeli})`).join(" · ")}`;
}

/** Satu baris untuk laporan harian (teks polos, aman untuk Markdown lama Telegram). */
export function barisHarianPraPump(nowMs = Date.now(), db: Database.Database = getDb()): string {
  try {
    const r = hitungRingkas(db, nowMs);
    return `Buku pra-pump 24j: runner baru ${r.runner} · dompet naik kelas ${r.naik}, turun ${r.turun}, baru ${r.baru} · INSIDER ${r.insider} / ALPHA ${r.alpha} / BAHAYA ${r.bahaya} · sinyal dompet ${r.sinyal} · KOL merah ${r.merah}/${r.posting}\n${barisKandidat(laporanKandidat(db))}`;
  } catch (err) { return `Buku pra-pump: gagal (${String(err).slice(0, 80)})`; }
}

/** Bagian /ujikertas (HTML). */
export function ringkasPraPump(nowMs = Date.now(), db: Database.Database = getDb()): string {
  try {
    const r = hitungRingkas(db, nowMs);
    return `\n<b>BUKU PRA-PUMP & DOMPET ALPHA</b> (${A.versi}, grup dompet_alpha): runner baru 24j ${r.runner} · dompet naik ${r.naik} / turun ${r.turun} / baru ${r.baru} · kelas kini INSIDER ${r.insider}, ALPHA ${r.alpha}, BAHAYA ${r.bahaya} · sinyal 24j ${r.sinyal} (paper ${r.paper}) · KOL merah 24j ${r.merah}/${r.posting} posting\n${esc(barisKandidat(laporanKandidat(db)))}`;
  } catch (err) { return `\n<b>BUKU PRA-PUMP</b>: gagal (${esc(String(err).slice(0, 80))})`; }
}
