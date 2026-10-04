// NARASI MELEDAK (26 Sep 2026, perintah pemilik): "Tren besar seperti SUPER INU: Trump post super intelligent → keluar Super Inu,
// banyak KOL bicara di X — saatnya ambil momen. Narasi meledak masuk ke GROUP 'Narasi meledak' saja. Narasi meledak biasanya di X
// juga banyak yang promote CA-nya." Perubahan spek (26 Sep, pemilik): kartu ke TOPIK CONVICTION yang sudah ada, bukan grup terpisah;
// cek X oleh agen AI (antrean xRiset), kartu 𝕏 menyusul. HANYA KARTU & DATA — tanpa posisi, tanpa uang, tanpa saklar live.
//
// Fakta data (server 26 Sep): radar katalis (katalis.ts) melihat ±20 token Solana simbol SI (tiruan, mati di $4–15K), tetapi
// pemenang = token SI yang SUDAH ADA dan besar — Solana DEW9dSN6… (stonkfun, MC $5,9M, holder 9,6K→12K) dan Robinhood 0xd36b68e9…
// (Super Inu, dibeli KOL Iknowwhyy di $880K, NachSOL di $4,4M, dijual $4,2M). pilihPemimpin katalis hanya melihat token baru ≤ 6 jam
// di SATU chain → pemimpin lama terlewat. Modul ini:
//   1. PEMICU dari klaster katalis yang ada (katalis_klaster, aktif ≤ jendelaMenit): ≥ minToken token baru simbol sama dalam
//      jendelaMenit, ATAU klaster berkunci x:<handle tokoh>/<status>. Klaster lintas chain dengan simbol sama = SATU narasi.
//   2. PEMIMPIN LINTAS CHAIN dari DB: tokens (indeks lower(symbol)), kol_alert beli 24 j (simbol/nama), token klaster (katalis_token)
//      — disegarkan dengan GMGN token info (MC/holder/likuiditas) untuk kandidat teratas (dibatasi per tick). Urutan bukti
//      (pilihPemimpinNarasi): likuiditas nyata & bukan pool anomali → MC (ember setengah dekade) → holder → jumlah KOL berbeda beli
//      24 j. Tiruan baru (umur ≤ 6 j, holder < ambang, tanpa KOL) dikecualikan dan hanya dihitung.
//   3. KARTU HTML ke TOPIK CONVICTION grup pipa (notifyPipa("conviction"), perubahan spek pemilik 26 Sep — bukan grup terpisah,
//      bukan chat utama). Satu kartu per narasi per jedaKartuJam; update bila pemimpin berganti atau KOL baru masuk (jeda ≥
//      jedaUpdateMenit, maks maksKartuPerJam total). Pemimpin diantrekan ke riset X agen AI (xRiset.ts) → kartu 𝕏 RISET X menyusul.
//      NARASI 24 JAM (3 Okt 2026, boss: "narasi hanya butuh 24 jam saja"): semua kartu lanjutan hanya ≤ 24 j sejak kartu pertama
//      episode (episodeNarasi); episode baru sesudah narasi diam ≥ 24 j. Paper narasi_kartu tetap dinilai sampai 24 j; kartu 𝕏 RISET X
//      susulan & pemimpin bangkit (lookback klaster 7 hari) tidak berubah.
//   4. PAPER (narasi_kartu, tanpa posisi): kartu yang menetapkan pemimpin = $10 di harga lilin pertama sesudah kartu, jual 50 % di
//      2×, sisa (moonbag) SL impas sesudah TP, tanpa SL sebelum TP; dinilai dari lilin GMGN 1 m (60 mnt) + 15 m (sampai 24 j) pada
//      1/6/24 j — puncak, x_1j/6j/24j, paper_usd.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { notifyPipa } from "../events.js";
import { normSimbol, SIMBOL_UMUM, TOKOH, HOLDER_ANOMALI_PEMIMPIN, type TokenRingkas } from "./katalis.js";
import { fetchTokenInfo, fetchKlineOpenRentang, type ResolusiKline } from "../collectors/gmgnOpen.js";
import { aksesApiX, barisBuzzToken } from "./xBuzz.js";
import { antreXRiset, kirimKartuXRisetTertunda } from "./xRiset.js";
import { barisThesis, thesisToken, type ThesisRingkas } from "./thesisToken.js";
import type { Candle, Chain } from "../collectors/types.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// ---------- ambang (pilihan awal, dikalibrasi dengan narasi_kartu) ----------------------------------------------
export const AMBANG_NARASI = {
  umurTiruanJam: 6,             // token lebih muda dari ini …
  holderTiruanMin: 150,         // … dengan holder < ini (atau tak diketahui) DAN tanpa KOL beli 24 j = tiruan
  likuiditasNyataMin: 5_000,    // likuiditas ≥ ini = "likuiditas nyata" (tingkat 0)
  holderAnomali: HOLDER_ANOMALI_PEMIMPIN, // holder < ini …
  mcAnomali: 50_000,            // … sementara MC > ini = pool anomali (ATH/MC palsu)
  likuiditasAnomali: 3_000,     // likuiditas < ini …
  mcAnomaliLik: 100_000,        // … sementara MC > ini = pool anomali
  tokenSegarJam: 48,            // baris tokens tanpa pembaruan ≥ ini (dan tanpa KOL/klaster) = data basi, diabaikan
  // 27 Sep 2026 (boss "Ubah aja"): kartu PAIDBOT 04:53 menampilkan pesaing ber-holder 3 dan 2 (likuiditas tercatat → tingkat
  // bukti 0) di atas token asli ber-holder ratusan. Holder DIKETAHUI < ini = bukan kandidat (null = tak diketahui, tetap boleh).
  holderKandidatMin: 10,
  // 27 Sep 2026 19:5x (boss "kamu yang putuskan"): kartu $ALGONLIN 19:28 dikirim dengan MC pemimpin $37 (token sudah −99,5 %).
  // MC pemimpin DIKETAHUI (sesudah disegarkan) < ini = narasi mati → tanpa kartu. null = tak diketahui, tetap boleh.
  mcKartuMin: 1_000,
  // 28 Sep 2026 (boss): "posisikan global fee terbanyak di atas; fee di bawah 0.4 SOL indikasi bot (khusus solana)". KOYUKI:
  // volume $6 jt tapi total fee 0,13 SOL = wash trading bot. Fee = total_fee GMGN (satuan koin native chain).
  feeBotSol: 0.4,
  // 3 Okt 2026 (boss: "narasi hanya butuh 24 jam saja gausah terlalu lama"): kartu lanjutan (🔄 pemimpin berganti, ➕ KOL baru, 'baru'
  // ulang tiap jedaKartuJam) hanya ≤ 24 jam sejak kartu PERTAMA episode narasi; sesudah itu narasi diam.
  umurNarasiMaksJam: 24,
  // episode baru hanya sesudah narasi diam (tanpa kartu) ≥ ini — angka yang sama dengan umur maks (perintah boss yang sama)
  istirahatNarasiJam: 24,
} as const;

const JAM = 3_600_000;
const MODAL_PAPER = 10;

// ---------- normalisasi ------------------------------------------------------------------------------------------
/** FUNGSI MURNI: nama token ternormalisasi (huruf/angka Unicode, huruf besar, ≥ 3, bukan simbol umum). "Super Inu" → SUPERINU. */
export function normNama(nama: string | null | undefined): string | null {
  const s = (nama ?? "").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (s.length < 3 || SIMBOL_UMUM.has(s)) return null;
  return s;
}
/** Kunci CA untuk dedupe lintas sumber: EVM (0x…) huruf kecil, Solana apa adanya. */
export const kunciCa = (ca: string): string => (ca.startsWith("0x") ? ca.toLowerCase() : ca);

// ---------- pemicu: klaster katalis → narasi --------------------------------------------------------------------
export interface BarisKlasterNarasi { id: number; kunci: string; chain: string; tokoh: string | null; diperbarui_pada: number; token_json: string }
export interface PemicuNarasi {
  narasi: string;               // simbol ternormalisasi
  kunci: string[];
  klasterId: number[];
  chains: string[];
  tokoh: string | null;
  nTokenJam: number;            // token terbanyak lahir dalam satu jendela jendelaMenit (maks lintas klaster)
  token: Array<TokenRingkas & { chain: string }>;
}

/** FUNGSI MURNI: jumlah maksimum token yang lahir dalam jendela geser `jendelaMs`. */
export function maksDalamJendela(lahirMs: number[], jendelaMs: number): number {
  const a = [...lahirMs].filter((x) => Number.isFinite(x) && x > 0).sort((x, y) => x - y);
  let best = 0;
  for (let i = 0, j = 0; j < a.length; j++) {
    while (a[j]! - a[i]! > jendelaMs) i++;
    best = Math.max(best, j - i + 1);
  }
  return best;
}

/** FUNGSI MURNI: klaster katalis aktif → narasi yang memenuhi syarat (≥ minToken token baru dalam jendela, atau klaster URL tokoh).
 *  Simbol narasi: kunci sym:X → X; kunci x:… → simbol ternormalisasi terbanyak di antara token klaster. */
export function narasiDariKlaster(rows: BarisKlasterNarasi[], o: { minToken: number; jendelaMenit: number }): PemicuNarasi[] {
  const per = new Map<string, PemicuNarasi>();
  for (const r of rows) {
    let token: TokenRingkas[] = [];
    try { token = JSON.parse(r.token_json) as TokenRingkas[]; } catch { continue; }
    let narasi: string | null = null;
    if (r.kunci.startsWith("sym:")) narasi = normSimbol(r.kunci.slice(4));
    else {
      const hit = new Map<string, number>();
      for (const t of token) { const s = normSimbol(t.symbol); if (s) hit.set(s, (hit.get(s) ?? 0) + 1); }
      narasi = [...hit.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    }
    if (!narasi) continue;
    const nJam = maksDalamJendela(token.map((t) => t.lahir), o.jendelaMenit * 60_000);
    const handle = r.kunci.startsWith("x:") ? r.kunci.slice(2, r.kunci.indexOf("/") > 0 ? r.kunci.indexOf("/") : undefined) : null;
    const tokoh = r.tokoh ?? (handle && TOKOH.has(handle) ? handle : null);
    const lolos = nJam >= o.minToken || (r.kunci.startsWith("x:") && !!tokoh);
    if (!lolos) continue;
    const p = per.get(narasi) ?? { narasi, kunci: [], klasterId: [], chains: [], tokoh: null, nTokenJam: 0, token: [] };
    p.kunci.push(r.kunci); p.klasterId.push(r.id);
    if (!p.chains.includes(r.chain)) p.chains.push(r.chain);
    p.tokoh = p.tokoh ?? tokoh;
    p.nTokenJam = Math.max(p.nTokenJam, nJam);
    for (const t of token) if (!p.token.some((x) => x.ca === t.ca)) p.token.push({ ...t, chain: r.chain });
    per.set(narasi, p);
  }
  // klaster x: tanpa sym: tetap dihitung; narasi dengan kunci sym: dan x: yang simbolnya sama digabung di atas
  return [...per.values()].sort((a, b) => a.narasi.localeCompare(b.narasi));
}

// ---------- kandidat & pemilihan pemimpin -------------------------------------------------------------------------
export interface KolBeli { handle: string; mc: number | null; pada: number }
export interface KandidatNarasi {
  chain: string; ca: string; simbol: string | null; nama: string | null;
  mc: number | null; holder: number | null; likuiditas: number | null; lahir: number | null;
  kol: KolBeli[];               // KOL BERBEDA yang beli 24 j (beli pertama per handle)
  dariKlaster: boolean;         // token anggota klaster katalis (token baru)
  feeNative?: number | null;    // global fee (total_fee GMGN, koin native chain) — hanya kandidat yang disegarkan
}
/** FUNGSI MURNI: Solana dengan global fee DIKETAHUI < feeBotSol = indikasi volume bot. */
export const feeBot = (k: KandidatNarasi): boolean => k.chain === "solana" && k.feeNative !== undefined && k.feeNative !== null && k.feeNative < AMBANG_NARASI.feeBotSol;

/** FUNGSI MURNI: tiruan baru = umur ≤ umurTiruanJam (atau anggota klaster tanpa umur) DAN holder < holderTiruanMin (null = tak
 *  terbukti besar) DAN tanpa KOL beli 24 j. */
export function tiruanBaru(k: KandidatNarasi, nowMs: number): boolean {
  const muda = k.lahir !== null ? nowMs - k.lahir <= AMBANG_NARASI.umurTiruanJam * JAM : k.dariKlaster;
  return muda && (k.holder ?? 0) < AMBANG_NARASI.holderTiruanMin && k.kol.length === 0;
}
/** FUNGSI MURNI: pool anomali TERBUKTI (holder sangat sedikit atau likuiditas sangat tipis padahal MC tinggi). */
export function anomaliNarasi(k: KandidatNarasi): boolean {
  const mc = k.mc ?? 0;
  return (k.holder !== null && k.holder < AMBANG_NARASI.holderAnomali && mc > AMBANG_NARASI.mcAnomali)
    || (k.likuiditas !== null && k.likuiditas < AMBANG_NARASI.likuiditasAnomali && mc > AMBANG_NARASI.mcAnomaliLik);
}
/** 0 = likuiditas nyata & bukan anomali; 1 = likuiditas tak diketahui; 2 = likuiditas tipis atau anomali. */
export function tingkatBukti(k: KandidatNarasi): number {
  if (anomaliNarasi(k)) return 2;
  if (k.likuiditas === null) return 1;
  return k.likuiditas >= AMBANG_NARASI.likuiditasNyataMin ? 0 : 2;
}
const emberMc = (mc: number | null): number => (mc && mc > 0 ? Math.floor(Math.log10(mc) * 2) : -1);

/** FUNGSI MURNI: urut kandidat (terbaik dulu) — tingkat bukti ↑, ember MC (setengah dekade) ↓, holder ↓, n KOL ↓, MC ↓, ca. */
export function urutKandidat(ks: KandidatNarasi[]): KandidatNarasi[] {
  // 28 Sep 2026 (boss): indikasi bot (fee Solana < 0,4 SOL) paling bawah; lalu GLOBAL FEE terbesar di atas (fee diketahui > tak diketahui).
  return [...ks].sort((a, b) =>
    Number(feeBot(a)) - Number(feeBot(b))
    || ((b.feeNative ?? -1) - (a.feeNative ?? -1))
    || tingkatBukti(a) - tingkatBukti(b)
    || emberMc(b.mc) - emberMc(a.mc)
    || (b.holder ?? -1) - (a.holder ?? -1)
    || b.kol.length - a.kol.length
    || (b.mc ?? 0) - (a.mc ?? 0)
    || a.ca.localeCompare(b.ca));
}

export interface PilihanNarasi { pemimpin: KandidatNarasi | null; pesaing: KandidatNarasi[]; nTiruan: number; urut: KandidatNarasi[]; nHolderKecil?: number;
  /** 5 Okt 2026 (boss: "harus dikirim juga kembarannya … belum tentu yang pemimpin menang, bisa balik arah"): SEMUA kandidat selain
   *  pemimpin (pesaing, tiruan baru, holder kecil), urut sama dengan pemimpin — ditampilkan di kartu, tidak lagi hanya dihitung. */
  kembaran?: KandidatNarasi[] }
/** FUNGSI MURNI: pemimpin lintas chain. Tiruan baru dikecualikan (dihitung saja); tanpa kandidat non-tiruan → pemimpin null. */
export function pilihPemimpinNarasi(ks: KandidatNarasi[], nowMs: number): PilihanNarasi {
  const bukan = ks.filter((k) => !tiruanBaru(k, nowMs));
  const layak = bukan.filter((k) => k.holder === null || k.holder >= AMBANG_NARASI.holderKandidatMin);
  const urut = urutKandidat(layak);
  const pemimpin = urut[0] ?? null;
  return { pemimpin, pesaing: urut.slice(1, 3), nTiruan: ks.length - bukan.length, urut, nHolderKecil: bukan.length - layak.length,
    kembaran: urutKandidat(ks.filter((k) => !pemimpin || k.ca !== pemimpin.ca || k.chain !== pemimpin.chain)) };
}

// ---------- keputusan kartu ---------------------------------------------------------------------------------------
export interface KartuLalu { pada: number; jenis: string; ca: string | null; posisi: number; kolSemua: string[] }
export type JenisKartu = "baru" | "update_pemimpin" | "update_kol";
/** FUNGSI MURNI: kartu narasi berikutnya. `riwayat` = kartu narasi ini (terbaru dulu). Satu 'baru' per jedaKartuJam; di dalam
 *  jendela itu hanya update bila pemimpin berganti atau KOL baru masuk, jeda ≥ jedaUpdateMenit dari kartu terakhir. posisi = 1
 *  bila pemimpin ini belum pernah jadi posisi paper di jendela itu. */
export function putuskanKartu(riwayat: KartuLalu[], ca: string, kolSemua: string[], nowMs: number, o: { jedaKartuJam: number; jedaUpdateMenit: number }):
  { kirim: boolean; jenis: JenisKartu | null; posisi: number; kolBaru: string[] } {
  const baru = riwayat.find((r) => r.jenis === "baru");
  if (!baru || nowMs - baru.pada >= o.jedaKartuJam * JAM) return { kirim: true, jenis: "baru", posisi: 1, kolBaru: [] };
  const jendela = riwayat.filter((r) => r.pada >= baru.pada);
  const lalu = riwayat[0]!;
  if (nowMs - lalu.pada < o.jedaUpdateMenit * 60_000) return { kirim: false, jenis: null, posisi: 0, kolBaru: [] };
  const sudahPosisi = jendela.some((r) => r.posisi === 1 && r.ca !== null && kunciCa(r.ca) === kunciCa(ca));
  if (!lalu.ca || kunciCa(lalu.ca) !== kunciCa(ca)) return { kirim: true, jenis: "update_pemimpin", posisi: sudahPosisi ? 0 : 1, kolBaru: [] };
  const dikenal = new Set(jendela.flatMap((r) => r.kolSemua));
  const kolBaru = kolSemua.filter((h) => !dikenal.has(h));
  if (kolBaru.length) return { kirim: true, jenis: "update_kol", posisi: 0, kolBaru };
  return { kirim: false, jenis: null, posisi: 0, kolBaru: [] };
}

/** FUNGSI MURNI: episode narasi saat ini. `riwayat` = kartu narasi ini, TERBARU DULU. Rantai = kartu-kartu berurutan yang jaraknya
 *  < istirahatNarasiJam; mulai = kartu tertua di rantai itu. Kartu terbaru ≥ istirahat jam lalu → {mulai: null} (episode baru boleh).
 *  kedaluwarsa = episode sudah berumur ≥ umurNarasiMaksJam → tidak ada kartu lagi sampai narasi diam ≥ istirahatNarasiJam. */
export function episodeNarasi(riwayat: KartuLalu[], nowMs: number, o: { umurNarasiMaksJam: number; istirahatNarasiJam: number } = AMBANG_NARASI): { mulai: number | null; kedaluwarsa: boolean } {
  const urut = [...riwayat].sort((a, b) => b.pada - a.pada);
  if (!urut.length || nowMs - urut[0]!.pada >= o.istirahatNarasiJam * JAM) return { mulai: null, kedaluwarsa: false };
  let mulai = urut[0]!.pada;
  for (let i = 1; i < urut.length; i++) {
    if (mulai - urut[i]!.pada >= o.istirahatNarasiJam * JAM) break;
    mulai = urut[i]!.pada;
  }
  return { mulai, kedaluwarsa: nowMs - mulai >= o.umurNarasiMaksJam * JAM };
}

// ---------- kartu HTML --------------------------------------------------------------------------------------------
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmtUsd = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`);
const fmtAngka = (v: number | null): string => (v === null ? "?" : v >= 10_000 ? `${(v / 1000).toFixed(1)}K` : String(v));
const fmtUmur = (lahir: number | null, nowMs: number): string => {
  if (lahir === null) return "?";
  const m = Math.max(0, (nowMs - lahir) / 60_000);
  return m < 120 ? `${Math.round(m)} mnt` : m < 48 * 60 ? `${(m / 60).toFixed(1)} j` : `${Math.round(m / 1440)} hari`;
};
const gmgnSlug = (chain: string): string => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" } as Record<string, string>)[chain] ?? chain;
export const tautanGmgn = (chain: string, ca: string): string => `https://gmgn.ai/${gmgnSlug(chain)}/token/${REF_GMGN}_${ca}`;

const SIMBOL_NATIVE: Record<string, string> = { solana: "SOL", bsc: "BNB", base: "ETH", robinhood: "ETH", arc: "USDC" };
const barisFee = (k: KandidatNarasi): string => (k.feeNative === undefined || k.feeNative === null ? "" : ` · fee ${k.feeNative >= 10 ? k.feeNative.toFixed(0) : k.feeNative.toFixed(2)} ${SIMBOL_NATIVE[k.chain] ?? ""}${feeBot(k) ? " ⚠️ indikasi bot (fee < " + AMBANG_NARASI.feeBotSol + " SOL)" : ""}`);
export function susunKartuNarasi(o: { pemicu: PemicuNarasi; jenis: JenisKartu; pilihan: PilihanNarasi & { pemimpin: KandidatNarasi }; buzz: string; kolBaru: string[]; nowMs: number; thesis?: ThesisRingkas[] }): string {
  const { pemicu, pilihan, nowMs } = o;
  const p = pilihan.pemimpin;
  const judul = o.jenis === "baru" ? "🌋 <b>NARASI MELEDAK</b>" : o.jenis === "update_pemimpin" ? "🔄 <b>NARASI MELEDAK · PEMIMPIN BERGANTI</b>" : "➕ <b>NARASI MELEDAK · KOL BARU</b>";
  const xKunci = pemicu.kunci.find((k) => k.startsWith("x:"));
  const baris = [
    `${judul}: $${esc(pemicu.narasi)}`,
    `⚡ pemicu: ${pemicu.tokoh ? `@${esc(pemicu.tokoh)} · ` : ""}${xKunci ? `x.com/${esc(xKunci.slice(2).replace("/", "/status/"))} · ` : ""}klaster ${pemicu.nTokenJam} token baru/jam · chain ${pemicu.chains.map((c) => c.toUpperCase()).join("+")}`,
    `👑 <b>PEMIMPIN</b> [${p.chain.toUpperCase()}] ${esc(p.simbol ?? "?")}${p.nama ? ` (${esc(p.nama)})` : ""} · <i>sementara — belum tentu menang, bisa berbalik</i>`,
    `MC ${fmtUsd(p.mc)} · holder ${fmtAngka(p.holder)} · likuiditas ${fmtUsd(p.likuiditas)} · umur ${fmtUmur(p.lahir, nowMs)}${barisFee(p)}${anomaliNarasi(p) ? " · ⚠️ pool anomali" : ""}`,
    p.kol.length
      ? `👥 KOL beli 24 j (${p.kol.length}): ${p.kol.slice(0, 8).map((k) => `${esc(k.handle)}${o.kolBaru.includes(k.handle.toLowerCase()) ? " 🆕" : ""} @ ${fmtUsd(k.mc)}`).join(", ")}`
      : "👥 KOL beli 24 j: belum ada di data kita",
    ...barisThesis(o.thesis ?? [], nowMs), // pemilik: thesis terekam wajib dimasukkan bila ada (tanpa thesis → tanpa baris)
    `<code>${p.ca}</code>`,
    tautanGmgn(p.chain, p.ca),
  ];
  // 5 Okt 2026 (boss): SEMUA kembaran dikirim (pesaing 🥈, tiruan baru 🐑, holder sangat kecil) — pemimpin bisa berbalik
  const kembaran = pilihan.kembaran ?? pilihan.pesaing;
  if (kembaran.length) {
    const MAKS = 8; // batas pesan Telegram 4096 huruf (kartu tanpa pemecah)
    const pesaingCa = new Set(pilihan.pesaing.map((x) => x.chain + "|" + x.ca));
    baris.push(`🐑 <b>kembaran (${kembaran.length})</b> — token bernama sama, urut terkuat:`);
    for (const s of kembaran.slice(0, MAKS)) {
      const tanda = pesaingCa.has(s.chain + "|" + s.ca) ? "🥈 " : tiruanBaru(s, nowMs) ? "🐑 tiruan baru · " : s.holder !== null && s.holder < AMBANG_NARASI.holderKandidatMin ? "⚠️ holder sangat kecil · " : "";
      baris.push(`• ${tanda}[${s.chain.toUpperCase()}] ${esc(s.simbol ?? "?")} · MC ${fmtUsd(s.mc)} · holder ${fmtAngka(s.holder)} · lik ${fmtUsd(s.likuiditas)} · umur ${fmtUmur(s.lahir, nowMs)}${barisFee(s)}${s.kol.length ? ` · ${s.kol.length} KOL` : " · 0 KOL"}${o.kolBaru.some((h) => s.kol.some((k) => k.handle.toLowerCase() === h)) ? " 🆕" : ""}\n  <code>${s.ca}</code> ${tautanGmgn(s.chain, s.ca)}`);
    }
    if (kembaran.length > MAKS) baris.push(`+${kembaran.length - MAKS} kembaran lain (lihat kartu katalis)`);
  }
  baris.push(`🐑 tiruan baru: ${pilihan.nTiruan} dari ${kembaran.length + 1} token`);
  baris.push(o.buzz);
  baris.push("<i>DATA, bukan saran beli. Paper $10 (50 % di 2×, sisa SL impas) dicatat untuk penilaian.</i>");
  return baris.join("\n");
}

// ---------- paper: penilaian dari lilin ---------------------------------------------------------------------------
export interface HasilPaperNarasi {
  hargaMasuk: number | null; x1j: number | null; x6j: number | null; x24j: number | null; puncakX: number | null;
  paperUsd: number | null; status: "pegang" | "tp" | "tutup" | null; dinilaiJam: number;
}
/** FUNGSI MURNI: $modal di OPEN lilin pertama yang dimulai ≥ saat kartu (tanpa look-ahead); jual 50 % di 2× (high ≥ 2×), sisa
 *  SL impas (low ≤ harga masuk) mulai lilin SESUDAH lilin TP (satu lilin tidak bisa dipastikan urutan high/low); tanpa SL sebelum
 *  TP. Lilin di luar [masuk, min(sampaiMs, kartu+24 j)] diabaikan. Nilai akhir = terealisasi + sisa × close terakhir. */
export function nilaiPaperNarasi(lilin: Candle[], kartuMs: number, sampaiMs: number, modal = MODAL_PAPER): HasilPaperNarasi {
  const batas = Math.min(sampaiMs, kartuMs + 24 * JAM);
  const urut = [...lilin].filter((c) => c.close > 0).sort((a, b) => a.ts - b.ts);
  const iMasuk = urut.findIndex((c) => c.ts * 1000 >= kartuMs);
  const dinilaiJam = Math.max(0, (batas - kartuMs) / JAM);
  const kosong: HasilPaperNarasi = { hargaMasuk: null, x1j: null, x6j: null, x24j: null, puncakX: null, paperUsd: null, status: null, dinilaiJam };
  if (iMasuk < 0) return kosong;
  const p0 = urut[iMasuk]!.open > 0 ? urut[iMasuk]!.open : urut[iMasuk]!.close;
  const jendela = urut.slice(iMasuk).filter((c) => c.ts * 1000 <= batas);
  if (!jendela.length || !(p0 > 0)) return kosong;
  const unit = modal / p0;
  let sisa = 1, realisasi = 0, status: "pegang" | "tp" | "tutup" = "pegang", puncak = 0, iTp = -1;
  jendela.forEach((c, i) => {
    puncak = Math.max(puncak, c.high);
    if (status === "tutup") return;
    if (status === "tp" && i > iTp && c.low <= p0) { realisasi += sisa * unit * p0; sisa = 0; status = "tutup"; return; }
    if (status === "pegang" && c.high >= 2 * p0) { realisasi += 0.5 * unit * 2 * p0; sisa = 0.5; status = "tp"; iTp = i; }
  });
  const pada = (jam: number): number | null => {
    if (kartuMs + jam * JAM > batas) return null;
    const c = [...jendela].reverse().find((x) => x.ts * 1000 <= kartuMs + jam * JAM);
    return c ? c.close / p0 : null;
  };
  const akhir = jendela[jendela.length - 1]!.close;
  return { hargaMasuk: p0, x1j: pada(1), x6j: pada(6), x24j: pada(24), puncakX: puncak / p0, paperUsd: realisasi + sisa * unit * akhir, status, dinilaiJam };
}

// ---------- pengumpulan kandidat dari DB --------------------------------------------------------------------------
export const BARIS_X_MENYUSUL = "𝕏 ⏳ riset X oleh agen AI menyusul (kartu 𝕏 RISET X terpisah)";
export interface InfoSegar { mc: number | null; holder: number | null; likuiditas: number | null; lahir: number | null; feeNative?: number | null }
export interface DepsNarasi {
  info: (chain: string, ca: string) => Promise<InfoSegar | null>;
  lilin: (chain: string, ca: string, res: ResolusiKline, dariMs: number, sampaiMs: number) => Promise<Candle[]>;
  buzz: (ca: string, ticker: string | null, nowMs: number) => Promise<string>;
  kirim: (teks: string) => void;
}
export const DEPS_NARASI_ASLI: DepsNarasi = {
  info: async (chain, ca) => {
    const i = await fetchTokenInfo(chain as Chain, ca, 300_000);
    const fee = Number((i?.raw as Record<string, unknown> | undefined)?.total_fee);
    return i ? { mc: i.mcap, holder: i.holderCount, likuiditas: i.liquidity, lahir: i.openTimestampMs, feeNative: Number.isFinite(fee) ? fee : null } : null;
  },
  lilin: (chain, ca, res, dari, sampai) => fetchKlineOpenRentang(chain as Chain, ca, res, dari, sampai, 600_000),
  // 𝕏: API pencarian hanya bila xCari dipasang (opsi); jalur utama = riset agen AI yang menyusul sebagai kartu terpisah.
  buzz: async (ca, ticker, nowMs) => (aksesApiX() ? barisBuzzToken(ca, ticker, nowMs) : BARIS_X_MENYUSUL),
  kirim: (teks) => notifyPipa("conviction", teks),
};

const isBeli = (arah: string): boolean => /^(beli|buy)$/i.test(arah);

/** DB (tanpa jaringan): kandidat narasi dari tokens (indeks lower(symbol)), kol_alert beli 24 j, dan token klaster. */
export function kumpulkanKandidat(db: Database.Database, pemicu: PemicuNarasi, nowMs: number): KandidatNarasi[] {
  const per = new Map<string, KandidatNarasi & { mcPada: number }>();
  const ambil = (chain: string, ca: string): KandidatNarasi & { mcPada: number } => {
    const k = `${chain}|${kunciCa(ca)}`;
    let r = per.get(k);
    if (!r) { r = { chain, ca, simbol: null, nama: null, mc: null, holder: null, likuiditas: null, lahir: null, kol: [], dariKlaster: false, mcPada: 0 }; per.set(k, r); }
    return r;
  };
  const setMc = (r: { mc: number | null; mcPada: number }, mc: number | null | undefined, pada: number): void => {
    if (mc !== null && mc !== undefined && mc > 0 && pada >= r.mcPada) { r.mc = mc; r.mcPada = pada; }
  };

  // 1) token klaster (anggota tiruan/baru) + statistik katalis_token
  const statKt = db.prepare("SELECT holder_terakhir h, lahir, dicek_pada, launchpad FROM katalis_token WHERE ca = ?");
  const namaTok = db.prepare("SELECT name FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1");
  const namaSet = new Map<string, number>();
  for (const t of pemicu.token) {
    const r = ambil(t.chain, t.ca);
    r.dariKlaster = true;
    r.simbol = r.simbol ?? t.symbol;
    const st = statKt.get(t.ca) as { h: number | null; lahir: number | null; dicek_pada: number | null } | undefined;
    r.holder = st?.h ?? t.holder ?? r.holder;
    r.lahir = st?.lahir ?? t.lahir ?? r.lahir;
    setMc(r, t.mc, 1); // mc_saat_deteksi: paling tua, kalah dari sumber mana pun yang bertanggal
    const nm = (namaTok.get(t.chain, t.ca) as { name: string | null } | undefined)?.name ?? null;
    if (nm) { r.nama = nm; const n = normNama(nm); if (n) namaSet.set(n, (namaSet.get(n) ?? 0) + 1); }
  }
  // 2) kol_alert beli 24 j dengan simbol/nama narasi
  const namaTeratas = [...namaSet.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  const cocokSimbol = (sym: string | null, nama: string | null): boolean => {
    const s = normSimbol(sym), n = normNama(nama);
    return s === pemicu.narasi || (s !== null && namaTeratas.includes(s)) || (n !== null && (n === pemicu.narasi || namaTeratas.includes(n)));
  };
  const alert24 = db.prepare("SELECT handle, arah, chain, ca, symbol, nama, mcap_usd, pada FROM kol_alert WHERE pada >= ? AND ca IS NOT NULL AND chain IS NOT NULL")
    .all(nowMs - 24 * JAM) as Array<{ handle: string; arah: string; chain: string; ca: string; symbol: string | null; nama: string | null; mcap_usd: number | null; pada: number }>;
  for (const a of alert24) {
    if (!isBeli(a.arah) || !cocokSimbol(a.symbol, a.nama)) continue;
    const r = ambil(a.chain, a.ca);
    r.simbol = r.simbol ?? a.symbol; r.nama = r.nama ?? a.nama;
    setMc(r, a.mcap_usd, a.pada);
  }
  // 3) tokens (indeks idx_tokens_lower_symbol) — simbol narasi & nama narasi sebagai simbol, dengan/ tanpa '$'
  const varian = [...new Set([pemicu.narasi, ...namaTeratas].flatMap((v) => [v.toLowerCase(), `$${v.toLowerCase()}`]))];
  const baris = db.prepare(`SELECT chain, address, symbol, name, mcap_usd, liquidity_usd, holder_count, pair_created_at, first_seen_at, last_updated_at
    FROM tokens WHERE lower(symbol) IN (${varian.map(() => "?").join(",")}) LIMIT 300`).all(...varian) as Array<{
      chain: string; address: string; symbol: string | null; name: string | null; mcap_usd: number | null; liquidity_usd: number | null;
      holder_count: number | null; pair_created_at: number | null; first_seen_at: number | null; last_updated_at: number | null }>;
  for (const t of baris) {
    const k = `${t.chain}|${kunciCa(t.address)}`;
    const segar = (t.last_updated_at ?? 0) >= nowMs - AMBANG_NARASI.tokenSegarJam * JAM;
    if (!segar && !per.has(k)) continue; // baris basi tanpa bukti lain (KOL/klaster) = token lama tak terkait
    const r = ambil(t.chain, t.address);
    r.simbol = r.simbol ?? t.symbol; r.nama = r.nama ?? t.name;
    setMc(r, t.mcap_usd, t.last_updated_at ?? 0);
    if (t.liquidity_usd !== null) r.likuiditas = t.liquidity_usd;
    if (t.holder_count !== null && (r.holder === null || t.holder_count > r.holder)) r.holder = t.holder_count;
    const lahir = t.pair_created_at ?? null;
    if (lahir && (r.lahir === null || lahir < r.lahir)) r.lahir = lahir;
    if (r.lahir === null && t.first_seen_at) r.lahir = t.first_seen_at; // batas atas umur (paling muda) — konservatif
  }
  // 4) KOL berbeda yang beli 24 j per kandidat (kol_alert per ca, indeks idx_kol_alert_ca) + buku_call leaderboard/degentape
  const kolCa = db.prepare("SELECT handle, arah, mcap_usd, pada FROM kol_alert WHERE (ca = ? OR ca = ?) AND pada >= ? ORDER BY pada");
  let bukuCall: Database.Statement | null = null;
  try { bukuCall = db.prepare("SELECT caller handle, pada FROM buku_call WHERE (ca = ? OR ca = ?) AND aksi = 'buy' AND sumber IN ('fomoleaderboardfeed','degentape') AND pada >= ? ORDER BY pada"); } catch { bukuCall = null; }
  for (const r of per.values()) {
    const kol = new Map<string, KolBeli>();
    for (const a of kolCa.all(r.ca, kunciCa(r.ca), nowMs - 24 * JAM) as Array<{ handle: string; arah: string; mcap_usd: number | null; pada: number }>) {
      if (!isBeli(a.arah)) continue;
      const h = a.handle.toLowerCase();
      if (!kol.has(h)) kol.set(h, { handle: a.handle, mc: a.mcap_usd, pada: a.pada });
    }
    if (bukuCall) for (const b of bukuCall.all(r.ca, kunciCa(r.ca), nowMs - 24 * JAM) as Array<{ handle: string; pada: number }>) {
      const h = String(b.handle ?? "").replace(/^@/, "").toLowerCase();
      if (h && !kol.has(h)) kol.set(h, { handle: String(b.handle).replace(/^@/, ""), mc: null, pada: b.pada });
    }
    r.kol = [...kol.values()];
  }
  return [...per.values()].map(({ mcPada: _mp, ...k }) => k);
}

// ---------- job ---------------------------------------------------------------------------------------------------
export async function narasiMeledakTick(nowMs: number | AbortSignal = Date.now(), deps: DepsNarasi = DEPS_NARASI_ASLI):
  Promise<{ narasi: number; tanpaPemimpin: number; kartu: number; terkirim: number; dinilai: number; xRisetKartu: number; kedaluwarsa: number }> {
  // 27 Sep 2026: jobAman meneruskan AbortSignal sebagai argumen PERTAMA → dulu jadi "nowMs" (objek) → semua kueri gagal bind sejak
  // 26 Sep (131× "kirim kartu riset X gagal" / 3 j; kartu narasi & 𝕏 RISET X tak pernah terkirim). Bukan angka → jam sekarang.
  if (typeof nowMs !== "number") nowMs = Date.now();
  const out = { narasi: 0, tanpaPemimpin: 0, kartu: 0, terkirim: 0, dinilai: 0, xRisetKartu: 0, kedaluwarsa: 0 };
  const db = getDb();
  // kartu susulan 𝕏 RISET X (hasil agen yang sudah masuk lewat CLI x-riset) — selalu, tidak tergantung saklar narasi
  try { out.xRisetKartu = kirimKartuXRisetTertunda(nowMs, (t) => deps.kirim(t)); } catch (err) { logger.warn({ err: String(err) }, "narasi: kirim kartu riset X gagal"); }
  // pemimpin narasi LAMA yang bangkit (tweet tokoh) — belajar/pemimpinBangkit.ts, paling sering tiap 10 mnt
  try { const { pemimpinBangkitTick } = await import("./pemimpinBangkit.js"); await pemimpinBangkitTick(nowMs, (t) => deps.kirim(t)); } catch (err) { logger.warn({ err: String(err) }, "narasi: pemimpin bangkit gagal"); }
  const cfg = getConfig().narasiMeledak;
  if (!cfg.aktif) return out;

  const rows = db.prepare("SELECT id, kunci, chain, tokoh, diperbarui_pada, token_json FROM katalis_klaster WHERE diperbarui_pada >= ? ORDER BY id")
    .all(nowMs - cfg.jendelaMenit * 60_000) as BarisKlasterNarasi[];
  const daftar = narasiDariKlaster(rows, { minToken: cfg.minToken, jendelaMenit: cfg.jendelaMenit });
  out.narasi = daftar.length;
  let kartuJam = (db.prepare("SELECT count(*) n FROM narasi_kartu WHERE pada > ?").get(nowMs - JAM) as { n: number }).n;
  let anggaranInfo = cfg.maksInfoPerTick;
  const riwayatQ = db.prepare("SELECT pada, jenis, ca, posisi, kol_semua_json FROM narasi_kartu WHERE narasi = ? AND pada > ? ORDER BY pada DESC, id DESC");
  const sisip = db.prepare(`INSERT INTO narasi_kartu (narasi, pada, jenis, posisi, pemicu_json, chain, ca, simbol, nama, mc_kartu, holder, likuiditas, lahir, kol_json,
    kol_semua_json, pesaing_json, n_tiruan, n_kandidat, buzz_teks, terkirim, teks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  // riwayat kartu cukup panjang untuk menelusuri episode (umur maks + istirahat) dan jendela 'baru' (2 × jedaKartuJam)
  const lookbackJam = Math.max(cfg.jedaKartuJam * 2, AMBANG_NARASI.umurNarasiMaksJam + AMBANG_NARASI.istirahatNarasiJam);

  for (const pm of daftar) {
    if (kartuJam >= cfg.maksKartuPerJam) break;
    // NARASI 24 JAM (3 Okt 2026): episode yang sudah ≥ 24 j sejak kartu pertamanya diam — dicek SEBELUM kumpulkanKandidat & penyegaran
    // GMGN (hemat kuota). Episode baru boleh lagi sesudah narasi diam ≥ istirahatNarasiJam.
    const riwayat = (riwayatQ.all(pm.narasi, nowMs - lookbackJam * JAM) as Array<{ pada: number; jenis: string; ca: string | null; posisi: number; kol_semua_json: string | null }>)
      .map((r) => ({ pada: r.pada, jenis: r.jenis, ca: r.ca, posisi: r.posisi, kolSemua: r.kol_semua_json ? (JSON.parse(r.kol_semua_json) as string[]) : [] }));
    if (episodeNarasi(riwayat, nowMs).kedaluwarsa) { out.kedaluwarsa++; continue; }
    const kandidat = kumpulkanKandidat(db, pm, nowMs);
    let pilihan = pilihPemimpinNarasi(kandidat, nowMs);
    // penyegar: GMGN token info untuk kandidat teratas (non-tiruan dulu) — MC/holder/likuiditas di DB bisa basi
    const segarkan = [...pilihan.urut, ...kandidat.filter((k) => tiruanBaru(k, nowMs) && k.kol.length === 0).sort((a, b) => (b.mc ?? 0) - (a.mc ?? 0))].slice(0, 4);
    const sudahSegar = new Set<KandidatNarasi>();
    const segarkanSatu = async (k: KandidatNarasi): Promise<void> => {
      sudahSegar.add(k);
      try {
        const i = await deps.info(k.chain, k.ca);
        if (i) {
          if (i.mc !== null && i.mc > 0) k.mc = i.mc;
          if (i.holder !== null) k.holder = i.holder;
          if (i.likuiditas !== null) k.likuiditas = i.likuiditas;
          if (k.lahir === null && i.lahir !== null) k.lahir = i.lahir;
          if (i.feeNative !== undefined && i.feeNative !== null) k.feeNative = i.feeNative;
        }
      } catch (err) { logger.debug(`narasi: info ${k.chain} ${k.ca} gagal — ${String(err).slice(0, 80)}`); }
    };
    for (const k of segarkan) {
      if (anggaranInfo <= 0) break;
      anggaranInfo--;
      await segarkanSatu(k);
    }
    pilihan = pilihPemimpinNarasi(kandidat, nowMs);
    // 27 Sep 2026: jatah info habis → pemimpin memakai MC token_json klaster yang basi (kartu JACK 08:24 tertulis $394K saat GMGN
    // $256K). Pemimpin yang akan dikartukan SELALU disegarkan dulu (maks 1 panggilan ekstra per narasi), lalu dipilih ulang.
    if (pilihan.pemimpin && !sudahSegar.has(pilihan.pemimpin)) {
      await segarkanSatu(pilihan.pemimpin);
      pilihan = pilihPemimpinNarasi(kandidat, nowMs);
    }
    const pem = pilihan.pemimpin;
    if (!pem) { out.tanpaPemimpin++; continue; }
    if (pem.mc !== null && pem.mc < AMBANG_NARASI.mcKartuMin) { out.tanpaPemimpin++; continue; }
    const kolSemua = [...new Set([pem, ...pilihan.pesaing].flatMap((k) => k.kol.map((x) => x.handle.toLowerCase())))].sort();
    const put = putuskanKartu(riwayat, pem.ca, kolSemua, nowMs, cfg);
    if (!put.kirim || !put.jenis) continue;
    let buzz: string;
    try { buzz = await deps.buzz(pem.ca, pem.simbol ?? pm.narasi, nowMs); } catch { buzz = "𝕏 ❔ pencarian X gagal"; }
    const thesis = thesisToken(pem.chain, pem.ca, nowMs, 3, db);
    const teks = susunKartuNarasi({ pemicu: pm, jenis: put.jenis, pilihan: { ...pilihan, pemimpin: pem }, buzz, kolBaru: put.kolBaru, nowMs, thesis });
    deps.kirim(teks);
    out.terkirim++;
    // pemimpin → antrean riset X agen AI (SATU kali per token; conviction yang sama tidak diantrekan dua kali)
    antreXRiset({ chain: pem.chain, ca: pem.ca, ticker: pem.simbol ?? pm.narasi, nama: pem.nama, sumber: "narasi", mcKartu: pem.mc, pada: nowMs });
    sisip.run(pm.narasi, nowMs, put.jenis, put.posisi,
      JSON.stringify({ kunci: pm.kunci, tokoh: pm.tokoh, nTokenJam: pm.nTokenJam, chains: pm.chains, klasterId: pm.klasterId }),
      pem.chain, pem.ca, pem.simbol, pem.nama, pem.mc, pem.holder, pem.likuiditas, pem.lahir,
      JSON.stringify(pem.kol.map((k) => ({ handle: k.handle, mc: k.mc }))), JSON.stringify(kolSemua),
      JSON.stringify(pilihan.pesaing.map((s) => ({ chain: s.chain, ca: s.ca, simbol: s.simbol, mc: s.mc, holder: s.holder, likuiditas: s.likuiditas, nKol: s.kol.length }))),
      pilihan.nTiruan, kandidat.length, buzz, 1, teks);
    kartuJam++;
    out.kartu++;
    logger.info({ narasi: pm.narasi, jenis: put.jenis, chain: pem.chain, ca: pem.ca, mc: pem.mc, kol: pem.kol.length, tiruan: pilihan.nTiruan }, "narasi meledak: kartu");
  }

  out.dinilai = await nilaiNarasiKartu(nowMs, deps, cfg.maksNilaiPerTick);
  return out;
}

/** Nilai paper kartu ber-posisi pada tonggak 1/6/24 j (lilin 1 m 60 mnt pertama + 15 m sampai 24 j; ≤ 2 panggilan GMGN/kartu). */
export async function nilaiNarasiKartu(nowMs: number, deps: DepsNarasi, maks: number): Promise<number> {
  if (maks <= 0) return 0;
  const db = getDb();
  const rows = db.prepare(`SELECT id, pada, chain, ca, dinilai_jam FROM narasi_kartu WHERE posisi = 1 AND final = 0 AND ca IS NOT NULL AND pada <= ? ORDER BY pada LIMIT 50`)
    .all(nowMs - JAM) as Array<{ id: number; pada: number; chain: string; ca: string; dinilai_jam: number | null }>;
  const simpan = db.prepare(`UPDATE narasi_kartu SET harga_masuk = ?, x_1j = COALESCE(?, x_1j), x_6j = COALESCE(?, x_6j), x_24j = COALESCE(?, x_24j), puncak_x = ?,
    paper_usd = ?, paper_status = ?, dinilai_jam = ?, dinilai_pada = ?, final = ? WHERE id = ?`);
  let n = 0;
  for (const r of rows) {
    if (n >= maks) break;
    const umurJam = (nowMs - r.pada) / JAM;
    const tonggak = umurJam >= 24 ? 24 : umurJam >= 6 ? 6 : 1;
    if ((r.dinilai_jam ?? 0) >= tonggak) continue;
    n++;
    try {
      const akhir = Math.min(nowMs, r.pada + 24 * JAM);
      const m1 = await deps.lilin(r.chain, r.ca, "1m", r.pada - 60_000, Math.min(akhir, r.pada + JAM));
      const m15 = akhir > r.pada + JAM ? await deps.lilin(r.chain, r.ca, "15m", r.pada + JAM, akhir) : [];
      const batas1m = m1.length ? m1[m1.length - 1]!.ts : -Infinity;
      const h = nilaiPaperNarasi([...m1, ...m15.filter((c) => c.ts > batas1m)], r.pada, akhir);
      simpan.run(h.hargaMasuk, h.x1j, h.x6j, h.x24j, h.puncakX, h.paperUsd, h.status, tonggak, nowMs, tonggak >= 24 ? 1 : 0, r.id);
    } catch (err) {
      logger.debug(`narasi: nilai kartu #${r.id} gagal — ${String(err).slice(0, 100)}`);
    }
  }
  return n;
}

/** Ringkasan untuk CLI/laporan: kartu 7 hari, total $ paper (kartu ber-posisi final). */
export function ringkasNarasi(nowMs = Date.now()): string {
  const db = getDb();
  const r = db.prepare(`SELECT count(*) n, sum(terkirim) kirim, sum(posisi) pos, sum(CASE WHEN final = 1 THEN paper_usd - ${MODAL_PAPER} END) pnl, sum(final) fin
    FROM narasi_kartu WHERE pada > ?`).get(nowMs - 7 * 24 * JAM) as { n: number; kirim: number | null; pos: number | null; pnl: number | null; fin: number | null };
  return `<b>Narasi meledak</b> 7 hari: ${r.n} kartu (${r.kirim ?? 0} terkirim) · ${r.pos ?? 0} posisi paper · final ${r.fin ?? 0} · PnL paper $${(r.pnl ?? 0).toFixed(2)} (modal $${MODAL_PAPER}/posisi)`;
}
