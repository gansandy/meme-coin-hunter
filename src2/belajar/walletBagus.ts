// WALLET BAGUS — SATU ROSTER UNTUK SEMUA FITUR (3 Okt 2026, boss: "kol ini sebenarnya sama aja fungsinya dengan wallet. wallet bagus
// atau tidak. kalau wallet bagus dia beli di mana. fitur ini dijadikan 1 saja dengan data wallet. intinya wallet. jika dia kol ya
// tinggal ditambah dia keterangannya kol dan ada thesisnya untuk token yang dia pilih").
//
// Roster (DB/kv saja, TANPA jaringan) — dipakai Cek CA (/cek, dashboard), /wallet Telegram dan GET /api/v2/wallet/gabung:
//   (a) PILIHAN  kv dompet_pilihan (kategori 🌱🔁💎⚡, skor5, label) ∪ config dompetPilihan.wallets → tingkat "pilihan", bagus (pilihan boss).
//   (b) ROSTER   kv dompet_roster (penilaian perilaku 2 Okt, 150 teratas leaderboard Fomo; nama "<handle> (Fomo)") → tingkat "roster".
//   (c) FOMO     fomo_wallet tingkat DIPERCAYA (walletFomoTerpercaya; "cocok" = cocok ukuran saja TIDAK ikut) → tingkat "dipercaya".
//   KUALITAS (3 Okt 2026, SATU sumber dengan kartu Telegram & /cek — reviewer Astra): `penilaian` = nilaiDompetChain.penilaianDompet
//                (NILAI-POSISI-1, PER CHAIN; transfer masuk ber-modal = perolehan, token sampah dibuang). bagus = vonis UNTUNG yang belum kedaluwarsa, ATAU pengecualian
//                pemilik (pilihan boss; handle conviction.kolIkut / topTier.tambahan → "pilihan boss (…)") dengan vonis tetap ditampilkan.
//                UNTUNG_1_TOKEN / BELUM_JUAL_UNTUNG / RUGI → bagus=false dengan label jujur; DATA_KURANG = "belum ternilai"; tanpa baris =
//                "belum dinilai di <chain>". PnL 30 hari GMGN wallet_stats (pnl30, menggelembung) hanya DITAMPILKAN, bukan bukti/veto.
//                Kelas A/B, trader inti, rapor = keterangan statistik. bagus=false tetap tampil di filter kol/semua, TIDAK dihitung di Cek CA.
//   (d) dibuang: fomoWallet.walletBlokir & handle yang dibuang boss (uji.handleBlokir global + uji.handleBlokirChain per chain, kecuali
//                kolIkut — penilaiWalletTelegram.handleDiblokir, sama dengan rosterBagus) & WALLET BAHAYA kv dompet_bahaya (3 Okt 2026, rugger
//                daftar boss — tidak pernah bagus, bahkan bila ada di pilihan; tampil terpisah ⛔ di `bahaya` respons gabungan).
// Kunci pencocokan = kunciCa (EVM huruf kecil, Solana apa adanya). Satu wallet di beberapa sumber → sumber[] digabung.
// kol_fomo.wallet adalah alamat SETORAN Fomo (bukan wallet trading) → TIDAK PERNAH dibaca/dikembalikan modul ini.
//
// "Beli di mana" (beliTerakhirWallet): kueri titik BERINDEKS per wallet/handle — kol_alert (idx_kol_alert_handle), dt_tape
// (idx_dt_tape_wallet_ts), kol_fomo_events (idx_kfe_trader), fomo_wallet_tx & dompet_beli_alpha (indeks migrasi 165). Robinhood tidak
// punya kol_fomo_events (kolFomo.ts JARINGAN), jadi "beli di mana" RH hanya dari kol_alert, dt_tape & fomo_wallet_tx.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { getTokenByAddress } from "../db/repos.js";
import { kunciCa } from "../pipa/identitas.js";
import { logger } from "../util/logger.js";
import { buatNapas } from "../util/napas.js";
import { nilaiLolos, type BarisPnl } from "./dompetPnl.js";
import type { RaporKol } from "./kolRapor.js";
import { penilaianDompet, type PenilaianDompet } from "./nilaiDompetChain.js";
import { barisPilihanBoss, handleDiblokir, keteranganStatistik, muatKonteks, type VonisHandle } from "./penilaiWalletTelegram.js";
import { bahayaUntukChain, cariBahaya, daftarDompetBahaya, teksDaftarBahaya, type DompetBahaya } from "./dompetBahaya.js";

export type SumberWallet = "pilihan" | "riset" | "roster" | "fomo";
export interface KonteksKol {
  handle: string; inti: boolean; kelas: "A" | "B" | null; hitRunner: number | null; nDinilai: number | null;
  rapor: "bagus" | "sampah" | "cepatJual" | "netral" | "kurang" | null; followers: number | null; rank30: number | null; pnlFomo30Usd: number | null;
  winRate: number | null; handleX: string | null; xTerkonfirmasi: boolean;
}
export interface AnggotaWalletBagus {
  kunci: string; /* `${chain}|${kunciCa(chain, wallet)}` */ chain: string; wallet: string; nama: string;
  kategori: string; /* emoji 🌱🔁💎⚡ */ skor5: number | null; sumber: SumberWallet[]; handles: string[]; tingkat: "pilihan" | "roster" | "dipercaya";
  /** grup wallet yang boss track di GMGN (Good Whale / Scalper / Pendukung / Whale Scalp) — kv dompet_pilihan.grupBoss; absen = bukan pilihan boss */
  grupBoss?: string | null;
  bagus: boolean; alasanBagus: string[]; kol: KonteksKol | null;
  /** 3 Okt 2026: penilaian NILAI-POSISI-1 wallet ini DI CHAIN INI (satu sumber kualitas; vonis, angka, dicekPada, kedaluwarsa, metode) */
  penilaian?: PenilaianDompet;
}
/** jualUsd (3 Okt 2026, aditif): null = baris lama tanpa jual_usd → nilaiLolos selalu menolak; TIDAK dipakai sebagai bukti veto. */
export interface Pnl30 { usd: number | null; modalUsd: number | null; rasio: number | null; winrate: number | null; lolos: boolean; dicekPada: number; jualUsd?: number | null }
export interface BeliWallet {
  chain: string; ca: string; simbol: string | null; ts: number; usd: number | null; mcMasuk: number | null; mcKini: number | null;
  mcKiniPada: number | null; untungPct: number | null; sumber: "kol_alert" | "dt_tape" | "kol_fomo" | "fomo_wallet_tx" | "dompet_beli_alpha"; handle: string | null;
  thesis: null | { handle: string; teks: string; pada: number; jenis: string };
}
export interface WalletGabung extends AnggotaWalletBagus { pnl30: Pnl30 | null; beliTerakhir: BeliWallet[]; terakhirAktif: number | null }
export interface ResponsWalletGabung {
  pada: number; dariCache: boolean; filter: string; chain: string;
  ringkas: { total: number; bagus: number; kol: number; perChain: Record<string, number>; perSumber: { pilihan: number; roster: number; fomo: number }; aktif24j: number; punyaPnl30: number;
    /** 3 Okt 2026: wallet yang sudah punya vonis NILAI-POSISI-1 (bukan "belum dinilai") */
    punyaVonis?: number;
    /** 3 Okt 2026 (agen sambung): jumlah wallet per vonis tampilan (UNTUNG … BELUM_DINILAI) + kedaluwarsa — chip filter dashboard */
    perVonis?: Record<string, number>; kedaluwarsa?: number;
    /** 3 Okt 2026 (aditif, kepala tab Wallet): umur bukti — dicekPada terbaru & tertua di antara wallet yang sudah dinilai (null = belum ada),
     *  jumlah wallet di daftar ini, dan jumlah yang pengambilan terakhirnya gagal */
    buktiTerbaru?: number | null; buktiTertua?: number | null; nDaftar?: number; nGagal?: number };
  wallet: WalletGabung[];
  beli24j: Array<BeliWallet & { kunci: string; nama: string; kategori: string; kolHandle: string | null; bagus: boolean }>;
  /** 3 Okt 2026 (opsional demi cache lama): WALLET BAHAYA kv dompet_bahaya yang berlaku di chain filter ini — tampil terpisah ⛔, tidak
   *  pernah masuk `wallet` (roster bagus/kandidat). */
  bahaya?: DompetBahaya[];
}

const JAM = 3_600_000;
const HARI = 24 * JAM;
const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const bersihHandle = (h: string | null | undefined): string => String(h ?? "").trim().replace(/^@/, "");
const pendek = (w: string): string => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

/** kv dibaca dari `db` yang diberikan (bukan getDb) supaya uji in-memory & pemanggil ber-db konsisten. */
function kvJson<T>(db: Database.Database, key: string, fallback: T): T {
  try {
    const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as T) : fallback;
  } catch { return fallback; }
}

// Statement disiapkan sekali per (db, sql) — beliTerakhirWallet dipanggil ±400× per muat halaman Wallet.
const stmtCache = new WeakMap<Database.Database, Map<string, Database.Statement>>();
function siap(db: Database.Database, sql: string): Database.Statement | null {
  let m = stmtCache.get(db);
  if (!m) { m = new Map(); stmtCache.set(db, m); }
  const ada = m.get(sql);
  if (ada) return ada;
  try { const s = db.prepare(sql); m.set(sql, s); return s; } catch { return null; } // tabel opsional belum ada di DB ini
}

// ---------------------------------------------------------------------------------------------------------------------
// Konteks KOL per handle (dibaca SEKALI per panggilan)
// ---------------------------------------------------------------------------------------------------------------------
/** Peta handle (huruf kecil) → konteks KOL: kol_fomo (follower/rank/PnL Fomo), kv trader_kelas, kv trader_inti, kv kol_rapor,
 *  kol_roster (handle X). null bila handle tidak dikenal di sumber mana pun. kol_fomo.wallet (alamat SETORAN) tidak dibaca. */
export function bacaKonteksKol(db: Database.Database = getDb()): (handle: string) => KonteksKol | null {
  const fomo = new Map<string, { followers: number | null; rank30: number | null; pnl30: number | null; winRate: number | null }>();
  try {
    for (const r of db.prepare("SELECT handle, followers, pnl_30d_usd, rank_30d, win_rate FROM kol_fomo WHERE handle IS NOT NULL").all() as Array<{ handle: string; followers: number | null; pnl_30d_usd: number | null; rank_30d: number | null; win_rate: number | null }>) {
      const h = bersihHandle(r.handle).toLowerCase();
      if (!h) continue;
      const lama = fomo.get(h);
      if (lama && (lama.followers ?? 0) >= (r.followers ?? 0)) continue; // handle ganda → baris dengan follower terbanyak
      fomo.set(h, { followers: n(r.followers), rank30: n(r.rank_30d), pnl30: n(r.pnl_30d_usd), winRate: n(r.win_rate) });
    }
  } catch { /* tabel opsional */ }
  const kelas = kvJson<Record<string, { kelas?: string; hitRunner?: number; n?: number }>>(db, "trader_kelas", {});
  const inti = new Set(kvJson<string[]>(db, "trader_inti", []).map((h) => bersihHandle(h).toLowerCase()));
  const rapor = kvJson<Record<string, RaporKol>>(db, "kol_rapor", {});
  const rosterX = new Map<string, { handleX: string; xTerkonfirmasi: boolean }>();
  try {
    for (const r of db.prepare("SELECT handle_x, handle_fomo, x_terkonfirmasi FROM kol_roster WHERE handle_fomo IS NOT NULL").all() as Array<{ handle_x: string; handle_fomo: string; x_terkonfirmasi: number }>) {
      const h = bersihHandle(r.handle_fomo).toLowerCase();
      if (h && !rosterX.has(h)) rosterX.set(h, { handleX: r.handle_x, xTerkonfirmasi: r.x_terkonfirmasi === 1 });
    }
  } catch { /* tabel opsional */ }
  return (handle: string): KonteksKol | null => {
    const asli = bersihHandle(handle);
    const h = asli.toLowerCase();
    if (!h) return null;
    const f = fomo.get(h), k = kelas[h], r = rapor[h], x = rosterX.get(h), i = inti.has(h);
    if (!f && !k && !r && !x && !i) return null;
    return {
      handle: asli, inti: i, kelas: k?.kelas === "A" || k?.kelas === "B" ? k.kelas : null, hitRunner: n(k?.hitRunner), nDinilai: n(k?.n) ?? n(r?.nDinilai),
      rapor: r?.label ?? null, followers: f?.followers ?? null, rank30: f?.rank30 ?? null, pnlFomo30Usd: f?.pnl30 ?? null, winRate: f?.winRate ?? null,
      handleX: x?.handleX ?? null, xTerkonfirmasi: !!x?.xTerkonfirmasi,
    };
  };
}

/** Konteks kosong untuk handle KOL yang belum dikenal (trader Fomo/copyfomo tetap KOL walau tanpa rapor/kelas). */
export const konteksKolKosong = (handle: string): KonteksKol => ({
  handle: bersihHandle(handle), inti: false, kelas: null, hitRunner: null, nDinilai: null, rapor: null, followers: null, rank30: null, pnlFomo30Usd: null,
  winRate: null, handleX: null, xTerkonfirmasi: false,
});

/** Alasan "tidak bagus" dari vonis handle (3 Okt 2026): asal vonis apa adanya — asal[0] sudah kalimat kualitas per chain
 *  ("❔ belum dinilai di robinhood …", "📉 rugi beli sendiri …"); tanpa vonis → "belum dinilai". */
export const alasanTidakBagus = (v: VonisHandle | null | undefined): string[] => (v ? [...v.asal] : ["❔ belum dinilai"]);

/** Kategori wallet (kv dompet_pilihan/dompet_roster, penilaian 2 Okt) → teks: boss "semua wallet2 bagus ada keterangannya". */
const NAMA_KATEGORI: Array<[string, string]> = [["🌱", "early/insider"], ["🔁", "repeat winner"], ["💎", "conviction holder"], ["⚡", "flip"]];
export function teksKategori(kategori: string | null | undefined): string {
  const k = String(kategori ?? "");
  return NAMA_KATEGORI.filter(([e]) => k.includes(e)).map(([, t]) => t).join(", ");
}
export const LEGENDA_KATEGORI = "🌱 early/insider · 🔁 repeat winner · 💎 conviction holder · ⚡ flip";

// ---------------------------------------------------------------------------------------------------------------------
// PnL 30 hari (dompet_pnl, job dompet-pnl — GMGN wallet_stats; perkiraan, bisa menggelembung)
// ---------------------------------------------------------------------------------------------------------------------
/** Lookup PK dompet_pnl (wallet apa adanya ATAU kunciCa). null = belum pernah dicek. */
export function pnl30Wallet(db: Database.Database, chain: string, wallet: string): Pnl30 | null {
  const varian = [...new Set([wallet, kunciCa(chain, wallet)])];
  const st = siap(db, `SELECT pnl30_usd, modal_usd, rasio, winrate, jual_usd, dicek_pada FROM dompet_pnl WHERE chain = ? AND wallet IN (${varian.map(() => "?").join(", ")}) ORDER BY dicek_pada DESC LIMIT 1`);
  if (!st) return null;
  const r = st.get(chain, ...varian) as (BarisPnl & { winrate: number | null; dicek_pada: number }) | undefined;
  if (!r) return null;
  return { usd: n(r.pnl30_usd), modalUsd: n(r.modal_usd), rasio: n(r.rasio), winrate: n(r.winrate), lolos: nilaiLolos(r), dicekPada: r.dicek_pada, jualUsd: n(r.jual_usd) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Roster gabungan
// ---------------------------------------------------------------------------------------------------------------------
interface BarisKvDompet { chain?: string; wallet?: string; nama?: string; label?: string; kategori?: string; skor5?: number }

/** Roster wallet bagus (semua chain, atau satu chain). Kunci Map = `${chain}|${kunciCa(chain, wallet)}`. */
export function daftarWalletBagus(chain?: string, db: Database.Database = getDb(), kolFn?: (h: string) => KonteksKol | null): Map<string, AnggotaWalletBagus> {
  const cfg = getConfig();
  const kol = kolFn ?? bacaKonteksKol(db);
  const out = new Map<string, AnggotaWalletBagus>();
  const cocokChain = (c: string | undefined): c is string => !!c && (!chain || c === chain);
  const ambil = (c: string, wallet: string, tingkat: AnggotaWalletBagus["tingkat"], nama: string): AnggotaWalletBagus => {
    const kunci = `${c}|${kunciCa(c, wallet)}`;
    let a = out.get(kunci);
    if (!a) {
      a = { kunci, chain: c, wallet: wallet.trim(), nama, kategori: "", skor5: null, sumber: [], handles: [], tingkat, bagus: false, alasanBagus: [], kol: null };
      out.set(kunci, a);
    }
    return a;
  };
  const tambahHandle = (a: AnggotaWalletBagus, h: string): void => { const b = bersihHandle(h); if (b && !a.handles.some((x) => x.toLowerCase() === b.toLowerCase())) a.handles.push(b); };
  const tambahSumber = (a: AnggotaWalletBagus, s: SumberWallet): void => { if (!a.sumber.includes(s)) a.sumber.push(s); };
  const tambahAlasan = (a: AnggotaWalletBagus, x: string): void => { if (!a.alasanBagus.includes(x)) a.alasanBagus.push(x); };

  // (a) PILIHAN: config (label) + kv dompet_pilihan (nama/label/kategori/skor5). Nama tampilan = nama ?? label kv — sama dengan
  //     blok /cek 2 Okt (dompetDiToken) yang sudah dilihat boss; label "@handle" juga menjadi handle KOL.
  const kvPilihan = kvJson<BarisKvDompet[]>(db, "dompet_pilihan", []);
  // 3 Okt 2026 (boss: "Saya ga pernah pilih itu"): baris kv TANPA grupBoss = riset bot 2 Okt → tingkat roster, harus vonis UNTUNG
  const kvArr = Array.isArray(kvPilihan) ? kvPilihan : [];
  for (const w of kvArr.filter((x) => !barisPilihanBoss(x as { grupBoss?: unknown }))) {
    if (!w?.wallet || !cocokChain(w.chain)) continue;
    const namaMentah = String(w.nama ?? w.label ?? "").trim();
    const a = ambil(w.chain, w.wallet, "roster", bersihHandle(namaMentah) || pendek(w.wallet.trim()));
    if (namaMentah && a.nama === pendek(a.wallet)) a.nama = bersihHandle(namaMentah);
    if (w.kategori && !a.kategori) a.kategori = String(w.kategori);
    if (a.skor5 === null && n(w.skor5) !== null) a.skor5 = n(w.skor5);
    for (const t of [w.label, w.nama]) if (typeof t === "string" && t.trim().startsWith("@")) tambahHandle(a, t);
    tambahSumber(a, "riset");
  }
  for (const w of [...(cfg.dompetPilihan.wallets as BarisKvDompet[]), ...kvArr.filter((x) => barisPilihanBoss(x as { grupBoss?: unknown }))]) {
    if (!w?.wallet || !cocokChain(w.chain)) continue;
    const namaMentah = String(w.nama ?? w.label ?? "").trim();
    const a = ambil(w.chain, w.wallet, "pilihan", bersihHandle(namaMentah) || pendek(w.wallet.trim()));
    if (namaMentah && (a.nama === pendek(a.wallet) || !a.sumber.includes("pilihan"))) a.nama = bersihHandle(namaMentah);
    if (w.kategori && !a.kategori) a.kategori = String(w.kategori);
    if (a.skor5 === null && n(w.skor5) !== null) a.skor5 = n(w.skor5);
    for (const t of [w.label, w.nama]) if (typeof t === "string" && t.trim().startsWith("@")) tambahHandle(a, t);
    a.tingkat = "pilihan";
    const grup = (w as { grupBoss?: unknown }).grupBoss;
    if (typeof grup === "string" && grup.trim()) a.grupBoss = grup.trim();
    tambahSumber(a, "pilihan");
  }

  // (b) ROSTER Fomo (kv dompet_roster): nama "<handle> (Fomo)" → handle tanpa akhiran
  const kvRoster = kvJson<BarisKvDompet[]>(db, "dompet_roster", []);
  for (const w of Array.isArray(kvRoster) ? kvRoster : []) {
    if (!w?.wallet || !cocokChain(w.chain)) continue;
    const handle = bersihHandle(String(w.nama ?? w.label ?? "").replace(/\s*\(Fomo\)\s*$/i, ""));
    const a = ambil(w.chain, w.wallet, "roster", handle || pendek(w.wallet.trim()));
    if (a.tingkat !== "pilihan") { a.tingkat = "roster"; if (handle) a.nama = handle; }
    if (w.kategori && !a.kategori) a.kategori = String(w.kategori);
    if (a.skor5 === null && n(w.skor5) !== null) a.skor5 = n(w.skor5);
    if (handle) tambahHandle(a, handle);
    tambahSumber(a, "roster");
  }

  // (c) FOMO dipercaya (fomoscan / ≥ 2 bukti on-chain — db/fomoWallet.ts nilaiWallet; tingkat "cocok" = cocok ukuran saja, TIDAK ikut)
  let chainsFomo: string[] = [];
  try { chainsFomo = (db.prepare("SELECT DISTINCT chain FROM fomo_wallet").all() as Array<{ chain: string }>).map((r) => r.chain).filter((c) => cocokChain(c)); } catch { chainsFomo = []; }
  for (const c of chainsFomo) {
    for (const r of walletFomoTerpercaya(c, cfg.fomoWallet.minHits)) {
      const a = ambil(c, r.wallet, "dipercaya", bersihHandle(r.handle));
      tambahHandle(a, r.handle);
      tambahSumber(a, "fomo");
    }
  }

  // (d) blokir — wallet busuk & handle yang dibuang boss (global + per chain, kecuali kolIkut); sama dengan rosterBagus & vonisHandle
  const konteksP = muatKonteks(db);
  const walletBlokir = new Set(cfg.fomoWallet.walletBlokir.map((w) => w.trim().toLowerCase()));
  const bahaya = daftarDompetBahaya(db);
  for (const [k, a] of out) if (walletBlokir.has(a.wallet.toLowerCase()) || a.handles.some((h) => handleDiblokir(h, a.chain, konteksP)) || cariBahaya(a.chain, a.wallet, db, bahaya)) out.delete(k);

  // Konteks KOL + KUALITAS (3 Okt 2026: SATU sumber — penilaian NILAI-POSISI-1 wallet ini di chain ini; pengecualian pemilik ditandai)
  const kecuali = (h: string): string | null => {
    const x = h.toLowerCase();
    return konteksP.kolIkut.has(x) ? `kolIkut @${h}` : konteksP.tambahan.has(x) ? `topTier.tambahan @${h}` : null;
  };
  for (const a of out.values()) {
    const konteks = a.handles.map((h) => kol(h)).filter((k): k is KonteksKol => k !== null);
    const dariFomo = a.sumber.includes("fomo") || a.sumber.includes("roster");
    a.kol = konteks[0] ?? (dariFomo && a.handles[0] ? konteksKolKosong(a.handles[0]) : null);
    if (a.tingkat === "dipercaya" && a.handles[0] && a.nama !== a.handles[0]) a.nama = a.handles[0];
    a.penilaian = penilaianDompet(a.chain, a.wallet, db);
    const ket = [...new Set(a.handles.flatMap((h) => keteranganStatistik(h.toLowerCase(), konteksP)))];
    const pemilik = a.handles.map(kecuali).find((x): x is string => !!x) ?? null;
    if (a.tingkat === "pilihan" || pemilik) {
      a.bagus = true;
      a.alasanBagus = [a.tingkat === "pilihan" ? "pilihan boss" : `pilihan boss (${pemilik})`, a.penilaian.label, ...ket];
    } else if (a.penilaian.bagus) {
      a.bagus = true;
      a.alasanBagus = [a.penilaian.ringkas, ...ket];
    } else {
      a.bagus = false;
      a.alasanBagus = [a.penilaian.label, ...ket];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Beli terakhir per wallet ("beli di mana")
// ---------------------------------------------------------------------------------------------------------------------
export interface OpsiBeli {
  sejakMs: number; maks: number;
  /** handle huruf kecil → trader_id kol_fomo (dibangun sekali per muat; tanpa ini dibaca dari DB per panggilan) */
  traderId?: Map<string, string[]>;
  /** memo per muat: token (chain|ca) & thesis (ca|handle) */
  memoToken?: Map<string, { simbol: string | null; mc: number | null; pada: number | null }>;
  memoThesis?: Map<string, BeliWallet["thesis"]>;
}

/** handle huruf kecil → trader_id kol_fomo (tabel kecil, dibaca penuh sekali). */
export function petaTraderId(db: Database.Database = getDb()): Map<string, string[]> {
  const out = new Map<string, string[]>();
  try {
    for (const r of db.prepare("SELECT trader_id, handle FROM kol_fomo WHERE handle IS NOT NULL").all() as Array<{ trader_id: string; handle: string }>) {
      const h = bersihHandle(r.handle).toLowerCase();
      if (!h) continue;
      const l = out.get(h) ?? [];
      if (!l.includes(r.trader_id)) l.push(r.trader_id);
      out.set(h, l);
    }
  } catch { /* tabel opsional */ }
  return out;
}

const potongTeks = (s: string | null | undefined, maks: number): string => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > maks ? t.slice(0, maks - 1) + "…" : t; };

/** Thesis terakhir handle KOL untuk satu CA: thesis_kol (idx_thesis_ca), cadangan buku_call aksi 'thesis' (idx_buku_call_ca_caller_aksi). */
export function thesisHandleCa(db: Database.Database, chain: string, ca: string, handle: string): BeliWallet["thesis"] {
  const h = bersihHandle(handle).toLowerCase();
  if (!h || !ca) return null;
  const t = siap(db, "SELECT handle, pada, teks, jenis FROM thesis_kol WHERE (ca = ? OR ca = lower(?)) AND lower(handle) = ? ORDER BY pada DESC LIMIT 1")
    ?.get(ca, ca, h) as { handle: string; pada: number; teks: string | null; jenis: string | null } | undefined;
  if (t && t.teks) return { handle: t.handle, teks: potongTeks(t.teks, 200), pada: t.pada, jenis: t.jenis ?? "baru" };
  const b = siap(db, "SELECT pada, teks FROM buku_call WHERE ca = ? AND caller = ? AND aksi = 'thesis' ORDER BY pada DESC LIMIT 1")
    ?.get(kunciCa(chain, ca), h) as { pada: number; teks: string | null } | undefined;
  if (b && b.teks) return { handle: bersihHandle(handle), teks: potongTeks(b.teks, 200), pada: b.pada, jenis: "thesis" };
  return null;
}

/** Beli terakhir satu wallet (≤ maks, ts ≥ sejakMs), dari 5 sumber berindeks, dedup per CA dalam 2 menit, terbaru dulu. */
export function beliTerakhirWallet(a: AnggotaWalletBagus, o: OpsiBeli, db: Database.Database = getDb()): BeliWallet[] {
  const maks = Math.max(1, Math.floor(o.maks));
  const varian = [...new Set([a.wallet, kunciCa(a.chain, a.wallet)])];
  const tanya = varian.map(() => "?").join(", ");
  const mentah: Array<Omit<BeliWallet, "mcKini" | "mcKiniPada" | "untungPct" | "thesis">> = [];
  const handles = a.handles.length ? a.handles : a.kol ? [a.kol.handle] : [];
  // 1) kol_alert per handle (ejaan persis fomo_wallet/roster; idx_kol_alert_handle)
  for (const h of handles) {
    const rows = siap(db, "SELECT pada, handle, symbol, ca, size_usd, mcap_usd FROM kol_alert WHERE handle = ? AND arah = 'beli' AND chain = ? AND pada >= ? AND ca IS NOT NULL ORDER BY pada DESC LIMIT ?")
      ?.all(h, a.chain, o.sejakMs, maks) as Array<{ pada: number; handle: string; symbol: string | null; ca: string; size_usd: number | null; mcap_usd: number | null }> | undefined;
    for (const r of rows ?? []) mentah.push({ chain: a.chain, ca: r.ca, simbol: r.symbol, ts: r.pada, usd: n(r.size_usd), mcMasuk: n(r.mcap_usd), sumber: "kol_alert", handle: r.handle });
  }
  // 2) dt_tape (degentape) per alamat (idx_dt_tape_wallet_ts)
  for (const r of (siap(db, `SELECT ts, token, symbol, usd, mcap, handle FROM dt_tape WHERE wallet_chain IN (${tanya}) AND ts >= ? AND side = 'buy' AND kind = 'swap' AND chain = ? ORDER BY ts DESC LIMIT ?`)
    ?.all(...varian, o.sejakMs, a.chain, maks) ?? []) as Array<{ ts: number; token: string | null; symbol: string | null; usd: number | null; mcap: number | null; handle: string | null }>) {
    if (r.token) mentah.push({ chain: a.chain, ca: r.token, simbol: r.symbol, ts: r.ts, usd: n(r.usd), mcMasuk: n(r.mcap), sumber: "dt_tape", handle: r.handle ? bersihHandle(r.handle) : null });
  }
  // 3) kol_fomo_events per trader_id (idx_kfe_trader) — trader_id dari kol_fomo per handle
  const peta = o.traderId ?? (handles.length ? petaTraderId(db) : new Map<string, string[]>());
  for (const h of handles) {
    for (const id of peta.get(bersihHandle(h).toLowerCase()) ?? []) {
      for (const r of (siap(db, "SELECT occurred_at, handle, chain, token_address, ticker, usd_value, mcap_usd FROM kol_fomo_events WHERE trader_id = ? AND occurred_at >= ? AND type = 'buy' AND chain = ? ORDER BY occurred_at DESC LIMIT ?")
        ?.all(id, o.sejakMs, a.chain, maks) ?? []) as Array<{ occurred_at: number; handle: string | null; chain: string; token_address: string; ticker: string | null; usd_value: number | null; mcap_usd: number | null }>) {
        mentah.push({ chain: a.chain, ca: r.token_address, simbol: r.ticker, ts: r.occurred_at, usd: n(r.usd_value), mcMasuk: n(r.mcap_usd), sumber: "kol_fomo", handle: r.handle ? bersihHandle(r.handle) : h });
      }
    }
  }
  // 4) fomo_wallet_tx (beli terverifikasi; indeks migrasi 165)
  for (const r of (siap(db, `SELECT ts, token_address, usd, handle FROM fomo_wallet_tx WHERE chain = ? AND wallet IN (${tanya}) AND ts >= ? AND verifikasi = 'beli' ORDER BY ts DESC LIMIT ?`)
    ?.all(a.chain, ...varian, o.sejakMs, maks) ?? []) as Array<{ ts: number; token_address: string; usd: number | null; handle: string | null }>) {
    mentah.push({ chain: a.chain, ca: r.token_address, simbol: null, ts: r.ts, usd: n(r.usd), mcMasuk: null, sumber: "fomo_wallet_tx", handle: r.handle ? bersihHandle(r.handle.replace(/^KANDIDAT:/, "")) : null });
  }
  // 5) dompet_beli_alpha (beli pertama per token yang direkam dompet-sinyal; indeks migrasi 165)
  for (const r of (siap(db, `SELECT ts, ca, usd FROM dompet_beli_alpha WHERE chain = ? AND wallet IN (${tanya}) AND ts >= ? ORDER BY ts DESC LIMIT ?`)
    ?.all(a.chain, ...varian, o.sejakMs, maks) ?? []) as Array<{ ts: number; ca: string; usd: number | null }>) {
    mentah.push({ chain: a.chain, ca: r.ca, simbol: null, ts: r.ts, usd: n(r.usd), mcMasuk: null, sumber: "dompet_beli_alpha", handle: null });
  }

  // dedup: CA sama (kunciCa) & selisih < 2 menit = satu beli; urutan sumber di atas = prioritas, field kosong diisi sumber berikutnya
  const DEDUP_MS = 2 * 60_000;
  const gabung: typeof mentah = [];
  for (const b of mentah) {
    const k = kunciCa(a.chain, b.ca);
    const sama = gabung.find((x) => kunciCa(a.chain, x.ca) === k && Math.abs(x.ts - b.ts) < DEDUP_MS);
    if (!sama) { gabung.push({ ...b }); continue; }
    sama.simbol ??= b.simbol; sama.usd ??= b.usd; sama.mcMasuk ??= b.mcMasuk; sama.handle ??= b.handle;
  }
  gabung.sort((x, y) => y.ts - x.ts);
  const memoT = o.memoToken ?? new Map<string, { simbol: string | null; mc: number | null; pada: number | null }>();
  const memoTh = o.memoThesis ?? new Map<string, BeliWallet["thesis"]>();
  const kolHandles = new Set([...(a.kol ? [a.kol.handle] : []), ...(a.sumber.includes("fomo") || a.sumber.includes("roster") ? a.handles : [])].map((h) => h.toLowerCase()));
  return gabung.slice(0, maks).map((b) => {
    const kt = `${a.chain}|${kunciCa(a.chain, b.ca)}`;
    let tok = memoT.get(kt);
    if (!tok) {
      const t = getTokenByAddress(a.chain, b.ca);
      tok = { simbol: t?.symbol ?? null, mc: n(t?.mcap_usd), pada: n(t?.last_updated_at) };
      memoT.set(kt, tok);
    }
    // thesis hanya untuk handle KOL
    const h = (b.handle ?? (a.kol ? a.kol.handle : null));
    let thesis: BeliWallet["thesis"] = null;
    if (h && kolHandles.has(h.toLowerCase())) {
      const kth = `${kunciCa(a.chain, b.ca)}|${h.toLowerCase()}`;
      if (memoTh.has(kth)) thesis = memoTh.get(kth) ?? null;
      else { thesis = thesisHandleCa(db, a.chain, b.ca, h); memoTh.set(kth, thesis); }
    }
    const untungPct = b.mcMasuk && b.mcMasuk > 0 && tok.mc && tok.mc > 0 ? (tok.mc / b.mcMasuk - 1) * 100 : null;
    return { ...b, simbol: b.simbol ?? tok.simbol, mcKini: tok.mc, mcKiniPada: tok.pada, untungPct, thesis };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Halaman Wallet gabungan (GET /api/v2/wallet/gabung, /wallet Telegram)
// ---------------------------------------------------------------------------------------------------------------------
export const BATAS_WALLET_GABUNG = {
  cacheMs: 5 * 60_000,     // spek 3 Okt: cache memori 5 menit per filter|chain (±2–4 rb kueri titik per muat)
  maksWallet: 400,         // spek 3 Okt
  beliPerWallet: 3,        // ≤ 3 beli terakhir per wallet …
  jendelaBeliHari: 7,      // … dalam 7 hari
  maksBeli24j: 150,        // gabungan beli 24 jam
  ambilPerWallet: 10,      // baris per sumber per wallet (≥ beliPerWallet, supaya beli 24 jam wallet aktif ikut terkumpul)
};
const cacheGabung = new Map<string, { pada: number; r: ResponsWalletGabung }>();
export function _resetCacheWalletGabung(): void { cacheGabung.clear(); }

/** Urutan: pilihan boss → bagus (vonis UNTUNG) → sudah dinilai (bukan bagus) → belum dinilai. Kelas A tidak lagi menaikkan urutan. */
const peringkat = (a: AnggotaWalletBagus): number =>
  a.tingkat === "pilihan" ? 0 : a.bagus ? 1 : a.penilaian?.vonis !== "BELUM_DINILAI" ? 2 : 3;

/** Murni (3 Okt 2026): umur bukti penilaian untuk kepala tab Wallet — dicekPada terbaru/tertua, jumlah daftar, jumlah gagal terakhir. */
export function umurBukti(wallet: Array<Pick<AnggotaWalletBagus, "penilaian">>): { buktiTerbaru: number | null; buktiTertua: number | null; nDaftar: number; nGagal: number } {
  const t = wallet.map((w) => w.penilaian?.dicekPada ?? null).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return {
    buktiTerbaru: t.length ? Math.max(...t) : null,
    buktiTertua: t.length ? Math.min(...t) : null,
    nDaftar: wallet.length,
    nGagal: wallet.filter((w) => !!w.penilaian?.gagalTerakhir).length,
  };
}

type OpsiGabung = { filter: "bagus" | "kol" | "semua"; chain: string; nowMs?: number };
const segarCache = (kunci: string, nowMs: number): { pada: number; r: ResponsWalletGabung } | null => {
  const c = cacheGabung.get(kunci);
  return c && nowMs - c.pada >= 0 && nowMs - c.pada < BATAS_WALLET_GABUNG.cacheMs ? c : null;
};
/** Sinkron (uji, /wallet Telegram). Dashboard memakai kumpulkanWalletGabungAsync — jalur yang sama, dicicil. */
export function kumpulkanWalletGabung(o: OpsiGabung, db: Database.Database = getDb()): ResponsWalletGabung {
  const nowMs = o.nowMs ?? Date.now();
  const c = segarCache(`${o.filter}|${o.chain}`, nowMs);
  if (c) return { ...c.r, dariCache: true };
  const g = hitungWalletGabung(o, nowMs, db);
  let x = g.next();
  while (!x.done) x = g.next();
  return x.value;
}
// 5 Okt 2026 (Astra, review FE berat P1): GET Ringkasan/Wallet dulu menghitung ulang roster (±400 wallet × beberapa kueri) SINKRON saat cache
// habis — event loop bot (proses yang sama dengan API) berhenti selama itu. Versi async: (1) napas ke event loop tiap ±40 ms, (2) satu
// perhitungan per kunci (Ringkasan & Wallet berbagi), (3) bolehBasi → cache lama dikirim SEGERA dengan tanda basi + pada (umur jujur)
// sementara perhitungan baru berjalan di belakang.
const sedangDihitung = new Map<string, Promise<ResponsWalletGabung>>();
export async function kumpulkanWalletGabungAsync(o: OpsiGabung & { bolehBasi?: boolean }, db: Database.Database = getDb()): Promise<ResponsWalletGabung & { basi?: boolean }> {
  const nowMs = o.nowMs ?? Date.now();
  const kunci = `${o.filter}|${o.chain}`;
  const c = segarCache(kunci, nowMs);
  if (c) return { ...c.r, dariCache: true };
  let p = sedangDihitung.get(kunci);
  if (!p) {
    p = (async () => {
      const t0 = Date.now(), napas = buatNapas(40);
      const g = hitungWalletGabung(o, nowMs, db);
      let x = g.next();
      while (!x.done) { await napas(); x = g.next(); }
      const ms = Date.now() - t0;
      if (ms >= 1000) logger.info({ ms, kunci, nWallet: x.value.wallet.length, nBeli24j: x.value.beli24j.length }, `roster wallet dihitung ulang ${ms} ms (dicicil)`);
      return x.value;
    })().finally(() => sedangDihitung.delete(kunci));
    sedangDihitung.set(kunci, p);
  }
  const lama = cacheGabung.get(kunci);
  if (o.bolehBasi && lama) { p.catch(() => undefined); return { ...lama.r, dariCache: true, basi: true }; }
  return p;
}
function* hitungWalletGabung(o: OpsiGabung, nowMs: number, db: Database.Database): Generator<void, ResponsWalletGabung, void> {
  const kunciCache = `${o.filter}|${o.chain}`;
  const B = BATAS_WALLET_GABUNG;
  const semua = [...daftarWalletBagus(o.chain === "semua" ? undefined : o.chain, db).values()];
  const lolos = semua.filter((a) => (o.filter === "bagus" ? a.bagus : o.filter === "kol" ? a.kol !== null : true));
  const dipilih = [...lolos].sort((x, y) => peringkat(x) - peringkat(y) || x.kunci.localeCompare(y.kunci)).slice(0, B.maksWallet);
  const traderId = petaTraderId(db);
  const memoToken = new Map<string, { simbol: string | null; mc: number | null; pada: number | null }>();
  const memoThesis = new Map<string, BeliWallet["thesis"]>();
  const batas24 = nowMs - HARI;
  const beli24j: ResponsWalletGabung["beli24j"] = [];
  const dilihat24 = new Set<string>();
  const wallet: WalletGabung[] = [];
  for (const a of dipilih) {
    yield; // napas (versi async) — tiap wallet = beberapa kueri titik
    const beli = beliTerakhirWallet(a, { sejakMs: nowMs - B.jendelaBeliHari * HARI, maks: B.ambilPerWallet, traderId, memoToken, memoThesis }, db);
    for (const b of beli) {
      if (b.ts < batas24) continue;
      const kolHandle = b.handle ?? a.kol?.handle ?? null;
      const k = `${(kolHandle ?? a.kunci).toLowerCase()}|${kunciCa(a.chain, b.ca)}|${Math.floor(b.ts / 120_000)}`;
      if (dilihat24.has(k)) continue; // satu alert KOL yang terpasang ke dua wallet handle yang sama
      dilihat24.add(k);
      beli24j.push({ ...b, kunci: a.kunci, nama: a.nama, kategori: a.kategori, kolHandle, bagus: a.bagus });
    }
    wallet.push({ ...a, pnl30: pnl30Wallet(db, a.chain, a.wallet), beliTerakhir: beli.slice(0, B.beliPerWallet), terakhirAktif: beli[0]?.ts ?? null });
  }
  // 5 Okt 2026 (boss: beli dompet-sinyal tampil "$Ddmb…qarT · MC ? → kini ?"): simbol / MC kini yang kosong dilengkapi dari tabel tokens
  // (indeks chain+address, satu kueri per token unik). MC 0 di tokens = belum terukur → tetap null (bukan 0).
  {
    const stmt = db.prepare("SELECT symbol, mcap_usd, last_updated_at FROM tokens WHERE chain = ? AND address = ?");
    const memo = new Map<string, { symbol: string | null; mcap_usd: number | null; last_updated_at: number | null } | null>();
    for (const b of beli24j) {
      if (b.simbol && b.mcKini !== null) continue;
      const kunci = `${b.chain}|${b.ca}`;
      if (!memo.has(kunci)) {
        let row: { symbol: string | null; mcap_usd: number | null; last_updated_at: number | null } | undefined;
        for (const a of [...new Set([b.ca, b.ca.toLowerCase()])]) { row ??= stmt.get(b.chain, a) as typeof row; }
        memo.set(kunci, row ?? null);
      }
      const t = memo.get(kunci);
      if (!t) continue;
      if (!b.simbol && t.symbol) b.simbol = t.symbol;
      if (b.mcKini === null && t.mcap_usd && t.mcap_usd > 0) {
        b.mcKini = t.mcap_usd; b.mcKiniPada = t.last_updated_at ?? null;
        if (b.mcMasuk && b.mcMasuk > 0) b.untungPct = (t.mcap_usd / b.mcMasuk - 1) * 100;
      }
    }
  }
  wallet.sort((x, y) => peringkat(x) - peringkat(y) || (y.terakhirAktif ?? 0) - (x.terakhirAktif ?? 0) || x.kunci.localeCompare(y.kunci));
  beli24j.sort((x, y) => y.ts - x.ts);
  const perChain: Record<string, number> = {};
  for (const a of lolos) perChain[a.chain] = (perChain[a.chain] ?? 0) + 1;
  const r: ResponsWalletGabung = {
    pada: nowMs, dariCache: false, filter: o.filter, chain: o.chain,
    ringkas: {
      total: lolos.length, bagus: lolos.filter((a) => a.bagus).length, kol: lolos.filter((a) => a.kol !== null).length, perChain,
      perSumber: { pilihan: lolos.filter((a) => a.sumber.includes("pilihan")).length, roster: lolos.filter((a) => a.sumber.includes("roster")).length, fomo: lolos.filter((a) => a.sumber.includes("fomo")).length },
      aktif24j: wallet.filter((w) => (w.terakhirAktif ?? 0) >= batas24).length,
      punyaPnl30: wallet.filter((w) => w.pnl30 !== null && w.pnl30.usd !== null).length,
      punyaVonis: wallet.filter((w) => w.penilaian && w.penilaian.vonis !== "BELUM_DINILAI").length,
      perVonis: wallet.reduce<Record<string, number>>((m, w) => { const v = w.penilaian?.vonis ?? "BELUM_DINILAI"; m[v] = (m[v] ?? 0) + 1; return m; }, {}),
      kedaluwarsa: wallet.filter((w) => w.penilaian?.kedaluwarsa).length,
      ...umurBukti(wallet),
    },
    wallet,
    beli24j: beli24j.slice(0, B.maksBeli24j),
    bahaya: o.chain === "semua" ? daftarDompetBahaya(db) : bahayaUntukChain(o.chain, db),
  };
  cacheGabung.set(kunciCache, { pada: nowMs, r });
  return r;
}

// ---------------------------------------------------------------------------------------------------------------------
// Format (teks biasa, tanpa HTML)
// ---------------------------------------------------------------------------------------------------------------------
/** $ ringkas gaya Indonesia: $950 · $2,1 rb · $12,3 rb · $50 rb · $450 rb · $1,20 jt (desimal koma). */
export function usdId(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "?";
  const t = Math.abs(v), s = v < 0 ? "−" : "";
  const koma = (x: string) => x.replace(".", ",");
  if (t >= 1e6) return `${s}$${koma((t / 1e6).toFixed(2))} jt`;
  if (t >= 1e5) return `${s}$${Math.round(t / 1e3)} rb`;
  if (t >= 1e4) return `${s}$${koma((t / 1e3).toFixed(1)).replace(/,0$/, "")} rb`; // $12,3 rb · $50 rb
  if (t >= 1e3) return `${s}$${koma((t / 1e3).toFixed(1))} rb`;
  return `${s}$${Math.round(t)}`;
}
/** persen bertanda: +66 % · −12 % */
export const pctId = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : `${v >= 0 ? "+" : "−"}${Math.abs(v) >= 10 ? Math.round(Math.abs(v)) : Math.abs(v).toFixed(1).replace(".", ",")} %`);
/** "+$1,2 rb" / "−$300" */
export const usdTanda = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : `${v >= 0 ? "+" : ""}${usdId(v)}`);
export const lamaLalu = (ms: number | null, nowMs: number): string => {
  if (ms === null) return "?";
  const m = Math.max(0, (nowMs - ms) / 60_000);
  return m < 60 ? `${Math.round(m)} mnt lalu` : m < 48 * 60 ? `${Math.round(m / 60)} j lalu` : `${Math.round(m / 1440)} hari lalu`;
};

/** Label sumber/KOL singkat: "pilihan · conviction holder" · "roster" · "KOL @h kelas A inti · rapor bagus · X @hx · 12,3 rb follower".
 *  3 Okt 2026: kategori ditulis dengan kata (boss: "semua wallet2 bagus ada keterangannya"); wallet tidak bagus → "✗ <alasan>". */
export function labelSumberWallet(a: { sumber: string[]; kol: KonteksKol | null; bagus?: boolean; alasanBagus?: string[]; kategori?: string }): string {
  const t: string[] = [];
  if (a.sumber.includes("pilihan")) t.push("pilihan");
  if (a.sumber.includes("riset")) t.push("riset bot");
  if (a.sumber.includes("roster")) t.push("roster");
  const kat = teksKategori(a.kategori);
  if (kat) t.push(kat);
  if (a.kol) {
    const k = a.kol;
    const x = k.handleX && k.handleX.toLowerCase() !== k.handle.toLowerCase() ? ` · X @${k.handleX}${k.xTerkonfirmasi ? " ✔" : ""}` : k.handleX && k.xTerkonfirmasi ? " · X ✔" : "";
    // kelas A/B, inti, rapor = STATISTIK harga sesudah alert (bukan bukti untung) — ditulis begitu
    const stat = [k.kelas ? `kelas ${k.kelas}` : "", k.inti ? "inti" : "", k.rapor && k.rapor !== "kurang" ? `rapor ${k.rapor}` : ""].filter(Boolean).join(" · ");
    t.push(`KOL @${k.handle}${stat ? ` (statistik: ${stat})` : ""}${x}${k.followers !== null ? ` · ${k.followers >= 1000 ? `${(k.followers / 1000).toFixed(1).replace(".", ",")} rb` : k.followers} follower` : ""}`);
  }
  if (a.bagus === false) t.push(`✗ ${a.alasanBagus?.[0] ?? "belum terbukti"}`);
  return t.join(" · ");
}
export const CATATAN_PNL30 = "* PnL 30h = perkiraan GMGN wallet_stats 30 hari (bisa menggelembung); boss menilai lewat PnL Calendar bulanan.";
export const CATATAN_VONIS = "Kualitas = vonis NILAI-POSISI-1 per chain (token aktif 40 hari terakhir, histori penuh per token: nilai posisi, untung belum dijual & terealisasi 40 h seperti aplikasi Fomo; beli & transfer masuk = perolehan; token sampah tanpa likuiditas/honeypot/airdrop tidak dihitung). ✅ untung (bagus) · 🎯 untung 1 token · ⏳ belum jual · 📉 rugi · ❔ belum dinilai/ternilai · ⌛ kedaluwarsa.";

/** " MC $100 rb→$150 rb +50 %" (kosong bila MC masuk & kini tak diketahui). */
const teksMc = (b: BeliWallet): string => (b.mcMasuk === null && b.mcKini === null ? "" : ` MC ${usdId(b.mcMasuk)}→${usdId(b.mcKini)}${b.untungPct !== null ? ` ${pctId(b.untungPct)}` : ""}`);

export function teksWalletGabung(r: ResponsWalletGabung, maks = 25): string {
  const now = r.pada;
  const judul = r.filter === "kol" ? "KOL (wallet ber-handle)" : r.filter === "semua" ? "SEMUA WALLET" : "WALLET BAGUS";
  const baris = [
    `⭐ ${judul} · ${r.chain === "semua" ? "semua chain" : r.chain} — ${r.ringkas.total} wallet (${r.ringkas.bagus} bagus, ${r.ringkas.kol} KOL) · ${r.ringkas.aktif24j} beli 24 j · sudah dinilai ${r.ringkas.punyaVonis ?? 0}`,
    `   sumber: pilihan ${r.ringkas.perSumber.pilihan} · roster ${r.ringkas.perSumber.roster} · fomo ${r.ringkas.perSumber.fomo} · ${Object.entries(r.ringkas.perChain).map(([c, x]) => `${c} ${x}`).join(" · ") || "-"}`,
  ];
  if (!r.wallet.length) baris.push("  (kosong — roster belum terisi untuk filter/chain ini)");
  for (const w of r.wallet.slice(0, maks)) {
    const b = w.beliTerakhir[0];
    const pnl = w.penilaian ? ` · ${w.penilaian.label}` : "";
    const beli = b ? ` · beli $${b.simbol ?? b.ca.slice(0, 6)}${teksMc(b)} · ${lamaLalu(b.ts, now)}${b.thesis ? " 💭" : ""}` : " · belum ada beli 7 hari";
    baris.push(`  ${w.kategori ? w.kategori + " " : ""}${w.nama} [${labelSumberWallet(w) || w.tingkat} · ${w.chain}]${pnl}${beli}`);
  }
  if (r.wallet.length > maks) baris.push(`  … ${r.wallet.length - maks} wallet lain (dashboard tab Wallet)`);
  const b24 = r.beli24j.slice(0, 10);
  baris.push("", `📍 Beli 24 jam (${r.beli24j.length}):`);
  if (!b24.length) baris.push("  belum ada beli wallet bagus 24 jam terakhir");
  for (const b of b24) {
    baris.push(`  ${new Date(b.ts + 7 * JAM).toISOString().slice(11, 16)} ${b.kategori ? b.kategori + " " : ""}${b.nama} $${b.simbol ?? b.ca.slice(0, 6)} · ${b.chain}${teksMc(b).replace(/^ /, " · ")}${b.usd ? ` · ${usdId(b.usd)}` : ""}${b.thesis ? ` · 💭 "${potongTeks(b.thesis.teks, 80)}"` : ""}`);
  }
  const bahaya = teksDaftarBahaya(r.bahaya ?? []);
  if (bahaya.length) baris.push("", ...bahaya);
  baris.push("", CATATAN_VONIS, `Kategori: ${LEGENDA_KATEGORI}`);
  return baris.join("\n");
}
