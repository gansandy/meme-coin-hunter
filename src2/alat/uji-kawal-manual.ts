// UJI SINTETIS PENGAWAL POSISI MANUAL (17 Sep 2026) — TANPA jaringan, TANPA DB.
//   npx tsx src2/alat/uji-kawal-manual.ts
//
// Yang diuji adalah PERILAKU kontrak data (review Astra `astra/usulan/20260917-2241-review-argus-absorpsi.md`
// butir 1–6 + `astra/jawaban/20260917-2230-arus-bin-argus.md` §1/§5), bukan rumus yang mengulang dirinya:
//   A. Swap v3: nominal dari KAKI USDC, arah dari tandanya, log bukan-swap ditolak, dan nilai TIDAK berubah
//      ketika harga sekarang berubah (tidak ada parameter harga sama sekali).
//   B. Coverage: lubang RPC pada satu rentang blok → bin UNKNOWN, dan pemicu/vonis tidak terbit.
//   C. Identitas: router tidak dihitung sebagai wallet; union lintas bin (1 pembeli di 3 bin = 1, bukan 3).
//   D. Bin UTC tetap: dua pemindaian pada detik berbeda di bin yang sama memberi batas identik.
//   E. Baseline & SELL_DECAY (ambang beku), jual besar = P90 baseline (bukan $1k tetap).
//   F. Fase ABSORPTION_CANDIDATE / BASE_DIP / RECLAIM + label konfirmasi terlambat.
//   G. Aturan pengawal: SL dua bacaan BLOK BERBEDA, volume BELI (bukan total), jual ≥$5k = peringatan,
//      exit bin, resistance $20 jt, lantai impas, TP dari zona beku, ratchet stop (tidak pernah melebar).
import {
  agregatBin, bacaSwapV3, batasBin, cakupanBlok, evaluasiExitBin, evaluasiKawal, faseAbsorpsi, gabungRentang,
  hitungBaseline, opsiBaku, saranResistance, sellDecay, statusAwal, unionIdentitas,
  type BacaanKawal, type Baseline, type Bin15Harga, type BinArus, type LogMentah, type SwapBaris,
} from "../belajar/kawalManual.js";
import { deteksiResistance } from "../keputusan/support.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

const MASUK = 0.01535;
const ZONA_LO = 0.014557, ZONA_HI = 0.015717;
const O = opsiBaku(ZONA_LO);
const T0 = 1_789_600_000_000; // ms, kelipatan 15 menit untuk kerapian bin

const bacaan = (x: Partial<BacaanKawal> & { kini: number; harga: number }): BacaanKawal => ({
  blokHarga: null, beliBin: null, holder: null, jualPeringatan: null, cakupanOk: true, ...x,
});

const pad = (n: bigint) => {
  const v = n < 0n ? (1n << 256n) + n : n;
  return v.toString(16).padStart(64, "0");
};
const logSwap = (usdc: bigint, token: bigint, blok: number, li: number, sender: string, recipient: string): LogMentah => ({
  topics: ["0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67", "0x".padEnd(26, "0") + sender.slice(2), "0x".padEnd(26, "0") + recipient.slice(2)],
  data: "0x" + pad(usdc) + pad(token) + pad(123n) + pad(456n) + pad(7n),
  blockNumber: "0x" + blok.toString(16), transactionHash: "0xtx" + li, logIndex: "0x" + li.toString(16),
});
const W = (n: number) => "0x" + String(n).padStart(40, "0");

// ── A. Swap v3: USD dari kaki USDC ───────────────────────────────────────────────────────────────────────
console.log("A. Swap v3 (kaki USDC):");
{
  // USDC = token0 (6 desimal). amount0 > 0 → pool menerima USDC → BELI.
  const beli = bacaSwapV3(logSwap(1_500_000_000n, -90_000n * 10n ** 18n, 100, 3, W(1), W(2)), true, 6);
  cek("beli terbaca dari amount0 positif", beli?.beli === true, JSON.stringify(beli));
  cek("nominal = $1.500 dari kaki USDC (6 desimal)", Math.round(beli?.usd ?? 0) === 1500, String(beli?.usd));
  cek("wallet beli = recipient", beli?.wallet === W(2));
  cek("txHash & logIndex disimpan", beli?.tx === "0xtx3" && beli?.logIndex === 3);

  const jual = bacaSwapV3(logSwap(-114_255_570n, 6_937n * 10n ** 18n, 101, 4, W(3), W(4)), true, 6);
  cek("jual terbaca dari amount0 negatif", jual?.beli === false);
  cek("nominal jual $114,26 (tanda dibuang)", Math.abs((jual?.usd ?? 0) - 114.25557) < 1e-6, String(jual?.usd));
  cek("wallet jual = sender", jual?.wallet === W(3));

  // USDC sebagai token1
  const beli1 = bacaSwapV3(logSwap(-5n * 10n ** 18n, 2_000_000n, 102, 1, W(5), W(6)), false, 6);
  cek("sisi USDC mengikuti meta pool (token1)", beli1?.beli === true && Math.round(beli1.usd) === 2);

  // log bukan Swap v3 (mis. Mint/Burn LP yang datanya lebih pendek) ditolak
  const lp: LogMentah = { topics: ["0x0"], data: "0x" + pad(10n) + pad(20n), blockNumber: "0x1", logIndex: "0x0" };
  cek("log LP/pendek ditolak (tidak jadi beli/jual)", bacaSwapV3(lp, true, 6) === null);
  cek("swap dengan kaki USDC nol ditolak", bacaSwapV3(logSwap(0n, 5n, 1, 0, W(1), W(2)), true, 6) === null);
  // NOMINAL TIDAK BERGANTUNG HARGA SEKARANG: fungsi tidak punya parameter harga sama sekali
  cek("bacaSwapV3 tidak menerima harga (nominal tidak bisa bergeser karena harga kini)", bacaSwapV3.length === 3);
}

// ── B. Coverage / lubang RPC ─────────────────────────────────────────────────────────────────────────────
console.log("B. Coverage & UNKNOWN:");
{
  cek("rentang bersambung digabung", JSON.stringify(gabungRentang([[1, 5], [6, 9], [20, 25]])) === JSON.stringify([[1, 9], [20, 25]]));
  cek("rentang tumpang tindih digabung", JSON.stringify(gabungRentang([[1, 10], [5, 7]])) === JSON.stringify([[1, 10]]));
  cek("cakupan penuh = 1", cakupanBlok([[100, 200]], 100, 200) === 1);
  cek("lubang di tengah < 1", Math.abs(cakupanBlok([[100, 149], [151, 200]], 100, 200) - 100 / 101) < 1e-9);
  cek("tanpa rentang = 0", cakupanBlok([], 100, 200) === 0);

  const rows: SwapBaris[] = [{ blok: 100, logIndex: 0, tx: "a", usd: 900, beli: false, wallet: W(7), pengirim: W(7) }];
  const penuh = agregatBin(rows, T0, T0 + 900_000, 100, 200, new Set(), 500, 1);
  const bolong = agregatBin(rows, T0, T0 + 900_000, 100, 200, new Set(), 500, 0.8);
  cek("cakupan penuh → status ok", penuh.status === "ok");
  cek("cakupan 80 % → status unknown", bolong.status === "unknown");
  // pemicu exit TIDAK terbit dari bin unknown (gap jual → unknown, bukan "penjual mengering")
  const base: Baseline = { median: 1000, nSwap: 50, p90Jual: 500, ok: true, alasan: "uji" };
  const duaUnknown = [bolong, { ...bolong }];
  cek("bin unknown tidak memicu exit netto", evaluasiExitBin([], duaUnknown, [], base, O).length === 0);
  cek("saranResistance pada bin unknown = UNKNOWN", saranResistance([], [bolong], [], ZONA_HI, base).saran === "UNKNOWN");
  cek("SELL_DECAY pada bin unknown = UNKNOWN (null)", sellDecay(duaUnknown, base, O) === null);
}

// ── C. Identitas: router & union ─────────────────────────────────────────────────────────────────────────
console.log("C. Identitas (router & union):");
{
  const router = new Set([W(99)]);
  const rows: SwapBaris[] = [
    { blok: 1, logIndex: 0, tx: "a", usd: 1000, beli: true, wallet: W(99), pengirim: W(99) }, // router
    { blok: 1, logIndex: 1, tx: "b", usd: 500, beli: true, wallet: W(1), pengirim: W(1) },
    { blok: 2, logIndex: 0, tx: "c", usd: 700, beli: false, wallet: W(2), pengirim: W(2) },
  ];
  const b = agregatBin(rows, T0, T0 + 300_000, 1, 3, router, 600, 1);
  cek("router tidak dihitung sebagai pembeli", b.pembeli === 1, `${b.pembeli}`);
  cek("swap router tetap dihitung nominalnya", Math.round(b.beliUsd) === 1500);
  cek("router dilaporkan sebagai identitas tak tervalidasi", b.takTervalidasi === 1);
  cek("jual besar dihitung dari ambang yang diberikan", b.jualBesar === 1 && Math.round(b.jualBesarUsd) === 700);

  // union lintas bin: satu pembeli muncul di 3 bin vs 2 penjual berbeda di 1 bin → 1 vs 2 (BUKAN 3 vs 2)
  const tiga: SwapBaris[] = [
    { blok: 1, logIndex: 0, tx: "a", usd: 10, beli: true, wallet: W(5), pengirim: W(5) },
    { blok: 2, logIndex: 0, tx: "b", usd: 10, beli: true, wallet: W(5), pengirim: W(5) },
    { blok: 3, logIndex: 0, tx: "c", usd: 10, beli: true, wallet: W(5), pengirim: W(5) },
    { blok: 3, logIndex: 1, tx: "d", usd: 10, beli: false, wallet: W(6), pengirim: W(6) },
    { blok: 3, logIndex: 2, tx: "e", usd: 10, beli: false, wallet: W(7), pengirim: W(7) },
  ];
  const u = unionIdentitas(tiga, new Set());
  cek("1 pembeli di 3 bin tetap 1 identitas", u.pembeli === 1, `${u.pembeli}`);
  cek("2 penjual berbeda tetap 2", u.penjual === 2);
  cek("union TIDAK menghasilkan 3 vs 2", !(u.pembeli === 3 && u.penjual === 2));
}

// ── D. Bin UTC tetap ─────────────────────────────────────────────────────────────────────────────────────
console.log("D. Bin UTC tetap:");
{
  const kini1 = T0 + 15 * 60_000 + 10_000;   // 10 dtk setelah batas
  const kini2 = T0 + 15 * 60_000 + 260_000;  // 4 mnt 20 dtk setelah batas (bin yang sama)
  const a = batasBin(kini1, 15, 4), b = batasBin(kini2, 15, 4);
  cek("dua pemindaian di bin yang sama → batas identik", JSON.stringify(a) === JSON.stringify(b), JSON.stringify([a[3], b[3]]));
  cek("batas selalu kelipatan 15 menit UTC", a.every((x) => x.mulai % 900_000 === 0 && x.akhir % 900_000 === 0));
  cek("bin berjalan TIDAK ikut (hanya yang tertutup)", a[a.length - 1]!.akhir <= kini1);
  cek("bin tidak tumpang tindih & bersambung", a.every((x, i) => i === 0 || x.mulai === a[i - 1]!.akhir));
  const c = batasBin(kini1 + 15 * 60_000, 15, 4);
  cek("bin berikutnya menggeser jendela tepat satu bin", c[0]!.mulai === a[0]!.mulai + 900_000);
  const lima = batasBin(kini1, 5, 6);
  cek("bin 5 menit juga terkunci ke kisi UTC", lima.every((x) => x.mulai % 300_000 === 0) && lima.length === 6);
}

// ── E. Baseline, SELL_DECAY, jual besar P90 ──────────────────────────────────────────────────────────────
console.log("E. Baseline & SELL_DECAY:");
{
  const bin = (jual: number, beli: number, nSwap: number, jualWallet: Array<[string, number]> = []): BinArus => ({
    mulai: 0, akhir: 0, blokMulai: 0, blokAkhir: 0, beliUsd: beli, jualUsd: jual, netto: beli - jual,
    nSwap, pembeli: 5, penjual: jualWallet.length, takTervalidasi: 0, jualBesar: 0, jualBesarUsd: 0,
    jualWallet, cakupan: 1, status: "ok",
  });
  const dasar = Array.from({ length: 8 }, (_, i) => bin(2_000 + i * 100, 2_000, 10, [[W(i + 1), 1_500 + i * 50], [W(50 + i), 300]]));
  const b1 = hitungBaseline([...dasar, bin(400, 3_000, 8), bin(300, 3_000, 8)], O);
  cek("baseline sah dari 8 bin sebelum dua bin terbaru", b1.ok, b1.alasan);
  cek("median baseline = 2.300 (kuantil bawah, deterministik)", Math.abs(b1.median - 2300) < 1, String(b1.median));
  cek("P90 jual per wallet dihitung dari baseline", b1.p90Jual > 1_500, String(b1.p90Jual));
  cek("baseline TIDAK memakai dua bin terbaru", b1.median > 400);

  const tipis = hitungBaseline([bin(100, 100, 2), bin(100, 100, 2), bin(0, 0, 0), bin(0, 0, 0)], O);
  cek("baseline < 30 swap → tidak sah (UNKNOWN)", !tipis.ok, tipis.alasan);
  cek("SELL_DECAY tanpa baseline sah = null", sellDecay([bin(10, 10, 1), bin(10, 10, 1)], tipis, O) === null);

  cek("SELL_DECAY ya: dua bin ≤ 50 % median", sellDecay([...dasar, bin(400, 3_000, 8), bin(300, 3_000, 8)], b1, O) === true);
  cek("SELL_DECAY tidak: satu bin masih di atas 50 %", sellDecay([...dasar, bin(400, 3_000, 8), bin(2_000, 3_000, 8)], b1, O) === false);

  // jual besar = P90 baseline, BUKAN $1k tetap
  const rows: SwapBaris[] = [
    { blok: 1, logIndex: 0, tx: "a", usd: 1_200, beli: false, wallet: W(11), pengirim: W(11) },
    { blok: 1, logIndex: 1, tx: "b", usd: 1_900, beli: false, wallet: W(12), pengirim: W(12) },
  ];
  const dgP90 = agregatBin(rows, 0, 0, 1, 2, new Set(), b1.p90Jual, 1);
  const dg1k = agregatBin(rows, 0, 0, 1, 2, new Set(), 1_000, 1);
  cek("ambang P90 lebih ketat daripada $1k tetap", dgP90.jualBesar < dg1k.jualBesar, `${dgP90.jualBesar} vs ${dg1k.jualBesar}`);
}

// ── F. Fase ──────────────────────────────────────────────────────────────────────────────────────────────
console.log("F. Fase absorpsi:");
{
  const bin = (jual: number, beli: number, pembeli = 5, status: BinArus["status"] = "ok"): BinArus => ({
    mulai: 0, akhir: 0, blokMulai: 0, blokAkhir: 0, beliUsd: beli, jualUsd: jual, netto: beli - jual,
    nSwap: 12, pembeli, penjual: 3, takTervalidasi: 0, jualBesar: 0, jualBesarUsd: 0, jualWallet: [], cakupan: 1, status,
  });
  const hrg = (close: number, low = close * 0.99, high = close * 1.01): Bin15Harga => ({ mulai: 0, high, low, close });
  const base: Baseline = { median: 2_000, nSwap: 80, p90Jual: 900, ok: true, alasan: "uji" };
  const dasar = Array.from({ length: 8 }, () => bin(2_000, 2_100));

  const kandidat = faseAbsorpsi([...dasar, bin(1_800, 1_200)], [hrg(0.0150)], base, false, 0.0150, ZONA_LO, ZONA_HI, O);
  cek("harga di zona & sell belum mengering → ABSORPTION_CANDIDATE", kandidat.fase === "ABSORPTION_CANDIDATE", JSON.stringify(kandidat));
  cek("netto negatif diperbolehkan pada fase kandidat", kandidat.detail.includes("boleh"));

  const dip = faseAbsorpsi([...dasar, bin(800, 1_500), bin(700, 1_600)], [hrg(0.0151)], base, true, 0.0151, ZONA_LO, ZONA_HI, O);
  cek("sell mengering + ada pembelian → BASE_DIP", dip.fase === "BASE_DIP", JSON.stringify(dip));

  const reclaim = faseAbsorpsi([...dasar, bin(500, 9_000)], [hrg(0.0150, 0.0148), hrg(0.0162)], base, true, 0.0162, ZONA_LO, ZONA_HI, O);
  cek("tutup di atas atap zona + retest + beli > median → RECLAIM", reclaim.fase === "RECLAIM", JSON.stringify(reclaim));

  const tembus = faseAbsorpsi([...dasar, bin(5_000, 500)], [hrg(0.0140)], base, false, 0.0140, ZONA_LO, ZONA_HI, O);
  cek("harga di bawah invalidasi → TIDAK", tembus.fase === "TIDAK");

  const unknown = faseAbsorpsi([...dasar, bin(100, 100, 5, "unknown")], [hrg(0.0150)], base, null, 0.0150, ZONA_LO, ZONA_HI, O);
  cek("bin terakhir unknown → fase UNKNOWN (bukan BELUM/YA)", unknown.fase === "UNKNOWN");
  const tanpaBaseline = faseAbsorpsi([bin(100, 100)], [hrg(0.0150)], { median: 0, nSwap: 3, p90Jual: 0, ok: false, alasan: "tipis" }, null, 0.0150, ZONA_LO, ZONA_HI, O);
  cek("baseline tipis → UNKNOWN", tanpaBaseline.fase === "UNKNOWN");

  const telat = faseAbsorpsi([...dasar, bin(300, 3_000), bin(300, 3_000), bin(300, 3_000)], [hrg(0.0162)], base, true, 0.0162, ZONA_LO, ZONA_HI, O);
  cek("3 bin positif + di atas zona ditandai konfirmasi terlambat", telat.konfirmasiTerlambat === true);
}

// ── G. Aturan pengawal ───────────────────────────────────────────────────────────────────────────────────
console.log("G1. SL dua bacaan BLOK BERBEDA:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: 0.0141, blokHarga: 1000 }), O);
  cek("bacaan pertama belum mengirim kartu", !r.kartu.some((k) => k.jenis === "sl"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 20_000, harga: 0.0141, blokHarga: 1000 }), O);
  cek("bacaan kedua dari BLOK SAMA tidak dihitung (cache basi)", !r.kartu.some((k) => k.jenis === "sl"), JSON.stringify(r.st.blokBawah));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 40_000, harga: 0.0140, blokHarga: 1001 }), O);
  cek("bacaan kedua dari blok BERBEDA → kartu SL", r.kartu.some((k) => k.jenis === "sl"));
  cek("posisi ditandai keluar", r.st.keluar);
  cek("alasan menyebut stop tidak dilebarkan", r.kartu.some((k) => /tidak dilebarkan/i.test(k.alasan.toLowerCase()) || /TIDAK dilebarkan/.test(k.alasan)));
  const pulih = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: 0.0141, blokHarga: 10 }), O);
  const pulih2 = evaluasiKawal(pulih.st, bacaan({ kini: T0 + 30_000, harga: 0.0150, blokHarga: 11 }), O);
  cek("harga pulih me-reset hitungan blok", pulih2.st.blokBawah.length === 0 && pulih2.st.bawahBerturut === 0);
}

console.log("G2. Volume BELI (bukan total):");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK * 1.25, beliBin: { bin: 1, beli: 20_000, harga: MASUK * 1.25 } }), O);
  cek("puncak beli tercatat & +20 % menyala", r.st.puncakBeli === 20_000 && r.st.pernahNaik20);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 300_000, harga: MASUK * 1.24, beliBin: { bin: 2, beli: 9_000, harga: 0 } }), O);
  cek("satu bin sepi belum cukup", !r.kartu.some((k) => k.jenis === "volume"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 600_000, harga: MASUK * 1.23, beliBin: { bin: 3, beli: 8_000, harga: 0 } }), O);
  const kv = r.kartu.find((k) => k.jenis === "volume");
  cek("dua bin beli kering → kartu", !!kv);
  cek("harga masih dekat puncak → dilabeli konsolidasi, bukan exit", (kv?.judul ?? "").includes("harga bertahan") && /konsolidasi/.test(kv?.alasan ?? ""));
  // harga ikut jatuh → exit tegas
  let q = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK * 1.4, beliBin: { bin: 1, beli: 20_000, harga: 0 } }), O);
  q = evaluasiKawal(q.st, bacaan({ kini: T0 + 300_000, harga: MASUK * 1.1, beliBin: { bin: 2, beli: 5_000, harga: 0 } }), O);
  q = evaluasiKawal(q.st, bacaan({ kini: T0 + 600_000, harga: MASUK * 1.05, beliBin: { bin: 3, beli: 4_000, harga: 0 } }), O);
  cek("harga jatuh dari puncak → AMBIL UNTUNG", q.kartu.some((k) => k.jenis === "volume" && k.judul.includes("AMBIL UNTUNG")));
  const sama = evaluasiKawal(r.st, bacaan({ kini: T0 + 630_000, harga: MASUK, beliBin: { bin: 3, beli: 8_000, harga: 0 } }), O);
  cek("bin yang sama tidak dihitung dua kali", sama.st.volTurunBerturut === r.st.volTurunBerturut);
}

console.log("G3. Jual besar = peringatan, bukan exit:");
{
  const r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({
    kini: T0, harga: MASUK, jualPeringatan: { usd: 7_200, wallet: "0x1234…abcd", respons: "Respons harga: low TIDAK turun (jual terserap)." },
  }), O);
  cek("jual $7,2k → kartu peringatan", r.kartu.some((k) => k.jenis === "distribusi" && k.judul.includes("PERINGATAN")));
  cek("peringatan TIDAK menutup posisi", !r.st.keluar);
  cek("respons harga ikut dilaporkan", r.kartu.some((k) => k.alasan.includes("terserap")));
  const kecil = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, jualPeringatan: { usd: 4_900, wallet: null, respons: "x" } }), O);
  cek("di bawah $5k tidak berbunyi", !kecil.kartu.some((k) => k.jenis === "distribusi"));
}

console.log("G4. Exit dari bin:");
{
  const bin = (netto: number, jualBesar: number, pembeli = 20, penjual = 4, status: BinArus["status"] = "ok"): BinArus => ({
    mulai: 0, akhir: 0, blokMulai: 0, blokAkhir: 0, beliUsd: Math.max(netto, 0) + 5_000, jualUsd: Math.max(-netto, 0) + 5_000,
    netto, nSwap: 20, pembeli, penjual, takTervalidasi: 0, jualBesar, jualBesarUsd: jualBesar * 1_000, jualWallet: [], cakupan: 1, status,
  });
  const hrg = (high: number, low: number, close: number): Bin15Harga => ({ mulai: 0, high, low, close });
  const base: Baseline = { median: 2_000, nSwap: 60, p90Jual: 900, ok: true, alasan: "uji" };
  const sehat5 = [bin(600, 0)], sehat15 = [bin(1_500, 1), bin(2_000, 0)];
  const naik = [hrg(0.016, 0.015, 0.0158), hrg(0.0165, 0.0155, 0.0163)];
  cek("arus sehat → tidak ada pemicu", evaluasiExitBin(sehat5, sehat15, naik, base, O).length === 0);

  const a = evaluasiExitBin(sehat5, [bin(-1_200, 2), bin(-2_500, 2)], naik, base, O);
  cek("(a) dua bin 15 mnt netto negatif → pemicu separuh", a.some((t) => t.jenis === "binNetto" && t.porsi === "separuh"));
  const b = evaluasiExitBin(sehat5, [bin(1_000, 0), bin(-800, 5)], naik, base, O);
  cek("(b) 5 wallet ≥P90 saat netto negatif → pemicu", b.some((t) => t.jenis === "binJual"));
  cek("(b) alasan menyebut P90 & bagian dari total sell", b.find((t) => t.jenis === "binJual")?.alasan.includes("P90") === true);
  const bTanpaBaseline = evaluasiExitBin(sehat5, [bin(1_000, 0), bin(-800, 5)], naik, { median: 0, nSwap: 2, p90Jual: 0, ok: false, alasan: "tipis" }, O);
  cek("(b) tanpa baseline sah tidak berbunyi", !bTanpaBaseline.some((t) => t.jenis === "binJual"));
  const c = evaluasiExitBin(sehat5, [bin(1_000, 0), bin(200, 1, 8, 5)], naik, base, O);
  cek("(c) rasio 1,6× < 3× → pemicu", c.some((t) => t.jenis === "binRasio"));
  const d = evaluasiExitBin(sehat5, sehat15, [hrg(0.0165, 0.0155, 0.0160), hrg(0.0162, 0.0150, 0.0152)], base, O);
  cek("(d) lower high + lower low → jual semua", d.some((t) => t.jenis === "struktur" && t.porsi === "semua"));
  const dHigh = evaluasiExitBin(sehat5, sehat15, [hrg(0.0165, 0.0155, 0.0160), hrg(0.0170, 0.0150, 0.0152)], base, O);
  cek("(d) high baru membatalkan struktur patah", !dHigh.some((t) => t.jenis === "struktur"));

  // kartu & porsi
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK * 1.1, exitBin: a }), O);
  cek("pemicu separuh → kartu dengan saran 50 % + ratchet", r.kartu.some((k) => /jual 50 %/.test(k.alasan) && /ratchet/.test(k.alasan)));
  cek("pemicu separuh tidak menutup posisi", !r.st.keluar);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 20 * 60_000, harga: MASUK * 1.05, exitBin: d }), O);
  cek("pemicu struktur → JUAL SEMUA & posisi ditutup", r.kartu.some((k) => /JUAL SEMUA/.test(k.alasan)) && r.st.keluar);
}

console.log("G5. TP zona beku & ratchet stop:");
{
  const tp = { tp1: 0.0180, tp2: 0.0205 };
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: 0.0181, tp }), O);
  cek("harga ≥ TP1 zona → kartu TP1", r.kartu.some((k) => k.jenis === "tp1"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 20 * 60_000, harga: 0.0182, tp }), O);
  cek("TP1 tidak berulang", !r.kartu.some((k) => k.jenis === "tp1"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 40 * 60_000, harga: 0.0206, tp, ratchet: { low: 0.0190, naik: true } }), O);
  cek("harga ≥ TP2 → kartu TP2", r.kartu.some((k) => k.jenis === "tp2"));
  cek("ratchet stop naik ke higher-low", r.st.ratchetStop === 0.0190);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60 * 60_000, harga: 0.0200, tp, ratchet: { low: 0.0170, naik: false } }), O);
  cek("lower low TIDAK menurunkan stop (ratchet tidak melebar)", r.st.ratchetStop === 0.0190);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 80 * 60_000, harga: 0.0185, tp }), O);
  cek("harga di bawah ratchet stop → kartu & keluar", r.kartu.some((k) => k.jenis === "ratchet") && r.st.keluar);
  const tanpaTp1 = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, ratchet: { low: 0.0150, naik: true } }), O);
  cek("ratchet belum aktif sebelum TP1", tanpaTp1.st.ratchetStop === null);
}

console.log("G6. Resistance $20 jt & lantai impas:");
{
  const bin = (netto: number, jualBesar: number, pembeli: number, penjual: number): BinArus => ({
    mulai: 0, akhir: 0, blokMulai: 0, blokAkhir: 0, beliUsd: Math.max(netto, 0) + 3_000, jualUsd: Math.max(-netto, 0) + 3_000,
    netto, nSwap: 15, pembeli, penjual, takTervalidasi: 0, jualBesar, jualBesarUsd: jualBesar * 1_200, jualWallet: [], cakupan: 1, status: "ok",
  });
  const hrg = (close: number): Bin15Harga => ({ mulai: 0, high: close * 1.01, low: close * 0.99, close });
  const base: Baseline = { median: 2_000, nSwap: 60, p90Jual: 900, ok: true, alasan: "uji" };
  const tolak = saranResistance([bin(-500, 3, 10, 10)], [bin(2_000, 0, 30, 3), bin(-3_000, 4, 9, 9)], [hrg(0.0198)], 0.0205, base);
  cek("zona menolak → JUAL SEMUA", tolak.saran === "SEMUA", JSON.stringify(tolak));
  const tembus = saranResistance([bin(800, 0, 10, 2)], [bin(2_000, 0, 20, 3), bin(3_000, 1, 25, 3)], [hrg(0.0208), hrg(0.0210)], 0.0205, base);
  cek("zona ditembus → JUAL SEPARUH", tembus.saran === "SEPARUH", JSON.stringify(tembus));
  const abu = saranResistance([bin(100, 1, 5, 4)], [bin(500, 2, 12, 5), bin(-200, 2, 10, 6)], [hrg(0.0199)], 0.0205, base);
  cek("belum tegas → TAHAN", abu.saran === "TAHAN");

  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: 0.0198, resist: tolak }), O);
  cek("harga di zona → kartu RESISTANCE dengan saran jual semua", r.kartu.some((k) => k.jenis === "resist" && /JUAL SEMUA/.test(k.alasan)));
  cek("zona ditandai pernah tersentuh", r.st.sentuhResist === true);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 5 * 60_000, harga: 0.0199, resist: tolak }), O);
  cek("jeda 10 menit ditegakkan", !r.kartu.some((k) => k.jenis === "resist"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 11 * 60_000, harga: 0.0199, resist: tolak }), O);
  cek("sesudah 10 menit kartu boleh berulang", r.kartu.some((k) => k.jenis === "resist"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 40 * 60_000, harga: 0.0156 }), O);
  cek("kembali di bawah masuk +3 % → LANTAI IMPAS & keluar", r.kartu.some((k) => k.jenis === "lantai") && r.st.keluar);
  const belum = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: 0.0150 }), O);
  cek("belum menyentuh zona → tidak ada lantai impas", !belum.kartu.some((k) => k.jenis === "lantai"));
}

console.log("H. Resistance dari support.ts dibalik:");
{
  const pola = [
    0.0160, 0.0165, 0.0172, 0.0180, 0.0190, 0.0199, 0.0201, 0.0192, 0.0181, 0.0170, 0.0163, 0.0158,
    0.0162, 0.0171, 0.0182, 0.0193, 0.0200, 0.0198, 0.0189, 0.0177, 0.0168, 0.0161, 0.0166, 0.0174,
    0.0181, 0.0185,
  ];
  const bar = pola.map((h, i) => ({ ts: T0 + i * 300_000, harga: h, vol: 5_000 }));
  const h = deteksiResistance(bar, [], T0 + pola.length * 300_000);
  cek("harga dipetakan kembali ke harga nyata", Math.abs((h.harga ?? 0) - 0.0185) < 1e-9, String(h.harga));
  cek("ada zona DI ATAS harga (resistance)", h.zona.some((z) => z.lo > 0.0185), JSON.stringify(h.zona.map((z) => [z.lo.toFixed(5), z.hi.toFixed(5)])));
  cek("zona menutupi area penolakan ±$0,0200", h.zona.some((z) => z.lo <= 0.0201 && z.hi >= 0.0198));
  cek("lo < hi setelah pemetaan balik", h.zona.every((z) => z.lo < z.hi));
  cek("bar kosong tidak melempar", deteksiResistance([], [], T0).zona.length === 0);
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA GAGAL"}: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
