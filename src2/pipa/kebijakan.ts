// PIPA — KEBIJAKAN KOMPONEN WAJIB vs OPSIONAL (koreksi P1-4, 19 Sep 2026; review PM Astra butir 3).
//
// SATU tabel tertulis. Arti kata:
//   WAJIB    : komponen HILANG (tidak terukur) → tahap itu UNKNOWN dan token BERHENTI. Komponen terukur BURUK → TOLAK.
//   OPSIONAL : komponen HILANG → token TETAP MAJU, tetapi ❔ HARUS terlihat di kartu & tercatat di `pipa_nilai`
//              (`opsionalHilang`). Komponen terukur BURUK tetap → TOLAK (penolak keras tetap penolak).
//   TAK_BERLAKU : komponen tidak punya arti di chain itu (mis. mint/freeze authority di EVM) — tidak dihitung.
//
// Ini MENULISKAN perilaku PIPA-1 yang sudah berjalan (T0: pasar + laporan keamanan wajib; T1: gerbang cepat wajib),
// BUKAN menambah saringan baru: tidak ada komponen yang dinaikkan dari opsional ke wajib oleh berkas ini.
// Alasan komponen T1 selain gerbang tetap OPSIONAL: di produksi rug/bundle/distribusi sering null (tanpa snapshot
// as-of / GMGN kosong); menjadikannya wajib akan mematikan hampir semua kandidat (peringatan PM: "jangan menambah
// filter sembarang yang mematikan semua kandidat"). Menaikkan satu komponen ke WAJIB = keputusan pemilik + versi baru.
export type PeranKomponen = "WAJIB" | "OPSIONAL" | "TAK_BERLAKU";
export type KelasChain = "solana" | "evm";
export const kelasChain = (chain: string): KelasChain => (chain === "solana" ? "solana" : "evm");

export const VERSI_KEBIJAKAN = "PIPA-KEBIJAKAN-1";

export const KEBIJAKAN_KOMPONEN: Record<"T0" | "T1" | "T2", Record<string, Record<KelasChain, PeranKomponen>>> = {
  T0: {
    "pasar":            { solana: "WAJIB",    evm: "WAJIB" },       // harga + mcap + likuiditas terukur
    "data keamanan":    { solana: "WAJIB",    evm: "WAJIB" },       // ada laporan keamanan (adaData)
    "honeypot":         { solana: "OPSIONAL", evm: "OPSIONAL" },
    "mint/freeze":      { solana: "OPSIONAL", evm: "TAK_BERLAKU" }, // di Solana diwajibkan oleh gerbang `renounced` T1, bukan di T0
    "pajak":            { solana: "OPSIONAL", evm: "OPSIONAL" },
    "scam transfer-in": { solana: "OPSIONAL", evm: "OPSIONAL" },
    "scan grup":        { solana: "OPSIONAL", evm: "OPSIONAL" },
  },
  T1: {
    "gerbang cepat":     { solana: "WAJIB",    evm: "WAJIB" },      // PIPA-GATE-1; gerbang wajib di dalamnya lihat gerbangCepat.ts
    "skor rug":          { solana: "OPSIONAL", evm: "OPSIONAL" },   // catatan: gerbang `rugcheck` di dalam gerbang cepat WAJIB → rug null sudah berhenti di sana
    "bundle":            { solana: "OPSIONAL", evm: "OPSIONAL" },
    "distribusi holder": { solana: "OPSIONAL", evm: "OPSIONAL" },
    "scam transfer-in":  { solana: "OPSIONAL", evm: "OPSIONAL" },
    "deep analysis":     { solana: "OPSIONAL", evm: "TAK_BERLAKU" },
  },
  T2: {
    // Narasi bukan gerbang keras (Fase 1): dua-duanya opsional, tetapi DIPISAH di kartu & nilai.
    "perhatian pasar":   { solana: "OPSIONAL", evm: "OPSIONAL" },   // jumlah alert/call — BUKAN bukti narasi
    "tesis bersumber":   { solana: "OPSIONAL", evm: "OPSIONAL" },   // tesis_ledger ber-sumber — satu-satunya yang membuat T2 LOLOS
  },
};

export const peran = (tahap: "T0" | "T1" | "T2", nama: string, chain: string): PeranKomponen =>
  KEBIJAKAN_KOMPONEN[tahap][nama]?.[kelasChain(chain)] ?? "OPSIONAL";

/** Baris kartu yang membuat komponen OPSIONAL yang hilang tetap TERLIHAT. */
export const barisOpsionalHilang = (nama: string[]): string | null =>
  nama.length ? `❔ opsional TIDAK terukur (token tetap maju, bukan bukti aman): ${nama.join(", ")}` : null;
