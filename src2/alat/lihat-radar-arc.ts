// Tampilkan statistik radar Arc untuk token tertentu atau 10 teratas (baca DB saja).
import { statTokenArc } from "../belajar/arcRadar.js";
const cari = process.argv.slice(2).map((x) => x.toLowerCase());
const s = statTokenArc(Date.now(), 6).filter((x) => cari.length === 0 || cari.includes((x.simbol ?? "").toLowerCase()) || cari.includes(x.token));
s.sort((a, b) => b.vol60 - a.vol60);
for (const x of s.slice(0, 12)) {
  console.log(`${(x.simbol ?? "?").padEnd(10)} vol15 $${Math.round(x.vol15)} vol60 $${Math.round(x.vol60)} naik15 ${x.naik15?.toFixed(0) ?? "?"}% naik60 ${x.naik60?.toFixed(0) ?? "?"}% swap15 ${x.swap15} beli/jual ${x.beli60}/${x.jual60} harga ${x.harga} MC ${x.mc ? Math.round(x.mc) : "?"} umur ${x.umurJam?.toFixed(1) ?? "?"}j ${x.jenis} ${x.token}`);
}
