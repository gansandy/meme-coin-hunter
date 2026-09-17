// Uji VARIAN SC — scalping berputar di Semesta 30 (17 Sep 2026).
//   npx tsx src2/alat/uji-sc.ts
// TANPA Telegram, TANPA jaringan, TANPA menyentuh DB produksi: aturan masuk (tarikan, pantulan, volume, umur,
// kesegaran data), sumber volume (mikro_token vs proksi vol1h), pagu masuk ulang per hari, pemilihan kandidat
// dari kv semesta, isi kartu masuk/keluar, dan sanity config (SC paper saja, tidak live, tidak ke penerima sinyal).
import Database from "better-sqlite3";
import {
  catatMasuk, kandidatSc, kartuScKeluar, kartuScMasuk, kodeModal, masukHariIni, PERINGATAN, periksaSc,
  volumeMendukung, type OpsiSc,
} from "../belajar/scalping.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const DDL = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, pair_created_at INTEGER)",
  "CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, vol1h_usd REAL)",
  "CREATE TABLE mikro_token (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, beli_usd REAL, jual_usd REAL)",
];
const dbMemori = (): Database.Database => { const db = new Database(":memory:"); for (const d of DDL) db.prepare(d).run(); return db; };

const KINI = Date.parse("2026-09-17T12:00:00Z");
const MENIT = 60e3, JAM = 3600e3;
const OPSI: OpsiSc = {
  tarikPctMin: 10, tarikPctMaks: 20, tpPct: 20, slPct: 10, timeStopMenit: 45,
  maksMasukUlang: 3, maksPosisiChain: 3, modalUsd: [8, 40], umurMaksJam: 48,
};
const CA = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";

/** Deret harga 60 menit: naik ke puncak, turun, lalu 3 bacaan memantul (jalur "baik"). */
function deretBaik(akhir = 1.10): number[] {
  const h: number[] = [];
  for (let i = 0; i < 20; i++) h.push(1.0 + (0.3 * i) / 19);              // 1,00 → 1,30
  for (let i = 0; i < 37; i++) h.push(1.3 - (1.3 - akhir * 0.982) * (i / 36)); // 1,30 → sedikit di bawah akhir
  h.push(akhir * 0.986, akhir * 0.993, akhir);                            // 3 bacaan memantul
  return h;
}
/** Turun terus dari puncak: tiap bacaan membuat low baru (pisau jatuh). */
function deretPisau(akhir = 1.10): number[] {
  const h: number[] = [];
  for (let i = 0; i < 60; i++) h.push(1.3 - (1.3 - akhir) * (i / 59));
  return h;
}

interface Opsi2 { umurJam?: number; basiMenit?: number; vol1hNaik?: boolean; vol1h?: boolean; chain?: string; ca?: string }
function buat(db: Database.Database, harga: number[], o: Opsi2 = {}): { id: number; chain: string; symbol: string | null; address: string; pca: number | null; peringkat: number } {
  const chain = o.chain ?? "solana", ca = o.ca ?? CA;
  const tAkhir = KINI - (o.basiMenit ?? 1) * MENIT;
  const id = (db.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at) VALUES (?,?,'TES',?) RETURNING id")
    .get(chain, ca, tAkhir - (o.umurJam ?? 10) * JAM) as { id: number }).id;
  const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, vol1h_usd) VALUES (?,?,?,?)");
  const n = harga.length;
  harga.forEach((p, i) => {
    const ts = tAkhir - (n - 1 - i) * MENIT;
    // vol1h naik pelan (volume belum mengering) atau turun (mengering) — dipakai cadangan volumeMendukung
    const v = o.vol1h === false ? null : (o.vol1hNaik === false ? 100_000 - i * 1000 : 50_000 + i * 500);
    ins.run(id, ts, p, v);
  });
  return { id, chain, symbol: "TES", address: ca, pca: tAkhir - (o.umurJam ?? 10) * JAM, peringkat: 3 };
}

// ---------------------------------------------------------------------------
console.log("[1] aturan masuk SC");
{
  const db = dbMemori();
  const tok = buat(db, deretBaik());
  const r = periksaSc(db, tok, KINI, OPSI);
  harap(r.ok, `jalur baku lolos (${r.alasan ?? "ok"})`);
  const f = r.fakta!;
  harap(f.tarikPct > 10 && f.tarikPct < 20, `tarikan ${f.tarikPct.toFixed(1)} % ada di jendela 10–20 %`);
  harap(Math.abs(f.puncak60 - 1.3) < 0.01, `puncak 60 mnt = ${f.puncak60.toFixed(3)}`);
  harap(f.naikDariLoPct > 0, `sudah +${f.naikDariLoPct.toFixed(1)} % dari dasar jendela`);
  harap(f.sumberVol === "vol1h (proksi)", `sumber volume ditandai apa adanya: ${f.sumberVol}`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(1.27)), KINI, OPSI); // tarikan hanya 2 %
  harap(!r.ok && /tarikan hanya/.test(r.alasan ?? ""), `tarikan terlalu kecil ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(0.90)), KINI, OPSI); // tarikan 31 %
  harap(!r.ok && /bukan tarikan/.test(r.alasan ?? ""), `tarikan terlalu besar ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretPisau()), KINI, OPSI);
  harap(!r.ok && /low baru/.test(r.alasan ?? ""), `pisau jatuh ditolak walau tarikannya pas (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(), { vol1hNaik: false }), KINI, OPSI);
  harap(!r.ok && /volume/.test(r.alasan ?? ""), `volume mengering ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(), { vol1h: false }), KINI, OPSI);
  harap(!r.ok && /volume 5 mnt tidak diketahui/.test(r.alasan ?? ""), `volume tak diketahui = TOLAK, bukan lolos diam-diam (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(), { basiMenit: 20 }), KINI, OPSI);
  harap(!r.ok && /basi/.test(r.alasan ?? ""), `snapshot 20 mnt lalu ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik(), { umurJam: 100 }), KINI, OPSI);
  harap(!r.ok && /umur/.test(r.alasan ?? ""), `umur 100 jam ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const r = periksaSc(db, buat(db, deretBaik().slice(-4)), KINI, OPSI);
  harap(!r.ok && /tipis/.test(r.alasan ?? ""), `jalur 4 titik ditolak (${r.alasan})`);
}
{
  const db = dbMemori();
  const tok = buat(db, deretBaik(), { chain: "arc", ca: "0xabc" });
  harap(periksaSc(db, tok, KINI, OPSI).ok, "aturan yang sama berlaku di chain lain (arc)");
}

// ---------------------------------------------------------------------------
console.log("\n[2] sumber volume");
{
  const db = dbMemori();
  const tok = buat(db, deretBaik(), { vol1hNaik: false }); // vol1h mengering → cadangan akan menolak
  const t = KINI - MENIT;
  const ins = db.prepare("INSERT INTO mikro_token (token_id, ts, beli_usd, jual_usd) VALUES (?,?,?,?)");
  for (let i = 30; i >= 1; i--) ins.run(tok.id, t - i * MENIT, i <= 5 ? 900 : 100, i <= 5 ? 900 : 100); // 5 menit terakhir ramai
  const v = volumeMendukung(db, tok.id, t, []);
  harap(v.ok && v.sumber === "mikro_token", `mikro_token dipakai lebih dulu dan mendukung (${v.sumber}, ${Math.round(v.pendek)} vs ${Math.round(v.panjangPer5)})`);
  harap(periksaSc(db, tok, KINI, OPSI).ok, "mikro_token mengalahkan cadangan vol1h yang mengering");
}
{
  const db = dbMemori();
  const tok = buat(db, deretBaik());
  const t = KINI - MENIT;
  const ins = db.prepare("INSERT INTO mikro_token (token_id, ts, beli_usd, jual_usd) VALUES (?,?,?,?)");
  for (let i = 30; i >= 1; i--) ins.run(tok.id, t - i * MENIT, i <= 5 ? 10 : 500, 0); // 5 menit terakhir sepi
  const v = volumeMendukung(db, tok.id, t, []);
  harap(!v.ok && v.sumber === "mikro_token", "mikro_token sepi → ditolak (tidak jatuh ke cadangan yang lebih longgar)");
}

// ---------------------------------------------------------------------------
console.log("\n[3] pagu masuk ulang per hari");
{
  const db = dbMemori();
  harap(masukHariIni(db, 7, "2026-09-17") === 0, "token baru: 0 kali masuk hari ini");
  harap(catatMasuk(db, 7, "2026-09-17") === 1 && catatMasuk(db, 7, "2026-09-17") === 2, "penghitung naik tiap masuk");
  harap(masukHariIni(db, 7, "2026-09-18") === 0, "penghitung disetel ulang per tanggal WIB");
  harap(masukHariIni(db, 8, "2026-09-17") === 0, "token lain punya penghitung sendiri");
}

// ---------------------------------------------------------------------------
console.log("\n[4] kandidat dari kv semesta");
{
  const db = dbMemori();
  buat(db, deretBaik(), { ca: CA });
  buat(db, deretBaik(), { ca: "0xbsc1", chain: "bsc" });
  const terkini = {
    pada: KINI, n: 3,
    daftar: [
      { peringkat: 5, chain: "solana", ca: CA, symbol: "TES", skor: 6, nSumber: 2, lengkap: true, umurJam: 5, mcapUsd: 1e5 },
      { peringkat: 1, chain: "bsc", ca: "0xbsc1", symbol: "BSC", skor: 9, nSumber: 2, lengkap: true, umurJam: 5, mcapUsd: 1e5 },
      { peringkat: 2, chain: "solana", ca: "tidakAdaDiTokens", symbol: "X", skor: 8, nSumber: 2, lengkap: true, umurJam: 5, mcapUsd: 1e5 },
    ],
  };
  const k = kandidatSc(db, ["solana", "robinhood", "arc"], KINI, terkini);
  harap(k.length === 1 && k[0]!.address === CA, `hanya chain yang diuji yang ikut (dapat ${k.length})`);
  const k2 = kandidatSc(db, ["solana", "bsc"], KINI, terkini);
  harap(k2.length === 2 && k2[0]!.peringkat === 1, "urut peringkat: 10 besar diperiksa lebih dulu");
  harap(!k2.some((x) => x.address === "tidakAdaDiTokens"), "anggota yang belum ada di tabel tokens dilewati");
  harap(kandidatSc(db, ["solana"], KINI + 2 * JAM, terkini).length === 0, "kv semesta basi (> 45 mnt) → tidak ada kandidat");
}

// ---------------------------------------------------------------------------
console.log("\n[5] kartu masuk & keluar");
{
  const db = dbMemori();
  const f = periksaSc(db, buat(db, deretBaik()), KINI, OPSI).fakta!;
  const kartu = kartuScMasuk(f, OPSI, "Posisi paper SC40 #1 $40 dibuka. Kembar SC8 #2 $8 di harga masuk yang sama.", 2);
  for (const potong of ["⚡ SCALP MASUK $TES (solana)", "semesta #3", "masuk ke-2/3", "puncak 60 mnt", "TP +20 %", "SL −10 %", "time stop 45 mnt", "tidak bisa dibedakan dari beli acak"]) {
    harap(kartu.includes(potong), `kartu masuk memuat "${potong}"`);
  }
  harap(kartu.includes("`" + CA + "`"), "kartu masuk memuat CA penuh dalam backtick");
  const keluar = kartuScKeluar({ symbol: "TES", chain: "solana", address: CA, kode: "SC40", modal: 40, pnl: -4.2, alasan: "Time stop uji SC: 45 menit", menitTahan: 45, masuk: 1, keluar: 0.9 });
  harap(keluar.includes("🔴 SCALP KELUAR") && keluar.includes("−$4.20") && keluar.includes("−10.0 %"), "kartu keluar memuat arah, PnL & persen");
  harap(kartuScKeluar({ symbol: "T", chain: "solana", address: CA, kode: "SC8", modal: 8, pnl: 1.2, alasan: "TP", menitTahan: 9, masuk: 1, keluar: 1.2 }).includes("🟢"), "kartu keluar untung memakai 🟢");
  console.log("\n--- contoh kartu masuk ---\n" + kartu + "\n--- selesai ---");
}

// ---------------------------------------------------------------------------
console.log("\n[6] config SC — paper saja");
{
  const c = getConfig();
  harap(c.sc.tpPct === 20 && c.sc.slPct === 10 && c.sc.timeStopMenit === 45, `TP +20 / SL −10 / time stop 45 (dapat ${c.sc.tpPct}/${c.sc.slPct}/${c.sc.timeStopMenit})`);
  harap(c.sc.tarikPctMin === 10 && c.sc.tarikPctMaks === 20, "tarikan 10–20 % dari puncak 60 mnt");
  harap(c.sc.maksMasukUlang === 3 && c.sc.maksPosisiChain === 3, "maks 3 masuk ulang/token/hari & 3 posisi per chain");
  harap(JSON.stringify(c.sc.modalUsd) === "[8,40]", `modal kembar $8 & $40 (dapat ${JSON.stringify(c.sc.modalUsd)})`);
  harap(c.sc.feeSkenarioPct === 3, "skenario fee putaran 3 % terpasang untuk laporan PM");
  harap(!c.pt.varianGerbang.includes("SC") && !c.pt.varianGerbang.some((v) => v.startsWith("SC")), "SC TIDAK ikut gerbang paper→live");
  const liveSc = c.gmgnTrade.varian.some((v) => v.startsWith("SC")) || Object.values(c.gmgnTrade.varianChain).some((v) => v.some((x) => x.startsWith("SC")));
  harap(!liveSc, "SC tidak live di chain mana pun");
  harap(c.sc.kirimSinyal === false, "kartu SC TIDAK dikirim ke penerima sinyal (vonis riset P: aturan ini rugi)");
  harap(kodeModal(40) === "SC40" && kodeModal(8) === "SC8", "kode varian per modal: SC40 / SC8");
  harap(PERINGATAN.includes("0/27"), "peringatan kartu menyebut hasil backtest apa adanya");
}

console.log(gagal === 0 ? "\n✅ semua uji SC lulus" : `\n❌ ${gagal} uji SC gagal`);
process.exit(gagal === 0 ? 0 : 1);
