// Uji ⑥ akun X early (belajar/akunX.ts): npx tsx src2/alat/uji-akun-x.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { cekAkunX, nilaiAkunX } from "../belajar/akunX.js";
let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
const now = Date.parse("2026-09-26T00:00:00Z");
const fx = (u: Record<string, unknown>) => async () => ({ code: 200, user: u });
const swarm = await cekAkunX("Swarmedfun", "CA5g9", fx({ screen_name: "Swarmedfun", id: "1", followers: 921, tweets: 35, joined: "Wed Sep 23 10:00:00 +0000 2026", description: "burns CA5g9" }));
const n1 = nilaiAkunX(swarm, now, 50);
cek("921 follower = kecil, CA di bio, bukan bendera", !n1.bendera && /921 follower/.test(n1.teks) && /✅ CA di bio/.test(n1.teks) && /🟡/.test(n1.teks), n1);
const besar = nilaiAkunX(await cekAkunX("besar", "x", fx({ screen_name: "besar", id: "2", followers: 5200 })), now, 50);
cek("5.200 follower = luar biasa", /luar biasa/.test(besar.teks) && !besar.bendera, besar);
const kecil = nilaiAkunX(await cekAkunX("kecil", "x", fx({ screen_name: "kecil", id: "3", followers: 5 })), now, 50);
cek("5 follower = sampah + bendera", kecil.bendera && /sampah/.test(kecil.teks), kecil);
const tanpa = nilaiAkunX(await cekAkunX(null, "x"), now, 50);
cek("tanpa X = bendera + keterangan", tanpa.bendera && /tidak ada akun X/.test(tanpa.teks), tanpa);
const galat = nilaiAkunX(await cekAkunX("zz", "x", async () => { throw new Error("timeout"); }), now, 50);
cek("galat jaringan = ❔, BUKAN bendera", !galat.bendera && /❔/.test(galat.teks), galat);
await cekAkunX("namalama", "x", fx({ screen_name: "namalama", id: "77", followers: 900 }));
const ganti = nilaiAkunX(await cekAkunX("namabaru", "x", fx({ screen_name: "namabaru", id: "77", followers: 900 })), now, 50);
cek("id sama, username beda = GANTI NAMA + bendera", ganti.bendera && /GANTI NAMA \(dulu @namalama\)/.test(ganti.teks), ganti);
if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus"); process.exit(0);
