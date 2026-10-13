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
// 3 Okt 2026 (boss: "di conviction pun tidak ngawur semua masuk"): kandidat wajib punya PEMBELI BAGUS (penilaiWalletTelegram.vonisHandle:
// handle punya wallet DI CHAIN ITU dengan vonis UNTUNG NILAI-POSISI-1, atau pengecualian pemilik kolIkut / topTier.tambahan / pilihan boss;
// kelas A / inti F4 = keterangan statistik saja) sebelum GMGN; kartu menampilkan identitas tiap pembeli (KOL dari mana, vonis kualitas per
// chain dengan angka), posisi data kita vs GMGN (MC beli, floating, status), wallet bagus di dalam, dan meringkas pembeli lain satu baris.
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchSecurityOpenRinci, fetchTokenInfoRinci, fetchTopHoldersMentahRinci, fetchTopTradersMentahRinci, type HasilGmgn } from "../collectors/gmgnOpen.js";
import { alasanScamTransferIn, ringkasTransferIn, TAG_KOL } from "../keputusan/scamTransferIn.js";
import { nilaiHolderNewPair, type HolderMentah } from "./bukuCallWallet.js";
import { notifyPipa } from "../events.js";
import { diblokirDiChain } from "./blokirChain.js";
import { gerbangBeli, tandaiKartu } from "./gerbangBeli.js";
import { denganTautan } from "../pipa/kartu.js";
import { teksSisaBanyak } from "./sisaBagOnchain.js";
import { adaTanggaAktif, tambahTanggaKol } from "./tanggaKol.js";
import { levelSupport, type DepsLevelSr } from "./levelSupport.js";
import { logger } from "../util/logger.js";
import { bacaRaporKol, type RaporKol } from "./kolRapor.js";
import { ambilPosisi, type PosisiKol } from "./posisiKol.js";
import type Database from "better-sqlite3";
import { antreXRiset } from "./xRiset.js";
import { cariBahaya, peringatanBahayaKartu, sisipkanSetelahJudul } from "./dompetBahaya.js";
import { konteksBuktiDb, nilaiWallet, saringWalletDb, type FomoWalletRow } from "../db/fomoWallet.js";
import {
  bandingkanMc, floatingPct, handleBerWalletBagus, handleKeDompet, handleKeRoster, ikonStatus, labelVonis, mcTeks, muatKonteks, normDompet, pctTeks, posisiWalletBagus, profilHandle, ringkasDompet,
  rosterBagus, suplaiDari, tambahDariBot, teksIdentitas, teksPosisiWallet, urutPosisi, usdId, vonisHandle,
  type AnggotaBagus, type PosisiWallet, type ProfilHandle, type VonisHandle,
} from "./penilaiWalletTelegram.js";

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
export interface OpsiPemicu { minBeliAveraging: number; averagingMaksPct: number; konfluensiMenit: number; minKolKonfluensi: number; konfluensiAMenit?: number;
  /** 3 Okt 2026: pemicu ⭐ KOL terbukti hanya untuk kelas A (bila kelasA diberikan). Bawaan true; false = perilaku lama. */
  kolBagusPerluA?: boolean }
export interface HasilPemicu { pemicu: Array<{ jenis: "averaging" | "konfluensi" | "kolBagus" | "inti"; teks: string }>; kol: KolRingkas[]; nKolJendela: number }

const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);

/**
 * FUNGSI MURNI: semua alert token ini sampai & termasuk `baru` (urut waktu) → pemicu yang menyala OLEH alert `baru`.
 * Tanpa look-ahead: hanya alert dengan pada ≤ baru.pada yang dipakai.
 * `asal` (3 Okt 2026, boss: "kol darimana itu"): handle huruf kecil → asal masuknya ke daftar pemicu ("kelas A", "trader inti F4",
 * "kolIkut") untuk teks pemicu; tanpa ini tetap "(trader inti)".
 */
export function evaluasiPemicu(alerts: AlertKol[], baru: AlertKol, kolBagus: Set<string>, o: OpsiPemicu, ikut: Set<string> = new Set(), kelasA?: Set<string>, asal?: Map<string, string>): HasilPemicu {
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
    const dari = asal?.get(baru.handle.toLowerCase()) ?? "trader inti";
    out.pemicu.push({ jenis: "inti", teks: nBeliSaya === 1
      ? `🔹 <b>${baru.handle}</b> (${dari}) MASUK: beli pertama${usd} di MC ${k$(baru.mcap_usd)}`
      : `🔹 <b>${baru.handle}</b> (${dari}) MENAMBAH: beli ke-${nBeliSaya}${usd} di MC ${k$(baru.mcap_usd)} (beli pertama MC ${k$(saya.find(isBeli)?.mcap_usd)})${jualSaya ? " · ⚠ pernah jual sebelumnya" : ""}` });
  }
  // 3 Okt 2026: KOL backtest lama (conviction.kolBagus) hanya memicu bila juga kelas A (kolBagusPerluA, bawaan true)
  if (kolBagus.has(baru.handle.toLowerCase()) && (o.kolBagusPerluA === false || A(baru.handle)) && nBeliSaya === 3 && !jualSaya) {
    out.pemicu.push({ jenis: "kolBagus", teks: `⭐ <b>${baru.handle}</b> (KOL backtest lama, statistik) beli ke-3 tanpa jual` });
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
export interface HasilSaringan { lolos: boolean; alasan: string[]; label: string[]; mcap: number | null; umurMenit: number | null; newPair: boolean; traders: Array<Record<string, unknown>>; symbol: string | null;
  /** 3 Okt 2026: harga & suplai beredar (GMGN token info) untuk MC masuk wallet bagus = avg_cost × suplai. Opsional (uji lama). */
  harga?: number | null; suplai?: number | null;
  /** 3 Okt 2026 (temuan peninjau: kegagalan sumber harus terlihat): bagian saringan yang TIDAK terbaca (GMGN gagal) — "lolos" hanya atas
   *  bagian yang terbaca; kartu menulis "❔ saringan tidak lengkap", bukan "✅ lolos saringan". Kosong/absen = semua terbaca. */
  takTerbaca?: string[];
  /** galat top trader GMGN (null/absen = terbaca). `traders` [] + galat = GAGAL, bukan "tidak ada wallet bagus". */
  tradersGagal?: string | null }

/** FUNGSI MURNI: baris status saringan untuk kartu (✅ lolos / ❔ tidak lengkap / ⛔ tidak lolos). */
export function teksStatusSaringan(s: { lolos: boolean; label: string[]; alasan?: string[]; takTerbaca?: string[] }, maksLabel = 99): string {
  const label = s.label.slice(0, maksLabel);
  if (!s.lolos) return `⛔ <b>TIDAK lolos saringan</b>: ${(s.alasan ?? []).join(" · ")}`;
  if (s.takTerbaca?.length) return `❔ <b>saringan tidak lengkap</b> — tak terbaca: ${s.takTerbaca.join(" · ")}${label.length ? ` · yang terbaca: ${label.join(" · ")}` : ""}`;
  return `✅ lolos saringan${label.length ? ` · ${label.join(" · ")}` : ""}`;
}

/** FUNGSI MURNI atas data GMGN yang sudah diambil (diuji terpisah). */
export function nilaiSaringan(
  d: { sec: { isHoneypot: boolean | null; buyTaxPct: number | null; sellTaxPct: number | null; isMintable: boolean | null; freezeAuthority: boolean | null; mintAuthority: boolean | null } | null;
       info: { raw: Record<string, unknown>; mcap: number | null; price: number | null } | null; traders: Array<Record<string, unknown>> | null; chain: string; nowMs: number;
       /** 3 Okt 2026: galat GMGN per bagian (dari *Rinci). Bagian null = "tak terbaca" (bukan lolos diam-diam). */
       galat?: { sec?: string | null; info?: string | null; traders?: string | null } },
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
  // bagian yang tidak terbaca (null) DICATAT — "lolos" di atas hanya atas bagian yang terbaca (UNKNOWN ≠ tolak, tapi juga ≠ aman)
  const takTerbaca: string[] = [];
  const ket = (g: string | null | undefined) => (g ? `: ${g.slice(0, 80)}` : "");
  if (!d.sec) takTerbaca.push(`keamanan GMGN${ket(d.galat?.sec)}`);
  if (!d.info) takTerbaca.push(`info token GMGN${ket(d.galat?.info)}`);
  if (!d.traders) takTerbaca.push(`top trader GMGN${ket(d.galat?.traders)}`);
  return { lolos: alasan.length === 0, alasan, label, mcap, umurMenit, newPair, takTerbaca };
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

/** Panggilan GMGN *Rinci yang melempar → galat (bukan "kosong"). */
export const amanRinci = <T>(p: Promise<HasilGmgn<T>>): Promise<HasilGmgn<T>> => p.catch((err: unknown) => ({ data: null, galat: String(err).replace(/^Error:\s*/, "").slice(0, 160) }));

export async function saring(chain: string, ca: string, nowMs: number): Promise<HasilSaringan> {
  const cfg = getConfig().conviction;
  // SUPER CEPAT (pemilik 23 Sep): tiga panggilan GMGN PARALEL (±1 dtk), bukan berurutan dengan jeda 1,5 dtk (±5 dtk).
  // 3 Okt 2026: varian *Rinci — GMGN gagal (5xx/ban/kunci) terbawa sebagai galat, tidak terbaca "tidak ada" / "lolos".
  const [secR, infoR, tradersR] = await Promise.all([
    amanRinci(fetchSecurityOpenRinci(chain as Chain, ca)),
    amanRinci(fetchTokenInfoRinci(chain as Chain, ca, 0)),
    amanRinci(fetchTopTradersMentahRinci(chain as Chain, ca, 100)),
  ]);
  const sec = secR.data, info = infoR.data, traders = tradersR.data;
  const h = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain, nowMs, galat: { sec: secR.galat, info: infoR.galat, traders: tradersR.galat } },
    { ...cfg.saringan, newPairJam: getConfig().bukuCall.wallet.newPairJam });
  const raw = (info?.raw ?? {}) as Record<string, unknown>;
  return { ...h, traders: traders ?? [], tradersGagal: traders ? null : tradersR.galat ?? "top trader GMGN tak terbaca", symbol: (raw.symbol as string) ?? null, harga: info?.price ?? null, suplai: suplaiDari(h.mcap, info?.price ?? null, raw) };
}

// ============================================================================
// KELUAR PENUH vs JUAL SEBAGIAN (3 Okt 2026, temuan peninjau: "jual sebagian ≠ keluar"; pembeli yang sudah keluar penuh tidak boleh
// dihitung "pembeli bagus"). SATU penerapan untuk conviction (💎) & gerbang early (⚡).
// ============================================================================
export interface StatusJualHandle {
  /** handle (huruf kecil) → alasan TERBUKTI keluar penuh sesudah beli terakhirnya */
  keluar: Map<string, string>;
  /** handle (huruf kecil) → sisa bag (0–1) sesudah jual sebagian; null = ada jual tetapi porsinya tak diketahui */
  sebagian: Map<string, number | null>;
}

/**
 * FUNGSI MURNI — status jual per handle untuk SATU token. Hanya jual SESUDAH beli terakhir handle itu yang dihitung (beli lagi sesudah
 * keluar = posisi baru). Keluar penuh hanya bila TERBUKTI: alert copyfomo "bag sold all of it" / sisa kumulatif ≤ 2 % (sisaBagKol), atau
 * posisi resmi Fomo ≤ $1 yang tercatat sesudah beli terakhir (≤ 24 jam). Jual tanpa porsi / jual sebagian = "sebagian" (tetap dihitung).
 */
export function statusJualHandle(beli: Array<{ handle: string; pada: number }>, jual: Array<{ handle: string; pada: number; porsi: number | null }>,
  resmi: Map<string, { posisiUsd: number | null; pada: number } | null> = new Map(), nowMs = Date.now()): StatusJualHandle {
  const terakhir = new Map<string, number>();
  for (const b of beli) { const h = b.handle.toLowerCase(); terakhir.set(h, Math.max(terakhir.get(h) ?? 0, b.pada)); }
  const out: StatusJualHandle = { keluar: new Map(), sebagian: new Map() };
  for (const [h, tBeli] of terakhir) {
    const js = jual.filter((j) => j.handle.toLowerCase() === h && j.pada >= tBeli);
    const sisa = js.length ? sisaBagKol(js).get(h) ?? null : undefined;
    const r = resmi.get(h);
    if (sisa !== undefined && sisa !== null && sisa <= 0.02) out.keluar.set(h, "alert jual habis (bag sold all)");
    else if (r && r.posisiUsd !== null && r.posisiUsd <= 1 && r.pada >= tBeli && nowMs - r.pada < 86_400_000) out.keluar.set(h, "posisi resmi Fomo $0");
    else if (sisa !== undefined) out.sebagian.set(h, sisa);
  }
  return out;
}

/** DB (kueri berindeks ca): beli copyfomo + leaderboard/degentape dan jual copyfomo (porsi dari teks alert) satu token sejak `sejakMs`. */
export function statusJualToken(db: Database.Database, chain: string, ca: string, sejakMs: number, posisi: Map<string, PosisiKol>, nowMs = Date.now()): StatusJualHandle {
  try {
    const beli = [
      ...(db.prepare("SELECT handle, pada FROM kol_alert WHERE ca = ? AND chain = ? AND arah IN ('beli','buy') AND pada >= ?").all(ca, chain, sejakMs) as Array<{ handle: string; pada: number }>),
      ...(db.prepare("SELECT caller handle, pada FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'buy' AND sumber IN ('fomoleaderboardfeed','degentape') AND pada >= ?").all(ca, chain, sejakMs) as Array<{ handle: string; pada: number }>),
    ];
    const jual = (db.prepare("SELECT handle, pada, teks FROM kol_alert WHERE ca = ? AND chain = ? AND arah IN ('jual','sell') AND pada >= ?").all(ca, chain, sejakMs) as Array<{ handle: string; pada: number; teks: string | null }>)
      .map((r) => ({ handle: r.handle, pada: r.pada, porsi: infoJualAlert(r.teks).porsi }));
    const resmi = new Map<string, { posisiUsd: number | null; pada: number } | null>([...posisi.entries()].map(([h, p]) => [h.toLowerCase(), p.resmi ? { posisiUsd: p.resmi.posisiUsd, pada: p.resmi.pada } : null]));
    return statusJualHandle(beli, jual, resmi, nowMs);
  } catch { return { keluar: new Map(), sebagian: new Map() }; }
}

// ============================================================================
// KARTU CONVICTION (3 Okt 2026, boss: "banyak tulisan dibeli oleh xxxxx yang ga tau siapa itu. bagus atau ga? kol darimana itu. posisi
// juga perlu tau beli di berapa si wallet bagus dan floating berapa. sementara kamu bandingkan datamu dengan gmgn dan cielo") — FUNGSI
// MURNI supaya bisa diuji. Pembeli bagus tampil dengan identitas (asal + feed + X + Fomo), posisi menurut DATA KITA (rata MC beli alert →
// MC kini) dan menurut GMGN (avg_cost × suplai, floating, realisasi, status) beserta tanda ⚠ bila keduanya beda > batas. Cielo belum
// terintegrasi (tanpa API) — perbandingan Cielo tetap manual.
// ============================================================================
export interface BarisPembeliBagus {
  handle: string; vonis: VonisHandle; profil: ProfilHandle | null; feed: string[]; posisiKita: PosisiKol | null; nFeed: number; onchain: string | null;
  gmgn: PosisiWallet | null; gmgnKet: string | null;
  /** 3 Okt 2026: jual sebagian sesudah beli terakhir (sisa 0–1; null = porsi tak diketahui; absen = belum ada jual) — tetap dihitung */
  jualSebagian?: number | null;
}
export interface DataKartuConviction {
  topik: "conviction" | "topTier"; sym: string; chain: string; ca: string; mcKini: number | null; umurMenit: number | null; newPair: boolean; skor: number; nPembeliBagus: number;
  pemicu: string[]; lolos: boolean; labelSaringan: string[]; alasanSaringan: string[]; barisTengah: string[];
  pembeliBagus: BarisPembeliBagus[]; dompet: PosisiWallet[]; nRoster: number; walletMilik: Map<string, string>;
  kelasB: Array<{ handle: string; vonis: VonisHandle; profil: ProfilHandle | null; feed: string[] }>;
  lain: Array<{ handle: string; vonis: VonisHandle }>;
  kolWallet: Array<{ handle: string; vonis: VonisHandle }>;
  barisAkhir: string[]; batasSelisihPct: number; maksLainTampil: number; nowMs: number;
  /** 3 Okt 2026: keterangan topik (mis. ⚪ trader inti/kolIkut tanpa wallet roster) — ditulis tepat di bawah pemicu */
  keteranganTopik?: string | null;
  /** 3 Okt 2026: bagian saringan tak terbaca (GMGN gagal) & galat top trader — "belum diketahui", bukan "tidak ada" */
  takTerbaca?: string[]; gmgnGagal?: string | null;
  /** 3 Okt 2026: pembeli BAGUS yang terbukti sudah keluar penuh — TIDAK dihitung, ditulis terpisah */
  sudahKeluar?: Array<{ handle: string; vonis: VonisHandle; alasan: string }>;
  /** 3 Okt 2026: baris "⛔ WALLET RUGGER (daftar boss) ada di token ini — …" (dompetBahaya.peringatanBahayaKartu) — tepat sesudah judul */
  peringatanBahaya?: string | null;
}

/**
 * FUNGSI MURNI — topik kartu dari jumlah pembeli bagus (3 Okt 2026): ≥ minPembeliBagus → 💎 "conviction"; kurang → 🏆 "topTier" hanya bila
 * handle pemicu punya wallet roster (atau topTier.tambahan) saat traderTunggalHanyaRoster; selain itu null (tidak ada kartu, dihitung).
 * PENGECUALIAN (temuan peninjau 3 Okt): pemicu trader inti F4 / kolIkut (ResellCalendar, rodotfun) TANPA wallet roster tetap 🏆 "topTier"
 * bila intiTanpaRosterTetapKirim (bawaan true) — perintah boss 26 Sep "Trader inti 1x beli tetap masukkan … kalau dia nambah juga keluar
 * lagi" belum dicabut; kartunya diberi label ⚪ tanpa wallet roster sampai boss memutuskan.
 */
export function topikConviction(d: { nPembeliBagus: number; pemicuRoster: boolean; pemicuInti?: boolean },
  cfg: { minPembeliBagus: number; traderTunggalHanyaRoster: boolean; intiTanpaRosterTetapKirim?: boolean }): "conviction" | "topTier" | null {
  if (d.nPembeliBagus >= cfg.minPembeliBagus) return "conviction";
  if (!cfg.traderTunggalHanyaRoster || d.pemicuRoster) return "topTier";
  return d.pemicuInti && cfg.intiTanpaRosterTetapKirim !== false ? "topTier" : null;
}

export function susunKartuConviction(d: DataKartuConviction): string {
  const umur = d.umurMenit !== null ? ` · umur ${d.umurMenit < 120 ? `${Math.round(d.umurMenit)} mnt` : `${(d.umurMenit / 60).toFixed(1).replace(".", ",")} j`}` : "";
  const baris: string[] = sisipkanSetelahJudul([
    `${d.topik === "conviction" ? `💎 <b>CONVICTION · $${esc(d.sym)}</b> · ${d.nPembeliBagus} pembeli bagus/24 j` : `🏆 <b>TRADER · $${esc(d.sym)}</b> · ${d.nPembeliBagus >= 1 ? `${d.nPembeliBagus} trader bagus` : "tanpa trader bagus terbukti"}`} · ${d.chain.toUpperCase()} · MC ${k$(d.mcKini)}${umur}${d.newPair ? " · NEW PAIR" : ""} · skor ${d.skor}`,
    ...d.pemicu,
    ...(d.keteranganTopik ? [d.keteranganTopik] : []),
    d.lolos ? teksStatusSaringan({ lolos: true, label: d.labelSaringan, takTerbaca: d.takTerbaca }) : `${teksStatusSaringan({ lolos: false, label: [], alasan: d.alasanSaringan })} (dikirim karena conviction.kirimTidakLolos)`,
    ...d.barisTengah,
  ], d.peringatanBahaya);
  if (d.pembeliBagus.length) {
    baris.push("<b>PEMBELI BAGUS</b> (MC beli → kini · floating · status):");
    for (const p of d.pembeliBagus) {
      baris.push(teksIdentitas(p.handle, p.vonis, p.profil, p.feed));
      const q = p.posisiKita;
      if (q && (q.nBeli || q.resmi)) {
        const fl = floatingPct(q.mcRataBeli, d.mcKini);
        const resmi = q.resmi && d.nowMs - q.resmi.pada < 86_400_000 && q.resmi.pnlPct !== null ? `Fomo unrealized ${pctTeks(q.resmi.pnlPct)}` : null;
        const bag = [
          q.nBeli ? `${q.nBeli} beli${q.usdBeli ? ` ${usdId(q.usdBeli)}` : ""}` : null,
          q.mcRataBeli ? `rata MC beli ${mcTeks(q.mcRataBeli)} → ${mcTeks(d.mcKini)}${fl !== null ? ` (${pctTeks(fl)})` : ""}` : null,
          q.nJual ? `${q.nJual} jual${q.usdJual ? ` ${usdId(q.usdJual)}` : ""}` : "belum ada jual teramati",
          p.jualSebagian !== undefined ? `🟠 jual sebagian (bukan keluar${p.jualSebagian !== null ? `, sisa ±${Math.round(p.jualSebagian * 100)}%` : ", porsi tak diketahui"})` : null,
          resmi, p.onchain, // teksSisaOnchain sudah berawalan "⛓ on-chain:"
        ].filter(Boolean);
        baris.push(`   data kita: ${bag.join(" · ")}`);
      } else baris.push(`   data kita: ${p.nFeed} beli terekam feed (tanpa $/MC)${p.onchain ? ` · ${p.onchain}` : ""}`);
      if (p.gmgn) {
        const g = p.gmgn;
        const beda = bandingkanMc(q?.mcRataBeli ?? null, g.mcMasuk, d.batasSelisihPct);
        const gb = [g.mcMasuk !== null ? `masuk MC ${mcTeks(g.mcMasuk)}` : null, g.floatingPct !== null ? `floating ${pctTeks(g.floatingPct)}` : null,
          g.realisasi !== null ? `realisasi ${g.realisasi >= 0 ? "" : "−"}${usdId(Math.abs(g.realisasi))}` : null, g.transferTanpaModal ? "❔ modal transfer masuk tak diketahui (floating/realisasi tidak dihitung)" : null, ikonStatus(g.status)].filter(Boolean);
        baris.push(`   GMGN: ${gb.join(" · ")}${beda ? `   [${beda}]` : ""}`);
      } else if (p.gmgnKet) baris.push(`   GMGN: ${p.gmgnKet}`);
    }
  }
  if (d.dompet.length) {
    const c = ringkasDompet(d.dompet);
    baris.push(`⭐ <b>WALLET BAGUS DI DALAM: ${d.dompet.length}</b> · conviction ${c.tingkat} · pegang ${c.nPegang}${c.nSebagian ? ` (sebagian dijual ${c.nSebagian})` : ""} · keluar ${c.nKeluar}${c.nTakTahu ? ` · status tak terbaca ${c.nTakTahu}` : ""}`);
    for (const p of urutPosisi(d.dompet).slice(0, 6)) { const milik = d.walletMilik.get(normDompet(d.chain, p.wallet)); baris.push(`   ${teksPosisiWallet(p)}${milik ? ` · = ${esc(milik)}` : ""}`); }
    if (d.dompet.length > 6) baris.push(`   … +${d.dompet.length - 6} wallet bagus lain`);
    if (d.gmgnGagal) baris.push(`   ❔ wallet bagus lain di top trader belum diketahui (${esc(d.gmgnGagal)})`);
  } else if (d.gmgnGagal) baris.push(`❔ wallet bagus di dalam <b>belum diketahui</b> — top trader GMGN gagal (${esc(d.gmgnGagal)}); bukan berarti tidak ada`);
  else baris.push(`⚪ tidak ada wallet bagus di dalam (0 dari ${d.nRoster} wallet bagus ${d.chain}: vonis untung per chain / pilihan boss)`);
  if (d.sudahKeluar?.length) baris.push(`🔴 sudah keluar penuh (tidak dihitung): ${d.sudahKeluar.slice(0, 6).map((x) => `${esc(x.handle)} — ${esc(x.alasan)} (${esc(labelVonis(x.vonis))})`).join(" | ")}`);
  if (d.kelasB.length) baris.push(`🧾 juga beli 24 j (untung belum terbukti, tidak dihitung): ${d.kelasB.slice(0, 6).map((x) => teksIdentitas(x.handle, x.vonis, x.profil, x.feed)).join(" | ")}`);
  if (d.lain.length) {
    const tampil = d.lain.slice(0, d.maksLainTampil).map((x) => `${esc(x.handle)} (${labelVonis(x.vonis)})`);
    baris.push(`❓ ${d.lain.length} pembeli lain TIDAK dihitung${tampil.length ? `: ${tampil.join(", ")}${d.lain.length > tampil.length ? `, +${d.lain.length - tampil.length}` : ""}` : ""}`);
  }
  if (d.kolWallet.length) baris.push(`👛 wallet KOL dikenal di top trader: ${d.kolWallet.slice(0, 6).map((x) => `${esc(x.handle)} ${labelVonis(x.vonis)}`).join(", ")}`);
  baris.push(...d.barisAkhir, `<code>${d.ca}</code>`);
  return baris.join("\n");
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
  const opsi: OpsiPemicu = { ...cfg, konfluensiAMenit: cfg.konfluensiAJam * 60, kolBagusPerluA: cfg.kolBagusPerluA };
  // 3 Okt 2026 (boss: "kol darimana itu"): asal tiap handle pemicu ditulis apa adanya — kelas A / trader inti F4 / kolIkut
  const asal = new Map<string, string>();
  for (const h of ikut) {
    const bagian = [kelasMap[h]?.kelas === "A" ? "kelas A" : "", traderInti.has(h) ? "trader inti F4" : "", kolIkut.has(h) ? "kolIkut" : ""].filter(Boolean);
    asal.set(h, bagian.join(" · ") || "trader inti");
  }
  // Satu evaluasi per token per tick: alert beli terakhir yang memicu.
  const kandidat = new Map<string, { a: AlertKol; h: HasilPemicu; nKol24: number; semua: AlertKol[] }>();
  const ambil = db.prepare("SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert WHERE ca = ? AND chain = ? AND pada >= ? ORDER BY pada, id");
  for (const a of baru) {
    if (!a.ca || !a.chain || !isBeli(a) || nowMs - a.pada > 30 * 60_000) continue; // alert basi (> 30 mnt) tidak dipakai
    if (!cfg.chains.includes(a.chain)) continue;
    const semua = ambil.all(a.ca, a.chain, a.pada - cfg.jendelaHari * 86_400_000) as AlertKol[];
    const h = evaluasiPemicu(semua, a, kolBagus, opsi, ikut, pakaiA ? kelasA : undefined, asal);
    if (h.pemicu.length) {
      // beli trader inti di tick yang sama jangan tertimpa alert berikutnya tanpa pemicu inti
      const lama = kandidat.get(`${a.chain}|${a.ca}`);
      if (lama && !h.pemicu.some((p) => p.jenis === "inti")) h.pemicu.push(...lama.h.pemicu.filter((p) => p.jenis === "inti"));
      kandidat.set(`${a.chain}|${a.ca}`, { a, h, nKol24: nKolBeli(semua, a.pada, 24 * 3_600_000), semua });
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
  // PEMISAHAN TOPIK (26 Sep 2026, pemilik: "call 1 orang harus dipisah. Dan jika 2 orang call baru masuk sana") — 3 Okt 2026 (boss: "di
  // conviction pun tidak ngawur semua masuk. banyak tulisan dibeli oleh xxxxx yang ga tau siapa itu"): yang dihitung kini PEMBELI BAGUS
  // (handle bervonis BAGUS + wallet roster yang masih pegang), bukan semua KOL. 💎 bila ≥ minPembeliBagus; 1 → 🏆 TRADER hanya bila handle
  // pemicu punya wallet roster / topTier.tambahan (traderTunggalHanyaRoster) — trader inti F4 / kolIkut tanpa wallet roster tetap 🏆 berlabel ⚪
  // (intiTanpaRosterTetapKirim, perintah 26 Sep belum dicabut). CATATAN 3 Okt (peninjau): wajibPembeliBagus berjalan LEBIH DULU, jadi
  // pengecualian itu kini hanya berlaku untuk handle kolIkut (vonis BAGUS "pilihan boss"); trader inti F4 tanpa wallet UNTUNG di chain itu
  // berhenti di wajibPembeliBagus — menunggu keputusan boss. Kandidat tanpa pembeli bagus berhenti SEBELUM GMGN (dihitung
  // per hari di kv). Aliran sesudah kartu (riset X, buku_call, paper, tangga, live CV) TIDAK berubah — hanya jumlah kartunya.
  const konteks = muatKonteks(db, nowMs);
  const tambahanTT = new Set(getConfig().topTier.tambahan.map((x) => x.toLowerCase()));
  const tgl = tanggal(nowMs);
  const hitungHari = (awalan: string) => { const k = `${awalan}_${tgl}`; kvSet(k, String(Number(kvGet(k) ?? 0) + 1)); };
  const kueriKolLain = db.prepare("SELECT caller, sumber, COUNT(*) n FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'buy' AND sumber IN ('fomoleaderboardfeed','degentape') AND pada >= ? GROUP BY caller, sumber");
  for (const [kunci, { a, h, semua }] of kandidat) {
    const chain = a.chain!, ca = a.ca!;
    // inti = kartu karena trader inti beli (tiap beli, batas per jam sendiri); tanpa pemicu lain → tidak masuk paper/tangga/live
    const inti = h.pemicu.some((p) => p.jenis === "inti");
    const hanyaInti = h.pemicu.every((p) => p.jenis === "inti");
    if (hanyaInti ? kirimJamInti.length >= cfg.maksKartuIntiPerJam : kirimJam.length >= cfg.maksKartuPerJam) continue;
    // ditolak < 6 j lalu: jangan cek ulang. Dulu trader inti dikecualikan karena kartu ⛔ tetap dikirim; kini hanya bila kirimTidakLolos.
    if ((!inti || !cfg.kirimTidakLolos) && Number(kvGet(`conviction_tolak_ca_${kunci}`) ?? 0) > nowMs) continue;
    if (tokenDimute(ca)) continue;                                             // di-mute pemilik (/mute)
    const terakhir = kvGetJson<{ pada: number; nKol: number; mcAvg: number | null } | null>(`conviction_kartu_${kunci}`, null);
    const averaging = h.pemicu.find((p) => p.jenis === "averaging");
    const layakUlang = inti || !terakhir || nowMs - terakhir.pada >= cfg.jedaKartuTokenMenit * 60_000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    // ---- 1. PEMBELI BAGUS dari handle (DB saja, SEBELUM GMGN): kol_alert 24 j + leaderboard/degentape 24 j ----
    const hRoster = handleKeRoster(db, chain);
    const feed = new Map<string, { nama: string; sumber: Set<string>; n: number }>();
    const catatFeed = (nama: string, sumber: string, n = 1) => {
      const k = nama.toLowerCase(), f = feed.get(k) ?? { nama, sumber: new Set<string>(), n: 0 };
      f.sumber.add(sumber); f.n += n; feed.set(k, f);
    };
    for (const x of semua) if (isBeli(x) && x.pada >= nowMs - 86_400_000 && x.pada <= nowMs) catatFeed(x.handle, "copyfomo");
    for (const r of kueriKolLain.all(ca, chain, nowMs - 86_400_000) as Array<{ caller: string; sumber: string; n: number }>) catatFeed(r.caller, r.sumber, r.n);
    const vonis = new Map<string, VonisHandle>();
    for (const [k, f] of feed) vonis.set(k, vonisHandle(f.nama, chain, konteks, hRoster));
    // 3 Okt 2026 (temuan peninjau): pembeli BAGUS yang TERBUKTI keluar penuh sesudah beli terakhirnya tidak dihitung (dulu tetap "pembeli
    // bagus" untuk ambang 💎); jual sebagian tetap dihitung dengan label sebagian. Sama dengan gerbang early (statusJualToken).
    const posisi = ambilPosisi(db, chain, ca, nowMs - cfg.jendelaHari * 86_400_000);
    const stJual = statusJualToken(db, chain, ca, nowMs - cfg.jendelaHari * 86_400_000, posisi, nowMs);
    // 11 Okt 2026 (boss: "trader inti tidak perlu dihitung. harus diloloskan"): trader inti ★ (tidak diblokir) = pembeli BAGUS tanpa penilaian wallet
    const bagusSemua = [...feed.keys()].filter((k) => vonis.get(k)!.vonis === "BAGUS" || (traderInti.has(k) && !blokir.has(k) && !diblokirDiChain(k, chain)));
    const bagusH = bagusSemua.filter((k) => !stJual.keluar.has(k));
    const sudahKeluar = bagusSemua.filter((k) => stJual.keluar.has(k)).map((k) => ({ handle: feed.get(k)!.nama, vonis: vonis.get(k)!, alasan: stJual.keluar.get(k)! }));
    if (cfg.wajibPembeliBagus && !bagusH.length) { hitungHari(bagusSemua.length ? "conviction_bagus_sudah_keluar" : "conviction_tanpa_bagus"); continue; }
    // 13 Okt 2026: SATU gerbang beli (trader rugi di chain ini → tolak; honeypot RH → kartu bertanda, alarm diam)
    const gb = await gerbangBeli({ chain, ca, handle: a.handle, sumber: "copyfomo" }, nowMs);
    if (!gb.lolos) { hitungHari("conviction_gerbang_tolak"); continue; }
    // ---- 2. saringan pertama (GMGN) ----
    let s: HasilSaringan;
    try { s = await saring(chain, ca, nowMs); } catch (err) { logger.warn({ err: String(err) }, "conviction: saringan gagal"); continue; }
    if (!s.lolos) {
      out.ditolak++; hitungTolak(s.alasan, nowMs);
      // Penolakan saat token masih muda (mis. e/acc 26 Sep 04:30, umur 16 mnt) dikunci 1 j saja untuk new pair (dulu 6 j → konfluensi
      // frankdegods+Spicy 10:05 ikut terbungkam). Token tua tetap 6 j.
      kvSet(`conviction_tolak_ca_${kunci}`, String(nowMs + (s.newPair ? 1 : 6) * 3_600_000));
      kvSetJson(`conviction_tolak_alasan_${kunci}`, { pada: nowMs, alasan: s.alasan, mc: s.mcap ?? a.mcap_usd, newPair: s.newPair }); // untuk audit salah-tolak
      // 3 Okt 2026: pengecualian lama "kartu trader inti tetap dikirim ⛔" dihapus — hanya bila conviction.kirimTidakLolos
      if (!cfg.kirimTidakLolos) continue;
    }
    // ---- 3. WALLET BAGUS DI DALAM: top trader (+ top holder 100 untuk new pair) ∩ roster, + beli roster terekam bot ----
    const roster = rosterBagus(chain);
    let holderMentah: Array<Record<string, unknown>> | null = null;
    let holderGagal: string | null = null;
    if (s.newPair) { const hr = await amanRinci(fetchTopHoldersMentahRinci(chain as Chain, ca, 100)); holderMentah = hr.data; holderGagal = hr.galat; }
    const holder = holderMentah ? nilaiHolderNewPair(holderMentah.slice(0, 50) as HolderMentah[], chain, getConfig().bukuCall.wallet) : null;
    const suplai = s.suplai ?? suplaiDari(s.mcap, s.harga ?? null, null);
    const barisGmgn = [...s.traders, ...(holderMentah ?? [])];
    const posR = tambahDariBot(db, chain, ca, roster, posisiWalletBagus(chain, roster, barisGmgn, suplai, s.harga ?? null));
    const walletMilik = new Map<string, string>(); // alamat roster → handle BAGUS pemiliknya (tidak dihitung dua kali)
    for (const k of bagusH) for (const ag of hRoster.get(k) ?? []) walletMilik.set(normDompet(chain, ag.wallet), feed.get(k)!.nama);
    // 3 Okt 2026: status tak terbaca ("?", beli terekam bot) tidak menambah conviction — hanya yang terbukti masih pegang
    const nWalletLepas = posR.filter((p) => (p.status === "pegang" || p.status === "sebagian") && !walletMilik.has(normDompet(chain, p.wallet))).length;
    const nPembeliBagus = bagusH.length + nWalletLepas;
    // ---- 4. topik ----
    const pemicuRoster = handleBerWalletBagus(a.handle, hRoster, tambahanTT);
    // pemicu trader inti F4 / kolIkut (perintah 26 Sep) — kelas A saja TIDAK termasuk pengecualian
    const hPemicu = a.handle.toLowerCase();
    const pemicuInti = inti && ((traderInti.has(hPemicu) && !blokir.has(hPemicu) && !diblokirDiChain(hPemicu, chain)) || kolIkut.has(hPemicu));
    const topikHasil = topikConviction({ nPembeliBagus, pemicuRoster, pemicuInti }, cfg);
    if (!topikHasil) { hitungHari("conviction_tunggal_bukan_roster"); continue; }
    const topikKartu = topikHasil;
    const intiTanpaRoster = topikKartu === "topTier" && cfg.traderTunggalHanyaRoster && !pemicuRoster;
    if (intiTanpaRoster) hitungHari("conviction_inti_tanpa_roster");
    // beli PERTAMA trader roster/tambahan yang lolos saringan sudah dikirim topTier.ts (predikat sama: handleKeRoster ∪ tambahan) → jangan dobel.
    // topTier.hanyaRoster=false (perilaku lama): topTier.ts juga mengirim trader daftar lama → predikat daftarTopTier.
    const dikirimTopTier = pemicuRoster || (!getConfig().topTier.hanyaRoster && await import("./topTier.js").then((m) => m.daftarTopTier().has(hPemicu)).catch(() => false));
    // 3 Okt 2026 (temuan peninjau): dulu hanya bila pemicunya SEMATA "inti" — konfluensi kelas A + beli pertama handle roster mengirim
    // "🏆 TRADER" di sini DAN "🏆 TOP TIER" di topTier.ts untuk beli yang sama. Kini tanpa melihat jenis pemicu: satu tempat per kejadian.
    if (topikKartu === "topTier" && s.lolos && dikirimTopTier && (h.kol.find((k) => k.handle === a.handle)?.nBeli ?? 0) === 1) { hitungHari("conviction_dobel_toptier"); continue; }
    // ---- 6. siapa di dalam (top trader GMGN dicocokkan dengan daftar kita; kueri berindeks per alamat, bukan pindai penuh) ----
    const alamatTop = [...new Set(s.traders.map((t) => String(t.address ?? "")).filter(Boolean))].slice(0, 100);
    const alamat = new Set<string>();
    for (const w of alamatTop) { alamat.add(w); if (chain !== "solana") alamat.add(w.toLowerCase()); }
    const daftarIn = [...alamat], ph = daftarIn.map(() => "?").join(",");
    // 3 Okt 2026: wallet bahaya (kv dompet_bahaya, rugger daftar boss) tidak pernah dihitung sinyal positif (🧠 SSW / 🐋 pembeli-dasar) — sudah diperingatkan ⛔ di kepala kartu
    const cocok = (sql: string, ...p: unknown[]) => { try { return (db.prepare(sql).all(...p) as Array<{ w: string; n: string }>).filter((r) => alamat.has(String(r.w)) && !cariBahaya(chain, String(r.w), db)); } catch { return []; } };
    const ssw = cocok("SELECT wallet w, n_runner n FROM buku_call_ssw WHERE chain = ?", chain);
    // 27 Sep 2026 (boss): dompet yang membeli di DASAR sebelum pump di runner LAIN (pump_pembeli AWAL/PRA_PUMP) dan kini ada di top trader
    const dasar = daftarIn.length ? cocok(`SELECT wallet w, COUNT(DISTINCT ca) n FROM pump_pembeli WHERE chain = ? AND wallet IN (${ph}) AND peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya, 0) = 0 AND buy_usd > 0 AND menit_relatif_pump >= -60 AND ca <> ?
      AND wallet NOT IN (SELECT wallet FROM dompet_skor WHERE chain = ? AND (kelas = 'BAHAYA' OR trial_n >= 100)) GROUP BY wallet`, chain, ...daftarIn, ca, chain) : [];
    const samping = daftarIn.length ? cocok(`SELECT DISTINCT wallet w, caller n FROM buku_call_wallet WHERE wallet IN (${ph}) AND peran = 'pra_call' AND chain = ?`, ...daftarIn, chain) : [];
    // Peta handle→wallet: fomo_wallet (tabel kecil, indeks chain) HANYA tingkat "dipercaya" + degentape (titik per alamat, idx_dt_tape_wallet_ts)
    let fwChain: FomoWalletRow[] = [];
    try { fwChain = db.prepare("SELECT id, handle, chain, wallet, hits, bukti, first_seen, last_seen FROM fomo_wallet WHERE chain = ?").all(chain) as FomoWalletRow[]; } catch { /* tabel opsional */ }
    const ctxB = konteksBuktiDb(), sw = saringWalletDb(), sudahNilai = new Map<number, boolean>();
    const percaya = (r: FomoWalletRow): boolean => { let v = sudahNilai.get(r.id); if (v === undefined) { v = nilaiWallet(r, ctxB, sw).tingkat === "dipercaya"; sudahNilai.set(r.id, v); } return v; };
    const walletKol = new Map<string, string>();
    for (const r of fwChain) if ((alamat.has(r.wallet) || alamat.has(r.wallet.toLowerCase())) && percaya(r)) walletKol.set(r.handle.toLowerCase(), r.handle);
    try {
      const dtTitik = db.prepare("SELECT handle FROM dt_tape WHERE wallet_chain = ? AND chain = ? AND handle IS NOT NULL LIMIT 1");
      for (const w of alamatTop) {
        let r = dtTitik.get(w, chain) as { handle: string } | undefined;
        if (!r && chain !== "solana" && w !== w.toLowerCase()) r = dtTitik.get(w.toLowerCase(), chain) as { handle: string } | undefined;
        if (r && !walletKol.has(r.handle.toLowerCase())) walletKol.set(r.handle.toLowerCase(), r.handle);
      }
    } catch { /* tabel opsional */ }
    const kolWallet = [...walletKol.entries()].filter(([k]) => !feed.has(k)).map(([, n]) => ({ handle: n, vonis: vonisHandle(n, chain, konteks, hRoster) }))
      .filter((x) => x.vonis.vonis === "BAGUS" || x.vonis.vonis === "B");
    // Thesis dari DUA sumber: copyfomo (thesis_kol) + fomoleaderboardfeed (buku_call aksi 'thesis', teks mentah → baris
    // sesudah judul "$SYM thesis handle (@x)" sampai sebelum "Position:").
    const thesis = [
      ...(db.prepare("SELECT handle, teks, pada FROM thesis_kol WHERE ca = ? AND (chain = ? OR chain IS NULL) AND pada >= ? ORDER BY pada DESC LIMIT 30").all(ca, chain, nowMs - 3 * 86_400_000) as Array<{ handle: string; teks: string | null; pada: number }>),
      ...(db.prepare("SELECT caller handle, teks, pada FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'thesis' AND pada >= ? ORDER BY pada DESC LIMIT 30").all(ca, chain, nowMs - 3 * 86_400_000) as Array<{ handle: string; teks: string | null; pada: number }>)
        .map((t) => ({ ...t, teks: (t.teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap|Proceeds|Remaining|Realized)/.test(l))[0] ?? "" })), // baris pertama = thesis (Inggris); baris ke-2 terjemahan Mandarin dibuang
    ].sort((x, y) => y.pada - x.pada);
    const thesisUnik = [...new Map(thesis.filter((t) => t.teks && t.teks.trim()).map((t) => [t.handle.toLowerCase(), t])).values()];
    // ---- 7. skor: pembeli bagus & wallet roster, bukan lagi +1 per KOL tak dikenal ----
    const skor = 2 * bagusH.length + ringkasDompet(posR).skor + (averaging ? 2 : 0) + Math.min(2, thesisUnik.length) + 2 * ssw.length - 2 * samping.length;
    const sym = a.symbol ?? s.symbol ?? "?";
    const mcKini = s.mcap ?? a.mcap_usd;
    const barisTengah: string[] = [];
    // LEVEL TUNGGU S50 (24 Sep, pemilik "coba jalankan"): info, bukan pemicu — paper conv_s50 menguji aturan ini (docs/riset/D70-paper-beku.md).
    if (h.pemicu.some((p) => p.jenis === "konfluensi") && mcKini) {
      barisTengah.push(`📉 <b>Level tunggu S50</b> (uji kertas, BELUM terbukti): beli bila MC ≤ ${k$(mcKini * 0.5)} (50% MC sekarang) · jual ≈ MC ${k$(mcKini * 0.75)} (1,5×) · maks 7 hari · tanpa SL — data lama: beli langsung rata-rata negatif`);
    }
    if (holder) barisTengah.push(`🧬 holder new pair: <b>${holder.label ?? "?"}</b> · ${holder.nCoinbase} dana Coinbase · ${holder.nCexLain} CEX lain${holder.alasan.length ? ` · ⚠ ${holder.alasan.join("; ")}` : ""}`);
    // ---- 8. pembeli bagus: identitas + posisi data kita + GMGN ----
    const pemicuK = a.handle.toLowerCase();
    const urutBagus = [...bagusH].sort((x, y) => Number(y === pemicuK) - Number(x === pemicuK) || (posisi.get(y)?.usdBeli ?? 0) - (posisi.get(x)?.usdBeli ?? 0)).slice(0, 8);
    // SISA BAG ON-CHAIN (25 Sep): saldo token di dompet KOL yang kita kenal (belajar/sisaBagOnchain.ts), maks 6 RPC.
    const onchain = await teksSisaBanyak(db, chain, ca, urutBagus.map((k) => feed.get(k)!.nama), nowMs).catch(() => new Map<string, string>());
    const profil = profilHandle(db, [...[...feed.values()].map((f) => f.nama), ...kolWallet.map((x) => x.handle)]);
    const hDompet = handleKeDompet(db, chain);
    const pembeliBagus: BarisPembeliBagus[] = urutBagus.map((k) => {
      const f = feed.get(k)!;
      // wallet GMGN handle ini DI CHAIN INI: semua kandidat (pilihan / roster / fomo_wallet "dipercaya" saja) beserta penilaiannya
      const peta = new Map<string, AnggotaBagus>();
      for (const ag of hRoster.get(k) ?? []) peta.set(normDompet(chain, ag.wallet), ag);
      for (const ag of hDompet.get(k) ?? []) if (!peta.has(normDompet(chain, ag.wallet))) peta.set(normDompet(chain, ag.wallet), ag);
      const gm = urutPosisi(posisiWalletBagus(chain, peta, barisGmgn, suplai, s.harga ?? null))[0] ?? null;
      const gagalTop = s.tradersGagal ? `❔ belum diketahui (top trader GMGN gagal: ${s.tradersGagal})` : null;
      return { handle: f.nama, vonis: vonis.get(k)!, profil: profil.get(k) ?? null, feed: [...f.sumber], posisiKita: posisi.get(k) ?? null, nFeed: f.n, onchain: onchain.get(k) ?? null,
        gmgn: gm, gmgnKet: gm ? null : !peta.size ? `wallet ${chain} belum dikenal` : gagalTop ?? "wallet tak di top 100",
        ...(stJual.sebagian.has(k) ? { jualSebagian: stJual.sebagian.get(k)! } : {}) };
    });
    const kelasB = [...feed.entries()].filter(([k]) => vonis.get(k)!.vonis === "B").map(([k, f]) => ({ handle: f.nama, vonis: vonis.get(k)!, profil: profil.get(k) ?? null, feed: [...f.sumber] }));
    const lain = [...feed.entries()].filter(([k]) => { const v = vonis.get(k)!.vonis; return v === "BURUK" || v === "TAKDIKENAL"; }).map(([k, f]) => ({ handle: f.nama, vonis: vonis.get(k)! }));
    const barisAkhir: string[] = [];
    if (ssw.length) barisAkhir.push(`🧠 Super Smart Wallet di dalam: ${ssw.length}`);
    if (dasar.length) { const ur = [...dasar].sort((x, y) => Number(y.n) - Number(x.n)); barisAkhir.push(`🐋 <b>${dasar.length} pembeli-dasar runner</b> di dalam (beli sebelum pump di runner lain; ${ur.filter((x) => Number(x.n) >= 2).length} di ≥2 runner): ${ur.slice(0, 4).map((x) => `${String(x.w).slice(0, 4)}…${String(x.w).slice(-3)} (${x.n} runner)`).join(", ")}`); }
    if (samping.length) barisAkhir.push(`⚠ wallet pola samping caller di dalam: ${samping.slice(0, 3).map((r) => esc(String(r.n))).join(", ")}`);
    if (thesisUnik.length) barisAkhir.push(`📝 thesis: ${thesisUnik.slice(0, 3).map((t) => `${esc(t.handle)}: "${esc((t.teks ?? "").replace(/\s+/g, " ").slice(0, 90))}"`).join(" | ")}`);
    const teks = denganTautan(chain, ca, susunKartuConviction({
      topik: topikKartu, sym, chain, ca, mcKini, umurMenit: s.umurMenit, newPair: s.newPair, skor, nPembeliBagus, pemicu: h.pemicu.map((p) => p.teks),
      lolos: s.lolos, labelSaringan: s.label, alasanSaringan: s.alasan, barisTengah, pembeliBagus, dompet: posR, nRoster: roster.size, walletMilik,
      kelasB, lain, kolWallet, barisAkhir, batasSelisihPct: cfg.batasSelisihGmgnPct, maksLainTampil: cfg.maksPembeliLainTampil, nowMs,
      keteranganTopik: intiTanpaRoster ? `⚪ <b>tanpa wallet bagus roster</b> — tetap dikirim karena ${esc(a.handle)} trader inti/kolIkut (perintah 26 Sep), menunggu keputusan boss` : null,
      takTerbaca: [...(s.takTerbaca ?? []), ...(holderGagal ? [`top holder GMGN: ${holderGagal.slice(0, 80)}`] : [])],
      gmgnGagal: s.tradersGagal ?? null, sudahKeluar,
      // ⛔ wallet rugger daftar boss (3 Okt 2026): top trader + holder GMGN yang SUDAH diambil + jejak DB — peringatan, bukan penolakan
      peringatanBahaya: peringatanBahayaKartu(db, chain, ca, { top: s.traders, holders: holderMentah ?? [] }),
    }));
    notifyPipa(topikKartu, tandaiKartu(teks, gb));
    // 5 Okt 2026 (boss: "conviction yang ada 3 KOL ambil check fundamental"): ≥ fundamental.minKolConviction KOL → antre 🧭 prioritas tertinggi
    if (topikKartu === "conviction" && h.nKolJendela >= getConfig().fundamental.minKolConviction) {
      void import("./fundamentalPilih.js").then((m) => m.antreFundamentalPilih({ chain, ca, mc: mcKini ?? null, nKolConviction: h.nKolJendela }, nowMs)).catch(() => undefined);
    }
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

/**
 * FUNGSI MURNI: peristiwa sejak update terakhir → baris kartu update (kosong = tidak ada yang perlu dikabarkan).
 * `vonis` (3 Okt 2026, boss: "dibeli oleh xxxxx yang ga tau siapa itu"): bila diberikan, hanya handle ber-`tampil` (BAGUS / wallet roster)
 * yang mendapat baris ➕/🔴/📝 penuh dengan label asal; sisanya digabung "+N pembeli lain tidak dikenal (beli k, jual j)" — dan bila
 * tidak ada satu pun handle tampil, hasilnya kosong (tidak ada kartu update hanya berisi orang tak dikenal). Tanpa `vonis` = perilaku lama.
 */
export function susunUpdate(ev: PeristiwaUpdate[], riwayatBeli: Map<string, number>, rapor: Record<string, RaporKol> = {}, sisaBag: Map<string, number | null> = new Map(), onchain: Map<string, string> = new Map(),
  vonis?: (handle: string) => { tampil: boolean; label: string }): string[] {
  const baris: string[] = [];
  const lain = { n: 0, beli: 0, jual: 0 };
  const perKol = new Map<string, PeristiwaUpdate[]>();
  // dedup lintas feed: peristiwa beli/jual yang sama (handle + jenis + ember 2 mnt) cukup sekali; simpan yang punya $
  const unik = new Map<string, PeristiwaUpdate>();
  for (const e of ev) { const k = e.jenis === "thesis" ? `t|${e.handle.toLowerCase()}|${e.pada}` : `${e.jenis}|${e.handle.toLowerCase()}|${Math.floor(e.pada / 120_000)}`; const ada = unik.get(k); if (!ada || (!ada.usd && e.usd)) unik.set(k, e); }
  for (const e of [...unik.values()].sort((x, y) => x.pada - y.pada)) (perKol.get(e.handle.toLowerCase()) ?? perKol.set(e.handle.toLowerCase(), []).get(e.handle.toLowerCase())!).push(e);
  for (const [, arr] of perKol) {
    const v = vonis?.(arr[0]!.handle);
    if (v && !v.tampil) {
      const nb = arr.filter((e) => e.jenis === "beli").length, nj = arr.filter((e) => e.jenis === "jual").length;
      if (nb || nj) { lain.n++; lain.beli += nb; lain.jual += nj; }
      continue;
    }
    const nama = esc(arr[0]!.handle) + (v ? ` ${v.label}` : labelPendek(rapor[arr[0]!.handle.toLowerCase()]));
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
  if (vonis && baris.length && lain.n) baris.push(`+${lain.n} pembeli lain tidak dihitung (belum terbukti bagus di chain ini; beli ${lain.beli}, jual ${lain.jual})`);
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
    // 3 Okt 2026: hanya pembeli BAGUS (wallet UNTUNG per chain / pengecualian pemilik kolIkut, topTier.tambahan, pilihan boss) yang
    // dirinci; sisanya digabung
    const konteks = muatKonteks(db, nowMs), hRoster = handleKeRoster(db, t.chain);
    const vonisUpdate = (hd: string) => { const v = vonisHandle(hd, t.chain, konteks, hRoster); return { tampil: v.vonis === "BAGUS", label: labelVonis(v) }; };
    const tampil = ev.filter((e) => e.jenis !== "thesis" && vonisUpdate(e.handle).tampil).map((e) => e.handle);
    const onchain = tampil.length ? await teksSisaBanyak(db, t.chain, t.ca, tampil, nowMs).catch(() => new Map<string, string>()) : new Map<string, string>();
    const baris = susunUpdate(ev, riwayat, konteks.rapor, sisaBag, onchain, vonisUpdate);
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
