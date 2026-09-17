// UJI LATENSI ARC (18 Sep 2026, syarat (c) Riset N sebelum live).
//
// Yang DITANYAKAN direktur: "bisakah bot menempatkan transaksi di celah 2,5–10 dtk antara ModifyLiquidity dan
// swap pertama?" Waktu `eth_sendRawTransaction` TIDAK BISA diukur tanpa kunci privat dan tanpa mengirim transaksi
// sungguhan, jadi yang diukur di sini hanya bagian yang bisa diukur tanpa uang:
//   1. latensi RPC `eth_blockNumber` p50/p95/p99 ke rpc.mainnet.arc.io dan arc.drpc.org selama `--menit` menit;
//   2. latensi DETEKSI nyata (blok ModifyLiquidity → baris ditulis) dari tabel arc_as_kandidat, bila DB diberikan;
//   3. waktu jawab quote GMGN Arc untuk $1 (BACA saja, TIDAK pernah mengeksekusi swap).
// Yang TETAP TIDAK TERUKUR ditulis apa adanya di berkas hasil — jangan pernah diisi tebakan.
//
//   npx tsx src2/alat/uji-latensi-arc.ts [--menit 5] [--jeda 2000] [--db data/hunter.db] [--tanpaQuote]
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };

const MENIT = argN("menit", 5);
const JEDA_MS = argN("jeda", 2000);
const DB_PATH = argS("db", "");
const TANPA_QUOTE = process.argv.includes("--tanpaQuote");

const RPC: Array<{ nama: string; url: string }> = [
  { nama: "rpc.mainnet.arc.io", url: "https://rpc.mainnet.arc.io" },
  { nama: "arc.drpc.org", url: "https://arc.drpc.org" },
];

const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const kuantil = (v: number[], q: number): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; };
const f0 = (n: number): string => (Number.isFinite(n) ? Math.round(n).toString() : "-");

interface Hasil { nama: string; n: number; gagal: number; p50: number; p95: number; p99: number; min: number; maks: number; blokTerakhir: number | null }

async function ukur(nama: string, url: string): Promise<Hasil> {
  const ms: number[] = [];
  let gagal = 0, blokTerakhir: number | null = null;
  const sampai = Date.now() + MENIT * 60_000;
  while (Date.now() < sampai) {
    const t0 = Date.now();
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
        signal: AbortSignal.timeout(15_000),
      });
      const j = (await r.json()) as { result?: string; error?: unknown };
      if (j.result) { ms.push(Date.now() - t0); blokTerakhir = Number(j.result); } else gagal++;
    } catch { gagal++; }
    await tidur(JEDA_MS);
  }
  return { nama, n: ms.length, gagal, p50: kuantil(ms, 0.5), p95: kuantil(ms, 0.95), p99: kuantil(ms, 0.99), min: Math.min(...ms), maks: Math.max(...ms), blokTerakhir };
}

/** Latensi deteksi nyata: selisih waktu blok ModifyLiquidity → saat job arc-swap menuliskan kandidat. */
function latensiDeteksi(): { n: number; p50: number; p95: number; min: number; maks: number; lolos: number; sudahSwap: number } | null {
  if (!DB_PATH || !fs.existsSync(DB_PATH)) return null;
  try {
    const db = new Database(DB_PATH, { readonly: true });
    const rows = db.prepare("SELECT jeda_ms, lolos, ada_swap FROM arc_as_kandidat").all() as Array<{ jeda_ms: number | null; lolos: number; ada_swap: number }>;
    db.close();
    const v = rows.map((r) => r.jeda_ms ?? 0).filter((x) => x > 0);
    if (!v.length) return null;
    return {
      n: v.length, p50: kuantil(v, 0.5), p95: kuantil(v, 0.95), min: Math.min(...v), maks: Math.max(...v),
      lolos: rows.filter((r) => r.lolos === 1).length, sudahSwap: rows.filter((r) => r.ada_swap === 1).length,
    };
  } catch { return null; }
}

async function quoteGmgn(): Promise<{ ok: boolean; ms: number; pesan: string }> {
  const t0 = Date.now();
  try {
    const { permintaanTandaTangan } = await import("../dagang/gmgnTrade.js");
    const { getConfig } = await import("../config.js");
    const w = getConfig().gmgnTrade.walletEvm;
    if (!w) return { ok: false, ms: 0, pesan: "walletEvm kosong (tidak dijalankan)" };
    const r = await permintaanTandaTangan("GET", "/v1/trade/quote", {
      chain: "arc", from_address: w, input_token: "0x3600000000000000000000000000000000000000",
      output_token: "0x2ba0f44bdfc17fba30eda9cdbecb908ca45b043b", input_amount: "1000000", slippage: 20,
    }, null);
    return { ok: r.ok, ms: Date.now() - t0, pesan: r.ok ? "quote OK" : `HTTP ${r.http} ${String(r.raw ?? r.msg).replace(/\s+/g, " ").slice(0, 100)}` };
  } catch (err) {
    return { ok: false, ms: Date.now() - t0, pesan: String(err).slice(0, 120) };
  }
}

async function main(): Promise<void> {
  console.log(`mengukur ${RPC.length} RPC selama ${MENIT} menit (jeda ${JEDA_MS} ms)…`);
  const hasil = await Promise.all(RPC.map((r) => ukur(r.nama, r.url)));
  for (const h of hasil) console.log(`  ${h.nama}: n ${h.n} gagal ${h.gagal} · p50 ${f0(h.p50)} ms · p95 ${f0(h.p95)} ms`);
  const det = latensiDeteksi();
  const q = TANPA_QUOTE ? { ok: false, ms: 0, pesan: "dilewati (--tanpaQuote)" } : await quoteGmgn();
  console.log(`  quote GMGN arc $1: ${q.ok ? "OK" : "gagal"} dalam ${q.ms} ms — ${q.pesan}`);

  const b: string[] = [];
  const t = (s = ""): void => { b.push(s); };
  t(`# Riset N — uji latensi Arc (syarat (c) sebelum live)`);
  t();
  t(`Dijalankan ${new Date().toISOString()} · jendela pengukuran ${MENIT} menit · satu permintaan tiap ${JEDA_MS} ms per RPC.`);
  t();
  t(`## 1. Latensi RPC \`eth_blockNumber\``);
  t();
  t(`| RPC | sampel | gagal | p50 | p95 | p99 | min | maks |`);
  t(`|---|---|---|---|---|---|---|---|`);
  for (const h of hasil) t(`| ${h.nama} | ${h.n} | ${h.gagal} | ${f0(h.p50)} ms | ${f0(h.p95)} ms | ${f0(h.p99)} ms | ${f0(h.min)} ms | ${f0(h.maks)} ms |`);
  t();
  t(`> Ini biaya SATU perjalanan pulang-pergi ke RPC. Mengirim transaksi butuh setidaknya: baca state → susun → ` +
    `tanda tangan → broadcast → masuk blok (Arc ±0,5 dtk/blok). Jadi p95 di atas adalah LANTAI, bukan perkiraan ` +
    `waktu eksekusi.`);
  t();
  t(`## 2. Latensi deteksi nyata (blok ModifyLiquidity → kandidat tertulis)`);
  t();
  if (det) {
    t(`| n kandidat | p50 | p95 | min | maks | lolos saringan AS | ditolak karena sudah ada swap |`);
    t(`|---|---|---|---|---|---|---|`);
    t(`| ${det.n} | ${(det.p50 / 1000).toFixed(1)} dtk | ${(det.p95 / 1000).toFixed(1)} dtk | ${(det.min / 1000).toFixed(1)} dtk | ${(det.maks / 1000).toFixed(1)} dtk | ${det.lolos} | ${det.sudahSwap} |`);
    t();
    t(`> Jendela yang harus dimenangkan menurut Riset N: 2,5–10 dtk pada 149 dari 178 pool sel sah. Bandingkan ` +
      `dengan p50 di atas: selama job \`arc-swap\` berdenyut tiap 60 dtk, latensi deteksi TIDAK MUNGKIN di bawah ` +
      `jendela itu kecuali pool lahir persis sebelum tick. Kolom "ditolak karena sudah ada swap" adalah ukuran ` +
      `langsung berapa sering kita terlambat.`);
  } else {
    t(`Belum ada baris \`arc_as_kandidat\` (job \`arc-swap\` belum mengumpulkan kandidat, atau --db tidak diberikan).`);
  }
  t();
  t(`## 3. Quote GMGN Arc $1 (baca saja — TIDAK ada swap yang dieksekusi)`);
  t();
  t(`${q.ok ? "✅" : "❌"} ${q.pesan} · waktu jawab ${q.ms} ms`);
  t();
  t(`## 4. Yang BELUM terukur (jangan diisi tebakan)`);
  t();
  t(`- Waktu \`eth_sendRawTransaction\` sungguhan: butuh kunci privat + gas nyata. Belum pernah diukur di Arc.`);
  t(`- Waktu tanda tangan + broadcast lewat API GMGN Arc: endpoint quote diuji di §3, jalur \`tx/submit\` TIDAK ` +
    `disentuh sama sekali.`);
  t(`- Waktu masuk blok (inclusion) dan perilaku antrean saat pool baru ramai.`);
  t(`- Apakah pool $5–20k berasal dari satu template launchpad yang sama — pengirim ModifyLiquidity sudah ` +
    `disimpan di \`arc_pool_liq.pengirim\` untuk menjawab ini setelah data terkumpul.`);
  t();

  const dir = path.join(process.cwd(), "docs", "riset");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "hasil-n-latensi.md"), b.join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "hasil-n-latensi.json"), JSON.stringify({ dijalankan: new Date().toISOString(), menit: MENIT, jedaMs: JEDA_MS, rpc: hasil, deteksi: det, quote: q }, null, 2) + "\n");
  console.log(`\ndocs/riset/hasil-n-latensi.md ditulis.`);
}

main().catch((e) => { console.error("gagal:", e); process.exit(1); });
