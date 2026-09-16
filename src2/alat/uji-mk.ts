// Uji varian MK — kapitulasi / "McLaren entry" (17 Sep 2026, riset docs/riset/hasil-g.md keluarga G).
//   npx tsx src2/alat/uji-mk.ts
// TANPA Telegram, TANPA jaringan, TANPA menyentuh DB produksi: semesta atensi bertahan, tiap syarat masuk
// (umur, MC, koreksi ≥ 40 % dari tinggi 6 j, tanda memantul, holder/likuiditas 24 j, snapshot basi), dedup 3 hari,
// isi kartu sinyal, dan sanity config (MK di gerbang tapi TIDAK live).
import Database from "better-sqlite3";
import { bolehKirimMk, DEDUP_MK_MS, kandidatAtensi, kartuMk, periksaMk, type OpsiMk } from "../belajar/kapitulasi.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const DDL = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, pair_created_at INTEGER)",
  "CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL, liquidity_usd REAL, holder_count INTEGER)",
  "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT)",
];
const dbMemori = (): Database.Database => { const db = new Database(":memory:"); for (const d of DDL) db.prepare(d).run(); return db; };

const KINI = Date.parse("2026-09-17T12:00:00Z");
const JAM = 3600e3, HARI = 86400e3;
const OPSI: OpsiMk = { mcMinUsd: 1_000_000, koreksiPct: 40, umurMinJam: 24, minHandle: 3, minHariAtensi: 2 };

const CA = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";

interface Bentuk {
  puncak?: number;       // harga tertinggi dalam 6 jam terakhir
  kini?: number;         // harga pada snapshot terakhir
  dasar?: number;        // harga terendah 30 menit terakhir
  umurJam?: number;      // umur pool saat snapshot terakhir
  supply?: number;       // untuk mcap = harga × supply
  holder24?: number; holderKini?: number;
  liq24?: number; liqKini?: number;
  basiMenit?: number;    // snapshot terakhir berapa menit sebelum KINI
  cadence?: number;      // jarak antar snapshot (menit)
}

/** Token sintetis + jalur harga 26 jam: datar, lalu puncak 5 jam lalu, jatuh ke `dasar`, lalu memantul ke `kini`. */
function buatToken(db: Database.Database, b: Bentuk = {}, chain = "solana", ca = CA): number {
  const puncak = b.puncak ?? 2.0, kiniH = b.kini ?? 0.8, dasar = b.dasar ?? 0.7;
  const basi = (b.basiMenit ?? 2) * 60e3, cad = (b.cadence ?? 2) * 60e3;
  const tAkhir = KINI - basi;
  const id = (db.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at) VALUES (?, ?, 'TES', ?) RETURNING id")
    .get(chain, ca, tAkhir - (b.umurJam ?? 120) * JAM) as { id: number }).id;
  const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, holder_count) VALUES (?, ?, ?, ?, ?, ?)");
  const supply = b.supply ?? 2_000_000;
  const h24 = b.holder24 ?? 1000, hK = b.holderKini ?? 1100, l24 = b.liq24 ?? 50_000, lK = b.liqKini ?? 45_000;
  for (let t = tAkhir - 26 * JAM; t <= tAkhir; t += cad) {
    const sisaJam = (tAkhir - t) / JAM, sisaMnt = (tAkhir - t) / 60e3;
    let p: number;
    if (sisaJam > 5.5) p = puncak * 0.5;                       // dataran sebelum jendela 6 jam
    else if (sisaJam > 5) p = puncak;                          // puncak 6 jam (dalam jendela hi6)
    else if (sisaMnt > 30) p = puncak - (puncak - dasar) * ((5 * 60 - sisaMnt) / (5 * 60 - 30)); // jatuh
    else p = dasar + (kiniH - dasar) * ((30 - sisaMnt) / 30);  // memantul 30 menit terakhir
    // holder & likuiditas: nilai 24 j lalu untuk snapshot lebih tua dari 24 jam, nilai kini untuk sisanya
    const tua = tAkhir - t >= 24 * JAM;
    ins.run(id, Math.round(t), p, p * supply, tua ? l24 : lK, tua ? h24 : hK);
  }
  return id;
}

const alert = (db: Database.Database, handle: string, pada: number, chain = "solana", ca = CA) =>
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, ?, 'beli', ?, ?)").run(pada, handle, chain, ca);

// ---------------------------------------------------------------------------
console.log("[1] semesta: atensi bertahan (≥ 3 handle berbeda tersebar ≥ 2 hari)");
{
  const db = dbMemori();
  buatToken(db);
  alert(db, "rugdalio", KINI - 5 * HARI); alert(db, "binkieee", KINI - 4 * HARI); alert(db, "frankdegods", KINI - 2 * HARI);
  harap(kandidatAtensi(db, "solana", KINI, OPSI).length === 1, "3 handle tersebar 3 hari → masuk semesta");
  harap(kandidatAtensi(db, "robinhood", KINI, OPSI).length === 0, "chain lain tidak ikut");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "rugdalio", KINI - 5 * HARI); alert(db, "rugdalio", KINI - 3 * HARI); alert(db, "binkieee", KINI - 2 * HARI);
  harap(kandidatAtensi(db, "solana", KINI, OPSI).length === 0, "hanya 2 handle berbeda → ditolak (alert berulang tidak dihitung dua kali)");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "a", KINI - 30 * JAM); alert(db, "b", KINI - 29 * JAM); alert(db, "c", KINI - 28 * JAM);
  harap(kandidatAtensi(db, "solana", KINI, OPSI).length === 0, "3 handle tapi tersebar hanya 2 jam → ditolak (bukan atensi bertahan)");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "a", KINI - 20 * HARI); alert(db, "b", KINI - 19 * HARI); alert(db, "c", KINI - 18 * HARI);
  harap(kandidatAtensi(db, "solana", KINI, OPSI).length === 0, "alert lebih tua dari jendela 14 hari → tidak dihitung");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "a", KINI - 5 * HARI); alert(db, "b", KINI - 4 * HARI);
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, 'c', 'jual', 'solana', ?)").run(KINI - 2 * HARI, CA);
  harap(kandidatAtensi(db, "solana", KINI, OPSI).length === 0, "alert JUAL tidak dihitung sebagai atensi beli");
}

// ---------------------------------------------------------------------------
console.log("\n[2] syarat masuk kapitulasi");
function siap(b: Bentuk = {}, chain = "solana"): { db: Database.Database; tok: Parameters<typeof periksaMk>[1] } {
  const db = dbMemori();
  buatToken(db, b, chain);
  alert(db, "a", KINI - 5 * HARI, chain); alert(db, "b", KINI - 4 * HARI, chain); alert(db, "c", KINI - 2 * HARI, chain);
  return { db, tok: kandidatAtensi(db, chain, KINI, OPSI)[0]! };
}
{
  const { db, tok } = siap();
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(r.ok, `jalur baku lolos (${r.alasan ?? "ok"})`);
  const f = r.fakta!;
  harap(Math.abs(f.koreksiPct - 60) < 1, `koreksi terhitung ${f.koreksiPct.toFixed(1)} % dari tinggi 6 j (harap ±60 %)`);
  harap(f.naikDariLo30Pct > 3, `sudah +${f.naikDariLo30Pct.toFixed(1)} % dari terendah 30 mnt`);
  harap(f.nHandle === 3 && f.nAlert === 3 && Math.abs(f.sebarHari - 3) < 0.1, `fakta atensi: ${f.nAlert} alert / ${f.nHandle} handle / ${f.sebarHari.toFixed(1)} hari`);
  harap(f.mcUsd >= 1_000_000 && f.liqRasio > 0.7 && f.holder > f.holder24, "fakta MC/likuiditas/holder terisi");
}
{
  const { db, tok } = siap({ kini: 1.6, dasar: 1.5 });   // hanya −20 % dari puncak 2,0
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /koreksi hanya/.test(r.alasan ?? ""), `koreksi 20 % ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ kini: 0.701, dasar: 0.7 }); // jatuh dalam, tapi belum memantul
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /memantul/.test(r.alasan ?? ""), `pisau jatuh (tanpa pantulan) ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ supply: 1_000_000 });        // MC = 0,8 × 1 jt = $800k
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /MC/.test(r.alasan ?? ""), `MC < $1 jt ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ umurJam: 12 });
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /umur/.test(r.alasan ?? ""), `umur 12 jam ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ holder24: 1200, holderKini: 900 });
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /holder turun/.test(r.alasan ?? ""), `holder turun ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ liq24: 100_000, liqKini: 50_000 }); // 0,50× < 0,7×
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /likuiditas/.test(r.alasan ?? ""), `likuiditas 0,50× ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({ liq24: 50_000, liqKini: 40_000 }); // 0,80× ≥ 0,7×
  harap(periksaMk(db, tok, KINI, OPSI).ok, "likuiditas 0,80× diterima (ambang 0,7×)");
}
{
  const { db, tok } = siap({ basiMenit: 90 });
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /basi/.test(r.alasan ?? ""), `snapshot 90 mnt lalu ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap({}, "robinhood");
  harap(periksaMk(db, tok, KINI, OPSI).ok, "aturan yang sama berlaku di Robinhood");
}
{
  const { db, tok } = siap();
  db.prepare("DELETE FROM token_snapshots WHERE ts < ?").run(KINI - 20 * JAM); // tidak ada pembanding 24 jam
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /24 jam/.test(r.alasan ?? ""), `tanpa pembanding 24 jam ditolak (${r.alasan})`);
}
{
  const { db, tok } = siap();
  db.prepare("DELETE FROM token_snapshots WHERE ts > ?").run(KINI - 6 * JAM); // tidak ada data terbaru sama sekali
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok, `jalur harga terpotong ditolak (${r.alasan})`);
}
{
  // koreksi dihitung dari tinggi 6 JAM, bukan tinggi sepanjang masa: puncak lama (24 j lalu) tidak boleh menolong
  const { db, tok } = siap({ puncak: 2.0, kini: 1.9, dasar: 1.8 });
  const r = periksaMk(db, tok, KINI, OPSI);
  harap(!r.ok && /koreksi hanya/.test(r.alasan ?? ""), `harga dekat puncak 6 j ditolak walau dataran lama lebih rendah (${r.alasan})`);
}

// ---------------------------------------------------------------------------
console.log("\n[3] dedup 3 hari per token");
{
  const db = dbMemori();
  harap(bolehKirimMk(db, 7, KINI), "token baru → boleh kirim");
  harap(!bolehKirimMk(db, 7, KINI + 60e3), "1 menit kemudian → ditahan");
  harap(!bolehKirimMk(db, 7, KINI + 2 * HARI), "2 hari kemudian → masih ditahan");
  harap(bolehKirimMk(db, 7, KINI + DEDUP_MK_MS + 60e3), "lewat 3 hari → boleh lagi");
  harap(bolehKirimMk(db, 8, KINI), "token lain tidak terpengaruh");
  harap(DEDUP_MK_MS === 3 * HARI, "DEDUP_MK_MS = 3 hari");
}

// ---------------------------------------------------------------------------
console.log("\n[4] isi kartu sinyal");
{
  const { db, tok } = siap();
  const f = periksaMk(db, tok, KINI, OPSI).fakta!;
  const kartu = kartuMk(f, "Posisi paper MK #1 $40 dibuka (uji berjalan, bukan perintah beli).", "Exit: SL −35 %, TP +50 % jual 100 %.");
  for (const potong of ["🏁 KANDIDAT KAPITULASI $TES (solana)", "dari tinggi 6 j", "MC $1.60 jt", "umur", "holder", "liq", "Alert KOL 3 dari 3 handle", "Bukti masih tipis (riset G n 35)"]) {
    harap(kartu.includes(potong), `kartu memuat "${potong}"`);
  }
  harap(kartu.includes("`" + CA + "`"), "CA penuh dalam backtick");
  console.log("\n--- contoh kartu ---\n" + kartu + "\n--- selesai ---");
}

// ---------------------------------------------------------------------------
console.log("\n[5] config MK");
{
  const c = getConfig();
  harap(c.mk.mcMinUsd === 1_000_000 && c.mk.koreksiPct === 40 && c.mk.umurMinJam === 24, "ambang riset G terpasang (MC $1 jt, koreksi 40 %, umur 24 j)");
  harap(c.mk.minHandle === 3 && c.mk.minHariAtensi === 2 && c.mk.maksPosisiChain === 2, "atensi 3 handle / 2 hari, maks 2 posisi per chain");
  harap(c.mk.exit.tp1 === 50 && c.mk.exit.porsi === 1 && c.mk.exit.trail === 30 && c.mk.exit.ts === 4320, "exit riset G (TP +50 jual 100 %, trailing 30, time stop 3 hari)");
  harap(Math.min(c.mk.exit.sl, c.pt.slMaksPct) === 35, `SL dipakai = ${Math.min(c.mk.exit.sl, c.pt.slMaksPct)} % (riset −${c.mk.exit.sl} %, dibatasi pt.slMaksPct)`);
  harap(c.pt.varianGerbang.includes("MK"), "MK ikut gerbang paper→live otomatis");
  harap(c.gmgnTrade.gerbangV2.varianBebas.includes("MK"), "MK bebas gerbang v2 (sebaran uji = sebaran live)");
  const liveMk = c.gmgnTrade.varian.includes("MK") || Object.values(c.gmgnTrade.varianChain).some((v) => v.includes("MK"));
  harap(!liveMk, "MK BELUM live di chain mana pun (paper dulu)");
}

console.log(gagal === 0 ? "\n✅ semua uji MK lulus" : `\n❌ ${gagal} uji MK gagal`);
process.exit(gagal === 0 ? 0 : 1);
