// Uji PENULIS RENCANA (PR-3, 19 Sep 2026; PR-1 & PR-2 beku) — npx tsx src2/alat/uji-penulis-rencana.ts
// TANPA jaringan, TANPA Telegram, TANPA DB produksi. Yang diuji:
//   (1) level: retest breakout, pangkal impuls, dasar rentang/simpul volume, dedup;
//   (2) fib CARA BADIDOYO (0 = dasar): konfluensi & label MAJOR pada 0,5/0,618;
//   (3) PR-3: tiga zona Aggressive/Standard/Conservative (retrace DARI PUNCAK), Hard/Soft SL, TP berporsi, R:R, SKIP;
//   (4) data kurang → "tidak ada rencana" + alasan;  (5) TANPA look-ahead;
//   (6) pelacak hasil TP1 vs SL (SL konservatif bila satu lilin kena keduanya);
//   (7) dedup & kuota kartu;  (8) UNKNOWN gerbang tidak pernah menjadi ✅/lolos;
//   (9) PR-2 aktif & PR-1 tetap terdaftar beku, konsisten dengan config;
//   (10) angka fib RICH persis gambar Badidoyo;  (11) strukturHabis;  (12) mundur resolusi 15 m → 5 m → 1 m;
//   (13) kasus sintetis COINCAT (pool muda, pangkal impuls ≈ $45K);  (14) PR-3: VWAP, ekstensi 1,618, fib saja, pelacak berporsi.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { gerbangBd, paramBd, type MasukanGerbang } from "../belajar/bd.js";
import {
  emberPr, kartuRencana, lacakHasil, levelStruktur, pivotIdx, simpanRencana, tulisRencana, OPSI_RENCANA,
  labelFib, lilinDenganMundur, resolusiDari, type ResolusiPr, impulsTerakhirMc, vwapBerjangkar, angkaPsikologis, PORSI_PR3, type Skenario,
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
  harap(r.skenario.length === 4 && r.skenario.map((s) => s.kode).join(",") === "AGR,STD,KON,C", "tiga zona Aggressive/Standard/Conservative + catatan C");
  harap(r.skenario.slice(0, 3).map((s) => s.nama).join("/") === "Aggressive/Standard/Conservative", "nama zona persis format mereka");
  harap(r.catatanUkuran.includes("1–2 %") && r.catatanUkuran.includes("2–3 % portofolio"), "catatan ukuran: maks 2–3 % portofolio DAN ≤ 1–2 % likuiditas pool");
  const a = r.skenario[0]!;
  harap(a.zonaLo < a.entry && a.entry < a.zonaHi, "entry skenario A = tengah zona");
  harap(a.sl < a.zonaLo && a.sl === r.hardSl!.harga, "SL tiap zona = Hard SL, di bawah batas bawah zona");
  harap(a.konfirmasi.includes("close 15 m bertahan di atas"), `konfirmasi = close 15 m bertahan di atas batas bawah zona`);
  const [z1, z2, z3] = r.skenario;
  harap(z1!.zonaLo >= z2!.zonaHi && z2!.zonaLo >= z3!.zonaHi && z1!.entry > z2!.entry && z2!.entry > z3!.entry, "zona makin dalam & tidak saling menimpa (Aggressive > Standard > Conservative)");
  const c = r.skenario[3]!;
  harap(c.kode === "C" && !c.ambil && (c.alasanSkip ?? "").startsWith("catatan saja") && c.zonaLo >= r.mcKini!, `C tetap dinilai tetapi hanya catatan SKIP: ${c.alasanSkip}`);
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

// ═══════════════════════════ 3. Retrace dari puncak, konfluensi, MAJOR ═══════════════════════════
console.log("\n3. PR-3: retrace fib DARI PUNCAK impuls terakhir + konfluensi terhitung");
{
  // Impuls 99k → 202k (sumbu). Retrace 0,5 dari puncak = 150,5k: konsolidasi/breakout ditaruh tepat di sana.
  const h = [
    ...Array(12).fill(100_000) as number[],
    120_000, 150_000, 144_000, 151_000, 145_000,
    ...Array(4).fill(147_000) as number[],
    160_000, 180_000, 200_000,
    ...Array(8).fill(190_000) as number[],
    175_000, 165_000, 160_000,
  ];
  const r = tulisRencana(lilinDari(h), KINI);
  harap(r.fib.length === 3 && r.fib.map((x) => x.rasio).join("/") === "0.5/0.618/0.786", `tiga level retrace (impuls ${r.impuls ? `${Math.round(r.impuls.low / 1000)}k → ${Math.round(r.impuls.high / 1000)}k` : "—"})`);
  const imp = r.impuls!;
  harap(r.fib.every((x) => Math.abs(x.harga - (imp.high - x.rasio * (imp.high - imp.low))) < 1e-6), "level = puncak − r × (puncak − dasar) — diukur DARI PUNCAK");
  harap(r.fib[0]!.harga > r.fib[1]!.harga && r.fib[1]!.harga > r.fib[2]!.harga, "makin besar rasio makin DALAM (0,786 paling bawah)");
  for (let i = 0; i < 3; i++) harap(Math.abs((r.skenario[i]!.zonaLo + r.skenario[i]!.zonaHi) / 2 - r.fib[i]!.harga) / r.fib[i]!.harga <= 0.05, `zona ${r.skenario[i]!.nama} berimpit retrace ${r.fib[i]!.rasio}`);
  harap(r.level.some((z) => z.fib !== null && /^retrace 0,\d+ dari puncak \(\$[\d,]+K\)/.test(z.fib)), `label level menulis konvensi "retrace … dari puncak" (${r.level.map((z) => z.fib ?? "-").join(" | ")})`);
  const agr = r.skenario[0]!;
  harap(agr.fibSaja === false && (agr.konfluensi ?? []).length > 0, `zona Aggressive berkonfluensi terhitung: ${agr.dasar}`);
  harap(r.skenario.slice(0, 3).filter((s) => s.fibSaja).every((s) => s.dasar.includes("fib saja (lemah)")), "zona tanpa konfluensi berlabel 'fib saja (lemah)'");
  harap(r.strukturHabis === false && r.resolusi === "15m", "MC di atas Hard SL → strukturHabis false; resolusi 15 m");
  const kartu = kartuRencana({ symbol: "UJI", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: 30_000 }, r);
  harap(kartu.includes("Retrace fib DARI PUNCAK") && kartu.includes("retrace 0,618 dari puncak"), "kartu menulis konvensi fib dengan jelas");
  harap(kartu.includes("ENTRY ZONES") && kartu.includes("Hard SL") && kartu.includes("Soft SL") && kartu.includes("jual 30 %") && kartu.includes("jual 25 %") && kartu.includes("Runner 15 %") && kartu.includes("breakeven sesudah TP2"), "kartu berformat mereka: zona, Hard/Soft SL, TP berporsi, runner");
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
  harap(r.ada, `harga naik lurus → rencana retrace tetap tertulis: ${r.alasan}`);
  const c = r.skenario.find((s) => s.kode === "C")!;
  harap(!c.ambil && (c.alasanSkip ?? "").startsWith("catatan saja"), `C hanya catatan SKIP: ${c.alasanSkip}`);
  const datar = tulisRencana(lilinDari(Array(40).fill(100_000) as number[]), KINI);
  harap(!datar.ada && datar.alasan.includes("tidak ada impuls"), `harga datar (tanpa impuls ≥ 1,3×) → tidak ada rencana: ${datar.alasan}`);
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
  harap(r.skenario.filter((s) => s.ambil).length < 3, "dengan rrMin 5, sebagian zona wajib SKIP");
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
  // pelacak LAMA (skenario tanpa porsi = baris PR-1/PR-2) tidak berubah
  const z = r.skenario.find((s) => s.kode === "KON")!;
  const a: Skenario = { kode: "A", nama: "retest dangkal", ambil: true, alasanSkip: null, zonaLo: z.zonaLo, zonaHi: z.zonaHi, entry: z.entry, sl: z.sl, tp: z.tp, rr: z.rr, konfirmasi: "-", dasar: "-", major: false };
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
  harap(!!skip, "ada skenario SKIP untuk diuji (C selalu catatan)");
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
  harap(JSON.parse(baris.skenario_json).length === 4, "skenario tersimpan lengkap sebagai JSON (3 zona + catatan C)");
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
console.log("\n9. PR-3 aktif, PR-1 & PR-2 tetap terdaftar & beku");
{
  const a = aturanAktif("PR_PLAN");
  harap(a !== null && a.versi === VERSI_ATURAN_PR, `PR_PLAN aktif dengan versi ${a?.versi ?? "—"}`);
  harap(a !== null && a.dibekukanPada <= Date.now(), "waktu pembekuan adalah waktu NYATA (tidak di masa depan)");
  harap(a !== null && a.versi === "PR-3" && !a.rancangan, "PR-3 bukan rancangan — kodenya memang memakainya");
  const semuaPr = ATURAN_BEKU.filter((x) => x.nama === "PR_PLAN");
  harap(semuaPr.length === 3 && semuaPr.filter((x) => x.aktif).length === 1, "tiga baris PR_PLAN, tepat satu aktif (versi baru = baris baru, bukan edit di tempat)");
  const pr2 = semuaPr.find((x) => x.versi === "PR-2");
  harap(!!pr2 && !pr2.aktif && pr2.nilai.fibArah === "dasar=0,puncak=1" && pr2.dibekukanPada === Date.UTC(2026, 8, 19, 13, 17), "PR-2 tetap terdaftar, beku, nilainya tidak diubah");
  const pr1 = semuaPr.find((x) => x.versi === "PR-1");
  harap(!!pr1 && !pr1.aktif && pr1.nilai.minBar === 32 && pr1.dibekukanPada === Date.UTC(2026, 8, 18, 20, 58), "PR-1 tetap terdaftar, beku, nilainya tidak diubah");
  harap(a !== null && ["RICH", "COINCAT", "CDOG", "juicelee"].every((k) => a.kasusDesainDilihat.includes(k)), "kasus yang dilihat (RICH, COINCAT, CDOG, juicelee) diakui");
  harap(a !== null && a.rationale.includes("TITIK AWAL"), "rationale mengakui MAJOR = titik awal, bukan temuan");
  harap(a !== null && a.rationale.includes("ikuti cara bot dia") && a.rationale.includes("DARI PUNCAK"), "rationale mencatat perintah pemilik & konvensi fib dari puncak");
  harap(a !== null && a.nilai.porsiTp === PORSI_PR3.tp.map((x) => x * 100).join("/") && a.nilai.porsiRunner === PORSI_PR3.runner * 100 && a.nilai.runnerBeSetelahTp === PORSI_PR3.runnerBeSetelahTp, "porsi 30/30/25 + runner 15 % (BE sesudah TP2) dibekukan sama dengan kode");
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
  for (const [nama, kini, beku] of cocok) harap(kini === beku, `config.penulisRencana.${nama} = ${kini} sama dengan ambang beku (${beku})`);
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
    ["zigzagPct", OPSI_RENCANA.zigzagPct, a!.nilai.zigzagPct as number],
    ["impulsMinBar", OPSI_RENCANA.impulsMinBar, a!.nilai.impulsMinBar as number],
    ["klasterVolKali", OPSI_RENCANA.klasterVolKali, a!.nilai.klasterVolKali as number],
    ["tpJarakMinPct", OPSI_RENCANA.tpJarakMinPct, a!.nilai.tpJarakMinPct as number],
    ["softSlVolKali", OPSI_RENCANA.softSlVolKali, a!.nilai.softSlVolKali as number],
  ];
  for (const [nama, kini, beku] of pure) harap(kini === beku, `OPSI_RENCANA.${nama} = ${kini} sama dengan ambang beku (${beku})`);
  harap(hashAturan(a!.nilai).length === 8, "hash ambang terbentuk (drift akan terlihat)");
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
console.log("\n11. strukturHabis (PR-3): MC ≤ Hard SL → semua zona SKIP beralasan");
{
  // Dasar 10k → puncak 200k → jatuh ke 9,5k (di bawah dasar impuls = lower low).
  const h = [
    ...Array(14).fill(10_000) as number[], 20_000, 21_000, 19_500, 20_500, 20_000, 20_000,
    60_000, 120_000, 200_000, 180_000, 150_000, 120_000, 90_000, 70_000, 50_000, 40_000, 30_000, 20_000, 12_000, 9_500,
  ];
  const r = tulisRencana(lilinDari(h), KINI);
  harap(r.strukturHabis === true, `strukturHabis = true (MC ${r.mcKini} ≤ Hard SL ${Math.round(r.hardSl?.harga ?? 0)})`);
  const zona = r.skenario.filter((s) => s.kode !== "C");
  harap(r.ada && zona.length === 3 && zona.every((s) => !s.ambil && (s.alasanSkip ?? "").includes("struktur rusak")), `tiga zona SKIP beralasan: ${zona[0]?.alasanSkip ?? "—"}`);
  const kartu = kartuRencana({ symbol: "HABIS", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: 30_000 }, r);
  harap(kartu.includes("struktur rusak, semua zona SKIP"), "kartu menulis kalimat struktur rusak");
  // harga di BAWAH satu zona tetapi di atas Hard SL → hanya zona itu yang SKIP
  const h2 = [...h.slice(0, 23), 180_000, 150_000, 120_000, 100_000, 90_000, 80_000, 75_000, 72_000, 70_000, 70_000, 70_000];
  const r2 = tulisRencana(lilinDari(h2), KINI);
  const bawah = r2.skenario.filter((s) => s.kode !== "C" && r2.mcKini! < s.zonaLo);
  harap(bawah.length > 0 && bawah.every((s) => !s.ambil && (s.alasanSkip ?? "").includes("di BAWAH zona")), `zona yang sudah dilewati harga → SKIP "gagal menahan" (${bawah.map((s) => s.kode).join(",")})`);
  // baris PR-2 lama tetap tercetak dengan label fib cara lama
  const lama: Rencana = { ...r, versiAturan: "PR-2", hardSl: undefined, tpRencana: undefined, fib: levelFibDariDasar(10_000, 200_000), strukturHabis: true, skenario: [{ kode: "A", nama: "retest dangkal", ambil: false, alasanSkip: "di bawah fib 0,236", zonaLo: 1, zonaHi: 2, entry: 1.5, sl: 1, tp: [], rr: null, konfirmasi: "-", dasar: "-", major: false }] };
  const kLama = kartuRencana({ symbol: "LAMA", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: 1 }, lama);
  harap(kLama.includes("Fib (0 = dasar, 1 = puncak): fib 0,236 (") && kLama.includes("SKENARIO:") && kLama.includes("A. retest dangkal"), "baris PR-2 lama tetap terbaca & tercetak dengan konvensi lamanya");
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
  const kon = r.skenario.find((s) => s.kode === "KON")!;
  harap(kon.zonaHi < r.mcKini! && kon.sl < kon.zonaLo, `zona Conservative ${Math.round(kon.zonaLo)}–${Math.round(kon.zonaHi)} di bawah harga, Hard SL ${Math.round(kon.sl)} di bawah zona — ${r.hardSl?.dasar}`);
  harap(r.strukturHabis === false, "harga $130K di atas Hard SL → struktur belum rusak");
  const kartu = kartuRencana({ symbol: "COINCAT", chain: "solana", ca: "CA", sumber: ["badi"], sumberPertama: "badi", gerbang: null, scan: null, liq: 25_000 }, r);
  harap(kartu.includes("lilin 5 m — pool muda, level lebih rapuh"), "kartu mencatat resolusi & peringatan pool muda");
  harap(kartu.includes("close 5 m"), "konfirmasi/SL kartu memakai resolusi 5 m");
  harap(kartu.includes("$COINCAT") && kartu.includes("Aggressive") && kartu.includes("Standard") && kartu.includes("Conservative"), "kartu COINCAT memuat tiga zona format mereka");
  // tanpa look-ahead pada data pool muda
  const potong = l[19]!.ts;
  const r1 = tulisRencana(l.slice(0, 20), potong, { minBar5m: 12 }), r2 = tulisRencana(l, potong, { minBar5m: 12 });
  harap(JSON.stringify(r1.level) === JSON.stringify(r2.level) && JSON.stringify(r1.fib) === JSON.stringify(r2.fib), "lilin sesudah as-of tidak mengubah level/fib (tanpa look-ahead)");
}

// ═══════════════════════════ 14. PR-3: VWAP, ekstensi, pelacak berporsi ═══════════════════════════
console.log("\n14. PR-3: impuls terakhir, VWAP berjangkar, ekstensi 1,618, R:R per zona, pelacak berporsi");
{
  // Kaki lama 20k → 60k, pullback ke 40k (swing low sah: high sebelumnya ≥ 40k × 1,25), lalu impuls TERAKHIR 40k → 100k, retrace ke 80k.
  const h = [
    ...Array(20).fill(20_000) as number[], 30_000, 45_000, 60_000, 58_000, 52_000, 46_000, 41_000, 40_000, 40_500, 41_000,
    50_000, 65_000, 80_000, 100_000, 96_000, 92_000, 88_000, 84_000, 82_000, 80_000,
  ];
  const vol = h.map((_, i) => (i >= 27 ? 2_000 : 500));
  const l = lilinDari(h).map((c, i) => ({ ...c, vol: vol[i]! }));
  const imp = impulsTerakhirMc(l, OPSI_RENCANA)!;
  harap(Math.abs(imp.low - 40_000 * 0.99) < 1 && Math.abs(imp.high - 100_000 * 1.01) < 1, `impuls TERAKHIR = ${Math.round(imp.low)} → ${Math.round(imp.high)} (bukan dasar jendela 20k)`);
  const v = vwapBerjangkar(l, imp.iLow)!;
  let pv = 0, vv = 0;
  for (let i = imp.iLow; i < l.length; i++) { pv += (l[i]!.high + l[i]!.low + l[i]!.close) / 3 * l[i]!.vol; vv += l[i]!.vol; }
  harap(v.nilai !== null && Math.abs(v.nilai - pv / vv) < 1e-6 && v.nLilin === l.length - imp.iLow, `VWAP berjangkar = Σ(tipikal × vol)/Σvol sejak awal impuls (${Math.round(v.nilai ?? 0)})`);
  const r = tulisRencana(l, KINI, { likuiditasUsd: 50_000 });
  harap(r.ada && r.vwap?.nilai !== null && Math.abs(r.vwap!.nilai! - pv / vv) < 1e-6, "rencana memuat VWAP yang sama");
  const tanpaVol = tulisRencana(l.map((c) => ({ ...c, vol: 0 })), KINI);
  const kTanpa = kartuRencana({ symbol: "NV", chain: "solana", ca: "CA", sumber: ["kol"], sumberPertama: "kol", gerbang: null, scan: null, liq: null }, tanpaVol);
  harap(tanpaVol.ada && tanpaVol.vwap?.nilai === null && kTanpa.includes("VWAP tidak terukur"), "volume lilin tidak tersedia → VWAP null + kartu 'VWAP tidak terukur' (bukan ditebak)");
  harap(tanpaVol.skenario.every((s) => !(s.konfluensi ?? []).some((k) => k.includes("VWAP") || k.includes("klaster"))), "tanpa volume: tidak ada konfluensi VWAP/klaster yang dikarang");
  const rentang = imp.high - imp.low;
  const tp = r.tpRencana!;
  harap(tp.length === 3 && Math.abs(tp[0]!.harga - imp.high) / imp.high < 0.001 && tp[0]!.dasar.includes("ATH"), `TP1 = retest zona ATH (${Math.round(tp[0]!.harga)})`);
  harap(Math.abs(tp[1]!.harga - (imp.low + 1.618 * rentang)) < 1e-6 && tp[1]!.dasar.includes("1,618"), `TP2 = ekstensi fib 1,618 dari impuls (${Math.round(tp[1]!.harga)})`);
  harap(tp[2]!.harga >= tp[1]!.harga * 1.1 && tp[2]!.harga === angkaPsikologis(imp.low + 2.618 * rentang), `TP3 = ekstensi 2,618 → angka psikologis (${Math.round(tp[2]!.harga)})`);
  harap(angkaPsikologis(402_000) === 400_000 && angkaPsikologis(1_450_000) === 1_500_000, "angka psikologis: $402K → $400K, $1,45 jt → $1,5 jt");
  harap(tp.map((t) => t.porsi).join("/") === "0.3/0.3/0.25" && Math.abs(tp.reduce((a, t) => a + t.porsi, 0) + PORSI_PR3.runner - 1) < 1e-9, "porsi 30/30/25 dari kuantitas AWAL + runner 15 % = 100 %");
  for (const s of r.skenario.filter((x) => x.kode !== "C")) {
    const risiko = s.entry - s.sl;
    harap((s.rrTp ?? []).length === 3 && s.rrTp!.every((x, i) => Math.abs(x - (s.tp[i]! - s.entry) / risiko) < 1e-9) && s.rr === s.rrTp![0], `R:R per TP dihitung untuk zona ${s.nama} (${s.rrTp!.map((x) => x.toFixed(1)).join("/")})`);
  }
  harap(r.skenario[2]!.rr! > r.skenario[0]!.rr!, "zona lebih dalam → R:R lebih besar (Hard SL sama)");
  harap(r.hardSl !== undefined && r.hardSl !== null && r.hardSl.harga < r.skenario[2]!.zonaLo && r.hardSl.dasar.includes("lower low"), `Hard SL di bawah zona Conservative: ${r.hardSl?.dasar}`);
  harap(r.softSl !== undefined && r.softSl !== null && (r.softSl.harga === null ? r.softSl.syarat.includes("tidak terdefinisi") : r.softSl.harga > r.hardSl!.harga && r.softSl.syarat.includes("volume")), `Soft SL = label bersyarat volume, di atas Hard SL: ${r.softSl?.syarat}`);
  harap(r.invalidasi === r.hardSl!.harga, "invalidasi rencana = Hard SL");

  // tanpa look-ahead
  const masaDepan: LilinMc[] = Array.from({ length: 10 }, (_, i) => ({ ts: l[l.length - 1]!.ts + (i + 1) * M15, open: 500_000, high: 900_000, low: 5_000, close: 800_000, vol: 99_999 }));
  harap(JSON.stringify(tulisRencana([...l, ...masaDepan], l[l.length - 1]!.ts)) === JSON.stringify(tulisRencana(l, l[l.length - 1]!.ts)), "PR-3 tanpa look-ahead: lilin sesudah as-of tidak mengubah apa pun");

  // pelacak berporsi
  const s0 = r.skenario.find((x) => x.kode === "STD" && x.ambil) ?? r.skenario.find((x) => x.ambil)!;
  harap(!!s0, `ada zona layak untuk dilacak (${s0?.nama})`);
  const lil = (i: number, high: number, low: number, close: number): LilinMc => ({ ts: KINI + i * M15, open: close, high, low, close, vol: 1 });
  const sentuh = lil(1, s0.entry * 1.01, s0.zonaHi * 0.99, s0.entry);
  const rr = s0.rrTp!;
  const h1 = lacakHasil([s0], [sentuh, lil(2, s0.tp[0]! * 1.001, s0.entry, s0.entry), lil(3, s0.entry, s0.sl * 0.9, s0.sl * 0.95)], KINI)[0]!;
  harap(h1.hasil === "TP1" && h1.akhir === "SL" && h1.tuntas === true && Math.abs(h1.rBerbobot! - (0.3 * rr[0]! - 0.7)) < 0.002, `TP1 lalu Hard SL → 0,3×R1 − 0,7 R = ${h1.rBerbobot} (${h1.catatan})`);
  const h2 = lacakHasil([s0], [sentuh, lil(2, s0.tp[1]! * 1.001, s0.entry, s0.tp[0]!), lil(3, s0.tp[0]!, s0.entry * 0.97, s0.entry * 0.98)], KINI)[0]!;
  harap(h2.hasil === "TP2" && h2.akhir === "BE" && Math.abs(h2.rBerbobot! - (0.3 * rr[0]! + 0.3 * rr[1]!)) < 0.002, `TP1+TP2 lalu stop BREAKEVEN (sisa 40 % = 0 R) → ${h2.rBerbobot} R`);
  const h3 = lacakHasil([s0], [sentuh, lil(2, s0.tp[2]! * 1.001, s0.entry, s0.tp[2]!)], KINI)[0]!;
  harap(h3.hasil === "TP3" && h3.akhir === "TP3" && h3.tpKena === 3 && Math.abs(h3.rBerbobot! - (0.3 * rr[0]! + 0.3 * rr[1]! + 0.25 * rr[2]!)) < 0.002, `semua TP → Σ porsi×R = ${h3.rBerbobot} R, runner 15 % dinilai 0 R`);
  const h4 = lacakHasil([s0], [sentuh, lil(2, s0.entry, s0.sl * 0.9, s0.sl * 0.95)], KINI)[0]!;
  harap(h4.hasil === "SL" && h4.rBerbobot === -1, "Hard SL tanpa TP → −1 R");
  const h5 = lacakHasil([s0], [sentuh, lil(2, s0.tp[0]! * 1.2, s0.sl * 0.8, s0.sl * 0.9)], KINI)[0]!;
  harap(h5.hasil === "SL" && h5.rBerbobot === -1, "satu lilin kena TP & Hard SL → SL (konservatif)");
  const h6 = lacakHasil([s0], [sentuh, lil(2, s0.tp[0]! * 1.001, s0.entry, s0.entry)], KINI)[0]!;
  harap(h6.hasil === "TP1" && h6.tuntas === false && h6.akhir === null, "TP1 kena, sisa masih berjalan → belum tuntas");
  harap(lacakHasil([s0], [lil(1, s0.zonaHi * 1.5, s0.zonaHi * 1.2, s0.zonaHi * 1.3)], KINI)[0]!.sentuh === false, "zona tidak tersentuh → TIDAK_SENTUH");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
