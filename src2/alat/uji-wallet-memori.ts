// Uji WALLET MEMORY (belajar/walletMemori.ts + walletKonfirmasi.ts) dengan DB SEMENTARA & baris sintetis — tanpa jaringan,
// tanpa bot, tanpa menyentuh data/hunter.db maupun server. Ditulis 10 Sep 2026 (rencana cari-runner §6).
//   npx tsx src2/alat/uji-wallet-memori.ts
// Yang diuji: (1) runner terdeteksi dari rh_tape + snapshot (lari24 ≥ 3×, menang, roi realisasi VWAP jual);
// (2) prioritas sumber: rh_tape mengalahkan fomo_tx & mikro untuk wallet+token yang sama (masuk_ts/harga/n_beli dari rh_tape);
// (3) identitas @handle vs wallet: kol_alert tanpa wallet digabung ke alamat lewat fomo_wallet dipercaya (fomoscan) dan lewat
//     rh_tape.handle (gabungIdentitas) — tidak ada baris "@alpha"/"@beta" tersisa; (4) spray > 10 token/hari + hasil jelek → ×0,4, tier C;
// (5) "menang sekali" (konsentrasi untung ≥ 0,7) → skor × 0,6; (6) n_dinilai < 5 → pagu 45; (7) alamat EVM dinormalkan;
// (8) hitungKualitasWallet murni: tier A menaikkan skor, tier X memberi penalti, data kurang → skor null.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { DATA_DIR, ensureDataDirs } from "../config.js";
import { hitungKualitasWallet, type MasukanKualitas } from "../belajar/walletKonfirmasi.js";
import { hitungSkorEdge, jalankanWalletMemori, PARAM_WM_DEFAULT, profilWallet, type WalletProfilRow } from "../belajar/walletMemori.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

// ---- DB sementara dengan semua migrasi worktree
ensureDataDirs();
const dbPath = path.join(DATA_DIR, "uji-wallet-memori.db");
for (const f of [dbPath, dbPath + "-wal", dbPath + "-shm"]) if (fs.existsSync(f)) fs.unlinkSync(f);
const db = new Database(dbPath);
const dirMig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
// Potongan yang isinya HANYA komentar dilewati — persis seperti runSqlScript() di src2/db/database.ts. Tanpa ini
// satu ";" di akhir baris komentar (mis. 070_tesis_ledger.sql) memotong skrip di tempat yang salah dan
// better-sqlite3 melempar "The supplied SQL string contains no statements", sehingga uji ini mati sebelum mulai.
const adaSqlNyata = (s: string): boolean => s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });
for (const f of fs.readdirSync(dirMig).filter((x) => x.endsWith(".sql")).sort()) {
  for (const st of fs.readFileSync(path.join(dirMig, f), "utf8").split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter((s) => s.length > 0 && adaSqlNyata(s))) db.prepare(st).run();
}

const H = 3_600_000, M = 60_000;
const t0 = Date.UTC(2026, 8, 8, 3, 0, 0); // 8 Sep 2026 10:00 WIB
const now = t0 + 40 * H;
const insTok = db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
const insSnap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)");
function token(chain: string, address: string, symbol: string, pairTs: number): number {
  return Number(insTok.run(chain, address, symbol, pairTs, now, pairTs, 1, 100_000).lastInsertRowid);
}
/** deret harga tiap 15 menit mulai TEPAT di `dari` (sumber mikro/wb_tape memakai snapshot ±10 mnt dari first_ts): harga(t) = awal × faktor(t) */
function deret(tokenId: number, dari: number, jam: number, awal: number, faktor: (jamKe: number) => number): void {
  for (let m = 0; m <= jam * 60; m += 15) insSnap.run(tokenId, dari + m * M, awal * faktor(m / 60), 100_000 * faktor(m / 60));
}

// Token: T1 runner (4× di jam ke-6, lalu turun ke 2×), T2 datar, T3 naik 1,6× (menang, bukan runner), T4 rugi
const T1 = token("robinhood", "0x00000000000000000000000000000000000000a1", "RUN", t0 - 5 * M);
const T2 = token("robinhood", "0x00000000000000000000000000000000000000a2", "FLAT", t0 - 3 * H);
const T3 = token("robinhood", "0x00000000000000000000000000000000000000a3", "WIN", t0 - 20 * M);
const T4 = token("robinhood", "0x00000000000000000000000000000000000000a4", "LOSE", t0 - 2 * H);
deret(T1, t0, 26, 1, (j) => (j <= 6 ? 1 + j * 0.5 : Math.max(2, 4 - (j - 6) * 0.2)));
deret(T2, t0, 26, 1, () => 1.05);
deret(T3, t0, 26, 1, (j) => (j <= 3 ? 1 + j * 0.2 : 1.4));
deret(T4, t0, 26, 1, (j) => Math.max(0.2, 1 - j * 0.1));

// ---- (1)+(7) rh_tape: wallet ALPHA (alamat huruf besar) beli T1 di 1,0 lalu jual dua kali (bertahap) di 3,0 & 3,6
const insRh = db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, tx, side, usd, amount, price, handle, wallet, token, symbol, chain, mcap, liquidity, pair_created_at, new_position, is_stock, diterima_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'robinhood', ?, NULL, ?, ?, 0, ?)");
let idRh = 0;
function rh(ts: number, side: "buy" | "sell", usd: number, price: number, handle: string, wallet: string, tokenAddr: string, pairTs: number | null): void {
  idRh++;
  insRh.run(`rh${idRh}`, ts, `0xtx${idRh}`, side, usd, usd / price, price, handle, wallet, tokenAddr, "SYM", 100_000 * price, pairTs, side === "buy" ? 1 : 0, ts + 2000);
}
const ALPHA_UP = "0x00000000000000000000000000000000000000AA";
const ALPHA = ALPHA_UP.toLowerCase();
rh(t0, "buy", 1000, 1, "Alpha", ALPHA_UP, "0x00000000000000000000000000000000000000A1", t0 - 5 * M);
rh(t0 + 5 * H, "sell", 1500, 3, "Alpha", ALPHA_UP, "0x00000000000000000000000000000000000000a1", null);
rh(t0 + 6 * H, "sell", 1800, 3.6, "Alpha", ALPHA_UP, "0x00000000000000000000000000000000000000a1", null);
rh(t0 + 10 * M, "buy", 500, 1, "Alpha", ALPHA_UP, "0x00000000000000000000000000000000000000a2", t0 - 3 * H);
rh(t0 + 30 * M, "buy", 500, 1, "Alpha", ALPHA_UP, "0x00000000000000000000000000000000000000a3", t0 - 20 * M);
// ---- (2) sumber lain untuk wallet ALPHA × T1 dengan harga/waktu berbeda — harus KALAH dari rh_tape
db.prepare("INSERT INTO fomo_wallet_tx (chain, wallet, handle, token_address, tx_hash, ts, usd, verifikasi, harga_efektif) VALUES ('robinhood', ?, 'Alpha', ?, 'fx1', ?, 1000, 'beli', 1.2)").run(ALPHA, "0x00000000000000000000000000000000000000a1", t0 + 1 * M);
db.prepare("INSERT INTO mikro_wallet (token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts) VALUES (?, ?, 3, 900, 0, 0, ?, ?)").run(T1, ALPHA, t0 + 30 * M, t0 + 30 * M);
// ---- (3) identitas: kol_alert "Alpha" beli T4 tanpa wallet → fomo_wallet dipercaya (fomoscan) memetakan ke ALPHA
db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES ('Alpha', 'robinhood', ?, 3, ?, ?, ?)").run(ALPHA, JSON.stringify([{ token: "x", simbol: "X", alertPada: t0, txPada: t0, ukuranAlert: 1, ukuranTx: 1, verifikasi: "fomoscan" }]), t0, t0);
const insKa = db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, harga, mcap_usd, umur_menit) VALUES (?, ?, ?, ?, 'robinhood', ?, ?, ?, ?, ?)");
insKa.run(t0 + 5 * M, "Alpha", "beli", "LOSE", "0x00000000000000000000000000000000000000A4", 700, 1, 100_000, 125);
// "Beta" hanya ada di kol_alert (→ @beta), lalu rh_tape memberi wallet Beta → gabungIdentitas memindahkannya
const BETA = "0x00000000000000000000000000000000000000bb";
insKa.run(t0 + 2 * M, "Beta", "beli", "RUN", "0x00000000000000000000000000000000000000a1", 900, 1.0, 100_000, 7);
// ---- (4) spray: wallet SPRAY beli 80 token berbeda dalam 3 hari (mikro), semuanya datar → penalti ×0,4, tier C (bukan X)
const SPRAY = "0x00000000000000000000000000000000000000cc";
const insMw = db.prepare("INSERT INTO mikro_wallet (token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts) VALUES (?, ?, 1, 50, 0, 0, ?, ?)");
for (let i = 0; i < 80; i++) {
  const ts = t0 - 3 * 24 * H + i * 50 * M;
  const id = token("bsc", `0x${(0x1000 + i).toString(16).padStart(40, "0")}`, `S${i}`, ts - 10 * M);
  deret(id, ts, 25, 1, () => 1.02);
  insMw.run(id, SPRAY, ts, ts);
}
// ---- (5) menang sekali: wallet ONCE — 6 token dinilai, satu +400 % sisanya +5 %
const ONCE = "0x00000000000000000000000000000000000000dd";
for (let i = 0; i < 6; i++) {
  const ts = t0 - 30 * H + i * 2 * H;
  const id = token("bsc", `0x${(0x2000 + i).toString(16).padStart(40, "0")}`, `O${i}`, ts - 10 * M);
  deret(id, ts, 25, 1, (j) => (j === 0 ? 1 : i === 0 ? 5 : 1.05)); // titik ke-0 = harga masuk
  insMw.run(id, ONCE, ts, ts);
}
// ---- (6) sedikit data: wallet FEW — 2 token runner
const FEW = "0x00000000000000000000000000000000000000ee";
for (let i = 0; i < 2; i++) {
  const ts = t0 - 30 * H + i * 2 * H;
  const id = token("bsc", `0x${(0x3000 + i).toString(16).padStart(40, "0")}`, `F${i}`, ts - 10 * M);
  deret(id, ts, 25, 1, (j) => (j === 0 ? 1 : 4));
  insMw.run(id, FEW, ts, ts);
}

// ===== jalankan (tanpa rh_tape Beta dulu)
console.log("\n[1] tick pertama (ingest semua sumber, nilai, profil penuh)");
const h1 = jalankanWalletMemori(db, PARAM_WM_DEFAULT, { now, penuh: true, anggaranMs: 60_000 });
console.log(`   ingest: ${h1.ingest.map((i) => `${i.sumber} ${i.nBaris}`).join(", ")}; nilai ${JSON.stringify(h1.nilai)}; profil ${h1.profil}; ${JSON.stringify(h1.hitung)}`);

const wt = (wallet: string, ca: string): Record<string, unknown> | undefined => db.prepare("SELECT * FROM wallet_token WHERE chain = 'robinhood' AND wallet = ? AND ca = ?").get(wallet, ca) as Record<string, unknown> | undefined;
const a1 = wt(ALPHA, "0x00000000000000000000000000000000000000a1");
cek("(7) alamat rh_tape huruf besar dinormalkan ke huruf kecil", !!a1 && db.prepare("SELECT COUNT(*) n FROM wallet_token WHERE wallet = ?").get(ALPHA_UP) !== undefined && (db.prepare("SELECT COUNT(*) n FROM wallet_token WHERE wallet = ?").get(ALPHA_UP) as { n: number }).n === 0);
cek("(2) sumber kanonik ALPHA×T1 = rh_tape (bukan fomo_tx/mikro)", a1?.sumber === "rh_tape", `sumber=${String(a1?.sumber)}`);
cek("(2) masuk_ts & harga_masuk dari rh_tape (t0, 1.0) bukan fomo_tx (t0+1m, 1.2)", a1?.masuk_ts === t0 && a1?.harga_masuk === 1, `masuk_ts=${String(a1?.masuk_ts)} harga=${String(a1?.harga_masuk)}`);
cek("(2) n_beli dari rh_tape (1), bukan mikro (3)", a1?.n_beli === 1, `n_beli=${String(a1?.n_beli)}`);
cek("(2) sumber_json memuat ketiga sumber", !!a1 && ["rh_tape", "fomo_tx", "mikro"].every((s) => String(a1.sumber_json).includes(`"${s}"`)));
cek("(1) T1 dinilai runner (lari24 ≥ 3) & menang", a1?.status === "dinilai" && a1?.runner === 1 && a1?.menang === 1, `status=${String(a1?.status)} lari24=${String(a1?.lari24)}`);
cek("(1) roi realisasi = VWAP jual / harga masuk − 1 ≈ 2,27", typeof a1?.roi === "number" && Math.abs((a1.roi as number) - (3300 / (1500 / 3 + 1800 / 3.6) - 1)) < 1e-6, `roi=${String(a1?.roi)}`);
cek("(1) n_jual 2 → keluar, masih_pegang 0", a1?.n_jual === 2 && a1?.masih_pegang === 0);
cek("(1) menit_setelah_pair T1 = 5", a1?.menit_setelah_pair === 5, `menit=${String(a1?.menit_setelah_pair)}`);
const a2 = wt(ALPHA, "0x00000000000000000000000000000000000000a2");
cek("T2 datar: dinilai, bukan runner, bukan menang", a2?.status === "dinilai" && a2?.runner === 0 && a2?.menang === 0, `lari24=${String(a2?.lari24)}`);
const a3 = wt(ALPHA, "0x00000000000000000000000000000000000000a3");
cek("T3 1,6×: menang tapi bukan runner", a3?.runner === 0 && a3?.menang === 1, `lari24=${String(a3?.lari24)}`);
const a4 = wt(ALPHA, "0x00000000000000000000000000000000000000a4");
cek("(3) kol_alert 'Alpha' tanpa wallet digabung ke alamat lewat fomo_wallet fomoscan", !!a4 && a4.sumber === "kol_alert" && a4.handle === "Alpha", JSON.stringify(a4 ?? null));
cek("(3) tidak ada baris '@alpha'", (db.prepare("SELECT COUNT(*) n FROM wallet_token WHERE wallet = '@alpha'").get() as { n: number }).n === 0);
cek("(3) 'Beta' tanpa peta → baris '@beta'", !!wt("@beta", "0x00000000000000000000000000000000000000a1"));
cek("(3) menit_setelah_pair kol_alert dari umur_menit (125)", a4?.menit_setelah_pair === 125, `menit=${String(a4?.menit_setelah_pair)}`);

const pA = profilWallet("robinhood", ALPHA, db)!;
cek("profil ALPHA ada, handle Alpha", !!pA && pA.handle === "Alpha");
cek("profil ALPHA: n_token 4, n_dinilai 4, n_runner 1, n_menang 2", pA?.n_token === 4 && pA?.n_dinilai === 4 && pA?.n_runner === 1 && pA?.n_menang === 2, JSON.stringify({ t: pA?.n_token, d: pA?.n_dinilai, r: pA?.n_runner, m: pA?.n_menang }));
cek("profil ALPHA: exit_style bertahap, tier C (n<5 → pagu 45)", pA?.exit_style === "bertahap" && pA?.tier === "C" && (pA?.skor_edge ?? 99) <= 45, `exit=${pA?.exit_style} tier=${pA?.tier} skor=${pA?.skor_edge}`);
const pS = profilWallet("bsc", SPRAY, db)!;
cek("(4) spray 80 token/3 hari, semua datar → spray_index > 10, penalti ×0.4, tier C (bukan X)", pS?.tier === "C" && (pS?.spray_index ?? 0) > 10 && String(pS?.catatan).includes("×0.4"), `tier=${pS?.tier} spray=${pS?.spray_index} catatan=${pS?.catatan}`);
const pO = profilWallet("bsc", ONCE, db)!;
cek("(5) menang sekali: konsentrasi_untung ≥ 0,7 dan catatan ×0,6", (pO?.konsentrasi_untung ?? 0) >= 0.7 && String(pO?.catatan).includes("×0,6"), `konsentrasi=${pO?.konsentrasi_untung} catatan=${pO?.catatan}`);
{
  const tanpa = hitungSkorEdge({ nDinilai: 6, hitRunnerSusut: 2 / 10, roiMedian: 0.05, entryMenitMedian: 10, entryMcapMedian: 100_000, exitStyle: null, konsentrasiUntung: 0.5, sprayIndex: 0 }, 60);
  const dengan = hitungSkorEdge({ nDinilai: 6, hitRunnerSusut: 2 / 10, roiMedian: 0.05, entryMenitMedian: 10, entryMcapMedian: 100_000, exitStyle: null, konsentrasiUntung: 0.9, sprayIndex: 0 }, 60);
  cek("(5) hitungSkorEdge: konsentrasi ≥0,7 = 0,6 × skor tanpa konsentrasi", Math.abs(dengan.skor - Math.round(tanpa.skor * 0.6 * 10) / 10) < 0.11, `${tanpa.skor} → ${dengan.skor}`);
  const spray7 = hitungSkorEdge({ nDinilai: 6, hitRunnerSusut: 0.5, roiMedian: 1, entryMenitMedian: 10, entryMcapMedian: 100_000, exitStyle: "bertahap", konsentrasiUntung: 0.3, sprayIndex: 7 }, 60);
  cek("(4) hitungSkorEdge: spray 5–10 dengan hasil baik (susut 0,5 ≥ acuan 0,32 → 60) → TANPA penalti (60+10+10+10=90)", Math.abs(spray7.skor - 90) < 0.11, `skor=${spray7.skor}`);
  const spray7jelek = hitungSkorEdge({ nDinilai: 6, hitRunnerSusut: 0.1, roiMedian: 1, entryMenitMedian: 10, entryMcapMedian: 100_000, exitStyle: "bertahap", konsentrasiUntung: 0.3, sprayIndex: 7 }, 60);
  cek("(4) hitungSkorEdge: spray 5–10 dengan hasil jelek (susut 0,1) → ×0,7 (60×0,1/0,32+10+10+10=48,75 → 34,1)", Math.abs(spray7jelek.skor - 34.1) < 0.11, `skor=${spray7jelek.skor}`);
  const frank = hitungSkorEdge({ nDinilai: 81, hitRunnerSusut: 0.27, roiMedian: -0.17, entryMenitMedian: 34, entryMcapMedian: 354_600, exitStyle: "sekali", konsentrasiUntung: 0.2, sprayIndex: 14.7 }, 60);
  cek("(4) profil frankdegods 10 Sep (27% runner, roi med −17%, spray 14,7) → ≈60,6 (tier B), tanpa penalti spray", Math.abs(frank.skor - 60.6) < 0.11 && frank.faktorSpray === 1, `skor=${frank.skor} spray=${frank.faktorSpray}`);
  const sprayBelum = hitungSkorEdge({ nDinilai: 2, hitRunnerSusut: 1 / 6, roiMedian: null, entryMenitMedian: 10, entryMcapMedian: 100_000, exitStyle: null, konsentrasiUntung: null, sprayIndex: 14 }, 60);
  cek("(4) hitungSkorEdge: spray 14/hari tapi n_dinilai < 5 → belum dihukum (faktor 1)", sprayBelum.faktorSpray === 1, `faktor=${sprayBelum.faktorSpray}`);
}
const pF = profilWallet("bsc", FEW, db)!;
cek("(6) 2/2 runner tapi n_dinilai < 5 → skor ≤ 45, tier C", pF?.tier === "C" && (pF?.skor_edge ?? 99) <= 45 && pF?.n_runner === 2, `tier=${pF?.tier} skor=${pF?.skor_edge}`);

// ===== tick kedua: rh_tape memberi wallet untuk Beta → @beta digabung
console.log("\n[2] tick kedua: rh_tape 'Beta' muncul → gabungIdentitas");
rh(t0 + 20 * H, "buy", 300, 2, "Beta", BETA, "0x00000000000000000000000000000000000000a2", t0 - 3 * H);
const h2 = jalankanWalletMemori(db, PARAM_WM_DEFAULT, { now: now + 10 * M, anggaranMs: 60_000 });
console.log(`   ingest: ${h2.ingest.filter((i) => i.nBaris).map((i) => `${i.sumber} ${i.nBaris}`).join(", ")}; gabung ${h2.gabung}; profil ${h2.profil}`);
cek("(3) gabung: baris '@beta' hilang", (db.prepare("SELECT COUNT(*) n FROM wallet_token WHERE wallet = '@beta'").get() as { n: number }).n === 0);
const b1 = wt(BETA, "0x00000000000000000000000000000000000000a1");
cek("(3) gabung: beli T1 dari kol_alert kini di alamat Beta (sumber kol_alert, harga 1,0, handle Beta)", b1?.sumber === "kol_alert" && b1?.harga_masuk === 1 && b1?.handle === "Beta", JSON.stringify(b1 ?? null));
cek("(3) profil '@beta' dihapus, profil alamat Beta ada dengan 2 token", !profilWallet("robinhood", "@beta", db) && profilWallet("robinhood", BETA, db)?.n_token === 2);
cek("kursor rh_tape maju ke id terakhir", (db.prepare("SELECT value FROM kv WHERE key = 'wm_kursor_rh_tape'").get() as { value: string }).value === String(idRh));
cek("tick kedua tidak menilai ulang baris yang sudah dinilai (idempoten)", h2.nilai.dinilai <= 1, JSON.stringify(h2.nilai));

// ===== (8) hitungKualitasWallet murni
console.log("\n[3] hitungKualitasWallet (murni)");
const profilA = { chain: "robinhood", wallet: "0x1", handle: "a", n_token: 12, n_dinilai: 10, n_runner: 4, n_menang: 6, hit_rate: 0.6, hit_runner: 0.4, roi_median: 0.5, roi_p25: 0, konsentrasi_untung: 0.3, entry_mcap_median: 100_000, entry_menit_median: 20, hold_median_menit: 120, exit_style: "bertahap", spray_index: 1, skor_edge: 75, tier: "A", sumber_json: null, catatan: null, diperbarui: now } as WalletProfilRow;
const profilX = { ...profilA, wallet: "0x9", tier: "X", skor_edge: 0 } as WalletProfilRow;
const dasar: MasukanKualitas = {
  chain: "robinhood", pairTs: t0, tsKini: t0 + H, batasEarlyMenit: 60,
  pembeli: [
    { wallet: "0x1", handle: "a", nBeli: 2, usdBeli: 1000, nJual: 0, masukTs: t0 + 10 * M, masihPegang: true, sumber: ["rh_tape"] },
    { wallet: "0x2", handle: null, nBeli: 1, usdBeli: 100, nJual: 0, masukTs: t0 + 2 * H, masihPegang: null, sumber: ["mikro"] },
    { wallet: "0x3", handle: null, nBeli: 1, usdBeli: 100, nJual: 1, masukTs: t0 + 30 * M, masihPegang: null, sumber: ["mikro"] },
  ],
  profil: new Map([["0x1", profilA]]), rotasi: { tsLama: t0 + 30 * M, tsBaru: t0 + 55 * M, keluar: 1, masuk: 2, pendatang: ["0x1", "0x2"] }, hargaBertahan: true, rasioBuruk: 0.1, adaMikro: true,
};
const q1 = hitungKualitasWallet(dasar);
// dikenal 20/40 (satu A) + repeat 10/20 + early 9,5/15 + rotasi 15/15 = 54,5/90 → 61
cek("(8) tier A + repeat menambah + early + rotasi berkualitas → skor 47 (kalibrasi 10 Sep malam: dikenal 10/40, early hanya A/B)", q1.skor === 47, `skor=${q1.skor} ${JSON.stringify(q1.komponen)}`);
cek("(8) walletDikenal 1 (tier A), repeatBuyers 1 menambah, earlyWallets 2 (0x1 & 0x3 ≤ 60 mnt)", q1.walletDikenal.length === 1 && q1.repeatBuyers.length === 1 && q1.repeatBuyers[0]!.menambah && q1.earlyWallets.length === 2, `${q1.walletDikenal.length}/${q1.repeatBuyers.length}/${q1.earlyWallets.length}`);
cek("(8) rotasi: masukBerkualitas 1, nilai 15", q1.rotasi?.masukBerkualitas === 1 && q1.komponen.rotasi.nilai === 15);
const q2 = hitungKualitasWallet({ ...dasar, pembeli: [...dasar.pembeli, { wallet: "0x9", handle: null, nBeli: 1, usdBeli: 50, nJual: 0, masukTs: t0 + 40 * M, masihPegang: null, sumber: ["mikro"] }], profil: new Map([["0x1", profilA], ["0x9", profilX]]), rasioBuruk: 0.55 });
cek("(8) tier X hadir + sniper/bundler/fresh 55 % → penalti −20 & skor turun", q2.komponen.penalti.nilai === -20 && q2.skor !== null && q1.skor !== null && q2.skor < q1.skor, `penalti=${q2.komponen.penalti.nilai} skor=${q2.skor}`);
const q3 = hitungKualitasWallet({ ...dasar, pembeli: dasar.pembeli.slice(1, 2), profil: new Map(), rotasi: null, adaMikro: false });
cek("(8) tanpa wallet berprofil & < 3 pembeli → dataCukup false, skor null", !q3.dataCukup && q3.skor === null);
const q4 = hitungKualitasWallet({ ...dasar, pairTs: null, rotasi: null });
cek("(8) tanpa pair/rotasi → komponen early & rotasi keluar dari penyebut (maks 60)", !q4.komponen.early.adaData && !q4.komponen.rotasi.adaData && q4.catatan.some((c) => c.includes("maks 60")), q4.catatan.join(" | "));

db.close();
console.log(`\n${lulus} lulus, ${gagal} gagal (DB uji: ${dbPath})`);
process.exit(gagal ? 1 : 0);
