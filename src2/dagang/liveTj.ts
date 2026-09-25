// ============================================================================
// VARIAN LIVE TJ — TANGGA KOL Lord Jewawut dengan uang nyata (25 Sep 2026). SAKLAR BAKU MATI (tanggaLive.aktif).
//
// Dasar: paper tangga_kol (src2/belajar/tanggaKol.ts) — level asli Jewawut bertahan 3/4 (OPTIMUS 3,5–2M → 3,4×, PAIR 5M → +24 %,
// MUSEBOOK 15M → +18 %, ARGUS gagal tetapi dia sendiri exit 20M). Pola ditiru dari live CV (src2/dagang/liveCv.ts).
//
// ── MASUK (job live-tj, 60 dtk) ────────────────────────────────────────────────────────────────────────────────────
//   Level paper tangga_kol yang BARU TERISI (terisi[i].pada ≤ maksUmurIsiMenit lalu) → beli porsi[i] × modalTjUsd
//   (bawaan $20 × 0,1/0,2/0,7 = $2/$4/$14). Urutan gerbang (murah → mahal, TIDAK ada efek sebelum klaim):
//     1. saklar: tanggaLive.aktif; MODE HANYA DATA → "TJ" di hanyaData.varianIzin DAN "live-tj" di hanyaData.jobIzin;
//        liveAktif() (gmgnTrade.aktif & tidak dijeda); chain ∈ tanggaLive.chains ∩ gmgnTrade.chains; !gmgnTrade.konfirmasi.
//     2. isi basi (> maksUmurIsiMenit, mis. level terisi saat live mati) → LEWAT final; MC sekarang dibaca (tak terbaca →
//        dicoba tick berikutnya, tanpa klaim).
//     3. KLAIM atomik: INSERT OR IGNORE tangga_live UNIQUE (tangga_id, level) → maks SATU keputusan per level, selamanya;
//        tick ganda / restart / proses kedua berhenti di sini.
//     4. anti-kejar: MC > level × antiKejarKali (1,05) → LEWAT final (level batal). Batas mcap yang sama ikut dikirim ke
//        beliLive (mcapMaksUsd) sehingga harga quote pun dicek ulang.
//     5. kunci token lintas proses (tangga_live_kunci) — beli level & jual/keluar token yang sama tidak pernah bersamaan.
//     6. SATU POSISI PER TOKEN: level pertama membuka posisi live (varian TJ); level berikutnya MENAMBAH ke posisi itu
//        (PermintaanBeli.tambahKeLpId) karena jual live = persen saldo wallet. maksTokenAktif (token baru saja), batas & rem
//        UMUM live (alasanBatasLive; tambahan tidak dihitung posisi baru/beli per token per hari), saklar dibaca ULANG.
//     7. beliLive (GMGN) / beliJupiter (Solana, tanggaLive.eksekutorSolana) — jalur eksekusi yang SAMA dengan varian lain
//        (pintu pusat MODE HANYA DATA, honeypot/pajak, likuiditas, top-10, rute, gas, quote, saldo). TANPA order GMGN/SL.
//
// ── KELUAR (tanpa stop loss) ──────────────────────────────────────────────────────────────────────────────────────
//   Rata-rata tertimbang = Σ USD masuk ÷ Σ token diterima dari semua beli level sukses (= E3 paper: 3× rata-rata BERJALAN).
//   Harga ≥ tpX × rata-rata pada DUA tick berturut → jual 100 % (semua level) + semua level tangga token itu ditutup (TUTUP).
//   Horizon (bawaan 14 hari sejak beli pertama) → notifikasi "nilai ulang" SEKALI; TIDAK dijual otomatis.
//   Keluar manual (Jewawut menulis exit): `npx tsx src2/alat/tangga-kol.ts keluar <ca> --ya` → level ditutup + permintaan jual
//   dicatat (kv live_tj_keluar_<lp>), dieksekusi job ini; `--langsung` = jual dari proses CLI saat bot tidak berjalan.
//
// Dependensi jaringan/eksekusi lewat `deps` supaya uji (src2/alat/uji-tangga-live.ts) berjalan tanpa jaringan & tanpa order.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { gasLivePosisi, getLivePosition, type LivePositionRow } from "../db/live.js";
import { getTokenByAddress } from "../db/repos.js";
import type { Chain } from "../collectors/types.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { alasanBatasLive, beliLive, jualLive, liveAktif, posisiJupiter, VARIAN_LIVE_TJ, type PermintaanBeli } from "./eksekutorLive.js";
import { beliJupiter, pulihkanJupiter, simulasiBeliJupiter } from "./eksekutorJupiter.js";
import { kunciApiTrade } from "./gmgnTrade.js";
import { hargaIndependen } from "./penjagaHarga.js";
import { desimalMintSolanaRpc } from "./solanaRpc.js";
import { DEPS_TANGGA_ASLI, bacaStateTangga, type BarisTanggaKol } from "../belajar/tanggaKol.js";

export const JOB_LIVE_TJ = "live-tj";
const KLAIM_BASI_MS = 10 * 60_000;       // KLAIM tanpa hasil > 10 mnt = proses berhenti di tengah beli
const KUNCI_MS = 10 * 60_000;            // kunci token (beli GMGN ≤ ±2 mnt, konfirmasi Jupiter ≤ 5 mnt)
const TUNGGAL_KONFIRMASI = 2;            // tick berturut di atas target sebelum menjual
const MAKS_GAGAL_JUAL = 5;               // sesudah 5 jual gagal berturut: dicoba paling cepat tiap 30 mnt (tidak membanjiri notifikasi)

// ---------------------------------------------------------------------------
// Dependensi (diganti uji)
// ---------------------------------------------------------------------------
export interface DepsTj {
  sekarang: () => number;
  liveAktif: () => boolean;
  adaKunciApi: () => boolean;
  /** MC sekarang (USD) — sumber yang sama dengan paper tangga (GMGN harga × supply) */
  mc: (chain: Chain, ca: string) => Promise<number | null>;
  beliLive: (p: PermintaanBeli) => Promise<LivePositionRow | null>;
  beliJupiter: (p: PermintaanBeli) => Promise<LivePositionRow | null>;
  simulasiBeli: (p: PermintaanBeli) => Promise<{ ok: boolean; ringkas: string }>;
  pulihkanJupiter: () => Promise<number>;
  posisiJupiter: (lpId: number) => boolean;
  jualLive: (lp: LivePositionRow, fraction: number, alasan: string) => Promise<boolean>;
  hargaKini: (chain: string, ca: string) => Promise<number | null>;
  desimal: (chain: string, ca: string) => Promise<number | null>;
  batasLive: (chain: string, ca: string, tambah: boolean) => string | null;
  notify: (teks: string) => void;
}

async function hargaKiniAsli(chain: string, ca: string): Promise<number | null> {
  const tok = getTokenByAddress(chain, ca);
  if (tok) { try { const h = await hargaIndependen(tok); if (h && h.harga > 0) return h.harga; } catch { /* lanjut */ } }
  try { const info = await fetchTokenInfo(chain as Chain, ca, 15_000); if (info?.price && info.price > 0) return info.price; } catch { /* null */ }
  return null;
}
async function desimalAsli(chain: string, ca: string): Promise<number | null> {
  if (chain !== "solana") return 18;
  const c = kvGet(`sol_desimal_${ca}`);
  if (c !== null && c !== "" && Number.isInteger(Number(c))) return Number(c);
  const d = await desimalMintSolanaRpc(ca).catch(() => null);
  if (d !== null) kvSet(`sol_desimal_${ca}`, String(d));
  return d;
}
const DEPS_ASLI: DepsTj = {
  sekarang: () => Date.now(), liveAktif, adaKunciApi: () => !!kunciApiTrade(), mc: DEPS_TANGGA_ASLI.mc,
  beliLive, beliJupiter, simulasiBeli: simulasiBeliJupiter, pulihkanJupiter, posisiJupiter, jualLive,
  hargaKini: hargaKiniAsli, desimal: desimalAsli, batasLive: (c, a, tambah) => alasanBatasLive(c, a, { tambah }), notify,
};
let deps: DepsTj = DEPS_ASLI;
/** UJI SAJA: ganti sebagian dependensi (eksekusi di-mock). `null` = kembali ke asli. Jangan dipanggil dari bot. */
export function _pakaiDepsTjUntukUji(d: Partial<DepsTj> | null): void { deps = d ? { ...DEPS_ASLI, ...d } : DEPS_ASLI; }

const fmtMc = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);

// ---------------------------------------------------------------------------
// Saklar & kunci
// ---------------------------------------------------------------------------
/** Saklar murah (tanpa efek). null = boleh lanjut. */
export function saklarTj(chain: string): string | null {
  const cfg = getConfig();
  const tl = cfg.tanggaLive;
  if (!tl.aktif) return "saklar tanggaLive mati";
  // MODE HANYA DATA: TJ hanya boleh bila pemilik mencantumkan varian DAN job-nya (dua izin terpisah, keduanya kosong di bawaan)
  if (cfg.hanyaData.aktif && !cfg.hanyaData.varianIzin.includes(VARIAN_LIVE_TJ)) return "MODE HANYA DATA aktif (TJ tidak di hanyaData.varianIzin)";
  if (cfg.hanyaData.aktif && !cfg.hanyaData.jobIzin.includes(JOB_LIVE_TJ)) return `MODE HANYA DATA aktif (${JOB_LIVE_TJ} tidak di hanyaData.jobIzin)`;
  if (!deps.liveAktif()) return "live mati/dijeda";
  if (!tl.chains.includes(chain as never)) return `chain ${chain} bukan chain TJ`;
  if (!cfg.gmgnTrade.chains.includes(chain as never)) return `chain ${chain} tidak di gmgnTrade.chains`;
  if (cfg.gmgnTrade.konfirmasi) return "mode konfirmasi tombol belum didukung TJ";
  return null;
}

/** Kunci per token lintas proses. true = didapat. Kunci basi (> KUNCI_MS) boleh direbut. */
export function ambilKunciToken(chain: string, ca: string, pemilik: string): boolean {
  const now = deps.sekarang();
  const r = getDb().prepare(`INSERT INTO tangga_live_kunci (chain, ca, pemilik, sampai) VALUES (?, ?, ?, ?)
    ON CONFLICT(chain, ca) DO UPDATE SET pemilik = excluded.pemilik, sampai = excluded.sampai WHERE tangga_live_kunci.sampai < ?`)
    .run(chain, ca.toLowerCase(), pemilik, now + KUNCI_MS, now);
  return r.changes === 1;
}
export function lepasKunciToken(chain: string, ca: string, pemilik: string): void {
  getDb().prepare("DELETE FROM tangga_live_kunci WHERE chain = ? AND ca = ? AND pemilik = ?").run(chain, ca.toLowerCase(), pemilik);
}
let nomorKunci = 0;
const pemilikBaru = (): string => `${process.pid}:${++nomorKunci}:${Math.random().toString(36).slice(2, 8)}`;

// ---------------------------------------------------------------------------
// Keadaan
// ---------------------------------------------------------------------------
const tjTerbuka = (): LivePositionRow[] => getDb().prepare("SELECT * FROM live_positions WHERE varian = ? AND status = 'OPEN' ORDER BY opened_at").all(VARIAN_LIVE_TJ) as LivePositionRow[];

/** Posisi TJ terbuka untuk token ini (paling banyak satu). */
export function posisiTjToken(chain: string, ca: string): LivePositionRow | undefined {
  return getDb().prepare("SELECT * FROM live_positions WHERE varian = ? AND status = 'OPEN' AND chain = ? AND lower(token_address) = lower(?) ORDER BY id LIMIT 1").get(VARIAN_LIVE_TJ, chain, ca) as LivePositionRow | undefined;
}

/** Semua level tangga (semua baris tangga_kol) token ini ditutup: tidak ada beli level lagi sesudah keluar. */
export function tutupTanggaToken(chain: string, ca: string, alasan: string): number {
  const db = getDb();
  const rows = db.prepare("SELECT id, simbol, level_mc FROM tangga_kol WHERE chain = ? AND lower(ca) = lower(?)").all(chain, ca) as Array<{ id: number; simbol: string | null; level_mc: string }>;
  const ins = db.prepare("INSERT OR IGNORE INTO tangga_live (tangga_id, level, chain, ca, simbol, level_mc, pada, status, alasan) VALUES (?, ?, ?, ?, ?, ?, ?, 'TUTUP', ?)");
  let n = 0;
  for (const r of rows) {
    let lv: number[] = [];
    try { lv = JSON.parse(r.level_mc) as number[]; } catch { lv = []; }
    for (let i = 0; i < Math.max(3, lv.length); i++) n += ins.run(r.id, i, chain, ca, r.simbol, lv[i] ?? null, deps.sekarang(), alasan.slice(0, 300)).changes;
  }
  return n;
}

/**
 * Harga rata-rata tertimbang posisi TJ: Σ USD masuk ÷ Σ token dari semua beli sukses. Token per beli = token_amount ÷ 10^desimal;
 * bila tidak ada, atau berbeda > 3× dari price_usd laporan eksekutor (desimal EVM dianggap 18 — bisa salah), price_usd dipakai.
 * null = ada beli yang tidak bisa dinilai (exit otomatis menunggu; keluar manual tetap bisa).
 */
export async function rataTertimbangTj(lp: LivePositionRow): Promise<number | null> {
  const rows = getDb().prepare("SELECT usd, token_amount, price_usd FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES'").all(lp.id) as Array<{ usd: number | null; token_amount: string | null; price_usd: number | null }>;
  if (!rows.length) return null;
  const des = await deps.desimal(lp.chain, lp.token_address);
  let usd = 0, tok = 0;
  for (const r of rows) {
    const u = r.usd ?? 0;
    if (!(u > 0)) continue;
    let hargaA: number | null = null;
    const n = r.token_amount ? Number(String(r.token_amount).split(".")[0]) : NaN;
    if (des !== null && Number.isFinite(n) && n > 0) hargaA = u / (n / 10 ** des);
    const hargaB = r.price_usd && r.price_usd > 0 ? r.price_usd : null;
    let h = hargaA ?? hargaB;
    if (hargaA && hargaB && (hargaA / hargaB > 3 || hargaB / hargaA > 3)) {
      logger.warn(`TJ #${lp.id}: harga isi dari jumlah token ${hargaA} jauh dari price_usd ${hargaB} (desimal?) → pakai price_usd`);
      h = hargaB;
    }
    if (!h || !(h > 0)) return null;
    usd += u; tok += u / h;
  }
  return tok > 0 ? usd / tok : null;
}

function tandai(id: number, status: string, alasan: string | null, lpId: number | null = null, mc: number | null = null): void {
  getDb().prepare("UPDATE tangga_live SET status = ?, alasan = ?, live_position_id = COALESCE(?, live_position_id), mc_eksekusi = COALESCE(?, mc_eksekusi) WHERE id = ?")
    .run(status, alasan?.slice(0, 300) ?? null, lpId, mc, id);
}

// ---------------------------------------------------------------------------
// MASUK
// ---------------------------------------------------------------------------
export type HasilTj = { hasil: "diam" | "sudah" | "lewat" | "beli" | "gagal" | "simulasi"; alasan: string | null };

/**
 * Level `level` baris tangga `row` terisi di paper → beli live TJ bila semua gerbang lolos. Idempoten: klaim UNIQUE
 * (tangga_id, level) sebelum efek apa pun. Mengembalikan hasil ringkas (untuk log & uji).
 */
export async function tjSetelahIsi(row: BarisTanggaKol, level: number): Promise<HasilTj> {
  const s = saklarTj(row.chain);
  if (s) return { hasil: "diam", alasan: s };
  const db = getDb();
  const tl = getConfig().tanggaLive;
  const st = bacaStateTangga(row);
  const isi = st.terisi[level];
  const levelMc = st.levelMc[level];
  if (!isi || !levelMc) return { hasil: "diam", alasan: "level belum terisi" };
  if (db.prepare("SELECT 1 FROM tangga_live WHERE tangga_id = ? AND level = ?").get(row.id, level)) return { hasil: "sudah", alasan: "level ini sudah diputuskan" };
  const porsi = st.porsi[level] ?? 0;
  const usd = Math.round(tl.modalTjUsd * porsi * 100) / 100;
  const now = deps.sekarang();
  const klaim = (status: string, alasan: string | null, mc: number | null) => db.prepare(
    `INSERT OR IGNORE INTO tangga_live (tangga_id, level, chain, ca, simbol, level_mc, porsi, usd, isi_pada, isi_mc, pada, status, alasan, mc_eksekusi)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(row.id, level, row.chain, row.ca, row.simbol, levelMc, porsi, usd, isi.pada, isi.mc, now, status, alasan, mc);
  const lewatFinal = (alasan: string, mc: number | null = null): HasilTj => {
    const r = klaim("LEWAT", alasan, mc);
    if (r.changes !== 1) return { hasil: "sudah", alasan: "level ini sudah diputuskan" };
    logger.info(`TJ lewat $${row.simbol ?? "?"} level ${level + 1}: ${alasan}`);
    return { hasil: "lewat", alasan };
  };
  // isi basi (mis. level terisi saat live mati) → tidak dibeli belakangan
  const umurMnt = (now - isi.pada) / 60_000;
  if (umurMnt > tl.maksUmurIsiMenit) return lewatFinal(`isi basi: level terisi ${umurMnt.toFixed(0)} mnt lalu (> ${tl.maksUmurIsiMenit} mnt)`);
  if (!(usd > 0)) return lewatFinal("porsi level 0");
  // MC sekarang SEBELUM klaim (jaringan, tanpa efek). Tak terbaca → tick berikutnya mencoba lagi selama isi belum basi.
  let mc: number | null = null;
  try { mc = await deps.mc(row.chain as Chain, row.ca); } catch { mc = null; }
  if (mc === null || !(mc > 0)) return { hasil: "diam", alasan: "MC saat eksekusi tak terbaca — dicoba lagi tick berikutnya" };
  // KLAIM atomik — sesudah ini keputusan level ini final (tidak pernah diulang otomatis)
  const k = klaim("KLAIM", null, mc);
  if (k.changes !== 1) return { hasil: "sudah", alasan: "level ini sudah diputuskan" };
  const id = Number(k.lastInsertRowid);
  const lewat = (alasan: string): HasilTj => {
    tandai(id, "LEWAT", alasan);
    logger.info(`TJ lewat $${row.simbol ?? "?"} level ${level + 1}: ${alasan}`);
    return { hasil: "lewat", alasan };
  };
  // ANTI-KEJAR: harga sudah memantul di atas level → level batal
  const batasMc = levelMc * tl.antiKejarKali;
  if (mc > batasMc) return lewat(`anti-kejar: MC ${fmtMc(mc)} > level ${fmtMc(levelMc)} × ${tl.antiKejarKali}`);
  const pemilik = pemilikBaru();
  if (!ambilKunciToken(row.chain, row.ca, pemilik)) {
    // jual/keluar token ini sedang berjalan (proses lain) → klaim dilepas (belum ada efek), dicoba lagi tick berikutnya
    db.prepare("DELETE FROM tangga_live WHERE id = ? AND status = 'KLAIM'").run(id);
    return { hasil: "diam", alasan: "token sedang dikunci (jual/keluar berjalan) — dicoba lagi" };
  }
  try {
    const lpToken = posisiTjToken(row.chain, row.ca);
    const lpTangga = (db.prepare("SELECT live_position_id l FROM tangga_live WHERE tangga_id = ? AND status = 'BELI' AND live_position_id IS NOT NULL ORDER BY id LIMIT 1").get(row.id) as { l: number } | undefined)?.l ?? null;
    if (lpTangga !== null && lpToken?.id !== lpTangga) return lewat(`posisi TJ tangga ini (#${lpTangga}) sudah tutup — level tidak dibeli lagi`);
    if (lpToken && lpTangga === null) return lewat(`token ini sudah punya posisi TJ #${lpToken.id} dari tangga lain`);
    const tambah = lpToken?.id;
    if (tambah === undefined) {
      const buka = (db.prepare("SELECT COUNT(DISTINCT chain || ':' || lower(token_address)) n FROM live_positions WHERE varian = ? AND status = 'OPEN'").get(VARIAN_LIVE_TJ) as { n: number }).n;
      const sedang = (db.prepare("SELECT COUNT(DISTINCT chain || ':' || lower(ca)) n FROM tangga_live WHERE status = 'KLAIM' AND id <> ? AND pada >= ? AND NOT (chain = ? AND lower(ca) = lower(?))")
        .get(id, now - KLAIM_BASI_MS, row.chain, row.ca) as { n: number }).n;
      if (buka + sedang >= tl.maksTokenAktif) return lewat(`token TJ aktif penuh (${buka} terbuka + ${sedang} sedang dibeli ≥ ${tl.maksTokenAktif})`);
    }
    const batas = deps.batasLive(row.chain, row.ca, tambah !== undefined);
    if (batas) return lewat(batas);
    // baca ULANG saklar tepat sebelum efek (pemilik bisa mematikan di antara isi & beli)
    const s2 = saklarTj(row.chain);
    if (s2) return lewat(`saklar berubah: ${s2}`);
    // eksekutor: EVM = GMGN; Solana = config, KECUALI level tambahan → eksekutor posisi yang sudah ada (wallet sama)
    const cfgSol = tl.eksekutorSolana;
    const mode: "gmgn" | "jupiter" | "jupiter-simulasi" = row.chain !== "solana" ? "gmgn"
      : tambah === undefined ? cfgSol
      : deps.posisiJupiter(tambah) ? (cfgSol === "jupiter-simulasi" ? "jupiter-simulasi" : "jupiter") : "gmgn";
    const permintaan: PermintaanBeli = {
      posId: null, chain: row.chain as Chain, address: row.ca, symbol: row.simbol, usd, varian: VARIAN_LIVE_TJ,
      alasan: `tangga ${row.sumber} level ${level + 1}/${st.levelMc.length} MC ${fmtMc(levelMc)} (isi ${fmtMc(isi.mc)}, kini ${fmtMc(mc)}) porsi ${Math.round(porsi * 100)}% · jual semua ${tl.tpX}× rata-rata · tanpa SL${mode === "gmgn" ? "" : " · Jupiter"}`,
      slPct: null, tps: [], mcapMaksUsd: batasMc, ...(tambah !== undefined ? { tambahKeLpId: tambah } : {}),
    };
    if (mode === "jupiter-simulasi") {
      const sim = await deps.simulasiBeli(permintaan);
      tandai(id, "SIMULASI", sim.ringkas, null, mc);
      return { hasil: "simulasi", alasan: `simulasi Jupiter: ${sim.ringkas}` };
    }
    const lp = mode === "jupiter" ? await deps.beliJupiter(permintaan) : await deps.beliLive(permintaan);
    if (!lp) { tandai(id, "GAGAL", "beli live ditolak/gagal (lihat pesan LIVE)", null, mc); return { hasil: "gagal", alasan: "beli live null" }; }
    tandai(id, "BELI", null, lp.id, mc);
    const segar = getLivePosition(lp.id) ?? lp;
    const rata = await rataTertimbangTj(segar).catch(() => null);
    deps.notify(`🪜 TJ $${row.simbol ?? "?"} (${row.chain}) level ${level + 1}/${st.levelMc.length} ${fmtMc(levelMc)} → beli $${usd.toFixed(2)} (MC kini ${fmtMc(mc)})` +
      `\nPosisi live #${segar.id}: total masuk $${segar.usd_in.toFixed(2)}${rata ? ` · rata-rata tertimbang ${rata.toPrecision(4)} → jual semua di ${tl.tpX}× ≈ ${(rata * tl.tpX).toPrecision(4)}` : ""} · tanpa SL · nilai ulang hari ke-${tl.horizonHari}`);
    return { hasil: "beli", alasan: null };
  } catch (err) {
    // status beli TIDAK pasti (swap mungkin terkirim) → jangan pernah dicoba ulang otomatis
    tandai(id, "PERLU_CEK", `galat: ${String(err).slice(0, 200)}`, null, mc);
    deps.notify(`🔴 LIVE TJ PERLU_CEK $${row.simbol ?? "?"} level ${level + 1}: galat saat beli (${String(err).slice(0, 160)}). Tidak diulang otomatis — cek wallet.\n${row.ca}`);
    logger.error({ err: String(err) }, "TJ: beli live galat");
    return { hasil: "gagal", alasan: String(err) };
  } finally {
    lepasKunciToken(row.chain, row.ca, pemilik);
  }
}

/** Semua baris tangga dengan level terisi yang belum diputuskan → tjSetelahIsi berurutan (level 1 dulu: posisi dibuka lalu ditambah). */
async function masukTick(): Promise<void> {
  const tl = getConfig().tanggaLive;
  if (!tl.aktif) return;
  const rows = getDb().prepare(`SELECT * FROM tangga_kol t WHERE status IN ('sebagian', 'penuh')
    AND (SELECT COUNT(*) FROM tangga_live l WHERE l.tangga_id = t.id) < 3 ORDER BY dibuat_pada`).all() as BarisTanggaKol[];
  for (const row of rows) {
    if (!tl.chains.includes(row.chain as never)) continue;
    let st;
    try { st = bacaStateTangga(row); } catch { continue; }
    for (let i = 0; i < st.terisi.length; i++) {
      if (!st.terisi[i]) continue;
      try {
        const r = await tjSetelahIsi(row, i);
        if (r.hasil !== "sudah" && r.hasil !== "diam") logger.info(`TJ $${row.simbol ?? "?"} level ${i + 1}: ${r.hasil}${r.alasan ? ` — ${r.alasan}` : ""}`);
      } catch (err) { logger.warn({ err: String(err), tangga: row.id, level: i }, "TJ: masuk gagal"); }
    }
  }
}

/** KLAIM basi (proses berhenti di tengah beli): status beli tidak diketahui → PERLU_CEK + notify sekali (tidak diulang). */
function bereskanKlaimBasi(): void {
  const db = getDb();
  const basi = db.prepare("SELECT id, simbol, ca, level FROM tangga_live WHERE status = 'KLAIM' AND pada < ?").all(deps.sekarang() - KLAIM_BASI_MS) as Array<{ id: number; simbol: string | null; ca: string; level: number }>;
  for (const b of basi) {
    const r = db.prepare("UPDATE tangga_live SET status = 'PERLU_CEK', alasan = 'klaim basi (proses berhenti sebelum hasil beli tercatat)' WHERE id = ? AND status = 'KLAIM'").run(b.id);
    if (r.changes === 1) deps.notify(`🔴 LIVE TJ $${b.simbol ?? "?"} level ${b.level + 1}: proses berhenti di tengah beli — status tidak diketahui, TIDAK diulang. Cek wallet manual.\n${b.ca}`);
  }
}

// ---------------------------------------------------------------------------
// KELUAR
// ---------------------------------------------------------------------------
/** Hitung tick berturut di atas syarat (kv); true = cukup tick → bertindak. Syarat palsu mereset hitungan. */
function konfirmasi(kunci: string, syarat: boolean): boolean {
  if (!syarat) { if (kvGet(kunci)) kvSet(kunci, ""); return false; }
  const n = Number(kvGet(kunci) || 0) + 1;
  kvSet(kunci, String(n));
  return n >= TUNGGAL_KONFIRMASI;
}

/**
 * Jual 100 % posisi TJ (semua level) di bawah kunci token; semua level tangga token ditutup SEBELUM jual (keputusan keluar
 * final — tidak ada beli level lagi walau jual gagal dan dicoba ulang). true = jual terkirim & dibukukan.
 */
export async function jualTj(lp0: LivePositionRow, alasan: string, porsi = 1): Promise<boolean> {
  const pemilik = pemilikBaru();
  if (!ambilKunciToken(lp0.chain, lp0.token_address, pemilik)) { logger.info(`TJ #${lp0.id}: jual ditunda — token sedang dikunci`); return false; }
  try {
    const lp = getLivePosition(lp0.id);
    if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) { kvSet(`live_tj_keluar_${lp0.id}`, ""); return false; }
    tutupTanggaToken(lp.chain, lp.token_address, `keluar: ${alasan}`); // jual pertama (juga "modal dulu") menutup level sisa
    const kG = `live_tj_gagal_jual_${lp.id}`;
    const g = kvGetJson<{ n: number; pada: number } | null>(kG, null);
    if (g && g.n >= MAKS_GAGAL_JUAL && deps.sekarang() - g.pada < 30 * 60_000) return false;
    logger.info(`TJ #${lp.id} $${lp.symbol ?? "?"}: ${alasan}`);
    const ok = await deps.jualLive(lp, porsi, alasan);
    if (ok) {
      kvSet(kG, "");
      const s = getLivePosition(lp.id);
      if (porsi < 1) {
        deps.notify(`🪜 TJ #${lp.id} $${lp.symbol ?? "?"}: AMBIL MODAL ${Math.round(porsi * 100)} % (${alasan}). Sisa bag jalan sampai ${getConfig().tanggaLive.moonbagX}× rata-rata, tanpa SL; level tangga sisa ditutup.`);
      } else {
        kvSet(`live_tj_keluar_${lp.id}`, "");
        deps.notify(`🪜 TJ #${lp.id} $${lp.symbol ?? "?"}: KELUAR 100 % (${alasan}). Semua level tangga token ini ditutup${s && s.status === "CLOSED" && s.pnl_usd !== null ? ` · PnL ${s.pnl_usd >= 0 ? "+" : "−"}$${Math.abs(s.pnl_usd).toFixed(2)}` : ""}.`);
      }
    } else {
      const n = (g?.n ?? 0) + 1;
      kvSetJson(kG, { n, pada: deps.sekarang() });
      if (n === MAKS_GAGAL_JUAL) deps.notify(`⚠️ TJ #${lp.id} $${lp.symbol ?? "?"}: jual gagal ${n}× berturut (${alasan}) — dicoba lagi paling cepat tiap 30 mnt. Pertimbangkan jual manual.`);
    }
    return ok;
  } finally {
    lepasKunciToken(lp0.chain, lp0.token_address, pemilik);
  }
}

/** Posisi TJ terbuka untuk CA ini (chain mana pun) — untuk CLI keluar. */
export function posisiTjUntukCa(ca: string): LivePositionRow[] {
  return getDb().prepare("SELECT * FROM live_positions WHERE varian = ? AND status = 'OPEN' AND lower(token_address) = lower(?) ORDER BY id").all(VARIAN_LIVE_TJ, ca) as LivePositionRow[];
}

/**
 * KELUAR MANUAL (CLI tangga-kol.ts keluar <ca> --ya; mis. Jewawut menulis exit): semua level tangga token ditutup (tidak ada beli
 * level lagi) dan permintaan jual 100 % dicatat per posisi (kv live_tj_keluar_<lp>) — dieksekusi job live-tj pada tick berikutnya.
 */
export function mintaKeluarTj(ca: string, alasan: string): { posisi: LivePositionRow[]; levelDitutup: number } {
  const posisi = posisiTjUntukCa(ca);
  const chains = new Set<string>(posisi.map((p) => p.chain));
  for (const r of getDb().prepare("SELECT DISTINCT chain FROM tangga_kol WHERE lower(ca) = lower(?)").all(ca) as Array<{ chain: string }>) chains.add(r.chain);
  let levelDitutup = 0;
  for (const c of chains) levelDitutup += tutupTanggaToken(c, ca, `keluar manual: ${alasan}`);
  for (const lp of posisi) kvSet(`live_tj_keluar_${lp.id}`, alasan.slice(0, 200));
  return { posisi, levelDitutup };
}

async function keluarTick(): Promise<void> {
  const buka = tjTerbuka();
  if (!buka.length) return;
  const tl = getConfig().tanggaLive;
  const adaKunciGmgn = deps.adaKunciApi();
  const now = deps.sekarang();
  for (const lp0 of buka) {
    try {
      const lp = getLivePosition(lp0.id);
      if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) continue;
      const jup = deps.posisiJupiter(lp.id);
      if (!jup && !adaKunciGmgn) continue;
      // 1) KELUAR MANUAL (Jewawut menulis exit → CLI tangga-kol.ts keluar <ca> --ya)
      const minta = kvGet(`live_tj_keluar_${lp.id}`);
      if (minta) { await jualTj(lp, `TJ_KELUAR manual: ${minta}`); continue; }
      // 2) HORIZON: nilai ulang (catat + notify sekali), TIDAK dijual
      if (now - lp.opened_at >= tl.horizonHari * 86_400_000 && !kvGet(`live_tj_horizon_${lp.id}`)) {
        kvSet(`live_tj_horizon_${lp.id}`, String(now));
        const xL = kvGetJson<{ x: number } | null>(`live_tj_x_${lp.id}`, null)?.x;
        deps.notify(`⏳ TJ #${lp.id} $${lp.symbol ?? "?"}: ${tl.horizonHari} hari sejak beli pertama${xL ? ` · ${xL.toFixed(2)}× rata-rata` : ""} — NILAI ULANG (tidak dijual otomatis; tetap jual semua di ${tl.tpX}×). Keluar manual: tangga-kol.ts keluar ${lp.token_address} --ya`);
        logger.info(`TJ #${lp.id}: horizon ${tl.horizonHari} hari — nilai ulang`);
      }
      // 3) EXIT 3× rata-rata tertimbang (dua tick berturut)
      const rata = await rataTertimbangTj(lp);
      if (!rata) {
        if (!kvGet(`live_tj_tanpa_rata_${lp.id}`)) { kvSet(`live_tj_tanpa_rata_${lp.id}`, "1"); deps.notify(`⚠️ TJ #${lp.id} $${lp.symbol ?? "?"}: harga rata-rata isi tidak diketahui — exit ${tl.tpX}× otomatis tidak jalan; keluar manual lewat CLI.`); }
        continue;
      }
      const harga = await deps.hargaKini(lp.chain, lp.token_address);
      if (!harga || !(harga > 0)) continue;
      const x = harga / rata;
      kvSetJson(`live_tj_x_${lp.id}`, { x, rata, pada: now });
      if (tl.exitMode === "modalDulu") {
        // gaya Jewawut: ambil modal sekali di modalDuluX, sisa (moonbag) di moonbagX — keduanya dua tick berturut
        const sudahModal = !!kvGet(`live_tj_modal_${lp.id}`);
        if (!sudahModal && konfirmasi(`live_tj_md_n_${lp.id}`, x >= tl.modalDuluX)) {
          kvSet(`live_tj_md_n_${lp.id}`, "");
          if (await jualTj(lp, `TJ_MODAL ${tl.modalDuluX}× harga ${x.toFixed(2)}× rata-rata tertimbang ${rata.toPrecision(4)}`, tl.porsiModalDulu)) kvSet(`live_tj_modal_${lp.id}`, String(now));
        } else if (sudahModal && konfirmasi(`live_tj_tp_n_${lp.id}`, x >= tl.moonbagX)) {
          kvSet(`live_tj_tp_n_${lp.id}`, "");
          await jualTj(lp, `TJ_MOONBAG ${tl.moonbagX}× harga ${x.toFixed(2)}× rata-rata tertimbang ${rata.toPrecision(4)}`);
        }
      } else if (konfirmasi(`live_tj_tp_n_${lp.id}`, x >= tl.tpX)) {
        kvSet(`live_tj_tp_n_${lp.id}`, "");
        await jualTj(lp, `TJ_${tl.tpX}X harga ${x.toFixed(2)}× rata-rata tertimbang ${rata.toPrecision(4)}`);
      }
    } catch (err) {
      logger.warn({ err: String(err), lp: lp0.id }, "TJ: tick posisi gagal");
    }
  }
}

// ---------------------------------------------------------------------------
// JOB live-tj
// ---------------------------------------------------------------------------
let jalan = false;
export async function tjTick(): Promise<void> {
  if (jalan) return;
  jalan = true;
  try {
    // order Jupiter yang statusnya belum pasti → tuntaskan dulu (dijaga dari pemanggilan ganda di eksekutorJupiter)
    if (getConfig().tanggaLive.eksekutorSolana !== "gmgn" || tjTerbuka().some((lp) => deps.posisiJupiter(lp.id))) {
      try { await deps.pulihkanJupiter(); } catch (err) { logger.warn({ err: String(err) }, "TJ: pemulihan Jupiter gagal"); }
    }
    bereskanKlaimBasi();
    await keluarTick(); // exit dulu (jalan walau saklar beli mati)
    await masukTick();
  } finally { jalan = false; }
}

// ---------------------------------------------------------------------------
// LAPORAN (/pm & CLI)
// ---------------------------------------------------------------------------
export function barisPmTj(): string[] {
  const db = getDb();
  const tl = getConfig().tanggaLive;
  const n = db.prepare("SELECT status, COUNT(*) n FROM tangga_live GROUP BY status").all() as Array<{ status: string; n: number }>;
  const hit = (s: string) => n.find((r) => r.status === s)?.n ?? 0;
  if (!tl.aktif && hit("BELI") === 0 && hit("PERLU_CEK") === 0 && tjTerbuka().length === 0) return [`🪜 Live tangga TJ: saklar MATI · belum ada posisi`];
  const buka = tjTerbuka();
  const tutup = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(pnl_usd), 0) pnl FROM live_positions WHERE varian = ? AND status = 'CLOSED'").get(VARIAN_LIVE_TJ) as { n: number; pnl: number };
  let belum = 0;
  const detail: string[] = [];
  for (const lp of buka) {
    const xr = kvGetJson<{ x: number; rata: number } | null>(`live_tj_x_${lp.id}`, null);
    const x = xr?.x ?? 1;
    belum += lp.usd_out + (lp.sisa_bps / 10_000) * lp.usd_in * x - lp.usd_in - gasLivePosisi(lp.id);
    const lv = db.prepare("SELECT GROUP_CONCAT(level + 1) g FROM tangga_live WHERE live_position_id = ? AND status = 'BELI'").get(lp.id) as { g: string | null };
    detail.push(`  #${lp.id} $${lp.symbol ?? "?"} ${lp.chain}: masuk $${lp.usd_in.toFixed(2)} level ${lv.g ?? "?"} · ${xr ? `${x.toFixed(2)}×` : "x ?"} (target ${tl.tpX}×)`);
  }
  const u = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
  return [`🪜 Live tangga TJ ($${tl.modalTjUsd}/token, jual ${tl.tpX}× rata-rata, tanpa SL): saklar ${tl.aktif ? "🟢" : "🔴 mati"} · beli level ${hit("BELI")} · terbuka ${buka.length} · tutup ${tutup.n} PnL ${u(tutup.pnl)} · belum ≈ ${u(belum)} · lewat ${hit("LEWAT")} · gagal ${hit("GAGAL")}${hit("PERLU_CEK") ? ` · ⚠ PERLU_CEK ${hit("PERLU_CEK")}` : ""}${hit("SIMULASI") ? ` · simulasi ${hit("SIMULASI")}` : ""}`, ...detail];
}
