// UJI GRUP SCAN (Rick / TokenScan) — 18 Sep 2026.   npx tsx src2/alat/uji-scan-grup.ts
//
// Tanpa jaringan, tanpa Telegram, tanpa DB produksi (SQLite :memory: + migrasi dari berkas). Yang dibuktikan
// di sini adalah PAGAR, bukan rumus:
//   1. Whitelist chat: hanya judul PERSIS / chatId; sisa migrasi grup→supergrup & judul kembar = MATI.
//   2. Isi pesan: HANYA `^(/<perintah> |@<bot> )?<CA>$`. Kalimat yang memuat CA tetap DITOLAK.
//   3. Rem 1 kiriman/jeda, kuota harian, dedup per CA — semuanya dari tabel `scan_bot` (tahan restart).
//   4. Parser pada BALASAN NYATA yang direkam 18 Sep 2026 (TokenScan & Rick, BONK Solana & ARGUS Arc).
//   5. Field yang tidak ada di kartu tetap null — TIDAK PERNAH 0.
//   6. Timeout tercatat sebagai gagal+timeout, bukan hilang diam-diam.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { jalankanMigrasiKe } from "../db/database.js";
import {
  angkaSkala, barisScanRingkas, blokScanCek, chatScanAktif, gabungDataScan, isiPesanSah, lepasScanGrup,
  mintaScan, pasangScanGrup, periksaPeserta, pilihChatScan, rencanaKirim, statusRem, tempelScanKeLedger,
  terapkanFormat, terimaBalasanScan, umurMenitDari, uraiKartuScan,
  type DialogRingkas, type KlienScan, type PesertaRingkas,
} from "../belajar/scanGrup.js";

let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};
const dekat = (a: number | null, b: number, tol = 0.51): boolean => a !== null && Math.abs(a - b) <= tol;
const CA_SOL = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const CA_EVM = "0xece5ca8bf9220718e5727754026757512212cb3c";

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// BALASAN NYATA yang direkam saat uji sekali di "Scan Group" (18 Sep 2026 17:39 WIB). Handle pemanggil
// disamarkan; sisanya apa adanya supaya perbaikan parser selalu diuji terhadap bentuk yang sungguh ada.
// ══════════════════════════════════════════════════════════════════════════════════════════════════
const TOKENSCAN_BONK = `🔍‍ Bonk ($Bonk)
➰🟣 🌱1356d 👀326

📊 Token Stats
➰ MC:   $248.36M
➰ ATH:  $4.28B (-94.2% / 914d)
➰ USD:  0.0(5)2822 (5.2%)
➰ LIQ:  $266.01K
➰ VOL:  $452.38K (24h)
➰ 1H:   B 161 / S 271 (-40.59%)
➰ HLD:  1,019,789
➰ P:    5zp...uyA9 🐬
➰ DEV:  —

🔗 Socials [0s]
➰ TG • Web • 𝕏 • About

⚠️ Audit 🟧🟧
✅ DEX [PAID] [info]
❌ LP Ratio [0.11%]
❌ Top 10 Holders [38.74%]

DEX•DEF•GT•MOB•EXP•𝕏s

${CA_SOL}

✨ First Call by caller1 @ 248.36M

🐴 Trade on Telegram with the best fills!`;

const RICK_BONK = `💊 Bonk [248M/5%] $BONK
🌐 Solana @ Pump
💰 USD: 0.00000282
💎 FDV: 248M ⇨ 4.9B [22mo]
💦 Liq: 58.4K [x4249] ⋅ 🔥
📊 Vol: 450K ⋅ Age: 3y
📈 1H: 9K ⋅ 0.1% 🅑 162 Ⓢ 272

👥 TH: 6.6⋅3.8⋅3.1⋅3.1⋅3.0 [32%]
🤝 Total: 1M ⋅ avg 38w old
🌱 Fresh 1D: 3% ⋅ 7D: 8%
💹 Chart: DEX⋅DEF

${CA_SOL}
MAE⋅BAN⋅BNK⋅PDR⋅BLO⋅STB

💨 You are first @ 248.2M 👀 34K`;

const TOKENSCAN_ARGUS = `🔍‍ Argus ($ARGUS)
➰🟦🪙 🌱15d 👀589

📊 Token Stats
➰ MC:   $12.29M
➰ ATH:  $36.65M (-66.45% / 2d)
➰ USD:  0.01295 (-36.56%)
➰ LIQ:  $432.63K
➰ VOL:  $3.9M (24h)
➰ 1H:   B 134 / S 116 (15.52%)
➰ HLD:  15,757
➰ P:    0x6...1e02 ❓
➰ DEV:  0x7...bee4

🔗 Socials
➰ TG • Web • 𝕏 • About

⚠️ Audit 🟧🟧
✅ DEX [PAID] [info]
❌ LP Ratio [3.52%]
⚠️ Bundled [5.81%]

${CA_EVM}

✨ First Call by caller1 @ 12.29M `;

const RICK_ARGUS = `🟡 Argus [12.9M/-37%] $ARGUS
🌐 Arc @ Argus
💰 USD: 0.013
💎 FDV: 12.9M ⇨ 38.3M [2d]
💦 Liq: 432K [x30]
📊 Vol: 3.9M ⋅ Age: 15d
📈 1H: 100K ⋅ 1.4% 🅑 134 Ⓢ 116

👥 TH: 3.2⋅2.5⋅2.2⋅2.1⋅1.9 [21%]
🤝 Total: 15.8K ⋅ avg 47w old
🌱 Fresh 1D: 7% ⋅ 7D: 26%

${CA_EVM}`;

// Kartu SINTETIS bergaya bot lain — memastikan parser tidak terpaku pada dua contoh di atas.
const SINTETIS_LENGKAP = `PepeCoin [$PEPEX] 🐸
Chain: BSC
MCap: $780K | Liquidity: $95.5K | Volume 24h: $1.2M
Age: 2h 30m
ATH: $1.9M · from ATH: 58%
Holders: 412 · Top 10: 21.4%
Dev holds: 3.2% · Dev history: 2 previous rugs
Bundled: 14.8% · Snipers: 9% · Fresh wallets: 33% · Insiders: 4%
Dex Screener Paid: ✅ · Boosts: 30
LP burned: 100% · Mint: revoked · Freeze: revoked
Tax: 5/5
Score: 71
Risk: MEDIUM
https://x.com/pepexbsc  https://pepex.io  https://t.me/pepexchat
Called by: @alphaguy, @degenmax
First call by @alphaguy at $120K
0x1111111111111111111111111111111111111111`;

const SINTETIS_MISKIN = `❔ UnknownToken
No data available for this token yet, try again later.`;

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 1. PAGAR 1: whitelist chat ──");
{
  const dlg: DialogRingkas[] = [
    { id: "-1004408686881", judul: "Scan Group", entity: { t: "supergroup" } },
    { id: "-1001111111111", judul: "Grup Lain", entity: {} },
  ];
  const a = pilihChatScan(dlg, { chatId: null, judul: "Scan Group" });
  harap(a.ok && a.dialog.id === "-1004408686881", "judul persis → satu chat");
  const b = pilihChatScan(dlg, { chatId: null, judul: "scan group" });
  harap(b.ok, "judul tidak peka huruf besar/kecil");
  const c = pilihChatScan(dlg, { chatId: null, judul: "Scan Grup" });
  harap(!c.ok && /belum menjadi anggota/.test(c.alasan), "judul salah → MATI + pesan keanggotaan", JSON.stringify(c));
  const d = pilihChatScan(dlg, { chatId: null, judul: "" });
  harap(!d.ok, "judul kosong → MATI");
  // Kasus NYATA 18 Sep 2026: ada dua dialog berjudul "Scan Group" (satu sisa migrasi grup→supergrup).
  const kembar = [...dlg, { id: "-5517980127", judul: "Scan Group", entity: {} }];
  const e = pilihChatScan(kembar, { chatId: null, judul: "Scan Group" });
  harap(!e.ok && /AMBIGU/.test(e.alasan), "judul kembar → MATI (bukan menebak)", JSON.stringify(e));
  const f = pilihChatScan(kembar, { chatId: "-1004408686881", judul: "Scan Group" });
  harap(f.ok && f.dialog.id === "-1004408686881", "chatId memutus keambiguan");
  const g = pilihChatScan(dlg, { chatId: "-999", judul: "Scan Group" });
  harap(!g.ok, "chatId tidak ada → MATI (tidak jatuh ke judul)");
}

console.log("── 2. PAGAR 1b: komposisi peserta ──");
{
  const nyata: PesertaRingkas[] = [
    { username: "cuanlpbot", nama: "GanAlpha", bot: true },
    { username: "SOLnBASE", nama: "SOLnBASE", bot: false },
    { username: "tokenscan", nama: "TokenScan", bot: true },
    { username: "rick", nama: "Rick", bot: true },
  ];
  const a = periksaPeserta(nyata, { maksAnggota: 8, botWajib: [] });
  harap(a.ok && a.botHadir.length === 3 && a.botHadir.includes("rick"), "grup nyata lolos, 3 bot terdeteksi");
  const b = periksaPeserta(nyata, { maksAnggota: 8, botWajib: ["@Rick", "tokenscan"] });
  harap(b.ok, "botWajib cocok tanpa peduli @ dan huruf besar");
  const c = periksaPeserta(nyata, { maksAnggota: 8, botWajib: ["RickBurpBot"] });
  harap(!c.ok, "username bot yang DITEBAK salah → MATI (jangan menebak)");
  const ramai = Array.from({ length: 40 }, (_, i) => ({ username: `u${i}`, nama: null, bot: false }));
  const d = periksaPeserta(ramai, { maksAnggota: 8, botWajib: [] });
  harap(!d.ok && /lebih dari/.test(d.alasan), "grup ramai berjudul sama → MATI");
  harap(!periksaPeserta([], { maksAnggota: 8, botWajib: [] }).ok, "peserta kosong → MATI");
}

console.log("── 3. PAGAR 2: isi pesan ──");
{
  harap(isiPesanSah(CA_SOL).ok, "CA Solana telanjang diterima");
  harap(isiPesanSah(CA_EVM).ok, "CA EVM telanjang diterima");
  harap(isiPesanSah(`/scan ${CA_SOL}`).ok, "/scan <CA> diterima");
  harap(isiPesanSah(`/x ${CA_SOL}`).ok, "/x <CA> diterima (perintah bot ditentukan uji nyata)");
  harap(isiPesanSah(`@tokenscan ${CA_SOL}`).ok, "@bot <CA> diterima");
  harap(isiPesanSah(`@tokenscan ${CA_SOL}`).ca === CA_SOL, "CA diekstrak dari bentuk mention");
  harap(!isiPesanSah(`cek dong ${CA_SOL}`).ok, "KALIMAT yang memuat CA DITOLAK");
  harap(!isiPesanSah(`${CA_SOL} ${CA_EVM}`).ok, "dua CA sekaligus DITOLAK");
  harap(!isiPesanSah("halo, apa kabar?").ok, "teks bebas DITOLAK");
  harap(!isiPesanSah(`${CA_SOL}\nbaris kedua`).ok, "pesan banyak baris DITOLAK");
  harap(!isiPesanSah(` ${CA_SOL}`).ok, "spasi di tepi DITOLAK");
  harap(!isiPesanSah("").ok, "pesan kosong DITOLAK");
  harap(!isiPesanSah("0xdeadbeef").ok, "alamat pendek DITOLAK");
  harap(!isiPesanSah(`/scan ${CA_SOL} extra`).ok, "argumen tambahan DITOLAK");
  harap(!isiPesanSah("/matikanbot 0x0").ok, "perintah berbahaya tanpa CA DITOLAK");
  harap(!isiPesanSah("x".repeat(200)).ok, "pesan panjang DITOLAK");
}

console.log("── 4. Rencana kirim per bot ──");
{
  harap(terapkanFormat("{ca}", CA_SOL) === CA_SOL, "format {ca} → CA polos");
  harap(terapkanFormat("/x {ca}", CA_SOL) === `/x ${CA_SOL}`, "format perintah");
  const a = rencanaKirim(CA_SOL, {}, ["rick", "tokenscan"]);
  harap(a.kirim.length === 1 && a.kirim[0]!.teks === CA_SOL, "format kosong → SATU kiriman CA polos");
  // Temuan uji nyata: Rick MEMBALAS CA polos, jadi satu kiriman melayani dua bot (hemat kuota).
  const b = rencanaKirim(CA_SOL, { rick: "{ca}", tokenscan: "{ca}" }, ["rick", "tokenscan"]);
  harap(b.kirim.length === 1, "dua format identik → SATU kiriman (hemat kuota)");
  const c = rencanaKirim(CA_SOL, { rick: "/x {ca}", tokenscan: "{ca}" }, ["rick", "tokenscan"]);
  harap(c.kirim.length === 2, "format berbeda → dua kiriman");
  const d = rencanaKirim(CA_SOL, { hantu: "{ca}" }, ["rick", "tokenscan"]);
  harap(d.kirim.length === 1 && d.kirim[0]!.bot === null && d.ditolak.length === 1, "bot yang tidak ada di grup dibuang");
  const e = rencanaKirim(CA_SOL, { rick: "tolong cek {ca} ya" }, ["rick"]);
  harap(e.ditolak.length === 1 && e.kirim[0]!.teks === CA_SOL, "format yang menghasilkan kalimat DITOLAK");
}

console.log("── 5. Parser: balasan NYATA TokenScan (BONK, Solana) ──");
{
  const d = uraiKartuScan(TOKENSCAN_BONK);
  harap(d.simbol === "BONK", "simbol", d.simbol ?? "null");
  harap(d.nama === "Bonk", "nama tanpa emoji", d.nama ?? "null");
  harap(d.chain === "solana", "chain dari bentuk CA", d.chain ?? "null");
  harap(dekat(d.mcapUsd, 248_360_000, 1), "MC $248,36 jt", String(d.mcapUsd));
  harap(dekat(d.likuiditasUsd, 266_010, 1), "LIQ $266,01 rb", String(d.likuiditasUsd));
  harap(dekat(d.volume24hUsd, 452_380, 1), "VOL 24 j", String(d.volume24hUsd));
  harap(dekat(d.athUsd, 4_280_000_000, 1), "ATH $4,28 M", String(d.athUsd));
  harap(dekat(d.athJarakPct, -94.2, 0.05) && !d.athJarakDihitung, "jarak ATH −94,2 % dari teks", String(d.athJarakPct));
  harap(d.holder === 1_019_789, "holder 1.019.789", String(d.holder));
  harap(dekat(d.top10Pct, 38.74, 0.01), "top 10 38,74 %", String(d.top10Pct));
  harap(dekat(d.umurMenit, 1356 * 1440, 1), "umur 1356 hari (penanda 🌱)", String(d.umurMenit));
  harap(d.dexPaid === true, "DEX [PAID] → true", String(d.dexPaid));
  harap(d.risikoBot === "🟧🟧", "audit apa adanya", d.risikoBot ?? "null");
  harap(d.ca === CA_SOL, "CA terbaca");
  harap((d.firstCall ?? "").includes("caller1"), "first call", d.firstCall ?? "null");
  // MISSING ≠ NOL — BONK tidak punya baris bundle/sniper/dev%
  harap(d.bundlePct === null && d.sniperPct === null && d.devHoldPct === null && d.insiderPct === null,
    "field yang tidak ada di kartu tetap null (bukan 0)");
  harap(d.terbacaN >= 12, "≥ 12 field terbaca", String(d.terbacaN));
}

console.log("── 6. Parser: balasan NYATA Rick (BONK, Solana) ──");
{
  const d = uraiKartuScan(RICK_BONK);
  harap(d.simbol === "BONK", "simbol", d.simbol ?? "null");
  harap(d.nama === "Bonk", "nama sebelum kurung siku", d.nama ?? "null");
  harap(d.chain === "solana", "chain dari penanda 🌐", d.chain ?? "null");
  harap(dekat(d.fdvUsd, 248_000_000, 1), "FDV 248M", String(d.fdvUsd));
  harap(dekat(d.athUsd, 4_900_000_000, 1), "ATH dari panah ⇨ 4.9B", String(d.athUsd));
  harap(d.athJarakDihitung && dekat(d.athJarakPct!, -94.9, 0.2), "jarak ATH DIHITUNG & ditandai", String(d.athJarakPct));
  harap(dekat(d.likuiditasUsd, 58_400, 1), "Liq 58,4K", String(d.likuiditasUsd));
  harap(dekat(d.volume24hUsd, 450_000, 1), "Vol 450K", String(d.volume24hUsd));
  harap(dekat(d.umurMenit, 3 * 525_600, 1), "Age 3y", String(d.umurMenit));
  harap(dekat(d.top10Pct, 32, 0.01), "TH [32%] → top10", String(d.top10Pct));
  harap(d.holder === 1_000_000, "Total 1M → holder", String(d.holder));
  harap(dekat(d.freshPct, 3, 0.01), "Fresh 1D 3 %", String(d.freshPct));
  harap(d.lpBurnPct === 100, "🔥 di baris Liq → LP burn 100 %", String(d.lpBurnPct));
  harap(d.mcapUsd === null, "Rick tidak menulis MC → null, bukan 0", String(d.mcapUsd));
}

console.log("── 7. Parser: chain Arc (EVM) dari kedua bot + penggabungan ──");
{
  const ts = uraiKartuScan(TOKENSCAN_ARGUS);
  const rk = uraiKartuScan(RICK_ARGUS);
  harap(dekat(ts.bundlePct, 5.81, 0.01), "TokenScan: Bundled [5.81%]", String(ts.bundlePct));
  harap(ts.holder === 15_757, "TokenScan: HLD 15.757", String(ts.holder));
  harap(dekat(ts.athJarakPct, -66.45, 0.05), "TokenScan: jarak ATH −66,45 %", String(ts.athJarakPct));
  harap(rk.chain === "arc", "Rick: chain arc terbaca", rk.chain ?? "null");
  harap(dekat(rk.top10Pct, 21, 0.01), "Rick: TH [21%]", String(rk.top10Pct));
  harap(dekat(rk.umurMenit, 15 * 1440, 1), "Rick: Age 15d", String(rk.umurMenit));
  const g = gabungDataScan(rk, ts);
  harap(g.chain === "arc", "gabungan mempertahankan chain arc");
  harap(dekat(g.bundlePct, 5.81, 0.01), "gabungan mengambil bundle dari TokenScan", String(g.bundlePct));
  harap(!g.athJarakDihitung && dekat(g.athJarakPct, -66.45, 0.05), "jarak ATH TERUKUR mengalahkan yang dihitung");
  harap(g.terbacaN > rk.terbacaN, "gabungan lebih lengkap dari satu bot saja");
  const baris = barisScanRingkas({
    ca: CA_EVM, chain: "arc", bot: "rick+tokenscan", diminta: 0, dibalas: 1, latensiMs: 1,
    teksMentah: RICK_ARGUS, data: g, dariCache: false, gagal: false, alasan: null,
  });
  harap((baris ?? "").includes("bundle") && (baris ?? "").includes("top10"), "baris kartu memuat bundle & top10", baris ?? "null");
  harap((baris ?? "").includes("LABEL, bukan gerbang"), "baris kartu menyebut dirinya LABEL");
}

console.log("── 8. Parser: kartu gaya lain & kartu miskin ──");
{
  const d = uraiKartuScan(SINTETIS_LENGKAP);
  harap(d.simbol === "PEPEX" && d.chain === "bsc", "simbol & chain", `${d.simbol}/${d.chain}`);
  harap(dekat(d.mcapUsd, 780_000, 1) && dekat(d.likuiditasUsd, 95_500, 1), "mcap & likuiditas");
  harap(dekat(d.volume24hUsd, 1_200_000, 1), "volume 24h", String(d.volume24hUsd));
  harap(dekat(d.umurMenit, 150, 0.01), "umur 2h 30m", String(d.umurMenit));
  harap(dekat(d.athJarakPct, -58, 0.01), "'from ATH: 58%' dinormalkan ke −58", String(d.athJarakPct));
  harap(d.holder === 412 && dekat(d.top10Pct, 21.4, 0.01), "holder & top10");
  harap(dekat(d.devHoldPct, 3.2, 0.01) && (d.devRiwayat ?? "").includes("2 previous rugs"), "dev % & riwayat dev", `${d.devHoldPct}/${d.devRiwayat}`);
  harap(dekat(d.bundlePct, 14.8, 0.01) && dekat(d.sniperPct, 9, 0.01) && dekat(d.freshPct, 33, 0.01) && dekat(d.insiderPct, 4, 0.01), "bundle/sniper/fresh/insider");
  harap(d.dexPaid === true && d.boost === 30, "dex paid & boost", `${d.dexPaid}/${d.boost}`);
  harap(d.lpBurnPct === 100 && d.mintAktif === false && d.freezeAktif === false, "LP burn, mint & freeze dicabut", `${d.lpBurnPct}/${d.mintAktif}/${d.freezeAktif}`);
  harap(dekat(d.pajakBeliPct, 5, 0.01) && dekat(d.pajakJualPct, 5, 0.01), "pajak 5/5");
  harap(d.skorBot === 71 && d.risikoBot === "MEDIUM", "skor & risiko bawaan bot", `${d.skorBot}/${d.risikoBot}`);
  harap(d.sosial.x === "https://x.com/pepexbsc" && d.sosial.tg === "https://t.me/pepexchat" && d.sosial.web === "https://pepex.io", "sosial");
  harap(d.calledBy.includes("alphaguy") && d.calledBy.includes("degenmax"), "called by");

  const m = uraiKartuScan(SINTETIS_MISKIN);
  harap(m.mcapUsd === null && m.holder === null && m.bundlePct === null, "kartu miskin → semua null");
  harap(m.terbacaN <= 2, "kartu miskin: terbacaN kecil", String(m.terbacaN));
  harap(uraiKartuScan("").terbacaN === 0, "teks kosong tidak melempar");
  harap(blokScanCek(null).includes("belum tersedia"), "blok /cek untuk hasil null");
}

console.log("── 9. Angka & durasi ──");
{
  harap(angkaSkala("$41.6k") === 41_600, "41.6k");
  harap(angkaSkala("1,019,789") === 1_019_789, "pemisah ribuan koma");
  harap(dekat(angkaSkala("4.28B"), 4_280_000_000, 1), "miliar", String(angkaSkala("4.28B")));
  harap(angkaSkala("bukan angka") === null, "teks bukan angka → null");
  harap(angkaSkala(null) === null, "null → null (bukan 0)");
  harap(umurMenitDari("3d 4h") === 3 * 1440 + 240, "3d 4h");
  harap(umurMenitDari("38w") === 38 * 10_080, "38 minggu");
  harap(umurMenitDari("tanpa satuan") === null, "tanpa satuan → null");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 10. Rem, dedup, kuota, timeout (DB :memory:) ──");
const db = new Database(":memory:");
jalankanMigrasiKe(db);

// Konfigurasi HANYA di memori proses uji (tidak menyentuh config/config.json).
const cfg = getConfig().scanGrup;
cfg.aktif = true; cfg.judul = "Scan Group"; cfg.chatId = null; cfg.bot = [];
cfg.formatPerBot = {}; cfg.maksAnggota = 8; cfg.jedaDetik = 0; cfg.dedupMenit = 30;
cfg.maksHarian = 150; cfg.tungguBalasDetik = 1;

const dialog: DialogRingkas[] = [{ id: "-1004408686881", judul: "Scan Group", entity: { g: 1 } }];
const peserta: PesertaRingkas[] = [
  { username: "tokenscan", nama: "TokenScan", bot: true },
  { username: "rick", nama: "Rick", bot: true },
  { username: "pemilik", nama: "Pemilik", bot: false },
];

const terkirim: string[] = [];
let balasDengan: string | null = TOKENSCAN_BONK;
const klienPalsu: KlienScan = {
  async sendMessage(_peer, p) {
    terkirim.push(p.message);
    const id = terkirim.length;
    if (balasDengan !== null) {
      const isi = balasDengan;
      setTimeout(() => terimaBalasanScan({
        chatId: "-1004408686881", msgId: 900 + id, balasKe: id, pengirim: "TokenScan", teks: isi, pada: Date.now(),
      }), 15);
    }
    return { id };
  },
};

await (async () => {
  harap(await pasangScanGrup(klienPalsu, dialog, async () => peserta), "klien terpasang ke chat whitelist");
  harap(chatScanAktif("-1004408686881") && !chatScanAktif("-100999"), "hanya chat whitelist yang dikenali");

  const h1 = await mintaScan(CA_SOL, "solana", "cek", { db });
  harap(h1 !== null && !h1.gagal, "permintaan pertama dibalas", JSON.stringify(h1?.alasan));
  harap(terkirim.length === 1 && terkirim[0] === CA_SOL, "yang dikirim PERSIS CA polos", JSON.stringify(terkirim));
  harap(h1?.data.simbol === "BONK", "balasan terurai");
  const baris1 = db.prepare("SELECT * FROM scan_bot ORDER BY id DESC LIMIT 1").get() as
    { ca: string; chat_id: string; sumber_permintaan: string; teks_mentah: string | null; gagal: number; terbaca_n: number | null; latensi_ms: number | null };
  harap(baris1.ca === CA_SOL && baris1.chat_id === "-1004408686881" && baris1.sumber_permintaan === "cek", "baris scan_bot lengkap");
  harap((baris1.teks_mentah ?? "").includes("Token Stats") && baris1.gagal === 0, "teks mentah disimpan apa adanya");
  harap((baris1.terbaca_n ?? 0) > 5 && baris1.latensi_ms !== null, "terbaca_n & latensi tercatat");

  const h2 = await mintaScan(CA_SOL, "solana", "kartu", { db });
  harap(h2?.dariCache === true && terkirim.length === 1, "DEDUP: CA yang sama tidak dikirim ulang");

  harap(await mintaScan("bukan-ca", null, "latar", { db }) === null, "CA tidak sah tidak pernah dikirim");
  harap(terkirim.length === 1, "tidak ada kiriman tambahan untuk CA tidak sah");

  // TIMEOUT tercatat, bukan hilang diam-diam
  balasDengan = null;
  const h3 = await mintaScan(CA_EVM, "arc", "cek", { db });
  harap(h3 !== null && h3.gagal && /tidak ada balasan/.test(h3.alasan ?? ""), "timeout → gagal berlabel", JSON.stringify(h3?.alasan));
  const baris3 = db.prepare("SELECT * FROM scan_bot WHERE ca = ?").get(CA_EVM) as { gagal: number; timeout: number; teks_mentah: string | null };
  harap(baris3.gagal === 1 && baris3.timeout === 1 && baris3.teks_mentah === null, "timeout tercatat di scan_bot");

  // KUOTA HARIAN
  const rem = statusRem(db);
  harap(rem.kirimHariIni === 2 && rem.sisaHarian === cfg.maksHarian - 2, "hitungan kuota harian", JSON.stringify(rem));
  cfg.maksHarian = 2;
  balasDengan = TOKENSCAN_ARGUS;
  harap(await mintaScan("So11111111111111111111111111111111111111112", "solana", "latar", { db }) === null, "kuota habis → tidak dikirim");
  harap(terkirim.length === 2, "benar-benar tidak ada kiriman saat kuota habis");
  cfg.maksHarian = 150;

  // Balasan dari chat LAIN tidak pernah menempel
  const sebelum = terkirim.length;
  terimaBalasanScan({ chatId: "-100999", msgId: 1, balasKe: null, pengirim: "TokenScan", teks: TOKENSCAN_BONK, pada: Date.now() });
  harap(terkirim.length === sebelum, "balasan dari chat lain diabaikan");

  // Tempel ke observasi_ledger
  db.prepare(
    `INSERT INTO observasi_ledger (kunci, pada, varian, chain, ca, versi_aturan, status, alasan, ukuran_usd,
       exit_aturan, horizon_jam, horizon_habis, fee_pct, fee_tetap, no_fill_aturan, fill)
     VALUES ('k1', ?, 'SW', 'solana', ?, 'v1', 'lulus', '-', 8, '-', 24, ?, 0.01, 0.1, '-', 'fill')`)
    .run(Date.now(), CA_SOL, Date.now() + 864e5);
  const n = tempelScanKeLedger(db, "solana", CA_SOL, h1!);
  harap(n === 1, "satu baris ledger ditempeli", String(n));
  const led = db.prepare("SELECT scan_bot, scan_top10_pct, scan_holder, scan_bundle_pct, scan_dex_paid FROM observasi_ledger WHERE kunci = 'k1'")
    .get() as { scan_bot: string | null; scan_top10_pct: number | null; scan_holder: number | null; scan_bundle_pct: number | null; scan_dex_paid: number | null };
  harap(dekat(led.scan_top10_pct, 38.74, 0.01) && led.scan_holder === 1_019_789 && led.scan_dex_paid === 1, "kolom scan_* terisi");
  harap(led.scan_bundle_pct === null, "bundle yang tidak ada di kartu tetap NULL di ledger");
  harap(tempelScanKeLedger(db, "solana", CA_SOL, h1!) === 0, "tidak menimpa baris yang sudah punya data scan");

  lepasScanGrup();
  harap(await mintaScan(CA_SOL, "solana", "cek", { db }) !== null, "cache tetap terbaca walau klien dilepas");
  harap(!chatScanAktif("-1004408686881"), "sesudah dilepas tidak ada chat yang aktif");
})();

console.log(`\n${ok} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
