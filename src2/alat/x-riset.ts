// CLI RISET X OLEH AGEN AI (26 Sep 2026) — antrean token conviction baru unik + pemimpin narasi meledak (belajar/xRiset.ts).
//
//   npx tsx src2/alat/x-riset.ts antre [n]          → JSON n token antre TERBARU (ca, chain, ticker, nama, sumber, umurAntreMenit,
//                                                    mcKartu, batasRiset, dicariSaran, thesis[]) lalu ditandai 'diambil'
//   npx tsx src2/alat/x-riset.ts hasil <file.json>  → terima hasil riset agen (array item), validasi ketat, simpan; kartu susulan
//                                                    "𝕏 RISET X · $TICKER" dikirim job narasi-meledak (≤ 60 dtk) ke topik conviction
//   npx tsx src2/alat/x-riset.ts status             → hitungan per status + 10 baris terakhir
//
// Format item hasil (salah satu dari dua bentuk):
//   A. { ca, dicari:["<CA>","$TICKER"], akun:[{username, followers, umurHari, kelas:"bagus"|"promo"|"bot"|"biasa", tweet10m, tweet60m,
//        catatan}], ringkas:{nAkun, tweet10m, tweet60m, nBagus, nPromo, nBot, hangat, vonis:"KUAT"|"SEDANG"|"LEMAH"|"SEPI", alasan},
//        sumber:["https://x.com/…"] }
//   B. { ca, dicari, sumber, tweets:[{id, teks, waktu(ISO), penulis:{username, followers, following, tweets, dibuat(ISO)|umurHari}}] }
//      → ringkas & kelas akun dihitung nilaiBuzz (fungsi murni xBuzz.ts).
// Item cacat / CA tidak di antrean / sudah kedaluwarsa (> 2 jam) ditolak satu per satu dengan alasannya; item lain tetap disimpan.
// Tidak ada jaringan di sini; tidak ada posisi/uang.
import fs from "node:fs";
import { getDb } from "../db/database.js";
import { ambilAntreanXRiset, kedaluwarsakanXRiset, terimaHasilXRiset } from "../belajar/xRiset.js";

const [perintah, arg] = process.argv.slice(2);
const now = Date.now();

if (perintah === "antre") {
  const n = Number(arg ?? 5);
  console.log(JSON.stringify(ambilAntreanXRiset(Number.isFinite(n) && n > 0 ? n : 5, now), null, 2));
} else if (perintah === "hasil") {
  if (!arg || !fs.existsSync(arg)) { console.error("pakai: x-riset.ts hasil <file.json>"); process.exit(1); }
  let data: unknown;
  try { data = JSON.parse(fs.readFileSync(arg, "utf8")); } catch (err) { console.error(`JSON tidak terbaca: ${String(err).slice(0, 120)}`); process.exit(1); }
  const r = terimaHasilXRiset(data, now);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.diterima.length ? 0 : 2);
} else if (perintah === "status") {
  const db = getDb();
  kedaluwarsakanXRiset(now, db);
  console.log(JSON.stringify({
    perStatus: db.prepare("SELECT status, sumber, count(*) n FROM x_riset_antre GROUP BY status, sumber ORDER BY status").all(),
    terakhir: db.prepare("SELECT chain, ca, ticker, sumber, status, pada, hasil_pada, kartu_terkirim_pada FROM x_riset_antre ORDER BY id DESC LIMIT 10").all(),
  }, null, 2));
} else {
  console.log("pakai: npx tsx src2/alat/x-riset.ts antre [n] | hasil <file.json> | status");
  process.exit(1);
}
