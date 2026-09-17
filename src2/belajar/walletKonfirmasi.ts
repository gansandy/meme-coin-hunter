import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getTokenById, normalizeAddress } from "../db/repos.js";
import { hitungRotasiHolder, type BarisHolder } from "../runner/metrik.js";
import { bangunPetaIdentitas, hargaSekitar, paramDariConfig, pembeliToken, profilBanyak, profilBanyakAsOf, walletHebatAsOf, type WalletProfilRow } from "./walletMemori.js";

// Wallet sebagai CONFIRMATION LAYER (rencana cari-runner §6, 10 Sep 2026).
// Kontrak dibekukan lebih dulu: Entry Score (src2/runner/skorMasuk.ts) memanggil kualitasWalletToken();
// bila datanya belum ada, kembalikan skor null supaya bobotnya dikeluarkan dari penyebut (pola hitungSkor).
// Implementasi (jalur B3, 10 Sep 2026): pembeli/pemegang token kini dikumpulkan dari wallet_token (hasil ingest
// wallet-memori: rh_tape/fomo_tx/kol_alert/kolfomo/gmgn/wb_tape/mikro) DITAMBAH sumber hidup yang mungkin belum
// tercerna kursor (mikro_wallet, rh_tape, fomo_wallet_tx, kol_alert via peta handle→wallet) dan pemegang teratas
// (holders_json kini / holder_snapshots ≤ tsKini), lalu di-join ke wallet_profil. Skor 0–100:
//   dikenal 40 (tier A 20 / B 10 / C 3 per wallet, X tidak dihitung) · repeat 20 (beli ≥2 & belum jual = menambah) ·
//   early 15 (masuk ≤ walletMemori.batasEarlyMenit[chain] setelah pair) · rotasi 15 (hitungRotasiHolder + pendatang
//   berkualitas + harga bertahan) · penalti −20 (sniper+bundler+fresh > 40 % dari gmgn_json −10, tier X hadir −10).
// Komponen tanpa data keluar dari penyebut. dataCukup = ≥1 wallet berprofil ATAU ≥3 pembeli + ada data mikro.
//
// 18 Sep 2026 (P0, kritik Astra — enam cacat semantik yang direproduksi dengan probe sintetis):
//   • komponen `dikenal` sekarang berarti DUKUNGAN AKTIF saja. Reputasi historis pindah ke `reputasi`, yang
//     ditampilkan tetapi TIDAK PERNAH masuk penyebut skor (wallet yang sudah keluar tidak lagi memberi bonus).
//   • `masihPegang = null` = retensi UNKNOWN ("observed buying"), bukan konfirmasi hold; tanpa satu pun retensi
//     terukur komponen dukungan keluar dari penyebut (bukan 0 yang menghukum, bukan nilai yang menaikkan).
//   • saldo (unit/USD) mengalahkan hitungan beli/jual: satu jual tidak lagi menghapus posisi.
//   • rotasi: `hargaBertahan = null` → konfirmasi harga UNKNOWN, komponen keluar (dulu memberi 15 penuh).
//   • tsKini diberikan → profil & daftar wallet hebat dibaca dari snapshot as-of ≤ tsKini (migrasi 078); tanpa
//     snapshot hasil diberi label `analisisSekarang` dan tidak sah sebagai bukti backtest kausal.
//   • independensi: wallet satu klaster pendanaan (funding/payer tape trenches) dihitung SATU, bukan banyak.
// Cache kv wq_<tokenId> 60 dtk (hanya untuk tsKini = sekarang). tsKini diberikan → hanya data ≤ tsKini (backtest).
// DB saja, target ≤ 50 ms.
// ---------------------------------------------------------------------------------------------
// SEMANTIK KEPEMILIKAN (perbaikan P0, kritik Astra 18 Sep 2026).
//
// Sebelumnya satu bendera `masihPegang` (true/false/null) dipakai sekaligus untuk dua pertanyaan yang BERBEDA:
//   (a) "apakah wallet ini punya rekam jejak bagus?"  → REPUTASI HISTORIS
//   (b) "apakah wallet ini sedang menopang posisi SEKARANG?" → DUKUNGAN AKTIF
// Akibatnya wallet yang sudah keluar tetap memberi bonus "dikenal", dan `masihPegang = null` (retensi TIDAK
// DIKETAHUI) dihitung sama dengan konfirmasi hold. Keduanya dipisah di sini:
//   • `reputasi`      — dari tier/skor_edge/daftar wallet hebat. TIDAK PERNAH masuk penyebut skor.
//   • `dukunganAktif` — hanya dari retensi yang benar-benar terukur. Tanpa bukti retensi komponennya KELUAR dari
//                       penyebut (unknown ≠ hold, dan unknown juga bukan hukuman).
export type RetensiWallet =
  | "menambah"        // saldo ada / belum ada jual teramati DAN beli berulang
  | "memegang"        // saldo ada (atau masihPegang=true) tanpa jual teramati
  | "berkurang"       // saldo masih ada tetapi sudah ada jual — SATU jual ≠ posisi habis
  | "keluar"          // saldo 0 / masihPegang=false
  | "beliTeramati"    // ada beli teramati, TIDAK ada bukti saldo → "observed buying", BUKAN "still holding"
  | "unknown";        // tidak ada bukti apa pun

export interface WalletDikenal {
  wallet: string; handle: string | null; tier: "A" | "B" | "C" | "X"; skorEdge: number; hitRate: number | null; nRunner: number; nToken: number;
  masukTs: number | null; masihPegang: boolean | null; sumber: string[];
  /** klasifikasi retensi eksplisit — dipakai kartu/dashboard supaya "observed buying" tidak dibaca "masih pegang". */
  retensi: RetensiWallet;
  /** sisa posisi terukur: unit token bila ada, kalau tidak nilai USD dari holder snapshot. null = tidak terukur. */
  sisaPosisi: number | null;
  sisaSatuan: "unit" | "usd" | null;
  /** id klaster pendanaan (funding/payer trenches). null = tidak diketahui — BUKAN berarti independen. */
  klasterDana: string | null;
}
export interface RepeatBuyer { wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; menambah: boolean; tier: string | null; retensi: RetensiWallet }
export interface EarlyWallet { wallet: string; menitSetelahPair: number; tier: string | null; usd: number | null }
export interface RotasiWallet {
  tsLama: number; tsBaru: number; keluar: number; masuk: number; masukBerkualitas: number; hargaBertahan: boolean | null;
  /** cohort masuk dan konfirmasi harga adalah DUA hal: cohort bisa terukur sementara harga belum. */
  hargaTerkonfirmasi: boolean | null;
}
export interface KomponenWallet { nilai: number; maks: number; adaData: boolean; catatan: string }
export interface Independensi {
  nPembeli: number;
  /** jumlah klaster pendanaan berbeda di antara pembeli yang klasternya DIKETAHUI. null = tidak ada data sama sekali. */
  nKlasterDikenal: number | null;
  nTanpaKlaster: number;
  catatan: string;
}
export interface KualitasWalletToken {
  skor: number | null; // 0–100; null = data belum cukup
  dataCukup: boolean;
  walletDikenal: WalletDikenal[];
  repeatBuyers: RepeatBuyer[];
  earlyWallets: EarlyWallet[];
  rotasi: RotasiWallet | null;
  komponen: Record<"dikenal" | "repeat" | "early" | "rotasi" | "penalti" | "reputasi", KomponenWallet>;
  /** REPUTASI HISTORIS cohort — boleh ditampilkan, tidak pernah menjadi bukti dukungan posisi saat ini. */
  reputasi: KomponenWallet;
  /** DUKUNGAN AKTIF (= komponen `dikenal`) — hanya dari retensi terukur. */
  dukunganAktif: KomponenWallet;
  retensi: Record<RetensiWallet, number>;
  independensi: Independensi;
  /** waktu snapshot profil yang dipakai (ms). null = tidak ada snapshot → lihat `analisisSekarang`. */
  asOf: number | null;
  /** true = profil/wallet-hebat dibaca dari keadaan SEKARANG → JANGAN dipakai sebagai bukti backtest kausal. */
  analisisSekarang: boolean;
  catatan: string[];
}
const KOMPONEN_KOSONG = (maks: number): KomponenWallet => ({ nilai: 0, maks, adaData: false, catatan: "belum ada data" });
const RETENSI_KOSONG = (): Record<RetensiWallet, number> => ({ menambah: 0, memegang: 0, berkurang: 0, keluar: 0, beliTeramati: 0, unknown: 0 });
const KOSONG = (catatan = "lapisan wallet: belum ada data"): KualitasWalletToken => ({
  skor: null, dataCukup: false, walletDikenal: [], repeatBuyers: [], earlyWallets: [], rotasi: null,
  komponen: {
    dikenal: KOMPONEN_KOSONG(40),
    repeat: KOMPONEN_KOSONG(20),
    early: KOMPONEN_KOSONG(15),
    rotasi: KOMPONEN_KOSONG(15),
    penalti: { nilai: 0, maks: 0, adaData: false, catatan: "" },
    reputasi: KOMPONEN_KOSONG(40),
  },
  reputasi: KOMPONEN_KOSONG(40),
  dukunganAktif: KOMPONEN_KOSONG(40),
  retensi: RETENSI_KOSONG(),
  independensi: { nPembeli: 0, nKlasterDikenal: null, nTanpaKlaster: 0, catatan: "belum ada data pendanaan" },
  asOf: null, analisisSekarang: true,
  catatan: [catatan],
});

// ---------------------------------------------------------------------------------------------
// Bagian MURNI: hitungKualitasWallet(masukan) — dipakai kualitasWalletToken() dan alat uji sintetis
// ---------------------------------------------------------------------------------------------
export interface PembeliMasukan {
  wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; masukTs: number | null; masihPegang: boolean | null; sumber: string[];
  /** sisa UNIT token yang masih dipegang. Bukti saldo MENGALAHKAN hitungan beli/jual (satu jual ≠ posisi habis). */
  unitSisa?: number | null;
  /** sisa nilai USD posisi (holder snapshot) — dipakai bila unit tidak tersedia. */
  usdSisa?: number | null;
  /** id klaster pendanaan (funding/payer). undefined/null = TIDAK DIKETAHUI, bukan "independen". */
  klasterDana?: string | null;
}
export interface MasukanKualitas {
  chain: string;
  pairTs: number | null;
  tsKini: number;
  batasEarlyMenit: number;
  pembeli: PembeliMasukan[];
  /** wallet → baris wallet_profil */
  profil: Map<string, WalletProfilRow>;
  rotasi: { tsLama: number; tsBaru: number; keluar: number; masuk: number; pendatang: string[] } | null;
  hargaBertahan: boolean | null;
  /** sniper + bundler + fresh (0..1) dari gmgn_json; null = tidak ada */
  rasioBuruk: number | null;
  adaMikro: boolean;
  /** handle (huruf kecil) yang lolos ambang wallet hebat (kv wallet_hebat_daftar) — beli kecil pun dihitung (12 Sep 2026) */
  walletHebat?: Set<string>;
  /** ms snapshot profil yang dipakai; null + analisisSekarang=true → hasil TIDAK sah untuk backtest kausal. */
  asOf?: number | null;
  analisisSekarang?: boolean;
}

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const tierDari = (p: WalletProfilRow | undefined): "A" | "B" | "C" | "X" | null => (p?.tier === "A" || p?.tier === "B" || p?.tier === "C" || p?.tier === "X" ? p.tier : null);

/** bobot dukungan aktif per tier (kalibrasi 10 Sep: A 10 / B 5 / C 1 → penuh butuh 4 A atau 8 B). */
const BOBOT_TIER: Record<"A" | "B" | "C", number> = { A: 10, B: 5, C: 1 };
/** berapa bagian bobot itu diberikan menurut retensi. `berkurang` = posisi mengecil tapi masih ada → separuh. */
const BOBOT_RETENSI: Record<RetensiWallet, number> = { menambah: 1, memegang: 1, berkurang: 0.5, keluar: 0, beliTeramati: 0, unknown: 0 };
/** retensi yang benar-benar TERUKUR (bukan tebakan). Tanpa satu pun ini, komponen dukungan keluar dari penyebut. */
const RETENSI_TERUKUR = new Set<RetensiWallet>(["menambah", "memegang", "berkurang", "keluar"]);

/**
 * MURNI: apa yang sebenarnya kita tahu tentang posisi wallet ini SEKARANG.
 *
 * Urutan bukti: saldo (unit > usd) MENGALAHKAN hitungan beli/jual. Cacat lama: `nJual >= nBeli` dianggap
 * "posisi habis", padahal satu jual bisa 1 % posisi; dan `masihPegang = null` dianggap konfirmasi hold.
 */
export function klasifikasiRetensi(p: PembeliMasukan): RetensiWallet {
  const unit = p.unitSisa ?? null, usd = p.usdSisa ?? null;
  const saldo = unit !== null && Number.isFinite(unit) ? unit : (usd !== null && Number.isFinite(usd) ? usd : null);
  if (saldo !== null) {
    if (saldo <= 0) return "keluar";
    if (p.nJual > 0) return "berkurang";               // saldo ada walau sudah menjual sebagian
    return p.nBeli >= 2 ? "menambah" : "memegang";
  }
  if (p.masihPegang === false) return "keluar";
  if (p.masihPegang === true) {
    if (p.nJual > 0) return "berkurang";               // BUKAN 0: bukti saldo tidak ditolak karena nJual ≥ nBeli
    return p.nBeli >= 2 ? "menambah" : "memegang";
  }
  return p.nBeli > 0 ? "beliTeramati" : "unknown";     // observed buying — retensi TIDAK DIKETAHUI
}

/** Kunci independensi: wallet satu klaster pendanaan = SATU pembeli independen, bukan banyak. */
const kunciKlaster = (p: PembeliMasukan): string => (p.klasterDana ? `k:${p.klasterDana}` : `w:${p.wallet}`);

export function hitungKualitasWallet(m: MasukanKualitas): KualitasWalletToken {
  const hasil = KOSONG();
  hasil.catatan = [];
  hasil.asOf = m.asOf ?? null;
  hasil.analisisSekarang = m.analisisSekarang ?? hasil.asOf === null;
  const pembeli = m.pembeli;
  const nBerprofil = pembeli.filter((p) => m.profil.has(p.wallet)).length;
  const retensiPer = new Map<string, RetensiWallet>();
  for (const p of pembeli) { const r = klasifikasiRetensi(p); retensiPer.set(p.wallet, r); hasil.retensi[r]++; }

  // --- REPUTASI (40, informatif) vs DUKUNGAN AKTIF (40, masuk skor sebagai komponen `dikenal`)
  let poinReputasi = 0, nA = 0, nB = 0, nC = 0, nX = 0;
  const poinAktifPerKlaster = new Map<string, number>();       // independensi: satu klaster → satu sumbangan
  for (const p of pembeli) {
    const pr = m.profil.get(p.wallet);
    const tier = tierDari(pr);
    if (!pr || !tier) continue;
    const ret = retensiPer.get(p.wallet) ?? "unknown";
    if (tier === "X") nX++;
    else {
      const bobot = BOBOT_TIER[tier];
      poinReputasi += bobot;                                    // rekam jejak: berlaku walau sudah keluar
      if (tier === "A") nA++; else if (tier === "B") nB++; else nC++;
      const aktif = bobot * BOBOT_RETENSI[ret];                 // dukungan: hanya bila retensinya terukur
      if (aktif > 0) {
        const k = kunciKlaster(p);
        poinAktifPerKlaster.set(k, Math.max(poinAktifPerKlaster.get(k) ?? 0, aktif));
      }
    }
    hasil.walletDikenal.push({
      wallet: p.wallet, handle: p.handle ?? pr.handle, tier, skorEdge: pr.skor_edge ?? 0, hitRate: pr.hit_rate,
      nRunner: pr.n_runner, nToken: pr.n_token, masukTs: p.masukTs, masihPegang: p.masihPegang, sumber: p.sumber,
      retensi: ret,
      sisaPosisi: p.unitSisa ?? p.usdSisa ?? null,
      sisaSatuan: p.unitSisa !== null && p.unitSisa !== undefined ? "unit" : (p.usdSisa !== null && p.usdSisa !== undefined ? "usd" : null),
      klasterDana: p.klasterDana ?? null,
    });
  }
  hasil.walletDikenal.sort((a, b) => b.skorEdge - a.skorEdge);
  if (hasil.walletDikenal.length > 30) hasil.walletDikenal.length = 30;
  // WALLET HEBAT (12 Sep 2026): handle yang lolos penilaian on-chain ikut beli (ukuran berapa pun) → +8, maks 16.
  // 18 Sep 2026: itu REPUTASI. Dukungan aktif hanya diberikan bila retensinya terukur.
  let nHebat = 0, poinHebatAktif = 0;
  if (m.walletHebat && m.walletHebat.size) {
    for (const p of pembeli) {
      if (!p.handle || !m.walletHebat.has(p.handle.toLowerCase())) continue;
      nHebat++;
      poinHebatAktif += 8 * BOBOT_RETENSI[retensiPer.get(p.wallet) ?? "unknown"];
    }
  }
  poinReputasi += Math.min(16, nHebat * 8);
  const poinAktif = [...poinAktifPerKlaster.values()].reduce((a, b) => a + b, 0) + Math.min(16, poinHebatAktif);
  const nTerukur = pembeli.filter((p) => RETENSI_TERUKUR.has(retensiPer.get(p.wallet) ?? "unknown")).length;
  const ringkasRetensi = `pegang ${hasil.retensi.memegang + hasil.retensi.menambah}, berkurang ${hasil.retensi.berkurang}, keluar ${hasil.retensi.keluar}, beli-teramati ${hasil.retensi.beliTeramati}, unknown ${hasil.retensi.unknown}`;
  hasil.reputasi = {
    nilai: Math.min(40, poinReputasi), maks: 40, adaData: nBerprofil > 0 || nHebat > 0,
    catatan: `${(nHebat ? `${nHebat} wallet hebat; ` : "")}A ${nA}, B ${nB}, C ${nC}, X ${nX} — REPUTASI historis, bukan bukti wallet masih memegang`,
  };
  hasil.dukunganAktif = {
    nilai: Math.min(40, poinAktif), maks: 40, adaData: nTerukur > 0,
    catatan: nTerukur > 0
      ? `${nTerukur}/${pembeli.length} pembeli punya retensi terukur (${ringkasRetensi})`
      : `retensi TIDAK DIKETAHUI untuk seluruh ${pembeli.length} pembeli (${ringkasRetensi}) — komponen dikeluarkan dari penyebut`,
  };
  hasil.komponen.reputasi = hasil.reputasi;
  hasil.komponen.dikenal = hasil.dukunganAktif;
  // --- independensi (bukan skor; supaya "banyak pembeli" tidak dibaca sebagai banyak pembeli INDEPENDEN)
  const klasterDikenal = new Set(pembeli.filter((p) => p.klasterDana).map((p) => p.klasterDana as string));
  const nTanpaKlaster = pembeli.filter((p) => !p.klasterDana).length;
  hasil.independensi = {
    nPembeli: pembeli.length,
    nKlasterDikenal: klasterDikenal.size > 0 ? klasterDikenal.size : null,
    nTanpaKlaster,
    catatan: klasterDikenal.size > 0
      ? `${pembeli.length - nTanpaKlaster} pembeli berasal dari ${klasterDikenal.size} klaster pendanaan; ${nTanpaKlaster} tanpa data (independensi UNKNOWN)`
      : `tidak ada data funding/payer — independensi ${pembeli.length} pembeli UNKNOWN (bukan berarti independen)`,
  };
  // --- repeat (20) — ini tentang BELI BERULANG yang teramati, bukan tentang retensi
  let poinRepeat = 0, nMenambah = 0;
  for (const p of pembeli) {
    if (p.nBeli < 2) continue;
    const tier = tierDari(m.profil.get(p.wallet));
    const ret = retensiPer.get(p.wallet) ?? "unknown";
    const menambah = p.nJual === 0 && ret !== "keluar";        // saldo 0 → bukan "menambah" walau jual tak teramati
    if (menambah) { nMenambah++; poinRepeat += 7 + (tier === "A" || tier === "B" ? 3 : 0); } else poinRepeat += 2;
    hasil.repeatBuyers.push({ wallet: p.wallet, handle: p.handle, nBeli: p.nBeli, usdBeli: p.usdBeli, nJual: p.nJual, menambah, tier, retensi: ret });
  }
  hasil.repeatBuyers.sort((a, b) => Number(b.menambah) - Number(a.menambah) || b.nBeli - a.nBeli);
  hasil.komponen.repeat = { nilai: Math.min(20, poinRepeat), maks: 20, adaData: pembeli.length > 0, catatan: pembeli.length ? `${hasil.repeatBuyers.length} beli ≥2×, ${nMenambah} menambah tanpa jual` : "belum ada data" };
  // --- early (15)
  let poinEarly = 0;
  if (m.pairTs !== null && m.pairTs > 0) {
    for (const p of pembeli) {
      if (p.masukTs === null) continue;
      const menit = (p.masukTs - m.pairTs) / 60_000;
      if (menit < 0 || menit > m.batasEarlyMenit) continue;
      const tier = tierDari(m.profil.get(p.wallet));
      poinEarly += tier === "A" || tier === "B" ? 7.5 : 0; // 10 Sep 2026: wallet tanpa rekam jejak tidak lagi diberi poin early (token muda: semua pembeli 'early')
      hasil.earlyWallets.push({ wallet: p.wallet, menitSetelahPair: Math.round(menit * 10) / 10, tier, usd: p.usdBeli > 0 ? p.usdBeli : null });
    }
    hasil.earlyWallets.sort((a, b) => a.menitSetelahPair - b.menitSetelahPair);
    hasil.komponen.early = { nilai: Math.min(15, poinEarly), maks: 15, adaData: pembeli.some((p) => p.masukTs !== null), catatan: `${hasil.earlyWallets.length} wallet masuk ≤ ${m.batasEarlyMenit} mnt setelah pair` };
  } else hasil.komponen.early = { nilai: 0, maks: 15, adaData: false, catatan: "waktu lahir pair tidak diketahui" };
  // --- rotasi (15) — DUA hal terpisah: (i) cohort berkualitas masuk, (ii) harga BERTAHAN sesudah rotasi itu.
  // Cacat lama: `hargaBertahan !== false` membuat harga yang TIDAK DIKETAHUI (null) memberi 15 penuh, seolah
  // konfirmasi harga sudah terukur. Sekarang null = komponen konfirmasi harga UNKNOWN → keluar dari penyebut.
  if (m.rotasi) {
    const masukBerkualitas = m.rotasi.pendatang.filter((w) => { const t = tierDari(m.profil.get(w)); return t === "A" || t === "B"; }).length;
    const hargaTerkonfirmasi = m.hargaBertahan;
    let poin = 0;
    if (hargaTerkonfirmasi === true) {
      if (masukBerkualitas >= 1) poin = 15;
      else if (m.rotasi.masuk > m.rotasi.keluar) poin = 8;
      else if (m.rotasi.masuk > 0) poin = 5;
    }
    hasil.rotasi = { tsLama: m.rotasi.tsLama, tsBaru: m.rotasi.tsBaru, keluar: m.rotasi.keluar, masuk: m.rotasi.masuk, masukBerkualitas, hargaBertahan: m.hargaBertahan, hargaTerkonfirmasi };
    const cohort = `cohort masuk ${m.rotasi.masuk} (${masukBerkualitas} berkualitas), keluar ${m.rotasi.keluar}`;
    hasil.komponen.rotasi = hargaTerkonfirmasi === null
      ? { nilai: 0, maks: 15, adaData: false, catatan: `${cohort}; konfirmasi harga TIDAK DIKETAHUI → komponen dikeluarkan dari penyebut` }
      : { nilai: poin, maks: 15, adaData: true, catatan: `${cohort}, harga ${hargaTerkonfirmasi ? "bertahan" : "turun"}` };
  } else hasil.komponen.rotasi = { nilai: 0, maks: 15, adaData: false, catatan: "belum ada dua snapshot holder" };
  // --- penalti (−20)
  let penalti = 0; const alasan: string[] = [];
  if (m.rasioBuruk !== null && m.rasioBuruk > 0.4) { penalti -= 10; alasan.push(`sniper+bundler+fresh ${(m.rasioBuruk * 100).toFixed(0)}%`); }
  if (nX > 0) { penalti -= 10; alasan.push(`${nX} wallet tier X hadir`); }
  hasil.komponen.penalti = { nilai: penalti, maks: 0, adaData: m.rasioBuruk !== null || pembeli.length > 0, catatan: alasan.join("; ") };
  // --- skor
  const komp = [hasil.komponen.dikenal, hasil.komponen.repeat, hasil.komponen.early, hasil.komponen.rotasi].filter((c) => c.adaData);
  const maks = komp.reduce((a, c) => a + c.maks, 0);
  const nilai = komp.reduce((a, c) => a + c.nilai, 0);
  hasil.dataCukup = nBerprofil >= 1 || (pembeli.length >= 3 && m.adaMikro);
  hasil.skor = hasil.dataCukup && maks > 0 ? Math.round(clamp((nilai / maks) * 100 + penalti, 0, 100)) : null;
  if (!hasil.dataCukup) hasil.catatan.push(`data belum cukup: ${nBerprofil} wallet berprofil, ${pembeli.length} pembeli${m.adaMikro ? "" : ", tanpa mikro"}`);
  hasil.catatan.push(`komponen aktif ${komp.length}/4 (maks ${maks})${penalti ? `, penalti ${penalti}` : ""}`);
  hasil.catatan.push(`reputasi ${hasil.reputasi.nilai}/40 (historis, di luar skor) vs dukungan aktif ${hasil.dukunganAktif.nilai}/40${hasil.dukunganAktif.adaData ? "" : " (tak terukur)"}`);
  if (hasil.independensi.nKlasterDikenal !== null || hasil.independensi.nPembeli > 0) hasil.catatan.push(hasil.independensi.catatan);
  if (hasil.analisisSekarang) hasil.catatan.push("analisis SEKARANG: profil/wallet-hebat dibaca dari keadaan kini (tanpa snapshot as-of) — jangan dipakai sebagai bukti backtest kausal");
  else hasil.catatan.push(`profil as-of ${new Date(hasil.asOf ?? 0).toISOString()} (kausal)`);
  return hasil;
}

// ---------------------------------------------------------------------------------------------
// Pengumpul DB
// ---------------------------------------------------------------------------------------------
let petaCache: { pada: number; peta: ReturnType<typeof bangunPetaIdentitas> } | null = null;
function petaIdentitas(db: Database.Database): ReturnType<typeof bangunPetaIdentitas> {
  if (!petaCache || Date.now() - petaCache.pada > 5 * 60_000) petaCache = { pada: Date.now(), peta: bangunPetaIdentitas(db, paramDariConfig()) };
  return petaCache.peta;
}

interface Akum { wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; masukTs: number | null; masihPegang: boolean | null; usdSisa: number | null; klasterDana: string | null; sumber: Set<string> }

function rasioBurukDari(gmgnJson: string | null): number | null {
  if (!gmgnJson) return null;
  try {
    const g = JSON.parse(gmgnJson) as Record<string, unknown>;
    const ambil = (k: string): number | null => { const v = Number(g[k]); return Number.isFinite(v) ? (v > 1 ? v / 100 : v) : null; };
    const s = ambil("sniperRate"), b = ambil("bundlerRate"), f = ambil("freshWalletRate");
    if (s === null && b === null && f === null) return null;
    return (s ?? 0) + (b ?? 0) + (f ?? 0);
  } catch { return null; }
}

/** DB saja, tanpa RPC/GMGN. tsKini → hanya data ≤ tsKini (backtest); tanpa tsKini → cache kv wq_<tokenId> 60 dtk. */
export function kualitasWalletToken(tokenId: number, tsKini?: number): KualitasWalletToken {
  const mulai = Date.now();
  const kunciCache = `wq_${tokenId}`;
  if (tsKini === undefined) {
    try {
      const c = JSON.parse(kvGet(kunciCache) ?? "null") as { pada: number; hasil: KualitasWalletToken } | null;
      if (c && mulai - c.pada < 60_000) return c.hasil;
    } catch { /* cache rusak → hitung ulang */ }
  }
  const token = getTokenById(tokenId);
  if (!token) return KOSONG("token tidak dikenal");
  const db = getDb();
  const now = tsKini ?? mulai;
  const chain = token.chain;
  const ca = normalizeAddress(chain, token.address);
  const akum = new Map<string, Akum>();
  const ambil = (wallet: string, handle: string | null): Akum => {
    const w = wallet.startsWith("@") ? wallet.toLowerCase() : normalizeAddress(chain, wallet);
    let a = akum.get(w);
    if (!a) { a = { wallet: w, handle, nBeli: 0, usdBeli: 0, nJual: 0, masukTs: null, masihPegang: null, usdSisa: null, klasterDana: null, sumber: new Set() }; akum.set(w, a); }
    if (handle && !a.handle) a.handle = handle;
    return a;
  };
  // 1) wallet_token (hasil ingest wallet-memori — sudah dedup lintas sumber)
  for (const r of pembeliToken(chain, ca, tsKini, db)) {
    const a = ambil(r.wallet, r.handle);
    a.nBeli = Math.max(a.nBeli, r.n_beli); a.nJual = Math.max(a.nJual, r.n_jual); a.usdBeli = Math.max(a.usdBeli, r.usd_masuk ?? 0);
    if (r.masuk_ts !== null && (a.masukTs === null || r.masuk_ts < a.masukTs)) a.masukTs = r.masuk_ts;
    if (r.masih_pegang !== null) a.masihPegang = r.masih_pegang === 1;
    a.sumber.add(r.sumber ?? "wallet_token");
  }
  // 2) sumber hidup yang mungkin belum tercerna kursor (≤ 10 menit)
  let adaMikro = false;
  try {
    for (const r of db.prepare("SELECT wallet, n_beli, usd_beli, n_jual, first_ts FROM mikro_wallet WHERE token_id = ? AND n_beli > 0 AND (first_ts IS NULL OR first_ts <= ?)").all(tokenId, now) as Array<{ wallet: string; n_beli: number; usd_beli: number; n_jual: number; first_ts: number | null }>) {
      adaMikro = true;
      const a = ambil(r.wallet, null);
      a.nBeli = Math.max(a.nBeli, r.n_beli); a.nJual = Math.max(a.nJual, r.n_jual); a.usdBeli = Math.max(a.usdBeli, r.usd_beli);
      if (r.first_ts !== null && (a.masukTs === null || r.first_ts < a.masukTs)) a.masukTs = r.first_ts;
      a.sumber.add("mikro");
    }
  } catch { /* tabel belum ada */ }
  try {
    for (const r of db.prepare("SELECT wallet, handle, side, usd, ts_ms FROM rh_tape WHERE chain = ? AND lower(token) = ? AND ts_ms <= ? AND wallet IS NOT NULL ORDER BY ts_ms").all(chain, ca, now) as Array<{ wallet: string; handle: string | null; side: string | null; usd: number | null; ts_ms: number }>) {
      const a = ambil(r.wallet, r.handle);
      if (!a.sumber.has("rh_tape")) { a.sumber.add("rh_tape"); }
      if (a.sumber.has("wallet_token") || a.sumber.size > 1) continue; // sudah dihitung dari wallet_token
      if (r.side === "sell") a.nJual++; else { a.nBeli++; a.usdBeli += r.usd ?? 0; if (a.masukTs === null || r.ts_ms < a.masukTs) a.masukTs = r.ts_ms; }
    }
  } catch { /* tabel belum ada */ }
  try {
    for (const r of db.prepare("SELECT wallet, handle, usd, ts FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = ? AND verifikasi = 'beli' AND ts <= ?").all(chain, ca, now) as Array<{ wallet: string; handle: string | null; usd: number | null; ts: number }>) {
      const a = ambil(r.wallet, r.handle?.replace(/^KANDIDAT:/, "") ?? null);
      if (a.sumber.size > 0 && !a.sumber.has("fomo_tx")) { a.sumber.add("fomo_tx"); continue; }
      a.sumber.add("fomo_tx"); a.nBeli++; a.usdBeli += r.usd ?? 0;
      if (a.masukTs === null || r.ts < a.masukTs) a.masukTs = r.ts;
    }
  } catch { /* tabel belum ada */ }
  try {
    const peta = petaIdentitas(db);
    for (const r of db.prepare("SELECT handle, arah, size_usd, pada FROM kol_alert WHERE lower(ca) = ? AND (chain = ? OR chain IS NULL) AND pada <= ? ORDER BY pada").all(ca, chain, now) as Array<{ handle: string; arah: string; size_usd: number | null; pada: number }>) {
      const w = peta.walletDariHandle.get(`${chain}|${r.handle.toLowerCase()}`) ?? `@${r.handle.toLowerCase()}`;
      const a = ambil(w, r.handle);
      if (a.sumber.size > 0 && !a.sumber.has("kol_alert")) { a.sumber.add("kol_alert"); continue; }
      a.sumber.add("kol_alert");
      if (r.arah === "jual") a.nJual++; else { a.nBeli++; a.usdBeli += r.size_usd ?? 0; if (a.masukTs === null || r.pada < a.masukTs) a.masukTs = r.pada; }
    }
  } catch { /* tabel belum ada */ }
  // 3) pemegang teratas: holders_json (kini) atau holder_snapshots ≤ tsKini
  let holderRows: BarisHolder[] = [];
  try {
    holderRows = (db.prepare("SELECT ts, address, usd_value FROM holder_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, now - 60 * 60_000, now) as Array<{ ts: number; address: string; usd_value: number | null }>).map((h) => ({ ts: h.ts, address: h.address, usd: h.usd_value }));
  } catch { holderRows = []; }
  // SALDO = bukti retensi. Nilai USD pemegang dicatat supaya "satu jual" tidak lagi dibaca "posisi habis".
  if (tsKini === undefined && token.holders_json) {
    try {
      for (const h of JSON.parse(token.holders_json) as Array<{ address?: string; usd?: number | null; amount?: number | null }>) if (h.address) {
        const a = ambil(h.address, null); a.sumber.add("holders");
        if (a.masihPegang === null) a.masihPegang = true;
        const v = Number(h.usd ?? h.amount);
        if (Number.isFinite(v) && v > 0) a.usdSisa = Math.max(a.usdSisa ?? 0, v);
      }
    } catch { /* abaikan */ }
  } else if (holderRows.length) {
    const tsAkhir = holderRows[holderRows.length - 1]!.ts;
    for (const h of holderRows) if (h.ts === tsAkhir) {
      const a = ambil(h.address, null); a.sumber.add("holders");
      if (a.masihPegang === null) a.masihPegang = true;
      if (h.usd !== null && Number.isFinite(h.usd) && h.usd > 0) a.usdSisa = Math.max(a.usdSisa ?? 0, h.usd);
    }
  }
  // 3b) INDEPENDENSI: funding/payer dari tape trenches (arc/bsc). Wallet satu klaster pendanaan BUKAN banyak
  // pembeli independen. Chain lain belum punya sumbernya → klaster null = UNKNOWN, bukan "independen".
  if (chain === "arc" || chain === "bsc") {
    try {
      for (const r of db.prepare(`SELECT wallet, funding, payer FROM ${chain}_tape WHERE lower(token) = ? AND ts_ms <= ? AND wallet IS NOT NULL`).all(ca, now) as Array<{ wallet: string; funding: string | null; payer: string | null }>) {
        const a = akum.get(normalizeAddress(chain, r.wallet));
        if (!a) continue;
        const k = r.funding ?? r.payer;
        if (k && !a.klasterDana) a.klasterDana = String(k).toLowerCase();
      }
    } catch { /* tabel belum ada */ }
  }
  // 4) profil & rotasi
  const pembeli: PembeliMasukan[] = [...akum.values()].map((a) => ({ wallet: a.wallet, handle: a.handle, nBeli: a.nBeli, usdBeli: a.usdBeli, nJual: a.nJual, masukTs: a.masukTs, masihPegang: a.masihPegang, usdSisa: a.usdSisa, klasterDana: a.klasterDana, sumber: [...a.sumber] }));
  // AS-OF (kritik Astra P0): dengan tsKini kita menilai keadaan MASA LALU, jadi profil & daftar wallet hebat
  // harus dibaca dari snapshot ≤ tsKini. Tanpa snapshot hasilnya tetap dihitung tetapi DILABELI "analisis sekarang".
  // Hanya pembacaan HISTORIS yang butuh snapshot: pada tsKini ≈ sekarang, "keadaan kini" memang sudah kausal
  // (tidak ada informasi masa depan di dalamnya), dan memakai snapshot kemarin justru membuang profil terbaru.
  const historis = tsKini !== undefined && mulai - tsKini > 5 * 60_000;
  const alamat = pembeli.map((p) => p.wallet);
  let profil = new Map<string, WalletProfilRow>();
  let asOf: number | null = null, analisisSekarang = true;
  if (historis && tsKini !== undefined) {
    const snap = profilBanyakAsOf(chain, alamat, tsKini, db);
    if (snap.asOf !== null) { profil = snap.profil; asOf = snap.asOf; analisisSekarang = false; }
  }
  if (analisisSekarang) profil = profilBanyak(chain, alamat, db);
  const rot = hitungRotasiHolder(holderRows, now);
  let rotasi: MasukanKualitas["rotasi"] = null, hargaBertahan: boolean | null = null;
  if (rot) {
    const lama = new Set(holderRows.filter((h) => h.ts === rot.tsLama).map((h) => normalizeAddress(chain, h.address)));
    const pendatang = [...new Set(holderRows.filter((h) => h.ts === rot.tsBaru).map((h) => normalizeAddress(chain, h.address)))].filter((w) => !lama.has(w));
    rotasi = { tsLama: rot.tsLama, tsBaru: rot.tsBaru, keluar: rot.keluar, masuk: rot.masuk, pendatang };
    const hLama = hargaSekitar(db, tokenId, rot.tsLama, 15 * 60_000), hBaru = hargaSekitar(db, tokenId, rot.tsBaru, 15 * 60_000);
    hargaBertahan = hLama !== null && hBaru !== null ? hBaru >= 0.95 * hLama : null;
  }
  const cfg = getConfig().walletMemori;
  const pairTs = token.pair_created_at ?? null;
  let hebat = new Set<string>();
  if (!analisisSekarang && historis && tsKini !== undefined) {
    const h = walletHebatAsOf(tsKini, db);
    if (h.asOf !== null) hebat = h.handle; else { analisisSekarang = true; asOf = null; }
  }
  if (analisisSekarang) hebat = new Set(kvGetJson<string[]>("wallet_hebat_daftar", []).map((h) => h.toLowerCase()));
  const hasil = hitungKualitasWallet({ chain, pairTs, tsKini: now, batasEarlyMenit: cfg.batasEarlyMenit[chain] ?? 60, pembeli, profil, rotasi, hargaBertahan, walletHebat: hebat, rasioBuruk: rasioBurukDari((token as { gmgn_json?: string | null }).gmgn_json ?? null), adaMikro, asOf, analisisSekarang });
  const ms = Date.now() - mulai;
  if (ms > 50) hasil.catatan.push(`lambat: ${ms} ms`);
  if (tsKini === undefined) { try { kvSet(kunciCache, JSON.stringify({ pada: mulai, hasil })); } catch { /* abaikan */ } }
  return hasil;
}
