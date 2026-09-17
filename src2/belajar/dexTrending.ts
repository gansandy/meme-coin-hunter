// ============================================================================
// PENGUMPUL `dex_trending` (17 Sep 2026) — jawaban pipa data untuk kritik direktur/user:
// "trader yang untung memilih token yang SUDAH TERSARING PASAR (halaman utama/trending DexScreener,
//  bukan rug, bukan tax 99 %), lalu entry."
//
// Riset J (docs/riset/hasil-j.md) hanya sanggup menyaring alert KOL setelah kejadian, karena kita TIDAK punya
// rekaman historis "apa yang ada di halaman depan DexScreener jam sekian". Job ini merekamnya: tiap 15 menit
// ambil daftar trending/boost/profil per chain, simpan snapshot angka PADA saat itu (mcap, likuiditas, vol24,
// vol1h, umur, peringkat) + bendera keamanan, lalu tandai `bersih = 1` bila lolos saringan semesta bersih.
// Beberapa hari kemudian kita punya semesta historis tanpa look-ahead untuk backtest berikutnya.
//
// HEMAT KUOTA (aturan proyek: riset on-chain berat butuh izin user; Alchemy pernah habis 6 Sep):
//   • ±3 req DexScreener daftar + ≤ 10 req hidrasi `/tokens/v1` (30 alamat per req) + ≤ 4 req GeckoTerminal
//     trending per tick = ± 17 req/15 mnt. Batas DexScreener 60/mnt (daftar) & 300/mnt (pair).
//   • GMGN TIDAK dipanggil per token. Bendera keamanan dibaca dari `tokens.security_json` / `gmgn_json` yang
//     sudah ada; hanya `dexTrending.maksSecurityPerTick` (baku 20) token BARU yang diambil `fetchSecurityOpen`.
//   • Tidak membuka posisi, tidak mengirim kartu, tidak menyentuh live — murni pengumpul data.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getTokenByAddress, setTokenSecurity } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchTrendingPools, geckoMendukung } from "../collectors/geckoterminal.js";
import { fetchSecurityOpen } from "../collectors/gmgnOpen.js";
import { hitungSkorRug } from "../keputusan/skorRug.js";
import type { Chain, DiscoveredToken, SecurityReport } from "../collectors/types.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

const DS = "https://api.dexscreener.com";
const KV_COBA_SEC = "dex_trending_sec_coba"; // {chain|ca: ts} — token yang keamanannya sudah pernah dicoba
const CHAIN_DS: Record<string, string> = { solana: "solana", robinhood: "robinhood", bsc: "bsc", base: "base" };
const DS_KE_CHAIN: Record<string, string> = { solana: "solana", robinhood: "robinhood", bsc: "bsc", base: "base" };

// Ambang saringan "bersih" — sengaja SAMA dengan src2/alat/bt-j.ts supaya semesta yang dikumpulkan di sini
// bisa langsung dibandingkan dengan hasil riset J.
export const AMBANG_BERSIH = {
  taxMaksPct: 5,
  skorRugMaks: 40,
  liqMinUsd: 50_000,
  umurMinMenit: 60,
  volRasioMin: 2,   // vol24h >= 2 x likuiditas
} as const;

interface Kandidat {
  chain: string; ca: string; sumber: string; peringkat: number;
  symbol?: string; nama?: string; pairAddress?: string;
  mcap?: number; liq?: number; vol24?: number; vol1h?: number; pairCreatedAt?: number;
}

const kunci = (c: Kandidat) => `${c.chain}|${c.ca.toLowerCase()}|${c.sumber}`;
const normCa = (chain: string, a: string) => (chain === "solana" ? a : a.toLowerCase());

/** Daftar alamat token dari satu endpoint boost/profil DexScreener (tanpa detail harga). */
async function daftarDs(path: string, sumber: string, chains: string[]): Promise<Kandidat[]> {
  try {
    const data = await getJson<Array<{ chainId?: string; tokenAddress?: string }>>(`${DS}${path}`, { cacheTtlMs: 60_000 });
    const out: Kandidat[] = [];
    const nPer: Record<string, number> = {};
    for (const d of data ?? []) {
      const chain = d.chainId ? DS_KE_CHAIN[d.chainId] : undefined;
      if (!chain || !chains.includes(chain) || !d.tokenAddress) continue;
      nPer[chain] = (nPer[chain] ?? 0) + 1;
      out.push({ chain, ca: normCa(chain, d.tokenAddress), sumber, peringkat: nPer[chain]! });
    }
    return out;
  } catch (err) {
    logger.warn({ err: String(err), path }, "dexTrending: daftar DexScreener gagal");
    return [];
  }
}

/** Trending pools GeckoTerminal (solana/bsc/base/arc; robinhood tidak didukung Gecko). */
async function daftarGecko(chains: string[]): Promise<Kandidat[]> {
  const out: Kandidat[] = [];
  for (const chain of chains) {
    if (!geckoMendukung(chain as Chain)) continue;
    try {
      const pools = await fetchTrendingPools(chain as Chain);
      pools.forEach((p: DiscoveredToken, i) => {
        out.push({
          chain, ca: normCa(chain, p.address), sumber: "gt:trending", peringkat: i + 1,
          symbol: p.symbol, nama: p.name, pairAddress: p.pairAddress,
          mcap: p.mcapUsd, liq: p.liquidityUsd, vol24: p.vol24hUsd, vol1h: p.vol1hUsd, pairCreatedAt: p.pairCreatedAt,
        });
      });
    } catch (err) {
      logger.warn({ err: String(err), chain }, "dexTrending: trending Gecko gagal");
    }
  }
  return out;
}

/** Lengkapi mcap/liq/vol/umur lewat /tokens/v1 (30 alamat per req) untuk kandidat yang belum punya angka. */
async function hidrasi(kandidat: Kandidat[]): Promise<void> {
  const perChain = new Map<string, Set<string>>();
  for (const k of kandidat) {
    if (k.liq != null && k.mcap != null) continue;
    if (!CHAIN_DS[k.chain]) continue;
    const s = perChain.get(k.chain) ?? new Set<string>();
    s.add(k.ca);
    perChain.set(k.chain, s);
  }
  for (const [chain, set] of perChain) {
    const addrs = [...set].slice(0, 90); // maks 3 req per chain
    if (!addrs.length) continue;
    let pairs: DiscoveredToken[] = [];
    try {
      pairs = await fetchPairsForTokens(chain as Chain, addrs, 60_000);
    } catch (err) {
      logger.warn({ err: String(err), chain }, "dexTrending: hidrasi pair gagal");
      continue;
    }
    const byAddr = new Map<string, DiscoveredToken>();
    for (const p of pairs) byAddr.set(normCa(chain, p.address), p);
    for (const k of kandidat) {
      if (k.chain !== chain) continue;
      const p = byAddr.get(k.ca);
      if (!p) continue;
      k.symbol ??= p.symbol; k.nama ??= p.name; k.pairAddress ??= p.pairAddress;
      k.mcap ??= p.mcapUsd; k.liq ??= p.liquidityUsd; k.vol24 ??= p.vol24hUsd; k.vol1h ??= p.vol1hUsd;
      k.pairCreatedAt ??= p.pairCreatedAt;
    }
  }
}

interface Keamanan { honeypot: number | null; pajak: number | null; skor: number | null; keras: number | null }
function keamananDariDb(tokenId: number | null, chain: string, liq: number | null, mcap: number | null, vol24: number | null): Keamanan {
  const kosong: Keamanan = { honeypot: null, pajak: null, skor: null, keras: null };
  if (tokenId == null) return kosong;
  const row = getDb().prepare("SELECT security_json s, gmgn_json g FROM tokens WHERE id = ?").get(tokenId) as { s: string | null; g: string | null } | undefined;
  if (!row || (!row.s && !row.g)) return kosong;
  let sec: Partial<SecurityReport> | null = null, gm: Record<string, unknown> | null = null;
  if (row.s) try { sec = JSON.parse(row.s) as Partial<SecurityReport>; } catch { /* json rusak */ }
  if (row.g) try { gm = JSON.parse(row.g) as Record<string, unknown>; } catch { /* json rusak */ }
  return keamananDari(sec, gm, chain, liq, mcap, vol24);
}
function keamananDari(sec: Partial<SecurityReport> | null, gm: Record<string, unknown> | null, chain: string, liq: number | null, mcap: number | null, vol24: number | null): Keamanan {
  let honeypot: number | null = null, pajak: number | null = null;
  if (sec) {
    if (typeof sec.isHoneypot === "boolean") honeypot = sec.isHoneypot ? 1 : 0;
    const bt = Number(sec.buyTaxPct ?? NaN), st = Number(sec.sellTaxPct ?? NaN);
    if (Number.isFinite(bt) || Number.isFinite(st)) pajak = Math.max(Number.isFinite(bt) ? bt : 0, Number.isFinite(st) ? st : 0);
  }
  if (gm) {
    if (honeypot === null && gm.isHoneypot != null) honeypot = Number(gm.isHoneypot) === 1 ? 1 : 0;
    if (pajak === null) {
      const bt = Number(gm.buyTax ?? NaN), st = Number(gm.sellTax ?? NaN);
      if (Number.isFinite(bt) || Number.isFinite(st)) {
        const m = Math.max(Number.isFinite(bt) ? bt : 0, Number.isFinite(st) ? st : 0);
        pajak = m <= 1 ? m * 100 : m; // GMGN memberi pecahan (0,05) atau persen
      }
    }
  }
  if (!sec && !gm) return { honeypot, pajak, skor: null, keras: null };
  const r = hitungSkorRug({ chain, security: sec, gmgn: gm, liquidityUsd: liq, mcapUsd: mcap, vol24hUsd: vol24, scam: null });
  return { honeypot, pajak, skor: Math.round(r.skor), keras: r.keras ? 1 : 0 };
}

/** Saringan semesta bersih pada waktu snapshot — sama dengan definisi di src2/alat/bt-j.ts. */
export function nilaiBersih(k: Kandidat, km: Keamanan, umurMenit: number | null): { bersih: boolean; alasan: string[] } {
  const alasan: string[] = [];
  if (km.honeypot === 1) alasan.push("honeypot");
  if (km.pajak != null && km.pajak > AMBANG_BERSIH.taxMaksPct) alasan.push(`pajak > ${AMBANG_BERSIH.taxMaksPct} %`);
  if (km.honeypot === null && km.pajak === null) alasan.push("tanpa data keamanan");
  if (km.skor != null && km.skor > AMBANG_BERSIH.skorRugMaks) alasan.push("skor_rug > 40");
  if (k.liq == null) alasan.push("likuiditas tak diketahui");
  else if (k.liq < AMBANG_BERSIH.liqMinUsd) alasan.push(`likuiditas < ${AMBANG_BERSIH.liqMinUsd / 1000}k`);
  if (umurMenit == null) alasan.push("umur tak diketahui");
  else if (umurMenit < AMBANG_BERSIH.umurMinMenit) alasan.push("umur < 1 j");
  if (k.vol24 == null) alasan.push("vol24h tak diketahui");
  else if (k.liq != null && k.vol24 < AMBANG_BERSIH.volRasioMin * k.liq) alasan.push("vol24h < 2× liq");
  return { bersih: alasan.length === 0, alasan };
}

export async function dexTrendingTick(): Promise<void> {
  const cfg = getConfig().dexTrending;
  if (!cfg.aktif) return;
  const chains = cfg.chains;
  const chainsDs = chains.filter((c) => !!CHAIN_DS[c]);
  const ts = Math.floor(Date.now() / 60_000) * 60_000; // dibulatkan ke menit: satu tick = satu nilai ts

  const kandidat: Kandidat[] = [];
  if (chainsDs.length) {
    kandidat.push(...await daftarDs("/token-boosts/top/v1", "ds:boost-top", chainsDs));
    kandidat.push(...await daftarDs("/token-boosts/latest/v1", "ds:boost-latest", chainsDs));
    kandidat.push(...await daftarDs("/token-profiles/latest/v1", "ds:profil", chainsDs));
  }
  kandidat.push(...await daftarGecko(chains));

  // buang duplikat (chain, ca, sumber) — satu token bisa muncul dua kali di satu daftar
  const unik = new Map<string, Kandidat>();
  for (const k of kandidat) if (!unik.has(kunci(k))) unik.set(kunci(k), k);
  const daftar = [...unik.values()];
  if (!daftar.length) { logger.info("dexTrending: daftar kosong"); return; }

  await hidrasi(daftar);

  // token yang sudah dikenal bot → id + keamanan dari DB; token BARU → maks `maksSecurityPerTick` panggilan GMGN.
  // Memo `coba` mencegah kebocoran kuota: tanpa ini token yang tidak ada di tabel `tokens` (mis. seluruh Arc, yang
  // GMGN-nya 401) akan diminta ulang SETIAP tick selamanya — 20 panggilan sia-sia tiap 15 menit.
  const coba = kvGetJson<Record<string, number>>(KV_COBA_SEC, {});
  const idCache = new Map<string, number | null>();
  const perluSecurity: Kandidat[] = [];
  for (const k of daftar) {
    const kk = `${k.chain}|${k.ca.toLowerCase()}`;
    if (!idCache.has(kk)) {
      const t = getTokenByAddress(k.chain, k.ca);
      idCache.set(kk, t?.id ?? null);
      const punya = t && (t.security_json || t.gmgn_json);
      if (!punya && ts - (coba[kk] ?? 0) > cfg.cobaLagiJam * 3_600_000) perluSecurity.push(k);
    }
  }
  // hanya token yang sudah ada di `tokens` yang keamanannya bisa disimpan permanen (setTokenSecurity butuh id);
  // untuk token yang belum dikenal, hasilnya dipakai untuk baris snapshot ini dan diwarisi baris berikutnya (§warisan).
  const securityBaru = new Map<string, Partial<SecurityReport>>();
  let nSec = 0;
  for (const k of perluSecurity) {
    if (nSec >= cfg.maksSecurityPerTick) break;
    const kk = `${k.chain}|${k.ca.toLowerCase()}`;
    nSec++;
    coba[kk] = ts;
    try {
      const s = await fetchSecurityOpen(k.chain as Chain, k.ca);
      if (!s) continue;
      securityBaru.set(kk, s);
      const id = idCache.get(kk);
      if (id != null) setTokenSecurity(id, JSON.stringify(s));
    } catch (err) {
      logger.warn({ err: String(err), ca: k.ca }, "dexTrending: fetchSecurityOpen gagal");
    }
  }
  for (const [kk, t] of Object.entries(coba)) if (ts - t > 7 * 86400_000) delete coba[kk];
  kvSetJson(KV_COBA_SEC, coba);

  // §warisan: untuk token yang tidak punya keamanan di `tokens`, pakai bendera yang sudah pernah direkam
  // di `dex_trending` (24 jam terakhir) supaya baris berulang tetap berlabel tanpa memanggil GMGN lagi.
  const qWaris = getDb().prepare(
    `SELECT honeypot, pajak_maks_pct pajak, skor_rug skor, rug_keras keras FROM dex_trending
      WHERE chain = ? AND lower(ca) = ? AND honeypot IS NOT NULL AND ts > ? ORDER BY ts DESC LIMIT 1`,
  );

  const ins = getDb().prepare(
    `INSERT OR IGNORE INTO dex_trending
       (ts, chain, ca, symbol, nama, pair_address, mcap_usd, liq_usd, vol24_usd, vol1h_usd, umur_menit, pair_created_at,
        sumber, peringkat, token_id, honeypot, pajak_maks_pct, skor_rug, rug_keras, bersih, alasan_kotor)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  let nBersih = 0;
  const tulis = getDb().transaction((rows: Kandidat[]) => {
    for (const k of rows) {
      const kk = `${k.chain}|${k.ca.toLowerCase()}`;
      const tokenId = idCache.get(kk) ?? null;
      const liq = k.liq ?? null, mcap = k.mcap ?? null, vol24 = k.vol24 ?? null;
      const baru = securityBaru.get(kk);
      let km = baru ? keamananDari(baru, null, k.chain, liq, mcap, vol24) : keamananDariDb(tokenId, k.chain, liq, mcap, vol24);
      if (km.honeypot === null && km.pajak === null) {
        const w = qWaris.get(k.chain, k.ca.toLowerCase(), ts - 86400_000) as Keamanan | undefined;
        if (w) km = { honeypot: w.honeypot, pajak: w.pajak, skor: w.skor, keras: w.keras };
      }
      const umurMenit = k.pairCreatedAt ? (ts - k.pairCreatedAt) / 60_000 : null;
      const v = nilaiBersih(k, km, umurMenit);
      if (v.bersih) nBersih++;
      ins.run(
        ts, k.chain, k.ca, k.symbol ?? null, k.nama ?? null, k.pairAddress ?? null,
        mcap, liq, vol24, k.vol1h ?? null, umurMenit, k.pairCreatedAt ?? null,
        k.sumber, k.peringkat, tokenId, km.honeypot, km.pajak, km.skor, km.keras,
        v.bersih ? 1 : 0, v.bersih ? null : v.alasan.join(" · "),
      );
    }
  });
  tulis(daftar);

  // simpan ringan: buang snapshot lebih tua dari `simpanHari`
  const batas = ts - cfg.simpanHari * 86400_000;
  getDb().prepare("DELETE FROM dex_trending WHERE ts < ?").run(batas);

  logger.info(
    { baris: daftar.length, bersih: nBersih, security: nSec, chains: chains.join(",") },
    `dexTrending: ${daftar.length} baris (${nBersih} bersih), ${nSec} fetchSecurityOpen`,
  );
}

/** Ringkasan untuk dashboard//uji: berapa token trending bersih per chain dalam `jam` terakhir. */
export function ringkasDexTrending(jam = 24): Array<{ chain: string; baris: number; token: number; bersih: number }> {
  return getDb().prepare(
    `SELECT chain, COUNT(*) baris, COUNT(DISTINCT ca) token, SUM(bersih) bersih
       FROM dex_trending WHERE ts > ? GROUP BY chain ORDER BY baris DESC`,
  ).all(Date.now() - jam * 3_600_000) as Array<{ chain: string; baris: number; token: number; bersih: number }>;
}
