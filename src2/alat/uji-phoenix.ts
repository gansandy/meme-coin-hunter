// UJI 🐦‍🔥 PHOENIX (5 Okt 2026) — npx tsx src2/alat/uji-phoenix.ts
// Tanpa jaringan: riwayatPuncak (penutupan harian bervolume, bukan sumbu; dasar SESUDAH puncak), teks kartu (puncak MC → kini, dari
// dasar, vol vs MC, bukan saran beli, tautan GMGN referral, HTML di-escape), kartuLog jenis phoenix, buku_call sumber "phoenix"
// (pengirim manusia & channel tanpa pengirim), /pasang phoenix, kursor pertama tanpa putar ulang.
import Database from "better-sqlite3";
import { loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet } from "../db/database.js";
import { phoenixTick, riwayatPuncak, susunKartuPhoenix } from "../belajar/phoenix.js";
import { jenisDari } from "../belajar/kartuLog.js";
import { bukuCallTick } from "../belajar/bukuCall.js";
import { pasangTopik } from "../pipa/kartu.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const H = 86_400;
const NOW = Date.now();

console.log("1. riwayatPuncak (murni)");
const lilin = [
  { ts: 1 * H, close: 0.000001, volume: 50 },          // hari tanpa volume berarti (lilin pertama Gecko) — diabaikan
  { ts: 2 * H, close: 0.002, volume: 90_000 },
  { ts: 3 * H, close: 0.01, volume: 400_000 },          // puncak
  { ts: 4 * H, close: 0.004, volume: 120_000 },
  { ts: 5 * H, close: 0.0005, volume: 3_000 },          // dasar sesudah puncak
  { ts: 6 * H, close: 0.0012, volume: 25_000 },         // kini
  { ts: 7 * H, close: 5, volume: 200 },                 // sumbu/data rusak bervolume kecil — diabaikan
];
const r = riwayatPuncak(lilin)!;
ok("puncak = penutupan harian tertinggi bervolume (0,01), bukan lilin rusak/bervolume kecil", r.puncakHarga === 0.01 && r.puncakTs === 3 * H * 1000, r);
ok("dasar = penutupan terendah SESUDAH puncak (0,0005)", r.dasarSesudahPuncak === 0.0005, r);
ok("tanpa hari bervolume → null", riwayatPuncak([{ ts: 1, close: 1, volume: 10 }]) === null);

console.log("2. kartu");
const CA = "PhxDemo1111111111111111111111111111111pump";
const kartu = susunKartuPhoenix({ ca: CA, chainTebak: "solana", sumber: "sambelikanlabs", pengirim: null, teks: "dev masih <aktif> volume naik",
  pasar: { chain: "solana", sym: "zombie", harga: 0.0012, mc: 120_000, likuiditas: 30_000, vol24: 60_000, vol1j: 9_000, beli24: 400, jual24: 350, lahir: NOW - 120 * H * 1000, pair: "Pair1" },
  riwayat: { ...r, puncakTs: NOW - 30 * H * 1000 }, now: NOW });
ok("kartu: judul PHOENIX · $ZOMBIE, sumber grup, teks di-escape", kartu.startsWith("🐦‍🔥 <b>PHOENIX · $ZOMBIE</b> · SOLANA") && kartu.includes("@sambelikanlabs") && kartu.includes("&lt;aktif&gt;"), kartu);
ok("kartu: umur 120 hari, puncak MC ≈ $1.00M (30 hari lalu) → kini $120.0K (−88%), dari dasar +140%, vol 24 j 50% dari MC",
  kartu.includes("umur 120 hari") && kartu.includes("puncak MC ≈ $1.00M (30 hari lalu) → kini $120.0K (-88%)") && kartu.includes("dari dasar +140%") && kartu.includes("(50% dari MC)") && kartu.includes("beli/jual 24 j 400/350"), kartu);
ok("kartu: tautan GMGN referral + bukan saran beli", kartu.includes(`gmgn.ai/sol/token/0xalpha_${CA}`) && kartu.includes("bukan saran beli"));
ok("kartu tanpa data pasar tetap terkirim dengan keterangan", susunKartuPhoenix({ ca: CA, chainTebak: "solana", sumber: "sambelikanlabs", pengirim: "budi", teks: null, pasar: null, riwayat: null, now: NOW }).includes("data pasar tidak ditemukan"));
ok("kartuLog: judul 🐦‍🔥 PHOENIX · → jenis phoenix", jenisDari("phoenix", "🐦‍🔥 PHOENIX · $ZOMBIE · SOLANA") === "phoenix");

console.log("3. buku_call & job");
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
await phoenixTick(NOW);
ok("kursor pertama: riwayat grup tidak diputar ulang", kvGet("phoenix_kursor") !== null);
const ins = d.prepare("INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, '-100777', ?, ?, ?)");
ins.run(NOW, "sambelikanlabs/anggota#123", 1, `gas ${CA}`, JSON.stringify([CA]));
ins.run(NOW, "sambelikanlabs", 2, `channel post ${CA.replace("Phx", "Pqx")}`, JSON.stringify([CA.replace("Phx", "Pqx")]));
ins.run(NOW, "grupLain/anggota#9", 3, `lain ${CA}`, JSON.stringify([CA]));
await bukuCallTick();
const bc = d.prepare("SELECT sumber, caller, jenis_caller, ca FROM buku_call WHERE sumber = 'phoenix' ORDER BY msg_id").all() as Array<{ sumber: string; caller: string; jenis_caller: string; ca: string }>;
ok("buku_call: 2 call sumber phoenix (pengirim manusia & channel tanpa pengirim), grup lain tidak", bc.length === 2 && bc[0]!.caller.includes("123") && bc[1]!.caller === "sambelikanlabs" && bc.every((x) => x.jenis_caller === "manusia"), bc);

console.log("4. /pasang phoenix");
let tersimpan: unknown = null;
const p = pasangTopik("/pasang phoenix", -100555, 77, (c) => { tersimpan = c.telegram.grupPipa.topik.phoenix; });
ok("/pasang phoenix di dalam topik → thread 77 tersimpan", p.ok && p.topik === "phoenix" && tersimpan === 77, p);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
