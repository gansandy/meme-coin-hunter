// ============================================================================
// PENGUMPUL FITUR TRADE WALLET + SKOR DUMB/SMART (Riset Q, 17 Sep 2026 — ide user "exit liquidity score").
//
// Kenapa ada: riset Q (docs/riset/hasil-q.md) menghitung fitur per trade dari `token_snapshots` secara surut.
// Itu menemukan sinyal distribusi yang kuat (kerumunan wallet Dumb membeli dekat puncak) tetapi TIDAK ada sel
// yang lolos aturan `evaluasi` lib-bt, dan alasannya sebagian besar DATA: snapshot hanya ada untuk token yang
// kebetulan ber-alert/berposisi, fitur tidak pernah disimpan, dan skor wallet tidak pernah tersedia saat bot
// harus memutuskan. Job ini merekam semuanya saat kejadian supaya 7 hari lagi ada dasar uji yang jujur.
//
// Yang dilakukan tiap tick (ringan, TANPA API baru — hanya membaca tabel yang sudah diisi kolektor lain):
//   1. ambil beli BARU dari `rh_tape` & `wb_tape` yang umurnya ≥ 65 menit (jendela hasil 60 mnt sudah tertutup)
//      dan tokennya dikenal di `tokens`, maksimal `maksPerTick` baris;
//   2. hitung fitur dari `token_snapshots` ≤ waktu trade — termasuk ZONA SUPPORT STRUKTURAL lewat
//      src2/keputusan/support.ts (perintah user: support dari struktur chart + transaksi, BUKAN "turun x % dari ATH");
//   3. hitung hasil 60 menit + label exit-liquidity, simpan ke `wallet_trade_fitur`;
//   4. sekali sehari, tulis ulang skor Dumb/Smart per wallet ke `wallet_skor` secara WALK-FORWARD.
//
// TIDAK membuka posisi, TIDAK mengirim kartu, TIDAK menyentuh live. Murni pengumpul.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { normalizeAddress } from "../db/repos.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup } from "../keputusan/support.js";
import { logger } from "../util/logger.js";

// IDENTITAS WALLET (kritik Astra 18 Sep 2026): kunci = chain + alamat PENUH. `toLowerCase()` menghancurkan
// alamat Solana yang base58-nya peka huruf besar/kecil, sehingga satu wallet bisa terpecah atau — lebih buruk —
// dua wallet berbeda bertabrakan. normalizeAddress() hanya menurunkan huruf untuk chain EVM.

const KV_POS = "wallet_fitur_posisi";        // {rh: lastId, wb: lastId}
const KV_SKOR = "wallet_fitur_skor_hari";    // hari terakhir yang skornya ditulis
const JENDELA_HASIL_MS = 60 * 60e3;
const AMAN_MS = 5 * 60e3;                    // jeda ekstra supaya snapshot 60 mnt sudah pasti terekam

interface BarisTape {
  sumber: "rh_tape" | "wb_tape"; sumberId: number; ts: number; chain: string;
  wallet: string; handle: string | null; tokenId: number; usd: number;
}
interface Snap { ts: number; p: number; vol: number }

const hariKunci = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const median = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)] ?? null; };

/** Beli baru yang jendela hasilnya sudah tertutup, urut id. */
function ambilBeliBaru(db: Database.Database, batas: number, maks: number): BarisTape[] {
  const pos = kvGetJson<{ rh: number; wb: number }>(KV_POS, { rh: 0, wb: 0 });
  const out: BarisTape[] = [];
  const rh = db.prepare(
    `SELECT r.id, r.ts_ms ts, r.wallet, r.handle, r.usd, t.id tokenId
       FROM rh_tape r JOIN tokens t ON t.chain = 'robinhood' AND lower(t.address) = lower(r.token)
      WHERE r.id > ? AND lower(r.side) = 'buy' AND r.ts_ms <= ? AND r.wallet IS NOT NULL AND r.usd > 0
      ORDER BY r.id LIMIT ?`,
  ).all(pos.rh, batas, Math.ceil(maks / 2)) as Array<{ id: number; ts: number; wallet: string; handle: string | null; usd: number; tokenId: number }>;
  for (const r of rh) out.push({ sumber: "rh_tape", sumberId: r.id, ts: r.ts, chain: "robinhood", wallet: normalizeAddress("robinhood", r.wallet), handle: r.handle, tokenId: r.tokenId, usd: r.usd });
  const wb = db.prepare(
    `SELECT w.id, w.ts_ms ts, w.chain, w.wallet, w.handle, w.usd, t.id tokenId
       FROM wb_tape w JOIN tokens t ON t.chain = w.chain AND lower(t.address) = lower(w.token_address)
      WHERE w.id > ? AND lower(w.side) = 'buy' AND w.ts_ms <= ? AND w.wallet IS NOT NULL AND w.usd > 0
      ORDER BY w.id LIMIT ?`,
  ).all(pos.wb, batas, Math.ceil(maks / 2)) as Array<{ id: number; ts: number; chain: string; wallet: string; handle: string | null; usd: number; tokenId: number }>;
  for (const r of wb) out.push({ sumber: "wb_tape", sumberId: r.id, ts: r.ts, chain: r.chain, wallet: normalizeAddress(r.chain, r.wallet), handle: r.handle, tokenId: r.tokenId, usd: r.usd });
  return out.sort((a, b) => a.ts - b.ts);
}

/** Snapshot harga token pada rentang, plus proksi volume per bar (Δvol24h). */
function jalurToken(db: Database.Database, tokenId: number, dari: number, sampai: number): Snap[] {
  const rows = db.prepare(
    "SELECT ts, price_usd p, vol24h_usd v FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
  ).all(tokenId, dari, sampai) as Array<{ ts: number; p: number; v: number | null }>;
  const out: Snap[] = [];
  for (let i = 0; i < rows.length; i++) {
    const d = i > 0 ? (rows[i]!.v ?? 0) - (rows[i - 1]!.v ?? 0) : 0;
    out.push({ ts: rows[i]!.ts, p: rows[i]!.p, vol: d > 0 ? d : 0 });
  }
  return out;
}

/** Tape token yang sama (semua wallet) — bahan komponen klasterBeli & tekananBeli. */
function tapeToken(db: Database.Database, tokenId: number, chain: string, dari: number, sampai: number): TxTapeSup[] {
  const out: TxTapeSup[] = [];
  if (chain === "robinhood") {
    const r = db.prepare(
      `SELECT r.ts_ms ts, r.wallet, lower(r.side) side, r.usd FROM rh_tape r
         JOIN tokens t ON t.chain = 'robinhood' AND lower(t.address) = lower(r.token)
        WHERE t.id = ? AND r.ts_ms BETWEEN ? AND ? AND r.wallet IS NOT NULL AND r.usd > 0`,
    ).all(tokenId, dari, sampai) as Array<{ ts: number; wallet: string; side: string; usd: number }>;
    for (const x of r) if (x.side === "buy" || x.side === "sell") out.push({ ts: x.ts, wallet: normalizeAddress("robinhood", x.wallet), side: x.side, usd: x.usd });
  } else {
    const w = db.prepare(
      `SELECT w.ts_ms ts, w.wallet, lower(w.side) side, w.usd FROM wb_tape w
         JOIN tokens t ON t.chain = w.chain AND lower(t.address) = lower(w.token_address)
        WHERE t.id = ? AND w.ts_ms BETWEEN ? AND ? AND w.wallet IS NOT NULL AND w.usd > 0`,
    ).all(tokenId, dari, sampai) as Array<{ ts: number; wallet: string; side: string; usd: number }>;
    for (const x of w) if (x.side === "buy" || x.side === "sell") out.push({ ts: x.ts, wallet: normalizeAddress(chain, x.wallet), side: x.side, usd: x.usd });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

// Harga pada waktu t: snapshot TERDEKAT dalam ±tol. (Versi sebelumnya mengambil snapshot TERBARU yang masih
// masuk toleransi, sehingga "harga 5 menit lalu" bisa diambil dari 3 menit lalu dan kenaikan jadi terlalu kecil.)
const hargaPada = (s: Snap[], t: number, tol = 90e3): number | null => {
  let lo = 0, hi = s.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  const kand = [k, k + 1].filter((i) => i >= 0 && i < s.length);
  let terbaik: number | null = null, jarak = Infinity;
  for (const i of kand) { const d = Math.abs(s[i]!.ts - t); if (d < jarak) { jarak = d; terbaik = s[i]!.p; } }
  return jarak <= tol ? terbaik : null;
};
function statRentang(s: Snap[], t0: number, t1: number): { lo: number; hi: number; avg: number; n: number } | null {
  let lo = Infinity, hi = -Infinity, jum = 0, n = 0;
  for (const x of s) { if (x.ts < t0 || x.ts > t1) continue; if (x.p < lo) lo = x.p; if (x.p > hi) hi = x.p; jum += x.p; n++; }
  return n === 0 ? null : { lo, hi, avg: jum / n, n };
}

/** Satu tick: hitung & simpan fitur untuk beli baru, lalu segarkan skor harian bila hari berganti. */
export async function walletFiturTick(): Promise<void> {
  const c = getConfig().walletFitur;
  if (!c.aktif) return;
  const db = getDb();
  const kini = Date.now();
  const batas = kini - JENDELA_HASIL_MS - AMAN_MS;
  const baris = ambilBeliBaru(db, batas, c.maksPerTick);
  let simpan = 0, lewat = 0;
  const posBaru = kvGetJson<{ rh: number; wb: number }>(KV_POS, { rh: 0, wb: 0 });

  const ins = db.prepare(
    `INSERT OR IGNORE INTO wallet_trade_fitur
      (sumber, sumber_id, ts, chain, wallet, handle, token_id, usd, harga, zona_skor, zona_lo, zona_hi, zona_komponen,
       n_zona_valid, struktur, posisi_1h, posisi_6h, dari_puncak_6h, naik_5m, naik_15m, naik_60m, beli_ke_n, avg_up,
       jarak_vwap_1h, jarak_ema20, setelah_impuls, smart_jual_15m, size_rasio, ret_60, maks_60, min_60,
       label_exit_liq, label_turun30, label_naik30, dibuat_pada)
     VALUES (@sumber, @sumberId, @ts, @chain, @wallet, @handle, @tokenId, @usd, @harga, @zonaSkor, @zonaLo, @zonaHi, @zonaKomponen,
       @nZonaValid, @struktur, @posisi1h, @posisi6h, @dariPuncak6h, @naik5m, @naik15m, @naik60m, @beliKeN, @avgUp,
       @jarakVwap1h, @jarakEma20, @setelahImpuls, @smartJual15m, @sizeRasio, @ret60, @maks60, @min60,
       @labelExitLiq, @labelTurun30, @labelNaik30, @dibuatPada)`,
  );

  for (const b of baris) {
    if (b.sumber === "rh_tape") posBaru.rh = Math.max(posBaru.rh, b.sumberId); else posBaru.wb = Math.max(posBaru.wb, b.sumberId);
    const s = jalurToken(db, b.tokenId, b.ts - 6 * 3600e3, b.ts + JENDELA_HASIL_MS + 5 * 60e3);
    const p = hargaPada(s, b.ts);
    const s1 = statRentang(s, b.ts - 3600e3, b.ts), s6 = statRentang(s, b.ts - 6 * 3600e3, b.ts);
    const depan = statRentang(s, b.ts, b.ts + JENDELA_HASIL_MS);
    if (p === null || p <= 0 || !s1 || !s6 || !depan) { lewat++; continue; }

    const tp = tapeToken(db, b.tokenId, b.chain, b.ts - 6 * 3600e3, b.ts);
    const bar: BarHarga[] = s.filter((x) => x.ts <= b.ts && x.ts >= b.ts - 6 * 3600e3).map((x) => ({ ts: x.ts, harga: x.p, vol: x.vol }));
    const sup = deteksiSupport(bar, tp, b.ts);
    const za = zonaAktif(sup, 0, 2);

    // riwayat wallet di token ini (6 jam) untuk beliKeN & average-up
    const rw = tp.filter((x) => x.side === "buy" && x.wallet === b.wallet && x.ts < b.ts);
    const hargaRw = rw.map((x) => hargaPada(s, x.ts)).filter((v): v is number => v !== null && v > 0);
    const avgPrev = hargaRw.length ? hargaRw.reduce((x, y) => x + y, 0) / hargaRw.length : null;
    const szSebelum = (db.prepare("SELECT usd FROM wallet_trade_fitur WHERE chain = ? AND wallet = ? AND ts < ? ORDER BY ts DESC LIMIT 25")
      .all(b.chain, b.wallet, b.ts) as Array<{ usd: number }>).map((r) => r.usd);
    const medSz = median(szSebelum);

    const h5 = hargaPada(s, b.ts - 5 * 60e3, 120e3), h15 = hargaPada(s, b.ts - 15 * 60e3, 180e3), h60 = hargaPada(s, b.ts - 3600e3, 300e3);
    let impuls = 0;
    for (const x of s) {
      if (x.ts > b.ts || x.ts < b.ts - 7 * 60e3) continue;
      const a = hargaPada(s, x.ts - 5 * 60e3, 120e3);
      if (a && a > 0 && x.p / a - 1 >= 0.3) { impuls = 1; break; }
    }
    // wallet Smart (skor hari ini) yang net JUAL token ini dalam 15 menit terakhir
    const smartHariIni = new Set(
      (db.prepare("SELECT wallet FROM wallet_skor WHERE hari = ? AND chain = ? AND n >= ? AND skor_smart >= ?")
        .all(hariKunci(b.ts), b.chain, c.minTradeSkor, c.ambangSmart) as Array<{ wallet: string }>).map((r) => r.wallet),
    );
    let netSmart = 0;
    for (const x of tp) { if (x.ts < b.ts - 15 * 60e3 || x.ts >= b.ts) continue; if (!smartHariIni.has(x.wallet)) continue; netSmart += x.side === "sell" ? x.usd : -x.usd; }

    const p60 = hargaPada(s, b.ts + JENDELA_HASIL_MS, 300e3);
    const min60 = depan.lo / p - 1, maks60 = depan.hi / p - 1;
    const jualDulu = tp.length === 0
      ? false
      : tapeToken(db, b.tokenId, b.chain, b.ts, b.ts + JENDELA_HASIL_MS).some((x) => x.side === "sell" && x.wallet === b.wallet);
    const span1 = s1.hi - s1.lo, span6 = s6.hi - s6.lo;

    ins.run({
      sumber: b.sumber, sumberId: b.sumberId, ts: b.ts, chain: b.chain, wallet: b.wallet, handle: b.handle,
      tokenId: b.tokenId, usd: b.usd, harga: p,
      zonaSkor: za ? za.skor : 0, zonaLo: za ? za.lo : null, zonaHi: za ? za.hi : null, zonaKomponen: za ? za.komponen.join(",") : null,
      nZonaValid: sup.zona.filter((z) => z.valid).length, struktur: sup.struktur,
      posisi1h: span1 > 0 ? Math.max(0, Math.min(1, (p - s1.lo) / span1)) : 0.5,
      posisi6h: span6 > 0 ? Math.max(0, Math.min(1, (p - s6.lo) / span6)) : 0.5,
      dariPuncak6h: s6.hi > 0 ? p / s6.hi : 1,
      naik5m: h5 ? p / h5 - 1 : null, naik15m: h15 ? p / h15 - 1 : null, naik60m: h60 ? p / h60 - 1 : null,
      beliKeN: rw.length + 1, avgUp: avgPrev === null ? -1 : (p > avgPrev ? 1 : 0),
      jarakVwap1h: s1.avg > 0 ? p / s1.avg - 1 : null,
      jarakEma20: null, setelahImpuls: impuls, smartJual15m: netSmart > 0 ? 1 : 0,
      sizeRasio: medSz && medSz > 0 ? b.usd / medSz : null,
      ret60: p60 ? p60 / p - 1 : null, maks60, min60,
      labelExitLiq: (s6.hi > 0 ? p / s6.hi : 1) >= 0.9 && min60 <= -0.4 && !jualDulu ? 1 : 0,
      labelTurun30: min60 <= -0.3 ? 1 : 0, labelNaik30: maks60 >= 0.3 ? 1 : 0,
      dibuatPada: kini,
    });
    simpan++;
  }
  kvSetJson(KV_POS, posBaru);
  if (c.simpanHari > 0) db.prepare("DELETE FROM wallet_trade_fitur WHERE ts < ?").run(kini - c.simpanHari * 86400e3);

  const hariIni = hariKunci(kini);
  if (kvGetJson<string>(KV_SKOR, "") !== hariIni) { segarkanSkorWallet(db, hariIni, c); kvSetJson(KV_SKOR, hariIni); }
  if (simpan || lewat) logger.info({ simpan, lewat, baris: baris.length }, "walletFitur: fitur beli tersimpan");
}

/**
 * Tulis ulang `wallet_skor` untuk hari `hari` — WALK-FORWARD: hanya dari trade dengan ts < awal hari itu,
 * jadi angka yang dibaca bot pada hari D tidak pernah memuat informasi hari D.
 */
export function segarkanSkorWallet(db: Database.Database, hari: string, c: { minTradeSkor: number; ambangSmart: number; ambangDumb: number }): void {
  const batas = Date.parse(`${hari}T00:00:00Z`);
  if (!Number.isFinite(batas)) return;
  const rows = db.prepare(
    `SELECT chain, wallet,
            COUNT(*) n,
            AVG(CASE WHEN dari_puncak_6h >= 0.9 THEN 1.0 ELSE 0.0 END) r_pucuk,
            AVG(CASE WHEN label_exit_liq = 1 THEN 1.0 ELSE 0.0 END) r_exit_liq,
            AVG(CASE WHEN zona_skor >= 40 THEN 1.0 ELSE 0.0 END) r_dip,
            AVG(CASE WHEN label_naik30 = 1 THEN 1.0 ELSE 0.0 END) hit,
            SUM(CASE WHEN avg_up = 1 THEN 1 ELSE 0 END) n_up,
            SUM(CASE WHEN avg_up >= 0 THEN 1 ELSE 0 END) n_ulang
       FROM wallet_trade_fitur WHERE ts < ? GROUP BY chain, wallet HAVING COUNT(*) >= ?`,
  ).all(batas, Math.max(1, c.minTradeSkor)) as Array<{ chain: string; wallet: string; n: number; r_pucuk: number; r_exit_liq: number; r_dip: number; hit: number; n_up: number; n_ulang: number }>;
  // HOLD MEDIAN (kritik Astra 18 Sep 2026 — kolomnya selalu NULL padahal datanya ada): lama tahan = keluar_ts −
  // masuk_ts dari `wallet_token`, dibatasi keluar SEBELUM `batas` supaya tetap walk-forward (posisi yang baru
  // ditutup hari D tidak boleh masuk profil yang dibaca hari D).
  const holdPer = new Map<string, number[]>();
  try {
    for (const h of db.prepare(
      `SELECT chain, wallet, (keluar_ts - masuk_ts) / 60000.0 menit FROM wallet_token
        WHERE masuk_ts IS NOT NULL AND keluar_ts IS NOT NULL AND keluar_ts > masuk_ts AND keluar_ts < ?`,
    ).all(batas) as Array<{ chain: string; wallet: string; menit: number }>) {
      const k = `${h.chain}|${h.wallet}`;
      if (!holdPer.has(k)) holdPer.set(k, []);
      holdPer.get(k)!.push(h.menit);
    }
  } catch { /* tabel wallet_token belum ada */ }
  const ins = db.prepare(
    `INSERT INTO wallet_skor (hari, chain, wallet, n, r_pucuk, r_avg_up, r_exit_liq, r_dip, hit, hold_med_menit, skor_dumb, skor_smart, diperbarui_pada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(hari, chain, wallet) DO UPDATE SET n = excluded.n, r_pucuk = excluded.r_pucuk, r_avg_up = excluded.r_avg_up,
       r_exit_liq = excluded.r_exit_liq, r_dip = excluded.r_dip, hit = excluded.hit, hold_med_menit = excluded.hold_med_menit,
       skor_dumb = excluded.skor_dumb, skor_smart = excluded.skor_smart, diperbarui_pada = excluded.diperbarui_pada`,
  );
  const kini = Date.now();
  let nHold = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const rAvgUp = r.n_ulang > 0 ? r.n_up / r.n_ulang : 0;
      const dumb = 100 * (0.4 * r.r_exit_liq + 0.3 * r.r_pucuk + 0.3 * rAvgUp);
      const smart = 100 * (0.5 * r.r_dip + 0.5 * r.hit);
      const hold = median(holdPer.get(`${r.chain}|${r.wallet}`) ?? []);
      if (hold !== null) nHold++;
      ins.run(hari, r.chain, r.wallet, r.n, r.r_pucuk, rAvgUp, r.r_exit_liq, r.r_dip, r.hit, hold, dumb, smart, kini);
    }
  });
  tx();
  logger.info({ hari, wallet: rows.length, hold: nHold }, "walletFitur: skor wallet disegarkan (walk-forward)");
}

/** Wallet Dumb/Smart yang berlaku pada waktu `ts` (dibaca bot & dashboard). */
export function walletKelas(ts: number, chain: string): { dumb: Set<string>; smart: Set<string> } {
  const c = getConfig().walletFitur;
  const db = getDb();
  const rows = db.prepare("SELECT wallet, skor_dumb, skor_smart FROM wallet_skor WHERE hari = ? AND chain = ? AND n >= ?")
    .all(hariKunci(ts), chain, c.minTradeSkor) as Array<{ wallet: string; skor_dumb: number; skor_smart: number }>;
  const dumb = new Set<string>(), smart = new Set<string>();
  for (const r of rows) { if (r.skor_dumb >= c.ambangDumb) dumb.add(r.wallet); if (r.skor_smart >= c.ambangSmart) smart.add(r.wallet); }
  return { dumb, smart };
}

/**
 * Kerumunan Dumb aktif di token ini? (sinyal distribusi paling kuat di riset Q: 45,6 % kasus turun ≥ 30 %
 * dalam 60 menit vs 17,0 % basis). BELUM dipakai untuk keputusan — disediakan agar bisa diuji dari data
 * yang direkam sendiri setelah 7 hari.
 */
export function kerumunanDumb(tokenId: number, chain: string, ts: number): { n: number; wallet: string[] } {
  const c = getConfig().walletFitur;
  const { dumb } = walletKelas(ts, chain);
  if (dumb.size === 0) return { n: 0, wallet: [] };
  const rows = getDb().prepare(
    "SELECT DISTINCT wallet FROM wallet_trade_fitur WHERE token_id = ? AND ts BETWEEN ? AND ? AND dari_puncak_6h >= 0.9",
  ).all(tokenId, ts - c.jendelaKerumunanMenit * 60e3, ts) as Array<{ wallet: string }>;
  const w = rows.map((r) => r.wallet).filter((x) => dumb.has(x));
  return { n: w.length, wallet: w };
}
