// DETEKSI ZONA SUPPORT — MODUL MURNI (17 Sep 2026, perintah user pada Riset Q).
//
// Aturan user: "entry di support TIDAK boleh dihitung dari 'turun sekian % dari pucuk/ATH'".
// Support harus muncul dari STRUKTUR chart + TRANSAKSI. Modul ini tidak menyentuh DB, jaringan, maupun config:
// masuk = jalur harga (+volume bila ada) dan tape beli/jual; keluar = daftar zona {lo, hi, skor, bukti}.
// Semua perhitungan hanya memakai bar dengan ts ≤ `pada` — tidak ada look-ahead, titik.
//
// Sepuluh komponen (bobot di BOBOT). Sebuah zona "valid" bila ≥ 2 komponen INDEPENDEN sepakat
// (tekanan beli & EMA dinamis hanya pelengkap: menambah skor, tidak pernah membuat zona valid sendirian).
//   1  swingLow        — fraktal n-bar: bar yang low-nya terendah di antara n bar kiri & kanan; higher-low dapat bonus.
//   2  resistJadiSup   — swing high lama yang DITEMBUS lalu diuji ulang dari atas (previous resistance → support).
//   3  konsolidasi     — rentang sempit ≥ k bar tepat sebelum candle impulsif naik (basis peluncuran).
//   4  volumeNode      — histogram volume per bin harga; bin ≥ 1,5× median = high-volume node.
//   5  vwapJangkar     — VWAP jendela + anchored VWAP (jangkar: bar pertama yang diketahui ≈ lahir pool, dan awal impuls terakhir).
//   6  klasterBeli     — bin harga dengan banyak PEMBELI UNIK & USD beli dari tape (klaster likuiditas historis).
//   7  pantulanUlang   — level dengan ≥ 2 sentuhan yang masing-masing diikuti pantulan ≥ x %.
//   8  tekananBeli     — order flow di zona: rasio USD beli:jual & pembeli unik dalam 5 mnt (PELENGKAP).
//   9  bosChoch        — struktur swing berurutan: BOS naik (HH+HL) menjadikan HL terakhir support; CHOCH turun melemahkan semua zona.
//  10  emaDinamis      — EMA 20/50 pada bar 1 mnt (PELENGKAP).
//
// Ketersediaan data: komponen 4 butuh volume per bar ATAU tape; 6, 7(sebagian), 8 butuh tape. Bila tidak ada,
// komponen itu dilaporkan di `komponenTakTersedia` dan TIDAK diam-diam dianggap nol-bukti.
//
// ── PERBAIKAN FIDELITY 17 Sep 2026 (review Astra `astra/usulan/20260917-pdf-fidelity-profit.md` §2 & §4) ──
//  a. `vw()` TANPA volume memberi bobot 1 per bar — itu RATA-RATA HARGA, bukan VWAP. Sekarang bukti seperti itu
//     ditandai `proksi: true` dan berlabel `proxy_harga`, TIDAK PERNAH dihitung sebagai komponen independen,
//     dan TIDAK dihitung sebagai bukti volume.
//  b. DUA INDIKATOR TURUNAN HARGA YANG SAMA BUKAN DUA BUKTI. Tiap komponen punya KELUARGA (struktur / volume /
//     turunanHarga / aliranDana); sebuah zona "valid" bila ada ≥ 2 komponen independen DARI ≥ 2 KELUARGA berbeda.
//  c. Zona sekarang melaporkan: jumlah UJI YANG SELESAI sebelum `pada`, respons tiap kali diuji, TIMESTAMP
//     KONFIRMASI (bukti fraktal baru sah setelah bar kanannya tiba), jarak, dan harga INVALIDASI.
//  d. `HasilSupport` melaporkan zona bawah TERDEKAT dan BERIKUTNYA (skor tertinggi ≠ zona terdekat) serta
//     `kualitasData` (cakupan bar, ada/tidaknya volume & tape) supaya pembaca tahu seberapa jauh boleh percaya.

export interface BarHarga { ts: number; harga: number; vol?: number | null }
export interface TxTapeSup { ts: number; wallet: string; side: "buy" | "sell"; usd: number }

export type NamaKomponen =
  | "swingLow" | "resistJadiSup" | "konsolidasi" | "volumeNode" | "vwapJangkar"
  | "klasterBeli" | "pantulanUlang" | "tekananBeli" | "bosChoch" | "emaDinamis";

export const BOBOT: Record<NamaKomponen, number> = {
  swingLow: 22, resistJadiSup: 18, konsolidasi: 14, volumeNode: 14, vwapJangkar: 10,
  klasterBeli: 16, pantulanUlang: 20, tekananBeli: 10, bosChoch: 12, emaDinamis: 6,
};
/** Komponen pelengkap: menambah skor, tetapi tidak dihitung untuk syarat "≥ 2 komponen independen". */
export const PELENGKAP: NamaKomponen[] = ["tekananBeli", "emaDinamis"];

export type Keluarga = "struktur" | "volume" | "turunanHarga" | "aliranDana";
/** Keluarga bukti — dua komponen dari keluarga yang SAMA tidak dihitung sebagai dua sumber bukti independen. */
export const KELUARGA: Record<NamaKomponen, Keluarga> = {
  swingLow: "struktur", resistJadiSup: "struktur", konsolidasi: "struktur", pantulanUlang: "struktur", bosChoch: "struktur",
  volumeNode: "volume", klasterBeli: "volume",
  vwapJangkar: "turunanHarga", emaDinamis: "turunanHarga",
  tekananBeli: "aliranDana",
};

export interface Bukti {
  komponen: NamaKomponen; harga: number; bobot: number; catatan: string;
  /** true = bukti turunan harga tanpa data pendukung (mis. "VWAP" tanpa volume) → tidak pernah independen. */
  proksi: boolean;
  /** ts bar saat bukti ini BARU SAH dibaca (fraktal: setelah bar kanan tiba). Tidak pernah > `pada`. */
  tsKonfirmasi: number;
}
export type HasilUji = "pantul" | "jebol" | "berjalan";
export interface UjiZona { ts: number; hasil: HasilUji; besarPct: number }
export interface ZonaSupport {
  lo: number; hi: number; tengah: number;
  skor: number;                  // 0–100
  valid: boolean;                // ≥ 2 komponen independen DARI ≥ 2 keluarga
  komponen: NamaKomponen[];
  keluarga: Keluarga[];          // keluarga bukti independen yang menyusun zona
  bukti: Bukti[];
  jarakPct: number;              // (harga sekarang − tengah) / tengah × 100; negatif = harga DI BAWAH zona
  ujiSelesai: number;            // berapa kali zona SUDAH diuji dan hasilnya tuntas sebelum `pada`
  respons: UjiZona[];            // respons tiap kali diuji (yang terakhir bisa "berjalan")
  tsKonfirmasi: number | null;   // confirmed_at — kapan zona memenuhi syarat valid; null bila belum pernah
  invalidasi: number;            // harga di bawah ini = zona batal
  // ── TIMESTAMP KETERSEDIAAN (18 Sep 2026, Astra: "support yang terlihat sesudah reversal tidak boleh dipakai
  //    seolah tersedia sebelum reversal") ──
  /** zone_created_at — saat bukti PERTAMA penyusun zona ini menjadi sah dibaca. */
  tsDibuat: number | null;
  /** constituent_timestamps — ts tiap bukti penyusun saat ia SAH dibaca, urut naik. */
  tsBukti: number[];
}
export type Struktur = "BOS_NAIK" | "BOS_TURUN" | "CHOCH_NAIK" | "CHOCH_TURUN" | "NETRAL" | "TIDAK_CUKUP_DATA";

export interface KualitasDataSupport {
  nBar: number; rentangMenit: number; jarakBarMedianDtk: number | null;
  adaVolume: boolean; adaTape: boolean; nTape: number;
  komponenTakTersedia: NamaKomponen[];
}

export interface HasilSupport {
  pada: number; harga: number | null; nBar: number;
  /** quote_at — ts bar TERAKHIR yang dipakai (`harga` berasal dari bar ini), bukan `pada`. null bila tanpa bar. */
  tsQuote: number | null;
  zona: ZonaSupport[];           // urut skor menurun, hanya zona di/di bawah harga
  /** zona VALID di/di bawah harga, urut JARAK (terdekat dulu) — [0] = terdekat, [1] = berikutnya. */
  zonaBawah: ZonaSupport[];
  struktur: Struktur;
  komponenTersedia: NamaKomponen[];
  komponenTakTersedia: NamaKomponen[];
  kualitasData: KualitasDataSupport;
}

export interface OpsiSupport {
  fraktalN: number;        // lebar fraktal swing (bar di kiri & kanan)
  lebarZonaPct: number;    // level dalam jarak ini digabung jadi satu zona (%)
  binPct: number;          // lebar bin histogram harga (%)
  impulsPct: number;       // kenaikan yang dianggap impulsif
  impulsBar: number;       // dalam berapa bar
  konsolMinBar: number;    // panjang minimum konsolidasi
  konsolMaksRangePct: number;
  pantulPct: number;       // pantulan minimum agar sebuah sentuhan dihitung
  maksZona: number;
  atasHargaTolPct: number; // zona boleh sedikit di atas harga (mis. harga baru menembus ke bawah)
  invalidasiPct: number;   // harga di bawah lo × (1 − ini %) = zona batal
}
export const OPSI_SUPPORT: OpsiSupport = {
  fraktalN: 3, lebarZonaPct: 2.5, binPct: 2, impulsPct: 25, impulsBar: 5,
  konsolMinBar: 6, konsolMaksRangePct: 8, pantulPct: 8, maksZona: 6, atasHargaTolPct: 1.5,
  invalidasiPct: 3,
};

const median = (v: number[]): number => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };

/** Pivot fraktal: indeks bar yang harganya terendah/tertinggi di antara n bar kiri dan n bar kanan. */
function pivot(p: number[], n: number): { low: number[]; high: number[] } {
  const low: number[] = [], high: number[] = [];
  for (let i = n; i < p.length - n; i++) {
    let isLo = true, isHi = true;
    for (let k = i - n; k <= i + n; k++) {
      if (k === i) continue;
      if (p[k]! < p[i]!) isLo = false;
      if (p[k]! > p[i]!) isHi = false;
    }
    if (isLo) low.push(i);
    if (isHi) high.push(i);
  }
  return { low, high };
}

/**
 * Deteksi zona support pada waktu `pada` dari bar ≤ pada.
 * @param bar  jalur harga 20 dtk–1 mnt, urut waktu (boleh berisi bar > pada: akan dipotong).
 * @param tape transaksi wallet di token yang sama (boleh kosong → komponen berbasis tape dilaporkan tak tersedia).
 */
export function deteksiSupport(bar: BarHarga[], tape: TxTapeSup[], pada: number, opsiIn?: Partial<OpsiSupport>): HasilSupport {
  const o = { ...OPSI_SUPPORT, ...opsiIn };
  const b = bar.filter((x) => x.ts <= pada && x.harga > 0);
  const tp = tape.filter((x) => x.ts <= pada && x.usd > 0);
  const adaVol = b.some((x) => typeof x.vol === "number" && (x.vol ?? 0) > 0);
  const adaTape = tp.length >= 5;
  const tersedia: NamaKomponen[] = ["swingLow", "resistJadiSup", "konsolidasi", "vwapJangkar", "pantulanUlang", "bosChoch", "emaDinamis"];
  const takTersedia: NamaKomponen[] = [];
  (adaVol || adaTape ? tersedia : takTersedia).push("volumeNode");
  (adaTape ? tersedia : takTersedia).push("klasterBeli");
  (adaTape ? tersedia : takTersedia).push("tekananBeli");

  const jarakBar: number[] = [];
  for (let i = 1; i < b.length; i++) jarakBar.push((b[i]!.ts - b[i - 1]!.ts) / 1000);
  const kualitasData: KualitasDataSupport = {
    nBar: b.length,
    rentangMenit: b.length >= 2 ? Math.round((b[b.length - 1]!.ts - b[0]!.ts) / 60e3) : 0,
    jarakBarMedianDtk: jarakBar.length ? Math.round(median(jarakBar)) : null,
    adaVolume: adaVol, adaTape, nTape: tp.length, komponenTakTersedia: takTersedia,
  };
  const kosong: HasilSupport = { pada, harga: b.length ? b[b.length - 1]!.harga : null, tsQuote: b.length ? b[b.length - 1]!.ts : null, nBar: b.length, zona: [], zonaBawah: [], struktur: "TIDAK_CUKUP_DATA", komponenTersedia: tersedia, komponenTakTersedia: takTersedia, kualitasData };
  if (b.length < 4 * o.fraktalN + 4) return kosong;

  const P = b.map((x) => x.harga);
  const TS = b.map((x) => x.ts);
  const harga = P[P.length - 1]!;
  const akhirTs = TS[TS.length - 1]!;
  /** ts saat bukti pada bar `idx` baru SAH dibaca; `tunda` bar kanan untuk pivot fraktal. */
  const tsSah = (idx: number, tunda = 0): number => TS[Math.min(TS.length - 1, idx + tunda)] ?? akhirTs;
  const { low, high } = pivot(P, o.fraktalN);
  const bukti: Bukti[] = [];

  // ── 1. swing low / higher low ───────────────────────────────────────────────────────────
  for (let i = 0; i < low.length; i++) {
    const idx = low[i]!;
    if (P[idx]! > harga * (1 + o.atasHargaTolPct / 100)) continue;
    const hl = i > 0 && P[idx]! > P[low[i - 1]!]!;      // higher low = struktur naik
    const baru = idx / P.length;                         // kebaruan 0–1
    // pivot fraktal baru sah setelah `fraktalN` bar KANAN tiba
    bukti.push({ komponen: "swingLow", harga: P[idx]!, bobot: BOBOT.swingLow * (hl ? 1 : 0.7) * (0.6 + 0.4 * baru), catatan: `${hl ? "higher low" : "swing low"} bar ${idx}`, proksi: false, tsKonfirmasi: tsSah(idx, o.fraktalN) });
  }

  // ── 2. previous resistance → support ────────────────────────────────────────────────────
  for (const h of high) {
    const lvl = P[h]!;
    if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
    // ditembus ke atas sesudahnya?
    let tembus = -1;
    for (let i = h + 1; i < P.length; i++) if (P[i]! > lvl * 1.03) { tembus = i; break; }
    if (tembus < 0) continue;
    // diuji ulang dari atas (turun mendekati level lagi) tanpa menembus jauh ke bawah?
    let uji = 0, ujiPertama = -1;
    for (let i = tembus + 1; i < P.length; i++) if (P[i]! <= lvl * 1.02 && P[i]! >= lvl * 0.94) { uji++; if (ujiPertama < 0) ujiPertama = i; }
    if (uji === 0) continue;
    bukti.push({ komponen: "resistJadiSup", harga: lvl, bobot: BOBOT.resistJadiSup * Math.min(1, 0.6 + 0.2 * uji), catatan: `resistensi bar ${h} ditembus bar ${tembus}, diuji ulang ${uji}×`, proksi: false, tsKonfirmasi: tsSah(ujiPertama) });
  }

  // ── 3. konsolidasi sebelum impuls naik ──────────────────────────────────────────────────
  // impuls = kenaikan ≥ impulsPct dari TITIK TERENDAH dalam impulsBar bar terakhir (lebih tahan noise
  // daripada membandingkan bar i dengan bar i−impulsBar persis); `impulsMulai` = indeks titik terendah itu.
  const impulsMulai: number[] = [];
  for (let i = o.impulsBar; i < P.length; i++) {
    let jMin = i - o.impulsBar;
    for (let k = i - o.impulsBar; k <= i; k++) if (P[k]! < P[jMin]!) jMin = k;
    if (P[jMin]! > 0 && P[i]! / P[jMin]! - 1 >= o.impulsPct / 100) {
      if (!impulsMulai.length || jMin - impulsMulai[impulsMulai.length - 1]! > o.impulsBar) impulsMulai.push(jMin);
    }
  }
  for (const m of impulsMulai) {
    const a = Math.max(0, m - 40);
    let mulai = -1;
    for (let s = m - o.konsolMinBar; s >= a; s--) {
      const seg = P.slice(s, m + 1);
      const lo = Math.min(...seg), hi = Math.max(...seg);
      if (lo > 0 && hi / lo - 1 <= o.konsolMaksRangePct / 100) mulai = s; else break;
    }
    if (mulai < 0) continue;
    const seg = P.slice(mulai, m + 1);
    const lvl = Math.min(...seg) * 1.01;
    if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
    bukti.push({ komponen: "konsolidasi", harga: lvl, bobot: BOBOT.konsolidasi * Math.min(1, seg.length / (2 * o.konsolMinBar)), catatan: `konsolidasi ${seg.length} bar sebelum impuls bar ${m}`, proksi: false, tsKonfirmasi: tsSah(m + o.impulsBar) });
  }

  // ── 4. volume profile / high-volume node ────────────────────────────────────────────────
  if (adaVol || adaTape) {
    const lo = Math.min(...P), hi = Math.max(...P);
    if (lo > 0 && hi > lo) {
      const nBin = Math.max(6, Math.min(60, Math.ceil((Math.log(hi / lo) / Math.log(1 + o.binPct / 100)))));
      const binDari = (p: number) => Math.max(0, Math.min(nBin - 1, Math.floor((Math.log(p / lo) / Math.log(hi / lo)) * nBin)));
      const vol = new Array(nBin).fill(0);
      if (adaVol) for (const x of b) vol[binDari(x.harga)] += x.vol ?? 0;
      else { // proksi: USD tape ditempatkan pada harga bar terdekat
        for (const t of tp) { const j = idxTerdekat(b, t.ts); if (j >= 0) vol[binDari(b[j]!.harga)] += t.usd; }
      }
      const med = median(vol.filter((v) => v > 0));
      for (let i = 0; i < nBin; i++) {
        if (med <= 0 || vol[i]! < 1.5 * med) continue;
        const pHarga = lo * (hi / lo) ** ((i + 0.5) / nBin);
        if (pHarga > harga * (1 + o.atasHargaTolPct / 100)) continue;
        bukti.push({ komponen: "volumeNode", harga: pHarga, bobot: BOBOT.volumeNode * Math.min(1, vol[i]! / (2.5 * med)), catatan: `node volume ${(vol[i]! / med).toFixed(1)}× median${adaVol ? "" : " (dari USD tape)"}`, proksi: false, tsKonfirmasi: akhirTs });
      }
    }
  }

  // ── 5. VWAP jendela + anchored VWAP ─────────────────────────────────────────────────────
  {
    const vw = (dari: number): number | null => {
      let num = 0, den = 0;
      for (let i = dari; i < b.length; i++) { const w = adaVol ? (b[i]!.vol ?? 0) : 1; num += b[i]!.harga * w; den += w; }
      return den > 0 ? num / den : null;
    };
    // TANPA volume, `vw()` memberi bobot 1 per bar = RATA-RATA HARGA SAMPEL, bukan VWAP (koreksi Astra §2).
    const nama = adaVol ? "VWAP" : "proxy_harga";
    const kand: Array<[number | null, string]> = [
      [vw(0), `anchored ${nama} (bar pertama yang DIKETAHUI, belum tentu lahir pool)`],
      [vw(Math.max(0, b.length - 60)), `${nama} 60 bar`],
    ];
    if (impulsMulai.length) kand.push([vw(impulsMulai[impulsMulai.length - 1]!), `anchored ${nama} (awal impuls terakhir)`]);
    for (const [v, cat] of kand) {
      if (v === null || v <= 0 || v > harga * (1 + o.atasHargaTolPct / 100)) continue;
      bukti.push({
        komponen: "vwapJangkar", harga: v, bobot: BOBOT.vwapJangkar * (adaVol ? 1 : 0.5),
        catatan: adaVol ? cat : `${cat} — RATA-RATA HARGA tanpa volume, BUKAN bukti volume`,
        proksi: !adaVol, tsKonfirmasi: akhirTs,
      });
    }
  }

  // ── 6. klaster beli wallet (likuiditas historis) ────────────────────────────────────────
  if (adaTape) {
    const lo = Math.min(...P), hi = Math.max(...P);
    if (lo > 0 && hi > lo) {
      const nBin = Math.max(6, Math.min(40, Math.ceil(Math.log(hi / lo) / Math.log(1 + o.binPct / 100))));
      const usd = new Array(nBin).fill(0); const w: Array<Set<string>> = Array.from({ length: nBin }, () => new Set<string>());
      for (const t of tp) {
        if (t.side !== "buy") continue;
        const j = idxTerdekat(b, t.ts); if (j < 0) continue;
        const bi = Math.max(0, Math.min(nBin - 1, Math.floor((Math.log(b[j]!.harga / lo) / Math.log(hi / lo)) * nBin)));
        usd[bi] += t.usd; w[bi]!.add(t.wallet);
      }
      const medUsd = median(usd.filter((v) => v > 0));
      for (let i = 0; i < nBin; i++) {
        if (w[i]!.size < 3 || medUsd <= 0 || usd[i]! < 1.5 * medUsd) continue;
        const pHarga = lo * (hi / lo) ** ((i + 0.5) / nBin);
        if (pHarga > harga * (1 + o.atasHargaTolPct / 100)) continue;
        bukti.push({ komponen: "klasterBeli", harga: pHarga, bobot: BOBOT.klasterBeli * Math.min(1, w[i]!.size / 8), catatan: `${w[i]!.size} pembeli unik, $${Math.round(usd[i]!)}`, proksi: false, tsKonfirmasi: akhirTs });
      }
    }
  }

  // ── 7. pantulan berulang ────────────────────────────────────────────────────────────────
  {
    // maksDepan[i] = harga tertinggi pada 30 bar sesudah i (dihitung sekali, bukan per level).
    const W = 30, maksDepan = new Float64Array(P.length);
    { const dq: number[] = []; let head = 0;
      for (let i = P.length - 1; i >= 0; i--) {
        while (dq.length > head && P[dq[dq.length - 1]!]! <= P[i]!) dq.pop();
        dq.push(i);
        while (dq[head]! > i + W) head++;
        maksDepan[i] = P[dq[head]!]!;
      } }
    const kandidat = [...new Set(low.map((i) => P[i]!))];
    for (const lvl of kandidat) {
      if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
      let sentuh = 0, dalamZona = false, iSentuhKedua = -1;
      for (let i = 0; i < P.length; i++) {
        const di = P[i]! <= lvl * 1.02 && P[i]! >= lvl * 0.96;
        if (di && !dalamZona) {
          dalamZona = true;
          if (maksDepan[i]! / lvl - 1 >= o.pantulPct / 100) { sentuh++; if (sentuh === 2) iSentuhKedua = i; }
        } else if (!di && P[i]! > lvl * 1.02) dalamZona = false;
      }
      // pantulan baru terbukti setelah harga benar-benar naik ≥ pantulPct (jendela W bar ke depan)
      if (sentuh >= 2) bukti.push({ komponen: "pantulanUlang", harga: lvl, bobot: BOBOT.pantulanUlang * Math.min(1, sentuh / 3), catatan: `${sentuh} sentuhan dengan pantulan ≥ ${o.pantulPct} %`, proksi: false, tsKonfirmasi: tsSah(iSentuhKedua >= 0 ? iSentuhKedua : P.length - 1, W) });
    }
  }

  // ── 9. BOS / CHOCH ──────────────────────────────────────────────────────────────────────
  let struktur: Struktur = "NETRAL";
  if (low.length >= 2 && high.length >= 2) {
    const l1 = P[low[low.length - 2]!]!, l2 = P[low[low.length - 1]!]!;
    const h1 = P[high[high.length - 2]!]!, h2 = P[high[high.length - 1]!]!;
    const naik = h2 > h1 && l2 > l1, turun = h2 < h1 && l2 < l1;
    if (naik) struktur = "BOS_NAIK";
    else if (turun) struktur = "BOS_TURUN";
    else if (h2 > h1 && l2 <= l1) struktur = "CHOCH_NAIK";
    else struktur = "CHOCH_TURUN";
    if (struktur === "BOS_NAIK" && l2 <= harga * (1 + o.atasHargaTolPct / 100)) {
      bukti.push({ komponen: "bosChoch", harga: l2, bobot: BOBOT.bosChoch, catatan: "higher low terakhir dalam BOS naik", proksi: false, tsKonfirmasi: tsSah(low[low.length - 1]!, o.fraktalN) });
    }
  }

  // ── 10. EMA dinamis (pelengkap) ─────────────────────────────────────────────────────────
  for (const n of [20, 50]) {
    if (P.length < n) continue;
    const k = 2 / (n + 1);
    let e = P[Math.max(0, P.length - 3 * n)]!;
    for (let i = Math.max(0, P.length - 3 * n) + 1; i < P.length; i++) e = P[i]! * k + e * (1 - k);
    if (e > 0 && e <= harga * (1 + o.atasHargaTolPct / 100)) bukti.push({ komponen: "emaDinamis", harga: e, bobot: BOBOT.emaDinamis, catatan: `EMA(${n}) — turunan harga, pelengkap`, proksi: false, tsKonfirmasi: akhirTs });
  }

  // ── gabungkan jadi zona ─────────────────────────────────────────────────────────────────
  bukti.sort((x, y) => x.harga - y.harga);
  const zona: ZonaSupport[] = [];
  let grup: Bukti[] = [];
  const tutup = () => {
    if (!grup.length) return;
    const lo = Math.min(...grup.map((g) => g.harga)), hi = Math.max(...grup.map((g) => g.harga));
    const tengah = (lo + hi) / 2;
    const perKomp = new Map<NamaKomponen, number>();
    for (const g of grup) perKomp.set(g.komponen, Math.max(perKomp.get(g.komponen) ?? 0, g.bobot));
    const komponen = [...perKomp.keys()];
    // INDEPENDEN = bukan pelengkap DAN punya minimal satu bukti non-proksi
    const independen = komponen.filter((c) => !PELENGKAP.includes(c) && grup.some((g) => g.komponen === c && !g.proksi));
    const keluarga = [...new Set(independen.map((c) => KELUARGA[c]))];
    let skor = 0; for (const v of perKomp.values()) skor += v;
    const zLo = lo * 0.99, zHi = hi * 1.01;
    // TIMESTAMP KONFIRMASI: saat bukti independen KEDUA (dari keluarga berbeda) menjadi sah.
    const tsInd = independen
      .map((c) => Math.min(...grup.filter((g) => g.komponen === c && !g.proksi).map((g) => g.tsKonfirmasi)))
      .sort((a, b) => a - b);
    const uji = ujiZona(P, TS, zLo, zHi, o);
    // TIMESTAMP KETERSEDIAAN: `tsBukti` = kapan TIAP bukti penyusun sah dibaca, `tsDibuat` = yang paling awal.
    const tsBukti = grup.map((g) => g.tsKonfirmasi).sort((a, b2) => a - b2);
    zona.push({
      lo: zLo, hi: zHi, tengah, skor: Math.round(Math.min(100, skor)),
      valid: independen.length >= 2 && keluarga.length >= 2, komponen, keluarga, bukti: [...grup],
      jarakPct: tengah > 0 ? ((harga - tengah) / tengah) * 100 : 0,
      ujiSelesai: uji.filter((u) => u.hasil !== "berjalan").length,
      respons: uji,
      tsKonfirmasi: tsInd.length >= 2 ? tsInd[1]! : null,
      invalidasi: zLo * (1 - o.invalidasiPct / 100),
      tsDibuat: tsBukti.length ? tsBukti[0]! : null,
      tsBukti,
    });
    grup = [];
  };
  for (const g of bukti) {
    if (grup.length && g.harga > grup[grup.length - 1]!.harga * (1 + o.lebarZonaPct / 100)) tutup();
    grup.push(g);
  }
  tutup();

  // ── 8. tekanan beli (pelengkap): order flow 5 mnt terakhir di dalam zona ────────────────
  if (adaTape) {
    const t0 = pada - 5 * 60e3;
    for (const z of zona) {
      let beli = 0, jual = 0; const wl = new Set<string>();
      for (const t of tp) {
        if (t.ts < t0) continue;
        const j = idxTerdekat(b, t.ts); if (j < 0) continue;
        const p = b[j]!.harga;
        if (p < z.lo || p > z.hi) continue;
        if (t.side === "buy") { beli += t.usd; wl.add(t.wallet); } else jual += t.usd;
      }
      if (beli > 0 && beli > jual * 1.2 && wl.size >= 2) {
        const bb: Bukti = { komponen: "tekananBeli", harga: z.tengah, bobot: BOBOT.tekananBeli * Math.min(1, wl.size / 4), catatan: `beli $${Math.round(beli)} vs jual $${Math.round(jual)}, ${wl.size} pembeli unik (5 mnt)`, proksi: false, tsKonfirmasi: pada };
        z.bukti.push(bb); z.komponen.push("tekananBeli"); z.skor = Math.round(Math.min(100, z.skor + bb.bobot));
      }
    }
  }
  // CHOCH turun = struktur rusak: semua zona dilemahkan 25 %
  if (struktur === "CHOCH_TURUN" || struktur === "BOS_TURUN") for (const z of zona) z.skor = Math.round(z.skor * 0.75);

  zona.sort((x, y) => y.skor - x.skor);
  const terpilih = zona.slice(0, o.maksZona);
  // Zona bawah TERDEKAT lalu BERIKUTNYA — skor tertinggi belum tentu yang paling dekat (permintaan pemilik).
  const zonaBawah = terpilih.filter((z) => z.valid && z.tengah <= harga * (1 + o.atasHargaTolPct / 100))
    .sort((x, y) => y.tengah - x.tengah);
  return { pada, harga, tsQuote: akhirTs, nBar: b.length, zona: terpilih, zonaBawah, struktur, komponenTersedia: tersedia, komponenTakTersedia: takTersedia, kualitasData };
}

/**
 * KETERSEDIAAN AS-OF — apakah zona ini SUDAH bisa dipakai pada waktu `pada`? (Astra 18 Sep: "support yang
 * terlihat sesudah reversal tidak boleh dipakai seolah tersedia sebelum reversal".) Sebuah zona baru tersedia
 * setelah bukti independen KEDUA-nya sah dibaca (`tsKonfirmasi`); zona yang belum pernah valid TIDAK pernah
 * tersedia. Bukti penyusun yang baru sah SESUDAH `pada` diabaikan.
 */
export function zonaTersediaPada(z: ZonaSupport, pada: number): boolean {
  return z.valid && z.tsKonfirmasi !== null && z.tsKonfirmasi <= pada;
}

/** Zona yang benar-benar TERSEDIA pada `pada` (urut jarak seperti `zonaBawah`). */
export function zonaBawahPada(h: HasilSupport, pada: number): ZonaSupport[] {
  return h.zonaBawah.filter((z) => zonaTersediaPada(z, pada));
}

/**
 * Riwayat UJI sebuah zona pada bar ≤ `pada`: sebuah uji dimulai saat harga MASUK zona dari atas dan selesai
 * saat harga naik ≥ `pantulPct` di atas `hi` (pantul) atau jatuh di bawah invalidasi (jebol). Uji yang belum
 * tuntas dilaporkan "berjalan" dan TIDAK dihitung di `ujiSelesai` — base baru dianggap teruji hanya setelah
 * buktinya tersedia, bukan ditarik mundur sesudah harga memantul (koreksi Astra §4).
 */
function ujiZona(P: number[], TS: number[], lo: number, hi: number, o: OpsiSupport): UjiZona[] {
  const out: UjiZona[] = [];
  const batal = lo * (1 - o.invalidasiPct / 100);
  const target = hi * (1 + o.pantulPct / 100);
  let i = 0;
  while (i < P.length) {
    if (P[i]! > hi || P[i]! < batal) { i++; continue; }
    const mulai = i;
    let ekstrem = P[i]!;
    let j = i + 1, hasil: HasilUji = "berjalan";
    for (; j < P.length; j++) {
      ekstrem = Math.max(ekstrem, P[j]!);
      if (P[j]! >= target) { hasil = "pantul"; break; }
      if (P[j]! < batal) { hasil = "jebol"; ekstrem = P[j]!; break; }
    }
    const dasar = P[mulai]! > 0 ? P[mulai]! : 1;
    out.push({ ts: TS[mulai] ?? 0, hasil, besarPct: ((ekstrem - dasar) / dasar) * 100 });
    if (hasil === "berjalan") break;
    // lanjut setelah harga keluar dari zona agar satu kunjungan tidak dihitung berkali-kali
    i = j + 1;
    while (i < P.length && P[i]! >= lo && P[i]! <= hi) i++;
  }
  return out;
}

/** indeks bar dengan ts terdekat (≤ ts + 90 dtk); −1 bila tidak ada. */
function idxTerdekat(b: BarHarga[], ts: number): number {
  let lo = 0, hi = b.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m]!.ts <= ts) { out = m; lo = m + 1; } else hi = m - 1; }
  if (out < 0) return b.length && b[0]!.ts - ts <= 90e3 ? 0 : -1;
  return out;
}

/** Zona valid terdekat DI BAWAH/DI harga sekarang dengan skor ≥ minSkor; null bila tidak ada. */
export function zonaAktif(h: HasilSupport, minSkor = 40, tolPct = 2): ZonaSupport | null {
  if (h.harga === null) return null;
  // `zonaTersediaPada` menegakkan kontrak ketersediaan: zona baru boleh dipakai sesudah bukti independen
  // KEDUA-nya sah dibaca — bukan ditarik mundur sesudah harga memantul.
  const c = h.zona.filter((z) => zonaTersediaPada(z, h.pada) && z.skor >= minSkor && h.harga! <= z.hi * (1 + tolPct / 100) && h.harga! >= z.lo * (1 - tolPct / 100));
  return c.length ? c.sort((a, b) => b.skor - a.skor)[0]! : null;
}

// ---------------------------------------------------------------------------------------------------------
// RESISTANCE = SUPPORT PADA HARGA CERMIN (perintah pemilik 17 Sep 2026: "verifikasi resistance dengan
// support.ts dibalik"). Pada jalur harga 1/p, swing HIGH menjadi swing LOW, "support jadi resistance" menjadi
// "resistance jadi support", dan klaster JUAL menjadi klaster BELI — jadi seluruh mesin yang sudah diuji di
// atas dipakai apa adanya, tanpa menyalin logikanya. Hasilnya dipetakan kembali ke harga nyata.
// ---------------------------------------------------------------------------------------------------------

const balikStruktur = (s: Struktur): Struktur =>
  s === "BOS_NAIK" ? "BOS_TURUN" : s === "BOS_TURUN" ? "BOS_NAIK"
    : s === "CHOCH_NAIK" ? "CHOCH_TURUN" : s === "CHOCH_TURUN" ? "CHOCH_NAIK" : s;

/**
 * Zona RESISTANCE di atas harga sekarang, memakai `deteksiSupport` pada harga cermin (1/p).
 * Nama komponen tetap seperti aslinya (mis. `swingLow` = swing HIGH nyata, `klasterBeli` = klaster JUAL nyata).
 */
export function deteksiResistance(bar: BarHarga[], tape: TxTapeSup[], pada: number, opsiIn?: Partial<OpsiSupport>): HasilSupport {
  const cermin = bar.filter((b) => b.harga > 0).map((b) => ({ ...b, harga: 1 / b.harga }));
  const tapeCermin: TxTapeSup[] = tape.map((t) => ({ ...t, side: t.side === "buy" ? "sell" : "buy" }));
  const h = deteksiSupport(cermin, tapeCermin, pada, opsiIn);
  const harga = h.harga !== null && h.harga > 0 ? 1 / h.harga : null;
  const balikZona = (z: ZonaSupport): ZonaSupport => {
    const lo = 1 / z.hi, hi = 1 / z.lo, tengah = 1 / z.tengah;
    return {
      ...z, lo, hi, tengah,
      bukti: z.bukti.map((b) => ({ ...b, harga: b.harga > 0 ? 1 / b.harga : b.harga })),
      jarakPct: harga !== null && tengah > 0 ? ((harga - tengah) / tengah) * 100 : z.jarakPct,
      invalidasi: z.invalidasi > 0 ? 1 / z.invalidasi : z.invalidasi,   // di cermin: harga DI ATAS ini = batal
    };
  };
  const zona = h.zona.map(balikZona);
  // `zonaBawah` pada cermin = zona resistance TERDEKAT DI ATAS harga nyata, lalu berikutnya.
  const zonaBawah = h.zonaBawah.map(balikZona).sort((a, b) => a.tengah - b.tengah);
  return { ...h, harga, zona, zonaBawah, struktur: balikStruktur(h.struktur) };
}

/** Zona resistance valid TERDEKAT DI ATAS harga sekarang dengan skor ≥ minSkor; null bila tidak ada. */
export function resistanceTerdekat(h: HasilSupport, minSkor = 35): ZonaSupport | null {
  if (h.harga === null) return null;
  const c = h.zona.filter((z) => z.valid && z.skor >= minSkor && z.hi > h.harga!);
  return c.length ? c.sort((a, b) => a.lo - b.lo)[0]! : null;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════
// FIBONACCI — LABEL SAJA (18 Sep 2026, permintaan pemilik lewat PM).
//
// Pemilik melihat MEMEBADI memakai fib sebagai PENGUAT level, bukan sebagai pemicu sendiri:
//   [TOKEN HOT DI X/2036, 15 Sep] "S5 $295-314K (MAJOR: node $127K + fib 0.618)"
//   [CA DARI MEMBER/2591, 16 Sep] "Target 1 = 61.8% retracement"
//
// ⚠ BATAS YANG DISENGAJA: fungsi di bawah TIDAK menyentuh `BOBOT`, `PELENGKAP`, `KELUARGA`,
// `deteksiSupport`, maupun ambang mana pun di atasnya. Eksperimen yang sudah BEKU (TS, KAWANAN7
// BUY+SUP, DIPLIQ) memakai skor itu apa adanya; menambah fib ke skor akan memutus perbandingan
// sebelum/sesudah mereka. Sampai ada pra-registrasi baru, fib hanya boleh muncul sebagai LABEL di
// kartu dan kolom catatan.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════

/** Rasio retracement yang dipakai grup (dan pasar pada umumnya). */
export const RASIO_FIB = [0.382, 0.5, 0.618, 0.786] as const;

export interface LevelFib { rasio: number; harga: number }

/**
 * Retracement fib dari satu impuls naik `swingLow` → `swingHigh`, MURNI (tanpa DB/jaringan/waktu).
 * harga(r) = swingHigh - (swingHigh - swingLow) * r, jadi 0,618 berada DI BAWAH 0,382 — makin dalam
 * retracement-nya, makin rendah harganya. Mengembalikan [] bila impulsnya tidak sah (high ≤ low).
 *
 * TANPA LOOK-AHEAD: pemanggil wajib menyerahkan swing yang seluruhnya terbentuk sebelum `pada`
 * (mis. dari `deteksiSupport(...).zona` yang sudah menghormati `pada`, atau dari bar ≤ `pada`).
 */
export function levelFibonacci(swingLow: number, swingHigh: number): LevelFib[] {
  if (!(swingLow > 0) || !(swingHigh > swingLow)) return [];
  const rentang = swingHigh - swingLow;
  return RASIO_FIB.map((r) => ({ rasio: r, harga: swingHigh - rentang * r }));
}

/**
 * Impuls naik yang dipakai menggambar retracement, dari bar dengan ts ≤ `pada`:
 *   puncak = harga TERTINGGI di jendela · dasar = harga TERENDAH SEBELUM puncak itu.
 * Ini definisi yang dipakai saat menarik fib di chart (dari dasar impuls ke puncaknya), dan sengaja
 * BUKAN "low mana pun yang diikuti bar lebih tinggi" — yang terakhir itu akan memilih pantulan kecil
 * paling baru sebagai "puncak" (100 → 80 → 160 → 120 akan terbaca 80 → 120, bukan 80 → 160).
 * null bila bar kurang dari 2, tidak ada bar sebelum puncak, atau tidak ada kenaikan.
 */
export function impulsTerakhir(bar: BarHarga[], pada: number): { low: number; high: number; tsLow: number; tsHigh: number } | null {
  const b = bar.filter((x) => x.ts <= pada && x.harga > 0).sort((x, y) => x.ts - y.ts);
  if (b.length < 2) return null;
  let iHigh = 0;
  for (let i = 1; i < b.length; i++) if (b[i]!.harga > b[iHigh]!.harga) iHigh = i;
  if (iHigh === 0) return null; // puncak di bar pertama → tidak ada impuls naik di jendela ini
  let iLow = 0;
  for (let i = 1; i < iHigh; i++) if (b[i]!.harga < b[iLow]!.harga) iLow = i;
  const h = { low: b[iLow]!.harga, high: b[iHigh]!.harga, tsLow: b[iLow]!.ts, tsHigh: b[iHigh]!.ts };
  return h.high > h.low ? h : null;
}

/**
 * LABEL konfluensi: apakah zona [lo, hi] berimpit (≤ `tolPct` %) dengan salah satu level fib.
 * Mengembalikan teks siap tempel di kartu ("fib 0,618 ≈ $28,4k") atau null. Tidak pernah dipakai
 * sebagai gerbang, skor, atau alasan menolak/menerima apa pun.
 */
export function konfluensiFib(lo: number, hi: number, fib: LevelFib[], tolPct = 3): string | null {
  if (!(lo > 0) || !(hi >= lo) || fib.length === 0) return null;
  const tengah = (lo + hi) / 2;
  const cocok = fib
    .map((f) => ({ f, jarakPct: Math.min(Math.abs(f.harga - lo), Math.abs(f.harga - hi), Math.abs(f.harga - tengah)) / tengah * 100 }))
    .filter((x) => x.jarakPct <= tolPct)
    .sort((a, b) => a.jarakPct - b.jarakPct);
  if (cocok.length === 0) return null;
  const t = cocok[0]!;
  return `fib ${String(t.f.rasio).replace(".", ",")} ≈ ${t.f.harga >= 1 ? "$" + t.f.harga.toFixed(2) : "$" + t.f.harga.toPrecision(3)} (beda ${t.jarakPct.toFixed(1)} %)`;
}

// ============================================================================
// FIBONACCI CARA BADIDOYO (PR-2, 19 Sep 2026) — 0 = DASAR impuls, 1 = PUNCAK.
//
// Bukti: chart RICH 11 Sep 13:06 WIB yang digambar pemilik grup MEMEBADI (data/badi-media/badi-alpha/1475.jpg):
// dasar $1,46K · puncak $134K → 0,786 $106K · 0,618 $83,6K · 0,5 $67,9K · 0,382 $52,3K · 0,236 $32,8K (disorot).
// Harga menembus 0,236 → ia menulis SKIP (struktur impuls habis).
// `levelFibonacci` di atas mengukur dari PUNCAK (arah sebaliknya) dan TETAP dipakai label BP apa adanya — fungsi ini
// TAMBAHAN, bukan pengganti. LABEL saja; skor `deteksiSupport` tidak disentuh.
// ============================================================================

export const RASIO_FIB_DASAR = [0.236, 0.382, 0.5, 0.618, 0.786] as const;

/** level(r) = dasar + r × (puncak − dasar). MURNI. Kosong bila masukan tidak sah. Urutan: rasio naik (0,236 dulu). */
export function levelFibDariDasar(dasar: number, puncak: number): LevelFib[] {
  if (!(dasar > 0) || !(puncak > dasar) || !Number.isFinite(puncak)) return [];
  const rentang = puncak - dasar;
  return RASIO_FIB_DASAR.map((r) => ({ rasio: r, harga: dasar + rentang * r }));
}
