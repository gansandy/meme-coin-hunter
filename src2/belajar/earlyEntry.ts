// EMPAT CEK ENTRY untuk ⚡ EARLY (26 Sep 2026, pemilik meneruskan aturan: "1) fee sesuai (MC/10) & terverifikasi, 2) likuiditas ≥ $40K
// + umur ≥ 30 menit, 3) bukan copycat / distributor sehat, 4) konfirmasi hammer + volume di zona entry. Kalau ada yang gagal → jangan
// entry" — "dan jangan sampai server lemot").
//
// Ringan: cek 1–3 memakai data GMGN yang SUDAH diambil earlyTick (info + holder); copycat = satu permintaan DexScreener search per
// token (cache 30 mnt), hanya untuk token yang sudah lolos saringan early. Cek 4 butuh menunggu harga masuk zona → token lolos masuk
// DAFTAR PANTAU (kv early_pantau, maks early.entry.maksPantau token, maks jamPantau jam); job "early-entry" (60 dtk) membaca lilin 1 m
// per token (1 panggilan GMGN/token/menit) dan menyegarkan fee/likuiditas/umur tiap 5 mnt. Kartu ⚡ ENTRY hanya bila keempatnya lolos
// pada saat yang sama. Tidak ada uang: kartu + catatan buku_call (sumber 'early', caller 'early-entry') untuk dinilai otomatis.
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchKlineOpenRentang, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { getJson } from "../util/http.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { logger } from "../util/logger.js";
import { lilinE2Ok, anchorHargaDari, ZONA_ATAS_X, ZONA_BAWAH_X, CUT_X } from "../dagang/bdy.js";
import { hargaNativeUsd } from "../dagang/gmgnTrade.js";
import type { NilaiHolder } from "./bukuCallWallet.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const MENIT = 60_000;

export interface Cek { ok: boolean | null; teks: string }          // null = belum bisa dinilai (data belum ada / menunggu)
export interface EmpatCek { fee: Cek; likuiditasUmur: Cek; copycatDistribusi: Cek; hammerVolume: Cek; lolos: boolean; gagalTetap: boolean }

/**
 * FUNGSI MURNI — cek 1–3. Fee dalam SOL-setara (fee native × harga native ÷ harga SOL; Solana = apa adanya); patokan MC/10:
 * fee SOL ≥ MC(USD) ÷ 10.000 (MC $50k → ≥ 5 SOL). Fee tak terbaca = gagal ("tak terverifikasi").
 * `gagalTetap` = kegagalan yang tidak akan membaik dengan waktu (copycat, distribusi curiga, fee tak terbaca) → tidak dipantau.
 */
export function cekTigaPertama(d: { feeSol: number | null; mc: number | null; likuiditas: number | null; umurMenit: number | null; copycat: string | null | undefined; holder: NilaiHolder | null },
  o: { feeBagiMc: number; likuiditasMin: number; umurMinMenit: number }): Omit<EmpatCek, "hammerVolume" | "lolos"> & { lolos123: boolean } {
  const perluFee = d.mc !== null && d.mc > 0 ? d.mc / o.feeBagiMc : null;
  const fee: Cek = d.feeSol === null || perluFee === null ? { ok: false, teks: "① fee ❌ tak terverifikasi (data fee/MC kosong)" }
    : d.feeSol >= perluFee ? { ok: true, teks: `① fee ✅ ${d.feeSol.toFixed(1)} SOL ≥ MC/10 (${perluFee.toFixed(1)} SOL)` }
    : { ok: false, teks: `① fee ❌ ${d.feeSol.toFixed(1)} SOL kurang dari MC/10 (${perluFee.toFixed(1)} SOL)` };
  const liqOk = d.likuiditas !== null && d.likuiditas >= o.likuiditasMin, umurOk = d.umurMenit !== null && d.umurMenit >= o.umurMinMenit;
  const likuiditasUmur: Cek = { ok: liqOk && umurOk, teks: `② likuiditas ${liqOk ? "✅" : "❌"} $${k$(d.likuiditas)} (≥ $${k$(o.likuiditasMin)}) · umur ${umurOk ? "✅" : "❌"} ${d.umurMenit === null ? "?" : Math.round(d.umurMenit)} mnt (≥ ${o.umurMinMenit})` };
  const distribusiOk = d.holder?.label === "bersih";
  const copycatDistribusi: Cek = d.copycat === undefined ? { ok: null, teks: "③ copycat ❔ belum dicek" }
    : d.copycat ? { ok: false, teks: `③ ❌ COPYCAT: ${esc(d.copycat)}` }
    : { ok: distribusiOk, teks: `③ bukan copycat ✅ · distribusi ${distribusiOk ? "✅ bersih" : `❌ ${d.holder?.label === "curiga" ? `curiga (${esc(d.holder.alasan.slice(0, 2).join("; "))})` : "tak terbaca"}`}` };
  const gagalTetap = !!d.copycat || (d.copycat !== undefined && !distribusiOk) || fee.teks.includes("tak terverifikasi");
  return { fee, likuiditasUmur, copycatDistribusi, gagalTetap, lolos123: fee.ok === true && likuiditasUmur.ok === true && copycatDistribusi.ok === true };
}

/**
 * FUNGSI MURNI — copycat: pasangan DexScreener lain dengan simbol ATAU nama sama (huruf kecil), alamat token berbeda, lahir LEBIH
 * DULU, dan MC ≥ 2× token ini (asli yang lebih besar & lebih tua). Kosong/tak terbaca → null (bukan copycat yang terbukti).
 */
export function temukanCopycat(pairs: Array<Record<string, unknown>>, t: { ca: string; sym: string; nama: string | null; mc: number | null; lahirMs: number | null }): string | null {
  const s = t.sym.toLowerCase(), n = (t.nama ?? "").toLowerCase();
  let asli: { sym: string; chain: string; mc: number; lahir: number } | null = null;
  for (const p of pairs) {
    const b = (p.baseToken ?? {}) as Record<string, unknown>;
    const addr = String(b.address ?? "");
    if (!addr || addr.toLowerCase() === t.ca.toLowerCase()) continue;
    const ps = String(b.symbol ?? "").toLowerCase(), pn = String(b.name ?? "").toLowerCase();
    if (ps !== s && !(n && pn === n)) continue;
    const mc = num(p.marketCap) ?? num(p.fdv), lahir = num(p.pairCreatedAt);
    if (mc === null || lahir === null) continue;
    if (t.lahirMs !== null && lahir >= t.lahirMs) continue;
    if (t.mc !== null && mc < 2 * t.mc) continue;
    if (!asli || mc > asli.mc) asli = { sym: String(b.symbol ?? ""), chain: String(p.chainId ?? "?"), mc, lahir };
  }
  return asli ? `$${asli.sym} ${asli.chain} MC ${k$(asli.mc)} lebih tua (${Math.round((Date.now() - asli.lahir) / 86_400_000)} hari)` : null;
}

/** Copycat lewat DexScreener search (cache 30 mnt, 4 dtk, tanpa ulang). Galat jaringan → undefined (❔, tidak dianggap lolos). */
export async function cekCopycat(t: { ca: string; sym: string; nama: string | null; mc: number | null; lahirMs: number | null }): Promise<string | null | undefined> {
  if (!t.sym || t.sym === "?") return undefined;
  try {
    const j = await getJson<{ pairs?: Array<Record<string, unknown>> }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(t.sym)}`, { timeoutMs: 4000, retries: 0, cacheTtlMs: 30 * MENIT });
    return temukanCopycat(j.pairs ?? [], t);
  } catch (err) { logger.debug({ err: String(err), sym: t.sym }, "earlyEntry: copycat gagal"); return undefined; }
}

/** Fee GMGN (total_fee, satuan native chain) → SOL-setara. Solana apa adanya; EVM dikonversi lewat harga native ÷ harga SOL. */
export async function feeSolSetara(chain: string, raw: Record<string, unknown>): Promise<number | null> {
  const fee = num(raw.total_fee);
  if (fee === null) return null;
  if (chain === "solana") return fee;
  const [nat, sol] = await Promise.all([hargaNativeUsd(chain as Chain).catch(() => null), hargaNativeUsd("solana").catch(() => null)]);
  return nat && sol ? (fee * nat) / sol : null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// DAFTAR PANTAU (cek 4)
// ---------------------------------------------------------------------------------------------------------------------------
export interface Pantau {
  chain: string; ca: string; sym: string; mulai: number; anchorHarga: number; acuanMc: number | null; pemicu: string;
  feeSol: number | null; mc: number | null; likuiditas: number | null; lahirMs: number | null; holder: NilaiHolder | null; copycat: string | null; copycatDicek: boolean;
  infoPada: number; lilinTs: number;
  /** 3 Okt 2026: ringkasan wallet bagus satu baris saat kartu early (penilaiWalletTelegram.ringkasSatuBaris) — ditampilkan di kartu ENTRY. */
  dompet?: string;
}
const KUNCI = "early_pantau";

/** Masukkan token lolos saringan early ke daftar pantau (dipanggil earlyTick). Penuh → token tertua dibuang. */
export function tambahPantau(p: Pantau): void {
  const e = getConfig().early.entry;
  const d = kvGetJson<Record<string, Pantau>>(KUNCI, {});
  d[`${p.chain}|${p.ca}`] = p;
  const urut = Object.entries(d).sort((a, b) => b[1].mulai - a[1].mulai).slice(0, e.maksPantau);
  kvSetJson(KUNCI, Object.fromEntries(urut));
}

/** Job "early-entry" (60 dtk): lilin 1 m tiap token pantau; segarkan info tiap 5 mnt; kartu ⚡ ENTRY saat 4 cek lolos. */
export async function earlyEntryTick(nowMs = Date.now()): Promise<{ pantau: number; entry: number; buang: number }> {
  const cfg = getConfig().early, e = cfg.entry;
  const out = { pantau: 0, entry: 0, buang: 0 };
  if (!cfg.aktif || !e.aktif) return out;
  const d = kvGetJson<Record<string, Pantau>>(KUNCI, {});
  const volRata = getConfig().bdy.volRataLilin;
  for (const [k, p] of Object.entries(d)) {
    if (nowMs - p.mulai > e.jamPantau * 3_600_000) { delete d[k]; out.buang++; continue; }
    out.pantau++;
    if (nowMs - p.infoPada >= 5 * MENIT) {
      const info = await fetchTokenInfo(p.chain as Chain, p.ca, 60_000).catch(() => null);
      if (info) {
        const raw = (info.raw ?? {}) as Record<string, unknown>;
        p.mc = info.mcap ?? p.mc; p.likuiditas = info.liquidity ?? p.likuiditas;
        p.feeSol = (await feeSolSetara(p.chain, raw)) ?? p.feeSol;
        if (!p.copycatDicek) { const cc = await cekCopycat({ ca: p.ca, sym: p.sym, nama: typeof raw.name === "string" ? raw.name : null, mc: p.mc, lahirMs: p.lahirMs }); if (cc !== undefined) { p.copycat = cc; p.copycatDicek = true; } }
      }
      p.infoPada = nowMs;
    }
    let lilin: Array<{ ts: number; open: number; high: number; low: number; close: number; volume: number }> = [];
    const dari = Math.max(p.mulai - volRata * MENIT, (p.lilinTs || 0) * 1000 - volRata * MENIT);
    try { lilin = [...((await fetchKlineOpenRentang(p.chain as Chain, p.ca, "1m", dari, nowMs, 0)) as never[])].sort((a: { ts: number }, b: { ts: number }) => a.ts - b.ts); }
    catch (err) { logger.debug({ err: String(err), ca: p.ca }, "earlyEntry: lilin 1 m gagal"); continue; }
    let entri: { i: number; c: (typeof lilin)[number] } | null = null, jebol = false;
    for (let i = 0; i < lilin.length; i++) {
      const c = lilin[i]!;
      if (c.ts * 1000 + MENIT > nowMs || c.ts <= p.lilinTs) continue;   // belum tutup / sudah dinilai
      p.lilinTs = c.ts;
      if (c.ts * 1000 < p.mulai) continue;
      if (c.close < p.anchorHarga * CUT_X) { jebol = true; break; }        // tutup di bawah zona → setup batal
      if (lilinE2Ok(lilin as never, i, { anchorHarga: p.anchorHarga, volRata, mulaiMs: p.mulai - volRata * MENIT }).ok) { entri = { i, c }; break; }
    }
    if (jebol) { delete d[k]; out.buang++; logger.info(`early-entry $${p.sym}: tutup di bawah zona (${CUT_X}× acuan) → batal`); continue; }
    if (!entri) continue;
    const t3 = cekTigaPertama({ feeSol: p.feeSol, mc: p.mc, likuiditas: p.likuiditas, umurMenit: p.lahirMs ? (nowMs - p.lahirMs) / MENIT : null, copycat: p.copycatDicek ? p.copycat : undefined, holder: p.holder },
      { feeBagiMc: e.feeBagiMc, likuiditasMin: e.likuiditasMinUsd, umurMinMenit: e.umurMinMenit });
    if (!t3.lolos123) { logger.info(`early-entry $${p.sym}: hammer+volume di zona tetapi cek 1–3 belum lolos → JANGAN entry`); continue; }
    delete d[k]; out.entry++;
    const c = entri.c;
    const teks = denganTautan(p.chain, p.ca, [
      `⚡ <b>EARLY · ENTRY ✅ $${esc(p.sym)}</b> · ${p.chain.toUpperCase()} · MC ${k$(p.mc)}`,
      `4 cek lolos pada lilin ${new Date(c.ts * 1000 + 7 * 3_600_000).toISOString().slice(11, 16)} WIB:`,
      t3.fee.teks, t3.likuiditasUmur.teks, t3.copycatDistribusi.teks,
      `④ hammer + volume ✅ di zona ${Math.round((1 - ZONA_ATAS_X) * 100)}–${Math.round((1 - ZONA_BAWAH_X) * 100)} % di bawah acuan${p.acuanMc ? ` (MC ${k$(p.acuanMc)})` : ""} · low ${c.low.toPrecision(3)}`,
      `🎯 batal bila tutup di bawah ${CUT_X}× acuan · pemicu awal: ${esc(p.pemicu)}`,
      ...(p.dompet ? [`${p.dompet} (saat kartu early)`] : []),
      `<code>${p.ca}</code>`,
    ].join("\n"));
    notifyPipa("early", teks);
    try {
      getDb().prepare(`INSERT OR IGNORE INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, label_risiko, teks)
        VALUES ('early', NULL, ?, 'early', 'early-entry', 'bot', 'call', ?, ?, ?, ?, 'mcap', 1, 0, '4 cek lolos', ?)`)
        .run(Math.floor(nowMs / 1000), p.chain, p.ca, nowMs, p.mc, teks.slice(0, 2000));
    } catch (err) { logger.warn({ err: String(err) }, "early-entry: catat buku_call gagal"); }
  }
  kvSetJson(KUNCI, d);
  if (out.entry || out.buang) logger.info(out, "early-entry");
  return out;
}

/** Anchor harga untuk pantau: MC acuan (MC saat pemicu) → harga; tanpa acuan → harga sekarang. */
export function anchorPantau(acuanMc: number | null, harga: number | null, mc: number | null): number | null {
  return harga && harga > 0 ? anchorHargaDari(acuanMc, harga, mc) : null;
}
