// KAWANAN DOMPET BAGUS + UJI GAYA MASUK (24 Sep 2026, keputusan PM — pemilik: "target untung, bagaimanapun caranya";
// pemilik juga mengingatkan: copy trade kalah karena kita beli di atas mereka & jual di bawah mereka).
// Wallet bagus = INFORMASI, bukan tombol beli:
//   1) sinyal KAWANAN: ≥ 2 wallet bagus (config kawanan.dompet + wallet pemimpin) BELI PERTAMA token yang sama ≤ 10 mnt;
//      sumber cepat_deteksi (websocket Helius, ±1–2 dtk) dan dt_tape (degentape, ±60 dtk).
//   2) SIMULASI beberapa gaya masuk pada lilin 30 dtk GMGN, exit memakai aturan SENDIRI (bukan menunggu mereka jual):
//        kejar  : masuk harga saat sinyal (seperti copy trade — pengukur biaya "beli di atas mereka")
//        pb15   : pasang limit di −15 % dari puncak sesudah sinyal (≤ 60 mnt), tidak kena = tidak masuk
//        pb25   : sama, −25 %
//      exit: SL −20 %; TP1 +40 % jual 50 %; sisa trailing −25 % dari puncak sesudah TP1; batas waktu 6 j.
//      Satu lilin menyentuh SL & TP sekaligus → dianggap SL dulu (konservatif). Biaya 2,5 % pulang-pergi.
// Paper saja, TERPISAH dari kartu GanCrypto. Hasil: /kawanan + ringkasan jam.
import { getDb, kvGetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchKlineOpenRentang } from "../collectors/gmgnOpen.js";
import { bacaPemimpin } from "./pemimpin.js";
import { logger } from "../util/logger.js";

export interface Lilin { ts: number; open: number; high: number; low: number; close: number }
export interface AturanExit { slPct: number; tp1Pct: number; tp1Porsi: number; trailPct: number; batasJam: number; biayaPct: number }
export interface HasilSim { masuk: boolean; hargaMasuk: number | null; tsMasuk: number | null; hasilX: number | null; alasan: string; selesai: boolean }

/**
 * FUNGSI MURNI: satu gaya masuk + aturan exit pada lilin (urut waktu, ts detik) mulai dari sinyal.
 * pullbackPct = 0 → masuk di hargaSinyal pada lilin pertama; > 0 → limit di (puncak sejak sinyal × (1 − pb)).
 */
export function simulasi(lilin: Lilin[], tsSinyalMs: number, hargaSinyal: number, pullbackPct: number, a: AturanExit, nowMs: number, batasTungguMnt = 60): HasilSim {
  const sesudah = lilin.filter((c) => c.ts * 1000 >= tsSinyalMs - 30_000).sort((x, y) => x.ts - y.ts);
  let masuk: number | null = null, tsMasuk: number | null = null, puncakSinyal = hargaSinyal, iMasuk = -1;
  for (let i = 0; i < sesudah.length; i++) {
    const c = sesudah[i]!;
    if (pullbackPct <= 0) { masuk = Math.max(hargaSinyal, c.open); tsMasuk = c.ts * 1000; iMasuk = i; break; }
    if (c.ts * 1000 > tsSinyalMs + batasTungguMnt * 60_000) break;
    const limit = puncakSinyal * (1 - pullbackPct / 100);
    if (c.low <= limit) { masuk = limit; tsMasuk = c.ts * 1000; iMasuk = i; break; }
    puncakSinyal = Math.max(puncakSinyal, c.high);
  }
  if (masuk === null) {
    const habis = nowMs > tsSinyalMs + batasTungguMnt * 60_000;
    return { masuk: false, hargaMasuk: null, tsMasuk: null, hasilX: null, alasan: habis ? "tidak ada pullback" : "menunggu", selesai: habis };
  }
  const biaya = a.biayaPct / 100;
  let sisa = 1, uang = 0, tp1 = false, puncak = masuk;
  const batasTs = tsMasuk! + a.batasJam * 3_600_000;
  for (let i = iMasuk + (pullbackPct > 0 ? 1 : 0); i < sesudah.length; i++) {
    const c = sesudah[i]!;
    if (c.ts * 1000 > batasTs) { uang += sisa * (c.open / masuk); return { masuk: true, hargaMasuk: masuk, tsMasuk, hasilX: uang - biaya, alasan: "batas waktu", selesai: true }; }
    const sl = masuk * (1 - a.slPct / 100);
    const trail = puncak * (1 - a.trailPct / 100);
    // konservatif: sentuhan bawah dinilai lebih dulu
    if (!tp1 && c.low <= sl) { uang += sisa * (sl / masuk); return { masuk: true, hargaMasuk: masuk, tsMasuk, hasilX: uang - biaya, alasan: "SL", selesai: true }; }
    if (tp1 && c.low <= trail) { uang += sisa * (trail / masuk); return { masuk: true, hargaMasuk: masuk, tsMasuk, hasilX: uang - biaya, alasan: "trailing", selesai: true }; }
    if (!tp1 && c.high >= masuk * (1 + a.tp1Pct / 100)) { tp1 = true; uang += a.tp1Porsi * (1 + a.tp1Pct / 100); sisa -= a.tp1Porsi; puncak = Math.max(puncak, c.high); continue; }
    puncak = Math.max(puncak, c.high);
  }
  const terakhir = sesudah[sesudah.length - 1]!;
  const selesai = nowMs > batasTs;
  return { masuk: true, hargaMasuk: masuk, tsMasuk, hasilX: uang + sisa * (terakhir.close / masuk) - biaya, alasan: selesai ? "batas waktu" : "berjalan", selesai };
}

export interface BeliDompet { w: string; label: string; token: string; ts: number; harga: number | null; sumber: string }
/** FUNGSI MURNI: beli-beli dompet bagus → sinyal kawanan (wallet ke-N berbeda dalam jendela). */
export function cariKawanan(beli: BeliDompet[], minDompet: number, jendelaMnt: number): Array<{ token: string; ts: number; harga: number | null; anggota: string[] }> {
  const perToken = new Map<string, BeliDompet[]>();
  for (const b of beli) (perToken.get(b.token) ?? perToken.set(b.token, []).get(b.token)!).push(b);
  const out: Array<{ token: string; ts: number; harga: number | null; anggota: string[] }> = [];
  for (const [token, arr] of perToken) {
    arr.sort((a, b) => a.ts - b.ts);
    const pertama = new Map<string, BeliDompet>();
    // kunci = label: wallet satu operator (mis. 7tkP & CFkd 100 % token sama) diberi label sama → dihitung satu
    for (const b of arr) if (!pertama.has(b.label)) pertama.set(b.label, b);
    const urut = [...pertama.values()];
    for (let i = minDompet - 1; i < urut.length; i++) {
      const jendela = urut.slice(0, i + 1).filter((b) => urut[i]!.ts - b.ts <= jendelaMnt * 60_000);
      if (jendela.length >= minDompet) { out.push({ token, ts: urut[i]!.ts, harga: urut[i]!.harga, anggota: jendela.map((b) => b.label) }); break; }
    }
  }
  return out;
}

export const GAYA: Array<{ nama: string; pb: number }> = [{ nama: "kejar", pb: 0 }, { nama: "pb15", pb: 15 }, { nama: "pb25", pb: 25 }];

/** Tiap 60 dtk: cari sinyal kawanan baru dari 2 jam terakhir → kawanan_sinyal. */
export function kawananTick(nowMs = Date.now()): number {
  const cfg = getConfig().kawananDompet;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const dompet = new Map<string, string>(cfg.dompet.map((d) => [d.w, d.label]));
  for (const p of bacaPemimpin()) if (!dompet.has(p.w)) dompet.set(p.w, p.h ?? p.w.slice(0, 6));
  const dari = nowMs - 2 * 3_600_000;
  const beli: BeliDompet[] = [];
  for (const r of db.prepare("SELECT wallet w, token, waktu_blok t, waktu_deteksi td, harga_deteksi h FROM cepat_deteksi WHERE waktu_deteksi >= ?").all(dari) as Array<{ w: string; token: string; t: number | null; td: number; h: number | null }>)
    if (dompet.has(r.w)) beli.push({ w: r.w, label: dompet.get(r.w)!, token: r.token, ts: r.td, harga: r.h, sumber: "helius" });
  for (const r of db.prepare("SELECT wallet_chain w, token, ts, price h FROM dt_tape WHERE ts >= ? AND side = 'buy' AND kind = 'swap' AND chain = 'solana'").all(dari) as Array<{ w: string; token: string; ts: number; h: number | null }>)
    if (dompet.has(r.w)) beli.push({ w: r.w, label: dompet.get(r.w)!, token: r.token, ts: r.ts, harga: r.h, sumber: "degentape" });
  let baru = 0;
  const simpan = db.prepare("INSERT OR IGNORE INTO kawanan_sinyal (token, chain, ts, harga, anggota, dibuat) VALUES (?, 'solana', ?, ?, ?, ?)");
  for (const k of cariKawanan(beli, cfg.minDompet, cfg.jendelaMnt)) {
    if (nowMs - k.ts > 15 * 60_000) continue; // sinyal basi tidak dipakai (hanya yang terdeteksi segar)
    baru += simpan.run(k.token, k.ts, k.harga, k.anggota.join(","), nowMs).changes;
  }
  if (baru) logger.info({ baru }, "kawanan: sinyal baru");
  return baru;
}

/** Tiap 5 mnt: simulasikan semua gaya untuk sinyal yang belum selesai (lilin 30 dtk, ≤ 6 j + 1 j tunggu). */
export async function kawananNilaiTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().kawananDompet;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const sinyal = db.prepare("SELECT * FROM kawanan_sinyal WHERE selesai = 0 AND ts <= ? ORDER BY ts LIMIT ?").all(nowMs - 5 * 60_000, cfg.maksNilaiPerTick) as Array<{ id: number; token: string; chain: string; ts: number; harga: number | null }>;
  let n = 0;
  for (const s of sinyal) {
    let lil: Lilin[] = [];
    try { lil = await fetchKlineOpenRentang(s.chain as Chain, s.token, "30s", s.ts - 60_000, Math.min(nowMs, s.ts + (cfg.aturan.batasJam + 1) * 3_600_000), 0); } catch (err) { logger.warn({ err: String(err) }, "kawanan: lilin gagal"); continue; }
    if (!lil.length) continue;
    const hargaSinyal = s.harga ?? lil.find((c) => c.ts * 1000 >= s.ts)?.open ?? lil[0]!.open;
    let semuaSelesai = true;
    for (const g of GAYA) {
      const h = simulasi(lil, s.ts, hargaSinyal, g.pb, cfg.aturan, nowMs);
      db.prepare(`INSERT INTO kawanan_hasil (sinyal_id, gaya, masuk, harga_masuk, ts_masuk, hasil_x, alasan, selesai, dinilai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(sinyal_id, gaya) DO UPDATE SET masuk=excluded.masuk, harga_masuk=excluded.harga_masuk, ts_masuk=excluded.ts_masuk, hasil_x=excluded.hasil_x, alasan=excluded.alasan, selesai=excluded.selesai, dinilai=excluded.dinilai`)
        .run(s.id, g.nama, h.masuk ? 1 : 0, h.hargaMasuk, h.tsMasuk, h.hasilX, h.alasan, h.selesai ? 1 : 0, nowMs);
      if (!h.selesai) semuaSelesai = false;
    }
    if (semuaSelesai) db.prepare("UPDATE kawanan_sinyal SET selesai = 1 WHERE id = ?").run(s.id);
    n++;
    await new Promise((r) => setTimeout(r, 700));
  }
  return n;
}

/** /kawanan → hasil per gaya masuk (modal kertas uji kertas per posisi). */
export function ringkasKawanan(): string {
  const db = getDb();
  const modal = getConfig().ujiKertas.modalUsd;
  const nS = (db.prepare("SELECT COUNT(*) n FROM kawanan_sinyal").get() as { n: number }).n;
  const baris = [`🐺 KAWANAN dompet bagus (≥${getConfig().kawananDompet.minDompet} wallet ≤${getConfig().kawananDompet.jendelaMnt} mnt) — ${nS} sinyal · $${modal}/posisi · exit sendiri (SL −20, TP1 +40 jual 50 %, trailing −25, 6 j), biaya 2,5 %`];
  for (const g of GAYA) {
    const r = db.prepare("SELECT hasil_x x, selesai s FROM kawanan_hasil WHERE gaya = ? AND masuk = 1 AND hasil_x IS NOT NULL").all(g.nama) as Array<{ x: number; s: number }>;
    const tidak = (db.prepare("SELECT COUNT(*) n FROM kawanan_hasil WHERE gaya = ? AND masuk = 0 AND selesai = 1").get(g.nama) as { n: number }).n;
    if (!r.length) { baris.push(`• ${g.nama}: belum ada posisi${tidak ? ` (${tidak} tanpa pullback)` : ""}`); continue; }
    const pnl = r.reduce((p, c) => p + (c.x - 1) * modal, 0);
    const menang = r.filter((c) => c.x > 1).length;
    baris.push(`• ${g.nama}: n=${r.length} (selesai ${r.filter((c) => c.s).length}${tidak ? `, ${tidak} tanpa pullback` : ""}) · PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} · rata-rata ${(((r.reduce((p, c) => p + c.x, 0) / r.length) - 1) * 100).toFixed(1)}% · menang ${Math.round((menang / r.length) * 100)}%`);
  }
  void kvGetJson;
  return baris.join("\n");
}
