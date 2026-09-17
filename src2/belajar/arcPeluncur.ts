// PENGENALAN PELUNCUR ARC (17 Sep 2026) — atribusi diperbaiki, lihat docs/riset/atribusi-peluncur-arc.md.
//
// SEJARAH SINGKAT. Audit 30 pool "sel sniper" Riset N (docs/riset/audit-arc-30.md) menemukan 167/168 event
// likuiditas datang dari SATU alamat 0x6049c9a0… dan menyimpulkan "satu peluncur". Modul ini lalu memakai
// alamat itu sebagai kunci peluncur dan menaruhnya di daftar hitam config (17 Sep 18:04).
//
// ITU SALAH. Verifikasi RPC + dokumentasi resmi Uniswap membuktikan 0x6049c9a0e26405c0985f9e3685c87d0ae917f82b
// adalah **PositionManager v4 resmi Arc** — kontrak infrastruktur bersama:
//     name() = "Uniswap v4 Positions NFT" · symbol() = "UNI-V4-POSM" · nextTokenId() = 163.050
//     poolManager() = 0x8366a39c… (PoolManager singleton) · permit2() = 0x000000000022d473… kanonik
// `sender` (topics[2]) event ModifyLiquidity V4 adalah msg.sender ke PoolManager, jadi untuk SETIAP orang yang
// memakai antarmuka Uniswap normal nilainya selalu PositionManager. Memakainya sebagai identitas peluncur
// memblokir 97,3 % seluruh pool Arc 24 jam (97.843 dari 100.519) padahal rug-rate nyata seluruh chain 2,0 %.
//
// ATRIBUSI YANG BENAR (diukur, §2 dokumen riset):
//   • pemilik LP  = `tx.from` transaksi ModifyLiquidity (arc_pool.lp_owner), BUKAN `sender` di log.
//   • pemilik NFT = penerima Transfer ERC-721 dari 0x0 di PositionManager (sama dgn tx.from pada 24/30 pool audit).
//   • deployer    = arc_pool.deployer; pada 30/30 pool sel audit deployer = pemilik LP (dompet segar per token).
//   • pendana     = pengirim dana native pertama ke pemilik LP. 11 dompet segar → 28 pendana berbeda, dan 4
//     pendana yang berulang semuanya hot wallet (nonce 1.277–1.512). TIDAK ADA satu dompet induk.
//   → Vonisnya: bukan satu operator, bukan beberapa, melainkan **template peluncuran publik yang dipakai
//     banyak orang berbeda** (60 pool acak → 50 pemilik LP; 30 pool sel audit → 28 pemilik LP).
//
// KUNCI PELUNCUR SEKARANG punya DUA lapis, dan keduanya dihitung dari data yang sama:
//   1. PELUNCUR  `induk|kodeHash` — induk = pemilik LP (atau pendana induk bila diketahui). Identitas pelaku.
//   2. TEMPLATE  `*|kodeHash`     — hash bytecode token saja. BUKAN identitas (Astra benar: bytecode identik
//      bisa datang dari factory publik), melainkan LABEL RISIKO, dan datanya membedakan dengan tajam:
//      template 0x3684b7d8… 51 pool sampel rug 0 %, sedangkan template sel audit 0xb37bb4c9… rug 93 %.
// Position manager / router / PoolManager TIDAK PERNAH lagi boleh menjadi kunci (daftar INFRA_ARC di bawah).
//
// BATAS YANG DIPEGANG JUJUR:
//   • USDC per event adalah ESTIMASI pada harga LAHIR pool (sqrt0). Yang dipakai hanya rasio "ditarik /
//     disetor", bukan angka dolar mutlak.
//   • Penyebut rug-rate hanya pool yang umurnya SUDAH melewati jendela 60 menit (kolom n_matang).
//   • Pemilik LP baris lama TIDAK bisa diisi surut (tx.from tidak pernah disimpan); pool tanpa atribusi
//     berstatus "belum", bukan "hitam". Gerbang yang tidak tahu harus diam, bukan menolak.
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

/**
 * Kontrak infrastruktur BERSAMA Arc (Uniswap v4 + router launchpad terverifikasi). Alamat di sini tidak pernah
 * menjadi kunci peluncur dan tidak pernah bisa dihitamkan: memblokirnya = memblokir seluruh chain.
 * Sumber: eth_getCode/eth_call langsung + https://developers.uniswap.org/contracts/v4/deployments (Arc 5042).
 */
export const INFRA_ARC = new Set([
  "0x6049c9a0e26405c0985f9e3685c87d0ae917f82b", // PositionManager v4 ("Uniswap v4 Positions NFT")
  "0x8366a39cc670b4001a1121b8f6a443a643e40951", // PoolManager v4 (singleton)
  "0x4fca4a51ab4f23a7447b3284fbd7d73289a89fb1", // Universal Router
  "0x8dc178efb8111bb0973dd9d722ebeff267c98f94", // V4 Quoter
  "0xf3334192d15450cdd385c8b70e03f9a6bd9e673b", // StateView
  "0x000000000022d473030f116ddee9f6b43ac78ba3", // Permit2
  "0x43d894e229a008c72e96872739719b9cfda941d5", // router "148/149" hasil-rr — kontrak 20.472 byte, bukan wallet
  "0xb021be536808f551b31789422fd28a6c9c6e97da", // router peluncuran yang dipakai 47/60 pool sampel 24 j
]);

/** true bila alamat ini kontrak infrastruktur bersama (tidak boleh jadi identitas pelaku). */
export const infraArc = (a: string | null | undefined): boolean => !!a && INFRA_ARC.has(a.toLowerCase());

// ---------------------------------------------------------------------------------------------------------
// Inti murni (diuji tanpa DB & tanpa jaringan di src2/alat/uji-arc-peluncur.ts)
// ---------------------------------------------------------------------------------------------------------
export interface EventLiq {
  pada: number;
  /** USDC bertanda yang masuk (+) / keluar (−) pada event ini, pada harga lahir pool. */
  usdcDelta: number;
  /** |usdcDelta| bila event ini penarikan, 0 bila setoran. */
  usdcTarik: number;
}

export interface PoolPeluncur {
  id: string;
  /**
   * INDUK peluncur: pemilik LP (`arc_pool.lp_owner` = tx.from ModifyLiquidity) atau pendana induknya.
   * null = atribusi belum ada. TIDAK PERNAH position manager/router (lihat INFRA_ARC).
   */
  induk: string | null;
  kodeHash: string | null;
  /** volume swap USD pool ini di jendela data yang tersedia */
  volUsd: number;
  /** event ModifyLiquidity, urut waktu (blok, logIndex) */
  liq: EventLiq[];
}

export interface OpsiPeluncur {
  kini: number;
  rugJendelaMenit: number;
  rugTarikPct: number;
  bertahanJam: number;
  bertahanVolUsd: number;
}

export interface StatPool {
  t0: number;
  setor: number;
  tarik: number;
  rug: boolean;
  /** detik dari setoran pertama sampai ambang tarik terlewati */
  detikRug: number | null;
  /** umur pool sudah melewati jendela rug → boleh masuk penyebut rug-rate */
  matang: boolean;
  bertahan: boolean;
}

/** Riwayat likuiditas satu pool → rug / bertahan. Pool tanpa setoran sama sekali dikembalikan null (bukan data). */
export function statPool(p: PoolPeluncur, o: OpsiPeluncur): StatPool | null {
  if (p.liq.length === 0) return null;
  const urut = [...p.liq].sort((a, b) => a.pada - b.pada);
  const t0 = urut[0]?.pada ?? 0;
  const jendelaMs = o.rugJendelaMenit * 60_000;
  const ambang = o.rugTarikPct / 100;
  let setor = 0, tarik = 0, rug = false, detikRug: number | null = null;
  for (const e of urut) {
    if (e.usdcDelta > 0) setor += e.usdcDelta;
    if (e.usdcTarik > 0) tarik += e.usdcTarik;
    if (!rug && setor > 0 && e.pada - t0 <= jendelaMs && tarik >= ambang * setor) {
      rug = true;
      detikRug = Math.max(0, (e.pada - t0) / 1000);
    }
  }
  if (setor <= 0) return null;
  const umurMs = o.kini - t0;
  return {
    t0, setor, tarik, rug, detikRug,
    matang: umurMs >= jendelaMs,
    bertahan: !rug && umurMs >= o.bertahanJam * 3_600_000 && p.volUsd > o.bertahanVolUsd,
  };
}

/** Baris ringkasan: satu PELUNCUR (induk|kodeHash) atau satu TEMPLATE (*|kodeHash). */
export interface BarisPeluncur {
  kunci: string;
  jenis: "peluncur" | "template";
  /** pemilik LP / pendana induk; "*" untuk baris template. */
  induk: string;
  kodeHash: string;
  nPool24: number; nPool72: number;
  nMatang24: number; nMatang72: number;
  nRug24: number; nRug72: number;
  medDetikRug: number | null;
  medUsdcSetor: number | null;
  nBertahan: number;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const t = s.length >> 1;
  const a = s[t] ?? 0, b = s[t - 1] ?? a;
  return s.length % 2 ? a : (a + b) / 2;
}

/** Rug-rate 24 jam: hanya pool matang yang jadi penyebut; null bila belum ada satu pun pool matang. */
export function rugRate24(b: BarisPeluncur): number | null {
  return b.nMatang24 > 0 ? b.nRug24 / b.nMatang24 : null;
}

/** Kunci peluncur baku. Induk infrastruktur/kosong → null (tidak ada identitas yang bisa dipertanggungjawabkan). */
export function kunciPeluncur(induk: string | null | undefined, kodeHash: string | null | undefined): string | null {
  const i = (induk ?? "").toLowerCase().trim();
  if (!i || infraArc(i)) return null;
  return `${i}|${kodeHash ?? "?"}`;
}

/** Kunci template (bytecode token saja). Label risiko, bukan identitas. */
export function kunciTemplate(kodeHash: string | null | undefined): string | null {
  const k = (kodeHash ?? "").trim();
  return !k || k === "?" ? null : `*|${k}`;
}

/**
 * Semua pool 72 jam terakhir → baris per PELUNCUR dan per TEMPLATE. Satu pool menyumbang ke keduanya:
 * `induk|kode` (bila atribusinya sudah ada) dan `*|kode` (bila bytecode tokennya sudah diambil).
 */
export function agregatPeluncur(pools: PoolPeluncur[], o: OpsiPeluncur): BarisPeluncur[] {
  const batas24 = o.kini - 24 * 3_600_000;
  const kelompok = new Map<string, { jenis: "peluncur" | "template"; induk: string; kodeHash: string; stat: StatPool[] }>();
  const tambah = (kunci: string, jenis: "peluncur" | "template", induk: string, kodeHash: string, st: StatPool): void => {
    let g = kelompok.get(kunci);
    if (!g) { g = { jenis, induk, kodeHash, stat: [] }; kelompok.set(kunci, g); }
    g.stat.push(st);
  };
  for (const p of pools) {
    const st = statPool(p, o);
    if (!st) continue;
    const kodeHash = p.kodeHash ?? "?";
    const kp = kunciPeluncur(p.induk, kodeHash);
    if (kp) tambah(kp, "peluncur", (p.induk ?? "").toLowerCase(), kodeHash, st);
    const kt = kunciTemplate(kodeHash);
    if (kt) tambah(kt, "template", "*", kodeHash, st);
  }
  const out: BarisPeluncur[] = [];
  for (const [kunci, g] of kelompok) {
    const p24 = g.stat.filter((s) => s.t0 >= batas24);
    const m24 = p24.filter((s) => s.matang), m72 = g.stat.filter((s) => s.matang);
    out.push({
      kunci, jenis: g.jenis, induk: g.induk, kodeHash: g.kodeHash,
      nPool24: p24.length, nPool72: g.stat.length,
      nMatang24: m24.length, nMatang72: m72.length,
      nRug24: m24.filter((s) => s.rug).length, nRug72: m72.filter((s) => s.rug).length,
      medDetikRug: median(g.stat.filter((s) => s.rug && s.detikRug !== null).map((s) => s.detikRug as number)),
      medUsdcSetor: median(g.stat.map((s) => s.setor)),
      nBertahan: g.stat.filter((s) => s.bertahan).length,
    });
  }
  // Peluncur paling sibuk 24 jam dulu; seri dipecah oleh jumlah pool 72 jam supaya urutannya stabil.
  out.sort((a, b) => b.nPool24 - a.nPool24 || b.nPool72 - a.nPool72 || a.kunci.localeCompare(b.kunci));
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// GERBANG PELUNCUR
//
// NALA lolos SEMUA saringan anti-rug arcMikro lalu likuiditasnya ditarik, karena setiap saringan itu menilai
// TOKEN sedangkan yang busuk adalah PELUNCURNYA. Itu tetap benar. Yang salah adalah SIAPA yang disebut
// peluncur: position manager (infrastruktur) dan bukan pemilik LP.
//
// Status yang dipakai semua kartu Arc — dihitung dari dua lapis, peluncur dulu lalu template:
//   hitam  = kunci peluncur/template ada di daftar hitam config, ATAU rug-rate peluncur ≥ hitamRugPct atas
//            ≥ hitamMinPool pool matang, ATAU rug-rate template ≥ hitamRugPct atas ≥ templateMinPool → TOLAK
//   abu    = rug-rate abuRugPct–hitamRugPct, ATAU pool matang < hitamMinPool tetapi sudah ada ≥ 1 rug → kartu + ⚠
//   putih  = rug-rate < abuRugPct atas ≥ hitamMinPool pool matang → kartu + ✅
//   belum  = belum ada atribusi / belum ada pool matang → kartu + ❔  (gerbang yang tidak tahu harus DIAM)
// ---------------------------------------------------------------------------------------------------------
export type StatusPeluncur = "hitam" | "abu" | "putih" | "belum";

export interface OpsiGerbang {
  /**
   * Kunci yang selalu hitam, huruf kecil. Tiga bentuk diterima:
   *   "0xabc…"            → pemilik LP / pendana induk (semua template miliknya)
   *   "0xabc…|0xkode…"    → satu kunci peluncur penuh
   *   "*|0xkode…"         → satu template bytecode, siapa pun pemiliknya
   * Alamat infrastruktur (INFRA_ARC) DIABAIKAN di sini — memblokirnya memblokir seluruh chain.
   */
  hitam: string[];
  hitamMinPool: number;
  hitamRugPct: number;
  abuRugPct: number;
  /** penyebut minimum sebelum sebuah TEMPLATE (bukan identitas) boleh memvonis hitam sendirian. */
  templateMinPool: number;
}

export interface NilaiPeluncur {
  kunci: string | null;
  /** pemilik LP / pendana induk — identitas yang dipertanggungjawabkan. */
  induk: string | null;
  kodeHash: string | null;
  /** dari baris yang MEMVONIS (peluncur bila ada datanya, selain itu template). */
  jenis: "peluncur" | "template" | null;
  nPool72j: number;
  nMatang72j: number;
  nRug72j: number;
  /** rug / pool matang 72 jam; null bila belum ada pool matang. */
  rugRate: number | null;
  medianDetikRug: number | null;
  status: StatusPeluncur;
  alasan: string;
}

export const KOSONG_PELUNCUR: NilaiPeluncur = {
  kunci: null, induk: null, kodeHash: null, jenis: null, nPool72j: 0, nMatang72j: 0, nRug72j: 0,
  rugRate: null, medianDetikRug: null, status: "belum", alasan: "peluncur pool ini belum dikenali",
};

export function opsiGerbangDariConfig(): OpsiGerbang {
  const c = getConfig().arcPeluncur;
  return {
    hitam: c.hitam.map((x) => x.toLowerCase().trim()).filter((x) => x.length > 0 && !infraArc(x)),
    hitamMinPool: c.hitamMinPool, hitamRugPct: c.hitamRugPct, abuRugPct: c.abuRugPct,
    templateMinPool: c.templateMinPool,
  };
}

/** Daftar hitam config cocok dengan induk, kunci peluncur penuh, atau kunci template. */
function diDaftarHitam(induk: string | null, kodeHash: string | null, o: OpsiGerbang): boolean {
  const i = induk ? induk.toLowerCase() : null;
  if (i && infraArc(i)) return false; // infrastruktur tidak pernah dihitamkan
  const kp = kunciPeluncur(i, kodeHash), kt = kunciTemplate(kodeHash);
  return o.hitam.some((h) => (i !== null && h === i) || (kp !== null && h === kp) || (kt !== null && h === kt));
}

function vonisDariBaris(b: BarisPeluncur, minPool: number, o: OpsiGerbang): { status: StatusPeluncur; alasan: string } {
  const pct = b.nMatang72 > 0 ? (100 * b.nRug72) / b.nMatang72 : null;
  const apa = b.jenis === "template" ? "template bytecode" : "peluncur";
  if (pct === null) return { status: "belum", alasan: `belum ada pool matang dari ${apa} ini` };
  const ekor = `${b.nRug72}/${b.nMatang72} pool matang 72 j ditarik likuiditasnya (${Math.round(pct)} %${b.jenis === "template" ? ", template" : ""})`;
  if (b.nMatang72 >= minPool && pct >= o.hitamRugPct) return { status: "hitam", alasan: ekor };
  if (pct >= o.abuRugPct) return { status: "abu", alasan: ekor };
  if (b.nMatang72 >= minPool) return { status: "putih", alasan: ekor };
  if (b.nRug72 > 0) return { status: "abu", alasan: `${ekor} — sampel masih kecil` };
  return { status: "belum", alasan: `baru ${b.nMatang72} pool matang, belum cukup untuk memvonis` };
}

/**
 * Vonis satu pool dari baris agregat peluncurnya dan baris template-nya. MURNI (diuji tanpa DB di
 * src2/alat/uji-arc-peluncur.ts). `induk`/`kodeHash` diberikan terpisah supaya daftar hitam config tetap
 * berlaku walau baris agregat belum ada.
 *
 * Urutan: daftar hitam → peluncur (identitas, penyebut hitamMinPool) → template (label risiko, penyebut
 * templateMinPool yang jauh lebih besar). Template hanya boleh MEMPERBURUK vonis, tidak memutihkan peluncur.
 */
export function statusPeluncur(
  induk: string | null,
  kodeHash: string | null,
  bPeluncur: BarisPeluncur | null,
  bTemplate: BarisPeluncur | null,
  o: OpsiGerbang,
): NilaiPeluncur {
  const i = induk && !infraArc(induk) ? induk.toLowerCase() : null;
  const kh = kodeHash ?? null;
  const dasar: NilaiPeluncur = {
    ...KOSONG_PELUNCUR, kunci: kunciPeluncur(i, kh) ?? kunciTemplate(kh), induk: i, kodeHash: kh,
  };
  if (diDaftarHitam(i, kh, o)) {
    return { ...dasar, status: "hitam", alasan: "kunci peluncur ada di daftar hitam config" };
  }
  const isi = (b: BarisPeluncur, v: { status: StatusPeluncur; alasan: string }): NilaiPeluncur => ({
    ...dasar, kunci: b.kunci, jenis: b.jenis, kodeHash: b.kodeHash, nPool72j: b.nPool72, nMatang72j: b.nMatang72,
    nRug72j: b.nRug72, rugRate: b.nMatang72 > 0 ? b.nRug72 / b.nMatang72 : null, medianDetikRug: b.medDetikRug,
    status: v.status, alasan: v.alasan,
  });
  const vT = bTemplate ? vonisDariBaris(bTemplate, o.templateMinPool, o) : null;
  // Tanpa induk yang sah (kosong atau infrastruktur) tidak ada lapis peluncur, berapa pun isi barisnya:
  // baris beridentitas infrastruktur adalah statistik SELURUH CHAIN, bukan rekam jejak seorang pelaku.
  const bP = i ? bPeluncur : null;
  if (bP) {
    const vP = vonisDariBaris(bP, o.hitamMinPool, o);
    // Template hanya menimpa bila ia LEBIH buruk dan punya penyebut cukup besar untuk memvonis sendiri.
    if (vP.status !== "hitam" && vT?.status === "hitam" && bTemplate) return isi(bTemplate, vT);
    if (vP.status !== "belum") return isi(bP, vP);
  }
  if (bTemplate && vT && vT.status !== "belum") return isi(bTemplate, vT);
  if (!i) return { ...dasar, status: "belum", alasan: "pemilik LP pool ini belum diatribusi" };
  return { ...dasar, status: "belum", alasan: "belum ada pool matang dari peluncur ini" };
}

const pendek = (a: string): string => (a.length > 12 ? `${a.slice(0, 8)}…${a.slice(-4)}` : a);

/** Baris kartu. Selalu ada di kartu Arc: peluncur "belum diketahui" pun harus terbaca oleh pemilik. */
export function barisPeluncur(n: NilaiPeluncur): string {
  // KUNCI PELUNCUR WAJIB TERBACA (perintah pemilik 17 Sep): pemilik LP, bukan position manager.
  const siapa = n.induk
    ? `LP ${pendek(n.induk)}`
    : n.jenis === "template" ? "template" : "LP ?";
  const kode = n.kodeHash && n.kodeHash !== "?" ? ` · kode ${n.kodeHash.replace(/^0x/, "").slice(0, 8)}` : "";
  const ekor = n.nMatang72j > 0
    ? ` (${n.nPool72j} pool 72 j, rug ${Math.round((n.rugRate ?? 0) * 100)} %${n.medianDetikRug !== null ? `, median ${Math.round(n.medianDetikRug)} dtk` : ""})`
    : "";
  if (n.status === "hitam") return `Peluncur ${siapa}${kode}: ⛔ HITAM — ${n.alasan}`;
  if (n.status === "abu") return `Peluncur ${siapa}${kode}: ⚠ abu${ekor}`;
  if (n.status === "putih") return `Peluncur ${siapa}${kode}: ✅ putih${ekor}`;
  return `Peluncur ${siapa}${kode}: ❔ belum diketahui`;
}

// Cache pendek: kartu Arc menilai pool yang sama berkali-kali dalam satu tick, dan baris agregat hanya
// berubah tiap arcPeluncur.intervalMenit.
const cacheNilai = new Map<string, { pada: number; nilai: NilaiPeluncur }>();
const CACHE_MS = 60_000;

interface AtribusiPool { induk: string | null; kodeHash: string | null }

/**
 * Baris arc_pool untuk sebuah poolId ATAU alamat token (kartu radar/F4A hanya memegang alamat token).
 * Induk = pemilik LP, lalu pendana, lalu deployer token — tiga-tiganya identitas nyata. pm_liq TIDAK dipakai.
 */
function poolAtauToken(kunci: string): AtribusiPool | null {
  const k = kunci.toLowerCase();
  const db = getDb();
  const kol = "lp_owner, pendana, deployer, kode_hash";
  const ambil = (r: { lp_owner: string | null; pendana: string | null; deployer: string | null; kode_hash: string | null }): AtribusiPool => {
    const kandidat = [r.lp_owner, r.pendana, r.deployer].map((x) => (x ?? "").toLowerCase()).filter((x) => x.length > 0 && !infraArc(x));
    return { induk: kandidat[0] ?? null, kodeHash: r.kode_hash };
  };
  const lewatPool = db.prepare(`SELECT ${kol} FROM arc_pool WHERE id = ?`).get(k) as Parameters<typeof ambil>[0] | undefined;
  if (lewatPool) return ambil(lewatPool);
  // Token bisa punya beberapa pool; ambil yang atribusinya diketahui lebih dulu (pool utama peluncuran).
  const lewatToken = db.prepare(
    `SELECT ${kol} FROM arc_pool WHERE lower(token) = ? ORDER BY (lp_owner IS NULL), pada_lahir DESC LIMIT 1`,
  ).get(k) as Parameters<typeof ambil>[0] | undefined;
  return lewatToken ? ambil(lewatToken) : null;
}

/**
 * Vonis peluncur sebuah pool (poolId V4) atau token Arc. Tidak pernah melempar: kegagalan DB = "belum"
 * (kartu tetap keluar, hanya tanpa jaminan) — gerbang tidak boleh mematikan seluruh jalur kartu.
 */
export function nilaiPeluncurPool(poolAtauTokenId: string | null | undefined): NilaiPeluncur {
  if (!poolAtauTokenId) return KOSONG_PELUNCUR;
  const k = poolAtauTokenId.toLowerCase();
  const kini = Date.now();
  const c = cacheNilai.get(k);
  if (c && kini - c.pada < CACHE_MS) return c.nilai;
  let nilai = KOSONG_PELUNCUR;
  try {
    const p = poolAtauToken(k);
    const o = opsiGerbangDariConfig();
    if (!p) nilai = statusPeluncur(null, null, null, null, o);
    else {
      const db = getDb();
      const amb = (kunci: string | null): BarisPeluncur | null => {
        if (!kunci) return null;
        const r = db.prepare("SELECT * FROM arc_peluncur WHERE kunci = ?").get(kunci) as Record<string, unknown> | undefined;
        return r ? barisDariDb(r) : null;
      };
      nilai = statusPeluncur(p.induk, p.kodeHash, amb(kunciPeluncur(p.induk, p.kodeHash)), amb(kunciTemplate(p.kodeHash)), o);
    }
  } catch (err) {
    logger.warn({ err: String(err), pool: k }, "arc-peluncur: gerbang gagal membaca DB (dianggap 'belum')");
    nilai = KOSONG_PELUNCUR;
  }
  if (cacheNilai.size > 2000) cacheNilai.clear();
  cacheNilai.set(k, { pada: kini, nilai });
  return nilai;
}

/** true bila gerbang aktif DAN peluncur pool ini hitam — satu-satunya pemeriksaan yang dipakai pemanggil kartu. */
export function tolakPeluncurHitam(poolAtauTokenId: string | null | undefined): NilaiPeluncur | null {
  if (!getConfig().arcPeluncur.gerbangAktif) return null;
  const n = nilaiPeluncurPool(poolAtauTokenId);
  return n.status === "hitam" ? n : null;
}

function barisDariDb(r: Record<string, unknown>): BarisPeluncur {
  const n = (x: unknown): number => (typeof x === "number" ? x : 0);
  const nn = (x: unknown): number | null => (typeof x === "number" ? x : null);
  const kunci = String(r.kunci ?? "");
  return {
    kunci,
    jenis: (r.jenis === "template" || kunci.startsWith("*|")) ? "template" : "peluncur",
    induk: String(r.induk ?? (kunci.includes("|") ? kunci.split("|")[0] : "") ?? ""),
    kodeHash: String(r.kode_hash ?? "?"),
    nPool24: n(r.n_pool_24), nPool72: n(r.n_pool_72), nMatang24: n(r.n_matang_24), nMatang72: n(r.n_matang_72),
    nRug24: n(r.n_rug_24), nRug72: n(r.n_rug_72), medDetikRug: nn(r.med_detik_rug),
    medUsdcSetor: nn(r.med_usdc_setor), nBertahan: n(r.n_bertahan),
  };
}

/** Semua token Arc yang pool-nya berasal dari peluncur HITAM (dipakai kelas wallet A/B). */
export function tokenPeluncurHitam(kini = Date.now(), jamKeBelakang = 14 * 24): Set<string> {
  const out = new Set<string>();
  try {
    const o = opsiGerbangDariConfig();
    const rows = getDb().prepare(
      `SELECT lower(p.token) token, p.lp_owner lp, p.pendana pd, p.deployer dp, COALESCE(p.kode_hash, '?') kh
         FROM arc_pool p
        WHERE p.token IS NOT NULL AND COALESCE(p.pada_lahir, 0) >= ?`,
    ).all(kini - jamKeBelakang * 3_600_000) as Array<{ token: string; lp: string | null; pd: string | null; dp: string | null; kh: string }>;
    if (rows.length === 0) return out;
    const agg = new Map<string, BarisPeluncur>();
    for (const b of getDb().prepare("SELECT * FROM arc_peluncur").all() as Array<Record<string, unknown>>) {
      const x = barisDariDb(b);
      agg.set(x.kunci, x);
    }
    for (const r of rows) {
      const induk = [r.lp, r.pd, r.dp].map((x) => (x ?? "").toLowerCase()).find((x) => x.length > 0 && !infraArc(x)) ?? null;
      const kp = kunciPeluncur(induk, r.kh), kt = kunciTemplate(r.kh);
      const s = statusPeluncur(induk, r.kh, kp ? agg.get(kp) ?? null : null, kt ? agg.get(kt) ?? null : null, o);
      if (s.status === "hitam") out.add(r.token);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-peluncur: daftar token peluncur hitam gagal dibaca");
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Job 5 menit: arc_pool_liq + arc_swap → arc_peluncur
// ---------------------------------------------------------------------------------------------------------
function bacaPools(kini: number): PoolPeluncur[] {
  const db = getDb();
  const batas72 = kini - 72 * 3_600_000;
  // Jendela ditentukan RIWAYAT LIKUIDITAS (arc_pool_liq), bukan arc_pool.pada_lahir: pada_lahir hanya terisi untuk
  // pool yang event Initialize-nya sempat terlihat kolektor, sedangkan riwayat likuiditasnya ada untuk jauh lebih
  // banyak pool. Memakai pada_lahir membuang sebagian besar pool yang datanya sebetulnya lengkap.
  //
  // SYARAT `pm_liq IS NOT NULL` DIBUANG (17 Sep): pm_liq adalah PositionManager untuk hampir semua pool dan tidak
  // pernah lagi dipakai. Pool tanpa atribusi tetap dibaca karena ia masih menyumbang statistik TEMPLATE.
  const pools = db.prepare(
    `SELECT p.id, p.lp_owner, p.pendana, p.deployer, p.kode_hash FROM arc_pool p
      WHERE EXISTS (SELECT 1 FROM arc_pool_liq l WHERE l.pool_id = p.id AND l.pada >= ?)`,
  ).all(batas72) as Array<{ id: string; lp_owner: string | null; pendana: string | null; deployer: string | null; kode_hash: string | null }>;
  if (pools.length === 0) return [];
  const peta = new Map<string, PoolPeluncur>();
  for (const p of pools) {
    const induk = [p.lp_owner, p.pendana, p.deployer].map((x) => (x ?? "").toLowerCase()).find((x) => x.length > 0 && !infraArc(x)) ?? null;
    peta.set(p.id, { id: p.id, induk, kodeHash: p.kode_hash, volUsd: 0, liq: [] });
  }

  // Satu sapuan untuk semua pool: jumlah baris sedang (kolektor memangkas > simpanJam) dan disaring di SQL.
  const liq = db.prepare(
    `SELECT pool_id, pada, COALESCE(usdc_delta, 0) ud, COALESCE(usdc_tarik, 0) ut
       FROM arc_pool_liq WHERE pada >= ? ORDER BY pool_id, blok, log_index`,
  ).all(batas72) as Array<{ pool_id: string; pada: number; ud: number; ut: number }>;
  for (const r of liq) peta.get(r.pool_id)?.liq.push({ pada: r.pada, usdcDelta: r.ud, usdcTarik: r.ut });

  const vol = db.prepare(
    `SELECT pool_id, SUM(usd) v FROM arc_swap WHERE pada >= ? GROUP BY pool_id`,
  ).all(batas72) as Array<{ pool_id: string; v: number | null }>;
  for (const r of vol) { const p = peta.get(r.pool_id); if (p) p.volUsd = r.v ?? 0; }
  return [...peta.values()];
}

let jalan = false;

export async function arcPeluncurTick(): Promise<void> {
  const c = getConfig().arcPeluncur;
  if (!c.aktif || jalan) return;
  jalan = true;
  try {
    const kini = Date.now();
    const o: OpsiPeluncur = {
      kini, rugJendelaMenit: c.rugJendelaMenit, rugTarikPct: c.rugTarikPct,
      bertahanJam: c.bertahanJam, bertahanVolUsd: c.bertahanVolUsd,
    };
    const baris = agregatPeluncur(bacaPools(kini), o);
    const db = getDb();
    const ins = db.prepare(
      `INSERT INTO arc_peluncur (kunci, jenis, induk, pm, kode_hash, n_pool_24, n_pool_72, n_matang_24, n_matang_72, n_rug_24, n_rug_72, med_detik_rug, med_usdc_setor, n_bertahan, pada)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    db.transaction(() => {
      db.prepare("DELETE FROM arc_peluncur").run(); // ringkasan turunan: selalu dihitung ulang penuh
      for (const b of baris) {
        ins.run(b.kunci, b.jenis, b.induk, b.kodeHash, b.nPool24, b.nPool72, b.nMatang24, b.nMatang72, b.nRug24, b.nRug72,
          b.medDetikRug, b.medUsdcSetor, b.nBertahan, kini);
      }
    })();
    cacheNilai.clear(); // ringkasan baru → vonis gerbang dihitung ulang pada permintaan berikutnya
    const pel = baris.filter((b) => b.jenis === "peluncur"), tem = baris.filter((b) => b.jenis === "template");
    const rug24 = tem.reduce((a, b) => a + b.nRug24, 0), matang24 = tem.reduce((a, b) => a + b.nMatang24, 0);
    logger.info(
      `arc-peluncur: ${pel.length} peluncur (pemilik LP) + ${tem.length} template, ` +
      `${tem.reduce((a, b) => a + b.nPool24, 0)} pool 24 j, ` +
      `rug ${rug24}/${matang24}${matang24 > 0 ? ` (${Math.round((100 * rug24) / matang24)} %)` : ""}`,
    );
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-peluncur gagal");
  } finally {
    jalan = false;
  }
}

// ---------------------------------------------------------------------------------------------------------
// /arc peluncur
// ---------------------------------------------------------------------------------------------------------
export function teksPeluncur(maks = 10): string {
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM arc_peluncur ORDER BY (jenis = 'template') DESC, n_pool_24 DESC, n_pool_72 DESC LIMIT ?`,
  ).all(Math.max(1, Math.min(30, maks))) as Array<Record<string, unknown>>;
  if (rows.length === 0) return "Peluncur Arc: belum ada data (job arc-peluncur berjalan tiap 5 menit, butuh pool baru dengan likuiditas tercatat).";
  const umurMenit = Math.round((Date.now() - Number(rows[0]?.pada ?? Date.now())) / 60_000);
  const o = opsiGerbangDariConfig();
  const out = [`🏭 PELUNCUR ARC — ${rows.length} teratas (hitungan ${umurMenit} mnt lalu)`, ""];
  for (const r of rows) {
    const b = barisDariDb(r);
    const rr = b.nMatang24 > 0 ? `${Math.round((100 * b.nRug24) / b.nMatang24)} % (${b.nRug24}/${b.nMatang24})` : "?";
    const rr72 = b.nMatang72 > 0 ? `${Math.round((100 * b.nRug72) / b.nMatang72)} %` : "?";
    const st = b.jenis === "template"
      ? statusPeluncur(null, b.kodeHash, null, b, o).status
      : statusPeluncur(b.induk, b.kodeHash, b, null, o).status;
    const tanda = st === "hitam" ? "⛔ HITAM" : st === "abu" ? "⚠ abu" : st === "putih" ? "✅ putih" : "❔ belum";
    const nama = b.jenis === "template" ? "TEMPLATE (bytecode, label risiko)" : `LP ${pendek(b.induk)}`;
    out.push(
      `${tanda} · ${nama} · kode ${b.kodeHash === "?" ? "?" : b.kodeHash.replace(/^0x/, "").slice(0, 8)}\n` +
      `  pool 24 j ${b.nPool24} / 72 j ${b.nPool72} · rug 24 j ${rr}, 72 j ${rr72}\n` +
      `  rug median ${b.medDetikRug === null ? "—" : `${Math.round(b.medDetikRug)} dtk`} · setoran median ${b.medUsdcSetor === null ? "—" : `$${Math.round(b.medUsdcSetor).toLocaleString("id-ID")}`} · bertahan > 6 j ${b.nBertahan}`,
    );
  }
  out.push(
    "", "peluncur = PEMILIK LP (tx.from ModifyLiquidity), bukan position manager 0x6049c9a0… (itu PositionManager v4 resmi Arc, dipakai 97 % chain).",
    "rug = likuiditas ditarik ≥ 80 % dari setoran dalam 60 menit pertama; penyebut hanya pool yang umurnya sudah lewat 60 menit.",
    `⛔ HITAM = kartu Arc DITOLAK (rug ≥ ${o.hitamRugPct} % atas ≥ ${o.hitamMinPool} pool matang peluncur / ≥ ${o.templateMinPool} pool template, atau ada di daftar hitam config) · ⚠ abu ${o.abuRugPct}–${o.hitamRugPct} % · ✅ putih < ${o.abuRugPct} %.`,
  );
  return out.join("\n");
}
