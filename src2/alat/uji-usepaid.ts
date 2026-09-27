// Uji pemantau UsePaid / X Money (belajar/usepaidPantau.ts). Tanpa jaringan: HTML sintetis berpola halaman explore asli.
import Database from "better-sqlite3";
import fs from "node:fs";
import { uraiExplore, uangUsePaid, umurUsePaid, perluKartu, usepaidTick } from "../belajar/usepaidPantau.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean) => { if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`); } };

cek("$$7.8M = 7,8 jt", uangUsePaid("$$7.8M") === 7_800_000);
cek("$$56,162.43 = 56.162,43", Math.abs(uangUsePaid("$$56,162.43")! - 56_162.43) < 1e-6);
cek("$3.4K = 3.400", uangUsePaid("$3.4K") === 3_400);
cek("'-' = null", uangUsePaid("-") === null);
cek("30s = 0,5 mnt; 3h = 180; 10d = 14.400", umurUsePaid("30s") === 0.5 && umurUsePaid("3h") === 180 && umurUsePaid("10d") === 14_400);

const obj = (id: string, mint: string, ticker: string, handle: string, mc: string, age: string, venue = "pump") =>
  `{\\"id\\":\\"${id}\\",\\"name\\":\\"${ticker}\\",\\"ticker\\":\\"${ticker}\\",\\"venue\\":\\"${venue}\\",\\"mint\\":\\"${mint}\\",\\"image\\":\\"x\\",\\"recipient\\":{\\"name\\":\\"Nama ${handle}\\",\\"handle\\":\\"@${handle}\\",\\"avatar\\":\\"a\\",\\"badge\\":\\"blue\\"},\\"marketCap\\":\\"$$${mc}\\",\\"feesRouted\\":\\"\\",\\"sent\\":\\"$$1,200.50\\",\\"owed\\":\\"$$0.00\\",\\"change\\":0,\\"age\\":\\"${age}\\",\\"status\\":\\"new\\",\\"holders\\":\\"\\"}`;
const M1 = "8k4sBtEeK4pf26noKqApv8NBTnuSJcbdwpKYknk5PbAA", M2 = "CSrwNk6B1DwWCHRMsaoDVUfD5bBMQCJPY72ZG3Nnpump", M3 = "0x" + "a".repeat(40);
const html = `<script>self.__next_f.push([1,"${obj("1", M1, "CALI", "MayeMusk", "7.8M", "10d")}${obj("2", M2, "DOOM", "allTheYud", "120K", "25m")}${obj("3", M1, "CALI", "mayemusk", "7.8M", "10d")}${obj("4", M3, "RCC", "shubgaur", "60K", "30s", "pons")}"])</script>`;
const d = uraiExplore(html);
cek("3 token unik (duplikat dibuang)", d.length === 3);
cek("handle huruf kecil tanpa @", d[0]!.handle === "mayemusk" && d[1]!.handle === "alltheyud");
cek("MC & umur terurai", d[1]!.mc === 120_000 && d[1]!.umurMnt === 25);
cek("mint EVM (pons) diterima", d[2]!.mint === M3 && d[2]!.venue === "pons");
cek("kartu: MC 120K umur 25 mnt → ya", perluKartu(d[1]!, false));
cek("kartu: token 10 hari → tidak", !perluKartu(d[0]!, false));
cek("kartu: sudah pernah → tidak", !perluKartu(d[1]!, true));

const db = new Database(":memory:");
db.prepare("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)").run();
for (const s of fs.readFileSync("src2/db/migrations/156_usepaid.sql", "utf8").split(";").map((x) => x.trim()).filter((x) => x && !x.split("\n").every((l) => l.trim().startsWith("--") || !l.trim()))) db.prepare(s).run();
db.prepare("CREATE TABLE x_riset_antre (id INTEGER PRIMARY KEY, chain TEXT, ca TEXT, ca_kunci TEXT, ticker TEXT, nama TEXT, sumber TEXT, pada INTEGER, mc_kartu REAL, status TEXT, UNIQUE (ca_kunci, sumber))").run();
const n1 = await usepaidTick(undefined, db, async () => html);
const n2 = await usepaidTick(undefined, db, async () => html);
cek("tick 1: 2 kartu (DOOM 120K & RCC 60K, keduanya muda)", n1 === 2);
cek("tick 2: tidak ada kartu ulang", n2 === 0);
cek("3 baris usepaid_token", (db.prepare("SELECT count(*) n FROM usepaid_token").get() as { n: number }).n === 3);

console.log(`\n${gagal ? "❌" : "✅"} lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal ? 1 : 0);
