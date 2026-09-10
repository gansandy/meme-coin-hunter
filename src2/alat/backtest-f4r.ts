// BACKTEST F4R (Runner Engine) — DB SAJA, TANPA RPC. Memutar ulang posisi F4 yang punya deret mikro_token per menit:
// exit F4 asli (realized_pnl_usd) vs F4 disimulasikan ulang di deret yang sama vs exit F4R (state machine) di deret yang sama.
// Keputusan F4R memakai PERSIS fungsi bot: runner/metrik.ts → runner/skor.ts → runner/exitF4R.ts.
//
//   npx tsx src2/alat/backtest-f4r.ts --json <berkas.json>            (salinan data dari server, lihat komentar di bawah)
//   npx tsx src2/alat/backtest-f4r.ts --db <path hunter.db> [hari=3]   (baca DB langsung, READONLY, tanpa migrasi)
//   opsi: --set skorTahan=70 --set lantaiKerasPct=40 --set kedalamanSwingPct=6 --set keluarDistribusiHanyaSaatRugi=false
//         --detail <posId>  (cetak lini masa state per menit satu posisi)
//
// Berkas JSON = {posisi:[{id, token_id, chain, symbol, opened_at, closed_at, capital_usd, avg_entry_price, realized_pnl_usd,
//   close_reason, tp_json, isi_pertama, trades:[{ts,side,price,qty,usd,fee_usd,reason}], mikro:[baris mikro_token],
//   snap:[baris token_snapshots], holder:[{ts,address,usd_value}], gmgn}]} — dihasilkan skrip baca-saja di server.
//
// Aturan simulasi (sama untuk F4 sim & F4R): tiap baris harga = satu "tick tutup" (konfirmasi = kondisi terpenuhi di tick itu);
// biaya jual = model paper (slippage 1% + price impact, fee 2%, biaya tetap $0,207, sewa akun $0,209 kembali saat jual habis);
// entry & biaya beli = persis trade BUY F4 asli (posisi kembar). Thesis stop umum yang menutup F4 asli (perputaran bot,
// turnover, volume mati, holder beku, rug) DISALIN ke F4R pada waktu & harga yang sama — aturan itu berlaku untuk semua
// varian. Time stop TIDAK disalin (F4R punya aturannya sendiri: 240 mnt kecuali RUNNER). Deret berakhir → posisi yang masih
// terbuka dinilai di harga terakhir (MTM). Cakupan mikro = umur posisi F4 + 60 mnt sesudah tutup (pengumpul berhenti),
// jadi F4R yang bertahan lebih lama dari itu hanya bisa dinilai sejauh data yang ada.
import fs from "node:fs";
import Database from "better-sqlite3";
import { barisMikroDariRow, barisSnapDariRow, deretHarga, hitungMetrik, OPSI_METRIK_DEFAULT, type DeretToken, type OpsiMetrik } from "../runner/metrik.js";
import { BATAS_STATE_DEFAULT, hitungSkor, type StateRunner } from "../runner/skor.js";
import { putuskanExitF4R, type KonfigExitF4R } from "../runner/exitF4R.js";

interface Trade { ts: number; side: string; price: number; qty: number; usd: number; fee_usd: number; reason: string | null }
interface PosisiData {
  id: number; token_id: number; chain: string; symbol: string | null; opened_at: number; closed_at: number | null; capital_usd: number;
  avg_entry_price: number | null; realized_pnl_usd: number; close_reason: string | null; isi_pertama: number | null;
  trades: Trade[]; mikro: Array<Record<string, number | null>>; snap: Array<Record<string, number | null>>; holder: Array<{ ts: number; address: string; usd_value: number | null }>;
}

const arg = process.argv.slice(2);
const ambil = (k: string): string | null => { const i = arg.indexOf(k); return i >= 0 && i + 1 < arg.length ? arg[i + 1]! : null; };
const jsonPath = ambil("--json");
const dbPath = ambil("--db");
const detailId = Number(ambil("--detail") ?? 0);
const hari = Number(arg.find((a) => /^\d+$/.test(a)) ?? 3);

// Ambang = bawaan config uji.f4r (disalin agar skrip tidak butuh config.json); --set untuk mencoba nilai lain
const cfg: KonfigExitF4R & { kedalamanSwingPct: number; minMenitData: number; halusMenit: number; batas: typeof BATAS_STATE_DEFAULT; lihatMundurMenit: number } = {
  lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, bufferSwingPct: 3, skorTahan: 65, keluarDistribusiHanyaSaatRugi: true,
  tp1Pct: 43, tp1Porsi: 0.4, timeStopMenit: 240, minNaikPct: 10, minMenitState: 4, kedalamanSwingPct: 8, minMenitData: 5, halusMenit: 3, batas: { ...BATAS_STATE_DEFAULT }, lihatMundurMenit: 20,
};
for (let i = 0; i < arg.length; i++) {
  if (arg[i] !== "--set") continue;
  const [k, v] = (arg[i + 1] ?? "").split("=");
  if (!k || v === undefined) continue;
  const c = cfg as unknown as Record<string, unknown>;
  if (k in c) c[k] = typeof c[k] === "boolean" ? v === "true" : Number(v);
  else if (k in cfg.batas) (cfg.batas as unknown as Record<string, number>)[k] = Number(v);
}
const opsiMetrik: OpsiMetrik = { ...OPSI_METRIK_DEFAULT, kedalamanSwingPct: cfg.kedalamanSwingPct };

function muat(): PosisiData[] {
  if (jsonPath) return (JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { posisi: PosisiData[] }).posisi;
  if (!dbPath) throw new Error("beri --json <berkas> atau --db <hunter.db>");
  const db = new Database(dbPath, { readonly: true });
  const sejak = Date.now() - hari * 86400e3;
  const pos = db.prepare(`SELECT p.*, t.chain, t.symbol FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id WHERE k.value = 'F4' AND p.opened_at > ? ORDER BY p.opened_at`).all(sejak) as Array<PosisiData & { token_id: number }>;
  const qM = db.prepare("SELECT ts, harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual, pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts");
  const qS = db.prepare("SELECT ts, price_usd, liquidity_usd, holder_count, vol1h_usd, buys1h, sells1h FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts");
  const qH = db.prepare("SELECT ts, address, usd_value FROM holder_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts");
  const qT = db.prepare("SELECT ts, side, price, qty, usd, fee_usd, reason FROM trades WHERE position_id = ? ORDER BY ts");
  const qK = db.prepare("SELECT value FROM kv WHERE key = ?");
  return pos.map((p) => {
    const dari = p.opened_at - 20 * 60_000, sampai = p.opened_at + 300 * 60_000;
    const isi = qK.get(`isi_pertama_${p.id}`) as { value: string } | undefined;
    return { ...p, isi_pertama: isi ? Number(isi.value) : null, trades: qT.all(p.id) as Trade[], mikro: qM.all(p.token_id, dari, sampai) as Array<Record<string, number | null>>, snap: qS.all(p.token_id, dari, sampai) as Array<Record<string, number | null>>, holder: qH.all(p.token_id, dari, sampai) as Array<{ ts: number; address: string; usd_value: number | null }> };
  });
}

// ---- model biaya jual paper (eksekutorPaper.ts) ----
const PAPER = { slippageDasarPct: 1, feePct: 2, tetapUsd: 0.103 + 0.103 + 0.001, sewaUsd: 0.209, maxImpactPct: 15 };
function jualBersih(qty: number, harga: number, liq: number | null, jualHabis: boolean): { net: number; fill: number } {
  const gross0 = qty * harga;
  const impact = liq && liq > 0 ? Math.min((gross0 / (liq / 2 + gross0)) * 100, PAPER.maxImpactPct) : PAPER.maxImpactPct;
  const fill = harga * (1 - (PAPER.slippageDasarPct + impact) / 100);
  const gross = qty * fill;
  const fee = (gross * PAPER.feePct) / 100 + PAPER.tetapUsd - (jualHabis ? PAPER.sewaUsd : 0);
  return { net: Math.max(0, gross - fee), fill };
}

interface HasilSim { pnl: number; alasan: string; menit: number; terbuka: boolean; states: string; skorMin: number | null; skorMaks: number | null; nTick: number; lini: string[] }

function simulasi(p: PosisiData, deret: DeretToken, mode: "F4" | "F4R"): HasilSim | null {
  const entry = p.avg_entry_price ?? 0;
  const beli = p.trades.find((t) => t.side === "BUY");
  if (!(entry > 0) || !beli) return null;
  const ts0 = p.isi_pertama ?? p.opened_at;
  let qty = beli.qty; const invested = beli.usd; let kas = 0;
  const titik = deretHarga(deret).filter((t) => t.ts > ts0);
  if (titik.length === 0) return null;
  // Thesis stop umum yang menutup F4 asli → disalin (kecuali time stop)
  const jualThesis = p.trades.filter((t) => t.side === "SELL" && (t.reason === "THESIS_STOP" || t.reason === "RUG"));
  const salinThesis = jualThesis.length > 0 && !/Time stop/i.test(p.close_reason ?? "") ? jualThesis[jualThesis.length - 1]! : null;
  let tp1 = false, tp2 = false, puncak = entry, sl: number | null = mode === "F4" ? entry * 0.65 : null;
  const lini: string[] = []; const urutState: string[] = []; let skorMin: number | null = null, skorMaks: number | null = null;
  const riwayatSkor: number[] = []; // penghalusan skor seperti bot (kv runner_riwayat_<pos>)
  const liqPada = (ts: number): number | null => { let l: number | null = null; for (const m of deret.mikro) if (m.ts <= ts && m.liq) l = m.liq; if (l === null) for (const s of deret.snap) if (s.ts <= ts && s.liq) l = s.liq; return l; };
  const selesai = (harga: number, ts: number, alasan: string, terbuka = false): HasilSim => {
    if (qty > 1e-12) { kas += jualBersih(qty, harga, liqPada(ts), true).net; qty = 0; }
    const states = urutState.filter((s, i) => i === 0 || s !== urutState[i - 1]).join("→");
    return { pnl: kas - invested, alasan, menit: Math.round((ts - ts0) / 60_000), terbuka, states, skorMin, skorMaks, nTick: titik.length, lini };
  };
  for (const t of titik) {
    const harga = t.harga; const umur = (t.ts - ts0) / 60_000;
    if (salinThesis && t.ts >= salinThesis.ts) { // thesis stop F4 asli mendahului tick ini: jual di harga isi F4 asli
      const net = qty * salinThesis.price * (1 - PAPER.feePct / 100) - PAPER.tetapUsd + PAPER.sewaUsd; kas += Math.max(0, net); qty = 0;
      return { pnl: kas - invested, alasan: `thesis F4 (${(p.close_reason ?? "").replace(/^Thesis stop: /, "").slice(0, 28)})`, menit: Math.round((salinThesis.ts - ts0) / 60_000), terbuka: false, states: urutState.filter((s, i) => i === 0 || s !== urutState[i - 1]).join("→"), skorMin, skorMaks, nTick: titik.length, lini };
    }
    if (harga > puncak) puncak = harga;
    const naik = (harga / entry - 1) * 100;
    if (mode === "F4") {
      if (sl !== null && harga <= sl) { const jh = Math.min(sl, harga); kas += jualBersih(qty, jh, liqPada(t.ts), true).net; qty = 0; return selesai(jh, t.ts, tp2 ? "trailing" : tp1 ? "SL +12%" : "SL −35%"); }
      if (!tp1 && harga >= entry * 1.43) { const r = jualBersih(qty * 0.4, Math.max(entry * 1.43 * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 0.6; tp1 = true; sl = entry * 1.12; }
      if (tp1 && !tp2 && harga >= entry * 2.3) { const r = jualBersih(qty * 0.5, Math.max(entry * 2.3 * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 0.5; tp2 = true; }
      if (tp2) sl = Math.max(sl ?? 0, puncak * 0.65, entry * 1.12);
      if (umur >= 240 && naik < 10) return selesai(harga, t.ts, "time stop");
      continue;
    }
    // ---- F4R: metrik → skor → keputusan (fungsi bot)
    const metrik = hitungMetrik(deret, t.ts, opsiMetrik);
    const skor = hitungSkor(metrik, { hargaMasuk: entry, smartKini: null, smartMasuk: null, kolKini: null, kolMasuk: null }, cfg.batas, cfg.minMenitData, riwayatSkor.slice(-(cfg.halusMenit - 1)));
    riwayatSkor.push(skor.skorSaat);
    if (skor.dataCukup) { skorMin = skorMin === null ? skor.skor : Math.min(skorMin, skor.skor); skorMaks = skorMaks === null ? skor.skor : Math.max(skorMaks, skor.skor); }
    const stateTeks: string = skor.state ?? "?";
    urutState.push(stateTeks);
    const k = putuskanExitF4R(
      { entry, harga, umurMenit: umur, tp1Selesai: tp1, slKini: sl, runner: { state: skor.state, skor: skor.skor, dataCukup: skor.dataCukup, struktur: metrik.struktur }, naikKonfirmasi: (x) => harga >= x, turunKonfirmasi: (x) => harga <= x },
      cfg,
    );
    if (detailId === p.id) lini.push(`${String(Math.round(umur)).padStart(4)}m ${harga.toPrecision(4)} ${naik >= 0 ? "+" : ""}${naik.toFixed(0).padStart(4)}% skor ${skor.dataCukup ? skor.skor.toFixed(0).padStart(3) : "  -"} ${stateTeks.padEnd(17)} net5 ${metrik.j5.netFlow >= 0 ? "+" : "-"}$${Math.abs(metrik.j5.netFlow).toFixed(0).padStart(6)} Δ5 ${(metrik.j5.dHargaPct ?? 0).toFixed(1).padStart(6)}% rasioAbs ${metrik.j5.rasioAbsorpsi === null ? "   -" : metrik.j5.rasioAbsorpsi.toFixed(2).padStart(5)} sl ${(k.slBaru ?? 0).toPrecision(3)} SL@${metrik.struktur.swingLowTerakhir?.harga.toPrecision(3) ?? "-"}${metrik.struktur.higherLow ? " HL" : ""}${metrik.struktur.breakdown ? " BD" : ""}${metrik.struktur.reclaim ? " RC" : ""} ${k.aksi === "jual" ? "JUAL " + k.label : k.catatan ? "tahan (" + k.catatan.slice(0, 40) + ")" : ""}`);
    if (k.slBaru !== null) sl = k.slBaru;
    if (k.aksi === "jual") {
      if (k.label.startsWith("TP+")) { const r = jualBersih(qty * k.porsi, Math.max(entry * (1 + cfg.tp1Pct / 100) * 0.98, harga), liqPada(t.ts), false); kas += r.net; qty *= 1 - k.porsi; tp1 = true; continue; }
      const jh = /^(SL_|TSL_)/.test(k.label) && k.slBaru !== null ? Math.min(k.slBaru, harga) : harga;
      return selesai(jh, t.ts, k.label);
    }
  }
  const akhir = titik[titik.length - 1]!;
  return selesai(akhir.harga, akhir.ts, "terbuka (MTM)", true);
}

function bangunDeret(p: PosisiData): DeretToken {
  return {
    mikro: p.mikro.map((r) => barisMikroDariRow(r as never)),
    snap: p.snap.map((r) => barisSnapDariRow(r as never)),
    holder: p.holder.map((h) => ({ ts: h.ts, address: h.address, usd: h.usd_value })),
  };
}

function maxDrawdown(pnls: number[]): number {
  let kum = 0, puncak = 0, dd = 0;
  for (const p of pnls) { kum += p; puncak = Math.max(puncak, kum); dd = Math.min(dd, kum - puncak); }
  return dd;
}
const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;

(() => {
  const semua = muat();
  const dipakai = semua.filter((p) => p.mikro.length > 0 && (p.avg_entry_price ?? 0) > 0);
  console.log(`Backtest F4R — ${semua.length} posisi F4 (${hari} hari), ${dipakai.length} punya data mikro, ${dipakai.reduce((s, p) => s + p.mikro.length, 0)} menit mikro.`);
  console.log(`Ambang: lantai −${cfg.lantaiKerasPct}% (tanpa data −${cfg.lantaiTanpaDataPct}%), lantai sesudah TP1 ${cfg.lantaiSetelahTp1Pct}% (tanpa data +${cfg.lantaiSetelahTp1TanpaDataPct}%), buffer swing ${cfg.bufferSwingPct}%, kedalaman swing ${cfg.kedalamanSwingPct}%, skorTahan ${cfg.skorTahan}, distribusi hanya saat rugi ${cfg.keluarDistribusiHanyaSaatRugi}, minMenitState ${cfg.minMenitState}, minMenitData ${cfg.minMenitData}, halus ${cfg.halusMenit} mnt, batas ${JSON.stringify(cfg.batas)}`);
  console.log("");
  const baris: string[] = [];
  const hasilF4: number[] = [], hasilF4Sim: number[] = [], hasilF4R: number[] = [];
  const perChain = new Map<string, { n: number; f4: number; sim: number; f4r: number }>();
  const alasanF4R = new Map<string, number>();
  const stateKunjungan = new Map<string, number>();
  let terbuka = 0, menitMikroSesudah = 0;
  for (const p of dipakai) {
    const deret = bangunDeret(p);
    const sim = simulasi(p, deret, "F4");
    const f4r = simulasi(p, deret, "F4R");
    if (!sim || !f4r) { baris.push(`? #${p.id} $${p.symbol ?? "?"}: deret kosong sesudah masuk`); continue; }
    const ts0 = p.isi_pertama ?? p.opened_at;
    const mikroSesudah = p.mikro.filter((m) => (m.ts ?? 0) > ts0).length;
    menitMikroSesudah += mikroSesudah;
    hasilF4.push(p.realized_pnl_usd); hasilF4Sim.push(sim.pnl); hasilF4R.push(f4r.pnl);
    if (f4r.terbuka) terbuka++;
    alasanF4R.set(f4r.alasan, (alasanF4R.get(f4r.alasan) ?? 0) + 1);
    for (const s of f4r.states.split("→")) if (s) stateKunjungan.set(s, (stateKunjungan.get(s) ?? 0) + 1);
    const c = perChain.get(p.chain) ?? { n: 0, f4: 0, sim: 0, f4r: 0 };
    c.n++; c.f4 += p.realized_pnl_usd; c.sim += sim.pnl; c.f4r += f4r.pnl; perChain.set(p.chain, c);
    baris.push(
      `#${p.id} $${String(p.symbol ?? "?").padEnd(11).slice(0, 11)} ${p.chain.slice(0, 3)} data ${String(mikroSesudah).padStart(3)}m | F4 nyata ${usd(p.realized_pnl_usd).padStart(8)} (${String(p.close_reason ?? "").replace(/^Thesis stop: /, "T:").slice(0, 16).padEnd(16)}) | F4 sim ${usd(sim.pnl).padStart(8)} ${sim.alasan}@${sim.menit}m | F4R ${usd(f4r.pnl).padStart(8)} ${f4r.alasan}@${f4r.menit}m` +
        ` | skor ${f4r.skorMin === null ? "-" : `${f4r.skorMin.toFixed(0)}–${f4r.skorMaks!.toFixed(0)}`} ${f4r.states.slice(0, 90)}`,
    );
    if (detailId === p.id) { console.log(`--- Lini masa F4R #${p.id} $${p.symbol ?? "?"} (masuk ${p.avg_entry_price?.toPrecision(4)})`); console.log(f4r.lini.join("\n")); console.log(""); }
  }
  console.log(baris.join("\n"));
  const tot = (a: number[]) => a.reduce((s, v) => s + v, 0);
  const tanpaTop3 = (a: number[]) => tot([...a].sort((x, y) => y - x).slice(3));
  const menang = (a: number[]) => a.filter((v) => v > 0).length;
  console.log("");
  console.log(`n = ${hasilF4.length} posisi (${terbuka} F4R masih terbuka di akhir data → MTM), median data mikro sesudah masuk ${menitMikroSesudah / Math.max(1, hasilF4.length) | 0} mnt/posisi`);
  console.log(`                 total PnL   menang   maxDD (urut waktu)   tanpa 3 terbaik`);
  for (const [nama, a] of [["F4 nyata (bot)", hasilF4], ["F4 sim (deret sama)", hasilF4Sim], ["F4R (runner)", hasilF4R]] as Array<[string, number[]]>) {
    console.log(`${nama.padEnd(22)} ${usd(tot(a)).padStart(9)}   ${String(menang(a)).padStart(2)}/${a.length}   ${usd(maxDrawdown(a)).padStart(9)}            ${usd(tanpaTop3(a)).padStart(9)}`);
  }
  console.log("");
  console.log("Per chain: " + [...perChain.entries()].map(([c, v]) => `${c} n=${v.n} F4 ${usd(v.f4)} / sim ${usd(v.sim)} / F4R ${usd(v.f4r)}`).join(" | "));
  console.log("Alasan keluar F4R: " + [...alasanF4R.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
  console.log("State yang dikunjungi (per posisi, tanpa ulangan berurutan): " + [...stateKunjungan.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
  console.log("\nCatatan: smart-wallet persistence tanpa data di backtest (bobot 15 dikeluarkan dari penyebut); F4 sim ≠ F4 nyata karena bot memakai tick 20 dtk + candle + last look, backtest memakai harga per menit pengumpul mikro.");
})();
