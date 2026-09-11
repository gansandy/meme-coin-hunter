// UJI LANTAI SESUDAH TP1 & SL SEBELUM TP1 (11 Sep 2026, temuan: ZZZ 85×, ROUTE 48×, RSTR 26×, DARK 25×, FLY 23×
// hanya menghasilkan 1,16 karena sisa moonbag terlempar lantai +5 %; FLYBRAIN kena SL −35 % lalu 47×).
// Replay jalur harga (mikro_token 1 mnt ∪ token_snapshots 15 mnt) posisi paper F4* dan uji kombinasi:
//   • SL sebelum TP1: −35 %, −50 %, −65 %, tanpa SL
//   • Lantai sesudah TP1: +5 %, impas, −20 %, −40 %, tanpa lantai (hanya trailing)
// Aturan tetap: TP1 +43 % jual 40 %; sisa 60 % moonbag trailing 50 % dari puncak (tanpa TP2 — hasil uji sebelumnya).
// Pakai: node src2/alat/uji-lantai-sl.cjs [--hari 14] [--trail 50]
const Database = require("better-sqlite3");
const path = require("path");
const AKAR = path.resolve(__dirname, "../..");
const db = new Database(path.join(AKAR, "data/hunter.db"), { readonly: true });
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const HARI = Number(arg("--hari", 14)), TRAIL = Number(arg("--trail", 50));
const now = Date.now(), sejak = now - HARI * 86400e3, TP1 = 1.43, SLIP = 0.93, TRAIL_MULAI = 2.0;

const qV = db.prepare("SELECT value FROM kv WHERE key = ?");
const qMikro = db.prepare("SELECT ts, harga h FROM mikro_token WHERE token_id = ? AND ts > ? AND harga > 0 ORDER BY ts");
const qSnap = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND price_usd > 0 ORDER BY ts");
const pos = db.prepare(`SELECT p.id, p.token_id, p.opened_at, p.avg_entry_price e, t.symbol, t.chain, t.status, t.price_usd
  FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.opened_at > ? AND p.avg_entry_price > 0`).all(sejak);

const SL_OPSI = [["SL -35% (sekarang)", 0.65], ["SL -50%", 0.50], ["SL -65%", 0.35], ["tanpa SL", 0]];
const LANTAI_OPSI = [["+5% (sekarang)", 1.05], ["impas", 1.00], ["-20%", 0.80], ["-40%", 0.60], ["tanpa lantai", 0]];

function simulasi(jalur, e, sl, lantai) {
  let sisa = 1, nilai = 0, tp1 = false, puncak = 0;
  for (const q of jalur) {
    const x = q.h / e;
    puncak = Math.max(puncak, x);
    if (!tp1) {
      if (sl > 0 && x <= sl) { nilai += sisa * sl * SLIP; return { nilai, ket: "SL" }; }
      if (x >= TP1) { nilai += 0.4 * TP1; sisa = 0.6; tp1 = true; }
      continue;
    }
    if (lantai > 0 && x <= lantai) { nilai += sisa * lantai * SLIP; return { nilai, ket: "lantai" }; }
    if (puncak >= TRAIL_MULAI && x <= puncak * (1 - TRAIL / 100)) { nilai += sisa * x * SLIP; return { nilai, ket: "trail" }; }
  }
  nilai += sisa * (jalur[jalur.length - 1].h / e) * SLIP;
  return { nilai, ket: tp1 ? "akhir" : "akhir-tanpaTP1" };
}

const kasus = [];
for (const p of pos) {
  const v = qV.get("varian_posisi_" + p.id)?.value || "";
  if (!/^F4/.test(v)) continue;
  let jalur = [...qMikro.all(p.token_id, p.opened_at), ...qSnap.all(p.token_id, p.opened_at)].sort((a, b) => a.ts - b.ts);
  if (p.status !== "RUGGED" && p.price_usd > 0) jalur.push({ ts: now, h: p.price_usd });
  if (jalur.length < 4) continue;
  kasus.push({ jalur, e: p.e, sym: p.symbol, chain: p.chain, maks: Math.max(...jalur.map((q) => q.h)) / p.e });
}
console.log(`posisi F4* ${HARI} hari dengan jalur: ${kasus.length} (maks ≥3×: ${kasus.filter((k) => k.maks >= 3).length}, maks ≥10×: ${kasus.filter((k) => k.maks >= 10).length})`);
console.log(`aturan tetap: TP1 +43% jual 40%, sisa 60% trailing ${TRAIL}% dari puncak (aktif setelah 2×), tanpa TP2\n`);
console.log("baris = SL sebelum TP1, kolom = lantai sesudah TP1. Angka = hasil per $1 (semua posisi)");
console.log("SL \\ lantai".padEnd(20) + LANTAI_OPSI.map(([n]) => n.padStart(14)).join(""));
const tabel = {};
for (const [nsl, sl] of SL_OPSI) {
  const baris = [];
  for (const [nl, lantai] of LANTAI_OPSI) {
    let tot = 0; for (const k of kasus) tot += simulasi(k.jalur, k.e, sl, lantai).nilai;
    const r = tot / kasus.length; tabel[nsl + "|" + nl] = r; baris.push(r.toFixed(3).padStart(14));
  }
  console.log(nsl.padEnd(20) + baris.join(""));
}
console.log("\nSama, tapi HANYA posisi yang puncaknya ≥10× (n=" + kasus.filter((k) => k.maks >= 10).length + "):");
console.log("SL \\ lantai".padEnd(20) + LANTAI_OPSI.map(([n]) => n.padStart(14)).join(""));
const besar = kasus.filter((k) => k.maks >= 10);
for (const [nsl, sl] of SL_OPSI) {
  const baris = [];
  for (const [nl, lantai] of LANTAI_OPSI) {
    let tot = 0; for (const k of besar) tot += simulasi(k.jalur, k.e, sl, lantai).nilai;
    baris.push((tot / Math.max(1, besar.length)).toFixed(2).padStart(14));
  }
  console.log(nsl.padEnd(20) + baris.join(""));
}
console.log("\nContoh token yang selama ini bocor (sekarang vs usulan terbaik):");
const terbaik = Object.entries(tabel).sort((a, b) => b[1] - a[1])[0];
console.log("kombinasi terbaik keseluruhan: " + terbaik[0] + " = " + terbaik[1].toFixed(3) + " per $1 (sekarang SL -35% + lantai +5% = " + tabel["SL -35% (sekarang)|+5% (sekarang)"].toFixed(3) + ")");
const [nslB, nlB] = terbaik[0].split("|");
const slB = SL_OPSI.find(([n]) => n === nslB)[1], lantaiB = LANTAI_OPSI.find(([n]) => n === nlB)[1];
console.log("token | puncak | sekarang | usulan | alasan keluar sekarang → usulan");
for (const k of besar.sort((a, b) => b.maks - a.maks).slice(0, 14)) {
  const a = simulasi(k.jalur, k.e, 0.65, 1.05), b = simulasi(k.jalur, k.e, slB, lantaiB);
  console.log(`${k.sym} ${k.chain} | ${k.maks.toFixed(1)}× | ${a.nilai.toFixed(2)} | ${b.nilai.toFixed(2)} | ${a.ket} → ${b.ket}`);
}
