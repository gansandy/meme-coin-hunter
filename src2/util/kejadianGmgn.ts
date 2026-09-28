// KEJADIAN GMGN DI MEMORI (28 Sep 2026, P3 laporan-direktur): ban rate limit (429 + reset_at) dan HTTP 401/403 dari host
// GMGN, dicatat di titik terjadinya (util/http.ts) — bukan grep log (dulu "SQL LAMBAT 401 ms" ikut terhitung sebagai 401).
// Cincin 500 kejadian terakhir; hilang saat restart (laporan-direktur jalan di proses yang sama). Tanpa DB, tanpa jaringan.
export type JenisKejadianGmgn = "ban" | "401" | "403";
export interface KejadianGmgn { pada: number; jenis: JenisKejadianGmgn; host: string; jalur: string | null; sampai: number | null }

const MAKS = 500;
const cincin: KejadianGmgn[] = [];

export const hostGmgn = (host: string): boolean => /(^|\.)gmgn\.ai$/i.test(host);

export function catatKejadianGmgn(k: KejadianGmgn): void {
  if (!hostGmgn(k.host)) return;
  cincin.push(k);
  if (cincin.length > MAKS) cincin.splice(0, cincin.length - MAKS);
}

/** Kejadian dengan pada ∈ (dari, sampai]. */
export function kejadianGmgnAntara(dari: number, sampai = Date.now()): KejadianGmgn[] {
  return cincin.filter((k) => k.pada > dari && k.pada <= sampai);
}

/** UJI SAJA. */
export function _kosongkanKejadianGmgnUntukUji(): void { cincin.length = 0; }
