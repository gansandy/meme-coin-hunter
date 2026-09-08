import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { addWalletWatch, getTokenByAddress, listOpenPositions, listWalletWatch, upsertToken, type TokenRow } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { SecurityReport } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";

// ============================================================================
// HOOD INTEL — hood.vantis.sh (arahan user 3 Sep 2026 malam: "pelajari ini dan
// ambil data yang diperlukan"). Dashboard intelijen chain Robinhood dengan API JSON
// internal (tanpa kunci). Yang diambil:
//   /api/runners      token yang sedang akselerasi (skor RUNNER 0-100, dikalikan
//                     kredibilitas aliran: turnover ekstrem ≈ wash → skor ~0)
//   /api/coils        akumulasi sideways panjang (skor COIL) — bahan breakout
//   /api/smart-feed   whale buy & smart-wallet buy langsung dari on-chain
//   /api/alerts       call mereka sendiri (runner, kol-converge, coil-breakout,
//                     launch-momentum, milestone "5.3x from our call", honeypot-flag)
//   /api/forensics    forensik per token: honeypot/open-source/renounced/pajak
//                     (GoPlus TIDAK mendukung Robinhood), dev/insider/sniper hold,
//                     bot rate, duplikat X/website/gambar, ganti nama, dev serial
//   /api/wallets      wallet pintar turunan on-chain (skor, runners_hit, hit_rate)
// nginx mereka menolak user-agent curl (403) tapi menjawab user-agent browser;
// diambil sopan (tiap beberapa menit, satu per satu). Semua isi = DATA pihak ketiga.
// ============================================================================

const BASE = "https://hood.vantis.sh";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const CHAIN = "robinhood" as const;

async function ambil<T>(path: string, timeoutMs = 25_000): Promise<T | null> {
  try {
    const res = await fetch(BASE + path, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) return null;
    if (!res.ok) { logger.warn(`HOOD ${path}: HTTP ${res.status}`); return null; }
    return (await res.json()) as T;
  } catch (err) {
    logger.warn({ err: String(err).slice(0, 120) }, `HOOD ${path} gagal`);
    return null;
  }
}

interface HoodToken {
  addr: string; sym: string | null; name: string | null; category: string | null; launchpad: string | null;
  holders: number | null; legit: number | null; socials?: Record<string, string> | null;
  pool_created: number | null; ts: number; price: number | null; mcap: number | null; liq: number | null;
  vol24: number | null; vol1: number | null; buys24: number | null; sells24: number | null;
  chg5m: number | null; chg1: number | null; chg6: number | null; chg24: number | null;
  runner: number | null; coil: number | null; mindshare: number | null; detail?: Record<string, unknown>;
}
interface HoodFeed { id: number; ts: number; wallet: string; token: string; sym: string | null; kind: string; detail?: { usd?: number; why?: string; tag?: string | null }; wallet_score: number | null; runners_hit: number | null }
interface HoodAlert { id: number; ts: number; kind: string; addr: string | null; sym: string | null; title: string; body: string; score: number | null }
interface HoodWallet { addr: string; score: number; runners_hit: number; tokens_hit: number; early_buys: number; hit_rate: number; label: string | null; last_action: number | null }
export interface HoodForensik {
  pada: number; sym: string | null; bucket: string | null; legit: number | null;
  twitter: string | null; website: string | null; telegram: string | null; followers: number | null;
  twitterDup: number | null; websiteDup: number | null; telegramDup: number | null; imageDup: number | null;
  renames: number | null; handleChanged: boolean | null; delPostTokens: number | null;
  creatorTokens: number | null; creatorOpened: number | null;
  progress: number | null; // kemajuan bonding curve 0–1 (poin 5 tesis RH: pantau pra-graduasi)
  devHold: number | null; insiderHold: number | null; sniperHold: number | null; botRate: number | null; smartDegens: number | null;
  honeypot: boolean | null; openSource: boolean | null; renounced: boolean | null; buyTax: number | null; sellTax: number | null; top10: number | null;
  flags: Array<{ k: string; bad: boolean; text: string }>;
}
export interface IntelHood {
  pada: number; runner: number | null; coil: number | null; mindshare: number | null; legit: number | null;
  holders: number | null; chg1: number | null; chg24: number | null; buys24: number | null; sells24: number | null;
  category: string | null; launchpad: string | null; socials: Record<string, string> | null;
}

const kunciAddr = (a: string) => a.toLowerCase();

export function bacaIntelHood(addr: string): IntelHood | null {
  const v = kvGet(`hood_intel_${kunciAddr(addr)}`);
  if (!v) return null;
  try { return JSON.parse(v) as IntelHood; } catch { return null; }
}
export function bacaForensikHood(addr: string): HoodForensik | null {
  const v = kvGet(`hood_forensik_${kunciAddr(addr)}`);
  if (!v) return null;
  try { return JSON.parse(v) as HoodForensik; } catch { return null; }
}

function simpanIntel(t: HoodToken): void {
  const intel: IntelHood = {
    pada: Date.now(), runner: t.runner, coil: t.coil, mindshare: t.mindshare, legit: t.legit, holders: t.holders,
    chg1: t.chg1, chg24: t.chg24, buys24: t.buys24, sells24: t.sells24, category: t.category, launchpad: t.launchpad,
    socials: t.socials ?? null,
  };
  kvSet(`hood_intel_${kunciAddr(t.addr)}`, JSON.stringify(intel));
}

async function tokenDari(addr: string, sym: string | null, name: string | null, mcap: number | null, sumber: string): Promise<TokenRow | undefined> {
  let token: TokenRow | undefined = getTokenByAddress(CHAIN, addr);
  if (token) return token;
  const pairs = await fetchPairsForTokens(CHAIN, [addr]);
  token = pairs[0]
    ? upsertToken({ ...pairs[0], source: sumber })
    : upsertToken({ chain: CHAIN, address: addr, symbol: sym ?? undefined, name: name ?? undefined, mcapUsd: mcap ?? undefined, source: sumber });
  return token;
}

// Masukkan ke antrean call (prioritas tertinggi di kandidat) — sumber "hood", agar
// gerbang perhatian memberi bendera SINYAL_HOOD (bukan CALL_SMART_MONEY).
// "signal #4" / "2nd signal" → 4 / 2; tanpa keterangan = sinyal pertama
function sinyalKeDari(s: string): number {
  const m = s.match(/signal #(\d+)/i) ?? s.match(/(\d+)(?:st|nd|rd|th) signal/i);
  return m ? Number(m[1]) : 1;
}

function antreCall(token: TokenRow, oleh: string, jenis: string, teks: string, sinyalKe = 1): boolean {
  if (kvGet(`call_smart_${token.id}`) !== null) return false;
  const h = getConfig().hoodIntel;
  // Layak dibuka otomatis (uji varian H) hanya jenis terpilih & sinyal awal — HOOD sendiri
  // mengukur "3rd+ signals no added lift" dan "named-trader entries no edge".
  const autoLayak = h.autoJenis.includes(jenis) && sinyalKe <= h.maksSinyalKe;
  kvSet(`call_smart_${token.id}`, JSON.stringify({ pada: Date.now(), oleh, sumber: "hood", jenis, teks, sinyalKe, autoLayak }));
  catatSinyal({ tokenId: token.id, sumber: `hood:${jenis}`, kekuatan: sinyalKe, detail: `${oleh} · ${teks}` });
  if (token.status === "REJECTED" || token.status === "IGNORED") {
    getDb().prepare("UPDATE tokens SET status = 'WATCHING', reject_reason = 'Sinyal HOOD — dinilai ulang' WHERE id = ?").run(token.id);
  }
  return true;
}

const usd = (n: number | null | undefined) => (n == null ? "?" : "$" + Math.round(n).toLocaleString("en"));
const pct = (n: number | null | undefined) => (n == null ? "?" : `${n > 0 ? "+" : ""}${Math.round(n)}%`);

// "MC <b>$185.0k</b>" → 185000
function mcapDariBody(body: string): number | null {
  const m = body.match(/MC <b>\$([\d.,]+)([kKmM]?)<\/b>/);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return m[2]?.toLowerCase() === "k" ? n * 1e3 : m[2]?.toLowerCase() === "m" ? n * 1e6 : n;
}

export async function hoodTick(): Promise<void> {
  const cfg = getConfig();
  const h = cfg.hoodIntel;
  if (!h.aktif || !cfg.chains.robinhood) return;
  const ringkas: string[] = [];

  // 1) RUNNERS — akselerasi sekarang
  const runners = await ambil<HoodToken[]>("/api/runners");
  if (runners) {
    let masuk = 0;
    for (const t of runners) {
      if (!t.addr) continue;
      simpanIntel(t);
      if ((t.runner ?? 0) < h.runnerMin || (t.legit ?? 0) < h.legitMin) continue;
      const k = `hood_runner_${kunciAddr(t.addr)}`;
      const terakhir = Number(kvGet(k) ?? 0);
      if (Date.now() - terakhir < 6 * 3_600_000) continue;
      kvSet(k, String(Date.now()));
      const token = await tokenDari(t.addr, t.sym, t.name, t.mcap, "hood:runner");
      if (!token) continue;
      const teks = `HOOD RUNNER ${t.runner}/100 · legit ${t.legit} · MC ${usd(t.mcap)} · liq ${usd(t.liq)} · 1j ${pct(t.chg1)} · 24j ${pct(t.chg24)} · beli/jual 24j ${t.buys24 ?? "?"}/${t.sells24 ?? "?"} · holder ${t.holders ?? "?"}`;
      if (antreCall(token, `HOOD runner ${t.runner}/100`, "runner", teks)) masuk++;
      if (h.alertTelegram) notify(`🚀 HOOD runner: $${t.sym ?? "?"} (robinhood)\n${teks}\n\`${t.addr}\``);
    }
    ringkas.push(`runner ${runners.length} (${masuk} masuk antrean)`);
  }

  // 2) COILS — hanya disimpan sebagai intel (breakout datang lewat alerts)
  const coils = await ambil<HoodToken[]>("/api/coils");
  if (coils) { for (const t of coils) if (t.addr) simpanIntel(t); ringkas.push(`coil ${coils.length}`); }

  // 3) SMART-FEED — whale buy & smart-wallet buy
  const feed = await ambil<HoodFeed[]>("/api/smart-feed");
  if (feed) {
    const terakhirId = Number(kvGet("hood_feed_terakhir") ?? 0);
    let maksId = terakhirId, masuk = 0;
    for (const f of [...feed].sort((a, b) => a.id - b.id)) {
      if (f.id <= terakhirId) continue;
      maksId = Math.max(maksId, f.id);
      if (Date.now() - f.ts * 1000 > 2 * 3_600_000) continue; // riwayat lama diabaikan
      const nilai = f.detail?.usd ?? 0;
      const smart = f.kind === "smart-buy" && (f.wallet_score ?? 0) >= h.smartWalletSkorMin && (f.runners_hit ?? 0) >= 2 && nilai >= h.smartMinUsd;
      const whale = f.kind === "whale-buy" && nilai >= h.whaleMinUsd;
      if (!smart && !whale) continue;
      const k = `hood_feed_token_${kunciAddr(f.token)}`;
      if (Date.now() - Number(kvGet(k) ?? 0) < 6 * 3_600_000) continue;
      kvSet(k, String(Date.now()));
      const token = await tokenDari(f.token, f.sym, null, null, `hood:${f.kind}`);
      if (!token) continue;
      const oleh = smart ? `HOOD smart wallet ${f.wallet.slice(0, 8)} (skor ${f.wallet_score}, ${f.runners_hit} runner)` : `HOOD whale ${f.wallet.slice(0, 8)}`;
      const teks = `${f.kind} ${usd(nilai)} · ${f.detail?.why ?? ""}`;
      if (antreCall(token, oleh, f.kind, teks)) masuk++;
      if (h.alertTelegram) notify(`${smart ? "🧠" : "🐋"} HOOD ${smart ? "smart buy" : "whale buy"}: $${f.sym ?? "?"} (robinhood) ${usd(nilai)}\n${oleh}\n\`${f.token}\``);
    }
    if (maksId > terakhirId) kvSet("hood_feed_terakhir", String(maksId));
    ringkas.push(`feed ${feed.length} (${masuk} masuk antrean)`);
  }

  // 4) ALERTS — call mereka sendiri, disimpan untuk diukur; beberapa jenis ikut antrean
  const alerts = await ambil<HoodAlert[]>("/api/alerts");
  if (alerts) {
    const db = getDb();
    const ins = db.prepare("INSERT OR IGNORE INTO hood_alerts (id, ts, kind, addr, sym, title, body, score, mcap_saat, disimpan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    let baru = 0, masuk = 0;
    const posisiTerbuka = new Map(listOpenPositions().map((p) => [p.token_id, p]));
    for (const a of [...alerts].sort((x, y) => x.id - y.id)) {
      const r = ins.run(a.id, a.ts * 1000, a.kind, a.addr ? kunciAddr(a.addr) : null, a.sym, a.title, a.body, a.score, mcapDariBody(a.body ?? ""), Date.now());
      if (r.changes === 0) continue;
      baru++;
      if (!a.addr || Date.now() - a.ts * 1000 > 2 * 3_600_000) continue;
      const judul = (a.title ?? "").replace(/<[^>]+>/g, "");
      if (a.kind === "honeypot-flag") {
        const token = getTokenByAddress(CHAIN, a.addr);
        const pos = token ? posisiTerbuka.get(token.id) : undefined;
        notify(`⚠️ HOOD honeypot-flag: ${judul}${pos ? `\nPOSISI #${pos.id} TERBUKA di token ini — pertimbangkan keluar segera.` : ""}`);
        continue;
      }
      if (["kol-converge", "coil-breakout", "launch-momentum", "runner"].includes(a.kind)) {
        const token = await tokenDari(a.addr, a.sym, null, mcapDariBody(a.body ?? ""), `hood:${a.kind}`);
        if (!token) continue;
        if (antreCall(token, `HOOD ${a.kind}`, a.kind, judul, sinyalKeDari(judul + " " + (a.body ?? "").replace(/<[^>]+>/g, "")))) masuk++;
        if (h.alertTelegram && a.kind !== "runner") notify(`📡 HOOD ${a.kind}: ${judul}\n\`${a.addr}\``);
      }
    }
    ringkas.push(`alert ${alerts.length} (${baru} baru, ${masuk} masuk antrean)`);
  }

  if (ringkas.length) logger.info(`HOOD INTEL: ${ringkas.join(" · ")}`);
}

// Forensik per token — dibaca gerbang keamanan/distribusi & pembaca narasi untuk Robinhood
export async function sinkronForensikHood(): Promise<void> {
  const cfg = getConfig();
  if (!cfg.hoodIntel.aktif || !cfg.chains.robinhood) return;
  const rows = await ambil<Array<Record<string, unknown>>>("/api/forensics", 40_000);
  if (!rows) return;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const b = (v: unknown) => (typeof v === "boolean" ? v : v === 1 ? true : v === 0 ? false : null);
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  let disimpan = 0;
  const tx = getDb().transaction((daftar: Array<Record<string, unknown>>) => {
    for (const r of daftar) {
      const addr = s(r.addr);
      if (!addr) continue;
      const f: HoodForensik = {
        pada: Date.now(), sym: s(r.sym), bucket: s(r.bucket), legit: n(r.legit),
        twitter: s(r.twitter), website: s(r.website), telegram: s(r.telegram), followers: n(r.followers),
        twitterDup: n(r.twitterDup), websiteDup: n(r.websiteDup), telegramDup: n(r.telegramDup), imageDup: n(r.imageDup),
        renames: n(r.renames), handleChanged: b(r.handleChanged), delPostTokens: n(r.delPostTokens),
        creatorTokens: n(r.creatorTokens), creatorOpened: n(r.creatorOpened),
        progress: n(r.progress),
        devHold: n(r.devHold), insiderHold: n(r.insiderHold), sniperHold: n(r.sniperHold), botRate: n(r.botRate), smartDegens: n(r.smartDegens),
        honeypot: b(r.honeypot), openSource: b(r.openSource), renounced: b(r.renounced), buyTax: n(r.buyTax), sellTax: n(r.sellTax), top10: n(r.top10),
        flags: Array.isArray(r.flags) ? (r.flags as Array<{ k: string; bad: boolean; text: string }>).slice(0, 12) : [],
      };
      kvSet(`hood_forensik_${kunciAddr(addr)}`, JSON.stringify(f));
      disimpan++;
      // PRA-GRADUASI (poin 5 tesis RH): curve 40–95%, smart degen ≥2, belum di DEX → sinyal untuk diukur
      if (f.progress !== null && f.progress >= 0.4 && f.progress < 0.95 && (f.smartDegens ?? 0) >= 2 && f.bucket !== "completed") {
        const k = `hood_pragrad_${kunciAddr(addr)}`;
        if (Date.now() - Number(kvGet(k) ?? 0) > 6 * 3600e3) {
          kvSet(k, String(Date.now()));
          const tok = getTokenByAddress(CHAIN, addr);
          if (tok) catatSinyal({ tokenId: tok.id, sumber: "hood:pra-graduasi", kekuatan: Math.round(f.progress * 100), detail: `curve ${Math.round(f.progress * 100)}% · smart degen ${f.smartDegens} · sniper ${f.sniperHold ?? "?"} · insider ${f.insiderHold ?? "?"} · legit ${f.legit ?? "?"}` });
        }
      }
    }
  });
  tx(rows);
  logger.info(`HOOD forensik: ${disimpan} token disimpan`);
}

// Audit keamanan per token dari HOOD /api/token/<addr> (blok `ave_security`: honeypot dari
// GMGN, mint, open-source, LP, pajak; plus top-10 & holder). Cadangan keamanan Robinhood —
// GoPlus tidak mendukung chain ini dan forensik HOOD hanya mencakup token launchpad.
// Diambil saat dibutuhkan (fakta.ts), cache 30 menit di kv.
export async function keamananHoodToken(addr: string): Promise<{ laporan: Partial<SecurityReport>; pada: number } | null> {
  if (!getConfig().hoodIntel.aktif) return null;
  const k = `hood_token_sec_${kunciAddr(addr)}`;
  const cached = kvGet(k);
  if (cached) {
    try {
      const c = JSON.parse(cached) as { laporan: Partial<SecurityReport>; pada: number };
      if (Date.now() - c.pada < 30 * 60_000) return c;
    } catch { /* ambil ulang */ }
  }
  const j = await ambil<{ token?: Record<string, unknown> }>(`/api/token/${kunciAddr(addr)}`, 20_000);
  const t = j?.token;
  if (!t) return null;
  let ave: Record<string, unknown> = {};
  try {
    ave = typeof t.ave_security === "string" ? (JSON.parse(t.ave_security) as Record<string, unknown>) : ((t.ave_security as Record<string, unknown> | null) ?? {});
  } catch { ave = {}; }
  const b = (v: unknown) => (typeof v === "boolean" ? v : null);
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const pctDari = (v: number | null) => (v === null ? null : v <= 1 ? v * 100 : v);
  const honeypot = b(ave.honeypot) ?? b(t.honeypot);
  const laporan: Partial<SecurityReport> = {
    isHoneypot: honeypot,
    isMintable: b(ave.mint),
    isOpenSource: b(ave.not_open_source) === null ? null : !ave.not_open_source,
    lpLockedOrBurned: b(ave.lp_not_locked) === true ? false : (n(ave.locked_pct) ?? 0) > 0 || (n(ave.burned) ?? 0) > 0 ? true : null,
    lpLockedPct: n(ave.locked_pct),
    buyTaxPct: pctDari(n(ave.buy_tax)),
    sellTaxPct: pctDari(n(ave.sell_tax)),
    top10HolderPct: n(t.top10_pct),
    holderCount: n(t.holders) ?? n(ave.holders),
    dataLengkap: honeypot !== null && b(ave.mint) !== null,
  };
  const out = { laporan, pada: Date.now() };
  kvSet(k, JSON.stringify(out));
  return out;
}

// Wallet pintar turunan on-chain → daftar pantau (label "hood: …")
export async function sinkronWalletHood(): Promise<void> {
  const cfg = getConfig();
  if (!cfg.hoodIntel.aktif || !cfg.chains.robinhood) return;
  // DIMATIKAN 4 Sep 2026 04:20 (user: "5 wallet itu sampah, buang!"): 4 dari 9 wallet HOOD
  // ternyata bot noise (42 rb tx/30 hari), 5 sisanya riwayat kosong atau rugi. "Hit rate 100%"
  // HOOD = sampel 2 token. Daftar HOOD tidak lagi dimasukkan ke pantauan kecuali diaktifkan.
  if (!cfg.hoodIntel.walletKePantauan) return;
  const wallets = await ambil<HoodWallet[]>("/api/wallets");
  if (!wallets) return;
  const ada = new Set(listWalletWatch(false).filter((w) => w.chain === CHAIN).map((w) => w.address.toLowerCase()));
  let baru = 0;
  for (const w of wallets) {
    if (!w.addr || (w.runners_hit ?? 0) < 2 || (w.score ?? 0) < cfg.hoodIntel.smartWalletSkorMin) continue;
    // Bot "noise" (label HOOD TokenNoiseTx/PairNoiseTx): 16 rb beli/30 hari, hit rate 5%, realized
    // minus — ikut "kena" runner karena membeli segalanya. Dibuang (user 4 Sep 2026 04:10).
    if (/noise/i.test(w.label ?? "") || (w.hit_rate ?? 1) < 0.1) continue;
    if (ada.has(w.addr.toLowerCase())) continue;
    if (addWalletWatch(CHAIN, w.addr, `hood: skor ${w.score}, ${w.runners_hit} runner dari ${w.tokens_hit} token`)) baru++;
  }
  logger.info(`HOOD wallet: ${wallets.length} dibaca, ${baru} wallet baru masuk pantauan`);
}
