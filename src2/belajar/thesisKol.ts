// Thesis KOL (rencana cari-runner §7, 10 Sep 2026). Kontrak dibekukan lebih dulu (tahap 0); implementasi penuh
// jalur B4 (10 Sep 2026): parser thesis copyfomo → thesis_kol, serap thesis 985monitor, kursor kol_alert →
// CONVICTION (beli ke-N tanpa jual, harga belum lari), konfluensi alpha (≥2 caller grup alpha pada CA sama ≤2 jam),
// thesisToken(ca) gabungan lintas sumber, dan sumberThesisTerbaru() untuk watchlist. SEMUA DB saja — tanpa RPC/API.
//
// Format thesis copyfomo (diverifikasi 10 Sep 2026 pada 400 pesan dm_pantau server, 100 % punya CA di baris akhir):
//   💭 <handle> posted a thesis on <SYM>        | 💭 <handle> updated their thesis on <SYM>
//   📊  mcap  $113.4k                            (hilang pada ±1,5 % pesan)
//   💰  <handle> bag  $1.0k
//   ⛓  chain  robinhood chain | bnb | solana | base
//   💬  thesis  #3 on this trade                 (hanya pada "updated")
//   <kosong> <isi thesis, bisa beberapa baris> <kosong> <CA>
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { notify, notifyArc, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";
import { normalChain } from "./pembacaAlphaInti.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export interface ThesisPerCaller { handle: string; sumber: Array<"copyfomo" | "alpha" | "985" | "rh_tape" | "kolfomo">; nBeli: number; nJual: number; keN: number; usdTotal: number | null; mcapPertama: number | null; pertamaPada: number; terakhirPada: number; thesisTerakhir: { pada: number; teks: string; jenis: "baru" | "diperbarui" } | null; hitRateCaller: number | null;
  /** true bila SUMBER caller ini mencatat jual (copyfomo/985/rh_tape/kolfomo). Caller grup alpha hanya punya posting → nJual selalu 0 = TIDAK DILACAK, bukan "belum jual" (8 Okt 2026, kasus LILMET). */
  jualDilacak: boolean }
export interface ThesisToken {
  ca: string; chain: string | null;
  jumlahCaller: number;
  perCaller: ThesisPerCaller[];
  konfluensi: { copyfomo: number; alpha: number; china: number; rhTape: number; total: number; jendelaJam: number };
  conviction: Array<{ handle: string; keN: number; thesisDiperbarui: boolean; belumJual: boolean; pada: number }>;
  ringkasan: string;
}

/** Hasil parse satu pesan thesis copyfomo. `thesisKe` = angka "#N on this trade" bila ada (hanya "updated"). */
export interface ThesisParsed {
  handle: string;
  jenis: "baru" | "diperbarui";
  symbol: string;
  mcap: number | null;
  bag: number | null;
  chain: string | null;
  isi: string;
  ca: string;
  thesisKe: number | null;
}

export interface ParamConviction { beliKeN: number; thesisJam: number; maksKelipatanDariPertama: number }

/** Efek samping conviction/konfluensi dipisah supaya bisa diuji tanpa Telegram (uji-thesis.ts). */
export interface EfekThesis {
  kirimSinyal: (kartu: string) => void;
  kirimUmum: (pesan: string) => void;
  kirimArc?: (pesan: string) => void; // grup ARC (user 16 Sep 2026): kartu chain arc juga ke sana
  catat: (p: { tokenId: number; sumber: string; kekuatan: number; detail: string }) => void;
  skorWallet: (tokenId: number) => Promise<number | null>;
}

const RE_CA = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
const RE_THESIS = /posted a thesis on|updated their thesis on/i;
const JENDELA_KONFLUENSI_MS = 2 * 3600e3;
// Tautan GMGN + CA polos di tiap kartu (permintaan user 10 Sep malam: "jangan cuma nama token") — bisa dibuka dari HP.
const tautanGmgn = (chain: string | null | undefined, ca: string) => `https://gmgn.ai/${({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain ?? ""] ?? chain ?? "bsc"}/token/${REF_GMGN}_${ca}`;
const ekorCa = (chain: string | null | undefined, ca: string) => `\n📋 CA: ${ca}\n🔗 GMGN: ${tautanGmgn(chain, ca)}`;
const JENDELA_JAM = 24;
const BATAS_DM_PER_TICK = 500;
const KV_KURSOR_DM = "thesis_kursor_dm";
const KV_KURSOR_985 = "thesis_kursor_985";
const KV_KURSOR_ALERT = "thesis_kursor_alert";

// Pola angka() alertFomo.ts:44 — "$1.0k" / "$6.27m" / "$113,400"
const angka = (s: string | undefined, satuan?: string): number | null => {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (satuan ?? "").toLowerCase();
  return u === "k" ? n * 1e3 : u === "m" ? n * 1e6 : u === "b" ? n * 1e9 : n;
};
const usd = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}m` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`);
const potong = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** EVM huruf kecil (tokens.address & kol_alert.ca sudah huruf kecil), Solana apa adanya (peka huruf). */
export function normalCa(ca: string): string { return ca.startsWith("0x") || ca.startsWith("0X") ? ca.toLowerCase() : ca; }
const kunciHandle = (h: string): string => h.trim().toLowerCase();

// ---------------------------------------------------------------------------
// 1. PARSER THESIS COPYFOMO
// ---------------------------------------------------------------------------
export function parseThesisCopyfomo(teks: string): ThesisParsed | null {
  if (!teks || !RE_THESIS.test(teks)) return null;
  const baris = teks.replace(/\r/g, "").split("\n").map((b) => b.trim());
  const judul = baris.find((b) => RE_THESIS.test(b));
  if (!judul) return null;
  const mJ = judul.match(/^💭?\s*(\S+)\s+(posted a thesis on|updated their thesis on)\s+(.+?)\s*$/i);
  if (!mJ) return null;
  const handle = mJ[1]!;
  const jenis: "baru" | "diperbarui" = /^posted/i.test(mJ[2]!) ? "baru" : "diperbarui";
  const symbol = mJ[3]!.replace(/^\$/, "");
  let mcap: number | null = null, bag: number | null = null, chain: string | null = null, thesisKe: number | null = null;
  let ca: string | null = null;
  const isiBaris: string[] = [];
  let lewatJudul = false;
  for (const b of baris) {
    if (!lewatJudul) { if (b === judul) lewatJudul = true; continue; }
    if (!b) { isiBaris.push(""); continue; }
    let m: RegExpMatchArray | null;
    if ((m = b.match(/^📊?\s*mcap\s*\$?([\d.,]+)\s*([kKmMbB]?)\s*$/i))) { mcap = angka(m[1], m[2]); continue; }
    if ((m = b.match(/^💰?\s*.*?\bbag\s*\$?([\d.,]+)\s*([kKmMbB]?)\s*$/i))) { bag = angka(m[1], m[2]); continue; }
    if ((m = b.match(/^⛓?\s*chain\s+(.+?)\s*$/i))) { const raw = m[1]!.toLowerCase(); chain = normalChain(raw) ?? normalChain(raw.replace(/\s*chain$/, "")) ?? raw; continue; }
    if ((m = b.match(/^💬?\s*thesis\s*#\s*(\d+)/i))) { thesisKe = Number(m[1]); continue; }
    if (RE_CA.test(b)) { ca = normalCa(b); continue; }
    isiBaris.push(b);
  }
  if (!ca) return null;
  const isi = isiBaris.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { handle, jenis, symbol, mcap, bag, chain, isi, ca, thesisKe };
}

// ---------------------------------------------------------------------------
// 2. SIMPAN thesis_kol (copyfomo langsung dari sesiPengguna, backfill dm_pantau, serap 985)
// ---------------------------------------------------------------------------
function keNThesis(db: Database.Database, handle: string, ca: string, sebelum: number): number {
  const r = db.prepare("SELECT COUNT(*) AS n FROM thesis_kol WHERE lower(handle) = ? AND ca = ? AND pada < ?").get(kunciHandle(handle), ca, sebelum) as { n: number };
  return r.n + 1;
}

/** Simpan satu pesan thesis copyfomo ke thesis_kol (dedup dm_id). Kembali id baris, atau null bila bukan thesis/duplikat. */
export function simpanThesisCopyfomo(teks: string, o: { dmId: number | null; pada: number }, dbParam?: Database.Database): number | null {
  const p = parseThesisCopyfomo(teks);
  if (!p) return null;
  const db = dbParam ?? getDb();
  if (o.dmId !== null && db.prepare("SELECT 1 FROM thesis_kol WHERE dm_id = ?").get(o.dmId)) return null;
  const keN = p.thesisKe ?? keNThesis(db, p.handle, p.ca, o.pada);
  const r = db.prepare(
    `INSERT OR IGNORE INTO thesis_kol (dm_id, pada, sumber, handle, ca, symbol, chain, mcap_usd, bag_usd, teks, jenis, ke_n)
     VALUES (?, ?, 'copyfomo', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(o.dmId, o.pada, p.handle, p.ca, p.symbol, p.chain, p.mcap, p.bag, p.isi.slice(0, 2000), p.jenis, keN);
  return r.changes > 0 ? Number(r.lastInsertRowid) : null;
}

/** Backfill dm_pantau copyfomo_bot → thesis_kol, kursor kv thesis_kursor_dm (mulai mundurHari ke belakang). */
export function backfillThesisDm(db: Database.Database, mundurHari: number, batas = BATAS_DM_PER_TICK): { dibaca: number; disimpan: number; gagalParse: number } {
  let kursor = Number(db.prepare("SELECT value FROM kv WHERE key = ?").pluck().get(KV_KURSOR_DM) ?? NaN);
  if (!Number.isFinite(kursor)) {
    const awal = db.prepare("SELECT MIN(id) AS id FROM dm_pantau WHERE pada >= ?").get(Date.now() - mundurHari * 86400e3) as { id: number | null };
    kursor = (awal.id ?? 1) - 1;
  }
  const rows = db.prepare(
    `SELECT id, pada, teks FROM dm_pantau WHERE id > ? AND dari = 'copyfomo_bot'
       AND (teks LIKE '%posted a thesis on%' OR teks LIKE '%updated their thesis on%') ORDER BY id ASC LIMIT ?`,
  ).all(kursor, batas) as Array<{ id: number; pada: number; teks: string | null }>;
  let disimpan = 0, gagalParse = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      if (!r.teks) continue;
      if (!parseThesisCopyfomo(r.teks)) { gagalParse++; continue; }
      if (simpanThesisCopyfomo(r.teks, { dmId: r.id, pada: r.pada }, db) !== null) disimpan++;
    }
    // Batch penuh → kursor di id terakhir batch; batch sisa → lompat ke id dm_pantau terbesar (tidak memindai ulang pesan bukan-thesis)
    const maju = rows.length >= batas ? rows[rows.length - 1]!.id : ((db.prepare("SELECT MAX(id) AS id FROM dm_pantau").get() as { id: number | null }).id ?? kursor);
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KV_KURSOR_DM, String(Math.max(kursor, maju)));
  });
  tx();
  if (gagalParse > 0) logger.warn(`thesis KOL: ${gagalParse}/${rows.length} pesan thesis copyfomo gagal diparse`);
  return { dibaca: rows.length, disimpan, gagalParse };
}

/** Thesis 985monitor (sumber_china event, json_mentah.sisi='thesis') → thesis_kol sumber '985'. Kursor kv thesis_kursor_985. */
export function serapThesis985(db: Database.Database, mundurHari: number, batas = 500): number {
  let kursor = Number(db.prepare("SELECT value FROM kv WHERE key = ?").pluck().get(KV_KURSOR_985) ?? NaN);
  if (!Number.isFinite(kursor)) {
    const awal = db.prepare("SELECT MIN(id) AS id FROM sumber_china WHERE jenis = 'event' AND pada >= ?").get(Date.now() - mundurHari * 86400e3) as { id: number | null };
    kursor = (awal.id ?? 1) - 1;
  }
  const rows = db.prepare(
    `SELECT id, handle, ca, chain, pada, json_mentah FROM sumber_china WHERE id > ? AND jenis = 'event' AND json_mentah LIKE '%"sisi":"thesis"%' ORDER BY id ASC LIMIT ?`,
  ).all(kursor, batas) as Array<{ id: number; handle: string | null; ca: string | null; chain: string | null; pada: number; json_mentah: string | null }>;
  let n = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      if (!r.handle || !r.ca) continue;
      let j: { symbol?: string; marketCap?: number; komentar?: string | null } = {};
      try { j = JSON.parse(r.json_mentah ?? "{}") as typeof j; } catch { /* json rusak → simpan tanpa detail */ }
      const ca = normalCa(r.ca);
      // dm_id NULL untuk 985 → dedup manual (handle, ca, pada, sumber)
      if (db.prepare("SELECT 1 FROM thesis_kol WHERE sumber = '985' AND lower(handle) = ? AND ca = ? AND pada = ?").get(kunciHandle(r.handle), ca, r.pada)) continue;
      const keN = keNThesis(db, r.handle, ca, r.pada);
      db.prepare(
        `INSERT INTO thesis_kol (dm_id, pada, sumber, handle, ca, symbol, chain, mcap_usd, bag_usd, teks, jenis, ke_n)
         VALUES (NULL, ?, '985', ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      ).run(r.pada, r.handle, ca, j.symbol ?? null, r.chain, typeof j.marketCap === "number" ? j.marketCap : null, (j.komentar ?? "").slice(0, 2000), keN > 1 ? "diperbarui" : "baru", keN);
      n++;
    }
    const maju = rows.length >= batas ? rows[rows.length - 1]!.id : ((db.prepare("SELECT MAX(id) AS id FROM sumber_china").get() as { id: number | null }).id ?? kursor);
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KV_KURSOR_985, String(Math.max(kursor, maju)));
  });
  tx();
  return n;
}

// ---------------------------------------------------------------------------
// 3. CONVICTION — kursor kol_alert.id, tiap alert BELI baru
// ---------------------------------------------------------------------------
interface BarisAlert { id: number; pada: number; handle: string; arah: string; symbol: string | null; chain: string | null; ca: string | null; size_usd: number | null; harga: number | null; mcap_usd: number | null }
interface ThesisRingkas { pada: number; teks: string; jenis: "baru" | "diperbarui" }

export interface HasilConviction {
  ya: boolean; alasan: string; keN: number; nJual: number; usdTotal: number; mcapPertama: number | null; hargaPertama: number | null;
  thesis: ThesisRingkas | null; thesisDiperbarui: boolean;
}

function thesisTerakhirHandle(db: Database.Database, handle: string, ca: string, sebelum: number): ThesisRingkas | null {
  const r = db.prepare("SELECT pada, teks, jenis FROM thesis_kol WHERE lower(handle) = ? AND ca = ? AND pada <= ? ORDER BY pada DESC LIMIT 1").get(kunciHandle(handle), ca, sebelum) as { pada: number; teks: string | null; jenis: string } | undefined;
  return r ? { pada: r.pada, teks: r.teks ?? "", jenis: r.jenis === "diperbarui" ? "diperbarui" : "baru" } : null;
}

/** Nilai satu alert BELI terhadap riwayat handle+CA (semua dari DB). Murni terhadap `db` — dipakai tick & uji. */
export function nilaiConviction(db: Database.Database, a: BarisAlert, param: ParamConviction): HasilConviction {
  const ca = normalCa(a.ca ?? "");
  const beliSebelum = db.prepare("SELECT COUNT(*) AS n, SUM(size_usd) AS usd FROM kol_alert WHERE lower(handle) = ? AND ca = ? AND arah = 'beli' AND id < ?").get(kunciHandle(a.handle), ca, a.id) as { n: number; usd: number | null };
  const pertama = db.prepare("SELECT pada, harga, mcap_usd FROM kol_alert WHERE lower(handle) = ? AND ca = ? AND arah = 'beli' AND id <= ? ORDER BY id ASC LIMIT 1").get(kunciHandle(a.handle), ca, a.id) as { pada: number; harga: number | null; mcap_usd: number | null } | undefined;
  const keN = beliSebelum.n + 1;
  const nJual = (db.prepare("SELECT COUNT(*) AS n FROM kol_alert WHERE lower(handle) = ? AND ca = ? AND arah = 'jual' AND pada >= ? AND id <= ?").get(kunciHandle(a.handle), ca, pertama?.pada ?? 0, a.id) as { n: number }).n;
  const thesis = thesisTerakhirHandle(db, a.handle, ca, a.pada);
  const thesisSegar = !!thesis && a.pada - thesis.pada <= param.thesisJam * 3600e3;
  const thesisDiperbarui = thesisSegar && thesis!.jenis === "diperbarui";
  const usdTotal = (beliSebelum.usd ?? 0) + (a.size_usd ?? 0);
  const dasar: Omit<HasilConviction, "ya" | "alasan"> = { keN, nJual, usdTotal, mcapPertama: pertama?.mcap_usd ?? null, hargaPertama: pertama?.harga ?? null, thesis: thesisSegar ? thesis : null, thesisDiperbarui };
  if (!(keN >= param.beliKeN || (keN >= 2 && thesisDiperbarui))) return { ...dasar, ya: false, alasan: `beli ke-${keN} < ${param.beliKeN} dan thesis tidak diperbarui ≤${param.thesisJam} jam` };
  if (nJual > 0) return { ...dasar, ya: false, alasan: `sudah jual ${nJual}× sejak beli pertama` };
  // Harga belum lari: harga alert ≤ maks × harga beli pertama (cadangan: rasio mcap bila harga kosong)
  const rasio = a.harga && pertama?.harga ? a.harga / pertama.harga : a.mcap_usd && pertama?.mcap_usd ? a.mcap_usd / pertama.mcap_usd : null;
  if (rasio !== null && rasio > param.maksKelipatanDariPertama) return { ...dasar, ya: false, alasan: `harga sudah ${rasio.toFixed(1)}× dari beli pertama (> ${param.maksKelipatanDariPertama}×)` };
  return { ...dasar, ya: true, alasan: keN >= param.beliKeN ? `beli ke-${keN} tanpa jual` : `beli ke-${keN} + thesis diperbarui` };
}

function cariTokenId(db: Database.Database, ca: string, chain: string | null): { id: number; chain: string; symbol: string | null } | null {
  const rows = (chain
    ? db.prepare("SELECT id, chain, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1").all(chain, ca)
    : db.prepare("SELECT id, chain, symbol FROM tokens WHERE lower(address) = lower(?) ORDER BY id ASC LIMIT 1").all(ca)) as Array<{ id: number; chain: string; symbol: string | null }>;
  return rows[0] ?? null;
}

const kvAmbil = (db: Database.Database, k: string): string | null => (db.prepare("SELECT value FROM kv WHERE key = ?").pluck().get(k) as string | undefined) ?? null;
const kvSimpan = (db: Database.Database, k: string, v: string): void => { db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, v); };

/**
 * Proses alert kol_alert baru sejak kursor kv thesis_kursor_alert. Pertama kali: kursor = MAX(id) (tidak menyemprot
 * sinyal dari alert lama). Dedup kv conviction_<handle>_<ca>_<keN>, PLUS rem per (handle, ca): trader DCA (bluntz 126×
 * beli satu CA di server) hanya mengirim ulang bila thesis diperbarui setelah sinyal terakhir atau ≥24 jam berlalu.
 */
export async function prosesAlertBaru(db: Database.Database, param: ParamConviction, efek: EfekThesis, kirimSinyal = true, batas = 300): Promise<{ dibaca: number; conviction: number }> {
  const maks = (db.prepare("SELECT MAX(id) AS id FROM kol_alert").get() as { id: number | null }).id ?? 0;
  const kursorRaw = kvAmbil(db, KV_KURSOR_ALERT);
  if (kursorRaw === null) { kvSimpan(db, KV_KURSOR_ALERT, String(maks)); return { dibaca: 0, conviction: 0 }; }
  const kursor = Number(kursorRaw) || 0;
  const rows = db.prepare("SELECT id, pada, handle, arah, symbol, chain, ca, size_usd, harga, mcap_usd FROM kol_alert WHERE id > ? ORDER BY id ASC LIMIT ?").all(kursor, batas) as BarisAlert[];
  let conviction = 0;
  for (const a of rows) {
    try {
      if (a.arah !== "beli" || !a.ca) continue;
      const ca = normalCa(a.ca);
      const h = nilaiConviction(db, a, param);
      if (!h.ya) continue;
      const kunci = `conviction_${kunciHandle(a.handle)}_${ca}_${h.keN}`;
      if (kvAmbil(db, kunci)) continue;
      const kunciRem = `conviction_terakhir_${kunciHandle(a.handle)}_${ca}`;
      const rem = kvAmbil(db, kunciRem);
      if (rem) {
        try {
          const r = JSON.parse(rem) as { pada: number; thesisPada: number | null };
          const thesisBaru = h.thesis !== null && h.thesis.pada > (r.thesisPada ?? 0);
          if (!thesisBaru && a.pada - r.pada < 24 * 3600e3) { kvSimpan(db, kunci, String(a.pada)); continue; }
        } catch { /* rem rusak → abaikan */ }
      }
      kvSimpan(db, kunci, String(a.pada));
      kvSimpan(db, kunciRem, JSON.stringify({ pada: a.pada, keN: h.keN, thesisPada: h.thesis?.pada ?? null }));
      const tok = cariTokenId(db, ca, a.chain);
      const lain = (db.prepare("SELECT COUNT(DISTINCT lower(handle)) AS n FROM kol_alert WHERE ca = ? AND arah = 'beli' AND pada > ? AND lower(handle) != ?").get(ca, a.pada - JENDELA_JAM * 3600e3, kunciHandle(a.handle)) as { n: number }).n;
      let skorWallet: number | null = null;
      if (tok) { try { skorWallet = await efek.skorWallet(tok.id); } catch { skorWallet = null; } }
      const kartu =
        `🔥 CONVICTION ${a.handle} beli ke-${h.keN} $${a.symbol ?? tok?.symbol ?? "?"} (${a.chain ?? tok?.chain ?? "?"}) · ${h.alasan}` +
        ` · total ${usd(h.usdTotal)} sejak MC ${usd(h.mcapPertama)} → kini ${usd(a.mcap_usd)}` +
        ` · thesis: ${h.thesis ? `'${potong(h.thesis.teks.replace(/\s+/g, " "), 160)}' (${h.thesis.jenis}, ${Math.round((a.pada - h.thesis.pada) / 3600e3)} jam lalu)` : "—"}` +
        ` · trader lain 24 jam: ${lain} · wallet: ${skorWallet === null ? "?" : skorWallet}` + ekorCa(a.chain ?? tok?.chain, ca);
      if (kirimSinyal) efek.kirimSinyal(kartu);
      if (tok) efek.catat({ tokenId: tok.id, sumber: "conviction", kekuatan: h.keN, detail: `${a.handle} beli ke-${h.keN}, ${h.alasan}, total ${usd(h.usdTotal)}, MC ${usd(h.mcapPertama)}→${usd(a.mcap_usd)}, trader lain ${lain}` });
      conviction++;
      logger.info(`thesis KOL: CONVICTION ${a.handle} ke-${h.keN} $${a.symbol ?? "?"} ${ca.slice(0, 10)}…${tok ? "" : " (token belum ada di tokens — sinyal tidak dicatat)"}`);
    } catch (err) {
      logger.warn({ err: String(err) }, `thesis KOL: alert ${a.id} gagal dinilai`);
    }
  }
  if (rows.length > 0) kvSimpan(db, KV_KURSOR_ALERT, String(rows[rows.length - 1]!.id));
  return { dibaca: rows.length, conviction };
}

// ---------------------------------------------------------------------------
// 3b. REKAM JEJAK CALLER GRUP ALPHA (user 14 Sep 2026: "penemu alpha ini kasih tahu dia good caller atau tidak — kalau good aku
// harus tahu, menambah conviction untuk entry"). Per caller, BELI/POST PERTAMA per CA dalam `hari` terakhir (post ≥24 jam lalu):
// harga saat post = snapshot pertama ≤15 mnt setelahnya (atau terakhir ≤5 mnt sebelum), puncak 24 jam (spike satu bacaan
// dibuang) → % ≥1,8× dan ≥3×, early = harga post ÷ puncak. Populasi 14 hari saat dibuat: 36 % ≥1,8×, 19 % ≥3× (698 CA ternilai).
// Disimpan kv alpha_caller_rekam (dihitung ulang tiap 60 mnt di job thesis-kol) dan dibaca kartu KONFLUENSI ALPHA.
// ---------------------------------------------------------------------------
export interface RekamCallerAlpha { n: number; dinilai: number; x18: number; x3: number; early: number | null }
export const AMBANG_GOOD_CALLER = { minDinilai: 5, hit18: 0.5, hit3: 0.33, lemahMinDinilai: 8, lemahHit18: 0.25 };
const KV_REKAM_CALLER = "alpha_caller_rekam";
const REKAM_CALLER_ULANG_MS = 60 * 60e3;

export function hitungRekamCallerAlpha(db: Database.Database, kini = Date.now(), hari = 14): Record<string, RekamCallerAlpha> {
  const posts = db.prepare("SELECT caller, ca, pada FROM caller_post WHERE pada > ? ORDER BY pada").all(kini - hari * 86400e3) as Array<{ caller: string; ca: string; pada: number }>;
  const tokQ = db.prepare("SELECT id FROM tokens WHERE chain IN ('solana', 'bsc', 'base', 'robinhood', 'arc') AND address = ? LIMIT 1").pluck();
  const h0Setelah = db.prepare("SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts LIMIT 1").pluck();
  const h0Sebelum = db.prepare("SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1").pluck();
  const jendela = db.prepare("SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0").pluck();
  const tokCache = new Map<string, number | null>();
  const sudah = new Set<string>();
  const kerja = new Map<string, { n: number; dinilai: number; x18: number; x3: number; early: number[] }>();
  for (const p of posts) {
    const h = kunciHandle(p.caller);
    const ca = normalCa(p.ca);
    if (sudah.has(h + "|" + ca)) continue;
    sudah.add(h + "|" + ca);
    const r = kerja.get(h) ?? { n: 0, dinilai: 0, x18: 0, x3: 0, early: [] };
    kerja.set(h, r);
    r.n++;
    if (p.pada > kini - 24 * 3600e3) continue;                              // jendela 24 jam belum penuh
    let tid = tokCache.get(ca);
    if (tid === undefined) { tid = ((tokQ.get(ca) as number | undefined) ?? (ca !== p.ca ? (tokQ.get(p.ca) as number | undefined) : undefined)) ?? null; tokCache.set(ca, tid); }
    if (tid === null) continue;
    const h0 = ((h0Setelah.get(tid, p.pada, p.pada + 15 * 60e3) as number | undefined) ?? (h0Sebelum.get(tid, p.pada - 5 * 60e3, p.pada) as number | undefined));
    if (!h0) continue;
    const ps = (jendela.all(tid, p.pada, p.pada + 24 * 3600e3) as number[]).sort((a, b) => b - a);
    if (ps.length < 3) continue;
    const pk = ps[0]! / ps[1]! > 3 ? ps[1]! : ps[0]!;
    const lari = pk / h0;
    r.dinilai++;
    if (lari >= 1.8) r.x18++;
    if (lari >= 3) r.x3++;
    r.early.push(Math.min(1, h0 / pk));
  }
  const hasil: Record<string, RekamCallerAlpha> = {};
  for (const [h, r] of kerja) {
    const e = [...r.early].sort((a, b) => a - b);
    hasil[h] = { n: r.n, dinilai: r.dinilai, x18: r.x18, x3: r.x3, early: e.length ? Number(e[Math.floor((e.length - 1) / 2)]!.toFixed(2)) : null };
  }
  return hasil;
}

/** good = ≥5 CA ternilai dan (≥50 % ≥1,8× atau ≥33 % ≥3×); lemah = ≥8 ternilai dan <25 % ≥1,8×; sisanya rata-rata / belum terbukti. */
export function labelCallerAlpha(r: RekamCallerAlpha | undefined): { jenis: "good" | "lemah" | "biasa" | "kurang"; teks: string } {
  const A = AMBANG_GOOD_CALLER;
  if (!r || r.dinilai < A.minDinilai) return { jenis: "kurang", teks: `❔ belum terbukti (${r?.dinilai ?? 0} token ternilai)` };
  const p18 = r.x18 / r.dinilai, p3 = r.x3 / r.dinilai;
  const angka = `${Math.round(p18 * 100)}% ≥1,8× · ${Math.round(p3 * 100)}% ≥3× dari ${r.dinilai} token${r.early !== null ? `, awal ${r.early.toFixed(2)}` : ""}`;
  if (p18 >= A.hit18 || p3 >= A.hit3) return { jenis: "good", teks: `✅ GOOD CALLER ${angka}` };
  if (r.dinilai >= A.lemahMinDinilai && p18 < A.lemahHit18) return { jenis: "lemah", teks: `❌ lemah ${angka}` };
  return { jenis: "biasa", teks: `⚪ rata-rata ${angka}` };
}

function rekamCallerTersimpan(db: Database.Database): Record<string, RekamCallerAlpha> {
  try { return (JSON.parse(kvAmbil(db, KV_REKAM_CALLER) ?? "{}") as { data?: Record<string, RekamCallerAlpha> }).data ?? {}; } catch { return {}; }
}

/** Dipanggil job thesis-kol: hitung ulang rekam caller bila simpanan > 60 mnt. Mengembalikan jumlah caller bila dihitung, else null. */
export function segarkanRekamCallerAlpha(db: Database.Database, kini = Date.now()): { caller: number; ms: number } | null {
  let pada = 0;
  try { pada = Number((JSON.parse(kvAmbil(db, KV_REKAM_CALLER) ?? "{}") as { pada?: number }).pada ?? 0); } catch { pada = 0; }
  if (kini - pada < REKAM_CALLER_ULANG_MS) return null;
  const t0 = Date.now();
  const data = hitungRekamCallerAlpha(db, kini);
  kvSimpan(db, KV_REKAM_CALLER, JSON.stringify({ pada: kini, hari: 14, data }));
  return { caller: Object.keys(data).length, ms: Date.now() - t0 };
}

// ---------------------------------------------------------------------------
// 4. KONFLUENSI ALPHA — caller_post ≥2 caller berbeda pada CA sama dalam 2 jam
// ---------------------------------------------------------------------------
export function cekKonfluensiAlpha(db: Database.Database, efek: EfekThesis, kini = Date.now()): number {
  const sejak = kini - JENDELA_KONFLUENSI_MS;
  const grup = db.prepare(
    "SELECT ca, COUNT(DISTINCT lower(caller)) AS n, MIN(pada) AS pertama, MAX(pada) AS terakhir FROM caller_post WHERE pada > ? GROUP BY ca HAVING n >= 2",
  ).all(sejak) as Array<{ ca: string; n: number; pertama: number; terakhir: number }>;
  let dikirim = 0;
  for (const g of grup) {
    const ca = normalCa(g.ca);
    const kunci = `konfluensi_alpha_${ca}`;
    const terakhir = Number(kvAmbil(db, kunci) ?? 0);
    const nLama = Number(kvAmbil(db, kunci + "_n") ?? 0);
    if (!(kini - terakhir > JENDELA_KONFLUENSI_MS || nLama < g.n)) continue;
    const callers = db.prepare(
      `SELECT cp.caller, cp.chat, cp.chain, MIN(cp.pada) AS pada, COUNT(*) AS nPost, cs.hit_rate, cs.n_dinilai
         FROM caller_post cp LEFT JOIN caller_stat cs ON lower(cs.caller) = lower(cp.caller)
        WHERE cp.ca = ? AND cp.pada > ? GROUP BY lower(cp.caller) ORDER BY pada ASC`,
    ).all(g.ca, sejak) as Array<{ caller: string; chat: string | null; chain: string | null; pada: number; nPost: number; hit_rate: number | null; n_dinilai: number | null }>;
    const chain = callers.find((c) => c.chain)?.chain ?? null;
    const tok = cariTokenId(db, ca, chain);
    const narasi = db.prepare("SELECT narasi FROM narasi_pesan WHERE ca_json LIKE ? AND narasi IS NOT NULL AND pada > ? ORDER BY pada DESC LIMIT 1").pluck().get(`%${ca}%`, sejak) as string | undefined;
    const menit = Math.max(1, Math.round((g.terakhir - g.pertama) / 60e3));
    // Label rekam jejak per caller (user 14 Sep 2026): ✅ GOOD CALLER / ⚪ rata-rata / ❌ lemah / ❔ belum terbukti, plus 🔎penemu
    // (post dalam 1 menit pertama). Tanpa rekam tersimpan → hit rate lama caller_stat (≥2× dalam 60 mnt) bila ada.
    const rekam = rekamCallerTersimpan(db);
    const awalPost = callers[0]?.pada ?? 0;
    const good: string[] = [];
    const baris = callers.map((c) => {
      const r = rekam[kunciHandle(c.caller)];
      const lb = labelCallerAlpha(r);
      if (lb.jenis === "good") good.push(c.caller);
      const hitLama = c.hit_rate !== null && (c.n_dinilai ?? 0) >= 3 ? `hit ${(c.hit_rate * 100).toFixed(0)}% dari ${c.n_dinilai}` : null;
      const teks = r ? lb.teks : (hitLama ?? lb.teks);
      return `${c.caller}${c.chat ? "@" + c.chat : ""}${c.nPost > 1 ? ` ×${c.nPost}` : ""}${c.pada - awalPost < 60e3 ? " 🔎penemu" : ""} — ${teks}`;
    });
    kvSimpan(db, kunci, String(kini)); kvSimpan(db, kunci + "_n", String(g.n));
    const kartu = `🧲 KONFLUENSI ALPHA $${tok?.symbol ?? "?"} (${chain ?? tok?.chain ?? "?"}): ${g.n} caller grup alpha dalam ${menit} mnt${narasi ? ` · "${potong(narasi, 140)}"` : ""}` +
      (good.length ? `\n⭐ Good caller ikut: ${good.join(", ")}` : "") +
      `\n${baris.join("\n")}` +
      `\nℹ️ Jual wallet grup alpha sendiri tidak terlihat bot; kartu 🔴 KELUAR menyusul bila trader terpantau yang ikut pegang menjual (1 jam).` +
      ekorCa(chain ?? tok?.chain, ca);
    efek.kirimUmum(kartu);
    // Juga ke penerima sinyal (user 13 Sep 2026 malam, $CATS: 3 caller fomomulti 22:55 → user ambil manual & profit,
    // 7 mnt sebelum alert picadura; "yang seperti ini dikirim ke penerima signal"). Rem tetap kv per CA di atas.
    efek.kirimSinyal(kartu);
    if ((chain ?? tok?.chain) === "arc") efek.kirimArc?.(kartu); // grup ARC
    if (tok) efek.catat({ tokenId: tok.id, sumber: "alpha-konfluensi", kekuatan: g.n, detail: `${g.n} caller alpha dalam ${menit} mnt: ${callers.map((c) => c.caller).join(", ")}` });
    dikirim++;
  }
  return dikirim;
}

// ---------------------------------------------------------------------------
// 4b. KELUAR KONFLUENSI (user 13 Sep 2026 malam: "kalau yang disebut keluar atau jual aku perlu di-notice — kalau aku aped
// kemudian mereka keluar, saya jadi korban"). Token yang kartu konfluensinya terkirim ≤ 24 jam (alpha grup: kv
// konfluensi_alpha_<ca>; trader copyfomo: kv konfluensi_<ca huruf kecil>, alertFomo.ts) → tiap JUAL baru dari sumber yang
// punya arah jual: alert copyfomo (kol_alert), whobought (wb_tape SELL), rh_tape (Robinhood). Penjual harus PEMEGANG:
// namanya disebut di konfluensi, atau pernah beli CA itu ≤ 48 jam di sumber yang sama. Satu kartu per (CA, handle) per 6 jam.
// Keterbatasan (dicek 13 Sep): grup fomomulti hanya memposting "N wallets purchased" — jual wallet grup TIDAK terlihat;
// dari 461 caller fomomulti 7 hari, 228 anonim ("fomo 2163"), hanya 5 ada di copyfomo, 19 di whobought, 19 di rh_tape.
// ---------------------------------------------------------------------------
const KV_KURSOR_KELUAR = "konf_keluar_kursor";
// User 14 Sep 2026: "kalau sudah 1 jam ga usah dilapor, biar ga pusing bacanya" — hanya jual ≤1 jam setelah kartu konfluensi.
const JENDELA_KELUAR_MS = 1 * 3600e3;
const REM_KELUAR_MS = 6 * 3600e3;
interface KursorKeluar { ka: number; wb: number; rh: number }
interface JualBaru { sumber: "copyfomo" | "whobought" | "rh_tape"; handle: string; wallet: string | null; ca: string; chain: string | null; symbol: string | null; usd: number | null; mcap: number | null; kelipatan: number | null; pada: number }

export function cekKeluarKonfluensi(db: Database.Database, efek: EfekThesis, kini = Date.now(), batas = 500): number {
  const maksId = (tabel: string): number => { try { return Number(db.prepare(`SELECT COALESCE(MAX(id), 0) FROM ${tabel}`).pluck().get() ?? 0); } catch { return 0; } };
  const puncak: KursorKeluar = { ka: maksId("kol_alert"), wb: maksId("wb_tape"), rh: maksId("rh_tape") };
  const kursorRaw = kvAmbil(db, KV_KURSOR_KELUAR);
  if (kursorRaw === null) { kvSimpan(db, KV_KURSOR_KELUAR, JSON.stringify(puncak)); return 0; }   // tick pertama: tidak menyemprot jual lama
  let k: KursorKeluar;
  try { k = { ...puncak, ...(JSON.parse(kursorRaw) as Partial<KursorKeluar>) }; } catch { k = puncak; }

  const jual: JualBaru[] = [];
  const ambil = <T extends { id: number }>(sql: string, dari: number, olah: (r: T) => void): number => {
    let rows: T[] = [];
    try { rows = db.prepare(sql).all(dari, batas) as T[]; } catch { return dari; }   // tabel belum ada (DB uji)
    for (const r of rows) olah(r);
    return rows.length === batas ? rows[rows.length - 1]!.id : Math.max(dari, rows.length ? rows[rows.length - 1]!.id : 0);
  };
  k.ka = ambil<{ id: number; handle: string; ca: string | null; chain: string | null; symbol: string | null; size_usd: number | null; mcap_usd: number | null; kelipatan: number | null; pada: number }>(
    "SELECT id, handle, ca, chain, symbol, size_usd, mcap_usd, kelipatan, pada FROM kol_alert WHERE id > ? AND arah = 'jual' ORDER BY id LIMIT ?", k.ka,
    (r) => { if (r.ca) jual.push({ sumber: "copyfomo", handle: r.handle, wallet: null, ca: r.ca, chain: r.chain, symbol: r.symbol, usd: r.size_usd, mcap: r.mcap_usd, kelipatan: r.kelipatan, pada: r.pada }); });
  k.wb = ambil<{ id: number; handle: string | null; wallet: string | null; token_address: string | null; chain: string | null; token_symbol: string | null; usd: number | null; ts_ms: number }>(
    "SELECT id, handle, wallet, token_address, chain, token_symbol, usd, ts_ms FROM wb_tape WHERE id > ? AND side = 'SELL' ORDER BY id LIMIT ?", k.wb,
    (r) => { if (r.token_address && (r.handle || r.wallet)) jual.push({ sumber: "whobought", handle: r.handle ?? `${r.wallet!.slice(0, 4)}…${r.wallet!.slice(-4)}`, wallet: r.wallet, ca: r.token_address, chain: r.chain, symbol: r.token_symbol, usd: r.usd, mcap: null, kelipatan: null, pada: r.ts_ms }); });
  k.rh = ambil<{ id: number; handle: string | null; wallet: string | null; token: string | null; chain: string | null; symbol: string | null; usd: number | null; mcap: number | null; ts_ms: number }>(
    "SELECT id, handle, wallet, token, chain, symbol, usd, mcap, ts_ms FROM rh_tape WHERE id > ? AND lower(side) = 'sell' ORDER BY id LIMIT ?", k.rh,
    (r) => { if (r.token && (r.handle || r.wallet)) jual.push({ sumber: "rh_tape", handle: r.handle ?? `${r.wallet!.slice(0, 6)}…${r.wallet!.slice(-4)}`, wallet: r.wallet, ca: r.token, chain: r.chain ?? "robinhood", symbol: r.symbol, usd: r.usd, mcap: r.mcap, kelipatan: null, pada: r.ts_ms }); });
  kvSimpan(db, KV_KURSOR_KELUAR, JSON.stringify(k));

  let dikirim = 0;
  for (const j of jual.sort((a, b) => a.pada - b.pada)) {
    if (kini - j.pada > JENDELA_KELUAR_MS) continue;
    const caN = normalCa(j.ca);
    const tAlpha = Number(kvAmbil(db, `konfluensi_alpha_${caN}`) ?? 0);
    const tFomo = Number(kvAmbil(db, `konfluensi_${j.ca.toLowerCase()}`) ?? 0);
    const tKonf = Math.max(tAlpha, tFomo);
    if (!tKonf || kini - tKonf > JENDELA_KELUAR_MS) continue;
    const h = kunciHandle(j.handle);
    const kunciRem = `konf_keluar_${caN}_${h}`;
    if (kini - Number(kvAmbil(db, kunciRem) ?? 0) < REM_KELUAR_MS) continue;

    // siapa yang disebut kartu konfluensi (jendela kartu + 1 jam cadangan)
    const sejakKartu = tKonf - JENDELA_KONFLUENSI_MS - 3600e3;
    const disebutAlpha = tAlpha ? (db.prepare("SELECT DISTINCT caller FROM caller_post WHERE (ca = ? OR ca = ?) AND pada > ?").pluck().all(j.ca, caN, sejakKartu) as string[]) : [];
    const disebutFomo = tFomo ? (db.prepare("SELECT DISTINCT handle FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ?").pluck().all(j.ca, sejakKartu) as string[]) : [];
    const disebut = new Set([...disebutAlpha, ...disebutFomo].map(kunciHandle));
    const sejakBeli = kini - 48 * 3600e3;
    let pemegang = disebut.has(h);
    try {
      if (!pemegang && j.sumber === "copyfomo") pemegang = !!db.prepare("SELECT 1 FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND lower(handle) = ? AND pada > ? LIMIT 1").get(j.ca, h, sejakBeli);
      if (!pemegang && j.sumber === "whobought") pemegang = !!db.prepare("SELECT 1 FROM wb_tape WHERE chain = ? AND token_address = ? AND side = 'BUY' AND (lower(handle) = ? OR wallet = ?) AND ts_ms > ? LIMIT 1").get(j.chain, j.ca, h, j.wallet, sejakBeli);
      if (!pemegang && j.sumber === "rh_tape") pemegang = !!db.prepare("SELECT 1 FROM rh_tape WHERE lower(token) = lower(?) AND ts_ms > ? AND lower(side) = 'buy' AND (lower(handle) = ? OR lower(wallet) = lower(?)) LIMIT 1").get(j.ca, sejakBeli, h, j.wallet);
    } catch { /* tabel sumber belum ada */ }
    if (!pemegang) continue;

    kvSimpan(db, kunciRem, String(kini));
    const kunciDaftar = `konf_keluar_daftar_${caN}`;
    let daftar: string[] = [];
    try { daftar = JSON.parse(kvAmbil(db, kunciDaftar) ?? "[]") as string[]; } catch { daftar = []; }
    if (!daftar.some((x) => kunciHandle(x) === h)) daftar.push(j.handle);
    kvSimpan(db, kunciDaftar, JSON.stringify(daftar));
    const nDisebutKeluar = daftar.filter((x) => disebut.has(kunciHandle(x))).length;
    const tok = db.prepare("SELECT id, chain, symbol, mcap_usd FROM tokens WHERE chain IN ('solana', 'bsc', 'base', 'robinhood', 'arc') AND address = ? LIMIT 1").get(caN) as { id: number; chain: string; symbol: string | null; mcap_usd: number | null } | undefined;
    const chain = normalChain(j.chain ?? "") ?? tok?.chain ?? j.chain;
    const jenisKonf = [tAlpha ? "alpha grup" : null, tFomo ? "trader copyfomo" : null].filter(Boolean).join(" + ");
    const kartu =
      `🔴 KELUAR KONFLUENSI $${j.symbol ?? tok?.symbol ?? "?"} (${chain ?? "?"}): ${j.handle}${disebut.has(h) ? " (disebut di kartu)" : " (ikut pegang)"} JUAL ${usd(j.usd)}` +
      `${j.kelipatan ? ` di ${j.kelipatan}x` : ""} · via ${j.sumber}` +
      `\nKonfluensi ${jenisKonf} ${Math.round((kini - tKonf) / 60e3)} mnt lalu · MC ${usd(j.mcap ?? tok?.mcap_usd ?? null)}` +
      `\nSudah keluar: ${daftar.join(", ")}${disebut.size ? ` (${nDisebutKeluar} dari ${disebut.size} yang disebut)` : ""}` +
      (tAlpha && !disebut.has(h) ? `\nℹ️ Jual wallet grup alpha sendiri tidak terlihat — ini trader terpantau lain yang ikut pegang.` : "") +
      ekorCa(chain, j.ca);
    efek.kirimSinyal(kartu);
    efek.kirimUmum(kartu);
    if ((chain ?? tok?.chain) === "arc") efek.kirimArc?.(kartu); // grup ARC
    if (tok) efek.catat({ tokenId: tok.id, sumber: "konfluensi-keluar", kekuatan: daftar.length, detail: `${j.handle} jual ${usd(j.usd)} via ${j.sumber}; sudah keluar ${daftar.length}` });
    dikirim++;
  }
  return dikirim;
}

// ---------------------------------------------------------------------------
// 5. JOB thesis-kol (60 dtk, index.ts)
// ---------------------------------------------------------------------------
function efekProduksi(): EfekThesis {
  return {
    kirimSinyal: (k) => notifySinyal(k),
    kirimUmum: (p) => notify(p),
    kirimArc: (p) => notifyArc(p),
    catat: (p) => catatSinyal(p),
    skorWallet: async (tokenId) => {
      try {
        const m = (await import("./walletKonfirmasi.js")) as { kualitasWalletToken?: (id: number) => { skor: number | null } };
        return m.kualitasWalletToken ? m.kualitasWalletToken(tokenId).skor : null;
      } catch { return null; }
    },
  };
}

let sedangJalan = false;
export async function thesisKolTick(): Promise<void> {
  const cfg = getConfig().thesisKol;
  if (!cfg.aktif || sedangJalan) return;
  sedangJalan = true;
  try {
    const db = getDb();
    const bf = backfillThesisDm(db, cfg.mundurHari);
    let n985 = 0;
    try { n985 = serapThesis985(db, cfg.mundurHari); } catch (err) { logger.warn({ err: String(err) }, "thesis KOL: serap 985 gagal"); }
    const efek = efekProduksi();
    const param: ParamConviction = { beliKeN: cfg.beliKeN, thesisJam: cfg.thesisJam, maksKelipatanDariPertama: cfg.maksKelipatanDariPertama };
    const c = await prosesAlertBaru(db, param, efek, cfg.kirimSinyal);
    try {
      const rc = segarkanRekamCallerAlpha(db);
      if (rc) logger.info(`thesis KOL: rekam caller alpha dihitung ulang — ${rc.caller} caller, ${rc.ms} ms`);
    } catch (err) { logger.warn({ err: String(err) }, "thesis KOL: rekam caller alpha gagal"); }
    const k = cekKonfluensiAlpha(db, efek);
    let kel = 0;
    try { kel = cekKeluarKonfluensi(db, efek); } catch (err) { logger.warn({ err: String(err) }, "thesis KOL: kartu keluar konfluensi gagal"); }
    if (bf.disimpan > 0 || n985 > 0 || c.conviction > 0 || k > 0 || kel > 0) {
      logger.info(`thesis KOL: thesis copyfomo +${bf.disimpan} (dibaca ${bf.dibaca}), 985 +${n985}, alert dibaca ${c.dibaca}, conviction ${c.conviction}, konfluensi alpha ${k}, keluar konfluensi ${kel}`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "thesis KOL tick gagal");
  } finally {
    sedangJalan = false;
  }
}

// ---------------------------------------------------------------------------
// 6. thesisToken(ca) — gabungan per handle lintas sumber (DB saja)
// ---------------------------------------------------------------------------
type Sumber = ThesisPerCaller["sumber"][number];
interface Akum extends Omit<ThesisPerCaller, "jualDilacak"> { _sumber: Set<Sumber> }

export function thesisTokenDb(db: Database.Database, caMasuk: string, chain?: string, kini = Date.now()): ThesisToken {
  const ca = normalCa(caMasuk.trim());
  const sejak24 = kini - JENDELA_JAM * 3600e3;
  const per = new Map<string, Akum>();
  const ambil = (handle: string, sumber: Sumber, pada: number): Akum => {
    const k = kunciHandle(handle);
    let a = per.get(k);
    if (!a) {
      a = { handle, sumber: [], _sumber: new Set(), nBeli: 0, nJual: 0, keN: 0, usdTotal: null, mcapPertama: null, pertamaPada: pada, terakhirPada: pada, thesisTerakhir: null, hitRateCaller: null };
      per.set(k, a);
    }
    a._sumber.add(sumber);
    if (pada < a.pertamaPada) a.pertamaPada = pada;
    if (pada > a.terakhirPada) a.terakhirPada = pada;
    return a;
  };
  const tambahUsd = (a: Akum, v: number | null) => { if (v !== null && Number.isFinite(v)) a.usdTotal = (a.usdTotal ?? 0) + v; };
  const konf = { copyfomo: new Set<string>(), alpha: new Set<string>(), china: new Set<string>(), rhTape: new Set<string>() };
  let chainTerdeteksi: string | null = chain ?? null;

  // copyfomo: kol_alert (semua waktu → keN lintas hari)
  const alerts = db.prepare("SELECT pada, handle, arah, chain, size_usd, harga, mcap_usd FROM kol_alert WHERE ca = ? ORDER BY id ASC").all(ca) as Array<{ pada: number; handle: string; arah: string; chain: string | null; size_usd: number | null; harga: number | null; mcap_usd: number | null }>;
  for (const r of alerts) {
    const a = ambil(r.handle, "copyfomo", r.pada);
    chainTerdeteksi ??= r.chain;
    if (r.arah === "beli") { a.nBeli++; tambahUsd(a, r.size_usd); if (a.mcapPertama === null) a.mcapPertama = r.mcap_usd; if (r.pada > sejak24) konf.copyfomo.add(kunciHandle(r.handle)); }
    else if (r.arah === "jual") a.nJual++;
  }
  // thesis_kol (copyfomo + 985)
  const theses = db.prepare("SELECT pada, sumber, handle, chain, teks, jenis FROM thesis_kol WHERE ca = ? ORDER BY pada ASC").all(ca) as Array<{ pada: number; sumber: string; handle: string; chain: string | null; teks: string | null; jenis: string }>;
  for (const t of theses) {
    const a = ambil(t.handle, t.sumber === "985" ? "985" : "copyfomo", t.pada);
    chainTerdeteksi ??= t.chain;
    a.thesisTerakhir = { pada: t.pada, teks: t.teks ?? "", jenis: t.jenis === "diperbarui" ? "diperbarui" : "baru" };
    if (t.sumber === "985" && t.pada > sejak24) konf.china.add(kunciHandle(t.handle));
  }
  // alpha: caller_post (nBeli = jumlah post call/thesis) + caller_stat + narasi_pesan (teks thesis caller)
  const posts = db.prepare("SELECT cp.caller, cp.chain, cp.pada, cs.hit_rate FROM caller_post cp LEFT JOIN caller_stat cs ON lower(cs.caller) = lower(cp.caller) WHERE cp.ca = ? ORDER BY cp.pada ASC").all(ca) as Array<{ caller: string; chain: string | null; pada: number; hit_rate: number | null }>;
  for (const p of posts) {
    const a = ambil(p.caller, "alpha", p.pada);
    chainTerdeteksi ??= p.chain;
    a.nBeli++;
    if (p.hit_rate !== null) a.hitRateCaller = p.hit_rate;
    if (p.pada > sejak24) konf.alpha.add(kunciHandle(p.caller));
  }
  const narasi = db.prepare("SELECT pada, caller, narasi, jenis FROM narasi_pesan WHERE ca_json LIKE ? AND caller IS NOT NULL ORDER BY pada ASC").all(`%${ca}%`) as Array<{ pada: number; caller: string; narasi: string | null; jenis: string | null }>;
  for (const n of narasi) {
    const a = ambil(n.caller, "alpha", n.pada);
    if (n.narasi && (n.jenis === "thesis" || !a.thesisTerakhir)) a.thesisTerakhir = { pada: n.pada, teks: n.narasi, jenis: a.thesisTerakhir ? "diperbarui" : "baru" };
    if (n.pada > sejak24) konf.alpha.add(kunciHandle(n.caller));
  }
  // 985monitor: event buy/sell (thesis sudah lewat thesis_kol)
  const china = db.prepare("SELECT pada, handle, chain, skor, json_mentah FROM sumber_china WHERE jenis = 'event' AND lower(ca) = lower(?) AND handle IS NOT NULL ORDER BY pada ASC").all(ca) as Array<{ pada: number; handle: string; chain: string | null; skor: number | null; json_mentah: string | null }>;
  for (const c of china) {
    const sisi = (c.json_mentah?.match(/"sisi":"(\w+)"/) ?? [])[1] ?? "";
    if (sisi !== "buy" && sisi !== "sell") continue;
    const a = ambil(c.handle, "985", c.pada);
    chainTerdeteksi ??= c.chain;
    if (sisi === "buy") { a.nBeli++; tambahUsd(a, c.skor); if (c.pada > sejak24) konf.china.add(kunciHandle(c.handle)); } else a.nJual++;
  }
  // rh_tape (Robinhood): 24 jam terakhir
  const tape = db.prepare("SELECT ts_ms, handle, side, usd, mcap FROM rh_tape WHERE lower(token) = lower(?) AND ts_ms > ? AND handle IS NOT NULL ORDER BY ts_ms ASC").all(ca, sejak24) as Array<{ ts_ms: number; handle: string; side: string | null; usd: number | null; mcap: number | null }>;
  for (const t of tape) {
    const a = ambil(t.handle, "rh_tape", t.ts_ms);
    chainTerdeteksi ??= "robinhood";
    if (t.side === "buy") { a.nBeli++; tambahUsd(a, t.usd); if (a.mcapPertama === null) a.mcapPertama = t.mcap; konf.rhTape.add(kunciHandle(t.handle)); } else if (t.side === "sell") a.nJual++;
  }
  // kol_fomo_events (tape Fomo lama): buy/sell/thesis
  const kfe = db.prepare("SELECT occurred_at, handle, type, chain, usd_value, mcap_usd, payload_json FROM kol_fomo_events WHERE lower(token_address) = lower(?) AND handle IS NOT NULL ORDER BY occurred_at ASC").all(ca) as Array<{ occurred_at: number; handle: string; type: string; chain: string | null; usd_value: number | null; mcap_usd: number | null; payload_json: string | null }>;
  for (const e of kfe) {
    const tipe = e.type.toLowerCase();
    if (tipe !== "buy" && tipe !== "sell" && tipe !== "thesis") continue;
    const a = ambil(e.handle, "kolfomo", e.occurred_at);
    chainTerdeteksi ??= e.chain;
    if (tipe === "buy") { a.nBeli++; tambahUsd(a, e.usd_value); if (a.mcapPertama === null) a.mcapPertama = e.mcap_usd; }
    else if (tipe === "sell") a.nJual++;
    else if (!a.thesisTerakhir || e.occurred_at > a.thesisTerakhir.pada) {
      const komentar = (e.payload_json?.match(/"comment":"((?:[^"\\]|\\.)*)"/) ?? [])[1];
      if (komentar) a.thesisTerakhir = { pada: e.occurred_at, teks: komentar.replace(/\\"/g, '"').slice(0, 500), jenis: a.thesisTerakhir ? "diperbarui" : "baru" };
    }
  }

  const cfg = getConfigAman();
  const perCaller: ThesisPerCaller[] = [...per.values()].map((a) => {
    const { _sumber, ...sisa } = a;
    const sumber = [...(_sumber as Set<Sumber>)];
    return { ...sisa, sumber, keN: a.nBeli, jualDilacak: sumber.some((x) => x !== "alpha") };
  }).sort((x, y) => y.nBeli - x.nBeli || y.terakhirPada - x.terakhirPada);
  const conviction: ThesisToken["conviction"] = [];
  for (const c of perCaller) {
    if (!c.sumber.includes("copyfomo") || c.nBeli < 2) continue;
    const thesisDiperbarui = !!c.thesisTerakhir && c.thesisTerakhir.jenis === "diperbarui" && c.terakhirPada - c.thesisTerakhir.pada <= cfg.thesisJam * 3600e3 && c.thesisTerakhir.pada <= c.terakhirPada + 3600e3;
    if (c.nBeli >= cfg.beliKeN || thesisDiperbarui) conviction.push({ handle: c.handle, keN: c.nBeli, thesisDiperbarui, belumJual: c.nJual === 0, pada: c.terakhirPada });
  }
  const semua = new Set<string>([...konf.copyfomo, ...konf.alpha, ...konf.china, ...konf.rhTape]);
  const konfluensi = { copyfomo: konf.copyfomo.size, alpha: konf.alpha.size, china: konf.china.size, rhTape: konf.rhTape.size, total: semua.size, jendelaJam: JENDELA_JAM };

  const baris: string[] = [];
  if (perCaller.length === 0) baris.push("belum ada caller/thesis untuk CA ini di semua sumber");
  else {
    const perSumber = (["copyfomo", "alpha", "985", "rh_tape", "kolfomo"] as Sumber[]).map((s) => [s, perCaller.filter((c) => c.sumber.includes(s)).length] as const).filter(([, n]) => n > 0).map(([s, n]) => `${s} ${n}`).join(", ");
    baris.push(`${perCaller.length} caller (${perSumber}) · konfluensi ${JENDELA_JAM} jam: ${konfluensi.total} (copyfomo ${konfluensi.copyfomo}, alpha ${konfluensi.alpha}, 985 ${konfluensi.china}, rh ${konfluensi.rhTape})`);
    if (conviction.length > 0) baris.push(`conviction: ${conviction.map((c) => `${c.handle} ke-${c.keN}${c.thesisDiperbarui ? " +thesis" : ""}${c.belumJual ? " belum jual" : " SUDAH JUAL"}`).join("; ")}`);
    const th = perCaller.filter((c) => c.thesisTerakhir).sort((x, y) => y.thesisTerakhir!.pada - x.thesisTerakhir!.pada)[0];
    if (th) baris.push(`thesis terakhir ${th.handle} (${th.thesisTerakhir!.jenis}, ${Math.round((kini - th.thesisTerakhir!.pada) / 3600e3)} jam lalu): "${potong(th.thesisTerakhir!.teks.replace(/\s+/g, " "), 180)}"`);
  }
  return { ca, chain: chainTerdeteksi, jumlahCaller: perCaller.length, perCaller, konfluensi, conviction, ringkasan: baris.slice(0, 3).join("\n") };
}

function getConfigAman(): { beliKeN: number; thesisJam: number } {
  try { const c = getConfig().thesisKol; return { beliKeN: c.beliKeN, thesisJam: c.thesisJam }; } catch { return { beliKeN: 3, thesisJam: 48 }; }
}

/** DB saja (kontrak tahap 0). */
export function thesisToken(ca: string, chain?: string): ThesisToken {
  return thesisTokenDb(getDb(), ca, chain);
}

/** Teks Telegram untuk /thesis <ca>. */
export function formatThesisToken(t: ThesisToken, maksCaller = 8): string {
  const out = [`💭 THESIS ${t.ca.slice(0, 8)}…${t.ca.slice(-4)} (${t.chain ?? "?"})`, t.ringkasan];
  for (const c of t.perCaller.slice(0, maksCaller)) {
    const th = c.thesisTerakhir ? ` · thesis (${c.thesisTerakhir.jenis}): "${potong(c.thesisTerakhir.teks.replace(/\s+/g, " "), 90)}"` : "";
    out.push(`• ${c.handle} [${c.sumber.join("+")}] ${c.sumber.includes("alpha") && !c.sumber.includes("copyfomo") ? "post" : "beli"} ${c.nBeli}× jual ${c.nJual}×${c.usdTotal !== null ? ` ${usd(c.usdTotal)}` : ""}${c.mcapPertama !== null ? ` MC awal ${usd(c.mcapPertama)}` : ""}${c.hitRateCaller !== null ? ` hit ${(c.hitRateCaller * 100).toFixed(0)}%` : ""}${th}`);
  }
  if (t.perCaller.length > maksCaller) out.push(`… +${t.perCaller.length - maksCaller} caller lain`);
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// 7. Sumber watchlist: CA yang baru dibahas KOL/grup alpha (permintaan user 10 Sep 2026)
// ---------------------------------------------------------------------------
export interface SumberThesis { ca: string; chain: string | null; skor: number; alasan: string; sumber: string[] }

/** Skor 0–100: conviction 100, thesis diperbarui 80, konfluensi alpha 70, thesis baru 60, narasi disebut ≥2 caller 50. DB saja. */
export function sumberThesisTerbaru(jamMundur: number, dbParam?: Database.Database, kini = Date.now()): SumberThesis[] {
  const db = dbParam ?? getDb();
  const sejak = kini - jamMundur * 3600e3;
  const out = new Map<string, SumberThesis>();
  const tambah = (caRaw: string, chain: string | null, skor: number, alasan: string, sumber: string) => {
    const ca = normalCa(caRaw);
    const s = out.get(ca);
    if (!s) { out.set(ca, { ca, chain, skor, alasan, sumber: [sumber] }); return; }
    if (skor > s.skor) { s.skor = skor; s.alasan = `${alasan}; ${s.alasan}`; } else s.alasan += `; ${alasan}`;
    s.chain ??= chain;
    if (!s.sumber.includes(sumber)) s.sumber.push(sumber);
  };
  // conviction (tabel sinyal, ditulis prosesAlertBaru)
  const conv = db.prepare("SELECT s.detail, t.address, t.chain FROM sinyal s JOIN tokens t ON t.id = s.token_id WHERE s.sumber = 'conviction' AND s.pada >= ?").all(sejak) as Array<{ detail: string | null; address: string; chain: string }>;
  for (const c of conv) tambah(c.address, c.chain, 100, `conviction: ${potong(c.detail ?? "", 80)}`, "conviction");
  // thesis_kol baru/diperbarui
  const th = db.prepare("SELECT ca, chain, handle, symbol, jenis, sumber FROM thesis_kol WHERE pada >= ? AND ca IS NOT NULL ORDER BY pada DESC").all(sejak) as Array<{ ca: string; chain: string | null; handle: string; symbol: string | null; jenis: string; sumber: string }>;
  for (const t of th) tambah(t.ca, t.chain, t.jenis === "diperbarui" ? 80 : 60, `thesis ${t.jenis} ${t.handle}${t.symbol ? " $" + t.symbol : ""}${t.sumber === "985" ? " (985)" : ""}`, t.sumber === "985" ? "thesis-985" : "thesis");
  // konfluensi alpha: ≥2 caller berbeda dalam jendela
  const kf = db.prepare("SELECT ca, MAX(chain) AS chain, COUNT(DISTINCT lower(caller)) AS n, GROUP_CONCAT(DISTINCT caller) AS callers FROM caller_post WHERE pada >= ? GROUP BY ca HAVING n >= 2").all(sejak) as Array<{ ca: string; chain: string | null; n: number; callers: string }>;
  for (const k of kf) tambah(k.ca, k.chain, 70, `konfluensi alpha ${k.n} caller (${potong(k.callers, 60)})`, "alpha-konfluensi");
  // narasi disebut ≥2 caller berbeda
  const nr = db.prepare("SELECT ca_json, chain, caller, callers_json FROM narasi_pesan WHERE pada >= ? AND ca_json IS NOT NULL AND (caller IS NOT NULL OR callers_json IS NOT NULL)").all(sejak) as Array<{ ca_json: string; chain: string | null; caller: string | null; callers_json: string | null }>;
  const perCa = new Map<string, { chain: string | null; callers: Set<string> }>();
  for (const n of nr) {
    let cas: string[] = [], callers: string[] = [];
    try { cas = JSON.parse(n.ca_json) as string[]; } catch { continue; }
    try { callers = n.callers_json ? (JSON.parse(n.callers_json) as string[]) : []; } catch { callers = []; }
    if (n.caller) callers.push(n.caller);
    for (const c of cas) {
      const ca = normalCa(c);
      const e = perCa.get(ca) ?? { chain: n.chain, callers: new Set<string>() };
      for (const h of callers) e.callers.add(kunciHandle(h));
      perCa.set(ca, e);
    }
  }
  for (const [ca, e] of perCa) if (e.callers.size >= 2) tambah(ca, e.chain, 50, `narasi disebut ${e.callers.size} caller`, "narasi");
  return [...out.values()].sort((a, b) => b.skor - a.skor);
}
