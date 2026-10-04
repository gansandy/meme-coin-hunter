// 🐦‍🔥 PHOENIX (5 Okt 2026, boss: "aku ikut group … spesialis dead token yang bakal pump (token dead yang masih ada volume / dev masih
// aktif), tapi terkadang tidak juga … signal dia juga harus dimasukkan … kasih nama phoenix … linknya sambelikanlabs").
// Grup dibaca lewat sesi akun boss (telegram.chatCatatSaja → dm_pantau). Setiap CA yang diposting → kartu 🐦‍🔥 PHOENIX dengan ukuran
// tesis "token mati yang bangkit": umur, puncak lama (lilin harian GeckoTerminal, penutupan hari bervolume ≥ $1 rb — bukan sumbu),
// turun berapa dari puncak, sudah naik berapa dari dasar, volume & transaksi 24 jam dibanding MC, likuiditas. Call juga tercatat di
// buku_call (sumber "phoenix") sehingga hasil 1 j–7 hari diukur otomatis. HANYA DATA — tanpa posisi; "dev masih aktif" belum diukur.
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";
import { REF_GMGN, slugGmgn } from "../util/gmgnTautan.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { pecahDari } from "./bukuCall.js";

const HARI = 86_400_000;
export interface LilinHarian { ts: number; close: number; volume: number }
export interface RiwayatPhoenix { puncakHarga: number; puncakTs: number; dasarSesudahPuncak: number; hari: number }

/** FUNGSI MURNI: puncak = penutupan HARIAN tertinggi pada hari bervolume ≥ volMin (sumbu & hari kosong tidak dihitung — pelajaran
 *  agen fundamental: lilin pertama Gecko bisa memberi MC triliunan); dasar = penutupan terendah SESUDAH puncak. ts lilin dalam detik. */
export function riwayatPuncak(lilin: LilinHarian[], volMin = 1_000): RiwayatPhoenix | null {
  const sah = lilin.filter((c) => c.close > 0 && c.volume >= volMin).sort((a, b) => a.ts - b.ts);
  if (!sah.length) return null;
  let p = sah[0]!;
  for (const c of sah) if (c.close > p.close) p = c;
  const sesudah = sah.filter((c) => c.ts >= p.ts);
  const dasar = Math.min(...sesudah.map((c) => c.close));
  return { puncakHarga: p.close, puncakTs: p.ts * 1000, dasarSesudahPuncak: dasar, hari: sah.length };
}

export interface PasarPhoenix { chain: Chain; sym: string | null; harga: number | null; mc: number | null; likuiditas: number | null; vol24: number | null; vol1j: number | null; beli24: number | null; jual24: number | null; lahir: number | null; pair: string | null }
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usdK = (x: number | null | undefined): string => x === null || x === undefined || !Number.isFinite(x) || x <= 0 ? "?" : x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;
const hariLalu = (ms: number, now: number): string => { const h = (now - ms) / HARI; return h < 1 ? `${Math.max(1, Math.round(h * 24))} jam` : `${Math.round(h)} hari`; };

/** FUNGSI MURNI: teks kartu (HTML Telegram). */
export function susunKartuPhoenix(o: { ca: string; chainTebak: string; sumber: string; pengirim: string | null; teks: string | null; pasar: PasarPhoenix | null; riwayat: RiwayatPhoenix | null; now: number }): string {
  const p = o.pasar, r = o.riwayat;
  const chain = (p?.chain ?? o.chainTebak).toUpperCase();
  const baris: Array<string | null> = [
    `🐦‍🔥 <b>PHOENIX · $${esc(String(p?.sym ?? o.ca.slice(0, 6)).toUpperCase())}</b> · ${esc(chain)}`,
    `📡 @${esc(o.sumber)}${o.pengirim ? ` (${esc(o.pengirim)})` : ""}${o.teks ? `: "${esc(o.teks)}"` : ""}`,
  ];
  if (!p) baris.push("❔ data pasar tidak ditemukan (DexScreener) — token mungkin tanpa pool aktif");
  else {
    const mcPuncak = r && p.harga && p.mc && p.harga > 0 ? p.mc * (r.puncakHarga / p.harga) : null;
    const turun = r && p.harga ? (p.harga / r.puncakHarga - 1) * 100 : null;
    const dariDasar = r && p.harga && r.dasarSesudahPuncak > 0 ? (p.harga / r.dasarSesudahPuncak - 1) * 100 : null;
    baris.push(`⏳ umur ${p.lahir ? hariLalu(p.lahir, o.now) : "?"}${r ? ` · 📉 puncak MC ≈ ${usdK(mcPuncak)} (${hariLalu(r.puncakTs, o.now)} lalu) → kini ${usdK(p.mc)}${turun !== null ? ` (${turun >= 0 ? "+" : ""}${Math.round(turun)}%)` : ""}` : ` · MC kini ${usdK(p.mc)} (riwayat harian belum ada)`}`);
    const rasio = p.vol24 && p.mc ? Math.round((p.vol24 / p.mc) * 100) : null;
    baris.push(`📈 ${dariDasar !== null ? `dari dasar ${dariDasar >= 0 ? "+" : ""}${Math.round(dariDasar)}% · ` : ""}vol 24 j ${usdK(p.vol24)}${rasio !== null ? ` (${rasio}% dari MC)` : ""} · vol 1 j ${usdK(p.vol1j)} · beli/jual 24 j ${p.beli24 ?? "?"}/${p.jual24 ?? "?"}`);
    baris.push(`💧 likuiditas ${usdK(p.likuiditas)} · dev aktif: belum diukur`);
  }
  baris.push(`<code>${o.ca}</code>`, `https://gmgn.ai/${slugGmgn(p?.chain ?? o.chainTebak)}/token/${REF_GMGN}_${o.ca}`,
    "<i>DATA, bukan saran beli. Token mati bisa tetap mati — hasil call grup ini diukur otomatis.</i>");
  return baris.filter((x): x is string => x !== null).join("\n");
}

const RE_CA = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
async function pasarDari(ca: string): Promise<PasarPhoenix | null> {
  const coba: Chain[] = ca.startsWith("0x") ? ["bsc", "base", "robinhood"] : ["solana"];
  for (const chain of coba) {
    const t = (await fetchPairsForTokens(chain, [ca], 0).catch(() => []))[0];
    if (t) return { chain, sym: t.symbol ?? null, harga: t.priceUsd ?? null, mc: t.mcapUsd ?? null, likuiditas: t.liquidityUsd ?? null, vol24: t.vol24hUsd ?? null, vol1j: t.vol1hUsd ?? null,
      beli24: t.buys24h ?? null, jual24: t.sells24h ?? null, lahir: t.pairCreatedAt ?? null, pair: t.pairAddress ?? null };
  }
  return null;
}

/** Job `phoenix` (30 dtk): pesan BARU grup phoenix.chats (dm_pantau) → satu kartu per CA per dedupJam. Riwayat tidak diputar ulang. */
export async function phoenixTick(now = Date.now()): Promise<number> {
  const cfg = getConfig().phoenix;
  if (!cfg.aktif || !cfg.chats.length) return 0;
  const db = getDb();
  const kunci = "phoenix_kursor";
  const k = kvGet(kunci);
  if (k === null || k === "") { kvSet(kunci, String((db.prepare("SELECT COALESCE(MAX(id), 0) m FROM dm_pantau").get() as { m: number }).m)); return 0; }
  const rows = db.prepare("SELECT id, pada, dari, teks, ca_json FROM dm_pantau WHERE id > ? ORDER BY id LIMIT 500").all(Number(k)) as Array<{ id: number; pada: number; dari: string | null; teks: string | null; ca_json: string | null }>;
  if (!rows.length) return 0;
  kvSet(kunci, String(rows[rows.length - 1]!.id));
  const chats = new Set(cfg.chats.map((c) => c.replace(/^@/, "").toLowerCase()));
  let n = 0;
  for (const r of rows) {
    const { chat, pengirim } = pecahDari(r.dari);
    if (!chats.has(chat)) continue;
    let cas: string[] = [];
    try { cas = (JSON.parse(r.ca_json ?? "[]") as unknown[]).filter((c): c is string => typeof c === "string" && RE_CA.test(c)); } catch { cas = []; }
    for (const ca of [...new Set(cas)]) {
      const kunciCa = `phoenix_ca_${ca.toLowerCase()}`;
      if (now - Number(kvGet(kunciCa) ?? 0) < cfg.dedupJam * 3_600_000) continue;
      kvSet(kunciCa, String(now));
      const pasar = await pasarDari(ca);
      let riwayat: RiwayatPhoenix | null = null;
      if (pasar?.pair) {
        try { riwayat = riwayatPuncak((await fetchOhlcv(pasar.chain, pasar.pair, "day", 1, 365, ca)).map((c) => ({ ts: c.ts, close: c.close, volume: c.volume }))); }
        catch (err) { logger.debug({ err: String(err), ca }, "phoenix: lilin harian gagal"); }
      }
      const teks = String(r.teks ?? "").replace(RegExp(ca, "g"), "").replace(/\s+/g, " ").trim();
      notifyPipa(cfg.topik, susunKartuPhoenix({ ca, chainTebak: ca.startsWith("0x") ? "bsc" : "solana", sumber: chat, pengirim, teks: teks ? (teks.length > 140 ? teks.slice(0, 139) + "…" : teks) : null, pasar, riwayat, now }));
      n++;
    }
  }
  if (n) logger.info({ n }, "phoenix: kartu terkirim");
  return n;
}
