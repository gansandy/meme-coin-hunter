// ============================================================================
// UJI SINTETIS `belajar/sumberBadi.ts` — 18 Sep 2026.
//   npx tsx src2/alat/uji-sumber-badi.ts
//
// Semua pesan di bawah DIKARANG menirukan bentuk kartu grup MEMEBADI (TokenScan/BADIDOG), dengan jawaban
// yang diketahui lebih dulu. Yang dijaga terutama:
//   • kartu hasil retrospektif ("$XP 28.8x · Called at $61.75K · 1d 10h 8m") = KLAIM, BUKAN sinyal;
//   • durasi klaim tidak tertukar dengan angka mcap;
//   • CA Solana & EVM terbaca lewat util/ca.ts yang sama dengan pembaca DM;
//   • pesan tanpa CA & tanpa ticker tidak pernah menjadi call;
//   • pengukuran mengembalikan null (bukan 0) saat data kita belum ada, dan kelayakan eksekusi ikut null
//     saat likuiditas tidak diketahui.
// ============================================================================
import Database from "better-sqlite3";
import {
  catatSuntinganBadi, durasiMenit, jenisMenjadiCall, kelayakanEksekusiBadi, ringkasBadi, uraiPesanBadi, ukurCallBadi,
} from "../belajar/sumberBadi.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { ATURAN_BEKU } from "../keputusan/aturanVersi.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); }
  else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};

const CA_SOL = "8kMhLPZ1RwkbQ8i6yr4iFtKJmDPTNmSBHu9JqeLDsGmU";
const CA_EVM = "0xece5ca8bf9220718e5727754026757512212cb3c";

// ---------------------------------------------------------------------------
console.log("\n1. KARTU HASIL RETROSPEKTIF = klaim, bukan sinyal");
{
  const k = uraiPesanBadi("$XP 28.8x · Called at $61.75K · 1d 10h 8m");
  ok("jenis = klaim-hasil", k.jenis === "klaim-hasil", k.jenis);
  ok("ticker XP", k.ticker === "XP", String(k.ticker));
  ok("klaim 28.8×", k.klaimKali === 28.8, String(k.klaimKali));
  ok("mcap saat call $61.750", k.mcapSaat === 61_750, String(k.mcapSaat));
  ok("durasi 1d 10h 8m = 2048 mnt", k.klaimDurasiMenit === 2048, String(k.klaimDurasiMenit));
  ok("tidak dianggap sinyal", k.jenis !== "sinyal");
  const b = uraiPesanBadi("🏆 $BADI 4x · Called at $2.1M · 3h 12m\nGG semua");
  ok("varian juta: mcap 2.100.000", b.mcapSaat === 2_100_000, String(b.mcapSaat));
  ok("varian juta: durasi 192 mnt", b.klaimDurasiMenit === 192, String(b.klaimDurasiMenit));
}

// ---------------------------------------------------------------------------
console.log("\n2. SINYAL / ALERT (CA + mcap + status)");
{
  const s = uraiPesanBadi(`⚠ TURUN — SINYAL CAMPUR\n$PONS\nMC: $780K\nCA: ${CA_SOL}`, { kanal: "BADI ALPHA" });
  ok("jenis = sinyal", s.jenis === "sinyal", s.jenis);
  ok("ticker PONS", s.ticker === "PONS", String(s.ticker));
  ok("mcap 780.000", s.mcapSaat === 780_000, String(s.mcapSaat));
  ok("CA Solana terbaca", s.ca.length === 1 && s.ca[0] === CA_SOL, JSON.stringify(s.ca));
  ok("status terbaca", (s.status ?? "").includes("SINYAL CAMPUR"), String(s.status));
  ok("bukan klaim (tanpa kelipatan)", s.klaimKali === null);

  const e = uraiPesanBadi(`CA grade A\n$ARGUS ${CA_EVM}\nmcap 14.9M`, { kanal: "CA grade A" });
  ok("CA EVM terbaca", e.ca[0] === CA_EVM, JSON.stringify(e.ca));
  ok("mcap 14,9 jt", e.mcapSaat === 14_900_000, String(e.mcapSaat));
  ok("jenis sinyal", e.jenis === "sinyal", e.jenis);
}

// ---------------------------------------------------------------------------
console.log("\n3. X-SHILL RADAR, RINGKASAN HARIAN, CA DARI MEMBER");
{
  const x = uraiPesanBadi(`🔥 X-SHILL RADAR\n$WIF disebut 42 akun dalam 1 jam\n${CA_SOL}`);
  ok("x-shill dikenali dari teks", x.jenis === "x-shill", x.jenis);
  const x2 = uraiPesanBadi(`$WIF naik daun\n${CA_SOL}`, { kanal: "TOKEN HOT DI X" });
  ok("x-shill dikenali dari topik", x2.jenis === "x-shill", x2.jenis);

  const r = uraiPesanBadi("📊 RINGKASAN HARIAN\n12 call · 3 hijau · 9 merah");
  ok("ringkasan dikenali", r.jenis === "ringkasan", r.jenis);
  ok("ringkasan tidak menjadi call", !jenisMenjadiCall(r.jenis));
  ok("ringkasan tidak mengarang mcap", r.mcapSaat === null, String(r.mcapSaat));

  const m = uraiPesanBadi(`coba cek ini gan ${CA_SOL}`, { kanal: "CA DARI MEMBER" });
  ok("ca-member dikenali dari topik", m.jenis === "ca-member", m.jenis);
  ok("ca-member menjadi call", jenisMenjadiCall(m.jenis));
}

// ---------------------------------------------------------------------------
console.log("\n4. PESAN BIASA — tidak boleh menjadi call");
{
  const l = uraiPesanBadi("pagi semua, hari ini sepi ya");
  ok("jenis = lain", l.jenis === "lain", l.jenis);
  ok("tidak menjadi call", !jenisMenjadiCall(l.jenis));
  ok("tanpa CA", l.ca.length === 0);
  ok("durasiMenit null tanpa pola", durasiMenit("pagi semua") === null);
}

// ---------------------------------------------------------------------------
console.log("\n5. PENGUKURAN — null bukan 0, dan puncak dari snapshot kita");
const db = new Database(":memory:");
for (const ddl of [
  "CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, mcap_usd REAL)",
  `CREATE TABLE badi_call (id INTEGER PRIMARY KEY, pesan_id INTEGER, pada INTEGER, kanal TEXT, jenis TEXT,
     dari_klaim INTEGER, ticker TEXT, ca TEXT, chain TEXT, token_id INTEGER, mcap_saat REAL, mcap_kita REAL,
     likuiditas REAL, klaim_kali REAL, jeda_detik INTEGER, dasar_ukur REAL, puncak6j REAL, puncak24j REAL,
     puncak72j REAL, dasar7h REAL, maks_kali REAL, dd_maks_pct REAL, rug INTEGER, dari_backfill INTEGER,
     layak_eksekusi INTEGER, biaya_pct REAL, alasan_tak_layak TEXT, diukur_pada INTEGER)`,
]) db.prepare(ddl).run();

const T0 = Date.UTC(2026, 8, 1, 0, 0, 0), J = 3_600_000;
const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, mcap_usd) VALUES (?, ?, ?)");
ins.run(1, T0, 100_000);
ins.run(1, T0 + 3 * J, 250_000);    // 2,5× dalam 6 jam
ins.run(1, T0 + 30 * J, 600_000);   // 6× dalam 72 jam
ins.run(1, T0 + 120 * J, 9_000);    // −91 % dari dasar
{
  const h = ukurCallBadi(db, { tokenId: 1, pada: T0, mcapSaat: 100_000, chain: "solana", ca: CA_SOL, likuiditas: 250_000 }, T0 + 200 * J);
  ok("dasar ukur 100.000", h.dasarUkur === 100_000, String(h.dasarUkur));
  ok("puncak 6 j = 250.000", h.puncak6j === 250_000, String(h.puncak6j));
  ok("puncak 72 j = 600.000", h.puncak72j === 600_000, String(h.puncak72j));
  ok("maks 6×", h.maksKali === 6, String(h.maksKali));
  ok("drawdown −91 %", h.ddMaksPct !== null && Math.abs(h.ddMaksPct + 91) < 0.001, String(h.ddMaksPct));
  ok("rug = true", h.rug === true, String(h.rug));

  const kosong = ukurCallBadi(db, { tokenId: null, pada: T0, mcapSaat: null, chain: "solana", ca: CA_SOL, likuiditas: null }, T0 + 200 * J);
  ok("token tak dikenal → dasar null (bukan 0)", kosong.dasarUkur === null, String(kosong.dasarUkur));
  ok("token tak dikenal → rug null (bukan false)", kosong.rug === null, String(kosong.rug));
  ok("likuiditas tak diketahui → layak null", kosong.layakEksekusi === null, String(kosong.layakEksekusi));
}

// ---------------------------------------------------------------------------
console.log("\n6. KELAYAKAN EKSEKUSI $8–$38");
{
  const tebal = kelayakanEksekusiBadi(2_500_000, "solana");
  const tipis = kelayakanEksekusiBadi(1_000, "solana");
  ok("pool tebal: biaya persen terhitung", tebal.biayaPct !== null && tebal.biayaPct > 0, String(tebal.biayaPct));
  ok("pool tipis lebih mahal daripada pool tebal", (tipis.biayaPct ?? 0) > (tebal.biayaPct ?? 0), `${tipis.biayaPct} vs ${tebal.biayaPct}`);
  ok("likuiditas null → tidak dikarang", kelayakanEksekusiBadi(null, "solana").layak === null);
}

// ---------------------------------------------------------------------------
console.log("\n7. RINGKASAN memisahkan klaim dari call yang kita lihat langsung");
{
  const b = db.prepare("INSERT INTO badi_call (pesan_id, pada, kanal, jenis, dari_klaim, maks_kali, dd_maks_pct, rug, jeda_detik, layak_eksekusi, dasar_ukur) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  b.run(1, T0, "CA grade A", "sinyal", 0, 1.1, -60, 0, 4, 1, 100_000);
  b.run(2, T0, "CA grade A", "sinyal", 0, 3.0, -20, 0, 6, 1, 100_000);
  b.run(3, T0, "CA grade A", "klaim-hasil", 1, 28.8, -30, 0, 5, 1, 100_000);
  const langsung = ringkasBadi(db, { dariKlaim: false });
  const klaim = ringkasBadi(db, { dariKlaim: true });
  ok("call langsung n = 2 (kartu pamer tidak ikut)", langsung[0]?.n === 2, JSON.stringify(langsung[0]));
  ok("hit ≥2× langsung = 1 dari 2", langsung[0]?.hit2x === 1, String(langsung[0]?.hit2x));
  ok("klaim dihitung terpisah, n = 1", klaim[0]?.n === 1, String(klaim[0]?.n));
  ok("jeda median terbaca", langsung[0]?.jedaMedianDetik === 5, String(langsung[0]?.jedaMedianDetik));
}

// ---------------------------------------------------------------------------
console.log("\n8. BD-1 terdaftar sebagai RANCANGAN (pra-registrasi, tidak aktif)");
{
  const a = ATURAN_BEKU.find((x) => x.versi === "BD-1");
  ok("BD-1 ada", !!a);
  ok("BD-1 rancangan & tidak aktif", a?.rancangan === true && a?.aktif === false);
  ok("ambang minCallTerukur = 20", a?.nilai.minCallTerukur === 20, String(a?.nilai.minCallTerukur));
  ok("kondisi stop ikut dibekukan", a?.nilai.stopHit2xPct === 25 && a?.nilai.stopN === 40);
}

// ---------------------------------------------------------------------------
// 18 Sep 2026 (migrasi 094): ringkasan harian mereka DISUNTING berkali-kali dalam satu hari — "Huhcat 2X"
// sempat menjadi "Huhcat 4X". Kalau suntingan menimpa diam-diam, yang tersisa hanya versi terakhir dan
// "apa yang tertulis saat itu" hilang. Skema asli dipakai lewat jalankanMigrasiKe() (bukan DDL tiruan),
// sekaligus membuktikan migrasi 094 berjalan di atas 086/088.
console.log("\n9. SUNTINGAN: versi lama disimpan, baris diperbarui, call tidak bertambah");
{
  const d2 = new Database(":memory:");
  jalankanMigrasiKe(d2);
  const kolom = (d2.prepare("PRAGMA table_info(badi_pesan)").all() as Array<{ name: string }>).map((c) => c.name);
  ok("kolom 094 ada", ["edit_date", "fwd_dari", "punya_media", "grouped_id"].every((c) => kolom.includes(c)), kolom.join(","));

  const CHAT = "-1004366953810";
  d2.prepare(
    `INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, top_id, kanal, msg_id, pengirim, jenis,
       ticker, status, mcap_saat, klaim_kali, klaim_durasi_menit, ca_json, teks, punya_media)
     VALUES (?, ?, 'memebadi', ?, 220, 'RINGKASAN HARIAN', 3445, 'badidoyo', 'ringkasan', NULL, NULL, NULL,
       NULL, NULL, '[]', ?, 0)`,
  ).run(T0, T0, CHAT, "RINGKASAN HARIAN\n🟢 Huhcat 2X");

  const berubah = catatSuntinganBadi({ chatId: CHAT, msgId: 3445, teks: "RINGKASAN HARIAN\n🟢 Huhcat 4X", editDate: T0 + J }, { db: d2, now: T0 + J });
  ok("suntingan tercatat", berubah === true);
  const baris = d2.prepare("SELECT teks, edit_date FROM badi_pesan WHERE msg_id = 3445").get() as { teks: string; edit_date: number | null };
  ok("baris kini versi terbaru", baris.teks.includes("4X"), baris.teks);
  ok("edit_date tersimpan", baris.edit_date === T0 + J, String(baris.edit_date));
  const versi = d2.prepare("SELECT teks_lama, edit_date_lama FROM badi_pesan_versi WHERE msg_id = 3445").all() as Array<{ teks_lama: string; edit_date_lama: number | null }>;
  ok("versi SEBELUMNYA tersimpan utuh", versi.length === 1 && versi[0]!.teks_lama.includes("2X"), JSON.stringify(versi));
  ok("versi pertama tanpa edit_date lama", versi[0]!.edit_date_lama === null, String(versi[0]?.edit_date_lama));
  ok("suntingan tidak membuat call baru", (d2.prepare("SELECT COUNT(*) n FROM badi_call").get() as { n: number }).n === 0);

  const ulang = catatSuntinganBadi({ chatId: CHAT, msgId: 3445, teks: "RINGKASAN HARIAN\n🟢 Huhcat 4X", editDate: T0 + J }, { db: d2, now: T0 + 2 * J });
  ok("isi sama → tidak menambah versi", ulang === false && (d2.prepare("SELECT COUNT(*) n FROM badi_pesan_versi").get() as { n: number }).n === 1);
  ok("pesan tak dikenal → tidak membuat baris", catatSuntinganBadi({ chatId: CHAT, msgId: 999999, teks: "x" }, { db: d2 }) === false);
  d2.close();
}

console.log(`\n=== ${lulus} lulus, ${gagal} gagal ===`);
process.exit(gagal > 0 ? 1 : 0);
