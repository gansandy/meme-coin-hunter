// Backtest CONVICTION (re-implementasi manual dari src2/belajar/conviction.ts, TIDAK mengimpor modul produksi
// supaya tidak menyentuh koneksi DB tulis/config saat runtime). Baca-saja, DB dibuka readonly.
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

// ---- config conviction (default dari src2/config.ts, dicek manual 24 Sep 2026) ----
const CFG = {
  chains: ['solana', 'robinhood'],
  kolBagus: new Set(['RugDalio','cryptochi3f_','SolSwizzle','Tsukikage','soby0x','loganlim_x','NotARandomUser','m0f0','sadcrissy','SpicyPeruvian_'].map(s=>s.toLowerCase())),
  jendelaHari: 14,
  minBeliAveraging: 3,
  averagingMaksPct: 50,
  konfluensiMenit: 30,
  minKolKonfluensi: 2,
  jedaKartuTokenMenit: 60,
};

const isBeli = (a) => /^(beli|buy)$/i.test(a.arah);
const isJual = (a) => /^(jual|sell)$/i.test(a.arah);

// ---- replikasi evaluasiPemicu (src2/belajar/conviction.ts baris 46-75) ----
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
  if (nBeliSaya >= o.minBeliAveraging && !jualSaya && baru.mcap_usd && mcMaksSebelum && baru.mcap_usd <= mcMaksSebelum * (o.averagingMaksPct / 100)) {
    out.pemicu.push({ jenis: 'averaging' });
  }
  const batas = baru.pada - o.konfluensiMenit * 60000;
  const kolJendela = new Set(semua.filter((a) => isBeli(a) && a.pada >= batas).map((a) => a.handle));
  out.nKolJendela = kolJendela.size;
  const barusMasuk = !saya.some((a) => isBeli(a) && a.pada >= batas);
  if (kolJendela.size >= o.minKolKonfluensi && barusMasuk) {
    out.pemicu.push({ jenis: 'konfluensi' });
  }
  if (kolBagus.has(baru.handle.toLowerCase()) && nBeliSaya === 3 && !jualSaya) {
    out.pemicu.push({ jenis: 'kolBagus' });
  }
  return out;
}

// ---- 1) kumpulkan alert per (chain,ca), urut waktu ----
const semuaAlert = db.prepare(
  `SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert
   WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`
).all();
const grup = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grup.get(k) ?? grup.set(k, []).get(k)).push(a); }

// ---- 2) evaluasi pemicu + dedup kartu (layakUlang, conviction.ts baris 210-214) ----
const kartu = []; // event yang akan jadi KARTU (bukan sekadar kandidat)
for (const [kunci, arr] of grup) {
  let terakhir = null; // {pada, nKol, mcAvg}
  for (const a of arr) {
    if (!isBeli(a)) continue;
    const batas = a.pada - CFG.jendelaHari * 86400000;
    const window = arr.filter((x) => x.pada >= batas); // window tanpa batas atas (sama seperti SQL produksi; evaluasiPemicu yg filter pada<=baru.pada)
    const h = evaluasiPemicu(window, a, CFG.kolBagus, CFG);
    if (!h.pemicu.length) continue;
    const averaging = h.pemicu.find((p) => p.jenis === 'averaging');
    const layakUlang = !terakhir || (a.pada - terakhir.pada) >= CFG.jedaKartuTokenMenit * 60000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada, handle: a.handle, mcap_usd: a.mcap_usd, jenis: h.pemicu.map((p) => p.jenis) });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('total kartu (event) setelah dedup:', kartu.length);

// ---- 3) harga: token_snapshots (price_usd per token_id per ts) ----
const tokStmt = db.prepare('SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

const HORIZON = 7 * 86400000;
const events = [];
let noToken = 0, noEntry = 0, truncated = 0;
for (const k of kartu) {
  const t = tokStmt.get(k.chain, k.ca);
  if (!t) { noToken++; continue; }
  const entryRow = entryStmt.get(t.id, k.pada + 2 * 60000);
  if (!entryRow) { noEntry++; continue; }
  const entry = entryRow.price_usd;
  const path = pathStmt.all(t.id, entryRow.ts, k.pada + HORIZON);
  if (!path.length) { noEntry++; continue; }
  const lastTs = path[path.length - 1].ts;
  const trunc = lastTs < k.pada + HORIZON - 3600000; // data berhenti > 1 jam sebelum jatuh tempo 7 hari
  if (trunc) truncated++;
  events.push({ ...k, entry, entryTs: entryRow.ts, path, trunc });
}
console.error('event dgn token', kartu.length - noToken, '| tanpa token row:', noToken, '| tanpa snapshot entry/path:', noEntry, '| horizon 7h terpotong (data belum sampai):', truncated);

// ---- 4) biaya & simulasi exit ----
// net = (x * 0.9875^2 * 5 - 0.004) / 5 - 1  (per $5 posisi; x = kelipatan bruto keluar/masuk)
const FEE = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1;

function simRuleSingle(path, entry, tp, stopOn) {
  // jual semua di tp X, atau stop -50% (bila aktif), atau close hari-7 bila tak tersentuh
  for (const row of path) {
    const m = row.price_usd / entry;
    if (stopOn && m <= 0.5) return { x: 0.5, cara: 'stop' };
    if (m >= tp) return { x: tp, cara: 'tp' };
  }
  const close = path[path.length - 1].price_usd / entry;
  return { x: close, cara: 'close7h' };
}

function simRuleB(path, entry, stopOn) {
  // separuh di 2x, separuh trailing -40% dari puncak (dihitung sejak 2x tersentuh) atau close 7h; stop -50% hanya berlaku SEBELUM 2x tersentuh
  let tp1Idx = -1;
  for (let i = 0; i < path.length; i++) {
    const m = path[i].price_usd / entry;
    if (stopOn && m <= 0.5) return { x: 0.5, cara: 'stop_sebelum_tp1' };
    if (m >= 2) { tp1Idx = i; break; }
  }
  if (tp1Idx === -1) {
    const close = path[path.length - 1].price_usd / entry;
    return { x: close, cara: 'tp1_tak_tersentuh_close7h' };
  }
  let peak = Math.max(2, path[tp1Idx].price_usd / entry);
  let x2 = null, cara2 = 'close7h';
  for (let i = tp1Idx; i < path.length; i++) {
    const m = path[i].price_usd / entry;
    peak = Math.max(peak, m);
    if (m <= peak * 0.6) { x2 = m; cara2 = 'trailing40'; break; }
  }
  if (x2 === null) { x2 = path[path.length - 1].price_usd / entry; cara2 = 'close7h'; }
  const xBlend = 0.5 * 2 + 0.5 * x2;
  return { x: xBlend, cara: 'tp1@2x+' + cara2 };
}

const RULES = {
  'a_tp1.5': (ev, stopOn) => simRuleSingle(ev.path, ev.entry, 1.5, stopOn),
  'b_tp2_trail40': (ev, stopOn) => simRuleB(ev.path, ev.entry, stopOn),
  'c_tp3': (ev, stopOn) => simRuleSingle(ev.path, ev.entry, 3, stopOn),
};

function bucket(mc) {
  if (mc == null) return 'tanpa_mc';
  if (mc < 300000) return '<300k';
  if (mc < 1000000) return '300k-1jt';
  return '>1jt';
}

function ringkas(arr) {
  const n = arr.length;
  if (!n) return { n: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const win = arr.filter((x) => x > 0).length / n;
  let meanTanpa2 = mean;
  if (n > 2) { const s2 = [...s]; s2.splice(n - 2, 2); meanTanpa2 = s2.reduce((a, b) => a + b, 0) / s2.length; }
  return { n, mean, median, win, meanTanpa2 };
}

function hitung(evList) {
  const hasil = {};
  for (const [namaRule, fn] of Object.entries(RULES)) {
    for (const stopOn of [false, true]) {
      const key = namaRule + (stopOn ? '_stop50' : '_nostop');
      const netArr = [];
      const perJenis = {}, perChain = {}, perBucket = {};
      for (const ev of evList) {
        const { x } = fn(ev, stopOn);
        const net = FEE(x);
        netArr.push(net);
        for (const j of ev.jenis) (perJenis[j] ?? (perJenis[j] = [])).push(net);
        (perChain[ev.chain] ?? (perChain[ev.chain] = [])).push(net);
        const b = bucket(ev.mcap_usd);
        (perBucket[b] ?? (perBucket[b] = [])).push(net);
      }
      hasil[key] = {
        total: ringkas(netArr),
        perJenis: Object.fromEntries(Object.entries(perJenis).map(([k, v]) => [k, ringkas(v)])),
        perChain: Object.fromEntries(Object.entries(perChain).map(([k, v]) => [k, ringkas(v)])),
        perBucket: Object.fromEntries(Object.entries(perBucket).map(([k, v]) => [k, ringkas(v)])),
      };
    }
  }
  return hasil;
}

const matang = events.filter((e) => !e.trunc);
console.log(JSON.stringify({
  ringkasanData: { totalKartu: kartu.length, tanpaTokenRow: noToken, tanpaSnapshot: noEntry, event: events.length, horizonTerpotong: truncated, matang: matang.length },
  semua: hitung(events),
  hanyaMatang: hitung(matang),
}, null, 2));
