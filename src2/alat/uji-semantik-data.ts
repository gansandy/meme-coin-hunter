// UJI SEMANTIK DATA (17 Sep 2026) — kontrak data, bukan aritmetika helper.
// Permintaan Astra §5.1 (`astra/usulan/20260917-pdf-fidelity-profit.md`): "Dahulukan validasi semantik data:
// swap≠transfer, missing≠zero, wallet unknown≠nonbot, holder count≠quality flow, rolling vol≠volume interval.
// Tes kegagalan nyata pada tiap kontrak data, bukan sekadar tes aritmetika helper."
//
// Tiap blok di bawah membangun DATA yang akan LOLOS bila kontraknya dilanggar, lalu menuntut kode menolaknya.
//   npx tsx src2/alat/uji-semantik-data.ts
import { binTertutup, unionWallet, type BarisArus } from "../belajar/arusBin.js";   // adaptor bentuk lama (SW/absorpsi)
import {
  adaTumpangTindih, hanyaSwap, kelompokkanKeBin, kisiBinUtc, responsJual, ringkasBin, saringTumpangTindih, type BarisLedger,
} from "../keputusan/arusBin.js";                                                  // kontrak tunggal
import { nilaiSW, nilaiSafetySW, type Deret, type ParamSW } from "../belajar/secondWave.js";
import { deteksiSupport, KELUARGA, type BarHarga } from "../keputusan/support.js";
import type { TokenRow } from "../db/repos.js";

const T0 = Date.UTC(2026, 8, 17, 0, 0, 0);
const BIN = 5 * 60e3;

let ok = 0, gagal = 0;
const cek = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}${detail ? ` — ${detail}` : ""}`); }
  else { gagal++; console.log(`  ❌ ${nama} — ${detail}`); }
};
const judul = (s: string): void => console.log(`\n${s}`);

// ───────────────────────────── perkakas jalur sintetis SW ─────────────────────────────
const P_UJI: ParamSW = {
  mcapMin: 80_000, mcapMaks: 3_000_000, liqMin: 25_000, umurJamMin: 24,
  ddMin: 0.5, ddMaks: 0.85, ddSehatAtas: 0.7, skorMin: 8,
  runNone: 1.5, runModerat: 2, runJelas: 3, top10Maks: 60, bundleMaks: 60,
  basisMenit: 60, kompresiMaks: 0.15, volKeringMaks: 0.6, volKembaliMin: 1.3,
  holderJatuhMaks: 0.9, dipAtas: 1.15, bufferSlPct: 3,
};
const SAFE_UJI = { tolak: null as string | null, skor: 2 as 0 | 1 | 2 | null, unknown: false, catatan: "uji" };
const TS_UJI = Date.UTC(2026, 8, 17, 12, 0, 0);
const LAHIR_UJI = TS_UJI - 48 * 3600e3;

/**
 * Jalur SW sintetis: run 5×, drawdown 60 %, basis datar. Saklar meniru KEGAGALAN KONTRAK yang ingin diuji:
 * `volBinKering` = volume bin 5 mnt mengering, `vol24hNaik` = rolling 24 j justru naik (jebakan rolling≠interval),
 * `tanpaBin` = tidak ada tape swap sama sekali, `tapeBerlabel` = ada tape dengan handle (quality wallet terukur).
 */
function jalurUji(opsi: { holderNaik: boolean; tapeBerlabel: boolean; volBinKering?: boolean; vol24hNaik?: boolean; tanpaBin?: boolean }): Deret {
  const nNaik = 40, nTurun = 40, nBasis = 80, total = nNaik + nTurun + nBasis;
  const p0 = 0.001, puncak = p0 * 5, akhir = puncak * 0.4;
  const volPuncak = 500_000, volKering = volPuncak * 0.3;
  const holdPuncak = 1000;
  const d: Deret = {
    ts: [], p: [], mc: [], liq: [], hold: [], vol24h: [], volBin: [], beliBin: [], jualBin: [],
    sumberBin: opsi.tanpaBin ? null : "uji (cakupan USD 100 %)", binMenit: 5,
    kualitas: opsi.tapeBerlabel ? { beliUsd: 5_000, jualUsd: 1_000, wallet: 3, label: 9 } : null,
  };
  const dorong = (harga: number, volBin: number, vol24h: number, hold: number): void => {
    const i = d.ts.length;
    d.ts.push(TS_UJI - total * 60e3 + i * 60e3);
    d.p.push(harga); d.mc.push(500_000); d.liq.push(60_000); d.hold.push(hold); d.vol24h.push(vol24h);
    if (opsi.tanpaBin) { d.volBin.push(null); d.beliBin.push(null); d.jualBin.push(null); return; }
    const jual = i >= total - 12 ? 300 : 1_000;
    d.volBin.push(volBin); d.jualBin.push(jual); d.beliBin.push(Math.max(0, volBin - jual));
  };
  for (let i = 0; i < nNaik; i++) dorong(p0 + (puncak - p0) * (i / (nNaik - 1)), volPuncak * (0.3 + 0.7 * (i / nNaik)), 1_000_000, holdPuncak * (0.5 + 0.5 * (i / nNaik)));
  for (let i = 1; i <= nTurun; i++) dorong(puncak + (akhir - puncak) * (i / nTurun), volPuncak - (volPuncak - volKering) * (i / nTurun), 1_000_000, holdPuncak * (1 - 0.02 * (i / nTurun)));
  const holdAkhir = holdPuncak * (opsi.holderNaik ? 1.0 : 0.6);
  for (let i = 1; i <= nBasis; i++) {
    const fase = i / nBasis;
    const harga = i > nBasis - 8 ? akhir * 1.005 : akhir * (1 + 0.01 * Math.sin(i / 4));
    // volume bin: normalnya kembali 1,6×; `volBinKering` justru terus menyusut
    const volBin = opsi.volBinKering ? volKering * (1 - 0.9 * fase) : volKering * (1 + 0.6 * fase);
    const vol24h = opsi.vol24hNaik ? 1_000_000 * (1 + 0.8 * fase) : 1_000_000;
    dorong(harga, volBin, vol24h, holdPuncak * 0.98 + (holdAkhir - holdPuncak * 0.98) * fase);
  }
  return d;
}

// ═══════════════════════ 1. SWAP ≠ TRANSFER ═══════════════════════
judul("[1] swap ≠ transfer — hanya swap yang menjadi permintaan/penawaran");
{
  const swapSaja: BarisArus[] = [
    { ts: T0 + 60e3, jenis: "swap", arah: "beli", usd: 1_000, wallet: "0xa" },
    { ts: T0 + 120e3, jenis: "swap", arah: "jual", usd: 400, wallet: "0xb" },
  ];
  const plusBukanSwap: BarisArus[] = [
    ...swapSaja,
    { ts: T0 + 130e3, jenis: "transfer", arah: "beli", usd: 50_000, wallet: "0xc" },   // transfer masuk ≠ beli
    { ts: T0 + 140e3, jenis: "lp", arah: "jual", usd: 90_000, wallet: "0xd" },         // deposit/withdraw LP ≠ jual
    { ts: T0 + 150e3, jenis: "unknown", arah: "beli", usd: 70_000, wallet: "0xe" },
  ];
  const a = binTertutup(swapSaja, T0, T0 + BIN * 2, BIN);
  const b = binTertutup(plusBukanSwap, T0, T0 + BIN * 2, BIN);
  cek("transfer/LP/unknown TIDAK mengubah beli & jual",
    a.beliUsd === b.beliUsd && a.jualUsd === b.jualUsd,
    `beli ${a.beliUsd}→${b.beliUsd}, jual ${a.jualUsd}→${b.jualUsd}`);
  cek("baris bukan-swap dilaporkan, bukan disembunyikan", b.nBukanSwap === 3, `nBukanSwap ${b.nBukanSwap}`);
  cek("wallet transfer tidak menjadi pembeli", unionWallet(b.bin).pembeli === 1, `pembeli unik ${unionWallet(b.bin).pembeli}`);

  // adaptor bentuk lama = kontrak tunggal: jalur langsung `hanyaSwap` → `kisiBinUtc` → `kelompokkanKeBin` memberi angka yang sama
  const ledger: BarisLedger[] = plusBukanSwap.map((r) => ({
    ts: r.ts, jenis: r.jenis, arah: r.arah === "beli" ? 1 : r.arah === "jual" ? 0 : null, usd: r.usd, wallet: r.wallet, tx: null, logIndex: null,
  }));
  const { swap, bukan } = hanyaSwap(ledger);
  const k = ringkasBin(kelompokkanKeBin(swap, kisiBinUtc(T0, T0 + BIN * 2, BIN), () => false));
  cek("adaptor SW/absorpsi = kontrak tunggal (keputusan/arusBin): bukan-swap, beli, jual, bin terukur, pembeli unik sama",
    bukan.length === b.nBukanSwap && k.beliTerukurUsd === b.beliUsd && k.jualTerukurUsd === b.jualUsd && k.binTerukur === b.binTerukur && k.pembeli.length === 1,
    `bukan-swap ${bukan.length}, beli ${k.beliTerukurUsd}, jual ${k.jualTerukurUsd}, bin terukur ${k.binTerukur}/${k.nBin}`);
  cek("bin tanpa swap: kontrak = UNKNOWN (jumlah ketat null), adaptor = terukur:false — bukan nol yang terbaca 'sepi'",
    k.beliUsd === null && k.binUnknown === 1 && b.bin.filter((x) => !x.terukur).length === 1,
    `jumlah ketat ${String(k.beliUsd)}, batas bawah ${k.beliTerukurUsd}, binUnknown ${k.binUnknown}`);
}

// ═══════════════════════ 2. MISSING ≠ ZERO ═══════════════════════
judul("[2] missing ≠ zero — data hilang bukan nilai nol");
{
  const rows: BarisArus[] = [
    { ts: T0 + 10e3, jenis: "swap", arah: "jual", usd: null, wallet: "0xa" },       // nominal tidak terukur
    { ts: T0 + 20e3, jenis: "swap", arah: null, usd: 5_000, wallet: "0xb" },        // arah tidak terbaca
  ];
  const r = binTertutup(rows, T0, T0 + BIN, BIN);
  cek("bin tanpa satu pun baris terukur → terukur=false (BUKAN net 0 yang terbaca 'seimbang')",
    r.bin.length === 1 && r.bin[0]!.terukur === false, `terukur ${String(r.bin[0]?.terukur)}, net ${r.netUsd}`);
  cek("usd null dihitung sebagai tanpaUsd, bukan 0", r.bin[0]!.tanpaUsd === 1, `tanpaUsd ${r.bin[0]!.tanpaUsd}`);
  cek("arah null dihitung sebagai arahUnknown, bukan netral", r.bin[0]!.arahUnknown === 1, `arahUnknown ${r.bin[0]!.arahUnknown}`);
  cek("cakupan USD < 100 % dilaporkan", r.cakupanUsd < 1, `cakupanUsd ${(r.cakupanUsd * 100).toFixed(0)} %`);

  const kosong = nilaiSafetySW({} as unknown as TokenRow, P_UJI);
  cek("safety tanpa data → skor null + unknown (BUKAN skor 1 yang terbaca lulus)",
    kosong.skor === null && kosong.unknown === true && kosong.tolak === null, `skor ${String(kosong.skor)}`);

  // denominator terlalu kecil → respons harga UNKNOWN, bukan skor ekstrem (Astra §3)
  const kecil = responsJual({ beliUsd: 10, jualUsd: 50, dHargaPct: -30, likuiditasUsd: 100_000 });
  cek("respons harga dengan tekanan jual $50 → UNKNOWN, bukan −600 poin-% per $1k",
    kecil.per1kJual === null && kecil.perPctLiq === null && kecil.unknown.length > 0, kecil.unknown.join("; "));
}

// ═══════════════════════ 3. WALLET UNKNOWN ≠ NONBOT ═══════════════════════
judul("[3] wallet unknown ≠ wallet nyata/nonbot, dan identitas tidak dijumlahkan antarbin");
{
  const rows: BarisArus[] = [
    { ts: T0 + 10e3, jenis: "swap", arah: "beli", usd: 100, wallet: null },          // lewat router/agregator
    { ts: T0 + 20e3, jenis: "swap", arah: "beli", usd: 100, wallet: "0xAAA" },
    { ts: T0 + BIN + 10e3, jenis: "swap", arah: "beli", usd: 100, wallet: "0xaaa" }, // wallet SAMA, bin lain
    { ts: T0 + 2 * BIN + 10e3, jenis: "swap", arah: "beli", usd: 100, wallet: "0xaaa" },
    { ts: T0 + 2 * BIN + 20e3, jenis: "swap", arah: "jual", usd: 100, wallet: "0xb1" },
    { ts: T0 + 2 * BIN + 30e3, jenis: "swap", arah: "jual", usd: 100, wallet: "0xb2" },
  ];
  const r = binTertutup(rows, T0, T0 + 3 * BIN, BIN);
  const u = unionWallet(r.bin);
  cek("wallet null TIDAK dihitung sebagai alamat nyata", u.pembeli === 1 && u.tanpaWallet === 1, `pembeli ${u.pembeli}, tanpaWallet ${u.tanpaWallet}`);
  const jumlahNaif = r.bin.reduce((a, x) => a + x.pembeli.length, 0);
  cek("satu pembeli di 3 bin = 1 pembeli (bukan 3) — uji Astra 2241 butir 4",
    u.pembeli === 1 && u.penjual === 2 && jumlahNaif === 3,
    `union ${u.pembeli} vs ${u.penjual}; penjumlahan naif per bin ${jumlahNaif}`);
  cek("cakupan wallet dilaporkan (bukan diam-diam dianggap 100 %)", r.cakupanWallet < 1, `cakupanWallet ${(r.cakupanWallet * 100).toFixed(0)} %`);
}

// ═══════════════════════ 4. HOLDER COUNT ≠ QUALITY FLOW ═══════════════════════
judul("[4] holder count ≠ akumulasi wallet berkualitas");
{
  const d = jalurUji({ holderNaik: true, tapeBerlabel: false });
  const h = nilaiSW(d, LAHIR_UJI, SAFE_UJI, P_UJI);
  cek("holder datar-naik → E = 2", h.E === 2, `E${h.E}`);
  cek("tanpa tape berlabel, quality-wallet tetap UNKNOWN (Q = null)", h.Q === null, `Q ${String(h.Q)}`);
  cek("kandidat TIDAK berstatus lulus hanya karena holder naik", h.status !== "lulus", `status ${h.status}`);
  cek("alasan menyebut bahwa E adalah jumlah alamat, bukan kualitas",
    h.alasan.some((a) => a.includes("BUKAN kualitas wallet")), h.alasan.find((a) => a.includes("holder")) ?? "");

  const dLabel = jalurUji({ holderNaik: true, tapeBerlabel: true });
  const h2 = nilaiSW(dLabel, LAHIR_UJI, SAFE_UJI, P_UJI);
  cek("dengan tape berlabel, Q baru terisi", h2.Q !== null, `Q ${String(h2.Q)}`);
}

// ═══════════════════════ 5. ROLLING ≠ INTERVAL ═══════════════════════
judul("[5] volume rolling ≠ volume interval");
{
  // vol24h NAIK (jendela rolling) sementara volume bin 5 mnt MENGERING → penilaian harus mengikuti bin.
  const d = jalurUji({ holderNaik: true, tapeBerlabel: true, volBinKering: true, vol24hNaik: true });
  const h = nilaiSW(d, LAHIR_UJI, SAFE_UJI, P_UJI);
  cek("vol24h naik tetapi volume bin mengering → D ≤ 1 (bukan D2 dari rolling)",
    h.D !== null && h.D <= 1, `D ${String(h.D)} · vol24h terakhir ${d.vol24h[d.vol24h.length - 1]}`);

  const dTanpa = jalurUji({ holderNaik: true, tapeBerlabel: true, tanpaBin: true });
  const h2 = nilaiSW(dTanpa, LAHIR_UJI, SAFE_UJI, P_UJI);
  cek("tanpa volume bin → D = UNKNOWN meski vol24h tersedia penuh", h2.D === null, `D ${String(h2.D)}`);
  cek("status tidak pernah 'lulus' saat volume interval UNKNOWN", h2.status !== "lulus", `status ${h2.status}`);

  // interval agregat yang tumpang tindih tidak boleh dijumlahkan (mikro_token)
  const iv = [{ mulai: 100, selesai: 200 }, { mulai: 150, selesai: 250 }, { mulai: 250, selesai: 300 }];
  cek("tumpang tindih terdeteksi", adaTumpangTindih(iv) === true);
  const { pakai, dibuang } = saringTumpangTindih(iv);
  cek("interval tumpang tindih dibuang sebelum dijumlahkan", pakai.length === 2 && dibuang === 1, `pakai ${pakai.length}, dibuang ${dibuang}`);
  cek("sisa interval sudah bersih", adaTumpangTindih(pakai) === false);

  // bin tertutup: jumlah bin = total periode, tanpa dobel-hitung
  const rows: BarisArus[] = Array.from({ length: 12 }, (_, i) => ({ ts: T0 + i * 60e3, jenis: "swap" as const, arah: "jual" as const, usd: 100, wallet: `0x${i}` }));
  const r = binTertutup(rows, T0, T0 + 2 * BIN, BIN);
  const jumlahBin = r.bin.reduce((a, x) => a + x.jualUsd, 0);
  cek("penjumlahan bin tertutup = total periode yang sama (tanpa tumpang tindih)",
    r.bin.length === 2 && jumlahBin === r.jualUsd && jumlahBin === 1_000, `${r.bin.length} bin, jumlah ${jumlahBin}`);
  cek("bin BERJALAN (belum penuh) tidak dibuat", r.bin.every((x) => x.t1 <= T0 + 2 * BIN));
}

// ═══════════════════════ 6. PROKSI HARGA ≠ BUKTI VOLUME ═══════════════════════
judul("[6] rata-rata harga tanpa volume ≠ VWAP, dan dua turunan harga ≠ dua bukti");
{
  const p: number[] = [];
  for (let i = 0; i < 40; i++) p.push(1 + Math.sin(i / 6) * 0.05 + i * 0.002);
  const bar: BarHarga[] = p.map((h, i) => ({ ts: T0 + i * 60e3, harga: h }));      // TANPA vol, TANPA tape
  const h = deteksiSupport(bar, [], bar[bar.length - 1]!.ts);
  const vw = h.zona.flatMap((z) => z.bukti).filter((x) => x.komponen === "vwapJangkar");
  cek("tanpa volume, bukti VWAP ditandai proksi & berlabel proxy_harga",
    vw.length > 0 && vw.every((x) => x.proksi) && vw.every((x) => x.catatan.includes("proxy_harga")),
    vw[0]?.catatan ?? "tidak ada bukti vwapJangkar");
  const zonaTurunanSaja = h.zona.filter((z) => z.komponen.every((c) => KELUARGA[c] === "turunanHarga"));
  cek("zona yang hanya berisi turunan harga TIDAK PERNAH valid",
    zonaTurunanSaja.every((z) => !z.valid), `${zonaTurunanSaja.length} zona turunan-harga, valid ${zonaTurunanSaja.filter((z) => z.valid).length}`);
  cek("zona valid selalu bersandar pada ≥ 2 keluarga bukti",
    h.zona.filter((z) => z.valid).every((z) => z.keluarga.length >= 2),
    h.zona.map((z) => `${z.tengah.toFixed(3)}${z.valid ? "✓" : "✗"}[${z.keluarga.join("+")}]`).join(" "));
  cek("kualitas data dilaporkan apa adanya",
    h.kualitasData.adaVolume === false && h.kualitasData.adaTape === false && h.kualitasData.nBar === bar.length,
    `nBar ${h.kualitasData.nBar}, rentang ${h.kualitasData.rentangMenit} mnt, jarak bar ${String(h.kualitasData.jarakBarMedianDtk)} dtk`);
}

// ═══════════════════════ 7. ZONA: UJI SELESAI & TIMESTAMP KONFIRMASI ═══════════════════════
judul("[7] zona melaporkan uji yang SELESAI, respons, konfirmasi, dan invalidasi");
{
  const p: number[] = [];
  const kaki = (dasar: number, puncak: number, n: number): void => {
    for (let i = 0; i < n; i++) p.push(dasar + ((puncak - dasar) * i) / n);
    for (let i = 0; i < n; i++) p.push(puncak - ((puncak - dasar) * i) / n);
  };
  p.push(1.30, 1.25, 1.18, 1.10, 1.04);
  kaki(1.0, 1.22, 12); kaki(1.01, 1.26, 12); kaki(1.0, 1.20, 12);
  p.push(1.0, 1.02, 1.05, 1.03);
  const bar: BarHarga[] = p.map((x, i) => ({ ts: T0 + i * 60e3, harga: x, vol: 800 + (x < 1.05 ? 2500 : 0) }));
  const h = deteksiSupport(bar, [], bar[bar.length - 1]!.ts);
  const z = h.zonaBawah[0];
  cek("zona bawah terdekat tersedia", z !== undefined, z ? `tengah ${z.tengah.toFixed(3)} skor ${z.skor}` : "tidak ada");
  if (z) {
    cek("jumlah uji yang SELESAI dilaporkan (bukan semua sentuhan)", z.ujiSelesai >= 1 && z.ujiSelesai <= z.respons.length,
      `${z.ujiSelesai} selesai dari ${z.respons.length} uji (${z.respons.map((r) => r.hasil).join(",")})`);
    cek("timestamp konfirmasi tidak pernah melebihi waktu keputusan", z.tsKonfirmasi !== null && z.tsKonfirmasi <= h.pada,
      z.tsKonfirmasi !== null ? new Date(z.tsKonfirmasi).toISOString() : "null");
    cek("invalidasi berada di bawah dasar zona", z.invalidasi < z.lo, `invalidasi ${z.invalidasi.toFixed(4)} < lo ${z.lo.toFixed(4)}`);
    cek("jarak zona terhadap harga dilaporkan", Number.isFinite(z.jarakPct), `${z.jarakPct.toFixed(1)} %`);
  }
  cek("zona bawah diurut dari yang TERDEKAT (bukan skor tertinggi)",
    h.zonaBawah.every((x, i) => i === 0 || h.zonaBawah[i - 1]!.tengah >= x.tengah),
    h.zonaBawah.map((x) => `${x.tengah.toFixed(3)}(${x.skor})`).join(" → "));
}

console.log(`\n${gagal === 0 ? "✅ SEMUA KONTRAK DATA TEGAK" : "❌ ADA KONTRAK DATA YANG BOCOR"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
