// UJI walletFitur.ts (Riset Q, 17 Sep 2026) — data sintetis dimasukkan ke DB di dalam TRANSAKSI yang
// selalu di-ROLLBACK, jadi tidak ada baris yang benar-benar tertulis (aman dijalankan kapan saja).
//   npx tsx src2/alat/uji-wallet-fitur.ts
import { getDb } from "../db/database.js";
import { segarkanSkorWallet, walletFiturTick } from "../belajar/walletFitur.js";

const db = getDb();
let gagal = 0;
const cek = (nama: string, ok: boolean, detail: string) => { console.log(`${ok ? "✅" : "❌"} ${nama} — ${detail}`); if (!ok) gagal++; };

const T = Date.now() - 3 * 3600e3;          // jendela hasil 60 mnt sudah jauh tertutup
const CA = "0xUJIQ0000000000000000000000000000000001";

db.prepare("BEGIN").run();
try {
  db.prepare("INSERT INTO tokens (chain, address, symbol, name, first_seen_at, last_updated_at) VALUES ('robinhood', ?, 'UJIQ', 'Uji Q', ?, ?)").run(CA, T - 6 * 3600e3, T);
  const tokenId = (db.prepare("SELECT id FROM tokens WHERE address = ?").get(CA) as { id: number }).id;

  // Jalur harga 1 menit: tiga pantulan di 1,00 (support jelas), lalu pucuk 1,60, lalu jatuh −55 %.
  const harga: number[] = [];
  const kaki = (dasar: number, puncak: number, n: number) => {
    for (let i = 0; i < n; i++) harga.push(dasar + ((puncak - dasar) * i) / n);
    for (let i = 0; i < n; i++) harga.push(puncak - ((puncak - dasar) * i) / n);
  };
  for (let i = 0; i < 20; i++) harga.push(1.25 - i * 0.012);   // turun ke ±1,01
  kaki(1.0, 1.20, 15); kaki(1.01, 1.24, 15); kaki(1.0, 1.18, 15);
  const iSupport = harga.length;                                // beli DI support
  for (let i = 0; i < 10; i++) harga.push(1.0 + i * 0.004);
  for (let i = 0; i < 8; i++) harga.push(1.04 + i * 0.08);      // impuls tajam ke ±1,60 (≥ +30 % dalam 5 mnt)
  const iPucuk = harga.length - 1;                              // beli DI pucuk
  for (let i = 0; i < 70; i++) harga.push(1.60 - i * 0.0126);   // jatuh ke ±0,72 (−55 %)

  const t0 = T - harga.length * 60e3 + 60e3;
  const insSnap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count) VALUES (?, ?, ?, 300000, 40000, ?, 500)");
  harga.forEach((p, i) => insSnap.run(tokenId, t0 + i * 60e3, p, 100000 + i * 900));

  const insTape = db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, price, handle, wallet, token, chain, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'robinhood', ?)");
  const tSup = t0 + iSupport * 60e3, tTop = t0 + iPucuk * 60e3;
  insTape.run("ujiq-1", tSup, "buy", 300, harga[iSupport], "uji_smart", "0xWALLETSMART", CA, tSup);
  insTape.run("ujiq-2", tTop, "buy", 300, harga[iPucuk], "uji_dumb", "0xWALLETDUMB", CA, tTop);
  // beberapa pembeli lain di zona support supaya komponen klasterBeli/tekananBeli punya bahan
  for (let k = 0; k < 4; k++) insTape.run(`ujiq-x${k}`, tSup - k * 60e3, "buy", 250, harga[iSupport - k], `lain${k}`, `0xLAIN${k}`, CA, tSup);

  await walletFiturTick();

  const rows = db.prepare("SELECT * FROM wallet_trade_fitur WHERE token_id = ? ORDER BY ts").all(tokenId) as Array<Record<string, number | string | null>>;
  cek("fitur tersimpan untuk beli sintetis", rows.length >= 2, `${rows.length} baris (harap ≥ 2)`);
  const sup = rows.find((r) => r.wallet === "0xwalletsmart");
  const top = rows.find((r) => r.wallet === "0xwalletdumb");
  cek("beli di support terdeteksi berada di zona struktural", !!sup && Number(sup.zona_skor) > 0,
    sup ? `zona_skor ${sup.zona_skor}, komponen [${sup.zona_komponen}], n_zona_valid ${sup.n_zona_valid}, struktur ${sup.struktur}` : "baris tidak ada");
  cek("beli di pucuk tidak dianggap support", !!top && Number(top.zona_skor) === 0 && Number(top.dari_puncak_6h) >= 0.9,
    top ? `zona_skor ${top.zona_skor}, dari_puncak_6h ${Number(top.dari_puncak_6h).toFixed(3)}` : "baris tidak ada");
  cek("label turun & exit-liquidity terisi untuk beli pucuk", !!top && Number(top.label_turun30) === 1 && Number(top.label_exit_liq) === 1,
    top ? `min_60 ${Number(top.min_60).toFixed(3)}, turun30 ${top.label_turun30}, exitLiq ${top.label_exit_liq}` : "—");
  cek("beli setelah impuls tertandai", !!top && Number(top.setelah_impuls) === 1, top ? `setelah_impuls ${top.setelah_impuls}` : "—");

  // skor walk-forward: hari SESUDAH trade harus melihat trade itu; hari trade itu sendiri tidak.
  const hariTrade = new Date(tTop).toISOString().slice(0, 10);
  const besok = new Date(Date.parse(`${hariTrade}T00:00:00Z`) + 86400e3).toISOString().slice(0, 10);
  segarkanSkorWallet(db, besok, { minTradeSkor: 1, ambangSmart: 50, ambangDumb: 45 });
  const sDumb = db.prepare("SELECT * FROM wallet_skor WHERE hari = ? AND wallet = '0xwalletdumb'").get(besok) as { n: number; skor_dumb: number; skor_smart: number; r_pucuk: number; r_exit_liq: number } | undefined;
  cek("skor wallet ditulis walk-forward (hari sesudah trade)", !!sDumb && sDumb.n >= 1,
    sDumb ? `n ${sDumb.n} rPucuk ${sDumb.r_pucuk.toFixed(2)} rExitLiq ${sDumb.r_exit_liq.toFixed(2)} dumb ${sDumb.skor_dumb.toFixed(0)} smart ${sDumb.skor_smart.toFixed(0)}` : "tidak ada baris");
  cek("wallet pucuk mendapat skor Dumb lebih tinggi daripada Smart", !!sDumb && sDumb.skor_dumb > sDumb.skor_smart,
    sDumb ? `dumb ${sDumb.skor_dumb.toFixed(0)} vs smart ${sDumb.skor_smart.toFixed(0)}` : "—");
  segarkanSkorWallet(db, hariTrade, { minTradeSkor: 1, ambangSmart: 50, ambangDumb: 45 });
  const sHariIni = db.prepare("SELECT COUNT(*) n FROM wallet_skor WHERE hari = ? AND wallet IN ('0xwalletdumb','0xwalletsmart')").get(hariTrade) as { n: number };
  cek("skor hari-H TIDAK memuat trade hari itu (tanpa look-ahead)", sHariIni.n === 0, `baris skor hari trade: ${sHariIni.n}`);
} finally {
  db.prepare("ROLLBACK").run();
}

const sisa = db.prepare("SELECT COUNT(*) n FROM wallet_trade_fitur").get() as { n: number };
cek("rollback bersih (tidak ada baris uji tertinggal)", sisa.n === 0, `wallet_trade_fitur berisi ${sisa.n} baris`);

console.log(gagal === 0 ? "\nSEMUA UJI LULUS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
