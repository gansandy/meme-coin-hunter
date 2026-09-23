// TOPIK 🏆 TOP TIER TRADER (23 Sep 2026, pemilik: "trader inti dan bagus kemenangannya dimasukkan ke sini semua call-nya").
// Setiap BELI PERTAMA (per trader × chain × token) dari trader top tier di copyfomo / fomoleaderboardfeed / degentape
// (semuanya sudah masuk buku_call) → saringan pertama yang sama dengan Conviction → kartu ke topik topTier.
// Top tier = kv trader_inti ∪ config conviction.kolBagus ∪ config topTier.tambahan ∪ rapor KOL berlabel "bagus".
// Token yang ditolak saringan tidak dikirim (hanya dihitung, sama seperti Conviction).
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { saring, labelPendek, type HasilSaringan } from "./conviction.js";
import { bacaRaporKol } from "./kolRapor.js";
import { logger } from "../util/logger.js";
import { ambilPosisi, teksPosisi, ukuranBeliUsd } from "./posisiKol.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);

/** Daftar top tier (huruf kecil) beserta alasan masuknya. */
export function daftarTopTier(): Map<string, string> {
  const cfg = getConfig();
  const m = new Map<string, string>();
  for (const h of kvGetJson<string[]>("trader_inti", [])) m.set(h.toLowerCase(), "trader inti");
  for (const h of cfg.conviction.kolBagus) m.set(h.toLowerCase(), "KOL terbukti (backtest)");
  for (const h of cfg.topTier.tambahan) m.set(h.toLowerCase(), "pilihan pemilik");
  if (cfg.topTier.pakaiRaporBagus) for (const [h, r] of Object.entries(bacaRaporKol())) if (r.label === "bagus" && !m.has(h)) m.set(h, "rapor ⭐bagus");
  for (const h of cfg.topTier.keluarkan) m.delete(h.toLowerCase());
  return m;
}

interface Baris { id: number; sumber: string; msg_id: number | null; caller: string; chain: string; ca: string; pada: number; mc_teks: number | null; teks: string | null }

export async function topTierTick(nowMs = Date.now()): Promise<{ baru: number; kartu: number; ditolak: number }> {
  const cfg = getConfig().topTier;
  const out = { baru: 0, kartu: 0, ditolak: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const kursor = Number(kvGet("toptier_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("toptier_kursor", String((db.prepare("SELECT MAX(id) m FROM buku_call").get() as { m: number | null }).m ?? 0)); return out; }
  const rows = db.prepare(
    `SELECT id, sumber, msg_id, caller, chain, ca, pada, mc_teks, teks FROM buku_call
     WHERE id > ? AND aksi = 'buy' AND chain IS NOT NULL AND sumber IN ('copyfomo','fomoleaderboardfeed','degentape') ORDER BY id LIMIT 2000`,
  ).all(kursor) as Baris[];
  if (!rows.length) return out;
  kvSet("toptier_kursor", String(rows[rows.length - 1]!.id));
  const top = daftarTopTier();
  const rapor = bacaRaporKol();
  const jam = kvGetJson<number[]>("toptier_kirim_jam", []).filter((t) => nowMs - t < 3_600_000);
  const lebihAwal = db.prepare("SELECT 1 FROM buku_call WHERE ca = ? AND chain = ? AND lower(caller) = ? AND aksi = 'buy' AND pada < ? LIMIT 1");
  for (const r of rows) {
    const h = r.caller.toLowerCase();
    if (!top.has(h) || !cfg.chains.includes(r.chain) || nowMs - r.pada > 30 * 60_000) continue;
    const kunci = `toptier_${h}|${r.chain}|${r.ca}`;
    if (kvGet(kunci)) continue;                                       // sudah dikirim (feed lain untuk transaksi yang sama)
    if (lebihAwal.get(r.ca, r.chain, h, r.pada - 120_000)) { kvSet(kunci, "lama"); continue; } // bukan beli pertama
    kvSet(kunci, String(nowMs));
    out.baru++;
    if (jam.length >= cfg.maksKartuPerJam) continue;
    let s: HasilSaringan | null = null;
    if (cfg.saringan) {
      try { s = await saring(r.chain, r.ca, nowMs); } catch (err) { logger.warn({ err: String(err) }, "top tier: saringan gagal"); }
      if (s && !s.lolos) { out.ditolak++; const k = `toptier_tolak_${new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10)}`; kvSet(k, String(Number(kvGet(k) ?? 0) + 1)); continue; }
    }
    // Posisi KOL di token ini (3 hari, semua feed, dedup): jumlah beli, $, perkiraan untung/rugi vs MC sekarang.
    const posisi = ambilPosisi(db, r.chain, r.ca, nowMs - 3 * 86_400_000);
    const mcKini = s?.mcap ?? r.mc_teks;
    const lain = [...posisi.values()].filter((p) => p.handle.toLowerCase() !== h && (p.nBeli > 0 || p.resmi)).sort((a, b) => b.usdBeli - a.usdBeli).slice(0, 6);
    const thesis = (db.prepare("SELECT caller, teks FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'thesis' ORDER BY pada DESC LIMIT 3").all(r.ca, r.chain) as Array<{ caller: string; teks: string | null }>)
      .map((t) => ({ caller: t.caller, teks: (t.teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap)/.test(l))[0] ?? "" }))
      .filter((t) => t.teks);
    const usdBeli = ukuranBeliUsd(db, r.sumber, r.msg_id, r.teks);
    const sym = (r.teks ?? "").match(/\$([A-Za-z0-9_.\-]{1,20})/)?.[1] ?? s?.symbol ?? "?";
    const baris = [
      `🏆 <b>TOP TIER · $${esc(sym)}</b> · ${r.chain.toUpperCase()} · MC ${k$(s?.mcap ?? r.mc_teks)}${s?.umurMenit != null ? ` · umur ${s.umurMenit < 120 ? `${Math.round(s.umurMenit)} mnt` : `${(s.umurMenit / 60).toFixed(1)} j`}` : ""}${s?.newPair ? " · NEW PAIR" : ""}`,
      `🟢 <b>${esc(r.caller)}</b>${labelPendek(rapor[h])} beli pertama${usdBeli !== null ? ` <b>${Math.round(usdBeli).toLocaleString("en-US")}</b>` : ""}${r.mc_teks ? ` di MC ${k$(r.mc_teks)}` : ""} · ${top.get(h)} · via ${r.sumber}`,
      s ? `✅ lolos saringan${s.label.length ? ` · ${s.label.join(" · ")}` : ""}` : "❔ saringan tidak dijalankan",
    ];
    if (lain.length) { baris.push("<b>KOL lain di token ini (3 hari):</b>"); for (const p of lain) baris.push(`• ${esc(p.handle)}${labelPendek(rapor[p.handle.toLowerCase()])}: ${teksPosisi(p, mcKini, nowMs)}`); }
    if (thesis.length) baris.push(`📝 thesis: ${thesis.map((t) => `${esc(t.caller)}: "${esc(t.teks.slice(0, 90))}"`).join(" | ")}`);
    baris.push(`<code>${r.ca}</code>`);
    notifyPipa("topTier", denganTautan(r.chain, r.ca, baris.join("\n")));
    jam.push(nowMs); out.kartu++;
  }
  kvSetJson("toptier_kirim_jam", jam);
  if (out.baru) logger.info(out, "top tier");
  return out;
}
