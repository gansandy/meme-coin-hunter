import path from "node:path";
import fs from "node:fs";
import Database from "better-sqlite3";
import { DATA_DIR } from "../config.js";
import { ambilStatusRh, ambilTapeRh, ambilTraderRh, type RhTapeRow, type RhTraderRow } from "../collectors/rhtrenches.js";

// UJI rhtrenches.com (10 Sep 2026): panggil /api/status, /api/tape, /api/traders sekali → ringkasan; lalu (DB READONLY)
//   (a) cocokkan alamat trader rhtrenches vs kv trader_inti & fomo_wallet chain robinhood: bila alamat rhtrenches
//       == alamat fomoscan untuk handle yang sama, sumber ini bisa dipercaya;
//   (b) latensi: ts trade rhtrenches vs kol_alert.pada copyfomo (handle+token sama, 24 jam terakhir) → median detik.
// Tidak menulis apa pun. Jalankan di server (DB produksi):  npx tsx src2/alat/uji-rhtrenches.ts
// DB lain: HUNTER_DB=/path/hunter.db npx tsx src2/alat/uji-rhtrenches.ts

const dbPath = process.env.HUNTER_DB ?? path.join(DATA_DIR, "hunter.db");

type Bukti = { token: string; simbol: string | null; alertPada: number; txPada: number; ukuranAlert: number; ukuranTx: number; tags?: string[]; verifikasi?: string };
type FomoWalletRow = { handle: string; chain: string; wallet: string; hits: number; bukti: string | null };
type AlertRow = { pada: number; handle: string; arah: string; symbol: string | null; chain: string | null; ca: string | null; size_usd: number | null };

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function persentil(xs: number[], p: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))]!;
}
const jam = (ms: number) => new Date(ms).toISOString().slice(11, 19);
const pendek = (a: string | null | undefined) => (a ? `${a.slice(0, 8)}…${a.slice(-4)}` : "-");

async function main(): Promise<void> {
  // ---------------------------------------------------------------- 1. API sekali
  const t0 = Date.now();
  const status = await ambilStatusRh();
  const tStatus = Date.now() - t0;
  const t1 = Date.now();
  const tape = await ambilTapeRh(500); // maks server 500 (~6 jam); dipakai juga untuk latensi
  const tTape = Date.now() - t1;
  const t2 = Date.now();
  const traders = await ambilTraderRh();
  const tTraders = Date.now() - t2;

  console.log("=== rhtrenches.com /api/status ===");
  console.log(`chain ${status.chain} (id ${status.chain_id}) · wallets ${status.wallets} · trades ${status.trades} · lag ${status.lag_seconds}s · last_block ${status.last_block} · viewers ${status.viewers} · provider ${status.provider}`);
  console.log(`latensi indexer: median ${status.latency?.median ?? "?"}s p90 ${status.latency?.p90 ?? "?"}s (n=${status.latency?.n ?? "?"}) · last_ts ${status.last_ts ? jam(status.last_ts * 1000) : "?"} · server_ts ${jam(status.server_ts * 1000)} · HTTP ${tStatus} ms`);

  console.log(`\n=== /api/tape?limit=500 (HTTP ${tTape} ms) — 20 terbaru ===`);
  const tape20 = tape.slice(0, 20);
  for (const r of tape20) {
    const umurJam = r.pair_created_at ? ((r.ts - r.pair_created_at) / 3600).toFixed(1) : "?";
    console.log(`${jam(r.ts * 1000)} ${r.side.padEnd(4)} $${String(Math.round(r.usd ?? 0)).padStart(6)} ${(r.handle ?? "?").padEnd(18)} ${(r.symbol ?? "?").padEnd(10)} mcap $${Math.round(r.mcap ?? 0).toLocaleString("en-US").padStart(11)} liq $${Math.round(r.liquidity ?? 0).toLocaleString("en-US").padStart(9)} umur ${umurJam}j${r.new_position ? " BARU" : ""}${r.is_stock ? " saham" : ""}${r.flags?.length ? ` [${r.flags.join(", ")}]` : ""}`);
  }
  if (tape.length > 0) {
    const tertua = tape[tape.length - 1]!;
    const handles = new Set(tape.map((r) => (r.handle ?? "").toLowerCase()).filter(Boolean));
    const beli = tape.filter((r) => r.side === "buy").length;
    console.log(`total ${tape.length} fill (${beli} beli / ${tape.length - beli} jual), ${handles.size} handle, rentang ${jam(tertua.ts * 1000)} → ${jam(tape[0]!.ts * 1000)} UTC`);
  }

  console.log(`\n=== /api/traders (HTTP ${tTraders} ms) ===`);
  const aktif = traders.filter((t) => t.active);
  console.log(`${traders.length} trader (${aktif.length} aktif). 10 net_pnl tertinggi:`);
  for (const t of [...traders].sort((a, b) => (b.net_pnl ?? 0) - (a.net_pnl ?? 0)).slice(0, 10)) {
    console.log(`  ${(t.handle ?? "?").padEnd(18)} ${pendek(t.address)} net $${Math.round(t.net_pnl ?? 0).toLocaleString("en-US").padStart(9)} fills ${String(t.fills ?? 0).padStart(4)} win ${t.win_rate == null ? "  -  " : `${Math.round(t.win_rate * 100)}%`.padStart(5)} ${t.state ?? ""}`);
  }

  // ---------------------------------------------------------------- 2. DB readonly
  if (!fs.existsSync(dbPath)) {
    console.log(`\nDB ${dbPath} tidak ada — banding fomo_wallet/kol_alert dilewati (jalankan di server atau set HUNTER_DB).`);
    return;
  }
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  bandingWallet(db, traders);
  bandingLatensi(db, tape);
  db.close();
}

function bandingWallet(db: Database.Database, traders: RhTraderRow[]): void {
  const inti = new Set<string>();
  try {
    const row = db.prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string } | undefined;
    for (const h of (row ? (JSON.parse(row.value) as string[]) : [])) inti.add(h.toLowerCase());
  } catch { /* kv kosong */ }
  const fomo = db.prepare("SELECT handle, chain, wallet, hits, bukti FROM fomo_wallet WHERE chain = 'robinhood'").all() as FomoWalletRow[];

  const rhByHandle = new Map<string, RhTraderRow[]>();
  for (const t of traders) {
    const h = (t.handle ?? "").toLowerCase();
    if (!h) continue;
    const arr = rhByHandle.get(h) ?? [];
    arr.push(t);
    rhByHandle.set(h, arr);
  }
  const fomoByHandle = new Map<string, Array<{ wallet: string; hits: number; jenis: string }>>();
  for (const f of fomo) {
    let bukti: Bukti[] = [];
    try { bukti = JSON.parse(f.bukti ?? "[]") as Bukti[]; } catch { /* abaikan */ }
    const jenis = bukti.some((b) => b.verifikasi === "fomoscan") ? "fomoscan" : bukti.some((b) => b.verifikasi === "onchain") ? "onchain" : "lain";
    const h = f.handle.toLowerCase();
    const arr = fomoByHandle.get(h) ?? [];
    arr.push({ wallet: f.wallet.toLowerCase(), hits: f.hits, jenis });
    fomoByHandle.set(h, arr);
  }

  console.log(`\n=== Banding alamat: rhtrenches (${rhByHandle.size} handle) vs kv trader_inti (${inti.size}) vs fomo_wallet robinhood (${fomo.length} baris, ${fomoByHandle.size} handle) ===`);
  const c = { intiDiRh: 0, intiTidakDiRh: 0, fomoscanSama: 0, fomoscanBeda: 0, onchainSama: 0, onchainBeda: 0, lainSama: 0, lainBeda: 0, fomoTanpaRh: 0 };
  const baris: string[] = [];
  const semuaHandle = new Set<string>([...inti, ...fomoByHandle.keys()]);
  for (const h of [...semuaHandle].sort()) {
    const rh = rhByHandle.get(h) ?? [];
    const fw = fomoByHandle.get(h) ?? [];
    const isInti = inti.has(h);
    if (isInti) rh.length ? c.intiDiRh++ : c.intiTidakDiRh++;
    if (rh.length === 0) {
      if (fw.length) c.fomoTanpaRh++;
      baris.push(`${h.padEnd(18)} ${isInti ? "INTI" : "    "} rh: -                    fw: ${fw.map((x) => `${pendek(x.wallet)}(${x.jenis},${x.hits})`).join(" ") || "-"}   → rhtrenches tidak mengindeks`);
      continue;
    }
    const rhAddr = new Set(rh.map((t) => t.address.toLowerCase()));
    if (fw.length === 0) {
      baris.push(`${h.padEnd(18)} ${isInti ? "INTI" : "    "} rh: ${[...rhAddr].map(pendek).join(",")} fw: -   → belum ada di fomo_wallet`);
      continue;
    }
    const hasil: string[] = [];
    for (const x of fw) {
      const sama = rhAddr.has(x.wallet);
      if (x.jenis === "fomoscan") sama ? c.fomoscanSama++ : c.fomoscanBeda++;
      else if (x.jenis === "onchain") sama ? c.onchainSama++ : c.onchainBeda++;
      else sama ? c.lainSama++ : c.lainBeda++;
      hasil.push(`${pendek(x.wallet)}(${x.jenis},${x.hits}) ${sama ? "SAMA" : "beda"}`);
    }
    baris.push(`${h.padEnd(18)} ${isInti ? "INTI" : "    "} rh: ${[...rhAddr].map(pendek).join(",")} fw: ${hasil.join(" | ")}`);
  }
  for (const b of baris) console.log(b);
  console.log("\nRingkasan kecocokan:");
  console.log(`  trader inti: ${inti.size}; diindeks rhtrenches ${c.intiDiRh}, tidak ${c.intiTidakDiRh}`);
  console.log(`  fomo_wallet bukti FOMOSCAN vs rhtrenches: sama ${c.fomoscanSama}, beda ${c.fomoscanBeda}  ← kunci kepercayaan sumber`);
  console.log(`  fomo_wallet bukti onchain (≥1) vs rhtrenches: sama ${c.onchainSama}, beda ${c.onchainBeda}`);
  console.log(`  fomo_wallet bukti lain vs rhtrenches: sama ${c.lainSama}, beda ${c.lainBeda}`);
  console.log(`  handle fomo_wallet yang tidak diindeks rhtrenches: ${c.fomoTanpaRh}`);
  const rhSaja = [...rhByHandle.keys()].filter((h) => !fomoByHandle.has(h));
  console.log(`  handle rhtrenches yang belum ada di fomo_wallet: ${rhSaja.length}${rhSaja.length ? ` (mis. ${rhSaja.slice(0, 12).join(", ")}${rhSaja.length > 12 ? ", …" : ""})` : ""}`);
}

function bandingLatensi(db: Database.Database, tapeApi: RhTapeRow[]): void {
  const now = Date.now();
  const sejak = now - 24 * 3600_000;
  const alerts = db
    .prepare("SELECT pada, handle, arah, symbol, chain, ca, size_usd FROM kol_alert WHERE pada > ? AND ca IS NOT NULL AND (chain IS NULL OR lower(chain) IN ('robinhood', 'rh', 'hood')) ORDER BY pada")
    .all(sejak) as AlertRow[];
  // Fill rhtrenches: gabungan tape API (≤500 terbaru) + tabel rh_tape bila kolektor sudah pernah jalan
  type Fill = { ts: number; handle: string; token: string; side: string; usd: number | null; sumber: string };
  const fills: Fill[] = tapeApi
    .filter((r) => r.handle && r.token)
    .map((r) => ({ ts: r.ts * 1000, handle: r.handle!.toLowerCase(), token: r.token!.toLowerCase(), side: r.side, usd: r.usd, sumber: "api" }));
  let nTabel = 0;
  try {
    const rows = db.prepare("SELECT ts_ms, handle, token, side, usd FROM rh_tape WHERE ts_ms > ? AND handle IS NOT NULL AND token IS NOT NULL").all(sejak) as Array<{ ts_ms: number; handle: string; token: string; side: string; usd: number | null }>;
    nTabel = rows.length;
    for (const r of rows) fills.push({ ts: r.ts_ms, handle: r.handle.toLowerCase(), token: r.token.toLowerCase(), side: r.side, usd: r.usd, sumber: "db" });
  } catch { /* tabel rh_tape belum ada (migrasi 040 belum diterapkan) */ }
  const kunci = new Map<string, Fill[]>();
  for (const f of fills) {
    const k = `${f.handle}|${f.token}|${f.side}`;
    const arr = kunci.get(k) ?? [];
    arr.push(f);
    kunci.set(k, arr);
  }
  const selisih: number[] = [];
  const contoh: string[] = [];
  let tanpaPasangan = 0;
  for (const a of alerts) {
    const side = a.arah === "beli" ? "buy" : a.arah === "jual" ? "sell" : null;
    if (!side) continue;
    const k = `${a.handle.toLowerCase()}|${(a.ca ?? "").toLowerCase()}|${side}`;
    const kandidat = kunci.get(k);
    if (!kandidat) { tanpaPasangan++; continue; }
    // fill terdekat dalam jendela −60 mnt … +10 mnt terhadap alert (fill semestinya SEBELUM alert)
    let terbaik: Fill | null = null;
    for (const f of kandidat) {
      const d = a.pada - f.ts;
      if (d < -10 * 60_000 || d > 60 * 60_000) continue;
      if (!terbaik || Math.abs(d) < Math.abs(a.pada - terbaik.ts)) terbaik = f;
    }
    if (!terbaik) { tanpaPasangan++; continue; }
    const dDtk = (a.pada - terbaik.ts) / 1000;
    selisih.push(dDtk);
    if (contoh.length < 15) contoh.push(`  ${jam(terbaik.ts)} fill ${a.handle.padEnd(16)} ${(a.symbol ?? "?").padEnd(10)} ${side} $${Math.round(terbaik.usd ?? 0).toString().padStart(6)} → alert ${jam(a.pada)} $${Math.round(a.size_usd ?? 0).toString().padStart(6)} : copyfomo terlambat ${dDtk.toFixed(1)} dtk (${terbaik.sumber})`);
  }
  const rentangFill = fills.length ? `${jam(Math.min(...fills.map((f) => f.ts)))} → ${jam(Math.max(...fills.map((f) => f.ts)))}` : "-";
  console.log(`\n=== Latensi: ts fill rhtrenches vs kol_alert.pada copyfomo (24 jam terakhir, handle+token+arah sama) ===`);
  console.log(`alert copyfomo 24 jam: ${alerts.length}; fill rhtrenches: ${tapeApi.length} dari API + ${nTabel} dari rh_tape (rentang ${rentangFill} UTC)`);
  console.log(`pasangan cocok: ${selisih.length}; alert tanpa pasangan (di luar rentang tape / trader tidak diindeks): ${tanpaPasangan}`);
  if (selisih.length) {
    console.log(`selisih (alert − fill): median ${median(selisih)!.toFixed(1)} dtk · p10 ${persentil(selisih, 10)!.toFixed(1)} · p90 ${persentil(selisih, 90)!.toFixed(1)} · min ${Math.min(...selisih).toFixed(1)} · maks ${Math.max(...selisih).toFixed(1)}`);
    console.log(`  (+ = copyfomo datang SETELAH ts on-chain fill; ts fill = waktu blok, bukan waktu rhtrenches mengirim — tambahkan lag indexer ~1 dtk untuk jeda nyata)`);
    for (const c of contoh) console.log(c);
  } else {
    console.log("tidak ada pasangan — mungkin kol_alert kosong 24 jam terakhir atau chain alert bukan robinhood.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("uji-rhtrenches gagal:", err);
    process.exit(1);
  });
