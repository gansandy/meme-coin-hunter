// RISET S (17 Sep 2026) — SIMULATOR JUJUR: jalankan ULANG keluarga sinyal utama dengan `lib-bt.ts` yang sudah
// diperbaiki (lima cacat review Astra §2) dan bandingkan SEBELUM vs SESUDAH pada data yang sama.
//
// Jalankan:
//   BT_DB=<bt-data.db> npx tsx src2/alat/bt-s.ts                       # semua keluarga + kontrol 200 seed + portofolio
//   ... --seed 50 --out docs/riset/hasil-s                             # kontrol lebih ringan
//
// Mesin LAMA direplikasi PERSIS di berkas ini (`simLama`, `indeksMasukLama`, `loadJalurLama`) supaya kolom "sebelum"
// dihitung pada data & keluarga yang sama, bukan disalin dari laporan lama.
//
// Keluarga:
//   AP      post PERTAMA sebuah CA di seluruh caller_post + chat fomomulti + token solana first_seen_at < post
//           (replikasi `apPostAlpha.ts::periksaAp`, sama seperti bt-bantah-ap.ts)
//   RUG     seluruh alert beli @rugdalio di Solana
//   KOLSOL  seluruh alert beli KOL di Solana
//   KOLRH   seluruh alert beli KOL di Robinhood
// Exit BAKU untuk semua keluarga (dipilih di muka, BUKAN hasil pencarian grid — exit hasil riset O sengaja tidak dipakai):
//   SL 25 % / TP +150 % jual 50 % / trailing 30 % sesudah TP1 / time stop 60 mnt BERSYARAT (hanya sebelum TP1 & < +10 %).
// Kontrol: masuk pada waktu ACAK sesudah sinyal (45 dtk – 60 mnt), aturan kesempatan identik (TTL, gap, fee, exit),
//   200 seed, dipasangkan per sinyal; dua varian jendela (berakhir bersama sinyal / horizon 6 j sejak entry).
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadJalur, pilihMasuk, simulasiLengkap, evaluasi, namaExit, f1, FEE_DEFAULT, GAP_MAKS_DETIK, TTL_MASUK_DETIK,
  type Exit, type Fee, type Snap, type Trade, type Evaluasi, type KonteksSinyal,
} from "./lib-bt.js";
import { replaySatuRekening, ringkasPortofolio, type HasilPortofolio, type SinyalPortofolio } from "./lib-portofolio.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = argN("kini", 0) || (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;
const MODAL = argN("modal", 40), JEDA = argN("jeda", 45) * 1000, HARI = argN("hari", 14);
const JENDELA = argN("jendelaJam", 6) * 3600e3;
const NSEED = argN("seed", 200);
const GESER_MAKS = argN("geserMaksMenit", 60) * 60e3;   // rentang waktu masuk acak kontrol
const OUT = argS("out", "docs/riset/hasil-s");
const EXIT_BAKU: Exit = { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60, timeStopMode: "bersyarat" };
const ISO = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// ═══════════════════════════ MESIN LAMA (replikasi persis lib-bt sebelum perbaikan) ═══════════════════════════
const cacheLama = new Map<string, Snap[]>();
let tabrakanCache = 0;
/** Kunci cache per MENIT (cacat 4): dua rentang berbeda yang jatuh di menit sama berbagi hasil. */
function loadJalurLama(tokenId: number, dari: number, sampai: number): Snap[] {
  const k = `${tokenId}|${Math.floor(dari / 60e3)}|${Math.floor(sampai / 60e3)}`;
  const kEksak = `${tokenId}|${dari}|${sampai}`;
  const c = cacheLama.get(k);
  if (c) { if (cacheKunciEksak.get(k) !== kEksak) tabrakanCache++; return c; }
  const s = db.prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, dari, sampai) as Snap[];
  if (cacheLama.size > 20000) { cacheLama.clear(); cacheKunciEksak.clear(); }
  cacheLama.set(k, s); cacheKunciEksak.set(k, kEksak);
  return s;
}
const cacheKunciEksak = new Map<string, string>();
/** Cacat 2 & 3: butuh ≥ 3 snapshot TERSISA, tanpa TTL entry. */
const indeksMasukLama = (s: Snap[], waktu: number): number => { const i = s.findIndex((p) => p.ts >= waktu); return i < 0 || s.length - i < 3 ? -1 : i; };
/** Cacat 1 & 5: jual mundur sebelum data putus (ambang 15 mnt), dan TP 100 % tidak berhenti saat sisa nol. */
function simLama(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, pakaiFee = true, iAkhir = s.length): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const slAwal = x.sl === null ? Math.min(x.slStruktur ?? hargaMasuk * 0.7, hargaMasuk * 0.95) : hargaMasuk * (1 - x.sl / 100);
  const mulai = s[i0]!.ts;
  const n = Math.min(iAkhir, s.length);
  const selesai = (ts: number, alasan: string): Trade => ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0 });
  for (let i = i0 + 1; i < n; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return selesai(s[i - 1]!.ts, "data putus"); }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (p <= slH) { jual(Math.min(p, slH), 1); return selesai(ts, tp1 ? "trailing" : "SL"); }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return selesai(ts, "time stop"); }
  }
  const akhir = s[Math.max(i0, n - 1)]!;
  if (sisa > 0) jual(akhir.p, 1);
  return selesai(akhir.ts, "akhir data");
}
const simLamaLengkap = (s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, iAkhir?: number): Trade => {
  const t = simLama(s, i0, x, modal, fee, true, iAkhir);
  t.netTanpaFee = simLama(s, i0, x, modal, fee, false, iAkhir).net;
  return t;
};

// ═══════════════════════════ keluarga sinyal ═══════════════════════════
interface Titik { id: string; chain: string; tokenId: number; waktu: number; label: string }

const stmtTok = db.prepare("SELECT id, symbol, first_seen_at fs FROM tokens WHERE lower(address) = ? AND chain = ? ORDER BY first_seen_at ASC LIMIT 1");
function titikAp(): { titik: Titik[]; tengah: number; catatan: string } {
  const post = db.prepare("SELECT lower(ca) ca, chat, pada FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chat: string; pada: number }>;
  const pertama = new Map<string, { ca: string; chat: string; pada: number }>();
  for (const p of post) if (!pertama.has(p.ca)) pertama.set(p.ca, p);
  const out: Titik[] = [];
  for (const p of pertama.values()) {
    if (p.chat !== "fomomulti") continue;
    const tok = stmtTok.get(p.ca, "solana") as { id: number; symbol: string | null; fs: number } | undefined;
    if (!tok || !(tok.fs < p.pada)) continue;
    out.push({ id: `ap-${p.ca}`, chain: "solana", tokenId: tok.id, waktu: p.pada, label: tok.symbol ?? p.ca.slice(0, 8) });
  }
  out.sort((a, b) => a.waktu - b.waktu);
  const mn = Math.min(...post.map((p) => p.pada));
  const hariPost = (KINI - mn) / 86400e3;
  return { titik: out, tengah: KINI - (hariPost / 2) * 86400e3, catatan: `caller_post ${ISO(mn)} → ${ISO(Math.max(...post.map((p) => p.pada)))} (${hariPost.toFixed(2)} hari sampai KINI; tengah sama seperti bt-bantah-ap)` };
}
function titikAlert(chain: string, handle: string | null): Titik[] {
  const rows = db.prepare(
    `SELECT a.id, a.pada, a.handle, lower(a.ca) ca, a.symbol, t.id tokenId FROM kol_alert a
       JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
      WHERE a.arah = 'beli' AND a.chain = ? AND a.pada > ? AND a.pada <= ?${handle ? " AND lower(a.handle) = ?" : ""} ORDER BY a.pada`,
  ).all(...(handle ? [chain, KINI - HARI * 86400e3, KINI, handle] : [chain, KINI - HARI * 86400e3, KINI])) as Array<{ id: number; pada: number; handle: string; ca: string; symbol: string | null; tokenId: number }>;
  return rows.map((r) => ({ id: `a${r.id}`, chain, tokenId: r.tokenId, waktu: r.pada, label: `${r.handle}/${r.symbol ?? r.ca.slice(0, 6)}` }));
}

// ═══════════════════════════ mesin uji satu keluarga ═══════════════════════════
interface Siap { t: Titik; s: Snap[]; i0: number; iAkhir: number; masukTs: number }
interface Hasil { ev: Evaluasi; trades: Trade[]; siap: Siap[]; konteks: KonteksSinyal }

/** Siapkan titik masuk dengan mesin BARU: jalur lebar sekali baca, TTL entry, jendela 6 j dari SINYAL (sama seperti skrip lama). */
function siapkanBaru(titik: Titik[], ttlDetik: number | null = TTL_MASUK_DETIK): { siap: Siap[]; konteks: KonteksSinyal } {
  const konteks: KonteksSinyal = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const siap: Siap[] = [];
  for (const t of titik) {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + GESER_MAKS + JENDELA);
    const m = pilihMasuk(s, t.waktu + JEDA, { ttlDetik });
    if (m.status === "tanpa_quote") { konteks.nTanpaQuote++; continue; }
    if (m.status === "data_hilang") { konteks.nDataHilang++; continue; }
    siap.push({ t, s, i0: m.i, iAkhir: batasIdx(s, t.waktu + JENDELA), masukTs: s[m.i]!.ts });
  }
  return { siap, konteks };
}
const batasIdx = (s: Snap[], sampai: number): number => { let i = s.length; while (i > 0 && s[i - 1]!.ts > sampai) i--; return i; };

function siapkanLama(titik: Titik[]): { siap: Siap[]; konteks: KonteksSinyal } {
  const konteks: KonteksSinyal = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const siap: Siap[] = [];
  for (const t of titik) {
    const s = loadJalurLama(t.tokenId, t.waktu - 60e3, t.waktu + JENDELA);
    const i0 = indeksMasukLama(s, t.waktu + JEDA);
    if (i0 < 0) { konteks.nDataHilang++; continue; }   // mesin lama: dibuang diam-diam, tanpa membedakan sebab
    siap.push({ t, s, i0, iAkhir: s.length, masukTs: s[i0]!.ts });
  }
  return { siap, konteks };
}

function uji(titik: Titik[], mesin: "lama" | "baru", tengah: number, x: Exit = EXIT_BAKU, modal = MODAL, o?: { ttlDetik?: number | null; gapMaksDetik?: number }): Hasil {
  const { siap, konteks } = mesin === "baru" ? siapkanBaru(titik, o?.ttlDetik === undefined ? TTL_MASUK_DETIK : o.ttlDetik) : siapkanLama(titik);
  const jalankan = (xx: Exit): Trade[] => siap.map((k) => (mesin === "baru"
    ? simulasiLengkap(k.s, k.i0, xx, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!, { iAkhir: k.iAkhir, gapMaksDetik: o?.gapMaksDetik })
    : simLamaLengkap(k.s, k.i0, xx, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!, k.iAkhir))).sort((a, b) => a.pada - b.pada);
  const trades = jalankan(x);
  return { ev: evaluasi(trades, jalankan, x, tengah, 30, konteks), trades, siap, konteks };
}

// ═══════════════════════════ kontrol acak sesudah sinyal (paired, N seed) ═══════════════════════════
interface Kontrol { nSeed: number; rerataTotal: number; rerataTerverifikasi: number; rerataStres: number; rerataUnresolved: number; medianTotal: number; p5: number; p95: number; seedMenang: number; rerataPerSinyal: number; selisihPasangan: number; nMasukRerata: number }
function kontrolAcak(siap: Siap[], netSinyal: number, x: Exit, nSeed: number, horizonDariEntry: boolean, modal = MODAL): Kontrol {
  const totals: number[] = []; let jmlMasuk = 0, jmlNet = 0, jmlVerif = 0, jmlStres = 0, jmlUnres = 0;
  for (let seed = 1; seed <= nSeed; seed++) {
    let rng = (seed * 2654435761) >>> 0;
    const rnd = () => { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
    let tot = 0, nm = 0;
    for (const k of siap) {
      const geser = JEDA + rnd() * (GESER_MAKS - JEDA);
      const m = pilihMasuk(k.s, k.t.waktu + geser);
      if (m.i < 0) continue;                                   // no-fill: kas tetap, tetap di penyebut
      const iAk = horizonDariEntry ? batasIdx(k.s, k.s[m.i]!.ts + JENDELA) : k.iAkhir;
      if (iAk <= m.i) continue;
      const t = simulasiLengkap(k.s, m.i, x, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!, { iAkhir: iAk });
      tot += t.net; nm++; jmlStres += t.netStres ?? t.net; if (t.status === "unresolved") jmlUnres++; else jmlVerif += t.net;
    }
    totals.push(tot); jmlMasuk += nm; jmlNet += tot;
  }
  const u = [...totals].sort((a, b) => a - b);
  return {
    nSeed, rerataTotal: jmlNet / nSeed, rerataTerverifikasi: jmlVerif / nSeed, rerataStres: jmlStres / nSeed,
    rerataUnresolved: jmlUnres / nSeed, medianTotal: u[Math.floor(u.length / 2)] ?? 0,
    p5: u[Math.floor(u.length * 0.05)] ?? 0, p95: u[Math.floor(u.length * 0.95)] ?? 0,
    seedMenang: totals.filter((v) => v >= netSinyal).length,
    rerataPerSinyal: siap.length ? jmlNet / nSeed / siap.length : 0,
    selisihPasangan: netSinyal - jmlNet / nSeed, nMasukRerata: jmlMasuk / nSeed,
  };
}

// ═══════════════════════════ replay satu rekening ═══════════════════════════
function portofolio(siap: Siap[], x: Exit, ukuranTetap: number | null, stres = false): HasilPortofolio {
  const sinyal: SinyalPortofolio[] = siap.map((k) => ({
    id: k.t.id, chain: k.t.chain, label: k.t.label, waktu: k.masukTs,
    jalankan: (modal: number) => simulasiLengkap(k.s, k.i0, x, modal, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!, { iAkhir: k.iAkhir, rekamTanda: true }),
  }));
  return replaySatuRekening(sinyal, { saldoAwal: 40, cadanganGas: 2, pctSaldo: 25, minUsd: 6, maksPosisiChain: 1, ukuranTetap, stres });
}

// ═══════════════════════════ jalan ═══════════════════════════
const ap = titikAp();
const KELUARGA: Array<{ kode: string; nama: string; titik: Titik[]; tengah: number; catatan?: string }> = [
  { kode: "AP", nama: "post pertama grup alpha @fomomulti (Solana)", titik: ap.titik, tengah: ap.tengah, catatan: ap.catatan },
  { kode: "RUG", nama: "alert beli @rugdalio (Solana)", titik: titikAlert("solana", "rugdalio"), tengah: KINI - (HARI / 2) * 86400e3 },
  { kode: "KOLSOL", nama: "SELURUH alert beli KOL (Solana)", titik: titikAlert("solana", null), tengah: KINI - (HARI / 2) * 86400e3 },
  { kode: "KOLRH", nama: "SELURUH alert beli KOL (Robinhood)", titik: titikAlert("robinhood", null), tengah: KINI - (HARI / 2) * 86400e3 },
];

const ringkas = (e: Evaluasi) => ({
  nSinyal: e.nSinyal, n: e.n, menangPct: +(e.menang * 100).toFixed(1), total: +e.total.toFixed(1),
  terverifikasi: +e.totalTerverifikasi.toFixed(1), unresolved: e.nUnresolved, eksposur: +e.eksposurUnresolved.toFixed(1),
  stres: +e.totalStres.toFixed(1), tanpaTerbaik: +e.tanpaTerbaik.toFixed(1),
  paruh1: +e.paruh1.tanpaTerbaik.toFixed(1), paruh2: +e.paruh2.tanpaTerbaik.toFixed(1), n1: e.paruh1.n, n2: e.paruh2.n,
  tanpaQuote: e.nTanpaQuote, dataHilang: e.nDataHilang, hariTerbesarPct: +e.hariTerbesarPct.toFixed(1),
  dd: +e.dd.toFixed(1), lolos: e.lolos, kenapa: e.kenapa, lolosStres: e.lolosStres, kenapaStres: e.kenapaStres,
  alasan: e.alasan,
});

console.log(`\n═══ RISET S — SIMULATOR JUJUR ═══`);
console.log(`KINI ${ISO(KINI)} | modal $${MODAL}/posisi | exit baku ${namaExit(EXIT_BAKU)} (time stop BERSYARAT) | jeda ${JEDA / 1000} dtk | jendela ${JENDELA / 3600e3} j`);
console.log(`Mesin baru: TTL entry ${TTL_MASUK_DETIK} dtk, gap maks ${GAP_MAKS_DETIK} dtk, minSisa 1, cache presisi, TP penuh berhenti.`);

const hasil: Record<string, unknown> = {
  kini: KINI, modal: MODAL, jedaMs: JEDA, jendelaJam: JENDELA / 3600e3, exit: namaExit(EXIT_BAKU),
  ttlMasukDetik: TTL_MASUK_DETIK, gapMaksDetik: GAP_MAKS_DETIK, nSeedKontrol: NSEED, geserMaksMenit: GESER_MAKS / 60e3,
  catatanAp: ap.catatan, keluarga: {} as Record<string, unknown>,
};

for (const kel of KELUARGA) {
  const t0 = Date.now();
  const lama = uji(kel.titik, "lama", kel.tengah);
  const baru = uji(kel.titik, "baru", kel.tengah);
  const netBaru = baru.trades.reduce((a, b) => a + b.net, 0);
  const netLama = lama.trades.reduce((a, b) => a + b.net, 0);
  const kSama = kontrolAcak(baru.siap, netBaru, EXIT_BAKU, NSEED, false);
  const kEntry = kontrolAcak(baru.siap, netBaru, EXIT_BAKU, NSEED, true);
  // ── sensitivitas: berapa banyak perubahan berasal dari TTL entry (liputan snapshot) dan dari ambang gap ──
  const sensTtl = [120, 300, 600, null].map((ttl) => { const h = uji(kel.titik, "baru", kel.tengah, EXIT_BAKU, MODAL, { ttlDetik: ttl }); return { ttlDetik: ttl, n: h.ev.n, tanpaQuote: h.ev.nTanpaQuote, total: +h.ev.total.toFixed(1), terverifikasi: +h.ev.totalTerverifikasi.toFixed(1), stres: +h.ev.totalStres.toFixed(1), tanpaTerbaik: +h.ev.tanpaTerbaik.toFixed(1), lolos: h.ev.lolos }; });
  const sensGap = [180, 300, 900].map((g) => { const h = uji(kel.titik, "baru", kel.tengah, EXIT_BAKU, MODAL, { gapMaksDetik: g }); return { gapMaksDetik: g, unresolved: h.ev.nUnresolved, eksposur: +h.ev.eksposurUnresolved.toFixed(1), total: +h.ev.total.toFixed(1), terverifikasi: +h.ev.totalTerverifikasi.toFixed(1), stres: +h.ev.totalStres.toFixed(1), tanpaTerbaik: +h.ev.tanpaTerbaik.toFixed(1), lolos: h.ev.lolos }; });
  // ── posisi yang keluar hanya karena jendela 6 jam habis = aturan PENGUKURAN, bukan aturan dagang ──
  const nAkhirData = baru.trades.filter((t) => t.alasan === "akhir data").length;
  const netAkhirData = baru.trades.filter((t) => t.alasan === "akhir data").reduce((a, b) => a + b.net, 0);
  const port = kel.kode === "AP" || kel.kode === "RUG"
    ? { pct25: portofolio(baru.siap, EXIT_BAKU, null), tetap8: portofolio(baru.siap, EXIT_BAKU, 8), pct25Stres: portofolio(baru.siap, EXIT_BAKU, null, true), tetap8Stres: portofolio(baru.siap, EXIT_BAKU, 8, true) }
    : null;
  (hasil.keluarga as Record<string, unknown>)[kel.kode] = {
    nama: kel.nama, catatan: kel.catatan, nSinyal: kel.titik.length, tengah: kel.tengah,
    sebelum: ringkas(lama.ev), sesudah: ringkas(baru.ev),
    delta: { n: baru.ev.n - lama.ev.n, total: +(netBaru - netLama).toFixed(1), tanpaTerbaik: +(baru.ev.tanpaTerbaik - lama.ev.tanpaTerbaik).toFixed(1) },
    kontrolJendelaSama: kSama, kontrolHorizonEntry: kEntry,
    sensitivitasTtl: sensTtl, sensitivitasGap: sensGap,
    akhirJendela: { n: nAkhirData, net: +netAkhirData.toFixed(1) },
    portofolio: port && { pct25: ringkasPort(port.pct25), tetap8: ringkasPort(port.tetap8), pct25Stres: ringkasPort(port.pct25Stres), tetap8Stres: ringkasPort(port.tetap8Stres) },
  };
  console.log(`\n── ${kel.kode}: ${kel.nama} — ${kel.titik.length} sinyal (${((Date.now() - t0) / 1000).toFixed(1)} dtk)`);
  console.log(`   SEBELUM  n ${lama.ev.n}/${lama.ev.nSinyal} total ${f1(netLama)} tanpaTerbaik ${f1(lama.ev.tanpaTerbaik)} paruh ${f1(lama.ev.paruh1.tanpaTerbaik)}/${f1(lama.ev.paruh2.tanpaTerbaik)} | ${lama.ev.lolos ? "LOLOS" : lama.ev.kenapa}`);
  console.log(`   SESUDAH  n ${baru.ev.n}/${baru.ev.nSinyal} total ${f1(netBaru)} (terverifikasi ${f1(baru.ev.totalTerverifikasi)}, unresolved ${baru.ev.nUnresolved} eksposur ${baru.ev.eksposurUnresolved.toFixed(0)}, stres ${f1(baru.ev.totalStres)}) tanpaTerbaik ${f1(baru.ev.tanpaTerbaik)} paruh ${f1(baru.ev.paruh1.tanpaTerbaik)}/${f1(baru.ev.paruh2.tanpaTerbaik)}`);
  console.log(`            tanpaQuote ${baru.ev.nTanpaQuote} dataHilang ${baru.ev.nDataHilang} | ${baru.ev.lolos ? "LOLOS" : baru.ev.kenapa} | stres: ${baru.ev.lolosStres ? "LOLOS" : baru.ev.kenapaStres}`);
  console.log(`   SENS TTL ${sensTtl.map((r) => `${r.ttlDetik ?? "∞"}s: n ${r.n} total ${f1(r.total)} verif ${f1(r.terverifikasi)}`).join(" | ")}`);
  console.log(`   SENS GAP ${sensGap.map((r) => `${r.gapMaksDetik}s: unres ${r.unresolved} total ${f1(r.total)} verif ${f1(r.terverifikasi)} stres ${f1(r.stres)}`).join(" | ")}`);
  console.log(`   akhir jendela 6 j (aturan pengukuran, bukan aturan dagang): ${nAkhirData} posisi, ${f1(netAkhirData)}`);
  console.log(`   KONTROL  jendela sama: rerata ${f1(kSama.rerataTotal)} (verif ${f1(kSama.rerataTerverifikasi)}, stres ${f1(kSama.rerataStres)}, unres ${kSama.rerataUnresolved.toFixed(1)}; median ${f1(kSama.medianTotal)}, 5–95 % ${f1(kSama.p5)}…${f1(kSama.p95)}), seed ≥ sinyal ${kSama.seedMenang}/${NSEED}, selisih pasangan ${f1(kSama.selisihPasangan)}`);
  console.log(`            horizon 6 j sejak entry: rerata ${f1(kEntry.rerataTotal)}, seed ≥ sinyal ${kEntry.seedMenang}/${NSEED}`);
  if (port) {
    console.log(`   $40 25 % : ${ringkasPortofolio(port.pct25)}`);
    console.log(`   $40 $8 tetap: ${ringkasPortofolio(port.tetap8)}`);
    console.log(`   $40 25 % STRES (unresolved −100 %, dijalankan ulang): saldo akhir $${port.pct25Stres.saldoAkhir.toFixed(2)}, MDD ${port.pct25Stres.maxDrawdown.toFixed(2)} (${port.pct25Stres.maxDrawdownPct.toFixed(1)} %), terendah $${port.pct25Stres.ekuitasTerendah.toFixed(2)}, masuk ${port.pct25Stres.nMasuk}, lewat modal ${port.pct25Stres.nDilewatiModal}`);
    console.log(`   $40 $8 STRES: saldo akhir $${port.tetap8Stres.saldoAkhir.toFixed(2)}, MDD ${port.tetap8Stres.maxDrawdown.toFixed(2)} (${port.tetap8Stres.maxDrawdownPct.toFixed(1)} %), masuk ${port.tetap8Stres.nMasuk}, lewat modal ${port.tetap8Stres.nDilewatiModal}`);
  }
}
console.log(`\nTabrakan kunci cache mesin lama (cacat 4): ${tabrakanCache} pembacaan memakai rentang cache yang tidak sama persis.`);
(hasil as Record<string, unknown>).tabrakanCacheLama = tabrakanCache;

function ringkasPort(h: HasilPortofolio) {
  return {
    saldoAwal: h.saldoAwal, saldoAkhir: +h.saldoAkhir.toFixed(2), realized: +h.realized.toFixed(2), ekuitasStres: +h.ekuitasStres.toFixed(2),
    mdd: +h.maxDrawdown.toFixed(2), mddPct: +h.maxDrawdownPct.toFixed(1), terendah: +h.ekuitasTerendah.toFixed(2), puncak: +h.ekuitasPuncak.toFixed(2),
    fee: +h.feeTotal.toFixed(2), nSinyal: h.nSinyal, nMasuk: h.nMasuk, lewatModal: h.nDilewatiModal, lewatSlot: h.nDilewatiSlot,
    unresolved: h.nUnresolved, eksposur: +h.eksposurUnresolved.toFixed(2),
  };
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 2));
console.log(`\nditulis: ${OUT}.json`);
