import type { TokenFakta } from "../../fakta/fakta.js";
import { angka, type Konteks } from "../konteks.js";
import { lolos, tidakTahu, tolak, type Bendera, type HasilGerbang } from "../jenis.js";
import { getSnapshots } from "../../db/repos.js";

// GERBANG 5 — ALIRAN (volume itu nyata atau mesin? ada pembeli baru?)
//
// "Yang paling penting untuk ambil posisi sebenarnya adalah volume… selama masih
// ada volume dan new holder itu berarti tokennya sehat" — setuju, DENGAN syarat
// volumenya sungguhan. Riset: 21,4% transaksi pump.fun adalah wash trading, dan
// pada MACRODUCK volume terus naik sementara holder BEKU. Jadi yang dinilai adalah
// HUBUNGAN volume dan pembeli baru, bukan volume sendirian.

// --- Holder BEKU sementara volume naik = distribusi sebelum rug ---
// Dipakai juga sebagai THESIS STOP posisi terbuka (dagang/posisi.ts).
// Versi ketat: garis holder benar-benar rata (sebaran ≤1%, bukan jitter beda
// sumber) dan tambahan volume berarti dalam DOLAR (vol24h token muda naik dengan
// sendirinya karena jendelanya terisi — persentase saja menipu).
// `sejak` (opsional): jendela tidak boleh mulai sebelum momen ini — untuk thesis stop
// dipakai waktu ISI posisi, supaya yang diukur adalah pemburukan SESUDAH masuk
// (QUBY 3 Sep: order support terisi 15:27:04, ditutup 15:27:27 oleh jendela 42 menit
// yang seluruhnya terjadi sebelum terisi).
export function deteksiDistribusi(tokenId: number, sejak?: number): { terdeteksi: boolean; alasan: string | null } {
  const snaps = getSnapshots(tokenId, Math.max(Date.now() - 45 * 60_000, sejak ?? 0));
  if (snaps.length < 4) return { terdeteksi: false, alasan: null };
  const a = snaps[0]!;
  const z = snaps[snaps.length - 1]!;
  if (z.ts - a.ts < 25 * 60_000) return { terdeteksi: false, alasan: null };
  const holders = snaps.map((s) => s.holder_count).filter((h): h is number => h !== null && h > 0);
  if (holders.length < 4) return { terdeteksi: false, alasan: null };
  const hMin = Math.min(...holders);
  const hMax = Math.max(...holders);
  if (hMin < 50) return { terdeteksi: false, alasan: null };
  const sebaranPct = ((hMax - hMin) / hMin) * 100;
  const volAwal = a.vol24h_usd ?? 0;
  const volAkhir = z.vol24h_usd ?? 0;
  if (volAwal <= 0) return { terdeteksi: false, alasan: null };
  const volNaikPct = (volAkhir / volAwal - 1) * 100;
  const volTambahUsd = volAkhir - volAwal;
  if (sebaranPct <= 1 && volNaikPct >= 60 && volTambahUsd >= 15_000) {
    return {
      terdeteksi: true,
      alasan: `Holder BEKU di ${z.holder_count} (sebaran ${sebaranPct.toFixed(1)}% selama ${Math.round((z.ts - a.ts) / 60_000)} menit) tapi volume bertambah $${Math.round(volTambahUsd).toLocaleString("en")} (+${volNaikPct.toFixed(0)}%) — tidak ada pembeli baru, indikasi distribusi sebelum rug`,
    };
  }
  return { terdeteksi: false, alasan: null };
}

// --- Komponen skor: berapa dolar volume per satu holder baru (12 jam) ---
export function aliranHolderVolume(f: TokenFakta): { poin: number | null; ok: boolean | null; detail: string; volPerHolderBaru: number | null } {
  const snaps = f.snapshots;
  if (snaps.length < 3) return { poin: null, ok: null, detail: "belum cukup riwayat pantauan", volPerHolderBaru: null };
  const first = snaps[0]!;
  const last = snaps[snaps.length - 1]!;
  if (!first.holder_count || !last.holder_count) return { poin: null, ok: null, detail: "jumlah holder belum tercatat di riwayat", volPerHolderBaru: null };
  const holderBaru = last.holder_count - first.holder_count;
  const volNaik = Math.max(0, (last.vol24h_usd ?? 0) - (first.vol24h_usd ?? 0));
  if (holderBaru <= 0 && volNaik > 0) {
    return { poin: 0, ok: false, detail: `⚠️ holder mandek di ${last.holder_count} padahal volume naik $${Math.round(volNaik).toLocaleString("en")} — tidak ada pembeli baru`, volPerHolderBaru: null };
  }
  if (holderBaru > 0) {
    const v = volNaik / holderBaru;
    const poin = v < 2000 ? 15 : v < 8000 ? 11 : v < 20000 ? 6 : 2;
    return {
      poin, ok: v < 20000, volPerHolderBaru: v,
      detail: `+${holderBaru} holder baru, $${Math.round(v).toLocaleString("en")} volume per holder baru${v >= 20000 ? " ⚠️ terlalu mahal — indikasi volume palsu" : ""}`,
    };
  }
  return { poin: 3, ok: false, detail: `holder ${holderBaru} (stagnan/turun)`, volPerHolderBaru: null };
}

export function gerbangAliran(f: TokenFakta, _k: Konteks): HasilGerbang {
  const t = f.token;
  const g = f.gmgnJson;
  const bendera: Bendera[] = [];
  const hilang: string[] = [];
  const liq = t.liquidity_usd;
  const mcap = t.mcap_usd ?? 0;
  const vol24 = t.vol24h_usd;
  if (liq === null || vol24 === null) return tidakTahu("aliran", [liq === null ? "likuiditas" : "vol24h"]);

  const turnover = liq > 0 ? vol24 / liq : 0;
  const al = aliranHolderVolume(f);
  const bukti: Record<string, string | number | boolean | null> = {
    turnover: Math.round(turnover * 10) / 10,
    vol24hUsd: Math.round(vol24),
    likuiditasUsd: Math.round(liq),
    volPerHolderBaruUsd: al.volPerHolderBaru === null ? null : Math.round(al.volPerHolderBaru),
    holderBaruVsVolume: al.detail,
    volumeSisir: f.candles.length >= 15 ? f.ta.volumeSisir : null,
    botPct: angka(g.botDegenRate) === null ? null : Math.round((angka(g.botDegenRate)! <= 1 ? angka(g.botDegenRate)! * 100 : angka(g.botDegenRate)!)),
  };

  // --- Penolakan yang terbukti ---
  if (turnover >= 40) {
    return tolak("aliran", `Volume 24 jam ${turnover.toFixed(0)}× likuiditas — pola distribusi/wash sebelum rug (MACRODUCK: 2×→105× lalu LP ditarik)`, bukti, ["TURNOVER_EKSTREM"]);
  }
  if (f.candles.length >= 15 && f.ta.volumeSisir) {
    return tolak("aliran", "Volume seperti sisir (tinggi batang seragam) — volume mesin, bukan minat orang", bukti, ["VOLUME_SISIR"]);
  }
  const dist = deteksiDistribusi(t.id);
  if (dist.terdeteksi) {
    return tolak("aliran", dist.alasan!, bukti, ["HOLDER_BEKU_VOLUME_NAIK"]);
  }

  // --- Bendera (penalti skor, bukan tolak) ---
  if (turnover >= 15) bendera.push("TURNOVER_EKSTREM");
  if (mcap > 0 && liq > 0 && vol24 / mcap > 1.5 && liq / mcap < 0.05) bendera.push("RAWAN_DUMP");
  if (g.isWashTrading === true) bendera.push("WASH_TRADING");
  if ((angka(g.rugRatio) ?? 0) > 0.3) bendera.push("RUG_RATIO_TINGGI");
  // Holder meledak tidak wajar dalam ≤6 jam (≥300% dari ≥100) = farming/bot
  const s = f.snapshots;
  if (s.length >= 3) {
    const a = s[0]!;
    const z = s[s.length - 1]!;
    if ((a.holder_count ?? 0) >= 100 && z.holder_count && z.ts - a.ts <= 6 * 3_600_000 && z.holder_count / a.holder_count! >= 4) {
      bendera.push("BOT_FARMING");
    }
  }
  // DIVERGENSI HARGA/VOLUME EKSTREM (penalti dari formula RH-FOMO): volume 1/3
  // candle terakhir melonjak ≥3× dibanding 2/3 sebelumnya, tapi harga nyaris tidak
  // bergerak (|Δ| < 5%). Riset (arXiv:2507.01963): lonjakan volume >500% dengan
  // harga <5% = indikasi kuat wash trading. Dibedakan dari "penyerapan" yang
  // sehat: di sana harga naik bersama volume.
  if (f.candles.length >= 15) {
    const n = f.candles.length;
    const potong = Math.floor((n * 2) / 3);
    const awal = f.candles.slice(0, potong);
    const akhir = f.candles.slice(potong);
    const rataAwal = awal.reduce((s, c) => s + c.volume, 0) / awal.length;
    const rataAkhir = akhir.reduce((s, c) => s + c.volume, 0) / akhir.length;
    const hargaAwal = awal[awal.length - 1]!.close;
    const hargaAkhir = akhir[akhir.length - 1]!.close;
    if (rataAwal > 0 && hargaAwal > 0) {
      const lonjak = rataAkhir / rataAwal;
      const gerakPct = Math.abs((hargaAkhir - hargaAwal) / hargaAwal) * 100;
      bukti.lonjakanVolumeX = Math.round(lonjak * 10) / 10;
      bukti.gerakHargaPct = Math.round(gerakPct * 10) / 10;
      if (lonjak >= 3 && gerakPct < 5) bendera.push("DIVERGENSI_HARGA_VOLUME");
    }
  }
  // PENYERAPAN PENJUAL (kerangka trenching user): "siapa yang absorb ketika ada yang
  // sell?" Sell → −3% → diserap → reclaim = sehat; sell → −15% → pembeli hilang = lemah.
  // Dari candle: tiap penurunan close ≥3% dalam ≤2 candle dihitung sebagai "dip";
  // dip yang harganya kembali ke level sebelum dip dalam ≤5 candle = terserap.
  let ketPenyerapan = "";
  if (f.candles.length >= 15) {
    const c = f.candles;
    let dip = 0, terserap = 0, terdalamPct = 0;
    for (let i = 2; i < c.length; i++) {
      const dasar = Math.max(c[i - 2]!.close, c[i - 1]!.close);
      if (dasar <= 0) continue;
      const turunPct = (1 - c[i]!.close / dasar) * 100;
      if (turunPct < 3) continue;
      dip++;
      if (turunPct > terdalamPct) terdalamPct = turunPct;
      const jendela = c.slice(i + 1, i + 6);
      if (jendela.some((x) => x.close >= dasar)) terserap++;
      i += 1; // hindari menghitung dip yang sama dua kali
    }
    bukti.jumlahDip = dip;
    bukti.dipTerserap = terserap;
    bukti.dipTerdalamPct = Math.round(terdalamPct * 10) / 10;
    if (dip >= 2) {
      const rasio = terserap / dip;
      bukti.penyerapanPct = Math.round(rasio * 100);
      if (rasio >= 0.7) { bendera.push("PENYERAPAN_SEHAT"); ketPenyerapan = `; penyerapan sehat: ${terserap}/${dip} dip diserap pembeli`; }
      else if (rasio <= 0.3) { bendera.push("PENYERAPAN_LEMAH"); ketPenyerapan = `; penyerapan lemah: hanya ${terserap}/${dip} dip yang diserap (terdalam −${terdalamPct.toFixed(0)}%)`; }
      else ketPenyerapan = `; penyerapan ${terserap}/${dip} dip`;
    }
  }
  if (f.candles.length < 15) hilang.push("candle (uji volume sisir & penyerapan dilewati)");
  if (al.poin === null) hilang.push("riwayat holder (aliran dilewati)");

  return lolos(
    "aliran",
    `Turnover ${turnover.toFixed(1)}× likuiditas; ${al.detail}${ketPenyerapan}`,
    bukti,
    bendera,
    hilang,
  );
}
