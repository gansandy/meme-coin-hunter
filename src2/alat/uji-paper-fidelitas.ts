// UJI FIDELITAS PAPER (17 Sep 2026, docs/riset/rekon-paper.md).
//   npx tsx src2/alat/uji-paper-fidelitas.ts
// Membuktikan bahwa mesin paper kini mengisi seperti penilaian konservatif (belajar/rekonPaper.ts), yaitu
// menutup tiga sebab terbesar selisih $10.686 atas 1.934 posisi:
//   (a) +$4.406 harga masuk basi   → hargaSegarUntukMasuk() + hargaMasukPaper()
//   (b) +$1.953 TP terisi di level → fillTpPaper()
//   (c) +$762  SL/trailing         → fillSlPaper()
// plus daftarTokenAtensi() (token ber-atensi bertahan tetap dipotret 7 hari — 52 token basi > 6 jam).
// TANPA jaringan (pembaca harga disuntik) dan TANPA menyentuh DB produksi (kol_alert diuji di DB memori).
import Database from "better-sqlite3";
import { FEE_DEFAULT } from "./lib-bt.js";
import { simulasiKonservatif } from "../belajar/rekonPaper.js";
import { fillSlPaper, fillTpPaper, hargaMasukPaper, hargaSegarUntukMasuk } from "../dagang/posisi.js";
import { daftarTokenAtensi } from "../mesin/pengamatan.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }
const dekat = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;
const tokenUji = (o: Partial<{ chain: string; address: string; pair_address: string | null; price_usd: number | null }> = {}) => ({
  chain: "robinhood", address: "0xabc0000000000000000000000000000000000001", pair_address: "0xpair", price_usd: 1, ...o,
});

(async () => {
  // -------------------------------------------------------------------------
  console.log("[1] harga masuk SEGAR sebelum membuka (sebab a, +$4.406)");
  {
    const t = tokenUji({ price_usd: 1 });
    const pool = async () => 1.42;
    const dex = async () => [{ priceUsd: 1.2 }];
    const a = await hargaSegarUntukMasuk(t, { pool, dex });
    harap(a.harga === 1.42 && a.sumber === "pool on-chain", `EVM: pool on-chain dipakai (${a.harga}, ${a.sumber})`);
    harap(hargaMasukPaper(t.price_usd!, a.harga) === 1.42, "harga masuk = harga segar yang lebih mahal, bukan harga DB yang basi");

    const b = await hargaSegarUntukMasuk(t, { pool: async () => null, dex });
    harap(b.harga === 1.2 && b.sumber === "dexscreener segar", `pool tak menjawab → DexScreener tanpa cache (${b.harga})`);

    const sol = tokenUji({ chain: "solana", address: "Sol111111111111111111111111111111111111111", pair_address: "solpair", price_usd: 2 });
    let ttl = -1;
    const c = await hargaSegarUntukMasuk(sol, { pool: async () => { throw new Error("tidak boleh dipanggil untuk Solana"); }, dex: async (_c, _a, t2) => { ttl = t2; return [{ priceUsd: 2.6 }]; } });
    harap(c.harga === 2.6 && ttl === 0, `Solana: DexScreener segar (ttl cache ${ttl} ms), pool on-chain tidak dipanggil`);

    const d = await hargaSegarUntukMasuk(t, { pool: async () => 12, dex: async () => [{ priceUsd: 0.2 }] });
    harap(d.harga === null && d.sumber === "tanpa-segar", `bacaan menyimpang > 3× dari harga DB dibuang → tanpaSegar (${d.harga})`);
    harap(hargaMasukPaper(1, null) === 1, "tanpaSegar → tetap dibuka dengan harga DB (ditandai untuk rekonPaper)");
    harap(hargaMasukPaper(1, 0.8) === 1, "bacaan segar LEBIH MURAH tidak dipakai (paper tidak boleh membeli lebih murah dari yang tersimpan)");

    const t0 = Date.now();
    const e = await hargaSegarUntukMasuk(t, {
      pool: () => new Promise((r) => setTimeout(() => r(5), 30_000)),
      dex: () => new Promise((r) => setTimeout(() => r([{ priceUsd: 5 }]), 30_000)),
    }, 1200);
    const lama = Date.now() - t0;
    harap(e.harga === null && lama < 3000, `sumber menggantung → menyerah dalam anggaran waktu (${lama} ms, tanpaSegar)`);
  }

  // -------------------------------------------------------------------------
  console.log("\n[2] fill TP realistis (sebab b, +$1.953)");
  {
    const level = 1.8;
    harap(fillTpPaper(level, 2.6, 2.6) === level, "harga jauh di atas level → terisi PERSIS di level, bukan di puncak tik 2,6");
    harap(fillTpPaper(level, 1.79, 1.79) === null, "tidak ada bacaan ≥ level → TIDAK diisi (dulu terisi di level × 0,98 = 1,764)");
    harap(fillTpPaper(level, 1.9, 1.5) === 1.5, "level tersentuh lalu harga turun → terisi di bacaan kini yang lebih buruk");
    harap((fillTpPaper(level, 1.9, 1.5) ?? 0) < level * 0.98, "isi tidak pernah dijaga di lantai level × 0,98 lagi");
    // Sama dengan aturan rekonPaper (jual di Math.min(p, target) dan hanya bila p ≥ target)
    const f = FEE_DEFAULT.robinhood!;
    const s = [1.0, 1.0, 1.5, 2.6, 0.4].map((p, i) => ({ ts: i * 60_000, p }));
    const kons = simulasiKonservatif(s, 1, { slPct: 50, tp: [{ naikPct: 80, jualPorsi: 1 }], trailPct: null }, 40, f);
    const masuk = 1.0 * (1 + f.slip);
    const target = masuk * 1.8;
    harap(dekat(fillTpPaper(target, 2.6, 2.6)!, target, 1e-12) && kons.alasan === "TP habis", `aturan sama dengan rekonPaper (TP terisi di ${target.toFixed(4)}, alasan "${kons.alasan}")`);
    // Slippage TIDAK digandakan: helper mengembalikan level mentah, eksekutor paper yang mengalikan (1 − slippage)
    harap(fillTpPaper(level, 2, 2) === level && getConfig().paper.slippageDasarPct > 0, `helper mengembalikan level mentah; slippage jual ${getConfig().paper.slippageDasarPct} % ditambahkan eksekutorPaper`);
  }

  // -------------------------------------------------------------------------
  console.log("\n[3] fill SL / trailing realistis (sebab c, +$762)");
  {
    const sl = 0.5;
    harap(fillSlPaper(sl, 0.2) === 0.2, "SL menembus dalam (close candle 0,20) → terisi di harga TERBURUK, bukan rapi di 0,50");
    harap(fillSlPaper(sl, 0.55) === sl, "harga tidak menembus di bawah level → terisi di level");
    harap(fillSlPaper(sl, 0) === sl, "tanpa bacaan (0) → level, tidak pernah nol");
    const f = FEE_DEFAULT.solana!;
    const s = [1.0, 1.0, 0.2, 0.18].map((p, i) => ({ ts: i * 60_000, p }));
    const kons = simulasiKonservatif(s, 1, { slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], trailPct: null }, 40, f);
    const masuk = 1.0 * (1 + f.slip);
    const qty = (40 - 40 * f.pct - f.tetap) / masuk;
    const harapan = qty * fillSlPaper(masuk * 0.5, 0.2) * (1 - f.slip) * (1 - f.pct) - f.tetap - 40;
    harap(kons.alasan === "SL" && Math.abs(kons.net - harapan) < 0.05, `fill paper = fill rekonPaper pada jalur yang sama (${kons.net.toFixed(2)} vs ${harapan.toFixed(2)})`);
  }

  // -------------------------------------------------------------------------
  console.log("\n[4] token ber-atensi bertahan tetap disegarkan 7 hari (52 token basi > 6 jam)");
  {
    const db = new Database(":memory:");
    db.prepare("CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, status TEXT)").run();
    db.prepare("CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT)").run();
    const kini = 1_800_000_000_000;
    const HARI = 24 * 3600e3;
    const tok = (addr: string, status = "WATCH") => Number(db.prepare("INSERT INTO tokens (chain, address, status) VALUES ('solana', ?, ?)").run(addr, status).lastInsertRowid);
    const alert = (ca: string, handle: string, hariLalu: number, arah = "beli") =>
      db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, ?, ?, 'solana', ?)").run(kini - hariLalu * HARI, handle, arah, ca).lastInsertRowid;

    const idLolos = tok("CaLolos");                       // 3 handle, tersebar 3 hari, terakhir 1 hari lalu
    for (const [h, d] of [["a", 4], ["b", 2], ["c", 1]] as Array<[string, number]>) alert("calolos", h, d);
    const idSempit = tok("CaSempit");                     // 3 handle tapi semua dalam 1 jam
    for (const h of ["a", "b", "c"]) alert("casempit", h, 1);
    const idDuaHandle = tok("CaDua");                     // hanya 2 handle walau tersebar 4 hari
    alert("cadua", "a", 5); alert("cadua", "b", 1);
    const idLama = tok("CaLama");                         // atensi padam: alert terakhir 9 hari lalu
    for (const [h, d] of [["a", 12], ["b", 10], ["c", 9]] as Array<[string, number]>) alert("calama", h, d);
    const idRug = tok("CaRug", "RUGGED");                 // rug → tidak perlu dipotret
    for (const [h, d] of [["a", 4], ["b", 2], ["c", 1]] as Array<[string, number]>) alert("carug", h, d);
    const idJual = tok("CaJual");                         // hanya alert JUAL
    for (const [h, d] of [["a", 4], ["b", 2], ["c", 1]] as Array<[string, number]>) alert("cajual", h, d, "jual");

    const daftar = daftarTokenAtensi(kini, 60, db as unknown as Parameters<typeof daftarTokenAtensi>[2]);
    harap(daftar.includes(idLolos), "≥ 3 handle beli tersebar ≥ 2 hari, ≤ 7 hari → ikut disegarkan");
    harap(!daftar.includes(idSempit), "3 handle dalam 1 jam (spray sesaat) → tidak ikut");
    harap(!daftar.includes(idDuaHandle), "hanya 2 handle → tidak ikut");
    harap(!daftar.includes(idLama), "alert terakhir 9 hari lalu → atensi padam, berhenti disegarkan");
    harap(!daftar.includes(idRug), "token RUGGED tidak disegarkan");
    harap(!daftar.includes(idJual), "alert JUAL saja bukan atensi beli");
    harap(daftarTokenAtensi(kini, 60, db as unknown as Parameters<typeof daftarTokenAtensi>[2]).length <= 60, "batas kuota (≤ 60 token atensi per putaran)");
    db.close();
  }

  console.log(gagal === 0 ? "\n✅ SEMUA UJI FIDELITAS PAPER LULUS" : `\n❌ ${gagal} UJI GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
})();
