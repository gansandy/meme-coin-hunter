import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { addWalletWatch, getTokenByAddress, listWalletWatch, upsertToken } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// KOL FOMO — wallet yang banyak diikuti di app Fomo (arahan user 3 Sep 2026):
// "kumpulkan wallet-wallet ini, mana yang di-follow orang, jadi kita ada datanya;
//  kalau mereka mengambil posisi kita diberi alert untuk jadi acuan, bahkan copy trade."
//
// Fomo tidak punya API publik dan web app-nya butuh login. Sumbernya: fomoscope.xyz,
// reseller independen yang menyajikan "tape" Fomo (leaderboard, beli/jual, posisi)
// sebagai REST; paket gratis per IP 30 req/menit, kunci fsk_ menaikkan batas.
// Catatan kesegaran (3 Sep): leaderboard/posisi diperbarui tiap 15–30 mnt; tape
// beli/jual bisa tertinggal berjam-jam saat pipeline mereka "degraded" — /stats
// memberi lastOccurredAt, dicatat ke kv agar dashboard jujur soal umur data.
//
// Yang dilakukan:
//  1. sinkronKolFomo (tiap jam): leaderboard metric=followers (7d & 30d) → tabel
//     kol_fomo; top-N (≥ minFollowerPantau) → wallet_watch (dipakai gerbang distribusi
//     sebagai WALLET_PANTAUAN_PEGANG) dengan label "fomo:<handle> (<followers> pengikut)".
//  2. tapeFomoTick (tiap 3 mnt): /events since=<checkpoint> → tabel kol_fomo_events
//     (semua trader, bahan menilai KOL mana yang call-nya profit). Beli oleh KOL
//     ≥ minFollowerAlert & ≥ minUsdAlert → kv call_smart_<token> (sumber "fomo")
//     + alert Telegram. Dedupe per KOL+token 6 jam.
// ============================================================================

const JARINGAN: Record<number, Chain> = { 1399811149: "solana", 8453: "base", 56: "bsc" };

interface TraderApi {
  traderId: string; handle: string | null; displayName: string | null; walletAddress: string | null;
  followers: number | null; netPnlUsd: string | null; winRate: number | null; rank: number | null; capturedAt: string;
}
interface EventApi {
  id: string; type: string; traderId: string; tokenId: string; usdValue: string | null; occurredAt: string; capturedAt: string;
  payload?: { tokenAddress?: string; networkId?: number; body?: Record<string, unknown> };
}

async function ambil<T>(path: string): Promise<T | null> {
  const cfg = getConfig().kolFomo;
  const headers: Record<string, string> = { accept: "application/json", "user-agent": "MemeCoinHunter/0.1 (personal research bot)" };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  try {
    const res = await fetch(cfg.dasarUrl + path, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) {
      logger.warn("fomoscope: rate limit (paket gratis per IP) — tick dilewati");
      return null;
    }
    if (!res.ok) {
      logger.debug({ status: res.status, path }, "fomoscope gagal");
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    logger.debug({ err: String(err), path }, "fomoscope error");
    return null;
  }
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
// Leaderboard memakai 9e19 sebagai nilai "tidak diketahui" untuk PnL — buang.
function pnlWajar(v: unknown): number | null {
  const n = num(v);
  return n === null || Math.abs(n) > 1e12 ? null : n;
}

// ---------- 1. Leaderboard → kol_fomo + wallet_watch ----------
export async function sinkronKolFomo(): Promise<void> {
  const cfg = getConfig().kolFomo;
  const db = getDb();
  const now = Date.now();
  const gabung = new Map<string, { t: TraderApi; pnl7d: number | null; pnl30d: number | null; rank7d: number | null; rank30d: number | null }>();
  for (const jendela of ["7d", "30d"] as const) {
    // 500 trader (batas fomoscope) — bahan mesin wallet Fomo (belajar/walletFomo.ts); yang masuk
    // wallet_watch tetap dibatasi kolFomo.maksWalletPantau (daftar W beku).
    const r = await ambil<{ items?: TraderApi[] }>(`/traders?window=${jendela}&metric=followers&limit=500`);
    for (const t of r?.items ?? []) {
      const s = gabung.get(t.traderId) ?? { t, pnl7d: null, pnl30d: null, rank7d: null, rank30d: null };
      if (jendela === "7d") { s.pnl7d = pnlWajar(t.netPnlUsd); s.rank7d = t.rank; }
      else { s.pnl30d = pnlWajar(t.netPnlUsd); s.rank30d = t.rank; }
      if ((t.followers ?? 0) > (s.t.followers ?? 0)) s.t = t;
      gabung.set(t.traderId, s);
    }
    await new Promise((r) => setTimeout(r, 2_500));
  }
  if (gabung.size === 0) {
    logger.warn("KOL Fomo: leaderboard kosong / tidak terjangkau");
    return;
  }
  const up = db.prepare(
    `INSERT INTO kol_fomo (trader_id, handle, display_name, chain, wallet, followers, pnl_7d_usd, pnl_30d_usd, rank_7d, rank_30d, win_rate, first_seen, last_seen, aktif)
     VALUES (@trader_id, @handle, @display_name, 'solana', @wallet, @followers, @pnl_7d_usd, @pnl_30d_usd, @rank_7d, @rank_30d, @win_rate, @now, @now, 1)
     ON CONFLICT(trader_id) DO UPDATE SET handle = excluded.handle, display_name = excluded.display_name, wallet = COALESCE(excluded.wallet, kol_fomo.wallet),
       followers = excluded.followers, pnl_7d_usd = COALESCE(excluded.pnl_7d_usd, kol_fomo.pnl_7d_usd), pnl_30d_usd = COALESCE(excluded.pnl_30d_usd, kol_fomo.pnl_30d_usd),
       rank_7d = excluded.rank_7d, rank_30d = excluded.rank_30d, win_rate = COALESCE(excluded.win_rate, kol_fomo.win_rate), last_seen = excluded.last_seen, aktif = 1`,
  );
  const tx = db.transaction(() => {
    for (const s of gabung.values()) {
      up.run({
        trader_id: s.t.traderId, handle: s.t.handle, display_name: s.t.displayName, wallet: s.t.walletAddress,
        followers: s.t.followers ?? 0, pnl_7d_usd: s.pnl7d, pnl_30d_usd: s.pnl30d, rank_7d: s.rank7d, rank_30d: s.rank30d,
        win_rate: num(s.t.winRate), now,
      });
    }
  });
  tx();

  // Wallet pantauan: top-N berdasarkan pengikut — dipakai gerbang distribusi & penjaga posisi
  const sudah = new Set(listWalletWatch(false).map((w) => `${w.chain}:${w.address}`));
  const kandidat = [...gabung.values()]
    .filter((s) => s.t.walletAddress && (s.t.followers ?? 0) >= cfg.minFollowerPantau)
    .sort((a, b) => (b.t.followers ?? 0) - (a.t.followers ?? 0))
    .slice(0, cfg.maksWalletPantau);
  let baru = 0;
  for (const s of kandidat) {
    const kunci = `solana:${s.t.walletAddress}`;
    if (sudah.has(kunci)) continue;
    if (addWalletWatch("solana", s.t.walletAddress!, `fomo:${s.t.handle ?? s.t.displayName ?? "?"} (${Math.round((s.t.followers ?? 0) / 1000)}k pengikut)`)) baru++;
  }
  kvSet("kol_fomo_sinkron_terakhir", String(now));
  logger.info(`KOL Fomo: ${gabung.size} trader di leaderboard pengikut, ${kandidat.length} jadi wallet pantauan (${baru} baru).`);
}

// ---------- 2. Tape beli/jual → kol_fomo_events + call smart money + alert ----------
export async function tapeFomoTick(): Promise<void> {
  const cfg = getConfig().kolFomo;
  const db = getDb();
  const sejak = kvGet("kol_fomo_tape_occurred"); // ISO occurredAt event terbaru yang sudah disimpan
  const path = `/events?limit=200${sejak ? `&since=${encodeURIComponent(sejak)}` : ""}`;
  const r = await ambil<{ items?: EventApi[]; next?: string | null }>(path);
  if (!r) return;
  const items = (r.items ?? []).filter((e) => e && e.id);
  kvSet("kol_fomo_tape_terakhir", String(Date.now()));
  if (items.length === 0) return;

  const kol = new Map<string, { handle: string | null; followers: number }>();
  for (const k of db.prepare("SELECT trader_id, handle, followers FROM kol_fomo WHERE aktif = 1").all() as Array<{ trader_id: string; handle: string | null; followers: number }>) {
    kol.set(k.trader_id, { handle: k.handle, followers: k.followers });
  }
  const ins = db.prepare(
    `INSERT OR IGNORE INTO kol_fomo_events (id, trader_id, handle, type, chain, token_address, ticker, usd_value, mcap_usd, price_usd, is_first_buy, occurred_at, captured_at, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let disimpan = 0;
  let terbaru = sejak ? Date.parse(sejak) : 0;
  const beliKol: Array<{ e: EventApi; chain: Chain; alamat: string; handle: string; followers: number; ticker: string | null; mcap: number | null; usd: number }> = [];
  const tx = db.transaction(() => {
    for (const e of items) {
      const body = e.payload?.body ?? {};
      const netId = e.payload?.networkId ?? Number(e.tokenId.split(":")[1]);
      const chain = JARINGAN[netId];
      const alamat = e.payload?.tokenAddress ?? e.tokenId.split(":")[0];
      if (!chain || !alamat) continue;
      const handle = (body.userHandle as string) ?? (body.displayName as string) ?? kol.get(e.traderId)?.handle ?? null;
      const usd = num(e.usdValue) ?? 0;
      const mcap = num(body.marketCap) ?? num(body.fdv);
      const t = Date.parse(e.occurredAt);
      const res = ins.run(
        e.id, e.traderId, handle, e.type, chain, alamat, (body.ticker as string) ?? null, usd, mcap, num(body.price),
        body.isFirstBuy === true ? 1 : body.isFirstBuy === false ? 0 : null, t, Date.parse(e.capturedAt) || null,
        JSON.stringify({ ...body, tokenImageUrl: undefined, userImageUrl: undefined }).slice(0, 2000),
      );
      if (res.changes > 0) disimpan++;
      if (t > terbaru) terbaru = t;
      const k = kol.get(e.traderId);
      // Hanya pembelian yang masih segar yang jadi alert/call — tape sumber bisa tertinggal jam-jaman
      const segar = Date.now() - t <= cfg.maksUmurAlertMenit * 60_000;
      if (e.type === "buy" && k && k.followers >= cfg.minFollowerAlert && usd >= cfg.minUsdAlert && res.changes > 0 && segar) {
        beliKol.push({ e, chain, alamat, handle: handle ?? k.handle ?? e.traderId.slice(0, 8), followers: k.followers, ticker: (body.ticker as string) ?? null, mcap, usd });
      }
    }
  });
  tx();
  if (terbaru > 0) kvSet("kol_fomo_tape_occurred", new Date(terbaru).toISOString());
  if (disimpan > 0) logger.info(`Tape Fomo: ${disimpan} event baru disimpan (terbaru ${new Date(terbaru).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })}), ${beliKol.length} pembelian KOL`);

  // Pembelian KOL → call smart money (prioritas antrean) + alert. Dedupe 6 jam per KOL+token.
  for (const b of beliKol) {
    const kunciDedupe = `kol_fomo_alert_${b.e.traderId}_${b.chain}_${b.alamat}`;
    const lalu = Number(kvGet(kunciDedupe) ?? 0);
    if (Date.now() - lalu < 6 * 3_600_000) continue;
    kvSet(kunciDedupe, String(Date.now()));

    let token = getTokenByAddress(b.chain, b.alamat);
    if (!token) {
      try {
        const pairs = await fetchPairsForTokens(b.chain, [b.alamat]);
        if (pairs[0]) token = upsertToken({ ...pairs[0], source: "fomo:kol" });
      } catch {}
    }
    if (!token) token = upsertToken({ chain: b.chain, address: b.alamat, symbol: b.ticker ?? undefined, mcapUsd: b.mcap ?? undefined, source: "fomo:kol" });
    if (token) {
      if (kvGet(`call_smart_${token.id}`) === null) {
        kvSet(`call_smart_${token.id}`, JSON.stringify({ pada: Date.now(), oleh: b.handle, sumber: "fomo", followers: b.followers, usd: b.usd, teks: "" }));
        if (token.status === "REJECTED" || token.status === "IGNORED") {
          db.prepare("UPDATE tokens SET status = 'WATCHING', reject_reason = 'KOL Fomo membeli — dinilai ulang' WHERE id = ?").run(token.id);
        }
      }
    }
    const umurMenit = Math.round((Date.now() - Date.parse(b.e.occurredAt)) / 60_000);
    const pesan =
      `🐋 KOL Fomo ${b.handle} (${Math.round(b.followers / 1000)}k pengikut) BELI $${b.ticker ?? token?.symbol ?? "?"} ` +
      `$${Math.round(b.usd).toLocaleString("en")}${b.mcap ? ` di MC $${Math.round(b.mcap).toLocaleString("en")}` : ""}` +
      `${b.e.payload?.body?.isFirstBuy ? " (beli pertama)" : ""} — ${umurMenit} mnt lalu\n` +
      `CA: ${b.alamat}\n` +
      `Token masuk antrean penilaian prioritas call smart money.`;
    logger.info(pesan.split("\n")[0]!);
    if (cfg.alertTelegram) notify(pesan);
  }
}
