// PEMILIH ANTREAN 🧭 FUNDAMENTAL (5 Okt 2026, boss: "hanya bisa 6 per jam kan? … early terlalu banyak, yang mana yang dikasi?").
// Bukti server 36 jam sebelum ini: 36 analisis otomatis, SEMUA dari Top Tier; 30/36 "ringkasan AI tidak tersedia" (bahan kosong),
// 23 tanpa situs, 26 dengan MC < $20 rb saat gilirannya tiba (median $3,6 rb) — antrean urut-datang (±12 kartu Top Tier/jam vs 6
// analisis/jam) membuat token diperiksa berjam-jam sesudah kartu, sering sudah mati. Aturan baru (fundamental.ts DIBEKUKAN untuk
// holdout Astra → pemilihan & urutan di modul ini, analisisnya tidak berubah):
//   1. MC < fundamental.mcMinUsd (bawaan $50 rb) atau tidak diketahui → tidak diantre otomatis (kecuali pilihan boss). /fundamental &
//      tombol Analisis di Cek CA tetap bisa untuk token apa pun.
//   2. Skor prioritas: pilihan boss, pembeli bagus lain di token itu, thesis KOL, konfluensi ≥ 2 KOL, MC $100 rb–$5 jt.
//   3. Antrean diurut skor lalu TERBARU; yang menunggu > fundamental.segarMenit (bawaan 90 mnt) dibuang — analisis telat = basi.
import { getConfig } from "../config.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { antreFundamental } from "./fundamental.js";

export interface CalonFundamental {
  chain: string; ca: string; mc: number | null;
  pilihanBoss?: boolean;
  /** pembeli bagus LAIN yang tercatat di token ini (KOL/wallet dikenal), selain pemicu kartu */
  nPembeliBagus?: number;
  adaThesis?: boolean;
  /** jumlah KOL berbeda dalam kartu konfluensi */
  nKolKonfluensi?: number;
  /** jumlah KOL berbeda di kartu 💎 CONVICTION — ≥ fundamental.minKolConviction (bawaan 3, usul boss) = prioritas tertinggi, lolos tanpa batas MC */
  nKolConviction?: number;
}

/** FUNGSI MURNI: lolos antre otomatis? + skor prioritas + alasan (untuk log). */
export function nilaiCalonFundamental(c: CalonFundamental, o: { mcMinUsd: number; minKolConviction?: number }): { lolos: boolean; skor: number; alasan: string } {
  const bagian: string[] = [];
  let skor = 1;
  const conviction = (c.nKolConviction ?? 0) >= (o.minKolConviction ?? 3);
  if (conviction) { skor += 6; bagian.push(`conviction ${c.nKolConviction} KOL +6`); }
  if (c.pilihanBoss) { skor += 3; bagian.push("pilihan boss +3"); }
  const nb = Math.max(0, Math.min(3, c.nPembeliBagus ?? 0));
  if (nb) { skor += nb; bagian.push(`${nb} pembeli bagus lain +${nb}`); }
  if (c.adaThesis) { skor += 1; bagian.push("thesis KOL +1"); }
  const nk = c.nKolKonfluensi ?? 0;
  if (nk >= 2) { const t = 2 + Math.min(2, nk - 2); skor += t; bagian.push(`konfluensi ${nk} KOL +${t}`); }
  if (c.mc !== null && c.mc >= 100_000 && c.mc <= 5_000_000) { skor += 1; bagian.push("MC $100 rb–$5 jt +1"); }
  const wajib = c.pilihanBoss || conviction; // usul/aturan boss: selalu dianalisis walau MC kecil / tak diketahui
  if (c.mc === null || !Number.isFinite(c.mc)) return wajib ? { lolos: true, skor, alasan: "MC tak diketahui · " + bagian.join(", ") } : { lolos: false, skor, alasan: "MC tak diketahui" };
  if (c.mc < o.mcMinUsd && !wajib) return { lolos: false, skor, alasan: `MC $${Math.round(c.mc).toLocaleString("en-US")} < $${o.mcMinUsd.toLocaleString("en-US")} (bahan fundamental hampir selalu kosong)` };
  return { lolos: true, skor, alasan: bagian.join(", ") || "dasar" };
}

interface ItemAntre { chain: string; ca: string; pada: number }
const kunci = (chain: string, ca: string) => `${chain}|${chain === "solana" ? ca : ca.toLowerCase()}`;

/** Antre bila lolos, lalu urutkan ulang antrean job `fundamental` (skor ↓, terbaru ↓) dan buang yang lebih tua dari segarMenit. */
export function antreFundamentalPilih(c: CalonFundamental, nowMs = Date.now()): { masuk: boolean; skor: number; alasan: string } {
  const cfg = getConfig().fundamental;
  const n = nilaiCalonFundamental(c, { mcMinUsd: cfg.mcMinUsd, minKolConviction: cfg.minKolConviction });
  if (!n.lolos) return { masuk: false, ...n };
  antreFundamental(c.chain, c.ca, nowMs);
  const prioritas = kvGetJson<Record<string, number>>("fundamental_prioritas", {});
  const k = kunci(c.chain, c.ca);
  prioritas[k] = Math.max(prioritas[k] ?? 0, n.skor);
  const batas = nowMs - cfg.segarMenit * 60_000;
  const antre = kvGetJson<ItemAntre[]>("fundamental_antre", []).filter((x) => x.pada >= batas)
    .sort((a, b) => (prioritas[kunci(b.chain, b.ca)] ?? 0) - (prioritas[kunci(a.chain, a.ca)] ?? 0) || b.pada - a.pada);
  kvSetJson("fundamental_antre", antre);
  const ada = new Set(antre.map((x) => kunci(x.chain, x.ca)));
  kvSetJson("fundamental_prioritas", Object.fromEntries(Object.entries(prioritas).filter(([kk]) => ada.has(kk))));
  return { masuk: ada.has(k), ...n };
}
