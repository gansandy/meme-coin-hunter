// ============================================================================
// KUALITAS VOLUME — tiga tipe volume (kerangka pemilik, 18 Sep 2026).
//
// Kalimat pemilik apa adanya:
//   (1) ORGANIK  = fee sebanding dengan volume, banyak wallet berbeda, chart naik seiring volume.
//   (2) WASH     = volume tinggi tapi fee sangat kecil, wallet yang sama saling jual-beli.
//   (3) BOT PUMP = volume meledak dalam detik tapi fee tidak sebanding, biasanya di detik pertama launch.
//
// KENAPA MODUL BARU, BUKAN MENAMBAL YANG LAMA. Satu-satunya cek wash yang kita punya adalah
// `keputusan/skorRug.ts` (turnover ≥ 40 × likuiditas + bendera `isWashTrading` GMGN). Riset J
// (`docs/riset/hasil-j.md` §3, baris 150) MENGUKUR saringan itu sebagai PERUSAK: −0,65 pp terhadap acuan
// bersih. Jadi definisi lama lemah — itu justru alasan menguji definisi yang bersandar pada mekanisme
// (fee, wallet, waktu, respons harga), bukan alasan menambah gerbang. Modul ini TIDAK menggantikan
// `skorRug.ts`; keduanya diukur berdampingan di `src2/alat/bt-volume.ts`.
//
// MODUL MURNI: tanpa DB, tanpa jaringan, tanpa jam dinding. Masukan = deret swap + deret kedalaman + umur pool.
// Kedalaman selalu dibaca lewat `keputusan/depthAsOf.ts` (depth yang DIKETAHUI pada awal jendela), bukan
// likuiditas terkini — pelajaran ABSORPSI-2.
//
// ATURAN UNKNOWN (Astra §4, dan perintah pemilik "tanpa data fee → UNKNOWN, jangan tebak"):
//   • Fee tidak diketahui  → `feeRasio = null`. TIDAK PERNAH diisi 0 dan tidak pernah dikarang dari tarif pool.
//   • Wallet tidak diketahui (mis. `arc_swap.pengirim` hanyalah ROUTER) → metrik wallet & sirkularitas null.
//   • Kedalaman tidak diketahui → metrik respons harga null.
//   • Cakupan bukti di bawah ambang → `kelas = "unknown"`. Diam lebih murah daripada label palsu.
//
// BATAS YANG HARUS DIBACA SEBELUM MEMAKAI ANGKA `feeRasio`:
//   Pada Uniswap V4 (Robinhood & Arc) `fee_ppm` adalah TARIF POOL yang tersimpan di tiap baris swap, bukan
//   fee yang diukur terpisah. Bila tarif itu konstan sepanjang pool, `fee terealisasi ÷ volume` secara
//   DEFINISI sama dengan tarif nominal dan rasionya selalu 1,00 — itu bukan bukti apa-apa. Karena itu
//   `feeRasio` hanya dianggap TERUKUR bila:
//     (a) pemanggil memberi `feeUsd` dari sumber INDEPENDEN (mis. fee yang benar-benar dikoleksi), atau
//     (b) tarif per swap BERVARIASI di dalam jendela (hook fee dinamis / rute lintas-tier), atau
//     (c) tarif per swap = 0 sementara tarif nominal pool > 0 — "volume ada, fee tidak ada" yang persis
//         digambarkan pemilik.
//   Selain itu `feeRasio = null` + alasan dicatat di `bukti`. Lihat `docs/riset/hasil-volume.md` §1.
// ============================================================================
import { depthAsOf, type TitikDepth } from "./depthAsOf.js";

// ---------------------------------------------------------------------------
// Masukan
// ---------------------------------------------------------------------------

/** Satu swap. `usd`/`wallet`/`harga` boleh null = UNKNOWN (BUKAN nol). */
export interface SwapVol {
  /** ms UTC. */
  ts: number;
  /** pemakai SESUNGGUHNYA. null = tidak terpetakan. JANGAN isi dengan router/pemanggil. */
  wallet: string | null;
  /** 1 = beli token, 0 = jual token. */
  arah: 1 | 0;
  /** nilai USD sisi quote; null = UNKNOWN. */
  usd: number | null;
  /** fee yang BENAR-BENAR dikoleksi pada swap ini (USD), dari sumber independen; null = tidak diukur. */
  feeUsd?: number | null;
  /** tarif fee yang dikenakan pada swap ini (ppm); null = tidak diketahui. */
  feePpm?: number | null;
  /** harga sesudah swap (USD, atau satuan relatif yang KONSISTEN dalam satu token); null = UNKNOWN. */
  harga?: number | null;
}

export interface MasukanVolume {
  swap: ReadonlyArray<SwapVol>;
  /** jendela TERTUTUP yang dinilai; swap di luar diabaikan. */
  t0: number;
  t1: number;
  /** deret kedalaman bertimestamp; dibaca as-of `t0` lewat `depthAsOf()`. Kosong = kedalaman UNKNOWN. */
  depth?: ReadonlyArray<TitikDepth>;
  /** ms lahir pool (pair_created_at / blok likuiditas pertama); null = umur UNKNOWN → bot_pump tak bisa diputuskan. */
  poolLahirPada?: number | null;
  /** tarif fee NOMINAL pool dalam ppm (arc/rh `fee_ppm` pool, pajak token Solana, dsb.); null = UNKNOWN. */
  feeNominalPpm?: number | null;
  /** dari mana tarif nominal itu diketahui — ikut ke `bukti` supaya angka tidak dianggap turun dari langit. */
  feeNominalSumber?: string | null;
  /** wallet yang SUDAH terlihat sebelum `t0` (union, bukan jumlah per bin); kosong = rasio wallet baru UNKNOWN. */
  walletSebelum?: ReadonlySet<string> | null;
  /** wallet → pendana (payer/funding dari trenches); dipakai menyatukan komponen graf. Kosong = tidak dipakai. */
  pendanaan?: ReadonlyMap<string, string> | null;
}

// ---------------------------------------------------------------------------
// Keluaran
// ---------------------------------------------------------------------------

export type KelasVolume = "organik" | "wash" | "bot_pump" | "unknown";

export interface MetrikVolume {
  nSwap: number;
  volUsd: number | null;
  volTerukurBagian: number;      // porsi swap yang punya USD (penyebut volume jujur)
  // fee
  feeUsd: number | null;
  feeRasio: number | null;       // (fee/volume) ÷ (nominal ppm / 1e6); 1,00 = persis nominal
  feeAlasanNull: string | null;
  // wallet
  walletUnik: number | null;
  walletPerSwap: number | null;  // |union wallet| ÷ jumlah swap ber-wallet
  walletBaruRasio: number | null;
  walletTerpetakanBagian: number;
  // sirkularitas
  sirkular: number | null;             // indeks 0..1 (maksimum dari bolak-balik & komponen graf, per volume)
  bolakBalikBagianVol: number | null;  // volume wallet yang beli & jual token sama ≥ N kali dalam jendela pendek
  pasanganTimbalBalik: number | null;  // jumlah pasangan wallet yang saling berlawanan berulang
  komponenTerbesarBagianVol: number | null;
  komponenTerbesarWallet: number | null;
  // waktu
  umurPoolMenit: number | null;
  bagianVolDetikPertama: number | null;  // porsi volume jendela dalam `botDetikPertama` detik pertama umur pool
  medianJedaDtk: number | null;
  burstMaksPerDetik: number;
  // harga ↔ volume (dinormalisasi kedalaman as-of t0)
  depthAwalUsd: number | null;
  dHargaPct: number | null;
  volPctDepth: number | null;
  gerakPerPctDepth: number | null;   // |poin-%| perubahan harga per 1 % kedalaman yang diperdagangkan
}

export interface HasilKualitasVolume {
  kelas: KelasVolume;
  /** 0–100 keyakinan pada kelas yang dipilih (bukan probabilitas kalibrasi). */
  skor: number;
  bukti: string[];
  /** 0–1: porsi keluarga bukti (fee / wallet / waktu / harga) yang benar-benar terukur. */
  cakupan: number;
  metrik: MetrikVolume;
  /** versi ambang beku yang dipakai — ikut dicatat pada tiap baris hasil. */
  versi: string;
}

// ---------------------------------------------------------------------------
// Ambang BEKU — nilai kembar terdaftar di `keputusan/aturanVersi.ts` (VOLUME-1).
// Mengubah salah satu angka WAJIB menaikkan versi di sana; kalau tidak, `versiEfektif()` menandainya `+drift`.
// ---------------------------------------------------------------------------
export interface OpsiVolume {
  minSwap: number;
  cakupanMin: number;
  sirkularDetik: number;
  sirkularMinUlang: number;
  maksTetangga: number;
  botDetikPertama: number;
  botBagianVolMin: number;
  botBurstMin: number;
  botUmurMaksMenit: number;
  washFeeRasioMaks: number;
  washWalletPerSwapMaks: number;
  washSirkularMin: number;
  washGerakMaks: number;
  organikWalletPerSwapMin: number;
  organikWalletBaruMin: number;
  organikFeeRasioMin: number;
  /**
   * Batas atas kewarasan `feeRasio`. Di atas ini, yang terukur bukan "fee lebih besar dari nominal" melainkan
   * TAKSIRAN NOMINAL-nya yang salah (hook fee dinamis: modus tarif tape ≠ tarif yang dibayar perdagangan biasa).
   * Sisi ATAS karena itu tidak pernah dihitung sebagai bukti "fee sebanding volume"; sisi BAWAH tetap dipakai.
   */
  feeRasioMasukAkalMaks: number;
  organikGerakMin: number;
}

export const OPSI_VOLUME: OpsiVolume = {
  minSwap: 30,
  cakupanMin: 0.5,
  sirkularDetik: 120,
  sirkularMinUlang: 2,
  maksTetangga: 40,
  botDetikPertama: 60,
  botBagianVolMin: 0.5,
  botBurstMin: 5,
  botUmurMaksMenit: 15,
  washFeeRasioMaks: 0.5,
  washWalletPerSwapMaks: 0.35,
  washSirkularMin: 0.35,
  washGerakMaks: 0.15,
  organikWalletPerSwapMin: 0.55,
  organikWalletBaruMin: 0.25,
  organikFeeRasioMin: 0.9,
  feeRasioMasukAkalMaks: 3,
  organikGerakMin: 0.3,
};

/** Nilai yang dipakai kode ini, untuk dibandingkan dengan baris beku VOLUME-1 (deteksi drift). */
export const NILAI_VOLUME: Record<string, number> = { ...OPSI_VOLUME };

// ---------------------------------------------------------------------------
// Bantuan
// ---------------------------------------------------------------------------

const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const a = s[m], b = s[m - 1];
  if (a === undefined) return null;
  return s.length % 2 ? a : b === undefined ? a : (a + b) / 2;
};

/** Volume USD sebuah swap; null bila tidak terukur (JANGAN dihitung nol). */
const usdAtau = (s: SwapVol): number | null => (typeof s.usd === "number" && Number.isFinite(s.usd) && s.usd >= 0 ? s.usd : null);

// ---------------------------------------------------------------------------
// Metrik fee
// ---------------------------------------------------------------------------

interface HasilFee { feeUsd: number | null; feeRasio: number | null; alasan: string | null; catatan: string[] }

/**
 * Fee terealisasi ÷ volume dibandingkan tarif NOMINAL pool.
 * Lihat "BATAS" di kepala berkas: tarif pool yang konstan TIDAK dihitung sebagai pengukuran.
 */
function metrikFee(sw: ReadonlyArray<SwapVol>, nominalPpm: number | null | undefined, sumber: string | null | undefined): HasilFee {
  const catatan: string[] = [];
  const berUsd = sw.filter((s) => usdAtau(s) !== null);
  const volUsd = berUsd.reduce((a, s) => a + (usdAtau(s) ?? 0), 0);
  if (!berUsd.length || volUsd <= 0) return { feeUsd: null, feeRasio: null, alasan: "volume USD tidak terukur", catatan };

  // (a) fee independen: hanya swap yang PUNYA feeUsd, dengan volume pasangannya sendiri sebagai penyebut.
  const indep = berUsd.filter((s) => typeof s.feeUsd === "number" && Number.isFinite(s.feeUsd));
  if (indep.length && typeof nominalPpm === "number" && nominalPpm > 0) {
    const f = indep.reduce((a, s) => a + (s.feeUsd ?? 0), 0);
    const v = indep.reduce((a, s) => a + (usdAtau(s) ?? 0), 0);
    if (v > 0) {
      catatan.push(`fee independen pada ${indep.length}/${berUsd.length} swap${sumber ? ` · nominal ${sumber}` : ""}`);
      return { feeUsd: f, feeRasio: (f / v) / (nominalPpm / 1e6), alasan: null, catatan };
    }
  }

  // (b)/(c) tarif per swap. Hanya sah bila BERVARIASI, atau nol padahal nominal > 0.
  const berPpm = berUsd.filter((s) => typeof s.feePpm === "number" && Number.isFinite(s.feePpm));
  if (!berPpm.length) return { feeUsd: null, feeRasio: null, alasan: "tarif fee per swap tidak diketahui", catatan };
  const tarif = new Set(berPpm.map((s) => s.feePpm as number));
  const volPpm = berPpm.reduce((a, s) => a + (usdAtau(s) ?? 0), 0);
  const feeUsd = berPpm.reduce((a, s) => a + (usdAtau(s) ?? 0) * ((s.feePpm as number) / 1e6), 0);
  const efektifPpm = volPpm > 0 ? (feeUsd / volPpm) * 1e6 : 0;

  if (typeof nominalPpm !== "number" || nominalPpm <= 0) {
    // tanpa nominal, "nol" tetap informatif: volume ada, fee tidak ada sama sekali.
    if (tarif.size === 1 && tarif.has(0)) {
      catatan.push("seluruh swap bertarif 0 ppm — volume tanpa fee (nominal pool tidak diketahui)");
      return { feeUsd: 0, feeRasio: 0, alasan: null, catatan };
    }
    return { feeUsd, feeRasio: null, alasan: "tarif nominal pool tidak diketahui", catatan };
  }
  if (tarif.size === 1 && !tarif.has(0) && Math.abs(efektifPpm - nominalPpm) < 1e-6) {
    return {
      feeUsd, feeRasio: null,
      alasan: `tarif pool konstan ${nominalPpm} ppm — rasio fee/volume tautologis, bukan pengukuran`,
      catatan,
    };
  }
  catatan.push(tarif.size > 1
    ? `tarif per swap bervariasi (${tarif.size} tingkat, efektif ${efektifPpm.toFixed(0)} ppm vs nominal ${nominalPpm} ppm)`
    : `tarif per swap ${efektifPpm.toFixed(0)} ppm vs nominal ${nominalPpm} ppm`);
  return { feeUsd, feeRasio: efektifPpm / nominalPpm, alasan: null, catatan };
}

// ---------------------------------------------------------------------------
// Metrik wallet & sirkularitas
// ---------------------------------------------------------------------------

interface HasilWallet {
  walletUnik: number | null;
  walletPerSwap: number | null;
  walletBaruRasio: number | null;
  terpetakanBagian: number;
  sirkular: number | null;
  bolakBalikBagianVol: number | null;
  pasanganTimbalBalik: number | null;
  komponenBagianVol: number | null;
  komponenWallet: number | null;
  catatan: string[];
}

function metrikWallet(sw: ReadonlyArray<SwapVol>, o: OpsiVolume,
  sebelum: ReadonlySet<string> | null | undefined, pendanaan: ReadonlyMap<string, string> | null | undefined): HasilWallet {
  const catatan: string[] = [];
  const ber = sw.filter((s): s is SwapVol & { wallet: string } => typeof s.wallet === "string" && s.wallet.length > 0);
  const terpetakanBagian = sw.length ? ber.length / sw.length : 0;
  if (!ber.length) {
    return {
      walletUnik: null, walletPerSwap: null, walletBaruRasio: null, terpetakanBagian: 0,
      sirkular: null, bolakBalikBagianVol: null, pasanganTimbalBalik: null, komponenBagianVol: null,
      komponenWallet: null, catatan: ["wallet tidak terpetakan (router ≠ wallet) — metrik wallet UNKNOWN"],
    };
  }

  // UNION wallet sepanjang jendela — bukan penjumlahan wallet unik antar bin (itu menggandakan orang yang sama).
  const unik = new Set(ber.map((s) => s.wallet));
  const walletPerSwap = unik.size / ber.length;
  const walletBaruRasio = sebelum && sebelum.size
    ? [...unik].filter((w) => !sebelum.has(w)).length / unik.size
    : null;
  if (walletBaruRasio === null) catatan.push("rasio wallet baru UNKNOWN (tidak ada daftar wallet sebelum jendela)");

  // volume per wallet (swap tanpa USD tidak dihitung — penyebut tetap volume terukur)
  const volPer = new Map<string, number>();
  let volTot = 0;
  for (const s of ber) {
    const u = usdAtau(s);
    if (u === null) continue;
    volPer.set(s.wallet, (volPer.get(s.wallet) ?? 0) + u);
    volTot += u;
  }

  // --- bolak-balik: wallet yang beli lalu jual (atau sebaliknya) token yang sama dalam jendela pendek, ≥ N kali.
  const perWallet = new Map<string, SwapVol[]>();
  for (const s of ber) {
    const a = perWallet.get(s.wallet);
    if (a) a.push(s); else perWallet.set(s.wallet, [s]);
  }
  const bolakBalik = new Set<string>();
  for (const [w, arr] of perWallet) {
    arr.sort((a, b) => a.ts - b.ts);
    let flip = 0;
    for (let i = 1; i < arr.length; i++) {
      const p = arr[i - 1], c = arr[i];
      if (!p || !c) continue;
      if (p.arah !== c.arah && c.ts - p.ts <= o.sirkularDetik * 1000) flip++;
    }
    if (flip >= o.sirkularMinUlang) bolakBalik.add(w);
  }
  const bolakBalikVol = [...bolakBalik].reduce((a, w) => a + (volPer.get(w) ?? 0), 0);
  const bolakBalikBagianVol = volTot > 0 ? bolakBalikVol / volTot : null;

  // --- pasangan timbal balik: A beli ⟷ B jual dan sebaliknya, berulang dalam jendela pendek.
  const urut = [...ber].sort((a, b) => a.ts - b.ts);
  const arah = new Map<string, number>();  // "A|B" → berapa kali A-beli berdekatan dengan B-jual
  for (let i = 0; i < urut.length; i++) {
    const a = urut[i];
    if (!a) continue;
    for (let j = i + 1; j < urut.length && j - i <= o.maksTetangga; j++) {
      const b = urut[j];
      if (!b) break;
      if (b.ts - a.ts > o.sirkularDetik * 1000) break;
      if (a.wallet === b.wallet || a.arah === b.arah) continue;
      const beli = a.arah === 1 ? a.wallet : b.wallet;
      const jual = a.arah === 1 ? b.wallet : a.wallet;
      const k = `${beli}|${jual}`;
      arah.set(k, (arah.get(k) ?? 0) + 1);
    }
  }
  let pasangan = 0;
  const sisi = new Map<string, Set<string>>();  // graf tak berarah
  const sambung = (x: string, y: string): void => {
    const sx = sisi.get(x) ?? new Set<string>(); sx.add(y); sisi.set(x, sx);
    const sy = sisi.get(y) ?? new Set<string>(); sy.add(x); sisi.set(y, sy);
  };
  const dilihat = new Set<string>();
  for (const [k, n] of arah) {
    const [a, b] = k.split("|");
    if (!a || !b) continue;
    const balik = arah.get(`${b}|${a}`) ?? 0;
    if (n >= o.sirkularMinUlang && balik >= o.sirkularMinUlang) {
      const kanon = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!dilihat.has(kanon)) { dilihat.add(kanon); pasangan++; sambung(a, b); }
    }
  }
  // funding cluster: wallet dengan pendana yang sama masuk komponen yang sama (bila datanya ada).
  if (pendanaan && pendanaan.size) {
    const perPendana = new Map<string, string[]>();
    for (const w of unik) {
      const p = pendanaan.get(w);
      if (!p) continue;
      const a = perPendana.get(p);
      if (a) a.push(w); else perPendana.set(p, [w]);
    }
    let nKlaster = 0;
    for (const [, ws] of perPendana) {
      if (ws.length < 2) continue;
      nKlaster++;
      const k0 = ws[0];
      if (!k0) continue;
      for (let i = 1; i < ws.length; i++) { const wi = ws[i]; if (wi) sambung(k0, wi); }
    }
    if (nKlaster) catatan.push(`${nKlaster} klaster pendanaan digabung ke graf`);
  }

  // komponen terhubung terbesar
  let komponenBagianVol: number | null = null, komponenWallet: number | null = null;
  if (sisi.size) {
    const sudahLihat = new Set<string>();
    for (const start of sisi.keys()) {
      if (sudahLihat.has(start)) continue;
      const antre = [start]; const komp: string[] = [];
      sudahLihat.add(start);
      while (antre.length) {
        const cur = antre.pop();
        if (cur === undefined) break;
        komp.push(cur);
        for (const nx of sisi.get(cur) ?? []) if (!sudahLihat.has(nx)) { sudahLihat.add(nx); antre.push(nx); }
      }
      const v = komp.reduce((a, w) => a + (volPer.get(w) ?? 0), 0);
      const bagian = volTot > 0 ? v / volTot : 0;
      if (komponenBagianVol === null || bagian > komponenBagianVol) { komponenBagianVol = bagian; komponenWallet = komp.length; }
    }
  }

  const kandidat = [bolakBalikBagianVol, komponenBagianVol].filter((x): x is number => x !== null);
  const sirkular = volTot > 0 && kandidat.length ? Math.max(...kandidat) : null;
  if (volTot <= 0) catatan.push("volume USD nol/tidak terukur — sirkularitas per volume UNKNOWN");

  return {
    walletUnik: unik.size, walletPerSwap, walletBaruRasio, terpetakanBagian,
    sirkular, bolakBalikBagianVol, pasanganTimbalBalik: pasangan,
    komponenBagianVol, komponenWallet, catatan,
  };
}

// ---------------------------------------------------------------------------
// Metrik waktu
// ---------------------------------------------------------------------------

interface HasilWaktu {
  umurPoolMenit: number | null;
  bagianVolDetikPertama: number | null;
  medianJedaDtk: number | null;
  burstMaks: number;
}

function metrikWaktu(sw: ReadonlyArray<SwapVol>, o: OpsiVolume, lahir: number | null | undefined): HasilWaktu {
  const urut = [...sw].sort((a, b) => a.ts - b.ts);
  const jeda: number[] = [];
  for (let i = 1; i < urut.length; i++) {
    const p = urut[i - 1], c = urut[i];
    if (p && c) jeda.push((c.ts - p.ts) / 1000);
  }
  // burst: swap terbanyak dalam jendela 1 detik bergerak
  let burst = 0, kiri = 0;
  for (let i = 0; i < urut.length; i++) {
    const c = urut[i];
    if (!c) continue;
    while (kiri < i) { const k = urut[kiri]; if (k && c.ts - k.ts > 1000) kiri++; else break; }
    burst = Math.max(burst, i - kiri + 1);
  }
  let bagian: number | null = null;
  let umur: number | null = null;
  if (typeof lahir === "number" && Number.isFinite(lahir)) {
    const akhir = urut.length ? (urut[urut.length - 1]?.ts ?? lahir) : lahir;
    umur = (akhir - lahir) / 60000;
    const batas = lahir + o.botDetikPertama * 1000;
    let volAwal = 0, volTot = 0;
    for (const s of urut) {
      const u = usdAtau(s);
      if (u === null) continue;
      volTot += u;
      if (s.ts <= batas) volAwal += u;
    }
    bagian = volTot > 0 ? volAwal / volTot : null;
  }
  return { umurPoolMenit: umur, bagianVolDetikPertama: bagian, medianJedaDtk: median(jeda), burstMaks: burst };
}

// ---------------------------------------------------------------------------
// Hubungan volume ↔ harga (dinormalisasi kedalaman as-of t0)
// ---------------------------------------------------------------------------

interface HasilHarga { depthAwal: number | null; dHargaPct: number | null; volPctDepth: number | null; gerak: number | null }

function metrikHarga(sw: ReadonlyArray<SwapVol>, volUsd: number | null, depth: ReadonlyArray<TitikDepth> | undefined, t0: number): HasilHarga {
  const depthAwal = depth && depth.length ? depthAsOf(depth, t0) : null;
  const berHarga = sw.filter((s) => typeof s.harga === "number" && Number.isFinite(s.harga) && (s.harga as number) > 0)
    .sort((a, b) => a.ts - b.ts);
  const h0 = berHarga[0]?.harga ?? null;
  const h1 = berHarga[berHarga.length - 1]?.harga ?? null;
  const dHargaPct = h0 !== null && h1 !== null && h0 > 0 ? (h1 / h0 - 1) * 100 : null;
  const volPctDepth = volUsd !== null && depthAwal !== null && depthAwal > 0 ? (volUsd / depthAwal) * 100 : null;
  const gerak = dHargaPct !== null && volPctDepth !== null && volPctDepth > 0 ? Math.abs(dHargaPct) / volPctDepth : null;
  return { depthAwal, dHargaPct, volPctDepth, gerak };
}

// ---------------------------------------------------------------------------
// Klasifikasi
// ---------------------------------------------------------------------------

/**
 * Nilai satu jendela swap menjadi salah satu dari tiga tipe volume pemilik.
 *
 * Urutan putusan (paling spesifik lebih dulu):
 *   1. BOT PUMP — ledakan di detik-detik awal umur pool: `bagianVolDetikPertama ≥ 0,5` DAN
 *      (`burst ≥ 5 swap/dtk` ATAU median jeda < 1 dtk) DAN umur pool ≤ 15 menit.
 *   2. WASH     — fee jauh di bawah nominal (≤ 0,5 ×) ATAU (sedikit wallet berbeda DAN sirkularitas tinggi);
 *      dikuatkan bila volume besar TIDAK menggerakkan harga (`gerakPerPctDepth ≤ 0,15`).
 *   3. ORGANIK  — banyak wallet berbeda, cukup wallet baru, fee (bila terukur) ≈ nominal, harga bergerak
 *      seiring volume.
 *   4. UNKNOWN  — cakupan bukti < `cakupanMin`, swap < `minSwap`, atau tidak ada pola yang memenuhi.
 *
 * Tidak ada gerbang di sini: fungsi ini hanya MELABELI. Keputusan beli/jual tetap milik pemanggil.
 */
export function kualitasVolume(m: MasukanVolume, o: OpsiVolume = OPSI_VOLUME): HasilKualitasVolume {
  const bukti: string[] = [];
  const sw = m.swap.filter((s) => s.ts >= m.t0 && s.ts <= m.t1 && (s.arah === 0 || s.arah === 1))
    .sort((a, b) => a.ts - b.ts);

  const berUsd = sw.filter((s) => usdAtau(s) !== null);
  const volUsd = berUsd.length ? berUsd.reduce((a, s) => a + (usdAtau(s) ?? 0), 0) : null;
  const volTerukurBagian = sw.length ? berUsd.length / sw.length : 0;

  const fee = metrikFee(sw, m.feeNominalPpm, m.feeNominalSumber);
  const wal = metrikWallet(sw, o, m.walletSebelum, m.pendanaan);
  const wak = metrikWaktu(sw, o, m.poolLahirPada);
  const har = metrikHarga(sw, volUsd, m.depth, m.t0);

  const metrik: MetrikVolume = {
    nSwap: sw.length,
    volUsd,
    volTerukurBagian,
    feeUsd: fee.feeUsd,
    feeRasio: fee.feeRasio,
    feeAlasanNull: fee.alasan,
    walletUnik: wal.walletUnik,
    walletPerSwap: wal.walletPerSwap,
    walletBaruRasio: wal.walletBaruRasio,
    walletTerpetakanBagian: wal.terpetakanBagian,
    sirkular: wal.sirkular,
    bolakBalikBagianVol: wal.bolakBalikBagianVol,
    pasanganTimbalBalik: wal.pasanganTimbalBalik,
    komponenTerbesarBagianVol: wal.komponenBagianVol,
    komponenTerbesarWallet: wal.komponenWallet,
    umurPoolMenit: wak.umurPoolMenit,
    bagianVolDetikPertama: wak.bagianVolDetikPertama,
    medianJedaDtk: wak.medianJedaDtk,
    burstMaksPerDetik: wak.burstMaks,
    depthAwalUsd: har.depthAwal,
    dHargaPct: har.dHargaPct,
    volPctDepth: har.volPctDepth,
    gerakPerPctDepth: har.gerak,
  };

  // --- cakupan: empat keluarga bukti, masing-masing 0,25 ---
  const adaFee = fee.feeRasio !== null ? 1 : 0;
  const adaWallet = wal.walletPerSwap !== null ? wal.terpetakanBagian : 0;
  const adaWaktu = sw.length >= 2 ? (wak.bagianVolDetikPertama !== null ? 1 : 0.5) : 0;
  const adaHarga = har.gerak !== null ? 1 : (har.dHargaPct !== null ? 0.5 : 0);
  const cakupan = (adaFee + adaWallet + adaWaktu + adaHarga) / 4;

  if (fee.alasan) bukti.push(`fee ❔ ${fee.alasan}`);
  bukti.push(...fee.catatan, ...wal.catatan);

  if (sw.length < o.minSwap) {
    return { kelas: "unknown", skor: 0, cakupan, metrik, versi: VERSI_VOLUME,
      bukti: [`hanya ${sw.length} swap (< ${o.minSwap}) — tidak dinilai`, ...bukti] };
  }
  if (cakupan < o.cakupanMin) {
    return { kelas: "unknown", skor: 0, cakupan, metrik, versi: VERSI_VOLUME,
      bukti: [`cakupan bukti ${(cakupan * 100).toFixed(0)} % < ${(o.cakupanMin * 100).toFixed(0)} % — UNKNOWN, bukan tebakan`, ...bukti] };
  }

  const pct = (x: number | null, d = 0): string => (x === null ? "❔" : `${(x * 100).toFixed(d)} %`);

  // ---- 1. BOT PUMP ----
  const cepat = wak.burstMaks >= o.botBurstMin || (wak.medianJedaDtk !== null && wak.medianJedaDtk < 1);
  const awal = wak.bagianVolDetikPertama !== null && wak.bagianVolDetikPertama >= o.botBagianVolMin;
  const muda = wak.umurPoolMenit !== null && wak.umurPoolMenit <= o.botUmurMaksMenit;
  if (awal && cepat && muda) {
    let skor = 55;
    const b = [`${pct(wak.bagianVolDetikPertama)} volume di ${o.botDetikPertama} dtk pertama umur pool`,
      `burst ${wak.burstMaks} swap/dtk`, `median jeda ${wak.medianJedaDtk?.toFixed(2) ?? "❔"} dtk`,
      `umur pool ${wak.umurPoolMenit?.toFixed(1) ?? "❔"} mnt`];
    if (fee.feeRasio !== null && fee.feeRasio < o.organikFeeRasioMin) { skor += 20; b.push(`fee ${fee.feeRasio.toFixed(2)}× nominal — tidak sebanding volume`); }
    if (wal.walletPerSwap !== null && wal.walletPerSwap < o.washWalletPerSwapMaks) { skor += 15; b.push(`hanya ${pct(wal.walletPerSwap)} swap dari wallet berbeda`); }
    if (wak.burstMaks >= o.botBurstMin * 2) skor += 10;
    return { kelas: "bot_pump", skor: Math.min(100, skor), bukti: [...b, ...bukti], cakupan, metrik, versi: VERSI_VOLUME };
  }

  // ---- 2. WASH ----
  const feeKecil = fee.feeRasio !== null && fee.feeRasio <= o.washFeeRasioMaks;
  const sedikitWallet = wal.walletPerSwap !== null && wal.walletPerSwap <= o.washWalletPerSwapMaks;
  const berputar = wal.sirkular !== null && wal.sirkular >= o.washSirkularMin;
  const diam = har.gerak !== null && har.gerak <= o.washGerakMaks;
  if (feeKecil || (sedikitWallet && berputar)) {
    let skor = 45;
    const b: string[] = [];
    if (feeKecil) { skor += 25; b.push(`fee ${fee.feeRasio?.toFixed(2)}× nominal (≤ ${o.washFeeRasioMaks}) — volume tinggi, fee sangat kecil`); }
    if (sedikitWallet) { skor += 15; b.push(`${pct(wal.walletPerSwap)} swap dari wallet berbeda (≤ ${pct(o.washWalletPerSwapMaks)})`); }
    if (berputar) {
      skor += 15;
      b.push(`sirkularitas ${pct(wal.sirkular)}` +
        (wal.pasanganTimbalBalik ? ` · ${wal.pasanganTimbalBalik} pasangan saling jual-beli` : "") +
        (wal.komponenWallet ? ` · komponen ${wal.komponenWallet} wallet memegang ${pct(wal.komponenBagianVol)} volume` : ""));
    }
    if (diam) { skor += 10; b.push(`harga hampir tidak bergerak: ${har.gerak?.toFixed(2)} poin-% per 1 % kedalaman diperdagangkan`); }
    else if (har.gerak !== null) b.push(`catatan: harga masih bergerak ${har.gerak.toFixed(2)} poin-%/1 % kedalaman`);
    return { kelas: "wash", skor: Math.min(100, skor), bukti: [...b, ...bukti], cakupan, metrik, versi: VERSI_VOLUME };
  }

  // ---- 3. ORGANIK ----
  const banyakWallet = wal.walletPerSwap !== null && wal.walletPerSwap >= o.organikWalletPerSwapMin;
  // `feeRasio` jauh di atas 1 = taksiran nominal yang salah, BUKAN "fee sebanding". Diperlakukan seperti tidak terukur.
  const feeMasukAkal = fee.feeRasio !== null && fee.feeRasio <= o.feeRasioMasukAkalMaks;
  const feeWajar = fee.feeRasio === null || !feeMasukAkal || fee.feeRasio >= o.organikFeeRasioMin;
  const baruCukup = wal.walletBaruRasio === null || wal.walletBaruRasio >= o.organikWalletBaruMin;
  const hargaIkut = har.gerak === null || har.gerak >= o.organikGerakMin;
  if (banyakWallet && feeWajar && baruCukup && hargaIkut) {
    let skor = 50;
    const b = [`${pct(wal.walletPerSwap)} swap dari wallet berbeda (${wal.walletUnik} wallet)`];
    if (fee.feeRasio !== null && feeMasukAkal) { skor += 15; b.push(`fee ${fee.feeRasio.toFixed(2)}× nominal — sebanding volume`); }
    else if (fee.feeRasio !== null) b.push(`fee ${fee.feeRasio.toFixed(0)}× taksiran nominal — taksiran nominal TIDAK dipercaya, fee dianggap tak terukur`);
    if (wal.walletBaruRasio !== null) { skor += 10; b.push(`${pct(wal.walletBaruRasio)} wallet baru`); }
    if (har.gerak !== null) { skor += 15; b.push(`harga bergerak ${har.dHargaPct !== null && har.dHargaPct >= 0 ? "+" : ""}${har.dHargaPct?.toFixed(1)} % sementara volume = ${har.volPctDepth?.toFixed(1)} % kedalaman`); }
    if (wal.sirkular !== null && wal.sirkular < o.washSirkularMin / 2) { skor += 10; b.push(`sirkularitas rendah ${pct(wal.sirkular)}`); }
    return { kelas: "organik", skor: Math.min(100, skor), bukti: [...b, ...bukti], cakupan, metrik, versi: VERSI_VOLUME };
  }

  return {
    kelas: "unknown", skor: 0, cakupan, metrik, versi: VERSI_VOLUME,
    bukti: [
      `tidak memenuhi pola mana pun — wallet/swap ${pct(wal.walletPerSwap)}, sirkular ${pct(wal.sirkular)}, ` +
      `fee ${fee.feeRasio === null ? "❔" : `${fee.feeRasio.toFixed(2)}×`}, gerak ${har.gerak?.toFixed(2) ?? "❔"}`,
      ...bukti,
    ],
  };
}

export const VERSI_VOLUME = "VOLUME-1";

/** Satu baris untuk kartu Telegram. Tetap netral: ini LABEL yang diukur, bukan gerbang. */
export function barisVolume(h: HasilKualitasVolume | null): string | null {
  if (!h) return null;
  const ikon: Record<KelasVolume, string> = { organik: "🟢", wash: "🧼", bot_pump: "🤖", unknown: "❔" };
  const nama: Record<KelasVolume, string> = { organik: "organik", wash: "wash", bot_pump: "bot pump", unknown: "❔ tak terukur" };
  const b = h.bukti.slice(0, 2).join(" · ");
  const cak = `cakupan ${(h.cakupan * 100).toFixed(0)} %`;
  return `Volume: ${ikon[h.kelas]} ${nama[h.kelas]}${h.kelas === "unknown" ? "" : ` (${h.skor})`} — ${b || "-"} · ${cak}`;
}
