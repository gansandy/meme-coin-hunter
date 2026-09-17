// KAWAL POSISI MANUAL PEMILIK (17 Sep 2026, permintaan langsung: entry manual $ARGUS di chain arc).
//
// Pemilik masuk SENDIRI (bukan bot, bukan live). Tugas modul ini hanya satu: mengawasi posisi itu dan
// mengirim KARTU KELUAR tepat waktu — tanpa pernah mengeksekusi apa pun. Posisi paper "cermin" (varian
// MANUAL) dibuka agar hasilnya terukur di pembukuan paper yang sama dengan varian lain.
//
// ATURAN EXIT (ditulis sebelum dipakai, sesuai cara pemilik + pagar):
//   (a) SL     : DUA bacaan berurutan di bawah `slHarga` (≈ 2,5 % di bawah dasar zona support) → 🔴 KELUAR.
//                Bacaan memakai harga pool on-chain (last look pola penjagaHarga), bukan umpan agregator.
//   (b) VOLUME : setelah harga pernah ≥ +20 %, bila volume ember 5 menit turun DUA ember berturut-turut
//                di bawah 60 % puncak volume sejak masuk → 🟠 AMBIL UNTUNG.
//   (c) HOLDER : holder turun ≥ 2 % dari puncak sejak masuk → 🟠 HOLDER TURUN. Tanpa sumber holder yang
//                sah untuk chain arc, butir ini ditandai "tak terukur" di kartu arus — TIDAK dikarang.
//   (d) DISTRIBUSI: wallet inti / Elit Global / pemegang besar menjual ≥ $5k dalam 15 menit → ⚠ DISTRIBUSI.
//   (e) TP     : +30 % → 🎯 jual 50 %; sisanya trailing 25 % dari puncak → 🎯 keluar sisa.
//
// Maksimal SATU kartu per jenis per 15 menit (anti-spam), semua kartu ke notifySinyal + notifyArc.
// Hemat CPU (server 1 core): satu pembacaan harga on-chain per tick 30 dtk, query arc_pool_5m ringan,
// pemindaian transfer RPC hanya tiap `scanMenit` (baku 5 menit) dan dipakai ulang oleh kartu arus.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress } from "../db/repos.js";
import { hargaPoolOnChain } from "../dagang/penjagaHarga.js";
import { notifyArc, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export const TOPIC_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPC_ARC = ["https://rpc.mainnet.arc.io", "https://arc.drpc.org"];
/** Arc ± 0,5 dtk per blok (dipakai hanya untuk menaksir awal jendela pemindaian). */
export const BLOK_PER_DETIK = 2;

export interface PosisiKawal {
  ca: string;
  chain: string;
  pool: string;
  hargaMasuk: number;
  zonaLo: number;
  zonaHi: number;
  symbol?: string | null;
  posisiId?: number | null;
}

export type JenisKartu = "sl" | "volume" | "holder" | "distribusi" | "tp1" | "trailing" | "balik";

export interface StatusKawal {
  mulai: number;
  hargaMasuk: number;
  puncakHarga: number;
  puncakVol: number;          // puncak volume ember 5 menit sejak masuk ($)
  emberTerakhir: number;      // ember 5 menit terakhir yang sudah dinilai
  volTurunBerturut: number;
  bawahBerturut: number;
  puncakHolder: number | null;
  pernahNaik20: boolean;
  tp1: boolean;
  keluar: boolean;
  kartuTerakhir: Record<string, number>;
}

export interface BacaanKawal {
  kini: number;
  harga: number;
  /** ember 5 menit terakhir yang SUDAH tertutup: { ember, vol } — null bila belum ada data baru. */
  ember: { ember: number; vol: number } | null;
  holder: number | null;
  /** jual USD oleh wallet inti/elit/besar pada BIN 15 menit terakhir (bukan jendela kumulatif); null = tak terukur. */
  jualInti15m: number | null;
  /** label wallet penjual terbesar (untuk teks kartu). */
  penjual: string | null;
  /** hasil bin non-tumpang-tindih: pemicu 🟢 BALIK ARAH sudah terpenuhi; null = tak terukur. */
  balikArah?: { ok: boolean; detail: string } | null;
}

export interface KartuKawal { jenis: JenisKartu; judul: string; alasan: string }

export function statusAwal(hargaMasuk: number, kini = Date.now()): StatusKawal {
  return {
    mulai: kini, hargaMasuk, puncakHarga: hargaMasuk, puncakVol: 0, emberTerakhir: 0,
    volTurunBerturut: 0, bawahBerturut: 0, puncakHolder: null, pernahNaik20: false,
    tp1: false, keluar: false, kartuTerakhir: {},
  };
}

export interface OpsiKawal {
  slHarga: number;          // di bawah ini = bacaan "rusak"
  slBacaan: number;         // berapa bacaan berturut sebelum kartu (2)
  naikMinPct: number;       // 20
  volTurunPct: number;      // 60
  volBerturut: number;      // 2
  holderTurunPct: number;   // 2
  jualIntiUsd: number;      // 5000
  tp1Pct: number;           // 30
  tp1Porsi: number;         // 0,5
  trailingPct: number;      // 25
  jedaKartuMenit: number;   // 15
}

export function opsiBaku(zonaLo: number): OpsiKawal {
  return {
    slHarga: Math.round(zonaLo * 0.975 * 1e8) / 1e8,
    slBacaan: 2, naikMinPct: 20, volTurunPct: 60, volBerturut: 2, holderTurunPct: 2,
    jualIntiUsd: 5000, tp1Pct: 30, tp1Porsi: 0.5, trailingPct: 25, jedaKartuMenit: 15,
  };
}

const pct = (a: number, b: number) => ((a - b) / b) * 100;

/**
 * INTI MURNI (diuji `uji-kawal-manual.ts`): dari status + satu bacaan → kartu yang layak dikirim.
 * Tidak menyentuh jaringan, DB, atau waktu sistem. Status diubah di tempat dan dikembalikan.
 */
export function evaluasiKawal(st: StatusKawal, b: BacaanKawal, o: OpsiKawal): { st: StatusKawal; kartu: KartuKawal[] } {
  const kartu: KartuKawal[] = [];
  if (st.keluar) return { st, kartu };
  const naikPct = pct(b.harga, st.hargaMasuk);
  if (b.harga > st.puncakHarga) st.puncakHarga = b.harga;
  if (naikPct >= o.naikMinPct) st.pernahNaik20 = true;
  if (b.holder !== null && b.holder > 0) st.puncakHolder = Math.max(st.puncakHolder ?? 0, b.holder);

  const boleh = (j: JenisKartu): boolean => b.kini - (st.kartuTerakhir[j] ?? 0) >= o.jedaKartuMenit * 60_000;
  const tandai = (j: JenisKartu, judul: string, alasan: string): void => {
    if (!boleh(j)) return;
    st.kartuTerakhir[j] = b.kini;
    kartu.push({ jenis: j, judul, alasan });
  };

  // (a) SL — dua bacaan berturut di bawah ambang
  if (b.harga < o.slHarga) {
    st.bawahBerturut += 1;
    if (st.bawahBerturut >= o.slBacaan) {
      tandai("sl", "🔴 KELUAR",
        `${st.bawahBerturut} bacaan berturut di bawah $${o.slHarga} — dasar zona support ditembus. Tesis support batal.`);
      st.keluar = true;
    }
  } else st.bawahBerturut = 0;

  // (b) volume mengempis setelah naik ≥ 20 %
  if (b.ember && b.ember.ember > st.emberTerakhir) {
    st.emberTerakhir = b.ember.ember;
    if (b.ember.vol > st.puncakVol) st.puncakVol = b.ember.vol;
    if (st.pernahNaik20 && st.puncakVol > 0) {
      if (b.ember.vol < st.puncakVol * (o.volTurunPct / 100)) st.volTurunBerturut += 1;
      else st.volTurunBerturut = 0;
      if (st.volTurunBerturut >= o.volBerturut) {
        tandai("volume", "🟠 AMBIL UNTUNG",
          `volume 5 mnt turun ${st.volTurunBerturut} ember berturut di bawah ${o.volTurunPct}% puncak ` +
          `($${Math.round(b.ember.vol).toLocaleString("en")} vs puncak $${Math.round(st.puncakVol).toLocaleString("en")}) padahal harga sudah pernah +${o.naikMinPct}%. ` +
          `Pembeli habis — jual sebagian/semua.`);
        st.volTurunBerturut = 0;
      }
    }
  }

  // (c) holder turun dari puncak
  if (b.holder !== null && b.holder > 0 && st.puncakHolder && st.puncakHolder > 0) {
    const turun = pct(st.puncakHolder, b.holder); // positif = holder berkurang
    if (turun >= o.holderTurunPct) {
      tandai("holder", "🟠 HOLDER TURUN",
        `holder ${st.puncakHolder} → ${b.holder} (−${turun.toFixed(1)}% dari puncak sejak masuk, ambang ${o.holderTurunPct}%).`);
    }
  }

  // (d) distribusi wallet besar — dihitung pada BIN 15 menit terakhir (bin non-tumpang-tindih, koreksi pemilik)
  if (b.jualInti15m !== null && b.jualInti15m >= o.jualIntiUsd) {
    tandai("distribusi", "⚠ DISTRIBUSI",
      `jual $${Math.round(b.jualInti15m).toLocaleString("en")} pada bin 15 mnt terakhir oleh wallet besar/inti${b.penjual ? ` (${b.penjual})` : ""} ≥ ambang $${o.jualIntiUsd.toLocaleString("en")}.`);
  }

  // BALIK ARAH (bukan exit): penjual mengering, pembeli mendominasi, harga kembali di atas zona
  if (b.balikArah?.ok) tandai("balik", "🟢 BALIK ARAH", b.balikArah.detail);

  // (e) TP bertahap + trailing
  if (!st.tp1 && naikPct >= o.tp1Pct) {
    st.tp1 = true;
    tandai("tp1", "🎯 TP1",
      `+${naikPct.toFixed(1)}% ≥ +${o.tp1Pct}% → saran jual ${Math.round(o.tp1Porsi * 100)}%, sisa dikawal trailing ${o.trailingPct}% dari puncak.`);
  } else if (st.tp1 && st.puncakHarga > 0 && b.harga <= st.puncakHarga * (1 - o.trailingPct / 100)) {
    tandai("trailing", "🎯 TRAILING KENA",
      `turun ${Math.abs(pct(b.harga, st.puncakHarga)).toFixed(1)}% dari puncak $${st.puncakHarga.toPrecision(4)} (ambang ${o.trailingPct}%) → keluarkan sisa.`);
    st.keluar = true;
  }
  return { st, kartu };
}

// ---------------------------------------------------------------------------------------------------------
// Sumber data (jaringan/DB) — tipis, dengan kegagalan yang jujur (null = tak terukur, bukan angka karangan)
// ---------------------------------------------------------------------------------------------------------

export interface LogTransfer { from: string; to: string; jumlah: bigint; blok?: number; ts?: number }

export interface HasilPindai { logs: LogTransfer[]; tsAkhir: number; blokAkhir: number; detikPerBlok: number; lengkap: boolean }

async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  for (const url of RPC_ARC) {
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12_000),
      });
      const j = (await r.json()) as { result?: T; error?: { message?: string } };
      if (j.error) continue;
      if (j.result !== undefined) return j.result;
    } catch { /* RPC berikutnya */ }
  }
  return null;
}

const alamatDariTopic = (t: string | undefined): string => "0x" + (t ?? "").slice(-40).toLowerCase();

/**
 * Transfer masuk/keluar POOL pada `menit` terakhir, LENGKAP dengan cap waktu per log.
 * null = RPC gagal (jangan dikira "sepi").
 *
 * Waktu blok Arc tidak persis 0,5 dtk, jadi laju blok DIKALIBRASI dari dua header (blok awal & blok akhir jendela)
 * — tanpa itu pengelompokan ke bin 5/15 menit akan meleset beberapa menit pada jendela satu jam.
 */
export async function pindaiTransferPool(ca: string, pool: string, menit: number): Promise<HasilPindai | null> {
  const blokHex = await rpc<string>("eth_blockNumber", []);
  if (!blokHex) return null;
  const kini = Number(BigInt(blokHex));
  const kepala = async (b: number): Promise<number | null> => {
    const h = await rpc<{ timestamp?: string }>("eth_getBlockByNumber", ["0x" + b.toString(16), false]);
    return h?.timestamp ? Number(BigInt(h.timestamp)) : null;
  };
  const taksiran = Math.max(1, Math.round(menit * 60 * BLOK_PER_DETIK));
  const [tsAkhirDetik, tsAwalDetik] = await Promise.all([kepala(kini), kepala(Math.max(0, kini - taksiran))]);
  if (tsAkhirDetik === null) return null;
  const detikPerBlok = tsAwalDetik !== null && tsAkhirDetik > tsAwalDetik
    ? (tsAkhirDetik - tsAwalDetik) / taksiran
    : 1 / BLOK_PER_DETIK;
  const dari = Math.max(0, kini - Math.round((menit * 60) / Math.max(detikPerBlok, 0.05)));
  const poolTopic = "0x" + pool.replace(/^0x/, "").toLowerCase().padStart(64, "0");
  const out: LogTransfer[] = [];
  let lengkap = true, ada = false;
  // dua panggilan: keluar pool (= beli) dan masuk pool (= jual). Rentang dipotong agar tidak kena batas hasil.
  //
  // KEJUJURAN DATA (uji lapangan 17 Sep 2026): satu potongan yang gagal membuat SATU rentang waktu kosong —
  // di kartu bin hasilnya terlihat seperti "bin tanpa penjual" alias sinyal palsu "penjual mengering". Karena itu
  // tiap potongan diulang sekali, dan kegagalan yang tersisa MENURUNKAN bendera `lengkap` (kartu menyebutnya).
  for (const topics of [[TOPIC_TRANSFER, poolTopic, null], [TOPIC_TRANSFER, null, poolTopic]] as const) {
    for (let b = dari; b <= kini; b += 1500) {
      const akhir = Math.min(b + 1499, kini);
      const ambil = () => rpc<Array<{ topics: string[]; data: string; blockNumber?: string }>>("eth_getLogs", [{
        address: ca, topics, fromBlock: "0x" + b.toString(16), toBlock: "0x" + akhir.toString(16),
      }]);
      let logs = await ambil();
      if (logs === null) { await new Promise((r) => setTimeout(r, 700)); logs = await ambil(); }
      if (logs === null) { lengkap = false; continue; }
      ada = true;
      for (const l of logs) {
        const blok = l.blockNumber ? Number(BigInt(l.blockNumber)) : kini;
        out.push({
          from: alamatDariTopic(l.topics[1]), to: alamatDariTopic(l.topics[2]),
          jumlah: BigInt(l.data.slice(0, 66) || "0x0"), blok,
          ts: (tsAkhirDetik - (kini - blok) * detikPerBlok) * 1000,
        });
      }
      await new Promise((r) => setTimeout(r, 150)); // jangan mem-burst RPC publik Arc
    }
  }
  if (!ada) return null; // tidak ada satu pun potongan yang terbaca → tandai tak terukur
  return { logs: out, tsAkhir: tsAkhirDetik * 1000, blokAkhir: kini, detikPerBlok, lengkap };
}

// ---------------------------------------------------------------------------------------------------------
// BIN NON-TUMPANG-TINDIH (koreksi pemilik 17 Sep 2026): jendela kumulatif mundur (1/3/6/24 jam) didominasi
// penjualan lama dan hampir tidak pernah berbalik positif, jadi tidak berguna untuk keputusan "sekarang".
// Arus dibaca sebagai DERET bin terpisah: 6 × 5 menit dan 4 × 15 menit, masing-masing berdiri sendiri.
// ---------------------------------------------------------------------------------------------------------

export interface BinArus {
  mulai: number; akhir: number;
  beliUsd: number; jualUsd: number; netto: number;
  pembeli: number; penjual: number;
  jualBesar: number;                        // jumlah wallet dengan jual ≥ ambangBesarUsd di bin ini
  jualWallet: Array<[string, number]>;      // penjual per wallet (USD), terbesar dulu
}

/** Kelompokkan log ke `jumlah` bin `lebarMenit` menit yang TIDAK tumpang tindih, berakhir di `akhirMs` (lama → baru). */
export function binArus(
  logs: LogTransfer[], pool: string, harga: number, desimal: number,
  akhirMs: number, lebarMenit: number, jumlah: number, ambangBesarUsd = 1000,
): BinArus[] {
  const P = pool.toLowerCase();
  const lebar = lebarMenit * 60_000;
  const nilai = (j: bigint): number => (Number(j) / 10 ** desimal) * harga;
  const bins: BinArus[] = [];
  for (let i = jumlah - 1; i >= 0; i--) {
    bins.push({ mulai: akhirMs - (i + 1) * lebar, akhir: akhirMs - i * lebar, beliUsd: 0, jualUsd: 0, netto: 0, pembeli: 0, penjual: 0, jualBesar: 0, jualWallet: [] });
  }
  const pembeliSet = bins.map(() => new Set<string>());
  const jualPeta = bins.map(() => new Map<string, number>());
  for (const l of logs) {
    const ts = l.ts ?? akhirMs;
    const idx = bins.findIndex((b) => ts >= b.mulai && ts < b.akhir);
    if (idx < 0) continue;
    if (l.from === P && l.to !== P) { bins[idx]!.beliUsd += nilai(l.jumlah); pembeliSet[idx]!.add(l.to); }
    else if (l.to === P && l.from !== P) { const v = nilai(l.jumlah); bins[idx]!.jualUsd += v; jualPeta[idx]!.set(l.from, (jualPeta[idx]!.get(l.from) ?? 0) + v); }
  }
  bins.forEach((b, i) => {
    b.netto = b.beliUsd - b.jualUsd;
    b.pembeli = pembeliSet[i]!.size;
    b.penjual = jualPeta[i]!.size;
    b.jualWallet = [...jualPeta[i]!.entries()].sort((a, c) => c[1] - a[1]);
    b.jualBesar = b.jualWallet.filter(([, v]) => v >= ambangBesarUsd).length;
  });
  return bins;
}

export interface VonisArus { teks: "YA" | "SEBAGIAN" | "BELUM"; mengering: boolean; dominan: boolean; kemiringan: number; balikArah: boolean }

/**
 * Vonis "penjual mengering & pembeli mendominasi" + pemicu BALIK ARAH.
 *   • kemiringan  = netto 3 bin terakhir − netto 3 bin sebelumnya (pada deret 5 menit);
 *   • mengering   = jual ≥$1k pada bin 15 menit terakhir ≤ 1 DAN tidak lebih banyak dari bin sebelumnya;
 *   • dominan     = netto 3 bin 5 menit terakhir > 0 DAN pembeli unik > penjual unik pada jendela yang sama;
 *   • balikArah   = 3 bin 15 menit berturut netto positif, jual ≥$1k ≤ 1 per bin, dan harga ≥ batas atas zona.
 */
export function vonisArus(bin5: BinArus[], bin15: BinArus[], harga: number, zonaHi: number): VonisArus {
  const akhir3 = bin5.slice(-3), awal3 = bin5.slice(-6, -3);
  const jml = (b: BinArus[], f: (x: BinArus) => number) => b.reduce((a, x) => a + f(x), 0);
  const kemiringan = jml(akhir3, (x) => x.netto) - jml(awal3, (x) => x.netto);
  const t15 = bin15[bin15.length - 1], s15 = bin15[bin15.length - 2];
  const mengering = !!t15 && t15.jualBesar <= 1 && (!s15 || t15.jualBesar <= s15.jualBesar);
  const dominan = jml(akhir3, (x) => x.netto) > 0 && jml(akhir3, (x) => x.pembeli) > jml(akhir3, (x) => x.penjual);
  const tiga15 = bin15.slice(-3);
  const balikArah = tiga15.length === 3 && tiga15.every((b) => b.netto > 0 && b.jualBesar <= 1) && harga >= zonaHi;
  return { teks: mengering && dominan ? "YA" : mengering || dominan ? "SEBAGIAN" : "BELUM", mengering, dominan, kemiringan, balikArah };
}

/** Ember 5 menit TERTUTUP terakhir dari radar Arc (arc_pool_5m). */
export function emberTerakhir(pool: string, kini = Date.now()): { ember: number; vol: number } | null {
  try {
    const r = getDb().prepare(
      "SELECT ember, vol_usd FROM arc_pool_5m WHERE pool_id = ? AND ember < ? ORDER BY ember DESC LIMIT 1",
    ).get(pool.toLowerCase(), Math.floor(kini / 300_000) * 300_000) as { ember: number; vol_usd: number } | undefined;
    return r ? { ember: r.ember, vol: r.vol_usd } : null;
  } catch { return null; }
}

/** Ember 5 menit pada jendela `menit` terakhir (kartu arus). */
export function emberJendela(pool: string, menit: number, kini = Date.now()): Array<{ ember: number; vol: number; nBeli: number; nJual: number; tutup: number | null }> {
  try {
    const rows = getDb().prepare(
      "SELECT ember, vol_usd, n_beli, n_jual, harga_tutup FROM arc_pool_5m WHERE pool_id = ? AND ember >= ? ORDER BY ember",
    ).all(pool.toLowerCase(), kini - menit * 60_000) as Array<{ ember: number; vol_usd: number; n_beli: number; n_jual: number; harga_tutup: number | null }>;
    return rows.map((r) => ({ ember: r.ember, vol: r.vol_usd, nBeli: r.n_beli, nJual: r.n_jual, tutup: r.harga_tutup }));
  } catch { return []; }
}

/** Holder dari baris token (bila kolektor mengisinya untuk chain ini); null = tak terukur. */
export function holderToken(chain: string, ca: string): number | null {
  const t = getTokenByAddress(chain, ca);
  return t && t.holder_count && t.holder_count > 0 ? t.holder_count : null;
}

export interface ArusWallet {
  netoUsd: number;
  beliUsd: number;
  jualUsd: number;
  pembeli: number;
  penjual: number;
  pembeliBaru: number;
  besarTambah: Array<{ wallet: string; usd: number }>;
  besarKurang: Array<{ wallet: string; usd: number }>;
  jualTerbesar: { wallet: string; usd: number } | null;
}

/** Ringkas log transfer pool menjadi arus USD (harga dipakai untuk menilai jumlah token). */
export function ringkasArus(
  logs: LogTransfer[], pool: string, harga: number, desimal: number, dikenal: Set<string>,
): ArusWallet {
  const P = pool.toLowerCase();
  const beli = new Map<string, number>(), jual = new Map<string, number>();
  const nilai = (j: bigint): number => (Number(j) / 10 ** desimal) * harga;
  for (const l of logs) {
    if (l.from === P && l.to !== P) beli.set(l.to, (beli.get(l.to) ?? 0) + nilai(l.jumlah));
    else if (l.to === P && l.from !== P) jual.set(l.from, (jual.get(l.from) ?? 0) + nilai(l.jumlah));
  }
  const beliUsd = [...beli.values()].reduce((a, b) => a + b, 0);
  const jualUsd = [...jual.values()].reduce((a, b) => a + b, 0);
  const neto = new Map<string, number>();
  for (const [w, v] of beli) neto.set(w, (neto.get(w) ?? 0) + v);
  for (const [w, v] of jual) neto.set(w, (neto.get(w) ?? 0) - v);
  const urut = [...neto.entries()].sort((a, b) => b[1] - a[1]);
  const jualUrut = [...jual.entries()].sort((a, b) => b[1] - a[1]);
  return {
    netoUsd: beliUsd - jualUsd, beliUsd, jualUsd,
    pembeli: beli.size, penjual: jual.size,
    pembeliBaru: [...beli.keys()].filter((w) => !dikenal.has(w)).length,
    // ambang $1 membuang wallet yang netto-nya nol (beli lalu jual sama besar) — bukan "wallet besar"
    besarTambah: urut.filter(([, v]) => v >= 1).slice(0, 5).map(([wallet, usd]) => ({ wallet, usd })),
    besarKurang: urut.filter(([, v]) => v <= -1).reverse().slice(0, 5).map(([wallet, usd]) => ({ wallet, usd: -usd })),
    jualTerbesar: jualUrut[0] ? { wallet: jualUrut[0][0], usd: jualUrut[0][1] } : null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Tick & kartu
// ---------------------------------------------------------------------------------------------------------

const KV_ST = (ca: string) => `kawal_manual_st_${ca.toLowerCase()}`;
const KV_DIKENAL = (ca: string) => `kawal_manual_wallet_${ca.toLowerCase()}`;
const KV_SCAN = (ca: string) => `kawal_manual_scan_${ca.toLowerCase()}`;
const KV_ARUS = (ca: string) => `kawal_manual_arus_${ca.toLowerCase()}`;

const potong = (w: string) => `${w.slice(0, 6)}…${w.slice(-4)}`;
const uang = (n: number) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);

export const KV_POS = (ca: string) => `kawal_manual_pos_${ca.toLowerCase()}`;

export function daftarPosisi(): PosisiKawal[] {
  const c = getConfig().kawalManual;
  if (!c?.aktif) return [];
  return c.posisi.map((p) => ({ ...p, posisiId: p.posisiId ?? (Number(kvGet(KV_POS(p.ca)) ?? 0) || null) }));
}

/** Harga pool on-chain; dua bacaan (last look) bila `konfirmasi` — pola penjagaHarga sebelum SL. */
export async function hargaPool(p: PosisiKawal, konfirmasi = false): Promise<number | null> {
  const h = await hargaPoolOnChain(p.chain, p.pool, p.ca);
  if (!konfirmasi || h === null) return h;
  const h2 = await hargaPoolOnChain(p.chain, p.pool, p.ca);
  return h2 ?? h;
}

export interface HasilArus { arus: ArusWallet; bin5: BinArus[]; bin15: BinArus[]; vonis: VonisArus; dikenal: Set<string>; lengkap: boolean }

/**
 * Pemindaian transfer + arus BIN, dijalankan paling sering tiap `scanMenit`; hasil disimpan di kv.
 * `menit` = panjang jendela yang dipindai (60 untuk kartu arus: 6 bin 5 mnt + 4 bin 15 mnt).
 */
async function segarkanArus(p: PosisiKawal, harga: number, menit: number, kini: number): Promise<HasilArus | null> {
  const hasil = await pindaiTransferPool(p.ca, p.pool, menit);
  if (hasil === null) return null;
  const dikenal = new Set(kvGetJson<string[]>(KV_DIKENAL(p.ca), []));
  const dec = getConfig().kawalManual.desimalToken;
  const arus = ringkasArus(hasil.logs, p.pool, harga, dec, dikenal);
  const akhir = hasil.tsAkhir;
  const bin5 = binArus(hasil.logs, p.pool, harga, dec, akhir, 5, 6);
  const bin15 = binArus(hasil.logs, p.pool, harga, dec, akhir, 15, Math.max(1, Math.floor(menit / 15)));
  const vonisMentah = vonisArus(bin5, bin15, harga, p.zonaHi);
  // Pindaian tidak lengkap hanya boleh MENGURANGI keyakinan: "mengering" & BALIK ARAH dimatikan, sedangkan
  // DISTRIBUSI tetap sah (jual yang TERLIHAT tetap nyata; data hilang hanya bisa membuat angkanya terlalu kecil).
  const vonis: VonisArus = hasil.lengkap ? vonisMentah
    : { ...vonisMentah, mengering: false, balikArah: false, teks: vonisMentah.dominan ? "SEBAGIAN" : "BELUM" };
  for (const b of arus.besarTambah) dikenal.add(b.wallet);
  kvSetJson(KV_DIKENAL(p.ca), [...dikenal].slice(-500));
  kvSetJson(KV_ARUS(p.ca), { pada: kini, menit, arus, bin5, bin15, vonis, lengkap: hasil.lengkap });
  kvSet(KV_SCAN(p.ca), String(kini));
  return { arus, bin5, bin15, vonis, dikenal, lengkap: hasil.lengkap };
}

/** Satu tick pengawalan (baku 30 dtk). Aman dipanggil dari job bot maupun proses terpisah. */
export async function kawalManualTick(kini = Date.now()): Promise<void> {
  for (const p of daftarPosisi()) {
    try {
      const o = opsiBaku(p.zonaLo);
      const stLama = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null);
      if (stLama?.keluar) continue;
      let harga = await hargaPool(p);
      if (harga === null) { logger.warn(`kawal-manual ${p.symbol ?? p.ca}: harga pool tidak terbaca`); continue; }
      // harga masuk: dari config bila diisi pemilik, kalau 0 → harga pool saat pengawalan DIMULAI (sekali saja)
      const st = stLama ?? statusAwal(p.hargaMasuk > 0 ? p.hargaMasuk : harga, kini);
      if (harga < o.slHarga) harga = (await hargaPool(p, true)) ?? harga; // last look sebelum SL
      // arus wallet disegarkan hemat (scanMenit), dipakai untuk aturan distribusi
      const cfg = getConfig().kawalManual;
      let jual15: number | null = null, penjual: string | null = null;
      let balik: { ok: boolean; detail: string } | null = null;
      const scanLalu = Number(kvGet(KV_SCAN(p.ca)) ?? 0);
      if (kini - scanLalu >= cfg.scanMenit * 60_000) {
        const h = await segarkanArus(p, harga, 45, kini);
        if (h) {
          // BIN 15 menit TERAKHIR (bukan jendela kumulatif): jual oleh wallet yang kita kenal besar,
          // atau wallet mana pun yang sendirian menjual ≥ ambang.
          const bin = h.bin15[h.bin15.length - 1];
          const besar = (bin?.jualWallet ?? []).filter(([w, v]) => h.dikenal.has(w) || v >= o.jualIntiUsd);
          jual15 = besar.reduce((a, [, v]) => a + v, 0);
          penjual = besar[0] ? potong(besar[0][0]) : null;
          const t3 = h.bin15.slice(-3);
          balik = {
            ok: h.vonis.balikArah,
            detail: `3 bin 15 mnt berturut netto positif (${t3.map((b) => (b.netto >= 0 ? "+" : "−") + uang(Math.abs(b.netto))).join(" → ")}), ` +
              `jual ≥$1k ≤ 1 per bin (${t3.map((b) => b.jualBesar).join("/")}), harga ${harga.toPrecision(4)} ≥ batas atas zona ${p.zonaHi}.`,
          };
        }
      }
      const { st: baru, kartu } = evaluasiKawal(st, {
        kini, harga, ember: emberTerakhir(p.pool, kini), holder: holderToken(p.chain, p.ca),
        jualInti15m: jual15, penjual, balikArah: balik,
      }, o);
      kvSetJson(KV_ST(p.ca), baru);
      for (const k of kartu) kirimKartu(p, k, harga, baru);
    } catch (err) {
      logger.warn({ err: String(err) }, `kawal-manual ${p.symbol ?? p.ca}: tick gagal`);
    }
  }
}

export function teksKartu(p: PosisiKawal, k: KartuKawal, harga: number, st: StatusKawal): string {
  const pnl = pct(harga, st.hargaMasuk);
  return (
    `${k.judul} $${p.symbol ?? "?"} (posisi MANUAL pemilik${p.posisiId ? ` · cermin #${p.posisiId}` : ""})\n` +
    `Harga ${harga.toPrecision(4)} · masuk ${st.hargaMasuk.toPrecision(4)} · PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}%\n` +
    `Puncak sejak masuk ${st.puncakHarga.toPrecision(4)} · zona support ${p.zonaLo}–${p.zonaHi}\n` +
    `Alasan: ${k.alasan}\n` +
    `CA:\n\`${p.ca}\``
  );
}

function kirimKartu(p: PosisiKawal, k: KartuKawal, harga: number, st: StatusKawal): void {
  const teks = teksKartu(p, k, harga, st);
  notifySinyal(teks);
  notifyArc(teks);
  logger.info(`kawal-manual: kartu ${k.jenis} $${p.symbol ?? p.ca} @ ${harga}`);
}

const tandaUang = (n: number) => `${n >= 0 ? "+" : "−"}${uang(Math.abs(n))}`;

/** Satu baris deret bin: netto tiap bin, lama → baru. */
export function barisBin(label: string, bins: BinArus[]): string[] {
  return [
    `${label} netto: ${bins.map((b) => tandaUang(b.netto)).join(" | ")}`,
    `${label} beli/jual: ${bins.map((b) => `${uang(b.beliUsd)}/${uang(b.jualUsd)}`).join(" | ")}`,
    `${label} pembeli·penjual (jual≥$1k): ${bins.map((b) => `${b.pembeli}·${b.penjual}(${b.jualBesar})`).join(" | ")}`,
  ];
}

/**
 * Kartu ARUS — hanya ke notifySinyal, sesuai permintaan pemilik.
 * BIN NON-TUMPANG-TINDIH (koreksi pemilik 17 Sep 2026): 6 × 5 menit + 4 × 15 menit, bukan jendela kumulatif.
 */
export async function kartuArus(p: PosisiKawal, menit = 60, kini = Date.now()): Promise<string | null> {
  const harga = await hargaPool(p);
  if (harga === null) return null;
  const st = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null) ?? statusAwal(p.hargaMasuk > 0 ? p.hargaMasuk : harga, kini);
  const h = await segarkanArus(p, harga, Math.max(menit, 60), kini);
  const ember = emberJendela(p.pool, 30, kini);
  const vol = ember.reduce((a, b) => a + b.vol, 0);
  const nBeli = ember.reduce((a, b) => a + b.nBeli, 0), nJual = ember.reduce((a, b) => a + b.nJual, 0);
  const holder = holderToken(p.chain, p.ca);
  const diZona = harga >= p.zonaLo && harga <= p.zonaHi;
  const pnl = pct(harga, st.hargaMasuk);
  const kepala = `📊 ARUS $${p.symbol ?? "?"} · harga ${harga.toPrecision(4)} (${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}% dari masuk ${st.hargaMasuk.toPrecision(4)})`;
  const ekor = [
    `Volume radar 30 mnt ${uang(vol)} · ${nBeli} beli / ${nJual} jual · holder ${holder === null ? "tak terukur" : holder}`,
    `Zona ${p.zonaLo}–${p.zonaHi}: harga ${diZona ? "DI DALAM zona" : harga > p.zonaHi ? `di ATAS zona (+${pct(harga, p.zonaHi).toFixed(1)}%)` : `di BAWAH zona (${pct(harga, p.zonaLo).toFixed(1)}%)`} · SL kartu $${opsiBaku(p.zonaLo).slHarga.toPrecision(4)}`,
    `CA:\n\`${p.ca}\``,
  ];
  if (!h) return [kepala, "Arus wallet: TAK TERUKUR (RPC arc tidak menjawab) — bin 5/15 mnt tidak dibuat.", ...ekor].join("\n");
  const seri15 = h.bin15.map((b) => b.jualBesar).join(" → ");
  return [
    kepala,
    ...(h.lengkap ? [] : ["⚠ sebagian jendela tidak terbaca RPC — bin di bawah ini KURANG, 'mengering' & BALIK ARAH dimatikan."]),
    ...barisBin("5 mnt ×6", h.bin5),
    ...barisBin("15 mnt ×4", h.bin15),
    `Kemiringan (netto 3 bin terakhir − 3 sebelumnya): ${tandaUang(h.vonis.kemiringan)} · deret jual≥$1k/15 mnt: ${seri15}`,
    `Penjual mengering & pembeli mendominasi: ${h.vonis.teks} (mengering ${h.vonis.mengering ? "ya" : "belum"}, pembeli dominan ${h.vonis.dominan ? "ya" : "belum"})`,
    `Wallet besar: +${h.arus.besarTambah.slice(0, 3).map((w) => `${potong(w.wallet)} ${uang(w.usd)}`).join(", ") || "—"} · −${h.arus.besarKurang.slice(0, 3).map((w) => `${potong(w.wallet)} ${uang(w.usd)}`).join(", ") || "—"}`,
    ...ekor,
  ].join("\n");
}

/** Job arus: kirim kartu arus untuk tiap posisi yang masih dikawal. */
export async function kawalArusTick(kini = Date.now()): Promise<void> {
  for (const p of daftarPosisi()) {
    try {
      const st = kvGetJson<StatusKawal | null>(KV_ST(p.ca), null);
      if (st?.keluar) continue;
      const teks = await kartuArus(p, 60, kini);
      if (teks) notifySinyal(teks);
    } catch (err) {
      logger.warn({ err: String(err) }, `kawal-manual arus ${p.symbol ?? p.ca} gagal`);
    }
  }
}
