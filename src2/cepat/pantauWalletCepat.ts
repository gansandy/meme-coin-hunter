// ============================================================================
// JALUR CEPAT — PENGUKUR BAYANGAN (Riset M, 17 Sep 2026).
//
// PERTANYAAN: jalur sinyal kita adalah `trader beli on-chain → indexer → alert copyfomo → Telegram →
// bot → GMGN`. Berapa detik yang bisa dihemat kalau kita MENDENGAR CHAIN LANGSUNG, dan berapa nilainya?
//
// Riset M mengukur jalur lama dari data 15 hari (docs/riset/hasil-m.md):
//   • alert copyfomo hanya ±3 dtk (Solana) / ±2 dtk (Robinhood) di belakang blok — jadi Telegram BUKAN
//     sumber keterlambatan utama seperti yang diduga;
//   • TAPI hanya 21 % alert Solana punya baris tape padanan, dan kita tidak punya cara tahu berapa banyak
//     beli KOL yang copyfomo LEWATKAN sama sekali;
//   • token_snapshots berjarak ±60 dtk, jadi backtest TIDAK BISA membedakan jeda masuk < 60 dtk.
// Modul ini membereskan ketiganya dengan merekam langsung dari chain, pada resolusi detik.
//
// APA YANG DILAKUKAN: satu WebSocket Helius Solana, `logsSubscribe` dengan `{mentions: [wallet]}` untuk
// ≤ cepat.maksWallet wallet KOL (fomo_wallet Solana yang handle-nya ada di kv trader_inti / edge_trader_solana
// + cepat.handleTambahan). Tiap notifikasi → getTransaction(jsonParsed, maxSupportedTransactionVersion 0)
// → deteksi BELI token (SOL/USDC keluar, token masuk) → satu baris `cepat_deteksi`. Job pencocok tiap 60 dtk
// mengisi kolom pasangan (waktu_alert copyfomo, harga_alert, harga 45 dtk sesudah blok).
//
// APA YANG TIDAK DILAKUKAN: tidak membuka posisi paper maupun live, tidak mengirim kartu Telegram
// (satu baris ringkasan di laporan PM saja). Ini murni pengukur; keputusan dagang menunggu datanya penuh.
//
// KETAHANAN: sambung ulang otomatis (cepat.sambungUlangDetik), antrean getTransaction ≤ cepat.maksTxPerDetik,
// try/catch per pesan, tidak ada await panjang di dalam handler soket (semua kerja lewat antrean).
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { hargaNativeUsd } from "../dagang/gmgnTrade.js";
import { urlRpcSolana, samarkanUrl, WSOL } from "../dagang/solanaRpc.js";
import { logger } from "../util/logger.js";
import { AMBANG_PRA_PUMP, walletCepatDompet } from "../belajar/bukuPraPump.js";
import { daftarInduk, type WalletInduk } from "../belajar/daftarInduk.js";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const KUOTASI = new Set([WSOL, USDC, USDT]);
const JENDELA_COCOK_MS = 30 * 60_000; // sesudah ini baris ditandai tanpa_alert = 1
const SEBELUM_ALERT_MS = 120_000;     // alert boleh lebih awal segini (jam server vs blok)
const SESUDAH_ALERT_MS = 15 * 60_000; // alert boleh terlambat segini dan masih dianggap padanan

// ───────────────────────────────── 1. parser transaksi (murni, bisa diuji tanpa jaringan)

export interface SaldoTokenTx { accountIndex?: number; mint?: string; owner?: string; uiTokenAmount?: { amount?: string; decimals?: number } }
export interface TxParsedSol {
  slot?: number;
  blockTime?: number | null;
  meta?: {
    err?: unknown;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: SaldoTokenTx[];
    postTokenBalances?: SaldoTokenTx[];
  };
  transaction?: { message?: { accountKeys?: Array<{ pubkey?: string } | string> } };
}

export interface HasilBacaTx {
  jenis: "beli" | "jual" | "bukan";
  token: string | null;   // mint yang masuk (beli) / keluar (jual)
  qty: number;            // jumlah token (ui amount, selalu positif)
  solKeluar: number;      // SOL + WSOL bersih keluar dari wallet (ui); negatif berarti masuk
  usdcKeluar: number;     // USDC/USDT bersih keluar (ui)
  waktuBlok: number | null;
  alasan: string;
}

const LAMPORT = 1e9;
const MIN_SOL = 0.002;  // di bawah ini hanya biaya/rent, bukan beli
const MIN_USDC = 0.5;

/** Delta saldo token per mint untuk akun-akun milik `wallet` (post − pre), dalam ui amount. */
function deltaToken(meta: NonNullable<TxParsedSol["meta"]>, wallet: string): Map<string, number> {
  const out = new Map<string, number>();
  const tambah = (arr: SaldoTokenTx[] | undefined, tanda: 1 | -1): void => {
    for (const b of arr ?? []) {
      if (!b.mint || (b.owner !== undefined && b.owner !== wallet)) continue;
      const raw = b.uiTokenAmount?.amount;
      const dec = b.uiTokenAmount?.decimals ?? 0;
      if (!raw || !/^\d+$/.test(raw)) continue;
      const v = Number(raw) / 10 ** dec;
      if (!Number.isFinite(v)) continue;
      out.set(b.mint, (out.get(b.mint) ?? 0) + tanda * v);
    }
  };
  tambah(meta.postTokenBalances, 1);
  tambah(meta.preTokenBalances, -1);
  return out;
}

/**
 * Baca satu transaksi Solana (jsonParsed) dari sudut pandang `wallet`:
 * beli = kuotasi (SOL/WSOL/USDC/USDT) KELUAR dan satu mint non-kuotasi MASUK;
 * jual = kebalikannya. Transaksi gagal, transfer murni, dan tukar antar-kuotasi → "bukan".
 * Murni: tanpa jaringan, tanpa DB — inilah yang diuji `src2/alat/uji-cepat.ts`.
 */
export function bacaTxSolana(tx: TxParsedSol | null | undefined, wallet: string): HasilBacaTx {
  const kosong = (alasan: string): HasilBacaTx => ({ jenis: "bukan", token: null, qty: 0, solKeluar: 0, usdcKeluar: 0, waktuBlok: tx?.blockTime ? tx.blockTime * 1000 : null, alasan });
  if (!tx?.meta) return kosong("tanpa meta");
  if (tx.meta.err !== null && tx.meta.err !== undefined) return kosong("tx gagal");
  const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey ?? ""));
  const idx = keys.indexOf(wallet);
  const pre = tx.meta.preBalances ?? [], post = tx.meta.postBalances ?? [];
  const solNativeDelta = idx >= 0 && pre[idx] !== undefined && post[idx] !== undefined ? (post[idx]! - pre[idx]!) / LAMPORT : 0;
  const dt = deltaToken(tx.meta, wallet);
  const solKeluar = -(solNativeDelta + (dt.get(WSOL) ?? 0));
  const usdcKeluar = -((dt.get(USDC) ?? 0) + (dt.get(USDT) ?? 0));
  let masukMint: string | null = null, masukQty = 0, keluarMint: string | null = null, keluarQty = 0;
  for (const [mint, d] of dt) {
    if (KUOTASI.has(mint)) continue;
    if (d > masukQty) { masukMint = mint; masukQty = d; }
    if (-d > keluarQty) { keluarMint = mint; keluarQty = -d; }
  }
  const bayar = solKeluar >= MIN_SOL || usdcKeluar >= MIN_USDC;
  const terima = solKeluar <= -MIN_SOL || usdcKeluar <= -MIN_USDC;
  const waktuBlok = tx.blockTime ? tx.blockTime * 1000 : null;
  if (masukMint && masukQty > 0 && bayar) return { jenis: "beli", token: masukMint, qty: masukQty, solKeluar, usdcKeluar, waktuBlok, alasan: "kuotasi keluar, token masuk" };
  if (keluarMint && keluarQty > 0 && terima) return { jenis: "jual", token: keluarMint, qty: keluarQty, solKeluar, usdcKeluar, waktuBlok, alasan: "token keluar, kuotasi masuk" };
  return kosong(masukMint || keluarMint ? "token bergerak tanpa kuotasi (transfer/airdrop)" : "tidak ada mint non-kuotasi");
}

// ───────────────────────────────── 2. pencocokan alert (murni, bisa diuji tanpa jaringan)

export interface AlertRingkas { pada: number; harga: number | null }
export interface HasilCocok { waktuAlert: number | null; deltaMs: number | null; hargaAlert: number | null }

/**
 * Alert copyfomo padanan untuk satu deteksi: alert beli PERTAMA untuk (handle, token) yang jatuh di
 * [blok − 120 dtk, blok + 15 mnt]. Toleransi ke belakang ada karena jam server ≠ blockTime persis.
 */
export function cocokkanAlert(waktuBlok: number, alerts: AlertRingkas[]): HasilCocok {
  let pilih: AlertRingkas | null = null;
  for (const a of alerts) {
    if (a.pada < waktuBlok - SEBELUM_ALERT_MS || a.pada > waktuBlok + SESUDAH_ALERT_MS) continue;
    if (pilih === null || a.pada < pilih.pada) pilih = a;
  }
  return pilih === null ? { waktuAlert: null, deltaMs: null, hargaAlert: null } : { waktuAlert: pilih.pada, deltaMs: pilih.pada - waktuBlok, hargaAlert: pilih.harga };
}

// ───────────────────────────────── 3. daftar wallet yang dipantau

export interface WalletPantau { wallet: string; handle: string }

/** Wallet Solana KOL yang layak didengar: handle ada di trader_inti / edge_trader_solana / cepat.handleTambahan. */
export function daftarWalletCepat(maks: number, tambahan: string[]): WalletPantau[] {
  const db = getDb();
  const set = new Set<string>(tambahan.map((h) => h.toLowerCase()));
  // 13 Okt 2026: trader inti TIDAK lagi lewat fomo_wallet mentah (wallet tanpa bukti ikut dipantau) — wallet mereka datang dari DAFTAR INDUK
  try {
    const st = JSON.parse(kvGet("edge_trader_solana") ?? "null") as { lolos?: Array<{ handle?: string }> } | null;
    for (const l of st?.lolos ?? []) if (l.handle) set.add(l.handle.toLowerCase());
  } catch { /* abaikan */ }
  const out0: WalletPantau[] = [];
  // KAWANAN (24 Sep): wallet bagus dari config kawanan.dompet didengar LEBIH DULU (alamat mentah, tanpa fomo_wallet)
  const banjir = walletBanjir();
  if (getConfig().kawananDompet.aktif) for (const d of getConfig().kawananDompet.dompet) if (!banjir.has(d.w)) out0.push({ wallet: d.w, handle: d.label });
  if (out0.length > maks) out0.splice(maks); // batas langganan WS (cepat.maksWallet)
  // 13 Okt 2026 (boss: no 2): DAFTAR INDUK (belajar/daftarInduk.ts) — pilihan boss + wallet trader inti ber-bukti, tanpa trader yang
  // diblokir di Solana (rugi > $30K) — didahulukan; cepat.walletTambahan tinggal untuk tambahan manual (insider dsb.)
  let induk: WalletInduk[] = [];
  try { induk = daftarInduk(db).filter((w) => w.chain === "solana"); } catch (err) { logger.warn({ err: String(err) }, "cepat: daftar induk gagal"); }
  const diblokirInduk = new Set(induk.filter((w) => w.diblokir).map((w) => w.wallet));
  for (const w of induk) if (!w.diblokir && !banjir.has(w.wallet) && !out0.some((x) => x.wallet === w.wallet)) out0.push({ wallet: w.wallet, handle: w.handle });
  for (const d of getConfig().cepat.walletTambahan) if (!banjir.has(d.w) && !diblokirInduk.has(d.w) && !out0.some((x) => x.wallet === d.w)) out0.push({ wallet: d.w, handle: d.label });
  // DOMPET BELAJAR (25 Sep, belajar/bukuPraPump.ts): wallet INSIDER/ALPHA Solana teratas mendapat ≤ 15 slot yang DICADANGKAN
  // (handle "dompet:<kelas>"); KOL mengisi sisanya. Tetap dalam batas cepat.maksWallet. Saklar: CEPAT_TAMBAH_DOMPET.
  const dompet = walletCepatDompet(Math.min(AMBANG_PRA_PUMP.cepatSlotDompet, Math.max(0, maks - out0.length)))
    .filter((d) => !banjir.has(d.wallet) && !out0.some((x) => x.wallet === d.wallet));
  maks = Math.max(out0.length, maks - dompet.length);
  const tutupDompet = (x: WalletPantau[]): WalletPantau[] => { const ada = new Set(x.map((y) => y.wallet)); return [...x, ...dompet.filter((d) => !ada.has(d.wallet))]; };
  if (set.size === 0) return tutupDompet(out0.slice(0, maks));
  const blokir = new Set(getConfig().fomoWallet.walletBlokir.map((w) => w.toLowerCase()));
  const rows = db.prepare(
    "SELECT handle, wallet, hits FROM fomo_wallet WHERE chain = 'solana' AND wallet IS NOT NULL ORDER BY hits DESC, last_seen DESC",
  ).all() as Array<{ handle: string; wallet: string; hits: number }>;
  const out: WalletPantau[] = [...out0];
  const sudah = new Set<string>(out0.map((x) => x.wallet));
  for (const r of rows) {
    if (!set.has((r.handle ?? "").toLowerCase())) continue;
    if (blokir.has(r.wallet.toLowerCase()) || sudah.has(r.wallet) || banjir.has(r.wallet)) continue;
    sudah.add(r.wallet);
    out.push({ wallet: r.wallet, handle: r.handle });
    if (out.length >= maks) break;
  }
  return tutupDompet(out);
}

// ───────────────────────────────── 4. antrean getTransaction (batas laju)

interface TugasTx { signature: string; wallet: string; handle: string; pada: number }
const antrean: TugasTx[] = [];
const sudahLihat = new Set<string>(); // signature yang sudah diproses/masuk antrean
let pekerjaAktif = 0;
const MAKS_PEKERJA = 4;

function dorongAntrean(t: TugasTx): void {
  const k = `${t.signature}|${t.wallet}`;
  if (sudahLihat.has(k)) return;
  sudahLihat.add(k);
  if (sudahLihat.size > 20_000) sudahLihat.clear();
  if (antrean.length > 500) { antrean.shift(); statistik.antreanPenuh++; } // WS banjir → buang yang tertua
  antrean.push(t);
  while (pekerjaAktif < MAKS_PEKERJA && antrean.length > 0) void jalankanAntrean();
}

export const statistik = { pesan: 0, deteksi: 0, gagalTx: 0, antreanPenuh: 0, sambung: 0 };

/** Satu pekerja antrean; ≤ MAKS_PEKERJA berjalan bersamaan (24 Sep: satu antrean serial + DexScreener = jeda 10–40 dtk). */
async function jalankanAntrean(): Promise<void> {
  pekerjaAktif++;
  try {
    while (antrean.length > 0) {
      const t = antrean.shift()!;
      try { await prosesSignature(t); } catch (err) { statistik.gagalTx++; logger.debug({ err: String(err) }, "cepat: proses signature gagal"); }
      const perDetik = Math.max(0.2, getConfig().cepat.maksTxPerDetik);
      await new Promise((r) => setTimeout(r, Math.round(1000 / perDetik)));
    }
  } finally {
    pekerjaAktif--;
  }
}

/** getTransaction langsung ke URL RPC Solana (Helius lalu cadangan publik), tanpa import silang ke eksekutor live. */
async function ambilTx(signature: string): Promise<TxParsedSol | null> {
  let terakhir: string | null = null;
  for (const url of urlRpcSolana()) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 }] }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = (await res.json()) as { result?: TxParsedSol | null; error?: { message?: string } };
      if (j.error) { terakhir = j.error.message ?? "rpc error"; continue; }
      return j.result ?? null;
    } catch (err) {
      terakhir = err instanceof Error ? err.message : String(err);
    }
  }
  if (terakhir) logger.debug({ pesan: terakhir.slice(0, 120) }, "cepat: getTransaction gagal semua RPC");
  return null;
}

async function hargaToken(mint: string): Promise<{ harga: number | null; sumber: string | null; symbol: string | null }> {
  try {
    const r = await fetchPairsForTokens("solana", [mint], 20_000);
    const t = r.find((x) => x.address.toLowerCase() === mint.toLowerCase()) ?? r[0];
    if (t?.priceUsd) return { harga: t.priceUsd, sumber: "dexscreener", symbol: t.symbol ?? null };
  } catch (err) {
    logger.debug({ err: String(err) }, "cepat: harga DexScreener gagal");
  }
  const row = getDb().prepare("SELECT symbol, price_usd FROM tokens WHERE chain = 'solana' AND lower(address) = lower(?)").get(mint) as { symbol: string | null; price_usd: number | null } | undefined;
  if (row?.price_usd) return { harga: row.price_usd, sumber: "tokens", symbol: row.symbol };
  return { harga: null, sumber: null, symbol: row?.symbol ?? null };
}

let solTerakhir: { pada: number; usd: number } | null = null;
/** Harga SOL: cache 60 dtk; bila sumber lambat/gagal pakai nilai terakhir (≤ 30 mnt) supaya jalur deteksi tidak menunggu. */
async function hargaSolCepat(): Promise<number | null> {
  if (solTerakhir && Date.now() - solTerakhir.pada < 60_000) return solTerakhir.usd;
  const segar = hargaNativeUsd("solana").then((u) => { if (u) solTerakhir = { pada: Date.now(), usd: u }; return u; }).catch(() => null);
  if (solTerakhir && Date.now() - solTerakhir.pada < 30 * 60_000) return solTerakhir.usd; // segarkan di latar
  return segar;
}

// ── PENAHAN BANJIR (24 Sep 2026): `mentions` ikut menangkap transaksi ORANG LAIN yang menyebut wallet itu (mis. wallet
// operator/fee program bot: jijo 4BdK & radi FAic ±300 notifikasi/dtk). Satu wallet seperti itu memenuhi antrean dan
// membuang beli dari wallet lain. Wallet > BANJIR_PER_MENIT notifikasi dilepas 24 jam (kv cepat_banjir).
const BANJIR_PER_MENIT = 120;
const hitungSub = new Map<number, { mulai: number; n: number }>();
function walletBanjir(now = Date.now()): Set<string> {
  try {
    const m = JSON.parse(kvGet("cepat_banjir") ?? "{}") as Record<string, number>;
    return new Set(Object.entries(m).filter(([, t]) => now - t < 24 * 3600_000).map(([w]) => w));
  } catch { return new Set(); }
}
function tandaiBanjir(w: WalletPantau, n: number): void {
  try {
    const m = JSON.parse(kvGet("cepat_banjir") ?? "{}") as Record<string, number>;
    m[w.wallet] = Date.now();
    kvSet("cepat_banjir", JSON.stringify(m));
  } catch { /* abaikan */ }
  logger.warn(`cepat: wallet ${w.handle} (${w.wallet.slice(0, 4)}) banjir ${n} notifikasi/mnt — dilepas 24 jam`);
}

async function prosesSignature(t: TugasTx): Promise<void> {
  // Notifikasi logs datang lebih dulu daripada getTransaction siap (24 Sep: 7tkP/CFkd hilang "tanpa meta") → coba ulang ≤ 4×.
  let tx = await ambilTx(t.signature);
  for (let i = 0; i < 4 && !tx?.meta; i++) {
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    tx = await ambilTx(t.signature);
  }
  const baca = bacaTxSolana(tx, t.wallet);
  if (baca.jenis !== "beli" || !baca.token) return;
  // Harga eksekusi dari struk sendiri (SOL/USDC keluar ÷ token masuk) — tanpa menunggu DexScreener (24 Sep: sumber jeda 38 dtk).
  const sol = baca.usdcKeluar >= MIN_USDC ? null : await hargaSolCepat();
  const usdStruk = baca.usdcKeluar >= MIN_USDC ? baca.usdcKeluar : sol !== null && baca.solKeluar > 0 ? baca.solKeluar * sol : null;
  const h = usdStruk !== null && baca.qty > 0
    ? { harga: usdStruk / baca.qty, sumber: "struk", symbol: null as string | null }
    : await hargaToken(baca.token);
  const usd = usdStruk ?? (h.harga !== null ? baca.qty * h.harga : null);
  const cfg = getConfig().cepat;
  if (usd !== null && usd < cfg.minUsdCatat) return;
  const waktuDeteksi = Date.now();
  const r = getDb().prepare(
    `INSERT OR IGNORE INTO cepat_deteksi (chain, wallet, handle, token, symbol, tx, waktu_blok, waktu_deteksi, usd, qty, sol_keluar, harga_deteksi, sumber_harga)
     VALUES ('solana', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(t.wallet, t.handle, baca.token, h.symbol, t.signature, baca.waktuBlok, waktuDeteksi, usd, baca.qty, baca.solKeluar, h.harga, h.sumber);
  if (r.changes === 0) return;
  statistik.deteksi++;
  const lat = baca.waktuBlok ? Math.round((waktuDeteksi - baca.waktuBlok) / 1000) : null;
  logger.info(`cepat: deteksi ${t.handle} ${h.symbol ?? baca.token.slice(0, 6)} usd ${usd === null ? "?" : Math.round(usd)} Δblok ${lat === null ? "?" : lat} dtk`);
}

// ───────────────────────────────── 5. WebSocket

interface WsLike {
  readyState: number;
  send(d: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
}
interface PesanWs { params?: { result?: { value?: { signature?: string; err?: unknown } }; subscription?: number }; id?: number; result?: number }

let sock: WsLike | null = null;
let kunciWallet = "";
let sambungTerakhir = 0;
const subKeWallet = new Map<number, WalletPantau>(); // id langganan Helius → wallet
const idKeWallet = new Map<number, WalletPantau>();  // id permintaan → wallet (balasan {id, result})

/** URL WebSocket Solana: cepat.wss.solana → fomoWallet.wss.solana → turunan dari RPC (https → wss). */
export function urlWsSolana(): string | null {
  const cfg = getConfig();
  const langsung = cfg.cepat.wss["solana"] ?? cfg.fomoWallet.wss["solana"];
  if (langsung) return langsung;
  const rpc = cfg.fomoWallet.rpc["solana"]?.[0];
  if (rpc && /^https:/i.test(rpc)) return rpc.replace(/^https:/i, "wss:");
  return null;
}

function tutupSoket(): void {
  if (sock) { try { sock.close(); } catch { /* abaikan */ } }
  sock = null;
  subKeWallet.clear();
  idKeWallet.clear();
  hitungSub.clear();
}

function pastikanSoket(walletsAwal: WalletPantau[]): void {
  let wallets = walletsAwal;
  const cfg = getConfig().cepat;
  const kunci = wallets.map((w) => w.wallet).sort().join(",");
  if (sock && sock.readyState <= 1 && kunci === kunciWallet) return; // hidup & daftar wallet tidak berubah
  if (Date.now() - sambungTerakhir < cfg.sambungUlangDetik * 1000) return;
  const url = urlWsSolana();
  const Ctor = (globalThis as unknown as { WebSocket?: new (u: string) => WsLike }).WebSocket;
  if (!url || !Ctor || wallets.length === 0) {
    if (!url && Date.now() - Number(kvGet("cepat_log_nourl") ?? 0) > 3_600_000) {
      kvSet("cepat_log_nourl", String(Date.now()));
      logger.warn("cepat: tidak ada URL WebSocket Solana (isi cepat.wss.solana atau fomoWallet.rpc.solana) — jalur cepat tidur");
    }
    return;
  }
  tutupSoket();
  sambungTerakhir = Date.now();
  kunciWallet = kunci;
  let s: WsLike;
  try { s = new Ctor(url); } catch (err) { logger.warn({ err: String(err) }, "cepat: gagal membuka WebSocket"); return; }
  sock = s;
  s.onopen = () => {
    statistik.sambung++;
    try {
      wallets.forEach((w, i) => {
        const id = 1000 + i;
        idKeWallet.set(id, w);
        s.send(JSON.stringify({ jsonrpc: "2.0", id, method: "logsSubscribe", params: [{ mentions: [w.wallet] }, { commitment: "confirmed" }] }));
      });
      logger.info(`cepat: WebSocket Solana tersambung (${wallets.length} wallet, ${samarkanUrl(url)})`);
    } catch (err) {
      logger.warn({ err: String(err) }, "cepat: gagal mengirim langganan");
    }
  };
  s.onmessage = (m) => {
    try {
      statistik.pesan++;
      const j = JSON.parse(String(m.data)) as PesanWs;
      if (typeof j.id === "number" && typeof j.result === "number") { // balasan langganan
        const w = idKeWallet.get(j.id);
        if (w) subKeWallet.set(j.result, w);
        return;
      }
      const sig = j.params?.result?.value?.signature;
      const sub = j.params?.subscription;
      if (!sig || sub === undefined) return;
      if (j.params?.result?.value?.err) return; // tx gagal — tidak perlu getTransaction
      const w = subKeWallet.get(sub);
      if (!w) return;
      const now = Date.now();
      const hs = hitungSub.get(sub);
      if (!hs || now - hs.mulai > 60_000) hitungSub.set(sub, { mulai: now, n: 1 });
      else if (++hs.n > BANJIR_PER_MENIT) {
        subKeWallet.delete(sub);
        hitungSub.delete(sub);
        try { s.send(JSON.stringify({ jsonrpc: "2.0", id: 9_000_000 + sub, method: "logsUnsubscribe", params: [sub] })); } catch { /* abaikan */ }
        tandaiBanjir(w, hs.n);
        kunciWallet = wallets.filter((x) => x.wallet !== w.wallet).map((x) => x.wallet).sort().join(","); // soket tetap, tanpa sambung ulang
        wallets = wallets.filter((x) => x.wallet !== w.wallet);
        return;
      }
      dorongAntrean({ signature: sig, wallet: w.wallet, handle: w.handle, pada: Date.now() });
    } catch (err) {
      logger.debug({ err: String(err) }, "cepat: pesan WS tidak terbaca");
    }
  };
  s.onerror = () => { if (sock === s) { sock = null; subKeWallet.clear(); idKeWallet.clear(); } };
  s.onclose = () => { if (sock === s) { sock = null; subKeWallet.clear(); idKeWallet.clear(); } };
}

// ───────────────────────────────── 6. job pencocok alert (tiap 60 dtk)

export function cocokkanDeteksiTick(now = Date.now(), dbArg?: Database.Database): number {
  const db = dbArg ?? getDb();
  // Baris yang lebih tua dari jendela kerja (mis. bot sempat mati) divonis sekaligus supaya tidak menggantung.
  db.prepare("UPDATE cepat_deteksi SET tanpa_alert = 1, cocok_pada = ? WHERE waktu_alert IS NULL AND tanpa_alert = 0 AND waktu_blok IS NOT NULL AND waktu_blok <= ?")
    .run(now, now - 6 * 3600_000);
  const rows = db.prepare(
    `SELECT id, handle, token, waktu_blok, harga_45s FROM cepat_deteksi
      WHERE waktu_alert IS NULL AND tanpa_alert = 0 AND waktu_blok IS NOT NULL AND waktu_blok > ?
      ORDER BY waktu_blok LIMIT 500`,
  ).all(now - 6 * 3600_000) as Array<{ id: number; handle: string | null; token: string; waktu_blok: number; harga_45s: number | null }>;
  if (rows.length === 0) return 0;
  const qAlert = db.prepare("SELECT pada, harga FROM kol_alert WHERE arah = 'beli' AND lower(ca) = lower(?) AND lower(handle) = lower(?) AND pada BETWEEN ? AND ?");
  const qSnap = db.prepare("SELECT price_usd p FROM token_snapshots WHERE token_id = (SELECT id FROM tokens WHERE chain = 'solana' AND lower(address) = lower(?)) AND ts >= ? AND price_usd > 0 ORDER BY ts LIMIT 1");
  const upd = db.prepare("UPDATE cepat_deteksi SET waktu_alert = ?, delta_alert_ms = ?, harga_alert = ?, harga_45s = ?, cocok_pada = ?, tanpa_alert = ? WHERE id = ?");
  let n = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const alerts = r.handle
        ? (qAlert.all(r.token, r.handle, r.waktu_blok - SEBELUM_ALERT_MS, r.waktu_blok + SESUDAH_ALERT_MS) as Array<{ pada: number; harga: number | null }>)
        : [];
      const c = cocokkanAlert(r.waktu_blok, alerts);
      const h45 = (qSnap.get(r.token, r.waktu_blok + 45_000) as { p: number } | undefined)?.p ?? null;
      const lewat = c.waktuAlert === null && now - r.waktu_blok > JENDELA_COCOK_MS;
      // belum ada alert, belum kedaluwarsa, dan harga 45 dtk tidak berubah → tidak ada yang perlu ditulis
      if (c.waktuAlert === null && !lewat && (h45 === null || h45 === r.harga_45s)) continue;
      upd.run(c.waktuAlert, c.deltaMs, c.hargaAlert, h45, now, lewat ? 1 : 0, r.id);
      if (c.waktuAlert !== null || lewat) n++;
    }
  });
  tx();
  return n;
}

// ───────────────────────────────── 7. tick utama + ringkasan

export async function pantauCepatWalletTick(): Promise<void> {
  const cfg = getConfig().cepat;
  if (!cfg.aktif || !cfg.chains.includes("solana")) { tutupSoket(); return; }
  const wallets = daftarWalletCepat(cfg.maksWallet, cfg.handleTambahan);
  if (wallets.length === 0) {
    if (Date.now() - Number(kvGet("cepat_log_nowallet") ?? 0) > 3_600_000) {
      kvSet("cepat_log_nowallet", String(Date.now()));
      logger.warn("cepat: belum ada wallet Solana KOL yang cocok (fomo_wallet × trader_inti) — jalur cepat tidur");
    }
    tutupSoket();
    return;
  }
  pastikanSoket(wallets);
  try { cocokkanDeteksiTick(); } catch (err) { logger.debug({ err: String(err) }, "cepat: pencocokan alert gagal"); }
  await Promise.resolve();
}

/** Satu baris untuk laporan PM: n deteksi, median Δ alert, % deteksi tanpa alert. */
export function ringkasCepat(jam = 24, now = Date.now()): string | null {
  const db = getDb();
  const ada = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cepat_deteksi'").get();
  if (!ada) return null;
  const sejak = now - jam * 3600_000;
  const rows = db.prepare("SELECT delta_alert_ms d, waktu_alert wa, tanpa_alert ta, waktu_blok wb, waktu_deteksi wd FROM cepat_deteksi WHERE waktu_deteksi >= ? AND (handle IS NULL OR handle NOT LIKE 'dompet:%')").all(sejak) as Array<{ d: number | null; wa: number | null; ta: number; wb: number | null; wd: number }>;
  if (rows.length === 0) return `⚡ Jalur cepat: 0 deteksi ${jam} jam (wallet ${daftarWalletCepat(getConfig().cepat.maksWallet, getConfig().cepat.handleTambahan).length})`;
  const med = (a: number[]): number | null => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
  const dAlert = med(rows.filter((r) => r.d !== null).map((r) => Math.round(r.d! / 1000)));
  const dKita = med(rows.filter((r) => r.wb !== null).map((r) => Math.round((r.wd - r.wb!) / 1000)));
  const selesai = rows.filter((r) => r.wa !== null || r.ta === 1).length;
  const tanpa = rows.filter((r) => r.ta === 1).length;
  return `⚡ Jalur cepat (bayangan): ${rows.length} deteksi ${jam} jam · Δ blok→alert median ${dAlert === null ? "?" : dAlert} dtk · Δ blok→kita ${dKita === null ? "?" : dKita} dtk · tanpa alert ${selesai ? Math.round((100 * tanpa) / selesai) : 0} % (${tanpa}/${selesai} selesai)`;
}

/** Dipanggil saat proses berhenti/diuji: tutup soket supaya tidak ada handle menggantung. */
export function hentikanCepat(): void {
  tutupSoket();
  antrean.length = 0;
}
