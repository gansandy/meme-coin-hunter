// Uji JALUR CEPAT (Riset M, 17 Sep 2026) — TANPA jaringan, TANPA menulis DB produksi.
//   npx tsx src2/alat/uji-cepat.ts
//
// Yang diuji:
//   1. parser transaksi jsonParsed sintetis (bentuk persis balasan getTransaction Helius):
//      beli SOL→token, beli USDC→token, jual token→SOL, transfer masuk (airdrop), tx gagal, tukar SOL↔USDC;
//   2. pencocokan alert copyfomo terhadap waktu blok (jendela −120 dtk … +15 mnt, alert PERTAMA yang dipilih);
//   3. `cocokkanDeteksiTick` di SQLite in-memory: satu deteksi + satu alert → kolom pasangan terisi;
//      deteksi lama tanpa alert → tanpa_alert = 1; deteksi baru tanpa alert → dibiarkan menunggu.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bacaTxSolana, cocokkanAlert, cocokkanDeteksiTick, type TxParsedSol } from "../cepat/pantauWalletCepat.js";

let gagal = 0;
function harap(kondisi: boolean, pesan: string): void {
  console.log(`  ${kondisi ? "OK  " : "GAGAL"} ${pesan}`);
  if (!kondisi) gagal++;
}

const WALLET = "4ZZW5ePCAsHJdnHHUdgozdvLqYNVnkE9CgrW3iyZdskb";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MINT = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const LAIN = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const BLOK = 1_789_580_565; // detik

/** Bangun balasan getTransaction sintetis: saldo SOL wallet & daftar saldo token pre/post. */
function tx(opsi: {
  solPre?: number; solPost?: number;               // lamport pada akun wallet
  token?: Array<{ mint: string; pre: number; post: number; dec?: number; owner?: string }>;
  err?: unknown; blockTime?: number | null; tanpaWallet?: boolean;
}): TxParsedSol {
  const dec = (v: number, d: number) => String(Math.round(v * 10 ** d));
  const pre: TxParsedSol["meta"] = { preTokenBalances: [], postTokenBalances: [] };
  for (const t of opsi.token ?? []) {
    const d = t.dec ?? 6;
    pre.preTokenBalances!.push({ mint: t.mint, owner: t.owner ?? WALLET, uiTokenAmount: { amount: dec(t.pre, d), decimals: d } });
    pre.postTokenBalances!.push({ mint: t.mint, owner: t.owner ?? WALLET, uiTokenAmount: { amount: dec(t.post, d), decimals: d } });
  }
  return {
    slot: 123, blockTime: opsi.blockTime === undefined ? BLOK : opsi.blockTime,
    meta: { err: opsi.err ?? null, preBalances: [opsi.solPre ?? 0, 0], postBalances: [opsi.solPost ?? 0, 0], ...pre },
    transaction: { message: { accountKeys: opsi.tanpaWallet ? ["lain", "x"] : [{ pubkey: WALLET }, { pubkey: "x" }] } },
  };
}
const SOL = 1e9;

function ujiParser(): void {
  console.log("[1] parser transaksi jsonParsed (sintetis)");

  const beliSol = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 9 * SOL, token: [{ mint: MINT, pre: 0, post: 1_250_000 }] }), WALLET);
  harap(beliSol.jenis === "beli" && beliSol.token === MINT, `beli SOL→token: jenis ${beliSol.jenis} token ${beliSol.token === MINT ? "benar" : beliSol.token}`);
  harap(Math.abs(beliSol.qty - 1_250_000) < 1 && Math.abs(beliSol.solKeluar - 1) < 1e-6, `beli SOL→token: qty ${beliSol.qty} solKeluar ${beliSol.solKeluar.toFixed(4)}`);
  harap(beliSol.waktuBlok === BLOK * 1000, `waktu blok ms = blockTime × 1000 (${beliSol.waktuBlok})`);

  const beliUsdc = bacaTxSolana(tx({ solPre: 5 * SOL, solPost: 5 * SOL - 5_000, token: [{ mint: USDC, pre: 500, post: 200 }, { mint: MINT, pre: 0, post: 900 }] }), WALLET);
  harap(beliUsdc.jenis === "beli" && beliUsdc.token === MINT && Math.abs(beliUsdc.usdcKeluar - 300) < 1e-6, `beli USDC→token: jenis ${beliUsdc.jenis} usdcKeluar ${beliUsdc.usdcKeluar}`);

  const beliWsol = bacaTxSolana(tx({ solPre: 5 * SOL, solPost: 5 * SOL, token: [{ mint: WSOL, pre: 3, post: 1, dec: 9 }, { mint: MINT, pre: 0, post: 50 }] }), WALLET);
  harap(beliWsol.jenis === "beli" && Math.abs(beliWsol.solKeluar - 2) < 1e-6, `beli WSOL (terbungkus) → token: solKeluar ${beliWsol.solKeluar}`);

  const jual = bacaTxSolana(tx({ solPre: 9 * SOL, solPost: 11 * SOL, token: [{ mint: MINT, pre: 1_250_000, post: 0 }] }), WALLET);
  harap(jual.jenis === "jual" && jual.token === MINT && Math.abs(jual.qty - 1_250_000) < 1, `jual token→SOL: jenis ${jual.jenis} qty ${jual.qty}`);

  const transfer = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 10 * SOL - 5_000, token: [{ mint: MINT, pre: 0, post: 1_000_000 }] }), WALLET);
  harap(transfer.jenis === "bukan", `transfer masuk / airdrop (SOL hanya biaya): ${transfer.jenis} — ${transfer.alasan}`);

  const err = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 9 * SOL, token: [{ mint: MINT, pre: 0, post: 100 }], err: { InstructionError: [0, "x"] } }), WALLET);
  harap(err.jenis === "bukan" && err.alasan === "tx gagal", `tx gagal ditolak: ${err.alasan}`);

  const tukarKuotasi = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 9 * SOL, token: [{ mint: USDC, pre: 0, post: 180 }] }), WALLET);
  harap(tukarKuotasi.jenis === "bukan", `SOL→USDC (antar-kuotasi) bukan beli token: ${tukarKuotasi.alasan}`);

  const milikOrangLain = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 9 * SOL, token: [{ mint: MINT, pre: 0, post: 500, owner: "orang-lain" }] }), WALLET);
  harap(milikOrangLain.jenis === "bukan", `token masuk ke akun orang lain tidak dihitung: ${milikOrangLain.alasan}`);

  const duaMint = bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 8 * SOL, token: [{ mint: MINT, pre: 0, post: 100 }, { mint: LAIN, pre: 0, post: 900 }] }), WALLET);
  harap(duaMint.jenis === "beli" && duaMint.token === LAIN, `dua mint masuk → yang terbesar dipilih (${duaMint.token === LAIN ? "benar" : duaMint.token})`);

  harap(bacaTxSolana(null, WALLET).jenis === "bukan", "tx null → bukan (tanpa lempar)");
  harap(bacaTxSolana(tx({ solPre: 10 * SOL, solPost: 9 * SOL, token: [{ mint: MINT, pre: 0, post: 100 }], blockTime: null }), WALLET).waktuBlok === null, "blockTime null → waktuBlok null");
}

function ujiCocokAlert(): void {
  console.log("[2] pencocokan alert copyfomo terhadap waktu blok");
  const blok = 1_789_580_565_000;
  const a1 = cocokkanAlert(blok, [{ pada: blok + 3_000, harga: 0.0012 }, { pada: blok + 400_000, harga: 0.002 }]);
  harap(a1.waktuAlert === blok + 3_000 && a1.deltaMs === 3_000 && a1.hargaAlert === 0.0012, `alert +3 dtk dipilih (delta ${a1.deltaMs} ms)`);
  const a2 = cocokkanAlert(blok, [{ pada: blok - 30_000, harga: 1 }]);
  harap(a2.waktuAlert === blok - 30_000 && a2.deltaMs === -30_000, `alert 30 dtk SEBELUM blok masih dipadankan (jam server ≠ blok)`);
  const a3 = cocokkanAlert(blok, [{ pada: blok - 300_000, harga: 1 }]);
  harap(a3.waktuAlert === null, "alert 5 menit sebelum blok DI LUAR jendela → tidak dipadankan");
  const a4 = cocokkanAlert(blok, [{ pada: blok + 20 * 60_000, harga: 1 }]);
  harap(a4.waktuAlert === null, "alert 20 menit sesudah blok DI LUAR jendela → tidak dipadankan");
  harap(cocokkanAlert(blok, []).waktuAlert === null, "tanpa alert → null");
}

function ujiPencocokDb(): void {
  console.log("[3] cocokkanDeteksiTick pada SQLite in-memory");
  const db = new Database(":memory:");
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const sql = fs.readFileSync(path.join(__dirname, "..", "db", "migrations", "059_cepat_deteksi.sql"), "utf8");
  // pemisahan statement persis seperti db/database.ts::runSqlScript (komentar "--" dibiarkan, SQLite paham)
  for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0)) db.prepare(s).run();
  db.prepare("CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT, harga REAL)").run();
  db.prepare("CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT)").run();
  db.prepare("CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL)").run();

  const now = 1_789_600_000_000;
  const blok = now - 5 * 60_000;
  db.prepare("INSERT INTO tokens (chain, address) VALUES ('solana', ?)").run(MINT);
  const tokenId = (db.prepare("SELECT id FROM tokens").get() as { id: number }).id;
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)").run(tokenId, blok + 60_000, 0.0021);
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, harga) VALUES (?, 'RugDalio', 'beli', 'solana', ?, 0.0018)").run(blok + 4_000, MINT);
  const ins = db.prepare("INSERT INTO cepat_deteksi (chain, wallet, handle, token, tx, waktu_blok, waktu_deteksi) VALUES ('solana', ?, ?, ?, ?, ?, ?)");
  ins.run(WALLET, "rugdalio", MINT, "sig-cocok", blok, blok + 2_000);                        // ada alert
  ins.run(WALLET, "rugdalio", LAIN, "sig-lama", now - 40 * 60_000, now - 40 * 60_000);       // lama, tanpa alert
  ins.run(WALLET, "rugdalio", LAIN, "sig-baru", now - 60_000, now - 60_000);                 // baru, tanpa alert

  // fungsi produksi yang sama, dijalankan terhadap DB in-memory (parameter dbArg)
  const n = cocokkanDeteksiTick(now, db);
  harap(n === 2, `cocokkanDeteksiTick memutuskan 2 baris (1 cocok + 1 kedaluwarsa), dapat ${n}`);
  const g = (tx: string) => db.prepare("SELECT * FROM cepat_deteksi WHERE tx = ?").get(tx) as { waktu_alert: number | null; delta_alert_ms: number | null; harga_alert: number | null; harga_45s: number | null; tanpa_alert: number };
  const cocok = g("sig-cocok");
  harap(cocok.waktu_alert === blok + 4_000 && cocok.delta_alert_ms === 4_000, `deteksi dengan alert: waktu_alert & delta terisi (${cocok.delta_alert_ms} ms)`);
  harap(cocok.harga_alert === 0.0018 && cocok.harga_45s === 0.0021, `harga_alert ${cocok.harga_alert} & harga_45s ${cocok.harga_45s} terisi dari snapshot ≥ blok+45 dtk`);
  harap(g("sig-lama").tanpa_alert === 1 && g("sig-lama").waktu_alert === null, "deteksi > 30 mnt tanpa alert → tanpa_alert = 1 (copyfomo melewatkannya)");
  harap(g("sig-baru").tanpa_alert === 0 && g("sig-baru").waktu_alert === null, "deteksi baru tanpa alert → masih menunggu, belum divonis");
  db.close();
}

ujiParser();
ujiCocokAlert();
ujiPencocokDb();
console.log(gagal === 0 ? "\nSEMUA UJI LULUS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
