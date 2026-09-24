// ============================================================================
// ARUS DOMPET TAHAP 2 — STREAM PER TRANSAKSI untuk posisi PANAS (25 Sep 2026).
//
// Pemilik: "kalau lonjakan kencang di market kecil ya per detik — realtime seperti manusia melihat market; lihat siapa
// jual/beli, % tas". Tahap 1 (belajar/arusDompet.ts) membaca beda snapshot top holder GMGN tiap 40 dtk–3 mnt; modul ini
// mendengar CHAIN langsung untuk ≤ 3 posisi PANAS Solana sekaligus.
//
// ALUR:
//   1) SATU WebSocket Helius (URL sama dengan jalur cepat: cepat.wss.solana → fomoWallet.wss.solana → turunan RPC),
//      `logsSubscribe {mentions:[mint]}` per posisi PANAS (maks arusDompet.maksLangganan = 3). Turun dari PANAS
//      ≥ lepasSesudahDetik atau posisi tutup → logsUnsubscribe. Soket putus → backoff 2 → 60 dtk.
//   2) Event didekode dari baris log "Program data: <base64>" TANPA getTransaction (hemat kredit). Hanya baris yang
//      dipancarkan program pemiliknya (tumpukan invoke dilacak), diskriminator anchor sha256("event:<Nama>")[0..8]:
//        • pump.fun bonding curve TradeEvent: mint, sol_amount, token_amount, is_buy, user, timestamp, vSOL, vToken, …
//          (hanya bagian awal; sisa field versi baru diabaikan). sol_amount = 0 & vSOL = 0 → kurva berkuotasi non-SOL
//          (SellV2/quote mint lain) → sol = null.
//        • PumpSwap AMM BuyEvent/SellEvent: timestamp, base_amount, …, quote_amount (+64), …, user_quote_amount (+112),
//          pool (+120), user (+152). Event TIDAK memuat mint → pool di-resolve SEKALI per pool (getMultipleAccounts
//          [pool, mint]: base_mint @43, quote_mint @75, desimal mint @44) lalu di-cache. Pool bisa terbalik
//          (base = WSOL, quote = token): SellEvent di pool seperti itu = BELI token.
//      Layout DIVERIFIKASI terhadap transaksi nyata (src2/alat/fixture/stream-solana-swap.json, uji-stream.ts):
//      jumlah token = Δ saldo token wallet persis; SOL dalam toleransi biaya.
//      Raydium/Meteora/Orca: dilewati tahap ini, dihitung "tidak terdekode". Bila tidak terdekode mendominasi (≥ 5/mnt
//      dan > trade terdekode) → cakupan rendah: tanda stream dilepas, snapshot mengambil alih lagi.
//   3) Tas per wallet berjalan (TasBerjalan): mulai dari snapshot holder arus terakhir, tiap trade mengubah saldo;
//      kejadian MASUK/TAMBAH/KURANGI(% tas)/KELUAR dihitung terhadap tas ACUAN (tas saat kejadian terakhir) supaya jual
//      pecah-pecah 10 × 4 % tetap terbaca KURANGI 40 %; ambang derau sama dengan snapshot (≥ 5 %, ≥ $20).
//      Kelas wallet = kelasWallet() arus (profil wallet_profil_snapshot di-cache per wallet + tag GMGN dari snapshot).
//   4) State dinilai ≤ 1×/dtk per token dengan nilaiArus (jendela 60 mnt yang sama, di memori); kartu lewat
//      putuskanKartu (hanya saat state BERUBAH / kejadian besar, maks 10/jam global — tidak spam).
//   5) Rem: ≤ maksTradePerDetik trade diproses/dtk, antrean ≤ maksAntrean (buang tertua), pemrosesan ringan di
//      penghitung waktu 250 ms (tanpa await di handler soket), tulis DB BATCH tiap tulisDetik (arus_kejadian +
//      arus_state, satu transaksi). Selama stream hidup token ditandai (tandaiStreamArus) → beda snapshot tidak
//      menghasilkan kejadian ganda; soket putus/cakupan rendah → tanda dilepas SEGERA (fallback otomatis ke snapshot).
//
// ROBINHOOD (didokumentasikan, belum disambung): collectors/rhtrenches.ts = tape WS fill real-time BERIKUT wallet, tetapi
// hanya untuk ±147 wallet trader terpantau (bukan semua pembeli token); collectors/rhSwap.ts = polling log swap pool
// (semua wallet, jeda ±2 dtk). Tahap berikutnya: rh_swap per pool posisi → TasBerjalan yang sama (sisi/jumlah/wallet
// sudah ada di baris rh_swap), tanpa soket baru.
//
// Pantauan saja: tidak membuka/menutup posisi, tidak menyentuh eksekusi/kunci wallet. Default MATI (arusDompet.stream).
// ============================================================================
import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import {
  AMBANG_ARUS, ARUS_AKTIF, ambangWhale, daftarPosisiTerbuka, hargaSnapshot, kelasWallet, konteksStream, muatProfil, nilaiArus,
  pasarDariKonteks, pasarDariSnapshot, putuskanKartu, simpanBatchStream, tandaiStreamArus, tingkatPantau,
  type BarisStream, type HasilNilaiArus, type JenisKejadian, type KejadianArus, type KejadianBerwaktu, type KonteksArus,
  type ProfilWallet, type SnapshotArus, type StateArus,
} from "../belajar/arusDompet.js";

export const PROGRAM_PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const PROGRAM_PUMPSWAP = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
const DESIMAL_PUMP = 6;   // semua token kurva pump.fun ber-desimal 6
const LAMPORT = 1e9;
// DEX lain yang BELUM didekode (dihitung "tidak terdekode" bila tx menyentuh token kita lewat program ini)
const DEX_LAIN = new Set([
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", // Raydium AMM v4
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", // Raydium CPMM
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", // Raydium CLMM
  "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj",  // Raydium LaunchLab
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",  // Meteora DLMM
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB", // Meteora DAMM v1
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",  // Meteora DAMM v2
  "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN",  // Meteora DBC
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",  // Orca Whirlpool
]);

const diskriminator = (nama: string): string => createHash("sha256").update(`event:${nama}`).digest().subarray(0, 8).toString("hex");
export const DISK = { TradeEvent: diskriminator("TradeEvent"), BuyEvent: diskriminator("BuyEvent"), SellEvent: diskriminator("SellEvent") };
const RE_PROGRAM = /^Program (\w+) (invoke \[\d+\]|success|failed)/;

// ───────────────────────────────── 1. decoder log (murni)

const ALFABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** base58 (alamat Solana) dari 32 byte — tanpa dependensi. */
export function base58(buf: Uint8Array): string {
  const digit: number[] = [];
  for (const b of buf) {
    let carry = b;
    for (let j = 0; j < digit.length; j++) { carry += digit[j]! << 8; digit[j] = carry % 58; carry = (carry / 58) | 0; }
    while (carry > 0) { digit.push(carry % 58); carry = (carry / 58) | 0; }
  }
  let s = "";
  for (const b of buf) { if (b === 0) s += "1"; else break; }
  for (let i = digit.length - 1; i >= 0; i--) s += ALFABET[digit[i]!];
  return s;
}

export interface TradePosisi {
  ts: number;                  // ms (timestamp event = waktu blok)
  signature: string;
  wallet: string;
  sisi: "beli" | "jual";
  sol: number | null;          // SOL kotor sisi pool (sebelum biaya, sama dengan sol_amount pump); null = kuotasi bukan SOL
  token: number;               // jumlah token UI (= Δ saldo token wallet)
  hargaSolPerToken: number | null;
  program: "pump" | "pumpswap";
  pool?: string;
}
export interface InfoPool { base: string; quote: string; desimalToken: number }
export interface HasilDekode { trades: TradePosisi[]; tidakTerdekode: number; poolTakDikenal: string[] }

const u64 = (b: Buffer, o: number): number => Number(b.readBigUInt64LE(o));

/**
 * Dekode trade untuk `mint` dari logMessages satu transaksi (notifikasi logsSubscribe). `infoPool(pool)`: undefined = belum
 * di-resolve (pool dikembalikan di poolTakDikenal, trade-nya tidak dihitung), null = pool bukan untuk mint ini.
 */
export function dekodeLog(signature: string, logs: string[], mint: string, infoPool: (pool: string) => InfoPool | null | undefined): HasilDekode {
  const out: HasilDekode = { trades: [], tidakTerdekode: 0, poolTakDikenal: [] };
  const tumpuk: string[] = [];
  let sentuhDexLain = false, sentuhDikenal = false, terpotong = false;
  for (const l of logs) {
    if (l.startsWith("Program data: ")) {
      const prog = tumpuk[tumpuk.length - 1];
      if (prog !== PROGRAM_PUMP && prog !== PROGRAM_PUMPSWAP) continue;
      let b: Buffer;
      try { b = Buffer.from(l.slice(14).split(" ")[0]!, "base64"); } catch { continue; }
      if (b.length < 8) continue;
      const d = b.subarray(0, 8).toString("hex");
      if (prog === PROGRAM_PUMP && d === DISK.TradeEvent && b.length >= 113) {
        if (base58(b.subarray(8, 40)) !== mint) continue; // trade token lain dalam tx yang sama (rute multi-hop)
        const solRaw = u64(b, 40), tokRaw = u64(b, 48), vSol = u64(b, 97);
        const token = tokRaw / 10 ** DESIMAL_PUMP;
        const sol = solRaw === 0 && vSol === 0 ? null : solRaw / LAMPORT;
        if (token <= 0) continue;
        out.trades.push({
          ts: Number(b.readBigInt64LE(89)) * 1000, signature, wallet: base58(b.subarray(57, 89)), sisi: b[56] === 1 ? "beli" : "jual",
          sol, token, hargaSolPerToken: sol !== null ? sol / token : null, program: "pump",
        });
      } else if (prog === PROGRAM_PUMPSWAP && (d === DISK.BuyEvent || d === DISK.SellEvent) && b.length >= 184) {
        const pool = base58(b.subarray(120, 152));
        const info = infoPool(pool);
        if (info === undefined) { if (!out.poolTakDikenal.includes(pool)) out.poolTakDikenal.push(pool); continue; }
        if (info === null || (info.base !== mint && info.quote !== mint)) continue;
        const beliBase = d === DISK.BuyEvent;              // BuyEvent = user membeli BASE dengan QUOTE
        const baseRaw = u64(b, 16), quoteRaw = u64(b, 64), userQuoteRaw = u64(b, 112);
        let sisi: "beli" | "jual", tokRaw: number, kuotasiRaw: number, kuotasiMint: string;
        if (info.base === mint) { sisi = beliBase ? "beli" : "jual"; tokRaw = baseRaw; kuotasiRaw = quoteRaw; kuotasiMint = info.quote; }
        else { sisi = beliBase ? "jual" : "beli"; tokRaw = userQuoteRaw; kuotasiRaw = baseRaw; kuotasiMint = info.base; } // pool terbalik
        const token = tokRaw / 10 ** info.desimalToken;
        const sol = kuotasiMint === WSOL_MINT ? kuotasiRaw / LAMPORT : null;
        if (token <= 0) continue;
        out.trades.push({
          ts: Number(b.readBigInt64LE(8)) * 1000, signature, wallet: base58(b.subarray(152, 184)), sisi, sol, token,
          hargaSolPerToken: sol !== null ? sol / token : null, program: "pumpswap", pool,
        });
      }
      continue;
    }
    if (l === "Log truncated") { terpotong = true; continue; }
    const m = l.match(RE_PROGRAM);
    if (!m) continue;
    if (m[2]!.startsWith("invoke")) {
      tumpuk.push(m[1]!);
      if (DEX_LAIN.has(m[1]!)) sentuhDexLain = true;
      if (m[1] === PROGRAM_PUMP || m[1] === PROGRAM_PUMPSWAP) sentuhDikenal = true;
    } else tumpuk.pop();
  }
  if (!out.trades.length && !out.poolTakDikenal.length && (sentuhDexLain || (terpotong && sentuhDikenal))) out.tidakTerdekode = 1;
  return out;
}

/** Akun pool PumpSwap (base64) → base/quote mint (layout Pool: disc 8, bump 1, index 2, creator 32, base_mint @43, quote_mint @75). */
export function bacaAkunPool(dataB64: string): { base: string; quote: string } | null {
  const b = Buffer.from(dataB64, "base64");
  if (b.length < 107) return null;
  return { base: base58(b.subarray(43, 75)), quote: base58(b.subarray(75, 107)) };
}
/** Akun mint SPL (base64) → desimal (@44). */
export function bacaDesimalMint(dataB64: string): number | null {
  const b = Buffer.from(dataB64, "base64");
  return b.length >= 45 ? b[44]! : null;
}

// ───────────────────────────────── 2. tas per wallet berjalan (murni)

export interface EntriTas { jumlah: number; acuan: number; pasti: boolean; tags: string[]; terakhirTradeMs: number }

/**
 * Saldo token per wallet untuk satu token, mulai dari snapshot holder arus, diperbarui tiap trade. Kejadian dihitung terhadap
 * `acuan` (tas saat kejadian terakhir dipancarkan): perubahan < 5 % atau < $20 DITUMPUK (tidak hilang) sampai lewat ambang.
 * `pasti` = tas awal diketahui (ada di snapshot, atau snapshot tidak terpotong sehingga tidak ada = 0). Wallet di luar top-N
 * snapshot terpotong: beli → MASUK; jual → KURANGI tanpa % (tas awal tidak diketahui — tidak mengarang %).
 */
export class TasBerjalan {
  readonly tas = new Map<string, EntriTas>();
  penuh = false;
  batas = 0;
  constructor(snapshot: SnapshotArus | null) { if (snapshot) this.muatSnapshot(snapshot, 0); }

  /** Sinkron ulang dari snapshot baru; wallet yang trade < jedaMs sebelum snapshot mempertahankan angka stream. */
  muatSnapshot(s: SnapshotArus, nowMs: number, jedaMs = 15_000): void {
    const holders = s.holders.filter((h) => !h.lp);
    this.penuh = s.holders.length >= s.limit;
    this.batas = this.penuh && s.holders.length ? Math.min(...s.holders.map((h) => h.jumlah)) : 0;
    const ada = new Set<string>();
    for (const h of holders) {
      ada.add(h.wallet);
      const e = this.tas.get(h.wallet);
      if (e && nowMs - e.terakhirTradeMs < jedaMs) { e.tags = h.tags; continue; }
      this.tas.set(h.wallet, { jumlah: h.jumlah, acuan: h.jumlah, pasti: true, tags: h.tags, terakhirTradeMs: e?.terakhirTradeMs ?? 0 });
    }
    if (!this.penuh) for (const [w, e] of this.tas) if (!ada.has(w) && nowMs - e.terakhirTradeMs >= jedaMs) { e.jumlah = 0; e.acuan = 0; e.pasti = true; }
  }

  /** Terapkan satu trade → kejadian (atau null bila di bawah ambang derau; perubahan tetap ditumpuk). */
  terapkan(t: TradePosisi, hargaUsd: number | null, profil: ProfilWallet | null, ambangWhaleUsd: number): KejadianArus | null {
    const A = AMBANG_ARUS;
    let e = this.tas.get(t.wallet);
    if (!e) { e = { jumlah: 0, acuan: 0, pasti: !this.penuh, tags: [], terakhirTradeMs: 0 }; this.tas.set(t.wallet, e); }
    const lama = e.jumlah;
    e.jumlah = t.sisi === "beli" ? lama + t.token : Math.max(0, lama - t.token);
    e.terakhirTradeMs = t.ts;
    const usdDari = (j: number): number | null => (hargaUsd !== null ? j * hargaUsd : null);
    const acuan = e.acuan;
    let jenis: JenisKejadian, pct: number | null, jml: number;
    if (acuan <= 0) {
      if (t.sisi === "beli") { jenis = "MASUK"; pct = null; jml = e.jumlah; }
      else { jenis = "KURANGI"; pct = null; jml = t.token; }
    } else {
      const d = e.jumlah - acuan;
      const rel = (Math.abs(d) / acuan) * 100;
      if (!e.pasti && d < 0) { jenis = "KURANGI"; pct = null; jml = -d; }          // acuan hanya batas bawah → % tidak jujur
      else if (e.jumlah <= acuan * (A.keluarSisaPct / 100)) { jenis = "KELUAR"; pct = 100; jml = acuan - e.jumlah; }
      else if (rel < A.perubahanMinPct) return null;
      else if (d > 0) { jenis = "TAMBAH"; pct = rel; jml = d; }
      else { jenis = "KURANGI"; pct = rel; jml = -d; }
    }
    const usd = usdDari(jml);
    if (usd !== null && usd < A.usdMin) return null;
    const kejadian: KejadianArus = {
      wallet: t.wallet, jenis, pctTas: pct, usd,
      kelas: kelasWallet(e.tags, usdDari(Math.max(lama, e.jumlah, acuan)), profil, ambangWhaleUsd),
      jumlahLama: acuan > 0 ? acuan : e.pasti ? 0 : null, jumlahBaru: e.jumlah, profil,
    };
    if (acuan > 0 || t.sisi === "beli") e.acuan = e.jumlah;
    return kejadian;
  }
}

// ───────────────────────────────── 3. pilihan target (murni)

export interface KandidatStream { ca: string; sumber: string[]; panas: boolean; skor: number }
/** PANAS (skor tertinggi) + langganan lama yang turun tingkat < lepasMs lalu; posisi tutup langsung hilang. Maks `maks`. */
export function pilihTargetStream(kandidat: KandidatStream[], terakhirPanas: Map<string, number>, nowMs: number, maks: number, lepasMs: number): KandidatStream[] {
  const panas = kandidat.filter((k) => k.panas).sort((a, b) => b.skor - a.skor);
  const tahan = kandidat.filter((k) => !k.panas && terakhirPanas.has(k.ca) && nowMs - terakhirPanas.get(k.ca)! < lepasMs).sort((a, b) => b.skor - a.skor);
  return [...panas, ...tahan].slice(0, maks);
}

// ───────────────────────────────── 4. mesin stream (soket + antrean + penilaian + batch tulis)

export interface WsLike {
  readyState: number;
  send(d: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
}
export interface DepsStream {
  buatSoket: (url: string) => WsLike;
  url: () => string | null;
  resolvePool: (pool: string, mint: string) => Promise<InfoPool | null>;
  hargaSolUsd: () => number | null;           // sinkron (cache); null = pakai harga terakhir/snapshot
  db: () => Database.Database;
  kirimKartu: (teks: string) => void;
  now: () => number;
}
export interface SetelanStream { maksLangganan: number; maksTradePerDetik: number; maksAntrean: number; tulisDetik: number }

interface Notif { ca: string; signature: string; logs: string[]; ulang?: number }
interface SesiToken {
  ca: string; sumber: string[];
  reqId: number; subId: number | null;
  tas: TasBerjalan;
  konteks: KonteksArus & { jendela: KejadianBerwaktu[]; stateLama: StateArus | null; sym: string };
  konteksMs: number; snapshotTs: number | null;
  jendela: KejadianBerwaktu[];
  kejadianBaru: KejadianArus[];
  tunda: BarisStream["kejadian"];
  statesTunda: NonNullable<BarisStream["state"]>[];
  stateTerakhir: StateArus | null;
  nilaiTerakhir: HasilNilaiArus | null;
  evalMs: number; kotor: boolean;
  beliTerakhirMs: number | null;
  hargaUsdTerakhir: number | null;
  sigLihat: Set<string>;
  profil: Map<string, ProfilWallet | null>;
  cakupan: { mulai: number; trade: number; tak: number; rendah: boolean };
}

const KONTEKS_SEGAR_MS = 30_000;
const TANDA_MS = 20_000;
const MAKS_TUNDA = 5_000;

export class MesinStream {
  sock: WsLike | null = null;
  private sesi = new Map<string, SesiToken>();
  private subKe = new Map<number, string>();
  private reqKe = new Map<number, string>();
  private antrean: Notif[] = [];
  private poolCache = new Map<string, InfoPool | null>();
  private poolTunggu = new Map<string, Notif[]>();
  private detikIni = -1;
  private diprosesDetik = 0;
  private tulisTerakhir = 0;
  private putusBeruntun = 0;
  private cobaLagiPada = 0;
  private reqBerikut = 1;
  readonly statistik = { notif: 0, trade: 0, kejadian: 0, tidakTerdekode: 0, dibuang: 0, putus: 0, sambung: 0, kartu: 0, eval: 0, tulis: 0, poolResolve: 0, ditunda: 0 };

  constructor(private deps: DepsStream, private set: SetelanStream) { this.tulisTerakhir = deps.now(); }

  get target(): string[] { return [...this.sesi.keys()]; }
  get panjangAntrean(): number { return this.antrean.length; }
  sesiUji(ca: string): SesiToken | undefined { return this.sesi.get(ca); }
  aturSetelan(s: SetelanStream): void { this.set = s; }

  /** Samakan langganan dengan daftar target (≤ maksLangganan). */
  aturTarget(target: Array<{ ca: string; sumber: string[] }>): void {
    const now = this.deps.now();
    const mau = target.slice(0, this.set.maksLangganan);
    const kunci = new Set(mau.map((t) => t.ca));
    for (const ca of [...this.sesi.keys()]) if (!kunci.has(ca)) this.lepas(ca);
    for (const t of mau) {
      const ada = this.sesi.get(t.ca);
      if (ada) { ada.sumber = t.sumber; continue; }
      const konteks = konteksStream(this.deps.db(), "solana", t.ca, now);
      const s: SesiToken = {
        ca: t.ca, sumber: t.sumber, reqId: this.reqBerikut++, subId: null,
        tas: new TasBerjalan(konteks.kini), konteks, konteksMs: now, snapshotTs: konteks.kini?.ts ?? null,
        jendela: [...konteks.jendela], kejadianBaru: [], tunda: [], statesTunda: [], stateTerakhir: konteks.stateLama, nilaiTerakhir: null,
        evalMs: 0, kotor: false, beliTerakhirMs: null, hargaUsdTerakhir: konteks.kini ? hargaSnapshot(konteks.kini) : null,
        sigLihat: new Set(), profil: new Map([...konteks.profil.entries()]), cakupan: { mulai: now, trade: 0, tak: 0, rendah: false },
      };
      this.sesi.set(t.ca, s);
      this.reqKe.set(s.reqId, t.ca);
      this.kirimLangganan(s);
    }
    if (this.sesi.size === 0) this.tutupSoket(false);
    else this.pastikanSoket();
  }

  private kirimLangganan(s: SesiToken): void {
    if (!this.sock || this.sock.readyState !== 1) return;
    try { this.sock.send(JSON.stringify({ jsonrpc: "2.0", id: s.reqId, method: "logsSubscribe", params: [{ mentions: [s.ca] }, { commitment: "confirmed" }] })); }
    catch (err) { logger.debug({ err: String(err) }, "stream-posisi: gagal kirim langganan"); }
  }

  private lepas(ca: string): void {
    const s = this.sesi.get(ca);
    if (!s) return;
    if (s.subId !== null && this.sock && this.sock.readyState === 1) {
      try { this.sock.send(JSON.stringify({ jsonrpc: "2.0", id: 9_000_000 + s.reqId, method: "logsUnsubscribe", params: [s.subId] })); } catch { /* abaikan */ }
    }
    if (s.subId !== null) this.subKe.delete(s.subId);
    this.reqKe.delete(s.reqId);
    this.tulis(true, [s]);
    tandaiStreamArus("solana", ca, 0);
    this.sesi.delete(ca);
    this.antrean = this.antrean.filter((n) => n.ca !== ca);
  }

  private pastikanSoket(): void {
    if (this.sock && this.sock.readyState <= 1) return;
    const now = this.deps.now();
    if (now < this.cobaLagiPada) return;
    const url = this.deps.url();
    if (!url) return;
    let s: WsLike;
    try { s = this.deps.buatSoket(url); } catch (err) { this.saatPutus(); logger.warn({ err: String(err) }, "stream-posisi: gagal membuka WebSocket"); return; }
    this.sock = s;
    s.onopen = () => {
      if (this.sock !== s) return;
      this.statistik.sambung++;
      for (const x of this.sesi.values()) this.kirimLangganan(x);
    };
    s.onmessage = (m) => { if (this.sock === s) this.terimaPesan(String(m.data)); };
    s.onerror = () => { if (this.sock === s) this.saatPutus(); };
    s.onclose = () => { if (this.sock === s) this.saatPutus(); };
  }

  /** Soket turun → semua langganan hilang, tanda stream DILEPAS (snapshot mengambil alih seketika), coba lagi dengan backoff. */
  private saatPutus(): void {
    this.statistik.putus++;
    this.putusBeruntun++;
    this.cobaLagiPada = this.deps.now() + Math.min(60_000, 2_000 * 2 ** Math.min(5, this.putusBeruntun - 1));
    const s = this.sock;
    this.sock = null;
    try { s?.close(); } catch { /* abaikan */ }
    this.subKe.clear();
    for (const x of this.sesi.values()) { x.subId = null; tandaiStreamArus("solana", x.ca, 0); }
  }

  tutupSoket(tulisDulu = true): void {
    if (tulisDulu) this.tulis(true);
    const s = this.sock;
    this.sock = null;
    if (s) { try { s.close(); } catch { /* abaikan */ } }
    this.subKe.clear();
    for (const x of this.sesi.values()) { x.subId = null; tandaiStreamArus("solana", x.ca, 0); }
  }

  hentikan(): void {
    this.tulis(true);
    for (const ca of [...this.sesi.keys()]) this.lepas(ca);
    this.tutupSoket(false);
    this.antrean = [];
  }

  /** Handler pesan soket: RINGAN — hanya parse JSON & masuk antrean (tanpa DB, tanpa await). */
  terimaPesan(teks: string): void {
    let j: { id?: number; result?: unknown; params?: { subscription?: number; result?: { value?: { signature?: string; err?: unknown; logs?: string[] } } } };
    try { j = JSON.parse(teks); } catch { return; }
    if (typeof j.id === "number") {
      const ca = this.reqKe.get(j.id);
      const s = ca ? this.sesi.get(ca) : undefined;
      if (s && typeof j.result === "number") { s.subId = j.result; this.subKe.set(j.result, s.ca); this.putusBeruntun = 0; }
      return;
    }
    const sub = j.params?.subscription;
    const v = j.params?.result?.value;
    if (sub === undefined || !v?.signature || !Array.isArray(v.logs)) return;
    if (v.err) return;
    const ca = this.subKe.get(sub);
    if (!ca) return;
    this.statistik.notif++;
    if (this.antrean.length >= this.set.maksAntrean) { this.antrean.shift(); this.statistik.dibuang++; }
    this.antrean.push({ ca, signature: v.signature, logs: v.logs });
  }

  private infoPoolSinkron = (pool: string): InfoPool | null | undefined => this.poolCache.get(pool);

  private tungguPool(pool: string, n: Notif): void {
    const daftar = this.poolTunggu.get(pool);
    if (daftar) { if (daftar.length < 200 && !daftar.includes(n)) daftar.push(n); return; }
    this.poolTunggu.set(pool, [n]);
    this.statistik.poolResolve++;
    this.deps.resolvePool(pool, n.ca)
      .then((info) => { this.poolCache.set(pool, info); })
      .catch((err) => { logger.debug({ err: String(err), pool }, "stream-posisi: resolve pool gagal"); this.poolCache.set(pool, null); })
      .finally(() => {
        const tunggu = this.poolTunggu.get(pool) ?? [];
        this.poolTunggu.delete(pool);
        for (const x of tunggu.reverse()) if (this.sesi.has(x.ca)) this.antrean.unshift({ ...x, ulang: (x.ulang ?? 0) + 1 });
      });
  }

  /** Satu detak (tiap 250 ms di produksi; manual di uji): proses antrean ≤ batas/dtk, nilai ≤ 1×/dtk per token, tulis batch. */
  detak(): void {
    const now = this.deps.now();
    const detik = Math.floor(now / 1000);
    if (detik !== this.detikIni) { this.detikIni = detik; this.diprosesDetik = 0; }
    const db = this.deps.db();
    while (this.antrean.length && this.diprosesDetik < this.set.maksTradePerDetik) {
      const n = this.antrean.shift()!;
      const s = this.sesi.get(n.ca);
      if (!s) continue;
      this.diprosesDetik++;
      try { this.prosesNotif(s, n, db, now); } catch (err) { logger.debug({ err: String(err) }, "stream-posisi: proses notif gagal"); }
    }
    for (const s of this.sesi.values()) {
      if (now - s.cakupan.mulai >= 60_000) {
        const rendah = s.cakupan.tak >= 5 && s.cakupan.tak > s.cakupan.trade;
        if (rendah && !s.cakupan.rendah) logger.warn(`stream-posisi: ${s.konteks.sym} cakupan rendah (${s.cakupan.tak} tx DEX lain vs ${s.cakupan.trade} terdekode/mnt) — kembali ke snapshot`);
        s.cakupan = { mulai: now, trade: 0, tak: 0, rendah };
      }
      const hidup = s.subId !== null && this.sock !== null && !s.cakupan.rendah;
      tandaiStreamArus("solana", s.ca, hidup ? now + TANDA_MS : 0);
      if (now - s.konteksMs >= KONTEKS_SEGAR_MS) this.segarkanKonteks(s, db, now);
      if (s.kotor && now - s.evalMs >= 1_000) this.nilai(s, db, now);
    }
    if (now - this.tulisTerakhir >= this.set.tulisDetik * 1000) this.tulis(false);
    if (this.sesi.size && (!this.sock || this.sock.readyState > 1)) this.pastikanSoket();
  }

  private prosesNotif(s: SesiToken, n: Notif, db: Database.Database, now: number): void {
    if (!n.ulang) {
      if (s.sigLihat.has(n.signature)) return;
      s.sigLihat.add(n.signature);
      if (s.sigLihat.size > 5_000) s.sigLihat.clear();
    }
    const h = dekodeLog(n.signature, n.logs, s.ca, this.infoPoolSinkron);
    if (h.poolTakDikenal.length) { for (const p of h.poolTakDikenal) this.tungguPool(p, n); return; } // seluruh tx diulang sesudah pool diketahui
    if (h.tidakTerdekode) { this.statistik.tidakTerdekode++; s.cakupan.tak++; }
    if (h.trades.length) s.cakupan.trade++;
    const solUsd = this.deps.hargaSolUsd();
    const whale = ambangWhale(s.konteks.kini);
    for (const t of h.trades) {
      this.statistik.trade++;
      const hargaUsd = t.hargaSolPerToken !== null && solUsd !== null ? t.hargaSolPerToken * solUsd : s.hargaUsdTerakhir;
      if (hargaUsd !== null) s.hargaUsdTerakhir = hargaUsd;
      let profil = s.profil.get(t.wallet);
      if (profil === undefined) { profil = muatProfil(db, "solana", [t.wallet]).get(t.wallet) ?? null; if (s.profil.size < 20_000) s.profil.set(t.wallet, profil); }
      const k = s.tas.terapkan(t, hargaUsd, profil, whale);
      if (t.sisi === "beli") s.beliTerakhirMs = Math.max(s.beliTerakhirMs ?? 0, Math.min(t.ts || now, now));
      if (!k || s.cakupan.rendah) continue;
      this.statistik.kejadian++;
      const ts = Math.min(t.ts || now, now); // ts blok (detik) — tidak boleh di depan jam kita
      s.jendela.push({ ts, k });
      s.kejadianBaru.push(k);
      if (s.tunda.length < MAKS_TUNDA) s.tunda.push({ ts, k, ekstra: { sig: t.signature, sol: t.sol, hargaSol: t.hargaSolPerToken, program: t.program } });
      else this.statistik.ditunda++;
      s.kotor = true;
    }
  }

  private segarkanKonteks(s: SesiToken, db: Database.Database, now: number): void {
    s.konteksMs = now;
    try {
      this.tulis(true, [s]); // kejadian tertunda ikut terbaca konteks (beli terakhir) — tidak dobel karena jendela memori tetap
      const k = konteksStream(db, "solana", s.ca, now);
      s.konteks = { ...k, stateLama: s.stateTerakhir ?? k.stateLama };
      for (const [w, p] of k.profil) s.profil.set(w, p);
      if (k.kini && k.kini.ts !== s.snapshotTs) { s.tas.muatSnapshot(k.kini, now); s.snapshotTs = k.kini.ts; }
      s.kotor = true; // top-10/holder_count bisa berubah → nilai ulang
    } catch (err) { logger.debug({ err: String(err) }, "stream-posisi: segarkan konteks gagal"); }
  }

  /** Nilai state (≤ 1×/dtk per token) dengan nilaiArus + jendela 60 mnt di memori; kartu lewat putuskanKartu. */
  private nilai(s: SesiToken, db: Database.Database, now: number): void {
    s.evalMs = now; s.kotor = false;
    this.statistik.eval++;
    s.jendela = s.jendela.filter((x) => now - x.ts < AMBANG_ARUS.jendelaMs);
    const profil = new Map<string, ProfilWallet>();
    for (const [w, p] of s.profil) if (p) profil.set(w, p);
    const beliTerakhir = Math.max(s.konteks.beliTerakhir ?? 0, s.beliTerakhirMs ?? 0) || null;
    const nilai = nilaiArus(s.jendela.map((x) => x.k), profil, pasarDariKonteks(s.konteks, now, true, beliTerakhir));
    const baru = s.kejadianBaru;
    s.kejadianBaru = [];
    const st = { ts: now, nilai, tingkat: "PANAS" as const, pasar: s.konteks.pt.tingkat };
    const akhir = s.statesTunda[s.statesTunda.length - 1];
    if (akhir && akhir.nilai.state === nilai.state) s.statesTunda[s.statesTunda.length - 1] = st; else s.statesTunda.push(st);
    try {
      const kartu = putuskanKartu(db, { chain: "solana", ca: s.ca, sumber: [...s.sumber, "stream"], stateLama: s.stateTerakhir, nilai, kejadianBaru: baru, jendela: s.jendela.map((x) => x.k), tingkat: "PANAS", sym: s.konteks.sym }, now);
      if (kartu) { this.statistik.kartu++; this.deps.kirimKartu(kartu); }
    } catch (err) { logger.debug({ err: String(err) }, "stream-posisi: kartu gagal"); }
    s.stateTerakhir = nilai.state;
    s.nilaiTerakhir = nilai;
  }

  /** Tulis batch kejadian + state tertunda (satu transaksi). `paksa` = abaikan jadwal (lepas/hentikan/segarkan). */
  tulis(paksa: boolean, hanya?: SesiToken[]): void {
    const now = this.deps.now();
    if (!paksa && now - this.tulisTerakhir < this.set.tulisDetik * 1000) return;
    if (!hanya) this.tulisTerakhir = now;
    const baris: BarisStream[] = [];
    for (const s of hanya ?? this.sesi.values()) {
      if (!s.tunda.length && !s.statesTunda.length) continue;
      const states = s.statesTunda;
      baris.push({ chain: "solana", ca: s.ca, kejadian: s.tunda, state: states[0] ?? null });
      for (const x of states.slice(1)) baris.push({ chain: "solana", ca: s.ca, kejadian: [], state: x });
      s.tunda = []; s.statesTunda = [];
    }
    if (!baris.length) return;
    try { simpanBatchStream(this.deps.db(), baris); this.statistik.tulis++; }
    catch (err) { logger.warn({ err: String(err) }, "stream-posisi: tulis batch gagal (data batch ini dibuang)"); }
  }
}

// ───────────────────────────────── 5. produksi: deps asli, penghitung waktu, job

let mesin: MesinStream | null = null;
let pewaktu: ReturnType<typeof setInterval> | null = null;
const terakhirPanas = new Map<string, number>();
let solUsd: { pada: number; usd: number } | null = null;
let solSedang = false;

function setelanDariConfig(): SetelanStream {
  const c = getConfig().arusDompet;
  return { maksLangganan: Math.min(3, c.maksLangganan), maksTradePerDetik: c.maksTradePerDetik, maksAntrean: c.maksAntrean, tulisDetik: c.tulisDetik };
}

async function depsAsli(): Promise<DepsStream> {
  const [{ urlWsSolana }, { rpcSolana, samarkanUrl }, { hargaNativeUsd }, { notifyPipa }] = await Promise.all([
    import("./pantauWalletCepat.js"), import("../dagang/solanaRpc.js"), import("../dagang/gmgnTrade.js"), import("../events.js"),
  ]);
  const Ctor = (globalThis as unknown as { WebSocket?: new (u: string) => WsLike }).WebSocket;
  let urlLog = "";
  return {
    buatSoket: (url) => {
      if (!Ctor) throw new Error("WebSocket global tidak ada (Node < 22)");
      if (url !== urlLog) { urlLog = url; logger.info(`stream-posisi: WebSocket Solana ${samarkanUrl(url)}`); }
      return new Ctor(url);
    },
    url: urlWsSolana,
    // SATU panggilan per pool (di-cache selamanya): getMultipleAccounts [pool, mint] → base/quote + desimal token.
    resolvePool: async (pool, mint) => {
      const r = await rpcSolana<{ value: Array<{ owner?: string; data?: [string, string] } | null> }>("getMultipleAccounts", [[pool, mint], { encoding: "base64" }]);
      const [ap, am] = r.value;
      if (!ap?.data || ap.owner !== PROGRAM_PUMPSWAP) return null;
      const bq = bacaAkunPool(ap.data[0]);
      if (!bq) return null;
      const des = am?.data ? bacaDesimalMint(am.data[0]) : null;
      return { ...bq, desimalToken: des ?? DESIMAL_PUMP };
    },
    hargaSolUsd: () => {
      const now = Date.now();
      if ((!solUsd || now - solUsd.pada > 60_000) && !solSedang) {
        solSedang = true;
        hargaNativeUsd("solana").then((u) => { if (u) solUsd = { pada: Date.now(), usd: u }; }).catch(() => {}).finally(() => { solSedang = false; });
      }
      return solUsd && now - solUsd.pada < 30 * 60_000 ? solUsd.usd : null;
    },
    db: getDb,
    kirimKartu: (teks) => notifyPipa("pascaEntry", teks),
    now: Date.now,
  };
}

/** Job `arus-stream` (tiap 15 dtk): pilih posisi PANAS Solana (≤ 3) → atur langganan. Detak mesin berjalan sendiri 250 ms. */
export async function streamPosisiTick(nowMs = Date.now()): Promise<void> {
  const cfg = getConfig().arusDompet;
  if (!cfg.stream || !ARUS_AKTIF) { hentikanStreamPosisi(); return; }
  const db = getDb();
  const posisi = daftarPosisiTerbuka(nowMs, db).filter((p) => p.chain === "solana");
  const kandidat: KandidatStream[] = posisi.map((p) => {
    const t = tingkatPantau(pasarDariSnapshot(db, p.chain, p.ca, nowMs).tingkat);
    if (t.tingkat === "PANAS") terakhirPanas.set(p.ca, nowMs);
    return { ca: p.ca, sumber: p.sumber, panas: t.tingkat === "PANAS", skor: t.skor };
  });
  const buka = new Set(posisi.map((p) => p.ca));
  for (const ca of [...terakhirPanas.keys()]) if (!buka.has(ca)) terakhirPanas.delete(ca);
  const target = pilihTargetStream(kandidat, terakhirPanas, nowMs, Math.min(3, cfg.maksLangganan), cfg.lepasSesudahDetik * 1000);
  if (!target.length && !mesin) return;
  if (!mesin) {
    mesin = new MesinStream(await depsAsli(), setelanDariConfig());
    pewaktu = setInterval(() => { try { mesin?.detak(); } catch (err) { logger.debug({ err: String(err) }, "stream-posisi: detak gagal"); } }, 250);
    pewaktu.unref?.();
  }
  mesin.aturSetelan(setelanDariConfig());
  const sebelum = mesin.target.join(",");
  mesin.aturTarget(target.map((t) => ({ ca: t.ca, sumber: t.sumber })));
  const sesudah = mesin.target.join(",");
  if (sebelum !== sesudah) logger.info({ target: mesin.target.map((c) => c.slice(0, 6)), statistik: mesin.statistik }, "stream-posisi: langganan berubah");
}

export function statistikStreamPosisi(): (MesinStream["statistik"] & { target: string[]; antrean: number }) | null {
  return mesin ? { ...mesin.statistik, target: mesin.target, antrean: mesin.panjangAntrean } : null;
}

/** Matikan stream (flag off / proses berhenti): tulis sisa batch, lepas semua langganan & tanda stream, tutup soket. */
export function hentikanStreamPosisi(): void {
  if (pewaktu) { clearInterval(pewaktu); pewaktu = null; }
  if (mesin) { try { mesin.hentikan(); } catch { /* abaikan */ } mesin = null; }
  terakhirPanas.clear();
}
