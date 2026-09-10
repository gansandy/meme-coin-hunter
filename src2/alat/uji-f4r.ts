// UJI LOKAL RUNNER ENGINE / F4R — tanpa jaringan, tanpa bot, tanpa menyentuh server. Memakai DB lokal (data/hunter.db di
// folder kerja; dibuat kosong bila belum ada → semua migrasi termasuk 022_runner_state ikut teruji).
//   npx tsx src2/alat/uji-f4r.ts <berkas.json> [posisiId]
// berkas.json = salinan data F4 (format sama dengan alat/backtest-f4r.ts). Skrip memasukkan token + posisi F4R tiruan +
// deret mikro/snapshot posisi itu (digeser ke waktu sekarang), lalu: (1) nilaiRunnerPosisi + catatRunnerState per menit →
// runner_state & kv; (2) putuskanExitF4R dari cache (jalur yang dipakai posisi.ts); (3) runnerStateTick() (jalur job) dan
// memastikan notifySinyal hanya terkirim saat state berubah.
import fs from "node:fs";
import { loadConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getPosition, getTokenById, insertPosition } from "../db/repos.js";
import { onNotifySinyal } from "../events.js";
import { bacaRunnerKini, catatRunnerState, nilaiRunnerPosisi, runnerStateTick } from "../runner/skor.js";
import { putuskanExitF4R } from "../runner/exitF4R.js";

interface Data { posisi: Array<{ id: number; chain: string; symbol: string; address: string; opened_at: number; avg_entry_price: number; capital_usd: number; isi_pertama: number | null; trades: Array<{ side: string; qty: number; usd: number }>; mikro: Array<Record<string, number | null>>; snap: Array<Record<string, number | null>>; holder: Array<{ ts: number; address: string; usd_value: number | null }> }> }

const berkas = process.argv[2];
if (!berkas) { console.error("beri path berkas JSON"); process.exit(1); }
const pilih = Number(process.argv[3] ?? 0);
const cfg = loadConfig();
const db = getDb();
const data = JSON.parse(fs.readFileSync(berkas, "utf8")) as Data;
const src = data.posisi.find((p) => (pilih ? p.id === pilih : p.mikro.length >= 60)) ?? data.posisi[0]!;
const ts0 = src.isi_pertama ?? src.opened_at;
const akhir = src.mikro[src.mikro.length - 1]!.ts as number;
const geser = Date.now() - akhir; // baris mikro terakhir = sekarang
console.log(`Sumber: #${src.id} $${src.symbol} (${src.chain}), ${src.mikro.length} baris mikro, masuk ${src.avg_entry_price.toPrecision(4)}; migrasi terpasang: ${(db.prepare("SELECT count(*) n FROM _migrations").get() as { n: number }).n}`);

// token + posisi F4R tiruan
const now = Date.now();
db.prepare("INSERT OR IGNORE INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, price_usd, liquidity_usd, holder_count, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'WATCH')").run(src.chain, src.address, src.symbol, now, now, src.avg_entry_price, 50_000, 200);
const token = getTokenById((db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(src.chain, src.address) as { id: number }).id)!;
db.prepare("DELETE FROM mikro_token WHERE token_id = ?").run(token.id);
db.prepare("DELETE FROM token_snapshots WHERE token_id = ?").run(token.id);
db.prepare("DELETE FROM holder_snapshots WHERE token_id = ?").run(token.id);
const insM = db.prepare("INSERT INTO mikro_token (token_id, ts, harga, sumber_harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual, pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd, n_transfer) VALUES (?, ?, ?, 'uji', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
for (const m of src.mikro) insM.run(token.id, (m.ts as number) + geser, m.harga, m.liq_usd, m.holders, m.beli_usd, m.jual_usd, m.n_beli, m.n_jual, m.pembeli_unik, m.pembeli_baru, m.pembeli_ulang, m.penjual_unik, m.beli_maks_usd, m.jual_maks_usd, m.n_transfer);
const insS = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count, vol1h_usd, buys1h, sells1h) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
for (const s of src.snap) insS.run(token.id, (s.ts as number) + geser, s.price_usd, s.mcap_usd, s.liquidity_usd, s.vol24h_usd, s.holder_count, s.vol1h_usd, s.buys1h, s.sells1h);
const insH = db.prepare("INSERT INTO holder_snapshots (token_id, ts, address, usd_value) VALUES (?, ?, ?, ?)");
for (const h of src.holder) insH.run(token.id, h.ts + geser, h.address, h.usd_value);

const pos = insertPosition({ tokenId: token.id, proposalId: null, capitalUsd: src.capital_usd, slPct: cfg.uji.f4r.lantaiKerasPct, tpJson: JSON.stringify([{ naikPct: cfg.uji.f4r.tp1Pct, jualPorsi: cfg.uji.f4r.tp1Porsi, done: false }]), trailingPct: null, progressionStep: 0 });
const beli = src.trades.find((t) => t.side === "BUY")!;
db.prepare("UPDATE positions SET tokens_qty = ?, invested_usd = ?, avg_entry_price = ?, sl_price = ?, opened_at = ? WHERE id = ?").run(beli.qty, beli.usd, src.avg_entry_price, src.avg_entry_price * (1 - cfg.uji.f4r.lantaiKerasPct / 100), ts0 + geser, pos.id);
kvSet(`varian_posisi_${pos.id}`, "F4R");
kvSet(`isi_pertama_${pos.id}`, String(ts0 + geser));
kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: "F4R", timeStopMenit: 240, minNaikPct: 10, trailingSetelahTp: 99 }));
const posisi = getPosition(pos.id)!;
console.log(`Posisi F4R tiruan #${pos.id} dibuat (qty ${posisi.tokens_qty.toFixed(2)}, masuk ${posisi.avg_entry_price?.toPrecision(4)}).`);

// (1) penilaian per menit di sepanjang deret (seperti job runner-state berjalan tiap menit), (2) keputusan exit dari cache
let sebelum: string | null | undefined;
let perubahan = 0, baris = 0, tp1 = false, sl: number | null = posisi.sl_price;
for (const m of src.mikro) {
  const tsKini = (m.ts as number) + geser;
  if (tsKini <= ts0 + geser) continue;
  const h = nilaiRunnerPosisi(posisi, token, ts0 + geser, tsKini);
  const st = catatRunnerState(h, token.id, "F4R");
  baris++;
  if (st !== undefined && st !== h.skor.state) perubahan++;
  const cache = bacaRunnerKini(pos.id)!;
  const harga = h.metrik.harga ?? 0;
  const k = putuskanExitF4R(
    { entry: posisi.avg_entry_price!, harga, umurMenit: (tsKini - ts0 - geser) / 60_000, tp1Selesai: tp1, slKini: sl, runner: { state: cache.state, skor: cache.skor, dataCukup: cache.dataCukup, struktur: { swingLowTerakhir: cache.swingLow !== null ? { ts: 0, harga: cache.swingLow, idx: -1 } : null, higherLowTerakhir: cache.higherLow, higherLow: cache.higherLow !== null ? true : null, breakdown: cache.breakdown, reclaim: cache.reclaim } }, naikKonfirmasi: (t) => harga >= t, turunKonfirmasi: (b) => harga <= b },
    { ...cfg.uji.f4r },
  );
  if (k.slBaru !== null) sl = k.slBaru;
  if (sebelum !== h.skor.state) console.log(`  ${String(Math.round((tsKini - ts0 - geser) / 60_000)).padStart(4)}m harga ${harga.toPrecision(4)} skor ${h.skor.skor.toFixed(0)} (saat ${h.skor.skorSaat.toFixed(0)}) state ${sebelum ?? "—"} → ${h.skor.state ?? "—"} | ${k.aksi === "jual" ? "JUAL " + k.label : "tahan"}${k.catatan ? " · " + k.catatan : ""}`);
  sebelum = h.skor.state;
  if (k.aksi === "jual") { if (k.label.startsWith("TP+")) { tp1 = true; console.log(`  → TP1 terpenuhi di ${harga.toPrecision(4)}`); continue; } console.log(`  → KELUAR: ${k.alasan}`); break; }
}
const n = (db.prepare("SELECT count(*) n, count(DISTINCT state) s FROM runner_state WHERE position_id = ?").get(pos.id) as { n: number; s: number });
console.log(`runner_state: ${n.n} baris (${baris} penilaian), ${n.s} state berbeda, ${perubahan} perubahan state; riwayat halus: ${kvGet(`runner_riwayat_${pos.id}`)}`);

// (3) jalur job: dua tick berturut-turut → notifikasi hanya bila state berubah
let kirim = 0;
onNotifySinyal((pesan) => { kirim++; console.log(`  [notifySinyal] ${pesan.split("\n")[0]}`); });
await runnerStateTick();
await runnerStateTick();
console.log(`runnerStateTick 2× → notifySinyal terkirim ${kirim}× (diharapkan 0–1; state cache sebelumnya ${sebelum ?? "—"} → ${bacaRunnerKini(pos.id)?.state ?? "—"})`);
db.prepare("UPDATE positions SET status = 'CANCELLED', closed_at = ?, close_reason = 'uji lokal F4R' WHERE id = ?").run(Date.now(), pos.id);
console.log("Selesai. Posisi tiruan ditandai CANCELLED.");
