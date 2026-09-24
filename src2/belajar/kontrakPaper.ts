// KONTRAK PAPER bersama (24 Sep 2026, tinjauan Astra 08:40): satu definisi untuk semua uji kertas berbasis quote (risetNp, noid, dip).
//  • Biaya: quote Jupiter sudah memuat fee AMM & dampak harga; di atasnya dikenakan model biaya GMGN (feeTotalPct per kaki + biaya tetap per
//    transaksi) sebagai cadangan KONSERVATIF — fungsi yang sama dipakai rekening dan evaluator (paritas).
//  • Kegagalan quote dibedakan: rute_mati (Jupiter: tidak ada rute/token tak bisa diperdagangkan) ≠ sementara (429/5xx/timeout) ≠
//    permintaan (400 lain) ≠ harga (harga SOL/desimal tidak ada). Tidak satu pun = penjualan; inventori tetap BELUM TERSELESAIKAN.
//  • Rekening per arm: kas, slot, batas rugi (hitungRekening dari ujiKertas) — posisi belum terselesaikan tetap menahan modal & slot.
import { getConfig } from "../config.js";
import { nilaiBersih } from "./ujiKertas.js";
import { biayaTetapPerTxUsd, feeTotalPct } from "../dagang/biaya.js";

export type JenisGagal = "rute_mati" | "sementara" | "permintaan" | "harga" | "lain";

/** FUNGSI MURNI: klasifikasi pesan gagal quote (quoteJup menyertakan errorCode Jupiter sejak 24 Sep). */
export function klasifikasiGagal(gagal: string | null | undefined): JenisGagal | null {
  if (!gagal) return null;
  // "tanpa rute" hanya bila itu SELURUH pesan quote (…: tanpa rute), bukan catatan tambahan di belakang galat lain
  if (/COULD_NOT_FIND_ANY_ROUTE|NO_ROUTES_FOUND|TOKEN_NOT_TRADABLE|ROUTE_PLAN_DOES_NOT_CONSUME|could not find any route|(?:^|: )tanpa rute$/i.test(gagal)) return "rute_mati";
  if (/HTTP 429|HTTP 5\d\d|timeout|aborted|AbortError|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket/i.test(gagal)) return "sementara";
  if (/harga SOL|desimal/i.test(gagal)) return "harga";
  if (/HTTP 4\d\d/.test(gagal)) return "permintaan";
  return "lain";
}

/** Nilai bersih per 1 modal untuk kelipatan kotor x (Σ hasil jual ÷ modal), kontrak biaya paper v2. Biaya persen per leg (beli & jual;
 *  jual bertahap = persen yang sama atas total hasil) + biaya tetap per TRANSAKSI NYATA: nTx = 1 beli + jumlah jual (+1 bila masih terbuka). */
export function bersihPaper(x: number, chain = "solana", nTx = 2, modal = getConfig().ujiKertas.modalUsd): number {
  return nilaiBersih(x, modal, feeTotalPct({ chain }), biayaTetapPerTxUsd(chain)) - ((nTx - 2) * biayaTetapPerTxUsd(chain)) / modal;
}

export const REKENING_BAKU = { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 } as const;

/** Model biaya PRAREGISTRASI (tidak diganti di tengah uji): quote Jupiter (fee AMM & dampak harga sudah di dalam) dikurangi potongan
 *  per leg + biaya jaringan per tx. Satu-satunya rumus di dokumen praregistrasi: "biaya Jupiter (x·0,9875²·5 − 0,004)/5 − 1"
 *  (D70-paper-beku, runner-dip-24sep, wa-noid-24sep) = bersihPraReg. Dilaporkan BERDAMPINGAN dengan bersihPaper (konservatif GMGN =
 *  model yang dipakai rekening untuk izin buka posisi, sesuai D70 §rekening "nilai bersih biaya GMGN konservatif"). */
export function bersihQuote(x: number, feeLegPct = 0, tetapPerTxUsd = 0.002, modal = getConfig().ujiKertas.modalUsd): number {
  return nilaiBersih(x, modal, feeLegPct, tetapPerTxUsd);
}
export const bersihPraReg = (x: number, nTx = 2, modal = getConfig().ujiKertas.modalUsd): number => bersihQuote(x, 1.25, 0.002, modal) - ((nTx - 2) * 0.002) / modal;

/** FUNGSI MURNI: putar ulang rekening KRONOLOGIS (bukan saldo akhir): masuk hanya bila slot < maks, kas ≥ modal, dan ekuitas terealisasi
 *  belum menembus batas rugi; keluar mengembalikan nilai bersih. Posisi yang tak terdanai dihitung (Astra: 11 entri serentak di $50). */
export function putarRekening(pos: Array<{ masuk: number; keluar: number | null; nilaiKeluar: number | null }>, rek: { modalAwalUsd: number; maksSlot: number; batasRugiUsd: number },
  modal: number): { kasAkhir: number; terdanai: number; tidakTerdanai: number; slotMaks: number } {
  type Ev = { t: number; jenis: 0 | 1; i: number };
  const ev: Ev[] = [];
  pos.forEach((p, i) => { ev.push({ t: p.masuk, jenis: 1, i }); if (p.keluar !== null) ev.push({ t: p.keluar, jenis: 0, i }); });
  ev.sort((a, b) => a.t - b.t || a.jenis - b.jenis); // keluar dulu pada waktu yang sama
  const didanai = new Set<number>();
  let kas = rek.modalAwalUsd, slot = 0, slotMaks = 0, tidak = 0, realisasi = 0;
  for (const e of ev) {
    if (e.jenis === 0) {
      if (!didanai.has(e.i)) continue;
      const v = pos[e.i]!.nilaiKeluar ?? 0;
      kas += v; realisasi += v - modal; slot--;
      continue;
    }
    if (slot >= rek.maksSlot || kas < modal || realisasi <= -rek.batasRugiUsd) { tidak++; continue; }
    didanai.add(e.i); kas -= modal; slot++; slotMaks = Math.max(slotMaks, slot);
  }
  return { kasAkhir: kas, terdanai: didanai.size, tidakTerdanai: tidak, slotMaks };
}
