// ekspor-kartu.cjs — riset support-zona-bt (25 Sep 2026). BACA-SAJA: DB dibuka readonly, tulis hanya ke /tmp/szbt.
// Jalankan di server:  cd /opt/memehunter && nice -n 15 node /tmp/szbt-ekspor.cjs ; lalu HAPUS /tmp/szbt-ekspor.cjs.
//
// Generator KARTU conviction disalin PERSIS dari docs/riset/skrip/gabungan-bt/bt-gabungan.cjs (SEMESTA 1), yang
// sudah diverifikasi identik dengan produksi (VERIFIKASI-MAJU-25SEP.md: 40/40 kartu produksi punya padanan).
// Hanya chain solana: evaluasi pemicu per (chain, ca) hanya memakai alert grup itu sendiri, jadi menyaring query ke
// solana menghasilkan kartu Solana yang sama persis.
// Keluaran: satu baris per TOKEN = kartu PERTAMA token itu (seperti live: maks satu posisi per token selamanya),
// ditambah jumlah kartu token itu (info), harga snapshot pertama ≥ kartu + 2 mnt (konvensi backtest lama) dan snapshot
// terakhir ≤ kartu (pembanding).
'use strict';
const fs = require('fs');
const Database = require('/opt/memehunter/node_modules/better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });
const OUT = '/tmp/szbt';
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const MIN = 60000;

// ---- SEMESTA 1 — "kartu" CONVICTION (disalin dari bt-gabungan.cjs) ----
const CFG = {
  kolBagus: new Set(['RugDalio', 'cryptochi3f_', 'SolSwizzle', 'Tsukikage', 'soby0x', 'loganlim_x', 'NotARandomUser', 'm0f0', 'sadcrissy', 'SpicyPeruvian_'].map(s => s.toLowerCase())),
  jendelaHari: 14, minBeliAveraging: 3, averagingMaksPct: 50, konfluensiMenit: 30, minKolKonfluensi: 2, jedaKartuTokenMenit: 60,
};
const isBeli = (a) => /^(beli|buy)$/i.test(a.arah);
const isJual = (a) => /^(jual|sell)$/i.test(a.arah);
function evaluasiPemicu(alerts, baru, kolBagus, o) {
  const sebelum = alerts.filter((a) => a.pada <= baru.pada && a.id !== baru.id).sort((a, b) => a.pada - b.pada || a.id - b.id);
  const semua = [...sebelum, baru];
  const per = new Map();
  for (const a of semua) {
    const h = a.handle;
    const r = per.get(h) ?? { handle: h, nBeli: 0, nJual: 0, usd: 0, mcMaks: null, mcMin: null, bagus: kolBagus.has(h.toLowerCase()), pertama: a.pada };
    if (isBeli(a)) { r.nBeli++; r.usd += a.size_usd ?? 0; if (a.mcap_usd) { r.mcMaks = Math.max(r.mcMaks ?? 0, a.mcap_usd); r.mcMin = Math.min(r.mcMin ?? Infinity, a.mcap_usd); } }
    else if (isJual(a)) r.nJual++;
    per.set(h, r);
  }
  const out = { pemicu: [], kol: [...per.values()], nKolJendela: 0 };
  if (!isBeli(baru)) return out;
  const saya = sebelum.filter((a) => a.handle === baru.handle);
  const nBeliSaya = saya.filter(isBeli).length + 1, jualSaya = saya.some(isJual);
  const mcMaksSebelum = Math.max(0, ...saya.filter(isBeli).map((a) => a.mcap_usd ?? 0));
  if (nBeliSaya >= o.minBeliAveraging && !jualSaya && baru.mcap_usd && mcMaksSebelum && baru.mcap_usd <= mcMaksSebelum * (o.averagingMaksPct / 100)) out.pemicu.push({ jenis: 'averaging' });
  const batas = baru.pada - o.konfluensiMenit * 60000;
  const kolJendela = new Set(semua.filter((a) => isBeli(a) && a.pada >= batas).map((a) => a.handle));
  out.nKolJendela = kolJendela.size;
  const barusMasuk = !saya.some((a) => isBeli(a) && a.pada >= batas);
  if (kolJendela.size >= o.minKolKonfluensi && barusMasuk) out.pemicu.push({ jenis: 'konfluensi' });
  if (kolBagus.has(baru.handle.toLowerCase()) && nBeliSaya === 3 && !jualSaya) out.pemicu.push({ jenis: 'kolBagus' });
  return out;
}
const semuaAlert = db.prepare(`SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert WHERE chain = 'solana' AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`).all();
const grupKartu = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupKartu.get(k) ?? grupKartu.set(k, []).get(k)).push(a); }
const kartu = [];
for (const [, arr] of grupKartu) {
  let terakhir = null;
  for (const a of arr) {
    if (!isBeli(a)) continue;
    const batas = a.pada - CFG.jendelaHari * 86400000;
    const window = arr.filter((x) => x.pada >= batas);
    const h = evaluasiPemicu(window, a, CFG.kolBagus, CFG);
    if (!h.pemicu.length) continue;
    const averaging = h.pemicu.find((p) => p.jenis === 'averaging');
    const layakUlang = !terakhir || (a.pada - terakhir.pada) >= CFG.jedaKartuTokenMenit * 60000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada, jenis: h.pemicu.map((p) => p.jenis), handle: a.handle, symbol: a.symbol, mcap_usd: a.mcap_usd });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('[kartu] solana total event:', kartu.length, 'ms=', Date.now() - t0);

// ---- kartu pertama per token ----
const pertama = new Map();
const nKartu = new Map();
for (const k of kartu) {
  const key = k.ca;
  nKartu.set(key, (nKartu.get(key) ?? 0) + 1);
  const p = pertama.get(key);
  if (!p || k.pada < p.pada) pertama.set(key, k);
}
const tokStmt = db.prepare('SELECT id, symbol, pair_created_at FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const sesudahStmt = db.prepare('SELECT ts, price_usd, mcap_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const sebelumStmt = db.prepare('SELECT ts, price_usd, mcap_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts DESC LIMIT 1');
const baris = [];
for (const [ca, k] of pertama) {
  const t = tokStmt.get('solana', ca);
  const r = { ca, pada: k.pada, jenis: k.jenis, handle: k.handle, symbol: k.symbol ?? t?.symbol ?? null, mcKartu: k.mcap_usd, nKartu: nKartu.get(ca),
    tokenId: t?.id ?? null, lahir: t?.pair_created_at ?? null, snapSesudah: null, snapSebelum: null };
  if (t) {
    r.snapSesudah = sesudahStmt.get(t.id, k.pada + 2 * MIN) ?? null;
    r.snapSebelum = sebelumStmt.get(t.id, k.pada, k.pada - 10 * MIN) ?? null;
  }
  baris.push(r);
}
baris.sort((a, b) => a.pada - b.pada);
fs.writeFileSync(`${OUT}/kartu.json`, JSON.stringify({ dibuat: Date.now(), nEvent: kartu.length, token: baris }));
console.error('[kartu] token (kartu pertama):', baris.length, 'ms=', Date.now() - t0);
