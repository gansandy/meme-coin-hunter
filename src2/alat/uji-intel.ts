// UJI KARTU INTEL (25 Sep 2026): fungsi murni nilaiIntel/formatKartuIntel dengan data sintetis — TANPA jaringan/DB.
//   LOG_LEVEL=error npx tsx src2/alat/uji-intel.ts
import { nilaiIntel, formatKartuIntel, type IntelInput, type IntelBendera } from "../belajar/intel.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const cari = (bs: IntelBendera[], kode: string): IntelBendera | undefined => bs.find((x) => x.kode === kode);
const salin = (o: IntelInput): IntelInput => JSON.parse(JSON.stringify(o));

/** Baseline HIJAU realistis (semua gerbang lolos) — tiap uji mengubah satu cabang lewat salin(dasar()). */
function dasar(): IntelInput {
  return {
    keamanan: { honeypot: false, mintAktif: false, freezeAktif: false, pajakBeliPct: 2, pajakJualPct: 3 },
    holder: { top1NonLpPct: 1.2, top10Pct: 22 },
    pasar: { umurJam: 10, mcapUsd: 200_000, vol24hUsd: 300_000, vol1hUsd: 20_000, feeSol: 10 },
    akunX: { renameCount: 0, tweetDihapusCount: 0, tokenDibuatAkun: 1 },
    dev: { tokenDibuatCount: 2, statusCreator: "hold", funder: "FunderABC123", funderJedaDetik: 6 * 3600 },
    tiruan: { nTokenKlaster24j: 1, apakahPemimpin: true, poolAnomali: false },
    kol: { handleUnikBeli: 2, adaJual: false, koordinasiCepat: null, thesisTerakhir: "narasi kuat, holder inti tetap posting saat dip" },
    waktu: { chain: "solana", jamWib: 22 },
  };
}
const KOSONG: IntelInput = {
  keamanan: { honeypot: null, mintAktif: null, freezeAktif: null, pajakBeliPct: null, pajakJualPct: null },
  holder: { top1NonLpPct: null, top10Pct: null },
  pasar: { umurJam: null, mcapUsd: null, vol24hUsd: null, vol1hUsd: null, feeSol: null },
  akunX: { renameCount: null, tweetDihapusCount: null, tokenDibuatAkun: null },
  dev: { tokenDibuatCount: null, statusCreator: null, funder: null, funderJedaDetik: null },
  tiruan: { nTokenKlaster24j: null, apakahPemimpin: null, poolAnomali: null },
  kol: { handleUnikBeli: null, adaJual: null, koordinasiCepat: null, thesisTerakhir: null },
  waktu: { chain: "solana", jamWib: null },
};

console.log("== data hilang total → SEMUA bendera unknown (bukan hijau) ==");
{
  const h = nilaiIntel(KOSONG);
  uji("tidak ada bendera merah/kuning/hijau, semua unknown", h.ringkas.merah === 0 && h.ringkas.kuning === 0 && h.ringkas.hijau === 0 && h.ringkas.unknown === h.bendera.length && h.bendera.length > 0, h.ringkas);
  uji("setiap bendera level === 'unknown'", h.bendera.every((b) => b.level === "unknown"), h.bendera);
  uji("kolKoordinasi tidak muncul saat handleUnikBeli null (butuh >=3 dulu)", cari(h.bendera, "kolKoordinasi") === undefined);
}

console.log("== keamanan (PDF §2 gerbang) ==");
{
  const merah1 = salin(dasar()); merah1.keamanan.honeypot = true;
  uji("honeypot true → merah", cari(nilaiIntel(merah1).bendera, "honeypot")?.level === "merah");
  uji("honeypot false (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "honeypot")?.level === "hijau");
  uji("honeypot null → unknown", cari(nilaiIntel(KOSONG).bendera, "honeypot")?.level === "unknown");

  const merah2 = salin(dasar()); merah2.keamanan.mintAktif = true;
  uji("mint authority aktif → merah", cari(nilaiIntel(merah2).bendera, "mintFreeze")?.level === "merah");
  uji("mint & freeze dilepas (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "mintFreeze")?.level === "hijau");

  const merah3 = salin(dasar()); merah3.keamanan.pajakJualPct = 15;
  uji("pajak jual 15% > 10% → merah", cari(nilaiIntel(merah3).bendera, "pajak")?.level === "merah");
  uji("pajak 2-3% (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "pajak")?.level === "hijau");
}

console.log("== top holder (PDF §2: non-LP ≤3,5% kuning>10% merah; top10 >50% merah) ==");
{
  const kuning = salin(dasar()); kuning.holder.top1NonLpPct = 5;
  uji("top1 non-LP 5% (>3,5, ≤10) → kuning", cari(nilaiIntel(kuning).bendera, "holderTop1")?.level === "kuning");
  const merah = salin(dasar()); merah.holder.top1NonLpPct = 12;
  uji("top1 non-LP 12% (>10) → merah", cari(nilaiIntel(merah).bendera, "holderTop1")?.level === "merah");
  uji("top1 non-LP 1,2% (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "holderTop1")?.level === "hijau");
  uji("top1 non-LP null → unknown", cari(nilaiIntel(KOSONG).bendera, "holderTop1")?.level === "unknown");

  const top10Merah = salin(dasar()); top10Merah.holder.top10Pct = 60;
  uji("top10 60% > 50% → merah", cari(nilaiIntel(top10Merah).bendera, "holderTop10")?.level === "merah");
  uji("top10 22% (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "holderTop10")?.level === "hijau");
}

console.log("== umur muda vs volume/MC (PDF §2: VOL<80%MC muda=merah, VOL≥MC=hijau) ==");
{
  const merah = salin(dasar()); merah.pasar.umurJam = 2; merah.pasar.vol24hUsd = 50_000; merah.pasar.mcapUsd = 200_000; merah.pasar.vol1hUsd = null;
  uji("muda 2j, vol/MC 25% < 80% → merah (bundel)", cari(nilaiIntel(merah).bendera, "umurVolume")?.level === "merah");
  const kuning = salin(dasar()); kuning.pasar.umurJam = 2; kuning.pasar.vol24hUsd = 170_000; kuning.pasar.mcapUsd = 200_000;
  uji("muda 2j, vol/MC 85% (antara 80-100%) → kuning", cari(nilaiIntel(kuning).bendera, "umurVolume")?.level === "kuning");
  const hijauMuda = salin(dasar()); hijauMuda.pasar.umurJam = 2; hijauMuda.pasar.vol24hUsd = 250_000; hijauMuda.pasar.mcapUsd = 200_000;
  uji("muda 2j, vol ≥ MC → hijau", cari(nilaiIntel(hijauMuda).bendera, "umurVolume")?.level === "hijau");
  uji("umur 10j (baseline, gerbang tak berlaku) → hijau", cari(nilaiIntel(dasar()).bendera, "umurVolume")?.level === "hijau");
  uji("data kosong → unknown", cari(nilaiIntel(KOSONG).bendera, "umurVolume")?.level === "unknown");
}

console.log("== fee vs MC (PDF §2 & §13: 0,5 SOL / $15K MC) ==");
{
  const merah = salin(dasar()); merah.pasar.mcapUsd = 150_000; merah.pasar.feeSol = 1; // wajib 5 SOL
  uji("fee 1 SOL < 5 SOL wajib (MC $150K) → merah", cari(nilaiIntel(merah).bendera, "feeMc")?.level === "merah");
  const hijau = salin(dasar()); hijau.pasar.mcapUsd = 150_000; hijau.pasar.feeSol = 6;
  uji("fee 6 SOL ≥ 5 SOL wajib → hijau", cari(nilaiIntel(hijau).bendera, "feeMc")?.level === "hijau");
  uji("fee/MC null → unknown", cari(nilaiIntel(KOSONG).bendera, "feeMc")?.level === "unknown");
}

console.log("== akun X token (rename/hapus/pabrik) ==");
{
  const merah = salin(dasar()); merah.akunX.renameCount = 3;
  uji("rename 3x (≥2) → merah", cari(nilaiIntel(merah).bendera, "xRename")?.level === "merah");
  const kuning = salin(dasar()); kuning.akunX.renameCount = 1;
  uji("rename 1x → kuning", cari(nilaiIntel(kuning).bendera, "xRename")?.level === "kuning");
  uji("rename 0x (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "xRename")?.level === "hijau");

  const hapus = salin(dasar()); hapus.akunX.tweetDihapusCount = 2;
  uji("tweet dihapus 2 → kuning", cari(nilaiIntel(hapus).bendera, "xHapus")?.level === "kuning");
  uji("tweet dihapus 0 (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "xHapus")?.level === "hijau");

  const pabrik = salin(dasar()); pabrik.akunX.tokenDibuatAkun = 5;
  uji("akun X bikin 5 token (≥3) → merah (pabrik narasi)", cari(nilaiIntel(pabrik).bendera, "xPabrik")?.level === "merah");
  uji("akun X bikin 1 token (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "xPabrik")?.level === "hijau");
}

console.log("== dev (jumlah token, status, sumber dana) ==");
{
  const pabrik = salin(dasar()); pabrik.dev.tokenDibuatCount = 80;
  uji("dev bikin 80 token (≥50) → merah pabrik", cari(nilaiIntel(pabrik).bendera, "devPabrik")?.level === "merah");
  uji("dev bikin 2 token (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "devPabrik")?.level === "hijau");

  uji("status dev diketahui → hijau (info)", cari(nilaiIntel(dasar()).bendera, "devStatus")?.level === "hijau");
  uji("status dev tidak diketahui → unknown", cari(nilaiIntel(KOSONG).bendera, "devStatus")?.level === "unknown");

  const kuning = salin(dasar()); kuning.dev.funderJedaDetik = 600; // 10 mnt
  uji("dana dev → lahir token 10 mnt (<1 j) → kuning", cari(nilaiIntel(kuning).bendera, "devFunder")?.level === "kuning");
  uji("dana dev → lahir token 6 j (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "devFunder")?.level === "hijau");
}

console.log("== tiruan (katalis_token/katalis_klaster) ==");
{
  const kuning = salin(dasar()); kuning.tiruan.nTokenKlaster24j = 4; kuning.tiruan.apakahPemimpin = false;
  uji("4 token simbol sama, BUKAN pemimpin → kuning", cari(nilaiIntel(kuning).bendera, "tiruanPemimpin")?.level === "kuning");
  const hijauPemimpin = salin(dasar()); hijauPemimpin.tiruan.nTokenKlaster24j = 4; hijauPemimpin.tiruan.apakahPemimpin = true;
  uji("4 token simbol sama, PEMIMPIN → hijau", cari(nilaiIntel(hijauPemimpin).bendera, "tiruanPemimpin")?.level === "hijau");
  uji("tanpa tiruan (baseline, n=1) → hijau", cari(nilaiIntel(dasar()).bendera, "tiruanPemimpin")?.level === "hijau");

  const anomali = salin(dasar()); anomali.tiruan.poolAnomali = true;
  uji("pool anomali true → merah", cari(nilaiIntel(anomali).bendera, "tiruanPoolAnomali")?.level === "merah");
  uji("pool anomali false (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "tiruanPoolAnomali")?.level === "hijau");
}

console.log("== siapa di dalam: KOL (PDF §4/§13: poster jual = merah; bundel KOL = koordinasi) ==");
{
  const merah = salin(dasar()); merah.kol.handleUnikBeli = 3; merah.kol.adaJual = true;
  uji("3 KOL beli, sudah ADA yang jual → merah", cari(nilaiIntel(merah).bendera, "kolJual")?.level === "merah");
  uji("2 KOL beli, belum ada jual (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "kolJual")?.level === "hijau");
  const nol = salin(dasar()); nol.kol.handleUnikBeli = 0; nol.kol.adaJual = null;
  uji("0 KOL terpantau → hijau (bukan risiko, bukan unknown)", cari(nilaiIntel(nol).bendera, "kolJual")?.level === "hijau");
  uji("handleUnikBeli null → unknown", cari(nilaiIntel(KOSONG).bendera, "kolJual")?.level === "unknown");

  const koordinasi = salin(dasar()); koordinasi.kol.handleUnikBeli = 3; koordinasi.kol.koordinasiCepat = true;
  uji("≥3 KOL & koordinasiCepat true → kuning", cari(nilaiIntel(koordinasi).bendera, "kolKoordinasi")?.level === "kuning");
  const tersebar = salin(dasar()); tersebar.kol.handleUnikBeli = 3; tersebar.kol.koordinasiCepat = false;
  uji("≥3 KOL & tidak terkoordinasi → hijau", cari(nilaiIntel(tersebar).bendera, "kolKoordinasi")?.level === "hijau");
  uji("<3 KOL (baseline, 2) → bendera kolKoordinasi tidak muncul", cari(nilaiIntel(dasar()).bendera, "kolKoordinasi") === undefined);

  uji("thesis ada (baseline) → hijau", cari(nilaiIntel(dasar()).bendera, "kolThesis")?.level === "hijau");
  uji("thesis kosong → unknown", cari(nilaiIntel(KOSONG).bendera, "kolThesis")?.level === "unknown");
}

console.log("== jam WIB & chain (Solana malam 18-04 hijau, siang kuning; chain lain unknown) ==");
{
  const malam = salin(dasar()); malam.waktu.jamWib = 2;
  uji("02:00 WIB Solana (malam) → hijau", cari(nilaiIntel(malam).bendera, "jamWib")?.level === "hijau");
  const siang = salin(dasar()); siang.waktu.jamWib = 13;
  uji("13:00 WIB Solana (siang) → kuning", cari(nilaiIntel(siang).bendera, "jamWib")?.level === "kuning");
  const bsc = salin(dasar()); bsc.waktu.chain = "bsc"; bsc.waktu.jamWib = 22;
  uji("chain bsc → unknown (ambang hanya diuji Solana)", cari(nilaiIntel(bsc).bendera, "jamWib")?.level === "unknown");
}

console.log("== ringkas & urutan kartu teks ==");
{
  const h = nilaiIntel(dasar());
  uji("ringkas.teks memuat 4 ikon", /🔴\d+ 🟡\d+ 🟢\d+ ❔\d+/.test(h.ringkas.teks), h.ringkas.teks);
  uji("bendera terurut merah→kuning→hijau→unknown", h.bendera.every((b, i, arr) => i === 0 || ({ merah: 0, kuning: 1, hijau: 2, unknown: 3 }[arr[i - 1]!.level] <= { merah: 0, kuning: 1, hijau: 2, unknown: 3 }[b.level])));

  const teksBaseline = formatKartuIntel(h, { chain: "solana", ca: "CA_UJI" });
  uji("kartu baseline (banyak hijau) ≤ 25 baris", teksBaseline.split("\n").length <= 25, teksBaseline.split("\n").length);

  // Skenario terburuk: semua merah yang mungkin sekaligus — kartu tetap harus ≤ 25 baris (hijau/unknown dirangkum 1 baris).
  const burukInput = salin(dasar());
  burukInput.keamanan.honeypot = true; burukInput.keamanan.mintAktif = true; burukInput.keamanan.pajakJualPct = 20;
  burukInput.holder.top1NonLpPct = 15; burukInput.holder.top10Pct = 70;
  burukInput.pasar.umurJam = 1; burukInput.pasar.vol24hUsd = 10_000; burukInput.pasar.mcapUsd = 500_000; burukInput.pasar.vol1hUsd = null; burukInput.pasar.feeSol = 0.1;
  burukInput.akunX.renameCount = 5; burukInput.akunX.tokenDibuatAkun = 10;
  burukInput.dev.tokenDibuatCount = 200;
  burukInput.tiruan.poolAnomali = true;
  burukInput.kol.handleUnikBeli = 4; burukInput.kol.adaJual = true;
  const buruk = nilaiIntel(burukInput);
  const teksBuruk = formatKartuIntel(buruk, { chain: "solana", ca: "CA_UJI_BURUK" });
  uji("kartu terburuk (banyak merah) tetap ≤ 25 baris", teksBuruk.split("\n").length <= 25, teksBuruk.split("\n").length);
  uji("kartu terburuk mengandung baris disclaimer bukan keputusan beli", teksBuruk.includes("BUKAN keputusan beli"));
  uji("skor terburuk: merah ≥ 8", buruk.ringkas.merah >= 8, buruk.ringkas);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
