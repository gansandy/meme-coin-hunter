// LAPORAN PM (Profit v1 A7, PM 15 Sep 2026) — satu halaman untuk memutuskan: apakah live untung, apakah gerbang benar, apakah skor rug
// berguna, apakah rem aktif. Dikirim otomatis tiap hari pukul laporanPm.jam WIB (job laporan-pm) dan lewat /pm [jam].
// DB saja; tidak ada panggilan jaringan.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { listOpenLivePositions } from "../db/live.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata / laporan profit → tetap masuk chat utama mode ringkas
import { logger } from "../util/logger.js";
import { formatJakarta, jakartaDateKey, jakartaHour } from "../util/time.js";
import { daftarHijauEfektif } from "./daftarHijau.js";
import { barisPmDl } from "./dipliq.js";
import { ringkasKawanan } from "./kawanan.js";
import { statVarianDuaBiaya } from "./rekonPaper.js";
import { kalibrasiSkorRug } from "./skorRugToken.js";
import { ringkasCepat } from "../cepat/pantauWalletCepat.js";
import { barisPmTs } from "./ts.js";
import { barisPmRekening } from "../dagang/rekeningPaper.js";
import { barisPmCv } from "../dagang/liveCv.js";
import { barisPmTj } from "../dagang/liveTj.js";
import { barisPmBdy } from "../dagang/bdy.js";

const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;

export function ringkasLaporanPm(jam = 24): string {
  const db = getDb();
  const cfg = getConfig();
  const g = cfg.gmgnTrade;
  const now = Date.now();
  const sejak = now - jam * 3600e3;
  const baris: string[] = [`📋 LAPORAN PM Profit v1 — ${formatJakarta(now)} (${jam} jam terakhir)`];

  // 1. Live per chain
  baris.push("\n💸 LIVE");
  for (const chain of ["solana", "robinhood", "arc", "bsc"]) {
    const r = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(pnl_usd), 0) AS pnl, SUM(CASE WHEN pnl_usd > 0 THEN 1 ELSE 0 END) AS menang,
      COALESCE(SUM(CASE WHEN pnl_usd <= 0 THEN pnl_usd END), 0) AS rugi, SUM(CASE WHEN pnl_usd <= 0 THEN 1 ELSE 0 END) AS nRugi
      FROM live_positions WHERE chain = ? AND status = 'CLOSED' AND closed_at >= ?`).get(chain, sejak) as { n: number; pnl: number; menang: number | null; rugi: number; nRugi: number | null };
    const tot = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(pnl_usd), 0) AS pnl FROM live_positions WHERE chain = ? AND status = 'CLOSED' AND opened_at >= ?").get(chain, g.remSejakMs) as { n: number; pnl: number };
    const aktif = g.chains.includes(chain as never);
    if (!aktif && r.n === 0 && tot.n === 0) continue;
    const jeda = Number(kvGet(`live_jeda_chain_${chain}`) ?? 0);
    baris.push(`${chain.toUpperCase()} ${aktif ? "🟢" : "⚪ paper"}${jeda > now ? ` ⏸️ rem sampai ${formatJakarta(jeda)}` : ""}: ${r.n} tutup, menang ${r.menang ?? 0}, PnL ${usd(r.pnl)}${r.nRugi ? `, rugi rata-rata ${usd(r.rugi / r.nRugi)}` : ""} · sejak Profit v1: ${tot.n} posisi ${usd(tot.pnl)}`);
  }
  const buka = listOpenLivePositions();
  if (buka.length) baris.push(`Terbuka: ${buka.map((l) => `$${l.symbol ?? "?"} (${l.chain}, sisa ${Math.round(l.sisa_bps / 100)}%)`).join(", ")}`);
  const alasan = db.prepare(`SELECT (SELECT reason FROM live_trades t WHERE t.live_position_id = lp.id AND t.side = 'SELL' AND t.status = 'SUKSES' AND t.usd > 0 ORDER BY t.id DESC LIMIT 1) AS r,
    COUNT(*) AS n, COALESCE(SUM(lp.pnl_usd), 0) AS pnl FROM live_positions lp WHERE lp.status = 'CLOSED' AND lp.closed_at >= ? GROUP BY r ORDER BY pnl`).all(sejak) as Array<{ r: string | null; n: number; pnl: number }>;
  if (alasan.length) baris.push(`Exit: ${alasan.map((a) => `${(a.r ?? "-").replace(/^F4R: /, "").slice(0, 16)} ${a.n}× ${usd(a.pnl)}`).join(" · ")}`);
  // VARIAN CV (kartu conviction live, 24 Sep 2026): n, terbuka, PnL terealisasi/belum, lewat, live vs kembar paper conv_kartu3x
  try { for (const b of barisPmCv()) baris.push(b); } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan CV gagal"); }
  // VARIAN TJ (tangga KOL Jewawut live, 25 Sep 2026): saklar, level terbeli, posisi terbuka & x terhadap rata-rata tertimbang
  try { for (const b of barisPmTj()) baris.push(b); } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan TJ gagal"); }
  // VARIAN BDY (ikuti pilihan Badidoyo, 26 Sep 2026): PnL paper terealisasi + belum, kaki live
  try { for (const b of barisPmBdy()) baris.push(b); } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan BDY gagal"); }
  const beli = db.prepare("SELECT chain, COUNT(*) AS n FROM live_trades WHERE side = 'BUY' AND status = 'SUKSES' AND ts >= ? GROUP BY chain").all(sejak) as Array<{ chain: string; n: number }>;
  baris.push(`Beli live: ${beli.length ? beli.map((b) => `${b.chain} ${b.n}`).join(", ") : "0"}`);
  // Tahap B0 wawasan 2 (16 Sep 2026, "kamu bisa jadi exit-nya"): latensi alert copyfomo → posisi live dibuka. Median > 30 dtk berarti
  // jalur beli live yang harus diperbaiki, bukan aturan masuknya.
  const lat = (db.prepare("SELECT opened_at, chain, token_address FROM live_positions WHERE opened_at >= ?").all(sejak) as Array<{ opened_at: number; chain: string; token_address: string }>)
    .map((l) => { const a = db.prepare("SELECT pada FROM kol_alert WHERE chain = ? AND lower(ca) = lower(?) AND arah = 'beli' AND pada <= ? ORDER BY pada DESC LIMIT 1").get(l.chain, l.token_address, l.opened_at + 60_000) as { pada: number } | undefined; return a ? (l.opened_at - a.pada) / 1000 : null; })
    .filter((x): x is number => x !== null && x >= 0 && x < 3600).sort((a, b) => a - b);
  if (lat.length) baris.push(`Latensi alert→beli: median ${Math.round(lat[Math.floor(lat.length / 2)]!)} dtk, maks ${Math.round(lat[lat.length - 1]!)} dtk (${lat.length} posisi)`);

  // 2. Gerbang v2 & bayangan
  const tolak = db.prepare("SELECT chain, alasan, position_id FROM gerbang_bayangan WHERE pada >= ?").all(sejak) as Array<{ chain: string; alasan: string; position_id: number | null }>;
  baris.push(`\n🚧 GERBANG v2 (${g.gerbangV2.aktif ? "aktif" : "mati"}): ${tolak.length} beli live ditolak`);
  if (tolak.length) {
    const kel = new Map<string, { n: number; pnl8: number; tutup: number }>();
    const posQ = db.prepare("SELECT status, realized_pnl_usd, invested_usd FROM positions WHERE id = ?");
    for (const t of tolak) {
      const jenis = t.alasan.includes("daftar merah") ? "trader merah" : t.alasan.includes("daftar hijau") ? "bukan hijau" : t.alasan.startsWith("ukuran beli") ? "ukuran" : t.alasan.startsWith("MC") ? "MC" : t.alasan.startsWith("beli lanjutan") ? "beli lanjutan" : t.alasan.startsWith("likuiditas") ? "likuiditas" : t.alasan.startsWith("skor rug") ? "skor rug" : "lain";
      const k = `${t.chain}·${jenis}`;
      const o = kel.get(k) ?? { n: 0, pnl8: 0, tutup: 0 };
      o.n++;
      const p = t.position_id ? (posQ.get(t.position_id) as { status: string; realized_pnl_usd: number; invested_usd: number } | undefined) : undefined;
      if (p && p.status !== "OPEN" && p.invested_usd > 0) { o.tutup++; o.pnl8 += (p.realized_pnl_usd / p.invested_usd) * 8; }
      kel.set(k, o);
    }
    for (const [k, o] of [...kel].sort((a, b) => b[1].n - a[1].n)) baris.push(`  ${k}: ${o.n}× · bayangan (${o.tutup} tutup, per $8) ${usd(o.pnl8)}`);
    baris.push("  (bayangan positif = gerbang membuang untung; negatif = gerbang menyelamatkan uang)");
  }

  // 3. Pembanding paper varian live (per posisi $8)
  const varQ = db.prepare("SELECT value FROM kv WHERE key = ?");
  const paper = db.prepare(`SELECT p.id, p.realized_pnl_usd, p.invested_usd, t.chain FROM positions p JOIN tokens t ON t.id = p.token_id
    WHERE p.status != 'OPEN' AND p.closed_at >= ? AND p.invested_usd > 0 AND t.chain IN ('solana', 'robinhood', 'arc')`).all(sejak) as Array<{ id: number; realized_pnl_usd: number; invested_usd: number; chain: string }>;
  try {
    const st = JSON.parse(kvGet("arc_status") ?? "null") as { pada: number; quote: { ok: boolean; pesan: string }; paper: { n: number; menang: number; pnl8: number }; siap: boolean } | null;
    if (st) baris.push(`🟦 Arc: quote GMGN ${st.quote.ok ? "OK" : `belum (${st.quote.pesan.slice(0, 60)})`} · paper F4A total ${st.paper.n} tutup, menang ${st.paper.menang}, per $8 ${usd(st.paper.pnl8)} · ${st.siap ? "SIAP LIVE" : "belum siap"}`);
  } catch { /* abaikan */ }
  for (const [chain, v] of [["solana", "F4S"], ["robinhood", "F4R"], ["arc", "F4A"]] as const) {
    const s = paper.filter((p) => p.chain === chain && (varQ.get(`varian_posisi_${p.id}`) as { value: string } | undefined)?.value === v);
    if (!s.length) continue;
    const pnl = s.reduce((a, p) => a + (p.realized_pnl_usd / p.invested_usd) * 8, 0);
    baris.push(`📄 Paper ${v} ${chain}: ${s.length} tutup, menang ${s.filter((p) => p.realized_pnl_usd > 0).length}, per $8 ${usd(pnl)}`);
  }

  // 3b. Jalur cepat (Riset M) — satu baris pengukur bayangan: berapa cepat kita mendengar chain sendiri
  // dibanding alert copyfomo, dan berapa banyak beli KOL yang copyfomo lewatkan. Tidak ada posisi dari sini.
  try {
    const c = ringkasCepat(jam);
    if (c) baris.push(c);
  } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan jalur cepat gagal"); }

  // 3b. SEMESTA 30 & varian SC (17 Sep 2026) — jawaban atas dua kritik user: semesta ngawur & "scalping bisa $40→$100".
  //     PnL SC ditampilkan KONSERVATIF (aturan lib-bt) dengan fee NYATA dan dengan skenario fee putaran sc.feeSkenarioPct %.
  try {
    const t = kvGet("semesta30_terkini");
    if (t) {
      const s = JSON.parse(t) as { pada: number; n: number; daftar: Array<{ symbol: string | null; chain: string; skor: number }> };
      const teratas = s.daftar.slice(0, 5).map((d) => `$${d.symbol ?? "?"} ${d.chain} (${d.skor})`).join(", ");
      baris.push(`\n🌐 SEMESTA 30 (${formatJakarta(s.pada)}): ${s.n} token · teratas ${teratas || "-"} · /semesta`);
    }
  } catch { /* kv belum ada */ }
  if (cfg.sc.aktif) {
    const barisSc: string[] = [];
    for (const modal of cfg.sc.modalUsd) {
      const kode = `SC${Math.round(modal)}`;
      const d = statVarianDuaBiaya(kode, jam, cfg.sc.feeSkenarioPct, db, now);
      if (d.nyata.n === 0) continue;
      barisSc.push(
        `${kode} ($${modal}): ${d.nyata.n} tutup · paper ${usd(d.nyata.paper)} · konservatif fee NYATA ${usd(d.nyata.kons)} (menang ${d.nyata.menang}) · ` +
        `skenario fee ${cfg.sc.feeSkenarioPct} %/putaran ${usd(d.skenario.kons)} (menang ${d.skenario.menang})`,
      );
    }
    baris.push(`⚡ SC scalping (PAPER, live OFF): ${barisSc.length ? "" : "belum ada posisi tutup"}`);
    for (const b of barisSc) baris.push(`  ${b}`);
    if (barisSc.length) baris.push("  (selisih dua kolom = berapa banyak biaya nyata memakan strategi putaran cepat)");
  }

  // 3c. VARIAN AS — ARC SNIPER (18 Sep 2026, tindak lanjut Riset N). Paper apa adanya vs penilaian ulang
  //     KONSERVATIF (aturan lib-bt, fee nyata) — plus penyebutnya: berapa pool kandidat yang dinilai dan berapa
  //     yang ditolak karena kita sudah terlambat (pool sudah kena swap sebelum job melihatnya).
  if (cfg.as.aktif) {
    const barisAs: string[] = [];
    for (const modal of cfg.as.modalUsd) {
      const kode = `AS${Math.round(modal)}`;
      const d = statVarianDuaBiaya(kode, jam, cfg.sc.feeSkenarioPct, db, now);
      if (d.nyata.n === 0) continue;
      barisAs.push(`${kode} ($${modal}): ${d.nyata.n} tutup · paper ${usd(d.nyata.paper)} · konservatif ${usd(d.nyata.kons)} (menang ${d.nyata.menang})`);
    }
    try {
      const k = db.prepare("SELECT COUNT(*) n, SUM(lolos) l, SUM(ada_swap) s, SUM(satu_sisi) ss FROM arc_as_kandidat WHERE pada > ?")
        .get(sejak) as { n: number; l: number | null; s: number | null; ss: number | null };
      baris.push(`🎯 AS Arc Sniper (PAPER, live OFF): ${k.n} pool kandidat dinilai · ${k.l ?? 0} masuk · ` +
        `${k.s ?? 0} ditolak karena sudah ada swap (kita terlambat) · ${k.ss ?? 0} likuiditas satu sisi`);
    } catch { /* tabel belum ada (migrasi 064 belum jalan) */ }
    for (const b of barisAs) baris.push(`  ${b}`);
  }

  // 3d. VARIAN DL — DIPLIQ shadow prospektif (17 Sep 2026, Astra §B). Penyebut penuh (setiap sinyal, termasuk
  //     yang ditolak), token unik BARU, dan DUA replay rekening $40 (pusat & stres) — bukan pengurangan di atas
  //     kertas. Tidak ada kartu untuk varian ini; baris ini satu-satunya tempat ia dilaporkan.
  try {
    for (const b of barisPmDl()) baris.push(b);
  } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan DL gagal"); }

  // 3e. KAWANAN7 — shadow aliran wallet seluruh launchpad Robinhood (17 Sep 2026, Astra §A). Peluang, fill,
  //     net per LENGAN, token unik, unknown %, latensi p50/p95. Paper; KW* tidak ada di pt.varianGerbang.
  try {
    baris.push(ringkasKawanan(jam, db));
  } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan KAWANAN7 gagal"); }

  // 3f. VARIAN TS — tesis → support → absorpsi. Aturan berhenti BEKU: 30 token unik & 20 episode selesai.
  try {
    for (const b of barisPmTs()) baris.push(b);
  } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan TS gagal"); }

  // 3g. REKENING PAPER $40 PER KEBIJAKAN (18 Sep 2026, Astra P2) — pembatas kas & slot yang membuat angka di
  //     atas punya arti bagi modal pemilik: saldo, realized/unrealized, fee, MDD, slot, entry yang DITOLAK
  //     karena modal/slot, eligible_from, dan jumlah TOKEN-EPISODE unik (bukan jumlah tick).
  try {
    for (const b of barisPmRekening()) baris.push(b);
  } catch (err) { logger.debug({ err: String(err) }, "laporan PM: ringkasan rekening paper gagal"); }

  // 4. Skor rug & daftar trader
  const kal = kalibrasiSkorRug(7, db);
  baris.push(`\n🧯 Skor rug 7 hari (rug 24 jam): ${kal.map((k) => `${k.rentang} ${k.n ? `${Math.round((k.tingkat ?? 0) * 100)}%/${k.n}` : "-"}`).join(" · ")}`);
  for (const chain of g.gerbangV2.chains) {
    const ef = daftarHijauEfektif(chain);
    const mode = g.gerbangV2.modeDaftarChain[chain] ?? "hijau";
    baris.push(`👥 ${chain}: mode ${mode} · hijau ${ef.handles.size} · merah ${ef.merah.size}${ef.merah.size ? ` (${[...ef.merah].slice(0, 8).join(", ")})` : ""}`);
  }
  return baris.join("\n");
}

/**
 * Laporan dipotong menjadi beberapa pesan ≤ 3900 karakter (batas Telegram). 18 Sep 2026: sesudah blok rekening
 * paper $40 ditambahkan, satu pesan tidak lagi cukup — dan memotong diam-diam berarti angka yang justru diminta
 * Astra (saldo, tolak modal/slot, eligible_from) hilang dari laporan.
 */
export function bagianLaporanPm(jam = 24, maks = 3900): string[] {
  const out: string[] = [];
  let buf = "";
  for (const b of ringkasLaporanPm(jam).split("\n")) {
    const potong = b.length > maks ? b.slice(0, maks) : b;
    if (buf.length + potong.length + 1 > maks) { if (buf) out.push(buf); buf = potong; continue; }
    buf = buf ? `${buf}\n${potong}` : potong;
  }
  if (buf) out.push(buf);
  return out.length ? out : ["(laporan kosong)"];
}

export async function laporanPmTick(): Promise<void> {
  const c = getConfig().laporanPm;
  if (!c.aktif) return;
  const hari = jakartaDateKey();
  if (jakartaHour() !== c.jam || kvGet("laporan_pm_terakhir") === hari) return;
  kvSet("laporan_pm_terakhir", hari);
  try { for (const b of bagianLaporanPm(24)) notify(b); } catch (err) { logger.warn({ err: String(err) }, "laporan PM gagal"); }
}
