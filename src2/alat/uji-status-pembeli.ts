// UJI STATUS PEMBELI per token (5 Okt 2026) — npx tsx src2/alat/uji-status-pembeli.ts
// SQLite in-memory + migrasi asli. Dijaga: keluar semua / jual sebagian / pegang dari alert copyfomo ("bag sold N %"), porsi tidak
// diketahui = sebagian (bukan habis), EVM tanpa beda huruf, token tanpa pembeli KOL = tidak ada status (bukan "pegang"), satu CA sekali.
import Database from "better-sqlite3";
import { loadConfig } from "../config.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { statusPembeliCa } from "../belajar/statusPembeli.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };

const d = new Database(":memory:");
jalankanMigrasiKe(d);
const NOW = Date.now(), M = 60_000;
const SOL = "So1aNaToken1111111111111111111111111111pump", EVM = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01", KOSONG = "TanpaKol111111111111111111111111111111pump";
const tambah = d.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, teks) VALUES (?, ?, ?, ?, ?, ?)");
// Solana: A beli lalu jual habis (50 % + 100 % sisa), B beli lalu jual 30 %, C beli saja, D beli lalu jual tanpa porsi
tambah.run(NOW - 60 * M, "KolA", "beli", "solana", SOL, "");
tambah.run(NOW - 50 * M, "KolB", "beli", "solana", SOL, "");
tambah.run(NOW - 45 * M, "kolc", "beli", "solana", SOL, "");
tambah.run(NOW - 44 * M, "KolD", "beli", "solana", SOL, "");
tambah.run(NOW - 30 * M, "KolA", "jual", "solana", SOL, "📦  bag sold  50%");
tambah.run(NOW - 20 * M, "kola", "jual", "solana", SOL, "📦  bag sold  all of it");
tambah.run(NOW - 10 * M, "KolB", "jual", "solana", SOL, "📦  bag sold  30%");
tambah.run(NOW - 5 * M, "KolD", "jual", "solana", SOL, "jual tanpa porsi");
// EVM: satu pembeli, CA huruf campur di alert, keluar semua
tambah.run(NOW - 40 * M, "Frank", "buy", "bsc", EVM, "");
tambah.run(NOW - 15 * M, "Frank", "sell", "bsc", EVM, "📦  bag sold  all of it");

const st = statusPembeliCa(d, [{ chain: "solana", ca: SOL }, { chain: "solana", ca: SOL }, { chain: "bsc", ca: EVM.toLowerCase() }, { chain: "solana", ca: KOSONG }, { chain: null, ca: SOL }]);
const s = st.get(`solana|${SOL}`);
ok("Solana: 4 pembeli — 1 keluar habis, 2 sebagian (30 % & porsi tak diketahui), 1 pegang", !!s && s.n === 4 && s.habis === 1 && s.sebagian === 2 && s.pegang === 1, s);
ok("jual terakhir = waktu jual terbaru", s?.terakhirJualPada === NOW - 5 * M, s?.terakhirJualPada);
const e = st.get(`bsc|${EVM.toLowerCase()}`);
ok("EVM: CA dicocokkan tanpa beda huruf; 1 pembeli keluar semua", !!e && e.n === 1 && e.habis === 1 && e.pegang === 0, e);
ok("token tanpa pembeli KOL → tidak ada status (bukan 'pegang')", !st.has(`solana|${KOSONG}`));
ok("chain kosong dilewati; CA ganda dihitung sekali", st.size === 2, [...st.keys()]);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
