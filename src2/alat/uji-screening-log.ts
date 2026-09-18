// ============================================================================================================
// UJI SCREENING LOG (`/log`) — 18 Sep 2026.
//
// Yang dibuktikan di sini adalah KONTRAK tampilannya, bukan rumus:
//   1. Tiga jalur (pipa / shadow / rekening) benar-benar tergabung dan urut waktu turun.
//   2. CA ditulis PENUH, tidak dipotong.
//   3. TIDAK ADA HARGA MENTAH yang bocor — tidak ada nominal $, tidak ada mcap, tidak ada harga desimal.
//   4. Cacah gerbang diambil dari `jejak_json` yang nyata, bukan dikarang.
//   5. Verdict dipetakan benar: LOLOS→LULUS, TAHAN→OBSERVASI, TOLAK→TOLAK, TIDAK_TAHU→TIDAK_TAHU.
//   6. `n` dibatasi 1–50 dan baris tidak disaring (baris membosankan tetap muncul).
//
//   npx tsx src2/alat/uji-screening-log.ts
// ============================================================================================================
import Database from "better-sqlite3";
import { ambilScreeningLog, cacahGerbang, labelAlasan, teksScreeningLog, jamWib } from "../belajar/screeningLog.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean, info = ""): void => {
  if (ok) { lulus++; console.log("  ✓", nama); } else { gagal++; console.log("  ✗", nama, info); }
};

const T0 = Date.UTC(2026, 8, 18, 5, 0, 0); // 18 Sep 2026 12:00 WIB

function dbUji(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE tokens (id INTEGER PRIMARY KEY, chain TEXT, address TEXT, symbol TEXT);
    CREATE TABLE keputusan (id INTEGER PRIMARY KEY, token_id INTEGER, pada INTEGER, mode TEXT, hasil TEXT,
      gerbang_penahan TEXT, skor REAL, persona TEXT, jejak_json TEXT);
    CREATE TABLE observasi_ledger (id INTEGER PRIMARY KEY, pada INTEGER, varian TEXT, chain TEXT, ca TEXT,
      symbol TEXT, status TEXT, observed_score REAL, observed_max REAL, alasan TEXT, missing_required TEXT);
    CREATE TABLE peluang_percobaan (id INTEGER PRIMARY KEY, pada INTEGER, kebijakan TEXT, varian TEXT,
      sumber TEXT, chain TEXT, ca TEXT, symbol TEXT, status TEXT, alasan TEXT);
  `);
  const CA_SOL = "9xQeWvG816bUx9EPa2hYLQKxFPpZzZ8sV3hM2kR7dT4n";
  const CA_EVM = "0xd4aae326ddd1a2537a92c00e6576e4605e5d1e18";
  db.prepare("INSERT INTO tokens VALUES (?,?,?,?)").run(1, "solana", CA_SOL, "MEOW");
  db.prepare("INSERT INTO tokens VALUES (?,?,?,?)").run(2, "robinhood", CA_EVM, "AU");

  const jejak = (n: number, penahan: string | null) =>
    JSON.stringify({
      gerbang: Array.from({ length: n }, (_, i) => ({
        nama: i === 0 && penahan ? penahan : `g${i}`,
        hasil: i === 0 && penahan ? "TAHAN" : "LOLOS",
        alasan: i === 0 && penahan ? "likuiditas $9,474 < $20,000" : "aman",
      })),
    });

  db.prepare("INSERT INTO keputusan VALUES (?,?,?,?,?,?,?,?,?)")
    .run(1, 1, T0 - 10 * 60_000, "AKTIF", "TAHAN", "syaratPasar", 74, "SEIMBANG", jejak(9, "syaratPasar"));
  db.prepare("INSERT INTO keputusan VALUES (?,?,?,?,?,?,?,?,?)")
    .run(2, 2, T0 - 20 * 60_000, "AKTIF", "LOLOS", null, 88, "SEIMBANG", jejak(8, null));
  db.prepare("INSERT INTO keputusan VALUES (?,?,?,?,?,?,?,?,?)")
    .run(3, 2, T0 - 30 * 60_000, "AKTIF", "TOLAK", "distribusi", 91, "SEIMBANG", jejak(8, "distribusi"));
  db.prepare("INSERT INTO keputusan VALUES (?,?,?,?,?,?,?,?,?)")
    .run(4, 1, T0 - 40 * 60_000, "AKTIF", "TIDAK_TAHU", "keamanan", null, "SEIMBANG", null);

  db.prepare("INSERT INTO observasi_ledger VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(1, T0 - 15 * 60_000, "SW", "solana", CA_SOL, "MEOW", "observasi", 30, 60, "sideways belum reclaim", '["MISSING_HISTORY"]');
  db.prepare("INSERT INTO observasi_ledger VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(2, T0 - 50 * 60_000, "BG", "robinhood", CA_EVM, "AU", "ditolak", 10, 50, "bundle 68 % + dev 21 %", "[]");

  db.prepare("INSERT INTO peluang_percobaan VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(1, T0 - 5 * 60_000, "KW:BUY:X1", "KW", "kawanan", "solana", CA_SOL, "MEOW", "rejected", "modal habis $38.00");
  db.prepare("INSERT INTO peluang_percobaan VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(2, T0 - 60 * 60_000, "KW:BUY:X2", "KW", "kawanan", "robinhood", CA_EVM, "AU", "filled", null);
  return db;
}

console.log("── 1. Gabungan tiga jalur, urut waktu ──");
{
  const db = dbUji();
  const baris = ambilScreeningLog(db, 20, T0);
  cek("8 baris dari tiga jalur", baris.length === 8, `n=${baris.length}`);
  cek("urut waktu TURUN", baris.every((b, i) => i === 0 || baris[i - 1]!.pada >= b.pada));
  cek("baris terbaru = rekening (5 mnt lalu)", baris[0]!.jalur === "rekening", baris[0]!.jalur);
  const jalur = new Set(baris.map((b) => b.jalur));
  cek("ketiga jalur muncul", jalur.has("pipa") && jalur.has("shadow") && jalur.has("rekening"));
  cek("baris membosankan (syaratPasar) TIDAK disaring", baris.some((b) => b.gerbang === "syaratPasar"));
}

console.log("── 2. Verdict & cacah gerbang ──");
{
  const db = dbUji();
  const baris = ambilScreeningLog(db, 20, T0);
  const pipa = baris.filter((b) => b.jalur === "pipa");
  cek("LOLOS → LULUS", pipa.some((b) => b.verdict === "LULUS" && b.gerbang === null));
  cek("TAHAN → OBSERVASI", pipa.some((b) => b.verdict === "OBSERVASI" && b.gerbang === "syaratPasar"));
  cek("TOLAK → TOLAK walau skor 91 (hard FAIL mengalahkan skor)",
    pipa.some((b) => b.verdict === "TOLAK" && b.skor === 91));
  cek("TIDAK_TAHU tetap TIDAK_TAHU, skor null → —", pipa.some((b) => b.verdict === "TIDAK_TAHU" && b.skor === null));
  cek("cacah gerbang dibaca dari jejak (9 dan 8)",
    pipa.some((b) => b.nGerbang === 9) && pipa.some((b) => b.nGerbang === 8));
  cek("jejak hilang → cacah null (bukan 0)", pipa.some((b) => b.nGerbang === null));
  cek("cacahGerbang menolak JSON rusak", cacahGerbang("{bukan json") === null);
  const shadow = baris.filter((b) => b.jalur === "shadow");
  cek("shadow ditolak → TOLAK", shadow.some((b) => b.verdict === "TOLAK"));
  cek("skor shadow dinormalkan ke % (30/60 → 50)", shadow.some((b) => b.skor === 50));
  cek("syarat hilang dicatat sebagai gerbang", shadow.some((b) => b.gerbang === "syarat_hilang(1)"));
  const rek = baris.filter((b) => b.jalur === "rekening");
  cek("rekening filled → LULUS, rejected → TOLAK",
    rek.some((b) => b.verdict === "LULUS") && rek.some((b) => b.gerbang === "rekening:rejected"));
}

console.log("── 3. TANPA harga mentah, CA penuh ──");
{
  const db = dbUji();
  const teks = teksScreeningLog(db, 20, T0);
  cek("CA solana penuh di <code>", teks.includes("<code>9xQeWvG816bUx9EPa2hYLQKxFPpZzZ8sV3hM2kR7dT4n</code>"));
  cek("CA evm penuh di <code>", teks.includes("<code>0xd4aae326ddd1a2537a92c00e6576e4605e5d1e18</code>"));
  cek("tidak ada nominal dolar", !/\$\s?\d/.test(teks), teks.match(/\$\s?\d[\d.,]*/)?.[0] ?? "");
  cek("tidak ada harga desimal panjang", !/\d+\.\d{4,}/.test(teks));
  cek("tidak ada kata 'mcap'", !/mcap/i.test(teks));
  cek("alasan berangka dipangkas", teks.includes("likuiditas") && !teks.includes("9,474"));
  cek("labelAlasan membuang angka", labelAlasan("likuiditas $9,474 < $20,000") === "likuiditas");
  cek("labelAlasan null-safe", labelAlasan(null) === null && labelAlasan("  ") === null);
  cek("penyebut 24 jam dicetak", teks.includes("Penyebut 24 jam"));
  cek("catatan hard FAIL dicetak", teks.includes("mengalahkan skor"));
}

console.log("── 4. Batas n & jam WIB ──");
{
  const db = dbUji();
  cek("n=2 → 2 baris terbaru", ambilScreeningLog(db, 2, T0).length === 2);
  cek("n>50 dipangkas ke 50", ambilScreeningLog(db, 999, T0).length <= 50);
  cek("n<1 dipangkas ke 1", ambilScreeningLog(db, 0, T0).length === 1);
  cek("jamWib = UTC+7", jamWib(Date.UTC(2026, 8, 18, 5, 0, 0)) === "18/09 12:00", jamWib(Date.UTC(2026, 8, 18, 5, 0, 0)));
  cek("jamWib lewat tengah malam", jamWib(Date.UTC(2026, 8, 18, 18, 30, 0)) === "19/09 01:30", jamWib(Date.UTC(2026, 8, 18, 18, 30, 0)));
  const kosong = new Database(":memory:");
  cek("DB tanpa tabel → pesan, bukan lempar", teksScreeningLog(kosong, 20, T0).startsWith("Belum ada keputusan"));
}

console.log(`\n${gagal === 0 ? "✅" : "❌"} lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal === 0 ? 0 : 1);
