// UJI 🤝 KONFLUENSI TOP TRADER (5 Okt 2026) — npx tsx src2/alat/uji-konfluensi-top.ts
// Dijaga: hanya top trader (inti ∪ tambahan) yang dihitung; ≥ 2 trader berbeda per CA; EVM tanpa beda huruf; status jual (porsi bag);
// chain tak didukung terbaca dari teks alert; kartu sekali per kenaikan jumlah trader (bukan saat job pertama jalan); pesan ter-pin
// dikirim+pin sekali lalu DIEDIT (bukan pesan baru) dan tidak diedit bila isi sama; kartuLog jenis konfluensi_top; /pasang alias.
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { onNotifyPipa } from "../events.js";
import { konfluensiTopTick, setTopTrader, susunDaftarPin, susunKonfluensiTop, type PengirimPin } from "../belajar/konfluensiTop.js";
import { jenisDari } from "../belajar/kartuLog.js";
import { pasangTopik } from "../pipa/kartu.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const SOL = "61nBtbHTfxCJikoUQJUizYv2tKSHg2KJ3r9YsdLxpump", ETH = "0x1b54e762aa34cf6e28e9c082f2848e28e45da6b8";
const T = Date.now();
const a = (pada: number, handle: string, arah: string, ca: string, chain: string | null, usd: number, mc: number, teks = "") => ({ pada, handle, arah, symbol: chain ? "MEME" : "CLAUS", chain, ca, size_usd: usd, mcap_usd: mc, teks });

// [1] fungsi murni
const top = setTopTrader(["frankdegods", "Orion"], ["@rodotfun", "cryptojuggler3"]);
ok("set top trader: inti ∪ tambahan, huruf kecil, tanpa @", top.has("orion") && top.has("rodotfun") && top.size === 4);
const alert = [
  a(T - 50 * 60_000, "frankdegods", "beli", SOL, "solana", 2000, 120_000),
  a(T - 40 * 60_000, "randomkol", "beli", SOL, "solana", 900, 130_000), // bukan top trader
  a(T - 30 * 60_000, "Orion", "beli", SOL, "solana", 1500, 150_000),
  a(T - 25 * 60_000, "Orion", "beli", SOL, "solana", 500, 160_000), // menambah → total $2.000
  a(T - 10 * 60_000, "frankdegods", "jual", SOL, "solana", 0, 0, "🔴 frankdegods sold MEME\nbag sold 100%"),
  a(T - 20 * 60_000, "rodotfun", "beli", "0x1B54E762AA34CF6E28E9C082F2848E28E45DA6B8", null, 6400, 1_750_000, "⛓  chain  ethereum"),
  a(T - 15 * 60_000, "cryptojuggler3", "beli", ETH, null, 3000, 2_000_000, "⛓  chain  ethereum"),
  a(T - 5 * 60_000, "frankdegods", "beli", "So1oToken1111111111111111111111111111111pump", "solana", 800, 50_000), // 1 trader saja
];
const daftar = susunKonfluensiTop(alert, top, new Set(["frankdegods", "orion"]), 2, (c, ca) => ca === SOL ? 300_000 : null);
const sol = daftar.find((k) => k.ca === SOL), eth = daftar.find((k) => k.ca === ETH);
ok("2 konfluensi (token 1-trader & KOL non-top diabaikan)", daftar.length === 2, daftar.map((k) => k.ca));
ok("SOL: 2 top trader urut beli, Orion total $2.000, frankdegods ★ keluar (bag 100 %)", !!sol && sol.pembeli.map((p) => p.handle).join(",") === "frankdegods,Orion"
  && sol.pembeli[1]!.usd === 2000 && sol.pembeli[0]!.inti && sol.pembeli[0]!.jual && sol.pembeli[0]!.sisa === 0 && !sol.pembeli[1]!.jual, sol);
ok("SOL: MC awal $120K → kini $300K = +150 %", !!sol && sol.mcAwal === 120_000 && sol.mcKini === 300_000 && Math.round(sol.ubahPct!) === 150);
ok("ETH: CA beda huruf digabung, chain dari teks alert 'ethereum', chain bot null", !!eth && eth.pembeli.length === 2 && eth.chain === null && eth.chainTeks === "ethereum");
ok("urutan: yang TERBARU di atas (bukan jumlah trader)", daftar.length === 2 && daftar[0]!.terakhir >= daftar[1]!.terakhir && (daftar[0]!.pembeli.length < daftar[1]!.pembeli.length || daftar[0]!.terakhir > daftar[1]!.terakhir), daftar.map((k) => [k.sym, k.terakhir, k.pembeli.length]));
const pin = susunDaftarPin(daftar, { now: T, jam: 24, minTrader: 2, nTop: 4 });
ok("pesan pin: judul 📌, $MEME + $CLAUS, ★, 🔴keluar, CA <code>, bukan saran beli", pin.startsWith("📌 <b>KONFLUENSI TOP TRADER · 24 jam</b>") && pin.includes("$MEME") && pin.includes("$CLAUS")
  && pin.includes("frankdegods★") && pin.includes("🔴keluar") && pin.includes(`<code>${SOL}</code>`) && pin.includes("bukan saran beli") && pin.length < 3900, pin);
ok("pesan pin kosong tetap sah", susunDaftarPin([], { now: T, jam: 24, minTrader: 2, nTop: 4 }).includes("Belum ada konfluensi"));
const banyak = Array.from({ length: 80 }, (_, i) => ({ ...sol!, ca: SOL.slice(0, -6) + String(i).padStart(6, "0") }));
const pinBanyak = susunDaftarPin(banyak, { now: T, jam: 24, minTrader: 2, nTop: 4 });
ok("pesan pin dipotong < 4096 huruf + catatan token lain", pinBanyak.length < 4096 && pinBanyak.includes("token lain"), pinBanyak.length);
ok("kartuLog: judul KONFLUENSI TOP TRADER → jenis konfluensi_top (bukan konfluensi)", jenisDari("konfluensiTop", "🤝 KONFLUENSI TOP TRADER · $MEME · SOLANA — 2 top trader") === "konfluensi_top"
  && jenisDari("sinyal", "🧲 KONFLUENSI ALPHA") === "konfluensi");

// [2] /pasang alias
const cfgUji = JSON.parse(JSON.stringify(getConfig()));
const p = pasangTopik("/pasang@cuanlpbot konfluensitop", -1001, 777, () => cfgUji);
ok("/pasang konfluensitop → topik konfluensiTop", p.ok && p.topik === "konfluensiTop", p);

// [3] job: status awal tanpa kartu, kartu saat trader bertambah, pin sekali lalu edit
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
kvSetJson("trader_inti", ["frankdegods", "orion"]);
const cfg = getConfig();
cfg.konfluensiTop.tambahan = ["rodotfun", "cryptojuggler3"]; cfg.konfluensiTop.editJedaDetik = 0;
cfg.telegram.grupPipa.chatId = -1001; (cfg.telegram.grupPipa.topik as Record<string, number>).konfluensiTop = 777;
const kartu: string[] = [];
onNotifyPipa((topik, teks) => { if (topik === "konfluensiTop") kartu.push(teks); });
const log: string[] = [];
const pengirim: PengirimPin = {
  kirimPin: async (c, th, html) => { log.push(`kirim ${c}/${th}`); return 4242; },
  edit: async (c, id, html) => { log.push(`edit ${id}`); return "ok"; },
};
const ins = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
for (const r of alert.slice(0, 4)) ins.run(r.pada, r.handle, r.arah, r.symbol, r.chain, r.ca, r.size_usd, r.mcap_usd, r.teks);
const r1 = await konfluensiTopTick(pengirim, T);
ok("tick pertama: tanpa kartu (status awal), pesan daftar dikirim + dipin", r1.kartu === 0 && r1.pin === "baru-dipin" && log.join("|") === "kirim -1001/777", { r1, log });
const r2 = await konfluensiTopTick(pengirim, T + 60_000);
ok("tick kedua tanpa perubahan: tidak ada kartu, pin tidak diedit (isi sama)", r2.kartu === 0 && r2.pin === "sama" && log.length === 1, { r2, log });
for (const r of alert.slice(5, 7)) ins.run(r.pada, r.handle, r.arah, r.symbol, r.chain, r.ca, r.size_usd, r.mcap_usd, r.teks);
ins.run(T + 90_000, "rodotfun", "beli", "MEME", "solana", SOL, 1000, 200_000, "");
const r3 = await konfluensiTopTick(pengirim, T + 120_000);
ok("konfluensi baru (CLAUS) + trader ke-3 di MEME → 2 kartu; daftar diedit, bukan pesan baru", r3.kartu === 2 && r3.pin === "diedit" && log.at(-1) === "edit 4242" && log.filter((x) => x.startsWith("kirim")).length === 1, { r3, log });
ok("kartu: judul 🤝 KONFLUENSI TOP TRADER, '2 → 3 top trader', bukan saran beli", kartu.some((k) => k.includes("KONFLUENSI TOP TRADER · $MEME") && k.includes("2 → 3 top trader")) && kartu.every((k) => k.includes("bukan saran beli")), kartu);
const r4 = await konfluensiTopTick(pengirim, T + 180_000);
ok("tick berikut: kartu tidak diulang", r4.kartu === 0, r4);
const pengirimGagal: PengirimPin = { kirimPin: async () => { log.push("kirim-ulang"); return 5151; }, edit: async () => "gagal" };
ins.run(T + 200_000, "cryptojuggler3", "beli", "MEME", "solana", SOL, 700, 210_000, "");
const r5 = await konfluensiTopTick(pengirimGagal, T + 240_000);
ok("pesan pin terhapus (edit gagal) → kirim + pin ulang", r5.pin === "baru-dipin" && log.at(-1) === "kirim-ulang", { r5, log });

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
