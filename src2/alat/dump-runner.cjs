// ARSIP RETENSI MIKRO (10 Sep 2026, rencana cari-runner §1.6). Dua peran:
//   1) Modul untuk runner/watchlist.ts mikroBersihTick: rencanaHapus() menyusun predikat baris kedaluwarsa
//      (mikro_token / mikro_wallet / runner_state_token), arsipkan() menulis baris itu ke data/arsip/mikro-<tanggal>.jsonl.gz
//      SEBELUM bot menghapus dengan predikat yang sama (satu sumber kebenaran, tidak ada baris hilang tanpa arsip).
//      10 Sep 2026 malam: arsip dicicil per tabel CICIL baris (20k) lewat rowid → gzip multi-anggota NDJSON
//      (<dir>/mikro-<tanggal>.jsonl.gz; baris pertama header {dibuat, bagian[]}, lalu satu objek {t, k, r} per baris;
//      gunzip standar membaca anggota berurutan sebagai satu aliran) — tidak pernah memuat semua baris ke memori.
//   2) CLI readonly (tanpa menghapus): node src2/alat/dump-runner.cjs [--db data/hunter.db] [--dir data/arsip]
//      [--watch-hari 7] [--kandidat-hari 30] [--hanya-hitung]
// Retensi: mikro_token token yang punya posisi / runner_kandidat / pernah state ≥ KANDIDAT → retensiKandidatHari;
// token lain → retensiWatchHari. mikro_wallet token yang keluar watchlist > 14 hari tanpa posisi dihapus.
// runner_state_token lebih tua dari retensiKandidatHari dihapus.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const HARI = 86400e3;

function adaTabel(db, nama) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
}

/** Sub-kueri token "penting" (disimpan lebih lama): posisi, kandidat runner, pernah state ≥ KANDIDAT. */
function subKueriKandidat(db) {
  const bagian = ["SELECT token_id FROM positions"];
  if (adaTabel(db, "runner_kandidat")) bagian.push("SELECT token_id FROM runner_kandidat");
  if (adaTabel(db, "runner_state_token")) bagian.push("SELECT token_id FROM runner_state_token WHERE state_pra IN ('KANDIDAT', 'ENTRY')");
  if (adaTabel(db, "mikro_watch")) bagian.push("SELECT token_id FROM mikro_watch WHERE state_pra IN ('KANDIDAT', 'ENTRY')");
  return bagian.join(" UNION ");
}

function rencanaHapus(db, opsi) {
  const now = opsi.now || Date.now();
  const cutWatch = now - (opsi.retensiWatchHari || 7) * HARI;
  const cutKandidat = now - (opsi.retensiKandidatHari || 30) * HARI;
  const cut14 = now - 14 * HARI;
  const kand = subKueriKandidat(db);
  const rencana = [];
  if (adaTabel(db, "mikro_token")) {
    rencana.push({ tabel: "mikro_token", where: `ts < ? AND token_id NOT IN (${kand})`, params: [cutWatch], keterangan: "mikro_token(watch)" });
    rencana.push({ tabel: "mikro_token", where: `ts < ? AND token_id IN (${kand})`, params: [cutKandidat], keterangan: "mikro_token(kandidat)" });
  }
  if (adaTabel(db, "mikro_wallet")) {
    if (adaTabel(db, "mikro_watch")) {
      rencana.push({
        tabel: "mikro_wallet",
        where: "token_id IN (SELECT token_id FROM mikro_watch WHERE keluar_pada IS NOT NULL AND keluar_pada < ?) AND token_id NOT IN (SELECT token_id FROM positions)",
        params: [cut14], keterangan: "mikro_wallet(keluar>14h)",
      });
    }
    // sisa lama: token tanpa jejak watchlist & tanpa posisi yang sudah > 14 hari diam
    rencana.push({
      tabel: "mikro_wallet",
      where: `token_id NOT IN (SELECT token_id FROM positions)${adaTabel(db, "mikro_watch") ? " AND token_id NOT IN (SELECT token_id FROM mikro_watch)" : ""} AND COALESCE(last_ts, 0) < ?`,
      params: [cut14], keterangan: "mikro_wallet(yatim)",
    });
  }
  if (adaTabel(db, "runner_state_token")) {
    rencana.push({ tabel: "runner_state_token", where: "ts < ?", params: [cutKandidat], keterangan: "runner_state_token" });
  }
  return rencana;
}

function tanggalArsip(now) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

const CICIL = 20_000; // baris per cicilan arsip (per tabel, lewat rowid) — memori tetap kecil walau jutaan baris

/**
 * Tulis baris yang akan dihapus ke <dir>/mikro-<tanggal>.jsonl.gz, dicicil CICIL baris per tabel (rowid > terakhir,
 * predikat yang sama dengan penghapusan). Setiap cicilan = satu anggota gzip yang ditambahkan ke berkas (append), jadi
 * yang ada di memori hanya satu cicilan. Mengembalikan jumlah per keterangan; path null bila kosong.
 */
function arsipkan(db, rencana, dir, now, opsi) {
  now = now || Date.now();
  const cicil = (opsi && opsi.cicil) || CICIL;
  const perTabel = {};
  let total = 0;
  for (const r of rencana) {
    const n = db.prepare(`SELECT COUNT(*) n FROM ${r.tabel} WHERE ${r.where}`).get(...r.params).n;
    perTabel[r.keterangan] = n;
    total += n;
  }
  if (total === 0) return { path: null, total: 0, perTabel };
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `mikro-${tanggalArsip(now)}.jsonl.gz`);
  const fd = fs.openSync(file, "w");
  const tulisAnggota = (baris) => fs.writeSync(fd, zlib.gzipSync(Buffer.from(baris.join("\n") + "\n", "utf8")));
  try {
    tulisAnggota([JSON.stringify({ dibuat: now, cicil, bagian: rencana.map((r) => ({ tabel: r.tabel, keterangan: r.keterangan, where: r.where, params: r.params, n: perTabel[r.keterangan] })) })]);
    for (const r of rencana) {
      if (perTabel[r.keterangan] === 0) continue;
      const stmt = db.prepare(`SELECT rowid AS _rowid, * FROM ${r.tabel} WHERE rowid > ? AND (${r.where}) ORDER BY rowid LIMIT ${cicil}`);
      let terakhir = -1;
      for (;;) {
        const rows = stmt.all(terakhir, ...r.params);
        if (rows.length === 0) break;
        const baris = new Array(rows.length);
        for (let i = 0; i < rows.length; i++) {
          const { _rowid, ...row } = rows[i];
          terakhir = _rowid;
          baris[i] = JSON.stringify({ t: r.tabel, k: r.keterangan, r: row });
        }
        tulisAnggota(baris);
        if (rows.length < cicil) break;
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return { path: file, total, perTabel };
}

module.exports = { rencanaHapus, arsipkan, subKueriKandidat };

if (require.main === module) {
  const arg = (nama, bawaan) => { const i = process.argv.indexOf(nama); return i > 0 ? process.argv[i + 1] : bawaan; };
  const D = require("better-sqlite3");
  const dbPath = arg("--db", process.env.HUNTER_DB || path.join(process.cwd(), "data", "hunter.db"));
  const db = new D(dbPath, { readonly: true });
  const now = Date.now();
  const rencana = rencanaHapus(db, { retensiWatchHari: Number(arg("--watch-hari", 7)), retensiKandidatHari: Number(arg("--kandidat-hari", 30)), now });
  if (process.argv.includes("--hanya-hitung")) {
    for (const r of rencana) {
      const n = db.prepare(`SELECT COUNT(*) n FROM ${r.tabel} WHERE ${r.where}`).get(...r.params).n;
      console.log(`${r.keterangan}: ${n} baris akan dihapus`);
    }
    process.exit(0);
  }
  const hasil = arsipkan(db, rencana, arg("--dir", path.join(process.cwd(), "data", "arsip")), now);
  console.log(JSON.stringify({ path: hasil.path, total: hasil.total, perTabel: hasil.perTabel }));
}
