// UJI SIMULASI kandidat wallet (mode pantau-saja) terhadap DB LOKAL data/hunter.db (BUKAN server): menyisipkan baris
// sintetis dengan awalan "UJIKW", menjalankan cocokkanAlertKandidat / nilaiKandidatTertunda / walletFomoKandidat,
// lalu membersihkan jejaknya. Tanpa RPC, tanpa jaringan.
//   npx tsx src2/alat/uji-kandidat-wallet.ts
import { loadConfig } from "../config.js";
import { getDb, kvDel, kvSet } from "../db/database.js";
import {
  cocokkanAlertKandidat, konteksBuktiDb, nilaiKandidatTertunda, nilaiWallet, saringWalletDb, walletFomoKandidat, walletFomoTerpercaya,
  LABEL_TINGKAT, PREFIKS_KANDIDAT, type FomoWalletRow,
} from "../db/fomoWallet.js";

const cfg = loadConfig();
const db = getDb();
const chain = "bsc";
const H = "UJIKW_trader";
const W1 = "0x1111111111111111111111111111111111111111"; // kandidat → jadi dipercaya lewat alert
const W2 = "0x2222222222222222222222222222222222222222"; // kandidat → 3 strike → dicoret
const W3 = "0x3333333333333333333333333333333333333333"; // bukti tercemar (simbol ≠ tabel tokens) → lemah
const W4 = "0x4444444444444444444444444444444444444444"; // bukti di alamat token kuota → lemah
const TA = "0xaaaa000000000000000000000000000000000001", TB = "0xbbbb000000000000000000000000000000000002", TC = "0xcccc000000000000000000000000000000000003";
const TKUOTA = "0xd270d4e1ec6e6e0d28c0ecb8be966ec75997ffff"; // 4Stock (contoh nyata token kuota)
let gagal = 0;
const cek = (nama: string, ok: boolean, info = "") => { console.log(`${ok ? "OK  " : "GAGAL"} ${nama}${info ? ` — ${info}` : ""}`); if (!ok) gagal++; };

function bersihkan(): void {
  db.prepare("DELETE FROM fomo_wallet WHERE handle LIKE 'UJIKW%'").run();
  db.prepare("DELETE FROM fomo_wallet_tx WHERE tx_hash LIKE 'ujikw%'").run();
  db.prepare("DELETE FROM kol_alert WHERE handle LIKE 'UJIKW%'").run();
  db.prepare("DELETE FROM tokens WHERE symbol LIKE 'UJIKW%'").run();
  db.prepare("DELETE FROM kv WHERE key LIKE 'fw_kandidat_%' AND (key LIKE '%1111111111%' OR key LIKE '%2222222222%' OR key LIKE '%3333333333%' OR key LIKE '%4444444444%')").run();
  db.prepare("DELETE FROM kv WHERE key LIKE 'fw_kandidat_dinilai_%'").run();
  kvDel(`ca_kuota_${TKUOTA}`);
}

try {
  bersihkan();
  const now = Date.now();
  const token = (addr: string, sym: string) => db.prepare("INSERT INTO tokens (chain, address, symbol, name, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(chain, addr, sym, sym, now, now);
  token(TA, "UJIKW_A"); token(TB, "UJIKW_B"); token(TC, "UJIKW_C");
  token(TKUOTA, "UJIKW_4Stock");
  kvSet(`ca_kuota_${TKUOTA}`, String(now));
  const bukti = (tok: string, sim: string, rasio = 1, dtDtk = 30) => JSON.stringify([{ token: tok, simbol: sim, alertPada: now - 3600e3, txPada: now - 3600e3 - dtDtk * 1000, ukuranAlert: 1000, ukuranTx: 1000 * rasio, verifikasi: "onchain" }]);
  const baris = (w: string, b: string) => db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)").run(H, chain, w, b, now - 3600e3, now - 3600e3);
  baris(W1, bukti(TA, "UJIKW_A"));
  baris(W2, bukti(TB, "UJIKW_B"));
  baris(W3, bukti(TC, "UJIKW_X")); // simbol bukti ≠ simbol token di alamat itu
  baris(W4, bukti(TKUOTA, "UJIKW_4Stock")); // simbol sama, tapi alamat token kuota

  // 1. Tingkat wallet
  const ctx = konteksBuktiDb(); const s = saringWalletDb();
  const nilai = (w: string) => nilaiWallet(db.prepare("SELECT * FROM fomo_wallet WHERE chain = ? AND wallet = ?").get(chain, w) as FomoWalletRow, ctx, s);
  cek("W1 = kandidat", nilai(W1).tingkat === "kandidat", nilai(W1).alasan);
  cek("W3 simbol tercemar = lemah", nilai(W3).tingkat === "lemah", nilai(W3).alasan);
  cek("W4 alamat token kuota = lemah", nilai(W4).tingkat === "lemah", nilai(W4).alasan);
  const kand = walletFomoKandidat(chain).map((r) => r.wallet);
  cek("walletFomoKandidat memuat W1 & W2 saja", kand.includes(W1) && kand.includes(W2) && !kand.includes(W3) && !kand.includes(W4), kand.filter((w) => w.startsWith("0x1") || w.startsWith("0x2") || w.startsWith("0x3") || w.startsWith("0x4")).join(","));
  cek("walletFomoTerpercaya belum memuat W1", !walletFomoTerpercaya(chain, 2).some((r) => r.wallet === W1));

  // 2. Alert ≤ 5 mnt setelah beli kandidat, ukuran cocok → bukti ke-2 → dipercaya
  const tx = (w: string, tok: string, hash: string, ts: number, usd: number | null) => db.prepare("INSERT INTO fomo_wallet_tx (chain, wallet, handle, token_address, tx_hash, block, ts, usd, verifikasi) VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'beli')").run(chain, w, PREFIKS_KANDIDAT + H, tok, hash, ts, usd);
  tx(W1, TB, "ujikw_1", now - 90_000, 950);
  const k1 = cocokkanAlertKandidat(chain, H, TB, "UJIKW_B", 1000, now);
  cek("alert cocok → bukti baru & dipercaya", !!k1 && k1.buktiBaru && k1.dipercaya && k1.kuat === 2, JSON.stringify(k1));
  cek("W1 kini dipercaya (walletFomoTerpercaya)", walletFomoTerpercaya(chain, 2).some((r) => r.wallet === W1));
  cek("W1 tidak lagi kandidat", !walletFomoKandidat(chain).some((r) => r.wallet === W1));
  cek("alert kedua untuk tx yang sama tidak dipasangkan lagi", cocokkanAlertKandidat(chain, H, TB, "UJIKW_B", 1000, now) === null);

  // 3. Ukuran tidak cocok → dipasangkan tanpa bukti
  tx(W2, TA, "ujikw_2", now - 60_000, 100);
  const k2 = cocokkanAlertKandidat(chain, H, TA, "UJIKW_A", 1000, now);
  cek("rasio 0,10 → bukan bukti", !!k2 && !k2.buktiBaru && !k2.dipercaya, JSON.stringify(k2));

  // 4. Strike: beli ≥ minCatatUsd tanpa alert dalam jendela; beli kecil & tak terbaca dilewati; alert lewat simbol (CA kuota) dikenali
  const jendela = cfg.fomoWallet.kandidat.jendelaMenit * 60_000;
  tx(W2, TC, "ujikw_3", now - jendela - 60_000, 600); // tanpa alert → strike 1
  tx(W2, TA, "ujikw_4", now - jendela - 60_000, 50); // kecil → dilewati
  tx(W2, TA, "ujikw_5", now - jendela - 60_000, null); // tak terbaca → dilewati
  tx(W2, TB, "ujikw_6", now - jendela - 60_000, 600); // alert dengan CA lain tapi simbol sama → "alert", bukan strike
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd) VALUES (?, ?, 'beli', 'UJIKW_B', ?, ?, 600)").run(now - jendela - 30_000, H, chain, TKUOTA);
  const h1 = nilaiKandidatTertunda(now);
  const hasil = (hash: string) => h1.find((x) => x.token === (hash === "3" ? TC : hash === "6" ? TB : TA) && x.wallet === W2);
  cek("tx3 tanpa alert → strike 1", hasil("3")?.hasil === "strike" && hasil("3")?.strike === 1, JSON.stringify(h1.map((x) => [x.token.slice(0, 6), x.hasil, x.strike])));
  cek("tx6 alert lewat simbol → alert", hasil("6")?.hasil === "alert");
  cek("kecil & tak terbaca dilewati", h1.filter((x) => x.wallet === W2 && (x.hasil === "kecil" || x.hasil === "tak terbaca")).length === 2);
  cek("penilaian ulang tidak menggandakan strike", nilaiKandidatTertunda(now).length === 0);
  tx(W2, TC, "ujikw_7", now - jendela - 50_000, 600);
  const h2 = nilaiKandidatTertunda(now);
  cek("strike 2", h2[0]?.hasil === "strike" && h2[0]?.strike === 2, JSON.stringify(h2));
  tx(W2, TC, "ujikw_8", now - jendela - 40_000, 600);
  const h3 = nilaiKandidatTertunda(now);
  cek("strike 3 → dicoret", h3[0]?.hasil === "dicoret" && h3[0]?.strike === 3, JSON.stringify(h3));
  cek("baris W2 terhapus", db.prepare("SELECT COUNT(*) n FROM fomo_wallet WHERE wallet = ?").get(W2) !== undefined && (db.prepare("SELECT COUNT(*) n FROM fomo_wallet WHERE wallet = ?").get(W2) as { n: number }).n === 0);
  cek("W2 tidak muncul lagi di kandidat", !walletFomoKandidat(chain).some((r) => r.wallet === W2));
  // Dipetakan ulang oleh penemu wallet → tetap diblokir karena strike sudah penuh
  baris(W2, bukti(TA, "UJIKW_A"));
  cek("W2 dipetakan ulang → tetap diblokir", nilai(W2).tingkat === "diblokir", nilai(W2).alasan);
} finally {
  bersihkan();
}
// 3 Okt 2026 (reviewer Astra): bukti cocok-ukuran saja (tanpa ≥ 2 on-chain) → tingkat "cocok", BUKAN dipercaya (murni, tanpa DB)
{
  const ctxP = { simbolToken: () => "COC", tokenKuota: () => false };
  const sP = { handleBlokir: new Set<string>(), walletBlokir: new Set<string>(), strikePengikut: () => 0, strikeKandidat: () => 0, maksStrike: 3 };
  const b = (i: number, verifikasi?: string) => ({ token: `0xt${i}`, simbol: "COC", alertPada: 1_000_000 + i * 1000 + 60_000, txPada: 1_000_000 + i * 1000, ukuranAlert: 100, ukuranTx: 100, ...(verifikasi ? { verifikasi } : {}) });
  const row = (bukti: unknown[]): FomoWalletRow => ({ id: 1, handle: "h", chain: "bsc", wallet: "0xw", hits: bukti.length, bukti: JSON.stringify(bukti), first_seen: 0, last_seen: 0 });
  const c3 = nilaiWallet(row([b(1), b(2), b(3)]), ctxP, sP);
  cek("3 bukti cocok-ukuran saja → tingkat 'cocok' (label 'cocok ukuran — belum pasti'), bukan dipercaya", c3.tingkat === "cocok" && LABEL_TINGKAT[c3.tingkat] === "cocok ukuran — belum pasti", c3.alasan);
  cek("1 cocok-ukuran + 2 on-chain → dipercaya", nilaiWallet(row([b(1), b(2, "onchain"), b(3, "onchain")]), ctxP, sP).tingkat === "dipercaya");
  cek("bukti fomoscan → dipercaya", nilaiWallet(row([{ ...b(1), verifikasi: "fomoscan" }]), ctxP, sP).tingkat === "dipercaya");
}
console.log(gagal ? `\n${gagal} uji GAGAL` : "\nSemua uji lolos.");
process.exit(gagal ? 1 : 0);
