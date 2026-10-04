// UJI GRAFIK & PANTAUAN DASHBOARD (4 Okt 2026) — npx tsx src2/alat/uji-grafik-pantauan.ts
//
// TANPA jaringan, TANPA DB produksi: SQLite in-memory + migrasi asli (termasuk 169_pantauan). Yang dijaga:
//   • validasi chain (daftar tetap, "auto" ditolak) & format CA per chain (Solana base58 peka huruf, EVM 0x40 → huruf kecil); rentang.
//   • SETIAP kueri grafik/pantauan memakai indeks (EXPLAIN QUERY PLAN: SEARCH … USING INDEX/PRIMARY KEY, tanpa SCAN tabel besar).
//   • grafik: titik urut naik di jendela, null ≠ 0, MC = harga × suplai ditandai, ringkas ≤ 240 titik, sumber kelompok berikut hanya bila < 3,
//     aksi hanya wallet dikenal (roster/top tier) + dompet_beli_alpha, gabung lintas sumber (transaksi diutamakan), waktu alert/pesan dilabeli,
//     chain lain & Solana beda huruf tidak tercampur, cadangan Gecko ≤ 1 permintaan + cache (tanpa jaringan: pengambil tiruan).
//   • pantauan: tambah/ulang/penuh/hapus, data awal & kini tersimpan, perubahan null tanpa data baru, kartu keluar, rute HTTP (inject).
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { BATAS_GRAFIK, SQL_GRAFIK, _resetCacheGrafik, grafikToken, petaKenal, rentangSah, ringkasTitik, susunGrafikDb, validasiToken, type PetaKenal, type Titik } from "../dashboard/grafik.js";
import { BATAS_PANTAUAN, SQL_PANTAUAN, _resetCachePantauan, bersihkanCatatan, daftarPantauan, daftarPantauanCache, hapusPantauan, tambahPantauan } from "../dashboard/pantauan.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 600)}` : ""}`); }
};

loadConfig();
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
_resetCacheGrafik();

const M = 60_000, J = 3_600_000;
const NOW = Date.UTC(2026, 9, 4, 6, 0, 0);
const CA_BSC = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";      // ejaan checksum masukan
const CA_BSC_K = CA_BSC.toLowerCase();
const CA_SOL = "So1aNaUjiGrAfiK1111111111111111111111111pump";      // 44 huruf base58
const CA_RH = "0xaaaa1111111111111111111111111111111111aa";
const W_BAGUS = "0x9999999999999999999999999999999999999999";       // wallet roster (pilihan boss)
const W_ASING = "0x8888888888888888888888888888888888888888";       // tidak dikenal
const W_ALPHA = "0x7777777777777777777777777777777777777777";       // hanya di dompet_beli_alpha

console.log("\n1. VALIDASI MASUKAN");
{
  const v = validasiToken("bsc", CA_BSC);
  ok("EVM checksum diterima → ca huruf kecil, caMentah apa adanya", v.ok && v.ca === CA_BSC_K && v.caMentah === CA_BSC, v);
  const s = validasiToken("solana", CA_SOL);
  ok("Solana base58 diterima APA ADANYA (peka huruf)", s.ok && s.ca === CA_SOL, s);
  ok("chain 'auto' ditolak (grafik/pantauan butuh chain pasti)", !validasiToken("auto", CA_BSC).ok);
  ok("chain tak dikenal / kosong / bukan teks ditolak", !validasiToken("eth", CA_BSC).ok && !validasiToken("", CA_BSC).ok && !validasiToken(undefined, CA_BSC).ok && !validasiToken(["bsc"], CA_BSC).ok);
  ok("CA EVM salah format ditolak (kurang heksa, alamat Solana di bsc, injeksi)", !validasiToken("bsc", "0x123").ok && !validasiToken("bsc", CA_SOL).ok && !validasiToken("bsc", CA_BSC + "'--").ok);
  ok("CA Solana salah format ditolak (0x di solana, huruf 0/O/I/l, terlalu pendek)", !validasiToken("solana", CA_BSC).ok && !validasiToken("solana", "0OIl" + "1".repeat(36)).ok && !validasiToken("solana", "abc").ok);
  ok("CA kosong / bukan teks ditolak", !validasiToken("bsc", "").ok && !validasiToken("bsc", 123).ok && !validasiToken("bsc", null).ok);
  ok("rentang: 1h/6h/24h/7d sah; '2h', '__proto__', angka ditolak", ["1h", "6h", "24h", "7d"].every(rentangSah) && !rentangSah("2h") && !rentangSah("__proto__") && !rentangSah(6) && !rentangSah("toString"));
  ok("catatan: ≤ 200 huruf, karakter kendali dibuang, bukan teks ditolak", (() => { const a = bersihkanCatatan(" a\u0000b\n "); const b = bersihkanCatatan("x".repeat(201)); return a.ok && a.catatan === "a b" && !b.ok && !bersihkanCatatan(5).ok && (bersihkanCatatan("") as { catatan: string | null }).catatan === null; })());
}

console.log("\n2. SETIAP KUERI MEMAKAI INDEKS (EXPLAIN QUERY PLAN)");
{
  // tabel kecil yang boleh dipindai: pantauan (≤ 100 baris, dijaga kode)
  const bolehScan = new Set<string>([SQL_PANTAUAN.daftar, SQL_PANTAUAN.hitung]);
  // indeks yang HARUS dipilih (SEARCH saja tidak cukup: wb_tape Solana sempat memakai idx_wb_tape_chain_ts = seluruh tape chain di jendela)
  const indeksHarus: Record<string, RegExp> = {
    token: /sqlite_autoindex_tokens_1/, snapshot: /idx_snapshots_token_ts/, mikro: /idx_mikro_token_ts/, backfill: /idx_harga_backfill_ca|uq_harga_backfill/, kv: /sqlite_autoindex_kv_1/,
    fwtEvm: /idx_fwt_chain_lower_token/, fwtSol: /idx_fomo_wallet_tx_tok/, dtTape: /idx_dt_tape_token_ts/, rhTape: /idx_rht_lower_token_ts/, bscTape: /idx_bsc_tape_token_ts/,
    wbEvm: /idx_wb_tape_lower_token_address/, wbSol: /idx_wb_tape_token \(/, kfe: /idx_kfe_token/, dba: /sqlite_autoindex_dompet_beli_alpha_1/, alertEvm: /idx_kol_alert_lower_ca/,
    alertSol: /idx_kol_alert_ca \(/, bukuCall: /idx_buku_call_ca \(/, satu: /sqlite_autoindex_pantauan_1/, snapshotTerakhir: /idx_snapshots_token_ts/, kartuCa: /idx_kartu_log_ca_pada/, kartuTertua: /idx_kartu_log_pada/,
  };
  const semuaSql: Array<[string, string]> = [...Object.entries(SQL_GRAFIK), ...Object.entries(SQL_PANTAUAN).filter(([, s]) => !/^\s*(INSERT|DELETE)/i.test(s))];
  for (const [nama, sql] of semuaSql) {
    const nParam = (sql.match(/\?/g) ?? []).length;
    const rencana = (d.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...Array(nParam).fill(0)) as Array<{ detail: string }>).map((r) => r.detail);
    const scan = rencana.filter((x) => /^SCAN /.test(x) && !/^SCAN CONSTANT ROW/.test(x));
    const cari = rencana.some((x) => /^SEARCH .* USING (COVERING )?INDEX|^SEARCH .* USING (INTEGER )?PRIMARY KEY/.test(x));
    const harus = indeksHarus[nama];
    ok(`${nama}: ${rencana.join(" | ")}`, bolehScan.has(sql) ? scan.every((x) => /^SCAN pantauan/.test(x)) : scan.length === 0 && cari && !!harus && rencana.some((x) => /^SEARCH/.test(x) && harus.test(x)), rencana);
  }
  const del = d.prepare(`EXPLAIN QUERY PLAN ${SQL_PANTAUAN.hapus}`).all(0, 0) as Array<{ detail: string }>;
  ok("hapus pantauan memakai indeks UNIQUE(chain, ca)", del.some((r) => /SEARCH pantauan USING INDEX sqlite_autoindex_pantauan/.test(r.detail)), del);
}

// ------------------------------------------------------------------------------------------------------------------
// Data uji
// ------------------------------------------------------------------------------------------------------------------
const insToken = d.prepare(`INSERT INTO tokens (chain, address, pair_address, symbol, first_seen_at, last_updated_at, price_usd, mcap_usd, liquidity_usd)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const idBsc = Number(insToken.run("bsc", CA_BSC_K, "0xpool000000000000000000000000000000000001", "UJIB", NOW - 48 * J, NOW - 5 * M, 0.001, 1_000_000, 50_000).lastInsertRowid);
const idSol = Number(insToken.run("solana", CA_SOL, "PoolSo1aNa1111111111111111111111111111111", "UJIS", NOW - 48 * J, NOW - 3 * J, 0.0002, 200_000, 20_000).lastInsertRowid);
insToken.run("robinhood", CA_RH, null, "UJIR", NOW - 48 * J, NOW - 3 * J, null, null, null);
const insSnap = d.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd) VALUES (?, ?, ?, ?, ?)");
// 6 jam terakhir: 5 snapshot; satu tanpa harga tapi ber-MC, satu kosong total (dibuang), satu di luar jendela
insSnap.run(idBsc, NOW - 5 * J, 0.0008, 800_000, 40_000);
insSnap.run(idBsc, NOW - 4 * J, null, 850_000, 41_000);
insSnap.run(idBsc, NOW - 3 * J, null, null, null);
insSnap.run(idBsc, NOW - 2 * J, 0.0012, null, 45_000);   // MC kosong → harga × suplai
insSnap.run(idBsc, NOW - 30 * M, 0.001, 1_000_000, 50_000);
insSnap.run(idBsc, NOW - 7 * J, 0.0005, 500_000, 30_000); // di luar 6h
const insMikro = d.prepare("INSERT INTO mikro_token (token_id, ts, harga, liq_usd) VALUES (?, ?, ?, ?)");
insMikro.run(idBsc, NOW - 90 * M, 0.0011, 48_000);
insMikro.run(idBsc, NOW - 60 * M, null, 48_000);          // harga kosong → dibuang

const kenalUji: PetaKenal = {
  wallet: new Map([[W_BAGUS, { nama: "boss_alpha", bagus: true }]]),
  handle: new Map([["fibs", { nama: "fibs", bagus: null }], ["boss_alpha", { nama: "boss_alpha", bagus: true }]]),
  pada: NOW, galat: null,
};

console.log("\n3. GRAFIK — titik harga/MC dari DB");
{
  const g = susunGrafikDb(d, { chain: "bsc", ca: CA_BSC, rentang: "6h" }, NOW, kenalUji).respons;
  const ts = g.titik.map((p) => p.t);
  ok("titik urut naik & semua di jendela 6 jam", ts.every((t, i) => i === 0 || t > ts[i - 1]!) && ts.every((t) => t >= NOW - 6 * J && t <= NOW), ts);
  ok("snapshot kosong total dibuang, di luar jendela tidak ikut, mikro tanpa harga dibuang → 5 titik", g.titik.length === 5, g.titik);
  const tanpaHarga = g.titik.find((p) => p.t === NOW - 4 * J);
  ok("snapshot tanpa harga tapi ber-MC: harga null (BUKAN 0), mc 850k", !!tanpaHarga && tanpaHarga.harga === null && tanpaHarga.mc === 850_000, tanpaHarga);
  const hitung = g.titik.find((p) => p.t === NOW - 2 * J);
  ok("snapshot tanpa MC: mc = harga × suplai (1e9) = 1,2 jt; cakupan.mcDihitung", !!hitung && Math.abs((hitung.mc ?? 0) - 1_200_000) < 1e-3 && g.cakupan.mcDihitung === true, hitung);
  const mk = g.titik.find((p) => p.sumber === "mikro_token");
  ok("mikro_token ikut (harga 0,0011 → MC 1,1 jt)", !!mk && Math.abs((mk.mc ?? 0) - 1_100_000) < 1e-3, mk);
  ok("tidak ada angka 0 sebagai pengganti tak diketahui", g.titik.every((p) => p.harga !== 0 && p.mc !== 0));
  ok("cakupan: jendela, dari/sampai = titik pertama/terakhir, sumber, tokenDiDb, suplai, simbol", g.cakupan.jendela.dari === NOW - 6 * J && g.cakupan.jendela.sampai === NOW && g.cakupan.dari === ts[0] && g.cakupan.sampai === ts[ts.length - 1]
    && g.cakupan.sumber.includes("token_snapshots") && g.cakupan.sumber.includes("mikro_token") && g.cakupan.tokenDiDb && Math.abs((g.cakupan.suplai ?? 0) - 1e9) < 1 && g.simbol === "UJIB" && g.ca === CA_BSC_K, g.cakupan);
  const g1 = susunGrafikDb(d, { chain: "bsc", ca: CA_BSC, rentang: "1h" }, NOW, kenalUji).respons;
  ok("rentang 1h: hanya titik 1 jam terakhir (snapshot −30 mnt)", g1.titik.length === 1 && g1.titik[0]!.t === NOW - 30 * M, g1.titik);
  // ringkas
  const banyak: Titik[] = Array.from({ length: 1000 }, (_, i) => ({ t: NOW - 24 * J + i * 86_000, harga: 1 + i, mc: null, sumber: "mikro_token" as const }));
  const r = ringkasTitik(banyak, NOW - 24 * J, NOW);
  ok(`ringkasTitik 1000 → ≤ ${BATAS_GRAFIK.maksTitik} titik, urut naik, titik terakhir tetap`, r.length <= BATAS_GRAFIK.maksTitik && r.length > 200 && r.every((p, i) => i === 0 || p.t > r[i - 1]!.t) && r[r.length - 1] === banyak[banyak.length - 1], r.length);
  const insBanyak = d.transaction(() => { for (let i = 0; i < 1500; i++) insMikro.run(idSol, NOW - 24 * J + i * 57_000, 0.0002 + i * 1e-8, 20_000); });
  insBanyak();
  const gs = susunGrafikDb(d, { chain: "solana", ca: CA_SOL, rentang: "24h" }, NOW, kenalUji).respons;
  ok("1500 baris mikro 24 jam → dikirim ≤ 240 titik, nTitikMentah 1500", gs.titik.length <= 240 && gs.cakupan.nTitikMentah === 1500, { n: gs.titik.length, mentah: gs.cakupan.nTitikMentah });
  // 7 hari mikro per menit melebihi batas baris → baris TERBARU dipakai + catatan jujur
  const CA_SOL7 = "TujuhHariMikro77777777777777777777777777pump";
  const id7 = Number(insToken.run("solana", CA_SOL7, null, "TUJUH", NOW - 9 * 24 * J, NOW, 0.001, 1_000_000, 10_000).lastInsertRowid);
  const n7 = BATAS_GRAFIK.maksBarisSumber + 500;
  d.transaction(() => { for (let i = 0; i < n7; i++) insMikro.run(id7, NOW - i * 50_000, 0.001, 10_000); })();
  const g7 = susunGrafikDb(d, { chain: "solana", ca: CA_SOL7, rentang: "7d" }, NOW, kenalUji).respons;
  ok(`mikro > ${BATAS_GRAFIK.maksBarisSumber} baris → terpotong ke baris terbaru + catatan 'terpotong'`, g7.cakupan.nTitikMentah === BATAS_GRAFIK.maksBarisSumber && g7.cakupan.catatan.some((c) => /mikro_token terpotong/.test(c)) && g7.cakupan.sampai === NOW, { mentah: g7.cakupan.nTitikMentah, catatan: g7.cakupan.catatan });
}

console.log("\n4. GRAFIK — aksi wallet dikenal");
{
  const insDt = d.prepare("INSERT INTO dt_tape (id, chain, tx, wallet_chain, handle, side, kind, token, usd, price, mcap, ts, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, 'swap', ?, ?, ?, ?, ?, 0)");
  insDt.run(1, "bsc", "t1", W_BAGUS, null, "buy", CA_BSC_K, 500, 0.0009, 900_000, NOW - 3 * J);
  insDt.run(2, "bsc", "t2", W_ASING, "orangasing", "buy", CA_BSC_K, 9_999, 0.0009, 900_000, NOW - 3 * J + M);   // tidak dikenal → dibuang
  insDt.run(3, "base", "t3", W_BAGUS, null, "buy", CA_BSC_K, 700, null, null, NOW - 2 * J);                    // chain lain → dibuang
  d.prepare("INSERT INTO bsc_tape (id_sumber, ts_ms, side, usd, wallet, token, chain, mcap, diterima_pada) VALUES ('b1', ?, 'sell', 320, ?, ?, 'bsc', 1100000, 0)").run(NOW - 70 * M, W_BAGUS, CA_BSC_K);
  d.prepare("INSERT INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES ('bsc', ?, ?, ?, 'cepat_deteksi', 'ALPHA', 0)").run(CA_BSC_K, W_ALPHA, NOW - 100 * M);
  d.prepare("INSERT INTO kol_fomo_events (id, trader_id, handle, type, chain, token_address, usd_value, mcap_usd, price_usd, occurred_at) VALUES ('e1', 'tr1', 'fibs', 'buy', 'bsc', ?, 250, 950000, 0.00095, ?)").run(CA_BSC, NOW - 150 * M);
  const insAlert = d.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, size_usd, mcap_usd) VALUES (?, ?, ?, ?, ?, ?, ?)");
  insAlert.run(NOW - 147 * M, "fibs", "beli", "bsc", CA_BSC, null, 960_000);   // alert 3 mnt sesudah transaksi kfe → digabung
  insAlert.run(NOW - 40 * M, "fibs", "jual", null, CA_BSC_K, 400, 1_050_000); // chain kosong (baris lama) dianggap cocok
  insAlert.run(NOW - 30 * M, "tidakdikenal", "beli", "bsc", CA_BSC, 100, 1_000_000);
  const insBuku = d.prepare("INSERT INTO buku_call (sumber, msg_id, caller, jenis_caller, aksi, chain, ca, pada) VALUES (?, ?, ?, 'kol_teks', ?, 'bsc', ?, ?)");
  insBuku.run("fomoleaderboardfeed", 1, "boss_alpha", "buy", CA_BSC_K, NOW - 60 * M); // > 10 mnt dari struk −10 mnt → aksi sendiri
  insBuku.run("copyfomo", 2, "fibs", "buy", CA_BSC_K, NOW - 147 * M); // copyfomo sudah dari kol_alert → dilewati
  d.prepare("INSERT INTO fomo_wallet_tx (chain, wallet, handle, token_address, tx_hash, ts, usd, verifikasi) VALUES ('bsc', ?, 'KANDIDAT:fibs', ?, '0xh1', ?, 610, 'beli')").run(W_BAGUS, CA_BSC, NOW - 10 * M);

  const g = susunGrafikDb(d, { chain: "bsc", ca: CA_BSC, caMentah: CA_BSC, rentang: "6h" }, NOW, kenalUji).respons;
  const a = g.aksi;
  ok("aksi urut naik menurut waktu", a.every((x, i) => i === 0 || x.t >= a[i - 1]!.t), a.map((x) => x.t));
  ok("wallet tak dikenal & chain lain tidak ikut", !a.some((x) => x.wallet === W_ASING || x.usd === 9_999 || x.usd === 700 || x.nama === "tidakdikenal"), a);
  const dt = a.find((x) => x.sumber === "dt_tape");
  ok("dt_tape: beli boss_alpha $500 MC 900k, waktu transaksi, bagus true", !!dt && dt.jenis === "beli" && dt.nama === "boss_alpha" && dt.usd === 500 && dt.mc === 900_000 && dt.waktu === "transaksi" && dt.bagus === true, dt);
  const bs = a.find((x) => x.sumber === "bsc_tape");
  ok("bsc_tape: JUAL boss_alpha $320", !!bs && bs.jenis === "jual" && bs.usd === 320, bs);
  const al = a.find((x) => x.sumber === "dompet_beli_alpha");
  ok("dompet_beli_alpha selalu ikut: nama 'ALPHA 0x77…7777', usd 0 → null (bukan 0)", !!al && al.nama.startsWith("ALPHA ") && al.usd === null && al.bagus === null, al);
  const fibsBeli = a.filter((x) => x.nama === "fibs" && x.jenis === "beli");
  ok("kfe (transaksi) + alert copyfomo 3 mnt kemudian → SATU aksi, waktu transaksi, usd dari kfe", fibsBeli.length === 1 && fibsBeli[0]!.sumber === "kol_fomo_events" && fibsBeli[0]!.waktu === "transaksi" && fibsBeli[0]!.usd === 250 && fibsBeli[0]!.t === NOW - 150 * M, fibsBeli);
  const jual = a.find((x) => x.nama === "fibs" && x.jenis === "jual");
  ok("alert jual (chain kosong) ikut dengan waktu = ALERT", !!jual && jual.sumber === "kol_alert" && jual.waktu === "alert" && jual.usd === 400, jual);
  const buku = a.find((x) => x.sumber === "buku_call");
  ok("buku_call feed: waktu = PESAN, usd null; buku copyfomo dilewati", !!buku && buku.waktu === "pesan" && buku.usd === null && buku.nama === "boss_alpha" && !a.some((x) => x.sumber === "buku_call" && x.nama === "fibs"), buku);
  const fw = a.find((x) => x.sumber === "fomo_wallet_tx");
  ok("fomo_wallet_tx: token ejaan checksum cocok lewat indeks lower(); dikenal lewat WALLET (handle KANDIDAT: diabaikan)", !!fw && fw.nama === "boss_alpha" && fw.usd === 610, fw);
  ok("cakupan.sumberAksi berurutan prioritas & nAksi", g.cakupan.sumberAksi[0] === "fomo_wallet_tx" && g.cakupan.nAksi === a.length && g.cakupan.aksiDipotong === 0, g.cakupan);
  // Solana: CA beda huruf tidak tercampur
  d.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, size_usd) VALUES (?, 'fibs', 'beli', 'solana', ?, 50)").run(NOW - 60 * M, CA_SOL.toLowerCase());
  d.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, size_usd) VALUES (?, 'fibs', 'beli', 'solana', ?, 77)").run(NOW - 50 * M, CA_SOL);
  const gs = susunGrafikDb(d, { chain: "solana", ca: CA_SOL, rentang: "6h" }, NOW, kenalUji).respons;
  ok("Solana: alert CA huruf kecil (token lain) tidak tercampur; ejaan persis ikut", gs.aksi.length === 1 && gs.aksi[0]!.usd === 77, gs.aksi);
}

console.log("\n5. GRAFIK — harga tape bila pengamatan bot < 3, roster nyata");
{
  // Robinhood: tanpa snapshot; rh_tape punya harga → titik dari tape
  const insRh = d.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, price, handle, wallet, token, chain, mcap, is_stock, diterima_pada) VALUES (?, ?, 'buy', 100, ?, 'fibs', '0xabc', ?, 'robinhood', ?, 0, 0)");
  insRh.run("r1", NOW - 50 * M, 0.01, "0xAAAA1111111111111111111111111111111111AA", 10_000);
  insRh.run("r2", NOW - 40 * M, 0.012, CA_RH, 12_000);
  insRh.run("r3", NOW - 30 * M, 0.011, CA_RH, null);
  const g = susunGrafikDb(d, { chain: "robinhood", ca: CA_RH, rentang: "1h" }, NOW, kenalUji).respons;
  ok("rh_tape (token beda huruf lewat lower-index) → 3 titik harga transaksi + catatan", g.titik.length === 3 && g.titik.every((p) => p.sumber === "rh_tape") && g.cakupan.catatan.some((c) => /tape/.test(c)), g.titik);
  ok("titik tape tanpa MC & tanpa suplai → mc null (bukan 0)", g.titik[2]!.mc === null && g.titik[2]!.harga === 0.011, g.titik[2]);
  ok("aksi rh_tape dikenal lewat handle fibs", g.aksi.length === 3 && g.aksi.every((x) => x.sumber === "rh_tape" && x.nama === "fibs"), g.aksi);
  // roster nyata: kv dompet_pilihan (pilihan boss) → petaKenal via daftarWalletBagus + daftarTopTier (config)
  d.prepare("INSERT INTO kv (key, value) VALUES ('dompet_pilihan', ?)").run(JSON.stringify([{ chain: "bsc", wallet: W_BAGUS, nama: "boss_alpha", grupBoss: "uji" }]));
  _resetCacheGrafik();
  const pk = petaKenal(d, "bsc", NOW);
  ok("petaKenal nyata: wallet pilihan boss dari kv dompet_pilihan dikenal, bagus true", pk.wallet.get(W_BAGUS)?.nama === "boss_alpha" && pk.wallet.get(W_BAGUS)?.bagus === true, { galat: pk.galat, n: pk.wallet.size });
  const g2 = susunGrafikDb(d, { chain: "bsc", ca: CA_BSC, rentang: "6h" }, NOW).respons;
  ok("grafik dengan roster nyata: aksi dt_tape boss_alpha ikut", g2.aksi.some((x) => x.sumber === "dt_tape" && x.nama === "boss_alpha"), g2.aksi.map((x) => x.sumber + ":" + x.nama));
  ok("petaKenal di-cache (objek sama dalam 5 mnt)", petaKenal(d, "bsc", NOW + M) === pk);
}

console.log("\n6. GRAFIK — cadangan GeckoTerminal (pengambil tiruan, tanpa jaringan)");
await (async () => {
  _resetCacheGrafik();
  const CA_SOL2 = "GeCkoUjiSo1aNa22222222222222222222222222pump";
  d.prepare(`INSERT INTO tokens (chain, address, pair_address, symbol, first_seen_at, last_updated_at, price_usd, mcap_usd) VALUES ('solana', ?, 'PoolGeCko22222222222222222222222222222222', 'GK', ?, ?, 0.001, 1000000)`).run(CA_SOL2, NOW - J, NOW - J);
  const url: string[] = [];
  const ambil = async (u: string): Promise<unknown> => { url.push(u); return { data: { attributes: { ohlcv_list: [[(NOW - 10 * M) / 1000, 1, 1, 1, 0.002, 5], [(NOW - 20 * M) / 1000, 1, 1, 1, 0.0015, 5], [(NOW - 30 * M) / 1000, 1, 1, 1, 0, 5], [(NOW - 9 * J) / 1000, 1, 1, 1, 0.001, 5]] } } }; };
  const g = await grafikToken({ chain: "solana", ca: CA_SOL2, rentang: "6h" }, { db: d, nowMs: NOW, ambil, kenal: kenalUji });
  ok("DB < 3 titik → SATU permintaan Gecko ke pool tokens.pair_address dengan token=ca", url.length === 1 && /networks\/solana\/pools\/PoolGeCko2+\/ohlcv\/minute\?aggregate=5&limit=72&token=GeCkoUji/.test(url[0]!), url);
  ok("candle di jendela saja, close 0 dibuang; MC = close × suplai (1e9)", g.titik.length === 2 && g.titik.every((p) => p.sumber === "geckoterminal") && Math.abs((g.titik[1]!.mc ?? 0) - 2_000_000) < 1e-6 && g.cakupan.cadangan?.ok === true && g.cakupan.cadangan.dariCache === false && g.cakupan.mcDihitung, g);
  const g2 = await grafikToken({ chain: "solana", ca: CA_SOL2, rentang: "6h" }, { db: d, nowMs: NOW + 30_000, ambil, kenal: kenalUji });
  ok("panggilan kedua ≤ 90 dtk → dari cache, tanpa permintaan baru", url.length === 1 && g2.cakupan.cadangan?.dariCache === true && g2.titik.length === 2, { n: url.length });
  await grafikToken({ chain: "solana", ca: CA_SOL2, rentang: "6h" }, { db: d, nowMs: NOW + 120_000, ambil, kenal: kenalUji });
  ok("sesudah 90 dtk → satu permintaan baru", url.length === 2);
  const gGagal = await grafikToken({ chain: "solana", ca: CA_SOL2, rentang: "1h" }, { db: d, nowMs: NOW, ambil: async () => { url.push("gagal"); throw new Error("HTTP 429"); }, kenal: kenalUji });
  ok("Gecko gagal → titik kosong, cadangan.ok false + galat, bukan angka palsu", gGagal.titik.length === 0 && gGagal.cakupan.cadangan?.ok === false && /429/.test(gGagal.cakupan.cadangan.galat ?? ""), gGagal.cakupan);
  await grafikToken({ chain: "solana", ca: CA_SOL2, rentang: "1h" }, { db: d, nowMs: NOW + 10_000, ambil: async () => { url.push("gagal2"); throw new Error("x"); }, kenal: kenalUji });
  ok("kegagalan juga di-cache (tidak memukul Gecko berulang)", !url.includes("gagal2"));
  const n0 = url.length;
  const gRh = await grafikToken({ chain: "robinhood", ca: "0x2222222222222222222222222222222222222222", rentang: "6h" }, { db: d, nowMs: NOW, ambil, kenal: kenalUji });
  ok("Robinhood (tidak ada di Gecko) → tanpa permintaan, catatan jujur", url.length === n0 && gRh.titik.length === 0 && gRh.cakupan.catatan.some((c) => /robinhood/.test(c)), gRh.cakupan.catatan);
  const gAsing = await grafikToken({ chain: "bsc", ca: "0x3333333333333333333333333333333333333333", rentang: "6h" }, { db: d, nowMs: NOW, ambil, kenal: kenalUji });
  ok("token tidak di DB → tanpa permintaan (pool tak diketahui), tokenDiDb false, simbol null", url.length === n0 && gAsing.cakupan.cadangan?.dicoba === false && !gAsing.cakupan.tokenDiDb && gAsing.simbol === null && gAsing.titik.length === 0, gAsing.cakupan);
  const gCukup = await grafikToken({ chain: "bsc", ca: CA_BSC, rentang: "6h" }, { db: d, nowMs: NOW, ambil, kenal: kenalUji });
  ok("titik DB ≥ 3 → Gecko tidak dipanggil", url.length === n0 && gCukup.cakupan.cadangan === null && gCukup.titik.length >= 3);
})();

console.log("\n7. PANTAUAN");
{
  const kenal = () => kenalUji;
  ok("POST bukan objek / array / kosong → 400", tambahPantauan(d, null).kode === 400 && tambahPantauan(d, []).kode === 400 && tambahPantauan(d, "x").kode === 400);
  ok("POST chain auto / CA salah / catatan angka → 400", tambahPantauan(d, { chain: "auto", ca: CA_BSC }).kode === 400 && tambahPantauan(d, { chain: "bsc", ca: "0x12" }).kode === 400 && tambahPantauan(d, { chain: "bsc", ca: CA_BSC, catatan: 5 }).kode === 400);
  const t1 = tambahPantauan(d, { chain: "bsc", ca: CA_BSC, catatan: "  tunggu dip  " }, { nowMs: NOW, kenal });
  const it = t1.isi.item as { ca: string; simbol: string; catatan: string; ditambahPada: number; awal: { mc: number; pada: number; sumber: string }; kini: { mc: number }; perubahan: { mcPct: number | null; adaDataBaru: boolean }; walletTerakhir: Array<{ t: number }>; keluar: { n: number } };
  ok("POST baru → 201, ca huruf kecil, simbol & catatan rapi", t1.kode === 201 && t1.isi.ok === true && t1.isi.sudahAda === false && it.ca === CA_BSC_K && it.simbol === "UJIB" && it.catatan === "tunggu dip", t1.isi);
  ok("data awal = data tersimpan TERBARU (tokens −5 mnt mengalahkan snapshot −30 mnt)", it.awal.pada === NOW - 5 * M && it.awal.sumber === "tokens" && it.awal.mc === 1_000_000, it.awal);
  ok("belum ada data baru sesudah ditambah → perubahan null (bukan 0 %), adaDataBaru false", it.perubahan.mcPct === null && it.perubahan.adaDataBaru === false, it.perubahan);
  ok("walletTerakhir ≤ 3, terbaru dulu", it.walletTerakhir.length === 3 && it.walletTerakhir[0]!.t >= it.walletTerakhir[1]!.t && it.walletTerakhir[1]!.t >= it.walletTerakhir[2]!.t, it.walletTerakhir);
  const t2 = tambahPantauan(d, { chain: "bsc", ca: CA_BSC_K, catatan: "lain" }, { nowMs: NOW + J, kenal });
  ok("POST ulang (ejaan lain) → 200 sudahAda; waktu tambah & catatan TIDAK direset", t2.kode === 200 && t2.isi.sudahAda === true && (t2.isi.item as { ditambahPada: number; catatan: string }).ditambahPada === NOW && (t2.isi.item as { catatan: string }).catatan === "tunggu dip", t2.isi);
  // data baru + kartu keluar
  insSnap.run(idBsc, NOW + 10 * M, 0.0015, 1_500_000, 60_000);
  d.prepare("INSERT INTO kartu_log (pada, jenis, chain, ca, judul, aksi) VALUES (?, 'conviction_update', 'bsc', ?, '🔔 UPDATE · fibs JUAL', 'jual_sebagian')").run(NOW + 5 * M, CA_BSC_K);
  d.prepare("INSERT INTO kartu_log (pada, jenis, chain, ca, judul, aksi) VALUES (?, 'conviction', 'base', ?, 'chain lain', 'keluar')").run(NOW + 6 * M, CA_BSC_K);
  d.prepare("INSERT INTO kartu_log (pada, jenis, chain, ca, judul, aksi) VALUES (?, 'cek', 'bsc', ?, 'cek CA', 'ambigu')").run(NOW + 7 * M, CA_BSC_K);
  const l = daftarPantauan(d, { nowMs: NOW + 20 * M, kenal });
  const i0 = l.item[0]!;
  ok("GET: n 1, batas 100, kartuTerekamSejak terisi", l.ok && l.n === 1 && l.batas === BATAS_PANTAUAN.maksItem && l.kartuTerekamSejak === NOW + 5 * M, { n: l.n, sejak: l.kartuTerekamSejak });
  ok("data baru (snapshot +10 mnt) → kini MC 1,5 jt, perubahan MC +50 %, liq +20 %", i0.kini.sumber === "token_snapshots" && i0.kini.mc === 1_500_000 && Math.abs((i0.perubahan.mcPct ?? 0) - 50) < 1e-9 && Math.abs((i0.perubahan.liqPct ?? 0) - 20) < 1e-9 && i0.perubahan.adaDataBaru, i0);
  ok("kartu keluar: hanya chain sama & bukan kartu cek → n 1 (jual sebagian)", i0.keluar.n === 1 && i0.keluar.terakhir?.aksi === "jual_sebagian", i0.keluar);
  // token tak dikenal DB
  const t3 = tambahPantauan(d, { chain: "solana", ca: "TakAdaDiDb33333333333333333333333333333pump" }, { nowMs: NOW, kenal });
  const it3 = t3.isi.item as { simbol: string | null; awal: { harga: unknown; mc: unknown; liq: unknown; pada: unknown }; kini: { mc: unknown }; perubahan: { mcPct: unknown } };
  ok("token tidak di DB → tetap 201; awal/kini null semua (bukan 0); simbol null", t3.kode === 201 && it3.simbol === null && it3.awal.harga === null && it3.awal.mc === null && it3.awal.liq === null && it3.awal.pada === null && it3.kini.mc === null && it3.perubahan.mcPct === null, it3);
  ok("GET satu token (chain+ca) → hanya token itu", (() => { const s = daftarPantauan(d, { chain: "bsc", ca: CA_BSC, nowMs: NOW, kenal }); return s.n === 1 && s.item[0]!.ca === CA_BSC_K; })());
  // penuh
  const ins = d.prepare("INSERT INTO pantauan (chain, ca, ditambah_pada) VALUES ('bsc', ?, ?)");
  for (let i = 0; i < BATAS_PANTAUAN.maksItem - 2; i++) ins.run("0x" + i.toString(16).padStart(40, "0"), NOW - i);
  const penuh = tambahPantauan(d, { chain: "bsc", ca: "0x" + "f".repeat(40) }, { nowMs: NOW, kenal });
  ok("daftar penuh 100 → 409 dengan alasan", penuh.kode === 409 && /penuh/.test(String(penuh.isi.alasan)), penuh);
  ok("GET daftar penuh → 100 item (dibatasi)", daftarPantauan(d, { nowMs: NOW, kenal }).n === 100);
  // hapus
  ok("DELETE salah format → 400; tidak ada → 404", hapusPantauan(d, "bsc", "0x1").kode === 400 && hapusPantauan(d, "bsc", "0x" + "e".repeat(40)).kode === 404);
  const h = hapusPantauan(d, "bsc", CA_BSC);
  ok("DELETE ejaan checksum → 200, lalu ulang → 404", h.kode === 200 && h.isi.ok === true && hapusPantauan(d, "bsc", CA_BSC).kode === 404, h);
  // cache daftar 15 dtk (rute GET), dikosongkan oleh tambah/hapus
  _resetCachePantauan();
  const c1 = daftarPantauanCache(d, NOW), c2 = daftarPantauanCache(d, NOW + 5_000);
  hapusPantauan(d, "solana", "TakAdaDiDb33333333333333333333333333333pump", NOW);
  const c3 = daftarPantauanCache(d, NOW + 6_000), c4 = daftarPantauanCache(d, NOW + 30_000);
  ok("cache daftar: ulang < 15 dtk dari cache; sesudah hapus segar (n berkurang); > 15 dtk segar", !c1.dariCache && c2.dariCache && c2.n === c1.n && !c3.dariCache && c3.n === c1.n - 1 && !c4.dariCache, [c1.dariCache, c2.dariCache, c3.dariCache, c4.dariCache, c1.n, c3.n]);
}

console.log("\n8. RUTE HTTP (fastify inject, DB in-memory)");
await (async () => {
  const { buatApp } = await import("../dashboard/server.js");
  const app = await buatApp();
  const cfg = getConfig();
  const auth: Record<string, string> = cfg.dashboard.kataSandi ? { authorization: "Basic " + Buffer.from(`${cfg.dashboard.pengguna ?? ""}:${cfg.dashboard.kataSandi}`).toString("base64") } : {};
  const panggil = async (method: "GET" | "POST" | "DELETE", url: string, body?: unknown) => {
    const r = await app.inject({ method, url, headers: body !== undefined ? { ...auth, "content-type": "application/json" } : auth, payload: body !== undefined ? JSON.stringify(body) : undefined });
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(r.body) as Record<string, unknown>; } catch { /* bukan JSON */ }
    return { s: r.statusCode, j };
  };
  try {
    const g400 = await Promise.all([panggil("GET", "/api/v2/grafik"), panggil("GET", `/api/v2/grafik?chain=eth&ca=${CA_BSC}`), panggil("GET", "/api/v2/grafik?chain=bsc&ca=0x12"), panggil("GET", `/api/v2/grafik?chain=bsc&ca=${CA_BSC}&rentang=2h`), panggil("GET", `/api/v2/grafik?chain=auto&ca=${CA_BSC}`)]);
    ok("GET /grafik tanpa chain / chain tak dikenal / CA salah / rentang salah / auto → 400 {ok:false, alasan}", g400.every((x) => x.s === 400 && x.j.ok === false && typeof x.j.alasan === "string"), g400.map((x) => x.s));
    const g = await panggil("GET", `/api/v2/grafik?chain=bsc&ca=${CA_BSC}&rentang=24h`);
    const cak = g.j.cakupan as Record<string, unknown> | undefined;
    ok("GET /grafik 200: bentuk kontrak {chain, ca, rentang, titik[{t,harga,mc}], aksi[{t,wallet,nama,jenis,usd,sumber}], cakupan{dari,sampai,nTitik,sumber[]}}",
      g.s === 200 && g.j.ok === true && g.j.chain === "bsc" && g.j.ca === CA_BSC_K && g.j.rentang === "24h" && Array.isArray(g.j.titik) && Array.isArray(g.j.aksi)
      && (g.j.titik as Array<Record<string, unknown>>).every((p) => "t" in p && "harga" in p && "mc" in p)
      && (g.j.aksi as Array<Record<string, unknown>>).every((x) => ["t", "wallet", "nama", "jenis", "usd", "sumber"].every((k) => k in x))
      && !!cak && "dari" in cak && "sampai" in cak && typeof cak.nTitik === "number" && Array.isArray(cak.sumber), { s: g.s, kunci: Object.keys(g.j), cak });
    const gBawaan = await panggil("GET", `/api/v2/grafik?chain=bsc&ca=${CA_BSC}`);
    ok("GET /grafik tanpa rentang → 6h", gBawaan.s === 200 && gBawaan.j.rentang === "6h");
    const p0 = await panggil("POST", "/api/v2/pantauan", { chain: "bsc", ca: CA_BSC, catatan: "dari uji http" });
    ok("POST /pantauan → 201 ok, item", p0.s === 201 && p0.j.ok === true && (p0.j.item as { ca?: string } | null)?.ca === CA_BSC_K, p0);
    const pBuruk = await panggil("POST", "/api/v2/pantauan", { chain: "bsc" });
    ok("POST /pantauan tanpa ca → 400 dengan alasan (tidak ada konfirmasi palsu)", pBuruk.s === 400 && pBuruk.j.ok === false && typeof pBuruk.j.alasan === "string", pBuruk);
    const pTanpaBadan = await panggil("POST", "/api/v2/pantauan");
    ok("POST /pantauan tanpa badan → 400", pTanpaBadan.s === 400, pTanpaBadan);
    const l = await panggil("GET", "/api/v2/pantauan");
    ok("GET /pantauan → {ok, n, batas, item[]}", l.s === 200 && l.j.ok === true && typeof l.j.n === "number" && l.j.batas === 100 && Array.isArray(l.j.item), { s: l.s, n: l.j.n });
    const l1 = await panggil("GET", `/api/v2/pantauan?chain=bsc&ca=${CA_BSC}`);
    ok("GET /pantauan?chain=&ca= → satu item", l1.s === 200 && l1.j.n === 1, l1.j.n);
    const l400 = await panggil("GET", "/api/v2/pantauan?chain=bsc");
    ok("GET /pantauan?chain= tanpa ca → 400", l400.s === 400);
    const del = await panggil("DELETE", `/api/v2/pantauan?chain=bsc&ca=${CA_BSC}`);
    const del404 = await panggil("DELETE", `/api/v2/pantauan?chain=bsc&ca=${CA_BSC}`);
    const del400 = await panggil("DELETE", "/api/v2/pantauan?chain=bsc&ca=zz");
    ok("DELETE /pantauan → 200 lalu 404; format salah 400", del.s === 200 && del.j.ok === true && del404.s === 404 && del404.j.ok === false && del400.s === 400, [del.s, del404.s, del400.s]);
  } finally { await app.close(); }
})();

_pakaiDbUntukUji(null);
console.log(`\n${gagal ? `GAGAL: ${gagal} uji gagal` : "SEMUA UJI LULUS"} (${lulus} lulus, ${gagal} gagal)`);
process.exit(gagal ? 1 : 0);
