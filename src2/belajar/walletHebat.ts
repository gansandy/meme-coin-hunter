// WALLET HEBAT — penilaian ON-CHAIN per handle wallet KOL dengan ukuran EARLY (user 12 Sep 2026: "kita perlu menambah jumlah
// wallet hebat ke depannya… cara penilaianmu harus bisa diukur dari sisi early… akurasimu harus naik").
// Pelajaran hari ini: PnL paper mencampur kualitas trader dengan kualitas exit kita; memori wallet (wallet_profil) menghitung
// fibs hanya 2 token padahal on-chain 26 beli. Di sini tiap BELI PERTAMA handle×token (fomo_wallet_tx, verifikasi 'beli') dinilai
// langsung dari jalur harga: puncak 24 jam sesudah beli (hit ≥1,8× / ≥2× / ≥3×) dan EARLY = harga beli ÷ puncak 24 jam
// (0,5 = beli sebelum token naik 2×; makin kecil makin awal). Hasil disimpan ke tabel wallet_hebat (diisi ulang harian),
// kandidat baru (bukan inti/terpilih) dilaporkan ke Telegram, dan daftar yang lolos ambang dipakai walletKonfirmasi sebagai
// bonus "wallet hebat ikut beli" (beli kecil pun sinyal kecil — permintaan user).
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

export interface BarisWalletHebat { handle: string; chain: string; n: number; hit18: number; hit2: number; hit3: number; earlyMed: number | null; mcapMed: number | null; usdMed: number | null; inti: boolean; terpilih: boolean; nAlert: number; wallet: string | null }

const med = (a: number[]): number | null => { const z = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return z.length ? z[Math.floor(z.length / 2)]! : null; };
const norm = (h: string | null | undefined) => String(h ?? "").replace(/^@/, "").replace(/^KANDIDAT:/i, "").trim().toLowerCase();

export function hitungWalletHebat(hari: number, db: Database.Database = getDb(), now = Date.now()): BarisWalletHebat[] {
  const sejak = now - hari * 86400e3;
  const cfg = getConfig();
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map(norm));
  const terpilih = new Set(cfg.fomoWallet.fwTerpilih.handles.map(norm));
  const qTok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)");
  const qHarga0 = db.prepare("SELECT price_usd h, mcap_usd m FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1");
  const qMax = db.prepare("SELECT MAX(h) m FROM (SELECT harga h FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? UNION ALL SELECT price_usd h FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ?)");
  const qAlert = db.prepare("SELECT count(*) n FROM kol_alert WHERE lower(handle) = ? AND pada > ?");
  const tx = db.prepare("SELECT chain, wallet, handle, token_address, ts, usd, harga_efektif FROM fomo_wallet_tx WHERE ts > ? AND verifikasi = 'beli' AND handle IS NOT NULL ORDER BY ts").all(sejak) as Array<{ chain: string; wallet: string; handle: string; token_address: string; ts: number; usd: number | null; harga_efektif: number | null }>;
  const lihat = new Set<string>();
  const per = new Map<string, { handle: string; chain: string; wallet: string; n: number; a18: number; a2: number; a3: number; early: number[]; mcap: number[]; usd: number[] }>();
  for (const t of tx) {
    const h = norm(t.handle); if (!h) continue;
    const kunci = `${h}|${t.chain}|${t.token_address.toLowerCase()}`;
    if (lihat.has(kunci)) continue; lihat.add(kunci);                       // beli PERTAMA handle×token
    const tok = qTok.get(t.chain, t.token_address) as { id: number } | undefined; if (!tok) continue;
    const s0 = qHarga0.get(tok.id, t.ts + 120e3) as { h: number; m: number | null } | undefined;
    const h0 = t.harga_efektif && t.harga_efektif > 0 ? t.harga_efektif : s0?.h; if (!h0) continue;
    const mx = (qMax.get(tok.id, t.ts, t.ts + 24 * 3600e3, tok.id, t.ts, t.ts + 24 * 3600e3) as { m: number | null }).m; if (!mx) continue;
    const k = `${h}|${t.chain}`;
    const s = per.get(k) ?? { handle: h, chain: t.chain, wallet: t.wallet, n: 0, a18: 0, a2: 0, a3: 0, early: [], mcap: [], usd: [] };
    const pk = mx / h0;
    s.n++; if (pk >= 1.8) s.a18++; if (pk >= 2) s.a2++; if (pk >= 3) s.a3++;
    s.early.push(h0 / mx); if (s0?.m) s.mcap.push(s0.m); if (t.usd) s.usd.push(t.usd);
    per.set(k, s);
  }
  return [...per.values()].map((s) => ({ handle: s.handle, chain: s.chain, n: s.n, hit18: s.a18 / s.n, hit2: s.a2 / s.n, hit3: s.a3 / s.n, earlyMed: med(s.early), mcapMed: med(s.mcap), usdMed: med(s.usd), inti: inti.has(s.handle), terpilih: terpilih.has(s.handle), nAlert: (qAlert.get(s.handle, sejak) as { n: number }).n, wallet: s.wallet }))
    .sort((a, b) => b.hit18 - a.hit18 || b.n - a.n);
}

/** Job harian: isi ulang tabel wallet_hebat, simpan daftar yang lolos ambang (kv), laporkan kandidat baru. */
export async function walletHebatTick(): Promise<void> {
  const cfg = getConfig().walletHebat;
  if (!cfg.aktif) return;
  const now = Date.now();
  const terakhir = Number(kvGet("wallet_hebat_terakhir") ?? 0);
  if (now - terakhir < cfg.intervalJam * 3600e3) return;
  kvSet("wallet_hebat_terakhir", String(now));
  const db = getDb();
  const baris = hitungWalletHebat(cfg.hari, db, now);
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM wallet_hebat").run();
    const ins = db.prepare("INSERT INTO wallet_hebat (handle, chain, pada, hari, n, hit18, hit2, hit3, early_med, mcap_med, usd_med, inti, terpilih, n_alert, wallet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const b of baris) ins.run(b.handle, b.chain, now, cfg.hari, b.n, b.hit18, b.hit2, b.hit3, b.earlyMed, b.mcapMed, b.usdMed, b.inti ? 1 : 0, b.terpilih ? 1 : 0, b.nAlert, b.wallet);
  });
  tx();
  const lolos = baris.filter((b) => b.n >= cfg.minBeli && b.hit18 >= cfg.minHit18);
  kvSetJson("wallet_hebat_daftar", [...new Set(lolos.map((b) => b.handle))]);
  logger.info(`wallet hebat: ${baris.length} handle dinilai (${cfg.hari} hari), ${lolos.length} lolos ambang (≥${cfg.minBeli} beli, ≥${Math.round(cfg.minHit18 * 100)} % naik ≥1,8×)`);
  // kandidat baru: lolos ambang, bukan inti, bukan terpilih → laporkan sekali per 7 hari per handle
  const kandidat = lolos.filter((b) => !b.inti && !b.terpilih && (b.earlyMed === null || b.earlyMed <= cfg.earlyMaks));
  const baru = kandidat.filter((b) => now - Number(kvGet(`wallet_hebat_lapor_${b.handle}`) ?? 0) > 7 * 86400e3);
  if (baru.length) {
    for (const b of baru) kvSet(`wallet_hebat_lapor_${b.handle}`, String(now));
    const teks = baru.slice(0, 10).map((b) => `• @${b.handle} ${b.chain}: ${b.n} beli, ≥1,8× ${Math.round(b.hit18 * 100)}%, ≥2× ${Math.round(b.hit2 * 100)}%, early ${b.earlyMed === null ? "?" : b.earlyMed.toFixed(2)}, MC med ${usdK(b.mcapMed)}, beli med ${usdK(b.usdMed)}${b.nAlert ? ` (copyfomo ${b.nAlert} alert)` : " (tidak diliput copyfomo)"}`).join("\n");
    notify(`🏅 Calon WALLET HEBAT baru (on-chain ${cfg.hari} hari, ambang ≥${cfg.minBeli} beli & ≥${Math.round(cfg.minHit18 * 100)} % naik ≥1,8×; early = harga beli ÷ puncak 24 jam, makin kecil makin awal):\n${teks}\nMasukkan ke fomoWallet.fwTerpilih.handles (jalur on-chain) atau trader inti (bila diliput copyfomo) bila setuju.`);
  }
}

const usdK = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}jt` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

/** Ringkasan Telegram: /wallethebat [minBeli] — urut hit ≥1,8×, tandai inti/terpilih. */
export function ringkasWalletHebat(minBeli = 5): string {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM wallet_hebat WHERE n >= ? ORDER BY hit18 DESC, n DESC LIMIT 30").all(minBeli) as Array<Record<string, unknown>>;
  const pada = rows[0] ? Number(rows[0].pada) : null;
  if (!rows.length) return `🏅 wallet hebat: belum ada penilaian (job harian belum jalan atau belum ada handle dengan ≥${minBeli} beli).`;
  const baris = rows.map((r) => `• @${r.handle} ${r.chain}: ${r.n} beli, ≥1,8× ${Math.round(Number(r.hit18) * 100)}%, ≥2× ${Math.round(Number(r.hit2) * 100)}%, early ${r.early_med === null ? "?" : Number(r.early_med).toFixed(2)}, MC ${usdK(r.mcap_med as number)}${r.inti ? " [INTI]" : ""}${r.terpilih ? " [FWT]" : ""}${!r.n_alert ? " [tanpa copyfomo]" : ""}`);
  return `🏅 WALLET HEBAT on-chain ${rows[0]?.hari ?? "?"} hari (dinilai ${pada ? new Date(pada).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "?"}), handle dengan ≥${minBeli} beli:\n${baris.join("\n")}`;
}
