// Tambahkan kartu pengawal (kawal-argus.log) ke payload keputusan_manual.
// Log hanya memuat jam:menit:detik (zona server = WIB), jadi tanggal disusun ulang secara monoton mulai
// --mulaiHari (tanggal saat pengawal dinyalakan). Waktu yang tidak bisa dipastikan TIDAK dikarang: bila urutan
// jam melompat mundur, hari dinaikkan satu — itu satu-satunya asumsi, dan ditulis di catatan tiap baris.
const fs = require("node:fs");
const arg = (n, b = null) => { const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return p ? p.slice(n.length + 3) : b; };
const payload = JSON.parse(fs.readFileSync(arg("json"), "utf8"));
const log = fs.readFileSync(arg("log"), "utf8").replace(/\[[0-9;]*m/g, "");
const hari0 = Number(arg("mulaiHari", "17"));
const masuk = payload.masuk_pada;

let hari = hari0, prev = -1, n = 0;
const kartu = payload.kartu ?? (payload.kartu = []);
for (const baris of log.split(/\r?\n/)) {
  const m = baris.match(/\[(\d{2}):(\d{2}):(\d{2})\].*kartu (\w+) \$(\S+) @ ([0-9.]+)/);
  if (!m) continue;
  const [, H, M, S, jenis, sym, harga] = m;
  const detik = Number(H) * 3600 + Number(M) * 60 + Number(S);
  if (prev >= 0 && detik < prev) hari++;
  prev = detik;
  const pada = Date.UTC(2026, 8, hari, Number(H) - 7, Number(M), Number(S)); // WIB → UTC
  kartu.push({
    pada,
    wib: `${hari} Sep ${H}:${M} WIB`,
    judul: `pengawal: kartu ${jenis} $${sym}`,
    tujuan: "sinyal",
    msg_id: null,
    relasi: pada < masuk ? "sebelum-masuk" : "sesudah-masuk",
    catatan: `harga pool saat kartu ${Number(harga).toPrecision(6)}; tanggal disusun dari urutan jam log (log hanya menyimpan jam)`,
  });
  n++;
}
fs.writeFileSync(arg("keluaran", arg("json")), JSON.stringify(payload, null, 2) + "\n");
console.log(`kartu pengawal ditambahkan: ${n} (total kartu ${kartu.length}), hari terakhir ${hari} Sep`);
