// UJI REKENING PAPER $40 PER KEBIJAKAN — npx tsx src2/alat/uji-rekening-paper.ts
// TANPA jaringan, TANPA Telegram, TANPA menyentuh DB produksi: SQLite in-memory + migrasi asli.
//
// Yang diuji (Astra P2, `astra/jawaban/20260917-2115-progres-profit.md`):
//   1. ukuran = min(aturan lengan, 25 % kas, kas tersedia) dan kas benar-benar didebit;
//   2. kas habis → entry DITOLAK `modal_habis` dan tetap TERCATAT sebagai percobaan;
//   3. slot penuh → `slot_penuh`, juga tercatat;
//   4. TP parsial MELEPAS kas pada waktunya sendiri (slot baru bebas saat posisi benar-benar habis);
//   5. cabang stres vs pusat: `unresolved` hilang SAAT TERJADI, jadi kas/entry berikutnya ikut mengecil;
//   6. `eligible_from` menunda: sinyal sebelum lookback lengkap = eksplorasi, dan outage menundanya lagi;
//   7. dedup token-episode: evaluasi tick berulang tidak menambah token independen, multi-lengan juga tidak;
//   8. tulis batch + muat ulang (restart) tidak menghapus saldo & slot.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  barisPmRekening, batalkanEntry, catatOutage, catatPercobaan, daftarSumber, daftarkanPosisi, denyutSumber,
  eligibleFrom, episodeToken, kunciKebijakan, mintaEntry, pakaiDbRekening, rekeningJual, rekeningTutup,
  ringkasRekening, tandaiUnresolved, tulisRekening, type PermintaanEntry,
} from "../dagang/rekeningPaper.js";

// Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" — penyaring yang sama
// dengan adaSqlNyata() di src2/db/database.ts, supaya uji ini tidak pecah oleh migrasi orang lain.
const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => {
  console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`);
  if (!ok) gagal++;
};
const dekat = (a: number, b: number, tol = 0.01): boolean => Math.abs(a - b) <= tol;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  const dir = path.join(__dirname, "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0 && adaSqlNyata(x))) db.prepare(s).run();
  }
  return db;
}

const T0 = Date.parse("2026-09-18T00:00:00Z");
const MENIT = 60e3;
const ca = (n: number): string => "0x" + n.toString(16).padStart(40, "0");
const saldo = (kebijakan: string, cabang: "pusat" | "stres"): number =>
  ringkasRekening().find((r) => r.kebijakan === kebijakan)?.cabang[cabang]?.kas ?? NaN;

const permintaan = (o: Partial<PermintaanEntry> & { ca: string }): PermintaanEntry => ({
  varian: "KW", lengan: "BUY", exit: "X1", sumber: "uji:tanpa-lookback", chain: "robinhood",
  symbol: "UJI", aturanUsd: 38, pada: T0, ...o,
});

// ===========================================================================================================
console.log("\n== 0. kunci kebijakan & ember token-episode ==");
// ===========================================================================================================
harap(kunciKebijakan("KW", "BUY", "X1") === "KW:BUY:X1", "kunci KW:BUY:X1");
harap(kunciKebijakan("TS", "B", "struktural") === "TS:B:struktural", "kunci TS:B:struktural");
harap(kunciKebijakan("DL", null, "E3") === "DL:E3", "kunci DL:E3 (tanpa bagian lengan kosong)");
harap(kunciKebijakan("WP", "ikut", "X1") === "WP:ikut:X1", "kunci WP:ikut:X1");
harap(episodeToken("robinhood", ca(1), T0, 6) === episodeToken("ROBINHOOD", ca(1).toUpperCase(), T0 + 5 * 3600e3, 6),
  "dua entry pada token yang sama dalam ember 6 jam = SATU token-episode");
harap(episodeToken("robinhood", ca(1), T0, 6) !== episodeToken("robinhood", ca(1), T0 + 7 * 3600e3, 6),
  "ember berikutnya = token-episode baru");

// ===========================================================================================================
console.log("\n== 1. ukuran = min(aturan, 25 % kas, kas tersedia) & kas didebit ==");
// ===========================================================================================================
let db = dbMemori();
pakaiDbRekening(db);
{
  const i1 = mintaEntry(permintaan({ ca: ca(1) }));
  harap(i1.boleh && i1.status === "filled", "entry pertama diizinkan", i1.status);
  harap(dekat(i1.ukuranUsd, 10), "aturan $38 dipotong ke 25 % dari $40 = $10", `→ $${i1.ukuranUsd}`);
  harap(dekat(saldo("KW:BUY:X1", "pusat"), 30), "kas turun $40 → $30", `→ $${saldo("KW:BUY:X1", "pusat")}`);
  harap(i1.stres.boleh && dekat(i1.stres.ukuranUsd, 10), "cabang stres memutuskan sendiri dan sama di awal");

  const i2 = mintaEntry(permintaan({ ca: ca(2), pada: T0 + MENIT }));
  harap(dekat(i2.ukuranUsd, 7.5), "entry kedua = 25 % dari kas $30 = $7,50", `→ $${i2.ukuranUsd}`);
  const i3 = mintaEntry(permintaan({ ca: ca(3), pada: T0 + 2 * MENIT }));
  harap(dekat(i3.ukuranUsd, 5.63, 0.02), "entry ketiga = 25 % dari kas $22,50", `→ $${i3.ukuranUsd}`);

  // ── 2. slot penuh (maks 3 baku) ──
  daftarkanPosisi(i1.id, 101, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0);
  daftarkanPosisi(i2.id, 102, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0 + MENIT);
  daftarkanPosisi(i3.id, 103, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0 + 2 * MENIT);
  const i4 = mintaEntry(permintaan({ ca: ca(4), pada: T0 + 3 * MENIT }));
  harap(!i4.boleh && i4.status === "slot_penuh", "entry ke-4 ditolak slot_penuh", i4.status);
  const barisTolak = db.prepare("SELECT status, alasan FROM peluang_percobaan WHERE id = ?").get(i4.id) as { status: string; alasan: string };
  harap(barisTolak.status === "slot_penuh" && barisTolak.alasan.includes("3/3"), "penolakan slot TERCATAT di peluang_percobaan", barisTolak.alasan);
  const r = ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!;
  harap(r.cabang.pusat.slot === 3 && r.cabang.pusat.nTolakSlot === 1, "slot terpakai 3/3 & 1 ditolak slot");
}

// ===========================================================================================================
console.log("\n== 3. TP parsial melepas kas; posisi habis membebaskan slot ==");
// ===========================================================================================================
{
  const kasSebelum = saldo("KW:BUY:X1", "pusat");
  rekeningJual(101, 2, 0.5, T0 + 10 * MENIT, "TP1 +100 %");          // harga 2× harga masuk, jual separuh
  const kasSesudah = saldo("KW:BUY:X1", "pusat");
  harap(kasSesudah > kasSebelum, "TP parsial MENAMBAH kas pada waktunya sendiri", `$${kasSebelum.toFixed(2)} → $${kasSesudah.toFixed(2)}`);
  harap((ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!).cabang.pusat.slot === 3,
    "slot BELUM bebas selama sisa posisi masih ada");
  rekeningJual(101, 2, 1, T0 + 20 * MENIT, "sisa habis");
  rekeningTutup(101, "TP selesai", T0 + 20 * MENIT);
  const r = ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!;
  harap(r.cabang.pusat.slot === 2, "slot bebas sesudah posisi tutup", `→ ${r.cabang.pusat.slot}`);
  harap(r.cabang.pusat.realized > 0, "posisi 2× menghasilkan realized positif sesudah fee", `→ ${r.cabang.pusat.realized.toFixed(2)}`);
  harap(r.cabang.pusat.fee > 0, "fee dicatat pada UKURAN REKENING (bukan ukuran lengan)", `→ $${r.cabang.pusat.fee.toFixed(3)}`);
}

// ===========================================================================================================
console.log("\n== 4. kas habis → modal_habis, tercatat, dan entry berhenti ==");
// ===========================================================================================================
{
  db = dbMemori(); pakaiDbRekening(db);
  let n = 0, tolak: ReturnType<typeof mintaEntry> | null = null;
  for (let i = 0; i < 40; i++) {
    const izin = mintaEntry(permintaan({ ca: ca(100 + i), pada: T0 + i * MENIT }));
    if (!izin.boleh) { tolak = izin; break; }
    n++;
    daftarkanPosisi(izin.id, 200 + i, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0 + i * MENIT);
    rekeningJual(200 + i, 0.01, 1, T0 + i * MENIT + MENIT, "rug −99 %");   // habis nyaris total
    rekeningTutup(200 + i, "rug", T0 + i * MENIT + MENIT);
  }
  harap(tolak !== null && tolak.status === "modal_habis", "rangkaian rugi akhirnya menolak entry dengan modal_habis", tolak?.status ?? "tidak pernah ditolak");
  harap(n >= 3 && n <= 12, `rekening $40 hanya sanggup ${n} entry beruntun sebelum kas habis (tanpa top-up)`);
  const baris = db.prepare("SELECT status FROM peluang_percobaan WHERE status = 'modal_habis'").all() as Array<{ status: string }>;
  harap(baris.length >= 1, "entry yang ditolak modal_habis TERCATAT sebagai percobaan");
  const r = ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!;
  harap(r.cabang.pusat.nTolakModal >= 1, "hitungan ditolak modal ada di rekening");
  harap(r.cabang.pusat.mddPct < 0, "drawdown terbaca dari kurva ekuitas", `→ ${r.cabang.pusat.mddPct.toFixed(1)} %`);
  harap(saldo("KW:BUY:X1", "pusat") > 0, "kas tidak pernah negatif (cadangan biaya dijaga)");
}

// ===========================================================================================================
console.log("\n== 5. cabang stres: unresolved hilang SAAT TERJADI (bukan pengurangan di akhir) ==");
// ===========================================================================================================
{
  db = dbMemori(); pakaiDbRekening(db);
  const i1 = mintaEntry(permintaan({ ca: ca(300) }));
  daftarkanPosisi(i1.id, 301, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0);
  tandaiUnresolved(301, T0 + 30 * MENIT, "umpan harga hilang");
  const setelahGap = ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!;
  harap(setelahGap.cabang.stres.slot === 0 && setelahGap.cabang.pusat.slot === 1,
    "slot stres langsung bebas saat gap; pusat masih memegang posisi");
  harap(setelahGap.cabang.stres.nUnresolved === 1, "unresolved dihitung di cabang stres");

  rekeningJual(301, 3, 1, T0 + 60 * MENIT, "keluar sesudah gap");
  rekeningTutup(301, "selesai", T0 + 60 * MENIT);
  const kasP = saldo("KW:BUY:X1", "pusat"), kasS = saldo("KW:BUY:X1", "stres");
  harap(kasP > kasS, "penjualan SESUDAH gap hanya mengkredit cabang pusat", `pusat $${kasP.toFixed(2)} vs stres $${kasS.toFixed(2)}`);

  // Kas stres yang lebih kecil harus MENGECILKAN ukuran entry berikutnya (inti koreksi 17 Sep).
  const i2 = mintaEntry(permintaan({ ca: ca(301), pada: T0 + 70 * MENIT }));
  harap(i2.stres.ukuranUsd < i2.ukuranUsd, "ukuran entry berikutnya di cabang stres lebih kecil",
    `pusat $${i2.ukuranUsd.toFixed(2)} vs stres $${i2.stres.ukuranUsd.toFixed(2)}`);
}

// ===========================================================================================================
console.log("\n== 6. eligible_from menunda; outage menundanya lagi ==");
// ===========================================================================================================
{
  db = dbMemori(); pakaiDbRekening(db);
  const SUMBER = "uji:rh_swap";
  const ef = daftarSumber(SUMBER, 60 * MENIT, "lookback fitur terpanjang 60 mnt", T0);
  harap(ef === T0 + 60 * MENIT, "eligible_from = awal pengamatan + lookback (bukan waktu start)", String(ef - T0));

  const awal = mintaEntry(permintaan({ ca: ca(400), sumber: SUMBER, pada: T0 + 5 * MENIT }));
  harap(awal.eksplorasi, "sinyal sebelum lookback lengkap berlabel EKSPLORASI");
  harap((db.prepare("SELECT eligible FROM peluang_percobaan WHERE id = ?").get(awal.id) as { eligible: number }).eligible === 0,
    "baris eksplorasi ditandai eligible = 0 (tidak masuk evaluasi utama)");

  const sesudah = mintaEntry(permintaan({ ca: ca(401), sumber: SUMBER, pada: T0 + 61 * MENIT }));
  harap(!sesudah.eksplorasi, "sinyal sesudah lookback lengkap masuk evaluasi utama");

  // Outage: denyut teratur tiap 10 mnt (ambang 20) lalu terputus sampai menit 200 → tercatat dan
  // eligible_from MAJU; jam nol tidak pernah di-reset diam-diam.
  for (let t = 10; t <= 60; t += 10) denyutSumber(SUMBER, T0 + t * MENIT, 20 * MENIT);
  harap((db.prepare("SELECT COUNT(*) n FROM feed_outage").get() as { n: number }).n === 0, "denyut teratur tidak memunculkan outage palsu");
  denyutSumber(SUMBER, T0 + 200 * MENIT, 20 * MENIT);
  const out = db.prepare("SELECT sumber, mulai, selesai FROM feed_outage").all() as Array<{ sumber: string; mulai: number; selesai: number }>;
  harap(out.length === 1 && out[0]!.mulai === T0 + 60 * MENIT && out[0]!.selesai === T0 + 200 * MENIT,
    "outage umpan TERCATAT di feed_outage (mulai denyut terakhir → selesai denyut pertama sesudahnya)", JSON.stringify(out));
  harap(eligibleFrom(SUMBER) === T0 + 260 * MENIT, "eligible_from ditunda ke akhir outage + lookback", String((eligibleFrom(SUMBER) ?? 0) - T0));
  const sesudahOutage = mintaEntry(permintaan({ ca: ca(402), sumber: SUMBER, pada: T0 + 210 * MENIT }));
  harap(sesudahOutage.eksplorasi, "sinyal sesudah outage tetap eksplorasi sampai lookback lengkap lagi");

  catatOutage(SUMBER, T0 + 300 * MENIT, T0 + 330 * MENIT, "kolektor dilaporkan mati");
  harap(eligibleFrom(SUMBER) === T0 + 390 * MENIT, "outage yang dilaporkan dari luar juga menunda jam nol");
}

// ===========================================================================================================
console.log("\n== 7. dedup token-episode: tick berulang & multi-lengan bukan token baru ==");
// ===========================================================================================================
{
  db = dbMemori(); pakaiDbRekening(db);
  const q = permintaan({ ca: ca(500) });
  for (let i = 0; i < 12; i++) catatPercobaan({ ...q, pada: T0 + i * MENIT }, "rejected", "bukan peringkat 1 tick ini");
  const baris = db.prepare("SELECT COUNT(*) n, MAX(n_ulang) u FROM peluang_percobaan WHERE kebijakan = 'KW:BUY:X1'").get() as { n: number; u: number };
  harap(baris.n === 1 && baris.u === 11, "12 evaluasi tick = SATU baris percobaan (n_ulang 11)", JSON.stringify(baris));
  const rk = ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!;
  harap(rk.cabang.pusat.nTolakLain === 1, "penolakan dihitung per TOKEN-EPISODE, bukan per tick", `→ ${rk.cabang.pusat.nTolakLain}`);

  // multi-lengan pada token yang sama → baris terpisah per kebijakan, tetapi SATU token-episode
  for (const lengan of ["ROT-node", "ROT-edge"]) catatPercobaan({ ...q, lengan }, "rejected", "di bawah N");
  const ep = db.prepare("SELECT COUNT(*) n, COUNT(DISTINCT token_episode_id) t FROM peluang_percobaan").get() as { n: number; t: number };
  harap(ep.n === 3 && ep.t === 1, "3 lengan = 3 percobaan tetapi 1 token independen", JSON.stringify(ep));

  // token-episode yang sudah TERISI tidak boleh diisi dua kali oleh kebijakan yang sama
  const izin = mintaEntry(permintaan({ ca: ca(501) }));
  daftarkanPosisi(izin.id, 601, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0);
  const ulang = mintaEntry(permintaan({ ca: ca(501), pada: T0 + 30 * MENIT }));
  harap(ulang.duplikat && !ulang.boleh, "entry kedua pada token-episode yang sama ditolak sebagai duplikat", ulang.status);
}

// ===========================================================================================================
console.log("\n== 8. batal sesudah izin mengembalikan kas; tulis batch & muat ulang (restart) ==");
// ===========================================================================================================
{
  db = dbMemori(); pakaiDbRekening(db);
  const izin = mintaEntry(permintaan({ ca: ca(700) }));
  const kasSetelahDebit = saldo("KW:BUY:X1", "pusat");
  batalkanEntry(izin.id, "no_quote", "bukaPosisiUji menolak", T0 + MENIT);
  harap(dekat(saldo("KW:BUY:X1", "pusat"), 40), "kas kembali penuh sesudah entry dibatalkan",
    `$${kasSetelahDebit.toFixed(2)} → $${saldo("KW:BUY:X1", "pusat").toFixed(2)}`);
  harap((ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!).cabang.pusat.slot === 0, "slot ikut bebas");

  const hidup = mintaEntry(permintaan({ ca: ca(701), pada: T0 + 2 * MENIT }));
  daftarkanPosisi(hidup.id, 801, { hargaFill: 1, investedUsd: 8, chain: "robinhood", liqUsd: 200_000 }, T0 + 2 * MENIT);
  const kasSebelumTulis = saldo("KW:BUY:X1", "pusat");
  const ditulis = tulisRekening(T0 + 3 * MENIT);
  harap(ditulis > 0, "tulis batch menyimpan akun + antrean ledger dalam satu transaksi", `→ ${ditulis} baris`);
  const ld = db.prepare("SELECT COUNT(*) n FROM rekening_paper_ledger").get() as { n: number };
  harap(ld.n > 0, "ledger kas tersimpan", `→ ${ld.n} baris`);

  pakaiDbRekening(db);                                      // simulasi restart proses: memori kosong, DB tetap
  harap(dekat(saldo("KW:BUY:X1", "pusat"), kasSebelumTulis), "saldo dipulihkan sesudah restart",
    `$${kasSebelumTulis.toFixed(2)} → $${saldo("KW:BUY:X1", "pusat").toFixed(2)}`);
  harap((ringkasRekening().find((x) => x.kebijakan === "KW:BUY:X1")!).cabang.pusat.slot === 1,
    "posisi terbuka & slotnya ikut dipulihkan (rekening tidak reset saat bot restart)");

  const pm = barisPmRekening();
  harap(pm.some((b) => b.includes("KW:BUY:X1")), "baris /pm memuat kebijakan");
  harap(pm.some((b) => b.includes("30 token unik") && b.includes("20 episode")),
    "aturan berhenti BEKU dicetak apa adanya (30 token / BUY polos / 30 token baru / 30 token & 20 episode)");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
