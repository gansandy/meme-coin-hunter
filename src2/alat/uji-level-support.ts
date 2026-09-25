// UJI LEVEL SUPPORT 4H (25 Sep 2026 malam) — npx tsx src2/alat/uji-level-support.ts
//
// TANPA jaringan: lilin 4H & harga/MC TIRUAN lewat deps; DB SQLite in-memory; config hanya diubah di memori.
// Yang dijaga: level tangga = batas atas zona SUPPORT zonaSr (bukan persen MC), 3/2/1/0 zona → porsi 10/20/70 · 30/70 · 100 ·
// tanpa tangga; lilin kurang → tanpa tangga; bebas look-ahead (lilin belum tutup & lilin masa depan diabaikan); hook conviction
// "UJI $20" memakai level zona (bukan 1× / 0,7× / 0,5×) dan tidak membuat tangga bila tidak ada support; validasi 1–3 level.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import type { Candle, Chain } from "../collectors/types.js";
import { hitungLevelSupport, levelSupport, lilinTutup, pilihSupport, resistanceJual, LILIN_4H_MS, MIN_LILIN_SR, resolusiMs, type DepsLevelSr, type ResolusiSr } from "../belajar/levelSupport.js";
import { porsiDca, tambahTanggaKol, validasiLevelMc, validasiPorsi, langkahTangga, bacaStateTangga, type BarisTanggaKol } from "../belajar/tanggaKol.js";
import { buatTanggaConviction } from "../belajar/conviction.js";
import { resistanceDiAtas, zonaSr, type LilinSr } from "../belajar/zonaSr.js";
import { _pakaiDepsTjUntukUji } from "../dagang/liveTj.js";

let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama} — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`); }
};
const dekat = (a: number, b: number, rel = 1e-9): boolean => Math.abs(a - b) <= Math.abs(b) * rel;

// 25 Sep malam (perintah pemilik "support pakai 1 jam saja"): bawaan tanggaLive.resolusiSr kini "1h". Semua uji di berkas ini
// dibangun dengan lilin tiruan berspasi 4H (LILIN_4H_MS) — dipaksa "4h" di sini supaya tetap lulus tanpa berubah; resolusi 1H
// diuji terpisah di bagian 7 (lilin tiruan berspasi 1 jam).
getConfig().tanggaLive.resolusiSr = "4h";

/** Lilin dari titik-titik jalur (interpolasi geometrik), ekor ±1 % — sama dengan uji-zona-sr.ts. */
function jalur(titik: Array<[number, number]>): LilinSr[] {
  const out: LilinSr[] = [];
  let prev = titik[0]![1];
  for (let s = 1; s < titik.length; s++) {
    const [n, target] = titik[s]!;
    const awal = prev;
    for (let i = 1; i <= n; i++) {
      const c = awal * Math.pow(target / awal, i / n);
      const o = prev;
      out.push({ t: out.length, o, c, h: Math.max(o, c) * 1.01, l: Math.min(o, c) * 0.99 });
      prev = c;
    }
  }
  return out;
}
/** LilinSr → Candle GMGN (ts DETIK = waktu buka), lilin terakhir TUTUP tepat `tutupMs`. `resolusi` bawaan "4h" (uji lama). */
function keCandle(l: LilinSr[], tutupMs: number, resolusi: ResolusiSr = "4h"): Candle[] {
  const lebar = resolusiMs(resolusi);
  const akhir = Math.floor(tutupMs / 1000) - lebar / 1000; // buka lilin terakhir
  return l.map((x, i) => ({ ts: akhir - (l.length - 1 - i) * (lebar / 1000), open: x.o, high: x.h, low: x.l, close: x.c, volume: 1 }));
}

// Tiga range bertingkat: support ≈100, ≈120, ≈150 (dan zona lemah lain) — harga 235.
const A = jalur([[0, 110], [3, 100], [5, 118], [5, 101], [5, 117], [5, 99], [6, 150], [5, 130], [5, 151], [5, 131], [5, 149], [6, 200], [5, 175], [5, 201], [5, 176], [5, 199], [5, 230]]);
// Range 100–150 (uji-zona-sr.ts): support ≈100, flip ≈120, resistance ≈150 — close 125.
const C = jalur([[0, 120], [4, 100], [6, 150], [6, 101], [6, 148], [6, 99], [6, 151], [6, 102], [5, 125]]);
// Naik lurus: tidak ada support berkekuatan ≥ 2.
const D = jalur([[0, 100], [30, 400]]);
const SUPPLY = 1_000_000;

console.log("\n1. porsi DCA Jewawut 10/20/70 & normalisasi (tanpa level persen pengisi)");
{
  ok("3 level → 10/20/70", JSON.stringify(porsiDca(3)) === JSON.stringify([0.1, 0.2, 0.7]), porsiDca(3));
  ok("2 level → 30/70 (ASUMSI peneliti: bobot level yang tidak ada digabung ke level terdekat)", JSON.stringify(porsiDca(2)) === JSON.stringify([0.3, 0.7]), porsiDca(2));
  ok("1 level → 100 (ASUMSI peneliti)", JSON.stringify(porsiDca(1)) === JSON.stringify([1]), porsiDca(1));
  ok("0 / 4 level → [] (tidak sah)", porsiDca(0).length === 0 && porsiDca(4).length === 0);
  ok("jumlah porsi selalu 1", [1, 2, 3].every((n) => dekat(porsiDca(n).reduce((a, b) => a + b, 0), 1, 1e-12)));
}

console.log("\n2. level = batas atas zona SUPPORT (zonaSr), terdekat → terdalam; 3 / 2 / 1 / 0 zona");
{
  // 3 zona
  const h3 = hitungLevelSupport(A, 235, 235 * SUPPLY);
  const zs = zonaSr(A, A.length - 1);
  const harap3 = pilihSupport(zs, 235);
  ok("A @235: tiga zona support dipilih", h3.ok && h3.levelMc.length === 3, h3);
  if (h3.ok) {
    ok("level MC = batas ATAS zona × supply (MC ÷ harga)", h3.levelMc.every((m, i) => dekat(m, harap3[i]!.hi * SUPPLY)), { level: h3.levelMc, hi: harap3.map((z) => z.hi) });
    ok("level MENURUN ketat (terdekat → terdalam) & sah validasiLevelMc", validasiLevelMc(h3.levelMc).ok, h3.levelMc);
    ok("zona ≈150, ≈120, ≈100 (support nyata grafik)", dekat(h3.zona[0]!.hi, 155.56, 0.01) && dekat(h3.zona[1]!.hi, 121.56, 0.01) && dekat(h3.zona[2]!.hi, 101.99, 0.01), h3.zona.map((z) => z.hi));
    ok("porsi 10/20/70", JSON.stringify(h3.porsi) === JSON.stringify([0.1, 0.2, 0.7]), h3.porsi);
    ok("semua zona kekuatan ≥ 2 dan batas atas ≤ 97 % harga", h3.zona.every((z) => z.kekuatan >= 2 && z.hi <= 235 * 0.97));
    ok("BUKAN level persen lama (1× / 0,7× / 0,5× MC)", !dekat(h3.levelMc[0]!, 235 * SUPPLY, 1e-3) && !dekat(h3.levelMc[1]!, 0.7 * 235 * SUPPLY, 1e-3) && !dekat(h3.levelMc[2]!, 0.5 * 235 * SUPPLY, 1e-3), h3.levelMc);
  }
  // kedalaman maks 60 %: harga 260 → zona ≈100 (hi 102 < 104) tidak dipakai
  const hDalam = hitungLevelSupport(A, 260, 260 * SUPPLY);
  ok("A @260: support lebih dalam dari 60 % di bawah harga tidak dipakai", hDalam.ok && hDalam.zona.every((z) => z.hi >= 260 * 0.4) && !hDalam.zona.some((z) => dekat(z.hi, 101.99, 0.01)), hDalam.ok ? hDalam.zona.map((z) => z.hi) : hDalam);
  // 2 zona
  const h2 = hitungLevelSupport(C, 135, 135 * SUPPLY);
  ok("C @135: dua zona (≈120 flip, ≈100) → porsi 30/70", h2.ok && h2.levelMc.length === 2 && JSON.stringify(h2.porsi) === JSON.stringify([0.3, 0.7]) && dekat(h2.zona[0]!.hi, 123.62, 0.01) && dekat(h2.zona[1]!.hi, 103.0, 0.01), h2);
  ok("C @135: zona ≈120 adalah bekas resistance yang jadi support (flip)", h2.ok && h2.zona[0]!.flip === true);
  // 1 zona (≈120 terlalu dekat: batas atas 123,6 > 125 × 0,97)
  const h1 = hitungLevelSupport(C, 125, 125 * SUPPLY);
  ok("C @125: satu zona (≈100) → porsi 100 %", h1.ok && h1.levelMc.length === 1 && JSON.stringify(h1.porsi) === JSON.stringify([1]) && dekat(h1.levelMc[0]!, 103.0 * SUPPLY, 0.01), h1);
  ok("1 level sah validasiLevelMc & validasiPorsi", h1.ok && validasiLevelMc(h1.levelMc).ok && validasiPorsi(h1.porsi, 1).ok);
  // 0 zona
  const h0 = hitungLevelSupport(D, 410, 410 * SUPPLY);
  ok("D (naik lurus) @410: tanpa support → tanpa tangga + alasan", !h0.ok && /tidak ada zona support/.test(h0.alasan), h0);
  // lilin kurang
  const hK = hitungLevelSupport(A.slice(0, MIN_LILIN_SR - 1), 100, 100 * SUPPLY);
  ok(`lilin < ${MIN_LILIN_SR} → tanpa tangga (lilin kurang)`, !hK.ok && /lilin 4H tutup kurang/.test(hK.alasan), hK);
  const hH = hitungLevelSupport(A, 0, 1);
  ok("harga 0 → tanpa tangga", !hH.ok);
}

console.log("\n3. levelSupport (async, deps tiruan) — bebas look-ahead & lookback");
{
  const waktu = Date.UTC(2026, 8, 25, 13, 30, 0);
  const tutup = waktu - 30 * 60_000; // lilin terakhir tutup 30 mnt sebelum waktu
  const dasar = keCandle(C, tutup);
  let nLilin = 0, nHarga = 0;
  const argLilin: { v: { from: number; to: number } | null } = { v: null };
  const deps = (candles: Candle[], harga = 135): Partial<DepsLevelSr> => ({
    lilinSr: async (_c, _a, resolusi, from, to) => { nLilin++; argLilin.v = { from, to }; ok("resolusi diminta = tanggaLive.resolusiSr (4h)", resolusi === "4h"); return candles; },
    hargaMc: async () => { nHarga++; return { harga, mc: harga * SUPPLY }; },
  });
  const acuan = await levelSupport({ chain: "solana", ca: "CaUji1", waktuMs: waktu }, deps(dasar));
  ok("hasil = fungsi murni pada lilin yang sama", acuan.ok && JSON.stringify(acuan) === JSON.stringify(hitungLevelSupport(C, 135, 135 * SUPPLY)), acuan);
  ok(`rentang lilin diminta = waktu − lookbackLilinSr × lebar lilin (${getConfig().tanggaLive.lookbackLilinSr} × 4H)`, argLilin.v?.to === waktu && argLilin.v?.from === waktu - getConfig().tanggaLive.lookbackLilinSr * LILIN_4H_MS, argLilin.v);
  // lilin BELUM TUTUP (buka 1 jam lalu) dengan ekor ekstrem + lilin MASA DEPAN membentuk "support" baru → harus diabaikan
  const jalan: Candle = { ts: Math.floor((waktu - 3_600_000) / 1000), open: 125, high: 126, low: 60, close: 70, volume: 1 };
  const depan = keCandle(jalur([[0, 70], [3, 60], [3, 110], [3, 61], [3, 130]]), waktu + 20 * LILIN_4H_MS);
  const campur = [...dasar, jalan, ...depan].sort(() => 0.5 - Math.random()); // urutan acak dari API tidak berpengaruh
  const uji = await levelSupport({ chain: "solana", ca: "CaUji1", waktuMs: waktu }, deps(campur));
  ok("lilin belum tutup & lilin sesudah waktu DIABAIKAN (hasil identik)", JSON.stringify(uji) === JSON.stringify(acuan), { uji, acuan });
  ok("lilinTutup: hanya lilin dengan buka + 4 j ≤ waktu", lilinTutup(campur, waktu).length === C.length);
  ok("lilinTutup: lilin tepat tutup di waktu ikut, lilin yang tutup 1 dtk sesudahnya tidak (ts GMGN dalam detik)", lilinTutup(keCandle(C, waktu), waktu).length === C.length && lilinTutup(keCandle(C, waktu + 1000), waktu).length === C.length - 1);
  // lilin lebih tua dari lookback dibuang walau dikirim API
  const tua = keCandle(jalur([[0, 90], [3, 80], [3, 95], [3, 81], [3, 96]]), waktu - 40 * 86_400_000);
  const denganTua = await levelSupport({ chain: "solana", ca: "CaUji1", waktuMs: waktu }, deps([...tua, ...dasar]));
  ok("lilin lebih tua dari lookback dibuang", JSON.stringify(denganTua) === JSON.stringify(acuan), denganTua);
  // harga tak terbaca → tanpa tangga, lilin TIDAK diminta (hemat kuota)
  const n0 = nLilin;
  const tanpaHarga = await levelSupport({ chain: "solana", ca: "CaUji1", waktuMs: waktu }, { lilinSr: async () => { nLilin++; return dasar; }, hargaMc: async () => null });
  ok("harga/MC tak terbaca → tanpa tangga, lilin tidak diminta", !tanpaHarga.ok && /tak terbaca/.test(tanpaHarga.alasan) && nLilin === n0, tanpaHarga);
  const galat = await levelSupport({ chain: "solana", ca: "CaUji1", waktuMs: waktu }, { lilinSr: async () => { throw new Error("HTTP 500"); }, hargaMc: async () => ({ harga: 135, mc: 135 * SUPPLY }) });
  ok("lilin GMGN galat → tanpa tangga (tidak melempar)", !galat.ok && /lilin 4H GMGN gagal/.test(galat.alasan), galat);
  void nHarga;
}

console.log("\n4. resistanceJual — resistance di ATAS close 4H (sama dengan sim/backtest), di atas rata-rata × minX, terendah dulu");
{
  const zs = zonaSr(C, C.length - 1);
  const close = C[C.length - 1]!.c; // 125
  const flip = zs.find((z) => z.flip)!;
  ok("C: zona ≈120 = flip (bekas resistance jadi support) di BAWAH close 125", !!flip && flip.peran === "support" && flip.hi < close, flip);
  const r1 = resistanceJual(zs, close, 100, 1);
  ok("rata 100, close 125 → HANYA zona ≈150 (flip ≈120 di bawah harga TIDAK dijual)", r1.length === 1 && dekat(r1[0]!.lo, 146.49, 0.01) && !r1.some((z) => z.flip), r1.map((z) => z.lo));
  ok("sama persis dengan resistanceDiAtas(zona, close 4H, 2) di sim-sr-swing/bt-support-zona", JSON.stringify(r1) === JSON.stringify(resistanceDiAtas(zs, close, 2)));
  const r2 = resistanceJual(zs, close, 150, 1);
  ok("rata 150 → zona ≈150 (lo 146,5 < rata) tidak dipakai", r2.length === 0, r2.map((z) => z.lo));
  ok("tanpa lilin tutup (acuan null) → tidak ada zona jual", resistanceJual(zs, null, 100, 1).length === 0);
  // swing low BARU di atas rata-rata saat konsolidasi (di bawah harga) → support, bukan tempat jual
  const K = jalur([[0, 100], [6, 140], [4, 125], [4, 145], [4, 127], [4, 146]]);
  const zK = zonaSr(K, K.length - 1);
  const swingLow = zK.find((z) => z.nLow > 0 && z.lo > 110 && z.hi < K[K.length - 1]!.c);
  ok("konsolidasi: swing low baru ≈125 (di atas rata-rata 100, di bawah harga) ada di zonaSr", !!swingLow, zK.map((z) => [z.lo, z.hi, z.peran]));
  ok("swing low baru di bawah harga TIDAK dijual walau di atas rata-rata", !resistanceJual(zK, K[K.length - 1]!.c, 100, 1).some((z) => z.hi < K[K.length - 1]!.c), resistanceJual(zK, K[K.length - 1]!.c, 100, 1));
}

console.log("\n5. validasi 1–3 level & tangga paper 1–2 level");
{
  ok("1 level → ok", validasiLevelMc([5_000_000]).ok);
  ok("2 level menurun → ok", validasiLevelMc([5_000_000, 3_000_000]).ok);
  ok("2 level naik → ditolak", !validasiLevelMc([3_000_000, 5_000_000]).ok);
  ok("4 level → ditolak", !validasiLevelMc([4, 3, 2, 1]).ok);
  ok("0 level → ditolak", !validasiLevelMc([]).ok);
  ok("porsi 2 untuk 3 level → ditolak", !validasiPorsi([0.3, 0.7], 3).ok);
  const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
  const now = Date.UTC(2026, 8, 25, 12, 0, 0);
  ok("tambahTanggaKol 2 level → baris dengan terisi [null,null]", tambahTanggaKol({ sumber: "uji", chain: "solana", ca: "CaDua", simbol: "DUA", levelMc: [5_000_000, 3_000_000], porsi: [0.3, 0.7], mcAwal: 6_000_000, berlakuHari: 7, catatan: null, nowMs: now }));
  const r = d.prepare("SELECT * FROM tangga_kol WHERE ca = 'CaDua'").get() as BarisTanggaKol;
  ok("terisi disimpan sepanjang level", r.terisi === "[null,null]", r.terisi);
  ok("tambahTanggaKol porsi ≠ jumlah level → ditolak", !tambahTanggaKol({ sumber: "uji", chain: "solana", ca: "CaSalah", simbol: "X", levelMc: [5, 3], porsi: [0.1, 0.2, 0.7], mcAwal: 6, berlakuHari: 7, catatan: null, nowMs: now }));
  let st = bacaStateTangga(r);
  st = langkahTangga(st, 4_900_000, now + 60_000);
  ok("paper 2 level: level 1 terisi → sebagian", st.status === "sebagian" && st.terisi[0] !== null && st.terisi[1] === null, st);
  st = langkahTangga(st, 2_900_000, now + 120_000);
  ok("paper 2 level: level 2 terisi → penuh", st.status === "penuh", st);
  _pakaiDbUntukUji(null);
}

console.log("\n6. hook conviction \"UJI $20\" memakai level ZONA SUPPORT");
{
  const cfg = getConfig();
  const tlAwal = JSON.parse(JSON.stringify(cfg.tanggaLive)) as typeof cfg.tanggaLive;
  const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
  const waktu = Date.UTC(2026, 8, 25, 13, 30, 0);
  let nPanggil = 0;
  const notifs: string[] = [];
  _pakaiDepsTjUntukUji({ notify: (t) => notifs.push(t) }); // tangkap kartu 🪜 RENCANA (tanggaLive.aktif bawaan false → saklarTj aman tanpa jaringan)
  const deps = (l: LilinSr[], harga: number): Partial<DepsLevelSr> => ({
    lilinSr: async () => { nPanggil++; return keCandle(l, waktu - 60_000); },
    hargaMc: async () => { nPanggil++; return { harga, mc: harga * SUPPLY }; },
  });
  cfg.tanggaLive.dariConvictionChains = [];
  const mati = await buatTanggaConviction({ chain: "solana", ca: "CaKartu1", simbol: "KRT", catatan: "conviction-konfluensi", nowMs: waktu }, deps(A, 235));
  ok("chain tidak di dariConvictionChains → tanpa tangga, tanpa panggilan jaringan", !mati.ok && nPanggil === 0 && (d.prepare("SELECT COUNT(*) n FROM tangga_kol").get() as { n: number }).n === 0, mati);
  cfg.tanggaLive.dariConvictionChains = ["solana"];
  const r = await buatTanggaConviction({ chain: "solana", ca: "CaKartu1", simbol: "KRT", catatan: "conviction-konfluensi", nowMs: waktu }, deps(A, 235));
  const harap = hitungLevelSupport(A, 235, 235 * SUPPLY);
  const row = d.prepare("SELECT * FROM tangga_kol WHERE sumber = 'conviction' AND ca = 'CaKartu1'").get() as BarisTanggaKol | undefined;
  ok("kartu → baris tangga_kol sumber conviction", r.ok && !!row, r);
  ok("kartu 🪜 RENCANA terkirim (chain solana ada di tanggaLive.chains bawaan)", notifs.some((t) => /🪜 <b>RENCANA UJI \$20/.test(t) && /SUPPORT 4H/.test(t)), notifs.join(" | "));
  notifs.length = 0;
  if (row && harap.ok) {
    const lv = JSON.parse(row.level_mc) as number[];
    ok("level_mc = level zona support (fungsi levelSupport)", lv.length === 3 && lv.every((m, i) => dekat(m, harap.levelMc[i]!)), { lv, harap: harap.levelMc });
    ok("level_mc BUKAN [mc, 0,7mc, 0,5mc]", !(dekat(lv[1]!, 0.7 * 235 * SUPPLY, 1e-3) && dekat(lv[2]!, 0.5 * 235 * SUPPLY, 1e-3)), lv);
    ok("porsi 10/20/70, mc_awal = MC sekarang, berlaku 7 hari", row.porsi === "[0.1,0.2,0.7]" && row.mc_awal === 235 * SUPPLY && row.berlaku_sampai === waktu + 7 * 86_400_000, row);
    ok("catatan memuat alasan kartu + ringkasan support 4H", /conviction-konfluensi/.test(row.catatan ?? "") && /support 4H/.test(row.catatan ?? ""), row.catatan);
  }
  const n1 = nPanggil;
  const lagi = await buatTanggaConviction({ chain: "solana", ca: "CaKartu1", simbol: "KRT", catatan: "x", nowMs: waktu + 60_000 }, deps(A, 235));
  ok("kartu ulang saat tangga masih aktif → tidak dobel, tanpa panggilan jaringan", !lagi.ok && nPanggil === n1 && (d.prepare("SELECT COUNT(*) n FROM tangga_kol WHERE ca = 'CaKartu1'").get() as { n: number }).n === 1, lagi);
  const dua = await buatTanggaConviction({ chain: "solana", ca: "CaKartu2", simbol: "DUA", catatan: "x", nowMs: waktu }, deps(C, 135));
  const row2 = d.prepare("SELECT level_mc, porsi, terisi FROM tangga_kol WHERE ca = 'CaKartu2'").get() as { level_mc: string; porsi: string; terisi: string } | undefined;
  ok("dua zona → tangga 2 level, porsi 30/70", dua.ok && !!row2 && (JSON.parse(row2.level_mc) as number[]).length === 2 && row2.porsi === "[0.3,0.7]" && row2.terisi === "[null,null]", row2);
  const nol = await buatTanggaConviction({ chain: "solana", ca: "CaKartu3", simbol: "NOL", catatan: "x", nowMs: waktu }, deps(D, 410));
  ok("tanpa zona support → TIDAK ada tangga (tidak diisi level persen)", !nol.ok && /tidak ada zona support/.test(nol.alasan) && !d.prepare("SELECT 1 FROM tangga_kol WHERE ca = 'CaKartu3'").get(), nol);
  const lempar = await buatTanggaConviction({ chain: "solana", ca: "CaKartu4", simbol: "ERR", catatan: "x", nowMs: waktu }, { lilinSr: async () => { throw new Error("jaringan"); }, hargaMc: async () => ({ harga: 1, mc: 1e6 }) });
  ok("galat jaringan → tanpa tangga, tidak melempar", !lempar.ok && !d.prepare("SELECT 1 FROM tangga_kol WHERE ca = 'CaKartu4'").get(), lempar);
  // chain di luar tanggaLive.chains → tangga conviction tetap dibuat (dariConvictionChains terpisah dari tanggaLive.chains) tetapi TANPA kartu RENCANA
  cfg.tanggaLive.dariConvictionChains = ["bsc"]; cfg.tanggaLive.chains = ["robinhood", "solana"]; notifs.length = 0;
  const luarChain = await buatTanggaConviction({ chain: "bsc", ca: "CaKartu5", simbol: "LUAR", catatan: "x", nowMs: waktu }, deps(C, 135));
  ok("chain (bsc) di luar tanggaLive.chains → tangga tetap dibuat, kartu RENCANA TIDAK terkirim", luarChain.ok && notifs.length === 0, { luarChain, notifs });
  cfg.tanggaLive = tlAwal;
  _pakaiDepsTjUntukUji(null);
  _pakaiDbUntukUji(null);
}
void (null as unknown as Chain);

console.log("\n7. Resolusi 1H (25 Sep malam, perintah pemilik \"support pakai 1 jam saja\" — bawaan tanggaLive.resolusiSr)");
{
  const cfg = getConfig();
  const tlAwal = JSON.parse(JSON.stringify(cfg.tanggaLive)) as typeof cfg.tanggaLive;
  // fungsi murni: hitungLevelSupport tidak peduli spasi asli lilin, hanya label teks yang berubah menurut resolusi
  const h4h = hitungLevelSupport(C, 135, 135 * SUPPLY, "4h");
  const h1h = hitungLevelSupport(C, 135, 135 * SUPPLY, "1h");
  ok("resolusi 1h: level MC identik dengan 4h (fungsi murni pada lilin yang sama)", h4h.ok && h1h.ok && JSON.stringify(h1h.levelMc) === JSON.stringify(h4h.levelMc) && JSON.stringify(h1h.porsi) === JSON.stringify(h4h.porsi), { h4h, h1h });
  ok("resolusi 1h: label teks \"1H\" (tf & teks), 4h tetap \"4H\"", h1h.ok && h4h.ok && h1h.tf === "1H" && /support 1H/.test(h1h.teks) && h4h.tf === "4H" && /support 4H/.test(h4h.teks), { tf1h: h1h.ok ? h1h.tf : null, tf4h: h4h.ok ? h4h.tf : null });

  // levelSupport() end-to-end dengan lilin TIRUAN 1H (tutup = buka + 1 jam), resolusi dari config (bawaan "1h")
  cfg.tanggaLive.resolusiSr = "1h";
  const waktu = Date.UTC(2026, 8, 25, 18, 0, 0);
  const dasar1h = keCandle(C, waktu - 30 * 60_000, "1h"); // lilin terakhir (1H) tutup 30 mnt sebelum waktu
  let nLilin1h = 0;
  const argLilin1h: { v: { from: number; to: number } | null; resolusi: string | null } = { v: null, resolusi: null };
  const r1h = await levelSupport({ chain: "solana", ca: "CaUji1h", waktuMs: waktu }, {
    lilinSr: async (_c, _a, resolusi, from, to) => { nLilin1h++; argLilin1h.v = { from, to }; argLilin1h.resolusi = resolusi; return dasar1h; },
    hargaMc: async () => ({ harga: 135, mc: 135 * SUPPLY }),
  });
  ok("levelSupport (bawaan resolusiSr \"1h\"): resolusi diminta = \"1h\"", argLilin1h.resolusi === "1h", argLilin1h.resolusi);
  ok("levelSupport 1H: rentang lilin = waktu − lookbackLilinSr × 1 jam (bukan × 4 jam)", argLilin1h.v?.to === waktu && argLilin1h.v?.from === waktu - cfg.tanggaLive.lookbackLilinSr * resolusiMs("1h"), argLilin1h.v);
  ok("levelSupport 1H: hasil = fungsi murni pada lilin yang sama, tf \"1H\"", r1h.ok && r1h.tf === "1H" && JSON.stringify(r1h) === JSON.stringify(hitungLevelSupport(C, 135, 135 * SUPPLY, "1h")), r1h);

  // bebas look-ahead PADA RESOLUSI 1H: lilin buka 30 mnt lalu BELUM tutup (< 1 jam) → harus diabaikan, beda dengan 4H
  // di mana lilin yang sama (30 mnt) jelas belum tutup juga, tetapi di sini kita uji tepat pada batas resolusi 1H itu sendiri.
  const jalan1h: Candle = { ts: Math.floor((waktu - 30 * 60_000) / 1000), open: 125, high: 300, low: 10, close: 20, volume: 1 };
  const campur1h = [...dasar1h, jalan1h];
  const uji1h = await levelSupport({ chain: "solana", ca: "CaUji1h", waktuMs: waktu }, { lilinSr: async () => campur1h, hargaMc: async () => ({ harga: 135, mc: 135 * SUPPLY }) });
  ok("1H: lilin buka 30 mnt lalu (belum tutup pada resolusi 1H) DIABAIKAN → hasil identik", JSON.stringify(uji1h) === JSON.stringify(r1h), { uji1h, r1h });
  // lilin buka TEPAT 1 jam lalu SUDAH tutup di resolusi 1H, tetapi BELUM tutup di resolusi 4H (beda nyata dari resolusi lama)
  const tutup1h: Candle = { ...jalan1h, ts: Math.floor((waktu - 60 * 60_000) / 1000) };
  ok("lilinTutup: lilin buka tepat 1 jam lalu SUDAH tutup di resolusi 1H, MASIH terbuka di resolusi 4H", lilinTutup([tutup1h], waktu, -Infinity, resolusiMs("1h")).length === 1 && lilinTutup([tutup1h], waktu, -Infinity, resolusiMs("4h")).length === 0);

  cfg.tanggaLive = tlAwal;
  void nLilin1h;
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
