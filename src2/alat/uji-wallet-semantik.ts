// UJI REGRESI SEMANTIK WALLET — enam cacat yang direproduksi Astra (probe sintetis, 18 Sep 2026) plus tiga
// kontrak tambahan (as-of, identitas, independensi). TANPA jaringan, TANPA menyentuh DB.
//   npx tsx src2/alat/uji-wallet-semantik.ts
//
// Probe Astra (astra/usulan/probe-wallet-confirmation.mjs) sengaja MENEGASKAN perilaku yang salah supaya
// terbukti nyata; berkas ini kebalikannya — tiap kasus menegaskan perilaku yang BENAR sesudah perbaikan:
//
//   1. wallet yang sudah keluar (masihPegang=false) TIDAK memberi dukungan aktif; reputasinya tetap terlihat
//      (probe lama: komponen.dikenal = 8 dari bonus "wallet hebat" walau wallet sudah menjual habis);
//   2. masihPegang=null = retensi UNKNOWN, bukan konfirmasi hold (probe lama: +10 penuh untuk tier A);
//   3. SATU jual sesudah beli bukan berarti posisi habis; bukti saldo tidak boleh ditolak karena nJual ≥ nBeli
//      (probe lama: nilai 0 untuk wallet tier A yang justru dinyatakan masih memegang);
//   4. rotasi cohort berkualitas dengan hargaBertahan=null → konfirmasi harga UNKNOWN, bukan +15 penuh;
//   5. lima kali jual 1 unit dari posisi 100 unit = LIMA partial fill atas SATU posisi terbuka 95 unit
//      (probe lama: nTutup = 5, sehingga ambang "≥ 5 trade tutup" terpenuhi secara semu);
//   6. jual melebihi beli teramati → PnL bagian matched boleh, tetapi token itu BUKAN "token menang
//      tervalidasi" dan diberi label riwayatTidakLengkap (probe lama: nTokenUntung = 1).
//
//   7. as-of: snapshot hari D tidak boleh membaca hasil D+1;
//   8. identitas: chain + alamat PENUH — alamat Solana tidak boleh di-lowercase;
//   9. label bot berkelas + keyakinan (unknown ≠ terbukti manusia) dan independensi klaster pendanaan.
import { hitungKualitasWallet, klasifikasiRetensi, type MasukanKualitas, type PembeliMasukan } from "../belajar/walletKonfirmasi.js";
import { pilihSnapshotAsOf, type WalletProfilRow } from "../belajar/walletMemori.js";
import { klasifikasiWallet, pnlFifo, ringkasWallet, SARING_BAKU, type TradeWp } from "../belajar/walletProfit.js";
import { normalizeAddress } from "../db/repos.js";

let gagal = 0;
function harap(kondisi: boolean, pesan: string): void {
  console.log(`  ${kondisi ? "OK  " : "GAGAL"} ${pesan}`);
  if (!kondisi) gagal++;
}
const dekat = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

const T = Date.UTC(2026, 8, 18, 0, 0, 0);
const M = 60_000;

const profilA: WalletProfilRow = {
  chain: "test", wallet: "w-sintetis", handle: "sintetis", n_token: 10, n_dinilai: 10, n_runner: 8, n_menang: 8,
  hit_rate: 0.8, hit_runner: 0.5, roi_median: 0.6, roi_p25: 0, konsentrasi_untung: 0.2, entry_mcap_median: 100_000,
  entry_menit_median: 15, hold_median_menit: 90, exit_style: "bertahap", spray_index: 1, skor_edge: 80, tier: "A",
  sumber_json: null, catatan: null, diperbarui: T,
};
const pembeliDasar: PembeliMasukan = {
  wallet: "w-sintetis", handle: "sintetis", nBeli: 2, usdBeli: 100, nJual: 2, masukTs: null, masihPegang: false, sumber: [],
};
const dasar: MasukanKualitas = {
  chain: "test", pairTs: null, tsKini: T, batasEarlyMenit: 60,
  pembeli: [pembeliDasar], profil: new Map([["w-sintetis", profilA]]),
  rotasi: null, hargaBertahan: null, rasioBuruk: null, adaMikro: false,
};

console.log("\n── 1. wallet yang SUDAH KELUAR tidak memberi dukungan aktif ──");
{
  const keluar = hitungKualitasWallet({ ...dasar, walletHebat: new Set(["sintetis"]) });
  harap(keluar.retensi.keluar === 1, `retensi diklasifikasikan "keluar" (dapat ${JSON.stringify(keluar.retensi)})`);
  harap(keluar.dukunganAktif.nilai === 0, `dukungan aktif 0 walau wallet hebat + tier A (dapat ${keluar.dukunganAktif.nilai})`);
  harap(keluar.komponen.dikenal.nilai === 0, `komponen "dikenal" = dukungan aktif, bukan reputasi (dapat ${keluar.komponen.dikenal.nilai})`);
  harap(keluar.reputasi.nilai >= 18 && keluar.reputasi.adaData, `reputasi historis TETAP tampil: tier A 10 + hebat 8 (dapat ${keluar.reputasi.nilai})`);
  harap(keluar.dukunganAktif.adaData, "retensi 'keluar' adalah bukti terukur → komponen tetap di dalam penyebut dengan nilai 0");
  harap(keluar.walletDikenal[0]?.retensi === "keluar", "daftar wallet dikenal membawa label retensi eksplisit untuk kartu/dashboard");
}

console.log("\n── 2. masihPegang = null adalah UNKNOWN, bukan konfirmasi hold ──");
{
  const unknown = hitungKualitasWallet({ ...dasar, pembeli: [{ ...pembeliDasar, masihPegang: null, nBeli: 1, nJual: 0 }] });
  harap(unknown.retensi.beliTeramati === 1, `beli teramati tanpa bukti saldo → "beliTeramati" (observed buying), dapat ${JSON.stringify(unknown.retensi)}`);
  harap(unknown.dukunganAktif.nilai === 0, `tidak ada dukungan aktif dari retensi unknown (dapat ${unknown.dukunganAktif.nilai})`);
  harap(!unknown.dukunganAktif.adaData, "tanpa satu pun retensi terukur, komponen dukungan KELUAR dari penyebut (unknown bukan hukuman, bukan hadiah)");
  harap(unknown.reputasi.nilai === 10 && unknown.reputasi.adaData, `reputasi tier A tetap boleh tampil (dapat ${unknown.reputasi.nilai})`);
  harap(/TIDAK DIKETAHUI/.test(unknown.dukunganAktif.catatan), `catatan komponen menyatakan retensi TIDAK DIKETAHUI (${unknown.dukunganAktif.catatan})`);
  harap(unknown.catatan.some((c) => c.includes("dukungan aktif")), `ringkasan memisahkan reputasi dari dukungan aktif (${unknown.catatan.join(" | ")})`);
}

console.log("\n── 3. satu jual ≠ posisi habis; saldo mengalahkan hitungan beli/jual ──");
{
  const pegang = hitungKualitasWallet({ ...dasar, pembeli: [{ ...pembeliDasar, masihPegang: true, nBeli: 1, nJual: 1 }] });
  harap(pegang.retensi.berkurang === 1, `nBeli 1 / nJual 1 tetapi masih memegang → "berkurang" (dapat ${JSON.stringify(pegang.retensi)})`);
  harap(pegang.dukunganAktif.nilai > 0, `dukungan aktif TIDAK nol lagi (dapat ${pegang.dukunganAktif.nilai}; probe lama: 0)`);
  harap(dekat(pegang.dukunganAktif.nilai, 5), `posisi mengecil → separuh bobot tier A (dapat ${pegang.dukunganAktif.nilai})`);

  // bukti SALDO unit menang atas nJual ≥ nBeli
  harap(klasifikasiRetensi({ ...pembeliDasar, masihPegang: null, unitSisa: 95, nBeli: 1, nJual: 5 }) === "berkurang",
    "saldo 95 unit + 5 jual → berkurang, bukan keluar");
  harap(klasifikasiRetensi({ ...pembeliDasar, masihPegang: true, unitSisa: 0, nBeli: 1, nJual: 1 }) === "keluar",
    "saldo 0 mengalahkan masihPegang=true → keluar");
  harap(klasifikasiRetensi({ ...pembeliDasar, masihPegang: null, usdSisa: 120, nBeli: 3, nJual: 0 }) === "menambah",
    "saldo USD ada + beli berulang tanpa jual → menambah");
  harap(klasifikasiRetensi({ ...pembeliDasar, masihPegang: null, nBeli: 3, nJual: 0 }) === "beliTeramati",
    "tanpa unit/saldo, beli berulang tetap 'observed buying' — BUKAN 'still holding'");
}

console.log("\n── 4. rotasi: cohort masuk ≠ konfirmasi harga ──");
{
  const rot = { tsLama: T - 30 * M, tsBaru: T, keluar: 0, masuk: 1, pendatang: ["w-sintetis"] };
  const tanpaHarga = hitungKualitasWallet({ ...dasar, rotasi: rot, hargaBertahan: null });
  harap(tanpaHarga.komponen.rotasi.nilai === 0, `hargaBertahan null → 0, bukan 15 (dapat ${tanpaHarga.komponen.rotasi.nilai})`);
  harap(!tanpaHarga.komponen.rotasi.adaData, "konfirmasi harga UNKNOWN → komponen rotasi keluar dari penyebut");
  harap(tanpaHarga.rotasi?.masukBerkualitas === 1 && tanpaHarga.rotasi?.hargaTerkonfirmasi === null,
    "cohort masuk tetap tercatat terpisah dari konfirmasi harga");
  const denganHarga = hitungKualitasWallet({ ...dasar, rotasi: rot, hargaBertahan: true });
  harap(denganHarga.komponen.rotasi.nilai === 15 && denganHarga.komponen.rotasi.adaData,
    `harga benar-benar bertahan → 15 (dapat ${denganHarga.komponen.rotasi.nilai})`);
  const hargaTurun = hitungKualitasWallet({ ...dasar, rotasi: rot, hargaBertahan: false });
  harap(hargaTurun.komponen.rotasi.nilai === 0 && hargaTurun.komponen.rotasi.adaData, "harga turun → 0 DAN ikut penyebut (itu informasi, bukan ketidaktahuan)");
}

console.log("\n── 5. partial fill ≠ posisi tertutup ──");
{
  const t = (sisi: "beli" | "jual", ts: number, qty: number, usd: number, fee?: number): TradeWp => ({ token: "SYN", sisi, ts, qty, usd, fee: fee ?? null });
  const partial = pnlFifo([t("beli", T, 100, 100), ...Array.from({ length: 5 }, (_, i) => t("jual", T + (i + 1) * M, 1, 2))]);
  harap(partial.nTutup === 0, `beli 100 unit + 5× jual 1 unit → 0 posisi tertutup (dapat ${partial.nTutup}; probe lama: 5)`);
  harap(partial.nRealisasi === 5, `tetap 5 realisasi/partial fill (dapat ${partial.nRealisasi})`);
  harap(dekat(partial.perToken[0]!.unitTerbuka ?? -1, 95), `persediaan terbuka 95 unit (dapat ${partial.perToken[0]!.unitTerbuka})`);
  harap(dekat(partial.biayaTerbuka ?? -1, 95), `cost basis terbuka $95 (dapat ${partial.biayaTerbuka?.toFixed(2)})`);
  harap(partial.cakupanBiaya !== null && dekat(partial.cakupanBiaya, 5 / 100), `cakupan cost basis 5 % (dapat ${((partial.cakupanBiaya ?? 0) * 100).toFixed(1)} %)`);

  // ambang "≥ 5 trade tutup" memakai definisi baru
  const trades: TradeWp[] = [t("beli", T, 100, 200)];
  for (let i = 0; i < 6; i++) trades.push(t("jual", T + (i + 1) * 864e5, 1, 5));
  const r = ringkasWallet("robinhood", "0xparsial", trades, { saring: { ...SARING_BAKU, minTokenUntung: 1, minHariAktif: 1, minMenangPct: 0, ukuranMinUsd: 0 } });
  harap(r.alasanTolak !== null && /posisi tertutup TERVERIFIKASI 0/.test(r.alasanTolak), `enam partial fill TIDAK memenuhi ambang 5 posisi tertutup (dapat: ${r.alasanTolak})`);

  // posisi yang benar-benar rata tetap dihitung satu
  const rata = pnlFifo([t("beli", T, 100, 100), t("jual", T + M, 50, 75), t("jual", T + 2 * M, 50, 75)]);
  harap(rata.nTutup === 1 && rata.nRealisasi === 2, `dua jual yang MERATAKAN satu posisi = 1 posisi tertutup, 2 realisasi (dapat ${rata.nTutup}/${rata.nRealisasi})`);
  harap(dekat(rata.biayaTerbuka ?? -1, 0) && rata.cakupanBiaya === 1, "posisi rata → tidak ada persediaan terbuka, cakupan 100 %");
  harap(rata.nTutupVerifikasi === 1 && rata.nTutupPerkiraan === 0, "posisi rata dengan unit terbukti = TERVERIFIKASI");

  // FIFO memasukkan fee bila tersedia
  const berfee = pnlFifo([t("beli", T, 100, 100, 5), t("jual", T + M, 100, 120, 5)]);
  harap(dekat(berfee.pnl, 10), `fee ikut FIFO: (120−5) − (100+5) = 10 (dapat ${berfee.pnl.toFixed(2)})`);
  const tanpaFee = pnlFifo([t("beli", T, 100, 100), t("jual", T + M, 100, 120)]);
  harap(dekat(tanpaFee.pnl, 20), `tanpa fee tetap 20 — fee opsional, bukan asumsi (dapat ${tanpaFee.pnl.toFixed(2)})`);
}

console.log("\n── 6. jual tanpa beli teramati = riwayat tidak lengkap ──");
{
  const t = (sisi: "beli" | "jual", ts: number, qty: number, usd: number): TradeWp => ({ token: "SYN", sisi, ts, qty, usd });
  const u = pnlFifo([t("beli", T, 1, 1), t("jual", T + M, 2, 4)]);
  harap(u.perToken[0]!.jualTanpaBeli && u.perToken[0]!.riwayatTidakLengkap, "token dilabeli jualTanpaBeli + riwayatTidakLengkap");
  harap(dekat(u.pnl, 1), `PnL bagian matched tetap dihitung: 1 unit × ($2 − $1) = 1 (dapat ${u.pnl.toFixed(2)})`);
  harap(u.nTokenUntung === 0, `token itu BUKAN "token menang tervalidasi" (dapat ${u.nTokenUntung}; probe lama: 1)`);
  harap(u.nTokenRiwayatTidakLengkap === 1, `dihitung terpisah supaya terlihat di papan (dapat ${u.nTokenRiwayatTidakLengkap})`);
  // pembanding: riwayat lengkap tetap dihitung menang
  const lengkap = pnlFifo([t("beli", T, 2, 2), t("jual", T + M, 2, 4)]);
  harap(lengkap.nTokenUntung === 1 && lengkap.nTokenRiwayatTidakLengkap === 0, "riwayat lengkap → tetap dihitung sebagai token menang");
}

console.log("\n── 7. as-of: snapshot hari D tidak membaca hasil D+1 ──");
{
  const D = Date.UTC(2026, 8, 15, 0, 0, 0);
  const rows = [
    { wallet: "wA", as_of: D - 864e5, tier: "C" },
    { wallet: "wA", as_of: D, tier: "B" },
    { wallet: "wA", as_of: D + 864e5, tier: "A" },       // hasil yang baru matang BESOK
    { wallet: "wB", as_of: D + 3600e3, tier: "A" },      // wB baru punya profil sesudah D
  ];
  const padaD = pilihSnapshotAsOf(rows, D);
  harap(padaD.get("wA")?.tier === "B", `wA dinilai memakai snapshot D (tier B), bukan D+1 (dapat ${padaD.get("wA")?.tier})`);
  harap(!padaD.has("wB"), "wallet yang profilnya baru ada sesudah D tidak muncul sama sekali pada D");
  const padaD1 = pilihSnapshotAsOf(rows, D + 2 * 864e5);
  harap(padaD1.get("wA")?.tier === "A" && padaD1.get("wB")?.tier === "A", "dinilai belakangan → snapshot terbaru yang dipakai");
  // label wajib saat tidak ada snapshot sama sekali
  const kini = hitungKualitasWallet({ ...dasar, asOf: null, analisisSekarang: true });
  harap(kini.analisisSekarang && kini.catatan.some((c) => c.includes("analisis SEKARANG")),
    "tanpa snapshot as-of hasil DILABELI 'analisis sekarang' (tidak sah untuk backtest kausal)");
  const kausal = hitungKualitasWallet({ ...dasar, asOf: D, analisisSekarang: false });
  harap(!kausal.analisisSekarang && kausal.asOf === D, "dengan snapshot, hasil membawa as_of yang dipakai");
}

console.log("\n── 8. identitas: chain + alamat PENUH, Solana peka huruf ──");
{
  const sol = "EtD7Xq1PmZ3rJhKv9WuN4aBcDeFgHiJkLmNoPqRsTUHh3";
  harap(normalizeAddress("solana", sol) === sol, "alamat Solana TIDAK di-lowercase");
  harap(normalizeAddress("bsc", "0xAbCdEf") === "0xabcdef", "alamat EVM tetap huruf kecil (case-insensitive di chain itu)");
  // dua alamat Solana yang hanya beda huruf besar/kecil adalah DUA wallet berbeda
  const a = `${sol}`, b = sol.toLowerCase();
  const dua = hitungKualitasWallet({
    ...dasar,
    pembeli: [
      { ...pembeliDasar, wallet: a, masihPegang: true, nBeli: 1, nJual: 0 },
      { ...pembeliDasar, wallet: b, masihPegang: true, nBeli: 1, nJual: 0 },
    ],
    profil: new Map([[a, { ...profilA, wallet: a }]]),
  });
  harap(dua.walletDikenal.length === 1 && dua.walletDikenal[0]!.wallet === a,
    `hanya alamat dengan huruf PERSIS yang cocok dengan profilnya (dapat ${dua.walletDikenal.length} cocok)`);
  harap(dua.independensi.nPembeli === 2, "keduanya tetap terhitung sebagai dua alamat berbeda, tidak digabung diam-diam");
}

console.log("\n── 9. label bot berkelas + independensi klaster pendanaan ──");
{
  const t = (token: string, sisi: "beli" | "jual", ts: number): TradeWp => ({ token, sisi, ts, qty: 1, usd: 100 });
  const sepi = klasifikasiWallet([t("A", "beli", T), t("A", "jual", T + 30 * M)]);
  harap(sepi.kelas === "unknown" && sepi.keyakinan === 0, `tanpa bukti otomasi → kelas unknown, keyakinan 0 (dapat ${sepi.kelas}/${sepi.keyakinan})`);
  harap(/BUKAN berarti non-bot/.test(sepi.alasan), "alasannya menyatakan eksplisit bahwa sisanya BUKAN otomatis non-bot");
  const kilat: TradeWp[] = [];
  for (let i = 0; i < 4; i++) { kilat.push(t(`T${i}`, "beli", T + i * 60e3)); kilat.push(t(`T${i}`, "jual", T + i * 60e3 + 2000)); }
  const bot = klasifikasiWallet(kilat);
  harap(bot.kelas === "bot" && bot.keyakinan >= 0.7, `empat balik < 10 dtk → bot dengan keyakinan tinggi (dapat ${bot.kelas}/${bot.keyakinan})`);
  const satu = klasifikasiWallet([t("A", "beli", T), t("A", "jual", T + 3000), t("B", "beli", T + 10 * M)]);
  harap(satu.kelas === "manusia-cepat", `satu balik cepat → manusia-cepat, bukan langsung bot (dapat ${satu.kelas})`);
  const router = klasifikasiWallet([t("A", "beli", T)], SARING_BAKU, { infra: true });
  harap(router.kelas === "agregator", `alamat infrastruktur → agregator, kelas tersendiri (dapat ${router.kelas})`);

  // independensi: tiga wallet dari SATU klaster pendanaan bukan tiga pembeli independen
  const bertiga: PembeliMasukan[] = ["w1", "w2", "w3"].map((w) => ({ ...pembeliDasar, wallet: w, masihPegang: true, nBeli: 1, nJual: 0, klasterDana: "treasury-x" }));
  const profil = new Map(bertiga.map((p) => [p.wallet, { ...profilA, wallet: p.wallet }]));
  const satuKlaster = hitungKualitasWallet({ ...dasar, pembeli: bertiga, profil });
  harap(dekat(satuKlaster.dukunganAktif.nilai, 10), `3 wallet satu klaster = 1 pembeli independen → 10, bukan 30 (dapat ${satuKlaster.dukunganAktif.nilai})`);
  harap(satuKlaster.independensi.nKlasterDikenal === 1, `independensi melaporkan 1 klaster untuk 3 wallet (dapat ${satuKlaster.independensi.nKlasterDikenal})`);
  const terpisah = hitungKualitasWallet({ ...dasar, pembeli: bertiga.map((p, i) => ({ ...p, klasterDana: `treasury-${i}` })), profil });
  harap(dekat(terpisah.dukunganAktif.nilai, 30), `tiga klaster berbeda → 30 penuh (dapat ${terpisah.dukunganAktif.nilai})`);
  const tanpaData = hitungKualitasWallet({ ...dasar, pembeli: bertiga.map((p) => ({ ...p, klasterDana: null })), profil });
  harap(tanpaData.independensi.nKlasterDikenal === null && /UNKNOWN/.test(tanpaData.independensi.catatan),
    "tanpa data funding/payer independensi dilaporkan UNKNOWN, bukan diasumsikan independen");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
