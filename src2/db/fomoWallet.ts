import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "./database.js";
import { logger } from "../util/logger.js";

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

// ---------------------------------------------------------------------------
// TINGKAT WALLET (10 Sep 2026, rencana "kandidat wallet mode pantau-saja", docs/RENCANA-RUNNER-ENGINE.md):
//   DIPERCAYA  bukti fomoscan ATAU ≥ 2 bukti kuat ON-CHAIN        → memicu FW/FF, pemetaan handle→wallet kartu, kandidat penilai
//   COCOK      ≥ 3 bukti kuat tetapi < 2 di antaranya on-chain (cocok ukuran saja) → label "cocok ukuran — belum pasti" (3 Okt 2026,
//              reviewer Astra: cocok ukuran/waktu dengan alert bukan bukti kepemilikan). TIDAK dipantau, TIDAK dipetakan ke handle di
//              kartu, TIDAK masuk walletFomoTerpercaya / penilai wallet.
//   KANDIDAT   tepat 1 bukti kuat, tidak diblokir                 → dipantau on-chain TANPA posisi & tanpa notify
//              (handle "KANDIDAT:<handle>" di peta pantau). Beli yang disusul alert copyfomo handle itu ≤ jendelaMenit
//              dengan ukuran 0,7–1,3× = bukti kuat ke-2 → otomatis dipercaya. Beli ≥ minCatatUsd tanpa alert dalam
//              jendela = strike; maksStrike strike → baris dicoret.
//   DIBLOKIR   handle di uji.handleBlokir, wallet di fomoWallet.walletBlokir, pengikut ≥ 2×, atau strike kandidat penuh
//   LEMAH      sisanya (bukti tidak cukup) — tidak dipantau
// ATURAN KEPERCAYAAN KETAT (user 8 Sep 2026 03:40 WIB "pendeteksi walletmu ga boleh salah"; kasus VC18Z: wallet
// frankdegods & Rowdy ternyata bot penyemprot / flipper yang kebetulan beli sebelum alert). Dua jalur saja:
//   1) alamat resmi profil Fomo (fomoscan.sh, diverifikasi on-chain 8 Sep: Binkieee 6/6, inyourwalls 7/7, picadura 4/5)
//   2) minimal DUA bukti on-chain terpisah: struk beli asli, ukuran cocok dengan alert (0,7–1,3×), 0–3 mnt sebelum alert.
// BUKTI KUAT juga mensyaratkan simbol token di bukti == simbol token di alamat itu (tabel tokens) dan alamat itu bukan
// token KUOTA yang pernah dikenali (kv ca_kuota_*). Bedah DB 10 Sep: 14 bukti "onchain" memakai alamat token kuota
// pasangan (BABYBREW→BREW, 7Stock→4Stock 0xd270…, Lily→Max, TEST→Sue) karena copyfomo mencantumkan CA kuota — "beli
// token X" itu palsu, tidak boleh dihitung bukti. Satu kebetulan, jumlah "hits", atau satu kecocokan persis tidak cukup.
// ---------------------------------------------------------------------------
export const PREFIKS_KANDIDAT = "KANDIDAT:";

export interface KonteksBukti {
  /** Simbol token di alamat itu menurut tabel tokens; undefined = token tidak dikenal. */
  simbolToken(chain: string, token: string): string | null | undefined;
  /** Alamat pernah dikenali alertFomo sebagai token kuota pasangan (kv ca_kuota_<alamat>). */
  tokenKuota(token: string): boolean;
}

export interface SaringWallet {
  handleBlokir: Set<string>;
  walletBlokir: Set<string>;
  strikePengikut(chain: string, wallet: string): number;
  strikeKandidat(chain: string, wallet: string): number;
  maksStrike: number;
}

export type TingkatWallet = "dipercaya" | "cocok" | "kandidat" | "diblokir" | "lemah";
/** Label tampilan tingkat (dashboard/teks). */
export const LABEL_TINGKAT: Record<TingkatWallet, string> = {
  dipercaya: "dipercaya", cocok: "cocok ukuran — belum pasti", kandidat: "kandidat", diblokir: "diblokir", lemah: "lemah",
};
export interface PenilaianWallet { tingkat: TingkatWallet; kuat: number; fomoscan: boolean; alasan: string }

export function parseBukti(json: string | null): BuktiWallet[] {
  try { const v = JSON.parse(json ?? "[]") as unknown; return Array.isArray(v) ? (v as BuktiWallet[]) : []; } catch { return []; }
}

/** Simbol sama: persis (tanpa peduli huruf besar) atau sama setelah dibuang tanda baca (mis. "$ZZZ" vs "ZZZ"). */
export function simbolCocok(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = String(a ?? "").trim().toLowerCase();
  const y = String(b ?? "").trim().toLowerCase();
  if (!x || !y) return false;
  if (x === y) return true;
  const p = x.replace(/[^a-z0-9]/g, "");
  const q = y.replace(/[^a-z0-9]/g, "");
  return p.length > 0 && p === q;
}

/** Satu bukti on-chain: kuat atau tidak, dengan alasannya (bukti fomoscan dinilai terpisah). */
export function nilaiBukti(b: BuktiWallet, chain: string, ctx: KonteksBukti): { kuat: boolean; alasan: string } {
  if (b.verifikasi === "fomoscan" || b.verifikasi === "rhtrenches") return { kuat: false, alasan: `resmi (${b.verifikasi})` }; // rhtrenches: 29/29 alamat identik fomoscan (10 Sep 2026)
  // 3 Okt 2026 (boss: "tools sudah banyak tapi semua masih tulisan kandidat"): wallet Fomo menerima token lewat TRANSFER relayer, bukan
  // event Swap → verifikasiBeli selalu gagal. Bukti tanpa verifikasi (cocok-ukuran) tetap dinilai dengan syarat ukuran/waktu/simbol yang
  // sama; pemanggil (nilaiWallet) memberi ≥ 3 bukti seperti ini tingkat "cocok" (cocok ukuran — belum pasti), BUKAN "dipercaya".
  if (b.verifikasi !== "onchain" && b.verifikasi !== undefined) return { kuat: false, alasan: "tanpa verifikasi on-chain" };
  if (!(b.ukuranAlert > 0) || !(b.ukuranTx > 0)) return { kuat: false, alasan: "ukuran tak terbaca" };
  const rasio = b.ukuranTx / b.ukuranAlert;
  if (rasio < 0.7 || rasio > 1.3) return { kuat: false, alasan: `rasio ${rasio.toFixed(2)} di luar 0,7–1,3` };
  const dt = b.alertPada - b.txPada;
  if (dt < 0 || dt > 3 * 60_000) return { kuat: false, alasan: `tx ${(dt / 1000).toFixed(0)} dtk sebelum alert (harus 0–180)` };
  if (ctx.tokenKuota(b.token)) return { kuat: false, alasan: "alamat token kuota pasangan (CA copyfomo salah)" };
  const sim = ctx.simbolToken(chain, b.token);
  if (sim === undefined) return { kuat: false, alasan: "token tidak dikenal di tabel tokens" };
  if (!simbolCocok(b.simbol, sim)) return { kuat: false, alasan: `simbol bukti ${b.simbol ?? "?"} ≠ token ${sim ?? "?"} (CA kuota)` };
  return { kuat: true, alasan: "kuat" };
}

export function nilaiWallet(r: FomoWalletRow, ctx: KonteksBukti, s: SaringWallet): PenilaianWallet {
  const bukti = parseBukti(r.bukti);
  const fomoscan = bukti.some((x) => x.verifikasi === "fomoscan" || x.verifikasi === "rhtrenches");
  const kuatOnchain = bukti.filter((x) => x.verifikasi === "onchain" && nilaiBukti(x, r.chain, ctx).kuat).length;
  const kuatUkuran = bukti.filter((x) => x.verifikasi === undefined && nilaiBukti(x, r.chain, ctx).kuat).length;
  const kuat = kuatOnchain + kuatUkuran;
  const w = r.wallet.toLowerCase();
  if (s.walletBlokir.has(w)) return { tingkat: "diblokir", kuat, fomoscan, alasan: "wallet busuk (fomoWallet.walletBlokir)" };
  if (s.handleBlokir.has(r.handle.toLowerCase())) return { tingkat: "diblokir", kuat, fomoscan, alasan: "handle dibuang user (uji.handleBlokir)" };
  const pengikut = s.strikePengikut(r.chain, w);
  if (pengikut >= 2) return { tingkat: "diblokir", kuat, fomoscan, alasan: `pengikut (beli setelah alert ${pengikut}×)` };
  if (fomoscan) return { tingkat: "dipercaya", kuat, fomoscan, alasan: "alamat resmi profil Fomo (fomoscan)" };
  const strike = s.strikeKandidat(r.chain, w);
  if (strike >= s.maksStrike) return { tingkat: "diblokir", kuat, fomoscan, alasan: `dicoret (${strike} strike kandidat: beli tanpa alert)` };
  if (kuatOnchain >= 2) return { tingkat: "dipercaya", kuat, fomoscan, alasan: `${kuatOnchain} bukti kuat on-chain` };
  // 3 Okt 2026: bukti cocok-ukuran saja (tanpa ≥ 2 bukti on-chain) bukan bukti kepemilikan → "cocok", tidak dipercaya
  if (kuat >= 3) return { tingkat: "cocok", kuat, fomoscan, alasan: `cocok ukuran — belum pasti: ${kuat} bukti (${kuatUkuran} cocok-ukuran ≤3 mnt sebelum alert, ${kuatOnchain} on-chain)` };
  if (kuat === 1) return { tingkat: "kandidat", kuat, fomoscan, alasan: `1 bukti kuat${strike ? `, ${strike} strike` : ""}` };
  return { tingkat: "lemah", kuat, fomoscan, alasan: "tanpa bukti kuat" };
}

export function konteksBuktiDb(): KonteksBukti {
  const st = getDb().prepare("SELECT symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const cache = new Map<string, string | null | undefined>();
  return {
    simbolToken(chain, token) {
      const k = `${chain}:${token.toLowerCase()}`;
      if (!cache.has(k)) cache.set(k, (st.get(chain, token) as { symbol: string | null } | undefined)?.symbol);
      return cache.get(k);
    },
    tokenKuota: (token) => kvGet(`ca_kuota_${token.toLowerCase()}`) !== null,
  };
}

export function saringWalletDb(): SaringWallet {
  const cfg = getConfig();
  return {
    handleBlokir: new Set(cfg.uji.handleBlokir.map((h) => h.toLowerCase())),
    walletBlokir: new Set(cfg.fomoWallet.walletBlokir.map((w) => w.toLowerCase())),
    strikePengikut,
    strikeKandidat,
    maksStrike: cfg.fomoWallet.kandidat.maksStrike,
  };
}

/** Wallet yang cukup terpercaya untuk dipantau & membuka posisi: fomoscan atau ≥ 2 bukti kuat ON-CHAIN (lihat nilaiWallet; tingkat "cocok"
 *  tidak ikut). minHits tidak dipakai lagi. */
export function walletFomoTerpercaya(chain: string, minHits: number): FomoWalletRow[] {
  void minHits;
  const rows = getDb().prepare("SELECT * FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[];
  const ctx = konteksBuktiDb();
  const s = saringWalletDb();
  return rows.filter((r) => nilaiWallet(r, ctx, s).tingkat === "dipercaya");
}

/**
 * Wallet KANDIDAT (tepat 1 bukti kuat) untuk dipantau tanpa posisi. Urutan prioritas di bawah batas maksPerChain:
 * handle yang BELUM punya alamat resmi (fomoscan) di chain ini dulu — alert handle yang sudah punya alamat resmi berasal
 * dari alamat itu, wallet kedua kemungkinan besar kebetulan — lalu yang paling baru terlihat. Wallet yang sudah dipercaya
 * lewat handle lain tidak diulang. Baris lebih tua dari umurMaksHari dibiarkan (tidak dipantau, tidak dihapus).
 */
export function walletFomoKandidat(chain: string): FomoWalletRow[] {
  const cfg = getConfig().fomoWallet.kandidat;
  if (!cfg.aktif || cfg.maksPerChain <= 0) return [];
  const rows = getDb().prepare("SELECT * FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[];
  return pilihKandidat(rows, konteksBuktiDb(), saringWalletDb(), cfg);
}

/** Pemilihan murni (tanpa DB) dari baris satu chain — dipakai walletFomoKandidat dan alat/kandidat-wallet.ts --dump. */
export function pilihKandidat(rows: FomoWalletRow[], ctx: KonteksBukti, s: SaringWallet, cfg: { maksPerChain: number; umurMaksHari: number }, now = Date.now()): FomoWalletRow[] {
  const nilai = new Map(rows.map((r) => [r.id, nilaiWallet(r, ctx, s)]));
  const dipercaya = new Set(rows.filter((r) => nilai.get(r.id)!.tingkat === "dipercaya").map((r) => r.wallet.toLowerCase()));
  const punyaResmi = new Set(rows.filter((r) => nilai.get(r.id)!.fomoscan).map((r) => r.handle.toLowerCase()));
  const batasUmur = now - cfg.umurMaksHari * 864e5;
  return rows
    .filter((r) => nilai.get(r.id)!.tingkat === "kandidat" && r.last_seen >= batasUmur && !dipercaya.has(r.wallet.toLowerCase()))
    .sort((a, b) => (punyaResmi.has(a.handle.toLowerCase()) ? 1 : 0) - (punyaResmi.has(b.handle.toLowerCase()) ? 1 : 0) || b.last_seen - a.last_seen)
    .slice(0, cfg.maksPerChain);
}

export function catatStrikeKandidat(chain: string, wallet: string): number {
  const k = `fw_kandidat_strike_${chain}_${wallet.toLowerCase()}`;
  const n = Number(kvGet(k) ?? 0) + 1;
  kvSet(k, String(n));
  return n;
}

export function strikeKandidat(chain: string, wallet: string): number {
  return Number(kvGet(`fw_kandidat_strike_${chain}_${wallet.toLowerCase()}`) ?? 0);
}

/** Coret kandidat: hapus baris fomo_wallet (chain, wallet) tingkat kandidat/lemah; jejaknya disimpan di kv untuk /alat. Tingkat "dipercaya"
 *  dan "cocok" (≥ 3 bukti cocok-ukuran — dulu "dipercaya", terlindung) TIDAK dihapus (3 Okt 2026, temuan peninjau). */
export function coretKandidat(chain: string, wallet: string, strike: number): string[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM fomo_wallet WHERE chain = ? AND lower(wallet) = lower(?)").all(chain, wallet) as FomoWalletRow[];
  const ctx = konteksBuktiDb();
  const s = saringWalletDb();
  const dihapus: string[] = [];
  for (const r of rows) {
    const tingkat = nilaiWallet(r, ctx, s).tingkat;
    if (tingkat === "dipercaya" || tingkat === "cocok") continue;
    db.prepare("DELETE FROM fomo_wallet WHERE id = ?").run(r.id);
    dihapus.push(r.handle);
  }
  kvSet(`fw_kandidat_dicoret_${chain}_${wallet.toLowerCase()}`, JSON.stringify({ pada: Date.now(), handles: dihapus, strike }));
  return dihapus;
}

export interface HasilCocokKandidat { wallet: string; unggulMs: number; rasio: number | null; buktiBaru: boolean; kuat: number; dipercaya: boolean }

/**
 * Alert copyfomo `handle` BELI `ca` datang → cari beli wallet KANDIDAT handle itu (tx dicatat pemantau dengan handle
 * "KANDIDAT:…", token sama, ≤ jendelaMenit sebelum alert, belum dipasangkan). Ukuran 0,7–1,3× → bukti kuat baru
 * (verifikasi "onchain"); genap 2 bukti kuat → wallet otomatis dipercaya (pemanggil yang mengirim notifikasi).
 * Pencocokan lewat wallet, bukan teks handle di tx: satu wallet bisa jadi kandidat dua handle sekaligus.
 */
export function cocokkanAlertKandidat(chain: string, handle: string, ca: string, simbol: string | null, ukuranAlert: number, alertPada: number): HasilCocokKandidat | null {
  const cfg = getConfig().fomoWallet.kandidat;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT t.id, t.ts, t.wallet, t.usd FROM fomo_wallet_tx t
       JOIN fomo_wallet w ON w.chain = t.chain AND lower(w.wallet) = lower(t.wallet) AND lower(w.handle) = lower(?)
       WHERE t.chain = ? AND t.handle LIKE '${PREFIKS_KANDIDAT}%' AND lower(t.token_address) = lower(?) AND t.verifikasi = 'beli'
         AND t.alert_pada IS NULL AND t.ts BETWEEN ? AND ? ORDER BY t.ts ASC LIMIT 1`,
    )
    .get(handle, chain, ca, alertPada - cfg.jendelaMenit * 60_000, alertPada) as { id: number; ts: number; wallet: string; usd: number | null } | undefined;
  if (!row) return null;
  db.prepare("UPDATE fomo_wallet_tx SET alert_pada = ? WHERE id = ?").run(alertPada, row.id);
  const rasio = row.usd && row.usd > 0 && ukuranAlert > 0 ? row.usd / ukuranAlert : null;
  const ctx = konteksBuktiDb();
  const s = saringWalletDb();
  const baca = () => db.prepare("SELECT * FROM fomo_wallet WHERE chain = ? AND lower(wallet) = lower(?) AND lower(handle) = lower(?)").get(chain, row.wallet, handle) as FomoWalletRow | undefined;
  const sebelum = baca();
  const kuatSebelum = sebelum ? nilaiWallet(sebelum, ctx, s).kuat : 0;
  if (rasio !== null && rasio >= 0.7 && rasio <= 1.3) {
    catatWalletFomo(handle, chain, row.wallet, { token: ca, simbol, alertPada, txPada: row.ts, ukuranAlert, ukuranTx: row.usd!, verifikasi: "onchain" });
  }
  const sesudah = baca();
  const nilai = sesudah ? nilaiWallet(sesudah, ctx, s) : null;
  const kuat = nilai?.kuat ?? kuatSebelum;
  return { wallet: row.wallet, unggulMs: alertPada - row.ts, rasio, buktiBaru: kuat > kuatSebelum, kuat, dipercaya: nilai?.tingkat === "dipercaya" };
}

export interface HasilNilaiKandidat { chain: string; wallet: string; handles: string[]; token: string; simbol: string | null; usd: number | null; hasil: "alert" | "strike" | "dicoret" | "kecil" | "tak terbaca"; strike: number }

/**
 * Pukulan (strike): beli kandidat yang sudah lewat jendelaMenit tanpa alert copyfomo handle-nya (cek kol_alert dengan CA
 * sama ATAU simbol sama — copyfomo kadang mencantumkan CA kuota). Beli < minCatatUsd tidak dinilai (copyfomo tidak
 * mengirim alert < $250, jadi ketiadaan alert bukan bukti apa-apa); ukuran tak terbaca juga dilewati. Tiap tx dinilai sekali.
 */
export function nilaiKandidatTertunda(now = Date.now()): HasilNilaiKandidat[] {
  const cfgFw = getConfig().fomoWallet;
  const cfg = cfgFw.kandidat;
  const jendela = cfg.jendelaMenit * 60_000;
  const db = getDb();
  const txs = db
    .prepare(`SELECT id, chain, wallet, token_address, ts, usd FROM fomo_wallet_tx WHERE handle LIKE '${PREFIKS_KANDIDAT}%' AND verifikasi = 'beli' AND alert_pada IS NULL AND ts <= ? AND ts > ? ORDER BY ts`)
    .all(now - jendela, now - 6 * 3600e3) as Array<{ id: number; chain: string; wallet: string; token_address: string; ts: number; usd: number | null }>;
  const ctx = konteksBuktiDb();
  const hasil: HasilNilaiKandidat[] = [];
  for (const t of txs) {
    const k = `fw_kandidat_dinilai_${t.id}`;
    if (kvGet(k) !== null) continue;
    kvSet(k, String(now));
    const handles = (db.prepare("SELECT handle FROM fomo_wallet WHERE chain = ? AND lower(wallet) = lower(?)").all(t.chain, t.wallet) as Array<{ handle: string }>).map((r) => r.handle.toLowerCase());
    if (handles.length === 0) continue; // baris kandidat sudah tidak ada
    const simbol = ctx.simbolToken(t.chain, t.token_address) ?? null;
    const alert = db
      .prepare(
        `SELECT pada FROM kol_alert WHERE chain = ? AND arah = 'beli' AND lower(handle) IN (${handles.map(() => "?").join(",")})
         AND pada BETWEEN ? AND ? AND (lower(ca) = lower(?) OR (? != '' AND lower(symbol) = lower(?))) ORDER BY pada LIMIT 1`,
      )
      .get(t.chain, ...handles, t.ts, t.ts + jendela, t.token_address, simbol ?? "", simbol ?? "") as { pada: number } | undefined;
    const dasar = { chain: t.chain, wallet: t.wallet, handles, token: t.token_address, simbol, usd: t.usd, strike: strikeKandidat(t.chain, t.wallet) };
    if (alert) {
      db.prepare("UPDATE fomo_wallet_tx SET alert_pada = ? WHERE id = ?").run(alert.pada, t.id);
      hasil.push({ ...dasar, hasil: "alert" });
      continue;
    }
    if (t.usd === null) { hasil.push({ ...dasar, hasil: "tak terbaca" }); continue; }
    if (t.usd < cfgFw.minCatatUsd) { hasil.push({ ...dasar, hasil: "kecil" }); continue; }
    const n = catatStrikeKandidat(t.chain, t.wallet);
    if (n >= cfg.maksStrike) {
      const dihapus = coretKandidat(t.chain, t.wallet, n);
      logger.info(`FW kandidat DICORET ${t.wallet.slice(0, 10)}… (${t.chain}, ${dihapus.join("/") || handles.join("/")}): ${n} strike — beli ${simbol ?? t.token_address.slice(0, 10)} $${Math.round(t.usd)} tanpa alert copyfomo`);
      hasil.push({ ...dasar, hasil: "dicoret", strike: n });
    } else {
      logger.info(`FW kandidat strike ${n}/${cfg.maksStrike} ${t.wallet.slice(0, 10)}… (${t.chain}, ${handles.join("/")}): beli ${simbol ?? t.token_address.slice(0, 10)} $${Math.round(t.usd)} tanpa alert copyfomo dalam ${cfg.jendelaMenit} mnt`);
      hasil.push({ ...dasar, hasil: "strike", strike: n });
    }
  }
  return hasil;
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
