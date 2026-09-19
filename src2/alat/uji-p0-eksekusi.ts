// UJI P0 INTEGRITAS EKSEKUSI (permintaan PM Astra, jawaban 1710 butir 3) — npx tsx src2/alat/uji-p0-eksekusi.ts
//
// TANPA order asli: DB SQLite in-memory (`_pakaiDbUntukUji`, data/hunter.db tidak pernah disentuh), `fetch` global DIGANTI tiruan
// yang (i) hanya melayani GET /v1/trade/query_order, (ii) MENCATAT & MENOLAK permintaan lain (POST swap = uji gagal), config hanya
// diubah DI MEMORI (tidak pernah saveConfig). Kunci tanda tangan = pasangan Ed25519 sekali pakai di folder sementara OS.
//
//  (a) SNAPSHOT LAMA: jalur B memanggil executeSell() ASLI dengan objek posisi SEBELUM jual pertama (qty 10) — bukan objek
//      sesudah-A seperti uji-scheduler-overlap #3. Membuktikan pembacaan ulang dari DB mencegah jual PENUH ganda.
//      (a2) jual PARSIAL: pembacaan ulang TIDAK cukup (porsi × qty tersisa terjual lagi) → penjaga per-posisi `denganKunciPosisi`.
//  (b) KATUP BASI 5 MENIT monitorTick() ASLI dengan JAM TERKENDALI (Date.now diganti selama uji).
//  (c) KONFIRMASI LIVE TERLAMBAT: order jual live berstatus TIDAK_PASTI, konfirmasi baru datang beberapa tick kemudian lewat
//      liveTick() ASLI — hasil diterapkan TEPAT SATU KALI, posisi paper tidak disentuh, tidak ada swap baru.
//  Efek yang diuji: (a)(b) = PAPER (eksekutor paper + flag modul); (c) = pembukuan remote LIVE (live_trades/live_positions) lewat
//  jawaban GMGN TIRUAN. Tidak ada jalur yang mengirim order sungguhan.
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSet } from "../db/database.js";
import { getPosition, insertPosition } from "../db/repos.js";
import { closeLivePosition, getLivePosition, insertLivePosition, insertLiveTrade, updateLivePositionAfterSell, updateLiveTrade } from "../db/live.js";
import { executeSell } from "../dagang/eksekutor.js";
import { denganKunciPosisi, finishPosition, monitorTick, pakaiTundaMonitorTickUntukUji } from "../dagang/posisi.js";
import { liveTick } from "../dagang/eksekutorLive.js";
import { onNotify } from "../events.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ── pagar jaringan: TIDAK ADA permintaan keluar yang sungguhan ──
const fetchAsli = globalThis.fetch;
const permintaan: Array<{ method: string; url: string }> = [];
let jawabOrder: () => unknown = () => ({ code: 0, data: { status: "processing" } });
globalThis.fetch = (async (masukan: unknown, init?: { method?: string }) => {
  const url = String(masukan); const method = (init?.method ?? "GET").toUpperCase();
  permintaan.push({ method, url });
  if (method === "GET" && url.includes("/v1/trade/query_order")) return new Response(JSON.stringify(jawabOrder()), { status: 200 });
  throw new Error(`UJI: permintaan jaringan DILARANG (${method} ${url.slice(0, 80)})`);
}) as typeof fetch;

function dbMemori(): Database.Database { const d = new Database(":memory:"); jalankanMigrasiKe(d); return d; }
function buatTokenPosisi(d: Database.Database, symbol: string, chain = "robinhood"): { tokenId: number; posId: number } {
  const now = Date.now();
  const tok = d.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd, buys1h, sells1h, holder_count, source, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1.0, 200000, 50000, 100000, 20000, 50, 30, 300, 'uji', 'WATCH')`,
  ).run(chain, `0x${symbol.toLowerCase()}`, `0x${symbol.toLowerCase()}-pair`, symbol, symbol, now, now, now - 3600_000);
  const pos = insertPosition({ tokenId: Number(tok.lastInsertRowid), proposalId: null, capitalUsd: 10, slPct: 50, tpJson: JSON.stringify([{ naikPct: 80, jualPorsi: 0.5, done: false }]), trailingPct: null, progressionStep: 0 });
  d.prepare("UPDATE positions SET avg_entry_price = 1.0, tokens_qty = 10, invested_usd = 10, sl_price = 0.5 WHERE id = ?").run(pos.id);
  return { tokenId: Number(tok.lastInsertRowid), posId: pos.id };
}
const nJual = (d: Database.Database, posId: number): number => (d.prepare("SELECT COUNT(*) n FROM trades WHERE position_id = ? AND side = 'SELL'").get(posId) as { n: number }).n;

// ═══════════════════════════ (a) snapshot lama ═══════════════════════════
async function ujiA(): Promise<void> {
  console.log("\n== (a) executeSell() ASLI dengan SNAPSHOT LAMA posisi (objek sebelum jual pertama) ==");
  const d = dbMemori(); _pakaiDbUntukUji(d);
  const { posId } = buatTokenPosisi(d, "UJISNAP");
  const snapshotLama = getPosition(posId)!;                       // dibaca SEBELUM jual mana pun: qty 10
  harap(snapshotLama.tokens_qty === 10, "snapshot lama: qty 10");
  const fillA = executeSell(snapshotLama, null, 0.5, 1, "SL");    // jalur A (mis. monitorTick) menjual habis
  harap(!!fillA && Math.abs(fillA.qty - 10) < 1e-9 && getPosition(posId)!.tokens_qty === 0, "jalur A menjual 10 → qty DB = 0");
  const pnlA = getPosition(posId)!.realized_pnl_usd;
  harap(snapshotLama.tokens_qty === 10, "objek snapshot di tangan jalur B MASIH mengatakan qty 10 (basi)");
  const fillB = executeSell(snapshotLama, null, 0.48, 1, "SL");   // jalur B (pantau-cepat) membawa SNAPSHOT LAMA
  harap(fillB === null, "jalur B dengan snapshot LAMA → no-op: executeSell membaca ulang qty dari DB (bukan dari objek)", JSON.stringify(fillB));
  harap(getPosition(posId)!.tokens_qty === 0 && getPosition(posId)!.realized_pnl_usd === pnlA && nJual(d, posId) === 1, "qty tetap 0, PnL tidak berubah, hanya SATU baris trade SELL");
  let notif = 0; onNotify(() => { notif++; });
  finishPosition(posId, "CLOSED", "Stop-loss"); finishPosition(posId, "CLOSED", "Stop-loss (jalur B, snapshot lama)");
  harap(getPosition(posId)!.close_reason === "Stop-loss", "finishPosition dari jalur B tidak menimpa penutupan jalur A");

  console.log("\n== (a2) jual PARSIAL (TP 50 %) dengan snapshot lama — pembacaan ulang qty TIDAK cukup ==");
  const { posId: p2 } = buatTokenPosisi(d, "UJIPARSIAL");
  const lama2 = getPosition(p2)!;
  executeSell(lama2, null, 1.8, 0.5, "TP+80%");
  const fillKedua = executeSell(lama2, null, 1.8, 0.5, "TP+80%");   // jalur kedua, keputusan TP yang SAMA dari snapshot lama
  harap(!!fillKedua && Math.abs(getPosition(p2)!.tokens_qty - 2.5) < 1e-9, `TANPA penjaga: dua jalur = 75 % terjual (qty 10 → ${getPosition(p2)!.tokens_qty}) — CACAT yang disingkap uji ini (executeSell sendiri tidak bisa tahu TP itu sudah dieksekusi)`);

  const { posId: p3 } = buatTokenPosisi(d, "UJIKUNCI");
  let lepas: (() => void) | null = null;
  // Tiruan processPosition: baca keputusan (tp.done = false) → `await` (last look) → jual porsi → tandai done. Persis urutan posisi.ts.
  const jalurTp = async (): Promise<string> => {
    const pos = getPosition(p3)!; const tp = (JSON.parse(pos.tp_json!) as Array<{ naikPct: number; jualPorsi: number; done: boolean }>)[0]!;
    if (tp.done) return "sudah-done";
    await new Promise<void>((r) => { lepas = r; });               // await lastLook — di sinilah jalur lain menyelip
    executeSell(getPosition(p3)!, null, 1.8, tp.jualPorsi, "TP+80%");
    d.prepare("UPDATE positions SET tp_json = ? WHERE id = ?").run(JSON.stringify([{ ...tp, done: true }]), p3);
    return "jual";
  };
  const jalur1 = denganKunciPosisi(p3, jalurTp);                  // job "posisi"
  await tidur(5);
  const jalur2 = await denganKunciPosisi(p3, jalurTp);            // job "pantau-cepat" menyelip saat jalur 1 menunggu last look
  harap(jalur2 === undefined, "DENGAN penjaga per-posisi: jalur kedua DILEWATI selama jalur pertama masih memproses posisi itu");
  lepas!(); const h1 = await jalur1;
  harap(h1 === "jual" && Math.abs(getPosition(p3)!.tokens_qty - 5) < 1e-9 && nJual(d, p3) === 1, `TP 50 % terjual TEPAT sekali (qty 10 → ${getPosition(p3)!.tokens_qty})`);
  harap((await denganKunciPosisi(p3, jalurTp)) === "sudah-done" && nJual(d, p3) === 1, "sesudah selesai kunci LEPAS: jalur berikutnya berjalan & melihat tp.done = true → tidak menjual lagi");
  let lempar = false; try { await denganKunciPosisi(p3, async () => { throw new Error("x"); }); } catch { lempar = true; }
  harap(lempar && (await denganKunciPosisi(p3, async () => "ok")) === "ok", "galat di dalam proses tetap melepas kunci (finally)");
  _pakaiDbUntukUji(null);
}

// ═══════════════════════════ (b) katup basi 5 menit ═══════════════════════════
async function ujiB(): Promise<void> {
  console.log("\n== (b) monitorTick() ASLI: katup basi 5 menit dengan JAM TERKENDALI ==");
  const d = dbMemori(); _pakaiDbUntukUji(d);                       // DB kosong → monitorTickInti selesai tanpa jaringan
  const nowAsli = Date.now; let jam = 1_800_000_000_000; Date.now = () => jam;
  try {
    let mulaiInti = 0; const tahan: Array<() => void> = []; let tahanBerikut = true;
    pakaiTundaMonitorTickUntukUji(async () => { mulaiInti++; if (tahanBerikut) { tahanBerikut = false; await new Promise<void>((r) => { tahan.push(r); }); } });
    const tick1 = monitorTick();                                   // T+0: menggantung
    await tidur(5);
    harap(mulaiInti === 1, "T+0:00 tick #1 mulai lalu MENGGANTUNG (dikontrol uji)");
    jam += 4 * 60_000 + 59_000; await monitorTick();
    harap(mulaiInti === 1, "T+4:59 tick #2 DITOLAK — flag belum basi (< 5 menit)");
    jam += 999; await monitorTick();
    harap(mulaiInti === 1, "T+4:59,999 masih ditolak (batas = 300.000 ms persis)");
    jam += 1; await monitorTick();
    harap(mulaiInti === 2, "T+5:00,000 katup basi TERBUKA: tick baru berjalan walau tick #1 tak pernah settle — SL/TP tidak mati selamanya");
    jam += 1000; await monitorTick();
    harap(mulaiInti === 3, "tick baru tadi melepas flag MILIKNYA → tick berikutnya normal");
    // tick #4 menggantung; lalu tick #1 (basi) akhirnya selesai — TIDAK boleh melepas flag milik tick #4
    tahanBerikut = true; const tick4 = monitorTick(); await tidur(5);
    harap(mulaiInti === 4, "T+5:01 tick #4 mulai & menggantung");
    tahan[0]!(); await tick1; await tidur(5);
    jam += 30_000; await monitorTick();
    harap(mulaiInti === 4, "tick #1 (basi) yang selesai BELAKANGAN tidak melepas flag tick #4 → tick sisipan tetap ditolak (tidak ada dua tick bersamaan)");
    tahan[1]!(); await tick4; await tidur(5);
    jam += 1000; await monitorTick();
    harap(mulaiInti === 5, "tick #4 selesai → flag lepas → normal kembali");
  } finally { Date.now = nowAsli; pakaiTundaMonitorTickUntukUji(null); _pakaiDbUntukUji(null); }
}

// ═══════════════════════════ (c) konfirmasi live terlambat ═══════════════════════════
async function ujiC(): Promise<void> {
  console.log("\n== (c) liveTick() ASLI: konfirmasi order jual live datang TERLAMBAT (GMGN tiruan) ==");
  const d = dbMemori(); _pakaiDbUntukUji(d);
  const dirKunci = fs.mkdtempSync(path.join(os.tmpdir(), "uji-p0-"));
  const berkasKunci = path.join(dirKunci, "kunci-uji.pem");
  fs.writeFileSync(berkasKunci, crypto.generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString());
  const t = getConfig().gmgnTrade as unknown as { apiKey: string; kunciTandaTangan: string; aktif: boolean };
  const simpan = { ...t }; t.apiKey = "UJI-BUKAN-KUNCI-ASLI"; t.kunciTandaTangan = berkasKunci; t.aktif = false;   // DI MEMORI saja
  try {
    const { posId } = buatTokenPosisi(d, "UJILIVE", "solana");
    const snapshotLama = getPosition(posId)!;
    executeSell(snapshotLama, null, 0.5, 1, "SL"); finishPosition(posId, "CLOSED", "Stop-loss");   // PAPER sudah tutup
    const paperSebelum = JSON.stringify(getPosition(posId)); const nJualSebelum = nJual(d, posId);
    // LIVE: jual sudah DIKIRIM, polling habis waktu → TIDAK_PASTI, nilai jual belum diketahui, posisi live ditutup sementara
    const lp = insertLivePosition({ positionId: posId, chain: "solana", tokenAddress: "MintUjiLive1111111111111111111111111111111", symbol: "UJILIVE", varian: "BP", usdIn: 20, nativeIn: 0.13 });
    const trId = insertLiveTrade({ livePositionId: lp.id, positionId: posId, chain: "solana", tokenAddress: lp.token_address, symbol: "UJILIVE", side: "SELL", bps: 10_000, usd: null, nativeAmount: null, reason: "SL" });
    updateLiveTrade(trId, { status: "TIDAK_PASTI", orderId: "ORD-UJI-1" });
    updateLivePositionAfterSell(lp.id, 0, 0, 0); closeLivePosition(lp.id, -20, "nilai jual terakhir tidak diketahui");
    d.prepare("UPDATE live_trades SET ts = ? WHERE id = ?").run(Date.now() - 3 * 60_000, trId);
    kvSet("live_native_usd_solana", "150");
    let notif = 0; onNotify((p) => { if (/nilai jual dilengkapi/.test(String(p))) notif++; });
    const tr = () => d.prepare("SELECT status, usd, native_amount na, gas_usd g FROM live_trades WHERE id = ?").get(trId) as { status: string; usd: number | null; na: number | null; g: number | null };

    permintaan.length = 0; jawabOrder = () => ({ code: 0, data: { status: "processing", order_id: "ORD-UJI-1" } });
    await liveTick();
    harap(permintaan.filter((x) => x.url.includes("query_order")).length === 1 && tr().status === "TIDAK_PASTI" && getLivePosition(lp.id)!.usd_out === 0, "tick 1: GMGN masih 'processing' → tetap TIDAK_PASTI, nilai jual tetap KOSONG (tidak dikarang 0 sebagai hasil)");
    jawabOrder = () => ({ code: 0, data: { status: "confirmed", hash: "5uJiTxHashPanjangSekali1111", order_id: "ORD-UJI-1", report: { input_amount: "1000000", output_amount: "100000000", price_usd: 0.00012, gas_usd: 0.04 } } });
    await liveTick();
    const l2 = getLivePosition(lp.id)!;
    harap(tr().status === "SUKSES" && Math.abs((tr().usd ?? 0) - 15) < 1e-9 && Math.abs(l2.usd_out - 15) < 1e-9, `tick 2: konfirmasi TERLAMBAT datang → trade SUKSES, 0,1 SOL × $150 = $${tr().usd} masuk usd_out`);
    harap(l2.status === "CLOSED" && Math.abs((l2.pnl_usd ?? 0) - (15 - 20 - 0.04)) < 1e-9 && notif === 1, `PnL live dihitung ULANG dari nilai nyata: ${l2.pnl_usd?.toFixed(2)} (bukan −20 sementara); satu notifikasi`);
    await liveTick(); await liveTick();
    const l3 = getLivePosition(lp.id)!;
    harap(Math.abs(l3.usd_out - 15) < 1e-9 && l3.pnl_usd === l2.pnl_usd && notif === 1 && permintaan.filter((x) => x.url.includes("query_order")).length === 2, "tick 3–4: konfirmasi yang sama TIDAK diterapkan dua kali (usd_out tetap $15, tanpa kueri/notifikasi baru)");
    harap(JSON.stringify(getPosition(posId)) === paperSebelum && nJual(d, posId) === nJualSebelum, "posisi PAPER tidak disentuh konfirmasi telat (tanpa jual/penutupan ulang)");
    harap(permintaan.every((x) => x.method === "GET" && x.url.includes("/v1/trade/query_order")), `TIDAK ADA swap/permintaan lain: ${permintaan.length} permintaan, semuanya GET query_order`, JSON.stringify(permintaan.filter((x) => !x.url.includes("query_order")).slice(0, 3)));

    // konfirmasi telat berupa GAGAL untuk order jual: status tercatat, nilai jual TIDAK dikarang
    const lpB = insertLivePosition({ positionId: null, chain: "solana", tokenAddress: "MintUjiLive2222222222222222222222222222222", symbol: "UJIGAGAL", varian: "BP", usdIn: 20, nativeIn: 0.13 });
    const trB = insertLiveTrade({ livePositionId: lpB.id, positionId: null, chain: "solana", tokenAddress: lpB.token_address, symbol: "UJIGAGAL", side: "SELL", bps: 10_000, usd: null, nativeAmount: null, reason: "SL" });
    updateLiveTrade(trB, { status: "TIDAK_PASTI", orderId: "ORD-UJI-2" }); updateLivePositionAfterSell(lpB.id, 0, 0, 0); closeLivePosition(lpB.id, -20, "nilai jual terakhir tidak diketahui");
    d.prepare("UPDATE live_trades SET ts = ? WHERE id = ?").run(Date.now() - 3 * 60_000, trB);
    jawabOrder = () => ({ code: 0, data: { status: "failed", order_id: "ORD-UJI-2", error: "slippage exceeded" } });
    await liveTick();
    const sB = d.prepare("SELECT status, usd FROM live_trades WHERE id = ?").get(trB) as { status: string; usd: number | null };
    harap(sB.status === "GAGAL" && sB.usd === null && getLivePosition(lpB.id)!.usd_out === 0, "konfirmasi telat = GAGAL → trade GAGAL, usd tetap NULL (data hilang ≠ nol hasil)");
    harap(getLivePosition(lpB.id)!.status === "CLOSED", "TEMUAN (dicatat, tidak diperbaiki — jalur live dilarang diubah): posisi live yang sudah ditutup sementara TETAP CLOSED walau jualnya ternyata GAGAL → token bisa masih di wallet; hanya rekonsiliasi saldo yang menangkapnya");
  } finally {
    Object.assign(t, simpan); _pakaiDbUntukUji(null);
    try { fs.rmSync(dirKunci, { recursive: true, force: true }); } catch { /* abaikan */ }
  }
}

async function main(): Promise<void> {
  try { await ujiA(); await ujiB(); await ujiC(); } finally { globalThis.fetch = fetchAsli; }
  console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
  process.exit(gagal === 0 ? 0 : 1);
}
void main();
