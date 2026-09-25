// ============================================================================
// BDY SUSUL — replay SEMUA pilihan Badidoyo sejak 25 Sep 2026 00:50 WIB (atau --sejak=<ms>) dengan aturan BDY yang PERSIS sama
// dengan job (uraiPesanBdy → simulasiBdy: keputusanHargaBdy + lilinE2Ok) di lilin 1 m GMGN. HANYA BACA DB, tidak menulis apa pun,
// tidak ada order. Membandingkan:
//   (a) langsung            — modal penuh di close lilin pesan
//   (b) duaLangkah vol 10/20/30 — Entry 1 1/3 + Entry 2 2/3 (zona 5–20 % di bawah acuan + hammer + volume ≥ 1,5× rata-rata N lilin,
//       atau ZONA ENTRI KONFIRMASI badidog), cut −20 % acuan tanpa konfirmasi. N (panjang rata-rata volume) = PILIHAN DESAIN,
//       BUKAN DARI PANDUAN — 10/20/30 = sensitivitas.
// Modal $10 per token per varian. Fill di CLOSE lilin 1 m (proksi "dua bacaan berturut"); TANPA biaya/slippage (paper kotor).
// TOTAL $ = terealisasi + sisa dinilai close lilin terakhir.
//
//   MCH_RISET=1 npx tsx src2/alat/bdy-susul.ts [--sejak=<ms epoch>] [--maks=<n token>] [--jeda=<ms antar token, bawaan 1200>]
//
// Jalankan di mesin yang DB-nya memuat badi_pesan (DB laptop kosong untuk MEMEBADI). Di server 1 core: nice + nohup, satu proses.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { fetchKlineOpenRentang } from "../collectors/gmgnOpen.js";
import { DEPS_LEVEL_SR_ASLI } from "../belajar/levelSupport.js";
import { bacaAngkaSkala } from "../belajar/kolCall.js";
import { simulasiBdy, uraiPesanBdy, type HasilSimBdy, type PesanBdy } from "../dagang/bdy.js";
import type { Candle } from "../collectors/types.js";

if (process.env.MCH_RISET !== "1") {
  console.log("Alat riset (hanya baca): jalankan dengan MCH_RISET=1 npx tsx src2/alat/bdy-susul.ts [--sejak=<ms>] [--maks=<n>] [--jeda=<ms>]");
  process.exit(1);
}
const arg = (n: string, d: number): number => { const v = process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3); const k = Number(v); return v && Number.isFinite(k) && k > 0 ? k : d; };
const SEJAK = arg("sejak", Date.UTC(2026, 8, 24, 17, 50)); // 25 Sep 2026 00:50 WIB
const MAKS = arg("maks", 1_000);
const JEDA = arg("jeda", 1_200);
const MODAL = 10;
const VOL = [10, 20, 30] as const;
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const wib = (ms: number): string => new Date(ms + 7 * 3600_000).toISOString().slice(5, 16).replace("T", " ");
const f = (v: number): string => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
const fmtMc = (v: number | null): string => (v === null ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${(v / 1e3).toFixed(1)}K`);

interface Pilihan { ca: string; sym: string | null; pickMs: number; pemicu: string; acuanMc: number | null; acuanSumber: string | null; eorMs: number | null; zonaMs: number | null; supplyKartu: number | null }

/** Supply dari kartu TokenScan (➰ MC: $44.14K / ➰ USD: 0.00004603) — cadangan bila GMGN tidak menjawab. */
function supplyKartu(teks: string): number | null {
  const mc = teks.match(/MC:\s*\$\s*(\d+(?:[.,]\d+)?)\s*([KkMmBb])?/);
  const usd = teks.match(/USD:\s*\$?\s*(\d+(?:\.\d+)?(?:e-?\d+)?)/);
  const m = mc ? bacaAngkaSkala(mc[1]!, mc[2] ?? "") : null;
  const u = usd ? Number(usd[1]) : NaN;
  return m && u > 0 ? m / u : null;
}

async function main(): Promise<void> {
  const db = getDb();
  const cfg = getConfig().bdy;
  const rows = db.prepare(`SELECT id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ticker, mcap_saat FROM badi_pesan
    WHERE pada_pesan >= ? ORDER BY pada_pesan, id`).all(SEJAK) as PesanBdy[];
  console.log(`pesan MEMEBADI sejak ${wib(SEJAK)} WIB: ${rows.length} · pengirim pilihan: ${cfg.pengirim.join(",")}`);
  // urut waktu, aturan SAMA dengan job: pilihan PERTAMA per token; First Call melengkapi acuan; END OF RUN / ZONA pertama sesudah pilihan
  const peta = new Map<string, Pilihan>();
  for (const p of rows) {
    const a = uraiPesanBdy(p, cfg.pengirim);
    if (!a) continue;
    for (const ca of a.ca) {
      const x = peta.get(ca);
      if (a.jenis === "eor") { if (x && x.eorMs === null) x.eorMs = p.pada_pesan; continue; }
      if (a.jenis === "zona") { if (x && x.zonaMs === null) x.zonaMs = p.pada_pesan; continue; }
      if (!x) { peta.set(ca, { ca, sym: a.sym, pickMs: p.pada_pesan, pemicu: a.pemicu, acuanMc: a.acuanMc, acuanSumber: a.acuanSumber, eorMs: null, zonaMs: null, supplyKartu: a.pemicu === "first_call" ? supplyKartu(p.teks) : null }); continue; }
      if (a.pemicu === "first_call" && a.acuanMc && x.acuanSumber !== "first_call" && p.pada_pesan - x.pickMs <= 60_000) {
        // kartu datang ±1 dtk sesudah CA ditempel — di job ia terbaca sebelum Entry 1 (tick 20 dtk); lebih lambat dari 1 mnt = sesudah E1
        x.acuanMc = a.acuanMc; x.acuanSumber = "first_call"; x.sym = x.sym ?? a.sym; x.supplyKartu = supplyKartu(p.teks);
      } else if (!x.sym && a.sym) x.sym = a.sym;
    }
  }
  const daftar = [...peta.values()].slice(0, MAKS);
  console.log(`pilihan unik: ${peta.size}${daftar.length < peta.size ? ` (diproses ${daftar.length})` : ""}\n`);
  const kini = Date.now();
  type Baris = { p: Pilihan; lan: HasilSimBdy; dua: Record<number, HasilSimBdy>; supply: number | null; nLilin: number };
  const hasil: Baris[] = [];
  for (const p of daftar) {
    let lilin: Candle[] = [];
    try { lilin = await fetchKlineOpenRentang("solana", p.ca, "1m", p.pickMs - 60_000, kini); } catch (err) { console.log(`  ${p.sym ?? p.ca.slice(0, 6)}: lilin gagal — ${String(err).slice(0, 100)}`); }
    let supply: number | null = null;
    try { const hm = await DEPS_LEVEL_SR_ASLI.hargaMc("solana", p.ca); supply = hm ? hm.mc / hm.harga : null; } catch { supply = null; }
    supply = supply ?? p.supplyKartu;
    const opsi = { modal: MODAL, pickMs: p.pickMs, acuanMc: p.acuanMc, supply, eorMs: p.eorMs, zonaMs: p.zonaMs };
    const lan = simulasiBdy(lilin, { ...opsi, mode: "langsung", volRata: cfg.volRataLilin });
    const dua: Record<number, HasilSimBdy> = {};
    for (const v of VOL) dua[v] = simulasiBdy(lilin, { ...opsi, mode: "duaLangkah", volRata: v });
    hasil.push({ p, lan, dua, supply, nLilin: lilin.length });
    await tidur(JEDA);
  }
  const ket = (h: HasilSimBdy): string => !h.masuk ? (h.keluar ?? "tanpa lilin") : [h.e2 ? `E2 ${h.e2 === "zona_bot" ? "zona" : "lilin"}@${h.e2Menit}m` : "", h.tp ? "TP" : "", h.keluar ?? "pegang"].filter(Boolean).join(" ");
  console.log(["WIB pilihan", "token", "pemicu", "acuan MC", "MC masuk", "puncak", "langsung", "dua v10", "dua v20", "dua v30", "keterangan (langsung | dua v20)"].join(" | "));
  for (const h of hasil) {
    const mcMasuk = h.lan.e1Harga && h.supply ? h.lan.e1Harga * h.supply : null;
    console.log([
      wib(h.p.pickMs), (h.p.sym ?? h.p.ca.slice(0, 6)).padEnd(10), h.p.pemicu, `${fmtMc(h.p.acuanMc)} (${h.p.acuanSumber ?? "baca"})`, fmtMc(mcMasuk),
      h.lan.puncakX !== null ? `${h.lan.puncakX.toFixed(1)}×` : "-",
      h.lan.masuk ? f(h.lan.pnl) : "-", ...VOL.map((v) => (h.dua[v]!.masuk ? f(h.dua[v]!.pnl) : "-")),
      `${ket(h.lan)} | ${ket(h.dua[20]!)}`,
    ].join(" | "));
  }
  const total = (pilih: (h: Baris) => HasilSimBdy): { n: number; masuk: number; pnl: number; menang: number; tp: number; e2: number; cut: number } => {
    const a = hasil.map(pilih).filter((x) => x.masuk);
    return { n: a.length, masuk: a.reduce((s, x) => s + x.usdMasuk, 0), pnl: a.reduce((s, x) => s + x.pnl, 0), menang: a.filter((x) => x.pnl > 0).length, tp: a.filter((x) => x.tp).length, e2: a.filter((x) => x.e2).length, cut: a.filter((x) => /^cut/.test(x.keluar ?? "")).length };
  };
  console.log(`\nTOTAL (modal $${MODAL}/token, fill di close lilin 1 m, TANPA biaya; sisa dinilai close terakhir):`);
  const cetak = (nama: string, t: ReturnType<typeof total>): void => console.log(`  ${nama.padEnd(22)} n ${t.n} · USD masuk $${t.masuk.toFixed(2)} · TOTAL ${f(t.pnl)} (${t.masuk > 0 ? ((t.pnl / t.masuk) * 100).toFixed(1) : "0"} % per $ masuk) · menang ${t.menang} · TP ${t.tp}${t.e2 || t.cut ? ` · Entry 2 ${t.e2} · cut ${t.cut}` : ""}`);
  cetak("(a) langsung", total((h) => h.lan));
  for (const v of VOL) cetak(`(b) duaLangkah vol ${v}${v === 20 ? " (bawaan)" : ""}`, total((h) => h.dua[v]!));
  console.log("\nCatatan: panjang rata-rata volume (10/20/30 lilin) = PILIHAN DESAIN, BUKAN DARI PANDUAN badidog. Acuan tanpa supply → zona/cut tidak dihitung (hanya ZONA ENTRI KONFIRMASI).");
  const tanpa = hasil.filter((h) => !h.lan.masuk).map((h) => h.p.sym ?? h.p.ca.slice(0, 6));
  if (tanpa.length) console.log(`Tanpa lilin / tidak masuk: ${tanpa.join(", ")}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
