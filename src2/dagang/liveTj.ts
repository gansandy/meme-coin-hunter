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
//     8. BATAS MODAL PER TOKEN: total USD masuk satu posisi ≤ modalTjUsd (level dipotong / batal) — penting untuk exit
//        "resistance" yang TIDAK menutup level belum terisi sesudah jual sepotong.
//
// ── KELUAR (tanpa stop loss; tanggaLive.exitMode) ─────────────────────────────────────────────────────────────────────
//   Rata-rata tertimbang = Σ USD masuk ÷ Σ token diterima dari semua beli level sukses (= E3 paper: 3× rata-rata BERJALAN).
//   "resistance" (BAWAAN, 25 Sep malam — cara Jewawut di grafik PONS 4H: jual di resistance, berulang, bag inti ditahan):
//     zona S/R 4H (zonaSr, lilin GMGN yang sudah tutup, dihitung ulang paling sering tiap 1 jam per posisi, cache kv
//     live_tj_sr_<lp>). Zona JUAL = resistance di ATAS close lilin 4H terakhir yang sudah tutup (resistanceDiAtas, sama dengan
//     simulator sr-swing & backtest support-zona-bt; zona support/flip/swing low di bawah close TIDAK dijual), kekuatan ≥ 2, batas
//     bawah > rata-rata × minUntungResistanceX, TIDAK bertumpang dengan level tangga posisi ini (level MC ÷ supply GMGN = pita
//     support tempat bot membeli / masih menunggu beli), dan belum pernah dijual posisi ini. Harga ≥ batas bawah zona pada DUA
//     tick berturut → jual porsiJualResistance dari SISA (terendah dulu, satu zona per konfirmasi), HANYA bila untung bersih
//     potongan itu > 0 menurut biaya NYATA (gas_usd live_trades posisi/chain; belum ada data biaya → tidak menjual, notifikasi
//     sekali). "Sudah dijual" dibaca dari BUKU BESAR live_trades (baris SELL non-GAGAL ber-alasan TJ_RESISTANCE zona …) yang
//     ditulis eksekutor SEBELUM swap dikirim → restart / hasil belum pasti (PERLU_CEK) tidak menjual zona yang sama dua kali.
//     BAG INTI: potongan dikecilkan agar sisa ≥ bagIntiMin × puncak jumlah token (buku besar live_trades); sisa ≤ bagIntiMin →
//     tidak menjual lagi. Level tangga yang belum terisi TETAP aktif (Jewawut menambah lagi di support). Tidak ada jual otomatis
//     lain (tanpa SL, tanpa TP penuh). DATA: backtest aturan RES pada kartu conviction Solana (support-zona-bt/HASIL.md) KALAH
//     dari E3 ("semua" 3×) — lihat komentar config tanggaLive.exitMode.
//   "modalDulu": jual porsiModalDulu di modalDuluX × rata-rata, sisa di moonbagX ×. "semua": harga ≥ tpX × rata-rata pada DUA
//     tick berturut → jual 100 %. Kedua mode lama menutup semua level tangga token itu saat jual pertama (TUTUP).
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
import type { Candle, Chain } from "../collectors/types.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata (PERLU_CEK, jual, bag inti) → tetap masuk chat utama mode ringkas
import { logger } from "../util/logger.js";
import { alasanBatasLive, beliLive, jualLive, liveAktif, posisiJupiter, VARIAN_LIVE_TJ, type PermintaanBeli } from "./eksekutorLive.js";
import { beliJupiter, pulihkanJupiter, simulasiBeliJupiter } from "./eksekutorJupiter.js";
import { kunciApiTrade } from "./gmgnTrade.js";
import { hargaIndependen } from "./penjagaHarga.js";
import { desimalMintSolanaRpc } from "./solanaRpc.js";
import { DEPS_TANGGA_ASLI, bacaStateTangga, type BarisTanggaKol } from "../belajar/tanggaKol.js";
import { DEPS_LEVEL_SR_ASLI, MIN_LILIN_SR, OPSI_PILIH_SR_BAKU, labelSr, lilinTutup, resistanceJual, resolusiMs, type ResolusiSr } from "../belajar/levelSupport.js";
import { OPSI_ZONA_SR_BAKU, resistanceDiAtas, zonaSr, type ZonaSr } from "../belajar/zonaSr.js";
import { kirimUpdateJualBilaBerubah, tandaiSidikTj, teksJualTj, teksRencanaTj, teksTerisiTj, zonaKeMc, type ZonaMc } from "./kartuTj.js";

export const JOB_LIVE_TJ = "live-tj";
const KLAIM_BASI_MS = 10 * 60_000;       // KLAIM tanpa hasil > 10 mnt = proses berhenti di tengah beli
const KUNCI_MS = 10 * 60_000;            // kunci token (beli GMGN ≤ ±2 mnt, konfirmasi Jupiter ≤ 5 mnt)
const TUNGGAL_KONFIRMASI = 2;            // tick berturut di atas target sebelum menjual
const MAKS_GAGAL_JUAL = 5;               // sesudah 5 jual gagal berturut: dicoba paling cepat tiap 30 mnt (tidak membanjiri notifikasi)
// zona resistance per posisi dihitung ulang paling sering tiap SR_SEGAR_MS (25 Sep malam, perintah pemilik "support pakai 1 jam
// saja"): 15 mnt untuk resolusi 1H (lilin 1H berganti tiap jam — segar lebih sering supaya zona ikut lilin), 1 jam untuk 4H.
const srSegarMs = (resolusi: ResolusiSr): number => (resolusi === "1h" ? 15 * 60_000 : 60 * 60_000);
/** Label timeframe S/R aktif ("1H"/"4H") untuk teks kartu — dari tanggaLive.resolusiSr. */
const tfSr = (): string => labelSr(getConfig().tanggaLive.resolusiSr);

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
  /** Lilin (resolusiSr) GMGN [fromMs, toMs] untuk zona resistance (exit "resistance"); ts dalam DETIK = waktu buka lilin. */
  lilin4h: (chain: string, ca: string, resolusi: ResolusiSr, fromMs: number, toMs: number) => Promise<Candle[]>;
  /** Harga & MC GMGN dari SATU pembacaan (MC ÷ harga = supply — konversi yang sama dengan level tangga zona support). */
  hargaMc: (chain: string, ca: string) => Promise<{ harga: number; mc: number } | null>;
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
  lilin4h: (c, a, resolusi, dari, sampai) => DEPS_LEVEL_SR_ASLI.lilinSr(c as Chain, a, resolusi, dari, sampai),
  hargaMc: (c, a) => DEPS_LEVEL_SR_ASLI.hargaMc(c as Chain, a),
};
let deps: DepsTj = DEPS_ASLI;
/** UJI SAJA: ganti sebagian dependensi (eksekusi di-mock). `null` = kembali ke asli. Jangan dipanggil dari bot. */
export function _pakaiDepsTjUntukUji(d: Partial<DepsTj> | null): void { deps = d ? { ...DEPS_ASLI, ...d } : DEPS_ASLI; }

const fmtMc = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const pct = (x: number): string => `${Math.round(x * 1000) / 10} %`;
type TanggaLive = ReturnType<typeof getConfig>["tanggaLive"];
/** Ringkasan aturan exit mode aktif (pesan beli, notifikasi, /pm). */
function teksExit(tl: TanggaLive): string {
  if (tl.exitMode === "resistance") return `jual ${pct(tl.porsiJualResistance)} sisa di tiap zona resistance 4H${tl.minUntungResistanceX > 1 ? ` ≥ ${tl.minUntungResistanceX}× rata-rata` : " di atas rata-rata"}, bag inti ≥ ${pct(tl.bagIntiMin)}`;
  if (tl.exitMode === "modalDulu") return `ambil modal ${pct(tl.porsiModalDulu)} di ${tl.modalDuluX}×, sisa di ${tl.moonbagX}× rata-rata`;
  return `jual semua ${tl.tpX}× rata-rata`;
}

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

// ---------------------------------------------------------------------------
// KARTU 🪜 RENCANA (25 Sep malam, permintaan pemilik: "support di berapa yang akan diambil posisinya harus kamu laporkan,
// dan rencana jual di resistance berapa harus ada update-nya") — dipanggil saat tangga BARU dibuat, baik dari conviction
// (belajar/conviction.ts buatTanggaConviction) maupun CLI Jewawut (alat/tangga-kol.ts tambah, via tambahTanggaKol). Hanya
// untuk chain di tanggaLive.chains. Resistance = zona zonaSr DI ATAS harga/MC dari pembacaan yang SAMA dipakai untuk level
// support (tanpa panggilan jaringan tambahan) — `semuaZona` undefined/kosong (mis. level tulisan manusia tanpa lilin) →
// resistance []. Galat kartu TIDAK boleh menggagalkan pembuatan tangga (try/catch di sini).
// ---------------------------------------------------------------------------
export interface InfoRencanaTj {
  chain: string; ca: string; sym: string | null; harga: number; mcKini: number; alasan: string | null;
  levelMc: readonly number[]; porsi: readonly number[]; berlakuHari: number; nLilin: number;
  semuaZona: readonly ZonaSr[] | undefined; tf: string;
}

export async function kirimRencanaTj(o: InfoRencanaTj): Promise<void> {
  try {
    const tl = getConfig().tanggaLive;
    if (!tl.chains.includes(o.chain as never)) return; // kartu hanya untuk chain TJ
    const resistanceZona = o.semuaZona ? resistanceDiAtas(o.semuaZona, o.harga, OPSI_PILIH_SR_BAKU.minKekuatan) : [];
    const resistance = zonaKeMc(resistanceZona, o.harga, o.mcKini);
    const teks = teksRencanaTj({
      sym: o.sym ?? "?", chain: o.chain, ca: o.ca, mcKini: o.mcKini, alasan: o.alasan,
      levelMc: [...o.levelMc], porsi: [...o.porsi], modalUsd: tl.modalTjUsd, berlakuHari: o.berlakuHari,
      resistance, porsiJual: tl.porsiJualResistance, bagIntiMin: tl.bagIntiMin, nLilin: o.nLilin, saklar: saklarTj(o.chain), tf: o.tf,
    });
    deps.notify(teks);
    const lp = posisiTjToken(o.chain, o.ca); // posisi live sudah ada (level tambahan) → tandai supaya UPDATE tidak mengulang isi ini
    if (lp) tandaiSidikTj(lp.id, resistance);
  } catch (err) {
    logger.warn({ err: String(err), chain: o.chain, ca: o.ca }, "TJ: kartu rencana gagal");
  }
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
    for (let i = 0; i < (lv.length || 3); i++) n += ins.run(r.id, i, chain, ca, r.simbol, lv[i] ?? null, deps.sekarang(), alasan.slice(0, 300)).changes;
  }
  return n;
}

/**
 * Harga rata-rata tertimbang posisi TJ: Σ USD masuk ÷ Σ token dari semua beli sukses. Token per beli = token_amount ÷ 10^desimal;
 * bila tidak ada, atau berbeda > 3× dari price_usd laporan eksekutor (desimal EVM dianggap 18 — bisa salah), price_usd dipakai.
 * null = ada beli yang tidak bisa dinilai (exit otomatis menunggu; keluar manual tetap bisa).
 */
export async function rataTertimbangTj(lp: LivePositionRow): Promise<number | null> {
  const rows = getDb().prepare("SELECT usd, token_amount, price_usd FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES'").all(lp.id) as Array<BarisIsi>;
  if (!rows.length) return null;
  const des = await deps.desimal(lp.chain, lp.token_address);
  let usd = 0, tok = 0;
  for (const r of rows) {
    const u = r.usd ?? 0;
    if (!(u > 0)) continue;
    const h = hargaIsi(lp, r, des);
    if (h === null) return null;
    usd += u; tok += u / h;
  }
  return tok > 0 ? usd / tok : null;
}

type BarisIsi = { usd: number | null; token_amount: string | null; price_usd: number | null };
/** Harga isi satu beli: USD ÷ (token_amount ÷ 10^desimal); price_usd eksekutor bila jumlah token tak ada / meleset > 3×. */
function hargaIsi(lp: LivePositionRow, r: BarisIsi, des: number | null): number | null {
  const u = r.usd ?? 0;
  let hargaA: number | null = null;
  const n = r.token_amount ? Number(String(r.token_amount).split(".")[0]) : NaN;
  if (des !== null && Number.isFinite(n) && n > 0) hargaA = u / (n / 10 ** des);
  const hargaB = r.price_usd && r.price_usd > 0 ? r.price_usd : null;
  let h = hargaA ?? hargaB;
  if (hargaA && hargaB && (hargaA / hargaB > 3 || hargaB / hargaA > 3)) {
    logger.warn(`TJ #${lp.id}: harga isi dari jumlah token ${hargaA} jauh dari price_usd ${hargaB} (desimal?) → pakai price_usd`);
    h = hargaB;
  }
  return h && h > 0 ? h : null;
}

/**
 * BUKU BESAR BAG posisi TJ (exit "resistance"): jumlah token dipegang dihitung kronologis dari live_trades — beli SUKSES menambah
 * USD ÷ harga isi (sama dengan rataTertimbangTj), setiap jual yang tidak GAGAL/GAGAL_TERPUTUS (termasuk yang belum pasti — anggapan
 * aman: bag inti tidak ikut terjual) mengalikan pegangan dengan (1 − bps/10.000). `rel` = pegangan ÷ PUNCAK pegangan
 * (definisi data pemenang: sisa bag dari puncak). `dibeli` = Σ token dari semua beli (pembagi jatah gas beli per potongan).
 * null = ada beli yang tidak bisa dinilai.
 */
export async function bagTj(lp: LivePositionRow): Promise<{ tok: number; puncak: number; rel: number; dibeli: number } | null> {
  const rows = getDb().prepare("SELECT side, usd, token_amount, price_usd, bps, status FROM live_trades WHERE live_position_id = ? ORDER BY id")
    .all(lp.id) as Array<BarisIsi & { side: string; bps: number | null; status: string }>;
  const des = await deps.desimal(lp.chain, lp.token_address);
  let tok = 0, puncak = 0, dibeli = 0;
  for (const r of rows) {
    if (r.side === "BUY") {
      if (r.status !== "SUKSES" || !((r.usd ?? 0) > 0)) continue;
      const h = hargaIsi(lp, r, des);
      if (h === null) return null;
      tok += r.usd! / h;
      dibeli += r.usd! / h;
      puncak = Math.max(puncak, tok);
    } else if (r.side === "SELL" && !/^GAGAL/.test(r.status)) {
      const bps = r.bps ?? 0;
      tok = bps >= 9_990 ? 0 : tok * (1 - Math.min(10_000, Math.max(0, bps)) / 10_000);
    }
  }
  return puncak > 0 ? { tok, puncak, rel: tok / puncak, dibeli } : null;
}

/**
 * FUNGSI MURNI: potongan jual di resistance (fraksi dari SISA yang dipegang) — porsi (tanggaLive.porsiJualResistance), dikecilkan
 * agar pegangan sesudah jual ≥ bagIntiMin × puncak; dibulatkan KE BAWAH ke 1 bps supaya pembulatan tidak menembus bag inti.
 * 0 = jangan jual (bag inti tercapai).
 */
export function porsiJualSepotong(rel: number, porsi: number, bagIntiMin: number): number {
  if (!(rel > 0) || !(porsi > 0) || rel <= bagIntiMin) return 0;
  const f = Math.min(porsi, 1 - bagIntiMin / rel, 1);
  return Math.floor(f * 10_000 + 1e-9) / 10_000;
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
    // BATAS MODAL PER TOKEN (25 Sep malam): exit "resistance" menjual sepotong TANPA menutup level yang belum terisi (Jewawut
    // menambah lagi di support) — total USD masuk satu posisi dijaga ≤ modalTjUsd: level dipotong ke sisa modal, atau batal.
    const sudahMasuk = lpToken?.usd_in ?? 0;
    const sisaModal = Math.floor((tl.modalTjUsd - sudahMasuk) * 100 + 1e-6) / 100;
    if (!(sisaModal >= 0.01)) return lewat(`modal per token penuh: sudah masuk $${sudahMasuk.toFixed(2)} ≥ modalTjUsd $${tl.modalTjUsd}`);
    const usdBeli = Math.min(usd, sisaModal);
    if (usdBeli < usd) db.prepare("UPDATE tangga_live SET usd = ? WHERE id = ?").run(usdBeli, id);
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
      posId: null, chain: row.chain as Chain, address: row.ca, symbol: row.simbol, usd: usdBeli, varian: VARIAN_LIVE_TJ,
      alasan: `tangga ${row.sumber} level ${level + 1}/${st.levelMc.length} MC ${fmtMc(levelMc)} (isi ${fmtMc(isi.mc)}, kini ${fmtMc(mc)}) porsi ${Math.round(porsi * 100)}%${usdBeli < usd ? ` (dipotong ke sisa modal $${usdBeli.toFixed(2)})` : ""} · ${teksExit(tl)} · tanpa SL${mode === "gmgn" ? "" : " · Jupiter"}`,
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
    // KARTU 🟢 TERISI (25 Sep malam): MENGGANTI pesan beli lama TJ (satu kartu per beli, bukan dua). Resistance hanya
    // dihitung pada exitMode "resistance" (mode lain tidak jual di zona) — dari cache SR posisi (dihitung bila belum ada).
    try {
      const sisaLevel = st.levelMc.map((m, i) => ({ mc: m, porsi: st.porsi[i] ?? 0, ada: st.terisi[i] !== null })).filter((x) => !x.ada).map(({ mc: m, porsi: p }) => ({ mc: m, porsi: p }));
      let resistance: ZonaMc[] = [];
      let mcRata: number | null = null;
      if (tl.exitMode === "resistance") {
        const sr = await zonaPosisiTj(segar, deps.sekarang()).catch(() => null);
        if (sr && sr.supply !== null) {
          mcRata = rata !== null ? rata * sr.supply : null;
          if (rata !== null) {
            const terjual = zonaTerjualTj(segar.id);
            const levelHargaX = hargaLevelTangga(segar.id, sr.supply);
            const pad = OPSI_ZONA_SR_BAKU.pad;
            const rencanaZona = resistanceJual(sr.zona, sr.acuan, rata, tl.minUntungResistanceX)
              .filter((r) => !terjual.some((s) => tumpang(r, s)))
              .filter((r) => !levelHargaX.some((p) => p >= r.lo * (1 - pad) && p <= r.hi * (1 + pad)));
            resistance = zonaKeMc(rencanaZona, 1, sr.supply);
          }
        }
      }
      deps.notify(teksTerisiTj({
        sym: row.simbol ?? "?", chain: row.chain, ca: row.ca, level: level + 1, nLevel: st.levelMc.length,
        mcIsi: mc, usdMasuk: usdBeli, totalMasuk: segar.usd_in, mcRata, sisaLevel, modalUsd: tl.modalTjUsd,
        resistance, porsiJual: tl.porsiJualResistance, bagIntiMin: tl.bagIntiMin, tf: tfSr(),
      }));
    } catch (err) {
      logger.warn({ err: String(err), lp: segar.id }, "TJ: kartu terisi gagal — pesan cadangan");
      const rencana = tl.exitMode === "semua" && rata ? `jual semua di ${tl.tpX}× ≈ ${(rata * tl.tpX).toPrecision(4)}` : teksExit(tl);
      deps.notify(`🪜 TJ $${row.simbol ?? "?"} (${row.chain}) level ${level + 1}/${st.levelMc.length} ${fmtMc(levelMc)} → beli $${usdBeli.toFixed(2)} (MC kini ${fmtMc(mc)})` +
        `\nPosisi live #${segar.id}: total masuk $${segar.usd_in.toFixed(2)}${rata ? ` · rata-rata tertimbang ${rata.toPrecision(4)}` : ""} → ${rencana} · tanpa SL · nilai ulang hari ke-${tl.horizonHari}`);
    }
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
  // 1–3 level per tangga (zona support grafik bisa hanya 1–2): baris yang masih punya level belum diputuskan
  const rows = getDb().prepare(`SELECT * FROM tangga_kol t WHERE status IN ('sebagian', 'penuh')
    AND (SELECT COUNT(*) FROM tangga_live l WHERE l.tangga_id = t.id) < (CASE WHEN json_valid(t.level_mc) THEN json_array_length(t.level_mc) ELSE 3 END) ORDER BY dibuat_pada`).all() as BarisTanggaKol[];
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
 * Jual `porsi` (fraksi SISA yang dipegang; bawaan 100 %) posisi TJ di bawah kunci token. Bawaan: semua level tangga token ditutup
 * SEBELUM jual (keputusan keluar final — tidak ada beli level lagi walau jual gagal dan dicoba ulang). `tutupLevel: false` (jual
 * sepotong di resistance): level yang belum terisi TETAP aktif. `diamNotify: true` (25 Sep malam, kartu 💰 JUAL uji $20): pesan
 * generik di bawah TIDAK dikirim — pemanggil (exitResistance) mengirim kartu yang lebih lengkap sendiri (jangan dobel). true =
 * jual terkirim & dibukukan.
 */
export async function jualTj(lp0: LivePositionRow, alasan: string, porsi = 1, opsi: { tutupLevel?: boolean; diamNotify?: boolean } = {}): Promise<boolean> {
  const tutupLevel = opsi.tutupLevel ?? true;
  const diamNotify = opsi.diamNotify ?? false;
  const pemilik = pemilikBaru();
  if (!ambilKunciToken(lp0.chain, lp0.token_address, pemilik)) { logger.info(`TJ #${lp0.id}: jual ditunda — token sedang dikunci`); return false; }
  try {
    const lp = getLivePosition(lp0.id);
    if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) { kvSet(`live_tj_keluar_${lp0.id}`, ""); return false; }
    if (tutupLevel) tutupTanggaToken(lp.chain, lp.token_address, `keluar: ${alasan}`); // jual pertama (juga "modal dulu") menutup level sisa
    const kG = `live_tj_gagal_jual_${lp.id}`;
    const g = kvGetJson<{ n: number; pada: number } | null>(kG, null);
    if (g && g.n >= MAKS_GAGAL_JUAL && deps.sekarang() - g.pada < 30 * 60_000) return false;
    logger.info(`TJ #${lp.id} $${lp.symbol ?? "?"}: ${alasan}`);
    const ok = await deps.jualLive(lp, porsi, alasan);
    if (ok) {
      kvSet(kG, "");
      const s = getLivePosition(lp.id);
      if (diamNotify) {
        // kartu 💰 JUAL dikirim oleh pemanggil (exitResistance) — tanpa efek lain di sini
      } else if (porsi < 1 && !tutupLevel) {
        const b = await bagTj(lp).catch(() => null);
        deps.notify(`🪜 TJ #${lp.id} $${lp.symbol ?? "?"}: JUAL SEPOTONG ${pct(porsi)} dari sisa (${alasan}).${b ? ` Sisa ≈ ${pct(b.rel)} dari puncak bag` : ""} · bag inti ≥ ${pct(getConfig().tanggaLive.bagIntiMin)} disimpan · level tangga yang belum terisi TETAP aktif · tanpa SL.`);
      } else if (porsi < 1) {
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

/** Zona S/R ringkas per posisi TJ (kv live_tj_sr_<lp>), resolusi tanggaLive.resolusiSr — harga token (USD), bukan MC. `acuan` =
 *  close lilin terakhir yang sudah tutup (zona jual = resistance di atasnya); `supply` = MC ÷ harga GMGN (satu pembacaan). */
export interface CacheSrTj { pada: number; zona: Array<{ lo: number; hi: number; kekuatan: number }>; nLilin: number; acuan: number | null; supply: number | null; galat: string | null }

/** Zona S/R posisi TJ dari lilin GMGN yang SUDAH TUTUP; dihitung ulang paling sering tiap srSegarMs(resolusi) per posisi. Galat
 *  jaringan → zona, acuan & supply lama dipakai sampai jadwal berikutnya (tidak memukul GMGN tiap menit). */
async function zonaPosisiTj(lp: LivePositionRow, now: number): Promise<CacheSrTj> {
  const resolusi = getConfig().tanggaLive.resolusiSr;
  const kunci = `live_tj_sr_${lp.id}`;
  const lama = kvGetJson<CacheSrTj | null>(kunci, null);
  if (lama && now - lama.pada < srSegarMs(resolusi)) return { ...lama, acuan: lama.acuan ?? null, supply: lama.supply ?? null };
  const lebar = resolusiMs(resolusi);
  const dari = now - getConfig().tanggaLive.lookbackLilinSr * lebar;
  let baru: CacheSrTj;
  try {
    const lilin = lilinTutup(await deps.lilin4h(lp.chain, lp.token_address, resolusi, dari, now), now, dari, lebar);
    const zs = lilin.length >= MIN_LILIN_SR ? zonaSr(lilin, lilin.length - 1) : [];
    baru = { pada: now, zona: zs.map((z) => ({ lo: z.lo, hi: z.hi, kekuatan: z.kekuatan })), nLilin: lilin.length, acuan: lilin.length ? lilin[lilin.length - 1]!.c : null, supply: lama?.supply ?? null, galat: null };
  } catch (err) {
    baru = { pada: now, zona: lama?.zona ?? [], nLilin: lama?.nLilin ?? 0, acuan: lama?.acuan ?? null, supply: lama?.supply ?? null, galat: String(err).slice(0, 160) };
    logger.warn(`TJ #${lp.id}: lilin ${labelSr(resolusi)} untuk zona resistance gagal — ${baru.galat}`);
  }
  // supply = MC ÷ harga dari SATU pembacaan GMGN (konversi yang sama dengan level tangga zona support); gagal → supply lama
  try {
    const hm = await deps.hargaMc(lp.chain, lp.token_address);
    if (hm && hm.harga > 0 && hm.mc > 0) baru.supply = hm.mc / hm.harga;
  } catch { /* supply lama */ }
  kvSetJson(kunci, baru);
  return baru;
}

const tumpang = (a: { lo: number; hi: number }, b: { lo: number; hi: number }): boolean => a.lo <= b.hi && a.hi >= b.lo;

const RE_ZONA_JUAL = /TJ_RESISTANCE zona ([0-9.]+(?:e[+-]?[0-9]+)?)–([0-9.]+(?:e[+-]?[0-9]+)?)/;
/**
 * Zona resistance yang SUDAH dijual posisi ini — dari BUKU BESAR live_trades, bukan kv: baris SELL yang tidak GAGAL* dengan alasan
 * "TJ_RESISTANCE zona lo–hi". Eksekutor menulis baris SELL SEBELUM swap dikirim (GMGN: DIKIRIM → MENUNGGU → SUKSES/TIDAK_PASTI;
 * Jupiter: JUP_KIRIM → PERLU_CEK/SUKSES), jadi zona yang jualnya mungkin sudah terkirim tetap terhitung terjual walau jualTj
 * mengembalikan false atau proses restart di tengah menunggu. Jual yang PASTI gagal (GAGAL*) tidak menjual apa pun → zona bebas lagi.
 */
export function zonaTerjualTj(lpId: number): Array<{ lo: number; hi: number }> {
  const rows = getDb().prepare("SELECT reason, status FROM live_trades WHERE live_position_id = ? AND side = 'SELL' ORDER BY id").all(lpId) as Array<{ reason: string | null; status: string }>;
  const out: Array<{ lo: number; hi: number }> = [];
  for (const r of rows) {
    if (/^GAGAL/.test(r.status)) continue;
    const m = (r.reason ?? "").match(RE_ZONA_JUAL);
    const lo = m ? Number(m[1]) : NaN, hi = m ? Number(m[2]) : NaN;
    if (lo > 0 && hi >= lo) out.push({ lo, hi });
  }
  return out;
}

/** Harga SEMUA level tangga yang membeli ke posisi ini (terisi atau belum) = level MC ÷ supply — pita support posisi ini. */
export function hargaLevelTangga(lpId: number, supply: number): number[] {
  const rows = getDb().prepare("SELECT DISTINCT k.id, k.level_mc FROM tangga_live l JOIN tangga_kol k ON k.id = l.tangga_id WHERE l.live_position_id = ?").all(lpId) as Array<{ level_mc: string }>;
  const out: number[] = [];
  for (const r of rows) {
    let lv: unknown = [];
    try { lv = JSON.parse(r.level_mc); } catch { lv = []; }
    if (Array.isArray(lv)) for (const m of lv) if (typeof m === "number" && m > 0 && supply > 0) out.push(m / supply);
  }
  return out;
}

const median = (a: readonly number[]): number => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2; };
/**
 * Biaya jaringan SATU swap (USD) dari DATA live_trades, bukan angka karangan: median gas_usd transaksi SUKSES posisi ini; belum ada
 * → median transaksi SUKSES chain yang sama (semua varian). null = belum ada data biaya → jual resistance ditahan.
 */
export function biayaSwapTj(lp: LivePositionRow): { usd: number; n: number; sumber: "posisi" | "chain" } | null {
  const db = getDb();
  const pos = (db.prepare("SELECT gas_usd g FROM live_trades WHERE live_position_id = ? AND status = 'SUKSES' AND gas_usd >= 0").all(lp.id) as Array<{ g: number }>).map((r) => r.g);
  if (pos.length) return { usd: median(pos), n: pos.length, sumber: "posisi" };
  const ch = (db.prepare("SELECT gas_usd g FROM live_trades WHERE chain = ? AND status = 'SUKSES' AND gas_usd >= 0").all(lp.chain) as Array<{ g: number }>).map((r) => r.g);
  if (ch.length) return { usd: median(ch), n: ch.length, sumber: "chain" };
  return null;
}

/**
 * FUNGSI MURNI: untung BERSIH satu potongan jual (USD) = token dijual × (harga − rata-rata tertimbang) − gas satu swap jual − jatah
 * gas beli potongan itu (token dijual ÷ token dibeli × gas semua beli posisi). Rata-rata = USD keluar ÷ token diterima, jadi biaya
 * swap sisi beli yang terpotong dari jumlah token sudah di dalamnya.
 */
export function untungBersihPotongan(o: { tokJual: number; harga: number; rata: number; gasJual: number; gasBeli: number; dibeli: number }): number {
  const jatahBeli = o.dibeli > 0 ? (o.tokJual / o.dibeli) * o.gasBeli : 0;
  return o.tokJual * (o.harga - o.rata) - o.gasJual - jatahBeli;
}

/**
 * EXIT "resistance" (lihat kepala berkas): zona resistance terendah yang sudah DISENTUH harga (harga ≥ batas bawah) — resistance =
 * di atas close 4H terakhir (resistanceJual), di atas rata-rata × minUntungResistanceX, tidak bertumpang dengan level tangga
 * posisi ini (toleransi = pita zonaSr ±pad), belum pernah dijual (buku besar) — lalu untung bersih potongan > 0 (biaya nyata) →
 * dua tick berturut → jual sepotong tanpa menutup level tangga. Bag inti tercapai → tidak menjual (notifikasi sekali).
 */
async function exitResistance(lp: LivePositionRow, rata: number, harga: number, now: number): Promise<void> {
  const tl = getConfig().tanggaLive;
  const kN = `live_tj_sr_n_${lp.id}`;
  /** tahan jual tick ini; log sekali per alasan (bukan tiap menit) */
  const tahan = (alasan: string, kunciLog: string): void => {
    konfirmasi(kN, false);
    const kT = `live_tj_sr_tahan_${lp.id}`;
    if (kvGet(kT) !== kunciLog) { kvSet(kT, kunciLog); logger.info(`TJ #${lp.id} $${lp.symbol ?? "?"}: jual resistance ditahan — ${alasan}`); }
  };
  const sr = await zonaPosisiTj(lp, now);
  const terjual = zonaTerjualTj(lp.id);
  // level tangga posisi ini = pita SUPPORT tempat bot membeli (atau masih menunggu beli) → bukan resistance posisi ini. Supply
  // tak terbaca → tidak bisa dicek → rencana (kartu UPDATE) & keputusan jual DITAHAN sepenuhnya (tidak dijual "aman-aman saja").
  if (sr.supply === null) {
    const kasar = resistanceJual(sr.zona, sr.acuan, rata, tl.minUntungResistanceX).filter((r) => harga >= r.lo && !terjual.some((s) => tumpang(r, s)));
    if (kasar.length) tahan("supply GMGN tak terbaca — level tangga tidak bisa dicek (dicoba lagi saat zona dihitung ulang)", "supply");
    else konfirmasi(kN, false);
    return;
  }
  const pad = OPSI_ZONA_SR_BAKU.pad;
  const levelHarga = hargaLevelTangga(lp.id, sr.supply);
  // RENCANA PENUH (untuk kartu 🔁 UPDATE): semua resistance belum terjual & tidak tumpang level tangga, forward-looking (TANPA
  // syarat harga sudah menyentuh — `calon` di bawah adalah subset yang SUDAH disentuh, dipakai untuk keputusan jual).
  const rencana = resistanceJual(sr.zona, sr.acuan, rata, tl.minUntungResistanceX)
    .filter((r) => !terjual.some((s) => tumpang(r, s)))
    .filter((r) => !levelHarga.some((p) => p >= r.lo * (1 - pad) && p <= r.hi * (1 + pad)));
  // KARTU 🔁 UPDATE RENCANA JUAL (25 Sep malam, permintaan pemilik): cache SR dihitung ulang paling sering tiap SR_SEGAR_MS;
  // kartu terkirim HANYA bila susunan zona berubah sejak laporan terakhir (kirimUpdateJualBilaBerubah menangani dedup-nya).
  try {
    const bagUpd = await bagTj(lp).catch(() => null);
    kirimUpdateJualBilaBerubah(lp.id, {
      sym: lp.symbol ?? "?", ca: lp.token_address, mcKini: harga * sr.supply, mcRata: rata * sr.supply,
      sisaPct: bagUpd?.rel ?? null, resistance: zonaKeMc(rencana, 1, sr.supply),
      porsiJual: tl.porsiJualResistance, bagIntiMin: tl.bagIntiMin, tf: tfSr(),
    }, deps.notify);
  } catch (err) { logger.warn({ err: String(err), lp: lp.id }, "TJ: kartu update rencana jual gagal"); }
  const calon = rencana.filter((r) => harga >= r.lo);
  if (!calon.length) { konfirmasi(kN, false); return; }
  const z = calon[0]!; // rencana sudah menyaring tumpang level tangga; resistanceJual urut lo naik → terdekat dulu
  const bag = await bagTj(lp);
  const f = bag ? porsiJualSepotong(bag.rel, tl.porsiJualResistance, tl.bagIntiMin) : 0;
  if (!bag || !(f > 0)) {
    konfirmasi(kN, false);
    if (bag && !kvGet(`live_tj_inti_${lp.id}`)) {
      kvSet(`live_tj_inti_${lp.id}`, String(now));
      deps.notify(`🪜 TJ #${lp.id} $${lp.symbol ?? "?"}: harga di resistance ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} tetapi sisa ≈ ${pct(bag.rel)} dari puncak bag = BAG INTI (≥ ${pct(tl.bagIntiMin)}) — tidak dijual otomatis. Keluar manual: tangga-kol.ts keluar ${lp.token_address} --ya`);
    }
    return;
  }
  // BIAYA NYATA: potongan dijual hanya bila untung bersihnya > 0 (gas dari live_trades; tanpa data biaya → tidak menjual)
  const biaya = biayaSwapTj(lp);
  if (!biaya) {
    konfirmasi(kN, false);
    if (!kvGet(`live_tj_tanpa_biaya_${lp.id}`)) {
      kvSet(`live_tj_tanpa_biaya_${lp.id}`, String(now));
      deps.notify(`⚠️ TJ #${lp.id} $${lp.symbol ?? "?"}: harga di resistance ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} tetapi biaya swap belum terukur (gas_usd kosong di live_trades posisi & chain ${lp.chain}) — jual sepotong DITAHAN. Keluar manual: tangga-kol.ts keluar ${lp.token_address} --ya`);
    }
    return;
  }
  const gasBeli = (getDb().prepare("SELECT COALESCE(SUM(gas_usd), 0) g FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES'").get(lp.id) as { g: number }).g;
  const tokJual = f * bag.tok;
  const bersih = untungBersihPotongan({ tokJual, harga, rata, gasJual: biaya.usd, gasBeli, dibeli: bag.dibeli });
  if (!(bersih > 0)) {
    tahan(`zona ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)}: untung bersih potongan $${bersih.toFixed(4)} ≤ 0 (kotor $${(tokJual * (harga - rata)).toFixed(4)}, gas jual $${biaya.usd.toFixed(4)} median ${biaya.n} transaksi ${biaya.sumber}, jatah gas beli)`, `biaya:${z.lo}`);
    return;
  }
  if (!konfirmasi(kN, true)) return;
  kvSet(kN, "");
  const alasanJual = `TJ_RESISTANCE zona ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} (kekuatan ${z.kekuatan}) · harga ${(harga / rata).toFixed(2)}× rata-rata ${rata.toPrecision(4)} · jual ${pct(f)} sisa · untung bersih ≈ $${bersih.toFixed(2)} (gas median ${biaya.n} tx ${biaya.sumber} $${biaya.usd.toFixed(3)})`;
  // "sudah dijual" = baris SELL ber-alasan ini di buku besar (ditulis eksekutor sebelum swap dikirim) — tidak ada catatan kv sesudahnya
  const jualOk = await jualTj(lp, alasanJual, f, { tutupLevel: false, diamNotify: true });
  if (!jualOk) return;
  // KARTU 💰 JUAL (25 Sep malam, permintaan pemilik): MENGGANTI pesan "JUAL SEPOTONG" lama (satu kartu per potongan, bukan dua).
  try {
    const lpSesudah = getLivePosition(lp.id) ?? lp;
    const bagSesudah = await bagTj(lpSesudah).catch(() => null);
    const terjualSesudah = zonaTerjualTj(lp.id);
    const resistanceBerikut = zonaKeMc(rencana.filter((r) => r.lo !== z.lo && !terjualSesudah.some((s) => tumpang(r, s))), 1, sr.supply);
    const barisTerakhir = getDb().prepare("SELECT usd FROM live_trades WHERE live_position_id = ? AND side = 'SELL' ORDER BY id DESC LIMIT 1").get(lp.id) as { usd: number | null } | undefined;
    deps.notify(teksJualTj({
      sym: lp.symbol ?? "?", ca: lp.token_address, mcJual: harga * sr.supply, zona: zonaKeMc([z], 1, sr.supply)[0]!, porsiDijual: f,
      usdDiterima: barisTerakhir?.usd ?? null, sisaPct: bagSesudah?.rel ?? null, totalMasuk: lpSesudah.usd_in, totalKeluar: lpSesudah.usd_out,
      resistanceBerikut, bagIntiMin: tl.bagIntiMin, tf: tfSr(),
    }));
    tandaiSidikTj(lp.id, resistanceBerikut);
  } catch (err) { logger.warn({ err: String(err), lp: lp.id }, "TJ: kartu jual gagal"); }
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
        deps.notify(`⏳ TJ #${lp.id} $${lp.symbol ?? "?"}: ${tl.horizonHari} hari sejak beli pertama${xL ? ` · ${xL.toFixed(2)}× rata-rata` : ""} — NILAI ULANG (tidak dijual otomatis; tetap ${teksExit(tl)}). Keluar manual: tangga-kol.ts keluar ${lp.token_address} --ya`);
        logger.info(`TJ #${lp.id}: horizon ${tl.horizonHari} hari — nilai ulang`);
      }
      // 3) EXIT otomatis (dua tick berturut) — mode tanggaLive.exitMode
      const rata = await rataTertimbangTj(lp);
      if (!rata) {
        if (!kvGet(`live_tj_tanpa_rata_${lp.id}`)) { kvSet(`live_tj_tanpa_rata_${lp.id}`, "1"); deps.notify(`⚠️ TJ #${lp.id} $${lp.symbol ?? "?"}: harga rata-rata isi tidak diketahui — exit otomatis (${tl.exitMode}) tidak jalan; keluar manual lewat CLI.`); }
        continue;
      }
      const harga = await deps.hargaKini(lp.chain, lp.token_address);
      if (!harga || !(harga > 0)) continue;
      const x = harga / rata;
      kvSetJson(`live_tj_x_${lp.id}`, { x, rata, pada: now });
      if (tl.exitMode === "resistance") {
        await exitResistance(lp, rata, harga, now);
      } else if (tl.exitMode === "modalDulu") {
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
    const nZona = tl.exitMode === "resistance" ? zonaTerjualTj(lp.id).length : 0;
    detail.push(`  #${lp.id} $${lp.symbol ?? "?"} ${lp.chain}: masuk $${lp.usd_in.toFixed(2)} level ${lv.g ?? "?"} · ${xr ? `${x.toFixed(2)}×` : "x ?"}${tl.exitMode === "resistance" ? ` · jual di ${nZona} zona resistance` : ` (target ${tl.exitMode === "modalDulu" ? tl.modalDuluX : tl.tpX}×)`}`);
  }
  const u = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
  return [`🪜 Live tangga TJ ($${tl.modalTjUsd}/token, ${teksExit(tl)}, tanpa SL): saklar ${tl.aktif ? "🟢" : "🔴 mati"} · beli level ${hit("BELI")} · terbuka ${buka.length} · tutup ${tutup.n} PnL ${u(tutup.pnl)} · belum ≈ ${u(belum)} · lewat ${hit("LEWAT")} · gagal ${hit("GAGAL")}${hit("PERLU_CEK") ? ` · ⚠ PERLU_CEK ${hit("PERLU_CEK")}` : ""}${hit("SIMULASI") ? ` · simulasi ${hit("SIMULASI")}` : ""}`, ...detail];
}
