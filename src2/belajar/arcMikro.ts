// ARC MIKRO — kartu sinyal "token Arc mikro yang masih baru, tidak rug, dan sudah dibeli wallet kelas A/B".
//
// Perintah user 17 Sep 2026: "aku perlu signal chain arc yang di bawah 8k yang masih baru dan tidak rug. dan ada
// wallet kualitas A atau B di dalamnya. usia masih di bawah 40 menit. kirim ke signal."
//
// KARTU SAJA. Tidak membuka posisi paper maupun live; user trading manual dari kartu di penerima sinyal.
//
// Alur satu tick:
//   1. Kandidat dari DB radar (arc_pool + arc_pool_5m, diisi arcRadar.ts) — GRATIS, tanpa RPC:
//      pool V4 dengan blok_lahir dari event Initialize (umur sungguhan; pool V3/V2 hanya punya "pertama terlihat",
//      jadi umurnya palsu dan tidak boleh dipakai), umur < umurMaksMenit, harga & supply terbaca, MC < mcapMaksUsd,
//      sudah ada beli & volume minimal supaya kuota RPC tidak habis untuk pool sepi.
//   2. Satu eth_getLogs Swap V4 pool itu sejak lahir → fee pool sungguhan, likuiditas sisi USDC, jumlah beli/jual
//      sukses, ukuran & menit tiap pembelian, dan hash tx pembeli. Satu panggilan, banyak fakta.
//   3. Saringan anti-rug yang BISA diukur; yang tidak ada datanya ditulis "belum diketahui", bukan dianggap lolos.
//   4. Resolusi tx → `from` (pemilik sebenarnya; lawan di log sering router) lalu kelas A/B (arcKelasWallet.ts).
//      Tanpa satu pun wallet A/B → berhenti, tidak ada kartu, kuota holder/deployer tidak dipakai.
//   5. Holder puncak & deployer (satu eth_getLogs Transfer + satu eth_getTransactionByHash), lalu kartu.
//
// Pagu RPC Arc publik: pemindaian diserialkan dengan jeda arcMikro.jedaRpcMs dan dibatasi maksPoolPerTick pool
// per tick — default ±0,7 panggilan/detik, di bawah batas "±1 req/dtk" yang disepakati untuk modul Arc.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { notifyArc, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";
import { barisPeluncur, nilaiPeluncurPool, tolakPeluncurHitam } from "./arcPeluncur.js";
import { hargaDariSqrt } from "./arcRadar.js";
import { kelasWallet, petaKelasWalletArc, rekamWallet, type RekamWalletArc } from "./arcKelasWallet.js";

const RPC = "https://rpc.mainnet.arc.io";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const NOL = "0x0000000000000000000000000000000000000000";
const USDC_SISTEM_NATIVE = "0xfffffffffffffffffffffffffffffffffffffffe";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const DETIK_PER_BLOK = 0.5;

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usdTeks = (n: number | null | undefined): string => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "?";
  const t = Math.abs(n);
  const inti = t >= 1e6 ? `$${(t / 1e6).toFixed(2)}jt` : t >= 1000 ? `$${(t / 1000).toFixed(1)}k` : t >= 1 ? `$${Math.round(t)}` : `$${t.toFixed(2)}`;
  return n < 0 ? `−${inti}` : inti;
};
const alamatDari = (word: string | undefined) => (word ? ("0x" + word.slice(-40)).toLowerCase() : "");
const wordKe = (data: string, i: number) => data.replace(/^0x/, "").slice(i * 64, (i + 1) * 64);
const uint = (w: string) => (w ? BigInt("0x" + w) : 0n);
const int = (w: string) => { const b = uint(w); return b >= 1n << 255n ? b - (1n << 256n) : b; };

export interface LogRpc { address: string; topics: string[]; data: string; transactionHash: string; blockNumber: string }

// ---------------------------------------------------------------------------------------------------------
// RPC: serial + jeda + percobaan ulang saat rate limit (aturan sama dengan arcRadar/arcTrader)
// ---------------------------------------------------------------------------------------------------------
let terakhirRpc = 0;
let panggilanTick = 0;

async function rpc<T>(method: string, params: unknown[], percobaan = 0): Promise<T> {
  const jeda = getConfig().arcMikro.jedaRpcMs - (Date.now() - terakhirRpc);
  if (jeda > 0) await tidur(jeda);
  terakhirRpc = Date.now();
  panggilanTick++;
  let j: { result?: T; error?: { message?: string } };
  try {
    const r = await fetch(RPC, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30_000),
    });
    j = (await r.json()) as typeof j;
  } catch (err) {
    if (percobaan < 2) { await tidur(1200 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw err;
  }
  if (j.error) {
    const pesan = j.error.message ?? "rpc error";
    if (/rate limit|internal error|timeout|busy/i.test(pesan) && percobaan < 4) { await tidur(1800 * (percobaan + 1)); return rpc<T>(method, params, percobaan + 1); }
    throw new Error(pesan);
  }
  return j.result as T;
}

async function getLogs(filter: { address?: string; topics: (string | null)[] }, dari: number, sampai: number): Promise<LogRpc[]> {
  if (sampai < dari) return [];
  try {
    return await rpc<LogRpc[]>("eth_getLogs", [{ ...filter, fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16) }]);
  } catch (e) {
    if (!/max results|range too large/i.test(String(e)) || sampai - dari < 1) throw e;
    const tengah = Math.floor((dari + sampai) / 2);
    return [...(await getLogs(filter, dari, tengah)), ...(await getLogs(filter, tengah + 1, sampai))];
  }
}

// ---------------------------------------------------------------------------------------------------------
// 1) Kandidat dari DB (murni, tanpa jaringan)
// ---------------------------------------------------------------------------------------------------------
export interface OpsiKandidat {
  umurMaksMenit: number; mcapMaksUsd: number; minBeliTeramati: number; minVolUsd: number;
}

export interface KandidatMikro {
  poolId: string; token: string; simbol: string | null; nama: string | null;
  supply: number; tokenDec: number; usdcSisi: 0 | 1; usdcDec: number;
  blokLahir: number; padaLahir: number; umurMenit: number;
  harga: number; mcUsd: number;
  nBeliEmber: number; nJualEmber: number; volUsd: number;
}

/**
 * Pool Arc yang layak diperiksa lebih jauh. Semua syarat di sini dinilai dari data yang sudah tersimpan
 * (tanpa satu pun panggilan RPC) supaya kuota hanya dipakai untuk pool yang benar-benar mungkin jadi kartu.
 */
export function kandidatMikro(db: Database.Database, kini: number, opsi: OpsiKandidat): KandidatMikro[] {
  const rows = db.prepare(
    `SELECT p.id, p.token, p.simbol, p.nama, p.supply, p.token_dec, p.usdc_sisi, p.usdc_dec, p.blok_lahir, p.pada_lahir,
            SUM(e.n_beli) n_beli, SUM(e.n_jual) n_jual, SUM(e.vol_usd) vol
       FROM arc_pool p JOIN arc_pool_5m e ON e.pool_id = p.id
      WHERE p.pada_lahir > ? AND p.jenis = 'v4' AND p.blok_lahir IS NOT NULL
        AND p.token IS NOT NULL AND p.token_dec IS NOT NULL AND p.supply IS NOT NULL
        AND p.usdc_sisi IS NOT NULL AND p.usdc_dec IS NOT NULL
      GROUP BY p.id`,
  ).all(kini - opsi.umurMaksMenit * 60e3) as Array<{
    id: string; token: string; simbol: string | null; nama: string | null; supply: number; token_dec: number;
    usdc_sisi: number; usdc_dec: number; blok_lahir: number; pada_lahir: number; n_beli: number; n_jual: number; vol: number;
  }>;
  const hargaQ = db.prepare("SELECT harga_tutup FROM arc_pool_5m WHERE pool_id = ? AND harga_tutup IS NOT NULL ORDER BY ember DESC LIMIT 1");
  const out: KandidatMikro[] = [];
  for (const r of rows) {
    if (r.supply <= 0) continue;
    if (r.n_beli < opsi.minBeliTeramati || r.vol < opsi.minVolUsd) continue;
    const h = hargaQ.get(r.id) as { harga_tutup: number } | undefined;
    // harga tak masuk akal (desimal salah / pool rusak) tidak boleh jadi MC — aturan sama dengan statTokenArc
    if (!h || !(h.harga_tutup > 1e-15) || h.harga_tutup > 1e9) continue;
    const mc = h.harga_tutup * r.supply;
    if (!Number.isFinite(mc) || mc <= 0 || mc >= opsi.mcapMaksUsd) continue;
    out.push({
      poolId: r.id, token: r.token, simbol: r.simbol, nama: r.nama, supply: r.supply, tokenDec: r.token_dec,
      usdcSisi: (r.usdc_sisi === 0 ? 0 : 1), usdcDec: r.usdc_dec, blokLahir: r.blok_lahir, padaLahir: r.pada_lahir,
      umurMenit: (kini - r.pada_lahir) / 60e3, harga: h.harga_tutup, mcUsd: mc,
      nBeliEmber: r.n_beli, nJualEmber: r.n_jual, volUsd: r.vol,
    });
  }
  // yang paling ramai lebih dulu: kuota RPC terbatas, pool sepi boleh menunggu tick berikutnya
  out.sort((a, b) => b.volUsd - a.volUsd);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// 2) Fakta pool dari satu eth_getLogs Swap V4
// ---------------------------------------------------------------------------------------------------------
export interface SwapMikro { tx: string; blok: number; usd: number; beli: boolean; menitKe: number }

export interface FaktaPool {
  feePct: number | null;        // fee LP pool (word 5 event Swap V4)
  liqUsd: number | null;        // perkiraan sisi USDC dari likuiditas pool (word 3) & sqrtPrice (word 2)
  harga: number | null;
  nBeli: number; nJual: number;
  swap: SwapMikro[];
}

/** Baca event Swap V4 satu pool menjadi fakta. Murni: log mentah masuk, angka keluar (diuji tanpa jaringan). */
export function bacaSwapPool(logs: LogRpc[], k: KandidatMikro, blokAkhir: number, kini: number): FaktaPool {
  let feePct: number | null = null, liqUsd: number | null = null, harga: number | null = null;
  let nBeli = 0, nJual = 0;
  const swap: SwapMikro[] = [];
  for (const l of logs) {
    const a0 = int(wordKe(l.data, 0)), a1 = int(wordKe(l.data, 1));
    const sp = uint(wordKe(l.data, 2));
    const L = uint(wordKe(l.data, 3));
    const fee = Number(uint(wordKe(l.data, 5)));
    const blok = Number(l.blockNumber);
    const usdcAmt = k.usdcSisi === 0 ? a0 : a1;
    if (usdcAmt === 0n) continue;
    const usd = Math.abs(Number(usdcAmt)) / 10 ** k.usdcDec;
    const beli = usdcAmt < 0n; // V4: delta dari sisi pemanggil — USDC negatif = pemanggil membayar USDC = BELI
    if (beli) nBeli++; else nJual++;
    swap.push({ tx: l.transactionHash, blok, usd, beli, menitKe: Math.max(0, ((blok - k.blokLahir) * DETIK_PER_BLOK) / 60) });
    if (Number.isFinite(fee) && fee >= 0 && fee <= 1_000_000) feePct = fee / 10_000;
    const h = hargaDariSqrt(sp, k.usdcSisi, k.usdcDec, k.tokenDec);
    if (h !== null) harga = h;
    if (sp > 0n && L > 0n) {
      const s = Number(sp) / 2 ** 96;
      // sisi USDC dari likuiditas: USDC = currency1 → L × s ; USDC = currency0 → L ÷ s (satuan mentah)
      const mentah = k.usdcSisi === 1 ? Number(L) * s : Number(L) / s;
      const v = mentah / 10 ** k.usdcDec;
      if (Number.isFinite(v) && v > 0 && v < 1e12) liqUsd = v;
    }
  }
  void blokAkhir; void kini;
  return { feePct, liqUsd, harga, nBeli, nJual, swap };
}

/** Saldo token per alamat dari log Transfer sejak lahir → berapa persen supply dipegang holder non-pool terbesar. */
export function holderPuncakPct(logs: LogRpc[], tokenDec: number, supply: number): { pct: number | null; alamat: string | null; nHolder: number } {
  if (!(supply > 0)) return { pct: null, alamat: null, nHolder: 0 };
  const saldo = new Map<string, number>();
  for (const l of logs) {
    if (l.topics[0] !== TRANSFER) continue;
    const dari = alamatDari(l.topics[1]), ke = alamatDari(l.topics[2]);
    const jumlah = Number(uint(wordKe(l.data, 0))) / 10 ** tokenDec;
    if (!Number.isFinite(jumlah) || jumlah <= 0) continue;
    if (dari && dari !== NOL) saldo.set(dari, (saldo.get(dari) ?? 0) - jumlah);
    if (ke && ke !== NOL) saldo.set(ke, (saldo.get(ke) ?? 0) + jumlah);
  }
  let pct: number | null = null, alamat: string | null = null, nHolder = 0;
  for (const [a, v] of saldo) {
    if (v <= supply * 1e-9) continue;
    if (a === PM || a === USDC_SISTEM_NATIVE) continue; // saldo pool bukan holder
    nHolder++;
    const p = (v / supply) * 100;
    if (pct === null || p > pct) { pct = p; alamat = a; }
  }
  return { pct, alamat, nHolder };
}

/** Hash transaksi yang memuat mint pertama (Transfer dari 0x0) — pengirimnya = deployer token. */
export function txMintPertama(logs: LogRpc[]): string | null {
  let terbaik: { blok: number; tx: string } | null = null;
  for (const l of logs) {
    if (l.topics[0] !== TRANSFER || alamatDari(l.topics[1]) !== NOL) continue;
    const blok = Number(l.blockNumber);
    if (!terbaik || blok < terbaik.blok) terbaik = { blok, tx: l.transactionHash };
  }
  return terbaik?.tx ?? null;
}

// ---------------------------------------------------------------------------------------------------------
// 3) Saringan anti-rug
// ---------------------------------------------------------------------------------------------------------
export interface FaktaMikro {
  token: string; poolId: string; simbol: string | null; nama: string | null;
  mcUsd: number | null; liqUsd: number | null; umurMenit: number; feePct: number | null; harga: number | null;
  nBeli: number; nJual: number; pembeliUnik: number; nHolder: number;
  topHolderPct: number | null; topHolder: string | null;
  deployer: string | null; deployerTokenN: number | null;
  copycatN: number; copycatMcLebihBesar: boolean;
  wallet: Array<{ alamat: string; kelas: "A" | "B"; rekam: RekamWalletArc | null; usd: number; menitKe: number }>;
}

export interface OpsiRug {
  feeMaksPct: number; wajibFeeDiketahui: boolean; minJualTeramati: number;
  topHolderMaksPct: number; deployerMaksTokenPer7Hari: number; liqMinUsd: number; mcapMaksUsd: number; umurMaksMenit: number;
}

export interface ItemRug { teks: string; status: "ok" | "buruk" | "?" }

/**
 * Status tiap syarat anti-rug. TOLAK KERAS hanya pada yang benar-benar terukur; field tanpa data ditandai
 * "❔ belum diketahui" dan TIDAK dianggap lolos (aturan direktur 17 Sep 2026).
 */
export function saringAntiRug(f: FaktaMikro, o: OpsiRug): { tolak: string | null; item: ItemRug[] } {
  const item: ItemRug[] = [];
  let tolak: string | null = null;
  const jatuh = (alasan: string) => { if (tolak === null) tolak = alasan; };

  // umur & MC (sudah disaring di kandidat, tetap ditulis supaya kartu jujur)
  if (f.umurMenit > o.umurMaksMenit) jatuh(`umur ${Math.round(f.umurMenit)} mnt > ${o.umurMaksMenit} mnt`);
  if (f.mcUsd !== null && f.mcUsd >= o.mcapMaksUsd) jatuh(`MC ${usdTeks(f.mcUsd)} ≥ ${usdTeks(o.mcapMaksUsd)}`);

  // fee pool: Arc punya pool ber-fee 5–92 %, itu rug terselubung
  if (f.feePct === null) {
    item.push({ teks: "fee pool belum terbaca", status: "?" });
    if (o.wajibFeeDiketahui) jatuh("fee pool belum diketahui");
  } else if (f.feePct > o.feeMaksPct) {
    item.push({ teks: `fee pool ${f.feePct.toFixed(2)}% > ${o.feeMaksPct}%`, status: "buruk" });
    jatuh(`fee pool ${f.feePct.toFixed(2)}%`);
  } else item.push({ teks: `fee pool ${f.feePct.toFixed(2)}% (batas ${o.feeMaksPct}%)`, status: "ok" });

  // honeypot: tidak ada satu pun JUAL yang sukses
  if (f.nJual >= o.minJualTeramati) item.push({ teks: `${f.nJual} jual sukses terlihat — bukan honeypot`, status: "ok" });
  else { item.push({ teks: `belum ada jual sukses (min ${o.minJualTeramati}) — bisa honeypot`, status: "buruk" }); jatuh("belum ada jual sukses (indikasi honeypot)"); }

  // likuiditas sisi USDC
  if (f.liqUsd === null) item.push({ teks: "likuiditas pool belum terbaca", status: "?" });
  else if (f.liqUsd < o.liqMinUsd) { item.push({ teks: `likuiditas USDC ≈${usdTeks(f.liqUsd)} < ${usdTeks(o.liqMinUsd)}`, status: "buruk" }); jatuh(`likuiditas ≈${usdTeks(f.liqUsd)}`); }
  else item.push({ teks: `likuiditas USDC ≈${usdTeks(f.liqUsd)} (perkiraan dari likuiditas pool; min ${usdTeks(o.liqMinUsd)})`, status: "ok" });

  // holder terbesar non-pool
  if (f.topHolderPct === null) item.push({ teks: "holder terbesar belum diketahui", status: "?" });
  else if (f.topHolderPct > o.topHolderMaksPct) { item.push({ teks: `holder non-pool terbesar ${f.topHolderPct.toFixed(1)}% > ${o.topHolderMaksPct}% supply`, status: "buruk" }); jatuh(`holder terbesar ${f.topHolderPct.toFixed(1)}% supply`); }
  else item.push({ teks: `holder non-pool terbesar ${f.topHolderPct.toFixed(1)}% ≤ ${o.topHolderMaksPct}% supply (${f.nHolder} holder)`, status: "ok" });

  // deployer serial (hitungan dari pool Arc yang deployer-nya sudah pernah kami resolve, jadi ini batas BAWAH)
  if (f.deployer === null || f.deployerTokenN === null) item.push({ teks: "deployer belum diketahui", status: "?" });
  else if (f.deployerTokenN >= o.deployerMaksTokenPer7Hari) { item.push({ teks: `deployer membuat ${f.deployerTokenN} token dalam 7 hari (batas ${o.deployerMaksTokenPer7Hari})`, status: "buruk" }); jatuh(`deployer serial (${f.deployerTokenN} token/7 hari)`); }
  else item.push({ teks: `deployer membuat ${f.deployerTokenN} token dalam 7 hari (batas ${o.deployerMaksTokenPer7Hari}, hitungan minimum)`, status: "ok" });

  return { tolak, item };
}

// ---------------------------------------------------------------------------------------------------------
// 4) Kartu
// ---------------------------------------------------------------------------------------------------------
const ikon = (s: ItemRug["status"]) => (s === "ok" ? "✅" : s === "buruk" ? "❌" : "❔");
const umurTeks = (m: number) => `${Math.round(m)} mnt`;

/** Teks kartu. Alamat SELALU lengkap di dalam backtick supaya bisa disalin utuh dari Telegram. */
export function kartuArcMikro(f: FaktaMikro, item: ItemRug[], kartuKe: number, peluncur?: string, barisVol?: string | null, barisScan?: string | null): string {
  const judul = kartuKe > 1 ? `🧪 ARC MIKRO (kartu ke-${kartuKe}, wallet baru masuk)` : "🧪 ARC MIKRO";
  const baris: string[] = [
    `${judul} $${f.simbol ?? "?"}${f.nama && f.nama !== f.simbol ? ` — ${f.nama}` : ""}`,
    `MC ${usdTeks(f.mcUsd)} · liq USDC ≈${usdTeks(f.liqUsd)} · umur ${umurTeks(f.umurMenit)} · fee pool ${f.feePct === null ? "?" : f.feePct.toFixed(2) + "%"}`,
    `Swap sejak lahir: ${f.nBeli} beli / ${f.nJual} jual · ${f.pembeliUnik} pembeli unik terperiksa`,
    // LABEL kualitas volume (VOLUME-1) — diukur, BUKAN gerbang. Arc: `pengirim` = router, jadi metrik wallet UNKNOWN.
    barisVol ?? "Volume: ❔ belum terukur (tape swap pool ini belum cukup)",
    // LABEL kartu Rick/TokenScan (belajar/scanGrup.ts) — diukur, BUKAN gerbang: tidak ada pool yang ditolak karenanya.
    ...(barisScan ? [barisScan] : []),
    "",
    `👤 WALLET KUALITAS (${f.wallet.length}):`,
  ];
  for (const w of f.wallet) {
    const r = w.rekam;
    baris.push(`${w.kelas === "A" ? "🅰️" : "🅱️"} kelas ${w.kelas} · beli ${usdTeks(w.usd)} pada menit ke-${w.menitKe.toFixed(1)}`);
    baris.push(`\`${w.alamat}\``);
    if (r) {
      const rekamBaris = [
        r.alasan,
        r.jendela > 0 ? `net 7 hari ${usdTeks(r.net)} · ${r.tokenN} token · ${r.tokenMenang} token untung · ${r.txN} tx` : null,
        r.tokenTerbaik ? `token terbaik ${usdTeks(r.tokenTerbaik.untung)}: \`${r.tokenTerbaik.ca}\`` : null,
      ].filter((x): x is string => x !== null);
      for (const b of rekamBaris) baris.push(`   ${b}`);
    }
  }
  baris.push("", "🛡️ ANTI-RUG:");
  // Baris peluncur SELALU ada (wajib sejak post-mortem NALA): kartu hitam tidak pernah sampai ke sini, jadi
  // yang terbaca pemilik hanya ✅ putih / ⚠ abu / ❔ belum diketahui — dan "belum" bukan berarti aman.
  if (peluncur) baris.push(peluncur);
  for (const i of item) baris.push(`${ikon(i.status)} ${i.teks}`);
  if (f.copycatN > 0) {
    baris.push("", `⚠️ Ada ${f.copycatN} token lain bernama "${f.simbol ?? "?"}" di Arc${f.copycatMcLebihBesar ? " dengan MC lebih besar — kemungkinan tiruan" : ""}. Cocokkan CA di bawah.`);
  }
  baris.push(
    "",
    "Kartu saja: bot TIDAK membuka posisi paper maupun live untuk sinyal ini.",
    "Angka dari swap on-chain Arc (bukan GMGN). Token umur < 40 mnt selalu berisiko total — pakai uang yang siap hilang.",
    "CA:",
    `\`${f.token}\``,
  );
  return baris.join("\n");
}

// ---------------------------------------------------------------------------------------------------------
// 5) Dedup & rem kartu (murni; keadaan disimpan di kv)
// ---------------------------------------------------------------------------------------------------------
export interface StatusMikro { kartuKe: number; walletSudah: string[] }

/**
 * Kartu kedua hanya boleh keluar bila ada wallet A/B BARU yang belum pernah disebut, dan tidak melewati
 * maksKartuPerToken.
 */
export function putusanKartu(lama: StatusMikro | null, walletAB: string[], maksKartuPerToken: number): {
  kirim: boolean; alasan: string; kartuKe: number; baru: string[]; status: StatusMikro;
} {
  const unik = [...new Set(walletAB.map((w) => w.toLowerCase()))];
  const sudah = new Set((lama?.walletSudah ?? []).map((w) => w.toLowerCase()));
  const baru = unik.filter((w) => !sudah.has(w));
  const kartuKe = (lama?.kartuKe ?? 0) + 1;
  const status: StatusMikro = { kartuKe: lama?.kartuKe ?? 0, walletSudah: [...sudah, ...baru] };
  if (unik.length === 0) return { kirim: false, alasan: "tidak ada wallet A/B", kartuKe, baru, status };
  if (lama && baru.length === 0) return { kirim: false, alasan: "wallet A/B sama dengan kartu sebelumnya", kartuKe, baru, status };
  if (lama && lama.kartuKe >= maksKartuPerToken) return { kirim: false, alasan: `sudah ${lama.kartuKe} kartu untuk token ini`, kartuKe, baru, status };
  return { kirim: true, alasan: "", kartuKe, baru, status: { kartuKe, walletSudah: status.walletSudah } };
}

/** Rem global: maksimal `maks` kartu per jam. Mengembalikan daftar stempel yang harus disimpan kembali. */
export function remJam(stempel: number[], kini: number, maks: number): { boleh: boolean; sisa: number[] } {
  const sisa = stempel.filter((t) => kini - t < 3600e3);
  return { boleh: sisa.length < maks, sisa };
}

// ---------------------------------------------------------------------------------------------------------
// 6) Tick
// ---------------------------------------------------------------------------------------------------------
const KV_REM = "arc_mikro_rem_jam";
const kunciStatus = (token: string) => `arc_mikro_${token.toLowerCase()}`;
const kunciPindai = (poolId: string) => `arc_mikro_pindai_${poolId.toLowerCase()}`;

let jalan = false;

export async function arcMikroTick(): Promise<void> {
  const c = getConfig().arcMikro;
  if (!c.aktif || jalan) return;
  jalan = true;
  panggilanTick = 0;
  const t0 = Date.now();
  let nKandidat = 0, nPindai = 0, nKartu = 0;
  try {
    const db = getDb();
    const kini = Date.now();
    const semua = kandidatMikro(db, kini, { umurMaksMenit: c.umurMaksMenit, mcapMaksUsd: c.mcapMaksUsd, minBeliTeramati: c.minBeliTeramati, minVolUsd: c.minVolUsd });
    nKandidat = semua.length;
    if (semua.length === 0) { logger.info("arc-mikro: 0 kandidat"); return; }

    // Pilih pool: yang belum pernah dipindai lebih dulu, lalu yang paling lama tidak dipindai
    const pindaiPada = (k: KandidatMikro) => Number(kvGet(kunciPindai(k.poolId)) ?? 0);
    const antre = semua
      .filter((k) => kini - pindaiPada(k) >= c.rescanMenit * 60e3)
      .sort((a, b) => (pindaiPada(a) - pindaiPada(b)) || (b.volUsd - a.volUsd))
      .slice(0, c.maksPoolPerTick);

    const blokAkhir = antre.length > 0 ? Number(await rpc<string>("eth_blockNumber", [])) : 0;
    for (const k of antre) {
      try {
        const n = await periksaSatuPool(db, k, blokAkhir, kini, c);
        nPindai++;
        nKartu += n;
      } catch (err) {
        logger.warn({ err: String(err), pool: k.poolId, token: k.token }, "arc-mikro: pool gagal diperiksa");
      }
    }
    logger.info(`arc-mikro: ${nKandidat} kandidat, ${nPindai} pool dipindai, ${nKartu} kartu, ${panggilanTick} panggilan RPC, ${Math.round((Date.now() - t0) / 1000)} dtk`);
  } catch (err) {
    logger.warn({ err: String(err) }, "arc-mikro gagal");
  } finally {
    jalan = false;
  }
}

async function periksaSatuPool(
  db: Database.Database, k: KandidatMikro, blokAkhir: number, kini: number, c: ReturnType<typeof getConfig>["arcMikro"],
): Promise<number> {
  kvSet(kunciPindai(k.poolId), String(kini));
  // GERBANG PELUNCUR (post-mortem NALA): pool dari launchpad yang riwayatnya rug ditolak SEBELUM kuota RPC dipakai.
  // Saringan anti-rug di bawah menilai token; peluncur adalah satu-satunya hal yang konstan lintas ratusan pool.
  const hitam = tolakPeluncurHitam(k.poolId);
  if (hitam) {
    logger.info(`arc-mikro: $${k.simbol ?? "?"} DITOLAK GERBANG PELUNCUR — ${hitam.alasan} (peluncur ${hitam.induk ?? "?"}, kunci ${hitam.kunci ?? "?"})`);
    return 0;
  }
  const oRug: OpsiRug = {
    feeMaksPct: c.feeMaksPct, wajibFeeDiketahui: c.wajibFeeDiketahui, minJualTeramati: c.minJualTeramati,
    topHolderMaksPct: c.topHolderMaksPct, deployerMaksTokenPer7Hari: c.deployerMaksTokenPer7Hari,
    liqMinUsd: c.liqMinUsd, mcapMaksUsd: c.mcapMaksUsd, umurMaksMenit: c.umurMaksMenit,
  };

  // (a) satu getLogs → fee, likuiditas, beli/jual, pembeli
  const logSwap = await getLogs({ address: PM, topics: [T_SWAP_V4, k.poolId] }, k.blokLahir, blokAkhir);
  const fp = bacaSwapPool(logSwap, k, blokAkhir, kini);
  const harga = fp.harga ?? k.harga;
  const mcUsd = harga * k.supply;

  const fakta: FaktaMikro = {
    token: k.token, poolId: k.poolId, simbol: k.simbol, nama: k.nama,
    mcUsd: Number.isFinite(mcUsd) && mcUsd > 0 ? mcUsd : k.mcUsd, liqUsd: fp.liqUsd, umurMenit: k.umurMenit,
    feePct: fp.feePct, harga, nBeli: fp.nBeli, nJual: fp.nJual, pembeliUnik: 0, nHolder: 0,
    topHolderPct: null, topHolder: null, deployer: null, deployerTokenN: null,
    copycatN: 0, copycatMcLebihBesar: false, wallet: [],
  };

  // Tolak murah dulu (fee/jual/likuiditas/MC) sebelum menghabiskan kuota RPC untuk resolusi wallet
  const awal = saringAntiRug(fakta, oRug);
  if (awal.tolak) { logger.info(`arc-mikro: $${k.simbol ?? "?"} ditolak — ${awal.tolak}`); return 0; }

  // (b) pembeli → wallet → kelas A/B
  petaKelasWalletArc(); // pastikan cache kelas segar sebelum dipakai berulang
  const beli = fp.swap.filter((s) => s.beli).sort((a, b) => b.usd - a.usd);
  const txUnik: SwapMikro[] = [];
  const lihat = new Set<string>();
  for (const s of beli) { if (lihat.has(s.tx)) continue; lihat.add(s.tx); txUnik.push(s); }
  const perWallet = new Map<string, { usd: number; menitKe: number }>();
  let gagalBeruntun = 0;
  for (const s of txUnik.slice(0, c.maksTxResolve)) {
    let dari: string | null = null;
    try { dari = (await rpc<{ from?: string } | null>("eth_getTransactionByHash", [s.tx]))?.from?.toLowerCase() ?? null; gagalBeruntun = 0; }
    catch { if (++gagalBeruntun >= 3) { logger.warn("arc-mikro: RPC menolak beruntun, sisa tx dilewati"); break; } continue; }
    if (!dari) continue;
    const lama = perWallet.get(dari);
    perWallet.set(dari, { usd: (lama?.usd ?? 0) + s.usd, menitKe: lama ? Math.min(lama.menitKe, s.menitKe) : s.menitKe });
  }
  fakta.pembeliUnik = perWallet.size;
  for (const [alamat, v] of perWallet) {
    const kelas = kelasWallet(alamat);
    if (kelas === null) continue;
    fakta.wallet.push({ alamat, kelas, rekam: rekamWallet(alamat), usd: v.usd, menitKe: v.menitKe });
  }
  fakta.wallet.sort((a, b) => (a.kelas === b.kelas ? b.usd - a.usd : a.kelas === "A" ? -1 : 1));
  if (fakta.wallet.length === 0) { logger.info(`arc-mikro: $${k.simbol ?? "?"} ${fakta.pembeliUnik} pembeli, tidak ada wallet A/B`); return 0; }

  // Dedup sebelum kuota holder/deployer dipakai
  const lamaStatus = kvGetJson<StatusMikro | null>(kunciStatus(k.token), null);
  const put = putusanKartu(lamaStatus, fakta.wallet.map((w) => w.alamat), c.maksKartuPerToken);
  if (!put.kirim) { logger.info(`arc-mikro: $${k.simbol ?? "?"} tidak dikirim — ${put.alasan}`); return 0; }

  // (c) holder & deployer
  try {
    const logTf = await getLogs({ address: k.token, topics: [TRANSFER] }, Math.max(1, k.blokLahir - 100), blokAkhir);
    const h = holderPuncakPct(logTf, k.tokenDec, k.supply);
    fakta.topHolderPct = h.pct; fakta.topHolder = h.alamat; fakta.nHolder = h.nHolder;
    let deployer = (db.prepare("SELECT deployer FROM arc_pool WHERE id = ?").get(k.poolId) as { deployer: string | null } | undefined)?.deployer ?? null;
    if (!deployer) {
      const txMint = txMintPertama(logTf);
      if (txMint) {
        deployer = (await rpc<{ from?: string } | null>("eth_getTransactionByHash", [txMint]))?.from?.toLowerCase() ?? null;
        if (deployer) db.prepare("UPDATE arc_pool SET deployer = ? WHERE id = ?").run(deployer, k.poolId);
      }
    }
    fakta.deployer = deployer;
    if (deployer) {
      const r = db.prepare("SELECT COUNT(DISTINCT token) n FROM arc_pool WHERE deployer = ? AND pada_lahir > ? AND token IS NOT NULL").get(deployer, kini - 7 * 86400e3) as { n: number };
      fakta.deployerTokenN = r.n;
    }
  } catch (err) {
    logger.warn({ err: String(err), token: k.token }, "arc-mikro: holder/deployer gagal dibaca (ditulis 'belum diketahui')");
  }

  // copycat: hanya DITANDAI, tidak menolak
  try {
    if (k.simbol) {
      const r = db.prepare("SELECT COUNT(DISTINCT token) n FROM arc_pool WHERE token IS NOT NULL AND lower(simbol) = lower(?) AND lower(token) <> lower(?)").get(k.simbol, k.token) as { n: number };
      fakta.copycatN = r.n;
      const b = db.prepare("SELECT MAX(mcap_usd) m FROM tokens WHERE chain = 'arc' AND lower(symbol) = lower(?) AND lower(address) <> lower(?)").get(k.simbol, k.token) as { m: number | null } | undefined;
      fakta.copycatMcLebihBesar = !!(b && b.m !== null && fakta.mcUsd !== null && b.m > fakta.mcUsd);
    }
  } catch { /* penanda opsional */ }

  const akhir = saringAntiRug(fakta, oRug);
  if (akhir.tolak) { logger.info(`arc-mikro: $${k.simbol ?? "?"} ditolak setelah holder/deployer — ${akhir.tolak}`); return 0; }

  // rem global per jam
  const stempel = kvGetJson<number[]>(KV_REM, []);
  const rem = remJam(stempel, kini, c.maksKartuPerJam);
  if (!rem.boleh) { logger.info(`arc-mikro: rem ${c.maksKartuPerJam} kartu/jam aktif, $${k.simbol ?? "?"} ditahan`); return 0; }
  kvSetJson(KV_REM, [...rem.sisa, kini]);
  kvSetJson(kunciStatus(k.token), put.status);

  const barisVol = barisVolumeToken(db, "arc", k.token, kini);
  const { barisScanUntukKartu } = await import("./scanGrup.js");
  const barisScan = await barisScanUntukKartu(k.token, "arc");
  const teks = kartuArcMikro(fakta, akhir.item, put.kartuKe, barisPeluncur(nilaiPeluncurPool(k.poolId)), barisVol, barisScan);
  notifySinyal(teks);
  notifyArc(teks);
  logger.info(`arc-mikro: KARTU $${k.simbol ?? "?"} MC ${usdTeks(fakta.mcUsd)} umur ${Math.round(fakta.umurMenit)} mnt, ${fakta.wallet.length} wallet A/B, kartu ke-${put.kartuKe}`);
  return 1;
}
