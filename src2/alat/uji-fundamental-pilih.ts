// UJI PEMILIH ANTREAN 🧭 FUNDAMENTAL (5 Okt 2026) — npx tsx src2/alat/uji-fundamental-pilih.ts
// SQLite in-memory + migrasi asli (kv). Dijaga: MC < $50 rb ditolak kecuali pilihan boss / conviction ≥ 3 KOL; skor prioritas;
// antrean diurut skor lalu terbaru; antrean > segarMenit dibuang; token yang sama tidak diantre dua kali.
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGetJson } from "../db/database.js";
import { antreFundamentalPilih, nilaiCalonFundamental } from "../belajar/fundamentalPilih.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const O = { mcMinUsd: 50_000, minKolConviction: 3 };

console.log("1. nilaiCalonFundamental (murni)");
const mikro = nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 3_600 }, O);
ok("MC $3,6 rb (new pair mikro) → tidak diantre", !mikro.lolos && /< \$50,000/.test(mikro.alasan), mikro);
ok("MC tak diketahui → tidak diantre", !nilaiCalonFundamental({ chain: "solana", ca: "a", mc: null }, O).lolos);
ok("pilihan boss lolos walau MC kecil", nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 9_000, pilihanBoss: true }, O).lolos);
const conv = nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 20_000, nKolConviction: 3 }, O);
ok("conviction 3 KOL lolos walau MC kecil, skor tertinggi", conv.lolos && conv.skor >= 7, conv);
ok("conviction 2 KOL tidak dapat bonus conviction", nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 600_000, nKolConviction: 2 }, O).skor === 2);
const biasa = nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 600_000 }, O), kuat = nilaiCalonFundamental({ chain: "solana", ca: "a", mc: 600_000, nPembeliBagus: 2, adaThesis: true, nKolKonfluensi: 3 }, O);
ok("skor: pembeli bagus + thesis + konfluensi menaikkan prioritas", biasa.lolos && kuat.skor > biasa.skor && biasa.skor === 2 && kuat.skor === 2 + 2 + 1 + 3, { biasa, kuat });

console.log("2. antreFundamentalPilih (kv antrean)");
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
const cfg = getConfig().fundamental;
const NOW = Date.now(), M = 60_000;
const A = "AaaA111111111111111111111111111111111pump", B = "BbbB111111111111111111111111111111111pump", C = "CccC111111111111111111111111111111111pump", D = "DddD111111111111111111111111111111111pump";
antreFundamentalPilih({ chain: "solana", ca: A, mc: 800_000 }, NOW - 120 * M);           // basi (> 90 mnt) saat item berikut masuk
antreFundamentalPilih({ chain: "solana", ca: B, mc: 800_000 }, NOW - 10 * M);            // biasa, lebih lama
const tolak = antreFundamentalPilih({ chain: "solana", ca: C, mc: 4_000 }, NOW - 5 * M);  // mikro → ditolak
antreFundamentalPilih({ chain: "solana", ca: D, mc: 800_000, nKolConviction: 4 }, NOW - 8 * M); // conviction → paling depan
antreFundamentalPilih({ chain: "solana", ca: B, mc: 800_000 }, NOW);                       // dobel → tidak masuk dua kali
const antre = kvGetJson<Array<{ ca: string; pada: number }>>("fundamental_antre", []);
ok("mikro tidak masuk antrean", !tolak.masuk && !antre.some((x) => x.ca === C), antre.map((x) => x.ca.slice(0, 4)));
ok(`antrean > ${cfg.segarMenit} mnt dibuang`, !antre.some((x) => x.ca === A), antre.map((x) => x.ca.slice(0, 4)));
ok("urutan: conviction dulu, lalu biasa; token sama sekali saja", antre.map((x) => x.ca).join(",") === [D, B].join(","), antre.map((x) => x.ca.slice(0, 4)));

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
