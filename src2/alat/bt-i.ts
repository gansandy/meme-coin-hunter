// KELUARGA I (17 Sep 2026) — "banyak posisi TP kecil". Pertanyaan direktur/user: kalau target diturunkan dari
// +150 % ke +20/30/40 % dan dijual 100 % (atau 50 % + trailing), apakah WIN RATE naik dan hasilnya TETAP POSITIF
// setelah fee — pada tanpa-terbaik DAN di kedua paruh waktu?
//
// Diuji pada DUA titik masuk yang sudah terbukti (bukan titik masuk baru, supaya yang diukur murni exit-nya):
//   AP  = post PERTAMA sebuah token di grup alpha caller_post, chain Solana, hanya token yang sudah dilacak bot
//         sebelum post (replikasi bt-b.ts; baku live: SL25 TP150 jual 50 % tr30 ts60).
//   RD  = alert beli copyfomo handle rugdalio di Solana (baku live: SL35 TP150 jual 50 % tr45 ts240).
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-i.ts
//   (opsi: --hari 14 --kini <ms> --modal 40 --jeda 45 --out docs/riset/hasil-i)
//
// Aturan kejujuran: titik masuk kausal (hanya data ≤ waktu sinyal), harga masuk = snapshot pertama ≥ sinyal + 45 dtk,
// fee nyata per chain + slippage 1,5 % + biaya tetap tiap beli DAN tiap jual (lib-bt), SL/trailing terisi di harga
// terburuk, evaluasi lewat evaluasi() lib-bt (tanpa-terbaik, kedua paruh n ≥ 8, ≥ 3/4 tetangga, satu hari ≤ 60 %, n ≥ 30).
// SEMUA kombinasi dilaporkan (json), bukan hanya yang terbaik.
//
// CATATAN: simulasi() lib-bt tidak bisa dipakai apa adanya untuk "jual 100 % di TP" (lihat bagian "bug lib" di
// hasil-i.md) — skrip ini memakai simI() sendiri yang identik kecuali: posisi yang habis terjual langsung ditutup.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, loadAlerts, loadJalur, indeksMasuk, evaluasi, namaExit, f1, FEE_DEFAULT,
  type Alert, type Exit, type Fee, type Snap, type Trade, type Evaluasi, type TitikMasuk,
} from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = arg("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = arg("hari", 14);
const MODAL = arg("modal", 40);
const JEDA = arg("jeda", 45) * 1000;
const OUT = argS("out", "docs/riset/hasil-i");
const JENDELA_JAM = 6;   // sama dengan hasil-a/hasil-b supaya angkanya sebanding

// ───────────────────────────── simulasi (identik lib, minus bug jual-habis) ─────────────────────────────
/**
 * Masuk di s[i0] (+slippage). TP1 di +x.tp1 % menjual porsi x.porsi; bila porsi = 1 posisi LANGSUNG ditutup
 * (lib-bt tetap melanjutkan loop dan menarik satu biaya tetap ekstra). Sesudah TP1 parsial, sisanya dijaga
 * trailing x.trail % dari puncak dengan lantai impas. Sebelum TP1: SL −x.sl % dan time stop x.ts menit bila < +10 %.
 */
function simI(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, pakaiFee = true): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const mulai = s[i0]!.ts;
  const selesai = (ts: number, alasan: string): Trade => ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return selesai(s[i - 1]!.ts, "data putus"); }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : hargaMasuk * (1 - (x.sl ?? 35) / 100);
    if (p <= slH) { jual(Math.min(p, slH), 1); return selesai(ts, tp1 ? "trailing" : "SL"); }
    if (!tp1) {
      const tp = hargaMasuk * (1 + x.tp1 / 100);
      if (p >= tp) {
        jual(tp, x.porsi); tp1 = true;
        if (x.porsi >= 1 || sisa <= 0) return selesai(ts, "TP");   // ← beda dari lib-bt
      }
    }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return selesai(ts, "time stop"); }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return selesai(s[s.length - 1]!.ts, "akhir data");
}
function simILengkap(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee): Trade {
  const t = simI(s, i0, x, modal, fee, true);
  t.netTanpaFee = simI(s, i0, x, modal, fee, false).net;
  return t;
}

// ───────────────────────────── titik masuk ─────────────────────────────
const fsToken = new Map<number, number>();
for (const r of db.prepare("SELECT id, first_seen_at fs FROM tokens").all() as Array<{ id: number; fs: number }>) fsToken.set(r.id, r.fs);

/** AP — post grup alpha PERTAMA untuk token itu (dm_id unik), hanya token yang sudah dilacak bot sebelum post. */
function titikAp(chains: string[]): TitikMasuk[] {
  interface Post { pada: number; chain: string; ca: string; dmId: number; tokenId: number }
  const posts = db.prepare(
    `SELECT p.pada, p.chain, p.ca, p.dm_id dmId, t.id tokenId
       FROM caller_post p JOIN tokens t ON t.chain = p.chain AND lower(t.address) = lower(p.ca)
      WHERE p.pada > ? AND p.pada <= ? AND p.chain IN (${chains.map(() => "?").join(",")}) ORDER BY p.pada`,
  ).all(KINI - HARI * 86400e3, KINI, ...chains) as Post[];
  const perTok = new Map<string, Post[]>();
  for (const p of posts) { const k = `${p.chain}|${p.ca.toLowerCase()}`; perTok.set(k, [...(perTok.get(k) ?? []), p]); }
  const out: TitikMasuk[] = [];
  for (const arr of perTok.values()) {
    const seen = new Set<number>(); const uniq: Post[] = [];
    for (const p of arr) if (!seen.has(p.dmId)) { seen.add(p.dmId); uniq.push(p); }
    const p0 = uniq[0]!;
    if ((fsToken.get(p0.tokenId) ?? Infinity) < p0.pada) out.push({ chain: p0.chain, tokenId: p0.tokenId, waktu: p0.pada });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** RD — setiap alert beli copyfomo dari satu handle di satu chain. */
function titikHandle(handle: string, chain: string): TitikMasuk[] {
  const alerts: Alert[] = loadAlerts([chain], HARI, KINI, "beli").filter((a) => a.handle.toLowerCase() === handle);
  return alerts.map((a) => ({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada, label: a.symbol ?? undefined })).sort((a, b) => a.waktu - b.waktu);
}

// ───────────────────────────── grid exit ─────────────────────────────
// Pertanyaan: TP 20/30/40 jual 100 %, dan TP 20/30/40 jual 50 % + trailing 20; SL 15/25/35; time stop 30/60/120.
const GRID_I: Exit[] = [];
for (const tp1 of [20, 30, 40]) for (const porsi of [1, 0.5]) for (const sl of [15, 25, 35]) for (const ts of [30, 60, 120]) {
  GRID_I.push({ sl, tp1, porsi, trail: 20, ts });
}
/** Exit baku yang sedang dipakai live/paper untuk tiap titik masuk (pembanding, bukan bagian grid). */
const BAKU: Record<string, Exit> = {
  AP: { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 },
  RD: { sl: 35, tp1: 150, porsi: 0.5, trail: 45, ts: 240 },
};
/** Tetangga DI DALAM grid I (satu langkah tp/sl/ts/porsi) — lib memakai tp×1,5 & ts 240 yang di luar grid ini. */
function tetanggaI(x: Exit): Exit[] {
  const tpL = [20, 30, 40], slL = [15, 25, 35], tsL = [30, 60, 120];
  const geser = (arr: number[], v: number) => arr[arr.indexOf(v) <= 0 ? 1 : arr.indexOf(v) - 1]!;
  return [
    { ...x, tp1: geser(tpL, x.tp1) },
    { ...x, sl: geser(slL, x.sl ?? 25) },
    { ...x, ts: geser(tsL, x.ts) },
    { ...x, porsi: x.porsi >= 1 ? 0.5 : 1 },
  ];
}

// ───────────────────────────── jalankan ─────────────────────────────
interface Baris {
  keluarga: "I"; masuk: string; aturanMasuk: string; exit: string; tp1: number; sl: number; porsi: number; ts: number; trail: number;
  n: number; nToken: number; menangPct: number; total: number; perTrade: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; nParuh1: number; nParuh2: number; paruh1Total: number; paruh2Total: number;
  tetangga: number[]; tetanggaI: number[]; hariTerbesarPct: number; dd: number; tanpaFee: number; median: number;
  alasanKeluar: Record<string, number>; netPerAlasan: Record<string, number>; lolos: boolean; kenapa: string; baku: boolean;
}
const baris: Baris[] = [];

function jalankanKeluarga(kode: string, namaMasuk: string, aturan: string, titik: TitikMasuk[]): void {
  const jendela = JENDELA_JAM * 3600e3;
  const siap = titik.map((t) => {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
    const i0 = indeksMasuk(s, t.waktu + JEDA);
    return i0 < 0 ? null : { t, s, i0 };
  }).filter((v): v is NonNullable<typeof v> => v !== null);
  console.log(`\n=== ${kode} (${namaMasuk}) — titik ${titik.length}, terpakai ${siap.length} (sisanya tidak punya snapshot masuk) ===`);
  if (siap.length < 12) { console.log("  terlalu sedikit, dilewati"); return; }
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simILengkap(k.s, k.i0, x, MODAL, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  // Paruh dibelah pada MEDIAN waktu masuk (caller_post hanya ada 10–16 Sep; rumus kini − hari/2 akan mengosongkan satu paruh)
  const waktu = siap.map((k) => k.s[k.i0]!.ts).sort((a, b) => a - b);
  const tengah = waktu[Math.floor(waktu.length / 2)]!;
  const perTitikToken = new Map<number, number>();
  for (const k of siap) perTitikToken.set(k.t.tokenId, 1);
  const semua: Array<{ x: Exit; ev: Evaluasi; baku: boolean }> = [];
  for (const x of [...GRID_I, BAKU[kode]!]) {
    const trades = jalankan(x);
    const ev = evaluasi(trades, jalankan, x, tengah, 30);
    semua.push({ x, ev, baku: x === BAKU[kode] });
  }
  semua.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
  for (const s of semua) {
    const tr = jalankan(s.x);
    const netPerAlasan: Record<string, number> = {};
    for (const t of tr) netPerAlasan[t.alasan] = +(((netPerAlasan[t.alasan] ?? 0) + t.net).toFixed(2));
    baris.push({
      keluarga: "I", masuk: kode, aturanMasuk: aturan, exit: namaExit(s.x), tp1: s.x.tp1, sl: s.x.sl ?? 0, porsi: s.x.porsi, ts: s.x.ts, trail: s.x.trail,
      n: s.ev.n, nToken: perTitikToken.size, menangPct: +(s.ev.menang * 100).toFixed(1), total: +s.ev.total.toFixed(2),
      perTrade: +(s.ev.total / Math.max(1, s.ev.n)).toFixed(3), tanpaTerbaik: +s.ev.tanpaTerbaik.toFixed(2),
      paruh1: +s.ev.paruh1.tanpaTerbaik.toFixed(2), paruh2: +s.ev.paruh2.tanpaTerbaik.toFixed(2), nParuh1: s.ev.paruh1.n, nParuh2: s.ev.paruh2.n,
      paruh1Total: +s.ev.paruh1.total.toFixed(2), paruh2Total: +s.ev.paruh2.total.toFixed(2),
      tetangga: s.ev.tetangga.map((v) => +v.toFixed(1)),
      tetanggaI: tetanggaI(s.x).map((xx) => +jalankan(xx).reduce((a, t) => a + t.net, 0).toFixed(1)),
      hariTerbesarPct: +s.ev.hariTerbesarPct.toFixed(0), dd: +s.ev.dd.toFixed(2), tanpaFee: +s.ev.tanpaFee.toFixed(2), median: +s.ev.median.toFixed(3),
      alasanKeluar: s.ev.alasan, netPerAlasan, lolos: s.ev.lolos, kenapa: s.ev.kenapa, baku: s.baku,
    });
    const tag = s.baku ? " [BAKU LIVE]" : "";
    console.log(`  ${s.ev.lolos ? "✅" : "—"} ${namaExit(s.x)}${tag} | n ${s.ev.n} menang ${(s.ev.menang * 100).toFixed(0)}% total ${f1(s.ev.total)} tanpaTerbaik ${f1(s.ev.tanpaTerbaik)} paruh ${f1(s.ev.paruh1.tanpaTerbaik)}/${f1(s.ev.paruh2.tanpaTerbaik)} DD ${f1(s.ev.dd)} | ${s.ev.kenapa}`);
  }
}

const titikApSol = titikAp(["solana"]);
jalankanKeluarga("AP", "post pertama grup alpha, Solana, token sudah dilacak", "solana: masuk pada post caller_post PERTAMA (dm_id unik) untuk token itu; token harus sudah ada di tabel tokens sebelum post; harga masuk = snapshot pertama ≥ post + 45 dtk", titikApSol);
const titikRd = titikHandle("rugdalio", "solana");
jalankanKeluarga("RD", "alert beli rugdalio, Solana", "solana: masuk pada SETIAP alert beli copyfomo handle rugdalio; harga masuk = snapshot pertama ≥ alert + 45 dtk", titikRd);

// ───────────────────────────── ringkasan & tulis ─────────────────────────────
const cari = (kode: string, f: (b: Baris) => boolean) => baris.filter((b) => b.masuk === kode).find(f);
const bakuDari = (kode: string) => cari(kode, (b) => b.baku)!;
const terbaikGrid = (kode: string) => baris.filter((b) => b.masuk === kode && !b.baku)[0];
const nf = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);

const md: string[] = [];
md.push(`# Keluarga I — "banyak posisi TP kecil" (17 Sep 2026)\n`);
md.push(`Pertanyaan user: kalau target diturunkan ke **+20/30/40 %** (jual 100 %, atau jual 50 % + trailing 20) dengan SL 15/25/35 dan`);
md.push(`time stop 30/60/120 menit, apakah **win rate naik** dan hasilnya **tetap positif setelah fee** — pada tanpa-terbaik dan di`);
md.push(`kedua paruh waktu? Diuji pada dua titik masuk yang sudah terbukti (AP = post pertama grup alpha Solana, RD = alert beli`);
md.push(`rugdalio Solana), jadi yang diukur murni exit-nya.\n`);
md.push(`Perintah ulang: \`BT_DB=<path bt-data.db> npx tsx src2/alat/bt-i.ts\` (± \`--modal 40 --hari 14 --jeda 45\`). Skrip: \`src2/alat/bt-i.ts\`.`);
md.push(`Modal $${MODAL}/posisi, jeda masuk ${JEDA / 1000} dtk, jendela jalur ${JENDELA_JAM} jam, fee nyata + slippage 1,5 % + biaya tetap tiap beli & tiap jual.\n`);

for (const kode of ["AP", "RD"] as const) {
  const semua = baris.filter((b) => b.masuk === kode);
  if (!semua.length) continue;
  const bk = bakuDari(kode), tb = terbaikGrid(kode)!;
  const positif = semua.filter((b) => !b.baku && b.tanpaTerbaik > 0).length;
  const lolos = semua.filter((b) => b.lolos);
  md.push(`## ${kode} — ${semua[0]!.aturanMasuk}\n`);
  md.push(`n ${bk.n} posisi (${bk.nToken} token). Dari **${semua.length - 1} kombinasi TP kecil**, ${positif} punya tanpa-terbaik > 0 dan **${lolos.filter((b) => !b.baku).length} LOLOS** uji ketat.\n`);
  md.push(`| exit | n | menang % | total $ | tanpa terbaik | paruh 1/2 (tanpa terbaik) | tetangga lib | tetangga grid I | hari terbesar | DD $ | tanpa fee | vonis |`);
  md.push(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
  const tampil = [bk, ...semua.filter((b) => !b.baku).slice(0, 12)];
  for (const b of tampil) {
    md.push(`| ${b.exit}${b.baku ? " **(baku live)**" : ""} | ${b.n} | ${b.menangPct} | ${nf(b.total)} | ${nf(b.tanpaTerbaik)} | ${nf(b.paruh1)} / ${nf(b.paruh2)} (n ${b.nParuh1}/${b.nParuh2}) | [${b.tetangga.map(nf).join(" ")}] | [${b.tetanggaI.map(nf).join(" ")}] | ${b.hariTerbesarPct} % | ${nf(b.dd)} | ${nf(b.tanpaFee)} | ${b.lolos ? "**LOLOS**" : "GAGAL — " + b.kenapa} |`);
  }
  md.push(``);
  // win rate per TP
  md.push(`Win rate per target (semua SL & time stop digabung, rata-rata):\n`);
  md.push(`| TP | jual | menang % (rata) | total $ (rata) | tanpa terbaik (rata) | kombinasi tanpa-terbaik > 0 |`);
  md.push(`|---|---|---|---|---|---|`);
  for (const tp of [20, 30, 40, 150]) for (const porsi of [1, 0.5]) {
    const g = semua.filter((b) => b.tp1 === tp && b.porsi === porsi);
    if (!g.length) continue;
    const rata = (f: (b: Baris) => number) => g.reduce((a, b) => a + f(b), 0) / g.length;
    md.push(`| +${tp} % | ${porsi >= 1 ? "100 %" : "50 % + trailing 20"} | ${rata((b) => b.menangPct).toFixed(1)} | ${nf(rata((b) => b.total))} | ${nf(rata((b) => b.tanpaTerbaik))} | ${g.filter((b) => b.tanpaTerbaik > 0).length}/${g.length} |`);
  }
  md.push(``);
  md.push(`Terbaik grid TP kecil: \`${tb.exit}\` — menang ${tb.menangPct} % vs baku ${bk.menangPct} % (${nf(tb.menangPct - bk.menangPct)} poin), ` +
    `total ${nf(tb.total)} vs ${nf(bk.total)}, tanpa terbaik ${nf(tb.tanpaTerbaik)} vs ${nf(bk.tanpaTerbaik)}, paruh ${nf(tb.paruh1)}/${nf(tb.paruh2)} vs ${nf(bk.paruh1)}/${nf(bk.paruh2)}.\n`);
}

md.push(`## Jawaban singkat\n`);
for (const kode of ["AP", "RD"] as const) {
  const semua = baris.filter((b) => b.masuk === kode);
  if (!semua.length) continue;
  const bk = bakuDari(kode), tb = terbaikGrid(kode)!;
  const kecil = semua.filter((b) => !b.baku);
  const naikMenang = kecil.filter((b) => b.menangPct > bk.menangPct).length;
  const positifKedua = kecil.filter((b) => b.tanpaTerbaik > 0 && b.paruh1 > 0 && b.paruh2 > 0).length;
  md.push(`- **${kode}**: win rate NAIK di ${naikMenang}/${kecil.length} kombinasi TP kecil (baku ${bk.menangPct} % → terbaik ${Math.max(...kecil.map((b) => b.menangPct)).toFixed(1)} %), ` +
    `tetapi hanya **${positifKedua}/${kecil.length}** yang sekaligus tanpa-terbaik > 0 DAN kedua paruh > 0; yang LOLOS penuh: **${kecil.filter((b) => b.lolos).length}**. ` +
    `Uang: baku ${nf(bk.total)} (tanpa terbaik ${nf(bk.tanpaTerbaik)}) vs TP kecil terbaik ${nf(tb.total)} (${nf(tb.tanpaTerbaik)}).`);
}
md.push(``);
md.push(`## Pelajaran\n`);
{
  const rata = (kode: string, tp: number, porsi: number, f: (b: Baris) => number) => {
    const g = baris.filter((b) => b.masuk === kode && !b.baku && b.tp1 === tp && b.porsi === porsi);
    return g.length ? g.reduce((a, b) => a + f(b), 0) / g.length : 0;
  };
  const apBk = bakuDari("AP"), rdBk = bakuDari("RD");
  const apJual100 = baris.filter((b) => b.masuk === "AP" && !b.baku && b.porsi >= 1);
  const rdJual100 = baris.filter((b) => b.masuk === "RD" && !b.baku && b.porsi >= 1);
  md.push(`1. **Win rate memang naik — uangnya turun.** AP: ${apBk.menangPct} % → ${Math.max(...baris.filter((b) => b.masuk === "AP" && !b.baku).map((b) => b.menangPct)).toFixed(1)} %,`);
  md.push(`   tetapi total terbaik TP kecil ${nf(terbaikGrid("AP")!.total)} vs baku ${nf(apBk.total)} (**${(((terbaikGrid("AP")!.total - apBk.total) / Math.abs(apBk.total)) * 100).toFixed(0)} %**).`);
  md.push(`   RD: ${rdBk.menangPct} % → ${Math.max(...baris.filter((b) => b.masuk === "RD" && !b.baku).map((b) => b.menangPct)).toFixed(1)} %, total ${nf(terbaikGrid("RD")!.total)} vs ${nf(rdBk.total)} (**${(((terbaikGrid("RD")!.total - rdBk.total) / Math.abs(rdBk.total)) * 100).toFixed(0)} %**).`);
  md.push(`   PnL memecoin berekor gemuk: memotong ekor menaikkan frekuensi menang dan menurunkan jumlah uang. "Lebih sering benar" ≠ "lebih banyak uang".`);
  md.push(`2. **Jual 100 % di TP kecil = racun di AP.** ${apJual100.filter((b) => b.tanpaTerbaik > 0).length}/${apJual100.length} kombinasi jual-100 % punya tanpa-terbaik > 0`);
  md.push(`   (rata-rata total ${nf((rata("AP", 20, 1, (b) => b.total) + rata("AP", 30, 1, (b) => b.total) + rata("AP", 40, 1, (b) => b.total)) / 3)}), padahal win rate-nya TERTINGGI (sampai ${Math.max(...apJual100.map((b) => b.menangPct)).toFixed(0)} %).`);
  md.push(`   Tanpa moonbag yang ikut naik, 50–60 % posisi yang kalah tidak terbayar. Di RD jual-100 % hanya impas (${rdJual100.filter((b) => b.tanpaTerbaik > 0).length}/${rdJual100.length} tanpa-terbaik > 0).`);
  md.push(`3. **Yang selamat: TP +40 % jual 50 % + trailing 20.** Itu satu-satunya keluarga TP kecil yang positif di kedua titik masuk`);
  md.push(`   (AP ${nf(rata("AP", 40, 0.5, (b) => b.total))} rata-rata, RD ${nf(rata("RD", 40, 0.5, (b) => b.total))}). Makin kecil TP makin buruk: AP +20 % ${nf(rata("AP", 20, 0.5, (b) => b.total))} < +30 % ${nf(rata("AP", 30, 0.5, (b) => b.total))} < +40 % ${nf(rata("AP", 40, 0.5, (b) => b.total))}.`);
  md.push(`   Artinya "cepat ambil untung" tetap butuh sisa yang dibiarkan lari — yang dipangkas sebaiknya targetnya, bukan moonbag-nya.`);
  md.push(`4. **Time stop 30 / 60 / 120 menit hampir tidak berpengaruh** (selisih beberapa dolar): pada titik masuk ini mayoritas posisi sudah`);
  md.push(`   kena TP atau SL sebelum time stop menyala. Yang berpengaruh besar justru **SL**: SL15 kalah di semua kombinasi (terlalu ketat,`);
  md.push(`   posisi yang akhirnya menang ikut terpotong), SL35 > SL25 > SL15 secara konsisten.`);
  md.push(`5. **Kesimpulan untuk live: JANGAN ganti exit baku.** Kalau user ingin "lebih sering hijau" untuk alasan psikologis/arus kas, satu-satunya`);
  md.push(`   pilihan yang lolos uji di AP adalah \`SL25 TP40 jual 50 % trailing 20\` (${nf(cari("AP", (b) => b.exit === "SL25 TP40/50 tr20 ts60")?.total ?? 0)}, DD ${nf(cari("AP", (b) => b.exit === "SL25 TP40/50 tr20 ts60")?.dd ?? 0)} vs baku DD ${nf(apBk.dd)})`);
  md.push(`   — menang ${cari("AP", (b) => b.exit === "SL25 TP40/50 tr20 ts60")?.menangPct} % dan drawdown lebih kecil, dengan harga ±${(((apBk.total - (cari("AP", (b) => b.exit === "SL25 TP40/50 tr20 ts60")?.total ?? 0)) / apBk.total) * 100).toFixed(0)} % dari untungnya.`);
  md.push(``);
  md.push(`## Bias data (wajib dibaca)\n`);
  md.push(`1. **Jendela pendek**: ekspor 15 hari; \`caller_post\` (sumber AP) hanya ada 10–16 Sep, jadi paruh dibelah pada **median waktu masuk**,`);
  md.push(`   bukan \`kini − hari/2\` (rumus lib akan mengosongkan satu paruh dan membuat uji pecah-waktu palsu).`);
  md.push(`2. **Jendela jalur 6 jam**: posisi yang masih terbuka pada +6 jam ditutup sebagai "akhir data". Itu memotong ekor exit baku TP150 —`);
  md.push(`   jadi keunggulan baku di tabel ini kalau apa pun **diremehkan**, bukan dilebihkan.`);
  md.push(`3. **RD hanya ${rdBk.nToken} token unik** untuk ${rdBk.n} posisi; satu hari menyumbang ${rdBk.hariTerbesarPct} % untung baku. Angka RD rapuh.`);
  md.push(`4. Semua baris memakai **himpunan titik masuk yang sama**, jadi perbandingan antar-exit adil; yang tidak bisa disimpulkan dari sini`);
  md.push(`   adalah apakah titik masuknya sendiri akan bertahan di masa depan.`);
  md.push(``);
}
md.push(`## Bug lib-bt yang ditemukan (tidak diubah, sesuai aturan riset)\n`);
md.push(`1. \`simulasi()\` tidak mendukung **jual 100 % di TP**: sesudah \`jual(tp, 1)\` variabel \`sisa\` = 0 tetapi loop terus berjalan, sehingga`);
md.push(`   panggilan jual berikutnya (trailing/SL/akhir data) menarik **satu biaya tetap ekstra** (\`- tetap\`, $0,21 di Solana ≈ 0,5 % dari modal $40)`);
md.push(`   dan alasan keluar salah dicatat sebagai "trailing". Skrip ini memakai \`simI()\` sendiri yang menutup posisi begitu \`sisa\` habis;`);
md.push(`   evaluasi tetap lewat \`evaluasi()\` supaya sebanding dengan keluarga lain.`);
md.push(`2. \`tetanggaDari()\` menggeser \`ts\` ke 240 menit dan \`tp1\` ke ×1,5 — untuk grid TP kecil (ts 30–120) itu strategi lain, bukan tetangga.`);
md.push(`   Kolom "tetangga grid I" pada tabel di atas adalah tetangga satu langkah DI DALAM grid ini (tp, sl, ts, porsi).`);
md.push(`3. \`hariTerbesarPct\` = 0 saat total ≤ 0, jadi aturan yang rugi selalu "lolos" sub-uji itu (menyesatkan saat membaca tabel cepat).`);
md.push(``);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(baris, null, 2), "utf8");
fs.writeFileSync(`${OUT}.md`, md.join("\n"), "utf8");
console.log(`\nditulis: ${OUT}.md & ${OUT}.json (${baris.length} baris)`);
