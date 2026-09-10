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
import { OPSI_METRIK_DEFAULT, type OpsiMetrik } from "../runner/metrik.js";
import { BATAS_STATE_DEFAULT } from "../runner/skor.js";
// 10 Sep 2026: fungsi simulasi + model biaya + bangunDeret + maxDrawdown dipindah ke runner/simulasiExit.ts (dipakai juga
// backtest-runner-watch). Angka keluaran skrip ini sebelum & sesudah pemindahan identik (diverifikasi pada dump yang sama).
import { bangunDeret, maxDrawdown, simulasi, type KonfigSimulasi, type PosisiData, type Trade } from "../runner/simulasiExit.js";

const arg = process.argv.slice(2);
const ambil = (k: string): string | null => { const i = arg.indexOf(k); return i >= 0 && i + 1 < arg.length ? arg[i + 1]! : null; };
const jsonPath = ambil("--json");
const dbPath = ambil("--db");
const detailId = Number(ambil("--detail") ?? 0);
const hari = Number(arg.find((a) => /^\d+$/.test(a)) ?? 3);

// Ambang = bawaan config uji.f4r (disalin agar skrip tidak butuh config.json); --set untuk mencoba nilai lain
const cfg: KonfigSimulasi = {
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
    const sim = simulasi(p, deret, "F4", cfg, opsiMetrik);
    const f4r = simulasi(p, deret, "F4R", cfg, opsiMetrik, detailId === p.id);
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
