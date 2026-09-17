// RISET M — LATENSI (17 Sep 2026). Pertanyaan direktur: "edge ada di menit pertama, kita selalu terlambat."
// Jalur kita: trader beli on-chain → indexer → alert copyfomo di Telegram → bot → (GMGN). Alat ini mengukur
// tiap potongan jalur itu dari data yang SUDAH kita punya, lalu memberi harga pada tiap detik keterlambatan.
//
// Jalankan:
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-m.ts                 (ringkas ke layar + docs/riset/hasil-m.{md,json})
//   BT_DB=".../bt-data.db" npx tsx src2/alat/bt-m.ts --rpc 150       (+ verifikasi wb_tape.ts_ms = blockTime lewat RPC)
//   opsi: --modal 40 --out docs/riset/hasil-m --rpc-url <url>
//
// Fakta kunci yang dipakai (diverifikasi 17 Sep dengan 150 sampel RPC Solana publik, 0 % beda):
//   wb_tape.ts_ms SAMA PERSIS dengan blockTime transaksi → tape whobought boleh dibaca sebagai "waktu on-chain".
// Karena itu latensi alert = kol_alert.pada − wb_tape.ts_ms tidak perlu panggilan RPC massal (kuota aman).
//
// Batas kejujuran yang WAJIB dibaca bersama hasilnya: token_snapshots berjarak ±60 dtk, jadi jeda masuk
// < 60 dtk TIDAK bisa dibedakan oleh backtest — bagian 3 melaporkan berapa persen titik masuk yang benar-benar
// jatuh di snapshot yang sama untuk tiap pasangan jeda.
import fs from "node:fs";
import path from "node:path";
import { bukaDb, loadJalur, indeksMasuk, simulasiLengkap, evaluasi, namaExit, f1, FEE_DEFAULT, GRID_EXIT, type Exit, type Trade } from "./lib-bt.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const MODAL = argN("modal", 40);
const OUT = argS("out", "docs/riset/hasil-m");
const RPC_N = argN("rpc", 0);
const RPC_URL = argS("rpc-url", "https://api.mainnet-beta.solana.com");
const JEDA_UJI = [20, 45, 60, 90, 120, 180]; // detik
const KINI = argN("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const JENDELA_JAM = 6;
const ISO = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// ───────────────────────────── util statistik ─────────────────────────────
interface Kuartil { n: number; p10: number | null; p25: number | null; med: number | null; p75: number | null; p90: number | null; maks: number | null }
function kuartil(a: number[]): Kuartil {
  if (a.length === 0) return { n: 0, p10: null, p25: null, med: null, p75: null, p90: null, maks: null };
  const s = [...a].sort((x, y) => x - y);
  const at = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))]!;
  return { n: s.length, p10: at(0.1), p25: at(0.25), med: at(0.5), p75: at(0.75), p90: at(0.9), maks: s[s.length - 1]! };
}
const kStr = (q: Kuartil) => q.n === 0 ? "n 0" : `n ${q.n} · p25 ${q.p25} · **med ${q.med}** · p75 ${q.p75} · p90 ${q.p90} · maks ${q.maks}`;

const baris: string[] = [];
const cetak = (s = "") => { console.log(s); baris.push(s); };
const hasil: Record<string, unknown> = { pada: Date.now(), kini: KINI, modal: MODAL };

cetak(`# Hasil riset M — latensi jalur alert & harga satu detik (17 Sep 2026)`);
cetak();
cetak(`Dataset ekspor \`bt-data.db\`, KINI = ${ISO(KINI)} UTC, modal $${MODAL}/posisi, mesin uji \`lib-bt.ts\` (fee nyata + slippage 1,5 %).`);
cetak(`Semua angka di bawah dalam **detik**, kecuali disebut lain.`);

// ═══════════════════════════ 1. LATENSI ═══════════════════════════
cetak();
cetak(`## 1. Latensi jalur — berapa detik kita tertinggal, di potongan mana`);

// 1a. tape kita sendiri (diterima_pada − ts_ms) = ongkos polling/WS kolektor
const ingestWb = kuartil((db.prepare("SELECT (diterima_pada - ts_ms) / 1000 v FROM wb_tape WHERE diterima_pada > ts_ms AND diterima_pada - ts_ms < 600000").all() as Array<{ v: number }>).map((r) => Math.round(r.v)));
const ingestRh = kuartil((db.prepare("SELECT (diterima_pada - ts_ms) / 1000 v FROM rh_tape WHERE diterima_pada > ts_ms AND diterima_pada - ts_ms < 600000").all() as Array<{ v: number }>).map((r) => Math.round(r.v)));

// 1b. alert copyfomo vs beli on-chain
interface BarisTape { h: string; ca: string; ts: number }
function petaTape(rows: BarisTape[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const r of rows) { if (!r.h || !r.ca) continue; const k = `${r.h}|${r.ca}`; const a = m.get(k); if (a) a.push(r.ts); else m.set(k, [r.ts]); }
  for (const a of m.values()) a.sort((x, y) => x - y);
  return m;
}
/** Untuk tiap alert beli: beli on-chain TERAKHIR ≤ alert (pemicu langsung) dan PERTAMA di token itu (masuk trader). */
function latensiAlert(alerts: Array<{ pada: number; h: string; ca: string }>, tape: Map<string, number[]>) {
  const akhir: number[] = [], awal: number[] = [];
  for (const a of alerts) {
    const arr = tape.get(`${a.h}|${a.ca}`); if (!arr) continue;
    let last: number | null = null, first: number | null = null;
    for (const t of arr) { if (t <= a.pada + 2000 && a.pada - t < 900_000) { last = last === null ? t : Math.max(last, t); first = first === null ? t : Math.min(first, t); } }
    if (last === null || first === null) continue;
    akhir.push(Math.round((a.pada - last) / 1000));
    awal.push(Math.round((a.pada - first) / 1000));
  }
  return { akhir: kuartil(akhir), awal: kuartil(awal), nAlert: alerts.length };
}
const wbMin = (db.prepare("SELECT MIN(ts_ms) m FROM wb_tape").get() as { m: number }).m;
const rhMin = (db.prepare("SELECT MIN(ts_ms) m FROM rh_tape").get() as { m: number }).m;
const solLat = latensiAlert(
  db.prepare("SELECT pada, lower(handle) h, lower(ca) ca FROM kol_alert WHERE chain = 'solana' AND arah = 'beli' AND pada >= ?").all(wbMin) as Array<{ pada: number; h: string; ca: string }>,
  petaTape(db.prepare("SELECT lower(handle) h, lower(token_address) ca, ts_ms ts FROM wb_tape WHERE side = 'BUY'").all() as BarisTape[]),
);
const rhLat = latensiAlert(
  db.prepare("SELECT pada, lower(handle) h, lower(ca) ca FROM kol_alert WHERE chain = 'robinhood' AND arah = 'beli' AND pada >= ?").all(rhMin) as Array<{ pada: number; h: string; ca: string }>,
  petaTape(db.prepare("SELECT lower(handle) h, lower(token) ca, ts_ms ts FROM rh_tape WHERE side = 'buy' AND COALESCE(is_stock, 0) = 0").all() as BarisTape[]),
);

// 1c. latensi bot: posisi paper dibuka − alert
const posisi = db.prepare("SELECT p.id, p.opened_at, t.chain, lower(t.address) ca FROM positions p JOIN tokens t ON t.id = p.token_id").all() as Array<{ id: number; opened_at: number; chain: string; ca: string }>;
const alertPerToken = new Map<string, number[]>();
for (const a of db.prepare("SELECT pada, chain, lower(ca) ca FROM kol_alert WHERE arah = 'beli' AND chain IS NOT NULL ORDER BY pada").all() as Array<{ pada: number; chain: string; ca: string }>) {
  const k = `${a.chain}|${a.ca}`; const x = alertPerToken.get(k); if (x) x.push(a.pada); else alertPerToken.set(k, [a.pada]);
}
const varianPosisi = new Map<number, string>();
for (const r of db.prepare("SELECT key, value FROM kv WHERE key LIKE 'varian_posisi_%'").all() as Array<{ key: string; value: string }>) varianPosisi.set(Number(r.key.slice("varian_posisi_".length)), r.value);
const botPerChain = new Map<string, number[]>(), botPerVarian = new Map<string, number[]>();
let posisiTanpaAlert = 0;
for (const p of posisi) {
  const arr = alertPerToken.get(`${p.chain}|${p.ca}`);
  let al: number | null = null;
  if (arr) for (const t of arr) if (t <= p.opened_at + 60_000 && p.opened_at - t < 3_600_000) al = al === null ? t : Math.max(al, t);
  if (al === null) { posisiTanpaAlert++; continue; }
  const d = Math.round((p.opened_at - al) / 1000);
  if (d < -60 || d > 3600) continue;
  (botPerChain.get(p.chain) ?? botPerChain.set(p.chain, []).get(p.chain)!).push(d);
  const v = varianPosisi.get(p.id) ?? "(tanpa varian)";
  (botPerVarian.get(v) ?? botPerVarian.set(v, []).get(v)!).push(d);
}
// live_trades / live_positions hanya ada di DB produksi
let liveLat: Kuartil | null = null;
const adaLive = (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'live_positions'").get() as unknown) !== undefined;
if (adaLive) {
  const l = (db.prepare("SELECT opened_at, chain, lower(token_address) ca FROM live_positions").all() as Array<{ opened_at: number; chain: string; ca: string }>)
    .map((x) => { const arr = alertPerToken.get(`${x.chain}|${x.ca}`); let al: number | null = null; if (arr) for (const t of arr) if (t <= x.opened_at + 60_000 && x.opened_at - t < 3_600_000) al = al === null ? t : Math.max(al, t); return al === null ? null : Math.round((x.opened_at - al) / 1000); })
    .filter((v): v is number => v !== null && v >= -60 && v <= 3600);
  liveLat = kuartil(l);
}

cetak();
cetak(`| potongan jalur | Solana | Robinhood |`);
cetak(`|---|---|---|`);
cetak(`| **beli on-chain → alert copyfomo** (beli terakhir sebelum alert) | ${kStr(solLat.akhir)} | ${kStr(rhLat.akhir)} |`);
cetak(`| beli on-chain PERTAMA di token itu → alert | ${kStr(solLat.awal)} | ${kStr(rhLat.awal)} |`);
cetak(`| **alert → posisi paper dibuka (bot)** | ${kStr(kuartil(botPerChain.get("solana") ?? []))} | ${kStr(kuartil(botPerChain.get("robinhood") ?? []))} |`);
cetak(`| tape kolektor kita sendiri (diterima − on-chain) | ${kStr(ingestWb)} (whobought, polling) | ${kStr(ingestRh)} (rhtrenches, WS) |`);
cetak();
cetak(`Cakupan pencocokan: Solana ${solLat.akhir.n}/${solLat.nAlert} alert (${Math.round(100 * solLat.akhir.n / Math.max(1, solLat.nAlert))} %), Robinhood ${rhLat.akhir.n}/${rhLat.nAlert} (${Math.round(100 * rhLat.akhir.n / Math.max(1, rhLat.nAlert))} %).`);
cetak(`Sisanya tidak punya baris tape padanan (handle di luar liputan whobought/rhtrenches, atau token di luar jendela tape).`);
cetak();
cetak(`Latensi bot per varian (n ≥ 10):`);
cetak();
cetak(`| varian | n | med | p90 | maks |`);
cetak(`|---|---|---|---|---|`);
for (const [v, a] of [...botPerVarian].sort((x, y) => y[1].length - x[1].length)) {
  if (a.length < 10) continue;
  const q = kuartil(a);
  cetak(`| ${v} | ${q.n} | ${q.med} | ${q.p90} | ${q.maks} |`);
}
cetak();
cetak(`Posisi paper tanpa alert padanan: ${posisiTanpaAlert}/${posisi.length} (varian non-alert: W, MK, M, AP …).`);
if (liveLat) cetak(`Live (\`live_positions\`): ${kStr(liveLat)}.`);
else cetak(`\`live_positions\` tidak ada di ekspor ini — latensi beli LIVE hanya bisa dibaca di DB produksi (laporan PM sudah mencetak "Latensi alert→beli" tiap hari).`);
hasil.latensi = { solana: solLat, robinhood: rhLat, ingestWb, ingestRh, bot: Object.fromEntries([...botPerChain].map(([k, v]) => [k, kuartil(v)])), botPerVarian: Object.fromEntries([...botPerVarian].filter(([, v]) => v.length >= 10).map(([k, v]) => [k, kuartil(v)])), liveLat, posisiTanpaAlert, nPosisi: posisi.length };

// ═══════════════════════════ 2. RESOLUSI HARGA ═══════════════════════════
cetak();
cetak(`## 2. Batas ukur: resolusi \`token_snapshots\``);
const qsnap = db.prepare("SELECT ts FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts");
const resol: Record<string, { pertama: Kuartil; antar: Kuartil }> = {};
for (const chain of ["solana", "robinhood", "bsc"]) {
  const al = db.prepare("SELECT a.pada, t.id tid FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca) WHERE a.chain = ? AND a.arah = 'beli' ORDER BY a.pada DESC LIMIT 400").all(chain) as Array<{ pada: number; tid: number }>;
  const pertama: number[] = [], antar: number[] = [];
  for (const a of al) {
    const s = (qsnap.all(a.tid, a.pada - 5 * 60e3, a.pada + 10 * 60e3) as Array<{ ts: number }>).map((r) => r.ts);
    const i = s.findIndex((t) => t >= a.pada); if (i < 0) continue;
    pertama.push(Math.round((s[i]! - a.pada) / 1000));
    for (let k = i + 1; k < s.length; k++) antar.push(Math.round((s[k]! - s[k - 1]!) / 1000));
  }
  resol[chain] = { pertama: kuartil(pertama), antar: kuartil(antar) };
}
cetak();
cetak(`| chain | snapshot pertama ≥ alert | jarak antar-snapshot sesudah alert |`);
cetak(`|---|---|---|`);
for (const [c, r] of Object.entries(resol)) cetak(`| ${c} | ${kStr(r.pertama)} | ${kStr(r.antar)} |`);
hasil.resolusi = resol;

// ═══════════════════════════ 3. NILAI WAKTU ═══════════════════════════
cetak();
cetak(`## 3. Harga satu detik: PnL setelah fee vs jeda masuk`);

interface Titik { chain: string; tokenId: number; waktu: number; label: string }
/** Uji satu keluarga pada beberapa jeda, exit tetap. Mengembalikan baris per jeda + berapa % titik masuk identik dengan jeda 45 dtk. */
function kurvaJeda(nama: string, titik: Titik[], x: Exit, tengah: number) {
  const jalur = titik.map((t) => ({ t, s: loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + JENDELA_JAM * 3600e3) }));
  // acuan = indeks snapshot masuk pada jeda 45 dtk; dihitung DULU supaya baris 20 dtk juga bisa dibandingkan
  const acuan = new Map<number, number>();
  jalur.forEach((k, idx) => { const i0 = indeksMasuk(k.s, k.t.waktu + 45_000); if (i0 >= 0) acuan.set(idx, i0); });
  const rows = JEDA_UJI.map((jd) => {
    const siap = jalur.map((k, idx) => { const i0 = indeksMasuk(k.s, k.t.waktu + jd * 1000); return i0 < 0 ? null : { idx, ...k, i0 }; }).filter((v): v is NonNullable<typeof v> => v !== null);
    const jalankan = (xx: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, xx, MODAL, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
    const ev = evaluasi(jalankan(x), jalankan, x, tengah, 30);
    const sama = siap.filter((k) => acuan.get(k.idx) === k.i0).length;
    return { jeda: jd, n: ev.n, menang: ev.menang, total: ev.total, tanpaTerbaik: ev.tanpaTerbaik, paruh1: ev.paruh1.tanpaTerbaik, paruh2: ev.paruh2.tanpaTerbaik, lolos: ev.lolos, kenapa: ev.kenapa, samaDgn45: siap.length ? sama / siap.length : 0 };
  });
  cetak();
  cetak(`### ${nama} — exit ${namaExit(x)}, ${titik.length} titik masuk`);
  cetak();
  cetak(`| jeda masuk | n | menang | total | tanpa terbaik | paruh 1 / 2 | lolos | titik masuk sama dengan jeda 45 dtk |`);
  cetak(`|---|---|---|---|---|---|---|---|`);
  for (const r of rows) cetak(`| ${r.jeda} dtk | ${r.n} | ${(r.menang * 100).toFixed(0)} % | ${f1(r.total)} | **${f1(r.tanpaTerbaik)}** | ${f1(r.paruh1)} / ${f1(r.paruh2)} | ${r.lolos ? "✅" : "—"} | ${(r.samaDgn45 * 100).toFixed(0)} % |`);
  return rows;
}

// 3a. keluarga AP (replikasi apPostAlpha.periksaAp — lihat bt-bantah-ap.ts)
const CHAT_AP = ["fomomulti"];
const EXIT_AP: Exit = { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 };
const semuaPost = db.prepare("SELECT lower(ca) ca, chat, pada FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chat: string; pada: number }>;
const pertamaPerCa = new Map<string, { ca: string; chat: string; pada: number }>();
for (const p of semuaPost) if (!pertamaPerCa.has(p.ca)) pertamaPerCa.set(p.ca, p);
const stmtTok = db.prepare("SELECT id, first_seen_at fs FROM tokens WHERE lower(address) = ? AND chain = 'solana' ORDER BY first_seen_at ASC LIMIT 1");
const titikAp: Titik[] = [];
for (const p of pertamaPerCa.values()) {
  if (!CHAT_AP.includes(p.chat)) continue;
  const tok = stmtTok.get(p.ca) as { id: number; fs: number } | undefined;
  if (!tok || !(tok.fs < p.pada)) continue;
  titikAp.push({ chain: "solana", tokenId: tok.id, waktu: p.pada, label: p.ca });
}
const postMin = Math.min(...titikAp.map((t) => t.waktu)), postMaks = Math.max(...titikAp.map((t) => t.waktu));
const rowsAp = kurvaJeda("AP — post pertama grup alpha fomomulti (Solana)", titikAp, EXIT_AP, postMin + (postMaks - postMin) / 2);
cetak();
cetak(`Jendela \`caller_post\`: ${ISO(postMin)} → ${ISO(postMaks)} (${((postMaks - postMin) / 86400e3).toFixed(1)} hari); tengah pecah-waktu memakai rentang titik, bukan \`kini − hari/2\`.`);

// 3b. handle inti Solana (kv trader_inti) + rugdalio (satu-satunya yang lolos mesin edge)
const inti = new Set<string>(JSON.parse((db.prepare("SELECT value v FROM kv WHERE key = 'trader_inti'").get() as { v: string } | undefined)?.v ?? "[]") as string[]);
const alertSol = db.prepare("SELECT a.pada, lower(a.handle) h, t.id tid FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca) WHERE a.chain = 'solana' AND a.arah = 'beli' ORDER BY a.pada").all() as Array<{ pada: number; h: string; tid: number }>;
const titikInti: Titik[] = alertSol.filter((a) => inti.has(a.h)).map((a) => ({ chain: "solana", tokenId: a.tid, waktu: a.pada, label: a.h }));
const titikRug: Titik[] = alertSol.filter((a) => a.h === "rugdalio").map((a) => ({ chain: "solana", tokenId: a.tid, waktu: a.pada, label: a.h }));
const alMin = alertSol.length ? alertSol[0]!.pada : 0, alMaks = alertSol.length ? alertSol[alertSol.length - 1]!.pada : 0;
const TENGAH_ALERT = alMin + (alMaks - alMin) / 2;

// exit terbaik untuk "inti Solana" dipilih pada jeda 45 dtk dari GRID_EXIT, lalu DIKUNCI untuk semua jeda
function exitTerbaik(titik: Titik[], tengah: number): Exit {
  const jalur = titik.map((t) => ({ t, s: loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + JENDELA_JAM * 3600e3) }));
  const siap = jalur.map((k) => { const i0 = indeksMasuk(k.s, k.t.waktu + 45_000); return i0 < 0 ? null : { ...k, i0 }; }).filter((v): v is NonNullable<typeof v> => v !== null);
  let terbaik = GRID_EXIT[0]!, skor = -Infinity;
  for (const x of GRID_EXIT) {
    const jalankan = (xx: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, xx, MODAL, FEE_DEFAULT[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
    const ev = evaluasi(jalankan(x), jalankan, x, tengah, 30);
    if (ev.tanpaTerbaik > skor) { skor = ev.tanpaTerbaik; terbaik = x; }
  }
  return terbaik;
}
const EXIT_RUG: Exit = { sl: 35, tp1: 150, porsi: 0.5, trail: 45, ts: 240 }; // kv edge_trader_solana
const rowsRug = kurvaJeda("PT — @rugdalio Solana (exit mesin edge)", titikRug, EXIT_RUG, TENGAH_ALERT);
const exitInti = exitTerbaik(titikInti, TENGAH_ALERT);
const rowsInti = kurvaJeda(`Semua alert beli handle inti Solana (${inti.size} handle) — exit terbaik grid pada jeda 45 dtk, dikunci`, titikInti, exitInti, TENGAH_ALERT);

hasil.kurva = { ap: rowsAp, rugdalio: rowsRug, intiSolana: rowsInti, exitAp: EXIT_AP, exitRug: EXIT_RUG, exitInti };

// ═══════════════════════════ 4. verifikasi RPC (opsional) ═══════════════════════════
async function verifikasiBlockTime(n: number): Promise<void> {
  const tape = db.prepare("SELECT lower(handle) h, lower(token_address) ca, ts_ms ts, json_mentah j FROM wb_tape WHERE side = 'BUY' ORDER BY ts_ms").all() as Array<{ h: string; ca: string; ts: number; j: string }>;
  const step = Math.max(1, Math.floor(tape.length / n));
  const beda: number[] = []; let gagal = 0;
  for (let i = 0; i < tape.length && beda.length + gagal < n; i += step) {
    let tx: string | undefined;
    try { tx = (JSON.parse(tape[i]!.j) as { txHash?: string }).txHash; } catch { /* abaikan */ }
    if (!tx) { gagal++; continue; }
    try {
      const res = await fetch(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [tx, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }), signal: AbortSignal.timeout(25_000) });
      const j = await res.json() as { result?: { blockTime?: number | null } };
      if (j.result?.blockTime) beda.push(Math.round(tape[i]!.ts / 1000) - j.result.blockTime); else gagal++;
    } catch { gagal++; }
    await new Promise((r) => setTimeout(r, 550)); // ≤ 2 permintaan/dtk
  }
  const q = kuartil(beda.map(Math.abs));
  cetak();
  cetak(`## 4. Verifikasi \`wb_tape.ts_ms\` = \`blockTime\` (${beda.length} sampel RPC publik, ${gagal} gagal)`);
  cetak();
  cetak(`|beda| detik: ${kStr(q)} — ${beda.filter((v) => v === 0).length}/${beda.length} tepat 0.`);
  hasil.verifikasiRpc = { n: beda.length, gagal, nol: beda.filter((v) => v === 0).length, absolut: q };
}

// ═══════════════════════════ 5. cara membaca cepat_deteksi ═══════════════════════════
function bagianCepat(): void {
  cetak();
  cetak(`## 5. Membaca \`cepat_deteksi\` sesudah 3–5 hari`);
  cetak();
  cetak(`Tabel \`cepat_deteksi\` (migrasi 059) diisi \`src2/cepat/pantauWalletCepat.ts\`: satu WebSocket Helius`);
  cetak(`\`logsSubscribe\` per wallet KOL Solana (fomo_wallet × kv \`trader_inti\`/\`edge_trader_solana\`, ≤ \`cepat.maksWallet\`),`);
  cetak(`tiap tx → \`getTransaction\` jsonParsed → beli token disimpan. Job 60 dtk mengisi kolom pasangan dari \`kol_alert\`.`);
  cetak(`**Pengukur saja** — tidak ada posisi paper/live dan tidak ada kartu Telegram (satu baris di laporan PM).`);
  cetak();
  cetak("```sql");
  cetak(`-- (a) BERAPA DETIK YANG BISA DIHEMAT: alert copyfomo dibanding blok, dan kita dibanding blok`);
  cetak(`SELECT COUNT(*) n,`);
  cetak(`       CAST(AVG(delta_alert_ms) / 1000 AS INT)        AS rata_blok_ke_alert_dtk,`);
  cetak(`       CAST(AVG(waktu_deteksi - waktu_blok) / 1000 AS INT) AS rata_blok_ke_kita_dtk`);
  cetak(`  FROM cepat_deteksi WHERE waktu_alert IS NOT NULL;`);
  cetak(`-- median (SQLite tanpa fungsi median): urutkan lalu ambil tengah`);
  cetak(`SELECT delta_alert_ms / 1000 AS dtk FROM cepat_deteksi WHERE waktu_alert IS NOT NULL`);
  cetak(` ORDER BY delta_alert_ms LIMIT 1 OFFSET (SELECT COUNT(*) / 2 FROM cepat_deteksi WHERE waktu_alert IS NOT NULL);`);
  cetak();
  cetak(`-- (b) BERAPA BANYAK BELI KOL YANG COPYFOMO LEWATKAN (pertanyaan yang data lama tidak bisa jawab)`);
  cetak(`SELECT handle, COUNT(*) n, SUM(tanpa_alert) tanpa_alert,`);
  cetak(`       ROUND(100.0 * SUM(tanpa_alert) / COUNT(*), 1) pct_dilewatkan`);
  cetak(`  FROM cepat_deteksi WHERE waktu_alert IS NOT NULL OR tanpa_alert = 1`);
  cetak(` GROUP BY handle ORDER BY n DESC;`);
  cetak();
  cetak(`-- (c) APAKAH DETIKNYA BERHARGA: harga 45 dtk sesudah blok vs harga yang tertulis di alert`);
  cetak(`SELECT COUNT(*) n, ROUND(AVG(harga_45s / harga_alert), 3) rasio_45s_thd_alert`);
  cetak(`  FROM cepat_deteksi WHERE harga_45s > 0 AND harga_alert > 0;`);
  cetak(`-- rasio > 1 = harga sudah naik saat alert terbaca → detik-detik itu memang berharga;`);
  cetak(`-- rasio ≈ 1 = tidak ada yang bisa dihemat dan pindah ke jalur langsung TIDAK ada gunanya.`);
  cetak("```");
  cetak();
  cetak(`**Ambang keputusan (tulis dulu, jangan digeser sesudah melihat data):** pindah ke jalur langsung layak`);
  cetak(`hanya bila (b) > 25 % beli KOL tidak pernah jadi alert, ATAU (a) median blok→alert > 20 dtk, ATAU`);
  cetak(`(c) rasio harga 45 dtk terhadap harga alert > 1,05 pada n ≥ 50. Bila ketiganya gagal, kesimpulan riset M`);
  cetak(`berlaku: **keterlambatan kita bukan di Telegram**, dan usaha berikutnya harus ke pemilihan token, bukan ke kecepatan.`);
  cetak();
  cetak(`Sanitasi yang wajib dilakukan sebelum menyimpulkan: buang baris dengan \`waktu_blok IS NULL\`, buang tx yang`);
  cetak(`sama muncul untuk dua wallet (satu transaksi dihitung sekali per token), dan periksa \`sumber_harga\` — baris`);
  cetak(`\`tokens\` memakai harga cache bot, bukan harga saat itu.`);
}

/** Ringkasan dipasang SESUDAH semua angka dihitung, lalu disisipkan ke atas berkas. */
function ringkasanAtas(): string[] {
  const pilih = (rows: typeof rowsAp, jd: number) => rows.find((r) => r.jeda === jd)!;
  const apak = pilih(rowsAp, 45), ap20 = pilih(rowsAp, 20), ap120 = pilih(rowsAp, 120);
  return [
    "",
    "## Ringkasan (jawaban untuk hipotesis \"kita selalu terlambat\")",
    "",
    `1. **Telegram bukan penyebabnya.** Alert copyfomo datang median **${solLat.akhir.med} dtk** sesudah blok di Solana dan **${rhLat.akhir.med} dtk** di Robinhood`,
    `   (p90 ${solLat.akhir.p90} / ${rhLat.akhir.p90} dtk). Bot membuka posisi paper median **${kuartil(botPerChain.get("solana") ?? []).med} dtk** sesudah alert. Jalur relay+bot ≈ 3–5 dtk total.`,
    `2. **Kolektor tape kita sendiri justru lebih lambat dari copyfomo**: whobought median ${ingestWb.med} dtk (polling), rhtrenches ${ingestRh.med} dtk (WS).`,
    `   Memakai tape sebagai "jalur cepat" akan MEMPERLAMBAT kita, bukan mempercepat.`,
    `3. **Yang tidak bisa dijawab data lama**: hanya ${Math.round(100 * solLat.akhir.n / Math.max(1, solLat.nAlert))} % alert Solana punya baris tape padanan, jadi kita tidak tahu berapa banyak beli KOL`,
    `   yang copyfomo LEWATKAN sama sekali. Itu justru pertanyaan yang paling bernilai — dan itulah yang direkam \`cepat_deteksi\` (bagian 5).`,
    `4. **Kurva nilai waktu nyata tapi tumpul di bawah 60 dtk**: AP jeda 20 dtk ${f1(ap20.tanpaTerbaik)} → 45 dtk ${f1(apak.tanpaTerbaik)} → 120 dtk ${f1(ap120.tanpaTerbaik)},`,
    `   TAPI ${(ap20.samaDgn45 * 100).toFixed(0)} % titik masuk 20 dtk memakai SNAPSHOT YANG SAMA dengan 45 dtk. Snapshot berjarak ±60 dtk (bagian 2),`,
    `   jadi **backtest ini tidak sanggup membedakan 20 dtk dari 45 dtk**; bedanya datang dari ${(100 - ap20.samaDgn45 * 100).toFixed(0)} % sisanya. Angka < 60 dtk harus dibaca sebagai indikasi, bukan bukti.`,
    `5. Yang kuat: **AP runtuh di paruh 2 begitu jeda ≥ 60 dtk** (${f1(pilih(rowsAp, 60).paruh2)}), sedangkan @rugdalio bertahan lolos sampai 180 dtk.`,
    `   Artinya "umur edge ±2 menit" hanya berlaku untuk atensi grup alpha (AP), bukan untuk jalur per-trader (PT).`,
    "",
  ];
}

async function main(): Promise<void> {
  if (RPC_N > 0) await verifikasiBlockTime(RPC_N);
  bagianCepat();
  baris.splice(4, 0, ...ringkasanAtas());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 2));
  fs.writeFileSync(`${OUT}.md`, baris.join("\n") + "\n");
  console.log(`\n→ ${OUT}.md & ${OUT}.json`);
}
void main();
