// UJI 📒 DAFTAR INDUK (13 Okt 2026) — npx tsx src2/alat/uji-daftar-induk.ts
import { gabungInduk } from "../belajar/daftarInduk.js";
let lulus = 0, gagal = 0;
const ok = (n: string, c: boolean, d?: unknown) => { if (c) { lulus++; console.log("  ✓", n); } else { gagal++; console.log("  ✗", n, d ?? ""); } };
const r = gabungInduk([
  { chain: "robinhood", wallet: "0xABC", handle: "a", asal: "inti", bukti: "onchain" },
  { chain: "robinhood", wallet: "0xabc", handle: "a", asal: "pilihan", bukti: "pilihan boss" },
  { chain: "solana", wallet: "Sol1", handle: "rugi", asal: "inti", bukti: "fomoscan" },
  { chain: "solana", wallet: "Blok1", handle: "b", asal: "inti", bukti: "fomoscan" },
], new Set(["blok1"]), (h, c) => h === "rugi" && c === "solana");
ok("EVM dinormalkan huruf kecil & dedup, pilihan boss menang", r.filter((x) => x.wallet === "0xabc").length === 1 && r.find((x) => x.wallet === "0xabc")!.asal === "pilihan");
ok("walletBlokir dibuang", !r.some((x) => x.wallet === "Blok1"));
ok("trader rugi di chain ditandai diblokir", r.find((x) => x.wallet === "Sol1")!.diblokir === true);
ok("pilihan boss di urutan pertama", r[0]!.asal === "pilihan");
console.log(`\n${lulus} lulus, ${gagal} gagal`); if (gagal) process.exit(1);
