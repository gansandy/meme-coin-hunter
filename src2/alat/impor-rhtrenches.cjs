#!/usr/bin/env node
// Impor alamat resmi trader fomo.family (Robinhood) dari rhtrenches.com /api/traders ke fomo_wallet
// dengan bukti verifikasi "rhtrenches" (dipercaya seperti fomoscan; 10 Sep 2026: 29/29 alamat identik fomoscan).
// Jalankan di server: cd /opt/memehunter && node src2/alat/impor-rhtrenches.cjs [--tulis]
const D = require("better-sqlite3");
(async () => {
  const tulis = process.argv.includes("--tulis");
  const r = await fetch("https://rhtrenches.com/api/traders", { headers: { "User-Agent": "MemeCoinHunter/2 (impor alamat trader)", Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const daftar = await r.json();
  const db = new D("data/hunter.db", { readonly: !tulis });
  const now = Date.now();
  const ada = db.prepare("SELECT id, bukti FROM fomo_wallet WHERE chain = 'robinhood' AND lower(handle) = lower(?) AND lower(wallet) = lower(?)");
  const ins = tulis ? db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, 'robinhood', ?, 9, ?, ?, ?)") : null;
  const upd = tulis ? db.prepare("UPDATE fomo_wallet SET bukti = ?, hits = max(hits, 9), last_seen = ? WHERE id = ?") : null;
  let baru = 0, diperkuat = 0, sudah = 0;
  for (const t of daftar) {
    if (!t.address || !t.handle) continue;
    const w = String(t.address).toLowerCase();
    const bukti = { token: "-", simbol: null, alertPada: now, txPada: now, ukuranAlert: 0, ukuranTx: 0, verifikasi: "rhtrenches", followers: t.followers ?? null };
    const row = ada.get(t.handle, w);
    if (!row) { baru++; if (ins) ins.run(t.handle, w, JSON.stringify([bukti]), now, now); continue; }
    let lama = []; try { lama = JSON.parse(row.bukti || "[]") || []; } catch { lama = []; }
    if (lama.some((x) => x && (x.verifikasi === "fomoscan" || x.verifikasi === "rhtrenches"))) { sudah++; continue; }
    diperkuat++; if (upd) upd.run(JSON.stringify([...lama, bukti]), now, row.id);
  }
  console.log(`${tulis ? "DITULIS" : "DRY-RUN"}: trader ${daftar.length} | baru ${baru} | diperkuat (sudah ada, bukti resmi ditambah) ${diperkuat} | sudah resmi ${sudah}`);
})().catch((e) => { console.error("GAGAL:", String(e)); process.exit(1); });
