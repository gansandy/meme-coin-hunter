// Backup DB harian (aman saat bot jalan: better-sqlite3 online backup) → /opt/memehunter/backup/hunter-YYYYMMDD.db.gz
// Dijalankan cron server 03:15 WIB (zona server Asia/Jakarta), prioritas rendah:
//   15 3 * * * cd /opt/memehunter && nice -n 19 ionice -c2 -n7 /usr/bin/node scripts/backup-db.cjs
//
// 10 Sep 2026: retensi diubah dari "semua 7 hari" menjadi 3 HARIAN + 1 MINGGUAN.
// DB sudah 1,9 GB (gz ~360 MB/hari); 7 salinan = 2,5 GB. Yang disimpan:
//   - 3 berkas harian terbaru (tanggal dari nama berkas hunter-YYYYMMDD.db.gz)
//   - 1 berkas mingguan: yang terbaru dibuat hari Minggu (tanggal UTC pada nama berkas)
//   - berkas lain di direktori backup yang bukan pola hunter-YYYYMMDD.db.gz dibiarkan
// Jalur dan nama berkas TIDAK berubah.
//
// 25 Sep 2026 (DB 11 GB): (1) db.backup bawaan menyalin 100 halaman per langkah dan MENGULANG DARI AWAL setiap kali bot (proses lain)
// menulis → backup 24 Sep 2,5 jam, 25 Sep macet > 40 mnt di 8,4/11,2 GB sambil menyedot I/O (bot beku 15–50 dtk per kueri). Kini SATU
// langkah (progress → 0x7fffffff) = satu transaksi baca, tidak diulang. (2) Cron dulu "15 20" = 20:15 WIB sejak zona server diganti
// WIB (maksudnya 03:15 WIB) → dipindah. (3) Ruang disk dicek SEBELUM mulai (salinan .db + .gz ± 1,4× DB + cadangan WAL): sisa .db
// gagal dibuang dan retensi dijalankan lebih dulu (hasil akhir sama: 3 harian + 1 mingguan); bila tetap kurang → batal, bukan disk penuh.
const D = require("better-sqlite3"); const fs = require("fs"); const path = require("path"); const zlib = require("zlib");
const dir = process.env.BACKUP_DIR || "/opt/memehunter/backup"; fs.mkdirSync(dir, { recursive: true });
const SUMBER = process.env.BACKUP_SUMBER || "/opt/memehunter/data/hunter.db";
const tgl = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const tmp = path.join(dir, `hunter-${tgl}.db`), gz = tmp + ".gz";
const SIMPAN_HARIAN = 3;

function bersihkanRetensi(simpanHarian) {
  const pola = /^hunter-(\d{4})(\d{2})(\d{2})\.db\.gz$/;
  const daftar = fs.readdirSync(dir)
    .map((f) => { const m = f.match(pola); return m ? { f, tgl: Date.UTC(+m[1], +m[2] - 1, +m[3]) } : null; })
    .filter(Boolean)
    .sort((a, b) => b.tgl - a.tgl); // terbaru dulu
  const simpan = new Set(daftar.slice(0, simpanHarian).map((x) => x.f));
  const mingguan = daftar.find((x) => new Date(x.tgl).getUTCDay() === 0); // Minggu terbaru
  if (mingguan) simpan.add(mingguan.f);
  for (const x of daftar) {
    if (simpan.has(x.f)) continue;
    fs.unlinkSync(path.join(dir, x.f));
    console.log("hapus lama", x.f);
  }
  // sisa .db tanpa .gz (backup gagal di tengah jalan) juga dibuang
  for (const f of fs.readdirSync(dir)) if (/^hunter-\d{8}\.db(-journal)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
  console.log("disimpan:", [...simpan].sort().join(", "));
}

const ukuran = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
const bebas = () => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; };

let gzMulai = false;
(async () => {
  const mulai = Date.now();
  bersihkanRetensi(SIMPAN_HARIAN - 1);
  const butuh = ukuran(SUMBER) * 1.4 + ukuran(SUMBER + "-wal") + 2e9;
  if (bebas() < butuh) throw new Error(`ruang disk kurang: bebas ${(bebas() / 1e9).toFixed(1)} GB, butuh ${(butuh / 1e9).toFixed(1)} GB — backup dibatalkan`);
  const db = new D(SUMBER, { readonly: true });
  await db.backup(tmp, { progress: () => 0x7fffffff }); db.close();
  console.log("salinan selesai", ((Date.now() - mulai) / 60e3).toFixed(1), "mnt");
  gzMulai = true;
  await new Promise((res, rej) => fs.createReadStream(tmp).pipe(zlib.createGzip({ level: 6 })).pipe(fs.createWriteStream(gz)).on("finish", res).on("error", rej));
  fs.unlinkSync(tmp);
  bersihkanRetensi(SIMPAN_HARIAN);
  console.log("backup OK", gz, (fs.statSync(gz).size / 1e6).toFixed(0) + " MB", ((Date.now() - mulai) / 60e3).toFixed(1), "mnt");
})().catch((e) => {
  try { fs.unlinkSync(tmp); } catch { /* belum ada */ }
  if (gzMulai) try { fs.unlinkSync(gz); } catch { /* belum ada */ } // .gz setengah jadi = rusak
  console.error("backup GAGAL", String(e)); process.exit(1);
});
