// UJI PIPA FASE 2 — delapan cek mikro + skor entry + LADS v2 + akselerasi (PIPA-RD-2; RD-1 beku). MURNI, tanpa DB/jaringan.
//   npx tsx src2/alat/uji-pipa-mikro.ts
import type { PeriodeDepth } from "../keputusan/depthAsOf.js";
import { getConfig } from "../config.js";
import { cekAbsorpsi } from "../pipa/mikro/absorpsi.js";
import { cekReclaim } from "../pipa/mikro/reclaim.js";
import { cekEfisiensiTurun, responsDuaSisi } from "../pipa/mikro/efisiensiTurun.js";
import { cekReakumulasi } from "../pipa/mikro/reakumulasi.js";
import { cekMemoriWallet, riwayatPembeliToken } from "../pipa/mikro/memoriWallet.js";
import { cekRotasiWallet } from "../pipa/mikro/rotasiWallet.js";
import { cekMigrasiLikuiditas } from "../pipa/mikro/migrasiLikuiditas.js";
import { cekVolumeTanpaHarga } from "../pipa/mikro/volumeTanpaHarga.js";
import { hasil as hasilMikro, INFO_MIKRO, takTerukur, URUTAN_MIKRO, type HasilMikro, type KodeMikro, type TierWallet } from "../pipa/mikro/tipe.js";
import { likuiditasDasar, nilaiKonsentrasiRute, trenHolder } from "../pipa/mikro/pelengkap.js";
import { sisipSeriSwap, titikDariLilin, titikSwapPerMenit } from "../pipa/mikro/kumpul.js";
import { akselerasiSkor, aksiDari, BINTANG5, BOBOT_BAKU, BOBOT_LADS, gerbangBintang5, VERSI_RD, hitungLads, hitungSkorEntry, PEMETAAN, penaltiResponsHarga, TANPA_BOBOT, WAJIB, type KelasBobot } from "../pipa/skorMasuk.js";
import { kartuReadyEntry, kartuRunnerDetection, nilaiRunnerDetection, type HasilRd } from "../pipa/runnerDetection.js";
import { ATURAN_BEKU, aturanAktif } from "../keputusan/aturanVersi.js";
import { bin, contohAbsorpsi, dataBagus, hebat, KINI, lilin, lilinDenganSupport, lilinKompresi, M15, M5, pembeli, pool, titik } from "./pipa-mikro-sintetis.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const sama = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

console.log("\n#1 ABSORPTION > MOMENTUM");
{
  const a = contohAbsorpsi();
  const h = cekAbsorpsi({ asOf: KINI, ...a });
  harap(h.vonis === "LOLOS" && (h.nilai ?? 0) >= 80, `contoh pemilik 100→…→99 + volume naik + liq stabil + wallet akumulasi → LOLOS nilai ${h.nilai} (${h.bukti})`);
  const v = cekAbsorpsi({ asOf: KINI, ...contohAbsorpsi({ volNaik: false }) });
  harap(v.vonis !== "LOLOS" && (v.nilai ?? 100) <= 49 && (v.mentah.syarat as Record<string, boolean>).volumeNaik === false, `volume TIDAK naik → tidak lolos (nilai ${v.nilai})`);
  const w = cekAbsorpsi({ asOf: KINI, ...contohAbsorpsi({ akumulasi: false }) });
  harap(w.vonis !== "LOLOS" && (w.mentah.syarat as Record<string, boolean>).walletAkumulasi === false, `wallet TIDAK mengakumulasi → tidak lolos (nilai ${w.nilai})`);
  const u = cekAbsorpsi({ asOf: KINI, ...contohAbsorpsi({ denganWallet: false }) });
  harap(u.vonis === "UNKNOWN" && u.nilai === null, "arus tanpa atribusi wallet → UNKNOWN/null (syarat wajib tak terukur ≠ lolos)");
  const l = cekAbsorpsi({ asOf: KINI, ...contohAbsorpsi({ liq: false }) });
  harap(l.vonis === "UNKNOWN" && l.nilai === null, "likuiditas tak terukur → UNKNOWN/null");
  const depan = { bin: [...a.bin, bin(KINI, M5, 0, 900_000, [], ["Wakum"])], seri: [...a.seri, titik(KINI + M5, 20, 5_000)] };
  harap(sama(cekAbsorpsi({ asOf: KINI, ...depan }).mentah, h.mentah), "tanpa look-ahead: bin & harga MASA DEPAN (dump −80 %) tidak mengubah hasil");
}

console.log("\n#2 FAILED BREAKDOWN RECLAIM");
{
  const tutup = cekReclaim({ asOf: KINI, lilin: lilinDenganSupport([[124, 125, 98, 100, 1500], [100, 110, 99, 108, 5000], [108, 114, 107, 112, 4000]]) });
  harap(tutup.label === "CLOSE_BREAKDOWN_RECLAIM" && tutup.vonis === "LOLOS" && (tutup.nilai ?? 0) >= 75, `TUTUP di bawah support → direbut → pembeli kembali = CLOSE_BREAKDOWN_RECLAIM (${tutup.nilai}; ${tutup.bukti})`);
  const sumbu = cekReclaim({ asOf: KINI, lilin: lilinDenganSupport([[124, 125, 98, 118, 5000], [118, 122, 116, 120, 3000], [120, 124, 118, 122, 3000]]) });
  harap(sumbu.label === "WICK_SWEEP_RECLAIM" && (sumbu.nilai ?? 100) < (tutup.nilai ?? 0), `sumbu menyapu lalu tutup di atas = WICK_SWEEP_RECLAIM — pola TERPISAH (${sumbu.nilai} < ${tutup.nilai})`);
  harap((tutup.mentah.jenisPemicu as string) === "close" && (sumbu.mentah.jenisPemicu as string) === "wick", "jenis pemicu tersimpan: close vs wick");
  const tanpa = cekReclaim({ asOf: KINI, lilin: lilinDenganSupport([[124, 127, 122, 125], [125, 128, 123, 126], [126, 129, 124, 127]]) });
  harap(tanpa.label === "TANPA_JEBOL" && tanpa.vonis !== "LOLOS", "support tidak pernah ditembus → BUKAN reclaim");
  const jebol = cekReclaim({ asOf: KINI, lilin: lilinDenganSupport([[124, 125, 98, 100], [100, 101, 94, 96], [96, 98, 92, 95]]) });
  harap(jebol.vonis === "GAGAL" && jebol.label === "JEBOL_BELUM_REBUT", "tutup di bawah & belum direbut → GAGAL");
  // support harus terbentuk SEBELUM pemicu: tren naik mulus tanpa pivot/impuls/simpul, lalu jatuh → tidak ada support → UNKNOWN
  const naik = Array.from({ length: 20 }, (_, i) => { const c = 100 * 1.025 ** i; return lilin(KINI - (21 - i) * M15, c / 1.025, c * 1.005, (c / 1.025) * 0.995, c); });
  naik.push(lilin(KINI - M15, naik[19]!.close, naik[19]!.close, naik[19]!.close * 0.8, naik[19]!.close * 0.85));
  const tanpaSupport = cekReclaim({ asOf: KINI, lilin: naik });
  harap(tanpaSupport.vonis === "UNKNOWN" && tanpaSupport.nilai === null, "tidak ada support yang terbentuk SEBELUM penurunan → UNKNOWN (bukan reclaim, bukan lolos)");
  harap((tutup.mentah.tsPemicu as number) === KINI - 3 * M15 && (tutup.mentah.tsRebut as number) === KINI - 2 * M15, "lilin pembentuk support seluruhnya SEBELUM lilin pemicu");
  const depan = [...lilinDenganSupport([[124, 125, 98, 100, 1500], [100, 110, 99, 108, 5000], [108, 114, 107, 112, 4000]]), lilin(KINI, 112, 113, 40, 45, 9000), lilin(KINI + M15, 45, 46, 30, 31, 9000)];
  harap(sama(cekReclaim({ asOf: KINI, lilin: depan }).mentah, tutup.mentah), "tanpa look-ahead: lilin MASA DEPAN (ambruk) & lilin yang belum tutup tidak mengubah hasil");
}

console.log("\n#3 DOWNSIDE EFFICIENCY");
{
  const P = (i: number, beli: number | null, jual: number | null, h0: number, h1: number, depth: number | null = 400_000): PeriodeDepth => ({ t0: KINI - (8 - i) * M15, t1: KINI - (7 - i) * M15, hargaAwal: h0, hargaAkhir: h1, beliUsd: beli, jualUsd: jual, depthAwal: depth, depthAkhir: depth });
  const contoh = [P(0, 50_000, 0, 95, 100), P(1, 0, 100_000, 100, 75), P(2, 0, 100_000, 75, 72)];
  const h = cekEfisiensiTurun({ asOf: KINI, periode: contoh });
  harap(h.vonis === "LOLOS" && h.label === "ABSORPSI" && Math.abs((h.mentah.rasioJual as number) - 0.16) < 0.01, `jual $100k → −25 % lalu $100k → −4 % = ABSORPSI (rasio ${(h.mentah.rasioJual as number).toFixed(2)}, nilai ${h.nilai})`);
  const r = contoh.map(responsDuaSisi);
  harap(r[0]!.kelas === "BELI" && r[1]!.kelas === "JUAL" && r[0]!.efisiensi !== null && (h.mentah.efBeliKini as number) === r[0]!.efisiensi && (h.mentah.rasioBeliJual as number) > 1, "sisi BELI dan JUAL dihitung TERPISAH; beli lebih efisien daripada jual tercatat");
  harap(r[1]!.jualUsd === 100_000 && r[1]!.beliUsd === 0 && r[1]!.depthAwal === 400_000 && r[1]!.dHargaPct === -25, "gross buy, gross sell, depth, respons harga DISIMPAN per periode");
  const balik = cekEfisiensiTurun({ asOf: KINI, periode: [P(1, 0, 100_000, 100, 96), P(2, 0, 100_000, 96, 72)] });
  harap(balik.vonis === "GAGAL" && balik.label === "MAKIN_RAPUH", "urutan terbalik (−4 % lalu −25 %) → MAKIN_RAPUH");
  const nol = cekEfisiensiTurun({ asOf: KINI, periode: [P(1, 100_000, 100_100, 100, 60), P(2, 100_000, 100_050, 60, 90)] });
  harap(nol.vonis === "UNKNOWN" && nol.nilai === null && nol.label === "TAK_STABIL", "net flow ≈ 0 → UNKNOWN/TAK_STABIL — BUKAN rasio ekstrem");
  const lp = cekEfisiensiTurun({ asOf: KINI, periode: [P(1, 0, 100_000, 100, 75, 400_000), P(2, 0, 100_000, 75, 72, 1_200_000)] });
  harap(lp.vonis === "UNKNOWN" && lp.label === "TAK_SEBANDING", "LP berubah > 25 % antar periode → TAK_SEBANDING (bukan absorpsi)");
  const tanpaDepth = cekEfisiensiTurun({ asOf: KINI, periode: [P(1, 0, 100_000, 100, 75, null), P(2, 0, 100_000, 75, 72, null)] });
  harap(tanpaDepth.nilai === null, "depth tak diketahui → null");
  harap(sama(cekEfisiensiTurun({ asOf: KINI, periode: [...contoh, { ...P(3, 0, 300_000, 72, 20), t0: KINI, t1: KINI + M15 }] }).mentah, h.mentah), "tanpa look-ahead: periode masa depan diabaikan");
  harap(penaltiResponsHarga(h.mentah) === 0 && penaltiResponsHarga(balik.mentah)! > 0 && penaltiResponsHarga({ nJual: 0, nBeli: 3 }) === 0 && penaltiResponsHarga(nol.mentah) === null, "penalti LADS: hanya sisi jual memburuk; ekspansi beli sehat = 0; tak terukur = null");
}

console.log("\n#4 UGLY REACCUMULATION");
{
  const l = lilinKompresi(); const t0 = KINI - 8 * M15;
  const seri = Array.from({ length: 9 }, (_, i) => titik(t0 + i * M15, 100 - (i % 2) * 0.3, 80_000 + i * 100));
  const P = (i: number, beli: number, jual: number): PeriodeDepth => ({ t0: t0 + i * M15, t1: t0 + (i + 1) * M15, hargaAwal: 100, hargaAkhir: 99.8, beliUsd: beli, jualUsd: jual, depthAwal: 80_000, depthAkhir: 80_000 });
  const periode = [P(1, 1000, 6000), P(3, 500, 5000), P(5, 800, 7000)];
  const b = Array.from({ length: 8 }, (_, i) => bin(t0 + i * M15, M15, 1000, 1000, i < 4 ? ["S1"] : ["S1", "S2"], []));
  const tier = new Map<string, TierWallet>([["S1", "A"], ["S2", "B"]]);
  const h = cekReakumulasi({ asOf: KINI, lilin: l, seri, periode, bin: b, tier });
  harap(h.vonis === "LOLOS" && h.label === "REAKUMULASI_CHART_DAN_WALLET", `kompresi + likuiditas bertahan + ${h.mentah.nAbsorpsi} absorpsi berulang + wallet → LOLOS (${h.nilai})`);
  const tw = cekReakumulasi({ asOf: KINI, lilin: l, seri, periode, bin: b, tier: null });
  harap(tw.vonis === "WASPADA" && (tw.nilai ?? 100) < (h.nilai ?? 0) && tw.label === "REAKUMULASI_CHART_SAJA", `wallet TIDAK terukur → chart saja, nilai ${tw.nilai} < ${h.nilai} (hilang tidak menaikkan)`);
  const sekali = cekReakumulasi({ asOf: KINI, lilin: l, seri, periode: [P(1, 1000, 6000)], bin: b, tier });
  harap(sekali.vonis !== "LOLOS", "absorpsi hanya SEKALI → bukan 'berulang'");
}

console.log("\n#5 WALLET BEHAVIORAL MEMORY");
{
  const daftar = [hebat("A1"), hebat("A2"), pembeli("T1", { nBeli: 0, viaTransfer: true, tier: "A", profilAsOf: KINI - 1 }), hebat("F1", { profilAsOf: KINI + 3600e3 }),
    hebat("K1", { klasterDana: "dana1" }), hebat("K2", { klasterDana: "dana1" }), pembeli("B1")];
  const r = riwayatPembeliToken(daftar, KINI);
  harap(r.dibuangTransfer === 1 && r.dibuangLookAhead === 1 && r.dibuangKlaster === 1 && r.independen.length === 5, "transfer ≠ pembelian; profil SESUDAH sinyal dibuang; satu klaster pendanaan = satu suara");
  harap(r.independen.find((x) => x.wallet === "F1")!.tier === null, "pembeli dengan profil masa depan tetap dihitung sebagai pembeli, TANPA rekam jejaknya");
  const h = cekMemoriWallet({ asOf: KINI, pembeli: daftar });
  harap(h.vonis === "LOLOS" && (h.mentah.labelPnl as string) === "perkiraan" && /perkiraan/.test(h.bukti), `pembeli berjejak → LOLOS (${h.nilai}); PnL berlabel 'perkiraan'`);
  const besar = cekMemoriWallet({ asOf: KINI, pembeli: [pembeli("P1", { usdBeli: 90_000 }), pembeli("P2", { usdBeli: 80_000 }), pembeli("P3", { usdBeli: 70_000 })] });
  harap(besar.nilai === null && besar.vonis === "UNKNOWN", "wallet BESAR tanpa riwayat → UNKNOWN (riwayat perilaku > ukuran)");
  harap(cekMemoriWallet({ asOf: KINI, pembeli: null }).nilai === null, "daftar pembeli tidak ada → null");
}

console.log("\n#6 WALLET ROTATION > WALLET COUNT");
{
  const t0 = KINI - 8 * M15; const seri = [titik(t0, 100, 50_000), titik(KINI, 98, 50_000)]; const jatuh = [titik(t0, 100, 50_000), titik(KINI, 70, 50_000)];
  const tier = new Map<string, TierWallet>([["N1", "A"], ["N2", "B"]]);
  const rot = Array.from({ length: 8 }, (_, i) => bin(t0 + i * M15, M15, 2000, 2000, i === 2 ? ["N1"] : i === 4 ? ["N2"] : i === 6 ? ["N3"] : [], i === 1 ? ["O1"] : i === 3 ? ["O2"] : []));
  const h = cekRotasiWallet({ asOf: KINI, bin: rot, seri, pemegangLama: ["O1", "O2", "O3"], tier });
  harap(h.label === "ROTASI_SEHAT" && h.vonis === "LOLOS", `pembeli lama TP → wallet BARU bermutu menyerap → harga bertahan = ROTASI_SEHAT (${h.nilai})`);
  const ret = Array.from({ length: 8 }, (_, i) => bin(t0 + i * M15, M15, 2000, 2000, i % 2 ? ["O1", "O2"] : ["O3"], i === 5 ? ["x1"] : []));
  const r = cekRotasiWallet({ asOf: KINI, bin: ret, seri, pemegangLama: ["O1", "O2", "O3"], tier });
  harap(r.label === "RETENSI_WALLET_SAMA" && r.vonis !== "LOLOS" && (r.mentah.nSamaBeliLagi as number) === 3 && (r.mentah.nBaru as number) === 0, "wallet yang SAMA membeli lagi = RETENSI — dibedakan dari pergantian, tidak lolos sebagai rotasi");
  harap((h.mentah.nBaru as number) === 3 && (h.mentah.nLamaKeluar as number) === 2 && (h.mentah.nSamaBeliLagi as number) === 0, "rotasi: 2 lama keluar, 3 baru, 0 wallet sama");
  harap(cekRotasiWallet({ asOf: KINI, bin: rot, seri: jatuh, pemegangLama: ["O1", "O2", "O3"], tier }).vonis === "GAGAL", "harga runtuh −30 % → GAGAL walau ada wallet baru");
  harap(cekRotasiWallet({ asOf: KINI, bin: rot, seri, pemegangLama: ["O1", "O2", "O3"], tier: null }).nilai === null, "kualitas wallet baru tak terukur → null (jumlah wallet saja TIDAK dinilai)");
}

console.log("\n#7 LIQUIDITY MIGRATION");
{
  const lalu = { ts: KINI - 20 * 60_000, pool: [pool("0xP1", 100_000)] };
  const mig = cekMigrasiLikuiditas({ asOf: KINI, ca: "0xtoken", evm: true, lalu, kini: { ts: KINI, pool: [pool("0xP1", 30_000), pool("0xP2", 66_000)] } });
  harap(mig.label === "KEMUNGKINAN_MIGRASI" && mig.vonis === "WASPADA" && mig.nilai === 50 && mig.mentah.buktiPerpindahanLp === null, "pool utama −70 % + pool baru token identik ber-rute jual → KEMUNGKINAN MIGRASI (bukan rug, bukan aman)");
  const asing = cekMigrasiLikuiditas({ asOf: KINI, ca: "0xtoken", evm: true, lalu, kini: { ts: KINI, pool: [pool("0xP1", 30_000), pool("0xP2", 66_000, { baseToken: "0xLain" })] } });
  harap(asing.label === "LIKUIDITAS_TURUN" && asing.vonis === "GAGAL", "pool pengganti BUKAN token identik → tidak dihitung → LIKUIDITAS_TURUN");
  const mati = cekMigrasiLikuiditas({ asOf: KINI, ca: "0xtoken", evm: true, lalu, kini: { ts: KINI, pool: [pool("0xP1", 30_000), pool("0xP2", 66_000, { jual1j: 0 })] } });
  harap(mati.vonis === "GAGAL" && (mati.nilai ?? 0) > (asing.nilai ?? 0), "total stabil TETAPI rute jual pool baru tidak terbukti → BUKAN migrasi");
  harap(cekMigrasiLikuiditas({ asOf: KINI, ca: "0xtoken", evm: true, lalu: null, kini: { ts: KINI, pool: [pool("0xP1", 100_000)] } }).nilai === null, "satu potret → null (arah tidak bisa dibandingkan)");
  harap(cekMigrasiLikuiditas({ asOf: KINI, ca: "0xtoken", evm: true, lalu, kini: { ts: KINI, pool: [pool("0xP1", 96_000)] } }).label === "STABIL", "pool utama −4 % → STABIL");
}

console.log("\n#8 VOLUME WITHOUT PRICE");
{
  const t0 = KINI - 8 * M15; const harga = [100, 103, 106, 108, 110, 110.3, 110.6, 110.8, 111];
  const seriStabil = harga.map((h, i) => titik(t0 + i * M15, h, 50_000 + i * 100)); const seriTurun = harga.map((h, i) => titik(t0 + i * M15, h, 50_000 - i * 1_500));
  const tier = new Map<string, TierWallet>([["S1", "A"], ["S2", "A"], ["S3", "B"]]);
  const vol = [2500, 2500, 2500, 2500, 5000, 5000, 5000, 5000];
  const serap = vol.map((v, i) => bin(t0 + i * M15, M15, v, v * 0.8, i < 4 ? (i === 0 ? ["S1"] : ["r" + i]) : ["S1", "S2", "S3"].slice(0, i - 3), []));
  const dist = vol.map((v, i) => bin(t0 + i * M15, M15, v, v * 0.8, i < 4 ? ["S1", "S2"] : ["r" + i], []));
  const a = cekVolumeTanpaHarga({ asOf: KINI, bin: serap, seri: seriStabil, tier });
  const d = cekVolumeTanpaHarga({ asOf: KINI, bin: dist, seri: seriTurun, tier });
  harap(a.label === "SERAP" && a.vonis === "LOLOS" && d.label === "DISTRIBUSI" && d.vonis === "GAGAL", `volume & harga SAMA → SERAP (${a.nilai}) vs DISTRIBUSI (${d.nilai}) tergantung smart wallet & likuiditas`);
  harap((a.mentah.beliAkhirUsd as number) === (d.mentah.beliAkhirUsd as number) && (a.mentah.dHargaAkhirPct as number) === (d.mentah.dHargaAkhirPct as number), "kedua kasus memang bervolume & berharga identik");
  harap(cekVolumeTanpaHarga({ asOf: KINI, bin: serap, seri: seriStabil, tier: null }).nilai === null, "smart wallet tak terukur → UNKNOWN/null (tidak ditebak)");
  const datar = cekVolumeTanpaHarga({ asOf: KINI, bin: vol.map((_, i) => bin(t0 + i * M15, M15, 2500, 2000)), seri: seriStabil, tier });
  harap(datar.label === "VOLUME_DATAR" && datar.vonis !== "LOLOS", "volume tidak berekspansi → VOLUME_DATAR");
}

console.log("\nSKOR ENTRY per chain");
{
  harap(aksiDari(54.9) === "REJECT" && aksiDari(55) === "WATCH" && aksiDari(64.9) === "WATCH" && aksiDari(65) === "SMALL_PROBE" && aksiDari(74.9) === "SMALL_PROBE" && aksiDari(75) === "VALID_ENTRY" && aksiDari(84.9) === "VALID_ENTRY" && aksiDari(85) === "HIGH_CONVICTION", "interval tanpa overlap: 54,9/55/64,9/65/74,9/75/84,9/85");
  for (const k of ["solana", "bsc", "robinhood"] as KelasBobot[]) {
    const total = Object.values(BOBOT_BAKU[k]).reduce((a, b) => a + b, 0);
    const pakai = Object.values(PEMETAAN[k]).flat();
    const sekali = URUTAN_MIKRO.every((m) => pakai.filter((x) => x === m).length + TANPA_BOBOT[k].filter((x) => x === m).length === 1);
    harap(total === 100 && sekali && sama(Object.keys(BOBOT_BAKU[k]).sort(), Object.keys(PEMETAAN[k]).sort()) && WAJIB[k].every((w) => w in BOBOT_BAKU[k]), `${k}: bobot = 100, tiap cek mikro muncul TEPAT sekali (bintang tidak dihitung dua kali), wajib ⊂ komponen`);
  }
  harap(BOBOT_BAKU.solana.buySellFlow === 20 && BOBOT_BAKU.solana.walletQuality === 20 && BOBOT_BAKU.bsc.liquidityRegime === 25 && BOBOT_BAKU.bsc.holderRotation === 20 && BOBOT_BAKU.bsc.memory === 5 && sama(BOBOT_BAKU.robinhood, { liquidityMigration: 15, routeConcentration: 10, walletCohorts: 15, volumeTvlEfficiency: 20, newWalletBehavior: 15, structure: 25 }), "bobot = dokumen pemilik (Solana 15/20/20/15/10/10/10 · BSC 25/20/15/15/10/10/5) · RH RD-2 15/10/15/20/15/25 (+structure)");
  for (const k of ["solana", "bsc", "robinhood"] as KelasBobot[]) { const pakai = Object.values(PEMETAAN[k]).flat(); harap(pakai.includes("absorpsi") && pakai.includes("reclaim") && pakai.includes("reakumulasi") && WAJIB[k].includes("structure"), `${k}: absorpsi & struktur/reclaim BERBOBOT, structure WAJIB (RD-2)`); }
  harap(sama(getConfig().pipa.rd.bobot, BOBOT_BAKU), "config pipa.rd.bobot = BOBOT_BAKU");
  const semua = { absorpsi: 80, efisiensiTurun: 80, memoriWallet: 80, rotasiWallet: 80, trenHolder: 80, volumeTanpaHarga: 80, reclaim: 80, reakumulasi: 80, memoriPasar: 80, likuiditasDasar: 80, migrasiLikuiditas: 80 };
  const penuh = hitungSkorEntry("bsc", semua);
  harap(penuh.skor === 80 && penuh.aksi === "VALID_ENTRY" && penuh.cakupanPct === 100, "semua komponen 80 → 80 VALID_ENTRY cakupan 100 %");
  const bintang = hitungSkorEntry("bsc", { ...semua, migrasiLikuiditas: 80, rotasiWallet: 80 });
  harap(bintang.skor === penuh.skor, "cek ★4 dan ★5 bernilai sama → sumbangan hanya lewat bobot chain (tanpa pengali bintang)");
  const hilang = hitungSkorEntry("bsc", { ...semua, memoriWallet: null, memoriPasar: null });
  harap(hilang.skor === 80 && hilang.cakupanPct === 85 && hilang.aksi === "VALID_ENTRY", "komponen opsional hilang: skor atas bobot TERUKUR (tetap 80, tidak naik), cakupan 85 % dilaporkan");
  const wajib = hitungSkorEntry("bsc", { ...semua, reclaim: null, reakumulasi: null, absorpsi: 95, efisiensiTurun: 95 });
  harap(wajib.aksi === "UNKNOWN" && wajib.vonis === "UNKNOWN" && wajib.wajibHilang.includes("structure") && wajib.aksiMentah !== "UNKNOWN", `komponen WAJIB (structure) hilang → UNKNOWN walau skor ${wajib.skor}`);
  const tipis = hitungSkorEntry("bsc", { absorpsi: 95, likuiditasDasar: 95, reclaim: 95 });
  harap(tipis.skor === 95 && tipis.cakupanPct === 50 && tipis.aksi === "UNKNOWN", "cakupan 50 % < 60 % → UNKNOWN walau skor 95 (hilang TIDAK menaikkan conviction)");
  const rh = hitungSkorEntry("robinhood", { migrasiLikuiditas: 70, konsentrasiRute: 90, efisiensiTurun: 85, reclaim: 99 });
  harap(rh.cakupanPct === 70 && rh.aksi === "HIGH_CONVICTION" && Math.abs(rh.skor! - 87.5) < 0.05 && hitungSkorEntry("arc", {}).kelas === "robinhood", "Robinhood RD-2: #2 reclaim BERBOBOT (structure 25) → 4/6 komponen = 70 %; Arc memakai tabel RH");
  const rhTanpa = hitungSkorEntry("robinhood", { migrasiLikuiditas: 70, konsentrasiRute: 90, efisiensiTurun: 85, memoriWallet: 90, rotasiWallet: 90 });
  harap(rhTanpa.aksi === "UNKNOWN" && rhTanpa.wajibHilang.includes("structure"), "Robinhood RD-2: structure tidak terukur → UNKNOWN (dulu lolos tanpa struktur)");
  harap(hitungSkorEntry("solana", {}).skor === null && hitungSkorEntry("solana", {}).aksi === "UNKNOWN", "tanpa komponen terukur → skor null, UNKNOWN");
}

console.log("\nLADS v2 & akselerasi");
{
  const w = Object.values(BOBOT_LADS).reduce((a, b) => a + b, 0);
  harap(Math.abs(w - 1) < 1e-9, "enam bobot LADS = 1,00");
  const s = { demand: 80, liquidity: 80, smartWalletQuality: 80, walletRotation: 80, runnerMemory: 80, volumeEfficiency: 80 };
  harap(hitungLads(s, 50).lads === 70 && hitungLads(s, 0).lads === 80, "penalizer 0,20 DIKURANGKAN: 80 − 0,2×50 = 70; penalti 0 → 80");
  harap(hitungLads({ ...s, demand: 100, liquidity: 100, smartWalletQuality: 100, walletRotation: 100, runnerMemory: 100, volumeEfficiency: 100 }, 0).lads === 100, "bukan normalisasi 1,20: semua 100 tanpa penalti = 100");
  harap(hitungLads({ demand: 5 }, 100).lads === 0 && hitungLads({ demand: 250 }, -40).lads === 100, "clamp eksplisit: domain 0–100, hasil tidak negatif / tidak > 100");
  harap(hitungLads(s, null).lads === 80 && hitungLads(s, null).penaltiTerukur === false && hitungLads({}, 10).lads === null, "penalti tak terukur = 0 (ditandai); tanpa komponen → null");
  const d = (skor: number, i: number, himpunan = "a+b", cakupanPct = 70) => ({ ts: KINI + i * M5, skor, himpunan, cakupanPct });
  const naik = akselerasiSkor([d(42, 0), d(47, 1), d(51, 2)]);
  harap(naik.arah === "↑" && naik.delta === 4 && naik.naikBerturut === 2 && sama(naik.deret, [42, 47, 51]), "deret 42 → 47 → 51 = ↑ (+4), 2 kenaikan berturut");
  const beda = akselerasiSkor([d(42, 0), d(47, 1), d(70, 2, "a+b+c", 85)]);
  harap(beda.arah === null && beda.delta === null, "himpunan komponen/cakupan berubah → TIDAK dibandingkan (data baru ≠ pasar membaik)");
  const sebagian = akselerasiSkor([d(30, 0, "a"), d(60, 1), d(58, 2)]);
  harap(sebagian.arah === "↓" && sebagian.nSebanding === 2, "hanya snapshot berurutan yang sebanding dipakai");
}


console.log("\nPIPA-RD-2 — nilai 'gratis' dihapus, veto, syarat ★5, kartu");
{
  // (1) memoriWallet "1 dari 432": 431 pembeli tier C tanpa rekam jejak cukup + 1 terbukti → RD-1 memberi 100
  const ramai = [hebat("H1"), ...Array.from({ length: 431 }, (_, i) => pembeli(`C${i}`, { tier: "C", hitRate: 0.2, nDinilai: 1, roiMedian: -0.1, profilAsOf: KINI - 3600e3, labelPnl: "terverifikasi" }))];
  const mw = cekMemoriWallet({ asOf: KINI, pembeli: ramai });
  harap(mw.nilai !== null && mw.nilai <= 35 && mw.label === "JEJAK_TIPIS" && mw.vonis !== "LOLOS" && /1 dari 432/.test(mw.bukti) && /pangsa 0[.,]2 %/.test(mw.bukti), `"1 dari 432 pembeli terbukti" → nilai ${mw.nilai} ≤ 35 ${mw.label} (RD-1: 100) — ${mw.bukti.slice(0, 90)}…`);
  const paus = cekMemoriWallet({ asOf: KINI, pembeli: [hebat("H1", { usdBeli: 900_000 }), hebat("H2", { usdBeli: 10 }), ...Array.from({ length: 60 }, (_, i) => pembeli(`Z${i}`, { tier: "C", nDinilai: 1, hitRate: 0, profilAsOf: KINI - 1 }))] });
  harap(paus.nilai !== null && paus.nilai <= 35, `ukuran beli dijepit (paus $900k tidak mendominasi) + < 3 wallet terbukti → tetap TIPIS (${paus.nilai})`);
  const nol = cekMemoriWallet({ asOf: KINI, pembeli: Array.from({ length: 20 }, (_, i) => pembeli(`Q${i}`, { tier: "C", nDinilai: 4, hitRate: 0.1, roiMedian: -0.5, profilAsOf: KINI - 1 })) });
  harap(nol.vonis === "GAGAL" && nol.nilai === 15 && nol.label === "PEMBELI_TANPA_JEJAK", "0 terbukti padahal semua berprofil = bukti NEGATIF → 15 GAGAL");
  const cukup = cekMemoriWallet({ asOf: KINI, pembeli: [hebat("H1"), hebat("H2"), hebat("H3"), hebat("H4"), ...Array.from({ length: 12 }, (_, i) => pembeli(`R${i}`))] });
  harap(cukup.vonis === "LOLOS" && cukup.nilai === 100, `4 dari 16 terbukti (pangsa 25 %) → ${cukup.nilai} LOLOS`);

  // (2) konsentrasi rute & pelengkap datar
  const satu = nilaiKonsentrasiRute([pool("0xP1", 300_000)]);
  harap(satu.nilai === 50 && satu.tanpaSinyal === true && /tanpa sinyal/.test(satu.bukti), "SATU pool → NETRAL 50 'tanpa sinyal' (RD-1: 90)");
  harap(nilaiKonsentrasiRute([pool("0xP1", 90_000), pool("0xP2", 10_000)]).nilai! > 60 && nilaiKonsentrasiRute([pool("0xP1", 9_000), pool("0xP2", 1_000)]).nilai! <= 45 && nilaiKonsentrasiRute([pool("0xP1", 40_000), pool("0xP2", 35_000), pool("0xP3", 30_000)]).nilai === 35, "≥ 2 pool: terkonsentrasi & sehat > 60 · pool utama tipis ≤ 45 · terpecah 35");
  harap(nilaiKonsentrasiRute(null).nilai === null && /DexScreener/.test(nilaiKonsentrasiRute(null).bukti), "pool tak tersedia → null + PENYEBAB tertulis");
  const sh = [titik(KINI - 3600e3, 1, 100_000, 1000), titik(KINI - 60_000, 1, 100_000, 1003)];
  harap(trenHolder(sh, KINI).nilai === 50 && trenHolder(sh, KINI).tanpaSinyal === true, "holder datar (+0,3 %) → 50 tanpa sinyal (RD-1: 55)");
  const sl = [titik(KINI - 2 * 3600e3, 1, 100_000, 1), titik(KINI - 60_000, 1, 101_000, 1)];
  harap(likuiditasDasar(sl, KINI).nilai === 70, "likuiditas $101k datar → 70 (tingkat saja; arah datar +0, RD-1: +8)");

  // (3) FIXTURE $Wire (robinhood, 19 Sep 18:03 WIB) — nilai PERSIS dari produksi
  const m = (kode: KodeMikro, nilai: number | null, vonis: HasilMikro["vonis"], label: string, bukti: string): HasilMikro => (nilai === null ? takTerukur(kode, KINI, bukti, {}, label) : hasilMikro(kode, KINI, { nilai, vonis, label, bukti, cakupan: 1, mentah: {} }));
  const wire = (mem: HasilMikro): Record<KodeMikro, HasilMikro> => ({
    absorpsi: m("absorpsi", 36, "WASPADA", "BUKAN_ABSORPSI", "tidak terpenuhi: volumeNaik, tekananBeli — harga −2,1 %, volume 0,6×, 74 wallet akumulasi"),
    reclaim: m("reclaim", 5, "GAGAL", "BREAKDOWN", "tutup di bawah support $244.0k (tembus 30.0 %) dan TIDAK direbut kembali"),
    efisiensiTurun: m("efisiensiTurun", 70, "LOLOS", "ABSORPSI", "jual terserap lebih baik"),
    reakumulasi: m("reakumulasi", null, "UNKNOWN", "UNKNOWN", "sisi CHART tidak lengkap: likuiditas tidak terukur"),
    memoriWallet: mem,
    rotasiWallet: m("rotasiWallet", null, "UNKNOWN", "UNKNOWN", "harga as-of tidak terbaca — 'harga tidak runtuh' tidak bisa dinilai"),
    migrasiLikuiditas: m("migrasiLikuiditas", 70, "LOLOS", "STABIL", "pool utama $61.0k → $60.2k (-1 %), total 1 pool $60.2k"),
    volumeTanpaHarga: m("volumeTanpaHarga", null, "UNKNOWN", "UNKNOWN", "harga as-of paruh jendela tidak terbaca"),
  });
  const nilaiDari = (mk: Record<KodeMikro, HasilMikro>, rute: number): Record<string, number | null> => ({ ...Object.fromEntries(Object.entries(mk).map(([k, v]) => [k, v.nilai])), konsentrasiRute: rute, memoriPasar: 35 });
  const lama = wire(m("memoriWallet", 100, "WASPADA", "JEJAK_TIPIS", "1 dari 432 pembeli independen terbukti profit"));
  // bobot RD-1 (rata 20, tanpa structure) direkonstruksi → membuktikan fixture = kasus produksi (skor 76 VALID_ENTRY)
  const rd1Skor = (70 * 20 + 90 * 20 + 100 * 20 + ((70 + 36) / 2) * 20) / 80;
  harap(Math.round(rd1Skor) >= 75, `fixture = kasus produksi: rumus RD-1 memberi ${rd1Skor.toFixed(1)} → VALID_ENTRY (bug yang dikeluhkan pemilik)`);
  const baruMw = wire(mw);
  const sWire = gerbangBintang5(hitungSkorEntry("robinhood", nilaiDari(baruMw, satu.nilai!)), baruMw);
  harap(sWire.skor !== null && sWire.skor < 55 && (sWire.aksi === "REJECT" || sWire.aksi === "WATCH") && sWire.veto!.some((v) => v.kode === "BREAKDOWN") && sWire.bintang5!.lolos.length === 1 && sWire.bintang5!.gagal.length === 1, `$Wire RD-2: skor ${sWire.skor} → ${sWire.aksi} (≤ WATCH) + VETO BREAKDOWN · ★5 ${sWire.bintang5!.teks}`);
  // (4) veto TIDAK bisa ditutup skor 90: semua nilai 95 kecuali reclaim BREAKDOWN, bahkan dengan nilai reclaim dipalsukan 95
  const tinggi = wire(m("memoriWallet", 95, "LOLOS", "PEMBELI_BERJEJAK", "x"));
  for (const k of ["absorpsi", "efisiensiTurun", "reakumulasi"] as KodeMikro[]) tinggi[k] = m(k, 95, "LOLOS", "OK", "x");
  const n95 = { absorpsi: 95, reclaim: 95, efisiensiTurun: 95, reakumulasi: 95, memoriWallet: 95, rotasiWallet: 95, migrasiLikuiditas: 95, volumeTanpaHarga: 95, konsentrasiRute: 95 };
  const sVeto = gerbangBintang5(hitungSkorEntry("robinhood", n95), tinggi);
  harap(sVeto.skor === 95 && sVeto.aksiSkor === "HIGH_CONVICTION" && sVeto.aksi === "WATCH" && /VETO BREAKDOWN/.test(sVeto.alasan), `skor ${sVeto.skor} (HIGH_CONVICTION) + reclaim BREAKDOWN → ${sVeto.aksi}: veto tidak bisa ditutup skor`);
  const distribusi = { ...tinggi, reclaim: m("reclaim", 90, "LOLOS", "RECLAIM", "x"), absorpsi: m("absorpsi", 36, "WASPADA", "BUKAN_ABSORPSI", "x"), volumeTanpaHarga: m("volumeTanpaHarga", 10, "GAGAL", "DISTRIBUSI", "x") };
  harap(gerbangBintang5(hitungSkorEntry("robinhood", n95), distribusi).aksi === "REJECT", "BUKAN_ABSORPSI + DISTRIBUSI → REJECT walau skor 95");
  const sehat = { ...tinggi, reclaim: m("reclaim", 90, "LOLOS", "RECLAIM", "x") };
  harap(gerbangBintang5(hitungSkorEntry("robinhood", n95), sehat, { mcKini: 80, slSkenario: [90, 100] }).aksi === "REJECT" && gerbangBintang5(hitungSkorEntry("robinhood", n95), sehat, { mcKini: 95, slSkenario: [90, 100] }).aksi === "HIGH_CONVICTION", "MC as-of di bawah SL SEMUA skenario T3 → REJECT; masih ada skenario sah → tidak diveto");
  // (5) batas syarat ★5
  const b5 = (v: Array<HasilMikro["vonis"]>): Record<KodeMikro, HasilMikro> => { const x = { ...sehat }; BINTANG5.forEach((k, i) => { x[k] = v[i] === "UNKNOWN" ? m(k, null, "UNKNOWN", "UNKNOWN", "data hilang") : m(k, 95, v[i]!, "X", "x"); }); return x; };
  const aksi = (v: Array<HasilMikro["vonis"]>): string => gerbangBintang5(hitungSkorEntry("robinhood", n95), b5(v)).aksi;
  harap(aksi(["LOLOS", "LOLOS", "LOLOS", "WASPADA", "UNKNOWN"]) === "HIGH_CONVICTION", "3 LOLOS · 0 GAGAL · 1 ❔ → lolos syarat (batas bawah)");
  harap(aksi(["LOLOS", "LOLOS", "LOLOS", "UNKNOWN", "UNKNOWN"]) === "SMALL_PROBE", "3 LOLOS tetapi 2 ❔ → turun ke SMALL_PROBE");
  harap(aksi(["LOLOS", "LOLOS", "WASPADA", "WASPADA", "WASPADA"]) === "SMALL_PROBE" && aksi(["LOLOS", "WASPADA", "WASPADA", "WASPADA", "WASPADA"]) === "WATCH", "2 LOLOS → SMALL_PROBE; 1 LOLOS → WATCH");
  harap(aksi(["LOLOS", "LOLOS", "LOLOS", "LOLOS", "GAGAL"]) === "WATCH", "4 LOLOS tetapi 1 ★5 GAGAL → bukan READY ENTRY, bukan probe → WATCH");
  harap(/syarat ★5/.test(gerbangBintang5(hitungSkorEntry("robinhood", n95), b5(["LOLOS", "LOLOS", "LOLOS", "UNKNOWN", "UNKNOWN"])).alasan), "penurunan aksi selalu beralasan tertulis");

  // (6) kartu: nilai + label + bukti, hitungan ★5, kontribusi, veto, alasan, PENYEBAB ❔
  const hWire: HasilRd = { mikro: baruMw, pelengkap: { likuiditasDasar: likuiditasDasar([], KINI), trenHolder: trenHolder([], KINI), memoriPasar: { kode: "memoriPasar", nilai: 35, bukti: "pernah lari 4.1×, kini −77 % dari puncak", mentah: {} }, konsentrasiRute: satu }, skor: sWire, lads: hitungLads({ demand: 36 }, null) };
  const kartu = kartuRunnerDetection({ symbol: "Wire", chain: "robinhood", ca: "0x15f3d1ba06aeeb26470bf4995305f58082a20859" }, hWire, akselerasiSkor([]), "rh_swap (on-chain penuh)");
  console.log(kartu.split("\n").map((x) => `     | ${x}`).join("\n"));
  harap(/\[36\] BUKAN_ABSORPSI/.test(kartu) && /volume 0,6×/.test(kartu) && /\[5\] BREAKDOWN/.test(kartu) && /★5: 1 LOLOS · 1 GAGAL · 2 ⚠️ · 1 ❔/.test(kartu), "kartu 🏃: tiap cek = ikon + [NILAI] + LABEL + bukti angka; baris hitungan ★5");
  harap(/🚫 VETO BREAKDOWN/.test(kartu) && /Alasan aksi:/.test(kartu) && /structure\* 5 × bobot 25 → \+/.test(kartu) && /cakupan/.test(kartu) && /PIPA-RD-3/.test(kartu), "kartu 🏃: veto aktif + alasan aksi + komponen × bobot → kontribusi + cakupan + versi");
  harap(/❔ likuiditas as-of tidak terbaca/.test(kartu) && /❔ harga as-of tidak terbaca/.test(kartu) && /❔ sisi CHART tidak lengkap: likuiditas tidak terukur/.test(kartu) && !/\[❔\] UNKNOWN\n   [^❔]/.test(kartu), "tiap ❔ membawa PENYEBAB");
  harap(kartu.length < 4000, `kartu muat satu pesan Telegram (${kartu.length} karakter)`);
  const hB = nilaiRunnerDetection(dataBagus());
  const ready = kartuReadyEntry({ symbol: "UJI", chain: "bsc", ca: "0xToken" }, hB, null, 20);
  harap(/★5: \d LOLOS · 0 GAGAL/.test(ready) && /Cek ★5 \(penentu\)/.test(ready) && /× bobot \d+ → \+/.test(ready) && /Veto aktif: tidak ada/.test(ready) && /Alasan aksi:/.test(ready) && (ready.match(/\[\d+\]/g) ?? []).length >= 6, "kartu 📐 READY ENTRY: nilai+bukti ★5, hitungan ★5, kontribusi komponen, veto, alasan");

  // (7) cadangan berjenjang harga & likuiditas
  const tl = titikDariLilin([{ ts: KINI - 4 * M15, open: 100, high: 101, low: 99, close: 100, vol: 1 }], KINI);
  harap(tl.nIsiMaju === 3 && tl.titik[tl.titik.length - 1]!.ts === KINI && tl.titik[tl.titik.length - 1]!.harga === 100, "lilin kosong (tanpa trade) diisi-maju → harga as-of TERBACA (dulu ❔ sesudah 20 menit)");
  harap(titikDariLilin([{ ts: KINI - 10 * M15, open: 1, high: 1, low: 1, close: 1, vol: 1 }], KINI).titik.every((x) => x.ts <= KINI - 5 * M15), "isi-maju dibatasi 4 bar — harga basi > 1 jam tetap ❔");
  const sw = titikSwapPerMenit([
    { ts: KINI - 120 * 60_000, pool: "P", quote: "WETH", jt: "1000", jq: "2", liq: "500" }, { ts: KINI - 120 * 60_000 + 5, pool: "LAIN", quote: "USDG", jt: "1", jq: "9", liq: "1" },
    { ts: KINI - 10 * 60_000, pool: "P", quote: "WETH", jt: "1000", jq: "8", liq: "500" }, { ts: KINI - 3 * 60_000, pool: "P", quote: "WETH", jt: "1000", jq: "8", liq: "500" }]);
  const ss = sisipSeriSwap([titik(KINI - 5 * 60_000, 400, 60_000, 1)], sw, KINI);
  const l2j = ss.seri.find((x) => x.ts <= KINI - 119 * 60_000)!;
  harap(sw.length === 3 && ss.nLiq === 2 && ss.seri.find((x) => x.ts > KINI - 4 * 60_000 && x.mc === null)!.liq === null && Math.abs(l2j.harga! - 100) < 1e-6 && Math.abs(l2j.liq! - 30_000) < 1e-6, "rh_swap → harga per menit dijangkarkan ke skala seri (400 → 100 dua jam lalu) + likuiditas PERKIRAAN L×√harga ($60k → $30k) hanya di celah");
  harap(sisipSeriSwap([], sw, KINI).nLiq === 0, "tanpa jangkar likuiditas USD → likuiditas TIDAK dikarang");
}

console.log("\nRunner Detection gabungan & registrasi versi");
{
  const h = nilaiRunnerDetection(dataBagus());
  console.log(`     skor ${h.skor.skor} ${h.skor.aksi} cakupan ${h.skor.cakupanPct} % · ${URUTAN_MIKRO.map((k) => `#${INFO_MIKRO[k].nomor}:${h.mikro[k].nilai ?? "❔"}`).join(" ")}`);
  harap(h.skor.skor !== null && h.skor.skor >= 75 && (h.skor.aksi === "VALID_ENTRY" || h.skor.aksi === "HIGH_CONVICTION"), "data sintetis bagus (BSC) → aksi ≥ VALID_ENTRY");
  const d2 = dataBagus(); d2.bin5 = []; d2.bin15 = [];
  const tanpaArus = nilaiRunnerDetection(d2);
  harap(tanpaArus.skor.aksi === "UNKNOWN" && tanpaArus.skor.wajibHilang.includes("buySellFlow"), "arus hilang → komponen wajib buySellFlow null → UNKNOWN (≠ lolos)");
  const sol = nilaiRunnerDetection(dataBagus("solana", "SoLToken"));
  harap(sol.mikro.migrasiLikuiditas.nilai === null && sol.mikro.migrasiLikuiditas.label === "TAK_BERLAKU", "#7 di Solana = null berlabel TAK_BERLAKU");
  harap((Object.keys(h.mikro) as KodeMikro[]).every((k) => typeof h.mikro[k].mentah === "object" && h.mikro[k].asOf === KINI), "tiap cek membawa mentah + asOf");
  const rd1 = ATURAN_BEKU.find((a) => a.versi === "PIPA-RD-1");
  harap(!!rd1 && rd1.aktif === false && rd1.nilai.rhRouteConcentration === 20 && VERSI_RD === "PIPA-RD-3" && aturanAktif("PIPA-RD")!.nilai.rhStructure === 25, "PIPA-RD-1 tetap TERDAFTAR (beku, nonaktif, nilai lama utuh); versi aktif = PIPA-RD-3 (bobot sama dengan RD-2)");
  for (const [n, v] of [["PIPA-RD", "PIPA-RD-3"], ["PIPA-GATE", "PIPA-GATE-2"], ["PIPA-KEBIJAKAN", "PIPA-KEBIJAKAN-1"]] as const) {
    const a = aturanAktif(n);
    harap(!!a && a.versi === v && a.dibekukanPada > Date.UTC(2026, 8, 19) && a.dibekukanPada < Date.UTC(2026, 8, 21), `${v} terdaftar & dibekukan 19–20 Sep 2026 (waktu nyata)`);
  }
  harap(new Set(ATURAN_BEKU.map((a) => a.versi)).size === ATURAN_BEKU.length, "tidak ada versi ganda di ATURAN_BEKU");
}

console.log(gagal ? `\n${gagal} UJI GAGAL` : "\nSEMUA UJI LULUS");
process.exit(gagal ? 1 : 0);
