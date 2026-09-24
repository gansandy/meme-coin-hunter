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
    if (r.status === "unknown") { unknown++; continue; }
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
function keadaanRekeningGrup(g: GrupUji): KeadaanRekening | null {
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

type GrupUji = ReturnType<typeof getConfig>["ujiKertas"]["grup"][number];
/** Catat SATU CA untuk grup uji (kemunculan pertama saja): harga masuk GMGN sekarang + filter early. true = baris baru. */
export async function catatCaUji(g: GrupUji, ca: string, chainDiketahui: Chain | null, pengirim: string, pada: number, nowMs = Date.now()): Promise<boolean> {
  const db = getDb();
  if (db.prepare("SELECT 1 FROM uji_kertas WHERE grup = ? AND ca = ?").get(g.nama, ca) || sedangDiproses.has(`${g.nama}|${ca}`)) return false;
  sedangDiproses.add(`${g.nama}|${ca}`);
  try {
    const chain = chainDiketahui ?? await tebakChain(ca);
    if (!chain) return false;
    const [sec, info, traders, holders] = await Promise.all([
      fetchSecurityOpen(chain, ca).catch(() => null), fetchTokenInfo(chain, ca, 0).catch(() => null),
      fetchTopTradersMentah(chain, ca, 100).catch(() => null), fetchTopHoldersMentah(chain, ca, 50).catch(() => null),
    ]);
    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    const harga = info?.price ?? null;
    const mc = info?.mcap ?? (harga && num(raw.circulating_supply) ? harga * num(raw.circulating_supply)! : null);
    const s = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain, nowMs }, { ...getConfig().conviction.saringan, newPairJam: getConfig().bukuCall.wallet.newPairJam });
    const holder = holders ? nilaiHolderNewPair(holders as HolderMentah[], chain, getConfig().bukuCall.wallet) : null;
    const saldo = (holders ?? []).filter((h) => (num(h.addr_type) ?? 0) === 0 && !String(h.exchange ?? "").trim()).slice(0, 10)
      .map((h) => num(h.native_balance)).filter((x): x is number => x !== null).map((x) => x / (chain === "solana" ? 1e9 : 1e18)).sort((a, b) => a - b);
    const bd = benderaPonyin({ freshRate: num((raw.stat as Record<string, unknown> | undefined)?.fresh_wallet_rate), medianSaldoTop: saldo.length ? saldo[Math.floor(saldo.length / 2)]! : null, holder, mcSekarang: null, mcSinyal: null, chain }, getConfig().early.bendera);
    const nBd = [bd.fresh, bd.saldoKecil, bd.holderCuriga].filter(Boolean).length;
    const lolos = s.lolos && nBd < 2;
    // status rekening: tanpa harga = unknown (bukan profit 0); slot penuh / batas rugi = tidak_terisi (tetap tercatat)
    const rek = keadaanRekeningGrup(g);
    const status = !(harga && harga > 0) ? "unknown" : rek && !rek.bolehBuka ? "tidak_terisi" : "aktif";
    const alasanStatus = status === "unknown" ? "harga GMGN tidak tersedia" : status === "tidak_terisi" ? rek!.alasan : null;
    const r = db.prepare(`INSERT OR IGNORE INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, mc_masuk, lolos_filter, alasan_filter, tp_modal_x, moonbag_x, dinilai_sampai, status, alasan_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(g.nama, chain, ca, pengirim.slice(0, 60), pada, harga, mc, lolos ? 1 : 0, [...s.alasan, ...bd.teks].join("; ").slice(0, 300) || null, g.tpModalX, g.moonbagX, nowMs, status, alasanStatus);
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
      for (const ca of cas.slice(0, 3)) {
        if (await catatCaUji(g, ca, null, pengirimMentah, r.pada, nowMs)) baru++;
      }
    }
  }
  return baru;
}

/** Evaluasi bertahap posisi uji (tiap 5 mnt, dibatasi jumlah): baca lilin 15 mnt sejak titik terakhir. */
export async function ujiKertasNilaiTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().ujiKertas;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM uji_kertas WHERE selesai = 0 AND harga_masuk > 0 AND COALESCE(status, 'aktif') NOT IN ('tidak_terisi', 'unknown') AND (dinilai_sampai IS NULL OR dinilai_sampai < ?) ORDER BY dinilai_sampai LIMIT ?`)
    .all(nowMs - 15 * 60_000, cfg.maksNilaiPerTick) as Array<Record<string, number & string>>;
  let n = 0;
  for (const r of rows) {
    // grup ber-tangga (M3, 25 Sep): horizon PER GRUP (mis. 21 hari) ganti TUJUH_HARI baku; grup tanpa tangga tidak berubah.
    const gTangga = cfg.grup.find((g) => g.nama === String(r.grup))?.tangga ?? null;
    const horizonMs = gTangga ? gTangga.horizonHari * 24 * H : TUJUH_HARI;
    const dari = Math.max(Number(r.pada), Number(r.dinilai_sampai ?? r.pada)), sampai = Math.min(nowMs, Number(r.pada) + horizonMs);
    if (sampai <= dari) continue;
    let lil: Awaited<ReturnType<typeof fetchKlineOpenRentang>> = [];
    // 6 JAM PERTAMA pakai lilin 30 DETIK (terhalus GMGN; high lilin memuat lonjakan sedetik pun) — pemilik 23 Sep:
    // "gunakan detik, menit masih terlalu lama". Lonjakan SEBELUM kita aped tidak ikut (hanya lilin sesudah waktu CA muncul).
    // Sesudah 6 jam: 15 mnt (hemat panggilan).
    try {
      const batas1m = Number(r.pada) + 6 * H;
      if (dari < batas1m) lil = await fetchKlineOpenRentang(String(r.chain) as Chain, String(r.ca), "30s", dari, Math.min(sampai, batas1m), 0);
      if (sampai > batas1m) lil = [...lil, ...(await fetchKlineOpenRentang(String(r.chain) as Chain, String(r.ca), "15m", Math.max(dari, batas1m), sampai, 0)).filter((c) => !lil.length || c.ts > lil[lil.length - 1]!.ts)];
    } catch (err) { logger.warn({ err: String(err) }, "uji kertas: lilin gagal"); continue; }
    const lilinSesudah = lil.filter((c) => c.ts * 1000 >= Number(r.pada));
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
      await new Promise((res) => setTimeout(res, 800));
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
    await new Promise((res) => setTimeout(res, 800));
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

/** /ujikertas → ringkasan per grup: semua CA vs yang lolos filter early. */
export function ringkasUjiKertas(): string {
  const db = getDb();
  const med = (x: number[]) => { if (!x.length) return NaN; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  const modal = getConfig().ujiKertas.modalUsd;
  const baris: string[] = [`📒 UJI KERTAS grup early — ${modal}/posisi, tanpa SL; jual 50 % di TP modal, sisa di moonbag; nilai akhir = hari ke-7 / sekarang (belum termasuk fee)`];
  for (const g of getConfig().ujiKertas.grup) {
    const semuaMentah = db.prepare("SELECT * FROM uji_kertas WHERE grup = ? AND hasil_x IS NOT NULL").all(g.nama) as Array<{ hasil_x: number; d_hasil_x: number | null; d_kena10: number; lolos_filter: number; kena_tp_modal: number; kena_moonbag: number; selesai: number; puncak_x: number | null; tangga_json: string | null }>;
    const semua = semuaMentah;
    const total = (db.prepare("SELECT COUNT(*) n FROM uji_kertas WHERE grup = ?").get(g.nama) as { n: number }).n;
    baris.push(`\n<b>${g.nama}</b> (TP modal ${g.tpModalX}× · moonbag ${g.moonbagX}×) — ${total} CA tercatat, ${semua.length} sudah dinilai`);
    const rek = keadaanRekeningGrup(g);
    if (rek && g.rekening) {
      baris.push(`💼 rekening $${g.rekening.modalAwalUsd} (slot ${g.rekening.maksSlot}, batas rugi $${g.rekening.batasRugiUsd}, nilai BERSIH biaya): ekuitas $${rek.ekuitas.toFixed(2)} · kas $${rek.kas.toFixed(2)} · aktif ${rek.aktif} · tutup ${rek.tutup} (realisasi ${rek.realisasi >= 0 ? "+" : ""}$${rek.realisasi.toFixed(2)}) · tidak terisi ${rek.tidakTerisi} · unknown ${rek.unknown}${rek.bolehBuka ? "" : ` · ⛔ ${rek.alasan}`}`);
    }
    if (g.tangga) { baris.push(barisTangga(g.tangga, semua)); continue; } // grup TANGGA (M3): varian A/D di bawah tidak relevan (exit bertahap sendiri)
    if (rek && g.rekening) continue; // grup ber-rekening lama: varian A/D di bawah tidak relevan (jual semua di TP)
    for (const [label, x] of [
      [`A · semua (langsung aped)`, semua], [`A · lolos filter early`, semua.filter((r) => r.lolos_filter === 1)],
      [`D · semua (50%@2× · 25%@10× · sisa SL 10×)`, semua.filter((r) => r.d_hasil_x !== null).map((r) => ({ ...r, hasil_x: r.d_hasil_x!, kena_moonbag: r.d_kena10 }))],
      [`D · lolos filter early`, semua.filter((r) => r.d_hasil_x !== null && r.lolos_filter === 1).map((r) => ({ ...r, hasil_x: r.d_hasil_x!, kena_moonbag: r.d_kena10 }))],
    ] as const) {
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
