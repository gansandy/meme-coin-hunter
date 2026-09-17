// KELUARGA R (17 Sep 2026) — "KOL BUY HANYA PEMICU: ENTRY KITA DI RETEST HARGA ENTRY KOL / SUPPORT, MAKS 120 DTK".
//
// Spesifikasi user (apa adanya): "Saat KOL/smart wallet entry, jangan langsung ikut beli jika harga sudah naik
// karena FOMO. Pola: KOL buy → FOMO naik → retrace ke sekitar harga entry KOL/support → baru lanjut naik. Retrace
// terjadi dalam hitungan detik sampai maks ±2 menit. Aturan: catat harga & waktu entry KOL; tunggu maks 120 dtk;
// jika harga kembali ke area entry KOL atau support valid di sekitarnya, baru entry; jika terus naik dan tidak
// kembali dalam 2 menit, skip."
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-r.ts
//   opsi: --hari 15 --kini <ms> --jeda 45 --modal 40,8 --keluarga KOL-RH,AP --tulis 0 --out docs/riset/hasil-r
//
// ATURAN KEJUJURAN (sama dengan lib-bt & bt-o, tidak ada yang dilonggarkan):
//   • titik masuk hanya dari informasi yang sudah ada saat itu — tidak ada look-ahead, titik;
//   • fee nyata per chain (FEE_DEFAULT) + slippage 1,5 %/sisi + biaya tetap tiap beli DAN tiap jual;
//   • SL/trailing diisi di harga TERBURUK: min(harga titik, harga lantai);
//   • aturan lolos dipakai APA ADANYA lewat evaluasi() lib-bt;
//   • `tengah` = MEDIAN waktu masuk keluarga+strategi itu;
//   • posisi yang ditutup "data putus"/"akhir data" (aturan PENGUKURAN, bukan aturan dagang) DIBUANG dari angka
//     utama — jebakan riset O; angka "termasuk pengukuran" tetap dicetak di json sebagai pembanding;
//   • kontrol acak = masuk acak dalam 60 menit SESUDAH sinyal (satu-satunya kontrol yang bisa dijalankan live);
//   • dampak harga (price impact) DIABAIKAN.
//
// BATAS RESOLUSI (baca hasil-m.md §2): `token_snapshots` berjarak ±60 dtk. Skrip ini MENGUKUR resolusi per sinyal
// dan melaporkan bucket mana yang benar-benar terukur. Sumber harga kedua: `rh_tape.price` (harga per trade,
// resolusi detik, hanya Robinhood). `wb_tape` TIDAK punya jumlah token (hanya `amountNative` SOL + usd) sehingga
// TIDAK bisa memberi harga token Solana — dipakai hanya sebagai tape beli/jual untuk deteksi support.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, evaluasi, f1, FEE_DEFAULT, simulasiLengkap,
  type Exit, type Evaluasi, type Fee, type Snap, type Trade,
} from "./lib-bt.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup } from "../keputusan/support.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const HARI = argN("hari", 15);
const DARI = KINI - HARI * 86400e3;
const JEDA = argN("jeda", 45) * 1000;              // latensi masuk baseline (entry langsung)
const MODALS = argS("modal", "40,8").split(",").map(Number);
const TULIS = argN("tulis", 1) === 1;
const OUT = argS("out", "docs/riset/hasil-r");
const FILTER_KEL = argS("keluarga", "");
const JENDELA_JAM = 12;                            // horizon jalur; exit terpanjang ts 6 j
const MIN_N = 30;
const TOL = [0, 3, 5];                             // toleransi "area entry KOL" (%)
const BUCKET = [10, 30, 60, 120, 300];             // jendela tunggu (dtk)

// ═══════════════════════════════════ jalur harga gabungan per token ═══════════════════════════════════
// titik = snapshot (±60 dtk, semua chain) + trade rh_tape (resolusi detik, Robinhood). `det` = titik dari tape.
interface Jalur { ts: Float64Array; p: Float64Array; det: Uint8Array }
const qSnap = db.prepare("SELECT ts, price_usd p FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts");
const qTape = db.prepare("SELECT ts_ms ts, price p FROM rh_tape WHERE lower(token) = ? AND ts_ms BETWEEN ? AND ? AND price > 0 ORDER BY ts_ms");
const alamatTok = new Map<number, { chain: string; addr: string }>();
for (const r of db.prepare("SELECT id, chain, lower(address) addr FROM tokens").all() as Array<{ id: number; chain: string; addr: string }>) alamatTok.set(r.id, r);

const jalurCache = new Map<number, Jalur>();
const jalurSnapCache = new Map<number, Jalur>();
function bangun(tokenId: number, pakaiTape: boolean): Jalur {
  const meta = alamatTok.get(tokenId);
  const rows = qSnap.all(tokenId, DARI - 2 * 86400e3, KINI) as Array<{ ts: number; p: number }>;
  const titik: Array<{ ts: number; p: number; det: number }> = rows.map((r) => ({ ts: r.ts, p: r.p, det: 0 }));
  if (pakaiTape && meta && meta.chain === "robinhood") {
    for (const t of qTape.all(meta.addr, DARI - 2 * 86400e3, KINI) as Array<{ ts: number; p: number }>) titik.push({ ts: t.ts, p: t.p, det: 1 });
  }
  titik.sort((a, b) => a.ts - b.ts || a.det - b.det);
  return {
    ts: Float64Array.from(titik.map((t) => t.ts)), p: Float64Array.from(titik.map((t) => t.p)),
    det: Uint8Array.from(titik.map((t) => t.det)),
  };
}
function jalur(tokenId: number): Jalur { let j = jalurCache.get(tokenId); if (!j) { j = bangun(tokenId, true); jalurCache.set(tokenId, j); } return j; }
function jalurSnap(tokenId: number): Jalur { let j = jalurSnapCache.get(tokenId); if (!j) { j = bangun(tokenId, false); jalurSnapCache.set(tokenId, j); } return j; }

function idxSebelum(ts: Float64Array, waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= waktu) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
function idxSesudah(ts: Float64Array, waktu: number): number {
  let lo = 0, hi = ts.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! >= waktu) { out = m; hi = m - 1; } else lo = m + 1; }
  return out;
}

// ═══════════════════════════════════ mesin exit (salinan simO riset O, sudah dicek = lib-bt) ═══════════════════════════════════
interface ExitR {
  kode: string; nama: string; sl: number | null; tp: Array<{ naik: number; porsi: number }>;
  trailTp: number | null; impasTP: boolean; tsJam: number; tsLibMnt: number | null;
}
function simR(j: Jalur, i0: number, iEnd: number, x: ExitR, modal: number, fee: Fee, pakaiFee = true): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const TS = j.ts, P = j.p;
  const hargaMasuk = P[i0]! * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, nTp = 0;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = TS[i0]!;
  const batas = mulai + x.tsJam * 3600e3;
  const slDasar = x.sl === null ? 0 : hargaMasuk * (1 - x.sl / 100);
  const selesai = (t: number, alasan: string): Trade => ({ pada: mulai, keluar: t, net: kas - modal, netTanpaFee: 0, alasan });
  for (let i = i0 + 1; i <= iEnd; i++) {
    const p = P[i]!, t = TS[i]!;
    if (t - TS[i - 1]! > 15 * 60e3) { jual(P[i - 1]!, 1); return selesai(TS[i - 1]!, "data putus"); }
    let lantai = slDasar, sebab = "SL";
    if (nTp > 0 && x.trailTp !== null) { const v = puncak * (1 - x.trailTp / 100); if (v > lantai) { lantai = v; sebab = "trailing"; } }
    if (nTp > 0 && x.impasTP && hargaMasuk > lantai) { lantai = hargaMasuk; sebab = "lantai impas"; }
    if (lantai > 0 && p <= lantai) { jual(Math.min(p, lantai), 1); return selesai(t, sebab); }
    for (let k = nTp; k < x.tp.length; k++) {
      const tgt = hargaMasuk * (1 + x.tp[k]!.naik / 100);
      if (p < tgt) break;
      jual(tgt, x.tp[k]!.porsi); nTp = k + 1;
      if (sisa <= 1e-12) return selesai(t, "TP");
    }
    if (p > puncak) puncak = p;
    if (x.tsLibMnt !== null && nTp === 0 && t - mulai >= x.tsLibMnt * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return selesai(t, "time stop"); }
    if (t >= batas) { jual(p, 1); return selesai(t, "time stop"); }
  }
  if (sisa > 0) jual(P[iEnd]!, 1);
  return selesai(TS[iEnd]!, "akhir data");
}

// Grid exit kecil (perintah direktur): exit baku AP hasil-o, exit v2 Robinhood (config f4sExit), scalp TP+30/SL−15.
const GRID_R: ExitR[] = [
  { kode: "AP-o", nama: "SL35 TP+500 jual 100 % ts6j (hasil-o, varian ber-SL35)", sl: 35, tp: [{ naik: 500, porsi: 1 }], trailTp: null, impasTP: false, tsJam: 6, tsLibMnt: null },
  { kode: "AP-o50", nama: "SL50 TP+300 jual 100 % ts6j (kandidat terbaik hasil-o)", sl: 50, tp: [{ naik: 300, porsi: 1 }], trailTp: null, impasTP: false, tsJam: 6, tsLibMnt: null },
  { kode: "RHv2", nama: "exit v2 RH: SL30 TP+80 jual 50 %, TP+150 jual 50 % sisa, trailing 40 ts240m", sl: 30, tp: [{ naik: 80, porsi: 0.5 }, { naik: 150, porsi: 0.5 }], trailTp: 40, impasTP: false, tsJam: 4, tsLibMnt: 240 },
  { kode: "scalp", nama: "scalp: SL15 TP+30 jual 100 % ts1j", sl: 15, tp: [{ naik: 30, porsi: 1 }], trailTp: null, impasTP: false, tsJam: 1, tsLibMnt: null },
  { kode: "baku", nama: "baku AP live: SL25 TP+150 jual 50 % trailing 30 time stop 60 mnt", sl: 25, tp: [{ naik: 150, porsi: 0.5 }], trailTp: 30, impasTP: true, tsJam: 6, tsLibMnt: 60 },
];
/** Tetangga exit (satu langkah per sumbu) untuk kriteria "≥ 3/4 tetangga > 0" lib-bt. */
function tetanggaR(x: ExitR): [ExitR, ExitR, ExitR, ExitR] {
  const a: ExitR = { ...x, tsJam: x.tsJam >= 6 ? 12 : x.tsJam * 2, tsLibMnt: x.tsLibMnt === null ? null : x.tsLibMnt * 2 };
  const b: ExitR = { ...x, sl: x.sl === null ? 35 : x.sl >= 50 ? 40 : x.sl + 10 };
  const c: ExitR = { ...x, tp: x.tp.map((t, i) => (i === 0 ? { ...t, naik: Math.round(t.naik * 1.5) } : t)) };
  const d: ExitR = { ...x, trailTp: x.trailTp === null ? 50 : x.trailTp >= 70 ? 40 : x.trailTp + 10 };
  return [a, b, c, d];
}
const X_BASIS: Exit = { sl: 100, tp1: 100, porsi: 0.5, trail: 40, ts: 60 };
const slotTetangga = (xx: Exit): number => (xx.ts === 240 ? 0 : xx.sl === 35 ? 1 : xx.tp1 === 150 ? 2 : xx.trail === 45 ? 3 : -1);

// ═══════════════════════════════════ keluarga sinyal ═══════════════════════════════════
interface Sinyal { chain: string; tokenId: number; t0: number; p0Alert: number | null; handle?: string; sym?: string | null }
interface Keluarga { kode: string; nama: string; aturan: string; sinyal: Sinyal[] }

interface Al { pada: number; handle: string; chain: string; tokenId: number; sym: string | null; harga: number | null }
const alerts = db.prepare(
  `SELECT a.pada, lower(a.handle) handle, a.chain, a.symbol sym, a.harga, t.id tokenId
     FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
    WHERE a.arah = 'beli' AND a.pada > ? AND a.pada <= ? AND a.chain IN ('solana','robinhood') ORDER BY a.pada`,
).all(DARI, KINI) as Al[];

const kvGet = (k: string): string | null => (db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null;
const INTI = new Set<string>(JSON.parse(kvGet("trader_inti") ?? "[]") as string[]);
const edgeHandle = (chain: string): string[] => {
  const v = kvGet(`edge_trader_${chain}`); if (!v) return [];
  try { return ((JSON.parse(v) as { lolos?: Array<{ handle: string }> }).lolos ?? []).map((x) => x.handle.toLowerCase()); } catch { return []; }
};
const EDGE_SOL = edgeHandle("solana");
const keSinyal = (aa: Al[]): Sinyal[] => aa.map((a) => ({ chain: a.chain, tokenId: a.tokenId, t0: a.pada, p0Alert: a.harga && a.harga > 0 ? a.harga : null, handle: a.handle, sym: a.sym }));

/** AP — post PERTAMA sebuah CA di caller_post, chat fomomulti, token solana yang sudah dikenal sebelum post. */
function apSinyal(): Sinyal[] {
  const semua = db.prepare("SELECT lower(ca) ca, chat, pada FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chat: string; pada: number }>;
  const pertama = new Map<string, { ca: string; chat: string; pada: number }>();
  for (const p of semua) if (!pertama.has(p.ca)) pertama.set(p.ca, p);
  const stmtTok = db.prepare("SELECT id, first_seen_at fs FROM tokens WHERE lower(address) = ? AND chain = 'solana' ORDER BY first_seen_at ASC LIMIT 1");
  const out: Sinyal[] = [];
  for (const p of pertama.values()) {
    if (p.chat !== "fomomulti") continue;
    const tok = stmtTok.get(p.ca) as { id: number; fs: number } | undefined;
    if (!tok || !(tok.fs < p.pada)) continue;
    out.push({ chain: "solana", tokenId: tok.id, t0: p.pada, p0Alert: null });   // caller_post tidak menyimpan harga
  }
  return out.sort((a, b) => a.t0 - b.t0);
}

const KELUARGA: Keluarga[] = [
  { kode: "KOL-SOL", nama: "semua alert beli KOL, Solana", aturan: "kol_alert arah=beli chain=solana", sinyal: keSinyal(alerts.filter((a) => a.chain === "solana")) },
  { kode: "KOL-RH", nama: "semua alert beli KOL, Robinhood", aturan: "kol_alert arah=beli chain=robinhood", sinyal: keSinyal(alerts.filter((a) => a.chain === "robinhood")) },
  { kode: "INTI-SOL", nama: "handle inti (kv trader_inti), Solana", aturan: `alert beli ${INTI.size} handle inti, solana`, sinyal: keSinyal(alerts.filter((a) => a.chain === "solana" && INTI.has(a.handle))) },
  { kode: "INTI-RH", nama: "handle inti (kv trader_inti), Robinhood", aturan: `alert beli ${INTI.size} handle inti, robinhood`, sinyal: keSinyal(alerts.filter((a) => a.chain === "robinhood" && INTI.has(a.handle))) },
  { kode: "AP", nama: "post pertama grup alpha fomomulti, Solana", aturan: "post PERTAMA sebuah CA di caller_post, chat=fomomulti, token solana first_seen_at < post", sinyal: apSinyal() },
  { kode: "EDGE-SOL", nama: `handle edge Solana (${EDGE_SOL.join(", ") || "—"}) = rugdalio`, aturan: "alert beli dari kv edge_trader_solana.lolos", sinyal: keSinyal(alerts.filter((a) => a.chain === "solana" && EDGE_SOL.includes(a.handle))) },
];

// ═══════════════════════════════════ BAGIAN A — statistik retrace ═══════════════════════════════════
// Dua ukuran berbeda yang TIDAK boleh dicampur:
//   • "areaEntry"  — ada titik harga ≤ P0 × (1+tol) di (T0, T0+W]. Ini yang bisa dipakai aturan dagang.
//   • "retraceKetat" — harga lebih dulu NAIK di atas P0 × (1+tol) lalu KEMBALI ke ≤ P0 × (1+tol) di jendela itu.
// Dan satu ukuran kejujuran: "terukur" — apakah ada titik harga sama sekali di jendela itu. Bila tidak ada,
// jawabannya BUKAN "tidak retrace" melainkan TIDAK DIKETAHUI.
interface StatSinyal {
  chain: string; tokenId: number; t0: number; p0: number; p0Dari: "alert" | "snapshot";
  nTitik120: number; nTitikDetik120: number; resolusiDtk: number | null;   // jarak median antar titik 0–300 dtk
  terukur: Record<number, boolean>;
  area: Record<string, { ada: boolean; pada: number | null; harga: number | null }>;   // key `${tol}|${W}`
  ketat: Record<string, boolean>;
  maksSebelum: Record<number, number | null>;    // puncak/P0 di (T0, T0+W]  = ukuran FOMO
  lari: boolean;                                 // tidak pernah kembali ke P0×1.05 dalam 300 dtk (padahal terukur)
}
function statistikRetrace(s: Sinyal): StatSinyal | null {
  const j = jalur(s.tokenId);
  if (j.ts.length < 3) return null;
  const iPrev = idxSebelum(j.ts, s.t0);
  const p0Snap = iPrev >= 0 && s.t0 - j.ts[iPrev]! <= 60 * 60e3 ? j.p[iPrev]! : null;
  const p0 = s.p0Alert ?? p0Snap;
  if (!p0 || !(p0 > 0)) return null;
  const iMulai = idxSesudah(j.ts, s.t0 + 1);
  const st: StatSinyal = {
    chain: s.chain, tokenId: s.tokenId, t0: s.t0, p0, p0Dari: s.p0Alert ? "alert" : "snapshot",
    nTitik120: 0, nTitikDetik120: 0, resolusiDtk: null, terukur: {}, area: {}, ketat: {}, maksSebelum: {}, lari: false,
  };
  const dalam: Array<{ ts: number; p: number; det: number }> = [];
  if (iMulai >= 0) for (let i = iMulai; i < j.ts.length && j.ts[i]! <= s.t0 + 300e3; i++) dalam.push({ ts: j.ts[i]!, p: j.p[i]!, det: j.det[i]! });
  st.nTitik120 = dalam.filter((d) => d.ts <= s.t0 + 120e3).length;
  st.nTitikDetik120 = dalam.filter((d) => d.ts <= s.t0 + 120e3 && d.det === 1).length;
  if (dalam.length >= 2) {
    const g: number[] = []; for (let i = 1; i < dalam.length; i++) g.push((dalam[i]!.ts - dalam[i - 1]!.ts) / 1000);
    g.sort((a, b) => a - b); st.resolusiDtk = +g[Math.floor(g.length / 2)]!.toFixed(1);
  }
  for (const W of BUCKET) {
    const sub = dalam.filter((d) => d.ts <= s.t0 + W * 1000);
    st.terukur[W] = sub.length > 0;
    st.maksSebelum[W] = sub.length ? +(Math.max(...sub.map((d) => d.p)) / p0).toFixed(4) : null;
    for (const tol of TOL) {
      const amb = p0 * (1 + tol / 100);
      const hit = sub.find((d) => d.p <= amb) ?? null;
      st.area[`${tol}|${W}`] = { ada: !!hit, pada: hit ? +((hit.ts - s.t0) / 1000).toFixed(0) : null, harga: hit ? hit.p : null };
      // ketat: harus ada titik > ambang LEBIH DULU, baru titik ≤ ambang
      let naikDulu = false, ketat = false;
      for (const d of sub) { if (d.p > amb) naikDulu = true; else if (naikDulu) { ketat = true; break; } }
      st.ketat[`${tol}|${W}`] = ketat;
    }
  }
  st.lari = !!st.terukur[300] && !st.area[`5|300`]!.ada;
  return st;
}

// ═══════════════════════════════════ BAGIAN B — apakah retest menyentuh support? ═══════════════════════════════════
const qWb = db.prepare("SELECT ts_ms ts, lower(wallet) wallet, side, usd FROM wb_tape WHERE lower(token_address) = ? AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms");
const qRh = db.prepare("SELECT ts_ms ts, lower(wallet) wallet, side, usd FROM rh_tape WHERE lower(token) = ? AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms");
function tapeUntukSupport(tokenId: number, dari: number, sampai: number): TxTapeSup[] {
  const meta = alamatTok.get(tokenId); if (!meta) return [];
  const q = meta.chain === "robinhood" ? qRh : qWb;
  return (q.all(meta.addr, dari, sampai) as Array<{ ts: number; wallet: string; side: string; usd: number }>)
    .map((r) => ({ ts: r.ts, wallet: r.wallet ?? "?", side: r.side === "sell" ? "sell" as const : "buy" as const, usd: r.usd }));
}
/** Support sederhana yang bisa dihitung dari snapshot saja (selalu tersedia) + modul keputusan/support.ts. */
interface CekSupport {
  low15: number | null; vwap15: number | null; konsolLo: number | null; konsolHi: number | null;
  nBar: number; zonaValid: boolean; zonaSkor: number | null; zonaLo: number | null; zonaHi: number | null; struktur: string;
  sentuhLow15: boolean; sentuhVwap15: boolean; sentuhKonsol: boolean; sentuhZona: boolean;
  hargaRetest: number; jarakZonaPct: number | null;
}
function cekSupport(s: Sinyal, hargaRetest: number): CekSupport | null {
  const j = jalurSnap(s.tokenId);                                   // bar 1 mnt murni snapshot (tanpa tape) agar seragam
  const iAkhir = idxSebelum(j.ts, s.t0);
  if (iAkhir < 0) return null;
  const bar: BarHarga[] = [];
  for (let i = 0; i <= iAkhir; i++) { if (j.ts[i]! < s.t0 - 120 * 60e3) continue; bar.push({ ts: j.ts[i]!, harga: j.p[i]! }); }
  if (bar.length < 5) return null;
  const b15 = bar.filter((b) => b.ts >= s.t0 - 15 * 60e3);
  const low15 = b15.length ? Math.min(...b15.map((b) => b.harga)) : null;
  const vwap15 = b15.length ? b15.reduce((a, b) => a + b.harga, 0) / b15.length : null;   // tanpa volume per bar → rata-rata
  // zona konsolidasi pra-impuls: 6 bar terakhir sebelum kenaikan ≥ 25 % dalam 5 bar
  let konsolLo: number | null = null, konsolHi: number | null = null;
  for (let i = bar.length - 1; i >= 6; i--) {
    const naik = bar[i]!.harga / Math.min(...bar.slice(Math.max(0, i - 5), i).map((b) => b.harga));
    if (naik >= 1.25) {
      const blok = bar.slice(Math.max(0, i - 11), Math.max(1, i - 5)).map((b) => b.harga);
      if (blok.length >= 4) { konsolLo = Math.min(...blok); konsolHi = Math.max(...blok); }
      break;
    }
  }
  const tape = tapeUntukSupport(s.tokenId, s.t0 - 120 * 60e3, s.t0);
  const hs = deteksiSupport(bar, tape, s.t0);
  const z = zonaAktif(hs, 40, 100) ?? hs.zona.find((zz) => zz.valid) ?? null;   // zona valid berskor tertinggi
  const dekat = (a: number | null, b: number, tolPct = 3) => a !== null && a > 0 && Math.abs(b - a) / a <= tolPct / 100;
  return {
    low15, vwap15, konsolLo, konsolHi, nBar: bar.length,
    zonaValid: !!z, zonaSkor: z ? +z.skor.toFixed(1) : null, zonaLo: z?.lo ?? null, zonaHi: z?.hi ?? null, struktur: hs.struktur,
    sentuhLow15: dekat(low15, hargaRetest, 3) || (low15 !== null && hargaRetest <= low15 * 1.03),
    sentuhVwap15: dekat(vwap15, hargaRetest, 3),
    sentuhKonsol: konsolLo !== null && konsolHi !== null && hargaRetest >= konsolLo * 0.97 && hargaRetest <= konsolHi * 1.03,
    sentuhZona: !!z && hargaRetest >= z.lo * 0.97 && hargaRetest <= z.hi * 1.03,
    hargaRetest, jarakZonaPct: z ? +(((hargaRetest - z.tengah) / z.tengah) * 100).toFixed(1) : null,
  };
}

// ═══════════════════════════════════ BAGIAN D — 3 strategi masuk ═══════════════════════════════════
// Lima strategi. Tiga yang diminta direktur + DUA pembanding kejujuran yang wajib, karena tanpa keduanya
// perbandingan "langsung vs tunggu" palsu:
//   • "langsungSub" — entry LANGSUNG tetapi hanya pada sinyal yang jendela tunggunya TERUKUR (ada ≥ 1 pengamatan
//     harga di 120 dtk pertama). Tanpa ini, "retest" dibandingkan dengan populasi sinyal yang BERBEDA: sinyal yang
//     tokennya sedang dipantau rapat (punya posisi paper terbuka) vs semua sinyal. Selisihnya bisa seluruhnya
//     berasal dari pemilihan sampel, bukan dari menunggu.
//   • "retest103-120d" — aturan retest SAMA, tetapi masuk di pengamatan BERIKUTNYA sesudah pemicu (jeda eksekusi
//     ±60 dtk). Bila untungnya lenyap, yang kita tangkap hanyalah cekungan sesaat umpan harga (noise), bukan pola.
type Strategi = "langsung" | "langsungSub" | "retest103-120" | "retest103-120d" | "retest105-300";
const STRATEGI: Strategi[] = ["langsung", "langsungSub", "retest103-120", "retest103-120d", "retest105-300"];
interface Masuk { s: Sinyal; j: Jalur; i0: number; iEnd: number; fee: Fee }
/** Titik masuk untuk satu strategi; null = sinyal DI-SKIP oleh aturan (bukan "hilang karena data"). */
function titikMasuk(s: Sinyal, st: Strategi, statP0: number | null): { i0: number; j: Jalur } | null | "tanpaData" {
  const j = jalur(s.tokenId);
  if (j.ts.length < 3) return "tanpaData";
  if (st === "langsung") { const i = idxSesudah(j.ts, s.t0 + JEDA); return i < 0 ? "tanpaData" : { i0: i, j }; }
  const p0 = statP0;
  if (!p0 || !(p0 > 0)) return "tanpaData";
  const tol = st === "retest105-300" ? 1.05 : 1.03;
  const W = st === "retest105-300" ? 300e3 : 120e3;
  const iA = idxSesudah(j.ts, s.t0 + 1);
  if (iA < 0 || j.ts[iA]! > s.t0 + W) return "tanpaData";        // tidak ada satu pun pengamatan di jendela tunggu
  if (st === "langsungSub") { const i = idxSesudah(j.ts, s.t0 + JEDA); return i < 0 ? "tanpaData" : { i0: i, j }; }
  for (let i = iA; i < j.ts.length && j.ts[i]! <= s.t0 + W; i++) {
    if (j.p[i]! > p0 * tol) continue;
    if (st !== "retest103-120d") return { i0: i, j };
    return i + 1 < j.ts.length ? { i0: i + 1, j } : "tanpaData";  // jeda eksekusi: pengamatan berikutnya
  }
  return null;                                                   // terukur, tetapi tidak pernah kembali → SKIP
}
function siapkan(kel: Keluarga, st: Strategi, p0: Map<number, number>): { masuk: Masuk[]; nSkip: number; nTanpaData: number } {
  const masuk: Masuk[] = []; let nSkip = 0, nTanpaData = 0;
  for (let k = 0; k < kel.sinyal.length; k++) {
    const s = kel.sinyal[k]!;
    const r = titikMasuk(s, st, p0.get(k) ?? null);
    if (r === null) { nSkip++; continue; }
    if (r === "tanpaData") { nTanpaData++; continue; }
    const iEnd = idxSebelum(r.j.ts, r.j.ts[r.i0]! + JENDELA_JAM * 3600e3);
    if (iEnd - r.i0 < 2) { nTanpaData++; continue; }
    masuk.push({ s, j: r.j, i0: r.i0, iEnd, fee: FEE_DEFAULT[s.chain] ?? FEE_DEFAULT.solana! });
  }
  masuk.sort((a, b) => a.j.ts[a.i0]! - b.j.ts[b.i0]!);
  return { masuk, nSkip, nTanpaData };
}

const ALASAN_UKUR = new Set(["data putus", "akhir data"]);
interface Baris {
  keluarga: string; strategi: Strategi; exit: string; exitNama: string; modal: number; buangUkur: boolean;
  nSinyal: number; nSkip: number; pctSkip: number; nTanpaData: number;
  n: number; nToken: number; menangPct: number; total: number; perPos: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; nP1: number; nP2: number; tetangga: number[]; hariTerbesarPct: number;
  top3PctNet: number; dd: number; tanpaFee: number; median: number; tahanMntMedian: number;
  alasan: Record<string, number>; netPerAlasan: Record<string, number>; lolos: boolean; kenapa: string;
}
function uji(kel: Keluarga, st: Strategi, sp: { masuk: Masuk[]; nSkip: number; nTanpaData: number }, x: ExitR, modal: number, buangUkur: boolean): Baris {
  const jalankan = (xx: ExitR, pakaiFee = true): Trade[] => {
    const t = sp.masuk.map((m) => simR(m.j, m.i0, m.iEnd, xx, modal, m.fee, pakaiFee));
    return buangUkur ? t.filter((v) => !ALASAN_UKUR.has(v.alasan)) : t;
  };
  const tet = tetanggaR(x);
  const ulang = (xx: Exit): Trade[] => { const sl = slotTetangga(xx); return jalankan(sl < 0 ? x : tet[sl]!); };
  const penuh = sp.masuk.map((m) => simR(m.j, m.i0, m.iEnd, x, modal, m.fee, true));
  const tanpaFee = sp.masuk.map((m) => simR(m.j, m.i0, m.iEnd, x, modal, m.fee, false));
  for (let i = 0; i < penuh.length; i++) penuh[i]!.netTanpaFee = tanpaFee[i]!.net;
  const trades = buangUkur ? penuh.filter((v) => !ALASAN_UKUR.has(v.alasan)) : penuh;
  const w = sp.masuk.map((m) => m.j.ts[m.i0]!);
  const tengah = w[Math.floor(w.length / 2)] ?? KINI;
  const ev: Evaluasi = evaluasi(trades, ulang, X_BASIS, tengah, MIN_N);
  const urut = [...trades].sort((a, b) => b.net - a.net);
  const top3 = urut.slice(0, 3).reduce((a, b) => a + b.net, 0);
  const netPerAlasan: Record<string, number> = {};
  for (const t of trades) netPerAlasan[t.alasan] = +(((netPerAlasan[t.alasan] ?? 0) + t.net).toFixed(2));
  const tahan = trades.map((t) => (t.keluar - t.pada) / 60e3).sort((a, b) => a - b);
  return {
    keluarga: kel.kode, strategi: st, exit: x.kode, exitNama: x.nama, modal, buangUkur,
    nSinyal: kel.sinyal.length, nSkip: sp.nSkip, pctSkip: +((sp.nSkip / Math.max(1, kel.sinyal.length)) * 100).toFixed(1), nTanpaData: sp.nTanpaData,
    n: ev.n, nToken: new Set(sp.masuk.map((m) => m.s.tokenId)).size, menangPct: +(ev.menang * 100).toFixed(1),
    total: +ev.total.toFixed(2), perPos: +(ev.total / Math.max(1, ev.n)).toFixed(3), tanpaTerbaik: +ev.tanpaTerbaik.toFixed(2),
    paruh1: +ev.paruh1.tanpaTerbaik.toFixed(2), paruh2: +ev.paruh2.tanpaTerbaik.toFixed(2), nP1: ev.paruh1.n, nP2: ev.paruh2.n,
    tetangga: ev.tetangga.map((v) => +v.toFixed(1)), hariTerbesarPct: +ev.hariTerbesarPct.toFixed(0),
    top3PctNet: ev.total > 0 ? +((top3 / ev.total) * 100).toFixed(1) : 0, dd: +ev.dd.toFixed(2), tanpaFee: +ev.tanpaFee.toFixed(2),
    median: +ev.median.toFixed(3), tahanMntMedian: +(tahan[Math.floor(tahan.length / 2)] ?? 0).toFixed(1),
    alasan: ev.alasan, netPerAlasan, lolos: ev.lolos, kenapa: ev.kenapa,
  };
}

// ═══════════════════════════════════ cek mesin: simR vs simulasi() lib-bt ═══════════════════════════════════
const cekMesin = (() => {
  const xLib: Exit = { sl: 35, tp1: 150, porsi: 0.5, trail: 45, ts: 100000 };
  const xR: ExitR = { kode: "cek", nama: "cek", sl: 35, tp: [{ naik: 150, porsi: 0.5 }], trailTp: 45, impasTP: true, tsJam: 1e6, tsLibMnt: null };
  let n = 0, beda = 0, maks = 0;
  for (const s of KELUARGA.find((k) => k.kode === "KOL-SOL")!.sinyal.slice(0, 400)) {
    const j = jalurSnap(s.tokenId);
    const i0 = idxSesudah(j.ts, s.t0 + JEDA); if (i0 < 0) continue;
    const iEnd = idxSebelum(j.ts, j.ts[i0]! + 6 * 3600e3); if (iEnd - i0 < 2) continue;
    const arr: Snap[] = []; for (let i = 0; i <= iEnd; i++) arr.push({ ts: j.ts[i]!, p: j.p[i]!, liq: null, hold: null, mcap: null });
    const a = simulasiLengkap(arr, i0, xLib, 40, FEE_DEFAULT.solana!).net;
    const b = simR(j, i0, iEnd, xR, 40, FEE_DEFAULT.solana!).net;
    n++; const d = Math.abs(a - b); if (d > 1e-6) beda++; if (d > maks) maks = d;
  }
  return { n, beda, maksBeda: +maks.toFixed(8) };
})();
console.log(`cek mesin simR vs simulasi() lib-bt (SL35 TP150/50 tr45, jendela 6 j, n ${cekMesin.n}): ${cekMesin.beda} selisih, maks ${cekMesin.maksBeda}`);

// ═══════════════════════════════════ jalankan ═══════════════════════════════════
const pilih = FILTER_KEL ? new Set(FILTER_KEL.split(",")) : null;
const t0jam = Date.now();
const semuaBaris: Baris[] = [];
const ringkasRetrace: Array<Record<string, unknown>> = [];
const ringkasSupport: Array<Record<string, unknown>> = [];
const ringkasLanjut: Array<Record<string, unknown>> = [];
const ringkasKontrol: Array<Record<string, unknown>> = [];
const ringkasKeluarga: Array<Record<string, unknown>> = [];
const p0Semua = new Map<string, Map<number, number>>();
const ringkasPantulan: Array<Record<string, unknown>> = [];
let seed0 = 777013;
const rnd0 = () => { seed0 = (seed0 * 1103515245 + 12345) & 0x7fffffff; return seed0 / 0x7fffffff; };


for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  console.log(`\n═══ ${kel.kode} — ${kel.nama} (${kel.sinyal.length} sinyal)`);

  // ── A. statistik retrace ──
  const stat: Array<StatSinyal | null> = kel.sinyal.map(statistikRetrace);
  const p0Map = new Map<number, number>();
  stat.forEach((s, i) => { if (s) p0Map.set(i, s.p0); });
  p0Semua.set(kel.kode, p0Map);
  const ada = stat.filter((s): s is StatSinyal => s !== null);
  const halus = ada.filter((s) => s.nTitikDetik120 > 0);
  const resol = ada.map((s) => s.resolusiDtk).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const barisA: Array<Record<string, unknown>> = [];
  for (const tol of TOL) for (const W of BUCKET) {
    const terukur = ada.filter((s) => s.terukur[W]);
    const areaN = terukur.filter((s) => s.area[`${tol}|${W}`]!.ada).length;
    const ketatN = terukur.filter((s) => s.ketat[`${tol}|${W}`]).length;
    const jeda = terukur.map((s) => s.area[`${tol}|${W}`]!.pada).filter((v): v is number => v !== null).sort((a, b) => a - b);
    barisA.push({
      keluarga: kel.kode, tolPct: tol, jendelaDtk: W, nSinyal: ada.length, nTerukur: terukur.length,
      pctTerukur: +((terukur.length / Math.max(1, ada.length)) * 100).toFixed(1),
      nArea: areaN, pctArea: +((areaN / Math.max(1, terukur.length)) * 100).toFixed(1),
      nKetat: ketatN, pctKetat: +((ketatN / Math.max(1, terukur.length)) * 100).toFixed(1),
      dtkKeAreaMedian: jeda.length ? jeda[Math.floor(jeda.length / 2)]! : null,
      // hanya sinyal dengan ≥ 1 titik harga resolusi DETIK (rh_tape) di 120 dtk pertama
      nHalusTerukur: halus.filter((s) => s.terukur[W]).length,
      pctAreaHalus: +((halus.filter((s) => s.terukur[W] && s.area[`${tol}|${W}`]!.ada).length / Math.max(1, halus.filter((s) => s.terukur[W]).length)) * 100).toFixed(1),
    });
  }
  const fomo = ada.map((s) => s.maksSebelum[120]).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const pq = (v: number[], q: number) => (v.length ? +v[Math.min(v.length - 1, Math.floor(q * v.length))]!.toFixed(3) : null);
  const ringkasA = {
    keluarga: kel.kode, nSinyal: kel.sinyal.length, nPunyaP0: ada.length,
    p0DariAlert: ada.filter((s) => s.p0Dari === "alert").length,
    nResolusiDetik120: halus.length, resolusiDtkMedian: resol.length ? resol[Math.floor(resol.length / 2)]! : null,
    fomoMaks120: { p25: pq(fomo, 0.25), median: pq(fomo, 0.5), p75: pq(fomo, 0.75), p90: pq(fomo, 0.9) },
    nLari300: ada.filter((s) => s.lari).length,
    baris: barisA,
  };
  ringkasRetrace.push(ringkasA);
  console.log(`    P0 tersedia ${ada.length}/${kel.sinyal.length} (${ada.filter((s) => s.p0Dari === "alert").length} dari harga alert) | resolusi median ${ringkasA.resolusiDtkMedian} dtk | titik resolusi-detik di 120 dtk: ${halus.length}`);
  for (const b of barisA.filter((b) => b.tolPct === 3)) console.log(`    tol 3 % · ${String(b.jendelaDtk).padStart(3)} dtk: terukur ${b.nTerukur} (${b.pctTerukur} %) → kembali ke area ${b.pctArea} % | retrace KETAT ${b.pctKetat} % | median ${b.dtkKeAreaMedian} dtk`);
  console.log(`    puncak/P0 dalam 120 dtk (ukuran FOMO): p25 ${ringkasA.fomoMaks120.p25} med ${ringkasA.fomoMaks120.median} p75 ${ringkasA.fomoMaks120.p75} p90 ${ringkasA.fomoMaks120.p90} | "lari" (tidak kembali ke +5 % dalam 300 dtk) ${ringkasA.nLari300}`);

  // ── B. apakah retest menyentuh support? (hanya sinyal yang retrace ke area tol 3 % ≤ 120 dtk) ──
  // sampel = titik retest yang benar-benar akan diambil strategi (iii): harga ≤ P0 × 1,05 dalam 300 dtk
  const KUNCI_SUP = "5|300";
  const kandidatSup: Array<{ idx: number; st: StatSinyal }> = [];
  stat.forEach((s, i) => { if (s && s.area[KUNCI_SUP]!.ada && s.area[KUNCI_SUP]!.harga !== null) kandidatSup.push({ idx: i, st: s }); });
  kandidatSup.splice(1500);
  let nSup = 0, nZona = 0, nLow15 = 0, nVwap = 0, nKonsol = 0, nSalahSatu = 0, nZonaAdaValid = 0;
  const strukturCnt: Record<string, number> = {};
  const nBarL: number[] = [];
  for (const kd of kandidatSup) {
    const c = cekSupport(kel.sinyal[kd.idx]!, kd.st.area[KUNCI_SUP]!.harga!);
    if (!c) continue;
    nBarL.push(c.nBar);
    nSup++;
    strukturCnt[c.struktur] = (strukturCnt[c.struktur] ?? 0) + 1;
    if (c.zonaValid) nZonaAdaValid++;
    if (c.sentuhZona) nZona++;
    if (c.sentuhLow15) nLow15++;
    if (c.sentuhVwap15) nVwap++;
    if (c.sentuhKonsol) nKonsol++;
    if (c.sentuhZona || c.sentuhLow15 || c.sentuhKonsol) nSalahSatu++;
  }
  const rb = {
    keluarga: kel.kode, nRetrace: kandidatSup.length, nDinilai: nSup,
    nBarMedian: nBarL.length ? nBarL.sort((a, b) => a - b)[Math.floor(nBarL.length / 2)]! : null,
    nCukupUntukModul: nBarL.filter((v) => v >= 16).length,
    pctPunyaZonaValid: +((nZonaAdaValid / Math.max(1, nSup)) * 100).toFixed(1),
    pctSentuhZonaSupport: +((nZona / Math.max(1, nSup)) * 100).toFixed(1),
    pctSentuhLow15: +((nLow15 / Math.max(1, nSup)) * 100).toFixed(1),
    pctSentuhVwap15: +((nVwap / Math.max(1, nSup)) * 100).toFixed(1),
    pctSentuhKonsolidasi: +((nKonsol / Math.max(1, nSup)) * 100).toFixed(1),
    pctSentuhSalahSatu: +((nSalahSatu / Math.max(1, nSup)) * 100).toFixed(1),
    struktur: strukturCnt,
  };
  ringkasSupport.push(rb);
  console.log(`    support (n ${nSup} retrace dinilai, bar median ${rb.nBarMedian}, cukup ≥16 bar ${rb.nCukupUntukModul}): punya zona valid ${rb.pctPunyaZonaValid} % | retest menyentuh zona ${rb.pctSentuhZonaSupport} % · low15m ${rb.pctSentuhLow15} % · vwap15m ${rb.pctSentuhVwap15} % · konsolidasi ${rb.pctSentuhKonsolidasi} % · salah satu ${rb.pctSentuhSalahSatu} %`);

  // ── C. sesudah retest, lanjut naik? ──
  const naikDari = (j: Jalur, i0: number, jamMnt: number): Record<string, boolean> => {
    const dasar = j.p[i0]!, batas = j.ts[i0]! + jamMnt * 60e3;
    let maks = dasar;
    for (let i = i0 + 1; i < j.ts.length && j.ts[i]! <= batas; i++) if (j.p[i]! > maks) maks = j.p[i]!;
    const k = maks / dasar;
    return { "15": k >= 1.15, "30": k >= 1.30, "50": k >= 1.50, "100": k >= 2 };
  };
  const hitungLanjut = (st: Strategi) => {
    const sp = siapkan(kel, st, p0Map);
    const acc = { "15": 0, "30": 0, "50": 0, "100": 0 };
    for (const m of sp.masuk) { const r = naikDari(m.j, m.i0, 60); for (const k of ["15", "30", "50", "100"] as const) if (r[k]) acc[k]++; }
    const n = Math.max(1, sp.masuk.length);
    return { strategi: st, n: sp.masuk.length, pct15: +((acc["15"] / n) * 100).toFixed(1), pct30: +((acc["30"] / n) * 100).toFixed(1), pct50: +((acc["50"] / n) * 100).toFixed(1), pct2x: +((acc["100"] / n) * 100).toFixed(1) };
  };
  const lanjut = STRATEGI.map(hitungLanjut);
  ringkasLanjut.push({ keluarga: kel.kode, jendelaMnt: 60, baris: lanjut });
  for (const l of lanjut) console.log(`    lanjut naik 60 mnt dari titik masuk · ${l.strategi.padEnd(14)} n ${String(l.n).padStart(4)} | +15 % ${l.pct15} % · +30 % ${l.pct30} % · +50 % ${l.pct50} % · 2× ${l.pct2x} %`);

  // ── E. diagnosa "cekungan satu titik": apakah titik retest itu memantul di pengamatan BERIKUTNYA? ──
  // Bila p[i+1]/p[i] di titik pemicu jauh > 1 sedangkan di titik acak dalam jendela yang sama ≈ 1, maka yang
  // ditangkap aturan retest adalah satu titik harga rendah yang langsung terisi kembali — bisa pantulan nyata,
  // bisa cacat umpan. Dengan data 60 dtk keduanya TIDAK bisa dibedakan, dan itu harus dikatakan.
  const pantul: number[] = [], pantulAcak: number[] = [], rasioVsLangsung: number[] = [];
  stat.forEach((s, k) => {
    if (!s) return;
    const sn = kel.sinyal[k]!, j = jalur(sn.tokenId);
    const iA = idxSesudah(j.ts, sn.t0 + 1), iB = idxSebelum(j.ts, sn.t0 + 120e3);
    if (iA < 0 || iB < iA) return;
    const iL = idxSesudah(j.ts, sn.t0 + JEDA);
    for (let i = iA; i <= iB; i++) if (j.p[i]! <= s.p0 * 1.03) {
      if (i + 1 < j.ts.length) pantul.push(j.p[i + 1]! / j.p[i]!);
      if (iL >= 0) rasioVsLangsung.push(j.p[i]! / j.p[iL]!);
      break;
    }
    const r = iA + Math.floor(rnd0() * (iB - iA + 1));
    if (r + 1 < j.ts.length) pantulAcak.push(j.p[r + 1]! / j.p[r]!);
  });
  const med = (v: number[]) => (v.length ? +v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)]!.toFixed(4) : null);
  const rataP = (v: number[]) => (v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(4) : null);
  const diag = {
    keluarga: kel.kode, nPemicu: pantul.length, pantulMedian: med(pantul), pantulRata: rataP(pantul),
    nAcak: pantulAcak.length, pantulAcakMedian: med(pantulAcak), pantulAcakRata: rataP(pantulAcak),
    pctPemicuNaikBerikutnya: pantul.length ? +((pantul.filter((v) => v > 1).length / pantul.length) * 100).toFixed(1) : null,
    pctAcakNaikBerikutnya: pantulAcak.length ? +((pantulAcak.filter((v) => v > 1).length / pantulAcak.length) * 100).toFixed(1) : null,
    pantulP75: pq(pantul.slice().sort((a, b) => a - b), 0.75), pantulP90: pq(pantul.slice().sort((a, b) => a - b), 0.9), pantulP99: pq(pantul.slice().sort((a, b) => a - b), 0.99),
    // harga masuk retest dibanding harga masuk entry LANGSUNG (T0+45 dtk) pada sinyal yang sama = efek anti-kejar
    hargaRetestVsLangsung: { median: med(rasioVsLangsung), p10: pq(rasioVsLangsung.slice().sort((a, b) => a - b), 0.1), p90: pq(rasioVsLangsung.slice().sort((a, b) => a - b), 0.9), n: rasioVsLangsung.length },
  };
  ringkasPantulan.push(diag);
  console.log(`    cekungan satu titik: p[i+1]/p[i] di titik pemicu retest med ${diag.pantulMedian} p90 ${diag.pantulP90} p99 ${diag.pantulP99} (naik ${diag.pctPemicuNaikBerikutnya} %, n ${diag.nPemicu}) vs titik ACAK di jendela yang sama med ${diag.pantulAcakMedian} (naik ${diag.pctAcakNaikBerikutnya} %, n ${diag.nAcak})`);
  console.log(`    harga masuk retest / harga masuk langsung: p10 ${diag.hargaRetestVsLangsung.p10} med ${diag.hargaRetestVsLangsung.median} p90 ${diag.hargaRetestVsLangsung.p90} (n ${diag.hargaRetestVsLangsung.n})`);

  // ── D. simulasi 3 strategi × grid exit × modal ──
  const siapPer: Record<string, { masuk: Masuk[]; nSkip: number; nTanpaData: number }> = {};
  for (const st of STRATEGI) siapPer[st] = siapkan(kel, st, p0Map);
  ringkasKeluarga.push({
    kode: kel.kode, nama: kel.nama, aturan: kel.aturan, nSinyal: kel.sinyal.length,
    perStrategi: STRATEGI.map((st) => ({ strategi: st, nMasuk: siapPer[st]!.masuk.length, nSkip: siapPer[st]!.nSkip, nTanpaData: siapPer[st]!.nTanpaData, nToken: new Set(siapPer[st]!.masuk.map((m) => m.s.tokenId)).size })),
  });
  for (const modal of MODALS) for (const st of STRATEGI) {
    const sp = siapPer[st]!;
    if (sp.masuk.length < 12) { console.log(`    $${modal} ${st}: hanya ${sp.masuk.length} masuk — dilewati`); continue; }
    for (const x of GRID_R) {
      const b = uji(kel, st, sp, x, modal, true);           // ANGKA UTAMA: posisi ber-alasan pengukuran DIBUANG
      const bAll = uji(kel, st, sp, x, modal, false);       // pembanding (termasuk pengukuran)
      semuaBaris.push(b, bAll);
    }
    const terbaik = semuaBaris.filter((b) => b.keluarga === kel.kode && b.strategi === st && b.modal === modal && b.buangUkur).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)[0]!;
    console.log(`    $${modal} ${st.padEnd(14)} masuk ${String(sp.masuk.length).padStart(4)} skip ${String(sp.nSkip).padStart(4)} (${((sp.nSkip / Math.max(1, kel.sinyal.length)) * 100).toFixed(0)} %) tanpaData ${sp.nTanpaData} | terbaik ${terbaik.exit}: n ${terbaik.n} (${terbaik.nToken} tok) menang ${terbaik.menangPct}% total ${f1(terbaik.total)} tanpaTerbaik ${f1(terbaik.tanpaTerbaik)} paruh ${f1(terbaik.paruh1)}/${f1(terbaik.paruh2)} | ${terbaik.kenapa}`);
  }
}
console.log(`\n(${((Date.now() - t0jam) / 1000).toFixed(0)} dtk untuk ${semuaBaris.length} baris)`);

// ═══════════════════════════════════ kontrol acak 60 mnt SESUDAH sinyal ═══════════════════════════════════
let seed = 20260917;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
function kontrolAcak(kel: Keluarga, x: ExitR, modal: number, ulang = 5): { perUlangan: number[]; rata: number; lolosUlangan: number; nRata: number } {
  const totals: number[] = []; let nTot = 0, nLolos = 0;
  for (let u = 0; u < ulang; u++) {
    const masuk: Masuk[] = [];
    for (const s of kel.sinyal) {
      const j = jalur(s.tokenId); if (j.ts.length < 3) continue;
      const a = idxSesudah(j.ts, s.t0 + JEDA), b = idxSebelum(j.ts, s.t0 + JEDA + 3600e3);
      if (a < 0 || b < a) continue;
      const i0 = a + Math.floor(rnd() * (b - a + 1));
      const iEnd = idxSebelum(j.ts, j.ts[Math.min(i0, b)]! + JENDELA_JAM * 3600e3);
      if (iEnd - i0 < 2) continue;
      masuk.push({ s, j, i0: Math.min(i0, b), iEnd, fee: FEE_DEFAULT[s.chain] ?? FEE_DEFAULT.solana! });
    }
    if (masuk.length < 12) continue;
    masuk.sort((p, q) => p.j.ts[p.i0]! - q.j.ts[q.i0]!);
    const r = uji(kel, "langsung", { masuk, nSkip: 0, nTanpaData: 0 }, x, modal, true);
    totals.push(r.total); nTot += r.n; if (r.lolos) nLolos++;
  }
  if (!totals.length) return { perUlangan: [], rata: 0, lolosUlangan: 0, nRata: 0 };
  return { perUlangan: totals.map((v) => +v.toFixed(1)), rata: +(totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1), lolosUlangan: nLolos, nRata: Math.round(nTot / totals.length) };
}
/**
 * Kontrol khusus aturan retest: masuk di pengamatan ACAK di dalam jendela tunggu 120 dtk (tanpa syarat harga),
 * pada subset sinyal yang SAMA. Kalau ini menyamai "retest103-120", maka yang bekerja bukan syarat harganya
 * melainkan "menunggu 0–120 dtk pada token yang kebetulan dipantau rapat".
 */
function kontrolJendela(kel: Keluarga, x: ExitR, modal: number, p0: Map<number, number>, ulang = 5): { perUlangan: number[]; rata: number; lolosUlangan: number; nRata: number } {
  const totals: number[] = []; let nTot = 0, nLolos = 0;
  for (let u = 0; u < ulang; u++) {
    const masuk: Masuk[] = [];
    for (let k = 0; k < kel.sinyal.length; k++) {
      const s = kel.sinyal[k]!;
      if (!p0.get(k)) continue;
      const j = jalur(s.tokenId); if (j.ts.length < 3) continue;
      const a = idxSesudah(j.ts, s.t0 + 1), b = idxSebelum(j.ts, s.t0 + 120e3);
      if (a < 0 || b < a) continue;
      const i0 = Math.min(a + Math.floor(rnd() * (b - a + 1)), b);
      const iEnd = idxSebelum(j.ts, j.ts[i0]! + JENDELA_JAM * 3600e3);
      if (iEnd - i0 < 2) continue;
      masuk.push({ s, j, i0, iEnd, fee: FEE_DEFAULT[s.chain] ?? FEE_DEFAULT.solana! });
    }
    if (masuk.length < 12) continue;
    masuk.sort((p, q) => p.j.ts[p.i0]! - q.j.ts[q.i0]!);
    const r = uji(kel, "langsung", { masuk, nSkip: 0, nTanpaData: 0 }, x, modal, true);
    totals.push(r.total); nTot += r.n; if (r.lolos) nLolos++;
  }
  if (!totals.length) return { perUlangan: [], rata: 0, lolosUlangan: 0, nRata: 0 };
  return { perUlangan: totals.map((v) => +v.toFixed(1)), rata: +(totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1), lolosUlangan: nLolos, nRata: Math.round(nTot / totals.length) };
}
console.log(`\n═══ KONTROL ACAK (masuk acak 60 mnt SESUDAH sinyal, exit terbaik, modal $${MODALS[0]}, 5 ulangan) ═══`);
for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  const baris = semuaBaris.filter((b) => b.keluarga === kel.kode && b.modal === MODALS[0] && b.buangUkur);
  if (!baris.length) continue;
  for (const st of STRATEGI) {
    const b0 = baris.filter((b) => b.strategi === st).sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik)[0];
    if (!b0) continue;
    const x = GRID_R.find((g) => g.kode === b0.exit)!;
    const k = st === "langsung" ? kontrolAcak(kel, x, MODALS[0]!) : { perUlangan: [], rata: 0, lolosUlangan: 0, nRata: 0 };
    const kj = st.startsWith("retest") ? kontrolJendela(kel, x, MODALS[0]!, p0Semua.get(kel.kode) ?? new Map()) : { perUlangan: [], rata: 0, lolosUlangan: 0, nRata: 0 };
    ringkasKontrol.push({ keluarga: kel.kode, strategi: st, exit: b0.exit, nyata: b0.total, nyataTanpaTerbaik: b0.tanpaTerbaik, nyataLolos: b0.lolos, acakSesudah60mnt: k, acakDalamJendela120dtk: kj });
    if (st === "langsung") console.log(`  ${kel.kode.padEnd(9)} ${st.padEnd(15)} ${b0.exit.padEnd(7)} | nyata ${f1(b0.total)} (${b0.lolos ? "LOLOS" : "gagal"}) | acak 60 mnt sesudah rata ${f1(k.rata)} (${k.lolosUlangan}/5 LOLOS, n≈${k.nRata})`);
    else if (st.startsWith("retest")) console.log(`  ${kel.kode.padEnd(9)} ${st.padEnd(15)} ${b0.exit.padEnd(7)} | nyata ${f1(b0.total)} (${b0.lolos ? "LOLOS" : "gagal"}) | acak DALAM jendela 120 dtk rata ${f1(kj.rata)} (${kj.lolosUlangan}/5 LOLOS, n≈${kj.nRata})`);
  }
}

// ═══════════════════════════════════ perbandingan langsung vs tunggu-retest ═══════════════════════════════════
console.log(`\n═══ BANDING: entry langsung vs tunggu retest (modal $${MODALS[0]}, posisi pengukuran dibuang) ═══`);
const banding: Array<Record<string, unknown>> = [];
for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  for (const x of GRID_R) {
    const row: Record<string, unknown> = { keluarga: kel.kode, exit: x.kode };
    for (const st of STRATEGI) {
      const b = semuaBaris.find((v) => v.keluarga === kel.kode && v.strategi === st && v.exit === x.kode && v.modal === MODALS[0] && v.buangUkur);
      row[st] = b ? { n: b.n, total: b.total, perPos: b.perPos, tanpaTerbaik: b.tanpaTerbaik, menangPct: b.menangPct, pctSkip: b.pctSkip, lolos: b.lolos } : null;
    }
    banding.push(row);
  }
}
for (const r of banding) {
  const g = (k: string) => (r[k] as { n: number; total: number; perPos: number; lolos: boolean } | null);
  const sel = (k: string) => { const v = g(k); return v ? `n ${String(v.n).padStart(4)} ${f1(v.total).padStart(9)} (${f1(v.perPos).padStart(6)}/pos)${v.lolos ? "✅" : "  "}` : "—".padEnd(32); };
  if (!g("langsung")) continue;
  console.log(`  ${String(r.keluarga).padEnd(9)} ${String(r.exit).padEnd(7)} | langsung ${sel("langsung")} | langsungSub ${sel("langsungSub")} | retest103/120 ${sel("retest103-120")} | +jeda ${sel("retest103-120d")} | retest105/300 ${sel("retest105-300")}`);
}

// ═══════════════════════════════════ BAGIAN F — rancangan Astra (Eksperimen 3) ═══════════════════════════════════
// Aturan yang diminta partner Astra, dipakai APA ADANYA (astra/jawaban/20260917-1500-arah-strategi.md §Eksperimen 3):
//   • PEMICU = beli KOL PERTAMA per token per hari (UTC). Ia hanya MENGAKTIFKAN jendela pengamatan 120 dtk.
//   • REFERENSI = harga transaksi KOL yang tercatat di alert (`kol_alert.harga`) — bukan snapshot, bukan interpolasi.
//   • ENTRY = quote/snapshot PERTAMA yang BENAR-BENAR ADA di jendela dengan harga ≤ referensi. Tidak ada limit-fill.
//     Tidak tersentuh = TIDAK TRADE.
//   • SELURUH no-fill masuk DENOMINATOR: yang dilaporkan adalah untung per PEMICU dan per DOLAR TERSEDIA,
//     bukan win rate subset yang terisi.
//   • EXIT DIBEKUKAN: SL 25 % / TP +100 % jual 100 % / hard exit 60 mnt. Simulator berhenti saat TP menghabiskan
//     posisi (cacat lib-bt "TP 100 % masih ditagih fee tambahan" dihindari — lihat cek di bawah).
//   • TIGA KONTROL PAIRED per pemicu, pada HIMPUNAN PEMICU YANG SAMA, biaya/horizon/tanggal sama:
//     (a) masuk segera sesudah pemicu (quote pertama di jendela, tanpa syarat harga), (b) waktu tunggu ACAK
//     0–120 dtk (200 seed), (c) tidak trade (nol).
//   • Sinyal yang tidak retest TIDAK dihapus; kontrol TIDAK dipilih dari token yang diketahui kelak retest.
const EXIT_BEKU: ExitR = { kode: "beku", nama: "SL25 / TP+100 jual 100 % / hard exit 60 mnt (dibekukan Astra)", sl: 25, tp: [{ naik: 100, porsi: 1 }], trailTp: null, impasTP: false, tsJam: 1, tsLibMnt: null };
// Cek cacat fee: pada TP jual 100 %, simR harus menagih tepat DUA biaya tetap (beli + jual) dan berhenti.
const cekFeeTp = (() => {
  const fee = FEE_DEFAULT.solana!, modal = 40;
  const j: Jalur = { ts: Float64Array.from([0, 60e3, 120e3, 180e3]), p: Float64Array.from([1, 1, 3, 3]), det: Uint8Array.from([0, 0, 0, 0]) };
  const t = simR(j, 0, 3, EXIT_BEKU, modal, fee);
  const hMasuk = 1 * (1 + fee.slip), qty = (modal - modal * fee.pct - fee.tetap) / hMasuk;
  const harap = qty * (hMasuk * 2) * (1 - fee.slip) * (1 - fee.pct) - fee.tetap - modal;
  return { alasan: t.alasan, net: +t.net.toFixed(6), harapan: +harap.toFixed(6), cocok: Math.abs(t.net - harap) < 1e-9 };
})();
console.log(`\ncek fee TP-100 %: simR berhenti dengan alasan "${cekFeeTp.alasan}", net ${cekFeeTp.net} vs harapan analitis ${cekFeeTp.harapan} → ${cekFeeTp.cocok ? "COCOK (tidak ada biaya tetap ketiga)" : "TIDAK COCOK"}`);

interface HasilAstra {
  keluarga: string; modal: number; nPemicu: number; nTokenPemicu: number; nTanpaPengamatan: number;
  varian: string; nFill: number; pctFill: number; nUkur: number;
  total: number; perPemicu: number; perDolarTersediaPct: number; perFill: number;
  menangPctFill: number; medianFill: number; ddTotal: number; alasan: Record<string, number>;
  paruh1: number; paruh2: number; nP1: number; nP2: number; top3PctNet: number;
}
function pemicuHarian(kel: Keluarga): Sinyal[] {
  const pertama = new Map<string, Sinyal>();
  for (const s of kel.sinyal) {
    if (!s.p0Alert || !(s.p0Alert > 0)) continue;                       // referensi WAJIB = harga transaksi KOL
    const k = `${s.tokenId}|${Math.floor(s.t0 / 86400e3)}`;
    const a = pertama.get(k);
    if (!a || s.t0 < a.t0) pertama.set(k, s);
  }
  return [...pertama.values()].sort((a, b) => a.t0 - b.t0);
}
/** Satu varian pada himpunan pemicu yang sama. pilih() memilih indeks pengamatan di jendela, atau −1 = tidak trade. */
function jalankanAstra(kel: Keluarga, pem: Sinyal[], modal: number, nama: string, pilih: (j: Jalur, iA: number, iB: number, p0: number) => number, tengah = 0): HasilAstra {
  const trades: Trade[] = []; let nFill = 0, nTanpa = 0, nUkur = 0;
  for (const s of pem) {
    const j = jalur(s.tokenId);
    const iA = j.ts.length ? idxSesudah(j.ts, s.t0 + 1) : -1;
    const iB = j.ts.length ? idxSebelum(j.ts, s.t0 + 120e3) : -1;
    if (iA < 0 || iB < iA) { nTanpa++; continue; }                      // tidak ada quote sama sekali → tidak trade
    const i0 = pilih(j, iA, iB, s.p0Alert!);
    if (i0 < 0) continue;                                              // syarat harga tidak tersentuh → tidak trade
    const iEnd = idxSebelum(j.ts, j.ts[i0]! + 2 * 3600e3);
    if (iEnd - i0 < 1) { nTanpa++; continue; }
    const t = simR(j, i0, iEnd, EXIT_BEKU, modal, FEE_DEFAULT[s.chain] ?? FEE_DEFAULT.solana!);
    if (ALASAN_UKUR.has(t.alasan)) nUkur++;
    trades.push(t); nFill++;
  }
  const total = trades.reduce((a, b) => a + b.net, 0);
  const net = trades.map((t) => t.net).sort((a, b) => a - b);
  let ek = 0, pk = 0, dd = 0; for (const t of [...trades].sort((a, b) => a.pada - b.pada)) { ek += t.net; pk = Math.max(pk, ek); dd = Math.min(dd, ek - pk); }
  const alasan: Record<string, number> = {}; for (const t of trades) alasan[t.alasan] = (alasan[t.alasan] ?? 0) + 1;
  return {
    keluarga: kel.kode, modal, nPemicu: pem.length, nTokenPemicu: new Set(pem.map((s) => s.tokenId)).size, nTanpaPengamatan: nTanpa,
    varian: nama, nFill, pctFill: +((nFill / Math.max(1, pem.length)) * 100).toFixed(1), nUkur,
    total: +total.toFixed(2), perPemicu: +(total / Math.max(1, pem.length)).toFixed(3),
    perDolarTersediaPct: +((total / Math.max(1, pem.length * modal)) * 100).toFixed(3),
    perFill: +(total / Math.max(1, nFill)).toFixed(3),
    menangPctFill: nFill ? +((trades.filter((t) => t.net > 0).length / nFill) * 100).toFixed(1) : 0,
    medianFill: net.length ? +net[Math.floor(net.length / 2)]!.toFixed(3) : 0, ddTotal: +dd.toFixed(2), alasan,
    paruh1: +trades.filter((t) => t.pada < tengah).reduce((a, b) => a + b.net, 0).toFixed(2),
    paruh2: +trades.filter((t) => t.pada >= tengah).reduce((a, b) => a + b.net, 0).toFixed(2),
    nP1: trades.filter((t) => t.pada < tengah).length, nP2: trades.filter((t) => t.pada >= tengah).length,
    top3PctNet: total > 0 ? +((net.slice(-3).reduce((a, b) => a + b, 0) / total) * 100).toFixed(1) : 0,
  };
}
console.log(`\n═══ BAGIAN F — RANCANGAN ASTRA: pemicu = beli KOL pertama/token/hari, referensi = harga alert, exit BEKU ${EXIT_BEKU.nama} ═══`);
console.log(`    denominator = SELURUH pemicu (no-fill ikut dihitung); 200 seed untuk kontrol tunggu-acak`);
const astra: HasilAstra[] = [];
const astraAcak: Array<Record<string, unknown>> = [];
let seedA = 4242;
const rndA = () => { seedA = (seedA * 1103515245 + 12345) & 0x7fffffff; return seedA / 0x7fffffff; };
for (const kel of KELUARGA) {
  if (pilih && !pilih.has(kel.kode)) continue;
  const pem = pemicuHarian(kel);
  if (pem.length < 12) { console.log(`  ${kel.kode.padEnd(9)} — hanya ${pem.length} pemicu ber-harga-alert, dilewati`); continue; }
  const tgh = pem[Math.floor(pem.length / 2)]!.t0;
  for (const modal of MODALS) {
    const retest = jalankanAstra(kel, pem, modal, "retest ≤ referensi (≤120 dtk)", (j, iA, iB, p0) => { for (let i = iA; i <= iB; i++) if (j.p[i]! <= p0) return i; return -1; }, tgh);
    // TAMBAHAN di luar daftar Astra, wajib dibaca bersamanya: aturan yang SAMA, tetapi masuk di pengamatan
    // BERIKUTNYA (jeda eksekusi ≈ 60 dtk pada data ini). Lihat §5 — pemicu retest adalah cekungan satu titik.
    const jedaVar = jalankanAstra(kel, pem, modal, "d: retest + jeda 1 pengamatan", (j, iA, iB, p0) => { for (let i = iA; i <= iB; i++) if (j.p[i]! <= p0) return i + 1 < j.ts.length ? i + 1 : -1; return -1; }, tgh);
    const segera = jalankanAstra(kel, pem, modal, "kontrol a: masuk segera", (_j, iA) => iA, tgh);
    const takTrade: HasilAstra = { ...retest, varian: "kontrol c: tidak trade", nFill: 0, pctFill: 0, nUkur: 0, total: 0, perPemicu: 0, perDolarTersediaPct: 0, perFill: 0, menangPctFill: 0, medianFill: 0, ddTotal: 0, alasan: {} };
    // kontrol b: 200 seed tunggu acak 0–120 dtk; pemilihan TIDAK melihat harga, jadi tidak bisa memilih token yang kelak retest
    const tot: number[] = [], fil: number[] = [];
    for (let u = 0; u < 200; u++) { const r = jalankanAstra(kel, pem, modal, "acak", (j, iA, iB) => iA + Math.floor(rndA() * (iB - iA + 1))); tot.push(r.total); fil.push(r.nFill); }
    const st = tot.slice().sort((a, b) => a - b);
    const rataAcak = tot.reduce((a, b) => a + b, 0) / tot.length;
    const lebihBaik = tot.filter((v) => v >= retest.total).length;
    const acakRingkas = {
      keluarga: kel.kode, modal, nSeed: 200, nPemicu: pem.length, nFillRata: Math.round(fil.reduce((a, b) => a + b, 0) / fil.length),
      rata: +rataAcak.toFixed(2), median: +st[100]!.toFixed(2), p5: +st[10]!.toFixed(2), p95: +st[190]!.toFixed(2), min: +st[0]!.toFixed(2), maks: +st[199]!.toFixed(2),
      perPemicuRata: +(rataAcak / pem.length).toFixed(3),
      nSeedMengalahkanRetest: lebihBaik, pNilaiSatuArah: +((lebihBaik + 1) / 201).toFixed(4),
    };
    astraAcak.push(acakRingkas);
    astra.push(retest, jedaVar, segera, takTrade);
    console.log(`  ${kel.kode.padEnd(9)} $${modal} | pemicu ${pem.length} (${retest.nTokenPemicu} token, ${retest.nTanpaPengamatan} tanpa quote di jendela)`);
    console.log(`      retest ≤ referensi : fill ${retest.nFill} (${retest.pctFill} %) total ${f1(retest.total)} | per PEMICU ${f1(retest.perPemicu)} | per $ tersedia ${f1(retest.perDolarTersediaPct)} % | per fill ${f1(retest.perFill)} menang ${retest.menangPctFill} %`);
    console.log(`                          paruh ${f1(retest.paruh1)} (n ${retest.nP1}) / ${f1(retest.paruh2)} (n ${retest.nP2}) | top3 ${retest.top3PctNet} % net | ditutup alasan pengukuran ${retest.nUkur}`);
    console.log(`      d: + jeda 1 titik : fill ${jedaVar.nFill} (${jedaVar.pctFill} %) total ${f1(jedaVar.total)} | per PEMICU ${f1(jedaVar.perPemicu)} | per $ tersedia ${f1(jedaVar.perDolarTersediaPct)} % | per fill ${f1(jedaVar.perFill)} menang ${jedaVar.menangPctFill} %`);
    console.log(`      a: masuk segera   : fill ${segera.nFill} (${segera.pctFill} %) total ${f1(segera.total)} | per PEMICU ${f1(segera.perPemicu)} | per $ tersedia ${f1(segera.perDolarTersediaPct)} % | per fill ${f1(segera.perFill)} menang ${segera.menangPctFill} %`);
    console.log(`      b: tunggu acak 200 seed: rata ${f1(acakRingkas.rata)} (p5 ${f1(acakRingkas.p5)} … p95 ${f1(acakRingkas.p95)}) per PEMICU ${f1(acakRingkas.perPemicuRata)} | seed yang MENGALAHKAN retest ${lebihBaik}/200 (p ${acakRingkas.pNilaiSatuArah})`);
    console.log(`      c: tidak trade    : total 0,0 | per PEMICU 0,0`);
  }
}

const lolos = semuaBaris.filter((b) => b.lolos && b.buangUkur);
console.log(`\n═══ ${semuaBaris.length} baris, ${lolos.length} LOLOS (angka utama = pengukuran dibuang) ═══`);
for (const b of lolos) console.log(`  ✅ ${b.keluarga} ${b.strategi} $${b.modal} ${b.exit} | n ${b.n} (${b.nToken} tok) menang ${b.menangPct}% total ${f1(b.total)} tanpaTerbaik ${f1(b.tanpaTerbaik)} paruh ${f1(b.paruh1)}/${f1(b.paruh2)} skip ${b.pctSkip}%`);

if (TULIS) {
  const hasil = {
    dibuat: new Date().toISOString(), kini: KINI, hari: HARI, jedaDtk: JEDA / 1000, jendelaJam: JENDELA_JAM, minN: MIN_N,
    modal: MODALS, feeNyata: FEE_DEFAULT, toleransiPct: TOL, jendelaTungguDtk: BUCKET,
    catatanKeterbatasan: [
      "token_snapshots berjarak ±60 dtk → bucket 10 dtk & 30 dtk TIDAK terukur dari snapshot; hanya subset rh_tape (Robinhood) yang punya resolusi detik",
      "wb_tape tidak menyimpan jumlah token (hanya amountNative SOL + usd) → tidak ada harga per trade untuk Solana",
      "P0 = harga alert copyfomo bila ada, selain itu snapshot terakhir ≤ sinyal; harga alert & snapshot berasal dari umpan berbeda (median rasio 0,97)",
      "dampak harga (price impact) diabaikan",
      "posisi ber-alasan 'data putus'/'akhir data' dibuang dari angka utama (buangUkur=true); baris buangUkur=false disimpan sebagai pembanding",
      "masuk di titik retest mengandaikan pantauan 5 dtk di live; dari data 60 dtk kita hanya melihat titik yang kebetulan tercatat",
    ],
    cekMesin, cekFeeTp, gridExit: GRID_R, exitBekuAstra: EXIT_BEKU, keluarga: ringkasKeluarga,
    f_astra: astra, f_astraKontrolAcak: astraAcak,
    a_retrace: ringkasRetrace, b_support: ringkasSupport, c_lanjut: ringkasLanjut, e_pantulanSatuTitik: ringkasPantulan,
    d_banding: banding, kontrolAcak: ringkasKontrol, lolos, baris: semuaBaris,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 1));
  console.log(`\nditulis: ${OUT}.json (${(fs.statSync(`${OUT}.json`).size / 1e6).toFixed(2)} MB)`);
}
