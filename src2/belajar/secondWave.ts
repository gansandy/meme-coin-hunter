import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";

// ============================================================================
// SECOND WAVE (SW) — varian paper dari PDF `mage-cli_Solana_Second_Wave_Hunter.pdf` (mage, x.com/magersih).
// Aturan diekstrak apa adanya di `docs/riset/RANCANGAN-SW.md` (kutipan per halaman); hasil uji setia ada di
// `docs/riset/hasil-sw.md` + `hasil-sw.json` (alat: `src2/alat/bt-sw.ts`).
//
// ⚠ VONIS UJI 17 Sep 2026: **TIDAK LOLOS**. 98 kandidat / 98 token unik Solana (15 hari), n 89, menang 7 %,
//   total −$96,7 pada modal $8 (−$300,8 pada $38); replay satu rekening $40 → $7,17 (MDD −82 %). Tidak ada satu
//   pun dari 36 exit grid baku, 3 jendela basis, 2 mode entry, atau 30 varian sensitivitas ±20 % yang positif.
//   Karena itu varian ini dipasang dengan **`sw.aktif = false`** — MEREKAM & MENGIRIM KARTU saja (`sw.pindai`),
//   tidak membuka posisi. SW juga TIDAK ada di `pt.varianGerbang`, jadi tidak bisa naik ke live otomatis.
//   Tujuan perekaman: mengumpulkan jalur harga BERHARI-HARI untuk token bekas runner (yang belum kita punya
//   cukup panjang di luar semesta pantau) supaya pipeline yang sama bisa diuji ulang 7 hari lagi dengan data
//   yang lebih lebar. Menyalakan: `sw.aktif = true` — hanya setelah uji ulang itu positif.
//
// Job "second-wave" 60 dtk, DB SAJA (tanpa RPC/HTTP kecuali bukaPosisiUji saat sw.aktif).
// Pipeline per token (13 stage PDF, kausal — hanya data ≤ sekarang):
//   1 universe (mcap 80k–3M · liq ≥25k · umur ≥24 j) → 2 prior run (ekspansi terverifikasi) → 3 pullback 50–85 %
//   → 4 hard safety (honeypot/pajak>5 %/mint/freeze/top-10/bundle) → 5 struktur → 6 volume tape → 7 holder flow
//   → 8 likuiditas (peringkat) → 9 skor 6×(0–2) → 12 ambang ≥8/12 → 10 rank, maks 8 → 11 entry base-dip/reclaim
//   → 12 invalidation = lantai basis (konfirmasi 2 bacaan) → 13 TP1 resistance jual separuh, TP2 prior high.
//
// Logika penilaian di berkas ini adalah KEMBARAN dari `src2/alat/bt-sw.ts`; keduanya harus diubah bersama.
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-sw.ts`.
// ============================================================================

export const KODE_VARIAN_SW = "SW";

export interface ParamSW {
  mcapMin: number; mcapMaks: number; liqMin: number; umurJamMin: number;
  ddMin: number; ddMaks: number; ddSehatAtas: number; skorMin: number;
  runNone: number; runModerat: number; runJelas: number; top10Maks: number; bundleMaks: number;
  basisMenit: number; kompresiMaks: number; volKeringMaks: number; volKembaliMin: number;
  holderJatuhMaks: number; dipAtas: number; bufferSlPct: number;
}
export function paramDariConfig(): ParamSW {
  const s = getConfig().sw;
  return {
    mcapMin: s.mcapMin, mcapMaks: s.mcapMaks, liqMin: s.liqMin, umurJamMin: s.umurJamMin,
    ddMin: s.ddMin / 100, ddMaks: s.ddMaks / 100, ddSehatAtas: s.ddSehatAtas / 100, skorMin: s.skorMin,
    runNone: s.runNone, runModerat: s.runModerat, runJelas: s.runJelas, top10Maks: s.top10Maks, bundleMaks: s.bundleMaks,
    basisMenit: s.basisMenit, kompresiMaks: s.kompresiMaks / 100, volKeringMaks: s.volKeringMaks / 100,
    volKembaliMin: s.volKembaliMin, holderJatuhMaks: s.holderJatuhPct / 100, dipAtas: 1 + s.dipAtasPct / 100,
    bufferSlPct: s.bufferSlPct,
  };
}

export interface Deret { ts: number[]; p: number[]; mc: Array<number | null>; liq: Array<number | null>; vol: Array<number | null>; hold: Array<number | null> }
export interface HasilSW {
  lolos: boolean; tolak: string | null;
  skor: number; A: number; B: number; C: number; D: number; E: number; F: number; skorLiq: number;
  dd: number; priorHigh: number; rasioRun: number; lantai: number; tp1: number; tp2: number;
  mode: "base-dip" | "reclaim" | null; alasan: string[];
}
const gagal = (t: string): HasilSW =>
  ({ lolos: false, tolak: t, skor: 0, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, skorLiq: 0, dd: 0, priorHigh: 0, rasioRun: 0, lantai: 0, tp1: 0, tp2: 0, mode: null, alasan: [] });

const at = (a: Array<number | null>, i: number): number | null => a[i] ?? null;
const minR = (a: number[], i0: number, i1: number): number => { let v = Infinity; for (let i = i0; i <= i1; i++) v = Math.min(v, a[i]!); return v; };
const maksR = (a: number[], i0: number, i1: number): number => { let v = -Infinity; for (let i = i0; i <= i1; i++) v = Math.max(v, a[i]!); return v; };
const idxSampai = (ts: number[], batas: number): number => { let lo = 0, hi = ts.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= batas) { r = m; lo = m + 1; } else hi = m - 1; } return r; };

/** STAGE 4 (hal. 2 PDF) — hard safety. Data tidak ada → skor 1 ("acceptable but imperfect"), TIDAK PERNAH 2 (hal. 7). */
export function nilaiSafetySW(token: TokenRow, p: ParamSW): { tolak: string | null; skor: 0 | 1 | 2 } {
  const baca = (raw: unknown): Record<string, unknown> | null => {
    if (typeof raw !== "string" || raw.length === 0) return null;
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  };
  const s = baca((token as unknown as { security_json?: unknown }).security_json);
  const g = baca((token as unknown as { gmgn_json?: unknown }).gmgn_json);
  if (!s && !g) return { tolak: null, skor: 1 };
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : null);
  if (bool(s?.["isHoneypot"]) === true || bool(g?.["isHoneypot"]) === true) return { tolak: "honeypot", skor: 0 };
  const bt = num(s?.["buyTaxPct"]) ?? num(g?.["buyTax"]), st = num(s?.["sellTaxPct"]) ?? num(g?.["sellTax"]);
  if ((bt !== null && bt > 5) || (st !== null && st > 5)) return { tolak: "pajak > 5 %", skor: 0 };
  if (bool(s?.["mintAuthority"]) === true || bool(s?.["isMintable"]) === true) return { tolak: "mint authority aktif", skor: 0 };
  if (bool(s?.["freezeAuthority"]) === true) return { tolak: "freeze authority aktif", skor: 0 };
  const top10r = num(g?.["top10HolderRate"]);
  const top10 = num(s?.["top10HolderPct"]) ?? (top10r !== null ? top10r * 100 : null);
  const bundR = num(g?.["bundlerRate"]), snipR = num(g?.["sniperRate"]);
  const bundle = bundR !== null ? bundR * 100 : null, sniper = snipR !== null ? snipR * 100 : null;
  if (top10 !== null && top10 > p.top10Maks) return { tolak: `top-10 ${top10.toFixed(0)} %`, skor: 0 };
  if (bundle !== null && bundle > p.bundleMaks) return { tolak: `bundle ${bundle.toFixed(0)} %`, skor: 0 };
  if (sniper !== null && sniper > p.bundleMaks) return { tolak: `sniper ${sniper.toFixed(0)} %`, skor: 0 };
  if (bool(g?.["isWashTrading"]) === true) return { tolak: "wash trading", skor: 0 };
  const bersih = bool(s?.["dataLengkap"]) === true && top10 !== null && top10 <= 30 && (bundle === null || bundle <= 30);
  return { tolak: null, skor: bersih ? 2 : 1 };
}

/** Swing low bermakna (kedalaman ≥ 5 %) — hal. 2 Stage 5 (higher lows / lower lows). */
function swingLows(p: number[], i0: number, i1: number): number[] {
  const out: number[] = [];
  for (let i = i0 + 3; i <= i1 - 3; i++) {
    let lokal = true;
    for (let k = i - 3; k <= i + 3; k++) if (p[k]! < p[i]!) { lokal = false; break; }
    if (!lokal) continue;
    const kiri = maksR(p, Math.max(i0, i - 20), i), kanan = maksR(p, i, Math.min(i1, i + 20));
    if (Math.min(kiri, kanan) >= p[i]! * 1.05 && (out.length === 0 || i - out[out.length - 1]! > 5)) out.push(i);
  }
  return out;
}

/** Pipeline 13 stage PDF pada titik terakhir `d`. Hanya memakai data ≤ indeks itu (kausal). */
export function nilaiSW(d: Deret, lahir: number, safety: { tolak: string | null; skor: 0 | 1 | 2 }, p: ParamSW): HasilSW {
  const i = d.ts.length - 1;
  if (i < 20) return gagal("jalur terlalu pendek (< 21 snapshot)");
  const harga = d.p[i]!, t = d.ts[i]!;
  const alasan: string[] = [];
  // STAGE 1 UNIVERSE
  const mcap = at(d.mc, i), liq = at(d.liq, i);
  if (mcap === null || mcap < p.mcapMin || mcap > p.mcapMaks) return gagal(`mcap ${mcap === null ? "?" : Math.round(mcap)} di luar ${p.mcapMin}–${p.mcapMaks}`);
  if (liq === null || liq < p.liqMin) return gagal(`likuiditas ${liq === null ? "?" : Math.round(liq)} < ${p.liqMin}`);
  const umurJam = (t - lahir) / 3600e3;
  if (umurJam < p.umurJamMin) return gagal(`umur ${umurJam.toFixed(1)} j < ${p.umurJamMin} j (first-wave)`);
  // STAGE 2 PRIOR RUN
  let iHigh = 0; for (let k = 0; k <= i; k++) if (d.p[k]! > d.p[iHigh]!) iHigh = k;
  if (iHigh === 0 || iHigh >= i - 5) return gagal("puncak sebelumnya belum lewat");
  const priorHigh = d.p[iHigh]!, dasar = minR(d.p, 0, iHigh);
  const rasioRun = dasar > 0 ? priorHigh / dasar : 0;
  if (rasioRun < p.runNone) return gagal(`prior run ${rasioRun.toFixed(2)}× = NONE`);
  const liqHigh = at(d.liq, iHigh), volHigh = at(d.vol, iHigh), holdHigh = at(d.hold, iHigh);
  let liqDasar: number | null = null;
  for (let k = 0; k <= iHigh; k++) { const v = at(d.liq, k); if (v !== null && v > 0 && (liqDasar === null || v < liqDasar)) liqDasar = v; }
  const A = rasioRun >= p.runJelas && liqHigh !== null && liqDasar !== null && liqHigh >= liqDasar * 1.5 ? 2 : rasioRun >= p.runModerat ? 1 : 0;
  alasan.push(`prior run ${rasioRun.toFixed(1)}× (A${A})`);
  // STAGE 4 HARD SAFETY
  if (safety.tolak !== null) return gagal(`safety: ${safety.tolak}`);
  const F = safety.skor;
  // jendela basis
  const iB0 = Math.max(iHigh + 1, idxSampai(d.ts, t - p.basisMenit * 60e3));
  const iP0 = Math.max(iHigh + 1, idxSampai(d.ts, t - 2 * p.basisMenit * 60e3));
  if (iB0 >= i - 3) return gagal("jendela basis terlalu tipis");
  const lantaiBasis = minR(d.p, iB0, i), atap = maksR(d.p, iB0, i - 1);
  const lantaiSblm = iP0 < iB0 ? minR(d.p, iP0, iB0) : lantaiBasis, atapSblm = iP0 < iB0 ? maksR(d.p, iP0, iB0) : atap;
  // STAGE 5 STRUCTURE
  const sw = swingLows(d.p, iHigh + 1, i);
  const hl = sw.length >= 2 && d.p[sw[sw.length - 1]!]! > d.p[sw[sw.length - 2]!]! * 1.02;
  const ll = sw.length >= 2 && d.p[sw[sw.length - 1]!]! < d.p[sw[sw.length - 2]!]! * 0.98;
  let jml = 0, sum = 0; for (let k = iB0; k <= i; k++) { jml++; sum += d.p[k]!; }
  const kompresi = jml > 0 && (maksR(d.p, iB0, i) - lantaiBasis) / (sum / jml) <= p.kompresiMaks;
  const reclaimStruk = harga > atapSblm && harga > atap;
  const jebol = harga < lantaiSblm * 0.97;
  const C = jebol || (ll && !reclaimStruk) ? 0 : hl || kompresi || reclaimStruk ? 2 : 1;
  alasan.push(`struktur ${C === 2 ? (reclaimStruk ? "reclaim" : hl ? "higher-low" : "kompresi") : C === 1 ? "tidak jelas" : "jebol/lower-low"} (C${C})`);
  // STAGE 6 VOLUME
  const volNow = at(d.vol, i);
  let D: number;
  if (volHigh === null || volNow === null) D = 1;
  else {
    let volMin = Infinity; for (let k = iHigh; k <= i; k++) { const v = at(d.vol, k); if (v !== null) volMin = Math.min(volMin, v); }
    if (!Number.isFinite(volMin) || volMin <= 0) D = 1;
    else if (volNow < volHigh * 0.05) D = 0;
    else if (volMin <= volHigh * p.volKeringMaks && volNow >= volMin * p.volKembaliMin) D = 2;
    else if (volNow <= volMin * 1.02) D = 0;
    else D = 1;
  }
  alasan.push(`volume ${D === 2 ? "kering lalu permintaan kembali" : D === 1 ? "campur" : "hilang/distribusi"} (D${D})`);
  // STAGE 7 HOLDER FLOW (smart money per menit tidak ada → UNKNOWN, tidak menaikkan skor — hal. 7)
  const holdNow = at(d.hold, i), iH60 = idxSampai(d.ts, t - p.basisMenit * 60e3);
  const hold60 = iH60 >= 0 ? at(d.hold, iH60) : null;
  let E: number;
  if (holdNow === null || holdHigh === null || holdHigh <= 0) E = 1;
  else if (holdNow < holdHigh * p.holderJatuhMaks) E = 0;
  else if (holdNow >= holdHigh * 0.98 && (hold60 === null || holdNow >= hold60)) E = 2;
  else E = 1;
  alasan.push(`holder ${E === 2 ? "datar-ke-naik (akumulasi)" : E === 1 ? "campur/unknown" : "ambruk"} (E${E})`);
  // STAGE 3 PULLBACK QUALITY
  const dd = 1 - harga / priorHigh;
  let B: number;
  if (dd > p.ddMaks) { if (!(C === 2 && E === 2)) return gagal(`drawdown ${(dd * 100).toFixed(0)} % > ${(p.ddMaks * 100).toFixed(0)} % tanpa re-akumulasi luar biasa`); B = 1; }
  else if (dd >= p.ddSehatAtas) B = C === 2 && E === 2 ? 2 : 1;
  else if (dd >= p.ddMin) B = C === 2 || E === 2 ? 2 : 1;
  else B = 1;
  alasan.push(`drawdown ${(dd * 100).toFixed(0)} % (B${B})`);
  // STAGE 8 LIQUIDITY (peringkat)
  const liq60 = at(d.liq, Math.max(0, idxSampai(d.ts, t - p.basisMenit * 60e3)));
  const skorLiq = liqHigh !== null && liq < liqHigh * 0.5 ? 0 : liqHigh !== null && liq >= liqHigh * 0.8 && (liq60 === null || liq >= liq60 * 0.95) ? 2 : 1;
  // STAGE 9 & 12
  const skor = A + B + C + D + E + F;
  if (skor < p.skorMin) return { ...gagal(`skor ${skor}/12 < ${p.skorMin}`), skor, A, B, C, D, E, F, skorLiq, dd, priorHigh, rasioRun, alasan };
  // STAGE 11 ENTRY
  const volB0 = at(d.vol, iB0);
  const reclaim = reclaimStruk && (volNow === null || volB0 === null || volNow >= volB0);
  const dipDekat = harga <= lantaiBasis * p.dipAtas && lantaiBasis >= lantaiSblm * 0.97 && E === 2;
  if (!reclaim && !dipDekat) return { ...gagal("belum ada pemicu entry (bukan reclaim, bukan base-dip)"), skor, A, B, C, D, E, F, skorLiq, dd, priorHigh, rasioRun, alasan };
  // STAGE 12 & 13
  const lantai = lantaiBasis * (1 - p.bufferSlPct / 100);
  let tp1 = Infinity;
  for (let k = iHigh + 1; k <= i - 3; k++) {
    let lokal = true; for (let q = Math.max(iHigh + 1, k - 3); q <= Math.min(i, k + 3); q++) if (d.p[q]! > d.p[k]!) { lokal = false; break; }
    if (lokal && d.p[k]! > harga * 1.05) tp1 = Math.min(tp1, d.p[k]!);
  }
  if (!Number.isFinite(tp1) || tp1 >= priorHigh) tp1 = harga + (priorHigh - harga) / 2;
  return { lolos: true, tolak: null, skor, A, B, C, D, E, F, skorLiq, dd, priorHigh, rasioRun, lantai, tp1, tp2: priorHigh, mode: reclaim ? "reclaim" : "base-dip", alasan };
}

// ═══════════════════════════════ job ═══════════════════════════════
const qDeret = `SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, vol24h_usd vol, holder_count hold
                  FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd > 0 ORDER BY ts`;

export function muatDeret(tokenId: number, sejak: number): Deret {
  const rows = getDb().prepare(qDeret).all(tokenId, sejak) as Array<{ ts: number; p: number; mc: number | null; liq: number | null; vol: number | null; hold: number | null }>;
  return { ts: rows.map((r) => r.ts), p: rows.map((r) => r.p), mc: rows.map((r) => r.mc), liq: rows.map((r) => r.liq), vol: rows.map((r) => r.vol), hold: rows.map((r) => r.hold) };
}

export interface KandidatSW { token: TokenRow; hasil: HasilSW }
const posisiSwTerbuka = (): number => listOpenPositions().filter((pos) => kvGetJson<{ kode?: string }>(`uji_posisi_${pos.id}`, {}).kode === KODE_VARIAN_SW).length;

/** Pindai semesta & kembalikan kandidat terurut (Stage 10: skor → flow → struktur → likuiditas), maks `sw.maksKandidat`. */
export function pindaiSW(kini = Date.now()): KandidatSW[] {
  const cfg = getConfig().sw;
  const p = paramDariConfig();
  const sejak = kini - cfg.jendelaJam * 3600e3;
  const chains = cfg.chains.map((c) => c.toLowerCase());
  const ids = getDb().prepare(
    `SELECT DISTINCT t.id FROM tokens t JOIN token_snapshots s ON s.token_id = t.id
      WHERE lower(t.chain) IN (${chains.map(() => "?").join(",")}) AND s.ts >= ?`,
  ).all(...chains, kini - 30 * 60e3) as Array<{ id: number }>;
  const out: KandidatSW[] = [];
  for (const { id } of ids) {
    const token = getTokenById(id);
    if (!token) continue;
    const lahir = token.pair_created_at ?? token.first_seen_at ?? 0;
    if (lahir === 0) continue;
    const d = muatDeret(id, sejak);
    if (d.ts.length < 21) continue;
    const h = nilaiSW(d, lahir, nilaiSafetySW(token, p), p);
    if (h.lolos) out.push({ token, hasil: h });
  }
  out.sort((a, b) => b.hasil.skor - a.hasil.skor || b.hasil.E - a.hasil.E || b.hasil.C - a.hasil.C || b.hasil.skorLiq - a.hasil.skorLiq);
  return out.slice(0, cfg.maksKandidat);
}

const kartuMasuk = (k: KandidatSW, modal: number | null, posId: number | null): string => {
  const t = k.token, h = k.hasil;
  return [
    `🌊 SECOND WAVE ${posId !== null ? `(paper #${posId})` : "(pantau)"} $${t.symbol ?? "?"} · ${t.chain}`,
    `CA: ${t.address}`,
    `skor ${h.skor}/12 (prior ${h.A} · drawdown ${h.B} · struktur ${h.C} · volume ${h.D} · flow ${h.E} · safety ${h.F}), likuiditas ${h.skorLiq}/2`,
    `entry ${h.mode === "reclaim" ? "RECLAIM (resistance direbut, volume kembali)" : "BASE-DIP (masih di zona akumulasi, support bertahan)"} @ ${(t.price_usd ?? 0).toPrecision(4)}${modal !== null ? ` · $${modal}` : ""}`,
    `prior run ${h.rasioRun.toFixed(1)}× ke ${h.priorHigh.toPrecision(4)} · drawdown ${(h.dd * 100).toFixed(0)} %`,
    `alasan: ${h.alasan.join(" · ")}`,
    `INVALIDATION: lantai akumulasi ${h.lantai.toPrecision(4)} (konfirmasi 2 bacaan)`,
    `PLAN: TP1 ${h.tp1.toPrecision(4)} jual ${Math.round(getConfig().sw.tp1Porsi * 100)} % · TP2 ${h.tp2.toPrecision(4)} jual sisa · scale out, amankan modal, jangan dinikahi`,
  ].join("\n");
};

export interface RingkasTickSW { dinilai: number; kandidat: number; kartu: number; masuk: number; keluar: number }

let sibuk = false;
/** Job "second-wave" (60 dtk). */
export async function secondWaveTick(): Promise<RingkasTickSW | null> {
  if (sibuk) return null;
  sibuk = true;
  const ring: RingkasTickSW = { dinilai: 0, kandidat: 0, kartu: 0, masuk: 0, keluar: 0 };
  try {
    const cfg = getConfig().sw;
    if (!cfg.pindai && !cfg.aktif) return ring;
    const kini = Date.now();
    const kand = pindaiSW(kini);
    ring.dinilai = kand.length; ring.kandidat = kand.length;

    // ── kartu KELUAR untuk posisi SW yang sudah tutup ──
    const terbuka = new Set(listOpenPositions().map((pos) => pos.id));
    for (const kunci of kvGetJson<number[]>("sw_posisi_pantau", [])) {
      if (terbuka.has(kunci)) continue;
      const info = kvGetJson<{ symbol?: string; chain?: string; address?: string } | null>(`sw_pos_${kunci}`, null);
      if (info) {
        notifySinyal(`🌊 SECOND WAVE KELUAR (paper #${kunci}) $${info.symbol ?? "?"} · ${info.chain ?? "?"}\nCA: ${info.address ?? "?"}\nposisi ditutup — lihat laporan varian SW.`);
        kvDel(`sw_pos_${kunci}`);
        ring.keluar++;
      }
    }
    kvSetJson("sw_posisi_pantau", kvGetJson<number[]>("sw_posisi_pantau", []).filter((id) => terbuka.has(id)));

    for (const k of kand) {
      const t = k.token;
      const kunciKartu = `sw_kartu_${t.id}`;
      const lalu = Number(kvGet(kunciKartu) ?? 0);
      const bolehKartu = kini - lalu > cfg.kartuThrottleJam * 3600e3;

      // ── posisi paper (hanya bila sw.aktif) ──
      let posId: number | null = null, modal: number | null = null;
      if (cfg.aktif) {
        const kunciUji = `uji_${KODE_VARIAN_SW}_${t.id}`;
        const maks = Math.min(cfg.maksPosisi, getConfig().uji.maksPerVarian);
        if (kvGet(kunciUji) === null && posisiSwTerbuka() < maks) {
          kvSet(kunciUji, String(kini));
          modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
          const naikTp1 = ((k.hasil.tp1 / (t.price_usd ?? k.hasil.tp1)) - 1) * 100;
          const naikTp2 = ((k.hasil.tp2 / (t.price_usd ?? k.hasil.tp2)) - 1) * 100;
          const plan: TradePlan = {
            capitalUsd: modal,
            rungs: [{ label: "UJI_SW", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
            slPct: cfg.lantaiKerasPct,
            slStrukturalPrice: k.hasil.lantai,
            tps: [{ naikPct: Math.max(5, naikTp1), jualPorsi: cfg.tp1Porsi }, { naikPct: Math.max(10, naikTp2), jualPorsi: 1 }],
            trailingPct: null,
            expiresAtMs: kini + 3600e3,
            hargaSaatRencana: t.price_usd ?? 0,
            catatan: [`Uji varian SW (second wave, PDF mage): skor ${k.hasil.skor}/12, ${k.hasil.mode}, prior run ${k.hasil.rasioRun.toFixed(1)}×, drawdown ${(k.hasil.dd * 100).toFixed(0)} %. Invalidation lantai akumulasi ${k.hasil.lantai.toPrecision(4)}, TP1 ${k.hasil.tp1.toPrecision(4)} jual ${Math.round(cfg.tp1Porsi * 100)} %, TP2 ${k.hasil.tp2.toPrecision(4)} jual sisa.`],
          };
          const pos = await bukaPosisiUji(t, plan, KODE_VARIAN_SW);
          if (!pos) { kvDel(kunciUji); logger.info(`SW $${t.symbol ?? "?"}: bukaPosisiUji menolak`); }
          else {
            posId = pos.id;
            kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_VARIAN_SW, timeStopMenit: cfg.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 0, lantaiProfitPct: 0 });
            kvSetJson(`sw_pos_${pos.id}`, { symbol: t.symbol, chain: t.chain, address: t.address });
            kvSetJson("sw_posisi_pantau", [...kvGetJson<number[]>("sw_posisi_pantau", []), pos.id]);
            ring.masuk++;
            notify(`🌊 Varian SW (paper) $${t.symbol ?? "?"} (${t.chain}) #${pos.id} $${modal} — skor ${k.hasil.skor}/12, ${k.hasil.mode}.`);
          }
        }
      }
      if (bolehKartu || posId !== null) {
        notifySinyal(kartuMasuk(k, modal, posId));
        catatSinyal({ tokenId: t.id, sumber: `second-wave:${k.hasil.mode ?? "?"}`, kekuatan: k.hasil.skor, detail: k.hasil.alasan.join("; ") });
        kvSet(kunciKartu, String(kini));
        ring.kartu++;
      }
    }
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "secondWaveTick gagal");
    return ring;
  } finally {
    sibuk = false;
  }
}
