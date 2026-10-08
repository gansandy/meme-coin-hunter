// UJI 🧪 TEST TRADER INTI (7 Okt 2026) — npx tsx src2/alat/uji-trader-uji.ts
// Dijaga: hanya calon (kv trader_uji / config) yang memicu; beli pertama per token saja; pendukung = pembeli LAIN 24 jam (★ inti, 🧪 calon,
// ⭐ wallet bagus) tertulis di kartu; pendukung baru → kartu susulan ➕ (jeda 10 mnt); beli basi (> 30 mnt) & token lama tidak; kuota/jam;
// tick pertama hanya menaruh kursor; kartuLog jenis test_inti; saring server testinti.
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { onNotifyPipa } from "../events.js";
import { daftarUji, koreksiMcAlert, susunKartuUji, traderUjiTick } from "../belajar/traderUji.js";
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

// 🧪² GRUP 2 (8 Okt 2026): daftar & kv terpisah, judul TEST TRADER INTI 2, topik ujiInti2 → ikut ujiInti selama belum dipasang
getConfig().traderUji.aktif = true;
kvSetJson("trader_uji2", ["Aurelius0121"]);
ok("grup 2: daftar dari kv trader_uji2, tidak bercampur dengan grup 1", [...daftarUji(2)].join(",") === "aurelius0121" && !daftarUji(1).has("aurelius0121"));
const n0 = kartu.length;
ok("grup 2 tick pertama hanya menaruh kursor trader_uji2_kursor", traderUjiTick(T + 40 * M, d, 2).kartu === 0);
const SOL3 = "So1aNaUjiInti33333333333333333333333333pump";
ins.run(T + 39 * M, "NachSOL", "DUA", SOL3, 900, 40_000);      // calon grup 1 lebih dulu → pendukung 🧪 di kartu grup 2
ins.run(T + 40 * M, "Aurelius0121", "DUA", SOL3, 2000, 45_000); // grup 2 → kartu
ins.run(T + 40 * M, "Pasterniq", "DUA", "So1aNaLain44444444444444444444444444444pump", 800, 30_000); // grup 1 saja → bukan kartu grup 2
const r5 = traderUjiTick(T + 41 * M, d, 2);
const k5 = kartu.slice(n0).find((x) => x.teks.includes("TEST TRADER INTI 2"));
ok("grup 2: 1 kartu 🧪² TEST TRADER INTI 2 untuk Aurelius0121 di topik ujiInti (topik ujiInti2 belum dipasang), NachSOL tertulis 🧪", r5.kartu === 1 && !!k5 && k5.topik === "ujiInti" && k5.teks.includes("🧪² <b>TEST TRADER INTI 2 · $DUA") && k5.teks.includes("Aurelius0121</b> 🧪²") && k5.teks.includes("🧪 NachSOL"), { r5, k5 });
(getConfig().telegram.grupPipa.topik as Record<string, number>).ujiInti2 = 99;
ins.run(T + 42 * M, "Aurelius0121", "TIGA", SOL2 + "x", 1500, 60_000);
const r6 = traderUjiTick(T + 43 * M, d, 2);
ok("grup 2: topik ujiInti2 sudah dipasang → kartu ke ujiInti2", r6.kartu === 1 && kartu.at(-1)!.topik === "ujiInti2", { r6, t: kartu.at(-1)?.topik });
ok("kartuLog: judul TEST TRADER INTI 2 → jenis test_inti2 (bukan test_inti)", jenisDari("ujiInti2", "🧪² TEST TRADER INTI 2 · $DUA · SOLANA") === "test_inti2" && jenisDari("ujiInti2", "➕ PENDUKUNG · TEST TRADER INTI 2 · $DUA · SOLANA") === "test_inti2");
catatKartu("ujiInti2", k5?.teks ?? "", {}, d);
const sU2 = daftarKartu({ saring: "testinti2", jam: 24 }, d).kartu;
ok("saring=testinti2 → hanya jenis test_inti2", sU2.length >= 1 && sU2.every((x) => x.jenis === "test_inti2"), sU2.map((x) => x.jenis));

// MC alert copyfomo keliru (8 Okt 2026, kasus MONTY: alert 1 $2,58M padahal harga 0,0000557 × suplai 1 M = ±$55,7rb, CA benar)
const kMonty = koreksiMcAlert(0.0000557, 2_580_000, [{ harga: 0.0000698, mc: 69_800 }]);
ok("koreksi MC: alert menyimpang > 3× dari suplai alert lain → dihitung ulang dari harga (±$55,7rb)", kMonty.dikoreksi && Math.abs(kMonty.mc! - 55_700) < 200, kMonty);
ok("koreksi MC: alert wajar (suplai sama) tidak diubah", !koreksiMcAlert(0.0000698, 69_800, [{ harga: 0.0000557, mc: 55_700 }]).dikoreksi);
ok("koreksi MC: tanpa alert pembanding / tanpa harga → tidak diubah", !koreksiMcAlert(0.0000557, 2_580_000, []).dikoreksi && !koreksiMcAlert(null, 2_580_000, [{ harga: 1, mc: 2 }]).dikoreksi);
const SOL5 = "So1aNaUjiInti55555555555555555555555555pump";
const insH = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, harga, teks) VALUES (?, ?, 'beli', 'MNT', 'solana', ?, ?, ?, ?, '')");
insH.run(T + 44 * M, "randomkol", SOL5, 700, 69_800, 0.0000698);
insH.run(T + 45 * M, "Aurelius0121", SOL5, 999, 2_580_000, 0.0000557);
const nK = kartu.length;
traderUjiTick(T + 46 * M, d, 2);
const kM = kartu.slice(nK).find((x) => x.teks.includes("MNT"));
ok("kartu menulis MC yang dikoreksi (≈$55.7K) + catatan alert keliru", !!kM && kM.teks.includes("di MC $55.7K") && kM.teks.includes("alert menulis $2.58M"), kM?.teks);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
