// SINYAL CONVICTION (23 Sep 2026, perintah pemilik) → topik 💎 CONVICTION di grup GanCrypto.
// Sumber: alert beli/jual KOL copyfomo (kol_alert) + thesis KOL (thesis_kol copyfomo + thesis fomoleaderboardfeed di buku_call). Tiga pemicu (backtest 3–23 Sep, 20 hari):
//   📉 AVERAGING  — KOL yang sudah ≥ 3× beli & BELUM PERNAH jual membeli lagi di MC ≤ 50 % dari MC beli tertingginya
//                   (pola RugDalio di ALLINU: 39 beli, 0 jual, tetap beli 1,2M → 305k lalu naik ke 26M)
//   👥 KONFLUENSI — ≥ 2 KOL berbeda beli token yang sama dalam 30 mnt (ALLINU: KOL ke-2 masuk di 961k)
//   ⭐ KOL BAGUS  — KOL terbukti (config conviction.kolBagus) beli ke-3 tanpa jual
// Sebelum kartu dikirim, SARINGAN PERTAMA (1–4 panggilan GMGN, di-cache per token): rug keras, bot/degen, bundler,
// top-10, perputaran bot (konsentrasi 50 wallet tersibuk), scam transfer-in, global fee (Solana new pair).
// Token yang DITOLAK tidak dikirim, tidak dilacak, tidak disimpan — hanya dihitung per hari per alasan (kv).
// Kartu yang lolos juga dicatat ke buku_call (sumber 'conviction') supaya hasilnya dinilai otomatis.
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchSecurityOpen, fetchTokenInfo, fetchTopHoldersMentah, fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { alasanScamTransferIn, ringkasTransferIn, TAG_KOL } from "../keputusan/scamTransferIn.js";
import { nilaiHolderNewPair, type HolderMentah } from "./bukuCallWallet.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { teksSisaBanyak } from "./sisaBagOnchain.js";
import { adaTanggaAktif, tambahTanggaKol } from "./tanggaKol.js";
import { levelSupport, type DepsLevelSr } from "./levelSupport.js";
import { logger } from "../util/logger.js";
import { bacaRaporKol, type RaporKol } from "./kolRapor.js";
import { ambilPosisi, teksPosisi } from "./posisiKol.js";
import { antreXRiset } from "./xRiset.js";

/** Label rapor pendek untuk nama KOL di kartu: ⭐ bagus / 🗑 sampah / ⚡ cepat jual / netral / (kosong bila data kurang). */
export function labelPendek(r: RaporKol | undefined): string {
  if (!r) return "";
  const n = `(n${r.nDinilai})`;
  return r.label === "bagus" ? ` ⭐bagus${n}` : r.label === "sampah" ? ` 🗑sampah${n}` : r.label === "cepatJual" ? ` ⚡cepat jual${n}` : r.label === "netral" ? ` ·netral${n}` : "";
}

export interface AlertKol { id: number; pada: number; handle: string; arah: string; chain: string | null; ca: string | null; symbol: string | null; size_usd: number | null; mcap_usd: number | null }
export const isBeli = (a: { arah: string }) => /^(beli|buy)$/i.test(a.arah);
/** Sampel deterministik 1/3 per CA (hash FNV-1a) untuk arm pembanding paper conv_a. */
export function sampelSepertiga(ca: string): boolean { let h = 2166136261; for (let i = 0; i < ca.length; i++) { h ^= ca.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 3 === 0; }
export const isJual = (a: { arah: string }) => /^(jual|sell)$/i.test(a.arah);

export interface KolRingkas { handle: string; nBeli: number; nJual: number; usd: number; mcMaks: number | null; mcMin: number | null; bagus: boolean; pertama: number }
export interface OpsiPemicu { minBeliAveraging: number; averagingMaksPct: number; konfluensiMenit: number; minKolKonfluensi: number; konfluensiAMenit?: number }
export interface HasilPemicu { pemicu: Array<{ jenis: "averaging" | "konfluensi" | "kolBagus" | "inti"; teks: string }>; kol: KolRingkas[]; nKolJendela: number }

const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);

/**
 * FUNGSI MURNI: semua alert token ini sampai & termasuk `baru` (urut waktu) → pemicu yang menyala OLEH alert `baru`.
 * Tanpa look-ahead: hanya alert dengan pada ≤ baru.pada yang dipakai.
 */
export function evaluasiPemicu(alerts: AlertKol[], baru: AlertKol, kolBagus: Set<string>, o: OpsiPemicu, ikut: Set<string> = new Set(), kelasA?: Set<string>): HasilPemicu {
  const sebelum = alerts.filter((a) => a.pada <= baru.pada && a.id !== baru.id).sort((a, b) => a.pada - b.pada || a.id - b.id);
  const semua = [...sebelum, baru];
  const per = new Map<string, KolRingkas>();
  for (const a of semua) {
    const h = a.handle; const r = per.get(h) ?? { handle: h, nBeli: 0, nJual: 0, usd: 0, mcMaks: null, mcMin: null, bagus: kolBagus.has(h.toLowerCase()), pertama: a.pada };
    if (isBeli(a)) { r.nBeli++; r.usd += a.size_usd ?? 0; if (a.mcap_usd) { r.mcMaks = Math.max(r.mcMaks ?? 0, a.mcap_usd); r.mcMin = Math.min(r.mcMin ?? Infinity, a.mcap_usd); } }
    else if (isJual(a)) r.nJual++;
    per.set(h, r);
  }
  const out: HasilPemicu = { pemicu: [], kol: [...per.values()].sort((a, b) => Number(b.bagus) - Number(a.bagus) || b.usd - a.usd), nKolJendela: 0 };
  if (!isBeli(baru)) return out;
  const saya = sebelum.filter((a) => a.handle === baru.handle);
  const nBeliSaya = saya.filter(isBeli).length + 1, jualSaya = saya.some(isJual);
  const mcMaksSebelum = Math.max(0, ...saya.filter(isBeli).map((a) => a.mcap_usd ?? 0));
  // 2 Okt (boss): bila kelasA diberikan, hanya trader kelas A yang bisa memicu conviction (trader bodoh beli bareng ≠ conviction)
  const A = (h: string) => !kelasA || kelasA.has(h.toLowerCase());
  const batasA = baru.pada - (o.konfluensiAMenit ?? 360) * 60_000;
  const aJendela = kelasA ? new Set(semua.filter((x) => isBeli(x) && x.pada >= batasA && kelasA.has(x.handle.toLowerCase())).map((x) => x.handle)) : null;
  if (A(baru.handle) && nBeliSaya >= o.minBeliAveraging && !jualSaya && baru.mcap_usd && mcMaksSebelum && baru.mcap_usd <= mcMaksSebelum * (o.averagingMaksPct / 100)) {
    out.pemicu.push({ jenis: "averaging", teks: `📉 <b>${baru.handle}</b> averaging: beli ke-${nBeliSaya} di MC ${k$(baru.mcap_usd)} (≤${o.averagingMaksPct}% dari beli tertingginya ${k$(mcMaksSebelum)}), belum ada jual teramati` });
  }
  const batas = baru.pada - o.konfluensiMenit * 60_000;
  const kolJendela = new Set(semua.filter((a) => isBeli(a) && a.pada >= batas).map((a) => a.handle));
  out.nKolJendela = kolJendela.size;
  const barusMasuk = !saya.some((a) => isBeli(a) && a.pada >= batas); // KOL ini baru masuk di jendela → jumlah KOL bertambah
  if (aJendela) {
    const barusMasukA = !saya.some((a) => isBeli(a) && a.pada >= batasA);
    if (A(baru.handle) && aJendela.size >= o.minKolKonfluensi && barusMasukA)
      out.pemicu.push({ jenis: "konfluensi", teks: `👥 ${aJendela.size} trader KELAS A masuk dalam ${Math.round((o.konfluensiAMenit ?? 360) / 60)} jam: ${[...aJendela].join(", ")}` });
  } else if (kolJendela.size >= o.minKolKonfluensi && barusMasuk) {
    out.pemicu.push({ jenis: "konfluensi", teks: `👥 ${kolJendela.size} KOL masuk dalam ${o.konfluensiMenit} mnt: ${[...kolJendela].join(", ")}` });
  }
  // TRADER INTI / KOL IKUT (26 Sep 2026, pemilik: "Trader inti 1x beli tetap masukkan. Resell, rodotfun juga ... Kalau dia nambah juga
  // keluar lagi"): SETIAP beli handle ini = pemicu (beli pertama = masuk, berikutnya = menambah). Untuk prediksi pemilik, bukan hasil uji.
  // kelas A: beli pertama hanya dihitung conviction bila trader kelas A lain sudah masuk dalam jendela; menambah = conviction
  if (ikut.has(baru.handle.toLowerCase()) && (!aJendela || (A(baru.handle) && (nBeliSaya >= 2 || aJendela.size >= 2)))) {
    const usd = baru.size_usd ? ` ${Math.round(baru.size_usd).toLocaleString("en-US")}` : "";
    out.pemicu.push({ jenis: "inti", teks: nBeliSaya === 1
      ? `🔹 <b>${baru.handle}</b> (trader inti) MASUK: beli pertama${usd} di MC ${k$(baru.mcap_usd)}`
      : `🔹 <b>${baru.handle}</b> (trader inti) MENAMBAH: beli ke-${nBeliSaya}${usd} di MC ${k$(baru.mcap_usd)} (beli pertama MC ${k$(saya.find(isBeli)?.mcap_usd)})${jualSaya ? " · ⚠ pernah jual sebelumnya" : ""}` });
  }
  if (kolBagus.has(baru.handle.toLowerCase()) && nBeliSaya === 3 && !jualSaya) {
    out.pemicu.push({ jenis: "kolBagus", teks: `⭐ <b>${baru.handle}</b> (KOL terbukti) beli ke-3 tanpa jual` });
  }
  return out;
}

/**
 * FUNGSI MURNI — pemicu paper "rh_avg2" (26 Sep 2026, backtest 14 hari RH n107: masuk di beli ke-2 KOL yang sama, MC ≤ 1,1× beli
 * ke-1, jual semua di 2× / akhir 72 j → +$80 per $1.070, tanpa 2 terbaik +$60): `baru` = beli KE-2 handle ini atas token, beli
 * ke-1 ≥ 1 mnt dan ≤ 6 j sebelumnya, tanpa jual handle ini di antaranya, MC beli ke-2 ≤ 1,1× MC beli ke-1. Tanpa look-ahead.
 */
export function pemicuAvg2(semua: AlertKol[], baru: AlertKol): boolean {
  if (!isBeli(baru) || !baru.mcap_usd) return false;
  const saya = semua.filter((x) => x.handle === baru.handle && x.id !== baru.id && x.pada <= baru.pada).sort((a, b) => a.pada - b.pada);
  if (saya.some(isJual)) return false;
  const beli = saya.filter(isBeli).filter((x, i, arr) => i === 0 || x.pada - arr[i - 1]!.pada >= 60_000); // alert ganda < 1 mnt = satu beli
  if (beli.length !== 1) return false;
  const b1 = beli[0]!, jeda = baru.pada - b1.pada;
  return jeda >= 60_000 && jeda <= 6 * 3_600_000 && !!b1.mcap_usd && baru.mcap_usd <= b1.mcap_usd * 1.1;
}

/** FUNGSI MURNI: jumlah KOL BERBEDA yang membeli token ini dalam jendela [sampai − jendelaMs, sampai] (tanpa look-ahead). */
export function nKolBeli(semua: AlertKol[], sampai: number, jendelaMs: number): number {
  return new Set(semua.filter((x) => isBeli(x) && x.pada <= sampai && x.pada >= sampai - jendelaMs).map((x) => x.handle.toLowerCase())).size;
}

/** FUNGSI MURNI: token layak diriset X? ≥ minKol KOL berbeda beli, atau total beli semua KOL ≥ minBeli. */
export function layakXRiset(kol: KolRingkas[], minKol: number, minBeli: number): boolean {
  const beli = kol.filter((k) => k.nBeli > 0);
  return beli.length >= minKol || beli.reduce((x, k) => x + k.nBeli, 0) >= minBeli;
}

// ============================================================================
// Saringan pertama
// ============================================================================
export interface HasilSaringan { lolos: boolean; alasan: string[]; label: string[]; mcap: number | null; umurMenit: number | null; newPair: boolean; traders: Array<Record<string, unknown>>; symbol: string | null }

/** FUNGSI MURNI atas data GMGN yang sudah diambil (diuji terpisah). */
export function nilaiSaringan(
  d: { sec: { isHoneypot: boolean | null; buyTaxPct: number | null; sellTaxPct: number | null; isMintable: boolean | null; freezeAuthority: boolean | null; mintAuthority: boolean | null } | null;
       info: { raw: Record<string, unknown>; mcap: number | null; price: number | null } | null; traders: Array<Record<string, unknown>> | null; chain: string; nowMs: number },
  b: { botDegenMaks: number; bundlerMaks: number; top10Maks: number; konsentrasiTop50Maks: number; feeSolPer10kMin: number; newPairJam: number; botDegenTolak?: boolean; feeTolak?: boolean },
): Omit<HasilSaringan, "traders" | "symbol"> {
  const alasan: string[] = [], label: string[] = [];
  const n = (v: unknown) => { const x = Number(v); return v === null || v === undefined || v === "" || !Number.isFinite(x) ? null : x; };
  const s = d.sec;
  if (s?.isHoneypot) alasan.push("honeypot");
  if ((s?.buyTaxPct ?? 0) > 10 || (s?.sellTaxPct ?? 0) > 10) alasan.push("pajak > 10%");
  if (s?.mintAuthority === true || (d.chain !== "solana" && s?.isMintable === true)) alasan.push("mint aktif");
  if (s?.freezeAuthority === true) alasan.push("freeze aktif");
  const raw = d.info?.raw ?? {}, stat = (raw.stat ?? {}) as Record<string, unknown>, harga = (raw.price ?? {}) as Record<string, unknown>;
  const bot = n(stat.bot_degen_rate), bundler = n(stat.top_bundler_trader_percentage), top10 = n(stat.top_10_holder_rate);
  // 26 Sep audit lilin (token ditolak 47 % ≥2× vs lolos 27 %): bot/degen & global fee boleh jadi PERINGATAN saja (botDegenTolak/feeTolak false)
  if (bot !== null) { if (bot >= b.botDegenMaks) (b.botDegenTolak === false ? label : alasan).push(`bot/degen ${(bot * 100).toFixed(0)}%${b.botDegenTolak === false ? " ⚠" : ""}`); else if (bot >= 0.5) label.push(`bot/degen ${(bot * 100).toFixed(0)}%`); }
  if (bundler !== null) { if (bundler >= b.bundlerMaks) alasan.push(`bundler ${(bundler * 100).toFixed(0)}%`); else if (bundler >= 0.3) label.push(`bundler ${(bundler * 100).toFixed(0)}%`); }
  if (top10 !== null) { if (top10 >= b.top10Maks) alasan.push(`top-10 ${(top10 * 100).toFixed(0)}%`); else if (top10 >= 0.3) label.push(`top-10 ${(top10 * 100).toFixed(0)}%`); }
  const lahirS = n(raw.creation_timestamp) || n((raw.pool as Record<string, unknown> | undefined)?.creation_timestamp) || n(raw.open_timestamp);
  const umurMenit = lahirS ? (d.nowMs - lahirS * 1000) / 60_000 : null;
  const newPair = umurMenit !== null && umurMenit < b.newPairJam * 60;
  const mcap = d.info?.mcap ?? (d.info?.price && n(raw.circulating_supply) ? d.info.price * n(raw.circulating_supply)! : null);
  // perputaran bot (kalibrasi 9 Sep: bot 54–56 %, kerumunan asli 15–19 %): porsi transaksi 50 wallet tersibuk dari
  // top trader ÷ swap 24 j — hanya bermakna untuk token < 24 j (swap 24 j ≈ seluruh riwayat).
  const swaps24 = n(harga.swaps_24h);
  if (d.traders && swaps24 && umurMenit !== null && umurMenit < 24 * 60) {
    const tx = d.traders.map((t) => (n(t.buy_tx_count_cur) ?? 0) + (n(t.sell_tx_count_cur) ?? 0)).sort((a, c) => c - a);
    const kons = tx.slice(0, 50).reduce((a, c) => a + c, 0) / swaps24;
    if (kons >= b.konsentrasiTop50Maks) alasan.push(`perputaran bot: 50 wallet = ${(Math.min(kons, 1) * 100).toFixed(0)}% transaksi`);
  }
  if (d.traders) {
    const r = ringkasTransferIn(d.traders.filter((t) => t.address).map((t) => {
      const bal = n(t.amount_cur) ?? 0, buyTx = n(t.buy_tx_count_cur);
      const tags = [...new Set([...(Array.isArray(t.tags) ? t.tags : []), ...(Array.isArray(t.maker_token_tags) ? t.maker_token_tags : [])].map(String))];
      return { address: String(t.address), buyTx, tags, kol: tags.some((x) => TAG_KOL.test(x)), didebu: (buyTx ?? 0) === 0 && ((n(t.transfer_in_count) ?? 0) > 0 || bal > 0) };
    }));
    const scam = alasanScamTransferIn(r);
    if (scam) alasan.push(`scam transfer-in (${scam})`);
  }
  const fee = n(raw.total_fee);
  if (d.chain === "solana" && fee !== null && mcap) {
    const f10k = fee / (mcap / 10_000);
    if (f10k < b.feeSolPer10kMin) { if (newPair && b.feeTolak !== false) alasan.push(`global fee ${f10k.toFixed(2)} SOL/$10k MC`); else if (newPair) label.push(`global fee rendah ${f10k.toFixed(2)} SOL/$10k ⚠ new pair`); else label.push(`global fee rendah ${f10k.toFixed(2)} SOL/$10k`); }
    else label.push(`global fee ${f10k.toFixed(1)} SOL/$10k ✅`);
  }
  return { lolos: alasan.length === 0, alasan, label, mcap, umurMenit, newPair };
}

// ============================================================================
// PRAREGISTRASI "TANPA KEJAR" (24 Sep 2026, docs/riset/skrip/konviksi-bt/PRAREG-TANPA-KEJAR.md): backtest F4
// (docs/riset/skrip/konviksi-bt/HASIL-KEJAR.md) menemukan kartu yang muncul sesudah harga naik > 50 % dalam 60 mnt
// sebelumnya hasilnya jauh lebih buruk di Robinhood (+18,5 % → −41,2 % monoton). Grup ujiKertas dengan maksNaik1jPct
// mengunci aturan ini SEBELUM diuji maju: catat kartu hanya bila kenaikan 60 mnt ≤ ambang (data kurang = lewati).
// ============================================================================

/** FUNGSI MURNI: kenaikan harga dalam persen dari `harga60mntLalu` ke `hargaSekarang` (null = data tidak valid). */
export function naik1jPct(hargaSekarang: number, harga60mntLalu: number): number | null {
  if (!(hargaSekarang > 0) || !(harga60mntLalu > 0)) return null;
  return (hargaSekarang / harga60mntLalu - 1) * 100;
}

/**
 * DB, tanpa jaringan: kenaikan harga 60 mnt sebelum `nowMs` dari token_snapshots (indeks token_id+ts), tanpa look-ahead.
 * Toleransi: snapshot "sekarang" paling tua 10 mnt sebelum nowMs; snapshot "60 mnt lalu" dalam rentang 45–90 mnt
 * sebelum nowMs (dipilih yang paling dekat ke tanda 60 mnt). Di luar toleransi atau data hilang → null.
 */
export function hitungNaik1j(chain: string, ca: string, nowMs: number): number | null {
  const db = getDb();
  const tok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { id: number } | undefined;
  if (!tok) return null;
  const sekarang = db.prepare(`SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts DESC LIMIT 1`)
    .get(tok.id, nowMs, nowMs - 10 * 60_000) as { price_usd: number } | undefined;
  if (!sekarang) return null;
  const target = nowMs - 60 * 60_000, lo = nowMs - 90 * 60_000, hi = nowMs - 45 * 60_000;
  const dulu = db.prepare(`SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ABS(ts - ?) ASC LIMIT 1`)
    .get(tok.id, lo, hi, target) as { price_usd: number } | undefined;
  if (!dulu) return null;
  return naik1jPct(sekarang.price_usd, dulu.price_usd);
}

/** FUNGSI MURNI: keputusan catat/lewati untuk grup ber-`maksNaik1jPct` (null = grup lama, selalu catat, perilaku tidak berubah). */
export function bolehCatatTk(maksNaik1jPct: number | null, naik1j: number | null): { catat: boolean; alasanLewat: string | null } {
  if (maksNaik1jPct === null) return { catat: true, alasanLewat: null };
  if (naik1j === null) return { catat: false, alasanLewat: "data kurang" };
  if (naik1j > maksNaik1jPct) return { catat: false, alasanLewat: `naik ${naik1j.toFixed(0)}%` };
  return { catat: true, alasanLewat: null };
}

// ============================================================================
// SARINGAN CHAIN & JAM WIB (24 Sep 2026, docs/riset/skrip/konviksi-bt/HASIL-JAM-TAMBAH.md): kartu conviction Solana
// jam 21:00–07:00 WIB (n 226, rata-rata +26,5 %, matang +121 %) jauh lebih baik dari 07:00–21:00 (−8,7 %); bootstrap
// selisih +35 pp (CI90 [+18,6; +53,8], hipotesis ditulis sebelum data). Robinhood tidak signifikan → saringan opsional
// per grup, tidak mengubah grup lama (chains/jamWib null/absen = tanpa saringan).
// ============================================================================
export interface JendelaJamWib { dari: number; sampai: number }

/**
 * FUNGSI MURNI: apakah `nowMs` (epoch ms UTC) jatuh dalam jendela jam WIB [dari, sampai) (WIB = UTC+7).
 * Jendela melewati tengah malam bila dari > sampai (mis. {dari:21, sampai:7} = 21:00–06:59 WIB). null = tanpa saringan (selalu true).
 */
export function dalamJamWib(nowMs: number, jendela: JendelaJamWib | null): boolean {
  if (!jendela) return true;
  const jamWib = Math.floor(((nowMs + 7 * 3_600_000) % 86_400_000) / 3_600_000);
  return jendela.dari <= jendela.sampai ? jamWib >= jendela.dari && jamWib < jendela.sampai : jamWib >= jendela.dari || jamWib < jendela.sampai;
}

/** FUNGSI MURNI: keputusan catat/lewati gabungan untuk grup ujiKertas — chain, jam WIB, lalu maksNaik1jPct (TANPA KEJAR). */
export function bolehCatatGrup(
  g: { maksNaik1jPct: number | null; chains?: string[] | null; jamWib?: JendelaJamWib | null },
  chain: string,
  nowMs: number,
  naik1j: number | null,
): { catat: boolean; alasanLewat: string | null } {
  if (g.chains && !g.chains.includes(chain)) return { catat: false, alasanLewat: "chain" };
  if (!dalamJamWib(nowMs, g.jamWib ?? null)) return { catat: false, alasanLewat: "jam" };
  return bolehCatatTk(g.maksNaik1jPct, naik1j);
}

/** Jejak "dilewati" TANPA KEJAR: hitungan per grup per alasan per hari (kv), supaya penyebut terukur tanpa tabel baru. */
function catatDilewatiTk(grup: string, alasanLewat: string, nowMs: number): void {
  const k = `conviction_tk_dilewati_${tanggal(nowMs)}`;
  const j = kvGetJson<Record<string, number>>(k, {});
  const kunci = `${grup}|${alasanLewat.replace(/\s*-?\d+%.*$/, "").trim()}`; // "naik 82%" → "naik" (bucket per alasan, bukan per angka)
  j[kunci] = (j[kunci] ?? 0) + 1;
  kvSetJson(k, j);
}

// ============================================================================
// Job
// ============================================================================
const tunggu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tanggal = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

function hitungTolak(alasan: string[], nowMs: number): void {
  const k = `conviction_tolak_${tanggal(nowMs)}`;
  const j = kvGetJson<Record<string, number>>(k, {});
  for (const a of alasan) { const kunci = a.replace(/\s*\d+(\.\d+)?%.*$/, "").replace(/\(.*$/, "").trim(); j[kunci] = (j[kunci] ?? 0) + 1; }
  j.total = (j.total ?? 0) + 1;
  kvSetJson(k, j);
}

export async function saring(chain: string, ca: string, nowMs: number): Promise<HasilSaringan> {
  const cfg = getConfig().conviction;
  // SUPER CEPAT (pemilik 23 Sep): tiga panggilan GMGN PARALEL (±1 dtk), bukan berurutan dengan jeda 1,5 dtk (±5 dtk).
  const [sec, info, traders] = await Promise.all([
    fetchSecurityOpen(chain as Chain, ca).catch(() => null),
    fetchTokenInfo(chain as Chain, ca, 0).catch(() => null),
    fetchTopTradersMentah(chain as Chain, ca, 100).catch(() => null),
  ]);
  const h = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain, nowMs }, { ...cfg.saringan, newPairJam: getConfig().bukuCall.wallet.newPairJam });
  const raw = (info?.raw ?? {}) as Record<string, unknown>;
  return { ...h, traders: traders ?? [], symbol: (raw.symbol as string) ?? null };
}

/**
 * UJI $20 PEMILIK (25 Sep 2026; revisi malam atas perintah pemilik): kartu CONVICTION → baris tangga_kol sumber "conviction"
 * (berlaku 7 hari) dengan level = ZONA SUPPORT grafik 4H di bawah harga sekarang (belajar/levelSupport.ts: ≤ 3 zona, terdekat →
 * terdalam, batas atas zona × supply) dan porsi DCA Jewawut 10/20/70 (pemilik; 2 zona → 30/70, 1 zona → 100 = ASUMSI peneliti,
 * belum diputuskan pemilik — lihat tanggaKol.ts porsiDca). TIDAK ADA level persen dari
 * MC kartu: tanpa zona support / lilin kurang / data tak terbaca → tidak ada tangga (alasan dicatat di log). Hanya bila chain di
 * tanggaLive.dariConvictionChains. `deps` = lilin & harga tiruan untuk uji. Tidak pernah melempar.
 */
export async function buatTanggaConviction(
  o: { chain: string; ca: string; simbol: string | null; catatan: string; nowMs: number },
  deps: Partial<DepsLevelSr> = {},
): Promise<{ ok: boolean; alasan: string; levelMc?: number[]; porsi?: number[] }> {
  try {
    if (!getConfig().tanggaLive.dariConvictionChains.includes(o.chain as never)) return { ok: false, alasan: `chain ${o.chain} tidak di tanggaLive.dariConvictionChains` };
    if (adaTanggaAktif("conviction", o.chain, o.ca)) return { ok: false, alasan: "tangga conviction token ini masih aktif" };
    const h = await levelSupport({ chain: o.chain as Chain, ca: o.ca, waktuMs: o.nowMs }, deps);
    if (!h.ok) {
      logger.info({ ca: o.ca, chain: o.chain, lilin: h.nLilin }, `conviction: tangga TJ TIDAK dibuat — ${h.alasan}`);
      return { ok: false, alasan: h.alasan };
    }
    const ok = tambahTanggaKol({ sumber: "conviction", chain: o.chain, ca: o.ca, simbol: o.simbol, levelMc: h.levelMc, porsi: h.porsi, mcAwal: h.mc, berlakuHari: 7, catatan: `${o.catatan} · ${h.teks}`, nowMs: o.nowMs });
    if (ok) {
      logger.info({ ca: o.ca, mc: h.mc, level: h.levelMc.map((x) => Math.round(x)), porsi: h.porsi }, `conviction: tangga TJ dibuat dari zona support 4H — ${h.teks}`);
      // KARTU 🪜 RENCANA (25 Sep malam, perintah pemilik "support ... harus kamu laporkan, dan rencana jual di resisten ...
      // harus ada update-nya"): import dinamis (dagang/* → belajar/* sudah satu arah; hindari impor statis silang) — try/catch
      // di sini + di dalam kirimRencanaTj sendiri: galat kartu TIDAK BOLEH menggagalkan tangga yang sudah tersimpan.
      try {
        const { kirimRencanaTj } = await import("../dagang/liveTj.js");
        await kirimRencanaTj({ chain: o.chain, ca: o.ca, sym: o.simbol, harga: h.harga, mcKini: h.mc, alasan: o.catatan, levelMc: h.levelMc, porsi: h.porsi, berlakuHari: 7, nLilin: h.nLilin, semuaZona: h.semuaZona, tf: h.tf });
      } catch (err) { logger.warn({ err: String(err), ca: o.ca }, "conviction: kartu rencana TJ gagal"); }
    }
    return ok ? { ok: true, alasan: h.teks, levelMc: h.levelMc, porsi: h.porsi } : { ok: false, alasan: "tambahTanggaKol menolak (sudah ada / galat)" };
  } catch (err) {
    logger.warn({ err: String(err), ca: o.ca }, "conviction: buat tangga TJ gagal");
    return { ok: false, alasan: `galat: ${String(err).slice(0, 160)}` };
  }
}

export async function convictionTick(nowMs = Date.now()): Promise<{ alert: number; kandidat: number; ditolak: number; kartu: number }> {
  const cfg = getConfig().conviction;
  const out = { alert: 0, kandidat: 0, ditolak: 0, kartu: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const kursor = Number(kvGet("conviction_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { // pertama kali: mulai dari sekarang, jangan banjiri grup dengan riwayat
    kvSet("conviction_kursor", String((db.prepare("SELECT MAX(id) m FROM kol_alert").get() as { m: number | null }).m ?? 0));
    return out;
  }
  const baru = db.prepare("SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert WHERE id > ? ORDER BY id LIMIT 500").all(kursor) as AlertKol[];
  if (!baru.length) return out;
  kvSet("conviction_kursor", String(baru[baru.length - 1]!.id));
  out.alert = baru.length;
  const kolBagus = new Set(cfg.kolBagus.map((h) => h.toLowerCase()));
  const traderInti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  // pemicu "inti": trader_inti + cfg.kolIkut, dikurangi handle yang diblokir (uji.handleBlokir) kecuali yang disebut eksplisit di kolIkut
  const kolIkut = new Set(cfg.kolIkut.map((h) => h.toLowerCase()));
  const blokir = new Set(getConfig().uji.handleBlokir.map((h) => h.toLowerCase()));
  // 2 Okt (boss): kelas A dari kv trader_kelas (job trader-kelas); trader kelas A otomatis ikut pemicu inti
  const kelasMap = kvGetJson<Record<string, { kelas: string }>>("trader_kelas", {});
  const kelasA = new Set(Object.entries(kelasMap).filter(([, v]) => v.kelas === "A").map(([h]) => h));
  // 2 Okt (boss): "trader utama yang sudah pasti itu F4 kemarin dan yang dari mage" → trader_inti (minus blokir) + kolIkut selalu dihitung kelas A
  for (const h of traderInti) if (!blokir.has(h)) kelasA.add(h);
  for (const h of kolIkut) kelasA.add(h);
  const pakaiA = cfg.hanyaKelasA && kelasA.size > 0;
  const ikut = new Set(cfg.intiAktif ? [...[...traderInti].filter((h) => !blokir.has(h)), ...kolIkut, ...(pakaiA ? kelasA : [])] : []);
  const opsi: OpsiPemicu = { ...cfg, konfluensiAMenit: cfg.konfluensiAJam * 60 };
  // Satu evaluasi per token per tick: alert beli terakhir yang memicu.
  const kandidat = new Map<string, { a: AlertKol; h: HasilPemicu; nKol24: number }>();
  const ambil = db.prepare("SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert WHERE ca = ? AND chain = ? AND pada >= ? ORDER BY pada, id");
  for (const a of baru) {
    if (!a.ca || !a.chain || !isBeli(a) || nowMs - a.pada > 30 * 60_000) continue; // alert basi (> 30 mnt) tidak dipakai
    if (!cfg.chains.includes(a.chain)) continue;
    const semua = ambil.all(a.ca, a.chain, a.pada - cfg.jendelaHari * 86_400_000) as AlertKol[];
    const h = evaluasiPemicu(semua, a, kolBagus, opsi, ikut, pakaiA ? kelasA : undefined);
    if (h.pemicu.length) {
      // beli trader inti di tick yang sama jangan tertimpa alert berikutnya tanpa pemicu inti
      const lama = kandidat.get(`${a.chain}|${a.ca}`);
      if (lama && !h.pemicu.some((p) => p.jenis === "inti")) h.pemicu.push(...lama.h.pemicu.filter((p) => p.jenis === "inti"));
      kandidat.set(`${a.chain}|${a.ca}`, { a, h, nKol24: nKolBeli(semua, a.pada, 24 * 3_600_000) });
    }
    // PAPER F (riset 24 Sep, docs/riset/ikut-wallet-latensi-24sep.md): averaging Solana per token +25 % dengan jual semua 2×,
    // tanpa SL, 7 hari. Dicatat ke uji kertas grup "conv_f" TANPA saringan (sama dengan backtest); tidak memengaruhi kartu.
    // definisi backtest: beli ke-4 atau lebih (nBeli > 3), bukan ambang kartu minBeliAveraging
    if (a.chain === "solana" && h.pemicu.some((p) => p.jenis === "averaging") && (h.kol.find((k) => k.handle === a.handle)?.nBeli ?? 0) >= 4) {
      const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.nama === "conv_f");
      if (g) void import("./ujiKertas.js").then((m) => m.catatCaUji(g, a.ca!, "solana", a.handle, a.pada, nowMs)).catch((err) => logger.warn({ err: String(err) }, "conviction: catat paper F gagal"));
    }
    // PAPER conv_d70 (24 Sep, docs/riset/D70-paper-beku.md): KOL ke-2 berbeda ≤ 24 j sesudah KOL pertama → dipantau untuk
    // koreksi 70 % lalu jual 1,5× (dip-kertas). Tidak memengaruhi kartu.
    if (a.chain === "solana" && getConfig().ujiKertas.aktif) {
      const beliToken = semua.filter(isBeli).map((x) => ({ id: x.id, pada: x.pada, handle: x.handle }));
      void import("./dipKonfluensi.js").then((m) => (m.pemicuD(beliToken, { id: a.id, pada: a.pada, handle: a.handle }) ? m.catatSinyalD(a.ca!, a.handle, a.pada, a.mcap_usd ?? null) : false))
        .catch((err) => logger.warn({ err: String(err) }, "conviction: catat paper D70 gagal"));
    }
    // PAPER gaya_besar_7h (27 Sep 2026, goal "profit seperti para meme trader besar"): Solana, saat ≥ 2 KOL berbeda beli dalam 24 j dan
    // MC alert 100k–1,5M → kertas $10 tahan 7 hari (backtest 21 hari n149: tahan 7 h +$826 / +55 %, tanpa 5 terbaik −$815 — pola ekor).
    // Satu posisi per token per grup (catatCaUji). Tidak memengaruhi kartu.
    if (a.chain === "solana" && a.mcap_usd && a.mcap_usd >= 100_000 && a.mcap_usd <= 1_500_000 && nKolBeli(semua, a.pada, 24 * 3_600_000) >= 2) {
      const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.nama === "gaya_besar_7h");
      if (g) void import("./ujiKertas.js").then((m) => m.catatCaUji(g, a.ca!, "solana", a.handle, a.pada, nowMs)).catch((err) => logger.warn({ err: String(err) }, "conviction: catat paper gaya_besar_7h gagal"));
    }
    // PAPER rh_avg2 (26 Sep): KOL menambah (beli ke-2) di MC ≤ 1,1× beli pertamanya di Robinhood → paper $10, jual semua 2×, 72 j.
    if (a.chain === "robinhood" && pemicuAvg2(semua, a)) {
      const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.nama === "rh_avg2");
      if (g) void import("./ujiKertas.js").then((m) => m.catatCaUji(g, a.ca!, "robinhood", a.handle, a.pada, nowMs)).catch((err) => logger.warn({ err: String(err) }, "conviction: catat paper rh_avg2 gagal"));
    }
    // PEMBANDING conv_a: beli PERTAMA KOL di token Solana (sampel deterministik 1/3 per CA supaya kuota GMGN hemat), exit sama.
    if (a.chain === "solana" && !semua.some((x) => x.id !== a.id && isBeli(x) && x.pada <= a.pada) && sampelSepertiga(a.ca!)) {
      const g = getConfig().ujiKertas.grup.find((x) => x.aktif && x.nama === "conv_a");
      if (g) void import("./ujiKertas.js").then((m) => m.catatCaUji(g, a.ca!, "solana", a.handle, a.pada, nowMs)).catch((err) => logger.warn({ err: String(err) }, "conviction: catat paper A gagal"));
    }
  }
  out.kandidat = kandidat.size;
  const kirimJam = kvGetJson<number[]>("conviction_kirim_jam", []).filter((t) => nowMs - t < 3_600_000);
  const kirimJamInti = kvGetJson<number[]>("conviction_kirim_jam_inti", []).filter((t) => nowMs - t < 3_600_000);
  // PEMISAHAN TOPIK (26 Sep 2026, pemilik: "call 1 orang harus dipisah. Dan jika 2 orang call baru masuk sana"): 💎 CONVICTION hanya
  // bila ≥ 2 KOL berbeda beli dalam 24 j; kartu 1 orang (beli pertama/menambah/averaging/beli ke-3 ⭐) → topik 🏆 TOP TIER TRADER.
  const topTier = await import("./topTier.js").then((m) => m.daftarTopTier()).catch(() => new Map<string, string>());
  for (const [kunci, { a, h, nKol24 }] of kandidat) {
    const topikKartu: "conviction" | "topTier" = nKol24 >= 2 ? "conviction" : "topTier";
    // inti = kartu karena trader inti beli (tiap beli, batas per jam sendiri); tanpa pemicu lain → tidak masuk paper/tangga/live
    const inti = h.pemicu.some((p) => p.jenis === "inti");
    const hanyaInti = h.pemicu.every((p) => p.jenis === "inti");
    if (hanyaInti ? kirimJamInti.length >= cfg.maksKartuIntiPerJam : kirimJam.length >= cfg.maksKartuPerJam) continue;
    if (!inti && Number(kvGet(`conviction_tolak_ca_${kunci}`) ?? 0) > nowMs) continue; // ditolak < 6 j lalu: jangan cek ulang
    if (tokenDimute(a.ca!)) continue;                                          // di-mute pemilik (/mute)
    const terakhir = kvGetJson<{ pada: number; nKol: number; mcAvg: number | null } | null>(`conviction_kartu_${kunci}`, null);
    const averaging = h.pemicu.find((p) => p.jenis === "averaging");
    const layakUlang = inti || !terakhir || nowMs - terakhir.pada >= cfg.jedaKartuTokenMenit * 60_000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    let s: HasilSaringan;
    try { s = await saring(a.chain!, a.ca!, nowMs); } catch (err) { logger.warn({ err: String(err) }, "conviction: saringan gagal"); continue; }
    if (!s.lolos) {
      out.ditolak++; hitungTolak(s.alasan, nowMs);
      // Penolakan saat token masih muda (mis. e/acc 26 Sep 04:30, umur 16 mnt) dikunci 1 j saja untuk new pair (dulu 6 j → konfluensi
      // frankdegods+Spicy 10:05 ikut terbungkam). Token tua tetap 6 j.
      kvSet(`conviction_tolak_ca_${kunci}`, String(nowMs + (s.newPair ? 1 : 6) * 3_600_000));
      kvSetJson(`conviction_tolak_alasan_${kunci}`, { pada: nowMs, alasan: s.alasan, mc: s.mcap ?? a.mcap_usd, newPair: s.newPair }); // untuk audit salah-tolak
      if (!inti) continue; // pemicu trader inti: kartu tetap dikirim dengan peringatan saringan
    }
    // beli PERTAMA trader top tier yang lolos saringan sudah dikirim topTier.ts ke topik yang sama → jangan dobel
    if (topikKartu === "topTier" && hanyaInti && s.lolos && topTier.has(a.handle.toLowerCase()) && (h.kol.find((k) => k.handle === a.handle)?.nBeli ?? 0) === 1) continue;
    // ---- siapa di dalam (top trader GMGN dicocokkan dengan daftar kita) ----
    const alamat = new Set(s.traders.map((t) => String(t.address ?? "")));
    const cocok = (sql: string, ...p: unknown[]) => { try { return (db.prepare(sql).all(...p) as Array<{ w: string; n: string }>).filter((r) => alamat.has(r.w)); } catch { return []; } };
    const ssw = cocok("SELECT wallet w, n_runner n FROM buku_call_ssw WHERE chain = ?", a.chain);
    // 27 Sep 2026 (boss): dompet yang membeli di DASAR sebelum pump di runner LAIN (pump_pembeli AWAL/PRA_PUMP) dan kini ada di top trader
    const dasar = cocok(`SELECT wallet w, COUNT(DISTINCT ca) n FROM pump_pembeli WHERE chain = ? AND peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya, 0) = 0 AND buy_usd > 0 AND menit_relatif_pump >= -60 AND ca <> ?
      AND wallet NOT IN (SELECT wallet FROM dompet_skor WHERE chain = ? AND (kelas = 'BAHAYA' OR trial_n >= 100)) GROUP BY wallet`, a.chain, a.ca, a.chain);
    const samping = cocok("SELECT DISTINCT wallet w, caller n FROM buku_call_wallet WHERE peran = 'pra_call' AND chain = ?", a.chain);
    // Peta handle→wallet: fomo_wallet (fomoscan + verifikasi on-chain) + degentape (±700 KOL per chain, alamat Solana asli).
    const kolWallet = [...new Map([
      ...cocok("SELECT wallet w, handle n FROM fomo_wallet WHERE chain = ?", a.chain),
      ...cocok("SELECT DISTINCT wallet_chain w, handle n FROM dt_tape WHERE chain = ? AND handle IS NOT NULL", a.chain),
    ].map((r) => [String(r.n).toLowerCase(), r])).values()].filter((r) => !h.kol.some((k) => k.handle.toLowerCase() === String(r.n).toLowerCase()));
    const rapor = bacaRaporKol();
    // KOL lain yang beli token ini 24 j terakhir menurut fomoleaderboardfeed & degentape (informasi, bukan pemicu).
    const kolLain = (db.prepare("SELECT caller, sumber, COUNT(*) n FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'buy' AND sumber IN ('fomoleaderboardfeed','degentape') AND pada >= ? GROUP BY caller")
      .all(a.ca, a.chain, nowMs - 86_400_000) as Array<{ caller: string; sumber: string; n: number }>).filter((r) => !h.kol.some((k) => k.handle.toLowerCase() === r.caller.toLowerCase()));
    let holder: ReturnType<typeof nilaiHolderNewPair> | null = null;
    if (s.newPair) { const hm = await fetchTopHoldersMentah(a.chain as Chain, a.ca!, 50).catch(() => null); if (hm) holder = nilaiHolderNewPair(hm as HolderMentah[], a.chain!, getConfig().bukuCall.wallet); }
    // Thesis dari DUA sumber: copyfomo (thesis_kol) + fomoleaderboardfeed (buku_call aksi 'thesis', teks mentah → baris
    // sesudah judul "$SYM thesis handle (@x)" sampai sebelum "Position:").
    const thesis = [
      ...(db.prepare("SELECT handle, teks, pada FROM thesis_kol WHERE ca = ? AND (chain = ? OR chain IS NULL) AND pada >= ? ORDER BY pada DESC LIMIT 30").all(a.ca, a.chain, nowMs - 3 * 86_400_000) as Array<{ handle: string; teks: string | null; pada: number }>),
      ...(db.prepare("SELECT caller handle, teks, pada FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'thesis' AND pada >= ? ORDER BY pada DESC LIMIT 30").all(a.ca, a.chain, nowMs - 3 * 86_400_000) as Array<{ handle: string; teks: string | null; pada: number }>)
        .map((t) => ({ ...t, teks: (t.teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap|Proceeds|Remaining|Realized)/.test(l))[0] ?? "" })), // baris pertama = thesis (Inggris); baris ke-2 terjemahan Mandarin dibuang
    ].sort((x, y) => y.pada - x.pada);
    const thesisUnik = [...new Map(thesis.filter((t) => t.teks && t.teks.trim()).map((t) => [t.handle.toLowerCase(), t])).values()];
    const skor = h.kol.reduce((x, k) => x + (k.bagus ? 2 : 1), 0) + (averaging ? 2 : 0) + Math.min(2, thesisUnik.length) + 2 * ssw.length - 2 * samping.length;
    const sym = a.symbol ?? s.symbol ?? "?";
    const baris: string[] = [
      `${topikKartu === "conviction" ? `💎 <b>CONVICTION · $${esc(sym)}</b> · ${nKol24} KOL/24 j` : `🏆 <b>TRADER · $${esc(sym)}</b> · 1 KOL`} · ${a.chain!.toUpperCase()} · MC ${k$(s.mcap ?? a.mcap_usd)}${s.umurMenit !== null ? ` · umur ${s.umurMenit < 120 ? `${Math.round(s.umurMenit)} mnt` : `${(s.umurMenit / 60).toFixed(1)} j`}` : ""}${s.newPair ? " · NEW PAIR" : ""} · skor ${skor}`,
      ...h.pemicu.map((p) => p.teks),
      s.lolos ? `✅ lolos saringan${s.label.length ? ` · ${s.label.join(" · ")}` : ""}` : `⛔ <b>TIDAK lolos saringan</b>: ${s.alasan.join(" · ")} (kartu tetap dikirim karena trader inti)`,
    ];
    // LEVEL TUNGGU S50 (24 Sep, pemilik "coba jalankan"): info, bukan pemicu — paper conv_s50 menguji aturan ini (docs/riset/D70-paper-beku.md).
    const mcKartu = s.mcap ?? a.mcap_usd;
    if (h.pemicu.some((p) => p.jenis === "konfluensi") && mcKartu) {
      baris.push(`📉 <b>Level tunggu S50</b> (uji kertas, BELUM terbukti): beli bila MC ≤ ${k$(mcKartu * 0.5)} (50% MC sekarang) · jual ≈ MC ${k$(mcKartu * 0.75)} (1,5×) · maks 7 hari · tanpa SL — data lama: beli langsung rata-rata negatif`);
    }
    if (holder) baris.push(`🧬 holder new pair: <b>${holder.label ?? "?"}</b> · ${holder.nCoinbase} dana Coinbase · ${holder.nCexLain} CEX lain${holder.alasan.length ? ` · ⚠ ${holder.alasan.join("; ")}` : ""}`);
    baris.push("<b>KOL di dalam:</b>");
    const posisi = ambilPosisi(db, a.chain!, a.ca!, nowMs - cfg.jendelaHari * 86_400_000);
    // SISA BAG ON-CHAIN (25 Sep): saldo token di dompet KOL yang kita kenal (belajar/sisaBagOnchain.ts), maks 6 RPC.
    const onchain = await teksSisaBanyak(db, a.chain!, a.ca!, h.kol.slice(0, 8).map((k) => k.handle), nowMs).catch(() => new Map<string, string>());
    const oc = (hd: string) => { const t = onchain.get(hd.toLowerCase()); return t ? ` · ${t}` : ""; };
    for (const k of h.kol.slice(0, 8)) { const p = posisi.get(k.handle.toLowerCase()); if (p) { baris.push(`${k.bagus ? "⭐" : traderInti.has(k.handle.toLowerCase()) ? "🔹" : "•"} ${esc(k.handle)}${labelPendek(rapor[k.handle.toLowerCase()])}: ${teksPosisi(p, s.mcap ?? a.mcap_usd, nowMs)}${oc(k.handle)}`); continue; }
      baris.push(`${k.bagus ? "⭐" : traderInti.has(k.handle.toLowerCase()) ? "🔹" : "•"} ${esc(k.handle)}${labelPendek(rapor[k.handle.toLowerCase()])} — ${k.nBeli}× beli $${Math.round(k.usd).toLocaleString("en-US")}${k.nJual ? `, ${k.nJual}× jual` : ", belum ada jual teramati"} · MC beli ${k$(k.mcMin)}–${k$(k.mcMaks)}${oc(k.handle)}`); }
    if (kolLain.length) baris.push(`🧾 juga beli 24 j (leaderboard/degentape): ${kolLain.slice(0, 8).map((r) => `${esc(r.caller)}${labelPendek(rapor[r.caller.toLowerCase()])}${r.n > 1 ? ` (${r.n} beli)` : ""}`).join(", ")}`);
    if (kolWallet.length) baris.push(`👛 wallet KOL lain terdeteksi di top trader: ${kolWallet.slice(0, 6).map((r) => `${esc(String(r.n))}${labelPendek(rapor[String(r.n).toLowerCase()])}`).join(", ")}`);
    if (ssw.length) baris.push(`🧠 Super Smart Wallet di dalam: ${ssw.length}`);
    if (dasar.length) { const ur = [...dasar].sort((x, y) => Number(y.n) - Number(x.n)); baris.push(`🐋 <b>${dasar.length} pembeli-dasar runner</b> di dalam (beli sebelum pump di runner lain; ${ur.filter((x) => Number(x.n) >= 2).length} di ≥2 runner): ${ur.slice(0, 4).map((x) => `${String(x.w).slice(0, 4)}…${String(x.w).slice(-3)} (${x.n} runner)`).join(", ")}`); }
    if (samping.length) baris.push(`⚠ wallet pola samping caller di dalam: ${samping.slice(0, 3).map((r) => esc(String(r.n))).join(", ")}`);
    if (thesisUnik.length) baris.push(`📝 thesis: ${thesisUnik.slice(0, 3).map((t) => `${esc(t.handle)}: "${esc((t.teks ?? "").replace(/\s+/g, " ").slice(0, 90))}"`).join(" | ")}`);
    baris.push(`<code>${a.ca}</code>`);
    const teks = denganTautan(a.chain!, a.ca!, baris.join("\n"));
    notifyPipa(topikKartu, teks);
    if (hanyaInti) kirimJamInti.push(nowMs); else kirimJam.push(nowMs);
    out.kartu++;
    // 𝕏 RISET X (26 Sep 2026, pemilik): token conviction BARU yang unik → antrean riset X agen AI (SATU kali per token seumur hidup,
    // INSERT OR IGNORE); kartu 𝕏 RISET X menyusul terpisah (belajar/xRiset.ts). Tidak mengubah kartu ini.
    // 26 Sep sore (pemilik: "untuk yang conviction yang lebih dari 2 kali beli atau 2 kol ya baru dijalankan"): sejak kartu trader
    // inti (1× beli) ada, riset X hanya bila ≥ xRisetMinKol KOL berbeda sudah beli ATAU total beli KOL ≥ xRisetMinBeli.
    if (layakXRiset(h.kol, cfg.xRisetMinKol, cfg.xRisetMinBeli)) antreXRiset({ chain: a.chain!, ca: a.ca!, ticker: sym, nama: null, sumber: "conviction", mcKartu: s.mcap ?? a.mcap_usd, pada: nowMs });
    kvSetJson(`conviction_kartu_${kunci}`, { pada: nowMs, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : terakhir?.mcAvg ?? null });
    // daftarkan token untuk UPDATE lanjutan (KOL tambah/jual, thesis baru) selama 3 hari
    const aktif = kvGetJson<Record<string, AktifConviction>>("conviction_aktif", {});
    aktif[kunci] = { chain: a.chain!, ca: a.ca!, sym, kartuPada: nowMs, updatePada: nowMs, topik: topikKartu };
    kvSetJson("conviction_aktif", aktif);
    // catat ke buku_call → dinilai otomatis (puncak 5 mnt … 7 hari) oleh buku-call-hasil
    try {
      db.prepare(`INSERT OR IGNORE INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, label_risiko, teks)
        VALUES ('conviction', NULL, ?, 'conviction', ?, 'bot', 'call', ?, ?, ?, ?, 'mcap', 1, 0, ?, ?)`)
        .run(Math.floor(nowMs / 1000), `conviction-${h.pemicu.map((p) => p.jenis).join("+")}`, a.chain, a.ca, nowMs, s.mcap ?? a.mcap_usd, `skor ${skor}`, teks.slice(0, 2000));
    } catch (err) { logger.warn({ err: String(err) }, "conviction: catat buku_call gagal"); }
    // PAPER conv_kartu (24 Sep ±16:30, keputusan PM sesudah 20 kartu pertama semua naik sesudah dikirim — SI 2,97×): setiap kartu = satu
    // posisi paper di harga saat kartu (grup ujiKertas "conv_kartu", TP modal & rekening dari config). Tidak memengaruhi kartu/live.
    if (getConfig().ujiKertas.aktif && !hanyaInti && s.lolos) {
      // semua grup "conv_kartu*" (varian exit: 1,5× / 2× / 3× — keputusan direktur 24 Sep 17:00) mencatat kartu yang sama.
      // Grup ber-chains/jamWib/maksNaik1jPct: lewati bila chain tak cocok, di luar jam WIB, atau naik 60 mnt > ambang (TANPA
      // KEJAR) / data kurang — grup lama (semua field null/absen) tidak terpengaruh, bolehCatatGrup selalu true untuknya.
      const alasanCall = `conviction-${h.pemicu.map((p) => p.jenis).join("+")}`;
      // UJI $20 PEMILIK (25 Sep; revisi malam — perintah pemilik "jangan mengarang angka"): kartu → baris tangga_kol "conviction"
      // di chain terpilih dengan level = ZONA SUPPORT grafik 4H (buatTanggaConviction). Jalur live TJ membeli level yang terisi
      // (hanya bila saklar tanggaLive hidup). Level persen 1× / 0,7× / 0,5× MC kartu DIHAPUS.
      if (getConfig().tanggaLive.dariConvictionChains.includes(a.chain as never)) {
        await buatTanggaConviction({ chain: a.chain!, ca: a.ca!, simbol: sym, catatan: alasanCall, nowMs });
      }
      // "conv_tangga*" (25 Sep, masuk bertahap T1) ikut prefiks yang sama — bukan grup lain (mis. "conv_a"/"conv_f").
      for (const g of getConfig().ujiKertas.grup.filter((x) => x.aktif && (x.nama.startsWith("conv_kartu") || x.nama.startsWith("conv_tangga")))) {
        const naik1j = g.maksNaik1jPct !== null ? hitungNaik1j(a.chain!, a.ca!, nowMs) : null;
        const { catat, alasanLewat } = bolehCatatGrup(g, a.chain!, nowMs, naik1j);
        if (!catat) { logger.info({ grup: g.nama, ca: a.ca, naik1j, ambang: g.maksNaik1jPct, chains: g.chains, jamWib: g.jamWib }, `conviction: paper ${g.nama} dilewati (${alasanLewat})`); catatDilewatiTk(g.nama, alasanLewat!, nowMs); continue; }
        void import("./ujiKertas.js").then((m) => m.catatCaUji(g, a.ca!, a.chain as Chain, alasanCall, nowMs, nowMs))
          .catch((err) => logger.warn({ err: String(err) }, `conviction: catat paper ${g.nama} gagal`));
      }
    }
    // LIVE CV (24 Sep 2026): kartu yang sama → jalur beli live varian CV (src2/dagang/liveCv.ts). Saklar gmgnTrade.cv.aktif BAKU
    // MATI; semua gerbang lain (hanyaData, chain, rem, satu beli per token) di dalam cvSetelahKartu. Tidak memengaruhi kartu/paper.
    if (getConfig().gmgnTrade.cv.aktif && !hanyaInti && s.lolos) {
      const alasanCv = `conviction-${h.pemicu.map((p) => p.jenis).join("+")}`;
      void import("../dagang/liveCv.js").then((m) => m.cvSetelahKartu({ chain: a.chain!, ca: a.ca!, symbol: sym, kartuPada: nowMs, alasan: alasanCv }))
        .then((r) => { if (r.hasil !== "diam") logger.info({ ca: a.ca, ...r }, "conviction: live CV"); })
        .catch((err) => logger.warn({ err: String(err) }, "conviction: live CV gagal"));
    }
  }
  kvSetJson("conviction_kirim_jam", kirimJam);
  kvSetJson("conviction_kirim_jam_inti", kirimJamInti);
  if (out.kandidat || out.kartu) logger.info(out, "conviction");
  return out;
}

// ============================================================================
// UPDATE LANJUTAN (pemilik 23 Sep): token yang sudah dapat kartu → beri tahu bila KOL Fomo lain menambah/menjual posisi
// atau ada thesis baru. Sumber: kol_alert (copyfomo) + buku_call fomoleaderboardfeed (beli/jual/thesis) + thesis_kol.
// Digabung per token, paling cepat tiap `jedaUpdateMenit`; token aktif 3 hari sejak kartu terakhir.
// ============================================================================
export interface AktifConviction { chain: string; ca: string; sym: string; kartuPada: number; updatePada: number; topik?: "conviction" | "topTier" }
export interface PeristiwaUpdate { pada: number; handle: string; jenis: "beli" | "jual" | "thesis"; mc: number | null; usd: number | null; teks: string | null; porsiJual?: number | null; jualDiX?: number | null }

/** FUNGSI MURNI (25 Sep, pemilik: "butuh info KOL jual berapa banyak"): baca alert jual copyfomo
 *  ("📦  bag sold  50%" / "all of it", "💰  sold at  0.4x") → porsi bag yang dijual di transaksi ini (0–1) & kelipatan jual. */
export function infoJualAlert(teks: string | null | undefined): { porsi: number | null; diX: number | null } {
  const t = String(teks ?? "");
  const b = t.match(/bag sold\s+(all of it|all|[\d.]+\s*%)/i);
  const porsi = !b ? null : /all/i.test(b[1]!) ? 1 : Math.min(1, Math.max(0, Number(b[1]!.replace(/[%\s]/g, "")) / 100));
  const x = t.match(/sold at\s+([\d.]+)\s*x/i);
  return { porsi: porsi !== null && Number.isFinite(porsi) ? porsi : null, diX: x ? Number(x[1]) : null };
}

/** FUNGSI MURNI: sisa bag per KOL dari SEMUA jual yang teramati (urut waktu): sisa = Π(1 − porsi); null = ada jual tanpa porsi. */
export function sisaBagKol(jual: Array<{ handle: string; pada: number; porsi: number | null }>): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const j of [...jual].sort((a, b) => a.pada - b.pada)) {
    const h = j.handle.toLowerCase(), cur = out.has(h) ? out.get(h)! : 1;
    out.set(h, cur === null || j.porsi === null ? null : cur * (1 - j.porsi));
  }
  return out;
}

/** FUNGSI MURNI: peristiwa sejak update terakhir → baris kartu update (kosong = tidak ada yang perlu dikabarkan). */
export function susunUpdate(ev: PeristiwaUpdate[], riwayatBeli: Map<string, number>, rapor: Record<string, RaporKol> = {}, sisaBag: Map<string, number | null> = new Map(), onchain: Map<string, string> = new Map()): string[] {
  const baris: string[] = [];
  const perKol = new Map<string, PeristiwaUpdate[]>();
  // dedup lintas feed: peristiwa beli/jual yang sama (handle + jenis + ember 2 mnt) cukup sekali; simpan yang punya $
  const unik = new Map<string, PeristiwaUpdate>();
  for (const e of ev) { const k = e.jenis === "thesis" ? `t|${e.handle.toLowerCase()}|${e.pada}` : `${e.jenis}|${e.handle.toLowerCase()}|${Math.floor(e.pada / 120_000)}`; const ada = unik.get(k); if (!ada || (!ada.usd && e.usd)) unik.set(k, e); }
  for (const e of [...unik.values()].sort((x, y) => x.pada - y.pada)) (perKol.get(e.handle.toLowerCase()) ?? perKol.set(e.handle.toLowerCase(), []).get(e.handle.toLowerCase())!).push(e);
  for (const [, arr] of perKol) {
    const nama = esc(arr[0]!.handle) + labelPendek(rapor[arr[0]!.handle.toLowerCase()]);
    const beli = arr.filter((e) => e.jenis === "beli"), jual = arr.filter((e) => e.jenis === "jual");
    if (beli.length) {
      const sebelum = riwayatBeli.get(arr[0]!.handle.toLowerCase()) ?? 0;
      const usd = beli.reduce((x, e) => x + (e.usd ?? 0), 0), mc = beli[beli.length - 1]!.mc;
      const ocB = jual.length ? "" : onchain.get(arr[0]!.handle.toLowerCase()); // bila juga jual, sisa on-chain ditulis di baris jual
      baris.push(`➕ <b>${nama}</b> ${sebelum ? `tambah posisi (beli ke-${sebelum + beli.length})` : "BARU masuk"}${usd ? ` $${Math.round(usd).toLocaleString("en-US")}` : ""}${mc ? ` · MC ${k$(mc)}` : ""}${beli.length > 1 ? ` · ${beli.length}× beli` : ""}${ocB ? ` · ${ocB}` : ""}`);
    }
    if (jual.length) {
      // berapa banyak: $ jual, porsi bag per transaksi, sisa bag kumulatif (semua jual teramati), kelipatan jual
      const usdJ = jual.reduce((x, e) => x + (e.usd ?? 0), 0);
      const porsi = jual.map((e) => e.porsiJual).filter((v): v is number => v !== null && v !== undefined);
      const sisa = sisaBag.get(arr[0]!.handle.toLowerCase());
      const diX = [...jual].reverse().find((e) => e.jualDiX)?.jualDiX ?? null;
      const habis = sisa !== undefined && sisa !== null && sisa <= 0.02;
      const teksPorsi = habis ? "<b>HABIS (jual semua)</b>"
        : porsi.length ? `jual ${porsi.map((v) => `${Math.round(v * 100)}%`).join(" + ")} bag${sisa !== undefined && sisa !== null ? ` · sisa ±${Math.round(sisa * 100)}%` : ""}` : "porsi bag tidak diketahui";
      const ocJ = onchain.get(arr[0]!.handle.toLowerCase());
      baris.push(`🔴 <b>${nama}</b> JUAL${jual.length > 1 ? ` ${jual.length}×` : ""}${usdJ ? ` $${Math.round(usdJ).toLocaleString("en-US")}` : ""} · ${teksPorsi}${diX ? ` · di ${diX}×` : ""}${jual[jual.length - 1]!.mc ? ` · MC ${k$(jual[jual.length - 1]!.mc)}` : ""}${ocJ ? ` · ${ocJ}` : ""}`);
    }
    const th = arr.filter((e) => e.jenis === "thesis" && e.teks);
    if (th.length) baris.push(`📝 thesis baru <b>${nama}</b>: "${esc(th[th.length - 1]!.teks!.replace(/\s+/g, " ").slice(0, 140))}"`);
  }
  return baris;
}

export async function convictionUpdateTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().conviction;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const aktif = kvGetJson<Record<string, AktifConviction>>("conviction_aktif", {});
  let kirim = 0, berubah = false;
  for (const [kunci, t] of Object.entries(aktif)) {
    if (nowMs - t.kartuPada > 3 * 86_400_000) { delete aktif[kunci]; berubah = true; continue; }
    if (tokenDimute(t.ca)) { delete aktif[kunci]; berubah = true; continue; }
    if (nowMs - t.updatePada < cfg.jedaUpdateMenit * 60_000) continue;
    const sejak = t.updatePada;
    const ev: PeristiwaUpdate[] = [
      ...(db.prepare("SELECT pada, handle, arah, mcap_usd mc, size_usd usd, teks FROM kol_alert WHERE ca = ? AND chain = ? AND pada > ?").all(t.ca, t.chain, sejak) as Array<{ pada: number; handle: string; arah: string; mc: number | null; usd: number | null; teks: string | null }>)
        .filter((r) => isBeli(r) || isJual(r)).map((r) => { const j = isJual(r) ? infoJualAlert(r.teks) : null; return { pada: r.pada, handle: r.handle, jenis: (isBeli(r) ? "beli" : "jual") as "beli" | "jual", mc: r.mc, usd: r.usd, teks: null, porsiJual: j?.porsi ?? null, jualDiX: j?.diX ?? null }; }),
      ...(db.prepare("SELECT pada, caller handle, aksi, mc_teks mc, teks FROM buku_call WHERE ca = ? AND chain = ? AND sumber IN ('fomoleaderboardfeed','degentape') AND pada > ? AND aksi IN ('buy','sell','thesis')").all(t.ca, t.chain, sejak) as Array<{ pada: number; handle: string; aksi: string; mc: number | null; teks: string | null }>)
        .map((r) => ({ pada: r.pada, handle: r.handle, jenis: (r.aksi === "buy" ? "beli" : r.aksi === "sell" ? "jual" : "thesis") as PeristiwaUpdate["jenis"], mc: r.mc, usd: null,
          teks: r.aksi === "thesis" ? (r.teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap|Proceeds|Remaining|Realized)/.test(l))[0] ?? null : null })),
      ...(db.prepare("SELECT pada, handle, teks FROM thesis_kol WHERE ca = ? AND (chain = ? OR chain IS NULL) AND pada > ?").all(t.ca, t.chain, sejak) as Array<{ pada: number; handle: string; teks: string | null }>)
        .map((r) => ({ pada: r.pada, handle: r.handle, jenis: "thesis" as const, mc: null, usd: null, teks: r.teks })),
    ];
    if (!ev.length) continue;
    // Riwayat beli per KOL: SATU transaksi bisa muncul di beberapa feed (copyfomo + leaderboard + degentape) → dedup per
    // (handle, ember 2 mnt) supaya "beli ke-N" tidak berlipat (review Astra 23 Sep).
    const ember = new Set<string>();
    for (const r of db.prepare("SELECT handle, pada FROM kol_alert WHERE ca = ? AND chain = ? AND pada <= ? AND arah IN ('beli','buy')").all(t.ca, t.chain, sejak) as Array<{ handle: string; pada: number }>) ember.add(`${r.handle.toLowerCase()}|${Math.floor(r.pada / 120_000)}`);
    for (const r of db.prepare("SELECT caller handle, pada FROM buku_call WHERE ca = ? AND chain = ? AND sumber IN ('fomoleaderboardfeed','degentape') AND aksi = 'buy' AND pada <= ?").all(t.ca, t.chain, sejak) as Array<{ handle: string; pada: number }>) ember.add(`${r.handle.toLowerCase()}|${Math.floor(r.pada / 120_000)}`);
    const riwayat = new Map<string, number>();
    for (const e of ember) { const h = e.split("|")[0]!; riwayat.set(h, (riwayat.get(h) ?? 0) + 1); }
    const sisaBag = sisaBagKol((db.prepare("SELECT handle, pada, teks FROM kol_alert WHERE ca = ? AND chain = ? AND arah IN ('jual','sell')").all(t.ca, t.chain) as Array<{ handle: string; pada: number; teks: string | null }>)
      .map((r) => ({ handle: r.handle, pada: r.pada, porsi: infoJualAlert(r.teks).porsi })));
    const onchain = await teksSisaBanyak(db, t.chain, t.ca, ev.filter((e) => e.jenis !== "thesis").map((e) => e.handle), nowMs).catch(() => new Map<string, string>());
    const baris = susunUpdate(ev, riwayat, bacaRaporKol(), sisaBag, onchain);
    t.updatePada = nowMs; berubah = true;
    if (!baris.length) continue;
    const mcAkhir = [...ev].reverse().find((e) => e.mc)?.mc ?? null;
    const teks = denganTautan(t.chain, t.ca, [`🔔 <b>UPDATE ${t.topik === "topTier" ? "TRADER" : "CONVICTION"} · $${esc(t.sym)}</b> · ${t.chain.toUpperCase()}${mcAkhir ? ` · MC ${k$(mcAkhir)}` : ""}`, ...baris.slice(0, 12), `<code>${t.ca}</code>`].join("\n"));
    notifyPipa(t.topik ?? "conviction", teks);
    kirim++;
  }
  if (berubah) kvSetJson("conviction_aktif", aktif);
  return kirim;
}

// ============================================================================
// MUTE (pemilik 23 Sep): token yang menurut pemilik sudah terlalu tinggi → tidak dikirim lagi (kartu & update).
// Disimpan di kv conviction_mute { kunciCa: { oleh, pada } }; kunci = CA huruf kecil untuk EVM, apa adanya untuk Solana.
// ============================================================================
const RE_CA_EVM = /0x[0-9a-fA-F]{40}/, RE_CA_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
export const kunciMute = (ca: string): string => (ca.startsWith("0x") ? ca.toLowerCase() : ca);
export function caDariTeks(teks: string): string | null { return teks.match(RE_CA_EVM)?.[0] ?? teks.match(RE_CA_SOL)?.[0] ?? null; }
export function tokenDimute(ca: string): boolean { return !!kvGetJson<Record<string, unknown>>("conviction_mute", {})[kunciMute(ca)]; }
/** /mute <CA> · balas kartu dengan /mute · /unmute <CA> · /mutelist → teks balasan. */
export function perintahMute(teks: string, teksBalasan: string, oleh: string, nowMs = Date.now()): string {
  const cmd = teks.trim().split(/\s+/)[0]!.toLowerCase().replace(/@\w+$/, "");
  const mute = kvGetJson<Record<string, { oleh: string; pada: number; sym?: string }>>("conviction_mute", {});
  if (cmd === "/mutelist") {
    const e = Object.entries(mute);
    return e.length ? `🔇 Token di-mute (${e.length}):\n` + e.map(([k, v]) => `${v.sym ? "$" + v.sym + " " : ""}${k} — oleh @${v.oleh}`).join("\n") : "Belum ada token yang di-mute.";
  }
  const ca = caDariTeks(teks.replace(/^\/\S+/, "")) ?? caDariTeks(teksBalasan);
  if (!ca) return "Sertakan CA (/mute <CA>) atau balas kartu Conviction dengan /mute.";
  const k = kunciMute(ca);
  const sym = teksBalasan.match(/\$([A-Za-z0-9_.\-]{1,20})/)?.[1];
  const nama = `${sym ? "$" + sym + " " : ""}${k}`;
  if (cmd === "/unmute") { delete mute[k]; kvSetJson("conviction_mute", mute); return `🔔 ${nama} tidak di-mute lagi.`; }
  mute[k] = { oleh, pada: nowMs, ...(sym ? { sym } : {}) };
  kvSetJson("conviction_mute", mute);
  const aktif = kvGetJson<Record<string, AktifConviction>>("conviction_aktif", {});
  for (const key of Object.keys(aktif)) if (kunciMute(aktif[key]!.ca) === k) delete aktif[key];
  kvSetJson("conviction_aktif", aktif);
  return `🔇 ${nama} di-mute oleh @${oleh}: tidak ada kartu Conviction/UPDATE lagi untuk token ini. /unmute untuk membatalkan.`;
}

/** /conviction → ringkasan hari ini: kartu terkirim + hitungan token ditolak per alasan. */
export function ringkasConviction(nowMs = Date.now()): string {
  const tolak = kvGetJson<Record<string, number>>(`conviction_tolak_${tanggal(nowMs)}`, {});
  const kartu = kvGetJson<number[]>("conviction_kirim_jam", []).filter((t) => nowMs - t < 3_600_000).length;
  const n = (getDb().prepare("SELECT COUNT(*) n FROM buku_call WHERE sumber = 'conviction' AND pada >= ?").get(nowMs - 86_400_000) as { n: number }).n;
  const { total, ...alasan } = tolak;
  return [`💎 Conviction: ${n} kartu 24 jam (${kartu} jam ini).`,
    `Ditolak saringan hari ini: ${total ?? 0}${Object.keys(alasan).length ? ` — ${Object.entries(alasan).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}` : ""}`].join("\n");
}
