// PIPA — SNAPSHOT BACA-SAJA produksi (permintaan PM Astra bagian B, 19 Sep 2026).
//   nice -n 19 npx tsx src2/alat/pipa-snapshot.ts [--ca <CA>] [--jam 24] [--json]
// Membuka DB `readonly` (tidak menjalankan migrasi, tidak menulis, tidak mengirim pesan, tidak ada jaringan).
// Ringan untuk server 1 core: setiap kueri diperiksa `EXPLAIN QUERY PLAN` dulu — kueri yang akan memindai tabel penuh
// DILEWATI dan dilaporkan "dilewati (tanpa indeks)"; tidak ada `lower(kolom)`.
// Isi: (1) sumber alpha terakhir & umur data per keluarga, (2) jumlah kandidat per tahap/status, (3) alasan berhenti
// teratas, (4) median waktu per tahap, (5) galat tercatat, (6) SATU jejak CA utuh.
import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR } from "../config.js";
import { kunciCa } from "../pipa/identitas.js";

const arg = (n: string): string | null => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] ?? null : null; };
const JAM = Number(arg("--jam") ?? 24);
const kini = Date.now();
const dari = kini - JAM * 3600e3;
const db = new Database(arg("--db") ?? path.join(DATA_DIR, "hunter.db"), { readonly: true, fileMustExist: true });
db.pragma("query_only = ON");

const adaTabel = (n: string): boolean => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
const adaKolom = (t: string, k: string): boolean => (db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).some((x) => x.name === k);
/** true bila rencana kueri memindai tabel penuh tanpa indeks. */
const pindaiPenuh = (sql: string, ...a: unknown[]): boolean => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(a as never[])) as Array<{ detail: string }>).some((r) => /^SCAN /.test(r.detail) && !/USING (COVERING )?INDEX/.test(r.detail));
const umur = (ms: number | null): string => { if (ms === null) return "❔"; const m = (kini - ms) / 60000; return m < 90 ? `${m.toFixed(0)} mnt` : m < 72 * 60 ? `${(m / 60).toFixed(1)} jam` : `${(m / 1440).toFixed(1)} hari`; };
const median = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((x, y) => x - y); const i = Math.floor(s.length / 2); return s.length % 2 ? s[i]! : (s[i - 1]! + s[i]!) / 2; };

const out: Record<string, unknown> = { dibuat: new Date(kini).toISOString(), jendelaJam: JAM };
if (!adaTabel("pipa_token")) { console.log("tabel pipa_token tidak ada — PIPA belum bermigrasi di DB ini"); process.exit(0); }

// (1) sumber terakhir per keluarga
const SUMBER: Array<[string, string, string, string]> = [
  ["A", "kol_alert", "pada", "arah = 'beli'"], ["A", "sinyal", "pada", "1"], ["A", "thesis_kol", "pada", "1"],
  ["B", "kol_call", "waktu", "1"], ["B", "leakme_sinyal", "pada", "1"], ["B", "tesis_ledger", "pada", "1"],
  ["C", "dex_trending", "ts", "1"], ["C", "semesta30", "masuk_pada", "1"],
  ["D", "badi_call", "pada", "1"], ["D", "badi_plan", "pada_antre", "1"], ["D", "rencana_bot", "pada", "1"],
];
const sumber: Array<Record<string, unknown>> = [];
for (const [kel, t, kol] of SUMBER) {
  if (!adaTabel(t) || !adaKolom(t, kol)) { sumber.push({ keluarga: kel, tabel: t, status: "tabel/kolom tidak ada" }); continue; }
  const qAkhir = `SELECT ${kol} x FROM ${t} ORDER BY ${kol} DESC LIMIT 1`;
  if (pindaiPenuh(qAkhir)) { sumber.push({ keluarga: kel, tabel: t, status: "dilewati (tanpa indeks waktu)" }); continue; }
  const akhir = (db.prepare(qAkhir).get() as { x: number } | undefined)?.x ?? null;
  const qN = `SELECT COUNT(*) n FROM ${t} WHERE ${kol} >= ?`;
  const n = pindaiPenuh(qN, dari) ? null : (db.prepare(qN).get(dari) as { n: number }).n;
  sumber.push({ keluarga: kel, tabel: t, terakhir: akhir === null ? null : new Date(akhir).toISOString(), umurData: umur(akhir), [`baris${JAM}j`]: n });
}
out.sumber = sumber;

// (2) kandidat per status
out.alpha = adaTabel("pipa_alpha") ? db.prepare("SELECT COUNT(*) tercatat, COALESCE(SUM(layak), 0) layak FROM pipa_alpha WHERE pertama_terlihat >= ?").get(dari) : null;
out.statusSemua = db.prepare("SELECT status, COUNT(*) n FROM pipa_token GROUP BY status ORDER BY n DESC").all();
out.statusJendela = db.prepare("SELECT status, jalur, COUNT(*) n FROM pipa_token WHERE dibuat_pada >= ? GROUP BY status, jalur ORDER BY n DESC").all(dari);
out.vonisPerTahap = Object.fromEntries(["t0", "t1", "t2", "t3"].map((t) => [t.toUpperCase(), db.prepare(`SELECT vonis_${t} vonis, COUNT(*) n FROM pipa_token WHERE dibuat_pada >= ? AND vonis_${t} IS NOT NULL GROUP BY vonis_${t}`).all(dari)]));
// T3D (PIPA-2: deep sesudah T3) — tanpa kolom vonis di pipa_token; dibaca dari pipa_nilai lewat indeks `pada`
(out.vonisPerTahap as Record<string, unknown>).T3D = db.prepare("SELECT vonis, COUNT(*) n FROM pipa_nilai WHERE pada >= ? AND tahap = 'T3D' GROUP BY vonis").all(dari);
out.deepT3D = { antre: (db.prepare("SELECT COUNT(*) n FROM pipa_token WHERE status = 'T3D_ANTRE'").get() as { n: number }).n, deepSejam: adaTabel("pipa_deep") ? (db.prepare("SELECT COUNT(*) n FROM pipa_deep WHERE pada >= ?").get(Date.now() - 3600e3) as { n: number }).n : null };
out.kartu = adaTabel("pipa_kartu") ? db.prepare("SELECT topik, tujuan, COUNT(*) n FROM pipa_kartu WHERE pada >= ? GROUP BY topik, tujuan").all(dari) : null;

// (3) alasan berhenti teratas
out.alasanBerhenti = db.prepare("SELECT tahap_berhenti tahap, status, substr(alasan, 1, 90) alasan, COUNT(*) n FROM pipa_token WHERE dibuat_pada >= ? AND tahap_berhenti IS NOT NULL GROUP BY tahap_berhenti, status, substr(alasan, 1, 90) ORDER BY n DESC LIMIT 15").all(dari);

// (4) median waktu per tahap (menit)
{
  const r = db.prepare("SELECT dibuat_pada d, pada_t0 t0, pada_t1 t1, pada_t2 t2, pada_t3 t3 FROM pipa_token WHERE dibuat_pada >= ? AND asal = 'alpha' LIMIT 5000").all(dari) as Array<Record<string, number | null>>;
  const beda = (a: string, b: string): number[] => r.filter((x) => x[a] != null && x[b] != null).map((x) => ((x[b] as number) - (x[a] as number)) / 60000);
  const m = (v: number[]): { n: number; medianMenit: number | null; maksMenit: number | null } => ({ n: v.length, medianMenit: median(v) === null ? null : Math.round((median(v) as number) * 10) / 10, maksMenit: v.length ? Math.round(Math.max(...v) * 10) / 10 : null });
  out.waktuPerTahap = { "antre→T0": m(beda("d", "t0")), "T0→T1": m(beda("t0", "t1")), "T1→T2": m(beda("t1", "t2")), "T2→T3": m(beda("t2", "t3")), "antre→T3": m(beda("d", "t3")) };
  out.klaimMasihJalan = db.prepare("SELECT status, COUNT(*) n, MIN(klaim_pada) tertua FROM pipa_token WHERE status LIKE '%_JALAN' GROUP BY status").all();
}

// (5) galat
out.galat = adaTabel("pipa_galat") ? db.prepare("SELECT tempat, COUNT(*) n, MAX(pada) terakhir, substr(MAX(pesan), 1, 120) contoh FROM pipa_galat WHERE pada >= ? GROUP BY tempat ORDER BY n DESC LIMIT 15").all(dari) : "tabel pipa_galat belum ada (migrasi 100 belum diterapkan)";
if (adaKolom("pipa_token", "ca_kunci_status")) out.kunciCa = db.prepare("SELECT COALESCE(ca_kunci_status, 'belum_diperiksa') status, COUNT(*) n FROM pipa_token GROUP BY 1").all();

// (6) satu jejak CA utuh: --ca, atau token terjauh terbaru
{
  const caArg = arg("--ca");
  const tok = (caArg
    ? db.prepare("SELECT * FROM pipa_token WHERE ca_kunci IN (?, ?) ORDER BY dibuat_pada DESC LIMIT 1").get(kunciCa(null, caArg), caArg.toLowerCase())
    : db.prepare("SELECT * FROM pipa_token WHERE asal = 'alpha' AND dibuat_pada >= ? ORDER BY (pada_t3 IS NOT NULL) DESC, (pada_t2 IS NOT NULL) DESC, (pada_t1 IS NOT NULL) DESC, dibuat_pada DESC LIMIT 1").get(dari)) as Record<string, unknown> | undefined;
  if (tok) {
    const nilai = db.prepare("SELECT tahap, pada, as_of, vonis, alasan, versi_aturan, length(nilai_json) nByte, nilai_json FROM pipa_nilai WHERE pipa_token_id = ? ORDER BY id").all(tok.id) as Array<Record<string, unknown>>;
    out.jejak = { token: tok, tahap: nilai.map((n) => ({ tahap: n.tahap, pada: new Date(n.pada as number).toISOString(), asOf: new Date(n.as_of as number).toISOString(), vonis: n.vonis, alasan: n.alasan, versi: n.versi_aturan, nilai: process.argv.includes("--json") ? JSON.parse(n.nilai_json as string) : `(${n.nByte} byte; --json untuk isi)` })) };
  } else out.jejak = null;
}

if (process.argv.includes("--json")) console.log(JSON.stringify(out, null, 1));
else {
  console.log(`PIPA SNAPSHOT (baca-saja) ${out.dibuat} · jendela ${JAM} jam`);
  console.log("\n1. SUMBER ALPHA (terakhir · umur data):"); for (const s of sumber) console.log(`   [${s.keluarga}] ${s.tabel}: ${s.status ?? `${s.terakhir} · ${s.umurData} lalu · ${s[`baris${JAM}j`] ?? "❔"} baris/${JAM} j`}`);
  console.log("\n2. KANDIDAT:", JSON.stringify(out.alpha)); console.log("   status (semua):", JSON.stringify(out.statusSemua)); console.log(`   status+jalur (${JAM} j):`, JSON.stringify(out.statusJendela)); console.log("   vonis per tahap:", JSON.stringify(out.vonisPerTahap)); console.log("   kartu:", JSON.stringify(out.kartu));
  console.log("\n3. ALASAN BERHENTI TERATAS:"); for (const a of out.alasanBerhenti as Array<Record<string, unknown>>) console.log(`   ${a.n}× @${a.tahap} ${a.status}: ${a.alasan}`);
  console.log("\n4. WAKTU PER TAHAP (menit):", JSON.stringify(out.waktuPerTahap)); console.log("   klaim masih JALAN:", JSON.stringify(out.klaimMasihJalan));
  console.log("\n5. GALAT:", JSON.stringify(out.galat)); if (out.kunciCa) console.log("   status kunci CA:", JSON.stringify(out.kunciCa));
  console.log("\n6. JEJAK SATU CA:"); const j = out.jejak as { token: Record<string, unknown>; tahap: Array<Record<string, unknown>> } | null;
  if (!j) console.log("   (tidak ada)"); else { console.log(`   $${j.token.symbol ?? "?"} (${j.token.chain}) ${j.token.ca} · status ${j.token.status} · jalur ${j.token.jalur ?? "❔"} · ${j.token.n_sumber} sumber`); for (const t of j.tahap) console.log(`   ${t.tahap} ${t.pada} [${t.versi}] ${t.vonis}: ${String(t.alasan ?? "-").slice(0, 260)}`); }
}
db.close();
