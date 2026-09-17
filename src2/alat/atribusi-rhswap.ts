// ============================================================================
// VALIDASI ATRIBUSI TRADER `rh_swap` (hari 1 jalur utama KAWANAN7, Astra §A) — 17 Sep 2026.
//
// Pertanyaan yang dijawab, pada sampel >= 200 tx data PRODUKSI:
//   1. Berapa % swap & volume yang berhasil diatribusikan ke sebuah wallet? Sisanya `unknown` — DISIMPAN
//      TERPISAH, tidak ditebak dan tidak dibuang (missing-data != gagal).
//   2. Dedup raw log (chain, txHash, logIndex) -> LOGICAL TRADE: satu rute multi-hop = SATU beli.
//      Berapa banyak tx multi-log (multi-hop/multicall) dan berapa penggelembungan bila tidak didedup?
//   3. Apakah `wallet` (ujung kaki Transfer) sama dengan `tx.from`? Penerima != pengirim itu normal
//      (router, smart account, multicall); yang kita butuhkan adalah pemilik EKONOMI, jadi keduanya
//      dilaporkan, bukan diklaim identik. Spot-check RPC berjeda (default 0,4 req/dtk).
//   4. Kesehatan feed: block_time (`pada`) vs received_at (`diterima`), backlog, blok hilang/reorg.
//
// Jalankan DI SERVER (RPC Robinhood hanya dari egress AS):
//   npx tsx src2/alat/atribusi-rhswap.ts --tx 250 --rpc 60 --jeda 2500
//   --rpc 0  -> tanpa panggilan jaringan sama sekali (hanya SQL).
// Hanya baca. Tidak membuka posisi, tidak menulis ke DB.
// ============================================================================
import { getDb } from "../db/database.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const N_TX = argN("tx", 250);
const N_RPC = argN("rpc", 60);
const JEDA = argN("jeda", 2500);
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const pct = (a: number, b: number): string => (b === 0 ? "—" : `${((a / b) * 100).toFixed(1)} %`);
const kuantil = (v: number[], q: number): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; };

const db = getDb();
const cetak = (s = ""): void => console.log(s);

// ═══════════ 0. Cakupan & kesehatan feed ═══════════

const tot = db.prepare(
  `SELECT count(*) n, count(DISTINCT tx) tx, count(DISTINCT wallet) w, count(DISTINCT token) tk,
          sum(wallet IS NULL) tanpaWallet, sum(token IS NULL) tanpaToken, sum(arah IS NULL) tanpaArah,
          sum(usd IS NOT NULL) berUsd, min(pada) t0, max(pada) t1
     FROM rh_swap`,
).get() as { n: number; tx: number; w: number; tk: number; tanpaWallet: number; tanpaToken: number; tanpaArah: number; berUsd: number; t0: number; t1: number };

cetak(`# Validasi atribusi rh_swap — ${new Date().toISOString().slice(0, 16)}`);
cetak();
if (!tot.n) { cetak("rh_swap KOSONG — kolektor belum menulis. Hentikan."); process.exit(0); }
cetak(`Jendela data: ${new Date(tot.t0).toISOString().slice(0, 16)} → ${new Date(tot.t1).toISOString().slice(0, 16)} (${((tot.t1 - tot.t0) / 3600e3).toFixed(1)} jam).`);
cetak(`Baris (raw log Swap): **${tot.n}**, tx unik **${tot.tx}**, wallet unik ${tot.w}, token unik ${tot.tk}.`);
cetak();
cetak(`## 1. Cakupan atribusi`);
cetak();
cetak(`| besaran | nilai | catatan |`);
cetak(`|---|---:|---|`);
cetak(`| swap ber-wallet | ${pct(tot.n - tot.tanpaWallet, tot.n)} | sisanya \`unknown\`, disimpan terpisah |`);
cetak(`| swap ber-token | ${pct(tot.n - tot.tanpaToken, tot.n)} | kaki Transfer non-quote tidak terlihat |`);
cetak(`| swap ber-arah | ${pct(tot.n - tot.tanpaArah, tot.n)} | |`);
cetak(`| swap ber-USD (quote stabil) | ${pct(tot.berUsd, tot.n)} | sisanya quote WETH — USD dihitung offline |`);
cetak();

const vol = db.prepare(
  `SELECT sum(usd) semua, sum(CASE WHEN wallet IS NOT NULL THEN usd ELSE 0 END) berWallet FROM rh_swap WHERE usd IS NOT NULL`,
).get() as { semua: number | null; berWallet: number | null };
cetak(`Volume USD (hanya swap ber-quote stabil): total $${Math.round(vol.semua ?? 0).toLocaleString("en")}, teratribusi ${pct(vol.berWallet ?? 0, vol.semua ?? 0)}.`);
cetak();

// ═══════════ 1. Dedup raw log -> logical trade ═══════════

const perTx = db.prepare(
  `SELECT tx, count(*) nLog, count(DISTINCT token) nTok, count(DISTINCT wallet) nW, count(DISTINCT pool_id) nPool
     FROM rh_swap GROUP BY tx ORDER BY nLog DESC`,
).all() as Array<{ tx: string; nLog: number; nTok: number; nW: number; nPool: number }>;
const multi = perTx.filter((r) => r.nLog > 1);
const logical = db.prepare(
  `SELECT count(*) n FROM (SELECT DISTINCT tx, wallet, token, arah FROM rh_swap WHERE wallet IS NOT NULL AND token IS NOT NULL AND arah IS NOT NULL)`,
).get() as { n: number };
const mentahBerwallet = tot.n - tot.tanpaWallet;

cetak(`## 2. Dedup → logical trade`);
cetak();
cetak(`Kunci raw log = (chain, txHash, logIndex); pada tabel ini PRIMARY KEY (blok, log_index) setara karena satu chain.`);
cetak(`Logical trade = DISTINCT (tx, wallet, token, arah): satu rute multi-hop / multicall = SATU beli.`);
cetak();
cetak(`* tx dengan > 1 log Swap (multi-hop / multicall / agregator): **${multi.length}** dari ${perTx.length} (${pct(multi.length, perTx.length)}), maksimum ${perTx[0]?.nLog ?? 0} log / tx.`);
cetak(`* tx yang menyentuh > 1 token: ${perTx.filter((r) => r.nTok > 1).length}; > 1 wallet ujung: ${perTx.filter((r) => r.nW > 1).length} (penerima != pengirim / fee transfer).`);
cetak(`* raw log ber-wallet ${mentahBerwallet} → **logical trade ${logical.n}** (penggelembungan bila tidak didedup: ${pct(mentahBerwallet - logical.n, logical.n)}).`);
cetak();

// Wallet dengan frekuensi ekstrem = kandidat infrastruktur (router/MM/bot), BUKAN "kawanan".
const sering = db.prepare(
  `SELECT wallet, count(*) n, count(DISTINCT token) tk FROM rh_swap WHERE wallet IS NOT NULL
    GROUP BY wallet ORDER BY n DESC LIMIT 10`,
).all() as Array<{ wallet: string; n: number; tk: number }>;
cetak(`Wallet paling sering (kandidat infrastruktur/MM — harus dikecualikan dari hitungan kawanan bila dominan):`);
for (const s of sering) cetak(`  • \`${s.wallet}\` ${s.n} swap / ${s.tk} token`);
cetak();

// ═══════════ 2. Kesehatan feed: block_time vs received_at, backlog, blok hilang ═══════════

const lag = db.prepare(`SELECT diterima - pada d FROM rh_swap WHERE diterima IS NOT NULL`).all() as Array<{ d: number }>;
const tick = db.prepare(`SELECT pada, blok_awal, blok_akhir, tertinggal, n_req, ms, gagal FROM rh_swap_tick ORDER BY pada`).all() as Array<{ pada: number; blok_awal: number; blok_akhir: number; tertinggal: number; n_req: number; ms: number; gagal: string | null }>;
const sukses = tick.filter((t) => !t.gagal);
let lubang = 0, mundur = 0;
for (let i = 1; i < sukses.length; i++) {
  const a = sukses[i - 1]!, b = sukses[i]!;
  if (b.blok_awal > a.blok_akhir + 1) lubang += b.blok_awal - a.blok_akhir - 1;
  if (b.blok_awal <= a.blok_akhir) mundur++;
}
cetak(`## 3. Kesehatan feed`);
cetak();
if (!lag.length) cetak(`\`diterima\` belum terisi (migrasi 068 baru dipasang) — jalankan ulang sesudah kolektor menulis beberapa tick.`);
else cetak(`Latensi kolektor (received_at − block_time): p50 **${kuantil(lag.map((l) => l.d), 0.5)} ms**, p95 **${kuantil(lag.map((l) => l.d), 0.95)} ms**, maks ${Math.max(...lag.map((l) => l.d))} ms.`);
cetak(`Tick: ${tick.length} (gagal ${tick.filter((t) => t.gagal).length}), backlog blok p50 ${kuantil(sukses.map((t) => t.tertinggal), 0.5)}, p95 ${kuantil(sukses.map((t) => t.tertinggal), 0.95)}.`);
cetak(`Blok HILANG antar tick (lubang kursor): **${lubang}**; tick yang mundur/tumpang tindih (indikasi reorg atau kursor diputar): ${mundur}.`);
cetak(`Beban RPC: ${sukses.reduce((s, t) => s + t.n_req, 0)} req dalam ${tick.length} tick, ms/tick p95 ${kuantil(sukses.map((t) => t.ms), 0.95)}.`);
for (const g of tick.filter((t) => t.gagal).slice(-3)) cetak(`  ⚠ ${new Date(g.pada).toISOString().slice(11, 19)} GAGAL: ${String(g.gagal).slice(0, 110)}`);
cetak();

// ═══════════ 3. Spot-check RPC: wallet kita vs tx.from ═══════════

if (N_RPC > 0) {
  const sampel = db.prepare(
    `SELECT tx, min(wallet) wallet, min(pengirim) pengirim, count(*) nLog
       FROM rh_swap WHERE wallet IS NOT NULL GROUP BY tx ORDER BY random() LIMIT ?`,
  ).all(N_RPC) as Array<{ tx: string; wallet: string; pengirim: string; nLog: number }>;
  let sama = 0, beda = 0, gagal = 0;
  const contohBeda: string[] = [];
  const routerHitung = new Map<string, number>();
  for (const s of sampel) {
    try {
      const r = await fetch(RPC, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [s.tx] }),
        signal: AbortSignal.timeout(15_000),
      });
      const j = (await r.json()) as { result?: { from?: string; to?: string } };
      const from = (j.result?.from ?? "").toLowerCase();
      const to = (j.result?.to ?? "").toLowerCase();
      if (!from) { gagal++; } else if (from === s.wallet.toLowerCase()) sama++;
      else { beda++; if (contohBeda.length < 6) contohBeda.push(`  • ${s.tx.slice(0, 12)}… wallet kita \`${s.wallet.slice(0, 12)}…\` vs tx.from \`${from.slice(0, 12)}…\` (to=${to.slice(0, 12)}…, ${s.nLog} log)`); }
      if (to) routerHitung.set(to, (routerHitung.get(to) ?? 0) + 1);
    } catch { gagal++; }
    await tidur(JEDA);
  }
  const n = sama + beda;
  cetak(`## 4. Spot-check RPC — wallet (kaki Transfer) vs tx.from`);
  cetak();
  cetak(`Sampel ${sampel.length} tx acak, ${JEDA} ms antar panggilan (≈ ${(1000 / JEDA).toFixed(2)} req/dtk tambahan), gagal ${gagal}.`);
  cetak(`* wallet kita **= tx.from**: ${sama} (${pct(sama, n)}) — pengirim = pemilik ekonomi.`);
  cetak(`* wallet kita **≠ tx.from**: ${beda} (${pct(beda, n)}) — smart account / relay / penerima berbeda. Ini BUKAN otomatis salah:`);
  cetak(`  kaki Transfer menunjuk penerima token, tx.from menunjuk pembayar gas. Yang kita hitung sebagai "wallet" adalah penerima.`);
  for (const c of contohBeda) cetak(c);
  cetak();
  const rt = [...routerHitung.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  cetak(`Router/kontrak tujuan tersering pada sampel: ${rt.map(([a, c]) => `\`${a.slice(0, 12)}…\` ×${c}`).join(", ")}`);
  cetak(`PoolManager = \`${PM.slice(0, 12)}…\` (bila muncul sebagai \`to\`, berarti swap langsung tanpa router).`);
  cetak();
}

// ═══════════ 4. Semesta & jendela — sanity sebelum tiga lengan ═══════════

const JEND = 8 * 60_000;
const kini: number = tot.t1;
const perToken = db.prepare(
  `SELECT token, count(DISTINCT wallet) w, count(*) n FROM rh_swap
    WHERE token IS NOT NULL AND arah = 1 AND wallet IS NOT NULL AND pada > ?
    GROUP BY token ORDER BY w DESC LIMIT 12`,
).all(kini - JEND) as Array<{ token: string; w: number; n: number }>;
cetak(`## 5. Sanity: pembeli unik per token dalam 8 menit terakhir data`);
cetak();
if (!perToken.length) cetak(`(tidak ada beli ber-wallet dalam 8 menit terakhir jendela data)`);
for (const t of perToken) cetak(`  • \`${t.token.slice(0, 12)}…\` ${t.w} pembeli unik (${t.n} log)`);
cetak();
cetak(`Sampel tx terpenuhi: ${perTx.length} tx unik (syarat >= 200: ${perTx.length >= 200 ? "YA" : "BELUM"}).`);
