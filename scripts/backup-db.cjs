// Backup DB harian (aman saat bot jalan: better-sqlite3 online backup) → /opt/memehunter/backup/hunter-YYYYMMDD.db.gz
// Dijalankan cron server 20:15 UTC (03:15 WIB): cd /opt/memehunter && node scripts/backup-db.cjs
//
// 10 Sep 2026: retensi diubah dari "semua 7 hari" menjadi 3 HARIAN + 1 MINGGUAN.
// DB sudah 1,9 GB (gz ~360 MB/hari); 7 salinan = 2,5 GB. Yang disimpan:
//   - 3 berkas harian terbaru (tanggal dari nama berkas hunter-YYYYMMDD.db.gz)
//   - 1 berkas mingguan: yang terbaru dibuat hari Minggu (tanggal UTC pada nama berkas)
//   - berkas lain di direktori backup yang bukan pola hunter-YYYYMMDD.db.gz dibiarkan
// Jalur dan nama berkas TIDAK berubah.
const D = require("better-sqlite3"); const fs = require("fs"); const path = require("path"); const zlib = require("zlib");
const dir = "/opt/memehunter/backup"; fs.mkdirSync(dir, { recursive: true });
const tgl = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const tmp = path.join(dir, `hunter-${tgl}.db`), gz = tmp + ".gz";
const SIMPAN_HARIAN = 3;

function bersihkanRetensi() {
  const pola = /^hunter-(\d{4})(\d{2})(\d{2})\.db\.gz$/;
  const daftar = fs.readdirSync(dir)
    .map((f) => { const m = f.match(pola); return m ? { f, tgl: Date.UTC(+m[1], +m[2] - 1, +m[3]) } : null; })
    .filter(Boolean)
    .sort((a, b) => b.tgl - a.tgl); // terbaru dulu
  const simpan = new Set(daftar.slice(0, SIMPAN_HARIAN).map((x) => x.f));
  const mingguan = daftar.find((x) => new Date(x.tgl).getUTCDay() === 0); // Minggu terbaru
  if (mingguan) simpan.add(mingguan.f);
  for (const x of daftar) {
    if (simpan.has(x.f)) continue;
    fs.unlinkSync(path.join(dir, x.f));
    console.log("hapus lama", x.f);
  }
  // sisa .db tanpa .gz (backup gagal di tengah jalan) juga dibuang
  for (const f of fs.readdirSync(dir)) if (/^hunter-\d{8}\.db$/.test(f) && f !== path.basename(tmp)) fs.unlinkSync(path.join(dir, f));
  console.log("disimpan:", [...simpan].sort().join(", "));
}

(async () => {
  const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
  await db.backup(tmp); db.close();
  await new Promise((res, rej) => fs.createReadStream(tmp).pipe(zlib.createGzip({ level: 6 })).pipe(fs.createWriteStream(gz)).on("finish", res).on("error", rej));
  fs.unlinkSync(tmp);
  bersihkanRetensi();
  console.log("backup OK", gz, (fs.statSync(gz).size / 1e6).toFixed(0) + " MB");
})().catch((e) => { console.error("backup GAGAL", String(e)); process.exit(1); });
