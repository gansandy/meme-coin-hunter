// ============================================================================
// BACKTEST BD — ALUR MEMEBADI DIKODEKAN APA ADANYA (18 Sep 2026).
//
// Pra-registrasi (ditulis SEBELUM angka apa pun dilihat): `docs/riset/RANCANGAN-BD.md`.
// Ambang beku: `src2/keputusan/aturanVersi.ts` → BD-2 (`BD_DIP2TAHAP`). Aturan murni yang diuji di sini SAMA
// PERSIS dengan yang dipakai produksi: diimpor dari `src2/belajar/bd.ts` (gerbangBd, hitungDip, volMasihHidup,
// evaluasiDuaTahap, isiTerpenuhi, volIntervalDari) — tidak ada versi kedua yang bisa menyimpang diam-diam.
//
// PENGAKUAN BIAS YANG TIDAK BOLEH DIHAPUS: 14 token kronologi §4 dokumen studi SUDAH dilihat saat ambang BD-2
// dikarang, jadi hasil di bawah adalah **EKSPLORASI DESAIN**, bukan validasi out-of-sample. Evaluasi yang sah
// hanya dari baris `observasi_ledger` varian BD yang dicatat SESUDAH waktu pembekuan BD-2.
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-bd.ts
//   opsi: --jeda 45 --seed 200 --out docs/riset/hasil-bd --maksToken 0 (0 = semua)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { bukaDb, evaluasi, f1, FEE_DEFAULT, type Evaluasi, type Exit, type Fee, type Trade } from "./lib-bt.js";
import { replayDuaCabang, ringkasPortofolio, jsonDuaCabang, type SinyalPortofolio } from "./lib-portofolio.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup } from "../keputusan/support.js";
import {
  evaluasiDuaTahap, gerbangBd, hitungDip, isiTerpenuhi, volIntervalDari, volMasihHidup,
  type BacaanBd, type HasilGerbang, type ParamBd, type SumberKandidat,
} from "../belajar/bd.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const OUT = argS("out", "docs/riset/hasil-bd");
const JEDA_DTK = argN("jeda", 45);
const N_SEED = argN("seed", 200);
const MAKS_TOKEN = argN("maksToken", 0);
const KINI = argN("kini", (db.prepare("SELECT MAX(ts) m FROM token_snapshots").get() as { m: number }).m);
const HARI = 15;
const ISO = (ms: number): string => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// ═══════════════════════════ ambang BD-2 (pra-registrasi; TIDAK disetel ulang sesudah hasil) ═══════════════════════════
const P: ParamBd = {
  chains: ["solana"], umurMaksJam: 72,
  mcapMinUsd: 40_000, mcapMaksUsd: 500_000,
  liqHardUsd: 10_000, liqSoftUsd: 20_000, liqMcMinPct: 3, top10WarnPct: 30,
  churnSwapPerHolderJam: 5, churnVolMcKali: 10, rugSkorMaks: 60,
  xSebutMinAkun: 3, xSebutJendelaJam: 72,
  dipMinPct: 50, dipMaksPct: 80, vol1jHidupPct: 25,
  pantulPct: 3, jebolPct: 3, konfirmasiBar: 2, konfirmasiBarMenit: 5, konfirmasiBaselineMenit: 60,
  sentuhKadaluarsaJam: 6, ttlDetik: 120, isiMaksDiAtasPemicuPct: 1,
  supportMinSkor: 40, supportTolPct: 2, barJam: 6,
  tpKali: 2, tpPorsi: 0.75, moonbagTrailPct: 40, clPct: 50, clBacaan: 2,
  churnExitVolMcKali: 20, liqDitarikPct: 50, horizonHari: 7,
  modalUsd: 38, maksPosisiTerbuka: 1, dedupJam: 6,
  maksKandidatBaruPerTick: 25, maksEvalPerTick: 60, maksAktif: 400, maksKartuPerJam: 6,
  versiAturan: "BD-2",
};
const GAP_MAKS_MS = 180e3;
const TTL_MASUK_MS = P.ttlDetik * 1000;
const HORIZON_MS = P.horizonHari * 86400e3;
/** Lengan pembanding BEKU `pw` (ENTRY YANG SAMA): TP +50 jual 50 %, trailing 30, time stop KERAS 6 jam, CL −50 %. */
const EXIT_PW: Exit = { sl: 50, tp1: 50, porsi: 0.5, trail: 30, ts: 360, timeStopMode: "keras" };
/** Support hanya dihitung ulang tiap interval ini (biaya CPU); tidak mengubah aturan, hanya kekasaran pemindaian. */
const SUPPORT_TIAP_MS = 15 * 60e3;

// ═══════════════════════════ model biaya per pita likuiditas (kurva-quote.md §2) ═══════════════════════════
// Klaim "1–2 %" dokumen studi DITOLAK: quote Solana nyata pada likuiditas $17–37k (pita semesta BD) rugi
// roundtrip 5,12–9,78 %. Angka di bawah = rugi roundtrip QUOTE (belum termasuk $0,207 biaya tetap per tx).
const PITA_BIAYA: Array<{ maks: number; roundtripPct: number; dasar: string }> = [
  { maks: 15_000, roundtripPct: 7.15, dasar: "ekstrapolasi konservatif (tidak ada pengukuran $1k–$17k)" },
  { maks: 50_000, roundtripPct: 7.15, dasar: "median SOURCE 9,78 / LinkedInu 5,30 / ETAC 9,17 / SALAMI 5,12" },
  { maks: 500_000, roundtripPct: 1.62, dasar: "median lockinu 2,16 / ELON 1,07" },
  { maks: Infinity, roundtripPct: 0.53, dasar: "PAID $2,55 jt" },
];
function feePita(liq: number | null): Fee {
  const l = liq ?? 0;
  const pita = PITA_BIAYA.find((x) => l < x.maks) ?? PITA_BIAYA[PITA_BIAYA.length - 1]!;
  // seluruh rugi quote dilipat ke `pct` per kaki (slip 0) supaya total roundtrip = angka terukur.
  return { pct: pita.roundtripPct / 200, tetap: 0.207, slip: 0 };
}

// ═══════════════════════════ data ═══════════════════════════
interface SnapB { ts: number; p: number; liq: number | null; mcap: number | null; hold: number | null; vol24: number | null; vol1h: number | null }
interface TokB { id: number; chain: string; ca: string; symbol: string | null; lahir: number; sumber: SumberKandidat[] }

const punyaKolom = (tabel: string, kolom: string): boolean =>
  (db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name: string }>).some((k) => k.name === kolom);
const ADA_VOL1H = punyaKolom("token_snapshots", "vol1h_usd");
const adaTabel = (n: string): boolean => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);

const cacheJalur = new Map<number, SnapB[]>();
function jalur(tokenId: number): SnapB[] {
  let s = cacheJalur.get(tokenId);
  if (!s) {
    s = db.prepare(
      `SELECT ts, price_usd p, liquidity_usd liq, mcap_usd mcap, holder_count hold, vol24h_usd vol24,
              ${ADA_VOL1H ? "vol1h_usd vol1h" : "NULL vol1h"}
         FROM token_snapshots WHERE token_id = ? AND price_usd > 0 ORDER BY ts`,
    ).all(tokenId) as SnapB[];
    if (cacheJalur.size > 600) cacheJalur.clear();
    cacheJalur.set(tokenId, s);
  }
  return s;
}
const idxSampai = (s: Array<{ ts: number }>, t: number): number => {
  let lo = 0, hi = s.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
};
const idxDari = (s: Array<{ ts: number }>, t: number): number => { const i = idxSampai(s, t - 1); return i + 1 < s.length ? i + 1 : -1; };

const cacheRug = new Map<number, Array<{ pada: number; skor: number; keras: boolean; komponen: Array<{ ciri: string; poin: number }> }>>();
function rugDeret(tokenId: number): Array<{ pada: number; skor: number; keras: boolean; komponen: Array<{ ciri: string; poin: number }> }> {
  let r = cacheRug.get(tokenId);
  if (!r) {
    const rows = adaTabel("skor_rug")
      ? db.prepare("SELECT pada, skor, keras, komponen_json FROM skor_rug WHERE token_id = ? ORDER BY pada").all(tokenId) as Array<{ pada: number; skor: number; keras: number; komponen_json: string | null }>
      : [];
    r = rows.map((x) => {
      let komponen: Array<{ ciri: string; poin: number }> = [];
      try { const v = JSON.parse(x.komponen_json ?? "[]"); if (Array.isArray(v)) komponen = v as Array<{ ciri: string; poin: number }>; } catch { /* komponen rusak = kosong */ }
      return { pada: x.pada, skor: x.skor, keras: x.keras === 1, komponen };
    });
    if (cacheRug.size > 4000) cacheRug.clear();
    cacheRug.set(tokenId, r);
  }
  return r;
}
const rugAsOfBt = (tokenId: number, t: number): { skor: number; keras: boolean; komponen: Array<{ ciri: string; poin: number }> } | null => {
  const d = rugDeret(tokenId);
  let out: (typeof d)[number] | null = null;
  for (const r of d) { if (r.pada <= t) out = r; else break; }
  return out;
};

const cacheTape = new Map<string, TxTapeSup[]>();
function tapeToken(ca: string): TxTapeSup[] {
  const k = ca.toLowerCase();
  let t = cacheTape.get(k);
  if (!t) {
    t = adaTabel("wb_tape")
      ? (db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = ? AND usd > 0 ORDER BY ts_ms LIMIT 8000").all(k) as Array<{ ts: number; wallet: string | null; side: string; usd: number }>)
        .map((r) => ({ ts: r.ts, wallet: r.wallet ?? "?", side: r.side === "sell" ? ("sell" as const) : ("buy" as const), usd: r.usd }))
      : [];
    if (cacheTape.size > 600) cacheTape.clear();
    cacheTape.set(k, t);
  }
  return t;
}

// ═══════════════════════════ 1. semesta ═══════════════════════════
interface HitungSemesta { tokenChain: number; tanpaLahir: number; tanpaSnap: number; lolos: number; perSumber: Record<string, number> }

function bangunSemesta(h: HitungSemesta): TokB[] {
  const peta = new Map<string, Set<SumberKandidat>>();
  const tambah = (ca: string | null | undefined, s: SumberKandidat): void => { if (!ca) return; const k = ca.toLowerCase(); const v = peta.get(k); if (v) v.add(s); else peta.set(k, new Set([s])); };
  const q = <T>(sql: string, ...a: unknown[]): T[] => { try { return db.prepare(sql).all(...(a as never[])) as T[]; } catch { return []; } };
  const dari = KINI - HARI * 86400e3;
  for (const r of q<{ address: string }>("SELECT address FROM tokens WHERE chain='solana' AND first_seen_at >= ?", dari)) tambah(r.address, "baru");
  for (const r of q<{ ca: string }>("SELECT DISTINCT lower(ca) ca FROM kol_alert WHERE arah='beli' AND chain='solana' AND pada >= ?", dari)) tambah(r.ca, "kol");
  // `dex_trending`, `x_sebut`, `badi_pesan` TIDAK ADA di ekspor — dicatat sebagai lubang cakupan, bukan diisi 0 diam-diam.
  for (const [nama, sumber] of [["dex_trending", "trending"], ["x_sebut", "xsebut"], ["badi_pesan", "badi"]] as Array<[string, SumberKandidat]>) {
    if (adaTabel(nama)) {
      if (sumber === "trending") for (const r of q<{ ca: string }>("SELECT DISTINCT lower(ca) ca FROM dex_trending WHERE chain='solana' AND ts >= ?", dari)) tambah(r.ca, "trending");
    }
  }

  const qTok = db.prepare("SELECT id, chain, address, symbol, pair_created_at pca, first_seen_at fsa FROM tokens WHERE chain='solana' AND lower(address) = ? LIMIT 1");
  const out: TokB[] = [];
  for (const [ca, sumber] of peta) {
    const t = qTok.get(ca) as { id: number; chain: string; address: string; symbol: string | null; pca: number | null; fsa: number | null } | undefined;
    if (!t) { h.tokenChain++; continue; }
    const lahir = t.pca ?? t.fsa;
    if (lahir === null) { h.tanpaLahir++; continue; }
    const s = jalur(t.id);
    if (s.length < 16) { h.tanpaSnap++; continue; }
    for (const x of sumber) h.perSumber[x] = (h.perSumber[x] ?? 0) + 1;
    h.lolos++;
    out.push({ id: t.id, chain: "solana", ca: t.address, symbol: t.symbol, lahir, sumber: [...sumber] });
  }
  return out;
}

// ═══════════════════════════ 2. sinyal BD per token (tanpa look-ahead) ═══════════════════════════
export interface SinyalBd {
  tokenId: number; chain: string; ca: string; symbol: string | null; lahir: number;
  sumber: SumberKandidat[];
  /** ts pemicu = saat state VALID tercapai (bukan saat sentuhan). */
  pemicu: number; hargaPemicu: number;
  sentuh: number; hargaSentuh: number;
  dipPct: number; zonaLo: number; zonaSumber: "support" | "lowDip";
  gerbang: HasilGerbang; volSumber: string;
}
/** SEMUA penghitung di sini adalah TOKEN UNIK (satu token dihitung sekali per tahap), bukan langkah pemindaian. */
interface HitungTahap {
  tokenDinilai: number;
  gerbangReject: number; gerbangUnknown: number; gerbangLolos: number;
  rejectPerGerbang: Record<string, number>; unknownPerGerbang: Record<string, number>;
  dipBatal80: number; dipLolos: number; volMati: number; volUnknown: number;
  zonaSupport: number; zonaLowDip: number; tanpaZona: number;
  sentuh: number; valid: number; batal: number; kadaluarsa: number; menungguKonfirmasi: number;
}
const hitungKosong = (): HitungTahap => ({
  tokenDinilai: 0, gerbangReject: 0, gerbangUnknown: 0, gerbangLolos: 0, rejectPerGerbang: {}, unknownPerGerbang: {},
  dipBatal80: 0, dipLolos: 0, volMati: 0, volUnknown: 0, zonaSupport: 0, zonaLowDip: 0, tanpaZona: 0,
  sentuh: 0, valid: 0, batal: 0, kadaluarsa: 0, menungguKonfirmasi: 0,
});

export interface OpsiSinyal {
  /** Lengan sensitivitas: UNKNOWN gerbang wajib diizinkan lewat (mengukur berapa yang hilang karena CAKUPAN). */
  izinkanUnknown?: boolean;
  /** Lengan sensitivitas: likuiditas hard $6k (versi kartu 6 Sep) alih-alih $10k (versi 15 Sep). */
  liqHardUsd?: number;
  /** Kontrol: beli saat SENTUH (tahap 1), tanpa menunggu pantulan +3 %. */
  tanpaDuaTahap?: boolean;
  /** Kontrol: pantulan +3 % dari support TANPA menuntut dip 50–80 %. */
  tanpaSyaratDip?: boolean;
  /** Lengan sensitivitas: konfirmasi volume 5 mnt dimatikan. */
  tanpaKonfirmasiVol?: boolean;
}

function sinyalToken(t: TokB, h: HitungTahap, o: OpsiSinyal): SinyalBd[] {
  const s = jalur(t.id);
  const p: ParamBd = { ...P, liqHardUsd: o.liqHardUsd ?? P.liqHardUsd };
  const out: SinyalBd[] = [];
  const vol1j = volIntervalDari(s, t.lahir, 3_600_000);
  const vol5 = volIntervalDari(s, t.lahir, p.konfirmasiBarMenit * 60e3);
  const deret: BacaanBd[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, vol5m: vol5.nilai[i] ?? null }));
  const hargaAsOf = s.map((r) => ({ ts: r.ts, p: r.p }));
  let dinilai = false, sudahSinyal = false;
  let supportTerakhir = 0, zonaCache: { lo: number; hi: number; sumber: "support" | "lowDip"; skor: number | null } | null = null;
  // Penghitung TOKEN UNIK: satu token hanya boleh menambah satu tahap satu kali, walaupun dipindai ratusan langkah.
  const sekali = new Set<string>();
  const satuKali = (k: keyof HitungTahap, tambah: () => void): void => { if (sekali.has(k)) return; sekali.add(k); tambah(); };

  for (let i = 8; i < s.length && !sudahSinyal; i++) {
    const r = s[i]!;
    if (r.ts - t.lahir > p.umurMaksJam * 3600e3) break;          // semesta: umur ≤ 72 j

    const g = gerbangBd({
      mcapUsd: r.mcap, liqUsd: r.liq, vol24Usd: r.vol24, holder: r.hold,
      swapPerJam: null, top10Pct: null, rug: rugAsOfBt(t.id, r.ts),
    }, p);
    if (!dinilai) {
      dinilai = true; h.tokenDinilai++;
      if (g.vonis === "REJECT") { h.gerbangReject++; for (const b of g.baris) if (b.wajib && b.vonis === "gagal") h.rejectPerGerbang[b.nama] = (h.rejectPerGerbang[b.nama] ?? 0) + 1; }
      else if (g.vonis === "UNKNOWN") { h.gerbangUnknown++; for (const b of g.baris) if (b.wajib && b.vonis === "unknown") h.unknownPerGerbang[b.nama] = (h.unknownPerGerbang[b.nama] ?? 0) + 1; }
      else h.gerbangLolos++;
    }
    if (g.vonis === "REJECT") continue;
    if (g.vonis === "UNKNOWN" && !o.izinkanUnknown) continue;

    // ── Pola 1 ──
    const dip = hitungDip(hargaAsOf, r.ts, p);
    if (!o.tanpaSyaratDip) {
      if (dip.batal) { satuKali("dipBatal80", () => h.dipBatal80++); break; }   // dip > 80 % = BATAL (aturan mereka)
      if (!dip.lolos) continue;
      const vh = volMasihHidup(vol1j.nilai, i, p);
      if (vh.hidup === null) { satuKali("volUnknown", () => h.volUnknown++); continue; }
      if (!vh.hidup) { satuKali("volMati", () => h.volMati++); continue; }
      satuKali("dipLolos", () => h.dipLolos++);
    }

    // ── Pola 2 tahap 1: zona ──
    if (r.ts - supportTerakhir >= SUPPORT_TIAP_MS || zonaCache === null) {
      supportTerakhir = r.ts;
      const bar: BarHarga[] = s.filter((x) => x.ts >= r.ts - p.barJam * 3600e3 && x.ts <= r.ts).map((x) => ({ ts: x.ts, harga: x.p, vol: null }));
      const tape = tapeToken(t.ca).filter((x) => x.ts >= r.ts - p.barJam * 3600e3 && x.ts <= r.ts);
      const sup = deteksiSupport(bar, tape, r.ts, { invalidasiPct: 3 });
      const z = zonaAktif(sup, p.supportMinSkor, p.supportTolPct);
      if (z) { zonaCache = { lo: z.lo, hi: z.hi, sumber: "support", skor: z.skor }; }
      else if (dip.lowSejakAth !== null && dip.lowSejakAth > 0) { zonaCache = { lo: dip.lowSejakAth, hi: dip.lowSejakAth, sumber: "lowDip", skor: null }; }
      else { zonaCache = null; satuKali("tanpaZona", () => h.tanpaZona++); }
    }
    if (!zonaCache) continue;
    if (!(r.p <= zonaCache.hi * (1 + p.supportTolPct / 100))) continue;
    h.sentuh++;
    if (zonaCache.sumber === "support") h.zonaSupport++; else h.zonaLowDip++;

    const dasar = {
      tokenId: t.id, chain: t.chain, ca: t.ca, symbol: t.symbol, lahir: t.lahir, sumber: t.sumber,
      sentuh: r.ts, hargaSentuh: r.p, dipPct: dip.dipPct ?? 0,
      zonaLo: zonaCache.lo, zonaSumber: zonaCache.sumber, gerbang: g, volSumber: vol1j.sumber,
    };
    // ── KONTROL: beli saat sentuh (tanpa dua tahap) ──
    if (o.tanpaDuaTahap) { out.push({ ...dasar, pemicu: r.ts, hargaPemicu: r.p }); sudahSinyal = true; break; }

    // ── Pola 2 tahap 2: tunggu +3 % / −3 % ──
    const dua = evaluasiDuaTahap(r.p, r.ts, o.tanpaKonfirmasiVol ? deret.map((b) => ({ ...b, vol5m: b.vol5m ?? 1 })) : deret, p);
    if (dua.status === "BATAL") { h.batal++; sudahSinyal = true; break; }
    if (dua.status === "KADALUARSA") { h.kadaluarsa++; sudahSinyal = true; break; }
    if (dua.status === "SENTUH") { h.menungguKonfirmasi++; break; }     // data habis / konfirmasi ❔ → tidak ada entry
    h.valid++;
    out.push({ ...dasar, pemicu: dua.ts!, hargaPemicu: dua.harga! });
    sudahSinyal = true;
  }
  return out;
}

// ═══════════════════════════ 3. mesin exit BD (aturan MEREKA) ═══════════════════════════
/** Ambang exit yang boleh digeser — dipakai HANYA untuk membangun exit TETANGGA (uji kekokohan `evaluasi`). */
interface AmbangExitBd { tpKali: number; tpPorsi: number; moonbagTrailPct: number; clPct: number; horizonJam: number }
const AMBANG_BD: AmbangExitBd = { tpKali: P.tpKali, tpPorsi: P.tpPorsi, moonbagTrailPct: P.moonbagTrailPct, clPct: P.clPct, horizonJam: P.horizonHari * 24 };
/** Empat tetangga NYATA (bukan salinan): TP lebih dekat/jauh, trailing lebih ketat, CL lebih rapat, horizon pendek. */
const TETANGGA_BD: AmbangExitBd[] = [
  { ...AMBANG_BD, tpKali: 1.5 },
  { ...AMBANG_BD, tpKali: 3 },
  { ...AMBANG_BD, moonbagTrailPct: 25 },
  { ...AMBANG_BD, clPct: 35, horizonJam: 48 },
];
interface OpsiSimBd { pakaiFee?: boolean; rekamTanda?: boolean; iAkhir?: number; ambang?: AmbangExitBd }

/**
 * Exit MEREKA pada satu posisi: TP 2× jual 75 % → moonbag trailing 40 % dari puncak; CL −50 % (2 bacaan, harga
 * terburuk); churn exit vol24/MC > 20×; likuiditas < 50 % puncak; horizon 7 hari. Struktur `Trade` sama dengan
 * `lib-bt` (termasuk `arus`/`tanda`/`unresolved`) supaya `evaluasi()` dan `lib-portofolio` dipakai apa adanya.
 */
function simulasiBd(s: SnapB[], i0: number, modal: number, fee: Fee, o: OpsiSimBd = {}): Trade {
  const pakaiFee = o.pakaiFee ?? true;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false, puncakLiq = s[i0]!.liq ?? 0;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = o.rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number): void => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  const a = o.ambang ?? AMBANG_BD;
  const mulai = s[i0]!.ts;
  const clLevel = hargaMasuk * (1 - a.clPct / 100);
  const tpLevel = hargaMasuk * a.tpKali;
  const nAkhir = Math.min(o.iAkhir ?? s.length, s.length);
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });

  let bacaanDiBawahCl = 0;
  for (let i = i0 + 1; i < nAkhir; i++) {
    const r = s[i]!, p = r.p, ts = r.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS_MS) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
    }
    if (p > puncak) puncak = p;
    if (r.liq !== null && r.liq > puncakLiq) puncakLiq = r.liq;
    if (tanda) tanda.push({ ts, nilai: sisa * p });

    // (1) CL −50 %, konfirmasi 2 bacaan, fill di harga TERBURUK di antara level & bacaan
    bacaanDiBawahCl = p <= clLevel ? bacaanDiBawahCl + 1 : 0;
    if (bacaanDiBawahCl >= P.clBacaan) { jual(Math.min(clLevel, p), 1, ts); return selesai(ts, `CL −${a.clPct} %`); }
    // (2) likuiditas ditarik
    if (puncakLiq > 0 && r.liq !== null && r.liq < puncakLiq * (P.liqDitarikPct / 100)) { jual(p, 1, ts); return selesai(ts, "likuiditas ditarik"); }
    // (3) churn exit vol24/MC > 20×
    if (r.vol24 !== null && r.mcap !== null && r.mcap > 0 && r.vol24 / r.mcap > P.churnExitVolMcKali) { jual(p, 1, ts); return selesai(ts, "churn exit"); }
    // (4) TP 2× jual 75 %
    if (!tp1 && p >= tpLevel) {
      jual(tpLevel, a.tpPorsi, ts); tp1 = true;
      if (sisa <= 1e-12) return selesai(ts, "TP habis");
      continue;
    }
    // (5) moonbag trailing 40 % dari puncak
    if (tp1) {
      const trail = Math.max(hargaMasuk, puncak * (1 - a.moonbagTrailPct / 100));
      if (p <= trail) { jual(Math.min(trail, p), 1, ts); return selesai(ts, "moonbag trailing"); }
    }
    // (6) horizon 7 hari
    if (ts - mulai >= a.horizonJam * 3600e3) { jual(p, 1, ts); return selesai(ts, `horizon ${Math.round(a.horizonJam / 24)} hari`); }
  }
  const akhir = s[Math.max(i0, nAkhir - 1)]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

/**
 * Lengan `pw`: TP +50 jual 50 %, trailing 30 sesudah TP, time stop KERAS 6 jam, CL −50 %. Entry SAMA dengan BD.
 * `o.ambang` dipetakan ke exit pw supaya exit TETANGGA-nya juga nyata: tpKali → TP %, moonbagTrailPct → trailing,
 * clPct → SL, horizonJam → time stop.
 */
function simulasiPw(s: SnapB[], i0: number, modal: number, fee: Fee, o: OpsiSimBd = {}): Trade {
  const x: Exit = o.ambang
    ? { sl: o.ambang.clPct, tp1: (o.ambang.tpKali - 1) * 100, porsi: EXIT_PW.porsi, trail: o.ambang.moonbagTrailPct, ts: Math.min(o.ambang.horizonJam * 60, EXIT_PW.ts), timeStopMode: "keras" }
    : EXIT_PW;
  const pakaiFee = o.pakaiFee ?? true;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = o.rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number): void => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  const mulai = s[i0]!.ts;
  const slAwal = hargaMasuk * (1 - (x.sl ?? 50) / 100);
  const nAkhir = Math.min(o.iAkhir ?? s.length, s.length);
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });
  for (let i = i0 + 1; i < nAkhir; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > GAP_MAKS_MS) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
    }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (p <= slH) { jual(Math.min(p, slH), 1, ts); return selesai(ts, tp1 ? "trailing" : "CL −50 %"); }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) {
      jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi, ts); tp1 = true;
      if (sisa <= 1e-12) return selesai(ts, "TP habis");
    }
    if (p > puncak) puncak = p;
    if (tanda) tanda.push({ ts, nilai: sisa * p });
    if (ts - mulai >= x.ts * 60e3) { jual(p, 1, ts); return selesai(ts, "time stop keras 6 j"); }
  }
  const akhir = s[Math.max(i0, nAkhir - 1)]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

// ═══════════════════════════ 4. menjalankan lengan ═══════════════════════════
interface SiapBd { sin: SinyalBd; s: SnapB[]; i0: number }
interface LenganHasil { nama: string; ev: Evaluasi; nToken: number; trades: Trade[]; siap: SiapBd[]; nTakKejemput: number }

/**
 * Titik masuk tanpa look-ahead: snapshot pertama ≥ pemicu + jeda, TTL 120 dtk, LALU tiruan limit order
 * ("isi hanya bila harga ≤ pemicu + 1 %"). Ketiga kegagalan dicatat terpisah — tidak ada yang dibuang diam-diam.
 */
function siapkan(sinyal: SinyalBd[], jedaMs: number): { siap: SiapBd[]; nTanpaQuote: number; nDataHilang: number; nTakKejemput: number } {
  const siap: SiapBd[] = [];
  let nTanpaQuote = 0, nDataHilang = 0, nTakKejemput = 0;
  for (const sin of sinyal) {
    const s = jalur(sin.tokenId);
    if (s.length === 0) { nDataHilang++; continue; }
    const i = idxDari(s, sin.pemicu + jedaMs);
    if (i < 0 || s[i]!.ts - (sin.pemicu + jedaMs) > TTL_MASUK_MS) { nTanpaQuote++; continue; }
    if (!isiTerpenuhi(sin.hargaPemicu, s[i]!.p, P)) { nTakKejemput++; continue; }
    siap.push({ sin, s, i0: i });
  }
  return { siap, nTanpaQuote, nDataHilang, nTakKejemput };
}

type Mesin = (s: SnapB[], i0: number, modal: number, fee: Fee, o?: OpsiSimBd) => Trade;
const feeUntuk = (sin: SinyalBd, s: SnapB[], i0: number, pitaBiaya: boolean): Fee =>
  pitaBiaya ? feePita(s[i0]!.liq) : (FEE_DEFAULT[sin.chain] ?? FEE_DEFAULT.solana!);

function jalankanLengan(nama: string, sinyal: SinyalBd[], modal: number, mesin: Mesin, jedaMs: number, pitaBiaya = true): LenganHasil {
  const { siap, nTanpaQuote, nDataHilang, nTakKejemput } = siapkan(sinyal, jedaMs);
  const jalankan = (ambang?: AmbangExitBd): Trade[] =>
    siap.map((k) => mesin(k.s, k.i0, modal, feeUntuk(k.sin, k.s, k.i0, pitaBiaya), ambang ? { ambang } : undefined)).sort((a, b) => a.pada - b.pada);
  const trades = jalankan();
  for (const t of trades) {
    const k = siap.find((v) => v.s[v.i0]!.ts === t.pada);
    if (k) t.netTanpaFee = mesin(k.s, k.i0, modal, feeUntuk(k.sin, k.s, k.i0, pitaBiaya), { pakaiFee: false }).net;
  }
  const waktu = trades.map((t) => t.pada).sort((a, b) => a - b);
  const tengah = waktu.length ? waktu[Math.floor(waktu.length / 2)]! : KINI;
  // EXIT TETANGGA NYATA: mesin BD tidak diparameterkan oleh struktur `Exit` bawaan lib-bt, jadi `tetanggaDari()`
  // tidak bisa dipakai. `ulang` di bawah memetakan tiap tetangga bawaan ke satu ambang BD yang BENAR-BENAR berbeda
  // (TP 1,5× / 3×, trailing moonbag 25 %, CL −35 % + horizon 2 hari) — bukan salinan hasil yang sama.
  let iTetangga = 0;
  const ulang = (): Trade[] => jalankan(TETANGGA_BD[iTetangga++ % TETANGGA_BD.length]);
  const ev = evaluasi(trades, ulang, { sl: P.clPct, tp1: (P.tpKali - 1) * 100, porsi: P.tpPorsi, trail: P.moonbagTrailPct, ts: P.horizonHari * 1440 }, tengah, 30,
    { nSinyal: sinyal.length, nTanpaQuote, nDataHilang: nDataHilang + nTakKejemput });
  return { nama, ev, nToken: new Set(siap.map((k) => k.sin.tokenId)).size, trades, siap, nTakKejemput };
}

const baris: string[] = [];
const cetak = (s = ""): void => { console.log(s); baris.push(s); };
const hasilJson: Record<string, unknown> = { pada: Date.now(), kini: KINI, hari: HARI, jedaDetik: JEDA_DTK, rancangan: "docs/riset/RANCANGAN-BD.md", aturan: "BD-2" };
const ringkas = (l: LenganHasil): string => {
  const e = l.ev;
  return `${e.lolos ? "✅" : "—"} **${l.nama}** · n ${e.n}/${e.nSinyal} (${l.nToken} token) · menang ${(e.menang * 100).toFixed(0)} % · total ${f1(e.total)} · tanpaTerbaik ${f1(e.tanpaTerbaik)} · paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} (n ${e.paruh1.n}/${e.paruh2.n}) · hari terbesar ${e.hariTerbesarPct.toFixed(0)} % · tanpaFee ${f1(e.tanpaFee)} · DD ${f1(e.dd)} · unres ${e.nUnresolved} · stres ${f1(e.totalStres)} · ${e.kenapa}`;
};

// ═══════════════════════════ jalan ═══════════════════════════
cetak(`# Hasil BD — alur MEMEBADI dikodekan apa adanya (18 Sep 2026)`);
cetak();
cetak(`Dataset \`bt-data.db\`, KINI = ${ISO(KINI)} UTC, jendela ${HARI} hari. Pra-registrasi **\`docs/riset/RANCANGAN-BD.md\`**, ambang beku **BD-2**.`);
cetak(`Aturan murni diimpor dari \`src2/belajar/bd.ts\` — kode yang diuji di sini SAMA dengan kode produksi.`);
cetak(`Jeda masuk ${JEDA_DTK} dtk · TTL ${P.ttlDetik} dtk · gap ${GAP_MAKS_MS / 1000} dtk · limit ditiru (isi hanya bila harga ≤ pemicu + ${P.isiMaksDiAtasPemicuPct} %).`);
cetak();
cetak(`> **Ini EKSPLORASI DESAIN, bukan validasi out-of-sample.** 14 token kronologi §4 \`memebadi-cara-kerja.md\` sudah dilihat`);
cetak(`> saat ambang BD-2 dikarang. Evaluasi yang sah hanya dari \`observasi_ledger\` varian BD sesudah waktu pembekuan BD-2.`);

const h = hitungKosong();
const hitungSemesta: HitungSemesta = { tokenChain: 0, tanpaLahir: 0, tanpaSnap: 0, lolos: 0, perSumber: {} };
let semesta = bangunSemesta(hitungSemesta);
if (MAKS_TOKEN > 0) semesta = semesta.slice(0, MAKS_TOKEN);

cetak();
cetak(`## 1. Semesta kandidat & cakupan data`);
cetak();
cetak(`| tahap | token |`);
cetak(`|---|---|`);
cetak(`| CA terkumpul dari sumber yang ADA di ekspor | ${hitungSemesta.lolos + hitungSemesta.tokenChain + hitungSemesta.tanpaLahir + hitungSemesta.tanpaSnap} |`);
cetak(`| − tidak ada di tabel \`tokens\` (chain lain / tak dikenal) | ${hitungSemesta.tokenChain} |`);
cetak(`| − \`pair_created_at\`/\`first_seen_at\` kosong | ${hitungSemesta.tanpaLahir} |`);
cetak(`| − snapshot < 16 titik | ${hitungSemesta.tanpaSnap} |`);
cetak(`| **semesta BD** | **${semesta.length}** |`);
cetak();
cetak(`Sumber kandidat yang benar-benar terpakai: ${Object.entries(hitungSemesta.perSumber).map(([k, v]) => `\`${k}\` ${v}`).join(" · ") || "—"}.`);
cetak();
cetak(`**Lubang cakupan yang wajib dibaca bersama seluruh angka di bawah** (bukan nol, melainkan TIDAK ADA):`);
cetak();
cetak(`- \`dex_trending\`: ${adaTabel("dex_trending") ? "ada" : "**TIDAK ADA di ekspor**"} · \`x_sebut\`: ${adaTabel("x_sebut") ? "ada" : "**TIDAK ADA di ekspor**"} · \`badi_pesan\`: ${adaTabel("badi_pesan") ? "ada" : "**TIDAK ADA di ekspor**"}`);
cetak(`  → **3 dari 5 sumber kandidat BD tidak bisa diuji sama sekali** (X-SHILL RADAR mereka termasuk di dalamnya).`);
cetak(`- \`token_snapshots.vol1h_usd\`: ${ADA_VOL1H ? "ada" : "**TIDAK ADA di ekspor**"} → volume 1 jam hanya dari rezim \`kumulatif\` (token < 24 j, selisih \`vol24h\` EKSAK).`);
cetak(`- \`mikro_token\` Solana: ${(db.prepare("SELECT COUNT(DISTINCT m.token_id) n FROM mikro_token m JOIN tokens t ON t.id=m.token_id WHERE t.chain='solana'").get() as { n: number }).n} token (tidak ada) · \`wb_tape\` Solana: ${(db.prepare("SELECT COUNT(DISTINCT t.id) n FROM tokens t JOIN wb_tape w ON lower(w.token_address)=lower(t.address) WHERE t.chain='solana'").get() as { n: number }).n} token, rentang ${(() => { const r = db.prepare("SELECT MIN(ts_ms) a, MAX(ts_ms) b FROM wb_tape").get() as { a: number; b: number }; return `${((r.b - r.a) / 86400e3).toFixed(1)} hari`; })()} dari ${HARI}.`);
cetak(`- \`skor_rug\` (padanan rugcheck/renounced/extensions kita) adalah baris AS-OF \`pada\` — bukan snapshot terkini.`);
hasilJson.semesta = { ...hitungSemesta, n: semesta.length, dexTrending: adaTabel("dex_trending"), xSebut: adaTabel("x_sebut"), badiPesan: adaTabel("badi_pesan"), vol1hKolom: ADA_VOL1H };

// ── sinyal BD utama + kontrol ──
const sinyalBd: SinyalBd[] = [];
for (const t of semesta) sinyalBd.push(...sinyalToken(t, h, {}));

const hUnknown = hitungKosong(); const sinyalUnknown: SinyalBd[] = [];
for (const t of semesta) sinyalUnknown.push(...sinyalToken(t, hUnknown, { izinkanUnknown: true }));
const hLiq6 = hitungKosong(); const sinyalLiq6: SinyalBd[] = [];
for (const t of semesta) sinyalLiq6.push(...sinyalToken(t, hLiq6, { izinkanUnknown: true, liqHardUsd: 6_000 }));
const hTanpaVol = hitungKosong(); const sinyalTanpaVol: SinyalBd[] = [];
for (const t of semesta) sinyalTanpaVol.push(...sinyalToken(t, hTanpaVol, { izinkanUnknown: true, tanpaKonfirmasiVol: true }));
const hK2 = hitungKosong(); const sinyalTanpaDuaTahap: SinyalBd[] = [];
for (const t of semesta) sinyalTanpaDuaTahap.push(...sinyalToken(t, hK2, { izinkanUnknown: true, tanpaDuaTahap: true }));
const hK3 = hitungKosong(); const sinyalTanpaDip: SinyalBd[] = [];
for (const t of semesta) sinyalTanpaDip.push(...sinyalToken(t, hK3, { izinkanUnknown: true, tanpaSyaratDip: true, tanpaKonfirmasiVol: true }));

cetak();
cetak(`## 2. Corong gerbang → dip → dua tahap (aturan BEKU, UNKNOWN ditegakkan)`);
cetak();
const pct = (a: number, b: number): string => (b > 0 ? `${((a / b) * 100).toFixed(1)} %` : "—");
cetak(`| tahap | n | % semesta |`);
cetak(`|---|---:|---:|`);
cetak(`| token dinilai (punya snapshot as-of) | ${h.tokenDinilai} | ${pct(h.tokenDinilai, semesta.length)} |`);
cetak(`| **REJECT gerbang fast** (≥ 1 ❌) | ${h.gerbangReject} | ${pct(h.gerbangReject, h.tokenDinilai)} |`);
cetak(`| **UNKNOWN gerbang wajib** (→ \`observasi\`, tidak boleh entry) | ${h.gerbangUnknown} | ${pct(h.gerbangUnknown, h.tokenDinilai)} |`);
cetak(`| LOLOS 8/8 gerbang | ${h.gerbangLolos} | ${pct(h.gerbangLolos, h.tokenDinilai)} |`);
cetak(`| dip > 80 % → BATAL (aturan mereka) | ${h.dipBatal80} | |`);
cetak(`| dip 50–80 % & volume 1 j hidup | ${h.dipLolos} | |`);
cetak(`| − volume 1 j MATI (< ${P.vol1jHidupPct} % puncak) | ${h.volMati} | |`);
cetak(`| − volume 1 j ❔ tidak terukur | ${h.volUnknown} | |`);
cetak(`| zona tersentuh (tahap 1) | ${h.sentuh} | |`);
cetak(`| − zona dari \`support.ts\` valid | ${h.zonaSupport} | |`);
cetak(`| − zona pengganti \`lowDip\` as-of | ${h.zonaLowDip} | |`);
cetak(`| **VALID +3 % dengan konfirmasi volume** | **${h.valid}** | |`);
cetak(`| BATAL −3 % | ${h.batal} | |`);
cetak(`| KADALUARSA ${P.sentuhKadaluarsaJam} j | ${h.kadaluarsa} | |`);
cetak(`| masih menunggu / konfirmasi volume ❔ | ${h.menungguKonfirmasi} | |`);
cetak();
cetak(`**% REJECT per gerbang** (penyebut = ${h.tokenDinilai} token dinilai, dihitung pada evaluasi PERTAMA tiap token):`);
cetak();
cetak(`| gerbang | ❌ REJECT | ❔ UNKNOWN |`);
cetak(`|---|---:|---:|`);
for (const g of ["likuiditas", "liq/MC", "marketcap_range", "churn_bot", "renounced", "extensions", "rugcheck"]) {
  cetak(`| \`${g}\` | ${h.rejectPerGerbang[g] ?? 0} (${pct(h.rejectPerGerbang[g] ?? 0, h.tokenDinilai)}) | ${h.unknownPerGerbang[g] ?? 0} (${pct(h.unknownPerGerbang[g] ?? 0, h.tokenDinilai)}) |`);
}
cetak();
cetak(`\`top10\` sengaja tidak ada di tabel ini: di sistem MEREKA ia hanya **warn > 30 %**, jadi di sini ia tidak pernah menolak.`);
hasilJson.corong = h;
hasilJson.corongSensitivitas = { unknownDiizinkan: hUnknown, liqHard6k: hLiq6, tanpaKonfirmasiVol: hTanpaVol };

cetak();
cetak(`Jumlah sinyal: **BD beku ${sinyalBd.length}** · UNKNOWN diizinkan ${sinyalUnknown.length} · +liq hard $6k ${sinyalLiq6.length} · +tanpa konfirmasi volume ${sinyalTanpaVol.length} · kontrol "dip tanpa 2 tahap" ${sinyalTanpaDuaTahap.length} · kontrol "2 tahap tanpa syarat dip" ${sinyalTanpaDip.length}.`);
hasilJson.nSinyal = {
  beku: sinyalBd.length, unknownDiizinkan: sinyalUnknown.length, liqHard6k: sinyalLiq6.length,
  tanpaKonfirmasiVol: sinyalTanpaVol.length, kontrolTanpaDuaTahap: sinyalTanpaDuaTahap.length, kontrolTanpaDip: sinyalTanpaDip.length,
};

// ── lengan ──
const jedaMs = JEDA_DTK * 1000;
const lengan: LenganHasil[] = [];
// Lengan BEKU selalu dilaporkan apa adanya, berapa pun n-nya — tidak boleh disembunyikan karena n kecil.
lengan.push(jalankanLengan(`BD BEKU (UNKNOWN menolak) · exit MEREKA $38`, sinyalBd, 38, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`BD BEKU · exit MEREKA $8`, sinyalBd, 8, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`BD BEKU · exit pw (B2) $38`, sinyalBd, 38, simulasiPw, jedaMs));
lengan.push(jalankanLengan(`sensitivitas: UNKNOWN diizinkan · exit MEREKA $38`, sinyalUnknown, 38, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`sensitivitas: UNKNOWN diizinkan · exit MEREKA $8`, sinyalUnknown, 8, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`sensitivitas: UNKNOWN diizinkan · exit pw (B2) $38`, sinyalUnknown, 38, simulasiPw, jedaMs));
lengan.push(jalankanLengan(`sensitivitas: UNKNOWN diizinkan · exit MEREKA $38 (fee FEE_DEFAULT lib-bt)`, sinyalUnknown, 38, simulasiBd, jedaMs, false));
lengan.push(jalankanLengan(`sensitivitas: likuiditas hard $6k (versi 6 Sep) · exit MEREKA $38`, sinyalLiq6, 38, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`sensitivitas: tanpa konfirmasi volume 5 mnt · exit MEREKA $38`, sinyalTanpaVol, 38, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`kontrol (ii) "dip tanpa 2 tahap" (beli saat sentuh) $38`, sinyalTanpaDuaTahap, 38, simulasiBd, jedaMs));
lengan.push(jalankanLengan(`kontrol (iii) "2 tahap tanpa syarat dip" $38`, sinyalTanpaDip, 38, simulasiBd, jedaMs));

cetak();
cetak(`## 3. Hasil tiap lengan (biaya pita likuiditas kurva-quote.md, kecuali yang ditandai)`);
cetak();
for (const l of lengan) cetak(`- ${ringkas(l)}`);
hasilJson.lengan = lengan.map((l) => ({
  nama: l.nama, n: l.ev.n, nSinyal: l.ev.nSinyal, nToken: l.nToken, menang: l.ev.menang, total: l.ev.total,
  tanpaTerbaik: l.ev.tanpaTerbaik, paruh1: l.ev.paruh1, paruh2: l.ev.paruh2, hariTerbesarPct: l.ev.hariTerbesarPct,
  tanpaFee: l.ev.tanpaFee, dd: l.ev.dd, nUnresolved: l.ev.nUnresolved, totalStres: l.ev.totalStres,
  tanpaQuote: l.ev.nTanpaQuote, takKejemput: l.nTakKejemput, alasan: l.ev.alasan, lolos: l.ev.lolos, kenapa: l.ev.kenapa,
}));

// `utama` = lengan yang dipakai untuk kontrol acak & replay. Lengan BEKU bila n-nya ≥ 8; kalau tidak, lengan
// "UNKNOWN diizinkan" dipakai sebagai PEMBAWA DIAGNOSTIK dan itu ditulis terang-terangan di vonis.
const lenganBeku = lengan[0]!;
const lenganUnknown = lengan.find((l) => l.nama.startsWith("sensitivitas: UNKNOWN diizinkan · exit MEREKA $38") && !l.nama.includes("FEE_DEFAULT"))!;
const utamaBeku = lenganBeku.ev.n >= 8;
const utama = utamaBeku ? lenganBeku : lenganUnknown;
cetak();
cetak(`Lengan yang dipakai untuk kontrol & replay: **${utama.nama}**${utamaBeku ? "" : " — lengan BEKU hanya punya n " + lenganBeku.ev.n + ", jadi diagnostik dijalankan pada lengan sensitivitas dan ini BUKAN hasil aturan beku."}`);
cetak();
cetak(`Isian (tiruan limit order): **${utama.nTakKejemput}** sinyal gagal "kejemput" (harga tersedia > pemicu + ${P.isiMaksDiAtasPemicuPct} %), **${utama.ev.nTanpaQuote}** tanpa quote dalam TTL ${P.ttlDetik} dtk.`);
if (utama.ev.n > 0) {
  cetak(`Alasan keluar (${utama.nama}): ${Object.entries(utama.ev.alasan).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  const netPerAlasan: Record<string, number> = {};
  for (const t of utama.trades) netPerAlasan[t.alasan] = (netPerAlasan[t.alasan] ?? 0) + t.net;
  cetak(`Net per alasan keluar: ${Object.entries(netPerAlasan).map(([k, v]) => `${k} ${f1(v)}`).join(" · ")}`);
  hasilJson.netPerAlasan = netPerAlasan;
  // konsentrasi
  const perToken = new Map<number, number>();
  for (let i = 0; i < utama.trades.length; i++) {
    const k = utama.siap.find((v) => v.s[v.i0]!.ts === utama.trades[i]!.pada);
    if (k) perToken.set(k.sin.tokenId, (perToken.get(k.sin.tokenId) ?? 0) + utama.trades[i]!.net);
  }
  const untung = [...perToken.values()].filter((v) => v > 0);
  const totalUntung = untung.reduce((a, b) => a + b, 0);
  cetak(`Konsentrasi: ${perToken.size} token unik · token terbaik menyumbang ${untung.length ? ((Math.max(...untung) / Math.max(1e-9, totalUntung)) * 100).toFixed(0) : "—"} % dari seluruh untung · hari terbesar ${utama.ev.hariTerbesarPct.toFixed(0)} %.`);
  hasilJson.konsentrasi = { tokenUnik: perToken.size, tokenTerbaikPctUntung: untung.length ? (Math.max(...untung) / Math.max(1e-9, totalUntung)) * 100 : null, hariTerbesarPct: utama.ev.hariTerbesarPct };
}

// ═══════════════════════════ kontrol (i) acak-sesudah berpasangan ═══════════════════════════
cetak();
cetak(`## 4. Kontrol (i) — masuk ACAK sesudah sinyal, exit BD yang sama (${N_SEED} seed berpasangan)`);
cetak();
let rngState = 987654321;
const rng = (): number => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; };
if (utama.siap.length > 0) {
  const totalAcak: number[] = [];
  for (let seed = 0; seed < N_SEED; seed++) {
    let tot = 0;
    for (const k of utama.siap) {
      const a0 = idxDari(k.s, k.sin.sentuh), a1 = idxSampai(k.s, k.sin.sentuh + P.sentuhKadaluarsaJam * 3600e3);
      if (a0 < 0 || a1 <= a0) continue;
      const i = a0 + Math.floor(rng() * (a1 - a0));
      tot += simulasiBd(k.s, i, 38, feePita(k.s[i]!.liq)).net;
    }
    totalAcak.push(tot);
  }
  totalAcak.sort((a, b) => a - b);
  const kalah = totalAcak.filter((v) => v < utama.ev.total).length;
  cetak(`${utama.nama} total ${f1(utama.ev.total)} vs sebaran acak pada TOKEN & JENDELA yang sama:`);
  cetak(`p10 ${f1(totalAcak[Math.floor(0.1 * N_SEED)]!)} · median ${f1(totalAcak[Math.floor(0.5 * N_SEED)]!)} · p90 ${f1(totalAcak[Math.floor(0.9 * N_SEED)]!)} → BD mengalahkan **${kalah}/${N_SEED}** seed (persentil ${((kalah / N_SEED) * 100).toFixed(0)}).`);
  hasilJson.acak = { n: N_SEED, p10: totalAcak[Math.floor(0.1 * N_SEED)], median: totalAcak[Math.floor(0.5 * N_SEED)], p90: totalAcak[Math.floor(0.9 * N_SEED)], bd: utama.ev.total, kalah };
} else {
  cetak(`Tidak ada posisi → kontrol acak tidak bermakna.`);
  hasilJson.acak = null;
}

// ═══════════════════════════ replay satu rekening $40 ═══════════════════════════
cetak();
cetak(`## 5. Replay satu rekening $40 (lib-portofolio, dua cabang penuh)`);
cetak();
cetak(`Sumber sinyal replay = lengan ${utamaBeku ? "**BEKU**" : "**sensitivitas UNKNOWN-diizinkan** (lengan beku terlalu kecil — bukan hasil aturan beku)"}.`);
cetak();
const siapReplay = utama.siap;
for (const [nama, mesin] of [["BD:dip2tahap:mereka", simulasiBd], ["BD:dip2tahap:pw", simulasiPw]] as Array<[string, Mesin]>) {
  const l = { siap: siapReplay };
  if (l.siap.length === 0) { cetak(`- ${nama}: tidak ada posisi → replay tidak dijalankan.`); continue; }
  const sinyalPort: SinyalPortofolio[] = l.siap.map((k) => ({
    id: `${k.sin.chain}:${k.sin.tokenId}:${k.sin.pemicu}`,
    chain: k.sin.chain, label: k.sin.symbol ?? undefined, waktu: k.s[k.i0]!.ts,
    jalankan: (modal: number) => mesin(k.s, k.i0, modal, feePita(k.s[k.i0]!.liq), { rekamTanda: true }),
  }));
  const port = replayDuaCabang(sinyalPort, { saldoAwal: 40, cadanganGas: 2, maksUsd: 38, maksPosisiChain: 1 });
  cetak(`- **${nama}** PUSAT: ${ringkasPortofolio(port.pusat)}`);
  cetak(`- **${nama}** STRES: ${ringkasPortofolio(port.stres)}`);
  (hasilJson as Record<string, unknown>)[`portofolio_${nama.includes("pw") ? "pw" : "mereka"}`] = jsonDuaCabang(port);
}

// ═══════════════════════════ vonis ═══════════════════════════
const CUKUP = utama.ev.n >= 30 && utama.nToken >= 15;
const vonis = !CUKUP ? "BELUM CUKUP DATA" : utama.ev.lolos ? "LOLOS" : "TIDAK LOLOS";
cetak();
cetak(`## 6. Vonis: **${vonis}**`);
cetak();
if (!CUKUP) {
  cetak(`n posisi ${utama.ev.n} (< 30) atau token unik ${utama.nToken} (< 15) → anggaran §8 RANCANGAN-BD: **BELUM CUKUP DATA**.`);
  cetak(`Ambang BD-2 **TIDAK** diturunkan untuk mengejar n — itu justru yang dilarang pra-registrasi.`);
} else {
  cetak(utama.ev.lolos ? `BD lolos seluruh syarat \`evaluasi\`: ${utama.ev.kenapa}.` : `BD gagal: ${utama.ev.kenapa}.`);
}
cetak();
cetak(`Apa pun vonis ini, paper BD tetap dipasang (\`src2/belajar/bd.ts\`) karena pemilik meminta alur mereka dipakai dan diamati;`);
cetak(`BD **tidak** ada di \`pt.varianGerbang\` sehingga tidak pernah naik live otomatis, dan kartu pertamanya memuat vonis ini.`);
hasilJson.vonis = vonis;

// ═══════════════════════════ ringkasan di atas ═══════════════════════════
const acak = hasilJson.acak as { kalah: number; median: number } | null;
const ringkasBaris: Array<string | null> = [
  "",
  "## Ringkasan",
  "",
  `1. **Corong mereka sangat selektif pada data kita.** Dari ${semesta.length} token semesta, ${h.gerbangReject} REJECT gerbang fast (${pct(h.gerbangReject, h.tokenDinilai)}), ${h.gerbangUnknown} UNKNOWN (${pct(h.gerbangUnknown, h.tokenDinilai)} — dicatat \`observasi\`, tidak pernah lolos), ${h.gerbangLolos} lolos 8/8.`,
  `   Corong berikutnya: ${h.dipLolos} dip 50–80 % dengan volume hidup → ${h.sentuh} sentuhan zona → **${h.valid} VALID (+3 %)**, ${h.batal} BATAL (−3 %), ${h.kadaluarsa} kadaluarsa.`,
  `2. **Hasil lengan utama** (${utama.nama}): n ${utama.ev.n} (${utama.nToken} token unik), menang ${(utama.ev.menang * 100).toFixed(0)} %, total ${f1(utama.ev.total)}, tanpaTerbaik ${f1(utama.ev.tanpaTerbaik)}, paruh ${f1(utama.ev.paruh1.tanpaTerbaik)}/${f1(utama.ev.paruh2.tanpaTerbaik)}, tanpa fee ${f1(utama.ev.tanpaFee)}.`,
  acak ? `3. **Kontrol acak**: BD mengalahkan ${acak.kalah}/${N_SEED} seed masuk-acak pada token & jendela yang sama (median acak ${f1(acak.median)}).` : "3. Kontrol acak tidak bermakna (tidak ada posisi).",
  `4. **Biaya**: klaim "1–2 %" di dokumen studi DITOLAK. Model yang dipakai mengikuti quote terukur \`kurva-quote.md\` — 7,15 % roundtrip pada pita likuiditas $15–50k (pita semesta BD) plus $0,207/tx; lengan \`FEE_DEFAULT\` dilaporkan berdampingan.`,
  `5. **Batas data**: 3 dari 5 sumber kandidat (\`dex_trending\`, \`x_sebut\`/X-SHILL RADAR, \`badi_pesan\`) tidak ada di ekspor; volume 1 jam hanya bisa dihitung untuk token < 24 jam (rezim \`vol24h\` kumulatif); tidak ada tape swap Solana penuh sehingga limb \`churn_bot\` "swap/holder/jam" selalu ❔.`,
  `6. **Vonis: ${vonis}.**`,
  "",
];
baris.splice(6, 0, ...ringkasBaris.filter((v): v is string => v !== null));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasilJson, null, 2));
fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
console.log(`\n→ ${OUT}.md & ${OUT}.json`);
