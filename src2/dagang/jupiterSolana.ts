// ============================================================================
// JUPITER SOLANA — lapisan eksekusi swap tingkat rendah (24 Sep 2026, izin pemilik "saya ijinkan").
//
// Kenapa: GMGN memotong 1 %/kaki + ±$0,08/tx (putaran $10 ≈ 3,6 %). Jupiter hanya fee AMM (sudah di dalam quote) + fee
// jaringan/prioritas (dibatasi config). Integrasi ke live conviction ada di src2/dagang/eksekutorJupiter.ts; modul ini TANPA DB.
//
//   quote()            GET  lite-api.jup.ag/swap/v1/quote (tanpa kunci API), divalidasi (mint/jumlah sesuai permintaan)
//   bangunSwap()       POST lite-api.jup.ag/swap/v1/swap → VersionedTransaction; fee payer WAJIB = pubkey kita,
//                      biaya prioritas dibatasi maksPrioritasLamports (ditolak bila Jupiter melaporkan lebih)
//   muatKeypair()      Keypair dari FILE kunci milik pemilik (array JSON 64 byte, format solana-keygen). Kode ini TIDAK PERNAH
//                      membuat, mengisi, mencetak, atau melog kunci. Linux: izin file harus 600 (mode & 0o077 = 0) → selain itu ditolak.
//   tandatangani()     tanda tangan lokal → signature (base58) DIKETAHUI SEBELUM kirim (dipakai untuk idempotensi & pemulihan)
//   kirimDanKonfirmasi sendRawTransaction (skipPreflight false) → confirmTransaction(blockhash, lastValidBlockHeight) dengan batas waktu
//                      → SUKSES | GAGAL (pasti tidak/ gagal mendarat) | PERLU_CEK (status tidak pasti — JANGAN kirim ulang)
//   bacaTransaksi() + hitungIsi()  isi NYATA dari getTransaction: delta token (pre/postTokenBalances milik pubkey) & delta SOL
//   simulasi()         simulateTransaction TANPA mengirim (sigVerify false) — uji pertama di server tanpa uang bergerak
//
// @solana/web3.js dimuat MALAS (import dinamis) supaya bot yang tidak memakai Jupiter tidak memuatnya. Koneksi RPC = URL pertama
// fomoWallet.rpc.solana (Helius) → cadangan publik; URL (ber-api-key) tidak pernah dicetak. Uji mengganti koneksi & fetch.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import type { Keypair, VersionedTransaction } from "@solana/web3.js";
import { getConfig, ROOT_DIR } from "../config.js";
import { urlRpcSolana, WSOL } from "./solanaRpc.js";

export const JUP_SWAP_API = "https://lite-api.jup.ag/swap/v1";
export const WSOL_MINT = WSOL;
export const LAMPORT_PER_SOL = 1_000_000_000;

export type ModeEksekutorCv = "gmgn" | "jupiter" | "jupiter-simulasi";
export interface ConfigJupiter { fileKunci: string; pubkeySimulasi: string | null; slippageBps: number; maksPrioritasLamports: number; batasWaktuKonfirmasiDetik: number }
const JUP_BAWAAN: ConfigJupiter = { fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 };

/** Config Jupiter live conviction (gmgnTrade.cv.jupiter) dengan nilai bawaan untuk field yang tidak ada. */
export function configJupiter(): ConfigJupiter {
  const j = (getConfig().gmgnTrade.cv as { jupiter?: Partial<ConfigJupiter> }).jupiter ?? {};
  return { ...JUP_BAWAAN, ...j };
}
/** Mode eksekutor live conviction; field tidak ada = "gmgn" (perilaku lama). */
export function modeEksekutorCv(): ModeEksekutorCv {
  return (getConfig().gmgnTrade.cv as { eksekutor?: ModeEksekutorCv }).eksekutor ?? "gmgn";
}

// ---------------------------------------------------------------------------
// Koneksi RPC (diganti uji)
// ---------------------------------------------------------------------------
export interface SaldoTokenTxJup { accountIndex?: number; mint: string; owner?: string; uiTokenAmount?: { amount?: string } }
/** Bentuk minimal hasil getTransaction yang dipakai (web3.js VersionedTransactionResponse cocok secara struktural). */
export interface TxRespon {
  slot?: number;
  blockTime?: number | null;
  meta: { err: unknown; fee: number; preBalances: number[]; postBalances: number[]; preTokenBalances?: SaldoTokenTxJup[] | null; postTokenBalances?: SaldoTokenTxJup[] | null } | null;
  transaction: { message: { staticAccountKeys?: Array<{ toString(): string }>; accountKeys?: Array<{ toString(): string }> } };
}
export interface KoneksiSol {
  sendRawTransaction(raw: Uint8Array, opsi: { skipPreflight: boolean; maxRetries?: number; preflightCommitment?: "confirmed" }): Promise<string>;
  confirmTransaction(strategi: { signature: string; blockhash: string; lastValidBlockHeight: number }, commitment: "confirmed"): Promise<{ value: { err: unknown } }>;
  getTransaction(signature: string, opsi: { commitment: "confirmed"; maxSupportedTransactionVersion: 0 }): Promise<TxRespon | null>;
  simulateTransaction(tx: VersionedTransaction, opsi: { sigVerify: false; replaceRecentBlockhash: true; commitment: "confirmed" }): Promise<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>;
  getBlockHeight(commitment: "confirmed"): Promise<number>;
}

let koneksiUji: KoneksiSol | null = null;
let koneksiAsli: KoneksiSol | null = null;
/** UJI SAJA: ganti koneksi RPC (null = kembali ke asli). */
export function _pakaiKoneksiUntukUji(k: KoneksiSol | null): void { koneksiUji = k; }

export async function koneksi(): Promise<KoneksiSol> {
  if (koneksiUji) return koneksiUji;
  if (koneksiAsli) return koneksiAsli;
  const { Connection } = await import("@solana/web3.js");
  const url = urlRpcSolana()[0];
  if (!url) throw new Error("RPC Solana tidak dikonfigurasi");
  const c = new Connection(url, { commitment: "confirmed" });
  koneksiAsli = {
    sendRawTransaction: (raw, o) => c.sendRawTransaction(raw, o),
    confirmTransaction: (s, cm) => c.confirmTransaction(s, cm),
    getTransaction: (sig, o) => c.getTransaction(sig, o) as unknown as Promise<TxRespon | null>,
    simulateTransaction: (tx, o) => c.simulateTransaction(tx, o) as unknown as Promise<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>,
    getBlockHeight: (cm) => c.getBlockHeight(cm),
  };
  return koneksiAsli;
}

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Base58 (hanya pengodean signature publik; bukan kripto)
// ---------------------------------------------------------------------------
const ABJAD58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function keBase58(b: Uint8Array): string {
  let n = 0n;
  for (const x of b) n = n * 256n + BigInt(x);
  let s = "";
  while (n > 0n) { s = ABJAD58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x !== 0) break; s = "1" + s; }
  return s;
}

// ---------------------------------------------------------------------------
// Kunci
// ---------------------------------------------------------------------------
/** Izin file kunci: null = aman; teks = alasan tolak. Windows tidak memakai bit mode POSIX → tidak diperiksa. */
export function periksaIzinKunci(mode: number, platform: string): string | null {
  if (platform === "win32") return null;
  if ((mode & 0o077) !== 0) return `izin file kunci terlalu longgar (mode ${(mode & 0o777).toString(8).padStart(3, "0")}); jalankan: chmod 600 <file> (hanya pemilik yang boleh membaca)`;
  return null;
}

export function jalurFileKunci(rel: string): string {
  return path.isAbsolute(rel) ? rel : path.join(ROOT_DIR, rel);
}

/**
 * Keypair dari file kunci pemilik. Melempar Error dengan pesan jelas (TANPA isi file) bila file tidak ada, bukan file biasa,
 * izin terlalu longgar (Linux/macOS), atau format tidak sah. Salinan byte rahasia sementara dinolkan sesudah dipakai.
 */
export async function muatKeypair(file: string, opsi: { platform?: string } = {}): Promise<Keypair> {
  const p = jalurFileKunci(file);
  if (!fs.existsSync(p)) throw new Error(`file kunci Jupiter tidak ada: ${p} — pemilik harus menaruh file kunci (format solana-keygen, chmod 600); kode tidak membuat kunci`);
  const st = fs.statSync(p);
  if (!st.isFile()) throw new Error(`file kunci Jupiter bukan file biasa: ${p}`);
  const izin = periksaIzinKunci(st.mode, opsi.platform ?? process.platform);
  if (izin) throw new Error(`${izin} — ${p}`);
  let byte: Uint8Array | null = null;
  try {
    const arr = JSON.parse(fs.readFileSync(p, "utf8")) as unknown;
    if (!Array.isArray(arr) || arr.length !== 64 || !arr.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)) throw new Error("format");
    byte = Uint8Array.from(arr as number[]);
    arr.fill(0);
    const { Keypair } = await import("@solana/web3.js");
    return Keypair.fromSecretKey(byte);
  } catch {
    // pesan galat asli bisa memuat potongan isi file → diganti pesan umum
    throw new Error(`format file kunci Jupiter tidak sah (harus array JSON 64 angka 0–255 seperti keluaran solana-keygen): ${p}`);
  } finally {
    byte?.fill(0);
  }
}

/** Pubkey (base58) yang valid, atau Error. */
export async function validasiPubkey(pk: string): Promise<string> {
  const { PublicKey } = await import("@solana/web3.js");
  try { return new PublicKey(pk.trim()).toBase58(); } catch { throw new Error(`pubkey tidak sah: ${pk.slice(0, 12)}…`); }
}

/** Pubkey untuk SIMULASI: config jupiter.pubkeySimulasi bila diisi, selain itu dari file kunci (hanya pubkey yang keluar). */
export async function pubkeyUntukSimulasi(): Promise<string> {
  const c = configJupiter();
  if (c.pubkeySimulasi && c.pubkeySimulasi.trim()) return validasiPubkey(c.pubkeySimulasi);
  return (await muatKeypair(c.fileKunci)).publicKey.toBase58();
}

// ---------------------------------------------------------------------------
// Quote & swap
// ---------------------------------------------------------------------------
export interface QuoteJupiter {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: Array<{ swapInfo?: { label?: string; ammKey?: string }; percent?: number }>;
  [k: string]: unknown;
}

async function bacaGalatHttp(r: Response): Promise<string> {
  const badan = await r.text().catch(() => "");
  let kode = "";
  try { const j = JSON.parse(badan) as { errorCode?: string; error?: string }; kode = j.errorCode ?? j.error ?? ""; } catch { kode = badan.slice(0, 80); }
  return `HTTP ${r.status}${kode ? ` ${String(kode).slice(0, 100)}` : ""}`;
}

/** Quote ExactIn Jupiter. amountRaw = satuan terkecil mint masuk. Melempar Error bila tanpa rute / jawaban tidak sesuai permintaan. */
export async function quote(inputMint: string, outputMint: string, amountRaw: string | bigint, slippageBps: number): Promise<QuoteJupiter> {
  const jumlah = BigInt(amountRaw);
  if (jumlah <= 0n) throw new Error("quote: jumlah masuk harus > 0");
  const url = `${JUP_SWAP_API}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${jumlah.toString()}&slippageBps=${Math.round(slippageBps)}&swapMode=ExactIn`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`quote Jupiter gagal: ${await bacaGalatHttp(r)}`);
  const q = (await r.json()) as QuoteJupiter;
  if (q.inputMint !== inputMint || q.outputMint !== outputMint) throw new Error("quote Jupiter: mint jawaban tidak sesuai permintaan");
  if (String(q.inAmount) !== jumlah.toString()) throw new Error(`quote Jupiter: jumlah masuk ${q.inAmount} ≠ diminta ${jumlah}`);
  if (!/^\d+$/.test(String(q.outAmount ?? "")) || BigInt(q.outAmount) <= 0n) throw new Error("quote Jupiter: tanpa rute (outAmount 0)");
  return q;
}

export interface HasilBangun { tx: VersionedTransaction; blockhash: string; lastValidBlockHeight: number; prioritasLamports: number | null }

/** POST /swap → VersionedTransaction untuk pubkey. Fee payer diverifikasi = pubkey; prioritas dibatasi maksPrioritasLamports. */
export async function bangunSwap(q: QuoteJupiter, pubkey: string, maksPrioritasLamports: number): Promise<HasilBangun> {
  const body = {
    quoteResponse: q,
    userPublicKey: pubkey,
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: Math.max(0, Math.floor(maksPrioritasLamports)), priorityLevel: "high" } },
  };
  const r = await fetch(`${JUP_SWAP_API}/swap`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`swap Jupiter gagal: ${await bacaGalatHttp(r)}`);
  const j = (await r.json()) as { swapTransaction?: string; lastValidBlockHeight?: number; prioritizationFeeLamports?: number; simulationError?: unknown };
  if (!j.swapTransaction) throw new Error("swap Jupiter: swapTransaction kosong");
  if (j.simulationError) throw new Error(`swap Jupiter: simulasi Jupiter gagal (${JSON.stringify(j.simulationError).slice(0, 160)})`);
  const prioritas = typeof j.prioritizationFeeLamports === "number" ? j.prioritizationFeeLamports : null;
  if (prioritas !== null && prioritas > maksPrioritasLamports) throw new Error(`swap Jupiter: biaya prioritas ${prioritas} lamport > batas ${maksPrioritasLamports}`);
  const { VersionedTransaction } = await import("@solana/web3.js");
  const tx = VersionedTransaction.deserialize(Buffer.from(j.swapTransaction, "base64"));
  const payer = tx.message.staticAccountKeys[0]?.toBase58();
  if (payer !== pubkey) throw new Error(`swap Jupiter: fee payer transaksi (${payer?.slice(0, 8) ?? "?"}…) bukan wallet kita — DITOLAK`);
  const lvbh = Number(j.lastValidBlockHeight);
  if (!Number.isFinite(lvbh) || lvbh <= 0) throw new Error("swap Jupiter: lastValidBlockHeight tidak ada");
  return { tx, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: lvbh, prioritasLamports: prioritas };
}

/** Tanda tangan lokal; signature (base58) = id transaksi, diketahui sebelum dikirim. */
export function tandatangani(tx: VersionedTransaction, kp: Keypair): string {
  if (tx.message.staticAccountKeys[0]?.toBase58() !== kp.publicKey.toBase58()) throw new Error("tanda tangan ditolak: fee payer bukan pemilik kunci");
  tx.sign([kp]);
  const sig = tx.signatures[0];
  if (!sig || sig.every((x) => x === 0)) throw new Error("tanda tangan gagal");
  return keBase58(sig);
}

// ---------------------------------------------------------------------------
// Kirim, konfirmasi, baca isi
// ---------------------------------------------------------------------------
export type StatusKirim = "SUKSES" | "GAGAL" | "PERLU_CEK";
export interface HasilKirim { status: StatusKirim; pesan: string; tx: TxRespon | null }

/**
 * Kirim transaksi bertanda tangan & tunggu konfirmasi ≤ batasMs. Preflight menolak (simulasi gagal) → GAGAL (tidak terkirim).
 * Galat jaringan saat kirim / batas waktu / status tak terbaca → PERLU_CEK (JANGAN kirim ulang; pulihkan dari signature).
 * Blockhash kedaluwarsa & signature tidak ditemukan → GAGAL (transaksi tidak mungkin mendarat lagi).
 */
export async function kirimDanKonfirmasi(tx: VersionedTransaction, signature: string, blockhash: string, lastValidBlockHeight: number, batasMs: number): Promise<HasilKirim> {
  const k = await koneksi();
  try {
    const s = await k.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3, preflightCommitment: "confirmed" });
    if (s !== signature) return { status: "PERLU_CEK", pesan: `RPC mengembalikan signature lain (${s.slice(0, 12)}…)`, tx: null };
  } catch (err) {
    const m = String(err);
    if (/simulation failed|preflight|blockhash not found|insufficient/i.test(m)) return { status: "GAGAL", pesan: `ditolak sebelum terkirim: ${m.slice(0, 200)}`, tx: null };
    return { status: "PERLU_CEK", pesan: `galat saat kirim (status tidak pasti): ${m.slice(0, 200)}`, tx: null };
  }
  let waktuHabis: ReturnType<typeof setTimeout> | undefined;
  const batas = new Promise<"batas">((r) => { waktuHabis = setTimeout(() => r("batas"), batasMs); });
  try {
    const hasil = await Promise.race([k.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed"), batas]);
    if (hasil === "batas") return { status: "PERLU_CEK", pesan: `konfirmasi melewati batas ${Math.round(batasMs / 1000)} dtk`, tx: null };
    if (hasil.value.err) return { status: "GAGAL", pesan: `transaksi gagal di jaringan: ${JSON.stringify(hasil.value.err).slice(0, 160)}`, tx: null };
  } catch (err) {
    // mis. TransactionExpiredBlockheightExceededError → tanyakan langsung
    const st = await statusSignature(signature, lastValidBlockHeight);
    if (st.status !== "PERLU_CEK") return st;
    return { status: "PERLU_CEK", pesan: `konfirmasi galat: ${String(err).slice(0, 160)}`, tx: null };
  } finally {
    if (waktuHabis) clearTimeout(waktuHabis);
  }
  const t = await bacaTransaksi(signature);
  if (!t) return { status: "PERLU_CEK", pesan: "terkonfirmasi tetapi isi transaksi belum terbaca", tx: null };
  if (t.meta?.err) return { status: "GAGAL", pesan: `transaksi gagal di jaringan: ${JSON.stringify(t.meta.err).slice(0, 160)}`, tx: t };
  return { status: "SUKSES", pesan: "terkonfirmasi", tx: t };
}

/** getTransaction dengan beberapa percobaan (node RPC bisa tertinggal sesaat sesudah konfirmasi). */
export async function bacaTransaksi(signature: string, percobaan = 4, jedaMs = 1_500): Promise<TxRespon | null> {
  const k = await koneksi();
  for (let i = 0; i < percobaan; i++) {
    try {
      const t = await k.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      if (t?.meta) return t;
    } catch { /* coba lagi */ }
    if (i < percobaan - 1) await tidur(jedaMs);
  }
  return null;
}

/**
 * Status pasti satu signature untuk pemulihan: ditemukan → SUKSES/GAGAL menurut meta.err; tidak ditemukan & tinggi blok sudah
 * melewati lastValidBlockHeight → GAGAL (tidak mungkin mendarat); selain itu PERLU_CEK (tunggu).
 */
export async function statusSignature(signature: string, lastValidBlockHeight: number | null): Promise<HasilKirim> {
  const t = await bacaTransaksi(signature, 1, 0);
  if (t?.meta) return t.meta.err ? { status: "GAGAL", pesan: "transaksi gagal di jaringan", tx: t } : { status: "SUKSES", pesan: "ditemukan on-chain", tx: t };
  if (lastValidBlockHeight !== null) {
    try {
      const bh = await (await koneksi()).getBlockHeight("confirmed");
      if (bh > lastValidBlockHeight + 5) {
        // periksa sekali lagi sesudah yakin kedaluwarsa (hindari balapan dengan node yang tertinggal)
        const t2 = await bacaTransaksi(signature, 2, 1_000);
        if (t2?.meta) return t2.meta.err ? { status: "GAGAL", pesan: "transaksi gagal di jaringan", tx: t2 } : { status: "SUKSES", pesan: "ditemukan on-chain", tx: t2 };
        return { status: "GAGAL", pesan: `blockhash kedaluwarsa (tinggi ${bh} > ${lastValidBlockHeight}) dan signature tidak ada on-chain — tidak mendarat`, tx: null };
      }
    } catch { /* tetap PERLU_CEK */ }
  }
  return { status: "PERLU_CEK", pesan: "belum ditemukan on-chain", tx: null };
}

export interface IsiTx {
  gagal: boolean;
  /** biaya jaringan + prioritas (lamport) */
  fee: bigint;
  /** perubahan lamport akun wallet (sudah termasuk fee & sewa akun) */
  lamportDelta: bigint;
  /** perubahan saldo wSOL milik wallet (biasanya 0: wrap/unwrap dalam tx yang sama) */
  wsolDelta: bigint;
  /** perubahan saldo token mint milik wallet (satuan mentah): positif = masuk (beli), negatif = keluar (jual) */
  tokenDelta: bigint;
}

/** FUNGSI MURNI: isi nyata transaksi untuk wallet & mint dari pre/post balances. */
export function hitungIsi(t: TxRespon, pubkey: string, mint: string): IsiTx {
  const meta = t.meta;
  if (!meta) throw new Error("transaksi tanpa meta");
  const kunci = (t.transaction.message.staticAccountKeys ?? t.transaction.message.accountKeys ?? []).map((x) => x.toString());
  const idx = kunci.indexOf(pubkey);
  const lamportDelta = idx >= 0 && meta.preBalances[idx] !== undefined && meta.postBalances[idx] !== undefined ? BigInt(meta.postBalances[idx]!) - BigInt(meta.preBalances[idx]!) : 0n;
  const jumlah = (arr: SaldoTokenTxJup[] | null | undefined, m: string): bigint => {
    let s = 0n;
    for (const b of arr ?? []) {
      if (b.mint !== m || b.owner !== pubkey) continue;
      const a = b.uiTokenAmount?.amount;
      if (a && /^\d+$/.test(a)) s += BigInt(a);
    }
    return s;
  };
  return {
    gagal: meta.err !== null && meta.err !== undefined,
    fee: BigInt(meta.fee ?? 0),
    lamportDelta,
    wsolDelta: mint === WSOL_MINT ? 0n : jumlah(meta.postTokenBalances, WSOL_MINT) - jumlah(meta.preTokenBalances, WSOL_MINT),
    tokenDelta: jumlah(meta.postTokenBalances, mint) - jumlah(meta.preTokenBalances, mint),
  };
}
/** SOL keluar untuk BELI (swap + sewa akun token; TANPA fee) dan SOL masuk kotor untuk JUAL (sebelum fee), dalam lamport. */
export function solKeluarBeli(i: IsiTx): bigint { const v = -(i.lamportDelta + i.wsolDelta) - i.fee; return v > 0n ? v : 0n; }
export function solMasukJual(i: IsiTx): bigint { const v = i.lamportDelta + i.wsolDelta + i.fee; return v > 0n ? v : 0n; }

// ---------------------------------------------------------------------------
// Simulasi (tanpa kirim)
// ---------------------------------------------------------------------------
export interface HasilSimulasi { ok: boolean; err: string | null; unit: number | null; log: string[] }
export async function simulasi(tx: VersionedTransaction): Promise<HasilSimulasi> {
  const r = await (await koneksi()).simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  const log = (r.value.logs ?? []).slice(-12);
  return { ok: !r.value.err, err: r.value.err ? JSON.stringify(r.value.err).slice(0, 200) : null, unit: r.value.unitsConsumed ?? null, log };
}
