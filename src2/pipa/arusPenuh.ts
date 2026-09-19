// PIPA FASE 2 — ARUS PENUH per pool dari GeckoTerminal (PIPA-RS-1, 19 Sep 2026).
//
// MASALAH (produksi 19 Sep 17:42 WIB): evaluasi T4 pertama → 2 dari 3 token UNKNOWN karena `buySellFlow` wajib tidak terukur
// di Solana — arus kita hanya tape wallet terpantau (parsial). Berkas ini menambah sumber SELURUH trade sebuah pool:
//   GET /api/v2/networks/{network}/pools/{pool}/trades → 300 trade terakhir (≤ 24 jam), gratis.
// • REM: semua panggilan lewat `util/http.getJson` (token-bucket host api.geckoterminal.com ≈ 15 req/mnt untuk SELURUH bot)
//   DITAMBAH rem modul ini (`remGecko`, ≤ `maksPerMenit` = 8/mnt) supaya pipa tidak pernah memakan jatah kolektor lain.
//   Rem penuh = TIDAK memanggil (null + alasan), bukan menunggu — evaluasi berikutnya (5 mnt) mencoba lagi.
// • AKUMULASI: tiap panggilan di-dedup ke `pipa_trade` (kunci unik chain+pool+id_sumber). 300 trade pada token ramai bisa
//   hanya beberapa menit → `pipa_trade_liput` menyimpan rentang yang TERBUKTI diliput: bersambung bila trade tertua
//   panggilan ini ≤ `liput_sampai` lama (atau panggilan < 300 baris = seluruh 24 jam terliput); kalau tidak → PUTUS, rentang
//   dimulai ulang. Bin di dalam rentang & kosong = NOL sah; di luar rentang = UNKNOWN (kontrak arusBin MISSING ≠ NOL).
// • ARUS-2 (20 Sep 2026): PUTUS tidak lagi membuang rentang lama (arsip `pipa_trade_segmen`, celah tetap UNKNOWN); jadwal segar ADAPTIF
//   (`jatuhTempoSegar` = ½ rentang 300 trade) dipakai akumulator `arusAkumulasi.ts` sejak token LOLOS T1; token ramai → `jendelaEfektif`.
// • BUKAN "seluruh pasar": yang terukur = SATU pool + jendela yang benar-benar terliput (koreksi PM 19 Sep). Payload gagal /
//   kosong / bukan-array / mayoritas trade tidak menyentuh CA (pool salah atau sudah migrasi) → DITOLAK: tidak menambah
//   liputan, tidak menjadi zero-flow. Klaim "24 jam terliput" hanya bila < 300 baris, ≥ 1 trade terurai dan TIDAK ada
//   baris terbuang. Endpoint host gratis diverifikasi 19 Sep: tanpa pagination, maks 300 baris, 24 jam terakhir.
// • ARAH dari alamat token (to_token = CA → beli), BUKAN dari `kind` (kind relatif terhadap base pool; token kita bisa quote).
// • Wallet = `tx_from_address` (penanda tangan) — untuk router/bot agregator ini pengirim tx, bukan selalu pemilik ekonomi.
import type Database from "better-sqlite3";
import type { BatasBin, BinArus, SwapBaris } from "../keputusan/arusBin.js";
import { kelompokkanKeBin, batasBinUtc } from "../keputusan/arusBin.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

export const JARINGAN_GECKO: Record<string, string> = { solana: "solana", bsc: "bsc", base: "base", arc: "arc" };
export const RETENSI_TRADE_JAM = 48;
export const MAKS_BARIS_GECKO = 300;

// ─────────── rem modul (jendela geser 60 dtk) ───────────
export class RemPerMenit {
  private cap: number[] = [];
  constructor(readonly maksPerMenit: number) {}
  /** true = boleh memanggil sekarang (dan sudah dicatat). */
  ambil(now: number): boolean {
    this.cap = this.cap.filter((t) => now - t < 60_000);
    if (this.cap.length >= this.maksPerMenit) return false;
    this.cap.push(now); return true;
  }
  terpakai(now: number): number { return this.cap.filter((t) => now - t < 60_000).length; }
}
export const remGecko = new RemPerMenit(8);

// ─────────── parser (MURNI) ───────────
export interface TradeGecko { idSumber: string; tx: string | null; idx: number; ts: number; arah: 1 | 0 | null; usd: number | null; wallet: string | null }
interface GtTrade { id?: string; attributes?: { block_timestamp?: string; tx_hash?: string; tx_from_address?: string; kind?: string; from_token_address?: string; to_token_address?: string; volume_in_usd?: string | number | null } }

const sama = (a: string | undefined, b: string, evm: boolean): boolean => !!a && (evm ? a.toLowerCase() === b.toLowerCase() : a === b);

/** Respons Gecko → trade ternormalisasi. Baris tanpa waktu dibuang; arah tak jelas = null (tidak ditebak). */
export interface PayloadGecko { sah: boolean; alasan: string | null; nMentah: number; nTerbuang: number; nTanpaArah: number; trades: TradeGecko[] }
/** Periksa payload SEBELUM boleh menambah liputan. `sah = false` → jangan disimpan, jangan dianggap nol. */
export function periksaPayloadGecko(resp: unknown, ca: string): PayloadGecko {
  const data = (resp as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return { sah: false, alasan: "payload bukan daftar trade", nMentah: 0, nTerbuang: 0, nTanpaArah: 0, trades: [] };
  const trades = uraiTradeGecko(resp, ca);
  const nTanpaArah = trades.filter((t) => t.arah === null).length;
  const dasar = { nMentah: data.length, nTerbuang: data.length - trades.length, nTanpaArah, trades };
  if (!trades.length) return { ...dasar, sah: false, alasan: data.length ? "semua baris tak terurai" : "payload kosong (pool tak diindeks / tanpa trade) — BUKAN bukti arus nol" };
  if (nTanpaArah / trades.length > 0.2) return { ...dasar, sah: false, alasan: `${nTanpaArah}/${trades.length} trade tidak menyentuh CA — pool salah / sudah migrasi` };
  return { ...dasar, sah: true, alasan: null };
}

export function uraiTradeGecko(resp: unknown, ca: string): TradeGecko[] {
  const data = (resp as { data?: GtTrade[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const evm = ca.startsWith("0x") || ca.startsWith("0X");
  const out: TradeGecko[] = []; const urutTx = new Map<string, number>();
  for (const d of data) {
    const a = d.attributes; if (!a) continue;
    const ts = a.block_timestamp ? Date.parse(a.block_timestamp) : NaN;
    if (!Number.isFinite(ts)) continue;
    const tx = a.tx_hash ?? null;
    const idx = tx ? (urutTx.get(tx) ?? 0) : 0; if (tx) urutTx.set(tx, idx + 1);
    const arah: 1 | 0 | null = sama(a.to_token_address, ca, evm) ? 1 : sama(a.from_token_address, ca, evm) ? 0
      : !a.to_token_address && !a.from_token_address ? (a.kind === "buy" ? 1 : a.kind === "sell" ? 0 : null) : null;
    const v = a.volume_in_usd === null || a.volume_in_usd === undefined ? NaN : Number(a.volume_in_usd);
    out.push({ idSumber: d.id ?? `${tx ?? "?"}:${idx}:${ts}`, tx, idx, ts, arah, usd: Number.isFinite(v) && v >= 0 ? v : null, wallet: a.tx_from_address ?? null });
  }
  return out;
}

// ─────────── simpan + rentang liputan ───────────
export interface HasilSimpan { baru: number; duplikat: number; putus: boolean; liputDari: number; liputSampai: number }

export function simpanTrade(db: Database.Database, chain: string, pool: string, trades: ReadonlyArray<TradeGecko>, now: number, nMentah = trades.length, nTerbuang = 0): HasilSimpan {
  const ins = db.prepare("INSERT OR IGNORE INTO pipa_trade (chain, pool, id_sumber, tx, idx, ts, arah, usd, wallet, diambil) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const adaSegmen = adaTabel(db, "pipa_trade_segmen");
  return db.transaction(() => {
    let baru = 0;
    for (const t of trades) baru += ins.run(chain, pool, t.idSumber, t.tx, t.idx, t.ts, t.arah, t.usd, t.wallet, now).changes;
    const lama = db.prepare("SELECT liput_dari, liput_sampai FROM pipa_trade_liput WHERE chain = ? AND pool = ?").get(chain, pool) as { liput_dari: number; liput_sampai: number } | undefined;
    // < 300 baris = Gecko mengembalikan SEMUA trade 24 jam terakhir → seluruh 24 jam terliput
    // ... HANYA bila ada ≥ 1 trade terurai dan tidak ada baris terbuang; selain itu liputan = sejak trade tertua yang terbaca.
    const tertuaTerbaca = trades.length ? Math.min(...trades.map((t) => t.ts)) : now;
    const tertua = nMentah < MAKS_BARIS_GECKO && trades.length > 0 && nTerbuang === 0 ? now - 24 * 3600e3 : tertuaTerbaca;
    const bersambung = !!lama && tertua <= lama.liput_sampai;
    const liputDari = bersambung ? Math.min(lama!.liput_dari, tertua) : tertua;
    const putus = !!lama && !bersambung;
    // ARUS-2: PUTUS tidak lagi MEMBUANG rentang lama — diarsipkan; celah di antaranya tetap celah (UNKNOWN).
    if (putus && adaSegmen && lama!.liput_sampai > lama!.liput_dari) db.prepare("INSERT INTO pipa_trade_segmen (chain, pool, dari, sampai) VALUES (?, ?, ?, ?)").run(chain, pool, lama!.liput_dari, lama!.liput_sampai);
    db.prepare(`INSERT INTO pipa_trade_liput (chain, pool, liput_dari, liput_sampai, n_terakhir, putus) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(chain, pool) DO UPDATE SET liput_dari = excluded.liput_dari, liput_sampai = excluded.liput_sampai, n_terakhir = excluded.n_terakhir, putus = putus + excluded.putus`)
      .run(chain, pool, liputDari, now, trades.length, putus ? 1 : 0);
    return { baru, duplikat: trades.length - baru, putus, liputDari, liputSampai: now };
  })();
}

export function bacaTrade(db: Database.Database, chain: string, pool: string, dari: number, sampai: number): SwapBaris[] {
  const rows = aman(() => db.prepare("SELECT id, ts, arah, usd, wallet, tx FROM pipa_trade WHERE chain = ? AND pool = ? AND ts >= ? AND ts < ? ORDER BY ts").all(chain, pool, dari, sampai) as Array<{ id: number; ts: number; arah: number | null; usd: number | null; wallet: string | null; tx: string | null }>, []);
  return rows.map((r) => ({ ts: r.ts, arah: r.arah === 1 ? 1 : r.arah === 0 ? 0 : null, usd: r.usd, wallet: r.wallet, tx: r.tx, logIndex: r.id, jenis: "swap" as const }));
}
export interface Rentang { dari: number; sampai: number }
export function liputan(db: Database.Database, chain: string, pool: string): { dari: number; sampai: number; putus: number } | null {
  const r = aman(() => db.prepare("SELECT liput_dari dari, liput_sampai sampai, putus FROM pipa_trade_liput WHERE chain = ? AND pool = ?").get(chain, pool) as { dari: number; sampai: number; putus: number } | undefined, undefined);
  return r ?? null;
}
/** SEMUA rentang terliput: arsip (PUTUS lama, ≤ 48 jam) + rentang kini di urutan TERAKHIR. Celah di antaranya = celah. */
export function liputanSemua(db: Database.Database, chain: string, pool: string): Rentang[] {
  const kini = liputan(db, chain, pool);
  if (!kini) return [];
  const arsip = adaTabel(db, "pipa_trade_segmen") ? aman(() => db.prepare("SELECT dari, sampai FROM pipa_trade_segmen WHERE chain = ? AND pool = ? ORDER BY sampai DESC LIMIT 40").all(chain, pool) as Rentang[], []) : [];
  return [...arsip.reverse(), { dari: kini.dari, sampai: kini.sampai }];
}
export function pangkasTrade(db: Database.Database, now: number): number {
  if (!adaTabel(db, "pipa_trade")) return 0;
  const n = aman(() => db.prepare("DELETE FROM pipa_trade WHERE ts < ?").run(now - RETENSI_TRADE_JAM * 3600e3).changes, 0);
  aman(() => db.prepare("DELETE FROM pipa_trade_liput WHERE liput_sampai < ?").run(now - RETENSI_TRADE_JAM * 3600e3), null);
  if (adaTabel(db, "pipa_trade_segmen")) aman(() => db.prepare("DELETE FROM pipa_trade_segmen WHERE sampai < ?").run(now - RETENSI_TRADE_JAM * 3600e3), null);
  return n;
}

// ─────────── bin + cakupan jendela ───────────
export interface CakupanArus { dari: number; sampai: number; menit: number; binDiminta: number; binTerliput: number; penuh: boolean; putus: number }
export type Liput = Rentang | ReadonlyArray<Rentang> | null;
const daftarRentang = (l: Liput): ReadonlyArray<Rentang> => (!l ? [] : Array.isArray(l) ? (l as ReadonlyArray<Rentang>) : [l as Rentang]);
/** Bin terukur HANYA bila seluruhnya berada di dalam SATU rentang (tidak pernah menjembatani celah). */
const dalamRentang = (l: Liput) => (mulai: number, akhir: number): boolean => daftarRentang(l).some((r) => mulai >= r.dari && akhir <= r.sampai);

/** Bin dari `pipa_trade`: bin di LUAR rentang terliput = UNKNOWN (null), di dalam & kosong = 0. `liput` boleh banyak rentang. */
export function binDariTrade(rows: SwapBaris[], batas: BatasBin[], liput: Liput): BinArus[] {
  const diliput = dalamRentang(liput);
  // baris di bin yang TIDAK terliput penuh dibuang: bin separuh-terliput akan tampak "jual mengering" padahal datanya terpotong
  const dalam = rows.filter((r) => batas.some((b) => r.ts >= b.mulai && r.ts < b.akhir && diliput(b.mulai, b.akhir)));
  return kelompokkanKeBin(dalam, batas, diliput);
}
/** `liput` boleh banyak rentang (arsip + kini); `dari/sampai/menit` selalu melaporkan rentang KINI (terakhir). */
export function cakupanJendela(batas: BatasBin[], liput: Liput | { dari: number; sampai: number; putus?: number }, putus = 0): CakupanArus {
  const diliput = dalamRentang(liput as Liput); const d = daftarRentang(liput as Liput); const kini = d[d.length - 1] ?? null;
  const n = batas.filter((b) => diliput(b.mulai, b.akhir)).length;
  const p = liput && !Array.isArray(liput) && typeof (liput as { putus?: number }).putus === "number" ? (liput as { putus: number }).putus : putus;
  return { dari: kini?.dari ?? 0, sampai: kini?.sampai ?? 0, menit: kini ? Math.round((kini.sampai - kini.dari) / 60_000) : 0, binDiminta: batas.length, binTerliput: n, penuh: batas.length > 0 && n === batas.length, putus: p };
}

// ─────────── ARUS-2: JENDELA EFEKTIF (token ramai) ───────────
// Token ramai: 300 trade Gecko hanya menutup beberapa menit, sedangkan bin baku (5 m × 7, 15 m × 8, sejajar UTC) butuh 35–120
// menit liputan bersambung → cek arus selamanya "kurang cakupan". Jendela efektif = rentang KINI yang BENAR-BENAR terliput dan
// berujung di panggilan terakhir, dipotong ≤ 2 jam, dibagi bin SAMA PANJANG (≥ 60 dtk, ≤ 8 bin) dari TRANSAKSI LENGKAP di dalamnya.
// Dipakai HANYA bila bin baku tidak terliput penuh. Di bawah ambang (≥ 5 menit DAN ≥ 100 trade) → tidak dipakai (WARMING_UP).
export const EFEKTIF = { minMenit: 5, minTrade: 100, minBinMs: 60_000, maksBin: 8, maksMenit: 120, basiMaksMenit: 6, minMenitReakumulasi: 30 } as const;
export interface JendelaEfektif { dari: number; sampai: number; menit: number; nTrade: number; panjangBinMs: number; bin: BinArus[]; label: string }
export interface StatusEfektif { efektif: JendelaEfektif | null; alasan: string | null; siapDalamMenit: number | null }

export function jendelaEfektif(rows: ReadonlyArray<SwapBaris>, kini: Rentang | null, asOf: number, o: { minMenit: number; minTrade: number; minBinMs: number; maksBin: number; maksMenit: number; basiMaksMenit: number } = EFEKTIF): StatusEfektif {
  if (!kini) return { efektif: null, alasan: "belum ada liputan arus", siapDalamMenit: o.minMenit };
  const sampai = Math.min(kini.sampai, asOf);
  if (asOf - sampai > o.basiMaksMenit * 60_000) return { efektif: null, alasan: `panggilan arus terakhir ${Math.round((asOf - sampai) / 60_000)} mnt lalu (> ${o.basiMaksMenit}) — ujung jendela tidak terliput`, siapDalamMenit: null };
  const dari = Math.max(kini.dari, sampai - o.maksMenit * 60_000);
  const W = sampai - dari;
  const isi = rows.filter((r) => r.ts >= dari && r.ts < sampai);
  const kurangMenit = Math.max(0, o.minMenit - W / 60_000);
  // estimasi siap: waktu yang kurang, atau (bila trade yang kurang) waktu sampai `minTrade` pada laju terukur
  const laju = W > 0 ? isi.length / (W / 60_000) : 0;
  const kurangTrade = Math.max(0, o.minTrade - isi.length);
  if (kurangMenit > 0 || kurangTrade > 0) {
    const tunggu = Math.max(kurangMenit, kurangTrade > 0 ? (laju > 0 ? kurangTrade / laju : Infinity) : 0);
    return { efektif: null, alasan: `jendela terliput baru ${(W / 60_000).toFixed(1)} mnt / ${isi.length} trade (minimum ${o.minMenit} mnt & ${o.minTrade} trade)`, siapDalamMenit: Number.isFinite(tunggu) ? Math.max(1, Math.ceil(tunggu)) : null };
  }
  const panjang = Math.max(o.minBinMs, Math.floor(W / o.maksBin / 15_000) * 15_000);
  const n = Math.min(o.maksBin, Math.floor(W / panjang));
  const batas: BatasBin[] = Array.from({ length: n }, (_, i) => ({ mulai: sampai - (n - i) * panjang, akhir: sampai - (n - i - 1) * panjang, tertutup: true }));
  const bin = kelompokkanKeBin(isi.filter((r) => r.ts >= batas[0]!.mulai), batas, () => true);   // seluruh bin DI DALAM rentang terliput → kosong = nol sah
  const menit = Math.round((n * panjang) / 6000) / 10;
  return { efektif: { dari: batas[0]!.mulai, sampai, menit, nTrade: isi.length, panjangBinMs: panjang, bin, label: `jendela efektif ${menit} mnt = ${n} bin × ${Math.round(panjang / 1000)} dtk, ${isi.length} trade lengkap` }, alasan: null, siapDalamMenit: 0 };
}

// ─────────── pengambil (jaringan, ber-rem) ───────────
export type AmbilTrade = (chain: string, pool: string) => Promise<unknown>;
export const ambilTradeGecko: AmbilTrade = async (chain, pool) => {
  const net = JARINGAN_GECKO[chain]; if (!net) return null;
  const { getJson } = await import("../util/http.js");
  return getJson<unknown>(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/trades`, { timeoutMs: 10_000, retries: 0, headers: { accept: "application/json" } });
};

export function poolUtama(db: Database.Database, tokenId: number | null): string | null {
  if (tokenId === null) return null;
  return aman(() => (db.prepare("SELECT pair_address p FROM tokens WHERE id = ?").get(tokenId) as { p: string | null } | undefined)?.p ?? null, null);
}

/**
 * Kapan pool ini perlu ditarik lagi supaya 300 trade berikutnya MENYAMBUNG. Rentang waktu 300 trade terakhir (S) diukur dari
 * data tersimpan: jatuh tempo = panggilan terakhir + ½ S, dijepit [`minDetik`, `segarMenit`]. < 300 trade tersimpan = pool sepi
 * (seluruh 24 jam selalu terbawa) → `segarMenit`.
 */
export function jatuhTempoSegar(db: Database.Database, chain: string, pool: string, o: { segarMenit: number; minDetik: number }): { pada: number; rentang300Ms: number | null } {
  const l = liputan(db, chain, pool);
  if (!l) return { pada: 0, rentang300Ms: null };
  const r = aman(() => db.prepare("SELECT ts FROM pipa_trade WHERE chain = ? AND pool = ? AND ts <= ? ORDER BY ts DESC LIMIT 1 OFFSET ?").get(chain, pool, l.sampai, MAKS_BARIS_GECKO - 1) as { ts: number } | undefined, undefined);
  const S = r ? Math.max(0, l.sampai - r.ts) : null;
  const jeda = S === null ? o.segarMenit * 60_000 : Math.max(o.minDetik * 1000, Math.min(o.segarMenit * 60_000, S / 2));
  return { pada: l.sampai + jeda, rentang300Ms: S };
}

export interface HasilSegar { memanggil: boolean; sah: boolean; putus: boolean; baru: number; catatan: string[] }
/** SATU panggilan Gecko (ber-rem) → periksa → simpan ber-dedup → liputan. Tidak pernah melempar. Dipakai evaluasi T4 DAN akumulator. */
export async function segarkanArus(db: Database.Database, t: { chain: string; ca: string; pool: string }, asOf: number, o: { ambil?: AmbilTrade; rem?: RemPerMenit; bolehPanggil?: () => boolean } = {}): Promise<HasilSegar> {
  const catatan: string[] = []; const h: HasilSegar = { memanggil: false, sah: false, putus: false, baru: 0, catatan };
  const rem = o.rem ?? remGecko;
  if (o.bolehPanggil && !o.bolehPanggil()) { catatan.push("arus Gecko: anggaran panggilan token habis"); return h; }
  if (!rem.ambil(Date.now())) { catatan.push(`arus Gecko: rem ${rem.maksPerMenit} req/mnt penuh — memakai data tersimpan`); return h; }
  h.memanggil = true;
  try {
    const pl = periksaPayloadGecko(await (o.ambil ?? ambilTradeGecko)(t.chain, t.pool), t.ca);
    if (!pl.sah) catatan.push(`arus Gecko DITOLAK: ${pl.alasan} — liputan tidak bertambah, bukan arus nol`);
    const s = pl.sah ? simpanTrade(db, t.chain, t.pool, pl.trades.filter((x) => x.ts <= asOf), asOf, pl.nMentah, pl.nTerbuang) : null;
    if (pl.sah && (pl.nTerbuang || pl.nTanpaArah)) catatan.push(`arus Gecko: ${pl.nTerbuang} baris terbuang, ${pl.nTanpaArah} tanpa arah`);
    if (s?.putus) catatan.push("arus Gecko: rentang PUTUS (300 trade tidak menyambung panggilan sebelumnya) — rentang lama diarsipkan, celah tetap UNKNOWN");
    h.sah = pl.sah; h.putus = !!s?.putus; h.baru = s?.baru ?? 0;
  } catch (err) { catatan.push(`arus Gecko gagal: ${String(err instanceof Error ? err.message : err).slice(0, 100)}`); }
  return h;
}

export interface HasilArusPenuh { bin5: BinArus[]; bin15: BinArus[]; baris: SwapBaris[]; cakupan5: CakupanArus; cakupan15: CakupanArus; sumber: string; memanggil: boolean; catatan: string[]; efektif: StatusEfektif }

/**
 * Segarkan (bila sudah ≥ `segarMenit` sejak panggilan terakhir & rem mengizinkan) lalu bangun bin 5 m × 12 & 15 m × 8.
 * null = chain tak didukung / pool tak diketahui / belum ada satu pun data. Tidak pernah melempar.
 */
export async function arusPenuh(db: Database.Database, t: { chain: string; ca: string; pool: string | null }, asOf: number, o: { ambil?: AmbilTrade; rem?: RemPerMenit; segarMenit?: number; bolehPanggil?: () => boolean; signal?: AbortSignal } = {}): Promise<HasilArusPenuh | null> {
  if (!JARINGAN_GECKO[t.chain] || !t.pool || !adaTabel(db, "pipa_trade")) return null;
  const catatan: string[] = []; let memanggil = false;
  const l0 = liputan(db, t.chain, t.pool);
  const perluSegar = !l0 || asOf - l0.sampai >= (o.segarMenit ?? 4) * 60_000;
  if (perluSegar && !o.signal?.aborted) {
    const s = await segarkanArus(db, { chain: t.chain, ca: t.ca, pool: t.pool }, asOf, o);
    memanggil = s.memanggil; catatan.push(...s.catatan);
  }
  const l = liputan(db, t.chain, t.pool);
  if (!l) return null;
  const semua = liputanSemua(db, t.chain, t.pool);
  const b5 = batasBinUtc(asOf, 300_000, 12).tertutup; const b15 = batasBinUtc(asOf, 900_000, 8).tertutup;
  const baris = bacaTrade(db, t.chain, t.pool, Math.min(b15[0]!.mulai, asOf - EFEKTIF.maksMenit * 60_000), asOf);
  const c5 = cakupanJendela(b5, semua, l.putus); const c15 = cakupanJendela(b15, semua, l.putus);
  const efektif = jendelaEfektif(baris, l, asOf);
  const ketEfektif = efektif.efektif ? efektif.efektif.label : `WARMING_UP: ${efektif.alasan}${efektif.siapDalamMenit ? `, perkiraan siap ≈ ${efektif.siapDalamMenit} mnt` : ""}`;
  catatan.push(`arus Gecko: liputan ${c15.menit} mnt · bin 15 m ${c15.binTerliput}/${c15.binDiminta} · bin 5 m ${c5.binTerliput}/${c5.binDiminta}${c15.penuh ? "" : ` (jendela baku BELUM penuh — ${ketEfektif})`}`);
  return { bin5: binDariTrade(baris, b5, semua), bin15: binDariTrade(baris, b15, semua), baris, cakupan5: c5, cakupan15: c15, sumber: `geckoterminal trades (SATU pool ${t.pool.slice(0, 6)}…, terliput ${c15.menit} mnt${c15.putus ? `, ${c15.putus}× putus` : ""} — bukan seluruh pasar; wallet = pengirim tx, bisa router)`, memanggil, catatan, efektif };
}
