// UJI 🧪 TEST TRADER INTI (7 Okt 2026) — npx tsx src2/alat/uji-trader-uji.ts
// Dijaga: hanya calon (kv trader_uji / config) yang memicu; beli pertama per token saja; pendukung = pembeli LAIN 24 jam (★ inti, 🧪 calon,
// ⭐ wallet bagus) tertulis di kartu; pendukung baru → kartu susulan ➕ (jeda 10 mnt); beli basi (> 30 mnt) & token lama tidak; kuota/jam;
// tick pertama hanya menaruh kursor; kartuLog jenis test_inti; saring server testinti.
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { onNotifyPipa } from "../events.js";
import { daftarUji, susunKartuUji, traderUjiTick } from "../belajar/traderUji.js";
import { catatKartu, daftarKartu, jenisDari, _resetKartuLogUntukUji } from "../belajar/kartuLog.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci).slice(0, 500) : "")); } };
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetKartuLogUntukUji();
const T = Date.now(), M = 60_000;
const SOL = "So1aNaUjiInti11111111111111111111111111pump", SOL2 = "So1aNaUjiInti22222222222222222222222222pump";
kvSetJson("trader_inti", ["frankdegods", "picadura"]);
kvSetJson("trader_uji", ["NachSOL", "Pasterniq"]);
const kartu: Array<{ topik: string; teks: string }> = [];
onNotifyPipa((topik, teks) => { kartu.push({ topik, teks }); });
const ins = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, ?, 'beli', ?, 'solana', ?, ?, ?, '')");

ok("daftar: kv trader_uji menggantikan bawaan config, huruf kecil", [...daftarUji()].sort().join(",") === "nachsol,pasterniq");
const r0 = traderUjiTick(T, d);
ok("tick pertama hanya menaruh kursor (tanpa kartu)", r0.kartu === 0 && kartu.length === 0);

ins.run(T - 20 * M, "frankdegods", "MEME", SOL, 3000, 90_000); // pendukung ★ (sebelum)
ins.run(T - 10 * M, "randomkol", "MEME", SOL, 700, 95_000);     // pendukung lain
d.prepare("INSERT INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES ('solana', ?, 'WalBagus1111111111111111111111111111111111111', ?, 'dt_tape', 'PILIHAN', 400)").run(SOL, T - 8 * M);
ins.run(T - 5 * M, "NachSOL", "MEME", SOL, 5400, 110_000);      // calon → kartu
ins.run(T - 4 * M, "unrelated", "XXX", SOL2, 900, 50_000);      // bukan calon
ins.run(T - 50 * M, "Pasterniq", "OLD", SOL2, 4000, 60_000);    // calon tapi basi (> 30 mnt)
const r1 = traderUjiTick(T, d);
const k1 = kartu[0]?.teks ?? "";
ok("1 kartu 🧪 untuk NachSOL (calon), topik ujiInti; yang basi & bukan calon diabaikan", r1.kartu === 1 && kartu.length === 1 && kartu[0]!.topik === "ujiInti" && k1.includes("TEST TRADER INTI · $MEME") && k1.includes("NachSOL"), { r1, k1 });
ok("kartu menulis PENDUKUNG: ★ frankdegods, wallet bagus, randomkol; 1 trader inti dihitung", k1.includes("Pendukung (3, 1 trader inti ★)") && k1.includes("★ frankdegods") && k1.includes("⭐ PILIHAN WalB") && k1.includes("• randomkol"), k1);
ok("kartu memuat CA, tautan GMGN, 'bukan saran beli'", k1.includes(SOL) && k1.includes("gmgn.ai/sol/token/") && k1.includes("bukan saran beli"), k1);
const r2 = traderUjiTick(T + M, d);
ok("tick berikutnya tanpa baris baru → tidak ada kartu dobel", r2.kartu === 0 && r2.susulan === 0 && kartu.length === 1);

// pendukung baru bergabung → susulan (setelah jeda 10 mnt)
ins.run(T + 2 * M, "picadura", "MEME", SOL, 2500, 130_000);
const r3 = traderUjiTick(T + 3 * M, d);
ok("pendukung baru < 10 mnt sejak kartu → belum ada susulan (jeda)", r3.susulan === 0);
const r4 = traderUjiTick(T + 12 * M, d);
const k4 = kartu[1]?.teks ?? "";
ok("sesudah jeda 10 mnt → kartu susulan ➕ PENDUKUNG menyebut picadura ★ dan 4 pendukung (2 trader inti)", r4.susulan === 1 && k4.includes("➕ <b>PENDUKUNG") && k4.includes("★ picadura") && k4.includes("Pendukung (4, 2 trader inti ★)"), { r4, k4 });
ok("calon lain (Pasterniq) beli token yang sama → ikut tertulis sebagai pendukung 🧪, bukan kartu baru", (() => { ins.run(T + 20 * M, "Pasterniq", "MEME", SOL, 4500, 150_000); const r = traderUjiTick(T + 24 * M, d); const k = kartu[2]?.teks ?? ""; return r.kartu === 0 && r.susulan === 1 && k.includes("🧪 Pasterniq"); })(), kartu.map((x) => x.teks.slice(0, 60)));

// kuota & saklar
getConfig().traderUji.maksKartuPerJam = 1;
ins.run(T + 30 * M, "NachSOL", "NEW", SOL2, 1000, 70_000);
ok("kuota 1 kartu/jam: sudah terpakai → kartu baru ditahan", traderUjiTick(T + 31 * M, d).kartu === 0);
getConfig().traderUji.maksKartuPerJam = 20;
getConfig().traderUji.aktif = false;
ok("saklar traderUji.aktif=false → tanpa kartu", traderUjiTick(T + 32 * M, d).kartu === 0);

// kartu log & saring
ok("kartuLog: judul TEST TRADER INTI & ➕ PENDUKUNG · TEST TRADER INTI → jenis test_inti", jenisDari("ujiInti", "🧪 TEST TRADER INTI · $MEME · SOLANA · MC 110K") === "test_inti" && jenisDari("ujiInti", "➕ PENDUKUNG · TEST TRADER INTI · $MEME · SOLANA") === "test_inti");
catatKartu("ujiInti", k1, {}, d);
catatKartu("early", `⚡ <b>EARLY · $AAA</b> · SOLANA\n<code>${SOL2}</code>`, {}, d);
const sU = daftarKartu({ saring: "testinti", jam: 24 }, d).kartu;
ok("saring=testinti → hanya jenis test_inti (kartu early tidak ikut)", sU.length >= 1 && sU.every((x) => x.jenis === "test_inti"), sU.map((x) => x.jenis));
const rengkas = susunKartuUji({ id: 1, pada: T, handle: "X", chain: "bsc", ca: "0xabc", simbol: null, usd: null, mc: null }, [], T);
ok("kartu tanpa pendukung & data kosong tetap sah", rengkas.includes("belum ada trader lain") && rengkas.includes("$?"), rengkas);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
