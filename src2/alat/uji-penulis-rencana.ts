// Uji PENULIS RENCANA (PR-2, 19 Sep 2026; PR-1 beku) — npx tsx src2/alat/uji-penulis-rencana.ts
// TANPA jaringan, TANPA Telegram, TANPA DB produksi. Yang diuji:
//   (1) level: retest breakout, pangkal impuls, dasar rentang/simpul volume, dedup;
//   (2) fib CARA BADIDOYO (0 = dasar): konfluensi & label MAJOR pada 0,5/0,618;
//   (3) skenario A/B/C, R:R, SKIP di bawah 1,5, SL dari level struktur berikutnya;
//   (4) data kurang → "tidak ada rencana" + alasan;  (5) TANPA look-ahead;
//   (6) pelacak hasil TP1 vs SL (SL konservatif bila satu lilin kena keduanya);
//   (7) dedup & kuota kartu;  (8) UNKNOWN gerbang tidak pernah menjadi ✅/lolos;
//   (9) PR-2 aktif & PR-1 tetap terdaftar beku, konsisten dengan config;
//   (10) angka fib RICH persis gambar Badidoyo;  (11) strukturHabis;  (12) mundur resolusi 15 m → 5 m → 1 m;
//   (13) kasus sintetis COINCAT (pool muda, pangkal impuls ≈ $45K).
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { gerbangBd, paramBd, type MasukanGerbang } from "../belajar/bd.js";
import {
  emberPr, kartuRencana, lacakHasil, levelStruktur, pivotIdx, simpanRencana, tulisRencana, OPSI_RENCANA,
  labelFib, lilinDenganMundur, resolusiDari, type ResolusiPr,
  VERSI_ATURAN_PR, type Forensik, type KandidatRencana, type LilinMc, type OpsiRencana, type Rencana,
} from "../belajar/penulisRencana.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { aturanAktif, hashAturan, ATURAN_BEKU } from "../keputusan/aturanVersi.js";
import { levelFibDariDasar, levelFibonacci } from "../keputusan/support.js";
import type { Candle } from "../collectors/types.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };

const M15 = 15 * 60e3;
const KINI = 1_789_000_000_000;
const T0 = KINI - 200 * M15;
const O: OpsiRencana = { ...OPSI_RENCANA };

/** Bangun lilin dari deret harga close; high/low diberi lebar `lebarPct`. */
const lilinDari = (harga: number[], lebarPct = 1, vol = 1000, t0 = T0): LilinMc[] =>
  harga.map((h, i) => ({
    ts: t0 + i * M15, open: i === 0 ? h : harga[i - 1]!, high: h * (1 + lebarPct / 100), low: h * (1 - lebarPct / 100), close: h, vol,
  }));

// ═══════════════════════════ 1. Pivot & level ═══════════════════════════
console.log("\n1. Level horizontal cara mereka");
{
  // Konsolidasi di 100k dengan puncak 105k, breakout ke 150k, lalu turun ke 120k (level 105k kini DI BAWAH harga).
  const h = [
    ...Array(20).fill(100_000) as number[],
    105_000, 98_000, 104_000, 99_000, 103_000,          // konsolidasi dengan pivot high 105k
    ...Array(6).fill(100_000) as number[],
    120_000, 140_000, 150_000,                           // breakout
    ...Array(8).fill(145_000) as number[],
    130_000, 125_000, 120_000,
  ];
  const l = lilinDari(h);
  const piv = pivotIdx(l, 2);
  harap(piv.high.length > 0 && piv.low.length > 0, `pivot terdeteksi (${piv.high.length} high, ${piv.low.length} low)`);
  const lv = levelStruktur(l, O);
  harap(lv.length >= 2, `≥ 2 level struktur (${lv.length}: ${lv.map((z) => z.jenis).join(", ")})`);
  harap(lv.some((z) => z.jenis === "retest-breakout"), "retest breakout ditemukan (puncak konsolidasi yang sudah ditembus)");
  harap(lv.some((z) => z.jenis === "pangkal-impuls"), "pangkal impuls ditemukan (dasar lilin awal lompatan terbesar)");
  harap(lv.every((z) => z.tengah < l[l.length - 1]!.close), "semua level struktur berada DI BAWAH harga sekarang");
  harap(lv.every((zi, i) => lv.every((zj, j) => i === j || Math.abs(zi.tengah - zj.tengah) / zi.tengah * 100 > O.dedupPct)), "tidak ada dua level berjarak ≤ 3 % (dedup bekerja)");
  const r = tulisRencana(l, KINI, { likuiditasUsd: 40_000 });
  harap(r.ada, `rencana tertulis: ${r.alasan}`);
  harap(r.skenario.length === 3 && r.skenario.map((s) => s.kode).join("") === "ABC", "tepat tiga skenario A/B/C");
  harap(r.catatanUkuran.includes("1–2 %"), "catatan ukuran ≤ 1–2 % likuiditas pool ikut ditulis");
  const a = r.skenario[0]!;
  harap(a.zonaLo < a.entry && a.entry < a.zonaHi, "entry skenario A = tengah zona");
  harap(a.sl < a.zonaLo, "SL skenario A di bawah batas bawah zona (level struktur berikutnya − buffer)");
  harap(a.konfirmasi.startsWith("close 15 m di atas"), `konfirmasi A = close 15 m di atas batas bawah zona`);
  const b = r.skenario[1]!;
  harap(!b.ambil || b.zonaLo < a.zonaLo, "skenario B (pullback dalam) lebih rendah daripada A, atau di-SKIP dengan alasan");
  const c = r.skenario[2]!;
  harap(c.zonaLo >= r.mcKini!, "skenario C berada di ATAS harga sekarang (kejar di atas resistance)");
}

// ═══════════════════════════ 2. Dasar rentang / simpul volume ═══════════════════════════
console.log("\n2. Dasar rentang (simpul volume, low diuji ≥ 2×)");
{
  // Rentang bervolume berat di 50–52k (low diuji puluhan kali), lalu turun ke 45k (pangkal impuls, TERPISAH dari
  // simpul volume), lalu lompat ke 95k. Simpul volume dan pangkal impuls harus muncul sebagai dua level berbeda.
  const dasar: number[] = [];
  for (let i = 0; i < 40; i++) dasar.push(i % 2 === 0 ? 50_000 : 52_000);
  const l = [
    ...lilinDari(dasar, 0.5, 9_000),
    ...lilinDari([45_000, 45_000, 45_000, 95_000, 92_000, 90_000, 88_000, 88_000], 1, 500, T0 + 40 * M15),
  ];
  const lv = levelStruktur(l, O);
  harap(lv.some((z) => z.jenis === "dasar-rentang"), `simpul volume terdeteksi (${lv.map((z) => `${z.jenis}:${Math.round(z.tengah / 1000)}k`).join(", ")})`);
  const dr = lv.find((z) => z.jenis === "dasar-rentang");
  harap(!dr || dr.sentuh >= 2, `simpul volume hanya dipakai bila low diuji ≥ 2× (${dr?.sentuh ?? "—"})`);
  harap(lv.some((z) => z.jenis === "pangkal-impuls"), "pangkal impuls tetap terpisah dari simpul volume (dedup 3 % tidak menelan keduanya)");
}

// ═══════════════════════════ 3. Fibonacci & MAJOR ═══════════════════════════
console.log("\n3. Konfluensi fib cara Badidoyo (0 = dasar) dan label MAJOR");
{
  // Impuls 99k → 202k (sumbu); fib 0,5 = 150,5k. Taruh konsolidasi/breakout tepat di sana supaya konfluensi terjadi.
  const h = [
    ...Array(12).fill(100_000) as number[],
    120_000, 150_000, 144_000, 151_000, 145_000,        // konsolidasi di sekitar 150k …
    ...Array(4).fill(147_000) as number[],
    160_000, 180_000, 200_000,                           // … lalu ditembus ke 200k (impuls 100k → 200k)
    ...Array(8).fill(190_000) as number[],
    175_000, 165_000, 160_000,
  ];
  const r = tulisRencana(lilinDari(h), KINI);
  harap(r.fib.length === 5 && r.fib[0]!.rasio === 0.236, `lima level fib (0,236 … 0,786) dari impuls terakhir (${r.impuls ? `${Math.round(r.impuls.low / 1000)}k → ${Math.round(r.impuls.high / 1000)}k` : "—"})`);
  harap(r.level.some((z) => z.fib !== null), `≥ 1 level berlabel konfluensi fib (${r.level.map((z) => z.fib ?? "-").join(" | ")})`);
  harap(r.level.some((z) => z.major), "level yang berimpit fib 0,5 ditandai MAJOR");
  const fMajor = r.fib.filter((f) => f.rasio === 0.5 || f.rasio === 0.618);
  harap(r.level.filter((z) => z.major).every((z) => fMajor.some((f) => Math.abs(z.tengah - f.harga) / z.tengah * 100 <= 3)), "MAJOR hanya bila jarak ke fib 0,5 / 0,618 ≤ 3 %");
  harap(r.level.filter((z) => z.fib !== null).every((z) => /^fib 0,\d+ \(\$[\d,]+K\)/.test(z.fib!)), `label berbentuk "fib 0,5 ($150,5K)" (${r.level.map((z) => z.fib ?? "-").join(" | ")})`);
  harap(r.strukturHabis === false && r.resolusi === "15m", "harga di atas 0,236 → strukturHabis false; resolusi 15 m");
  harap(kartuRencana({ symbol: "UJI", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: 30_000 }, r).includes("MAJOR"), "label MAJOR muncul di kartu");
}

// ═══════════════════════════ 4. R:R, SKIP, dan data kurang ═══════════════════════════
console.log("\n4. R:R, SKIP, data kurang");
{
  const r = tulisRencana(lilinDari(Array(20).fill(100_000) as number[]), KINI);
  harap(!r.ada && r.alasan.includes("data kurang"), `20 lilin < minimum 32 → "tidak ada rencana": ${r.alasan}`);
  harap(r.skenario.length === 0 && r.level.length === 0, "tidak ada rencana → tidak ada skenario/level yang dikarang");
}
{
  // Naik mulus tanpa breakout yang diretest & tanpa low diuji 2× → level bisa kosong atau hanya pangkal impuls.
  const naik = Array.from({ length: 40 }, (_, i) => 100_000 + i * 5_000);
  const r = tulisRencana(lilinDari(naik), KINI);
  harap(r.ada || r.alasan.includes("tidak ada level struktur"), `harga naik lurus → ${r.ada ? "rencana dari pangkal impuls" : r.alasan}`);
  if (r.ada) {
    const c = r.skenario.find((s) => s.kode === "C")!;
    harap(!c.ambil && (c.alasanSkip ?? "").includes("ATH"), `harga di ATH jendela → C di-SKIP: ${c.alasanSkip}`);
  }
}
{
  // R:R buruk: resistance tepat di atas harga, level struktur jauh di bawah → TP1 dekat, SL jauh.
  const h = [
    ...Array(14).fill(100_000) as number[],
    150_000, 152_000, 149_000, 151_000,
    ...Array(6).fill(150_000) as number[],
    ...Array(14).fill(151_000) as number[],
  ];
  const r = tulisRencana(lilinDari(h), KINI, { rrMin: 5 });
  harap(r.skenario.filter((s) => s.ambil).length < 3, "dengan rrMin 5, sebagian skenario wajib SKIP");
  harap(r.skenario.filter((s) => !s.ambil).every((s) => (s.alasanSkip ?? "").length > 0), "setiap SKIP menyertakan alasan");
  harap(r.skenario.filter((s) => s.ambil).every((s) => s.rr !== null && s.rr >= 5), "skenario yang diambil selalu memenuhi R:R minimum");
}

// ═══════════════════════════ 5. Tanpa look-ahead ═══════════════════════════
console.log("\n5. Tanpa look-ahead");
{
  const h = [
    ...Array(20).fill(100_000) as number[], 105_000, 98_000, 104_000, 99_000, 103_000,
    ...Array(6).fill(100_000) as number[], 120_000, 140_000, 150_000,
    ...Array(8).fill(145_000) as number[], 130_000, 125_000, 120_000,
  ];
  const l = lilinDari(h);
  const potong = l[l.length - 1]!.ts;
  const masaDepan: LilinMc[] = Array.from({ length: 30 }, (_, i) => ({ ts: potong + (i + 1) * M15, open: 500_000, high: 900_000, low: 400_000, close: 800_000, vol: 99_999 }));
  const a = tulisRencana(l, potong);
  const b = tulisRencana([...l, ...masaDepan], potong);
  harap(JSON.stringify(a) === JSON.stringify(b), "lilin SESUDAH as-of tidak mengubah rencana sama sekali");
  harap(a.ath !== null && a.ath < 400_000, `ATH jendela hanya dari lilin ≤ as-of (${Math.round(a.ath! / 1000)}k)`);
}

// ═══════════════════════════ 6. Pelacak hasil ═══════════════════════════
console.log("\n6. Pelacak hasil (TP1 vs SL)");
{
  const h = [
    ...Array(20).fill(100_000) as number[], 105_000, 98_000, 104_000, 99_000, 103_000,
    ...Array(6).fill(100_000) as number[], 120_000, 140_000, 150_000,
    ...Array(8).fill(145_000) as number[], 130_000, 125_000, 120_000,
  ];
  const l = lilinDari(h);
  const r = tulisRencana(l, KINI);
  const a = r.skenario.find((s) => s.kode === "A")!;
  const t1 = KINI;                                   // pelacak hanya membaca lilin dengan ts > as-of
  const tp1 = a.tp[0] ?? a.entry * 1.5;
  const naik: LilinMc[] = [
    { ts: t1 + M15, open: a.entry, high: a.entry, low: a.zonaHi * 0.99, close: a.entry, vol: 1 },
    { ts: t1 + 2 * M15, open: a.entry, high: tp1 * 1.01, low: a.entry, close: tp1, vol: 1 },
  ];
  const hasilNaik = lacakHasil([a], naik, KINI);
  harap(hasilNaik[0]!.sentuh && hasilNaik[0]!.hasil === "TP1", `zona A tersentuh lalu TP1 duluan (${hasilNaik[0]!.catatan})`);
  const turun: LilinMc[] = [
    { ts: t1 + M15, open: a.entry, high: a.entry, low: a.zonaHi * 0.99, close: a.entry, vol: 1 },
    { ts: t1 + 2 * M15, open: a.entry, high: a.entry, low: a.sl * 0.9, close: a.sl * 0.95, vol: 1 },
  ];
  harap(lacakHasil([a], turun, KINI)[0]!.hasil === "SL", "close 15 m di bawah SL → SL");
  const dua: LilinMc[] = [{ ts: t1 + M15, open: a.entry, high: tp1 * 1.1, low: a.sl * 0.8, close: a.sl * 0.9, vol: 1 }];
  harap(lacakHasil([a], dua, KINI)[0]!.hasil === "SL", "satu lilin kena TP1 & SL → dicatat SL (konservatif, urutan tidak dikarang)");
  harap(lacakHasil([a], [], KINI)[0]!.hasil === "TIDAK_SENTUH", "tanpa lilin sesudahnya → TIDAK_SENTUH, bukan menebak");
  harap(lacakHasil([a], naik.map((c, i) => ({ ...c, ts: KINI - (i + 1) * M15 })), KINI)[0]!.hasil === "TIDAK_SENTUH", "lilin SEBELUM as-of diabaikan pelacak");
  const skip = r.skenario.find((s) => !s.ambil);
  if (skip) harap(lacakHasil([skip], naik, KINI)[0]!.catatan.startsWith("SKIP"), "skenario SKIP tidak pernah dihitung sebagai hasil");
}

// ═══════════════════════════ 7. Dedup & kuota kartu (DB memori) ═══════════════════════════
console.log("\n7. Dedup rencana & kuota kartu");
{
  const db = new Database(":memory:");
  jalankanMigrasiKe(db);
  const k: KandidatRencana = { tokenId: null, chain: "solana", ca: "CaUji111", symbol: "UJI", sumber: ["kol", "trending"], sumberPertama: "kol", pertamaPada: KINI - 3600e3 };
  const f: Forensik = { gerbang: null, scan: null, liq: 30_000, mcap: 120_000, pasokan: 1e9 };
  const r: Rencana = tulisRencana(lilinDari([...Array(30).fill(100_000) as number[], 105_000, 98_000, 104_000, 99_000, 103_000, 120_000, 140_000, 150_000, 145_000, 130_000, 120_000]), KINI, { likuiditasUsd: 30_000 });
  const id1 = simpanRencana(db, k, f, r, KINI, 6);
  const id2 = simpanRencana(db, k, f, r, KINI + 60e3, 6);
  harap(id1 !== null && id2 === null, "dedup 6 jam: rencana kedua untuk token yang sama dalam ember yang sama TIDAK ditulis");
  const id3 = simpanRencana(db, k, f, r, KINI + 7 * 3600e3, 6);
  harap(id3 !== null, "ember berikutnya (> 6 jam) boleh menulis rencana baru");
  harap(emberPr(KINI, 6) % (6 * 3600e3) === 0, "ember dedup sejajar UTC");
  const baris = db.prepare("SELECT ada_rencana, n_sumber, sumber_alpha, versi_aturan, skenario_json FROM rencana_bot WHERE id = ?").get(id1) as { ada_rencana: number; n_sumber: number; sumber_alpha: string; versi_aturan: string; skenario_json: string };
  harap(baris.n_sumber === 2 && baris.sumber_alpha === "kol+trending", "sumber alpha per token tercatat apa adanya");
  harap(baris.versi_aturan === VERSI_ATURAN_PR, `versi aturan tercatat (${baris.versi_aturan})`);
  harap(JSON.parse(baris.skenario_json).length === 3, "skenario tersimpan lengkap sebagai JSON");
  harap((db.prepare("SELECT COUNT(*) n FROM rencana_bot WHERE hasil_json IS NOT NULL").get() as { n: number }).n === 0, "rencana baru belum punya hasil (pelacak belum jalan) — tidak ada hasil yang dikarang");
  db.close();
}
{
  const c = getConfig().penulisRencana;
  harap(c.maksKartuPerJam <= 4, `kuota kartu ${c.maksKartuPerJam}/jam (batas 4)`);
  harap(c.dedupJam >= 6, `dedup per token ${c.dedupJam} jam (minimum 6)`);
  harap(c.maksTokenPerTick <= 12, `maksimum ${c.maksTokenPerTick} token per tick`);
  harap(c.intervalDetik === 300, `tick ${c.intervalDetik} dtk = 5 menit`);
  harap(c.chains.length === 1 && c.chains[0] === "solana", "chain default hanya Solana");
  harap(!getConfig().pt.varianGerbang.includes("PR"), "PR TIDAK ada di pt.varianGerbang → tidak pernah naik live");
}

// ═══════════════════════════ 8. UNKNOWN gerbang tidak pernah menjadi ✅ ═══════════════════════════
console.log("\n8. UNKNOWN gerbang cepat tidak pernah dibaca sebagai lolos");
{
  const P = paramBd();
  const tanpaUkur: MasukanGerbang = { mcapUsd: 120_000, liqUsd: 25_000, vol24Usd: 300_000, holder: 800, swapPerJam: null, top10Pct: null, rug: null };
  const g = gerbangBd(tanpaUkur, P);
  harap(g.vonis === "UNKNOWN", `gerbang wajib tidak terukur → UNKNOWN (${g.nUnknown} gerbang)`);
  const r = tulisRencana(lilinDari([...Array(30).fill(100_000) as number[], 105_000, 98_000, 104_000, 99_000, 103_000, 120_000, 140_000, 150_000, 145_000, 130_000, 120_000]), KINI);
  const kartu = kartuRencana({ symbol: "UJI", chain: "solana", ca: "CaUji111", sumber: ["kol"], sumberPertama: "kol", gerbang: g, scan: null, liq: 25_000 }, r);
  harap(kartu.includes("UNKNOWN"), "kartu menyebut vonis UNKNOWN apa adanya");
  harap(kartu.includes("❔ tidak terukur:"), "kartu menyebut gerbang mana yang ❔");
  harap(kartu.includes("TIDAK PERNAH dibaca sebagai lolos"), "kartu menegaskan UNKNOWN bukan lolos");
  for (const b of g.baris.filter((x) => x.vonis === "unknown")) harap(!kartu.includes(`✅ ${b.nama}`), `gerbang ❔ '${b.nama}' tidak pernah dicetak ✅`);
  const kartuKosong = kartuRencana({ symbol: "UJI", chain: "solana", ca: "CaUji111", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: null }, r);
  harap(kartuKosong.includes("BUKAN lolos"), "tanpa snapshot as-of, kartu menulis ❔ dan BUKAN lolos");
  harap(kartuKosong.includes("likuiditas pool ❔"), "likuiditas tidak terukur → ukuran tidak dihitung, bukan ditebak");
  harap(kartu.includes("BELUM TERBUKTI") && kartu.includes("paper"), "peringatan jujur 'rencana mesin, belum terbukti; paper' selalu ada");
  harap(kartu.includes("`CaUji111`"), "CA dibungkus backtick (Markdown notifySinyal)");
}

// ═══════════════════════════ 9. Pendaftaran aturan beku ═══════════════════════════
console.log("\n9. PR-2 aktif, PR-1 tetap terdaftar & beku");
{
  const a = aturanAktif("PR_PLAN");
  harap(a !== null && a.versi === VERSI_ATURAN_PR, `PR_PLAN aktif dengan versi ${a?.versi ?? "—"}`);
  harap(a !== null && a.dibekukanPada <= Date.now(), "waktu pembekuan adalah waktu NYATA (tidak di masa depan)");
  harap(a !== null && !a.rancangan, "PR-2 bukan rancangan — kodenya memang memakainya");
  const semuaPr = ATURAN_BEKU.filter((x) => x.nama === "PR_PLAN");
  harap(semuaPr.length === 2 && semuaPr.filter((x) => x.aktif).length === 1, "dua baris PR_PLAN, tepat satu aktif (versi baru = baris baru, bukan edit di tempat)");
  const pr1 = semuaPr.find((x) => x.versi === "PR-1");
  harap(!!pr1 && !pr1.aktif && pr1.nilai.minBar === 32 && pr1.dibekukanPada === Date.UTC(2026, 8, 18, 20, 58), "PR-1 tetap terdaftar, beku, nilainya tidak diubah");
  harap(a !== null && ["RICH", "COINCAT", "CDOG", "juicelee"].every((k) => a.kasusDesainDilihat.includes(k)), "kasus yang dilihat (RICH, COINCAT, CDOG, juicelee) diakui");
  harap(a !== null && a.rationale.includes("TITIK AWAL"), "rationale mengakui MAJOR 0,5/0,618 = titik awal, bukan temuan");
  const c = getConfig().penulisRencana;
  const cocok: Array<[string, number, number]> = [
    ["jamSumber", c.jamSumber, a!.nilai.jamSumber as number],
    ["minBar", c.minBar, a!.nilai.minBar as number],
    ["minBar5m", c.minBar5m, a!.nilai.minBar5m as number],
    ["minBar1m", c.minBar1m, a!.nilai.minBar1m as number],
    ["zonaLebarPct", c.zonaLebarPct, a!.nilai.zonaLebarPct as number],
    ["tolFibPct", c.tolFibPct, a!.nilai.tolFibPct as number],
    ["rrMin", c.rrMin, a!.nilai.rrMin as number],
    ["lilinJumlah", c.lilinJumlah, a!.nilai.lilinJumlah as number],
    ["horizonLacakJam", c.horizonLacakJam, a!.nilai.horizonLacakJam as number],
    ["maksTokenPerTick", c.maksTokenPerTick, a!.nilai.maksTokenPerTick as number],
    ["maksKartuPerJam", c.maksKartuPerJam, a!.nilai.maksKartuPerJam as number],
    ["dedupJam", c.dedupJam, a!.nilai.dedupJam as number],
  ];
  for (const [nama, kini, beku] of cocok) harap(kini === beku, `config.penulisRencana.${nama} = ${kini} sama dengan ambang beku PR-1 (${beku})`);
  const pure: Array<[string, number, number]> = [
    ["pivotN", OPSI_RENCANA.pivotN, a!.nilai.pivotN as number],
    ["binVolume", OPSI_RENCANA.binVolume, a!.nilai.binVolume as number],
    ["impulsMaksBar", OPSI_RENCANA.impulsMaksBar, a!.nilai.impulsMaksBar as number],
    ["impulsMinKali", OPSI_RENCANA.impulsMinKali, a!.nilai.impulsMinKali as number],
    ["konsolidasiPct", OPSI_RENCANA.konsolidasiPct, a!.nilai.konsolidasiPct as number],
    ["minBar5m", OPSI_RENCANA.minBar5m, a!.nilai.minBar5m as number],
    ["minBar1m", OPSI_RENCANA.minBar1m, a!.nilai.minBar1m as number],
    ["breakoutMinPct", OPSI_RENCANA.breakoutMinPct, a!.nilai.breakoutMinPct as number],
    ["slBufferPct", OPSI_RENCANA.slBufferPct, a!.nilai.slBufferPct as number],
    ["dedupPct", OPSI_RENCANA.dedupPct, a!.nilai.dedupPct as number],
  ];
  for (const [nama, kini, beku] of pure) harap(kini === beku, `OPSI_RENCANA.${nama} = ${kini} sama dengan ambang beku PR-1 (${beku})`);
  harap(hashAturan(a!.nilai).length === 8, "hash ambang PR-1 terbentuk (drift akan terlihat)");
}

// ═══════════════════════════ 10. Fib RICH — angka persis gambar Badidoyo ═══════════════════════════
console.log("\n10. Fib cara Badidoyo: RICH 11 Sep (dasar $1,46K, puncak $134K)");
{
  const f = levelFibDariDasar(1_460, 134_000);
  const gambar: Array<[number, number]> = [[0.236, 32_800], [0.382, 52_300], [0.5, 67_900], [0.618, 83_600], [0.786, 106_000]];
  harap(f.length === 5, "lima level");
  for (const [r, usd] of gambar) {
    const x = f.find((y) => y.rasio === r)!;
    harap(Math.abs(x.harga - usd) / usd * 100 <= 0.6, `fib ${r} = $${(x.harga / 1000).toFixed(1)}K ≈ gambar $${(usd / 1000).toFixed(1)}K (toleransi pembulatan 0,6 %)`);
  }
  harap(labelFib({ rasio: 0.382, harga: 52_300 }) === "fib 0,382 ($52,3K)", `label kartu: ${labelFib({ rasio: 0.382, harga: 52_300 })}`);
  harap(levelFibDariDasar(0, 10).length === 0 && levelFibDariDasar(10, 10).length === 0, "masukan tidak sah → kosong");
  const lama = levelFibonacci(1_460, 134_000);
  harap(lama.length === 4 && Math.abs(lama.find((y) => y.rasio === 0.618)!.harga - (134_000 - 132_540 * 0.618)) < 1e-6, "fungsi fib LAMA (dari puncak, label BP) tidak berubah");
}

// ═══════════════════════════ 11. strukturHabis ═══════════════════════════
console.log("\n11. strukturHabis: harga di bawah fib 0,236 → beli-di-support tidak diterbitkan");
{
  // Dasar 10k → puncak 200k (0,236 ≈ 54,8k) → jatuh ke 30k. Ada konsolidasi 20k di bawah harga (level struktur tersedia).
  const h = [
    ...Array(14).fill(10_000) as number[], 20_000, 21_000, 19_500, 20_500, 20_000, 20_000,
    60_000, 120_000, 200_000, 180_000, 150_000, 120_000, 90_000, 70_000, 50_000, 40_000, 35_000, 32_000, 30_000, 30_000,
  ];
  const r = tulisRencana(lilinDari(h), KINI);
  harap(r.strukturHabis === true, `strukturHabis = true (MC ${r.mcKini} < 0,236 ${Math.round(r.fib[0]?.harga ?? 0)})`);
  const ab = r.skenario.filter((s) => s.kode !== "C");
  harap(r.ada && ab.length === 2 && ab.every((s) => !s.ambil && (s.alasanSkip ?? "").includes("struktur impuls habis")), `A & B SKIP beralasan: ${ab[0]?.alasanSkip ?? "—"}`);
  const kartu = kartuRencana({ symbol: "HABIS", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: 30_000 }, r);
  harap(kartu.includes("di bawah fib 0,236") && kartu.includes("struktur impuls habis (cara baca Badidoyo: SKIP)"), "kartu menulis kalimat struktur habis");
  harap(kartu.includes("Fib (0 = dasar, 1 = puncak): fib 0,236 ("), "kartu mencetak kelima level fib dengan angka");
}

// ═══════════════════════════ 12. Mundur resolusi ═══════════════════════════
console.log("\n12. Pool muda: 15 m → 5 m → 1 m");
{
  const M = { minBar: 32, minBar5m: 24, minBar1m: 30, jedaMs: 0 };
  const buat = (n: number, menit: number): Candle[] => Array.from({ length: n }, (_, i) => ({ ts: Math.floor((KINI - (n - i) * menit * 60e3) / 1000), open: 1, high: 1.1, low: 0.9, close: 1, volume: 10 }));
  const uji = async (n15: number, n5: number, n1: number): Promise<{ resolusi: ResolusiPr; dicoba: ResolusiPr[]; n: number }> => {
    const x = await lilinDenganMundur("solana", "CA", 192, M, async (_c, _a, r) => (r === "15m" ? buat(n15, 15) : r === "5m" ? buat(n5, 5) : buat(n1, 1)));
    return { resolusi: x.resolusi, dicoba: x.dicoba, n: x.lilin.length };
  };
  const a = await uji(40, 120, 192);
  harap(a.resolusi === "15m" && a.dicoba.join() === "15m", `15 m cukup → 5 m TIDAK dipanggil (dicoba: ${a.dicoba.join(",")})`);
  const b = await uji(22, 66, 192);
  harap(b.resolusi === "5m" && b.dicoba.join() === "15m,5m", `22 lilin 15 m → 5 m (dicoba: ${b.dicoba.join(",")})`);
  const c = await uji(3, 9, 45);
  harap(c.resolusi === "1m" && c.dicoba.join() === "15m,5m,1m", `5 m masih kurang → 1 m (dicoba: ${c.dicoba.join(",")})`);
  const d = await uji(1, 3, 12);
  harap(d.n === 12 && d.dicoba.length === 3, "semua kurang → lilin terbanyak dikembalikan apa adanya");
  const rd = tulisRencana(lilinDari(Array(12).fill(100_000) as number[]).map((x, i) => ({ ...x, ts: KINI - (12 - i) * 60e3 })), KINI);
  harap(!rd.ada && rd.alasan.includes("data kurang") && rd.alasan.includes("1 m") && rd.resolusi === "1m", `… dan penulis menjawab "tidak ada rencana": ${rd.alasan}`);
  harap(resolusiDari(lilinDari([1, 2, 3])) === "15m", "resolusi disimpulkan dari jarak lilin (15 m)");
}

// ═══════════════════════════ 13. Kasus sintetis COINCAT ═══════════════════════════
console.log("\n13. COINCAT sintetis: pool 80+ menit, lilin 5 m, datar $40–50K → $200K → $130K");
{
  const M5 = 5 * 60e3;
  const h = [
    30_000, 38_000,                                                         // migrasi
    44_000, 46_000, 43_000, 47_000, 45_000, 44_000, 46_000, 45_000, 43_500, 46_500, 45_000, 44_500,   // konsolidasi ±$40–50K (12 lilin)
    70_000, 110_000, 160_000, 200_000,                                      // lompatan
    185_000, 170_000, 160_000, 150_000, 142_000, 138_000, 135_000, 130_000,
  ];
  const t0 = KINI - h.length * M5;
  const l: LilinMc[] = h.map((x, i) => ({ ts: t0 + i * M5, open: i === 0 ? x : h[i - 1]!, high: Math.max(x, i === 0 ? x : h[i - 1]!) * 1.04, low: Math.min(x, i === 0 ? x : h[i - 1]!) * 0.94, close: x, vol: 1000 }));
  harap(l.length < 32 && l.length >= 24, `${l.length} lilin: kurang untuk 15 m (32), cukup untuk 5 m (24)`);
  const r = tulisRencana(l, KINI, { likuiditasUsd: 25_000 });
  harap(r.ada && r.resolusi === "5m", `rencana tertulis dari lilin 5 m: ${r.alasan}`);
  const pi = r.level.find((z) => z.jenis === "pangkal-impuls");
  harap(!!pi && pi.tengah >= 43_000 && pi.tengah <= 47_000, `pangkal impuls ≈ $45K (${pi ? Math.round(pi.tengah) : "—"}) — ${pi?.catatan ?? ""}`);
  const b = r.skenario.find((s) => s.kode === "B")!;
  harap(!!pi && b.zonaLo === pi.lo && b.zonaHi === pi.hi, `skenario B (pullback dalam) berada di pangkal impuls: zona ${Math.round(b.zonaLo)}–${Math.round(b.zonaHi)}${b.ambil ? "" : ` (SKIP: ${b.alasanSkip})`}`);
  harap(r.strukturHabis === false, "harga $130K di atas fib 0,236 → struktur belum habis");
  const kartu = kartuRencana({ symbol: "COINCAT", chain: "solana", ca: "CA", sumber: ["badi"], sumberPertama: "badi", gerbang: null, scan: null, liq: 25_000 }, r);
  harap(kartu.includes("lilin 5 m — pool muda, level lebih rapuh"), "kartu mencatat resolusi & peringatan pool muda");
  harap(kartu.includes("close 5 m"), "konfirmasi/SL kartu memakai resolusi 5 m");
  // tanpa look-ahead pada data pool muda
  const potong = l[19]!.ts;
  const r1 = tulisRencana(l.slice(0, 20), potong, { minBar5m: 12 }), r2 = tulisRencana(l, potong, { minBar5m: 12 });
  harap(JSON.stringify(r1.level) === JSON.stringify(r2.level) && JSON.stringify(r1.fib) === JSON.stringify(r2.fib), "lilin sesudah as-of tidak mengubah level/fib (tanpa look-ahead)");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
