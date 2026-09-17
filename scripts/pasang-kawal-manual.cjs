#!/usr/bin/env node
// Pasang / perbarui blok `kawalManual` di config server — TANPA me-restart bot.
//
// Dipakai saat pemilik entry MANUAL sebuah token dan minta dikawal (kartu keluar, bukan eksekusi).
// Jalankan DI SERVER, dari root repo:
//   node scripts/pasang-kawal-manual.cjs --ca=0x… --pool=0x… --zonaLo=0.014557 --zonaHi=0.015717 \
//        [--hargaMasuk=0.0153] [--chain=arc] [--symbol=ARGUS] [--mati]
//
// Yang dilakukan: salin config.json ke backup/config-<stempel>.json (mode 600), tulis kembali config.json
// dengan blok kawalManual (posisi ditambah/di-update berdasarkan CA), mode tetap 600. Token & kunci
// tidak pernah dibaca atau dicetak oleh skrip ini — hanya blok kawalManual yang disentuh.
const fs = require("node:fs");
const path = require("node:path");

const arg = (nama, bawaan = null) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : bawaan;
};
const ada = (nama) => process.argv.slice(2).includes(`--${nama}`);

const akar = arg("root", process.cwd());
const berkas = path.join(akar, "config", "config.json");
if (!fs.existsSync(berkas)) { console.error(`config tidak ditemukan: ${berkas}`); process.exit(1); }

const ca = (arg("ca") || "").toLowerCase();
const pool = (arg("pool") || "").toLowerCase();
if (!ada("mati") && (!/^0x[0-9a-f]{40}$/.test(ca) || !/^0x[0-9a-f]{40}$/.test(pool))) {
  console.error("--ca dan --pool wajib alamat 0x… (40 hex)"); process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(berkas, "utf8"));
const km = cfg.kawalManual ?? {
  aktif: true, intervalDetik: 30, scanMenit: 5, arusMenit: 30, arusJamCepat: 6, arusMenitLambat: 120,
  desimalToken: 18, posisi: [],
};
km.posisi = Array.isArray(km.posisi) ? km.posisi : [];
if (ada("mati")) {
  km.aktif = false;
} else {
  km.aktif = true;
  const baris = {
    ca, chain: arg("chain", "arc"), pool,
    hargaMasuk: Number(arg("hargaMasuk", "0")) || 0,
    zonaLo: Number(arg("zonaLo")), zonaHi: Number(arg("zonaHi")),
    symbol: arg("symbol", null), posisiId: null,
  };
  if (!(baris.zonaLo > 0) || !(baris.zonaHi > baris.zonaLo)) { console.error("--zonaLo/--zonaHi tidak masuk akal"); process.exit(1); }
  const i = km.posisi.findIndex((p) => String(p.ca).toLowerCase() === ca);
  if (i >= 0) km.posisi[i] = { ...km.posisi[i], ...baris };
  else km.posisi.push(baris);
}
cfg.kawalManual = km;

const stempel = new Date().toISOString().replace(/[:.]/g, "-");
const dirBackup = path.join(akar, "backup");
fs.mkdirSync(dirBackup, { recursive: true });
const salinan = path.join(dirBackup, `config-${stempel}.json`);
fs.copyFileSync(berkas, salinan);
fs.chmodSync(salinan, 0o600);
fs.writeFileSync(berkas, JSON.stringify(cfg, null, 2) + "\n");
fs.chmodSync(berkas, 0o600);
console.log(`backup: ${salinan}`);
console.log(`kawalManual.aktif=${km.aktif}, posisi=${km.posisi.length}:`);
for (const p of km.posisi) console.log(`  ${p.symbol ?? "?"} ${p.ca} pool ${p.pool} zona ${p.zonaLo}–${p.zonaHi} masuk ${p.hargaMasuk || "(harga pool saat mulai)"}`);
