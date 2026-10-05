// API LUAR v1 (5 Okt 2026, boss: "aku butuh api untuk appsku yang lain. butuh api untuk sinyal, beli wallet bagus, alert kol, thesis kol
// dan konfluensi, cek ca"). HANYA BACA, di bawah /api/luar/v1/*. Terpisah dari /api/v2 (milik dashboard, bentuknya boleh berubah):
// bentuk jawaban di sini STABIL & terdokumentasi (docs/API-LUAR.md) — field baru boleh ditambah, field lama tidak diganti/dihapus.
//
// Keamanan: kunci API per aplikasi (header X-API-Key / Authorization: Bearer / ?key= untuk EventSource). Yang disimpan di config
// hanya sha256-nya (config.apiLuar.kunci); kunci dibuat & dicabut pemilik lewat Telegram /apikey. Login Basic dashboard TIDAK
// berlaku di jalur ini (server.ts melewatinya) — kunci API-lah gerbangnya. Batas per kunci: batasPerMenit permintaan, Cek CA baru
// (memanggil sumber luar) batasCekBaruPerJam. CORS terbuka (*) — tanpa cookie, kunci di header.
// Beban server 1 core: tiap jawaban daftar di-cache 5 dtk per URL; semua kueri memakai indeks (pada / ca / handle).
import crypto from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ServerResponse } from "node:http";
import { getConfig, saveConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { chainSah, kumpulkanCekTokenRinci, type ObjekCek } from "../belajar/cekToken.js";
import { SARING_KARTU, daftarKartu, type SaringKartu } from "../belajar/kartuLog.js";
import { statusPembeliCa, type StatusPembeli } from "../belajar/statusPembeli.js";
import { kumpulkanWalletGabungAsync } from "../belajar/walletBagus.js";
import { hitungKonfluensiTop, type KonfluensiTop } from "../belajar/konfluensiTop.js";
import { thesisToken } from "../belajar/thesisKol.js";
import { chainDariTeksAlert } from "../belajar/chainLain.js";
import { tautanGmgnToken } from "../util/gmgnTautan.js";
import { dengarSiaran } from "../util/siaran.js";
import { bacaPerforma, bacaTonggak, type PeriodePerforma } from "../belajar/performaSinyal.js";
import { pencariLogo } from "../belajar/logoToken.js";
import { logger } from "../util/logger.js";

export const AWALAN_LUAR = "/api/luar/v1";
const JAM = 3_600_000;

// ───────────────────────────── kunci ─────────────────────────────
export const hashKunci = (k: string): string => crypto.createHash("sha256").update(k.trim()).digest("hex");
/** Kunci baru (ditampilkan SEKALI ke pemilik) + baris config yang menyimpan hash-nya. */
export function buatKunciApi(nama: string, now = Date.now()): { kunci: string; baris: { nama: string; hash: string; dibuat: number } } {
  const kunci = "oxa_" + crypto.randomBytes(24).toString("base64url");
  return { kunci, baris: { nama, hash: hashKunci(kunci), dibuat: now } };
}
/** Nama pemilik kunci, atau null. Pembanding waktu-tetap pada hash. */
export function cocokKunci(kunci: string | null | undefined, daftar: Array<{ nama: string; hash: string }>): string | null {
  if (!kunci) return null;
  const h = Buffer.from(hashKunci(kunci), "hex");
  for (const d of daftar) {
    const b = Buffer.from(d.hash, "hex");
    if (b.length === h.length && crypto.timingSafeEqual(b, h)) return d.nama;
  }
  return null;
}
function kunciDariPermintaan(req: FastifyRequest): string | null {
  const h = req.headers;
  const x = h["x-api-key"];
  if (typeof x === "string" && x.trim()) return x.trim();
  const a = h.authorization;
  if (typeof a === "string" && /^Bearer\s+/i.test(a)) return a.replace(/^Bearer\s+/i, "").trim();
  const q = (req.query as { key?: string } | undefined)?.key;
  return typeof q === "string" && q.trim() ? q.trim() : null;
}
/** Telegram /apikey: daftar (tanpa kunci) / baru <nama> / hapus <nama>. Kunci asli hanya ada di jawaban "baru". */
export function kelolaKunciApi(arg: string[], now = Date.now()): string {
  const c = getConfig();
  const sub = (arg[0] ?? "").toLowerCase(), nama = (arg[1] ?? "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40);
  if (sub === "baru") {
    if (!nama) return "Pakai: /apikey baru &lt;nama-app&gt; (huruf/angka/_ . -)";
    if (c.apiLuar.kunci.some((k) => k.nama === nama)) return `Nama "${nama}" sudah dipakai. /apikey hapus ${nama} dulu atau pilih nama lain.`;
    const { kunci, baris } = buatKunciApi(nama, now);
    c.apiLuar.kunci.push(baris);
    saveConfig(c);
    return [`🔑 Kunci API "${nama}" dibuat. SIMPAN SEKARANG — bot hanya menyimpan sidiknya, kunci ini tidak bisa ditampilkan lagi.`, "", `<code>${kunci}</code>`, "",
      `Pakai di header: X-API-Key: &lt;kunci&gt;`, `Alamat: ${c.dashboard.urlPublik.replace(/\/$/, "")}${AWALAN_LUAR}/`, "Hapus kapan saja: /apikey hapus " + nama].join("\n");
  }
  if (sub === "hapus") {
    const sebelum = c.apiLuar.kunci.length;
    c.apiLuar.kunci = c.apiLuar.kunci.filter((k) => k.nama !== nama);
    if (c.apiLuar.kunci.length === sebelum) return `Tidak ada kunci bernama "${nama}".`;
    saveConfig(c);
    return `🗑 Kunci "${nama}" dicabut — app yang memakainya langsung ditolak (401).`;
  }
  const d = c.apiLuar.kunci;
  return [`🔑 API luar ${c.apiLuar.aktif ? "AKTIF" : "MATI"} · ${d.length} kunci`, ...d.map((k) => `• ${k.nama} — dibuat ${new Date(k.dibuat + 7 * JAM).toISOString().slice(0, 16).replace("T", " ")} WIB`),
    "", "/apikey baru &lt;nama&gt; · /apikey hapus &lt;nama&gt;", `Docs: ${c.dashboard.urlPublik.replace(/\/$/, "")}${AWALAN_LUAR}/`].join("\n");
}

// ───────────────────────────── batas & cache ─────────────────────────────
const jendela = new Map<string, number[]>(); // nama kunci → stempel permintaan 60 dtk terakhir
const cekBaru = new Map<string, number[]>(); // nama kunci → stempel Cek CA baru 1 jam terakhir
function lolosBatas(peta: Map<string, number[]>, nama: string, batas: number, lebarMs: number, now: number): { ok: boolean; tungguDetik: number } {
  const t = (peta.get(nama) ?? []).filter((x) => now - x < lebarMs);
  if (t.length >= batas) { peta.set(nama, t); return { ok: false, tungguDetik: Math.max(1, Math.ceil((t[0]! + lebarMs - now) / 1000)) }; }
  t.push(now); peta.set(nama, t);
  return { ok: true, tungguDetik: 0 };
}
const cache = new Map<string, { pada: number; isi: unknown }>();
async function dariCache<T>(kunci: string, ms: number, buat: () => T | Promise<T>): Promise<T> {
  const now = Date.now(), x = cache.get(kunci);
  if (x && now - x.pada < ms) return x.isi as T;
  const isi = await buat();
  cache.set(kunci, { pada: now, isi });
  if (cache.size > 300) for (const [k, v] of cache) { if (now - v.pada > ms) cache.delete(k); if (cache.size <= 200) break; }
  return isi;
}
/** UJI: kosongkan batas & cache. */
export function _resetApiLuarUntukUji(): void { jendela.clear(); cekBaru.clear(); cache.clear(); }

// ───────────────────────────── bentuk jawaban (stabil) ─────────────────────────────
const angka = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const iso = (ms: number | null | undefined): string | null => (ms ? new Date(ms).toISOString() : null);
const dexUrl = (chain: string, ca: string): string => `https://dexscreener.com/${chain === "bsc" ? "bsc" : chain}/${ca}`;
const tautan = (chain: string | null, ca: string | null) => (chain && ca && chainSah(chain) ? { gmgn: tautanGmgnToken(chain, ca), dexscreener: dexUrl(chain, ca) } : null);
const bilBulat = (s: string | undefined, bawaan: number, min: number, maks: number): number => { const x = Number(s); return Number.isFinite(x) ? Math.min(maks, Math.max(min, Math.floor(x))) : bawaan; };
const adaTabel = (nama: string): boolean => !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);

interface BarisKartuDb { id: number; pada: number; jenis: string; topik: string | null; chain: string | null; ca: string | null; simbol: string | null; judul: string | null; ringkas: string | null; aksi: string; pemicu: string | null; mc: number | null; sumber_url: string | null; teks: string | null }
export function bentukSinyal(k: BarisKartuDb, p: StatusPembeli | null, logo: string | null = null) {
  return {
    id: k.id, waktu: k.pada, waktuIso: iso(k.pada), jenis: k.jenis, topik: k.topik, aksi: k.aksi, chain: k.chain, ca: k.ca, simbol: k.simbol, logo,
    judul: k.judul, ringkas: k.ringkas, mc: angka(k.mc), teks: k.teks, sumberUrl: k.sumber_url, pemicu: k.pemicu,
    pembeli: p ? { n: p.n, keluar: p.habis, jualSebagian: p.sebagian, pegang: p.pegang, terakhirJual: p.terakhirJualPada } : null,
    tautan: tautan(k.chain, k.ca),
  };
}
interface BarisAlertDb { id: number; pada: number; handle: string; arah: string; symbol: string | null; nama: string | null; chain: string | null; ca: string | null; size_usd: number | null; harga: number | null; mcap_usd: number | null; umur_menit: number | null; kelipatan: number | null; teks: string | null }
export function bentukAlert(a: BarisAlertDb, inti: Set<string>, mcKini: number | null, nKol2j: number | null, logo: string | null = null) {
  return {
    id: a.id, waktu: a.pada, waktuIso: iso(a.pada), handle: a.handle, traderInti: inti.has(a.handle.toLowerCase()), arah: a.arah === "buy" ? "beli" : a.arah === "sell" ? "jual" : a.arah,
    simbol: a.symbol, nama: a.nama, logo, chain: a.chain, chainTeks: a.chain ?? chainDariTeksAlert(a.teks ?? ""), ca: a.ca, usd: angka(a.size_usd), harga: angka(a.harga),
    mcSaatAlert: angka(a.mcap_usd), mcKini, umurTokenMenit: angka(a.umur_menit), kelipatan: angka(a.kelipatan), nKolBeli2Jam: nKol2j, tautan: tautan(a.chain, a.ca),
  };
}
export function bentukKonfluensi(k: KonfluensiTop, logo: string | null = null) {
  return {
    ca: k.ca, chain: k.chain, chainTeks: k.chainTeks, simbol: k.sym, logo, nTrader: k.pembeli.length, waktuPertama: k.pertama, waktuTerakhir: k.terakhir,
    mcAwal: k.mcAwal, mcKini: k.mcKini, ubahPct: k.ubahPct,
    pembeli: k.pembeli.map((p) => ({ handle: p.handle, traderInti: p.inti, waktu: p.pertama, usd: p.usd, mcSaatBeli: p.mc,
      status: !p.jual ? "pegang" : p.sisa !== null && p.sisa <= 0.02 ? "keluar" : "jual_sebagian", sisaBag: p.jual ? p.sisa : 1 })),
    tautan: tautan(k.chain, k.ca),
  };
}
/** Ringkasan Cek CA (field utama); `rinci=1` mengembalikan objek lengkap di `rinci`. */
export function bentukCek(c: ObjekCek) {
  return {
    ca: c.ca, chain: c.chain, simbol: c.simbol, nama: c.nama, waktu: c.pada, waktuIso: iso(c.pada),
    pasar: { harga: c.pasar.harga, mc: c.pasar.mc, likuiditas: c.pasar.liq, umurPairMenit: c.pasar.umurMenit, umurTokenMenit: c.pasar.umurTokenMenit ?? null, vol1Jam: c.pasar.vol1, vol24Jam: c.pasar.vol24, hargaH1Pct: c.pasar.hargaH1Pct, hargaH24Pct: c.pasar.hargaH24Pct },
    keamanan: { honeypot: c.keamanan.honeypot, pajakBeliPct: c.keamanan.pajakBeliPct, pajakJualPct: c.keamanan.pajakJualPct, mintable: c.keamanan.mintable, mintAuthority: c.keamanan.mintAuthority, freezeAuthority: c.keamanan.freezeAuthority, lpLockedPct: c.keamanan.lpLockedPct },
    distribusi: { holder: c.distribusi.holderCount, top10Pct: c.distribusi.top10Pct, bundlePct: c.distribusi.bundlePct, sniperPct: c.distribusi.sniperPct, devPct: c.distribusi.devPct, freshPct: c.distribusi.freshPct, smartMoney: c.distribusi.smartMoney, kol: c.distribusi.kol, scamTransferIn: c.distribusi.txIn?.scam ?? null },
    filter: { lolos: c.filter?.lolos ?? null, nGagal: c.filter?.nGagal ?? null, nPeringatan: c.filter?.nPeringatan ?? null, item: (c.filter?.item ?? []).map((x) => ({ kunci: x.kunci, nama: x.nama, hasil: x.hasil, nilai: x.nilai, alasan: x.alasan })) },
    walletBagus: { n: c.walletBagus?.daftar?.length ?? 0, nPegang: c.walletBagus?.ringkas?.nPegang ?? null, nKeluar: c.walletBagus?.ringkas?.nKeluar ?? null, conviction: c.walletBagus?.ringkas?.conviction ?? null, daftar: (c.walletBagus?.daftar ?? []).slice(0, 20).map((w) => ({ wallet: w.wallet, nama: w.nama, kategori: w.kategori, kol: w.kol?.handle ?? null, mcMasuk: w.mcMasuk, modalUsd: w.modalUsd, untungPct: w.untungPct, status: w.status })) },
    alertKol: { n: c.alert.n, nBeliTraderInti: c.alert.nBeliInti, daftar: c.alert.daftar.slice(0, 20).map((a) => ({ waktu: a.pada, handle: a.handle, traderInti: a.inti, arah: a.arah, usd: a.sizeUsd, kiniPct: a.kiniPct })) },
    thesis: { nCaller: c.thesis.jumlahCaller, konfluensi: c.thesis.konfluensi.total, ringkasan: c.thesis.ringkasan },
    bahaya: c.bahaya?.teks ?? null,
    tautan: { gmgn: tautanGmgnToken(c.chain, c.ca), dexscreener: dexUrl(c.chain, c.ca) },
    catatan: "DATA, bukan saran beli",
  };
}

// ───────────────────────────── rute ─────────────────────────────
const DOK = {
  versi: "v1", catatan: "Hanya baca. DATA, bukan saran beli. Waktu = epoch milidetik (UTC) + waktuIso. Nilai tak diketahui = null (bukan 0). Item ber-CA membawa logo (URL gambar token, CDN DexScreener; null = belum ada).",
  auth: "Header X-API-Key: <kunci> (atau Authorization: Bearer <kunci>; ?key=<kunci> untuk EventSource). Kunci dari Telegram: /apikey baru <nama>.",
  endpoint: [
    { jalur: "GET /sinyal", param: "jenis=semua|early|top|conviction|konfluensi|toptrader|phoenix|keluar · chain · jam (1–336, 24) · limit (1–200, 50) · sejak (epoch ms, ambil yang lebih baru saja)", isi: "kartu sinyal Telegram + status pembeli KOL" },
    { jalur: "GET /beli-wallet", param: "chain · limit (1–300, 100)", isi: "beli wallet bagus 24 jam + profil wallet (kategori, vonis, PnL 30 hari)" },
    { jalur: "GET /alert-kol", param: "chain · arah=beli|jual · inti=1 · jam (1–24, 2) · limit (1–500, 100) · sejak", isi: "alert trader copyfomo (semua chain, chainTeks untuk chain yang belum didukung)" },
    { jalur: "GET /thesis-kol", param: "chain · jam (1–72, 6) · limit (1–200, 50)", isi: "thesis yang ditulis KOL" },
    { jalur: "GET /thesis-kol/:ca", param: "chain", isi: "ringkasan thesis/konfluensi satu token" },
    { jalur: "GET /konfluensi", param: "tingkat=top|semua (top) · chain · jam (1–72, 24) · min (2–10, 2)", isi: "≥ min trader membeli CA yang sama: siapa, kapan, ukuran, MC, status jual" },
    { jalur: "GET /cek/:chain/:ca", param: "chain = auto|solana|bsc|robinhood|base · segar=1 · rinci=1", isi: "Cek CA: pasar, keamanan, distribusi, filter, wallet bagus, alert, thesis" },
    { jalur: "GET /performa", param: "periode=24j|hari|7h (bawaan 24j; hari = sejak 00.00 WIB) · chain · jenis (jenis kartu) · limit (0–500, 0) = daftar semua sinyal", isi: "performa sinyal bot: ringkasan (n sinyal, ≥2×/5×/10×, masih di atas harga sinyal), TOP 10 kelipatan puncak, tonggak terbaru" },
    { jalur: "GET /performa/tonggak", param: "sejak (epoch ms) · limit (1–100, 30)", isi: "peristiwa tonggak 2×/3×/5×/10×… (Called / Peak / Now / Elapsed)" },
    { jalur: "GET /aliran", param: "?key= (EventSource)", isi: "SSE: event 'sinyal', 'alert', 'tonggak' berisi objek yang sama dengan /sinyal, /alert-kol, /performa/tonggak — seketika" },
  ],
};

export function pasangApiLuar(app: FastifyInstance): void {
  const kunciOk = (req: FastifyRequest, reply: FastifyReply): string | null => {
    const cfg = getConfig().apiLuar;
    if (!cfg.aktif) { reply.code(503).send({ ok: false, galat: "API luar dimatikan pemilik" }); return null; }
    const nama = cocokKunci(kunciDariPermintaan(req), cfg.kunci);
    if (!nama) { reply.code(401).send({ ok: false, galat: "kunci API tidak ada / salah (header X-API-Key)" }); return null; }
    const b = lolosBatas(jendela, nama, cfg.batasPerMenit, 60_000, Date.now());
    if (!b.ok) { reply.header("Retry-After", String(b.tungguDetik)).code(429).send({ ok: false, galat: `batas ${cfg.batasPerMenit} permintaan/menit`, tungguDetik: b.tungguDetik }); return null; }
    return nama;
  };
  app.addHook("onRequest", async (req, reply) => {
    if (!req.url.startsWith(AWALAN_LUAR)) return;
    reply.header("Access-Control-Allow-Origin", "*").header("Access-Control-Allow-Headers", "X-API-Key, Authorization, Content-Type").header("Access-Control-Allow-Methods", "GET, OPTIONS").header("Cache-Control", "no-store");
    if (req.method === "OPTIONS") { reply.code(204).send(); return reply; }
  });
  const pakai = (jalur: string, f: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    app.get(AWALAN_LUAR + jalur, async (req, reply) => { if (!kunciOk(req, reply)) return reply; return f(req, reply); });

  // indeks + dokumentasi singkat (tanpa kunci; tanpa data)
  app.get(AWALAN_LUAR, async () => ({ ok: true, ...DOK }));
  app.get(AWALAN_LUAR + "/", async () => ({ ok: true, ...DOK }));

  pakai("/sinyal", async (req, reply) => {
    const q = req.query as { jenis?: string; chain?: string; jam?: string; limit?: string; sejak?: string };
    const jenis = q.jenis && q.jenis !== "semua" ? q.jenis : undefined;
    if (jenis && !(SARING_KARTU as readonly string[]).includes(jenis)) { reply.code(400); return { ok: false, galat: `jenis tidak dikenal: ${jenis} (semua|${SARING_KARTU.join("|")})` }; }
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    if (!adaTabel("kartu_log")) return { ok: true, waktu: Date.now(), n: 0, data: [] };
    const jam = bilBulat(q.jam, 24, 1, 336), limit = bilBulat(q.limit, 50, 1, 200), sejak = angka(q.sejak);
    return dariCache("sinyal|" + req.url, 5000, () => {
      const h = daftarKartu({ saring: jenis as SaringKartu | undefined, chain: q.chain || undefined, jam, limit });
      const kartu = (sejak ? h.kartu.filter((k) => k.pada > sejak) : h.kartu) as unknown as BarisKartuDb[];
      let st = new Map<string, StatusPembeli>();
      try { st = statusPembeliCa(getDb(), kartu); } catch { /* kol_alert belum ada */ }
      const logo = pencariLogo();
      return { ok: true, waktu: Date.now(), jam, n: kartu.length, data: kartu.map((k) => bentukSinyal(k, k.chain && k.ca ? st.get(`${k.chain}|${k.ca}`) ?? null : null, logo(k.chain, k.ca))) };
    });
  });

  pakai("/beli-wallet", async (req, reply) => {
    const q = req.query as { chain?: string; limit?: string };
    if (q.chain && q.chain !== "semua" && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    const limit = bilBulat(q.limit, 100, 1, 300);
    const r = await kumpulkanWalletGabungAsync({ filter: "bagus", chain: q.chain && q.chain !== "semua" ? q.chain : "semua", bolehBasi: true });
    const peta = new Map(r.wallet.map((w) => [w.kunci, w]));
    const logo = pencariLogo();
    const data = r.beli24j.slice(0, limit).map((b) => {
      const w = peta.get(b.kunci);
      return {
        waktu: b.ts, waktuIso: iso(b.ts), chain: b.chain, ca: b.ca, simbol: b.simbol, logo: logo(b.chain, b.ca), usd: b.usd, mcMasuk: b.mcMasuk, mcKini: b.mcKini, untungPct: b.untungPct, sumber: b.sumber,
        wallet: w?.wallet ?? b.kunci.split("|")[1] ?? null, namaWallet: b.nama, kategori: b.kategori, kol: b.kolHandle, grupBoss: w?.grupBoss ?? null,
        vonis: w?.penilaian?.vonis ?? null, pnl30Usd: w?.pnl30?.usd ?? null, winrate30: w?.pnl30?.winrate ?? null,
        thesis: b.thesis ? { handle: b.thesis.handle, teks: b.thesis.teks, waktu: b.thesis.pada } : null, tautan: tautan(b.chain, b.ca),
      };
    });
    return { ok: true, waktu: r.pada, nWalletBagus: r.ringkas.bagus, n: data.length, data };
  });

  const qMcKini = () => getDb().prepare("SELECT mcap_usd FROM tokens WHERE chain = ? AND address = ?");
  const mcKiniDari = (st: ReturnType<typeof qMcKini>, memo: Map<string, number | null>, chain: string | null, ca: string | null): number | null => {
    if (!chain || !ca) return null;
    const k = chain + "|" + ca;
    if (!memo.has(k)) {
      let r: { mcap_usd: number | null } | undefined;
      for (const a of [...new Set([ca, ca.toLowerCase()])]) r ??= st.get(chain, a) as typeof r;
      memo.set(k, r?.mcap_usd && r.mcap_usd > 0 ? r.mcap_usd : null);
    }
    return memo.get(k)!;
  };
  const alertDenganKonteks = (rows: BarisAlertDb[], now: number) => {
    const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
    const st = qMcKini(), memo = new Map<string, number | null>();
    const qN = getDb().prepare("SELECT COUNT(DISTINCT lower(handle)) n FROM kol_alert WHERE ca = ? AND arah IN ('beli','buy') AND pada >= ?");
    const memoN = new Map<string, number>();
    const logo = pencariLogo();
    return rows.map((a) => {
      let n: number | null = null;
      if (a.ca) { if (!memoN.has(a.ca)) memoN.set(a.ca, (qN.get(a.ca, now - 2 * JAM) as { n: number }).n); n = memoN.get(a.ca)!; }
      return bentukAlert(a, inti, mcKiniDari(st, memo, a.chain, a.ca), n, logo(a.chain, a.ca));
    });
  };
  const KOLOM_ALERT = "id, pada, handle, arah, symbol, nama, chain, ca, size_usd, harga, mcap_usd, umur_menit, kelipatan, teks";
  pakai("/alert-kol", async (req, reply) => {
    const q = req.query as { chain?: string; arah?: string; inti?: string; jam?: string; limit?: string; sejak?: string };
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    if (q.arah && q.arah !== "beli" && q.arah !== "jual") { reply.code(400); return { ok: false, galat: "arah = beli|jual" }; }
    if (!adaTabel("kol_alert")) return { ok: true, waktu: Date.now(), n: 0, data: [] };
    const jam = bilBulat(q.jam, 2, 1, 24), limit = bilBulat(q.limit, 100, 1, 500), now = Date.now();
    const sejak = Math.max(now - jam * JAM, angka(q.sejak) ?? 0);
    return dariCache("alert|" + req.url, 5000, () => {
      const syarat = ["pada > ?", "ca IS NOT NULL"], nilai: unknown[] = [sejak];
      if (q.chain) { syarat.push("chain = ?"); nilai.push(q.chain); }
      if (q.arah) { syarat.push(q.arah === "beli" ? "arah IN ('beli','buy')" : "arah IN ('jual','sell')"); }
      let rows = getDb().prepare(`SELECT ${KOLOM_ALERT} FROM kol_alert WHERE ${syarat.join(" AND ")} ORDER BY pada DESC LIMIT ?`).all(...nilai, q.inti === "1" ? 2000 : limit) as BarisAlertDb[];
      if (q.inti === "1") { const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase())); rows = rows.filter((r) => inti.has(r.handle.toLowerCase())).slice(0, limit); }
      const data = alertDenganKonteks(rows, now);
      return { ok: true, waktu: now, jam, n: data.length, data };
    });
  });

  pakai("/thesis-kol", async (req, reply) => {
    const q = req.query as { chain?: string; jam?: string; limit?: string };
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    if (!adaTabel("thesis_kol")) return { ok: true, waktu: Date.now(), n: 0, data: [] };
    const jam = bilBulat(q.jam, 6, 1, 72), limit = bilBulat(q.limit, 50, 1, 200), now = Date.now();
    return dariCache("thesis|" + req.url, 5000, () => {
      const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
      const rows = getDb().prepare(`SELECT id, pada, handle, symbol, chain, ca, mcap_usd, bag_usd, jenis, ke_n, teks FROM thesis_kol WHERE pada >= ?${q.chain ? " AND chain = ?" : ""} ORDER BY pada DESC LIMIT ?`)
        .all(...(q.chain ? [now - jam * JAM, q.chain, limit] : [now - jam * JAM, limit])) as Array<{ id: number; pada: number; handle: string; symbol: string | null; chain: string | null; ca: string | null; mcap_usd: number | null; bag_usd: number | null; jenis: string; ke_n: number; teks: string | null }>;
      const st = qMcKini(), memo = new Map<string, number | null>(), logo = pencariLogo();
      const data = rows.map((t) => ({ id: t.id, waktu: t.pada, waktuIso: iso(t.pada), handle: t.handle, traderInti: inti.has(t.handle.toLowerCase()), jenis: t.jenis, thesisKe: t.ke_n,
        simbol: t.symbol, logo: logo(t.chain, t.ca), chain: t.chain, ca: t.ca, mcSaatThesis: angka(t.mcap_usd), mcKini: mcKiniDari(st, memo, t.chain, t.ca), bagUsd: angka(t.bag_usd), teks: t.teks, tautan: tautan(t.chain, t.ca) }));
      return { ok: true, waktu: now, jam, n: data.length, data };
    });
  });
  pakai("/thesis-kol/:ca", async (req, reply) => {
    const ca = (req.params as { ca: string }).ca.trim(), chain = (req.query as { chain?: string }).chain;
    if (!/^[A-Za-z0-9]{20,64}$/.test(ca)) { reply.code(400); return { ok: false, galat: "alamat tidak valid" }; }
    if (!adaTabel("thesis_kol")) return { ok: true, waktu: Date.now(), data: null };
    const t = thesisToken(ca, chain && chain !== "auto" ? chain : undefined);
    return { ok: true, waktu: Date.now(), data: { ca: t.ca, chain: t.chain, nCaller: t.jumlahCaller, konfluensi: t.konfluensi, conviction: t.conviction, perCaller: t.perCaller, ringkasan: t.ringkasan } };
  });

  pakai("/konfluensi", async (req, reply) => {
    const q = req.query as { tingkat?: string; chain?: string; jam?: string; min?: string };
    const tingkat = q.tingkat ?? "top";
    if (tingkat !== "top" && tingkat !== "semua") { reply.code(400); return { ok: false, galat: "tingkat = top|semua" }; }
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    if (!adaTabel("kol_alert")) return { ok: true, waktu: Date.now(), n: 0, data: [] };
    const jam = bilBulat(q.jam, 24, 1, 72), min = bilBulat(q.min, 2, 2, 10);
    return dariCache("konf|" + req.url, 10_000, () => {
      const h = hitungKonfluensiTop(getDb(), Date.now(), { semuaKol: tingkat === "semua", jam, minTrader: min });
      const logo = pencariLogo();
      const data = h.daftar.filter((k) => !q.chain || k.chain === q.chain).map((k) => bentukKonfluensi(k, logo(k.chain, k.ca)));
      return { ok: true, waktu: Date.now(), tingkat, jam, min, topTrader: tingkat === "top" ? h.topTrader : null, n: data.length, data };
    });
  });

  pakai("/cek/:chain/:ca", async (req, reply) => {
    const { chain, ca } = req.params as { chain: string; ca: string };
    const q = req.query as { segar?: string; rinci?: string };
    const caBersih = ca.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(caBersih)) { reply.code(400); return { ok: false, galat: "alamat tidak valid" }; }
    if (chain !== "auto" && !chainSah(chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${chain} (auto|solana|bsc|robinhood|base)` }; }
    // cache kv yang SAMA dengan Cek CA dashboard (≤ 60 dtk) — permintaan berulang tidak memanggil sumber luar
    const kunci = `cek_${chain}_${chain === "solana" ? caBersih : caBersih.toLowerCase()}`;
    const simpan = kvGetJson<{ pada: number; cek: ObjekCek } | null>(kunci, null);
    let cek: ObjekCek | null = simpan && q.segar !== "1" && Date.now() - simpan.pada < 60_000 ? simpan.cek : null;
    const dariSimpan = !!cek;
    if (!cek) {
      const nama = cocokKunci(kunciDariPermintaan(req), getConfig().apiLuar.kunci) ?? "?";
      const b = lolosBatas(cekBaru, nama, getConfig().apiLuar.batasCekBaruPerJam, JAM, Date.now());
      if (!b.ok) { reply.header("Retry-After", String(b.tungguDetik)).code(429); return { ok: false, galat: `batas ${getConfig().apiLuar.batasCekBaruPerJam} Cek CA baru/jam`, tungguDetik: b.tungguDetik }; }
      const h = await kumpulkanCekTokenRinci(caBersih, chain === "auto" ? undefined : chain);
      if (!h.cek) { reply.code(h.kode ?? 404); return { ok: false, galat: h.alasan ?? "pair tidak ditemukan" }; }
      cek = h.cek;
      kvSetJson(kunci, { pada: cek.pada, cek });
    }
    return { ok: true, waktu: cek.pada, dariCache: dariSimpan, data: { ...bentukCek(cek), logo: pencariLogo()(cek.chain, cek.ca) }, rinci: q.rinci === "1" ? cek : undefined };
  });

  // 📈 performa sinyal (5 Okt 2026)
  pakai("/performa", async (req, reply) => {
    const q = req.query as { periode?: string; chain?: string; jenis?: string; limit?: string };
    const periode = (q.periode ?? "24j") as PeriodePerforma;
    if (!["hari", "24j", "7h"].includes(periode)) { reply.code(400); return { ok: false, galat: "periode = hari|24j|7h" }; }
    if (q.chain && !chainSah(q.chain)) { reply.code(400); return { ok: false, galat: `chain tidak dikenal: ${q.chain}` }; }
    if (q.jenis && !/^[a-z_]{2,30}$/.test(q.jenis)) { reply.code(400); return { ok: false, galat: "jenis tidak valid" }; }
    if (!adaTabel("sinyal_performa")) return { ok: true, waktu: Date.now(), ringkas: null, top: [], tonggak: [], semua: [] };
    return dariCache("perf|" + req.url, 10_000, () => {
      const h = bacaPerforma({ periode, chain: q.chain || undefined, jenis: q.jenis || undefined, limit: bilBulat(q.limit, 0, 0, 500) });
      const logo = pencariLogo(), dgnLogo = <T extends { chain: string; ca: string }>(x: T) => ({ ...x, logo: logo(x.chain, x.ca) });
      return { ok: true, waktu: h.pada, periode: h.periode, sejak: h.sejak, ringkas: h.ringkas, top: h.top.map(dgnLogo), tonggak: h.tonggak.map(dgnLogo), semua: h.semua.map(dgnLogo), catatan: "Puncak = harga tertinggi terkonfirmasi sesudah sinyal (bukan untung yang direalisasikan). DATA, bukan saran beli." };
    });
  });
  pakai("/performa/tonggak", async (req) => {
    const q = req.query as { sejak?: string; limit?: string };
    if (!adaTabel("sinyal_tonggak")) return { ok: true, waktu: Date.now(), n: 0, data: [] };
    const sejak = angka(q.sejak) ?? Date.now() - 24 * JAM, limit = bilBulat(q.limit, 30, 1, 100);
    return dariCache("tonggak|" + req.url, 5000, () => {
      const ids = getDb().prepare("SELECT id FROM sinyal_tonggak WHERE pada > ? ORDER BY pada DESC LIMIT ?").all(sejak, limit) as Array<{ id: number }>;
      const logo = pencariLogo();
      const data = ids.map((r) => bacaTonggak(r.id)).filter((t): t is NonNullable<typeof t> => !!t).map((t) => ({ ...t, logo: logo(t.chain, t.ca) }));
      return { ok: true, waktu: Date.now(), n: data.length, data };
    });
  });

  // SSE: objek lengkap (bentuk sama dengan /sinyal & /alert-kol) begitu kartu/alert tercatat
  const klien = new Set<ServerResponse>();
  const kirim = (baris: string) => { for (const r of klien) { try { r.write(baris); } catch { klien.delete(r); } } };
  const lepas = dengarSiaran((p) => {
    if (!klien.size) return;
    try {
      const db = getDb();
      if (p.jenis === "kartu") {
        const k = db.prepare("SELECT id, pada, jenis, topik, chain, ca, simbol, judul, ringkas, aksi, pemicu, mc, sumber_url, teks FROM kartu_log WHERE id = ?").get(p.id) as BarisKartuDb | undefined;
        if (k) kirim(`event: sinyal\nid: k${k.id}\ndata: ${JSON.stringify(bentukSinyal(k, null, pencariLogo(db)(k.chain, k.ca)))}\n\n`);
      } else if (p.jenis === "tonggak") {
        const t = bacaTonggak(p.id, db);
        if (t) kirim(`event: tonggak\nid: t${t.idTonggak}\ndata: ${JSON.stringify({ ...t, logo: pencariLogo(db)(t.chain, t.ca) })}\n\n`);
      } else {
        const a = db.prepare(`SELECT ${KOLOM_ALERT} FROM kol_alert WHERE id = ?`).get(p.id) as BarisAlertDb | undefined;
        if (a) kirim(`event: alert\nid: a${a.id}\ndata: ${JSON.stringify(alertDenganKonteks([a], Date.now())[0])}\n\n`);
      }
    } catch (err) { logger.debug({ err: String(err) }, "api luar: siaran gagal"); }
  });
  const detak = setInterval(() => kirim(": detak\n\n"), 25_000);
  detak.unref();
  app.addHook("onClose", async () => { lepas(); clearInterval(detak); for (const r of klien) { try { r.end(); } catch { /* sudah tutup */ } } klien.clear(); });
  app.get(AWALAN_LUAR + "/aliran", (req, reply) => {
    if (!kunciOk(req, reply)) return reply;
    reply.hijack();
    const r = reply.raw;
    r.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no", "Access-Control-Allow-Origin": "*" });
    if (klien.size >= getConfig().apiLuar.maksAliran) { r.end("retry: 60000\n\n"); return; }
    r.write("retry: 5000\n: tersambung\n\n");
    klien.add(r);
    req.raw.on("close", () => { klien.delete(r); });
  });
}
