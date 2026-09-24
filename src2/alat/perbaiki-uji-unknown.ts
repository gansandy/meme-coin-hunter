// PERBAIKI UNKNOWN UJI KERTAS (25 Sep 2026, baris B) — SEKALI JALAN, MANUAL DI SERVER OLEH DIREKTUR.
// JANGAN dijalankan dari laptop terhadap DB server (lihat memori "Server satu core" / "ssh langsung server").
//   npx tsx src2/alat/perbaiki-uji-unknown.ts --kering     (hanya cetak, TIDAK mengubah apa pun)
//   npx tsx src2/alat/perbaiki-uji-unknown.ts --terapkan   (menulis ke DB)
//
// LATAR: GMGN OpenAPI mem-ban/401 kita 24 Sep 20:00-22:15 WIB (lihat src2/collectors/gmgnOpen.ts, rem 401/403
// rank) — semua kartu conv_kartu* yang muncul saat itu (mis. Solana 5TPNaSi63HSfEHwVSBL2STi7yTPwgtedeXCowjnYHVG5
// 24 Sep 20:44 & Hdky1Lz84WL7cPWVk7StFWrXVXvdXwPrAcfjJoUrpump 21:09) dicatat status "unknown" (alasan_status
// "harga GMGN tidak tersedia"), harga_masuk NULL — PERMANEN hilang dari uji (ujiKertasNilaiTick mengecualikan
// status unknown/tidak_terisi dari evaluasi). Perbaikan siklus (src2/belajar/ujiKertas.ts, baris A/catatCaUji +
// ujiKertasIsiHargaMenunggu) mencegah ini KE DEPAN dengan fallback token_snapshots + status "menunggu_harga"
// sementara; skrip ini SEKALI JALAN memperbaiki baris LAMA yang sudah telanjur "unknown" (24 jam terakhir saja,
// supaya tidak menyentuh histori jauh yang mungkin punya sebab lain yang sudah dianalisis terpisah): isi
// harga_masuk dari token_snapshots TERDEKAT DI WAKTU KARTU (aturan sama seperti baris A — cariHargaSnapshotUji,
// TANPA look-ahead: ≤10 mnt sebelum kartu, atau snapshot pertama ≤5 mnt sesudah), lalu kembalikan status ke
// aktif/tidak_terisi (sesuai rekening grup saat ini) supaya ujiKertasNilaiTick mulai menilai dari situ seperti
// baris biasa. TIDAK menyentuh baris unknown dengan alasan LAIN (mis. tebakChain gagal, "chain tidak dikenal").
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { cariHargaSnapshotUji, keadaanRekeningGrup } from "../belajar/ujiKertas.js";

const ALASAN = "harga GMGN tidak tersedia";

function main(): void {
  const kering = process.argv.includes("--kering");
  const terapkan = process.argv.includes("--terapkan");
  if (!kering && !terapkan) { console.error("pakai --kering (cek dulu, tidak menulis) atau --terapkan (menulis ke DB)"); process.exit(1); }
  const db = getDb();
  const sejak = Date.now() - 24 * 3_600_000;
  const rows = db.prepare(`SELECT id, grup, chain, ca, pada FROM uji_kertas WHERE status = 'unknown' AND alasan_status = ? AND pada >= ? ORDER BY pada`)
    .all(ALASAN, sejak) as Array<{ id: number; grup: string; chain: string; ca: string; pada: number }>;
  console.log(`${rows.length} baris status='unknown' alasan="${ALASAN}" dalam 24 jam terakhir`);
  let terisi = 0, tetapKosong = 0;
  for (const r of rows) {
    const snap = cariHargaSnapshotUji(r.chain as Chain, r.ca, r.pada);
    if (!snap) {
      tetapKosong++;
      console.log(`  ✗ #${r.id} ${r.grup} ${r.chain}:${r.ca} (pada ${new Date(r.pada).toISOString()}) — tak ada snapshot dekat waktu kartu, dibiarkan unknown`);
      continue;
    }
    const g = getConfig().ujiKertas.grup.find((x) => x.nama === r.grup);
    const rek = g ? keadaanRekeningGrup(g) : null;
    const status = rek && !rek.bolehBuka ? "tidak_terisi" : "aktif";
    const alasan = status === "tidak_terisi" ? `${rek!.alasan} · harga_snapshot` : "harga_snapshot";
    console.log(`  ✓ #${r.id} ${r.grup} ${r.chain}:${r.ca} — harga ${snap.harga} (snapshot ${snap.arah}, ts ${new Date(snap.ts).toISOString()}) → status ${status}`);
    if (terapkan) {
      db.prepare(`UPDATE uji_kertas SET harga_masuk = ?, status = ?, alasan_status = ?, dinilai_sampai = ? WHERE id = ?`)
        .run(snap.harga, status, alasan, Date.now(), r.id);
    }
    terisi++;
  }
  console.log(`${terisi} ${terapkan ? "diisi" : "BISA diisi (--kering, tidak ditulis)"}, ${tetapKosong} tetap unknown (tak ada snapshot dekat waktu kartu)`);
  if (kering) console.log("mode --kering: TIDAK ADA perubahan ditulis. Jalankan ulang dengan --terapkan untuk menulis ke DB.");
}

if (/perbaiki-uji-unknown\.[cm]?ts$/.test(process.argv[1] ?? "")) main();
