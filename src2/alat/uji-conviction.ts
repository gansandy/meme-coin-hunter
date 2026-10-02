// UJI SINYAL CONVICTION (23 Sep 2026) — fungsi murni evaluasiPemicu & nilaiSaringan. Tanpa jaringan/DB.
//   npx tsx src2/alat/uji-conviction.ts
import { nKolBeli, pemicuAvg2, layakXRiset, evaluasiPemicu, infoJualAlert, nilaiSaringan, sisaBagKol, susunUpdate, statusJualHandle, teksStatusSaringan, type AlertKol } from "../belajar/conviction.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const o = { minBeliAveraging: 3, averagingMaksPct: 50, konfluensiMenit: 30, minKolKonfluensi: 2 };
const M = 60_000, T0 = 1_789_000_000_000;
let id = 0;
const al = (mnt: number, handle: string, arah: string, mc: number, usd = 1000): AlertKol => ({ id: ++id, pada: T0 + mnt * M, handle, arah, chain: "solana", ca: "CA", symbol: "ALLINU", size_usd: usd, mcap_usd: mc });

console.log("== evaluasiPemicu: pola RugDalio (ALLINU) ==");
{
  const seq = [al(0, "soby0x", "beli", 258e3), al(3, "soby0x", "jual", 703e3), al(5, "SolSwizzle", "beli", 961e3),
    al(14, "RugDalio", "beli", 1.23e6), al(15, "RugDalio", "beli", 1.39e6), al(16, "RugDalio", "beli", 5.6e6)];
  const kol = new Set(["rugdalio"]);
  const h5 = evaluasiPemicu(seq.slice(0, 3), seq[2]!, kol, o);
  uji("KOL ke-2 dalam 30 mnt → konfluensi", h5.pemicu.some((p) => p.jenis === "konfluensi") && h5.nKolJendela === 2, h5);
  const h3 = evaluasiPemicu(seq, seq[5]!, kol, o);
  uji("beli ke-3 KOL bagus tanpa jual → ⭐", h3.pemicu.some((p) => p.jenis === "kolBagus"), h3.pemicu);
  uji("beli ke-3 di harga NAIK bukan averaging", !h3.pemicu.some((p) => p.jenis === "averaging"));
  const turun = al(24 * 60, "RugDalio", "beli", 305e3, 2400);
  const hA = evaluasiPemicu([...seq, turun], turun, kol, o);
  uji("beli di 305k (≤50% dari 5,6M) tanpa jual → 📉 averaging", hA.pemicu.some((p) => p.jenis === "averaging"), hA.pemicu);
  uji("tidak ada konfluensi baru (KOL lama, jendela lewat)", !hA.pemicu.some((p) => p.jenis === "konfluensi"));
  const r = hA.kol.find((k) => k.handle === "RugDalio")!;
  uji("ringkasan KOL: 4× beli, 0 jual, MC 305k–5,6M, ditandai bagus", r.nBeli === 4 && r.nJual === 0 && r.mcMin === 305e3 && r.mcMaks === 5.6e6 && r.bagus, r);
  const jual = al(24 * 60 + 1, "SolSwizzle", "jual", 300e3);
  const sesudahJual = al(24 * 60 + 2, "SolSwizzle", "beli", 250e3);
  const hS = evaluasiPemicu([...seq, jual, al(24 * 60 + 1, "SolSwizzle", "beli", 260e3), sesudahJual], sesudahJual, kol, o);
  uji("KOL yang pernah jual → bukan averaging", !hS.pemicu.some((p) => p.jenis === "averaging"));
  uji("alert jual tidak memicu apa pun", evaluasiPemicu(seq, seq[1]!, kol, o).pemicu.length === 0);
  const masaDepan = al(999, "X", "beli", 1e5);
  uji("tanpa look-ahead: alert sesudah `baru` diabaikan", evaluasiPemicu([...seq, masaDepan], seq[2]!, kol, o).kol.every((k) => k.handle !== "X"));
}

console.log("== kelas A (2 Okt, boss: 2 trader bodoh beli bareng bukan conviction) ==");
{
  const A = new Set(["jotagezin", "picadura"]), ikut = new Set(["jotagezin", "picadura", "lemah"]);
  const oA = { ...o, konfluensiAMenit: 360 };
  const x1 = al(0, "lemah", "beli", 300e3), x2 = al(5, "bodoh", "beli", 310e3);
  const hB = evaluasiPemicu([x1, x2], x2, new Set(), oA, ikut, A);
  uji("2 trader bukan kelas A beli bareng → tanpa pemicu", hB.pemicu.length === 0, hB.pemicu);
  const a1 = al(10, "jotagezin", "beli", 320e3);
  const hA1 = evaluasiPemicu([x1, x2, a1], a1, new Set(), oA, ikut, A);
  uji("1 kelas A beli pertama sendirian → belum conviction", hA1.pemicu.length === 0, hA1.pemicu);
  const a2 = al(200, "picadura", "beli", 400e3);
  const hA2 = evaluasiPemicu([x1, x2, a1, a2], a2, new Set(), oA, ikut, A);
  uji("kelas A ke-2 dalam 6 jam → konfluensi kelas A + inti", hA2.pemicu.some((p) => p.jenis === "konfluensi" && /KELAS A/.test(p.teks)) && hA2.pemicu.some((p) => p.jenis === "inti"), hA2.pemicu);
  const a3 = al(30, "jotagezin", "beli", 350e3);
  uji("kelas A menambah → inti MENAMBAH", evaluasiPemicu([x1, x2, a1, a3], a3, new Set(), oA, ikut, A).pemicu.some((p) => p.jenis === "inti" && /MENAMBAH/.test(p.teks)));
  const l2 = al(40, "lemah", "beli", 360e3);
  uji("trader inti lama (bukan A) menambah → tanpa pemicu", evaluasiPemicu([x1, l2], l2, new Set(), oA, ikut, A).pemicu.length === 0);
}

console.log("== evaluasiPemicu: trader inti (26 Sep, e/acc) ==");
{
  const ikut = new Set(["resellcalendar", "rodotfun"]);
  const b1 = al(0, "ResellCalendar", "beli", 457e3, 5000);
  const h1 = evaluasiPemicu([b1], b1, new Set(), o, ikut);
  uji("beli PERTAMA trader inti → pemicu inti MASUK", h1.pemicu.length === 1 && h1.pemicu[0]!.jenis === "inti" && /MASUK/.test(h1.pemicu[0]!.teks), h1.pemicu);
  const b2 = al(42, "ResellCalendar", "beli", 861e3, 3000);
  const h2 = evaluasiPemicu([b1, b2], b2, new Set(), o, ikut);
  uji("beli ke-2 trader inti → MENAMBAH lagi", h2.pemicu.some((p) => p.jenis === "inti" && /MENAMBAH: beli ke-2/.test(p.teks)), h2.pemicu);
  const lain = al(1, "orangLain", "beli", 460e3);
  uji("handle bukan inti, beli pertama → tanpa pemicu", evaluasiPemicu([b1, lain], lain, new Set(), o).pemicu.every((p) => p.jenis !== "inti"));
  const j = al(50, "ResellCalendar", "jual", 900e3);
  uji("jual trader inti → tanpa pemicu", evaluasiPemicu([b1, b2, j], j, new Set(), o, ikut).pemicu.length === 0);
  uji("tanpa set ikut (default) → perilaku lama", evaluasiPemicu([b1], b1, new Set(), o).pemicu.length === 0);
  uji("riset X: 1 KOL 1 beli → tidak", !layakXRiset(h1.kol, 2, 3));
  uji("riset X: 1 KOL 2 beli → tidak", !layakXRiset(h2.kol, 2, 3));
  const b3 = al(60, "ResellCalendar", "beli", 900e3);
  uji("riset X: 1 KOL 3 beli → ya", layakXRiset(evaluasiPemicu([b1, b2, b3], b3, new Set(), o, ikut).kol, 2, 3));
  const r2 = al(5, "rodotfun", "beli", 440e3);
  const r1 = al(100, "Kol", "beli", 500e3), r2b = al(160, "Kol", "beli", 520e3), r2n = al(160, "Kol", "beli", 700e3);
  uji("rh_avg2: beli ke-2 di MC ≤1,1× → ya", pemicuAvg2([r1, r2b], r2b));
  uji("rh_avg2: beli ke-2 sesudah naik 40 % → tidak", !pemicuAvg2([r1, r2n], r2n));
  const jl = al(130, "Kol", "jual", 510e3);
  uji("rh_avg2: ada jual di antaranya → tidak", !pemicuAvg2([r1, jl, r2b], r2b));
  const r3 = al(200, "Kol", "beli", 400e3);
  uji("rh_avg2: beli ke-3 → tidak", !pemicuAvg2([r1, r2b, r3], r3));
  const lama = al(100 + 7 * 60, "Kol", "beli", 400e3);
  uji("rh_avg2: jeda > 6 j → tidak", !pemicuAvg2([r1, lama], lama));
  uji("topik: 1 KOL → nKolBeli 1", nKolBeli([b1, b2], b2.pada, 24 * 3600e3) === 1);
  uji("topik: 2 KOL dalam 24 j → 2", nKolBeli([b1, r2], r2.pada, 24 * 3600e3) === 2);
  const r2lama = al(-25 * 60, "rodotfun", "beli", 300e3);
  uji("topik: KOL lain > 24 j lalu tidak dihitung", nKolBeli([r2lama, b1], b1.pada, 24 * 3600e3) === 1);
  uji("riset X: 2 KOL → ya", layakXRiset(evaluasiPemicu([b1, r2], r2, new Set(), o, ikut).kol, 2, 3));
}

console.log("== asal pemicu & KOL backtest lama perlu kelas A (3 Okt, boss: \"kol darimana itu\") ==");
{
  const A = new Set(["jotagezin", "rugdalio2"]), ikut = new Set(["jotagezin"]);
  const oA = { ...o, konfluensiAMenit: 360 };
  const asal = new Map([["jotagezin", "kelas A · trader inti F4"]]);
  const x1 = al(0, "jotagezin", "beli", 300e3, 2000), x2 = al(30, "jotagezin", "beli", 320e3, 1000);
  const hT = evaluasiPemicu([x1, x2], x2, new Set(), oA, ikut, A, asal);
  uji("teks pemicu memakai asal yang benar: (kelas A · trader inti F4) MENAMBAH", hT.pemicu.some((p) => p.jenis === "inti" && p.teks.includes("<b>jotagezin</b> (kelas A · trader inti F4) MENAMBAH")), hT.pemicu);
  uji("tanpa peta asal → tetap '(trader inti)' (uji lama aman)", evaluasiPemicu([x1, x2], x2, new Set(), oA, ikut, A).pemicu.some((p) => p.teks.includes("(trader inti) MENAMBAH")));
  const kb = new Set(["solswizzle"]);
  const s1 = al(0, "SolSwizzle", "beli", 100e3), s2 = al(5, "SolSwizzle", "beli", 120e3), s3 = al(10, "SolSwizzle", "beli", 130e3);
  uji("KOL backtest lama (bukan kelas A) beli ke-3 + kelasA diberikan → TIDAK memicu ⭐", !evaluasiPemicu([s1, s2, s3], s3, kb, oA, new Set(), A).pemicu.some((p) => p.jenis === "kolBagus"));
  uji("…kecuali saklar kolBagusPerluA=false (perilaku lama)", evaluasiPemicu([s1, s2, s3], s3, kb, { ...oA, kolBagusPerluA: false }, new Set(), A).pemicu.some((p) => p.jenis === "kolBagus"));
  uji("KOL backtest lama yang juga kelas A → tetap memicu ⭐", evaluasiPemicu([s1, s2, s3], s3, kb, oA, new Set(), new Set([...A, "solswizzle"])).pemicu.some((p) => p.jenis === "kolBagus"));
}

console.log("== nilaiSaringan ==");
{
  const b = { botDegenMaks: 0.7, bundlerMaks: 0.6, top10Maks: 0.5, konsentrasiTop50Maks: 0.45, feeSolPer10kMin: 0.8, newPairJam: 6 };
  const now = 1_790_000_000_000;
  const sec = { isHoneypot: false, buyTaxPct: 0, sellTaxPct: 0, isMintable: false, freezeAuthority: false, mintAuthority: false };
  // data GMGN nyata ALLINU (23 Sep): bot 55 %, bundler 48,7 %, top-10 18,8 %, fee 819 SOL, MC ±10 jt
  const allinu = { raw: { stat: { bot_degen_rate: "0.5509", top_bundler_trader_percentage: "0.4873", top_10_holder_rate: "0.1881" }, total_fee: "819", creation_timestamp: (now - 11 * 86_400_000) / 1000, price: { swaps_24h: 11231 } }, mcap: 10e6, price: null };
  const r = nilaiSaringan({ sec, info: allinu, traders: [], chain: "solana", nowMs: now }, b);
  uji("ALLINU lolos (bot 55 %, bundler 49 % hanya label)", r.lolos && r.label.some((l) => l.startsWith("bundler")), r);
  const bundel = { ...allinu, raw: { ...allinu.raw, stat: { ...allinu.raw.stat, top_bundler_trader_percentage: "0.72" } } };
  uji("bundler 72 % → ditolak", !nilaiSaringan({ sec, info: bundel, traders: [], chain: "solana", nowMs: now }, b).lolos);
  uji("mint aktif → ditolak", !nilaiSaringan({ sec: { ...sec, mintAuthority: true }, info: allinu, traders: [], chain: "solana", nowMs: now }, b).lolos);
  const baru = { raw: { stat: {}, total_fee: "0.2", creation_timestamp: (now - 40 * M) / 1000, price: { swaps_24h: 400 } }, mcap: 50_000, price: null };
  const rb = nilaiSaringan({ sec, info: baru, traders: [], chain: "solana", nowMs: now }, b);
  uji("new pair fee 0,2 SOL di MC $50k (0,04 SOL/$10k) → ditolak global fee", !rb.lolos && rb.newPair && rb.alasan.some((a) => a.startsWith("global fee")), rb);
  const ramai = Array.from({ length: 60 }, (_, i) => ({ address: `w${i}`, buy_tx_count_cur: i < 50 ? 5 : 1, sell_tx_count_cur: 1, amount_cur: 1 }));
  const rk = nilaiSaringan({ sec, info: { ...baru, raw: { ...baru.raw, total_fee: "50" } }, traders: ramai, chain: "solana", nowMs: now }, b);
  uji("50 wallet = 300/400 transaksi (75 %) → perputaran bot ditolak", !rk.lolos && rk.alasan.some((a) => a.startsWith("perputaran bot")), rk);
  const bb = { raw: { ...allinu.raw, stat: { ...allinu.raw.stat, bot_degen_rate: "0.82" } }, mcap: 10e6, price: null };
  uji("bot/degen 82 % → ditolak bila botDegenTolak (baku uji)", !nilaiSaringan({ sec, info: bb, traders: [], chain: "solana", nowMs: now }, b).lolos);
  const rl = nilaiSaringan({ sec, info: bb, traders: [], chain: "solana", nowMs: now }, { ...b, botDegenTolak: false });
  uji("bot/degen 82 % → hanya peringatan bila botDegenTolak false", rl.lolos && rl.label.some((l) => l.includes("bot/degen 82%")), rl);
  const rf = nilaiSaringan({ sec, info: baru, traders: [], chain: "solana", nowMs: now }, { ...b, feeTolak: false });
  uji("global fee rendah new pair → peringatan bila feeTolak false", rf.lolos && rf.label.some((l) => l.startsWith("global fee rendah")), rf);
  uji("data GMGN kosong → tidak ditolak (UNKNOWN ≠ gagal)", nilaiSaringan({ sec: null, info: null, traders: null, chain: "solana", nowMs: now }, b).lolos);
  // 3 Okt 2026: kegagalan sumber terlihat — bagian tak terbaca dicatat, kartu "❔ saringan tidak lengkap" (bukan "✅ lolos saringan")
  const kosong = nilaiSaringan({ sec: null, info: null, traders: null, chain: "solana", nowMs: now, galat: { sec: "HTTP 503 /v1/token/security", traders: "HTTP 429 /v1/market/token_top_traders" } }, b);
  uji("GMGN gagal → takTerbaca memuat keamanan, info, top trader + galatnya", kosong.takTerbaca?.length === 3 && /keamanan GMGN: HTTP 503/.test(kosong.takTerbaca[0]!) && /top trader GMGN: HTTP 429/.test(kosong.takTerbaca[2]!), kosong.takTerbaca);
  uji("semua terbaca (traders [] = GMGN menjawab kosong) → takTerbaca kosong", (nilaiSaringan({ sec, info: allinu, traders: [], chain: "solana", nowMs: now }, b).takTerbaca ?? []).length === 0);
  const tS = teksStatusSaringan({ lolos: true, label: ["bundler 31%"], takTerbaca: kosong.takTerbaca });
  uji("teks status: tak terbaca → '❔ saringan tidak lengkap', BUKAN '✅ lolos saringan'", tS.startsWith("❔ <b>saringan tidak lengkap</b>") && !tS.includes("✅") && tS.includes("yang terbaca: bundler 31%"), tS);
  uji("teks status: lengkap → '✅ lolos saringan · …'; ditolak → '⛔ TIDAK lolos'", teksStatusSaringan({ lolos: true, label: ["a"] }) === "✅ lolos saringan · a" && teksStatusSaringan({ lolos: false, label: [], alasan: ["honeypot"] }).startsWith("⛔ <b>TIDAK lolos saringan</b>: honeypot"));
}

console.log("== statusJualHandle (3 Okt: keluar penuh vs jual sebagian) ==");
{
  const t = (j: number) => T0 + j * 3_600_000;
  const st = statusJualHandle(
    [{ handle: "A", pada: t(0) }, { handle: "B", pada: t(4) }, { handle: "C", pada: t(1) }, { handle: "D", pada: t(1) }, { handle: "E", pada: t(1) }, { handle: "F", pada: t(1) }, { handle: "F", pada: t(12) }],
    [{ handle: "A", pada: t(10), porsi: 1 }, { handle: "C", pada: t(2), porsi: 0.3 }, { handle: "D", pada: t(2), porsi: null }, { handle: "F", pada: t(5), porsi: 1 }],
    new Map([["e", { posisiUsd: 0, pada: t(3) }]]), t(13));
  uji("A beli lalu 'bag sold all of it' → keluar penuh (tidak dihitung pembeli bagus)", st.keluar.get("a") === "alert jual habis (bag sold all)", [...st.keluar]);
  uji("B beli tanpa jual → bukan keluar, bukan sebagian", !st.keluar.has("b") && !st.sebagian.has("b"));
  uji("C jual 30 % → sebagian sisa 0,7 (tetap dihitung)", !st.keluar.has("c") && Math.abs((st.sebagian.get("c") ?? 0) - 0.7) < 1e-9, [...st.sebagian]);
  uji("D jual tanpa porsi → sebagian (porsi tak diketahui), BUKAN keluar", !st.keluar.has("d") && st.sebagian.has("d") && st.sebagian.get("d") === null);
  uji("E posisi resmi Fomo $0 sesudah beli → keluar", st.keluar.get("e") === "posisi resmi Fomo $0");
  uji("F jual habis lalu BELI LAGI → posisi baru, bukan keluar", !st.keluar.has("f") && !st.sebagian.has("f"));
}

console.log("== susunUpdate (kartu lanjutan) ==");
{
  const ev = [
    { pada: 1, handle: "RugDalio", jenis: "beli" as const, mc: 305e3, usd: 2400, teks: null },
    { pada: 300_000, handle: "RugDalio", jenis: "beli" as const, mc: 390e3, usd: 1500, teks: null },
    { pada: 300_500, handle: "RugDalio", jenis: "beli" as const, mc: 390e3, usd: null, teks: null }, // transaksi sama dari feed lain → dedup
    { pada: 3, handle: "basedglock", jenis: "beli" as const, mc: 400e3, usd: null, teks: null },
    { pada: 4, handle: "maxpain", jenis: "jual" as const, mc: 825e3, usd: null, teks: null },
    { pada: 5, handle: "basedglock", jenis: "thesis" as const, mc: null, usd: null, teks: "The only place <i> want" },
  ];
  const b = susunUpdate(ev, new Map([["rugdalio", 12]]));
  uji("KOL lama tambah posisi → beli ke-14, total $3,900", b.some((x) => x.includes("RugDalio") && x.includes("beli ke-14") && x.includes("$3,900")), b);
  uji("KOL baru → BARU masuk", b.some((x) => x.includes("basedglock") && x.includes("BARU masuk")), b);
  uji("jual dikabarkan 🔴", b.some((x) => x.startsWith("🔴") && x.includes("maxpain")), b);
  uji("thesis baru di-escape HTML", b.some((x) => x.includes("thesis baru") && x.includes("&lt;i&gt;")), b);
  uji("tanpa peristiwa → kosong", susunUpdate([], new Map()).length === 0);
}

console.log("== info jual KOL (berapa banyak) ==");
{
  const a50 = ["🔴 jotagezin sold SALLY", "💵  size  $1.6k", "💰  sold at  0.4x", "📦  bag sold  50%", "", "Aot"].join("\n");
  const aAll = ["🔴 picadura sold SALLY", "💰  sold at  0.7x", "📦  bag sold  all of it", ""].join("\n");
  uji("bag sold 50% → 0,5 & 0,4×", infoJualAlert(a50).porsi === 0.5 && infoJualAlert(a50).diX === 0.4, infoJualAlert(a50));
  uji("all of it → 1", infoJualAlert(aAll).porsi === 1, infoJualAlert(aAll));
  uji("tanpa info → null", infoJualAlert("🔴 x sold").porsi === null);
  const sisa = sisaBagKol([{ handle: "A", pada: 1, porsi: 0.5 }, { handle: "A", pada: 2, porsi: 0.5 }, { handle: "B", pada: 1, porsi: 1 }, { handle: "C", pada: 1, porsi: null }]);
  uji("sisa kumulatif 50%+50% → 25%", Math.abs(sisa.get("a")! - 0.25) < 1e-9, [...sisa]);
  uji("jual semua → 0; tanpa porsi → null", sisa.get("b") === 0 && sisa.get("c") === null, [...sisa]);
  const ev = [
    { pada: 1, handle: "jotagezin", jenis: "jual" as const, mc: 55e3, usd: 1600, teks: null, porsiJual: 0.5, jualDiX: 0.4 },
    { pada: 2, handle: "picadura", jenis: "jual" as const, mc: 53e3, usd: 930, teks: null, porsiJual: 1, jualDiX: 0.7 },
  ];
  const b = susunUpdate(ev, new Map(), {}, new Map([["jotagezin", 0.5], ["picadura", 0]]));
  uji("baris jual memuat $, porsi, sisa, kelipatan", b.some((x) => x.includes("jotagezin") && x.includes("$1,600") && x.includes("jual 50% bag") && x.includes("sisa ±50%") && x.includes("di 0.4×")), b);
  uji("jual semua → HABIS", b.some((x) => x.includes("picadura") && x.includes("HABIS")), b);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);

// ---- rapor KOL: label + episode (fixture review Astra 23 Sep) ----
import("../belajar/kolRapor.js").then(({ labelKol, susunEpisode }) => {
  let l2 = 0, g2 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l2++; console.log(`  ✓ ${n}`); } else { g2++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  const st = (x: Partial<Parameters<typeof labelKol>[0]>) => ({ n: 10, nDinilai: 8, pct2x: 30, medPengikut: 1.3, medPegangMnt: 300, pctCepat: 10, nJualTerukur: 6, nBelumJual: 2, ...x });
  console.log("== labelKol ==");
  u("potensi ≥2× 55 %, median 1,8× → bagus", labelKol(st({ pct2x: 55, medPengikut: 1.8 })).label === "bagus");
  u("≥2× 8 % → sampah", labelKol(st({ pct2x: 8 })).label === "sampah");
  u("70 % token dijual ≤15 mnt → cepat jual", labelKol(st({ pct2x: 60, medPengikut: 2, pctCepat: 70, nJualTerukur: 10 })).label === "cepatJual");
  u("n=3 → data kurang", labelKol(st({ nDinilai: 3 })).label === "kurang");
  u("jual terukur < 4 → bukan cepat jual", labelKol(st({ pctCepat: 100, nJualTerukur: 2 })).label === "netral");
  console.log("== susunEpisode ==");
  const e1 = susunEpisode([
    { id: 1, k: "a", chain: "robinhood", ca: "0xx", aksi: "buy", pada: 200 },   // backfill terlambat: id kecil, waktu belakangan
    { id: 2, k: "a", chain: "robinhood", ca: "0xx", aksi: "buy", pada: 100 },
    { id: 3, k: "a", chain: "robinhood", ca: "0xx", aksi: "sell", pada: 90 },   // jual SEBELUM beli pertama → diabaikan
    { id: 4, k: "a", chain: "robinhood", ca: "0xx", aksi: "sell", pada: 210 },
    { id: 5, k: "a", chain: "base", ca: "0xx", aksi: "buy", pada: 50 },         // CA sama, chain beda → episode terpisah
  ]);
  const rh = e1.get("a|robinhood|0xx");
  u("beli pertama = baris paling awal menurut waktu (id 2, bukan id 1)", rh?.idBeli === 2 && rh.beli1 === 100, rh);
  u("jual pertama = jual SESUDAH beli pertama (210, bukan 90)", rh?.jual1 === 210, rh);
  u("chain beda = episode terpisah", e1.size === 2 && e1.get("a|base|0xx")?.jual1 === null, [...e1.keys()]);
  console.log(`${l2} lulus, ${g2} gagal (rapor)`); if (g2) process.exit(1);
});

// ---- mute: pengenalan CA dari perintah / kartu ----
import("../belajar/conviction.js").then(({ caDariTeks, kunciMute }) => {
  let l3 = 0, g3 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l3++; console.log(`  ✓ ${n}`); } else { g3++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== mute ==");
  u("CA EVM dari /mute", caDariTeks("0x4874845b0d4acffd896dde1e42828a543717af7f") === "0x4874845b0d4acffd896dde1e42828a543717af7f");
  u("CA Solana dari teks kartu", caDariTeks("💎 CONVICTION · $ALLINU\n4MMQY9bwkxxTtsK3W227Q5ABT6yFY8Pmn9Ze7wmAXKY8\nGMGN: https://gmgn.ai/sol/token/4MMQY9bwkxxTtsK3W227Q5ABT6yFY8Pmn9Ze7wmAXKY8") === "4MMQY9bwkxxTtsK3W227Q5ABT6yFY8Pmn9Ze7wmAXKY8");
  u("EVM dinormalkan huruf kecil, Solana apa adanya", kunciMute("0xABCdef0000000000000000000000000000000001") === "0xabcdef0000000000000000000000000000000001" && kunciMute("4MMQY9bw") === "4MMQY9bw");
  u("tanpa CA → null", caDariTeks("/mute") === null);
  console.log(`${l3} lulus, ${g3} gagal (mute)`); if (g3) process.exit(1);
});

// ---- posisi KOL per token ----
import("../belajar/posisiKol.js").then(({ hitungPosisi, teksPosisi }) => {
  let l4 = 0, g4 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l4++; console.log(`  ✓ ${n}`); } else { g4++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== posisi KOL ==");
  const M = 60_000;
  const p = hitungPosisi([
    { handle: "RugDalio", sisi: "beli", usd: 1000, mc: 1e6, pada: 0 },
    { handle: "rugdalio", sisi: "beli", usd: null, mc: 1e6, pada: 30_000 },   // transaksi sama dari feed lain → dedup
    { handle: "RugDalio", sisi: "beli", usd: 3000, mc: 3e5, pada: 10 * M },
    { handle: "maxpain", sisi: "beli", usd: 2000, mc: 5e5, pada: 0 },
    { handle: "maxpain", sisi: "jual", usd: 2500, mc: 8e5, pada: 20 * M },
  ], new Map());
  const r = p.get("rugdalio")!;
  u("dedup lintas feed: 2 beli, $4.000", r.nBeli === 2 && r.usdBeli === 4000, r);
  u("rata MC beli tertimbang $: (1M×1000 + 300k×3000)/4000 = 475k", Math.abs((r.mcRataBeli ?? 0) - 475_000) < 1, r.mcRataBeli);
  const t = teksPosisi(r, 950_000, 0);
  u("teks: +100% dari rata MC beli, belum ada jual", t.includes("+100%") && t.includes("belum ada jual teramati"), t);
  u("jual tercatat", teksPosisi(p.get("maxpain")!, 800_000, 0).includes("1 jual $3k"), teksPosisi(p.get("maxpain")!, 800_000, 0));
  const resmi = hitungPosisi([{ handle: "basedglock", sisi: "beli", usd: 7000, mc: 4e5, pada: 0 }], new Map([["basedglock", { posisiUsd: 10890, pnlUsd: 3859, pnlPct: 50.14, pada: 0 }]]));
  u("angka resmi Fomo (leaderboard) diutamakan", teksPosisi(resmi.get("basedglock")!, 100_000, 1000).includes("unrealized +50% (Fomo)"), teksPosisi(resmi.get("basedglock")!, 100_000, 1000));
  console.log(`${l4} lulus, ${g4} gagal (posisi)`); if (g4) process.exit(1);
});

// ---- early: 4 bendera Ponyin ----
import("../belajar/early.js").then(({ benderaPonyin }) => {
  let l5 = 0, g5 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l5++; console.log(`  ✓ ${n}`); } else { g5++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== early (bendera Ponyin) ==");
  const b = { freshMaks: 0.3, saldoMinSol: 0.2, pumpMaks: 3 };
  const bersih = benderaPonyin({ freshRate: 0.1, medianSaldoTop: 1.5, holder: null, mcSekarang: 30_000, mcSinyal: 20_000, chain: "solana" }, b);
  u("token bersih → 0 bendera", !bersih.fresh && !bersih.saldoKecil && !bersih.holderCuriga && !bersih.sudahPump, bersih);
  const farm = benderaPonyin({ freshRate: 0.6, medianSaldoTop: 0.05, holder: null, mcSekarang: 30_000, mcSinyal: 20_000, chain: "solana" }, b);
  u("fresh 60 % + saldo 0,05 SOL → 2 bendera", farm.fresh && farm.saldoKecil && farm.teks.length === 2, farm);
  u("sudah 4× sejak sinyal → bendera ④", benderaPonyin({ freshRate: null, medianSaldoTop: null, holder: null, mcSekarang: 80_000, mcSinyal: 20_000, chain: "solana" }, b).sudahPump);
  u("saldo SOL tidak dinilai di Robinhood", !benderaPonyin({ freshRate: null, medianSaldoTop: 0.01, holder: null, mcSekarang: null, mcSinyal: null, chain: "robinhood" }, b).saldoKecil);
  console.log(`${l5} lulus, ${g5} gagal (early)`); if (g5) process.exit(1);
});

// ---- uji kertas: aturan exit ----
import("../belajar/ujiKertas.js").then(({ jalankanExit, nilaiHasil }) => {
  let l6 = 0, g6 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l6++; console.log(`  ✓ ${n}`); } else { g6++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== uji kertas ==");
  const L = (h: number[], c: number[]) => h.map((x, i) => ({ high: x, close: c[i]! }));
  const a = jalankanExit({ puncakX: null, kenaTp: false, kenaMoon: false }, L([1.5, 2.2, 16, 9], [1.4, 2, 12, 8]), 1, 2, 14);
  u("naik ke 16× → TP modal & moonbag kena → 0,5×2 + 0,5×14 = 8×", a.kenaTp && a.kenaMoon && nilaiHasil(a.kenaTp, a.kenaMoon, a.terakhirX!, 2, 14) === 8, a);
  const b = jalankanExit({ puncakX: null, kenaTp: false, kenaMoon: false }, L([2.5, 1], [2, 0.3]), 1, 2, 14);
  u("sentuh 2× lalu jatuh ke 0,3× → 1 + 0,15 = 1,15×", b.kenaTp && !b.kenaMoon && Math.abs(nilaiHasil(b.kenaTp, b.kenaMoon, b.terakhirX!, 2, 14) - 1.15) < 1e-9, b);
  const c = jalankanExit({ puncakX: null, kenaTp: false, kenaMoon: false }, L([1.2, 0.5], [0.9, 0.1]), 1, 2, 14);
  u("tidak pernah 2× → nilai = harga akhir 0,1×", !c.kenaTp && nilaiHasil(c.kenaTp, c.kenaMoon, c.terakhirX!, 2, 14) === 0.1, c);
  const d = jalankanExit({ puncakX: 3, kenaTp: true, kenaMoon: false }, L([7], [6.5]), 1, 2, 6);
  u("lanjutan dari keadaan lama (sudah TP), moonbag 6× kena", d.kenaMoon && d.puncakX === 7, d);
  console.log(`${l6} lulus, ${g6} gagal (uji kertas)`); if (g6) process.exit(1);
});

// ---- uji kertas varian D ----
import("../belajar/ujiKertas.js").then(({ jalankanVarianD, nilaiVarianD }) => {
  let l7 = 0, g7 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l7++; console.log(`  ✓ ${n}`); } else { g7++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== varian D ==");
  const L = (a: Array<[number, number, number]>) => a.map(([high, low, close]) => ({ high, low, close }));
  const st0 = { kenaTp: false, kena10: false, stop: false };
  const naik = jalankanVarianD(st0, L([[2.5, 1, 2], [12, 3, 11], [30, 11, 28]]), 1);
  u("naik ke 30× tanpa balik ke 10× → 1 + 2,5 + 0,25×28 = 10,5×", !naik.stop && nilaiVarianD(naik.kenaTp, naik.kena10, naik.stop, naik.terakhirX!) === 10.5, naik);
  const balik = jalankanVarianD(st0, L([[2.5, 1, 2], [12, 3, 11], [11, 6, 6]]), 1);
  u("sentuh 12× lalu balik ke 6× → sisa keluar di SL 10× → 1 + 2,5 + 2,5 = 6×", balik.stop && nilaiVarianD(balik.kenaTp, balik.kena10, balik.stop, balik.terakhirX!) === 6, balik);
  const tengah = jalankanVarianD(st0, L([[3, 1, 2.8], [5, 0.2, 0.3]]), 1);
  u("2× lalu jatuh ke 0,3× (belum 10×) → 1 + 0,5×0,3 = 1,15×", Math.abs(nilaiVarianD(tengah.kenaTp, tengah.kena10, tengah.stop, tengah.terakhirX!) - 1.15) < 1e-9, tengah);
  const nol = jalankanVarianD(st0, L([[1.5, 0.1, 0.05]]), 1);
  u("tidak pernah 2× → nilai = harga akhir 0,05×", nilaiVarianD(nol.kenaTp, nol.kena10, nol.stop, nol.terakhirX!) === 0.05, nol);
  console.log(`${l7} lulus, ${g7} gagal (varian D)`); if (g7) process.exit(1);
});

// ---- rekening paper conv_* (24 Sep): nilai bersih biaya, slot, batas rugi, status ----
import("../belajar/ujiKertas.js").then(({ nilaiBersih, hitungRekening }) => {
  let l8 = 0, g8 = 0; const u = (n: string, ok: boolean, d?: unknown) => { if (ok) { l8++; console.log(`  ✓ ${n}`); } else { g8++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
  console.log("== rekening paper ==");
  // 2× pada $5, fee 2,25 %/leg, tetap $0,207/tx → (2×0,9775²×5 − 0,414)/5 = 1,8284
  u("nilai bersih 2× @ $5", Math.abs(nilaiBersih(2, 5, 2.25, 0.207) - (2 * 0.9775 * 0.9775 * 5 - 0.414) / 5) < 1e-12);
  const rek = { modalAwalUsd: 50, maksSlot: 2, batasRugiUsd: 25 };
  const b = (x: number) => x; // tanpa biaya supaya angka mudah dicek
  const r1 = hitungRekening([{ status: "aktif", hasil_x: 1, chain: "solana" }, { status: "aktif", hasil_x: 0.5, chain: "solana" }], rek, 5, b);
  u("2 aktif = slot penuh", !r1.bolehBuka && r1.aktif === 2 && Math.abs(r1.ekuitas - 47.5) < 1e-9, r1);
  const r2 = hitungRekening([{ status: "tutup", hasil_x: 2, chain: "solana" }, { status: "tidak_terisi", hasil_x: null, chain: "solana" }, { status: "unknown", hasil_x: null, chain: "solana" }], rek, 5, b);
  u("tutup 2× → kas 55; tidak_terisi & unknown tidak memakai kas", r2.bolehBuka && Math.abs(r2.kas - 55) < 1e-9 && r2.tidakTerisi === 1 && r2.unknown === 1 && Math.abs(r2.realisasi - 5) < 1e-9, r2);
  const rugi = Array.from({ length: 5 }, () => ({ status: "tutup", hasil_x: 0, chain: "solana" }));
  const r3 = hitungRekening(rugi, rek, 5, b);
  u("5 posisi nol → ekuitas 25 = batas rugi → berhenti buka", !r3.bolehBuka && /batas rugi/.test(r3.alasan ?? ""), r3);
  console.log(`${l8} lulus, ${g8} gagal (rekening)`); if (g8) process.exit(1);
});
