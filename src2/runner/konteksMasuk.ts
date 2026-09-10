// KONTEKS ENTRY SCORE (10 Sep 2026, rencana cari-runner §2). Dua lapis:
//   • susunKonteks() MURNI: dari bahan mentah (gmgn_json/security_json/holders_json yang sudah diparse, ring gmgn_hist,
//     sinyal 2 jam, walletQ, profil wallet, caller, deret snapshot 24 jam) → KonteksMasuk. Dipakai bot & backtest.
//   • muatKonteksMasuk() DB SAJA (tanpa RPC): membaca tokens/sinyal/kol_alert/caller_ca/caller_stat/wallet_profil/mikro_wallet,
//     memelihara kv gmgn_hist_<id> (ring 12 titik, ditulis hanya bila gmgn_json berubah) supaya "smart money kembali" terukur.
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import type { TokenRow } from "../db/repos.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { kualitasWalletToken } from "../belajar/walletKonfirmasi.js";
import { alasanScamTransferIn, ringkasDariGmgnJson } from "../keputusan/scamTransferIn.js";
import { sumberThesisTerbaru } from "../belajar/thesisKol.js";
import { deretHarga, type BarisSnap, type DeretToken, type MetrikRunner } from "./metrik.js";
import { aliranBerurut, EARLY_KOSONG, KONTEKS_KOSONG, pernahLariDariSnap, rangeHarga, type GmgnHistTitik, type KeamananMasuk, type KonteksMasuk } from "./skorMasuk.js";

// BUKTI EARLY (10 Sep 2026 sore): satu baris per pembeli berkualitas / penyebutan thesis, dipakai jalur EARLY (skorMasuk.jalurMasuk)
// dan konfirmasi "pembeli berkualitas naik" untuk komponen tekanan. jenis: profil:A | profil:B | fomo:resmi | fomo:2bukti |
// fomo:tx | rh_tape | inti | thesis. Bot: muatBuktiEarly() DB saja; backtest: dari dump (early/thesis per token).
export interface BuktiEarly { ts: number; jenis: string; siapa: string | null }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
/** Rasio GMGN (0..1) → persen; nilai > 1 dianggap sudah persen. */
const pctDariRasio = (v: unknown): number | null => { const n = num(v); return n === null ? null : n <= 1 ? n * 100 : n; };
const bool = (v: unknown): boolean | null => (v === true || v === 1 ? true : v === false || v === 0 ? false : null);

export function bacaJson(s: string | null | undefined): Record<string, unknown> | null {
  if (!s) return null;
  try { const v = JSON.parse(s); return v && typeof v === "object" ? (v as Record<string, unknown>) : null; } catch { return null; }
}

/** Keamanan/distribusi dari security_json (persen) + gmgn_json (rasio). security_json diutamakan bila ada. */
export function keamananDari(sec: Record<string, unknown> | null, gmgn: Record<string, unknown> | null): KeamananMasuk {
  const k: KeamananMasuk = {
    adaData: false,
    honeypot: bool(sec?.isHoneypot) ?? bool(gmgn?.isHoneypot),
    pajakBeliPct: num(sec?.buyTaxPct) ?? pctDariRasio(gmgn?.buyTax),
    pajakJualPct: num(sec?.sellTaxPct) ?? pctDariRasio(gmgn?.sellTax),
    top10Pct: num(sec?.top10HolderPct) ?? pctDariRasio(gmgn?.top10HolderRate),
    bundlerPct: pctDariRasio(gmgn?.bundlerRate),
    devPct: num(sec?.creatorPct) ?? pctDariRasio(gmgn?.devTeamHoldRate),
    sniperPct: pctDariRasio(gmgn?.sniperRate),
    freshPct: pctDariRasio(gmgn?.freshWalletRate),
    lpLockedPct: num(sec?.lpLockedPct) ?? (gmgn ? (pctDariRasio(gmgn.lockPercent) ?? 0) + (pctDariRasio(gmgn.burnRatio) ?? 0) : null),
    scamTransferIn: alasanScamTransferIn(ringkasDariGmgnJson(gmgn)),
  };
  k.adaData = k.honeypot !== null || k.top10Pct !== null || k.bundlerPct !== null || k.devPct !== null;
  return k;
}

export function smartDariGmgn(g: Record<string, unknown> | null): { smart: number | null; kol: number | null } {
  if (!g) return { smart: null, kol: null };
  return { smart: num(g.smartDegenCount) ?? num(g.smartWallets), kol: num(g.kolCount) ?? num(g.renownedCount) };
}

export interface BahanKonteks {
  chain: string;
  umurMenit: number | null;
  mcap: number | null;
  status: string | null;
  gmgn: Record<string, unknown> | null;
  sec: Record<string, unknown> | null;
  hist: GmgnHistTitik[]; // ring gmgn_hist (lama → baru), boleh kosong
  sinyal2j: Array<{ pada: number; sumber: string }>; // sinyal token 2 jam terakhir (tanpa runner-watch sendiri)
  kol2j: Array<{ pada: number; handle: string | null; arah: string }>;
  walletQ: { skor: number | null; dataCukup: boolean; nRunnerHit: number; catatan: string } | null;
  profil: { adaTabel: boolean; tierA: number; tierB: number; tierX: number } | null;
  caller: Array<{ lari: number | null; hitRate: number | null }>;
  snapPanjang: BarisSnap[]; // snapshot ≤ 24 jam sebelum ts (harga/mcap/liq) untuk ATH, liq24, pernah lari
  liqMasukWatch: number | null;
  /** Bukti EARLY sampai ts (boleh kosong); undefined = pemanggil lama (tanpa bukti). */
  early?: BuktiEarly[];
  /** walletQ ≥ 15 mnt lalu (riwayat kv rw_wq_<id>) untuk konfirmasi "walletQ naik". */
  walletQLalu?: number | null;
}

/** MURNI: ringkas bukti EARLY menjadi KonteksMasuk.early. thesis dihitung hanya bila ≤ jendelaThesisJam sebelum ts. */
export function susunEarly(bukti: BuktiEarly[] | undefined, ts: number, walletQLalu: number | null = null, jendelaThesisJam = 2): KonteksMasuk["early"] {
  const e = EARLY_KOSONG();
  e.walletQLalu = walletQLalu;
  if (!bukti || bukti.length === 0) return e;
  const profil = new Set<string>(), inti = new Set<string>();
  let nBaru = 0, nLama = 0;
  for (const b of bukti) {
    if (b.ts > ts) continue;
    if (b.jenis === "thesis") { if (ts - b.ts <= jendelaThesisJam * 3600e3) e.diThesis = true; continue; }
    const siapa = (b.siapa ?? `${b.jenis}:${b.ts}`).toLowerCase();
    if (b.jenis.startsWith("profil:")) profil.add(siapa); else inti.add(siapa);
    if (ts - b.ts <= 15 * 60_000) nBaru++; else nLama++;
  }
  e.pembeliTierAB = profil.size; e.traderInti = inti.size;
  if (profil.size) e.alasan.push(`${profil.size} pembeli profil A/B`);
  if (inti.size) e.alasan.push(`${inti.size} trader inti/fomo/rh_tape`);
  if (e.diThesis) e.alasan.push("CA di thesis/alpha ≤ 2 jam");
  e.pembeliBerkualitasNaik = nBaru + nLama === 0 ? null : nBaru > 0;
  return e;
}

/** MURNI: susun KonteksMasuk dari bahan + deret 60 mnt + metrik. */
export function susunKonteks(b: BahanKonteks, deret: DeretToken, m: MetrikRunner, ts: number): KonteksMasuk {
  const k = KONTEKS_KOSONG(ts, b.chain);
  k.umurMenit = b.umurMenit; k.mcap = b.mcap; k.rugged = b.status === "RUGGED";
  k.keamanan = keamananDari(b.sec, b.gmgn);
  const s = smartDariGmgn(b.gmgn);
  const hist = [...b.hist].sort((x, y) => x.ts - y.ts);
  const lalu = (ambil: (h: GmgnHistTitik) => number | null): number | null => {
    const target = ts - 60 * 60_000;
    let best: GmgnHistTitik | null = null;
    for (const h of hist) if (h.ts <= target + 15 * 60_000 && ambil(h) !== null && (!best || Math.abs(h.ts - target) < Math.abs(best.ts - target))) best = h;
    if (best && Math.abs(best.ts - target) <= 90 * 60_000) return ambil(best);
    const tertua = hist.find((h) => ambil(h) !== null && ts - h.ts >= 30 * 60_000);
    return tertua ? ambil(tertua) : null;
  };
  k.smart = { kini: s.smart, lalu1j: lalu((h) => h.smart), kolKini: s.kol, kolLalu1j: lalu((h) => h.kol), hist };
  const sumber = new Set<string>();
  for (const x of b.sinyal2j) { const d = x.sumber.split(":")[0]!; if (d !== "runner-watch") sumber.add(d); }
  const beli = b.kol2j.filter((x) => x.arah === "beli"); const jual = b.kol2j.filter((x) => x.arah === "jual");
  if (beli.length) sumber.add("kol_alert");
  k.sinyal2j = { nSumber: sumber.size, sumber: [...sumber], nCallerBeli: new Set(beli.map((x) => x.handle ?? "?")).size, nCallerJual: new Set(jual.map((x) => x.handle ?? "?")).size };
  if (b.walletQ) k.walletQ = b.walletQ;
  const hitRates = b.caller.map((c) => c.hitRate).filter((v): v is number => v !== null);
  const nLari = b.caller.filter((c) => (c.lari ?? 0) >= 2).length;
  const snapUrut = [...b.snapPanjang].filter((x) => x.ts <= ts).sort((x, y) => x.ts - y.ts);
  const pernahLari = nLari >= 1 || pernahLariDariSnap(snapUrut, ts, 2) || pernahLariDariSnap(deret.snap, ts, 2);
  k.memori = {
    adaData: !!(b.profil?.adaTabel) || b.caller.length > 0 || snapUrut.length >= 8,
    adaProfil: !!(b.profil?.adaTabel), pembeliTierA: b.profil?.tierA ?? 0, pembeliTierB: b.profil?.tierB ?? 0, pembeliTierX: b.profil?.tierX ?? 0,
    callerHitRateMaks: hitRates.length ? Math.max(...hitRates) : null, nCaller: b.caller.length, tokenPernahLari: pernahLari, nLari,
  };
  // ATH & drawdown (snapshot 24 jam ∪ deret) + puncak 6 jam
  let hargaAth: number | null = null, athPada: number | null = null, mcapAth: number | null = null, liqMaks: number | null = null;
  for (const x of snapUrut) {
    if (x.harga !== null && x.harga > 0 && (hargaAth === null || x.harga > hargaAth)) { hargaAth = x.harga; athPada = x.ts; }
    if (x.liq !== null && x.liq > 0 && ts - x.ts <= 24 * 3600e3) liqMaks = liqMaks === null ? x.liq : Math.max(liqMaks, x.liq);
  }
  for (const x of deret.mikro) if (x.ts <= ts && x.liq !== null && x.liq > 0) liqMaks = liqMaks === null ? x.liq : Math.max(liqMaks, x.liq);
  const titik = deretHarga(deret, ts);
  for (const x of titik) if (hargaAth === null || x.harga > hargaAth) { hargaAth = x.harga; athPada = x.ts; }
  const gm = num(b.gmgn?.historyHighestMcap);
  if (gm !== null && gm > 0 && gm < 1e9) mcapAth = gm;
  let puncak6: number | null = null;
  const sejak6 = ts - 6 * 3600e3;
  for (const x of snapUrut) if (x.ts >= sejak6 && x.harga !== null && x.harga > 0) puncak6 = puncak6 === null ? x.harga : Math.max(puncak6, x.harga);
  for (const x of titik) if (x.ts >= sejak6) puncak6 = puncak6 === null ? x.harga : Math.max(puncak6, x.harga);
  const harga = m.harga;
  k.ath = {
    hargaAth, athPada, mcapAth,
    drawdownAthPct: harga !== null && hargaAth !== null && hargaAth > 0 ? (1 - harga / hargaAth) * 100 : null,
    puncak6j: puncak6, drawdown6jPct: harga !== null && puncak6 !== null && puncak6 > 0 ? (1 - harga / puncak6) * 100 : null,
  };
  k.liq24 = { maks24j: liqMaks, liqMasukWatch: b.liqMasukWatch };
  k.aliran = aliranBerurut(deret, ts);
  k.range30Pct = rangeHarga(deret, ts, 30);
  k.early = susunEarly(b.early, ts, b.walletQLalu ?? null);
  return k;
}

// ---------------------------------------------------------------------------------------------
// SISI DB
// ---------------------------------------------------------------------------------------------
let adaWalletProfil: boolean | null = null;
function tabelAda(nama: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
}
function hashTeks(s: string): string {
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Ring gmgn_hist_<id> (12 titik): tulis titik baru hanya bila gmgn_json berubah. Kembalikan ring (lama → baru). */
export function peliharaGmgnHist(token: TokenRow, ts: number, tulis: boolean): GmgnHistTitik[] {
  const kunci = `gmgn_hist_${token.id}`;
  const ring = kvGetJson<GmgnHistTitik[]>(kunci, []);
  const g = bacaJson(token.gmgn_json);
  if (!g || !tulis) return ring;
  const h = hashTeks(token.gmgn_json ?? "");
  const akhir = ring[ring.length - 1];
  if (akhir && akhir.h === h) return ring;
  const s = smartDariGmgn(g);
  const baru = [...ring, { ts, smart: s.smart, kol: s.kol, holders: token.holder_count, top10Pct: pctDariRasio(g.top10HolderRate), h }].slice(-12);
  kvSetJson(kunci, baru);
  return baru;
}

function profilPembeli(token: TokenRow, ts: number): BahanKonteks["profil"] {
  if (adaWalletProfil === null) adaWalletProfil = tabelAda("wallet_profil");
  if (!adaWalletProfil) return null;
  const db = getDb();
  const alamat = new Set<string>();
  const holders = bacaJsonArray(token.holders_json);
  for (const h of holders) { const a = (h as { address?: string }).address; if (typeof a === "string") alamat.add(a.toLowerCase()); }
  try {
    for (const r of db.prepare("SELECT wallet FROM mikro_wallet WHERE token_id = ? AND n_beli > 0 AND last_ts > ?").all(token.id, ts - 6 * 3600e3) as Array<{ wallet: string }>) alamat.add(r.wallet.toLowerCase());
  } catch { /* tabel mikro_wallet belum ada */ }
  const out = { adaTabel: true, tierA: 0, tierB: 0, tierX: 0 };
  if (alamat.size === 0) return out;
  const q = db.prepare("SELECT tier FROM wallet_profil WHERE chain = ? AND lower(wallet) = ?");
  for (const a of alamat) {
    const r = q.get(token.chain, a) as { tier: string | null } | undefined;
    if (!r?.tier) continue;
    if (r.tier === "A") out.tierA++; else if (r.tier === "B") out.tierB++; else if (r.tier === "X") out.tierX++;
  }
  return out;
}
function bacaJsonArray(s: string | null): unknown[] {
  try { const v = JSON.parse(s ?? "null"); return Array.isArray(v) ? v : []; } catch { return []; }
}

// ---- bukti EARLY (DB saja). Cache per tick: wallet fomo terpercaya per chain & himpunan CA thesis 2 jam (60 dtk).
const cacheFomo = new Map<string, { pada: number; wallet: Map<string, string> }>();
let cacheThesis: { pada: number; set: Set<string> } | null = null;
function walletFomoPeta(chain: string, now: number): Map<string, string> {
  const c = cacheFomo.get(chain);
  if (c && now - c.pada < 60_000) return c.wallet;
  const peta = new Map<string, string>();
  try { for (const r of walletFomoTerpercaya(chain, 0)) peta.set(r.wallet.toLowerCase(), r.handle); } catch { /* tabel/config belum ada */ }
  cacheFomo.set(chain, { pada: now, wallet: peta });
  return peta;
}
function caThesisTerbaru(now: number): Set<string> {
  if (cacheThesis && now - cacheThesis.pada < 60_000) return cacheThesis.set;
  const set = new Set<string>();
  try { for (const s of sumberThesisTerbaru(2, undefined, now)) set.add(s.ca.toLowerCase()); } catch { /* tabel thesis belum ada */ }
  cacheThesis = { pada: now, set };
  return set;
}
/** Bukti EARLY satu token sampai ts (DB saja): mikro_wallet × wallet_profil A/B, mikro_wallet × fomo_wallet terpercaya,
 *  fomo_wallet_tx, rh_tape handle beli, kol_alert beli oleh trader inti, CA di sumberThesisTerbaru(2 jam). */
export function muatBuktiEarly(token: TokenRow, ts: number): BuktiEarly[] {
  const db = getDb();
  const ca = token.address.toLowerCase();
  const out: BuktiEarly[] = [];
  const aman = (fn: () => void) => { try { fn(); } catch { /* tabel belum ada */ } };
  if (adaWalletProfil === null) adaWalletProfil = tabelAda("wallet_profil");
  const fomo = walletFomoPeta(token.chain, ts);
  aman(() => {
    const qP = adaWalletProfil ? db.prepare("SELECT tier FROM wallet_profil WHERE chain = ? AND lower(wallet) = ? AND tier IN ('A','B')") : null;
    for (const r of db.prepare("SELECT wallet, first_ts FROM mikro_wallet WHERE token_id = ? AND n_beli > 0 AND COALESCE(first_ts, 0) <= ?").all(token.id, ts) as Array<{ wallet: string; first_ts: number | null }>) {
      const w = r.wallet.toLowerCase(); const t0 = r.first_ts ?? ts;
      const p = qP ? (qP.get(token.chain, w) as { tier: string } | undefined) : undefined;
      if (p) out.push({ ts: t0, jenis: `profil:${p.tier}`, siapa: w });
      const h = fomo.get(w);
      if (h) out.push({ ts: t0, jenis: "fomo:resmi", siapa: h });
    }
  });
  aman(() => { for (const r of db.prepare("SELECT ts, handle, wallet FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = ? AND ts <= ?").all(token.chain, ca, ts) as Array<{ ts: number; handle: string | null; wallet: string }>) out.push({ ts: r.ts, jenis: "fomo:tx", siapa: r.handle ?? r.wallet }); });
  aman(() => { for (const r of db.prepare("SELECT ts_ms, handle FROM rh_tape WHERE lower(token) = ? AND side = 'buy' AND COALESCE(is_stock, 0) = 0 AND ts_ms <= ? AND handle IS NOT NULL").all(ca, ts) as Array<{ ts_ms: number; handle: string }>) out.push({ ts: r.ts_ms, jenis: "rh_tape", siapa: r.handle }); });
  aman(() => {
    const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
    if (inti.size === 0) return;
    for (const r of db.prepare("SELECT pada, handle FROM kol_alert WHERE ca = ? AND arah = 'beli' AND pada <= ? AND handle IS NOT NULL").all(ca, ts) as Array<{ pada: number; handle: string }>) if (inti.has(r.handle.toLowerCase())) out.push({ ts: r.pada, jenis: "inti", siapa: r.handle });
  });
  if (caThesisTerbaru(ts).has(ca)) out.push({ ts, jenis: "thesis", siapa: null });
  return out;
}
/** Riwayat walletQ (kv rw_wq_<id>, ≤ 6 titik): kembalikan nilai ≥ 15 mnt lalu; tulis titik kini bila `tulis`. */
function walletQLaluDariKv(tokenId: number, ts: number, skor: number | null, tulis: boolean): number | null {
  const kunci = `rw_wq_${tokenId}`;
  const ring = kvGetJson<Array<{ ts: number; skor: number }>>(kunci, []);
  let lalu: number | null = null;
  for (const r of ring) if (ts - r.ts >= 15 * 60_000 && ts - r.ts <= 60 * 60_000) lalu = r.skor;
  if (tulis && skor !== null && (ring.length === 0 || ts - ring[ring.length - 1]!.ts >= 5 * 60_000)) kvSetJson(kunci, [...ring, { ts, skor }].slice(-6));
  return lalu;
}

/** Snapshot ≤ 24 jam (harga/mcap/liq/holder) — untuk ATH, liq bertahan, pernah lari. */
export function muatSnapPanjang(tokenId: number, ts: number, jam = 24): BarisSnap[] {
  return (getDb().prepare("SELECT ts, price_usd, liquidity_usd, holder_count, vol1h_usd, buys1h, sells1h FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, ts - jam * 3600e3, ts) as Array<{ ts: number; price_usd: number | null; liquidity_usd: number | null; holder_count: number | null; vol1h_usd: number | null; buys1h: number | null; sells1h: number | null }>)
    .map((r) => ({ ts: r.ts, harga: r.price_usd, liq: r.liquidity_usd, holders: r.holder_count, vol1h: r.vol1h_usd, buys1h: r.buys1h, sells1h: r.sells1h }));
}

/** DB saja. `tulisHist` = pelihara ring gmgn_hist (bot: true; pembaca dashboard: false). */
export function muatKonteksMasuk(token: TokenRow, deret: DeretToken, m: MetrikRunner, ts: number, opsi: { liqMasukWatch?: number | null; tulisHist?: boolean; snapPanjang?: BarisSnap[] } = {}): KonteksMasuk {
  const db = getDb();
  const ca = token.address.toLowerCase();
  const sinyal2j = db.prepare("SELECT pada, sumber FROM sinyal WHERE token_id = ? AND pada > ? AND pada <= ?").all(token.id, ts - 2 * 3600e3, ts) as Array<{ pada: number; sumber: string }>;
  const kol2j = db.prepare("SELECT pada, handle, arah FROM kol_alert WHERE ca = ? AND pada > ? AND pada <= ?").all(ca, ts - 2 * 3600e3, ts) as Array<{ pada: number; handle: string | null; arah: string }>;
  const caller = db.prepare("SELECT c.lari, s.hit_rate FROM caller_ca c LEFT JOIN caller_stat s ON s.caller = c.caller WHERE (c.token_id = ? OR c.ca = ?) AND c.pertama_pada <= ?").all(token.id, ca, ts) as Array<{ lari: number | null; hit_rate: number | null }>;
  const wq = kualitasWalletToken(token.id, ts);
  const lahir = token.pair_created_at ?? token.first_seen_at;
  const bahan: BahanKonteks = {
    chain: token.chain, umurMenit: lahir ? (ts - lahir) / 60_000 : null, mcap: token.mcap_usd, status: token.status,
    gmgn: bacaJson(token.gmgn_json), sec: bacaJson(token.security_json),
    hist: peliharaGmgnHist(token, ts, opsi.tulisHist ?? false),
    sinyal2j, kol2j,
    walletQ: { skor: wq.skor, dataCukup: wq.dataCukup, nRunnerHit: wq.walletDikenal.filter((w) => w.nRunner > 0).length, catatan: wq.catatan.join("; ") },
    profil: profilPembeli(token, ts),
    caller: caller.map((c) => ({ lari: c.lari, hitRate: c.hit_rate })),
    snapPanjang: opsi.snapPanjang ?? muatSnapPanjang(token.id, ts),
    liqMasukWatch: opsi.liqMasukWatch ?? null,
    early: muatBuktiEarly(token, ts),
    walletQLalu: walletQLaluDariKv(token.id, ts, wq.skor, opsi.tulisHist ?? false),
  };
  return susunKonteks(bahan, deret, m, ts);
}
