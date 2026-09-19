// PIPA — KODE STATUS ALASAN (surat PM Astra 19 Sep 2026 "integrasi intake ke profit", bagian 'tidak terukur').
//
// SATU keranjang "tidak terukur" diganti kode yang bisa DITINDAKLANJUTI. Kode ini HANYA menjelaskan MENGAPA sebuah
// komponen tidak menghasilkan vonis; ia TIDAK PERNAH mengubah vonis/skor:
//   • tidak adanya DATA  (FETCH_FAILED / WARMING_UP / PARTIAL_COVERAGE / STALE / UNRESOLVED_CA / UNSUPPORTED) ≠ netral/aman;
//   • tidak adanya POLA  (NO_PATTERN) ≠ data gagal, TETAPI juga ≠ LOLOS — tidak dihitung LOLOS dan tidak dihitung GAGAL;
//   • NOT_APPLICABLE     = cek memang bukan untuk chain/keadaan ini (mis. mint authority Solana di chain EVM);
//   • FILTERED / EXPIRED = kandidat disaring kebijakan / kedaluwarsa — disimpan, bukan dihapus.
// Perubahan LABEL saja tidak boleh menaikkan skor: modul pemakai menghitung skor dari vonis, bukan dari kode ini.
export const KODE_STATUS = ["FETCH_FAILED", "WARMING_UP", "PARTIAL_COVERAGE", "STALE", "UNRESOLVED_CA", "UNSUPPORTED", "NOT_APPLICABLE", "NO_PATTERN", "FILTERED", "EXPIRED"] as const;
export type KodeStatus = (typeof KODE_STATUS)[number];

export const LABEL_KODE: Record<KodeStatus, string> = {
  FETCH_FAILED: "gagal ambil data (boleh dicoba ulang)",
  WARMING_UP: "histori belum cukup",
  PARTIAL_COVERAGE: "cakupan data parsial",
  STALE: "data basi",
  UNRESOLVED_CA: "CA belum teresolusi",
  UNSUPPORTED: "sumber/format tidak didukung",
  NOT_APPLICABLE: "tidak berlaku untuk chain/keadaan ini",
  NO_PATTERN: "pola tidak terbentuk (bukan LOLOS, bukan GAGAL)",
  FILTERED: "disaring kebijakan",
  EXPIRED: "kedaluwarsa",
};

export const adalahKodeStatus = (x: unknown): x is KodeStatus => typeof x === "string" && (KODE_STATUS as readonly string[]).includes(x);

/** Kode yang berarti DATA hilang (bukan pola, bukan tak-berlaku) — dipakai pelapor cakupan. */
export const KODE_DATA_HILANG: readonly KodeStatus[] = ["FETCH_FAILED", "WARMING_UP", "PARTIAL_COVERAGE", "STALE", "UNRESOLVED_CA", "UNSUPPORTED"];

/** Ringkas untuk kartu: "FETCH_FAILED×2 · NO_PATTERN×1". Urutan = urutan KODE_STATUS (stabil). Kosong → null. */
export function ringkasKode(kode: Array<KodeStatus | null | undefined>): string | null {
  const n = new Map<KodeStatus, number>();
  for (const k of kode) if (k) n.set(k, (n.get(k) ?? 0) + 1);
  if (!n.size) return null;
  return KODE_STATUS.filter((k) => n.has(k)).map((k) => `${k}×${n.get(k)}`).join(" · ");
}
