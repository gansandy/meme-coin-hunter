// 🧪 TEST TRADER INTI (7 Okt 2026, boss: "buatkan khusus kategori test trader inti seperti trader inti yang sekarang. Jika ada pendukung
// yang juga beli ditulis juga"). Calon trader inti dari leaderboard Fomo (daftar kv `trader_uji`, bawaan config traderUji.handle) dipantau
// SEPERTI trader inti: beli pertama mereka per token → kartu 🧪 sendiri (topik `ujiInti`, tab "Test Inti", jenis kartu `test_inti`), dan
// kartu itu menulis PENDUKUNG = trader lain yang juga membeli token yang sama (★ trader inti, 🧪 calon lain, wallet bagus/pilihan boss).
// Pendukung yang bergabung SESUDAH kartu → kartu susulan "➕ PENDUKUNG" (maks 1/10 mnt per token, ≤ 2 jam sejak beli pertama).
// Hanya DB (kol_alert, dompet_beli_alpha, tokens) — TANPA GMGN, tanpa DexScreener. Hasil tiap kartu diukur otomatis di tab Performa
// (jenis `test_inti`): bahan menaikkan calon jadi trader inti sungguhan (aturan: ≥ 15 sinyal, ≥ 30 % ≥ 2×, bukan karena 1–2 pemenang).
// 🧪² TEST TRADER INTI 2 (8 Okt 2026, boss): grup kedua dengan mesin yang sama — trader Fomo > 18rb follower (kv `trader_uji2`, wallet resmi
// dari kartu copyfomo di kv `trader_uji2_wallet`), kv berawalan trader_uji2_*, judul "TEST TRADER INTI 2", jenis kartu test_inti2.
import type Database from "better-sqlite3";
import { getConfig, type Config } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { logger } from "../util/logger.js";

const MNT = 60_000, JAM = 3_600_000;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (x: number | null | undefined): string => (x == null || !Number.isFinite(x) || x <= 0 ? "?" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`);
const jamWib = (t: number): string => new Date(t + 7 * JAM).toISOString().slice(11, 16).replace(":", ".");

export interface BeliUji { id: number; pada: number; handle: string; chain: string; ca: string; simbol: string | null; usd: number | null; mc: number | null; mcAlert?: number | null }

/** MC alert copyfomo kadang salah (8 Okt 2026: MONTY $2,58M padahal ±$56rb, CA benar). Suplai tersirat = mcap ÷ harga harus sama untuk alert lain pada CA yang sama;
 *  bila beda > 3× dari median suplai alert lain → MC dihitung ulang dari harga alert × suplai median itu. FUNGSI MURNI. */
export function koreksiMcAlert(harga: number | null, mc: number | null, lain: Array<{ harga: number | null; mc: number | null }>): { mc: number | null; dikoreksi: boolean } {
  if (!harga || !mc || !(harga > 0) || !(mc > 0)) return { mc, dikoreksi: false };
  const sup = lain.filter((x) => x.harga && x.mc && x.harga > 0 && x.mc > 0).map((x) => x.mc! / x.harga!).sort((a, b) => a - b);
  if (!sup.length) return { mc, dikoreksi: false };
  const med = sup[Math.floor(sup.length / 2)]!;
  const rasio = mc / harga / med;
  return rasio > 3 || rasio < 1 / 3 ? { mc: harga * med, dikoreksi: true } : { mc, dikoreksi: false };
}
export interface Pendukung { nama: string; jenis: "inti" | "uji" | "wallet" | "lain"; pada: number; usd: number | null; mc: number | null }

/** Grup uji: 1 = 🧪 TEST TRADER INTI (7 Okt), 2 = 🧪² TEST TRADER INTI 2 (8 Okt). */
export type GrupUji = 1 | 2;
const KV: Record<GrupUji, string> = { 1: "trader_uji", 2: "trader_uji2" };
const JUDUL: Record<GrupUji, string> = { 1: "🧪 <b>TEST TRADER INTI", 2: "🧪² <b>TEST TRADER INTI 2" };
const cfgGrup = (g: GrupUji): Config["traderUji"] => (g === 1 ? getConfig().traderUji : getConfig().traderUji2);

/** Daftar calon (huruf kecil): kv trader_uji / trader_uji2 (bila ada) atau config traderUji(2).handle. */
export function daftarUji(grup: GrupUji = 1): Set<string> {
  const kv = kvGetJson<string[] | null>(KV[grup], null);
  return new Set((kv ?? cfgGrup(grup).handle).map((h) => String(h).replace(/^@/, "").toLowerCase()));
}

/** FUNGSI MURNI: kartu 🧪 (HTML Telegram). */
export function susunKartuUji(b: BeliUji, pendukung: Pendukung[], now: number, susulan = false, grup: GrupUji = 1): string {
  const ikon = (p: Pendukung) => (p.jenis === "inti" ? "★" : p.jenis === "uji" ? "🧪" : p.jenis === "wallet" ? "⭐" : "•");
  const baris = pendukung.slice(0, 8).map((p) => `${ikon(p)} ${esc(p.nama)} ${jamWib(p.pada)} ${usd(p.usd)}${p.mc ? ` @MC ${usd(p.mc)}` : ""}`);
  const nInti = pendukung.filter((p) => p.jenis === "inti").length;
  return [
    susulan ? `➕ <b>PENDUKUNG · ${grup === 2 ? "TEST TRADER INTI 2" : "TEST TRADER INTI"} · $${esc(String(b.simbol ?? "?").toUpperCase())}</b> · ${esc(b.chain.toUpperCase())}` : `${JUDUL[grup]} · $${esc(String(b.simbol ?? "?").toUpperCase())}</b> · ${esc(b.chain.toUpperCase())}${b.mc ? ` · MC ${usd(b.mc)}` : ""}`,
    `<b>${esc(b.handle)}</b> ${grup === 2 ? "🧪²" : "🧪"} membeli ${usd(b.usd)}${b.mc ? ` di MC ${usd(b.mc)}` : ""}${b.mcAlert ? ` <i>(alert menulis ${usd(b.mcAlert)} — keliru, dikoreksi dari harga)</i>` : ""} · ${jamWib(b.pada)} WIB (${Math.max(0, Math.round((now - b.pada) / MNT))} mnt lalu)`,
    pendukung.length ? `🤝 <b>Pendukung (${pendukung.length}${nInti ? `, ${nInti} trader inti ★` : ""}):</b>\n${baris.join("\n")}${pendukung.length > 8 ? `\n… +${pendukung.length - 8} lagi` : ""}` : "🤝 Pendukung: belum ada trader lain yang membeli token ini",
    `<code>${b.ca}</code>`,
    grup === 2 ? "<i>🧪² trader Fomo > 18rb follower — masih diuji, hasilnya diukur di tab Performa. DATA, bukan saran beli.</i>" : "<i>🧪 calon trader inti — masih diuji, hasilnya diukur di tab Performa. DATA, bukan saran beli.</i>",
  ].join("\n");
}

/** Pendukung = pembeli LAIN token yang sama dalam 24 jam sebelum `sampai` (kol_alert + dompet_beli_alpha), tanpa duplikat. */
export function cariPendukung(db: Database.Database, chain: string, ca: string, sendiri: string, sampai: number, inti: Set<string>, uji: Set<string>): Pendukung[] {
  const out = new Map<string, Pendukung>();
  const rows = db.prepare("SELECT handle, MIN(pada) pada, SUM(size_usd) usd, MIN(mcap_usd) mc FROM kol_alert WHERE ca = ? AND arah IN ('beli','buy') AND pada > ? AND pada <= ? GROUP BY lower(handle) ORDER BY pada")
    .all(ca, sampai - 24 * JAM, sampai) as Array<{ handle: string; pada: number; usd: number | null; mc: number | null }>;
  for (const r of rows) {
    const h = r.handle.toLowerCase();
    if (h === sendiri.toLowerCase()) continue;
    out.set("h:" + h, { nama: r.handle, jenis: inti.has(h) ? "inti" : uji.has(h) ? "uji" : "lain", pada: r.pada, usd: r.usd, mc: r.mc });
  }
  try {
    const ws = db.prepare("SELECT wallet, ts, usd, kelas FROM dompet_beli_alpha WHERE chain = ? AND ca = ? AND ts > ? AND ts <= ? ORDER BY ts").all(chain, ca, sampai - 24 * JAM, sampai) as Array<{ wallet: string; ts: number; usd: number | null; kelas: string | null }>;
    for (const w of ws) out.set("w:" + w.wallet, { nama: `${w.kelas ?? "wallet"} ${w.wallet.slice(0, 4)}…${w.wallet.slice(-4)}`, jenis: "wallet", pada: w.ts, usd: w.usd, mc: null });
  } catch { /* tabel opsional */ }
  const urut = { inti: 0, wallet: 1, uji: 2, lain: 3 };
  return [...out.values()].sort((a, b) => urut[a.jenis] - urut[b.jenis] || a.pada - b.pada);
}

/** Job `trader-uji` / `trader-uji2` (60 dtk). Kartu ke notifyPipa(topik); topik grup 2 belum dipasang → topik ujiInti. */
export function traderUjiTick(now = Date.now(), db: Database.Database = getDb(), grup: GrupUji = 1): { kartu: number; susulan: number } {
  const cfg = cfgGrup(grup);
  const out = { kartu: 0, susulan: 0 };
  if (!cfg.aktif) return out;
  const p0 = KV[grup]; // awalan kv: trader_uji / trader_uji2
  const thread = (getConfig().telegram.grupPipa.topik as Record<string, number>)[cfg.topik] ?? 0;
  const topik = grup === 2 && !thread ? "ujiInti" : cfg.topik;
  const sendiri = daftarUji(grup);
  const uji = new Set([...daftarUji(1), ...daftarUji(2)]); // pendukung 🧪 = calon dari kedua grup
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const kursorAda = kvGet(`${p0}_kursor`);
  if (kursorAda === null) { kvSet(`${p0}_kursor`, String((db.prepare("SELECT MAX(id) m FROM kol_alert").get() as { m: number | null }).m ?? 0)); return out; }
  const kursor = Number(kursorAda);
  const baru = db.prepare("SELECT id, pada, handle, chain, ca, symbol, size_usd, mcap_usd, harga FROM kol_alert WHERE id > ? AND arah IN ('beli','buy') AND ca IS NOT NULL AND chain IS NOT NULL ORDER BY id LIMIT 500").all(kursor) as Array<{ id: number; pada: number; handle: string; chain: string; ca: string; symbol: string | null; size_usd: number | null; mcap_usd: number | null; harga: number | null }>;
  let maks = kursor;
  const jam = kvGetJson<number[]>(`${p0}_jam`, []).filter((t) => now - t < JAM);
  const status = kvGetJson<Record<string, { pertama: number; n: number; kirim: number; handle: string; simbol: string | null; usd: number | null; mc: number | null; chain: string; ca: string; pada: number }>>(`${p0}_token`, {});
  for (const r of baru) {
    maks = Math.max(maks, r.id);
    if (!sendiri.has(r.handle.toLowerCase()) || now - r.pada > 30 * MNT) continue;
    const kunci = `${r.chain}|${r.chain === "solana" ? r.ca : r.ca.toLowerCase()}`;
    if (status[kunci]) continue; // kartu pertama per token (calon lain yang membeli token ini jadi pendukung di kartu susulan)
    if (jam.length >= cfg.maksKartuPerJam) continue;
    const lain = db.prepare("SELECT harga, mcap_usd mc FROM kol_alert WHERE ca = ? AND id <> ? AND arah IN ('beli','buy') AND harga > 0 AND mcap_usd > 0 LIMIT 20").all(r.ca, r.id) as Array<{ harga: number | null; mc: number | null }>;
    const kor = koreksiMcAlert(r.harga, r.mcap_usd, lain);
    const b: BeliUji = { id: r.id, pada: r.pada, handle: r.handle, chain: r.chain, ca: r.ca, simbol: r.symbol, usd: r.size_usd, mc: kor.mc, mcAlert: kor.dikoreksi ? r.mcap_usd : null };
    const p = cariPendukung(db, r.chain, r.ca, r.handle, r.pada + 1, inti, uji);
    notifyPipa(topik, denganTautan(r.chain, r.ca, susunKartuUji(b, p, now, false, grup)));
    status[kunci] = { pertama: r.pada, n: p.length, kirim: now, handle: r.handle, simbol: r.symbol, usd: r.size_usd, mc: kor.mc, chain: r.chain, ca: r.ca, pada: r.pada };
    jam.push(now); out.kartu++;
  }
  // susulan: pendukung baru bergabung ≤ 2 jam sejak beli pertama, jeda ≥ 10 mnt per token
  for (const [k, s] of Object.entries(status)) {
    if (now - s.pertama > 2 * JAM) { if (now - s.pertama > 26 * JAM) delete status[k]; continue; }
    if (now - s.kirim < 10 * MNT || jam.length >= cfg.maksKartuPerJam) continue;
    const p = cariPendukung(db, s.chain, s.ca, s.handle, now, inti, uji);
    if (p.length > s.n) {
      const b: BeliUji = { id: 0, pada: s.pertama, handle: s.handle, chain: s.chain, ca: s.ca, simbol: s.simbol, usd: s.usd, mc: s.mc };
      notifyPipa(topik, denganTautan(s.chain, s.ca, susunKartuUji(b, p, now, true, grup)));
      s.n = p.length; s.kirim = now; jam.push(now); out.susulan++;
    }
  }
  kvSet(`${p0}_kursor`, String(maks));
  kvSetJson(`${p0}_jam`, jam);
  kvSetJson(`${p0}_token`, status);
  if (out.kartu || out.susulan) logger.info(out, grup === 2 ? "trader uji 2" : "trader uji");
  return out;
}
