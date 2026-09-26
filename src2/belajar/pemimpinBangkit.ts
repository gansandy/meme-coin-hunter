// PEMIMPIN NARASI BANGKIT (27 Sep 2026, cek direktur): detektor narasi meledak hanya bereaksi pada BANYAK token baru bersimbol sama.
// Pemimpin LAMA yang bangkit karena tweet tokoh tidak tertangkap — contoh KARDASHEV 27 Sep 04:30–05:15: Elon mengutip "Kardashev",
// pemimpin 5wW9… +45 %/1 j, volume 1 j $337k, tanpa kartu. Tanpa API X: reaksi HARGA yang diukur. Kandidat = pemimpin + 2 token
// terbesar tiap klaster katalis 7 hari (kv/katalis_klaster); harga DexScreener batch 30 alamat/panggilan tiap 10 mnt (tanpa GMGN/QuickNode).
// Bangkit = pair ≥ 6 j, +≥30 % 1 j, volume 1 j ≥ $20k DAN ≥ 2× rata-rata per jam 6 j, likuiditas ≥ $20k, MC ≥ $100k. Kartu → topik conviction
// (maks 4/jam, satu token sekali per 6 j) + antre riset X (agen mencari tweet pemicu). HANYA KARTU & DATA — tanpa posisi/uang.
import type Database from "better-sqlite3";
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";
import { denganTautan } from "../pipa/kartu.js";
import { antreXRiset } from "./xRiset.js";

const MENIT = 60_000, JAM = 60 * MENIT;
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface PasanganDex { chainId?: string; baseToken?: { address?: string; symbol?: string }; priceChange?: { h1?: number }; volume?: { h1?: number; h6?: number }; liquidity?: { usd?: number }; marketCap?: number; fdv?: number; pairCreatedAt?: number }
export interface Bangkit { ca: string; chain: string; sym: string; naik1j: number; vol1j: number; kaliVol: number; liq: number; mc: number }

/** FUNGSI MURNI: pasangan DexScreener satu token (likuiditas terbesar) → Bangkit bila semua syarat terpenuhi, selain itu null. */
export function nilaiBangkit(p: PasanganDex, nowMs = Date.now(), o = { naikMin: 30, volMin: 20_000, kaliVolMin: 2, liqMin: 20_000, mcMin: 100_000, umurMinJam: 6 }): Bangkit | null {
  const naik = p.priceChange?.h1, v1 = p.volume?.h1 ?? 0, v6 = p.volume?.h6 ?? 0, liq = p.liquidity?.usd ?? 0, mc = p.marketCap ?? p.fdv ?? 0;
  // token BARU (< 6 j) = urusan detektor narasi biasa; di sini hanya pemimpin LAMA yang bangkit (uji kering 27 Sep: WOOLLY/RELOAD baru lahir)
  if (!p.pairCreatedAt || nowMs - p.pairCreatedAt < o.umurMinJam * JAM) return null;
  if (naik === undefined || naik < o.naikMin || v1 < o.volMin || liq < o.liqMin || mc < o.mcMin) return null;
  const rata = v6 > v1 ? (v6 - v1) / 5 : 0;                         // rata-rata per jam 5 jam SEBELUM jam terakhir
  const kali = rata > 0 ? v1 / rata : Infinity;
  if (kali < o.kaliVolMin) return null;
  return { ca: p.baseToken?.address ?? "", chain: p.chainId ?? "?", sym: p.baseToken?.symbol ?? "?", naik1j: naik, vol1j: v1, kaliVol: kali, liq, mc };
}

/** Kandidat: pemimpin + 2 token ber-MC terbesar tiap klaster katalis 7 hari → peta ca → kunci klaster. */
function kandidat(db: Database.Database, nowMs: number): Map<string, string> {
  const out = new Map<string, string>();
  const rows = db.prepare("SELECT kunci, pemimpin_ca, token_json FROM katalis_klaster WHERE diperbarui_pada > ? ORDER BY diperbarui_pada DESC LIMIT 800").all(nowMs - 7 * 24 * JAM) as Array<{ kunci: string; pemimpin_ca: string | null; token_json: string | null }>;
  for (const r of rows) {
    if (r.pemimpin_ca && !out.has(r.pemimpin_ca)) out.set(r.pemimpin_ca, r.kunci);
    let t: Array<{ ca?: string; mc?: number }> = [];
    try { t = JSON.parse(r.token_json ?? "[]"); } catch { t = []; }
    for (const x of t.filter((y) => y.ca).sort((a, b) => (b.mc ?? 0) - (a.mc ?? 0)).slice(0, 2)) if (!out.has(x.ca!)) out.set(x.ca!, r.kunci);
  }
  return out;
}

/** Dipanggil job narasi-meledak tiap menit; bekerja paling sering tiap 10 mnt. Mengembalikan jumlah kartu terkirim. */
export async function pemimpinBangkitTick(nowMs: number, kirim: (teks: string) => void, db: Database.Database = getDb()): Promise<number> {
  if (nowMs - Number(kvGet("bangkit_terakhir") ?? 0) < 10 * MENIT) return 0;
  kvSet("bangkit_terakhir", String(nowMs));
  const cand = kandidat(db, nowMs);
  const cas = [...cand.keys()].filter((c) => !c.startsWith("0x") || c.length === 42).slice(0, 1200);
  const jam = kvGetJson<number[]>("bangkit_jam", []).filter((t) => nowMs - t < JAM);
  let n = 0;
  for (let i = 0; i < cas.length && jam.length < 4; i += 30) {
    let pairs: PasanganDex[] = [];
    try { pairs = (await getJson<{ pairs?: PasanganDex[] }>(`https://api.dexscreener.com/latest/dex/tokens/${cas.slice(i, i + 30).join(",")}`, { timeoutMs: 8000, retries: 0 })).pairs ?? []; }
    catch (err) { logger.debug({ err: String(err) }, "pemimpinBangkit: DexScreener gagal"); continue; }
    const terbesar = new Map<string, PasanganDex>();
    for (const p of pairs) { const a = p.baseToken?.address; if (!a) continue; const ada = terbesar.get(a); if (!ada || (p.liquidity?.usd ?? 0) > (ada.liquidity?.usd ?? 0)) terbesar.set(a, p); }
    for (const [a, p] of terbesar) {
      const b = nilaiBangkit(p, nowMs);
      if (!b || jam.length >= 4) continue;
      const kunciKv = `bangkit_${a}`;
      if (nowMs - Number(kvGet(kunciKv) ?? 0) < 6 * JAM) continue;
      kvSet(kunciKv, String(nowMs));
      const narasi = cand.get(a) ?? "?";
      const teks = denganTautan(b.chain, a, [
        `🔁 <b>PEMIMPIN NARASI BANGKIT · $${esc(b.sym)}</b> · ${b.chain.toUpperCase()} · MC ${k$(b.mc)}`,
        `📈 +${b.naik1j.toFixed(0)} % dalam 1 jam · volume 1 jam $${k$(b.vol1j)} (${Number.isFinite(b.kaliVol) ? `${b.kaliVol.toFixed(1)}×` : "lonjakan dari nol"} rata-rata per jam 5 jam sebelumnya) · likuiditas $${k$(b.liq)}`,
        `🧵 narasi lama: ${esc(narasi.replace(/^sym:/, "$").replace(/^x:/, "tweet "))} — kemungkinan dipicu tweet tokoh/berita baru (riset X menyusul)`,
        "⚠ Hanya data: token lama yang bangkit sering hanya sekali pantul; cek volume bertahan & pembeli baru sebelum apa pun.",
        `<code>${a}</code>`,
      ].join("\n"));
      kirim(teks);
      antreXRiset({ chain: b.chain, ca: a, ticker: b.sym, nama: null, sumber: "narasi", mcKartu: b.mc, pada: nowMs }, db);
      jam.push(nowMs); n++;
    }
  }
  kvSetJson("bangkit_jam", jam);
  if (n) logger.info(`pemimpin bangkit: ${n} kartu (${cas.length} kandidat)`);
  return n;
}
