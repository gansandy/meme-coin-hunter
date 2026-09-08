import { getConfig } from "../config.js";
import type { SecurityReport } from "../collectors/types.js";
import type { TokenRow } from "../db/repos.js";
import { getSnapshots } from "../db/repos.js";

// Taksonomi flag risiko (diadaptasi dari kerangka penolakan MemeToro, lisensi MIT).
export type RiskFlag =
  | "HONEYPOT"
  | "PAJAK_TINGGI"
  | "MINTABLE"
  | "LP_TIDAK_TERKUNCI"
  | "HOLDER_TERKONSENTRASI"
  | "LIKUIDITAS_RENDAH"
  | "VOLUME_RENDAH"
  | "TERLALU_BARU"
  | "TERLALU_TUA"
  | "MCAP_DI_LUAR_BATAS"
  | "RAWAN_DUMP"
  | "FAKE_PUMP"
  | "HOLDER_TURUN"
  | "BOT_FARMING"
  | "DATA_KEAMANAN_TERBATAS"
  | "OWNER_BERBAHAYA"
  | "WASH_TRADING"
  | "RUG_RATIO_TINGGI"
  | "DEV_PEGANG_BANYAK"
  | "BUNDLE_TINGGI"
  | "RAT_WALLET_TINGGI"
  | "SNIPER_DOMINAN"
  | "TWITTER_GANTI_NAMA"
  | "DEV_SERIAL"
  | "TURNOVER_EKSTREM"
  | "HOLDER_BEKU_VOLUME_NAIK"
  | "NAMA_KAMPANYE_SPAM";

export interface RiskResult {
  hardReject: boolean; // bahaya keamanan (honeypot, LP, dll) → tolak total
  rejectReason: string | null;
  flags: RiskFlag[];
  // Kelayakan SINYAL terpisah dari penilaian: token dengan mcap/volume/likuiditas
  // di luar syarat TETAP dinilai skornya, tapi tidak boleh jadi sinyal beli.
  layakSinyal: boolean;
  alasanTidakLayak: string | null;
}

/**
 * DETEKSI FASE DISTRIBUSI — "holder berhenti bertambah tapi volume terus naik".
 *
 * Pelajaran dari MACRODUCK (rug 31 Agu 2026): pada jam terakhir sebelum LP ditarik,
 * jumlah holder membeku persis di 488 selama 75 menit sementara volume 24 jam naik
 * dari $494rb → $779rb. Tidak ada pembeli baru sama sekali, tapi volume meledak —
 * itu operator mencat tape sambil membagikan barangnya ke pemegang yang sudah ada.
 *
 * Jendela sengaja PENDEK (45 menit) supaya fase pertumbuhan awal tidak menutupi
 * fase pembekuan di ujung.
 */
export function deteksiDistribusi(tokenId: number): { terdeteksi: boolean; alasan: string | null } {
  // PELAJARAN DARI 1,5 HARI TANPA SINYAL. Versi lama menolak token skor 77 dengan
  // alasan "holder -3,9% tapi volume +88%". Dua cacat pengukuran:
  //  1. holder_count kita berasal dari sumber BERBEDA-BEDA (GMGN, GoPlus, feed)
  //     yang lazim selisih beberapa persen → "turun 3,9%" itu jitter, bukan jual.
  //  2. vol24h token berumur <24 jam NAIK DENGAN SENDIRINYA karena jendelanya
  //     masih terisi — "+88%" atau bahkan "+339.617%" (SETZ) hanyalah artefak.
  // Tanda tangan MACRODUCK yang sungguhan: holder BEKU PERSIS di 488 selama 75
  // menit (garis datar, bukan jitter) sementara volume bertambah ratusan ribu $.
  // Syarat sekarang: garis holder benar-benar rata (sebaran ≤1%) dan tambahan
  // volume yang berarti dalam DOLAR — bukan sekadar persentase.
  const snaps = getSnapshots(tokenId, Date.now() - 45 * 60_000);
  if (snaps.length < 4) return { terdeteksi: false, alasan: null };
  const a = snaps[0]!;
  const z = snaps[snaps.length - 1]!;
  if (z.ts - a.ts < 25 * 60_000) return { terdeteksi: false, alasan: null }; // rentang terlalu pendek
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

export function evaluateRisk(token: TokenRow, sec: SecurityReport): RiskResult {
  const cfg = getConfig();
  const flags: RiskFlag[] = [];
  let hardReject = false;
  let rejectReason: string | null = null;
  let layakSinyal = true;
  let alasanTidakLayak: string | null = null;

  const reject = (flag: RiskFlag, reason: string) => {
    flags.push(flag);
    if (!hardReject) {
      hardReject = true;
      rejectReason = reason;
    }
  };

  // Gagal syarat pasar ≠ bahaya: tetap dinilai, cuma tidak boleh jadi sinyal.
  const tidakLayak = (flag: RiskFlag, reason: string) => {
    flags.push(flag);
    if (layakSinyal) {
      layakSinyal = false;
      alasanTidakLayak = reason;
    }
  };

  // --- Data GMGN (kalau tersedia): honeypot/pajak/rug ratio/wash trading ---
  // Persentase GMGN kadang fraksi (0.05) kadang persen (5) — normalkan.
  const pct = (v: number | null | undefined): number | null =>
    v === null || v === undefined ? null : v <= 1 ? v * 100 : v;
  let g: Record<string, number | boolean | string | null> = {};
  if (token.gmgn_json) {
    try {
      g = JSON.parse(token.gmgn_json);
    } catch {}
  }
  if (cfg.risiko.tolakHoneypot && g.isHoneypot === 1) {
    reject("HONEYPOT", "GMGN menandai honeypot");
  }
  const gBuy = pct(g.buyTax as number | null);
  const gSell = pct(g.sellTax as number | null);
  if ((gBuy ?? 0) > cfg.risiko.maxPajakBeliJualPct || (gSell ?? 0) > cfg.risiko.maxPajakBeliJualPct) {
    reject("PAJAK_TINGGI", `Pajak versi GMGN > ${cfg.risiko.maxPajakBeliJualPct}%`);
  }
  if (g.isWashTrading === true) flags.push("WASH_TRADING");
  if (((g.rugRatio as number | null) ?? 0) > 0.3) flags.push("RUG_RATIO_TINGGI");
  if ((pct(g.devTeamHoldRate as number | null) ?? 0) > 30) flags.push("DEV_PEGANG_BANYAK");

  // Data GMGN OpenAPI: bundle (beli sekaligus banyak wallet saat launch),
  // rat wallet (wallet tikus dev), sniper dominan — semua tanda supply dikuasai insider.
  const bundle = pct(g.bundlerRate as number | null);
  const rat = pct(g.ratTraderRate as number | null);
  const sniper = pct(g.sniperRate as number | null);
  if ((bundle ?? 0) > 40) {
    reject("BUNDLE_TINGGI", `Bundle ${Math.round(bundle!)}% — supply dikuasai pembelian bundel saat launch`);
  } else if ((bundle ?? 0) > 20) {
    flags.push("BUNDLE_TINGGI");
  }
  if ((rat ?? 0) > 25) {
    reject("RAT_WALLET_TINGGI", `Rat wallet ${Math.round(rat!)}% — wallet tikus milik dev terlalu banyak`);
  } else if ((rat ?? 0) > 10) {
    flags.push("RAT_WALLET_TINGGI");
  }
  if ((sniper ?? 0) > 35) flags.push("SNIPER_DOMINAN");
  // Red flag X/Twitter: akun sering ganti nama = akun daur ulang scam sebelumnya;
  // satu akun sudah menerbitkan banyak token = dev serial (buat-buang).
  if (((g.twitterRenameCount as number | null) ?? 0) >= 2) flags.push("TWITTER_GANTI_NAMA");
  if (((g.devTokenCreatedCount as number | null) ?? 0) >= 5) flags.push("DEV_SERIAL");

  // --- Keamanan kontrak (data hilang = risiko, bukan lolos) ---
  const punyaDataGmgn = g.isHoneypot !== undefined && g.isHoneypot !== null;
  if (!sec.dataLengkap && !punyaDataGmgn) {
    flags.push("DATA_KEAMANAN_TERBATAS");
  }
  if (cfg.risiko.tolakHoneypot && sec.isHoneypot === true) {
    reject("HONEYPOT", "Terdeteksi honeypot (tidak bisa jual)");
  }
  const maxTax = cfg.risiko.maxPajakBeliJualPct;
  if ((sec.buyTaxPct ?? 0) > maxTax || (sec.sellTaxPct ?? 0) > maxTax) {
    reject("PAJAK_TINGGI", `Pajak beli/jual > ${maxTax}%`);
  }
  if (cfg.risiko.tolakMintable && sec.isMintable === true) {
    reject("MINTABLE", "Supply masih bisa dicetak (mint authority aktif)");
  }
  if (sec.canTakeBackOwnership === true) {
    reject("OWNER_BERBAHAYA", "Ownership bisa diambil kembali oleh developer");
  }
  // LP: di launchpad (Pump.fun, Flap, four.meme, o1, bankr) LP di-burn OTOMATIS oleh
  // protokol saat graduasi — field lock_percent selalu 0, jadi jangan dianggap bahaya.
  // Untuk token launchpad, pengaman sebenarnya = mint & freeze authority sudah dilepas.
  const launchpad = (g.launchpad as string | null) ?? null;
  // Sumber launchpad TIDAK HANYA dari field GMGN (sering kosong kalau token_info
  // tidak sempat diambil / rate limit). Kolom `source` token menyimpan feed asalnya
  // ("gmgn:pons_v2", "gmgn:Pump.fun", "gmgn:flap"), dan mint pump.fun di Solana
  // selalu berakhiran "pump". Tanpa ini 239 token ditolak "LP tidak terkunci" —
  // mayoritas token Robinhood dari launchpad Pons (termasuk ORBIO, likuiditas $218rb)
  // yang LP-nya, seperti pump.fun, dikelola protokol saat graduasi. Token Base/EVM
  // biasa dari pool Uniswap TANPA jejak launchpad tetap ditolak: di sana LP yang
  // tidak dikunci memang bisa ditarik dev.
  const polaLaunchpad = /pump|flap|four|meme|o1|bankr|bonk|moonshot|believe|pons/i;
  const dariLaunchpad =
    (!!launchpad && polaLaunchpad.test(launchpad)) ||
    polaLaunchpad.test((token.source ?? "").replace(/^gmgn:/i, "")) ||
    (token.chain === "solana" && /(pump|bonk)$/.test(token.address));

  if (cfg.risiko.wajibLpTerkunciAtauBurn && sec.lpLockedOrBurned === false) {
    if (dariLaunchpad) {
      // Pengaman pengganti: mint authority masih aktif = bahaya nyata
      if (sec.mintAuthority === true) {
        reject("MINTABLE", `Token ${launchpad} tapi mint authority masih aktif`);
      }
      // selain itu: LP dikelola protokol launchpad → aman, tidak ditolak
    } else if (sec.dataLengkap) {
      reject("LP_TIDAK_TERKUNCI", "Likuiditas tidak terkunci/di-burn (rawan rug)");
    } else {
      // data LP tidak lengkap → jangan tolak, cukup tandai berisiko
      flags.push("DATA_KEAMANAN_TERBATAS");
    }
  }
  // Top-10 ≥ 95% biasanya berarti supply masih di bonding curve / pool contract
  // (token belum graduasi), bukan konsentrasi whale. Itu ditangani filter likuiditas.
  const top10 = sec.top10HolderPct ?? 0;
  if (top10 > cfg.risiko.maxTop10HolderPct) {
    if (top10 >= 95) {
      tidakLayak("HOLDER_TERKONSENTRASI", "Supply masih di bonding curve (belum graduasi)");
    } else {
      reject("HOLDER_TERKONSENTRASI", `Top-10 holder pegang ${Math.round(top10)}% (> ${cfg.risiko.maxTop10HolderPct}%)`);
    }
  }

  // --- Syarat pasar (likuiditas/volume/umur/mcap): TIDAK menghapus penilaian,
  //     hanya menahan token agar tidak jadi sinyal beli (permintaan user) ---
  const liq = token.liquidity_usd ?? 0;
  const vol1h = token.vol1h_usd ?? 0;
  const mcap = token.mcap_usd ?? 0;

  if (liq < cfg.screener.likuiditasMinUsd) {
    tidakLayak("LIKUIDITAS_RENDAH", `Likuiditas $${Math.round(liq).toLocaleString("en")} di bawah syarat sinyal`);
  }
  if (vol1h < cfg.screener.volume1JamMinUsd) {
    tidakLayak("VOLUME_RENDAH", `Volume 1 jam $${Math.round(vol1h).toLocaleString("en")} di bawah syarat sinyal`);
  }
  const ageMs = token.pair_created_at ? Date.now() - token.pair_created_at : null;
  if (ageMs !== null) {
    if (ageMs < cfg.screener.umurMinMenit * 60_000) {
      tidakLayak("TERLALU_BARU", `Umur pair < ${cfg.screener.umurMinMenit} menit`);
    }
    if (ageMs > cfg.screener.umurMaksJam * 3_600_000) {
      tidakLayak("TERLALU_TUA", `Umur pair > ${cfg.screener.umurMaksJam} jam`);
    }
  }
  if (mcap > 0 && mcap > cfg.screener.mcapMaksUsd) {
    tidakLayak("MCAP_DI_LUAR_BATAS", "Market cap di atas batas strategi");
  }

  // --- Volume besar tapi likuiditas tipis = rawan dump (infografis #1) ---
  if (mcap > 0 && liq > 0 && (token.vol24h_usd ?? 0) / mcap > 1.5 && liq / mcap < 0.05) {
    flags.push("RAWAN_DUMP");
  }

  // --- TURNOVER (volume 24 jam ÷ likuiditas) ---
  // Pelajaran dari MACRODUCK: likuiditas terlihat sehat (40% MCAP) sampai detik
  // terakhir, tapi turnover memanjat 2× → 5× → 12× → 25× → 105× sebelum LP ditarik.
  // Pool sehat berputar beberapa kali sehari; puluhan kali = tape dicat / distribusi.
  const turnover = liq > 0 ? (token.vol24h_usd ?? 0) / liq : 0;
  if (turnover >= 40) {
    reject("TURNOVER_EKSTREM", `Volume 24 jam ${turnover.toFixed(0)}× likuiditas — pola distribusi/wash sebelum rug`);
  } else if (turnover >= 15) {
    flags.push("TURNOVER_EKSTREM");
  }

  // --- Fake pump & tren holder dari snapshot kita sendiri (infografis #6 & #8) ---
  const snaps = getSnapshots(token.id, Date.now() - 6 * 3_600_000);
  if (snaps.length >= 3) {
    const first = snaps[0]!;
    const last = snaps[snaps.length - 1]!;
    const priceRise =
      first.price_usd && last.price_usd ? (last.price_usd - first.price_usd) / first.price_usd : 0;
    const holderGrowth =
      first.holder_count && last.holder_count ? last.holder_count - first.holder_count : null;

    if (cfg.risiko.deteksiFakePump && priceRise > 0.5 && holderGrowth !== null && holderGrowth <= 0) {
      // harga naik >50% dalam ≤6 jam tapi holder tidak tumbuh → pump palsu
      flags.push("FAKE_PUMP");
      reject("FAKE_PUMP", "Harga naik cepat tapi holder tidak bertambah (indikasi fake pump)");
    }
    if (holderGrowth !== null && holderGrowth < 0 && snaps.length >= 4) {
      flags.push("HOLDER_TURUN");
    }
    if (
      holderGrowth !== null &&
      first.holder_count &&
      holderGrowth > Math.max(200, first.holder_count * 2)
    ) {
      // holder meledak tidak wajar dalam 6 jam → kemungkinan farming/bot
      flags.push("BOT_FARMING");
    }
  }

  // --- HOLDER BEKU SEMENTARA VOLUME NAIK (sinyal distribusi paling telak) ---
  // Pada MACRODUCK, holder berhenti persis di 488 selama 75 menit terakhir sementara
  // volume 24 jam naik dari $367rb → $791rb. Tidak ada pembeli baru, tapi volume
  // meledak = tape dicat sendiri sambil operator membagikan barangnya.
  const cek = deteksiDistribusi(token.id);
  if (cek.terdeteksi) {
    reject("HOLDER_BEKU_VOLUME_NAIK", cek.alasan!);
  }

  return { hardReject, rejectReason, flags: [...new Set(flags)], layakSinyal, alasanTidakLayak };
}
