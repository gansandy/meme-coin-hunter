import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { notify, notifySinyal } from "../events.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// KOLEKTOR PASIF TAPE TRENCHES (17 Sep 2026, docs/riset/trenches-arc-bsc.md).
//
// circletrenches.com (chain arc, id 5042) dan bsctrenches.com (chain bsc, 56) adalah KEMBAR PERSIS
// rhtrenches.com: penulis sama, satu basis kode, 147 wallet KOL fomo.family yang identik di kedua chain
// (irisan 147/147 alamat). Modul ini menyalin pola collectors/rhtrenches.ts tapi GENERIK per situs:
//   • sumber utama: WebSocket wss://<host>/ws — satu koneksi per chain, ping "p" tiap 20 dtk, backoff
//     2 dtk → maks 5 mnt, zombie (sunyi > 10 mnt) ditutup paksa;
//   • cadangan: GET /api/tape?limit=60 tiap trenches.pollDetik HANYA bila WS tidak terbuka (+1× saat WS
//     baru tersambung, untuk menutup celah putus);
//   • tujuan: tabel arc_tape / bsc_tape (migrasi 072) — skema rh_tape + priced/two_sided/followers/flags.
//
// Kolektor ini TIDAK membuka posisi dan TIDAK menulis fomo_wallet (impor identitas handle→alamat dikerjakan
// sekali oleh alat/impor-trenches.ts). Satu-satunya keluaran ke pengguna adalah kartu 👑 ELIT GLOBAL saat
// anggota klan elit MEMBELI — pengamatan, maksimum 1 kartu per token per jam.
//
// Label situs (planted/spoofed/gifted/…), funding dan payer disimpan sebagai INFO di kolom terpisah. Itu data
// pihak ketiga yang belum diaudit silang dengan arc_swap — jangan dijadikan gerbang.

export interface SitusTrenches {
  chain: string;   // nilai kolom chain & kunci job
  nama: string;    // untuk log
  dasar: string;   // https://host
  ws: string;      // wss://host/ws
  tabel: "arc_tape" | "bsc_tape";
}

export const SITUS: Record<"arc" | "bsc", SitusTrenches> = {
  arc: { chain: "arc", nama: "circletrenches", dasar: "https://circletrenches.com", ws: "wss://circletrenches.com/ws", tabel: "arc_tape" },
  bsc: { chain: "bsc", nama: "bsctrenches", dasar: "https://bsctrenches.com", ws: "wss://bsctrenches.com/ws", tabel: "bsc_tape" },
};

const USER_AGENT = "MemeCoinHunter/2 (kolektor pasif)";
const HEADERS = { "user-agent": USER_AGENT };

export interface TrenchesTapeRow {
  id: number | string;
  ts: number; // detik
  tx: string;
  side: "buy" | "sell";
  usd: number | null;
  amount: number | null;
  price: number | null;
  new_position: number | boolean | null;
  is_stock: number | boolean | null;
  block: number | null;
  priced: string | null;
  quote_token: string | null;
  two_sided: number | boolean | null;
  funding: string | null;
  payer: string | null;
  handle: string | null;
  display_name: string | null;
  followers: number | null;
  wallet: string | null;
  token: string | null;
  symbol: string | null;
  name: string | null;
  mark: number | null;
  liquidity: number | null;
  pair_url: string | null;
  mcap: number | null;
  buys24: number | null;
  sells24: number | null;
  pair_created_at: number | null; // detik
  flags: string[] | null;
}

export interface TrenchesTraderRow {
  address: string;
  handle: string | null;
  display_name: string | null;
  followers: number | null;
  profile_url: string | null;
  volume: number | null;
  fills: number | null;
  buys: number | null;
  sells: number | null;
  last_ts: number | null;
  realized_pnl: number | null;
  closed_trades: number | null;
  wins: number | null;
  open_bags: number | null;
  open_cost: number | null;
  open_value: number | null;
  unrealized_pnl: number | null;
  net_pnl: number | null;
  win_rate: number | null;
  state: string | null;
  active: boolean | null;
}

export interface TrenchesStatus {
  ok: boolean; chain: string; chain_id: number; wallets: number; source?: string;
  lag_seconds: number; last_block: number; trades: number; first_ts?: number;
  latency: { n: number; median: number; p90: number } | null; viewers: number; provider: string;
}

type PesanWs = { type?: string; data?: unknown };

// ───────────────────────────── HTTP (dipakai kolektor & alat) ─────────────────────────────
// Port 443 kedua situs kadang lambat/timeout dari luar (riset 17 Sep) → retry, bukan menyerah.

export async function ambilStatusTrenches(s: SitusTrenches): Promise<TrenchesStatus> {
  return getJson<TrenchesStatus>(`${s.dasar}/api/status`, { headers: HEADERS, timeoutMs: 15_000, retries: 3 });
}

export async function ambilTapeTrenches(s: SitusTrenches, limit = 60): Promise<TrenchesTapeRow[]> {
  const n = Math.min(Math.max(1, limit), 500);
  const rows = await getJson<TrenchesTapeRow[]>(`${s.dasar}/api/tape?limit=${n}`, { headers: HEADERS, timeoutMs: 20_000, retries: 3 });
  return Array.isArray(rows) ? rows : [];
}

export async function ambilTraderTrenches(s: SitusTrenches): Promise<TrenchesTraderRow[]> {
  const rows = await getJson<TrenchesTraderRow[]>(`${s.dasar}/api/traders`, { headers: HEADERS, timeoutMs: 30_000, retries: 3 });
  return Array.isArray(rows) ? rows : [];
}

// ───────────────────────────── normalisasi & simpan ─────────────────────────────
// Pelajaran rhtrenches: WS memberi boolean di tempat REST memberi 0/1 — SQLite menolak boolean dan handler
// onmessage yang melempar = uncaught exception yang MEMATIKAN bot. Semua dipaksa ke angka/teks/null.

export function angka(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x === "boolean") return x ? 1 : 0;
  if (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x))) return Number(x);
  return null;
}
export function teks(x: unknown): string | null {
  return typeof x === "string" ? x : x == null ? null : typeof x === "number" || typeof x === "boolean" ? String(x) : null;
}

export function barisValid(r: unknown): r is TrenchesTapeRow {
  const x = r as Partial<TrenchesTapeRow> | null;
  return !!x && typeof x === "object" && x.id !== undefined && x.id !== null && typeof x.ts === "number" && (x.side === "buy" || x.side === "sell");
}

type DbHunter = ReturnType<typeof getDb>;
const stmtCache = new Map<string, { db: DbHunter; stmt: ReturnType<DbHunter["prepare"]> }>();

/**
 * Simpan fill ke arc_tape/bsc_tape. Dedup DUA lapis: id_sumber (`<chain>:<id situs>`) dan
 * (tx, side, wallet, token, amount) — id WS dan REST sama, tapi jaga-jaga bila indexer memberi id baru untuk
 * fill yang sama (pelajaran rhtrenches). Mengembalikan baris yang BENAR-BENAR baru.
 * `db` boleh disuntik untuk uji.
 */
export function simpanTapeTrenches(s: SitusTrenches, rows: unknown[], diterimaPada = Date.now(), db: DbHunter = getDb()): TrenchesTapeRow[] {
  const c = stmtCache.get(s.tabel);
  let stmt = c && c.db === db ? c.stmt : null;
  if (!stmt) {
    stmt = db.prepare(
      `INSERT INTO ${s.tabel} (id_sumber, ts_ms, tx, side, usd, amount, price, handle, followers, wallet, token, symbol, chain, mcap, liquidity, pair_created_at, new_position, is_stock, block, priced, two_sided, funding, payer, flags, json_mentah, diterima_pada)
       SELECT @id_sumber, @ts_ms, @tx, @side, @usd, @amount, @price, @handle, @followers, @wallet, @token, @symbol, @chain, @mcap, @liquidity, @pair_created_at, @new_position, @is_stock, @block, @priced, @two_sided, @funding, @payer, @flags, @json_mentah, @diterima_pada
       WHERE NOT EXISTS (SELECT 1 FROM ${s.tabel} WHERE id_sumber = @id_sumber)
         AND NOT EXISTS (SELECT 1 FROM ${s.tabel} WHERE tx = @tx AND side = @side AND wallet = @wallet AND token = @token AND amount = @amount)`,
    );
    stmtCache.set(s.tabel, { db, stmt });
  }
  const jadi = stmt;
  const baru: TrenchesTapeRow[] = [];
  const tx = db.transaction((list: unknown[]) => {
    for (const r of list) {
      if (!barisValid(r)) continue;
      const pairDibuat = angka(r.pair_created_at);
      const info = jadi.run({
        id_sumber: `${s.chain}:${String(r.id)}`,
        ts_ms: Math.round(r.ts * 1000),
        tx: teks(r.tx),
        side: r.side,
        usd: angka(r.usd),
        amount: angka(r.amount),
        price: angka(r.price),
        handle: teks(r.handle),
        followers: angka(r.followers),
        wallet: teks(r.wallet)?.toLowerCase() ?? null,
        token: teks(r.token)?.toLowerCase() ?? null,
        symbol: teks(r.symbol),
        chain: s.chain,
        mcap: angka(r.mcap),
        liquidity: angka(r.liquidity),
        pair_created_at: pairDibuat ? Math.round(pairDibuat * 1000) : null,
        new_position: angka(r.new_position),
        is_stock: angka(r.is_stock),
        block: angka(r.block),
        priced: teks(r.priced),
        two_sided: angka(r.two_sided),
        funding: teks(r.funding),
        payer: teks(r.payer)?.toLowerCase() ?? null,
        flags: Array.isArray(r.flags) && r.flags.length ? JSON.stringify(r.flags) : null,
        json_mentah: JSON.stringify(r),
        diterima_pada: diterimaPada,
      });
      if (info.changes > 0) baru.push(r);
    }
  });
  tx(rows);
  return baru;
}

/** Pemetaan handle→alamat menurut situs (dipakai alat impor; kolektor sendiri tidak menulis fomo_wallet). */
export function petaHandleWallet(rows: TrenchesTraderRow[]): Array<{ handle: string; wallet: string; row: TrenchesTraderRow }> {
  const out: Array<{ handle: string; wallet: string; row: TrenchesTraderRow }> = [];
  for (const t of rows) {
    const w = typeof t?.address === "string" ? t.address.trim().toLowerCase() : "";
    const h = typeof t?.handle === "string" ? t.handle.replace(/^@/, "").trim() : "";
    if (!/^0x[0-9a-f]{40}$/.test(w) || !h) continue;
    out.push({ handle: h, wallet: w, row: t });
  }
  return out;
}

// ───────────────────────────── kartu 👑 ELIT GLOBAL ─────────────────────────────

const usdFmt = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`;
const norm = (h: unknown): string => String(h ?? "").replace(/^@/, "").trim().toLowerCase();

let cacheElit: { pada: number; set: Set<string> } | null = null;

/** Handle klan elit (belajar/klanElit.daftarAnggota) + handle tambahan pemilik; di-cache 10 mnt. */
async function handleElit(): Promise<Set<string>> {
  if (cacheElit && Date.now() - cacheElit.pada < 10 * 60e3) return cacheElit.set;
  const set = new Set<string>();
  try {
    const { daftarAnggota } = await import("../belajar/klanElit.js");
    const d = daftarAnggota();
    for (const h of d.anggota) set.add(norm(h));
    for (const h of d.tambahan) set.add(norm(h));
  } catch (err) {
    logger.debug({ err: String(err) }, "trenches: daftar klan elit tidak tersedia");
  }
  cacheElit = { pada: Date.now(), set };
  return set;
}

/** Handle yang alamatnya sudah kita kenal di fomo_wallet (= "wallet terpantau"); cache 10 mnt. */
let cacheFw: { pada: number; set: Set<string> } | null = null;
function handleFomoWallet(): Set<string> {
  if (cacheFw && Date.now() - cacheFw.pada < 10 * 60e3) return cacheFw.set;
  const set = new Set<string>();
  try {
    for (const r of getDb().prepare("SELECT DISTINCT handle FROM fomo_wallet WHERE handle IS NOT NULL").all() as Array<{ handle: string }>) {
      set.add(norm(r.handle));
    }
  } catch { /* tabel belum ada */ }
  cacheFw = { pada: Date.now(), set };
  return set;
}

function tautanToken(chain: string, ca: string): string {
  return chain === "arc" ? `https://explorer.arc.io/address/${ca}` : `https://gmgn.ai/bsc/token/${REF_GMGN}_${ca}`;
}

/**
 * Kartu pengamatan saat anggota klan elit MEMBELI di Arc/BSC. Maksimum 1 kartu per token per jam.
 * Tidak pernah membuka posisi; label situs ("planted"/"spoofed") ikut ditampilkan sebagai peringatan.
 */
export async function kartuElitTrenches(s: SitusTrenches, baru: TrenchesTapeRow[]): Promise<number> {
  const cfg = getConfig().trenches;
  if (!cfg.kartuElit || !baru.length) return 0;
  const elit = await handleElit();
  if (!elit.size) return 0;
  const dikenal = handleFomoWallet();
  const kini = Date.now();
  let n = 0;
  for (const r of baru) {
    if (r.side !== "buy") continue;
    const h = norm(r.handle);
    if (!h || !elit.has(h)) continue;
    const ca = teks(r.token)?.toLowerCase();
    if (!ca) continue;
    if ((angka(r.usd) ?? 0) < cfg.kartuMinUsd) continue;
    const kunci = `trenches_elit_${s.chain}_${ca}`;
    if (kini - Number(kvGet(kunci) ?? 0) < 3600e3) continue;
    kvSet(kunci, String(kini));
    const lahir = angka(r.pair_created_at);
    const umurMenit = lahir ? Math.round((kini / 1000 - lahir) / 60) : null;
    const label = Array.isArray(r.flags) && r.flags.length ? r.flags.join(", ") : null;
    const teksKartu = [
      `👑 ELIT GLOBAL beli — @${r.handle ?? "?"} · $${r.symbol ?? "?"} (${s.chain})`,
      `Ukuran ${usdFmt(angka(r.usd))} · mcap ${usdFmt(angka(r.mcap))} · likuiditas ${usdFmt(angka(r.liquidity))}${umurMenit === null ? "" : ` · umur token ${umurMenit} mnt`}`,
      `Sumber: tape ${s.nama} (147 wallet KOL fomo.family)${dikenal.has(h) ? " · alamat handle ini juga ada di fomo_wallet" : ""}.`,
      label ? `⚠️ Situs menandai fill ini: ${label} — label pihak ketiga, belum kami audit silang.` : null,
      `⚠️ Pengamatan dari tape chain, bukan posisi dan bukan ajakan beli.`,
      `\`${ca}\``,
      tautanToken(s.chain, ca),
    ].filter(Boolean).join("\n");
    logger.info(teksKartu); notify(teksKartu); notifySinyal(teksKartu);
    n++;
  }
  return n;
}

// ───────────────────────────── WebSocket per situs ─────────────────────────────

interface StatusWs {
  ws: WebSocket | null;
  terbuka: boolean;
  gagalBeruntun: number;
  sambungUlangPada: number;
  pesanTerakhir: number;
  perluTutupCelah: boolean;
  ping: NodeJS.Timeout | null;
  sudahLogMulai: boolean;
}

const st = new Map<string, StatusWs>();
function stat(s: SitusTrenches): StatusWs {
  let x = st.get(s.chain);
  if (!x) {
    x = { ws: null, terbuka: false, gagalBeruntun: 0, sambungUlangPada: 0, pesanTerakhir: 0, perluTutupCelah: false, ping: null, sudahLogMulai: false };
    st.set(s.chain, x);
  }
  return x;
}

function wsAktifSekarang(s: SitusTrenches): boolean {
  const x = stat(s);
  return !!x.ws && x.terbuka && x.ws.readyState === 1;
}

function tutupWs(s: SitusTrenches): void {
  const x = stat(s);
  if (x.ping) clearInterval(x.ping);
  x.ping = null;
  x.terbuka = false;
  if (x.ws) { try { x.ws.close(); } catch { /* abaikan */ } }
  x.ws = null;
}

function catatGagalWs(s: SitusTrenches, alasan: string): void {
  tutupWs(s);
  const x = stat(s);
  x.gagalBeruntun++;
  const tunggu = Math.min(300_000, 2000 * 2 ** Math.min(x.gagalBeruntun, 8)) + Math.random() * 1000;
  x.sambungUlangPada = Date.now() + tunggu;
  const log = x.gagalBeruntun <= 3 ? logger.warn.bind(logger) : logger.debug.bind(logger);
  log({ alasan, gagal: x.gagalBeruntun }, `${s.nama}: WS gagal — coba lagi ${Math.round(tunggu / 1000)} dtk (polling sementara)`);
}

function tanganiPesan(s: SitusTrenches, raw: string): void {
  let m: PesanWs;
  try { m = JSON.parse(raw) as PesanWs; } catch { return; }
  const tipe = String(m?.type ?? "?");
  if (tipe === "fills" && Array.isArray(m.data)) {
    const baru = simpanTapeTrenches(s, m.data);
    if (baru.length) {
      const c = baru[0]!;
      const jeda = Math.round((Date.now() - c.ts * 1000) / 100) / 10;
      logger.debug({ baru: baru.length, jedaDtk: jeda }, `${s.nama}: ${baru.length} fill baru via WS (${c.handle ?? "?"} ${c.side} ${c.symbol ?? "?"} $${Math.round(angka(c.usd) ?? 0)})`);
      void kartuElitTrenches(s, baru).catch((err) => logger.debug({ err: String(err) }, `${s.nama}: kartu elit gagal`));
    }
  } else if (tipe === "hello" && m.data && typeof m.data === "object") {
    const d = m.data as Partial<TrenchesStatus>;
    logger.debug({ wallets: d.wallets, lag: d.lag_seconds, viewers: d.viewers }, `${s.nama}: hello`);
  }
  // "labels" dan tipe lain: diabaikan
}

function sambungWs(s: SitusTrenches): void {
  const x = stat(s);
  if (x.ws) return;
  if (typeof WebSocket !== "function") {
    logger.warn(`${s.nama}: WebSocket global tidak tersedia (butuh Node ≥ 22) — pakai polling saja`);
    x.sambungUlangPada = Date.now() + 3600_000;
    return;
  }
  if (Date.now() < x.sambungUlangPada) return;
  let sock: WebSocket;
  try { sock = new WebSocket(s.ws); } catch (err) { catatGagalWs(s, String(err)); return; }
  x.ws = sock;
  x.terbuka = false;
  const bukaTimeout = setTimeout(() => {
    if (x.ws === sock && !x.terbuka) {
      logger.debug(`${s.nama}: WS tidak terbuka dalam 15 dtk — ditutup`);
      try { sock.close(); } catch { /* abaikan */ }
    }
  }, 15_000);
  sock.onopen = () => {
    if (x.ws !== sock) return;
    clearTimeout(bukaTimeout);
    x.terbuka = true;
    x.gagalBeruntun = 0;
    x.pesanTerakhir = Date.now();
    x.perluTutupCelah = true;
    if (x.ping) clearInterval(x.ping);
    x.ping = setInterval(() => {
      if (x.ws === sock && sock.readyState === 1) { try { sock.send("p"); } catch { /* abaikan */ } }
    }, 20_000);
    logger.info(`${s.nama}: WebSocket tersambung`);
  };
  sock.onmessage = (ev: MessageEvent) => {
    if (x.ws !== sock) return;
    x.pesanTerakhir = Date.now();
    // Error di handler event WS = uncaught exception yang MEMATIKAN proses bot → wajib ditangkap di sini
    try {
      const data = ev.data;
      if (typeof data === "string") tanganiPesan(s, data);
      else if (data && typeof (data as { toString?: () => string }).toString === "function") tanganiPesan(s, String(data));
    } catch (err) {
      logger.warn({ err: String(err) }, `${s.nama}: pesan WS gagal diproses`);
    }
  };
  sock.onerror = () => { /* onclose selalu menyusul */ };
  sock.onclose = (ev: CloseEvent) => {
    clearTimeout(bukaTimeout);
    if (x.ws !== sock) return;
    const sempatTerbuka = x.terbuka;
    tutupWs(s);
    if (sempatTerbuka) {
      x.gagalBeruntun = 0;
      x.sambungUlangPada = Date.now() + 2000 + Math.random() * 4000;
      logger.info({ code: ev.code }, `${s.nama}: WebSocket terputus — sambung ulang sebentar lagi, sementara polling`);
    } else {
      catatGagalWs(s, `close ${ev.code}${ev.reason ? ` ${ev.reason}` : ""}`);
    }
  };
}

// ───────────────────────────── tick ─────────────────────────────

async function pollTape(s: SitusTrenches, limit: number): Promise<void> {
  const rows = await ambilTapeTrenches(s, limit);
  const baru = simpanTapeTrenches(s, rows);
  if (baru.length) {
    logger.debug({ baru: baru.length, dari: rows.length }, `${s.nama}: fill baru via polling`);
    await kartuElitTrenches(s, baru).catch(() => 0);
  }
}

/** Satu tick kolektor untuk satu situs: jaga WS, polling cadangan hanya bila WS tidak terbuka. */
export async function trenchesTick(s: SitusTrenches, aktifChain: boolean): Promise<void> {
  const cfg = getConfig().trenches;
  const x = stat(s);
  if (!cfg.aktif || !aktifChain) {
    if (x.ws) tutupWs(s);
    return;
  }
  if (!x.sudahLogMulai) {
    x.sudahLogMulai = true;
    logger.info(`${s.nama}: kolektor pasif mulai (chain ${s.chain} → ${s.tabel}, WS ${cfg.wsAktif ? "aktif" : "mati"}, polling cadangan ${cfg.pollDetik} dtk)`);
  }
  if (cfg.wsAktif) {
    if (wsAktifSekarang(s) && Date.now() - x.pesanTerakhir > 10 * 60_000) {
      logger.debug(`${s.nama}: WS sunyi > 10 mnt — ditutup untuk sambung ulang`);
      catatGagalWs(s, "sunyi");
    }
    if (!x.ws) sambungWs(s);
  } else if (x.ws) {
    tutupWs(s);
  }
  if (!wsAktifSekarang(s) || x.perluTutupCelah) {
    x.perluTutupCelah = false;
    try { await pollTape(s, 60); } catch (err) { logger.debug({ err: String(err) }, `${s.nama}: polling tape gagal`); }
  }
}

/** Situs menurut config (URL boleh diganti pemilik tanpa menyentuh kode); default = konstanta SITUS. */
export function situsDari(chain: "arc" | "bsc"): SitusTrenches {
  const c = getConfig().trenches[chain];
  const dasar = (c.url || SITUS[chain].dasar).replace(/\/+$/, "");
  let host = SITUS[chain].dasar.replace(/^https?:\/\//, "");
  try { host = new URL(dasar).host; } catch { /* pakai default */ }
  return { ...SITUS[chain], dasar, ws: `wss://${host}/ws` };
}

export async function trenchesArcTick(): Promise<void> {
  await trenchesTick(situsDari("arc"), getConfig().trenches.arc.aktif);
}
export async function trenchesBscTick(): Promise<void> {
  await trenchesTick(situsDari("bsc"), getConfig().trenches.bsc.aktif);
}

/** Untuk uji/berhenti rapi. */
export function hentikanTrenches(): void {
  for (const s of Object.values(SITUS)) tutupWs(s);
}

/** Status ringkas untuk alat uji/dashboard. */
export function statusTrenches(): Record<string, { ws: boolean; gagal: number; pesanTerakhir: number }> {
  const out: Record<string, { ws: boolean; gagal: number; pesanTerakhir: number }> = {};
  for (const s of Object.values(SITUS)) {
    const x = stat(s);
    out[s.chain] = { ws: wsAktifSekarang(s), gagal: x.gagalBeruntun, pesanTerakhir: x.pesanTerakhir };
  }
  return out;
}
