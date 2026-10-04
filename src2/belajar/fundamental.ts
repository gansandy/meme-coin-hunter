// AGEN FUNDAMENTAL (4 Okt 2026, boss: "Bagaimana aku bisa mendapatkan analisa seperti ini? Untuk token2 bagus yang di call").
// Satu token → data NYATA dari sumber publik/gratis → ringkasan AI (NVIDIA NIM, gratis) → kartu Indonesia:
//   1. pasar      DexScreener tokens/v1 (MC, liq, volume, tx) + GeckoTerminal OHLCV harian (puncak, turun dari puncak, tren volume)
//   2. X          fxtwitter: profil + ±20 tweet terakhir akun proyek, dan profil dev yang disebut di bio ("made by @x")
//   3. situs      HTML + bundle JS satu origin → potongan teks di sekitar kata kunci (tokenomics/roadmap/burn/event/…)
//   4. on-chain   Solana: suplai (terbakar vs 1 M pump.fun) + 20 holder terbesar (pemilik akun; pool dipisah) lewat rpcSolana
//   5. AI         panggilNim → JSON (produk, utilitas jalan/rencana, event + tanggal berakhir + teks asli, katalis, risiko,
//                 pertanyaan dev EN). AI HANYA meringkas bahan; angka pasar & holder ditulis kode, bukan AI.
// Pemicu: /fundamental <CA> [chain] (Telegram) dan antrean otomatis dari kartu 🏆 TOP TIER (job `fundamental`, ≤ maksPerJam).
// Hasil disimpan kv `fundamental_<chain>_<ca>` (cache cacheJam) supaya CA yang sama tidak dianalisis ulang.
import { getConfig } from "../config.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";
import { panggilNim } from "./pembacaAlphaInti.js";

const UA = "Mozilla/5.0 (MemeCoinHunter fundamental)";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const JAM = 3_600_000;

export interface DataPasar {
  chain: string; ca: string; sym: string; nama: string; pair: string; dex: string; harga: number | null; mc: number | null; liq: number | null;
  vol24: number | null; beli24: number | null; jual24: number | null; ch24: number | null; lahir: number | null;
  website: string | null; xUser: string | null; telegram: string | null;
  /** dari OHLCV harian (null = tidak tersedia) */
  puncakMc: number | null; turunDariPuncakPct: number | null; vol7Awal: number | null; vol7Akhir: number | null; nHari: number;
}
export interface Tweet { pada: number; teks: string; suka: number | null; lihat: number | null }
export interface DataX { user: string; nama: string; pengikut: number | null; bio: string; tweet: Tweet[]; dev: Array<{ user: string; pengikut: number | null; bio: string }> }
export interface DataHolder { terbakarPct: number | null; poolPct: number | null; top10Pct: number | null; terbesarPct: number | null; nSampel: number }
export interface HasilAi {
  ringkas: string; produk: string; utilitasJalan: string[]; utilitasRencana: string[];
  event: Array<{ nama: string; berakhirUtc: string | null; teksAsli: string | null; hadiah: string | null; untukSiapa: string | null; dorongBeliToken: boolean | null }>;
  katalis: string[]; risiko: string[]; pertanyaanDev: string;
}
export interface HasilFundamental {
  pada: number; chain: string; ca: string; pasar: DataPasar | null; x: DataX | null; situs: { url: string; potongan: string } | null;
  holder: DataHolder | null; ai: HasilAi | null; galat: string[];
}

// ------------------------------------------------------------------------------------------------------------------------------
// Ambil data
// ------------------------------------------------------------------------------------------------------------------------------
async function ambilJson<T>(url: string, ms = 15_000): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
async function ambilTeks(url: string, maksByte: number, ms = 15_000): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return (await r.text()).slice(0, maksByte);
  } catch { return null; }
}

/** Tebak chain dari bentuk alamat: base58 → solana; 0x → coba bsc, robinhood, base, ethereum (DexScreener yang punya pair). */
export function tebakChain(ca: string): string[] {
  return /^0x[0-9a-fA-F]{40}$/.test(ca) ? ["bsc", "robinhood", "base", "ethereum"] : ["solana"];
}

interface PairDs {
  chainId: string; dexId: string; pairAddress: string; priceUsd?: string; marketCap?: number; fdv?: number; liquidity?: { usd?: number };
  volume?: { h24?: number }; txns?: { h24?: { buys?: number; sells?: number } }; priceChange?: { h24?: number }; pairCreatedAt?: number;
  baseToken: { address: string; symbol: string; name: string };
  info?: { websites?: Array<{ url: string }>; socials?: Array<{ type: string; url: string }> };
}

/** FUNGSI MURNI: username X dari URL profil (bukan tautan komunitas/status/intent). */
export function userXDariUrl(url: string | null | undefined): string | null {
  const m = String(url ?? "").match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
  if (!m) return null;
  return ["i", "intent", "search", "home", "hashtag", "share"].includes(m[1]!.toLowerCase()) ? null : m[1]!;
}

/** FUNGSI MURNI: ringkasan OHLCV harian [ts, o, h, l, c, v] (urutan bebas) → puncak MC, turun dari puncak, volume 7 hari awal vs akhir.
 *  Puncak = PENUTUPAN harian tertinggi di hari bervolume ≥ $1.000 (4 Okt 2026: high candle pertama pool BSC CETS memberi MC triliunan). */
export function ringkasOhlcv(list: number[][], suplai: number | null, hargaKini: number | null):
  { puncakMc: number | null; turunDariPuncakPct: number | null; vol7Awal: number | null; vol7Akhir: number | null; nHari: number } {
  const L = [...list].filter((x) => x.length >= 6).sort((a, b) => a[0]! - b[0]!);
  if (!L.length) return { puncakMc: null, turunDariPuncakPct: null, vol7Awal: null, vol7Akhir: null, nHari: 0 };
  const sah = L.filter((x) => (x[5] ?? 0) >= 1_000);
  const puncakHarga = sah.length ? Math.max(...sah.map((x) => x[4]!)) : 0;
  const jumlah = (xs: number[][]) => xs.reduce((a, x) => a + (x[5] ?? 0), 0);
  return {
    puncakMc: suplai && puncakHarga > 0 ? puncakHarga * suplai : null,
    turunDariPuncakPct: hargaKini && puncakHarga > 0 ? (hargaKini / puncakHarga - 1) * 100 : null,
    vol7Awal: L.length >= 7 ? jumlah(L.slice(0, 7)) / 7 : null,
    vol7Akhir: L.length >= 7 ? jumlah(L.slice(-7)) / 7 : null,
    nHari: L.length,
  };
}

async function ambilPasar(ca: string, chainDiminta: string | null): Promise<DataPasar | null> {
  for (const chain of chainDiminta ? [chainDiminta] : tebakChain(ca)) {
    const L = await ambilJson<PairDs[]>(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`);
    const p = (Array.isArray(L) ? L : []).filter((x) => x.baseToken?.address?.toLowerCase() === ca.toLowerCase())
      .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
    if (!p) continue;
    const harga = p.priceUsd ? Number(p.priceUsd) : null;
    const mc = p.marketCap ?? p.fdv ?? null;
    const suplai = harga && mc ? mc / harga : null;
    const netGecko = chain === "ethereum" ? "eth" : chain;
    const o = await ambilJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
      `https://api.geckoterminal.com/api/v2/networks/${netGecko}/pools/${p.pairAddress}/ohlcv/day?limit=90`);
    const r = ringkasOhlcv(o?.data?.attributes?.ohlcv_list ?? [], suplai, harga);
    const sos = p.info?.socials ?? [];
    return {
      chain, ca: p.baseToken.address, sym: p.baseToken.symbol, nama: p.baseToken.name, pair: p.pairAddress, dex: p.dexId, harga, mc,
      liq: p.liquidity?.usd ?? null, vol24: p.volume?.h24 ?? null, beli24: p.txns?.h24?.buys ?? null, jual24: p.txns?.h24?.sells ?? null,
      ch24: p.priceChange?.h24 ?? null, lahir: p.pairCreatedAt ?? null,
      website: p.info?.websites?.[0]?.url ?? null, xUser: userXDariUrl(sos.find((s) => s.type === "twitter")?.url),
      telegram: sos.find((s) => s.type === "telegram")?.url ?? null, ...r,
    };
  }
  return null;
}

interface FxUser { user?: { name?: string; followers?: number; description?: string } }
interface FxStatus { results?: Array<{ created_timestamp?: number; text?: string; likes?: number; views?: number }> }

/** FUNGSI MURNI: handle dev dari bio ("Made by @AzFlin", "founder @x", "dev: @y") — maks 2. */
export function devDariBio(bio: string, kecuali: string): string[] {
  const out: string[] = [];
  for (const m of bio.matchAll(/(?<!powered )\b(?:made by|built by|created by|developed by|dev(?:eloper)?|founder|co-?founder|creator|ceo)\s*:?\s*@([A-Za-z0-9_]{1,15})/gi)) {
    const u = m[1]!;
    if (u.toLowerCase() !== kecuali.toLowerCase() && !out.some((x) => x.toLowerCase() === u.toLowerCase())) out.push(u);
  }
  return out.slice(0, 2);
}

async function ambilX(user: string): Promise<DataX | null> {
  const prof = await ambilJson<FxUser>(`https://api.fxtwitter.com/${user}`);
  if (!prof?.user) return null;
  // 4 Okt 2026: dari server, /statuses tanpa query terus 404 (jawaban basi di cache fxtwitter) padahal dari laptop 200;
  // dengan ?count=20 → 200. Masih kosong → ulang sekali dengan penanda waktu.
  let st = await ambilJson<FxStatus>(`https://api.fxtwitter.com/2/profile/${user}/statuses?count=20`);
  if (!st?.results?.length) st = await ambilJson<FxStatus>(`https://api.fxtwitter.com/2/profile/${user}/statuses?count=20&t=${Date.now()}`);
  const bio = prof.user.description ?? "";
  const dev: DataX["dev"] = [];
  for (const d of devDariBio(bio, user)) {
    const p = await ambilJson<FxUser>(`https://api.fxtwitter.com/${d}`);
    if (p?.user) dev.push({ user: d, pengikut: p.user.followers ?? null, bio: (p.user.description ?? "").slice(0, 200) });
  }
  return {
    user, nama: prof.user.name ?? user, pengikut: prof.user.followers ?? null, bio,
    tweet: (st?.results ?? []).slice(0, 20).map((t) => ({ pada: (t.created_timestamp ?? 0) * 1000, teks: (t.text ?? "").slice(0, 1500), suka: t.likes ?? null, lihat: t.views ?? null })),
    dev,
  };
}

const KATA_KUNCI = /(tokenomics|roadmap|utility|burn|buyback|stak(?:e|ing)|airdrop|reward|treasury|supply|governance|season|competition|tournament|event|deadline|launch|mainnet|partnership|revenue|holder)/gi;

const KATA_UTAMA = /(tokenomics|roadmap|utility|token sinks?|use cases?)/gi;

/** FUNGSI MURNI: HTML/JS → teks polos; dulu bagian UTAMA (tokenomics/roadmap/utility, ±1.500 huruf), lalu potongan ±600 huruf di
 *  sekitar kata kunci lain (kalimat dokumen, bukan kode), tanpa dobel, total ≤ maks. */
export function potongKataKunci(teks: string, maks = 9000): string {
  const polos = teks.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ")
    .replace(/\\n/g, " ").replace(/\s+/g, " ");
  const out: string[] = [];
  let total = 0, batas = 0;
  const bukanKode = (x: string) => (x.match(/[{}();=]/g) ?? []).length / Math.max(1, x.length) < 0.03;
  for (const m of polos.matchAll(KATA_UTAMA)) {
    if (total >= maks * 0.6) break;
    const i = m.index ?? 0;
    if (i < batas) continue;
    const sp = polos.slice(i, Math.min(polos.length, i + 1500)).trim(); // mulai DI kata kunci: kode sebelumnya tidak ikut
    if (bukanKode(sp)) { out.push(sp); total += sp.length; batas = i + 1500; }
  }
  batas = 0;
  for (const m of polos.matchAll(KATA_KUNCI)) {
    if (total >= maks) break;
    const i = m.index ?? 0;
    if (i < batas) continue;
    const a = Math.max(0, i - 200), b = Math.min(polos.length, i + 400);
    const s = polos.slice(a, b).trim();
    // buang potongan kode (banyak simbol pemrograman) — yang dicari kalimat dokumen
    if (bukanKode(s) && !out.some((x) => x.includes(s.slice(50, 120)))) { out.push(s); total += s.length; }
    batas = b;
  }
  return out.join(" … ").slice(0, maks);
}

async function ambilSitus(url: string): Promise<{ url: string; potongan: string } | null> {
  const html = await ambilTeks(url, 600_000);
  if (!html) return null;
  let bahan = html;
  // bundle JS satu origin (SPA sering menaruh dokumen di sana) — maks 2 berkas, 2 MB
  let origin: string | null = null;
  try { origin = new URL(url).origin.replace("://www.", "://"); } catch { origin = null; }
  const src = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/gi)].map((m) => m[1]!).slice(0, 2);
  for (const s of src) {
    let abs: string | null = null;
    try { abs = new URL(s, url).href; } catch { abs = null; }
    if (!abs || (origin && !abs.replace("://www.", "://").startsWith(origin))) continue;
    const js = await ambilTeks(abs, 2_000_000, 20_000);
    if (js) bahan += " " + js.replace(/`/g, " ");
  }
  return { url, potongan: potongKataKunci(bahan) };
}

async function ambilHolderSolana(ca: string, pair: string | null): Promise<DataHolder | null> {
  try {
    const { rpcSolana } = await import("../dagang/solanaRpc.js");
    const sup = await rpcSolana<{ value: { uiAmount: number | null } }>("getTokenSupply", [ca]);
    const suplai = sup?.value?.uiAmount ?? null;
    const top = await rpcSolana<{ value: Array<{ address: string; uiAmount: number | null }> }>("getTokenLargestAccounts", [ca]);
    const akun = top?.value ?? [];
    const info = akun.length ? await rpcSolana<{ value: Array<{ data?: { parsed?: { info?: { owner?: string } } } } | null> }>(
      "getMultipleAccounts", [akun.map((a) => a.address), { encoding: "jsonParsed" }]) : null;
    const pemilik = akun.map((a, i) => ({ owner: info?.value?.[i]?.data?.parsed?.info?.owner ?? a.address, jml: a.uiAmount ?? 0 }));
    return hitungHolder(suplai, pemilik, pair, /pump$/.test(ca) ? 1e9 : null);
  } catch (err) {
    logger.debug({ err: String(err) }, "fundamental: holder solana gagal");
    return null;
  }
}

/** FUNGSI MURNI: persen holder dari suplai beredar; pool (pemilik = alamat pair) dipisah; terbakar vs suplai awal (pump.fun 1 M). */
export function hitungHolder(suplai: number | null, pemilik: Array<{ owner: string; jml: number }>, pair: string | null, suplaiAwal: number | null): DataHolder | null {
  if (!suplai || suplai <= 0) return null;
  const incin = /^1nc1nerator1/;
  const pool = pemilik.filter((p) => pair && p.owner === pair).reduce((a, p) => a + p.jml, 0);
  const lain = pemilik.filter((p) => !(pair && p.owner === pair) && !incin.test(p.owner)).sort((a, b) => b.jml - a.jml);
  const incinerator = pemilik.filter((p) => incin.test(p.owner)).reduce((a, p) => a + p.jml, 0);
  const terbakar = suplaiAwal && suplaiAwal >= suplai ? suplaiAwal - suplai + incinerator : incinerator > 0 ? incinerator : null;
  return {
    terbakarPct: terbakar !== null && suplaiAwal ? (terbakar / suplaiAwal) * 100 : null,
    poolPct: (pool / suplai) * 100,
    top10Pct: (lain.slice(0, 10).reduce((a, p) => a + p.jml, 0) / suplai) * 100,
    terbesarPct: lain[0] ? (lain[0].jml / suplai) * 100 : null,
    nSampel: pemilik.length,
  };
}

// ------------------------------------------------------------------------------------------------------------------------------
// AI
// ------------------------------------------------------------------------------------------------------------------------------
const SISTEM = "Kamu analis fundamental token kripto. Kamu HANYA boleh memakai BAHAN yang diberikan; jangan menebak, jangan memakai pengetahuan luar. Bila tidak ada di bahan, tulis null atau daftar kosong. Jawab hanya dengan satu objek JSON, tanpa markdown.";

export function buatPrompt(d: { pasar: DataPasar | null; x: DataX | null; situs: { url: string; potongan: string } | null }, nowMs: number): string {
  const tw = (d.x?.tweet ?? []).map((t) => `[${new Date(t.pada).toISOString().slice(0, 16)}Z] ${t.teks.replace(/\s+/g, " ")}`).join("\n");
  return [
    `Waktu sekarang: ${new Date(nowMs).toISOString()}`,
    `TOKEN: $${d.pasar?.sym ?? "?"} (selanjutnya disebut $SYM) (${d.pasar?.nama ?? "?"}) chain ${d.pasar?.chain ?? "?"}`,
    `PROFIL X @${d.x?.user ?? "-"}: ${d.x?.bio ?? "-"}`,
    d.x?.dev.length ? `DEV: ${d.x.dev.map((v) => `@${v.user} (${v.pengikut ?? "?"} pengikut): ${v.bio}`).join(" | ")}` : "DEV: tidak diketahui",
    `TWEET TERBARU AKUN PROYEK:\n${tw || "(tidak ada)"}`,
    `POTONGAN SITUS ${d.situs?.url ?? "-"}:\n${d.situs?.potongan || "(tidak terbaca)"}`,
    "",
    "Tugas: susun JSON berbahasa Indonesia dengan kunci persis:",
    `{"ringkas": "2 kalimat: apa proyek ini & kondisi nyatanya",`,
    ` "produk": "apa yang SUDAH berjalan (produk/game/app) beserta bukti angka dari bahan, atau 'tidak ditemukan'",`,
    ` "utilitasJalan": ["guna token $SYM yang SUDAH aktif: apa yang membuat orang perlu memegang/membeli/membakar $SYM"], "utilitasRencana": ["guna token $SYM yang masih rencana/planned/coming soon"],`,
    ` "event": [{"nama": "...", "berakhirUtc": "ISO 8601 UTC atau null", "teksAsli": "kutipan persis kalimat tanggal/waktu dari bahan atau null",`,
    `   "hadiah": "...", "untukSiapa": "siapa yang bisa ikut", "dorongBeliToken": true/false/null (apakah event ini mengharuskan membeli/memegang token INI)}],`,
    ` "katalis": ["hal ke depan yang bisa menggerakkan token, dari bahan"], "risiko": ["risiko dari bahan"],`,
    ` "pertanyaanDev": "satu tweet bahasa Inggris ≤ 270 karakter berisi 3–4 pertanyaan terpenting ke dev, mention @dev bila diketahui, bila tidak mention akun X proyek; jangan menulis '@dev'"}`,
    "ATURAN: (1) utilitas = guna token $SYM itu sendiri. Buyback & burn $SYM yang SUDAH berjalan = utilitasJalan. BUKAN utilitas: bagi hasil ke pemilik NFT/hero, hadiah dalam token lain, fitur produk yang tidak memakai $SYM.",
    "(2) dorongBeliToken = true HANYA bila peserta wajib membeli/memegang/memakai $SYM; bila syaratnya NFT atau hadiahnya token lain → false.",
    "(3) bila ada tweet koreksi (mis. 'correction'), pakai angka yang dikoreksi di SEMUA kunci (termasuk hadiah). (4) berakhirUtc diambil dari kalimat 'ends/until/deadline' bila ada (bukan mulai + durasi);",
    "konversi zona waktu dengan teliti: ET = UTC-4 (Mar–Nov), PT = UTC-7, CET = UTC+2 (musim panas). teksAsli = kalimat itu persis.",
    "(5) Event = kompetisi/airdrop/peluncuran/season yang masih berjalan atau akan datang; abaikan yang sudah selesai.",
  ].join("\n");
}

/** FUNGSI MURNI: baca jawaban AI (boleh dibungkus ```json); objek tak sahih → null. */
export function bacaAi(teks: string): HasilAi | null {
  const m = teks.replace(/```(?:json)?/gi, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x)).filter((x) => x.trim()) : []);
    const s = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "null" ? v.trim() : null);
    return {
      ringkas: s(j.ringkas) ?? "", produk: s(j.produk) ?? "tidak ditemukan", utilitasJalan: arr(j.utilitasJalan), utilitasRencana: arr(j.utilitasRencana),
      event: (Array.isArray(j.event) ? j.event : []).filter((e): e is Record<string, unknown> => !!e && typeof e === "object").map((e) => ({
        nama: s(e.nama) ?? "event", berakhirUtc: s(e.berakhirUtc), teksAsli: s(e.teksAsli), hadiah: s(e.hadiah), untukSiapa: s(e.untukSiapa),
        dorongBeliToken: typeof e.dorongBeliToken === "boolean" ? e.dorongBeliToken : null,
      })),
      katalis: arr(j.katalis), risiko: arr(j.risiko), pertanyaanDev: s(j.pertanyaanDev) ?? "",
    };
  } catch { return null; }
}

// ------------------------------------------------------------------------------------------------------------------------------
// Kartu
// ------------------------------------------------------------------------------------------------------------------------------
const BULAN = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const RE_WAKTU = new RegExp(String.raw`(?:\b(?:ends?|ending|until|deadline|closes?|live|starts?|launch(?:es|ing)?|snapshot|draw|claim)\b)[^.\n]{0,80}(?:\b${BULAN}\s*\d{1,2}\b|\b\d{1,2}\s*${BULAN}\b|\b\d{1,2}\s*(?:am|pm)\b|\butc\b|\b(?:et|pt|est|edt|pst)\b|\b\d+\s*(?:days?|hours?|hrs?)\b)[^.\n]{0,60}`, "i");

/** FUNGSI MURNI (pengaman tanpa AI): kalimat tanggal/batas waktu dari tweet ≤ 14 hari, persis seperti ditulis — maks 3, terbaru dulu. */
export function kalimatWaktu(tweet: Tweet[], nowMs: number): Array<{ pada: number; teks: string }> {
  const out: Array<{ pada: number; teks: string }> = [];
  for (const t of [...tweet].sort((a, b) => b.pada - a.pada)) {
    if (nowMs - t.pada > 14 * 24 * JAM) continue;
    for (const baris of t.teks.split(/\n+/)) {
      const m = baris.match(RE_WAKTU);
      if (m && !out.some((x) => x.teks === m[0].trim())) out.push({ pada: t.pada, teks: m[0].trim().slice(0, 140) });
      if (out.length >= 3) return out;
    }
  }
  return out;
}
// ------------------------------------------------------------------------------------------------------------------------------
const usd = (v: number | null | undefined) => v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2).replace(".", ",")} jt` : v >= 1e3 ? `$${(v / 1e3).toFixed(1).replace(".", ",")} rb` : `$${Math.round(v)}`;
const pct = (v: number | null | undefined) => v === null || v === undefined ? "?" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const pctPolos = (v: number | null | undefined, d = 1) => v === null || v === undefined ? "?" : `${v.toFixed(d).replace(".", ",")}%`;

/** FUNGSI MURNI: ISO UTC → "Rabu 8 Okt 09:00 WIB (sisa 3 hari 14 jam)"; tanggal tak sahih → null. */
export function waktuWib(iso: string | null, nowMs: number): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const w = new Date(t + 7 * JAM);
  const hari = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][w.getUTCDay()];
  const bln = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][w.getUTCMonth()];
  const sisa = t - nowMs;
  const s = sisa <= 0 ? "sudah lewat" : sisa < 48 * JAM ? `sisa ${Math.round(sisa / JAM)} jam` : `sisa ${Math.floor(sisa / (24 * JAM))} hari ${Math.round((sisa % (24 * JAM)) / JAM)} jam`;
  return `${hari} ${w.getUTCDate()} ${bln} ${String(w.getUTCHours()).padStart(2, "0")}:${String(w.getUTCMinutes()).padStart(2, "0")} WIB (${s})`;
}

export function susunKartuFundamental(h: HasilFundamental, nowMs: number): string {
  const p = h.pasar, a = h.ai;
  const b: string[] = [];
  b.push(`🧭 <b>FUNDAMENTAL $${esc(p?.sym ?? "?")}</b>${p ? ` · ${p.chain.toUpperCase()} · MC ${usd(p.mc)}` : ""}`);
  if (a?.ringkas) b.push(esc(a.ringkas));
  if (p) {
    const umur = p.lahir ? Math.round((nowMs - p.lahir) / (24 * JAM)) : null;
    b.push(`📊 <b>Pasar</b>: liq ${usd(p.liq)} · vol 24j ${usd(p.vol24)} (${p.beli24 ?? "?"} beli/${p.jual24 ?? "?"} jual) · 24j ${pct(p.ch24)}${umur !== null ? ` · umur ${umur} hari` : ""}`);
    if (p.puncakMc) b.push(`   puncak harian ±${usd(p.puncakMc)} → kini ${pct(p.turunDariPuncakPct)}${p.vol7Awal !== null ? ` · volume/hari 7 hari awal ${usd(p.vol7Awal)} → 7 hari akhir ${usd(p.vol7Akhir)}` : ""}`);
  }
  if (h.x) b.push(`𝕏 <b>@${esc(h.x.user)}</b> ${h.x.pengikut ?? "?"} pengikut · tweet terakhir ${h.x.tweet[0] ? `${Math.round((nowMs - h.x.tweet[0].pada) / JAM)} jam lalu` : "?"}${h.x.dev.length ? ` · dev ${h.x.dev.map((d) => `@${esc(d.user)} (${d.pengikut ?? "?"})`).join(", ")}` : ""}`);
  if (h.holder) b.push(`👥 <b>Holder</b>: pool ${pctPolos(h.holder.poolPct)} · 10 terbesar ${pctPolos(h.holder.top10Pct)} · terbesar ${pctPolos(h.holder.terbesarPct)}${h.holder.terbakarPct !== null ? ` · terbakar ${pctPolos(h.holder.terbakarPct, 2)}` : ""}`);
  if (a) {
    b.push(`🛠 <b>Produk</b>: ${esc(a.produk)}`);
    b.push(`🪙 <b>Guna token</b> — jalan: ${a.utilitasJalan.length ? esc(a.utilitasJalan.join("; ")) : "tidak ditemukan"}`);
    if (a.utilitasRencana.length) b.push(`   rencana: ${esc(a.utilitasRencana.join("; "))}`);
    for (const e of a.event.slice(0, 3)) {
      const w = waktuWib(e.berakhirUtc, nowMs);
      b.push(`🏁 <b>${esc(e.nama)}</b> — berakhir ${w ?? "tidak disebut"}${e.teksAsli ? ` · teks asli: "${esc(e.teksAsli.slice(0, 120))}"` : ""}`);
      const dorong = e.dorongBeliToken === true ? "✅ ya" : e.dorongBeliToken === false ? "❌ tidak" : "❔";
      b.push(`   hadiah ${esc(e.hadiah ?? "?")} · untuk ${esc(e.untukSiapa ?? "?")} · mendorong beli token ini: ${dorong}`);
    }
    if (a.katalis.length) b.push(`🚀 <b>Pemicu ke depan</b>: ${esc(a.katalis.slice(0, 4).join("; "))}`);
    if (a.risiko.length) b.push(`⚠️ <b>Risiko</b>: ${esc(a.risiko.slice(0, 4).join("; "))}`);
    if (a.pertanyaanDev) b.push(`❓ <b>Tanya dev</b>:\n<code>${esc(a.pertanyaanDev)}</code>`);
  } else {
    b.push("🤖 ringkasan AI tidak tersedia — hanya data di atas");
  }
  const kw = kalimatWaktu(h.x?.tweet ?? [], nowMs);
  if (kw.length) b.push(`🗓 <b>Kalimat waktu di tweet (asli)</b>:\n${kw.map((k) => `• [${new Date(k.pada + 7 * JAM).toISOString().slice(5, 16).replace("T", " ")} WIB] ${esc(k.teks)}`).join("\n")}`);
  if (h.galat.length) b.push(`<i>tidak terbaca: ${esc(h.galat.join(", "))}</i>`);
  b.push("<i>Analisis data, bukan saran beli.</i>");
  b.push(`<code>${esc(p?.ca ?? h.ca)}</code>`);
  return b.join("\n");
}

// ------------------------------------------------------------------------------------------------------------------------------
// Jalankan
// ------------------------------------------------------------------------------------------------------------------------------
const kunciCache = (chain: string, ca: string) => `fundamental_${chain}_${chain === "solana" ? ca : ca.toLowerCase()}`;

export async function analisaFundamental(ca: string, chain: string | null = null, opsi: { paksa?: boolean; nowMs?: number } = {}): Promise<HasilFundamental> {
  const cfg = getConfig().fundamental;
  const nowMs = opsi.nowMs ?? Date.now();
  if (!opsi.paksa) {
    for (const c of chain ? [chain] : tebakChain(ca)) {
      const lama = kvGetJson<HasilFundamental | null>(kunciCache(c, ca), null);
      if (lama && nowMs - lama.pada < cfg.cacheJam * JAM) return lama;
    }
  }
  const galat: string[] = [];
  const pasar = await ambilPasar(ca, chain);
  if (!pasar) galat.push("pasar (DexScreener)");
  const ch = pasar?.chain ?? chain ?? tebakChain(ca)[0]!;
  const [x, situs, holder] = await Promise.all([
    pasar?.xUser ? ambilX(pasar.xUser) : Promise.resolve(null),
    pasar?.website ? ambilSitus(pasar.website) : Promise.resolve(null),
    ch === "solana" ? ambilHolderSolana(pasar?.ca ?? ca, pasar?.pair ?? null) : Promise.resolve(null),
  ]);
  if (pasar?.xUser && !x) galat.push("X");
  if (pasar && !pasar.xUser) galat.push("akun X tidak dicantumkan");
  if (pasar && !pasar.website) galat.push("situs tidak dicantumkan");
  else if (pasar?.website && !situs?.potongan) galat.push("situs (kosong/terkunci)");
  if (ch === "solana" && !holder) galat.push("holder");
  if (ch !== "solana") galat.push(`holder ${ch} (belum didukung)`);
  let ai: HasilAi | null = null;
  const k = getConfig().dewanAi.nvidiaApiKey;
  if (k && (x || situs?.potongan)) {
    const model = cfg.model ?? getConfig().pembacaAlpha.model;
    const prompt = buatPrompt({ pasar, x, situs }, nowMs);
    let j = await panggilNim(k, model, prompt, { maxTokens: 1800, timeoutMs: cfg.timeoutDetik * 1000, sistem: SISTEM });
    ai = j.ok ? bacaAi(j.content) : null;
    if (!ai) {
      j = await panggilNim(k, model, prompt + "\nINGAT: hanya satu objek JSON sahih.", { maxTokens: 1800, timeoutMs: cfg.timeoutDetik * 1000, sistem: SISTEM });
      ai = j.ok ? bacaAi(j.content) : null;
    }
    if (!ai) galat.push(`AI (${j.galat ?? "jawaban bukan JSON"})`);
  } else if (!k) galat.push("AI (dewanAi.nvidiaApiKey kosong)");
  const h: HasilFundamental = { pada: nowMs, chain: ch, ca: pasar?.ca ?? ca, pasar, x, situs, holder, ai, galat };
  if (pasar) kvSetJson(kunciCache(ch, h.ca), h);
  return h;
}

// ------------------------------------------------------------------------------------------------------------------------------
// Antrean otomatis dari kartu 🏆 TOP TIER
// ------------------------------------------------------------------------------------------------------------------------------
interface ItemAntre { chain: string; ca: string; pada: number }

/** Dipanggil topTier sesudah kartu terkirim: masuk antrean bila otomatis aktif & belum pernah dianalisis/diantre. */
export function antreFundamental(chain: string, ca: string, nowMs = Date.now()): void {
  const cfg = getConfig().fundamental;
  if (!cfg.aktif || !cfg.otomatisTopTier || !cfg.chains.includes(chain)) return;
  const antre = kvGetJson<ItemAntre[]>("fundamental_antre", []);
  const kunci = kunciCache(chain, ca);
  if (antre.some((x) => kunciCache(x.chain, x.ca) === kunci) || kvGetJson<HasilFundamental | null>(kunci, null)) return;
  antre.push({ chain, ca, pada: nowMs });
  kvSetJson("fundamental_antre", antre.slice(-30));
}

/** Job `fundamental` (60 dtk): satu token per tick, ≤ maksPerJam kartu; item > 6 jam dibuang (sudah basi). */
export async function fundamentalTick(): Promise<void> {
  const cfg = getConfig().fundamental;
  if (!cfg.aktif) return;
  const nowMs = Date.now();
  const antre = kvGetJson<ItemAntre[]>("fundamental_antre", []).filter((x) => nowMs - x.pada < 6 * JAM);
  const log = kvGetJson<number[]>("fundamental_log", []).filter((t) => nowMs - t < JAM);
  if (!antre.length || log.length >= cfg.maksPerJam) { kvSetJson("fundamental_antre", antre); return; }
  const it = antre.shift()!;
  kvSetJson("fundamental_antre", antre);
  try {
    const h = await analisaFundamental(it.ca, it.chain, { nowMs });
    notifyPipa("topTier", susunKartuFundamental(h, nowMs));
    log.push(nowMs);
    kvSetJson("fundamental_log", log);
    logger.info({ chain: it.chain, ca: it.ca, galat: h.galat }, "fundamental: kartu terkirim");
  } catch (err) {
    logger.warn({ err: String(err), ca: it.ca }, "fundamental: gagal");
  }
}
