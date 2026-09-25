// ekspor-server.cjs — riset pemilih-conviction (25 Sep 2026). BACA-SAJA: DB dibuka readonly, tulis hanya ke /tmp/pemilih-ekspor.json.
// Jalankan di server:  nice -n 15 node /tmp/pemilih-ekspor.cjs /tmp/pemilih-kartu.json ; lalu HAPUS kedua berkas /tmp.
// Masukan: daftar kartu {ca, pada, tokenId} (dari support-zona-bt/data/kartu.json). Semua kueri memakai indeks yang ada
// (kol_alert(ca), buku_call(pada), skor_rug(token_id), token_snapshots(token_id, ts), kol_fomo_events(occurred_at), tokens PK).
'use strict';
const fs = require('fs');
const Database = require('/opt/memehunter/node_modules/better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });
const t0 = Date.now();
const HARI = 86400000;
const kartu = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const padaMin = Math.min(...kartu.map((k) => k.pada));
const padaMaks = Math.max(...kartu.map((k) => k.pada));
const out = { dibuat: Date.now(), nKartu: kartu.length, alert: {}, snap7: {}, rug: {}, nama: {}, bukuCall: [], bukuHasil: [], metaAlert: [], metaFomo: [] };

// 1) kol_alert solana per CA (semua arah, semua waktu ≤ acuan) — caller kartu & alert jual
const qAlert = db.prepare('SELECT id, pada, handle, arah, symbol, nama, size_usd, mcap_usd, kelipatan, teks FROM kol_alert WHERE ca = ? AND chain = ? ORDER BY pada, id');
for (const k of kartu) out.alert[k.ca] = qAlert.all(k.ca, 'solana');
console.error('[1] kol_alert per CA ms=', Date.now() - t0);

// 2) puncak snapshot 7 hari sebelum kartu
const qSnap = db.prepare('SELECT MAX(price_usd) mx, COUNT(*) n, MIN(ts) t0 FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd > 0');
for (const k of kartu) if (k.tokenId) out.snap7[k.ca] = qSnap.get(k.tokenId, k.pada - 7 * HARI, k.pada);
console.error('[2] snapshot 7d ms=', Date.now() - t0);

// 3) skor_rug per token
const qRug = db.prepare('SELECT pada, konteks, skor, keras FROM skor_rug WHERE token_id = ? ORDER BY pada');
for (const k of kartu) if (k.tokenId) out.rug[k.ca] = qRug.all(k.tokenId);
console.error('[3] skor_rug ms=', Date.now() - t0);

// 4) nama token
const qNama = db.prepare('SELECT symbol, name FROM tokens WHERE id = ?');
for (const k of kartu) if (k.tokenId) out.nama[k.ca] = qNama.get(k.tokenId) ?? null;

// 5) buku_call sejak kartu pertama − 14 hari (rekonstruksi rapor KOL as-of) + hasil
out.bukuCall = db.prepare(`SELECT id, lower(caller) k, chain, ca, aksi, pada FROM buku_call
  WHERE pada >= ? AND pada <= ? AND aksi IN ('buy','sell') AND chain IS NOT NULL AND sumber IN ('copyfomo','fomoleaderboardfeed','degentape')`).all(padaMin - 14 * HARI, padaMaks);
console.error('[5] buku_call n=', out.bukuCall.length, 'ms=', Date.now() - t0);
const idBeli = out.bukuCall.filter((r) => r.aksi === 'buy').map((r) => r.id);
const qHasil = db.prepare('SELECT call_id, kelipatan_pengikut_24j kp, dinilai_pada FROM buku_call_hasil WHERE call_id = ?');
for (const id of idBeli) { const h = qHasil.get(id); if (h && h.kp !== null) out.bukuHasil.push([h.call_id, h.kp, h.dinilai_pada]); }
console.error('[5b] buku_call_hasil n=', out.bukuHasil.length, 'ms=', Date.now() - t0);

// 6) meta tema as-of: alert beli semua chain 24 jam sebelum kartu pertama s/d kartu terakhir
out.metaAlert = db.prepare("SELECT symbol, nama, ca, chain, handle, pada, mcap_usd FROM kol_alert WHERE pada > ? AND pada <= ? AND arah = 'beli' AND ca IS NOT NULL").all(padaMin - HARI, padaMaks);
out.metaFomo = db.prepare("SELECT ticker, token_address, chain, handle, occurred_at, mcap_usd FROM kol_fomo_events WHERE occurred_at > ? AND occurred_at <= ? AND type = 'buy' AND token_address IS NOT NULL").all(padaMin - HARI, padaMaks);
console.error('[6] meta alert n=', out.metaAlert.length, 'fomo n=', out.metaFomo.length, 'ms=', Date.now() - t0);

fs.writeFileSync('/tmp/pemilih-ekspor.json', JSON.stringify(out));
console.error('selesai ms=', Date.now() - t0, 'bytes=', fs.statSync('/tmp/pemilih-ekspor.json').size);
