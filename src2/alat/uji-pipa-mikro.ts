// UJI PIPA FASE 2 — delapan cek mikro + skor entry + LADS v2 + akselerasi (PIPA-RD-1). MURNI, tanpa DB/jaringan.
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
import { INFO_MIKRO, URUTAN_MIKRO, type KodeMikro, type TierWallet } from "../pipa/mikro/tipe.js";
import { akselerasiSkor, aksiDari, BOBOT_BAKU, BOBOT_LADS, hitungLads, hitungSkorEntry, PEMETAAN, penaltiResponsHarga, TANPA_BOBOT, WAJIB, type KelasBobot } from "../pipa/skorMasuk.js";
import { nilaiRunnerDetection } from "../pipa/runnerDetection.js";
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
  harap(BOBOT_BAKU.solana.buySellFlow === 20 && BOBOT_BAKU.solana.walletQuality === 20 && BOBOT_BAKU.bsc.liquidityRegime === 25 && BOBOT_BAKU.bsc.holderRotation === 20 && BOBOT_BAKU.bsc.memory === 5 && Object.values(BOBOT_BAKU.robinhood).every((x) => x === 20), "bobot = dokumen pemilik (Solana 15/20/20/15/10/10/10 · BSC 25/20/15/15/10/10/5 · RH rata 20)");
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
  harap(rh.cakupanPct === 60 && rh.aksi === "VALID_ENTRY" && Math.abs(rh.skor! - 81.7) < 0.05 && hitungSkorEntry("arc", {}).kelas === "robinhood", "Robinhood: 3/5 komponen = 60 % cukup; #2 reclaim tampil tapi TIDAK berbobot; Arc memakai tabel RH");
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
  for (const [n, v] of [["PIPA-RD", "PIPA-RD-1"], ["PIPA-GATE", "PIPA-GATE-1"], ["PIPA-KEBIJAKAN", "PIPA-KEBIJAKAN-1"]] as const) {
    const a = aturanAktif(n);
    harap(!!a && a.versi === v && a.dibekukanPada > Date.UTC(2026, 8, 19) && a.dibekukanPada < Date.UTC(2026, 8, 20), `${v} terdaftar & dibekukan 19 Sep 2026 (waktu nyata)`);
  }
  harap(new Set(ATURAN_BEKU.map((a) => a.versi)).size === ATURAN_BEKU.length, "tidak ada versi ganda di ATURAN_BEKU");
}

console.log(gagal ? `\n${gagal} UJI GAGAL` : "\nSEMUA UJI LULUS");
process.exit(gagal ? 1 : 0);
