// PIPA — IDENTITAS TOKEN (koreksi P1-1, 19 Sep 2026; review PM Astra butir 1).
//
// Identitas token = (chain, CA). Alamat EVM (0x + 40 heksa) TIDAK peka huruf → dinormalkan huruf kecil.
// Alamat Solana (base58) PEKA HURUF → DIPERTAHANKAN apa adanya: dua alamat yang hanya berbeda besar/kecil huruf
// adalah dua token berbeda dan TIDAK BOLEH bergabung. SATU fungsi ini dipakai di semua modul pipa; jangan menulis
// `ca.toLowerCase()` lagi di `src2/pipa/*`.
//
// Bentuk alamat mengalahkan nama chain: string 0x… selalu dinormalkan (chain EVM mana pun), string non-0x tidak
// pernah diubah (Solana / chain lain yang peka huruf). `chain` tetap diterima supaya pemanggil selalu berpikir
// dalam pasangan (chain, CA) dan supaya aturan per chain bisa ditambah di SATU tempat.
const RE_EVM = /^0x[0-9a-fA-F]{40}$/;

export const caEvm = (ca: string): boolean => RE_EVM.test(ca.trim());

/** Kunci dedup/pencarian satu token di dalam SATU chain. EVM → huruf kecil; selain itu ejaan asli (trim saja). */
export function kunciCa(_chain: string | null | undefined, ca: string): string {
  const s = (ca ?? "").trim();
  return RE_EVM.test(s) ? s.toLowerCase() : s;
}

/** Kunci lintas chain (peta di memori yang mencampur chain). */
export const kunciToken = (chain: string, ca: string): string => `${chain}|${kunciCa(chain, ca)}`;

/**
 * Kunci LONGGAR (huruf kecil) — HANYA untuk mencocokkan dengan modul luar yang sudah telanjur me-lowercase CA
 * (mis. `belajar/metaTema.ts`). Hasil cocok lewat kunci ini untuk alamat non-EVM harus DILABELI "cocok longgar",
 * tidak boleh dipakai sebagai identitas/dedup.
 */
export const kunciLonggar = (ca: string): string => (ca ?? "").trim().toLowerCase();
