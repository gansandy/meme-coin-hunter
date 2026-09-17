// ============================================================================
// RETRO KAWANAN (riset ST, 17 Sep 2026) — perintah pemilik: "cari wallet-wallet kawanan ini, bagaimana
// cara kerjanya, bagaimana kita bisa entry sebelum naik."
//
// Untuk 10 runner Robinhood terbesar 48 jam terakhir: tarik top trader GMGN, cari wallet yang hadir awal
// di ≥ 2 runner BERBEDA (kandidat "pemimpin kawanan"), kapan mereka masuk relatif terhadap lahir token &
// harga, dan berapa lama sesudah mereka masuk sebelum harga naik ≥ 50 %.
//
// ⚠ LOOK-AHEAD STRUKTURAL — dikunci di RANCANGAN-STAMPEDE.md §5b SEBELUM hasil dilihat:
// runner dipilih SESUDAH kita tahu mereka runner, dan `token_top_traders` GMGN memberi trader TERBAIK
// menurut profit. Wallet yang muncul di sana PASTI terlihat hebat — itu konstruksi, bukan temuan.
// Karena itu skrip ini WAJIB menarik KELOMPOK PEMBANDING: token Robinhood dari jendela yang SAMA yang
// TIDAK runner. "Wallet hadir di ≥ 2 runner" hanya berarti sesuatu bila angkanya melebihi
// "wallet hadir di ≥ 2 bukan-runner". Tanpa penyebut itu hasilnya ditulis sebagai BELUM BERNILAI.
//
// Jalankan:  BT_DB=".../bt-data.db" npx tsx src2/alat/retro-kawanan.ts --n 10 --jeda 1600
// Hanya baca + panggilan GMGN berjeda; tidak ada transaksi, tidak ada deploy, kunci API tidak dicetak.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { bukaDb } from "./lib-bt.js";
import { fetchTopTradersMentah, kunciOpenApi } from "../collectors/gmgnOpen.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const OUT = argS("out", "docs/riset/hasil-stampede-retro");
const N_RUNNER = argN("n", 10);
const JEDA_MS = argN("jeda", 1600);           // ≥ 1,5 dtk antar panggilan GMGN (aturan pemilik)
const JAM_LIHAT = argN("jam", 48);
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const pctS = (a: number, b: number): string => (b === 0 ? "—" : `${((a / b) * 100).toFixed(0)} %`);

const baris: string[] = [];
const cetak = (s = ""): void => { console.log(s); baris.push(s); };

// ═══════════ 1. Pilih runner & pembanding dari token_snapshots kita sendiri ═══════════

const KINI = (db.prepare("SELECT MAX(ts) m FROM token_snapshots").get() as { m: number }).m;
const DARI = KINI - JAM_LIHAT * 3600e3;

interface Kandidat { id: number; ca: string; symbol: string | null; nSnap: number; pMin: number; pMaks: number; kelipatan: number; tMin: number; tMaks: number }

const rows = db.prepare(
  `SELECT t.id, lower(t.address) ca, t.symbol,
          count(*) nSnap, min(s.price_usd) pMin, max(s.price_usd) pMaks,
          min(s.ts) tMin, max(s.ts) tMaks
     FROM tokens t JOIN token_snapshots s ON s.token_id = t.id
    WHERE t.chain = 'robinhood' AND s.ts BETWEEN ? AND ? AND s.price_usd > 0
    GROUP BY t.id HAVING nSnap >= 20`,
).all(DARI, KINI) as Kandidat[];
for (const r of rows) r.kelipatan = r.pMin > 0 ? r.pMaks / r.pMin : 0;

const runner = rows.filter((r) => r.kelipatan >= 3).sort((a, b) => b.kelipatan - a.kelipatan).slice(0, N_RUNNER);
// Pembanding: token dari jendela yang SAMA yang TIDAK runner (< 1,5×), jumlah snapshot sebanding.
const pembandingSemua = rows.filter((r) => r.kelipatan < 1.5).sort((a, b) => b.nSnap - a.nSnap);
const pembanding = pembandingSemua.slice(0, N_RUNNER);

cetak(`# Retro kawanan Robinhood — 10 runner vs 10 bukan-runner (17 Sep 2026)`);
cetak();
cetak(`Bagian **deskriptif** riset ST. Pra-registrasi: \`docs/riset/RANCANGAN-STAMPEDE.md\` §5b.`);
cetak();
cetak(`> ⚠ **Look-ahead struktural, dikunci di muka.** Runner dipilih *sesudah* kita tahu mereka runner, dan`);
cetak(`> \`token_top_traders\` GMGN mengembalikan trader **terbaik menurut profit**. Wallet yang muncul di sana pasti`);
cetak(`> terlihat hebat. Satu-satunya cara angka ini bermakna adalah membandingkannya dengan kelompok`);
cetak(`> **bukan-runner** dari jendela yang sama — itulah kolom pembanding di §3.`);
cetak();
cetak(`Jendela: ${new Date(DARI).toISOString().slice(0, 16)} → ${new Date(KINI).toISOString().slice(0, 16)} (${JAM_LIHAT} jam terakhir data).`);
cetak(`Semesta: ${rows.length} token Robinhood dengan ≥ 20 snapshot; runner (≥ 3×): ${rows.filter((r) => r.kelipatan >= 3).length}; bukan-runner (< 1,5×): ${pembandingSemua.length}.`);
cetak();

if (!kunciOpenApi()) {
  cetak(`**GMGN tidak dipanggil: kunci API tidak ada di config** (\`sumberData.gmgnApiKey\` kosong).`);
  cetak(`Daftar runner tetap dicetak supaya jalur ini bisa diulang saat kunci tersedia.`);
}

cetak(`## 1. Runner terpilih`);
cetak();
cetak(`| # | simbol | ca | kelipatan | snapshot | jendela |`);
cetak(`|---:|---|---|---:|---:|---|`);
runner.forEach((r, i) => cetak(`| ${i + 1} | ${r.symbol ?? "?"} | \`${r.ca.slice(0, 10)}…\` | ${r1(r.kelipatan)}× | ${r.nSnap} | ${new Date(r.tMin).toISOString().slice(5, 16)} → ${new Date(r.tMaks).toISOString().slice(5, 16)} |`));
cetak();

// ═══════════ 2. Tarik top trader GMGN (runner + pembanding) ═══════════

// ── Alamat INFRASTRUKTUR, bukan trader. Ditemukan saat pemeriksaan hasil pertama: daftar "wallet kawanan"
// didominasi kontrak (PoolManager V4 muncul di 9 runner DAN 10 bukan-runner) dan alamat bakar. Menyebutnya
// "wallet kawanan" akan menyesatkan, jadi disaring dan dilaporkan terpisah.
const INFRA = new Set([
  "0x8366a39cc670b4001a1121b8f6a443a643e40951", // Uniswap V4 PoolManager (Robinhood)
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73", // WETH
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168", // USDG
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
]);
/** Kontrak router/MEV biasanya alamat CREATE2 berawalan banyak nol, atau alamat bakar. */
const infra = (a: string): boolean => INFRA.has(a) || a.startsWith("0x00000000") || a.endsWith("dead");

interface Trader { addr: string; mulai: number | null; buyTx: number | null; profit: number | null }
interface PerToken { tok: Kandidat; grup: "runner" | "pembanding"; traders: Trader[]; gagal: boolean }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

async function tarik(tok: Kandidat, grup: "runner" | "pembanding"): Promise<PerToken> {
  try {
    const list = await fetchTopTradersMentah("robinhood", tok.ca, 50);
    const traders: Trader[] = list.map((t) => {
      const ms = num(t.start_holding_at);
      return {
        addr: String((t.address as string) ?? (t.account_address as string) ?? "").toLowerCase(),
        // GMGN memberi detik epoch; ubah ke ms bila perlu
        mulai: ms === null ? null : ms > 1e12 ? ms : ms * 1000,
        buyTx: num(t.buy_tx_count_cur),
        profit: num(t.profit),
      };
    }).filter((t) => t.addr !== "" && !infra(t.addr));
    return { tok, grup, traders, gagal: false };
  } catch {
    return { tok, grup, traders: [], gagal: true };
  }
}

const hasil: PerToken[] = [];
if (kunciOpenApi()) {
  for (const [grup, daftar] of [["runner", runner], ["pembanding", pembanding]] as const) {
    for (const t of daftar) { hasil.push(await tarik(t, grup)); await tidur(JEDA_MS); }
  }
}

// ═══════════ 3. Wallet yang hadir di ≥ 2 token — runner VS pembanding ═══════════

function hitungKawanan(grup: "runner" | "pembanding"): { perWallet: Map<string, PerToken[]>; nToken: number; nGagal: number } {
  const perWallet = new Map<string, PerToken[]>();
  const g = hasil.filter((h) => h.grup === grup && !h.gagal);
  for (const h of g) for (const a of new Set(h.traders.map((t) => t.addr))) {
    let v = perWallet.get(a); if (!v) { v = []; perWallet.set(a, v); } v.push(h);
  }
  return { perWallet, nToken: g.length, nGagal: hasil.filter((h) => h.grup === grup && h.gagal).length };
}

cetak(`## 2. Wallet yang hadir di ≥ 2 token — dan penyebutnya`);
cetak();
cetak(`Alamat **infrastruktur** disaring lebih dulu (PoolManager V4, WETH, USDG, alamat nol/bakar, kontrak`);
cetak(`berawalan \`0x00000000\`). Pada tarikan pertama daftar "wallet kawanan" justru dipimpin PoolManager`);
cetak(`(hadir di 9 runner **dan** 10 bukan-runner) — itu kontrak pool, bukan orang.`);
cetak();
const jsonOut: Record<string, unknown> = { pada: Date.now(), jendela: { dari: DARI, sampai: KINI }, nRunner: runner.length, nPembanding: pembanding.length };

if (!kunciOpenApi() || hasil.every((h) => h.gagal)) {
  cetak(`**Tidak ada data GMGN** (kunci kosong atau semua panggilan gagal) — bagian ini kosong, tidak ada klaim yang dibuat.`);
  jsonOut.gmgn = "tidak tersedia";
} else {
  const R = hitungKawanan("runner"), P = hitungKawanan("pembanding");
  const kaw = (m: Map<string, PerToken[]>, min: number): string[] => [...m.entries()].filter(([, v]) => v.length >= min).map(([a]) => a);
  const rKaw2 = kaw(R.perWallet, 2), pKaw2 = kaw(P.perWallet, 2), rKaw3 = kaw(R.perWallet, 3);
  cetak(`| kelompok | token berhasil | wallet unik | hadir di ≥ 2 token | hadir di ≥ 3 token |`);
  cetak(`|---|---:|---:|---:|---:|`);
  cetak(`| **runner** (≥ 3×) | ${R.nToken} | ${R.perWallet.size} | **${rKaw2.length}** (${pctS(rKaw2.length, R.perWallet.size)}) | ${rKaw3.length} |`);
  cetak(`| pembanding (< 1,5×) | ${P.nToken} | ${P.perWallet.size} | ${pKaw2.length} (${pctS(pKaw2.length, P.perWallet.size)}) | ${kaw(P.perWallet, 3).length} |`);
  cetak();
  const irisan = rKaw2.filter((a) => P.perWallet.has(a));
  cetak(`Wallet kawanan runner yang JUGA muncul di kelompok pembanding: **${irisan.length}/${rKaw2.length}** —`);
  cetak(`makin besar, makin besar kemungkinan mereka sekadar wallet yang aktif di mana-mana (bukan pemilih runner).`);
  cetak();

  // ── kapan mereka masuk & berapa lama sebelum +50 % ──
  const stmtSnap = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts");
  const jedaNaik: number[] = [], menitDariLahir: number[] = [], pctDariPuncak: number[] = [];
  const detail: unknown[] = [];
  for (const a of rKaw2) {
    for (const h of R.perWallet.get(a)!) {
      const t = h.traders.find((x) => x.addr === a);
      if (!t?.mulai) continue;
      const s = stmtSnap.all(h.tok.id) as Array<{ ts: number; p: number }>;
      if (s.length === 0) continue;
      const i = s.findIndex((q) => q.ts >= t.mulai!);
      if (i < 0) continue;
      const p0 = s[i]!.p, puncak = Math.max(...s.map((q) => q.p));
      let naik: number | null = null;
      for (let j = i + 1; j < s.length; j++) if (s[j]!.p >= p0 * 1.5) { naik = (s[j]!.ts - s[i]!.ts) / 60e3; break; }
      if (naik !== null) jedaNaik.push(naik);
      menitDariLahir.push((t.mulai! - s[0]!.ts) / 60e3);
      pctDariPuncak.push((p0 / puncak - 1) * 100);
      detail.push({ wallet: a.slice(0, 10), token: h.tok.symbol, menitDariSnapPertama: r1((t.mulai! - s[0]!.ts) / 60e3), pctDariPuncak: r1((p0 / puncak - 1) * 100), jedaKe50Mnt: naik === null ? null : r1(naik) });
    }
  }
  cetak(`### 2b. Kapan wallet kawanan itu masuk (hanya runner; ${jedaNaik.length} pasangan wallet×token dengan harga)`);
  cetak();
  cetak(`- Masuk **${r1(med(menitDariLahir))} menit** (median) sesudah snapshot pertama token kita.`);
  cetak(`- Harga masuk mereka **${r1(med(pctDariPuncak))} %** (median) dari puncak token — negatif besar = masuk jauh sebelum puncak.`);
  cetak(`- **Jeda median masuk → harga +50 %: ${r1(med(jedaNaik))} menit** (${jedaNaik.length} dari ${menitDariLahir.length} pasangan mencapai +50 %).`);
  cetak();
  jsonOut.gmgn = {
    runner: { nToken: R.nToken, nWallet: R.perWallet.size, kawanan2: rKaw2.length, kawanan3: rKaw3.length },
    pembanding: { nToken: P.nToken, nWallet: P.perWallet.size, kawanan2: pKaw2.length },
    irisan: irisan.length,
    medianMenitDariSnapPertama: r1(med(menitDariLahir)), medianPctDariPuncak: r1(med(pctDariPuncak)),
    medianJedaKe50Mnt: r1(med(jedaNaik)), nPasangan: menitDariLahir.length, nCapai50: jedaNaik.length,
    walletKawanan: rKaw2, detail,
  };
  cetak(`### 2c. Daftar wallet kawanan (≥ 2 runner)`);
  cetak();
  for (const a of rKaw2.slice(0, 30)) cetak(`- \`${a}\` — ${R.perWallet.get(a)!.length} runner${P.perWallet.has(a) ? ` · **juga di ${P.perWallet.get(a)!.length} bukan-runner**` : ""}`);
  cetak();
}

cetak(`## 3. Cara membaca ini`);
cetak();
cetak(`Angka "hadir di ≥ 2 runner" **hanya** bermakna sejauh ia melebihi angka pembanding. Kalau kedua baris mirip,`);
cetak(`yang kita temukan adalah "wallet aktif" — bukan "wallet yang tahu lebih dulu". Langkah yang benar sesudah ini`);
cetak(`bukan menyalin wallet-wallet itu, melainkan **merekamnya ke depan** (\`rh_swap\`) dan menilai hit-rate-nya pada`);
cetak(`token yang BELUM diketahui hasilnya — satu-satunya uji yang bebas look-ahead.`);
cetak();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(jsonOut, null, 1));
fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
console.log(`\n→ ${OUT}.md & ${OUT}.json`);
