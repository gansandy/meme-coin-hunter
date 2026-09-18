// ============================================================================
// RAPOR REKAM JEJAK SUMBER BADI (grup MEMEBADI) — 18 Sep 2026.
//   npx tsx src2/alat/rapor-sumber-badi.ts [--db=<path>] [--hari=30]
//
// HANYA BACA + tulis kolom hasil di `badi_call` (pengukuran ulang). Tidak menyentuh posisi, tidak mengirim
// apa pun. Keluarannya adalah bahan `docs/riset/sumber-badi.md`.
//
// Yang membuat rapor ini berbeda dari "screenshot 28.8x" mereka:
//   • DENOMINATOR PENUH — setiap call yang kita lihat langsung ikut dihitung, termasuk yang gagal;
//   • KLAIM DIPISAH — kartu pamer mereka tidak pernah masuk statistik rekam jejak, hanya dipakai untuk
//     menghitung seberapa banyak call lain yang TIDAK mereka pamerkan pada periode yang sama;
//   • BASELINE — hit ≥2× mereka dibandingkan dengan populasi alert KOL kita sendiri pada jendela yang sama;
//   • KELAYAKAN EKSEKUSI — hit di layar tidak berarti apa-apa bila $8–$38 tidak bisa masuk-keluar.
// ============================================================================
import Database from "better-sqlite3";
import path from "node:path";
import { DATA_DIR } from "../config.js";
import { hitungHasilCall } from "../belajar/kolCall.js";
import { jumlahCallTerukur, ringkasBadi, ukurSemuaBadi, type RingkasBadi } from "../belajar/sumberBadi.js";

const arg = (n: string, d: string): string => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1] ?? d;
const HARI = Number(arg("hari", "30"));
const DB_PATH = arg("db", path.join(DATA_DIR, "hunter.db"));
const JAM = 3_600_000;

const db = new Database(DB_PATH, { readonly: false, fileMustExist: true });
const now = Date.now();
const sejak = now - HARI * 24 * JAM;

const adaTabel = (n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
if (!adaTabel("badi_call")) {
  console.log("Tabel badi_call belum ada (migrasi 086 belum jalan di DB ini). Tidak ada yang bisa dilaporkan.");
  process.exit(0);
}

const diukur = ukurSemuaBadi(db, now);
const pesan = db.prepare("SELECT COUNT(*) n FROM badi_pesan WHERE pada_pesan >= ?").get(sejak) as { n: number };
const perJenis = db.prepare(
  "SELECT jenis, COUNT(*) n FROM badi_pesan WHERE pada_pesan >= ? GROUP BY jenis ORDER BY n DESC",
).all(sejak) as Array<{ jenis: string; n: number }>;

const pct = (a: number, b: number): string => (b > 0 ? `${((a / b) * 100).toFixed(1)} %` : "—");
const baris = (r: RingkasBadi): string =>
  `| ${r.kanal} | ${r.n} | ${r.terukur} | ${r.hit2x} (${pct(r.hit2x, r.terukur)}) | ${r.hit5x} (${pct(r.hit5x, r.terukur)}) | ` +
  `${r.rug} (${pct(r.rug, r.terukur)}) | ${r.ddMedianPct?.toFixed(1) ?? "—"} | ${r.jedaMedianDetik ?? "—"} | ` +
  `${r.layak}/${r.takLayak}/${r.layakTakDiketahui} |`;

console.log(`# Rapor sumber BADI — ${new Date(now).toISOString().slice(0, 16)}Z (jendela ${HARI} hari)\n`);
console.log(`DB: ${DB_PATH} · pesan tercatat: ${pesan.n} · call diukur ulang kali ini: ${diukur}`);
console.log(`Call terukur yang KITA LIHAT LANGSUNG: ${jumlahCallTerukur(db)} (ambang naik status BD-1: 20)\n`);

console.log("## Pesan per jenis\n");
console.log("| jenis | n |\n|---|---|");
for (const p of perJenis) console.log(`| ${p.jenis} | ${p.n} |`);

const kepala = "\n| kanal | n call | terukur | ≥2× (72 j) | ≥5× | rug/−90 % 7 h | DD median % | jeda median dtk | layak/tidak/? |\n|---|---|---|---|---|---|---|---|---|";
console.log("\n## A. Call yang kita lihat LANGSUNG (denominator penuh — inilah rekam jejak yang sah)");
console.log(kepala);
const langsung = ringkasBadi(db, { dariKlaim: false, sejak });
for (const r of langsung) console.log(baris(r));
if (!langsung.length) console.log("| (belum ada) | 0 | 0 | — | — | — | — | — | — |");

console.log("\n## B. Kartu HASIL yang mereka pamerkan (KLAIM — bukan rekam jejak, hanya bahan uji selektivitas)");
console.log(kepala);
const klaim = ringkasBadi(db, { dariKlaim: true, sejak });
for (const r of klaim) console.log(baris(r));
if (!klaim.length) console.log("| (belum ada) | 0 | 0 | — | — | — | — | — | — |");

// --- Seberapa representatif kartu pamer? -----------------------------------
const nLangsung = langsung.reduce((a, r) => a + r.n, 0);
const nKlaim = klaim.reduce((a, r) => a + r.n, 0);
console.log("\n## C. Apakah kartu pamer representatif?\n");
if (nKlaim === 0 || nLangsung === 0) {
  console.log("Belum bisa dijawab: butuh kartu pamer DAN call langsung pada jendela yang sama.");
} else {
  console.log(`Pada jendela ini mereka memamerkan ${nKlaim} kartu hasil, sementara kita mencatat ${nLangsung} call ` +
    `yang mereka kirim sendiri. Rasio pamer = ${pct(nKlaim, nLangsung)} dari seluruh call — ` +
    `sisanya (${nLangsung - nKlaim}) tidak pernah muncul sebagai kartu hasil.`);
}

// --- Baseline: alert KOL kita sendiri pada jendela yang sama ----------------
console.log("\n## D. Baseline — populasi alert KOL kita sendiri, jendela yang sama\n");
if (!adaTabel("kol_alert")) {
  console.log("Tabel kol_alert tidak ada di DB ini — baseline tidak dihitung.");
} else {
  const alert = db.prepare(
    `SELECT a.pada, a.chain, a.ca, a.mcap_usd mcap, t.id tokenId
     FROM kol_alert a LEFT JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
     WHERE a.arah = 'beli' AND a.pada >= ? AND a.pada <= ? AND a.ca IS NOT NULL`,
  ).all(sejak, now - 72 * JAM) as Array<{ pada: number; chain: string | null; ca: string | null; mcap: number | null; tokenId: number | null }>;
  let n = 0, hit2 = 0, hit5 = 0;
  for (const a of alert) {
    if (a.tokenId == null) continue;
    const h = hitungHasilCall(db, { tokenId: a.tokenId, waktu: a.pada, zonaHi: null, mcapSaat: a.mcap, chain: a.chain, ca: a.ca }, now);
    if (!h.dasarUkur || h.puncak72j == null) continue;
    n++;
    const k = h.puncak72j / h.dasarUkur;
    if (k >= 2) hit2++;
    if (k >= 5) hit5++;
  }
  console.log(`alert beli terukur: ${n} · ≥2× 72 j: ${hit2} (${pct(hit2, n)}) · ≥5×: ${hit5} (${pct(hit5, n)})`);
  const bTot = langsung.reduce((a, r) => a + r.terukur, 0), bHit = langsung.reduce((a, r) => a + r.hit2x, 0);
  if (n > 0 && bTot > 0) {
    const rasio = (bHit / bTot) / (hit2 / n || Number.NaN);
    console.log(`BADI ≥2× ${pct(bHit, bTot)} vs baseline ${pct(hit2, n)} → rasio ${Number.isFinite(rasio) ? rasio.toFixed(2) : "—"}× (ambang BD-1: 1,20×)`);
  } else {
    console.log("Rasio belum bisa dihitung (salah satu populasi masih kosong).");
  }
}

db.close();
