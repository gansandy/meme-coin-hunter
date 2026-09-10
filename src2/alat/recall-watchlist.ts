// RECALL WATCHLIST (10 Sep 2026, rencana cari-runner §5). Harian / manual, DB SAJA (readonly), tanpa RPC.
// Dari token_snapshots SEMUA token chain runner (bukan hanya yang bermikro — ini yang membebaskan dari bias "sudah dipilih F"):
// runner nyata = harga naik ≥ 3× dalam 6 jam (snapshot 15 mnt) → apakah token ada di mikro_watch SEBELUM lari? tier? state
// tertinggi? ENTRY? → tertangkap / terlambat (masuk watch sesudah lari) / terlewat-kuota (terlihat di DB tetapi tidak di
// watchlist) / terlewat-tidak-terlihat-DB (token belum ada di DB / tanpa snapshot sebelum lari).
//   npx tsx src2/alat/recall-watchlist.ts [--db data/hunter.db] [--jam 48] [--chains robinhood,bsc] [--kali 3] [--liqMin 5000] [--mcapMin 20000]
//   npx tsx src2/alat/recall-watchlist.ts --json rw-recall.json   ← dump readonly dari server (skrip rw_recall_*.cjs)
// Tanpa --db/--json: memakai DB bot (getDb; alat ini hanya SELECT). Saringan titik mulai lari: liq >= liqMin & mcap >= mcapMin
// (tanpa ini token launchpad yang "3x" dari harga debu ikut terhitung); puncak <= 200x (glitch umpan dibuang).
import fs from "node:fs";
import Database from "better-sqlite3";

interface TokenRecall { id: number; chain: string; symbol: string | null; first_seen_at: number; pair_created_at: number | null; status: string | null; snap: Array<[number, number, number | null, number | null]> }
interface BarisWatch { token_id: number; chain: string; tier: number; masuk_pada: number; keluar_pada: number | null; alasan_keluar: string | null; state_pra: string; skor_terakhir: number | null }
interface Sumber { tabel: { mikro_watch: boolean; runner_kandidat: boolean; runner_state_token: boolean }; tokens: TokenRecall[]; watch: BarisWatch[]; kandidat: Array<{ token_id: number; dinilai_pada: number; state_ke: string; status: string; skor: number | null }>; stateMaks: Array<{ token_id: number; state_pra: string; ts: number }>; mikro: Array<{ token_id: number; ts0: number }> }

const arg = process.argv.slice(2);
const ambil = (k: string): string | null => { const i = arg.indexOf(k); return i >= 0 && i + 1 < arg.length ? arg[i + 1]! : null; };
const jam = Number(ambil("--jam") ?? 48);
const chains = (ambil("--chains") ?? "robinhood,bsc").split(",");
const kali = Number(ambil("--kali") ?? 3);
const liqMin = Number(ambil("--liqMin") ?? 5000);
const mcapMin = Number(ambil("--mcapMin") ?? 20000);
const URUT = ["WATCH", "SETUP", "KANDIDAT", "ENTRY"];

function dariDb(db: Database.Database): Sumber {
  const now = Date.now();
  const ada = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  const tanda = chains.map(() => "?").join(",");
  const toks = db.prepare(`SELECT id, chain, symbol, first_seen_at, pair_created_at, status FROM tokens WHERE chain IN (${tanda}) AND id IN (SELECT token_id FROM token_snapshots WHERE ts > ? GROUP BY token_id HAVING COUNT(*) >= 2)`).all(...chains, now - jam * 3600e3) as Array<Omit<TokenRecall, "snap">>;
  const qS = db.prepare("SELECT ts, price_usd, liquidity_usd, mcap_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
  const tabel = { mikro_watch: ada("mikro_watch"), runner_kandidat: ada("runner_kandidat"), runner_state_token: ada("runner_state_token") };
  return {
    tabel,
    tokens: toks.map((t) => ({ ...t, snap: (qS.all(t.id, now - jam * 3600e3) as Array<{ ts: number; price_usd: number; liquidity_usd: number | null; mcap_usd: number | null }>).map((r) => [r.ts, r.price_usd, r.liquidity_usd, r.mcap_usd]) })),
    watch: tabel.mikro_watch ? (db.prepare("SELECT token_id, chain, tier, masuk_pada, keluar_pada, alasan_keluar, state_pra, skor_terakhir FROM mikro_watch").all() as BarisWatch[]) : [],
    kandidat: tabel.runner_kandidat ? (db.prepare("SELECT token_id, dinilai_pada, state_ke, status, skor FROM runner_kandidat WHERE dinilai_pada > ?").all(now - (jam + 6) * 3600e3) as Sumber["kandidat"]) : [],
    stateMaks: tabel.runner_state_token ? (db.prepare("SELECT token_id, state_pra, MIN(ts) ts FROM runner_state_token WHERE ts > ? GROUP BY token_id, state_pra").all(now - (jam + 6) * 3600e3) as Sumber["stateMaks"]) : [],
    mikro: db.prepare("SELECT token_id, MIN(ts) ts0 FROM mikro_token WHERE ts > ? GROUP BY token_id").all(now - (jam + 6) * 3600e3) as Sumber["mikro"],
  };
}

export interface HasilRecall { id: number; chain: string; symbol: string | null; mulaiLari: number; hargaMulai: number; puncakKali: number; kategori: "tertangkap" | "terlambat" | "terlewat-kuota" | "terlewat-tidak-terlihat-DB"; tier: number | null; stateTertinggi: string | null; entry: boolean; bermikro: boolean; catatan: string }

/** Runner nyata: titik pertama t dengan max harga (t, t+6j] / harga(t) ≥ kali. */
export function cariLari(snap: Array<[number, number, number | null, number | null]>, kali: number, liqMinUsd = 0, mcapMinUsd = 0): { ts: number; harga: number; puncakKali: number } | null {
  for (let i = 0; i < snap.length; i++) {
    const [ts, h, liq, mcap] = snap[i]!;
    if ((liq ?? 0) < liqMinUsd || (mcap ?? 0) < mcapMinUsd) continue;
    let maks = 0;
    for (let j = i + 1; j < snap.length && snap[j]![0] <= ts + 6 * 3600e3; j++) maks = Math.max(maks, snap[j]![1]);
    if (h > 0 && maks / h >= kali && maks / h <= 200) return { ts, harga: h, puncakKali: maks / h };
  }
  return null;
}

export function nilaiRecall(s: Sumber): HasilRecall[] {
  const watchPer = new Map<number, BarisWatch>();
  for (const w of s.watch) watchPer.set(w.token_id, w);
  const mikroPer = new Map(s.mikro.map((m) => [m.token_id, m.ts0]));
  const out: HasilRecall[] = [];
  for (const t of s.tokens) {
    const lari = cariLari(t.snap, kali, liqMin, mcapMin);
    if (!lari) continue;
    const w = watchPer.get(t.id) ?? null;
    const states = [...s.stateMaks.filter((x) => x.token_id === t.id && x.ts <= lari.ts + 6 * 3600e3).map((x) => x.state_pra), ...s.kandidat.filter((x) => x.token_id === t.id && x.dinilai_pada <= lari.ts + 6 * 3600e3).map((x) => x.state_ke)];
    const tertinggi = states.length ? states.reduce((a, b) => (URUT.indexOf(b) > URUT.indexOf(a) ? b : a)) : null;
    const entry = s.kandidat.some((x) => x.token_id === t.id && x.state_ke === "ENTRY" && x.dinilai_pada <= lari.ts + 6 * 3600e3);
    const adaSnapSebelum = t.snap.some((x) => x[0] < lari.ts - 5 * 60_000);
    let kategori: HasilRecall["kategori"]; let catatan = "";
    if (w && w.masuk_pada <= lari.ts) { kategori = "tertangkap"; catatan = `masuk watch ${Math.round((lari.ts - w.masuk_pada) / 60_000)} mnt sebelum lari`; }
    else if (w) { kategori = "terlambat"; catatan = `masuk watch ${Math.round((w.masuk_pada - lari.ts) / 60_000)} mnt SESUDAH lari`; }
    else if (adaSnapSebelum && t.first_seen_at < lari.ts - 5 * 60_000) { kategori = "terlewat-kuota"; catatan = `terlihat di DB ${Math.round((lari.ts - t.first_seen_at) / 60_000)} mnt sebelum lari, tidak di watchlist${s.tabel.mikro_watch ? "" : " (tabel mikro_watch belum ada)"}`; }
    else { kategori = "terlewat-tidak-terlihat-DB"; catatan = "tanpa snapshot sebelum lari (ditemukan saat/sesudah lari)"; }
    out.push({ id: t.id, chain: t.chain, symbol: t.symbol, mulaiLari: lari.ts, hargaMulai: lari.harga, puncakKali: lari.puncakKali, kategori, tier: w?.tier ?? null, stateTertinggi: tertinggi, entry, bermikro: (mikroPer.get(t.id) ?? Infinity) <= lari.ts, catatan });
  }
  return out.sort((a, b) => a.mulaiLari - b.mulaiLari);
}

async function utama(): Promise<void> {
  const jsonPath = ambil("--json");
  const dbPath = ambil("--db");
  let s: Sumber;
  if (jsonPath) s = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as Sumber;
  else if (dbPath) s = dariDb(new Database(dbPath, { readonly: true }));
  else {
    // DB bot (alat dijalankan harian di server dengan DB bot). Impor dinamis supaya mode --json/--db tidak memuat config.
    const { getDb } = await import("../db/database.js");
    s = dariDb(getDb());
  }
  const hasil = nilaiRecall(s);
  console.log(`Recall watchlist — ${s.tokens.length} token ${chains.join("/")} dengan snapshot ${jam} jam; runner nyata (≥${kali}× dalam 6 jam, liq ≥ $${liqMin} & mcap ≥ $${mcapMin} saat mulai): ${hasil.length}; tabel mikro_watch ${s.tabel.mikro_watch ? "ada (" + s.watch.length + " baris)" : "BELUM ADA"}, runner_kandidat ${s.tabel.runner_kandidat ? s.kandidat.length + " baris" : "belum ada"}`);
  for (const h of hasil) {
    console.log(`  ${new Date(h.mulaiLari).toISOString().slice(5, 16)} $${String(h.symbol ?? "?").padEnd(11).slice(0, 11)} ${h.chain.slice(0, 3)} puncak ${h.puncakKali.toFixed(1)}× | ${h.kategori.padEnd(26)} tier ${h.tier ?? "-"} state ${h.stateTertinggi ?? "-"}${h.entry ? " ENTRY" : ""}${h.bermikro ? " (bermikro)" : ""} — ${h.catatan}`);
  }
  const kat = ["tertangkap", "terlambat", "terlewat-kuota", "terlewat-tidak-terlihat-DB"] as const;
  console.log("\nRingkasan: " + kat.map((k) => `${k} ${hasil.filter((h) => h.kategori === k).length}`).join(" · ") + ` · bermikro (posisi F) ${hasil.filter((h) => h.bermikro).length}/${hasil.length}`);
  for (const c of chains) { const sub = hasil.filter((h) => h.chain === c); if (sub.length) console.log(`  ${c}: ${sub.length} runner — ` + kat.map((k) => `${k} ${sub.filter((h) => h.kategori === k).length}`).join(", ")); }
  const tertangkap = hasil.filter((h) => h.kategori === "tertangkap");
  if (tertangkap.length) console.log(`  di antara yang tertangkap: state tertinggi ` + URUT.map((st) => `${st} ${tertangkap.filter((h) => h.stateTertinggi === st).length}`).join(", ") + `, ENTRY ${tertangkap.filter((h) => h.entry).length}`);
  console.log("Catatan: snapshot token biasa hanya tiap 15 mnt → 'mulai lari' kasar; token yang tidak punya snapshot sebelum lari memang tidak bisa ditangkap oleh watchlist DB-only.");
}

utama().catch((err) => { console.error(String(err)); process.exit(1); });
