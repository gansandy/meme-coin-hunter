// KELAS WALLET ARC — "A" dan "B" (17 Sep 2026, user: "ada wallet kualitas A atau B di dalamnya").
//
// Arc tidak diliput copyfomo maupun data trader GMGN, jadi kualitas wallet hanya bisa dinilai dari apa yang
// pemindai kami LIHAT SENDIRI di rantai (tabel arc_trader, diisi arcTrader.ts) ditambah peta wallet trader
// yang sudah kita kenal dari chain lain (fomo_wallet + rh_tape, lihat walletTerpantau()).
//
// Pelajaran user 16 Sep 2026 ("papan itu ngawur, di GMGN rugi") dipakai penuh di sini: wallet yang HANYA
// terlihat menjual bukan pemenang — barangnya dibeli sebelum pemindai menyala, jadi arus keluar itu bukan
// untung. Karena itu kelas A lewat PnL mewajibkan beli DAN jual teramati.
//
//   A = wallet trader yang kita kenal (walletTerpantau: KOL/trader inti terpetakan)
//       ATAU wallet papan dengan beli+jual teramati, net ≥ aNetMinUsd, ≥ aMinTokenMenang token untung, bukan bot.
//   B = net > 0 dengan ≥ bMinTokenMenang token untung, bukan bot
//       ATAU "pembeli awal runner": membeli dalam runnerMenitAwal menit pertama umur token yang kemudian
//       ≥ runnerKaliMin×, bukan bot.
//   selain itu = tanpa kelas.
//
// Angka default dikalibrasi dari DB produksi 17 Sep 2026 (21,5 jam data arc_trader: 2.666 wallet, 469 dengan
// beli+jual teramati): A lewat PnL 10 wallet (stabil pada ambang $100–$1.000, jadi $500 aman), B lewat PnL 1
// wallet tambahan, B lewat pembeli-awal-runner 83 wallet (307 token runner ≥ 3×).
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";
import { tapeArcTerpantau, walletTerpantau } from "./arcTrader.js";
import { tokenPeluncurHitam } from "./arcPeluncur.js";

const DETIK_PER_BLOK = 0.5;
export const KV_KELAS = "arc_kelas_wallet";
export const SEGAR_MS = 10 * 60e3;

export interface OpsiKelasArc {
  hari: number;               // jendela rekam (hari)
  botMaksTxJendela: number;   // tx sebanyak ini dalam satu jendela pindaian = mesin, bukan trader
  aNetMinUsd: number;         // A: untung terealisasi bersih minimum
  aMinTokenMenang: number;    // A: berapa token yang dibeli LALU dijual dengan untung
  bMinTokenMenang: number;    // B: idem, ambang lebih longgar (net > 0 saja)
  runnerKaliMin: number;      // runner = harga puncak ≥ sekian × harga ember pertama
  runnerKaliMaks: number;     // di atas ini harga pool rusak (desimal salah), bukan runner sungguhan
  runnerMinVolUsd: number;    // runner wajib punya volume nyata, bukan goyangan debu
  runnerMenitAwal: number;    // "pembeli awal" = beli dalam sekian menit pertama umur token
  jendelaMaksBlok: number;    // hanya jendela pindaian PENDEK yang boleh disebut "awal" (900 blok = 7,5 mnt)
  /**
   * PEMBELI SKRIP PELUNCUR (post-mortem NALA 17 Sep 2026): wallet yang sekian persen (USD) pembeliannya ada di
   * token dari peluncur HITAM bukan trader, melainkan bagian dari skrip peluncuran itu sendiri — dia "membeli
   * awal" di setiap pool launchpad, jadi statistik "pembeli awal runner" memujinya tanpa alasan.
   */
  walletHitamPct: number;
}

export function opsiKelasDariConfig(): OpsiKelasArc {
  const c = getConfig().arcMikro;
  return {
    hari: c.kelasHari,
    botMaksTxJendela: getConfig().arcTrader.botMaksTxJendela,
    aNetMinUsd: c.kelasA.netMinUsd,
    aMinTokenMenang: c.kelasA.minTokenMenang,
    bMinTokenMenang: c.kelasB.minTokenMenang,
    runnerKaliMin: c.kelasB.runnerKaliMin,
    runnerKaliMaks: c.kelasB.runnerKaliMaks,
    runnerMinVolUsd: c.kelasB.runnerMinVolUsd,
    runnerMenitAwal: c.kelasB.runnerMenitAwal,
    jendelaMaksBlok: c.kelasB.jendelaMaksBlok,
    walletHitamPct: getConfig().arcPeluncur.walletHitamPct,
  };
}

export interface RekamWalletArc {
  wallet: string;
  kelas: "A" | "B";
  alasan: string;                                    // kenapa dia A/B — dipakai apa adanya di kartu
  beli: number; jual: number; net: number;           // USD yang TERAMATI (bukan PnL penuh)
  tokenN: number; tokenMenang: number; txN: number; jendela: number;
  /** porsi USD beli wallet ini yang ada di token dari peluncur hitam (0–1) */
  porsiHitam: number;
  handle: string | null;                             // bila wallet ini trader yang kita kenal
  tokenTerbaik: { ca: string; untung: number } | null;
  awalRunner: Array<{ ca: string; kali: number }>;   // runner yang dia beli di menit-menit awal
}

interface BarisTrader { wallet: string; blok_awal: number; blok_akhir: number; tx_n: number; detail_json: string | null }

/**
 * Token Arc yang harganya pernah ≥ runnerKaliMin× sejak ember pertama, beserta blok lahir pool-nya.
 * Hanya pool V4 dengan blok_lahir dari event Initialize: untuk pool V3/V2 `pada_lahir` hanyalah "pertama
 * terlihat", jadi umurnya palsu dan tidak boleh dipakai menilai "pembeli awal".
 */
export function tokenRunnerArc(db: Database.Database, kini: number, opsi: OpsiKelasArc): Map<string, { kali: number; blokLahir: number }> {
  const waras = (h: number | null) => h !== null && h > 1e-15 && h < 1e9;
  const pool = db.prepare(
    `SELECT e.pool_id, e.harga_buka, e.harga_maks, e.vol_usd, p.token, p.blok_lahir
       FROM arc_pool_5m e JOIN arc_pool p ON p.id = e.pool_id
      WHERE e.ember >= ? AND p.token IS NOT NULL AND p.jenis = 'v4' AND p.blok_lahir IS NOT NULL
      ORDER BY e.ember ASC`,
  ).all(kini - opsi.hari * 86400e3) as Array<{ pool_id: string; harga_buka: number | null; harga_maks: number | null; vol_usd: number; token: string; blok_lahir: number }>;
  const per = new Map<string, { awal: number | null; maks: number | null; vol: number; token: string; blokLahir: number }>();
  for (const r of pool) {
    const p = per.get(r.pool_id) ?? { awal: null, maks: null, vol: 0, token: r.token, blokLahir: r.blok_lahir };
    if (p.awal === null && waras(r.harga_buka)) p.awal = r.harga_buka;
    if (waras(r.harga_maks)) p.maks = Math.max(p.maks ?? 0, r.harga_maks!);
    p.vol += r.vol_usd;
    per.set(r.pool_id, p);
  }
  const out = new Map<string, { kali: number; blokLahir: number }>();
  for (const p of per.values()) {
    if (p.awal === null || p.maks === null || p.vol < opsi.runnerMinVolUsd) continue;
    const kali = p.maks / p.awal;
    if (!Number.isFinite(kali) || kali < opsi.runnerKaliMin || kali > opsi.runnerKaliMaks) continue;
    const lama = out.get(p.token);
    if (!lama || kali > lama.kali) out.set(p.token, { kali, blokLahir: p.blokLahir });
  }
  return out;
}

/**
 * Peta wallet → kelas dari data on-chain yang tersimpan. Fungsi murni: DB dan daftar wallet terpantau
 * disuntikkan, tidak ada jaringan dan tidak ada kv.
 *
 * Wallet terpantau yang BELUM pernah terlihat di Arc sengaja tidak dimasukkan ke peta (blob kv akan jadi
 * ratusan entri sia-sia); kelasWallet() memeriksa walletTerpantau() lebih dulu, jadi hasilnya tetap "A".
 */
export function hitungKelasWalletArc(
  db: Database.Database,
  kini: number,
  opsi: OpsiKelasArc,
  terpantau: Map<string, string>,
  tokenHitam: Set<string> = new Set(),
): Map<string, RekamWalletArc> {
  const sejak = kini - opsi.hari * 86400e3;
  const runner = tokenRunnerArc(db, kini, opsi);
  const blokAwalMaks = Math.round((opsi.runnerMenitAwal * 60) / DETIK_PER_BLOK); // 10 mnt → 1200 blok

  const rows = db.prepare(
    "SELECT wallet, blok_awal, blok_akhir, tx_n, detail_json FROM arc_trader WHERE pada > ?",
  ).all(sejak) as BarisTrader[];

  const hitamSet = new Set([...tokenHitam].map((x) => x.toLowerCase()));
  interface Aku { beli: number; jual: number; txN: number; jendela: number; bot: boolean; beliHitam: number; token: Map<string, { b: number; j: number }>; awal: Map<string, number> }
  const aku = new Map<string, Aku>();
  for (const r of rows) {
    const w = r.wallet.toLowerCase();
    const a = aku.get(w) ?? { beli: 0, jual: 0, txN: 0, jendela: 0, bot: false, beliHitam: 0, token: new Map(), awal: new Map() };
    a.txN += r.tx_n; a.jendela++;
    if (r.tx_n >= opsi.botMaksTxJendela) a.bot = true;
    let j: { token?: Record<string, { b: number; j: number }>; bot?: boolean } = {};
    try { j = JSON.parse(r.detail_json ?? "{}") as typeof j; } catch { /* baris rusak: abaikan detailnya */ }
    if (j.bot) a.bot = true;
    const jendelaPendek = r.blok_akhir - r.blok_awal <= opsi.jendelaMaksBlok;
    for (const [ca, v] of Object.entries(j.token ?? {})) {
      const p = a.token.get(ca) ?? { b: 0, j: 0 };
      p.b += v.b; p.j += v.j;
      a.token.set(ca, p);
      a.beli += v.b; a.jual += v.j;
      if (hitamSet.has(ca.toLowerCase())) a.beliHitam += v.b;
      // "pembeli awal runner": beli > 0 pada jendela PENDEK yang dimulai di menit-menit pertama umur token
      const rt = runner.get(ca);
      if (rt && v.b > 0 && jendelaPendek && r.blok_awal <= rt.blokLahir + blokAwalMaks && r.blok_akhir >= rt.blokLahir) {
        a.awal.set(ca, rt.kali);
      }
    }
    aku.set(w, a);
  }

  // SUMBER KEDUA: tape circletrenches (`arc_tape`, migrasi 072). Pemindai RPC kita hanya melihat jendela blok yang
  // sempat dipindai; tape ini merekam beli DAN jual wallet KOL terus-menerus dan sudah berlabel handle. Ditambahkan
  // sebagai volume teramati supaya jalur PnL tidak buta — tetap data pihak ketiga, jadi tidak pernah menjadikan
  // wallet "terpantau" (itu tetap dari fomo_wallet lewat walletTerpantau) dan tidak membatalkan aturan bot/hitam.
  try {
    for (const r of tapeArcTerpantau(opsi.hari * 24 * 60, db)) {
      if (!r.usd || r.usd <= 0) continue;
      const a = aku.get(r.wallet) ?? { beli: 0, jual: 0, txN: 0, jendela: 0, bot: false, beliHitam: 0, token: new Map(), awal: new Map() };
      const p = a.token.get(r.ca) ?? { b: 0, j: 0 };
      if (r.beli) { p.b += r.usd; a.beli += r.usd; if (hitamSet.has(r.ca)) a.beliHitam += r.usd; } else { p.j += r.usd; a.jual += r.usd; }
      a.token.set(r.ca, p);
      aku.set(r.wallet, a);
    }
  } catch { /* arc_tape belum ada */ }

  const out = new Map<string, RekamWalletArc>();
  for (const [w, a] of aku) {
    const handle = terpantau.get(w) ?? null;
    const menang = [...a.token.entries()].filter(([, v]) => v.b > 0 && v.j > v.b);
    const net = a.jual - a.beli;
    const terbaik = menang.sort((x, y) => (y[1].j - y[1].b) - (x[1].j - x[1].b))[0];
    const tokenTerbaik = terbaik ? { ca: terbaik[0], untung: terbaik[1].j - terbaik[1].b } : null;
    const awalRunner = [...a.awal.entries()].map(([ca, kali]) => ({ ca, kali })).sort((x, y) => y.kali - x.kali);
    const porsiHitam = a.beli > 0 ? a.beliHitam / a.beli : 0;
    const dasar = {
      wallet: w, beli: a.beli, jual: a.jual, net, tokenN: a.token.size, tokenMenang: menang.length,
      txN: a.txN, jendela: a.jendela, handle, tokenTerbaik, awalRunner, porsiHitam,
    };
    // Wallet yang kita kenal dari chain lain = A tanpa syarat PnL Arc (rekam jejaknya ada di tempat lain)
    if (handle) { out.set(w, { ...dasar, kelas: "A", alasan: `trader terpantau (${handle})` }); continue; }
    if (a.bot) continue; // mesin (sandwich/arbitrase atau tx sangat banyak) tidak pernah diberi kelas
    // Pembeli skrip peluncur hitam: bukan kelas apa pun. Wallet terpantau (handle) sudah diputus di atas — rekam
    // jejaknya ada di chain lain, jadi aturan ini tidak boleh membuangnya.
    if (a.beli > 0 && porsiHitam * 100 >= opsi.walletHitamPct) continue;
    if (a.beli > 0 && a.jual > 0 && net >= opsi.aNetMinUsd && menang.length >= opsi.aMinTokenMenang) {
      out.set(w, { ...dasar, kelas: "A", alasan: `untung teramati ${Math.round(net)} USD dari ${menang.length} token yang dibeli lalu dijual` });
      continue;
    }
    if (net > 0 && menang.length >= opsi.bMinTokenMenang) {
      out.set(w, { ...dasar, kelas: "B", alasan: `untung teramati ${Math.round(net)} USD dari ${menang.length} token yang dibeli lalu dijual` });
      continue;
    }
    if (awalRunner.length > 0) {
      const t = awalRunner[0]!;
      out.set(w, { ...dasar, kelas: "B", alasan: `pembeli awal runner (${awalRunner.length} token, terbaik ${t.kali >= 100 ? Math.round(t.kali) : t.kali.toFixed(1)}×)` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Cache kv (disegarkan tiap SEGAR_MS) — hitung ulang penuh memindai seluruh arc_trader + arc_pool_5m
// ---------------------------------------------------------------------------------------------------------
interface IsiCache { pada: number; peta: Record<string, RekamWalletArc> }
let memori: { pada: number; peta: Map<string, RekamWalletArc> } | null = null;

/** Peta kelas terkini; menghitung ulang bila cache kv sudah lewat SEGAR_MS (atau `paksa`). */
export function petaKelasWalletArc(paksa = false): Map<string, RekamWalletArc> {
  const kini = Date.now();
  if (!paksa && memori && kini - memori.pada < SEGAR_MS) return memori.peta;
  const simpan = kvGetJson<IsiCache | null>(KV_KELAS, null);
  if (!paksa && simpan && kini - simpan.pada < SEGAR_MS) {
    memori = { pada: simpan.pada, peta: new Map(Object.entries(simpan.peta)) };
    return memori.peta;
  }
  try {
    const peta = hitungKelasWalletArc(getDb(), kini, opsiKelasDariConfig(), walletTerpantau(), tokenPeluncurHitam(kini));
    kvSetJson(KV_KELAS, { pada: kini, peta: Object.fromEntries(peta) } satisfies IsiCache);
    memori = { pada: kini, peta };
    const nA = [...peta.values()].filter((r) => r.kelas === "A").length;
    logger.info(`arc-kelas: ${nA} wallet A, ${peta.size - nA} wallet B (dari data on-chain yang tersimpan)`);
    return peta;
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-kelas: hitung ulang gagal, pakai cache lama");
    if (simpan) { memori = { pada: simpan.pada, peta: new Map(Object.entries(simpan.peta)) }; return memori.peta; }
    return new Map();
  }
}

/** Kelas satu wallet: "A", "B", atau null (tanpa kelas). */
export function kelasWallet(alamat: string): "A" | "B" | null {
  const w = alamat.toLowerCase();
  try { if (walletTerpantau().has(w)) return "A"; } catch { /* DB belum siap */ }
  return petaKelasWalletArc().get(w)?.kelas ?? null;
}

/** Rekam lengkap satu wallet untuk kartu (null bila tanpa kelas / belum pernah terlihat di Arc). */
export function rekamWallet(alamat: string): RekamWalletArc | null {
  const w = alamat.toLowerCase();
  const r = petaKelasWalletArc().get(w);
  if (r) return r;
  let handle: string | null = null;
  try { handle = walletTerpantau().get(w) ?? null; } catch { handle = null; }
  if (!handle) return null;
  return {
    wallet: w, kelas: "A", alasan: `trader terpantau (${handle})`, beli: 0, jual: 0, net: 0,
    tokenN: 0, tokenMenang: 0, txN: 0, jendela: 0, handle, tokenTerbaik: null, awalRunner: [], porsiHitam: 0,
  };
}
