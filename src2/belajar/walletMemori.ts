import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { nilaiWallet, type FomoWalletRow, type KonteksBukti, type SaringWallet } from "../db/fomoWallet.js";
import { normalizeAddress } from "../db/repos.js";

const cacheRhIdentitas = new WeakMap<object, { idAkhir: number; hitung: Map<string, { chain: string; handle: string; wallet: string; n: number }> }>(); // per koneksi DB, bertambah (inkremental)
import { logger } from "../util/logger.js";

// ============================================================================================================
// WALLET MEMORY (rencana cari-runner §6, ditulis 10 Sep 2026). DB SAJA — tanpa RPC, tanpa GMGN, tanpa HTTP.
//
// Tiga lapis:
//   1) wallet_token  — deret per chain × wallet × CA: kapan masuk (beli pertama), di harga/mcap berapa, berapa menit
//      setelah pair lahir, berapa kali beli/jual, sudah keluar atau masih pegang. Diisi dari TUJUH sumber dengan
//      kursor kv wm_kursor_<sumber> (maks batasBaris baris per panggilan) dan PRIORITAS sumber saat wallet+token yang
//      sama muncul di beberapa sumber: rh_tape (tape Robinhood, harga & mcap per fill) > fomo_tx (transfer masuk
//      terverifikasi 'beli') > kol_alert (alert copyfomo: harga, mcap, umur) > kolfomo (kol_fomo_events Solana) > gmgn
//      (wallet_play: pegang_sejak/avg_cost) > wb_tape (whobought Solana; harga dari snapshot ±10 mnt, tanpa harga →
//      status 'tanpa harga') > mikro (mikro_wallet; harga dari mikro_token/snapshot terdekat first_ts).
//      Tiap sumber menyimpan jejaknya sendiri di sumber_json; kolom kanonik (masuk_ts, harga_masuk, n_beli, …) selalu
//      dirakit ulang dari sumber berperingkat terbaik (rakitKanonik) — jadi rh_tape tidak pernah dikalahkan mikro,
//      dan hitungan beli tidak dobel bila satu tx terlihat di dua sumber.
//      IDENTITAS GANDA: kunci wallet = alamat (EVM huruf kecil via normalizeAddress; Solana apa adanya) atau "@handle"
//      bila sumber hanya memberi handle (kol_alert, kolfomo/wb_tape tanpa wallet). Peta handle→wallet dibangun dari
//      fomo_wallet yang DIPERCAYA (nilaiWallet: fomoscan/rhtrenches atau ≥2 bukti kuat), rh_tape.handle↔wallet, dan
//      kol_fomo.wallet (Solana). Baris "@handle" lama digabung ke alamat begitu petanya diketahui (gabungIdentitas).
//   2) penilaian (nilaiWalletTokenTick) — setelah jendelaJam (default 24 jam) sejak masuk, atau begitu wallet keluar:
//      puncak24 = MAX harga token dalam jendela dari token_snapshots ∪ mikro_token ∪ rh_tape.price (∪ kol_alert /
//      kol_fomo_events untuk token yang tidak punya snapshot); lari24 = puncak/harga_masuk; runner = lari24 ≥ runnerKali
//      (3×); menang = lari24 ≥ menangKali (1,5×) ATAU realisasi ROI ≥ +30 %; roi = harga jual (VWAP) / harga masuk − 1
//      bila sudah jual, kalau tidak harga akhir jendela / harga masuk − 1. Jendela yang belum penuh saat wallet sudah
//      keluar diberi status 'sementara' dan dinilai ulang saat jendela genap.
//   3) wallet_profil (segarkanWalletProfil) — agregat per wallet: hit_runner (susut Bayes (n_runner+1)/(n_dinilai+4)),
//      roi_median/p25, konsentrasi_untung ("menang sekali"), median mcap/menit masuk, hold median, exit_style,
//      spray_index (token unik 7 hari / 7), skor_edge 0–100 (hitungSkorEdge), tier A/B/C/X. Hanya wallet yang TERSENTUH
//      di tick itu dihitung ulang; penuh 1× per hari (kv wm_profil_penuh_pada).
//
// Semua fungsi menerima handle DB eksplisit supaya alat uji (alat/uji-wallet-memori.ts, DB sementara) dan alat
// kalibrasi (alat/wallet-memori.ts --db salinan-server.db) memakai kode yang PERSIS sama dengan job bot
// (walletMemoriTick → getDb()). Tidak ada yang menulis selain tabel wallet_token / wallet_profil dan kv wm_*.
// ============================================================================================================

export type SumberWm = "rh_tape" | "fomo_tx" | "kol_alert" | "kolfomo" | "gmgn" | "wb_tape" | "mikro";
/** Urutan prioritas: indeks kecil = lebih dipercaya. */
export const URUTAN_SUMBER: readonly SumberWm[] = ["rh_tape", "fomo_tx", "kol_alert", "kolfomo", "gmgn", "wb_tape", "mikro"];
const PERINGKAT: Record<SumberWm, number> = { rh_tape: 0, fomo_tx: 1, kol_alert: 2, kolfomo: 3, gmgn: 4, wb_tape: 5, mikro: 6 };

export interface ParamWm {
  runnerKali: number;
  menangKali: number;
  jendelaJam: number;
  batasEarlyMenit: Record<string, number>;
  /** hit_runner_susut yang dianggap "penuh" (60 poin). 10 Sep 2026: rata-rata populasi n≥5 = 10,7 % → acuan 3× = 0,32. */
  hitRunnerAcuan: number;
  /** wallet busuk (config fomoWallet.walletBlokir) → tier X */
  walletBlokir: string[];
  /** handle dibuang user (config uji.handleBlokir) → identitas @handle tidak dipercaya */
  handleBlokir: string[];
  /** batas baris per panggilan ingest per sumber */
  batasBaris: number;
}

export function paramDariConfig(): ParamWm {
  const c = getConfig();
  return {
    runnerKali: c.walletMemori.runnerKali, menangKali: c.walletMemori.menangKali, jendelaJam: c.walletMemori.jendelaJam,
    batasEarlyMenit: c.walletMemori.batasEarlyMenit, hitRunnerAcuan: c.walletMemori.hitRunnerAcuan, walletBlokir: c.fomoWallet.walletBlokir, handleBlokir: c.uji.handleBlokir, batasBaris: 5000,
  };
}
export const PARAM_WM_DEFAULT: ParamWm = { runnerKali: 3, menangKali: 1.5, jendelaJam: 24, batasEarlyMenit: { solana: 30, bsc: 60, robinhood: 60, base: 60 }, hitRunnerAcuan: 0.32, walletBlokir: [], handleBlokir: [], batasBaris: 5000 };

// ---------------------------------------------------------------------------------------------
// kv per DB (bukan kvGet/kvSet global supaya DB sementara/salinan bisa dipakai)
// ---------------------------------------------------------------------------------------------
function kvBaca(db: Database.Database, key: string): string | null {
  return (db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
}
function kvTulis(db: Database.Database, key: string, value: string): void {
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
const kursorKey = (s: SumberWm): string => `wm_kursor_${s}`;
export function bacaKursor(db: Database.Database, sumber: SumberWm): number {
  return Number(kvBaca(db, kursorKey(sumber)) ?? 0);
}

// ---------------------------------------------------------------------------------------------
// Konteks satu tick: cache token, peta identitas, wallet tersentuh
// ---------------------------------------------------------------------------------------------
interface InfoToken { id: number; chain: string; address: string; pairTs: number | null }

export interface KonteksWm {
  db: Database.Database;
  param: ParamWm;
  now: number;
  /** "chain|handle_lower" → wallet kanonik */
  walletDariHandle: Map<string, string>;
  /** "chain|wallet" → handle */
  handleDariWallet: Map<string, string>;
  tokenCache: Map<string, InfoToken | null>;
  tersentuh: Set<string>; // "chain|wallet"
  hitung: Record<string, number>;
}

function kunciHandle(chain: string, handle: string): string { return `${chain}|${handle.replace(/^@/, "").toLowerCase()}`; }
function kunciWallet(chain: string, wallet: string): string { return `${chain}|${wallet}`; }

/** Peta identitas handle ↔ wallet dari fomo_wallet dipercaya, rh_tape, kol_fomo. Dibangun sekali per tick. */
export function bangunPetaIdentitas(db: Database.Database, param: ParamWm): { walletDariHandle: Map<string, string>; handleDariWallet: Map<string, string> } {
  const walletDariHandle = new Map<string, string>();
  const handleDariWallet = new Map<string, string>();
  const isi = (chain: string, handle: string | null, wallet: string | null, timpa = false): void => {
    if (!handle || !wallet) return;
    const w = normalizeAddress(chain, wallet);
    const kh = kunciHandle(chain, handle);
    if (timpa || !walletDariHandle.has(kh)) walletDariHandle.set(kh, w);
    if (timpa || !handleDariWallet.has(kunciWallet(chain, w))) handleDariWallet.set(kunciWallet(chain, w), handle.replace(/^@/, ""));
  };
  // 1) fomo_wallet yang dipercaya (aturan sama dengan varian FW: fomoscan/rhtrenches atau ≥2 bukti kuat)
  const st = db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const cacheSimbol = new Map<string, string | null | undefined>();
  const ctx: KonteksBukti = {
    simbolToken(chain, token) {
      const k = `${chain}:${token.toLowerCase()}`;
      if (!cacheSimbol.has(k)) cacheSimbol.set(k, (st.get(chain, token) as { symbol: string | null } | undefined)?.symbol);
      return cacheSimbol.get(k);
    },
    tokenKuota: (token) => kvBaca(db, `ca_kuota_${token.toLowerCase()}`) !== null,
  };
  const saring: SaringWallet = {
    handleBlokir: new Set(param.handleBlokir.map((h) => h.toLowerCase())),
    walletBlokir: new Set(param.walletBlokir.map((w) => w.toLowerCase())),
    strikePengikut: (chain, wallet) => Number(kvBaca(db, `fw_pengikut_${chain}_${wallet.toLowerCase()}`) ?? 0),
    strikeKandidat: (chain, wallet) => Number(kvBaca(db, `fw_kandidat_strike_${chain}_${wallet.toLowerCase()}`) ?? 0),
    maksStrike: 3,
  };
  let rows: FomoWalletRow[] = [];
  try { rows = db.prepare("SELECT * FROM fomo_wallet ORDER BY hits DESC, last_seen DESC").all() as FomoWalletRow[]; } catch { rows = []; }
  for (const r of rows) {
    const p = nilaiWallet(r, ctx, saring);
    if (p.tingkat !== "dipercaya") continue;
    isi(r.chain, r.handle, r.wallet, p.fomoscan); // alamat resmi (fomoscan) menimpa bukti on-chain
  }
  // 2) rh_tape: handle ↔ wallet Robinhood dari rhtrenches (29/29 identik fomoscan, 10 Sep 2026)
  try {
    // 25 Sep: agregat seluruh rh_tape 1,5 dtk tiap tick → cache 30 mnt (peta handle↔wallet jarang berubah)
    // 25 Sep: agregat SELURUH rh_tape tiap tick = 1,5 dtk → hitungan disimpan per koneksi dan hanya baris id baru ditambahkan
    let cRh = cacheRhIdentitas.get(db);
    if (!cRh) { cRh = { idAkhir: 0, hitung: new Map() }; cacheRhIdentitas.set(db, cRh); }
    const baru = db.prepare("SELECT MAX(id) m FROM rh_tape").get() as { m: number | null };
    if ((baru.m ?? 0) > cRh.idAkhir) {
      for (const r of db.prepare("SELECT chain, handle, wallet, COUNT(*) n FROM rh_tape WHERE id > ? AND id <= ? AND handle IS NOT NULL AND wallet IS NOT NULL GROUP BY chain, handle, wallet").all(cRh.idAkhir, baru.m) as Array<{ chain: string; handle: string; wallet: string; n: number }>) {
        const k = `${r.chain}|${r.handle}|${r.wallet}`, a = cRh.hitung.get(k);
        cRh.hitung.set(k, a ? { ...a, n: a.n + r.n } : r);
      }
      cRh.idAkhir = baru.m ?? 0;
    }
    for (const r of [...cRh.hitung.values()].sort((a, b) => b.n - a.n)) isi(r.chain, r.handle, r.wallet);
  } catch { /* tabel belum ada */ }
  // 3) kol_fomo: trader Fomo Solana punya wallet resmi
  try {
    for (const r of db.prepare("SELECT chain, handle, wallet FROM kol_fomo WHERE handle IS NOT NULL AND wallet IS NOT NULL").all() as Array<{ chain: string; handle: string; wallet: string }>) isi(r.chain, r.handle, r.wallet);
  } catch { /* tabel belum ada */ }
  return { walletDariHandle, handleDariWallet };
}

export function buatKonteks(db: Database.Database, param: ParamWm = PARAM_WM_DEFAULT, now = Date.now()): KonteksWm {
  const peta = bangunPetaIdentitas(db, param);
  return { db, param, now, ...peta, tokenCache: new Map(), tersentuh: new Set(), hitung: {} };
}

function tokenDariAlamat(k: KonteksWm, chain: string, ca: string): InfoToken | null {
  const key = `a|${chain}|${ca.toLowerCase()}`;
  if (!k.tokenCache.has(key)) {
    const r = k.db.prepare("SELECT id, chain, address, pair_created_at FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { id: number; chain: string; address: string; pair_created_at: number | null } | undefined;
    const info = r ? { id: r.id, chain: r.chain, address: r.address, pairTs: r.pair_created_at } : null;
    k.tokenCache.set(key, info);
    if (info) k.tokenCache.set(`i|${info.id}`, info);
  }
  return k.tokenCache.get(key) ?? null;
}
function tokenDariId(k: KonteksWm, id: number): InfoToken | null {
  const key = `i|${id}`;
  if (!k.tokenCache.has(key)) {
    const r = k.db.prepare("SELECT id, chain, address, pair_created_at FROM tokens WHERE id = ?").get(id) as { id: number; chain: string; address: string; pair_created_at: number | null } | undefined;
    k.tokenCache.set(key, r ? { id: r.id, chain: r.chain, address: r.address, pairTs: r.pair_created_at } : null);
  }
  return k.tokenCache.get(key) ?? null;
}

/** Harga token terdekat ts (±toleransi) dari token_snapshots lalu mikro_token. */
export function hargaSekitar(db: Database.Database, tokenId: number, ts: number, toleransiMs = 10 * 60_000): number | null {
  const s = db.prepare("SELECT price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY abs(ts - ?) LIMIT 1").get(tokenId, ts - toleransiMs, ts + toleransiMs, ts) as { p: number } | undefined;
  if (s) return s.p;
  try {
    const m = db.prepare("SELECT harga p FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? AND harga > 0 ORDER BY abs(ts - ?) LIMIT 1").get(tokenId, ts - toleransiMs, ts + toleransiMs, ts) as { p: number } | undefined;
    return m?.p ?? null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------------------------
// Jejak per sumber & perakitan kolom kanonik
// ---------------------------------------------------------------------------------------------
export interface JejakSumber {
  beli: number; jual: number;
  usdBeli: number; usdJual: number;
  qtyBeli: number; qtyJual: number;
  masukTs: number | null; hargaMasuk: number | null; mcapMasuk: number | null; pairTs: number | null;
  keluarTs: number | null;
  masih: boolean | null; // hanya sumber agregat (gmgn masih_hold)
}
type SumberJson = Partial<Record<SumberWm, JejakSumber>>;
const jejakKosong = (): JejakSumber => ({ beli: 0, jual: 0, usdBeli: 0, usdJual: 0, qtyBeli: 0, qtyJual: 0, masukTs: null, hargaMasuk: null, mcapMasuk: null, pairTs: null, keluarTs: null, masih: null });

export interface EventWm {
  sumber: SumberWm;
  chain: string;
  wallet: string | null;
  handle: string | null;
  ca: string;
  tokenId: number | null;
  ts: number;
  arah: "beli" | "jual";
  usd: number | null;
  harga: number | null;
  mcap: number | null;
  qty: number | null;
  pairTs: number | null;
  /** sumber agregat (gmgn/mikro): nilai DISET, bukan ditambah */
  agregat?: { beli: number; jual: number; usdBeli: number | null; usdJual: number | null; masih: boolean | null };
}

export interface Kanonik {
  sumber: SumberWm; masukTs: number; hargaMasuk: number | null; mcapMasuk: number | null; usdMasuk: number | null; pairTs: number | null;
  nBeli: number; nJual: number; usdKeluar: number | null; keluarTs: number | null; hargaKeluar: number | null; masihPegang: number | null;
}

/** Kolom kanonik dari jejak semua sumber: sumber berperingkat terbaik yang punya beli menang; harga dari sumber terbaik yang punya harga. */
export function rakitKanonik(sj: SumberJson): Kanonik | null {
  const ada = (Object.keys(sj) as SumberWm[]).filter((s) => sj[s]).sort((a, b) => PERINGKAT[a] - PERINGKAT[b]);
  const utama = ada.find((s) => sj[s]!.masukTs !== null);
  if (!utama) return null;
  const u = sj[utama]!;
  const denganHarga = ada.find((s) => sj[s]!.hargaMasuk !== null && sj[s]!.masukTs !== null);
  const hargaMasuk = denganHarga ? sj[denganHarga]!.hargaMasuk : null;
  const mcapMasuk = u.mcapMasuk ?? ada.map((s) => sj[s]!.mcapMasuk).find((v) => v !== null) ?? null;
  const pairTs = u.pairTs ?? ada.map((s) => sj[s]!.pairTs).find((v) => v !== null) ?? null;
  let nJual = u.jual, keluarTs = u.keluarTs, usdKeluar: number | null = u.jual > 0 ? u.usdJual : null, hargaKeluar: number | null = u.qtyJual > 0 ? u.usdJual / u.qtyJual : null;
  if (nJual === 0) {
    // sumber utama tidak melihat jual (mis. tape hanya merekam beli) → pinjam dari sumber lain yang melihat
    const lain = ada.find((s) => sj[s]!.jual > 0);
    if (lain) { const l = sj[lain]!; nJual = l.jual; keluarTs = l.keluarTs; usdKeluar = l.usdJual > 0 ? l.usdJual : null; hargaKeluar = l.qtyJual > 0 ? l.usdJual / l.qtyJual : null; }
  }
  let masihPegang: number | null;
  if (u.masih !== null) masihPegang = u.masih ? 1 : 0;
  else if (nJual === 0) masihPegang = 1;
  else if (u.qtyBeli > 0 && u.qtyJual > 0) masihPegang = u.qtyJual >= 0.9 * u.qtyBeli ? 0 : 1;
  else masihPegang = null;
  return { sumber: utama, masukTs: u.masukTs!, hargaMasuk, mcapMasuk, usdMasuk: u.usdBeli > 0 ? u.usdBeli : null, pairTs, nBeli: Math.max(1, u.beli), nJual, usdKeluar, keluarTs, hargaKeluar, masihPegang };
}

interface BarisWt {
  chain: string; wallet: string; ca: string; token_id: number | null; handle: string | null; sumber: string | null; sumber_json: string | null;
  masuk_ts: number | null; harga_masuk: number | null; status: string;
}

/** Identitas kanonik satu event: alamat (dinormalkan) atau "@handle" bila hanya handle. */
export function identitasEvent(k: KonteksWm, chain: string, wallet: string | null, handle: string | null): { wallet: string; handle: string | null } | null {
  if (wallet) {
    const w = normalizeAddress(chain, wallet);
    return { wallet: w, handle: handle ?? k.handleDariWallet.get(kunciWallet(chain, w)) ?? null };
  }
  if (!handle) return null;
  const h = handle.replace(/^@/, "");
  if (k.param.handleBlokir.some((x) => x.toLowerCase() === h.toLowerCase())) return null;
  const w = k.walletDariHandle.get(kunciHandle(chain, h));
  return { wallet: w ?? `@${h.toLowerCase()}`, handle: h };
}

/** Terapkan satu event ke wallet_token (baca jejak → ubah → rakit kanonik → tulis). */
export function terapkanEvent(k: KonteksWm, ev: EventWm): void {
  const id = identitasEvent(k, ev.chain, ev.wallet, ev.handle);
  if (!id) { k.hitung.tanpaIdentitas = (k.hitung.tanpaIdentitas ?? 0) + 1; return; }
  const ca = normalizeAddress(ev.chain, ev.ca);
  const db = k.db;
  const lama = db.prepare("SELECT chain, wallet, ca, token_id, handle, sumber, sumber_json, masuk_ts, harga_masuk, status FROM wallet_token WHERE chain = ? AND wallet = ? AND ca = ?").get(ev.chain, id.wallet, ca) as BarisWt | undefined;
  let sj: SumberJson = {};
  if (lama?.sumber_json) { try { sj = JSON.parse(lama.sumber_json) as SumberJson; } catch { sj = {}; } }
  const j = sj[ev.sumber] ?? jejakKosong();
  if (ev.agregat) {
    j.beli = ev.agregat.beli; j.jual = ev.agregat.jual;
    j.usdBeli = ev.agregat.usdBeli ?? 0; j.usdJual = ev.agregat.usdJual ?? 0;
    j.masih = ev.agregat.masih;
    if (ev.agregat.beli > 0) {
      j.masukTs = j.masukTs === null ? ev.ts : Math.min(j.masukTs, ev.ts);
      if (j.hargaMasuk === null || ev.ts <= (j.masukTs ?? ev.ts)) { j.hargaMasuk = ev.harga ?? j.hargaMasuk; j.mcapMasuk = ev.mcap ?? j.mcapMasuk; }
      j.pairTs = j.pairTs ?? ev.pairTs;
    }
    if (ev.agregat.jual > 0 && j.keluarTs === null) j.keluarTs = ev.ts;
  } else if (ev.arah === "beli") {
    j.beli++;
    j.usdBeli += ev.usd ?? 0;
    const qty = ev.qty ?? (ev.usd !== null && ev.harga !== null && ev.harga > 0 ? ev.usd / ev.harga : 0);
    j.qtyBeli += qty;
    if (j.masukTs === null || ev.ts < j.masukTs) { j.masukTs = ev.ts; j.hargaMasuk = ev.harga; j.mcapMasuk = ev.mcap; j.pairTs = ev.pairTs ?? j.pairTs; }
    else if (j.hargaMasuk === null && ev.harga !== null) { j.hargaMasuk = ev.harga; j.mcapMasuk = j.mcapMasuk ?? ev.mcap; }
  } else {
    // jual tanpa beli yang pernah terlihat (mis. beli sebelum kolektor hidup) → tidak bisa dinilai, lewati
    if (!lama) { k.hitung.jualTanpaBeli = (k.hitung.jualTanpaBeli ?? 0) + 1; return; }
    j.jual++;
    j.usdJual += ev.usd ?? 0;
    const qty = ev.qty ?? (ev.usd !== null && ev.harga !== null && ev.harga > 0 ? ev.usd / ev.harga : 0);
    j.qtyJual += qty;
    j.keluarTs = j.keluarTs === null ? ev.ts : Math.max(j.keluarTs, ev.ts);
  }
  sj[ev.sumber] = j;
  const kan = rakitKanonik(sj);
  const tokenId = ev.tokenId ?? lama?.token_id ?? tokenDariAlamat(k, ev.chain, ca)?.id ?? null;
  const handle = id.handle ?? lama?.handle ?? null;
  const entryBerubah = !lama || lama.masuk_ts !== (kan?.masukTs ?? null) || lama.harga_masuk !== (kan?.hargaMasuk ?? null);
  const menitSetelahPair = kan && kan.pairTs !== null && kan.pairTs > 0 ? (kan.masukTs - kan.pairTs) / 60_000 : null;
  const status = !kan ? "tanpa masuk" : kan.hargaMasuk === null ? "tanpa harga" : entryBerubah || !lama ? "menunggu" : lama.status;
  db.prepare(
    `INSERT INTO wallet_token (chain, wallet, ca, token_id, handle, sumber, sumber_json, masuk_ts, harga_masuk, mcap_masuk, usd_masuk, menit_setelah_pair,
       n_beli, n_jual, usd_keluar, keluar_ts, harga_keluar, masih_pegang, status, diperbarui)
     VALUES (@chain, @wallet, @ca, @tokenId, @handle, @sumber, @sj, @masukTs, @hargaMasuk, @mcapMasuk, @usdMasuk, @menit,
       @nBeli, @nJual, @usdKeluar, @keluarTs, @hargaKeluar, @masih, @status, @now)
     ON CONFLICT(chain, wallet, ca) DO UPDATE SET token_id = COALESCE(excluded.token_id, wallet_token.token_id), handle = COALESCE(excluded.handle, wallet_token.handle),
       sumber = excluded.sumber, sumber_json = excluded.sumber_json, masuk_ts = excluded.masuk_ts, harga_masuk = excluded.harga_masuk, mcap_masuk = excluded.mcap_masuk,
       usd_masuk = excluded.usd_masuk, menit_setelah_pair = excluded.menit_setelah_pair, n_beli = excluded.n_beli, n_jual = excluded.n_jual, usd_keluar = excluded.usd_keluar,
       keluar_ts = excluded.keluar_ts, harga_keluar = excluded.harga_keluar, masih_pegang = excluded.masih_pegang, status = excluded.status, diperbarui = excluded.diperbarui`,
  ).run({
    chain: ev.chain, wallet: id.wallet, ca, tokenId, handle, sumber: kan?.sumber ?? ev.sumber, sj: JSON.stringify(sj),
    masukTs: kan?.masukTs ?? null, hargaMasuk: kan?.hargaMasuk ?? null, mcapMasuk: kan?.mcapMasuk ?? null, usdMasuk: kan?.usdMasuk ?? null, menit: menitSetelahPair,
    nBeli: kan?.nBeli ?? 0, nJual: kan?.nJual ?? j.jual, usdKeluar: kan?.usdKeluar ?? null, keluarTs: kan?.keluarTs ?? null, hargaKeluar: kan?.hargaKeluar ?? null,
    masih: kan?.masihPegang ?? null, status, now: k.now,
  });
  k.tersentuh.add(kunciWallet(ev.chain, id.wallet));
}

// ---------------------------------------------------------------------------------------------
// Pengisi per sumber (kursor kv wm_kursor_<sumber>)
// ---------------------------------------------------------------------------------------------
export interface HasilIngest { sumber: SumberWm; nBaris: number; kursor: number; habis: boolean }

/** Ingest satu sumber dari kursor; kembalikan jumlah baris & kursor baru (disimpan ke kv). */
export function ingestWalletToken(k: KonteksWm, sumber: SumberWm, kursorAwal?: number): HasilIngest {
  const db = k.db;
  const batas = k.param.batasBaris;
  let kursor = kursorAwal ?? bacaKursor(db, sumber);
  let n = 0;
  // .immediate(): kunci tulis diambil di awal agar proses alat (backfill) tidak gagal SQLITE_BUSY_SNAPSHOT saat bot menulis
  const jalan = db.transaction(() => {
    switch (sumber) {
      case "rh_tape": {
        const rows = db.prepare("SELECT id, ts_ms, side, usd, amount, price, handle, wallet, token, chain, mcap, pair_created_at, is_stock FROM rh_tape WHERE id > ? ORDER BY id LIMIT ?").all(kursor, batas) as Array<{ id: number; ts_ms: number; side: string | null; usd: number | null; amount: number | null; price: number | null; handle: string | null; wallet: string | null; token: string | null; chain: string; mcap: number | null; pair_created_at: number | null; is_stock: number | null }>;
        for (const r of rows) {
          kursor = r.id; n++;
          if (!r.token || r.is_stock === 1 || (!r.wallet && !r.handle)) continue;
          const tok = tokenDariAlamat(k, r.chain, r.token);
          terapkanEvent(k, { sumber, chain: r.chain, wallet: r.wallet, handle: r.handle, ca: r.token, tokenId: tok?.id ?? null, ts: r.ts_ms, arah: r.side === "sell" ? "jual" : "beli", usd: r.usd, harga: r.price, mcap: r.mcap, qty: r.amount, pairTs: r.pair_created_at ?? tok?.pairTs ?? null });
        }
        return rows.length;
      }
      case "fomo_tx": {
        const rows = db.prepare("SELECT id, chain, wallet, handle, token_address, ts, usd, harga_efektif FROM fomo_wallet_tx WHERE id > ? AND verifikasi = 'beli' ORDER BY id LIMIT ?").all(kursor, batas) as Array<{ id: number; chain: string; wallet: string; handle: string | null; token_address: string; ts: number; usd: number | null; harga_efektif: number | null }>;
        // kursor maju ke id terakhir yang DIBACA; bila batch kosong tapi masih ada baris non-'beli' di belakang, loncati mereka
        for (const r of rows) {
          kursor = r.id; n++;
          const tok = tokenDariAlamat(k, r.chain, r.token_address);
          const harga = r.harga_efektif ?? (tok ? hargaSekitar(db, tok.id, r.ts) : null);
          terapkanEvent(k, { sumber, chain: r.chain, wallet: r.wallet, handle: r.handle?.replace(/^KANDIDAT:/, "") ?? null, ca: r.token_address, tokenId: tok?.id ?? null, ts: r.ts, arah: "beli", usd: r.usd, harga, mcap: null, qty: null, pairTs: tok?.pairTs ?? null });
        }
        if (rows.length < batas) { const m = db.prepare("SELECT MAX(id) m FROM fomo_wallet_tx").get() as { m: number | null }; if (m.m !== null && m.m > kursor) kursor = m.m; }
        return rows.length;
      }
      case "kol_alert": {
        const rows = db.prepare("SELECT id, pada, handle, arah, chain, ca, size_usd, harga, mcap_usd, umur_menit FROM kol_alert WHERE id > ? ORDER BY id LIMIT ?").all(kursor, batas) as Array<{ id: number; pada: number; handle: string; arah: string; chain: string | null; ca: string | null; size_usd: number | null; harga: number | null; mcap_usd: number | null; umur_menit: number | null }>;
        for (const r of rows) {
          kursor = r.id; n++;
          if (!r.ca || !r.chain || !r.handle) { k.hitung.kolAlertTanpaChain = (k.hitung.kolAlertTanpaChain ?? 0) + 1; continue; }
          const tok = tokenDariAlamat(k, r.chain, r.ca);
          const pairTs = r.umur_menit !== null && r.umur_menit >= 0 ? r.pada - r.umur_menit * 60_000 : tok?.pairTs ?? null;
          terapkanEvent(k, { sumber, chain: r.chain, wallet: null, handle: r.handle, ca: r.ca, tokenId: tok?.id ?? null, ts: r.pada, arah: r.arah === "jual" ? "jual" : "beli", usd: r.size_usd, harga: r.harga, mcap: r.mcap_usd, qty: null, pairTs });
        }
        return rows.length;
      }
      case "kolfomo": {
        const rows = db.prepare("SELECT rowid rid, trader_id, handle, type, chain, token_address, usd_value, mcap_usd, price_usd, occurred_at FROM kol_fomo_events WHERE rowid > ? AND type IN ('buy','sell') ORDER BY rowid LIMIT ?").all(kursor, batas) as Array<{ rid: number; trader_id: string; handle: string | null; type: string; chain: string; token_address: string; usd_value: number | null; mcap_usd: number | null; price_usd: number | null; occurred_at: number }>;
        const walletTrader = new Map<string, string>();
        try { for (const t of db.prepare("SELECT trader_id, wallet FROM kol_fomo WHERE wallet IS NOT NULL").all() as Array<{ trader_id: string; wallet: string }>) walletTrader.set(t.trader_id, t.wallet); } catch { /* tabel belum ada */ }
        for (const r of rows) {
          kursor = r.rid; n++;
          const tok = tokenDariAlamat(k, r.chain, r.token_address);
          terapkanEvent(k, { sumber, chain: r.chain, wallet: walletTrader.get(r.trader_id) ?? null, handle: r.handle, ca: r.token_address, tokenId: tok?.id ?? null, ts: r.occurred_at, arah: r.type === "sell" ? "jual" : "beli", usd: r.usd_value, harga: r.price_usd, mcap: r.mcap_usd, qty: null, pairTs: tok?.pairTs ?? null });
        }
        if (rows.length < batas) { const m = db.prepare("SELECT MAX(rowid) m FROM kol_fomo_events").get() as { m: number | null }; if (m.m !== null && m.m > kursor) kursor = m.m; }
        return rows.length;
      }
      case "gmgn": {
        // wallet_play = agregat (buy_tx/sell_tx/pegang_sejak) yang di-upsert → kursor = last_seen
        const rows = db.prepare("SELECT chain, wallet, token_id, first_seen, last_seen, mcap_first_seen, avg_cost, buy_tx, sell_tx, masih_hold, didebu, pegang_sejak FROM wallet_play WHERE last_seen > ? ORDER BY last_seen LIMIT ?").all(kursor, batas) as Array<{ chain: string; wallet: string; token_id: number; first_seen: number; last_seen: number; mcap_first_seen: number | null; avg_cost: number | null; buy_tx: number | null; sell_tx: number | null; masih_hold: number | null; didebu: number | null; pegang_sejak: number | null }>;
        for (const r of rows) {
          kursor = r.last_seen; n++;
          if (r.didebu === 1 || !(r.buy_tx && r.buy_tx > 0)) continue;
          const tok = tokenDariId(k, r.token_id);
          if (!tok) continue;
          const masukTs = r.pegang_sejak && r.pegang_sejak > 0 ? r.pegang_sejak * 1000 : r.first_seen;
          const harga = r.avg_cost ?? hargaSekitar(db, tok.id, masukTs);
          terapkanEvent(k, { sumber, chain: r.chain, wallet: r.wallet, handle: null, ca: tok.address, tokenId: tok.id, ts: masukTs, arah: "beli", usd: null, harga, mcap: r.avg_cost ? null : r.mcap_first_seen, qty: null, pairTs: tok.pairTs, agregat: { beli: r.buy_tx, jual: r.sell_tx ?? 0, usdBeli: null, usdJual: null, masih: r.masih_hold === null ? null : r.masih_hold === 1 } });
        }
        return rows.length;
      }
      case "wb_tape": {
        const rows = db.prepare("SELECT id, ts_ms, chain, handle, wallet, side, usd, token_address FROM wb_tape WHERE id > ? ORDER BY id LIMIT ?").all(kursor, batas) as Array<{ id: number; ts_ms: number; chain: string; handle: string | null; wallet: string | null; side: string; usd: number | null; token_address: string | null }>;
        for (const r of rows) {
          kursor = r.id; n++;
          if (!r.token_address || (!r.wallet && !r.handle)) continue;
          const tok = tokenDariAlamat(k, r.chain, r.token_address);
          const harga = tok ? hargaSekitar(db, tok.id, r.ts_ms) : null;
          terapkanEvent(k, { sumber, chain: r.chain, wallet: r.wallet, handle: r.handle, ca: r.token_address, tokenId: tok?.id ?? null, ts: r.ts_ms, arah: r.side.toUpperCase() === "SELL" ? "jual" : "beli", usd: r.usd, harga, mcap: null, qty: null, pairTs: tok?.pairTs ?? null });
        }
        return rows.length;
      }
      case "mikro": {
        const rows = db.prepare("SELECT token_id, wallet, n_beli, usd_beli, n_jual, usd_jual, first_ts, last_ts FROM mikro_wallet WHERE last_ts > ? ORDER BY last_ts LIMIT ?").all(kursor, batas) as Array<{ token_id: number; wallet: string; n_beli: number; usd_beli: number; n_jual: number; usd_jual: number; first_ts: number | null; last_ts: number }>;
        for (const r of rows) {
          kursor = r.last_ts; n++;
          if (!(r.n_beli > 0) || !r.first_ts) continue;
          const tok = tokenDariId(k, r.token_id);
          if (!tok) continue;
          const harga = hargaSekitar(db, tok.id, r.first_ts);
          terapkanEvent(k, { sumber, chain: tok.chain, wallet: r.wallet, handle: null, ca: tok.address, tokenId: tok.id, ts: r.first_ts, arah: "beli", usd: r.usd_beli, harga, mcap: null, qty: null, pairTs: tok.pairTs, agregat: { beli: r.n_beli, jual: r.n_jual, usdBeli: r.usd_beli, usdJual: r.usd_jual, masih: null } });
        }
        return rows.length;
      }
    }
  });
  let dibaca = 0;
  try { dibaca = jalan.immediate(); } catch (err) {
    // tabel sumber belum ada di DB ini (mis. rh_tape di laptop) → lewati diam-diam
    if (/no such table/i.test(String(err))) { k.hitung[`tanpaTabel_${sumber}`] = 1; return { sumber, nBaris: 0, kursor, habis: true }; }
    throw err;
  }
  kvTulis(db, kursorKey(sumber), String(kursor));
  return { sumber, nBaris: n, kursor, habis: dibaca < batas };
}

/** Baris "@handle" digabung ke alamat wallet begitu peta handle→wallet diketahui. */
export function gabungIdentitas(k: KonteksWm): number {
  const db = k.db;
  // 25 Sep: "wallet LIKE '@%'" menyapu 1,75 jt baris (11 dtk tiap tick, event loop macet) → rentang per chain
  // [ '@', 'A' ) memakai idx_wt_wallet (chain, wallet); daftar chain diambil lewat lompatan indeks (murah).
  const chains: string[] = [];
  for (let c = "", i = 0; i < 30; i++) { const r = db.prepare("SELECT chain FROM wallet_token WHERE chain > ? ORDER BY chain LIMIT 1").get(c) as { chain: string } | undefined; if (!r) break; chains.push(r.chain); c = r.chain; }
  const qAt = db.prepare("SELECT chain, wallet, ca, sumber_json, handle FROM wallet_token WHERE chain = ? AND wallet >= '@' AND wallet < 'A'");
  const rows = chains.flatMap((ch) => qAt.all(ch) as Array<{ chain: string; wallet: string; ca: string; sumber_json: string | null; handle: string | null }>);
  let n = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const tujuan = k.walletDariHandle.get(kunciHandle(r.chain, r.wallet.slice(1)));
      if (!tujuan) continue;
      let sj: SumberJson = {}; try { sj = JSON.parse(r.sumber_json ?? "{}") as SumberJson; } catch { sj = {}; }
      // ulangi sebagai event agregat per sumber ke baris tujuan supaya prioritas & kanonik tetap benar
      for (const s of Object.keys(sj) as SumberWm[]) {
        const j = sj[s]!;
        if (j.masukTs === null && j.jual === 0) continue;
        const ada = db.prepare("SELECT sumber_json FROM wallet_token WHERE chain = ? AND wallet = ? AND ca = ?").get(r.chain, tujuan, r.ca) as { sumber_json: string | null } | undefined;
        let sjT: SumberJson = {}; if (ada?.sumber_json) { try { sjT = JSON.parse(ada.sumber_json) as SumberJson; } catch { sjT = {}; } }
        if (!sjT[s]) {
          sjT[s] = j;
          const kan = rakitKanonik(sjT);
          const menit = kan && kan.pairTs ? (kan.masukTs - kan.pairTs) / 60_000 : null;
          db.prepare(
            `INSERT INTO wallet_token (chain, wallet, ca, token_id, handle, sumber, sumber_json, masuk_ts, harga_masuk, mcap_masuk, usd_masuk, menit_setelah_pair, n_beli, n_jual, usd_keluar, keluar_ts, harga_keluar, masih_pegang, status, diperbarui)
             VALUES (?, ?, ?, (SELECT token_id FROM wallet_token WHERE chain = ? AND wallet = ? AND ca = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(chain, wallet, ca) DO UPDATE SET sumber = excluded.sumber, sumber_json = excluded.sumber_json, masuk_ts = excluded.masuk_ts, harga_masuk = excluded.harga_masuk,
               mcap_masuk = excluded.mcap_masuk, usd_masuk = excluded.usd_masuk, menit_setelah_pair = excluded.menit_setelah_pair, n_beli = excluded.n_beli, n_jual = excluded.n_jual,
               usd_keluar = excluded.usd_keluar, keluar_ts = excluded.keluar_ts, harga_keluar = excluded.harga_keluar, masih_pegang = excluded.masih_pegang, status = excluded.status, diperbarui = excluded.diperbarui`,
          ).run(r.chain, tujuan, r.ca, r.chain, r.wallet, r.ca, r.handle ?? r.wallet.slice(1), kan?.sumber ?? s, JSON.stringify(sjT), kan?.masukTs ?? null, kan?.hargaMasuk ?? null, kan?.mcapMasuk ?? null, kan?.usdMasuk ?? null, menit,
            kan?.nBeli ?? 0, kan?.nJual ?? 0, kan?.usdKeluar ?? null, kan?.keluarTs ?? null, kan?.hargaKeluar ?? null, kan?.masihPegang ?? null, !kan ? "tanpa masuk" : kan.hargaMasuk === null ? "tanpa harga" : "menunggu", k.now);
        }
      }
      db.prepare("DELETE FROM wallet_token WHERE chain = ? AND wallet = ? AND ca = ?").run(r.chain, r.wallet, r.ca);
      db.prepare("DELETE FROM wallet_profil WHERE chain = ? AND wallet = ?").run(r.chain, r.wallet);
      k.tersentuh.add(kunciWallet(r.chain, tujuan));
      n++;
    }
  });
  tx.immediate();
  return n;
}

// ---------------------------------------------------------------------------------------------
// Penilaian: puncak setelah masuk → runner / menang / roi
// ---------------------------------------------------------------------------------------------
/** MAX harga token dalam (masukTs, masukTs + jamJendela] dari token_snapshots ∪ mikro_token ∪ rh_tape ∪ kol_alert ∪ kol_fomo_events. */
export function puncakSetelah(db: Database.Database, chain: string, ca: string, tokenId: number | null, masukTs: number, jamJendela: number): { puncak: number | null; akhir: number | null; nTitik: number } {
  const sampai = masukTs + jamJendela * 3_600_000;
  let akhir: number | null = null, akhirTs = -1, nTitik = 0;
  const kandidat: number[] = []; // dua harga tertinggi per sumber → penjaga glitch di bawah
  // tiap sumber: (dua harga tertinggi, jumlah titik, harga terakhir & waktunya) — agregat SQL, bukan memuat semua baris
  const agregat = (tabel: string, kolomHarga: string, kolomTs: string, syarat: string, ...p: unknown[]): void => {
    try {
      const n = (db.prepare(`SELECT COUNT(*) n FROM ${tabel} WHERE ${syarat} AND ${kolomHarga} > 0`).get(...p) as { n: number }).n;
      if (!n) return;
      nTitik += n;
      for (const r of db.prepare(`SELECT ${kolomHarga} p FROM ${tabel} WHERE ${syarat} AND ${kolomHarga} > 0 ORDER BY ${kolomHarga} DESC LIMIT 2`).all(...p) as Array<{ p: number }>) kandidat.push(r.p);
      const a = db.prepare(`SELECT ${kolomHarga} p, ${kolomTs} ts FROM ${tabel} WHERE ${syarat} AND ${kolomHarga} > 0 ORDER BY ${kolomTs} DESC LIMIT 1`).get(...p) as { p: number; ts: number } | undefined;
      if (a && a.ts > akhirTs) { akhirTs = a.ts; akhir = a.p; }
    } catch { /* tabel sumber belum ada di DB ini */ }
  };
  if (tokenId !== null) {
    agregat("token_snapshots", "price_usd", "ts", "token_id = ? AND ts > ? AND ts <= ?", tokenId, masukTs, sampai);
    agregat("mikro_token", "harga", "ts", "token_id = ? AND ts > ? AND ts <= ?", tokenId, masukTs, sampai);
  }
  const caL = ca.toLowerCase();
  agregat("rh_tape", "price", "ts_ms", "chain = ? AND lower(token) = ? AND ts_ms > ? AND ts_ms <= ?", chain, caL, masukTs, sampai);
  agregat("kol_alert", "harga", "pada", "lower(ca) = ? AND pada > ? AND pada <= ?", caL, masukTs, sampai);
  if (chain === "solana") agregat("kol_fomo_events", "price_usd", "occurred_at", "chain = ? AND token_address = ? AND occurred_at > ? AND occurred_at <= ?", chain, ca, masukTs, sampai);
  // PENJAGA GLITCH (kalibrasi 10 Sep 2026 di dump server: lari rata-rata ribuan kali karena satu titik harga rusak —
  // DexScreener/mikro pernah 19× terlalu tinggi, catatan penjaga-harga): puncak harus DIKONFIRMASI titik lain ≥ separuhnya;
  // bila harga tertinggi > 2× harga tertinggi kedua, pakai yang kedua. Satu-satunya titik → tetap dipakai (tidak ada pembanding).
  kandidat.sort((a, b) => b - a);
  const puncak = kandidat.length === 0 ? null : kandidat.length === 1 ? kandidat[0]! : kandidat[0]! > 2 * kandidat[1]! ? kandidat[1]! : kandidat[0]!;
  return { puncak, akhir, nTitik };
}

export interface HasilNilai { dinilai: number; sementara: number; tanpaData: number; runner: number; menang: number }
/** lari24 di atas ini dianggap glitch harga masuk (100× dalam 24 jam setelah masuk nyaris mustahil kecuali snipe menit 0). */
export const LARI_MAKS_SAHIH = 100;

/** Nilai baris 'menunggu'/'sementara' yang jendelanya genap atau sudah keluar. */
export function nilaiWalletTokenTick(k: KonteksWm, batas = 500): HasilNilai {
  const { db, param, now } = k;
  const jendelaMs = param.jendelaJam * 3_600_000;
  const rows = db.prepare(
    `SELECT chain, wallet, ca, token_id, masuk_ts, harga_masuk, keluar_ts, harga_keluar, n_jual, status FROM wallet_token
     WHERE status IN ('menunggu','sementara') AND harga_masuk > 0 AND masuk_ts IS NOT NULL
       AND (masuk_ts <= ? OR (keluar_ts IS NOT NULL AND status = 'menunggu'))
     ORDER BY masuk_ts LIMIT ?`,
  ).all(now - jendelaMs, batas) as Array<{ chain: string; wallet: string; ca: string; token_id: number | null; masuk_ts: number; harga_masuk: number; keluar_ts: number | null; harga_keluar: number | null; n_jual: number; status: string }>;
  const hasil: HasilNilai = { dinilai: 0, sementara: 0, tanpaData: 0, runner: 0, menang: 0 };
  const upd = db.prepare("UPDATE wallet_token SET puncak24 = ?, lari24 = ?, roi = ?, runner = ?, menang = ?, status = ?, dinilai_pada = ?, diperbarui = ? WHERE chain = ? AND wallet = ? AND ca = ?");
  const cachePuncak = new Map<string, ReturnType<typeof puncakSetelah>>();
  const tx = db.transaction(() => {
    for (const r of rows) {
      const kunci = `${r.chain}|${r.ca}|${r.token_id}|${Math.floor(r.masuk_ts / 60_000)}`;
      let p = cachePuncak.get(kunci);
      if (!p) { p = puncakSetelah(db, r.chain, r.ca, r.token_id, r.masuk_ts, param.jendelaJam); cachePuncak.set(kunci, p); }
      const jendelaGenap = now >= r.masuk_ts + jendelaMs;
      if (p.puncak === null) {
        // belum ada harga apa pun setelah masuk: tunggu ≤ 2 jendela, lalu tandai 'tanpa data'
        if (now - r.masuk_ts > 2 * jendelaMs) { upd.run(null, null, null, null, null, "tanpa data", now, now, r.chain, r.wallet, r.ca); hasil.tanpaData++; k.tersentuh.add(kunciWallet(r.chain, r.wallet)); }
        continue;
      }
      const lari = p.puncak / r.harga_masuk;
      // GLITCH HARGA MASUK (kalibrasi dump server 10 Sep 2026: 6.755 baris lari24 > 50× terkonsentrasi di 91 CA — harga masuk
      // mikro/GMGN di menit peluncuran nyaris nol atau satuan harga berbeda) → status 'glitch', tidak dihitung di profil.
      if (lari > LARI_MAKS_SAHIH) { upd.run(p.puncak, lari, null, null, null, "glitch", now, now, r.chain, r.wallet, r.ca); hasil.tanpaData++; k.tersentuh.add(kunciWallet(r.chain, r.wallet)); continue; }
      const roiRealisasi = r.n_jual > 0 && r.harga_keluar !== null && r.harga_keluar > 0 ? r.harga_keluar / r.harga_masuk - 1 : null;
      const roi = roiRealisasi ?? (p.akhir !== null ? p.akhir / r.harga_masuk - 1 : null);
      const runner = lari >= param.runnerKali ? 1 : 0;
      const menang = lari >= param.menangKali || (roi !== null && roi >= 0.3) ? 1 : 0;
      const status = jendelaGenap ? "dinilai" : "sementara";
      upd.run(p.puncak, lari, roi, runner, menang, status, now, now, r.chain, r.wallet, r.ca);
      if (jendelaGenap) hasil.dinilai++; else hasil.sementara++;
      if (runner) hasil.runner++;
      if (menang) hasil.menang++;
      k.tersentuh.add(kunciWallet(r.chain, r.wallet));
    }
  });
  tx.immediate();
  return hasil;
}

// ---------------------------------------------------------------------------------------------
// Profil per wallet: agregat murni (hitungProfil) + skor edge (hitungSkorEdge) + tier
// ---------------------------------------------------------------------------------------------
export interface BarisTokenProfil {
  ca: string; masukTs: number | null; mcapMasuk: number | null; menitSetelahPair: number | null; nBeli: number; nJual: number;
  keluarTs: number | null; lari24: number | null; roi: number | null; runner: number | null; menang: number | null; masihPegang: number | null; status: string; sumber: string | null;
}
export interface MasukanProfil {
  chain: string; wallet: string; handle: string | null; rows: BarisTokenProfil[]; now: number;
  /** tag GMGN dari wallet_play: berapa baris bertag sniper/bundler/sandwich dari total */
  tagBuruk: { n: number; total: number } | null;
  diblokir: boolean;
}
export interface Profil {
  chain: string; wallet: string; handle: string | null;
  nToken: number; nDinilai: number; nRunner: number; nMenang: number;
  hitRate: number | null; hitRunner: number | null; hitRunnerSusut: number;
  roiMedian: number | null; roiP25: number | null; konsentrasiUntung: number | null;
  entryMcapMedian: number | null; entryMenitMedian: number | null; holdMedianMenit: number | null;
  exitStyle: "bertahap" | "sekali" | "tahan" | null;
  sprayIndex: number;
  skorEdge: number; tier: "A" | "B" | "C" | "X";
  sumber: Record<string, number>;
  catatan: string;
}

function median(v: number[]): number | null {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function persentil(v: number[], p: number): number | null {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor((p / 100) * (s.length - 1))));
  return s[idx]!;
}
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

export interface KomponenEdge {
  dasar: number; hitRunnerSusut: number; roiMedian: number | null; bonusEarly: number; bonusExit: number;
  faktorKonsentrasi: number; faktorSpray: number; pagu: number | null; skor: number;
}

/**
 * skor_edge 0–100 (rencana §6): dasar = 60 × clamp(hit_runner_susut / hitRunnerAcuan, 0, 1) + 20 × clamp(log2(1 + roi_median) / 2, 0, 1)
 * (10 Sep 2026: skala hit relatif ke populasi — acuan 0,32 ≈ 3× rata-rata 10,7 %; sebelumnya 60 × hit mutlak membuat tier A
 * nyaris mustahil: 1 dari 277 rb wallet, frankdegods 27 % runner = skor 26)
 * (roi_median adalah rasio hasil; +1 → kelipatan, jadi roi_median +300 % = 2×/2 = 1 → penuh) + 10 bila masuk early
 * (median menit ≤ batas chain) atau mcap masuk kecil (median ≤ $300 rb) + 10 exit bertahap (5 bila tahan);
 * × 0,6 bila konsentrasi_untung ≥ 0,7 ("menang sekali"); spray (× 0,4 bila > 10 token/hari, × 0,7 bila 5–10) HANYA
 * bila hasilnya terbukti jelek: n_dinilai ≥ 5 dan hit_runner_susut < 0,2 (10 Sep 2026: KOL produktif seperti frankdegods
 * membeli belasan token/hari; banyak beli bukan dosa bila hit rate-nya baik — yang dihukum adalah spray-and-pray);
 * n_dinilai < 5 → maksimum 45.
 */
export function hitungSkorEdge(p: { nDinilai: number; hitRunnerSusut: number; roiMedian: number | null; entryMenitMedian: number | null; entryMcapMedian: number | null; exitStyle: string | null; konsentrasiUntung: number | null; sprayIndex: number }, batasEarlyMenit: number, hitRunnerAcuan = 0.32): KomponenEdge {
  const roiBagian = p.roiMedian !== null && p.roiMedian > -1 ? clamp(Math.log2(1 + p.roiMedian) / 2, 0, 1) : 0;
  const bonusEarly = (p.entryMenitMedian !== null && p.entryMenitMedian <= batasEarlyMenit) || (p.entryMcapMedian !== null && p.entryMcapMedian <= 300_000) ? 10 : 0;
  const bonusExit = p.exitStyle === "bertahap" ? 10 : p.exitStyle === "tahan" ? 5 : 0;
  const hitBagian = clamp(p.hitRunnerSusut / Math.max(0.05, hitRunnerAcuan), 0, 1);
  const dasar = 60 * hitBagian + 20 * roiBagian + bonusEarly + bonusExit;
  const faktorKonsentrasi = p.konsentrasiUntung !== null && p.konsentrasiUntung >= 0.7 ? 0.6 : 1;
  const sprayTerbuktiJelek = p.nDinilai >= 5 && p.hitRunnerSusut < 0.2;
  const faktorSpray = !sprayTerbuktiJelek ? 1 : p.sprayIndex > 10 ? 0.4 : p.sprayIndex >= 5 ? 0.7 : 1;
  let skor = dasar * faktorKonsentrasi * faktorSpray;
  const pagu = p.nDinilai < 5 ? 45 : null;
  if (pagu !== null) skor = Math.min(skor, pagu);
  return { dasar, hitRunnerSusut: p.hitRunnerSusut, roiMedian: p.roiMedian, bonusEarly, bonusExit, faktorKonsentrasi, faktorSpray, pagu, skor: clamp(Math.round(skor * 10) / 10, 0, 100) };
}

/** Agregat murni satu wallet dari deret wallet_token-nya. */
export function hitungProfil(m: MasukanProfil, param: ParamWm = PARAM_WM_DEFAULT): Profil {
  const dinilai = m.rows.filter((r) => (r.status === "dinilai" || r.status === "sementara") && r.lari24 !== null);
  const nDinilai = dinilai.length;
  const nRunner = dinilai.filter((r) => r.runner === 1).length;
  const nMenang = dinilai.filter((r) => r.menang === 1).length;
  const rois = dinilai.map((r) => r.roi).filter((v): v is number => v !== null);
  const untung = rois.filter((v) => v > 0);
  const totalUntung = untung.reduce((a, b) => a + b, 0);
  const konsentrasi = nDinilai >= 2 && untung.length > 0 && totalUntung > 0 ? Math.max(...untung) / totalUntung : null;
  const mcaps = m.rows.map((r) => r.mcapMasuk).filter((v): v is number => v !== null && v > 0);
  const menits = m.rows.map((r) => r.menitSetelahPair).filter((v): v is number => v !== null && v >= 0);
  const holds = m.rows.filter((r) => r.masukTs !== null && r.keluarTs !== null && r.keluarTs > r.masukTs).map((r) => (r.keluarTs! - r.masukTs!) / 60_000);
  let bertahap = 0, sekali = 0, tahan = 0;
  for (const r of m.rows) { if (r.nJual >= 2) bertahap++; else if (r.nJual === 1) sekali++; else if (r.masihPegang === 1 && r.masukTs !== null && m.now - r.masukTs >= 6 * 3_600_000) tahan++; }
  // gaya keluar dinilai dari token yang PERNAH dijual; "tahan" hanya bila belum pernah jual sama sekali tapi memegang ≥ 6 jam
  const exitStyle: Profil["exitStyle"] = bertahap + sekali > 0 ? (bertahap >= sekali ? "bertahap" : "sekali") : tahan > 0 ? "tahan" : null;
  const tujuhHari = m.now - 7 * 86_400_000;
  const sprayIndex = new Set(m.rows.filter((r) => r.masukTs !== null && r.masukTs >= tujuhHari).map((r) => r.ca)).size / 7;
  const hitRunnerSusut = (nRunner + 1) / (nDinilai + 4);
  const roiMedian = median(rois);
  const entryMenitMedian = median(menits);
  const entryMcapMedian = median(mcaps);
  const batasEarly = param.batasEarlyMenit[m.chain] ?? 60;
  const edge = hitungSkorEdge({ nDinilai, hitRunnerSusut, roiMedian, entryMenitMedian, entryMcapMedian, exitStyle, konsentrasiUntung: konsentrasi, sprayIndex }, batasEarly, param.hitRunnerAcuan);
  const tagMayoritasBuruk = m.tagBuruk !== null && m.tagBuruk.total >= 2 && m.tagBuruk.n * 2 > m.tagBuruk.total;
  // spray saja tidak lagi membuat X (10 Sep 2026): X = diblokir atau tag GMGN buruk mayoritas; spray hanya dicatat
  const alasanX = m.diblokir ? "walletBlokir" : tagMayoritasBuruk ? `tag GMGN sniper/bundler/sandwich ${m.tagBuruk!.n}/${m.tagBuruk!.total}` : null;
  const tier: Profil["tier"] = alasanX ? "X" : edge.skor >= 70 && nDinilai >= 8 ? "A" : edge.skor >= 50 ? "B" : "C";
  const sumber: Record<string, number> = {};
  for (const r of m.rows) if (r.sumber) sumber[r.sumber] = (sumber[r.sumber] ?? 0) + 1;
  const catatan = [
    alasanX ? `X: ${alasanX}` : null,
    `runner ${nRunner}/${nDinilai} (susut ${hitRunnerSusut.toFixed(2)})`,
    roiMedian !== null ? `roi med ${(roiMedian * 100).toFixed(0)}%` : null,
    edge.bonusEarly ? "early/mcap kecil +10" : null,
    edge.bonusExit ? `${exitStyle} +${edge.bonusExit}` : null,
    edge.faktorKonsentrasi < 1 ? `menang sekali ×0,6 (${(konsentrasi! * 100).toFixed(0)}%)` : null,
    edge.faktorSpray < 1 ? `spray ${sprayIndex.toFixed(1)}/hari ×${edge.faktorSpray}` : sprayIndex >= 5 ? `spray ${sprayIndex.toFixed(1)}/hari (${nDinilai < 5 ? "belum dinilai" : "hasil baik"}, tanpa penalti)` : null,
    edge.pagu !== null ? `n<5 pagu ${edge.pagu}` : null,
  ].filter(Boolean).join("; ");
  return {
    chain: m.chain, wallet: m.wallet, handle: m.handle, nToken: m.rows.length, nDinilai, nRunner, nMenang,
    hitRate: nDinilai ? nMenang / nDinilai : null, hitRunner: nDinilai ? nRunner / nDinilai : null, hitRunnerSusut,
    roiMedian, roiP25: persentil(rois, 25), konsentrasiUntung: konsentrasi, entryMcapMedian, entryMenitMedian, holdMedianMenit: median(holds),
    exitStyle, sprayIndex, skorEdge: edge.skor, tier, sumber, catatan,
  };
}

interface RowWtProfil { chain: string; wallet: string; ca: string; handle: string | null; sumber: string | null; masuk_ts: number | null; mcap_masuk: number | null; menit_setelah_pair: number | null; n_beli: number; n_jual: number; keluar_ts: number | null; lari24: number | null; roi: number | null; runner: number | null; menang: number | null; masih_pegang: number | null; status: string }

function barisProfil(r: RowWtProfil): BarisTokenProfil {
  return { ca: r.ca, masukTs: r.masuk_ts, mcapMasuk: r.mcap_masuk, menitSetelahPair: r.menit_setelah_pair, nBeli: r.n_beli, nJual: r.n_jual, keluarTs: r.keluar_ts, lari24: r.lari24, roi: r.roi, runner: r.runner, menang: r.menang, masihPegang: r.masih_pegang, status: r.status, sumber: r.sumber };
}

const KOLOM_WT = "chain, wallet, ca, handle, sumber, masuk_ts, mcap_masuk, menit_setelah_pair, n_beli, n_jual, keluar_ts, lari24, roi, runner, menang, masih_pegang, status";

function simpanProfil(db: Database.Database, p: Profil, now: number): void {
  db.prepare(
    `INSERT INTO wallet_profil (chain, wallet, handle, n_token, n_dinilai, n_runner, n_menang, hit_rate, hit_runner, roi_median, roi_p25, konsentrasi_untung, entry_mcap_median, entry_menit_median, hold_median_menit, exit_style, spray_index, skor_edge, tier, sumber_json, catatan, diperbarui)
     VALUES (@chain, @wallet, @handle, @nToken, @nDinilai, @nRunner, @nMenang, @hitRate, @hitRunner, @roiMedian, @roiP25, @konsentrasi, @mcap, @menit, @hold, @exit, @spray, @skor, @tier, @sumber, @catatan, @now)
     ON CONFLICT(chain, wallet) DO UPDATE SET handle = COALESCE(excluded.handle, wallet_profil.handle), n_token = excluded.n_token, n_dinilai = excluded.n_dinilai, n_runner = excluded.n_runner, n_menang = excluded.n_menang,
       hit_rate = excluded.hit_rate, hit_runner = excluded.hit_runner, roi_median = excluded.roi_median, roi_p25 = excluded.roi_p25, konsentrasi_untung = excluded.konsentrasi_untung,
       entry_mcap_median = excluded.entry_mcap_median, entry_menit_median = excluded.entry_menit_median, hold_median_menit = excluded.hold_median_menit, exit_style = excluded.exit_style,
       spray_index = excluded.spray_index, skor_edge = excluded.skor_edge, tier = excluded.tier, sumber_json = excluded.sumber_json, catatan = excluded.catatan, diperbarui = excluded.diperbarui`,
  ).run({
    chain: p.chain, wallet: p.wallet, handle: p.handle, nToken: p.nToken, nDinilai: p.nDinilai, nRunner: p.nRunner, nMenang: p.nMenang, hitRate: p.hitRate, hitRunner: p.hitRunner,
    roiMedian: p.roiMedian, roiP25: p.roiP25, konsentrasi: p.konsentrasiUntung, mcap: p.entryMcapMedian, menit: p.entryMenitMedian, hold: p.holdMedianMenit, exit: p.exitStyle,
    spray: p.sprayIndex, skor: p.skorEdge, tier: p.tier, sumber: JSON.stringify(p.sumber), catatan: p.catatan, now,
  });
}

function tagBurukPeta(db: Database.Database, chain?: string, wallet?: string): Map<string, { n: number; total: number }> {
  const peta = new Map<string, { n: number; total: number }>();
  try {
    const sql = `SELECT chain, wallet, SUM(CASE WHEN tags LIKE '%sniper%' OR tags LIKE '%bundler%' OR tags LIKE '%sandwich%' THEN 1 ELSE 0 END) n, COUNT(*) total FROM wallet_play ${wallet ? "WHERE chain = ? AND wallet = ?" : ""} GROUP BY chain, wallet`;
    const rows = (wallet ? db.prepare(sql).all(chain, wallet) : db.prepare(sql).all()) as Array<{ chain: string; wallet: string; n: number; total: number }>;
    for (const r of rows) peta.set(kunciWallet(r.chain, normalizeAddress(r.chain, r.wallet)), { n: r.n, total: r.total });
  } catch { /* tabel belum ada */ }
  return peta;
}

/** Hitung ulang profil wallet tersentuh (atau semua bila penuh). Mengembalikan jumlah profil ditulis. */
export function segarkanWalletProfil(k: KonteksWm, opsi: { penuh?: boolean } = {}): number {
  const { db, param, now } = k;
  const blokir = new Set(param.walletBlokir.map((w) => w.toLowerCase()));
  let n = 0;
  if (opsi.penuh) {
    const tagPeta = tagBurukPeta(db);
    // better-sqlite3 tidak boleh menulis selagi iterate() berjalan → hitung dulu (streaming), tulis sesudahnya
    const hasil: Profil[] = [];
    let kini: RowWtProfil[] = [];
    const bilas = (): void => {
      if (!kini.length) return;
      const r0 = kini[0]!;
      const handle = kini.map((r) => r.handle).find((h) => h) ?? k.handleDariWallet.get(kunciWallet(r0.chain, r0.wallet)) ?? (r0.wallet.startsWith("@") ? r0.wallet.slice(1) : null);
      hasil.push(hitungProfil({ chain: r0.chain, wallet: r0.wallet, handle, rows: kini.map(barisProfil), now, tagBuruk: tagPeta.get(kunciWallet(r0.chain, r0.wallet)) ?? null, diblokir: blokir.has(r0.wallet.toLowerCase()) }, param));
      kini = [];
    };
    for (const r of db.prepare(`SELECT ${KOLOM_WT} FROM wallet_token ORDER BY chain, wallet`).iterate() as IterableIterator<RowWtProfil>) {
      if (kini.length && (kini[0]!.chain !== r.chain || kini[0]!.wallet !== r.wallet)) bilas();
      kini.push(r);
    }
    bilas();
    const tx = db.transaction(() => { for (const p of hasil) { simpanProfil(db, p, now); n++; } });
    tx.immediate();
    kvTulis(db, "wm_profil_penuh_pada", String(now));
    return n;
  }
  const ambil = db.prepare(`SELECT ${KOLOM_WT} FROM wallet_token WHERE chain = ? AND wallet = ?`);
  const tx = db.transaction(() => {
    for (const kunci of k.tersentuh) {
      const [chain, wallet] = kunci.split("|") as [string, string];
      const rows = ambil.all(chain, wallet) as RowWtProfil[];
      if (!rows.length) continue;
      const handle = rows.map((r) => r.handle).find((h) => h) ?? k.handleDariWallet.get(kunci) ?? (wallet.startsWith("@") ? wallet.slice(1) : null);
      const p = hitungProfil({ chain, wallet, handle, rows: rows.map(barisProfil), now, tagBuruk: tagBurukPeta(db, chain, wallet).get(kunci) ?? null, diblokir: blokir.has(wallet.toLowerCase()) }, param);
      simpanProfil(db, p, now); n++;
    }
  });
  tx.immediate();
  return n;
}

// ---------------------------------------------------------------------------------------------
// Pembacaan untuk lapisan lain (walletKonfirmasi, dashboard, /wallet)
// ---------------------------------------------------------------------------------------------
export interface WalletProfilRow {
  chain: string; wallet: string; handle: string | null; n_token: number; n_dinilai: number; n_runner: number; n_menang: number;
  hit_rate: number | null; hit_runner: number | null; roi_median: number | null; roi_p25: number | null; konsentrasi_untung: number | null;
  entry_mcap_median: number | null; entry_menit_median: number | null; hold_median_menit: number | null; exit_style: string | null;
  spray_index: number | null; skor_edge: number | null; tier: string | null; sumber_json: string | null; catatan: string | null; diperbarui: number;
  /** hanya terisi bila baris ini berasal dari `wallet_profil_snapshot` (pembacaan as-of, bukan keadaan kini). */
  as_of?: number;
}

export function profilWallet(chain: string, wallet: string, db: Database.Database = getDb()): WalletProfilRow | null {
  return (db.prepare("SELECT * FROM wallet_profil WHERE chain = ? AND wallet = ?").get(chain, wallet.startsWith("@") ? wallet.toLowerCase() : normalizeAddress(chain, wallet)) as WalletProfilRow | undefined) ?? null;
}

export function daftarProfil(chain: string | null, tier: string | null, limit = 30, db: Database.Database = getDb()): WalletProfilRow[] {
  const syarat: string[] = [], p: unknown[] = [];
  if (chain) { syarat.push("chain = ?"); p.push(chain); }
  if (tier) { syarat.push("tier = ?"); p.push(tier); }
  p.push(limit);
  return db.prepare(`SELECT * FROM wallet_profil ${syarat.length ? "WHERE " + syarat.join(" AND ") : ""} ORDER BY skor_edge DESC, n_dinilai DESC LIMIT ?`).all(...p) as WalletProfilRow[];
}

/** Profil banyak wallet sekaligus (untuk kualitasWalletToken): peta wallet → baris. */
export function profilBanyak(chain: string, wallets: string[], db: Database.Database = getDb()): Map<string, WalletProfilRow> {
  const out = new Map<string, WalletProfilRow>();
  if (!wallets.length) return out;
  const unik = [...new Set(wallets.map((w) => (w.startsWith("@") ? w.toLowerCase() : normalizeAddress(chain, w))))];
  for (let i = 0; i < unik.length; i += 400) {
    const potong = unik.slice(i, i + 400);
    const rows = db.prepare(`SELECT * FROM wallet_profil WHERE chain = ? AND wallet IN (${potong.map(() => "?").join(",")})`).all(chain, ...potong) as WalletProfilRow[];
    for (const r of rows) out.set(r.wallet, r);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// SNAPSHOT "AS-OF" (migrasi 078) — profil wallet & daftar wallet hebat seperti keadaannya pada satu waktu.
//
// Kenapa: `wallet_profil` selalu berisi keadaan TERKINI. Membacanya saat menilai keputusan tanggal D berarti
// memakai label runner/menang yang baru matang di D+1 dst. (kritik Astra 18 Sep 2026, P0). Snapshot append-only
// ini membuat pembacaan historis kausal; tanpa snapshot pemanggil WAJIB memberi label "analisis sekarang".
// ---------------------------------------------------------------------------------------------

/** MURNI: baris dengan as_of TERBESAR yang ≤ `asOf`, per wallet. Baris > asOf (hasil masa depan) dibuang. */
export function pilihSnapshotAsOf<T extends { wallet: string; as_of: number }>(rows: T[], asOf: number): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) {
    if (!(r.as_of <= asOf)) continue;              // ketat: snapshot D+1 tidak boleh terbaca pada D
    const lama = out.get(r.wallet);
    if (!lama || r.as_of > lama.as_of) out.set(r.wallet, r);
  }
  return out;
}

export interface SnapshotProfil { profil: Map<string, WalletProfilRow>; asOf: number | null }

/**
 * Profil wallet SEPERTI KEADAANNYA pada `asOf`. `asOf === null` pada hasil berarti tidak ada satu pun snapshot
 * ≤ asOf → pemanggil harus jatuh ke profil kini DAN memberi label "analisis sekarang".
 */
export function profilBanyakAsOf(chain: string, wallets: string[], asOf: number, db: Database.Database = getDb()): SnapshotProfil {
  const out = new Map<string, WalletProfilRow>();
  if (!wallets.length) return { profil: out, asOf: null };
  const unik = [...new Set(wallets.map((w) => (w.startsWith("@") ? w.toLowerCase() : normalizeAddress(chain, w))))];
  let terbaru: number | null = null;
  try {
    for (let i = 0; i < unik.length; i += 400) {
      const potong = unik.slice(i, i + 400);
      const rows = db.prepare(
        `SELECT * FROM wallet_profil_snapshot WHERE chain = ? AND as_of <= ? AND wallet IN (${potong.map(() => "?").join(",")})`,
      ).all(chain, asOf, ...potong) as Array<Record<string, unknown> & { wallet: string; as_of: number }>;
      for (const [w, r] of pilihSnapshotAsOf(rows, asOf)) {
        if (terbaru === null || r.as_of > terbaru) terbaru = r.as_of;
        out.set(w, {
          chain, wallet: w, handle: (r.handle as string | null) ?? null,
          n_token: Number(r.n_token ?? 0), n_dinilai: Number(r.n_dinilai ?? 0), n_runner: Number(r.n_runner ?? 0), n_menang: Number(r.n_menang ?? 0),
          hit_rate: r.hit_rate === null || r.hit_rate === undefined ? null : Number(r.hit_rate),
          hit_runner: r.hit_runner === null || r.hit_runner === undefined ? null : Number(r.hit_runner),
          roi_median: r.roi_median === null || r.roi_median === undefined ? null : Number(r.roi_median),
          roi_p25: null, konsentrasi_untung: r.konsentrasi_untung === null || r.konsentrasi_untung === undefined ? null : Number(r.konsentrasi_untung),
          entry_mcap_median: null, entry_menit_median: null,
          hold_median_menit: r.hold_median_menit === null || r.hold_median_menit === undefined ? null : Number(r.hold_median_menit),
          exit_style: null, spray_index: r.spray_index === null || r.spray_index === undefined ? null : Number(r.spray_index),
          skor_edge: r.skor_edge === null || r.skor_edge === undefined ? null : Number(r.skor_edge),
          tier: (r.tier as string | null) ?? null, sumber_json: null, catatan: null, as_of: r.as_of, diperbarui: r.as_of,
        });
      }
    }
  } catch { return { profil: new Map(), asOf: null }; }   // tabel belum ada → tetap "analisis sekarang"
  return { profil: out, asOf: terbaru };
}

/** Daftar wallet hebat (handle huruf kecil) seperti keadaannya pada `asOf`. asOf hasil null = tidak ada snapshot. */
export function walletHebatAsOf(asOf: number, db: Database.Database = getDb()): { handle: Set<string>; asOf: number | null } {
  try {
    const r = db.prepare("SELECT MAX(as_of) a FROM wallet_hebat_snapshot WHERE as_of <= ?").get(asOf) as { a: number | null } | undefined;
    const pada = r?.a ?? null;
    if (pada === null) return { handle: new Set(), asOf: null };
    const rows = db.prepare("SELECT handle FROM wallet_hebat_snapshot WHERE as_of = ?").all(pada) as Array<{ handle: string }>;
    return { handle: new Set(rows.map((x) => x.handle.toLowerCase())), asOf: pada };
  } catch { return { handle: new Set(), asOf: null }; }
}

/**
 * Rekam keadaan profil + daftar wallet hebat SEKARANG (job harian, dipanggil dari jalankanWalletMemori).
 * Idempoten per hari: `wm_snapshot_pada` menahan penulisan kedua dalam < `jedaJam`.
 */
export function simpanSnapshotProfil(db: Database.Database, now = Date.now(), jedaJam = 24): { ditulis: number; asOf: number | null } {
  const terakhir = Number(kvBaca(db, "wm_snapshot_pada") ?? 0);
  if (now - terakhir < jedaJam * 3_600_000) return { ditulis: 0, asOf: terakhir || null };
  let ditulis = 0;
  try {
    const rows = db.prepare(
      `SELECT chain, wallet, handle, tier, skor_edge, hit_rate, hit_runner, n_token, n_dinilai, n_runner, n_menang,
              roi_median, konsentrasi_untung, hold_median_menit, spray_index
         FROM wallet_profil WHERE n_dinilai > 0`,
    ).all() as Array<Record<string, unknown>>;
    const ins = db.prepare(
      `INSERT OR REPLACE INTO wallet_profil_snapshot (as_of, chain, wallet, handle, tier, skor_edge, hit_rate, hit_runner,
         n_token, n_dinilai, n_runner, n_menang, roi_median, konsentrasi_untung, hold_median_menit, spray_index)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    const insH = db.prepare("INSERT OR REPLACE INTO wallet_hebat_snapshot (as_of, handle) VALUES (?, ?)");
    let hebat: string[] = [];
    try { hebat = JSON.parse(kvBaca(db, "wallet_hebat_daftar") ?? "[]") as string[]; } catch { hebat = []; }
    const tx = db.transaction(() => {
      for (const r of rows) {
        ins.run(now, r.chain, r.wallet, r.handle ?? null, r.tier ?? null, r.skor_edge ?? null, r.hit_rate ?? null, r.hit_runner ?? null,
          r.n_token ?? null, r.n_dinilai ?? null, r.n_runner ?? null, r.n_menang ?? null, r.roi_median ?? null,
          r.konsentrasi_untung ?? null, r.hold_median_menit ?? null, r.spray_index ?? null);
        ditulis++;
      }
      for (const h of hebat) if (typeof h === "string" && h) insH.run(now, h.toLowerCase());
      kvTulis(db, "wm_snapshot_pada", String(now));
    });
    tx.immediate();
  } catch (err) { logger.warn({ err: String(err) }, "wallet-memori: snapshot profil gagal"); return { ditulis: 0, asOf: null }; }
  return { ditulis, asOf: now };
}

export interface WalletTokenRow {
  chain: string; wallet: string; ca: string; token_id: number | null; handle: string | null; sumber: string | null; masuk_ts: number | null; harga_masuk: number | null; mcap_masuk: number | null;
  usd_masuk: number | null; menit_setelah_pair: number | null; n_beli: number; n_jual: number; usd_keluar: number | null; keluar_ts: number | null; harga_keluar: number | null;
  puncak24: number | null; lari24: number | null; roi: number | null; runner: number | null; menang: number | null; masih_pegang: number | null; status: string; dinilai_pada: number | null; diperbarui: number;
}
export function deretWallet(chain: string, wallet: string, limit = 50, db: Database.Database = getDb()): WalletTokenRow[] {
  return db.prepare("SELECT * FROM wallet_token WHERE chain = ? AND wallet = ? ORDER BY masuk_ts DESC LIMIT ?").all(chain, wallet.startsWith("@") ? wallet.toLowerCase() : normalizeAddress(chain, wallet), limit) as WalletTokenRow[];
}
/** Baris wallet_token satu token (pembeli yang kita kenal), hanya masuk ≤ tsKini bila diberikan. */
export function pembeliToken(chain: string, ca: string, tsKini?: number, db: Database.Database = getDb()): WalletTokenRow[] {
  const caN = normalizeAddress(chain, ca);
  return (tsKini !== undefined
    ? db.prepare("SELECT * FROM wallet_token WHERE chain = ? AND ca = ? AND masuk_ts IS NOT NULL AND masuk_ts <= ? ORDER BY masuk_ts").all(chain, caN, tsKini)
    : db.prepare("SELECT * FROM wallet_token WHERE chain = ? AND ca = ? ORDER BY masuk_ts").all(chain, caN)) as WalletTokenRow[];
}

// ---------------------------------------------------------------------------------------------
// Tick lengkap (job "wallet-memori") & alat
// ---------------------------------------------------------------------------------------------
export interface HasilTick {
  ingest: HasilIngest[]; gabung: number; nilai: HasilNilai; profil: number; penuh: boolean; ms: number; hitung: Record<string, number>;
}

/** ingest semua sumber (berulang selama batch penuh & waktu tersisa) → gabung identitas → nilai → profil. */
export function jalankanWalletMemori(db: Database.Database, param: ParamWm = PARAM_WM_DEFAULT, opsi: { now?: number; anggaranMs?: number; penuh?: boolean; batasNilai?: number; sumber?: SumberWm[] } = {}): HasilTick {
  const mulai = Date.now();
  const now = opsi.now ?? mulai;
  const anggaran = opsi.anggaranMs ?? 20_000;
  const k = buatKonteks(db, param, now);
  const ingest: HasilIngest[] = [];
  for (const s of opsi.sumber ?? URUTAN_SUMBER) {
    let total = 0, habis = false, kursor = bacaKursor(db, s);
    while (!habis && Date.now() - mulai < anggaran) {
      const h = ingestWalletToken(k, s, kursor);
      total += h.nBaris; habis = h.habis; kursor = h.kursor;
      if (h.nBaris === 0) break;
    }
    ingest.push({ sumber: s, nBaris: total, kursor, habis });
  }
  const gabung = gabungIdentitas(k);
  let nilai: HasilNilai = { dinilai: 0, sementara: 0, tanpaData: 0, runner: 0, menang: 0 };
  let putaran = 0;
  while (putaran++ < 20 && Date.now() - mulai < anggaran * 1.5) {
    const h = nilaiWalletTokenTick(k, opsi.batasNilai ?? 500);
    nilai = { dinilai: nilai.dinilai + h.dinilai, sementara: nilai.sementara + h.sementara, tanpaData: nilai.tanpaData + h.tanpaData, runner: nilai.runner + h.runner, menang: nilai.menang + h.menang };
    if (h.dinilai + h.sementara + h.tanpaData < (opsi.batasNilai ?? 500)) break;
  }
  const terakhirPenuh = Number(kvBaca(db, "wm_profil_penuh_pada") ?? 0);
  const penuh = opsi.penuh ?? now - terakhirPenuh >= 24 * 3_600_000;
  const profil = segarkanWalletProfil(k, { penuh });
  // Rekam keadaan profil hari ini (1× / 24 jam) supaya pembacaan as-of di kemudian hari tidak melihat masa depan.
  const snap = simpanSnapshotProfil(db, now);
  if (snap.ditulis) k.hitung.snapshotProfil = snap.ditulis;
  return { ingest, gabung, nilai, profil, penuh, ms: Date.now() - mulai, hitung: k.hitung };
}

/** Job bot (index.ts "wallet-memori", tiap walletMemori.intervalMenit). DB saja. */
export async function walletMemoriTick(): Promise<void> {
  const h = jalankanWalletMemori(getDb(), paramDariConfig());
  const ringkasIngest = h.ingest.filter((i) => i.nBaris > 0).map((i) => `${i.sumber} ${i.nBaris}${i.habis ? "" : "+"}`).join(", ") || "tidak ada baris baru";
  logger.info({ ...h.nilai, profil: h.profil, gabung: h.gabung, penuh: h.penuh, ms: h.ms, hitung: h.hitung }, `wallet-memori: ingest ${ringkasIngest}`);
}
