// KELUARGA KE (17 Sep 2026) — "KLAN ELIT": apakah BELI SEREMPAK beberapa anggota satu klan fomo.family
// membawa informasi melebihi alert tunggal?
//
// Pra-registrasi: docs/riset/RANCANGAN-KLAN.md (ditulis & dikomit SEBELUM hasil dilihat, 878dc7b).
// Perintah pemilik: "perhatikan clan elit global di fomo … apa token yang dibeli mereka bersama-sama …
// mungkin juga mereka ada side wallet yang perlu dideteksi kalau side wallet keluar."
// Tambahan pemilik: handle unipcs, 0xcryptosaiyan, bjornXBT, Hands, itszerocap, AFoolOne + anggota klan ber-PnL tertinggi.
//
// ATURAN KEJUJURAN (diwarisi lib-bt + pra-registrasi):
//   • Pemicu hanya dari informasi yang ada pada saat itu. Umur token dari pair_created_at; entry = snapshot pertama
//     ≥ pemicu + 45 dtk dengan TTL 120 dtk; sinyal tanpa quote tetap masuk PENYEBUT.
//   • Keanggotaan klan TIDAK berstempel waktu (cermin 985monitor sekali tarik) → risiko look-ahead keanggotaan
//     ditulis di laporan, tidak disembunyikan.
//   • Tiga kontrol wajib: acak-sesudah paired 200 seed, baseline k=1 (alert tunggal), dan kontrol BUKAN-klan.
//   • Konsentrasi (berapa % net dari satu token) dilaporkan tiap sel — pelajaran hasil-dipliq.
//
// Jalankan (git bash):
//   BT_DB=…/ke-data.db npx tsx src2/alat/bt-klan.ts --out docs/riset/hasil-klan
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, loadJalur, pilihMasuk, simulasiLengkap, f1, namaExit,
  FEE_DEFAULT, type Evaluasi, type Exit, type Snap, type Trade, type TitikMasuk,
} from "./lib-bt.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const OUT = argS("out", "docs/riset/hasil-klan");
const JEDA = argN("jeda", 45) * 1000;
const N_SEED = argN("seed", 200);
const SEED_HANDLE = argN("seedHandle", 50);   // kontrol acak per handle: 50 seed (200 x ratusan titik x 20 handle terlalu lama)
const UMUR_MAKS_JAM = argN("umurMaksJam", 48);
const HARI = argN("hari", 14);

const db = bukaDb();
const norm = (h: unknown): string => String(h ?? "").replace(/^@/, "").trim().toLowerCase();
const med = (v: number[]): number => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
const r2 = (n: number): number => Math.round(n * 100) / 100;
const usd = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

// ═══════════════════════════ 1. KLAN ═══════════════════════════

interface Klan { nama: string; pnl: number; anggota: Map<string, { pnl: number; peran: string; followers: number }> }

const klan = new Map<string, Klan>();
const anggotaKe = new Map<string, string[]>();
for (const r of db.prepare("SELECT handle, json_mentah FROM sumber_china WHERE jenis = 'alliance'").all() as Array<{ handle: string; json_mentah: string }>) {
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(r.json_mentah || "{}") as Record<string, unknown>; } catch { continue; }
  const nama = String(j.aliansi ?? "?"); const h = norm(r.handle); if (!h || nama === "?") continue;
  if (!klan.has(nama)) klan.set(nama, { nama, pnl: Number(j.aliansiPnl ?? 0), anggota: new Map() });
  klan.get(nama)!.anggota.set(h, { pnl: Number(j.pnl ?? 0), peran: String(j.role ?? "member"), followers: Number(j.followers ?? 0) });
  if (!anggotaKe.has(h)) anggotaKe.set(h, []);
  if (!anggotaKe.get(h)!.includes(nama)) anggotaKe.get(h)!.push(nama);
}

// Pemilik menyebut "clan elit global". Dicari apa adanya; bila tidak ada → klan ber-PnL tertinggi sebagai PROKSI.
const cocok = [...klan.values()].filter((k) => /elit|elite|global/i.test(k.nama));
const semuaKlan = [...klan.values()].sort((a, b) => b.pnl - a.pnl);
const klanTarget = cocok[0] ?? semuaKlan[0]!;
const PROKSI = cocok.length === 0;

// Handle tambahan dari pemilik (17 Sep) — dianalisis dengan cara yang sama walau bukan anggota klan target.
const HANDLE_TAMBAHAN = ["unipcs", "0xcryptosaiyan", "bjornxbt", "hands", "itszerocap", "afoolone"].map(norm);
const anggotaKlan = new Set(klanTarget.anggota.keys());
const pantau = new Set([...anggotaKlan, ...HANDLE_TAMBAHAN]);

// ═══════════════════════════ 2. EVENT BELI/JUAL PER HANDLE ═══════════════════════════

interface Ev {
  handle: string; chain: string; ca: string; tipe: "buy" | "sell"; usd: number; mcap: number | null;
  harga: number | null; ts: number; symbol: string | null; sisaUsd: number | null; tutup: boolean | null;
  lahir: number | null; sumber: string;
}
const ev: Ev[] = [];

for (const r of db.prepare("SELECT handle, type, chain, token_address, ticker, usd_value, mcap_usd, price_usd, occurred_at, payload_json FROM kol_fomo_events WHERE type IN ('buy','sell')").all() as Array<Record<string, unknown>>) {
  const h = norm(r.handle), ca = String(r.token_address ?? "").toLowerCase();
  if (!h || !ca) continue;
  let sisa: number | null = null;
  try { const p = JSON.parse(String(r.payload_json ?? "{}")) as Record<string, unknown>; if (typeof p.currentSizeUsd === "number") sisa = p.currentSizeUsd; } catch { /* abaikan */ }
  ev.push({ handle: h, chain: String(r.chain ?? "solana"), ca, tipe: r.type === "sell" ? "sell" : "buy", usd: Number(r.usd_value ?? 0), mcap: r.mcap_usd === null ? null : Number(r.mcap_usd), harga: r.price_usd === null ? null : Number(r.price_usd), ts: Number(r.occurred_at ?? 0), symbol: r.ticker ? String(r.ticker) : null, sisaUsd: sisa, tutup: null, lahir: null, sumber: "kol_fomo_events" });
}
for (const r of db.prepare("SELECT handle, chain, ca, json_mentah, pada FROM sumber_china WHERE jenis = 'event'").all() as Array<Record<string, unknown>>) {
  const h = norm(r.handle), ca = String(r.ca ?? "").toLowerCase();
  if (!h || !ca) continue;
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(String(r.json_mentah ?? "{}")) as Record<string, unknown>; } catch { continue; }
  const tipe = String(j.sisi ?? j.side ?? j.type ?? "").toLowerCase();
  if (tipe !== "buy" && tipe !== "sell") continue;
  const wp = (j.windPos ?? null) as { closed?: boolean } | null;
  ev.push({ handle: h, chain: String(r.chain ?? ""), ca, tipe, usd: Number(j.usd ?? j.usdValue ?? 0), mcap: j.marketCap === undefined ? null : Number(j.marketCap), harga: j.priceUsd === undefined ? null : Number(j.priceUsd), ts: Number(r.pada ?? 0), symbol: j.symbol ? String(j.symbol) : null, sisaUsd: typeof j.currentSizeUsd === "number" ? j.currentSizeUsd : null, tutup: wp && typeof wp.closed === "boolean" ? wp.closed : null, lahir: j.pairCreatedAt === undefined ? null : Number(j.pairCreatedAt), sumber: "sumber_china" });
}
ev.sort((a, b) => a.ts - b.ts);

const KINI = ev.length ? ev[ev.length - 1]!.ts : Date.now();
const SEJAK = KINI - HARI * 86400e3;

// ═══════════════════════════ 3. TOKEN ═══════════════════════════

interface Tok { id: number; chain: string; ca: string; symbol: string | null; lahir: number | null; mcapKini: number | null; ath: number | null; status: string | null }
const tokBy = new Map<string, Tok>();
// ATH: dataset ekspor menyimpannya sebagai kolom `ath_mcap`; DB produksi menyimpannya di dalam `gmgn_json`.
const kolTok = new Set((db.prepare("PRAGMA table_info(tokens)").all() as Array<{ name: string }>).map((r) => r.name));
const selAth = kolTok.has("ath_mcap") ? "ath_mcap" : kolTok.has("gmgn_json") ? "json_extract(gmgn_json,'$.historyHighestMcap') ath_mcap" : "NULL ath_mcap";
for (const t of db.prepare(`SELECT id, chain, lower(address) ca, symbol, pair_created_at lahir, first_seen_at fs, mcap_usd, ${selAth}, status FROM tokens`).all() as Array<Record<string, unknown>>) {
  tokBy.set(`${String(t.chain)}|${String(t.ca)}`, { id: Number(t.id), chain: String(t.chain), ca: String(t.ca), symbol: t.symbol ? String(t.symbol) : null, lahir: (t.lahir ?? t.fs) === null ? null : Number(t.lahir ?? t.fs), mcapKini: t.mcap_usd === null ? null : Number(t.mcap_usd), ath: t.ath_mcap === null || t.ath_mcap === undefined ? null : Number(t.ath_mcap), status: t.status ? String(t.status) : null });
}
// Indeks CA-saja: feed fomo kadang salah melabeli chain. Tanpa indeks ini `cariTok` memindai 280k token tiap panggilan.
const tokByCa = new Map<string, Tok>();
for (const t of tokBy.values()) if (!tokByCa.has(t.ca)) tokByCa.set(t.ca, t);
/** Token bisa dicatat di chain lain (feed fomo kadang salah label) → coba chain event dulu, lalu CA di chain mana pun. */
function cariTok(chain: string, ca: string): Tok | null {
  return tokBy.get(`${chain}|${ca}`) ?? tokByCa.get(ca) ?? null;
}

// ═══════════════════════════ 4. PROFIL ANGGOTA ═══════════════════════════

const snapCache = new Map<number, Snap[]>();
function snaps(id: number): Snap[] {
  let s = snapCache.get(id);
  if (!s) { s = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id=? AND price_usd>0 ORDER BY ts").all(id) as Snap[]; snapCache.set(id, s); }
  return s;
}
function iSebelum(s: Snap[], t: number): number {
  let lo = 0, hi = s.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
/** Kelipatan tertinggi dalam `jam` jam sesudah `t`, relatif harga di `t` (harga alert). Null bila data kurang. */
function hitMaks(tok: Tok, t: number, jam: number): number | null {
  const s = snaps(tok.id); if (!s.length) return null;
  const i = s.findIndex((x) => x.ts >= t); if (i < 0) return null;
  const p0 = s[i]!.p; if (!(p0 > 0)) return null;
  let maks = 1; const batas = t + jam * 3600e3;
  for (let k = i; k < s.length && s[k]!.ts <= batas; k++) maks = Math.max(maks, s[k]!.p / p0);
  return maks;
}
/** Posisi harga saat t di dalam rentang [min,maks] 1 jam terakhir (0 = dasar, 1 = puncak) — fitur gaya masuk (bt-pw). */
function posisi1j(tok: Tok, t: number): number | null {
  const s = snaps(tok.id); const i = iSebelum(s, t); if (i < 0) return null;
  const mulai = t - 3600e3; let lo = Infinity, hi = -Infinity;
  for (let k = i; k >= 0 && s[k]!.ts >= mulai; k--) { lo = Math.min(lo, s[k]!.p); hi = Math.max(hi, s[k]!.p); }
  if (!Number.isFinite(lo) || hi <= lo) return null;
  return (s[i]!.p - lo) / (hi - lo);
}
/** Penurunan dari puncak 6 jam sebelum t (%) — negatif = masuk saat dip. */
function ddAth6j(tok: Tok, t: number): number | null {
  const s = snaps(tok.id); const i = iSebelum(s, t); if (i < 0) return null;
  const mulai = t - 6 * 3600e3; let hi = -Infinity;
  for (let k = i; k >= 0 && s[k]!.ts >= mulai; k--) hi = Math.max(hi, s[k]!.p);
  if (!Number.isFinite(hi) || hi <= 0) return null;
  return ((s[i]!.p - hi) / hi) * 100;
}

interface Profil {
  handle: string; anggotaKlan: boolean; pnlFomo: number | null; peran: string | null; followers: number | null;
  alamat: Array<{ chain: string; wallet: string; bukti: string | null }>;
  nBeli14h: number; nJual14h: number; nTokenBeli14h: number; ukuranMedianUsd: number; mcapMasukMedian: number;
  hit18: { n: number; hit: number; pct: number }; chainFavorit: string; jamAktifWib: number[];
  gayaMasuk: string; gayaKeluar: string; medianUmurMasukMenit: number; medianPosisi1j: number; medianDdAth6j: number;
  medianPegangMenit: number; medianIrisan: number;
}

const alamatPer = new Map<string, Array<{ chain: string; wallet: string; bukti: string | null }>>();
for (const r of db.prepare("SELECT handle, chain, wallet, bukti FROM fomo_wallet").all() as Array<Record<string, unknown>>) {
  const h = norm(r.handle); if (!h) continue;
  if (!alamatPer.has(h)) alamatPer.set(h, []);
  alamatPer.get(h)!.push({ chain: String(r.chain), wallet: String(r.wallet), bukti: r.bukti ? String(r.bukti) : null });
}

function profilkan(h: string): Profil {
  const mine = ev.filter((e) => e.handle === h && e.ts > SEJAK);
  const beli = mine.filter((e) => e.tipe === "buy"), jual = mine.filter((e) => e.tipe === "sell");
  const chainN = new Map<string, number>(); for (const b of beli) chainN.set(b.chain, (chainN.get(b.chain) ?? 0) + 1);
  const jam = new Array<number>(24).fill(0);
  for (const b of beli) jam[new Date(b.ts + 7 * 3600e3).getUTCHours()]! += 1;   // WIB = UTC+7
  // hit ≥1,8× dalam 24 jam DI HARGA ALERT (bukan PnL dia) — pelajaran per-address-varian.md
  let nHit = 0, nCek = 0;
  const umur: number[] = [], pos1: number[] = [], dd: number[] = [], mcapM: number[] = [];
  for (const b of beli) {
    const t = cariTok(b.chain, b.ca); if (!t) continue;
    if (b.mcap) mcapM.push(b.mcap);
    const lahir = t.lahir ?? b.lahir;
    if (lahir) umur.push((b.ts - lahir) / 60e3);
    const p = posisi1j(t, b.ts); if (p !== null) pos1.push(p);
    const d = ddAth6j(t, b.ts); if (d !== null) dd.push(d);
    const m = hitMaks(t, b.ts, 24); if (m !== null) { nCek++; if (m >= 1.8) nHit++; }
  }
  // lama pegang & irisan keluar: dari beli pertama sampai jual terakhir per token
  const pegang: number[] = [], irisan: number[] = [];
  const perTok = new Map<string, { b: number[]; s: number[] }>();
  for (const e of mine) { const k = `${e.chain}|${e.ca}`; if (!perTok.has(k)) perTok.set(k, { b: [], s: [] }); perTok.get(k)![e.tipe === "buy" ? "b" : "s"].push(e.ts); }
  for (const v of perTok.values()) { if (!v.b.length || !v.s.length) continue; pegang.push((Math.max(...v.s) - Math.min(...v.b)) / 60e3); irisan.push(v.s.length); }
  const mUmur = med(umur), mPos = med(pos1), mDd = med(dd), mPeg = med(pegang);
  const gm = Number.isFinite(mUmur) && mUmur < 5 ? "sniper-lahir" : Number.isFinite(mPos) && mPos >= 0.8 ? "breakout-puncak" : Number.isFinite(mDd) && mDd <= -25 ? "dip-dalam" : Number.isFinite(mDd) ? "pullback-ringan" : "tak-jelas";
  const gk = !Number.isFinite(mPeg) ? "tak-jelas" : mPeg < 15 ? "kilat" : mPeg > 360 ? "pegang-lama" : "hari-sama";
  const info = klanTarget.anggota.get(h);
  return {
    handle: h, anggotaKlan: anggotaKlan.has(h), pnlFomo: info?.pnl ?? null, peran: info?.peran ?? null, followers: info?.followers ?? null,
    alamat: alamatPer.get(h) ?? [], nBeli14h: beli.length, nJual14h: jual.length, nTokenBeli14h: new Set(beli.map((b) => b.ca)).size,
    ukuranMedianUsd: r2(med(beli.map((b) => b.usd).filter((v) => v > 0))), mcapMasukMedian: Math.round(med(mcapM)),
    hit18: { n: nCek, hit: nHit, pct: nCek ? r2((100 * nHit) / nCek) : 0 },
    chainFavorit: [...chainN.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "-",
    jamAktifWib: jam, gayaMasuk: gm, gayaKeluar: gk,
    medianUmurMasukMenit: r2(mUmur), medianPosisi1j: r2(mPos), medianDdAth6j: r2(mDd), medianPegangMenit: r2(mPeg), medianIrisan: r2(med(irisan)),
  };
}

// ═══════════════════════════ 5. KONFLUENSI KLAN(k, W) ═══════════════════════════

interface Konf { chain: string; ca: string; tok: Tok; urutan: Array<{ handle: string; ts: number; mcap: number | null; usd: number }>; tPicu: number; k: number; umurJam: number | null }

/** Beli PERTAMA tiap handle (dari `himpunan`) per token, urut waktu. */
function beliPertama(himpunan: Set<string>): Map<string, Array<{ handle: string; ts: number; mcap: number | null; usd: number; chain: string; ca: string }>> {
  const out = new Map<string, Array<{ handle: string; ts: number; mcap: number | null; usd: number; chain: string; ca: string }>>();
  const lihat = new Set<string>();
  for (const e of ev) {
    if (e.tipe !== "buy" || e.ts <= SEJAK || !himpunan.has(e.handle)) continue;
    const kt = `${e.chain}|${e.ca}`, kh = `${kt}|${e.handle}`;
    if (lihat.has(kh)) continue;
    lihat.add(kh);
    if (!out.has(kt)) out.set(kt, []);
    out.get(kt)!.push({ handle: e.handle, ts: e.ts, mcap: e.mcap, usd: e.usd, chain: e.chain, ca: e.ca });
  }
  for (const v of out.values()) v.sort((a, b) => a.ts - b.ts);
  return out;
}

/** Pemicu = beli anggota BERBEDA ke-k dalam jendela W menit; satu pemicu per token (pertama saja). */
function konfluensi(himpunan: Set<string>, k: number, wMenit: number): Konf[] {
  const out: Konf[] = [];
  for (const [kt, daftar] of beliPertama(himpunan)) {
    if (daftar.length < k) continue;
    const W = wMenit * 60e3;
    for (let i = k - 1; i < daftar.length; i++) {
      const t = daftar[i]!.ts;
      const jendela = daftar.slice(0, i + 1).filter((d) => d.ts >= t - W);
      if (jendela.length < k) continue;
      const [chain, ca] = kt.split("|") as [string, string];
      const tok = cariTok(chain, ca); if (!tok) break;
      const umurJam = tok.lahir ? (t - tok.lahir) / 3600e3 : null;
      if (umurJam === null || umurJam > UMUR_MAKS_JAM || umurJam < 0) break;
      out.push({ chain, ca, tok, urutan: jendela.slice(-k), tPicu: t, k, umurJam });
      break;   // satu pemicu per token
    }
  }
  return out.sort((a, b) => a.tPicu - b.tPicu);
}

// ═══════════════════════════ 6. EXIT (dibekukan di pra-registrasi) ═══════════════════════════

const E1: Exit = { sl: 30, tp1: 50, porsi: 0.5, trail: 30, ts: 60, timeStopMode: "keras" };
const E2: Exit = { ...E1, ts: 360 };
const EXITS: Array<{ kode: string; x: Exit }> = [{ kode: "E1", x: E1 }, { kode: "E2", x: E2 }];

interface HasilSel {
  nama: string; k: number; w: number; exit: string; modal: number; ev: Evaluasi;
  konsentrasiPct: number; tokenUnik: number; sinyalPerHari: number;
  kontrolAcak: { rata: number; menangDari: number }; kontrolK1: number; kontrolBukanKlan: number;
}

function jalankanSel(titik: TitikMasuk[], x: Exit, modal: number): { trades: Trade[]; ev: Evaluasi; siap: Array<{ t: TitikMasuk; s: Snap[]; i0: number }> } {
  const konteks = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const jendela = 6 * 3600e3;
  const siap = titik.map((t) => {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
    const m = pilihMasuk(s, t.waktu + JEDA);
    if (m.status === "tanpa_quote") konteks.nTanpaQuote++;
    if (m.status === "data_hilang") konteks.nDataHilang++;
    return m.i < 0 ? null : { t, s, i0: m.i };
  }).filter((v): v is { t: TitikMasuk; s: Snap[]; i0: number } => v !== null);
  const jalankan = (xx: Exit): Trade[] => siap.map((z) => simulasiLengkap(z.s, z.i0, xx, modal, FEE_DEFAULT[z.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  const trades = jalankan(x);
  const tengah = SEJAK + (KINI - SEJAK) / 2;
  return { trades, ev: evaluasi(trades, jalankan, x, tengah, 30, konteks), siap };
}

/** Kontrol acak-sesudah paired: token & exit identik, masuk acak seragam di [pemicu, pemicu+6 j]. */
function kontrolAcak(titik: TitikMasuk[], x: Exit, modal: number, seed: number, nSeed = N_SEED): { rata: number; menangDari: number; nyata: number } {
  const nyata = jalankanSel(titik, x, modal).ev.total;
  let rng = seed >>> 0 || 1;
  const rnd = (): number => { rng ^= rng << 13; rng >>>= 0; rng ^= rng >> 17; rng ^= rng << 5; rng >>>= 0; return rng / 4294967296; };
  const totals: number[] = [];
  for (let s = 0; s < nSeed; s++) {
    let tot = 0;
    for (const t of titik) {
      const w = t.waktu + rnd() * 6 * 3600e3;
      const jalur = loadJalur(t.tokenId, w - 60e3, w + 6 * 3600e3);
      const m = pilihMasuk(jalur, w + JEDA);
      if (m.i < 0) continue;
      tot += simulasiLengkap(jalur, m.i, x, modal, FEE_DEFAULT[t.chain] ?? FEE_DEFAULT.solana!).net;
    }
    totals.push(tot);
  }
  return { rata: r2(totals.reduce((a, b) => a + b, 0) / Math.max(1, totals.length)), menangDari: totals.filter((v) => v < nyata).length, nyata: r2(nyata) };
}

function konsentrasi(trades: Trade[]): number {
  const untung = trades.filter((t) => t.net > 0).map((t) => t.net);
  const tot = untung.reduce((a, b) => a + b, 0);
  return tot > 0 ? r2((100 * Math.max(...untung)) / tot) : 0;
}

// ═══════════════════════════ 7. POSISI SEKARANG ═══════════════════════════

interface PosKini { chain: string; ca: string; symbol: string | null; pemegang: string[]; keluar: string[]; mcapMasukMedian: number; mcapKini: number | null; kali: number | null; umurJam: number | null; totalUsd: number; terakhir: number }

function posisiSekarang(): PosKini[] {
  const per = new Map<string, { b: Ev[]; s: Ev[] }>();
  for (const e of ev) {
    if (!pantau.has(e.handle) || e.ts <= SEJAK) continue;
    const k = `${e.chain}|${e.ca}|${e.handle}`;
    if (!per.has(k)) per.set(k, { b: [], s: [] });
    per.get(k)![e.tipe === "buy" ? "b" : "s"].push(e);
  }
  const tok = new Map<string, PosKini>();
  for (const [k, v] of per) {
    const [chain, ca, handle] = k.split("|") as [string, string, string];
    if (!v.b.length) continue;
    const akhir = [...v.b, ...v.s].sort((a, b) => b.ts - a.ts)[0]!;
    const sisa = akhir.sisaUsd;
    const tutup = v.s.some((s) => s.tutup === true);
    const pegang = sisa !== null ? sisa > 50 : !tutup && v.b.length > v.s.length;
    const t = cariTok(chain, ca); if (!t) continue;
    const kk = `${chain}|${ca}`;
    if (!tok.has(kk)) tok.set(kk, { chain, ca, symbol: t.symbol ?? v.b[0]!.symbol, pemegang: [], keluar: [], mcapMasukMedian: 0, mcapKini: t.mcapKini, kali: null, umurJam: t.lahir ? (KINI - t.lahir) / 3600e3 : null, totalUsd: 0, terakhir: 0 });
    const g = tok.get(kk)!;
    (pegang ? g.pemegang : g.keluar).push(handle);
    g.totalUsd += v.b.reduce((a, b) => a + b.usd, 0);
    g.terakhir = Math.max(g.terakhir, akhir.ts);
    (g as unknown as { _m?: number[] })._m ??= [];
    const mm = v.b.map((b) => b.mcap).filter((x): x is number => x !== null && x > 0);
    if (mm.length) (g as unknown as { _m: number[] })._m.push(Math.min(...mm));
  }
  const out: PosKini[] = [];
  for (const g of tok.values()) {
    const m = ((g as unknown as { _m?: number[] })._m ?? []);
    g.mcapMasukMedian = Math.round(med(m));
    g.kali = g.mcapKini && g.mcapMasukMedian ? r2(g.mcapKini / g.mcapMasukMedian) : null;
    delete (g as unknown as { _m?: number[] })._m;
    if (g.pemegang.length >= 2 && (g.kali === null || g.kali <= 3)) out.push(g);
  }
  return out.sort((a, b) => b.pemegang.length - a.pemegang.length || b.totalUsd - a.totalUsd);
}

// ═══════════════════════════ 8. SIDE WALLET (co-buy dari tape) ═══════════════════════════

interface SideW { utama: string; handle: string; chain: string; side: string; tokenBersama: string[]; skor: number; catatan: string }

interface TapeB { ts: number; wallet: string; side: "B" | "S"; usd: number; token: string; chain: string }
function muatTape(): Map<string, TapeB[]> {
  const per = new Map<string, TapeB[]>();
  const tambah = (b: TapeB): void => { const k = `${b.chain}|${b.token}`; if (!per.has(k)) per.set(k, []); per.get(k)!.push(b); };
  for (const r of db.prepare("SELECT ts_ms, wallet, side, usd, lower(token) token, chain FROM rh_tape WHERE wallet IS NOT NULL AND token IS NOT NULL").all() as Array<Record<string, unknown>>)
    tambah({ ts: Number(r.ts_ms), wallet: String(r.wallet).toLowerCase(), side: String(r.side).toLowerCase().startsWith("s") ? "S" : "B", usd: Number(r.usd ?? 0), token: String(r.token), chain: String(r.chain ?? "robinhood") });
  for (const r of db.prepare("SELECT ts_ms, wallet, side, usd, lower(token_address) token, chain FROM wb_tape WHERE wallet IS NOT NULL AND token_address IS NOT NULL").all() as Array<Record<string, unknown>>)
    tambah({ ts: Number(r.ts_ms), wallet: String(r.wallet), side: String(r.side).toLowerCase().startsWith("s") ? "S" : "B", usd: Number(r.usd ?? 0), token: String(r.token), chain: String(r.chain ?? "solana") });
  for (const v of per.values()) v.sort((a, b) => a.ts - b.ts);
  return per;
}

function cariSideWallet(tape: Map<string, TapeB[]>): { kandidat: SideW[]; infrastruktur: string[] } {
  // alamat anggota → handle
  const alamatAnggota = new Map<string, string>();
  for (const h of pantau) for (const a of alamatPer.get(h) ?? []) alamatAnggota.set(a.wallet.toLowerCase(), h);
  const pasang = new Map<string, Set<string>>();   // "utama|side" → token bersama
  // Dua penunjuk atas baris yang SUDAH terurut waktu: hanya tetangga dalam ±60 dtk yang diperiksa,
  // bukan seluruh pasangan (token ramai bisa punya ribuan baris → O(n²) meledak).
  for (const [kt, baris] of tape) {
    const token = kt.split("|")[1]!;
    let lo = 0;
    for (let i = 0; i < baris.length; i++) {
      const a = baris[i]!;
      if (a.side !== "B" || !alamatAnggota.has(a.wallet)) continue;
      while (lo < baris.length && baris[lo]!.ts < a.ts - 60e3) lo++;
      for (let j = lo; j < baris.length && baris[j]!.ts <= a.ts + 60e3; j++) {
        if (j === i) continue;
        const b = baris[j]!;
        if (b.side !== "B" || alamatAnggota.has(b.wallet)) continue;   // anggota lain ≠ side wallet
        const k = `${a.wallet}|${b.wallet}`;
        if (!pasang.has(k)) pasang.set(k, new Set());
        pasang.get(k)!.add(token);
      }
    }
  }
  // wallet yang berpasangan dengan > 3 alamat anggota = infrastruktur bersama (router/bursa/bot), BUKAN side wallet
  const berapaUtama = new Map<string, Set<string>>();
  for (const k of pasang.keys()) { const [u, s] = k.split("|") as [string, string]; if (!berapaUtama.has(s)) berapaUtama.set(s, new Set()); berapaUtama.get(s)!.add(u); }
  const infra = [...berapaUtama.entries()].filter(([, v]) => v.size > 3).map(([s]) => s);
  const infraSet = new Set(infra);
  const kandidat: SideW[] = [];
  for (const [k, tokens] of pasang) {
    const [u, s] = k.split("|") as [string, string];
    if (infraSet.has(s) || tokens.size < 3) continue;
    kandidat.push({ utama: u, handle: alamatAnggota.get(u) ?? "?", chain: "-", side: s, tokenBersama: [...tokens], skor: Math.min(3, tokens.size - 2), catatan: "co-buy ±60 dtk (pendanaan on-chain TIDAK diperiksa — kuota RPC)" });
  }
  return { kandidat: kandidat.sort((a, b) => b.skor - a.skor || b.tokenBersama.length - a.tokenBersama.length), infrastruktur: infra };
}

/** Kejadian "side wallet keluar": S menjual ≥50 % sementara utama belum terlihat menjual. */
function sideKeluar(tape: Map<string, TapeB[]>, kandidat: SideW[]): { n: number; d30: number[]; d60: number[]; acak30: number; acak60: number } {
  const pasangan = new Map<string, Set<string>>();
  for (const c of kandidat) { if (!pasangan.has(c.side)) pasangan.set(c.side, new Set()); pasangan.get(c.side)!.add(c.utama); }
  const d30: number[] = [], d60: number[] = [];
  const acak: Array<{ tok: Tok; t: number }> = [];
  for (const [kt, baris] of tape) {
    if (!baris.some((b) => pasangan.has(b.wallet))) continue;   // token tanpa side wallet: tidak perlu memuat snapshot
    const [chain, ca] = kt.split("|") as [string, string];
    const tok = cariTok(chain, ca); if (!tok) continue;
    const posS = new Map<string, number>(), posU = new Map<string, number>();
    for (const b of baris) {
      const d = b.side === "B" ? b.usd : -b.usd;
      if (pasangan.has(b.wallet)) {
        const sebelum = posS.get(b.wallet) ?? 0;
        posS.set(b.wallet, sebelum + d);
        if (b.side === "S" && sebelum > 0 && b.usd >= 0.5 * sebelum) {
          // utama masih pegang?
          const utama = [...pasangan.get(b.wallet)!];
          const masihPegang = utama.some((u) => (posU.get(u) ?? 0) > 0);
          if (!masihPegang) continue;
          const s = snaps(tok.id); const i = iSebelum(s, b.ts); if (i < 0) continue;
          const p0 = s[i]!.p; if (!(p0 > 0)) continue;
          const at = (dt: number): number | null => { const j = s.findIndex((x) => x.ts >= b.ts + dt); return j < 0 ? null : s[j]!.p / p0; };
          const a30 = at(30 * 60e3), a60 = at(60 * 60e3);
          if (a30 !== null) d30.push(a30);
          if (a60 !== null) d60.push(a60);
          acak.push({ tok, t: b.ts });
        }
      } else posU.set(b.wallet, (posU.get(b.wallet) ?? 0) + d);
    }
  }
  // kontrol: momen acak pada token yang sama
  let rng = 12345; const rnd = (): number => { rng ^= rng << 13; rng >>>= 0; rng ^= rng >> 17; rng ^= rng << 5; rng >>>= 0; return rng / 4294967296; };
  const c30: number[] = [], c60: number[] = [];
  for (let s = 0; s < 50; s++) for (const a of acak) {
    const sp = snaps(a.tok.id); if (sp.length < 3) continue;
    const t = sp[Math.floor(rnd() * sp.length)]!.ts;
    const i = iSebelum(sp, t); if (i < 0) continue;
    const p0 = sp[i]!.p; if (!(p0 > 0)) continue;
    const at = (dt: number): number | null => { const j = sp.findIndex((x) => x.ts >= t + dt); return j < 0 ? null : sp[j]!.p / p0; };
    const a30 = at(30 * 60e3), a60 = at(60 * 60e3);
    if (a30 !== null) c30.push(a30); if (a60 !== null) c60.push(a60);
  }
  return { n: acak.length, d30, d60, acak30: r2(med(c30)), acak60: r2(med(c60)) };
}

// ═══════════════════════════ 9. JALAN ═══════════════════════════

const hasil: Record<string, unknown> = {
  dibuat: new Date().toISOString(),
  rentangData: { dari: new Date(SEJAK).toISOString(), sampai: new Date(KINI).toISOString(), hari: HARI },
  klanDitemukan: semuaKlan.map((k) => ({ nama: k.nama, pnl: k.pnl, anggota: k.anggota.size })),
  klanTarget: klanTarget.nama, proksi: PROKSI,
  catatanProksi: PROKSI ? "TIDAK ADA klan bernama elit/elite/global di sumber_china jenis='alliance'. Klan ber-PnL tertinggi dipakai sebagai PROKSI." : null,
};

console.log(`Klan: ${klan.size} | target: ${klanTarget.nama} (PnL ${usd(klanTarget.pnl)}, ${klanTarget.anggota.size} anggota)${PROKSI ? "  ← PROKSI, bukan 'elit global'" : ""}`);
console.log(`Event beli/jual: ${ev.length} | rentang ${new Date(SEJAK).toISOString().slice(0, 10)} → ${new Date(KINI).toISOString().slice(0, 10)}`);

// ── 9a. profil ──
const profil = [...pantau].map(profilkan).sort((a, b) => (b.pnlFomo ?? -1e12) - (a.pnlFomo ?? -1e12));
hasil.profil = profil;
console.log("\n-- PROFIL ANGGOTA --");
console.log("handle | klan? | PnL fomo | beli14h | token | ukuran med | hit≥1,8×/24j | chain | gaya masuk | gaya keluar | alamat");
for (const p of profil) console.log(`${p.handle.padEnd(18)} | ${p.anggotaKlan ? "Y" : "-"} | ${usd(p.pnlFomo).padStart(9)} | ${String(p.nBeli14h).padStart(4)} | ${String(p.nTokenBeli14h).padStart(4)} | ${usd(p.ukuranMedianUsd).padStart(7)} | ${p.hit18.hit}/${p.hit18.n} (${p.hit18.pct}%) | ${p.chainFavorit.padEnd(10)} | ${p.gayaMasuk.padEnd(16)} | ${p.gayaKeluar.padEnd(11)} | ${p.alamat.map((a) => `${a.chain}:${a.wallet}`).join(" ") || "-"}`);

// ── 9a-bis. CONTOH TRADE per handle + UJI ATURAN TIRU (perintah pemilik: "analisa cara kerja wallet mereka dan gunakan")
//    Contoh trade bersifat MENJELASKAN (memakai fitur hasil: fraksi puncak, lama pegang) — tidak pernah jadi pemicu.
//    Uji aturan tiru memakai jalur jujur lib-bt: masuk +45 dtk sesudah beli PERTAMA handle itu pada tiap token.
interface ContohTrade {
  symbol: string | null; chain: string; ca: string; tsBeli: number; usd: number; mcapMasuk: number | null;
  umurMenitSaatMasuk: number | null; ddDariPuncak6jPct: number | null; posisi1j: number | null;
  adaAlertSebelum60mnt: boolean; nIrisanJual: number; lamaPegangMenit: number | null;
  fraksiPuncak6j: number | null; kelipatanKeluar: number | null; puncak24jDariMasuk: number | null;
}
const alertPer = new Map<string, number[]>();
try {
  for (const r of db.prepare("SELECT lower(ca) ca, pada FROM kol_alert WHERE arah = 'beli'").all() as Array<{ ca: string; pada: number }>) {
    if (!alertPer.has(r.ca)) alertPer.set(r.ca, []);
    alertPer.get(r.ca)!.push(r.pada);
  }
} catch { /* kol_alert boleh tidak ada */ }

function contohTrade(h: string, maks = 3): ContohTrade[] {
  const mine = ev.filter((e) => e.handle === h && e.ts > SEJAK);
  const perTok = new Map<string, Ev[]>();
  for (const e of mine) { const k = `${e.chain}|${e.ca}`; if (!perTok.has(k)) perTok.set(k, []); perTok.get(k)!.push(e); }
  const out: ContohTrade[] = [];
  for (const [k, list] of perTok) {
    const [chain, ca] = k.split("|") as [string, string];
    const beli = list.filter((e) => e.tipe === "buy").sort((a, b) => a.ts - b.ts);
    const jual = list.filter((e) => e.tipe === "sell").sort((a, b) => a.ts - b.ts);
    if (!beli.length) continue;
    const tok = cariTok(chain, ca); if (!tok) continue;
    const b0 = beli[0]!;
    const s = snaps(tok.id);
    const iMasuk = iSebelum(s, b0.ts);
    const hargaMasuk = iMasuk >= 0 ? s[iMasuk]!.p : b0.harga;
    // puncak 6 jam sesudah masuk → fraksi puncak (di harga berapa dia keluar relatif puncak)
    let puncak6 = 0; for (let i = Math.max(0, iMasuk); i < s.length && s[i]!.ts <= b0.ts + 6 * 3600e3; i++) puncak6 = Math.max(puncak6, s[i]!.p);
    const hargaJual: number[] = [];
    for (const j of jual) { const i = iSebelum(s, j.ts); if (i >= 0) hargaJual.push(s[i]!.p); }
    const jualRata = hargaJual.length ? hargaJual.reduce((a, c) => a + c, 0) / hargaJual.length : null;
    const lahir = tok.lahir ?? b0.lahir;
    const alerts = alertPer.get(ca) ?? [];
    out.push({
      symbol: tok.symbol ?? b0.symbol, chain, ca, tsBeli: b0.ts, usd: r2(beli.reduce((a, c) => a + c.usd, 0)), mcapMasuk: b0.mcap,
      umurMenitSaatMasuk: lahir ? r2((b0.ts - lahir) / 60e3) : null,
      ddDariPuncak6jPct: ddAth6j(tok, b0.ts), posisi1j: posisi1j(tok, b0.ts),
      adaAlertSebelum60mnt: alerts.some((t) => t <= b0.ts && b0.ts - t <= 60 * 60e3),
      nIrisanJual: jual.length, lamaPegangMenit: jual.length ? r2((jual[jual.length - 1]!.ts - b0.ts) / 60e3) : null,
      fraksiPuncak6j: jualRata !== null && puncak6 > 0 ? r2(jualRata / puncak6) : null,
      kelipatanKeluar: jualRata !== null && hargaMasuk ? r2(jualRata / hargaMasuk) : null,
      puncak24jDariMasuk: hitMaks(tok, b0.ts, 24),
    });
  }
  // contoh yang PALING INFORMATIF: ukuran terbesar (yang paling dia yakini), bukan yang paling untung
  return out.sort((a, b) => b.usd - a.usd).slice(0, maks);
}

/** Uji "ikut beli PERTAMA handle ini" — jalur jujur lib-bt + kontrol acak-sesudah. */
function ujiTiruHandle(h: string, x: Exit, modal: number): { n: number; nSinyal: number; total: number; tanpaTerbaik: number; menangPct: number; konsentrasi: number; acak: number; menangDariSeed: number; nSeedHandle: number; lolos: boolean; kenapa: string } | null {
  const lihat = new Set<string>();
  const titik: TitikMasuk[] = [];
  for (const e of ev) {
    if (e.tipe !== "buy" || e.handle !== h || e.ts <= SEJAK) continue;
    const k = `${e.chain}|${e.ca}`; if (lihat.has(k)) continue; lihat.add(k);
    const tok = cariTok(e.chain, e.ca); if (!tok) continue;
    titik.push({ chain: e.chain, tokenId: tok.id, waktu: e.ts });
  }
  if (titik.length === 0) return null;
  const { trades, ev: e } = jalankanSel(titik, x, modal);
  if (e.n === 0) return null;
  const ka = kontrolAcak(titik, x, modal, 99, SEED_HANDLE);
  return { n: e.n, nSinyal: e.nSinyal, total: r2(e.total), tanpaTerbaik: r2(e.tanpaTerbaik), menangPct: r2(e.menang * 100), konsentrasi: konsentrasi(trades), acak: ka.rata, menangDariSeed: ka.menangDari, nSeedHandle: SEED_HANDLE, lolos: e.lolos, kenapa: e.kenapa };
}

const perHandle = profil.filter((p) => p.nBeli14h > 0).map((p) => ({
  handle: p.handle, contoh: contohTrade(p.handle),
  tiruE1_38: ujiTiruHandle(p.handle, E1, 38), tiruE2_38: ujiTiruHandle(p.handle, E2, 38),
}));
hasil.perHandle = perHandle;
console.log("\n-- ATURAN TIRU per handle (ikut beli PERTAMA dia, E1 = SL−30/TP+50 jual 50/trail 30/ts 60 mnt keras, $38) --");
console.log("handle | n/sinyal | menang% | total | tanpaTerbaik | konsentrasi | acak (menang dari seed) | vonis");
for (const z of perHandle) {
  const t = z.tiruE1_38;
  if (!t) { console.log(`${z.handle.padEnd(18)} | — tidak ada titik masuk yang punya quote`); continue; }
  console.log(`${z.handle.padEnd(18)} | ${String(t.n).padStart(3)}/${String(t.nSinyal).padStart(3)} | ${String(t.menangPct).padStart(5)} | ${f1(t.total).padStart(8)} | ${f1(t.tanpaTerbaik).padStart(8)} | ${String(t.konsentrasi).padStart(5)}% | ${f1(t.acak).padStart(7)} (${t.menangDariSeed}/${SEED_HANDLE}) | ${t.lolos ? "LOLOS" : t.kenapa}`);
}

// ── 9b. konfluensi: grid k × W ──
const bukanKlan = new Set<string>();
for (const e of ev) if (!pantau.has(e.handle)) bukanKlan.add(e.handle);

// ── BELI BERSAMA: SEMUA token yang dibeli ≥2 handle terpantau (tanpa syarat jendela) — bagian deskriptif,
//    menjawab "apa token yang dibeli mereka bersama-sama" apa adanya, bukan hanya yang lolos pemicu k/W.
const belibersama: unknown[] = [];
for (const [kt, daftar] of beliPertama(pantau)) {
  if (daftar.length < 2) continue;
  const [chain, ca] = kt.split("|") as [string, string];
  const tok = cariTok(chain, ca);
  const t0 = daftar[0]!.ts;
  belibersama.push({
    chain, ca, symbol: tok?.symbol ?? null, nAnggota: daftar.length,
    pctAnggota: r2((100 * daftar.length) / pantau.size),
    umurJamSaatAnggotaPertama: tok?.lahir ? r2((t0 - tok.lahir) / 3600e3) : null,
    rentangMenitPertamaKeTerakhir: r2((daftar[daftar.length - 1]!.ts - t0) / 60e3),
    mcapKini: tok?.mcapKini ?? null,
    puncak24jDariAnggotaPertama: tok ? hitMaks(tok, t0, 24) : null,
    puncak24jDariAnggotaKedua: tok ? hitMaks(tok, daftar[1]!.ts, 24) : null,
    urutan: daftar.map((u, i) => ({ ke: i + 1, handle: u.handle, ts: u.ts, jedaMenitDariPertama: r2((u.ts - t0) / 60e3), mcap: u.mcap, usd: r2(u.usd) })),
  });
}
(belibersama as Array<{ nAnggota: number }>).sort((a, b) => b.nAnggota - a.nAnggota);
console.log(`\n-- BELI BERSAMA: ${belibersama.length} token dibeli ≥2 handle terpantau (14 hari) --`);
console.log("token | chain | n anggota | % | umur saat #1 | rentang #1→#n | puncak 24 j dari #1 | dari #2 | urutan");
for (const b of (belibersama as Array<Record<string, unknown>>).slice(0, 25)) {
  const u = b.urutan as Array<{ handle: string; jedaMenitDariPertama: number; mcap: number | null }>;
  console.log(`$${b.symbol ?? String(b.ca).slice(0, 8)} | ${b.chain} | ${b.nAnggota} | ${b.pctAnggota}% | ${b.umurJamSaatAnggotaPertama ?? "?"} j | ${b.rentangMenitPertamaKeTerakhir} mnt | ${b.puncak24jDariAnggotaPertama ?? "?"}× | ${b.puncak24jDariAnggotaKedua ?? "?"}× | ${u.map((x) => `${x.handle}(+${x.jedaMenitDariPertama}m, MC ${usd(x.mcap)})`).join(" → ")}`);
}

const sel: HasilSel[] = [];
console.log("\n-- KONFLUENSI KLAN --");
for (const k of [2, 3, 4]) for (const w of [15, 60, 180]) {
  const konf = konfluensi(pantau, k, w);
  const titik: TitikMasuk[] = konf.map((c) => ({ chain: c.chain, tokenId: c.tok.id, waktu: c.tPicu, label: `${c.tok.symbol ?? c.ca.slice(0, 6)} k${k}` }));
  const hariRentang = (KINI - SEJAK) / 86400e3;
  for (const { kode, x } of EXITS) for (const modal of [8, 38]) {
    const { trades, ev: e } = jalankanSel(titik, x, modal);
    if (e.n === 0) { console.log(`— KE k${k} W${w} ${kode} $${modal} | n 0/${titik.length} (tidak ada quote)`); continue; }
    const ka = kontrolAcak(titik, x, modal, 7 * k + w);
    const t1 = konfluensi(pantau, 1, w).map((c) => ({ chain: c.chain, tokenId: c.tok.id, waktu: c.tPicu }));
    const k1 = titik.length ? jalankanSel(t1.filter((z) => titik.some((y) => y.tokenId === z.tokenId)), x, modal).ev.total : 0;
    const tb = konfluensi(bukanKlan, k, w).map((c) => ({ chain: c.chain, tokenId: c.tok.id, waktu: c.tPicu }));
    const bk = jalankanSel(tb, x, modal).ev.total;
    const s: HasilSel = {
      nama: `KE k${k} W${w} ${kode} $${modal}`, k, w, exit: kode, modal, ev: e,
      konsentrasiPct: konsentrasi(trades), tokenUnik: new Set(titik.map((t) => t.tokenId)).size,
      sinyalPerHari: r2(titik.length / Math.max(1, hariRentang)),
      kontrolAcak: { rata: ka.rata, menangDari: ka.menangDari }, kontrolK1: r2(k1), kontrolBukanKlan: r2(bk),
    };
    sel.push(s);
    console.log(`${e.lolos ? "✅" : "—"} ${s.nama} | n ${e.n}/${e.nSinyal} menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} tetangga [${e.tetangga.map(f1).join(" ")}] | konsentrasi ${s.konsentrasiPct}% token ${s.tokenUnik} sinyal/hari ${s.sinyalPerHari} | acak ${f1(ka.rata)} (menang ${ka.menangDari}/${N_SEED}) k1 ${f1(k1)} bukanKlan ${f1(bk)} | stres ${f1(e.totalStres)} | ${e.kenapa}`);
  }
}
hasil.sel = sel.map((s) => ({ ...s, ev: { n: s.ev.n, nSinyal: s.ev.nSinyal, menang: r2(s.ev.menang), total: r2(s.ev.total), tanpaTerbaik: r2(s.ev.tanpaTerbaik), paruh1: r2(s.ev.paruh1.tanpaTerbaik), paruh2: r2(s.ev.paruh2.tanpaTerbaik), tetangga: s.ev.tetangga.map(r2), hariTerbesarPct: r2(s.ev.hariTerbesarPct), totalStres: r2(s.ev.totalStres), lolos: s.ev.lolos, lolosStres: s.ev.lolosStres, kenapa: s.ev.kenapa, nTanpaQuote: s.ev.nTanpaQuote, nDataHilang: s.ev.nDataHilang, nUnresolved: s.ev.nUnresolved } }));
hasil.beliBersama = belibersama;

// ── 9c. token baru (<6 j) yang mayoritas anggota ambil ──
const baru: unknown[] = [];
for (const c of konfluensi(pantau, 2, 180)) {
  if ((c.umurJam ?? 99) >= 6) continue;
  const pctA = (100 * c.urutan.length) / klanTarget.anggota.size;
  if (pctA < 10) continue;
  const lahir = c.tok.lahir;
  const orangDalam = lahir ? c.urutan.filter((u) => u.ts - lahir <= 60e3).map((u) => u.handle) : [];
  baru.push({ chain: c.chain, ca: c.ca, symbol: c.tok.symbol, umurJamSaatPicu: r2(c.umurJam ?? NaN), nAnggota: c.urutan.length, pctAnggota: r2(pctA), orangDalam, tPicu: c.tPicu });
}
hasil.tokenBaru = baru;
console.log(`\n-- TOKEN BARU (<6 j) diambil ≥2 anggota: ${baru.length} | ditandai orang dalam (beli ≤60 dtk sesudah lahir): ${baru.filter((b) => (b as { orangDalam: string[] }).orangDalam.length > 0).length}`);

// ── 9d. posisi sekarang ──
const posKini = posisiSekarang();
hasil.posisiSekarang = posKini;
console.log(`\n-- POSISI SEKARANG (≥2 anggota masih pegang, mcap kini ≤3× masuk): ${posKini.length}`);
for (const p of posKini.slice(0, 20)) console.log(`  $${p.symbol ?? "?"} ${p.chain} | pegang ${p.pemegang.length} (${p.pemegang.slice(0, 5).join(", ")}) keluar ${p.keluar.length} | masuk MC ${usd(p.mcapMasukMedian)} kini ${usd(p.mcapKini)} (${p.kali ?? "?"}×) | umur ${p.umurJam ? p.umurJam.toFixed(0) : "?"} j | ${p.ca}`);

// ── 9e. side wallet ──
const tape = muatTape();
const { kandidat, infrastruktur } = cariSideWallet(tape);
const keluar = sideKeluar(tape, kandidat);
hasil.sideWallet = { kandidat: kandidat.slice(0, 60), nInfrastrukturDibuang: infrastruktur.length, keluar: { n: keluar.n, median30: r2(med(keluar.d30)), median60: r2(med(keluar.d60)), acak30: keluar.acak30, acak60: keluar.acak60, vonis: keluar.n < 10 ? "belum bernilai, n terlalu kecil" : null } };
console.log(`\n-- SIDE WALLET: kandidat ${kandidat.length} (infrastruktur bersama dibuang: ${infrastruktur.length})`);
for (const c of kandidat.slice(0, 15)) console.log(`  @${c.handle} ${c.utama.slice(0, 10)}… ↔ ${c.side.slice(0, 12)}… | ${c.tokenBersama.length} token bersama | skor ${c.skor}`);
console.log(`  "side wallet keluar": ${keluar.n} kejadian | harga +30 mnt med ${r2(med(keluar.d30))}× (acak ${keluar.acak30}×) | +60 mnt med ${r2(med(keluar.d60))}× (acak ${keluar.acak60}×)${keluar.n < 10 ? "  ← n terlalu kecil, belum bernilai" : ""}`);

// ── 9f. simpan ──
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 2));
console.log(`\nDitulis: ${OUT}.json`);
const lolos = sel.filter((s) => s.ev.lolos && s.ev.lolosStres && s.ev.total > s.kontrolAcak.rata && s.ev.total > s.kontrolK1 && s.ev.total > s.kontrolBukanKlan);
console.log(`SEL LOLOS PENUH (evaluasi + stres + 3 kontrol): ${lolos.length}${lolos.length ? " → " + lolos.map((s) => s.nama).join(", ") : ""}`);
