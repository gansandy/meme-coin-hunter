// ============================================================================
// EKSTRAKSI ALAMAT KONTRAK DARI TEKS BEBAS.
//
// Dipindahkan dari `telegram/sesiPengguna.ts` (18 Sep 2026) agar modul belajar bisa memakai ekstraksi
// yang SAMA tanpa menarik GramJS. Perilakunya tidak diubah sedikit pun: EVM 0x + 40 hex, Solana base58
// 32-44 karakter, dan kata/angka panjang yang kebetulan lolos base58 dibuang.
// ============================================================================

const RE_EVM = /0x[a-fA-F0-9]{40}/g;
const RE_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

/** Semua CA (EVM lalu Solana) yang muncul di teks, tanpa duplikat, urut kemunculan. */
export function ekstrakCa(teks: string): string[] {
  const out = new Set<string>();
  for (const m of teks.match(RE_EVM) ?? []) out.add(m);
  for (const m of teks.match(RE_SOL) ?? []) {
    // buang yang jelas bukan alamat (kata panjang huruf semua / angka semua)
    if (/^[0-9]+$/.test(m) || /^[a-zA-Z]+$/.test(m)) continue;
    out.add(m);
  }
  return [...out];
}
