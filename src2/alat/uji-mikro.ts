// Uji pengumpul mikrostruktur untuk satu token TANPA menulis DB (kecuali --tulis). Aman dijalankan kapan pun.
//   cd /opt/memehunter && npx tsx src2/alat/uji-mikro.ts <chain> <alamat token> [--menit N] [--tulis]
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import type { TokenRow } from "../db/repos.js";
import { kumpulkanMikroToken } from "../belajar/mikroPosisi.js";
loadConfig();
(async () => {
  const chain = process.argv[2]!, alamat = process.argv[3]!;
  const tulis = process.argv.includes("--tulis");
  const i = process.argv.indexOf("--menit");
  const menit = i > 0 ? Math.max(1, Number(process.argv[i + 1])) : 1;
  const token = getDb().prepare("SELECT * FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, alamat) as TokenRow | undefined;
  if (!token) { console.log("token tidak ada di tabel tokens"); process.exit(1); }
  const t0 = Date.now();
  const h = await kumpulkanMikroToken(token, tulis, menit);
  if (!h) { console.log("tidak ada jendela blok (penunjuk sudah di blok terkini)"); process.exit(0); }
  const usd = (x: number) => "$" + x.toFixed(0);
  console.log(`$${token.symbol ?? "?"} (${chain}) blok ${h.blokDari}–${h.blokSampai} (${h.blokSampai - h.blokDari + 1} blok, ${menit} mnt) dalam ${Date.now() - t0} ms`);
  console.log(`harga ${h.harga?.toPrecision(4) ?? "?"} (${h.sumberHarga}) | vault ${h.vault ?? "TIDAK DIKENALI"} | transfer ${h.nTransfer}`);
  console.log(`BELI ${h.nBeli} tx ${usd(h.beliUsd)} (maks ${usd(h.beliMaksUsd)}) | JUAL ${h.nJual} tx ${usd(h.jualUsd)} (maks ${usd(h.jualMaksUsd)}) | net ${usd(h.beliUsd - h.jualUsd)}`);
  console.log(`pembeli unik ${h.pembeliUnik} (baru ${h.pembeliBaru}, ulang ${h.pembeliUlang}) | penjual unik ${h.penjualUnik}`);
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w, u]) => `${w.slice(0, 10)}… ${usd(u)}`).join(", ");
  console.log("pembeli terbesar:", top(h.pembeli) || "-");
  console.log("penjual terbesar:", top(h.penjual) || "-");
  console.log(tulis ? "DITULIS ke mikro_token / mikro_wallet." : "Tidak ditulis (uji saja).");
  process.exit(0);
})().catch((err) => { console.error("GAGAL:", String(err)); process.exit(1); });
