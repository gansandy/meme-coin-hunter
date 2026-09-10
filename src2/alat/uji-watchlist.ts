// Uji penyusun watchlist mikro (runner/watchlist.ts) READONLY — tanpa RPC, tanpa menulis DB, tanpa memuat config
// (parameter = PARAM_BAWAAN, bisa diubah lewat opsi). 10 Sep 2026.
//   npx tsx src2/alat/uji-watchlist.ts --json watchlist-dump.json     → dump DB server readonly (tabel tokens/snapshots/
//        positions/sinyal/... dimuat ke SQLite in-memory dengan skema migrasi src2/db/migrations)
//   npx tsx src2/alat/uji-watchlist.ts --db data/hunter.db             → DB lokal dibuka READONLY
//   opsi: --chains robinhood,bsc  --kuota 60  --top 20  --lantai 5000 (liq minimum bila tidak ada di dump)
// Keluaran: komposisi tier per chain, 20 teratas per chain dengan alasan, anggota aktif yang akan keluar.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { PARAM_BAWAAN, susunWatchlistLengkap, type ParamWatchlist } from "../runner/watchlist.js";

const arg = (nama: string): string | null => { const i = process.argv.indexOf(nama); return i > 0 ? process.argv[i + 1] ?? null : null; };
const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface Dump { dibuat: number; lantai?: Record<string, number>; tabel: Record<string, Array<Record<string, unknown>>> }

function dbDariDump(d: Dump): Database.Database {
  const db = new Database(":memory:");
  const dir = path.join(__dirname, "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of fs.readFileSync(path.join(dir, f), "utf8").split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean)) db.prepare(stmt).run();
  }
  db.pragma("foreign_keys = OFF"); // dump parsial (positions → proposals, snapshots → tokens tak lengkap)
  let n = 0;
  for (const [tabel, rows] of Object.entries(d.tabel)) {
    if (!rows.length) continue;
    const kolomAda = new Set((db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name: string }>).map((c) => c.name));
    const kolom = Object.keys(rows[0]!).filter((k) => kolomAda.has(k));
    const ins = db.prepare(`INSERT OR IGNORE INTO ${tabel} (${kolom.join(",")}) VALUES (${kolom.map(() => "?").join(",")})`);
    db.transaction(() => { for (const r of rows) { ins.run(...kolom.map((k) => r[k] ?? null)); n++; } })();
  }
  console.log(`dump ${new Date(d.dibuat).toISOString()} dimuat: ${n} baris, tabel ${Object.keys(d.tabel).join(", ")}`);
  return db;
}

(async () => {
  const jsonPath = arg("--json"), dbPath = arg("--db");
  let db: Database.Database, now = Date.now();
  const p: ParamWatchlist = { ...PARAM_BAWAAN, lantaiLiq: {} };
  if (jsonPath) {
    const d = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as Dump;
    db = dbDariDump(d);
    now = d.dibuat;
    if (d.lantai) p.lantaiLiq = { ...d.lantai };
  } else if (dbPath) {
    db = new Database(dbPath, { readonly: true });
  } else { console.log("pakai --json <dump> atau --db <path>"); process.exit(1); }
  if (arg("--chains")) p.chains = arg("--chains")!.split(",");
  if (arg("--kuota")) p.maksPerChain = Number(arg("--kuota"));
  const lantai = Number(arg("--lantai") ?? 5000);
  for (const c of new Set([...p.chains, ...p.chainsMikro])) if (!(c in p.lantaiLiq)) p.lantaiLiq[c] = lantai;
  const top = Number(arg("--top") ?? 20);
  console.log(`param: chains ${p.chains.join(",")} kuota ${p.maksPerChain} lantai ${JSON.stringify(p.lantaiLiq)} pullback ${JSON.stringify(p.pullback)} | now ${new Date(now).toISOString()}`);

  const t0 = Date.now();
  const h = susunWatchlistLengkap(db, p, now);
  console.log(`susun: ${h.masuk.length} anggota, ${h.kandidat} kandidat, ${h.keluar.length} keluar, ${Date.now() - t0} ms\n`);
  for (const chain of new Set(h.masuk.map((m) => m.chain))) {
    const m = h.masuk.filter((x) => x.chain === chain);
    const per = [0, 1, 2, 3, 4].map((t) => `T${t} ${m.filter((x) => x.tier === t).length}`).join(", ");
    const sumber = new Map<string, number>();
    for (const x of m) for (const s of x.sumber) sumber.set(s, (sumber.get(s) ?? 0) + 1);
    console.log(`== ${chain}: ${m.length} anggota (${per}) | sumber: ${[...sumber].map(([s, n]) => `${s} ${n}`).join(", ")}`);
    const urut = [...m].sort((a, b) => a.tier - b.tier || b.prioritas - a.prioritas).slice(0, top);
    for (const x of urut) {
      console.log(`  T${x.tier} ${x.prioritas.toFixed(1).padStart(7)} $${(x.symbol ?? "?").padEnd(10)} ${x.address.slice(0, 10)}… liq ${Math.round((x.liq ?? 0) / 1e3)}k vol1h ${Math.round((x.vol1h ?? 0) / 1e3)}k smart ${x.smart ?? "-"} [${x.sumber.join("+")}] ${x.alasan.slice(0, 3).join("; ")}`);
    }
  }
  if (h.keluar.length) {
    console.log("\nKeluar:");
    for (const k of h.keluar) console.log(`  ${k.chain} T${k.tier} $${k.symbol ?? k.tokenId}: ${k.alasan}`);
  }
  process.exit(0);
})().catch((err) => { console.error("GAGAL:", String(err)); process.exit(1); });
