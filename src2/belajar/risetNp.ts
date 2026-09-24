// RISET NEW PAIR (24 Sep 2026, pemilik: "kamu project managernya … tujuannya profit … gunakan ilmu dari pdf dan artikel pr6spr").
// Dua lapis, dibandingkan lewat paper $5 (live TIDAK disentuh):
//   1. RADAR (job riset-np, 5 mnt): GMGN OpenAPI rank 1 jam urut volume → token Solana hidup umur ≤ 6 jam. Data AS-OF saat pertama
//      terlihat disimpan ke riset_np; gerbang keamanan dari "A complete (meme)coin guide" (@spyzer): holder terpusat, bundler, rug,
//      wash trading, mint/freeze, volume vs MC (vol < 80 % MC = bundle), dan "jangan tangkap pisau jatuh" (MC jauh di bawah puncak).
//   2. RISET CLAUDE (tiap 30 mnt, dari laptop pemilik lewat src2/alat/riset-np.ts; prosedur docs/riset/PROSEDUR-RISET-NP.md): metode
//      pr6spr — dev + proyek sebelumnya, website / GitHub / docs / API, validasi akun resmi & CA di X, kaitan narasi berjalan → putusan
//      ENTRY / LIMIT (masuk di retracement) / PANTAU / HINDARI / KELUAR (thesis patah pada posisi berjalan).
// Arm paper (riset_np_kertas), exit sama (PDF bab 9): stop −40 % sebelum TP, jual 50 % di 2×, 25 % di 4×, sisa trailing 40 % dari puncak,
// maks 48 jam (thesis peluncuran kedaluwarsa); rute jual mati ≥ 30 mnt = rug → ditutup di 0.
//   np_mek    = sampel 1/4 (hash CA) dari yang lolos gerbang, masuk saat radar, tanpa riset (pembanding dasar)
//   np_bayang = SEMUA kandidat yang diberi putusan, masuk saat putusan PERTAMA apa pun isinya (pembanding kemampuan memilih)
//   np_riset  = hanya ENTRY / LIMIT Claude
// Harga masuk/keluar = quote Jupiter nyata (noidKertas.DEPS_ASLI). Tidak ada kartu ke GanCrypto; kabar putusan ke chat utama bot.
// Tinjauan adversarial 24 Sep (26 temuan dikonfirmasi) sudah diterapkan: rug/rute mati, tick tumpang tindih, riwayat putusan, anggaran quote.
import { getDb, kvGet, kvSet, kvSetJson, kvGetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { notify } from "../events.js";
import { getJson } from "../util/http.js";
import { buildUrl, kunciOpenApi } from "../collectors/gmgnOpen.js";
import { DEPS_ASLI, type DepsNoid } from "./noidKertas.js";

export type ArmNp = "np_mek" | "np_bayang" | "np_riset";
export type PutusanNp = "ENTRY" | "LIMIT" | "PANTAU" | "HINDARI" | "KELUAR";
const PUTUSAN_SAH: PutusanNp[] = ["ENTRY", "LIMIT", "PANTAU", "HINDARI", "KELUAR"];
export const JENDELA_DAFTAR_MS = 3 * 3_600_000;   // kandidat baru ditampilkan ke sesi riset ≤ 3 jam sejak terlihat
export const JENDELA_SEMESTA_MS = 24 * 3_600_000; // ENTRY/LIMIT/PANTAU hanya untuk token yang terlihat ≤ 24 jam
export const MAKS_JAM_PEGANG = 48;
export const RUTE_MATI_MS = 30 * 60_000;
const ENTRY_SEGAR_MS = 60 * 60_000;
const BIAYA_TX_USD = 0.004;                       // biaya jaringan + prioritas per transaksi (quote sudah memuat fee AMM & slippage)

/** Baris rank GMGN (OpenAPI /v1/market/rank) yang dipakai; field lain disimpan mentah. */
export interface BarisRank {
  address: string; symbol?: string; name?: string; creation_timestamp?: number; price?: number | string; market_cap?: number;
  volume?: number; holder_count?: number; top_10_holder_rate?: number; bundler_rate?: number; rug_ratio?: number; sniper_count?: number;
  smart_degen_count?: number; renowned_count?: number; dev_team_hold_rate?: number; twitter_create_token_count?: number;
  twitter_username?: string; website?: string; telegram?: string; launchpad_platform?: string; launchpad?: string; creator?: string;
  is_honeypot?: number; renounced_mint?: number; renounced_freeze_account?: number; is_wash_trading?: boolean;
  history_highest_market_cap?: number; [k: string]: unknown;
}
const KOLOM_MENTAH = ["price", "market_cap", "volume", "liquidity", "holder_count", "top_10_holder_rate", "bundler_rate", "rug_ratio", "sniper_count",
  "smart_degen_count", "renowned_count", "dev_team_hold_rate", "creator_token_status", "twitter_create_token_count", "twitter_rename_count", "history_highest_market_cap",
  "buys", "sells", "swaps", "hot_level", "is_wash_trading", "rat_trader_amount_rate", "entrapment_ratio", "bluechip_owner_percentage", "cto_flag", "dexscr_ad",
  "dexscr_boost_fee", "image_dup", "launchpad_status", "fund_from_address", "gas_fee", "open_timestamp"];

export interface GerbangNp {
  umurMaksJam: number; mcMin: number; mcMaks: number; top10Maks: number; bundlerMaks: number; rugMaks: number;
  volMcMin: number; mcPerPuncakMin: number; butuhSosial: boolean;
}

/** FUNGSI MURNI: gerbang keamanan as-of. Nilai null = tidak diketahui → tidak menolak (dicatat), kecuali sosial yang wajib. */
export function nilaiGerbangNp(t: BarisRank, g: GerbangNp, nowS: number): { lolos: boolean; alasan: string[] } {
  const alasan: string[] = [];
  const mc = Number(t.market_cap ?? 0);
  const umurJam = t.creation_timestamp ? (nowS - t.creation_timestamp) / 3600 : null;
  if (umurJam === null || umurJam > g.umurMaksJam) alasan.push(`umur ${umurJam === null ? "?" : umurJam.toFixed(1)} j`);
  if (!(mc >= g.mcMin && mc <= g.mcMaks)) alasan.push(`MC ${Math.round(mc)}`);
  if (t.is_honeypot === 1) alasan.push("honeypot");
  if (t.renounced_mint === 0 || t.renounced_freeze_account === 0) alasan.push("mint/freeze aktif");
  if (t.is_wash_trading === true) alasan.push("wash trading");
  if (t.top_10_holder_rate != null && t.top_10_holder_rate > g.top10Maks) alasan.push(`top10 ${(t.top_10_holder_rate * 100).toFixed(0)}%`);
  if (t.bundler_rate != null && t.bundler_rate > g.bundlerMaks) alasan.push(`bundler ${(t.bundler_rate * 100).toFixed(0)}%`);
  if (t.rug_ratio != null && t.rug_ratio > g.rugMaks) alasan.push(`rug ${(t.rug_ratio * 100).toFixed(0)}%`);
  if (mc > 0 && t.volume != null && t.volume / mc < g.volMcMin) alasan.push(`vol/MC ${(t.volume / mc).toFixed(2)}`);
  const puncak = Number(t.history_highest_market_cap ?? 0);
  if (puncak > 0 && mc / puncak < g.mcPerPuncakMin) alasan.push(`MC ${(mc / puncak * 100).toFixed(0)}% dari puncak`);
  if (g.butuhSosial && !t.twitter_username && !t.website) alasan.push("tanpa X/website");
  return { lolos: alasan.length === 0, alasan };
}

/** FUNGSI MURNI: skor prioritas antrean riset (bukan sinyal beli). */
export function skorNp(t: BarisRank): number {
  const mc = Number(t.market_cap ?? 0);
  const volMc = mc > 0 ? Math.min(5, Number(t.volume ?? 0) / mc) : 0;
  return Number(t.renowned_count ?? 0) * 4 + Math.min(80, Number(t.smart_degen_count ?? 0)) * 0.5 + volMc * 4 + (t.twitter_username ? 5 : 0) + (t.website ? 5 : 0);
}

export interface KeadaanPosisi { tahap: number; sisa: number; realisasi: number; puncak_x: number | null; n_jual: number }
export type AksiKeluar = { jual: number; alasan: string; selesai: boolean } | null;
/** FUNGSI MURNI (exit PDF bab 9): x = quote jual ÷ harga masuk. Mengembalikan porsi posisi AWAL yang dijual sekarang. */
export function langkahKeluarNp(st: KeadaanPosisi, x: number, umurJam: number): AksiKeluar {
  const puncak = Math.max(st.puncak_x ?? 0, x);
  if (umurJam >= MAKS_JAM_PEGANG) return { jual: st.sisa, alasan: `maks ${MAKS_JAM_PEGANG} jam`, selesai: true };
  if (st.tahap === 0) {
    if (x <= 0.6) return { jual: st.sisa, alasan: "stop −40%", selesai: true };
    if (x >= 2) return { jual: 0.5, alasan: "TP 2× (50%)", selesai: false };
    return null;
  }
  if (st.tahap === 1 && x >= 4) return { jual: 0.25, alasan: "TP 4× (25%)", selesai: false };
  if (x <= puncak * 0.6) return { jual: st.sisa, alasan: "trailing 40% dari puncak", selesai: true };
  return null;
}

/** Kegagalan quote jual yang berarti rute mati (LP ditarik/rug), bukan gangguan sementara (429/5xx/timeout/harga SOL). */
export const ruteMati = (gagal: string | null | undefined): boolean => /tanpa rute|HTTP 400/.test(gagal ?? "");
const fnv = (s: string): number => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
/** Sampel arm mekanis: 1/4 kandidat lolos gerbang, deterministik per CA (tidak tergantung urutan/jam). */
export const sampelMek = (ca: string): boolean => (fnv(ca) & 3) === 0;

async function ambilRank(): Promise<{ rank: BarisRank[]; galat: string | null }> {
  const key = kunciOpenApi();
  if (!key) return { rank: [], galat: "tanpa kunci GMGN" };
  const url = buildUrl("/v1/market/rank", { chain: "sol", interval: "1h", order_by: "volume", direction: "desc", limit: 100 });
  const res = await getJson<{ code?: number; data?: { code?: number; data?: { rank?: BarisRank[] }; rank?: BarisRank[] } }>(url, { cacheTtlMs: 60_000, retries: 0, timeoutMs: 15_000, headers: { "X-APIKEY": key } });
  if (res.code !== 0) return { rank: [], galat: `code ${res.code}` };
  if (res.data?.code !== undefined && res.data.code !== 0) return { rank: [], galat: `code dalam ${res.data.code}` };
  const rank = res.data?.data?.rank ?? res.data?.rank;
  if (!Array.isArray(rank)) return { rank: [], galat: "bentuk respons: rank tidak ada" };
  return { rank: rank.filter((t) => typeof t.address === "string" && t.address), galat: null };
}

type Quote = Awaited<ReturnType<DepsNoid["beli"]>>;
/** Buka posisi paper dengan quote beli nyata. `simpanGagal` false = quote gagal tidak dicatat (dicoba lagi tick berikut). */
async function bukaPosisi(arm: ArmNp, ca: string, padaMs: number, deps: DepsNoid, opsi: { qSiap?: Quote; putusanAwal?: string | null; simpanGagal: boolean }): Promise<"masuk" | "quote_gagal" | "ada"> {
  const db = getDb();
  const q = opsi.qSiap ?? (await deps.beli(ca, getConfig().ujiKertas.modalUsd));
  const now = deps.now();
  if (!q.harga || !q.raw) {
    if (opsi.simpanGagal) db.prepare("INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, alasan, q_gagal) VALUES (?, ?, ?, ?, 'tidak_terisi', 'quote beli gagal', ?)").run(arm, ca, padaMs, opsi.putusanAwal ?? null, q.gagal);
    return "quote_gagal";
  }
  const r = db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, harga_masuk, q_token_raw, masuk_pada, puncak_x, harga_terakhir, terakhir_pada, sukses_pada)
    VALUES (?, ?, ?, ?, 'aktif', ?, ?, ?, 1, ?, ?, ?)`).run(arm, ca, padaMs, opsi.putusanAwal ?? null, q.harga, q.raw, now, q.harga, now, now);
  return r.changes > 0 ? "masuk" : "ada";
}

/** Job riset-np (5 mnt): catat kandidat baru + buka np_mek untuk sampel yang lolos gerbang. Detak ke kv riset_np_radar. */
export async function radarNpTick(nowMs = Date.now(), deps: DepsNoid = DEPS_ASLI, rankUji?: BarisRank[]): Promise<{ baru: number; lolos: number; mek: number }> {
  const cfg = getConfig().risetNp;
  const out = { baru: 0, lolos: 0, mek: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const nowS = Math.floor(nowMs / 1000);
  let daftar: BarisRank[] = [];
  let galat: string | null = null;
  try {
    if (rankUji) daftar = rankUji; else ({ rank: daftar, galat } = await ambilRank());
  } catch (err) { galat = String(err).slice(0, 160); }
  if (galat) logger.warn(`riset new pair: radar GMGN gagal — ${galat}`);
  const muda = daftar.filter((t) => t.creation_timestamp && nowS - t.creation_timestamp <= cfg.gerbang.umurMaksJam * 3600);
  const ada = db.prepare("SELECT 1 FROM riset_np WHERE ca = ?");
  const tambah = db.prepare(`INSERT OR IGNORE INTO riset_np (ca, symbol, name, pertama_pada, dibuat_pada, mc, vol1h, holders, top10, bundler, rug, sniper, smart, renowned,
    dev_hold, tw_token_count, twitter, website, telegram, launchpad, creator, gerbang_lolos, gerbang_alasan, skor, status, mentah_json, supply)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const nasibMek = db.prepare("UPDATE riset_np SET mek = ? WHERE ca = ?");
  const mekJamIni = (db.prepare("SELECT count(*) n FROM riset_np WHERE mek = 'masuk' AND pertama_pada > ?").get(nowMs - 3_600_000) as { n: number }).n;
  let slot = Math.max(0, cfg.maksMekPerJam - mekJamIni);
  for (const t of muda) {
    if (ada.get(t.address)) continue;
    const g = nilaiGerbangNp(t, cfg.gerbang, nowS);
    const harga = Number(t.price ?? 0);
    const mentah = Object.fromEntries(KOLOM_MENTAH.filter((k) => t[k] !== undefined && t[k] !== null).map((k) => [k, t[k]]));
    tambah.run(t.address, String(t.symbol ?? "").slice(0, 40), String(t.name ?? "").slice(0, 80), nowMs, t.creation_timestamp! * 1000, t.market_cap ?? null, t.volume ?? null,
      t.holder_count ?? null, t.top_10_holder_rate ?? null, t.bundler_rate ?? null, t.rug_ratio ?? null, t.sniper_count ?? null, t.smart_degen_count ?? null,
      t.renowned_count ?? null, t.dev_team_hold_rate ?? null, t.twitter_create_token_count ?? null, String(t.twitter_username ?? "") || null, String(t.website ?? "") || null,
      String(t.telegram ?? "") || null, String(t.launchpad_platform ?? t.launchpad ?? "") || null, String(t.creator ?? "") || null,
      g.lolos ? 1 : 0, g.alasan.join("; ") || null, skorNp(t), g.lolos ? "antri" : "dilewati", JSON.stringify(mentah), harga > 0 && t.market_cap ? t.market_cap / harga : null);
    out.baru++;
    if (!g.lolos) continue;
    out.lolos++;
    if (!cfg.armMek || !sampelMek(t.address)) { nasibMek.run("luar_sampel", t.address); continue; }
    if (slot <= 0) { nasibMek.run("batas", t.address); continue; }
    const h = await bukaPosisi("np_mek", t.address, nowMs, deps, { simpanGagal: true });
    nasibMek.run(h === "masuk" ? "masuk" : "quote_gagal", t.address);
    if (h === "masuk") { out.mek++; slot--; }
  }
  db.prepare("DELETE FROM riset_np WHERE status = 'dilewati' AND pertama_pada < ?").run(nowMs - 14 * 86_400_000);
  kvSetJson("riset_np_radar", { pada: nowMs, nRank: daftar.length, nMuda: muda.length, ...out, galat });
  if (out.baru) logger.info(`riset new pair: ${out.baru} token baru, ${out.lolos} lolos gerbang, ${out.mek} paper mekanis`);
  return out;
}

/** Kabar putusan ENTRY/LIMIT/KELUAR baru ke chat utama bot; dipecah ≤ 3500 karakter, kursor maju sesudah semua potongan terkirim. */
function kirimKabar(): void {
  const db = getDb();
  const kursor = Number(kvGet("riset_np_kabar") ?? 0);
  const baris = db.prepare(`SELECT p.ca, n.symbol, p.putusan, p.thesis, p.limit_mc, p.pada FROM riset_np_putusan p LEFT JOIN riset_np n ON n.ca = p.ca
    WHERE p.putusan IN ('ENTRY','LIMIT','KELUAR') AND p.pada > ? ORDER BY p.pada, p.id`).all(kursor) as Array<{ ca: string; symbol: string | null; putusan: string; thesis: string | null; limit_mc: number | null; pada: number }>;
  if (!baris.length) return;
  const kepala = "🔎 Riset new pair (PAPER, bukan live):";
  let buf = "";
  for (const k of baris) {
    const entri = `${k.putusan} ${k.symbol ?? "?"} ${k.ca}${k.limit_mc ? ` @MC ≤ $${Math.round(k.limit_mc / 1000)}K` : ""}\n${(k.thesis ?? "").slice(0, 300)}`;
    if (buf && buf.length + entri.length > 3500) { notify(`${kepala}\n${buf}`); buf = ""; }
    buf += (buf ? "\n\n" : "") + entri;
  }
  if (buf) notify(`${kepala}\n${buf}`);
  kvSet("riset_np_kabar", String(baris[baris.length - 1]!.pada));
}

let kertasBerjalan = false;
/** Job riset-np-kertas (60 dtk): (1) exit posisi aktif (anggaran quote), (2) ENTRY → np_riset, (3) np_bayang untuk putusan pertama,
 *  (4) LIMIT bergilir dengan sisa anggaran. Tick tidak pernah tumpang tindih (bendera modul + penjaga optimistik per baris). */
export async function kertasNpTick(nowMs = Date.now(), deps: DepsNoid = DEPS_ASLI): Promise<number> {
  const cfg = getConfig().risetNp;
  if (!cfg.aktif || kertasBerjalan) return 0;
  kertasBerjalan = true;
  try {
    const db = getDb();
    kirimKabar();
    let anggaran = cfg.maksQuotePerTick;
    let n = 0;
    // (1) posisi aktif — manajemen lebih dulu dari entry (PDF bab 9)
    const aktif = db.prepare("SELECT id FROM riset_np_kertas WHERE status = 'aktif' ORDER BY COALESCE(terakhir_pada, 0) LIMIT ?").all(anggaran) as Array<{ id: number }>;
    const baca = db.prepare("SELECT * FROM riset_np_kertas WHERE id = ?");
    const keluarSesudah = db.prepare("SELECT 1 FROM riset_np WHERE ca = ? AND putusan = 'KELUAR' AND putusan_pada > ?");
    for (const { id } of aktif) {
      const awal = baca.get(id) as (KeadaanPosisi & { id: number; arm: ArmNp; ca: string; pada: number; masuk_pada: number; harga_masuk: number; q_token_raw: string; status: string }) | undefined;
      if (!awal || awal.status !== "aktif") continue;
      anggaran--; n++;
      const q = await deps.jual(awal.ca, awal.q_token_raw);
      const now = deps.now();
      // baca ulang SINKRON sesudah await: baca-putuskan-tulis tanpa await di antaranya = atomik terhadap tick lain dalam proses ini
      const p = baca.get(id) as (typeof awal & { gagal_sejak: number | null }) | undefined;
      if (!p || p.status !== "aktif") continue;
      const umurJam = (now - p.masuk_pada) / 3_600_000;
      const keluar = p.arm === "np_riset" && !!keluarSesudah.get(p.ca, p.pada);
      if (!q.harga) {
        const gagalSejak = ruteMati(q.gagal) ? (p.gagal_sejak ?? now) : p.gagal_sejak;
        const tutup = umurJam >= MAKS_JAM_PEGANG ? `maks ${MAKS_JAM_PEGANG} jam (tanpa quote)` : keluar ? "putusan KELUAR (tanpa quote)"
          : gagalSejak !== null && ruteMati(q.gagal) && now - gagalSejak >= RUTE_MATI_MS ? "tanpa rute jual ≥ 30 mnt (rug)" : null;
        if (tutup) {
          db.prepare(`UPDATE riset_np_kertas SET status = 'tutup', sisa = 0, harga_terakhir = 0, n_jual = n_jual + 1, alasan = ?, keluar_pada = ?, terakhir_pada = ?, q_gagal = ?, gagal_sejak = ?
            WHERE id = ? AND status = 'aktif' AND n_jual = ?`).run(tutup, now, now, q.gagal, gagalSejak, id, p.n_jual);
        } else {
          db.prepare("UPDATE riset_np_kertas SET terakhir_pada = ?, q_gagal = ?, gagal_sejak = ? WHERE id = ? AND status = 'aktif'").run(now, q.gagal, gagalSejak, id);
        }
        continue;
      }
      const x = q.harga / p.harga_masuk;
      const puncak = Math.max(p.puncak_x ?? 0, x);
      const aksi: AksiKeluar = keluar ? { jual: p.sisa, alasan: "putusan KELUAR (thesis patah)", selesai: true } : langkahKeluarNp(p, x, umurJam);
      if (!aksi) {
        db.prepare("UPDATE riset_np_kertas SET harga_terakhir = ?, terakhir_pada = ?, sukses_pada = ?, puncak_x = ?, gagal_sejak = NULL, q_gagal = NULL WHERE id = ? AND status = 'aktif'")
          .run(q.harga, now, now, puncak, id);
        continue;
      }
      const jual = Math.min(aksi.jual, p.sisa);
      const sisa = aksi.selesai ? 0 : p.sisa - jual;
      db.prepare(`UPDATE riset_np_kertas SET harga_terakhir = ?, terakhir_pada = ?, sukses_pada = ?, puncak_x = ?, gagal_sejak = NULL, q_gagal = NULL, sisa = ?,
        realisasi = realisasi + ?, n_jual = n_jual + 1, tahap = tahap + ?, status = ?, alasan = ?, keluar_pada = CASE WHEN ? THEN ? ELSE keluar_pada END
        WHERE id = ? AND status = 'aktif' AND n_jual = ?`)
        .run(q.harga, now, now, puncak, sisa, (aksi.selesai ? p.sisa : jual) * x, aksi.selesai ? 0 : 1, sisa > 0 ? "aktif" : "tutup", aksi.alasan, sisa > 0 ? 0 : 1, now, id, p.n_jual);
    }
    const tanpaAktif = "NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = ? AND k.ca = riset_np.ca AND (k.pada = riset_np.putusan_pada OR k.status = 'aktif'))";
    // (2) ENTRY segar (≤ 60 mnt) → np_riset; quote gagal dicoba lagi tick berikut, lewat jendela → tidak_terisi (tercatat)
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, status, alasan) SELECT 'np_riset', ca, putusan_pada, 'tidak_terisi', 'ENTRY kedaluwarsa (quote gagal)'
      FROM riset_np WHERE putusan = 'ENTRY' AND putusan_pada BETWEEN ? AND ? AND ${tanpaAktif}`).run(nowMs - 6 * 3_600_000, nowMs - ENTRY_SEGAR_MS, "np_riset");
    const entry = db.prepare(`SELECT ca, putusan_pada FROM riset_np WHERE putusan = 'ENTRY' AND putusan_pada > ? AND ${tanpaAktif}`).all(nowMs - ENTRY_SEGAR_MS, "np_riset") as Array<{ ca: string; putusan_pada: number }>;
    for (const r of entry) {
      if (anggaran <= 0) break;
      anggaran--; n++;
      await bukaPosisi("np_riset", r.ca, r.putusan_pada, deps, { simpanGagal: false });
    }
    // (3) np_bayang: putusan PERTAMA per token (≤ 60 mnt) → masuk apa pun putusannya
    const bayang = db.prepare(`SELECT p.ca, p.putusan, p.pada FROM riset_np_putusan p WHERE p.id = (SELECT min(id) FROM riset_np_putusan q WHERE q.ca = p.ca)
      AND p.pada > ? AND p.putusan <> 'KELUAR' AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_bayang' AND k.ca = p.ca)`).all(nowMs - ENTRY_SEGAR_MS) as Array<{ ca: string; putusan: string; pada: number }>;
    for (const b of bayang) {
      if (anggaran <= 0) break;
      anggaran--; n++;
      await bukaPosisi("np_bayang", b.ca, b.pada, deps, { putusanAwal: b.putusan, simpanGagal: false });
    }
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, putusan_awal, status, alasan) SELECT 'np_bayang', p.ca, p.pada, p.putusan, 'tidak_terisi', 'quote beli gagal ≥ 60 mnt'
      FROM riset_np_putusan p WHERE p.id = (SELECT min(id) FROM riset_np_putusan q WHERE q.ca = p.ca) AND p.pada BETWEEN ? AND ? AND p.putusan <> 'KELUAR'
      AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_bayang' AND k.ca = p.ca)`).run(nowMs - 6 * 3_600_000, nowMs - ENTRY_SEGAR_MS);
    // (4) LIMIT: kedaluwarsa dicatat; yang berlaku dicek bergilir dengan sisa anggaran (satu quote = pemicu sekaligus harga isi)
    db.prepare(`INSERT OR IGNORE INTO riset_np_kertas (arm, ca, pada, status, alasan) SELECT 'np_riset', ca, putusan_pada, 'tidak_terisi', 'LIMIT kedaluwarsa'
      FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai <= ? AND ${tanpaAktif}`).run(nowMs, "np_riset");
    const limit = db.prepare(`SELECT ca, putusan_pada, limit_mc, supply FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ? AND supply > 0 AND ${tanpaAktif}
      ORDER BY COALESCE(limit_cek_pada, 0) LIMIT ?`).all(nowMs, "np_riset", Math.max(0, anggaran)) as Array<{ ca: string; putusan_pada: number; limit_mc: number; supply: number }>;
    for (const r of limit) {
      n++;
      const q = await deps.beli(r.ca, getConfig().ujiKertas.modalUsd);
      db.prepare("UPDATE riset_np SET limit_cek_pada = ? WHERE ca = ?").run(deps.now(), r.ca);
      if (q.harga && q.raw && q.harga <= r.limit_mc / r.supply) await bukaPosisi("np_riset", r.ca, r.putusan_pada, deps, { qSiap: q, simpanGagal: false });
    }
    return n;
  } finally {
    kertasBerjalan = false;
  }
}

/** Nilai bersih $ satu posisi. Posisi aktif dengan rute jual sedang mati dinilai 0 (bukan harga basi); penutup posisi terbuka ikut dihitung biaya. */
export function pnlPosisiNp(r: { harga_masuk: number | null; harga_terakhir: number | null; sisa: number; realisasi: number; n_jual: number; status: string; gagal_sejak?: number | null }, modal: number): number | null {
  if (!r.harga_masuk || r.status === "tidak_terisi") return null;
  const x = r.status === "aktif" && r.gagal_sejak ? 0 : r.harga_terakhir ? r.harga_terakhir / r.harga_masuk : 0;
  const nTx = 1 + r.n_jual + (r.status === "aktif" && r.sisa > 0 ? 1 : 0);
  return (r.realisasi + r.sisa * x) * modal - modal - BIAYA_TX_USD * nTx;
}

type BarisPosisi = { ca: string; harga_masuk: number | null; harga_terakhir: number | null; sisa: number; realisasi: number; n_jual: number; status: string; gagal_sejak: number | null };
const rata = (a: number[]): number => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : NaN);
export function ringkasRisetNp(nowMs = Date.now()): string {
  const cfg = getConfig();
  const db = getDb();
  const modal = cfg.ujiKertas.modalUsd;
  const c = db.prepare("SELECT count(*) n, sum(gerbang_lolos) lolos, sum(n_didaftar > 0) didaftar FROM riset_np").get() as { n: number; lolos: number | null; didaftar: number | null };
  const pu = db.prepare("SELECT count(DISTINCT ca) diriset, sum(putusan IN ('ENTRY','LIMIT')) masuk FROM riset_np_putusan").get() as { diriset: number; masuk: number | null };
  const radar = kvGetJson<{ pada?: number; nRank?: number; galat?: string | null } | null>("riset_np_radar", null);
  const baris = [`\n<b>Riset new pair</b> (${cfg.risetNp.aktif ? "aktif" : "mati"}; radar ${radar?.pada ? `${Math.round((nowMs - radar.pada) / 60000)} mnt lalu, rank ${radar.nRank}${radar.galat ? `, GALAT ${radar.galat}` : ""}` : "belum jalan"})`,
    `${c.n} token terlihat · ${c.lolos ?? 0} lolos gerbang · ${c.didaftar ?? 0} ditampilkan ke riset · ${pu.diriset} diriset · ${pu.masuk ?? 0} putusan ENTRY/LIMIT`];
  const hasilArm: Record<string, Map<string, number>> = {};
  for (const arm of ["np_mek", "np_bayang", "np_riset"] as ArmNp[]) {
    const rows = db.prepare("SELECT * FROM riset_np_kertas WHERE arm = ?").all(arm) as BarisPosisi[];
    const st: Record<string, number> = {};
    const nilai: number[] = [];
    hasilArm[arm] = new Map();
    for (const r of rows) {
      st[r.status] = (st[r.status] ?? 0) + 1;
      const v = pnlPosisiNp(r, modal);
      if (v === null) continue;
      nilai.push(v);
      hasilArm[arm]!.set(r.ca, (hasilArm[arm]!.get(r.ca) ?? 0) + v);
    }
    const urut = [...nilai].sort((p, q) => p - q);
    const total = nilai.reduce((p, q) => p + q, 0);
    baris.push(`${arm}: ${Object.entries(st).map(([k, v]) => `${k} ${v}`).join(", ") || "-"} · PnL $${total.toFixed(2)}` +
      (nilai.length ? ` · rata ${(rata(nilai) / modal * 100).toFixed(0)}% · median ${(urut[urut.length >> 1]! / modal * 100).toFixed(0)}% · tanpa-2 $${urut.slice(0, -2).reduce((p, q) => p + q, 0).toFixed(2)} · menang ${Math.round(nilai.filter((v) => v > 0).length / nilai.length * 100)}%` : ""));
  }
  const pasang = [...hasilArm.np_riset!.keys()].filter((ca) => hasilArm.np_bayang!.has(ca)).map((ca) => hasilArm.np_riset!.get(ca)! - hasilArm.np_bayang!.get(ca)!);
  if (pasang.length) baris.push(`berpasangan np_riset − np_bayang (token sama): n ${pasang.length} · rata $${rata(pasang).toFixed(2)}`);
  return baris.join("\n");
}

/** CLI riset: kandidat antre ≤ 3 jam (dicatat sebagai sudah ditampilkan), PANTAU ≤ 24 jam, LIMIT menunggu, posisi np_riset aktif. */
export function daftarKandidatNp(n: number, nowMs = Date.now()): { radar: unknown; kandidat: Array<Record<string, unknown>>; pantau: unknown[]; limitTunggu: unknown[]; posisi: unknown[] } {
  const db = getDb();
  const kandidat = db.prepare(`SELECT ca, symbol, name, round((? - dibuat_pada) / 60000.0) umur_mnt, round(mc) mc, round(vol1h) vol1h, holders, top10, bundler, rug, sniper, smart,
    renowned, dev_hold, tw_token_count, twitter, website, telegram, launchpad, creator, round(skor, 1) skor FROM riset_np
    WHERE status = 'antri' AND gerbang_lolos = 1 AND pertama_pada > ? ORDER BY skor DESC LIMIT ?`).all(nowMs, nowMs - JENDELA_DAFTAR_MS, n) as Array<Record<string, unknown>>;
  const tandai = db.prepare("UPDATE riset_np SET didaftar_pada = COALESCE(didaftar_pada, ?), n_didaftar = n_didaftar + 1 WHERE ca = ?");
  db.transaction(() => { for (const k of kandidat) tandai.run(nowMs, k.ca); })();
  const pantau = db.prepare(`SELECT ca, symbol, round((? - dibuat_pada) / 60000.0) umur_mnt, round(mc) mc_awal, twitter, website, creator, putusan_pada, thesis, invalidasi
    FROM riset_np WHERE putusan = 'PANTAU' AND pertama_pada > ? ORDER BY putusan_pada LIMIT ?`).all(nowMs, nowMs - JENDELA_SEMESTA_MS, n);
  const limitTunggu = db.prepare(`SELECT ca, symbol, round(limit_mc) limit_mc, limit_sampai, thesis FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ?
    AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_riset' AND k.ca = riset_np.ca AND (k.pada = riset_np.putusan_pada OR k.status = 'aktif'))`).all(nowMs);
  const posisi = db.prepare(`SELECT k.ca, n.symbol, k.harga_masuk, k.harga_terakhir, round(k.harga_terakhir / k.harga_masuk, 2) x, round(k.puncak_x, 2) puncak_x, k.tahap, k.sisa,
    round((? - k.masuk_pada) / 3600000.0, 1) umur_jam, k.q_gagal, k.gagal_sejak, n.thesis, n.invalidasi
    FROM riset_np_kertas k JOIN riset_np n ON n.ca = k.ca WHERE k.arm = 'np_riset' AND k.status = 'aktif'`).all(nowMs);
  return { radar: kvGetJson("riset_np_radar", null), kandidat, pantau, limitTunggu, posisi };
}

export interface PutusanMasuk { ca: string; putusan: PutusanNp; skor?: number; thesis?: string; invalidasi?: string; sumber?: string[]; limitMc?: number; berlakuJam?: number }
/** CLI riset: validasi SEMUA dulu, lalu tulis dalam satu transaksi (pembaca WAL di proses bot melihat seluruh batch atau tidak sama sekali). */
export function terapkanPutusanNp(daftar: unknown, nowMs = Date.now()): { ok: number; tolak: string[] } {
  const db = getDb();
  const tolak: string[] = [];
  if (!Array.isArray(daftar)) return { ok: 0, tolak: ["bukan array"] };
  const baca = db.prepare("SELECT gerbang_lolos, gerbang_alasan, pertama_pada FROM riset_np WHERE ca = ?");
  const nLimitHidup = (db.prepare(`SELECT count(*) n FROM riset_np WHERE putusan = 'LIMIT' AND limit_sampai > ?
    AND NOT EXISTS (SELECT 1 FROM riset_np_kertas k WHERE k.arm = 'np_riset' AND k.ca = riset_np.ca AND k.pada = riset_np.putusan_pada)`).get(nowMs) as { n: number }).n;
  let limitBaru = 0;
  const sah: Array<PutusanMasuk & { limitSampai: number | null }> = [];
  const angka = (v: unknown): boolean => v === undefined || (typeof v === "number" && Number.isFinite(v));
  for (const x of daftar as Array<Record<string, unknown>>) {
    const p = x as unknown as PutusanMasuk;
    if (!x || typeof x !== "object" || typeof p.ca !== "string" || !p.ca) { tolak.push(`item cacat: ${JSON.stringify(x).slice(0, 80)}`); continue; }
    if (!PUTUSAN_SAH.includes(p.putusan)) { tolak.push(`${p.ca}: putusan ${String(p.putusan)}`); continue; }
    if (!angka(p.skor) || !angka(p.limitMc) || !angka(p.berlakuJam) || (p.thesis !== undefined && typeof p.thesis !== "string") || (p.invalidasi !== undefined && typeof p.invalidasi !== "string")
      || (p.sumber !== undefined && !(Array.isArray(p.sumber) && p.sumber.every((s) => typeof s === "string")))) { tolak.push(`${p.ca}: tipe kolom salah`); continue; }
    const r = baca.get(p.ca) as { gerbang_lolos: number; gerbang_alasan: string | null; pertama_pada: number } | undefined;
    if (!r) { tolak.push(`${p.ca}: tidak ada di riset_np`); continue; }
    if ((p.putusan === "ENTRY" || p.putusan === "LIMIT") && r.gerbang_lolos !== 1) { tolak.push(`${p.ca}: luar semesta — gagal gerbang (${r.gerbang_alasan ?? "?"})`); continue; }
    if (p.putusan !== "KELUAR" && p.putusan !== "HINDARI" && r.pertama_pada <= nowMs - JENDELA_SEMESTA_MS) { tolak.push(`${p.ca}: luar semesta — > 24 j sejak terlihat`); continue; }
    let limitSampai: number | null = null;
    if (p.putusan === "LIMIT") {
      if (!(p.limitMc && p.limitMc > 0)) { tolak.push(`${p.ca}: LIMIT tanpa limitMc`); continue; }
      if (nLimitHidup + limitBaru >= getConfig().risetNp.maksLimitAktif) { tolak.push(`${p.ca}: LIMIT aktif sudah ${getConfig().risetNp.maksLimitAktif}`); continue; }
      limitBaru++;
      limitSampai = nowMs + Math.min(24, Math.max(0.5, p.berlakuJam ?? 6)) * 3_600_000;
    }
    sah.push({ ...p, limitSampai });
  }
  const upd = db.prepare(`UPDATE riset_np SET status = 'diriset', putusan = ?, putusan_pada = ?, putusan_skor = ?, thesis = ?, invalidasi = ?, sumber_json = ?,
    limit_mc = ?, limit_sampai = ?, limit_cek_pada = NULL WHERE ca = ?`);
  const log = db.prepare("INSERT INTO riset_np_putusan (ca, putusan, pada, skor, thesis, invalidasi, sumber_json, limit_mc, limit_sampai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    for (const p of sah) {
      const thesis = (p.thesis ?? "").slice(0, 1500), inval = (p.invalidasi ?? "").slice(0, 500), sumber = JSON.stringify(p.sumber ?? []).slice(0, 3000);
      const lmc = p.putusan === "LIMIT" ? p.limitMc! : null;
      upd.run(p.putusan, nowMs, p.skor ?? null, thesis, inval, sumber, lmc, p.limitSampai, p.ca);
      log.run(p.ca, p.putusan, nowMs, p.skor ?? null, thesis, inval, sumber, lmc, p.limitSampai);
    }
  }).immediate();
  return { ok: sah.length, tolak };
}
