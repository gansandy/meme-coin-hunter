import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "./database.js";

// Repo varian FW: wallet asli trader copyfomo (hasil pencocokan alert ↔ transaksi) + transaksi
// yang terdeteksi langsung di chain.

export interface FomoWalletRow {
  id: number;
  handle: string;
  chain: string;
  wallet: string;
  hits: number;
  bukti: string | null;
  first_seen: number;
  last_seen: number;
}

export interface BuktiWallet {
  token: string;
  simbol: string | null;
  alertPada: number;
  txPada: number;
  ukuranAlert: number;
  ukuranTx: number;
  tags?: string[];
  verifikasi?: string; // "onchain" = tx belinya ditemukan & lolos verifikasiBeli (dibayar wallet itu, lewat swap)
}

export function catatWalletFomo(handle: string, chain: string, wallet: string, bukti: BuktiWallet): FomoWalletRow {
  const db = getDb();
  const ada = db.prepare("SELECT * FROM fomo_wallet WHERE handle = ? AND chain = ? AND lower(wallet) = lower(?)").get(handle, chain, wallet) as FomoWalletRow | undefined;
  const now = Date.now();
  if (ada) {
    const lama = JSON.parse(ada.bukti ?? "[]") as BuktiWallet[];
    const sudah = lama.some((b) => b.token.toLowerCase() === bukti.token.toLowerCase());
    if (!sudah) lama.push(bukti);
    db.prepare("UPDATE fomo_wallet SET hits = ?, bukti = ?, last_seen = ? WHERE id = ?").run(lama.length, JSON.stringify(lama.slice(-10)), now, ada.id);
    return db.prepare("SELECT * FROM fomo_wallet WHERE id = ?").get(ada.id) as FomoWalletRow;
  }
  db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)").run(handle, chain, wallet, JSON.stringify([bukti]), now, now);
  return db.prepare("SELECT * FROM fomo_wallet WHERE handle = ? AND chain = ? AND lower(wallet) = lower(?)").get(handle, chain, wallet) as FomoWalletRow;
}

/** Wallet yang cukup terpercaya untuk dipantau: tx beli terverifikasi on-chain, ≥ minHits token berbeda, atau 1 bukti yang sangat pas. */
export function walletFomoTerpercaya(chain: string, minHits: number): FomoWalletRow[] {
  const rows = getDb().prepare("SELECT * FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[];
  const blokir = new Set(getConfig().uji.handleBlokir.map((h) => h.toLowerCase()));
  const blokirWallet = new Set(getConfig().fomoWallet.walletBlokir.map((w) => w.toLowerCase()));
  return rows.filter((r) => {
    if (blokirWallet.has(r.wallet.toLowerCase())) return false; // wallet busuk (fomoWallet.walletBlokir)
    if (blokir.has(r.handle.toLowerCase())) return false; // handle dibuang user → walletnya tidak dipantau
    if (strikePengikut(chain, r.wallet) >= 2) return false; // terbukti beli setelah alert ≥2× → pengikut
    const bukti = JSON.parse(r.bukti ?? "[]") as BuktiWallet[];
    // ATURAN KEPERCAYAAN KETAT (user 8 Sep 2026 03:40 WIB "pendeteksi walletmu ga boleh salah"; kasus VC18Z: wallet
    // frankdegods & Rowdy ternyata bot penyemprot / flipper yang kebetulan beli sebelum alert). Dua jalur saja:
    //   1) alamat resmi profil Fomo (fomoscan.sh, diverifikasi on-chain 8 Sep: Binkieee 6/6, inyourwalls 7/7, picadura 4/5)
    //   2) minimal DUA bukti on-chain terpisah: struk beli asli, ukuran cocok dengan alert (0,7–1,3×), 0–3 mnt sebelum alert.
    // Satu kebetulan, jumlah "hits", atau satu kecocokan persis tidak lagi cukup. minHits tetap diterima sebagai parameter
    // agar pemanggil tidak berubah, tapi tidak dipakai.
    void minHits;
    if (bukti.some((x) => x.verifikasi === "fomoscan")) return true;
    const kuat = bukti.filter((x) => {
      if (x.verifikasi !== "onchain" || !(x.ukuranAlert > 0) || !(x.ukuranTx > 0)) return false;
      const rasio = x.ukuranTx / x.ukuranAlert;
      const dt = x.alertPada - x.txPada;
      return rasio >= 0.7 && rasio <= 1.3 && dt >= 0 && dt <= 3 * 60_000;
    }).length;
    return kuat >= 2;
  });
}

export function listWalletFomo(): FomoWalletRow[] {
  return getDb().prepare("SELECT * FROM fomo_wallet ORDER BY hits DESC, last_seen DESC").all() as FomoWalletRow[];
}

export function catatTxFomo(t: {
  chain: string; wallet: string; handle: string | null; tokenAddress: string; txHash: string; block: number | null; ts: number;
  usd: number | null; payer?: string | null; verifikasi?: string | null; hargaEfektif?: number | null;
}): boolean {
  try {
    getDb()
      .prepare("INSERT INTO fomo_wallet_tx (chain, wallet, handle, token_address, tx_hash, block, ts, usd, payer, verifikasi, harga_efektif) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(t.chain, t.wallet, t.handle, t.tokenAddress, t.txHash, t.block, t.ts, t.usd, t.payer ?? null, t.verifikasi ?? null, t.hargaEfektif ?? null);
    return true;
  } catch {
    return false; // tx sudah tercatat
  }
}

export function setPosisiTxFomo(txHash: string, posisiId: number): void {
  getDb().prepare("UPDATE fomo_wallet_tx SET posisi_id = ? WHERE tx_hash = ?").run(posisiId, txHash);
}

/** Alert copyfomo datang belakangan → catat kapan, untuk mengukur berapa detik kita mendahului. Hanya tx yang lolos verifikasi beli. */
export function tandaiAlertTxFomo(chain: string, handle: string, tokenAddress: string, alertPada: number): { unggulMs: number; wallet: string; usd: number | null } | null {
  const db = getDb();
  const row = db
    .prepare("SELECT id, ts, wallet, usd FROM fomo_wallet_tx WHERE chain = ? AND lower(handle) = lower(?) AND lower(token_address) = lower(?) AND alert_pada IS NULL AND (verifikasi IS NULL OR verifikasi = 'beli') AND ts > ? ORDER BY ts ASC LIMIT 1")
    .get(chain, handle, tokenAddress, alertPada - 60 * 60_000) as { id: number; ts: number; wallet: string; usd: number | null } | undefined;
  if (!row) return null;
  db.prepare("UPDATE fomo_wallet_tx SET alert_pada = ? WHERE id = ?").run(alertPada, row.id);
  return { unggulMs: alertPada - row.ts, wallet: row.wallet, usd: row.usd };
}

/** Wallet yang belinya justru SETELAH alert copyfomo = pengikut trader, bukan trader itu sendiri. */
export function catatStrikePengikut(chain: string, wallet: string): number {
  const k = `fw_pengikut_${chain}_${wallet.toLowerCase()}`;
  const n = Number(kvGet(k) ?? 0) + 1;
  kvSet(k, String(n));
  return n;
}

export function strikePengikut(chain: string, wallet: string): number {
  return Number(kvGet(`fw_pengikut_${chain}_${wallet.toLowerCase()}`) ?? 0);
}

// ---------------------------------------------------------------------------
// Kontrak settlement tepercaya: aplikasi Robinhood (kustodial) / Fomo mengeksekusi swap lewat operator
// lalu mengirim token ke wallet trader — tx.from bukan wallet. Kontrak tujuan tx (tx.to) yang terbukti
// ≥ 2× disusul alert copyfomo untuk trader+token yang sama dipercaya sebagai settlement.
// Seed 5 Sep 2026: 0xccc88a9d… (Robinhood; FartmanSacks $SHROOM, alert copyfomo 2 dtk sebelum deteksi).
// ---------------------------------------------------------------------------
export function daftarSettlement(chain: string): string[] {
  try { return (JSON.parse(kvGet(`fw_settlement_${chain}`) ?? "[]") as string[]).map((a) => a.toLowerCase()); } catch { return []; }
}

export function settlementDipercaya(chain: string, alamat: string): boolean {
  return daftarSettlement(chain).includes(alamat.toLowerCase());
}

/** Alert copyfomo menyusul transfer yang ditolak karena "dibayar pihak lain" → pelajari kontrak settlement-nya. */
export function pelajariSettlement(chain: string, handle: string, tokenAddress: string, alertPada: number): { alamat: string; hit: number; dipercaya: boolean } | null {
  const row = getDb()
    .prepare("SELECT id, verifikasi FROM fomo_wallet_tx WHERE chain = ? AND lower(handle) = lower(?) AND lower(token_address) = lower(?) AND verifikasi LIKE 'dibayar pihak lain%' AND alert_pada IS NULL AND ts BETWEEN ? AND ? ORDER BY ts LIMIT 1")
    .get(chain, handle, tokenAddress, alertPada - 5 * 60_000, alertPada + 5 * 60_000) as { id: number; verifikasi: string } | undefined;
  if (!row) return null;
  const m = row.verifikasi.match(/→ (0x[0-9a-f]{40})/i);
  if (!m) return null;
  getDb().prepare("UPDATE fomo_wallet_tx SET alert_pada = ? WHERE id = ?").run(alertPada, row.id);
  const alamat = m[1]!.toLowerCase();
  const k = `fw_settlement_hit_${chain}_${alamat}`;
  const hit = Number(kvGet(k) ?? 0) + 1;
  kvSet(k, String(hit));
  const daftar = daftarSettlement(chain);
  const dipercaya = hit >= 2 || daftar.includes(alamat);
  if (dipercaya && !daftar.includes(alamat)) kvSet(`fw_settlement_${chain}`, JSON.stringify([...daftar, alamat]));
  return { alamat, hit, dipercaya };
}

export function statistikVerifikasi(jam: number): Array<{ verifikasi: string; n: number }> {
  return getDb()
    .prepare("SELECT coalesce(verifikasi, '?') AS verifikasi, count(*) AS n FROM fomo_wallet_tx WHERE ts > ? GROUP BY 1 ORDER BY 2 DESC")
    .all(Date.now() - jam * 3600e3) as Array<{ verifikasi: string; n: number }>;
}

export function statistikKeunggulan(jam: number): { n: number; rataDetik: number; medianDetik: number; nBelumAlert: number } {
  const rows = getDb()
    .prepare("SELECT ts, alert_pada FROM fomo_wallet_tx WHERE ts > ? AND (verifikasi IS NULL OR verifikasi = 'beli')")
    .all(Date.now() - jam * 3600e3) as Array<{ ts: number; alert_pada: number | null }>;
  const d = rows.filter((r) => r.alert_pada !== null).map((r) => (r.alert_pada! - r.ts) / 1000).sort((a, b) => a - b);
  return { n: d.length, rataDetik: d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0, medianDetik: d.length ? d[Math.floor(d.length / 2)]! : 0, nBelumAlert: rows.length - d.length };
}
