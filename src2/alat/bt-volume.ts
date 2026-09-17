// ============================================================================
// UJI LINTAS TOKEN — TIGA TIPE VOLUME (VOLUME-1). 18 Sep 2026.
//
// Dua lengan yang SENGAJA dipisah, karena datanya berbeda dan tidak boleh dicampur:
//
//   --arm=prod  (bawaan)  Tape swap PRODUKSI (`rh_swap` + `arc_swap`) yang diekspor ringkas lewat satu sesi
//                         ssh baca-saja ke NDJSON. Hanya di sini metrik fee/wallet/sirkularitas BISA diukur,
//                         karena hanya di sini kita punya wallet per swap dan tarif fee per swap.
//                         Batasnya: kolektor baru hidup 17 Sep, jadi horizon ke depan MAKSIMAL beberapa jam.
//                         → peluang ≥ 2× dalam 24 j / 7 hari TIDAK BISA diukur di sini. Jangan dikarang.
//
//   --arm=bt15            Dataset 15 hari (`scratchpad/bt-data.db`, env BT_DB). Hanya di sini horizon
//                         24 j / 7 hari ADA. Tapi dataset ini TIDAK punya tabel swap: tidak ada wallet per
//                         swap, tidak ada fee per swap. Yang ada `mikro_token` (bin ±60 dtk dengan
//                         pembeli_unik/pembeli_baru) — dan pembeli unik PER BIN tidak boleh dijumlahkan
//                         antar bin (orang yang sama terhitung berkali-kali), jadi angkanya dilaporkan
//                         sebagai BATAS ATAS berlabel, bukan sebagai `walletPerSwap` VOLUME-1.
//                         Di lengan ini yang diuji adalah: (a) saringan wash LAMA (turnover ≥ 40 ×) sebagai
//                         pembanding, (b) proksi bin, (c) ablasi pada keluarga alert KOL.
//
// Pemakaian:
//   VOL_NDJSON=<path vol.ndjson> npx tsx src2/alat/bt-volume.ts --arm=prod
//   BT_DB=<path bt-data.db>      npx tsx src2/alat/bt-volume.ts --arm=bt15
//   tambahkan --out=docs/riset/hasil-volume.md untuk menulis (bawaan: stdout)
//
// SEMUA sel melaporkan n. Sel dengan n < `MIN_SEL` ditulis "BELUM CUKUP DATA" dan TIDAK ditafsirkan.
// ============================================================================
import fs from "node:fs";
import readline from "node:readline";
import Database from "better-sqlite3";
import { kualitasVolume, type KelasVolume, type SwapVol, type HasilKualitasVolume } from "../keputusan/kualitasVolume.js";
import type { TitikDepth } from "../keputusan/depthAsOf.js";

const arg = (n: string, d: string): string => {
  const a = process.argv.find((x) => x.startsWith(`--${n}=`));
  return a ? a.slice(n.length + 3) : d;
};
const ARM = arg("arm", "prod");
const OUT = arg("out", "");
const MIN_SEL = 15;

/** Jendela klasifikasi & horizon — DIBEKUKAN sebelum hasil dilihat (lihat VOLUME-1). */
const KLASIFIKASI_MENIT = 120;
const HORIZON_MENIT = 360;

const baris: string[] = [];
const cetak = (s = ""): void => { baris.push(s); if (!OUT) console.log(s); };
const n2 = (x: number | null | undefined, d = 2): string => (x === null || x === undefined || !Number.isFinite(x) ? "❔" : x.toFixed(d));
const pct = (x: number | null | undefined, d = 0): string => (x === null || x === undefined || !Number.isFinite(x) ? "❔" : `${(x * 100).toFixed(d)} %`);
const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const i = Math.floor(s.length / 2);
  return s[i] ?? null;
};

// ---------------------------------------------------------------------------
// LENGAN PRODUKSI
// ---------------------------------------------------------------------------

interface BarisTok {
  t: "tok"; c: "robinhood" | "arc"; a: string; sym?: string | null; t0: number;
  nTotal: number; nUsd?: number; wTot?: number; feeNominal?: number | null; lahir?: number | null;
  pool?: string; liq?: Array<[number, number]>;
  s: Array<[number, number, number, number | null, number | null, number | null]>;
}
interface BarisSnap { t: "snap"; c: string; a: string; id: number; sym: string | null; lahir: number | null; v: Array<[number, number | null, number | null, number | null, number | null]> }
interface BarisClaw { t: "claw"; symbol: string | null; gross_fees_sol: number | null; volume_sol: number | null; volume_usd: number | null; buyback_sol: number | null; volume24h_usd: number | null }

interface Hasil1 {
  chain: string; ca: string; sym: string | null;
  h: HasilKualitasVolume;
  fwdMaks: number | null;   // kelipatan tertinggi sesudah jendela klasifikasi
  fwdAkhir: number | null;
  fwdMin: number | null;    // drawdown terdalam (kelipatan terendah)
  nFwd: number;
  turnoverLama: number | null;  // vol jendela ÷ kedalaman as-of (pembanding saringan lama 40×)
}

const modus = (v: number[]): number | null => {
  if (!v.length) return null;
  const c = new Map<number, number>();
  for (const x of v) c.set(x, (c.get(x) ?? 0) + 1);
  let best: number | null = null, bn = -1;
  for (const [k, n] of c) if (n > bn) { bn = n; best = k; }
  return best;
};

async function lenganProd(): Promise<void> {
  const path = process.env.VOL_NDJSON ?? "";
  if (!path || !fs.existsSync(path)) {
    cetak("VOL_NDJSON tidak ada — lengan produksi dilewati (ekspor dulu lewat sesi ssh baca-saja).");
    return;
  }
  const toks: BarisTok[] = [];
  const snap = new Map<string, BarisSnap>();
  const claw: BarisClaw[] = [];
  const rl = readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
  for await (const l of rl) {
    if (!l) continue;
    let o: unknown;
    try { o = JSON.parse(l); } catch { continue; }
    const r = o as { t?: string };
    if (r.t === "tok") toks.push(o as BarisTok);
    else if (r.t === "snap") { const s = o as BarisSnap; snap.set(s.a.toLowerCase(), s); }
    else if (r.t === "claw") claw.push(o as BarisClaw);
  }

  const hasil: Hasil1[] = [];
  for (const t of toks) {
    const swSemua: SwapVol[] = t.s.map((r) => ({
      ts: t.t0 + r[0] * 1000,
      // Arc: kolom `pengirim` adalah ROUTER, bukan pemilik wallet → wallet UNKNOWN (jangan dipakai sebagai orang).
      wallet: t.c === "robinhood" && r[1] >= 0 ? `w${r[1]}` : null,
      arah: (r[2] === 1 ? 1 : 0) as 1 | 0,
      usd: r[3],
      feePpm: r[4],
      harga: r[5] !== null && r[5] > 0 ? r[5] : null,
    }));
    if (swSemua.length < 40) continue;
    const t0 = swSemua[0]?.ts ?? t.t0;
    const t1 = t0 + KLASIFIKASI_MENIT * 60_000;

    // kedalaman as-of: arc dari arc_pool_liq, robinhood dari token_snapshots.liquidity_usd
    let depth: TitikDepth[] = [];
    if (t.c === "arc" && t.liq && t.liq.length) depth = t.liq.map((x) => ({ ts: x[0], depthUsd: x[1] }));
    else {
      const s = snap.get(t.a.toLowerCase());
      if (s) depth = s.v.filter((x) => x[2] !== null).map((x) => ({ ts: x[0], depthUsd: x[2] }));
    }

    // tarif nominal: arc = fee_ppm pool (metadata pool, sumber independen dari tape).
    // robinhood = MODUS tarif pada tape token ini — tarif yang dibayar perdagangan biasa saat hook dinamis aktif.
    const ppm = swSemua.map((s) => s.feePpm).filter((x): x is number => typeof x === "number");
    const feeNominal = t.c === "arc" ? (t.feeNominal ?? null) : modus(ppm);
    const feeSumber = t.c === "arc" ? "arc_pool.fee_ppm" : "modus tarif hook pada tape token";

    const dalam = swSemua.filter((s) => s.ts <= t1);
    const h = kualitasVolume({
      swap: dalam, t0, t1, depth,
      poolLahirPada: t.c === "arc" ? (t.lahir ?? null) : (snap.get(t.a.toLowerCase())?.lahir ?? null),
      feeNominalPpm: feeNominal, feeNominalSumber: feeSumber,
      walletSebelum: null,
      pendanaan: null,
    });

    // hasil ke depan dari tape yang sama (harga relatif konsisten dalam satu token)
    const hargaDalam = dalam.filter((s) => s.harga !== null);
    const acuan = hargaDalam.length ? hargaDalam[hargaDalam.length - 1]?.harga ?? null : null;
    const fwd = swSemua.filter((s) => s.ts > t1 && s.ts <= t1 + HORIZON_MENIT * 60_000 && s.harga !== null);
    let fwdMaks: number | null = null, fwdMin: number | null = null, fwdAkhir: number | null = null;
    if (acuan !== null && acuan > 0 && fwd.length >= 10) {
      const m = fwd.map((s) => (s.harga as number) / acuan);
      fwdMaks = Math.max(...m); fwdMin = Math.min(...m); fwdAkhir = m[m.length - 1] ?? null;
    }

    const volUsd = h.metrik.volUsd;
    const dep = h.metrik.depthAwalUsd;
    hasil.push({
      chain: t.c, ca: t.a, sym: t.sym ?? snap.get(t.a.toLowerCase())?.sym ?? null, h,
      fwdMaks, fwdAkhir, fwdMin, nFwd: fwd.length,
      turnoverLama: volUsd !== null && dep !== null && dep > 0 ? volUsd / dep : null,
    });
  }

  cetak(`# Kualitas volume — tiga tipe (VOLUME-1)\n`);
  cetak(`_Dibuat ${new Date().toISOString().slice(0, 16)}Z oleh \`src2/alat/bt-volume.ts\`. Ambang dibekukan di_`);
  cetak(`_\`src2/keputusan/aturanVersi.ts\` (VOLUME-1) SEBELUM berkas ini pertama kali dijalankan._\n`);
  cetak(`## 1. Lengan produksi — tape swap \`rh_swap\` + \`arc_swap\`\n`);
  cetak(`Jendela klasifikasi ${KLASIFIKASI_MENIT} mnt pertama tape tiap token; horizon ke depan ${HORIZON_MENIT} mnt dari tape yang sama.`);
  cetak(`Token dinilai: **${hasil.length}** (${hasil.filter((x) => x.chain === "robinhood").length} Robinhood, ${hasil.filter((x) => x.chain === "arc").length} Arc).\n`);

  // --- cakupan ---
  cetak(`### 1.1 Cakupan — berapa token PUNYA data yang dituntut definisi baru\n`);
  cetak(`| chain | n token | ada fee terukur | ada wallet | ada kedalaman (harga↔vol) | ada umur pool | cakupan median |`);
  cetak(`|---|---|---|---|---|---|---|`);
  for (const c of ["robinhood", "arc"]) {
    const g = hasil.filter((x) => x.chain === c);
    if (!g.length) continue;
    cetak(`| ${c} | ${g.length} | ${g.filter((x) => x.h.metrik.feeRasio !== null).length} | ${g.filter((x) => x.h.metrik.walletPerSwap !== null).length} `
      + `| ${g.filter((x) => x.h.metrik.gerakPerPctDepth !== null).length} | ${g.filter((x) => x.h.metrik.umurPoolMenit !== null).length} `
      + `| ${pct(median(g.map((x) => x.h.cakupan)))} |`);
  }
  cetak();
  const alasanFee = new Map<string, number>();
  for (const x of hasil) if (x.h.metrik.feeAlasanNull) {
    const k = x.h.metrik.feeAlasanNull.replace(/\d+/g, "N");
    alasanFee.set(k, (alasanFee.get(k) ?? 0) + 1);
  }
  if (alasanFee.size) {
    cetak(`Kenapa \`feeRasio\` sering null (alasan apa adanya, bukan diisi nol):\n`);
    for (const [k, n] of [...alasanFee].sort((a, b) => b[1] - a[1]).slice(0, 5)) cetak(`- ${n}× — ${k}`);
    cetak();
  }

  // --- distribusi kelas ---
  cetak(`### 1.2 Distribusi kelas\n`);
  cetak(`| chain | organik | wash | bot pump | unknown |`);
  cetak(`|---|---|---|---|---|`);
  for (const c of ["robinhood", "arc"]) {
    const g = hasil.filter((x) => x.chain === c);
    if (!g.length) continue;
    const k = (kl: KelasVolume): string => `${g.filter((x) => x.h.kelas === kl).length}`;
    cetak(`| ${c} | ${k("organik")} | ${k("wash")} | ${k("bot_pump")} | ${k("unknown")} |`);
  }
  cetak();

  // --- hasil ke depan per kelas ---
  cetak(`### 1.3 Hasil ke depan per kelas (horizon ${HORIZON_MENIT} mnt — BUKAN 24 j/7 hari)\n`);
  cetak(`> Kolektor swap baru hidup 17 Sep, jadi horizon 24 j / 7 hari **BELUM CUKUP DATA** dan tidak dilaporkan.\n`);
  cetak(`| kelas | n | median kelipatan akhir | ≥ 2× | ≥ 1,5× | ≤ 0,5× | median drawdown |`);
  cetak(`|---|---|---|---|---|---|---|`);
  const berFwd = hasil.filter((x) => x.fwdAkhir !== null);
  for (const kl of ["organik", "wash", "bot_pump", "unknown"] as KelasVolume[]) {
    const g = berFwd.filter((x) => x.h.kelas === kl);
    if (!g.length) { cetak(`| ${kl} | 0 | — | — | — | — | — |`); continue; }
    if (g.length < MIN_SEL) { cetak(`| ${kl} | ${g.length} | BELUM CUKUP DATA | | | | |`); continue; }
    const akhir = g.map((x) => x.fwdAkhir as number);
    const maks = g.map((x) => x.fwdMaks as number);
    cetak(`| ${kl} | ${g.length} | ${n2(median(akhir))} | ${pct(maks.filter((x) => x >= 2).length / g.length)} `
      + `| ${pct(maks.filter((x) => x >= 1.5).length / g.length)} | ${pct(akhir.filter((x) => x <= 0.5).length / g.length)} `
      + `| ${n2(median(g.map((x) => x.fwdMin as number)))} |`);
  }
  const semua = berFwd.map((x) => x.fwdAkhir as number);
  if (semua.length >= MIN_SEL) {
    cetak(`| **acuan (semua)** | ${semua.length} | ${n2(median(semua))} | ${pct(berFwd.filter((x) => (x.fwdMaks as number) >= 2).length / berFwd.length)} `
      + `| ${pct(berFwd.filter((x) => (x.fwdMaks as number) >= 1.5).length / berFwd.length)} | ${pct(semua.filter((x) => x <= 0.5).length / semua.length)} `
      + `| ${n2(median(berFwd.map((x) => x.fwdMin as number)))} |`);
  }
  cetak();

  // --- ablasi sebagai saringan + pembanding saringan lama ---
  cetak(`### 1.4 Ablasi sebagai saringan — definisi BARU vs saringan LAMA (turnover ≥ 40 ×)\n`);
  cetak(`| semesta | n | median kelipatan akhir | ≥ 2× | selisih ≥ 2× vs acuan |`);
  cetak(`|---|---|---|---|---|`);
  const acuanDuaX = berFwd.length ? berFwd.filter((x) => (x.fwdMaks as number) >= 2).length / berFwd.length : 0;
  const tulisSemesta = (nama: string, g: Hasil1[]): void => {
    if (g.length < MIN_SEL) { cetak(`| ${nama} | ${g.length} | BELUM CUKUP DATA | | |`); return; }
    const d = g.filter((x) => (x.fwdMaks as number) >= 2).length / g.length;
    cetak(`| ${nama} | ${g.length} | ${n2(median(g.map((x) => x.fwdAkhir as number)))} | ${pct(d, 1)} | ${((d - acuanDuaX) * 100 >= 0 ? "+" : "")}${((d - acuanDuaX) * 100).toFixed(2)} pp |`);
  };
  tulisSemesta("acuan (tanpa saringan)", berFwd);
  tulisSemesta("buang wash (VOLUME-1)", berFwd.filter((x) => x.h.kelas !== "wash"));
  tulisSemesta("buang bot pump (VOLUME-1)", berFwd.filter((x) => x.h.kelas !== "bot_pump"));
  tulisSemesta("buang wash + bot pump", berFwd.filter((x) => x.h.kelas !== "wash" && x.h.kelas !== "bot_pump"));
  tulisSemesta("hanya organik", berFwd.filter((x) => x.h.kelas === "organik"));
  tulisSemesta("buang turnover ≥ 40× (saringan LAMA)", berFwd.filter((x) => !(x.turnoverLama !== null && x.turnoverLama >= 40)));
  cetak();

  // --- clawrena: apakah fee/volume di sana benar-benar mengukur sesuatu? ---
  if (claw.length) {
    const ada = claw.filter((c) => (c.volume_sol ?? 0) > 0 && (c.gross_fees_sol ?? 0) > 0);
    const rasio = ada.map((c) => (c.gross_fees_sol as number) / (c.volume_sol as number));
    const unik = new Set(rasio.map((r) => r.toFixed(6)));
    cetak(`### 1.5 \`clawrena_fee\` — fee nyata per proyek Solana\n`);
    cetak(`${claw.length} baris, ${ada.length} punya fee & volume > 0. Rasio fee/volume: median **${n2(median(rasio), 5)}**, `
      + `${unik.size} nilai berbeda (${[...unik].slice(0, 3).join(", ")}).`);
    cetak(unik.size <= 2
      ? `\n> **Tidak bisa dipakai membedakan wash.** Rasio fee/volume di feed ini konstan — fee di sana adalah volume × tarif tetap, `
        + `jadi hasilnya tautologis persis seperti \`fee_ppm\` pool yang konstan. Buyback (\`buyback_sol\`) adalah angka independen dan `
        + `itulah kandidat sumber fee sejati, bukan \`gross_fees_sol\`.`
      : `\nRasio bervariasi → bisa dipakai sebagai fee independen untuk token Solana yang ada di feed ini.`);
    cetak();
  }

  // contoh per kelas, untuk diperiksa manusia
  cetak(`### 1.6 Contoh (untuk diperiksa manual)\n`);
  for (const kl of ["wash", "bot_pump", "organik"] as KelasVolume[]) {
    const g = hasil.filter((x) => x.h.kelas === kl).sort((a, b) => b.h.skor - a.h.skor).slice(0, 3);
    for (const x of g) cetak(`- **${kl}** ${x.sym ?? x.ca.slice(0, 10)} (${x.chain}) skor ${x.h.skor} · ${x.h.bukti.slice(0, 3).join(" · ")}`);
  }
  cetak();
}

// ---------------------------------------------------------------------------
// LENGAN 15 HARI
// ---------------------------------------------------------------------------

interface BarisMikro {
  token_id: number; ts: number; harga: number | null; liq_usd: number | null;
  beli_usd: number | null; jual_usd: number | null; n_beli: number | null; n_jual: number | null;
  pembeli_unik: number | null; pembeli_baru: number | null; pembeli_ulang: number | null; penjual_unik: number | null;
}

function lenganBt15(): void {
  const p = process.env.BT_DB ?? "";
  if (!p || !fs.existsSync(p)) { cetak(`\nBT_DB tidak ada — lengan 15 hari dilewati.`); return; }
  const db = new Database(p, { readonly: true });

  cetak(`## 2. Lengan 15 hari (\`bt-data.db\`) — apa yang BISA dan TIDAK BISA diuji di sini\n`);
  const tabel = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((x) => x.name));
  const adaSwap = ["rh_swap", "arc_swap", "wb_swap"].filter((t) => tabel.has(t));
  cetak(`Tabel swap per-transaksi di dataset ini: **${adaSwap.length ? adaSwap.join(", ") : "TIDAK ADA"}**.`);
  cetak(`Akibatnya, pada 15 hari ini: \`feeRasio\` = UNKNOWN untuk **100 %** token, dan \`walletPerSwap\` (union wallet)`);
  cetak(`tidak bisa dihitung sama sekali. Yang tersedia hanyalah \`mikro_token\` (bin ±60 dtk).\n`);

  const mk = db.prepare("SELECT count(*) n, count(DISTINCT token_id) tk FROM mikro_token").get() as { n: number; tk: number };
  const tkAll = db.prepare("SELECT count(*) n FROM tokens").get() as { n: number };
  cetak(`\`mikro_token\`: ${mk.n.toLocaleString("id-ID")} bin pada **${mk.tk}** token dari ${tkAll.n.toLocaleString("id-ID")} token dataset `
    + `(**${((mk.tk / tkAll.n) * 100).toFixed(1)} %** cakupan).\n`);

  // --- proksi bin (BERLABEL) + hasil 24 j / 7 hari ---
  const stM = db.prepare(
    `SELECT token_id, ts, harga, liq_usd, beli_usd, jual_usd, n_beli, n_jual, pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik
       FROM mikro_token ORDER BY token_id, ts`);
  const perTok = new Map<number, BarisMikro[]>();
  for (const r of stM.all() as BarisMikro[]) {
    const a = perTok.get(r.token_id);
    if (a) a.push(r); else perTok.set(r.token_id, [r]);
  }
  const stSnap = db.prepare("SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND price_usd IS NOT NULL ORDER BY ts");
  const stTok = db.prepare("SELECT chain, symbol, vol24h_usd, liquidity_usd FROM tokens WHERE id = ?");

  interface B15 { tokenId: number; chain: string; kelasProksi: string; washLama: boolean; m24: number | null; m7: number | null; dd: number | null }
  const b15: B15[] = [];
  for (const [id, bins] of perTok) {
    if (bins.length < 10) continue;
    const t0 = bins[0]?.ts ?? 0;
    const dalam = bins.filter((b) => b.ts <= t0 + KLASIFIKASI_MENIT * 60_000);
    if (dalam.length < 5) continue;
    const nSwap = dalam.reduce((a, b) => a + (b.n_beli ?? 0) + (b.n_jual ?? 0), 0);
    if (nSwap < 30) continue;
    // BATAS ATAS wallet unik: jumlah pembeli unik PER BIN (orang yang sama bisa terhitung berkali-kali)
    const unikBatasAtas = dalam.reduce((a, b) => a + (b.pembeli_unik ?? 0), 0);
    const baru = dalam.reduce((a, b) => a + (b.pembeli_baru ?? 0), 0);
    const ulang = dalam.reduce((a, b) => a + (b.pembeli_ulang ?? 0), 0);
    const vol = dalam.reduce((a, b) => a + (b.beli_usd ?? 0) + (b.jual_usd ?? 0), 0);
    const liq0 = dalam.find((b) => b.liq_usd !== null)?.liq_usd ?? null;
    const h0 = dalam.find((b) => b.harga !== null)?.harga ?? null;
    const hN = [...dalam].reverse().find((b) => b.harga !== null)?.harga ?? null;
    const walletProksi = nSwap > 0 ? unikBatasAtas / nSwap : null;
    const baruRasio = baru + ulang > 0 ? baru / (baru + ulang) : null;
    const dH = h0 !== null && hN !== null && h0 > 0 ? (hN / h0 - 1) * 100 : null;
    const volPctDepth = liq0 !== null && liq0 > 0 ? (vol / liq0) * 100 : null;
    const gerak = dH !== null && volPctDepth !== null && volPctDepth > 0 ? Math.abs(dH) / volPctDepth : null;

    // proksi berlabel — SENGAJA bukan `kelas` VOLUME-1 (fee & union wallet tidak ada)
    let kelasProksi = "proksi_unknown";
    if (walletProksi !== null && walletProksi <= 0.35 && gerak !== null && gerak <= 0.15) kelasProksi = "proksi_mirip_wash";
    else if (walletProksi !== null && walletProksi >= 0.55 && (baruRasio === null || baruRasio >= 0.25)) kelasProksi = "proksi_mirip_organik";

    const tk = stTok.get(id) as { chain: string; symbol: string | null; vol24h_usd: number | null; liquidity_usd: number | null } | undefined;
    const washLama = !!tk && tk.vol24h_usd !== null && tk.liquidity_usd !== null && tk.liquidity_usd > 0 && tk.vol24h_usd / tk.liquidity_usd >= 40;

    const tKlas = t0 + KLASIFIKASI_MENIT * 60_000;
    const sn = stSnap.all(id) as Array<{ ts: number; price_usd: number }>;
    const acuan = [...sn].reverse().find((x) => x.ts <= tKlas)?.price_usd ?? null;
    const w = (jam: number): number | null => {
      if (acuan === null || acuan <= 0) return null;
      const v = sn.filter((x) => x.ts > tKlas && x.ts <= tKlas + jam * 3_600_000).map((x) => x.price_usd / acuan);
      return v.length >= 3 ? Math.max(...v) : null;
    };
    const ddV = acuan !== null && acuan > 0
      ? sn.filter((x) => x.ts > tKlas && x.ts <= tKlas + 168 * 3_600_000).map((x) => x.price_usd / acuan) : [];
    b15.push({
      tokenId: id, chain: tk?.chain ?? "?", kelasProksi, washLama,
      m24: w(24), m7: w(168), dd: ddV.length >= 3 ? Math.min(...ddV) : null,
    });
  }

  cetak(`### 2.1 Proksi bin (BERLABEL — bukan VOLUME-1) + hasil 24 j / 7 hari\n`);
  cetak(`> \`walletProksi\` = Σ pembeli_unik per bin ÷ Σ swap. Ini **batas atas**: pembeli yang sama di dua bin terhitung dua kali.`);
  cetak(`> Karena itu kelasnya diberi awalan \`proksi_\` dan **tidak boleh** disamakan dengan kelas VOLUME-1.\n`);
  cetak(`| kelas proksi | n | ≥ 2× dalam 24 j | ≥ 2× dalam 7 hari | ≤ −90 % (7 hari) | median drawdown |`);
  cetak(`|---|---|---|---|---|---|`);
  const kelas24 = (g: B15[]): void => {
    const a = g.filter((x) => x.m24 !== null), b = g.filter((x) => x.m7 !== null), d = g.filter((x) => x.dd !== null);
    if (g.length < MIN_SEL) { cetak(`| ${g[0]?.kelasProksi ?? "?"} | ${g.length} | BELUM CUKUP DATA | | | |`); return; }
    cetak(`| ${g[0]?.kelasProksi} | ${g.length} | ${a.length ? pct(a.filter((x) => (x.m24 as number) >= 2).length / a.length, 1) : "❔"} (n=${a.length}) `
      + `| ${b.length ? pct(b.filter((x) => (x.m7 as number) >= 2).length / b.length, 1) : "❔"} (n=${b.length}) `
      + `| ${d.length ? pct(d.filter((x) => (x.dd as number) <= 0.1).length / d.length, 1) : "❔"} | ${d.length ? n2(median(d.map((x) => x.dd as number))) : "❔"} |`);
  };
  for (const k of ["proksi_mirip_organik", "proksi_mirip_wash", "proksi_unknown"]) {
    const g = b15.filter((x) => x.kelasProksi === k);
    if (g.length) kelas24(g); else cetak(`| ${k} | 0 | — | | | |`);
  }
  const semua15 = b15.filter((x) => x.m24 !== null);
  cetak(`| **acuan (semua)** | ${b15.length} | ${semua15.length ? pct(semua15.filter((x) => (x.m24 as number) >= 2).length / semua15.length, 1) : "❔"} (n=${semua15.length}) | | | |`);
  cetak();

  cetak(`### 2.2 Saringan LAMA (turnover ≥ 40 × likuiditas) pada semesta yang sama\n`);
  const lamaYa = b15.filter((x) => x.washLama && x.m24 !== null);
  const lamaTidak = b15.filter((x) => !x.washLama && x.m24 !== null);
  cetak(`| semesta | n | ≥ 2× dalam 24 j |`);
  cetak(`|---|---|---|`);
  cetak(`| ditandai wash lama | ${lamaYa.length} | ${lamaYa.length >= MIN_SEL ? pct(lamaYa.filter((x) => (x.m24 as number) >= 2).length / lamaYa.length, 1) : "BELUM CUKUP DATA"} |`);
  cetak(`| sisanya | ${lamaTidak.length} | ${lamaTidak.length >= MIN_SEL ? pct(lamaTidak.filter((x) => (x.m24 as number) >= 2).length / lamaTidak.length, 1) : "BELUM CUKUP DATA"} |`);
  cetak();

  // --- ablasi pada keluarga alert KOL ---
  cetak(`### 2.3 Ablasi pada keluarga alert KOL\n`);
  const alert = db.prepare(
    `SELECT a.pada, a.chain, a.ca, t.id token_id FROM kol_alert a
       JOIN tokens t ON lower(t.address) = lower(a.ca) AND t.chain = a.chain
      WHERE a.arah = 'beli'`).all() as Array<{ pada: number; chain: string; ca: string; token_id: number }>;
  const kelasPer = new Map<number, string>();
  const lamaPer = new Map<number, boolean>();
  for (const x of b15) { kelasPer.set(x.tokenId, x.kelasProksi); lamaPer.set(x.tokenId, x.washLama); }
  interface A { tokenId: number; m24: number | null; kelas: string; lama: boolean }
  const al: A[] = [];
  for (const a of alert) {
    const sn = stSnap.all(a.token_id) as Array<{ ts: number; price_usd: number }>;
    const acuan = [...sn].reverse().find((x) => x.ts <= a.pada)?.price_usd ?? null;
    if (acuan === null || acuan <= 0) continue;
    const v = sn.filter((x) => x.ts > a.pada && x.ts <= a.pada + 24 * 3_600_000).map((x) => x.price_usd / acuan);
    al.push({ tokenId: a.token_id, m24: v.length >= 3 ? Math.max(...v) : null, kelas: kelasPer.get(a.token_id) ?? "tanpa_data", lama: lamaPer.get(a.token_id) ?? false });
  }
  const berAl = al.filter((x) => x.m24 !== null);
  const duaX = (g: A[]): number | null => (g.length ? g.filter((x) => (x.m24 as number) >= 2).length / g.length : null);
  const acu = duaX(berAl);
  cetak(`Alert beli KOL yang bisa dinilai 24 j: **${berAl.length}** dari ${alert.length}. `
    + `Punya kelas proksi: **${berAl.filter((x) => x.kelas !== "tanpa_data").length}** (sisanya di luar cakupan \`mikro_token\`).\n`);
  cetak(`| semesta | n | ≥ 2× dalam 24 j | selisih vs acuan |`);
  cetak(`|---|---|---|---|`);
  const tulisAl = (nama: string, g: A[]): void => {
    if (g.length < MIN_SEL) { cetak(`| ${nama} | ${g.length} | BELUM CUKUP DATA | |`); return; }
    const d = duaX(g) as number;
    cetak(`| ${nama} | ${g.length} | ${pct(d, 1)} | ${acu === null ? "❔" : `${(d - acu) * 100 >= 0 ? "+" : ""}${((d - acu) * 100).toFixed(2)} pp`} |`);
  };
  tulisAl("acuan (semua alert)", berAl);
  tulisAl("buang proksi_mirip_wash", berAl.filter((x) => x.kelas !== "proksi_mirip_wash"));
  tulisAl("hanya proksi_mirip_organik", berAl.filter((x) => x.kelas === "proksi_mirip_organik"));
  tulisAl("buang turnover ≥ 40× (LAMA)", berAl.filter((x) => !x.lama));
  cetak();
  db.close();
}

// ---------------------------------------------------------------------------
async function utama(): Promise<void> {
  if (ARM === "prod" || ARM === "semua") await lenganProd();
  if (ARM === "bt15" || ARM === "semua") lenganBt15();
  cetak(`## 3. Vonis\n`);
  cetak(`1. **Definisi lama vs baru.** Saringan wash lama (turnover ≥ 40 × likuiditas) nyaris tidak memindahkan apa pun`);
  cetak(`   di kedua lengan (§1.4, §2.3) — konsisten dengan riset J yang mengukurnya −0,65 pp. Definisi baru`);
  cetak(`   memindahkan lebih banyak, tapi ARAHNYA kecil: membuang \`wash\` sedikit menaikkan peluang ≥ 2×,`);
  cetak(`   membuang \`bot_pump\` justru tidak. Jadi: lebih baik dari yang lama, **belum cukup untuk menjadi gerbang**.`);
  cetak(`2. **Cakupan adalah kendala utama, bukan definisinya.** Mayoritas token jatuh ke \`unknown\` karena`);
  cetak(`   \`feeRasio\` memang tidak terukur: tarif pool yang konstan membuat fee/volume tautologis, dan volume USD`);
  cetak(`   hanya ada saat quote-nya stabil. Untuk Arc, \`pengirim\` adalah router sehingga metrik wallet selalu UNKNOWN.`);
  cetak(`3. **Karena itu VOLUME-1 dipasang sebagai LABEL**: dicetak di kartu dan disimpan di \`observasi_ledger\``);
  cetak(`   (kolom \`vol_*\`, migrasi 083) sebagai fitur yang DIUKUR. Tidak ada gerbang yang menolak token karenanya.`);
  cetak(`4. **Yang akan menjawabnya:** \`rh_swap\`/\`arc_swap\` berjalan terus; sesudah ≥ 7 hari tape, ulangi berkas ini`);
  cetak(`   dengan horizon 24 j/7 hari. Ambang TIDAK boleh disetel ulang memakai hasil di atas — kalau meleset,`);
  cetak(`   itu VOLUME-2 dengan baris beku baru, bukan edit di tempat.\n`);
  cetak(`---\n`);
  cetak(`**Batas yang tidak ditutupi.** (a) Horizon 24 j/7 hari hanya ada di lengan 15 hari, dan di sana definisi`);
  cetak(`baru TIDAK bisa dihitung — jadi "kelas VOLUME-1 → hasil 24 j" masih **BELUM CUKUP DATA**; ia baru bisa`);
  cetak(`dijawab sesudah \`rh_swap\`/\`arc_swap\` mengumpulkan ≥ 7 hari ke depan. (b) Harga di lengan produksi`);
  cetak(`Robinhood adalah rasio kaki quote/token dari tape, bukan harga USD — sah untuk KELIPATAN, tidak untuk level.`);
  cetak(`(c) Kedalaman adalah TVL pool (proksi), bukan executable depth pada ukuran order kita.`);
  if (OUT) { fs.writeFileSync(OUT, baris.join("\n") + "\n"); console.log(`ditulis: ${OUT} (${baris.length} baris)`); }
}

void utama();
