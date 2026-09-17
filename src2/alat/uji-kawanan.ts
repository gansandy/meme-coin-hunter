// Uji varian KW — KAWANAN7 (17 Sep 2026, jalur utama Astra §A, pra-registrasi docs/riset/RANCANGAN-KAWANAN7.md).
//   npx tsx src2/alat/uji-kawanan.ts
// TANPA Telegram, TANPA jaringan, TANPA menyentuh DB produksi. Yang diuji, semuanya pada data SINTETIS:
//   1. ATRIBUSI & DEDUP: satu rute multi-hop / multicall (beberapa log Swap dalam satu tx) = SATU logical trade;
//      swap tanpa wallet dan alamat infrastruktur tidak pernah masuk hitungan.
//   2. TIGA LENGAN dipisah benar: BUY ≠ ROT-node ≠ ROT-edge (ROT-edge menuntut sumber A yang SAMA).
//   3. JENDELA MUNDUR: wallet yang membeli SESUDAH momen keputusan tidak boleh ikut terhitung (anti look-ahead).
//   4. Momentum sebelum sinyal bebas desimal, dan `null` bila datanya tidak ada (bukan 0).
//   5. Sanity config: KW* TIDAK ada di pt.varianGerbang, exit X1 sesuai yang dibekukan, lengan ke-4 BUY+SUP ada.
import Database from "better-sqlite3";
import {
  bacaPerdagangan, hitungLengan, momentumPct, nilaiLengan, infra, kodeVarian, KODE_KW, barDanTape, petaHandleFomo,
  type Perdagangan,
} from "../belajar/kawanan.js";
import { deteksiSupport, zonaAktif } from "../keputusan/support.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const KINI = Date.parse("2026-09-17T12:00:00Z");
const MNT = 60_000;
const TOK_A = "0xaaaa000000000000000000000000000000000001";
const TOK_B = "0xbbbb000000000000000000000000000000000002";
const TOK_C = "0xcccc000000000000000000000000000000000003";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const w = (i: number): string => `0x${String(i).padStart(4, "0")}${"f".repeat(36)}`;

const dbMemori = (): Database.Database => {
  const db = new Database(":memory:");
  db.prepare(`CREATE TABLE rh_swap (blok INTEGER, log_index INTEGER, tx TEXT, pada INTEGER, diterima INTEGER,
    pool_id TEXT, token TEXT, quote TEXT, arah INTEGER, wallet TEXT, pengirim TEXT, jumlah_token TEXT,
    jumlah_quote TEXT, usd REAL, sqrt TEXT, liq TEXT, fee_ppm INTEGER, PRIMARY KEY (blok, log_index))`).run();
  return db;
};

let blok = 1000;
function tulis(db: Database.Database, o: { tx: string; pada: number; token: string | null; arah: number | null; wallet: string | null; usd?: number | null; jt?: number; jq?: number; logIndex?: number }): void {
  db.prepare(`INSERT INTO rh_swap (blok, log_index, tx, pada, diterima, pool_id, token, quote, arah, wallet,
    pengirim, jumlah_token, jumlah_quote, usd, sqrt, liq, fee_ppm) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(blok++, o.logIndex ?? 0, o.tx, o.pada, o.pada + 400, "0xpool", o.token, "0xusdg", o.arah, o.wallet,
      "0xrouter", String(o.jt ?? 1_000_000), String(o.jq ?? 1_000_000), o.usd ?? 100, "0", "0", 3000);
}

// ═══════════ 1. Atribusi & dedup: satu rute = satu logical trade ═══════════
console.log("1. Atribusi & dedup raw log → logical trade");
{
  const db = dbMemori();
  // satu tx multi-hop: 3 log Swap, wallet & token & arah sama → HARUS jadi 1 logical trade
  for (let i = 0; i < 3; i++) tulis(db, { tx: "0xmultihop", pada: KINI - 2 * MNT, token: TOK_B, arah: 1, wallet: w(1), logIndex: i });
  // tx multicall: satu wallet membeli DUA token berbeda dalam satu tx → 2 logical trade (memang 2 keputusan aset)
  tulis(db, { tx: "0xmulticall", pada: KINI - 2 * MNT, token: TOK_B, arah: 1, wallet: w(2), logIndex: 0 });
  tulis(db, { tx: "0xmulticall", pada: KINI - 2 * MNT, token: TOK_C, arah: 1, wallet: w(2), logIndex: 1 });
  // unknown: wallet tidak terpetakan → disimpan di tabel, TIDAK masuk logical trade
  tulis(db, { tx: "0xunknown", pada: KINI - 2 * MNT, token: TOK_B, arah: 1, wallet: null });
  // infrastruktur: PoolManager sebagai "wallet" → dibuang
  tulis(db, { tx: "0xinfra", pada: KINI - 2 * MNT, token: TOK_B, arah: 1, wallet: PM });

  const t = bacaPerdagangan(KINI - 10 * MNT, KINI, db);
  harap(t.filter((x) => x.tx === "0xmultihop").length === 1, "3 log Swap satu rute multi-hop → 1 logical trade");
  harap(t.filter((x) => x.tx === "0xmulticall").length === 2, "multicall 2 token berbeda → 2 logical trade");
  harap(!t.some((x) => x.wallet === PM), "PoolManager tidak pernah dihitung sebagai wallet");
  harap((db.prepare("SELECT count(*) n FROM rh_swap WHERE wallet IS NULL").get() as { n: number }).n === 1,
    "swap unknown TETAP tersimpan di rh_swap (disimpan terpisah, bukan dibuang)");
  harap(infra(PM) && infra("0x0000000000000000000000000000000000000000") && !infra(w(1)), "daftar infrastruktur benar");
  harap(t.every((x) => x.hargaMentah !== null && x.hargaMentah > 0), "harga mentah = quote/token terisi");
}

// ═══════════ 2. Tiga lengan dipisah ═══════════
console.log("2. Tiga lengan: BUY / ROT-node / ROT-edge");
{
  const beli: Perdagangan[] = [];
  const jual: Perdagangan[] = [];
  const mk = (tx: string, wallet: string, token: string, arah: number, pada: number): Perdagangan =>
    ({ tx, wallet, token, arah, pada, usd: 100, hargaMentah: 1, quote: "0xusdg", pengirim: null, blok: null, diterima: null, handle: null, cocok: null });
  // 5 wallet membeli B. Wallet 1–3 baru saja menjual A (rotasi dari SUMBER YANG SAMA).
  // Wallet 4 baru saja menjual C (rotasi, tetapi sumber berbeda). Wallet 5 tidak menjual apa pun.
  for (let i = 1; i <= 5; i++) beli.push(mk(`0xb${i}`, w(i), TOK_B, 1, KINI - 3 * MNT));
  for (let i = 1; i <= 3; i++) jual.push(mk(`0xs${i}`, w(i), TOK_A, 0, KINI - 5 * MNT));
  jual.push(mk("0xs4", w(4), TOK_C, 0, KINI - 5 * MNT));
  // jual LAMA (30 mnt lalu) tidak boleh dihitung sebagai rotasi
  jual.push(mk("0xs5", w(5), TOK_A, 0, KINI - 30 * MNT));

  const per = hitungLengan(beli, jual, 10 * MNT);
  const h = per.get(TOK_B)!;
  harap(nilaiLengan(h, "BUY") === 5, "BUY = 5 pembeli unik");
  harap(nilaiLengan(h, "ROT-node") === 4, "ROT-node = 4 (yang menjual token lain ≤ 10 mnt sebelumnya)");
  harap(nilaiLengan(h, "ROT-edge") === 3, "ROT-edge = 3 (hanya yang datang dari sumber A yang SAMA)");
  harap(h.rotEdge.sumber === TOK_A, "sumber A pada ROT-edge dicatat");
  harap(nilaiLengan(h, "ROT-edge") <= nilaiLengan(h, "ROT-node"), "ROT-edge tidak pernah melebihi ROT-node");
  // pembeli yang sama dua kali TIDAK menggandakan kawanan
  beli.push(mk("0xb1b", w(1), TOK_B, 1, KINI - 1 * MNT));
  harap(nilaiLengan(hitungLengan(beli, jual, 10 * MNT).get(TOK_B)!, "BUY") === 5, "pembeli berulang tidak menggandakan BUY");
  // satu penjualan A lalu beli B DAN C tidak menggandakan seluruh nilai ke semua tujuan
  const per2 = hitungLengan([...beli, mk("0xbc", w(1), TOK_C, 1, KINI - 2 * MNT)], jual, 10 * MNT);
  harap(nilaiLengan(per2.get(TOK_C)!, "ROT-edge") === 1, "satu jual A → beli B dan C: edge dihitung per tujuan, bukan digandakan");
}

// ═══════════ 3. Jendela MUNDUR: anti look-ahead ═══════════
console.log("3. Jendela dihitung mundur dari momen keputusan");
{
  const db = dbMemori();
  for (let i = 1; i <= 4; i++) tulis(db, { tx: `0xp${i}`, pada: KINI - 4 * MNT, token: TOK_B, arah: 1, wallet: w(i) });
  // anggota ke-5 baru datang SESUDAH momen keputusan
  tulis(db, { tx: "0xp5", pada: KINI + 2 * MNT, token: TOK_B, arah: 1, wallet: w(5) });
  const sekarang = bacaPerdagangan(KINI - 8 * MNT, KINI, db).filter((t) => t.arah === 1);
  const h = hitungLengan(sekarang, [], 10 * MNT).get(TOK_B)!;
  harap(nilaiLengan(h, "BUY") === 4, "pembeli SESUDAH keputusan tidak ikut terhitung (N=5 tidak tercapai)");
  const nanti = bacaPerdagangan(KINI - 8 * MNT, KINI + 5 * MNT, db).filter((t) => t.arah === 1);
  harap(nilaiLengan(hitungLengan(nanti, [], 10 * MNT).get(TOK_B)!, "BUY") === 5,
    "dengan jendela yang bocor ke masa depan angkanya jadi 5 — inilah yang dicegah");
  // ekor jendela: beli 9 menit lalu di luar jendela 8 menit
  tulis(db, { tx: "0xlama", pada: KINI - 9 * MNT, token: TOK_B, arah: 1, wallet: w(9) });
  harap(bacaPerdagangan(KINI - 8 * MNT, KINI, db).every((t) => t.pada > KINI - 8 * MNT), "jendela 8 mnt memotong ekor lama");
}

// ═══════════ 4. Momentum sebelum sinyal ═══════════
console.log("4. Momentum sebelum sinyal");
{
  const mk = (pada: number, harga: number): Perdagangan =>
    ({ tx: `0x${pada}`, wallet: w(1), token: TOK_B, arah: 1, pada, usd: 10, hargaMentah: harga, quote: "0xusdg", pengirim: null, blok: null, diterima: null, handle: null, cocok: null });
  const naik = [mk(KINI - 16 * MNT, 100), mk(KINI - 15.5 * MNT, 100), mk(KINI - 1 * MNT, 150), mk(KINI - 0.5 * MNT, 150)];
  const m = momentumPct(naik, KINI, 15);
  harap(m !== null && Math.abs(m - 50) < 1e-6, `momentum +50 % terbaca (dapat ${m})`);
  harap(momentumPct([mk(KINI - 1 * MNT, 150)], KINI, 15) === null, "tanpa sisi awal jendela → null (TIDAK DIKETAHUI, bukan 0)");
  // bebas desimal: skala harga mentah 1e9 memberi hasil sama
  const skala = naik.map((t) => ({ ...t, hargaMentah: t.hargaMentah! * 1e9 }));
  harap(Math.abs((momentumPct(skala, KINI, 15) ?? 0) - 50) < 1e-6, "rasio harga mentah bebas desimal token");
}

// ═══════════ 5. Lengan BUY+SUP: bar/tape & zona support ═══════════
console.log("5. Lengan BUY+SUP (entry teknikal di zona support)");
{
  const db = dbMemori();
  // Jalur harga: naik ke 130, turun menguji 100 dua kali (support), lalu berada di 102 saat keputusan.
  const jalur: number[] = [];
  for (let i = 0; i < 30; i++) jalur.push(100 + i);          // 100 → 129
  for (let i = 0; i < 25; i++) jalur.push(129 - i * 1.2);    // turun ke ±100
  for (let i = 0; i < 15; i++) jalur.push(100 + i * 0.8);    // pantul 1
  for (let i = 0; i < 14; i++) jalur.push(112 - i * 0.85);   // turun lagi ke ±100
  for (let i = 0; i < 6; i++) jalur.push(100 + i * 0.4);     // pantul 2 (sekarang ±102)
  jalur.forEach((h, i) => tulis(db, {
    tx: `0xt${i}`, pada: KINI - (jalur.length - i) * MNT, token: TOK_B, arah: i % 3 === 0 ? 0 : 1,
    wallet: w(i % 7), usd: 50, jt: 1_000_000, jq: Math.round(h * 1_000_000),
  }));
  const { bar, tape } = barDanTape(TOK_B, KINI - 4 * 3600e3, KINI, db);
  harap(bar.length >= 12, `bar 1 menit terbentuk dari rh_swap (${bar.length} bar)`);
  harap(tape.length > 0 && tape.some((t) => t.side === "sell") && tape.some((t) => t.side === "buy"), "tape beli & jual terbentuk");
  harap(bar.every((b, i) => i === 0 || b.ts > bar[i - 1]!.ts), "bar urut waktu");
  const hasil = deteksiSupport(bar, tape, KINI);
  const z = zonaAktif(hasil, 40, 2);
  harap(hasil.zona.length > 0, `deteksiSupport menemukan ${hasil.zona.length} zona`);
  harap(z === null || z.valid, "zona aktif selalu VALID (≥ 2 komponen independen) atau null");
  harap(hasil.zona.every((zz) => zz.komponen.length >= 1), "setiap zona membawa bukti komponennya");
  // bar hanya dari data ≤ pada
  harap(barDanTape(TOK_B, KINI - 4 * 3600e3, KINI - 10 * MNT, db).bar.every((b) => b.ts <= KINI - 10 * MNT + 60_000),
    "bar tidak pernah memuat data sesudah momen keputusan");
}

// ═══════════ 5b. Wallet terpantau (Elit Global) di tape ═══════════
console.log("5b. Pencocokan handle fomo_wallet pada tape rh_swap");
{
  const db = dbMemori();
  db.prepare("CREATE TABLE fomo_wallet (handle TEXT, chain TEXT, wallet TEXT)").run();
  const KONTRAK = w(11);              // dompet KONTRAK Fomo milik @bjornXBT
  const ROUTER_ELIT = w(12);          // alamat elit yang muncul di sisi pengirim (topics[2])
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?)").run("bjornXBT", "robinhood", KONTRAK.toUpperCase());
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?)").run("Friday7th", "robinhood", ROUTER_ELIT);
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?)").run("solanaOnly", "solana", "5xSoLaNa");
  const peta = petaHandleFomo(db);
  harap(peta.get(KONTRAK) === "bjornXBT", "alamat fomo_wallet dibaca huruf kecil (UPPERCASE di DB tetap cocok)");
  harap(!peta.has("5xsolana"), "alamat non-EVM tidak masuk peta chain Robinhood");

  tulis(db, { tx: "0xelit1", pada: KINI - MNT, token: TOK_B, arah: 1, wallet: KONTRAK, usd: 250 });
  tulis(db, { tx: "0xbiasa", pada: KINI - MNT, token: TOK_B, arah: 1, wallet: w(20), usd: 30 });
  const t = bacaPerdagangan(KINI - 10 * MNT, KINI, db, peta);
  const elit = t.find((x) => x.tx === "0xelit1")!;
  harap(elit.handle === "bjornXBT" && elit.cocok === "wallet", "beli lewat dompet kontrak → handle + cocok='wallet'");
  harap(t.find((x) => x.tx === "0xbiasa")!.handle === null, "wallet biasa tidak diberi handle");
  harap(elit.blok !== null && elit.usd === 250, "blok & ukuran USD ikut terbawa ke logical trade");
  harap(t.every((x) => x.pengirim === "0xrouter"), "pengirim (topics[2]) disimpan untuk pencocokan sisi router");
}

// ═══════════ 6. Sanity config & kode varian ═══════════
console.log("6. Config & kode varian");
{
  const c = getConfig();
  const k = c.kawanan;
  harap(!c.pt.varianGerbang.some((v) => v.startsWith("KW")), "KW* TIDAK ada di pt.varianGerbang (tidak bisa naik live otomatis)");
  harap(k.n === 5 && k.jendelaMenit === 8 && k.rotasiMenit === 10, "titik awal: N 5, jendela 8 mnt, rotasi 10 mnt");
  harap(k.x1.tpPct === 40 && k.x1.porsiTp1 === 0.5 && k.x1.trailingPct === 25 && k.x1.slPct === 25 && k.x1.timeStopMenit === 60,
    "X1 beku: TP +40 jual 50 % + trailing 25 %, SL −25, time stop 60 mnt");
  harap(k.x2.tpPct === 100 && k.x2.porsiTp1 === 1 && k.x2.timeStopMenit === 30, "X2 beku: TP +100 jual 100 %, hard stop 30 mnt");
  harap(k.ukuranUsd === 8 && k.saldoVirtualUsd === 40, "ukuran $8, rekening virtual $40 per kebijakan");
  harap(k.lengan.includes("BUY") && k.lengan.includes("ROT-node") && k.lengan.includes("ROT-edge") && k.lengan.includes("BUY+SUP"),
    "empat lengan aktif (termasuk BUY+SUP)");
  harap(k.sup.ttlMenit === 30 && k.sup.konfirmasiBacaan === 2, "BUY+SUP: TTL 30 mnt, konfirmasi 2 bacaan");
  harap(k.intervalDetik === 30, "job 30 detik");
  harap(kodeVarian("BUY", "X1") === "KWB" && kodeVarian("ROT-node", "X2") === "KWN2" && kodeVarian("BUY+SUP", "X1") === "KWS",
    "kode varian per lengan × exit");
  harap(new Set(KODE_KW).size === KODE_KW.length && KODE_KW.length === 7, "7 kode varian unik (3 lengan × 2 exit + BUY+SUP X1)");
}

console.log(gagal === 0 ? "\n✅ Semua uji KAWANAN7 lulus" : `\n❌ ${gagal} uji GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
