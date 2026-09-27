// UJI KERTAS GRUP EARLY (23 Sep 2026, pemilik). TERPISAH dari sinyal utama GanCrypto — tidak mengirim kartu apa pun,
// tidak membuka posisi di tabel posisi; hanya mencatat CA dari grup uji lalu mensimulasikan aturan exit dari harga GMGN.
//   awsnum  : Telegram @awsnumsignal topik gmgn — semua CA ("langsung aped") DAN yang lolos filter early kita (saringan
//             pertama + 4 bendera Ponyin). TP modal 2× (jual 50 %), moonbag 14× (jual sisa), tanpa SL.
//   wa_noin : grup WhatsApp, hanya CA dari admin noin & hiieell. TP modal 2×, moonbag 6×, tanpa SL.
// Hasil per posisi = nilai per 1 modal: moonbag kena → 0,5×tp + 0,5×moonbag; TP modal saja → 0,5×tp + 0,5×harga akhir;
// tidak kena apa pun → harga akhir. Harga akhir = hari ke-7 (atau sekarang bila belum 7 hari).
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchKlineOpenRentang, fetchSecurityOpen, fetchTokenInfo, fetchTopHoldersMentah, fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { nilaiSaringan } from "./conviction.js";
import { benderaPonyin } from "./early.js";
import { nilaiHolderNewPair, type HolderMentah } from "./bukuCallWallet.js";
import { logger } from "../util/logger.js";
import { bacaPemimpin } from "./pemimpin.js";
import { biayaTetapPerTxUsd, feeTotalPct } from "../dagang/biaya.js";
import { quoteRoundtrip } from "./dipliq.js";
import { bacaPesanAws, cekNarasiAws } from "./narasiAws.js";

const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const H = 3_600_000, TUJUH_HARI = 7 * 24 * H;
const sedangDiproses = new Set<string>(); // cegah dua jalur (langsung + tick cadangan) memanggil GMGN untuk CA yang sama

/** FUNGSI MURNI: jalankan aturan exit pada deret lilin (urut waktu) mulai dari keadaan sebelumnya. */
export function jalankanExit(
  st: { puncakX: number | null; kenaTp: boolean; kenaMoon: boolean },
  lilin: Array<{ high: number; close: number }>, hargaMasuk: number, tpX: number, moonX: number,
): { puncakX: number | null; kenaTp: boolean; kenaMoon: boolean; terakhirX: number | null } {
  let { puncakX, kenaTp, kenaMoon } = st;
  let terakhirX: number | null = null;
  for (const c of lilin) {
    const hx = c.high / hargaMasuk;
    puncakX = Math.max(puncakX ?? 0, hx);
    if (!kenaTp && hx >= tpX) kenaTp = true;
    if (kenaTp && !kenaMoon && hx >= moonX) kenaMoon = true;
    terakhirX = c.close / hargaMasuk;
  }
  return { puncakX, kenaTp, kenaMoon, terakhirX };
}
export function nilaiHasil(kenaTp: boolean, kenaMoon: boolean, terakhirX: number, tpX: number, moonX: number): number {
  if (kenaMoon) return 0.5 * tpX + 0.5 * moonX;
  if (kenaTp) return 0.5 * tpX + 0.5 * terakhirX;
  return terakhirX;
}

/** VARIAN D (pemilik 23 Sep): 50 % @2×, 25 % @10×, sisa 25 % tanpa batas atas; SL sisa di 10× begitu 10× tercapai.
 *  FUNGSI MURNI, bertahap (keadaan lama + lilin baru). SL hanya dinilai pada lilin SESUDAH lilin yang menyentuh 10×. */
export function jalankanVarianD(
  st: { kenaTp: boolean; kena10: boolean; stop: boolean },
  lilin: Array<{ high: number; low: number; close: number }>, hargaMasuk: number,
): { kenaTp: boolean; kena10: boolean; stop: boolean; terakhirX: number | null } {
  let { kenaTp, kena10, stop } = st;
  let terakhirX: number | null = null;
  for (const c of lilin) {
    const hx = c.high / hargaMasuk, lx = c.low / hargaMasuk;
    if (kena10 && !stop && lx <= 10) stop = true;          // SL di 10× (lilin sesudah 10× tersentuh)
    if (!kenaTp && hx >= 2) kenaTp = true;
    if (kenaTp && !kena10 && hx >= 10) kena10 = true;
    terakhirX = c.close / hargaMasuk;
  }
  return { kenaTp, kena10, stop, terakhirX };
}
export function nilaiVarianD(kenaTp: boolean, kena10: boolean, stop: boolean, terakhirX: number): number {
  if (!kenaTp) return terakhirX;
  if (!kena10) return 0.5 * 2 + 0.5 * terakhirX;
  return 0.5 * 2 + 0.25 * 10 + 0.25 * (stop ? 10 : Math.max(terakhirX, 10));
}

export interface TahapTangga { x: number; porsi: number }
export interface CfgTangga { tahap: TahapTangga[]; trailingPctSesudahTerakhir: number }
export interface StateTangga { tahapIdx: number; porsiTerjual: number; grossX: number; puncakX: number; keluarSemua: boolean }

/** MODE EXIT TANGGA "M3" (25 Sep, docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md): jual porsi[i] tiap kali harga
 *  menyentuh tahap[i].x (boleh melompati beberapa tahap sekaligus dalam satu lilin bila harga gap naik tajam),
 *  TANPA trailing sama sekali sebelum tahap TERAKHIR tercapai. Sesudah tahap terakhir tercapai, sisa (bila ada)
 *  keluar begitu harga turun ke puncakX × (1 − trailingPctSesudahTerakhir/100) — nilai jual dipatok di AMBANG
 *  trailing itu sendiri (bukan low candle, sama seperti konvensi SL varian D di atas — menghindari harga gap
 *  ekstrem sedetik dianggap harga isi nyata). FUNGSI MURNI, bertahap (keadaan lama + lilin baru, tanpa look-ahead:
 *  tiap lilin hanya memakai data sampai dan termasuk lilin itu sendiri). */
export function jalankanTangga(
  st: StateTangga, lilin: Array<{ high: number; low: number; close: number }>, hargaMasuk: number, cfg: CfgTangga,
): StateTangga & { terakhirX: number | null } {
  let { tahapIdx, porsiTerjual, grossX, puncakX, keluarSemua } = st;
  let terakhirX: number | null = null;
  for (const c of lilin) {
    const hx = c.high / hargaMasuk, lx = c.low / hargaMasuk;
    puncakX = Math.max(puncakX, hx);
    while (!keluarSemua && tahapIdx < cfg.tahap.length && hx >= cfg.tahap[tahapIdx]!.x) {
      const t = cfg.tahap[tahapIdx]!;
      grossX += t.porsi * t.x; porsiTerjual += t.porsi; tahapIdx++;
    }
    if (!keluarSemua && tahapIdx >= cfg.tahap.length && porsiTerjual < 1 - 1e-9) {
      const ambang = puncakX * (1 - cfg.trailingPctSesudahTerakhir / 100);
      if (lx <= ambang) {
        const sisa = 1 - porsiTerjual;
        grossX += sisa * ambang; porsiTerjual = 1; keluarSemua = true;
      }
    }
    terakhirX = c.close / hargaMasuk;
  }
  return { tahapIdx, porsiTerjual, grossX, puncakX, keluarSemua, terakhirX };
}
/** Nilai per 1 modal: porsi yang sudah terjual (grossX, sudah terkunci) + porsi sisa × x harga terakhir (dipakai
 *  saat horizon habis atau sekadar tanda berjalan sebelum keluar penuh — sama seperti mark-to-last grup lain). */
export function nilaiTangga(st: { porsiTerjual: number; grossX: number }, xTerakhir: number): number {
  const sisa = Math.max(0, 1 - st.porsiTerjual);
  return st.grossX + sisa * xTerakhir;
}

export interface LevelMasuk { x: number; porsi: number } // level[0] = "awal" (x diabaikan, selalu terisi di harga sinyal); level>0 = "turun" (terisi bila harga <= x × harga sinyal)
export interface CfgMasukTangga { level: LevelMasuk[]; hariIsi: number; batalSetelahJual: boolean }
export interface LotMasuk { porsi: number; harga: number }
export interface StateMasukTangga { terisi: Array<LotMasuk | null>; ladderDibatalkan: boolean; sudahJual: boolean; grossXTerjual: number }

/** FUNGSI MURNI: rata-rata isi HARMONIK BERJALAN — hanya dari level yang SUDAH terisi sejauh ini (pola sama
 *  seperti nilaiTangga di tanggaKol.ts). null bila belum ada level terisi sama sekali. */
export function avgBerjalanMasuk(terisi: Array<LotMasuk | null>): number | null {
  let sp = 0, sph = 0;
  for (const t of terisi) if (t) { sp += t.porsi; sph += t.porsi / t.harga; }
  return sp > 0 && sph > 0 ? sp / sph : null;
}
/** FUNGSI MURNI: total porsi (dari 1 modal penuh) yang sudah terisi (dibeli), terlepas sudah dijual atau belum. */
export function porsiTerisiMasuk(terisi: Array<LotMasuk | null>): number {
  return terisi.reduce((s, t) => s + (t ? t.porsi : 0), 0);
}

/** MASUK BERTAHAP "T1" — averaging TURUN ala Lord Jewawut (25 Sep 2026, docs/riset/skrip/tangga-avg-bt/
 *  HASIL-TANGGA-AVG.md "v2 — kronologis", tiru bt-tangga-avg-v2.cjs simulasiTangga PERSIS). FUNGSI MURNI,
 *  bertahap (state lama + lilin baru, TANPA look-ahead — tiap lilin hanya memakai harga sampai & termasuk
 *  lilin itu). Level[0] ("awal") selalu terisi di harga sinyal begitu state kosong (terisi[] belum sepanjang
 *  cfg.level). Level "turun" terisi begitu LOW lilin <= x × hargaSinyal DAN masih dalam jendela hariIsi hari
 *  sejak waktuSinyalMs — harga isi = LOW lilin itu (harga saat menyentuh level, sama seperti backtest; LOW
 *  dipakai, bukan close/high, supaya konsisten dengan konvensi SL/trailing lain di file ini yang memakai sisi
 *  terburuk lilin). Gap-down BOLEH mengisi beberapa level sekaligus dalam satu lilin. TP dicek dari rata-rata
 *  BERJALAN (harmonik, hanya level yang sudah terisi): begitu high/rataBerjalan >= tpX, jual SEMUA yang sedang
 *  dipegang DIPATOK persis di tpX × rataBerjalan (limit sell, bukan harga overshoot — sama seperti jalankanTangga
 *  M3 & bt-tangga-avg-v2), sehingga x realisasi atas MODAL YANG TERPAKAI otomatis = tpX persis. Porsi yang
 *  belum pernah terisi TETAP TUNAI (1×, bukan ikut terjual — lihat nilaiMasukTangga). Sesudah jual, bila
 *  cfg.batalSetelahJual, level yang belum terisi DIBATALKAN (tidak dibeli lagi, ladder selesai). */
export function jalankanMasukTangga(
  st: StateMasukTangga, lilin: Array<{ ts: number; high: number; low: number; close: number }>,
  hargaSinyal: number, waktuSinyalMs: number, cfg: CfgMasukTangga, tpX: number,
): StateMasukTangga & { terakhirHarga: number | null } {
  let terisi: Array<LotMasuk | null> = st.terisi.length === cfg.level.length ? [...st.terisi] : cfg.level.map(() => null);
  let { ladderDibatalkan, sudahJual, grossXTerjual } = st;
  if (!terisi[0]) terisi[0] = { porsi: cfg.level[0]!.porsi, harga: hargaSinyal }; // level "awal" — selalu terisi segera, sekali saja
  const batasIsiMs = waktuSinyalMs + cfg.hariIsi * 86_400_000;
  let terakhirHarga: number | null = null;
  for (const c of lilin) {
    const tsMs = c.ts * 1000; // TitikLilin.ts dalam DETIK (sama seperti ambilLilinPenilaian)
    if (!ladderDibatalkan && !sudahJual && tsMs <= batasIsiMs) {
      const rasio = c.low / hargaSinyal;
      terisi = terisi.map((t, i) => (t || i === 0 ? t : rasio <= cfg.level[i]!.x ? { porsi: cfg.level[i]!.porsi, harga: c.low } : t));
    }
    if (!sudahJual) {
      const avg = avgBerjalanMasuk(terisi);
      if (avg !== null && c.high / avg >= tpX) {
        sudahJual = true;
        grossXTerjual = tpX; // dipatok persis di target — sama seperti M3/backtest
        if (cfg.batalSetelahJual) ladderDibatalkan = true;
      }
    }
    terakhirHarga = c.close;
  }
  return { terisi, ladderDibatalkan, sudahJual, grossXTerjual, terakhirHarga };
}
/** Nilai per 1 modal PENUH (BUKAN per modal terpakai — konsisten dgn cara ringkasUjiKertas melaporkan "hasil vs
 *  modal penuh"): porsi belum terisi = TUNAI murni (1×); porsi terisi & sudah dijual (TP) = grossXTerjual (tpX,
 *  dipatok); porsi terisi & BELUM dijual = mark-to-last (hargaTerakhir / rataBerjalan). */
export function nilaiMasukTangga(st: { terisi: Array<LotMasuk | null>; sudahJual: boolean; grossXTerjual: number }, hargaTerakhir: number): number {
  const terisiP = porsiTerisiMasuk(st.terisi);
  const tunai = 1 - terisiP;
  if (terisiP <= 1e-12) return 1; // belum ada level terisi sama sekali (mis. baru dicatat, belum ada lilin)
  if (st.sudahJual) return terisiP * st.grossXTerjual + tunai;
  const avg = avgBerjalanMasuk(st.terisi)!;
  return terisiP * (hargaTerakhir / avg) + tunai;
}

/** NILAI BERSIH per 1 modal (24 Sep, Astra: biaya eksplisit pada UKURAN posisi, bukan % rata):
 *  fee persen per leg (bot + pool) dua kali + biaya tetap per tx (prioritas/tip/base) dua kali. */
export function nilaiBersih(x: number, modalUsd: number, feePctLeg: number, tetapPerTxUsd: number): number {
  const p = feePctLeg / 100;
  return (x * (1 - p) * (1 - p) * modalUsd - 2 * tetapPerTxUsd) / modalUsd;
}

export interface KeadaanRekening { kas: number; ekuitas: number; aktif: number; tutup: number; tidakTerisi: number; unknown: number; realisasi: number; bolehBuka: boolean; alasan: string | null }
type BarisRek = { status: string | null; hasil_x: number | null; chain: string | null; n_tx?: number };
/** FUNGSI MURNI: saldo satu rekening grup (kas = modal awal − modal terpakai + nilai bersih posisi yang sudah tutup). */
export function hitungRekening(rows: BarisRek[], rek: { modalAwalUsd: number; maksSlot: number; batasRugiUsd: number }, modalUsd: number, bersih: (x: number, chain: string | null, nTx?: number) => number): KeadaanRekening {
  let kas = rek.modalAwalUsd, ekuitas = 0, aktif = 0, tutup = 0, tidakTerisi = 0, unknown = 0, realisasi = 0;
  for (const r of rows) {
    if (r.status === "tidak_terisi") { tidakTerisi++; continue; }
    // menunggu_harga (baris A, belum ada harga GMGN/snapshot sama sekali) belum punya harga masuk nyata —
    // digabung ke hitungan "unknown" (bukan posisi terbuka, tidak memakan kas/slot) sampai terisi atau lewat 30 mnt.
    if (r.status === "unknown" || r.status === "menunggu_harga") { unknown++; continue; }
    kas -= modalUsd;
    const nilai = r.hasil_x === null ? modalUsd : modalUsd * bersih(r.hasil_x, r.chain, r.n_tx); // belum dinilai = tanda di modal; n_tx = jumlah transaksi nyata (jual bertahap)
    if (r.status === "tutup") { tutup++; kas += nilai; realisasi += nilai - modalUsd; } else { aktif++; ekuitas += nilai; }
  }
  ekuitas += kas;
  const alasan = aktif >= rek.maksSlot ? `slot penuh (${aktif}/${rek.maksSlot})`
    : ekuitas <= rek.modalAwalUsd - rek.batasRugiUsd ? `batas rugi rekening (ekuitas $${ekuitas.toFixed(2)})`
    : kas < modalUsd ? `kas kurang ($${kas.toFixed(2)})` : null;
  return { kas, ekuitas, aktif, tutup, tidakTerisi, unknown, realisasi, bolehBuka: alasan === null, alasan };
}
export function keadaanRekeningGrup(g: GrupUji): KeadaanRekening | null {
  if (!g.rekening) return null;
  const modal = getConfig().ujiKertas.modalUsd;
  const rows = getDb().prepare("SELECT status, hasil_x, chain FROM uji_kertas WHERE grup = ?").all(g.nama) as BarisRek[];
  return hitungRekening(rows, g.rekening, modal, (x, ch) => nilaiBersih(x, modal, feeTotalPct({ chain: ch }), biayaTetapPerTxUsd(ch)));
}

async function tebakChain(ca: string): Promise<Chain | null> {
  if (!ca.startsWith("0x")) return "solana";
  try {
    const d = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${ca}`).then((r) => r.json()) as { pairs?: Array<{ chainId: string; liquidity?: { usd?: number } }> };
    const peta: Record<string, Chain> = { robinhood: "robinhood", bsc: "bsc", base: "base" };
    const p = (d.pairs ?? []).filter((x) => peta[x.chainId]).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    return p ? peta[p.chainId]! : null;
  } catch { return null; }
}

export interface HargaSnapshotUji { harga: number; ts: number; arah: "sebelum" | "sesudah" }
/** FALLBACK HARGA (25 Sep 2026, baris A — GMGN OpenAPI bisa mem-ban/401, contoh 24 Sep 20:00-22:15 WIB): harga
 *  token_snapshots TERDEKAT ke waktu kartu `targetMs` — SELALU dijangkarkan ke `targetMs`, BUKAN saat fungsi
 *  ini dipanggil, jadi aman dipanggil ulang (retry) tanpa look-ahead/lookback yang menguntungkan. Urutan:
 *  snapshot ≤ 10 mnt SEBELUM targetMs (paling dekat); tak ada → snapshot PERTAMA ≤ 5 mnt SESUDAH targetMs.
 *  Tak ada keduanya (token tak pernah dipotret dekat waktu itu) → null. */
export function cariHargaSnapshotUji(chain: Chain, ca: string, targetMs: number): HargaSnapshotUji | null {
  const db = getDb();
  const tok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { id: number } | undefined;
  if (!tok) return null;
  const sebelum = db.prepare(`SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts <= ? AND ts >= ? AND price_usd > 0
    ORDER BY ts DESC LIMIT 1`).get(tok.id, targetMs, targetMs - 10 * 60_000) as { ts: number; h: number } | undefined;
  if (sebelum) return { harga: sebelum.h, ts: sebelum.ts, arah: "sebelum" };
  const sesudah = db.prepare(`SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0
    ORDER BY ts ASC LIMIT 1`).get(tok.id, targetMs, targetMs + 5 * 60_000) as { ts: number; h: number } | undefined;
  return sesudah ? { harga: sesudah.h, ts: sesudah.ts, arah: "sesudah" } : null;
}

/** Baris "menunggu_harga" (baris A): dipanggil tiap tick nilai (ujiKertasNilaiTick) SEBELUM evaluasi lilin —
 *  coba isi harga_masuk dari snapshot DI WAKTU KARTU (cariHargaSnapshotUji, tanpa look-ahead). Lewat 30 mnt
 *  sejak kartu tanpa harga sama sekali (GMGN maupun snapshot) → "unknown" (permanen, alasan sama seperti lama
 *  supaya skrip perbaiki-uji-unknown.ts tetap bisa menemukannya bila suatu saat snapshot baru muncul). */
export function ujiKertasIsiHargaMenunggu(nowMs = Date.now()): number {
  const db = getDb();
  const rows = db.prepare(`SELECT id, grup, chain, ca, pada FROM uji_kertas WHERE status = 'menunggu_harga' ORDER BY pada LIMIT 50`)
    .all() as Array<{ id: number; grup: string; chain: string; ca: string; pada: number }>;
  let n = 0;
  for (const r of rows) {
    const snap = cariHargaSnapshotUji(r.chain as Chain, r.ca, r.pada);
    if (snap) {
      const g = getConfig().ujiKertas.grup.find((x) => x.nama === r.grup);
      const rek = g ? keadaanRekeningGrup(g) : null;
      const status = rek && !rek.bolehBuka ? "tidak_terisi" : "aktif";
      const alasan = status === "tidak_terisi" ? `${rek!.alasan} · harga_snapshot` : "harga_snapshot";
      db.prepare("UPDATE uji_kertas SET harga_masuk = ?, status = ?, alasan_status = ?, dinilai_sampai = ? WHERE id = ?")
        .run(snap.harga, status, alasan, nowMs, r.id);
      n++;
    } else if (nowMs - r.pada > 30 * 60_000) {
      db.prepare("UPDATE uji_kertas SET status = 'unknown', alasan_status = 'harga GMGN tidak tersedia' WHERE id = ?").run(r.id);
      n++;
    }
  }
  return n;
}

type GrupUji = ReturnType<typeof getConfig>["ujiKertas"]["grup"][number];
/** Catat SATU CA untuk grup uji (kemunculan pertama saja): harga masuk GMGN sekarang + filter early. true = baris baru. */
export async function catatCaUji(g: GrupUji, ca: string, chainDiketahui: Chain | null, pengirim: string, pada: number, nowMs = Date.now()): Promise<boolean> {
  const db = getDb();
  if (db.prepare("SELECT 1 FROM uji_kertas WHERE grup = ? AND ca = ?").get(g.nama, ca) || sedangDiproses.has(`${g.nama}|${ca}`)) return false;
  sedangDiproses.add(`${g.nama}|${ca}`);
  try {
    const chain = chainDiketahui ?? await tebakChain(ca);
    if (!chain) return false;
    // TANPA SARINGAN (25 Sep 2026, pemilik: "filter kita tidak usah dipakai di call awsnum, tidak berguna" —
    // data: lolos filter 16,7 % runner vs tidak lolos 16,2 %, tak beda). Hemat beban GMGN (4 panggilan/CA →
    // 1) pada grup yang ditandai: hanya fetchTokenInfo untuk harga & MC, lewati security/traders/holders dan
    // nilaiSaringan/benderaPonyin sama sekali. lolos_filter dicatat NULL (bukan 0/1 — bukan "gagal saringan").
    const tanpaSaringan = g.tanpaSaringan === true;
    let sec: Awaited<ReturnType<typeof fetchSecurityOpen>> = null;
    let info: Awaited<ReturnType<typeof fetchTokenInfo>> = null;
    let traders: Awaited<ReturnType<typeof fetchTopTradersMentah>> | null = null;
    let holders: Awaited<ReturnType<typeof fetchTopHoldersMentah>> | null = null;
    if (tanpaSaringan) {
      info = await fetchTokenInfo(chain, ca, 0).catch(() => null);
    } else {
      [sec, info, traders, holders] = await Promise.all([
        fetchSecurityOpen(chain, ca).catch(() => null), fetchTokenInfo(chain, ca, 0).catch(() => null),
        fetchTopTradersMentah(chain, ca, 100).catch(() => null), fetchTopHoldersMentah(chain, ca, 50).catch(() => null),
      ]);
    }
    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    const hargaGmgn = info?.price ?? null;
    // FALLBACK HARGA (baris A, 25 Sep 2026): GMGN gagal/dibanned → coba token_snapshots terdekat DI WAKTU KARTU
    // (cariHargaSnapshotUji) sebelum menyerah — supaya kartu tidak langsung "unknown" (hilang permanen dari uji).
    let harga = hargaGmgn && hargaGmgn > 0 ? hargaGmgn : null;
    let sumberHarga: "gmgn" | "snapshot" | null = harga ? "gmgn" : null;
    if (!harga) {
      const snap = cariHargaSnapshotUji(chain, ca, pada);
      if (snap) { harga = snap.harga; sumberHarga = "snapshot"; }
    }
    const mc = info?.mcap ?? (harga && num(raw.circulating_supply) ? harga * num(raw.circulating_supply)! : null);
    let lolosFilter: 1 | 0 | null;
    let alasanFilter: string | null;
    if (tanpaSaringan) {
      lolosFilter = null;
      alasanFilter = "tanpa saringan";
    } else {
      const s = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain, nowMs }, { ...getConfig().conviction.saringan, newPairJam: getConfig().bukuCall.wallet.newPairJam });
      const holder = holders ? nilaiHolderNewPair(holders as HolderMentah[], chain, getConfig().bukuCall.wallet) : null;
      const saldo = (holders ?? []).filter((h) => (num(h.addr_type) ?? 0) === 0 && !String(h.exchange ?? "").trim()).slice(0, 10)
        .map((h) => num(h.native_balance)).filter((x): x is number => x !== null).map((x) => x / (chain === "solana" ? 1e9 : 1e18)).sort((a, b) => a - b);
      const bd = benderaPonyin({ freshRate: num((raw.stat as Record<string, unknown> | undefined)?.fresh_wallet_rate), medianSaldoTop: saldo.length ? saldo[Math.floor(saldo.length / 2)]! : null, holder, mcSekarang: null, mcSinyal: null, chain }, getConfig().early.bendera);
      const nBd = [bd.fresh, bd.saldoKecil, bd.holderCuriga].filter(Boolean).length;
      lolosFilter = (s.lolos && nBd < 2) ? 1 : 0;
      alasanFilter = [...s.alasan, ...bd.teks].join("; ").slice(0, 300) || null;
    }
    // status rekening: tanpa harga sama sekali (GMGN & snapshot) = menunggu_harga (dicoba ulang, lihat
    // ujiKertasIsiHargaMenunggu) sampai 30 mnt sejak kartu, baru unknown; slot penuh / batas rugi = tidak_terisi.
    const rek = harga ? keadaanRekeningGrup(g) : null;
    const status = !harga ? (nowMs - pada > 30 * 60_000 ? "unknown" : "menunggu_harga") : rek && !rek.bolehBuka ? "tidak_terisi" : "aktif";
    const alasanStatus = status === "unknown" ? "harga GMGN tidak tersedia" : status === "menunggu_harga" ? "menunggu harga (GMGN & snapshot belum ada)"
      : status === "tidak_terisi" ? (sumberHarga === "snapshot" ? `${rek!.alasan} · harga_snapshot` : rek!.alasan)
      : sumberHarga === "snapshot" ? "harga_snapshot" : null;
    const r = db.prepare(`INSERT OR IGNORE INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, mc_masuk, lolos_filter, alasan_filter, tp_modal_x, moonbag_x, dinilai_sampai, status, alasan_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(g.nama, chain, ca, pengirim.slice(0, 60), pada, harga, mc, lolosFilter, alasanFilter, g.tpModalX, g.moonbagX, nowMs, status, alasanStatus);
    // Grup ber-rekening Solana: quote Jupiter nyata $modal (beli → jual segera) sebagai bukti eksekusi (kolom tambahan).
    if (r.changes > 0 && g.rekening && chain === "solana") {
      try {
        const q = await quoteRoundtrip(ca, getConfig().ujiKertas.modalUsd);
        const des = num(raw.decimals);
        const qHarga = q.outBeli && des !== null && Number(q.outBeli) > 0 ? getConfig().ujiKertas.modalUsd / (Number(q.outBeli) / 10 ** des) : null;
        db.prepare("UPDATE uji_kertas SET q_harga_masuk = ?, q_roundtrip_pct = ?, q_ms = ?, q_gagal = ? WHERE grup = ? AND ca = ?").run(qHarga, q.roundtripPct, q.msBeli, q.gagal, g.nama, ca);
      } catch (err) { logger.debug({ err: String(err) }, "uji kertas: quote Jupiter gagal"); }
    }
    return r.changes > 0;
  } finally { sedangDiproses.delete(`${g.nama}|${ca}`); }
}

/** SUMBER "IKUT PEMIMPIN" (24 Sep): beli PERTAMA wallet pemimpin (kv pemimpin_daftar) di tape degentape → posisi kertas.
 *  Hanya token kecil/muda (MC ≤ pemimpin.mcMaksUsd) — posisi raksasa di token jutaan (kasus cupsey/baton) tidak diikuti. */
async function sumberPemimpin(nowMs: number): Promise<number> {
  const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.chat.toLowerCase() === "degentape:pemimpin");
  if (!g) return 0;
  const db = getDb();
  const kursor = Number(kvGet("uji_kertas_kursor_dt") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("uji_kertas_kursor_dt", String((db.prepare("SELECT MAX(id) m FROM dt_tape").get() as { m: number | null }).m ?? 0)); return 0; }
  const rows = db.prepare("SELECT id, ts, chain, token, wallet_chain w, handle h, mcap m FROM dt_tape WHERE id > ? AND kind = 'swap' AND side = 'buy' ORDER BY id LIMIT 2000").all(kursor) as Array<{ id: number; ts: number; chain: string; token: string; w: string; h: string | null; m: number | null }>;
  if (!rows.length) return 0;
  kvSet("uji_kertas_kursor_dt", String(rows[rows.length - 1]!.id));
  const pem = new Set(bacaPemimpin().map((p) => p.w));
  const lebihAwal = db.prepare("SELECT 1 FROM dt_tape WHERE wallet_chain = ? AND token = ? AND side = 'buy' AND ts < ? LIMIT 1");
  const mcMaks = getConfig().pemimpin.mcMaksUsd;
  let baru = 0;
  for (const r of rows) {
    if (!pem.has(r.w) || nowMs - r.ts > 10 * 60_000) continue;
    if (r.m && r.m > mcMaks) continue;
    if (lebihAwal.get(r.w, r.token, r.ts)) continue; // hanya beli PERTAMA pemimpin di token ini
    if (await catatCaUji(g, r.token, r.chain as Chain, r.h ?? r.w.slice(0, 8), r.ts, nowMs)) baru++;
  }
  return baru;
}

/** Catat CA baru dari grup uji (tiap 10 dtk). */
export async function ujiKertasTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().ujiKertas;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const kursor = Number(kvGet("uji_kertas_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("uji_kertas_kursor", String((db.prepare("SELECT MAX(id) m FROM dm_pantau").get() as { m: number | null }).m ?? 0)); return 0; }
  const rows = db.prepare("SELECT id, pada, dari, topik_id, ca_json, teks FROM dm_pantau WHERE id > ? ORDER BY id LIMIT 500").all(kursor) as Array<{ id: number; pada: number; dari: string | null; topik_id: number | null; ca_json: string | null; teks: string | null }>;
  let baru = await sumberPemimpin(nowMs).catch((err) => { logger.warn({ err: String(err) }, "uji kertas: sumber pemimpin gagal"); return 0; });
  if (!rows.length) return baru;
  kvSet("uji_kertas_kursor", String(rows[rows.length - 1]!.id));
  for (const r of rows) baru += await catatBarisUji(r, nowMs);
  if (baru) logger.info({ baru }, "uji kertas: CA baru (tick cadangan)");
  return baru;
}

/** Satu pesan grup uji → catat CA pertama + harga masuk. Dipanggil LANGSUNG saat pesan tiba (sesiPengguna) supaya harga
 *  "aped" diambil ±1 dtk sesudah pesan; tick 10 dtk hanya cadangan (UNIQUE mencegah ganda). */
export async function catatBarisUji(r: { pada: number; dari: string | null; topik_id: number | null; ca_json: string | null; teks?: string | null }, nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().ujiKertas;
  if (!cfg.aktif) return 0;
  const db = getDb();
  let baru = 0;
  {
    const [chat, pengirimMentah] = [String(r.dari ?? "").split("/")[0]!.toLowerCase(), String(r.dari ?? "").split("/").slice(1).join("/")];
    for (const g of cfg.grup) {
      if (!g.aktif || chat !== g.chat.toLowerCase()) continue;
      if (g.topikId !== null && r.topik_id !== g.topikId) continue;
      if (g.polaTeks && !new RegExp(g.polaTeks, "u").test(r.teks ?? "")) continue; // mis. AWSnum: hanya sinyal awal "🎯"
      if (g.pengirim.length && !g.pengirim.some((p) => pengirimMentah.toLowerCase().includes(p.toLowerCase()))) continue;
      let cas: string[] = []; try { cas = JSON.parse(r.ca_json ?? "[]"); } catch { cas = []; }
      // NARASI JALAN (25 Sep): grup ber-`narasi` hanya mencatat call yang tokennya bagian narasi yang sudah jalan
      // SEBELUM pesan (belajar/narasiAws.ts). Nama & MC dari teks pesan → tanpa panggilan GMGN untuk yang ditolak.
      let alasanNarasi: string | null = null;
      if (g.narasi) {
        const p = bacaPesanAws(r.teks);
        if (!p?.ca || (g.narasi.mcMinUsd !== null && (p.mcUsd === null || p.mcUsd < g.narasi.mcMinUsd))) continue;
        if (db.prepare("SELECT 1 FROM uji_kertas WHERE grup = ? AND ca = ?").get(g.nama, p.ca)) continue;
        const h = cekNarasiAws({ ...p, ca: p.ca }, r.pada, g.narasi);
        if (!h.narasi) continue;
        cas = [p.ca];
        alasanNarasi = `narasi: ${h.alasan}`.slice(0, 300);
      }
      for (const ca of cas.slice(0, 3)) {
        if (await catatCaUji(g, ca, null, pengirimMentah, r.pada, nowMs)) {
          baru++;
          if (alasanNarasi) db.prepare("UPDATE uji_kertas SET alasan_filter = ? WHERE grup = ? AND ca = ?").run(alasanNarasi, g.nama, ca);
        }
      }
    }
  }
  return baru;
}

type TitikLilin = { ts: number; high: number; low: number; close: number };
interface HasilLilinPenilaian { lilin: TitikLilin[]; sumber: "snapshot" | "gmgn" }

/** SUMBER LILIN untuk penilaian (baris C, 25 Sep 2026): token_snapshots (DB lokal, per menit bila token
 *  dipantau job lain — refresh-panas dsb.) sebagai sumber UTAMA — tanpa panggilan jaringan, jadi tidak ikut
 *  antre/dibatasi kuota GMGN dan tidak melambat. GMGN candle (lama) HANYA cadangan saat token_snapshots kosong
 *  di rentang [dariMs, sampaiMs] itu (mis. token tidak pernah dipantau job lain). Setiap snapshot dipakai sebagai
 *  "lilin" satu titik (high=low=close=harga) — cukup untuk puncak_x/hasil_x mark-to-snapshot, walau resolusinya
 *  tidak sehalus lilin 30 dtk GMGN untuk lonjakan sedetik. Aturan exit (jalankanExit/jalankanTangga/jalankanVarianD)
 *  TIDAK berubah — hanya sumber datanya. */
async function ambilLilinPenilaian(chain: Chain, ca: string, dariMs: number, sampaiMs: number, padaMs: number): Promise<HasilLilinPenilaian> {
  const db = getDb();
  const tok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { id: number } | undefined;
  if (tok) {
    const snaps = db.prepare(`SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0 ORDER BY ts`)
      .all(tok.id, dariMs, sampaiMs) as Array<{ ts: number; h: number }>;
    if (snaps.length) return { lilin: snaps.map((s) => ({ ts: Math.round(s.ts / 1000), high: s.h, low: s.h, close: s.h })), sumber: "snapshot" };
  }
  // CADANGAN GMGN (perilaku lama): 6 JAM PERTAMA lilin 30 DETIK (terhalus GMGN; high lilin memuat lonjakan sedetik
  // pun) — pemilik 23 Sep: "gunakan detik, menit masih terlalu lama". Sesudah 6 jam: 15 mnt (hemat panggilan).
  let lil: Awaited<ReturnType<typeof fetchKlineOpenRentang>> = [];
  const batas1m = padaMs + 6 * H;
  if (dariMs < batas1m) lil = await fetchKlineOpenRentang(chain, ca, "30s", dariMs, Math.min(sampaiMs, batas1m), 0);
  if (sampaiMs > batas1m) lil = [...lil, ...(await fetchKlineOpenRentang(chain, ca, "15m", Math.max(dariMs, batas1m), sampaiMs, 0)).filter((c) => !lil.length || c.ts > lil[lil.length - 1]!.ts)];
  return { lilin: lil, sumber: "gmgn" };
}

/** Evaluasi bertahap posisi uji (tiap 5 mnt, dibatasi jumlah): baca lilin 15 mnt sejak titik terakhir. */
export async function ujiKertasNilaiTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().ujiKertas;
  if (!cfg.aktif) return 0;
  // baris A: isi ulang harga baris "menunggu_harga" dari snapshot DI WAKTU KARTU, atau "unknown" lewat 30 mnt —
  // DB saja (tanpa jaringan), jadi murah dipanggil tiap tick sebelum evaluasi lilin di bawah.
  ujiKertasIsiHargaMenunggu(nowMs);
  const db = getDb();
  // PRIORITAS & BERBAGI LILIN (25 Sep, penilaian basi 4–8 jam: 10 baris/tick vs ±1.300 aktif): grup selain "awsnum"
  // (semua call, ribuan baris) didahulukan; baris lain yang CA-nya sama (mis. awsnum + 3 grup narasi) ikut dinilai di
  // tick yang sama dengan lilin yang diambil SEKALI per CA (rentang gabungan, lalu dipotong per baris).
  const syarat = `selesai = 0 AND harga_masuk > 0 AND COALESCE(status, 'aktif') NOT IN ('tidak_terisi', 'unknown') AND (dinilai_sampai IS NULL OR dinilai_sampai < ?)`;
  // 28 Sep 2026: grup NONAKTIF paling belakang — antrean 2.516 baris (awsnum 1.713, pemimpin 249, aws_narasi*…) menghabiskan jatah tick.
  const aktif = cfg.grup.filter((g) => g.aktif).map((g) => g.nama);
  const urutAktif = aktif.length ? `(grup NOT IN (${aktif.map(() => "?").join(",")})), ` : "";
  const dasar = db.prepare(`SELECT * FROM uji_kertas WHERE ${syarat} ORDER BY ${urutAktif}(grup = 'awsnum'), dinilai_sampai LIMIT ?`)
    .all(nowMs - 15 * 60_000, ...aktif, cfg.maksNilaiPerTick) as Array<Record<string, number & string>>;
  const rows = [...dasar];
  const cas = [...new Set(dasar.map((r) => String(r.ca)))];
  if (cas.length) {
    const ada = new Set(dasar.map((r) => Number(r.id)));
    for (const r of db.prepare(`SELECT * FROM uji_kertas WHERE ${syarat} AND ca IN (${cas.map(() => "?").join(",")})`).all(nowMs - 15 * 60_000, ...cas) as Array<Record<string, number & string>>)
      if (!ada.has(Number(r.id))) { rows.push(r); ada.add(Number(r.id)); }
  }
  rows.sort((a, b) => String(a.ca).localeCompare(String(b.ca)));
  const lilinCa = new Map<string, { dari: number; sampai: number; hasil: HasilLilinPenilaian }>();
  const rentang = (r: Record<string, number & string>) => {
    const gT = cfg.grup.find((g) => g.nama === String(r.grup))?.tangga ?? null;
    const hz = gT ? gT.horizonHari * 24 * H : TUJUH_HARI;
    return { dari: Math.max(Number(r.pada), Number(r.dinilai_sampai ?? r.pada)), sampai: Math.min(nowMs, Number(r.pada) + hz) };
  };
  const gabungan = new Map<string, { dari: number; sampai: number; pada: number }>();
  for (const r of rows) {
    const k = `${r.chain}|${r.ca}`, x = rentang(r), g = gabungan.get(k);
    gabungan.set(k, g ? { dari: Math.min(g.dari, x.dari), sampai: Math.max(g.sampai, x.sampai), pada: Math.min(g.pada, Number(r.pada)) } : { ...x, pada: Number(r.pada) });
  }
  let n = 0;
  for (const r of rows) {
    // grup ber-tangga (M3, 25 Sep): horizon PER GRUP (mis. 21 hari) ganti TUJUH_HARI baku; grup tanpa tangga tidak berubah.
    const gTangga = cfg.grup.find((g) => g.nama === String(r.grup))?.tangga ?? null;
    // grup ber-masukTangga (T1, 25 Sep): TIDAK punya horizonHari sendiri (hanya hariIsi, masa isi ladder) —
    // horizon posisi tetap TUJUH_HARI baku, sama seperti grup lama.
    const gMasukTangga = cfg.grup.find((g) => g.nama === String(r.grup))?.masukTangga ?? null;
    const horizonMs = gTangga ? gTangga.horizonHari * 24 * H : TUJUH_HARI;
    const dari = Math.max(Number(r.pada), Number(r.dinilai_sampai ?? r.pada)), sampai = Math.min(nowMs, Number(r.pada) + horizonMs);
    if (sampai <= dari) continue;
    let hasilLilin: HasilLilinPenilaian;
    const kCa = `${r.chain}|${r.ca}`;
    try {
      let c = lilinCa.get(kCa);
      if (!c) { const g = gabungan.get(kCa)!; c = { dari: g.dari, sampai: g.sampai, hasil: await ambilLilinPenilaian(String(r.chain) as Chain, String(r.ca), g.dari, g.sampai, g.pada) }; lilinCa.set(kCa, c); }
      // potong ke rentang baris ini (lilin sebelum dinilai_sampai baris tidak diproses ulang)
      hasilLilin = c.dari === dari && c.sampai === sampai ? c.hasil : { sumber: c.hasil.sumber, lilin: c.hasil.lilin.filter((k) => k.ts * 1000 >= dari && k.ts * 1000 <= sampai) };
    } catch (err) { logger.warn({ err: String(err) }, "uji kertas: lilin gagal"); continue; }
    const lilinSesudah = hasilLilin.lilin.filter((c) => c.ts * 1000 >= Number(r.pada));
    // jeda hanya bila BENAR memanggil GMGN (jaringan) — baris bersumber token_snapshots (DB saja, mayoritas
    // sesudah baris C) hanya menyerahkan giliran event loop (setImmediate), TIDAK menunggu 800 ms (baris D).
    const jeda = () => new Promise<void>((res) => (hasilLilin.sumber === "gmgn" ? setTimeout(res, 500) : setImmediate(res)));
    if (gMasukTangga) {
      let prevM: StateMasukTangga = { terisi: [], ladderDibatalkan: false, sudahJual: false, grossXTerjual: 0 };
      try { if (r.masuk_tangga_json) prevM = JSON.parse(String(r.masuk_tangga_json)) as StateMasukTangga; } catch { /* state korup: mulai ulang dari harga_masuk */ }
      const stM = jalankanMasukTangga(prevM, lilinSesudah, Number(r.harga_masuk), Number(r.pada), gMasukTangga, Number(r.tp_modal_x));
      const terakhirHarga = stM.terakhirHarga ?? (r.harga_terakhir ? Number(r.harga_terakhir) : Number(r.harga_masuk));
      const selesaiM = stM.sudahJual || sampai >= Number(r.pada) + horizonMs ? 1 : 0;
      db.prepare(`UPDATE uji_kertas SET dinilai_sampai = ?, kena_tp_modal = ?, kena_moonbag = ?, harga_terakhir = ?, hasil_x = ?, selesai = ?, masuk_tangga_json = ?, status = CASE WHEN ? = 1 THEN 'tutup' ELSE COALESCE(status, 'aktif') END WHERE id = ?`)
        .run(sampai, stM.sudahJual ? 1 : 0, stM.sudahJual ? 1 : 0, terakhirHarga, nilaiMasukTangga(stM, terakhirHarga), selesaiM,
          JSON.stringify({ terisi: stM.terisi, ladderDibatalkan: stM.ladderDibatalkan, sudahJual: stM.sudahJual, grossXTerjual: stM.grossXTerjual }), selesaiM, r.id);
      n++;
      await jeda();
      continue;
    }
    if (gTangga) {
      const puncakAwal = r.puncak_x != null ? Number(r.puncak_x) : 1;
      let prevT: StateTangga = { tahapIdx: 0, porsiTerjual: 0, grossX: 0, puncakX: puncakAwal, keluarSemua: false };
      try { if (r.tangga_json) prevT = { ...prevT, ...(JSON.parse(String(r.tangga_json)) as Partial<StateTangga>), puncakX: puncakAwal }; } catch { /* state korup: mulai ulang dari puncak_x tersimpan */ }
      const stT = jalankanTangga(prevT, lilinSesudah, Number(r.harga_masuk), gTangga);
      const terakhirX = stT.terakhirX ?? (r.harga_terakhir ? Number(r.harga_terakhir) / Number(r.harga_masuk) : 1);
      const selesaiT = stT.keluarSemua || sampai >= Number(r.pada) + horizonMs ? 1 : 0;
      db.prepare(`UPDATE uji_kertas SET dinilai_sampai = ?, puncak_x = ?, kena_tp_modal = ?, kena_moonbag = ?, harga_terakhir = ?, hasil_x = ?, selesai = ?, tangga_json = ?, status = CASE WHEN ? = 1 THEN 'tutup' ELSE COALESCE(status, 'aktif') END WHERE id = ?`)
        .run(sampai, stT.puncakX, stT.tahapIdx >= 1 ? 1 : 0, stT.keluarSemua ? 1 : 0, terakhirX * Number(r.harga_masuk), nilaiTangga(stT, terakhirX), selesaiT,
          JSON.stringify({ tahapIdx: stT.tahapIdx, porsiTerjual: stT.porsiTerjual, grossX: stT.grossX, keluarSemua: stT.keluarSemua }), selesaiT, r.id);
      n++;
      await jeda();
      continue;
    }
    const st = jalankanExit({ puncakX: r.puncak_x ?? null, kenaTp: !!r.kena_tp_modal, kenaMoon: !!r.kena_moonbag }, lilinSesudah, Number(r.harga_masuk), Number(r.tp_modal_x), Number(r.moonbag_x));
    const terakhirX = st.terakhirX ?? (r.harga_terakhir ? Number(r.harga_terakhir) / Number(r.harga_masuk) : 1);
    const dd = jalankanVarianD({ kenaTp: !!r.kena_tp_modal, kena10: !!r.d_kena10, stop: !!r.d_stop }, lilinSesudah, Number(r.harga_masuk));
    // selesai bila KEDUA varian sudah keluar penuh (A: moonbag kena; D: sisa keluar di SL 10×) atau 7 hari lewat
    // jual-semua (tp = moonbag, grup conv_*) → keluar penuh begitu TP kena; varian D tidak relevan untuk grup itu
    const jualSemua = Number(r.tp_modal_x) === Number(r.moonbag_x);
    const selesai = (st.kenaMoon && (dd.stop || jualSemua)) || sampai >= Number(r.pada) + horizonMs ? 1 : 0;
    db.prepare(`UPDATE uji_kertas SET dinilai_sampai = ?, puncak_x = ?, kena_tp_modal = ?, kena_moonbag = ?, harga_terakhir = ?, hasil_x = ?, selesai = ?, d_kena10 = ?, d_stop = ?, d_hasil_x = ?, status = CASE WHEN ? = 1 THEN 'tutup' ELSE COALESCE(status, 'aktif') END WHERE id = ?`)
      .run(sampai, st.puncakX, st.kenaTp ? 1 : 0, st.kenaMoon ? 1 : 0, terakhirX * Number(r.harga_masuk), nilaiHasil(st.kenaTp, st.kenaMoon, terakhirX, Number(r.tp_modal_x), Number(r.moonbag_x)), selesai,
        dd.kena10 ? 1 : 0, dd.stop ? 1 : 0, nilaiVarianD(dd.kenaTp, dd.kena10, dd.stop, dd.terakhirX ?? terakhirX), selesai, r.id);
    n++;
    await jeda();
  }
  return n;
}

/** Baris ringkasan grup TANGGA (M3, 25 Sep): porsi terjual (tahap harga sudah tercapai), puncak, x realisasi. */
function barisTangga(cfgT: CfgTangga, semua: Array<{ hasil_x: number; selesai: number; puncak_x: number | null; tangga_json: string | null }>): string {
  if (!semua.length) return `🪜 tangga (${cfgT.tahap.map((t) => `${t.x}×@${Math.round(t.porsi * 100)}%`).join(" · ")} · trailing ${cfgT.trailingPctSesudahTerakhir}% pasca tahap terakhir): belum ada data`;
  const med = (x: number[]) => { if (!x.length) return NaN; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  const rata = (a: number[]) => a.reduce((p, c) => p + c, 0) / a.length;
  const porsi = semua.map((r) => { try { return r.tangga_json ? Number((JSON.parse(r.tangga_json) as { porsiTerjual?: number }).porsiTerjual ?? 0) : 0; } catch { return 0; } });
  const puncak = semua.map((r) => r.puncak_x ?? 1);
  const xReal = semua.map((r) => r.hasil_x);
  return `🪜 tangga (${cfgT.tahap.map((t) => `${t.x}×@${Math.round(t.porsi * 100)}%`).join(" · ")} · trailing ${cfgT.trailingPctSesudahTerakhir}% pasca tahap terakhir): n=${semua.length} (selesai ${semua.filter((r) => r.selesai).length})` +
    ` · porsi terjual rata-rata ${(rata(porsi) * 100).toFixed(0)}% · puncak median ${med(puncak).toFixed(1)}× (rata-rata ${rata(puncak).toFixed(1)}×)` +
    ` · x realisasi rata-rata ${rata(xReal).toFixed(2)}× (median ${med(xReal).toFixed(2)}×)`;
}

/** Baris ringkasan grup MASUK TANGGA (T1, 25 Sep): % modal terpakai (porsi level yang sudah terisi) & hasil_x
 *  SUDAH relatif terhadap modal PENUH (1 - porsi terisi tetap tunai di 1×, lihat nilaiMasukTangga) — baris ini
 *  menampilkan KEDUANYA: % modal terpakai rata-rata, dan hasil rata-rata/median terhadap modal penuh. */
function barisMasukTangga(cfgM: CfgMasukTangga, semua: Array<{ hasil_x: number; selesai: number; masuk_tangga_json: string | null }>): string {
  const levelTeks = cfgM.level.map((l, i) => (i === 0 ? `${Math.round(l.porsi * 100)}%@sinyal` : `+${Math.round(l.porsi * 100)}%@${l.x}×`)).join(" · ");
  if (!semua.length) return `🪜 masuk tangga (${levelTeks} · isi ${cfgM.hariIsi} hari): belum ada data`;
  const med = (x: number[]) => { if (!x.length) return NaN; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  const rata = (a: number[]) => a.reduce((p, c) => p + c, 0) / a.length;
  const porsi = semua.map((r) => {
    try { return r.masuk_tangga_json ? porsiTerisiMasuk((JSON.parse(r.masuk_tangga_json) as { terisi: Array<LotMasuk | null> }).terisi) : 0; } catch { return 0; }
  });
  const h = semua.map((r) => r.hasil_x);
  return `🪜 masuk tangga (${levelTeks} · isi ${cfgM.hariIsi} hari): n=${semua.length} (selesai ${semua.filter((r) => r.selesai).length})` +
    ` · modal terpakai rata-rata ${(rata(porsi) * 100).toFixed(0)}%` +
    ` · hasil vs modal PENUH: rata-rata ${((rata(h) - 1) * 100).toFixed(0)}% (median ${((med(h) - 1) * 100).toFixed(0)}%)`;
}

/** /ujikertas → ringkasan per grup: semua CA vs yang lolos filter early. */
export function ringkasUjiKertas(): string {
  const db = getDb();
  const med = (x: number[]) => { if (!x.length) return NaN; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  const modal = getConfig().ujiKertas.modalUsd;
  const baris: string[] = [`📒 UJI KERTAS grup early — ${modal}/posisi, tanpa SL; jual 50 % di TP modal, sisa di moonbag; nilai akhir = hari ke-7 / sekarang (belum termasuk fee)`];
  for (const g of getConfig().ujiKertas.grup) {
    const semuaMentah = db.prepare("SELECT * FROM uji_kertas WHERE grup = ? AND hasil_x IS NOT NULL").all(g.nama) as Array<{ hasil_x: number; d_hasil_x: number | null; d_kena10: number; lolos_filter: number; kena_tp_modal: number; kena_moonbag: number; selesai: number; puncak_x: number | null; tangga_json: string | null; masuk_tangga_json: string | null }>;
    const semua = semuaMentah;
    const total = (db.prepare("SELECT COUNT(*) n FROM uji_kertas WHERE grup = ?").get(g.nama) as { n: number }).n;
    baris.push(`\n<b>${g.nama}</b> (TP modal ${g.tpModalX}× · moonbag ${g.moonbagX}×) — ${total} CA tercatat, ${semua.length} sudah dinilai`);
    const rek = keadaanRekeningGrup(g);
    if (rek && g.rekening) {
      baris.push(`💼 rekening $${g.rekening.modalAwalUsd} (slot ${g.rekening.maksSlot}, batas rugi $${g.rekening.batasRugiUsd}, nilai BERSIH biaya): ekuitas $${rek.ekuitas.toFixed(2)} · kas $${rek.kas.toFixed(2)} · aktif ${rek.aktif} · tutup ${rek.tutup} (realisasi ${rek.realisasi >= 0 ? "+" : ""}$${rek.realisasi.toFixed(2)}) · tidak terisi ${rek.tidakTerisi} · unknown ${rek.unknown}${rek.bolehBuka ? "" : ` · ⛔ ${rek.alasan}`}`);
    }
    if (g.masukTangga) { baris.push(barisMasukTangga(g.masukTangga, semua)); continue; } // grup MASUK TANGGA (T1): varian A/D di bawah tidak relevan (averaging + E3 sendiri)
    if (g.tangga) { baris.push(barisTangga(g.tangga, semua)); continue; } // grup TANGGA (M3): varian A/D di bawah tidak relevan (exit bertahap sendiri)
    if (rek && g.rekening) continue; // grup ber-rekening lama: varian A/D di bawah tidak relevan (jual semua di TP)
    // TANPA SARINGAN (25 Sep 2026): lolos_filter selalu NULL untuk grup ini — sembunyikan irisan "lolos filter" (tak berarti apa-apa).
    const daftarLabel = g.tanpaSaringan
      ? ([[`A · semua (langsung aped)`, semua], [`D · semua (50%@2× · 25%@10× · sisa SL 10×)`, semua.filter((r) => r.d_hasil_x !== null).map((r) => ({ ...r, hasil_x: r.d_hasil_x!, kena_moonbag: r.d_kena10 }))]] as const)
      : ([
      [`A · semua (langsung aped)`, semua], [`A · lolos filter early`, semua.filter((r) => r.lolos_filter === 1)],
      [`D · semua (50%@2× · 25%@10× · sisa SL 10×)`, semua.filter((r) => r.d_hasil_x !== null).map((r) => ({ ...r, hasil_x: r.d_hasil_x!, kena_moonbag: r.d_kena10 }))],
      [`D · lolos filter early`, semua.filter((r) => r.d_hasil_x !== null && r.lolos_filter === 1).map((r) => ({ ...r, hasil_x: r.d_hasil_x!, kena_moonbag: r.d_kena10 }))],
    ] as const);
    for (const [label, x] of daftarLabel) {
      if (!x.length) { baris.push(`• ${label}: belum ada data`); continue; }
      const h = x.map((r) => r.hasil_x), urut = [...h].sort((a, b) => b - a);
      const rata = (a: number[]) => a.reduce((p, c) => p + c, 0) / a.length;
      const pnl = h.reduce((p, c) => p + (c - 1) * modal, 0);
      baris.push(`• ${label}: n=${x.length} (selesai ${x.filter((r) => r.selesai).length}) · modal ${(x.length * modal).toFixed(0)} → ${(x.length * modal + pnl).toFixed(2)} (PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)})` +
        ` · rata-rata ${((rata(h) - 1) * 100).toFixed(0)}% · median ${((med(h) - 1) * 100).toFixed(0)}%` +
        ` · profit ${Math.round((x.filter((r) => r.hasil_x > 1).length / x.length) * 100)}% · kena TP modal ${Math.round((x.filter((r) => r.kena_tp_modal).length / x.length) * 100)}% · ${label.startsWith("D") ? "tembus 10×" : "moonbag"} ${x.filter((r) => r.kena_moonbag).length}` +
        (urut.length > 5 ? ` · tanpa 3 terbaik ${((rata(urut.slice(3)) - 1) * 100).toFixed(0)}%` : ""));
    }
  }
  return baris.join("\n");
}
