import { logger } from "./logger.js";
import { dataGmgnDitahan } from "./jalurLive.js";
import { catatKejadianGmgn } from "./kejadianGmgn.js";

// Satu gerbang HTTP untuk semua API gratis: token-bucket per host + retry + cache.
// Batas konservatif agar tidak pernah kena banned di API gratis.

type Bucket = { capacity: number; tokens: number; refillPerSec: number; last: number };

const buckets = new Map<string, Bucket>();

const HOST_LIMITS: Record<string, { capacity: number; refillPerSec: number }> = {
  "api.dexscreener.com": { capacity: 5, refillPerSec: 4 }, // ~240/menit (batas 300)
  "api.geckoterminal.com": { capacity: 1, refillPerSec: 0.25 }, // ~15/menit: di 0,33 masih 32× 429 dalam 2 menit walau konsumen tunggal // ~20/menit — di 0,42 masih sering 429 (batas resmi 30, praktik lebih ketat)
  "api.gopluslabs.io": { capacity: 2, refillPerSec: 0.5 }, // ~30/menit
  "gmgn.ai": { capacity: 1, refillPerSec: 0.15 }, // sangat hati-hati (semi-privat)
  "public-api.birdeye.so": { capacity: 1, refillPerSec: 0.8 }, // free tier ~1 rps
  // GMGN OpenAPI pakai SISTEM BOBOT (free = weight 5/detik; endpoint berat seperti
  // top_traders bobotnya bisa 5) — kita pernah kena BAN karena ini. Sangat pelan saja.
  // 4 Sep 2026: kunci DAGANG (paket gratis) berbagi jatah per IP dengan kunci data ini. Sempat
  // 0,25 saat mencari penyebab ban; penyebabnya polling status order tiap 3 dtk (sudah 10 dtk +
  // tunggu reset_at) dan data ditahan selama order live (util/jalurLive.ts) → kembali 0,35
  // (user: jangan perlambat penemuan/penilaian token).
  // 4 Sep 2026 17:15: akun dagang user naik ke paket PLUS (bobot 20/detik) dan kunci data bot
  // dialihkan ke kunci itu → 2 permintaan/detik (bobot terburuk top_traders 5 → 10/detik, separuh
  // jatah; sisanya untuk order live). Sebelumnya 0,35/dtk di paket gratis (bobot 5/detik).
  "openapi.gmgn.ai": { capacity: 3, refillPerSec: 2 },
  // Sumber China (10 Sep 2026): situs perorangan di balik Cloudflare/Caddy, tanpa rate limit tertulis —
  // kolektor pasif hanya 2–3 GET per 10 menit; batas ketat supaya tidak pernah membebani.
  "985monitor.xyz": { capacity: 1, refillPerSec: 0.1 },
  "rhtrenches.com": { capacity: 1, refillPerSec: 0.1 },
  // Tape publik degentape.com (23 Sep 2026): polling tiap config.degentape.pollDetik (default 20 dtk) — ±1
  // permintaan tiap 20 dtk normal, backfill (src2/alat/degentape-susul.ts) menahan jarak ≥2 dtk sendiri.
  "degentape.com": { capacity: 2, refillPerSec: 0.3 },
  default: { capacity: 2, refillPerSec: 0.5 },
};

function bucketFor(host: string): Bucket {
  let b = buckets.get(host);
  if (!b) {
    const lim = HOST_LIMITS[host] ?? HOST_LIMITS["default"]!;
    b = { capacity: lim.capacity, tokens: lim.capacity, refillPerSec: lim.refillPerSec, last: Date.now() };
    buckets.set(host, b);
  }
  return b;
}

async function acquire(host: string): Promise<void> {
  const b = bucketFor(host);
  for (;;) {
    const now = Date.now();
    b.tokens = Math.min(b.capacity, b.tokens + ((now - b.last) / 1000) * b.refillPerSec);
    b.last = now;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return;
    }
    const waitMs = Math.ceil(((1 - b.tokens) / b.refillPerSec) * 1000);
    await new Promise((r) => setTimeout(r, Math.min(waitMs, 5000)));
  }
}

type CacheEntry = { at: number; ttlMs: number; data: unknown };
const cache = new Map<string, CacheEntry>();

// Pemutus arus: kalau sebuah host mem-BAN kita (429 dengan reset_at), semua
// panggilan ke host itu langsung gagal-cepat sampai waktu reset — jangan menambah
// pelanggaran yang memperpanjang ban.
const hostBanUntil = new Map<string, number>();

export function isHostBanned(host: string): boolean {
  return (hostBanUntil.get(host) ?? 0) > Date.now();
}

export interface FetchOpts {
  cacheTtlMs?: number;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  /** Kunci cache eksplisit (dipakai bila URL selalu unik, mis. buildUrl GMGN menambah timestamp/client_id —
   *  tanpa ini cache TIDAK PERNAH kena, tiap panggilan dianggap URL baru). Default: url itu sendiri. */
  cacheKey?: string;
}

export async function getJson<T = unknown>(url: string, opts: FetchOpts = {}): Promise<T> {
  const { cacheTtlMs = 0, headers = {}, timeoutMs = 15000, retries = 2, cacheKey = url } = opts;

  if (cacheTtlMs > 0) {
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < hit.ttlMs) return hit.data as T;
  }

  const host = new URL(url).host;
  if (isHostBanned(host)) {
    throw new Error(`${host} sedang di-ban sementara (rate limit) — dilewati`);
  }
  // Order LIVE sedang berjalan → data GMGN mengalah (jatah per IP dibagi dengan kunci dagang)
  if (host === "openapi.gmgn.ai" && dataGmgnDitahan()) {
    throw new Error("openapi.gmgn.ai ditahan: order live sedang berjalan — dilewati");
  }
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await acquire(host);
    // Cek ban SETELAH mengantre di bucket: selama menunggu, panggilan lain bisa
    // saja sudah kena ban. Tanpa ini tiap percobaan menabrak ban yang sama dan
    // GMGN memperpanjangnya 25 detik lagi — ban bergulir tanpa akhir (terlihat di
    // log: RATE_LIMIT_BANNED tiap 3 detik, token_info null untuk semua token).
    if (isHostBanned(host)) throw new Error(`${host} sedang di-ban sementara (rate limit) — dilewati`);
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "MemeCoinHunter/0.1 (personal research bot)", ...headers },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.status === 429) {
        lastErr = new Error(`HTTP 429 (rate limit) untuk ${host}`);
        // Cek apakah ini BAN dengan waktu reset — kalau iya, putus arus ke host ini
        try {
          const body = (await res.json()) as { error?: string; reset_at?: number };
          if (body.reset_at) {
            const sampai = body.reset_at * 1000 + 5000;
            const sudahBan = isHostBanned(host);
            hostBanUntil.set(host, Math.max(hostBanUntil.get(host) ?? 0, sampai));
            if (!sudahBan) {
              logger.warn({ host }, `${body.error ?? "429"} — host diputus sampai ${new Date(sampai).toLocaleTimeString("id-ID")}`);
              catatKejadianGmgn({ pada: Date.now(), jenis: "ban", host, jalur: new URL(url).pathname, sampai });
            }
            // BAN = berhenti total. JANGAN coba lagi: percobaan ulang menabrak ban
            // dan memperpanjangnya. Ditandai supaya loop di bawah langsung keluar.
            const banErr = new Error(`${host} di-ban sampai ${new Date(sampai).toISOString()}`) as Error & { banned?: boolean };
            banErr.banned = true;
            throw banErr;
          }
        } catch (e) {
          if ((e as { banned?: boolean }).banned) throw e;
        }
        const wait = 2000 * (attempt + 1) + Math.random() * 1000;
        logger.warn({ host }, `rate-limited (429), tunggu ${Math.round(wait)}ms`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if (res.status === 401 || res.status === 403) catatKejadianGmgn({ pada: Date.now(), jenis: res.status === 401 ? "401" : "403", host, jalur: new URL(url).pathname, sampai: null });
      if (!res.ok) throw new Error(`HTTP ${res.status} untuk ${url}`);
      const data = (await res.json()) as T;
      if (cacheTtlMs > 0) cache.set(cacheKey, { at: Date.now(), ttlMs: cacheTtlMs, data });
      return data;
    } catch (err) {
      lastErr = err;
      if ((err as { banned?: boolean }).banned) throw err; // ban: keluar sekarang, jangan coba lagi
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

// 3 Okt 2026 (belajar/nilaiDompetChain.ts): pemanggil yang memakai fetch SENDIRI (mis. permintaan bertanda tangan GMGN
// dagang/gmgnTrade.permintaanTandaTangan) tetap harus ikut pembatas & pemutus ban yang sama dengan getJson, supaya 429
// RATE_LIMIT_BANNED dari satu modul membuat SELURUH bot mundur. Tambahan murni: perilaku getJson tidak berubah.

/** Antre di token bucket host yang sama dengan getJson (untuk pemanggil ber-fetch sendiri). */
export async function antreHost(host: string): Promise<void> {
  await acquire(host);
}

/** Batas atas ban dari luar getJson: reset_at rusak (mis. milidetik dikira detik) tidak boleh mem-ban seluruh bot sampai restart. */
export const BAN_HOST_MAKS_MS = 60 * 60_000;

/** Daftarkan ban host dari luar getJson (badan 429 ber-reset_at). `sampaiMs` = epoch ms; hanya memperpanjang, tak pernah memendekkan.
 *  Dijepit ke ≤ sekarang + BAN_HOST_MAKS_MS; waktu yang sudah lewat/tidak sah diabaikan (tidak ada ban). Kembalikan waktu ban terpakai (0 = diabaikan). */
export function daftarBanHost(host: string, sampaiMsMentah: number, jalur: string | null = null, sebab = "429"): number {
  const kini = Date.now();
  if (!Number.isFinite(sampaiMsMentah) || sampaiMsMentah <= kini) return 0;
  const sampaiMs = Math.min(sampaiMsMentah, kini + BAN_HOST_MAKS_MS);
  const sudahBan = isHostBanned(host);
  hostBanUntil.set(host, Math.max(hostBanUntil.get(host) ?? 0, sampaiMs));
  if (!sudahBan) {
    logger.warn({ host, jalur }, `${sebab} — host diputus sampai ${new Date(sampaiMs).toLocaleTimeString("id-ID")}`);
    catatKejadianGmgn({ pada: Date.now(), jenis: "ban", host, jalur, sampai: sampaiMs });
  }
  return sampaiMs;
}

/** Waktu akhir ban host yang sedang berlaku (epoch ms; 0 = tidak di-ban). */
export function banHostSampai(host: string): number {
  const s = hostBanUntil.get(host) ?? 0;
  return s > Date.now() ? s : 0;
}

/** UJI SAJA: lepaskan ban host. */
export function _lepasBanHostUntukUji(host: string): void {
  hostBanUntil.delete(host);
}

export async function getText(url: string, opts: FetchOpts = {}): Promise<string> {
  const { timeoutMs = 15000, headers = {}, cacheTtlMs = 0 } = opts;
  if (cacheTtlMs > 0) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < hit.ttlMs) return hit.data as string;
  }
  const host = new URL(url).host;
  await acquire(host);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "MemeCoinHunter/0.1 (personal research bot)", ...headers },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} untuk ${url}`);
    const text = await res.text();
    if (cacheTtlMs > 0) cache.set(url, { at: Date.now(), ttlMs: cacheTtlMs, data: text });
    return text;
  } finally {
    clearTimeout(timer);
  }
}

// Bersihkan cache lama tiap 10 menit agar memori tidak bengkak.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cache) {
    if (now - v.at > v.ttlMs) cache.delete(k);
  }
}, 600_000).unref();
