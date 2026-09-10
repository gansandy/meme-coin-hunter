import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

// KOLEKTOR PASIF rhtrenches.com (10 Sep 2026) — "live fomo.family trader tape" chain Robinhood (id 4663;
// robinhoodtrenches.com mengarah ke domain yang sama). Situs mengindeks 147 wallet trader fomo.family lewat
// QuickNode (lag median ~1 dtk). Kita hanya MENDENGAR:
//   • sumber utama: WebSocket wss://rhtrenches.com/ws — satu koneksi, reconnect backoff. Format pesan (diamati
//     10 Sep 2026 dari /ws dan app.js situs): {type:"hello", data:<status>} saat sambung, {type:"fills",
//     data:[<baris tape>...]} untuk trade baru, {type:"labels", data:...} (diabaikan). Klien resmi mengirim "p"
//     tiap 20 dtk sebagai ping — kita ikut.
//   • cadangan: GET /api/tape?limit=60 tiap rhtrenches.pollDetik HANYA bila WS tidak terbuka (+1× saat WS
//     baru tersambung, untuk menutup celah).
//   • /api/traders tiap rhtrenches.simpanTraderJam jam → tabel rh_trader.
// Semua ke tabel rh_tape / rh_trader (migrasi 040). TIDAK membuka posisi, TIDAK menulis fomo_wallet, TIDAK notify
// Telegram — bahan uji: alamat trader rhtrenches vs fomo_wallet (fomoscan) dan latensi vs alert copyfomo
// (alat/uji-rhtrenches.ts). Default rhtrenches.aktif=false.

const DASAR = "https://rhtrenches.com";
const WS_URL = "wss://rhtrenches.com/ws";
const USER_AGENT = "MemeCoinHunter/2 (kolektor pasif)";
const HEADERS = { "user-agent": USER_AGENT };
const CHAIN = "robinhood";

export interface RhTapeRow {
  id: number;
  ts: number; // detik
  tx: string;
  side: "buy" | "sell";
  usd: number | null;
  amount: number | null;
  price: number | null;
  new_position: number | null;
  is_stock: number | null;
  block: number | null;
  quote_token: string | null;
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
  flags: string[];
}

export interface RhTraderRow {
  address: string;
  handle: string | null;
  display_name: string | null;
  followers: number | null;
  profile_url: string | null;
  volume: number | null;
  fills: number | null;
  buys: number | null;
  sells: number | null;
  last_ts: number | null; // detik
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

export interface RhStatus {
  ok: boolean;
  chain: string;
  chain_id: number;
  wallets: number;
  lag_seconds: number;
  last_block: number;
  trades: number;
  latency: { n: number; median: number; p90: number } | null;
  viewers: number;
  last_ts: number;
  server_ts: number;
  provider: string;
}

type PesanWs = { type?: string; data?: unknown };

// ---------------------------------------------------------------------------
// HTTP (dipakai kolektor dan alat uji)
export async function ambilStatusRh(): Promise<RhStatus> {
  return getJson<RhStatus>(`${DASAR}/api/status`, { headers: HEADERS, timeoutMs: 10_000, retries: 1 });
}

export async function ambilTapeRh(limit = 60): Promise<RhTapeRow[]> {
  const rows = await getJson<RhTapeRow[]>(`${DASAR}/api/tape?limit=${Math.min(Math.max(1, limit), 500)}&stocks=true`, { headers: HEADERS, timeoutMs: 15_000, retries: 1 });
  return Array.isArray(rows) ? rows : [];
}

export async function ambilTraderRh(): Promise<RhTraderRow[]> {
  const rows = await getJson<RhTraderRow[]>(`${DASAR}/api/traders`, { headers: HEADERS, timeoutMs: 20_000, retries: 1 });
  return Array.isArray(rows) ? rows : [];
}

// ---------------------------------------------------------------------------
// Simpan tape: dedup per id (UNIQUE id_sumber) dan per (tx, side, wallet, token, amount) — id WS dan REST sama,
// tapi jaga-jaga bila indexer memberi id baru untuk fill yang sama.
function barisValid(r: unknown): r is RhTapeRow {
  const x = r as Partial<RhTapeRow> | null;
  return !!x && typeof x === "object" && x.id !== undefined && typeof x.ts === "number" && (x.side === "buy" || x.side === "sell");
}

// Nilai dari WS berbeda tipe dengan REST (diamati 10 Sep 2026: new_position/is_stock boolean di WS, 0/1 di /api/tape;
// SQLite menolak boolean → uji lokal pertama crash di handler onmessage). Semua dipaksa ke angka/teks/null.
function angka(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x === "boolean") return x ? 1 : 0;
  if (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x))) return Number(x);
  return null;
}
function teks(x: unknown): string | null {
  return typeof x === "string" ? x : x == null ? null : typeof x === "number" || typeof x === "boolean" ? String(x) : null;
}

let stmtSimpan: ReturnType<ReturnType<typeof getDb>["prepare"]> | null = null;

export function simpanTapeRh(rows: unknown[], diterimaPada = Date.now()): number {
  const db = getDb();
  if (!stmtSimpan) {
    stmtSimpan = db.prepare(
      `INSERT INTO rh_tape (id_sumber, ts_ms, tx, side, usd, amount, price, handle, wallet, token, symbol, chain, mcap, liquidity, pair_created_at, new_position, is_stock, json_mentah, diterima_pada)
       SELECT @id_sumber, @ts_ms, @tx, @side, @usd, @amount, @price, @handle, @wallet, @token, @symbol, @chain, @mcap, @liquidity, @pair_created_at, @new_position, @is_stock, @json_mentah, @diterima_pada
       WHERE NOT EXISTS (SELECT 1 FROM rh_tape WHERE id_sumber = @id_sumber)
         AND NOT EXISTS (SELECT 1 FROM rh_tape WHERE tx = @tx AND side = @side AND wallet = @wallet AND token = @token AND amount = @amount)`,
    );
  }
  const stmt = stmtSimpan;
  let baru = 0;
  const tx = db.transaction((list: unknown[]) => {
    for (const r of list) {
      if (!barisValid(r)) continue;
      const pairDibuat = angka(r.pair_created_at);
      const info = stmt.run({
        id_sumber: String(r.id),
        ts_ms: Math.round(r.ts * 1000),
        tx: teks(r.tx),
        side: r.side,
        usd: angka(r.usd),
        amount: angka(r.amount),
        price: angka(r.price),
        handle: teks(r.handle),
        wallet: teks(r.wallet)?.toLowerCase() ?? null,
        token: teks(r.token)?.toLowerCase() ?? null,
        symbol: teks(r.symbol),
        chain: CHAIN,
        mcap: angka(r.mcap),
        liquidity: angka(r.liquidity),
        pair_created_at: pairDibuat ? Math.round(pairDibuat * 1000) : null,
        new_position: angka(r.new_position),
        is_stock: angka(r.is_stock),
        json_mentah: JSON.stringify(r),
        diterima_pada: diterimaPada,
      });
      baru += info.changes;
    }
  });
  tx(rows);
  return baru;
}

export function simpanTraderRh(rows: RhTraderRow[]): number {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO rh_trader (address, handle, followers, state, active, net_pnl, win_rate, fills, last_ts, json_mentah, diperbarui_pada)
     VALUES (@address, @handle, @followers, @state, @active, @net_pnl, @win_rate, @fills, @last_ts, @json_mentah, @diperbarui_pada)
     ON CONFLICT(address) DO UPDATE SET handle = excluded.handle, followers = excluded.followers, state = excluded.state, active = excluded.active,
       net_pnl = excluded.net_pnl, win_rate = excluded.win_rate, fills = excluded.fills, last_ts = excluded.last_ts, json_mentah = excluded.json_mentah,
       diperbarui_pada = excluded.diperbarui_pada`,
  );
  const now = Date.now();
  let n = 0;
  db.transaction(() => {
    for (const t of rows) {
      if (!t || typeof t.address !== "string" || !t.address) continue;
      stmt.run({
        address: t.address.toLowerCase(),
        handle: t.handle ?? null,
        followers: t.followers ?? null,
        state: t.state ?? null,
        active: t.active == null ? null : t.active ? 1 : 0,
        net_pnl: t.net_pnl ?? null,
        win_rate: t.win_rate ?? null,
        fills: t.fills ?? null,
        last_ts: t.last_ts ? Math.round(t.last_ts * 1000) : null,
        json_mentah: JSON.stringify(t),
        diperbarui_pada: now,
      });
      n++;
    }
  })();
  return n;
}

/** Wallet trader menurut rhtrenches (dari rh_trader). Untuk dipakai modul lain nanti — kolektor ini TIDAK menulis fomo_wallet. */
export function daftarWalletRhtrenches(): Array<{ handle: string; wallet: string }> {
  const rows = getDb().prepare("SELECT handle, address FROM rh_trader WHERE handle IS NOT NULL AND handle != ''").all() as Array<{ handle: string; address: string }>;
  return rows.map((r) => ({ handle: r.handle, wallet: r.address }));
}

// ---------------------------------------------------------------------------
// WebSocket: satu koneksi, backoff 2 dtk → maks 5 mnt, ping "p" tiap 20 dtk (mengikuti klien resmi).
let ws: WebSocket | null = null;
let wsTerbuka = false;
let wsGagalBeruntun = 0;
let wsSambungUlangPada = 0; // jangan menyambung lagi sebelum waktu ini (backoff)
let wsPesanTerakhir = 0;
let wsPerluTutupCelah = false; // WS baru tersambung → satu polling untuk menutup celah
let pingTimer: NodeJS.Timeout | null = null;
let sudahLogMulai = false;
const tipePesanDilihat = new Set<string>();

function wsAktifSekarang(): boolean {
  return !!ws && wsTerbuka && ws.readyState === 1;
}

function tutupWs(): void {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  wsTerbuka = false;
  if (ws) {
    try { ws.close(); } catch { /* abaikan */ }
  }
  ws = null;
}

function tanganiPesan(teks: string): void {
  let m: PesanWs;
  try {
    m = JSON.parse(teks) as PesanWs;
  } catch {
    return;
  }
  const tipe = String(m?.type ?? "?");
  if (!tipePesanDilihat.has(tipe)) {
    tipePesanDilihat.add(tipe);
    logger.debug({ tipe }, "rhtrenches: tipe pesan WS baru terlihat");
  }
  if (tipe === "fills" && Array.isArray(m.data)) {
    const baru = simpanTapeRh(m.data);
    if (baru > 0) {
      const contoh = (m.data as RhTapeRow[]).find(barisValid);
      const jeda = contoh ? Math.round((Date.now() - contoh.ts * 1000) / 100) / 10 : null;
      logger.debug({ baru, jedaDtk: jeda }, `rhtrenches: ${baru} fill baru via WS${contoh ? ` (${contoh.handle ?? "?"} ${contoh.side} ${contoh.symbol ?? "?"} $${Math.round(contoh.usd ?? 0)})` : ""}`);
    }
  } else if (tipe === "hello" && m.data && typeof m.data === "object") {
    const d = m.data as Partial<RhStatus>;
    logger.debug({ wallets: d.wallets, lag: d.lag_seconds, viewers: d.viewers }, "rhtrenches: hello");
  }
  // "labels" dan tipe lain: diabaikan
}

function sambungWs(): void {
  if (ws) return;
  if (typeof WebSocket !== "function") {
    logger.warn("rhtrenches: WebSocket global tidak tersedia (butuh Node ≥ 22) — pakai polling saja");
    wsSambungUlangPada = Date.now() + 3600_000;
    return;
  }
  const now = Date.now();
  if (now < wsSambungUlangPada) return;
  let sock: WebSocket;
  try {
    sock = new WebSocket(WS_URL);
  } catch (err) {
    catatGagalWs(String(err));
    return;
  }
  ws = sock;
  wsTerbuka = false;
  const bukaTimeout = setTimeout(() => {
    if (ws === sock && !wsTerbuka) {
      logger.debug("rhtrenches: WS tidak terbuka dalam 15 dtk — ditutup");
      try { sock.close(); } catch { /* abaikan */ }
    }
  }, 15_000);
  sock.onopen = () => {
    if (ws !== sock) return;
    clearTimeout(bukaTimeout);
    wsTerbuka = true;
    wsGagalBeruntun = 0;
    wsPesanTerakhir = Date.now();
    wsPerluTutupCelah = true;
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (ws === sock && sock.readyState === 1) {
        try { sock.send("p"); } catch { /* abaikan */ }
      }
    }, 20_000);
    logger.info("rhtrenches: WebSocket tersambung");
  };
  sock.onmessage = (ev: MessageEvent) => {
    if (ws !== sock) return;
    wsPesanTerakhir = Date.now();
    // Error di handler event WS = uncaught exception yang MEMATIKAN proses bot → wajib ditangkap di sini
    try {
      const data = ev.data;
      if (typeof data === "string") tanganiPesan(data);
      else if (data && typeof (data as { toString?: () => string }).toString === "function") tanganiPesan(String(data));
    } catch (err) {
      logger.warn({ err: String(err) }, "rhtrenches: pesan WS gagal diproses");
    }
  };
  sock.onerror = () => {
    // onclose selalu menyusul; cukup catat di sana
  };
  sock.onclose = (ev: CloseEvent) => {
    clearTimeout(bukaTimeout);
    if (ws !== sock) return;
    const sempatTerbuka = wsTerbuka;
    tutupWs();
    if (sempatTerbuka) {
      wsGagalBeruntun = 0;
      wsSambungUlangPada = Date.now() + 2000 + Math.random() * 4000; // seperti klien resmi
      logger.info({ code: ev.code }, "rhtrenches: WebSocket terputus — sambung ulang sebentar lagi, sementara polling");
    } else {
      catatGagalWs(`close ${ev.code}${ev.reason ? ` ${ev.reason}` : ""}`);
    }
  };
}

function catatGagalWs(alasan: string): void {
  tutupWs();
  wsGagalBeruntun++;
  const tunggu = Math.min(300_000, 2000 * 2 ** Math.min(wsGagalBeruntun, 8)) + Math.random() * 1000;
  wsSambungUlangPada = Date.now() + tunggu;
  const log = wsGagalBeruntun <= 3 ? logger.warn.bind(logger) : logger.debug.bind(logger);
  log({ alasan, gagal: wsGagalBeruntun }, `rhtrenches: WS gagal — coba lagi ${Math.round(tunggu / 1000)} dtk (polling sementara)`);
}

// ---------------------------------------------------------------------------
async function pollTape(limit: number): Promise<void> {
  const rows = await ambilTapeRh(limit);
  const baru = simpanTapeRh(rows);
  if (baru > 0) logger.debug({ baru, dari: rows.length }, "rhtrenches: fill baru via polling");
}

async function sinkronTrader(): Promise<void> {
  const rows = await ambilTraderRh();
  const n = simpanTraderRh(rows);
  kvSet("rh_trader_sinkron_pada", String(Date.now()));
  logger.info(`rhtrenches: ${n} trader disinkronkan ke rh_trader`);
}

/** Tick kolektor (dipanggil scheduler tiap rhtrenches.pollDetik). Satu WS; polling hanya bila WS tidak terbuka. */
export async function rhtrenchesTick(): Promise<void> {
  const cfg = getConfig().rhtrenches;
  if (!cfg.aktif) {
    if (ws) tutupWs();
    return;
  }
  if (!sudahLogMulai) {
    sudahLogMulai = true;
    logger.info(`rhtrenches: kolektor pasif mulai (WS ${cfg.wsAktif ? "aktif" : "mati"}, polling cadangan ${cfg.pollDetik} dtk, trader tiap ${cfg.simpanTraderJam} jam) — hanya menyimpan ke rh_tape/rh_trader`);
  }
  if (cfg.wsAktif) {
    // WS terbuka tapi sunyi > 10 mnt (ping "p" pun tak dibalas) → anggap zombie, tutup agar tersambung ulang
    if (wsAktifSekarang() && Date.now() - wsPesanTerakhir > 10 * 60_000) {
      logger.debug("rhtrenches: WS sunyi > 10 mnt — ditutup untuk sambung ulang");
      catatGagalWs("sunyi");
    }
    if (!ws) sambungWs();
  } else if (ws) {
    tutupWs();
  }
  const perluPoll = !wsAktifSekarang() || wsPerluTutupCelah;
  if (perluPoll) {
    wsPerluTutupCelah = false;
    try {
      await pollTape(60);
    } catch (err) {
      logger.debug({ err: String(err) }, "rhtrenches: polling tape gagal");
    }
  }
  const terakhir = Number(kvGet("rh_trader_sinkron_pada") ?? 0);
  if (Date.now() - terakhir >= cfg.simpanTraderJam * 3600_000) {
    try {
      await sinkronTrader();
    } catch (err) {
      kvSet("rh_trader_sinkron_pada", String(Date.now() - cfg.simpanTraderJam * 3600_000 + 10 * 60_000)); // coba lagi 10 mnt
      logger.warn({ err: String(err) }, "rhtrenches: sinkron trader gagal");
    }
  }
}

/** Untuk uji/berhenti rapi: tutup WS. */
export function hentikanRhtrenches(): void {
  tutupWs();
}

/** Status ringkas untuk alat uji/dashboard. */
export function statusRhtrenches(): { ws: boolean; gagal: number; pesanTerakhir: number } {
  return { ws: wsAktifSekarang(), gagal: wsGagalBeruntun, pesanTerakhir: wsPesanTerakhir };
}
