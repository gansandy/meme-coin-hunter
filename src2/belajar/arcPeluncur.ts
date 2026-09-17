// PENGENALAN PELUNCUR ARC (17 Sep 2026) — hasil yang tersisa dari audit docs/riset/audit-arc-30.md.
//
// Audit 30 pool "sel sniper" Riset N menemukan sebuah PELUNCUR, bukan sebuah edge: 93 % pool rug (likuiditas
// ditarik lagi, median +259 dtk sesudah disetor), 149/168 token bytecode identik, 167/168 likuiditas lewat satu
// position manager 0x6049c9a0…, setoran USDC identik 7000,53. Jalur sniper ditutup (as.aktif = false).
//
// Modul ini menjawab satu pertanyaan saja, terus-menerus, tanpa RPC dan tanpa pendapat:
//   "siapa yang meluncurkan pool Arc belakangan ini, dan berapa banyak darinya yang ditarik kembali?"
// Kunci peluncur = pengirim ModifyLiquidity (position manager / kontrak launchpad) + hash bytecode token.
// Dua pool dari template yang sama punya kunci yang sama walau tokennya berbeda.
//
// BATAS YANG DIPEGANG JUJUR:
//   • USDC per event adalah ESTIMASI pada harga LAHIR pool (sqrt0). Burn yang terjadi jauh dari harga lahir
//     nilainya perkiraan; yang dipakai di sini hanya rasio "ditarik / disetor", bukan angka dolar mutlak.
//   • Penyebut rug-rate hanya pool yang umurnya SUDAH melewati jendela 60 menit (kolom n_matang). Pool berumur
//     10 menit belum boleh dihitung "tidak rug".
//   • Tidak ada kartu, tidak ada sinyal, tidak ada varian paper. Hanya tabel + /arc peluncur.
//   • Deployer token TIDAK diambil ulang di sini: `arc_pool.deployer` (migrasi 058) sudah diisi arc-mikro dari
//     tx mint pertama, dan menambah panggilan RPC sendiri akan melanggar pagu ±1 req/dtk untuk RPC Arc publik.
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

// ---------------------------------------------------------------------------------------------------------
// Inti murni (diuji tanpa DB & tanpa jaringan di src2/alat/uji-arc-swap.ts)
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
  pm: string;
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

export interface BarisPeluncur {
  kunci: string; pm: string; kodeHash: string;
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

/** Semua pool 72 jam terakhir → satu baris per peluncur. Pool lebih tua dari 72 jam diabaikan pemanggil. */
export function agregatPeluncur(pools: PoolPeluncur[], o: OpsiPeluncur): BarisPeluncur[] {
  const batas24 = o.kini - 24 * 3_600_000;
  const kelompok = new Map<string, { pm: string; kodeHash: string; stat: StatPool[] }>();
  for (const p of pools) {
    const st = statPool(p, o);
    if (!st) continue;
    const kodeHash = p.kodeHash ?? "?";
    const kunci = `${p.pm}|${kodeHash}`;
    let g = kelompok.get(kunci);
    if (!g) { g = { pm: p.pm, kodeHash, stat: [] }; kelompok.set(kunci, g); }
    g.stat.push(st);
  }
  const out: BarisPeluncur[] = [];
  for (const [kunci, g] of kelompok) {
    const p24 = g.stat.filter((s) => s.t0 >= batas24);
    const m24 = p24.filter((s) => s.matang), m72 = g.stat.filter((s) => s.matang);
    out.push({
      kunci, pm: g.pm, kodeHash: g.kodeHash,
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
// GERBANG PELUNCUR (17 Sep 2026, post-mortem docs/riset/postmortem-nala.md)
//
// NALA lolos SEMUA saringan anti-rug arcMikro — fee 0,30 %, ada jual sukses, holder puncak wajar, deployer
// "hanya satu token dalam 7 hari" — lalu likuiditasnya ditarik. Sebabnya struktural: setiap saringan itu
// menilai TOKEN, sedangkan yang busuk adalah PELUNCURNYA. Deployer selalu dompet segar (satu token per
// dompet), jadi aturan "deployer serial ≥ 3 token/7 hari" memang tidak akan pernah menyala untuk launchpad
// ini. Yang KONSTAN lintas ratusan pool adalah position manager likuiditas + hash bytecode token.
//
// Status yang dipakai semua kartu Arc:
//   hitam  = pm_liq ada di arcPeluncur.hitam ATAU rug-rate ≥ hitamRugPct atas ≥ hitamMinPool pool matang → TOLAK
//   abu    = rug-rate abuRugPct–hitamRugPct, ATAU pool matang < hitamMinPool tetapi sudah ada ≥ 1 rug → kartu + ⚠
//   putih  = rug-rate < abuRugPct atas ≥ hitamMinPool pool matang → kartu + ✅
//   belum  = belum ada data (peluncur baru / ringkasan belum menyentuh pool ini) → kartu + ❔
// ---------------------------------------------------------------------------------------------------------
export type StatusPeluncur = "hitam" | "abu" | "putih" | "belum";

export interface OpsiGerbang {
  /** pm_liq (position manager / kontrak launchpad) yang selalu hitam, huruf kecil. */
  hitam: string[];
  hitamMinPool: number;
  hitamRugPct: number;
  abuRugPct: number;
}

export interface NilaiPeluncur {
  kunci: string | null;
  pm: string | null;
  kodeHash: string | null;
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
  kunci: null, pm: null, kodeHash: null, nPool72j: 0, nMatang72j: 0, nRug72j: 0,
  rugRate: null, medianDetikRug: null, status: "belum", alasan: "peluncur pool ini belum dikenali",
};

export function opsiGerbangDariConfig(): OpsiGerbang {
  const c = getConfig().arcPeluncur;
  return {
    hitam: c.hitam.map((x) => x.toLowerCase().trim()).filter((x) => x.length > 0),
    hitamMinPool: c.hitamMinPool, hitamRugPct: c.hitamRugPct, abuRugPct: c.abuRugPct,
  };
}

/**
 * Vonis satu peluncur dari baris agregatnya. MURNI (diuji tanpa DB di src2/alat/uji-arc-peluncur.ts).
 * `pm` diberikan terpisah supaya daftar hitam config tetap berlaku walau baris agregat belum ada.
 */
export function statusPeluncur(pm: string | null, b: BarisPeluncur | null, o: OpsiGerbang): NilaiPeluncur {
  const pmKecil = pm ? pm.toLowerCase() : null;
  const dasar: NilaiPeluncur = b
    ? {
      kunci: b.kunci, pm: b.pm, kodeHash: b.kodeHash, nPool72j: b.nPool72, nMatang72j: b.nMatang72,
      nRug72j: b.nRug72, rugRate: b.nMatang72 > 0 ? b.nRug72 / b.nMatang72 : null,
      medianDetikRug: b.medDetikRug, status: "belum", alasan: "",
    }
    : { ...KOSONG_PELUNCUR, pm: pmKecil };
  // Daftar hitam config menang atas segalanya: launchpad audit 0x6049c9a0… tidak perlu menunggu 10 pool matang lagi.
  if (pmKecil && o.hitam.includes(pmKecil)) {
    return { ...dasar, status: "hitam", alasan: "position manager ada di daftar hitam (audit launchpad)" };
  }
  if (!b || dasar.rugRate === null) return { ...dasar, status: "belum", alasan: dasar.alasan || "belum ada pool matang dari peluncur ini" };
  const pct = dasar.rugRate * 100;
  const ekor = `${b.nRug72}/${b.nMatang72} pool matang 72 j ditarik likuiditasnya (${Math.round(pct)} %)`;
  if (b.nMatang72 >= o.hitamMinPool && pct >= o.hitamRugPct) return { ...dasar, status: "hitam", alasan: ekor };
  if (pct >= o.abuRugPct) return { ...dasar, status: "abu", alasan: ekor };
  if (b.nMatang72 >= o.hitamMinPool) return { ...dasar, status: "putih", alasan: ekor };
  if (b.nRug72 > 0) return { ...dasar, status: "abu", alasan: `${ekor} — sampel masih kecil` };
  return { ...dasar, status: "belum", alasan: `baru ${b.nMatang72} pool matang, belum cukup untuk memvonis` };
}

/** Baris kartu. Selalu ada di kartu Arc: peluncur "belum diketahui" pun harus terbaca oleh pemilik. */
export function barisPeluncur(n: NilaiPeluncur): string {
  const ekor = n.nMatang72j > 0
    ? ` (${n.nPool72j} pool 72 j, rug ${Math.round((n.rugRate ?? 0) * 100)} %${n.medianDetikRug !== null ? `, median ${Math.round(n.medianDetikRug)} dtk` : ""})`
    : "";
  if (n.status === "hitam") return `Peluncur: ⛔ HITAM — ${n.alasan}`;
  if (n.status === "abu") return `Peluncur: ⚠ abu${ekor}`;
  if (n.status === "putih") return `Peluncur: ✅ putih${ekor}`;
  return "Peluncur: ❔ belum diketahui";
}

// Cache pendek: kartu Arc menilai pool yang sama berkali-kali dalam satu tick, dan baris agregat hanya
// berubah tiap arcPeluncur.intervalMenit.
const cacheNilai = new Map<string, { pada: number; nilai: NilaiPeluncur }>();
const CACHE_MS = 60_000;

/** Baris arc_pool untuk sebuah poolId ATAU alamat token (kartu radar/F4A hanya memegang alamat token). */
function poolAtauToken(kunci: string): { pm: string | null; kodeHash: string | null } | null {
  const k = kunci.toLowerCase();
  const db = getDb();
  const lewatPool = db.prepare("SELECT pm_liq, kode_hash FROM arc_pool WHERE id = ?").get(k) as
    { pm_liq: string | null; kode_hash: string | null } | undefined;
  if (lewatPool) return { pm: lewatPool.pm_liq, kodeHash: lewatPool.kode_hash };
  // Token bisa punya beberapa pool; ambil yang pm_liq-nya diketahui lebih dulu (pool utama peluncuran).
  const lewatToken = db.prepare(
    "SELECT pm_liq, kode_hash FROM arc_pool WHERE lower(token) = ? ORDER BY (pm_liq IS NULL), pada_lahir DESC LIMIT 1",
  ).get(k) as { pm_liq: string | null; kode_hash: string | null } | undefined;
  return lewatToken ? { pm: lewatToken.pm_liq, kodeHash: lewatToken.kode_hash } : null;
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
    if (!p) nilai = statusPeluncur(null, null, o);
    else {
      const kunci = `${(p.pm ?? "").toLowerCase()}|${p.kodeHash ?? "?"}`;
      const r = getDb().prepare("SELECT * FROM arc_peluncur WHERE kunci = ?").get(kunci) as BarisPeluncur | undefined;
      const baris = r ? barisDariDb(r as unknown as Record<string, unknown>) : null;
      nilai = statusPeluncur(p.pm, baris, o);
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
  return {
    kunci: String(r.kunci ?? ""), pm: String(r.pm ?? ""), kodeHash: String(r.kode_hash ?? "?"),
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
      `SELECT lower(p.token) token, p.pm_liq pm, COALESCE(p.kode_hash, '?') kh FROM arc_pool p
        WHERE p.token IS NOT NULL AND p.pm_liq IS NOT NULL AND p.pm_liq <> ''
          AND COALESCE(p.pada_lahir, 0) >= ?`,
    ).all(kini - jamKeBelakang * 3_600_000) as Array<{ token: string; pm: string; kh: string }>;
    if (rows.length === 0) return out;
    const agg = new Map<string, BarisPeluncur>();
    for (const b of getDb().prepare("SELECT * FROM arc_peluncur").all() as Array<Record<string, unknown>>) {
      const x = barisDariDb(b);
      agg.set(x.kunci, x);
    }
    for (const r of rows) {
      const s = statusPeluncur(r.pm, agg.get(`${r.pm.toLowerCase()}|${r.kh}`) ?? null, o);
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
  const pools = db.prepare(
    `SELECT p.id, p.pm_liq, p.kode_hash FROM arc_pool p
      WHERE p.pm_liq IS NOT NULL AND p.pm_liq <> ''
        AND EXISTS (SELECT 1 FROM arc_pool_liq l WHERE l.pool_id = p.id AND l.pada >= ?)`,
  ).all(batas72) as Array<{ id: string; pm_liq: string; kode_hash: string | null }>;
  if (pools.length === 0) return [];
  const peta = new Map<string, PoolPeluncur>();
  for (const p of pools) peta.set(p.id, { id: p.id, pm: p.pm_liq, kodeHash: p.kode_hash, volUsd: 0, liq: [] });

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
      `INSERT INTO arc_peluncur (kunci, pm, kode_hash, n_pool_24, n_pool_72, n_matang_24, n_matang_72, n_rug_24, n_rug_72, med_detik_rug, med_usdc_setor, n_bertahan, pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    db.transaction(() => {
      db.prepare("DELETE FROM arc_peluncur").run(); // ringkasan turunan: selalu dihitung ulang penuh
      for (const b of baris) {
        ins.run(b.kunci, b.pm, b.kodeHash, b.nPool24, b.nPool72, b.nMatang24, b.nMatang72, b.nRug24, b.nRug72,
          b.medDetikRug, b.medUsdcSetor, b.nBertahan, kini);
      }
    })();
    cacheNilai.clear(); // ringkasan baru → vonis gerbang dihitung ulang pada permintaan berikutnya
    const rug24 = baris.reduce((a, b) => a + b.nRug24, 0), matang24 = baris.reduce((a, b) => a + b.nMatang24, 0);
    logger.info(
      `arc-peluncur: ${baris.length} peluncur, ${baris.reduce((a, b) => a + b.nPool24, 0)} pool 24 j, ` +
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
const pendek = (a: string): string => (a.length > 12 ? `${a.slice(0, 8)}…${a.slice(-4)}` : a);

export function teksPeluncur(maks = 10): string {
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM arc_peluncur ORDER BY n_pool_24 DESC, n_pool_72 DESC LIMIT ?`,
  ).all(Math.max(1, Math.min(30, maks))) as Array<{
    kunci: string; pm: string; kode_hash: string; n_pool_24: number; n_pool_72: number;
    n_matang_24: number; n_matang_72: number; n_rug_24: number; n_rug_72: number;
    med_detik_rug: number | null; med_usdc_setor: number | null; n_bertahan: number; pada: number;
  }>;
  if (rows.length === 0) return "Peluncur Arc: belum ada data (job arc-peluncur berjalan tiap 5 menit, butuh pool baru dengan likuiditas tercatat).";
  const umurMenit = Math.round((Date.now() - (rows[0]?.pada ?? Date.now())) / 60_000);
  const o = opsiGerbangDariConfig();
  const out = [`🏭 PELUNCUR ARC — ${rows.length} teratas (hitungan ${umurMenit} mnt lalu)`, ""];
  for (const r of rows) {
    const rr = r.n_matang_24 > 0 ? `${Math.round((100 * r.n_rug_24) / r.n_matang_24)} % (${r.n_rug_24}/${r.n_matang_24})` : "?";
    const rr72 = r.n_matang_72 > 0 ? `${Math.round((100 * r.n_rug_72) / r.n_matang_72)} %` : "?";
    const st = statusPeluncur(r.pm, barisDariDb(r as unknown as Record<string, unknown>), o).status;
    const tanda = st === "hitam" ? "⛔ HITAM" : st === "abu" ? "⚠ abu" : st === "putih" ? "✅ putih" : "❔ belum";
    out.push(
      `${tanda} · ${pendek(r.pm)} · kode ${r.kode_hash === "?" ? "?" : r.kode_hash.replace(/^0x/, "").slice(0, 8)}\n` +
      `  pool 24 j ${r.n_pool_24} / 72 j ${r.n_pool_72} · rug 24 j ${rr}, 72 j ${rr72}\n` +
      `  rug median ${r.med_detik_rug === null ? "—" : `${Math.round(r.med_detik_rug)} dtk`} · setoran median ${r.med_usdc_setor === null ? "—" : `$${Math.round(r.med_usdc_setor).toLocaleString("id-ID")}`} · bertahan > 6 j ${r.n_bertahan}`,
    );
  }
  out.push(
    "", "rug = likuiditas ditarik ≥ 80 % dari setoran dalam 60 menit pertama; penyebut hanya pool yang umurnya sudah lewat 60 menit.",
    `⛔ HITAM = kartu Arc DITOLAK (rug ≥ ${o.hitamRugPct} % atas ≥ ${o.hitamMinPool} pool matang, atau ada di daftar hitam config) · ⚠ abu ${o.abuRugPct}–${o.hitamRugPct} % · ✅ putih < ${o.abuRugPct} %.`,
  );
  return out.join("\n");
}
