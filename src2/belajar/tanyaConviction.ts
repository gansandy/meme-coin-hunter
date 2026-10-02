// TANYA STATUS DI GRUP CONVICTION (26 Sep 2026, pemilik: "Di group conviction aku juga bisa tanya. Misal quanta ini statusnya gimana?
// Convictionnya siapa saja yang hold"). Pesan biasa di grup pipa yang menyebut token (balas kartu, CA, $TICKER, atau nama token yang
// pernah dapat kartu conviction 7 hari) + kata tanya → jawaban status: MC sekarang vs kartu pertama, KOL yang MASIH HOLD / SEBAGIAN /
// SUDAH KELUAR (saldo on-chain bila dompet dikenal, selain itu dari jual teramati), aktivitas terakhir. Juga /status <ticker|CA>.
// Nama sama (pemilik: "jangan terjebak"): ticker yang cocok ke >1 CA → dipilih yang terakhir berkartu, sisanya disebut di jawaban.
// 3 Okt 2026 (temuan peninjau): tanpa jual teramati & tanpa saldo on-chain = "❔ status tak terbaca" (bukan MASIH HOLD); KELUAR hanya bila
// terbukti (saldo on-chain 0, posisi resmi Fomo $0, alert "bag sold all of it") — jual $ ≥ 90 % beli BUKAN bukti keluar (bisa jual sebagian
// di harga lebih tinggi); tanda tiap KOL = vonis kualitas per chain (penilaiWalletTelegram.vonisHandle), bukan daftar backtest lama.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { caDariTeks, saring, statusJualToken } from "./conviction.js";
import { handleKeRoster, labelVonis, muatKonteks, vonisHandle } from "./penilaiWalletTelegram.js";
import { ambilPosisi, teksPosisi, type PosisiKol } from "./posisiKol.js";
import { sisaBagOnchain, teksSisaOnchain, type SisaOnchain } from "./sisaBagOnchain.js";
import { denganTautan } from "../pipa/kartu.js";

export interface TokenDitanya { chain: string; ca: string; sym: string | null; lain: Array<{ chain: string; ca: string }> }

const RE_TANYA = /\?|\b(status|gimana|bagaimana|gmn|siapa|hold|holding|pegang|masih|udah|sudah|jual|keluar|cek|update|kabar)\b/i;
const KATA_UMUM = new Set(["ini", "itu", "yang", "saja", "aja", "juga", "dan", "apa", "ada", "kok", "dong", "sih", "nya", "dia", "kita", "aku", "saya", "kamu", "mau", "bisa", "tanya",
  "statusnya", "convictionnya", "conviction", "token", "coin", "koin", "misal", "sama", "the", "this", "who", "what", "how", "now", "sekarang", "lagi", "belum", "berapa", "kapan", "kenapa"]);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : `${Math.round(v)}`);
const jamWib = (ms: number) => { const d = new Date(ms + 7 * 3_600_000); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

/** FUNGSI MURNI: apakah teks berbentuk pertanyaan status. */
export function adaKataTanya(teks: string): boolean { return RE_TANYA.test(teks); }

/** FUNGSI MURNI: kata kandidat ticker dari teks ($TICKER diutamakan; kata biasa 2–15 huruf/angka). */
export function kataTicker(teks: string): { dolar: string[]; kata: string[] } {
  const dolar = [...teks.matchAll(/\$([A-Za-z0-9_.\-]{1,20})/g)].map((m) => m[1]!.toLowerCase());
  const kata = [...teks.matchAll(/[A-Za-z0-9_.\-/]{2,15}/g)].map((m) => m[0].toLowerCase());
  return { dolar, kata };
}

/** Kartu conviction 7 hari: simbol(lower) → daftar {chain, ca, pada} terbaru dulu. */
function simbolBerkartu(db: Database.Database, nowMs: number): Map<string, Array<{ chain: string; ca: string; pada: number }>> {
  const out = new Map<string, Array<{ chain: string; ca: string; pada: number }>>();
  const rows = db.prepare("SELECT chain, ca, pada, teks FROM buku_call WHERE sumber = 'conviction' AND pada >= ? ORDER BY pada DESC").all(nowMs - 7 * 86_400_000) as Array<{ chain: string; ca: string; pada: number; teks: string | null }>;
  for (const r of rows) {
    const sym = (r.teks ?? "").match(/(?:CONVICTION|TRADER) · \$([^<\s]+)/)?.[1]?.toLowerCase();
    if (!sym) continue;
    const l = out.get(sym) ?? [];
    if (!l.some((x) => x.ca === r.ca)) l.push({ chain: r.chain, ca: r.ca, pada: r.pada });
    out.set(sym, l);
  }
  return out;
}

/** Simbol dari alert KOL 7 hari (dipakai hanya untuk $TICKER / kata yang tidak pernah berkartu). */
function simbolAlert(db: Database.Database, sym: string, nowMs: number): Array<{ chain: string; ca: string; pada: number }> {
  return (db.prepare("SELECT chain, ca, MAX(pada) pada FROM kol_alert WHERE pada >= ? AND symbol = ? COLLATE NOCASE AND ca IS NOT NULL AND chain IS NOT NULL GROUP BY chain, ca ORDER BY pada DESC")
    .all(nowMs - 7 * 86_400_000, sym) as Array<{ chain: string; ca: string; pada: number }>);
}

function chainDariCa(db: Database.Database, ca: string): string | null {
  const r = db.prepare("SELECT chain FROM kol_alert WHERE ca = ? AND chain IS NOT NULL ORDER BY pada DESC LIMIT 1").get(ca) as { chain: string } | undefined;
  if (r) return r.chain;
  const b = db.prepare("SELECT chain FROM buku_call WHERE ca = ? AND chain IS NOT NULL ORDER BY pada DESC LIMIT 1").get(ca) as { chain: string } | undefined;
  return b?.chain ?? (ca.startsWith("0x") ? null : "solana");
}

/**
 * Token yang ditanya: CA di pesan → CA di pesan yang dibalas → $TICKER → kata = simbol berkartu 7 hari.
 * `wajibTanya` false untuk /status (perintah eksplisit).
 */
export function cariTokenDitanya(teks: string, teksBalasan: string, nowMs = Date.now(), wajibTanya = true): TokenDitanya | null {
  if (wajibTanya && !adaKataTanya(teks)) return null;
  const db = getDb();
  for (const sumber of [teks, teksBalasan]) {
    const ca = caDariTeks(sumber);
    if (ca) { const chain = chainDariCa(db, ca); if (chain) return { chain, ca, sym: sumber.match(/\$([A-Za-z0-9_.\-/]{1,20})/)?.[1] ?? null, lain: [] }; }
  }
  const { dolar, kata } = kataTicker(teks);
  const berkartu = simbolBerkartu(db, nowMs);
  const pilih = (sym: string, l: Array<{ chain: string; ca: string }>): TokenDitanya => ({ chain: l[0]!.chain, ca: l[0]!.ca, sym: sym.toUpperCase(), lain: l.slice(1).map((x) => ({ chain: x.chain, ca: x.ca })) });
  for (const s of dolar) { const l = berkartu.get(s) ?? simbolAlert(db, s, nowMs); if (l.length) return pilih(s, l); }
  for (const s of kata) { const l = berkartu.get(s); if (l?.length) return pilih(s, l); }
  // kata biasa yang tidak pernah berkartu (mis. "quanta") → simbol alert KOL 7 hari; kata umum dilewati
  for (const s of kata) {
    if (s.length < 3 || KATA_UMUM.has(s) || RE_TANYA.test(s)) continue;
    const l = simbolAlert(db, s, nowMs);
    if (l.length) return pilih(s, l);
  }
  return null;
}

/** FUNGSI MURNI: golongan KOL — on-chain diutamakan, lalu posisi resmi Fomo, lalu jual teramati. `keluarTerbukti` = alert jual habis
 *  ("bag sold all of it", conviction.statusJualToken). Tanpa bukti apa pun = "taktahu" (BUKAN hold); jual tanpa bukti habis = "sebagian". */
export function golonganKol(p: PosisiKol, oc: SisaOnchain | null, nowMs = Date.now(), keluarTerbukti = false): "hold" | "sebagian" | "keluar" | "taktahu" {
  if (oc) { if (oc.token <= 0) return "keluar"; if (oc.pctDariBeli !== null && oc.pctDariBeli < 0.5) return "sebagian"; return "hold"; }
  // angka resmi Fomo (leaderboard ≤ 24 j): posisi $0 = keluar; masih ada posisi tetapi pernah jual = sebagian
  if (p.resmi && p.resmi.posisiUsd !== null && nowMs - p.resmi.pada < 24 * 3_600_000) return p.resmi.posisiUsd <= 1 ? "keluar" : p.nJual ? "sebagian" : "hold";
  if (keluarTerbukti) return "keluar";
  return p.nJual ? "sebagian" : "taktahu";
}

export async function jawabStatus(t: TokenDitanya, nowMs = Date.now()): Promise<string> {
  const db = getDb();
  const cfg = getConfig().conviction;
  const s = await Promise.race([saring(t.chain, t.ca, nowMs), new Promise<null>((r) => setTimeout(() => r(null), 15_000))]).catch(() => null);
  const sym = s?.symbol ?? t.sym ?? "?";
  const mc = s?.mcap ?? null;
  const kartu = db.prepare("SELECT pada, mc_teks FROM buku_call WHERE sumber = 'conviction' AND ca = ? ORDER BY pada").all(t.ca) as Array<{ pada: number; mc_teks: number | null }>;
  const baris: string[] = [`📊 <b>STATUS $${esc(sym)}</b> · ${t.chain.toUpperCase()} · MC sekarang ${k$(mc)}${s ? (s.lolos ? " · ✅ saringan lolos" : ` · ⛔ saringan: ${esc(s.alasan.join(", "))}`) : " · (GMGN tak menjawab)"}`];
  if (kartu.length) {
    const k0 = kartu[0]!, kN = kartu[kartu.length - 1]!;
    const pct = k0.mc_teks && mc ? ` → ${mc >= k0.mc_teks ? "+" : ""}${((mc / k0.mc_teks - 1) * 100).toFixed(0)}%` : "";
    baris.push(`💎 kartu conviction ${kartu.length}× · pertama ${jamWib(k0.pada)} WIB di MC ${k$(k0.mc_teks)}${pct}${kartu.length > 1 ? ` · terakhir ${jamWib(kN.pada)} di MC ${k$(kN.mc_teks)}` : ""}`);
  } else baris.push("💎 belum pernah dapat kartu conviction");
  // tanda tiap KOL = vonis kualitas per chain (wallet UNTUNG BELI-SENDIRI-2 / pengecualian pemilik); BAGUS dulu, lalu terbesar $
  const konteks = muatKonteks(db, nowMs), hRoster = handleKeRoster(db, t.chain);
  const vonis = (h: string) => vonisHandle(h, t.chain, konteks, hRoster);
  const sejak = nowMs - cfg.jendelaHari * 86_400_000;
  const petaPosisi = ambilPosisi(db, t.chain, t.ca, sejak);
  const stJual = statusJualToken(db, t.chain, t.ca, sejak, petaPosisi, nowMs);
  const penting = (p: PosisiKol) => (vonis(p.handle).vonis === "BAGUS" ? 1 : 0);
  const posisi = [...petaPosisi.values()]
    .filter((p) => (p.nBeli || p.resmi) && /[A-Za-z0-9]/.test(p.handle)).sort((a, b) => penting(b) - penting(a) || b.usdBeli - a.usdBeli).slice(0, 15);
  if (!posisi.length) baris.push("Belum ada beli KOL teramati (copyfomo/degentape/leaderboard) 14 hari.");
  const oc = await Promise.all(posisi.map((p, i) => (i < 8 ? sisaBagOnchain(db, t.chain, t.ca, p.handle, nowMs).catch(() => null) : Promise.resolve(null))));
  const grup = { hold: [] as string[], sebagian: [] as string[], keluar: [] as string[], taktahu: [] as string[] };
  posisi.forEach((p, i) => {
    const h = p.handle.toLowerCase();
    const o = teksSisaOnchain(oc[i] ?? null);
    const g = golonganKol(p, oc[i] ?? null, nowMs, stJual.keluar.has(h));
    const sisa = stJual.sebagian.get(h);
    const ketSisa = g === "sebagian" && sisa !== undefined ? ` · ${sisa === null ? "porsi jual tak diketahui" : `sisa bag ±${Math.round(sisa * 100)}%`}` : "";
    grup[g].push(`• ${esc(p.handle)} ${esc(labelVonis(vonis(p.handle)))}: ${teksPosisi(p, mc, nowMs)}${o ? ` · ${o}` : ""}${ketSisa}${g === "keluar" && stJual.keluar.has(h) && !o ? ` · ${esc(stJual.keluar.get(h)!)}` : ""}`);
  });
  if (grup.hold.length) baris.push(`<b>✅ MASIH HOLD (${grup.hold.length})</b>`, ...grup.hold);
  if (grup.sebagian.length) baris.push(`<b>🟡 SUDAH JUAL SEBAGIAN (${grup.sebagian.length})</b>`, ...grup.sebagian);
  if (grup.taktahu.length) baris.push(`<b>❔ STATUS TAK TERBACA (${grup.taktahu.length})</b> — belum ada jual teramati, saldo on-chain tak terbaca`, ...grup.taktahu);
  if (grup.keluar.length) baris.push(`<b>🔴 SUDAH KELUAR (${grup.keluar.length})</b>`, ...grup.keluar);
  const akt = db.prepare("SELECT pada, handle, arah, size_usd, mcap_usd FROM kol_alert WHERE ca = ? AND chain = ? ORDER BY pada DESC LIMIT 5").all(t.ca, t.chain) as Array<{ pada: number; handle: string; arah: string; size_usd: number | null; mcap_usd: number | null }>;
  if (akt.length) baris.push("<b>Aktivitas terakhir:</b>", ...akt.map((a) => `${jamWib(a.pada)} ${/^(beli|buy)$/i.test(a.arah) ? "🟢" : "🔴"} ${esc(a.handle)} ${a.arah} $${k$(a.size_usd)} di MC ${k$(a.mcap_usd)}`));
  baris.push("<i>Hold/keluar: saldo on-chain bila dompet KOL dikenal (⛓) atau posisi resmi Fomo; KELUAR hanya bila terbukti (saldo 0 / posisi $0 / alert jual habis) — jual sebagian ≠ keluar; jual yang tak terekam feed tidak terlihat. Tanda = vonis kualitas per chain.</i>");
  if (t.lain.length) baris.push(`⚠ Ada ${t.lain.length} token lain bernama sama: ${t.lain.slice(0, 3).map((x) => `${x.chain} <code>${x.ca}</code>`).join(", ")} — balas kartunya atau kirim CA untuk token itu.`);
  baris.push(`<code>${t.ca}</code>`);
  return denganTautan(t.chain, t.ca, baris.join("\n"));
}
