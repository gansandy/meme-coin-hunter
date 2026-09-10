// Thesis KOL (rencana cari-runner §7, 10 Sep 2026). Kontrak dibekukan lebih dulu; implementasi penuh
// (parser thesis copyfomo, caller_post, conviction, konfluensi lintas sumber) menyusul di jalur B.
export interface ThesisPerCaller { handle: string; sumber: Array<"copyfomo" | "alpha" | "985" | "rh_tape" | "kolfomo">; nBeli: number; nJual: number; keN: number; usdTotal: number | null; mcapPertama: number | null; pertamaPada: number; terakhirPada: number; thesisTerakhir: { pada: number; teks: string; jenis: "baru" | "diperbarui" } | null; hitRateCaller: number | null }
export interface ThesisToken {
  ca: string; chain: string | null;
  jumlahCaller: number;
  perCaller: ThesisPerCaller[];
  konfluensi: { copyfomo: number; alpha: number; china: number; rhTape: number; total: number; jendelaJam: number };
  conviction: Array<{ handle: string; keN: number; thesisDiperbarui: boolean; belumJual: boolean; pada: number }>;
  ringkasan: string;
}
/** DB saja. Stub: kosong sampai jalur B terpasang. */
export function thesisToken(ca: string, chain?: string): ThesisToken {
  return { ca, chain: chain ?? null, jumlahCaller: 0, perCaller: [], konfluensi: { copyfomo: 0, alpha: 0, china: 0, rhTape: 0, total: 0, jendelaJam: 24 }, conviction: [], ringkasan: "lapisan thesis belum dibangun (stub tahap 0)" };
}
