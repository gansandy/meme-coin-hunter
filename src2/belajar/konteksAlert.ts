// KONTEKS SAAT ALERT (user 12 Sep 2026): "token turun → banyak jual tapi dibeli banyak address lain → harga flat tertahan →
// KOL masuk saat harga masih rendah = sinyal entry bagus". Diukur 14 hari pada 270 alert trader inti yang punya riwayat 6 jam:
//   • KOL beli saat harga ≥30 % di bawah puncak 6 jam → 79 % naik ≥1,8× dalam 24 jam, 71 % ≥2×, rata puncak 4,4×
//   • KOL beli dekat puncak (≤10 % di bawah)           → 52 % / 47 %, rata 3,3×
// Absorpsi & flat baru bisa dinilai pada 42 alert (butuh mikro 1 mnt) — belum cukup bukti, jadi dicatat sebagai keterangan.
// Fungsi ini DB saja (token_snapshots 15 mnt + mikro_token bila ada), dipanggil saat alert F4 untuk label kartu & kv
// konteks_posisi_<id> supaya bisa dievaluasi ke depan (posisi × konteks → hasil).
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";

export interface KonteksDip {
  adaKonteks: boolean;
  puncak6j: number | null;
  drawdownPct: number | null;      // % di bawah puncak 6 jam saat alert (positif = di bawah)
  absorpsi: boolean | null;        // 60 mnt terakhir (mikro): net beli ≥ 0,9× jual dengan ≥10 tx jual & pembeli unik ≥ penjual unik
  flat: boolean | null;            // 45 mnt terakhir: rentang harga ≤ 15 %
  holderNaik: boolean | null;      // holder 6 jam terakhir tidak turun
  kelas: "dip" | "dip-tengah" | "dekat-puncak" | "tanpa-riwayat";
  label: string;
}

export function konteksDip(tokenId: number, harga: number, ts = Date.now(), db: Database.Database = getDb()): KonteksDip {
  const snap = db.prepare("SELECT ts, price_usd h, holder_count hc FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, ts - 6 * 3600e3, ts) as Array<{ ts: number; h: number; hc: number | null }>;
  if (snap.length < 4 || !(harga > 0)) return { adaKonteks: false, puncak6j: null, drawdownPct: null, absorpsi: null, flat: null, holderNaik: null, kelas: "tanpa-riwayat", label: "tanpa riwayat 6 jam (token baru / belum dipantau)" };
  const puncak6j = Math.max(...snap.map((s) => s.h));
  const drawdownPct = Math.round((1 - harga / puncak6j) * 100);
  const hc0 = snap.find((s) => s.hc)?.hc ?? null, hc1 = [...snap].reverse().find((s) => s.hc)?.hc ?? null;
  const holderNaik = hc0 && hc1 ? hc1 >= hc0 : null;
  const seg = snap.filter((s) => s.ts >= ts - 45 * 60e3);
  const flat = seg.length >= 2 ? Math.max(...seg.map((s) => s.h)) / Math.min(...seg.map((s) => s.h)) - 1 <= 0.15 : null;
  let absorpsi: boolean | null = null;
  const mk = db.prepare("SELECT beli_usd, jual_usd, n_jual, pembeli_unik, penjual_unik FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ?").all(tokenId, ts - 60 * 60e3, ts) as Array<{ beli_usd: number | null; jual_usd: number | null; n_jual: number | null; pembeli_unik: number | null; penjual_unik: number | null }>;
  if (mk.length >= 10) {
    const beli = mk.reduce((a, r) => a + (r.beli_usd ?? 0), 0), jual = mk.reduce((a, r) => a + (r.jual_usd ?? 0), 0), nj = mk.reduce((a, r) => a + (r.n_jual ?? 0), 0);
    const pu = mk.reduce((a, r) => a + (r.pembeli_unik ?? 0), 0), sj = mk.reduce((a, r) => a + (r.penjual_unik ?? 0), 0);
    absorpsi = nj >= 10 && beli >= jual * 0.9 && pu >= sj;
  }
  const kelas: KonteksDip["kelas"] = drawdownPct >= 30 ? "dip" : drawdownPct >= 10 ? "dip-tengah" : "dekat-puncak";
  const ket = [absorpsi === true ? "diserap" : absorpsi === false ? "tidak diserap" : null, flat === true ? "flat" : null, holderNaik === false ? "holder turun" : null].filter(Boolean).join(", ");
  const label = kelas === "dip" ? `DIP −${drawdownPct}% dari puncak 6 jam${ket ? ` (${ket})` : ""} — historis 71 % ≥2×`
    : kelas === "dip-tengah" ? `−${drawdownPct}% dari puncak 6 jam${ket ? ` (${ket})` : ""}`
    : `dekat puncak 6 jam (−${Math.max(0, drawdownPct)}%)${ket ? ` (${ket})` : ""} — historis 47 % ≥2×`;
  return { adaKonteks: true, puncak6j, drawdownPct, absorpsi, flat, holderNaik, kelas, label };
}
